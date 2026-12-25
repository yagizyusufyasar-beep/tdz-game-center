// Mission contracts, dynamic checkpoints, cargo/rescue/recovery logic, exploration discoveries and waypoints.
import * as THREE from 'three';
import { MISSIONS, EXPLORATION_POINTS, MISSION_CATEGORY_COLORS, WORLD } from '../data/worldLayout.js';
import { clamp, dist2D, formatMoney, formatTime } from '../core/MathUtils.js';

export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.terrain = game.terrain;
    this.missions = MISSIONS;
    this.byId = Object.fromEntries(MISSIONS.map(m => [m.id, m]));
    this.completed = new Set();
    this.discovered = new Set();
    this.active = null; // { id, stage, elapsed, cargoLoaded, rescued, timeBonus }
    this.waypoint = null; // { x, z, label, color }
    this.markerGroup = new THREE.Group();
    this.markerGroup.name = 'mission-markers';
    this.scene.add(this.markerGroup);
    this.marker = null;
    this.markerColor = '#ffd15c';
    this.waypointMarker = null;
    this._exploreTick = 0;
    this._mapDirty = true;
    this.popup = null;
  }

  /* ---------------- Persistence ---------------- */
  serialize() {
    return {
      completed: [...this.completed], discovered: [...this.discovered],
      active: this.active ? { ...this.active } : null,
      waypoint: this.waypoint ? { ...this.waypoint } : null,
    };
  }

  load(data) {
    if (!data) return;
    this.completed = new Set(Array.isArray(data.completed) ? data.completed.filter(id => this.byId[id]) : []);
    this.discovered = new Set(Array.isArray(data.discovered) ? data.discovered.filter(id => EXPLORATION_POINTS.some(e => e.id === id)) : []);
    this.active = null;
    if (data.active && this.byId[data.active.id]) {
      const m = this.byId[data.active.id];
      const st = data.active.stage | 0;
      if (st >= 0 && st < m.checkpoints.length) {
        this.active = { id: m.id, stage: st, elapsed: data.active.elapsed || 0, cargoLoaded: !!data.active.cargoLoaded, rescued: !!data.active.rescued, timeBonus: 0, timerStarted: data.active.timerStarted !== undefined ? !!data.active.timerStarted : true };
      }
    }
    this.waypoint = data.waypoint && typeof data.waypoint.x === 'number' ? { ...data.waypoint } : null;
    this._rebuildMarkers();
  }

  /** Called after Game + vehicle are ready when loading a save. */
  restoreAfterLoad() {
    if (this.active) {
      const m = this.byId[this.active.id];
      if (this.active.cargoLoaded) this.game.onCargoChanged(m, true);
      this._buildMarker();
    }
    this._buildWaypointMarker();
  }

  /* ---------------- Query helpers ---------------- */
  getMission(id) { return this.byId[id]; }
  isCompleted(id) { return this.completed.has(id); }
  activeMission() { return this.active ? this.byId[this.active.id] : null; }
  activeCheckpoint() {
    if (!this.active) return null;
    const m = this.byId[this.active.id];
    return m.checkpoints[this.active.stage] || null;
  }
  isUnlocked(m) {
    return (m.requires || []).every(id => this.completed.has(id));
  }
  lockedReason(m) {
    const missing = (m.requires || []).filter(id => !this.completed.has(id));
    if (!missing.length) return '';
    return 'Requires: ' + missing.map(id => this.byId[id]?.title || id).join(', ');
  }
  timeRemaining() {
    if (!this.active) return null;
    const m = this.byId[this.active.id];
    if (!m.timeLimit) return null;
    return Math.max(0, m.timeLimit - this.active.elapsed);
  }
  activeColor() {
    const m = this.activeMission();
    return m ? (MISSION_CATEGORY_COLORS[m.category] || '#ffd15c') : '#ffd15c';
  }
  discoveredCount() { return this.discovered.size; }

  /** List of missions with derived status for UI. */
  list() {
    return this.missions.map(m => ({
      def: m,
      status: this.active && this.active.id === m.id ? 'active' : this.completed.has(m.id) ? 'completed' : this.isUnlocked(m) ? 'available' : 'locked',
      lockedReason: this.lockedReason(m),
      bestTime: null,
    }));
  }

  /* ---------------- Accept / abandon / complete ---------------- */
  acceptMission(id) {
    const m = this.byId[id];
    if (!m) return { ok: false, message: 'Unknown contract.' };
    if (this.completed.has(id)) return { ok: false, message: 'Contract already completed.' };
    if (this.active) return { ok: false, message: 'Finish or abandon your active contract first.' };
    if (!this.isUnlocked(m)) return { ok: false, message: 'Locked — ' + this.lockedReason(m) };
    // Timed contracts start their clock when the rig crosses the first gate, so travel to the start is free.
    this.active = { id, stage: 0, elapsed: 0, cargoLoaded: false, rescued: false, timeBonus: 0, timerStarted: !m.timeLimit, acceptedAt: Date.now() };
    this._buildMarker();
    this._mapDirty = true;
    this.game.audio?.playEvent('checkpoint');
    this.game.ui?.toast(`Contract accepted: ${m.title}`, 'mission');
    this.game.saveSoon?.();
    return { ok: true, message: m.title };
  }

  abandonMission(silent = false) {
    if (!this.active) return { ok: false, message: 'No active contract.' };
    const m = this.byId[this.active.id];
    if (this.active.cargoLoaded) this.game.onCargoChanged(m, false);
    this.active = null;
    this._clearMarker();
    this._mapDirty = true;
    this.game.hud?.hidePrompt();
    if (!silent) { this.game.ui?.toast(`Contract abandoned: ${m.title}`, 'warn'); this.game.audio?.playEvent('ui_back'); }
    this.game.saveSoon?.();
    return { ok: true, message: m.title };
  }

  _advance(cp) {
    if (!this.active) return;
    const m = this.byId[this.active.id];
    this.active.stage++;
    this.game.audio?.playEvent('checkpoint');
    if (this.active.stage >= m.checkpoints.length) {
      this._complete();
    } else {
      const next = m.checkpoints[this.active.stage];
      this.game.ui?.toast(`Checkpoint reached: ${cp.label} — next: ${next.label}`, 'success');
      this._buildMarker();
      this.game.saveSoon?.();
    }
  }

  _complete() {
    const m = this.activeMission();
    if (!m) return;
    let bonus = 0;
    if (m.timeLimit) {
      const remaining = Math.max(0, m.timeLimit - this.active.elapsed);
      if (remaining > m.timeLimit * 0.3) bonus = Math.round(m.reward * 0.15 * clamp(remaining / m.timeLimit, 0, 1));
    }
    const total = m.reward + bonus;
    this.game.garage.addCredits(total, 'mission');
    this.game.garage.addXP(m.xp);
    this.completed.add(m.id);
    const info = { id: m.id, title: m.title, reward: m.reward, bonus, total, xp: m.xp, elapsed: this.active.elapsed };
    this.active = null;
    this._clearMarker();
    this._mapDirty = true;
    this.game.audio?.playEvent('mission_complete');
    this.game.ui?.toast(`Contract complete: ${m.title}  +${formatMoney(total)}  +${m.xp} XP`, 'success', 6000);
    this.popup = { title: m.title, reward: total, bonus, xp: m.xp, time: info.elapsed, timer: 6 };
    this.game.onMissionCompleted?.(info);
    this.game.saveSoon?.();
  }

  failMission(reason = 'Time expired') {
    if (!this.active) return;
    const m = this.activeMission();
    if (this.active.cargoLoaded) this.game.onCargoChanged(m, false);
    this.active = null;
    this._clearMarker();
    this._mapDirty = true;
    this.game.audio?.playEvent('fail');
    this.game.ui?.toast(`Contract failed: ${m.title} — ${reason}`, 'error', 5000);
    this.game.saveSoon?.();
  }

  /* ---------------- Checkpoint interaction ---------------- */
  /** Returns prompt info for an action checkpoint if the player is in range. */
  getActionPrompt(game) {
    if (!this.active) return null;
    const cp = this.activeCheckpoint();
    if (!cp || !cp.action) return null;
    const m = this.activeMission();
    const px = game.inVehicle ? game.physics.pos.x : game.player.pos.x;
    const pz = game.inVehicle ? game.physics.pos.z : game.player.pos.z;
    const d = dist2D(px, pz, cp.x, cp.z);
    if (d > cp.radius + 4.5) return null;
    let text = cp.label;
    if (cp.action === 'load') text = `Load ${m.cargo?.name || 'cargo'} into your vehicle`;
    else if (cp.action === 'deliver') text = `Unload cargo — ${cp.label}`;
    else if (cp.action === 'rescue') text = 'Help the stranded surveyor into your vehicle';
    else if (cp.action === 'recover') text = 'Secure the stranded truck with tow strap';
    return { cp, text, distance: d, inRange: d <= cp.radius + 2.5 };
  }

  /** E key near an action checkpoint. */
  tryAction(game) {
    if (!this.active) return false;
    const cp = this.activeCheckpoint();
    if (!cp || !cp.action) return false;
    const m = this.activeMission();
    const px = game.inVehicle ? game.physics.pos.x : game.player.pos.x;
    const pz = game.inVehicle ? game.physics.pos.z : game.player.pos.z;
    if (dist2D(px, pz, cp.x, cp.z) > cp.radius + 3.0) return false;
    if (cp.action === 'load') {
      if (!game.inVehicle) { game.ui?.toast('Bring your vehicle to load the cargo.', 'warn'); return true; }
      this.active.cargoLoaded = true;
      game.onCargoChanged(m, true);
      game.audio?.playEvent('ui_buy');
      this._advance(cp);
      return true;
    }
    if (cp.action === 'deliver') {
      if (!game.inVehicle) { game.ui?.toast('Bring your vehicle to unload the cargo.', 'warn'); return true; }
      if (m.cargo && this.active.cargoLoaded) game.onCargoChanged(m, false);
      this.active.cargoLoaded = false;
      this.active.rescued = false;
      game.audio?.playEvent('ui_buy');
      this._advance(cp);
      return true;
    }
    if (cp.action === 'rescue') {
      this.active.rescued = true;
      game.audio?.playEvent('discovery');
      game.ui?.toast('Surveyor aboard — drive carefully back to Pinewood Garage!', 'info');
      this._advance(cp);
      return true;
    }
    if (cp.action === 'recover') {
      const ent = this.game.world.dynamicVehicles.find(v => v.id === cp.targetId);
      if (ent) {
        ent.recovered = true; ent.recoveredBy = 'tow strap';
        // Mark as recovered with a subtle visual lift / yaw tweak.
        if (ent.collider) { ent.collider.x = 99999; ent.collider.z = 99999; }
      }
      game.audio?.playEvent('winch_attach');
      game.ui?.toast('Recovery secured — the survey truck is free!', 'success');
      this._advance(cp);
      return true;
    }
    return false;
  }

  /** Called by WinchSystem when a dynamic vehicle has been physically pulled free. */
  onRecoveryPulled(entity) {
    if (!this.active || !entity || !entity.missionId) return;
    const cp = this.activeCheckpoint();
    if (cp && cp.action === 'recover' && cp.targetId === entity.id) {
      entity.recovered = true; entity.recoveredBy = 'winch';
      if (entity.collider) { entity.collider.x = 99999; entity.collider.z = 99999; }
      this.game.winch.detach(true);
      this.game.ui?.toast('Winched free! Vehicle recovery complete.', 'success');
      this._advance(cp);
    }
  }

  /* ---------------- Per-frame update ---------------- */
  update(dt, game) {
    // Active mission progression.
    if (this.active) {
      const m = this.activeMission();
      if (!m.timeLimit || this.active.timerStarted) this.active.elapsed += dt;
      if (m.timeLimit && this.active.elapsed >= m.timeLimit) {
        this.failMission('Time expired');
      } else {
        const cp = this.activeCheckpoint();
        if (cp && !cp.action) {
          const px = game.inVehicle ? game.physics.pos.x : game.player.pos.x;
          const pz = game.inVehicle ? game.physics.pos.z : game.player.pos.z;
          const dx = px - cp.x, dz = pz - cp.z;
          const rr = cp.radius;
          if (dx * dx + dz * dz <= rr * rr) {
            if (m.timeLimit && !this.active.timerStarted) {
              this.active.timerStarted = true;
              this.active.elapsed = 0;
              this.game.ui?.toast(`Timer started — ${formatTime(m.timeLimit)} to finish!`, 'info', 2600);
            }
            this._advance(cp);
          }
        }
      }
    }
    // Exploration discovery scan (4 Hz).
    this._exploreTick -= dt;
    if (this._exploreTick <= 0) {
      this._exploreTick = 0.25;
      const px = game.inVehicle ? game.physics.pos.x : game.player.pos.x;
      const pz = game.inVehicle ? game.physics.pos.z : game.player.pos.z;
      for (const ep of EXPLORATION_POINTS) {
        if (this.discovered.has(ep.id)) continue;
        const dx = px - ep.x, dz = pz - ep.z;
        if (dx * dx + dz * dz < 15 * 15) this._discover(ep, game);
      }
    }
    // Animate markers.
    this._animateMarkers(dt);
    if (this.popup) { this.popup.timer -= dt; if (this.popup.timer <= 0) this.popup = null; }
  }

  _discover(ep, game) {
    this.discovered.add(ep.id);
    game.garage.addCredits(ep.reward, 'exploration');
    game.garage.addXP(ep.xp);
    game.audio?.playEvent('discovery');
    game.effects?.spawnLeaves(new THREE.Vector3(ep.x, this.terrain.heightAt(ep.x, ep.z) + 1.5, ep.z), 8);
    game.ui?.toast(`Discovered: ${ep.name}  +${formatMoney(ep.reward)}  +${ep.xp} XP`, 'discovery', 5000);
    game.hud?.flashDiscovery?.(ep);
    this._mapDirty = true;
    game.saveSoon?.();
  }

  /* ---------------- Visual markers ---------------- */
  _buildMarkerMaterial(color) {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  }

  _buildMarker() {
    this._clearMarker();
    const cp = this.activeCheckpoint();
    if (!cp) return;
    const color = this.activeColor();
    let gy = this.terrain.heightAt(cp.x, cp.z);
    const br = this.terrain.bridgeAt(cp.x, cp.z);
    if (br) gy = Math.max(gy, br.y);
    gy = Math.max(gy, WORLD.waterLevel - 0.1) + 0.12;
    const g = new THREE.Group(); g.position.set(cp.x, gy, cp.z);
    const mat = this._buildMarkerMaterial(color);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 46, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 23; g.add(beam);
    const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 46, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    beam2.position.y = 23; g.add(beam2);
    const ringR = Math.max(4, Math.min(12, cp.radius * 0.82));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.14, 6, 48), mat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(ringR * 0.62, 0.09, 6, 40), mat); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.18; g.add(ring2);
    const ringMat2 = this._buildMarkerMaterial(color);
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), ringMat2); diamond.position.y = 3.4; g.add(diamond);
    const diamondIn = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xfff3c4, toneMapped: false })); diamondIn.position.y = 3.4; g.add(diamond);
    g.renderOrder = 8;
    this.markerGroup.add(g);
    this.marker = { group: g, ring, ring2, diamond, diamondIn, beam, ringR, color: ringMat2.color, action: !!cp.action };
    this.markerColor = color;
  }

  _clearMarker() {
    if (this.marker) {
      this.markerGroup.remove(this.marker.group);
      this.marker.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== undefined) { /* shared arena: dispose */ o.material.dispose?.(); } });
      this.marker = null;
    }
  }

  _animateMarkers(dt) {
    const t = performance.now() * 0.001;
    if (this.marker) {
      const m = this.marker;
      m.diamond.rotation.y = t * 1.25;
      m.diamond.position.y = 3.4 + Math.sin(t * 2.1) * 0.28;
      m.diamondIn.rotation.y = -t * 1.6; m.diamondIn.position.y = m.diamond.position.y;
      const pulse = 1 + Math.sin(t * 2.6) * 0.045;
      m.ring.scale.setScalar(pulse);
      m.ring2.scale.setScalar(1.2 + Math.sin(t * 2.6 + 1) * 0.12);
      m.ring.material.opacity = 0.7 + Math.sin(t * 2.6) * 0.2;
    }
    if (this.waypointMarker) {
      const w = this.waypointMarker;
      w.diamond.rotation.y = t * 1.1;
      w.diamond.position.y = 2.8 + Math.sin(t * 1.9) * 0.25;
      w.ring.scale.setScalar(1 + Math.sin(t * 2.2) * 0.05);
    }
  }

  /* ---------------- Custom waypoint ---------------- */
  setWaypoint(x, z, label = 'Custom waypoint', color = '#7fe28a') {
    this.waypoint = { x, z, label, color };
    this._buildWaypointMarker();
    this._mapDirty = true;
    this.game.saveSoon?.();
  }

  clearWaypoint() {
    this.waypoint = null;
    this._buildWaypointMarker();
    this._mapDirty = true;
    this.game.saveSoon?.();
  }

  _buildWaypointMarker() {
    if (this.waypointMarker) {
      this.markerGroup.remove(this.waypointMarker.group);
      this.waypointMarker.group.traverse(o => { if (o.geometry) o.geometry.dispose(); o.material?.dispose?.(); });
      this.waypointMarker = null;
    }
    if (!this.waypoint) return;
    const w = this.waypoint;
    let gy = this.terrain.heightAt(w.x, w.z);
    gy = Math.max(gy, WORLD.waterLevel - 0.1) + 0.12;
    const g = new THREE.Group(); g.position.set(w.x, gy, w.z);
    const color = w.color || '#7fe28a';
    const mat = this._buildMarkerMaterial(color);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 38, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 19; g.add(beam);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.1, 6, 36), mat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; g.add(ring);
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), mat); diamond.position.y = 2.8; g.add(diamond);
    g.renderOrder = 7;
    this.markerGroup.add(g);
    this.waypointMarker = { group: g, ring, diamond };
  }

  _rebuildMarkers() { this._buildMarker(); this._buildWaypointMarker(); }
}
