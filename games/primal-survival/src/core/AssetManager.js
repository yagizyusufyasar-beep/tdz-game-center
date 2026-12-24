import * as THREE from 'three';
import { settings } from './Settings.js';
import { RNG, TAU } from './Utils.js';
const NAMES = ['grass', 'forest', 'sand', 'mud', 'rock', 'snow', 'bark', 'boulder'];
// Loads CC0 ground/bark textures and paints the foliage, scale and particle textures at runtime.
export class AssetManager {
  constructor() { this.tex = {}; this.cache = new Map(); }
  async load(onProgress) {
    const inl = globalThis.__PRIMAL_ASSETS__ || {}; let n = 0; const loader = new THREE.TextureLoader();
    await Promise.all(NAMES.map(async k => {
      const url = inl[k] || new URL(`../../assets/textures/${k}.jpg`, import.meta.url).href;
      let t; try { t = await loader.loadAsync(url); } catch (e) { console.warn('Texture missing, using fallback:', k); t = this.solid('#8a8070'); }
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = settings.gfx.aniso; this.tex[k] = t; onProgress?.(++n / NAMES.length);
    }));
    this.tex.scales = this.makeScales(); this.tex.noise = this.makeNoise(); this.tex.leaf = this.makeLeaf('broad'); this.tex.needle = this.makeLeaf('needle'); this.tex.frond = this.makeLeaf('frond'); this.tex.fern = this.makeLeaf('fern'); this.tex.soft = this.makeSoft();
  }
  canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  solid(col) { const [c, g] = this.canvas(4); g.fillStyle = col; g.fillRect(0, 0, 4, 4); return new THREE.CanvasTexture(c); }
  finish(c, srgb = true, repeat = false) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
  makeScales() { // tileable Voronoi height map used as reptile skin bump
    const S = 128, N = 9, r = new RNG(5), pts = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) pts.push([(i + .5 + r.range(-.36, .36)) / N * S, (j + .5 + (i % 2 ? .25 : -.25) + r.range(-.3, .3)) / N * S]);
    const [c, g] = this.canvas(S), im = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let a = 1e9, b = 1e9; for (const p of pts) { let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); if (dx > S / 2) dx = S - dx; if (dy > S / 2) dy = S - dy; const d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      const v = Math.min(1, (b - a) / 6) * 215 + r.range(0, 40), i = (y * S + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); return this.finish(c, false, true);
  }
  makeNoise() { // 4 channel tileable value noise
    const S = 256, r = new RNG(77), ch = [];
    for (let k = 0; k < 4; k++) { const out = new Float32Array(S * S); let amp = .5; for (let o = 0; o < 5; o++) { const n = (4 << o) * (k > 1 ? 2 : 1), gr = Float32Array.from({ length: n * n }, () => r.next()); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const fx = x / S * n, fy = y / S * n, xi = Math.floor(fx), yi = Math.floor(fy); let u = fx - xi, v = fy - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const x1 = (xi + 1) % n, y1 = (yi + 1) % n; out[y * S + x] += amp * ((gr[yi * n + xi] * (1 - u) + gr[yi * n + x1] * u) * (1 - v) + (gr[y1 * n + xi] * (1 - u) + gr[y1 * n + x1] * u) * v); } amp *= .5; } ch.push(out); }
    const d = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = Math.min(255, ch[k][i] * 262);
    const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  makeLeaf(kind) {
    const S = 256, [c, g] = this.canvas(S), r = new RNG(kind.length * 31); g.clearRect(0, 0, S, S);
    const leaf = (x, y, a, l, w, col) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w, -l * .45, 0, -l); g.quadraticCurveTo(-w, -l * .45, 0, 0); g.fill(); g.strokeStyle = 'rgba(20,30,8,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * .9); g.stroke(); g.restore(); };
    const green = (b = 0) => { const v = r.range(.62, 1) + b; return `rgb(${150 * v | 0},${180 * v | 0},${100 * v | 0})`; };
    if (kind === 'broad') for (let i = 0; i < 95; i++) { const a = r.next() * TAU, d = Math.sqrt(r.next()) * 90; leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, a + Math.PI / 2 + r.range(-.8, .8), r.range(26, 46), r.range(10, 17), green(i / 95 * .3 - .2)); }
    if (kind === 'needle') { g.strokeStyle = '#4b3a26'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 14); g.stroke(); for (let y = 240; y > 14; y -= 13) { const L = 26 + (y / 256) * 88; for (const s of [-1, 1]) { g.strokeStyle = '#4b3a26'; g.lineWidth = 2; g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * L, y - 30); g.stroke(); for (let t = .06; t < 1.02; t += .055) { const px = 128 + s * L * t, py = y - 30 * t; for (const q of [-1, 1]) { g.strokeStyle = green(-.05); g.lineWidth = 2.1; g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * 9, py + q * 11 - 5); g.stroke(); } } } } }
    if (kind === 'frond' || kind === 'fern') { const f = kind === 'fern'; g.strokeStyle = '#6d7a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 6); g.stroke(); for (let y = 246; y > 8; y -= f ? 11 : 8) { const t = 1 - y / 256, L = (f ? 100 : 118) * Math.sin(Math.min(1, t * 1.25 + .22) * Math.PI * .93) + 12; for (const s of [-1, 1]) leaf(128, y, s * (f ? 1.22 : .95), L, f ? 9 : 7, green()); } }
    // bleed colour into transparent pixels so mip-maps have no dark fringe
    const im = g.getImageData(0, 0, S, S), d = im.data; let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    const dt = new Uint8Array(d.length); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = ((S - 1 - y) * S + x) * 4; const a = d[i + 3]; if (a < 40) { dt[j] = R / n; dt[j + 1] = G / n; dt[j + 2] = B / n; } else { dt[j] = d[i]; dt[j + 1] = d[i + 1]; dt[j + 2] = d[i + 2]; } dt[j + 3] = a; }
    const t = new THREE.DataTexture(dt, S, S); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  makeSoft() { const [c, g] = this.canvas(64), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.4, 'rgba(255,255,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return this.finish(c); }
}
