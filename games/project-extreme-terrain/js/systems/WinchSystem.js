// Physical winch: anchor selection around trees, rocks and vehicles, extend/retract cable,
// spring-damped tension pulling, dynamic vehicle recovery and a camera-facing cable ribbon.
import * as THREE from 'three';
import { clamp, damp } from '../core/MathUtils.js';

const CELL = 32;
const SEGS = 24;
const _dir = new THREE.Vector3(), _ap = new THREE.Vector3(), _aw = new THREE.Vector3(), _tmp = new THREE.Vector3();

export class WinchSystem {
  constructor(scene, terrain, anchors, dynamicVehicles, onEvent) {
    this.scene = scene;
    this.terrain = terrain;
    this.onEvent = onEvent || (() => {});
    this.anchors = anchors;
    this.dynamicVehicles = dynamicVehicles;
    this.grid = new Map();
    for (const a of anchors) {
      const ix = Math.floor(a.x / CELL), iz = Math.floor(a.z / CELL);
      const k = ix + ',' + iz;
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(a);
    }
    this.vehicle = null; this.visual = null;
    this.attached = null; this.side = 'front';
    this.spoolLength = 0; this.tension = 0; this.tensionRatio = 0; this.strain = 0;
    this.motor = 0; this.motorSpeed = 0;
    this.winchMode = false;
    this.candidates = []; this.candidateIndex = 0;
    this.distance = 0; this.slack = 0; this.anchorPoint = new THREE.Vector3();
    this.full = false;
    this._refreshTimer = 0;
    this._lastMotor = 0;

    // Highlight ring.
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc14d, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false });
    this.ringMat = ringMat;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 6, 30), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 20;
    this.ring.visible = false;
    this.scene.add(this.ring);
    // Inner ring.
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.035, 5, 26), ringMat);
    this.ring2.rotation.x = -Math.PI / 2;
    this.ring2.renderOrder = 20;
    this.ring2.visible = false;
    this.scene.add(this.ring2);
    this._ringY = 0;

    // Cable ribbon.
    const pos = new Float32Array((SEGS + 1) * 2 * 3);
    const idx = [];
    for (let i = 0; i < SEGS; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.cable = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf6bb45, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.96 }));
    this.cable.frustumCulled = false;
    this.cable.renderOrder = 15;
    this.cable.visible = false;
    this.scene.add(this.cable);
    // Cable hook end sphere.
    this.hookMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd36a, toneMapped: false }));
    this.hookMesh.visible = false;
    this.scene.add(this.hookMesh);
    this._c1 = new THREE.Vector3(); this._c2 = new THREE.Vector3();
    this.time = 0;
  }

  setVehicle(vehicle, visual) {
    if (this.attached) this.detach(true);
    this.vehicle = vehicle;
    this.visual = visual;
    this.winchMode = false;
    this.candidates = [];
    this.candidateIndex = 0;
    this.tension = 0; this.tensionRatio = 0;
  }

  get stats() { return this.vehicle ? this.vehicle.stats : null; }
  get range() { return this.stats ? this.stats.winchRange : 26; }
  get maxTension() { return this.stats ? this.stats.winchTension : 34000; }
  get candidate() { return this.candidates[this.candidateIndex] || null; }

  _anchorWrapPoint(anchor, out) {
    const vp = this.vehicle.pos;
    if (anchor.dynamic) {
      const dx = vp.x - anchor.x, dz = vp.z - anchor.z, l = Math.hypot(dx, dz) || 1;
      out.set(anchor.x + dx / l * 1.15, anchor.y + 0.95, anchor.z + dz / l * 1.15);
    } else {
      const dx = vp.x - anchor.x, dz = vp.z - anchor.z, l = Math.hypot(dx, dz) || 1;
      const r = (anchor.radius || 0.5) + 0.12;
      out.set(anchor.x + dx / l * r, anchor.y + (anchor.height || 1.0), anchor.z + dz / l * r);
    }
    return out;
  }

  _gatherCandidates() {
    if (!this.vehicle) return [];
    const vp = this.vehicle.pos;
    const range = this.range;
    const fwd = _tmp.set(0, 0, 1).applyQuaternion(this.vehicle.quat);
    const list = [];
    const seen = new Set();
    const r = Math.ceil(range / CELL);
    const cx = Math.floor(vp.x / CELL), cz = Math.floor(vp.z / CELL);
    const consider = (a) => {
      const id = a.id || ('dyn_' + a.x + '_' + a.z);
      if (seen.has(id)) return;
      const dx = a.x - vp.x, dz = a.z - vp.z;
      const baseDist = Math.hypot(dx, dz);
      if (baseDist < 1.8 || baseDist > range - 0.6) return;
      this._anchorWrapPoint(a, _aw);
      const dist = _aw.distanceTo(vp);
      if (dist > range) return;
      const nx = dx / (baseDist || 1), nz = dz / (baseDist || 1);
      const cosA = nx * fwd.x + nz * fwd.z; // +1 in front, -1 behind
      const score = dist + (1 - cosA) * 3.8;
      seen.add(id);
      list.push({ anchor: a, dist, baseDist, cosA, score, id });
    };
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const arr = this.grid.get(ix + ',' + iz);
      if (arr) for (let i = 0; i < arr.length; i++) consider(arr[i]);
    }
    for (const d of this.dynamicVehicles) consider(d);
    list.sort((a, b) => a.score - b.score);
    return list.slice(0, 14);
  }

  _refreshCandidates(keepId = null) {
    const prevId = keepId || (this.candidate ? this.candidate.id : null);
    this.candidates = this._gatherCandidates();
    if (prevId) {
      const idx = this.candidates.findIndex(c => c.id === prevId);
      if (idx >= 0) { this.candidateIndex = idx; return; }
    }
    this.candidateIndex = clamp(this.candidateIndex, 0, Math.max(0, this.candidates.length - 1));
  }

  /** T: cycle anchor while not attached. */
  cycleAnchor() {
    if (!this.vehicle) return;
    if (this.attached) {
      this.onEvent('winch_hint', { message: 'Detach the winch (F) before selecting a new anchor.' });
      return;
    }
    if (!this.winchMode) {
      this.winchMode = true;
      this._refreshCandidates();
      if (!this.candidates.length) {
        this.winchMode = false;
        this.onEvent('winch_none', { message: 'No winch anchor in range.' });
        return;
      }
    } else {
      this._refreshCandidates();
      if (this.candidates.length) this.candidateIndex = (this.candidateIndex + 1) % this.candidates.length;
    }
    if (this.candidate) this.onEvent('winch_select', { label: this.candidate.anchor.label, type: this.candidate.anchor.type, dist: this.candidate.dist });
  }

  /** F: attach to the selected anchor or detach if already attached. */
  toggleAttach() {
    if (!this.vehicle) return;
    if (this.attached) { this.detach(false); return; }
    this._refreshCandidates();
    if (!this.candidates.length) {
      this.winchMode = false;
      this.onEvent('winch_none', { message: 'No winch anchor in range. Drive closer to a tree, boulder or vehicle.' });
      return;
    }
    if (!this.winchMode) this.winchMode = true;
    const cand = this.candidate;
    if (!cand) return;
    this._attach(cand);
  }

  _attach(cand) {
    this.attached = cand.anchor;
    this.attachedId = cand.id;
    // Choose front or rear fairlead based on where the anchor lies.
    const fwd = _tmp.set(0, 0, 1).applyQuaternion(this.vehicle.quat);
    const dx = cand.anchor.x - this.vehicle.pos.x, dz = cand.anchor.z - this.vehicle.pos.z;
    const cosA = dx * fwd.x + dz * fwd.z;
    this.side = cosA < -0.15 ? 'rear' : 'front';
    this._anchorWrapPoint(this.attached, this.anchorPoint);
    const attach = this._attachPointWorld(_ap);
    const dist = Math.hypot(this.anchorPoint.x - attach.x, this.anchorPoint.y - attach.y, this.anchorPoint.z - attach.z);
    this.spoolLength = clamp(dist + 0.3, 1.5, this.range);
    this.distance = dist;
    this.tension = 0; this.tensionRatio = 0; this.strain = 0;
    this.motor = 0; this.motorSpeed = 0;
    this.winchMode = true;
    this._refreshTimer = 0;
    this.onEvent('winch_attach', { label: this.attached.label, type: this.attached.type, dist });
  }

  detach(silent = false) {
    if (!this.attached) { this.winchMode = false; return; }
    const label = this.attached.label;
    this.attached = null; this.attachedId = null;
    this.tension = 0; this.tensionRatio = 0; this.strain = 0;
    this.motor = 0; this.motorSpeed = 0;
    this.winchMode = false;
    this.cable.visible = false; this.hookMesh.visible = false;
    if (!silent) this.onEvent('winch_detach', { label });
  }

  /** Q = -1 retract, Z = +1 extend, 0 = hold. Called from Game each frame/fixed step. */
  setMotor(dir) {
    if (!this.attached) { this.motor = 0; return; }
    this.motor = clamp(dir, -1, 1);
    if (this.motor !== this._lastMotor) {
      this._lastMotor = this.motor;
      if (this.motor !== 0) this.onEvent('winch_motor', { dir: this.motor });
    }
  }

  _attachPointWorld(out) {
    const v = this.vehicle, vis = this.visual;
    const rp = vis.visual.refPoints;
    const ref = this.side === 'rear' ? rp.winchRear : rp.winchFront;
    out.copy(ref);
    out.y -= vis.hCom; // visual root -> COM local
    out.applyQuaternion(v.quat).add(v.pos);
    return out;
  }

  /** Fixed-timestep physics constraint. Call before vehicle.step(dt). */
  step(dt) {
    this.time += dt;
    const v = this.vehicle;
    if (!v || !this.attached) { this.motorSpeed = 0; this.tension = 0; this.tensionRatio = 0; return; }
    const anchor = this.attached;
    if (anchor.dynamic) {
      if (anchor.recovered) {
        // Settled target; keep position.
      }
    }
    // Anchor wrap point, re-evaluated against current vehicle position.
    this._anchorWrapPoint(anchor, this.anchorPoint);
    const attach = this._attachPointWorld(_ap);
    _dir.subVectors(this.anchorPoint, attach);
    const dist = _dir.length() || 0.001;
    _dir.multiplyScalar(1 / dist);
    this.distance = dist;
    const maxT = this.maxTension;
    const winchSpeed = this.stats.winchSpeed;
    const k = 160000; // cable stiffness N/m
    const c = 6500;   // cable damping N/(m/s)
    const maxStrain = maxT / k;

    // Anchor velocity projection (only dynamic anchors move).
    let anchorVelAlong = 0;
    if (anchor.dynamic && !anchor.recovered) {
      anchorVelAlong = (anchor.vel.x * _dir.x + anchor.vel.z * _dir.z);
    }
    // Displacement rate of dist = (v_anchor - v_attach)·dir. Positive means the cable is stretching.
    const vAlongAway = (v.vel.x * (-_dir.x) + v.vel.y * (-_dir.y) + v.vel.z * (-_dir.z)) + anchorVelAlong;
    let spool = this.spoolLength;
    const range = this.range;
    if (this.motor === -1) {
      // Reel in: first take up slack, then shorten under load.
      const target = Math.max(1.2, Math.min(spool, dist) - winchSpeed * dt);
      spool = target;
    } else if (this.motor === 1) {
      spool = Math.min(range * 1.02, spool + winchSpeed * 1.45 * dt);
    }
    // Clamp spool to range.
    spool = Math.min(spool, range * 1.02);
    let strain = dist - spool;
    let tension = 0;
    if (strain > 0) {
      tension = k * strain + c * Math.max(0, vAlongAway);
      if (tension > maxT) {
        tension = maxT;
        // Winch stalls: spool cannot shorten beyond the stretch limit.
        if (this.motor === -1) spool = Math.max(spool, dist - maxStrain);
      }
      if (tension < 0) tension = 0;
    } else {
      // If slack, keep spoolLength; while retracting we already shrank it toward dist.
    }
    // If holding or extending, spool stays; clamp to avoid storing gigantic strain after high tension.
    this.spoolLength = clamp(spool, 1.0, range * 1.02);
    this.strain = strain;
    this.tension = tension;
    this.tensionRatio = tension / maxT;
    this.slack = Math.max(0, -strain);
    this.motorSpeed = this.motor === 0 ? 0 : (this.motor === -1 ? winchSpeed : -winchSpeed * 1.3);
    if (tension > 0) {
      // Pull vehicle toward anchor.
      _tmp.copy(_dir).multiplyScalar(tension);
      v.addForceAtPoint(_tmp, attach);
      // Pull dynamic anchor toward vehicle.
      if (anchor.dynamic && !anchor.recovered) {
        const invM = 1 / (anchor.mass || 2400);
        anchor.vel.x -= _tmp.x * invM * dt;
        anchor.vel.z -= _tmp.z * invM * dt;
      }
    }
    // Integrate dynamic anchor with mud drag.
    if (anchor.dynamic && !anchor.recovered) {
      const drag = Math.exp(-5.5 * dt);
      anchor.vel.x *= drag; anchor.vel.z *= drag;
      const ox = anchor.x, oz = anchor.z;
      anchor.x += anchor.vel.x * dt; anchor.z += anchor.vel.z * dt;
      const moved = Math.hypot(anchor.x - ox, anchor.z - oz);
      if (moved > 1e-5) {
        anchor.pulled += moved;
        const gh = this.terrain.heightAt(anchor.x, anchor.z);
        anchor.y = gh;
        anchor.group.position.x = anchor.x; anchor.group.position.z = anchor.z;
        anchor.group.position.y = gh - 0.13;
        anchor.pulledDirty = true;
        if (anchor.pulled > 1.05 && !anchor.completeEmitted) {
          anchor.completeEmitted = true;
          this.onEvent('recovery_pulled', { entity: anchor });
          // The truck is pulled free; clear its collider and stop its sliding.
          anchor.vel.x = 0; anchor.vel.z = 0;
        }
        if (anchor.pulled > 1.05) {
          anchor.vel.x *= 0.2; anchor.vel.z *= 0.2;
        }
      }
    }
    if (dist > range * 1.35) {
      this.onEvent('winch_limit', { dist, range });
      this.detach(false);
    }
  }

  /** Called once per frame to refresh candidate targeting, ring and cable visuals. */
  updateVisual(dt, camera, active) {
    const v = this.vehicle;
    if (!v) { this.ring.visible = false; this.ring2.visible = false; this.cable.visible = false; this.hookMesh.visible = false; return; }
    this.winchActive = active;
    // Refresh candidates while selecting.
    if (!this.attached) {
      if (this.winchMode && active) {
        this._refreshTimer -= dt;
        if (this._refreshTimer <= 0) {
          this._refreshTimer = 0.25;
          this._refreshCandidates();
          if (!this.candidates.length) { this.winchMode = false; }
        }
      }
      this.cable.visible = false; this.hookMesh.visible = false;
      if (this.winchMode && active && this.candidate) {
        const a = this.candidate.anchor;
        const len = Math.hypot(a.x - v.pos.x, a.z - v.pos.z);
        this._ringY = 0.4 + Math.sin(this.time * 4.2) * 0.06;
        // Lift the ring off the ground for small boulders? Keep at anchor y + .12 for clarity.
        const topY = a.y + 0.16 + this._ringY * 0.2;
        const sc = clamp(len / 10, 0.7, 1.6);
        this.ring.visible = true; this.ring2.visible = true;
        this.ring.position.set(a.x, topY, a.z);
        this.ring.scale.setScalar(sc * (1 + Math.sin(this.time * 5) * 0.05));
        this.ring2.position.set(a.x, topY + 0.03, a.z);
        this.ring2.scale.setScalar(sc * (1.5 + Math.sin(this.time * 5 + 1) * 0.1));
        this.ringMat.opacity = 0.78 + 0.2 * Math.sin(this.time * 5);
        const cA = this.candidate.type === 'tree' ? 0xffc14d : this.candidate.type === 'rock' ? 0xffe08a : 0x7fe0ff;
        this.ringMat.color.setHex(cA);
      } else {
        this.ring.visible = false; this.ring2.visible = false;
      }
      return;
    }
    // Attached visuals.
    this.ring.visible = false; this.ring2.visible = false;
    const anchor = this.attached;
    this._anchorWrapPoint(anchor, this.anchorPoint);
    const attach = this._attachPointWorld(_ap);
    const dist = attach.distanceTo(this.anchorPoint);
    // Cable follows a sagging curve when slack, straight when taut.
    const sag = clamp((this.spoolLength - dist) * 0.65, 0.04, 4.2);
    const c1 = this._c1.copy(attach).lerp(this.anchorPoint, 0.5); c1.y -= sag * 1.6;
    const curve = new THREE.QuadraticBezierCurve3(attach, c1, this.anchorPoint);
    const camPos = camera.position;
    const pos = this.cable.geometry.attributes.position.array;
    const halfW = 0.052;
    const pts = this._curvePts || (this._curvePts = []);
    for (let i = 0; i <= SEGS; i++) curve.getPoint(i / SEGS, pts[i] || (pts[i] = new THREE.Vector3()));
    for (let i = 0; i <= SEGS; i++) {
      const p = pts[i];
      const pn = pts[Math.min(SEGS, i + 1)], pp = pts[Math.max(0, i - 1)];
      _tmp.subVectors(pn, pp).normalize();
      _dir.subVectors(camPos, p).normalize();
      _aw.crossVectors(_tmp, _dir).normalize();
      if (!isFinite(_aw.x)) _aw.set(1, 0, 0);
      const o = i * 6;
      pos[o] = p.x + _aw.x * halfW; pos[o + 1] = p.y + _aw.y * halfW; pos[o + 2] = p.z + _aw.z * halfW;
      pos[o + 3] = p.x - _aw.x * halfW; pos[o + 4] = p.y - _aw.y * halfW; pos[o + 5] = p.z - _aw.z * halfW;
    }
    this.cable.geometry.attributes.position.needsUpdate = true;
    this.cable.visible = true;
    this.hookMesh.visible = true;
    this.hookMesh.position.copy(this.anchorPoint);
    const tensionGlow = clamp(this.tensionRatio, 0, 1);
    this.cable.material.color.setRGB(0.96 + tensionGlow * 0.04, 0.68 - tensionGlow * 0.25, 0.22 - tensionGlow * 0.1);
    this.cable.material.opacity = 0.92 + Math.sin(this.time * 22) * 0.03 * tensionGlow;
  }

  /** HUD info. */
  getTelemetry() {
    const c = this.candidate;
    return {
      active: !!(this.winchMode || this.attached), attached: !!this.attached,
      label: this.attached ? this.attached.label : (c ? c.anchor.label : null),
      type: this.attached ? this.attached.type : (c ? c.anchor.type : null),
      dynamic: this.attached ? !!this.attached.dynamic : (c ? !!c.anchor.dynamic : false),
      candidateCount: this.candidates.length, candidateIndex: this.candidateIndex,
      candidateDist: c ? c.dist : 0,
      distance: this.distance, cableLength: this.spoolLength, maxRange: this.range,
      tension: this.tension, tensionRatio: this.tensionRatio, maxTension: this.maxTension,
      motor: this.motor, slack: this.slack, side: this.side, winchMode: this.winchMode,
      winchSpeed: this.motorSpeed,
    };
  }
}
