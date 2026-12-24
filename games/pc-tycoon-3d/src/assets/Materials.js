import * as THREE from 'three';
import {
  getAsphaltTexture,
  getBoxLabelTexture,
  getDeskMatTexture,
  getEntranceMatTexture,
  getFrontDecalTexture,
  getMonitorScreenTexture,
  getPegboardTexture,
  getPlasterTexture,
  getPosterTexture,
  getRugTexture,
  getSidewalkTexture,
  getSignTexture,
  getWoodFloorTexture,
} from './Textures.js';

/**
 * Paylaşılan malzeme paleti.
 * Tüm dünya nesneleri aynı malzeme örneklerini kullanır; bu da Three.js'in
 * materyal derleme ve draw-call maliyetini önemli ölçüde düşürür.
 */

function standard(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.05,
    flatShading: true,
    ...options,
  });
}

function glow(color, emissive, intensity = 2.0, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.0,
    ...options,
  });
}

const posterMaterials = new Map();
const boxLabelMaterials = new Map();

const BOX_COLORS = {
  vortex: 0x0d3350,
  fusion: 0x6b3411,
  hyperRam: 0x4e1a3d,
  hyperSSD: 0x104434,
  titan: 0x4a3e0b,
  aero: 0x33205a,
};

export const MATERIALS = {
  /* Yapı */
  floor: standard(0xffffff, { map: getWoodFloorTexture(), roughness: 0.7, metalness: 0.02, flatShading: false }),
  wallLight: standard(0xd9d1c3, { map: getPlasterTexture(), roughness: 0.94, metalness: 0.0, flatShading: false }),
  wallAccent: standard(0x25384a, { map: getPlasterTexture(), roughness: 0.9, metalness: 0.02, flatShading: false }),
  wallTrim: standard(0x131c26, { roughness: 0.7, metalness: 0.15 }),
  ceiling: standard(0x121a23, { roughness: 0.92, metalness: 0.02, flatShading: false }),
  beam: standard(0x1d242e, { roughness: 0.78, metalness: 0.25 }),
  skylight: standard(0xd4e8ff, { emissive: 0xb9d9ff, emissiveIntensity: 1.35, roughness: 0.5, flatShading: false }),
  facade: standard(0x16212e, { roughness: 0.72, metalness: 0.15 }),
  windowFrame: standard(0x151c25, { roughness: 0.45, metalness: 0.65 }),
  sill: standard(0x19232f, { roughness: 0.65, metalness: 0.12 }),

  /* Ahşap ve kumaş */
  woodTop: standard(0xb17a4b, { roughness: 0.62, metalness: 0.03, flatShading: false }),
  woodOak: standard(0x9b6b43, { roughness: 0.72 }),
  woodDark: standard(0x553826, { roughness: 0.75 }),
  woodLight: standard(0xc99c6b, { roughness: 0.68, flatShading: false }),
  slatWood: standard(0x8f5f3d, { roughness: 0.78 }),
  sofa: standard(0x2a5b67, { roughness: 0.92 }),
  sofaLight: standard(0x376f7c, { roughness: 0.92 }),
  creamFabric: standard(0xe6dcc9, { roughness: 0.95 }),
  orangeFabric: standard(0xe27f41, { roughness: 0.92 }),
  navyFabric: standard(0x24384c, { roughness: 0.92 }),

  /* Metal ve plastik */
  metalDark: standard(0x1c222b, { roughness: 0.5, metalness: 0.65 }),
  metalMid: standard(0x3a4554, { roughness: 0.46, metalness: 0.7 }),
  metalLight: standard(0xb8c2cc, { roughness: 0.34, metalness: 0.78 }),
  aluminum: standard(0xc2ccd6, { roughness: 0.36, metalness: 0.82 }),
  copper: standard(0xb87333, { roughness: 0.32, metalness: 0.85 }),
  gold: standard(0xd7a84a, { roughness: 0.35, metalness: 0.8 }),
  blackMatte: standard(0x0d1117, { roughness: 0.84, metalness: 0.1 }),
  blackGloss: standard(0x0a0e14, { roughness: 0.24, metalness: 0.35 }),
  rubber: standard(0x101317, { roughness: 0.96, metalness: 0.0 }),
  whitePlastic: standard(0xe9e7e1, { roughness: 0.68 }),
  creamPlastic: standard(0xe4dac6, { roughness: 0.72 }),
  orange: standard(0xf07f3c, { roughness: 0.62 }),
  orangeDark: standard(0xb85224, { roughness: 0.7 }),
  cyan: standard(0x28b8d8, { roughness: 0.55 }),
  cyanDark: standard(0x126a80, { roughness: 0.6 }),
  yellow: standard(0xf2c14e, { roughness: 0.62 }),
  red: standard(0xd5534a, { roughness: 0.62 }),
  pcbGreen: standard(0x123328, { roughness: 0.65, metalness: 0.15 }),
  pcbDark: standard(0x0d1b20, { roughness: 0.6, metalness: 0.2 }),

  /* Camlar */
  glassStorefront: new THREE.MeshStandardMaterial({
    color: 0x9ac8e8,
    transparent: true,
    opacity: 0.11,
    roughness: 0.05,
    metalness: 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  glassPC: new THREE.MeshStandardMaterial({
    color: 0x9bd8ff,
    transparent: true,
    opacity: 0.13,
    roughness: 0.04,
    metalness: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  glassDark: new THREE.MeshStandardMaterial({
    color: 0x0a1622,
    transparent: true,
    opacity: 0.34,
    roughness: 0.18,
    metalness: 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),

  /* Işıklı yüzeyler */
  screen: new THREE.MeshStandardMaterial({
    map: getMonitorScreenTexture(),
    emissive: 0xffffff,
    emissiveMap: getMonitorScreenTexture(),
    emissiveIntensity: 1.05,
    roughness: 0.24,
    metalness: 0.0,
  }),
  sign: new THREE.MeshStandardMaterial({
    map: getSignTexture(),
    emissive: 0xffffff,
    emissiveMap: getSignTexture(),
    emissiveIntensity: 0.85,
    roughness: 0.42,
    metalness: 0.1,
  }),
  frontDecal: new THREE.MeshStandardMaterial({
    map: getFrontDecalTexture(),
    emissive: 0xffffff,
    emissiveMap: getFrontDecalTexture(),
    emissiveIntensity: 0.75,
    transparent: true,
    depthWrite: false,
    roughness: 0.4,
    side: THREE.DoubleSide,
  }),
  pegboard: standard(0xffffff, { map: getPegboardTexture(), roughness: 0.82, metalness: 0.2 }),
  deskMat: standard(0xffffff, { map: getDeskMatTexture(), roughness: 0.86 }),
  entranceMat: standard(0xffffff, { map: getEntranceMatTexture(), roughness: 0.96 }),
  rug: standard(0xffffff, { map: getRugTexture(), roughness: 0.97 }),
  pendantGlow: glow(0x33261a, 0xffd7a3, 2.4),
  ledWarm: glow(0x33261a, 0xffd39a, 1.7),
  ledCool: glow(0x14262e, 0x8fdcff, 1.8),
  emissiveCyan: glow(0x062a33, 0x35d6ff, 2.3),
  emissiveOrange: glow(0x33170a, 0xff8a3d, 2.3),
  emissiveWarm: glow(0x2f2112, 0xffc27a, 2.0),
  emissiveGreen: glow(0x062a1c, 0x4fe092, 2.0),
  emissiveWhite: glow(0x2a2f36, 0xf3f7ff, 1.8),

  /* Dış mekân */
  sidewalk: standard(0xffffff, { map: getSidewalkTexture(), roughness: 0.92, flatShading: false }),
  asphalt: standard(0xffffff, { map: getAsphaltTexture(), roughness: 0.94, flatShading: false }),
  curb: standard(0xa5a39b, { roughness: 0.9 }),
  roadLine: standard(0xe7dcc2, { roughness: 0.85 }),
  grass: standard(0x5f8a55, { roughness: 0.95 }),
  treeTrunk: standard(0x5d4433, { roughness: 0.92 }),
  treeLeafA: standard(0x3f8059, { roughness: 0.9 }),
  treeLeafB: standard(0x4f9965, { roughness: 0.9 }),
  treeLeafC: standard(0x2f6b4d, { roughness: 0.9 }),

  /* Bitkiler */
  leafA: standard(0x3d8d5b, { roughness: 0.86, side: THREE.DoubleSide }),
  leafB: standard(0x2c6f4d, { roughness: 0.86, side: THREE.DoubleSide }),
  leafC: standard(0x63ad70, { roughness: 0.86, side: THREE.DoubleSide }),
  leafD: standard(0x7a9b58, { roughness: 0.86, side: THREE.DoubleSide }),
  potCream: standard(0xdcd4c6, { roughness: 0.8 }),
  potCharcoal: standard(0x2b323b, { roughness: 0.8 }),
  potTerracotta: standard(0xb9643f, { roughness: 0.84 }),
  soil: standard(0x3a2c20, { roughness: 0.98 }),

  /* Küçük eşyalar */
  ceramic: standard(0xf0ede7, { roughness: 0.42, metalness: 0.02 }),
  coffee: standard(0x3a2114, { roughness: 0.35 }),
  cardboard: standard(0xb98a5c, { roughness: 0.9 }),
  cardboardLight: standard(0xd0aa7e, { roughness: 0.92 }),
  paper: standard(0xf0ede6, { roughness: 0.9 }),
  tape: standard(0xd9c39c, { roughness: 0.8 }),
};

/* ------------------------------------------------------------------ */
/* Poster, etiket ve kutu malzemeleri (tembel önbellek)                */
/* ------------------------------------------------------------------ */

export function getPosterMaterial(kind) {
  let material = posterMaterials.get(kind);
  if (!material) {
    const map = getPosterTexture(kind);
    material = new THREE.MeshStandardMaterial({
      map,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: 0.16,
      roughness: 0.58,
      metalness: 0.02,
    });
    posterMaterials.set(kind, material);
  }
  return material;
}

export function getBoxLabelMaterial(key) {
  let material = boxLabelMaterials.get(key);
  if (!material) {
    const map = getBoxLabelTexture(key);
    material = new THREE.MeshStandardMaterial({
      map,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: 0.12,
      roughness: 0.68,
      metalness: 0.02,
    });
    boxLabelMaterials.set(key, material);
  }
  return material;
}

export function getBoxBodyMaterial(key) {
  return standard(BOX_COLORS[key] ?? 0x363c46, { roughness: 0.8, metalness: 0.05 });
}

/** Materyal önbelleğinde olmayan, tek seferlik malzeme üretmek için. */
export function createStandard(color, options = {}) {
  return standard(color, options);
}

export function createGlow(color, emissive, intensity = 2.0, options = {}) {
  return glow(color, emissive, intensity, options);
}
