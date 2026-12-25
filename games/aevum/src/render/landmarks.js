// Aevum - the landmarks of a map (view only): ruins, great trees, standing stones at game.map.marks. The shapes are
// sculpted in code (landmark-shapes.js) in a worker, so the map does not wait for them; one mesh each, and one more
// for the small life round all of them (landmark-life.js).
import * as THREE from 'three';
import { CPU2D } from './cpu2d.js';
import { rngOf, clamp } from './landmark-kit.js';
import { SHAPES, landmarkJob, lifeColours } from './landmark-shapes.js';
import { LandmarkLife, lifeMaterial } from './landmark-life.js';
import { makeFalls, fallsMaterial } from './water-falls.js';

// per kind and variant: the discs [x, z, radius] that carry something people cannot walk through, and the scale it may take
const STAND = {
  colossus: [{ on: [[0, -0.5, 3.4]], s: [0.8, 1.2] }, { on: [[-2.3, 1.7, 1.7], [3.5, 1, 0.7], [0.6, -2.4, 3]], s: [0.7, 1.1] }, { on: [[0, -0.4, 3.3]], s: [0.75, 1.1] }],
  ruin: [{ on: [[0, 0, 4.6]], s: [0.75, 1.1] }, { on: [[-4.95, 0, 1], [-1.65, 0, 1], [1.65, 0, 1], [4.95, 0, 1]], s: [0.75, 1.15] }, { on: [[-3.4, -2, 1.7], [3.4, -2, 1.7], [-3.4, 2, 1.7], [3.4, 2, 1.7], [0, 0, 3.2]], s: [0.75, 1.1] }],
  stones: [{ on: [[0, 0, 3.6]], s: [0.85, 1.15], ring: true }, { on: [[0, -1, 3]], s: [0.7, 1.15] }],
  shrine: [{ on: [[0, -1, 3.3], [-0.6, 1.2, 1.6]], s: [0.7, 1.1] }, { on: [[0, -0.9, 3.2], [-0.4, 1.4, 1.4]], s: [0.7, 1.1] }],
  greattree: [{ on: [[0, -0.2, 3.2]], s: [0.85, 1.15] }, { on: [[0, 0, 3.3]], s: [0.85, 1.15] }],
  arch: [{ on: [[-5, 0, 2.2], [5, 0, 2.2]], s: [0.6, 1.15] }, { on: [[-3.4, 0, 1.9], [3, 0, 1.9]], s: [0.6, 1.15] }],
  falls: [{ on: [[0, -3, 2.6]], s: [0.8, 1.1] }, { on: [[0, -3, 2.6]], s: [0.8, 1.1] }],
  wreck: [{ on: [[-3.6, 0, 1.2], [0, 0, 1.5], [3.6, 0, 1.2]], s: [0.62, 0.9] }],
  ribs: [0, 1, 2].map(() => ({ on: [[-4.6, 0, 1.1], [-1, 0, 2.5], [1.8, 0, 2.3], [4.9, 0, 1.7]], s: [0.68, 0.93] }))   /* (0.93: inside seven tiles) */,
};
const LOW = { shrine: 1, stones: 1, wreck: 1 };   // (nobody disappears behind these)
const GRID = 41, HALF = 10;

// brush strokes in greys: the painted feel of the stone up close
function brushTexture() {
  const S = 256, c = document.createElement('canvas'), R = rngOf(77); c.width = c.height = S;
  const g = c.getContext('2d', CPU2D); g.fillStyle = 'rgb(236,236,236)'; g.fillRect(0, 0, S, S);
  const wrap = (x, y, r, fn) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) if (x + a > -r && x + a < S + r && y + b > -r && y + b < S + r) { g.save(); g.translate(x + a, y + b); fn(); g.restore(); } };
  const dab = (n, w0, w1, h0, h1, al, tilt) => { for (let i = 0; i < n; i++) { const x = R() * S, y = R() * S, w = R.in(w0, w1), h = R.in(h0, h1), t = R.in(-tilt, tilt), v = R() < 0.52 ? 255 : 120, a = R.in(0.3, 1) * al; wrap(x, y, w + h, () => { g.rotate(t); g.fillStyle = `rgba(${v},${v},${v},${a})`; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 6.3); g.fill(); }); } };
  dab(70, 18, 46, 8, 20, 0.12, 0.5); dab(220, 7, 22, 2, 6, 0.16, 0.45); dab(520, 1.5, 6, 0.6, 1.8, 0.24, 0.6);
  for (let i = 0; i < 16; i++) { let x = R() * S, y = R() * S, a = R() * 6.3; g.strokeStyle = 'rgba(70,66,74,0.34)'; g.lineWidth = R.in(0.7, 1.5); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { a += R.in(-0.7, 0.7); x += Math.cos(a) * 7; y += Math.sin(a) * 7; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function landmarkMaterial(r, tex, see) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });
  // (sway carries the ember too, landmark-kit.js _embers: below 4 there is none)
  mat.onBeforeCompile = (sh, rr) => {
    const gl = rr.getContext();
    sh.uniforms.uSee = see;
    sh.vertexShader = 'attribute float sway;\nvarying float vUp;\nvarying float vEmber;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vUp = position.y;
      float emb = floor(sway * 0.25), sw = sway - emb * 4.0;
      vEmber = emb * 0.0625 * (0.8 + 0.2 * sin(uTime * 0.6 + position.x * 0.5 + position.z * 0.35));
      transformed.x += sin(uTime * 1.15 + position.x * 0.8 + position.y * 0.5) * 0.045 * sw;
      transformed.z += cos(uTime * 0.9 + position.z * 0.8 + position.x * 0.4) * 0.035 * sw;`);
    // somebody stands behind it: it turns to glass above their heads' height. The glass is made of the samples of the
    // antialiased picture (alpha to coverage), so it is even, needs no sorting and no discard; without them, a fine weave
    const aa = gl.getContextAttributes(), glass = 'float w = uSee * smoothstep(0.8, 2.0, vUp), n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));';
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEmber;');
    sh.fragmentShader = 'uniform float uSee;\nvarying float vUp;\nvarying float vEmber;\n' + (aa && !aa.antialias
      ? sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uSee > 0.0) { ${glass} if (n < w * 0.5) discard; }`)
      : sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (uSee > 0.0) { ${glass} gl_FragColor.a = 1.0 - w * 0.5 + (n - 0.5) * 0.4 * w * (1.0 - w); }`));   // (n: no hard line where it begins)
  };
  mat.customProgramCacheKey = () => 'landmark';
  // (the picture's own alpha stays 1; the blending is on only while it is glass)
  mat.blending = THREE.NoBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.ZeroFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
  return r.patchMaterial(mat);
}

// (warm.js) the landmarks come in after the match has begun, and most of them are first seen on a walk
export function landmarkSamples(r) {
  const box = new THREE.BoxGeometry(), tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const rock = new THREE.Mesh(box, landmarkMaterial(r, tex, { value: 0 })); rock.castShadow = true;
  return [rock, new THREE.Mesh(box, lifeMaterial({ uTime: r.shared.uTime, uFow: r.shared.uFow, uMapSize: r.shared.uMapSize, uNear: { value: 60 }, uFar: { value: 110 } })),
    new THREE.Mesh(box, fallsMaterial(r.waterU))];
}

export class Landmarks {
  constructor(r) { this.r = r; this.list = []; this.sheets = []; this.dead = false; this.t = 0; this.worker = null; this.life = null; }

  *build() {
    const r = this.r, g = r.game; if (!g || !g.map || !r.world) return;
    const marks = Array.isArray(g.map.marks) ? g.map.marks : yield* this._ownMarks();
    if (!marks.length) return;
    this.tex = brushTexture(); yield;
    const jobs = [], used = {};
    for (let i = 0; i < marks.length && i < 6; i++) { const q = this._place(marks[i], i, used); if (q) jobs.push(q); yield; }
    this.life = new LandmarkLife(r, lifeColours(r.climateKey)); this.jobs = jobs; this.left = jobs.length;
    for (const q of jobs) q.low = r.quality === 'low';   // (it may have changed since the first was placed)
    if (!this._start(jobs)) this._here(jobs);
  }
  // the match started on low quality and now runs on high: the same places again, sculpted finer; the old shapes stay until then
  refine() {
    if (this.dead || this.r.quality === 'low' || !this.jobs || !this.jobs.some((q) => q.low)) return;
    this._stop(); for (const q of this.jobs) q.low = false;
    if (!this._start(this.jobs)) this._here(this.jobs);
  }
  // sculpt on the page, a few milliseconds at a time (no worker, or it broke down)
  _here(jobs) {
    const run = (this.run = {}), all = (function* (show) { for (const q of jobs) show(yield* landmarkJob(q)); })((m) => this._show(m));
    const step = () => { if (this.dead || this.run !== run) return; const t = performance.now(); let k; do k = all.next(); while (!k.done && performance.now() - t < 6); if (!k.done) setTimeout(step, 30); };
    step();
  }
  // false: no worker here, sculpt on the page
  _start(jobs) {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') return false;
    try {
      // (a blob that imports the real module: works from the CDN's origin too, as in map-preview.js)
      const url = URL.createObjectURL(new Blob(['import ' + JSON.stringify(new URL('./landmark-worker.js', import.meta.url).href) + ';'], { type: 'text/javascript' }));
      const w = (this.worker = new Worker(url, { type: 'module' })), got = new Set();
      const home = () => { if (this.dead || this.worker !== w) return; this._stop(); this._here(jobs.filter((q) => !got.has(q.id))); };
      w.onmessage = (ev) => { if (this.dead || this.worker !== w) return; const m = ev.data; if (m.end) { this._stop(); this._end(); return; } got.add(m.id); if (m.error) console.warn('[landmarks]', m.error); else this._show(m); };
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); home(); };
      w.postMessage(jobs); this._url = url;
      return true;
    } catch (err) { this._stop(); return false; }
  }
  _stop() { this.run = null; if (this.worker) { this.worker.terminate(); this.worker = null; } if (this._url) { URL.revokeObjectURL(this._url); this._url = null; } }

  _open(x, z) { const g = this.r.game, m = g.map, N = m.size, i = x | 0, k = z | 0; if (x < 0 || z < 0 || i >= N || k >= N) return false; const t = m.tiles[k * N + i]; return t !== 4 && t !== 5; }

  // turn a mark into a job: which variant stands best there, how big, which way it looks, and the ground under it
  _place(m, i, used) {
    const r = this.r, V = STAND[m.kind]; if (!V) return null;
    const R = rngOf(((r.game.cfg && r.game.cfg.seed) | 0) * 31 + i * 7919 + 17), side = R() < 0.5 ? -1 : 1, first = (R() * V.length) | 0;
    const mr = m.rot || 0, face = Math.atan2(Math.cos(mr), Math.sin(mr));   // (marks: rot 0 looks along +x; the shapes look along +z)
    // people look at the map from the south: whatever has a face turns it that way, more or less
    const turns = m.kind === 'falls' ? [face] : m.kind === 'wreck' ? [-mr] : m.kind === 'ribs' ? [Math.sin(mr) < -0.2 || (Math.abs(Math.sin(mr)) <= 0.2 && side < 0) ? Math.PI - mr : -mr] : m.kind === 'arch' ? [0, 0.25, -0.25, 0.45, -0.45] : [clamp(face * 0.4, -0.6, 0.6)];
    // the ones at the foot of a wall may step aside, off the ground people walk on and out from behind a hill
    const moves = [[0, 0]]; if (m.kind === 'arch' || m.kind === 'shrine') for (const b of [1, 2, 3, 4.5, 6]) for (let a = 0; a < 8; a++) moves.push([Math.cos(a * 0.7854) * b, Math.sin(a * 0.7854) * b]);
    const spot = (px, pz, yaw) => { const cs = Math.cos(yaw), sn = Math.sin(yaw); return (x, z, s) => [px + (x * cs + z * sn) * s, pz + (-x * sn + z * cs) * s]; };
    let best = null;
    for (let k = 0; k < V.length; k++) {
      const v = (first + k) % V.length, D = V[v], flip = v === 1 && m.kind === 'colossus' ? side : 1; if (m.v !== undefined && m.v !== v) continue;
      for (const [mx, mz] of moves) for (const yaw of turns) {
        const px = m.x + mx, pz = m.z + mz, W = spot(px, pz, yaw); let s = D.s[1], ok = 0;
        for (; s >= D.s[0] - 1e-6; s -= 0.05) { let bad = 0, n = 0; for (const [x, z, q] of D.on) for (let a = 0; a < 17; a++) { const e = a > 8 ? q * 0.6 : a ? q : 0, [X, Z] = W(flip * x + Math.sin(a * 0.785) * e, z + Math.cos(a * 0.785) * e, s); n++; if (this._open(X, Z)) bad++; } ok = 1 - bad / n; if (ok > 0.985) break; }
        s = Math.max(s, D.s[0]); let steep = 0; if (moves.length > 1) { let lo = 99, hi = -99; for (const [x, z] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const y = r.heightAt(px + x, pz + z); lo = Math.min(lo, y); hi = Math.max(hi, y); } steep = hi - lo + 2 * Math.max(0, Math.max(r.heightAt(px, pz + 3.5), r.heightAt(px, pz + 5.5)) - r.heightAt(px, pz) - 0.2); }
        const score = ok * 6 + s - (used[m.kind + v] || 0) * 0.5 - k * (m.kind === 'colossus' ? 0.2 : 0.01) - Math.hypot(mx, mz) * 0.06 - Math.abs(yaw) * 0.1 - Math.min(steep, 5) * 0.4;
        if (!best || score > best.score) best = { v, s, score, yaw, W, x: px, z: pz, ring: D.ring };
      }
    }
    if (!best) return null;
    used[m.kind + best.v] = 1;
    const { s, yaw, W } = best, h = new Float32Array(GRID * GRID), open = new Uint8Array(GRID * GRID), core = [];
    for (let b = 0; b < GRID; b++) for (let a = 0; a < GRID; a++) { const x = (a / (GRID - 1) * 2 - 1) * HALF, z = (b / (GRID - 1) * 2 - 1) * HALF, [X, Z] = W(x, z, s), y = r.heightAt(X, Z); h[b * GRID + a] = y; if (this._open(X, Z)) open[b * GRID + a] = 1; if (x * x + z * z < 12) core.push(y); }
    core.sort((a, b) => a - b);
    let y = core[(core.length * 0.4) | 0], H;
    if (m.kind === 'falls') { y = Math.max(-0.15, r.heightAt(m.x, m.z)); let up = 0; for (let d = 3; d < 9; d++) { const [X, Z] = W(0, -d, 1); up = Math.max(up, r.heightAt(X, Z)); } H = clamp((up - y) / s + 0.2, 4, 7.5); }
    for (let k = 0; k < h.length; k++) h[k] = (h[k] - y) / s;
    // the ring of stones opens as far as the ground is free
    let fit = 0; if (best.ring) { fit = 5; for (let a = 0; a < 16; a++) { let d = 2.5; for (; d < 5; d += 0.25) { const [X, Z] = W(Math.sin(a * 0.393) * d, Math.cos(a * 0.393) * d, s); if (this._open(X, Z)) break; } fit = Math.min(fit, d - 0.65); } }
    const L = { id: i, kind: m.kind, pos: new THREE.Vector3(best.x, y, best.z), yaw, s, W, mesh: null, see: { value: 0 }, want: 0, seen: false, tall: !LOW[m.kind] };
    this.list[i] = L;
    return { id: i, kind: m.kind, v: best.v, side, seed: R() * 1e9 | 0, look: (R() * 3) | 0, climate: r.climateKey, low: r.quality === 'low', fit, H, grid: { n: GRID, half: HALF, h, open } };
  }

  _material(L) { return landmarkMaterial(this.r, this.tex, L.see); }

  _show(m) {
    const L = this.list[m.id], r = this.r; if (!L || this.dead || !r.world) return;
    const g = new THREE.BufferGeometry(), G = m.geo;
    g.setAttribute('position', new THREE.BufferAttribute(G.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(G.normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(G.color, 3)); g.setAttribute('uv', new THREE.BufferAttribute(G.uv, 2)); g.setAttribute('sway', new THREE.BufferAttribute(G.sway, 1));
    g.computeBoundingSphere(); L.solid = G.solid; L.r = (Math.hypot(g.boundingSphere.center.x, g.boundingSphere.center.z) + g.boundingSphere.radius) * L.s;
    if (L.mesh) { L.mesh.geometry.dispose(); L.mesh.geometry = g; return; }
    const o = (L.mesh = new THREE.Mesh(g, this._material(L)));
    o.position.copy(L.pos); o.rotation.y = L.yaw; o.scale.setScalar(L.s); o.castShadow = o.receiveShadow = true; o.visible = false; L.seen = false;
    o.updateMatrix(); o.matrixAutoUpdate = false; r.world.add(o); o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = false;
    L.h = g.boundingSphere.center.y * L.s + g.boundingSphere.radius * L.s * 0.6;
    const at = (p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(o.matrixWorld);
    this.life.add(m, at, L);
    // where the water of a fall goes, for makeFalls (water-falls.js): foot, the way it flows, width, height of the lip
    if (m.sheet) { const p = at(m.sheet.foot); this.sheets.push({ x: p.x, z: p.z, y: L.pos.y, rot: L.yaw, width: m.sheet.width * L.s, height: m.sheet.height * L.s }); if (r.waterU) { L.fall = makeFalls(r, this.sheets[this.sheets.length - 1]); L.fall.mesh.visible = false; } }
    if (--this.left === 0) this._end();
    this.t = 0;
  }
  _end() { if (!this.ended && this.life) { this.ended = true; this.life.finish(); } }

  update(dt) {
    this.t -= dt;
    if (this.life) this.life.update(this.r);
    for (const L of this.list) if (L && L.mesh && L.see.value !== L.want) {
      L.see.value = Math.abs(L.want - L.see.value) < 0.02 ? L.want : L.see.value + (L.want - L.see.value) * Math.min(1, dt * 5);
      const m = L.mesh.material; m.alphaToCoverage = L.see.value > 0; m.blending = m.alphaToCoverage ? THREE.CustomBlending : THREE.NoBlending;
    }
    if (this.t > 0) return;
    this.t = 0.25;
    const r = this.r, c = r._c || r.cam, sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), back = 1 / Math.tan(clamp(c.pitch, 0.35, 1.5)), units = r.game && r.game.units;
    for (const L of this.list) {
      if (!L || !L.mesh) continue;
      if (!L.seen) { const p = L.pos; L.seen = r._fogAt(p.x, p.z) > 0 || r._fogAt(p.x, p.z + 4) > 0 || r._fogAt(p.x + 4, p.z) > 0 || r._fogAt(p.x - 4, p.z) > 0 || r._fogAt(p.x, p.z - 4) > 0; L.mesh.visible = L.seen; if (L.fall) L.fall.mesh.visible = L.seen; }
      L.lit = r._fogAt(L.pos.x, L.pos.z) === 2;
      let hid = false; const dx = c.tx - L.pos.x, dz = c.tz - L.pos.z;
      if (L.tall && units && dx * dx + dz * dz < c.dist * c.dist * 1.7) for (let i = 0; i < units.length && !hid; i++) { const u = units[i], x = u.x - L.pos.x, z = u.z - L.pos.z, d = -(x * sx + z * sz); hid = d > 0 && d < L.h * back + 1 && Math.abs(x * sz - z * sx) < L.r && u.owner >= 0 && !u.dead && !u.aboard && !u.garrisoned && this._hides(L, u, sx, sz) && r.game.isEntityVisible(u); }
      L.keep = hid ? 4 : Math.max(0, (L.keep || 0) - 1); L.want = L.keep ? 1 : 0;   // (a second longer than needed: no flicker while an army walks past)
    }
  }
  // does the landmark really cover this unit, shoulder to shoulder? three lines from the unit to the eye through the cells
  // its stone fills (landmark-kit.js paint); a thin column covers nobody
  _hides(L, u, sx, sz) {
    const G = L.solid, e = this.r.camera.position, cs = Math.cos(L.yaw), sn = Math.sin(L.yaw), [nx, ny, nz] = G.d, uy = this.r.groundY(u.x, u.z) + 0.6;
    for (const side of [0, 0.4, -0.4]) {
      const wx = u.x + sz * side - L.pos.x, wz = u.z - sx * side - L.pos.z, X = e.x - u.x, Y = e.y - uy, Z = e.z - u.z, k = 0.3 / Math.hypot(X, Y, Z);
      let x = (wx * cs - wz * sn) / L.s, y = (uy - L.pos.y) / L.s, z = (wx * sn + wz * cs) / L.s, hit = false;
      const ax = (X * cs - Z * sn) * k, ay = Y * k, az = (X * sn + Z * cs) * k;
      for (let i = 0; i < 90 && !hit; i++) { const a = Math.floor((x - G.lo[0]) / G.c) + 2, b = Math.floor((y - G.lo[1]) / G.c) + 2, q = Math.floor((z - G.lo[2]) / G.c) + 2; if (b >= ny) break; hit = a >= 0 && b >= 0 && q >= 0 && a < nx && q < nz && G.v[(q * ny + b) * nx + a] === 1; x += ax; y += ay; z += az; }
      if (!hit) return false;
    }
    return true;
  }

  dispose() {
    this.dead = true; this._stop();
    for (const L of this.list) if (L && L.fall) { L.fall.dispose(); L.fall = null; }
    for (const L of this.list) if (L && L.mesh) { if (L.mesh.parent) L.mesh.parent.remove(L.mesh); L.mesh.geometry.dispose(); L.mesh.material.dispose(); L.mesh = null; }
    if (this.life) this.life.dispose(); if (this.tex) this.tex.dispose();
    this.list = []; this.sheets = []; this.life = this.tex = null;
  }

  // maps without marks (old saves, before the land sets places aside): rock near walkable land, as flat as it gets,
  // away from towns, mines, woods and each other
  *_ownMarks() {
    const g = this.r.game, m = g.map, N = m.size, T = m.tiles, R = rngOf(((g.cfg && g.cfg.seed) | 0) + 4242), out = [], res = [];
    const dist = (src) => { const D = new Uint8Array(N * N).fill(99), q = []; for (let i = 0; i < N * N; i++) if (src(i)) { D[i] = 0; q.push(i); } for (let a = 0; a < q.length; a++) { const i = q[a], x = i % N, d = D[i] + 1; if (d > 40) continue; for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < N * N && D[j] > d) { D[j] = d; q.push(j); } } return D; };
    const rock = (i) => T[i] === 5, edge = dist((i) => !rock(i)); yield;
    for (const e of g.entities.values()) if (e.kind === 'resource' && e.type !== 'fish') res.push(e.x, e.z);
    const starts = (g.players || []).map((p) => [p.startX || 0, p.startZ || 0]), clear = (x, z, d) => { for (let i = 0; i < res.length; i += 2) if ((res[i] - x) ** 2 + (res[i + 1] - z) ** 2 < d * d) return false; return starts.every((s) => Math.hypot(s[0] - x, s[1] - z) > 22); };
    const cand = [];
    for (let z = 8; z < N - 8; z += 2) { if (z % 16 === 0) yield; for (let x = 8; x < N - 8; x += 2) { const i = z * N + x, r = edge[i]; if (r >= 3 && r <= 7) { let lo = 99, hi = -99; for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { const h = this.r.heightAt(x + a, z + b); lo = Math.min(lo, h); hi = Math.max(hi, h); } cand.push({ x, z, r: r - 0.5, score: Math.min(r, 5) * 0.8 - (hi - lo) - lo * 0.25 - Math.hypot(x - N / 2, z - N / 2) / N * 5 + R() * 1.5 }); } } }
    cand.sort((a, b) => b.score - a.score);
    const kinds = ['colossus', 'ruin', 'greattree', 'stones', 'arch', 'shrine'], first = (R() * 4) | 0; let k = 0;
    for (const c of cand) {
      if (out.length >= (N >= 256 ? 5 : N >= 160 ? 4 : 2)) break;
      if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < N * 0.2) || !clear(c.x, c.z, 4)) continue;
      // it looks to the nearest open ground
      let bx = 0, bz = 1, bd = 99; for (let a = 0; a < 16; a++) { const u = Math.cos(a * 0.3927), v = Math.sin(a * 0.3927); for (let d = 2; d < 12; d++) if (this._open(c.x + u * d, c.z + v * d)) { if (d < bd) { bd = d; bx = u; bz = v; } break; } }
      out.push({ kind: kinds[(first + k++) % 6], x: c.x + 0.5, z: c.z + 0.5, r: c.r, rot: Math.atan2(bz, bx) });
    }
    return out;
  }
}
export const LANDMARK_KINDS = Object.keys(SHAPES);
