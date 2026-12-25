// Aevum - the land. One of several characters is drawn for the map type; the ways between the towns are laid first, then
// ranges, rivers, coasts and lakes fill what is left, and running water carves ridges and valleys out of all of it
// (docs-buyu/kara.md has the thinking). The world runs on B tiles past the map's edge.
// Part of the simulation: seeded integer hashes and dmath only, the same land on every client.
import { dsin, dcos, datan2, dhypot, sq } from './dmath.js';
import { rngOf } from './mapscript.js';

// tile types (as in game.js): 0 grass, 2 bare earth, 3 shallow (ford), 4 deep water, 5 rock, 6 forest
const PI = 3.14159265358979, TAU = PI * 2;
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const root4 = (x) => Math.sqrt(Math.sqrt(x));
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

// gradient noise, about -1..1
const GX = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071], GZ = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const gh = (x, z, s) => { let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) & 7; };
export function noise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = gh(xi, zi, s), b = gh(xi + 1, zi, s), c = gh(xi, zi + 1, s), d = gh(xi + 1, zi + 1, s);
  const A = GX[a] * fx + GZ[a] * fz, C = GX[c] * fx + GZ[c] * (fz - 1);
  const top = A + (GX[b] * (fx - 1) + GZ[b] * fz - A) * u, bot = C + (GX[d] * (fx - 1) + GZ[d] * (fz - 1) - C) * u;
  return (top + (bot - top) * w) * 1.5;
}

// chiselled rock: blocks about c tiles across that rise from their creases (0) to their middles
const jit = (i, j, s) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function blocks(x, z, c, s) {
  const i = Math.floor(x / c), j = Math.floor(z / c); let a = 1e9, b = 1e9;
  for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) { const d = dhypot(x - (p + 0.1 + 0.8 * jit(p, q, s)) * c, z - (q + 0.1 + 0.8 * jit(p, q, s + 1)) * c); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return b - a;
}

// a coarse sheet over the world, a node every c tiles; fine() lays a smooth cubic surface through it for every tile corner
class Sheet {
  constructor(M, c) {
    this.M = M; this.c = c; this.n = Math.ceil(M / c) + 5;
    const V = M + 1; this.at = new Int32Array(V); this.w = new Float64Array(V * 4);
    for (let i = 0; i < V; i++) {
      const u = i / c + 2, k = Math.floor(u), t = u - k; this.at[i] = k - 1;
      this.w[i * 4] = (1 - t) * (1 - t) * (1 - t) / 6; this.w[i * 4 + 1] = (3 * t * t * t - 6 * t * t + 4) / 6;
      this.w[i * 4 + 2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6; this.w[i * 4 + 3] = t * t * t / 6;
    }
  }
  make(v = 0) { return new Float64Array(this.n * this.n).fill(v); }
  each(f) { const { n, c } = this; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) f(k, (i - 2) * c, (j - 2) * c); }
  fine(F) {
    const { M, n, at, w } = this, V = M + 1, row = new Float64Array(n * V), out = new Float32Array(V * V);
    for (let j = 0; j < n; j++) for (let x = 0; x < V; x++) { const k = j * n + at[x], q = x * 4; row[j * V + x] = F[k] * w[q] + F[k + 1] * w[q + 1] + F[k + 2] * w[q + 2] + F[k + 3] * w[q + 3]; }
    for (let z = 0; z < V; z++) {
      const a = at[z] * V, q = z * 4, w0 = w[q], w1 = w[q + 1], w2 = w[q + 2], w3 = w[q + 3];
      for (let x = 0; x < V; x++) out[z * V + x] = row[a + x] * w0 + row[a + V + x] * w1 + row[a + 2 * V + x] * w2 + row[a + 3 * V + x] * w3;
    }
    return out;
  }
  get(F, x, z) { const { n, c } = this; return F[clamp(Math.round(z / c) + 2, 0, n - 1) * n + clamp(Math.round(x / c) + 2, 0, n - 1)]; }
  // lowers D to the distance from a line of [x, z, half width] minus its half width there
  line(D, pts, reach) {
    const { n, c } = this;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az, aw] = pts[i - 1], [bx, bz, bw] = pts[i], ux = bx - ax, uz = bz - az, L = ux * ux + uz * uz || 1e-9, R = reach + Math.max(aw, bw);
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - R) / c + 2)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + R) / c + 2));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz) - R) / c + 2)), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + R) / c + 2));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const x = (k - 2) * c, z = (j - 2) * c, t = clamp(((x - ax) * ux + (z - az) * uz) / L, 0, 1);
        const d = dhypot(x - ax - ux * t, z - az - uz * t) - (aw + (bw - aw) * t), q = j * n + k;
        if (d < D[q]) D[q] = d;
      }
    }
    return D;
  }
  // the same zero line with true distances on both sides (land +, water -)
  distances(F) {
    const { n, c } = this, D = this.make(1e4);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i, f = F[k]; let a = 1e4, b = 1e4;
      for (const q of [k - 1, k + 1]) if ((F[q] > 0) !== (f > 0)) a = Math.min(a, c * Math.abs(f) / (Math.abs(f) + Math.abs(F[q]) + 1e-9));
      for (const q of [k - n, k + n]) if ((F[q] > 0) !== (f > 0)) b = Math.min(b, c * Math.abs(f) / (Math.abs(f) + Math.abs(F[q]) + 1e-9));
      if (a < 1e4 || b < 1e4) D[k] = a < 1e4 && b < 1e4 ? a * b / Math.max(1e-6, dhypot(a, b)) : Math.min(a, b);
    }
    const step = (k) => {
      const a = Math.min(D[k - 1], D[k + 1]), b = Math.min(D[k - n], D[k + n]), m = Math.min(a, b);
      if (m >= D[k]) return;
      const d = Math.abs(a - b) >= c ? m + c : (a + b + Math.sqrt(2 * c * c - (a - b) * (a - b))) / 2; if (d < D[k]) D[k] = d;
    };
    for (let r = 0; r < 2; r++) {
      for (let j = 1; j < n - 1; j++) { for (let i = 1; i < n - 1; i++) step(j * n + i); for (let i = n - 2; i > 0; i--) step(j * n + i); }
      for (let j = n - 2; j > 0; j--) { for (let i = 1; i < n - 1; i++) step(j * n + i); for (let i = n - 2; i > 0; i--) step(j * n + i); }
    }
    for (let i = 0; i < n; i++) for (const [e, q] of [[i, n + i], [(n - 1) * n + i, (n - 2) * n + i], [i * n, i * n + 1], [i * n + n - 1, i * n + n - 2]]) D[e] = D[q];
    for (let k = 0; k < n * n; k++) if (F[k] <= 0) D[k] = -D[k];
    return D;
  }
}

// Running water: the land rises by U (the slope a crest settles at) while streams, stronger the more land drains into
// them, cut it down towards the fixed ground (base: water and valley floors). Ridges branch and valleys join by themselves.
function erode(g, h, U, base, rounds, dt) {
  const { n, c } = g, NN = n * n, rank = new Int32Array(NN), down = new Int32Array(NN), order = new Int32Array(NN), area = new Float64Array(NN), lev = new Float64Array(NN);
  const nb = [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1], len = [c, c, c, c, c * 1.41421356, c * 1.41421356, c * 1.41421356, c * 1.41421356];
  const heap = new Int32Array(NN + 1), tmp = new Float64Array(NN), rim = new Uint8Array(NN);
  for (let i = 0; i < n; i++) rim[i] = rim[(n - 1) * n + i] = rim[i * n] = rim[i * n + n - 1] = 1;
  for (let r = 0; r < rounds; r++) {
    let size = 0, cnt = 0; rank.fill(-1);
    const less = (a, b) => lev[a] < lev[b] || (lev[a] === lev[b] && a < b);
    const push = (k) => { let i = size++; while (i > 0) { const p = (i - 1) >> 1; if (!less(k, heap[p])) break; heap[i] = heap[p]; i = p; } heap[i] = k; };
    const pop = () => { const top = heap[0], k = heap[--size]; let i = 0; for (;;) { let q = 2 * i + 1; if (q >= size) break; if (q + 1 < size && less(heap[q + 1], heap[q])) q++; if (!less(heap[q], k)) break; heap[i] = heap[q]; i = q; } heap[i] = k; return top; };
    for (let k = 0; k < NN; k++) { area[k] = 1; if (rim[k] || base[k]) { lev[k] = h[k]; rank[k] = NN; push(k); } }
    while (size) {
      const k = pop(); rank[k] = cnt; order[cnt++] = k; down[k] = k;
      if (rim[k]) continue;
      let best = 0;
      for (let q = 0; q < 8; q++) {
        const j = k + nb[q];
        if (rank[j] < 0) { lev[j] = Math.max(h[j], lev[k] + 1e-4); rank[j] = NN; push(j); }
        else if (rank[j] < rank[k]) { const s = (lev[k] - lev[j]) / len[q]; if (s > best) { best = s; down[k] = j; } }
      }
    }
    for (let i = cnt - 1; i >= 0; i--) { const k = order[i]; if (down[k] !== k) area[down[k]] += area[k]; }
    for (let i = 0; i < cnt; i++) {
      const k = order[i], j = down[k]; if (j === k || base[k] || rim[k]) continue;
      const f = Math.sqrt(area[k]) * dt / (Math.abs(j - k) === 1 || Math.abs(j - k) === n ? c : c * 1.41421356);
      h[k] = (h[k] + U[k] * dt + f * h[j]) / (1 + f);
    }
    tmp.set(h);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (!base[k]) h[k] += ((tmp[k - 1] + tmp[k + 1] + tmp[k - n] + tmp[k + n]) * 0.25 - tmp[k]) * 0.35; }
  }
  return h;
}

// a smooth curve through [x, z, half width] points, a point every ~2 tiles, wandering sideways by up to wig
function curve(P, wig, seed) {
  const out = [];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 2] || P[i - 1], b = P[i - 1], c = P[i], d = P[i + 1] || c, n = Math.max(2, Math.ceil(dhypot(c[0] - b[0], c[1] - b[1]) / 2));
    for (let s = i === 1 ? 0 : 1; s <= n; s++) {
      const t = s / n, v = (k) => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])));
      out.push([v(0), v(1), lerp(b[2], c[2], t)]);
    }
  }
  if (wig) {
    const n = out.length, src = out.map((p) => p.slice());
    for (let i = 1; i < n - 1; i++) {
      const ux = src[i + 1][0] - src[i - 1][0], uz = src[i + 1][1] - src[i - 1][1], L = dhypot(ux, uz) || 1, e = Math.min(1, Math.min(i, n - 1 - i) / 9) * wig;
      const o = noise(i / 13, seed * 0.37 + 0.5, seed) * e; out[i][0] -= uz / L * o; out[i][1] += ux / L * o;
    }
  }
  return out;
}

export const LAND_VERSION = 2;   // cfg.landVersion of new games; without it a match keeps the land of mapscript.js

const KINDS = {
  river: ['loops', 'confluence', 'gorge', 'eyot', 'delta'],
  continent: ['spine', 'gulf', 'necks', 'capes'],
  highlands: ['valleys', 'table', 'wall', 'crown', 'ridges'],
  plains: ['downs', 'ponds', 'lazy', 'lonehill'],
  inlandsea: ['round', 'long', 'isles', 'hourglass'],
  islands: ['prize', 'longisles', 'crescents', 'skerries'],
  danger: ['crater', 'rift', 'arena', 'shards'],
};
export const LAND_KINDS = KINDS;

// Ground round a landmark where a deposit would press against it or vanish behind it: 3.5 tiles all round and, seen
// from the usual camera in the south, the strip it covers to the north (half its width, its length). An arch or a shrine
// may be drawn up to 6 tiles beside its mark, where the ground is level (landmarks.js _place): more room round those.
const COVER = { greattree: [10, 16], colossus: [6, 12.5], ruin: [6.5, 14], arch: [7, 12], falls: [7, 12], stones: [5, 9], shrine: [5, 7], wreck: [6, 7], ribs: [7, 6] };
export function byMark(marks, x, z, more = 0) {
  for (const m of marks) { const u = Math.abs(x - m.x), v = m.z - z, c = COVER[m.kind]; if (dhypot(u, v) < m.r + (m.kind === 'arch' || m.kind === 'shrine' ? 6 : 3.5) + more || (v > 0 && u < c[0] + more && v < c[1] + more)) return true; }
  return false;
}

class Land {
  constructor(type, N, starts, seed, kind) {
    const B = (this.B = 96), M = (this.M = N + 2 * B);
    this.type = type; this.N = N; this.seed = seed; this.rnd = rngOf(seed + 7919 * (1 + Object.keys(KINDS).indexOf(type)));
    for (let i = 0; i < 4; i++) this.rnd();
    this.S = starts.map((s) => [s[0] + B, s[1] + B]); this.na = starts.length;
    this.mid = B + N / 2; this.k = N / 192;
    this.g = new Sheet(M, N <= 256 ? 3 : 4);
    const ks = KINDS[type].filter((k) => this.na < 5 || k !== 'table'); this.kind = ks.includes(kind) ? kind : ks[(this.rnd() * ks.length) | 0];
    let gap = 1e9; for (let i = 0; i < this.na; i++) for (let j = 0; j < i; j++) gap = Math.min(gap, dhypot(this.S[i][0] - this.S[j][0], this.S[i][1] - this.S[j][1]));
    this.gap = gap; this.home = clamp(gap * 0.42, 17, 27);   // ground round a town that ridges, rivers and lakes stay out of
    this.ways = []; this.fields = []; this.ranges = []; this.mounts = []; this.lakes = []; this.rivers = []; this.gulfs = []; this.capes = []; this.isles = []; this.reefs = [];
    this.table = null; this.sea = null; this.prizes = []; this.relief = 0.11; this.rim = { rock: 0.42, reach: 1, sea: 0 }; this.grain = this.rnd() * PI;
    // the board's frame: u runs from town to town (two players) or any way that suits, v across it
    this.Q = this.S.slice(); if (this.na === 1) this.Q.push([2 * this.mid - this.S[0][0], 2 * this.mid - this.S[0][1]]);
    if (dhypot(this.Q[0][0] - this.Q[1][0], this.Q[0][1] - this.Q[1][1]) < N * 0.3 && this.na === 1) this.Q[1] = [this.mid + (this.S[0][0] > this.mid ? -0.33 : 0.33) * N, this.mid + (this.S[0][1] > this.mid ? -0.2 : 0.2) * N];
    this.wade = type === 'danger';   // its lakes are waded where a way meets them; elsewhere the way gets a causeway
    this.two = this.Q.length === 2; this.side = this.rnd() < 0.5 ? 1 : -1; this.frame(0);
  }
  R(a, b) { return a + this.rnd() * (b - a); }
  RI(a, b) { return a + ((this.rnd() * (b - a + 1)) | 0); }
  frame(turn) {
    const Q = this.Q;
    if (this.two) { const a = datan2(Q[1][1] - Q[0][1], Q[1][0] - Q[0][0]) + turn; this.ex = dcos(a); this.ez = dsin(a); this.ox = (Q[0][0] + Q[1][0]) / 2; this.oz = (Q[0][1] + Q[1][1]) / 2; }
    else { this.ex = dcos(turn); this.ez = dsin(turn); this.ox = this.oz = this.mid; }
  }
  // a point of the board: u, v in map sizes from its middle; kept `m` tiles inside the map (m < 0: anywhere)
  P(u, v, w = 6, m = 15) {
    const N = this.N, B = this.B; v *= this.side; let x = this.ox + (this.ex * u - this.ez * v) * N, z = this.oz + (this.ez * u + this.ex * v) * N;
    if (m >= 0) { x = clamp(x, B + m, B + N - m); z = clamp(z, B + m, B + N - m); }
    return [x, z, w];
  }
  town(x, z) { let m = 1e9; for (const s of this.S) { const d = dhypot(x - s[0], z - s[1]); if (d < m) m = d; } return m; }

  // ---- ways
  way(pts, wig = 5, short = false) { this.ways.push({ pts: curve(pts, wig, this.seed + this.ways.length * 17 + 3), short }); }
  field(p, r) { this.fields.push([p[0], p[1], r]); }
  prize(p, n = 1) { this.prizes.push([p[0], p[1], n]); }
  // the usual net: a short way past the hub and one or two long ones round it; with more towns spokes and a ring
  net(o = {}) {
    const Q = this.Q, w = o.w || 6.5, far = o.far || this.R(0.25, 0.33), hub = o.hub || this.P(this.R(-0.03, 0.03), this.R(-0.12, 0.12)); this.hub = hub;
    if (this.two) {
      const a = [Q[0][0], Q[0][1], 8], b = [Q[1][0], Q[1][1], 8];
      if (!o.noHub) this.way([a, [hub[0], hub[1], o.neck || w], b], 6, true);
      const low = o.sides || (this.rnd() < 0.55 ? [1, -1] : [this.rnd() < 0.5 ? 1 : -1]);
      for (const s of low) { const f = s * far * this.R(0.92, 1.08), sh = this.R(-0.08, 0.08); this.way([a, this.P(-0.17 + sh, f * 0.88, w + 2), this.P(0.17 + sh, f, w + 2), b], 7); if (s === low[0] && o.fields !== 0) this.field(this.P(sh, f), this.R(14, 18)); }
    } else {
      const T = Q.map((q, i) => ({ q, i, a: datan2(q[1] - this.mid, q[0] - this.mid) })).sort((p, q) => p.a - q.a || p.i - q.i), n = T.length;
      for (let i = 0; i < n; i++) {
        const s = T[i].q, t = T[(i + 1) % n].q;
        if (!o.noHub) this.way([[s[0], s[1], 8], [hub[0], hub[1], w]], 6, true);
        let da = T[(i + 1) % n].a - T[i].a; if (da <= 0) da += TAU;
        const am = T[i].a + da / 2, r = (o.ring || this.R(0.29, 0.36)) * this.N, p = [clamp(this.mid + dcos(am) * r, this.B + 15, this.B + this.N - 15), clamp(this.mid + dsin(am) * r, this.B + 15, this.B + this.N - 15), w + 1];
        this.way([[s[0], s[1], 8], p, [t[0], t[1], 8]], 5); if (n <= 4 && this.rnd() < 0.6 && o.fields !== 0) this.field(p, this.R(12, 16));
      }
    }
    if (!o.noHub) { this.field(hub, o.hubR || this.R(14, 19)); this.prize(hub, 2); }
  }

  // ---- rivers
  // a bending line through `at` (turning as real rivers do: the heading swings like a wave along the stream), both
  // ways to the end of the world, or only onward when from is set
  stream(at, ang, o) {
    const M = this.M, sd = (this.rnd() * 1e6) | 0, ph = this.rnd() * TAU, lam = o.lam, A = o.A;
    const run = (dir) => {
      const pts = []; let x = at[0], z = at[1];
      for (let s = 0; s < (o.max || M * 3); s += 1.5) {
        const h = ang + (A * dsin(TAU * dir * s / lam + ph) + noise(dir * s / (lam * 0.45) + 9.3, 0.5, sd) * (o.rough == null ? 0.45 : o.rough) - (o.from ? A * dsin(ph) * Math.max(0, 1 - s / lam * 2) : 0));
        x += dcos(h) * 1.5 * dir; z += dsin(h) * 1.5 * dir; if (x < -12 || z < -12 || x > M + 12 || z > M + 12) break; pts.push([x, z, 0]);
      }
      return pts;
    };
    const fwd = run(1), pts = o.from ? [[at[0], at[1], 0], ...fwd] : [...run(-1).reverse(), [at[0], at[1], 0], ...fwd];
    const R = this.home + o.w;
    for (let it = 0; it < 3; it++) {
      for (const p of pts) for (const s of this.S) { const dx = p[0] - s[0], dz = p[1] - s[1], d = dhypot(dx, dz) || 1; if (d < R * 1.35) { const e = R + (d / (R * 1.35)) * R * 0.35; p[0] = s[0] + dx / d * e; p[1] = s[1] + dz / d * e; } }
      for (let q = 0; q < 4; q++) for (let i = 1; i < pts.length - 1; i++) for (let c = 0; c < 2; c++) pts[i][c] = (pts[i - 1][c] + pts[i][c] * 2 + pts[i + 1][c]) / 4;
    }
    for (let i = 0; i < pts.length; i++) pts[i][2] = o.w * Math.max(0.85, 1.08 + 0.42 * noise(i / 19, 7.5, sd) + 0.2 * noise(i / 6, 3.5, sd));
    return pts;
  }
  // tries the rivers of a character in several turns of the board and keeps the one that leaves the towns most room
  rivered(make) {
    let best = null, bs = -1e9; const st = this.side;
    for (let t = 0; t < 10; t++) {
      this.side = this.two ? st : this.rnd() < 0.5 ? 1 : -1; const turn = this.two ? this.R(-0.4, 0.4) : this.rnd() * TAU; this.frame(turn);
      const rv = make(); let d = 1e9; for (const r of rv) for (let i = 0; i < r.length; i += 3) d = Math.min(d, this.town(r[i][0], r[i][1]));
      let s = Math.min(d, this.home + 12) - (this.two ? Math.abs(turn) * 4 : 0);
      if (this.two && !this.parts(rv)) s -= 100;
      if (s > bs) { bs = s; best = { turn, side: this.side, rv }; }
    }
    this.side = best.side; this.frame(best.turn); this.rivers.push(...best.rv);
    return best.rv;
  }
  parts(rv) { const [a, b] = this.Q; let n = 0; for (const r of rv) for (let i = 1; i < r.length; i++) if (cross(a, b, r[i - 1], r[i])) n++; return n > 0; }
  near(r, p) { let bi = 0, bd = 1e9; r.forEach((q, i) => { const d = dhypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } }); return bi; }
  // two towns: ways that cross the stream r square on, at the points nearest to the given places
  crossings(r, at, o = {}) {
    const [a, b] = this.Q;
    at.forEach((p, j) => {
      const i = clamp(this.near(r, p), 4, r.length - 5), c = r[i]; let nx = -(r[i + 4][1] - r[i - 4][1]), nz = r[i + 4][0] - r[i - 4][0]; const L = dhypot(nx, nz) || 1; nx /= L; nz /= L;
      if (nx * (b[0] - a[0]) + nz * (b[1] - a[1]) < 0) { nx = -nx; nz = -nz; }
      const e = 15 + c[2], w = j === 0 && o.neck ? o.neck : 7;
      this.way([[a[0], a[1], 8], [c[0] - nx * e, c[1] - nz * e, w + 1], [c[0], c[1], w], [c[0] + nx * e, c[1] + nz * e, w + 1], [b[0], b[1], 8]], 3, j === 0);
      if (j === 0) this.hub = [c[0], c[1], w]; if (j < 2) for (const s of [-1, 1]) if (j === 0 || s === 1) this.field([c[0] + nx * s * (e + 6), c[1] + nz * s * (e + 6)], this.R(12, 16));
    });
  }

  // ---- the characters
  plan() {
    const R = (a, b) => this.R(a, b), k = this.k, two = this.two, N = this.N, up = Math.sqrt(k);
    const range = (pts, u, wig = 9) => this.ranges.push({ pts: curve(pts, wig, this.seed + 91 + this.ranges.length * 13), u });
    const mount = (p, a, b, ang, u) => this.mounts.push([p[0], p[1], a, b, ang, u]);
    const lake = (p, a, b, ang) => this.lakes.push([p[0], p[1], a, b, ang]);
    const rw = R(2.7, 3.7) * root4(k), eAng = () => datan2(this.ez, this.ex);
    switch (this.type + ' ' + this.kind) {
      // -- river
      case 'river loops': {
        const [r] = this.rivered(() => [this.stream(this.P(R(-0.05, 0.05), R(-0.1, 0.1)), eAng() + PI / 2, { A: R(0.95, 1.3), lam: clamp(R(0.55, 0.85) * N, 90, 230), w: rw })]);
        if (two) this.crossings(r, [this.P(0, R(-0.08, 0.08)), this.P(0, R(0.27, 0.36)), this.P(0, -R(0.27, 0.36))]); else this.net();
        for (let i = 0, n = this.RI(1, 3); i < n; i++) { const q = r[(r.length * R(0.3, 0.7)) | 0], s = this.rnd() < 0.5 ? 1 : -1, a = R(0, TAU); this.gulfs.push(curve([[q[0] + s * 17, q[1] - 10, 1.5], [q[0] + s * 24, q[1], 3], [q[0] + s * 17 + dcos(a) * 3, q[1] + 11, 1.5]], 0, 1)); }
        if (two) this.prize(this.hub, 2);
        this.fill({ mount: 0.4, hill: 0.4, lake: 0.2 }, 1); break;
      }
      case 'river confluence': {
        const rv = this.rivered(() => { const J = this.P(R(-0.03, 0.03), -R(0.1, 0.17)), v = eAng() + PI / 2 * this.side, b = R(0.42, 0.62), o = { A: R(0.3, 0.55), lam: R(0.4, 0.6) * N, from: 1 }; return [this.stream(J, v + PI, { ...o, w: rw * 1.35 }), this.stream(J, v + b, { ...o, w: rw }), this.stream(J, v - b, { ...o, w: rw * 0.9 })]; });
        const tongue = this.P(0, R(0.1, 0.16));
        if (two) { const [a, b] = this.Q, f = this.P(0, -R(0.31, 0.37)), i = this.near(rv[0], f), c = rv[0][i]; this.way([[a[0], a[1], 8], [tongue[0], tongue[1], 7], [b[0], b[1], 8]], 4, true); this.way([[a[0], a[1], 8], this.P(-0.13, -0.3, 8), [c[0], c[1], 7], this.P(0.13, -0.3, 8), [b[0], b[1], 8]], 3); const h = this.P(0, R(0.34, 0.4), 7); if (this.rnd() < 0.6) this.way([[a[0], a[1], 8], h, [b[0], b[1], 8]], 5); this.field(tongue, R(14, 18)); this.field(this.P(0.15, -0.3), 14); this.hub = tongue; this.prize(tongue, 2); } else this.net({ hub: this.P(0, 0.06) });
        this.fill({ mount: 0.5, hill: 0.35, lake: 0.15 }, 1); break;
      }
      case 'river gorge': {
        const [r] = this.rivered(() => [this.stream(this.P(R(-0.03, 0.03), R(0.36, 0.42), 0, 8), eAng() - PI / 2 * this.side, { A: R(0.4, 0.8), lam: R(0.5, 0.8) * N, w: rw * 1.25, from: 1 })]);
        mount(this.P(0, 0.44, 0, -1), R(0.3, 0.36) * N, R(0.2, 0.25) * N, eAng(), 0.6 * up); this.spring = r;
        if (two) { this.crossings(r, [this.P(0, R(0.06, 0.13)), this.P(0, -R(0.2, 0.24)), this.P(0, -R(0.38, 0.42))].slice(0, k > 0.9 ? 3 : 2), { neck: 6 }); this.prize(this.hub, 2); } else this.net({ hub: this.P(0, 0.04) });
        this.fill({ mount: 0.25, hill: 0.6, lake: 0.15 }, 0.8); break;
      }
      case 'river eyot': {
        const v = R(-0.05, 0.05), L = R(0.17, 0.22), b = R(0.1, 0.135);
        this.rivered(() => { const dir = eAng() + PI / 2, J1 = this.P(0, v - L, 0, 8), J2 = this.P(0, v + L, 0, 8), o = { A: R(0.4, 0.7), lam: R(0.45, 0.7) * N, w: rw * 1.3, from: 1 }, s = this.side; const arm = (q) => { const c = curve([[J1[0], J1[1], rw], this.P(q * b, v - L * 0.35, rw), this.P(q * b * R(0.85, 1.15), v + L * 0.4, rw), [J2[0], J2[1], rw]], 5, this.seed + (q > 0 ? 5 : 6)); return c; }; return [this.stream(J1, dir + (s > 0 ? PI : 0), o), this.stream(J2, dir + (s > 0 ? 0 : PI), o), arm(1), arm(-1)]; });
        const hub = this.P(0, v);
        if (two) { this.way([[...this.Q[0].slice(0, 2), 8], this.P(-b * 1.7, v + 0.02, 7), [hub[0], hub[1], 8], this.P(b * 1.7, v - 0.02, 7), [...this.Q[1].slice(0, 2), 8]], 2, true); for (const s of [-1, 1]) { const c = this.rivers[s < 0 ? 0 : 1], f = this.P(0, v + s * (L + R(0.1, 0.14))), i = this.near(c, f); this.way([[...this.Q[0].slice(0, 2), 8], this.P(-0.13, v + s * (L + 0.09), 8), [c[i][0], c[i][1], 7], this.P(0.13, v + s * (L + 0.09), 8), [...this.Q[1].slice(0, 2), 8]], 3); } this.field(hub, clamp(b * N - rw - 6, 9, 20)); this.field(this.P(0.16, v - L - 0.1), 14); this.hub = hub; this.prize(hub, 2); } else this.net({ hub, hubR: clamp(b * N - rw - 6, 9, 20) });
        this.fill({ mount: 0.5, hill: 0.4, lake: 0.1 }, 1); break;
      }
      case 'river delta': {
        const vs = R(0.3, 0.36);
        this.rivered(() => { const J = this.P(R(-0.03, 0.03), R(-0.02, 0.05)), v = eAng() + PI / 2 * this.side, o = { A: R(0.35, 0.6), lam: R(0.4, 0.6) * N, from: 1 }; return [this.stream(J, v + PI, { ...o, A: R(0.6, 0.9), w: rw * 1.3 }), this.stream(J, v + R(0.35, 0.5), { ...o, w: rw * 0.9 }), this.stream(J, v - R(0.35, 0.5), { ...o, w: rw })]; });
        const { ox, oz, ex, ez, side } = this; this.sea = (x, z) => vs * N - ((x - ox) * -ez + (z - oz) * ex) * side + this.coast(x, z, 0.055 * N);
        const hub = this.P(0, 0.17);
        if (two) { const c = this.rivers[0], up1 = this.near(c, this.P(0, -R(0.13, 0.18))), up2 = this.near(c, this.P(0, -R(0.34, 0.4))); this.way([[...this.Q[0].slice(0, 2), 8], [hub[0], hub[1], 7], [...this.Q[1].slice(0, 2), 8]], 4); for (const i of [up1, up2]) this.way([[...this.Q[0].slice(0, 2), 8], [c[i][0], c[i][1], 7], [...this.Q[1].slice(0, 2), 8]], 3, i === up1); this.field(hub, 13); this.field([c[up1][0] + 18 * this.ex, c[up1][1] + 18 * this.ez], 15); this.hub = hub; this.prize(hub, 2); } else this.net({ hub: this.P(0, 0.02) });
        this.fill({ mount: 0.5, hill: 0.4, lake: 0.1 }, 1); break;
      }
      // -- continent
      case 'continent spine': {
        this.sea = this.mainland(R(0.42, 0.46), 0.06); this.net({ sides: [1, -1], neck: 5.5, far: R(0.29, 0.33), ring: R(0.3, 0.34) });
        if (two) range([this.P(R(-0.08, 0.08), -0.3, 9 * up, -1), this.P(0, -0.12, 15 * up, -1), this.P(0, 0.12, 15 * up, -1), this.P(R(-0.08, 0.08), 0.3, 9 * up, -1)], 0.55); else { const a = R(0, PI), q = (s) => [this.mid + dcos(a) * s * N, this.mid + dsin(a) * s * N, 13 * up]; range([q(-0.3), q(-0.1), q(0.1), q(0.3)], 0.52); }
        this.fill({ mount: 0.3, hill: 0.6, lake: 0.1 }, 0.8); break;
      }
      case 'continent gulf': {
        this.sea = this.mainland(R(0.43, 0.47), 0.05); if (!two) this.frame(R(0, TAU));
        const tip = R(0.02, 0.1), w = R(0.055, 0.08) * N; this.gulfs.push(curve([this.P(R(-0.1, 0.1), 0.62, w * 1.7, -1), this.P(R(-0.05, 0.05), 0.3, w, -1), this.P(0, tip + 0.02, w * 0.7, -1)], 8, this.seed + 3));
        this.net({ hub: this.P(0, tip - 0.13), sides: [-1], far: R(0.3, 0.35), ring: two ? 0 : 0.33 }); this.isles.push([...this.P(0, 0.33).slice(0, 2), R(7, 10)]);
        this.fill({ mount: 0.45, hill: 0.4, lake: 0.15 }, 1); break;
      }
      case 'continent necks': {
        this.sea = this.mainland(R(0.43, 0.47), 0.05); if (!two) this.apart();
        const v1 = -R(0.02, 0.1), v2 = R(0.23, 0.29), w = R(0.05, 0.07) * N, hw = Math.max(0.045 * N, 12);
        this.gulfs.push(curve([this.P(R(-0.06, 0.06), -0.62, w * 1.6, -1), this.P(0, -0.36, w, -1), this.P(0, v1 - (hw + w) / N, w * 0.8, -1)], 5, this.seed + 4), curve([this.P(0, v1 + (hw + w * 0.9) / N, w * 0.75, -1), this.P(R(-0.03, 0.03), (v1 + v2) / 2, w, -1), this.P(0, v2 - (hw + w * 0.9) / N, w * 0.75, -1)], 4, this.seed + 5));
        if (this.rnd() < 0.6) this.gulfs.push(curve([this.P(0, 0.62, w * 1.5, -1), this.P(0, v2 + (hw + w) / N, w * 0.6, -1)], 4, this.seed + 6));
        const hub = this.P(0, v1);
        if (two) this.net({ hub, noHub: false, neck: 7, sides: [1], far: v2, fields: 0, hubR: 13 }); else { this.net({ hub, hubR: 13 }); }
        this.fill({ mount: 0.45, hill: 0.45, lake: 0.1 }, 1); break;
      }
      case 'continent capes': {
        this.sea = this.mainland(R(0.44, 0.48), 0.05);
        const A = this.Q.map((q) => datan2(q[1] - this.mid, q[0] - this.mid)).sort((a, b) => a - b), n = A.length;
        for (let i = 0; i < n; i++) { let da = A[(i + 1) % n] - A[i]; if (da <= 0) da += TAU; const m = da > 2 ? 2 : 1; if (n > 5) continue; for (let q = 1; q <= m; q++) { const a = A[i] + da * (q / (m + 1) + R(-0.05, 0.05)), r = R(0.2, 0.26), w = R(0.04, 0.06) * N, at = (s, ww) => [this.mid + dcos(a) * s * N, this.mid + dsin(a) * s * N, ww]; this.gulfs.push(curve([at(0.68, w * 1.9), at(0.4, w * 1.1), at(r + w / N, w * 0.75)], 7, this.seed + 7 + i * 3 + q)); } }
        const hub = this.P(R(-0.02, 0.02), two ? R(0.07, 0.1) : 0); this.net({ hub, sides: [-1], far: R(0.1, 0.13), ring: n > 5 ? 0.3 : 0.17, hubR: 13 });
        if (two) mount(this.P(0, -0.02), 0.05 * N, 0.035 * N, eAng(), 0.5 * up);
        this.fill({ mount: 0.35, hill: 0.5, lake: 0.15 }, 0.9); break;
      }
      // -- highlands
      case 'highlands valleys': {
        this.relief = 0.62 / Math.max(1, up); this.net({ w: 7, sides: [1, -1] }); this.rim.rock = 0.6;
        for (let i = 0, n = Math.round(R(3, 5) * k); i < n; i++) { const W = this.ways[(this.rnd() * this.ways.length) | 0].pts, p = W[(W.length * R(0.25, 0.75)) | 0], a = R(0, TAU), L = R(24, 40), q = [p[0] + dcos(a) * L, p[1] + dsin(a) * L]; if (!this.inside(q[0], q[1], 16) || this.town(q[0], q[1]) < 30) continue; this.way([[p[0], p[1], 5], [q[0], q[1], 6]], 4); this.field(q, R(9, 12)); }
        this.fill({ mount: 0.8, hill: 0, lake: 0.2 }, 0.7); break;
      }
      case 'highlands table': {
        const hub = this.P(R(-0.02, 0.02), R(-0.06, 0.06)); this.net({ hub, w: 6.5, sides: [1, -1], far: R(0.32, 0.36), ring: R(0.36, 0.4), hubR: 16 });
        this.table = { x: hub[0], z: hub[1], a: R(0.15, 0.19) * N, b: R(0.12, 0.15) * N, ang: R(0, PI), level: R(3.9, 4.6) };
        this.fill({ mount: 0.8, hill: 0.1, lake: 0.1 }, 1.9); break;
      }
      case 'highlands wall': {
        const sk = R(-0.1, 0.1); if (!two) this.apart();
        this.net({ hub: this.P(0, R(-0.08, 0.08)), neck: 5, sides: [1, -1], far: R(0.29, 0.34) });
        const w = R(15, 19) * up; range([this.P(sk * 3, -0.95, w, -1), this.P(sk, -0.5, w, -1), this.P(-sk * 0.5, -0.16, w, -1), this.P(sk * 0.4, 0.16, w, -1), this.P(-sk, 0.5, w, -1), this.P(-sk * 3, 0.95, w, -1)], 0.6, 13);
        this.fill({ mount: 0.7, hill: 0.2, lake: 0.1 }, 1.6); break;
      }
      case 'highlands crown': {
        const hub = this.P(R(-0.02, 0.02), R(-0.03, 0.03)), r = R(0.17, 0.2) * N, w = R(9, 11) * up, T0 = R(0, TAU), pts = [];
        this.net({ hub, w: 6, sides: [1, -1], far: R(0.33, 0.37), ring: R(0.36, 0.4), hubR: Math.min(r - w - 4, 20) });
        for (let i = 0; i <= 10; i++) { const a = T0 + i / 10 * TAU, q = r * (i === 10 ? 1 : R(0.85, 1.2)); pts.push([hub[0] + dcos(a) * q, hub[1] + dsin(a) * q, w * R(0.85, 1.25)]); }
        range(pts, 0.58, 4); if (two && this.rnd() < 0.6) { const q = this.P(R(-0.1, 0.1), this.rnd() < 0.5 ? 0.33 : -0.33); this.way([[hub[0], hub[1], 6], [q[0], q[1], 7]], 4); }
        this.fill({ mount: 0.8, hill: 0.1, lake: 0.1 }, 1.7); break;
      }
      case 'highlands ridges': {
        this.net({ sides: [1, -1], w: 7 }); const a = eAng() + PI / 2 + R(-0.45, 0.45), n = 5 + Math.round(k * 2), sp = R(0.165, 0.205); this.grain = a;
        for (let i = -n; i <= n; i++) { const c = i * sp * N / Math.max(1, k * 0.8) + R(-4, 4); let s = -R(0.6, 0.95) * N; while (s < 0.95 * N) { const L = R(0.25, 0.5) * N, q = (t, ww) => [this.mid + dcos(a) * t - dsin(a) * (c + R(-5, 5)), this.mid + dsin(a) * t + dcos(a) * (c + R(-5, 5)), ww]; const w = R(9, 13) * up; range([q(s, w * 0.6), q(s + L * 0.5, w), q(s + L, w * 0.6)], R(0.46, 0.6), 7); s += L + R(0.1, 0.18) * N; } }
        this.fill({ mount: 0.1, hill: 0.3, lake: 0.6 }, 0.35); break;
      }
      // -- plains
      case 'plains downs': this.relief = R(0.15, 0.2); this.net({ w: 7 }); this.fill({ mount: 0, hill: 0.8, lake: 0.2 }, 1.1); break;
      case 'plains ponds': this.net({ w: 7 }); this.fill({ mount: 0, hill: 0.15, lake: 0.85 }, 1.5); break;
      case 'plains lazy': {
        const [r] = this.rivered(() => [this.stream(this.P(R(-0.05, 0.05), R(-0.1, 0.1)), eAng() + PI / 2, { A: R(1.15, 1.45), lam: clamp(R(0.4, 0.6) * N, 80, 190), w: rw * 0.85 })]);
        if (two) { this.crossings(r, [this.P(0, R(-0.05, 0.05)), this.P(0, R(0.17, 0.22)), this.P(0, -R(0.17, 0.22)), this.P(0, R(0.35, 0.4)), this.P(0, -R(0.35, 0.4))]); this.prize(this.hub, 2); } else this.net();
        this.fill({ mount: 0, hill: 0.8, lake: 0.2 }, 0.8); break;
      }
      case 'plains lonehill': { const hub = this.P(R(-0.03, 0.03), R(-0.08, 0.08)); this.net({ w: 8, hub, hubR: 20 }); this.knoll = [hub[0], hub[1], R(0.17, 0.22) * N, R(0.13, 0.17) * N, R(0, PI), R(2.4, 3.1)]; this.fill({ mount: 0, hill: 0.4, lake: 0.6 }, 0.6); break; }
      // -- inland sea
      case 'inlandsea round': {
        const r = R(0.21, 0.26) * N, x0 = this.mid + R(-0.03, 0.03) * N, z0 = this.mid + R(-0.03, 0.03) * N; this.sea = (x, z) => dhypot(x - x0, z - z0) - r + this.coast(x, z, 0.07 * N);
        for (let i = 0, n = this.RI(2, 4), a0 = R(0, TAU); i < n; i++) { const a = a0 + i / n * TAU + R(-0.3, 0.3), at = (s, w) => [this.mid + dcos(a) * s * N, this.mid + dsin(a) * s * N, w]; this.capes.push([at(0.3, 11), at(R(0.13, 0.17), 5)]); if (i < 2) this.prize(at(0.24, 0), 1); }
        this.round(0.36); if (this.rnd() < 0.5) this.outlet(rw); this.fill({ mount: 0.45, hill: 0.45, lake: 0.1 }, 1); break;
      }
      case 'inlandsea long': {
        if (!two) this.apart(); const t = R(-0.25, 0.25), c = dcos(t), s = dsin(t), a = R(0.27, 0.31) * N, b = R(0.12, 0.15) * N, { mid } = this, vx = -this.ez, vz = this.ex, bend = R(-0.1, 0.1) * this.side;
        const lx = vx * c - vz * s, lz = vx * s + vz * c; this.sea = (x, z) => { const p = ((x - mid) * lx + (z - mid) * lz) / a, q = ((x - mid) * -lz + (z - mid) * lx - bend * N * p * p) / b; return (dhypot(p, q) - 1) * b * 1.3 + this.coast(x, z, 0.035 * N); };
        this.round(0.37); if (two) for (const v of [-1, 1]) this.prize(this.P(0, v * 0.38), 1); this.fill({ mount: 0.5, hill: 0.4, lake: 0.1 }, 1); break;
      }
      case 'inlandsea isles': {
        const r = R(0.27, 0.3) * N, { mid } = this; this.sea = (x, z) => dhypot(x - mid, z - mid) - r + this.coast(x, z, 0.05 * N);
        for (let i = 0, n = this.RI(2, 4), a0 = R(0, TAU); i < n; i++) { const a = a0 + (i + R(-0.15, 0.15)) / n * TAU, q = [mid + dcos(a) * 0.14 * N, mid + dsin(a) * 0.14 * N]; this.isles.push([...q, R(0.045, 0.065) * N]); this.prize(q, 1); }
        this.round(0.385); if (this.rnd() < 0.4) this.outlet(rw); this.fill({ mount: 0.45, hill: 0.45, lake: 0.1 }, 0.9); break;
      }
      case 'inlandsea hourglass': {
        if (!two) this.apart(); const v = R(0.15, 0.19), a = this.P(0, v, 0, -1), b = this.P(R(-0.03, 0.03), -v * R(0.9, 1.1), 0, -1), ra = R(0.12, 0.15) * N, rb = R(0.12, 0.15) * N, w = R(9, 11) * root4(k), { mid } = this;
        const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz; this.sea = (x, z) => { const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L, 0, 1), n = this.coast(x, z, 0.045 * N) * ss(10, 40, dhypot(x - mid, z - mid)); return Math.min(dhypot(x - a[0], z - a[1]) - ra + n, dhypot(x - b[0], z - b[1]) - rb + n, dhypot(x - a[0] - dx * t, z - a[1] - dz * t) - w); };
        for (const s of [-1, 1]) this.prize([mid + this.ex * s * (w + 11), mid + this.ez * s * (w + 11)], 1); this.round(0.365); this.fill({ mount: 0.5, hill: 0.4, lake: 0.1 }, 1); break;
      }
      // -- danger zone: the riches lie in the middle, and every way leads there
      case 'danger crater': {   // a rim of black teeth round a bowl, broken wherever a way goes in
        const hub = this.P(R(-0.03, 0.03), R(-0.05, 0.05)), w = R(8, 10) * root4(k), r = R(0.165, 0.19) * N, long = two ? R(1.1, 1.4) : R(1, 1.15), T0 = R(0, TAU);
        const nw = N < 160 ? 4.8 : 6; this.net({ hub, w: nw, sides: [1, -1], far: R(0.32, 0.37), ring: R(0.36, 0.4), hubR: clamp(r - w - 1, 12, 28) }); this.rim.rock = 0.55;
        if (two) for (const s of N < 160 ? [this.side] : [-1, 1]) this.way([[hub[0], hub[1], nw], this.P(R(-0.05, 0.05), s * 0.2, nw - 0.3), this.P(R(-0.1, 0.1), s * 0.34, 7)], 4);
        const at = (a, q) => { const u = dcos(a) * q, v = dsin(a) * q * long; return [hub[0] + this.ex * u - this.ez * v, hub[1] + this.ez * u + this.ex * v]; };
        const n = this.RI(3, 5); for (let i = 0; i < n; i++) { const a0 = T0 + (i + R(-0.12, 0.12)) / n * TAU, a1 = T0 + (i + 1 + R(-0.2, 0.05)) / n * TAU, q0 = r * R(0.88, 1.2), q1 = r * R(0.88, 1.2), pts = []; for (let j = 0; j <= 4; j++) pts.push([...at(lerp(a0, a1, j / 4), lerp(q0, q1, j / 4) * R(0.94, 1.08)), w * (j % 4 ? R(0.9, 1.3) : 0.7)]); range(pts, 0.6, 5); }
        if (N >= 160) { const p = at(R(0, TAU), r * R(0.46, 0.56)); lake(p, R(9.5, 12) * root4(k), R(7.5, 9) * root4(k), R(0, PI)); this.reefs.push([p[0], p[1], R(3.4, 4.2) * root4(k)]); }
        this.teeth(hub, r * 1.3 + w, 5 + Math.round(5 * k), 0.6); this.fill({ mount: 0.6, hill: 0.4, lake: 0.1 }, 1.1); break;
      }
      case 'danger rift': {   // the land torn right across: one long river with side cracks, fords all along it and teeth on both banks
        const [r] = this.rivered(() => [this.stream(this.P(R(-0.03, 0.03), R(-0.04, 0.04)), eAng() + PI / 2, { A: R(0.35, 0.65), lam: R(0.35, 0.6) * N, w: rw * 1.6, rough: 0.8 })]), wide = rw * 1.6, inn = r.map((p, i) => i).filter((i) => this.inside(r[i][0], r[i][1], 12));
        const v = [0, N < 160 ? 0.24 : 0.2, N < 160 ? -0.24 : -0.2]; if (two) { this.crossings(r, v.map((q) => this.P(0, q + R(-0.025, 0.025))), { neck: 7 }); this.prize(this.hub, 3); } else this.net({ hub: r[this.near(r, this.P(0, 0))].slice(0, 2), w: 7, fords: 1 });
        this.rim.rock = 0.55; const step = Math.max(17, 0.095 * N) / 1.5; for (let q = inn[0] + step * R(0.4, 0.9), last = 0; q < inn[inn.length - 1] - 4; q += step * R(0.85, 1.2), last++) {
          const i = clamp(q | 0, 4, r.length - 5), c = r[i], a = datan2(r[i + 4][1] - r[i - 4][1], r[i + 4][0] - r[i - 4][0]), nx = -dsin(a), nz = dcos(a), s = last % 2 ? 1 : -1;
          if (last % 4 === 1) this.way([[c[0] - nx * 19, c[1] - nz * 19, 6], [c[0], c[1], 5.5], [c[0] + nx * 19, c[1] + nz * 19, 6]], 2);
          else if (last % 2 === 0 && this.rnd() < 0.7) { const L = R(13, 46) * root4(k), b = a + (this.rnd() < 0.5 ? s : -s) * R(0.7, 1.6) + (this.rnd() < 0.5 ? 0 : PI), bend = R(-0.7, 0.7), p = [c[0] + dcos(b) * L, c[1] + dsin(b) * L]; if (this.town(p[0], p[1]) > this.home + 6) this.rivers.push(curve([[c[0], c[1], rw * 0.8], [c[0] + dcos(b + bend) * L * 0.5, c[1] + dsin(b + bend) * L * 0.5, rw * 0.7], [p[0], p[1], 1.5]], 4, this.seed + 41 + last)); }
        }
        const D = this.dway(), up2 = root4(k); for (let q = inn[0]; q < inn[inn.length - 1]; q += 4) for (const e of [-1, 1]) {   // teeth wherever the banks are free
          const i = clamp(q | 0, 4, r.length - 5), c = r[i], a = datan2(r[i + 4][1] - r[i - 4][1], r[i + 4][0] - r[i - 4][0]), w = R(6, 8.5) * up2, d = wide + w + R(-1, 7), x = c[0] - dsin(a) * e * d, z = c[1] + dcos(a) * e * d;
          if (this.g.get(D, x, z) < 4 || this.rivers.some((p) => p !== r && p.some((o) => dhypot(o[0] - x, o[1] - z) < w * 0.8)) || this.ranges.some((p) => dhypot(p.pts[0][0] - x, p.pts[0][1] - z) < 15)) continue; this.tooth(x, z, R(2, 8) * up2, w, a + R(-0.4, 0.4));
        }
        const f = r[this.near(r, this.P(0, this.side * R(0.26, 0.33)))]; this.prize(f, 1);
        this.fill({ mount: 0.6, hill: 0.35, lake: 0.05 }, 0.9); break;
      }
      case 'danger arena': {   // ridges curling round the middle like a broken shell, their gates out of line
        const hub = this.P(R(-0.02, 0.02), R(-0.04, 0.04)), T0 = R(0, TAU), far = this.S.reduce((m, s) => Math.min(m, dhypot(s[0] - hub[0], s[1] - hub[1])), 1e9), r2 = Math.min(far - this.home * 0.68, 0.25 * N), two2 = r2 > 34, r1 = two2 ? r2 * R(0.48, 0.54) : r2, w = clamp(r2 * 0.21, 7, 9.5), turn = this.side * R(0.35, 0.55);
        const polar = (a, q, ww) => [hub[0] + dcos(a) * q, hub[1] + dsin(a) * q, ww];
        this.hub = hub; this.field(hub, Math.max(11, r1 - w - 2)); this.prize(hub, 3);
        for (const s of this.Q) { const a = datan2(s[1] - hub[1], s[0] - hub[0]); this.way(two2 ? [[s[0], s[1], 8], polar(a + turn * 0.45, r2, 5), polar(a - turn, r1, 5), [hub[0], hub[1], 6]] : [[s[0], s[1], 8], polar(a + turn * 0.6, r2, 5.5), [hub[0], hub[1], 6]], 2, true); }
        if (two) for (const s of [this.rnd() < 0.5 ? -1 : 1]) this.way([[hub[0], hub[1], 6], polar(eAng() + s * PI / 2 + R(-0.2, 0.2), r1, 5.5), polar(eAng() + s * PI / 2 + turn, r2 * 1.1, 6), this.P(R(-0.06, 0.06), s * 0.36, 7)], 3);
        this.net({ noHub: true, hub, sides: [1, -1], far: R(0.33, 0.38), ring: R(0.36, 0.4) });
        const arcs = (q, n, t, ww) => { for (let i = 0; i < n; i++) { const a0 = t + i / n * TAU, L = TAU / n * R(0.78, 1.05), pts = []; for (let j = 0; j <= 5; j++) pts.push(polar(a0 + L * j / 5, q * (0.86 + 0.3 * j / 5) * R(0.95, 1.06), ww * (j % 5 ? R(0.85, 1.25) : 0.6))); range(pts, 0.6, 3); } };
        arcs(r1, this.RI(2, 3), T0, w); if (two2) arcs(r2, this.RI(3, 5), T0 + 1, w * 1.15);
        this.rim.rock = 0.55; this.teeth(hub, r2 * 1.3 + w, 4 + Math.round(4 * k), 0.6); this.fill({ mount: 0.6, hill: 0.4, lake: 0.05 }, 1); break;
      }
      case 'danger shards': {   // black shards of land in a red lake, every one joined to the next by a ford
        const hub = this.P(R(-0.02, 0.02), R(-0.04, 0.04)), a = (two ? R(0.17, 0.2) : R(0.22, 0.25)) * N, b = two ? R(0.29, 0.34) * N : a * R(0.95, 1.1), { ex, ez } = this, big = clamp(0.1 * N, 14, 30);
        this.sea = (x, z) => { const u = ((x - hub[0]) * ex + (z - hub[1]) * ez) / a, v = ((z - hub[1]) * ex - (x - hub[0]) * ez) / b; return (dhypot(u, v) - 1) * a * 1.1 + this.coast(x, z, 0.05 * N); };
        this.isles.push([hub[0], hub[1], big]); this.hub = hub; this.prize(hub, 3); this.fields.push([hub[0], hub[1], big * 0.75]);
        if (two) {
          const A = [this.Q[0][0], this.Q[0][1], 8], C = [this.Q[1][0], this.Q[1][1], 8]; this.way([A, [hub[0], hub[1], 6], C], 4, true);
          for (const s of [-1, 1]) { const p = this.P(R(-0.05, 0.05), s * R(0.19, 0.22), 5.5), q = big * R(0.55, 0.75); this.isles.push([p[0], p[1], q]); this.prize(p, 1); this.way([A, p, C], 5); this.way([[hub[0], hub[1], 5], [p[0], p[1], 5]], 2); this.way([A, this.P(R(-0.1, 0.1), s * R(0.37, 0.41), 7), C], 5); }
        } else {
          this.net({ noHub: true, ring: R(0.35, 0.39) }); const n = Math.max(3, Math.min(6, this.na)), t = R(0, TAU), L = [];
          for (const s of this.S) this.way([[s[0], s[1], 8], [hub[0], hub[1], 5.5]], 5, true);
          for (let i = 0; i < n; i++) { const c = t + (i + R(-0.15, 0.15)) / n * TAU, p = [hub[0] + dcos(c) * a * 0.72, hub[1] + dsin(c) * a * 0.72, 5]; L.push(p); this.isles.push([p[0], p[1], big * R(0.42, 0.6)]); if (i < 2) this.prize(p, 1); this.way([[hub[0], hub[1], 5], p, [hub[0] + dcos(c) * a * 1.4, hub[1] + dsin(c) * a * 1.4, 5]], 3); }
        }
        const D = this.dway(); for (let i = 0; i < 60 + 80 * k && this.reefs.length < 3 + 5 * k; i++) { const c = R(0, TAU), q = R(0.3, 0.95), x = hub[0] + (ex * dcos(c) * a - ez * dsin(c) * b) * q, z = hub[1] + (ez * dcos(c) * a + ex * dsin(c) * b) * q, e = R(3.4, 6); if (this.isles.every((p) => dhypot(p[0] - x, p[1] - z) > p[2] * 1.15 + e + 2) && this.reefs.every((p) => dhypot(p[0] - x, p[1] - z) > p[2] + e + 5) && this.sea(x, z) < -e * 0.6 && this.g.get(D, x, z) > e * 0.55) this.reefs.push([x, z, e]); }
        this.rim.rock = 0.55; this.teeth(hub, (a + b) / 2 + 10, 6 + Math.round(5 * k), 0.5); this.fill({ mount: 0.65, hill: 0.3, lake: 0.05 }, 1.1); break;
      }
      // -- islands
      default: this.isleSea(); this.fill({ mount: 0.6, hill: 0.4, lake: 0 }, 0.5);
    }
  }
  // black teeth of rock standing singly round a place, well clear of the ways
  teeth(at, r, n, wild) {
    const D = this.dway(); for (let i = 0, a0 = this.R(0, TAU); i < n; i++) { const a = a0 + (i + this.R(-0.3, 0.3)) / n * TAU, q = r * this.R(1 - wild * 0.3, 1 + wild), x = at[0] + dcos(a) * q, z = at[1] + dsin(a) * q, room = this.g.get(D, x, z); if (room < 6 || (this.sea && this.sea(x, z) < 4)) continue; this.tooth(x, z, this.R(3, 9) * root4(this.k), Math.min(room + 2, this.R(6.5, 9.5) * root4(this.k)), a + this.R(0.9, 2.2)); }
  }
  tooth(x, z, long, w, ang) { const c = dcos(ang) * long, s = dsin(ang) * long; this.ranges.push({ pts: [[x - c, z - s, w], [x + c * this.R(0.6, 1), z + s * this.R(0.6, 1), w]], u: 0.5 }); }
  inside(x, z, m) { const { B, N } = this; return x >= B + m && z >= B + m && x <= B + N - m && z <= B + N - m; }
  // turns the board so that a line across its middle passes between the towns
  apart() { let bs = -1, bt = 0; for (let i = 0; i < 24; i++) { const t = this.R(0, TAU), nx = dcos(t), nz = dsin(t); let m = 1e9; for (const s of this.S) m = Math.min(m, Math.abs((s[0] - this.mid) * nx + (s[1] - this.mid) * nz)); if (m > bs) { bs = m; bt = t; } } this.frame(bt); }
  // how far coves and capes push a shore in or out
  coast(x, z, a) { const s = this.seed + 201, r = 0.55 + 0.45 * noise(x / 90, z / 90, s + 5); return a * (0.75 * noise(x / 52, z / 52, s) + r * (0.8 * noise(x / 25, z / 25, s + 1) + 0.25 * noise(x / 12, z / 12, s + 2))); }
  mainland(r, a) { const { mid, N } = this; return (x, z) => { const dx = Math.abs(x - mid), dz = Math.abs(z - mid); return r * N - (Math.max(dx, dz) * 0.25 + dhypot(dx, dz) * 0.75) - this.coast(x, z, a * N * 1.9); }; }
  // ways all round a sea, ring fashion; two towns get one either way
  round(r) {
    const Q = this.Q, w = 7;
    if (this.two) { const a = [Q[0][0], Q[0][1], 8], b = [Q[1][0], Q[1][1], 8]; for (const s of [-1, 1]) { this.way([a, this.P(-0.27, s * r * 0.75, w), this.P(0, s * r * this.R(0.98, 1.05), w), this.P(0.27, s * r * 0.75, w), b], 4, s < 0); this.field(this.P(this.R(-0.1, 0.1), s * r), this.R(11, 14)); } }
    else this.net({ noHub: true, ring: r });
    this.hub = this.P(0, r); if (!this.prizes.length) this.prize(this.hub, 1);
  }
  // a river from the sea to the world's end, away from the towns
  outlet(w) {
    let best = null, bd = -1; for (let i = 0; i < 12; i++) { const a = this.R(0, TAU), p = this.stream([this.mid + dcos(a) * this.N * 0.12, this.mid + dsin(a) * this.N * 0.12], a, { A: 0.5, lam: this.N * 0.5, w, from: 1 }); let d = 1e9; for (let j = 0; j < p.length; j += 3) d = Math.min(d, this.town(p[j][0], p[j][1])); if (d > bd) { bd = d; best = p; } }
    if (bd > this.home + 4) this.rivers.push(best);
  }
  // the island map's sea: a home isle of the same size for every town, neutral isles between them
  isleSea() {
    const { S, N, na, kind, g, B } = this, A = Math.min(PI * sq(clamp(0.18 * N, 27, 80)), 0.27 * N * N / na), r0 = Math.sqrt(A / PI), out = g.make(-1e3), nn = g.n * g.n, sh = S.map(() => [this.R(0, PI), this.R(0.7, 1.3), this.R(0, TAU)]);
    const f = S.map((s, i) => {
      const F = g.make(1e3), [ang, , ph] = sh[i], c = dcos(ang), q = dsin(ang), cells = [];
      const st = kind === 'longisles' ? 1.7 : kind === 'crescents' ? 1.15 : 1.25, amp = r0 * (kind === 'skerries' ? 0.75 : 0.5);
      g.each((k, x, z) => {
        const dx = x - s[0], dz = z - s[1], d0 = dhypot(dx, dz); if (d0 > r0 * 3) return;
        const u = (dx * c + dz * q) / st, v = (dz * c - dx * q) * Math.sqrt(st); let d = dhypot(u, v);
        if (kind === 'crescents') { const bx = s[0] + dcos(ph) * r0 * 1.25, bz = s[1] + dsin(ph) * r0 * 1.25; d += Math.max(0, r0 * 0.85 - dhypot(x - bx, z - bz)) * 1.5; }
        d += amp * (noise(x / (r0 * 1.1), z / (r0 * 1.1), this.seed + 61 + i) * 0.8 + noise(x / (r0 * 0.45), z / (r0 * 0.45), this.seed + 71 + i) * 0.45) * ss(12, 26, d0);
        // never past the middle between two towns, nor over the map's edge
        let lim = 1e9; for (let j = 0; j < na; j++) if (j !== i) lim = Math.min(lim, (dhypot(x - S[j][0], z - S[j][1]) - d0) / 2 - 7);
        const e = Math.min(x - B, z - B, B + N - x, B + N - z); lim = Math.min(lim, e - 3); d += r0 * sq(Math.max(0, 17 + 7 * noise(x / 19, z / 19, this.seed + 81) - e) / 17);
        F[k] = Math.max(d, r0 * 1.5 - lim * 3); if (d0 < 17) F[k] = Math.min(F[k], d0 * 0.5); cells.push(F[k]);
      });
      cells.sort((a, b) => a - b); const t = cells[Math.min(cells.length - 1, Math.round(A / (g.c * g.c)))]; for (let k = 0; k < nn; k++) F[k] = t - F[k]; return F;
    });
    for (const F of f) for (let k = 0; k < nn; k++) if (F[k] > out[k]) out[k] = F[k];
    this.homes = g.distances(out);
    const free = (x, z, r) => { let ok = true; for (const [a, b, q] of this.isles) if (dhypot(a - x, b - z) < (q + r) * 1.15 + 8) ok = false; return ok && g.get(this.homes, x, z) < -(r * 1.45 + 10); };
    if (kind === 'prize' || kind === 'crescents') { const r = Math.min(R0(this, N) * (kind === 'prize' ? 1 : 0.7), 34); for (let q = r; q > 6; q *= 0.85) if (free(this.mid, this.mid, q)) { this.isles.push([this.mid, this.mid, q]); break; } }
    for (let i = 0, n = Math.round(N * N / (kind === 'skerries' ? 1300 : 2600)); i < n * 12 && this.isles.length < n; i++) { const r = kind === 'skerries' ? this.R(4, 9) : this.R(7, 15) * Math.sqrt(this.k), x = this.R(B + 4, B + N - 4), z = this.R(B + 4, B + N - 4); if (free(x, z, r)) this.isles.push([x, z, r]); }
    for (let i = 0; i < 40 * this.k + 30; i++) { const x = this.R(8, this.M - 8), z = this.R(8, this.M - 8), r = this.R(6, 26); if (this.inside(x, z, -r - 5)) continue; if (free(x, z, r)) this.isles.push([x, z, r]); }
    this.isles.sort((a, b) => b[2] - a[2]).filter((q) => this.inside(q[0], q[1], 6)).slice(0, Math.max(2, na)).forEach((q) => this.prize(q, 1));
    for (const [x, z, r] of this.isles) if (r > 9 && !this.prizes.some((p) => p[0] === x && p[1] === z) && this.rnd() < 0.6) this.mounts.push([x, z, r * 0.95, r * 0.75, this.grain, 0.95]);
    this.sea = () => -40; this.rim = { rock: 0, reach: 0, sea: 1 }; this.hub = [this.mid, this.mid, 0];
  }
  // what fills the rest of the world: mountains, hills and lakes, spaced apart, clear of ways and towns; the closer a
  // site is to a way the smaller what stands there
  fill(mix, dense) {
    this.D = this.dway(); const { M, g } = this, sp = 46 * Math.sqrt(Math.sqrt(this.k)) / Math.sqrt(dense), put = [], tot = mix.mount + mix.hill + mix.lake;
    for (const m of this.mounts) put.push([m[0], m[1], Math.max(m[2], m[3]) * 0.8]); if (this.table) put.push([this.table.x, this.table.z, this.table.a]); for (const r of this.ranges) for (let i = 0; i < r.pts.length; i += 8) put.push([r.pts[i][0], r.pts[i][1], r.pts[i][2] * 0.6]);
    for (let i = 0, n = Math.round(M * M / (sp * sp) * 6); i < n; i++) {
      const x = this.R(6, M - 6), z = this.R(6, M - 6), room = Math.min(g.get(this.D, x, z), this.inside(x, z, -10) ? 99 : 60); if (room < 7) continue;
      let ok = true; for (const p of put) if (dhypot(p[0] - x, p[1] - z) < sp * 0.55 + p[2]) { ok = false; break; } if (!ok) continue;
      let q = this.rnd() * tot; const big = this.R(0.6, 1.25), ang = this.grain + this.R(-0.5, 0.5);
      if ((q -= mix.mount) < 0) { const a = Math.min(room * 1.25 + 4, 27 * big * root4(this.k)); if (a < 12) continue; this.mounts.push([x, z, a * this.R(1, 1.45), a * this.R(0.7, 1), ang, this.R(0.55, 0.8)]); put.push([x, z, a]); }
      else if ((q -= mix.hill) < 0) { const a = 24 * big; this.mounts.push([x, z, a * 1.35, a * 0.85, ang, this.R(0.14, 0.24)]); put.push([x, z, a * 0.6]); }
      else { const a = Math.min(room - 3, this.R(5, 13) * big); if (a < 4) continue; if (this.lakes.length >= (this.type === 'plains' || this.type === 'highlands' ? 9 : 6) * this.k + 3 && this.inside(x, z, 0)) continue; this.lakes.push([x, z, a * this.R(1, 1.5), a * this.R(0.6, 0.95), ang]); put.push([x, z, a]); }
    }
  }
  dway() {
    const g = this.g, D = g.make(60); for (const w of this.ways) g.line(D, w.pts, 60);
    g.each((k, x, z) => { for (const s of this.S) D[k] = Math.min(D[k], dhypot(x - s[0], z - s[1]) - this.home * 0.85); for (const f of this.fields) D[k] = Math.min(D[k], dhypot(x - f[0], z - f[1]) - f[2]); });
    return D;
  }

  // ---- from the plan to the ground
  build() {
    this.plan(); this.cells(); this.ground(); this.clean(); if (!this.homes) { this.gaps(); this.clean(); }
    if (!this.sound()) return null;
    this.stories(); if (!this.sound()) return null;
    // deposits before woods, or a crowded land runs short of them; small islands run short of trees first
    if (this.homes) { this.wood(); this.trails(); this.wealth(); } else { this.trails(); this.wealth(); this.wood(); }
    return this;
  }
  // the coarse sheets: where the water is, how hard the land rises, and what running water makes of it
  cells() {
    const g = this.g, { M, N, B, mid, seed } = this, nn = g.n * g.n, D = (this.D = this.dway()), F = g.make(80), wet = this.type === 'islands' || this.type === 'continent';
    const ell = (x, z, e) => { const dx = x - e[0], dz = z - e[1], c = dcos(e[4]), s = dsin(e[4]); return dhypot((dx * c + dz * s) / e[2], (dz * c - dx * s) / e[3]); };
    // the rim: past a wandering line round the map (corners first) the land climbs, or falls to a sea
    const H = N / 2, rs = seed + 301, rim = this.rim, seaside = this.type === 'river' && this.kind !== 'delta' && this.rnd() < 0.45, a0 = this.R(0, TAU), shore = this.R(0.5, 0.6) * N;
    const out = (x, z) => { const dx = x - mid, dz = z - mid, L = dhypot(dx, dz) || 1, c = dx / L, s = dz / L, e = Math.max(Math.abs(dx), Math.abs(dz)) * 0.55 + L * 0.45 - H; return [e, noise(c * 1.5 + 4.1, s * 1.5 + 9.2, rs), noise(c * 1.3 + 14.1, s * 1.3 + 2.2, rs + 1), c * dcos(a0) + s * dsin(a0)]; };
    const S = this.S, lk = g.make(1e3); for (const q of this.gulfs) g.line(lk, q, 40);
    const capes = g.make(1e3); for (const q of this.capes) g.line(capes, q, 40);
    g.each((k, x, z) => {
      let f = this.homes ? Math.max(this.homes[k], -40) : this.sea ? this.sea(x, z) : 80;
      for (const e of this.lakes) { const d = Math.abs(x - e[0]) + Math.abs(z - e[1]); if (d < 60) f = Math.min(f, (ell(x, z, e) - 1) * e[3] + 2.5 * noise(x / 11, z / 11, seed + 211)); }
      f = Math.min(f, lk[k] + this.coast(x, z, 0.035 * N));
      f = Math.max(f, -capes[k]);
      for (const e of this.isles) { const d = dhypot(x - e[0], z - e[1]); if (d < e[2] * 2 + 9) f = Math.max(f, e[2] - d + e[2] * (0.42 * noise(x / 17, z / 17, seed + 221) + 0.25 * noise(x / 8, z / 8, seed + 222))); }
      if (this.type === 'continent') { const e = Math.min(x - B, z - B, B + N - x, B + N - z); f = Math.min(f, Math.max(-30, e - 4.5)); }
      else if (seaside) f = Math.min(f, shore - (x - mid) * dcos(a0) - (z - mid) * dsin(a0) + this.coast(x, z, 0.13 * N));
      if (!this.homes) { if (!this.wade) f = Math.max(f, 7 - D[k]); if (this.type === 'inlandsea') f = Math.min(f, dhypot(x - mid, z - mid) - 10); for (const s of S) f = Math.max(f, this.home - 2 - dhypot(x - s[0], z - s[1])); }
      F[k] = f;
    });
    if (this.type === 'continent') g.each((k, x, z) => { F[k] = Math.min(F[k], Math.min(x - B, z - B, B + N - x, B + N - z) - 3); });
    if (wet && !this.homes) for (let i = 0; i < 9 + 5 * this.k; i++) { const a = this.R(0, TAU), q = this.R(0.62, 0.95) * M / 2 + 8, x = mid + dcos(a) * q, z = mid + dsin(a) * q, r = Math.min(this.R(10, 30), (Math.max(Math.abs(x - mid), Math.abs(z - mid)) - H - 12) / 1.45); if (r < 6) continue; g.each((k, X, Z) => { const d = dhypot(X - x, Z - z); if (d < r * 2) F[k] = Math.max(F[k], r - d + r * 0.6 * noise(X / 22, Z / 22, seed + 231 + i)); }); }
    const L = (this.F = g.distances(F));
    // rise
    const U = g.make(), base = new Uint8Array(nn), h = g.make(), rr = this.ranges.map((r) => [g.line(g.make(1e3), r.pts.map((p) => [p[0], p[1], 0]), 34), r]), plain = this.type === 'plains';
    const width = this.ranges.map((r) => { let s = 0; for (const p of r.pts) s += p[2]; return s / r.pts.length; });
    g.each((k, x, z) => {
      const n1 = noise(x / 31, z / 31, seed + 241), n2 = noise(x / 13, z / 13, seed + 242);
      let u = this.relief * (0.75 + 0.6 * noise(x / 58, z / 58, seed + 243) + 0.25 * n1);
      for (const m of this.mounts) { const dx = Math.abs(x - m[0]), dz = Math.abs(z - m[1]), R = Math.max(m[2], m[3]) * 1.4; if (dx > R || dz > R) continue; const q = ell(x, z, m) + 0.28 * n1 + 0.14 * n2; if (q < 1) u = Math.max(u, m[5] * sq(1 - q * q) * 1.15); }
      rr.forEach(([d, r], i) => { const q = d[k] / width[i] + 0.3 * n1 + 0.15 * n2 + 0.05; if (q < 1.25) u = Math.max(u, Math.min(0.95, r.u * 23 / width[i]) * sq(1 - q * q / 1.5625) * (0.95 + 0.4 * noise(x / 40, z / 40, seed + 251 + i))); });
      if (rim.reach) { const [e, a, b] = out(x, z), start = lerp(14, plain ? 14 : -0.13 * N, clamp(a * 1.1 + 0.5, 0, 1)), q = ss(start, start + 24, e) * ss(-0.25, 0.15, b + (plain ? -0.1 : 0.2)); u = Math.max(u, rim.rock * q * (0.85 + 0.4 * n1)); }
      u *= lerp(0.16, 1, ss(-1, 8, D[k])) * (0.85 + 0.35 * n2);
      if (plain && this.inside(x, z, -14)) u = Math.min(u, 0.2);
      U[k] = Math.max(0.012, u) * 2 / Math.sqrt(g.c);   // (the same slopes on a finer sheet)
      if (L[k] <= 0) base[k] = 1; else h[k] = 0.4 + 0.5 * (noise(x / 17, z / 17, seed + 244) + 1);
    });
    for (const r of this.rivers) for (const p of r) { const i = Math.round(p[0] / g.c) + 2, j = Math.round(p[1] / g.c) + 2; if (i >= 0 && j >= 0 && i < g.n && j < g.n) { base[j * g.n + i] = 1; h[j * g.n + i] = 0; } }
    // valley floors: a way climbs to a saddle where the land beside it is high
    const soft = g.make(); for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) { let s = 0, c = 0; for (let b = -4; b <= 4; b += 2) for (let a = -4; a <= 4; a += 2) { const X = i + a, Z = j + b; if (X < 0 || Z < 0 || X >= g.n || Z >= g.n) continue; s += U[Z * g.n + X]; c++; } soft[j * g.n + i] = s / c; }
    if (!this.homes) for (const w of this.ways) for (const p of w.pts) { const i = clamp(Math.round(p[0] / g.c) + 2, 0, g.n - 1), j = clamp(Math.round(p[1] / g.c) + 2, 0, g.n - 1), k = j * g.n + i; if (base[k]) continue; base[k] = 1; h[k] = clamp((soft[k] - 0.05) * 7, 0.15, 1.7) * ss(4, 22, Math.min(L[k], 40)); }
    erode(g, h, U, base, 9, 7);
    if (this.knoll) g.each((k, x, z) => { const q = ell(x, z, this.knoll) + 0.2 * noise(x / 24, z / 24, seed + 261); h[k] += this.knoll[5] * (1 - ss(0.25, 1.15, q)); });
    // danger zone: its ridges and teeth stand up sharply, right up to the gates cut into them
    if (this.wade) g.each((k, x, z) => { let q = 9, top = 0; rr.forEach(([d], i) => { const e = d[k] / width[i]; if (e < q) { q = e; top = Math.min(5.7, width[i] * 0.7); } }); q += 0.22 * noise(x / 12, z / 12, seed + 242) + 0.1 * noise(x / 31, z / 31, seed + 241); if (q < 1.1 && L[k] > 0) h[k] = Math.max(h[k], top * (1 - ss(0, 1.1, q)) * ss(-0.5, 5, D[k]) * ss(0, 4, L[k])); });
    // round the summits off towards a top that does not hide what stands behind it
    const top = 8 * Math.min(1.12, root4(this.k)), low = plain ? 3.6 : 0;
    g.each((k, x, z) => { const e = Math.max(Math.abs(x - mid), Math.abs(z - mid)) - H, t = low && e < 20 ? low : top + clamp(e, 0, 50) * 0.09; h[k] = h[k] / Math.sqrt(1 + sq(h[k] / t) * 0.45); });
    this.H = h; this.U = U;
  }
  // every tile corner: height and distance to water; then the tiles
  ground() {
    const { g, M, N, B, seed, S } = this, V = M + 1, H = g.fine(this.H), F = (this.sd = g.fine(this.F)), D = (this.wd = g.fine(this.D)), y = (this.y = new Float32Array(V * V)), t = (this.t = new Uint8Array(M * M));
    const rd = new Float32Array(V * V).fill(99);
    for (const r of this.rivers) for (let i = 1; i < r.length; i++) {
      const [ax, az, aw] = r[i - 1], [bx, bz, bw] = r[i], ux = bx - ax, uz = bz - az, L = ux * ux + uz * uz || 1e-9, R = 15 + aw;
      for (let z = Math.max(0, Math.ceil(Math.min(az, bz) - R)); z <= Math.min(M, Math.max(az, bz) + R); z++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx) - R)); x <= Math.min(M, Math.max(ax, bx) + R); x++) {
        const q = clamp(((x - ax) * ux + (z - az) * uz) / L, 0, 1), d = dhypot(x - ax - ux * q, z - az - uz * q) - aw - (bw - aw) * q, k = z * V + x; if (d < rd[k]) rd[k] = d;
      }
    }
    const T = this.table, tb = T ? g.make() : null; if (T) g.each((k, x, z) => { const c = dcos(T.ang), s = dsin(T.ang), dx = x - T.x, dz = z - T.z; tb[k] = (1 - dhypot((dx * c + dz * s) / T.a, (dz * c - dx * s) / T.b)) * T.b + 9 * noise(x / 27, z / 27, seed + 271) + 5 * noise(x / 12, z / 12, seed + 272); });
    const swell = this.type === 'plains' ? 1.5 : this.homes ? 0.5 : 1.15, tf = T ? g.fine(tb) : null, rp = T ? g.fine(this.ways.filter((w) => w.short).reduce((D, w) => g.line(D, w.pts, 40), g.make(60))) : null, lv = (this.lv = new Float32Array(V * V)); this.rim2 = T ? new Uint8Array(V * V) : null;
    // fords: where a way meets a river, as long as the way is wide
    const fd = new Float32Array(V * V).fill(99), fords = (this.fords = []);
    if (!this.homes) for (const w of this.ways) for (const r of this.rivers) for (let i = 1; i < w.pts.length; i++) for (let j = 1; j < r.length; j++) {
      const a = w.pts[i - 1], b = w.pts[i], c = r[j - 1], e = r[j]; if (Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) > 9 || !cross(a, b, c, e)) continue;
      const x = (c[0] + e[0]) / 2, z = (c[1] + e[1]) / 2; if (fords.every((q) => dhypot(q[0] - x, q[1] - z) > 11)) fords.push([x, z, b[2]]);
    }
    for (const [x, z, w] of fords) for (let b = Math.max(0, Math.floor(z - 26)); b <= Math.min(M, z + 26); b++) for (let a = Math.max(0, Math.floor(x - 26)); a <= Math.min(M, x + 26); a++) { const d = dhypot(a - x, b - z) - w, k = b * V + a; if (d < fd[k]) fd[k] = d; }
    const gc = dcos(this.grain), gs = dsin(this.grain), crag = (x, z) => {   // big slabs along the land's grain, broken by small ones here and there
      const X = x + 3 * noise(x / 13, z / 13, seed + 292), Z = z + 3 * noise(x / 13, z / 13, seed + 293), a = (X * gc + Z * gs) / 1.6, b = Z * gc - X * gs;
      return 0.17 * Math.min(9, blocks(a, b, 13, seed + 285)) + 0.17 * Math.min(4, blocks(a, b, 6, seed + 294)) * ss(-0.1, 0.4, noise(x / 17, z / 17, seed + 295)) - 0.6;
    };
    const wf = this.wade ? g.fine(this.ways.reduce((D, w) => g.line(D, w.pts, 20), g.make(60))) : D, cl = g.fine(this.U), sea = this.type !== 'river' && this.type !== 'highlands' && this.type !== 'plains';
    for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) {
      const k = z * V + x, w = D[k], road = 1 - ss(-1, 6, w); let f = F[k];
      if (f < 9 && f > -9) f += 1.3 * noise(x / 6.5, z / 6.5, seed + 281) + 0.5 * noise(x / 3.1, z / 3.1, seed + 282) * (1 - road);
      let r = rd[k]; if (r < 12) r += (1.1 * noise(x / 9, z / 9, seed + 283) + 0.5 * noise(x / 4, z / 4, seed + 289)) * (1 - 0.6 * road);
      const d = Math.min(f, r), steep = this.wade ? Math.max(clamp((cl[k] - 0.2) * 3, 0, 1), ss(2, 3.6, H[k])) : clamp((cl[k] - 0.2) * 3, 0, 1);
      if (d > 0) {
        let h = 0.62 + H[k] + 0.2 * noise(x / 15, z / 15, seed + 284) * ss(2, 9, d);
        if (h > 3) h += (h - 3) * 0.3;
        if (h > 3.1) h += Math.min(1, (h - 3.1) / 1.5) * crag(x, z) * (this.wade ? 1.3 : 1);
        const roll = swell * ss(2, 13, d) * (0.45 + 0.55 * ss(0, 14, w)) * Math.max(0, 0.5 + noise(x / 43, z / 43, seed + 287) + 0.4 * noise(x / 18, z / 18, seed + 288)) * (1 - ss(2.5, 5, h)); h += roll; lv[k] = roll;
        if (T) { const ramp = 1 - ss(-1, 8, rp[k]), e = lerp(9, 27, ramp), q = ss(-e, 0, tf[k] + (ramp > 0 ? ramp * 9 : 0)); h += q * T.level; lv[k] += q * T.level; if (ramp < 0.5 && q > 0.12 && q < 0.93) this.rim2[k] = 1; }
        else if (w < 9) h = smin(h, 2.7 + roll + Math.max(0, w) * 0.55, 1.2);
        if (d < 16) h = smin(h, 0.02 + d * (0.15 + 0.3 * steep) + d * d * (0.03 + 0.03 * steep), 0.5 * Math.min(1, d / 3));
        y[k] = h;
      } else {
        const beach = sea && r > 4 ? 0.45 + 0.55 * ss(-0.3, 0.4, noise(x / 33, z / 33, seed + 286)) : 1, e = -d * beach, bed = -1.35 * (1 - 1 / sq(1 + 0.26 * e));
        const ford = r < f + 3 ? 1 - ss(-2, this.wade ? 5 : 8, fd[k]) : this.wade ? 1 - ss(-1, 6, wf[k]) : 0;
        y[k] = lerp(bed, -0.24 * Math.min(1, e / 1.1), ford) - 0.012;
      }
    }
    const reef = new Uint8Array(this.reefs.length ? V * V : 0); for (const [rx, rz, r] of this.reefs) for (let z = Math.ceil(rz - r * 1.5); z <= rz + r * 1.5; z++) for (let x = Math.ceil(rx - r * 1.5); x <= rx + r * 1.5; x++) {   // black teeth straight out of the lake
      const k = z * V + x, d = dhypot(x - rx, z - rz) / r + 0.3 * noise(x / 5, z / 5, seed + 296) + 0.12, h = 5 * (1 - ss(0, 1.05, d)); if (d < 1.05 && wf[k] > 0.5 && h > y[k]) { y[k] = h + ss(1.5, 4, h) * crag(x, z); reef[k] = 1; }
    }
    // town grounds: level within 14 tiles, easing out
    for (const s of S) {
      const lvl = clamp(y[Math.round(s[1]) * V + Math.round(s[0])], 0.9, T ? 6 : 2.6), R = Math.min(27, this.home + 3);
      for (let z = Math.ceil(s[1] - R); z <= s[1] + R; z++) for (let x = Math.ceil(s[0] - R); x <= s[0] + R; x++) { const k = z * V + x, d = dhypot(x - s[0], z - s[1]); if (d > R) continue; const q = ss(14.5, R, d); y[k] = d < 15 ? lvl : Math.max(y[k] < 0 ? y[k] : 0.1, lvl + (y[k] - lvl) * q); }
    }
    const rocky = this.type !== 'plains';
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
      const k = z * V + x, a = (y[k] + y[k + 1] + y[k + V] + y[k + V + 1]) / 4; let q = 0;
      if (reef.length && a > 0 && (reef[k] || reef[k + 1] || reef[k + V] || reef[k + V + 1])) q = 5;
      else if (a < 0) q = a < -0.5 ? 4 : 3;
      else if (rocky || !this.inside(x, z, -1)) { const l = lv[k]; if (a - l > 3.35 + 0.55 * noise(x / 8, z / 8, seed + 291) && D[k] > 1.5) q = 5; else if (this.rim2 && this.rim2[k] && this.rim2[k + V + 1]) q = 5; }
      t[z * M + x] = q;
    }
    for (const s of S) for (let z = Math.floor(s[1] - 16); z < s[1] + 16; z++) for (let x = Math.floor(s[0] - 16); x < s[0] + 16; x++) if (dhypot(x + 0.5 - s[0], z + 0.5 - s[1]) < 15) t[z * M + x] = 0;
  }
  // no pebbles of rock, no closed pockets in it, no puddles
  clean() {
    const { t, M } = this, seen = new Uint8Array(M * M), q = new Int32Array(M * M);
    const flood = (k0, f) => { let a = 0, b = 0, inn = 0; q[b++] = k0; seen[k0] = 1; while (a < b) { const c = q[a++], x = c % M, z = (c / M) | 0; if (x === 0 || z === 0 || x === M - 1 || z === M - 1) { inn = 1; continue; } for (const j of [c - 1, c + 1, c - M, c + M]) if (!seen[j] && f(t[j])) { seen[j] = 1; q[b++] = j; } } return [b, inn]; };
    const rock = (v) => v === 5, water = (v) => v === 3 || v === 4, dry = (v) => v !== 4 && v !== 5;
    for (let k = 0; k < M * M; k++) if (!seen[k] && rock(t[k])) { const [n, e] = flood(k, rock); if (n < 26 && !e) for (let i = 0; i < n; i++) t[q[i]] = 0; }
    seen.fill(0); for (let k = 0; k < M * M; k++) if (!seen[k] && water(t[k])) { const [n, e] = flood(k, water); if (n < 14 && !e) for (let i = 0; i < n; i++) { const c = q[i], v = ((c / M) | 0) * (M + 1) + c % M; t[c] = 0; for (const j of [v, v + 1, v + M + 1, v + M + 2]) this.y[j] = Math.max(this.y[j], 0.12); } }
    seen.fill(0); for (const s of this.S) { const k = Math.floor(s[1]) * M + Math.floor(s[0]); if (!seen[k]) flood(k, dry); }
    this.open = seen.slice();   // ground an army of some town can walk to
    if (!this.homes) for (let k = 0; k < M * M; k++) if (!seen[k] && dry(t[k])) {
      const [n, e] = flood(k, dry); if (e || n > 400) continue; let r = 0; for (let i = 0; i < n; i++) for (const j of [q[i] - 1, q[i] + 1, q[i] - M, q[i] + M]) if (t[j] === 5) r++; else if (t[j] === 4) r--;
      if (r > 0) for (let i = 0; i < n; i++) if (t[q[i]] !== 3) t[q[i]] = 5;
    }
  }
  // An army that halts beside a thin river or ridge has some of its places on the far side. Where the walk round is
  // long those men would end up cut off from the rest: such a barrier gets one more small ford or gap there. (Never across the sea: ships pass there.)
  gaps() {
    const { t, y, wd, M, B, N, open } = this, V = M + 1, far = this.type === 'highlands' ? 18 : 14, long = 66, seen = new Int32Array(M * M).fill(-1), q = new Int32Array(9000);
    const dry = (k) => t[k] !== 4 && t[k] !== 5, inn = (x, z) => x > B && z > B && x < B + N - 1 && z < B + N - 1, spots = [];
    for (let z = B + 2; z < B + N - 2; z += 3) for (let x = B + 2; x < B + N - 2; x += 3) { const k = z * M + x; if (!open[k] || !dry(k)) continue; if (!dry(k + 3) || !dry(k - 3) || !dry(k + 3 * M) || !dry(k - 3 * M)) spots.push([this.rnd(), x, z]); }
    spots.sort((a, b) => a[0] - b[0]);
    spots.forEach(([, x, z], n) => {
      let a = 0, b = 0, end = 1; const k0 = z * M + x; q[b++] = k0; seen[k0] = n;
      for (let step = 0; step < long && a < end; step++) { while (a < end) { const c = q[a++]; for (const j of [c - 1, c + 1, c - M, c + M]) if (seen[j] !== n && dry(j) && inn(j % M, (j / M) | 0) && b < q.length) { seen[j] = n; q[b++] = j; } } end = b; }
      let best = null, bd = far + 0.1; for (let v = -far; v <= far; v++) for (let u = -far; u <= far; u++) { const d = dhypot(u, v), k = (z + v) * M + x + u; if (d < bd && inn(x + u, z + v) && open[k] && dry(k) && seen[k] !== n) { bd = d; best = [x + u, z + v]; } }
      if (!best || this.town(x, z) < 17) return;
      const mx = (x + best[0]) / 2, mz = (z + best[1]) / 2; if (this.sea && !this.wade) { const v = t[Math.floor(mz) * M + Math.floor(mx)]; if ((v === 3 || v === 4) && !this.rivers.some((r) => r.some((p) => dhypot(p[0] - mx, p[1] - mz) < 6))) return; }
      const [ex, ez] = best, dx = ex - x, dz = ez - z, L = dx * dx + dz * dz, w = 3.2, h0 = y[z * V + x], h1 = y[ez * V + ex], R = 11, dist = (px, pz) => { const s = clamp(((px - x) * dx + (pz - z) * dz) / L, 0, 1); return [dhypot(px - x - dx * s, pz - z - dz * s), s]; };
      for (let v = Math.min(z, ez) - R; v <= Math.max(z, ez) + R; v++) for (let u = Math.min(x, ex) - R; u <= Math.max(x, ex) + R; u++) {
        const [d, s] = dist(u, v), k = v * V + u, e = ss(w, w + (y[k] < 0 ? 4.5 : 7), d); wd[k] = Math.min(wd[k], d - w); if (e >= 1) continue;
        if (y[k] < -0.24) y[k] = lerp(-0.24, y[k], e); else y[k] = Math.min(y[k], lerp(Math.max(0.12, lerp(h0, h1, s)) + 0.3, y[k], e));
      }
      for (let v = Math.min(z, ez) - R; v <= Math.max(z, ez) + R; v++) for (let u = Math.min(x, ex) - R; u <= Math.max(x, ex) + R; u++) {
        const [d] = dist(u + 0.5, v + 0.5), k = v * V + u, c = v * M + u; if (d > w + 7) continue; const h = (y[k] + y[k + 1] + y[k + V] + y[k + V + 1]) / 4;
        if (t[c] === 5 ? d < w + 0.6 : t[c] === 3 || t[c] === 4) t[c] = h >= 0 ? 0 : h < -0.5 ? 4 : 3;
      }
    });
  }
  // tiles from here to what stops an army (rock, deep water, the outer ring), up to 40
  clear() {
    const { t, M, B, N } = this, D = new Float32Array(N * N), at = (x, z) => { const v = t[(z + B) * M + x + B]; return v === 4 || v === 5 || x < 1 || z < 1 || x >= N - 1 || z >= N - 1 ? 0 : 40; };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let d = at(x, z); const k = z * N + x; if (d) { if (x) d = Math.min(d, D[k - 1] + 1); if (z) { d = Math.min(d, D[k - N] + 1); if (x) d = Math.min(d, D[k - N - 1] + 1.414); if (x < N - 1) d = Math.min(d, D[k - N + 1] + 1.414); } } D[k] = d; }
    for (let z = N - 1; z >= 0; z--) for (let x = N - 1; x >= 0; x--) { const k = z * N + x; let d = D[k]; if (!d) continue; if (x < N - 1) d = Math.min(d, D[k + 1] + 1); if (z < N - 1) { d = Math.min(d, D[k + N] + 1); if (x < N - 1) d = Math.min(d, D[k + N + 1] + 1.414); if (x) d = Math.min(d, D[k + N - 1] + 1.414); } D[k] = d; }
    return D;
  }
  // is it a land to play on? Land maps: an army 10 wide gets from every town to every other. Islands: nobody does.
  sound() {
    const { t, M, B, N, S, na } = this; for (let k = 0; k < this.y.length; k++) if (!(this.y[k] > -5 && this.y[k] < 40)) return false;
    const D = (this.room = this.clear()); if (na < 2) return true;
    const seen = new Uint8Array(N * N), q = new Int32Array(N * N), at = (s) => clamp(Math.floor(s[1] - B), 1, N - 2) * N + clamp(Math.floor(s[0] - B), 1, N - 2);
    const go = (k0, ok) => { seen.fill(0); let a = 0, b = 0; q[b++] = k0; seen[k0] = 1; while (a < b) { const c = q[a++], x = c % N, z = (c / N) | 0; for (const j of [c - 1, c + 1, c - N, c + N]) { if (j < 0 || j >= N * N || Math.abs(j % N - x) + Math.abs(((j / N) | 0) - z) !== 1 || seen[j] || !ok(j)) continue; seen[j] = 1; q[b++] = j; } } return b; };
    if (this.homes) { for (let i = 0; i < na; i++) { go(at(S[i]), (j) => { const v = t[(((j / N) | 0) + B) * M + j % N + B]; return v !== 4 && v !== 5; }); for (let j = 0; j < na; j++) if (j !== i && seen[at(S[j])]) return false; } return true; }
    const wide = (j) => D[j] >= 4.6, off = new Uint8Array(N * N), from = new Int32Array(N * N);
    go(at(S[0]), wide); if (!S.every((s) => seen[at(s)])) return false;
    // and a second way: with the shortest one and 9 tiles on either side of it shut (but for the town grounds), still through
    for (let i = 0; i < na; i++) {
      if (na === 2 && i) break; const a = at(S[i]), s = S[(i + 1) % na], b = at(s), P = S[i]; seen.fill(0); off.fill(0); let h = 0, e = 0; q[e++] = a; seen[a] = 1;
      while (h < e && !seen[b]) { const c = q[h++], x = c % N, z = (c / N) | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const X = x + u, Z = z + v, j = Z * N + X; if (X < 0 || Z < 0 || X >= N || Z >= N || seen[j] || !wide(j)) continue; seen[j] = 1; from[j] = c; q[e++] = j; } }
      for (let c = b, n = 0; c !== a; c = from[c], n++) { if (n % 3) continue; const x = c % N, z = (c / N) | 0; if (Math.min(dhypot(x + B - P[0], z + B - P[1]), dhypot(x + B - s[0], z + B - s[1])) < 27) continue; for (let v = -9; v <= 9; v++) for (let u = -9; u <= 9; u++) if (u * u + v * v < 82 && x + u >= 0 && z + v >= 0 && x + u < N && z + v < N) off[(z + v) * N + x + u] = 1; }
      go(a, (j) => D[j] >= 4.6 && !off[j]); if (!seen[b]) return false;
    }
    return true;
  }
  // places with a story: marks on small stands of rock (docs-buyu: the contract with the landmark builder)
  stories() {
    const { t, y, M, B, N, S, hub, seed } = this, V = M + 1, marks = (this.marks = []), R = (a, b) => this.R(a, b);
    const far = (x, z, d) => marks.every((m) => dhypot(m.x + B - x, m.z + B - z) >= d) && this.town(x, z) >= 24;
    const room = (x, z) => this.room[clamp(Math.floor(z - B), 0, N - 1) * N + clamp(Math.floor(x - B), 0, N - 1)];
    const stand = (kind, x, z, r, rot) => {
      const lvl = y[Math.round(z) * V + Math.round(x)] + 0.3;
      for (let b = Math.floor(z - r - 4); b <= z + r + 4; b++) for (let a = Math.floor(x - r - 4); a <= x + r + 4; a++) { const d = dhypot(a - x, b - z), k = b * V + a; if (y[k] > 0.1) y[k] += (lvl - y[k]) * (1 - ss(r, r + 4, d)) * ss(0.1, 0.9, y[k]); if (dhypot(a + 0.5 - x, b + 0.5 - z) < r + 0.3) t[b * M + a] = 5; }
      marks.push({ kind, x: x - B, z: z - B, r, rot });
    };
    const pick = (l) => l[(this.rnd() * l.length) | 0], shut = (x, z, r) => { for (let b = Math.floor(z - r); b <= z + r; b++) for (let a = Math.floor(x - r); a <= x + r; a++) if (dhypot(a + 0.5 - x, b + 0.5 - z) < r) t[b * M + a] = 5; };
    // the main one: in the open at the prize, with room for an army on both sides
    // (the kinds take turns from seed to seed; which of its forms the builder picks goes by the room it finds)
    const dark = this.type === 'danger', main = dark && this.kind === 'crater' ? 'ribs' : ['ruin', 'greattree', 'stones', 'colossus', dark ? 'ribs' : 'shrine'][((seed % 5) + 5) % 5], r0 = main === 'ribs' ? (N < 160 ? 5.5 : 7) : N < 160 ? 3.6 : main === 'colossus' && this.rnd() < 0.5 ? 3.8 : 4.8; let best = null, bs = -1e9;
    for (let i = 0; i < 90; i++) { const a = R(0, TAU), q = i ? R(0, 30) : 0, x = Math.round(hub[0] + dcos(a) * q), z = Math.round(hub[1] + dsin(a) * q); if (!this.inside(x, z, 14) || this.town(x, z) < 30) continue; const c = room(x, z); if (c < (this.homes ? 5 : r0 + 7)) continue; const s = -q + Math.min(c, 18) * 0.7; if (s > bs) { bs = s; best = [x, z]; } }
    if (best) stand(main, best[0], best[1], r0, main === 'ribs' ? R(-0.7, 0.7) : R(0, TAU));   // (ribs: their long side to the camera)
    const fall = (x, z, rot) => { shut(x - 3 * dcos(rot), z - 3 * dsin(rot), 3.6); marks.push({ kind: 'falls', x: x - B, z: z - B, r: 3, rot }); };   // (its cliff stands behind the foot)
    // falls: water right under high rock (the spring of a gorge first)
    if (this.spring) { const p = this.spring, x = p[2][0], z = p[2][1]; if (this.inside(x, z, 7)) fall(x, z, datan2(p[8][1] - p[2][1], p[8][0] - p[2][0])); }
    const hAt = (x, z) => y[clamp(Math.round(z), 0, M) * V + clamp(Math.round(x), 0, M)], tAt = (x, z) => t[Math.floor(z) * M + Math.floor(x)];
    const seek = (n, f) => { let b = null, s0 = 0; for (let i = 0; i < n; i++) { const x = Math.floor(R(B + 8, B + N - 8)) + 0.5, z = Math.floor(R(B + 8, B + N - 8)) + 0.5; if (!far(x, z, 32)) continue; const s = f(x, z); if (s && s[0] > s0) { s0 = s[0]; b = [x, z, s[1]]; } } return b; };
    const dirs = []; for (let i = 0; i < 8; i++) dirs.push([dcos(i * PI / 4), dsin(i * PI / 4), i * PI / 4]);
    if (!dark && !marks.some((m) => m.kind === 'falls')) { const p = seek(1600, (x, z) => { if (tAt(x, z) !== 4) return null; let b = 0, r = 0; for (const [c, s, a] of dirs) { const h = hAt(x + c * 6, z + s * 6); if (tAt(x + c * 5, z + s * 5) === 5 && h > 4 && h > b) { b = h; r = a + PI; } } return b ? [b, r] : null; }); if (p) fall(p[0], p[1], p[2] > PI ? p[2] - TAU : p[2]); }
    if (!dark && (this.sea || this.rivers.length === 0)) { const p = seek(1400, (x, z) => { if (tAt(x, z) !== 4 || !this.sea) return null; for (const [c, s, a] of dirs) if (tAt(x + c * 4.5, z + s * 4.5) === 0 && tAt(x - c * 8, z - s * 8) === 4 && tAt(x - c * 14, z - s * 14) === 4) return [1 + this.rnd(), a + PI / 2 + R(-0.4, 0.4)]; return null; });
      if (p) { const [x, z, a] = p, c = dcos(a), s = dsin(a); for (let b = -5; b <= 5; b++) for (let e = -5; e <= 5; e++) { const u = (e * c + b * s) / 4, v = (b * c - e * s) / 1.7; if (u * u + v * v > 1) continue; const k = Math.floor(z + b) * M + Math.floor(x + e); if (t[k] === 3 || t[k] === 4) t[k] = 5; } for (let b = -8; b <= 8; b++) for (let e = -8; e <= 8; e++) { const k = Math.round(z + b) * V + Math.round(x + e), q = dhypot((e * c + b * s) / 5, (b * c - e * s) / 2.7); if (y[k] < -0.14) y[k] = lerp(-0.14, y[k], ss(0.5, 1.6, q)); } marks.push({ kind: 'wreck', x: x - B, z: z - B, r: 3, rot: a }); } }
    // at the foot of a rock wall beside open ground
    const foot = (this.type === 'plains' ? ['shrine', 'greattree', 'stones', 'ruin'] : dark ? ['arch', 'stones', 'greattree', 'ruin'] : ['arch', 'shrine', 'stones', 'greattree']).filter((q) => q !== main), one = pick(foot.slice(0, 2));
    for (const kind of [one, pick(foot.filter((q) => q !== one))].slice(0, N >= 192 ? 2 : 1)) {
      if (marks.length >= 5) break; const p = seek(1200, (x, z) => { if (tAt(x, z) !== 5 || this.wd[Math.round(z) * V + Math.round(x)] < 5) return null; let n = 0, b = null; for (const [c, s, a] of dirs) { if (tAt(x + c * 2, z + s * 2) === 5 && tAt(x + c * 3.6, z + s * 3.6) !== 5) n++; if (tAt(x + c * 5, z + s * 5) === 0 && room(x + c * 8, z + s * 8) > 6 && hAt(x + c * 7, z + s * 7) < 2.8) b = a; } return b === null || n > 5 ? null : [2 + this.rnd(), b > PI ? b - TAU : b]; });
      if (p) { const r = kind === 'arch' ? 4.4 : 3.6; shut(p[0], p[1], r); marks.push({ kind, x: p[0] - B, z: p[1] - B, r, rot: p[2] }); }
      else if (this.type === 'plains' || dark) { const q = seek(400, (x, z) => (tAt(x, z) === 0 && this.wd[Math.round(z) * V + Math.round(x)] > 8 && this.sd[Math.round(z) * V + Math.round(x)] > 8 ? [1 + this.rnd(), R(0, TAU)] : null)); if (q) stand(kind, Math.round(q[0]), Math.round(q[1]), 3.6, q[2]); }
    }
    if (dark && marks.length < 2) { const w = (x, z) => this.wd[z * V + x]; let b = null, s0 = -1; for (let i = 0; i < 2500; i++) { const x = Math.floor(R(B + 9, B + N - 9)), z = Math.floor(R(B + 9, B + N - 9)), c = room(x, z), d = Math.min(26, this.town(x, z)), s = marks.reduce((m, q) => Math.min(m, dhypot(q.x + B - x, q.z + B - z)), 40); if (tAt(x, z) !== 0 || c < 8.5 || d < 21 || s < 16 || w(x, z) < 4 || y[z * V + x] < 0.5) continue; if (d + s * 0.5 + this.rnd() > s0) { s0 = d + s * 0.5 + this.rnd(); b = [x, z]; } } if (b) stand(pick(['stones', 'ruin'].filter((q) => q !== main)), b[0], b[1], 3.4, R(0, TAU)); }   // (a small board: wherever there is room)
  }
  // woods in groves of 20 to 90 trees with bays and lanes between them: along the foot of the ranges, in river bends and
  // beside the ways and fields, never on them; spread so that no large stretch of land goes without
  wood() {
    const { t, y, wd, sd, M, B, N, seed, S, marks, homes } = this, V = M + 1, no = new Uint8Array(M * M), low = homes ? 0.35 : 0.5, shore = homes ? 2 : 2.5, near = homes ? 15 : 20, set = [];
    let land = 0; for (let z = B; z < B + N; z++) for (let x = B; x < B + N; x++) { const v = t[z * M + x]; if (v !== 3 && v !== 4) land++; }
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) { const k = z * M + x, v = z * V + x; if (t[k] !== 0 || x < 1 || z < 1 || x > M - 2 || z > M - 2 || y[v] < low || sd[v] < shore || (!homes && wd[v] < 2.5) || (this.inside(x, z, -30) && this.town(x + 0.5, z + 0.5) < near) || marks.some((m) => dhypot(m.x + B - x, m.z + B - z) < m.r + 5)) no[k] = 1; }
    // (none right before a deposit either: from the south they would hide it)
    for (const [, x, z] of this.mines || []) for (let b = -3; b <= 5; b++) for (let a = -3; a <= 3; a++) if (a * a + b * b < 12 || (b > 0 && Math.abs(a) < 3)) no[(z + B + b) * M + x + B + a] = 1;
    // a grove of n trees from (x, z), drawn out along the shore, the slope or the way beside it
    const grow = (x, z, n) => {
      const v = z * V + x, F = sd[v] < 14 ? sd : y[v] > 1.3 ? y : wd, gx = F[v + 1] - F[v - 1], gz = F[v + V] - F[v - V], a = Math.abs(gx) + Math.abs(gz) > 1e-4 ? datan2(gz, gx) + PI / 2 : this.grain, c = dcos(a), s = dsin(a), long = this.R(1.1, 1.7), got = [], edge = new Map();
      const add = (k) => { if (no[k] || edge.has(k)) return; const X = k % M, Z = (k / M) | 0, u = (X - x) * c + (Z - z) * s, w = (Z - z) * c - (X - x) * s; edge.set(k, dhypot(u / long, w) * (1 + 0.55 * noise(X / 5.5, Z / 5.5, seed + 311)) + 1.6 * noise(X / 3.2, Z / 3.2, seed + 312)); };
      add(z * M + x); while (got.length < n) { let b = -1, bv = 1e9; for (const [k, d] of edge) if (d < bv) { bv = d; b = k; } if (b < 0) break; edge.set(b, 1e9); got.push(b); for (const j of [b - 1, b + 1, b - M, b + M]) add(j); }
      if (got.length < 18) return 0;
      for (const k of got) t[k] = 6; for (const k of got) for (let b = -3; b <= 3; b++) for (let e = -3; e <= 3; e++) { const j = k + b * M + e; if (j >= 0 && j < M * M && b * b + e * e < 11) no[j] = 1; }
      set.push([x, z]); return got.length;
    };
    // how good a place is: clear of other groves, and by something worth standing beside
    const worth = (x, z, gap) => { const k = z * M + x, v = z * V + x; if (no[k]) return -1; let d = gap; for (const g of set) d = Math.min(d, dhypot(g[0] - x, g[1] - z)); const w = homes ? 0 : wd[v], h = y[v]; return 1.6 * d / gap + 0.5 * (1 - ss(7, 16, w)) + 0.35 * ss(1.2, 2, h) * (1 - ss(3.4, 4.6, h)) + 0.35 * (1 - ss(7, 15, sd[v])) + 0.3 * this.rnd(); };
    // groves stand in company here and leave a wide meadow there
    const airy = (x, z) => lerp(19, 47, ss(-0.35, 0.4, noise(x / 38, z / 38, seed + 313)));
    const plant = (n, at, tries, gap) => { let b = null, bs = 0; for (let i = 0; i < tries; i++) { const [x, z] = at(), X = Math.round(x), Z = Math.round(z); if (X < 3 || Z < 3 || X > M - 4 || Z > M - 4) continue; const s = worth(X, Z, gap || airy(X, Z)); if (s > bs) { bs = s; b = [X, Z]; } } return b ? grow(b[0], b[1], n) : 0; };
    const size = () => (this.rnd() < 0.5 ? this.RI(62, 90) : this.RI(22, 60)), share = ({ river: 0.064, highlands: 0.071, plains: 0.077, inlandsea: 0.056, danger: 0.062 }[this.type] || 1) * (homes ? 1 : lerp(0.72, 1, clamp((N - 128) / 64, 0, 1)));
    const want = Math.round(Math.min(0.116 * land, share * N * N * this.R(0.95, 1.08))); let left = want;   // (the game keeps woods under 12% of the land)
    // first the same for every town, on its own ground
    const need = Math.min(homes ? 190 : 170, Math.floor(want / S.length)); S.forEach((p) => { let n = need; for (let i = 0; i < 12 && n >= 18; i++) { const got = plant(Math.min(n, n < 110 && n > 90 ? 55 : 85), () => { const a = this.R(0, TAU), r = this.R(near, homes ? 33 : 35), x = p[0] + dcos(a) * r, z = p[1] + dsin(a) * r; return this.inside(x, z, 3) && r < this.town(x, z) + 0.01 ? [x, z] : [0, 0]; }, 60, 24); n -= got; left -= got; } });
    for (let i = 0; i < want / 12 && left >= 18; i++) left -= plant(Math.min(size(), left), () => [this.R(B + 2, B + N - 2), this.R(B + 2, B + N - 2)], 40);
    // and as thick past the edge
    for (let i = 0, n = Math.round((want - left) / 55 * (M * M / (N * N) - 1) * (homes ? 0.4 : 0.9)); i < n; i++) plant(size(), () => { const x = this.R(3, M - 3), z = this.R(3, M - 3); return this.inside(x, z, -3) ? [0, 0] : [x, z]; }, 14);
  }
  // bare earth: beaches in the coves and a worn, broken track along each way
  trails() {
    const { t, y, M, seed, sd } = this, V = M + 1;
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) { const k = z * M + x, v = z * V + x; if (t[k] === 0 && sd[v] < 5 && y[v] < 0.55 && noise(x / 24, z / 24, seed + 321) > -0.05) t[k] = 2; }
    if (this.homes) return;
    const past = [];   // no second track beside another
    this.ways.forEach((w, n) => { const from = past.length; w.pts.forEach((p, i) => { past.push(p); if (this.town(p[0], p[1]) > 9) for (let j = 0; j < from; j++) if (Math.abs(past[j][0] - p[0]) + Math.abs(past[j][1] - p[1]) < 9) return; if (this.town(p[0], p[1]) < 11 || noise(i / 9, n + 0.5, seed + 331) < (w.short ? -0.6 : -0.3)) return; for (let z = Math.floor(p[1] - 2); z <= p[1] + 2; z++) for (let x = Math.floor(p[0] - 2); x <= p[0] + 2; x++) if (x > 0 && z > 0 && x < M && z < M && dhypot(x + 0.5 - p[0], z + 0.5 - p[1]) < 1.15 && t[z * M + x] === 0) t[z * M + x] = 2; }); });
  }
  // deposits, berries and deer: rich ones at the prizes; the rest in rounds, each round one for every town at the same distance
  wealth() {
    const { t, M, B, N, S, na, wd, open, marks } = this, V = M + 1, out = (this.mines = []), n = Math.max(2 * na, Math.round(N / 9)), ores = this.wade ? Math.max(4 * na, Math.round(N / 13)) : n, seen = (x, z) => !byMark(marks, x - B, z - B, 2);
    const free = (x, z, r) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const q = t[(z + b) * M + x + a]; if (q !== 0 && (q !== 2 || !this.homes)) return false; } return true; };
    const gap = (x, z, ore, d) => { for (const m of out) if (dhypot(m[1] + B - x, m[2] + B - z) < (ore && (m[0] === 'gold' || m[0] === 'stone') ? d : 6)) return false; return true; };
    const add = (type, x, z, c) => out.push([type, x - B, z - B, c]), left = { gold: ores, stone: ores, berries: n, deer: n };
    for (const [px, pz, k] of this.prizes) for (const type of k > 2 ? ['gold', 'stone', 'gold', 'stone', 'gold'] : k > 1 ? ['gold', 'stone', 'gold'] : ['gold', 'stone']) {
      let b = null, bs = 1e9; for (let i = 0; i < 60; i++) { const a = this.R(0, TAU), r = this.R(3, 19), x = Math.round(px + dcos(a) * r), z = Math.round(pz + dsin(a) * r); if (!this.inside(x, z, 5) || !free(x, z, 1) || this.town(x, z) < 26 || !gap(x, z, true, 8)) continue; const s = Math.abs(r - 10) + this.rnd(); if (s < bs && seen(x, z)) { bs = s; b = [x, z]; } }
      if (b) { add(type, b[0], b[1], this.wade ? 7 : 5); left[type]--; }
    }
    const own = S.map((s) => { let r = 1e9; for (const o of S) if (o !== s) r = Math.min(r, dhypot(o[0] - s[0], o[1] - s[1])); return r; }), reach = Math.max(34, Math.min(0.62 * N, na < 3 ? 0.6 * N : 0.5 * N));
    const lands = this.homes ? this.shores() : null;
    for (const type of ['gold', 'stone', 'berries', 'deer']) {
      const ore = type === 'gold' || type === 'stone', rounds = Math.max(1, Math.round(left[type] / na));
      for (let r = 0; r < rounds; r++) {
        const far = this.wade && ore && r === 0 ? this.R(28, 36) : lerp(lands ? 19 : type === 'berries' ? 24 : 27, reach, Math.sqrt((r + this.R(0.05, 0.5)) / rounds)), c = this.RI(3, 5), got = [];
        for (let i = 0; i < na; i++) {
          let b = null, bs = 1e9; const s = S[i];
          for (let j = 0; j < (lands ? 220 : 70); j++) {
            const a = this.R(0, TAU), q = lands ? this.R(17, reach) : far + this.R(-3, 3) - (j > 40 ? this.R(0, far - 26) : 0), x = Math.round(s[0] + dcos(a) * q), z = Math.round(s[1] + dsin(a) * q); if (!this.inside(x, z, 5) || !free(x, z, 1)) continue;
            const k = z * V + x, d = dhypot(x - s[0], z - s[1]); if (d > this.town(x, z) + 0.01 || (wd[k] < 1 && ore && !this.homes) || (!lands && !open[z * M + x]) || !gap(x, z, ore, lands ? 7 : na > 4 ? 8 : 10)) continue;
            if (lands && r < rounds * 0.4 && lands[(z - B) * N + x - B] !== i + 1) continue;
            let foot = 0; if (ore) for (const [e, f] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (t[(z + f) * M + x + e] === 5) foot = 5;
            const v = Math.abs(d - far) + this.rnd() * 2 - foot; if (v < bs && (type === 'deer' || seen(x, z))) { bs = v; b = [x, z]; }
          }
          if (b) got.push(b);
        }
        if (got.length === na || r > 0) for (const p of got) add(type, p[0], p[1], ore ? c : 3);
      }
    }
    // whoever has clearly less stone and gold within reach than the others gets another deposit
    for (const R of this.wade ? [Math.min(60, 0.32 * N), Math.min(42, 0.3 * N)] : [Math.min(60, 0.32 * N)]) if (na > 1) for (let i = 0; i < 3 * na; i++) {
      const have = S.map((s) => { const h = { gold: 0, stone: 0 }; for (const m of out) if (h[m[0]] !== undefined && dhypot(m[1] + B - s[0], m[2] + B - s[1]) < R - 2) h[m[0]] += m[3]; return h; });
      let w = 0, top = 0; have.forEach((h, j) => { const n = h.gold + h.stone; if (n < have[w].gold + have[w].stone) w = j; top = Math.max(top, n); }); if (have[w].gold + have[w].stone >= top * 0.75) break;
      for (let j = 0; j < 150; j++) { const a = this.R(0, TAU), q = this.R(lands ? 17 : 25, R - 4), x = Math.round(S[w][0] + dcos(a) * q), z = Math.round(S[w][1] + dsin(a) * q); if (!this.inside(x, z, 5) || !free(x, z, 1) || q > this.town(x, z) + 1 || (!lands && !open[z * M + x]) || !gap(x, z, true, 8) || !seen(x, z)) continue; add(have[w].gold <= have[w].stone ? 'gold' : 'stone', x, z, 4); break; }
    }
  }
  // which town's isle a tile belongs to (0: none)
  shores() {
    const { t, M, B, N, S } = this, l = new Uint8Array(N * N); S.forEach((s, i) => { const q = [Math.floor(s[1] - B) * N + Math.floor(s[0] - B)]; l[q[0]] = i + 1; for (let h = 0; h < q.length; h++) { const c = q[h], x = c % N, z = (c / N) | 0; for (const [a, b] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) { if (a < 0 || b < 0 || a >= N || b >= N) continue; const j = b * N + a, v = t[(b + B) * M + a + B]; if (!l[j] && v !== 4 && v !== 5) { l[j] = i + 1; q.push(j); } } } });
    return l;
  }
}
const R0 = (L, N) => L.R(0.1, 0.13) * N;
const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return (s(a, b, c) > 0) !== (s(a, b, d) > 0) && (s(c, d, a) > 0) !== (s(c, d, b) > 0); };

// -> { outer, marks, mines, kind } with heights and tiles written, or null when no try gave a sound land
export function scriptLandscape(type, { N, V, seed, starts, heights, tiles, kind }) {
  for (let roll = 0; roll < 6; roll++) {
    const L = new Land(type, N, starts, (seed + roll * 104729) | 0, kind).build(); if (!L) continue;
    const { B, M, y, t } = L, W = M + 1;
    for (let z = 0; z < V; z++) for (let x = 0; x < V; x++) heights[z * V + x] = y[(z + B) * W + x + B];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) tiles[z * N + x] = t[(z + B) * M + x + B];
    return { outer: { B, M, hv: y, t }, marks: L.marks, mines: L.mines, kind: L.kind, roll };
  }
  return null;
}
