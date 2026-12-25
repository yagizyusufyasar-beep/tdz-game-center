// Instanced procedural vegetation and rock scattering, tiled for frustum/distance culling.
import * as THREE from 'three';
import {
  WORLD, HUBS, EXPLORATION_POINTS, WRECKS, RECOVERY_VEHICLES, GARAGES, FUEL_STATIONS, MISSION_BOARDS, ROUTES,
} from '../data/worldLayout.js';
import { mulberry32, clamp, lerp } from '../core/MathUtils.js';

const TILE = 400;
const C = (hex) => new THREE.Color(hex);

function mergeColored(parts) {
  let total = 0;
  const prepared = [];
  for (const part of parts) {
    let g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3(...(part.pos || [0, 0, 0]));
    const rot = part.rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rot)) : new THREE.Quaternion();
    const scl = part.scale ? new THREE.Vector3(...(part.scale)) : new THREE.Vector3(1, 1, 1);
    m.compose(pos, rot, scl);
    g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    prepared.push({ g, color: part.color });
    total += g.attributes.position.count;
  }
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), K = new Float32Array(total * 3);
  let o = 0;
  for (const { g, color } of prepared) {
    const p = g.attributes.position, n = g.attributes.normal, cnt = p.count;
    const c = color instanceof THREE.Color ? color : C(color);
    for (let i = 0; i < cnt; i++) {
      const i3 = (o + i) * 3;
      P[i3] = p.getX(i); P[i3 + 1] = p.getY(i); P[i3 + 2] = p.getZ(i);
      N[i3] = n.getX(i); N[i3 + 1] = n.getY(i); N[i3 + 2] = n.getZ(i);
      K[i3] = c.r; K[i3 + 1] = c.g; K[i3 + 2] = c.b;
    }
    o += cnt;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(K, 3));
  geo.computeBoundingSphere();
  return geo;
}

function tubeGeo(a, b, r, seg = 5) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r * 0.8, r, len, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

/* ------------------------------------------------------------------ */
/* Species geometry                                                    */
/* ------------------------------------------------------------------ */
const SPECIES = {};

function buildPine(snow = false) {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.3, 4.8, 6), color: snow ? 0x4c4137 : 0x594330, pos: [0, 2.4, 0] });
  const cols = snow
    ? [0x294436, 0x335443, 0x486455, 0xc7d7e2, 0xe9f1f6]
    : [0x213c2b, 0x294a31, 0x315738, 0x3a633f, 0x436e46];
  const layers = [[2.05, 3.1, 3.55], [1.65, 2.9, 4.8], [1.26, 2.65, 6.02], [0.85, 2.4, 7.2]];
  layers.forEach(([r, h, y], i) => parts.push({ geo: new THREE.ConeGeometry(r, h, 7, 1), color: cols[snow ? (i >= 2 ? 3 + (i - 2) : i) : i], pos: [0, y, 0] }));
  return mergeColored(parts);
}

function buildPineSnow() {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.3, 4.8, 6), color: 0x4a4038, pos: [0, 2.4, 0] });
  const layers = [[2.05, 3.1, 3.55, 0x2b4738], [1.66, 2.9, 4.82, 0x385848], [1.28, 2.65, 6.03, 0xc5d5e0], [0.86, 2.4, 7.2, 0xe8f0f6]];
  layers.forEach(([r, h, y, c]) => parts.push({ geo: new THREE.ConeGeometry(r, h, 7, 1), color: c, pos: [0, y, 0] }));
  // Smaller snow cone caps.
  parts.push({ geo: new THREE.ConeGeometry(1.35, 1.25, 7, 1), color: 0xeaf2f7, pos: [0, 5.55, 0] });
  parts.push({ geo: new THREE.ConeGeometry(0.72, 1.1, 7, 1), color: 0xf0f6fa, pos: [0, 7.72, 0] });
  return mergeColored(parts);
}

function buildBroadleaf() {
  return mergeColored([
    { geo: new THREE.CylinderGeometry(0.22, 0.4, 4.0, 6), color: 0x58422f, pos: [0, 2.0, 0] },
    { geo: new THREE.IcosahedronGeometry(2.05, 1), color: 0x3b6238, pos: [0, 5.2, 0], scale: [1, 0.92, 1] },
    { geo: new THREE.IcosahedronGeometry(1.5, 0), color: 0x4a7440, pos: [1.3, 4.55, 0.45], rot: [0.4, 0.6, 0] },
    { geo: new THREE.IcosahedronGeometry(1.45, 0), color: 0x345d3c, pos: [-1.2, 4.7, -0.5], rot: [0.2, 1.1, 0.3] },
    { geo: new THREE.IcosahedronGeometry(1.25, 0), color: 0x527d46, pos: [0.15, 6.05, -0.45], rot: [0.4, 0.2, 0.5] },
    { geo: new THREE.IcosahedronGeometry(1.15, 0), color: 0x416b3c, pos: [-0.55, 4.35, 1.3], rot: [0.4, 0.9, 0.1] },
  ]);
}

function buildSwampTree() {
  const parts = [
    { geo: new THREE.CylinderGeometry(0.2, 0.62, 5.0, 7), color: 0x4d4336, pos: [0, 2.5, 0] },
    { geo: new THREE.CylinderGeometry(0.34, 0.6, 1.0, 7), color: 0x423b31, pos: [0, 0.5, 0] },
    { geo: new THREE.IcosahedronGeometry(2.0, 1), color: 0x304a35, pos: [0, 5.6, 0], scale: [1.05, 0.78, 1.05] },
    { geo: new THREE.IcosahedronGeometry(1.4, 0), color: 0x3b583f, pos: [1.25, 4.9, 0.35] },
    { geo: new THREE.IcosahedronGeometry(1.3, 0), color: 0x2b4331, pos: [-1.2, 5.05, -0.4] },
  ];
  // Hanging Spanish moss.
  for (const [x, y, z, len] of [[-1.4, 4.6, 0.9, 1.7], [1.6, 4.35, -0.5, 1.9], [0.4, 4.5, 1.5, 1.4], [-0.5, 4.45, -1.5, 1.6]]) {
    parts.push({ geo: tubeGeo([x, y, z], [x + 0.08, y - len, z + 0.05], 0.09, 4), color: 0x7d8a72 });
  }
  return mergeColored(parts);
}

function buildDeadTree() {
  const parts = [{ geo: new THREE.CylinderGeometry(0.16, 0.34, 4.6, 6), color: 0x6b6054, pos: [0, 2.3, 0] }];
  const branches = [
    [[0, 3.1, 0], [1.5, 4.8, 0.3], 0.12], [[0, 3.6, 0], [-1.4, 5.2, -0.4], 0.11], [[1.1, 4.2, 0.2], [2.1, 5.6, 0.8], 0.07],
    [[0, 4.2, 0], [0.3, 6.3, -0.2], 0.11], [[-0.9, 4.6, -0.3], [-1.9, 5.3, -0.8], 0.06], [[0.15, 5.4, -0.1], [-0.6, 6.55, 0.45], 0.06],
  ];
  for (const [a, b, r] of branches) parts.push({ geo: tubeGeo(a, b, r, 5), color: 0x64594d });
  return mergeColored(parts);
}

function buildCactus() {
  const g = 0x4d7350, g2 = 0x426647;
  return mergeColored([
    { geo: new THREE.CylinderGeometry(0.3, 0.4, 3.8, 8), color: g, pos: [0, 1.9, 0] },
    { geo: new THREE.SphereGeometry(0.3, 8, 6), color: g2, pos: [0, 3.8, 0] },
    { geo: new THREE.CylinderGeometry(0.2, 0.22, 1.25, 7), color: g, pos: [-0.85, 2.5, 0] },
    { geo: new THREE.CylinderGeometry(0.2, 0.2, 0.72, 7), color: g, pos: [-0.52, 2.08, 0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.SphereGeometry(0.2, 7, 5), color: g2, pos: [-0.85, 3.12, 0] },
    { geo: new THREE.CylinderGeometry(0.17, 0.2, 1.0, 7), color: g, pos: [0.75, 2.95, 0] },
    { geo: new THREE.CylinderGeometry(0.18, 0.18, 0.62, 7), color: g, pos: [0.46, 2.52, 0], rot: [0, 0, Math.PI / 2] },
    { geo: new THREE.SphereGeometry(0.17, 7, 5), color: g2, pos: [0.75, 3.45, 0] },
  ]);
}

function buildBush(color1 = 0x486a3a, color2 = 0x577a44) {
  return mergeColored([
    { geo: new THREE.IcosahedronGeometry(0.9, 0), color: color1, pos: [0, 0.62, 0], scale: [1.25, 0.82, 1.05] },
    { geo: new THREE.IcosahedronGeometry(0.68, 0), color: color2, pos: [0.68, 0.46, 0.25], scale: [1.05, 0.82, 1] },
    { geo: new THREE.IcosahedronGeometry(0.58, 0), color: color1, pos: [-0.58, 0.4, -0.25], scale: [1.1, 0.8, 0.95] },
  ]);
}

function buildReeds() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.9, rr = 0.25 + (i % 3) * 0.25, h = 1.15 + (i % 4) * 0.32;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    parts.push({ geo: new THREE.CylinderGeometry(0.018, 0.035, h, 4), color: i % 3 ? 0x5c7644 : 0x6f7b48, pos: [x, h / 2, z], rot: [(i - 2.5) * 0.045, 0, (i % 2 ? 0.06 : -0.06)] });
    if (i % 2 === 0) parts.push({ geo: new THREE.CylinderGeometry(0.055, 0.055, 0.3, 5), color: 0x5e4630, pos: [x, h - 0.05, z] });
  }
  return mergeColored(parts);
}

function buildRock(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const rng = mulberry32(seed * 117 + 9);
  // Weld-like deformation keyed by original vertex direction so shared vertices stay together.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 3.7 + seed) * 0.5 + Math.cos(z * 4.1 + seed * 2) * 0.35 + Math.sin(y * 5.3 + x * 2.1) * 0.25;
    const s = 0.82 + n * 0.24;
    pos.setXYZ(i, x * s, y * s * (0.72 + 0.12 * Math.sin(seed)), z * s);
  }
  geo.computeVertexNormals();
  const col = [0x76736c, 0x827a6e, 0x6b6a66, 0x8a7c6c][seed % 4];
  return mergeColored([{ geo, color: col, pos: [0, 0.55, 0] }]);
}

let built = false;
function buildSpecies() {
  if (built) return SPECIES;
  built = true;
  SPECIES.pine = buildPine();
  SPECIES.pineSnow = buildPineSnow();
  SPECIES.broadleaf = buildBroadleaf();
  SPECIES.swampTree = buildSwampTree();
  SPECIES.deadTree = buildDeadTree();
  SPECIES.cactus = buildCactus();
  SPECIES.bush = buildBush();
  SPECIES.dryBush = buildBush(0x83785a, 0x978a64);
  SPECIES.snowBush = buildBush(0x909c8a, 0xc8d4d8);
  SPECIES.reeds = buildReeds();
  SPECIES.rock0 = buildRock(0);
  SPECIES.rock1 = buildRock(1);
  SPECIES.rock2 = buildRock(2);
  SPECIES.rock3 = buildRock(3);
  return SPECIES;
}

const META = {
  pine: { height: 8.4, trunkR: 0.42, label: 'Pine Tree' },
  pineSnow: { height: 8.4, trunkR: 0.42, label: 'Snow Pine' },
  broadleaf: { height: 7.2, trunkR: 0.52, label: 'Hardwood Tree' },
  swampTree: { height: 7.2, trunkR: 0.56, label: 'Cypress Tree' },
  deadTree: { height: 6.4, trunkR: 0.4, label: 'Dead Tree' },
  cactus: { height: 4.0, trunkR: 0.34, label: 'Saguaro Cactus', noWinch: true },
  rock0: { height: 1.0, label: 'Boulder', rock: true },
  rock1: { height: 1.0, label: 'Boulder', rock: true },
  rock2: { height: 1.0, label: 'Boulder', rock: true },
  rock3: { height: 1.0, label: 'Boulder', rock: true },
};

export class Vegetation {
  constructor(scene, terrain, collisionWorld, lightAnchorList = [], world = null) {
    this.scene = scene;
    this.terrain = terrain;
    this.collisionWorld = collisionWorld;
    this.world = world;
    this.anchors = lightAnchorList;
    this.species = buildSpecies();
    this.tiles = [];
    this.group = new THREE.Group(); this.group.name = 'vegetation';
    this.scene.add(this.group);
    this.leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0 });
    this.rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true });
    this.exclusions = this._buildExclusions();
    this._buildAllTiles();
    this._lastFocus = new THREE.Vector2(1e9, 1e9);
    this.visibleRadius = 820;
  }

  _buildExclusions() {
    const list = [];
    for (const h of this.terrain.hubs) list.push({ x: h.x, z: h.z, r: h.flatRadius * (h.type === 'camp' ? 0.55 : 0.6) + 2 });
    if (this.world) for (const p of this.world.campPads || []) list.push({ x: p.x, z: p.z, r: 12 });
    for (const ep of EXPLORATION_POINTS) list.push({ x: ep.x, z: ep.z, r: 11 });
    for (const w of WRECKS) list.push({ x: w.x, z: w.z, r: 7 });
    for (const r of RECOVERY_VEHICLES) list.push({ x: r.x, z: r.z, r: 8 });
    for (const g of GARAGES) list.push({ x: g.x, z: g.z, r: 15 });
    for (const f of FUEL_STATIONS) list.push({ x: f.x, z: f.z, r: 11 });
    for (const b of MISSION_BOARDS) list.push({ x: b.x, z: b.z, r: 5 });
    return list;
  }

  /** Avoid placing trees inside buildings, garages, walls or large props (ignores our own trees/rocks). */
  _blockedByStructure(x, z, radius = 1.0, checkRocks = true) {
    const cw = this.collisionWorld;
    const near = cw.circles.query(x, z, radius + 3, cw._near);
    for (let i = 0; i < near.length; i++) {
      const o = near[i];
      if (o.tag === 'tree' || (o.tag === 'rock' && !checkRocks)) continue;
      const dx = x - o.x, dz = z - o.z, rr = radius + o.r + 0.4;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    const boxes = cw.boxes;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const reach = Math.max(b.hx, b.hz) + radius + 1.5;
      const dx0 = x - b.x, dz0 = z - b.z;
      if (Math.abs(dx0) > reach || Math.abs(dz0) > reach) continue;
      const lx = dx0 * b.cos - dz0 * b.sin, lz = dx0 * b.sin + dz0 * b.cos;
      const cx = Math.max(-b.hx, Math.min(b.hx, lx)), cz = Math.max(-b.hz, Math.min(b.hz, lz));
      const ddx = lx - cx, ddz = lz - cz, rr = radius + 1.2;
      if (ddx * ddx + ddz * ddz < rr * rr) return true;
    }
    return false;
  }

  _excluded(x, z, pad = 0) {
    for (let i = 0; i < this.exclusions.length; i++) {
      const e = this.exclusions[i];
      const dx = x - e.x, dz = z - e.z, rr = e.r + pad;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  }

  _clearOfRoads(x, z, margin = 1.8) {
    const near = this.terrain.nearestRouteInfo(x, z, 9);
    if (near.route && near.dist < near.route.halfWidth + margin) return false;
    return true;
  }

  _buildAllTiles() {
    const n = WORLD.size / TILE;
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
      const cx = -WORLD.half + (ix + 0.5) * TILE, cz = -WORLD.half + (iz + 0.5) * TILE;
      const tile = this._buildTile(ix, iz, cx, cz);
      if (tile) this.tiles.push(tile);
    }
  }

  _buildTile(ix, iz, cx, cz) {
    const rng = mulberry32(0x51f15e + ix * 7919 + iz * 104729);
    const buckets = new Map(); // species -> {matrices:[], colors:[]}
    const push = (species, x, y, z, yaw, scale, sx = 1, sy = 1) => {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale * sx, scale * sy, scale * sx));
      let b = buckets.get(species);
      if (!b) { b = { matrices: [], colors: [] }; buckets.set(species, b); }
      const tint = 0.82 + rng() * 0.3;
      b.matrices.push(m);
      b.colors.push(new THREE.Color(tint * (0.94 + rng() * 0.12), tint, tint * (0.9 + rng() * 0.16)));
    };
    const x0 = cx - TILE / 2, z0 = cz - TILE / 2;
    const half = TILE / 2 - 4;

    // ---------------- Trees ----------------
    for (let i = 0; i < 920; i++) {
      const x = x0 + TILE / 2 + (rng() - 0.5) * (TILE - 8);
      const z = z0 + TILE / 2 + (rng() - 0.5) * (TILE - 8);
      const info = this.terrain.scatterInfo(x, z);
      if (info.waterDepth > 0.15 || info.slope > 0.5) continue;
      if (info.h > 82 && info.snow < 0.3) continue;
      if (this._excluded(x, z, 0)) continue;
      if (!this._clearOfRoads(x, z, 2.0)) continue;
      if (this._blockedByStructure(x, z, 1.0, false)) continue;
      const r = rng();
      let species = null, density = 0;
      if (info.desert > 0.42) {
        density = 0.15 + info.desert * 0.08;
        if (r < density) species = rng() < 0.42 ? 'cactus' : (rng() < 0.72 ? 'deadTree' : null);
      } else if (info.snow > 0.42) {
        density = clamp(0.035 + info.forest * 0.26 - (info.h > 95 ? 0.02 : 0), 0.02, 0.3);
        if (r < density) species = rng() < 0.78 ? 'pineSnow' : (rng() < 0.65 ? 'deadTree' : 'pine');
      } else if (info.swamp > 0.4) {
        density = 0.3;
        if (r < density) species = rng() < 0.48 ? 'swampTree' : (rng() < 0.6 ? 'deadTree' : 'broadleaf');
      } else if (info.mud > 0.46) {
        density = 0.26;
        if (r < density) species = rng() < 0.38 ? 'broadleaf' : (rng() < 0.55 ? 'deadTree' : 'pine');
      } else if (info.desert > 0.16) {
        density = 0.06;
        if (r < density) species = rng() < 0.5 ? 'cactus' : 'deadTree';
      } else {
        density = clamp(0.035 + info.forest * 0.52 + (info.slope < 0.16 ? 0.03 : 0), 0.025, 0.56);
        if (info.h > 55) density *= 0.55;
        if (r < density) {
          const t = rng();
          if (info.forest > 0.4) species = t < 0.54 ? 'pine' : (t < 0.93 ? 'broadleaf' : 'deadTree');
          else species = t < 0.36 ? 'pine' : (t < 0.9 ? 'broadleaf' : 'deadTree');
        }
      }
      if (!species) continue;
      const scale = (species === 'cactus' ? 0.7 : 0.72) + rng() * (species === 'cactus' ? 0.45 : 0.62);
      const yaw = rng() * Math.PI * 2;
      // Compensate for slope so trunks don't float.
      push(species, x, info.h - 0.08, z, yaw, scale);
      const meta = META[species];
      const trunkR = (meta.trunkR || 0.4) * scale;
      this.collisionWorld.addCircle(x, z, trunkR * 0.82, 'tree', { damage: 0.45 });
      if (!meta.noWinch) {
        this.anchors.push({
          id: 'tree_' + ix + '_' + iz + '_' + i, type: 'tree', label: meta.label, x, z, y: info.h,
          radius: Math.max(0.36, trunkR * 0.9), height: Math.min(1.8, 1.0 + (meta.height || 7) * scale * 0.08),
        });
      }
    }

    // ---------------- Rocks / boulders ----------------
    for (let i = 0; i < 210; i++) {
      const x = x0 + TILE / 2 + (rng() - 0.5) * (TILE - 6);
      const z = z0 + TILE / 2 + (rng() - 0.5) * (TILE - 6);
      const info = this.terrain.scatterInfo(x, z);
      if (info.waterDepth > 0.1 || info.slope > 0.74) continue;
      if (this._excluded(x, z, 1)) continue;
      if (!this._clearOfRoads(x, z, 2.2)) continue;
      if (this._blockedByStructure(x, z, 0.9, true)) continue;
      let dens = 0.2;
      if (info.desert > 0.35) dens = 0.62; else if (info.snow > 0.4) dens = 0.42; else if (info.h > 55) dens = 0.42;
      else if (info.forest > 0.4) dens = 0.22; else if (info.swamp > 0.4) dens = 0.07; else if (info.mud > 0.4) dens = 0.16;
      if (rng() > dens) continue;
      const variant = (rng() * 4) | 0;
      const scale = 0.35 + Math.pow(rng(), 1.9) * (info.desert > 0.35 ? 2.5 : 1.75);
      const sx = 0.8 + rng() * 0.55, sy = 0.65 + rng() * 0.5;
      const yaw = rng() * Math.PI * 2;
      const species = 'rock' + variant;
      push(species, x, info.h - 0.12 * scale, z, yaw, scale, sx, sy);
      if (scale > 0.72) {
        const r = 0.74 * scale * sx;
        this.collisionWorld.addCircle(x, z, r, 'rock', { damage: 0.7 });
        this.anchors.push({
          id: 'rock_' + ix + '_' + iz + '_' + i, type: 'rock', label: 'Boulder', x, z, y: info.h,
          radius: Math.max(0.5, r), height: 0.55 * scale * sy + 0.15,
        });
      }
    }

    // ---------------- Bushes & reeds ----------------
    for (let i = 0; i < 340; i++) {
      const x = x0 + TILE / 2 + (rng() - 0.5) * (TILE - 4);
      const z = z0 + TILE / 2 + (rng() - 0.5) * (TILE - 4);
      const info = this.terrain.scatterInfo(x, z);
      if (info.waterDepth > 0.08 || info.slope > 0.55 || info.h > 95) continue;
      if (this._excluded(x, z, 0)) continue;
      if (!this._clearOfRoads(x, z, 1.4)) continue;
      if (this._blockedByStructure(x, z, 0.4, false)) continue;
      const r = rng();
      let species, dens;
      if (info.desert > 0.38) { species = 'dryBush'; dens = 0.32; }
      else if (info.snow > 0.42) { species = 'snowBush'; dens = 0.16; }
      else if (info.swamp > 0.4) { species = 'bush'; dens = 0.3; }
      else if (info.mud > 0.45) { species = rng() < 0.5 ? 'bush' : 'reeds'; dens = 0.34; }
      else if (info.forest > 0.4) { species = 'bush'; dens = 0.32; }
      else { species = 'bush'; dens = 0.18; }
      if (r > dens) continue;
      push(species, x, info.h - 0.04, z, rng() * 6.28, 0.55 + rng() * 0.9);
    }
    // Reeds along water edges / swamp.
    for (let i = 0; i < 150; i++) {
      const x = x0 + TILE / 2 + (rng() - 0.5) * (TILE - 6);
      const z = z0 + TILE / 2 + (rng() - 0.5) * (TILE - 6);
      const info = this.terrain.scatterInfo(x, z);
      if (info.waterDepth < -0.35 || info.waterDepth > 0.65) continue;
      if (info.swamp < 0.2 && info.waterDepth < 0.02) continue;
      if (info.mud < 0.25 && info.waterDepth < 0.0) continue;
      if (this._excluded(x, z, 0)) continue;
      if (!this._clearOfRoads(x, z, 1.6)) continue;
      if (rng() > (info.swamp > 0.35 ? 0.65 : 0.35)) continue;
      push('reeds', x, Math.max(info.h, this.terrain.waterLevel - 0.15), z, rng() * 6.28, 0.75 + rng() * 0.75);
    }

    // Build instanced meshes.
    if (!buckets.size) return null;
    const tileGroup = new THREE.Group();
    tileGroup.position.set(0, 0, 0);
    const dummy = new THREE.Object3D();
    let triCount = 0;
    for (const [species, b] of buckets) {
      const geo = this.species[species]; if (!geo) continue;
      const mat = species.startsWith('rock') ? this.rockMat : this.leafMat;
      const im = new THREE.InstancedMesh(geo, mat, b.matrices.length);
      for (let i = 0; i < b.matrices.length; i++) {
        im.setMatrixAt(i, b.matrices[i]);
        im.setColorAt(i, b.colors[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      const cast = !(species === 'bush' || species === 'dryBush' || species === 'snowBush' || species === 'reeds' || species === 'cactus');
      im.castShadow = cast;
      im.receiveShadow = true;
      im.frustumCulled = true;
      im.computeBoundingSphere();
      tileGroup.add(im);
      triCount += (geo.attributes.position.count / 3) * b.matrices.length;
    }
    this.group.add(tileGroup);
    return { ix, iz, cx, cz, group: tileGroup, tris: triCount };
  }

  update(focusPos, camera) {
    // Distance cull whole tiles outside visibility range.
    const camX = camera ? camera.position.x : focusPos.x, camZ = camera ? camera.position.z : focusPos.z;
    if (Math.abs(camX - this._lastFocus.x) < 12 && Math.abs(camZ - this._lastFocus.y) < 12) return;
    this._lastFocus.set(camX, camZ);
    const r2 = this.visibleRadius * this.visibleRadius;
    for (const t of this.tiles) {
      const dx = t.cx - camX, dz = t.cz - camZ;
      t.group.visible = (dx * dx + dz * dz) < r2;
    }
  }
}
