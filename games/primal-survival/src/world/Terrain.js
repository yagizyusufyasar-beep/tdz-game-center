// Island terrain, biomes, lakes, rivers and volcano. Ported from the map prototype.
import { SimplexNoise, clamp, smoothstep, lerp, polylineDist } from '../core/Utils.js';

export const HALF = 1536;
export const SIZE = 3072;
export const WATER_LEVEL = 0.25;
export const VOLC = [520, -470];
export const SNOW = [-520, -460];
export const LAKES = [
  { x: 210, z: 180, r: 155, name: 'Mirror Lake' },
  { x: -580, z: 300, r: 125, name: 'Fenwater' },
  { x: 640, z: 380, r: 145, name: 'Jade Basin' },
  { x: -80, z: -80, r: 110, name: 'Highland Tarn' },
];
export const RIVERS = [
  [[210, 180], [140, 420], [40, 650], [20, 880], [15, 1090], [5, 1300], [0, 1420]],
  [[210, 180], [360, 260], [520, 300], [700, 240], [900, 180], [1120, 130], [1280, 80], [1400, 40]],
  [[-520, -460], [-600, -200], [-650, 40], [-700, 260], [-800, 470], [-980, 600], [-1160, 700], [-1320, 760]],
  [[700, -420], [620, -230], [540, -60], [460, 120], [390, 330], [320, 600], [250, 850], [205, 1080], [180, 1280], [170, 1400]],
  [[-80, -80], [-40, -300], [40, -520], [120, -760], [160, -1000], [150, -1200], [140, -1360], [130, -1480]],
];

export const BIOME_IDS = ['beach', 'plains', 'redwood', 'jungle', 'swamp', 'bamboo', 'badlands', 'highlands', 'snow', 'volcano', 'mangrove'];
export const BIOMES = {
  beach: { name: 'Sunlit Shore', color: '#e2d096', mapColor: [226, 208, 150], temp: 26, surface: 'sand', desc: 'Warm sand, driftwood and fearless dodos.', textures: ['coast_sand_01', 'rock_boulder_dry', 'leafy_grass', 'rock_face'], tint: '#e6d6a2' },
  plains: { name: 'Golden Plains', color: '#70a448', mapColor: [112, 164, 72], temp: 24, surface: 'grass', desc: 'Open grassland where herds graze under wide skies.', textures: ['leafy_grass', 'forrest_ground_01', 'brown_mud_02', 'rock_boulder_dry'], tint: '#9fbe6c' },
  redwood: { name: 'Redwood Reach', color: '#2c683e', mapColor: [44, 104, 62], temp: 21, surface: 'forest', desc: 'Cathedral groves of towering redwoods and deep shade.', textures: ['forrest_ground_01', 'leafy_grass', 'brown_mud_02', 'bark_brown_02'], tint: '#6c9a6c' },
  jungle: { name: 'Emerald Jungle', color: '#208042', mapColor: [32, 128, 66], temp: 29, surface: 'grass', desc: 'Steaming, tangled and loud with hidden eyes.', textures: ['leafy_grass', 'forrest_ground_01', 'brown_mud_02', 'rock_face'], tint: '#5fae62' },
  swamp: { name: 'Murkwater Swamp', color: '#485c36', mapColor: [72, 92, 54], temp: 27, surface: 'mud', desc: 'Black water, hanging moss and patient predators.', textures: ['brown_mud_02', 'forrest_ground_01', 'leafy_grass', 'rock_face'], tint: '#8c9a6c' },
  bamboo: { name: 'Whispering Bamboo', color: '#88b056', mapColor: [136, 176, 86], temp: 25, surface: 'grass', desc: 'Green stalks that click and whisper in the wind.', textures: ['leafy_grass', 'forrest_ground_01', 'rock_boulder_dry', 'brown_mud_02'], tint: '#a8c87a' },
  badlands: { name: 'Scorched Badlands', color: '#b07c4c', mapColor: [176, 124, 76], temp: 34, surface: 'rock', desc: 'Sun-blasted mesas and red dust. Bring water.', textures: ['rock_boulder_dry', 'rock_face', 'brown_mud_02', 'coast_sand_01'], tint: '#c99a6c' },
  highlands: { name: 'Mist Highlands', color: '#868c6e', mapColor: [134, 140, 110], temp: 17, surface: 'rock', desc: 'Cold ridges, wind-bent pines and circling flyers.', textures: ['rock_face', 'leafy_grass', 'forrest_ground_01', 'rock_boulder_dry'], tint: '#a8ad94' },
  snow: { name: 'Frostpeak', color: '#e4ecf0', mapColor: [228, 236, 240], temp: -4, surface: 'snow', desc: 'Glacier-carved peaks where mammoths walk.', textures: ['snow_02', 'rock_face', 'rock_boulder_dry', 'forrest_ground_01'], tint: '#eef4f8' },
  volcano: { name: 'Ashen Caldera', color: '#4e403e', mapColor: [78, 64, 62], temp: 46, surface: 'rock', desc: 'The mountain breathes ash and fire. Something ancient sleeps here.', textures: ['rock_face', 'rock_boulder_dry', 'brown_mud_02', 'snow_02'], tint: '#9a7a70' },
  mangrove: { name: 'Tidal Mangroves', color: '#587448', mapColor: [88, 116, 72], temp: 27, surface: 'mud', desc: 'Root-tangled shallows where land and sea trade secrets.', textures: ['brown_mud_02', 'leafy_grass', 'coast_sand_01', 'forrest_ground_01'], tint: '#8fa87a' },
  ocean: { name: 'Open Ocean', color: '#1f5f86', mapColor: [30, 92, 132], temp: 22, surface: 'water', desc: 'Deep blue water. Megalodons patrol below.', textures: ['coast_sand_01', 'brown_mud_02', 'rock_boulder_dry', 'leafy_grass'], tint: '#4f8fae' },
};

const noise = new SimplexNoise(1337);
const fbm = (x, y, oct = 4, lac = 2.0, gain = 0.5) => noise.fbm(x, y, oct, lac, gain);

// Flatten river segments once for faster distance checks.
const RIVER_SEGS = [];
for (const pts of RIVERS) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    RIVER_SEGS.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], minx: Math.min(a[0], b[0]) - 18, maxx: Math.max(a[0], b[0]) + 18, minz: Math.min(a[1], b[1]) - 18, maxz: Math.max(a[1], b[1]) + 18 });
  }
}
function riverInfluence(x, z) {
  let best = 0;
  for (let i = 0; i < RIVER_SEGS.length; i++) {
    const s = RIVER_SEGS[i];
    if (x < s.minx || x > s.maxx || z < s.minz || z > s.maxz) continue;
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
    let t = l2 === 0 ? 0 : ((x - s.ax) * dx + (z - s.az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
    if (d < 16) { const c = smoothstep(16, 4.8, d); if (c > best) best = c; }
  }
  return best;
}

export function rawHeight(x, z) {
  const wx = x + fbm(x * 0.0016 + 11.3, z * 0.0016 - 4.1, 3) * 190;
  const wz = z + fbm(x * 0.0016 - 7.7, z * 0.0016 + 9.2, 3) * 190;
  const ang = Math.atan2(wz, wx);
  let r = Math.sqrt((wx / 1400.0) ** 2 + (wz / 1330.0) ** 2);
  r += 0.065 * Math.sin(ang * 3 + 0.7) + 0.035 * Math.sin(ang * 7 + 2.1) + 0.025 * Math.sin(ang * 11 - 0.4);
  const land = smoothstep(1.03, 0.60, r);
  const base = -42 + land * 80;
  const hills = fbm(x * 0.0022, z * 0.0022, 4) * 0.5 + 0.5;
  let h = base + land * ((hills - 0.40) * 30);
  // NW mountains
  let ridge = 1 - Math.abs(fbm(x * 0.0018 + 3.1, z * 0.0018 - 1.7, 4));
  ridge = ridge ** 2.3;
  const snowMask = Math.exp(-(((x + 520) / 500.0) ** 2 + ((z + 470) / 420.0) ** 2));
  const mtnMask = Math.exp(-(((x + 330) / 720.0) ** 2 + ((z + 520) / 420.0) ** 2));
  h += land * ridge * (22 + 195 * snowMask + 78 * mtnMask);
  // northern highlands band
  const highMask = Math.exp(-(((x - 80) / 680.0) ** 2 + ((z + 760) / 330.0) ** 2));
  h += land * (hills - 0.3) * 62 * highMask;
  // eastern hills
  const eastMask = Math.exp(-(((x - 600) / 360.0) ** 2 + ((z + 100) / 420.0) ** 2));
  h += land * (hills - 0.2) * 30 * eastMask;
  // volcano cone with crater dip
  const d = Math.hypot(x - VOLC[0], z - VOLC[1]);
  if (d < 560) {
    const cone = 245 * Math.max(0, 1 - d / 560) ** 1.35;
    const dip = 72 * Math.exp(-((d / 60.0) ** 2));
    h += cone - dip;
  }
  h += land * fbm(x * 0.012, z * 0.012, 2) * 2.4;
  // lakes
  for (let i = 0; i < LAKES.length; i++) {
    const l = LAKES[i];
    const dd = Math.hypot(x - l.x, z - l.z);
    if (dd < l.r) {
      const c = smoothstep(l.r, l.r * 0.55, dd);
      const target = -3.5 - 9 * (1 - (dd / l.r) ** 2);
      h = Math.min(h, lerp(h, target, c));
    }
  }
  // rivers (not through the volcano)
  if (Math.hypot(x - VOLC[0], z - VOLC[1]) >= 180) {
    const ri = riverInfluence(x, z);
    if (ri > 0) h = Math.min(h, lerp(h, -2.6, ri * 0.96));
  }
  return h;
}

export function heightAt(x, z) { return rawHeight(x, z); }

export function biomeAt(x, z, h = rawHeight(x, z)) {
  if (h < 0.3) return 'ocean';
  const dV = Math.hypot(x - VOLC[0], z - VOLC[1]);
  const dS = Math.hypot(x - SNOW[0], z - SNOW[1]);
  const w = fbm(x * 0.0017 + 40, z * 0.0017 - 20, 3) * 0.5 + 0.5;
  if (dV < 430 && h > 20) return 'volcano';
  if (dV < 640 && h > 12) return 'badlands';
  if (h > 112 || (dS < 350 && h > 46) || (h > 84 && w > 0.48 && z < -150)) return 'snow';
  if (h > 64 || (dS < 560 && h > 30) || (z < -560 && h > 44)) return 'highlands';
  if (h < 6.2) {
    if ((x < -220 && z > 120) || (w > 0.62 && z > 200)) return 'mangrove';
    return 'beach';
  }
  if (x < -140 && z > 40 && h < 50 && (w > 0.38 || Math.hypot(x + 580, z - 300) < 260)) return 'swamp';
  if (x < -60 && z < 330 && z > -700 && h < 90) return 'redwood';
  if (x > 250 && z > 110 && h < 95) return 'bamboo';
  if (x > 40 && z < 260 && z > -350 && x < 620) return 'jungle';
  return 'plains';
}

// Biome for gameplay/ambience: inland water inherits the surrounding land biome.
export function landBiomeAt(x, z, h = rawHeight(x, z)) {
  const b = biomeAt(x, z, h);
  if (b !== 'ocean') return b;
  const r = Math.hypot(x, z);
  if (r > 1320) return 'ocean';
  // Probe outward for the nearest land biome.
  for (let rad = 40; rad <= 320; rad += 40) {
    for (let a = 0; a < 8; a++) {
      const ang = a * Math.PI / 4;
      const hh = rawHeight(x + Math.cos(ang) * rad, z + Math.sin(ang) * rad);
      if (hh > 1.2) return biomeAt(x + Math.cos(ang) * rad, z + Math.sin(ang) * rad, hh);
    }
  }
  return 'beach';
}

export function slopeAt(x, z, step = 2.5) {
  const h = rawHeight(x, z);
  const hx = rawHeight(x + step, z), hz = rawHeight(x, z + step);
  return Math.hypot(hx - h, hz - h) / step;
}
export function normalAt(x, z, step = 2.0) {
  const h = rawHeight(x, z);
  const hx = rawHeight(x + step, z), hz = rawHeight(x, z + step);
  const nx = -(hx - h) / step, nz = -(hz - h) / step;
  const len = Math.hypot(nx, 1, nz);
  return { x: nx / len, y: 1 / len, z: nz / len };
}
export function isWater(x, z) { return rawHeight(x, z) < WATER_LEVEL - 0.05; }
export function waterDepth(x, z) { return Math.max(0, WATER_LEVEL - rawHeight(x, z)); }

// Find a dry, reasonably flat spot near a hint position.
export function findLandNear(x, z, opts = {}) {
  const { minH = 2.5, maxH = 999, maxSlope = 99, radius = 420, step = 24, preferBiome = null, avoid = null } = opts;
  let best = null, bestScore = 1e9;
  const test = (px, pz) => {
    if (Math.abs(px) > HALF - 60 || Math.abs(pz) > HALF - 60) return;
    const h = rawHeight(px, pz);
    if (h < minH || h > maxH) return;
    const sl = slopeAt(px, pz, 4);
    if (sl > maxSlope) return;
    const b = biomeAt(px, pz, h);
    if (preferBiome && b !== preferBiome) return;
    if (avoid && avoid(px, pz, h, b)) return;
    const d = Math.hypot(px - x, pz - z);
    const score = d + sl * 40 + (b === 'ocean' ? 500 : 0);
    if (score < bestScore) { bestScore = score; best = { x: px, z: pz, y: h, biome: b }; }
  };
  test(x, z);
  if (best) return best;
  for (let rad = step; rad <= radius; rad += step) {
    const n = Math.max(8, Math.floor(rad / step) * 4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rad * 0.13;
      test(x + Math.cos(a) * rad, z + Math.sin(a) * rad);
    }
    if (best) break;
  }
  return best || { x, z, y: Math.max(1, rawHeight(x, z)), biome: biomeAt(x, z) };
}

export function nearestWater(x, z, maxR = 300) {
  for (let r = 12; r <= maxR; r += 12) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (rawHeight(px, pz) < WATER_LEVEL - 0.6) return { x: px, z: pz, dist: r };
    }
  }
  return null;
}

export function ambientTemperature(x, z, h, biome, hour = 12, weather = 'clear') {
  const base = (BIOMES[biome] || BIOMES.plains).temp;
  const diurnal = Math.sin(((hour - 9) / 24) * Math.PI * 2) * 6.5;
  const alt = -Math.max(0, h - 20) * 0.055;
  const w = weather === 'rain' ? -4 : weather === 'storm' ? -6 : weather === 'fog' ? -2 : weather === 'ash' ? 4 : 0;
  return base + diurnal + alt + w;
}

export const Terrain = {
  HALF, SIZE, WATER_LEVEL, VOLC, SNOW, LAKES, RIVERS, BIOMES, BIOME_IDS,
  heightAt, rawHeight, biomeAt, landBiomeAt, slopeAt, normalAt, isWater, waterDepth, findLandNear, nearestWater, ambientTemperature,
};
