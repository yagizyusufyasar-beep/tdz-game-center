// Aevum - the living world (view only): birds over the map, startled out of trees, a hawk at its mountain, butterflies
// and dragonflies, a fish leaping now and then. All flying things are one instanced mesh of a fixed size; what happens
// is chosen near the camera, seeded from the map. It also switches far plant chunks off (their shader has shrunk them).
import * as THREE from 'three';
import { PLANT_FADE } from './flora.js';

const CROSS = 2, CROSS_N = 9, HAWKS = 2, BURST = 2, BURST_N = 8, FLUTTER = 18;   // flocks, birds in one, ...
const FIRST_HAWK = CROSS * CROSS_N, FIRST_BURST = FIRST_HAWK + HAWKS, FIRST_FLUTTER = FIRST_BURST + BURST * BURST_N, COUNT = FIRST_FLUTTER + FLUTTER;
const FLOCK_COL = { winter: 0x55565c, arid: 0xe9d9bd, steppe: 0x7a6248, autumn: 0x5e5148, danger: 0x2c242c };
const HOME_CELL = 16, HOME_MAX = 12;

// body along +z, wings along x; aWing = how far out on the wing a corner is. aFly = the same triangles laid out as a
// butterfly (xyz, shade): two pairs of broad wings and a thin dark body
function birdGeometry() {
  const p = [], w = [], c = [];
  const T = (a, b, d, wa, wb, wd, k) => { p.push(...a, ...b, ...d); w.push(wa, wb, wd); for (let i = 0; i < 9; i++) c.push(k); };
  const nose = [0, 0, 0.42], tail = [0, 0.02, -0.46], up = [0, 0.09, 0.05], l = [0.075, 0, 0.05], r = [-0.075, 0, 0.05], dn = [0, -0.07, 0.05];
  T(nose, l, up, 0, 0, 0, 1); T(nose, up, r, 0, 0, 0, 1); T(tail, up, l, 0, 0, 0, 0.9); T(tail, r, up, 0, 0, 0, 0.9); T(nose, dn, l, 0, 0, 0, 0.7); T(nose, r, dn, 0, 0, 0, 0.7);
  T([0.09, 0.01, -0.62], tail, [-0.09, 0.01, -0.62], 0, 0, 0, 0.75);
  for (const s of [1, -1]) {
    const a = [0.04 * s, 0.03, 0.2], b = [0.04 * s, 0.03, -0.12], e = [0.42 * s, 0.03, 0.2], f = [0.42 * s, 0.03, -0.1], t = [0.92 * s, 0.03, -0.06];
    T(a, e, b, 0, 0.42, 0, 1); T(b, e, f, 0, 0.42, 0.42, 0.92); T(e, t, f, 0.42, 1, 0.42, 0.62);
  }
  const f = [], B = (a, b, d) => { if ((b[1] - a[1]) * (d[0] - a[0]) < (b[0] - a[0]) * (d[1] - a[1])) [b, d] = [d, b]; for (const [x, z, k] of [a, b, d]) f.push(x, 0, z, k); };   // (all face up)
  for (const s of [1, -1]) {
    const q = [0.05 * s, -0.02, 0.95];
    B([0.04 * s, 0.14, 0.95], [0.8 * s, 0.66, 1], [0.96 * s, 0.2, 1]); B([0.04 * s, 0.14, 0.95], [0.96 * s, 0.2, 1], q); B([0.8 * s, 0.66, 0.3], [1.06 * s, 0.5, 0.3], [0.96 * s, 0.2, 0.3]);
    B(q, [0.76 * s, -0.04, 0.9], [0.66 * s, -0.56, 0.75]); B(q, [0.66 * s, -0.56, 0.75], [0.2 * s, -0.5, 0.8]);
    B([0, 0.36, 0.14], [0.045 * s, 0, 0.14], [0, -0.42, 0.14]);
  }
  while (f.length < p.length / 3 * 4) f.push(0, 0, 0, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('aFly', new THREE.Float32BufferAttribute(f, 4));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(w, 1));
  const n = new Float32Array(p.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

export class Living {
  constructor(r) {
    this.r = r;
    let a = ((r.game.cfg && r.game.cfg.seed) | 0) ^ 0x5bd1e995;
    this.rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  *build() {
    const r = this.r, N = r.N, map = r.game.map, clim = r.climateKey, R = this.rnd;
    this.plants = [];
    if (r.decor) for (const m of r.decor.grass.concat(r.decor.flowers)) this.plants.push({ m, c: m.boundingSphere.center, far: (m.name === 'leaves' ? 66 : PLANT_FADE[1]) + m.boundingSphere.radius + 4 });
    this.camAt = new THREE.Vector3(1e9, 0, 0);

    // flower and reed spots by cell, where butterflies and dragonflies live
    this.cells = Math.ceil(N / HOME_CELL); this.homes = new Map();
    if (clim !== 'winter' && clim !== 'danger' && r.decor) for (const m of r.decor.flowers) {
      const wet = m.name === 'reed' || m.name === 'lily'; if (!wet && m.name !== 'flower' && m.name !== 'spike') continue;
      const A = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i += 3) {
        const x = A[i * 16 + 12], y = A[i * 16 + 13], z = A[i * 16 + 14], k = Math.floor(z / HOME_CELL) * this.cells + Math.floor(x / HOME_CELL);
        let l = this.homes.get(k); if (!l) this.homes.set(k, l = []);
        if (l.length < HOME_MAX * 4) l.push(x, Math.max(y, 0), z, wet ? 1 : 0);
      }
    }
    yield;

    const geo = birdGeometry();
    this.pace = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);   // wing beat: rate, phase, depth (1 = a butterfly, 2 = a dragonfly)
    geo.setAttribute('aPace', this.pace);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aWing;\nattribute vec3 aPace;\nattribute vec4 aFly;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float beat = sin(uTime * aPace.x + aPace.y) * aPace.z + 0.12;
        if (aPace.z > 0.9) {
          float out1 = abs(aFly.x), up = 0.5 + 0.8 * sin(uTime * aPace.x + aPace.y) * (0.65 + 0.35 * sin(uTime * 1.3 + aPace.y * 3.0));   // (it flaps, then glides a little)
          transformed = aFly.xyz;
          if (aPace.z > 1.5) { up = 0.25 * sin(uTime * 40.0 + aPace.y); transformed.z = out1 > 0.1 ? transformed.z * 0.42 + 0.1 : transformed.z * 2.2 - 0.3; }
          transformed.x *= cos(up); transformed.y = out1 * sin(up);
          vColor = instanceColor * max(aFly.w, aPace.z - 1.3);
        } else { transformed.y += aWing * beat; transformed.x *= 1.0 - 0.25 * aWing * abs(beat); }
        transformed *= smoothstep(2.5, 7.0, distance(cameraPosition, instanceMatrix[3].xyz));`);
    };
    mat.customProgramCacheKey = () => 'living_bird';
    const im = this.birds = new THREE.InstancedMesh(geo, r.patchMaterial(mat, { hide: true }), COUNT);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix.array.fill(0);
    im.frustumCulled = false; im.castShadow = true; im.receiveShadow = false; im.visible = false; im.name = 'birds';
    this.depth = im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depth.onBeforeCompile = (sh) => {   // (a butterfly's own shadow, none for the tiny dragonfly)
      sh.vertexShader = 'attribute vec3 aPace;\nattribute vec4 aFly;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aPace.z > 0.9) transformed = aFly.xyz * step(aPace.z, 1.5);');
    };
    r.world.add(im);

    const pace = (i, rate, phase, deep) => this.pace.setXYZ(i, rate, phase, deep), col = new THREE.Color();
    // flocks crossing the map: x, z, direction, height, distance left, seconds until the next one
    this.cross = Array.from({ length: CROSS }, (_, f) => ({ x: 0, z: 0, a: 0, y: 8, left: 0, wait: f ? 40 + R() * 20 : 6 + R() * 8 }));
    for (let i = 0; i < FIRST_HAWK; i++) { pace(i, 5.6 + R() * 1.2, R() * 6.28, 0.42); im.setColorAt(i, col.setHex(FLOCK_COL[clim] || 0xf4f1ea).multiplyScalar(0.92 + R() * 0.1)); }
    // hawks: slow circles above the highest rock
    this.hawks = [];
    let best = -1, top = 2.5; const T = map.tiles, H = r._heights || map.heights;
    for (let z = 8; z < N - 8; z += 2) for (let x = 8; x < N - 8; x += 2) { const h = H[z * (N + 1) + x]; if (T[z * N + x] === 5 && h > top) { top = h; best = z * N + x; } }
    if (best >= 0) {
      this.hawks.push([best % N, top + 5, Math.floor(best / N), 8]);
      let b2 = -1, t2 = 2.5; for (let z = 8; z < N - 8; z += 2) for (let x = 8; x < N - 8; x += 2) { const h = H[z * (N + 1) + x]; if (T[z * N + x] === 5 && h > t2 && Math.hypot(x - best % N, z - Math.floor(best / N)) > N * 0.4) { t2 = h; b2 = z * N + x; } }
      if (b2 >= 0) this.hawks.push([b2 % N, t2 + 5, Math.floor(b2 / N), 7]);
    }
    for (let i = 0; i < HAWKS; i++) { pace(FIRST_HAWK + i, 0.8, i * 2, 0.07); im.setColorAt(FIRST_HAWK + i, col.setHex(clim === 'danger' ? 0x2c242c : 0x7a5638)); }
    // small birds startled out of a tree: position, velocity, age
    this.burst = Array.from({ length: BURST }, () => ({ t: 99, b: new Float32Array(BURST_N * 6) }));
    for (let i = FIRST_BURST; i < FIRST_FLUTTER; i++) { pace(i, 17 + R() * 4, R() * 6.28, 0.6); im.setColorAt(i, col.setHex(clim === 'winter' ? 0x6c6a6a : clim === 'danger' ? 0x3a3038 : 0x8a6f55).multiplyScalar(0.85 + R() * 0.3)); }
    this.fallen = 0; this.quiet = 0; this.watch = 1; this.at = 0;
    // butterflies and dragonflies: home x, y, z, kind, phase, size now
    this.flut = Array.from({ length: FLUTTER }, () => ({ x: 0, y: 0, z: 0, wet: 0, ph: R() * 60, s: 0, on: false, dead: true }));
    this.fluCol = [0xffffff, 0xffd257, 0xff9a4a, 0x8fb8ff, 0xffb8d8].map((c) => new THREE.Color(c)); this.dragon = new THREE.Color(0xa8ecf2);
    for (let i = 0; i < FLUTTER; i++) { pace(FIRST_FLUTTER + i, 8 + R() * 4, R() * 6.28, 1); im.setColorAt(FIRST_FLUTTER + i, this.fluCol[i % 5]); }
    this.turn = 0;
    yield;

    // one leaping fish and its rings on the water
    const F = [], q = (a, b, c) => F.push(...a, ...b, ...c), n = [0, 0, 0.26], t = [0, 0, -0.2], u = [0, 0.08, 0.02], d = [0, -0.08, 0.02], l = [0.045, 0, 0.02], k = [-0.045, 0, 0.02];
    q(n, l, u); q(n, u, k); q(n, d, l); q(n, k, d); q(t, u, l); q(t, k, u); q(t, l, d); q(t, d, k); q(t, [0, 0.09, -0.34], [0, -0.09, -0.34]);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(F, 3)); fg.computeVertexNormals();
    this.fish = this._still(new THREE.Mesh(fg, r.patchMaterial(new THREE.MeshLambertMaterial({ color: 0xc9d8dc, side: THREE.DoubleSide }))));
    this.rings = [0, 1].map(() => {
      const m = this._still(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2), r.patchMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }))));
      m.renderOrder = 2; return m;
    });
    this.leap = { t: 99, wait: 5 + R() * 6, x: 0, z: 0, a: 0 };
  }

  _still(m) { m.visible = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; this.r.world.add(m); return m; }

  // instance i: at x, y, z, heading a (0 = +z), nose up by p, rolled by k, size s
  _set(i, x, y, z, a, p, k, s) {
    const M = this.birds.instanceMatrix.array, o = i * 16, ca = Math.cos(a) * s, sa = Math.sin(a) * s, cp = Math.cos(p), sp = Math.sin(p), ck = Math.cos(k), sk = Math.sin(k);
    M[o] = ca * ck + sa * sp * sk; M[o + 1] = cp * sk * s; M[o + 2] = -sa * ck + ca * sp * sk;
    M[o + 4] = -ca * sk + sa * sp * ck; M[o + 5] = cp * ck * s; M[o + 6] = sa * sk + ca * sp * ck;
    M[o + 8] = sa * cp; M[o + 9] = -sp * s; M[o + 10] = ca * cp;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    this.any = true;
  }
  _off(from, n) { const M = this.birds.instanceMatrix.array; if (M[from * 16 + 15]) M.fill(0, from * 16, (from + n) * 16); }

  _cullPlants(low) {
    const p = this.r.camera.position;
    if (low) { this.camAt.x = 1e9; return; }
    if (this.camAt.distanceToSquared(p) < 1) return;
    this.camAt.copy(p);
    for (const q of this.plants) {
      const on = q.c.distanceToSquared(p) < q.far * q.far;
      if (q.m.visible !== on) { q.m.visible = on; this.r._worldBatches.dirty = true; }
    }
  }

  update(dt) {
    const r = this.r, low = r.quality === 'low';
    this._cullPlants(low);
    if (!this.birds) return;
    this.any = false;
    if (low) { this.birds.visible = this.fish.visible = this.rings[0].visible = this.rings[1].visible = false; return; }
    this._flocks(dt); this._hawk(); this._startle(dt); this._flutter(dt); this._leap(dt);
    this.birds.visible = this.any;
    if (this.any) this.birds.instanceMatrix.needsUpdate = true;
  }

  _flocks(dt) {
    const c = this.r.cam, R = this.rnd, t = this.r.time;
    for (let f = 0; f < CROSS; f++) {
      const q = this.cross[f], first = f * CROSS_N;
      if (q.left <= 0) {
        this._off(first, CROSS_N);
        if ((q.wait -= dt) > 0) continue;
        // in from outside the view, past the spot the camera looks at
        const off = (R() - 0.5) * 34, far = 55 + c.dist * 0.6;
        q.a = R() * 6.283; q.left = far * 2; q.y = 7.5 + R() * 2; q.wait = 28 + R() * 30;
        q.x = c.tx - Math.sin(q.a) * far + Math.cos(q.a) * off; q.z = c.tz - Math.cos(q.a) * far - Math.sin(q.a) * off;
      }
      const v = 4.6 * dt, sa = Math.sin(q.a), ca = Math.cos(q.a);
      q.x += sa * v; q.z += ca * v; q.left -= v;
      const size = 0.62 * Math.min(1, q.left / 8);
      const ground = Math.max(0, this.r.heightAt(q.x, q.z)); q.h = q.h == null ? ground : q.h + (ground - q.h) * Math.min(1, dt * 0.8);
      for (let i = 0; i < CROSS_N; i++) {   // a loose wedge
        const row = (i + 1) >> 1, side = i & 1 ? 1 : -1, w = i * 1.7 + f, bx = side * row * 0.95 + Math.sin(t * 0.7 + w) * 0.25, bz = -row * 1.05 + Math.sin(t * 0.5 + w * 2.1) * 0.35;
        this._set(first + i, q.x + ca * bx + sa * bz, q.y + q.h + Math.sin(t * 0.9 + w) * 0.25, q.z - sa * bx + ca * bz, q.a, 0, Math.sin(t * 0.8 + w) * 0.1, size);
      }
    }
  }

  _hawk() {
    const t = this.r.time;
    for (let i = 0; i < this.hawks.length; i++) {
      const [x, y, z, rad] = this.hawks[i], a = t * 0.2 + i * 2;
      this._set(FIRST_HAWK + i, x + Math.cos(a) * rad, y + Math.sin(t * 0.31) * 0.6, z - Math.sin(a) * rad, a + Math.PI, 0, 0.32, 0.95);
    }
  }

  // birds burst out of the trees: where a tree falls, or where a troop marches along a wood
  _startle(dt) {
    const r = this.r, R = this.rnd;
    this.quiet -= dt;
    const n = r._falling ? r._falling.length : 0;
    if (n > this.fallen) { const f = r._falling[n - 1]; if (this.quiet < 6) this._burstAt(f.x, f.y + 1.8, f.z); }
    this.fallen = n;
    if ((this.watch -= dt) <= 0) {
      this.watch = 0.6;
      const us = r.game.units;
      if (this.quiet <= 0 && us && us.length) for (let i = 0; i < 24; i++) {
        const u = us[this.at = (this.at + 7) % us.length];
        if (!u || u.dead || u.type === 'villager' || !u.order) continue;
        const N = r.N, x = Math.floor(u.x + (R() - 0.5) * 5), z = Math.floor(u.z + (R() - 0.5) * 5), l = x >= 0 && z >= 0 && x < N && z < N && r._treeIdx.get(z * N + x);
        if (!l) continue;
        let near = 0; for (let k = 0; k < 8; k++) { const o = us[(this.at + k * 3) % us.length]; if (o && !o.dead && Math.abs(o.x - u.x) + Math.abs(o.z - u.z) < 7) near++; }
        if (near >= 4) { this._burstAt(l[0].x, l[0].y + 1.8, l[0].z); break; }
      }
    }
    for (let f = 0; f < BURST; f++) {
      const q = this.burst[f], first = FIRST_BURST + f * BURST_N;
      if (q.t > 7) { this._off(first, BURST_N); continue; }
      q.t += dt;
      for (let i = 0; i < BURST_N; i++) {
        const o = i * 6, b = q.b, late = q.t - i * 0.06; if (late < 0) continue;
        b[o] += b[o + 3] * dt; b[o + 1] += b[o + 4] * dt * Math.max(0.12, 1 - late * 0.3); b[o + 2] += b[o + 5] * dt;
        this._set(first + i, b[o], b[o + 1], b[o + 2], Math.atan2(b[o + 3], b[o + 5]) + Math.sin(late * 5 + i) * 0.15, -0.35 * Math.max(0, 1 - late * 0.4), Math.sin(late * 4 + i * 2) * 0.25, 0.27 * Math.min(1, late * 6, (7 - q.t) * 0.7));
      }
    }
  }
  _burstAt(x, y, z) {
    const r = this.r, R = this.rnd, c = r.cam;
    if (r._fogAt(x, z) !== 2 || Math.hypot(x - c.tx, z - c.tz) > c.dist * 1.2) return;
    const q = this.burst.find((b) => b.t > 7); if (!q) return;
    this.quiet = 14; q.t = 0; const a = R() * 6.283;
    for (let i = 0; i < BURST_N; i++) {
      const o = i * 6, w = a + (R() - 0.5) * 1.5, v = 3.4 + R() * 1.6;
      q.b[o] = x + (R() - 0.5) * 1.6; q.b[o + 1] = y + R() * 0.5; q.b[o + 2] = z + (R() - 0.5) * 1.6;
      q.b[o + 3] = Math.sin(w) * v; q.b[o + 4] = 2.1 + R() * 0.9; q.b[o + 5] = Math.cos(w) * v;
    }
  }

  // over flowers and reeds near the camera, close views only
  _flutter(dt) {
    const c = this.r.cam, R = this.rnd, t = this.r.time, close = c.dist < 46 && this.homes.size > 0;
    if (!close && !this.fluOn) return;
    const reach = 8 + c.dist * 0.55, i0 = (this.turn = (this.turn + 1) % FLUTTER);
    this.fluOn = close;
    for (let i = 0; i < FLUTTER; i++) {
      const q = this.flut[i], far = q.dead || Math.abs(q.x - c.tx) > reach + 3 || Math.abs(q.z - c.tz) > reach + 3;
      if (i === i0 && close && far && q.s <= 0) {   // a new home, one look per frame
        const x = Math.floor((c.tx + (R() - 0.5) * 2 * reach) / HOME_CELL), z = Math.floor((c.tz + (R() - 0.5) * 2 * reach) / HOME_CELL), l = x >= 0 && z >= 0 && x < this.cells && this.homes.get(z * this.cells + x);
        if (l) {
          const k = Math.floor(R() * l.length / 4) * 4;
          q.x = l[k]; q.y = l[k + 1]; q.z = l[k + 2]; q.wet = l[k + 3]; q.dead = (q.wet && c.dist > 38) || Math.abs(q.x - c.tx) > reach || Math.abs(q.z - c.tz) > reach;
          this.birds.setColorAt(FIRST_FLUTTER + i, q.wet ? this.dragon : this.fluCol[(R() * 5) | 0]); this.birds.instanceColor.needsUpdate = true;
          this.pace.setZ(FIRST_FLUTTER + i, q.wet ? 2 : 1); this.pace.needsUpdate = true;
        }
        continue;
      }
      q.s = close && !far && !q.dead && !(q.wet && c.dist > 40) ? Math.min(1, q.s + dt * 2) : Math.max(0, q.s - dt * 3);
      if (q.s <= 0) { this._off(FIRST_FLUTTER + i, 1); if (far) q.dead = true; continue; }
      const p = t + q.ph;
      if (q.wet) {   // darts, then hangs still
        const g = Math.floor(p / 1.6), k = Math.min(1, (p / 1.6 - g) * 4), h = (n) => { const s = Math.sin(n * 12.9898 + q.ph) * 43758.5453; return (s - Math.floor(s) - 0.5) * 2.4; };
        const x0 = h(g), z0 = h(g + 0.37), x1 = h(g + 1), z1 = h(g + 1.37);
        this._set(FIRST_FLUTTER + i, q.x + x0 + (x1 - x0) * k, q.y + 0.75 + Math.sin(p * 1.3) * 0.12, q.z + z0 + (z1 - z0) * k, Math.atan2(x1 - x0, z1 - z0), 0, 0, 0.17 * q.s);
      } else {
        const x = Math.sin(p * 0.43) * 0.9 + Math.sin(p * 1.2) * 0.35, z = Math.cos(p * 0.37) * 0.9 + Math.sin(p * 0.92) * 0.35;
        this._set(FIRST_FLUTTER + i, q.x + x, q.y + 0.5 + Math.abs(Math.sin(p * 1.6 + Math.sin(p * 0.7))) * 0.24 + Math.sin(p * 0.6) * 0.14, q.z + z, Math.atan2(Math.cos(p * 0.43) * 0.387 + Math.cos(p * 1.2) * 0.42, -Math.sin(p * 0.37) * 0.333 + Math.cos(p * 0.92) * 0.322), -0.2, Math.sin(p * 1.1) * 0.3, 0.2 * q.s);
      }
    }
  }

  _leap(dt) {
    const r = this.r, q = this.leap, c = r.cam, R = this.rnd;
    if (q.t > 3) {
      if (this.fish.visible || this.rings[0].visible) this.fish.visible = this.rings[0].visible = this.rings[1].visible = false;
      if ((q.wait -= dt) > 0) return;
      q.wait = 0.4;
      if (c.dist > 60) return;
      const x = c.tx + (R() - 0.5) * c.dist * 1.1, z = c.tz + (R() - 0.5) * c.dist * 0.8, N = r.N;
      if (x < 2 || z < 2 || x > N - 2 || z > N - 2 || r.game.map.tiles[(z | 0) * N + (x | 0)] !== 4 || r.heightAt(x, z) > -0.45 || r._fogAt(x, z) !== 2) return;
      q.x = x; q.z = z; q.a = R() * 6.283; q.t = 0; q.wait = 7 + R() * 9;
    }
    q.t += dt;
    const f = this.fish, k = q.t / 0.85;
    f.visible = k < 1;
    if (f.visible) { f.rotation.set(-1.0 + k * 2.0, q.a, 0, 'YXZ'); f.position.set(q.x + Math.sin(q.a) * (k - 0.5) * 0.9, 2.2 * k * (1 - k) - 0.06, q.z + Math.cos(q.a) * (k - 0.5) * 0.9); f.updateMatrix(); f.matrixWorld.copy(f.matrix); }
    for (let i = 0; i < 2; i++) {
      const m = this.rings[i], a = q.t - i * 0.85, s = i ? 0.45 : -0.45;
      m.visible = a > 0 && a < 1.7; if (!m.visible) continue;
      m.position.set(q.x + Math.sin(q.a) * s, 0.03, q.z + Math.cos(q.a) * s); m.scale.setScalar(0.1 + a * 0.5); m.updateMatrix(); m.matrixWorld.copy(m.matrix);
      m.material.opacity = 0.5 * (1 - a / 1.7);
    }
  }

  dispose() { if (this.birds) { this.birds.dispose(); this.depth.dispose(); } this.plants = []; this.homes = null; }
}
