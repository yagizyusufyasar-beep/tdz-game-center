/* ==========================================================================
   ISLAND ROYALE — MATH, NOISE, TERRAIN & GEOMETRY UTILITIES
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR;

  /* ------------------------------------------------------------------ MATH */
  IR.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  IR.lerp = (a, b, t) => a + (b - a) * t;
  IR.invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
  IR.smoothstep = (a, b, x) => {
    const t = IR.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  IR.damp = (cur, target, lambda, dt) => IR.lerp(cur, target, 1 - Math.exp(-lambda * dt));
  IR.dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  IR.distSq2D = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
  IR.wrapAngle = (a) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  IR.angleDelta = (from, to) => IR.wrapAngle(to - from);
  IR.lerpAngle = (a, b, t) => a + IR.angleDelta(a, b) * t;
  IR.dampAngle = (a, b, lambda, dt) => a + IR.angleDelta(a, b) * (1 - Math.exp(-lambda * dt));
  IR.yawTo = (dx, dz) => Math.atan2(dx, -dz); // yaw 0 = north (-Z), positive clockwise
  IR.yawDir = (yaw) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
  IR.formatTime = (sec) => {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  };
  IR.formatClock = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  };
  IR.escapeHtml = (str) => String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  IR.rr = (a, b) => a + Math.random() * (b - a);
  IR.ri = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  IR.chance = (p) => Math.random() < p;
  IR.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  IR.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  };
  IR.weightedPick = (weights) => {
    // weights: array of numbers OR object {key: number}
    if (Array.isArray(weights)) {
      let total = 0; for (const w of weights) total += w;
      let r = Math.random() * total;
      for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return i; }
      return weights.length - 1;
    }
    const keys = Object.keys(weights);
    let total = 0; for (const k of keys) total += weights[k];
    let r = Math.random() * total;
    for (const k of keys) { r -= weights[k]; if (r <= 0) return k; }
    return keys[keys.length - 1];
  };

  /* ------------------------------------------------------------------ RNG */
  IR.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  IR.hashStr = function (s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };

  /* ------------------------------------------------------------------ VALUE NOISE */
  function hash2i(ix, iz, seed) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, z, seed) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2i(ix, iz, seed), b = hash2i(ix + 1, iz, seed);
    const c = hash2i(ix, iz + 1, seed), d = hash2i(ix + 1, iz + 1, seed);
    return IR.lerp(IR.lerp(a, b, ux), IR.lerp(c, d, ux), uz);
  }
  IR.noise2 = vnoise;
  IR.fbm = function (x, z, oct, seed) {
    oct = oct || 4; seed = seed || 0;
    let amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += vnoise(x * freq + i * 13.37, z * freq - i * 7.11, seed + i * 17) * amp;
      norm += amp; amp *= 0.5; freq *= 2.03;
    }
    return sum / norm;
  };

  /* ------------------------------------------------------------------ RAW ISLAND HEIGHT */
  IR.rawHeightAt = function (x, z) {
    const d = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    const coastN = IR.fbm(x * 0.0034 + 13.1, z * 0.0034 - 7.7, 4, 17);
    const coast = 494 + 34 * Math.sin(ang * 3 + 0.9) + 20 * Math.sin(ang * 5 + 2.1) + (coastN - 0.5) * 72;
    const land = 1 - IR.smoothstep(coast - 66, coast + 32, d);
    if (land <= 0.001) return -11 - (d - coast) * 0.004;
    const base = -11 + land * 15.2;
    const mask = IR.smoothstep(0.03, 0.36, land);
    const hills = IR.fbm(x * 0.0052 + 4.3, z * 0.0052 + 9.1, 4, 31);
    const detail = IR.fbm(x * 0.021 - 2.2, z * 0.021 + 6.6, 3, 43);
    let h = base + mask * (8 + (hills - 0.46) * 42 + (detail - 0.5) * 6.5);

    // North-east mountain (for dramatic silhouette and snow cap)
    const mdx = (x - 285) * 0.95, mdz = (z + 265) * 0.85;
    const md = Math.hypot(mdx, mdz);
    if (md < 185) {
      const mMask = 1 - IR.smoothstep(18, 185, md);
      const rid = 1 - Math.abs(2 * IR.fbm(x * 0.012 + 3.7, z * 0.012 - 8.1, 4, 77) - 1);
      h += mask * mMask * (28 + rid * rid * 94);
    }
    // Western highlands
    const wd = Math.hypot((x + 250) * 1.05, (z - 118) * 0.88);
    if (wd < 160) {
      const wMask = 1 - IR.smoothstep(0, 160, wd);
      const wRid = 1 - Math.abs(2 * IR.fbm(x * 0.015 + 1.1, z * 0.015 + 2.3, 3, 91) - 1);
      h += mask * wMask * (13 + wRid * 32);
    }
    // Eastern ridge near Radio Ridge
    const ed = Math.hypot((x - 238) * 1.0, (z - 150) * 1.15);
    if (ed < 120) {
      const eMask = 1 - IR.smoothstep(0, 120, ed);
      h += mask * eMask * 22;
    }
    return h;
  };

  /* Height function that includes flattened building pads (set up by World). */
  IR.heightAt = function (x, z) {
    const pads = IR.pads;
    if (!pads || !pads.length) return IR.rawHeightAt(x, z);
    let h = -9999;
    let touched = false;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (x >= p.x1 && x <= p.x2 && z >= p.z1 && z <= p.z2) return p.h; // building footprints are always perfectly flat
    }
    h = IR.rawHeightAt(x, z);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (x < p.x1 - p.margin || x > p.x2 + p.margin || z < p.z1 - p.margin || z > p.z2 + p.margin) continue;
      const dx = x < p.x1 ? p.x1 - x : (x > p.x2 ? x - p.x2 : 0);
      const dz = z < p.z1 ? p.z1 - z : (z > p.z2 ? z - p.z2 : 0);
      const dd = Math.sqrt(dx * dx + dz * dz);
      if (dd < p.margin) {
        const t = 1 - IR.smoothstep(0, p.margin, dd);
        h = h + (p.h - h) * t;
        touched = true;
      }
    }
    return h;
  };
  IR.pads = [];

  IR.slopeAt = function (x, z) {
    const e = 2.0;
    const hx = IR.heightAt(x + e, z) - IR.heightAt(x - e, z);
    const hz = IR.heightAt(x, z + e) - IR.heightAt(x, z - e);
    return Math.hypot(hx, hz) / (2 * e);
  };

  /* ------------------------------------------------------------------ COLOR CACHE */
  const colorCache = new Map();
  IR.color = function (c) {
    if (c && c.isColor) return c;
    let col = colorCache.get(c);
    if (!col) { col = new THREE.Color(c); colorCache.set(c, col); }
    return col;
  };

  /* ------------------------------------------------------------------ GEOMETRY BUILDER
     Merges many primitives with per-vertex colors into one indexed BufferGeometry. */
  const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
  const _m4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _v = new THREE.Vector3();
  const _n3 = new THREE.Matrix3();

  class GeoBuilder {
    constructor() {
      this.pos = []; this.norm = []; this.col = []; this.idx = [];
      this.count = 0;
    }
    addGeometry(geom, matrix, color) {
      const c = IR.color(color);
      const p = geom.attributes.position, n = geom.attributes.normal;
      if (!p) return this;
      _n3.getNormalMatrix(matrix);
      const base = this.count;
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
        this.pos.push(_v.x, _v.y, _v.z);
        if (n) {
          _v.fromBufferAttribute(n, i).applyMatrix3(_n3).normalize();
          this.norm.push(_v.x, _v.y, _v.z);
        } else this.norm.push(0, 1, 0);
        this.col.push(c.r, c.g, c.b);
      }
      this.count += p.count;
      if (geom.index) {
        const ia = geom.index.array;
        for (let i = 0; i < ia.length; i++) this.idx.push(base + ia[i]);
      } else {
        for (let i = 0; i < p.count; i++) this.idx.push(base + i);
      }
      return this;
    }
    _apply(cx, cy, cz, sx, sy, sz, color, ry, rx, rz) {
      _e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
      _q.setFromEuler(_e);
      _m4.compose(new THREE.Vector3(cx, cy, cz), _q, new THREE.Vector3(sx, sy, sz));
      return _m4;
    }
    addBox(cx, cy, cz, sx, sy, sz, color, ry, rx, rz) {
      return this.addGeometry(UNIT_BOX, this._apply(cx, cy, cz, sx, sy, sz, color, ry, rx, rz), color);
    }
    addCylinder(cx, cy, cz, rTop, rBot, h, color, seg, ry, rx, rz) {
      const g = new THREE.CylinderGeometry(rTop, rBot, h, seg || 8, 1, false);
      this.addGeometry(g, this._apply(cx, cy, cz, 1, 1, 1, color, ry, rx, rz), color);
      g.dispose();
      return this;
    }
    addCone(cx, cy, cz, r, h, color, seg, ry, rx, rz) {
      const g = new THREE.ConeGeometry(r, h, seg || 8, 1, false);
      this.addGeometry(g, this._apply(cx, cy, cz, 1, 1, 1, color, ry, rx, rz), color);
      g.dispose();
      return this;
    }
    addSphere(cx, cy, cz, sx, sy, sz, color, wSeg, hSeg) {
      const g = new THREE.SphereGeometry(1, wSeg || 10, hSeg || 7);
      this.addGeometry(g, this._apply(cx, cy, cz, sx, sy, sz, color, 0, 0, 0), color);
      g.dispose();
      return this;
    }
    addIco(cx, cy, cz, sx, sy, sz, color, detail) {
      const g = new THREE.IcosahedronGeometry(1, detail || 0);
      this.addGeometry(g, this._apply(cx, cy, cz, sx, sy, sz, color, 0, 0, 0), color);
      g.dispose();
      return this;
    }
    addTri(a, b, c, color, doubleSided) {
      const col = IR.color(color);
      const ab = new THREE.Vector3().subVectors(b, a), ac = new THREE.Vector3().subVectors(c, a);
      const nrm = new THREE.Vector3().crossVectors(ab, ac).normalize();
      const push = (v) => { this.pos.push(v.x, v.y, v.z); this.norm.push(nrm.x, nrm.y, nrm.z); this.col.push(col.r, col.g, col.b); this.count++; };
      const base = this.count;
      push(a); push(b); push(c);
      this.idx.push(base, base + 1, base + 2);
      if (doubleSided) {
        const base2 = this.count;
        push(a); push(c); push(b);
        this.idx.push(base2, base2 + 1, base2 + 2);
      }
      return this;
    }
    build(material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.setIndex(this.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material);
      return mesh;
    }
    isEmpty() { return this.count === 0; }
  }
  IR.GeoBuilder = GeoBuilder;

  /* Shared materials (created lazily after renderer config in game.js) */
  IR.materials = {};
  IR.initMaterials = function () {
    const M = IR.materials;
    M.vertex = new THREE.MeshLambertMaterial({ vertexColors: true });
    M.vertexFlat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    M.vertexDouble = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    M.vertexDark = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x9a9a9a });
    M.viewmodel = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2b2b2b });
    return M;
  };

  /* ------------------------------------------------------------------ MISC HELPERS */
  IR.closestPointOnSegment = function (px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-8) return { x: ax, z: az, t: 0 };
    let t = ((px - ax) * dx + (pz - az) * dz) / l2;
    t = IR.clamp(t, 0, 1);
    return { x: ax + dx * t, z: az + dz * t, t };
  };

  IR.pointInRect = function (x, z, r, pad) {
    pad = pad || 0;
    return x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;
  };

  /* Circle vs AABB push-out. Returns true if it moved pos. box: {minX,maxX,minZ,maxZ} */
  IR.pushOutAABB = function (pos, radius, box) {
    const cx = IR.clamp(pos.x, box.minX, box.maxX);
    const cz = IR.clamp(pos.z, box.minZ, box.maxZ);
    let dx = pos.x - cx, dz = pos.z - cz;
    let d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) return false;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const push = radius - d;
      pos.x += (dx / d) * push; pos.z += (dz / d) * push;
      return true;
    }
    // Center is inside the box: push out along the nearest face.
    const left = pos.x - box.minX, right = box.maxX - pos.x;
    const top = pos.z - box.minZ, bottom = box.maxZ - pos.z;
    const m = Math.min(left, right, top, bottom);
    if (m === left) pos.x = box.minX - radius;
    else if (m === right) pos.x = box.maxX + radius;
    else if (m === top) pos.z = box.minZ - radius;
    else pos.z = box.maxZ + radius;
    return true;
  };

  /* Ray vs AABB slab test. Returns t or Infinity if no hit in [0, maxT]. */
  IR.rayAABB = function (ox, oy, oz, dx, dy, dz, box, maxT) {
    let tmin = 0, tmax = maxT;
    if (Math.abs(dx) < 1e-9) { if (ox < box.minX || ox > box.maxX) return Infinity; }
    else {
      let t1 = (box.minX - ox) / dx, t2 = (box.maxX - ox) / dx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
    if (Math.abs(dy) < 1e-9) { if (oy < box.minY || oy > box.maxY) return Infinity; }
    else {
      let t1 = (box.minY - oy) / dy, t2 = (box.maxY - oy) / dy;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
    if (Math.abs(dz) < 1e-9) { if (oz < box.minZ || oz > box.maxZ) return Infinity; }
    else {
      let t1 = (box.minZ - oz) / dz, t2 = (box.maxZ - oz) / dz;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
    return tmin;
  };

  /* Ray vs sphere; returns t or -1. sphere {x,y,z,r} */
  IR.raySphere = function (ox, oy, oz, dx, dy, dz, sx, sy, sz, r) {
    const mx = ox - sx, my = oy - sy, mz = oz - sz;
    const b = mx * dx + my * dy + mz * dz;
    const c = mx * mx + my * my + mz * mz - r * r;
    if (c > 0 && b > 0) return -1;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : -1;
  };

  IR.rotateLocal = function (lx, lz, rot) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: lx * c + lz * s, z: -lx * s + lz * c };
  };
})();
