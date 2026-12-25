// Game orchestrator: loading, world construction, state machine, input actions, physics stepping and saves.
import * as THREE from 'three';
import { WORLD, GARAGES, FUEL_STATIONS, MISSION_BOARDS, EXPLORATION_POINTS, TERRAIN_INFO, HUBS } from '../data/worldLayout.js';
import { VEHICLES, VEHICLE_BY_ID, computeVehicleStats } from '../data/vehicles.js';
import { Terrain } from '../world/Terrain.js';
import { CollisionWorld } from '../world/CollisionWorld.js';
import { SkyWeather } from '../world/SkyWeather.js';
import { Water } from '../world/Water.js';
import { RoadBuilder } from '../world/RoadBuilder.js';
import { WorldBuilder } from '../world/WorldBuilder.js';
import { Vegetation } from '../world/Vegetation.js';
import { TerrainStreamer } from '../world/TerrainStreamer.js';
import { VehiclePhysics } from '../vehicles/VehiclePhysics.js';
import { VehicleVisuals } from '../vehicles/VehicleVisuals.js';
import { WinchSystem } from '../systems/WinchSystem.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { PlayerController } from '../systems/PlayerController.js';
import { EffectsSystem } from '../systems/EffectsSystem.js';
import { SkidMarks } from '../systems/SkidMarks.js';
import { GarageSystem } from '../systems/GarageSystem.js';
import { MissionSystem } from '../systems/MissionSystem.js';
import { AudioEngine } from './AudioEngine.js';
import { Input } from './Input.js';
import { SaveManager } from './SaveManager.js';
import { NetworkAdapter } from '../net/NetworkAdapter.js';
import { clamp, dist2D, formatMoney, formatTime, lerp, damp } from './MathUtils.js';

const FIXED = 1 / 120;
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const _tmpV = new THREE.Vector3(), _tmpV2 = new THREE.Vector3(), _tmpFwd = new THREE.Vector3();

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;
    this.audio = new AudioEngine();
    this.input = new Input(canvas);
    this.state = 'loading';
    this.ready = false;
    this.inVehicle = true;
    this.time = 0;
    this.acc = 0;
    this.settings = { volume: 0.8, cameraMode: 'CHASE', cameraDistance: 8.6 };
    this._returnToPause = false;
    this._fxTimer = 0;
    this._exhaustTimer = 0;
    this._autoSave = 25;
    this._lastWaterWarn = 0;
    this._lastOverheatWarn = 0;
    this._lastHudFrame = 0;
    this._saveDebounce = null;
    this._lastDamageToast = 0;
    this.lastFrameTime = performance.now();
  }

  /* ================================================================ */
  /* Initialisation                                                   */
  /* ================================================================ */
  async init() {
    const p = (v, t) => { this.ui.setLoading(v, t); };
    p(0.04, 'Starting renderer…'); await tick();
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1a26);
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.08, 3300);
    this.camera.position.set(-810, 12, 515);

    const save = SaveManager.load();
    this._loadedSave = save;
    if (save?.settings) {
      this.settings = { ...this.settings, ...save.settings };
      this.audio.masterVolume = clamp(this.settings.volume ?? 0.8, 0, 1);
    }

    p(0.1, 'Sculpting biomes, mountains and river canyons…'); await tick();
    this.terrain = new Terrain();
    this.collisionWorld = new CollisionWorld(this.terrain);

    p(0.27, 'Raising the sky and lighting the world…'); await tick();
    this.weather = new SkyWeather(this.scene, this.camera, this.renderer);
    this.weather.onThunder = (delay, strength) => this.audio.thunder(delay, strength);
    if (save?.env?.timeHours != null) this.weather.setTime(save.env.timeHours);
    this.weather.setWeather(save?.env?.weatherId || 'clear', true);
    this.weather.autoTimer = 95;
    this.water = new Water(this.scene);

    p(0.38, 'Carving roads, bridges and river crossings…'); await tick();
    this.roadBuilder = new RoadBuilder(this.scene, this.terrain, this.collisionWorld);
    p(0.46, 'Building Pinewood, Rustworks, Red Mesa and camps…'); await tick();
    this.world = new WorldBuilder(this.scene, this.terrain, this.collisionWorld);

    p(0.6, 'Growing forests and scattering boulders…'); await tick();
    this.vegetation = new Vegetation(this.scene, this.terrain, this.collisionWorld, this.world.anchors, this.world);
    this.streamer = new TerrainStreamer(this.scene, this.terrain);
    this.effects = new EffectsSystem(this.scene);
    this.skidMarks = new SkidMarks(this.scene);
    this.cameraSystem = new CameraSystem(this.camera, this.terrain);
    this.garage = new GarageSystem(save?.garage || null);
    this.missions = new MissionSystem(this);
    if (save?.missions) this.missions.load(save.missions);

    p(0.76, 'Preparing your expedition rig…'); await tick();
    const gd = this.garage.garageDef('pinewood');
    let vehPose = save?.pose?.vehicle || { x: gd.spawnX, z: gd.spawnZ, yaw: gd.spawnYaw };
    // Sanitise saved pose.
    if (!isFinite(vehPose.x) || Math.abs(vehPose.x) > 1200 || Math.abs(vehPose.z) > 1200) vehPose = { x: gd.spawnX, z: gd.spawnZ, yaw: gd.spawnYaw };
    this.inVehicle = save?.pose ? !!save.pose.inVehicle : true;
    const playerPose = save?.pose?.player || { x: gd.spawnX + 2.4, z: gd.spawnZ + 1.5, yaw: 0 };
    this._createWorldCore();
    this._buildActiveVehicle({ ...vehPose, engineOn: this.inVehicle });
    this.cameraSystem.setMode(this.settings.cameraMode || 'CHASE');
    this.cameraSystem.distanceTarget = this.settings.cameraDistance || 8.6;
    this.cameraSystem.distance = this.cameraSystem.distanceTarget;
    this.player = new PlayerController(this.scene, this.terrain, { x: playerPose.x, z: playerPose.z, yaw: playerPose.yaw || 0 });
    this.player.group.visible = !this.inVehicle;
    this.winch = new WinchSystem(this.scene, this.terrain, this.world.anchors, this.world.dynamicVehicles, (type, data) => this.handleWinchEvent(type, data));
    this.winch.setVehicle(this.physics, this.visuals);
    this.network = new NetworkAdapter(this);
    this.network.connect(null);
    if (!this.inVehicle) { this.physics.stopEngine(); this.physics.controls.handbrake = 1; this.player.placeAt(playerPose.x, playerPose.z, playerPose.yaw || 0); this.player.group.visible = true; }

    p(0.9, 'Streaming terrain chunks around Pinewood Valley…'); await tick();
    this.missions.restoreAfterLoad();
    this.ui.bindGame(this);
    this.ui._markWeatherButtons(this.weather.weatherId);
    this.streamer.preload(this.physics.pos.x, this.physics.pos.z);
    this.vegetation.update(this.physics.pos, this.camera);

    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('beforeunload', () => { if (this.ready) this.saveGame(false); });
    this.cameraSystem.updateShowcase(0.016, this.physics.pos, this._vehicleYaw());

    p(1, 'Expedition ready.'); await tick();
    this.ready = true;
    this.state = 'menu';
    this.audio.setVehicle(this.garage.activeDef);
    this.ui.showStart(!!save?.garage, SaveManager.summary() || {});
    this.lastFrameTime = performance.now();
    requestAnimationFrame((t) => this._frame(t));
  }

  _createWorldCore() {
    // Reserved for extra gameplay systems; keeps construction order explicit.
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _buildActiveVehicle(pose) {
    if (this.visuals) this.visuals.dispose();
    const def = this.garage.activeDef, inst = this.garage.activeInst;
    this.physics = new VehiclePhysics(def, inst, this.terrain, this.collisionWorld, {
      x: pose.x, z: pose.z, yaw: pose.yaw, engineOn: false, onEvent: (type, data) => this.handleVehicleEvent(type, data),
    });
    this.physics.fuel = clamp(inst.fuel ?? def.fuelCapacity, 0, this.physics.stats.fuelCapacity);
    if (pose.engineOn) { this.physics.engineOn = true; this.physics.rpm = def.engine.idleRpm; }
    this.visuals = new VehicleVisuals(this.scene, this.physics);
    this.skidMarks?.reset();
    this.audio.setVehicle(def);
    if (this.winch) this.winch.setVehicle(this.physics, this.visuals);
    this._applyCargoVisuals();
  }

  _applyCargoVisuals() {
    const m = this.missions ? this.missions.activeMission() : null;
    const loaded = m && m.cargo && this.missions.active && this.missions.active.cargoLoaded;
    if (loaded) {
      this.physics.setCargo(m.cargo.weight, m.cargo.name);
      this.visuals.setCargo(true, m.cargo, this.visuals.visual.anchors.cargoType);
    } else {
      this.physics.setCargo(0);
      this.visuals.setCargo(false);
    }
  }

  /* ================================================================ */
  /* Frame loop                                                       */
  /* ================================================================ */
  _frame(now) {
    requestAnimationFrame((t) => this._frame(t));
    const dtRaw = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = clamp(dtRaw, 0.0001, 0.05);
    try {
      this.update(dt);
    } catch (err) {
      console.error('Update error', err);
    }
    this.ui.update(dt);
    try { this.renderer.render(this.scene, this.camera); } catch (err) { console.error('Render error', err); }
    this.input.endFrame();
  }

  update(dt) {
    this.time += dt;
    if (!this.ready) return;
    this._handleMenuKeys();
    if (this.state === 'menu') this._updateMenu(dt);
    else if (this.state === 'playing') this._updatePlaying(dt);
    else if (this.state === 'garage') this._updateGarage(dt);
    else if (this.state === 'paused' || this.state === 'map' || this.state === 'contracts') { /* frozen world */ }
  }

  _handleMenuKeys() {
    const inp = this.input;
    if (inp.consume('Escape')) {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resumeFromPause();
      else if (this.state === 'map' || this.state === 'contracts') this.closeMenu();
      else if (this.state === 'garage') this.closeGarage();
      return;
    }
    if (this.state === 'playing') {
      if (inp.consume('KeyM')) { this.openMap(); return; }
      if (inp.consume('KeyJ')) { this.openContracts(); return; }
    } else if (this.state === 'map' && inp.consume('KeyM')) { this.closeMenu(); return; }
    else if (this.state === 'contracts' && inp.consume('KeyJ')) { this.closeMenu(); return; }
  }

  _updateMenu(dt) {
    const env = this.weather.env, focus = this.physics.pos;
    this.weather.update(dt * 0.35, focus);
    this.terrain.conditions.wetness = env.wetness; this.terrain.conditions.snowFall = env.snowCover;
    this.water.update(this.time, env);
    this.world.update(dt, env, this.time);
    this.visuals.sync(dt, env, this.time);
    this.cameraSystem.updateShowcase(dt, focus, this._vehicleYaw());
    this.streamer.update(focus.x, focus.z, 4);
    this.vegetation.update(focus, this.camera);
    this.effects.update(dt);
    this.audio.updateEnvironment(dt, env, 0, false);
  }

  _transientHints(dt) {
    // Reserved for rotating contextual hints.
  }

  _updatePlaying(dt) {
    const inp = this.input, ph = this.physics;
    // ----- Discrete hotkeys -----
    if (inp.consume('KeyC')) {
      const mode = this.cameraSystem.cycle(); this.settings.cameraMode = mode;
      this.ui.toast(`Camera: ${mode.charAt(0) + mode.slice(1).toLowerCase()}`, 'info', 1400);
      this.audio.playEvent('ui_click');
    }
    if (inp.consume('KeyL')) {
      this.visuals.setHeadlights(!this.visuals.headlightsOn);
      this.audio.playEvent('ui_click');
    }
    if (inp.consume('KeyN')) {
      const id = this.weather.cycleWeather();
      this.ui._markWeatherButtons && this.ui._markWeatherButtons(id);
      this.ui.toast(`Weather now: ${this.weather.env.weatherLabel}`, 'info', 2400);
    }
    if (this.inVehicle) {
      if (inp.consume('ShiftLeft') || inp.consume('ShiftRight')) {
        if (ph.cranking > 0) { /* ignore */ } else { ph.toggleSpecial(); }
      }
      if (inp.consume('KeyR')) {
        const wasOn = ph.engineOn;
        if (wasOn) ph.stopEngine(); else ph.tryStartEngine();
      }
      if (inp.consume('KeyF')) this.winch.toggleAttach();
      if (inp.consume('KeyT')) this.winch.cycleAnchor();
      if (inp.consume('KeyX')) {
        if (ph.rolloverTimer > 0.65) {
          ph.resetUpright(); this.cameraSystem.reset(); this.ui.toast('Vehicle recovered upright.', 'info', 2200); this.audio.playEvent('winch_clank');
        } else if (ph.speedKmh < 8) {
          const res = ph.tryStartEngine ? null : null;
        }
      }
      if (inp.consume('KeyH')) {
        const res = ph.useSpareTire();
        if (!res.ok) this.ui.toast(res.reason, 'warn', 3000);
      }
      if (inp.consume('KeyE')) { this.handleInteract(); if (this.state !== 'playing') return; }
    } else {
      if (inp.consume('KeyE')) { this.handleInteract(); if (this.state !== 'playing') return; }
      // On foot, C also cycles camera? keep vehicle-only; ignore.
    }

    // ----- Inputs -----
    if (this.inVehicle) {
      const c = ph.controls;
      c.forward = inp.isDown('KeyW') ? 1 : 0;
      c.backward = inp.isDown('KeyS') ? 1 : 0;
      c.steer = (inp.isDown('KeyA') ? 1 : 0) - (inp.isDown('KeyD') ? 1 : 0);
      c.handbrake = inp.isDown('Space') ? 1 : 0;
      let m = 0; if (inp.isDown('KeyQ')) m -= 1; if (inp.isDown('KeyZ')) m += 1;
      if (this.winch.attached) this.winch.setMotor(m); else this.winch.setMotor(0);
    } else {
      const c = ph.controls;
      c.forward = 0; c.backward = 0; c.steer = 0; c.handbrake = 1;
      this.winch.setMotor(0);
      this.player.update(dt, inp, true);
    }

    // ----- Fixed-step simulation -----
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED && steps < 8) {
      this.winch.step(FIXED);
      ph.step(FIXED);
      this.acc -= FIXED; steps++;
    }
    if (steps >= 8) this.acc = 0;
    this.garage.activeInst.fuel = ph.fuel;

    // ----- Effects, missions, visuals, camera, audio -----
    this.missions.update(dt, this);
    if (this.state !== 'playing') return; // e.g. mission did not change state, safe
    if (!this.inVehicle && inp.consume('KeyE')) { /* handled above */ }
    this._updateWorld(dt, true);
    this._updateVehicleEffects(dt);

    // Autosave.
    this._autoSave -= dt;
    if (this._autoSave <= 0) { this._autoSave = 30; this.saveGame(false); }
  }

  _updateWorld(dt, simulate) {
    const env = this.weather.env, focus = this.inVehicle ? this.physics.pos : this.player.pos;
    this.weather.update(dt, focus);
    this.terrain.conditions.wetness = env.wetness;
    this.terrain.conditions.snowFall = env.snowCover;
    this.water.update(this.time, env);
    this.world.update(dt, env, this.time);
    this.visuals.sync(dt, env, this.time);
    if (this.inVehicle) this.cameraSystem.updateVehicle(dt, this.physics, this.visuals, this.input);
    else this.cameraSystem.updateOnFoot(dt, this.player, this.input);
    this.winch.updateVisual(dt, this.camera, this.inVehicle);
    this.streamer.update(focus.x, focus.z, 3);
    this.vegetation.update(focus, this.camera);
    this.skidMarks.update(dt, this.physics);
    this.effects.update(dt);
    const tel = this.physics.getTelemetry();
    this.audio.updateVehicle(dt, tel, this.physics.surface, this.physics.def.engine.redlineRpm, this.physics.def.engine.cylinders);
    this.audio.updateEnvironment(dt, env, this.physics.speedKmh, this.inVehicle);
    const wt = this.winch.getTelemetry();
    this.audio.setWinch(!!wt.attached && wt.motor !== 0, wt.motorSpeed, Math.abs(wt.tensionRatio));
    this.network.tick(dt);
  }

  _updateGarage(dt) {
    const env = this.weather.env, focus = this.physics.pos;
    this.weather.update(0.00001, focus);
    this.terrain.conditions.wetness = env.wetness; this.terrain.conditions.snowFall = env.snowCover;
    this.water.update(this.time, env);
    this.world.update(dt, env, this.time);
    this.visuals.sync(dt, env, this.time);
    const yaw = this._vehicleYaw();
    this.cameraSystem.updateGarage(dt, focus, yaw, true);
    this.streamer.update(focus.x, focus.z, 3);
    this.vegetation.update(focus, this.camera);
    this.effects.update(dt);
    this.audio.updateVehicle(dt, { rpm: 0, speedKmh: 0, throttle: 0, brake: 0, slip: 0, engineOn: false, cranking: 0, handbrake: 1 }, null, this.physics.def.engine.redlineRpm, this.physics.def.engine.cylinders);
    this.audio.updateEnvironment(dt, env, 0, false);
    this.audio.setWinch(false, 0, 0);
  }

  _vehicleYaw() {
    const f = _tmpFwd.set(0, 0, 1).applyQuaternion(this.physics.quat);
    return Math.atan2(f.x, f.z);
  }

  /* ================================================================ */
  /* Effects                                                          */
  /* ================================================================ */
  _updateVehicleEffects(dt) {
    const ph = this.physics, vis = this.visuals, fx = this.effects;
    if (!ph) return;
    const speed = ph.speedKmh / 3.6;
    const fwd = _tmpFwd.set(0, 0, 1).applyQuaternion(ph.quat);
    // Exhaust smoke.
    this._exhaustTimer -= dt;
    if (this._exhaustTimer <= 0 && ph.engineOn) {
      this._exhaustTimer = lerp(0.19, 0.055, clamp(ph.throttle * 0.75 + ph.rpm / 6500, 0, 1));
      const a = vis.visual.anchors;
      _tmpV.set(-0.32, (a.bottomY || 0.36) + vis.bodyRise - 0.06 + (ph.winch ? 0 : 0), -(a.halfL || 2.2) - 0.2);
      _tmpV.y -= vis.hCom; _tmpV.applyQuaternion(ph.quat).add(ph.pos);
      _tmpV2.copy(fwd).multiplyScalar(-0.35); _tmpV2.y = 0.35;
      fx.spawnExhaust(_tmpV, _tmpV2, ph.throttle, ph.def.engine.turbo || 0);
    }
    // Wheel surface sprays.
    this._fxTimer -= dt;
    if (this._fxTimer <= 0 && speed > 0.8) {
      this._fxTimer = 0.05;
      for (let i = 0; i < ph.wheels.length; i++) {
        const w = ph.wheels[i];
        if (!w.contact) continue;
        const surf = w.surface;
        if (!surf || !surf.type) continue;
        const cp = w.contactPoint;
        const moving = Math.abs(w.vLongC) > 1.0 || Math.abs(w.omega) > 2;
        const slipping = Math.abs(w.slipK) > 0.22 || Math.abs(w.slipA) > 0.22;
        const dirSign = w.vLongC >= 0 ? 1 : -1;
        _tmpV2.copy(fwd).multiplyScalar(-dirSign * 0.9); // mostly thrown backwards
        _tmpV.set(cp.x, cp.y + 0.08, cp.z);
        const ch = Math.abs(w.slipK) + Math.abs(w.slipA);
        if ((surf.type === 'mud' || surf.type === 'mud_shallow' || surf.type === 'swamp') && moving && (speed > 1.4 || slipping)) {
          if (Math.random() < clamp(0.35 + ch * 1.4, 0.2, 0.95)) fx.spawnMud(_tmpV, _tmpV2, 1 + Math.floor(Math.random() * 2), clamp(0.7 + speed / 14 + ch * 0.3, 0.6, 1.6));
        } else if (surf.family === 'sand') {
          if (Math.random() < clamp(0.2 + speed / 22, 0.1, 0.7)) fx.spawnDust(_tmpV, _tmpV2, 1, [0.72, 0.58, 0.38], clamp(0.6 + speed / 16, 0.5, 1.4));
        } else if (surf.family === 'dirt' || surf.family === 'gravel' || surf.type === 'rock' || surf.type === 'rock_trail') {
          if (Math.random() < clamp(0.12 + speed / 28 + ch * 0.5, 0.05, 0.65)) fx.spawnDust(_tmpV, _tmpV2, 1, surf.family === 'gravel' ? [0.66, 0.6, 0.49] : [0.56, 0.47, 0.36], clamp(0.55 + speed / 20, 0.45, 1.3));
        } else if (surf.type === 'snow') {
          if (Math.random() < clamp(0.25 + speed / 16, 0.12, 0.85)) fx.spawnSnow(_tmpV, _tmpV2, 1, clamp(0.6 + speed / 15, 0.5, 1.5));
        }
        if (surf.waterDepth > 0.1 && speed > 1.5 && i < 2) {
          const wy = this.terrain.waterLevel + 0.05;
          _tmpV.set(cp.x, Math.max(cp.y, wy), cp.z);
          fx.spawnWater(_tmpV, _tmpV2, 3, clamp(0.6 + speed / 10, 0.6, 1.8));
        }
      }
    }
  }

  /* ================================================================ */
  /* Physics / winch events                                           */
  /* ================================================================ */
  handleVehicleEvent(type, data = {}) {
    const ph = this.physics, env = this.weather ? this.weather.env : { nightFactor: 0 };
    switch (type) {
      case 'landing': {
        this.audio.playEvent('landing', { strength: data.strength || 1 });
        this.cameraSystem.addShake(clamp((data.strength || 1) * 0.08, 0.04, 0.5));
        if (ph) {
          const w = ph.wheels[data.index ?? 0];
          const surf = w?.surface || {};
          _tmpV.set(ph.pos.x, ph.pos.y - ph.layout.hCom + 0.15, ph.pos.z);
          if (surf.type === 'snow') this.effects.spawnSnowBurst(ph.pos, 10);
          else if (surf.family === 'mud' || surf.family === 'swamp') this.effects.spawnMud(_tmpV, _zero, 8, 1.1);
          else this.effects.spawnDust(_tmpV, _zero, 8, [0.58, 0.52, 0.43], 1.1);
        }
        break;
      }
      case 'impact':
      case 'collision': {
        this.audio.playEvent('impact', { strength: data.strength || 2 });
        this.cameraSystem.addShake(clamp((data.strength || 2) * 0.07, 0.1, 0.7));
        if (ph) {
          _tmpV.copy(ph.pos); _tmpV.y = ph.pos.y - ph.layout.hCom + 0.5;
          this.effects.spawnSparks(_tmpV, 8);
          this.effects.spawnDust(_tmpV, _zero, 5, [0.5, 0.47, 0.42], 0.9);
        }
        break;
      }
      case 'shift': this.audio.playEvent('shift'); break;
      case 'cranking': this.audio.playEvent('cranking'); break;
      case 'engine_start': this.audio.playEvent('engine_start'); break;
      case 'engine_stop': this.audio.playEvent('engine_stop'); break;
      case 'start_fail': this.audio.playEvent('start_fail'); this.ui.toast(data.reason || 'Engine will not start.', 'warn', 3200); break;
      case 'out_of_fuel': this.audio.playEvent('engine_stop'); this.ui.toast('Out of fuel! Refuel at a station or recover to a garage.', 'error', 5200); break;
      case 'engine_dead': this.ui.toast('Engine failure — repairs are required at a garage or camp workshop!', 'error', 5200); this.audio.playEvent('damage'); break;
      case 'tire_burst': this.audio.playEvent('tire_burst'); this.cameraSystem.addShake(0.4); this.ui.toast('Tyre burst! Fit your spare tyre [H] or repair at a workshop.', 'error', 5200); break;
      case 'tire_damage': this.audio.playEvent('tire_damage'); break;
      case 'damage':
        this.audio.playEvent('damage');
        if (data.amount > 3 && Date.now() - this._lastDamageToast > 4000) {
          this._lastDamageToast = Date.now();
          if (['engine', 'fuelTank', 'radiator', 'transmission'].includes(data.part)) this.ui.toast(`${data.part} damaged (${data.cause || 'impact'})`, 'warn', 2600);
        }
        break;
      case 'hydrolock':
        this.audio.playEvent('hydrolock');
        if (ph) { _tmpV.set(ph.pos.x, this.terrain.waterLevel, ph.pos.z); this.effects.spawnWater(_tmpV, _zero, 24, 1.6); }
        this.cameraSystem.addShake(0.45);
        this.ui.toast('Engine drowned! Water ingested — back out, restart when clear or repair at a workshop.', 'error', 5600);
        break;
      case 'water_engine':
        if (Date.now() - this._lastWaterWarn > 5500) { this._lastWaterWarn = Date.now(); this.ui.toast(`Water over the intake (${data.depth.toFixed(2)} m)! Back out or fit a snorkel.`, 'warn', 3600); }
        break;
      case 'water_splash': {
        this.audio.playEvent('water_splash', { speed: data.speed || 5 });
        if (ph) {
          for (const w of ph.wheels) {
            if (!w.contact || (w.surface.waterDepth || 0) < 0.08) continue;
            _tmpV.set(w.contactPoint.x, this.terrain.waterLevel + 0.06, w.contactPoint.z);
            _tmpV2.set(0, 0, 0).copy(ph.vel).multiplyScalar(-0.18);
            this.effects.spawnWater(_tmpV, _tmpV2, 5, clamp(0.6 + (data.speed || 4) / 12, 0.7, 1.7));
          }
        }
        break;
      }
      case 'overheating':
        if (Date.now() - this._lastOverheatWarn > 9000) { this._lastOverheatWarn = Date.now(); this.ui.toast('Engine overheating! Ease off or stop to cool down.', 'warn', 3600); }
        break;
      case 'overheat_shutdown': this.ui.toast('Engine shut down from overheating — let it cool before restarting.', 'error', 4800); break;
      case 'special': this.audio.playEvent('special'); this.ui.toast(data.on ? 'Low range + differential locks engaged' : 'High range restored', 'info', 1700); break;
      case 'spare_used': this.audio.playEvent('spare_used'); this.ui.toast('Spare tyre fitted — visit a garage or camp workshop for full repairs.', 'success', 3600); if (this.visuals?.visual.spareGroup) this.visuals.visual.spareGroup.visible = false; break;
      case 'recovered': break;
      default: break;
    }
  }

  handleWinchEvent(type, data = {}) {
    switch (type) {
      case 'winch_select': this.audio.playEvent('ui_click'); break;
      case 'winch_attach': this.audio.playEvent('winch_attach'); this.cameraSystem.addShake(0.07); break;
      case 'winch_detach': this.audio.playEvent('winch_detach'); break;
      case 'winch_motor': if (data.dir !== 0) this.audio.playEvent('winch_clank'); break;
      case 'winch_none': this.audio.playEvent('ui_back'); this.ui.toast(data.message || 'No winch anchor in range.', 'warn', 3000); break;
      case 'winch_hint': this.ui.toast(data.message, 'info', 2600); break;
      case 'winch_limit': this.ui.toast('Winch range exceeded — cable detached.', 'warn', 3000); break;
      case 'recovery_pulled': this.missions.onRecoveryPulled(data.entity); break;
      default: break;
    }
  }

  /* ================================================================ */
  /* Cargo / mission / garage callbacks                               */
  /* ================================================================ */
  onCargoChanged(mission, loaded) {
    if (loaded) {
      this.physics.setCargo(mission.cargo.weight, mission.cargo.name);
      this.visuals.setCargo(true, mission.cargo, this.visuals.visual.anchors.cargoType);
      this.ui.toast(`Cargo loaded: ${mission.cargo.name} (${mission.cargo.weight} kg) — handling and braking affected.`, 'info', 3600);
    } else {
      this.physics.setCargo(0);
      this.visuals.setCargo(false);
    }
  }

  onMissionCompleted(info) {
    this.ui.showMissionPopup(info);
    this.saveGame(false);
  }

  onGarageUpgradeChanged(opts = {}) {
    this.physics.reconfigure(true);
    this.visuals.rebuild(this.scene, this.physics);
    this.skidMarks.reset();
    this.winch.setVehicle(this.physics, this.visuals);
    this._applyCargoVisuals();
    this.audio.setVehicle(this.garage.activeDef);
    this.cameraSystem.initialized = false;
    this.saveGame(false);
  }

  onGarageVehicleSwitched() {
    const yaw = this._vehicleYaw();
    const x = this.physics.pos.x, z = this.physics.pos.z;
    this._buildActiveVehicle({ x, z, yaw, engineOn: false });
    this.physics.stopEngine();
    this.physics.controls.handbrake = 1;
    this.cameraSystem.initialized = false;
    this.cameraSystem.garageTime = 0;
    this.saveGame(false);
  }

  onGarageRepairOrRefuel(data = {}) {
    if (data.repaired) { this.physics.repairAll(); this.physics.refreshStats(); }
    if (data.refueled) { this.physics.fuel = this.garage.activeInst.fuel; }
    this.visuals.sync(0.016, this.weather.env, this.time);
    this.saveGame(false);
  }

  onGarageUnlock(id) {
    this.world.setGarageUnlocked(id);
    this.saveGame(false);
  }

  /* ================================================================ */
  /* Interaction                                                      */
  /* ================================================================ */
  _activeFuelStations() { return FUEL_STATIONS.filter(f => !f.requires || this.garage.garageOwned(f.requires)); }
  _nearbyGarage(x, z, extra = 0) { return GARAGES.find(gd => dist2D(x, z, gd.bayX, gd.bayZ) < gd.bayRadius + extra); }
  _nearbyFuel(x, z, onFoot = false) {
    for (const f of this._activeFuelStations()) {
      if (dist2D(x, z, f.x, f.z) < f.radius * (onFoot ? 0.95 : 0.9)) return f;
    }
    return null;
  }
  _nearestCampWorkshop(x, z, r = 5.2) {
    let best = null, bd = r;
    for (const p of this.world.campPads) {
      const d = dist2D(x, z, p.workshop.x, p.workshop.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  _nearestBoard(x, z, r = 5.2) {
    let best = null, bd = r;
    for (const b of MISSION_BOARDS) { const d = dist2D(x, z, b.x, b.z); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  getInteractionPrompt() {
    if (this.state !== 'playing' || !this.physics) return null;
    if (this.inVehicle) {
      const p = this.physics.pos;
      // Action checkpoints (load/unload/rescue/recover) take priority over exit/refuel prompts.
      const mp = this.missions.getActionPrompt(this);
      if (mp && mp.inRange) return { key: 'E', text: mp.text, action: 'mission' };
      const gd = this._nearbyGarage(p.x, p.z, 1.6);
      if (gd) return { key: 'E', text: `Exit & open ${gd.name}`, action: 'garage', garage: gd };
      const f = this._nearbyFuel(p.x, p.z, false);
      if (f) {
        const cost = this.garage.refuelCost();
        return { key: 'E', text: `Stop, exit & refuel${cost > 1 ? ' — ' + formatMoney(cost) : ' — tank full'}`, action: 'fuel', station: f };
      }
      return { key: 'E', text: 'Exit vehicle', action: 'exit' };
    }
    const p = this.player.pos;
    const mp = this.missions.getActionPrompt(this);
    if (mp && mp.inRange) return { key: 'E', text: mp.text, action: 'mission' };
    const cands = [];
    for (const gd of GARAGES) {
      const d = dist2D(p.x, p.z, gd.bayX, gd.bayZ);
      if (d < gd.bayRadius + 2.4) cands.push({ d, action: 'garage', garage: gd, text: `Enter ${gd.name} — ${this.garage.garageOwned(gd.id) ? 'service bay & upgrades' : 'unlock outpost & terminal'}` });
    }
    for (const f of this._activeFuelStations()) {
      const d = dist2D(p.x, p.z, f.x, f.z);
      if (d < f.radius * 0.95) cands.push({ d, action: 'fuel', station: f, text: `Refuel active vehicle — ${formatMoney(this.garage.refuelCost())}` });
    }
    for (const pad of this.world.campPads) {
      const d = dist2D(p.x, p.z, pad.workshop.x, pad.workshop.z);
      if (d < 5.2) cands.push({ d, action: 'camp', pad, text: `${pad.name} workshop — full repair ($180)` });
    }
    for (const b of MISSION_BOARDS) {
      const d = dist2D(p.x, p.z, b.x, b.z);
      if (d < 5.2) cands.push({ d, action: 'board', board: b, text: `Read ${b.name}` });
    }
    cands.sort((a, b) => a.d - b.d);
    const vehDist = dist2D(p.x, p.z, this.physics.pos.x, this.physics.pos.z);
    if (cands.length && (cands[0].d < 4.8 || cands[0].d < vehDist - 0.5)) { const c = cands[0]; return { key: 'E', text: c.text, action: c.action, garage: c.garage, station: c.station, pad: c.pad, board: c.board }; }
    if (mp) return { key: 'E', text: 'Move closer to the checkpoint target', action: null };
    if (vehDist < 7.5) {
      const cost = this.garage.refuelCost();
      return { key: 'E', text: `Enter ${this.garage.activeDef.name}`, action: 'enter' };
    }
    return null;
  }

  handleInteract() {
    const prompt = this.getInteractionPrompt();
    if (!prompt || !prompt.action) return;
    const act = prompt.action;
    if (act === 'garage') {
      if (this.inVehicle) this.exitVehicle(false);
      this.openGarage(prompt.garage);
    } else if (act === 'fuel') {
      if (this.inVehicle) this.exitVehicle(false);
      this.refuelAtStation(prompt.station);
    } else if (act === 'exit') this.exitVehicle(true);
    else if (act === 'mission') { this.missions.tryAction(this); if (this.state === 'playing') this.saveSoon(); }
    else if (act === 'enter') this.enterVehicle();
    else if (act === 'camp') this.useCampWorkshop(prompt.pad);
    else if (act === 'board') this.openContracts();
  }

  exitVehicle(withToast = true) {
    if (!this.inVehicle) return;
    this.inVehicle = false;
    this.physics.controls.forward = 0; this.physics.controls.backward = 0; this.physics.controls.steer = 0; this.physics.controls.handbrake = 1;
    this.physics.stopEngine();
    this.physics.vel.set(0, 0, 0); this.physics.angVel.set(0, 0, 0);
    const def = this.physics.def;
    _tmpV.set(def.colliderHalfWidth + 1.0, 0, 0.25).applyQuaternion(this.physics.quat).add(this.physics.pos);
    const yaw = this._vehicleYaw();
    this.player.placeAt(_tmpV.x, _tmpV.z, yaw + Math.PI / 2);
    this.player.group.visible = true;
    this.cameraSystem.orbitYaw = 0; this.cameraSystem.orbitPitch = 0; this.cameraSystem.initialized = false;
    if (withToast) this.ui.toast('On foot — press E near your vehicle to get back in. Shift sprints.', 'info', 2000);
    this.audio.playEvent('ui_back');
    this.saveSoon();
  }

  enterVehicle() {
    if (this.inVehicle) return;
    const d = dist2D(this.player.pos.x, this.player.pos.z, this.physics.pos.x, this.physics.pos.z);
    if (d > 9.5) { this.ui.toast('Walk closer to your vehicle to enter.', 'warn', 2200); return; }
    this.inVehicle = true;
    this.player.group.visible = false;
    this.physics.controls.handbrake = 0;
    this.cameraSystem.orbitYaw = 0; this.cameraSystem.orbitPitch = 0; this.cameraSystem.initialized = false;
    this.audio.playEvent('ui_click');
    if (!this.physics.engineOn) {
      if (this.physics.fuel > 0.3 && this.physics.instance.health.engine > 1) this.physics.tryStartEngine();
      else this.ui.toast('Engine will not start — check fuel and engine condition.', 'warn', 3200);
    }
    this.saveSoon();
  }

  refuelAtStation(station) {
    if (station.requires && !this.garage.garageOwned(station.requires)) { this.ui.toast('This fuel depot belongs to the locked outpost.', 'warn', 3000); return; }
    const d = dist2D(this.physics.pos.x, this.physics.pos.z, station.x, station.z);
    if (d > 32) { this.ui.toast('Bring your vehicle within range of the pump to refuel.', 'warn', 3000); return; }
    const res = this.garage.refuelActive(false, true);
    if (res.ok) {
      this.physics.fuel = this.garage.activeInst.fuel;
      this.audio.playEvent(res.cost > 0 ? 'ui_buy' : 'ui_click');
      this.ui.toast(res.message, 'success', 3400);
      this.saveSoon();
    } else {
      this.audio.playEvent('ui_back');
      this.ui.toast(res.message, 'error', 3200);
    }
  }

  useCampWorkshop(pad) {
    const d = dist2D(this.physics.pos.x, this.physics.pos.z, pad.x, pad.z);
    if (d > 46) { this.ui.toast('Bring your vehicle to the camp workshop first.', 'warn', 3000); return; }
    if (this.garage.credits < 180) { this.audio.playEvent('ui_back'); this.ui.toast('Field workshop costs $180 — not enough credits.', 'error', 3200); return; }
    this.garage.spend(180);
    this.garage.repairActive(true);
    this.physics.repairAll();
    this.physics.refreshStats();
    this.audio.playEvent('ui_buy');
    this.ui.toast(`${pad.name} workshop repaired your vehicle — $180.`, 'success', 3600);
    this.saveSoon();
  }

  /* ================================================================ */
  /* State transitions & menus                                        */
  /* ================================================================ */
  startGame(useSave) {
    this.audio.init();
    this.audio.setVolume(this.settings.volume ?? 0.8);
    if (!useSave) this._resetCareer();
    // Prepare engine for a saved on-vehicle start.
    if (this.inVehicle && !this.physics.engineOn) {
      if (this.physics.fuel > 0.3 && this.physics.instance.health.engine > 1) this.physics.tryStartEngine();
    }
    this.ui.hideStart();
    this.ui.showHUD(true);
    this.state = 'playing';
    this.cameraSystem.reset();
    this.input.wantPointerLock = true;
    this.input.requestPointerLock();
    this.audio.setVehicle(this.garage.activeDef);
    this.saveGame(false);
    const isNew = !useSave;
    this.ui.toast(isNew ? 'Welcome to Pinewood Valley. Press J for contracts, M for the map.' : 'Expedition resumed. Welcome back.', 'mission', 5200);
  }

  _resetCareer() {
    if (this.missions) {
      this.scene.remove(this.missions.markerGroup);
      this.missions.markerGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); o.material?.dispose?.(); });
    }
    this.garage.reset();
    this.world.resetWorldState();
    this.skidMarks.clear();
    this.effects.particles.length = 0;
    this.missions = new MissionSystem(this);
    this.weather.setTime(8.5);
    this.weather.setWeather('clear', true);
    this.weather.autoTimer = 95;
    const gd = this.garage.garageDef('pinewood');
    const oldX = this.physics?.pos.x, oldZ = this.physics?.pos.z;
    this._buildActiveVehicle({ x: gd.spawnX, z: gd.spawnZ, yaw: gd.spawnYaw, engineOn: true });
    this.inVehicle = true;
    this.player.placeAt(gd.spawnX + 2.4, gd.spawnZ + 1.5, 0);
    this.player.group.visible = false;
    this.settings.cameraMode = 'CHASE'; this.settings.cameraDistance = 8.6;
    this.cameraSystem.setMode('CHASE'); this.cameraSystem.distanceTarget = 8.6; this.cameraSystem.distance = 8.6;
    this.cameraSystem.initialized = false; this.cameraSystem.orbitYaw = 0; this.cameraSystem.orbitPitch = 0;
    this.winch.setVehicle(this.physics, this.visuals);
    this.acc = 0;
    this.streamer._lastKey = '';
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.showHUD(false);
    this.ui.showPause();
    this.input.exitPointerLock();
    this.physics.controls.forward = 0; this.physics.controls.backward = 0; this.physics.controls.steer = 0;
  }
  resumeFromPause() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.ui.showHUD(true);
    this.cameraSystem.reset();
    this.input.wantPointerLock = true;
    this.input.requestPointerLock();
  }
  newExpeditionFromPause() {
    this.ui.hidePause();
    this._resetCareer();
    this.ui.hideStart();
    this.ui.showHUD(true);
    this.state = 'playing';
    this.cameraSystem.reset();
    this.input.wantPointerLock = true;
    this.input.requestPointerLock();
    this.saveGame(false);
    this.ui.toast('New expedition started — fresh rig, fresh valley.', 'mission', 3600);
  }
  openMap() {
    if (this.state !== 'playing') return;
    this._returnToPause = false;
    this.state = 'map';
    this.ui.showMap();
    this.input.exitPointerLock();
    this.audio.playEvent('ui_click');
  }
  openMapFromPause() {
    if (this.state !== 'paused') return;
    this._returnToPause = true;
    this.ui.hidePause();
    this.state = 'map';
    this.ui.showMap();
    this.audio.playEvent('ui_click');
  }
  openContracts() {
    if (this.state !== 'playing') return;
    this._returnToPause = false;
    this.state = 'contracts';
    this.ui.showContracts();
    this.input.exitPointerLock();
    this.audio.playEvent('ui_click');
  }
  closeMenu() {
    if (this.state === 'map') this.ui.hideMap();
    else if (this.state === 'contracts') this.ui.hideContracts();
    if (this._returnToPause) {
      this._returnToPause = false;
      this.state = 'paused';
      this.ui.showPause();
    } else {
      this.state = 'playing';
      this.ui.showHUD(true);
      this.cameraSystem.reset();
      this.input.wantPointerLock = true;
      this.input.requestPointerLock();
    }
    this.audio.playEvent('ui_back');
  }
  openGarage(gd) {
    if (this.state !== 'playing') return;
    if (this.inVehicle) this.exitVehicle(false);
    // Park the active rig in the service bay, facing the open door, for a clean garage preview.
    this.physics.placeAt(gd.bayX, gd.bayZ + 0.55, gd.yaw);
    this.physics.stopEngine();
    this.physics.vel.set(0, 0, 0); this.physics.angVel.set(0, 0, 0);
    this.physics.controls.handbrake = 1;
    this.player.placeAt(gd.spawnX + 2.6, gd.spawnZ + 0.8, Math.PI);
    this.player.group.visible = true;
    this.inVehicle = false;
    this.state = 'garage';
    this.ui.showHUD(false);
    this.input.exitPointerLock();
    this.cameraSystem.initialized = false;
    this.cameraSystem.garageTime = 0;
    this.ui.showGarage();
    this.audio.playEvent('ui_click');
  }
  closeGarage() {
    if (this.state !== 'garage') return;
    this.ui.hideGarage();
    this.state = 'playing';
    this.ui.showHUD(true);
    this.cameraSystem.setMode(this.settings.cameraMode || 'CHASE');
    this.cameraSystem.initialized = false;
    this.cameraSystem.orbitYaw = 0; this.cameraSystem.orbitPitch = 0;
    this.input.wantPointerLock = true;
    this.input.requestPointerLock();
    this.audio.playEvent('ui_back');
    this.saveGame(false);
  }
  recoverToGarage() {
    if (!['playing', 'paused', 'map'].includes(this.state)) return;
    if (this.garage.credits < 250) { this.audio.playEvent('ui_back'); this.ui.toast('Not enough credits for a $250 recovery.', 'error', 3200); return; }
    const fromPaused = this.state === 'paused', fromMap = this.state === 'map';
    if (this.missions.active) {
      const m = this.missions.activeMission();
      if (m.timeLimit) this.missions.failMission('Vehicle recovered to garage');
    }
    this.garage.spend(250);
    const gd = this.garage.nearestOwnedGarage(this.physics.pos.x, this.physics.pos.z);
    this.physics.placeAt(gd.spawnX, gd.spawnZ, gd.spawnYaw);
    this.physics.stopEngine(); this.physics.controls.handbrake = 1;
    this.inVehicle = true; this.player.group.visible = false;
    this.player.placeAt(gd.spawnX + 2.4, gd.spawnZ, gd.spawnYaw);
    this.cameraSystem.orbitYaw = 0; this.cameraSystem.orbitPitch = 0;
    if (fromPaused) this.ui.hidePause();
    if (fromMap) this.ui.hideMap();
    this._returnToPause = false;
    this.state = 'playing';
    this.ui.showHUD(true);
    this.cameraSystem.reset();
    this.input.wantPointerLock = true;
    this.input.requestPointerLock();
    this.ui.toast(`Recovered to ${gd.name} — $250 deducted.`, 'info', 3800);
    this.audio.playEvent('ui_buy');
    this.saveGame(false);
  }
  setCustomWaypoint(x, z) {
    this.missions.setWaypoint(x, z, `Waypoint ${Math.round(x)}, ${Math.round(z)}`);
    this.ui._refreshMapSide && this.ui._refreshMapSide();
    this.audio.playEvent('ui_click');
    this.ui.toast('Custom waypoint placed. Follow the green marker.', 'info', 2400);
  }
  clearWaypoint() {
    this.missions.clearWaypoint();
    this.ui.toast('Waypoint cleared.', 'info', 1800);
    this.audio.playEvent('ui_back');
  }
  setWeatherPreview(id) {
    this.weather.cycleWeather(id);
    this.ui._markWeatherButtons && this.ui._markWeatherButtons(id);
    this.audio.playEvent('ui_click');
  }

  /* ================================================================ */
  /* Save                                                             */
  /* ================================================================ */
  saveGame(manual = false) {
    if (!this.ready || !this.physics) return;
    const data = {
      garage: this.garage.serialize(),
      missions: this.missions.serialize(),
      env: { timeHours: this.weather.timeHours, weatherId: this.weather.weatherId },
      pose: {
        vehicle: { x: this.physics.pos.x, z: this.physics.pos.z, yaw: this._vehicleYaw() },
        inVehicle: this.inVehicle,
        player: { x: this.player.pos.x, z: this.player.pos.z, yaw: this.player.yaw },
      },
      settings: { volume: this.audio.masterVolume, cameraMode: this.cameraSystem.mode, cameraDistance: this.cameraSystem.distanceTarget },
    };
    const ok = SaveManager.save(data);
    if (manual) this.ui.toast(ok ? 'Expedition saved.' : 'Save failed — browser storage unavailable.', ok ? 'success' : 'error', 2600);
  }
  saveSoon() {
    clearTimeout(this._saveDebounce);
    this._saveDebounce = setTimeout(() => { if (this.ready && this.state !== 'loading') this.saveGame(false); }, 500);
  }
}

const _zero = new THREE.Vector3(0, 0, 0);
