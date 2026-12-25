// Aevum - world renderer: terrain, water, trees, decor, sky, lights, fog of war, camera
import { CPU2D } from './cpu2d.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coastSmooth } from './coast.js';
import { GroundMap, groundInput } from './ground-map.js';
import { hash2, vnoise, outerHeight, outerData, terrainData } from './terrain-data.js';
import { groundTextures, groundMaterial, GroundLayers } from './ground-material.js';
import { sunShadows } from './sun-shadow.js';
import { FowSoft } from './fow-soft.js';
import { Fx, leafBurstKind } from './fx.js';
import { EntityView as BoxView, matchSamples } from './entities.js';
import { siteSamples } from './construction.js';
import { HerdView, soldierSamples } from './suru/suru-view.js';
import { repaint as repaintUnits } from './isci/dosya.js';
const EntityView = /[?&]eski\b/.test(location.search) ? BoxView : HerdView;   // (trial: ?eski shows the old units and animals)
import { kingPosition } from './king-position.js';
import { WorldBatches, Scenery } from './world-batches.js';
import { Floaters } from './floaters.js';
import { OrderLines } from './orderlines.js';
import { buildTownCentreInterior } from './interior.js';
import { PLAYER_COLORS, BUILDINGS } from '../data.js';
import { loadTrees, treeVersion, treeGeo, glbWarm } from './glb-models.js';
import { Warmer } from './warm.js';
import { Landmarks, landmarkSamples } from './landmarks.js';
import { Living } from './living.js';
import { Embers } from './embers.js';
import { treeShapes, treeTints, outerTrees, outerTuft, floraMaterial, growPlants, growLeaves, plantKinds } from './flora.js';
import { Sharpness, sharpMemory } from './sharpness.js';
import { askLand, landWorker } from './outer-land.js';
import { Mood, hourOf, sunVector, paintTone } from './mood.js';
import { buildWater } from './water.js';

// The light: a warm sun and a cool blue-violet sky that fills the shadows. The hour of the match (mood.js) gives the
// sun's place and colour; climate (atmo) and age lean it a little. A lower sun shines harder, so flat ground stays as bright.
const EXPOSURE = 1.04;
const SUN_BASE = 3.7;
const SUN_COLOR = new THREE.Color(0xfff2d6);
const SKY_FILL = 0xb8c5ec, GROUND_FILL = 0xb3a48f, FILL_INTENSITY = 1.72;
const HORIZON = 0xa4d2ea, ZENITH = 0x3f9ae6;
const HAZE = new THREE.Color(HORIZON), SKY_BLUE = new THREE.Color(ZENITH);
const FOG_SCALE = 1.48, FOG_DENSITY = 0.0034 * FOG_SCALE;
// Distance haze (owner 2026-12-14: "tüm haritayı cam gibi net görebiliyoruz, uzaklar biraz daha puslu olmalı" and
// "uzakları işlemesin"): a linear fog (three's smoothstep from near to far) that starts a little past the spot the
// camera looks at and ends in the fog's own colour. The camera's far plane sits at its end, so nothing past it is drawn
// (terrain chunks, batches and units beyond it are culled), and the sky below the horizon shows that same colour, so
// there is no line where the land stops. Fog of war and the dark past a script map's edge lie under the haze.
// The range follows the zoom (HAZE_NEAR x the camera distance, then HAZE_SPAN or HAZE_SPAN_K x it); the close tilted
// view and King Mode look much further (HAZE_LOW_*); a denser climate / age (its fog value) brings it closer.
const HAZE_NEAR = 1.3, HAZE_SPAN = 80, HAZE_SPAN_K = 1.7, HAZE_LOW_NEAR = 60, HAZE_LOW_FAR = 260;
const FOG_REF = 0.0037 * FOG_SCALE * 1.15;   // (the stone-age fog of the base climate: the ranges above are for it)
// Climates (view only: the simulation never sees them). cfg.climate picks one; 'random' / missing is resolved
// from the map seed, so every client of a match sees the same. Colours are hex; atmo tints the age skies.
export const CLIMATES = {
  // (owner 2026-12-11, style trial after his reference picture) warm painterly look: olive greens broken by big
  // ochre-orange patches, warm pines, clear afternoon light with cool teal shadows and a minty haze
  temperate: { name: 'Ilıman', grass: 0x737f46, forest: 0x405f45, grass2: 0x9a994e, grass3: 0x526d46, dry: 0xc98544, dryAt: 0.46, dryK: 6, dryEdge: 0.4, sand: 0xe0c48a,
    leaf: [0x759449, 0x96a652, 0x547947, 0xaeb465], pine: [0x2f6b3a, 0x3a7a44, 0x285c38, 0x44804a], blade: [0x889c50, 0xa7b35f, 0x748d48, 0xbabb70],
    flowers: [0xffffff, 0xffd84a, 0xff7a8a, 0xb48cff, 0xff9a3a], flowerMul: 1, hill: [0x737f46, 0x9a994e, 0x526d46], atmo: { h: 0xc8e2d0, z: 0x5fb3c6, s: 0xfff4e6, mix: 0.75 }, fog: 1.15,
    deep: 0x14507a, shallow: 0x4fc0c8, mm: [[79, 125, 58], [47, 90, 44]] },
  spring: { name: 'İlkbahar', grass: 0x6fb83e, forest: 0x4a8a34, grass2: 0x8fd052, grass3: 0x58a63a, dry: 0x9fbf55, sand: 0xdccb92,
    leaf: [0x7cc04a, 0xf2a6c6, 0x98d058, 0xf7d0e0], pine: [0x2f6b3a, 0x3a7a44, 0x2d6a3e, 0x44804a], blade: [0x86c84a, 0xa4d658, 0x6cb440, 0xbcd862],
    flowers: [0xffffff, 0xffe066, 0xff8aa8, 0xc49cff, 0xff6fa8, 0xfff2a0], flowerMul: 2.2, hill: [0x72b043, 0x96c955, 0x57903a], atmo: { h: 0xd4e8f4, mix: 0.35 }, fog: 0.9,
    deep: 0x16587e, shallow: 0x58c8cc, mm: [[86, 140, 62], [54, 104, 48]] },
  autumn: { name: 'Sonbahar', grass: 0x8f9a3e, forest: 0x6a6a32, grass2: 0xb0a24c, grass3: 0x76843a, dry: 0xc0a050, sand: 0xd8c288,
    leaf: [0xd4762c, 0xc4482a, 0xe2a83a, 0xb86a2a], pine: [0x34613a, 0x3d6a40, 0x2c5636, 0x4a7446], blade: [0xa8a048, 0xc0a850, 0x8c9440, 0xd0b058],
    flowers: [0xffb040, 0xe8702a, 0xf0d060], flowerMul: 0.6, hill: [0x93963f, 0xb3a24c, 0x6f7a36], atmo: { h: 0xe8d2b4, z: 0x5a86b8, s: 0xffd6a2, mix: 0.55 }, fog: 1.1,
    deep: 0x1d4c6a, shallow: 0x5aa6aa, mm: [[128, 128, 60], [96, 92, 48]] },
  winter: { name: 'Kış', grass: 0xe6edf1, forest: 0xc9d5d8, grass2: 0xf5f9fc, grass3: 0xd2dde2, dry: 0xb8c4bc, sand: 0xd8dcd6, snowy: true,
    leaf: [0xc8d2cf, 0xa9b5ad, 0xdbe3e0, 0x8f9a8c], pine: [0x2f5844, 0x3a6650, 0x2a4e3e, 0x46705a], blade: [0xb9c6c2, 0xcfd9d6, 0xa4b2aa, 0xe2e9e8],
    flowers: [0xffffff], flowerMul: 0, hill: [0xe1e9ee, 0xf3f7fa, 0xc5d1d6], atmo: { h: 0xe2eaf0, z: 0x6f93bd, s: 0xffffff, f: 0xc4d0ee, mix: 0.7 }, fog: 1.35,
    deep: 0x2a5874, shallow: 0x8cc2cc, mm: [[214, 222, 228], [178, 192, 196]] },
  arid: { name: 'Kurak', sandy: true, dryAt: -9, grass: 0xc7ad6a, forest: 0x9a8c4e, grass2: 0xd8c17e, grass3: 0xa89a58, dry: 0xd2b066, sand: 0xe4cc8e,
    leaf: [0x8a9a4a, 0x9fa856, 0x76863e, 0xb0aa5c], pine: [0x5c6e3a, 0x667840, 0x52643a, 0x748048], blade: [0xc4b468, 0xd6c278, 0xa89c56, 0xe0cc84],
    flowers: [0xffd84a, 0xff9a3a], flowerMul: 0.25, hill: [0xc6aa68, 0xd8bf7c, 0xa48f56], atmo: { h: 0xeadab4, z: 0x5f8fc6, s: 0xffe4b8, mix: 0.6 }, fog: 1.15,
    deep: 0x1a5470, shallow: 0x5cc0bc, mm: [[190, 168, 104], [150, 136, 82]] },
  // (owner 2026-12-11: every map should feel like a real place) region themes
  mediterranean: { name: 'Akdeniz', grass: 0x9aa65a, forest: 0x6b7a3e, grass2: 0xb3b468, grass3: 0x7f9048, dry: 0xc8b27a, sand: 0xeadcae,
    leaf: [0x6f8a4a, 0x8a9c5a, 0x5c7840, 0x9aa868], pine: [0x34552e, 0x3e6236, 0x2e4c2a, 0x4a6a3c], blade: [0xb0ac66, 0xc4bc72, 0x98985a, 0xd2c47e],
    flowers: [0xffffff, 0xe8b0ff, 0xffd84a, 0xff7a5a], flowerMul: 0.8, hill: [0xa8a868, 0xc2b87a, 0x8a8f54], atmo: { h: 0xf2e6c8, z: 0x4f8fd0, s: 0xfff0c8, mix: 0.55 }, fog: 0.8,
    deep: 0x0f5a8c, shallow: 0x3fd0d0, mm: [[160, 162, 94], [118, 126, 70]] },
  nordic: { name: 'Kuzey', grass: 0x5f8a4a, forest: 0x3a5c3a, grass2: 0x76985a, grass3: 0x4c7642, dry: 0x8f9466, sand: 0xbab4a0,
    leaf: [0x4a7a46, 0x5c8a50, 0x3e6a3e, 0x6e9458], pine: [0x24473a, 0x2c5242, 0x1f3e34, 0x36584a], blade: [0x6c9454, 0x82a462, 0x5a8448, 0x96ac70],
    flowers: [0xffffff, 0xb0b8ff, 0xffe08a], flowerMul: 0.5, hill: [0x5e844c, 0x77955c, 0x4a6c40], atmo: { h: 0xd6e0e6, z: 0x5f86ad, s: 0xffe6c8, mix: 0.6 }, fog: 1.25,
    deep: 0x12384e, shallow: 0x4a8a94, mm: [[86, 120, 70], [56, 86, 58]] },
  nile: { name: 'Nil', noSnow: true, grass: 0x6f9a3c, forest: 0x4f7a2e, grass2: 0x86a848, grass3: 0x5e8a34, dry: 0xe8c88a, sand: 0xf0e0b0, dirt: 0xf4e0aa,
    leaf: [0x5f8a34, 0x76a03e, 0x4c7a2c, 0x8aa848], pine: [0x3c6a2c, 0x467432, 0x345e28, 0x527e38], blade: [0x86a848, 0x9ab454, 0x72963e, 0xc8b878],
    flowers: [0xffffff, 0xffd84a], flowerMul: 0.3, hill: [0xdcc08a, 0xe8d09c, 0xc4a874], atmo: { h: 0xf4e4c0, z: 0x5a96d6, s: 0xfff0c8, mix: 0.5 }, fog: 0.85,
    deep: 0x1a6080, shallow: 0x4cc0b8, mm: [[200, 180, 120], [110, 150, 60]] },
  steppe: { name: 'Bozkır', grass: 0xb0a45e, forest: 0x7c7c44, grass2: 0xc4b46a, grass3: 0x969350, dry: 0xd0b46e, sand: 0xdccaa0,
    leaf: [0x8c9a4c, 0xa0a456, 0x7a8a44, 0xb4aa5e], pine: [0x4c6438, 0x566e3e, 0x445a34, 0x627844], blade: [0xc8b468, 0xd8c276, 0xb0a05a, 0xe2cc84],
    flowers: [0xffd84a, 0xff9a3a, 0xffffff], flowerMul: 0.5, hill: [0xb4a462, 0xc8b674, 0x988e52], atmo: { h: 0xeee0c0, z: 0x6a9ad0, s: 0xffe8c0, mix: 0.5 }, fog: 0.9,
    deep: 0x1a5a78, shallow: 0x5cb8b8, mm: [[176, 164, 98], [134, 128, 74]] },
  // (owner 2026-12-22) the Danger Zone's own look: dark and blood red, yet lit well enough to read a battle
  // (atmo.own: the ages do not change its sky; band: the bright strip over the horizon; embers: cracks that glow, embers.js)
  danger: { name: 'Kızıl', noSnow: true, embers: true, grass: 0x4a3c3e, forest: 0x35282c, grass2: 0x5c4848, grass3: 0x3e3236, dry: 0x7a3a30, sand: 0x8a6660, dirt: 0x8a6256,
    leaf: [0xb03038, 0xc23a34, 0x8a2430, 0xc8543c], pine: [0x5a3038, 0x6a3a40, 0x4a2830, 0x7a4448], blade: [0x9a2c36, 0xae3a3a, 0x7a2630, 0xb8483e],
    flowers: [0xff5a3a, 0xffa04a], flowerMul: -0.5, hill: [0x4a3c40, 0x5e4a4a, 0x382e32], atmo: { own: true, h: 0x9c4a48, band: 0xffa27c, z: 0x4c1c34 }, bounce: 0xb08478, fog: 0.8,
    clouds: ['54,22,38', '70,28,42', '106,36,48', '92,32,46', '172,74,62', '146,56,56'],
    deep: 0x5e1020, shallow: 0xc84a52, mm: [[84, 82, 88], [92, 40, 46]], mmWay: [176, 140, 122], mmFord: [172, 74, 64], mmDeep: [104, 22, 34], mmRock: [44, 40, 48] },
};
export const CLIMATE_KEYS = Object.keys(CLIMATES).filter((k) => k !== 'danger');   // (what a random climate is drawn from)
export function climateOf(cfg) {
  const want = cfg && cfg.climate;
  if (want && CLIMATES[want]) return want;
  let h = ((cfg && cfg.seed) | 0) ^ 0x9e3779b9; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h ^= h >>> 16;
  return CLIMATE_KEYS[(h >>> 0) % CLIMATE_KEYS.length];
}

// per-age atmosphere for player 0 (horizon/fog, zenith, sun colour, fog density) - subtle, blended smoothly
const AGE_ATMO = [
  { h: 0xe6d3b6, z: 0x4f84c4, s: 0xffdcae, d: 0.0037 }, // Tas Devri: warm dawn
  { h: 0xc4dcee, z: 0x3a7bd0, s: 0xffedcf, d: 0.0034 }, // Tunc Devri: clear day
  { h: 0xbad6f2, z: 0x3170d2, s: 0xfff3e0, d: 0.0032 }, // Orta Cag: crisp blue
  { h: 0xd2d4d6, z: 0x4577bc, s: 0xffe6c4, d: 0.0038 }, // Barut Cagi: powder haze
  { h: 0xe8dcc6, z: 0x4f86c8, s: 0xfff0d6, d: 0.0036 }, // Sanayi Cagi: bright day, light warm industrial haze
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TREE_CHUNK = 24;   // tiles per side of one tree draw chunk (see _buildTrees)
const WORLD_MACRO = 96;  // tiles per side of a spatial group of tree / decor chunks (frustum + shadow culled)
// The ground of a map bigger than TERRAIN_WHOLE tiles is drawn in chunks of TERRAIN_CHUNK x TERRAIN_CHUNK tiles
// that share the one set of vertices (position, normal, uv, colour) and only split the triangle list, so the
// camera skips what it does not see; the same vertices and triangles, so the same picture and no seams.
// (TERRAIN_WHOLE = Infinity: one never-culled mesh of the whole map, as before)
const TERRAIN_CHUNK = 64, TERRAIN_WHOLE = 128;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// (owner 2026-12-11: broadleaf trees as detailed as the pine, made in code) a painted leaf-cluster texture: many small
// leaves in light greys on transparent (the climate's leaf colour tints it), drawn on crossed cards
function makeLeafTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', CPU2D), R = Math.random;
  for (let i = 0; i < 520; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * S * 0.42, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * 0.9;
    const v = 150 + (R() * 105 | 0) - (d / (S * 0.42)) * 50 + (y < S / 2 ? 25 : -10);
    g.save(); g.translate(x, y); g.rotate(R() * Math.PI * 2);
    g.fillStyle = 'rgb(' + Math.min(255, v) + ',' + Math.min(255, v) + ',' + Math.min(255, v) + ')';
    g.beginPath(); g.ellipse(0, 0, 9 + R() * 5, 4 + R() * 2.5, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// crown of leaf cards: per cluster [x, y, z, r] two crossed upright cards and one flat card (seen from the RTS camera)
function leafCards(clusters) {
  const gs = [];
  clusters.forEach(([x, y, z, r], i) => {
    const a = i * 1.7;
    gs.push(new THREE.PlaneGeometry(r * 2, r * 2).rotateY(a).translate(x, y, z));
    gs.push(new THREE.PlaneGeometry(r * 2, r * 2).rotateY(a + Math.PI / 2).translate(x, y, z));
    gs.push(new THREE.PlaneGeometry(r * 2.1, r * 2.1).rotateX(-Math.PI / 2).rotateY(a).translate(x, y + r * 0.15, z));
  });
  return gs;
}

// A painted, seamless bank of fair-weather cumulus, baked once: flat lilac undersides, round white tops, a warm rim on the
// sun's side. The dome uses just one sample and draws after opaque terrain, so overhead views skip sky shading.
// tones: the underside, its rim, the top, its rim, the lit crest, its rim
function makeCloudBand(tones = ['176,190,222', '190,204,232', '244,247,253', '226,234,248', '255,253,244', '255,250,236']) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 160;
  const g = c.getContext('2d', CPU2D), rand = mulberry(319), W = c.width;
  const puff = (x, y, r, inner, outer, a) => {
    for (const o of [-W, 0, W]) {
      const cx = x + o; if (cx < -r || cx > W + r) continue;
      const l = g.createRadialGradient(cx, y, r * 0.35, cx, y, r);
      l.addColorStop(0, `rgba(${inner},${a})`); l.addColorStop(0.75, `rgba(${outer},${a * 0.85})`); l.addColorStop(1, `rgba(${outer},0)`);
      g.fillStyle = l; g.fillRect(cx - r, y - r, 2 * r, 2 * r);
    }
  };
  for (let i = 0; i < 19; i++) {
    const far = i < 10, x = (i * 0.618 % 1) * W, w = (far ? 46 : 74) * (0.7 + rand() * 0.7), h = w * (0.3 + rand() * 0.16), y = far ? 142 : 112 - rand() * 30;
    const ps = [];
    for (let j = 0; j < 26; j++) {
      const t = rand() * 2 - 1, k = Math.sqrt(1 - t * t);
      ps.push([x + t * w, y - rand() * h * k, (0.2 + 0.26 * k * (0.6 + rand() * 0.6)) * w * 0.62]);
    }
    ps.sort((a, b) => a[1] - b[1]);
    for (const [px, py, r] of ps) puff(px, py + r * 0.22, r, tones[0], tones[1], 0.75);
    for (const [px, py, r] of ps) puff(px, py - r * 0.1, r * 0.86, tones[2], tones[3], 0.8);
    for (const [px, py, r] of ps) puff(px - r * 0.12, py - r * 0.3, r * 0.52, tones[4], tones[5], 0.75);
  }
  const band = new THREE.CanvasTexture(c);
  band.wrapS = THREE.RepeatWrapping;
  band.colorSpace = THREE.SRGBColorSpace;
  return band;
}

const SKY_VERT = `
varying vec3 vDir;
varying float vAzimuth;
void main(){
  vAzimuth = uv.x * 2.0;
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w;   // (at the far plane's depth: behind everything, whatever the camera's far)
}`;
const SKY_FRAG = `
uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSunDir; uniform float uSkyDim; uniform vec3 uFogOut; uniform vec4 uBow;
varying vec3 vDir;
varying float vAzimuth;
uniform sampler2D uCloudBand;
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.2, h));
  vec4 cloud = texture2D(uCloudBand, vec2(vAzimuth, h * 4.2));
  col = mix(col, cloud.rgb * 1.15, cloud.a * smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.2, 0.236, h)) * 0.92);
  if (uBow.w > 0.0) {   // (a rainbow round uBow.xyz: violet inside, red outside; mood.js)
    float t = (acos(clamp(dot(d, uBow.xyz), -1.0, 1.0)) - 0.415) / 0.05;
    vec3 bow = clamp(vec3(abs(t * 4.6 - 2.1) - 0.75 + (1.0 - t) * 0.25, 1.35 - abs(t * 4.6 - 2.35), 1.55 - abs(t * 4.6 - 1.0)), 0.0, 1.0);
    col = mix(col, bow * 1.3, uBow.w * 0.5 * smoothstep(0.0, 0.3, t) * smoothstep(1.0, 0.7, t));
  }
  float s = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.85, 0.6) * (pow(s, 180.0) * 0.68 + pow(s, 12.0) * 0.14);
  gl_FragColor = vec4(col * uSkyDim, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // below the horizon (and a little above it) exactly the colour the land's haze ends in (uFogOut, output colours):
  // where the far plane cuts the land off, land and sky meet without a line (script maps: a taller band, then the dim sky)
  gl_FragColor.rgb = mix(uFogOut, gl_FragColor.rgb, smoothstep(-0.015, 0.05 + 0.2 * (1.0 - uSkyDim), d.y));
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.quality = 'high';
    this.time = 0;
    this.game = null;
    this.entityView = null;
    this.N = 96;
    this.onContext = null;   // (main.js: told 'lost' / 'back')
    this.gfail = [];
    this._makeGL(canvas);
    this.scene = new THREE.Scene();
    // (Three.js Object3D.updateMatrix() sets matrixWorldNeedsUpdate = true, which forces every child in the scene
    //  to recompute its matrix even when child.matrixWorldAutoUpdate = false. The scene itself never moves.)
    this.scene.matrixAutoUpdate = false;
    this.scene.updateMatrix();
    this.scene.matrixWorld.copy(this.scene.matrix);
    this.scene.matrixWorldNeedsUpdate = false;
    this._fogNear = 44; this._fogFar = 124; this._fogOut = new THREE.Color(HORIZON).convertLinearToSRGB();
    this.scene.fog = new THREE.Fog(HORIZON, this._fogNear, this._fogFar);   // (the distance haze: _fogRange)
    // depth precision (z-fighting): near follows the zoom (_updateCamera, 1 close up .. 4 zoomed out); far at the end of
    // the haze (_fogRange: nothing past it is drawn; the sky dome is drawn at the far plane's depth, whatever its radius)
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, this._fogFar + 2);
    this.cam = { tx: 48, tz: 48, dist: 26, yaw: 0, pitch: 0.87 };
    this._c = { tx: 48, tz: 48, dist: 26, yaw: 0, pitch: 0.87 };

    // shared uniforms (fog of war, time)
    this._blankFow = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    this._blankFow.needsUpdate = true;
    this.shared = { uFow: { value: this._blankFow }, uFowS: { value: this._blankFow }, uMapSize: { value: 96 }, uTime: { value: 0 }, uEdge: { value: 0 },
      uCloudTex: { value: this._blankFow }, uCloudP: { value: new THREE.Vector4(0, 0, 0.01, 0) }, uLow: { value: 0 } };   // (cloud shadows: offset x, z, 1 / tiles, strength; uLow: 1 in the close tilted view; mood.js)
    this.hour = hourOf(0);
    this.sunDir = sunVector(this.hour, new THREE.Vector3());   // still during a match for stable shadows, shared with sky and water

    // lights
    this.hemi = new THREE.HemisphereLight(SKY_FILL, GROUND_FILL, FILL_INTENSITY);
    this.scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(SUN_COLOR, SUN_BASE));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.06;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 300;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this._shadowHalf = 0;

    // sky dome
    this.skyU = {
      uCloudBand: { value: (this._cloudBand = makeCloudBand()) },
      uHorizon: { value: new THREE.Color(HORIZON) },
      uZenith: { value: new THREE.Color(ZENITH) },
      uSkyDim: { value: 1 },   // (script maps: the sky dims with the world past the edge - no bright band above the dark)
      uFogOut: { value: this._fogOut.clone() },   // (the haze's colour as the land shows it at its end: the sky's lower band)
      uSunDir: { value: this.sunDir }, uBow: { value: new THREE.Vector4(0, -1, 0, 0) },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1200, 24, 12),
      new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false })
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
    this.scene.add(this.sky);

    this.fx = new Fx(this.scene);
    this._atmoAge = -1; this._atmoT = { h: new THREE.Color(HORIZON), b: new THREE.Color(HORIZON), z: new THREE.Color(ZENITH), s: SUN_COLOR.clone(), f: new THREE.Color(SKY_FILL), d: FOG_DENSITY };
    this._fogD = FOG_DENSITY; this._sunBoost = 0; this._celebrate = [];
    this.world = null;
    this._subs = [];
    this._markers = [];
    this._flashes = [];
    this._markerGeo = new THREE.RingGeometry(0.72, 0.9, 40).rotateX(-Math.PI / 2);
    this._ray = new THREE.Raycaster();
    this._v = new THREE.Vector3();
    this.floaters = new Floaters(this.camera); this._fv = new THREE.Vector3();
    this.orderLines = new OrderLines(this.scene); this._olH = (x, z) => this.groundY(x, z); this._olC = (pid) => PLAYER_COLORS[pid] ?? 0xffffff;
    this._v2 = new THREE.Vector2();
    this._dummy = new THREE.Object3D();
    this._dummy.rotation.order = 'YXZ';
    this._camFr = new THREE.Frustum();
    this._frM = new THREE.Matrix4();
    this._wPt = new THREE.Vector3();
    this._worldMacro = null;
    this._warned = false;

    let ls = null; try { ls = window.localStorage; } catch { /* blocked: remembered for this visit only */ }
    this.sharp = new Sharpness(sharpMemory(ls));
    this.warm = new Warmer((r) => (landWorker(), [...matchSamples(), ...(EntityView === HerdView ? soldierSamples(r) : []), ...landmarkSamples(r), ...(r.extras || []).flatMap((x) => (x.samples ? x.samples() : []))]));
    this.resize(); this._sharpScreen();
    window.addEventListener('resize', () => { this.resize(); this._sharpScreen(); });
  }
  // the WebGL renderer on this canvas, with all its settings (the constructor, and revive() after a lost context)
  _makeGL(canvas, context) {
    let r;
    try {
      r = (this.renderer = new THREE.WebGLRenderer({ canvas, ...(context ? { context } : {}), antialias: true, powerPreference: 'high-performance' }));
    } catch (err) {
      if (context) throw err;
      try {
        r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false }));
      } catch (err2) {
        const e = new Error('WebGL context could not be created');
        e.code = 'WEBGL_UNAVAILABLE';
        e.cause = err2;
        throw e;
      }
    }
    // three asks this once, at the first texture. The answer comes when the graphics process has done all that waits there:
    // now next to nothing, during a first visit's menu a second of the browser's own work on the menu's pictures.
    r.capabilities.getMaxAnisotropy();
    r.toneMapping = paintTone();
    r.toneMappingExposure = EXPOSURE;
    r.outputColorSpace = THREE.SRGBColorSpace;
    // (a player's Intel HD 620, 2026-12-17: the whole ground was gone, everything else drawn) an old driver can fail to
    // build one shader program, and three then draws nothing with it. Each failure is noted (perf reports carry it as
    // device.gfail) next to three's usual console error; the ground falls back to simpler materials (_checkTerrain).
    r.debug.onShaderError = (gl, program, vs, fs) => {
      if (gl.isContextLost()) return;
      const log = (s) => { try { return (gl.getShaderInfoLog(s) || '').trim(); } catch (err) { return ''; } };
      let pl = ''; try { pl = (gl.getProgramInfoLog(program) || '').trim(); } catch (err) { /* ignore */ }
      console.error('THREE.WebGLProgram: Shader Error ' + pl + '\n' + log(vs) + '\n' + log(fs));
      if (this.gfail.length < 4) {
        let src = ''; try { src = String(gl.getShaderSource(vs) || ''); } catch (err) { /* ignore */ }
        const m = src.match(/^[\t ]*#define[\t ]+SHADER_NAME[\t ]+(\S+)/m);
        const tag = [m ? m[1] : '?'];
        if (/^[\t ]*#define[\t ]+USE_SHADOWMAP\b/m.test(src)) tag.push('sh');
        if (/^[\t ]*#define[\t ]+USE_INSTANCING\b/m.test(src)) tag.push('inst');
        if (/^[\t ]*#define[\t ]+USE_SKINNING\b/m.test(src)) tag.push('skin');
        const msg = (log(fs) || log(vs) || pl || 'link').split(/\r?\n/)[0];
        this.gfail.push((tag.join(' ') + ': ' + msg).slice(0, 70));
      }
    };
    // Shadow-only batches set their camera count to zero in onBeforeRender.
    // Three r160 otherwise binds a program, uniforms and VAO before noticing
    // the empty draw. Keep both passes' object callbacks and uploads intact.
    const submit = r.renderBufferDirect;
    r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      if (geometry.drawRange.count === 0 || (object.isInstancedMesh && object.count === 0)) return;
      return submit.call(this, camera, scene, geometry, material, object, group);
    };
    r.shadowMap.enabled = true;
    r.localClippingEnabled = true; // construction sites reveal buildings course by course
    sunShadows(r);
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // a lost WebGL context (driver reset, GPU memory) shows a black or white canvas: let the browser restore it; when it
    // does not, src/render/gl-guard.js moves the picture to a new canvas (revive)
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault(); if (this.renderer !== r) return;
      console.warn('[Renderer] WebGL context lost'); this._ctxLost = true; if (this.onContext) this.onContext('lost');
    }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      if (this.renderer !== r) { try { r.forceContextLoss(); } catch (err) { /* ignore */ } return; }   // (too late: the picture lives on another canvas)
      console.warn('[Renderer] WebGL context restored'); this._ctxLost = false; repaintUnits(); sunShadows(r); if (this._fowS) this._fowS.dirty = true; this.sharp.begin(performance.now()); if (this.onContext) this.onContext('back');
    }, false);
    return r;
  }

  // the context is gone for good: a new canvas under the old one takes over the picture (the old one stays on top,
  // see-through, for the mouse). Everything is uploaded again from memory, as after a restored context. false: the
  // browser gives no context yet.
  revive() {
    const view = document.createElement('canvas');
    let gl = null;
    try { gl = view.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false }); } catch (err) { gl = null; }
    if (!gl || gl.isContextLost()) return false;
    const old = this.renderer, pr = old.getPixelRatio(), shadows = old.shadowMap.enabled;
    try { this._makeGL(view, gl); } catch (err) { console.warn('[Renderer] revive', err); this.renderer = old; return false; }
    this.renderer.setPixelRatio(pr); this.renderer.shadowMap.enabled = shadows; this.renderer.shadowMap.needsUpdate = true;
    const sh = this.sun.shadow; if (sh.map) { try { sh.map.dispose(); } catch (err) { /* ignore */ } sh.map = null; }
    if (sh.mapPass) { try { sh.mapPass.dispose(); } catch (err) { /* ignore */ } sh.mapPass = null; }
    view.className = 'game-view'; view.setAttribute('aria-hidden', 'true');
    this.canvas.before(view); this.canvas.style.opacity = '0';
    if (this._view) this._view.remove();
    this._view = view;
    try { old.dispose(); } catch (err) { /* its context is dead */ }
    this._ctxLost = false; repaintUnits(); this.sharp.begin(performance.now()); if (this._fowS) this._fowS.dirty = true;
    this.resize();
    return true;
  }

  // ---------------------------------------------------------------- helpers
  heightAt(x, z) {
    const N = this.N, H = this._heights;
    if (!H) return 0;
    x = clamp(x, 0, N - 0.0001); z = clamp(z, 0, N - 0.0001);
    const xi = x | 0, zi = z | 0, fx = x - xi, fz = z - zi, W = N + 1;
    const a = H[zi * W + xi], b = H[zi * W + xi + 1], c = H[(zi + 1) * W + xi], d = H[(zi + 1) * W + xi + 1];
    // match _buildTerrain() quad split along the b-c diagonal (fx + fz = 1)
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }
  // lowest terrain height across a small footprint radius r so rocks, bushes, grass and trees stay seated on slopes
  slopeGroundY(x, z, r = 0) {
    let y = this.heightAt(x, z);
    if (!(r > 0)) return y;
    const y1 = this.heightAt(x - r, z), y2 = this.heightAt(x + r, z), y3 = this.heightAt(x, z - r), y4 = this.heightAt(x, z + r);
    if (y1 < y) y = y1; if (y2 < y) y = y2; if (y3 < y) y = y3; if (y4 < y) y = y4;
    return y;
  }
  groundY(x, z) { return Math.max(this.heightAt(x, z), 0); }

  _fogAt(x, z) {
    const g = this.game;
    if (!g || !g.fog) return 2;
    const N = this.N, tx = clamp(x | 0, 0, N - 1), tz = clamp(z | 0, 0, N - 1);
    return g.fog[tz * N + tx];
  }

  /** Patch a built-in material: fog-of-war darkening (+ optional wind sway / hide when unexplored). Usable by other views too. */
  patchMaterial(mat, opt = {}) {
    // (owner 2026-12-14: no black line where the haze meets the unexplored land / the dark past the edge) the darkening
    // goes in before three's fog, so the distance haze lies over it; materials without fog keep the old spot
    const FOW_AT = (src) => src.includes('#include <fog_fragment>') ? '#include <fog_fragment>' : '#include <dithering_fragment>';
    const u = this.shared;
    const sway = opt.sway || 0, hide = !!opt.hide;
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey.call(mat);   // keep a material's own patch (the mine glint)
    mat.onBeforeCompile = (sh, rr) => {
      if (prev) prev.call(mat, sh, rr);
      sh.uniforms.uFow = u.uFow; sh.uniforms.uFowS = u.uFowS; sh.uniforms.uMapSize = u.uMapSize; sh.uniforms.uTime = u.uTime; sh.uniforms.uEdge = u.uEdge;
      sh.uniforms.uCloudTex = u.uCloudTex; sh.uniforms.uCloudP = u.uCloudP; sh.uniforms.uLow = u.uLow;
      let bv = '#include <begin_vertex>\n';
      if (sway > 0) {
        bv += `#ifdef USE_INSTANCING
        float swP = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.93;
        transformed.x += sin(uTime * 1.7 + swP) * ${sway.toFixed(4)} * position.y;
        transformed.z += cos(uTime * 1.3 + swP * 1.3) * ${(sway * 0.7).toFixed(4)} * position.y;
        #endif\n`;
      }
      if (hide) {
        bv += `#ifdef USE_INSTANCING
        transformed *= step(0.02, texture2D(uFow, instanceMatrix[3].xz / uMapSize).r);   // (owner 2026-12-12: no seed-like growing as the fog fades in; full size once explored)
        #endif\n`;
      }
      sh.vertexShader = 'uniform sampler2D uFow;\nuniform float uMapSize;\nuniform float uTime;\nvarying vec2 vFowUv;\n' +
        sh.vertexShader
          .replace('#include <begin_vertex>', bv)
          .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fowWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        fowWp = instanceMatrix * fowWp;
        #endif
        fowWp = modelMatrix * fowWp;
        vFowUv = fowWp.xz / uMapSize;`);
      // outside the map (opt.outside: the scenery around it): at the edge exactly the map's own fog shade (no seam),
      // then within a few tiles the full daylight of the map (owner 2026-11-14: the land goes on, no dark band), and
      // far out a soft haze of the sky's fog colour
      const fowLine = opt.outside
        ? 'vec2 fo = max(-vFowUv, vFowUv - 1.0); fo *= uMapSize; float fd = length(max(fo, 0.0)) + min(max(fo.x, fo.y), 0.0);\n' +
          'float fwo = texture2D(uFowS, clamp(vFowUv, 0.0, 1.0)).r; fwo = fwo * fwo * (3.0 - 2.0 * fwo); float fex = smoothstep(0.0, 0.045, fwo);\n' +   // fex: never explored (taken inside the map, before the outside fade below)   // (owner 2026-12-11: same soft sample as the map itself, so no bright seam line at the edge)
          'if (uEdge > 0.5 && fd >= 3.0) fwo = 0.0; else if (uEdge > 0.5 && fd > 0.0) { float sp = (2.0 + fd) / uMapSize; float a = 0.0; for (int k = -4; k <= 4; k++) for (int q = -4; q <= 4; q++) a += texture2DLodEXT(uFow, clamp(vFowUv + vec2(float(k), float(q)) * sp * 0.25, 0.0, 1.0), 0.0).r; fwo = mix(fwo, a / 81.0, smoothstep(0.0, 2.0, fd)) * (1.0 - smoothstep(0.0, 3.0, fd)); }\n' +
          'gl_FragColor.rgb *= mix(mix(0.26, 1.0, fwo), 1.0, (1.0 - uEdge) * fex * smoothstep(0.5, 7.0, fd)) * fex;\n' +   // (2026-12-18: past an unexplored edge the world stays dark too)
          '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, (1.0 - uEdge) * 0.3 * smoothstep(6.0, 90.0, fd));\n#endif\n' +
          // (owner 2026-12-11, as 0 A.D. does it: on script maps the world past the edge sinks into darkness within ~10 tiles)
          'gl_FragColor.rgb *= mix(1.0, 1.0 - 0.96 * smoothstep(-3.0, 10.0, fd), uEdge);\n' +
          // (seen from the ground, that dark land stands against the bright sky: there it goes over into blue distance)
          '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.62, 0.72, 0.84), uLow * uEdge * 0.85 * smoothstep(0.0, 12.0, fd) * fex);\n#endif\n'   // (owner 2026-12-11: dark, but the land out there still shows)
        : 'float fws = texture2D(uFowS, vFowUv).r; fws = fws * fws * (3.0 - 2.0 * fws) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.02 * step(0.0001, fws);\n' +
          'gl_FragColor.rgb *= mix(0.26, 1.0, fws) * smoothstep(0.0, 0.045, fws);\n';   // (owner 2026-12-18: the dark map mode is black where nothing was ever seen)   // (owner 2026-12-11: sight edges soft and natural, no tile steps)
      // clouds pass between the sun and the land: only the sun's own light dims, the sky's fill stays
      const cloudLine = '#include <lights_fragment_end>\nif (uCloudP.w > 0.0) { float sunny = 1.0 - uCloudP.w * mix(0.5, 1.0, smoothstep(0.03, 0.22, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)))) * texture2DLodEXT(uCloudTex, (vFowUv * uMapSize + uCloudP.xy) * uCloudP.z, 0.0).r; reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny; }\n';
      sh.fragmentShader = 'uniform sampler2D uFow;\nuniform sampler2D uFowS;\nuniform float uMapSize;\nuniform float uEdge;\nuniform sampler2D uCloudTex;\nuniform vec4 uCloudP;\nuniform float uLow;\nvarying vec2 vFowUv;\n' +
        sh.fragmentShader.replace('#include <lights_fragment_end>', cloudLine).replace(FOW_AT(sh.fragmentShader), (a) => fowLine + a);
    };
    // the fog shade alone multiplies instanceMatrix in itself, so such a material may be drawn instanced (static-batch.js)
    mat.onBeforeCompile.fowOnly = !sway && !hide && prev === THREE.Material.prototype.onBeforeCompile;
    mat.customProgramCacheKey = () => 'aevum_' + sway.toFixed(4) + '_' + (hide ? 1 : 0) + (opt.outside ? '_out' : '') + (prevKey ? '_' + prevKey : '');
    return mat;
  }

  // ---------------------------------------------------------------- world build
  setGame(game) {
    // Matches and subsequent menus still build synchronously.
    for (const step of this.buildWorld(game)) { /* drain */ }
  }

  // soil: the painted textures' pixels, or their promise; ahead: what a worker worked out for this very map (world-ahead.js)
  *buildWorld(game, soil, ahead) {
    this._disposeWorld();
    this.game = game;
    this._ghostSpec = null;
    this._routePreview = null;
    this._warnedEV = false; this._warnedOL = false;
    this.sharp.begin(performance.now());
    if (this.orderLines) this.orderLines.clear();
    this._atmoAge = -1; this._sunBoost = 0; this._celebrate = [];
    if (!game) return;
    const map = game.map, N = (this.N = map.size);
    this.climateKey = climateOf(game.cfg);
    if (ahead && ahead.climate !== this.climateKey) ahead = null;
    this._heights = ahead ? ahead.heights : coastSmooth(map);   // (view only: the sim keeps map.heights)
    this.climate = CLIMATES[this.climateKey];
    this.hemi.groundColor.setHex(this.climate.snowy ? 0xc6c8d2 : this.climateKey === 'arid' ? 0xb09468 : this.climate.bounce || GROUND_FILL);   // (light bounced off the ground)
    this.hour = hourOf(game.cfg && game.cfg.seed, this.climateKey); sunVector(this.hour, this.sunDir);
    this.shared.uMapSize.value = N;
    this.world = new THREE.Group();
    this._worldMacro = new Map();
    this._worldBatches = new WorldBatches(this.world);
    this.scene.add(this.world);

    this._buildFow();
    yield;
    yield* this._buildTerrain(soil, ahead);
    yield;
    yield* this._buildWater(ahead);
    yield;
    this._buildTrees();
    yield;
    yield* this._buildDecor();
    yield;
    this.extras = [new Landmarks(this), new Living(this), new Mood(this)];
    this.embers = this.climate.embers ? new Embers(this) : null; if (this.embers) this.extras.push(this.embers);
    if (this.climate.clouds) this.skyU.uCloudBand.value = this._ownBand = makeCloudBand(this.climate.clouds);
    for (const x of this.extras) { yield* x.build(); yield; }
    this.world.updateMatrixWorld(true);
    this.world.matrixAutoUpdate = false;
    this.world.matrixWorldAutoUpdate = false;

    const me0 = game.me ?? 0;
    const p0 = game.players && (game.players[me0] || game.players[0]);
    if (p0 && p0.startX != null) { this.cam.tx = p0.startX; this.cam.tz = p0.startZ; }
    else { this.cam.tx = N / 2; this.cam.tz = N / 2; }
    this.cam.dist = 26; this.cam.yaw = 0; this.cam.pitch = 0.87;
    Object.assign(this._c, this.cam);

    try {
      this.entityView = new EntityView(this.scene, game, { renderer: this, fx: this.fx });
    } catch (err) {
      console.error('[Renderer] EntityView failed', err);
      this.entityView = null;
    }
    this._subscribe();
    if (game.dragon) this._callDragon(game);
  }
  // the Danger Zone's dragon: its module is fetched for a match that has one, minutes before the first warning
  _callDragon(game, tries = 5) {
    import('./dragon.js').then((m) => { if (this.game === game && this.world) this.extras.push(new m.DragonView(this)); })
      .catch((err) => { console.warn('[Renderer] dragon', err); if (tries > 0) setTimeout(() => { if (this.game === game) this._callDragon(game, tries - 1); }, 8000); });
  }

  _disposeWorld() {
    for (const x of this.extras || []) x.dispose();
    this.extras = []; this.embers = null;
    if (this._ownBand) { this._ownBand.dispose(); this._ownBand = null; this.skyU.uCloudBand.value = this._cloudBand; }
    const ev = this.game && this.game.events;
    if (ev && ev.off) for (const [n, f] of this._subs) { try { ev.off(n, f); } catch (e) { /* ignore */ } }
    this._subs = [];
    if (this.entityView) { try { this.entityView.dispose(); } catch (e) { console.warn(e); } this.entityView = null; }
    if (this.world) {
      this._worldBatches.dispose();
      this._worldBatches = null;
      const keepGeo = new Set(), keepMap = new Set();
      for (const k of [0, 1]) {
        const gg = treeGeo(k);
        if (!gg) continue;
        if (gg.whole) keepGeo.add(gg.whole);
        if (gg.trunk) keepGeo.add(gg.trunk);
        if (gg.leaf) keepGeo.add(gg.leaf);
        if (gg.map) keepMap.add(gg.map);
      }
      this.world.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();   // (its matrix and colour buffers stay on the card otherwise)
        if (o.geometry && !keepGeo.has(o.geometry)) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) { if (m.map && !keepMap.has(m.map)) m.map.dispose(); m.dispose(); }
        }
      });
      this.scene.remove(this.world);
      this.world = null;
    }
    this._treeTexMat = null;
    for (const m of this._markers) { this.scene.remove(m.mesh); m.mesh.material.dispose(); }
    this._markers = [];
    for (const f of this._flashes) { this.scene.remove(f.mesh); f.mesh.material.dispose(); }
    this._flashes = [];
    if (this.floaters) this.floaters.clear();
    if (this.fowTex) { this.fowTex.dispose(); this.fowTex = null; this._fowS.dispose(); this._fowS = null; }
    this._fowPrev = null; this._fowPrev32 = null; this._fowAct = null; this._fowInAct = null; this._fowActN = 0; this._fowFogRef = null; this._fowFog32 = null;
    if (this.depthTex) { this.depthTex.dispose(); this.depthTex = null; }
    this.shared.uFow.value = this.shared.uFowS.value = this._blankFow;
    this.trees = new Map(); this._treeIdx = new Map();
    this._falling = [];
    this.treeMeshes = null;
    this._worldMacro = null;
    this.decor = null; this._decorIdx = null; this._decorMeshes = null; this._decorMeta = null;
    this._outerWork = this._outerWait = this._skirt = null;
    this.terrain = null; this._ground = this._layers = null; this._terrChunks = null; this._terrNC = 0; this._seat = null;
    this.water = null;
  }

  _buildFow() {
    const N = this.N, n = N * N;
    this._fowData = new Uint8Array(n);
    this._fowCur = new Float32Array(n);
    this._fowPrev = new Uint8Array(n).fill(255);
    this._fowPrev32 = (n & 3) === 0 ? new Uint32Array(this._fowPrev.buffer) : null;
    this._fowAct = new Int32Array(n);
    this._fowInAct = new Uint8Array(n);
    this._fowActN = 0;
    this._fowFogRef = null; this._fowFog32 = null;
    // (owner 2026-12-12: "soft yayılan bir aydınlık, dümdüz daire değil") the texture gets a blurred copy of the fog
    // (two box passes each way, ~4 tiles), so the light fades out softly round what units see
    this._fowBlur = new Uint8Array(n);
    this._fowMid = new Uint8Array(n);
    this._fowSums = [new Uint16Array(n), new Uint16Array(n)];
    this._fowLo = [new Int32Array(N), new Int32Array(N)];
    this._fowHi = [new Int32Array(N), new Int32Array(N)];
    const t = (this.fowTex = new THREE.DataTexture(this._fowBlur, N, N, THREE.RedFormat, THREE.UnsignedByteType));
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    this.shared.uFow.value = t; this._fowS = new FowSoft(t, N, this.shared.uFowS);
    this._fowVer = -1; this._fowFirst = true;
  }

  // (owner 2026-12-22) behind the main menu the village stands in the light and the land round it lies in the shade, as the
  // land out of sight does in a match; everything stays visible there, so nothing changes once this is laid out
  _menuShade(g, cur, out) {
    const N = g.map.size, p = g.players[0];
    for (let z = 0, i = 0; z < N; z++) for (let x = 0; x < N; x++, i++) {
      const t = Math.min(1, Math.max(0, (Math.hypot(x + 0.5 - p.startX, z + 0.5 - p.startZ) - 7) / 13));
      cur[i] = out[i] = Math.round(255 - (255 - 56) * t * t * (3 - 2 * t));
    }
  }
  _updateFow(dt) {
    const g = this.game;
    if (!g || !this.fowTex) return;
    const fog = g.fog, cur = this._fowCur, out = this._fowData, prev = this._fowPrev, n = out.length;
    const act = this._fowAct, inAct = this._fowInAct;
    if (this._fowFirst) {
      this._fowFirst = false;
      this._fowVer = g.fogVersion;
      for (let i = 0; i < n; i++) {
        const f = fog ? fog[i] : 2;
        const target = f === 2 ? 255 : f === 1 ? 38 : 0;   // (owner 2026-12-11: explored-but-unseen ground darker, 112 felt like an open map)
        cur[i] = target; out[i] = target; prev[i] = f; inAct[i] = 0;
      }
      if (g.cfg && g.cfg.demo && g.reveal) this._menuShade(g, cur, out);
      this._fowActN = 0;
      this._fowSoft(); this.fowTex.needsUpdate = this._fowS.dirty = true;
      return;
    }
    let actN = this._fowActN;
    if (g.fogVersion !== this._fowVer) {
      this._fowVer = g.fogVersion;
      if (fog !== this._fowFogRef) {
        this._fowFogRef = fog;
        this._fowFog32 = (fog && this._fowPrev32 && (fog.byteOffset & 3) === 0 && fog.length === n) ? new Uint32Array(fog.buffer, fog.byteOffset, n >> 2) : null;
      }
      const f32 = this._fowFog32, p32 = this._fowPrev32;
      if (f32 && p32) {
        for (let w = 0, wn = f32.length; w < wn; w++) {
          if (f32[w] === p32[w]) continue;
          const base = w << 2;
          for (let j = 0; j < 4; j++) {
            const i = base + j, f = fog[i];
            if (f !== prev[i]) {
              prev[i] = f;
              if (!inAct[i]) { inAct[i] = 1; act[actN++] = i; }
            }
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const f = fog ? fog[i] : 2;
          if (f !== prev[i]) {
            prev[i] = f;
            if (!inAct[i]) { inAct[i] = 1; act[actN++] = i; }
          }
        }
      }
    }
    if (actN === 0) { this._fowActN = 0; return; }
    const step = dt * 520;
    const sparse = actN < (n >> 4);
    let changed = false;
    for (let k = actN - 1; k >= 0; k--) {
      const i = act[k];
      const f = prev[i];
      const target = f === 2 ? 255 : f === 1 ? 38 : 0;   // (owner 2026-12-11: explored-but-unseen ground darker, 112 felt like an open map)
      let c = cur[i];
      if (c !== target) {
        const d = target - c;
        c += d > step ? step : d < -step ? -step : d;
        cur[i] = c;
        const old = out[i];
        out[i] = c;
        if (out[i] !== old) {
          changed = true;
          if (sparse) {
            const z = (i / this.N) | 0, x = i - z * this.N;
            this._fowLo[0][z] = Math.min(this._fowLo[0][z], x);
            this._fowHi[0][z] = Math.max(this._fowHi[0][z], x);
          }
        }
      }
      if (c === target) { inAct[i] = 0; act[k] = act[--actN]; }
    }
    this._fowActN = actN;
    if (changed) { this._fowSoft(sparse); this.fowTex.needsUpdate = this._fowS.dirty = true; }
  }

  // Keep horizontal sums and the rounded first pass between frames. Each
  // changed byte affects at most two more tiles per axis per box pass.
  _fowSoft(incremental = false) {
    const N = this.N;
    if (!incremental) { this._fowLo[0].fill(0); this._fowHi[0].fill(N - 1); }
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? this._fowMid : this._fowData;
      const dst = pass ? this._fowBlur : this._fowMid;
      const sums = this._fowSums[pass], lo = this._fowLo[pass], hi = this._fowHi[pass];
      for (let z = 0; z < N; z++) {
        if (lo[z] > hi[z]) continue;
        const row = z * N, end = row + N - 1;
        const left = lo[z] = Math.max(0, lo[z] - 2);
        const right = hi[z] = Math.min(N - 1, hi[z] + 2);
        for (let i = row + left; i <= row + right; i++) {
          sums[i] = src[Math.max(row, i - 2)] + src[Math.max(row, i - 1)] + src[i]
            + src[Math.min(end, i + 1)] + src[Math.min(end, i + 2)];
        }
      }
      // Union five input spans per row. Walk contiguous memory even for
      // the vertical pass, clamping the sample rows at the map edges.
      const nextLo = this._fowLo[1], nextHi = this._fowHi[1];
      for (let z = 0; z < N; z++) {
        const a = Math.max(0, z - 2), b = Math.max(0, z - 1);
        const c = Math.min(N - 1, z + 1), d = Math.min(N - 1, z + 2);
        const left = Math.min(lo[a], lo[b], lo[z], lo[c], lo[d]);
        const right = Math.max(hi[a], hi[b], hi[z], hi[c], hi[d]);
        if (!pass) { nextLo[z] = left; nextHi[z] = right; }
        for (let x = left; x <= right; x++) {
          dst[z * N + x] = ((sums[a * N + x] + sums[b * N + x] + sums[z * N + x]
            + sums[c * N + x] + sums[d * N + x]) / 25) | 0;
        }
      }
    }
    this._fowLo[0].fill(N); this._fowHi[0].fill(-1);
  }

  // The ground: painted layers per vertex (ground-map.js) in one material (ground-material.js). soil: the textures' pixels,
  // painted by a worker during the first load.
  *_buildTerrain(soil, ahead) {
    const game = this.game, map = game.map, N = this.N, W = N + 1, H = this._heights || map.heights;
    if (!this._groundTex) { this._groundTex = groundTextures(soil); yield; }
    const G = (this._ground = ahead ? GroundMap.from(ahead.ground, { map, H, climate: this.climateKey }) : new GroundMap({ map, H, climate: this.climateKey, seed: game.cfg && game.cfg.seed, ...groundInput(game) }));
    if (!ahead) yield* G.build();
    if (!ahead) G.light(this.sunDir);
    if (!ahead && map.outer) this._askOuter(G, H);
    const made = (ahead && ahead.terrain) || (yield* terrainData(N, H, G, this._outerHeight(), this.climateKey));
    const { pos, nrm, idx } = made, lay = (this._layers = new GroundLayers(W * W, this.climateKey, made.lay));
    yield;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    lay.attach(geo);
    const mat = groundMaterial(this, this.climateKey);
    this._seat = new Uint8Array(N * N);   // per tile: decor (1) / trees (2) to seat again on the next terrain patch there
    this._terrChunks = null;
    const mesh = this.terrain = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;   // (after everything solid that stands on it: its painted shader never runs where a tree or a wall covers it)
    this.world.add(mesh);
    if (N > TERRAIN_WHOLE) {
      // Keep one vertex buffer and reuse the original full-size index buffer
      // for the ordered subset of chunks visible to the camera.
      geo.index.setUsage(THREE.DynamicDrawUsage);
      const TC = TERRAIN_CHUNK, nC = Math.ceil(N / TC), chunks = [];
      for (let cz = 0; cz < nC; cz++) for (let cx = 0; cx < nC; cx++) {
        const x0 = cx * TC, z0 = cz * TC, x1 = Math.min(N, x0 + TC), z1 = Math.min(N, z0 + TC);
        const ci = new Uint32Array((x1 - x0) * (z1 - z0) * 6);
        let q = 0;
        for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
          q = G.quad(ci, q, x, z, z * W + x, W);
        }
        const m = { x0, z0, x1, z1, indices: ci, sphere: new THREE.Sphere(), id: chunks.length };
        this._terrBound(m);
        chunks.push(m);
      }
      mesh.chunks = []; mesh.previous = [];
      this._terrChunks = chunks; this._terrNC = nC;
    }

    // dark skirt under the map so edges do not show sky
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(N + 600, N + 600).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b3a4a }));
    skirt.position.set(N / 2, -3.2, N / 2); skirt.renderOrder = 2;
    this.world.add(this._skirt = skirt);
    const start = this.world.children.length;
    try {
      yield;
      yield* this._buildBorderHills(ahead && ahead.beyond);
      for (const mesh of this.world.children.slice(start)) {
        yield;
        if (mesh.visible) this._worldBatches.scenery.push(new Scenery(mesh));
      }
    } catch (err) { console.warn('[Renderer] border hills', err); }
  }

  // the height of the ground past the edge (maps built by a script), at the edge exactly the map's own whatever the game
  // did to it since, easing to the world's in 6 tiles; other maps run on level
  _outerHeight() {
    return outerHeight(this.N, this._heights, this._ground, this.game.map.outer);
  }

  // a match: have a worker start on the land past the edge as soon as the ground is known (_buildOuter takes it from there)
  _askOuter(G, H) {
    const w = { since: 0, done: null, parts: undefined };
    this._outerWait = askLand(this.game.map, H, G, this.climateKey, (parts) => { w.parts = parts; if (w.done) w.done(); }) ? w : null;
  }

  // Natural hills around the map (view only; the simulation never sees them): a ring of rolling, rocky,
  // partly snowy hills that rises from the map's edge, with pines on the lower slopes, so the world does not
  // end in a cut-off edge. Fog of war darkens them like the map edge next to them.
  // (owner 2026-12-11: no frame round the map) a map script built the world far past the edge (map.outer): show it
  // as it is - same ground types, heights, water and woods - so the land just runs on; past it, it fades into haze
  *_buildOuter(O, ahead) {
    const N = this.N, B = O.B, M = O.M, T = O.t, K = this.climate || CLIMATES.temperate, G = this._ground, edge = this._layers, W = N + 1;
    this.shared.uEdge.value = 1; this.skyU.uSkyDim.value = 0.04;
    const hAt = this._outerHeight();
    const tAt = (x, z) => T[clamp(Math.floor(z + B), 0, M - 1) * M + clamp(Math.floor(x + B), 0, M - 1)];
    const inside = (x, z) => x > 0.5 && z > 0.5 && x < N - 0.5 && z < N - 0.5;
    const mat = groundMaterial(this, this.climateKey, { outside: true });
    const dOut = (x, z) => Math.max(x < 0 ? -x : x > N ? x - N : 0, z < 0 ? -z : z > N ? z - N : 0);
    const shape = (g) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(g.nrm, 3));
      geo.setIndex(new THREE.BufferAttribute(g.idx, 1)); new GroundLayers(0, this.climateKey, g.lay).attach(geo);
      return geo;
    };
    const land = (geo) => { const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 1; this.world.add(mesh); return mesh; };
    if (ahead) for (const g of ahead) { land(shape(g)); yield; }
    else {
      // A match opens before this is worked out: empty meshes now (their shader is built with the others), the land itself
      // from a worker (outer-land.js), or bit by bit from this page, over the first frames (_growOuter). Until then it
      // lies in the dark of the unexplored, so the skirt is black too.
      const none = { pos: new Float32Array(0), nrm: new Float32Array(0), idx: new Uint16Array(0), lay: new GroundLayers(0, this.climateKey).made };
      const wait = [land(shape(none)), land(shape(none))], skirt = this._skirt, own = skirt.material;
      for (const mesh of wait) mesh.visible = false;
      skirt.material = new THREE.MeshBasicMaterial({ color: 0, fog: false });
      const show = function* (parts) {
        const ready = [];
        for (let k = 0; k < 2; k++) { yield; wait[k].geometry.dispose(); wait[k].geometry = shape(parts[k]); yield; ready.push(new Scenery(wait[k])); }
        yield;
        for (const mesh of wait) mesh.visible = true;
        this._worldBatches.scenery.unshift(...ready);
        skirt.material.dispose(); skirt.material = own;
      }.bind(this);
      const here = this._outerWork = (function* () { yield* show(yield* outerData(N, G, O, hAt, edge, this.climateKey)); }).call(this);
      const w = this._outerWait;
      if (w) w.done = () => {
        if (this._outerWork !== here) return;   // (another world by now, or the page was quicker)
        this._outerWait = null; if (w.parts) this._outerWork = show(w.parts);
      };
      if (w && w.parts !== undefined) w.done();
    }
    // grass tufts beyond the edge, as thick as on the map near it, thinning out into the dark (none in the snow)
    if (!K.snowy) {
      const tufts = [];
      for (let z = -12; z < N + 12; z += 0.9) for (let x = -12; x < N + 12; x += 0.9) {
        const dd = dOut(x, z); if (dd <= 0) continue;
        const jx = x + (hash2((x * 9) | 0, (z * 7) | 0) - 0.5) * 0.9, jz = z + (hash2((x * 5) | 0, (z * 13) | 0) - 0.5) * 0.9, t = tAt(jx, jz);
        if (t !== 0 && t !== 1 || hash2((jx * 17) | 0, (jz * 19) | 0) < 0.55 + dd / 16 * 0.4) continue;
        tufts.push(jx, hAt(jx, jz), jz);
      }
      const n = tufts.length / 3;
      if (n) {
        const im = new THREE.InstancedMesh(outerTuft(), floraMaterial(this, 'out', { outside: true }), n);
        const bc = (K.blade || [K.grass2]).map((cc) => new THREE.Color(cc));
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        for (let k = 0; k < n; k++) {
          const x = tufts[k * 3], z = tufts[k * 3 + 2], r = hash2((x * 31) | 0, (z * 29) | 0);
          q.setFromAxisAngle(up, r * 6.283); const sc = 0.8 + r * 0.6; sv.set(sc, sc, sc); p.set(x, tufts[k * 3 + 1] - 0.02, z);
          m.compose(p, q, sv); im.setMatrixAt(k, m); im.setColorAt(k, bc[k % bc.length]);
        }
        im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; this.world.add(im);
      }
    }
    // woods beyond the edge: the map's own kinds and colours; one tree per forest tile, fewer and larger ones where
    // the dark hides them
    const spots = [[], []], tints = treeTints(this.climateKey, K);
    for (let z = -B; z < N + B; z++) for (let x = -B; x < N + B; x++) {
      if (x >= -1 && z >= -1 && x <= N && z <= N) continue;
      if (tAt(x + 0.5, z + 0.5) !== 6) continue;
      const far = dOut(x, z) > 13; if (far && hash2(x * 3, z * 5) < 0.5) continue;
      const jx = x + 0.5 + (hash2(x * 7, z * 3) - 0.5) * 0.8, jz = z + 0.5 + (hash2(x * 5, z * 11) - 0.5) * 0.8;
      const y = hAt(jx, jz); spots[this._treeKind(x, z, y)].push(jx, y, jz, far ? 1.3 : 1);
    }
    const mat2 = floraMaterial(this, 'out', { outside: true, flat: true }), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    outerTrees(this.climateKey).forEach((geo, kind) => {
      const S = spots[kind], n = S.length / 4; if (!n) { geo.dispose(); return; }
      const im = new THREE.InstancedMesh(geo, mat2, n);
      for (let k = 0; k < n; k++) {
        const x = S[k * 4], y = S[k * 4 + 1], z = S[k * 4 + 2], r = hash2((x * 31) | 0, (z * 17) | 0), sc = (0.8 + r * 0.45) * S[k * 4 + 3];
        q.setFromAxisAngle(up, r * 6.283); sv.set(sc, sc * (0.9 + hash2(z, x) * 0.3), sc); p.set(x, y - 0.05, z);
        m.compose(p, q, sv); im.setMatrixAt(k, m); im.setColorAt(k, this._treeTint(tints[kind], x, z, k & 3));
      }
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; this.world.add(im);
    });
  }

  // the land past the edge, a few milliseconds a frame, more of them when the view reaches known ground by the edge
  _growOuter() {
    const F = this.game.fog, N = this.N, R = 14, t0 = performance.now(), o = this.camera.position, p = this._growV || (this._growV = new THREE.Vector3());
    let x0 = N, x1 = 0, z0 = N, z1 = 0;
    for (let k = 0; k < 4; k++) {   // (the view's corners on the lowest ground)
      p.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, 0.5).unproject(this.camera).sub(o);
      const t = p.y < 0 ? (-3.2 - o.y) / p.y : 1e4, x = o.x + p.x * t, z = o.z + p.z * t;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    let now = false;
    if (x0 < 1 || z0 < 1 || x1 > N - 1 || z1 > N - 1) {
      now = !F;
      x0 = clamp(Math.floor(x0) - R, 0, N - 1); z0 = clamp(Math.floor(z0) - R, 0, N - 1); x1 = clamp(Math.ceil(x1) + R, 0, N - 1); z1 = clamp(Math.ceil(z1) + R, 0, N - 1);
      for (let z = z0; z <= z1 && !now; z++) for (let x = x0; x <= x1; x++) if (F[z * N + x] && (x < R || z < R || x >= N - R || z >= N - R)) { now = true; break; }
    }
    // (a worker is at it: the page starts on its own only when that takes long)
    const w = this._outerWait; if (w) { if (!w.since) w.since = t0; if (t0 - w.since < (now ? 150 : 1500)) return; this._outerWait = null; }
    try {
      do if (this._outerWork.next().done) { this._outerWork = null; return; } while (performance.now() - t0 < (now ? 12 : 3));
    } catch (err) { this._outerWork = null; console.warn('[Renderer] outer land', err); }
  }

  *_buildBorderHills(ahead) {
    this.shared.uEdge.value = 0; this.skyU.uSkyDim.value = 1;
    { const O = this.game && this.game.map && this.game.map.outer; if (O) { yield* this._buildOuter(O, ahead); return; } }
    const N = this.N, H = this._heights, W = N + 1, B = 40, S = 1;      // ring width (tiles), grid step
    const edgeH = (x, z) => { const cx = clamp(Math.round(x), 0, N), cz = clamp(Math.round(z), 0, N); return H[cz * W + cx]; };
    // (owner 2026-12-11: no "you are inside the borders" feel) the world runs on past the edge: the ground keeps its
    // own height for a while (how far wanders with noise, so there is no straight line) before it rises into hills,
    // and water at the edge flows on outward, winding a little, so rivers and seas do not stop at a wall
    const side = (x, z) => { const ox = x < 0 ? -x : x > N ? x - N : 0, oz = z < 0 ? -z : z > N ? z - N : 0; return ox >= oz ? 0 : 1; };
    // (owner 2026-12-11: "dış çevre de değişmesi lazım") the land beyond the edge differs per map and per direction:
    // around the map a few seeded control points each pick alpine peaks, low hills, flat lowland, open sea or
    // stepped mesas; they blend smoothly with the angle, so one side may be mountains and another a coast
    let sseed = 0; for (let k = 0; k < 24; k++) sseed = (sseed * 31 + Math.round(H[((k * 7919) % (W * W))] * 1000)) | 0;
    const shh = (k) => { let h = Math.imul(sseed ^ (k * 2654435761), 1274126177); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
    const SO = shh(1) * 500, NC = 5, CTL = [];
    const STY = [[1, 1, 0, 0], [0.35, 0.15, 0, 0], [0.15, 0.05, 0, 0], [0.2, 0, 1, 0], [0.7, 0.35, 0, 1]];   // [top, mountains, sea, mesa]
    for (let k = 0; k < NC; k++) CTL.push(STY[(shh(10 + k) * STY.length) | 0]);
    const styleAt = (x, z) => {
      let a = (Math.atan2(z - N / 2, x - N / 2) / (Math.PI * 2) + 1 + shh(3)) % 1 * NC; const i0 = Math.floor(a) % NC, i1 = (i0 + 1) % NC; let t = a - Math.floor(a); t = t * t * (3 - 2 * t);
      const A = CTL[i0], Bq = CTL[i1]; return [A[0] + (Bq[0] - A[0]) * t, A[1] + (Bq[1] - A[1]) * t, A[2] + (Bq[2] - A[2]) * t, A[3] + (Bq[3] - A[3]) * t];
    };
    const hAt = (x, z) => {
      const ox = x < 0 ? -x : x > N ? x - N : 0, oz = z < 0 ? -z : z > N ? z - N : 0;
      const d = Math.max(ox, oz);
      if (d <= 0) return edgeH(x, z);
      const sd = side(x, z);
      const wob = (vnoise(d * 0.045 + (sd ? 13 : 57), (sd ? x : z) * 0.02 + 3) - 0.5) * Math.min(d, 40) * 0.5;
      const e = sd ? edgeH(x + wob, z) : edgeH(x, z + wob);
      if (e < 0) return e;
      const n1 = vnoise(x * 0.06 + 11 + SO, z * 0.06 + 5), n2 = vnoise(x * 0.17 + 3, z * 0.17 + 29 + SO);
      const s0 = 2 + vnoise(x * 0.035 + 23, z * 0.035 + 61) * 14 + vnoise(x * 0.11 + 7, z * 0.11 + 2) * 6;
      const rise = clamp((d - s0) / 34, 0, 1), foot = rise * rise * (3 - 2 * rise);
      const top = 2.6 + n1 * 6.5 + n2 * 1.6 + Math.min(1, Math.max(0, (d - 20) / 24)) * 2.5;
      const far = Math.min(1, Math.max(0, (d - 22) / 70)), mtn = far === 0 ? 0 : far * (0.4 + far * 0.6) * (vnoise(x * 0.011 + 71 + SO, z * 0.011 + 13) * 30 + vnoise(x * 0.034 + 5, z * 0.034 + 41 + SO) * 10 + Math.pow(vnoise(x * 0.02 + 9 + SO, z * 0.02 + 3), 3) * 18);
      const roll = (n2 - 0.5) * 0.5 * Math.min(1, d / 6);
      // near water that runs on outward, the land stays low (river banks, a coast), not a wall
      let wd = 12; for (let k = 1; k < 12; k++) { const a = sd ? edgeH(x + wob + k, z) : edgeH(x, z + wob + k), b = sd ? edgeH(x + wob - k, z) : edgeH(x, z + wob - k); if (a < 0 || b < 0) { wd = k; break; } }
      const bank = clamp((wd - 1) / 10, 0, 1), bk = bank * bank * (3 - 2 * bank);
      const base = Math.max(e, 0.05), st = styleAt(x, z);
      let hh = base + roll * (1 - foot) + (foot * top * st[0] + mtn * st[1]) * bk;
      if (st[3] > 0.01) { const q = Math.floor(hh / 2.6) * 2.6, fr = hh - q; hh += ((q + Math.min(1, fr * 4) * 2.6 * 0.15) - hh) * st[3] * foot; }
      hh = Math.max(hh, 0.12);
      if (st[2] > 0.01) { const sea = clamp((d - s0 * 0.6) / 10, 0, 1) * st[2]; hh = hh + (-1.3 - hh) * sea * sea * (3 - 2 * sea); }
      return hh;
    };
    const distOut = (x, z) => Math.max(x < 0 ? -x : x > N ? x - N : 0, z < 0 ? -z : z > N ? z - N : 0);
    // signed: outside the map the distance to it, inside MINUS the distance to the nearest edge. (The grids pick
    // their cells with it; distOut is 0 everywhere inside, so the near grid used to cover the WHOLE map 0.3 under
    // the terrain - wasted triangles, and it showed through wherever a foundation lowered the ground.)
    const sdist = (x, z) => { const o = distOut(x, z); return o > 0 ? o : -Math.min(x, z, N - x, N - z); };
    const G = this._ground, edge = this._layers, mat = groundMaterial(this, this.climateKey, { outside: true });
    // one grid over [-R, N+R] with step S; keep(cellDist) picks the cells; drop lowers it (the far grid sits
    // a little under the near one where they overlap, so no seam shows)
    // Adjacent near-grid normals share the same midpoint samples. Keep
    // doubles so the subtraction is identical to evaluating hAt twice.
    const stride = N + 2 * B + 3;
    const samples = new Float64Array(stride * stride).fill(NaN);
    const midpoint = (x, z) => {
      const i = (z + B + 1) * stride + x + B + 1;
      return Number.isNaN(samples[i]) ? (samples[i] = hAt(x, z)) : samples[i];
    };
    const self = this;
    const grid = function* (R, S, keep, drop, near) {
      const C = Math.round((N + 2 * R) / S) + 1, verts = [], idx = [], id = new Int32Array(C * C).fill(-1);
      const cellOk = (i, j) => i >= 0 && j >= 0 && i < C - 1 && j < C - 1 && keep(sdist(-R + (i + 0.5) * S, -R + (j + 0.5) * S));
      for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
        if (!i && j % 16 === 0) yield;
        if (!cellOk(i, j) && !cellOk(i - 1, j) && !cellOk(i, j - 1) && !cellOk(i - 1, j - 1)) continue;
        const x = -R + i * S, z = -R + j * S;
        id[j * C + i] = verts.length / 3;
        // (near grid: only its part under the map is lowered; at the edge it meets the map's own heights)
        verts.push(x, hAt(x, z) - (near ? (distOut(x, z) > 0 || !(x > 0 && z > 0 && x < N && z < N) ? 0 : drop) : drop), z);
      }
      for (let j = 0; j < C - 1; j++) for (let i = 0; i < C - 1; i++) {
        if (!cellOk(i, j)) continue;
        const a = id[j * C + i], b = id[j * C + i + 1], cc = id[(j + 1) * C + i], d = id[(j + 1) * C + i + 1];
        idx.push(a, cc, b, b, cc, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setIndex(idx);
      if (near) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(verts.length), 3));
      else geo.computeVertexNormals();
      const nrm = geo.attributes.normal.array, nv = verts.length / 3, lay = new GroundLayers(nv, self.climateKey);
      yield;
      if (near) {   // normals from the height field itself (as the map's terrain has them): no shading seam at the edge
        for (let v = 0; v < nv; v++) {
          if (v % 768 === 0) yield;
          const x = verts[v * 3], z = verts[v * 3 + 2], gx = (midpoint(x + 1, z) - midpoint(x - 1, z)) / 2, gz = (midpoint(x, z + 1) - midpoint(x, z - 1)) / 2, l = Math.hypot(gx, 1, gz);
          nrm[v * 3] = -gx / l; nrm[v * 3 + 1] = 1 / l; nrm[v * 3 + 2] = -gz / l;
        }
      }
      for (let v = 0; v < nv; v++) {
        if (v % 2048 === 0) yield;
        const x = verts[v * 3], y = verts[v * 3 + 1] + drop, z = verts[v * 3 + 2], ny = nrm[v * 3 + 1];
        lay.set(v, G.weigh(x, z, y, ny, lay.w)); lay.hollow(v, 1);
        // the first tiles out take the layers of the map's edge, so the ground runs on without a line
        const dd = distOut(x, z);
        if (near && dd < 18) {
          const t = 1 - clamp(dd / (8 + vnoise(x * 0.05 + 9, z * 0.05 + 4) * 10), 0, 1);
          if (t > 0) lay.blend(v, edge, clamp(Math.round(z), 0, N) * W + clamp(Math.round(x), 0, N), t * t * (3 - 2 * t));
        }
      }
      lay.attach(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 1;
      this.world.add(mesh);
      return mesh;
    };
    yield* grid.call(this, B, 2, (d) => d > -2, 0.6, true);           // near hills: 2-tile cells, reaching 2 tiles under the map's edge (0.6 below it)
    yield* grid.call(this, 340, 8, (d) => d >= 34, 0.6);              // far mountains to the horizon: 8-tile cells (cheap), under the fog
    yield;
    // pines on the lower, not too steep slopes
    const spots = [];
    for (let z = -B + 1; z < N + B - 1; z += 2.1) for (let x = -B + 1; x < N + B - 1; x += 2.1) {
      const ox = x < 0 ? -x : x > N ? x - N : 0, oz = z < 0 ? -z : z > N ? z - N : 0, d = Math.max(ox, oz);
      if (d < 3) continue;
      const jx = x + (hash2((x * 7) | 0, (z * 7) | 0) - 0.5) * 1.3, jz = z + (hash2((x * 13) | 0, (z * 3) | 0) - 0.5) * 1.3;
      // the woods thicken gradually with distance (where they start wanders), so they do not begin in a line at the edge
      const tStart = 2 + vnoise(jx * 0.05 + 77, jz * 0.05 + 19) * 16, dens = clamp((d - tStart) / 14, 0, 1);
      if (vnoise(jx * 0.09 + 50, jz * 0.09 + 20) < 0.48 || hash2((jx * 5) | 0, (jz * 5) | 0) < 0.25 + (1 - dens) * 0.75) continue;
      const y = hAt(jx, jz), slope = Math.abs(hAt(jx + 0.6, jz) - y) + Math.abs(hAt(jx, jz + 0.6) - y);
      if (y < 0.3 || y > 6.4 || slope > 1.1) continue;
      spots.push(jx, y, jz);
    }
    const n = spots.length / 3; if (!n) return;
    // (cheap pines: two 6-sided tiers on a short dark base, ~26 triangles, no shadows)
    const pineGeo = this._foliageGeo([new THREE.CylinderGeometry(0.06, 0.1, 0.5, 4).translate(0, 0.25, 0), new THREE.ConeGeometry(0.62, 1.2, 6, 1, true).translate(0, 1.05, 0), new THREE.ConeGeometry(0.44, 1.0, 6, 1, true).translate(0, 1.8, 0)]);
    const leaf = new THREE.InstancedMesh(pineGeo, this.patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), { outside: true }), n);
    const pc = (this.climate || CLIMATES.temperate).pine.map((c) => new THREE.Color(c));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < n; k++) {
      const x = spots[k * 3], y = spots[k * 3 + 1], z = spots[k * 3 + 2], r = hash2((x * 31) | 0, (z * 17) | 0);
      q.setFromAxisAngle(up, r * 6.283); const sc = 0.9 + r * 0.8; s.set(sc, sc * (0.9 + hash2(k, 3) * 0.4), sc); p.set(x, y - 0.05, z);
      m.compose(p, q, s); leaf.setMatrixAt(k, m); leaf.setColorAt(k, pc[k & 3]);
    }
    leaf.castShadow = false; leaf.receiveShadow = false; leaf.frustumCulled = false; this.world.add(leaf);
  }

  // a ground chunk's bounding sphere from the heights of its own vertices (around its box, a hair wider)
  _terrBound(m) {
    const { x0, z0, x1, z1 } = m, W = this.N + 1, H = this._heights;
    this._terrDirty = true;
    let lo = Infinity, hi = -Infinity;
    for (let z = z0; z <= z1; z++) for (let x = x0, i = z * W + x0; x <= x1; x++, i++) { const h = H[i]; if (h < lo) lo = h; if (h > hi) hi = h; }
    const s = m.sphere;
    s.center.set((x0 + x1) / 2, (lo + hi) / 2, (z0 + z1) / 2);
    s.radius = Math.hypot((x1 - x0) / 2, (hi - lo) / 2, (z1 - z0) / 2) + 0.4;   // (rock vertices stand a little off the grid)
  }
  // the ground's shader program failed on this GPU (three marks it not runnable, and the map shows no ground at all):
  // swap in simpler materials, one step each time the last one fails too - plain lit ground without the painted soil,
  // then without shadows, then unlit vertex colours. A WeakMap lookup per frame while nothing fails.
  _checkTerrain(gl) {
    const t = this.terrain, p = this.renderer.properties.get(t.material).currentProgram;
    if (!p || !p.diagnostics || p.diagnostics.runnable !== false || gl.isContextLost() || (t.gstep | 0) >= 3) return;
    const step = t.gstep = (t.gstep | 0) + 1, old = t.material;
    const mat = step < 3 ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshBasicMaterial({ vertexColors: true });
    if (step >= 2) t.receiveShadow = false;
    this.patchMaterial(mat);
    t.material = mat; old.dispose();
    if (this.gfail.length < 6) this.gfail.push('ground>' + ['', 'plain', 'noshadow', 'basic'][step]);
    console.warn('[Renderer] the ground shader failed on this GPU: simpler ground, step ' + step);
  }
  _cullTerrain(fr) {
    if (!this._terrChunks || (!this._terrDirty && this._worldBatches.projection.equals(this._frM))) return;
    this._terrDirty = false;
    const mesh = this.terrain, list = mesh.chunks, prev = mesh.previous;
    list.length = 0;
    for (const c of this._terrChunks) if (fr.intersectsSphere(c.sphere)) {
      c.depth = this._worldBatches.point.copy(c.sphere.center).applyMatrix4(this._frM).z;
      list.push(c);
    }
    list.sort((a, b) => a.depth - b.depth || a.id - b.id);
    mesh.visible = list.length > 0;
    if (list.length === prev.length && list.every((c, i) => c === prev[i])) return;
    mesh.previous = list; mesh.chunks = prev;
    const g = mesh.geometry, idx = g.index;
    let n = 0;
    for (const c of list) { idx.array.set(c.indices, n); n += c.indices.length; }
    g.setDrawRange(0, n);
    if (n) {
      idx.clearUpdateRanges();
      idx.addUpdateRange(0, n);
      idx.needsUpdate = true;
    }
  }
  // the sim changed heights in a rectangle of vertices (a levelled foundation): move those terrain vertices and
  // recompute their normals (the heights array is shared with the sim, units and buildings follow by themselves)
  _patchTerrain(r) {
    const t = this.terrain; if (!t || !r || !this._seat) return;
    const N = this.N, W = N + 1, H = this._heights, pos = t.geometry.attributes.position, nrm = t.geometry.attributes.normal;
    const x0 = Math.max(0, r.x0 - 1), z0 = Math.max(0, r.z0 - 1), x1 = Math.min(N, r.x1 + 1), z1 = Math.min(N, r.z1 + 1);
    // (2026-12-11) the view keeps its own coast-smoothed copy of the heights: take the sim's new ground (a building's
    //  level pad) into it first, or the patch redrew the old slope and the pad never showed; the shore keeps its smoothing
    { const S = this.game && this.game.map && this.game.map.heights; if (S && S !== H) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = z * W + x; if (S[i] > -0.05) H[i] = S[i] + this._ground.lifted[i]; } }
    const h = (x, z) => H[clamp(z, 0, N) * W + clamp(x, 0, N)];
    // (every building asks for its patch and most find the ground as it already is: what really changed is tracked,
    //  so an unchanged patch uploads nothing and re-seats nothing)
    const P = pos.array, Q = nrm.array, seat = this._seat, lay = this._layers, at = t.geometry.attributes;
    let pLo = 1e9, pHi = -1, nLo = 1e9, nHi = -1;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * W + x, j = i * 3;
      if (P[j + 1] !== H[i]) {
        P[j + 1] = H[i];
        if (i < pLo) pLo = i; pHi = i;
        // decor and trees sit on the lowest ground within their radius (under a tile): every tile this vertex reaches
        for (let tz = Math.max(0, z - 2), tzE = Math.min(N - 1, z + 1); tz <= tzE; tz++) for (let tx = Math.max(0, x - 2), txE = Math.min(N - 1, x + 1); tx <= txE; tx++) seat[tz * N + tx] = 3;
      }
      const nx = h(x - 1, z) - h(x + 1, z), nz = h(x, z - 1) - h(x, z + 1), l = Math.hypot(nx, 2, nz);
      const a = Q[j], b = Q[j + 1], c = Q[j + 2];
      Q[j] = nx / l; Q[j + 1] = 2 / l; Q[j + 2] = nz / l;
      if (Q[j] !== a || Q[j + 1] !== b || Q[j + 2] !== c) {
        if (i < nLo) nLo = i; nHi = i;
        lay.set(i, this._ground.weigh(x, z, H[i], Q[j + 1], lay.w));   // (a levelled bank is no cliff any more)
      }
    }
    this._terrRange(pos, pLo, pHi);
    for (const q of [nrm, at.aDry, at.aGa, at.aGb, at.color]) this._terrRange(q, nLo, nHi);
    if (pHi >= pLo && this._terrChunks) {   // (heights moved: the chunks that hold these vertices get their bounds again)
      const TC = TERRAIN_CHUNK, nC = this._terrNC;
      for (let cz = Math.max(0, Math.floor((z0 - 1) / TC)), czE = Math.min(nC - 1, Math.floor(z1 / TC)); cz <= czE; cz++)
        for (let cx = Math.max(0, Math.floor((x0 - 1) / TC)), cxE = Math.min(nC - 1, Math.floor(x1 / TC)); cx <= cxE; cx++) this._terrBound(this._terrChunks[cz * nC + cx]);
    }
    if (this.embers && pHi >= pLo) this.embers.settle(x0, z0, x1, z1);
    // re-seat decor (grass, flowers, rocks) and standing trees inside the levelled area so they never float above a lowered bank
    // (only on tiles whose ground moved since they were last seated: what stands on the others is where it would be put again)
    const idx = this._decorMeshes ? this._decorIdx : null, ms = this._decorMeshes, metas = this._decorMeta, tIdx = this.trees ? this._treeIdx : null;
    const tx1 = Math.min(N - 1, x1), tz1 = Math.min(N - 1, z1);
    for (let tz = z0; tz <= tz1; tz++) for (let tx = x0; tx <= tx1; tx++) {
      const key = tz * N + tx, f = seat[key];
      if (f & 1) {
        seat[key] = f & 2;
        const list = idx && idx.get(key);
        if (list) for (let k = 0; k < list.length; k++) {
          const p = list[k], mi = p >> 16, ii = p & 0xffff, m = ms[mi], arr = m.instanceMatrix.array, off = ii * 16;
          if (arr[off] === 0 && arr[off + 5] === 0 && arr[off + 10] === 0) continue; // hidden under a building
          const x = arr[off + 12], z = arr[off + 14], mt = metas && metas[mi];
          if (mt && mt[ii * 2] < 0) continue;   // (lily pads lie on the water)
          const rad = mt ? mt[ii * 2] : 0, sink = mt ? mt[ii * 2 + 1] : -0.02;
          const old = arr[off + 13];
          arr[off + 13] = this.slopeGroundY(x, z, rad) + sink;
          if (arr[off + 13] !== old) { m.instanceMatrix.needsUpdate = true; this._worldBatches.dirty = true; }
        }
      }
      const tl = tIdx && tIdx.get(key);
      if (tl) for (let k = 0; k < tl.length; k++) {
        const rec = tl[k];
        if (rec.fall >= 0 || rec.x < x0 || rec.x > x1 || rec.z < z0 || rec.z > z1) continue;
        const y = f & 2 ? this.slopeGroundY(rec.x, rec.z, 0.2) - 0.04 : rec.y;
        // (the matrix is the one already there unless the ground or the wood left in the tree changed)
        if (y === rec.y && rec.e.amount === rec.amt) continue;
        rec.y = y; rec.amt = rec.e.amount;
        this._setTree(rec, this._amtScale(rec), 0);
      }
      // (a tile on the far edge of the box is only partly inside it: its trees beyond the edge are still to be seated)
      if ((f & 2) && tx + 1 <= x1 && tz + 1 <= z1) seat[key] &= 1;
    }
  }
  // part of a terrain attribute changed (vertices lo..hi): only that span is sent to the GPU, not the whole map's
  // buffer (three r160 update ranges; the spans of one frame are joined; without them everything is sent as before)
  _terrRange(attr, lo, hi) {
    if (hi < lo) return;   // (nothing moved: nothing to send)
    attr.needsUpdate = true;
    const R = attr.updateRanges;
    if (!R || !attr.addUpdateRange) return;
    let s = lo * attr.itemSize, e = (hi + 1) * attr.itemSize;
    for (let i = R.length - 1; i >= 0; i--) {
      const r = R[i];
      if (s > r.start + r.count || e < r.start) continue;
      if (r.start < s) s = r.start;
      if (r.start + r.count > e) e = r.start + r.count;
      R.splice(i, 1); i = R.length;   // (the grown span may now touch another one)
    }
    if (R.length >= 8) { for (const r of R) { if (r.start < s) s = r.start; if (r.start + r.count > e) e = r.start + r.count; } R.length = 0; }
    attr.addUpdateRange(s, e - s);
  }
  // standing trees by tile (z * N + x, clamped into the map), so a terrain patch visits only its own box
  _treeIdxAdd(rec) {
    const N = this.N, key = clamp(Math.floor(rec.z), 0, N - 1) * N + clamp(Math.floor(rec.x), 0, N - 1);
    let l = this._treeIdx.get(key);
    if (!l) this._treeIdx.set(key, l = []);
    l.push(rec);
  }
  _treeIdxDel(rec) {
    const N = this.N, key = clamp(Math.floor(rec.z), 0, N - 1) * N + clamp(Math.floor(rec.x), 0, N - 1), l = this._treeIdx && this._treeIdx.get(key);
    if (!l) return;
    const i = l.indexOf(rec);
    if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); }
    if (!l.length) this._treeIdx.delete(key);
  }

  *_buildWater(ahead) { yield* buildWater(this, ahead && ahead.water); }

  _foliageGeo(parts) {
    const gs = parts.map((g) => (g.index ? g.toNonIndexed() : g));
    const geo = mergeGeometries(gs);
    geo.computeBoundingBox();
    const p = geo.attributes.position, y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.62 + 0.5 * ((p.getY(i) - y0) / (y1 - y0));
      c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
  }

  _addToWorldChunk(mesh, cx, cz) {
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.updateMatrix();
    mesh.matrixWorld.copy(mesh.matrix);
    mesh.matrixWorldNeedsUpdate = false;
    if (!this._worldMacro) { this.world.add(mesh); return; }
    const key = Math.floor(cx / WORLD_MACRO) + ',' + Math.floor(cz / WORLD_MACRO);
    let wc = this._worldMacro.get(key);
    if (!wc) {
      const group = new THREE.Group();
      group.visible = false;   // source data only, drawn by WorldBatches
      group.matrixAutoUpdate = false; group.matrixWorldAutoUpdate = false;
      group.updateMatrix(); group.matrixWorld.copy(group.matrix); group.matrixWorldNeedsUpdate = false;
      this.world.add(group);
      this._worldMacro.set(key, wc = { group, box: new THREE.Box3(), sphere: new THREE.Sphere() });
    }
    wc.group.add(mesh);
    const bs = mesh.boundingSphere;
    if (bs) {
      const r = bs.radius + 2, p = this._wPt;
      wc.box.expandByPoint(p.set(bs.center.x - r, bs.center.y - r, bs.center.z - r));
      wc.box.expandByPoint(p.set(bs.center.x + r, bs.center.y + r, bs.center.z + r));
      wc.box.getBoundingSphere(wc.sphere);
    }
  }

  _buildTrees() {
    this.trees = new Map(); this._treeIdx = new Map();
    this._falling = [];
    const list = [];
    for (const e of this.game.entities.values()) if (e.kind === 'resource' && e.type === 'tree') list.push(e);
    const mat = floraMaterial(this, 'tree', { flat: true, lean: 0.05, glow: 0.05 });
    const shapes = treeShapes(this.climateKey);   // (trunk and crown in one mesh: one draw per shape)
    // Trees are drawn in chunks of TREE_CHUNK x TREE_CHUNK tiles, each its own instanced mesh with a bounding
    // sphere: the camera and the sun's shadow camera skip every chunk they do not see (one mesh for the whole map
    // drew all forests twice a frame, the biggest GPU cost on large maps).
    // (owner 2026-12-12: the round low-poly tree mixed in, in stands, for variety) pines mostly up high, round trees
    // mostly low; a slow noise turns whole stands to the other kind
    const kindOf = (e) => (e.variant & 8 ? (e.variant & 4 ? 1 : 0) : this._treeKind(e.x, e.z, this.heightAt(e.x, e.z)));   // (the sim decides the kind: wood differs)
    const keyOf = (kind, form, x, z) => kind + ':' + form + ':' + Math.floor(x / TREE_CHUNK) + ':' + Math.floor(z / TREE_CHUNK);
    const caps = new Map();
    for (const e of list) { const k = keyOf(kindOf(e), this._treeForm(e.x, e.z), e.x, e.z); caps.set(k, (caps.get(k) || 0) + 1); }
    const mk = (geo, mat, n, cx, cz) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // (fixed sphere around the chunk: trees only ever shrink or fall inside it)
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 3, cz), TREE_CHUNK * 0.75 + 3);
      this._addToWorldChunk(m, cx, cz);
      return m;
    };
    this.treeMeshes = new Map();
    // the chunk of a tree, made when first needed (room for a few trees added later)
    this._treeChunk = (kind, form, x, z) => {
      const key = keyOf(kind, form, x, z);
      let tm = this.treeMeshes.get(key);
      if (!tm) {
        const n = (caps.get(key) || 0) + 24, cx = (Math.floor(x / TREE_CHUNK) + 0.5) * TREE_CHUNK, cz = (Math.floor(z / TREE_CHUNK) + 0.5) * TREE_CHUNK;
        tm = { leaf: mk(shapes[kind][form], mat, n, cx, cz), n: 0, cap: n, kind };
        this._treeLook(tm);   // (a generated tree if its file has loaded already)
        this.treeMeshes.set(key, tm);
      }
      return tm;
    };
    this._leafCols = treeTints(this.climateKey, this.climate || CLIMATES.temperate);
    for (const e of list) this._addTree(e);
    for (const tm of this.treeMeshes.values()) {
      tm.leaf.instanceMatrix.needsUpdate = true;
      if (tm.leaf.instanceColor) tm.leaf.instanceColor.needsUpdate = true;
    }
    this._treeScan = 0;
    this._treeV = treeVersion();
    try { loadTrees(); } catch (err) { /* procedural trees */ }
  }

  // a tree chunk in a generated, textured tree look (glb-models.js; off today): the climate colour only tints it lightly
  _treeLook(tm) {
    const gg = treeGeo(tm.kind);
    if (!gg || !gg.whole || tm.look === gg) return;
    this._worldBatches.dirty = true;
    tm.look = gg;
    this._treeTexMat = this._treeTexMat || [];
    let m = this._treeTexMat[tm.kind];
    if (!m) m = this._treeTexMat[tm.kind] = this.patchMaterial(new THREE.MeshLambertMaterial({ map: gg.map }), { sway: 0.03, hide: true });
    tm.leaf.geometry = gg.whole; tm.leaf.material = m;
    if (tm.leaf.instanceColor) {
      const a = tm.leaf.instanceColor.array;
      for (let i = 0; i < a.length; i++) a[i] = 0.72 + 0.28 * Math.min(1, a[i] * 2.2);
      tm.leaf.instanceColor.needsUpdate = true;
    }
    tm.tex = true;
  }

  // which of the two shapes of its kind a tree has: stands of one shape with a few of the other among them
  _treeForm(x, z) {
    return (vnoise(x * 0.07 + 5, z * 0.07 + 33) > 0.52 ? 1 : 0) ^ (hash2(x * 2.7, z * 1.9) > 0.8 ? 1 : 0);
  }

  // 1 = pine, 0 = round tree: by height, a slow noise flips some stands so both kinds show up in places (view only)
  _treeKind(x, z, y) {
    const n = vnoise(x * 0.05 + 13, z * 0.05 + 71);
    return y > 3.0 ? (n < 0.3 ? 0 : 1) : (n > 0.62 ? 1 : 0);
  }

  // a whole grove takes one group of colours (neighbouring groups mingle over a few tiles), its trees vary inside it
  _treeTint(groups, x, z, v) {
    const gn = vnoise(x * 0.045 + 91, z * 0.045 + 57) * 1.5 - 0.25 + (hash2(z * 1.3, x * 2.1) - 0.5) * 0.4;
    return groups[clamp(Math.floor(gn * groups.length), 0, groups.length - 1)][v];
  }

  _addTree(e) {
    if (!this.treeMeshes || this.trees.has(e.id)) return;
    // off the middle of its tile (no rows), and smaller towards the rim of the wood (no hard block)
    const x = e.x + (hash2(e.x * 4.7, e.z * 2.3) - 0.5) * 0.6, z = e.z + (hash2(e.x * 1.9, e.z * 6.1) - 0.5) * 0.6;
    const N = this.N, at = this.game.resAt, tx = Math.floor(e.x), tz = Math.floor(e.z);
    let near = at ? 0 : 6;
    if (at) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if ((!i && !j) || tx + i < 0 || tx + i >= N) continue; const o = this.game.entities.get(at[(tz + j) * N + tx + i]); if (o && o.type === 'tree') near++; }
    const y = this.slopeGroundY(x, z, 0.2);
    const kind = e.variant & 8 ? (e.variant & 4 ? 1 : 0) : this._treeKind(e.x, e.z, y);   // (old saves: by height and noise)
    const tm = this._treeChunk(kind, this._treeForm(e.x, e.z), e.x, e.z);
    if (tm.n >= tm.cap) return;
    const v = (e.variant | 0) & 3;
    const h = hash2(e.x * 3.3, e.z * 5.1);
    const rec = {
      e, kind, tm, idx: tm.n++, x, y: y - 0.04, z,
      s: (e.scale || 1) * (0.85 + v * 0.09 + h * 0.2) * (0.76 + near * 0.035), sy: 0.9 + hash2(e.z, e.x) * 0.3,
      rot: h * Math.PI * 2, amt: e.amount, fall: -1,
    };
    this.trees.set(e.id, rec); this._treeIdxAdd(rec);
    tm.leaf.count = tm.n;
    this._setTree(rec, this._amtScale(rec), 0);
    const c = this._treeTint(this._leafCols[kind], e.x, e.z, v).clone().multiplyScalar(0.92 + h * 0.18);
    rec.col = c.clone();
    if (tm.tex) { c.r = 0.72 + 0.28 * Math.min(1, c.r * 2.2); c.g = 0.72 + 0.28 * Math.min(1, c.g * 2.2); c.b = 0.72 + 0.28 * Math.min(1, c.b * 2.2); }
    tm.leaf.setColorAt(rec.idx, c);
    if (tm.leaf.instanceColor) tm.leaf.instanceColor.needsUpdate = true;
  }

  _amtScale(rec) {
    const e = rec.e;
    const m = e.maxAmount || e.amount || 1;
    return 0.72 + 0.28 * clamp((e.amount || 0) / m, 0, 1);
  }

  _setTree(rec, mul, tilt) {
    this._worldBatches.dirty = true;
    const d = this._dummy, tm = rec.tm;
    d.position.set(rec.x, rec.y, rec.z);
    d.rotation.set(tilt, rec.rot, 0);
    const s = rec.s * mul;
    d.scale.set(s, s * rec.sy, s);
    d.updateMatrix();
    tm.leaf.setMatrixAt(rec.idx, d.matrix);
    tm.leaf.instanceMatrix.needsUpdate = true;
  }

  _fellTree(e) {
    const rec = this.trees && this.trees.get(e.id);
    if (!rec || rec.fall >= 0) return;
    rec.fall = 0;
    this._falling.push(rec);
    if (this._fogAt(rec.x, rec.z) === 2) {
      this.fx.burst(leafBurstKind(this.climateKey), rec.x, rec.y + 1.4, rec.z);
      this.fx.burst('wood', rec.x, rec.y + 0.3, rec.z);
    }
  }

  _updateTrees(dt) {
    if (!this.treeMeshes) return;
    // generated tree models arrived: every chunk swaps its trunk / crown look (instances stay as they are)
    if (this._treeV !== treeVersion()) {
      this._treeV = treeVersion();
      for (const tm of this.treeMeshes.values()) this._treeLook(tm);
    }
    // falling animation
    for (let i = this._falling.length - 1; i >= 0; i--) {
      const rec = this._falling[i];
      rec.fall += dt;
      const t = rec.fall;
      if (t >= 1.5) {
        this._setTree(rec, 0, 0); this._dropDecor(Math.floor(rec.z) * this.N + Math.floor(rec.x), 'leaves');
        this.trees.delete(rec.e.id); this._treeIdxDel(rec);
        this._falling.splice(i, 1);
        if (this._fogAt(rec.x, rec.z) === 2) this.fx.burst('dust', rec.x, rec.y + 0.1, rec.z);
      } else {
        const k = Math.min(t / 0.9, 1);
        const mul = t > 1.0 ? 1 - (t - 1.0) / 0.5 : 1;
        this._setTree(rec, this._amtScale(rec) * Math.max(mul, 0.001), k * k * 1.45);
      }
    }
    // amount-based shrink (throttled)
    this._treeScan -= dt;
    if (this._treeScan <= 0) {
      this._treeScan = 0.5;
      for (const rec of this.trees.values()) {
        if (rec.fall >= 0) continue;
        if (rec.e.amount !== rec.amt) { rec.amt = rec.e.amount; this._setTree(rec, this._amtScale(rec), 0); }
      }
    }
  }

  // small plants and stones (flora.js says what grows where), drawn in chunks like the trees
  *_buildDecor() {
    const N = this.N, d = this._dummy, K = this.climate || CLIMATES.temperate, CH = 32, cs = Math.ceil(N / CH);
    const rnd = mulberry((this.game.cfg && this.game.cfg.seed) || 1337);
    const chunks = {};
    const plant = (kind, x, y, z, turn, s, stretch, col, rad, sink) => {
      const bk = chunks[kind] || (chunks[kind] = new Map()), ck = Math.floor(z / CH) * cs + Math.floor(x / CH);
      let c = bk.get(ck);
      if (!c) bk.set(ck, c = { mats: [], cols: [], meta: [], box: new THREE.Box3() });
      d.position.set(x, y, z); d.rotation.set(0, turn, 0); d.scale.set(s, s * stretch, s); d.updateMatrix();
      c.box.expandByPoint(d.position);
      const m = d.matrix.elements;
      for (let i = 0; i < 16; i++) c.mats.push(m[i]);
      c.cols.push(col.r, col.g, col.b); c.meta.push(rad, sink);
    };
    yield* growPlants(this, this.climateKey, K, vnoise, rnd, plant);
    growLeaves(this, this.climateKey, rnd, plant);
    const kinds = plantKinds(this, this.climateKey, K), low = this.quality === 'low';
    this.decor = { grass: [], flowers: [], rocks: [] };
    this._decorMeshes = []; this._decorMeta = [];
    for (const [kind, [shape, mat, cast]] of Object.entries(kinds)) {
      if (!chunks[kind]) { mat.dispose(); continue; }
      const geo = shape.geometry();
      yield;
      for (const c of chunks[kind].values()) {
        const m = new THREE.InstancedMesh(geo, mat, c.mats.length / 16);
        m.instanceMatrix.array.set(c.mats);
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c.cols), 3);
        m.boundingSphere = c.box.getBoundingSphere(new THREE.Sphere()); m.boundingSphere.radius += 1.5;
        m.castShadow = !!cast; m.receiveShadow = kind !== 'leaves';
        m.name = kind; m.visible = kind === 'stone' || !low;
        this._addToWorldChunk(m, m.boundingSphere.center.x, m.boundingSphere.center.z);
        this.decor[kind === 'stone' ? 'rocks' : kind === 'grass' ? 'grass' : 'flowers'].push(m);
        this._decorMeshes.push(m); this._decorMeta.push(new Float32Array(c.meta));
      }
    }
    d.rotation.set(0, 0, 0);
    // tile -> decor instances (packed meshIndex * 2^16 + instance), so buildings / rails can hide what they cover
    const idx = (this._decorIdx = new Map());
    this._decorMeshes.forEach((m, k) => {
      const arr = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const key = Math.floor(arr[i * 16 + 14]) * N + Math.floor(arr[i * 16 + 12]), a = idx.get(key);
        if (a) a.push(k * 65536 + i); else idx.set(key, [k * 65536 + i]);
      }
    });
    const bs = this.game && this.game.buildings; if (bs) for (const b of bs) if (b && !b.dead) this._hideDecor(b);
  }
  // scale to zero the decor instances of a tile (of one kind only, if given)
  _dropDecor(key, kind) {
    const a = this._decorIdx && this._decorIdx.get(key), Z = this._zeroM || (this._zeroM = new THREE.Matrix4().makeScale(0, 0, 0));
    if (!a) return;
    this._worldBatches.dirty = true;
    for (const p of a) { const m = this._decorMeshes[(p / 65536) | 0]; if (kind && m.name !== kind) continue; m.setMatrixAt(p & 65535, Z); m.instanceMatrix.needsUpdate = true; }
    if (!kind) this._decorIdx.delete(key);
  }
  // no plants or stones on a building's footprint tiles
  _hideDecor(b) {
    if (this.embers && b) this.embers.cover(b);
    if (!this._decorIdx || !b) return;
    const N = this.N, s = b.size || 1, tx0 = b.tx != null ? b.tx : Math.floor(b.x - s / 2), tz0 = b.tz != null ? b.tz : Math.floor(b.z - s / 2);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) this._dropDecor((tz0 + j) * N + tx0 + i);
  }

  // ---------------------------------------------------------------- events -> particles
  _subscribe() {
    const g = this.game, ev = g.events;
    if (!ev || !ev.on) return;
    const on = (n, f) => {
      const w = (p) => { try { f(p || {}); } catch (err) { if (!this._warned) { this._warned = true; console.warn('[Renderer] fx handler', n, err); } } };
      ev.on(n, w); this._subs.push([n, w]);
    };
    const vis = (x, z) => this._fogAt(x, z) === 2;
    on('hit', ({ target, x, y, z, proj }) => {
      const px = x != null ? x : target && target.x, pz = z != null ? z : target && target.z;
      if (px == null || !vis(px, pz)) return;
      const py = y != null ? y : this.groundY(px, pz) + 0.8;
      if (proj === 'cannonball') { this.fx.burst('explosion', px, py, pz); this.fx.burst('flash', px, py, pz); this.fx.burst('debris', px, py - 0.4, pz); this.fx.burst('dust', px, py - 0.5, pz); return; }
      if (proj === 'stone') { this.fx.burst('dust', px, py, pz); this.fx.burst('debris', px, py - 0.4, pz); this.fx.burst('stone', px, py, pz); }
      if (target && target.kind === 'building') this.fx.burst(proj ? 'dust' : 'spark', px, py, pz);
      else if (target && target.kind === 'unit') {
        const siege = target.type === 'ram' || target.type === 'catapult' || target.type === 'cannon' || target.type === 'artillery';
        this.fx.burst(siege ? 'spark' : 'blood', px, py, pz);
      } else this.fx.burst('hit', px, py, pz);
    });
    // a healer's pulse (Game._healTick): soft green motes on the friends she healed that this viewer can see
    on('heal', ({ targets }) => {
      if (!targets || !targets.length || !this.fx.burst) return;
      let n = 0;
      for (const t of targets) {
        if (n >= 6) break;
        if (!t || t.dead || t.aboard || t.garrisoned || !g.isEntityVisible(t)) continue;
        this.fx.burst('heal', t.x, this.groundY(t.x, t.z) + 0.56, t.z); n++;
      }
    });
    on('death', ({ e }) => {
      if (!e || !vis(e.x, e.z)) return;
      const y = this.groundY(e.x, e.z);
      if (e.kind === 'building') {
        const s = (e.size || 2) * 0.35;
        for (let i = 0; i < 4; i++) {
          const ox = (Math.random() - 0.5) * 2 * s, oz = (Math.random() - 0.5) * 2 * s;
          this.fx.burst(i === 0 ? 'explosion' : 'dust', e.x + ox, y + 0.6 + Math.random(), e.z + oz);
        }
        this.fx.burst('smoke', e.x, y + 1.2, e.z);
        const n = Math.min(9, 2 + Math.round((e.size || 2) * 1.5)), r = (e.size || 2) * 0.5;
        for (let i = 0; i < n; i++) {
          const ox = (Math.random() - 0.5) * 2 * r, oz = (Math.random() - 0.5) * 2 * r;
          this.fx.burst(i % 3 === 0 ? 'build' : 'debris', e.x + ox, y + 0.3 + Math.random() * 1.2, e.z + oz);
          if (i % 2 === 0) this.fx.burst('dust', e.x + ox, y + 0.2, e.z + oz);
        }
      } else if (e.kind === 'unit') {
        this.fx.burst('dust', e.x, y + 0.2, e.z);
      }
    });
    on('buildComplete', ({ e }) => {
      if (!e || !vis(e.x, e.z)) return;
      this.fx.burst('build', e.x, this.groundY(e.x, e.z) + 0.6, e.z);
    });
    // "+13" over the drop-off building: the local player's own deposits only, where they can see it
    on('deposit', ({ unit, owner, res, amount }) => {
      if (!unit || owner !== (g.me ?? 0) || !(amount > 0)) return;
      const o = unit.order, ge = (id) => (id != null && g.getEntity ? g.getEntity(id) : null);
      let b = o ? ge(o.dropId) : null;
      if (!b && o) { const t = ge(o.targetId); if (t && t.kind === 'building') b = t; }
      const at = b && !b.dead ? b : unit;
      if (!vis(at.x, at.z)) return;
      const y = this.groundY(at.x, at.z) + (at === b ? Math.min(4.2, 1.3 + (b.size || 1) * 0.36) : 2.2);
      this.floaters.add(at.x, y, at.z, res, amount, at.id, this._fv);
    });
    on('gatherTick', ({ unit, res }) => {
      if (!unit || !vis(unit.x, unit.z)) return;
      if (unit.type === 'fishboat') {
        let x = unit.x, z = unit.z;
        const t = unit.targetId != null && g.getEntity ? g.getEntity(unit.targetId) : null;
        if (t) { x = x + (t.x - x) * 0.55; z = z + (t.z - z) * 0.55; }
        this.fx.burst('splash', x, 0.08, z);
        return;
      }
      const k = res === 'wood' ? 'wood' : res === 'stone' ? 'stone' : res === 'gold' ? 'gold' : null;
      if (!k) return;
      let x = unit.x, z = unit.z;
      const t = unit.targetId != null && g.getEntity ? g.getEntity(unit.targetId) : null;
      if (t) { x = x + (t.x - x) * 0.75; z = z + (t.z - z) * 0.75; }
      this.fx.burst(k, x, this.groundY(x, z) + 0.75, z);
      if (k === 'wood' && Math.random() < 0.35) this.fx.burst(leafBurstKind(this.climateKey), x, this.groundY(x, z) + 1.6, z);
    });
    on('ageUp', ({ owner }) => {
      let x, z;
      const tc = g.buildingsOf ? g.buildingsOf(owner).find((b) => b.type === 'towncenter') : null;
      if (tc) { x = tc.x; z = tc.z; } else { const p = g.players[owner]; if (!p) return; x = p.startX; z = p.startZ; }
      const me = g.me ?? 0;
      if (owner !== me && !vis(x, z)) return;
      const y = this.groundY(x, z);
      this.fx.burst('ageup', x, y + 1.5, z);
      this.fx.burst('ageup', x, y + 3.2, z);
      if (owner !== me) return;
      // celebration: golden bursts ripple outward over every own building + warm light boost
      this._sunBoost = 1;
      const bs = (g.buildingsOf ? g.buildingsOf(me) : []).filter((b) => b && !b.dead)
        .map((b) => ({ b, d: Math.hypot(b.x - x, b.z - z) })).sort((a, b) => a.d - b.d).slice(0, 40);
      this._celebrate = bs.map(({ b, d }) => ({ x: b.x, z: b.z, h: 0.8 + (b.size || 2) * 0.45, t: 0.25 + Math.min(2.6, d * 0.06) }));
    });
    on('treeFelled', ({ e }) => { if (e) this._fellTree(e); });
    on('remove', ({ e }) => {
      if (!e || e.type !== 'tree') return;
      const rec = this.trees.get(e.id);
      if (!rec) return;
      if (rec.fall < 0) { this._fellTree(e); }
    });
    on('spawn', ({ e }) => { if (e && e.kind === 'resource' && e.type === 'tree') this._addTree(e); else if (e && e.kind === 'building') this._hideDecor(e); });
    on('buildStart', ({ e }) => {
      if (!e || e.kind !== 'building') return;
      this._hideDecor(e);
      // a cloud of dust where the foundation is laid (the ground under it was just levelled)
      if (this._fogAt(e.x, e.z) === 2) { const s = e.size || 1; for (let k = 0; k < Math.min(6, 1 + (s >> 1)); k++) this.fx.burst('dust', e.x + (Math.random() - .5) * s * .7, this.groundY(e.x, e.z) + .1, e.z + (Math.random() - .5) * s * .7); }
    });
    on('buildingMoved', ({ e }) => { if (e && e.kind === 'building') this._hideDecor(e); });   // (grass and flowers out of the new footprint)
    on('terrain', (r) => this._patchTerrain(r));
  }

  // ---------------------------------------------------------------- public API
  resize() {
    const c = this.canvas;
    const w = Math.max(1, c.clientWidth || window.innerWidth), h = Math.max(1, c.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._w = w; this._h = h;
  }

  setQuality(q) {
    this.quality = q === 'low' ? 'low' : 'high';
    const low = this.quality === 'low';
    // (low quality also drops the HUD's frosted-glass blur: it costs GPU time every frame over the map; theme3.css .gfx-low)
    if (typeof document !== 'undefined') document.documentElement.classList.toggle('gfx-low', low);
    this.renderer.shadowMap.enabled = !low;
    this.sun.castShadow = !low;
    if (this.decor) {
      for (const m of this.decor.grass) m.visible = !low;
      for (const m of this.decor.flowers) m.visible = !low;
    }
    this.scene.traverse((o) => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
    if (this.extras && this.extras[0]) this.extras[0].refine();   // (landmarks sculpted for low quality)
    // every program changes with the shadows: ask for all of them at once, so the driver builds them side by side
    // (drawn without this they were built one after another, over two seconds)
    if (this.game && !this._ctxLost) try { this.renderer.compile(this.scene, this.camera); } catch (err) { /* the next picture asks again */ }
    this.resize(); this._sharpScreen();
  }

  _ndc(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    return this._v2.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  }

  screenToGround(clientX, clientY) {
    if (!this.game) return null;
    this._ray.setFromCamera(this._ndc(clientX, clientY), this.camera);
    const o = this._ray.ray.origin, d = this._ray.ray.direction;
    if (d.y >= -0.0001) return null;
    const N = this.N;
    let t = Math.max(0, (o.y - 9) / -d.y), prev = t;
    const tMax = t + 700;
    for (; t < tMax; t += 0.4) {
      const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
      if (y <= this.groundY(x, z)) {
        let a = prev, b = t;
        for (let i = 0; i < 7; i++) {
          const m = (a + b) / 2;
          const mx = o.x + d.x * m, mz = o.z + d.z * m;
          if (o.y + d.y * m <= this.groundY(mx, mz)) b = m; else a = m;
        }
        return { x: clamp(o.x + d.x * b, 0.01, N - 0.01), z: clamp(o.z + d.z * b, 0.01, N - 0.01) };
      }
      prev = t;
    }
    return null;
  }

  pick(clientX, clientY, opts = null) {
    if (!this.game) return null;
    this._ray.setFromCamera(this._ndc(clientX, clientY), this.camera);
    if (this.entityView && this.entityView.pick) {
      try {
        const preferBehind = !opts || opts.preferBehind !== false;
        let evOpts = null;
        if (!preferBehind) evOpts = { preferBehind: false };
        else if (this.canvas && this._v && this.groundY) {
          const rect = this.canvas.getBoundingClientRect();
          evOpts = {
            preferBehind: true,
            nearScreen: (e) => {
              const p = this._drawnUnit(e);
              const v = this._v.set(p.x, this.groundY(p.x, p.z) + 0.5 + this._upOf(e), p.z).project(this.camera);
              if (!(v.z > -1 && v.z < 1 && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1)) return false;
              const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left, sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
              const dx = sx - clientX, dy = sy - clientY;
              return dx * dx + dy * dy <= 14 * 14;
            },
          };
        }
        const id = this.entityView.pick(this._ray, evOpts);
        if (id != null) return id;
      } catch (err) { /* ignore */ }
    }
    const p = this.screenToGround(clientX, clientY);
    if (p) {
      if (this.game.deer) {
        let best = null, bd = 1.4 * 1.4;
        for (const a of this.game.deer) {
          if (a.dead || !this.game.isEntityVisible(a)) continue;
          const d = (a.x - p.x) * (a.x - p.x) + (a.z - p.z) * (a.z - p.z);
          if (d <= bd) { bd = d; best = a; }
        }
        if (best) return best.id;
      }
      if (this.game.resourceNear) {
        const r = this.game.resourceNear(p.x, p.z, 1.4);
        if (r && !r.dead && this._fogAt(r.x, r.z) > 0) {
          if (r.type === 'tree') return r.id;
          if (r.type !== 'fish' && (r.x - p.x) * (r.x - p.x) + (r.z - p.z) * (r.z - p.z) <= 1.2 * 1.2) return r.id;
        }
      }
    }
    // Screen-space fallback for small / thin unit proxies in the open (~14 px around cursor), after resource checks.
    // opts.fallback: 'select' (default, any visible unit), 'command' (enemy/neutral only, never own/allied), or false (skip).
    const fb = opts && opts.fallback !== undefined ? opts.fallback : 'select';
    if (fb !== false && this.game.units && this.canvas && this._v && this.groundY) {
      const rect = this.canvas.getBoundingClientRect();
      const R = (opts && opts.r) || 14, me = this.game.me ?? 0, R2 = R * R;   // (opts.r: a wider radius for a finger on mobile)
      let bestId = null, bestD2 = R2, bestEnemy = false;
      for (const u of this.game.units) {
        if (u.dead || u.aboard || u.garrisoned || !this.game.isEntityVisible(u)) continue;
        const enemy = !!(this.game.isEnemy && this.game.isEnemy(me, u.owner));
        if (fb === 'command' && (u.owner === me || (this.game.isAlly && this.game.isAlly(u.owner, me)))) continue;
        const pos = this._drawnUnit(u);
        const v = this._v.set(pos.x, this.groundY(pos.x, pos.z) + 0.5 + this._upOf(u), pos.z).project(this.camera);
        if (!(v.z > -1 && v.z < 1 && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1)) continue;
        const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left, sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
        const dx = sx - clientX, dy = sy - clientY, d2 = dx * dx + dy * dy;
        if (d2 > R2) continue;
        if (bestId == null || (enemy && !bestEnemy) || (enemy === bestEnemy && d2 < bestD2)) {
          bestId = u.id; bestD2 = d2; bestEnemy = enemy;
        }
      }
      if (bestId != null) {
        if (opts && opts.meta) opts.meta.fallback = true;
        return bestId;
      }
    }
    return null;
  }

  worldToScreen(x, y, z) {
    const v = this._v.set(x, y, z).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    const sx = (v.x * 0.5 + 0.5) * r.width + r.left, sy = (-v.y * 0.5 + 0.5) * r.height + r.top;
    return { x: sx, y: sy, visible: v.z > -1 && v.z < 1 && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1 };
  }

  _drawnUnit(u) {
    if (this.tps) return u;
    const v = this.entityView?.views.get(u.id);
    if (v && v.wF != null && v.wF === this.entityView.frame && v.wx != null && v.wz != null) return { x: v.wx, z: v.wz };
    if (!this.localOrders?.poses.has(u.id)) return u;
    return v || u;
  }

  unitsInRect(x0, y0, x1, y1) {
    const out = [];
    if (!this.game) return out;
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const me = this.game.me ?? 0;
    for (const e of this.game.entities.values()) {
      if (e.kind !== 'unit' || e.owner !== me || e.dead || e.aboard || e.garrisoned) continue;
      const pos = this._drawnUnit(e);
      const s = this.worldToScreen(pos.x, this.groundY(pos.x, pos.z) + 0.5 + this._upOf(e), pos.z);
      if (s.visible && s.x >= ax && s.x <= bx && s.y >= ay && s.y <= by) out.push(e.id);
    }
    return out;
  }

  // how high above the ground a man on a wall is drawn (0 for everybody else)
  _upOf(e) { return e.onWall && this.entityView ? this.entityView._wallUp(e) : e.up || 0; }

  buildingsInRect(x0, y0, x1, y1, foundationsOnly = false) {
    const out = [];
    if (!this.game) return out;
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const me = this.game.me ?? 0;
    for (const e of this.game.buildings || []) {
      if (!e || e.owner !== me || e.dead) continue;
      if (foundationsOnly && e.done) continue;
      const s = this.worldToScreen(e.x, this.groundY(e.x, e.z) + 0.3, e.z);
      if (s.visible && s.x >= ax && s.x <= bx && s.y >= ay && s.y <= by) out.push(e.id);
    }
    return out;
  }

  setSelection(ids) {
    if (this.entityView && this.entityView.setSelection) { try { this.entityView.setSelection(ids || []); } catch (e) { /* ignore */ } }
  }

  setGhost(spec) {
    // placement calls this every frame: the order lines skip their refresh throttle only when the ghost's type
    // changes, or a tower-like ghost (range ring) moves to another tile
    const s = (!spec || Array.isArray(spec)) ? null : spec, o = this._ghostSpec;
    this._ghostSpec = s;
    const ringy = (t) => { const d = t && BUILDINGS[t]; return !!(d && d.atk > 0 && t !== 'towncenter'); };
    const st = s && s.type, ot = o && o.type;
    const mh = s && s.moveHome, omh = o && o.moveHome;
    const mhDiff = (!!mh !== !!omh) || (mh && omh && (mh[0] !== omh[0] || mh[1] !== omh[1]));
    if (this.orderLines && (st !== ot || mhDiff || (ringy(st) && (o.tx !== s.tx || o.tz !== s.tz || o.size !== s.size)))) this.orderLines._t = 0;
    if (this.entityView && this.entityView.setGhost) { try { this.entityView.setGhost(spec); } catch (e) { /* ignore */ } }
  }

  setRoutePreview(pts) {
    const next = Array.isArray(pts) && pts.length >= 4 ? pts : null;
    if (this._routePreview === next) return;
    this._routePreview = next;
    if (this.orderLines) this.orderLines._t = 0;
  }

  // placement ghost turn in quarter turns (0..3), kept until changed; a spec's own .rot wins over it
  setGhostRot(rot) {
    if (this.entityView && this.entityView.setGhostRot) { try { this.entityView.setGhostRot(rot); } catch (e) { /* ignore */ } }
  }

  // the entity an order went to (a tree, mine, bush, fish, animal, farm, foundation...): a ring round it pulses for
  // about a second so the player sees which one the workers took; follows a moving target. Returns false if unknown.
  flashTarget(id, colorHex = 0xffd84a) {
    const g = this.game, e = g && g.entities && g.entities.get(id);
    if (!e || e.dead) return false;
    const r = e.kind === 'building' ? Math.max(1, (e.size || 1) * .71) : e.kind === 'unit' ? .7 : e.type === 'tree' ? .62 * (e.scale || 1) : e.type === 'fish' ? .9 : .75;
    for (let i = this._flashes.length - 1; i >= 0; i--) {   // (a second order on the same target restarts its flash)
      const f = this._flashes[i];
      if (f.id === id) { this.scene.remove(f.mesh); f.mesh.material.dispose(); this._flashes.splice(i, 1); }
    }
    if (!this._markerGeoB) this._markerGeoB = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);
    if (!this._flashGeoS) this._flashGeoS = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(r > 1.5 ? this._markerGeoB : this._flashGeoS, mat);
    mesh.renderOrder = 30;
    this.scene.add(mesh);
    this._flashes.push({ id, e, mesh, t: 0, r });
    if (this._flashes.length > 8) { const f = this._flashes.shift(); this.scene.remove(f.mesh); f.mesh.material.dispose(); }
    this._updateFlashes(0);
    return true;
  }

  _updateFlashes(dt) {
    const FT = 1.1;
    for (let i = this._flashes.length - 1; i >= 0; i--) {
      const f = this._flashes[i], e = f.e;
      f.t += dt;
      if (f.t >= FT || !e || e.dead) { this.scene.remove(f.mesh); f.mesh.material.dispose(); this._flashes.splice(i, 1); continue; }
      // three beats: the ring breathes out and back while its brightness blinks, fading out on the last one
      const k = f.t / FT, beat = .5 + .5 * Math.cos(f.t * Math.PI * 2 * 2.7), s = f.r * (1 + .14 * beat);
      f.mesh.position.set(e.x, this.groundY(e.x, e.z) + 0.13, e.z);
      f.mesh.scale.set(s, 1, s);
      f.mesh.material.opacity = (.35 + .65 * beat) * (k < .75 ? 1 : (1 - k) / .25);
    }
  }

  // radius > 0: the ring closes onto a footprint of that radius and stays around it (a building as the target),
  // drawn with a thinner ring of radius 1 so a big ring is not a thick band
  addMarker(x, z, colorHex = 0x7dff7a, radius = 0) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
    if (radius > 0 && !this._markerGeoB) this._markerGeoB = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(radius > 0 ? this._markerGeoB : this._markerGeo, mat);
    mesh.position.set(x, this.groundY(x, z) + 0.12, z);
    mesh.renderOrder = 30;
    this.scene.add(mesh);
    this._markers.push({ mesh, t: 0, r: radius });
    if (this._markers.length > 24) { const m = this._markers.shift(); this.scene.remove(m.mesh); m.mesh.material.dispose(); }
  }

  _updateMarkers(dt) {
    for (let i = this._markers.length - 1; i >= 0; i--) {
      const m = this._markers[i];
      m.t += dt;
      const k = m.t / 0.65;
      if (k >= 1) { this.scene.remove(m.mesh); m.mesh.material.dispose(); this._markers.splice(i, 1); continue; }
      const e = 1 - (1 - k) * (1 - k), s = m.r > 0 ? m.r * (1.35 - 0.35 * e) : 1.5 - 1.2 * e;
      m.mesh.scale.set(s, 1, s);
      m.mesh.material.opacity = 1 - k * k;
    }
  }

  // King mode: the nearest own Stone Age town centre gets its furniture (interior.js; built on the first approach, shown
  // within 16 units, so it can be seen through the doorway). While the walked unit is in the doorway or the room, the
  // real building stays drawn but its roof is cut away (a clipping plane on its own copies of the materials, both faces
  // drawn), and the unit is drawn at its interior spot (view.ovr, entities._updUnit). t = this.tps, null = off.
  _placeInterior(t) {
    let IN = this._int;
    const THREEc = THREE;
    // cut: out of the static batches (they draw the uncut model) and never asleep, so entities re-checks it every frame
    const setCut = (tv, on) => {
      if (on && !tv.kingHide) { tv.kingHide = true; tv.sleep = false; if (this.entityView._sb) this.entityView._sb.leave(tv); }
      if (!on && tv.kingHide) { tv.kingHide = false; tv.sleep = false; }
      tv.root.traverse((o) => {
        if (!o.isMesh) return;
        if (on && !o.userData.kingM) { const m0 = o.material, m = m0.clone(); m.clippingPlanes = [IN.plane]; m.side = THREEc.DoubleSide; o.userData.kingM = m0; o.material = m; }
        else if (!on && o.userData.kingM) { const m = o.material; o.material = o.userData.kingM; delete o.userData.kingM; m.dispose(); }
      });
    };
    const hide = () => { if (!IN) return; IN.group.visible = false; IN.light.userData.on = false; IN.tick(this.time); if (IN.tcView) setCut(IN.tcView, false); IN.tc = null; };
    if (!t) { hide(); return; }
    const g = this.game, ev = this.entityView, me = g.me ?? 0, cx = this.cam.tx, cz = this.cam.tz;
    let tc = null, best = 30;
    for (const b of g.buildingsOf(me)) {
      if (b.type !== 'towncenter' || !b.complete && b.progress != null && b.progress < 1) continue;
      const bv = ev && ev.views.get(b.id); if (!bv || (bv.age | 0) !== 0) continue;
      const d = Math.hypot(b.x - cx, b.z - cz); if (d < best) { best = d; tc = b; }
    }
    if (!tc) { if (t.inside) t.inside = null; hide(); return; }
    if (!IN) { IN = this._int = buildTownCentreInterior(); IN.plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); this.scene.add(IN.group); this.renderer.localClippingEnabled = true; }
    const tv = ev.views.get(tc.id);
    if (IN.tcView && IN.tcView !== tv) setCut(IN.tcView, false);
    const ry = tv.root.rotation.y, cs = Math.cos(ry), sn = Math.sin(ry), y = this.groundY(tc.x, tc.z);
    IN.tc = tc; IN.tcView = tv; IN.y = y; IN.ry = ry;
    IN.toWorld = (lx, lz) => [tc.x + lx * cs + lz * sn, tc.z - lx * sn + lz * cs];
    IN.toLocal = (wx, wz) => { const dx = wx - tc.x, dz = wz - tc.z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
    IN.group.position.set(tc.x, y, tc.z); IN.group.rotation.y = ry;
    IN.plane.constant = y + IN.cut;
    // the building's floor height under a local spot (its porch and floor sit above the terrain): a ray down onto the
    // model, cached per 0.2 cell; the highest upward-facing hit below the cut
    if (IN.floorFor !== tv.root) {
      IN.floorFor = tv.root; const cache = new Map(), rc = new THREE.Raycaster(), meshes = [], o3 = new THREE.Vector3(), dn = new THREE.Vector3(0, -1, 0);
      tv.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      IN.floorAt = (lx, lz) => {
        const kx = Math.round(lx * 5), kz = Math.round(lz * 5), key = kx * 1000 + kz;
        let h = cache.get(key);
        if (h === undefined) {
          const w = IN.toWorld(kx / 5, kz / 5); o3.set(w[0], IN.y + 1.2, w[1]); rc.set(o3, dn); rc.far = 3;
          h = this.groundY(w[0], w[1]) - IN.y;
          for (const hit of rc.intersectObjects(meshes, false)) if (hit.face && hit.face.normal.y > 0.2) h = Math.max(h, hit.point.y - IN.y);
          h = Math.min(h, 0.5); cache.set(key, h);
        }
        return IN.y + h;
      };
    }
    IN.group.position.y = IN.floorAt(0, 0);   // (the furniture stands on the building's floor)
    const near = !!t.inside || (this._roomReady(IN) && best < 16);
    IN.group.visible = near; IN.light.userData.on = near; IN.tick(this.time);
    setCut(tv, !!(t.inside && t.inside.lz < IN.door.z + 0.6));
  }

  // The fire in there is one more light, and with one more light every lit thing on the map needs another program: they
  // are asked for on the way to the building, and the room is lit once they are ready (or after three seconds).
  _roomReady(IN) {
    if (IN.ready) return true;
    const r = this.renderer, now = performance.now();
    if (!IN.asked) {
      IN.asked = now; IN.group.visible = true;
      try { r.compile(this.scene, this.camera); } catch (err) { /* the next picture asks again */ }
      IN.group.visible = false; IN.wait = r.info.programs.slice();
      return false;
    }
    IN.ready = now - IN.asked > 3000 || IN.wait.every((p) => !p.isReady || p.isReady());
    if (IN.ready) IN.wait = null;
    return IN.ready;
  }

  // King mode: the king model (input._kingSkin) stands where the walked unit is drawn and moves on his own
  // skeleton (render/king-rig.js: his walk, turns and cloak follow the drawn unit's motion, feet on the ground)
  _syncKingSkin(dt) {
    const s = this.tps.skin, v = this.entityView.views.get(this.tps.id);
    if (!v || !s.motion) { s.root.visible = false; return; }
    s.root.visible = true;
    const p = v.root.position, inside = !!this.tps.inside, sm = this.tps.sm, map = this.game.map;
    // (outside: at the evenly stepped spot the camera follows, _updateCamera; inside: where the view puts him)
    const x = sm && !inside ? sm.x : p.x, z = sm && !inside ? sm.z : p.z, y0 = sm && !inside ? map.heightAt(x, z) : p.y;
    s.root.position.set(x, y0, z);
    if (sm && !inside) p.set(x, y0, z);   // (the unit's own view too: what hangs on it stays under the king)
    s.motion.update(dt, x, z, (wx, wz) => inside ? 0 : map.heightAt(wx, wz) - y0);
    s.root.rotation.y = s.motion.yaw;
    if (v.inner) v.inner.visible = false;
  }

  // The distance haze's range for this view (see HAZE_*): from a little past the spot the camera looks at to its end,
  // where the far plane sits. The close tilted view and King Mode (_horizonHaze) look much further.
  _fogRange() {
    const c = this._c, L = c && isFinite(c.dist) && c.dist > 0 ? c.dist : 26, hh = this._horizonHaze || 0;
    const m = Math.sqrt(FOG_REF / Math.max(1e-4, this._fogD || FOG_REF));   // (a denser climate / age: the haze comes closer)
    let near = L * HAZE_NEAR, far = near + Math.max(HAZE_SPAN, L * HAZE_SPAN_K);
    near += (HAZE_LOW_NEAR - near) * hh; far += (HAZE_LOW_FAR - far) * hh;
    this._fogNear = near * m; this._fogFar = far * m;
  }

  _updateCamera(dt) {
    const cam = this.cam, c = this._c, N = this.N;
    if (!isFinite(cam.tx)) cam.tx = N / 2;
    if (!isFinite(cam.tz)) cam.tz = N / 2;
    if (!isFinite(cam.dist)) cam.dist = 26;
    if (!isFinite(cam.yaw)) cam.yaw = 0;
    if (!isFinite(cam.pitch)) cam.pitch = 0.87;
    cam.tx = clamp(cam.tx, 0, N); cam.tz = clamp(cam.tz, 0, N);
    cam.dist = clamp(cam.dist, 8, 90);
    cam.pitch = clamp(cam.pitch, 0.42, 1.4);
    const k = 1 - Math.exp(-dt * 12);
    c.tx += (cam.tx - c.tx) * k; c.tz += (cam.tz - c.tz) * k;
    c.dist += (cam.dist - c.dist) * k; c.yaw += (cam.yaw - c.yaw) * k; c.pitch += (cam.pitch - c.pitch) * k;
    const ty = this.groundY(c.tx, c.tz);
    // Ease into the landscape only for the last few wheel steps. A steeper
    // manual tilt can still bring the camera all the way back overhead.
    const close = clamp((16 - c.dist) / 8, 0, 1);
    const tilt = close * close * (3 - 2 * close);
    const closePitch = c.pitch <= 0.87 ? 0.21 + (c.pitch - 0.87) * 0.12
      : 0.21 + (c.pitch - 0.87) * (1.4 - 0.21) / (1.4 - 0.87);
    const pitch = c.pitch + (closePitch - c.pitch) * tilt;
    this._horizonHaze = tilt * clamp((0.6 - pitch) / 0.4, 0, 1);
    const hd = c.dist * Math.cos(pitch);
    const px = c.tx + Math.sin(c.yaw) * hd, pz = c.tz + Math.cos(c.yaw) * hd;
    let py = ty + c.dist * Math.sin(pitch);
    py = Math.max(py, this.groundY(px, pz) + 1.5);
    this.camera.position.set(px, py, pz);
    this.camera.lookAt(c.tx, ty, c.tz);
    let nr = clamp(c.dist * 0.05, 1, 4);
    if (this.tps) {
      // King mode (input.startKing): a third-person orbit just over the unit's shoulder, at human scale (a unit is about
      // 1 tall = 1.8 m) with the usual third-person game camera (60 deg vertical, ~4 m back, over the right shoulder); pitch < 0 looks up. The pivot is the unit as it is
      // DRAWN this frame (the view eases toward the sim spot), not the sim spot: following that made the unit shake.
      const t = this.tps, e = this.game.getEntity(t.id);
      this._placeInterior(t);
      let ux = cam.tx, uz = cam.tz;
      if (e) {
        const sm = kingPosition(t, e, this.localOrders?.poses.get(t.id), this.game.tick, this.simAlpha, dt);
        ux = sm.x; uz = sm.z;
      }
      c.tx = ux; c.tz = uz;
      // drawn angles ease toward the mouse aim (t.yaw / t.pitch) in about 50 ms: smooth, but still tight like a shooter
      const ka = 1 - Math.exp(-dt * 22);
      if (t.dy == null) { t.dy = t.yaw; t.dp = t.pitch; t.dd = t.dist; }
      t.dy += (t.yaw - t.dy) * ka; t.dp += (t.pitch - t.dp) * ka; t.dd += (t.dist - t.dd) * (1 - Math.exp(-dt * 10));
      const sy0 = Math.sin(t.dy), cy0 = Math.cos(t.dy);
      const px0 = ux + cy0 * 0.3, pz0 = uz - sy0 * 0.3;   // pivot a little to the right: the unit stands left of centre
      const I0 = this._int, hy = (t.inside && I0 && I0.floorAt ? I0.floorAt(t.inside.lx, t.inside.lz) : this.groundY(ux, uz)) + 0.95, cp = Math.cos(t.dp), sp = Math.sin(t.dp);
      const fx = -sy0 * cp, fy = -sp, fz = -cy0 * cp;   // view direction
      const room = !!(t.inside && this._int && t.inside.lz < this._int.door.z);
      const dd = room ? Math.min(t.dd, 1.6) : t.dd;
      let qx = px0 - fx * dd, qz = pz0 - fz * dd;
      let qy = Math.max(hy - fy * dd, this.groundY(qx, qz) + 0.25);
      const IN = this._int;
      if (room && IN) {   // in the room: keep the camera within the walls (the roof is cut away above IN.cut)
        const b = IN.bounds, l = IN.toLocal(qx, qz);
        const lx = Math.min(b.x1 + 0.2, Math.max(b.x0 - 0.2, l[0])), lz = Math.min(b.z1 + 0.15, Math.max(b.z0 - 0.2, l[1]));
        const w = IN.toWorld(lx, lz); qx = w[0]; qz = w[1]; qy = Math.min(qy, IN.y + IN.cut + 1.2);
      }
      this.camera.position.set(qx, qy, qz);
      this.camera.lookAt(qx + fx * 10, qy + fy * 10, qz + fz * 10);
      this._horizonHaze = 1; nr = 0.05;
      if (this.camera.fov !== 60) { this.camera.fov = 60; this.camera.updateProjectionMatrix(); }
    } else if (this.camera.fov !== 40) { this.camera.fov = 40; this.camera.updateProjectionMatrix(); }
    if (!this.tps && this._int && this._int.group.visible) this._placeInterior(null);
    // the haze ends at _fogFar and nothing past it is drawn (owner 2026-12-14: "uzakları işlemesin"): the far plane sits
    // just past it, so this frame's frustum culling (terrain chunks, batches, units) skips what lies beyond
    this._fogRange();
    const fr = Math.round(this._fogFar + 2);
    if (Math.abs(this.camera.near - nr) > 0.02 || this.camera.far !== fr) { this.camera.near = nr; this.camera.far = fr; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
    this.sky.position.copy(this.camera.position);

    // The shadow frustum follows the camera target.
    const half = Math.ceil(clamp(c.dist * 1.05, 16, 80) / 8) * 8;   // (in steps: a frustum that resizes every zoom frame made shadows shimmer)
    const sc = this.sun.shadow.camera;
    if (Math.abs(half - this._shadowHalf) > 0.5) {
      this._shadowHalf = half;
      sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
      sc.updateProjectionMatrix();
    }
    // focus slightly ahead of the target (toward the far side of the view), snapped to shadow-map texel increments
    // in light space so shadow edges stay stable instead of shimmering while the camera pans
    const sh = this._shadowHalf || half;
    const fx = c.tx - Math.sin(c.yaw) * sh * 0.25, fz = c.tz - Math.cos(c.yaw) * sh * 0.25;
    const zx = this.sunDir.x, zy = this.sunDir.y, zz = this.sunDir.z;
    const rl = Math.hypot(zz, zx) || 1, rx = zz / rl, rz = -zx / rl;
    const ux = zy * rz, uy = zz * rx - zx * rz, uz = -zy * rx;
    const texel = (2 * sh) / ((this.sun.shadow.mapSize && this.sun.shadow.mapSize.x) || 2048);
    const sr = Math.round((fx * rx + fz * rz) / texel) * texel;
    const su = Math.round((fx * ux + ty * uy + fz * uz) / texel) * texel;
    const sw = fx * zx + ty * zy + fz * zz;
    const sx = sr * rx + su * ux + sw * zx;
    const sy = su * uy + sw * zy;
    const sz = sr * rz + su * uz + sw * zz;
    this.sun.target.position.set(sx, sy, sz);
    this.sun.position.set(sx + zx * 140, sy + zy * 140, sz + zz * 140);
    this.sun.target.updateMatrixWorld();
  }

  /** Per-age sky/fog/sun tint (local player game.me) + age-up celebration bursts and light boost. */
  _updateAtmosphere(dt) {
    const p = this.game && this.game.players ? this.game.players[this.game.me ?? 0] : null;
    const age = clamp(p && p.age != null ? p.age | 0 : 1, 0, AGE_ATMO.length - 1);
    const T = this._atmoT;
    if (age !== this._atmoAge) {
      const first = this._atmoAge < 0;
      this._atmoAge = age;
      const a = AGE_ATMO[age], ca = this.climate && this.climate.atmo;
      T.h.setHex(a.h); T.z.setHex(a.z); T.s.setHex(a.s); T.d = a.d * FOG_SCALE * ((this.climate && this.climate.fog) || 1);
      if (ca) { const t = new THREE.Color(); if (ca.h) T.h.lerp(t.setHex(ca.h), ca.mix); if (ca.z) T.z.lerp(t.setHex(ca.z), ca.mix); if (ca.s) T.s.lerp(t.setHex(ca.s), ca.mix); }
      const H = this.hour;
      T.h.lerp(HAZE, 0.68); T.z.lerp(SKY_BLUE, 0.72); T.s.lerp(new THREE.Color(H.sun), 0.76); T.f.setHex(H.fill);
      if (ca && ca.f) T.f.lerp(new THREE.Color(ca.f), 0.6);
      T.b.copy(T.h);
      if (ca && ca.own) { T.h.setHex(ca.h); T.b.setHex(ca.band); T.z.setHex(ca.z); T.s.setHex(H.sun); }   // (a sky of its own, the same in every age)
      if (first) { this.scene.fog.color.copy(T.h); this.skyU.uHorizon.value.copy(T.b); this.skyU.uZenith.value.copy(T.z); this.sun.color.copy(T.s); this.hemi.color.copy(T.f); this._fogD = T.d; }
    }
    const k = 1 - Math.exp(-dt * 0.25);   // (a new age changes the light slowly)
    this.scene.fog.color.lerp(T.h, k);
    this.skyU.uHorizon.value.lerp(T.b, k);
    this.skyU.uZenith.value.lerp(T.z, k);
    this.sun.color.lerp(T.s, k);
    this.hemi.color.lerp(T.f, k);
    this._fogD += (T.d - this._fogD) * k;
    // The distance haze (_fogRange, set with the far plane in _updateCamera). Sky and water take its colour as the
    // land's fog shows it (three converts the fog colour to output colours and applies it after tone mapping)
    this.scene.fog.near = this._fogNear; this.scene.fog.far = this._fogFar;
    this._fogOut.copy(this.scene.fog.color).convertLinearToSRGB();
    this.skyU.uFogOut.value.copy(this._fogOut);
    if (this.waterU) {
      if (this.waterU.uFogColor) this.waterU.uFogColor.value.copy(this._fogOut);
      if (this.waterU.uFogNear) this.waterU.uFogNear.value = this._fogNear;
      if (this.waterU.uFogFar) this.waterU.uFogFar.value = this._fogFar;
    }
    if (this._sunBoost > 0) this._sunBoost = Math.max(0, this._sunBoost - dt / 2);
    const e = this._sunBoost;
    this.sun.intensity = SUN_BASE * (0.66 / this.sunDir.y) * (1 + 0.25 * e * e * (3 - 2 * e));
    const c = this._celebrate;
    if (c.length) {
      for (let i = c.length - 1; i >= 0; i--) {
        const q = c[i]; q.t -= dt;
        if (q.t > 0) continue;
        c.splice(i, 1);
        const y = this.groundY(q.x, q.z);
        this.fx.burst('gold', q.x, y + q.h, q.z);
        this.fx.burst('spark', q.x, y + q.h + 0.4, q.z);
        this.fx.burst('gold', q.x, y + q.h + 0.9, q.z);
      }
    }
  }

  _updateScene(dt) {
    dt = clamp(dt || 0, 0, 0.1);
    this.time += dt;
    this.shared.uTime.value = this.time;
    this._updateCamera(dt);
    const camFr = this._camFr.setFromProjectionMatrix(this._frM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    let shFr = null;
    if (this.renderer.shadowMap.enabled && this.sun.castShadow) {
      this.sun.updateMatrixWorld();
      // (a kept shadow map must keep the matrix it was drawn with, or the shadows would slide with the camera)
      this._shSkip = this._skipShadow();
      if (!this._shSkip) this.sun.shadow.updateMatrices(this.sun);
      shFr = this.sun.shadow.getFrustum();
    }
    if (this.game) {
      this._updateFow(dt);
      this._updateTrees(dt);
      if (this.entityView) {
        try { this.entityView.update(dt, this.time, camFr, shFr); }
        catch (err) { if (!this._warnedEV) { this._warnedEV = true; console.error('[Renderer] entityView.update', err); } }
        if (this.tps && this.tps.skin) this._syncKingSkin(dt);
      }
      this._cullTerrain(camFr);
      this._worldBatches.update(this._worldMacro, camFr, shFr, this._frM);
      // rally flag line / shift waypoint line / range outline of the selection or placement ghost (view only)
      try { this.orderLines.update(dt, this.game, this.entityView && this.entityView.selected, this._olH, this._olC, this._ghostSpec, this._routePreview, this.localOrders); }
      catch (err) { if (!this._warnedOL) { this._warnedOL = true; console.error('[Renderer] orderLines', err); } }
    }
    this._updateMarkers(dt);
    this._updateFlashes(dt);
    this._updateAtmosphere(dt);
    for (const x of this.extras || []) x.update(dt, camFr);
    this.fx.scale = (this._h * this.renderer.getPixelRatio() * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360);
    this.fx.update(dt);
    this.floaters.update(dt, this._fv);
  }

  async prepareMenu(pause) {
    // Let the GPU link terrain programs while the CPU builds the entities.
    const r = this.renderer;
    if (this._fowS) this._fowS.ask(r);
    // (one tiny body per program of the units: made with all the others behind the splash, not when the first one is seen)
    const units = [...(EntityView === HerdView ? soldierSamples(this) : []), ...siteSamples([]), new THREE.InstancedMesh(new THREE.CylinderGeometry(.01, .01, .01, 7), new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0 }), 1)]; for (const o of units) o.receiveShadow = true; this.scene.add(...units);   // (and the menu village starts a building site right away)
    r.compile(this.scene, this.camera);
    r.getContext().flush();
    await pause();
    if (this.entityView) await this.entityView.prepareMenu(pause);
    // The first update creates the entity meshes. Compile with the actual fog,
    // lights and instancing before the first draw asks for linked programs.
    this._updateScene(0);
    await pause();
    // (not compileAsync: when a material is thrown away while it waits, its timer fails, the promise never settles and
    // the game stays behind the loading sign for good. Such a material simply no longer counts here)
    const waiting = r.compile(this.scene, this.camera);
    for (const t = performance.now(); waiting.size && performance.now() - t < 20000;) {
      for (const m of [...waiting]) { const p = r.properties.get(m).currentProgram; if (!p || p.isReady()) waiting.delete(m); }
      if (waiting.size) await new Promise((go) => setTimeout(go, 10));
    }
    // (only now: using a program that is not ready holds the page until the driver has built everything asked for before it)
    for (let k = 0; k < 100 && this._fowS && !this._fowS.ready(r); k++) await new Promise((go) => setTimeout(go, 10));
    if (this._fowS) this._fowS.update(r);
    // Three r160 discovers uniforms lazily. Do this before queuing heavy
    // draws so a synchronous driver query needn't wait on the previous batch.
    const objects = [], programs = new Set();
    this.scene.traverseVisible(o => {
      if (!o.material || !o.layers.test(this.camera.layers)) return;
      objects.push([o, o.layers.mask]);
      const program = r.properties.get(o.material).currentProgram;
      if (program) programs.add(program);
    });
    for (const program of programs) {
      program.getUniforms?.();
      await pause();
    }

    // Small batches for the first shadow variants, then larger batches of
    // repeated meshes to avoid traversing the whole scene for every few rigs.
    const scissor = new THREE.Vector4();
    let batchSize;
    for (let i = 0; i < objects.length; i += batchSize) {
      batchSize = i < 32 ? 4 : 24;
      await pause();
      const shadows = r.shadowMap.autoUpdate;
      const test = r.getScissorTest();
      r.getScissor(scissor);
      try {
        r.setScissor(0, 0, 1, 1);
        r.setScissorTest(true);
        for (let j = 0; j < objects.length; j++) {
          if (j < i || j >= i + batchSize) objects[j][0].layers.mask = 0;
        }
        // No need to clear and redraw the shadow map for a batch with no casters.
        if (i && !objects.slice(i, i + batchSize).some(([o]) => o.castShadow)) r.shadowMap.autoUpdate = false;
        r.render(this.scene, this.camera);
      } finally {
        for (const [o, mask] of objects) o.layers.mask = mask;
        r.shadowMap.autoUpdate = shadows;
        r.setScissor(scissor);
        r.setScissorTest(test);
      }
    }
    this.scene.remove(...units); units.at(-1).dispose();
    await pause();
    glbWarm(r, this.scene.fog, this.sun.castShadow);
    await pause();
  }

  render(dt) {
    const gl = this.renderer.getContext();
    if (this._ctxLost || gl.isContextLost()) return;
    this._updateScene(dt);
    if (this._outerWork) this._growOuter();
    // (a resolution change clears the canvas: it happens right before drawing, so no frame is left black)
    this._adaptResolution();
    try { glbWarm(this.renderer, this.scene.fog, this.sun.castShadow); this.warm.step(this); } catch (err) { /* warming is only a head start */ }
    const sm = this.renderer.shadowMap, au = sm.autoUpdate;
    if (this._shSkip) sm.autoUpdate = false;
    try {
      if (this._fowS) this._fowS.update(this.renderer);
      this.renderer.render(this.scene, this.camera);
      // nobody reads the depth of a finished picture: cards that draw in tiles (Apple's, phones') need not write it out
      if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH]);
      if (this.terrain) this._checkTerrain(gl);
    } catch (err) {
      // Loss can occur inside the draw, before webglcontextlost is dispatched.
      // Three r160 passes a null createShader result straight to shaderSource.
      if (!gl.isContextLost()) throw err;
    } finally { sm.autoUpdate = au; this._shSkip = false; }
  }

  // Slow PCs (2026-12-22, reports from Intel HD laptops: 8-20 fps in big battles, already at the lowest resolution):
  // while frames stay over 40 ms the shadow map is drawn on every third frame only and reused in between, which saves
  // most of the second pass over the units. A camera move past a few tiles or a zoom draws it at once. Nothing is
  // recompiled (switching shadows off would freeze such a GPU for seconds). -> true: reuse the last map
  _skipShadow() {
    const p = this.sun.target.position, k = this._shAt || (this._shAt = { x: 1e9, y: 0, z: 0, half: 0, n: 0 });
    const avg = this._arAvg || 0;
    if (!this._shLazy) { if (avg > 40) this._shLazy = performance.now(); }
    else if (avg < 22 && performance.now() - this._shLazy > 30000) this._shLazy = 0;
    const far = this._shadowHalf * 0.06;
    if (this._shLazy && k.half === this._shadowHalf && k.n < 2 && Math.abs(p.x - k.x) + Math.abs(p.y - k.y) + Math.abs(p.z - k.z) < far) { k.n++; return true; }
    k.x = p.x; k.y = p.y; k.z = p.z; k.half = this._shadowHalf; k.n = 0;
    return false;
  }

  // a screenshot for a @claude feedback line (2026-11-25): draws the scene again and copies the canvas in the same
  // task (the WebGL buffer is still intact then, no preserveDrawingBuffer needed), downscaled to maxW, as a JPEG
  // data URL; null when it fails. The HUD (HTML) is not in it.
  snapshot(maxW = 960, q = 0.6) {
    try {
      if (this._ctxLost || this.renderer.getContext().isContextLost()) return null;
      const src = this.renderer.domElement;
      this.renderer.render(this.scene, this.camera);
      const k = Math.min(1, maxW / Math.max(1, src.width)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      let url = c.toDataURL('image/jpeg', q);
      if (url.length > 200000) url = c.toDataURL('image/jpeg', 0.4);
      return /^data:image\/jpeg;base64,/.test(url) && url.length <= 300000 ? url : null;
    } catch { return null; }
  }

  // Automatic sharpness (src/render/sharpness.js): the render resolution follows the frame times. The HUD is HTML and
  // stays as it is, and the mouse works in css pixels, so nothing but the map's own pixels change.
  _sharpScreen() { this._setSharp(this.sharp.screen(this._w, this._h, window.devicePixelRatio || 1, this.quality === 'low', performance.now())); }
  _setSharp(pr) { if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.001) this.renderer.setPixelRatio(pr); }
  _adaptResolution() {
    const now = performance.now(), ft = now - (this._arLast || now), S = this.sharp, pr = this.renderer.getPixelRatio();
    this._arLast = now;
    if (Math.abs(pr - S.pr) > 0.001) S.adopt(pr, now);   // (set by hand, e.g. from the console)
    this._setSharp(S.frame(now, ft, this.gpuMs || 0));
    this._arCapAvg = S.floorMs || null;   // (perf reports: fewer pixels do not help here)
  }
}
