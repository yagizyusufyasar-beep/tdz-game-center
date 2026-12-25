// Aevum - the sculptor's tools behind the landmarks (view only, no three.js): distance-field clay that is meshed and
// reduced to chiselled facets, bevelled stone blocks, tubes, and the brush that paints it all into vertex colours.
// (every random choice comes from the map seed, so a landmark is the same on every load)

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rngOf(seed) {
  let a = seed >>> 0;
  const r = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.in = (lo, hi) => lo + (hi - lo) * r();
  r.pick = (l) => l[(r() * l.length) | 0];
  return r;
}
function h3(x, y, z) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (k) => mix(mix(h3(xi, yi, zi + k), h3(xi + 1, yi, zi + k), u), mix(h3(xi, yi + 1, zi + k), h3(xi + 1, yi + 1, zi + k), u), v);
  return mix(l(0), l(1), w);
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// ------------------------------------------------------------------ frames: [3x3 | t], turns applied y, x, z
export function frame(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(r[0]), Math.sin(r[0]), Math.cos(r[1]), Math.sin(r[1]), Math.cos(r[2]), Math.sin(r[2])];
  const q = Array.isArray(s) ? s : [s, s, s];
  return [
    (cy * cz + sy * sx * sz) * q[0], (sy * sx * cz - cy * sz) * q[1], sy * cx * q[2], p[0],
    cx * sz * q[0], cx * cz * q[1], -sx * q[2], p[1],
    (cy * sx * sz - sy * cz) * q[0], (sy * sz + cy * sx * cz) * q[1], cy * cx * q[2], p[2]];
}
export const mulF = (a, b) => {
  const o = new Array(12);
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 4; j++) o[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0); }
  return o;
};
export const onF = (f, p) => [f[0] * p[0] + f[1] * p[1] + f[2] * p[2] + f[3], f[4] * p[0] + f[5] * p[1] + f[6] * p[2] + f[7], f[8] * p[0] + f[9] * p[1] + f[10] * p[2] + f[11]];

// ------------------------------------------------------------------ distance fields: (x, y, z) => distance, < 0 inside
export const ball = (cx, cy, cz, r) => (x, y, z) => Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r;
export const egg = (cx, cy, cz, a, b, c) => {
  const m = Math.min(a, b, c);
  return (x, y, z) => { const u = (x - cx) / a, v = (y - cy) / b, w = (z - cz) / c, k = Math.sqrt(u * u + v * v + w * w), g = Math.sqrt((u / a) ** 2 + (v / b) ** 2 + (w / c) ** 2); return g > 1e-6 ? k * (k - 1) / g : -m; };
};
export const box = (cx, cy, cz, a, b, c, r = 0) => (x, y, z) => {
  const u = Math.abs(x - cx) - a + r, v = Math.abs(y - cy) - b + r, w = Math.abs(z - cz) - c + r;
  return Math.sqrt(Math.max(u, 0) ** 2 + Math.max(v, 0) ** 2 + Math.max(w, 0) ** 2) + Math.min(Math.max(u, v, w), 0) - r;
};
// a limb from a to b, radius ra to rb
export const limb = (a, b, ra, rb = ra) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = 1 / (dx * dx + dy * dy + dz * dz);
  return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) * q, 0, 1); return Math.sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - ra - (rb - ra) * t; };
};
export const plane = (n, d) => { const [a, b, c] = norm(n); return (x, y, z) => a * x + b * y + c * z - d; };
export const at = (f, p, r = [0, 0, 0]) => {
  const m = frame([0, 0, 0], r), [px, py, pz] = p;
  return (x, y, z) => { x -= px; y -= py; z -= pz; return f(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z); };
};
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const join = (k, ...fs) => (x, y, z) => { let d = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) d = k > 0 ? smin(d, fs[i](x, y, z), k) : Math.min(d, fs[i](x, y, z)); return d; };
export const cut = (f, g, k = 0) => (x, y, z) => { const a = f(x, y, z), b = -g(x, y, z); return k > 0 ? smax(a, b, k) : Math.max(a, b); };
export const both = (f, g, k = 0) => (x, y, z) => { const a = f(x, y, z), b = g(x, y, z); return k > 0 ? smax(a, b, k) : Math.max(a, b); };
export const mirror = (f) => (x, y, z) => f(Math.abs(x), y, z);
export const wear = (f, amp, scale, s = 0) => (x, y, z) => { const d = f(x, y, z); return d > amp * 6 ? d : d + (noise3(x * scale + s, y * scale, z * scale + s) - 0.5) * 2 * amp; };

// a field on a grid (only near its surface) -> faces -> down to `tris` facets. pad: how far the field may be off
export function sculpt(f, lo, hi, cell, tris, pad = 0) {
  const B = 4, n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell / B) * B), [nx, ny, nz] = n, sx = nx + 1, sxy = sx * (ny + 1);
  const val = new Float32Array(sxy * (nz + 1)).fill(NaN), far = cell * B * 0.87 * 1.25 + pad, act = [];
  for (let c = 0; c < nz; c += B) for (let b = 0; b < ny; b += B) for (let a = 0; a < nx; a += B) {
    if (Math.abs(f(lo[0] + (a + B / 2) * cell, lo[1] + (b + B / 2) * cell, lo[2] + (c + B / 2) * cell)) > far) continue;
    act.push(a, b, c);
    for (let k = c; k <= c + B; k++) for (let j = b; j <= b + B; j++) for (let i = a; i <= a + B; i++) {
      const q = k * sxy + j * sx + i; if (val[q] === val[q]) continue;
      const v = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
      val[q] = i === 0 || j === 0 || k === 0 || i === nx || j === ny || k === nz ? Math.max(v, 1e-4) : v;
    }
  }
  const P = [], I = [], vid = new Map(), co = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let t = 0; t < act.length; t += 3) for (let k = act[t + 2]; k < act[t + 2] + B; k++) for (let j = act[t + 1]; j < act[t + 1] + B; j++) for (let i = act[t]; i < act[t] + B; i++) {
    const q = k * sxy + j * sx + i; let m = 0;
    for (let c = 0; c < 8; c++) if (val[q + co[c]] < 0) m |= 1 << c;
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, w = 0;
    for (const [a, b] of E) { if ((m >> a & 1) === (m >> b & 1)) continue; const va = val[q + co[a]], vb = val[q + co[b]], s = va / (va - vb); x += mix(a & 1, b & 1, s); y += mix(a >> 1 & 1, b >> 1 & 1, s); z += mix(a >> 2, b >> 2, s); w++; }
    x = lo[0] + (i + x / w) * cell; y = lo[1] + (j + y / w) * cell; z = lo[2] + (k + z / w) * cell;
    const e = cell * 0.2, d = f(x, y, z), gx = f(x + e, y, z) - d, gy = f(x, y + e, z) - d, gz = f(x, y, z + e) - d, g = Math.hypot(gx, gy, gz) || 1, s = clamp(d, -cell * 0.5, cell * 0.5) / g;
    vid.set(q, P.length / 3); P.push(x - gx * s, y - gy * s, z - gz * s);
  }
  const quad = (a, b, c, d, flip) => { a = vid.get(a); b = vid.get(b); c = vid.get(c); d = vid.get(d); if (a === undefined || b === undefined || c === undefined || d === undefined) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (const q of vid.keys()) {
    const v = val[q] < 0;
    if (val[q + 1] < 0 !== v) quad(q, q - sx, q - sx - sxy, q - sxy, !v);
    if (val[q + sx] < 0 !== v) quad(q, q - sxy, q - sxy - 1, q - 1, !v);
    if (val[q + sxy] < 0 !== v) quad(q, q - 1, q - 1 - sx, q - sx, !v);
  }
  return reduce(P, I, tris);
}

// fewer triangles, same shape: edge collapses by quadric error (after Garland & Heckbert, the threshold passes of
// S. Forstmann's fast variant); flat parts end as large facets, detail keeps its small ones
export function reduce(P, I, target) {
  const nv = P.length / 3; let T = Int32Array.from(I), nt = T.length / 3;
  P = Float64Array.from(P);
  const Q = new Float64Array(nv * 10), start = new Int32Array(nv), count = new Int32Array(nv);
  let N = new Float64Array(nt * 3), err = new Float64Array(nt * 4), dead = new Uint8Array(nt), dirty = new Uint8Array(nt), refs = [];
  const out = [0, 0, 0];
  const qErr = (a, b, x, y, z) => { const q = (k) => Q[a * 10 + k] + Q[b * 10 + k]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const cost = (a, b) => {
    const q = (k) => Q[a * 10 + k] + Q[b * 10 + k], a0 = q(0), a1 = q(1), a2 = q(2), a3 = q(3), a4 = q(4), a5 = q(5), a6 = q(6), a7 = q(7), a8 = q(8);
    const c0 = a4 * a7 - a5 * a5, c1 = a2 * a5 - a1 * a7, c2 = a1 * a5 - a2 * a4, det = a0 * c0 + a1 * c1 + a2 * c2;
    const A = a * 3, B = b * 3, mx = (P[A] + P[B]) / 2, my = (P[A + 1] + P[B + 1]) / 2, mz = (P[A + 2] + P[B + 2]) / 2;
    if (Math.abs(det) > 1e-9) {
      const d1 = a0 * a7 - a2 * a2, d2 = a1 * a2 - a0 * a5, d3 = a0 * a4 - a1 * a1;
      out[0] = -(c0 * a3 + c1 * a6 + c2 * a8) / det; out[1] = -(c1 * a3 + d1 * a6 + d2 * a8) / det; out[2] = -(c2 * a3 + d2 * a6 + d3 * a8) / det;
      const l = (P[A] - P[B]) ** 2 + (P[A + 1] - P[B + 1]) ** 2 + (P[A + 2] - P[B + 2]) ** 2;
      if ((out[0] - mx) ** 2 + (out[1] - my) ** 2 + (out[2] - mz) ** 2 < l * 4) return qErr(a, b, out[0], out[1], out[2]);
    }
    const ea = qErr(a, b, P[A], P[A + 1], P[A + 2]), eb = qErr(a, b, P[B], P[B + 1], P[B + 2]), em = qErr(a, b, mx, my, mz), e = Math.min(ea, eb, em);
    if (e === em) { out[0] = mx; out[1] = my; out[2] = mz; } else { const k = e === ea ? A : B; out[0] = P[k]; out[1] = P[k + 1]; out[2] = P[k + 2]; }
    return e;
  };
  const faceN = (t) => {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l; return l;
  };
  const faceE = (t) => { let m = Infinity; for (let j = 0; j < 3; j++) { const e = cost(T[t * 3 + j], T[t * 3 + (j + 1) % 3]); err[t * 4 + j] = e; if (e < m) m = e; } err[t * 4 + 3] = m; };
  const link = () => { count.fill(0); for (let i = 0; i < nt * 3; i++) count[T[i]]++; let s = 0; for (let v = 0; v < nv; v++) { start[v] = s; s += count[v]; count[v] = 0; } refs = new Array(s); for (let i = 0; i < nt * 3; i++) { const v = T[i]; refs[start[v] + count[v]++] = i; } };
  for (let t = 0; t < nt; t++) {
    const l = Math.min(1, faceN(t) * 200), x = N[t * 3], y = N[t * 3 + 1], z = N[t * 3 + 2], a = T[t * 3] * 3, d = -(x * P[a] + y * P[a + 1] + z * P[a + 2]), k = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    if (l > 0) for (let j = 0; j < 3; j++) for (let q = 0; q < 10; q++) Q[T[t * 3 + j] * 10 + q] += k[q];
  }
  for (let t = 0; t < nt; t++) faceE(t);
  link();
  let left = nt;
  const flips = (a, b, del) => {
    for (let k = 0; k < count[a]; k++) {
      const r = refs[start[a] + k], t = (r / 3) | 0, s = r % 3; if (dead[t]) continue;
      const i1 = T[t * 3 + (s + 1) % 3], i2 = T[t * 3 + (s + 2) % 3];
      if (i1 === b || i2 === b) { del[k] = 1; continue; }
      let ax = P[i1 * 3] - out[0], ay = P[i1 * 3 + 1] - out[1], az = P[i1 * 3 + 2] - out[2], bx = P[i2 * 3] - out[0], by = P[i2 * 3 + 1] - out[1], bz = P[i2 * 3 + 2] - out[2];
      const la = Math.sqrt(ax * ax + ay * ay + az * az) || 1, lb = Math.sqrt(bx * bx + by * by + bz * bz) || 1; ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
      if (Math.abs(ax * bx + ay * by + az * bz) > 0.985) return true;
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z) || 1;
      del[k] = 0; if ((x * N[t * 3] + y * N[t * 3 + 1] + z * N[t * 3 + 2]) / l < 0.3) return true;
    }
    return false;
  };
  const move = (v, a, del) => { for (let k = 0, m = count[v], s = start[v]; k < m; k++) { const r = refs[s + k], t = (r / 3) | 0; if (dead[t]) continue; if (del[k]) { dead[t] = 1; left--; continue; } T[r] = a; dirty[t] = 1; faceE(t); refs.push(r); } };
  for (let it = 0; it < 90 && left > target; it++) {
    if (it && it % 5 === 0) { let w = 0; for (let t = 0; t < nt; t++) if (!dead[t]) { if (w !== t) { for (let j = 0; j < 3; j++) { T[w * 3 + j] = T[t * 3 + j]; N[w * 3 + j] = N[t * 3 + j]; } for (let j = 0; j < 4; j++) err[w * 4 + j] = err[t * 4 + j]; } dead[w] = 0; w++; } nt = left = w; link(); }
    dirty.fill(0);
    const lim = 1e-9 * (it + 3) ** 7;
    for (let t = 0; t < nt && left > target; t++) {
      if (dead[t] || dirty[t] || err[t * 4 + 3] > lim) continue;
      for (let j = 0; j < 3; j++) {
        if (err[t * 4 + j] >= lim) continue;
        const a = T[t * 3 + j], b = T[t * 3 + (j + 1) % 3]; cost(a, b);
        const d0 = [], d1 = []; if (flips(a, b, d0) || flips(b, a, d1)) continue;
        P[a * 3] = out[0]; P[a * 3 + 1] = out[1]; P[a * 3 + 2] = out[2];
        for (let q = 0; q < 10; q++) Q[a * 10 + q] += Q[b * 10 + q];
        const s = refs.length; move(a, a, d0); move(b, a, d1); start[a] = s; count[a] = refs.length - s;
        for (let k = 0; k < count[a]; k++) faceN((refs[s + k] / 3) | 0);
        break;
      }
    }
  }
  const map = new Int32Array(nv).fill(-1), op = [], oi = [];
  for (let t = 0; t < nt; t++) { if (dead[t]) continue; for (let j = 0; j < 3; j++) { const v = T[t * 3 + j]; if (map[v] < 0) { map[v] = op.length / 3; op.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } oi.push(map[v]); } }
  return { p: op, i: oi };
}

// ------------------------------------------------------------------ cut stone: a convex block as its list of flat faces
export function slab(w, h, d) {   // centred on x and z, standing on y = 0
  const a = w / 2, b = d / 2, V = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, -b], [a, h, -b], [a, h, b], [-a, h, b]];
  return [[0, 1, 2, 3], [4, 7, 6, 5], [4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]].map((f) => ({ v: f.map((i) => V[i].slice()), e: 0 }));
}
export function drum(r0, r1, h, n, turn = 0) {
  const A = [], B = []; for (let i = 0; i < n; i++) { const a = -i / n * Math.PI * 2 + turn; A.push([Math.cos(a) * r0, 0, Math.sin(a) * r0]); B.push([Math.cos(a) * r1, h, Math.sin(a) * r1]); }
  const F = [{ v: A.slice().reverse(), e: 0 }, { v: B.map((v) => v.slice()), e: 0 }];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push({ v: [A[i], A[j], B[j], B[i]].map((v) => v.slice()), e: 0 }); }
  return F;
}
export const faceNormal = (v) => { let x = 0, y = 0, z = 0; for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); } return norm([x, y, z]); };
// chisel off everything past the plane n.p = d
export function chip(F, n, d, e = 0) {
  n = norm(n); const out = [], cap = [];
  for (const f of F) {
    const v = [], m = f.v.length, D = f.v.map((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m; if (D[i] <= 1e-7) v.push(f.v[i]);
      if (D[i] > 1e-7 !== D[j] > 1e-7) { const t = D[i] / (D[i] - D[j]), a = f.v[i], b = f.v[j], p = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; v.push(p); cap.push(p); }
    }
    if (v.length > 2) out.push({ v, e: f.e });
  }
  if (cap.length < 3) return out;
  const c = [0, 0, 0]; for (const p of cap) for (let k = 0; k < 3; k++) c[k] += p[k] / cap.length;
  const u = norm(Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]]), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const ang = (p) => Math.atan2((p[0] - c[0]) * w[0] + (p[1] - c[1]) * w[1] + (p[2] - c[2]) * w[2], (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2]);
  const ring = cap.map((p) => [ang(p), p]).sort((a, b) => a[0] - b[0]).map((q) => q[1]).filter((p, i, l) => { const q = l[(i + 1) % l.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 1e-5; });
  if (ring.length > 2) out.push({ v: ring.map((p) => p.slice()), e });
  return out;
}
// worn edges: every sharp edge gets its own narrow face
export function bevel(F, w, rng, minTurn = 0.92) {
  const key = (p) => Math.round(p[0] * 2e3) + ',' + Math.round(p[1] * 2e3) + ',' + Math.round(p[2] * 2e3), seen = new Map(), cuts = [];
  F.forEach((f, i) => { f.n = faceNormal(f.v); f.v.forEach((p, j) => { const a = key(p), b = key(f.v[(j + 1) % f.v.length]), o = seen.get(b + '|' + a); if (o === undefined) seen.set(a + '|' + b, i); else { const n0 = F[o].n, n1 = f.n; if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < minTurn) { const n = norm([n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]]); cuts.push([n, n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - w * rng.in(0.5, 1.5)]); } } }); });
  for (const [n, d] of cuts) F = chip(F, n, d, 1);
  return F;
}
export function stoneBlock(w, h, d, rng, o = {}) {
  let F = slab(w, h, d); const c = o.chips ?? 2, b = o.bevel ?? Math.min(w, h, d) * 0.09;
  for (let i = 0; i < c; i++) { const s = [rng() < 0.5 ? -1 : 1, rng() < (o.low ? 0.5 : 0.25) ? -1 : 1, rng() < 0.5 ? -1 : 1], n = norm([s[0] * rng.in(0.3, 1), s[1] * rng.in(0.3, 1), s[2] * rng.in(0.3, 1)]); F = chip(F, n, n[0] * s[0] * w / 2 + n[1] * (s[1] > 0 ? h : 0) + n[2] * s[2] * d / 2 - Math.min(w, h, d) * rng.in(0.12, 0.42)); }
  return b > 0 ? bevel(F, b, rng) : F;
}
// a boulder: planes all round an egg shape
export function boulder(a, b, c, rng, o = {}) {
  const n = o.n || 13; let F = slab(a * 2.4, b * 2.4, c * 2.4); for (const f of F) for (const p of f.v) p[1] -= b * 1.2;
  const t0 = rng() * 6.28;
  for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), t = t0 + i * 2.39996 + rng.in(-0.35, 0.35), v = norm([Math.cos(t) * r, y + rng.in(-0.2, 0.2), Math.sin(t) * r]); F = chip(F, v, Math.hypot(v[0] * a, v[1] * b, v[2] * c) * rng.in(o.rough || 0.74, 0.98)); }
  return o.bevel === 0 ? F : bevel(F, o.bevel || Math.min(a, b, c) * 0.07, rng, 0.9);
}

// a crag: rock that broke along upright joints, with a slanting top
export function crag(w, h, d, rng, o = {}) {
  let F = slab(w, h, d); const n = o.n || 5, t0 = rng() * 6.28;
  for (let i = 0; i < n; i++) { const a = t0 + i / n * 6.2832 + rng.in(-0.4, 0.4), c = Math.cos(a), s = Math.sin(a); F = chip(F, [c, rng.in(0.02, 0.22), s], Math.hypot(c * w, s * d) * 0.5 * rng.in(0.8, 1.02) + h * 0.06); }
  F = chip(F, [rng.in(-0.45, 0.45), 1, rng.in(-0.2, 0.45)], h * rng.in(0.86, 0.95));
  for (let i = 0; i < 3; i++) { const a = rng() * 6.28, c = Math.cos(a), s = Math.sin(a), y = rng.in(0.5, 1.1), l = Math.hypot(1, y); F = chip(F, [c, y, s], (Math.hypot(c * w, s * d) * 0.5 * 0.8 + h * y * rng.in(0.78, 0.92)) / l); }
  return bevel(F, o.bevel || Math.min(w, d) * 0.045, rng, 0.94);
}

// ------------------------------------------------------------------ the clay: all parts of one landmark, then paint
export class Clay {
  constructor(seed) { this.rng = rngOf(seed); this.seed = seed & 1023; this.p = []; this.n = []; this.e = []; this.m = []; this.v = []; this.s = []; this.mats = []; this.hot = []; this.open = () => false; }   // open(x, z): people walk there, so nothing loose is put on it. hot: [x, y, z, reach] of embers that warm the stone beside them
  mat(o) { this.mats.push(o); return this.mats.length - 1; }
  get tris() { return this.m.length; }
  _tri(a, b, c, n, m, v, ea, eb, ec, sa = 0, sb = sa, sc = sa) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); if (n) this.n.push(...n, ...n, ...n); this.e.push(ea, eb, ec); this.m.push(m); this.v.push(v); this.s.push(sa, sb, sc); }
  // a cut stone
  stone(F, f, m, o = {}) {
    const val = o.val ?? this.rng();
    for (const q of F) { const v = q.v.map((p) => onF(f, p)), n = faceNormal(v), e = q.e ? 0.75 : 0, k = val * 0.55 + this.rng() * 0.45; if (o.noFloor && n[1] < -0.9) continue; for (let i = 1; i + 1 < v.length; i++) this._tri(v[0], v[i], v[i + 1], n, m, k, e, e, e, o.sway || 0); }
  }
  // sculpted clay (indexed); soft 0 = facets, 1 = round
  mesh(M, f, m, o = {}) {
    const { p, i } = M, nv = p.length / 3, soft = o.soft ?? 0.2, W = new Float64Array(nv * 3), VN = new Float64Array(nv * 3), ED = new Float32Array(nv), w = new Float32Array(nv);
    for (let k = 0; k < nv; k++) { const q = onF(f, [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]); W[k * 3] = q[0]; W[k * 3 + 1] = q[1]; W[k * 3 + 2] = q[2]; }
    const FN = [];
    for (let t = 0; t < i.length; t += 3) { const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, ux = W[b] - W[a], uy = W[b + 1] - W[a + 1], uz = W[b + 2] - W[a + 2], vx = W[c] - W[a], vy = W[c + 1] - W[a + 1], vz = W[c + 2] - W[a + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const k of [a, b, c]) for (let j = 0; j < 3; j++) VN[k + j] += n[j]; FN.push(norm(n)); }
    for (let k = 0; k < nv; k++) { const n = norm([VN[k * 3], VN[k * 3 + 1], VN[k * 3 + 2]]); VN[k * 3] = n[0]; VN[k * 3 + 1] = n[1]; VN[k * 3 + 2] = n[2]; }
    for (let t = 0; t < i.length; t += 3) for (let j = 0; j < 3; j++) { const a = i[t + j], b = i[t + (j + 1) % 3]; for (const [q, r] of [[a, b], [b, a]]) { const dx = W[r * 3] - W[q * 3], dy = W[r * 3 + 1] - W[q * 3 + 1], dz = W[r * 3 + 2] - W[q * 3 + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; ED[q] -= (dx * VN[q * 3] + dy * VN[q * 3 + 1] + dz * VN[q * 3 + 2]) / l; w[q]++; } }
    const sw = o.sway || 0;
    for (let t = 0, k = 0; t < i.length; t += 3, k++) {
      const I = [i[t], i[t + 1], i[t + 2]], n = FN[k], q = I.map((a) => [W[a * 3], W[a * 3 + 1], W[a * 3 + 2]]), e = I.map((a) => ED[a] / (w[a] || 1) * 2.2);
      for (const a of I) this.n.push(...norm([mix(n[0], VN[a * 3], soft), mix(n[1], VN[a * 3 + 1], soft), mix(n[2], VN[a * 3 + 2], soft)]));
      this._tri(q[0], q[1], q[2], null, m, this.rng(), e[0], e[1], e[2], sw);
    }
  }
  // a tube along points [x, y, z, r], n-sided and a little gnarled
  tube(path, n, f, m, o = {}) {
    const p = [], i = [], g = o.gnarl ?? 0.12; let u = [1, 0, 0.13];
    path.forEach((c, k) => {
      const a = path[Math.max(0, k - 1)], b = path[Math.min(path.length - 1, k + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), q = u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; u = norm([u[0] - d[0] * q, u[1] - d[1] * q, u[2] - d[2] * q]);
      const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      for (let j = 0; j < n; j++) { const t = (j + (o.twist || 0) * k) / n * 6.2832, r = c[3] * (1 + (this.rng() - 0.5) * 2 * g), x = Math.cos(t) * r, y = Math.sin(t) * r * (o.flat || 1); p.push(c[0] + u[0] * x + w[0] * y, c[1] + u[1] * x + w[1] * y, c[2] + u[2] * x + w[2] * y); }
    });
    for (let k = 0; k + 1 < path.length; k++) for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n; i.push(a, b, c, b, d, c); }
    for (const [k, s] of [[0, 1], [path.length - 1, 0]]) for (let j = 1; j + 1 < n; j++) { const a = k * n; if (s) i.push(a, a + j + 1, a + j); else i.push(a, a + j, a + j + 1); }
    this.mesh({ p, i }, f, m, o);
  }
  // a thin two-sided sheet of rows of points (cloth, sails, leaves, ribbons)
  sheet(rows, f, m, o = {}) {
    const R = rows.map((r) => r.map((p) => onF(f, p))), s = o.sway || (() => 0);
    for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i + 1 < R[j].length; i++) {
      const a = R[j][i], b = R[j][i + 1], c = R[j + 1][i + 1], d = R[j + 1][i], sa = s(j, i), sb = s(j, i + 1), sc = s(j + 1, i + 1), sd = s(j + 1, i), v = this.rng();
      for (const [x, y, z, p, q, r] of [[a, b, c, sa, sb, sc], [a, c, d, sa, sc, sd]]) { const n = faceNormal([x, y, z]), k = [-n[0], -n[1], -n[2]]; this._tri(x, y, z, n, m, v, 0, 0, 0, p, q, r); this._tri(x, z, y, k, m, v, 0, 0, 0, p, r, q); }
    }
  }

  // a flat patch with a given normal (mosaic stones, carved lines)
  quad(a, b, c, d, n, m) { const v = this.rng(); n = norm(n); const k = faceNormal([a, b, c]); if (k[0] * n[0] + k[1] * n[1] + k[2] * n[2] < 0) [b, d] = [d, b]; this._tri(a, b, c, n, m, v, 0, 0, 0); this._tri(a, c, d, n, m, v, 0, 0, 0); }
  // one leaf (or sprig) growing from p along dir, seen from both sides
  leaf(p, dir, s, m, sway = 0) {
    const d = norm(dir), R = this.rng, t = R() * 6.28, up = Math.abs(d[1]) > 0.7, w = norm(up ? [Math.cos(t), 0, Math.sin(t)] : [d[2] + R.in(-0.4, 0.4), R.in(-0.4, 0.4), -d[0] + R.in(-0.4, 0.4)]), a = [0, 1, 2].map((k) => p[k] - w[k] * s * 0.5), b = [0, 1, 2].map((k) => p[k] + w[k] * s * 0.5), c = [0, 1, 2].map((k) => p[k] + d[k] * s * 1.25);
    let n = faceNormal([a, b, c]); const v = R(); if (n[1] < 0) n = [-n[0], -n[1], -n[2]]; n = norm([n[0] + d[0], n[1] + d[1] + 0.5, n[2] + d[2]]);
    this._tri(a, b, c, n, m, v, 0.2, 0.2, 0.6, sway); this._tri(b, a, c, n, m, v, 0.2, 0.2, 0.6, sway);
  }
  // grass and ferns where the stone meets the ground, so it sits in the land and not on it
  fringe(ground, m, n) {
    const spots = [], P = this.p, N = this.n;
    for (let i = 0; i < P.length; i += 3) if (N[i + 1] < 0.6 && Math.abs(P[i + 1] - ground(P[i], P[i + 2])) < 0.4 && !this.mats[this.m[(i / 9) | 0]].airy) spots.push(i);
    for (let k = 0; k < n && spots.length; k++) { const i = spots[(this.rng() * spots.length) | 0], x = P[i] + N[i] * 0.16 + this.rng.in(-0.2, 0.2), z = P[i + 2] + N[i + 2] * 0.16 + this.rng.in(-0.2, 0.2), g = ground(x, z) - 0.03, s = this.rng.in(0.15, 0.32); for (let j = 0; j < 4; j++) this.leaf([x + this.rng.in(-0.08, 0.08), g, z + this.rng.in(-0.08, 0.08)], [this.rng.in(-0.6, 0.6) + N[i] * 0.3, 1.1, this.rng.in(-0.6, 0.6) + N[i + 2] * 0.3], s * this.rng.in(0.6, 1), m, 0.5); }
  }
  // a plank between four corners (outer side first), th thick
  board(a, b, c, d, th, side, f, m, val) {
    let q = [a, b, c, d]; let n = faceNormal(q); if (n[2] * side < 0 || (Math.abs(n[2]) < 0.2 && n[1] < 0)) { q = [d, c, b, a]; n = faceNormal(q); }
    const i = q.map((p) => [p[0] - n[0] * th, p[1] - n[1] * th, p[2] - n[2] * th]), F = [{ v: q, e: 0 }, { v: i.slice().reverse(), e: 0 }]; for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; F.push({ v: [q[j], q[k], i[k], i[j]], e: 1 }); }
    this.stone(F, f, m, { val });
  }

  // colours, shade in the corners, uv for the brush texture. ground(x, z) = ground height in the clay's own space
  *paint(ground, K) {
    const P = this.p, N = this.n, nv = P.length / 3, col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), c = 0.42;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nv * 3; i++) { const v = P[i], k = i % 3; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    let gl = 1e9; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) gl = Math.min(gl, ground(mix(lo[0], hi[0], i / 6), mix(lo[2], hi[2], j / 6)));
    lo[1] = Math.max(lo[1], gl - 1);
    // what stands where, on a coarse grid; a point is shaded by what fills the space it looks into
    const d = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / c)) + 5), occ = new Float32Array(d[0] * d[1] * d[2]), solid = new Uint8Array(occ.length), at3 = (x, y, z) => { const i = Math.floor((x - lo[0]) / c) + 2, j = Math.floor((y - lo[1]) / c) + 2, k = Math.floor((z - lo[2]) / c) + 2; return i < 0 || j < 0 || k < 0 || i >= d[0] || j >= d[1] || k >= d[2] ? -1 : (k * d[1] + j) * d[0] + i; };
    for (let k = 0; k < d[2]; k++) for (let i = 0; i < d[0]; i++) { const g = ground(lo[0] + (i - 1.5) * c, lo[2] + (k - 1.5) * c); for (let j = 0; j < d[1] && lo[1] + (j - 1.5) * c < g; j++) occ[(k * d[1] + j) * d[0] + i] = 1; }
    yield;
    for (let t = 0; t < nv; t += 3) {
      if (this.mats[this.m[t / 3]].airy) continue;
      const a = t * 3, b = a + 3, e = a + 6, l = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[e], P[a + 1] - P[e + 1], P[a + 2] - P[e + 2]), Math.hypot(P[b] - P[e], P[b + 1] - P[e + 1], P[b + 2] - P[e + 2])), n = Math.min(24, Math.ceil(l / c * 1.2));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, q = at3(P[a] * w + P[b] * u + P[e] * v - N[a] * 0.12, P[a + 1] * w + P[b + 1] * u + P[e + 1] * v - N[a + 1] * 0.12, P[a + 2] * w + P[b + 2] * u + P[e + 2] * v - N[a + 2] * 0.12); if (q >= 0) occ[q] = solid[q] = 1; }
      if (t % 9000 === 0) yield;
    }
    const DIR = [[0, 0, 1], [0.8, 0, 0.6], [-0.4, 0.69, 0.6], [-0.4, -0.69, 0.6]], REACH = [0.62, 1.2, 2.2], WR = [0.5, 0.32, 0.18], tmp = [0, 0, 0];
    for (let i = 0; i < nv; i++) {
      if (i % 3000 === 0) yield;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], M = this.mats[this.m[(i / 3) | 0]], val = this.v[(i / 3) | 0], h = y - ground(x, z);
      const u = norm(Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny]), w = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
      let dark = 0;
      for (const [a, b, e] of DIR) { const dx = u[0] * a + w[0] * b + nx * e, dy = u[1] * a + w[1] * b + ny * e, dz = u[2] * a + w[2] * b + nz * e; for (let r = 0; r < 3; r++) { const q = at3(x + dx * REACH[r], y + dy * REACH[r], z + dz * REACH[r]); if (q >= 0) dark += occ[q] * WR[r] * 0.25; } }
      this._brush(tmp, M, x, y, z, ny, val, this.e[i], clamp(dark, 0, 1), h, K);
      col[i * 3] = tmp[0]; col[i * 3 + 1] = tmp[1]; col[i * 3 + 2] = tmp[2];
      // flat projection along the face's main axis (the same axis for all three corners)
      const f = i - i % 3, fx = Math.abs(N[f * 3]), fy = Math.abs(N[f * 3 + 1]), fz = Math.abs(N[f * 3 + 2]), s = M.grain || 0.22;
      if (fy >= fx && fy >= fz) { uv[i * 2] = x * s; uv[i * 2 + 1] = z * s; } else if (fx > fz) { uv[i * 2] = z * s; uv[i * 2 + 1] = y * s; } else { uv[i * 2] = x * s; uv[i * 2 + 1] = y * s; }
    }
    this._embers(col, K);
    return { position: new Float32Array(P), normal: new Float32Array(N), color: col, uv, sway: new Float32Array(this.s), tris: nv / 3, solid: { lo, d, c, v: solid } };   // solid: which cells the stone fills (landmarks.js: who is hidden behind it)
  }
  // what shines by itself (mats with ember, how strongly; embers: how unevenly) and the warm stone next to it. The strength
  // travels with the sway, in steps of 4 (landmarks.js takes them apart again)
  _embers(col, K) {
    const P = this.p, N = this.n, S = this.s, near = (a) => { let k = 0; for (const [x, y, z, r] of this.hot) { const dx = x - P[a], dy = y - P[a + 1], dz = z - P[a + 2], d = Math.hypot(dx, dy, dz) || 1e-3; if (d < r) k = Math.max(k, (1 - d / r) * clamp(0.45 + 0.8 * (dx * N[a] + dy * N[a + 1] + dz * N[a + 2]) / d, 0, 1)); } return k; };
    for (let i = 0; i < S.length; i++) {
      const M = this.mats[this.m[(i / 3) | 0]], a = i * 3; let e = M.ember || 0;
      if (e && M.embers) e *= 1 - M.embers * (1 - sstep(0.35, 0.7, noise3(P[a] * 0.9 + this.seed, P[a + 1] * 0.7, P[a + 2] * 0.9)));
      else if (!e && this.hot.length && !M.airy) { const k = near(a); if (k > 0) { for (let j = 0; j < 3; j++) col[a + j] = mix(col[a + j], K.fire[j], k * 0.62); e = k * 0.7; } }
      if (e) S[i] += 4 * Math.round(e * 16);
    }
  }
  _brush(o, M, x, y, z, up, val, edge, dark, h, K) {
    const s = this.seed, a = M.c, b = M.c2 || M.c, big = sstep(0.3, 0.7, noise3(x * 0.42 + s, y * 0.5, z * 0.42)), fine = noise3(x * 1.7, y * 1.7 + s, z * 1.7);
    let r = mix(a[0], b[0], big), g = mix(a[1], b[1], big), l = mix(a[2], b[2], big);
    const put = (c, t) => { r = mix(r, c[0], t); g = mix(g, c[1], t); l = mix(l, c[2], t); };
    if (M.bands) { const q = y * M.bands + noise3(x * 0.3, 7, z * 0.3) * 1.6 * M.bands, t = noise3(3, q, s); put(M.c3 || b, sstep(0.45, 0.62, t) * 0.75); }
    let k = (1 + (val - 0.5) * (M.vary ?? 0.2)) * (0.93 + fine * 0.14) * (1 + up * (M.top ?? 0.1));
    if (M.rise) k *= mix(M.rise[2], M.rise[3], sstep(M.rise[0], M.rise[1], y));
    r *= k; g *= k; l *= k;
    const ed = clamp(edge, 0, 1) * (M.edge ?? 0.4) * 1.25, cr = clamp(-edge, 0, 1) * 0.6;
    r = mix(r, r * 1.35 + 0.05, ed); g = mix(g, g * 1.32 + 0.045, ed); l = mix(l, l * 1.24 + 0.035, ed);
    if (K.rim) put(K.rim, clamp(edge, 0, 1) * (M.edge ?? 0.4) * 0.5);
    r *= 1 - cr; g *= 1 - cr * 0.95; l *= 1 - cr * 0.8;
    const drip = noise3(x * 2.6 + s, y * 0.35, z * 2.6); if (M.drip && up < 0.35) { const t = sstep(0.55, 0.85, drip) * M.drip; r *= 1 - t * 0.45; g *= 1 - t * 0.4; l *= 1 - t * 0.35; }
    if (M.lichen) put(K.lichen, sstep(0.7, 0.86, noise3(x * 2.1 + 40, y * 2.1, z * 2.1 + s)) * M.lichen);
    if (M.moss) { const t = sstep(0.62, 1.0, up * 0.5 + noise3(x * 0.8 + 9, y * 0.8 + s, z * 0.8) * 0.75 + dark * 0.35 + clamp(1 - h * 0.6, 0, 1) * 0.28 - 0.14) * M.moss * K.moss; put(fine > 0.52 ? K.mossA : K.mossB, t * 0.92); }
    if (!M.airy) put(K.soil, (1 - sstep(0, 0.55, h)) * (M.foot ?? 0.4));
    const t = dark * (M.ao ?? 0.95); r *= 1 - t * 0.8; g *= 1 - t * 0.74; l *= 1 - t * 0.58;
    // (snow lies in drifts and leaves stone bare between them: under a full cover a pale ruin was lost on white ground)
    if (K.snow && !M.noSnow) put(K.snowC, sstep(0.45, 0.72, up + (fine - 0.5) * 0.3 + (big - 1) * 0.5) * (1 - sstep(0.3, 0.7, dark)) * (1 - Math.min(1, cr * 3)) * K.snow * (M.snow ?? 1));
    if (K.dust && !M.airy) put(K.dustC, sstep(0.5, 0.95, up + (big - 0.5) * 0.5) * K.dust);
    o[0] = r; o[1] = g; o[2] = l;
  }
}
export const lin = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
