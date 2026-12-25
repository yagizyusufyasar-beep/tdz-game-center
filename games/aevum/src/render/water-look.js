// Aevum - the water's colours per climate and its one painted, seamless pattern (view only)
import * as THREE from 'three';
import { WAVE, paintWaves } from './water-waves.js';

// bed: the ground seen through clear water; shallow -> mid -> deep: the water itself; bank: what a shore mirrors;
// clear: how far one sees into it (tiles); milk: glacial flour, silt; ice: frozen edges; foam, web: the colours of the foam and of the light on the bed, if not white and gold
const LOOK = {
  temperate: { bed: 0xcda565, shallow: 0x35c9c4, mid: 0x1f97c4, deep: 0x0f5fa6, bank: 0x35603c, clear: 1.5, milk: 0.05 },
  spring: { bed: 0xd2b070, shallow: 0x44d2c6, mid: 0x26a2cc, deep: 0x1668b0, bank: 0x3f7a38, clear: 1.5, milk: 0.05 },
  autumn: { bed: 0xc4935a, shallow: 0x3fb7b4, mid: 0x2788b0, deep: 0x175690, bank: 0x7a5a2c, clear: 1.5, milk: 0.06 },
  winter: { bed: 0x9fb0b0, shallow: 0x62b9cc, mid: 0x2f82b0, deep: 0x1f588e, bank: 0x7d97a4, clear: 1.2, milk: 0.12, ice: 1 },
  arid: { bed: 0xd8b36c, shallow: 0x45c6b4, mid: 0x2796ae, deep: 0x17648f, bank: 0x8a7440, clear: 1.3, milk: 0.12 },
  mediterranean: { bed: 0xe3c488, shallow: 0x3fdcc8, mid: 0x18aac6, deep: 0x0d6cb0, bank: 0x4f6b34, clear: 2.0, milk: 0.02 },
  nordic: { bed: 0x9aa08c, shallow: 0x74cfc4, mid: 0x3c9fb0, deep: 0x1f6690, bank: 0x2c4d3c, clear: 0.9, milk: 0.34 },
  nile: { bed: 0xd4b270, shallow: 0x52c2a6, mid: 0x2b96a2, deep: 0x1a6786, bank: 0x4d7030, clear: 1.1, milk: 0.16 },
  steppe: { bed: 0xcfae70, shallow: 0x4cc4be, mid: 0x2a93b6, deep: 0x185f98, bank: 0x78743c, clear: 1.4, milk: 0.08 },
  danger: { bed: 0x4a2422, shallow: 0x641a24, mid: 0x5e1220, deep: 0x300814, bank: 0x2c1a22, clear: 1.5, milk: 0.06, foam: 'vec3(0.40, 0.07, 0.08)', web: 'vec3(0.07, 0.02, 0.02)' },
};
export const waterLook = (key) => LOOK[key] || LOOK.temperate;

let pixels = null, coming = null;
/** a worker is painting the pattern: a promise of its pixels (nothing: painted here when first needed) */
export function wavesFrom(promise) { coming = Promise.resolve(promise).then((p) => { coming = null; pixels = pixels || p || null; }); }

/** a new texture of the pattern (the pixels are painted once and kept) */
export function* waveTexture() {
  if (!pixels && !coming) pixels = yield* paintWaves();
  const t = new THREE.DataTexture(pixels || new Uint8Array(4), pixels ? WAVE : 1, pixels ? WAVE : 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  if (!pixels) coming.then(() => {
    if (!pixels) { const g = paintWaves(); let s = g.next(); while (!s.done) s = g.next(); pixels = s.value; }
    t.dispose(); t.image = { data: pixels, width: WAVE, height: WAVE }; t.needsUpdate = true;
  });
  return t;
}
