// Aevum - the drawn land as arrays (view only): the map's own ground and the world a map script built past its edge.
// No three.js here: a worker makes them for the menu village (world-ahead.js), the page for a match (renderer.js).
import { Layers } from './ground-layers.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// Renderer._outerHeight: the ground's height anywhere, G = the map's GroundMap, O = map.outer
export function outerHeight(N, H, G, O) {
  const W = N + 1;
  const own = (x, z) => {
    const ex = clamp(x, 0, N), ez = clamp(z, 0, N), gx = Math.min(N - 1, ex | 0), gz = Math.min(N - 1, ez | 0), u = ex - gx, w = ez - gz, j = gz * W + gx;
    return (H[j] + (H[j + 1] - H[j]) * u) * (1 - w) + (H[j + W] + (H[j + W + 1] - H[j + W]) * u) * w;
  };
  if (!O) return own;
  const B = O.B, M = O.M, V = M + 1, hv = O.hv;
  return (x, z) => {
    const dd = Math.max(Math.abs(x - clamp(x, 0, N)), Math.abs(z - clamp(z, 0, N)));
    if (dd === 0) return own(x, z);
    const X = clamp(x + B, 0, M - 0.001), Z = clamp(z + B, 0, M - 0.001), x0 = X | 0, z0 = Z | 0, fx = X - x0, fz = Z - z0, i = z0 * V + x0;
    const ho = (hv[i] + (hv[i + 1] - hv[i]) * fx) * (1 - fz) + (hv[i + V] + (hv[i + V + 1] - hv[i + V]) * fx) * fz + (dd < 30 ? G.lift(Math.round(x), Math.round(z)) : 0);
    if (dd >= 6) return ho;
    const t = dd / 6, hm = own(x, z); return hm + (ho - hm) * t * t * (3 - 2 * t);
  };
}

// a tile corner's normal (into nrm at j) and its layers
function corner(N, H, G, out, lay, x, z, nrm, j) {
  const W = N + 1, i = z * W + x;
  const nx = (x > 0 ? H[i - 1] : out(-1, z)) - (x < N ? H[i + 1] : out(N + 1, z)), nz = (z > 0 ? H[i - W] : out(x, -1)) - (z < N ? H[i + W] : out(x, N + 1)), l = Math.hypot(nx, 2, nz);
  nrm[j] = nx / l; nrm[j + 1] = 2 / l; nrm[j + 2] = nz / l;
  lay.set(i, G.weigh(x, z, H[i], 2 / l, lay.w)); lay.hollow(i, G.hollow(x, z));
}
/** only the layers along the map's edge, 4 tiles deep (the rest stays empty): all that outerData takes from the map's own ground */
export function edgeLayers(N, H, G, out, climate) {
  const lay = new Layers((N + 1) ** 2, climate), nrm = [0, 0, 0];
  for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) { if (x === 5 && z > 4 && z < N - 4) x = N - 4; corner(N, H, G, out, lay, x, z, nrm, 0); }
  return lay.made;
}
/** the map's ground, a vertex per tile corner -> { pos, nrm, idx, lay } */
export function* terrainData(N, H, G, out, climate) {
  const W = N + 1, pos = new Float32Array(W * W * 3), nrm = new Float32Array(W * W * 3), lay = new Layers(W * W, climate);
  for (let z = 0; z < W; z++) {
    if (z % 8 === 0) yield;
    for (let x = 0; x < W; x++) {
      const i = z * W + x, j = i * 3;
      pos[j] = x + G.shift(x, z, 0); pos[j + 1] = H[i]; pos[j + 2] = z + G.shift(x, z, 1);
      corner(N, H, G, out, lay, x, z, nrm, j);
    }
  }
  const idx = new Uint32Array(N * N * 6);
  for (let z = 0, k = 0; z < N; z++) for (let x = 0; x < N; x++) k = G.quad(idx, k, x, z, z * W + x, W);
  return { pos, nrm, idx, lay: lay.made };
}

/** the world past the edge: near it a vertex per tile, then one per 6 tiles. edge: the map's own layers */
export function* outerData(N, G, O, hAt, edge, climate) {
  const B = O.B, W = N + 1;
  const inside = (x, z) => x > 0.5 && z > 0.5 && x < N - 0.5 && z < N - 0.5;
  const dOut = (x, z) => Math.max(x < 0 ? -x : x > N ? x - N : 0, z < 0 ? -z : z > N ? z - N : 0);
  const grid = function* (S, R, keep) {
    const C = Math.round((N + 2 * R) / S) + 1, id = new Int32Array(C * C).fill(-1), ok = new Uint8Array(C * C);   // ok: a cell by its first corner
    let nv = 0, cells = 0;
    for (let j = 0; j < C - 1; j++) for (let i = 0; i < C - 1; i++) if (keep(-R + (i + 0.5) * S, -R + (j + 0.5) * S)) { ok[j * C + i] = 1; cells++; }
    for (let j = 0, k = 0; j < C; j++) for (let i = 0; i < C; i++, k++) if (ok[k] || (i && ok[k - 1]) || (j && ok[k - C]) || (i && j && ok[k - C - 1])) id[k] = nv++;
    yield;
    // (one tile apart, a vertex' neighbours are vertices too: their heights are needed again)
    const V = N + 2 * R + 3, seen = S === 1 ? new Float64Array(V * V).fill(NaN) : null;
    const at = !seen ? hAt : (x, z) => { const q = (z + R + 1) * V + x + R + 1, h = seen[q]; return h === h ? h : (seen[q] = hAt(x, z)); };
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), lay = new Layers(nv, climate);
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      if (!i && j % 5 === 0) yield;
      const v = id[j * C + i]; if (v < 0) continue;
      const x = -R + i * S, z = -R + j * S, y = at(x, z), nx = at(x - 1, z) - at(x + 1, z), nz = at(x, z - 1) - at(x, z + 1), l = Math.hypot(nx, 2, nz);
      pos[v * 3] = x + G.shift(x, z, 0); pos[v * 3 + 1] = y - (inside(x, z) ? 0.6 : 0); pos[v * 3 + 2] = z + G.shift(x, z, 1);
      nrm[v * 3] = nx / l; nrm[v * 3 + 1] = 2 / l; nrm[v * 3 + 2] = nz / l;
      lay.set(v, G.weigh(x, z, y, 2 / l, lay.w)); lay.hollow(v, 1);
      // near the edge the layers run on from the map's own ground and hand over within a wandering 6-14 tiles
      const dd = dOut(x, z);
      if (dd < 16) { let t = 1 - clamp(dd / (6 + vnoise(x * 0.07 + 9, z * 0.07 + 4) * 8), 0, 1); t = t * t * (3 - 2 * t); if (t > 0) lay.blend(v, edge, clamp(z, 0, N) * W + clamp(x, 0, N), t); }
    }
    const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(cells * 6);
    for (let j = 0, k = 0; j < C - 1; j++) for (let i = 0; i < C - 1; i++) if (ok[j * C + i]) { const a = id[j * C + i], b = id[j * C + i + 1], c = id[(j + 1) * C + i], d = id[(j + 1) * C + i + 1]; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    yield;
    return { pos, nrm, idx, lay: lay.made };
  };
  const near = yield* grid(1, B, (x, z) => !(x > 2 && z > 2 && x < N - 2 && z < N - 2) && dOut(x, z) < B - 2);
  return [near, yield* grid(6, B + 260, (x, z) => dOut(x, z) >= B - 8)];
}
// everything above that shapes the result: what was kept for the next visit is only good for the code that made it (world-ahead.js)
export const recipe = () => [clamp, hash2, vnoise, outerHeight, corner, edgeLayers, terrainData, outerData].join('');
