// Aevum - the ground's layers as numbers (no three.js here: a worker fills them for the menu village)
import { GROUND, LAYERS, recipe as colours } from './ground-palette.js';

const linear = (c) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));   // (THREE.Color.setHex)

// The vertex attributes of `count` vertices, filled one by one from the weights of ground-map.js. The colour is the
// layers mixed: what 'low' and the fallback materials of an old graphics driver draw. Its alpha is the hollow shade.
export class Layers {
  // made: the four arrays, filled already
  constructor(count, climate, made) {
    const K = GROUND[climate] || GROUND.temperate;
    if (made) { this.dry = made.dry; this.a = made.a; this.b = made.b; this.col = made.col; }
    else { this.dry = new Float32Array(count); this.a = new Uint8Array(count * 4); this.b = new Uint8Array(count * 4); this.col = new Uint16Array(count * 4); }
    this.pal = LAYERS.map((l) => { const m = [0, 0, 0]; [0.25, 0.5, 0.25].forEach((w, i) => { const h = K[l][i]; m[0] += linear((h >> 16 & 255) / 255) * w; m[1] += linear((h >> 8 & 255) / 255) * w; m[2] += linear((h & 255) / 255) * w; }); return m; });
    this.w = new Float32Array(10);
  }
  get made() { return { dry: this.dry, a: this.a, b: this.b, col: this.col }; }
  set(i, w) {
    const A = this.a, B = this.b, j = i * 4;
    this.dry[i] = w[0];
    for (let k = 0; k < 4; k++) { A[j + k] = w[1 + k] * 255 + 0.5; B[j + k] = w[5 + k] * 255 + 0.5; }
    this.mix(i);
  }
  // take the first tiles outside from the map's own edge (k = 1: exactly the edge)
  blend(i, from, k0, k) {
    const mixTo = (arr, src, n) => { for (let q = 0; q < n; q++) { const a = i * n + q; arr[a] = arr[a] + (src[k0 * n + q] - arr[a]) * k; } };
    mixTo(this.dry, from.dry, 1); mixTo(this.a, from.a, 4); mixTo(this.b, from.b, 4); mixTo(this.col, from.col, 4);
  }
  mix(i) {
    const P = this.pal, A = this.a, B = this.b, j = i * 4, C = this.col;
    const cut = (v) => { const t = Math.min(1, Math.max(0, (v - 0.3) / 0.4)); return t * t * (3 - 2 * t); };
    let r = P[0][0], g = P[0][1], b = P[0][2];
    const lay = (l, k) => { if (k <= 0) return; const q = P[l]; r += (q[0] - r) * k; g += (q[1] - g) * k; b += (q[2] - b) * k; };
    lay(1, cut(B[j] / 255)); lay(2, cut(B[j + 1] / 255)); lay(3, cut(B[j + 2] / 255)); lay(4, cut(this.dry[i]));
    lay(5, cut(A[j] / 255)); lay(6, cut(A[j + 1] / 255) * 0.5); lay(7, cut(A[j + 2] / 255)); lay(8, cut(A[j + 3] / 255));
    C[j] = r * 65535; C[j + 1] = g * 65535; C[j + 2] = b * 65535;
  }
  hollow(i, v) { this.col[i * 4 + 3] = v * 65535; }
}
// everything above that shapes the result: what was kept for the next visit is only good for the code that made it (world-ahead.js)
export const recipe = () => [colours(), linear, Layers].join('');
