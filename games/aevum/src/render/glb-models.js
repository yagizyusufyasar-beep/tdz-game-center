// Aevum - generated 3D building models (2026-11-17). Buildings of every age drawn from GLB files (Seedream concept ->
// Meshy 3D -> shrunk offline to ~7k triangles with a small 256px texture, see aevum-3d-deneme/kucult-doku.mjs)
// instead of the procedural models. View only: nothing here touches the simulation.
// An era's files load in the background the first time a building of that era is drawn; until a model is ready (or if
// it fails) the procedural model is drawn, and EntityView rebuilds the building once it arrives (glbVersion()).
// Team colour: the models carry a blue banner / roof cloth; texture pixels of that saturated blue are repainted per
// player colour (one texture copy per model and colour). Off switch for A/B: ?glb=0 in the URL.
import { CPU2D } from './cpu2d.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrls, cdnFailed } from '../cdn.js';

// the types that have a model, per era (files: assets/models/<era>/<type>.glb). Each age's buildings evolve from the
// previous age's model. Pasture (live sheep), farm, rails and the station stay procedural; ships and the dock: see loadSea.
const BASE = ['towncenter', 'house', 'barracks', 'storage', 'lumbercamp', 'minecamp'];
const B1 = BASE.concat(['archery', 'stable', 'blacksmith', 'market', 'tower', 'temple']);
const B2 = B1.concat(['university', 'castle', 'siege']);
const B3 = B2.concat(['academy', 'bank', 'towercannon']);
// walls and gates (from the Bronze Age): a one-tile wall piece, a small tower for corners / junctions / ends and the
// gatehouse of a 3-wide gate; each is stretched to the game's wall dimensions (addGlbPiece)
const WALLS = ['wallseg', 'wallpost', 'gatehouse'];
// the pasture (an empty pen: the game's own sheep walk in it) in every age, the farm's middle building from the Bronze Age
const FILES = { 0: BASE.concat(['pasture', 'temple']),   /* (2026-11-21: the temple opens in the Stone Age) */ 1: B1.concat(WALLS, ['pasture', 'farmmill']), 2: B2.concat(WALLS, ['pasture', 'farmmill']),
  3: B3.concat(WALLS, ['pasture', 'farmmill']), 4: B3.concat(['factory'], WALLS, ['pasture', 'farmmill']) };
const PIECE = { wallseg: 1, wallpost: 1, gatehouse: 1 };
// which horizontal axis of a piece's file runs along the wall line ('z': turned a quarter round on load);
// default: the longer one (a gatehouse); per-file overrides where the piece is about as long as it is thick
const RUN_Z = {};
// (2026-11-20: the host's free monthly bandwidth ran out, the models were most of it) on the live site the models come
// from jsDelivr, pinned to the asset commit (src/cdn.js ASSET_PIN); a file the CDN cannot give comes from the host.
function loadGlb(rel, ok, fail) {
  const urls = assetUrls('models/' + rel);
  if (urls.length < 2) { loader.load(urls[0], ok, undefined, fail); return; }
  loader.load(urls[0], ok, undefined, () => { cdnFailed(); loader.load(urls[1], ok, undefined, fail); });
}
const ERA_STARTED = new Set(), ERA_DONE = new Set(), WANTED = new Set();   // (WANTED: eras a building asked for)
let loader = null;

const GEO = new Map();        // 'era|type' -> { geo, img (texture source) | null, blue (team-colour mask) }
// (perf 2026-12-14) the model keys a building's build looked up (glbTrack): while its era is still loading, a building
// is made again only when one of these arrives, not for every file of the era (it was ~19 rebuilds of every building).
// GEO only ever grows, so the number of those keys present tells whether the same build would come out.
let TRACK = null;
const geoHas = (key) => { if (TRACK) TRACK.add(key); return GEO.has(key); };
const geoGet = (key) => { if (TRACK) TRACK.add(key); return GEO.get(key); };
export function glbTrack(set) { TRACK = set || null; }
export function glbHaveCount(set) { let n = 0; for (const key of set) if (GEO.has(key)) n++; return n; }
const MATS = new Map();       // 'era|type|color' -> material (texture repainted in that player's colour)
const VC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 });   // untextured files
// (owner 2026-12-11) the renderer's fog-of-war patch, applied to every model material so they darken in the fog
let FOW = null;
const fowMat = (m) => { if (FOW && m && !m.userData.fow) { m.userData.fow = 1; FOW(m); } return m; };
export function setFowPatch(fn) { FOW = fn; fowMat(VC_MAT); for (const m of MATS.values()) fowMat(m); }
let version = 0;
// >= 0 while the main menu's background village is the game on screen: the age it stands in (see loadGlbModels)
let menuAge = -1, menuT = 0;
const MENU_NEXT_MS = 2500;

function enabled() {
  try { return !(typeof location !== 'undefined' && /[?&]glb=0\b/.test(location.search)); } catch (err) { return true; }
}

// the banner blue: saturated, fairly bright, hue 200-245 (sRGB 0..1); the dull blue-grey slate roofs stay as they are
function isTeamBlue(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx > 0 ? (mx - mn) / mx : 0;
  if (sat <= .55 || mx <= .45 || b !== mx) return false;
  const d = mx - mn; let h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360;
  return h > 200 && h < 245;
}

// plain float, non-indexed copy of a (possibly quantized / meshopt) primitive, with the node transform applied
// an attribute read straight from its array through the index (what toNonIndexed() + getX() return, the same
// denormalized values as doubles, without the copy and a call per value); null for an interleaved one
function flat(A, idx, n) {
  if (!A) return null;
  const il = !!A.isInterleavedBufferAttribute, a = il ? A.data.array : A.array, s = A.itemSize, out = new Float64Array(n * s);
  const st = il ? A.data.stride : s, off = il ? A.offset : 0;
  let k = 1, lo = -Infinity;
  if (A.normalized) {
    if (a instanceof Uint32Array) k = 4294967295; else if (a instanceof Uint16Array) k = 65535; else if (a instanceof Uint8Array) k = 255;
    else if (a instanceof Int32Array) { k = 2147483647; lo = -1; } else if (a instanceof Int16Array) { k = 32767; lo = -1; } else if (a instanceof Int8Array) { k = 127; lo = -1; }
  }
  for (let i = 0; i < n; i++) {
    const v = (idx ? idx[i] : i) * st + off, o = i * s;
    for (let c = 0; c < s; c++) out[o + c] = k === 1 ? a[v + c] : Math.max(a[v + c] / k, lo);
  }
  return out;
}
function plainGeo(mesh) {
  mesh.updateWorldMatrix(true, false);
  const G = mesh.geometry, ix = G.index ? G.index.array : null, n0 = ix ? G.index.count : G.attributes.position.count;
  const fp = flat(G.attributes.position, ix, n0), fc = flat(G.attributes.color, ix, n0), fu = flat(G.attributes.uv, ix, n0);
  if (fp !== undefined && fc !== undefined && fu !== undefined) {
    const e = mesh.matrixWorld.elements, cs = G.attributes.color ? G.attributes.color.itemSize : 0;
    const pos = new Float32Array(n0 * 3), col = fc ? new Float32Array(n0 * 3) : null, uv = fu ? new Float32Array(n0 * 2) : null;
    for (let i = 0; i < n0; i++) {
      const x = fp[i * 3], y = fp[i * 3 + 1], z = fp[i * 3 + 2], w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      pos[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      pos[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      pos[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      if (col) { col[i * 3] = fc[i * cs]; col[i * 3 + 1] = fc[i * cs + 1]; col[i * 3 + 2] = fc[i * cs + 2]; }
      if (uv) { uv[i * 2] = fu[i * 2]; uv[i * 2 + 1] = fu[i * 2 + 1]; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }
  // (interleaved attributes: the general path)
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const n = src.attributes.position.count, pos = new Float32Array(n * 3);
  const P = src.attributes.position, C = src.attributes.color, UV = src.attributes.uv, e = mesh.matrixWorld.elements;
  const col = C ? new Float32Array(n * 3) : null, uv = UV ? new Float32Array(n * 2) : null;
  for (let i = 0; i < n; i++) {
    // (Vector3.applyMatrix4 inlined: the same arithmetic, without a call per vertex)
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    pos[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    pos[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    pos[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    if (col) { col[i * 3] = C.getX(i); col[i * 3 + 1] = C.getY(i); col[i * 3 + 2] = C.getZ(i); }
    if (uv) { uv[i * 2] = UV.getX(i); uv[i * 2 + 1] = UV.getY(i); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// one geometry per file: footprint centred on the origin, base on y = 0, longest side 1 (scaled at use);
// wall pieces become a unit box with the wall line along x
// (in three steps, each its own task through prepLater: copy, shape, team mask; done(result or null))
function prepare(scene, piece, key, done) {
  let mesh = null; scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });   // (the shrunk files hold one primitive)
  if (!mesh) return done(null);
  const geo = plainGeo(mesh), map = mesh.material && mesh.material.map;
  // The split part already uses the tower's unit footprint, centred on its
  // carriage. Recentring or fitting it independently would lose that pivot.
  if (mesh.userData.towerCannon) {
    geo.computeVertexNormals(); geo.computeBoundingBox();
    return done({ geo, rig: mesh.userData.towerCannon, img: map.image, map, blue: null });
  }
  // Retain the combined bounds for fitting, picking and health bars.
  if (mesh.userData.towerHeight) geo.userData.towerHeight = mesh.userData.towerHeight;
  prepLater(() => {
    try { prepShape(geo, piece, key); } catch (err) { console.warn('[glb] prepare failed', key, err); return done(null); }
    prepLater(() => {
      try { done(prepMask(geo, map)); } catch (err) { console.warn('[glb] prepare failed', key, err); done(null); }
    }, true);
  }, true);
}
// a wall piece's file can stand a few degrees turned (the Middle Age gatehouse: its left tower sat a fifth of a tile in
// front of the wall line and its right one behind it, owner 2026-11-18): turn it so its footprint's bounding box is the
// smallest (its sides then run along the axes) before it is stretched to the wall's box
function footArea(p, a) {
  const c = Math.cos(a), s = Math.sin(a);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] * c + p[i + 2] * s, z = -p[i] * s + p[i + 2] * c;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return (x1 - x0) * (z1 - z0);
}
function deskew(geo) {
  const p = geo.attributes.position.array, D = Math.PI / 180;
  let best = 0, bestA = footArea(p, 0);
  for (let d = -15; d <= 15; d++) { const A = footArea(p, d * D); if (A < bestA - 1e-9) { bestA = A; best = d * D; } }
  const c0 = best;
  for (let d = -10; d <= 10; d++) { const a = c0 + d * .1 * D, A = footArea(p, a); if (A < bestA - 1e-9) { bestA = A; best = a; } }
  if (Math.abs(best) > .3 * D) geo.rotateY(best);   // (a fraction of a degree: left as it is)
  return best;
}
// a unit-box piece whose faces still run at a slant (the Middle and Gunpowder Age gatehouses: their whole front ran
// askew between the towers, owner 2026-12-22): shear it until its front / back faces run along the line and its side
// faces across it. The slant is read off the faces themselves (the area-weighted median), not off the outline.
function squareUp(geo) {
  const p = geo.attributes.position.array, ix = geo.index ? geo.index.array : null, n = ix ? ix.length : p.length / 3;
  const slant = (a, b) => {   // d(axis a) / d(axis b) of the faces that look along a
    const v = []; let T = 0;
    for (let i = 0; i < n; i += 3) {
      const A = (ix ? ix[i] : i) * 3, B = (ix ? ix[i + 1] : i + 1) * 3, C = (ix ? ix[i + 2] : i + 2) * 3;
      const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
      const N = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], S = Math.hypot(N[0], N[1], N[2]);
      if (S > 0 && Math.abs(N[a]) > .75 * S) { v.push([-N[b] / N[a], S]); T += S; }
    }
    v.sort((q, r) => q[0] - r[0]);
    let sum = 0; for (const q of v) { sum += q[1]; if (sum >= T / 2) return q[0]; }
    return 0;
  };
  for (let k = 0; k < 4; k++) for (const [a, b] of [[2, 0], [0, 2]]) {
    const m = slant(a, b); if (Math.abs(m) < .004) continue;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.length; i += 3) { const v = p[i + a] - m * p[i + b]; p[i + a] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    const f = 1 / (hi - lo || 1), o = (lo + hi) / 2;
    for (let i = 0; i < p.length; i += 3) p[i + a] = (p[i + a] - o) * f;
  }
  geo.attributes.position.needsUpdate = true;
}
// then its two towers and the bridge between them are put on one centre line (one tower stood in front of the wall and
// the other behind it): each part is moved along the depth, the towers made equally deep, the bridge GATE_BODY of that
const GATE_IN = .235, GATE_BODY = .66;
const GATE_STONE = { 2: [.65, .974], 3: [.807, .434] };   // (plain light stone on the texture)
const GATE_DARK = [[.72, .77, .69, .775], [.09, .165, .61, .82], [.835, .89, .475, .515], [.8, .86, .03, .055], [.84, .865, .955, .975], [.238, .262, .53, .565]];   // (u0, u1, v0, v1)
function lineUp(geo, era) {
  const p = geo.attributes.position.array, n = p.length / 9, ids = new Uint8Array(n), side = new Uint8Array(n);
  let top = 0;   // (the bridge's battlements: what reaches above them is a tower's, eaves and all)
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < .12 && p[i + 1] > top) top = p[i + 1];
  for (let t = 0, i = 0; t < n; t++, i += 9) {
    const a = p[i], b = p[i + 3], c = p[i + 6], m = (a + b + c) / 3;
    const ux = b - a, uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = c - a, vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    side[t] = Math.abs(nx) > .7 * Math.hypot(nx, ny, nz) && Math.abs(m) > .2 && Math.abs(m) < .32 && nx * m < 0 ? 1 : 0;   // a tower's face toward the opening
    const tower = Math.min(Math.abs(a), Math.abs(b), Math.abs(c)) > GATE_IN || Math.max(p[i + 1], p[i + 4], p[i + 7]) > top + .015 && Math.abs(m) > .12 || side[t] && Math.abs(m) > .225;
    ids[t] = !tower ? 1 : m > 0 ? 2 : 0;
  }
  const zs = [[], [], []];
  for (let t = 0; t < n; t++) for (let j = t * 9; j < t * 9 + 9; j += 3) if (ids[t] === 1 ? p[j + 1] > .55 && Math.abs(p[j]) < .2 : p[j + 1] < .4) zs[ids[t]].push(p[j + 2]);
  if (zs.some((z) => z.length < 6)) return;
  const fit = zs.map((z, k) => { z.sort((q, r) => q - r); const lo = z[(z.length * .02) | 0], hi = z[(z.length * .98) | 0]; return [(lo + hi) / 2, (k === 1 ? GATE_BODY : 1) / (hi - lo || 1)]; });
  for (let t = 0; t < n; t++) { const [m, f] = fit[ids[t]]; for (let j = t * 9 + 2; j < t * 9 + 9; j += 3) p[j] = (p[j] - m) * f; }
  // the Gunpowder model has a torn-off piece of the portcullis standing across its opening: taken out (it lies in one plane)
  if (era === 3) for (let i = 0; i < p.length; i += 9) {
    let grate = true;
    for (let j = i; j < i + 9; j += 3) if (p[j] < -.02 || p[j] > .15 || p[j + 1] > .27 || Math.abs(p[j + 2] - (1.65 * p[j] - .115)) > .06) grate = false;
    if (grate) for (let k = 3; k < 9; k++) p[i + k] = p[i + k % 3];
  }
  // (its left tower also has pitch-black scraps of texture on the face the bridge used to hide: plain stone instead)
  const uv = geo.attributes.uv;
  if (era === 3 && uv) for (let t = 0; t < n; t++) {
    if (ids[t] || !side[t]) continue;
    const u = (uv.getX(t * 3) + uv.getX(t * 3 + 1) + uv.getX(t * 3 + 2)) / 3, v = (uv.getY(t * 3) + uv.getY(t * 3 + 1) + uv.getY(t * 3 + 2)) / 3;
    if (GATE_DARK.some(([a, b, c, d]) => u > a && u < b && v > c && v < d)) for (let k = 0; k < 3; k++) uv.setXY(t * 3 + k, ...GATE_STONE[3]);
  }
  // where the bridge used to meet a tower its inner face has a hole: that face is laid once more, mirrored, a hair behind
  // (and a plain wall of the same stone behind both, for the last chinks)
  const add = [], back = [];
  for (let t = 0; t < n; t++) if (ids[t] !== 1 && side[t]) add.push(t);
  for (const k of [0, 2]) {
    const own = add.filter((t) => ids[t] === k); if (!own.length) continue;
    const xs = own.map((t) => (p[t * 9] + p[t * 9 + 3] + p[t * 9 + 6]) / 3).sort((q, r) => q - r), s = k ? 1 : -1, x = xs[xs.length >> 1] + s * .02;
    const area = (t) => Math.abs((p[t * 9 + 4] - p[t * 9 + 1]) * (p[t * 9 + 8] - p[t * 9 + 2]) - (p[t * 9 + 5] - p[t * 9 + 2]) * (p[t * 9 + 7] - p[t * 9 + 1]));
    const big = own.reduce((q, t) => (area(t) > area(q) ? t : q)), a = [x, 0, -.42 * s], b = [x, 0, .42 * s], c = [x, top, .42 * s], d = [x, top, -.42 * s];
    back.push([big, [a, b, c]], [big, [a, c, d]]);
  }
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name], w = a.itemSize; if (a.isInterleavedBufferAttribute) continue;
    const old = n * 3 * w, out = new a.array.constructor(old + (add.length + back.length) * 3 * w), mid = old + add.length * 3 * w; out.set(a.array.subarray(0, old));
    add.forEach((t, q) => { for (let v = 0; v < 3; v++) for (let k = 0; k < w; k++) out[old + (q * 3 + v) * w + k] = a.array[(t * 3 + (v ? 3 - v : 0)) * w + k]; });
    if (name === 'position') for (let i = old; i < mid; i += 3) { out[i + 2] = -out[i + 2]; out[i] += out[i] > 0 ? .004 : -.004; }
    back.forEach(([t, vs], q) => { for (let v = 0; v < 3; v++) for (let k = 0; k < w; k++) out[mid + (q * 3 + v) * w + k] = name === 'position' ? vs[v][k] : name === 'uv' ? GATE_STONE[era][k] : (a.array[t * 3 * w + k] + a.array[(t * 3 + 1) * w + k] + a.array[(t * 3 + 2) * w + k]) / 3; });
    geo.setAttribute(name, new THREE.BufferAttribute(out, w, a.normalized));
  }
}
function prepShape(geo, piece, key) {
  // (gatehouses from the Middle Age on only: the Bronze Age gate and every wall piece were fine as they were, owner)
  const square = piece && /^[2-9]\|gatehouse$/.test(key);
  if (square) deskew(geo);
  geo.computeBoundingBox();
  const b = geo.boundingBox, side = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) || 1;
  geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  geo.scale(1 / side, 1 / side, 1 / side);
  if (piece) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox, runZ = key in RUN_Z ? RUN_Z[key] : (bb.max.z - bb.min.z) > (bb.max.x - bb.min.x);
    if (runZ) geo.rotateY(Math.PI / 2);
    geo.computeBoundingBox();
    const q = geo.boundingBox;
    geo.scale(1 / (q.max.x - q.min.x || 1), 1 / (q.max.y - q.min.y || 1), 1 / (q.max.z - q.min.z || 1));
    if (square) squareUp(geo);
    if (/^[23]\|gatehouse$/.test(key) && !geo.index) lineUp(geo, +key[0]);
  }
  geo.computeVertexNormals();   // non-indexed: flat normals per face
  geo.computeBoundingBox();
  if (geo.userData.towerHeight) geo.boundingBox.max.y = geo.userData.towerHeight;
}
function detectChimneys(geo) {
  const p = geo && geo.attributes && geo.attributes.position && geo.attributes.position.array;
  const H = geo && geo.boundingBox ? geo.boundingBox.max.y : 0;
  if (!p || !(H > .15)) return null;
  const cut = H * .86, cl = [];
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]; if (y < cut) continue;
    const x = p[i], z = p[i + 2];
    let hit = null;
    for (let j = 0; j < cl.length; j++) {
      const c = cl[j], dx = x - c.sx / c.n, dz = z - c.sz / c.n;
      if (dx * dx + dz * dz < .14 * .14) { hit = c; break; }
    }
    if (hit) { hit.sx += x; hit.sz += z; hit.n++; if (y > hit.my) hit.my = y; }
    else if (cl.length < 16) cl.push({ sx: x, sz: z, n: 1, my: y });
  }
  cl.sort((a, b) => b.my - a.my || b.n - a.n);
  const out = [];
  for (const c of cl) {
    if (c.n < 4) continue;
    const cx = c.sx / c.n, cz = c.sz / c.n;
    let dup = false;
    for (let i = 0; i < out.length; i += 3) if ((cx - out[i]) ** 2 + (cz - out[i + 2]) ** 2 < .12 * .12) { dup = true; break; }
    if (dup) continue;
    out.push(cx, c.my + .03, cz);
    if (out.length >= 6) break;
  }
  if (!out.length && cl.length) out.push(cl[0].sx / cl[0].n, H + .03, cl[0].sz / cl[0].n);
  return out.length ? out : null;
}
function prepMask(geo, map) {
  const r = { geo, img: null, blue: null, map: null };
  if (map && map.image) {
    // texture: keep its pixels on a canvas so each player can get a repainted copy
    const im = map.image, w = im.width, h = im.height;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    const data = cx.getImageData(0, 0, w, h), px = data.data, idx = [];
    // (the exact test runs only where blue is the brightest channel and bright enough: most pixels skip it)
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      const R = px[j], G = px[j + 1], B = px[j + 2];
      if (B < R || B < G || B <= 114) continue;
      if (isTeamBlue(R / 255, G / 255, B / 255)) idx.push(i);
    }
    r.img = data; r.blue = idx.length ? Int32Array.from(idx) : null; r.map = map; r.flipY = map.flipY;
  } else if (geo.attributes.color) {
    // untextured (vertex-coloured) file: mark the team-colour vertices
    const c = geo.attributes.color.array, n = c.length / 3, idx = [], s = new THREE.Color();
    for (let i = 0; i < n; i++) {
      s.setRGB(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], THREE.LinearSRGBColorSpace);
      const f = (x) => x <= .0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - .055;
      if (isTeamBlue(f(s.r), f(s.g), f(s.b))) idx.push(i);
    }
    r.blue = idx.length ? Int32Array.from(idx) : null;
  }
  return r;
}

// Files that arrive together are prepared one per task (2026-11-18: an era loading in the background made
// 50-230 ms main-thread stalls mid-match when several models were prepared back to back in one task)
const PREP_Q = [];
let prepBusy = false;
function prepLater(job, next) {   // (next: right after the running job, so a started model finishes first)
  if (next) PREP_Q.unshift(job); else PREP_Q.push(job);
  if (!prepBusy) { prepBusy = true; setTimeout(prepPump, 0); }
}
function prepPump() {
  const job = PREP_Q.shift();
  if (job) job();
  if (PREP_Q.length) setTimeout(prepPump, 0); else prepBusy = false;
}

// A prepared model is drawn once into a 1x1 target on a later frame (one model a frame), so its geometry, texture
// and shader are on the GPU before a building first uses it (2026-11-18: an age-up's first frame was 75 ms, half of
// it these first uploads). Nothing on screen changes.
// (drawn to the canvas through a 1x1 viewport right before the frame's own render, which clears it: the same light
// set-up and haze as the game scene, so the same shader program is compiled; one shared material, never disposed, keeps it)
const WARM_Q = [];
const WARMED = new Set();
let warmCols = [];
let warmScene = null, warmCam = null, warmStd = null, warmSun = null;
const _vp = new THREE.Vector4();
function queueWarm(key, r) {
  if (!r) return;
  if (warmCols.length) {
    if (r.blue) {
      for (let i = 0; i < warmCols.length; i++) {
        const col = warmCols[i], wk = key + '|' + col;
        if (!WARMED.has(wk)) { WARMED.add(wk); WARM_Q.push({ key, r, col }); }
      }
    } else {
      const col = warmCols[0], wk = key + '|n';
      if (!WARMED.has(wk)) { WARMED.add(wk); WARM_Q.push({ key, r, col }); }
    }
  } else {
    const wk = key + '|raw';
    if (!WARMED.has(wk)) { WARMED.add(wk); WARM_Q.push({ key, r, col: null }); }
  }
}
export function glbWarmColors(cols) {
  warmCols = [...new Set((cols || []).map(c => c & 0xffffff))];
  for (const [key, r] of GEO) queueWarm(key, r);
}
export function glbWarm(renderer, fog = null, shadows = true) {
  const it = WARM_Q.shift();
  if (!it || !renderer) return;
  const r = it.r;
  if (!warmScene) {
    warmScene = new THREE.Scene(); warmCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
    const sun = warmSun = new THREE.DirectionalLight(0xffffff, 1);
    warmScene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1), sun, sun.target);
    warmStd = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0 });
  }
  warmScene.fog = fog; warmSun.castShadow = shadows;
  let geo = r.geo, mat = VC_MAT;
  if (it.col != null && GEO.has(it.key)) {
    const L = look(it.key, it.col);
    geo = L.geo; mat = L.mat;
  } else if (r.img) {
    mat = warmStd; if (mat.map !== r.map) { mat.map = r.map; mat.needsUpdate = !mat.userData.mapped; mat.userData.mapped = true; }
  }
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.receiveShadow = true;
  warmScene.add(m);
  const sh = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
  renderer.getViewport(_vp); renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  renderer.setViewport(0, 0, 1, 1);
  try { renderer.render(warmScene, warmCam); }
  finally { renderer.setViewport(_vp); renderer.shadowMap.autoUpdate = sh; renderer.shadowMap.needsUpdate = need; warmScene.remove(m); }
}

// Both players start with a town center. The AI can lay down a blacksmith
// immediately. Share these requests with the full era, even on a fast click.
const villageFiles = ['towncenter', 'blacksmith'];
const started = new Set(), settled = new Set();
export function villageSettled() {
  return !enabled() || villageFiles.every(type => settled.has('1|' + type));
}
export function loadVillage() {
  loadEra(1, true, villageFiles);
}
// A normal era request includes any remaining files after the village subset.
export function loadEra(era, pre, subset) {
  era = era | 0;
  if (!FILES[era] || !enabled()) return;
  // (the menu's village is not a match: what it draws starts no age-up head start, see loadGlbModels)
  if (!pre && menuAge < 0 && !WANTED.has(era)) { WANTED.add(era); if (ERA_DONE.has(era)) loadEra(era + 1, true); }
  if (ERA_STARTED.has(era)) return;
  if (!subset) ERA_STARTED.add(era);
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  // once an era a building asked for is in (or failed), the next one (only that one) starts loading in the background, so an age-up finds its models ready
  const finish = () => {
    if (!FILES[era].every(type => settled.has(era + '|' + type))) return;
    ERA_DONE.add(era); version++;
    if (menuAge >= 0) menuLater();
    else if (WANTED.has(era)) setTimeout(() => { if (menuAge < 0) loadEra(era + 1, true); else menuLater(); }, 1500);
  };
  for (const type of subset || FILES[era]) {
    const key = era + '|' + type;
    if (started.has(key)) continue;
    started.add(key);
    const settle = () => { settled.add(key); finish(); };
    loadGlb(era + '/' + type + '.glb', (gltf) => prepLater(() => {
      const fin = (r) => {
        if (r) {
          if (type === 'factory' || type === 'blacksmith' || (type === 'house' && era >= 4)) r.chim = detectChimneys(r.geo);
          GEO.set(key, r); version++; queueWarm(key, r);
        }
        settle();
      };
      try { prepare(gltf.scene, PIECE[type], era + '|' + type, fin); }
      catch (err) { console.warn('[glb] prepare failed', era, type, err); settle(); }
    }), (err) => { console.warn('[glb] load failed', era, type, err && err.message); settle(); });
  }
}
export function loadBuildingEra(era, type) {
  if (menuAge === 1 && era === 1 && villageFiles.includes(type)) loadVillage();
  else loadEra(era);
}
// an era's files have all arrived (or failed): a building can be drawn in it without waiting any longer
export function eraSettled(era, type) {
  // A complete village model doesn't need rebuilding for every other file.
  return ERA_DONE.has(era | 0) || !enabled() ||
    (era === 1 && villageFiles.includes(type) && settled.has('1|' + type));
}
// A game was put on screen (EntityView.setGame). Its buildings ask for their own era when they are drawn (loadEra),
// so nothing is loaded blindly here (it used to be the Stone Age's 8 files, also for a match or a menu that never
// shows them).
// age == null: a match. Every era one of its buildings asks for starts the next one as a head start for the age-up,
//   as before (the eras a previous match asked for are forgotten, so this match's own buildings start that chain).
// age: the main menu's background village, standing in that age. First only what it shows; when that is in and the
//   menu has been idle for a moment, the eras a match will most likely want, one after the other: the Stone Age (the
//   usual start), then the age after the village's. (The menu used to fetch and prepare these 45 models, 14.6 MB,
//   all at once while the player was waiting for it.)
export function loadGlbModels(age) {
  if (age == null) { menuAge = -1; WANTED.clear(); return; }
  menuAge = Math.max(0, age | 0);
  menuLater();
}
function menuLater() {
  if (menuAge < 0 || menuT) return;
  menuT = setTimeout(() => {
    const go = () => { menuT = 0; menuNext(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 4000 }); else go();
  }, MENU_NEXT_MS);
}
function menuNext() {
  if (menuAge < 0) return;
  for (const era of [menuAge, 0, menuAge + 1]) {
    if (!FILES[era] || ERA_DONE.has(era)) continue;
    if (!ERA_STARTED.has(era)) loadEra(era, true);
    return;   // (one era at a time: its last file calls menuLater again)
  }
}
export function glbVersion() { return version; }
export function hasGlb(type, era) { return geoHas((era | 0) + '|' + type); }
// this type has (or will have) a model in this era
export function glbPlanned(type, era) {
  const f = FILES[era | 0];
  if (type === 'wall' || type === 'gate') type = 'wallseg';
  else if (type === 'farm') type = 'farmmill';
  return !!f && f.includes(type) && enabled();
}

// (warm.js) a textured model's material, before any model has arrived
export function lookSample() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return fowMat(new THREE.MeshStandardMaterial({ map: t, roughness: .9, metalness: 0 }));
}

// geometry + material for one model in one player's colour (cached per model and colour)
const VC_GEO = new Map();
function look(key, color) {
  const base = GEO.get(key), k = key + '|' + color;
  if (base.img) {
    let m = MATS.get(k);
    if (!m) {
      let tex = base.map;
      if (base.blue) {
        const { width: w, height: h } = base.img, out = new ImageData(new Uint8ClampedArray(base.img.data), w, h), px = out.data;
        const tc = new THREE.Color(color).convertLinearToSRGB(), bi = base.blue;
        for (let idx = 0; idx < bi.length; idx++) {
          const o = bi[idx] << 2;
          const l = Math.max(.78, Math.min(1.3, (px[o] + px[o + 1] + px[o + 2]) / 3 / 140));   // keep the cloth's shading
          px[o] = Math.min(255, tc.r * 255 * l); px[o + 1] = Math.min(255, tc.g * 255 * l); px[o + 2] = Math.min(255, tc.b * 255 * l);
        }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d', CPU2D).putImageData(out, 0, 0);
        tex = new THREE.CanvasTexture(cv);
        tex.flipY = base.flipY; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      }
      m = fowMat(new THREE.MeshStandardMaterial({ map: tex, roughness: .9, metalness: 0 }));
      MATS.set(k, m);
    }
    return { geo: base.geo, mat: m };
  }
  let g = VC_GEO.get(k);
  if (!g) {
    g = base.geo.clone();
    if (base.blue && g.attributes.color) {
      const col = g.attributes.color.array, tc = new THREE.Color(color), bi = base.blue;
      for (let idx = 0; idx < bi.length; idx++) {
        const o = bi[idx] * 3;
        const s = Math.max(.68, Math.min(1.3, (col[o] + col[o + 1] + col[o + 2]) / 3 / .25));
        col[o] = tc.r * s; col[o + 1] = tc.g * s; col[o + 2] = tc.b * s;
      }
    }
    VC_GEO.set(k, g);
  }
  return { geo: g, mat: VC_MAT };
}

// Iron and wood only. Share one untreated texture and material across teams.
export function glbTowerCannon(era) {
  const key = era + '|towercannon', base = geoGet(key);
  if (!base?.rig) return null;
  return base.part || (base.part = { ...look(key, 0), rig: base.rig });
}

// add the model to a building's body group: fills `fit` (0..1) of the footprint `size`; returns its height (0: no model)
// (height > 0: stretched upward to that height, footprint unchanged)
export function addGlbBuilding(body, type, era, size, color, fit = .96, height = 0, even = false) {
  const key = (era | 0) + '|' + type;
  if (!geoHas(key)) return 0;
  const L = look(key, color), m = new THREE.Mesh(L.geo, L.mat);
  let k = size * fit, mh = GEO.get(key).geo.boundingBox.max.y * k, m0y = 0;
  if (even === 'exact' && height) { m0y = height / mh; mh = height; }   // (exact: stretched or squashed to the height, width kept)
  else if (even && height && mh > height) { k *= height / mh; mh = height; }   // (even: a taller model shrinks whole to the height)
  m.scale.set(k, m0y ? k * m0y : height > mh ? k * height / mh : k, k);
  m.position.y = -.14;   // (owner 2026-12-11: the model's own grass base ringed it in green on the soil; it sinks under the ground)
  m.castShadow = true; m.receiveShadow = true; m.userData.glb = true;   // (shared geometry: bake() keeps it as is)
  body.add(m);
  return Math.max(mh, height);
}
export function glbChimneys(type, era, size, fit = .96) {
  const r = geoGet((era | 0) + '|' + type);
  if (!r || !r.chim || !r.chim.length) return null;
  const k = size * fit, out = [];
  for (let i = 0; i < r.chim.length; i += 3) out.push(r.chim[i] * k, r.chim[i + 1] * k - .02, r.chim[i + 2] * k);
  return out;
}

// one wall piece (unit box from prepare) stretched to w (along the line) x h x d, centred at (x, z), turned by rot
// a wall piece without the low parapets across its walkway (thick wall trial): the triangles above the walkway (y, in
// model units) and away from the two long parapets are left out at the -x end (lo) and / or the +x end (hi)
const CUT_GEO = new Map();
function openWalk(key, geo, cut) {
  const k = key + '|' + (cut.roof ? 'r' : '') + (cut.lo ? 1 : 0) + (cut.hi ? 1 : 0);
  let g = CUT_GEO.get(k); if (g) return g;
  const src = geo.index ? geo.toNonIndexed() : geo, p = src.attributes.position, keep = [];
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const my = Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2));   // (a strip whose top edge stands up from the floor goes too)
    if (cut.roof) { if (my > cut.y - .02 && Math.abs(cx) < cut.in && Math.abs(cz) < cut.in) continue; }   // (a corner post's little roof)
    else if ((cy > cut.y + .015 || my > cut.y + .05) && Math.abs(cx) > cut.end && (cx < 0 ? cut.lo : cut.hi)
      && (Math.abs(cz) < cut.in || Math.min(Math.abs(p.getZ(i)), Math.abs(p.getZ(i + 1)), Math.abs(p.getZ(i + 2))) < cut.in - .02)) continue;
    keep.push(i, i + 1, i + 2);
  }
  g = new THREE.BufferGeometry();
  for (const name in src.attributes) {
    const a = src.attributes[name], n = a.itemSize, out = new a.array.constructor(keep.length * n);
    if (a.isInterleavedBufferAttribute) { const f = new Float32Array(keep.length * n); for (let i = 0; i < keep.length; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(keep[i], j); g.setAttribute(name, new THREE.BufferAttribute(f, n)); continue; }
    for (let i = 0; i < keep.length; i++) for (let j = 0; j < n; j++) out[i * n + j] = a.array[keep[i] * n + j];
    g.setAttribute(name, new THREE.BufferAttribute(out, n, a.normalized));
  }
  CUT_GEO.set(k, g); return g;
}
export function addGlbPiece(body, type, era, color, w, h, d, x, z, rot, cut = null) {
  const key = (era | 0) + '|' + type;
  if (!geoHas(key)) return false;
  const L = look(key, color), m = new THREE.Mesh(cut ? openWalk(key, L.geo, cut) : L.geo, L.mat);
  m.scale.set(w, h, d); m.position.set(x, 0, z); m.rotation.y = rot || 0;
  m.castShadow = true; m.receiveShadow = true; m.userData.glb = true;
  body.add(m);
  return true;
}

// ---------- trees ----------
// Two generated trees (assets/models/trees/broad.glb, pine.glb) replace the renderer's procedural broadleaf / pine.
// Textured files (the painted building style, ~800 triangles and one small texture each) are drawn whole by the
// renderer's crown mesh with their texture (trunk mesh emptied); untextured ones are split by colour into a trunk and
// a grey-shaded crown the climate tints. Height as the procedural trees, crown squeezed to their width so forests
// read as separate trees. The renderer swaps its tree chunks' geometry once a file has loaded (treeGeo / treeVersion).
// [height, max crown width]; empty (owner 2026-12-12: "modellemeli ağaçlar çok kastırıyor ... normal halindeki ağaç"):
// the generated pine model is off, both kinds are the renderer's light low-poly trees. Was { pine: [2.6, 1.0] }.
const TREES = {};
const TREE_GEO = {};
let treeVer = 0, treesStarted = false;
function prepTree(scene, height, width) {
  let mesh = null; scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const g = plainGeo(mesh), map = mesh.material && mesh.material.map;
  g.computeBoundingBox();
  const b = g.boundingBox, k = height / ((b.max.y - b.min.y) || 1);
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(k, k, k);
  g.computeBoundingBox();
  const q = g.boundingBox, sq = Math.min(1, width / (Math.max(q.max.x - q.min.x, q.max.z - q.min.z) || 1));
  g.scale(sq, 1, sq);
  if (map) { g.computeVertexNormals(); g.computeBoundingSphere(); return { whole: g, map }; }
  const P = g.attributes.position.array, C = g.attributes.color ? g.attributes.color.array : null;
  if (!C) return null;
  const tr = [], lf = [], lc = [];
  for (let t = 0; t < P.length / 9; t++) {
    let r = 0, gg = 0, bb = 0;
    for (let v = 0; v < 3; v++) { r += C[t * 9 + v * 3]; gg += C[t * 9 + v * 3 + 1]; bb += C[t * 9 + v * 3 + 2]; }
    const leafy = gg > r * 1.05 && gg > bb;
    const dst = leafy ? lf : tr;
    for (let i = 0; i < 9; i++) dst.push(P[t * 9 + i]);
    if (leafy) { const l = (r + gg + bb) / 9; for (let v = 0; v < 3; v++) lc.push(l, l, l); }
  }
  if (!lf.length) return null;
  let avg = 0; for (let i = 0; i < lc.length; i += 3) avg += lc[i]; avg = avg / (lc.length / 3) || 1;
  for (let i = 0; i < lc.length; i++) lc[i] = Math.min(1.25, Math.max(.45, lc[i] / avg * .85));
  const mk = (arr, col) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    if (col) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals(); geo.computeBoundingSphere(); return geo;
  };
  return { trunk: tr.length ? mk(tr) : null, leaf: mk(lf, lc) };
}
export function loadTrees() {
  if (treesStarted || !enabled()) return;
  treesStarted = true;
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  for (const kind of Object.keys(TREES)) {
    loadGlb('trees/' + kind + '.glb', (gltf) => {
      try { const r = prepTree(gltf.scene, TREES[kind][0], TREES[kind][1]); if (r) { TREE_GEO[kind] = r; treeVer++; } }
      catch (err) { console.warn('[glb] tree failed', kind, err); }
    }, (err) => console.warn('[glb] tree load failed', kind, err && err.message));
  }
}
export function treeVersion() { return treeVer; }
// kind 0 = broadleaf, 1 = pine (the renderer's tree kinds): { whole, map } (textured) or { trunk, leaf }, null while
// not loaded
export function treeGeo(kind) { return TREE_GEO[kind ? 'pine' : 'broad'] || null; }

// ---------- farm crops ----------
// One generated wheat clump (assets/models/trees/crop.glb, ~100 flat-coloured triangles) replaces the farm's tuft
// shape for every age. Normalised to a 1 x 1 x 1 box standing on y = 0 like the tuft; its colours become a grey
// shading so the crop stage colours (instance colours: seed, shoot, ripe, gold, stubble) still tint it.
let CROP = null;
function prepCrop(scene) {
  let mesh = null; scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const g = plainGeo(mesh);
  g.computeBoundingBox();
  const b = g.boundingBox;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(1 / ((b.max.x - b.min.x) || 1), 1 / ((b.max.y - b.min.y) || 1), 1 / ((b.max.z - b.min.z) || 1));
  const C = g.attributes.color && g.attributes.color.array;
  if (C) {
    let avg = 0; const n = C.length / 3;
    for (let i = 0; i < n; i++) avg += (C[i * 3] + C[i * 3 + 1] + C[i * 3 + 2]) / 3;
    avg = avg / n || 1;
    for (let i = 0; i < n; i++) { const l = Math.min(1.3, Math.max(.4, (C[i * 3] + C[i * 3 + 1] + C[i * 3 + 2]) / 3 / avg * .9)); C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = l; }
  }
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
export function loadCrop() {
  if (CROP !== null || !enabled()) return;
  CROP = false;   // (loading)
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  loadGlb('trees/crop.glb', (gltf) => { try { CROP = prepCrop(gltf.scene) || false; } catch (err) { CROP = false; } },
    (err) => console.warn('[glb] crop load failed', err && err.message));
}
// the wheat clump geometry, or null while it is not loaded
export function cropGeo() { return CROP || null; }

// ---------- ships and docks ----------
// (2026-11-25, owner: the procedural dock and ships were "düz ve sade, 3d değil") generated models in
// assets/models/sea/: one per ship type (every age draws the same ship) and two docks (wooden: Stone / Bronze Age,
// stone quay: later ages). Loaded the first time a ship or dock is drawn; until then the procedural model is drawn and
// the view rebuilds it once the file is in (glbVersion()). Each file's longest side is turned onto z and, per file,
// flipped so the bow / the pier points to +z (SEA_FLIP), the way the procedural models face.
const SEA_FILES = ['fishboat', 'transport', 'galley', 'galleon', 'ironclad', 'dock0', 'dock2'];
const SEA_FLIP = { dock0: Math.PI };          // name -> extra turn (radians) after the long side is on z
let seaStarted = false;
export function loadSea() {
  if (seaStarted || !enabled()) return;
  seaStarted = true;
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  for (const name of SEA_FILES) {
    loadGlb('sea/' + name + '.glb', (gltf) => prepLater(() => {
      try {
        prepare(gltf.scene, false, 's|' + name, (r) => {
          if (!r) return;
          const g = r.geo; g.computeBoundingBox();
          const b = g.boundingBox;
          if (b.max.x - b.min.x > b.max.z - b.min.z) g.rotateY(Math.PI / 2);
          if (SEA_FLIP[name]) g.rotateY(SEA_FLIP[name]);
          g.computeVertexNormals(); g.computeBoundingBox();
          const skey = 's|' + name; GEO.set(skey, r); version++; queueWarm(skey, r);
        });
      } catch (err) { console.warn('[glb] sea prepare failed', name, err); }
    }), (err) => console.warn('[glb] sea load failed', name, err && err.message));
  }
}
export const dockFile = (era) => (era | 0) >= 2 ? 'dock2' : 'dock0';
export function hasSea(name) { return geoHas('s|' + name); }
// the model with its long side (z) `len` long, base at y, turned by rotY; returns the mesh (null: not loaded)
export function addSeaModel(parent, name, color, len, y = 0, rotY = 0) {
  const key = 's|' + name;
  if (!geoHas(key)) return null;
  const L = look(key, color), m = new THREE.Mesh(L.geo, L.mat), b = L.geo.boundingBox;
  const k = len / ((b.max.z - b.min.z) || 1);
  m.scale.setScalar(k); m.position.y = y; m.rotation.y = rotY;
  m.castShadow = true; m.receiveShadow = true; m.userData.glb = true;
  parent.add(m);
  return m;
}
export function seaHeight(name) { const r = geoGet('s|' + name); if (!r) return 0; const b = r.geo.boundingBox; return (b.max.y) / ((b.max.z - b.min.z) || 1); }
