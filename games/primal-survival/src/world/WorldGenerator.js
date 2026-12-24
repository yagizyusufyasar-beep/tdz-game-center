import { Simplex, RNG, clamp, lerp, smoothstep, hash2 } from '../core/Utils.js';
import { B } from './BiomeManager.js';
export const WORLD = 3072, HALF = 1536, CHUNK = 96, CHUNKS = WORLD / CHUNK;
export const GN = 1025, GS = 3;      // design grid
export const FN = 2049, FS = 1.5;    // physics / render grid
const NOWATER = -999;
const gauss = (x, z, cx, cz, r) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
const segDist = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };

// Hand-placed geography; noise supplies the detail.
export const VOLCANO = { x: 860, z: -400, r: 350, h: 235, crater: 62, lava: 168 };
const LAKES = [
  { id: 'tarn', name: 'Highreach Tarn', x: 250, z: -470, r: 62, depth: 14 },
  { id: 'mirror', name: 'Mirrormere', x: -90, z: -90, r: 150, depth: 24 },
  { id: 'lotus', name: 'Lotus Basin', x: -640, z: 330, r: 92, depth: 13 },
  { id: 'ember', name: 'Copperpan', x: 560, z: -60, r: 58, depth: 9 }
];
const RIVERS = [
  { name: 'Stairwater', from: 'tarn', to: 'mirror', w: 7, pts: [[250, -470], [180, -390], [150, -320], [70, -255], [-20, -200], [-90, -90]], falls: [.3, .56] },
  { name: 'Long Amble', from: 'mirror', to: 'sea', w: 11, pts: [[-90, -90], [-60, 70], [30, 200], [-20, 350], [70, 520], [40, 700], [150, 860], [120, 1030], [190, 1330]], falls: [] },
  { name: 'Jadevein', from: null, to: 'lotus', w: 7, pts: [[-470, -520], [-520, -400], [-600, -290], [-570, -150], [-660, -20], [-610, 130], [-640, 330]], falls: [.22, .55] },
  { name: 'Lotusrun', from: 'lotus', to: 'sea', w: 9, pts: [[-640, 330], [-760, 390], [-850, 340], [-980, 420], [-1100, 400], [-1400, 470]], falls: [.35] },
  { name: 'Copper Creek', from: 'ember', to: 'sea', w: 8, pts: [[560, -60], [520, 80], [590, 220], [560, 370], [680, 520], [740, 680], [860, 820], [980, 1200]], falls: [.18] }
];
// type: ruin | facility | nest | cave | camp | vista. pad = flattened radius.
const PLACES = [
  { id: 'colonnade', type: 'ruin', name: 'The Broken Colonnade', x: -330, z: 690, pad: 34, xp: 60 },
  { id: 'court', type: 'ruin', name: 'The Sunken Court', x: -980, z: -60, pad: 36, xp: 90 },
  { id: 'altar', type: 'ruin', name: 'Skyward Altar', x: 60, z: -590, pad: 26, xp: 140 },
  { id: 'outpost', type: 'facility', name: 'Meridian Outpost 3', x: -330, z: -330, pad: 32, xp: 110 },
  { id: 'fieldlab', type: 'facility', name: 'Meridian Field Lab', x: 720, z: 330, pad: 34, xp: 120 },
  { id: 'station', type: 'facility', name: 'Frostline Weather Station', x: -330, z: -760, pad: 26, xp: 180 },
  { id: 'brood', type: 'nest', name: 'The Broodfields', x: 330, z: 560, pad: 30, xp: 60, species: 'parasaur' },
  { id: 'hollows', type: 'nest', name: 'Raptor Hollows', x: -790, z: 640, pad: 28, xp: 90, species: 'raptor' },
  { id: 'roost', type: 'nest', name: 'The Sky Roost', x: 560, z: -640, pad: 24, xp: 160, species: 'argentavis' },
  { id: 'crown', type: 'nest', name: "Tyrant's Cradle", x: 1010, z: 160, pad: 28, xp: 200, species: 'rex' },
  { id: 'cave_echo', type: 'cave', name: 'Echoing Hollow', x: 260, z: 880, pad: 13, xp: 120, cave: 'echo' },
  { id: 'cave_mire', type: 'cave', name: 'Mirefall Den', x: 610, z: 640, pad: 13, xp: 160, cave: 'mire' },
  { id: 'cave_frost', type: 'cave', name: 'Frostvein Cavern', x: -620, z: -560, pad: 13, xp: 220, cave: 'frost' },
  { id: 'cave_ember', type: 'cave', name: 'Emberdeep', x: 640, z: -230, pad: 13, xp: 240, cave: 'ember' },
  { id: 'cave_grotto', type: 'cave', name: 'The Drowned Grotto', x: -1235, z: 770, pad: 10, xp: 220, cave: 'grotto', sea: true },
  { id: 'overlook', type: 'vista', name: 'Four Winds Overlook', x: 330, z: 190, pad: 14, xp: 50 },
  { id: 'summit', type: 'vista', name: 'Mount Varkuun Summit', x: -60, z: -770, pad: 11, xp: 260 },
  { id: 'cinder', type: 'vista', name: 'Cinderhorn Rim', x: 792, z: -400, pad: 7, xp: 240 },
  { id: 'glass', type: 'vista', name: 'Glasswater Cove', x: -900, z: -820, pad: 18, xp: 140 }
];

export class WorldGenerator {
  constructor(seed = 1337) { this.seed = seed; }
  async generate(progress = async () => { }) {
    const s = this.seed; this.n1 = new Simplex(s); this.n2 = new Simplex(s + 101); this.n3 = new Simplex(s + 202);
    const G = this.coarse = new Float32Array(GN * GN);
    for (let j = 0; j < GN; j++) { const z = j * GS - HALF; for (let i = 0; i < GN; i++) G[j * GN + i] = this.base(i * GS - HALF, z); if (j % 64 === 0) await progress(j / GN * .45, 'Raising the island'); }
    this.water = new Float32Array(GN * GN).fill(NOWATER);
    this.makeLakes(); await progress(.5, 'Filling the lakes');
    this.makeRivers(); await progress(.56, 'Carving the rivers');
    this.makePlaces(); await progress(.6, 'Placing landmarks');
    await this.refine(progress); await this.makeBiomes(progress); this.findStart();
    this.coarse = null;
  }
  base(x, z) {
    const n1 = this.n1, n2 = this.n2;
    const wx = x + 70 * n1.fbm(x / 380, z / 380, 3), wz = z + 70 * n1.fbm(x / 380 + 40, z / 380 - 20, 3);
    const r = Math.hypot(wx, wz * 1.02) / (1265 + 420 * n2.fbm(x / 560 + 9, z / 560, 3));
    const inland = 1 - smoothstep(.74, .99, r);
    let h = r > .985 ? lerp(-1.2, -64, smoothstep(.985, 1.42, r)) + 5 * n1.fbm(x / 90, z / 90, 3) * smoothstep(1, 1.15, r) : lerp(-1.2, 5, smoothstep(.985, .9, r));
    if (r > 1.0) h += 26 * Math.pow(Math.max(0, n2.n2(x / 170, z / 170)), 2) * smoothstep(1.03, 1.12, r) * (1 - smoothstep(1.3, 1.5, r)); // reefs
    const hills = 15 + 19 * n1.fbm(x / 420, z / 420, 4) + 7 * n2.fbm(x / 130, z / 130, 3);
    h += inland * Math.max(-1, hills);
    // northern uplands + main ridge
    h += inland * 58 * smoothstep(60, -620, z) * (.75 + .35 * n2.n2(x / 330, z / 330));
    const md = Math.min(segDist(wx, wz, -640, -600, -60, -770), segDist(wx, wz, -60, -770, 520, -680)), m = Math.exp(-(md * md) / (215 * 215));
    if (m > .0005) { const rg = n1.ridged(x / 330 + 3, z / 330, 5); h += inland * m * (40 + 210 * rg); }
    h += 120 * gauss(wx, wz, -60, -770, 150) * (.8 + .5 * n1.ridged(x / 120, z / 120, 3));
    // jungle hills
    const j = gauss(x, z, -900, 40, 380); if (j > .001) h += inland * j * 34 * n2.ridged(x / 210, z / 210, 3);
    // long grass: gentle rolling plain
    const g = smoothstep(.25, .75, Math.max(gauss(x, z, 60, 560, 430), gauss(x, z, -330, 720, 260))); h = lerp(h, 9 + 6 * n1.fbm(x / 240, z / 240, 3) + (r > .9 ? (h - 9) * smoothstep(.9, .98, r) : 0), g * .85);
    // swamp: nearly at sea level with many pools
    const w = smoothstep(.3, .7, gauss(x, z, 760, 690, 300)); h = lerp(h, .55 + 1.9 * n2.fbm(x / 46, z / 46, 3) + 1.2 * n1.n2(x / 170, z / 170), w * (r < .97 ? 1 : 0.3));
    // badlands: terraced mesas
    const b = smoothstep(.35, .7, gauss(x, z, 1000, 130, 285)) * (r < .97 ? 1 : 0);
    if (b > 0) { let v = clamp(n2.ridged(x / 250 + 7, z / 250, 3) * 1.75 - .18) * 74, st = 17, k = Math.floor(v / st), f = v / st - k; v = (k + smoothstep(.36, .62, f)) * st; h = lerp(h, 11 + v + 1.6 * n1.fbm(x / 40, z / 40, 3), b); }
    // volcano
    const vd = Math.hypot(x - VOLCANO.x, z - VOLCANO.z) + 16 * n1.fbm(x / 80, z / 80, 3);
    if (vd < VOLCANO.r) { const t = 1 - vd / VOLCANO.r; let c = VOLCANO.h * Math.pow(t, 1.35) * (1 + .12 * n1.ridged(x / 60, z / 60, 3) * t); if (vd < VOLCANO.crater * 1.3) c = Math.min(c, lerp(152, 214, smoothstep(12, VOLCANO.crater * 1.15, vd))); h = Math.max(h, h * (1 - smoothstep(0, .35, t)) + c + 10 * (1 - t)); }
    return h;
  }
  gridAt(x, z) { const i = clamp((x + HALF) / GS, 0, GN - 1.001), j = clamp((z + HALF) / GS, 0, GN - 1.001), a = i | 0, b = j | 0, u = i - a, v = j - b, G = this.coarse, k = b * GN + a; return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + GN] * (1 - u) + G[k + GN + 1] * u) * v; }
  each(x, z, r, f) { const i0 = Math.max(0, Math.floor((x - r + HALF) / GS)), i1 = Math.min(GN - 1, Math.ceil((x + r + HALF) / GS)), j0 = Math.max(0, Math.floor((z - r + HALF) / GS)), j1 = Math.min(GN - 1, Math.ceil((z + r + HALF) / GS)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * GN + i, i * GS - HALF, j * GS - HALF); }
  makeLakes() {
    this.lakes = LAKES.map(l => ({ ...l }));
    for (const l of this.lakes) {
      let min = 1e9, sum = 0; for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, h = this.gridAt(l.x + Math.cos(a) * l.r, l.z + Math.sin(a) * l.r); min = Math.min(min, h); sum += h; }
      l.level = Math.max(3, lerp(min, sum / 24, .3) - 1);
      this.each(l.x, l.z, l.r * 2.4, (k, x, z) => {
        const a = Math.atan2(z - l.z, x - l.x), R = l.r * (1 + .16 * this.n3.n2(Math.cos(a) * 1.7 + l.x, Math.sin(a) * 1.7) + .06 * this.n3.n2(Math.cos(a) * 5, Math.sin(a) * 5 + l.z)), d = Math.hypot(x - l.x, z - l.z) / R;
        if (d < 1) { this.coarse[k] = l.level - .1 - l.depth * Math.pow(1 - d * d, .8); this.water[k] = l.level; }
        else { const t = smoothstep(1, 1.75, d); this.coarse[k] = lerp(l.level + .5 + (d - 1) * 9, this.coarse[k], t); if (d < 1.06) this.water[k] = l.level; }
      });
    }
  }
  makeRivers() {
    this.rivers = []; this.waterfalls = []; const lk = id => this.lakes.find(l => l.id === id);
    for (const def of RIVERS) {
      const P = def.pts, path = []; // Catmull-Rom, ~3m spacing with a gentle meander
      for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], L = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.ceil(L / 3); for (let k = 0; k < n; k++) { const t = k / n, f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); path.push({ x: f(0), z: f(1) }); } }
      if (def.to === 'sea') { const c = path.findIndex((p, i) => i > path.length * .4 && this.gridAt(p.x, p.z) < -2.2); if (c > 0) path.length = c; }
      const N = path.length; path.forEach((p, i) => { const e = Math.sin(Math.PI * i / N); p.x += e * 16 * this.n3.n2(i / 26, def.w); p.z += e * 16 * this.n3.n2(i / 26 + 50, def.w); });
      const src = lk(def.from), dst = lk(def.to), end = dst ? dst.level : 0; let L = src ? src.level : this.gridAt(path[0].x, path[0].z) - 1.5;
      const inS = p => src && Math.hypot(p.x - src.x, p.z - src.z) < src.r * .95, inD = p => dst ? Math.hypot(p.x - dst.x, p.z - dst.z) < dst.r * 1.02 : false;
      for (const p of path) { if (!inS(p)) L = Math.min(L, Math.max(end, this.gridAt(p.x, p.z) - 1.1)); if (inD(p)) L = end; p.y = Math.max(L, end); }
      if (!dst) for (let i = 0; i < N; i++) if (this.gridAt(path[i].x, path[i].z) < 1) { for (let k = i; k < N; k++) path[k].y = 0; break; }
      // smooth the profile, then concentrate the drop inside each falls window into a single plunge
      for (let q = 0; q < 6; q++) for (let i = 1; i < N - 1; i++) if (!inD(path[i])) path[i].y = Math.min(path[i].y, (path[i - 1].y + path[i].y + path[i + 1].y) / 3);
      for (const f of def.falls) { const i0 = Math.floor(f * N), i1 = Math.min(N - 2, i0 + Math.floor(N * .17)), top = path[i0].y, bot = path[i1].y; if (top - bot < 4) continue; for (let i = i0 + 1; i <= i1; i++) path[i].y = bot; const a = path[i0], b = path[i0 + 1]; this.waterfalls.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, top, bot, w: def.w, ang: Math.atan2(b.x - a.x, b.z - a.z), river: def.name }); }
      path.forEach((p, i) => { p.w = def.w * (.7 + .5 * i / N) * (1 + .22 * this.n3.n2(i / 14, 7)); });
      // carve: for each cell take the nearest path sample
      const best = new Map(); const R = def.w + 46;
      for (let i = 0; i < N; i++) { const p = path[i]; this.each(p.x, p.z, R, (k, x, z) => { const d = Math.hypot(x - p.x, z - p.z), o = best.get(k); if (!o || d < o.d) best.set(k, { d, i }); }); }
      for (const [k, o] of best) {
        const p = path[o.i], w = p.w, G = this.coarse; if (this.water[k] > NOWATER && (inS(p) || inD(p))) continue;
        if (o.d < w) { const bed = p.y - .5 - Math.min(3.2, w * .3) * (1 - (o.d / w) ** 2); G[k] = Math.min(G[k], bed); if (this.water[k] === NOWATER) this.water[k] = p.y; else this.water[k] = Math.max(this.water[k], p.y); }
        else if (p.y > .25 || G[k] > p.y + .45 + (o.d - w) * .1) { const t = smoothstep(0, 1, (o.d - w) / 44), bank = p.y + .45 + (o.d - w) * .1; G[k] = G[k] > bank ? lerp(bank, G[k], t) : Math.max(G[k], lerp(p.y + .45, G[k], smoothstep(4, 16, o.d - w))); if (o.d < w + 3.5 && this.water[k] === NOWATER) this.water[k] = p.y; }
      }
      this.rivers.push({ ...def, path });
    }
  }
  makePlaces() {
    this.places = PLACES.map(p => ({ ...p })); { const c = this.places.find(p => p.id === 'glass'), l = Math.hypot(c.x, c.z), ux = c.x / l, uz = c.z / l; let q = l - 500; while (q < l + 500 && this.gridAt(ux * q, uz * q) > 1.6) q += 4; c.x = ux * (q - 14); c.z = uz * (q - 14); }
    this.waterfalls.slice().sort((a, b) => (b.top - b.bot) - (a.top - a.bot)).slice(0, 3).forEach((wf, i) => this.places.push({ id: 'falls_' + i, type: 'vista', name: ['The Weeping Stair', 'The Lower Stair', 'Jadevein Falls'][i], x: wf.x, z: wf.z, pad: 0, xp: 90 - i * 20 }));
    for (const l of this.lakes) this.places.push({ id: 'lake_' + l.id, type: 'vista', name: l.name, x: l.x, z: l.z, pad: 0, xp: 40, radius: l.r + 25 });
    for (const p of this.places) {
      if (!p.pad) { p.y = this.gridAt(p.x, p.z); continue; }
      let s = 0, n = 0; this.each(p.x, p.z, p.pad * .8, k => { s += this.coarse[k]; n++; }); let y = s / n; if (!p.sea) y = Math.max(y, 2.4); else y = Math.min(y, -11); p.y = y;
      this.each(p.x, p.z, p.pad * 2, (k, x, z) => { if (this.water[k] > NOWATER) return; const t = smoothstep(p.pad, p.pad * 1.9, Math.hypot(x - p.x, z - p.z)); this.coarse[k] = lerp(y, this.coarse[k], t); });
    }
  }
  async refine(progress) { // bicubic upsample + small scale relief
    const F = this.height = new Float32Array(FN * FN), G = this.coarse, n = this.n3, W = this.water;
    const cr = (a, b, c, d) => (-a + 9 * b + 9 * c - d) / 16, g = (i, j) => G[clamp(j, 0, GN - 1) * GN + clamp(i, 0, GN - 1)];
    for (let j = 0; j < FN; j++) {
      const oj = j & 1, cj = j >> 1; for (let i = 0; i < FN; i++) {
        const oi = i & 1, ci = i >> 1; let h;
        if (!oi && !oj) h = G[cj * GN + ci]; else if (!oj) h = cr(g(ci - 1, cj), g(ci, cj), g(ci + 1, cj), g(ci + 2, cj)); else if (!oi) h = cr(g(ci, cj - 1), g(ci, cj), g(ci, cj + 1), g(ci, cj + 2)); else h = (g(ci, cj) + g(ci + 1, cj) + g(ci, cj + 1) + g(ci + 1, cj + 1)) / 4;
        const x = i * FS - HALF, z = j * FS - HALF; const wet = W[cj * GN + ci] > NOWATER; const amp = (wet ? .12 : .3) + smoothstep(70, 190, h) * .9; h += amp * (n.n2(x / 11, z / 11) + .5 * n.n2(x / 4.6, z / 4.6)); F[j * FN + i] = h;
      }
      if (j % 256 === 0) await progress(.6 + j / FN * .25, 'Weathering the rock');
    }
    for (const p of this.places) if (p.pad) { const i0 = Math.floor((p.x - p.pad + HALF) / FS), i1 = Math.ceil((p.x + p.pad + HALF) / FS), j0 = Math.floor((p.z - p.pad + HALF) / FS), j1 = Math.ceil((p.z + p.pad + HALF) / FS); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i * FS - HALF - p.x, j * FS - HALF - p.z); if (d < p.pad) F[j * FN + i] = lerp(p.y, F[j * FN + i], smoothstep(p.pad * .7, p.pad, d) * .9 + .1); } p.y = this.heightAt(p.x, p.z); }
  }
  async makeBiomes(progress) {
    const M = this.biome = new Uint8Array(GN * GN), A = this.splatA = new Uint8Array(GN * GN * 4), C = this.splatB = new Uint8Array(GN * GN * 4), n = this.n2, F = this.height, W = this.water;
    for (let j = 0; j < GN; j++) {
      for (let i = 0; i < GN; i++) {
        const k = j * GN + i, x = i * GS - HALF, z = j * GS - HALF, h = F[(j * 2) * FN + i * 2], e = 18 * n.fbm(x / 60, z / 60, 3) + 26 * n.fbm(x / 260 + 5, z / 260, 2);
        const inWater = W[k] > NOWATER && W[k] > h, sw = gauss(x, z, 760, 690, 300) + e * .006, bad = gauss(x, z, 1000, 130, 285) + e * .008, vol = 1 - (Math.hypot(x - VOLCANO.x, z - VOLCANO.z) + e * 1.8) / (VOLCANO.r * 1.12);
        const snowL = 200 + e * 1.2 - smoothstep(-300, -900, z) * 26, jun = Math.max(gauss(x, z, -900, 40, 470), gauss(x, z, -760, 480, 330)) + e * .008, pine = smoothstep(-90, -240, z + e * 5);
        let b, w = [0, 0, 0, 0, 0, 0, 0, 0]; // grass forest sand mud | rock snow basalt redsand
        if (h < -1.5 && !inWater) { b = B.OCEAN; w[2] = 1; if (h < -14) { w[2] = .6; w[4] = .4 * smoothstep(-.1, .5, n.n2(x / 60, z / 60)) + .1; } }
        else if (vol > .04) { b = B.VOLCANIC; w[6] = 1; const q = smoothstep(.04, .2, vol); w[6] = q; w[0] = 1 - q; }
        else if (bad > .42) { b = B.BADLANDS; const q = smoothstep(.42, .56, bad); w[7] = q; w[0] = 1 - q; if (h < 3) w[2] = .5; }
        else if (h > snowL) { b = B.SNOW; w[5] = 1; }
        else if (h > 128 + e) { b = B.MOUNTAIN; const q = smoothstep(snowL - 26, snowL, h); w[4] = .5; w[5] = q * .8; w[0] = .55 * (1 - q); }
        else if (sw > .42 && h < 9) { b = B.SWAMP; w[3] = .72; w[1] = .3 + e * .01; w[0] = .2; }
        else if (h < 3.4 + e * .05 && !inWater) { b = B.BEACH; w[2] = 1; }
        else if (jun > .4) { b = B.JUNGLE; w[1] = .8; w[0] = .35 + e * .015; w[3] = .12; }
        else if (pine > .5) { b = B.PINE; w[1] = .75; w[0] = .4 + e * .02; }
        else { b = B.GRASSLAND; w[0] = 1; w[1] = clamp(e * .03); }
        if (b !== B.BEACH && b !== B.OCEAN && b !== B.SNOW && b !== B.VOLCANIC && h < 5.5) w[2] += smoothstep(5.5, 3.2, h) * (b === B.SWAMP ? 0 : .8);
        if (inWater) { const d = W[k] - h; w = w.map(v => v * .25); w[3] += .5; w[2] += .5; if (d > 6) w[3] += .5; }
        for (const p of this.places) if (p.pad && p.type !== 'vista') { const d = Math.hypot(x - p.x, z - p.z); if (d < p.pad) { const q = 1 - smoothstep(p.pad * .45, p.pad, d); w[3] += q * .7; w[0] *= 1 - q * .6; } }
        let s = 0; for (let q = 0; q < 8; q++) { w[q] = Math.max(0, w[q]); s += w[q]; } for (let q = 0; q < 4; q++) { A[k * 4 + q] = w[q] / s * 255; C[k * 4 + q] = w[q + 4] / s * 255; }
        M[k] = b;
      }
      if (j % 128 === 0) await progress(.85 + j / GN * .15, 'Seeding the biomes');
    }
  }
  findStart() { let best = { x: 0, z: 1150 }; for (let z = 1400; z > 700; z -= 3) { const h = this.heightAt(-90, z); if (h > 1.9) { best = { x: -90, z }; break; } } this.start = { ...best, y: this.heightAt(best.x, best.z) }; this.places.push({ id: 'strand', type: 'camp', name: 'Castaway Strand', x: best.x, z: best.z, y: this.start.y, pad: 0, radius: 60, xp: 20 }); }

  // ---- queries ----
  heightAt(x, z) { // matches the rendered triangle surface (diagonal split i+1,j -> i,j+1)
    const i = clamp((x + HALF) / FS, 0, FN - 1.001), j = clamp((z + HALF) / FS, 0, FN - 1.001), a = i | 0, b = j | 0, u = i - a, v = j - b, F = this.height, k = b * FN + a;
    const h10 = F[k + 1], h01 = F[k + FN]; if (u + v <= 1) { const h = F[k]; return h + (h10 - h) * u + (h01 - h) * v; } const h11 = F[k + FN + 1]; return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
  normalAt(x, z, out) { const e = 1.5, a = this.heightAt(x - e, z) - this.heightAt(x + e, z), b = this.heightAt(x, z - e) - this.heightAt(x, z + e), l = Math.hypot(a, 2 * e, b); out.x = a / l; out.y = 2 * e / l; out.z = b / l; return out; }
  slopeAt(x, z) { const e = 1.5; return Math.hypot(this.heightAt(x - e, z) - this.heightAt(x + e, z), this.heightAt(x, z - e) - this.heightAt(x, z + e)) / (2 * e); }
  cell(x, z) { const i = clamp(Math.round((x + HALF) / GS), 0, GN - 1), j = clamp(Math.round((z + HALF) / GS), 0, GN - 1); return j * GN + i; }
  biomeAt(x, z) { return this.biome[this.cell(x, z)]; }
  // Water surface height at a point (sea level is 0). Inland dry ground below sea level does not exist outside pools.
  waterAt(x, z) { const w = this.water[this.cell(x, z)]; return w > 0 ? w : 0; }
  depthAt(x, z) { return this.waterAt(x, z) - this.heightAt(x, z); }
  inBounds(x, z) { return Math.abs(x) < HALF - 12 && Math.abs(z) < HALF - 12; }
  rngFor(cx, cz, salt = 0) { return new RNG(hash2(cx, cz, this.seed + salt)); }
}
