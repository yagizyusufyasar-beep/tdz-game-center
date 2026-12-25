// All DOM UI: loading, title screen, HUD, map, contracts, garage, pause menu and toasts.
import * as THREE from 'three';
import {
  VEHICLES, VEHICLE_BY_ID, EXTERIOR_CATEGORIES, PERFORMANCE_UPGRADES, PERF_ORDER, TIRE_COMPOUNDS, TIRE_ORDER, PAINT_COLORS,
  computeVehicleStats, upgradePrice, exteriorPrice, vehicleSellValue,
} from '../data/vehicles.js';
import {
  GARAGES, FUEL_STATIONS, EXPLORATION_POINTS, HUBS, MISSION_CATEGORY_COLORS, TERRAIN_INFO, WORLD,
} from '../data/worldLayout.js';
import { clamp, formatMoney, formatTime, dist2D } from '../core/MathUtils.js';
import { MapPanel } from './MapPanel.js';
import { FUEL_PRICE } from '../systems/GarageSystem.js';

const $ = (id) => document.getElementById(id);
const CAT_ICONS = { 'Exploration': 'EX', 'Mud Challenge': 'MD', 'Cargo Transport': 'CG', 'Vehicle Recovery': 'VR', 'Timed Off-Road Race': 'RC', 'River Crossing': 'RV', 'Rock Crawl': 'RK', 'Mountain Climbing': 'MT', 'Rescue': 'RS', 'Dangerous Trail': 'TR' };
const PAINT_HEX = Object.fromEntries(PAINT_COLORS.filter(p => p.color != null).map(p => [p.id, p.color]));
const TERRAIN_DOT_COLORS = { asphalt: '#9aa3a8', bridge: '#a7b0b4', gravel: '#b9a78e', dirt: '#b38b62', grass: '#88a45c', forest: '#597548', mud: '#6f5236', mud_shallow: '#866342', sand: '#d6b173', rock: '#9c9488', rock_trail: '#a59b8d', snow: '#e6edf3', swamp: '#5c523a', waterbed: '#6d8c95' };

export class UIManager {
  constructor() {
    this.game = null;
    this.mapPanel = null;
    this.mapState = { centerX: 0, centerZ: 0, zoom: 1.45, dragging: false, moved: false, lastX: 0, lastY: 0 };
    this.garageTab = 'garage';
    this.garageCat = 'bumper';
    this.selectedContractId = null;
    this.lastHud = {};
    this._regionTimer = 0;
    this._cachedRegion = '';
    this._pendingSaveInfo = '';
    this.mapEventsBound = false;
    this._buildTachTicks();
  }

  _buildTachTicks() {
    const g = $('tach-ticks'); if (!g) return;
    let html = '';
    for (let i = 0; i <= 13; i++) {
      const a = (140 + (i / 13) * 260) * Math.PI / 180;
      const major = i % 2 === 0;
      const r1 = 61, r2 = major ? 52 : 56;
      const x1 = 110 + Math.cos(a) * r1, y1 = 92 + Math.sin(a) * r1;
      const x2 = 110 + Math.cos(a) * r2, y2 = 92 + Math.sin(a) * r2;
      html += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(255,255,255,${major ? 0.45 : 0.2})" stroke-width="${major ? 2 : 1.2}"/>`;
    }
    g.innerHTML = html;
  }

  /* ============================ LOADING / START ============================ */
  setLoading(p, text) {
    const fill = $('loading-fill'), st = $('loading-status');
    if (fill) fill.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`;
    if (st && text) st.textContent = text;
  }
  hideLoading() { $('loading-screen').classList.add('hidden'); }
  showStart(hasSave, info = {}) {
    $('loading-screen').classList.add('hidden');
    $('start-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
    const cont = $('btn-continue'), nw = $('btn-new'), rst = $('btn-new-reset');
    if (hasSave) {
      cont.classList.remove('hidden'); rst.classList.remove('hidden'); nw.classList.add('hidden');
      $('continue-info').textContent = info.summary || 'Saved expedition';
    } else {
      cont.classList.add('hidden'); rst.classList.add('hidden'); nw.classList.remove('hidden');
    }
  }
  hideStart() { $('start-screen').classList.add('hidden'); }

  showHUD(visible) { $('hud').classList.toggle('hidden', !visible); }

  bindGame(game) {
    this.game = game;
    this.mapPanel = new MapPanel(game.terrain);
    // Start screen.
    $('btn-new').addEventListener('click', () => this.game.startGame(false));
    $('btn-new-reset').addEventListener('click', () => this.game.startGame(false));
    $('btn-continue').addEventListener('click', () => this.game.startGame(true));

    // Map events.
    const mc = $('map-canvas');
    const getWorld = (e) => {
      const r = mc.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * mc.width, y = (e.clientY - r.top) / r.height * mc.height;
      const halfSpan = WORLD.half / this.mapState.zoom;
      const cx = clamp(this.mapState.centerX, -WORLD.half + halfSpan, WORLD.half - halfSpan);
      const cz = clamp(this.mapState.centerZ, -WORLD.half + halfSpan, WORLD.half - halfSpan);
      const scale = (mc.width / 2) / halfSpan;
      return { x: cx + (x - mc.width / 2) / scale, z: cz + (y - mc.height / 2) / scale, scale };
    };
    mc.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.mapState.dragging = true; this.mapState.moved = false;
      this.mapState.lastX = e.clientX; this.mapState.lastY = e.clientY; this.mapState.startX = e.clientX; this.mapState.startY = e.clientY;
      try { mc.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    mc.addEventListener('pointermove', (e) => {
      const rect = mc.getBoundingClientRect();
      const mx = (e.clientX - rect.left) / rect.width * mc.width, my = (e.clientY - rect.top) / rect.height * mc.height;
      const halfSpan = WORLD.half / this.mapState.zoom, scale = (mc.width / 2) / halfSpan;
      const cx = clamp(this.mapState.centerX, -WORLD.half + halfSpan, WORLD.half - halfSpan);
      const cz = clamp(this.mapState.centerZ, -WORLD.half + halfSpan, WORLD.half - halfSpan);
      const wx = cx + (mx - mc.width / 2) / scale, wz = cz + (my - mc.height / 2) / scale;
      this.mapState.cursorX = wx; this.mapState.cursorZ = wz;
      const inside = wx >= -WORLD.half && wx <= WORLD.half && wz >= -WORLD.half && wz <= WORLD.half;
      const el = $('map-cursor');
      if (el) el.textContent = inside ? `Cursor: X ${Math.round(wx)} · Z ${Math.round(wz)}` : 'Cursor: —';
      if (inside && this.mapPanel) { const h = this.mapPanel.terrain.heightAt(wx, wz); const ee = $('map-elev'); if (ee) ee.textContent = `Elevation ${h >= 0 ? '+' : ''}${h.toFixed(0)} m`; }
      if (!this.mapState.dragging) return;
      if (Math.hypot(e.clientX - this.mapState.startX, e.clientY - this.mapState.startY) > 5) this.mapState.moved = true;
      const dx = e.clientX - this.mapState.lastX, dy = e.clientY - this.mapState.lastY;
      this.mapState.lastX = e.clientX; this.mapState.lastY = e.clientY;
      const r2 = mc.getBoundingClientRect();
      const scaleCss = scale * (r2.width / mc.width);
      this.mapState.centerX -= dx / scaleCss; this.mapState.centerZ -= dy / scaleCss;
      const hs = WORLD.half / this.mapState.zoom;
      this.mapState.centerX = clamp(this.mapState.centerX, -WORLD.half + hs, WORLD.half - hs);
      this.mapState.centerZ = clamp(this.mapState.centerZ, -WORLD.half + hs, WORLD.half - hs);
    });
    const endDrag = (e) => {
      if (!this.mapState.dragging) return;
      this.mapState.dragging = false;
      if (!this.mapState.moved && e.type === 'pointerup') {
        const w = getWorld(e);
        if (w.x > -WORLD.half && w.x < WORLD.half && w.z > -WORLD.half && w.z < WORLD.half) {
          if (this.game && this.game.missions) this.game.setCustomWaypoint(Math.round(w.x), Math.round(w.z));
        }
      }
    };
    mc.addEventListener('pointerup', endDrag);
    mc.addEventListener('pointercancel', endDrag);
    mc.addEventListener('wheel', (e) => { e.preventDefault(); this._mapZoom(e.deltaY > 0 ? -0.25 : 0.25); }, { passive: false });
    mc.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.game) { this.game.clearWaypoint(); this._refreshMapSide(); } });
    $('map-zoom-in').addEventListener('click', () => this._mapZoom(0.35));
    $('map-zoom-out').addEventListener('click', () => this._mapZoom(-0.35));
    $('map-center').addEventListener('click', () => this._centerMapOnPlayer());
    $('map-clear-waypoint').addEventListener('click', () => { this.game.clearWaypoint(); this._refreshMapSide(); });
    $('map-close').addEventListener('click', () => this.game.closeMenu());
    $('map-open-contracts').addEventListener('click', () => this.game.openContracts());
    $('map-recover').addEventListener('click', () => this.game.recoverToGarage());
    // Contracts.
    $('contracts-close').addEventListener('click', () => this.game.closeMenu());
    $('contracts-list').addEventListener('click', (e) => {
      const el = e.target.closest('.contract-item'); if (!el) return;
      this.selectedContractId = el.dataset.id; this.renderContracts(); this.game.audio?.playEvent('ui_click');
    });
    $('cd-accept').addEventListener('click', () => {
      if (!this.selectedContractId) return;
      const r = this.game.missions.acceptMission(this.selectedContractId);
      if (r.ok) { this.game.closeMenu(); } else { this.toast(r.message, 'warn'); }
    });
    $('cd-abandon').addEventListener('click', () => {
      const r = this.game.missions.abandonMission(false);
      if (r.ok) { this.renderContracts(); }
    });
    // Garage.
    $('garage-close').addEventListener('click', () => this.game.closeGarage());
    $('garage-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]'); if (!b) return;
      this.garageTab = b.dataset.tab; this._garageToast(''); this.renderGarage(); this.game.audio?.playEvent('ui_click');
    });
    $('garage-content').addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]'); if (!b || b.disabled) return;
      this._handleGarageAction(b);
    });
    // Pause.
    $('pause-resume').addEventListener('click', () => this.game.resumeFromPause());
    $('pause-save').addEventListener('click', () => { this.game.saveGame(true); this._updatePauseInfo(); });
    $('pause-map').addEventListener('click', () => this.game.openMapFromPause());
    $('pause-controls').addEventListener('click', () => { $('pause-controls-panel').classList.toggle('hidden'); });
    $('pause-recover').addEventListener('click', () => this.game.recoverToGarage());
    $('pause-restart').addEventListener('click', () => this.game.newExpeditionFromPause());
    $('vol-master').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value); $('vol-master-val').textContent = `${Math.round(v * 100)}%`;
      this.game.audio?.setVolume(v); this.game.settings.volume = v;
    });
    $('cam-dist').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value); $('cam-dist-val').textContent = `${v.toFixed(1)} m`;
      this.game.cameraSystem.distanceTarget = v; this.game.cameraSystem.distance = v;
    });
    $('weather-btns').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-w]'); if (!b) return;
      this.game.setWeatherPreview(b.dataset.w);
      this._markWeatherButtons(b.dataset.w);
    });
    // Initial control values.
    $('vol-master').value = this.game.settings.volume ?? 0.8; $('vol-master-val').textContent = `${Math.round((this.game.settings.volume ?? 0.8) * 100)}%`;
    $('cam-dist').value = this.game.cameraSystem.distanceTarget; $('cam-dist-val').textContent = `${this.game.cameraSystem.distanceTarget.toFixed(1)} m`;
  }

  _markWeatherButtons(id) {
    document.querySelectorAll('#weather-btns button').forEach(b => b.classList.toggle('active', b.dataset.w === id));
  }
  _updatePauseInfo() {
    const info = $('pause-save-info');
    if (info && this.game) info.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /* ============================ TOASTS ============================ */
  toast(text, type = 'info', duration = 3800) {
    const wrap = $('toasts'); if (!wrap) return;
    while (wrap.children.length >= 5) wrap.removeChild(wrap.firstChild);
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = text;
    wrap.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 380); }, duration);
  }
  _garageToast(text, type = '') {
    const el = $('garage-toast'); if (!el) return;
    el.textContent = text; el.className = 'garage-toast ' + type;
    clearTimeout(this._garageToastTimer);
    if (text) this._garageToastTimer = setTimeout(() => { if (el.textContent === text) { el.textContent = ''; } }, 4500);
  }

  /* ============================ HUD UPDATE ============================ */
  update(dt) {
    const g = this.game; if (!g || !g.ready) return;
    if (g.state === 'playing' || g.state === 'garage' || g.state === 'paused' || g.state === 'map' || g.state === 'contracts') this._updateHUD(dt);
    if (g.state === 'map') this._drawMap();
  }

  _currentPose() {
    const g = this.game;
    if (g.inVehicle) {
      const p = g.physics;
      const f = { x: 0, y: 0, z: 1 }; // forward vector from quat
      const q = p.quat;
      const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      const yaw = Math.atan2(fx, fz);
      return { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw };
    }
    return { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z, yaw: g.player.yaw };
  }

  _activeCheckpointInfo() {
    const ms = this.game.missions; const cp = ms.activeCheckpoint();
    if (!cp) return null;
    return { x: cp.x, z: cp.z, radius: cp.radius, label: cp.label, color: ms.activeColor() };
  }

  _targetForGuidance() {
    const ms = this.game.missions;
    const cp = this._activeCheckpointInfo();
    if (cp) return { ...cp, kind: 'mission' };
    if (ms.waypoint) return { x: ms.waypoint.x, z: ms.waypoint.z, label: ms.waypoint.label, color: '#8be29c', kind: 'waypoint' };
    return null;
  }

  _updateHUD(dt) {
    const g = this.game, gar = g.garage, env = g.weather.env, ms = g.missions, pose = this._currentPose();
    const ph = g.physics, inV = g.inVehicle;
    const cache = this.lastHud;
    // Wallet / XP.
    const creditsStr = formatMoney(gar.credits);
    if (cache.credits !== creditsStr) { cache.credits = creditsStr; $('hud-credits').textContent = creditsStr; $('garage-credits') && ($('garage-credits').textContent = creditsStr); }
    const li = gar.levelInfo;
    const xpStr = `${li.current} / ${li.next} XP`;
    if (cache.xp !== li.level + ':' + xpStr) {
      cache.xp = li.level + ':' + xpStr;
      $('hud-level').textContent = `LV ${li.level}`; $('hud-xp').textContent = xpStr;
      $('hud-xp-fill').style.width = `${Math.round(clamp(li.current / li.next, 0, 1) * 100)}%`;
    }
    // Region + clock + weather.
    this._regionTimer -= dt;
    if (this._regionTimer <= 0) {
      this._regionTimer = 0.4;
      this._cachedRegion = g.terrain.regionNameAt(pose.x, pose.z);
      $('hud-region-name').textContent = this._cachedRegion;
      $('hud-location').textContent = this._cachedRegion;
    }
    const timeStr = env.timeString;
    if (cache.time !== timeStr) { cache.time = timeStr; $('hud-time').textContent = timeStr; }
    const wLabel = env.weatherLabel + (env.isNight ? ' · Night' : '');
    if (cache.weather !== wLabel) { cache.weather = wLabel; $('hud-weather').textContent = wLabel; }
    const elev = g.terrain.heightAt(pose.x, pose.z);
    const coords = `X ${Math.round(pose.x)} · Z ${Math.round(pose.z)} · EL ${elev >= 0 ? '+' : ''}${elev.toFixed(0)} M`;
    if (cache.coords !== coords) { cache.coords = coords; $('hud-coords').textContent = coords; }
    const disc = `EXPLORATION ${ms.discoveredCount()} / ${EXPLORATION_POINTS.length}`;
    if (cache.disc !== disc) { cache.disc = disc; $('hud-discovery').textContent = disc; }

    // Objective panel.
    this._updateObjective(pose);

    // Driving cluster.
    $('drive-cluster').classList.toggle('hidden', !inV);
    $('terrain-chip').classList.toggle('hidden', !inV);
    $('foot-hud').classList.toggle('hidden', inV);
    $('hud').classList.toggle('foot-mode', !inV);
    if (inV) {
      const def = g.physics.def, st = g.physics.stats;
      const speed = Math.round(ph.speedKmh);
      if (cache.speed !== speed) { cache.speed = speed; $('hud-speed').textContent = speed; }
      const red = def.engine.redlineRpm;
      const frac = clamp(ph.rpm / (red * 1.08), 0, 1);
      const prog = $('tach-progress');
      if (cache.tach !== frac.toFixed(3)) {
        cache.tach = frac.toFixed(3);
        prog.style.strokeDasharray = '100';
        prog.style.strokeDashoffset = `${(100 * (1 - frac)).toFixed(1)}`;
        $('tach-needle').style.transform = `rotate(${(230 + frac * 260).toFixed(1)}deg)`;
        $('tach-needle').style.transformOrigin = '110px 92px';
      }
      if (cache.gear !== ph.gearLabel) { cache.gear = ph.gearLabel; $('hud-gear').textContent = ph.gearLabel; }
      const dtLabel = def.drivetrain.type === 'RWD' ? (ph.special && def.drivetrain.specialEngagesFront ? '4WD' : 'RWD') : def.drivetrain.type;
      const mode = `${dtLabel} · ${ph.special ? 'LOW' : 'HIGH'}${ph.diffStage >= 2 && ph.special ? ' · LOCK' : ''}`;
      if (cache.mode !== mode) { cache.mode = mode; $('hud-mode').textContent = mode; }
      // Indicator chips.
      const setChip = (id, text, cls) => { const el = $(id); if (!el) return; if (el.textContent !== text) el.textContent = text; el.className = 'chip' + (cls ? ' ' + cls : ''); };
      setChip('ind-awd', dtLabel + (ph.special ? ' 4L' : ''), ph.engineOn ? 'on' : '');
      const diffLocked = ph.special && ph.diffStage >= 2;
      setChip('ind-diff', 'DIFF ' + st.lockLabel, diffLocked ? 'on amber' : (st.diffStage >= 1 ? 'warn' : ''));
      setChip('ind-low', 'LOW RANGE', ph.special ? 'on amber' : '');
      setChip('ind-engine', ph.cranking > 0 ? 'STARTING' : (ph.engineOn ? 'ENGINE' : 'ENGINE OFF'), ph.engineOn ? 'on' : (ph.cranking > 0 ? 'warn' : 'warn'));
      setChip('ind-brake', ph.handbrake > 0.2 ? 'HANDBRAKE' : 'BRAKE', (ph.handbrake > 0.2 || (ph.brake > 0.2 && ph.speedKmh < 3)) ? 'on red' : '');
      const wt = g.winch.getTelemetry();
      setChip('ind-winch', wt.attached ? `WINCH ${(wt.tension / 1000).toFixed(0)}kN` : 'WINCH', wt.attached ? 'on cyan' : (wt.winchMode ? 'warn' : ''));
      // Bars.
      const fuelPct = clamp(ph.fuel / st.fuelCapacity, 0, 1) * 100;
      $('bar-fuel').style.width = fuelPct + '%';
      $('bar-fuel').style.background = fuelPct < 15 ? 'linear-gradient(90deg,#b8382c,#ff6657)' : '';
      $('val-fuel').textContent = `${ph.fuel.toFixed(0)} L`;
      const tempPct = clamp((ph.temp - 40) / 85, 0, 1) * 100;
      $('bar-temp').style.width = tempPct + '%';
      $('bar-temp').classList.toggle('hot', ph.temp > 104);
      $('val-temp').textContent = `${ph.temp.toFixed(0)}°C`;
      const body = ph.instance.health.body;
      $('bar-body').style.width = clamp(body, 0, 100) + '%';
      $('bar-body').classList.toggle('low', body < 35);
      $('val-body').textContent = `${Math.round(body)}%`;
      const h = ph.instance.health;
      const tiresAvg = h.tires.reduce((a, b) => a + b, 0) / h.tires.length;
      const setDmg = (id, text, low) => { const el = $(id); el.textContent = text; el.classList.toggle('low', low); };
      setDmg('val-engine', `ENG ${Math.round(h.engine)}%`, h.engine < 35);
      setDmg('val-tires', `TYRES ${Math.round(tiresAvg)}%`, tiresAvg < 35);
      setDmg('val-susp', `SUSP ${Math.round(h.suspension)}%`, h.suspension < 35);
      setDmg('val-tank', `TANK ${Math.round(h.fuelTank)}%`, h.fuelTank < 35);
      // Terrain chip.
      const surf = ph.surface;
      if (surf) {
        const tire = st.tire;
        const gripEff = clamp(surf.grip * (tire.grip[surf.family] ?? 1), 0, 1.3);
        const wet = surf.wetness > 0.28, snowCov = surf.snowAmount > 0.3 && surf.type !== 'snow';
        const waterTxt = surf.waterDepth > 0.1 ? `WATER ${surf.waterDepth.toFixed(1)} M · ` : '';
        const tName = surf.label + (surf.waterDepth > 0.1 ? ' (submerged)' : '');
        const sub = `${waterTxt}GRIP ${Math.round(gripEff * 100)}% · ${wet ? 'WET' : snowCov ? 'SNOW COVER' : 'DRY'} · SINK ${Math.round((surf.sink || 0) * 100)} CM`;
        if (cache.terrain !== tName + sub) {
          cache.terrain = tName + sub;
          $('hud-terrain').textContent = tName;
          $('hud-terrain-sub').textContent = sub;
          $('terrain-dot').style.background = TERRAIN_DOT_COLORS[surf.type] || '#9aa7ad';
        }
      }
      // Warnings.
      const warns = [];
      if (!ph.engineOn && ph.cranking <= 0 && ph.fuel > 0.5) warns.push('ENGINE OFF — press R to start');
      if (ph.fuel / st.fuelCapacity < 0.12) warns.push('LOW FUEL — find a fuel station');
      if (ph.temp > 105) warns.push('ENGINE OVERHEATING — reduce load');
      if (ph.waterDepth > st.wadingDepth * 0.82) warns.push('DEEP WATER — engine intake risk');
      if (h.tires.some(t => t <= 0)) warns.push('TYRE DESTROYED — press H to fit spare');
      if (h.engine < 28) warns.push('ENGINE DAMAGE — reduced power');
      const warnText = warns.slice(0, 2).join('  ·  ');
      if (cache.warn !== warnText) {
        cache.warn = warnText; const el = $('hud-warning');
        el.textContent = warnText; el.classList.toggle('hidden', !warnText);
      }
      // Recover hint.
      $('recover-hint').classList.toggle('hidden', !(ph.rolloverTimer > 0.75));
      // Winch panel + marker.
      this._updateWinch(wt);
    } else {
      $('winch-panel').classList.add('hidden'); $('winch-marker').classList.add('hidden'); $('recover-hint').classList.add('hidden');
      // On foot warnings: show fuel/engine warnings lightly.
      const warnText = ''; const el = $('hud-warning'); if (cache.warn !== warnText) { cache.warn = warnText; el.classList.add('hidden'); }
    }
    // Interaction prompt.
    const prompt = g.getInteractionPrompt();
    const ip = $('interact-prompt');
    if (prompt) {
      ip.classList.remove('hidden');
      $('interact-key').textContent = prompt.key || 'E';
      $('interact-text').textContent = prompt.text;
    } else ip.classList.add('hidden');

    // Mission popup.
    const mp = $('mission-popup');
    if (ms.popup) { mp.classList.remove('hidden'); } else mp.classList.add('hidden');

    // Compass + minimap.
    const targets = [];
    const tcp = this._activeCheckpointInfo();
    if (tcp) targets.push({ x: tcp.x, z: tcp.z, color: tcp.color });
    if (ms.waypoint) targets.push({ x: ms.waypoint.x, z: ms.waypoint.z, color: '#8be29c' });
    const heading = (((Math.PI - pose.yaw) * 180 / Math.PI) % 360 + 360) % 360;
    this.mapPanel.drawCompass($('compass-canvas'), { heading, x: pose.x, z: pose.z, targets });
    this.mapPanel.drawMinimap($('minimap-canvas'), {
      x: pose.x, z: pose.z, yaw: pose.yaw, discovered: ms.discovered, garagesOwned: gar.ownedGarages,
      camps: g.world.campPads, activeCp: tcp, waypoint: ms.waypoint, dynamicVehicles: g.world.dynamicVehicles, range: 250,
    });
    // Damage vignette intensity.
    let low = 0;
    if (inV) { const hh = g.physics.instance.health; low = clamp((35 - Math.min(hh.body, hh.engine, hh.suspension)) / 35, 0, 1); }
    const dv = $('damage-vignette'); if (dv) dv.style.opacity = (low * 0.85).toFixed(2);
  }

  _updateObjective(pose) {
    const g = this.game, ms = g.missions;
    const m = ms.activeMission();
    const catEl = $('obj-category');
    if (m) {
      const cp = ms.activeCheckpoint();
      $('obj-kicker').textContent = 'CURRENT CONTRACT';
      $('obj-title').textContent = m.title;
      catEl.classList.remove('hidden');
      catEl.textContent = m.category;
      catEl.style.background = 'rgba(255,255,255,0.08)';
      catEl.style.color = MISSION_CATEGORY_COLORS[m.category] || '#ffd15c';
      let descText = cp ? (cp.action === 'load' ? `Load ${m.cargo?.name || 'cargo'} at ${cp.label.replace(/^Load .* at /, '')}` : cp.label) : '';
      if (m.cargo && !ms.active.cargoLoaded && ms.active.stage === 0) descText = `Pick up: ${m.cargo.name} (${m.cargo.weight} kg) — ${cp.label}`;
      if (m.cargo && ms.active.cargoLoaded && cp) descText = `Deliver to: ${cp.label.replace(/^Unload (at )?/, '')} — ${m.cargo.name} aboard`;
      if (m.id === 'lost_surveyor' && ms.active.rescued) descText = 'Surveyor aboard — return to Pinewood Garage';
      $('obj-desc').textContent = descText || m.desc;
      // Dots.
      let dots = '';
      for (let i = 0; i < m.checkpoints.length; i++) dots += `<span class="obj-dot ${i < ms.active.stage ? 'done' : i === ms.active.stage ? 'current' : ''}"></span>`;
      $('obj-dots').innerHTML = dots;
      const timerEl = $('obj-timer');
      if (m.timeLimit) {
        const rem = ms.timeRemaining();
        timerEl.classList.remove('hidden');
        timerEl.textContent = formatTime(rem);
        timerEl.classList.toggle('danger', rem < 30);
      } else timerEl.classList.add('hidden');
      const dist = cp ? dist2D(pose.x, pose.z, cp.x, cp.z) : 0;
      $('obj-next').textContent = cp ? ((!ms.active.timerStarted && m.timeLimit) ? 'TIMER STARTS AT FIRST GATE' : `STAGE ${ms.active.stage + 1}/${m.checkpoints.length}`) : '';
      $('obj-distance').textContent = cp ? `${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(2) + ' km'} to gate` : '';
      const color = MISSION_CATEGORY_COLORS[m.category] || '#f2ab3c';
      document.querySelector('.objective-panel').style.borderLeftColor = color;
      $('obj-kicker').style.color = color;
    } else if (ms.waypoint) {
      const w = ms.waypoint;
      $('obj-kicker').textContent = 'GPS WAYPOINT';
      $('obj-kicker').style.color = '#8be29c';
      catEl.classList.add('hidden');
      $('obj-title').textContent = w.label || 'Custom waypoint';
      $('obj-desc').textContent = 'Custom marker placed on the expedition map.';
      $('obj-dots').innerHTML = '';
      $('obj-timer').classList.add('hidden');
      const d = dist2D(pose.x, pose.z, w.x, w.z);
      $('obj-next').textContent = 'CUSTOM MARKER';
      $('obj-distance').textContent = `${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(2) + ' km'}`;
      document.querySelector('.objective-panel').style.borderLeftColor = '#8be29c';
    } else {
      $('obj-kicker').textContent = 'CURRENT CONTRACT';
      $('obj-kicker').style.color = '';
      catEl.classList.add('hidden');
      $('obj-title').textContent = 'No active contract';
      $('obj-desc').innerHTML = 'Open the contract log with <b>J</b> or visit a notice board to pick a job.';
      $('obj-dots').innerHTML = '';
      $('obj-timer').classList.add('hidden');
      $('obj-next').textContent = `Explore freely — ${EXPLORATION_POINTS.length - ms.discoveredCount()} discoveries remain.`;
      $('obj-distance').textContent = '';
      document.querySelector('.objective-panel').style.borderLeftColor = 'var(--amber)';
    }
  }

  _updateWinch(wt) {
    const el = $('winch-panel'), marker = $('winch-marker');
    if (!wt.active || !this.game.inVehicle) { el.classList.add('hidden'); marker.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    let state = 'SELECTING';
    if (wt.attached) {
      if (wt.motor === -1) state = wt.tensionRatio > 0.96 ? 'STALLED · MAX TENSION' : 'RETRACTING';
      else if (wt.motor === 1) state = 'EXTENDING';
      else state = wt.tensionRatio > 0.05 ? 'HOLDING LOAD' : (wt.slack > 0.15 ? 'SLACK' : 'ATTACHED');
    }
    $('winch-state').textContent = state;
    $('winch-label').textContent = wt.label || 'Searching…';
    $('winch-type').textContent = wt.attached ? (wt.type + (wt.dynamic ? ' · RECOVERY' : '') + ' · ' + wt.side.toUpperCase()) : (wt.candidateCount ? `${wt.type} · ${wt.candidateIndex + 1}/${wt.candidateCount}` : 'NO ANCHOR');
    $('winch-dist').textContent = wt.attached ? `${wt.distance.toFixed(1)} m` : (wt.candidateDist ? `${wt.candidateDist.toFixed(1)} m` : '—');
    $('winch-cable').textContent = wt.attached ? `${wt.cableLength.toFixed(1)} / ${Math.round(wt.maxRange)} m` : `${Math.round(wt.maxRange)} m max`;
    $('winch-tension').textContent = `${(wt.tension / 1000).toFixed(1)} kN`;
    $('winch-tension-fill').style.width = `${Math.round(clamp(wt.tensionRatio, 0, 1) * 100)}%`;
    $('winch-key-f').textContent = wt.attached ? 'Detach' : 'Attach';
    let hint = 'Hold Q to reel in, Z to pay out line. Cable tension pulls the vehicle physically toward the anchor.';
    if (!wt.attached) hint = wt.candidateCount ? 'Press T to cycle anchors. Trees, boulders and other vehicles all work. Press F to attach.' : 'No anchor in range. Drive closer to a tree, boulder or stranded vehicle, then press T.';
    else if (wt.tensionRatio > 0.95) hint = 'Winch at maximum tension — add throttle gently or extend slightly to reset the load.';
    else if (wt.slack > 0.15) hint = 'Cable is slack. Hold Q to take up the slack.';
    else if (wt.dynamic) hint = 'Pulling a stranded vehicle. Reel in until it breaks free — or reach it and press E to secure the tow.';
    $('winch-hint').textContent = hint;
    // Project anchor marker.
    const anchor = wt.attached ? this.game.winch.attached : (this.game.winch.candidate ? this.game.winch.candidate.anchor : null);
    if (anchor) {
      const v = new THREE.Vector3(anchor.x, anchor.y + (anchor.height || 1.2) + 1.0, anchor.z);
      v.project(this.game.camera);
      if (v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1) {
        const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
        marker.classList.remove('hidden');
        marker.style.transform = `translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px)`;
        $('winch-marker-label').textContent = `${anchor.label.toUpperCase()}${wt.attached ? ` · ${(wt.tension / 1000).toFixed(1)} kN` : ` · ${Math.round(wt.candidateDist)} m`}`;
      } else marker.classList.add('hidden');
    } else marker.classList.add('hidden');
  }

  showMissionPopup(info) {
    $('mp-title').textContent = info.title;
    $('mp-reward').textContent = `+${formatMoney(info.total)}${info.bonus ? `  (incl. ${formatMoney(info.bonus)} time bonus)` : ''}`;
    $('mp-details').textContent = `+${info.xp} XP  ·  COMPLETED IN ${formatTime(info.elapsed)}`;
  }

  /* ============================ MAP ============================ */
  showMap() {
    $('map-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
    this._centerMapOnPlayer();
    this._refreshMapSide();
  }
  hideMap() { $('map-screen').classList.add('hidden'); }
  _centerMapOnPlayer() {
    const p = this._currentPose();
    this.mapState.centerX = p.x; this.mapState.centerZ = p.z;
    if (this.mapState.zoom < 1.6) this.mapState.zoom = 1.85;
    const hs = WORLD.half / this.mapState.zoom;
    this.mapState.centerX = clamp(this.mapState.centerX, -WORLD.half + hs, WORLD.half - hs);
    this.mapState.centerZ = clamp(this.mapState.centerZ, -WORLD.half + hs, WORLD.half - hs);
    $('map-region').textContent = this.game.terrain.regionNameAt(p.x, p.z);
  }
  _mapZoom(delta) {
    this.mapState.zoom = clamp(this.mapState.zoom + delta, 1.0, 4.5);
    const hs = WORLD.half / this.mapState.zoom;
    this.mapState.centerX = clamp(this.mapState.centerX, -WORLD.half + hs, WORLD.half - hs);
    this.mapState.centerZ = clamp(this.mapState.centerZ, -WORLD.half + hs, WORLD.half - hs);
  }
  _refreshMapSide() {
    const ms = this.game.missions, gar = this.game.garage;
    const w = ms.waypoint;
    $('map-waypoint-info').textContent = w ? `${w.label} · X ${Math.round(w.x)} · Z ${Math.round(w.z)}` : 'No custom waypoint';
    const m = ms.activeMission();
    if (m) {
      const cp = ms.activeCheckpoint();
      const rem = m.timeLimit ? ` · ${formatTime(ms.timeRemaining())} left` : '';
      $('map-mission').innerHTML = `<b>${m.title}</b><br>Stage ${ms.active.stage + 1}/${m.checkpoints.length}: ${cp ? cp.label : ''}${rem}`;
    } else {
      $('map-mission').textContent = 'No active contract. Accept one from the contract log or a notice board.';
    }
    const p = this._currentPose();
    $('map-pos').textContent = `Position: X ${Math.round(p.x)} · Z ${Math.round(p.z)} · ${this.game.terrain.regionNameAt(p.x, p.z)}`;
  }
  _drawMap() {
    if (!this.mapPanel) return;
    const g = this.game, ms = g.missions, gar = g.garage, pose = this._currentPose();
    const st = this.mapState;
    const activeCp = this._activeCheckpointInfo();
    this.mapPanel.drawMap($('map-canvas'), {
      centerX: st.centerX, centerZ: st.centerZ, zoom: st.zoom, cursorX: st.cursorX, cursorZ: st.cursorZ,
      player: { x: pose.x, z: pose.z, yaw: pose.yaw }, discovered: ms.discovered, garagesOwned: gar.ownedGarages,
      camps: g.world.campPads, activeCp, waypoint: ms.waypoint, dynamicVehicles: g.world.dynamicVehicles,
    });
  }

  /* ============================ CONTRACTS ============================ */
  showContracts() {
    $('contracts-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
    const list = this.game.missions.list();
    if (!this.selectedContractId) {
      const active = list.find(x => x.status === 'active');
      const avail = list.find(x => x.status === 'available');
      this.selectedContractId = (active || avail || list[0]).def.id;
    }
    this.renderContracts();
  }
  hideContracts() { $('contracts-screen').classList.add('hidden'); }
  renderContracts() {
    const ms = this.game.missions;
    const list = ms.list();
    const done = list.filter(x => x.status === 'completed').length;
    $('contracts-summary').textContent = `${done} / ${list.length} completed · ${ms.discoveredCount()}/${EXPLORATION_POINTS.length} discoveries`;
    const wrap = $('contracts-list');
    wrap.innerHTML = list.map(({ def: m, status, lockedReason }) => `
      <button class="contract-item ${status} ${this.selectedContractId === m.id ? 'selected' : ''}" data-id="${m.id}">
        <span class="ci-icon">${CAT_ICONS[m.category] || 'CT'}</span>
        <span><span class="ci-cat" style="color:${MISSION_CATEGORY_COLORS[m.category] || '#72d4e6'}">${m.category}</span>
          <div class="ci-title">${m.title}</div>
          <div class="ci-sub">${status === 'locked' ? lockedReason : status === 'completed' ? 'Completed — rewards collected' : status === 'active' ? 'In progress — track on HUD' : m.hint}</div>
        </span>
        <span class="ci-right"><div class="ci-reward">${formatMoney(m.reward)}</div><div class="ci-status ${status}">${status}</div></span>
      </button>`).join('');
    const item = list.find(x => x.def.id === this.selectedContractId) || list[0];
    if (!item) return;
    this.selectedContractId = item.def.id;
    const m = item.def;
    $('cd-category').textContent = `${m.category}  ·  DIFFICULTY ${'★'.repeat(m.difficulty)}${'☆'.repeat(5 - m.difficulty)}`;
    $('cd-category').style.color = MISSION_CATEGORY_COLORS[m.category] || '#f2ab3c';
    $('cd-title').textContent = m.title;
    $('cd-desc').textContent = m.desc;
    $('cd-reward').textContent = formatMoney(m.reward);
    $('cd-xp').textContent = `+${m.xp}`;
    $('cd-time').textContent = m.timeLimit ? formatTime(m.timeLimit) : 'Untimed';
    $('cd-status').textContent = item.status === 'locked' ? 'LOCKED' : item.status.toUpperCase();
    $('cd-status').style.color = item.status === 'locked' ? 'var(--dim)' : item.status === 'available' ? 'var(--green)' : item.status === 'active' ? 'var(--amber)' : 'var(--cyan)';
    $('cd-checkpoints').innerHTML = m.checkpoints.map((cp, i) => `<li class="${cp.action ? 'action' : ''}"><b>${String(i + 1).padStart(2, '0')}</b><span>${cp.label}${cp.action ? ` <em style="color:var(--amber);font-style:normal;font-size:10px;letter-spacing:1px">[${cp.action.toUpperCase()}]</em>` : ''}</span></li>`).join('');
    $('cd-hint').textContent = m.hint + (item.lockedReason ? `  ·  ${item.lockedReason}` : '');
    const accept = $('cd-accept'), abandon = $('cd-abandon');
    accept.classList.toggle('hidden', item.status !== 'available');
    abandon.classList.toggle('hidden', item.status !== 'active');
    accept.disabled = item.status !== 'available';
    if (item.status === 'available') accept.querySelector('span').textContent = 'ACCEPT CONTRACT';
    if (item.status === 'completed') { $('cd-hint').textContent = 'Contract completed. Rewards have been paid into your account.'; }
  }

  /* ============================ GARAGE ============================ */
  showGarage() {
    $('garage-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
    this._garageToast('');
    this.renderGarage();
  }
  hideGarage() { $('garage-screen').classList.add('hidden'); }

  renderGarage() {
    const g = this.game, gar = g.garage, def = gar.activeDef, inst = gar.activeInst;
    $('garage-vehicle-name').textContent = def.name;
    $('garage-vehicle-class').textContent = def.category;
    $('garage-credits').textContent = formatMoney(gar.credits);
    $('garage-title').textContent = 'IRONCREST GARAGE';
    document.querySelectorAll('#garage-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === this.garageTab));
    const content = $('garage-content');
    if (this.garageTab === 'garage') content.innerHTML = this._garageTabGarage();
    else if (this.garageTab === 'customize') content.innerHTML = this._garageTabCustomize();
    else if (this.garageTab === 'performance') content.innerHTML = this._garageTabPerformance();
    else content.innerHTML = this._garageTabService();
    this._renderGarageStats();
  }

  _garageTabGarage() {
    const g = this.game, gar = g.garage;
    const locs = GARAGES.map(gd => {
      const owned = gar.garageOwned(gd.id);
      return `<div class="g-loc"><div><b>${gd.name}</b><small>${gd.region} · ${owned ? 'Service bay & recovery point online' : 'Locked outpost — unlock to enable recovery & services'}</small></div>
        ${owned ? `<span class="g-price owned">OWNED</span>` : `<button class="g-btn primary" data-action="unlock-garage" data-id="${gd.id}" ${gar.credits < gd.price ? 'disabled' : ''}>UNLOCK ${formatMoney(gd.price)}</button>`}</div>`;
    }).join('');
    const ownedCards = gar.vehicles.map(v => {
      const d = VEHICLE_BY_ID[v.id], st = computeVehicleStats(d, v);
      const active = gar.activeVehicleId === v.id;
      const sellVal = vehicleSellValue(d, v);
      const cond = Math.round((v.health.engine + v.health.body + v.health.suspension + v.health.transmission) / 4);
      return `<div class="g-card g-vehicle-card ${active ? 'selected owned' : 'owned'}">
        <div class="g-vehicle-art"><span class="tag">${active ? 'ACTIVE RIG' : d.category.toUpperCase()}</span><span class="ico">${CAT_ICONS[this._styleIcon(d.style)] || '4x4'}</span></div>
        <div class="g-card-top"><div><div class="g-cat">${d.category}</div><h4>${d.name}</h4></div><div class="g-price owned">${formatMoney(d.price || 0)}</div></div>
        <div class="g-desc">${Math.round(st.powerHp)} hp · ${Math.round(st.maxTorque)} Nm · ${Math.round(st.mass)} kg · ${Math.round(st.topSpeed * 3.6)} km/h</div>
        <div class="g-note">${Math.round(v.odometer || 0)} km · Condition ${cond}% · Fuel ${v.fuel.toFixed(0)}/${st.fuelCapacity.toFixed(0)} L</div>
        <div class="g-card-actions">
          ${active ? '<button class="g-btn owned-btn" disabled>IN USE</button>' : `<button class="g-btn primary" data-action="select-vehicle" data-id="${v.id}">SET ACTIVE</button>`}
          ${gar.vehicles.length > 1 ? `<button class="g-btn danger" data-action="sell-vehicle" data-id="${v.id}">SELL ${formatMoney(sellVal)}</button>` : ''}
        </div></div>`;
    }).join('');
    const showroom = VEHICLES.filter(d => d.price > 0).map(d => {
      const owned = gar.hasVehicle(d.id);
      return `<div class="g-card g-vehicle-card ${owned ? 'owned' : ''}">
        <div class="g-vehicle-art"><span class="tag">${d.category.toUpperCase()}</span><span class="ico">${CAT_ICONS[this._styleIcon(d.style)] || '4x4'}</span></div>
        <div class="g-card-top"><div><h4>${d.name}</h4></div><div class="g-price ${owned ? 'owned' : (gar.credits < d.price ? 'cant' : '')}">${formatMoney(d.price)}</div></div>
        <div class="g-desc">${d.desc}</div>
        <div class="g-note">${Math.round(d.engine.powerHp)} hp · ${d.engine.maxTorque} Nm · ${d.mass} kg · ${d.engine.consumption} L/h</div>
        <div class="g-card-actions">${owned ? '<button class="g-btn owned-btn" disabled>IN YOUR GARAGE</button>' : `<button class="g-btn primary" data-action="buy-vehicle" data-id="${d.id}" ${gar.credits < d.price ? 'disabled' : ''}>BUY &amp; DRIVE</button>`}</div>
      </div>`;
    }).join('');
    return `<div class="gsection-title">OUTPOSTS &amp; RECOVERY POINTS</div><div class="g-garage-loc">${locs}</div>
      <div class="gsection-title">MY VEHICLES</div><div class="g-grid">${ownedCards}</div>
      <div class="gsection-title">SHOWROOM · EXPEDITION DEALERSHIP</div><div class="g-grid">${showroom}</div>`;
  }
  _styleIcon(style) { return { suv: 'Exploration', pickup: 'Cargo Transport', heavy: 'Cargo Transport', crawler: 'Rock Crawl', rally: 'Timed Off-Road Race', utility: 'Exploration', military: 'Cargo Transport' }[style] || 'Exploration'; }

  _garageTabCustomize() {
    const g = this.game, gar = g.garage, def = gar.activeDef, inst = gar.activeInst, up = inst.upgrades;
    const chips = EXTERIOR_CATEGORIES.map(c => `<button class="g-option-chip ${this.garageCat === c.key ? 'active' : ''}" data-action="select-cat" data-cat="${c.key}">${c.icon} ${c.name.toUpperCase()}</button>`).join('');
    const cat = EXTERIOR_CATEGORIES.find(c => c.key === this.garageCat) || EXTERIOR_CATEGORIES[0];
    const ownedList = up.ownedExterior[cat.key] || [];
    const cards = cat.options.map(opt => {
      const owned = ownedList.includes(opt.id) || opt.id === cat.options[0].id;
      const equipped = up.exterior[cat.key] === opt.id;
      const price = exteriorPrice(cat.key, opt.id, def);
      const canBuy = owned || price <= gar.credits;
      const swatch = cat.key === 'paint' && opt.id !== 'factory' ? `<div class="g-swatches"><span class="g-swatch" style="background:#${(PAINT_HEX[opt.id] || 0x888888).toString(16).padStart(6, '0')}"></span></div>` : '';
      return `<button class="g-card ${equipped ? 'selected' : ''} ${owned ? 'owned' : ''}" data-action="exterior-option" data-cat="${cat.key}" data-opt="${opt.id}" ${(!owned && price > gar.credits) ? 'disabled' : ''}>
        <div class="g-card-top"><div><h4>${opt.name}</h4></div><div class="g-price ${equipped ? 'equipped' : owned ? 'owned' : ((!owned && price > gar.credits) ? 'cant' : '')}">${equipped ? 'EQUIPPED' : owned ? 'OWNED' : formatMoney(price)}</div></div>
        ${swatch}
        <div class="g-desc">${opt.desc}</div>
        <div class="g-note">${opt.note}</div>
      </button>`;
    }).join('');
    return `<div class="gsection-title">EXTERIOR &amp; RECOVERY GEAR</div><div class="g-option-row">${chips}</div>
      <div class="g-card" style="cursor:default;margin-bottom:12px;border-left:3px solid var(--amber)"><div class="g-card-top"><h4>${cat.icon} ${cat.name}</h4><span class="g-cat">${ownedList.length} / ${cat.options.length} OWNED</span></div><div class="g-desc">Every part is modelled on your vehicle and changes its physical behaviour, protection or capability.</div></div>
      <div class="g-grid">${cards}</div>`;
  }

  _garageTabPerformance() {
    const g = this.game, gar = g.garage, def = gar.activeDef, inst = gar.activeInst, up = inst.upgrades;
    let html = '';
    for (const kind of PERF_ORDER) {
      const defn = PERFORMANCE_UPGRADES[kind];
      const curMax = up.maxTier[kind] || 0;
      const cards = defn.options.map(opt => {
        const tier = opt.tier;
        const equipped = up[kind] === tier;
        let cost = 0; for (let t = curMax + 1; t <= tier; t++) cost += upgradePrice(kind, t, def);
        const owned = tier <= curMax;
        const canBuy = owned || cost <= gar.credits;
        return `<button class="g-card ${equipped ? 'selected' : ''} ${owned ? 'owned' : ''}" data-action="perf-option" data-kind="${kind}" data-tier="${tier}" ${(!owned && cost > gar.credits) ? 'disabled' : ''}>
          <div class="g-card-top"><div><div class="g-cat">TIER ${tier}</div><h4>${opt.name}</h4></div><div class="g-price ${equipped ? 'equipped' : owned ? 'owned' : ((!owned && cost > gar.credits) ? 'cant' : '')}">${equipped ? 'EQUIPPED' : owned ? 'OWNED' : formatMoney(cost)}</div></div>
          <div class="g-desc">${opt.desc}</div><div class="g-note">${opt.note}</div></button>`;
      }).join('');
      html += `<div class="gsection-title">${defn.icon} ${defn.name.toUpperCase()} <span style="color:var(--muted);font-weight:400;letter-spacing:.4px;text-transform:none">${defn.desc}</span></div><div class="g-grid">${cards}</div>`;
    }
    const curTire = up.tires, defTire = def.tireDefault;
    const tires = TIRE_ORDER.map(key => {
      const c = TIRE_COMPOUNDS[key];
      const owned = up.ownedTires.includes(key);
      const equipped = curTire === key;
      const price = upgradePrice('tire', key, def);
      const canBuy = owned || price <= gar.credits;
      const pct = (v) => Math.round((v ?? 1) * 100) + '%';
      return `<div class="g-tire-row ${equipped ? 'equipped' : ''}">
        <div class="g-tire-name">${c.name}${key === defTire ? ' <span style="color:var(--muted);font-weight:400;font-size:10px">· factory compound</span>' : ''}<small>${c.tag}${owned ? '' : ` · ${price > gar.credits ? `<span style="color:var(--red)">${formatMoney(price)} — not enough credits</span>` : formatMoney(price)}`}</small></div>
        <button class="g-btn ${equipped ? 'owned-btn' : 'primary'}" data-action="tire-option" data-tire="${key}" ${equipped || !canBuy ? 'disabled' : ''}>${equipped ? 'FITTED' : owned ? 'FIT' : 'BUY ' + formatMoney(price)}</button>
        <div class="g-tire-stats"><div>MUD<b>${pct(c.grip.mud)}</b></div><div>SAND<b>${pct(c.grip.sand)}</b></div><div>SNOW<b>${pct(c.grip.snow)}</b></div><div>ROCK<b>${pct(c.grip.rock)}</b></div><div>ROAD<b>${pct(c.grip.asphalt)}</b></div></div>
      </div>`;
    }).join('');
    html += `<div class="gsection-title">🛞 TYRES <span style="color:var(--muted);font-weight:400;letter-spacing:.4px;text-transform:none">Tyre choice changes traction, rolling drag, radius and the physical wheel model.</span></div>${tires}`;
    return html;
  }

  _garageTabService() {
    const g = this.game, gar = g.garage, def = gar.activeDef, inst = gar.activeInst;
    const h = inst.health, st = gar.activeStats;
    const repairCost = gar.repairCost(inst, def);
    const missing = Math.max(0, st.fuelCapacity - inst.fuel);
    const fuelCost = missing * FUEL_PRICE;
    const tireAvg = Math.round(h.tires.reduce((a, b) => a + b, 0) / h.tires.length);
    return `<div class="gsection-title">SERVICE BAY · ${def.name.toUpperCase()}</div>
      <div class="g-service-row"><div><h4>Full Mechanical Repair</h4><p>Engine ${Math.round(h.engine)}% · Gearbox ${Math.round(h.transmission)}% · Suspension ${Math.round(h.suspension)}% · Body ${Math.round(h.body)}% · Cooling ${Math.round(h.radiator)}% · Tyres ${tireAvg}% · Fuel tank ${Math.round(h.fuelTank)}%</p></div>
        <button class="g-btn ${repairCost > 0 ? 'primary' : ''}" data-action="repair" ${repairCost <= 0 || gar.credits < repairCost ? 'disabled' : ''}>${repairCost > 0 ? 'REPAIR ' + formatMoney(repairCost) : 'NO REPAIRS NEEDED'}</button></div>
      <div class="g-service-row"><div><h4>Refuel</h4><p>${inst.fuel.toFixed(1)} L / ${st.fuelCapacity.toFixed(0)} L in tank · ${missing > 0.05 ? `${missing.toFixed(1)} L missing at ${formatMoney(FUEL_PRICE)}/L (1 L = 1 game minute of driving consumption)` : 'Tank is full.'}</p></div>
        <button class="g-btn ${missing > 0.05 ? 'primary' : ''}" data-action="refuel" ${missing <= 0.05 || gar.credits <= 0.5 ? 'disabled' : ''}>${missing > 0.05 ? 'REFUEL ' + formatMoney(fuelCost) : 'TANK FULL'}</button></div>
      <div class="g-service-row"><div><h4>Spare Tyre</h4><p>${inst.upgrades.exterior.spareTire === 'fullSize' ? (inst.spareUsed ? 'Spare already used on this trip. Full repair restores it.' : 'Full-size spare fitted. Press H in the field to swap out a damaged tyre once per trip.') : 'No spare tyre fitted. Buy one in Customize → Spare Tyre to enable one emergency field swap (H).'}</p></div>
        <span class="g-price ${inst.upgrades.exterior.spareTire === 'fullSize' && !inst.spareUsed ? 'owned' : ''}">${inst.upgrades.exterior.spareTire === 'fullSize' ? (inst.spareUsed ? 'USED' : 'READY') : 'NOT FITTED'}</span></div>
      <div class="g-service-row"><div><h4>Field Workshops &amp; Fuel Stations</h4><p>Every campsite has a field workshop chest (full repair, $180) and there are fuel stations at Pinewood Valley, Red Mesa and Rustworks Outpost. Drive up, step out and press E to use them.</p></div></div>
      <div class="g-service-row"><div><h4>Odometer &amp; Range</h4><p>Total distance: ${Math.round(inst.odometer || 0)} km · Estimated fuel range: ${Math.round((st.fuelCapacity / Math.max(1, def.engine.consumption * 0.68)) * 100)} km on a full tank at trail load.</p></div></div>`;
  }

  _renderGarageStats() {
    const g = this.game, gar = g.garage, def = gar.activeDef, inst = gar.activeInst;
    const st = computeVehicleStats(def, inst);
    const tire = st.tire;
    const avgGrip = (tire.grip.asphalt + tire.grip.mud + tire.grip.rock + tire.grip.snow + tire.grip.sand) / 5;
    const rows = [
      ['POWER', `${Math.round(st.powerHp)} hp`, clamp(st.powerHp / 620, 0, 1), ''],
      ['TORQUE', `${Math.round(st.maxTorque)} Nm`, clamp(st.maxTorque / 1500, 0, 1), ''],
      ['WEIGHT', `${Math.round(st.mass)} kg`, clamp(st.mass / 6900, 0, 1), 'cy'],
      ['TOP SPEED', `${Math.round(st.topSpeed * 3.6)} km/h`, clamp(st.topSpeed / 60, 0, 1), 'cy'],
      ['LOW RANGE', `${st.lowRange.toFixed(2)} : 1`, clamp(st.lowRange / 4.2, 0, 1), 'gr'],
      ['SUSPENSION TRAVEL', `${Math.round(st.travel * 100)} cm`, clamp(st.travel / 0.6, 0, 1), 'gr'],
      ['GROUND CLEARANCE', `${Math.round(st.clearance * 100)} cm`, clamp(st.clearance / 0.75, 0, 1), 'gr'],
      ['WADING DEPTH', `${Math.round(st.wadingDepth * 100)} cm`, clamp(st.wadingDepth / 2.15, 0, 1), 'gr'],
      ['WINCH PULL', `${(st.winchTension / 1000).toFixed(0)} kN`, clamp(st.winchTension / 70000, 0, 1), ''],
      ['WINCH RANGE', `${st.winchRange} m`, clamp(st.winchRange / 42, 0, 1), ''],
      ['FUEL CAPACITY', `${st.fuelCapacity.toFixed(0)} L`, clamp(st.fuelCapacity / 340, 0, 1), ''],
      ['AVG TYRE GRIP', `${Math.round(avgGrip * 100)}%`, clamp(avgGrip / 1.25, 0, 1), 'cy'],
      ['CARGO LOAD', `${Math.round((1 - st.cargoFactor) * 100)}% reduced`, clamp(1 - st.cargoFactor, 0, 1), 'gr'],
      ['IMPACT PROTECTION', `${Math.round((st.frontProtect + st.bodyProtect * 0.5) * 100)}%`, clamp(st.frontProtect + st.bodyProtect * 0.5, 0, 1), 'gr'],
      ['ROLLOVER PROTECTION', `${Math.round((st.rollProtect + (def.builtInCage ? 0.25 : 0)) * 100)}%`, clamp(st.rollProtect + (def.builtInCage ? 0.25 : 0), 0, 1), 'gr'],
    ];
    const tierLine = (k) => `T${inst.upgrades[k] || 0}`;
    $('garage-stats').innerHTML = `<h3>LIVE PERFORMANCE · ${def.name.toUpperCase()}</h3>
      ${rows.map(([label, val, frac, cls]) => `<div class="gstat"><div class="gstat-top"><span>${label}</span><b>${val}</b></div><div class="gstat-bar ${cls}"><i style="width:${Math.round(frac * 100)}%"></i></div></div>`).join('')}
      <h3 style="margin-top:14px">BUILD SUMMARY</h3>
      <div class="gstat-top"><span>Engine</span><b>${tierLine('engine')}</b></div>
      <div class="gstat-top"><span>Transmission</span><b>${tierLine('trans')}</b></div>
      <div class="gstat-top"><span>Suspension</span><b>${tierLine('susp')}</b></div>
      <div class="gstat-top"><span>Differentials</span><b>${tierLine('diff')} · ${st.lockLabel}</b></div>
      <div class="gstat-top"><span>Fuel tank</span><b>${tierLine('tank')}</b></div>
      <div class="gstat-top"><span>Tyres</span><b>${tire.name}</b></div>
      <div class="gstat-top"><span>Winch</span><b>${(st.winchTension / 1000).toFixed(0)} kN</b></div>
      <div class="gstat-top"><span>Invested in parts</span><b>${formatMoney(gar.investedValue(def.id))}</b></div>
      <div class="gstat-top"><span>Resale value</span><b>${formatMoney(gar.sellValue(def.id))}</b></div>`;
  }

  _handleGarageAction(btn) {
    const g = this.game, gar = g.garage, act = btn.dataset.action;
    let res = null, needRebuild = false, tireChanged = false, vehicleSwitched = false, service = false;
    if (act === 'unlock-garage') {
      res = gar.unlockGarage(btn.dataset.id);
      if (res.ok) { g.onGarageUnlock(btn.dataset.id); }
    } else if (act === 'buy-vehicle') {
      res = gar.buyVehicle(btn.dataset.id);
      if (res.ok) { vehicleSwitched = true; needRebuild = true; tireChanged = true; }
    } else if (act === 'sell-vehicle') {
      const wasActive = gar.activeVehicleId === btn.dataset.id;
      res = gar.sellVehicle(btn.dataset.id);
      if (res.ok && (wasActive || res.soldActive)) { vehicleSwitched = true; needRebuild = true; tireChanged = true; }
    } else if (act === 'select-vehicle') {
      res = gar.setActiveVehicle(btn.dataset.id);
      if (res.ok) { vehicleSwitched = true; needRebuild = true; tireChanged = true; }
    } else if (act === 'select-cat') {
      this.garageCat = btn.dataset.cat; this._garageToast(''); this.renderGarage(); g.audio?.playEvent('ui_click'); return;
    } else if (act === 'exterior-option') {
      res = gar.buyOrEquipExterior(btn.dataset.cat, btn.dataset.opt);
      if (res.ok) { needRebuild = true; tireChanged = btn.dataset.cat === 'tire'; }
    } else if (act === 'perf-option') {
      res = gar.buyOrEquipTier(btn.dataset.kind, parseInt(btn.dataset.tier, 10));
      if (res.ok) needRebuild = true;
    } else if (act === 'tire-option') {
      res = gar.buyOrEquipTire(btn.dataset.tire);
      if (res.ok) { needRebuild = true; tireChanged = true; }
    } else if (act === 'repair') {
      res = gar.repairActive(false);
      if (res.ok) { service = true; g.onGarageRepairOrRefuel({ repaired: true }); }
    } else if (act === 'refuel') {
      res = gar.refuelActive(false, true);
      if (res.ok) { service = true; g.onGarageRepairOrRefuel({ refueled: true }); }
    }
    if (!res) return;
    if (res.ok) {
      g.audio?.playEvent(res.bought || act === 'buy-vehicle' || act === 'unlock-garage' || act === 'repair' || act === 'refuel' ? 'ui_buy' : 'ui_click');
      if (vehicleSwitched) g.onGarageVehicleSwitched();
      else if (needRebuild) g.onGarageUpgradeChanged({ tiresChanged: tireChanged });
      this._garageToast(res.message, '');
    } else {
      g.audio?.playEvent('ui_back');
      this._garageToast(res.message, 'error');
    }
    this.renderGarage();
  }

  /* ============================ PAUSE ============================ */
  showPause() {
    $('pause-screen').classList.remove('hidden');
    $('hud').classList.add('hidden');
    this._updatePauseInfo();
    this._markWeatherButtons(this.game.weather.weatherId);
  }
  hidePause() { $('pause-screen').classList.add('hidden'); }
}
