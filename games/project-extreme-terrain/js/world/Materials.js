// Procedural textures, road ribbons materials, signs and shared structural materials.
import * as THREE from 'three';
import { mulberry32, clamp } from '../core/MathUtils.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function canvasTexture(canvas, repeat = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; }
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Road surface textures                                              */
/* ------------------------------------------------------------------ */
const ROAD_TEXTURES = {};
const ROAD_MATERIALS = {};

function buildRoadTexture(kind) {
  const W = 256, H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const rng = mulberry32({ asphalt: 11, gravel: 22, dirt: 33, mud: 44, rock: 55, extreme: 66 }[kind] || 7);
  const cfg = {
    asphalt: { base: [48, 51, 55], amp: 16, speckle: 0.05 },
    gravel: { base: [128, 118, 100], amp: 26, speckle: 0.14 },
    dirt: { base: [112, 84, 57], amp: 24, speckle: 0.08 },
    mud: { base: [62, 46, 32], amp: 22, speckle: 0.05 },
    rock: { base: [133, 125, 111], amp: 24, speckle: 0.06 },
    extreme: { base: [94, 80, 61], amp: 28, speckle: 0.12 },
  }[kind];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // Seamless-ish low-frequency noise using wrapped coordinates.
      const wave = Math.sin((x / W) * Math.PI * 2 + Math.sin((y / H) * Math.PI * 6) * 0.7) * 0.35
        + Math.sin((y / H) * Math.PI * 2 * 3 + x * 0.05) * 0.25;
      let v = (rng() - 0.5) * 2 * cfg.amp + wave * cfg.amp * 0.7;
      // Slight darkening toward ribbon edges.
      const edge = Math.min(x, W - 1 - x) / (W * 0.5);
      const edgeShade = 1 - Math.pow(clamp(1 - edge, 0, 1), 3) * 0.28;
      const n = (rng() - 0.5) * 2;
      data[i] = clamp((cfg.base[0] + v) * edgeShade + n * 10, 0, 255);
      data[i + 1] = clamp((cfg.base[1] + v) * edgeShade + n * 10, 0, 255);
      data[i + 2] = clamp((cfg.base[2] + v) * edgeShade + n * 10, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Ruts / tracks.
  ctx.save();
  if (kind === 'asphalt') {
    // Aggregate flecks.
    for (let k = 0; k < 1700; k++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(190,195,200,0.16)' : 'rgba(15,16,18,0.24)';
      const r = 0.4 + rng() * 1.1;
      ctx.fillRect(rng() * W, rng() * H, r, r);
    }
    // Tar patches & fine cracks.
    ctx.strokeStyle = 'rgba(20,21,23,0.45)';
    for (let k = 0; k < 7; k++) {
      let x = 20 + rng() * (W - 40), y = rng() * H;
      ctx.lineWidth = 1 + rng() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) { x += (rng() - 0.5) * 22; y += 10 + rng() * 22; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // Edge lines (worn).
    ctx.strokeStyle = 'rgba(218,174,54,0.72)';
    ctx.lineWidth = 5;
    for (const x of [11, W - 11]) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    // Dashed centre line with a clean 512px loop: pattern 64 on / 192 off, offset handled per loop.
    ctx.strokeStyle = 'rgba(236,236,226,0.82)';
    ctx.lineWidth = 6;
    ctx.setLineDash([64, 192]);
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.setLineDash([]);
    // Subtle tyre polish lanes.
    for (const x of [W * 0.27, W * 0.73]) {
      const g = ctx.createLinearGradient(x - 24, 0, x + 24, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(180,190,200,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 24, 0, 48, H);
    }
  } else {
    // Tyre ruts for all off-road surfaces.
    const rutAlpha = kind === 'mud' ? 0.5 : kind === 'rock' ? 0.16 : 0.28;
    for (const x of [W * 0.29, W * 0.71]) {
      const g = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
      g.addColorStop(0, 'rgba(20,16,12,0)');
      g.addColorStop(0.5, `rgba(20,16,12,${rutAlpha})`);
      g.addColorStop(1, 'rgba(20,16,12,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 26, 0, 52, H);
      // Rut highlight edge.
      ctx.strokeStyle = 'rgba(210,190,160,0.10)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 17, 0); ctx.lineTo(x - 17, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 17, 0); ctx.lineTo(x + 17, H); ctx.stroke();
    }
    if (kind === 'gravel' || kind === 'extreme') {
      for (let k = 0; k < 1300; k++) {
        const r = 0.8 + rng() * 2.5;
        const l = 110 + rng() * 95;
        ctx.fillStyle = `rgba(${l | 0},${(l * 0.93) | 0},${(l * 0.8) | 0},${0.25 + rng() * 0.4})`;
        ctx.beginPath(); ctx.ellipse(rng() * W, rng() * H, r, r * (0.6 + rng() * 0.5), rng() * 3, 0, 6.3); ctx.fill();
      }
    }
    if (kind === 'dirt' || kind === 'extreme') {
      ctx.fillStyle = 'rgba(196,176,140,0.13)';
      ctx.fillRect(W / 2 - 10, 0, 20, H);
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = `rgba(160,145,120,${0.2 + rng() * 0.25})`;
        ctx.beginPath(); ctx.ellipse(rng() * W, rng() * H, 1 + rng() * 3, 1 + rng() * 2, rng() * 3, 0, 6.3); ctx.fill();
      }
    }
    if (kind === 'mud') {
      for (let k = 0; k < 26; k++) {
        const x = 20 + rng() * (W - 40), y = rng() * H;
        ctx.fillStyle = `rgba(120,102,82,${0.10 + rng() * 0.15})`;
        ctx.beginPath(); ctx.ellipse(x, y, 10 + rng() * 26, 14 + rng() * 40, 0, 0, 6.3); ctx.fill();
        ctx.strokeStyle = 'rgba(28,22,17,0.3)'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    if (kind === 'rock') {
      // Slab cracks.
      ctx.strokeStyle = 'rgba(36,32,28,0.45)';
      for (let k = 0; k < 12; k++) {
        let x = rng() * W, y = rng() * H;
        ctx.lineWidth = 1 + rng() * 2;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 0; s < 5; s++) { x += (rng() - 0.5) * 50; y += (rng() - 0.3) * 40; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      // Lighter slab highlights.
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = `rgba(200,190,170,${0.04 + rng() * 0.06})`;
        ctx.beginPath(); ctx.ellipse(rng() * W, rng() * H, 20 + rng() * 40, 20 + rng() * 50, rng() * 3, 0, 6.3); ctx.fill();
      }
    }
  }
  ctx.restore();
  const tex = canvasTexture(c, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function getRoadMaterial(kind) {
  if (ROAD_MATERIALS[kind]) return ROAD_MATERIALS[kind];
  if (!ROAD_TEXTURES[kind]) ROAD_TEXTURES[kind] = buildRoadTexture(kind);
  const mat = new THREE.MeshStandardMaterial({
    map: ROAD_TEXTURES[kind], roughness: kind === 'mud' ? 0.55 : 0.93, metalness: 0.02,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  ROAD_MATERIALS[kind] = mat;
  return mat;
}

/* ------------------------------------------------------------------ */
/* Signs                                                              */
/* ------------------------------------------------------------------ */
export function createSignMaterial(title, subtitle = '', opts = {}) {
  const W = 512, H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const bg = opts.bg || '#2e3a2c';
  const fg = opts.fg || '#f1e7cf';
  const accent = opts.accent || '#d9a441';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // Weathered grain / speckles.
  const rng = mulberry32(title.length * 97 + 13);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rng() * W, rng() * H, 1 + rng() * 3, 1 + rng() * 12);
  }
  ctx.strokeStyle = accent; ctx.lineWidth = 10; ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(26, 26, W - 52, H - 52);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const fontSize = opts.fontSize || (title.length > 16 ? 42 : 56);
  ctx.font = `700 ${fontSize}px "Arial Narrow", "Barlow", Arial, sans-serif`;
  ctx.fillText(title, W / 2, subtitle ? H / 2 - 26 : H / 2 + 2);
  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = `600 ${opts.subSize || 28}px "Arial Narrow", "Barlow", Arial, sans-serif`;
    ctx.fillText(subtitle, W / 2, H / 2 + 42);
  }
  const tex = canvasTexture(c, false);
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.05 });
}

export function createLabelMaterial(text, color = '#ffd15c', bg = 'rgba(10,14,18,0.92)') {
  const W = 256, H = 64;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(2, 2, W - 4, H - 4);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 30px "Arial Narrow", "Barlow", Arial, sans-serif';
  ctx.fillText(text, W / 2, H / 2 + 2);
  return new THREE.SpriteMaterial({ map: canvasTexture(c, false), transparent: true, depthTest: false, depthWrite: false });
}

/* ------------------------------------------------------------------ */
/* Shared materials                                                   */
/* ------------------------------------------------------------------ */
const M = {};
function std(color, roughness = 0.85, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}
export function initSharedMaterials() {
  if (M.ready) return M;
  M.concrete = std(0x8c8a84, 0.95);
  M.concreteDark = std(0x5f5e5a, 0.96);
  M.concreteWarm = std(0xa39883, 0.94);
  M.asphalt = std(0x474a4d, 0.96);
  M.steel = std(0x8a9298, 0.42, 0.72);
  M.steelDark = std(0x343a3f, 0.52, 0.65);
  M.steelGalv = std(0xa8b0b3, 0.5, 0.55);
  M.rust = std(0x8b4c2f, 0.92, 0.25);
  M.rustDark = std(0x5a3626, 0.94, 0.2);
  M.iron = std(0x2c3033, 0.62, 0.55);
  M.chrome = std(0xd7dde0, 0.18, 0.92);
  M.black = std(0x141618, 0.9);
  M.rubber = std(0x161718, 0.96);
  M.wood = std(0x9a7048, 0.9);
  M.woodDark = std(0x5c412a, 0.93);
  M.woodPale = std(0xb89368, 0.9);
  M.log = std(0x6d4e34, 0.96);
  M.plank = std(0x7d5e42, 0.92);
  M.brick = std(0x8d5543, 0.95);
  M.stucco = std(0xd8cdb7, 0.94);
  M.stuccoWarm = std(0xd6b98d, 0.94);
  M.stuccoCool = std(0xb9c2c1, 0.94);
  M.roofRed = std(0x7b3a2d, 0.86);
  M.roofGreen = std(0x3f5644, 0.86);
  M.roofSlate = std(0x424a52, 0.82, 0.1);
  M.roofRust = std(0x704737, 0.9, 0.15);
  M.wallCream = std(0xcabf9f, 0.94);
  M.wallRed = std(0x874639, 0.93);
  M.wallBlue = std(0x526a7a, 0.92);
  M.wallGreen = std(0x53624d, 0.93);
  M.wallOchre = std(0xb4884a, 0.93);
  M.wallOlive = std(0x5f664d, 0.93);
  M.garageWall = std(0x6d7477, 0.88, 0.08);
  M.garageTrim = std(0xd8a23c, 0.65, 0.2);
  M.glass = std(0x8dbfd6, 0.08, 0.15, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
  M.glassTinted = std(0x1c2a33, 0.08, 0.35, { transparent: true, opacity: 0.62, side: THREE.DoubleSide });
  M.glassCracked = std(0x9ec6d8, 0.25, 0.1, { transparent: true, opacity: 0.38, side: THREE.DoubleSide });
  M.tentGreen = std(0x4b6b4e, 0.95, 0, { side: THREE.DoubleSide });
  M.tentOrange = std(0xb5652b, 0.95, 0, { side: THREE.DoubleSide });
  M.tentBrown = std(0x6d543b, 0.95, 0, { side: THREE.DoubleSide });
  M.tentYellow = std(0xb6973d, 0.95, 0, { side: THREE.DoubleSide });
  M.tarp = std(0x4d6d5a, 0.94, 0, { side: THREE.DoubleSide });
  M.canvas = std(0x77704d, 0.96, 0, { side: THREE.DoubleSide });
  M.canvasOlive = std(0x545b43, 0.96, 0, { side: THREE.DoubleSide });
  M.red = std(0xa6362e, 0.8);
  M.blue = std(0x2f5c8a, 0.8);
  M.yellow = std(0xd6a52c, 0.75);
  M.orange = std(0xcf6425, 0.78);
  M.white = std(0xe3e4df, 0.85);
  M.green = std(0x3e6b48, 0.85);
  M.lampWarm = new THREE.MeshStandardMaterial({ color: 0xffe3a8, emissive: 0xffb347, emissiveIntensity: 1.6, roughness: 0.4 });
  M.lampCool = new THREE.MeshStandardMaterial({ color: 0xdff1ff, emissive: 0x9fd6ff, emissiveIntensity: 1.2, roughness: 0.4 });
  M.lampOff = std(0x777a7c, 0.5);
  M.windowDark = std(0x1f2c34, 0.15, 0.4);
  M.windowWarm = new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffb04a, emissiveIntensity: 0.75, roughness: 0.5 });
  M.fire = new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff6a00, emissiveIntensity: 2.8, roughness: 0.6 });
  M.hay = std(0xc8a85a, 0.95);
  M.dirt = std(0x5a4632, 0.98);
  M.snow = std(0xe4ebf2, 0.86);
  M.rockProp = std(0x77736b, 0.95, 0, { flatShading: true });
  M.rockWarm = std(0x9a7a63, 0.95, 0, { flatShading: true });
  M.grassProp = std(0x5c7b44, 0.95);
  M.ready = true;
  return M;
}

export function getMaterials() {
  return M.ready ? M : initSharedMaterials();
}
