// Aevum - the body of the Danger Zone's dragon (view only, no three.js): black basalt scales, dark red wings, ember light
// between the plates. Built in code from rings and sheets, one mesh; dragon.js bends it in the vertex shader.
// Model space, in tiles: it looks along +z, up is +y, the shoulders lie near z = 1.2. The wings are laid out flat.
import { lin, mix, clamp, noise3, rngOf } from './landmark-kit.js';

export const SHOULDER = 0.6, WRIST = 2.9;    // the wing's two hinges: x of the shoulder, and how far out the wrist is
export const NECK = 4.9, HINGE = [0.76, 5.12];   // spine place the head hangs on; y, z of the jaw's hinge
export const MOUTH = [0, 0.74, 6.55];

// the spine: z, y, half width, up, down
const SPINE = [[4.95, 0.95, 0.36, 0.36, 0.34], [4.3, 0.98, 0.37, 0.37, 0.38], [3.6, 0.86, 0.43, 0.42, 0.46], [2.9, 0.6, 0.56, 0.52, 0.6], [2.2, 0.34, 0.74, 0.64, 0.8], [1.5, 0.16, 0.96, 0.74, 0.98],
  [0.8, 0.06, 1.04, 0.76, 1.04], [0.1, 0, 1, 0.72, 0.98], [-0.6, -0.02, 0.88, 0.66, 0.84], [-1.3, -0.02, 0.78, 0.6, 0.7], [-2, 0, 0.74, 0.56, 0.62], [-2.7, 0.03, 0.6, 0.48, 0.5], [-3.4, 0.06, 0.46, 0.4, 0.38],
  [-4.2, 0.07, 0.36, 0.32, 0.3], [-5, 0.05, 0.28, 0.26, 0.24], [-5.8, 0.03, 0.22, 0.2, 0.18], [-6.6, 0.01, 0.16, 0.15, 0.13], [-7.4, 0, 0.11, 0.1, 0.09], [-8.2, 0, 0.05, 0.05, 0.05]];
const spineAt = (z) => { let i = 0; while (i < SPINE.length - 2 && z < SPINE[i + 1][0]) i++; const a = SPINE[i], b = SPINE[i + 1], t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1); return a.map((v, k) => mix(v, b[k], t)); };

const C = Object.fromEntries(Object.entries({ scale: 0x221d1f, plate: 0x40383a, low: 0x151113, belly: 0x3e2622, bone: 0x1a1416, tip: 0xb8967a, horn: 0x4a3932, skin: 0x3a0810, skinB: 0x701519, rag: 0x24050a, spike: 0x74141a, claw: 0x9a8272, ember: 0xff7a24 }).map(([k, h]) => [k, lin(h)]));
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function buildDragon(low) {
  const P = [], K = [], B = [], S = [], R = rngOf(71);
  // a corner: [x, y, z]; o: { c colour or colours, s place on the spine (default: its own z), jaw, wing, flex[3], glow, skin, uv[3] }
  const tri = (a, b, c, o) => {
    const v = [a, b, c], shade = 1 + (R() - 0.5) * (o.vary ?? 0.3);
    for (let i = 0; i < 3; i++) {
      const p = v[i], col = Array.isArray(o.c[0]) ? o.c[i] : o.c, n = 0.88 + 0.24 * noise3(p[0] * 1.7 + 9, p[1] * 1.7, p[2] * 1.7 + 30);
      P.push(p[0], p[1], p[2]); K.push(col[0] * shade * n, col[1] * shade * n, col[2] * shade * n);
      B.push(o.s ?? p[2], o.jaw || 0, o.wing || 0, o.flex ? o.flex[i] : 0);
      S.push(o.glow || 0, o.skin || 0, o.uv ? o.uv[i][0] : 0, o.uv ? o.uv[i][1] : 0);
    }
  };
  const quad = (a, b, c, d, o) => { tri(a, b, c, o); tri(a, c, d, o); };
  const loft = (A, D, o, side) => { for (let j = 0; j < A.length; j++) { const k = (j + 1) % A.length; quad(A[j], A[k], D[k], D[j], side ? side(j, o) : o); } };
  const cap = (A, o) => { for (let j = 1; j + 1 < A.length; j++) tri(A[0], A[j], A[j + 1], o); };
  // an n-sided limb along points [x, y, z, r]
  const tube = (pts, n, o, colour) => {
    let last = null;
    pts.forEach((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; d.forEach((v, i) => { d[i] = v / l; });
      let u = Math.abs(d[1]) < 0.9 ? [d[2], 0, -d[0]] : [1, 0, 0]; const ul = Math.hypot(...u) || 1; u = u.map((v) => v / ul);
      const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], ring = [];
      for (let j = 0; j < n; j++) { const t = j / n * 6.2832 + 0.4, x = Math.cos(t) * p[3], y = Math.sin(t) * p[3]; ring.push([p[0] + u[0] * x + w[0] * y, p[1] + u[1] * x + w[1] * y, p[2] + u[2] * x + w[2] * y]); }
      if (last) loft(last, ring, { ...o, c: colour ? colour((k - 0.5) / (pts.length - 1)) : o.c }); last = ring;
    });
  };

  // ---- trunk, neck and tail: plates that overlap towards the tail; ember light sits in the steps between them
  const N = low ? 8 : 10, ring = (z, f) => { const [, y, w, up, dn] = spineAt(z), r = []; for (let j = 0; j < N; j++) { const a = j / N * 6.2832, c = Math.cos(a); r.push([Math.sin(a) * w * f, y + c * (c > 0 ? up : dn) * f * (j === 0 ? 1.1 : 1), z]); } return r; };
  const cuts = []; for (let z = 4.95; z > -8.1;) { cuts.push(z); z -= z > 2 ? 0.34 : z > -3 ? 0.44 : 0.4; } cuts.push(-8.2);
  let end = null;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const z0 = cuts[k], z1 = cuts[k + 1], A = ring(z0, 0.93), D = ring(z1, 1.09), mid = (z0 + z1) / 2;
    const face = (j) => { const c = Math.cos((j + 0.5) / N * 6.2832); return { c: c > 0.55 ? blend(C.scale, C.plate, 0.35 + 0.5 * R()) : c > -0.5 ? blend(C.scale, C.low, R()) : blend(C.belly, C.low, 0.2 + 0.3 * R()) }; };
    const step = (j) => { const c = Math.cos((j + 0.5) / N * 6.2832), hot = mid < -2 ? 0 : c < -0.55 ? 1 : c < 0.1 ? 0.62 : 0; return { c: C.low, glow: hot }; };
    if (end) loft(end, A, {}, step);
    loft(A, D, {}, face); end = D;
  }
  // spines along the back, tall over the shoulders, small on the tail
  for (let z = 4.6; z > -7.4; z -= z > 0 ? 0.52 : 0.6) {
    const [, y, , up] = spineAt(z), t = clamp((4.6 - z) / 12, 0, 1), h = (z > 1 ? mix(0.62, 0.34, clamp((z - 1) / 3.6, 0, 1)) : mix(0.62, 0.16, clamp((1 - z) / 8.4, 0, 1))), base = y + up * 0.98, w = 0.1 * (1 - t * 0.5), l = 0.3 * (1 - t * 0.4);
    const top = [0, base + h, z - l * 1.5], f = [0, base - 0.05, z + l], b = [0, base - 0.05, z - l], q = [w, base - 0.08, z], q2 = [-w, base - 0.08, z], o = { c: [C.rag, C.rag, C.spike], s: z, vary: 0.2 };
    tri(f, q, top, { ...o }); tri(q, b, top, { ...o }); tri(b, q2, top, { ...o }); tri(q2, f, top, { ...o });
  }
  // the tail's blade: a flat leaf, so the end of the dragon reads from above
  {
    const L = [[0, 0.02, -7.2], [0.5, 0, -7.75], [0.92, 0, -8.15], [0.5, 0, -8.6], [0, 0, -9.7]], u = (p, k) => [p[0] * k, p[1] + (k ? 0 : 0.09), p[2]];
    for (const m of [1, -1]) for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], c0 = [0, 0.09, a[2]], c1 = [0, 0.09, b[2]], o = { c: C.skin, skin: 0.6, uv: [[0, 0.5], [0, 0.5], [0, 0.5]], vary: 0.25 }; if (a[0] > 0 || b[0] > 0) { quad(u(a, m), u(b, m), c1, c0, o); } }
  }

  // ---- the head (rigid, hangs on the neck's end)
  const head = (z, y0, w, top, bot) => [[0, top, z], [w * 0.62, mix(top, y0, 0.18), z], [w, y0, z], [w * 0.86, bot, z], [0, bot + 0.04, z], [-w * 0.86, bot, z], [-w, y0, z], [-w * 0.62, mix(top, y0, 0.18), z]];
  const H = [[4.72, 0.95, 0.35, 1.3, 0.62], [5.1, 1.0, 0.52, 1.46, 0.72], [5.45, 1.04, 0.55, 1.5, 0.76], [5.75, 1.0, 0.4, 1.36, 0.76], [6.15, 0.94, 0.31, 1.17, 0.76], [6.55, 0.92, 0.28, 1.12, 0.76], [6.82, 0.9, 0.22, 1.1, 0.76], [6.98, 0.86, 0.12, 0.98, 0.78]].map((q) => head(...q));
  for (let i = 0; i + 1 < H.length; i++) loft(H[i], H[i + 1], { s: NECK }, (j) => ({ s: NECK, c: j === 3 || j === 4 ? C.ember : j === 0 || j === 7 ? blend(C.scale, C.plate, 0.6 + 0.4 * R()) : blend(C.scale, C.low, R() * 0.7), glow: j === 3 || j === 4 ? 0.9 : 0 }));
  cap(H[H.length - 1], { s: NECK, c: C.plate });
  const J = [[5.0, 0.42, 0.44], [5.5, 0.42, 0.46], [6.0, 0.27, 0.5], [6.5, 0.22, 0.54], [6.78, 0.1, 0.6]].map(([z, w, b]) => [[-w, 0.72, z], [w, 0.72, z], [w * 0.7, b, z], [-w * 0.7, b, z]]);
  for (let i = 0; i + 1 < J.length; i++) loft(J[i], J[i + 1], {}, (j) => ({ s: NECK, jaw: 1, c: j === 0 ? C.ember : j === 2 ? C.belly : blend(C.scale, C.low, R()), glow: j === 0 ? 1 : 0 }));
  cap(J[J.length - 1], { s: NECK, jaw: 1, c: C.scale });
  for (const m of [1, -1]) {
    // eyes under a brow, nostril ridge, teeth
    const e = [m * 0.44, 1.16, 5.62], r = 0.13, o = { s: NECK, c: C.ember, glow: 1.35, vary: 0 }, q = [[e[0] + m * r * 0.8, e[1], e[2]], [e[0], e[1] + r * 0.8, e[2] - r * 0.4], [e[0], e[1], e[2] + r * 1.7], [e[0], e[1] - r, e[2]], [e[0], e[1], e[2] - r * 1.7]];
    tri(q[0], q[1], q[2], o); tri(q[0], q[2], q[3], o); tri(q[0], q[3], q[4], o); tri(q[0], q[4], q[1], o);
    tri([m * 0.18, 1.42, 5.3], [m * 0.58, 1.3, 5.42], [m * 0.36, 1.3, 5.98], { s: NECK, c: C.plate });
    for (const [z, x] of [[6.0, 0.27], [6.3, 0.26], [6.6, 0.24], [6.8, 0.2]]) tri([m * x, 0.78, z + 0.07], [m * x, 0.78, z - 0.07], [m * x, 0.57, z], { s: NECK, c: C.tip });
    // the crown: two great horns swept back, two smaller, cheek spikes
    const horn = (pts, n, r0) => tube(pts.map((p, i) => [p[0] * m, p[1], p[2], r0 * (1 - 0.92 * i / (pts.length - 1))]), n, { s: NECK, vary: 0.15 }, (t) => blend(C.horn, C.tip, t * t));
    horn([[0.28, 1.38, 5.28], [0.5, 1.72, 4.8], [0.78, 1.9, 4.2], [1.0, 1.84, 3.6], [1.08, 1.98, 3.05]], 5, 0.17);
    horn([[0.46, 1.12, 5.2], [0.82, 1.18, 4.88], [1.06, 1.12, 4.42]], 4, 0.12);
    horn([[0.42, 0.88, 5.15], [0.72, 0.76, 4.92], [0.86, 0.68, 4.62]], 4, 0.09);
    horn([[0.16, 1.14, 6.45], [0.2, 1.34, 6.3], [0.22, 1.4, 6.14]], 3, 0.07);
  }

  // ---- legs drawn up under the body
  for (const m of [1, -1]) {
    const leg = (pts, s) => tube(pts.map((p) => [p[0] * m, p[1], p[2], p[3]]), 5, { s, c: C.scale }, (t) => blend(C.scale, C.low, t)), claws = (x, y, z, dz, s) => { for (const k of [-1, 0, 1]) tube([[(x + k * 0.13) * m, y, z, 0.07], [(x + k * 0.2) * m, y - 0.06, z + dz * 0.3, 0.05], [(x + k * 0.22) * m, y - 0.2, z + dz * 0.5, 0.01]], 3, { s }, (t) => blend(C.low, C.claw, t)); };
    leg([[0.7, -0.35, 1.5, 0.34], [1.12, -0.72, 0.9, 0.24], [1.02, -1.08, 1.5, 0.15], [0.98, -1.12, 1.8, 0.12]], 1.2); claws(0.98, -1.14, 1.82, 1, 1.2);
    leg([[0.55, -0.1, -1.8, 0.46], [1.05, -0.5, -2.05, 0.34], [0.95, -0.72, -2.9, 0.19], [0.82, -0.7, -3.5, 0.12]], -2); claws(0.82, -0.72, -3.5, -1, -2);
  }

  // ---- wings: arm, wrist and four fingers with the skin hung between them
  const nU = low ? 5 : 7, nV = low ? 4 : 6;
  const line = (pts) => (u) => { const f = clamp(u, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, f | 0), t = f - i, p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; return [0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)); };
  const sh = [0.5, 1.35], el = [1.95, 0.45], wr = [3.5, 1.75];
  const F = [[wr, [5.2, 1.75], [6.6, 0.95], [7.45, -0.55]], [wr, [4.95, 0.65], [6.0, -0.9], [6.45, -2.75]], [wr, [4.3, 0.05], [4.85, -1.7], [4.9, -3.75]], [wr, [3.55, 0.1], [3.4, -1.8], [3.05, -4.0]]].map(line);
  const hip = line([el, [1.6, -1.2], [1.25, -3.1]]), side = line([sh, [0.6, -0.4], [0.5, -2.5]]), sheets = [[F[0], F[1]], [F[1], F[2]], [F[2], F[3]], [F[3], hip], [hip, side]];
  for (const m of [1, -1]) {
    const O = { s: 0, wing: 1 };
    sheets.forEach(([a, b], n) => {
      const pt = (i, j) => { const v = j / nV, u = i / nU * (1 - 0.62 * v * (1 - v) * (n > 2 ? 0.7 : 1)), p = a(u), q = b(u), e = 4 * v * (1 - v); return { p: [mix(p[0], q[0], v) * m, 0.46 - (0.03 + 0.05 * e) * Math.min(1, u * 3), mix(p[1], q[1], v)], f: e * Math.min(1, u * 1.6), uv: [i / nU, v], c: blend(blend(C.skin, C.skinB, e * 0.9 * (0.4 + 0.6 * i / nU)), C.rag, i === nU ? 0.75 : 0) }; };
      for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) {
        const q = [pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j)], half = (x, y, z) => tri(x.p, y.p, z.p, { ...O, c: [x.c, y.c, z.c], flex: [x.f, y.f, z.f], uv: [x.uv, y.uv, z.uv], skin: 1, vary: 0.16 });
        if ((i + j) & 1) { half(q[0], q[1], q[2]); half(q[0], q[2], q[3]); } else { half(q[0], q[1], q[3]); half(q[1], q[2], q[3]); }
      }
    });
    const w = (p, y) => [p[0] * m, y, p[1]], skinF = { ...O, skin: 1, uv: [[0.4, 0.5], [0.4, 0.5], [0.4, 0.5]] };
    tri(w(sh, 0.46), w(el, 0.44), w(wr, 0.46), { ...skinF, c: C.skin });   // (the small sail before the elbow)
    tube([[...w(sh, 0.4), 0.3], [...w([1.2, 0.8], 0.48), 0.25], [...w(el, 0.48), 0.2], [...w([2.7, 1.15], 0.5), 0.17], [...w(wr, 0.5), 0.17]], 5, O, () => blend(C.scale, C.plate, 0.3 + 0.4 * R()));
    F.forEach((f, n) => { const seg = low ? 5 : 7, pts = []; for (let i = 0; i <= seg; i++) { const p = f(i / seg); pts.push([p[0] * m, 0.47, p[1], mix(n ? 0.1 : 0.15, 0.022, i / seg)]); } tube(pts, 4, O, (t) => blend(C.bone, n ? C.horn : C.plate, t * 0.8)); });
    tube([[...w(wr, 0.55), 0.13], [...w([3.75, 2.15], 0.68), 0.09], [...w([3.62, 2.6], 0.66), 0.01]], 4, O, (t) => blend(C.horn, C.tip, t));
  }
  return { position: new Float32Array(P), color: new Float32Array(K), bend: new Float32Array(B), skin: new Float32Array(S), tris: P.length / 9 };
}

// its outline from above, softened: the shadow. size x size bytes over [-half, half] tiles round z = mid
export function shadowPicture(G, size, half, mid) {
  const a = new Float32Array(size * size), P = G.position, to = (v) => (v / half * 0.5 + 0.5) * size;
  for (let i = 0; i < P.length; i += 9) {
    const x = [to(P[i]), to(P[i + 3]), to(P[i + 6])], y = [to(P[i + 2] - mid), to(P[i + 5] - mid), to(P[i + 8] - mid)], d = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (Math.abs(d) < 1e-6) continue;
    for (let v = Math.max(0, Math.min(...y) | 0); v <= Math.min(size - 1, Math.max(...y)); v++) for (let u = Math.max(0, Math.min(...x) | 0); u <= Math.min(size - 1, Math.max(...x)); u++) {
      const px = u + 0.5, py = v + 0.5, s = ((px - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (py - y[0])) / d, t = ((x[1] - x[0]) * (py - y[0]) - (px - x[0]) * (y[1] - y[0])) / d;
      if (s >= -0.05 && t >= -0.05 && s + t <= 1.05) a[v * size + u] = 1;
    }
  }
  const b = new Float32Array(a.length), blur = (from, to2, dx, dy) => { for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) { let s = 0; for (let k = -2; k <= 2; k++) { const x = u + k * dx, y = v + k * dy; if (x >= 0 && y >= 0 && x < size && y < size) s += from[y * size + x]; } to2[v * size + u] = s / 5; } };
  for (let k = 0; k < 2; k++) { blur(a, b, 1, 0); blur(b, a, 0, 1); }
  return Uint8Array.from(a, (v) => v * 255);
}
