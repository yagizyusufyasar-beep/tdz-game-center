// Aevum - the drawn shore line (view only)
// (owner 2026-12-11: "adaların etrafı kötü duruyor") the coast is cut from tiles, so it ran as square steps and
// little cliffs. View only: a copy of the heights is blurred in a narrow band around the waterline, so the shore
// becomes a soft slope and the waterline (where it crosses 0) a rounded curve. Inland and open sea are untouched.
export function coastSmooth(map) {
  const N = map.size, W = N + 1, H0 = map.heights, T = map.tiles, H = Float32Array.from(H0);
  const wet = (tx, tz) => { if (tx < 0 || tz < 0 || tx >= N || tz >= N) return false; const t = T[tz * N + tx]; return t === 3 || t === 4; };
  const band = new Uint8Array(W * W);
  for (let vz = 0; vz < W; vz++) for (let vx = 0; vx < W; vx++) {
    let w = 0, l = 0;
    for (let dz = -3; dz <= 2; dz++) for (let dx = -3; dx <= 2; dx++) { const tx = vx + dx, tz = vz + dz; if (tx < 0 || tz < 0 || tx >= N || tz >= N) continue; if (wet(tx, tz)) w++; else l++; }
    if (w && l) band[vz * W + vx] = 1;
  }
  // a narrow river (land within 4 tiles on two opposite sides) keeps its bed under water, or the rounding fills it in;
  // the outer corners of its stair-stepped banks are still rounded
  const dry = (i, step) => { for (let k = 1; k <= 4; k++) { const j = i + step * k; if (j < 0 || j >= W * W || H0[j] >= 0) return true; } return false; };
  const ways = [1, W, W + 1, W - 1];
  for (let i = 0; i < W * W; i++) {
    if (!band[i] || H0[i] >= 0) continue;
    let wets = 0; for (const s of ways) wets += (H0[i + s] < 0) + (H0[i - s] < 0);
    if (wets >= 5 && ways.some((s) => dry(i, s) && dry(i, -s))) band[i] = 2;
  }
  const tmp = new Float32Array(W * W);
  for (let pass = 0; pass < 4; pass++) {
    tmp.set(H);
    for (let vz = 1; vz < W - 1; vz++) for (let vx = 1; vx < W - 1; vx++) {
      const i = vz * W + vx; if (!band[i]) continue;
      const h = (H[i] * 4 + H[i - 1] + H[i + 1] + H[i - W] + H[i + W]) / 8;
      tmp[i] = band[i] === 2 ? Math.min(h, -0.1) : h;
    }
    H.set(tmp);
  }
  return H;
}
