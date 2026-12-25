// Aevum - what grows and lies where (view only): the ground layers of every terrain vertex, and the chiselled relief
// of the rock. Everything follows from the land (tiles, heights, water, woods) and the match's seed.
import { GROUND } from './ground-palette.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RING = [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 3], [-3, 3], [3, -3], [-3, -3]];
const ROUND = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]];
const RIM = 18;   // tiles past the edge that get the same care as the map itself

// the brush patches' lattices are turned by one of seven angles
const TURN = Array.from({ length: 7 }, (_, k) => [Math.cos(0.6 + k * 0.31), Math.sin(0.6 + k * 0.31)]);

// what the ground needs to know of a match besides its map: towns, mines, and where a tree really stands
export function groundInput(game) {
  const N = game.map.size, mines = [], grown = new Uint8Array(N * N);
  for (const e of game.entities ? game.entities.values() : []) if (e.type === 'tree') grown[(e.z | 0) * N + (e.x | 0)] = 1; else if (e.type === 'gold' || e.type === 'stone') { const m = mines.find((q) => Math.hypot(q[0] - e.x, q[1] - e.z) < 5); if (m) { m[3]++; m[0] += (e.x - m[0]) / m[3]; m[1] += (e.z - m[1]) / m[3]; } else mines.push([e.x, e.z, undefined, 1]); }
  const starts = (game.players || []).filter((p) => p && p.startX != null && !p.spectator).map((p) => [p.startX, p.startZ]);
  return { starts, mines, grown };
}

const mixed = (h) => { h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class GroundMap {
  constructor({ map, H, climate, seed, starts, mines, grown }) {
    this.grown = grown;   // per tile: a tree stands here (some forest tiles have none)
    this.map = map; this.H = H; this.N = map.size; this.K = GROUND[climate] || GROUND.temperate;
    this.seed = Math.imul(seed | 0, 0x9e3779b1) | 0; this.starts = starts; this.mines = mines;
    this.E = map.outer ? Math.min(RIM, map.outer.B) : 0;
    this.M = this.N + 2 * this.E;
    this.lifted = new Float32Array((this.N + 1) ** 2);   // per vertex: what the view adds to the sim's height
  }

  // built in a worker (world-ahead.js): the plain data that travels, and the ground of it on this side
  data() { const { map, H, K, ...rest } = this; return rest; }
  static from(data, { map, H, climate }) { return Object.assign(Object.create(GroundMap.prototype), data, { map, H, K: GROUND[climate] || GROUND.temperate }); }

  hash(x, z, k) {
    return mixed(Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(k, 0x9e3779b1) ^ this.seed);
  }
  noise(x, z, k) {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
    // (hash() of the four corners, its first line shared)
    const x0 = Math.imul(xi, 0x27d4eb2d), x1 = (x0 + 0x27d4eb2d) | 0, z0 = Math.imul(zi, 0x165667b1), z1 = (z0 + 0x165667b1) | 0, s = Math.imul(k, 0x9e3779b1) ^ this.seed;
    const a = mixed(x0 ^ z0 ^ s), b = mixed(x1 ^ z0 ^ s), c = mixed(x0 ^ z1 ^ s), d = mixed(x1 ^ z1 ^ s);
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * w;
  }
  // one octave on a turned lattice, so no patch edge runs along the map's axes
  turned(x, z, size, k) { const a = TURN[k % 7], c = a[0] / size, s = a[1] / size; return this.noise(x * c - z * s, x * s + z * c, k); }
  // broad patches with bays and tongues: two octaves, spread to about 0..1
  patch(x, z, size, k) {
    const n = this.turned(x, z, size, k) * 0.66 + this.turned(x, z, size / 2.3, k + 3) * 0.34;
    return clamp((n - 0.5) * 1.45 + 0.5, 0, 1);
  }

  tile(x, z) {
    const N = this.N, O = this.map.outer;
    if (O && (x < 0 || z < 0 || x >= N || z >= N)) return O.t[clamp(z + O.B, 0, O.M - 1) * O.M + clamp(x + O.B, 0, O.M - 1)];
    const i = clamp(z, 0, N - 1) * N + clamp(x, 0, N - 1), t = this.map.tiles[i];
    if (t === 6) return this.grown[i] ? 6 : 0;
    if (t !== 3) return t;
    const v = i + Math.floor(i / N), H = this.H;   // (a ford that lies dry above the water is meadow, not a bank)
    return H[v] + H[v + 1] + H[v + N + 1] + H[v + N + 2] > 0.8 ? 0 : 3;
  }

  // distance (tiles, up to `far`) from every vertex of the wide grid to the nearest tile that `test` accepts
  _field(test, far) {
    const { M, E } = this, V = M + 1, D = new Uint8Array(V * V).fill(far * 10), lim = V * V;
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) if (test(this.tiles[z * M + x])) { const i = z * V + x; D[i] = D[i + 1] = D[i + V] = D[i + V + 1] = 0; }
    for (const s of [1, -1]) for (let i = s > 0 ? 0 : lim - 1; i >= 0 && i < lim; i += s) {
      const x = i % V, back = x !== (s > 0 ? 0 : V - 1), fore = x !== (s > 0 ? V - 1 : 0), up = i - s * V;
      let d = D[i]; if (!d) continue;
      if (back) d = Math.min(d, D[i - s] + 10);
      if (up >= 0 && up < lim) { d = Math.min(d, D[up] + 10); if (back) d = Math.min(d, D[up - s] + 14); if (fore) d = Math.min(d, D[up + s] + 14); }
      D[i] = d;
    }
    return { D, V, E };
  }
  _at(F, x, z) { const o = F.E, V = F.V; return F.D[(z + o) * V + x + o] / 10; }
  _in(x, z) { const E = this.E, m = this.N + E; return x >= -E && z >= -E && x <= m && z <= m; }

  *build() {
    this._streams(); yield;
    this._ponds(); yield;
    const { M, E } = this, t = (this.tiles = new Uint8Array(M * M));
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) t[z * M + x] = this.tile(x - E, z - E);
    yield;
    this.water = this._field((k) => k === 3 || k === 4, 9); yield;
    this.solid = this._field((k) => k !== 5, 9); yield;      // (0 at the rock's foot, growing into the mountain)
    this.crag = this._field((k) => k === 5, 6); yield;       // (0 in the rock, growing away from it)
    this.trees = this._field((k) => k === 6, 4); yield;
    this._relief(); yield;
    yield* this._trails();
    yield* this._budget();
    this.tiles = null;
  }

  // Narrow streams lie at the water's level and the smoothed coast buries them: their bed is dug out again (view heights
  // only), where there is no deeper water close by.
  _streams() {
    const { N, H } = this, W = N + 1, S = this.map.heights, T = this.map.tiles, dig = [];
    let A = new Float32Array(W * W), B = new Float32Array(W * W);
    for (let z = 2; z < N - 1; z++) for (let x = 2; x < N - 1; x++) {
      const i = z * W + x; if (S[i] > 0.1 || H[i] < -0.16) continue;
      let wet = 0; for (const t of [i - z, i - z - 1, i - z - N, i - z - N - 1]) if (T[t] === 3 || T[t] === 4) wet++;
      if (wet < 2) continue;
      let open = false;
      for (let b = -2; b <= 2 && !open; b++) for (let a = -2; a <= 2; a++) if (H[i + b * W + a] < -0.25) { open = true; break; }
      if (!open) { dig.push(i); A[i] = wet > 2 ? 1 : 0.8; }
    }
    // (along a blurred line, so the banks do not step with the tiles)
    const near = new Set();
    for (const i of dig) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) near.add(i + b * W + a);
    for (let p = 0; p < 3; p++) {
      for (const i of near) { const x = i % W; if (i < W || i >= W * N || x === 0 || x === N) continue; B[i] = (A[i] * 4 + (A[i - 1] + A[i + 1] + A[i - W] + A[i + W]) * 2 + A[i - W - 1] + A[i - W + 1] + A[i + W - 1] + A[i + W + 1]) / 16; }
      [A, B] = [B, A];
    }
    for (const i of near) {
      const y = (0.36 - A[i]) * 0.9; if (A[i] < 0.2 || y >= H[i]) continue;
      if (S[i] > -0.05) this.lifted[i] += y - H[i];
      H[i] = y;
    }
  }
  // Small ponds are cut from tiles with square corners. The bank fills the corners in (view heights only, always upwards):
  // the shore follows a blurred copy of the pond, wandering a little.
  _ponds() {
    const { N, H } = this, W = N + 1, S = this.map.heights, seen = new Uint8Array(W * W), pond = (this.pond = new Uint8Array(W * W));
    for (let s = 0; s < W * W; s++) {
      if (seen[s] || H[s] >= 0) continue;
      const pool = [s]; seen[s] = 1;
      let x0 = N, x1 = 0, z0 = N, z1 = 0;
      for (let k = 0; k < pool.length; k++) {
        const i = pool[k], x = i % W, z = (i - x) / W;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        for (const q of [x > 0 ? i - 1 : -1, x < N ? i + 1 : -1, i - W, i + W]) if (q >= 0 && q < W * W && !seen[q] && H[q] < 0) { seen[q] = 1; pool.push(q); }
      }
      const bw = x1 - x0 + 1, bh = z1 - z0 + 1;
      if (pool.length < 12 || pool.length > 500 || pool.length < bw * bh * 0.55 || x0 < 5 || z0 < 5 || x1 > N - 5 || z1 > N - 5) continue;   // (rivers, seas)
      const w = bw + 8, h = bh + 8, passes = clamp(Math.round(Math.min(bw, bh) * 0.7), 3, 9);
      let A = new Float32Array(w * h), B = new Float32Array(w * h);
      for (const i of pool) A[((i / W | 0) - z0 + 4) * w + i % W - x0 + 4] = 1;
      for (let p = 0; p < passes; p++) {
        for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) { const i = z * w + x; B[i] = (A[i] * 4 + (A[i - 1] + A[i + 1] + A[i - w] + A[i + w]) * 2 + A[i - w - 1] + A[i - w + 1] + A[i + w - 1] + A[i + w + 1]) / 16; }
        [A, B] = [B, A];
      }
      for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) {
        const f = A[z * w + x], vx = x + x0 - 4, vz = z + z0 - 4, i = vz * W + vx; pond[i] = 1; if (f < 0.04) continue;
        const d = 0.46 + this.turned(vx, vz, 3.4, 23) * 0.14 - f, y = d > 0 ? Math.min(0.3, d * 1.6) : d * 4;
        if (y <= H[i]) continue;
        if (S[i] > -0.05) this.lifted[i] += y - H[i];
        H[i] = y;
      }
    }
  }

  // ---- rock: the mountain's own lumps become flat tilted slabs with steps between them, and its vertices leave the grid
  // how much of it a vertex takes: none at the foot (units walk there), all of it 3 tiles in
  reliefAt(x, z) {
    if (!this._in(x, z)) return 0;
    const d = this._at(this.solid, x, z); if (d < 0.9) return 0;
    let k = smooth(0.5, 2.6, d);
    for (const m of this.map.marks || []) { const r = Math.hypot(x - m.x, z - m.z) - m.r; if (r < 3) k *= smooth(1, 3, r); }   // (landmarks stand on the land as it is)
    return k;
  }
  shift(x, z, axis) { const k = this.reliefAt(x, z); return k ? (this.hash(x, z, 81 + axis) - 0.5) * 0.7 * k : 0; }
  // the land's height as the map has it, past the edge too
  _raw(x, z) {
    const N = this.N, O = this.map.outer;
    if (O && (x < 0 || z < 0 || x > N || z > N)) return O.hv[clamp(z + O.B, 0, O.M) * (O.M + 1) + clamp(x + O.B, 0, O.M)];
    return this.raw[clamp(z, 0, N) * (N + 1) + clamp(x, 0, N)];
  }
  lift(vx, vz) {
    const k = this.reliefAt(vx, vz); if (!k) return 0;
    const C = 4.4, x = vx + this.shift(vx, vz, 0), z = vz + this.shift(vx, vz, 1), ix = Math.floor(x / C), iz = Math.floor(z / C);
    let best = 1e9, a = 0, b = 0, ox = 0, oz = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cz = iz + j, px = (cx + 0.1 + this.hash(cx, cz, 71) * 0.8) * C, pz = (cz + 0.1 + this.hash(cx, cz, 72) * 0.8) * C, dx = x - px, dz = z - pz;
      const d = dx * dx + dz * dz * 1.4 + dx * dz * 0.5 - this.hash(cx, cz, 73) * 9;
      if (d < best) { best = d; a = cx; b = cz; ox = px; oz = pz; }
    }
    const rx = Math.round(ox), rz = Math.round(oz), gx = (this._raw(rx + 2, rz) - this._raw(rx - 2, rz)) / 4, gz = (this._raw(rx, rz + 2) - this._raw(rx, rz - 2)) / 4;
    const plane = this._raw(rx, rz) + (this.hash(a, b, 74) - 0.4) * 1.1 + (x - rx) * (gx * 0.8 + (this.hash(a, b, 75) - 0.5) * 0.5) + (z - rz) * (gz * 0.8 + (this.hash(a, b, 76) - 0.5) * 0.5);
    return clamp(plane - this._raw(vx, vz), -1.8, 1.8) * k;
  }
  // two triangles of a tile; in the rock the diagonal follows the ridge
  quad(idx, k, x, z, a, W) {
    const b = a + 1, c = a + W, d = c + 1, H = this.H;
    if (this.reliefAt(x, z) > 0 && Math.abs(H[a] - H[d]) < Math.abs(H[b] - H[c])) { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b; }
    else { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    return k;
  }
  _relief() {
    const { N, H } = this, W = N + 1, lift = this.lifted;
    this.raw = H.slice(); this.snowLine = Math.max(this.K.snowAt, H.reduce((a, b) => Math.max(a, b), 0) * 0.7);   // (only the real tops)
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { const i = z * W + x; const d = this.lift(x, z); H[i] += d; lift[i] += d; }
  }

  // the bend that keeps patches off any lattice
  _bend(x, z, k) { return (this.noise(x / 17, z / 17, k) - 0.5) * 9; }
  // How high the patch noise must be for bare earth, per cell of S tiles: no view (about 48 x 32 tiles) shows more earth
  // than the climate allows, trails, laid ways and steep banks counted in.
  *_budget() {
    const { N, H, K } = this, S = 6, C = Math.ceil(N / S) + 1, W = N + 1, V = new Float32Array(C * C), worn = new Uint8Array(C * C), T = this.map.tiles;
    this.sill = new Float32Array(C * C); this.sillC = C;
    for (let z = 0; z < C; z++) for (let x = 0; x < C; x++) {
      const vx = Math.min(N - 1, x * S), vz = Math.min(N - 1, z * S), i = vz * W + vx, t = T[vz * N + vx];
      V[z * C + x] = this._at(this.water, vx, vz) < 3 || t === 5 ? 0 : this.patch(vx + this._bend(vx, vz, 51), vz + this._bend(vx, vz, 52), 12, 50);
      const rise = Math.abs(H[i + 1] - H[i]) + Math.abs(H[i + W] - H[i]);
      if ((this.wear && this.wear[i] > 0.62) || t === 1 || t === 2 || (rise > 0.75 && t !== 5)) { worn[z * C + x] = 1; V[z * C + x] = 0; }
    }
    yield;
    const list = [];
    for (let z = 0; z < C; z++) {
      if (z % 12 === 11) yield;
      for (let x = 0; x < C; x++) {
        list.length = 0; let used = 0;
        for (let j = Math.max(0, z - 3); j <= Math.min(C - 1, z + 3); j++) for (let q = Math.max(0, x - 4); q <= Math.min(C - 1, x + 4); q++) { list.push(V[j * C + q]); used += worn[j * C + q]; }
        const room = Math.max(0, Math.floor(list.length * (K.earthMost ?? 0.1) - used));
        list.sort((a, b) => b - a);
        this.sill[z * C + x] = Math.max(1 - K.bare * 1.12, room ? list[room] + 0.02 : list[0] + 0.12);
      }
    }
  }
  _sill(x, z) {
    const C = this.sillC, a = clamp(x / 6, 0, C - 1.001), b = clamp(z / 6, 0, C - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, F = this.sill, k = j * C + i;
    return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + C] * (1 - u) + F[k + C + 1] * u) * v;
  }

  // ---- worn trails: one net that joins the towns, every piece of way the map laid, and the mines the towns work. Each
  // new trail takes the cheapest way over the land to what is already trodden, so nothing stands alone.
  // which laid tiles are ways (1); by the water, with more bare ground and water all round, they are a beach (0); a crumb
  // or a stub that never leaves the shore is neither (2)
  _laid() {
    const { M, E, N } = this, t = this.tiles, way = (this.way = new Uint8Array(M * M)), at = (x, z) => t[clamp(z, 0, M - 1) * M + clamp(x, 0, M - 1)];
    let laid = 0;
    for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
      const k = z * M + x, v = t[k]; if (v !== 1 && v !== 2) continue;
      let wet = 0, dry = 0;
      if (v === 2 && this._at(this.water, x - E, z - E) < 4.5) for (const [a, b] of ROUND) { const q = at(x + a, z + b); if (q === 2) dry++; else if (q === 3 || q === 4) wet++; }
      if (dry >= 3 && dry + wet >= 5) continue;
      way[k] = 1;
    }
    const seen = new Uint8Array(M * M);
    for (let s = 0; s < M * M; s++) {
      if (way[s] !== 1 || seen[s]) continue;
      const run = [s]; seen[s] = 1; let inland = 0;
      for (let i = 0; i < run.length; i++) {
        const k = run[i], x = k % M, z = (k - x) / M; inland = Math.max(inland, this._at(this.water, x - E, z - E));
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Z = z + b, q = Z * M + X; if (X >= 0 && Z >= 0 && X < M && Z < M && way[q] && !seen[q]) { seen[q] = 1; run.push(q); } }
      }
      if (inland < 6 || run.length < 6) { for (const k of run) way[k] = 2; continue; }
      for (const k of run) { const x = k % M, z = (k - x) / M; if (x >= E && z >= E && x < N + E && z < N + E) laid++; }
    }
    this.ways = !!this.map.marks && laid > N * N * 0.004;   // (a land that came with its own ways needs no more between the towns)
  }
  *_trails() {
    this._laid();
    const { N, M, E, way, ways } = this, C = 2, G = Math.ceil(N / C), n = G * G, W = N + 1, wear = (this.wear = new Float32Array(W * W));
    if (this.starts.length === 0) { this.ways = false; return; }
    const cost = new Float32Array(n), laid = new Uint8Array(n), T = this.map.tiles, H = this.H;
    for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
      const tx = Math.min(N - 1, x * C + 1), tz = Math.min(N - 1, z * C + 1), t = T[tz * N + tx], i = tz * W + tx, k = z * G + x;
      const steep = Math.abs(H[i + 1] - H[i]) + Math.abs(H[i + W] - H[i]);
      cost[k] = t === 5 || t === 4 ? Infinity : (t === 6 ? 5 : t === 3 ? 3 : 1) + steep * 5 + this.noise(tx / 9, tz / 9, 31) * 2.6;
      const j = (tz + E) * M + tx + E;
      if ((way[j] === 1) + (way[j - 1] === 1) + (way[j - M] === 1) + (way[j - M - 1] === 1) > 1) { laid[k] = ways ? 1 : 0; if (cost[k] < Infinity) cost[k] *= 0.3; }
    }
    yield;
    const cell = (p) => clamp((p[1] / C) | 0, 0, G - 1) * G + clamp((p[0] / C) | 0, 0, G - 1), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // the distance of every cell to the net, kept up as the net grows
    const dist = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), spot = new Map(), heap = [], key = [];
    const push = (k, d) => { let i = heap.length; heap.push(k); key.push(d); while (i) { const p = (i - 1) >> 1; if (key[p] <= d) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = d; };
    const pop = () => {
      const top = heap[0], k = heap.pop(), d = key.pop(), m = heap.length;
      if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && key[c + 1] < key[c]) c++; if (key[c] >= d) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = k; key[i] = d; }
      return top;
    };
    const relax = (dist, from, stop) => {
      while (heap.length) {
        const d0 = key[0], k = pop(); if (d0 > dist[k]) continue;
        if (stop && stop(k)) return k;
        const x = k % G, z = (k / G) | 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const X = x + i, Z = z + j; if ((!i && !j) || X < 0 || Z < 0 || X >= G || Z >= G) continue;
          const q = Z * G + X, d = d0 + cost[q] * (i && j ? 1.414 : 1);
          if (d < dist[q]) { dist[q] = d; from[q] = k; push(q, d); }
        }
      }
      return -1;
    };
    const root = (k, p) => { dist[k] = 0; from[k] = -1; if (!spot.has(k)) spot.set(k, p); push(k, 0); };
    const spread = () => relax(dist, from);
    const lines = [], mid = (k) => [(k % G) * C + 1, ((k / G) | 0) * C + 1];
    const even = (line) => { for (let r = 0; r < 5; r++) line = line.map((q, i) => (i && i < line.length - 1 ? [(line[i - 1][0] + line[i + 1][0] + 2 * q[0]) / 4, (line[i - 1][1] + line[i + 1][1] + 2 * q[1]) / 4] : q)); return line; };
    const join = (p, wide) => {
      const e = cell(p); if (dist[e] === Infinity) { root(e, p); spread(); return; }
      if (dist[e] === 0) return;
      const run = [], b = p[2] === undefined ? p : null;   // (p[2]: just some cell of a way, not a place)
      let k = e; for (; from[k] >= 0; k = from[k]) run.push(k);
      const line = even([b || mid(e), ...run.slice(1).map(mid), spot.get(k)]);
      run.forEach((c, i) => root(c, line[i])); spread();
      lines.push({ line, wide, loose: !b });
    };
    root(cell(this.starts[0]), this.starts[0]); spread();
    for (const rest = this.starts.slice(1); rest.length;) {
      let b = 0; rest.forEach((p, i) => { if (dist[cell(p)] < dist[cell(rest[b])]) b = i; });
      join(rest.splice(b, 1)[0], 1.05);
      yield;
    }
    // what is left of the laid ways, the far ends first
    if (ways) {
      const left = []; for (let k = 0; k < n; k++) if (laid[k]) left.push(k);
      const near = (k) => { const x = k % G, z = (k / G) | 0; for (let j = Math.max(0, z - 3); j <= Math.min(G - 1, z + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(G - 1, x + 3); i++) if (dist[j * G + i] === 0) return true; return false; };
      for (let r = 0; r < 200 && left.length; r++) {
        let far = -1, m = 0;
        for (const k of left) if (!near(k)) { left[m++] = k; if (far < 0 || dist[k] > dist[far]) far = k; }
        left.length = m; if (far < 0) break;
        join([...mid(far), 1], 0.95);
        if (r % 4 === 3) yield;
      }
    }
    const worked = new Set();
    for (const s of this.starts) {
      const by = this.mines.filter((m) => gap(m, s) < 46).sort((a, b) => gap(a, s) - gap(b, s)).slice(0, ways ? 2 : 3);
      for (const m of by) { if (!worked.has(m)) join(m, 0.8); worked.add(m); }
      yield;
    }
    // a trail whose end lies open runs on, ahead, to the next one (or the water it stops short of) if the way there is
    // short enough, or thins out
    const places = [...this.mines.map((p) => [p, 4]), ...(this.map.marks || []).map((m) => [[m.x, m.z], m.r + 5])];
    const D = new Float64Array(n), F = new Int32Array(n);
    for (const l of lines.slice()) {
      if (!l.loose) continue;
      const p = l.line[0]; if (p[0] < 4 || p[1] < 4 || p[0] > N - 4 || p[1] > N - 4) { l.loose = false; continue; }
      const wd = (q) => this._at(this.water, Math.round(q[0]), Math.round(q[1]));
      if (wd(p) < 1.5 || places.some(([q, r]) => gap(p, q) < r)) { l.loose = false; continue; }
      const b = l.line[Math.min(3, l.line.length - 1)], ahead = (q) => (q[0] - p[0]) * (p[0] - b[0]) + (q[1] - p[1]) * (p[1] - b[1]) > 0.25 * gap(p, q) * gap(p, b);
      const own = new Set(l.line.map(cell)), e = cell(p);
      D.fill(Infinity); D[e] = 0; F[e] = -1; heap.length = key.length = 0; push(e, 0);
      let k = relax(D, F, (c) => D[c] > 75 || (D[c] < 40 && wd(mid(c)) < 1 && ahead(mid(c))) || (dist[c] === 0 && !own.has(c) && (ahead(mid(c)) || this.starts.some((s) => gap(s, mid(c)) < 12))));
      yield;
      if (k < 0 || D[k] > 75) continue;
      const to = spot.get(k) || mid(k), run = [to]; for (const o of lines) if (gap(o.line[0], to) < 5) o.loose = false;   // (two open ends met)
      for (k = F[k]; F[k] >= 0; k = F[k]) run.push(mid(k));
      lines.push({ line: even([...run, p]), wide: l.wide, loose: false }); l.loose = false;
    }
    for (const l of lines) {
      let line = l.line, run = 0;
      for (let r = 0; r < 2; r++) { const o = [line[0]]; for (let i = 0; i < line.length - 1; i++) { const p = line[i], q = line[i + 1]; o.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]); } o.push(line[line.length - 1]); line = o; }
      for (let i = 0; i < line.length; i++) {
        const [x, z] = line[i]; if (i) run += gap(line[i], line[i - 1]);
        const end = l.loose ? smooth(0, 9, run) : 1;
        const r = l.wide * (0.72 + this.turned(x, z, 9, 33) * 0.6) * (0.4 + 0.6 * end), s = (0.66 + 0.5 * this.turned(x, z, 11, 35)) * (0.35 + 0.65 * end);
        for (let vz = Math.max(0, Math.ceil(z - r - 1)); vz <= Math.min(N, z + r + 1); vz++) for (let vx = Math.max(0, Math.ceil(x - r - 1)); vx <= Math.min(N, x + r + 1); vx++) {
          const w = s * (1 - smooth(r * 0.35, r + 1, Math.hypot(vx - x, vz - z))), i = vz * W + vx;
          if (w > wear[i]) wear[i] = w;
        }
      }
    }
    // the same net for the minimap, a byte a tile: 0 the tile's own colour, 1 grass, up to 255 a trail
    if (ways) {
      const net = (this.net = new Uint8Array(N * N));
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        const k = z * N + x, i = z * W + x, t = T[k], worn = Math.max(wear[i], wear[i + 1], wear[i + W], wear[i + W + 1]);
        if (t === 0 || t === 6 || way[(z + E) * M + x + E]) net[k] = 1 + Math.min(254, worn * 300);
      }
    }
    yield;
    // trodden ground in the towns and round every mine
    const blot = (p, r, k) => {
      for (let z = Math.max(0, Math.floor(p[1] - r - 1)); z <= Math.min(N, p[1] + r + 1); z++) for (let x = Math.max(0, Math.floor(p[0] - r - 1)); x <= Math.min(N, p[0] + r + 1); x++) {
        const d = Math.hypot(x - p[0], z - p[1]) / r + (this.turned(x, z, 3.2, 37) - 0.5) * 0.7, w = k * (1 - smooth(0.45, 1.1, d)), i = z * W + x;
        if (w > wear[i]) wear[i] = w;
      }
    };
    for (const s of this.starts) blot(s, 6.5, 0.8);
    for (const m of this.mines) blot(m, worked.has(m) ? 3.3 : 2.7, 0.8);
  }

  // ---- soft shade: how much of the sun the land itself takes away, and how deep a place lies
  light(s) {
    const { N, H } = this, W = N + 1, S = (this.shade = new Uint8Array(W * W)), l = Math.hypot(s.x, s.z) || 1, dx = s.x / l, dz = s.z / l, up = s.y / l;
    let top = 0; for (let i = 0; i < H.length; i++) if (H[i] > top) top = H[i];
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
      const h = H[z * W + x]; let block = 0;
      for (let d = 1.5; d < 26; d += d < 6 ? 1.5 : 2.5) {
        if (h + d * up > top + 0.2) break;
        const px = x + dx * d, pz = z + dz * d; if (px < 0 || pz < 0 || px >= N || pz >= N) break;
        const xi = px | 0, zi = pz | 0, i = zi * W + xi, fx = px - xi, fz = pz - zi;
        const g = (H[i] * (1 - fx) + H[i + 1] * fx) * (1 - fz) + (H[i + W] * (1 - fx) + H[i + W + 1] * fx) * fz;
        const over = (g - h - d * up) / (0.25 + d * 0.09); if (over > block) block = over;
      }
      S[z * W + x] = clamp(block, 0, 1) * 255;
    }
  }

  // a little darker where the ground lies below what is around it (1: open)
  hollow(x, z) {
    const { N, H } = this, W = N + 1, h = H[z * W + x]; let s = 0;
    for (const [dx, dz] of RING) s += Math.max(-0.6, Math.min(1.6, H[clamp(z + dz, 0, N) * W + clamp(x + dx, 0, N)] - h));
    return clamp(1.02 - Math.max(0, s / RING.length) * 0.42, 0.62, 1);
  }

  _way(x, z, k) {
    const E = this.E, M = this.M, X = x + E, Z = z + E;
    return X >= 0 && Z >= 0 && X < M && Z < M ? this.way[Z * M + X] : k === 1 ? 1 : 0;
  }
  // The layers of one vertex into out[0..8]: bare, sand, scree, rock, snow, gold, lush, wood, shade (each 0..1).
  // 0.5 is a layer's edge: the shader breaks it up with the brushwork.
  weigh(x, z, h, ny, out) {
    const K = this.K, N = this.N, inside = x >= 0 && z >= 0 && x <= N && z <= N, near = this._in(x, z), t = near ? 0 : this.map.outer ? this.tile(x, z) : 0;
    const wd = near ? this._at(this.water, x, z) : h < 0.1 ? 0 : 9, deep = near ? this._at(this.solid, x, z) : t === 5 ? 3 : 0;
    const crag = near ? this._at(this.crag, x, z) : t === 5 ? 0 : 6, tree = near ? this._at(this.trees, x, z) : t === 6 ? 0 : 4;
    const bx = x + this._bend(x, z, 51), bz = z + this._bend(x, z, 52);   // (a bent grid for the patches)
    const fine = this.turned(x, z, 2.6, 41), soft = this.turned(x, z, 7, 42), slope = 1 - ny;
    const i = inside ? z * (N + 1) + x : -1;
    // the four tiles round the vertex: laid roads and banks
    let road = 0, bank = 0;
    for (let j = -1; j <= 0; j++) for (let q = -1; q <= 0; q++) { const k = this.tile(x + q, z + j); if (k !== 1 && k !== 2) continue; const w = this._way(x + q, z + j, k); if (w === 1) road++; else if (w === 0 && wd < 5) bank++; }
    if (inside && this.ways) road = 0;   // (the net of trails has drawn them)
    let story = 1;   // (0 on the ground of a landmark: turf, not rock)
    if (crag < 1) for (const m of this.map.marks || []) { const r = Math.hypot(x - m.x, z - m.z) - m.r; if (r < 3) story = Math.min(story, smooth(1, 3, r)); }
    const shore = 1 - smooth(0.2, 2.6, wd);
    // open land: earth where it is worn, gold on the dry rises, lush by the water
    let bare = 0.5 + (this.patch(bx, bz, 12, 50) - this._sill(x, z)) * 3.4;
    bare = clamp(bare, 0, 1) * smooth(1.5, 5, wd + soft * 2) * (0.42 + soft * 0.2);   // (thin: the grass shows through)
    if (this.wear && i >= 0) bare = Math.max(bare, this.wear[i] * (0.72 + fine * 0.5));
    bare = Math.max(bare, road / 4 * (0.85 + fine * 0.3), smooth(0.11, 0.24, slope) * (0.42 + soft * 0.5));
    let sand = Math.max(bank / 4 * (1 - smooth(2, 5, (i >= 0 && this.pond[i] ? wd * 1.8 : wd) + soft * 1.6)), (1 - smooth(-0.1, 0.55, h)) * shore * (0.62 + soft * 0.5));
    if (i >= 0 && this.pond[i]) sand *= smooth(0.42, 0.68, this.turned(x, z, 5.5, 46));   // (turf down to the water, a sandy spot here and there)
    if (h < 0) sand = Math.max(sand, 0.75);
    // the mountain: rock where it is steep or blocked, broken stone spilling from its foot, turf in between
    const steep = smooth(0.17, 0.36, slope + (fine - 0.5) * 0.08);
    let rock = Math.max(steep * (wd < 2.5 ? 0.45 : 1), crag === 0 ? clamp(0.42 + deep * 0.3, 0, 1) * story : 0);
    const foot = crag > 0 && crag < 2.8 ? (1 - crag / 2.8) * (0.02 + this.turned(x, z, 4.5, 45) * 1.05) : 0;
    let scree = Math.max(foot, rock > 0.25 && rock < 0.75 ? 0.2 + soft * 0.4 : 0, wd < 1.6 ? (this.turned(x, z, 4, 44) - 0.5) * 2.2 * (1 - smooth(0.8, 1.6, wd)) * smooth(0.3, 0.6, sand) : 0);   // (pebbles lie on the sand of a bank, not in its grass)
    if (h < -0.5) scree *= 0.5;
    let gold = 0.5 + (this.patch(bx, bz, 22, 60) + clamp((h - 1.6) * 0.05, -0.1, 0.12) - (1 - K.meadow * 1.1)) * 2.8;
    const lush = clamp((1 - smooth(1, 6.5, wd + soft * 2)) * 0.95 + (this.patch(bx, bz, 26, 70) - 0.72) * 1.6, 0, 1);
    gold = clamp(gold, 0, 1) * (1 - lush * 0.8);
    const wood = 0.9 * (1 - smooth(-0.8, 2.8, tree * (0.7 + soft * 0.8)));   // (the forest floor thins out over a few tiles)
    let snow = 0;
    if (K.white) snow = rock * smooth(0.62, 0.86, ny + (soft - 0.5) * 0.12) * 0.9;
    else if (K.snowAt !== undefined) snow = smooth(this.snowLine - 0.8, this.snowLine + 2.2, h + (soft - 0.5) * 1.6) * smooth(0.42, 0.8, ny);
    out[0] = Math.max(bare, clamp(sand, 0, 1), Math.min(rock, 1) * 0.85);
    out[1] = clamp(sand, 0, 1); out[2] = clamp(scree, 0, 1); out[3] = clamp(rock, 0, 1); out[4] = clamp(snow, 0, 1);
    out[5] = gold; out[6] = lush; out[7] = wood;
    out[8] = i >= 0 ? this.shade[i] / 255 : 0;
    return out;
  }
}
// everything above that shapes the result: what was kept for the next visit is only good for the code that made it (world-ahead.js)
export const recipe = () => [clamp, smooth, JSON.stringify([RING, ROUND, RIM, TURN]), groundInput, mixed, GroundMap].join('');
