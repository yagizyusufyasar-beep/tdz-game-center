/* Voxel Haven — deterministic noises & random helpers */
(function () {
  'use strict';
  const VH = window.VH = window.VH || {};

  function hashString(str) {
    str = String(str);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2i(x, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }

  function hash3i(x, y, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 2147483647) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  const GRAD3 = new Float32Array([
    1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
    1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
    0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
    1, 1, 1, -1, 1, 1, 1, -1, 1, -1, -1, 1
  ]);

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function lerp(a, b, t) { return a + t * (b - a); }

  class Perlin {
    constructor(seed) {
      const rng = mulberry32((seed | 0) ^ 0x9E3779B9);
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
      }
      this.perm = new Uint8Array(512);
      for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    }

    noise2(x, y) {
      const perm = this.perm;
      let X = Math.floor(x), Y = Math.floor(y);
      x -= X; y -= Y; X &= 255; Y &= 255;
      const u = fade(x), v = fade(y);
      const aa = perm[perm[X] + Y] & 15;
      const ab = perm[perm[X] + Y + 1] & 15;
      const ba = perm[perm[X + 1] + Y] & 15;
      const bb = perm[perm[X + 1] + Y + 1] & 15;
      const g = (h, gx, gy) => GRAD3[h * 3] * gx + GRAD3[h * 3 + 1] * gy;
      const x1 = lerp(g(aa, x, y), g(ba, x - 1, y), u);
      const x2 = lerp(g(ab, x, y - 1), g(bb, x - 1, y - 1), u);
      return lerp(x1, x2, v) * 1.35;
    }

    noise3(x, y, z) {
      const perm = this.perm;
      let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z;
      X &= 255; Y &= 255; Z &= 255;
      const u = fade(x), v = fade(y), w = fade(z);
      const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
      const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
      const g = (h, gx, gy, gz) => {
        const i = (h & 15) * 3;
        return GRAD3[i] * gx + GRAD3[i + 1] * gy + GRAD3[i + 2] * gz;
      };
      const l = (a, b, t) => a + t * (b - a);
      const x1 = l(g(perm[AA] & 15, x, y, z), g(perm[BA] & 15, x - 1, y, z), u);
      const x2 = l(g(perm[AB] & 15, x, y - 1, z), g(perm[BB] & 15, x - 1, y - 1, z), u);
      const x3 = l(g(perm[AA + 1] & 15, x, y, z - 1), g(perm[BA + 1] & 15, x - 1, y, z - 1), u);
      const x4 = l(g(perm[AB + 1] & 15, x, y - 1, z - 1), g(perm[BB + 1] & 15, x - 1, y - 1, z - 1), u);
      return l(l(x1, x2, v), l(x3, x4, v), w) * 1.15;
    }

    fbm2(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
      let amp = 1, freq = 1, sum = 0, norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += this.noise2(x * freq, y * freq) * amp;
        norm += amp;
        amp *= gain; freq *= lacunarity;
      }
      return sum / norm;
    }

    fbm3(x, y, z, octaves = 3, lacunarity = 2.0, gain = 0.5) {
      let amp = 1, freq = 1, sum = 0, norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += this.noise3(x * freq, y * freq, z * freq) * amp;
        norm += amp;
        amp *= gain; freq *= lacunarity;
      }
      return sum / norm;
    }

    ridged2(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
      let amp = 1, freq = 1, sum = 0, norm = 0, prev = 1;
      for (let i = 0; i < octaves; i++) {
        let n = 1 - Math.abs(this.noise2(x * freq, y * freq));
        n *= n;
        sum += n * amp * prev;
        norm += amp;
        prev = Math.min(1, Math.max(0, n * 1.6));
        amp *= gain; freq *= lacunarity;
      }
      return sum / norm;
    }
  }

  function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerpNum(a, b, t) { return a + (b - a) * t; }

  VH.Noise = {
    hashString, mulberry32, hash2i, hash3i, Perlin, smoothstep, clamp, lerp: lerpNum
  };
})();
