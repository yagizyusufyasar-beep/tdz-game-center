// Advanced raycast vehicle physics: 4/6-wheel independent suspension, slip-based tyres,
// automatic gearbox, differentials/lockers, engine braking, damage, water and terrain interaction.
import * as THREE from 'three';
import { VEHICLE_BY_ID, computeVehicleStats, TIRE_COMPOUNDS } from '../data/vehicles.js';
import { computeLayout } from './VehicleLayout.js';
import { clamp, lerp, damp, moveToward } from '../core/MathUtils.js';

const G = 9.81;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3(), _v7 = new THREE.Vector3(), _v8 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _down = new THREE.Vector3(), _push = new THREE.Vector3();
const _force = new THREE.Vector3(), _torque = new THREE.Vector3();
const _r = new THREE.Vector3(), _n = new THREE.Vector3(), _left = new THREE.Vector3(), _sf = new THREE.Vector3();
const _vc = new THREE.Vector3(), _cp = new THREE.Vector3();

function longCurve(k) {
  const s = k < 0 ? -1 : 1, x = Math.abs(k);
  if (x < 0.16) return s * (x / 0.16);
  return s * (1 - 0.2 * clamp((x - 0.16) / 0.84, 0, 1));
}
function latCurve(a) {
  const s = a < 0 ? -1 : 1, x = Math.abs(a);
  if (x < 0.14) return s * (x / 0.14);
  return s * (1 - 0.28 * clamp((x - 0.14) / 0.86, 0, 1));
}
function torqueCurve(rpm, eng) {
  const idle = eng.idleRpm, peak = eng.peakRpm, red = eng.redlineRpm;
  if (rpm <= peak) {
    const t = clamp((rpm - idle) / Math.max(1, peak - idle), 0, 1);
    return 0.55 + 0.45 * Math.sin(t * Math.PI / 2);
  }
  const t = clamp((rpm - peak) / Math.max(1, red - peak), 0, 1.25);
  return Math.max(0.2, 1 - 0.25 * t * t);
}

export class VehiclePhysics {
  constructor(defOrId, instance, terrain, collisionWorld = null, opts = {}) {
    this.def = typeof defOrId === 'string' ? VEHICLE_BY_ID[defOrId] : defOrId;
    this.instance = instance;
    this.terrain = terrain;
    this.collisionWorld = collisionWorld;
    this.onEvent = opts.onEvent || null;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.controls = { forward: 0, backward: 0, steer: 0, handbrake: 0 };
    this._extForce = new THREE.Vector3();
    this._extTorque = new THREE.Vector3();

    this.engineOn = false;
    this.cranking = 0;
    this.rpm = 0;
    this.gearIndex = 0;
    this.driveDir = 1;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
    this.special = false;
    this.steerAngle = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.fuel = instance.fuel ?? 0;
    this.temp = 72;
    this.tempTarget = 72;
    this.hydrolock = 0;
    this.rolloverTimer = 0;
    this.speedKmh = 0;
    this.speedSigned = 0;
    this.gearLabel = 'N';
    this.gearDisplay = 'N';
    this.surface = null;
    this.cargo = null;
    this.waterDepth = 0;
    this.groundedWheels = 0;
    this.slipSum = 0;
    this.airTime = 0;
    this.odoAccum = 0;
    this.lastDamageCause = '';
    this._surfaces = [];
    this._drivenFlags = [];
    this._couplings = [];
    this._terrainTmp = {};
    this._bodyHitCooldown = 0;
    this._emitCooldowns = {};
    this._fixedTime = 0;

    this.stats = computeVehicleStats(this.def, this.instance, this.instance.health);
    this.layout = null;
    this.wheels = [];
    this._configure(true);
    this.placeAt(opts.x ?? 0, opts.z ?? 0, opts.yaw ?? 0);
    if (opts.engineOn !== false) this.engineOn = true;
    if (this.engineOn) this.rpm = this.def.engine.idleRpm;
  }

  emit(type, data = {}) { if (this.onEvent) this.onEvent(type, data); }
  _emitThrottled(type, data, interval = 0.6) {
    if ((this._emitCooldowns[type] || 0) > 0) return;
    this._emitCooldowns[type] = interval;
    this.emit(type, data);
  }

  /** Recompute stats from upgrades + health. Layout is updated on upgrade changes. */
  refreshStats() {
    this.stats = computeVehicleStats(this.def, this.instance, this.instance.health);
    if (this.cargo && this.cargo.weight > 0) {
      const eff = this.cargo.weight * (this.stats.cargoFactor || 1);
      this.stats.mass += eff;
      this.stats.cargoEffective = eff;
    }
    return this.stats;
  }

  /** Attach or remove mission cargo (adds physical mass, reduced by roof racks). */
  setCargo(weight, name = '') {
    if (!weight || weight <= 0) this.cargo = null;
    else this.cargo = { weight, name };
    this.refreshStats();
  }

  _configure(resetWheels = false) {
    this.refreshStats();
    const old = this.layout;
    const L = computeLayout(this.def, this.stats);
    this.layout = L;
    const N = L.wheelCount;

    // Recompute contact points (bottom corners + roof corners) in COM-local frame.
    const hw = this.def.colliderHalfWidth * 0.9, hl = this.def.colliderHalfLength * 0.88;
    const lowY = L.bodyRise + 0.2 - L.hCom;
    const roofY = this.def.bodyHeight * 0.93 + L.bodyRise - L.hCom;
    this.contactPts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this.contactPts.push({ local: new THREE.Vector3(sx * hw, lowY, sz * hl), roof: false, lastHit: 0 });
      this.contactPts.push({ local: new THREE.Vector3(sx * hw * 0.86, roofY, sz * hl * 0.82), roof: true, lastHit: 0 });
    }

    // Roll/pitch/yaw inertia around COM.
    const W = hw * 2, H = this.def.bodyHeight, Lh = hl * 2;
    const m = this.stats.mass;
    this.inertia = new THREE.Vector3(
      (m / 12) * (H * H + Lh * Lh) * 1.08,
      (m / 12) * (W * W + Lh * Lh) * 1.08,
      (m / 12) * (W * W + H * H) * 1.08,
    );
    this.invInertia = new THREE.Vector3(1 / this.inertia.x, 1 / this.inertia.y, 1 / this.inertia.z);

    // Rebuild wheel records if count changed or forced.
    if (resetWheels || this.wheels.length !== N) {
      this.wheels = [];
      this._surfaces = [];
      for (let i = 0; i < N; i++) {
        const wd = L.wheelDefs[i];
        this.wheels.push({
          def: wd, index: i, omega: 0, comp: L.staticComp, prevComp: L.staticComp, compVel: 0,
          currentLen: L.rest - L.staticComp, displayLen: L.rest - L.staticComp,
          contact: false, wasContact: false, airTime: 0, load: 0, F: 0, mu: 0, slipK: 0, slipA: 0,
          fx: 0, fy: 0, surface: {}, steerF: new THREE.Vector3(0, 0, 1), wheelLeft: new THREE.Vector3(1, 0, 0),
          contactPoint: new THREE.Vector3(), mountW: new THREE.Vector3(), vLongC: 0, vLeftC: 0,
          driveTorque: 0, couplingTorque: 0, sinkOffset: 0, locked: false, wet: 0,
        });
        this._surfaces.push({});
      }
    } else {
      // Keep wheel states but sync definitions & equilibrium values.
      for (let i = 0; i < N; i++) {
        const w = this.wheels[i];
        w.def = L.wheelDefs[i];
        w.comp = L.staticComp; w.prevComp = L.staticComp; w.compVel = 0;
        w.currentLen = L.rest - L.staticComp; w.displayLen = L.rest - L.staticComp;
        w.omega = 0; w.contact = false; w.wasContact = false;
      }
    }
    this._drivenFlags = new Array(N).fill(false);
    this._couplings = new Array(N).fill(0);
    this.wheelInertia = 2.0 * Math.pow(L.R / 0.44, 2) * Math.pow(m / 2000, 0.35);
    // Brake torque capacities scale with weight and wheel radius.
    const totalWeight = m * G;
    this.brakeCapFront = (totalWeight * 0.62 * L.R / N) * 1.18;
    this.brakeCapRear = (totalWeight * 0.62 * L.R / N) * 0.92;
    this.aeroCdA = 0.52 * (W * H * 0.82) * (this.def.style === 'heavy' || this.def.style === 'military' ? 1.35 : 1.0);

    if (old && !resetWheels) {
      this.pos.y += L.hCom - old.hCom;
    }
  }

  /** Called after garage changes to tires/suspension/engine. Keeps pose roughly intact. */
  reconfigure(keepPose = true) {
    const x = this.pos.x, z = this.pos.z;
    const forward = _fwd.copy(FORWARD).applyQuaternion(this.quat);
    const yaw = Math.atan2(forward.x, forward.z);
    this.refreshStats();
    this._configure(false);
    if (keepPose) {
      this.pos.x = x; this.pos.z = z;
      this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    } else {
      this.placeAt(x, z, yaw);
    }
    if (this.engineOn) this.rpm = Math.max(this.def.engine.idleRpm, this.rpm);
  }

  placeAtGroundOnly(x, z, y) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0); }

  placeAt(x, z, yaw = 0) {
    const bridge = this.terrain.bridgeAt(x, z);
    let h = this.terrain.heightAt(x, z);
    if (bridge) h = Math.max(h, bridge.y);
    this.pos.set(x, h + this.layout.hCom + 0.03, z);
    this.quat.setFromAxisAngle(WORLD_UP, yaw);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.steerAngle = 0;
    this.driveDir = 1;
    this.gearIndex = 0;
    this.shiftTimer = 0;
    this.shiftCooldown = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = 0;
    this.rolloverTimer = 0;
    if (this.engineOn) this.rpm = this.def.engine.idleRpm;
    for (const w of this.wheels) {
      w.omega = 0; w.comp = this.layout.staticComp; w.prevComp = this.layout.staticComp; w.compVel = 0;
      w.currentLen = this.layout.rest - this.layout.staticComp; w.displayLen = w.currentLen;
      w.contact = false; w.wasContact = false; w.airTime = 0;
    }
  }

  resetUpright() {
    const f = _fwd.copy(FORWARD).applyQuaternion(this.quat);
    const yaw = Math.atan2(f.x, f.z);
    this.placeAt(this.pos.x, this.pos.z, yaw);
    this.emit('recovered');
  }

  toggleEngine() {
    if (this.engineOn) {
      this.stopEngine();
      return false;
    }
    if (this.cranking > 0) return false;
    this.tryStartEngine();
    return this.engineOn || this.cranking > 0;
  }

  tryStartEngine() {
    if (this.engineOn) return true;
    if (this.fuel <= 0.3) {
      this.emit('start_fail', { reason: 'Out of fuel — refuel before starting.' });
      return false;
    }
    if (this.instance.health.engine <= 1) {
      this.emit('start_fail', { reason: 'Engine destroyed — repair required.' });
      return false;
    }
    this.cranking = 0.62;
    this.emit('cranking');
    return true;
  }

  stopEngine() {
    if (!this.engineOn && this.cranking <= 0) return;
    this.engineOn = false;
    this.cranking = 0;
    this.emit('engine_stop');
  }

  toggleSpecial() {
    if (this.cranking > 0) return;
    this.special = !this.special;
    if (this.special) {
      this.gearIndex = Math.min(this.gearIndex, 1);
      this.shiftTimer = Math.max(this.shiftTimer, 0.25);
    }
    this.emit('special', { on: this.special });
  }

  addForce(force) {
    this._extForce.add(force);
  }

  addForceAtPoint(force, pointWorld) {
    this._extForce.add(force);
    _r.subVectors(pointWorld, this.pos);
    _v1.crossVectors(_r, force);
    this._extTorque.add(_v1);
  }

  addImpulse(impulse, pointWorld = null) {
    this.vel.addScaledVector(impulse, 1 / this.stats.mass);
    if (pointWorld) {
      _r.subVectors(pointWorld, this.pos);
      _v1.crossVectors(_r, impulse);
      this._applyWorldTorqueImpulse(_v1);
    }
  }

  _applyWorldTorqueImpulse(torqueImpulse) {
    _q1.copy(this.quat).invert();
    _v2.copy(torqueImpulse).applyQuaternion(_q1);
    _v2.x *= this.invInertia.x; _v2.y *= this.invInertia.y; _v2.z *= this.invInertia.z;
    _v2.applyQuaternion(this.quat);
    this.angVel.add(_v2);
  }

  _applyWorldTorque(torque, dt) {
    _q1.copy(this.quat).invert();
    _v2.copy(torque).applyQuaternion(_q1);
    _v2.x *= this.invInertia.x; _v2.y *= this.invInertia.y; _v2.z *= this.invInertia.z;
    _v2.applyQuaternion(this.quat);
    this.angVel.addScaledVector(_v2, dt);
  }

  /** Apply damage to a named system. */
  damagePart(part, amount, cause = '') {
    if (amount <= 0) return;
    const h = this.instance.health;
    if (part === 'tire') {
      amount *= 1.0;
    } else if (part === 'body') {
      amount *= Math.max(0.25, 1 - this.stats.bodyProtect);
    } else if (part === 'front') {
      amount *= Math.max(0.25, 1 - this.stats.frontProtect - this.stats.bodyProtect * 0.6);
      part = 'body';
    } else if (part === 'roll') {
      const builtIn = this.def.builtInCage ? 0.25 : 0;
      amount *= Math.max(0.2, 1 - this.stats.rollProtect - builtIn - this.stats.bodyProtect * 0.4);
      part = 'body';
    } else if (part === 'side') {
      amount *= Math.max(0.3, 1 - this.stats.sideProtect - this.stats.bodyProtect * 0.4);
      part = 'body';
    }
    if (part === 'tire') return;
    if (h[part] !== undefined) {
      const before = h[part];
      h[part] = clamp(h[part] - amount, 0, 100);
      this.lastDamageCause = cause;
      const drop = before - h[part];
      if (drop > 0.4) {
        this._emitThrottled('damage', { part, amount: drop, cause, health: h[part] }, 0.5);
      }
      if (part === 'engine' && h.engine <= 1 && this.engineOn) {
        this.engineOn = false; this.emit('engine_dead', { cause });
      }
      if (part === 'fuelTank' && drop > 2) {
        this.fuel = Math.max(0, this.fuel - drop * 0.12);
      }
      this.refreshStats();
    }
  }

  damageTire(index, amount, cause = '') {
    const h = this.instance.health.tires;
    if (h[index] === undefined) return;
    const before = h[index];
    h[index] = clamp(h[index] - amount, 0, 100);
    const drop = before - h[index];
    if (drop > 0.6) this._emitThrottled('tire_damage', { index, amount: drop, health: h[index], cause }, 0.5);
    if (before > 0 && h[index] <= 0) {
      this.emit('tire_burst', { index });
    }
  }

  repairAll() {
    const h = this.instance.health;
    h.engine = 100; h.transmission = 100; h.suspension = 100; h.fuelTank = 100; h.lights = 100; h.body = 100; h.radiator = 100;
    h.tires = h.tires.map(() => 100);
    this.instance.spareUsed = false;
    this.temp = 72; this.hydrolock = 0;
    this.refreshStats();
    this.emit('repaired');
  }

  refuel(amount) {
    this.fuel = clamp(this.fuel + amount, 0, this.stats.fuelCapacity);
    this.instance.fuel = this.fuel;
  }

  useSpareTire() {
    const inst = this.instance;
    if (!inst.upgrades.exterior || inst.upgrades.exterior.spareTire !== 'fullSize') return { ok: false, reason: 'No spare tyre fitted. Buy one in the garage.' };
    if (inst.spareUsed) return { ok: false, reason: 'Spare tyre already used — repair at a garage.' };
    const tires = inst.health.tires;
    let worst = -1, worstH = 101;
    for (let i = 0; i < tires.length; i++) if (tires[i] < worstH) { worstH = tires[i]; worst = i; }
    if (worst < 0 || worstH >= 88) return { ok: false, reason: 'All tyres are in good condition.' };
    tires[worst] = 82;
    inst.spareUsed = true;
    this.emit('spare_used', { index: worst });
    return { ok: true, index: worst };
  }

  /* ================================================================ */
  /* Main physics step                                                */
  /* ================================================================ */
  step(dt) {
    if (!(dt > 0)) return;
    const st = this.stats, def = this.def, L = this.layout, wheels = this.wheels, N = wheels.length;
    const m = st.mass, invM = 1 / m;
    const pos = this.pos, vel = this.vel, q = this.quat, angVel = this.angVel;
    const eng = def.engine, dtC = def.drivetrain;

    this._fixedTime += dt;
    if (this._emitCooldowns && Object.keys(this._emitCooldowns).length) {
      for (const k in this._emitCooldowns) { this._emitCooldowns[k] -= dt; if (this._emitCooldowns[k] <= 0) delete this._emitCooldowns[k]; }
    }
    this._bodyHitCooldown = Math.max(0, this._bodyHitCooldown - dt);

    // Basis vectors.
    const fwd = _fwd.copy(FORWARD).applyQuaternion(q);
    const up = _up.copy(WORLD_UP).applyQuaternion(q);
    const down = _down.copy(up).negate();
    const vLongBody = vel.dot(fwd);
    const speedAbs = vel.length();

    // Cranking timer.
    if (this.cranking > 0) {
      this.cranking -= dt;
      if (this.cranking <= 0) {
        this.cranking = 0;
        this.engineOn = true;
        this.rpm = Math.max(eng.idleRpm, this.rpm);
        this.emit('engine_start');
      }
    }
    // Fuel / engine health checks.
    if (this.engineOn && this.fuel <= 0) { this.engineOn = false; this.emit('out_of_fuel'); }
    if (this.engineOn && this.instance.health.engine <= 0.5) { this.engineOn = false; this.emit('engine_dead', { cause: 'engine failure' }); }
    const engineAlive = this.engineOn && this.cranking <= 0;

    // ---- Driver inputs: W/S logic with braking then reverse ----
    const c = this.controls;
    let throttleTarget = 0, brakeTarget = 0;
    if (engineAlive) {
      if (this.driveDir === 1) {
        if (c.forward > 0.02) throttleTarget = c.forward;
        if (c.backward > 0.02) {
          if (vLongBody > 1.1) brakeTarget = c.backward;
          else { this._setDriveDir(-1); throttleTarget = c.backward; }
        }
      } else {
        if (c.backward > 0.02) throttleTarget = c.backward;
        if (c.forward > 0.02) {
          if (vLongBody < -1.0) brakeTarget = c.forward;
          else { this._setDriveDir(1); throttleTarget = c.forward; }
        }
      }
    } else if (!engineAlive && this.cranking <= 0) {
      // Engine off: automatic parking brake keeps the vehicle parked.
      brakeTarget = 1;
    }
    this.throttle = damp(this.throttle, throttleTarget, 12, dt);
    this.brake = damp(this.brake, brakeTarget, 18, dt);
    this.handbrake = damp(this.handbrake, c.handbrake > 0.05 ? 1 : 0, 22, dt);
    // Steering.
    const steerLimit = def.steering.maxAngle * (1 - 0.43 * clamp(Math.abs(vLongBody) / 38, 0, 1));
    const steerTarget = clamp(c.steer, -1, 1) * steerLimit;
    const steerRate = Math.abs(c.steer) > 0.05 ? def.steering.speed : def.steering.returnSpeed;
    this.steerAngle = moveToward(this.steerAngle, steerTarget, steerRate * dt);

    // ---- Wheel raycasts & suspension ----
    const rest = L.rest, travel = L.travel, kSpring = st.springRate, kDamper = st.damper, kStop = def.suspension.bumpStop;
    const staticLoad = (m * G) / N;
    const maxSpringF = staticLoad * 9.5;
    _push.copy(up); if (_push.y < 0.15) { _push.set(0, 1, 0); } else { _push.multiplyScalar(0.7).addScaledVector(WORLD_UP, 0.3).normalize(); }
    let grounded = 0;
    let rollSum = 0;

    for (let i = 0; i < N; i++) {
      const w = wheels[i], wd = w.def, surf = w.surface;
      w.wasContact = w.contact;
      // Mount world point.
      w.mountW.copy(wd.mountLocal).applyQuaternion(q).add(pos);
      let contact = false;
      if (down.y < -0.22) {
        let cx = w.mountW.x, cz = w.mountW.z, t = 0;
        for (let it = 0; it < 2; it++) {
          this.terrain.sampleTerrain(cx, cz, surf);
          t = (w.mountW.y - surf.height) / (-down.y);
          if (it === 0) { cx = w.mountW.x + down.x * t; cz = w.mountW.z + down.z * t; }
        }
        t = (w.mountW.y - surf.height) / (-down.y);
        if (t > -0.2 && t < 3.5) {
          const rayLen = t - L.R;
          if (rayLen <= rest + travel) {
            contact = true;
            w.contactPoint.set(cx, surf.height, cz);
            w.rayLen = rayLen;
            w.currentLen = rayLen;
          }
        }
      }
      if (!contact) {
        if (w.wasContact) w.contact = false;
        w.contact = false;
        w.airTime += dt;
        w.comp = -travel;
        w.compVel = 0;
        w.prevComp = w.comp;
        w.currentLen = rest + travel;
        w.displayLen = w.currentLen;
        w.F = 0; w.load = 0; w.slipK = 0; w.slipA = 0; w.fx = 0; w.fy = 0; w.mu = surf.grip || 0.6;
        w.sinkOffset = 0;
        w.vLongC = 0; w.vLeftC = 0;
        w.locked = false;
        w.steerF.set(0, 0, 1); w.wheelLeft.set(1, 0, 0);
        w.driveTorque = 0; w.couplingTorque = 0;
        if (w.rayLen === undefined) w.rayLen = rest + travel;
        continue;
      }
      w.contact = true;
      grounded++;
      const comp = rest - w.rayLen;
      w.comp = comp;
      const rawCompVel = (comp - w.prevComp) / dt;
      w.compVel = clamp(rawCompVel, -9, 9);
      w.prevComp = comp;
      let F = kSpring * comp + kDamper * w.compVel;
      if (comp > travel) F += kStop * (comp - travel) + kStop * 2.5 * Math.max(0, comp - travel) * Math.max(0, w.compVel);
      if (F < 0) F = 0;
      if (F > maxSpringF) F = maxSpringF;
      w.F = F; w.load = F;
      w.displayLen = clamp(w.rayLen, rest - travel * 1.22, rest + travel);
      w.sinkOffset = Math.min(0.2, (surf.sink || 0) * 0.34);

      if (!w.wasContact && w.airTime > 0.1) {
        const impactVel = Math.abs(w.compVel);
        if (impactVel > 1.0) {
          this.emit('landing', { index: i, strength: impactVel });
        }
      }
      // Landing / bottom-out damage.
      if (comp > travel * 0.98 && w.compVel > 1.4) {
        const over = clamp((comp - travel * 0.95) / Math.max(0.05, travel), 0, 2);
        const dmg = Math.pow(w.compVel - 1.2, 2) * over * 4.5 * dt;
        if (dmg > 0.0005) {
          this.damagePart('suspension', dmg * 0.55, 'hard landing');
          this.damageTire(i, dmg * 0.5, 'hard landing');
        }
      }
      w.airTime = 0;

      // Surface normal + wheel plane.
      _n.set(surf.nx, surf.ny, surf.nz);
      // Project chassis forward onto contact plane.
      _sf.copy(fwd).addScaledVector(_n, -fwd.dot(_n));
      if (_sf.lengthSq() < 0.01) { _sf.set(0, 0, 1).addScaledVector(_n, -_n.z); }
      _sf.normalize();
      const steerAngle = wd.steer ? this.steerAngle : 0;
      if (steerAngle !== 0) _sf.applyAxisAngle(_n, steerAngle);
      w.steerF.copy(_sf);
      _left.crossVectors(_n, _sf).normalize();
      w.wheelLeft.copy(_left);

      // Contact point velocity.
      _r.subVectors(w.contactPoint, pos);
      _vc.copy(angVel).cross(_r).add(vel);
      w.vLongC = _vc.dot(_sf);
      w.vLeftC = _vc.dot(_left);
      rollSum += w.vLongC;
    }
    this.groundedWheels = grounded;

    // ---- Engine, gearbox & torque distribution ----
    const dInfo = this._updateDrivetrain(dt, vLongBody, grounded, speedAbs);
    const { totalWheelTorque, driveActive, frontSplitEff } = dInfo;

    // Driving distribution.
    const frontCount = L.wheelDefs.reduce((a, wd) => a + (wd.axle === 'front' ? 1 : 0), 0);
    const rearCount = N - frontCount;
    const frontShare = frontCount > 0 ? frontSplitEff / frontCount : 0;
    const rearShare = rearCount > 0 ? (1 - frontSplitEff) / rearCount : 0;
    for (let i = 0; i < N; i++) {
      const w = wheels[i];
      w.driveTorque = driveActive ? totalWheelTorque * (w.def.axle === 'front' ? frontShare : rearShare) : 0;
      w.couplingTorque = 0;
    }

    // Differential couplings (axle lockers/LSD + centre coupling).
    const diffStage = st.diffStage;
    const lock = st.lockStrength;
    for (let ai = 0; ai < L.axleCount; ai++) {
      const ia = ai * 2, ib = ia + 1;
      const wa = wheels[ia], wb = wheels[ib];
      if (!wa || !wb) continue;
      let k = 0;
      if (!wa.def.front) {
        if (this.special && diffStage >= 2) k = lock;
        else if (this.special && diffStage === 1) k = 0.9;
        else if (diffStage >= 1) k = 0.25;
      } else {
        if (this.special && diffStage >= 3) k = lock;
      }
      if (k > 0) {
        const tau = 140 * k * (wb.omega - wa.omega);
        wa.couplingTorque += tau;
        wb.couplingTorque -= tau;
      }
    }
    // Centre coupling.
    if (frontSplitEff > 0.001 && rearCount > 0) {
      let fAvg = 0, rAvg = 0, fc = 0, rc = 0;
      for (let i = 0; i < N; i++) {
        const w = wheels[i];
        if (w.def.axle === 'front') { fAvg += w.omega; fc++; } else { rAvg += w.omega; rc++; }
      }
      fAvg /= Math.max(1, fc); rAvg /= Math.max(1, rc);
      let cf = 0;
      if (dtC.type === 'AWD') cf = 0.3 + (this.special ? 0.45 : 0);
      else if (dtC.type === '4WD') cf = this.special ? 1.3 : 0.8;
      else cf = 0.9; // RWD vehicle with front axle engaged in special mode
      const tauC = 150 * cf * (rAvg - fAvg);
      for (let i = 0; i < N; i++) {
        const w = wheels[i];
        w.couplingTorque += w.def.axle === 'front' ? tauC / fc : -tauC / rc;
      }
    }

    // ---- Forces & tire model ----
    _force.set(0, -m * G, 0);
    _torque.set(0, 0, 0);
    _force.add(this._extForce);
    _torque.add(this._extTorque);

    const tireCompound = st.tire;
    const tiresHealth = this.instance.health.tires;
    let slipSum = 0, contactCount = 0;

    for (let i = 0; i < N; i++) {
      const w = wheels[i];
      const wd = w.def;
      // Drive/coupling/brake constants always needed for wheel spin.
      const tireH = tiresHealth[i] ?? 100;
      const healthGrip = tireH <= 0 ? 0.12 : 0.42 + 0.58 * (tireH / 100);

      if (w.contact) {
        const surf = w.surface;
        const hFactor = tireH <= 0 ? 0.1 : 0.45 + 0.55 * (tireH / 100);
        // Tyre compound multipliers, blending to snow compound when snow cover is present.
        let tg = tireCompound.grip[surf.family] ?? 0.9;
        if (surf.snowAmount > 0.2 && surf.family !== 'snow') {
          const snowG = tireCompound.grip.snow ?? 0.9;
          tg = lerp(tg, snowG, surf.snowAmount * 0.65);
        }
        let tr = tireCompound.rolling[surf.family] ?? 1.0;
        // Overloading / narrow tyres sink more in soft surfaces.
        const sinkLoad = clamp(1 + (st.mass / (this.def.mass * 1.0) - 1) * 0.7, 0.85, 1.25);
        const rollCoeff = (surf.rolling * tr + (surf.sink || 0) * 0.19 * sinkLoad * clamp(Math.abs(w.vLongC) / 4, 0, 1)) * (tireH <= 0 ? 2.3 : 1);
        const mu = clamp(surf.grip * tg * healthGrip, 0.045, 1.35);
        const Nload = w.F * clamp(_push.dot(_n.set(surf.nx, surf.ny, surf.nz)), 0.2, 1.0);
        w.mu = mu;

        // Brake torque capacity.
        const footBr = this.brake;
        const capFoot = (wd.axle === 'front' ? this.brakeCapFront : this.brakeCapRear) * footBr;
        const capHand = (wd.axle === 'rear' ? this.brakeCapRear * 2.5 * this.handbrake : 0);
        // Locked-wheel detection for low-speed slip denominator.
        const likelyLocked = (footBr > 0.15 || (wd.axle === 'rear' && this.handbrake > 0.2)) && Math.abs(w.omega) < 1.2;
        w.locked = likelyLocked;

        const denomLong = Math.max(Math.abs(w.vLongC), likelyLocked ? 0.35 : 2.2);
        const slipK = (w.omega * L.R - w.vLongC) / denomLong;
        const alpha = Math.atan2(w.vLeftC, Math.max(Math.abs(w.vLongC), 1.25));
        let fx = mu * Nload * longCurve(slipK);
        const latScale = likelyLocked && wd.axle === 'rear' && this.handbrake > 0.2 ? 0.68 : 1.0;
        let fy = mu * Nload * latCurve(alpha) * latScale;
        // Friction ellipse.
        const maxF = mu * Nload;
        const comb = Math.hypot(fx, fy);
        if (comb > maxF && comb > 1e-6) { const sc = maxF / comb; fx *= sc; fy *= sc; }
        w.fx = fx; w.fy = fy; w.slipK = slipK; w.slipA = alpha;
        slipSum += Math.min(1.5, Math.abs(slipK)) + Math.min(1.5, Math.abs(alpha)) * 0.8;
        contactCount++;

        // Apply tire forces at contact point.
        _v3.copy(w.steerF).multiplyScalar(fx).addScaledVector(w.wheelLeft, -fy);
        _force.add(_v3);
        _r.subVectors(w.contactPoint, pos);
        _v4.crossVectors(_r, _v3);
        _torque.add(_v4);

        // Rolling / sinkage resistance (body + wheel).
        const vSign = Math.abs(w.vLongC) > 0.15 ? Math.sign(w.vLongC) : w.vLongC / 0.15;
        const rollF = Nload * rollCoeff * vSign;
        if (Math.abs(vLongBody) > 0.05 || Math.abs(w.omega) > 0.5) {
          _v3.copy(w.steerF).multiplyScalar(-rollF);
          _force.add(_v3);
          _v5.crossVectors(_r, _v3);
          _torque.add(_v5);
        }
        w._rollTorque = rollF * L.R * (Math.abs(w.omega) > 0.2 ? Math.sign(w.omega) : 0);
        // Suspension spring force at mount.
        _v3.copy(_push).multiplyScalar(w.F);
        _force.add(_v3);
        _r.copy(w.mountW).sub(pos);
        _v4.crossVectors(_r, _v3);
        _torque.add(_v4);
      } else {
        w._rollTorque = 0;
        w.mu = w.surface.grip || 0.6;
        w.fx = 0; w.fy = 0;
      }

      // ---- Wheel spin dynamics ----
      const Iw = this.wheelInertia;
      let tq = w.driveTorque + w.couplingTorque - w.fx * L.R - w._rollTorque;
      const capFoot = (wd.axle === 'front' ? this.brakeCapFront : this.brakeCapRear) * this.brake;
      const capHand = wd.axle === 'rear' ? this.brakeCapRear * 2.6 * this.handbrake : 0;
      const brakeCap = capFoot + capHand;
      let omega = w.omega;
      if (brakeCap > 1) {
        const target = omega + (tq / Iw) * dt;
        const decel = (brakeCap / Iw) * dt;
        if (Math.abs(target) <= decel) omega = 0;
        else omega = target - Math.sign(target) * decel;
      } else {
        omega += (tq / Iw) * dt;
      }
      // Clamp runaway spin.
      omega = clamp(omega, -260, 260);
      // Gentle bearing drag.
      omega *= (1 - 0.04 * dt);
      w.omega = omega;
    }
    this.slipSum = contactCount > 0 ? slipSum / contactCount : 0;

    // ---- Chassis ground contacts (body, bumpers, roof when rolled) ----
    this._chassisContacts(dt, _force, _torque);

    // ---- Aero drag & water interaction ----
    if (speedAbs > 0.01) {
      const dragMag = 0.5 * 1.225 * this.aeroCdA * speedAbs * speedAbs;
      _force.addScaledVector(vel, -dragMag / speedAbs);
    }
    // Water depth under vehicle centre (bridges exclude water).
    const br = this.terrain.bridgeAt(pos.x, pos.z);
    let waterDepth = 0;
    if (!br) {
      const gh = this.terrain.heightAt(pos.x, pos.z);
      waterDepth = Math.max(0, this.terrain.waterLevel - gh);
    }
    this.waterDepth = waterDepth;
    if (waterDepth > 0.22 && !br) {
      // Hydrodynamic drag grows with depth and speed.
      const sub = Math.min(waterDepth, 2.2);
      const wDrag = 1 + speedAbs * 0.55 * sub;
      _force.x -= vel.x * 34 * sub * wDrag;
      _force.z -= vel.z * 34 * sub * wDrag;
      // Slight buoyancy lift eases weight on tyres.
      _force.y += Math.min(m * G * 0.35, waterDepth * 900 * this.def.colliderHalfWidth * 2);
      // Engine drowning: compare depth with raised intake height.
      const intake = st.wadingDepth;
      if (waterDepth > intake && engineAlive) {
        const excess = waterDepth - intake;
        this.hydrolock += dt * (0.5 + Math.min(1.8, excess * 1.4));
        this.tempTarget -= 3;
        if (this.hydrolock > 1.0) {
          this.hydrolock = 0;
          this.engineOn = false;
          this.damagePart('engine', Math.min(46, 16 + excess * 9), 'water ingestion');
          this.emit('hydrolock', { depth: waterDepth });
        } else {
          this._emitThrottled('water_engine', { depth: waterDepth, intake }, 1.2);
        }
      } else if (waterDepth <= intake * 0.6) {
        this.hydrolock = Math.max(0, this.hydrolock - dt * 0.4);
      }
      // Water splash events from front wheels at speed.
      if (speedAbs > 2.5) this._emitThrottled('water_splash', { depth: waterDepth, speed: speedAbs }, 0.25);
    } else {
      this.hydrolock = Math.max(0, this.hydrolock - dt * 0.25);
    }

    // ---- Soft world boundary (natural rim hides it) ----
    const lim = 1160;
    if (Math.abs(pos.x) > lim) _force.x -= Math.sign(pos.x) * (Math.abs(pos.x) - lim) * m * 2.2 + vel.x * Math.abs(vel.x) * 0;
    if (Math.abs(pos.z) > lim) _force.z -= Math.sign(pos.z) * (Math.abs(pos.z) - lim) * m * 2.2;

    // ---- Integrate linear & angular motion ----
    vel.addScaledVector(_force, invM * dt);
    this._applyWorldTorque(_torque, dt);
    // Aerodynamic / numerical angular damping.
    angVel.multiplyScalar(Math.exp(-0.42 * dt));
    const angSpeed = angVel.length();
    if (angSpeed > 14) angVel.multiplyScalar(14 / angSpeed);
    pos.addScaledVector(vel, dt);
    if (angSpeed > 1e-5) {
      const ax = _v1.copy(angVel).multiplyScalar(1 / angSpeed);
      _q1.setFromAxisAngle(ax, angSpeed * dt);
      q.premultiply(_q1).normalize();
    }

    // Static / dynamic collisions against world colliders.
    if (this.collisionWorld) this.collisionWorld.resolveVehicle(this);

    // ---- Consumables, temperature, damage timers ----
    this._updateConsumables(dt, engineAlive, speedAbs);

    // ---- Telemetry ----
    const fwd2 = _fwd.copy(FORWARD).applyQuaternion(q);
    this.speedSigned = vel.dot(fwd2) * 3.6;
    this.speedKmh = Math.abs(this.speedSigned);
    const up2 = _up.copy(WORLD_UP).applyQuaternion(q);
    if (up2.y < 0.32 && speedAbs < 3) this.rolloverTimer += dt; else this.rolloverTimer = Math.max(0, this.rolloverTimer - dt * 2);
    // Dominant surface: from a grounded front wheel if possible.
    let surfChoice = null;
    for (let i = N - 1; i >= 0; i--) { if (wheels[i].contact) { surfChoice = wheels[i].surface; break; } }
    if (!surfChoice) surfChoice = wheels[0].surface;
    this.surface = surfChoice;

    // Clear external accumulators.
    this._extForce.set(0, 0, 0);
    this._extTorque.set(0, 0, 0);
  }

  _setDriveDir(dir) {
    if (this.driveDir === dir) return;
    this.driveDir = dir;
    this.gearIndex = 0;
    this.shiftTimer = Math.max(this.shiftTimer, 0.22);
    this.emit('gear_select', { dir });
  }

  _updateDrivetrain(dt, vLongBody, grounded, speedAbs) {
    const st = this.stats, def = this.def, L = this.layout, eng = def.engine, dtC = def.drivetrain;
    const wheels = this.wheels, N = wheels.length;
    const engineAlive = this.engineOn && this.cranking <= 0;
    const low = this.special ? st.lowRange : 1;
    const gearBox = this.driveDir === -1 ? -dtC.reverse : dtC.gears[this.gearIndex];
    const totalRatio = gearBox * dtC.finalDrive * low;

    // Throttle cut at speed limiter.
    let throttleEff = this.throttle;
    if (this.driveDir === 1) {
      throttleEff *= clamp((st.topSpeed - vLongBody) / 1.2 + 0.03, 0, 1);
    } else {
      const revLimit = st.topSpeed * 0.3;
      throttleEff *= clamp((revLimit + vLongBody) / 0.8 + 0.03, 0, 1);
    }
    if (!engineAlive) throttleEff = 0;

    // RPM calculations.
    const speedRpm = Math.abs((vLongBody / L.R) * totalRatio) * (60 / (2 * Math.PI));
    let targetRpm;
    if (this.cranking > 0) targetRpm = 330 + this.throttle * 260;
    else if (!this.engineOn) targetRpm = 0;
    else if (this.shiftTimer > 0) targetRpm = eng.idleRpm + this.throttle * (eng.launchRpm + 420 - eng.idleRpm);
    else {
      const launch = this.throttle > 0.02
        ? eng.idleRpm + this.throttle * (eng.launchRpm - eng.idleRpm) * (1 - clamp(Math.abs(vLongBody) / 3.4, 0, 1))
        : eng.idleRpm;
      targetRpm = Math.max(eng.idleRpm, speedRpm, launch);
    }
    targetRpm = clamp(targetRpm, 0, eng.redlineRpm + 260);
    this.rpm = damp(this.rpm, targetRpm, this.cranking > 0 ? 6 : 11, dt);
    if (!this.engineOn && this.cranking <= 0) this.rpm = damp(this.rpm, 0, 7, dt);

    // Shift bookkeeping.
    if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.shiftCooldown > 0) this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    // Automatic gear shifts (forward gears only).
    if (engineAlive && this.driveDir === 1 && this.shiftTimer <= 0) {
      const shiftUpRpm = eng.redlineRpm * dtC.shiftUp;
      const shiftDownRpm = eng.redlineRpm * dtC.shiftDown;
      if (this.gearIndex < dtC.gears.length - 1 && speedRpm > shiftUpRpm && this.throttle > 0.12) {
        this.gearIndex++;
        this.shiftTimer = st.shiftTime;
        this.shiftCooldown = 0.5;
        this.emit('shift', { gear: this.gearIndex + 1, dir: 1 });
      } else if (this.gearIndex > 0 && this.shiftCooldown <= 0) {
        const kickdown = this.throttle > 0.72 && speedRpm < eng.peakRpm * 0.82;
        if (speedRpm < shiftDownRpm || kickdown) {
          this.gearIndex--;
          this.shiftTimer = Math.max(0.14, st.shiftTime * 0.85);
          this.shiftCooldown = 0.85;
          this.emit('shift', { gear: this.gearIndex + 1, dir: -1 });
        }
      }
    }

    // Engine torque.
    let crankTorque = 0;
    let dragTorque = 0;
    if (engineAlive) {
      const limiter = this.rpm >= eng.redlineRpm + 20 ? 0 : 1;
      const shifting = this.shiftTimer > 0;
      if (!shifting) {
        crankTorque = torqueCurve(this.rpm, eng) * st.maxTorque * (this._hotDerate ?? 1) * throttleEff * limiter;
      }
      if (this.engineOn) {
        // Engine braking: stronger at high rpm, fades near standstill via clutch factor.
        const clutchF = clamp(Math.abs(vLongBody) / 1.4, 0, 1) * (shifting ? 0 : 1);
        dragTorque = (eng.braking + 0.035 * (1 - throttleEff)) * st.maxTorque * (0.35 + 0.65 * Math.min(1, this.rpm / eng.redlineRpm)) * clutchF;
      }
    }
    const netCrank = crankTorque - dragTorque;
    const totalWheelTorque = netCrank * totalRatio * st.efficiency;
    const driveActive = engineAlive && this.shiftTimer <= 0;

    // Drive layout.
    const type = dtC.type;
    const specialAWD = type === 'RWD' && this.special && dtC.specialEngagesFront;
    let frontSplitEff = 0;
    if (type === 'AWD' || type === '4WD') frontSplitEff = dtC.frontSplit;
    else if (specialAWD) frontSplitEff = 0.5;

    // Gear display.
    if (this.cranking > 0) { this.gearLabel = '...'; this.gearDisplay = '...'; }
    else if (!this.engineOn) { this.gearLabel = 'N'; this.gearDisplay = 'N'; }
    else if (this.driveDir === -1) { this.gearLabel = 'R'; this.gearDisplay = 'R'; }
    else if (this.shiftTimer > 0.02) { this.gearLabel = String(this.gearIndex + 1); this.gearDisplay = 'S'; }
    else { this.gearLabel = String(this.gearIndex + 1); this.gearDisplay = String(this.gearIndex + 1); }

    this._driveTotalWheelTorque = totalWheelTorque;
    return { totalWheelTorque, driveActive, frontSplitEff, throttleEff, totalRatio, speedRpm };
  }

  _chassisContacts(dt, force, torque) {
    const q = this.quat, pos = this.pos, vel = this.vel, angVel = this.angVel, m = this.stats.mass;
    const k = m * 260, c = 0.55 * 2 * Math.sqrt(k * m) * 0.35 * 3.2;
    let worstPen = 0, worstPt = null, maxImpact = 0, impactPart = 'body';
    for (const pt of this.contactPts) {
      _r.copy(pt.local).applyQuaternion(q).add(pos);
      let gh = this.terrain.heightAt(_r.x, _r.z);
      const br = this.terrain.bridgeAt(_r.x, _r.z);
      if (br) gh = Math.max(gh, br.y + 0.02);
      const pen = gh + 0.04 - _r.y;
      if (pen <= 0) continue;
      if (pen > worstPen) { worstPen = pen; worstPt = pt; }
      // Point velocity.
      _vc.copy(angVel).cross(_v1.subVectors(_r, pos)).add(vel);
      const vn = _vc.y;
      let Fn = k * pen - c * Math.min(0, vn);
      Fn = clamp(Fn, 0, m * 160);
      // Friction.
      const vt = Math.hypot(_vc.x, _vc.z);
      _v2.set(0, Fn, 0);
      if (vt > 0.05) {
        const ffr = Math.min(0.72 * Fn, vt * m * 4.5);
        _v2.x = -_vc.x / vt * ffr;
        _v2.z = -_vc.z / vt * ffr;
      }
      force.add(_v2);
      _v3.subVectors(_r, pos);
      _v4.crossVectors(_v3, _v2);
      torque.add(_v4);
      if (vn < -3.0) {
        const impact = -vn;
        if (impact > maxImpact) {
          maxImpact = impact;
          impactPart = pt.roof ? 'roll' : (pt.local.z > 0 ? 'front' : 'body');
        }
      }
    }
    if (maxImpact > 3.0 && this._bodyHitCooldown <= 0) {
      this._bodyHitCooldown = 0.35;
      const dmg = (maxImpact - 2.8) * (this.def.style === 'heavy' || this.def.style === 'military' ? 1.2 : 1.55) / Math.max(0.7, this.stats.mass / 2000) * 1.35;
      this.damagePart(impactPart, dmg, 'chassis impact');
      this.emit('impact', { strength: maxImpact, part: impactPart });
    }
  }

  _updateConsumables(dt, engineAlive, speedAbs) {
    const st = this.stats, def = this.def, eng = def.engine, h = this.instance.health;
    const load = this.throttle * clamp(this.rpm / eng.redlineRpm, 0, 1) * (0.55 + 0.45 * (this.gearIndex / Math.max(1, def.drivetrain.gears.length - 1)));
    if (engineAlive) {
      const lph = eng.idleConsumption * 0.55 + eng.consumption * (0.2 + 0.8 * load) * (0.85 + 0.15 * (this.special ? 1.25 : 1));
      this.fuel = Math.max(0, this.fuel - (lph / 60) * dt); // 1 real second = 1 game minute
      // Fuel tank leak.
      if (h.fuelTank < 72) this.fuel = Math.max(0, this.fuel - ((72 - h.fuelTank) / 72) * 0.055 * dt * 3);
      if (this.fuel <= 0) { this.engineOn = false; this.emit('out_of_fuel'); }
    }
    this.instance.fuel = this.fuel;
    // Coolant temperature.
    const radFactor = (100 - h.radiator) / 100;
    const target = engineAlive ? (78 + load * 20 + radFactor * 36 + (h.engine < 50 ? (50 - h.engine) * 0.18 : 0)) : Math.max(28, 58 - Math.abs(speedAbs) * 0.3);
    this.tempTarget = lerp(this.tempTarget, target, 1 - Math.exp(-dt * 0.5));
    this.temp += (this.tempTarget - this.temp) * clamp(dt * 0.075, 0, 0.05);
    if (this.temp > 112 && engineAlive) {
      this.damagePart('engine', (this.temp - 112) * 0.028 * dt * 3.0, 'overheating');
      if (this.temp > 121) {
        this.engineOn = false;
        this.emit('overheat_shutdown', { temp: this.temp });
      }
      this._emitThrottled('overheating', { temp: this.temp }, 1.4);
    }
    if (this.temp > 100 && engineAlive) {
      // Power derate when hot.
      const derate = 1 - clamp((this.temp - 100) / 22, 0, 0.45);
      this._hotDerate = derate;
    } else this._hotDerate = 1;
    // Odometer.
    this.instance.odometer = (this.instance.odometer || 0) + speedAbs * dt / 1000;
    // Fuel tank leak visual state / tiny engine wear at sustained limiter.
    if (engineAlive && this.rpm > eng.redlineRpm - 30 && this.throttle > 0.5) {
      this.damagePart('engine', 0.015 * dt * 60 * 0.015, 'over-revving');
    }
    // Deep water engine wear while running without full hydrolock.
    if (this.waterDepth > st.wadingDepth * 0.92 && this.waterDepth < st.wadingDepth * 1.05 && engineAlive) {
      this.damagePart('engine', 0.08 * dt, 'water spray');
    }
  }

  /** Summarised telemetry for HUD and audio. */
  getTelemetry() {
    return {
      speedKmh: this.speedKmh, speedSigned: this.speedSigned, rpm: this.rpm, gear: this.gearLabel,
      driveDir: this.driveDir, special: this.special, engineOn: this.engineOn, cranking: this.cranking,
      throttle: this.throttle, brake: this.brake, handbrake: this.handbrake, steerAngle: this.steerAngle,
      fuel: this.fuel, fuelCapacity: this.stats.fuelCapacity, temp: this.temp, waterDepth: this.waterDepth,
      slip: this.slipSum, surface: this.surface, grounded: this.groundedWheels, rolloverTimer: this.rolloverTimer,
      frontSplit: this.stats.diffStage, lockLabel: this.stats.lockLabel, drivetrain: this.def.drivetrain.type,
      wadingDepth: this.stats.wadingDepth, engineHealth: this.instance.health.engine,
      tireHealth: this.instance.health.tires, health: this.instance.health, fuelTank: this.instance.health.fuelTank,
    };
  }

  /** Multiplayer-ready state snapshot (structured-clone friendly). */
  serializeState() {
    return {
      id: this.instance.networkId || null, ownerId: this.instance.ownerId || 'local',
      p: [this.pos.x, this.pos.y, this.pos.z], q: [this.quat.x, this.quat.y, this.quat.z, this.quat.w],
      v: [this.vel.x, this.vel.y, this.vel.z], w: [this.angVel.x, this.angVel.y, this.angVel.z],
      steer: this.steerAngle, rpm: this.rpm, gear: this.gearLabel, engineOn: this.engineOn,
      special: this.special, t: this._fixedTime,
    };
  }

  /** Apply a remote snapshot (for a network adapter driving non-local vehicles). */
  applyRemoteState(s) {
    this.pos.fromArray(s.p); this.quat.fromArray(s.q).normalize(); this.vel.fromArray(s.v); this.angVel.fromArray(s.w);
    this.steerAngle = s.steer; this.rpm = s.rpm; this.gearLabel = s.gear; this.engineOn = s.engineOn; this.special = s.special;
  }
}
