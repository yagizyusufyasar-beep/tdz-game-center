// Aevum - paints the water's seamless pattern (no three.js here: a worker runs it during the first load)
export const WAVE = 256;
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// red, green: the slope of a choppy surface; blue: the bright web sunlight draws on the bed; alpha: soft blots
// (the painter's own text: a stored copy of the picture is good as long as this stays the same)
export const recipe = () => [WAVE, rng, paintWaves].join('');

export function* paintWaves() {
  const S = WAVE, n = S * S, out = new Uint8Array(n * 4), rand = rng(7), TAU = Math.PI * 2;
  const sx = new Float32Array(n), sz = new Float32Array(n), wave = new Float32Array(S);
  for (let k = 0; k < 30; k++) {
    if (k % 6 === 0) yield;
    const len = 2 + Math.floor(Math.pow(rand(), 1.4) * 15), a = (rand() - 0.5) * 2.5 + (k % 5 === 0 ? 1.4 : 0), kx = Math.round(Math.cos(a) * len), kz = Math.round(Math.sin(a) * len), l = Math.hypot(kx, kz);
    if (!l) continue;
    const ph = rand() * TAU, amp = Math.pow(l, -0.45) / l;
    // (crests a little sharper than troughs)
    for (let i = 0; i < S; i++) { const p = (i / S) * TAU + ph; wave[i] = (Math.cos(p) + 0.35 * Math.cos(2 * p + 0.4)) * amp; }
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) { const v = wave[(((kx * x + kz * z) % S) + S) % S]; sx[z * S + x] += v * kx; sz[z * S + x] += v * kz; }
  }
  let sum = 0; for (let i = 0; i < n; i++) sum += sx[i] * sx[i] + sz[i] * sz[i];
  const nk = 0.3 / Math.sqrt(sum / n / 2);
  // the web: the borders between scattered cells, bent
  const C = 8, px = new Float32Array(C * C), pz = new Float32Array(C * C);
  for (let i = 0; i < C * C; i++) { px[i] = 0.12 + rand() * 0.76; pz[i] = 0.12 + rand() * 0.76; }
  const web = new Float32Array(n);
  for (let z = 0; z < S; z++) {
    if (z % 32 === 0) yield;
    for (let x = 0; x < S; x++) {
      const u = x / S, v = z / S;
      const qx = (u + 0.022 * Math.sin(TAU * (3 * v + 0.1)) + 0.012 * Math.sin(TAU * (7 * v + 2 * u)) + 2) * C, qz = (v + 0.022 * Math.sin(TAU * (3 * u + 0.6)) + 0.012 * Math.sin(TAU * (6 * u - 3 * v)) + 2) * C;
      const cx = Math.floor(qx), cz = Math.floor(qz); let a = 9, b = 9;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const i = ((cz + dz) % C) * C + ((cx + dx) % C), d = Math.hypot(cx + dx + px[i] - qx, cz + dz + pz[i] - qz);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      const e = Math.max(0, 1 - (b - a) / 0.42); web[z * S + x] = e * e * (0.55 + 0.45 * e);
    }
  }
  yield;
  // blots: four sizes of smooth noise, spread evenly over 0..1
  const blot = new Float32Array(n);
  for (const [G, amp] of [[4, 1], [8, 0.6], [16, 0.38], [32, 0.2]]) {
    const g = Float32Array.from({ length: G * G }, rand);
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const qx = (x / S) * G, qz = (z / S) * G, xi = qx | 0, zi = qz | 0; let fx = qx - xi, fz = qz - zi; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
      const x1 = (xi + 1) % G, z1 = ((zi + 1) % G) * G, z0 = zi * G;
      blot[z * S + x] += amp * ((g[z0 + xi] * (1 - fx) + g[z0 + x1] * fx) * (1 - fz) + (g[z1 + xi] * (1 - fx) + g[z1 + x1] * fx) * fz);
    }
  }
  const sorted = Float32Array.from(blot).sort(), rank = (v) => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < v) a = m + 1; else b = m; } return a / n; };
  yield;
  const table = new Uint8Array(1024), lo = sorted[0], hi = sorted[n - 1];
  for (let i = 0; i < 1024; i++) table[i] = rank(lo + (hi - lo) * i / 1023) * 255;
  for (let i = 0; i < n; i++) {
    out[i * 4] = Math.max(0, Math.min(255, (sx[i] * nk * 0.5 + 0.5) * 255));
    out[i * 4 + 1] = Math.max(0, Math.min(255, (sz[i] * nk * 0.5 + 0.5) * 255));
    out[i * 4 + 2] = web[i] * 255;
    out[i * 4 + 3] = table[((blot[i] - lo) / (hi - lo) * 1023) | 0];
  }
  return out;
}
