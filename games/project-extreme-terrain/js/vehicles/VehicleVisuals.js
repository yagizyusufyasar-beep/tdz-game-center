// Synchronises a vehicle's procedural 3D model with its physics state, lights, cockpit and cargo.
import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/MathUtils.js';
import { buildVehicleModel } from './VehicleFactory.js';
import { getMaterials } from '../world/Materials.js';
import { roundedBoxGeo, addMesh } from './VehicleGeometry.js';

const _up = new THREE.Vector3();
const _off = new THREE.Vector3();

export class VehicleVisuals {
  constructor(scene, physics, opts = {}) {
    this.scene = scene;
    this.physics = physics;
    this.inst = physics.instance;
    this.def = physics.def;
    this.visual = buildVehicleModel(this.def, this.inst, { stats: physics.stats, condition: this.inst.health });
    this.root = this.visual.root;
    this.root.name = 'vehicle_' + this.def.id;
    scene.add(this.root);
    this._syncVisualHandles();
    this.spinAngles = physics.wheels.map(() => 0);
    this.wheelMud = physics.wheels.map(() => 0);
    this.lastGearDisplay = '';
    this.headlightsOn = true;
    this._cargoGroup = null;
    this._cargoMounted = false;
    this._buildDamageDecals();
    this.sync(0.016, { nightFactor: 0, dayFactor: 1, overcast: 0 }, 0);
  }

  _syncVisualHandles() {
    const v = this.visual;
    this.hCom = v.hCom; this.bodyRise = v.bodyRise; this.mountRefY = v.mountRefY;
    this.wheelPivots = v.wheelPivots; this.wheelSpins = v.wheelSpins; this.refPoints = v.refPoints;
    this.anchors = v.anchors; this.eyeRef = v.eyeRef;
  }

  _buildDamageDecals() {
    const M = getMaterials();
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: 0.95, metalness: 0.1 });
    this.scratches = [];
    const halfW = this.def.model.width * 0.435 + 0.012;
    const belt = this.visual.anchors.belt || 1.0;
    const bottom = this.visual.anchors.bottomY || 0.36;
    const zs = [-0.8, -0.3, 0.35, 0.9, -1.2, 0.6, 0.1, -0.55];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const len = 0.35 + (i % 3) * 0.22, h = 0.035 + (i % 4) * 0.018;
      const geo = new THREE.PlaneGeometry(len, h);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(side * halfW, bottom + (belt - bottom) * (0.35 + (i % 4) * 0.13), zs[i]);
      m.rotation.y = side * Math.PI / 2;
      m.rotation.z = (i % 2 === 0 ? 1 : -1) * (0.35 + (i % 3) * 0.25);
      m.visible = false;
      m.userData.noMerge = true;
      m.castShadow = false;
      this.visual.chassis.add(m);
      this.scratches.push(m);
    }
    // A couple of front/scuff decals.
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28 + i * 0.08, 0.03), mat);
      m.position.set(-0.55 + i * 0.55, bottom + 0.22 + i * 0.14, this.def.model.length / 2 + 0.075);
      m.rotation.z = -0.25 + i * 0.35;
      m.visible = false; m.userData.noMerge = true; m.castShadow = false;
      this.visual.chassis.add(m);
      this.scratches.push(m);
    }
  }

  /** Rebuild model after garage modifications without replacing the physics object. */
  rebuild(scene, physics) {
    if (this.root.parent) this.root.parent.remove(this.root);
    this.physics = physics;
    this.inst = physics.instance;
    this.visual = buildVehicleModel(this.def, this.inst, { stats: physics.stats, condition: this.inst.health });
    this.root = this.visual.root;
    this.root.name = 'vehicle_' + this.def.id;
    scene.add(this.root);
    this._syncVisualHandles();
    this.spinAngles = physics.wheels.map(() => 0);
    this._cargoMounted = false; this._cargoGroup = null;
    this._buildDamageDecals();
    this.lastGearDisplay = '';
    this.sync(0.016, { nightFactor: 0, dayFactor: 1, overcast: 0 }, 0);
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    this.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose?.(); });
  }

  setHeadlights(on) { this.headlightsOn = on; }

  setCargo(loaded, cargo, anchorsCargoType) {
    if (!loaded) {
      if (this._cargoGroup) this._cargoGroup.visible = false;
      if (this.visual.rackLoadGroup) this.visual.rackLoadGroup.visible = true;
      this._cargoMounted = false;
      return;
    }
    if (!this._cargoGroup) {
      const M = getMaterials();
      const isBed = this.visual.anchors.cargoType === 'bed';
      const w = isBed ? 1.0 : 1.02, h = isBed ? 0.6 : 0.46, d = isBed ? 1.25 : 1.2;
      const g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0xa77b4d, roughness: 0.9 });
      const band = new THREE.MeshStandardMaterial({ color: 0x4a5155, roughness: 0.55, metalness: 0.45 });
      const tarp = new THREE.MeshStandardMaterial({ color: 0x3f5b4d, roughness: 0.95 });
      addMesh(g, roundedBoxGeo(w, h, d, 0.04, 0.025), wood, 0, h / 2, 0, {});
      addMesh(g, roundedBoxGeo(w + 0.05, h * 0.72, d + 0.05, 0.08, 0.035), tarp, 0, h * 0.62, 0, {});
      for (const dz of [-d * 0.3, d * 0.3]) {
        addMesh(g, new THREE.BoxGeometry(w + 0.045, h + 0.015, 0.07), band, 0, h / 2, dz, {});
        addMesh(g, new THREE.BoxGeometry(w + 0.09, 0.035, 0.085), band, 0, h * 0.5, dz, {});
      }
      for (const dx of [-w * 0.32, w * 0.32]) addMesh(g, new THREE.BoxGeometry(0.065, h + 0.02, d + 0.03), band, dx, h / 2 + 0.02, 0, {});
      addMesh(g, new THREE.BoxGeometry(0.32, 0.18, 0.02), new THREE.MeshStandardMaterial({ color: 0xe6c15c, roughness: 0.7 }), 0, h * 0.58, d / 2 + 0.085, {});
      // Lift slightly for roof placement.
      g.position.set(0, 0.015, 0);
      this.visual.cargoMount.add(g);
      this._cargoGroup = g;
    }
    this._cargoGroup.visible = true;
    if (this.visual.rackLoadGroup) this.visual.rackLoadGroup.visible = false;
    this._cargoMounted = true;
  }

  sync(dt, env, time) {
    const p = this.physics, v = this.visual, t = this.inst;
    if (!p || !v) return;
    // Place visual root relative to COM.
    _off.set(0, -v.hCom, 0).applyQuaternion(p.quat);
    this.root.position.copy(p.pos).add(_off);
    this.root.quaternion.copy(p.quat);

    // Wheels.
    for (let i = 0; i < p.wheels.length; i++) {
      const w = p.wheels[i];
      const pivot = v.wheelPivots[i], spin = v.wheelSpins[i];
      if (!pivot) continue;
      pivot.position.y = v.mountRefY - w.displayLen - (w.contact ? w.sinkOffset : 0);
      pivot.rotation.y = w.def.steer ? p.steerAngle : 0;
      this.spinAngles[i] = (this.spinAngles[i] + w.omega * dt) % (Math.PI * 2);
      spin.rotation.x = this.spinAngles[i];
      // Mud tint on tyres.
      const surf = w.surface || {};
      const muddy = w.contact && (surf.family === 'mud' || surf.family === 'swamp' || surf.family === 'sand') ? 0.25 + Math.min(0.75, Math.abs(w.slipK || 0) * 0.5) : 0;
      this.wheelMud[i] = damp(this.wheelMud[i], muddy, 0.7, dt);
      // Tint via wheel spin children rubber materials is costly; approximate with wheels hidden? Keep the accumulated value for spray logic.
    }

    // Steering wheel + needles.
    const cp = v.cockpit;
    if (cp) {
      cp.steeringSpin.rotation.z = -p.steerAngle * 2.25;
      const redline = this.def.engine.redlineRpm;
      const speedFrac = clamp(p.speedKmh / 180, 0, 1);
      const rpmFrac = clamp(p.rpm / Math.max(8000, redline * 1.1), 0, 1);
      const fuelFrac = clamp(p.fuel / Math.max(1, p.stats.fuelCapacity), 0, 1);
      const tempFrac = clamp((p.temp - 40) / 92, 0, 1);
      const deg = (f) => (135 - 270 * clamp(f, 0, 1)) * Math.PI / 180;
      if (cp.needles.speed) cp.needles.speed.rotation.z = deg(speedFrac);
      if (cp.needles.rpm) cp.needles.rpm.rotation.z = deg(clamp(p.rpm / 8000, 0, 1));
      if (cp.needles.fuel) cp.needles.fuel.rotation.z = deg(fuelFrac);
      if (cp.needles.temp) cp.needles.temp.rotation.z = deg(tempFrac);
      if (this.lastGearDisplay !== p.gearDisplay) {
        this.lastGearDisplay = p.gearDisplay;
        v.setGearDisplay(p.gearDisplay);
      }
      // Dashboard indicator LEDs.
      const ind = cp.indicators;
      const setLed = (o, on, bright = 1) => { if (!o) return; o.mat.color.copy(o.base); if (!on) o.mat.color.multiplyScalar(0.14); else o.mat.color.multiplyScalar(0.85 + bright * 0.6); };
      setLed(ind.awd, p.engineOn && p.def.drivetrain.type !== 'RWD', 0.5);
      setLed(ind.brake, p.handbrake > 0.2 || (p.brake > 0.25 && p.speedKmh < 2), 0.6);
      setLed(ind.engine, true, this.inst.health.engine < 35 ? 0.9 : 0.2);
      setLed(ind.lights, this.headlightsOn && (p.engineOn || p.cranking > 0), 0.5);
    }

    // Lights.
    const nightF = env ? env.nightFactor : 0;
    const overcast = env ? env.overcast : 0;
    const lightsPower = this.headlightsOn && (p.engineOn || p.cranking > 0) && this.inst.health.lights > 5;
    const broken = this.inst.health.lights < 35;
    const lm = v.lightMats;
    lm.head.emissiveIntensity = lightsPower ? (broken ? 0.9 : 2.8) : 0;
    lm.head.color.setHex(lightsPower ? (broken ? 0x8a7a5c : 0xfff0ce) : 0x777a7c);
    const auxOn = lightsPower && this.inst.health.lights > 45;
    lm.aux.emissiveIntensity = auxOn ? 3.2 : 0;
    lm.aux.color.setHex(auxOn ? 0xf2f6ff : 0x6f7276);
    const braking = p.brake > 0.15 && p.driveDir === 1 || (p.brake > 0.15 && p.speedSigned > 0.5);
    lm.tail.emissiveIntensity = braking ? 3.2 : (lightsPower ? 1.15 : 0.08);
    lm.reverse.emissiveIntensity = (p.engineOn && p.driveDir === -1) ? 2.4 : 0;
    const spotBase = (0.35 + 0.65 * nightF + 0.2 * overcast);
    for (const s of v.headSpots) {
      s.intensity = lightsPower ? (broken ? 260 : 980) * spotBase : 0;
    }
    if (v.auxSpot) v.auxSpot.intensity = auxOn ? 2000 * (0.22 + 0.78 * nightF + 0.15 * overcast) : 0;
    if (v.interiorLight) v.interiorLight.intensity = lightsPower ? 0.9 + nightF * 1.4 : 0;

    // Paint wear + scratch decals.
    const bodyDmg = 100 - this.inst.health.body;
    const baseRough = 0.33;
    v.mats.paint.roughness = clamp(baseRough + bodyDmg / 100 * 0.48, 0.3, 0.9);
    v.mats.paint.metalness = clamp(0.5 - bodyDmg / 100 * 0.3, 0.15, 0.55);
    const scratchCount = Math.min(this.scratches.length, Math.floor(bodyDmg / 9));
    for (let i = 0; i < this.scratches.length; i++) this.scratches[i].visible = i < scratchCount;
    if (v.spareGroup) v.spareGroup.visible = !this.inst.spareUsed;
  }
}
