// Aevum - the painted ground's two tileable textures, made in code (no canvas, so they come out the same everywhere
// and can be painted in a worker). They hold tones, not colours: the climate's palette (ground-palette.js) colours them.
//   paint: R grass brushwork, G earth (streaks, a few set stones), B soft drifts (sand, snow), A broken stones
//   rock:  RG the tilt of the chiselled facets, B their tone (chips, bright edges, cracks), A broad cloud
// Half size (small) when no worker had them ready and the page has to paint them itself.
const PAINT_SIZE = 1024, ROCK_SIZE = 512;

function rng(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// smooth tileable noise 0..1 added into `out`
function cloud(out, S, cells, amp, seed) {
  const R = rng(seed), v = new Float32Array(cells * cells), step = cells / S;
  for (let i = 0; i < v.length; i++) v[i] = R();
  const xi = new Int32Array(S), xj = new Int32Array(S), xf = new Float32Array(S);
  for (let x = 0; x < S; x++) {
    const p = x * step, i = p | 0, f = p - i;
    xi[x] = i % cells; xj[x] = (i + 1) % cells; xf[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < S; y++) {
    const a = xi[y] * cells, b = xj[y] * cells, w = xf[y];
    for (let x = 0, k = y * S; x < S; x++, k++) {
      const i = xi[x], j = xj[x], f = xf[x];
      const p = v[a + i] + (v[a + j] - v[a + i]) * f, q = v[b + i] + (v[b + j] - v[b + i]) * f;
      out[k] += (p + (q - p) * w) * amp;
    }
  }
}

let unit = 1;   // (the brush sizes below are for the full size)

// one brush dab: a soft-edged ellipse with a few bristle lines along it
function dab(out, S, cx, cy, len, wide, angle, amp, bristle) {
  len *= unit; wide = Math.max(0.8, wide * unit);
  const c = Math.cos(angle), s = Math.sin(angle), r = Math.ceil(Math.max(len, wide));
  const x0 = Math.floor(cx) - r, y0 = Math.floor(cy) - r, m = S - 1;
  for (let y = y0; y <= y0 + 2 * r; y++) for (let x = x0; x <= x0 + 2 * r; x++) {
    const dx = x - cx, dy = y - cy, u = (dx * c + dy * s) / len, v = (dy * c - dx * s) / wide, d = u * u + v * v;
    if (d >= 1) continue;
    let a = Math.min(1, (1 - d) * 2.2);
    if (bristle) a *= 0.72 + 0.28 * Math.sin(v * bristle + u * 2);
    out[(y & m) * S + (x & m)] += amp * a;
  }
}

// a stone set in the ground: lit from the upper left, a dark rim to the lower right
function stone(out, S, cx, cy, r, tone) {
  r = Math.max(1.2, r * unit);
  const m = S - 1, R = Math.ceil(r * 1.5);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x, y * 1.25) / r, k = (((cy + y) | 0) & m) * S + (((cx + x) | 0) & m);
    if (d < 1) out[k] = out[k] * 0.25 + (tone - (x + y) / r * 0.13) * 0.75;
    else { const e = Math.hypot(x - r * 0.35, (y - r * 0.35) * 1.25) / r; if (e < 1) out[k] -= 0.2 * (1 - e * 0.5); }
  }
}

function paintGrass(S) {
  const a = new Float32Array(S * S).fill(0.02), R = rng(11);
  cloud(a, S, 5, 0.30, 1); cloud(a, S, 13, 0.36, 2); cloud(a, S, 37, 0.28, 3);
  for (let i = 0; i < 2600; i++) {
    const x = R() * S, y = R() * S, lean = -0.9 + Math.sin(x * 6.283 / S) * 0.5 + (R() - 0.5) * 0.9;
    dab(a, S, x, y, 16 + R() * 26, 5 + R() * 7, lean, (R() - 0.5) * 0.17, 5 + R() * 5);
  }
  // clumps of blades: a dark foot, light tips
  for (let i = 0; i < 620; i++) {
    const x = R() * S, y = R() * S, n = 3 + (R() * 4 | 0), s = 0.7 + R() * 0.7;
    dab(a, S, x, y + 3 * unit, 9 * s, 4 * s, 0, -0.13, 0);
    for (let j = 0; j < n; j++) {
      const t = (j / (n - 1) - 0.5) * 1.3 + (R() - 0.5) * 0.3, l = (6 + R() * 5) * s;
      dab(a, S, x + Math.sin(t) * l * unit, y - Math.cos(t) * l * unit, l, 1.5, t - Math.PI / 2, 0.24, 0);
    }
  }
  return a;
}

function paintEarth(S) {
  const a = new Float32Array(S * S).fill(0.03), R = rng(23);
  cloud(a, S, 4, 0.30, 5); cloud(a, S, 11, 0.32, 6); cloud(a, S, 41, 0.20, 7); cloud(a, S, 170, 0.10, 8);
  for (let i = 0; i < 1500; i++) dab(a, S, R() * S, R() * S, 22 + R() * 50, 4 + R() * 8, (R() - 0.5) * 0.7, (R() - 0.5) * 0.17, 4 + R() * 6);
  for (let i = 0; i < 900; i++) dab(a, S, R() * S, R() * S, 3 + R() * 6, 2 + R() * 3, R() * 3, (R() - 0.6) * 0.22, 0);
  for (let i = 0; i < 190; i++) stone(a, S, R() * S, R() * S, 2.2 + R() * R() * 7, 0.72 + R() * 0.2);
  return a;
}

// (soft all over: painted at half size)
function paintDrift(full) {
  const S = full >> 1;
  const a = new Float32Array(S * S), w = new Float32Array(S * S), R = rng(37);
  cloud(w, S, 6, 1, 9); cloud(w, S, 17, 0.35, 10);
  cloud(a, S, 5, 0.34, 12); cloud(a, S, 19, 0.16, 13); cloud(a, S, 128, 0.07, 14);
  const k = 6.28318 * 15 / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, q = (y + x * 5 / 15) * k + w[i] * 11, r = Math.sin(q);
    a[i] += 0.21 + 0.11 * (r > 0 ? r : r * 0.55);
  }
  for (let i = 0; i < 500; i++) dab(a, S, R() * S, R() * S, 15 + R() * 25, 3 + R() * 5, 0.3 + (R() - 0.5) * 0.5, (R() - 0.5) * 0.12, 0);
  const out = new Float32Array(full * full), m = S - 1;
  for (let y = 0; y < full; y++) for (let x = 0; x < full; x++) {
    const i = x >> 1, j = y >> 1, u = (x & 1) * 0.5, w = (y & 1) * 0.5, p = j * S, q = ((j + 1) & m) * S, k = (i + 1) & m;
    out[y * full + x] = (a[p + i] * (1 - u) + a[p + k] * u) * (1 - w) + (a[q + i] * (1 - u) + a[q + k] * u) * w;
  }
  return out;
}

// broken stones, big and small, packed with dark gaps
function paintStones(S) {
  const a = new Float32Array(S * S), n = 56, c = S / n, R = rng(41), px = new Float32Array(n * n), py = new Float32Array(n * n);
  const tone = new Float32Array(n * n), size = new Float32Array(n * n), tx = new Float32Array(n * n), ty = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    px[i] = R() * 0.9; py[i] = R() * 0.9; tone[i] = R() < 0.38 ? 0.12 : 0.44 + R() * 0.34; size[i] = R() * R() * 0.7; tx[i] = (R() - 0.5) * 0.5; ty[i] = (R() - 0.5) * 0.5;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = x / c, gy = y / c, ix = gx | 0, iy = gy | 0;
    let d1 = 9, d2 = 9, b = 0, bx = 0, by = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((iy + j + n) % n) * n + (ix + i + n) % n, dx = gx - ix - i - px[k], dy = gy - iy - j - py[k], d = dx * dx + dy * dy - size[k];
      if (d < d1) { d2 = d1; d1 = d; b = k; bx = dx; by = dy; } else if (d < d2) d2 = d;
    }
    const e = Math.min(1, (d2 - d1) * 2.6), f = e * e * (3 - 2 * e);
    a[y * S + x] = 0.1 + (tone[b] < 0.2 ? 0 : f * (tone[b] - 0.1 + (bx * (tx[b] - 0.16) + by * (ty[b] - 0.2)) * 0.9));
  }
  return a;
}

// Chiselled stone: every texel takes the plane that wins there (a weighted cell pattern), so the pieces have straight
// edges and different sizes; two scales, the small one as chips on the big planes.
function facets(S, n, seed, tilt, weight) {
  const R = rng(seed), m = n * n, c = S / n;
  const px = new Float32Array(m), py = new Float32Array(m), w = new Float32Array(m), tx = new Float32Array(m), ty = new Float32Array(m), tone = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    px[i] = R(); py[i] = R(); w[i] = R() * weight; tone[i] = R();
    const a = R() * 6.2832, t = tilt * (0.35 + 0.65 * R()); tx[i] = Math.cos(a) * t; ty[i] = Math.sin(a) * t;
  }
  const nx = new Float32Array(S * S), ny = new Float32Array(S * S), tn = new Float32Array(S * S), edge = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = x / c, gy = y / c, ix = gx | 0, iy = gy | 0;
    let d1 = 99, d2 = 99, a = 0, b = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const k = ((iy + j + n) % n) * n + (ix + i + n) % n, dx = gx - ix - i - px[k], dy = gy - iy - j - py[k];
      const d = dx * dx + dy * dy * 1.7 + dx * dy * 0.6 - w[k];
      if (d < d1) { d2 = d1; b = a; d1 = d; a = k; } else if (d < d2) { d2 = d; b = k; }
    }
    const i = y * S + x, e = d2 - d1, q = Math.min(0.5, 0.5 * e * c * 0.35);   // (a texel or so of blend across an edge)
    nx[i] = tx[a] * (0.5 + q) + tx[b] * (0.5 - q); ny[i] = ty[a] * (0.5 + q) + ty[b] * (0.5 - q); tn[i] = tone[a] * (0.5 + q) + tone[b] * (0.5 - q);
    edge[i] = e * ((a * 7 + b * 7) % 5 < 1 ? 0.5 : 2.4);   // (some joints are open cracks, most are thin)
  }
  return { nx, ny, tn, edge };
}

const byte = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : v * 255 + 0.5) | 0;

export function paintGround(small) {
  unit = small ? 0.5 : 1;
  const S = PAINT_SIZE * unit, paint = new Uint8Array(S * S * 4);
  [paintGrass(S), paintEarth(S), paintDrift(S), paintStones(S)].forEach((ch, c) => {
    for (let i = 0; i < S * S; i++) paint[i * 4 + c] = byte(ch[i]);
  });
  const Q = ROCK_SIZE * unit, rock = new Uint8Array(Q * Q * 4), big = facets(Q, 7, 51, 0.62, 0.8), chip = facets(Q, 21, 53, 0.34, 0.7);
  const grain = new Float32Array(Q * Q), mist = new Float32Array(Q * Q), R = rng(59);
  cloud(grain, Q, 9, 0.16, 61); cloud(grain, Q, 80, 0.10, 62);
  for (let i = 0; i < 700; i++) dab(grain, Q, R() * Q, R() * Q, 8 + R() * 22, 2 + R() * 3, 1.1 + (R() - 0.5) * 0.5, (R() - 0.5) * 0.12, 0);
  cloud(mist, Q, 3, 0.5, 63); cloud(mist, Q, 7, 0.3, 64); cloud(mist, Q, 17, 0.2, 65);
  for (let i = 0; i < Q * Q; i++) {
    const c1 = Math.max(0, 1 - big.edge[i] * 9), c2 = Math.max(0, 1 - chip.edge[i] * 7);
    const lip = Math.max(0, 1 - Math.abs(big.edge[i] - 0.2) * 9);
    rock[i * 4] = byte(0.5 + 0.5 * (big.nx[i] + chip.nx[i]));
    rock[i * 4 + 1] = byte(0.5 + 0.5 * (big.ny[i] + chip.ny[i]));
    rock[i * 4 + 2] = byte(0.24 + big.tn[i] * 0.26 + chip.tn[i] * 0.12 + grain[i] + lip * 0.08 - c1 * 0.20 - c2 * 0.04);
    rock[i * 4 + 3] = byte((mist[i] - 0.5) * 1.5 + 0.5);
  }
  return { paint, rock };
}

// the painters' own text: a stored copy of the textures (soil-worker.js) is good as long as this stays the same
export const recipe = () => [PAINT_SIZE, ROCK_SIZE, rng, cloud, dab, stone, paintGrass, paintEarth, paintDrift, paintStones, facets, byte, paintGround].join('');
