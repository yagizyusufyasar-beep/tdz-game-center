// Builds all handcrafted world locations: village, garages, fuel stations, Rustworks, Red Mesa,
// campsites, landmarks, signs, abandoned vehicles and recovery targets.
import * as THREE from 'three';
import {
  HUBS, GARAGES, FUEL_STATIONS, MISSION_BOARDS, EXPLORATION_POINTS, WRECKS, RECOVERY_VEHICLES,
  CAMP_DECOR, FORD, ROUTES, WORLD,
} from '../data/worldLayout.js';
import { VEHICLE_BY_ID, createVehicleInstance } from '../data/vehicles.js';
import { getMaterials, createSignMaterial } from './Materials.js';
import {
  addMesh, addTube, roundedBoxGeo, profileGeo, DARK_PLASTIC, TUBE_DARK, TUBE_GALV, CHROME_MAT, RUBBER,
} from '../vehicles/VehicleGeometry.js';
import { buildWreckModel } from '../vehicles/VehicleFactory.js';
import { mergeGroupByMaterial } from '../core/GeometryMerge.js';
import { mulberry32, clamp, lerp, damp } from '../core/MathUtils.js';

const KIND_TO_DEF = {
  suv: 'kestrel', pickup: 'mammoth', crawler: 'scorpion', heavy: 'goliath', rally: 'dunerunner', utility: 'brute', military: 'titan',
};

function makeGableRoof(opts) {
  const { w, d, rise, y, roofMat, wallMat, rotY = 0, overhang = 0.5, ridgeMat = null } = opts;
  const g = new THREE.Group();
  g.position.y = y;
  g.rotation.y = rotY;
  const slopeLen = Math.hypot(w / 2 + overhang, rise);
  const angle = Math.atan2(rise, w / 2 + overhang);
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.08, 0.17, d + overhang * 2), roofMat);
    slab.position.set(side * (w / 4 + overhang / 2), rise / 2 + 0.02, 0);
    slab.rotation.z = -side * angle;
    slab.castShadow = true; slab.receiveShadow = true;
    g.add(slab);
  }
  // Gable triangles.
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const triGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, steps: 1 });
  triGeo.translate(0, 0, -0.08);
  for (const side of [-1, 1]) {
    const tri = new THREE.Mesh(triGeo, wallMat);
    tri.position.set(0, 0, side * (d / 2 - 0.08));
    tri.castShadow = true; tri.receiveShadow = true;
    g.add(tri);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, d + overhang * 2 + 0.06), ridgeMat || roofMat);
  ridge.position.set(0, rise + 0.1, 0); ridge.castShadow = true; g.add(ridge);
  return g;
}

function makeTentGeo(w, h, len) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -len / 2);
  return geo;
}

export class WorldBuilder {
  constructor(scene, terrain, collisionWorld) {
    this.scene = scene;
    this.terrain = terrain;
    this.collisionWorld = collisionWorld;
    this.M = getMaterials();
    this.group = new THREE.Group();
    this.group.name = 'world';
    this.scene.add(this.group);
    this.lights = [];
    this.anchors = [];
    this.dynamicAnchors = [];
    this.campPads = [];
    this.boardList = [];
    this.garageInfo = {};
    this.garageBarriers = {};
    this.animated = [];
    this.dynamicVehicles = [];
    this.hubById = Object.fromEntries(HUBS.map(h => [h.id, h]));
    this.rng = mulberry32(99173);
    this._buildVillage();
    this._buildIndustrial();
    this._buildRedMesa();
    this._buildCamps();
    this._buildFuelDepots();
    this._buildBoards();
    this._buildLandmarks();
    this._buildWrecks();
    this._buildRecoveryVehicles();
    this._buildRoadSigns();
  }

  /* ============================ HELPERS ============================ */
  _worldLocal(cx, cz, yaw, lx, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c };
  }
  _box(parent, w, h, d, mat, x, y, z, o = {}) {
    return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, o);
  }
  _rbox(parent, w, h, d, r, mat, x, y, z, o = {}) {
    return addMesh(parent, roundedBoxGeo(w, h, d, r, o.bevel ?? 0.025), mat, x, y, z, o);
  }
  _cyl(parent, rt, rb, h, seg, mat, x, y, z, o = {}) {
    return addMesh(parent, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, o);
  }
  _sph(parent, r, mat, x, y, z, o = {}) {
    return addMesh(parent, new THREE.SphereGeometry(r, o.ws || 10, o.hs || 8), mat, x, y, z, o);
  }
  _tube(parent, a, b, r, mat, seg = 7) { return addTube(parent, a, b, r, mat, seg); }
  _sign(parent, title, subtitle, w, h, x, y, z, rotY = 0, opts = {}) {
    const mat = createSignMaterial(title, subtitle, opts);
    const m = addMesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, { ry: rotY, castShadow: false, receiveShadow: false });
    // Backing board.
    if (!opts.noBack) addMesh(parent, new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.08), opts.boardMat || this.M.woodDark, x - Math.sin(rotY) * 0.05, y, z - Math.cos(rotY) * 0.05, { ry: rotY });
    return m;
  }

  _addWindow(parent, x, y, z, w, h, normal = 'z+', lit = false, trimMat = null) {
    const M = this.M;
    const glassMat = lit ? M.windowWarm : M.windowDark;
    const trim = trimMat || M.woodDark;
    const nMap = { 'z+': [0, 0, 1], 'z-': [0, 0, -1], 'x+': [1, 0, 0], 'x-': [-1, 0, 0] };
    const n = nMap[normal];
    const alongX = normal[0] === 'z';
    const g = new THREE.Group();
    g.position.set(x + n[0] * 0.035, y, z + n[2] * 0.035);
    parent.add(g);
    const paneW = w, paneH = h;
    if (alongX) {
      addMesh(g, new THREE.BoxGeometry(paneW, paneH, 0.045), glassMat, 0, 0, 0);
      addMesh(g, new THREE.BoxGeometry(paneW + 0.18, 0.11, 0.1), trim, 0, paneH / 2 + 0.05, 0);
      addMesh(g, new THREE.BoxGeometry(paneW + 0.24, 0.1, 0.16), trim, 0, -paneH / 2 - 0.05, 0.02);
      for (const sx of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.09, paneH + 0.05, 0.1), trim, sx * (paneW / 2 + 0.035), 0, 0);
      addMesh(g, new THREE.BoxGeometry(0.045, paneH, 0.065), trim, 0, 0, 0.03);
      addMesh(g, new THREE.BoxGeometry(paneW, 0.045, 0.065), trim, 0, 0.02, 0.03);
    } else {
      addMesh(g, new THREE.BoxGeometry(0.045, paneH, paneW), glassMat, 0, 0, 0);
      addMesh(g, new THREE.BoxGeometry(0.1, 0.11, paneW + 0.18), trim, 0, paneH / 2 + 0.05, 0);
      addMesh(g, new THREE.BoxGeometry(0.16, 0.1, paneW + 0.24), trim, 0.02, -paneH / 2 - 0.05, 0);
      for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.1, paneH + 0.05, 0.09), trim, 0, 0, sz * (paneW / 2 + 0.035));
      addMesh(g, new THREE.BoxGeometry(0.065, paneH, 0.045), trim, 0.03, 0, 0);
      addMesh(g, new THREE.BoxGeometry(0.065, 0.045, paneW), trim, 0.03, 0.02, 0);
    }
    return g;
  }

  _addDoor(parent, x, y, z, w, h, normal = 'z+', mat = null, knobSide = 1) {
    const M = this.M;
    mat = mat || M.woodDark;
    const d = normal[0] === 'z';
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    if (d) {
      addMesh(g, new THREE.BoxGeometry(w, h, 0.09), mat, 0, 0, 0);
      addMesh(g, new THREE.BoxGeometry(w + 0.2, 0.12, 0.14), M.woodPale, 0, h / 2 + 0.04, 0);
      for (const sx of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.11, h + 0.04, 0.14), M.woodPale, sx * (w / 2 + 0.045), 0, 0);
      addMesh(g, new THREE.BoxGeometry(0.045, 0.14, 0.06), CHROME_MAT, knobSide * (w * 0.32), 0.0, 0.075);
      addMesh(g, new THREE.BoxGeometry(w * 0.62, 0.04, 0.04), M.woodPale, 0, h * 0.22, 0.055);
      addMesh(g, new THREE.BoxGeometry(w * 0.62, 0.04, 0.04), M.woodPale, 0, -h * 0.22, 0.055);
    } else {
      addMesh(g, new THREE.BoxGeometry(0.09, h, w), mat, 0, 0, 0);
      addMesh(g, new THREE.BoxGeometry(0.14, 0.12, w + 0.2), M.woodPale, 0, h / 2 + 0.04, 0);
      for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(0.14, h + 0.04, 0.11), M.woodPale, 0, 0, sz * (w / 2 + 0.045));
      addMesh(g, new THREE.BoxGeometry(0.06, 0.14, 0.045), CHROME_MAT, 0.075, 0.0, knobSide * (w * 0.32));
    }
    return g;
  }

  _signpost(x, z, yaw, title, subtitle = '', w = 3.2, h = 1.55, opts = {}) {
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy, z); g.rotation.y = yaw;
    this.group.add(g);
    const postH = opts.postH || 2.6;
    const wood = opts.metalPost ? TUBE_DARK : this.M.log;
    for (const sx of (opts.singlePost ? [0] : [-w * 0.32, w * 0.32])) {
      this._box(g, 0.16, postH, 0.16, wood, sx, postH / 2, 0);
    }
    this._box(g, w + 0.2, h + 0.2, 0.12, opts.boardMat || this.M.woodDark, 0, postH - 0.15, 0.075);
    this._sign(g, title, subtitle, w, h, 0, postH - 0.15, 0.14, 0, { ...opts, noBack: true });
    this.collisionWorld.addCircle(x + Math.cos(yaw) * (opts.singlePost ? 0 : 0), z - Math.sin(yaw) * 0, 0.35, 'signpost', { damage: 0.2 });
    mergeGroupByMaterial(g);
    return g;
  }

  /* ============================ VILLAGE ============================ */
  _buildVillage() {
    const M = this.M;
    this._house({ x: -885, z: 452, w: 10, d: 8, h: 3.5, wall: M.wallCream, roof: M.roofRed, rise: 2.2, rotY: 0.08, seed: 1 });
    this._house({ x: -764, z: 450, w: 11, d: 8.4, h: 3.7, wall: M.wallOchre, roof: M.roofGreen, rise: 2.3, rotY: -0.04, seed: 2 });
    this._house({ x: -670, z: 466, w: 9, d: 7.5, h: 3.4, wall: M.wallBlue, roof: M.roofSlate, rise: 2.0, rotY: 0.05, seed: 3 });
    this._house({ x: -570, z: 470, w: 9.2, d: 7.6, h: 3.5, wall: M.wallCream, roof: M.roofRust, rise: 2.15, rotY: 0.12, seed: 4 });
    this._house({ x: -876, z: 576, w: 10.5, d: 8, h: 3.6, wall: M.wallGreen, roof: M.roofRust, rise: 2.25, rotY: 0.06, seed: 5 });
    this._house({ x: -752, z: 578, w: 11.2, d: 8.2, h: 3.8, wall: M.stuccoWarm, roof: M.roofRed, rise: 2.35, rotY: -0.03, seed: 6 });
    this._house({ x: -606, z: 586, w: 9.4, d: 8, h: 3.5, wall: M.stuccoCool, roof: M.roofGreen, rise: 2.1, rotY: -0.1, seed: 7 });
    this._house({ x: -555, z: 552, w: 7.2, d: 6.2, h: 3.1, wall: M.wallRed, roof: M.roofSlate, rise: 1.9, rotY: 0.22, seed: 8 });
    // Barn + silo at the west edge of the village.
    this._barn(-894, 420, 0.06);
    this._chapel(-566, 448);
    this._pinewoodFuel();

    // Village garages.
    for (const gd of GARAGES) {
      if (gd.id === 'pinewood') this._garage(gd, false);
    }

    // Fuel station is built later via _buildFuelStations.

    // Village street lamps (emissive fixtures + a few real point lights).
    const lampPositions = [[-880, 514], [-800, 495], [-720, 514], [-660, 494], [-590, 514], [-760, 542]];
    lampPositions.forEach(([x, z], i) => {
      const gy = this.terrain.heightAt(x, z);
      const g = new THREE.Group(); g.position.set(x, gy, z); this.group.add(g);
      this._cyl(g, 0.1, 0.16, 5.2, 8, M.steelDark, 0, 2.6, 0, { ry: 0 });
      this._box(g, 0.16, 0.16, 1.0, M.steelDark, 0, 5.15, 0.42);
      this._rbox(g, 0.42, 0.18, 0.6, 0.08, M.steelDark, 0, 5.06, 0.82);
      this._rbox(g, 0.32, 0.07, 0.46, 0.04, M.lampWarm, 0, 4.96, 0.82, { castShadow: false });
      this._cyl(g, 0.25, 0.3, 0.25, 8, M.concreteDark, 0, 0.12, 0, {});
      mergeGroupByMaterial(g);
      this.collisionWorld.addCircle(x, z, 0.3, 'lamp post', { damage: 0.5 });
      if (i === 2 || i === 4 || i === 5) {
        const l = new THREE.PointLight(0xffc27a, 0, 26, 1.8);
        l.position.set(x, gy + 4.6, z + 0.8); this.group.add(l);
        this.lights.push({ light: l, base: 155, always: false, flicker: 0 });
      }
    });

    // Fences around the village fields.
    this._fenceRun(-915, 482, -860, 482, 14);
    this._fenceRun(-915, 482, -915, 548, 20);
    this._fenceRun(-915, 600, -840, 618, 10);
    this._fenceRun(-840, 618, -760, 618, 10);
    this._fenceRun(-520, 500, -520, 580, 10);
    // Hay bales in fields.
    for (const [x, z, r] of [[-905, 606, 0], [-892, 612, 0.4], [-878, 605, 0.2], [-795, 615, 1.2]]) {
      const gy = this.terrain.heightAt(x, z);
      const b = this._cyl(this.group, 0.85, 0.85, 1.25, 14, M.hay, x, gy + 0.85, z, { rz: Math.PI / 2, ry: r });
      this.collisionWorld.addCircle(x, z, 0.9, 'hay bale', { damage: 0.1 });
    }
    // A tractor / farm truck parked near the barn.
    this._farmProps();
  }

  _house(cfg) {
    const M = this.M;
    const { x, z, w, d, h = 3.5, wall, roof, rise = 2.2, rotY = 0, seed = 1 } = cfg;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = rotY; this.group.add(g);
    const rng = mulberry32(seed * 977 + 3);
    // Foundation + walls.
    this._box(g, w + 0.25, 1.0, d + 0.25, M.concreteDark, 0, -0.12, 0);
    this._box(g, w, h, d, wall, 0, h / 2 + 0.35, 0);
    this._box(g, w + 0.08, 0.55, d + 0.08, M.concrete, 0, 0.64, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this._box(g, 0.16, h, 0.16, M.woodPale, sx * (w / 2), h / 2 + 0.35, sz * (d / 2));
    // Roof (ridge along X).
    const roofG = makeGableRoof({ w: d, d: w, rise, y: h + 0.35, roofMat: roof, wallMat: wall, rotY: Math.PI / 2, overhang: 0.52 });
    g.add(roofG);
    // Chimney.
    const chX = w * 0.27, chZ = -d * 0.16;
    this._box(g, 0.68, 2.6, 0.68, M.brick, chX, h + rise * 0.6 + 0.6, chZ);
    this._box(g, 0.84, 0.16, 0.84, M.concreteDark, chX, h + rise * 0.6 + 1.95, chZ);
    // Door + step + porch.
    const frontZ = d / 2 + 0.015;
    this._addDoor(g, -w * 0.08, 1.46, frontZ, 1.0, 2.05, 'z+', M.woodDark);
    this._rbox(g, 1.5, 0.16, 0.8, 0.04, M.concrete, -w * 0.08, 0.45, frontZ + 0.42, {});
    // Front windows.
    const fwxs = w > 8.5 ? [-w * 0.32, w * 0.27] : [w * 0.27];
    for (const wx of fwxs) {
      const lit = rng() > 0.32;
      this._addWindow(g, wx, 2.08, frontZ, 1.35, 1.15, 'z+', lit, M.woodPale);
      this._box(g, 1.5, 0.2, 0.28, M.woodDark, wx, 1.37, frontZ + 0.16);
      for (let k = 0; k < 4; k++) this._sph(g, 0.11, k % 2 ? M.red : M.yellow, wx - 0.48 + k * 0.32, 1.55, frontZ + 0.2, { ws: 6, hs: 4 });
    }
    // Side + back windows.
    const sideLit = rng() > 0.45;
    this._addWindow(g, w / 2 + 0.015, 2.08, -d * 0.12, 1.2, 1.05, 'x+', sideLit, M.woodPale);
    this._addWindow(g, -w / 2 - 0.015, 2.08, d * 0.1, 1.2, 1.05, 'x-', rng() > 0.5, M.woodPale);
    this._addWindow(g, w * 0.2, 2.08, -d / 2 - 0.015, 1.15, 1.0, 'z-', false, M.woodPale);
    // Small porch roof.
    const porch = new THREE.Group();
    porch.position.set(-w * 0.08, 3.0, frontZ + 0.52); porch.rotation.x = 0.13;
    this._box(porch, 2.2, 0.12, 1.25, roof, 0, 0, 0);
    g.add(porch);
    for (const sx of [-0.92, 0.92]) {
      this._tube(g, [-w * 0.08 + sx, 0.42, frontZ + 1.02], [-w * 0.08 + sx, 2.82, frontZ + 1.02], 0.07, M.woodPale, 7);
      const p = this._worldLocal(x, z, rotY, -w * 0.08 + sx, frontZ + 1.0);
      this.collisionWorld.addCircle(p.x, p.z, 0.22, 'porch post', { damage: 0.3 });
    }
    // Roof ridge decoration & small attic vent.
    this._box(g, 0.9, 0.65, 0.06, M.windowDark, 0, h + 0.35 + rise * 0.45, d / 2 + 0.045);
    // Rain barrel beside the house.
    const rb = this._cyl(g, 0.38, 0.4, 0.95, 12, M.woodDark, w * 0.42, 0.84, frontZ - 0.15, {});
    this._cyl(g, 0.42, 0.42, 0.07, 12, TUBE_DARK, w * 0.42, 1.34, frontZ - 0.15, {});
    // Colliders + merge.
    this.collisionWorld.addBox(x, z, w / 2 + 0.15, d / 2 + 0.15, rotY, 'building', { damage: 1.0 });
    mergeGroupByMaterial(g);
  }

  _barn(x, z, rotY) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = rotY; this.group.add(g);
    const w = 14, d = 10, h = 4.6, rise = 3.6;
    this._box(g, w + 0.3, 1.0, d + 0.3, M.concreteDark, 0, -0.1, 0);
    this._box(g, w, h, d, M.wallRed, 0, h / 2 + 0.35, 0);
    const roofG = makeGableRoof({ w: d, d: w, rise, y: h + 0.35, roofMat: M.roofRust, wallMat: M.wallRed, rotY: Math.PI / 2, overhang: 0.65 });
    g.add(roofG);
    // White X door + trim.
    this._box(g, 4.2, 3.7, 0.12, M.woodDark, 0, 2.2, d / 2 + 0.05);
    for (const sx of [-2.1, 2.1]) this._box(g, 0.24, 3.85, 0.16, M.white, sx, 2.2, d / 2 + 0.07);
    this._box(g, 4.35, 0.22, 0.16, M.white, 0, 4.08, d / 2 + 0.07);
    // X braces.
    this._box(g, 0.16, 4.6, 0.08, M.white, 0, 2.2, d / 2 + 0.12, { rz: 0.52 });
    this._box(g, 0.16, 4.6, 0.08, M.white, 0, 2.2, d / 2 + 0.12, { rz: -0.52 });
    this._addWindow(g, 0, h + 0.35 + rise * 0.42, d / 2 + 0.05, 1.15, 1.0, 'z+', false, M.white);
    // Hay loft opening + pulley beam.
    this._box(g, 1.5, 1.5, 0.2, M.woodDark, 0, h + 0.35 + rise * 0.43, d / 2 + 0.07);
    this._box(g, 0.18, 0.18, 1.6, M.woodDark, 0, h + 0.35 + rise + 0.2, d / 2 + 0.85);
    this._tube(g, [0, h + rise + 0.2, d / 2 + 1.5], [0, h + rise - 0.7, d / 2 + 1.5], 0.025, TUBE_DARK, 5);
    // Side lean-to.
    this._box(g, 4.2, 0.14, 4.4, M.roofRust, -w / 2 - 1.8, 2.9, 0.5, { rz: 0.16 });
    for (const sz of [-1.5, 2.3]) this._tube(g, [-w / 2 - 3.7, 0.1, 0.5 + sz], [-w / 2 - 3.7, 2.55, 0.5 + sz], 0.11, M.log, 7);
    this.collisionWorld.addBox(x, z, w / 2 + 0.2, d / 2 + 0.2, rotY, 'barn', { damage: 1.0 });
    mergeGroupByMaterial(g);
    // Silo beside barn.
    const sx = x - 9.5, sz = z - 8.5, sy = this.terrain.heightAt(sx, sz);
    const sg = new THREE.Group(); sg.position.set(sx, sy, sz); this.group.add(sg);
    this._cyl(sg, 3.0, 3.15, 14, 18, M.steelGalv, 0, 7, 0);
    for (let k = 0; k < 5; k++) this._cyl(sg, 3.08, 3.1, 0.18, 18, M.steelDark, 0, 1.5 + k * 3.0, 0);
    this._sph(sg, 3.1, M.steelGalv, 0, 14, 0, { ws: 18, hs: 8 }).scale.y = 0.5;
    this._box(sg, 0.12, 15, 0.36, M.steelDark, 3.15, 7.4, 0.2);
    for (let k = 0; k < 12; k++) this._box(sg, 0.16, 0.06, 0.52, M.steelDark, 3.15, 0.8 + k * 1.2, 0.2);
    this.collisionWorld.addCircle(sx, sz, 3.3, 'silo', { damage: 1.0 });
    mergeGroupByMaterial(sg);
  }

  _chapel(x, z) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); this.group.add(g);
    const wall = M.stucco, roof = M.roofSlate;
    // Foundation.
    this._box(g, 10.4, 1.0, 13.0, M.concreteDark, 0, -0.1, -1.2);
    // Nave.
    this._box(g, 9, 4.8, 10.4, wall, 0, 2.75, -2.2);
    const naveRoof = makeGableRoof({ w: 9, d: 10.8, rise: 3.7, y: 5.15, roofMat: roof, wallMat: wall, rotY: 0, overhang: 0.45 });
    naveRoof.position.z = -2.2; g.add(naveRoof);
    // Tower.
    this._box(g, 3.6, 8.4, 3.6, wall, 0, 4.5, 3.0);
    this._box(g, 3.85, 0.35, 3.85, M.woodPale, 0, 8.75, 3.0);
    this._box(g, 3.9, 0.35, 3.9, M.woodPale, 0, 5.3, 3.0);
    const spire = addMesh(g, new THREE.ConeGeometry(2.65, 4.2, 4), roof, 0, 11.0, 3.0, { ry: Math.PI / 4 });
    this._box(g, 0.13, 1.35, 0.13, M.woodDark, 0, 13.7, 3.0);
    this._box(g, 0.72, 0.13, 0.13, M.woodDark, 0, 13.85, 3.0);
    // Tower louvres + clock face.
    for (const yy of [6.45, 7.15]) this._box(g, 1.4, 0.52, 0.08, M.windowDark, 0, yy, 4.84);
    for (let k = 0; k < 4; k++) this._box(g, 1.3, 0.06, 0.04, M.woodDark, 0, 6.3 + k * 0.24, 4.9);
    addMesh(g, new THREE.CylinderGeometry(0.58, 0.58, 0.1, 20), M.white, 0, 4.35, 4.84, { rx: Math.PI / 2 });
    addMesh(g, new THREE.CylinderGeometry(0.49, 0.49, 0.05, 20), M.windowDark, 0, 4.35, 4.91, { rx: Math.PI / 2 });
    this._box(g, 0.05, 0.36, 0.03, M.white, 0.04, 4.48, 4.95, { rz: -0.5 });
    this._box(g, 0.28, 0.05, 0.03, M.white, 0.16, 4.35, 4.97, {});
    // Arched door + steps.
    this._addDoor(g, 0, 1.75, 4.84, 1.25, 2.45, 'z+', M.woodDark);
    this._box(g, 1.75, 0.22, 2.2, M.concrete, 0, 0.36, 5.4);
    this._box(g, 2.0, 0.2, 0.55, M.concrete, 0, 0.16, 6.45);
    // Tall nave windows, some lit.
    for (const side of [-1, 1]) {
      const nx = side * 4.53;
      for (const wz of [-5.2, -2.2, 0.8]) {
        const lit = (wz === -2.2) || (side === -1 && wz === 0.8);
        this._box(g, 0.08, 2.25, 0.95, lit ? M.windowWarm : M.windowDark, nx, 3.1, wz);
        this._box(g, 0.13, 2.45, 0.12, M.woodDark, nx + side * 0.02, 3.1, wz - 0.53);
        this._box(g, 0.13, 2.45, 0.12, M.woodDark, nx + side * 0.02, 3.1, wz + 0.53);
        this._box(g, 0.13, 0.12, 1.13, M.woodDark, nx + side * 0.02, 4.3, wz);
        this._box(g, 0.13, 0.12, 1.13, M.woodDark, nx + side * 0.02, 1.9, wz);
        this._box(g, 0.11, 2.25, 0.06, M.woodDark, nx + side * 0.015, 3.1, wz);
      }
    }
    // Rear rose window.
    addMesh(g, new THREE.CylinderGeometry(0.8, 0.8, 0.08, 18), M.windowWarm, 0, 3.55, -7.44, { rx: Math.PI / 2 });
    this.collisionWorld.addBox(x, z - 2.2, 4.65, 5.35, 0, 'chapel', { damage: 1.0 });
    this.collisionWorld.addBox(x, z + 3.0, 1.95, 1.95, 0, 'chapel tower', { damage: 1.0 });
    mergeGroupByMaterial(g);
    const l = new THREE.PointLight(0xffc27a, 0, 24, 1.8);
    l.position.set(x, gy + 4.0, z + 4.0); this.group.add(l);
    this.lights.push({ light: l, base: 140, always: false, flicker: 0 });
  }

  _fenceRun(x1, z1, x2, z2, posts = 10) {
    const M = this.M;
    const len = Math.hypot(x2 - x1, z2 - z1);
    const yaw = Math.atan2(x2 - x1, z2 - z1);
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, this.terrain.heightAt((x1 + x2) / 2, (z1 + z2) / 2), (z1 + z2) / 2);
    g.rotation.y = yaw; this.group.add(g);
    const spacing = len / posts;
    for (let i = 0; i <= posts; i++) {
      const lz = -len / 2 + i * spacing;
      this._box(g, 0.16, 1.35, 0.16, M.woodDark, 0, 0.62, lz);
    }
    for (const yy of [0.5, 1.02]) this._box(g, 0.08, 0.13, len, M.woodPale, 0, yy, 0);
    mergeGroupByMaterial(g);
  }

  _farmProps() {
    const M = this.M;
    // Old red tractor near the barn.
    const x = -904, z = 446, gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = 0.7; this.group.add(g);
    this._rbox(g, 1.1, 0.75, 2.2, 0.12, M.red, 0, 1.0, 0.1, {});
    this._rbox(g, 0.9, 0.75, 0.9, 0.1, M.red, 0, 1.62, -0.35, {});
    this._box(g, 0.82, 0.55, 0.06, M.windowDark, 0, 1.72, 0.12);
    this._box(g, 0.95, 0.55, 1.1, M.steelDark, 0, 0.82, 0.85);
    this._box(g, 1.0, 0.12, 1.25, M.red, 0, 1.15, 1.15);
    this._tube(g, [-0.32, 1.1, 0.8], [-0.32, 2.25, 0.95], 0.07, M.steelDark, 7);
    for (const sx of [-1, 1]) {
      addMesh(g, new THREE.CylinderGeometry(0.85, 0.85, 0.45, 16), RUBBER, sx * 0.98, 0.85, -0.62, { rz: Math.PI / 2 });
      addMesh(g, new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14), RUBBER, sx * 0.82, 0.5, 1.32, { rz: Math.PI / 2 });
      addMesh(g, new THREE.CylinderGeometry(0.33, 0.33, 0.33, 12), M.yellow, sx * 0.84, 0.5, 1.32, { rz: Math.PI / 2 });
    }
    this.collisionWorld.addCircle(x, z, 1.8, 'tractor', { damage: 0.6 });
    mergeGroupByMaterial(g);
    // Crates by the barn.
    for (const [cx, cz, s] of [[-879, 434, 0.8], [-877.5, 433.8, 0.6], [-878.4, 433.5 + 0.8, 0.7]]) {
      const cy = this.terrain.heightAt(cx, cz);
      this._rbox(this.group, s, s, s, 0.05, M.woodPale, cx, cy + s / 2, cz, { ry: cx * 0.3 });
    }
  }

  /* ============================ GARAGES ============================ */
  _garage(gd, locked) {
    const M = this.M;
    const gy = this.terrain.heightAt(gd.x, gd.z);
    const g = new THREE.Group(); g.position.set(gd.x, gy, gd.z); g.rotation.y = gd.yaw; this.group.add(g);
    // Slab.
    this._rbox(g, 18.8, 0.22, 13.2, 0.06, M.concrete, 0, 0.02, 0.25, {});
    // Light concrete apron in front.
    this._rbox(g, 11, 0.12, 7.5, 0.04, M.asphalt, 0, -0.02, 9.9, {});
    // Wall sections with horizontal corrugated ribs.
    const wallH = 5.2;
    const wallSegs = [
      { x: -6.5, z: 0, w: 5.0, d: 11.9 }, { x: 6.5, z: 0, w: 5.0, d: 11.9 }, { x: 0, z: -5.95, w: 18.0, d: 0.42 },
    ];
    for (const ws of wallSegs) {
      this._box(g, ws.w, wallH, ws.d, M.garageWall, ws.x, wallH / 2 + 0.08, ws.z);
      this._box(g, ws.w + 0.06, 1.25, ws.d + 0.06, M.concreteDark, ws.x, 0.7, ws.z);
    }
    // Front corrugated trim panels left/right of bay + lintel.
    for (const sx of [-6.5, 6.5]) {
      this._box(g, 5.05, 0.5, 0.12, M.garageTrim, sx, 4.65, 6.02);
      for (let k = 0; k < 8; k++) this._box(g, 4.7, 0.075, 0.1, M.steelGalv, sx, 0.95 + k * 0.45, 6.06);
      this._box(g, 0.16, wallH, 0.16, M.steelDark, sx * 1.39, wallH / 2, 5.99);
    }
    this._box(g, 8.2, 0.74, 0.46, M.garageWall, 0, 4.95, 6.0);
    this._box(g, 8.2, 0.18, 0.52, M.garageTrim, 0, 4.58, 6.0);
    // Side and back wall ribs.
    for (const sx of [-9.02, 9.02]) for (let k = 0; k < 7; k++) this._box(g, 0.09, 0.09, 11.5, M.steelGalv, sx, 1.25 + k * 0.55, 0);
    for (let k = 0; k < 7; k++) this._box(g, 17.5, 0.09, 0.09, M.steelGalv, 0, 1.25 + k * 0.55, -6.19);
    // Roller shutter drum + partially rolled shutter.
    addMesh(g, new THREE.CylinderGeometry(0.17, 0.17, 7.85, 12), M.steelDark, 0, 4.45, 6.1, { rz: Math.PI / 2 });
    for (let k = 0; k < 4; k++) this._box(g, 7.78, 0.105, 0.06, k % 2 ? M.steel : M.steelDark, 0, 4.38 - k * 0.105, 6.06);
    // Roof.
    const roofG = makeGableRoof({ w: 13.2, d: 18.9, rise: 2.15, y: wallH + 0.08, roofMat: M.roofSlate, wallMat: M.garageWall, rotY: Math.PI / 2, overhang: 0.5, ridgeMat: M.garageTrim });
    g.add(roofG);
    // Sign board on the gable front.
    const signMat = createSignMaterial(gd.name.toUpperCase(), gd.id === 'pinewood' ? 'REPAIRS • UPGRADES • RECOVERY' : 'FIELD OUTFITTERS • FUEL DEPOT', {
      bg: gd.id === 'pinewood' ? '#1d2b2c' : '#31231c', fg: '#f5e8cb', accent: '#eeb044', fontSize: gd.id === 'pinewood' ? 50 : 46, subSize: 24,
    });
    addMesh(g, new THREE.BoxGeometry(9.9, 1.75, 0.16), M.steelDark, 0, 6.38, 6.17);
    addMesh(g, new THREE.PlaneGeometry(9.6, 1.5), signMat, 0, 6.38, 6.27, { castShadow: false, receiveShadow: false });
    for (const sx of [-5.2, 5.2]) this._rbox(g, 0.25, 0.28, 0.25, 0.05, M.lampWarm, sx, 6.38, 6.3, { castShadow: false });
    // Interior: ceiling lamps, workbench, pegboard, tool chest, tyres, drums.
    for (const lz of [-2.4, 1.6]) this._rbox(g, 3.2, 0.08, 0.34, 0.03, M.lampCool, 0, 4.68, lz, { castShadow: false });
    this._rbox(g, 5.4, 0.92, 0.72, 0.05, M.woodDark, 0, 0.57, -5.45, {});
    this._rbox(g, 5.5, 0.08, 0.82, 0.03, M.steelGalv, 0, 1.05, -5.45, {});
    this._rbox(g, 5.5, 1.35, 0.09, 0.03, M.woodPale, 0, 2.15, -5.76, {});
    // Tool silhouettes on pegboard.
    const toolCols = [M.red, M.steelGalv, M.yellow, M.steelDark, M.blue, M.orange];
    for (let k = 0; k < 16; k++) {
      const tx = -2.3 + (k % 8) * 0.64, ty = 1.72 + Math.floor(k / 8) * 0.55;
      if (k % 3 === 0) this._box(g, 0.16, 0.46, 0.05, toolCols[k % 6], tx, ty, -5.68);
      else if (k % 3 === 1) this._box(g, 0.38, 0.1, 0.05, toolCols[k % 6], tx, ty, -5.68);
      else this._tube(g, [tx - 0.16, ty - 0.16, -5.68], [tx + 0.14, ty + 0.18, -5.68], 0.035, toolCols[k % 6], 5);
    }
    // Tool chest (red) with drawers.
    this._rbox(g, 1.55, 1.15, 0.72, 0.06, M.red, 3.3, 0.67, -5.35, {});
    for (let k = 0; k < 4; k++) {
      this._box(g, 1.38, 0.19, 0.04, M.red, 3.3, 0.32 + k * 0.245, -4.97);
      this._box(g, 0.42, 0.035, 0.05, M.steelGalv, 3.3, 0.32 + k * 0.245, -4.93);
    }
    // Tyre stack.
    for (let k = 0; k < 4; k++) {
      const t = addMesh(g, new THREE.TorusGeometry(0.42, 0.17, 8, 18), RUBBER, 3.35, 0.34 + k * 0.32, -3.85, { rx: Math.PI / 2 });
    }
    // Oil drums.
    for (const [dx, dz, col] of [[-3.25, -5.1, M.blue], [-2.55, -5.35, M.red], [-3.0, -4.45, M.steelDark]]) {
      this._cyl(g, 0.34, 0.34, 0.95, 12, col, dx, 0.6, dz, {});
      this._cyl(g, 0.36, 0.36, 0.06, 12, M.steelDark, dx, 1.08, dz, {});
    }
    // Floor service-bay markings.
    for (const sx of [-3.3, 3.3]) this._box(g, 0.14, 0.02, 7.0, M.yellow, sx, 0.145, 1.6);
    this._box(g, 6.7, 0.02, 0.14, M.yellow, 0, 0.145, -1.86);
    this._box(g, 6.7, 0.02, 0.14, M.yellow, 0, 0.145, 5.06);
    // Exterior props: air compressor, tyre stack by door, sign light.
    this._rbox(g, 0.75, 0.9, 0.55, 0.08, M.blue, -4.9, 0.55, 6.75, {});
    this._cyl(g, 0.22, 0.22, 0.65, 10, M.blue, -4.9, 0.5, 6.42, { rz: Math.PI / 2 });
    for (let k = 0; k < 3; k++) addMesh(g, new THREE.TorusGeometry(0.4, 0.16, 7, 16), RUBBER, 5.2 + k * 0.08, 0.26 + k * 0.3, 6.85, { rx: Math.PI / 2 });
    // Colliders.
    const addLocalBox = (lx, lz, hx, hz, tag, dmg = 0.8) => {
      const w = this._worldLocal(gd.x, gd.z, gd.yaw, lx, lz);
      this.collisionWorld.addBox(w.x, w.z, hx, hz, gd.yaw, tag, { damage: dmg });
    };
    addLocalBox(-6.5, 0, 2.5, 5.95, 'garage wall', 0.9);
    addLocalBox(6.5, 0, 2.5, 5.95, 'garage wall', 0.9);
    addLocalBox(0, -5.95, 9.0, 0.25, 'garage wall', 0.9);
    addLocalBox(0, -5.45, 2.75, 0.45, 'workbench', 0.5);
    addLocalBox(3.3, -5.2, 0.85, 0.5, 'tool chest', 0.4);
    addLocalBox(-2.9, -5.0, 0.8, 0.7, 'oil drums', 0.4);
    for (const [ax, az, r] of [[3.35, -3.85, 0.6], [-4.9, 6.75, 0.6]]) {
      const w = this._worldLocal(gd.x, gd.z, gd.yaw, ax, az);
      this.collisionWorld.addCircle(w.x, w.z, r, 'garage props', { damage: 0.3 });
    }
    mergeGroupByMaterial(g);
    // Real light inside.
    const lp = this._worldLocal(gd.x, gd.z, gd.yaw, 0, 1.6);
    const l = new THREE.PointLight(0xffd9a8, 0, 30, 1.75);
    l.position.set(lp.x, gy + 4.2, lp.z); this.group.add(l);
    this.lights.push({ light: l, base: 240, always: false, flicker: 0 });
    // Locked barrier visual at door for the Rustworks outpost.
    if (locked) {
      const b = new THREE.Group(); b.position.set(0, 0, 6.08); g.add(b);
      this._box(b, 7.6, 0.32, 0.12, M.yellow, 0, 2.1, 0);
      this._box(b, 7.6, 0.32, 0.12, M.steelDark, 0, 1.25, 0);
      for (let k = 0; k < 8; k++) this._box(b, 0.4, 0.34, 0.14, M.steelDark, -3.3 + k * 0.94, 2.1, 0.01, { rz: 0.5 });
      this._box(b, 0.18, 2.8, 0.18, M.steelDark, -3.65, 1.4, 0);
      this._box(b, 0.18, 2.8, 0.18, M.steelDark, 3.65, 1.4, 0);
      const sm = createSignMaterial('OUTPOST LOCKED', 'UNLOCK AT TERMINAL', { bg: '#3b2318', fg: '#ffd9a1', accent: '#eaa23c', fontSize: 42, subSize: 24 });
      addMesh(b, new THREE.PlaneGeometry(3.4, 1.5), sm, 0, 3.2, 0.12, { castShadow: false });
      this._box(b, 3.55, 1.65, 0.1, M.steelDark, 0, 3.2, 0.06);
      mergeGroupByMaterial(b);
      this.garageBarriers[gd.id] = b;
    }
    this.garageInfo[gd.id] = { group: g, x: gd.x, z: gd.z, y: gy };
  }

  /* ============================ FUEL STATIONS ============================ */
  _buildFuelDepots() { /* visuals are built in _buildVillageFuel, _buildIndustrial and _buildRedMesa */ }

  _buildBoards() {
    const M = this.M;
    for (const bd of MISSION_BOARDS) {
      const gy = this.terrain.heightAt(bd.x, bd.z);
      const yaw = bd.hubId === 'village' ? 0.3 : bd.hubId === 'industrial' ? -0.4 : 0.15;
      const g = new THREE.Group(); g.position.set(bd.x, gy, bd.z); g.rotation.y = yaw; this.group.add(g);
      for (const sx of [-1.15, 1.15]) {
        this._box(g, 0.18, 3.4, 0.18, M.woodDark, sx, 1.7, 0);
        this._box(g, 0.42, 0.16, 0.42, M.concreteDark, sx, 0.08, 0);
      }
      this._rbox(g, 2.75, 1.6, 0.16, 0.04, M.wood, 0, 2.4, 0.03, {});
      this._box(g, 2.95, 0.16, 0.55, M.roofRust, 0, 3.35, 0.12, { rx: 0.12 });
      const sm = createSignMaterial('CONTRACT BOARD', 'MISSIONS • BOUNTIES • RECOVERY', { bg: '#2a241c', fg: '#f3e6c8', accent: '#e9a53c', fontSize: 48, subSize: 23 });
      addMesh(g, new THREE.PlaneGeometry(2.45, 0.62), sm, 0, 3.02, 0.115, { castShadow: false });
      const paperMats = [M.white, M.wallCream, M.yellow, M.wallCream];
      const papers = [[-0.85, 2.5, -0.08, 0.42, 0.56], [-0.3, 2.42, 0.06, 0.45, 0.6], [0.3, 2.52, -0.04, 0.42, 0.52], [0.85, 2.44, 0.05, 0.44, 0.6]];
      papers.forEach(([px, py, rz, pw, ph], i) => {
        this._box(g, pw, ph, 0.025, paperMats[i % paperMats.length], px, py, 0.125, { rz });
        for (let k = 0; k < 4; k++) this._box(g, pw * 0.72, 0.025, 0.012, M.steelDark, px, py + ph * 0.28 - k * 0.11, 0.145, { rz });
      });
      this._box(g, 0.55, 0.06, 0.025, M.red, -0.72, 2.77, 0.055, { rz: -0.08 });
      this.collisionWorld.addCircle(bd.x, bd.z, 1.3, 'contract board', { damage: 0.4 });
      mergeGroupByMaterial(g);
      this.boardList.push({ ...bd, y: gy, yaw });
    }
  }

  _pinewoodFuel() {
    const M = this.M;
    const fs = FUEL_STATIONS[0];
    const x = fs.x, z = fs.z;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); this.group.add(g);
    // Pads and apron towards the highway.
    this._rbox(g, 15.2, 0.2, 10.8, 0.05, M.concrete, 0, 0.02, 0.6, {});
    this._rbox(g, 10.5, 0.14, 6.0, 0.04, M.asphalt, 0, -0.01, -8.0, {});
    // Canopy.
    this._rbox(g, 14.2, 0.42, 9.6, 0.08, M.white, 0, 5.25, -0.2, {});
    this._rbox(g, 14.45, 0.3, 9.85, 0.06, M.red, 0, 5.02, -0.2, {});
    this._rbox(g, 14.45, 0.2, 9.85, 0.06, M.white, 0, 5.55, -0.2, {});
    const sign = createSignMaterial('PINEWOOD FUEL', 'GASOLINE • DIESEL • AIR • SERVICE', { bg: '#7b2f25', fg: '#fff2da', accent: '#f0be5e', fontSize: 58, subSize: 25 });
    // Front fascia faces -Z (toward the highway).
    addMesh(g, new THREE.PlaneGeometry(8.6, 0.66), sign, 0, 5.28, -5.03, { ry: Math.PI, castShadow: false });
    for (const sx of [-4.8, 4.8]) this._box(g, 3.0, 0.38, 0.04, M.red, sx, 5.28, -5.03, { ry: Math.PI });
    // Pillars.
    for (const sx of [-5.5, 5.5]) for (const sz of [-3.2, 2.7]) {
      this._box(g, 0.42, 4.9, 0.42, M.steelGalv, sx, 2.55, sz);
      this._rbox(g, 0.82, 0.34, 0.82, 0.04, M.concreteDark, sx, 0.25, sz, {});
      this.collisionWorld.addBox(x + sx, z + sz, 0.32, 0.32, 0, 'fuel canopy pillar', { damage: 0.7 });
    }
    // Ceiling light strips.
    for (const sx of [-3.0, 3.0]) this._rbox(g, 4.6, 0.06, 0.3, 0.025, M.lampCool, sx, 4.99, -0.3, { castShadow: false });
    // Pumps on two islands.
    for (const sx of [-2.4, 2.4]) {
      this._rbox(g, 1.05, 0.18, 4.2, 0.06, M.concreteWarm, sx, 0.15, -0.2, {});
      this._box(g, 1.15, 0.035, 4.3, M.yellow, sx, 0.25, -0.2);
      this._rbox(g, 0.82, 1.72, 0.56, 0.08, M.white, sx, 1.16, -0.6, {});
      this._rbox(g, 0.8, 0.46, 0.56, 0.06, M.red, sx, 2.15, -0.6, {});
      this._box(g, 0.62, 0.4, 0.035, M.windowDark, sx, 1.52, -0.31);
      this._box(g, 0.44, 0.13, 0.025, M.lampCool, sx, 1.56, -0.285, { castShadow: false });
      for (let k = 0; k < 3; k++) this._box(g, 0.13, 0.09, 0.035, k === 0 ? M.yellow : M.steelDark, sx - 0.19 + k * 0.19, 1.25, -0.31);
      // Hoses and nozzles on both sides.
      for (const side of [-1, 1]) {
        this._tube(g, [sx + side * 0.41, 1.8, -0.6], [sx + side * 0.58, 1.34, -0.6], 0.032, RUBBER, 6);
        this._tube(g, [sx + side * 0.58, 1.34, -0.6], [sx + side * 0.58, 1.02, -0.6], 0.032, RUBBER, 6);
        this._box(g, 0.12, 0.28, 0.1, M.steelDark, sx + side * 0.58, 0.92, -0.6, { rz: side * 0.2 });
      }
      this.collisionWorld.addBox(x + sx, z - 0.6, 0.45, 2.15, 0, 'fuel pump island', { damage: 0.7 });
    }
    // Shop / kiosk building behind the canopy.
    const shopZ = 7.9, sw = 10.2, sd = 4.8, sh = 4.1;
    this._box(g, sw + 0.3, 0.8, sd + 0.3, M.concreteDark, 0, 0.25, shopZ);
    this._box(g, sw, sh, sd, M.stucco, 0, sh / 2 + 0.35, shopZ);
    g.add(makeGableRoof({ w: sd, d: sw, rise: 1.65, y: sh + 0.35, roofMat: M.roofRed, wallMat: M.stucco, rotY: Math.PI / 2, overhang: 0.45 }));
    // Storefront faces -Z.
    const faceZ = shopZ - sd / 2 - 0.02;
    this._addWindow(g, -2.4, 2.25, faceZ, 2.9, 1.65, 'z-', true, M.woodDark);
    this._addWindow(g, 0.65, 2.25, faceZ, 2.2, 1.65, 'z-', true, M.woodDark);
    this._addDoor(g, 3.45, 1.6, faceZ, 1.08, 2.2, 'z-', M.wallBlue);
    this._sign(g, 'FUEL MART', 'COFFEE • ICE • MAPS', 3.3, 0.95, -1.1, 3.85, faceZ - 0.08, Math.PI, { bg: '#2d3b33', accent: '#e4b25c', fontSize: 46, subSize: 22 });
    // Roof vent + AC.
    this._box(g, 1.1, 0.55, 0.9, M.steelGalv, -3.0, sh + 1.35, shopZ);
    this._box(g, 0.85, 0.45, 0.7, M.steelDark, 3.2, sh + 0.9, shopZ);
    this.collisionWorld.addBox(x, z + shopZ, sw / 2 + 0.15, sd / 2 + 0.15, 0, 'fuel shop', { damage: 1.0 });
    // Ice box + vending machine outside.
    this._rbox(g, 1.2, 0.95, 0.7, 0.06, M.white, -4.45, 0.72, shopZ - sd / 2 - 0.45, {});
    this._box(g, 1.25, 0.55, 0.75, M.blue, -4.45, 1.28, shopZ - sd / 2 - 0.45);
    this._rbox(g, 1.05, 1.95, 0.7, 0.05, M.wallBlue, 4.45, 1.2, shopZ - sd / 2 - 0.42, {});
    this._box(g, 0.76, 1.15, 0.03, M.lampCool, 4.45, 1.45, shopZ - sd / 2 - 0.78, { castShadow: false });
    // Price pylon at the apron corner.
    this._tube(g, [-6.4, 0.2, -4.3], [-6.4, 4.2, -4.3], 0.12, M.steelDark, 8);
    this._rbox(g, 0.3, 0.3, 0.9, 0.04, M.lampCool, -6.4, 4.35, -4.05, { ry: Math.PI / 2 });
    const price = createSignMaterial('FUEL', 'DIESEL $1.85/L', { bg: '#263730', fg: '#fff3da', accent: '#f0b44c', fontSize: 56, subSize: 32 });
    addMesh(g, new THREE.PlaneGeometry(2.2, 1.15), price, -6.4, 3.6, -4.2, { ry: Math.PI, castShadow: false });
    this._rbox(g, 2.4, 1.35, 0.12, 0.03, M.steelDark, -6.4, 3.6, -4.14, { ry: Math.PI });
    // Props: air stand, bins, tyre display.
    this._tube(g, [5.9, 0.2, -3.3], [5.9, 1.75, -3.3], 0.07, M.steelGalv, 8);
    this._rbox(g, 0.42, 0.6, 0.3, 0.05, M.blue, 5.9, 1.65, -3.3, {});
    this._tube(g, [5.9, 1.6, -3.34], [5.55, 1.25, -3.42], 0.024, RUBBER, 5);
    for (const [bx, bz] of [[5.3, 6.0], [5.95, 6.25]]) this._cyl(g, 0.38, 0.34, 0.95, 12, M.wallGreen, bx, 0.5, bz, {});
    const lp = new THREE.PointLight(0xfff2d8, 0, 26, 1.8);
    lp.position.set(x, gy + 4.55, z - 0.3); this.group.add(lp);
    this.lights.push({ light: lp, base: 230, always: false, flicker: 0 });
    mergeGroupByMaterial(g);
  }

  _fuelDepot(cfg) {
    const M = this.M;
    const { id, name, x, z, color = 0xb8b3a2, accent = M.red, yaw = 0 } = cfg;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    this._rbox(g, 9.2, 0.16, 7.4, 0.04, M.concrete, 0, 0.02, 0, {});
    const tankMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.55 });
    // Horizontal storage tank on saddles.
    addMesh(g, new THREE.CylinderGeometry(1.05, 1.05, 5.0, 20), tankMat, -1.0, 1.72, -1.9, { rz: Math.PI / 2 });
    for (const sx of [-2.6, 0.6]) {
      addMesh(g, new THREE.CylinderGeometry(1.08, 1.08, 0.16, 20), accent, sx - 1.0, 1.72, -1.9, { rz: Math.PI / 2 });
      this._rbox(g, 0.55, 0.95, 1.9, 0.04, M.concreteDark, sx, 0.48, -1.9, {});
    }
    this._cyl(g, 0.4, 0.4, 0.2, 12, M.steelGalv, -1.0, 2.86, -1.9, {});
    this._tube(g, [-0.9, 2.9, -1.9], [-0.2, 2.35, -1.2], 0.09, M.steelGalv, 7);
    this._tube(g, [-0.2, 2.35, -1.2], [-0.2, 1.3, -0.8], 0.07, M.steelGalv, 7);
    // Pump.
    this._rbox(g, 0.86, 1.65, 0.6, 0.07, M.white, 1.7, 1.02, 0.8, {});
    this._rbox(g, 0.86, 0.42, 0.6, 0.06, accent, 1.7, 1.98, 0.8, {});
    this._box(g, 0.62, 0.38, 0.035, M.windowDark, 1.7, 1.4, 1.11);
    this._box(g, 0.4, 0.11, 0.03, M.lampCool, 1.7, 1.44, 1.135, { castShadow: false });
    this._tube(g, [2.14, 1.62, 0.8], [2.35, 1.2, 0.8], 0.03, RUBBER, 6);
    this._tube(g, [2.35, 1.2, 0.8], [2.35, 0.86, 0.8], 0.03, RUBBER, 6);
    this._rbox(g, 1.3, 0.16, 3.2, 0.04, M.concreteDark, 1.7, 0.12, 0.8, {});
    // Sign post.
    this._tube(g, [-4.1, 0.1, 1.6], [-4.1, 3.3, 1.6], 0.11, M.steelDark, 7);
    this._rbox(g, 3.3, 1.0, 0.12, 0.03, M.steelDark, -4.1, 3.1, 1.6, { ry: 0.0 });
    const sm = createSignMaterial(name, 'DIESEL • PETROL', { bg: '#2a2f2c', fg: '#f4ead5', accent: '#e7a83f', fontSize: name.length > 16 ? 36 : 44, subSize: 24 });
    addMesh(g, new THREE.PlaneGeometry(3.1, 0.84), sm, -4.1, 3.1, 1.67, { castShadow: false });
    // Jerry cans + crate.
    for (const [jx, col] of [[-3.0, M.red], [-2.6, M.wallOlive]]) this._rbox(g, 0.28, 0.46, 0.44, 0.04, col, jx, 0.35, 1.7, {});
    this._rbox(g, 0.7, 0.55, 0.6, 0.04, M.woodPale, 3.5, 0.35, 1.8, {});
    this.collisionWorld.addBox(x + (yaw ? 0 : 0), z, 1, 1, yaw, 'fuel depot'); // placeholder removed below
    this.collisionWorld.boxes.pop();
    const b1 = this._worldLocal(x, z, yaw, -1.0, -1.9);
    this.collisionWorld.addBox(b1.x, b1.z, 2.9, 1.25, yaw, 'fuel tank', { damage: 1.0 });
    const b2 = this._worldLocal(x, z, yaw, 1.7, 0.8);
    this.collisionWorld.addBox(b2.x, b2.z, 0.75, 1.65, yaw, 'fuel pump', { damage: 0.6 });
    mergeGroupByMaterial(g);
    if (cfg.light) {
      const w = this._worldLocal(x, z, yaw, 1.2, 0.6);
      const l = new THREE.PointLight(0xffe1b0, 0, 20, 1.8);
      l.position.set(w.x, gy + 3.2, w.z); this.group.add(l);
      this.lights.push({ light: l, base: 130, always: false, flicker: 0 });
    }
  }

  /* ============================ INDUSTRIAL ZONE ============================ */
  _buildIndustrial() {
    const M = this.M;
    this._garage(GARAGES[1], true);
    this._fuelDepot({ id: 'rustworksFuel', name: 'RUSTWORKS FUEL', x: -753, z: -433, color: 0x86664c, accent: M.rust, yaw: 0.18, light: false });
    this._factoryHall(-838, -505, 0.04);
    this._smokestack(-846, -566);
    for (const [sx, sz, rr, mat] of [[-886, -455, 5.0, M.steelGalv], [-878, -473, 4.4, M.rust]]) {
      const sy = this.terrain.heightAt(sx, sz);
      const sg = new THREE.Group(); sg.position.set(sx, sy, sz); this.group.add(sg);
      this._cyl(sg, rr, rr * 1.04, 15, 20, mat, 0, 7.5, 0);
      for (let k = 0; k < 5; k++) this._cyl(sg, rr + 0.08, rr + 0.1, 0.2, 20, M.rustDark, 0, 1.5 + k * 3.0, 0);
      const dome = this._sph(sg, rr, mat, 0, 15, 0, { ws: 18, hs: 8 }); dome.scale.y = 0.48;
      this._box(sg, 0.12, 16.2, 0.4, M.steelDark, rr + 0.15, 7.8, 0.2);
      for (let k = 0; k < 13; k++) this._box(sg, 0.15, 0.065, 0.6, M.steelDark, rr + 0.15, 0.7 + k * 1.2, 0.2);
      this._cyl(sg, 0.35, 0.35, 1.0, 10, M.steelDark, 0, 17.7, 0);
      this.collisionWorld.addCircle(sx, sz, rr + 0.3, 'silo', { damage: 1.0 });
      mergeGroupByMaterial(sg);
    }
    {
      const x = -800, z = -542, yaw = 0.05, w = 22, d = 12, h = 7.2;
      const gy = this.terrain.heightAt(x, z);
      const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
      this._box(g, w + 0.3, 1.0, d + 0.3, M.concreteDark, 0, -0.05, 0);
      this._box(g, w, h, d, M.rustDark, 0, h / 2 + 0.3, 0);
      for (let k = 0; k < 11; k++) for (const sz of [-1, 1]) this._box(g, 0.16, h - 0.6, 0.1, M.rust, -w / 2 + 1.1 + k * 2.0, h / 2 + 0.3, sz * (d / 2 + 0.04));
      g.add(makeGableRoof({ w: d, d: w, rise: 2.35, y: h + 0.3, roofMat: M.roofRust, wallMat: M.rustDark, rotY: Math.PI / 2, overhang: 0.5 }));
      this._box(g, 6.0, 5.2, 0.16, M.steelDark, 0, 2.9, d / 2 + 0.06);
      for (let k = 0; k < 7; k++) this._box(g, 5.6, 0.13, 0.08, M.steel, 0, 0.9 + k * 0.65, d / 2 + 0.16);
      for (const sx of [-7.2, 7.2]) this._addWindow(g, sx, 4.4, d / 2 + 0.05, 2.2, 1.3, 'z+', false, M.steelDark);
      this._sign(g, 'RUSTWORKS STORAGE', 'FOUNDRY • FREIGHT • SUPPLY', 7.6, 1.2, 0, 6.4, d / 2 + 0.14, 0, { bg: '#3a2c23', accent: '#d7923e', fontSize: 46, subSize: 24, noBack: true });
      this._rbox(g, 8.0, 1.4, 0.1, 0.03, M.rustDark, 0, 6.4, d / 2 + 0.08, {});
      this.collisionWorld.addBox(x, z, w / 2 + 0.2, d / 2 + 0.2, yaw, 'warehouse', { damage: 1.0 });
      mergeGroupByMaterial(g);
    }
    {
      const g = new THREE.Group(); this.group.add(g);
      const p0 = new THREE.Vector3(-806, this.terrain.heightAt(-806, -474) + 0.8, -474);
      const p1 = new THREE.Vector3(-829, this.terrain.heightAt(-829, -498) + 8.6, -498);
      for (const off of [-0.62, 0.62]) {
        this._tube(g, [p0.x, p0.y, p0.z + off], [p1.x, p1.y, p1.z + off], 0.11, M.rust, 7);
        this._tube(g, [p0.x, p0.y + 1.0, p0.z + off], [p1.x, p1.y + 1.0, p1.z + off], 0.09, M.rust, 7);
      }
      const dir = new THREE.Vector3().subVectors(p1, p0); const len = dir.length();
      const belt = this._rbox(g, 1.1, 0.1, len, 0.03, DARK_PLASTIC, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2 + 0.4, (p0.z + p1.z) / 2, {});
      belt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const cx = lerp(p0.x, p1.x, t), cz = lerp(p0.z, p1.z, t), baseY = this.terrain.heightAt(cx, cz), topY = lerp(p0.y, p1.y, t);
        for (const off of [-0.62, 0.62]) this._tube(g, [cx, baseY - 0.2, cz + off], [cx, topY, cz + off], 0.075, M.rust, 6);
        this._tube(g, [cx, baseY + 0.5, cz - 0.62], [cx, topY - 1.2, cz + 0.62], 0.045, M.steel, 5);
      }
      mergeGroupByMaterial(g);
    }
    const containers = [
      [-730, -486, 0.22, M.wallRed], [-720, -498, -0.3, M.wallBlue], [-772, -404, 0.1, M.wallOlive], [-790, -409, -0.18, M.rust],
      [-760, -512, 0.55, M.wallBlue], [-775, -470, -0.05, M.wallRed], [-760, -526, 0.55, M.wallOlive],
    ];
    containers.forEach(([cx, cz, yaw, mat], i) => this._container(cx, cz, yaw, mat, i === 6 ? 1 : 0));
    this._barrelCluster(-742, -470, 6);
    this._barrelCluster(-782, -438, 4);
    this._barrelCluster(-705, -462, 5, true);
    this._scrapPile(-792, -490, 2.2);
    this._scrapPile(-752, -452, 1.4);
    this._scrapPile(-820, -430, 1.8);
    for (const [px, pz, pw, pd, ry] of [[-750, -470, 15, 10, 0.1], [-800, -462, 12, 14, -0.06], [-726, -432, 12, 9, 0.04]]) {
      const gy = this.terrain.heightAt(px, pz);
      this._rbox(this.group, pw, 0.16, pd, 0.04, M.concreteDark, px, gy + 0.02, pz, { ry });
    }
    for (const [lx, lz, baseI, col] of [[-716, -422, 170, 0xffc98d], [-798, -476, 190, 0xffd2a0]]) {
      const gy = this.terrain.heightAt(lx, lz);
      const g = new THREE.Group(); g.position.set(lx, gy, lz); this.group.add(g);
      this._tube(g, [0, 0.2, 0], [0, 6.2, 0], 0.11, M.steelDark, 7);
      this._tube(g, [0, 6.1, 0], [0.7, 5.7, 0.6], 0.07, M.steelDark, 6);
      this._rbox(g, 0.5, 0.22, 0.7, 0.06, M.steelDark, 0.75, 5.65, 0.65, { ry: 0.7 });
      this._rbox(g, 0.36, 0.06, 0.5, 0.03, M.lampCool, 0.75, 5.52, 0.65, { ry: 0.7, castShadow: false });
      mergeGroupByMaterial(g);
      this.collisionWorld.addCircle(lx, lz, 0.28, 'yard light', { damage: 0.4 });
      const l = new THREE.PointLight(col, 0, 28, 1.8);
      l.position.set(lx + 0.6, gy + 5.3, lz + 0.5); this.group.add(l);
      this.lights.push({ light: l, base: baseI, always: false, flicker: 0 });
    }
  }

  _container(x, z, yaw, mat, level = 0) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z) + level * 2.72;
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    const w = 6.05, h = 2.6, d = 2.5;
    this._box(g, w, h, d, mat, 0, 1.3, 0);
    for (let k = 0; k < 12; k++) for (const sz of [-1, 1]) this._box(g, 0.12, h - 0.22, 0.08, mat, -w / 2 + 0.35 + k * 0.5, 1.3, sz * (d / 2 + 0.035));
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) this._box(g, 0.08, h - 0.25, 0.12, mat, sx * (w / 2 + 0.035), 1.3, -d / 2 + 0.4 + k * 0.56);
    for (const sy of [0.05, 2.55]) {
      this._box(g, w + 0.1, 0.15, 0.16, M.steelDark, 0, sy, d / 2);
      this._box(g, w + 0.1, 0.15, 0.16, M.steelDark, 0, sy, -d / 2);
    }
    this._box(g, 0.1, h - 0.3, 0.08, M.steelGalv, w / 2 + 0.06, 1.3, 0);
    for (const sz of [-0.75, -0.35, 0.35, 0.75]) this._tube(g, [w / 2 + 0.08, 0.32, sz], [w / 2 + 0.08, 2.28, sz], 0.028, CHROME_MAT, 5);
    this._box(g, 0.06, 0.16, 0.42, M.steelDark, w / 2 + 0.11, 1.26, 0.55);
    this.collisionWorld.addBox(x, z, w / 2 + 0.1, d / 2 + 0.1, yaw, 'shipping container', { damage: 1.3 });
    mergeGroupByMaterial(g);
  }

  _barrelCluster(x, z, count = 5, industrialLook = false) {
    const M = this.M;
    const cols = industrialLook ? [M.blue, M.rust, M.yellow, M.steelDark, M.blue, M.red] : [M.red, M.blue, M.rust, M.wallOlive, M.steelDark];
    const g = new THREE.Group(); const y0 = this.terrain.heightAt(x, z); g.position.set(x, y0, z); this.group.add(g);
    for (let i = 0; i < count; i++) {
      const a = i * 2.1, r = 0.3 + (i % 3) * 0.42;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r, mat = cols[i % cols.length];
      if (i === 2) continue;
      this._cyl(g, 0.3, 0.3, 0.92, 12, mat, bx, 0.46, bz, { ry: a });
      this._cyl(g, 0.33, 0.33, 0.055, 12, M.steelDark, bx, 0.58, bz, {});
      this._cyl(g, 0.33, 0.33, 0.055, 12, M.steelDark, bx, 0.18, bz, {});
      this._cyl(g, 0.31, 0.31, 0.03, 12, M.steelDark, bx, 0.93, bz, {});
    }
    this.collisionWorld.addCircle(x, z, 1.05, 'barrels', { damage: 0.8 });
    mergeGroupByMaterial(g);
  }

  _scrapPile(x, z, r = 1.8) {
    const M = this.M;
    const y0 = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y0, z); this.group.add(g);
    const rng = mulberry32(Math.floor(Math.abs(x * 7 + z * 13)) & 0x7fffffff);
    for (let i = 0; i < 11; i++) {
      const a = rng() * Math.PI * 2, rr = rng() * r * 0.7;
      const w = 0.7 + rng() * 1.4, h = 0.12 + rng() * 0.35, d = 0.3 + rng() * 0.8;
      this._box(g, w, h, d, i % 3 === 0 ? M.rust : (i % 3 === 1 ? M.rustDark : M.steelDark), Math.cos(a) * rr, 0.12 + rng() * r * 0.7, Math.sin(a) * rr, { rx: rng() * 0.8, ry: rng() * 3, rz: rng() * 0.8 });
    }
    for (let i = 0; i < 4; i++) this._tube(g, [(rng() - 0.5) * r, 0.05, (rng() - 0.5) * r], [(rng() - 0.5) * r, 0.7 + rng() * 0.9, (rng() - 0.5) * r], 0.05, M.rust, 6);
    this.collisionWorld.addCircle(x, z, r * 0.75, 'scrap pile', { damage: 0.7 });
    mergeGroupByMaterial(g);
  }

  _factoryHall(x, z, yaw = 0) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    const w = 26, d = 14, colH = 6.5, rise = 2.6;
    this._rbox(g, w + 1.6, 0.22, d + 1.6, 0.04, M.concreteDark, 0, 0.02, 0, {});
    for (const side of [-1, 1]) {
      this._box(g, 0.55, colH, 6.6, M.brick, side * (w / 2), colH / 2, -d / 2 + 3.3);
      this._box(g, 0.55, colH * 0.58, 5.8, M.brick, side * (w / 2), colH * 0.29, 3.7);
      for (let k = 0; k < 4; k++) if ((k + (side > 0 ? 1 : 0)) % 2 === 0) this._box(g, 0.6, 1.1 + (k % 2) * 0.5, 1.45, M.brick, side * (w / 2), colH + 0.4, -d / 2 + 0.9 + k * 1.65);
    }
    this._box(g, w, colH + 0.9, 0.65, M.brick, 0, (colH + 0.9) / 2, -d / 2);
    for (let k = 0; k < 6; k++) {
      const wx = -w / 2 + 2.6 + k * 4.15;
      this._box(g, 2.5, 3.1, 0.12, M.windowDark, wx, 3.8, -d / 2 + 0.36);
      this._box(g, 2.62, 0.12, 0.16, M.steelDark, wx, 5.4, -d / 2 + 0.4);
      this._box(g, 2.62, 0.12, 0.16, M.steelDark, wx, 2.2, -d / 2 + 0.4);
      this._box(g, 0.1, 3.2, 0.16, M.steelDark, wx, 3.8, -d / 2 + 0.4);
    }
    for (const side of [-1, 1]) for (const cz of [-6, -2, 2, 6]) {
      this._box(g, 0.48, colH, 0.48, M.rustDark, side * (w / 2 - 0.25), colH / 2 + 0.1, cz);
      this._rbox(g, 0.78, 0.38, 0.78, 0.04, M.concreteDark, side * (w / 2 - 0.25), 0.2, cz, {});
      const wp = this._worldLocal(x, z, yaw, side * (w / 2 - 0.25), cz);
      this.collisionWorld.addCircle(wp.x, wp.z, 0.42, 'factory column', { damage: 0.9 });
    }
    for (const cz of [-6, -2, 2, 6]) {
      this._tube(g, [-(w / 2 - 0.25), colH, cz], [w / 2 - 0.25, colH, cz], 0.13, M.rustDark, 8);
      for (const side of [-1, 1]) {
        this._tube(g, [side * (w / 2 - 0.25), colH, cz], [0, colH + rise, cz], 0.13, M.rustDark, 8);
        this._tube(g, [side * (w / 2 - 0.25), colH + 1.1, cz], [side * (w / 4), colH + rise * 0.5, cz], 0.07, M.rust, 6);
      }
      this._tube(g, [0, colH, cz], [0, colH + rise, cz], 0.09, M.rust, 6);
    }
    for (const side of [-1, 1]) {
      const ang = Math.atan2(rise, w / 2);
      for (const [cz, len] of [[-4.4, 3.3], [4.2, 2.7]]) {
        this._box(g, Math.hypot(w / 2, rise) + 0.4, 0.12, len, M.roofRust, side * (w / 4 - 0.1), colH + rise / 2 + 0.1, cz, { rz: -side * ang });
      }
    }
    this._sign(g, 'RUSTWORKS FOUNDRY', 'EST. 1911 • SHIFT ENDED 1987', 10.5, 1.7, 0, colH + 0.8, d / 2 - 0.4, 0, { bg: '#33261f', fg: '#e7d3b0', accent: '#d68637', fontSize: 54, subSize: 26 });
    this._tube(g, [-5, colH + 1.55, d / 2 - 0.45], [-5, colH + 2.4, d / 2 - 1.4], 0.05, M.rustDark, 6);
    this._tube(g, [5, colH + 1.55, d / 2 - 0.45], [5, colH + 2.4, d / 2 - 1.4], 0.05, M.rustDark, 6);
    this._rbox(g, 4.8, 2.3, 2.4, 0.12, M.rustDark, -5.5, 1.25, -4.4, {});
    this._rbox(g, 1.4, 2.9, 1.6, 0.12, M.steelDark, -5.5, 2.4, -4.6, {});
    this._cyl(g, 0.85, 0.95, 3.0, 14, M.rust, 1.2, 1.6, -4.3, { rx: Math.PI / 2 });
    this._rbox(g, 3.4, 1.5, 1.9, 0.1, M.steelDark, 6.0, 0.9, -4.3, {});
    for (const [bx, bz, bs] of [[-2.2, -2.8, 1.2], [-0.9, -3.4, 0.9], [3.4, -2.0, 1.1], [8.6, -1.2, 1.3], [-9.4, 2.4, 1.0]]) {
      this._rbox(g, bs, bs, bs, 0.06, M.woodDark, bx, bs / 2 + 0.12, bz, { ry: bx * 0.7 });
    }
    this._box(g, 6.5, 0.25, 0.28, M.rustDark, -8.2, 1.8, 1.0, { rz: 0.55, ry: 0.2 });
    this._box(g, 1.6, 0.7, 1.3, M.brick, 9.5, 0.46, 2.6, { ry: 0.4 });
    const addL = (lx, lz, hx, hz, tag) => { const p = this._worldLocal(x, z, yaw, lx, lz); this.collisionWorld.addBox(p.x, p.z, hx, hz, yaw, tag, { damage: 0.9 }); };
    addL(0, -d / 2, w / 2 + 0.1, 0.45, 'foundry wall');
    addL(-w / 2, -d / 2 + 3.3, 0.35, 3.3, 'foundry wall');
    addL(w / 2, -d / 2 + 3.3, 0.35, 3.3, 'foundry wall');
    addL(-w / 2, 3.7, 0.35, 2.9, 'foundry wall');
    addL(w / 2, 3.7, 0.35, 2.9, 'foundry wall');
    addL(-5.5, -4.4, 2.6, 1.4, 'machinery');
    addL(1.2, -4.3, 1.8, 1.2, 'machinery');
    addL(6.0, -4.3, 1.8, 1.1, 'machinery');
    addL(9.5, 2.3, 1.2, 1.0, 'rubble');
    addL(8.6, -1.2, 0.75, 0.75, 'crates');
    mergeGroupByMaterial(g);
    const wp = this._worldLocal(x, z, yaw, 1.0, 0.5);
    const l = new THREE.PointLight(0xffb168, 0, 32, 1.8);
    l.position.set(wp.x, gy + 4.4, wp.z); this.group.add(l);
    this.lights.push({ light: l, base: 150, always: false, flicker: 0.15 });
  }

  _smokestack(x, z) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); this.group.add(g);
    this._rbox(g, 6.2, 1.3, 6.2, 0.08, M.concreteDark, 0, 0.55, 0, {});
    this._cyl(g, 1.7, 2.35, 32, 20, M.brick, 0, 17.0, 0);
    for (let k = 0; k < 7; k++) {
      const rr = lerp(2.36, 1.72, (k * 4.6) / 32);
      this._cyl(g, rr + 0.08, rr + 0.1, 0.36, 20, k % 2 ? M.concreteWarm : M.rustDark, 0, 2.4 + k * 4.6, 0);
    }
    this._cyl(g, 1.95, 1.75, 0.65, 20, M.rustDark, 0, 33.3, 0);
    this._cyl(g, 1.42, 1.42, 0.2, 20, DARK_PLASTIC, 0, 33.62, 0);
    this._tube(g, [2.4, 0.8, 0.4], [1.85, 32.7, 0.4], 0.045, M.steelDark, 6);
    this._tube(g, [2.75, 0.8, -0.25], [2.12, 32.7, -0.25], 0.045, M.steelDark, 6);
    for (let k = 0; k < 24; k++) {
      const t = k / 24, lx = lerp(2.58, 1.98, t), ly = lerp(1.2, 32.4, t);
      this._tube(g, [lx, ly, -0.25], [lx - 0.06, ly, 0.4], 0.028, M.steelDark, 5);
    }
    this._tube(g, [0, 33.6, 0], [0, 35.5, 0], 0.035, M.steelDark, 5);
    this.collisionWorld.addBox(x, z, 2.5, 2.5, 0, 'smokestack base', { damage: 1.5 });
    mergeGroupByMaterial(g);
  }

  /* ============================ RED MESA OUTPOST ============================ */
  _buildRedMesa() {
    const M = this.M;
    this._adobeBuilding(620, 437, 0.1, 10.5, 4.2, 7.2, M.stuccoWarm, 'RED MESA TRADING POST', 'PROVISIONS • PARTS • COLD DRINKS');
    this._adobeBuilding(691, 432, -0.25, 7.0, 3.4, 5.4, M.wallOchre, '', '');
    this._fuelDepot({ id: 'redmesaFuel', name: 'RED MESA FUEL', x: 673, z: 443, color: 0xc6b083, accent: M.orange, yaw: -0.2, light: true });
    {
      const x = 706, z = 458, gy = this.terrain.heightAt(x, z);
      const g = new THREE.Group(); g.position.set(x, gy, z); this.group.add(g);
      for (const sx of [-1.7, 1.7]) for (const sz of [-1.7, 1.7]) {
        this._tube(g, [sx * 1.15, 0.1, sz * 1.15], [sx * 0.75, 8.5, sz * 0.75], 0.13, M.woodDark, 7);
        this.collisionWorld.addCircle(x + sx * 1.1, z + sz * 1.1, 0.3, 'water tower leg', { damage: 0.7 });
      }
      for (const yy of [2.7, 5.5, 8.1]) {
        const sc = lerp(1.1, 0.78, yy / 8.5);
        for (const side of [-1, 1]) {
          this._tube(g, [side * 1.7 * sc, yy, -1.7 * sc], [side * 1.7 * sc, yy, 1.7 * sc], 0.065, M.woodDark, 6);
          this._tube(g, [-1.7 * sc, yy, side * 1.7 * sc], [1.7 * sc, yy, side * 1.7 * sc], 0.065, M.woodDark, 6);
        }
      }
      for (const side of [-1, 1]) {
        this._tube(g, [side * 1.9, 0.5, -1.9], [side * 1.5, 5.4, -1.5], 0.045, M.woodDark, 5);
        this._tube(g, [side * 1.9, 5.4, -1.5], [side * 1.5, 0.5, -1.9], 0.045, M.woodDark, 5);
      }
      this._box(g, 4.2, 0.24, 4.2, M.woodDark, 0, 8.5, 0);
      this._cyl(g, 2.1, 2.1, 3.1, 18, M.wood, 0, 10.15, 0);
      for (const yy of [9.2, 10.2, 11.1]) this._cyl(g, 2.15, 2.15, 0.15, 18, M.steelDark, 0, yy, 0);
      addMesh(g, new THREE.ConeGeometry(2.45, 1.25, 18), M.roofRust, 0, 12.3, 0, {});
      this._tube(g, [2.18, 8.7, 0.2], [2.18, 11.4, 0.2], 0.05, M.steelDark, 6);
      this._tube(g, [2.0, 7.2, 0.1], [2.0, 8.7, 0.1], 0.04, M.steelDark, 6);
      mergeGroupByMaterial(g);
    }
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xa59068, roughness: 0.96 });
    for (const [sx, sz, yaw] of [[629, 444, 0.2], [633, 447, 0.2], [614, 445, -0.3]]) {
      const gy = this.terrain.heightAt(sx, sz);
      const g = new THREE.Group(); g.position.set(sx, gy, sz); g.rotation.y = yaw; this.group.add(g);
      for (let row = 0; row < 2; row++) for (let k = 0; k < 4 - row; k++) {
        this._rbox(g, 0.78, 0.3, 0.46, 0.12, sandMat, (k - (3 - row) / 2) * 0.82, 0.17 + row * 0.27, (row % 2) * 0.08, { ry: (k % 2) * 0.08 });
      }
      this.collisionWorld.addBox(sx, sz, 1.6, 0.32, yaw, 'sandbags', { damage: 0.3 });
      mergeGroupByMaterial(g);
    }
    for (const [cx, cz, s] of [[627, 428, 0.8], [628.2, 429.2, 0.65], [631, 427.6, 1.0], [684, 421, 0.9]]) {
      const cy = this.terrain.heightAt(cx, cz);
      this._rbox(this.group, s, s, s, 0.05, M.woodPale, cx, cy + s / 2 + 0.05, cz, { ry: cx * 0.4 });
    }
    this._camp(this.hubById.redmesa, 23, 25, 0.55, { tentColor: 0xb58a3f, campfire: true, workshop: true }, 'Red Mesa Camp');
    this._signpost(716, 463, 2.5, 'RED MESA', 'OUTPOST • FUEL • LODGING', 3.2, 1.45, {});
    const gy = this.terrain.heightAt(648, 436);
    const l = new THREE.PointLight(0xffd0a0, 0, 24, 1.8);
    l.position.set(640, gy + 4.2, 440); this.group.add(l);
    this.lights.push({ light: l, base: 120, always: false, flicker: 0 });
  }

  _adobeBuilding(x, z, yaw, w, h, d, wall, title, subtitle) {
    const M = this.M;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    this._rbox(g, w + 0.3, 0.7, d + 0.3, 0.08, M.concreteWarm, 0, 0.2, 0, {});
    this._rbox(g, w, h, d, 0.14, wall, 0, h / 2 + 0.35, 0, { bevel: 0.06 });
    this._rbox(g, w + 0.35, 0.28, d + 0.35, 0.08, M.concreteWarm, 0, h + 0.42, 0, {});
    this._rbox(g, w + 0.4, 0.42, 0.35, 0.08, wall, 0, h + 0.68, d / 2 + 0.04, {});
    this._rbox(g, w + 0.4, 0.42, 0.35, 0.08, wall, 0, h + 0.68, -d / 2 - 0.04, {});
    for (const sx of [-1, 1]) this._rbox(g, 0.35, 0.42, d + 0.2, 0.08, wall, sx * (w / 2 + 0.02), h + 0.68, 0, {});
    for (let k = 0; k < 6; k++) {
      const bx = -w / 2 + 0.8 + k * (w - 1.6) / 5;
      this._tube(g, [bx, h - 0.05, d / 2 + 0.05], [bx, h - 0.05, d / 2 + 0.55], 0.11, M.woodDark, 7);
      this._tube(g, [bx, h - 0.05, -d / 2 - 0.05], [bx, h - 0.05, -d / 2 - 0.45], 0.11, M.woodDark, 7);
    }
    this._addDoor(g, w * 0.12, 1.55, d / 2 + 0.04, 1.1, 2.25, 'z+', M.woodDark);
    this._addWindow(g, -w * 0.24, 2.2, d / 2 + 0.05, 1.35, 1.2, 'z+', true, M.woodDark);
    this._addWindow(g, w / 2 + 0.05, 2.2, 0, 1.4, 1.2, 'x+', false, M.woodDark);
    this._box(g, w * 0.7, 0.12, 2.2, M.roofRust, 0, 3.25, d / 2 + 1.05, { rx: 0.13 });
    for (const sx of [-w * 0.33, w * 0.33]) {
      this._tube(g, [sx, 0.2, d / 2 + 2.0], [sx, 3.0, d / 2 + 2.0], 0.085, M.woodDark, 7);
      const p = this._worldLocal(x, z, yaw, sx, d / 2 + 2.0);
      this.collisionWorld.addCircle(p.x, p.z, 0.25, 'porch post', { damage: 0.3 });
    }
    this._rbox(g, w * 0.66, 0.18, 2.0, 0.05, M.concreteWarm, 0, 0.16, d / 2 + 0.95, {});
    if (title) this._sign(g, title, subtitle, w * 0.72, 1.05, 0, h + 0.05, d / 2 + 0.16, 0, { bg: '#3b2c21', fg: '#f4e4c6', accent: '#e8a84a', fontSize: 46, subSize: 23 });
    this._cyl(g, 0.34, 0.34, 0.9, 12, M.rust, -w * 0.38, 0.82, d / 2 + 1.6, {});
    this._rbox(g, 0.9, 0.65, 0.7, 0.06, M.woodPale, w * 0.34, 0.65, d / 2 + 1.35, { ry: 0.2 });
    this.collisionWorld.addBox(x, z, w / 2 + 0.2, d / 2 + 0.2, yaw, 'adobe building', { damage: 0.9 });
    mergeGroupByMaterial(g);
  }

  /* ============================ CAMPSITES ============================ */
  _buildCamps() {
    const cfg = {
      forestCamp: [-10, -10, 0.4], mirrorCamp: [12, -11, -0.35], mudCamp: [3, -10, 0.2],
      blackwaterCamp: [-9, -9, 0.35], graniteCamp: [14, 12, -0.3],
    };
    for (const hub of HUBS) {
      if (hub.type !== 'camp') continue;
      const [ox, oz, yaw] = cfg[hub.id] || [10, 0, 0];
      this._camp(hub, ox, oz, yaw, CAMP_DECOR[hub.id] || { tentColor: 0x4b6b4e, workshop: true, campfire: true }, hub.name);
    }
  }

  _tent(parent, x, z, yaw, w, h, len, fabricMat) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; parent.add(g);
    const MAT = this.M;
    addMesh(g, makeTentGeo(w, h, len), fabricMat, 0, 0, 0, {});
    // Entrance (front = +Z).
    const doorGeo = (() => {
      const s = new THREE.Shape(); s.moveTo(-w * 0.26, 0); s.lineTo(w * 0.26, 0); s.lineTo(0, h * 0.72); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }); geo.translate(0, 0.02, len / 2 + 0.015); return geo;
    })();
    addMesh(g, doorGeo, MAT.black, 0, 0, 0, { castShadow: false });
    // Folded flaps.
    addMesh(g, new THREE.BoxGeometry(0.08, h * 0.62, 0.05), fabricMat, -w * 0.25, h * 0.34, len / 2 + 0.06, { rz: 0.55 });
    addMesh(g, new THREE.BoxGeometry(0.08, h * 0.62, 0.05), fabricMat, w * 0.25, h * 0.34, len / 2 + 0.06, { rz: -0.55 });
    // Ridge pole.
    this._tube(g, [0, h + 0.06, -len / 2 - 0.25], [0, h + 0.06, len / 2 + 0.28], 0.045, MAT.steelDark, 6);
    for (const sz of [-1, 1]) this._tube(g, [0, 0.02, sz * (len / 2 + 0.25)], [0, h + 0.06, sz * (len / 2 + 0.25)], 0.04, MAT.steelDark, 6);
    // Guy lines + stakes.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this._tube(g, [0, h + 0.05, sz * len * 0.42], [sx * (w / 2 + 0.95), 0.03, sz * (len / 2 + 0.45)], 0.018, MAT.hay, 4);
    }
    // Ground sheet.
    this._box(g, w * 0.86, 0.025, len * 0.92, MAT.concreteDark, 0, 0.02, 0.02);
    return g;
  }

  _camp(hub, ox, oz, yaw, decor, displayName) {
    const M = this.M;
    const x = hub.x + ox, z = hub.z + oz;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    const fabric = new THREE.MeshStandardMaterial({ color: decor.tentColor || 0x4b6b4e, roughness: 0.95, side: THREE.DoubleSide });
    const loc = (lx, lz) => this._worldLocal(x, z, yaw, lx, lz);
    // Tents.
    this._tent(g, -4.1, -1.3, 0.55, 2.7, 2.15, 3.05, fabric);
    this._tent(g, -1.9, 4.15, -0.45, 3.0, 2.35, 3.4, fabric);
    // Small tarp shelter.
    const tarp = new THREE.Group(); tarp.position.set(4.0, 0, -2.3); tarp.rotation.y = 0.2; g.add(tarp);
    this._box(tarp, 3.2, 0.05, 2.5, M.tarp, 0, 2.5, 0, { rx: 0.12, rz: -0.06 });
    for (const sx of [-1.45, 1.45]) for (const sz of [-1.05, 1.05]) this._tube(tarp, [sx, 0.03, sz], [sx, 2.36 - sz * 0.08, sz], 0.04, M.woodDark, 6);
    // Picnic table + cooler.
    const table = new THREE.Group(); table.position.set(3.6, 0, -2.35); table.rotation.y = 0.35; g.add(table);
    this._box(table, 2.0, 0.09, 0.85, M.woodPale, 0, 0.82, 0);
    for (const sz of [-0.68, 0.68]) this._box(table, 2.0, 0.065, 0.3, M.woodPale, 0, 0.48, sz);
    for (const sx of [-0.78, 0.78]) {
      this._box(table, 0.09, 0.85, 0.09, M.woodDark, sx, 0.42, 0.28, { rx: 0.45 });
      this._box(table, 0.09, 0.85, 0.09, M.woodDark, sx, 0.42, -0.28, { rx: -0.45 });
      this._box(table, 0.09, 0.5, 1.5, M.woodDark, sx, 0.24, 0);
    }
    this._rbox(table, 0.68, 0.42, 0.42, 0.05, M.blue, 0.45, 1.08, 0.1, {});
    this._box(table, 0.7, 0.06, 0.44, M.white, 0.45, 1.31, 0.1, {});
    this._box(table, 0.28, 0.24, 0.28, M.red, -0.55, 0.98, -0.05, { ry: 0.3 });
    // Campfire ring, logs and flame.
    this._box(g, 2.4, 0.035, 2.4, M.dirt, 0.2, 0.02, 0.3, {});
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const st = addMesh(g, new THREE.DodecahedronGeometry(0.23 + (k % 3) * 0.03, 0), M.rockProp, 0.2 + Math.cos(a) * 0.72, 0.18, 0.3 + Math.sin(a) * 0.72, { ry: a, rx: k * 0.4 });
      st.scale.y = 0.75;
    }
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.3;
      this._tube(g, [0.2 + Math.cos(a) * 0.48, 0.13, 0.3 + Math.sin(a) * 0.48], [0.2 - Math.cos(a) * 0.36, 0.34, 0.3 - Math.sin(a) * 0.36], 0.095, M.log, 7);
    }
    addMesh(g, new THREE.ConeGeometry(0.28, 0.85, 6), M.fire, 0.2, 0.62, 0.3, { castShadow: false });
    addMesh(g, new THREE.ConeGeometry(0.16, 0.62, 5), new THREE.MeshStandardMaterial({ color: 0xffd061, emissive: 0xffb227, emissiveIntensity: 3.4, roughness: 0.6 }), 0.14, 0.55, 0.36, { castShadow: false });
    // Log seats.
    for (const [lx, lz, a] of [[-1.25, 0.25, 0.18], [1.5, -0.15, -0.2]]) {
      const log = this._cyl(g, 0.2, 0.22, 1.55, 9, M.log, lx, 0.21, lz + 0.3, { rz: Math.PI / 2 + 0.05 });
      log.rotation.y = a;
    }
    // Cooking tripod + pot.
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.4;
      this._tube(g, [0.2 + Math.cos(a) * 0.95, 0.04, 0.3 + Math.sin(a) * 0.95], [0.2, 1.85, 0.3], 0.028, M.steelDark, 5);
    }
    this._cyl(g, 0.2, 0.17, 0.24, 10, M.steelDark, 0.2, 1.18, 0.3, {});
    this._tube(g, [0.2, 1.86, 0.3], [0.2, 1.3, 0.3], 0.015, M.steelDark, 4);
    // Lantern pole.
    const lp = new THREE.Group(); lp.position.set(2.3, 0, 3.3); g.add(lp);
    this._tube(lp, [0, 0.03, 0], [0, 2.85, 0], 0.065, M.woodDark, 6);
    this._box(lp, 0.62, 0.07, 0.07, M.woodDark, 0.25, 2.8, 0);
    this._tube(lp, [0.52, 2.78, 0], [0.52, 2.48, 0], 0.012, M.steelDark, 4);
    this._rbox(lp, 0.22, 0.32, 0.22, 0.04, M.lampWarm, 0.52, 2.3, 0, { castShadow: false });
    this._box(lp, 0.28, 0.06, 0.28, M.steelDark, 0.52, 2.5, 0);
    // Workshop supply chest.
    const chest = new THREE.Group(); chest.position.set(4.2, 0, 1.75); chest.rotation.y = -0.35; g.add(chest);
    this._rbox(chest, 1.22, 0.72, 0.72, 0.06, M.wallOlive, 0, 0.46, 0, {});
    this._rbox(chest, 1.28, 0.16, 0.78, 0.05, M.steelDark, 0, 0.86, 0, {});
    for (const sx of [-0.4, 0.4]) {
      this._box(chest, 0.1, 0.82, 0.82, M.steelGalv, sx, 0.48, 0);
      this._box(chest, 0.13, 0.16, 0.06, M.steelGalv, sx, 0.8, 0.42);
    }
    this._box(chest, 0.24, 0.25, 0.06, M.steelDark, 0, 0.74, 0.39);
    this._rbox(chest, 0.42, 0.26, 0.05, 0.03, M.yellow, 0, 0.47, 0.375, { castShadow: false });
    // Field workshop sign on a short post by the chest.
    const fsMat = createSignMaterial('FIELD WORKSHOP', 'REPAIRS • $180', { bg: '#2b3b30', fg: '#f2ead7', accent: '#f0b54c', fontSize: 44, subSize: 26 });
    const sgn = new THREE.Group(); sgn.position.set(5.0, 0, 0.9); sgn.rotation.y = yaw * 0 + -0.75; g.add(sgn);
    this._tube(sgn, [0, 0.02, 0], [0, 2.3, 0], 0.06, M.woodDark, 6);
    this._box(sgn, 1.7, 0.95, 0.09, M.woodDark, 0, 2.05, 0.06);
    this._sign(sgn, 'FIELD WORKSHOP', 'REPAIRS • $180', 1.55, 0.8, 0, 2.05, 0.115, 0, { bg: '#2b3b30', fg: '#f2ead7', accent: '#f0b54c', fontSize: 42, subSize: 25, noBack: true });
    // Camp name board.
    const nameMat = createSignMaterial((displayName || hub.name).toUpperCase(), 'CAMP • REST • REPAIR', { bg: '#2a2b25', fg: '#f1e6cf', accent: '#dba648', fontSize: (displayName || hub.name).length > 18 ? 36 : 44, subSize: 24 });
    const entrance = new THREE.Group(); entrance.position.set(-0.6, 0, -5.3); g.add(entrance);
    for (const sx of [-1.35, 1.35]) this._tube(entrance, [sx, 0.02, 0], [sx, 2.65, 0], 0.075, M.woodDark, 6);
    this._box(entrance, 3.1, 0.98, 0.1, M.woodDark, 0, 2.55, 0.06);
    this._sign(entrance, (displayName || hub.name).toUpperCase(), 'CAMP • REST • REPAIR', 2.95, 0.85, 0, 2.55, 0.115, 0, { bg: '#2a2b25', fg: '#f1e6cf', accent: '#dba648', fontSize: (displayName || hub.name).length > 18 ? 36 : 44, subSize: 24, noBack: true });
    // Crates + backpacks + firewood.
    for (const [cx, cz, cs, cy] of [[-5.2, 2.2, 0.75, 0.15], [-5.3, 2.25, 0.55, 0.82], [1.6, -4.2, 0.7, 0.1], [4.8, -0.5, 0.06, 0]]) {
      if (cs < 0.1) continue;
      this._rbox(g, cs, cs, cs, 0.05, M.woodPale, cx, cs / 2 + 0.05, cz, { ry: cx });
    }
    for (let k = 0; k < 5; k++) this._tube(g, [1.3 + k * 0.08, 0.13 + (k % 2) * 0.2, -3.6], [2.2 + k * 0.05, 0.13 + (k % 2) * 0.2, -3.5], 0.1, M.log, 6);
    // World-space pad data.
    const wp = loc(4.2, 0.35); // accessible workshop point in front of the chest
    const fireW = loc(0.2, 0.3);
    const pad = {
      hubId: hub.id, hubType: hub.type, name: displayName || hub.name, x, z, y: gy, yaw,
      workshop: { x: wp.x, z: wp.z, y: this.terrain.heightAt(wp.x, wp.z) },
      fire: { x: fireW.x, z: fireW.z, y: gy + 0.7 }, radius: 9,
    };
    this.campPads.push(pad);
    // Colliders in world space.
    const colCircle = (lx, lz, r, tag) => { const p = loc(lx, lz); this.collisionWorld.addCircle(p.x, p.z, r, tag, { damage: 0.4 }); };
    const colBox = (lx, lz, hx, hz, lyaw, tag) => { const p = loc(lx, lz); this.collisionWorld.addBox(p.x, p.z, hx, hz, yaw + lyaw, tag, { damage: 0.5 }); };
    colBox(-4.1, -1.3, 1.5, 1.8, 0.55, 'tent');
    colBox(-1.9, 4.15, 1.65, 1.95, -0.45, 'tent');
    colCircle(3.6, -2.35, 1.25, 'picnic table');
    colCircle(0.2, 0.3, 0.95, 'campfire');
    colBox(4.2, 1.75, 0.72, 0.5, -0.35, 'workshop chest');
    mergeGroupByMaterial(g);
    // Real fire light.
    if (decor.campfire !== false) {
      const l = new THREE.PointLight(0xff8c3a, 0, 22, 1.8);
      l.position.set(fireW.x, gy + 1.05, fireW.z); this.group.add(l);
      this.lights.push({ light: l, base: 125, always: true, flicker: 0.22, phase: x * 0.31 + z * 0.17, fire: true });
    }
  }

  /* ============================ WRECKS & RECOVERY TARGETS ============================ */
  _buildWrecks() {
    for (const w of WRECKS) {
      const defId = KIND_TO_DEF[w.kind] || 'kestrel';
      const def = VEHICLE_BY_ID[defId];
      const gy = this.terrain.heightAt(w.x, w.z);
      const vis = buildWreckModel(defId, { wreckColor: w.color });
      vis.root.position.set(w.x, gy - 0.06, w.z);
      vis.root.rotation.y = w.yaw;
      vis.root.updateMatrixWorld(true);
      mergeGroupByMaterial(vis.root, { castShadow: true, receiveShadow: true });
      this.group.add(vis.root);
      this.collisionWorld.addBox(w.x, w.z, def.colliderHalfWidth * 0.95, def.colliderHalfLength * 0.9, w.yaw, 'abandoned vehicle', { damage: 0.7 });
      this.anchors.push({ id: w.id, type: 'vehicle', label: w.name, x: w.x, z: w.z, y: gy, radius: 1.2, height: 1.0 });
    }
  }

  _buildRecoveryVehicles() {
    for (const rv of RECOVERY_VEHICLES) {
      const defId = KIND_TO_DEF[rv.kind] || 'mammoth';
      const def = VEHICLE_BY_ID[defId];
      const gy = this.terrain.heightAt(rv.x, rv.z);
      const vis = buildWreckModel(defId, { wreckColor: rv.color });
      vis.root.position.set(rv.x, gy - 0.13, rv.z);
      vis.root.rotation.y = rv.yaw;
      vis.root.updateMatrixWorld(true);
      mergeGroupByMaterial(vis.root, { castShadow: true, receiveShadow: true });
      this.group.add(vis.root);
      const entity = {
        id: rv.id, missionId: rv.missionId, name: rv.name, type: 'vehicle', x: rv.x, z: rv.z, y: gy, yaw: rv.yaw,
        baseX: rv.x, baseZ: rv.z, pulled: 0, recovered: false, group: vis.root, radius: 1.4, mass: 2350, vel: new THREE.Vector3(),
        label: rv.name, anchorLabel: rv.name, height: 0.9, dynamic: true,
      };
      this.dynamicVehicles.push(entity);
      this.dynamicAnchors.push(entity);
      // Static collider placeholder: vehicles collide with the stranded truck while it is at its original position.
      const colBox = { x: rv.x, z: rv.z, hx: def.colliderHalfWidth * 0.92, hz: def.colliderHalfLength * 0.88, yaw: rv.yaw, cos: Math.cos(rv.yaw), sin: Math.sin(rv.yaw), tag: 'stranded vehicle', damage: 0.6, entity };
      this.collisionWorld.boxes.push(colBox);
      entity.collider = colBox;
    }
  }

  /* ============================ ROAD & TRAIL SIGNS ============================ */
  _buildRoadSigns() {
    const M = this.M;
    const signs = [
      [-884, 517, 0.05, 'PINEWOOD VILLAGE', 'GARAGE • FUEL • SUPPLIES', 3.4, 1.55],
      [-553, 516, 0.25, 'WHISPERWOOD TRAIL', 'MIRROR LAKE CAMP  5 KM', 3.2, 1.4],
      [-702, 517, -0.2, 'MUDDY HOLLOW', 'SWAMP TRAIL • 4WD', 3.0, 1.35],
      [-806, 523, Math.PI - 0.2, 'RUSTWORKS', 'INDUSTRIAL HAUL ROAD', 3.2, 1.4],
      [-746, -396, 0.15, 'RUSTWORKS INDUSTRIAL', 'OUTPOST • FUEL • CONTRACTS', 3.4, 1.45],
      [708, 471, 0.5, 'RED MESA OUTPOST', 'FUEL • TRADING POST • CAMP', 3.2, 1.45],
      [612, -246, 0.35, 'GRANITE PASS CAMP', 'EAGLE RIDGE SWITCHBACKS', 3.1, 1.4],
      [611, -288, 0.2, 'WARNING', '4WD LOW RANGE • STEEP HAIRPINS', 2.9, 1.25],
      [-236, 36, 2.1, 'MIRROR LAKE CAMP', 'OLD FORD TRAIL →', 3.0, 1.35],
      [640, 62, -0.25, 'FORD TRAIL', '← RIVER CROSSING 2 KM', 3.0, 1.3],
    ];
    for (const [x, z, yaw, title, sub, w, h] of signs) {
      // Pick safe height and skip if underwater.
      if (this.terrain.heightAt(x, z) < WORLD.waterLevel + 0.2) continue;
      this._signpost(x, z, yaw, title, sub, w, h, { postH: 2.9 });
    }
  }

  resetWorldState() {
    // Restore stranded vehicles and outpost barriers for a fresh career.
    for (const v of this.dynamicVehicles) {
      v.recovered = false; v.recoveredBy = null; v.completeEmitted = false; v.pulled = 0;
      v.x = v.baseX; v.z = v.baseZ; v.y = this.terrain.heightAt(v.x, v.z);
      v.vel.set(0, 0, 0); v.pulledDirty = false;
      v.group.position.set(v.x, v.y - 0.13, v.z);
      if (v.collider) {
        v.collider.x = v.x; v.collider.z = v.z;
        v.collider.cos = Math.cos(v.yaw); v.collider.sin = Math.sin(v.yaw);
      }
    }
    for (const id in this.garageBarriers) if (this.garageBarriers[id]) this.garageBarriers[id].visible = true;
  }

  setGarageUnlocked(id) {
    const b = this.garageBarriers[id];
    if (b) { b.visible = false; }
  }

  update(dt, env, time) {
    const nightF = env ? env.nightFactor : 0;
    const overcast = env ? env.overcast : 0;
    for (const l of this.lights) {
      let target;
      if (l.fire) {
        const flick = 0.86 + 0.14 * Math.sin(time * 11 + (l.phase || 0)) * Math.sin(time * 6.3 + (l.phase || 0) * 2.1);
        target = l.base * flick * (0.75 + 0.55 * nightF);
      } else {
        target = l.always ? l.base : l.base * clamp(0.08 + 0.92 * nightF + 0.25 * overcast, 0, 1.15);
        if (l.flicker) target *= 0.9 + 0.1 * Math.sin(time * 8 + l.base);
      }
      l.light.intensity = damp(l.light.intensity, target, 2.2, dt);
    }
    if (this.dynamicVehicles.length) {
      for (const v of this.dynamicVehicles) {
        if (v.recovered) continue;
        if (v.pulledDirty) {
          v.pulledDirty = false;
          v.group.position.x = v.x; v.group.position.z = v.z;
          if (v.collider) {
            if (v.recovered) { v.collider.x = 99999; v.collider.z = 99999; }
            else {
              v.collider.x = v.x; v.collider.z = v.z;
              const dy = v.yaw; v.collider.cos = Math.cos(dy); v.collider.sin = Math.sin(dy);
            }
          }
        }
      }
    }
  }

  /* ============================ EXPLORATION LANDMARKS ============================ */
  _buildLandmarks() {
    const byId = Object.fromEntries(EXPLORATION_POINTS.map(ep => [ep.id, ep]));
    this._landmarkWindmill(byId.ep_windmill);
    this._landmarkForestArch(byId.ep_forestarch);
    this._landmarkLakeVista(byId.ep_lakevista);
    this._landmarkMudHole(byId.ep_mudhole);
    this._landmarkBlackwater(byId.ep_blackwater);
    this._landmarkRedMesaArch(byId.ep_redmesa);
    this._landmarkGranite(byId.ep_granite);
    this._landmarkEagle(byId.ep_eagle);
    this._landmarkSnowCross(byId.ep_snowcross);
    this._landmarkFord(byId.ep_ford);
    this._landmarkBridge(byId.ep_ironbridge);
    this._landmarkSimpleSign(byId.ep_rustworks, 4.6, 4.2, 0.4);
    this._landmarkSimpleSign(byId.ep_chapel, 7.0, 2.6, 0.25);
  }

  _exploreSign(ep, dx = 2.8, dz = 2.2, yaw = 0.3) {
    const M = this.M;
    const x = ep.x + dx, z = ep.z + dz;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = yaw; this.group.add(g);
    // Post + board.
    this._box(g, 0.16, 2.75, 0.16, M.woodDark, 0, 1.37, 0);
    this._rbox(g, 2.55, 1.05, 0.12, 0.035, M.woodDark, 0, 2.3, 0.06, {});
    this._sign(g, ep.name.toUpperCase(), 'EXPLORATION POINT', 2.35, 0.86, 0, 2.3, 0.135, 0, { bg: '#203843', fg: '#eef5f1', accent: '#62d0e6', fontSize: ep.name.length > 18 ? 34 : 42, subSize: 23, noBack: true });
    // Marker pole + pennant + lamp.
    this._tube(g, [1.55, 0.02, 0.15], [1.55, 3.8, 0.15], 0.045, M.steelGalv, 6);
    addMesh(g, new THREE.BoxGeometry(0.72, 0.42, 0.025), new THREE.MeshStandardMaterial({ color: 0x43c4dd, emissive: 0x2f9fb8, emissiveIntensity: 0.7, roughness: 0.6 }), 1.92, 3.56, 0.15, { castShadow: false });
    this._rbox(g, 0.2, 0.26, 0.2, 0.04, M.lampCool, 1.55, 3.92, 0.15, { castShadow: false });
    this.collisionWorld.addCircle(x, z, 0.45, 'trail marker', { damage: 0.2 });
    mergeGroupByMaterial(g);
  }

  _landmarkSimpleSign(ep, dx, dz, yaw) {
    this._exploreSign(ep, dx, dz, yaw);
  }

  _landmarkWindmill(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = ep.yaw ?? 0.4; this.group.add(g);
    this._cyl(g, 1.75, 2.0, 0.4, 14, M.concrete, 0, 0.12, 0, {});
    const legs = [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]];
    const top = 0.4, hTop = 9.2;
    const legAt = (k, y) => { const t = (y - top) / (hTop - top); const s = lerp(1.35, 0.42, t); return [Math.sign(legs[k][0]) * s, y, Math.sign(legs[k][1]) * s]; };
    for (let k = 0; k < 4; k++) {
      this._tube(g, [legs[k][0], top, legs[k][1]], [legs[k][0] > 0 ? 0.42 : -0.42, hTop, legs[k][1] > 0 ? 0.42 : -0.42], 0.095, M.steelDark, 7);
      const p = this._worldLocal(ep.x, ep.z, ep.yaw ?? 0.4, legs[k][0], legs[k][1]);
      this.collisionWorld.addCircle(p.x, p.z, 0.3, 'windmill leg', { damage: 0.8 });
    }
    for (const yy of [2.4, 4.7, 6.9, 8.9]) {
      for (let k = 0; k < 4; k++) {
        const a = legAt(k, yy), b = legAt((k + 1) % 4, yy);
        this._tube(g, a, b, 0.055, M.steelDark, 6);
        const c = legAt(k, yy - 1.5), d = legAt((k + 1) % 4, yy - 1.5);
        this._tube(g, [a[0], a[1], a[2]], [d[0], d[1], d[2]], 0.035, M.woodDark, 5);
        this._tube(g, [c[0], c[1], c[2]], [b[0], b[1], b[2]], 0.035, M.woodDark, 5);
      }
    }
    this._box(g, 1.25, 0.16, 1.25, M.woodDark, 0, hTop + 0.05, 0);
    this._rbox(g, 0.6, 0.5, 0.85, 0.06, M.steelDark, 0, hTop + 0.42, 0.14, {});
    this._tube(g, [0, hTop + 0.44, -0.3], [0, hTop + 0.62, -2.2], 0.06, M.steelDark, 7);
    this._box(g, 0.05, 0.95, 0.85, M.steelGalv, 0, hTop + 0.72, -2.25);
    this._box(g, 0.09, 0.55, 0.55, M.rust, 0.02, hTop + 0.78, -2.2);
    // Rotor (animated separately).
    const rotor = new THREE.Group(); rotor.position.set(0, hTop + 0.46, 0.66); g.add(rotor);
    addMesh(rotor, new THREE.CylinderGeometry(0.18, 0.22, 0.42, 12), M.steelDark, 0, 0, 0, { rx: Math.PI / 2 });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const blade = addMesh(rotor, new THREE.BoxGeometry(0.27, 2.35, 0.045), k % 2 ? M.steelGalv : M.rust, Math.cos(a) * 1.28, Math.sin(a) * 1.28, 0.03, { rz: a - Math.PI / 2 });
      addMesh(rotor, new THREE.BoxGeometry(0.5, 0.05, 0.05), M.steelDark, Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.06, { rz: a - Math.PI / 2 });
    }
    rotor.traverse(o => { o.userData.noMerge = true; });
    this.animated.push({ type: 'rotor', obj: rotor, speed: 1.25 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, -3.4, -3.4, 0.15);
  }

  _rockMat(color = 0x7c776c) {
    if (!this._rockMats) this._rockMats = {};
    if (!this._rockMats[color]) this._rockMats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.96, flatShading: true });
    return this._rockMats[color];
  }

  _landmarkForestArch(ep) {
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = 0.75; this.group.add(g);
    const rock = this._rockMat(0x777769);
    const rock2 = this._rockMat(0x67695d);
    const archGeo = new THREE.TorusGeometry(3.4, 1.12, 7, 14, Math.PI);
    const arch = addMesh(g, archGeo, rock, 0, 0.15, 0, {});
    arch.scale.set(1.0, 1.12, 1.25);
    // Buttress boulders.
    for (const [sx, sy, sz, r] of [[-3.55, 0.7, 0, 1.55], [3.55, 0.55, 0.2, 1.7], [-4.2, 0.3, 0.9, 1.0], [4.3, 0.35, -0.8, 1.15], [-2.9, 3.9, 0, 1.1], [2.9, 4.1, 0, 1.05], [0, 5.65, 0, 1.05]]) {
      const b = addMesh(g, new THREE.IcosahedronGeometry(r, 1), sy > 2 ? rock : rock2, sx, sy, sz, { ry: sx * 2.1, rx: sz });
      b.scale.set(1.0, 0.95 + (sx % 3) * 0.06, 1.05);
    }
    // Hanging vines + ferns.
    for (const [vx, vy, vz, len] of [[-1.8, 4.3, 1.05, 2.2], [-0.5, 5.4, 1.05, 1.6], [1.1, 4.9, 1.05, 2.5], [2.2, 4.1, 1.0, 1.8]]) {
      this._tube(g, [vx, vy, vz], [vx + 0.16, vy - len, vz + 0.05], 0.035, new THREE.MeshStandardMaterial({ color: 0x3f6234, roughness: 0.95 }), 5);
    }
    for (const [fx, fz] of [[-4.9, 1.6], [4.5, 2.0], [-2.5, 2.2], [1.8, 2.1], [0, -2.0], [-5.4, -1.4]]) {
      const f = addMesh(g, new THREE.ConeGeometry(0.65, 0.85, 6), this.M.grassProp, fx, 0.42, fz, { ry: fx });
    }
    const bl = this._worldLocal(ep.x, ep.z, 0.75, -3.6, 0); const br = this._worldLocal(ep.x, ep.z, 0.75, 3.6, 0);
    this.collisionWorld.addCircle(bl.x, bl.z, 1.45, 'rock arch', { damage: 0.8 });
    this.collisionWorld.addCircle(br.x, br.z, 1.5, 'rock arch', { damage: 0.8 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, 3.2, 5.4, -0.15);
  }

  _landmarkLakeVista(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = 0.15; this.group.add(g);
    // Raised timber viewing deck.
    for (let k = 0; k < 7; k++) this._box(g, 4.3, 0.11, 0.42, k % 2 ? M.wood : M.woodPale, 0, 0.42, -1.55 + k * 0.5);
    for (const sx of [-2.0, 2.0]) for (const sz of [-1.55, -0.2, 1.55]) {
      this._tube(g, [sx, 0.05, sz], [sx, 0.48, sz], 0.12, M.woodDark, 7);
    }
    for (const sx of [-2.0, 2.0]) this._box(g, 0.14, 0.14, 3.4, M.woodDark, sx, 0.36, 0);
    // Railing on the lake-facing side (-X in local after yaw).
    for (const sz of [-1.55, -0.5, 0.55, 1.6]) this._tube(g, [-2.0, 0.45, sz], [-2.0, 1.3, sz], 0.065, M.woodDark, 6);
    this._box(g, 0.11, 0.1, 3.35, M.woodPale, -2.0, 1.32, 0);
    this._box(g, 0.07, 0.07, 3.2, M.woodPale, -2.0, 0.92, 0);
    // Bench.
    this._box(g, 0.55, 0.09, 2.0, M.woodPale, 1.0, 0.96, 0);
    this._box(g, 0.1, 0.56, 2.0, M.woodPale, 1.25, 1.25, 0, { rz: -0.14 });
    for (const sz of [-0.8, 0.8]) {
      this._box(g, 0.45, 0.46, 0.12, M.woodDark, 1.0, 0.7, sz);
    }
    // Scope viewer on a tripod.
    this._tube(g, [-1.3, 0.5, 0.7], [-1.15, 1.4, 0.7], 0.04, M.steelDark, 6);
    this._tube(g, [-1.3, 0.5, 0.4], [-1.15, 1.4, 0.7], 0.04, M.steelDark, 6);
    this._tube(g, [-1.3, 0.5, 1.0], [-1.15, 1.4, 0.7], 0.04, M.steelDark, 6);
    const scope = addMesh(g, new THREE.CylinderGeometry(0.08, 0.11, 0.62, 10), M.steelDark, -1.2, 1.52, 0.72, { rx: Math.PI / 2 });
    scope.rotation.y = 0.4;
    this.collisionWorld.addBox(ep.x, ep.z, 2.1, 1.75, 0.15, 'viewing deck', { damage: 0.4 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, 3.6, 3.0, 0.8);
  }

  _landmarkMudHole(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = 0.3; this.group.add(g);
    // Half-buried tractor tyres + abandoned mining cart silhouette.
    for (const [tx, tz, ty, rz] of [[-2.6, 1.2, 0.15, 0.2], [2.8, -0.4, 0.1, -0.25], [3.3, 0.5, 0.3, 0.1]]) {
      const t = addMesh(g, new THREE.TorusGeometry(0.62, 0.22, 8, 18), RUBBER, tx, ty, tz, { rx: Math.PI / 2 + 0.15, rz });
    }
    // Broken boardwalk / duckboards disappearing into the bog.
    for (let k = 0; k < 5; k++) {
      this._box(g, 1.35, 0.07, 0.42, M.woodDark, -1.2 + k * 0.28, 0.25 - k * 0.075, -3.2 + k * 0.55, { ry: 0.06 * k, rz: -0.05 * k });
    }
    for (const sx of [-1.85, -0.85]) this._tube(g, [sx, -0.3, -2.9], [sx, 0.3, -2.9], 0.08, M.woodDark, 6);
    this._tube(g, [1.2, 0.05, -1.0], [1.8, 1.65, -1.25], 0.085, M.woodDark, 7);
    this._box(g, 1.1, 0.72, 0.08, M.woodPale, 1.85, 1.72, -1.3, { rz: -0.12 });
    this._box(g, 0.6, 0.1, 0.06, M.red, 1.85, 1.74, -1.24, { rz: -0.12 });
    this.collisionWorld.addCircle(ep.x + 0.8, ep.z, 1.1, 'bog debris', { damage: 0.3 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, -4.6, 3.8, 0.55);
  }

  _landmarkBlackwater(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = 1.1; this.group.add(g);
    // Dark bog pool (decorative) with duckboard jetty and cypress stumps.
    const poolMat = new THREE.MeshStandardMaterial({ color: 0x1b2220, roughness: 0.12, metalness: 0.4 });
    addMesh(g, new THREE.CircleGeometry(5.0, 26), poolMat, 0, 0.035, 3.0, { rx: -Math.PI / 2, castShadow: false });
    for (let k = 0; k < 9; k++) {
      this._box(g, 1.55, 0.08, 0.44, k % 2 ? M.woodDark : M.wood, -0.15 + Math.sin(k) * 0.15, 0.24 - k * 0.012, -0.4 + k * 0.6, { ry: Math.sin(k) * 0.05 });
    }
    for (const lz of [-0.7, 1.7, 4.1]) for (const sx of [-0.75, 0.75]) this._tube(g, [sx, -0.6, lz], [sx, 0.4, lz], 0.075, M.woodDark, 6);
    for (const [sx, sz, h, r] of [[-2.5, 2.4, 3.3, 0.44], [2.7, 3.0, 4.1, 0.52], [3.4, 4.4, 2.4, 0.34], [-3.3, 4.5, 2.7, 0.36], [-1.6, 5.3, 1.5, 0.26]]) {
      const stump = this._cyl(g, r * 0.6, r, h, 8, M.woodDark, sx, h / 2 - 0.15, sz, {});
      this._cyl(g, r * 0.28, r * 0.36, 0.35, 7, M.woodDark, sx + 0.5, h * 0.55, sz + 0.2, { rz: -0.5 });
    }
    // Mossy log + lantern.
    this._tube(g, [-2.4, 0.25, -0.9], [0.9, 0.32, -1.5], 0.3, M.log, 9);
    // Reeds.
    for (let k = 0; k < 22; k++) {
      const a = k * 1.63, rr = 2.4 + (k % 5) * 0.55;
      this._tube(g, [Math.cos(a) * rr, 0.02, 3 + Math.sin(a) * rr * 0.7], [Math.cos(a) * rr + 0.15, 0.85 + (k % 3) * 0.35, 3 + Math.sin(a) * rr * 0.7], 0.025, M.grassProp, 4);
    }
    this.collisionWorld.addCircle(ep.x, ep.z, 1.0, 'mossy log', { damage: 0.3 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, -4.8, -3.4, 2.0);
  }

  _landmarkRedMesaArch(ep) {
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = ep.yaw ?? 2.4; this.group.add(g);
    const rock = this._rockMat(0xa3603f);
    const rock2 = this._rockMat(0x8f5438);
    const rock3 = this._rockMat(0xb17a57);
    const arch = addMesh(g, new THREE.TorusGeometry(4.3, 1.55, 7, 16, Math.PI * 1.06), rock, 0, 0.5, 0, {});
    arch.scale.set(1.0, 1.08, 1.35);
    for (const [sx, sy, sz, r, mat] of [[-4.55, 0.9, 0, 2.1, rock2], [4.55, 0.8, 0.2, 2.2, rock], [-5.0, 0.3, 1.1, 1.3, rock3], [5.1, 0.35, -0.9, 1.45, rock2], [-3.6, 5.2, 0, 1.55, rock], [3.5, 5.3, 0, 1.5, rock2], [0, 6.85, 0, 1.28, rock], [-4.4, 3.4, 0.15, 1.15, rock3], [4.3, 3.5, 0.1, 1.15, rock]])
      addMesh(g, new THREE.IcosahedronGeometry(r, 1), mat, sx, sy, sz, { ry: sx * 1.7, rx: sz }).scale.set(1, 0.9, 1.07);
    for (const [sx, sz, r] of [[-6.4, 2.0, 1.1], [6.6, -2.0, 1.3], [-2.0, 3.0, 0.8], [2.6, -2.6, 0.75], [-6.0, -2.2, 0.6]])
      addMesh(g, new THREE.DodecahedronGeometry(r, 0), rock2, sx, r * 0.45, sz, { ry: sx, rx: sz }).scale.set(1, 0.7, 1);
    const wl = this._worldLocal(ep.x, ep.z, ep.yaw ?? 2.4, -4.6, 0), wr = this._worldLocal(ep.x, ep.z, ep.yaw ?? 2.4, 4.6, 0);
    this.collisionWorld.addCircle(wl.x, wl.z, 2.0, 'sandstone arch', { damage: 0.8 });
    this.collisionWorld.addCircle(wr.x, wr.z, 2.1, 'sandstone arch', { damage: 0.8 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, 6.4, 5.8, -0.5);
  }

  _landmarkGranite(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); this.group.add(g);
    const rock = this._rockMat(0x9b978d);
    const rock2 = this._rockMat(0x827e76);
    const spires = [[-5.0, -2.2, 2.0, 5.8, 2.1], [-2.0, -4.0, 1.5, 3.8, 1.5], [4.6, -2.8, 2.2, 7.0, 2.4], [2.2, 3.2, 1.7, 4.6, 1.8], [-3.4, 3.6, 1.2, 2.9, 1.4], [6.2, 2.6, 1.1, 2.5, 1.3], [0.2, -0.6, 2.6, 8.6, 2.8], [8.2, -0.4, 1.2, 2.2, 1.2]];
    for (const [sx, sz, r, h, sr] of spires) {
      const m = addMesh(g, new THREE.IcosahedronGeometry(r, 1), rock, sx, h * 0.42, sz, { ry: sx, rx: sz * 0.7 });
      m.scale.set(sr / r * 0.85, h / (2 * r), sr / r * 0.82);
      const w = { x: 0, z: 0 };
      // Collider in world space (group unrotated).
      this.collisionWorld.addCircle(ep.x + sx, ep.z + sz, r * 0.82, 'granite spire', { damage: 0.9 });
      const cap = addMesh(g, new THREE.IcosahedronGeometry(r * 0.55, 0), rock2, sx + 0.4, h * 0.86, sz - 0.2, { ry: sx * 1.3 });
      cap.scale.set(1.0, 0.6, 0.9);
    }
    for (const [bx, bz, br] of [[-6.5, 1.6, 0.9], [3.8, 1.2, 0.7], [1.2, -3.0, 0.8], [-1.4, 5.6, 0.85], [7.0, 4.2, 0.6]])
      addMesh(g, new THREE.DodecahedronGeometry(br, 0), rock2, bx, br * 0.4, bz, { ry: bx, rx: bz }).scale.y = 0.7;
    // Survey cairn + flag.
    for (let k = 0; k < 4; k++) addMesh(g, new THREE.DodecahedronGeometry(0.52 - k * 0.1, 0), rock2, 0.4, 0.25 + k * 0.3, 4.8, { ry: k }).scale.y = 0.72;
    this._tube(g, [0.4, 1.1, 4.8], [0.4, 3.9, 4.8], 0.04, M.steelGalv, 6);
    addMesh(g, new THREE.BoxGeometry(0.72, 0.4, 0.025), new THREE.MeshStandardMaterial({ color: 0x43c4dd, emissive: 0x2f9fb8, emissiveIntensity: 0.7, roughness: 0.6 }), 0.77, 3.66, 4.8, { castShadow: false });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, -8.5, 5.2, 0.3);
  }

  _landmarkEagle(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = ep.yaw ?? 3.0; this.group.add(g);
    const rock = this._rockMat(0x767a7e), rock2 = this._rockMat(0x8a8d90);
    for (let k = 0; k < 6; k++) {
      const r = 0.85 - k * 0.1;
      const m = addMesh(g, new THREE.DodecahedronGeometry(r, 0), k % 2 ? rock : rock2, (k % 2) * 0.1, 0.24 + k * 0.3, 0, { ry: k * 1.1 });
      m.scale.set(1.2, 0.68, 1.0);
    }
    // Flag pole with expedition pennant.
    this._tube(g, [0, 1.2, 0], [0, 6.4, 0], 0.06, M.steelGalv, 7);
    addMesh(g, new THREE.BoxGeometry(1.75, 0.85, 0.035), new THREE.MeshStandardMaterial({ color: 0xe26e2a, roughness: 0.75, side: THREE.DoubleSide }), 0.9, 5.85, 0, { castShadow: false });
    addMesh(g, new THREE.BoxGeometry(0.5, 0.16, 0.04), M.white, 0.5, 5.85, 0.025, { castShadow: false });
    this._sphere = this._sph(g, 0.11, M.yellow, 0, 6.46, 0, {});
    this._rbox(g, 1.85, 0.12, 0.32, 0.04, M.woodDark, 0.9, 0.4, -1.5, {});
    this._tube(g, [-0.75, 0.05, -1.5], [-0.75, 0.42, -1.5], 0.06, M.woodDark, 6);
    this._tube(g, [0.75, 0.05, -1.5], [0.75, 0.42, -1.5], 0.06, M.woodDark, 6);
    // Snow-dusted top rocks.
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.9 });
    addMesh(g, new THREE.SphereGeometry(0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), snowMat, 0, 1.78, 0, {}).scale.y = 0.35;
    this.collisionWorld.addCircle(ep.x, ep.z, 1.1, 'summit cairn', { damage: 0.3 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, -4.2, 3.8, 0.5);
  }

  _landmarkSnowCross(ep) {
    const M = this.M;
    const gy = this.terrain.heightAt(ep.x, ep.z);
    const g = new THREE.Group(); g.position.set(ep.x, gy, ep.z); g.rotation.y = ep.yaw ?? 1.0; this.group.add(g);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.9 });
    const rock = this._rockMat(0x6f7479);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      addMesh(g, new THREE.DodecahedronGeometry(0.55 + (k % 3) * 0.06, 0), rock, Math.cos(a) * 1.55, 0.32, Math.sin(a) * 1.55, { ry: k }).scale.y = 0.8;
    }
    this._cyl(g, 1.55, 1.8, 0.7, 14, M.concreteDark, 0, 0.36, 0, {});
    this._cyl(g, 1.25, 1.35, 0.25, 14, snowMat, 0, 0.83, 0, {});
    this._box(g, 0.36, 5.3, 0.34, M.steelDark, 0, 3.55, 0);
    this._box(g, 2.9, 0.36, 0.34, M.steelDark, 0, 4.82, 0);
    this._box(g, 0.5, 5.0, 0.12, snowMat, 0.0, 3.5, 0.22);
    this._box(g, 0.3, 0.12, 2.6, snowMat, 0, 5.03, 0);
    this._tube(g, [1.55, 0.85, 0], [1.55, 5.2, 0], 0.05, M.steelGalv, 6);
    addMesh(g, new THREE.BoxGeometry(1.05, 0.55, 0.025), new THREE.MeshStandardMaterial({ color: 0x43c4dd, emissive: 0x2f9fb8, emissiveIntensity: 0.6, roughness: 0.65 }), 2.08, 4.95, 0, { castShadow: false });
    this.collisionWorld.addCircle(ep.x, ep.z, 1.9, 'snowline cross', { damage: 0.5 });
    mergeGroupByMaterial(g);
    this._exploreSign(ep, 4.2, 3.2, 0.4);
  }

  _landmarkFord(ep) {
    const M = this.M;
    const x = FORD.x, z = FORD.z;
    const g = new THREE.Group(); g.position.set(x, 0, z); this.group.add(g);
    // Mossy timber marker posts on the bank shoulders around the ford.
    for (const [ox, oz, h, flag] of [[-13.5, -7.5, 3.6, true], [-13.5, 7.5, 3.0, false], [13.5, -7.5, 3.0, false], [13.5, 7.5, 3.8, true], [-6.5, 11.5, 2.3, false], [7, -11.5, 2.5, false]]) {
      const wx = x + ox, wz = z + oz;
      const gy = this.terrain.heightAt(wx, wz);
      this._tube(g, [wx, gy - 0.8, wz], [wx, gy + h, wz], 0.15, M.log, 8);
      this._cyl(g, 0.19, 0.19, 0.18, 8, M.steelDark, wx, gy + h - 0.35, wz, {});
      if (flag) {
        addMesh(g, new THREE.BoxGeometry(0.62, 0.38, 0.03), new THREE.MeshStandardMaterial({ color: 0xe26e2a, roughness: 0.75, side: THREE.DoubleSide }), wx + 0.38, gy + h - 0.28, wz, { castShadow: false });
      }
      this.collisionWorld.addCircle(wx, wz, 0.3, 'ford marker post', { damage: 0.4 });
    }
    mergeGroupByMaterial(g);
    // Main welcome sign beside the west-bank approach (clear of the trail surface).
    const sx = x - 25, sz = z - 11.5;
    this._signpost(sx, sz, 1.35, 'THE OLD FORD', 'SHALLOW CROSSING • 0.6 M', 3.4, 1.55, {});
  }

  _landmarkBridge(ep) {
    const M = this.M;
    const x = ep.x - 6, z = ep.z - 11.5;
    const gy = this.terrain.heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, gy, z); g.rotation.y = 0.1; this.group.add(g);
    // Small scenic pull-off: bench + viewing telescope/sign.
    this._box(g, 2.1, 0.09, 0.5, M.woodPale, 0, 0.52, 0.15);
    this._box(g, 2.1, 0.5, 0.09, M.woodPale, 0, 0.82, -0.1, { rx: -0.15 });
    for (const sx of [-0.8, 0.8]) this._box(g, 0.15, 0.5, 0.55, M.woodDark, sx, 0.25, 0.02);
    mergeGroupByMaterial(g);
    this._signpost(ep.x - 6, ep.z - 11.5 + 1.6, 0.2, 'PINEWOOD CROSSING', 'STEEL TRUSS BRIDGE • 1962', 3.5, 1.45, {});
  }
}
