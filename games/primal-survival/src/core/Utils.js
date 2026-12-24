// Shared maths, seeded random numbers and noise.
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a));
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const dampAngle = (a, b, k, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-k * dt));
export const turnToward = (a, b, max) => a + clamp(wrapAngle(b - a), -max, max);
export const dist2 = (ax, az, bx, bz) => { const x = ax - bx, z = az - bz; return x * x + z * z; };
export const dist2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class RNG {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}
export const rnd = (a = 0, b = 1) => a + (b - a) * Math.random();
export const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const hash2 = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return (h ^ h >>> 16) >>> 0; };

export function weightedPick(list, r = Math.random()) {
  let sum = 0; for (const e of list) sum += e[1];
  r *= sum; for (const e of list) { r -= e[1]; if (r <= 0) return e[0]; }
  return list[list.length - 1][0];
}

export class Simplex {
  constructor(seed = 1) {
    const r = new RNG(seed), p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    this.perm = new Uint8Array(512); for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.gx = new Float32Array(512); this.gz = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const a = this.perm[i] / 256 * TAU; this.gx[i] = Math.cos(a); this.gz[i] = Math.sin(a); }
  }
  // Gradient noise, -1..1
  n2(x, y) {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, xi = X & 255, yi = Y & 255, P = this.perm, gx = this.gx, gz = this.gz;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = P[xi] + yi, b = P[xi + 1] + yi;
    const n00 = gx[a] * fx + gz[a] * fy, n10 = gx[b] * (fx - 1) + gz[b] * fy;
    const n01 = gx[a + 1] * fx + gz[a + 1] * (fy - 1), n11 = gx[b + 1] * (fx - 1) + gz[b + 1] * (fy - 1);
    return ((n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v) * 1.5;
  }
  n3(x, y, z) { // cheap pseudo-3D noise built from 2D slices
    const zi = Math.floor(z), f = z - zi, w = f * f * (3 - 2 * f);
    const a = this.n2(x + zi * 17.13, y + zi * 9.71), b = this.n2(x + (zi + 1) * 17.13, y + (zi + 1) * 9.71);
    return a + (b - a) * w;
  }
  fbm(x, y, o = 4, lac = 2, g = .5) { let a = 1, s = 0, n = 0; for (let i = 0; i < o; i++) { s += a * this.n2(x, y); n += a; a *= g; x = x * lac + 13.7; y = y * lac - 7.3; } return s / n; }
  ridged(x, y, o = 4) { let a = 1, s = 0, n = 0, prev = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(this.n2(x, y)); v *= v; s += a * v * prev; n += a; prev = v; a *= .5; x = x * 2.05 + 5.1; y = y * 2.05 + 3.7; } return s / n; }
}

export class Emitter {
  constructor() { this.m = new Map(); }
  on(e, f) { if (!this.m.has(e)) this.m.set(e, []); this.m.get(e).push(f); return () => { const a = this.m.get(e), i = a.indexOf(f); if (i >= 0) a.splice(i, 1); }; }
  emit(e, ...a) { const l = this.m.get(e); if (l) for (const f of l.slice()) f(...a); }
}

// Uniform-grid spatial hash for static circular colliders.
export class SpatialHash {
  constructor(cell = 8) { this.c = cell; this.m = new Map(); }
  key(x, z) { return (Math.floor(x / this.c) + 4096) * 16384 + Math.floor(z / this.c) + 4096; }
  add(o) { const k = this.key(o.x, o.z); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(o); o._k = k; }
  remove(o) { const a = this.m.get(o._k); if (!a) return; const i = a.indexOf(o); if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); } if (!a.length) this.m.delete(o._k); }
  query(x, z, r, out = []) {
    out.length = 0; const c = this.c, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = this.m.get((i + 4096) * 16384 + j + 4096); if (a) for (const o of a) out.push(o); }
    return out;
  }
}
export const fmt = n => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n));
export const uid = () => Math.random().toString(36).slice(2, 10);
