// Aevum - what the water needs to know about the land, worked out once per map on the CPU (view only): how far every
// spot is from the shore, how deep it is, how wide the water around it is, and for rivers which way they run and how
// fast. Covers the map and PAD tiles past its edge, so the picture runs on over the edge without a line.
export const PAD = 32;
const BIG = 1e6;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// the ground's height anywhere, exactly as it is drawn: the map's own triangles, and past the edge the world beyond
// (map.outer, eased in over 6 tiles like Renderer._buildOuter) or the edge itself running on
function ground(N, H, O) {
  const W = N + 1;
  const own = (x, z) => {
    const xi = Math.min(N - 1, x | 0), zi = Math.min(N - 1, z | 0), fx = x - xi, fz = z - zi, i = zi * W + xi;
    const b = H[i + 1], c = H[i + W];
    return fx + fz <= 1 ? H[i] + (b - H[i]) * fx + (c - H[i]) * fz : H[i + W + 1] + (c - H[i + W + 1]) * (1 - fx) + (b - H[i + W + 1]) * (1 - fz);
  };
  return (x, z) => {
    const ex = clamp(x, 0, N), ez = clamp(z, 0, N), out = Math.max(Math.abs(x - ex), Math.abs(z - ez));
    if (out === 0 || !O) return own(ex, ez);
    const MV = O.M + 1, X = clamp(x + O.B, 0, O.M - 0.001), Z = clamp(z + O.B, 0, O.M - 0.001), xi = X | 0, zi = Z | 0, fx = X - xi, fz = Z - zi, i = zi * MV + xi, h = O.hv;
    const far = (h[i] + (h[i + 1] - h[i]) * fx) * (1 - fz) + (h[i + MV] + (h[i + MV + 1] - h[i + MV]) * fx) * fz;
    return out >= 6 ? far : own(ex, ez) + (far - own(ex, ez)) * smooth(0, 6, out);
  };
}

// signed distance to the waterline in tiles (water positive), by fast sweeping from the spots next to it
function* shoreDistance(h, W, cell) {
  const D = new Float32Array(W * W).fill(BIG);
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    const i = z * W + x, a = h[i], w = a < 0;
    if (w === (h[i - 1] < 0) && w === (h[i + 1] < 0) && w === (h[i - W] < 0) && w === (h[i + W] < 0)) continue;
    const g = Math.hypot(h[i + 1] - h[i - 1], h[i + W] - h[i - W]) / 2;
    D[i] = Math.min(1, Math.abs(a) / Math.max(g, 1e-4)) * cell;
  }
  for (let pass = 0; pass < 2; pass++) for (let dir = 0; dir < 4; dir++) {
    yield;
    const sx = dir & 1 ? -1 : 1, sz = dir & 2 ? -1 : 1;
    for (let k = 1; k < W - 1; k++) for (let q = 1; q < W - 1; q++) {
      const x = sx > 0 ? q : W - 1 - q, z = sz > 0 ? k : W - 1 - k, i = z * W + x;
      const a = Math.min(D[i - 1], D[i + 1]), b = Math.min(D[i - W], D[i + W]), lo = Math.min(a, b);
      if (lo >= BIG || lo + 0.5 * cell > D[i]) continue;
      const d = Math.abs(a - b) >= cell ? lo + cell : (a + b + Math.sqrt(2 * cell * cell - (a - b) * (a - b))) / 2;
      if (d < D[i]) D[i] = d;
    }
  }
  for (let k = 0; k < W; k++) {   // (the rim takes its neighbour's value)
    D[k] = D[k + W]; D[(W - 1) * W + k] = D[(W - 2) * W + k];
    D[k * W] = D[k * W + 1]; D[k * W + W - 1] = D[k * W + W - 2];
  }
  for (let i = 0; i < W * W; i++) D[i] = Math.min(D[i], 40) * (h[i] < 0 ? 1 : -1);
  return D;
}

// the largest value within `r` cells (square), kept to the water
function spread(src, wet, W, r) {
  let a = Float32Array.from(src), b = new Float32Array(W * W);
  for (let pass = 0; pass < r; pass++) {
    b.set(a);
    for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
      const i = z * W + x; if (!wet[i]) continue;
      b[i] = Math.max(a[i], a[i - 1], a[i + 1], a[i - W], a[i + W]);
    }
    [a, b] = [b, a];
  }
  return a;
}
function blur(src, wet, W, passes) {
  let a = src, b = new Float32Array(W * W);
  for (let pass = 0; pass < passes; pass++) {
    b.set(a);
    for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
      const i = z * W + x; if (!wet[i]) continue;
      let s = a[i] * 2, n = 2;
      for (const j of [i - 1, i + 1, i - W, i + W]) if (wet[j]) { s += a[j]; n++; }
      b[i] = s / n;
    }
    [a, b] = [b, a];
  }
  return a;
}

// the time water needs from every spot to its outlet, over channels of the given speed (fast marching: a heap of
// spots by time). order = the spots as they were reached, from[] = the one downstream of each
function marchUp(seeds, wet, speed, W) {
  const T = new Float32Array(W * W).fill(BIG), from = new Int32Array(W * W).fill(-1), done = new Uint8Array(W * W), order = [];
  const heap = [], key = [];
  const push = (i, t) => {
    let k = heap.length; heap.push(i); key.push(t);
    while (k > 0) { const p = (k - 1) >> 1; if (key[p] <= t) break; heap[k] = heap[p]; key[k] = key[p]; k = p; }
    heap[k] = i; key[k] = t;
  };
  const pop = () => {
    const top = heap[0], i = heap.pop(), t = key.pop(), n = heap.length;
    if (!n) return top;
    let k = 0;
    for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && key[c + 1] < key[c]) c++; if (key[c] >= t) break; heap[k] = heap[c]; key[k] = key[c]; k = c; }
    heap[k] = i; key[k] = t;
    return top;
  };
  for (const i of seeds) { T[i] = 0; push(i, 0); }
  while (heap.length) {
    const i = pop(); if (done[i]) continue;
    done[i] = 1; order.push(i);
    for (const j of [i - 1, i + 1, i - W, i + W]) {
      if (!wet[j] || done[j]) continue;
      const x1 = Math.min(done[j - 1] ? T[j - 1] : BIG, done[j + 1] ? T[j + 1] : BIG), z1 = Math.min(done[j - W] ? T[j - W] : BIG, done[j + W] ? T[j + W] : BIG);
      const s = 1 / speed[j], lo = Math.min(x1, z1), d = Math.abs(x1 - z1);
      const t = d >= s ? lo + s : (x1 + z1 + Math.sqrt(2 * s * s - d * d)) / 2;
      if (t < T[j]) { T[j] = t; from[j] = i; push(j, t); }
    }
  }
  return { T, from, order };
}

// rivers: a long narrow water runs to its outlet - the sea or a broad lake it opens into, otherwise the end of it at
// the world's rim that lies lowest. Everything else is still water.
// -> per tile corner: flow (tiles a second), run (the travel time to the outlet) and lat (tiles left or right of
//    the middle of the stream), so a pattern drawn over (lat, run) stretches where the river hurries;
//    sea = open water with surf, and the mouths and coves within 14 tiles of it
const BASIN = 7.5;
function* rivers(h, D, W, falls, bed) {
  const n = W * W, wet = bed, out = { flow: new Float32Array(n * 2), run: new Float32Array(n), lat: new Float32Array(n), wide: null, sea: new Uint8Array(n) };
  const water = D.map((d) => Math.max(0, d));
  const half = blur(spread(water, wet, W, 4), wet, W, 3);
  out.wide = blur(spread(water, wet, W, 9), wet, W, 5);
  yield;
  // each piece of water picks its outlet
  const seen = new Uint8Array(n), seeds = [];
  for (let s = 0; s < n; s++) {
    if (!wet[s] || seen[s]) continue;
    const cells = [s]; seen[s] = 1;
    for (let k = 0; k < cells.length; k++) for (const j of [cells[k] - 1, cells[k] + 1, cells[k] - W, cells[k] + W]) if (wet[j] && !seen[j]) { seen[j] = 1; cells.push(j); }
    const basin = cells.filter((i) => half[i] > BASIN);
    if (basin.length > 60) { for (const i of basin) seeds.push(i); continue; }
    const rim = new Set(cells.filter((i) => { const x = i % W, z = (i / W) | 0; return x === 1 || z === 1 || x === W - 2 || z === W - 2; }));
    let best = null, low = BIG;
    while (rim.size) {
      const q = [rim.values().next().value]; rim.delete(q[0]);
      for (let k = 0; k < q.length; k++) for (const j of [q[k] - 1, q[k] + 1, q[k] - W, q[k] + W]) if (rim.delete(j)) q.push(j);
      const x = q[0] % W, z = (q[0] / W) | 0; let sum = 0, cnt = 0;
      for (let dz = -16; dz <= 16; dz += 2) for (let dx = -16; dx <= 16; dx += 2) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < W && Z < W) { sum += Math.max(0, h[Z * W + X]); cnt++; } }
      let score = sum / cnt - q.length * 0.05;
      for (const f of falls) score -= Math.hypot(f.x + PAD - x, f.z + PAD - z) * 0.1;   // (away from its waterfall)
      if (score < low) { low = score; best = q; }
    }
    if (best) for (const i of best) seeds.push(i);
  }
  yield;
  if (!seeds.length) return out;
  const speed = new Float32Array(n);
  for (let i = 0; i < n; i++) if (wet[i]) speed[i] = clamp(Math.pow(2.6 / Math.max(half[i], 0.8), 0.6), 0.35, 1.5) * (1 + 0.9 * (1 - smooth(0.2, 0.6, -h[i])) * smooth(0.4, 1.2, D[i])) * (0.72 + 0.28 * smooth(0, 1.6, D[i]));
  const { T, from, order } = marchUp(seeds, wet, speed, W);
  yield;
  // how long the stream through every spot is, from its spring to its outlet: short ones (bays, ponds) stay still
  const down = new Float32Array(n), up = new Float32Array(n);
  for (const i of order) if (from[i] >= 0) down[i] = down[from[i]] + 0.9;
  for (const i of order) { let o = i; if (down[i] < 14) { while (from[o] >= 0) o = from[o]; out.sea[i] = half[o] > BASIN ? 1 : 0; } }
  for (let i = 0; i < n; i++) if (out.wide[i] > 5.5) out.sea[i] = 1;
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k], p = from[i]; if (p >= 0) up[p] = Math.max(up[p], up[i] + 0.9); }
  const whole = blur(spread(down.map((d, i) => d + up[i]), wet, W, 4), wet, W, 3);
  let dx = new Float32Array(n), dz = new Float32Array(n);
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    const i = z * W + x; if (!wet[i] || T[i] >= BIG) continue;
    const t = (j) => (wet[j] && T[j] < BIG ? T[j] : T[i]);
    const gx = t(i - 1) - t(i + 1), gz = t(i - W) - t(i + W), l = Math.hypot(gx, gz) || 1;
    dx[i] = gx / l; dz[i] = gz / l;
  }
  dx = blur(dx, wet, W, 4); dz = blur(dz, wet, W, 4);
  yield;
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    const i = z * W + x; if (!wet[i] || T[i] >= BIG) continue;
    const l = Math.hypot(dx[i], dz[i]) || 1, ux = dx[i] / l, uz = dz[i] / l;
    const k = smooth(3.2, 6, whole[i] / (2 * Math.max(half[i], 1))) * (1 - smooth(BASIN - 2.5, BASIN, half[i])) * speed[i];
    out.flow[i * 2] = ux * k; out.flow[i * 2 + 1] = uz * k; out.run[i] = T[i];
    // which side of the middle: the way to the shore against the way of the stream
    const sx = D[i + 1] - D[i - 1], sz = D[i + W] - D[i - W], side = clamp((ux * sz - uz * sx) * 0.75, -1, 1);
    out.lat[i] = side * Math.max(0, half[i] - Math.max(0, D[i]));
  }
  out.lat = blur(out.lat, wet, W, 2);
  // the banks take the values of the water next to them, so nothing jumps at the waterline
  const have = Uint8Array.from(wet);
  for (let pass = 0; pass < 3; pass++) {
    const add = [];
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
      const i = z * W + x; if (have[i]) continue;
      let m = 0, a = 0, b = 0, c = 0, d = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, z > 0 ? i - W : -1, z < W - 1 ? i + W : -1]) if (j >= 0 && have[j]) { m++; a += out.run[j]; b += out.lat[j]; c += out.flow[j * 2]; d += out.flow[j * 2 + 1]; }
      if (m) add.push(i, a / m, b / m, c / m, d / m);
    }
    for (let k = 0; k < add.length; k += 5) { const i = add[k]; have[i] = 1; out.run[i] = add[k + 1]; out.lat[i] = add[k + 2]; out.flow[i * 2] = add[k + 3]; out.flow[i * 2 + 1] = add[k + 4]; }
  }
  return out;
}

// how deep the water is to look: where one can wade (tile 3) at most 0.4, deep water (tile 4) at least 0.8 whatever the
// ground does, with a soft rounded border between them: the shader paints the two apart, so fords show
function* wading(h, SW, S, tileAt) {
  const W = (SW - 1) / S + 2, a = new Float32Array(W * W), b = new Float32Array(W * W), out = new Float32Array(SW * SW);   // (tile centres, one tile round)
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) a[z * W + x] = tileAt(x - 1 - PAD, z - 1 - PAD) === 4 ? 1 : 0;
  yield;
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { const i = z * W + x; b[i] = (a[i] * 4 + a[x ? i - 1 : i] + a[x < W - 1 ? i + 1 : i] + a[z ? i - W : i] + a[z < W - 1 ? i + W : i]) / 8; }
  yield;
  for (let z = 0; z < SW; z++) for (let x = 0; x < SW; x++) {
    const i = z * SW + x; if (h[i] > 0.4) continue;   // (dry land)
    const X = x / S + 0.5, Z = z / S + 0.5, xi = X | 0, zi = Z | 0, u = X - xi, w = Z - zi, j = zi * W + xi, y = Math.max(0, -h[i]);
    const k = smooth(0.2, 0.7, (b[j] * (1 - u) + b[j + 1] * u) * (1 - w) + (b[j + W] * (1 - u) + b[j + W + 1] * u) * w);
    out[i] = Math.min(y, 0.4) * (1 - k) + Math.max(y, 0.8) * k;
  }
  return out;
}

/** shore: per half tile (whole tiles on the largest maps) distance, depth, width; stream: per tile flow, run, lat */
export function* waterField(map, H) {
  const N = map.size, S = N <= 256 ? 2 : 1, SW = (N + 2 * PAD) * S + 1, W = N + 2 * PAD + 1, at = ground(N, H, map.outer);
  const h = new Float32Array(SW * SW);
  for (let z = 0; z < SW; z++) { if (z % 64 === 0) yield; for (let x = 0; x < SW; x++) h[z * SW + x] = at(x / S - PAD, z / S - PAD); }
  const D = yield* shoreDistance(h, SW, 1 / S);
  yield;
  const h1 = new Float32Array(W * W), D1 = new Float32Array(W * W);
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { const i = z * S * SW + x * S; h1[z * W + x] = h[i]; D1[z * W + x] = D[i]; }
  // (a ford may lie so shallow that it falls dry in places: the stream still runs through it)
  const bed = new Uint8Array(W * W), T = map.tiles, O = map.outer;
  const tileAt = (x, z) => (x >= 0 && z >= 0 && x < N && z < N ? T[z * N + x] : O ? O.t[(z + O.B) * O.M + x + O.B] : 0);
  const isWater = (x, z) => { const t = tileAt(x, z); return t === 3 || t === 4; };
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    const X = x - PAD, Z = z - PAD;
    if (h1[z * W + x] < 0 || (h1[z * W + x] < 0.6 && (isWater(X, Z) || isWater(X - 1, Z) || isWater(X, Z - 1) || isWater(X - 1, Z - 1)))) bed[z * W + x] = 1;
  }
  const r = yield* rivers(h1, D1, W, (map.marks || []).filter((m) => m.kind === 'falls'), bed);
  yield;
  const deep = yield* wading(h, SW, S, (x, z) => (O ? tileAt(x, z) : T[clamp(z, 0, N - 1) * N + clamp(x, 0, N - 1)]));
  return { N, S, SW, W, h, D, deep, ...r };
}
// everything above that shapes the result: what was kept for the next visit is only good for the code that made it (world-ahead.js)
export const recipe = () => [PAD, BIG, clamp, smooth, ground, shoreDistance, spread, blur, marchUp, BASIN, rivers, wading, waterField].join('');
