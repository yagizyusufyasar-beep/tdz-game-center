// Heightfield terrain with analytic precomputation, route carving, bridges and surface queries.
import * as THREE from 'three';
import {
  WORLD, HUBS, ROUTES, riverXAt, riverHalfWidthAt, TERRAIN_INFO,
} from '../data/worldLayout.js';
import { Noise2D, clamp, lerp, smoothstep, mulberry32, TAU, hash2 } from '../core/MathUtils.js';

const WATER_Y = WORLD.waterLevel;
const SURF_N = 1153;
const SURF_CELL = WORLD.size / (SURF_N - 1);
const ROAD_CODE = { asphalt: 1, gravel: 2, dirt: 3, mud: 4, rock: 5, extreme: 6 };
const CODE_INFO = { 1: 'asphalt', 2: 'gravel', 3: 'dirt', 4: 'mud', 5: 'rock_trail', 6: 'dirt' };
const INFO_FAMILY = {
  asphalt: 'asphalt', bridge: 'asphalt', gravel: 'gravel', dirt: 'dirt', grass: 'grass', forest: 'forest',
  mud: 'mud', mud_shallow: 'mud', sand: 'sand', rock: 'rock', rock_trail: 'rock', snow: 'snow', swamp: 'swamp', waterbed: 'waterbed',
};

const PAL = {};
function hexColor(hex) { return new THREE.Color(hex); }
const initPalette = () => {
  if (PAL.ready) return;
  const hex = {
    grass: 0x648247, grassDry: 0x928e58, grassLush: 0x4f7a3f, forest: 0x445831, forestNeedle: 0x61543b,
    mud: 0x574432, mudWet: 0x3e3329, mudShallow: 0x766044, sand: 0xcf9f61, sandLight: 0xdab578, mesaRed: 0xa65a3d, mesaDark: 0x864a39,
    rock: 0x746f67, rockDark: 0x57544f, scree: 0x8c887f, snow: 0xe9eff4, snowShadow: 0xc8d6e4, snowRock: 0x6d7075,
    swamp: 0x3b422c, swampMoss: 0x4e4d30, riverbed: 0x4b4a3c, shore: 0x5f5742,
  };
  for (const k in hex) PAL[k] = hexColor(hex[k]);
  PAL.ready = true;
};

export class Terrain {
  constructor() {
    initPalette();
    this.half = WORLD.half;
    this.size = WORLD.size;
    this.n = WORLD.gridN;
    this.cell = this.size / (this.n - 1);
    this.waterLevel = WATER_Y;
    this.hubs = HUBS.map(h => ({ ...h, y: 0 }));
    this.hubById = Object.fromEntries(this.hubs.map(h => [h.id, h]));
    this.routes = [];
    this.routeById = {};
    this.bridges = [];
    this.conditions = { wetness: 0, snowFall: 0 };
    this.n1 = new Noise2D(WORLD.seed);
    this.n2 = new Noise2D(WORLD.seed + 101);
    this.n3 = new Noise2D(WORLD.seed + 202);
    this.n4 = new Noise2D(WORLD.seed + 303);
    this.heightGrid = new Float32Array(this.n * this.n);
    this.rawGrid = null;
    this.slopeGrid = new Float32Array(this.n * this.n);
    this.mSnow = new Float32Array(this.n * this.n);
    this.mMud = new Float32Array(this.n * this.n);
    this.mSwamp = new Float32Array(this.n * this.n);
    this.mForest = new Float32Array(this.n * this.n);
    this.mDesert = new Float32Array(this.n * this.n);
    this.surfaceGrid = new Uint8Array(SURF_N * SURF_N);
    this._tmpColor = new THREE.Color();
    this._tmpColor2 = new THREE.Color();
    this._build();
  }

  /* ============================ HEIGHT GENERATION ============================ */

  _masksAnalytic(x, z) {
    const zM = smoothstep(-230, -720, z);
    const dMask = smoothstep(230, 470, x) * smoothstep(-130, 70, z);
    const swD = Math.hypot(x - 80, z - 720);
    const swMask = 1 - smoothstep(100, 255, swD);
    const mdD = Math.hypot(x + 300, z - 470);
    const mdMask = 1 - smoothstep(65, 195, mdD);
    const f1 = 1 - smoothstep(170, 470, Math.hypot(x + 480, z - 160));
    const f2 = 1 - smoothstep(120, 300, Math.hypot(x + 160, z - 10));
    const f3 = 1 - smoothstep(45, 170, Math.hypot(x + 350, z - 380));
    const f4 = 1 - smoothstep(50, 190, Math.hypot(x + 250, z - 520));
    let forest = Math.max(f1, f2 * 0.95, f3 * 0.8, f4 * 0.72);
    forest *= 0.7 + 0.3 * smoothstep(-0.3, 0.3, this.n1.fbm(x * 0.0042 + 6, z * 0.0042 + 9, 3));
    const desert = clamp(dMask * 0.95, 0, 1);
    const swamp = clamp(swMask, 0, 1);
    const mud = clamp(Math.max(mdMask * 0.95, swamp * 0.26), 0, 1);
    return { zM, dMask, swMask, mdMask, forest, desert, swamp, mud };
  }

  /** Raw terrain before hub flattening and route carving. */
  _rawHeightNoFlats(x, z) {
    const n1 = this.n1, n2 = this.n2, n3 = this.n3, n4 = this.n4;
    const rz = riverXAt(z);
    const dxR = x - rz;

    // Rolling base landscape.
    let h = 7.0 + n1.fbm(x * 0.0015 + 11.3, z * 0.0015 - 7.1, 5) * 17.0 + n2.fbm(x * 0.007, z * 0.007, 3) * 2.3;

    // Northern mountain range (with a valley carved around the upper river).
    const m = this._masksAnalytic(x, z);
    const xW = smoothstep(-790, -590, x);
    const xE = 1 - 0.5 * smoothstep(780, 1020, x);
    const riverGap = z < -60 ? (1 - smoothstep(26, 128, Math.abs(dxR))) : 0;
    const mMask = m.zM * xW * xE * (1 - 0.88 * riverGap);
    if (mMask > 0.0005) {
      const ridge = n3.ridged(x * 0.0017 + 5.2, z * 0.0017 + 2.9, 4);
      const ridge2 = n1.fbm(x * 0.0042 + 3, z * 0.0042 - 8, 2);
      h += mMask * (28 + Math.pow(ridge, 1.22) * 128 + ridge2 * 11);
    }

    // Rocky desert in the east / south-east.
    if (m.dMask > 0.0005) {
      const mesaN = n4.fbm(x * 0.0021 + 9, z * 0.0021 + 4, 3) * 0.5 + 0.5;
      const mesa = smoothstep(0.53, 0.61, mesaN) * (1 - smoothstep(0.72, 0.8, mesaN) * 0.3) * 17.0;
      const dune = n2.fbm(x * 0.004 + 7.3, z * 0.004 + 1.1, 4) * 8.5 + Math.sin(x * 0.022 + z * 0.013) * 1.1;
      const desertH = 10.0 + dune + mesa;
      h = lerp(h, desertH, m.dMask * 0.9);
    }

    // Deep swamp basin.
    if (m.swMask > 0.0005) {
      const tus = n2.fbm(x * 0.045, z * 0.045, 2) * 1.0 + n1.fbm(x * 0.015 + 4, z * 0.015, 3) * 2.6;
      h = lerp(h, -2.45 + tus * 1.85, m.swMask * 0.9);
    }

    // Muddy forest basin.
    if (m.mdMask > 0.0005) {
      const mdH = 2.4 + n2.fbm(x * 0.03 + 8, z * 0.03 + 2, 3) * 1.7 + n1.fbm(x * 0.011, z * 0.011, 2) * 1.8
        + Math.sin(x * 0.09) * Math.sin(z * 0.07) * 0.25;
      h = lerp(h, mdH, m.mdMask * 0.7);
    }

    // Mirror Lake.
    const lakeD = Math.hypot(x + 180, z + 20);
    const lakeM = 1 - smoothstep(70, 124, lakeD);
    if (lakeM > 0.0005) h = lerp(h, -6.4 + n2.fbm(x * 0.04, z * 0.04, 2) * 0.7, lakeM);

    // River channel + broad shallow ford near z = 138.
    if (z > -360 && z < 1210) {
      const rw = riverHalfWidthAt(z);
      const rd = Math.abs(dxR);
      const noise = n1.noise(x * 0.06, z * 0.06) * 0.6;
      const innerNorm = 1 - smoothstep(rw * 0.55, rw * 1.08, rd);
      const hNorm = lerp(h, -6.1 + noise, innerNorm);
      const fordBand = 1 - smoothstep(24, 64, Math.abs(z - 138));
      if (fordBand > 0.0005) {
        const ramp = 1 - smoothstep(rw * 0.55, rw * 4.4, rd);
        const hFord = lerp(h, -3.0 + noise * 0.25, ramp);
        h = lerp(hNorm, hFord, fordBand);
      } else {
        h = hNorm;
      }
    }

    // Natural mountain rim around the world edge.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    const rim = smoothstep(1045, 1200, edge);
    if (rim > 0.0005) {
      const r = n3.ridged(x * 0.0042 + 2, z * 0.0042 - 3, 3);
      h += rim * rim * (65 + r * 90);
    }
    return h;
  }

  _rawHeight(x, z) {
    let h = this._rawHeightNoFlats(x, z);
    for (const hub of this.hubs) {
      const d = Math.hypot(x - hub.x, z - hub.z);
      const fr = hub.flatRadius;
      if (d < fr * 1.28) {
        const w = 1 - smoothstep(fr * 0.72, fr * 1.28, d);
        h = lerp(h, hub.y, w);
      }
    }
    return h;
  }

  _rawGridAt(x, z) {
    const gx = clamp((x + this.half) / this.cell, 0, this.n - 1.0001);
    const gz = clamp((z + this.half) / this.cell, 0, this.n - 1.0001);
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = gx - ix, fz = gz - iz, n = this.n, g = this.rawGrid;
    const i = iz * n + ix;
    return lerp(lerp(g[i], g[i + 1], fx), lerp(g[i + n], g[i + n + 1], fx), fz);
  }

  /* ============================ BUILD PIPELINE ============================ */

  _build() {
    const n = this.n, half = this.half, cell = this.cell;

    // 1. Hub flat heights.
    for (const hub of this.hubs) {
      const base = this._rawHeightNoFlats(hub.x, hub.z);
      const minH = hub.type === 'camp' ? 1.3 : 4.2;
      hub.y = Math.max(base + (hub.flatOffset || 0), minH);
    }

    // 2. Raw heights.
    this.rawGrid = new Float32Array(n * n);
    for (let iz = 0; iz < n; iz++) {
      const z = -half + iz * cell;
      for (let ix = 0; ix < n; ix++) {
        const x = -half + ix * cell;
        this.rawGrid[iz * n + ix] = this._rawHeight(x, z);
      }
    }

    // 3. Initial final heights = raw.
    this.heightGrid.set(this.rawGrid);

    // 4. Process each route: sample spline, craft elevation profile, carve terrain, stamp surfaces.
    for (const route of ROUTES) this._processRoute(route);

    // 5. Final slope + splat masks.
    this._finalizeGrid();
    this.rawGrid = null;
  }

  _processRoute(route, routeIndex) {
    const pts2 = route.points.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts2, false, 'centripetal');
    const length = curve.getLength();
    const segCount = Math.max(10, Math.ceil(length / 4.0));
    const pts = curve.getSpacedPoints(segCount);
    const rng = mulberry32(WORLD.seed + 1000 + (routeIndex || 0) * 37 + route.id.length * 13);

    const samples = pts.map((p, i) => ({
      x: p.x, z: p.z, y: 0, raw: this._rawGridAt(p.x, p.z),
      ford: false, isBridge: false, index: i,
    }));
    for (const s of samples) {
      if (route.fords) {
        for (const f of route.fords) {
          if (Math.hypot(s.x - f.x, s.z - f.z) < f.r) { s.ford = true; break; }
        }
      }
      s.isBridge = !s.ford && s.raw < WATER_Y - 0.25;
    }

    const heights = samples.map(s => s.raw);
    // Bridge decks follow a gently arched interpolation between the banks.
    let i = 0;
    while (i < samples.length) {
      if (!samples[i].isBridge) { i++; continue; }
      let a = i;
      while (i + 1 < samples.length && samples[i + 1].isBridge) i++;
      const b = i;
      const ha = heights[Math.max(0, a - 1)], hb = heights[Math.min(samples.length - 1, b + 1)];
      for (let k = a; k <= b; k++) {
        const t = (k - a + 1) / (b - a + 2);
        heights[k] = Math.max(lerp(ha, hb, t) + Math.sin(Math.PI * t) * 0.35, WATER_Y + 1.25);
      }
      i++;
    }
    const fordY = samples.map((s, idx) => (s.ford ? s.raw : null));

    // Smooth the profile.
    const tmp = new Float32Array(heights.length);
    for (let pass = 0; pass < 9; pass++) {
      for (let k = 0; k < heights.length; k++) {
        const a = heights[Math.max(0, k - 1)], b = heights[k], c = heights[Math.min(heights.length - 1, k + 1)];
        tmp[k] = a * 0.25 + b * 0.5 + c * 0.25;
      }
      for (let k = 0; k < heights.length; k++) heights[k] = tmp[k];
    }

    // Grade limiting (forward + backward, two iterations).
    const segLen = length / segCount;
    const maxStep = Math.max(0.05, route.maxGrade * segLen);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < heights.length; k++) heights[k] = clamp(heights[k], heights[k - 1] - maxStep, heights[k - 1] + maxStep);
      for (let k = heights.length - 2; k >= 0; k--) heights[k] = clamp(heights[k], heights[k + 1] - maxStep, heights[k + 1] + maxStep);
    }

    // Restore bridge minimums and ford beds, then add controlled washboard roughness.
    for (let k = 0; k < heights.length; k++) {
      const s = samples[k];
      if (s.ford) { heights[k] = fordY[k]; continue; }
      if (s.isBridge) { heights[k] = Math.max(heights[k], WATER_Y + 1.25); continue; }
      if (route.rough > 0) {
        const bump = ((k & 1) ? 1 : -1) * route.rough * (0.6 + 0.4 * rng());
        // Keep junctions and ends calm.
        const edgeFade = Math.min(1, k / 3, (heights.length - 1 - k) / 3);
        heights[k] += bump * clamp(edgeFade, 0, 1);
      }
    }

    // Finalize sample data with tangents.
    for (let k = 0; k < samples.length; k++) {
      const p0 = samples[Math.max(0, k - 1)], p1 = samples[Math.min(samples.length - 1, k + 1)];
      let tx = p1.x - p0.x, tz = p1.z - p0.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len; tz /= len;
      const s = samples[k];
      s.y = heights[k];
      s.tx = tx; s.tz = tz;
      s.lx = tz; s.lz = -tx; // left normal
    }

    const rObj = {
      ...route, curve, length, segLen, samples,
      bridgeRanges: [], code: ROAD_CODE[route.kind] || 2,
    };

    // Collect bridge spans for physics + mesh construction.
    let k = 0;
    while (k < samples.length) {
      if (!samples[k].isBridge) { k++; continue; }
      let a = k;
      while (k + 1 < samples.length && samples[k + 1].isBridge) k++;
      const b = k;
      if (b - a >= 2) {
        const span = {
          routeId: route.id, kind: route.kind, halfWidth: route.halfWidth + 0.35,
          samples: samples.slice(Math.max(0, a - 1), Math.min(samples.length, b + 2)).map(s => ({ x: s.x, z: s.z, y: s.y, lx: s.lx, lz: s.lz })),
        };
        rObj.bridgeRanges.push({ a, b });
        this.bridges.push(span);
      }
      k++;
    }

    // Carve the height grid (not under bridges or fords).
    const n = this.n, gridHalf = this.half, gridCell = this.cell;
    for (const s of samples) {
      if (s.isBridge || s.ford) continue;
      const r = route.blend;
      const ix0 = Math.max(0, Math.floor((s.x - r + gridHalf) / gridCell));
      const ix1 = Math.min(n - 1, Math.ceil((s.x + r + gridHalf) / gridCell));
      const iz0 = Math.max(0, Math.floor((s.z - r + gridHalf) / gridCell));
      const iz1 = Math.min(n - 1, Math.ceil((s.z + r + gridHalf) / gridCell));
      for (let iz = iz0; iz <= iz1; iz++) {
        const nz = -gridHalf + iz * gridCell, dz = nz - s.z;
        for (let ix = ix0; ix <= ix1; ix++) {
          const nx = -gridHalf + ix * gridCell, dx = nx - s.x;
          const d = Math.hypot(dx, dz);
          if (d >= r) continue;
          const w = 1 - smoothstep(route.halfWidth + 0.7, r, d);
          const idx = iz * n + ix;
          this.heightGrid[idx] = lerp(this.heightGrid[idx], s.y, w);
        }
      }
    }

    // Stamp the high-resolution surface map (used for physics surface type).
    const sw = route.halfWidth + 0.45;
    for (const s of samples) {
      if (s.isBridge) continue;
      const r = sw;
      const ix0 = Math.max(0, Math.floor((s.x - r + gridHalf) / SURF_CELL));
      const ix1 = Math.min(SURF_N - 1, Math.ceil((s.x + r + gridHalf) / SURF_CELL));
      const iz0 = Math.max(0, Math.floor((s.z - r + gridHalf) / SURF_CELL));
      const iz1 = Math.min(SURF_N - 1, Math.ceil((s.z + r + gridHalf) / SURF_CELL));
      for (let iz = iz0; iz <= iz1; iz++) {
        const nz = -gridHalf + iz * SURF_CELL, dz = nz - s.z;
        for (let ix = ix0; ix <= ix1; ix++) {
          const nx = -gridHalf + ix * SURF_CELL, dx = nx - s.x;
          if (dx * dx + dz * dz <= r * r) this.surfaceGrid[iz * SURF_N + ix] = rObj.code;
        }
      }
    }

    this.routes.push(rObj);
    this.routeById[route.id] = rObj;
  }

  _finalizeGrid() {
    const n = this.n, half = this.half, cell = this.cell, H = this.heightGrid;
    for (let iz = 0; iz < n; iz++) {
      const z = -half + iz * cell;
      for (let ix = 0; ix < n; ix++) {
        const x = -half + ix * cell;
        const idx = iz * n + ix;
        const hl = H[iz * n + Math.max(0, ix - 1)], hr = H[iz * n + Math.min(n - 1, ix + 1)];
        const hd = H[Math.max(0, iz - 1) * n + ix], hu = H[Math.min(n - 1, iz + 1) * n + ix];
        const dx = (hr - hl) / (2 * cell), dz = (hu - hd) / (2 * cell);
        const ny = 1 / Math.sqrt(1 + dx * dx + dz * dz);
        this.slopeGrid[idx] = 1 - ny;

        const h = H[idx];
        const m = this._masksAnalytic(x, z);
        this.mDesert[idx] = m.desert;
        this.mSwamp[idx] = m.swamp;
        this.mMud[idx] = m.mud;
        this.mForest[idx] = m.forest;

        let snow = smoothstep(62, 96, h + this.n2.noise(x * 0.006 + 4, z * 0.006) * 8) * smoothstep(-120, -420, z);
        snow = Math.max(snow, smoothstep(118, 148, h) * 0.85);
        snow *= 1 - smoothstep(0.48, 0.72, 1 - ny) * 0.45;
        this.mSnow[idx] = clamp(snow, 0, 1);
      }
    }
  }

  /* ============================ GRID SAMPLING ============================ */

  _bilinear(grid, x, z) {
    const gx = clamp((x + this.half) / this.cell, 0, this.n - 1.0001);
    const gz = clamp((z + this.half) / this.cell, 0, this.n - 1.0001);
    const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, n = this.n, i = iz * n + ix;
    return (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fz) + (grid[i + n] * (1 - fx) + grid[i + n + 1] * fx) * fz;
  }

  heightAt(x, z) {
    if (x < -this.half || x > this.half || z < -this.half || z > this.half) {
      return this._rawHeightNoFlats(x, z);
    }
    return this._bilinear(this.heightGrid, x, z);
  }

  /** Terrain normal ignoring bridges. */
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 0.75;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    out.set(hl - hr, 2 * e, hd - hu).normalize();
    return out;
  }

  _surfaceCodeAt(x, z) {
    const ix = clamp(Math.round((x + this.half) / SURF_CELL), 0, SURF_N - 1);
    const iz = clamp(Math.round((z + this.half) / SURF_CELL), 0, SURF_N - 1);
    return this.surfaceGrid[iz * SURF_N + ix];
  }

  /** Returns bridge deck height or null. */
  bridgeAt(x, z) {
    for (const span of this.bridges) {
      const ss = span.samples, hw = span.halfWidth;
      for (let i = 0; i < ss.length - 1; i++) {
        const a = ss[i], b = ss[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const rx = x - a.x, rz = z - a.z;
        // Quick reject.
        if (Math.abs(rx) > Math.abs(dx) + hw + 1 || Math.abs(rz) > Math.abs(dz) + hw + 1) continue;
        const t = clamp((rx * dx + rz * dz) / l2, 0, 1);
        const cx = a.x + dx * t, cz = a.z + dz * t;
        const dist = Math.hypot(x - cx, z - cz);
        if (dist <= hw) {
          return { y: lerp(a.y, b.y, t), span };
        }
      }
    }
    return null;
  }

  /** Full physical surface query. Pass a reusable object as out. */
  sampleTerrain(x, z, out = {}) {
    const h0 = this.heightAt(x, z);
    const e = 0.75;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    let nx = -hx, ny = 2 * e, nz = -hz;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    out.x = x; out.z = z;
    out.height = h0;
    out.nx = nx; out.ny = ny; out.nz = nz;
    out.slope = 1 - ny;
    out.waterDepth = 0;
    out.isBridge = false;
    out.roadCode = 0;
    out.corrugation = 0;

    const cond = this.conditions;
    const wet = cond.wetness, snowfall = cond.snowFall;
    out.wetness = wet;
    out.snowAmount = snowfall;

    // Bridge override.
    const br = this.bridgeAt(x, z);
    if (br) {
      const info = TERRAIN_INFO.bridge;
      out.height = Math.max(h0, br.y);
      out.nx = 0; out.ny = 1; out.nz = 0; out.slope = 0;
      out.type = 'bridge'; out.family = 'asphalt'; out.label = info.label;
      out.baseGrip = Math.max(0.7, info.grip - 0.06 * wet);
      out.grip = out.baseGrip * (1 - 0.2 * wet);
      out.rolling = info.rolling;
      out.sink = 0;
      out.waterDepth = 0;
      out.isBridge = true;
      out.snowAmount = snowfall * 0.75;
      out.mud = 0; out.desert = 0; out.swamp = 0; out.snow = 0;
      out.grip *= 1 - 0.34 * out.snowAmount;
      return out;
    }

    const snow = this._bilinear(this.mSnow, x, z);
    const mud = this._bilinear(this.mMud, x, z);
    const swamp = this._bilinear(this.mSwamp, x, z);
    const desert = this._bilinear(this.mDesert, x, z);
    const forest = this._bilinear(this.mForest, x, z);
    const slope = out.slope;
    const waterDepth = Math.max(0, WATER_Y - h0);
    const code = this._surfaceCodeAt(x, z);
    out.roadCode = code;
    out.mud = mud; out.desert = desert; out.swamp = swamp; out.snow = snow; out.forest = forest;

    let type;
    if (waterDepth > 0.07) {
      type = swamp > 0.42 ? 'swamp' : 'waterbed';
    } else if (code > 0) {
      type = CODE_INFO[code];
      if (type === 'rock_trail') type = 'rock_trail';
    } else if (slope > 0.3 && snow < 0.55) {
      type = 'rock';
    } else if (snow > 0.5) {
      type = 'snow';
    } else if (swamp > 0.45) {
      type = 'swamp';
    } else if (mud > 0.54) {
      type = 'mud';
    } else if (mud > 0.3) {
      type = 'mud_shallow';
    } else if (desert > 0.4) {
      type = slope > 0.2 ? 'rock' : 'sand';
    } else if (forest > 0.42) {
      type = 'forest';
    } else {
      type = 'grass';
    }

    const info = TERRAIN_INFO[type] || TERRAIN_INFO.grass;
    out.type = type;
    out.family = INFO_FAMILY[type] || 'dirt';
    out.label = info.label;
    out.baseGrip = info.grip;
    let grip = info.grip;
    let rolling = info.rolling;
    let sink = info.sink;

    // Dynamic weather response — real physics modifiers, not just cosmetics.
    const wetFactor = type === 'rock' || type === 'rock_trail' ? 0.42
      : (type === 'mud' || type === 'mud_shallow' || type === 'swamp') ? 0.1
        : type === 'asphalt' || type === 'gravel' || type === 'bridge' ? 0.22
          : type === 'sand' ? 0.12
            : type === 'snow' ? 0.06 : 0.3;
    grip *= 1 - wetFactor * wet;
    rolling *= 1 + (type === 'mud' || type === 'mud_shallow' || type === 'swamp' ? 0.14 : 0.06) * wet;
    sink *= 1 + 0.25 * wet;

    // Snowstorm blankets every biome: extra slip + slightly higher drag.
    let snowAmount = snowfall;
    if (type === 'snow') {
      snowAmount = 1;
    } else {
      snowAmount = snowfall * (type === 'asphalt' || type === 'bridge' ? 0.8 : 0.95);
      grip *= 1 - 0.36 * snowAmount;
      rolling *= 1 + 0.12 * snowAmount;
    }
    if (waterDepth > 0.07) {
      out.waterDepth = waterDepth;
    }
    out.grip = grip;
    out.rolling = rolling;
    out.sink = sink;
    out.snowAmount = snowAmount;
    return out;
  }

  /* ============================ COLORING / CHUNKS ============================ */

  colorAt(x, z, out = this._tmpColor) {
    const h = this.heightAt(x, z);
    const e = 1.1;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    const slope = 1 - 1 / Math.sqrt(1 + dx * dx + dz * dz);
    const snow = this._bilinear(this.mSnow, x, z);
    const mud = this._bilinear(this.mMud, x, z);
    const swamp = this._bilinear(this.mSwamp, x, z);
    const desert = this._bilinear(this.mDesert, x, z);
    const forest = this._bilinear(this.mForest, x, z);
    const nA = this.n2.fbm(x * 0.021 + 2.3, z * 0.021 - 4.1, 2);
    const nB = this.n3.noise(x * 0.075, z * 0.075);
    const nC = this.n4.noise(x * 0.19 + 5, z * 0.19 - 2);
    const tmp = this._tmpColor2;

    // Grass / meadow base.
    out.copy(PAL.grass).lerp(PAL.grassDry, clamp(nA * 1.1 + 0.35, 0, 1) * 0.38);
    out.lerp(PAL.grassLush, clamp(-nA * 1.0 + 0.15, 0, 0.55) * 0.55);

    // Forest floor.
    if (forest > 0.02) {
      tmp.copy(PAL.forest).lerp(PAL.forestNeedle, clamp(nB * 0.8 + 0.45, 0, 1) * 0.55);
      out.lerp(tmp, smoothstep(0.22, 0.72, forest) * 0.84);
    }

    // Desert sand + banded red mesas.
    if (desert > 0.02) {
      tmp.copy(PAL.sand).lerp(PAL.sandLight, clamp(nB * 0.9 + 0.4, 0, 1));
      const strata = clamp(0.5 + Math.sin(h * 0.85 + nA * 4.0) * 0.5, 0, 1);
      tmp.lerp(PAL.mesaRed, smoothstep(0.16, 0.42, slope + 0.03) * 0.9);
      tmp.lerp(PAL.mesaDark, strata * smoothstep(0.26, 0.5, slope) * 0.5);
      out.lerp(tmp, smoothstep(0.12, 0.62, desert));
    }

    // Swamp and mud.
    if (swamp > 0.02) {
      tmp.copy(PAL.swamp).lerp(PAL.swampMoss, clamp(nB * 0.8 + 0.4, 0, 1));
      out.lerp(tmp, smoothstep(0.22, 0.72, swamp));
    }
    if (mud > 0.05) {
      tmp.copy(PAL.mud).lerp(PAL.mudWet, smoothstep(0.45, 0.85, mud) * 0.75 + clamp(nC, -0.2, 0.2));
      out.lerp(tmp, smoothstep(0.22, 0.68, mud));
    }

    // High mountain rock exposures + cliffs.
    const rockFromSlope = smoothstep(0.24, 0.46, slope + nC * 0.02 + Math.max(0, h - 60) * 0.0009);
    if (rockFromSlope > 0.01) {
      tmp.copy(PAL.rock).lerp(PAL.scree, clamp(nB * 0.9 + 0.4, 0, 1) * 0.55);
      tmp.lerp(PAL.rockDark, clamp(0.5 + Math.sin(h * 0.45 + nA * 6) * 0.5, 0, 1) * 0.35);
      out.lerp(tmp, rockFromSlope);
    }

    // Snow cap.
    if (snow > 0.02) {
      const sw = smoothstep(0.3, 0.68, snow);
      tmp.copy(PAL.snow).lerp(PAL.snowShadow, clamp(slope * 2.4, 0, 1) * 0.55 + clamp(nB * 0.4 + 0.15, 0, 0.3));
      // Snow-dusted rock pokes through on steep faces.
      tmp.lerp(PAL.snowRock, smoothstep(0.4, 0.62, slope) * 0.65);
      out.lerp(tmp, sw);
    }

    // Shoreline & river bed tint.
    const shore = 1 - smoothstep(0.25, 1.25, Math.abs(h - WATER_Y));
    if (shore > 0.01) out.lerp(PAL.shore, shore * 0.55);
    if (h < WATER_Y) {
      const deep = smoothstep(0, 1.6, WATER_Y - h);
      out.lerp(PAL.riverbed, 0.55 + deep * 0.35);
    }

    // Fine brightness grain to break up flatness.
    const v = 0.99 + (nC * 0.5 + 0.5) * 0.17 + (nB * 0.5 + 0.5) * 0.08;
    out.r = clamp(out.r * v, 0, 1);
    out.g = clamp(out.g * v, 0, 1);
    out.b = clamp(out.b * v, 0, 1);
    return out;
  }

  /** Build geometry for a terrain chunk centred on (cx, cz). */
  createChunkGeometry(cx, cz, size = 96, segs = 24) {
    initPalette();
    const row = segs + 1;
    const count = row * row;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const indices = new Uint32Array(segs * segs * 6);
    const col = this._tmpColor;
    const step = size / segs;
    const x0 = cx - size / 2, z0 = cz - size / 2;
    const e = 1.2;

    for (let iz = 0; iz < row; iz++) {
      const z = z0 + iz * step;
      for (let ix = 0; ix < row; ix++) {
        const x = x0 + ix * step;
        const h = this.heightAt(x, z);
        const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
        const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
        const nl = Math.hypot(dx, 1, dz);
        const i = (iz * row + ix) * 3;
        positions[i] = x; positions[i + 1] = h; positions[i + 2] = z;
        normals[i] = -dx / nl; normals[i + 1] = 1 / nl; normals[i + 2] = -dz / nl;
        this.colorAt(x, z, col);
        colors[i] = col.r; colors[i + 1] = col.g; colors[i + 2] = col.b;
      }
    }
    let ii = 0;
    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * row + ix, b = a + 1, c = a + row, d = c + 1;
        indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  /** Used by vegetation/scatter systems: cheap deterministic sample of terrain nature. */
  scatterInfo(x, z) {
    const h = this.heightAt(x, z);
    const snow = this._bilinear(this.mSnow, x, z);
    const mud = this._bilinear(this.mMud, x, z);
    const swamp = this._bilinear(this.mSwamp, x, z);
    const desert = this._bilinear(this.mDesert, x, z);
    const forest = this._bilinear(this.mForest, x, z);
    const slope = this._bilinear(this.slopeGrid, x, z);
    return { h, snow, mud, swamp, desert, forest, slope, waterDepth: Math.max(0, WATER_Y - h) };
  }

  /** Distance from a point to the nearest route sample (approximate, used for prop clearance). */
  nearestRouteInfo(x, z, maxDist = 30) {
    let best = { dist: maxDist, route: null, sample: null };
    for (const r of this.routes) {
      if (r._minX === undefined) {
        let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
        for (const s of r.samples) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z); }
        Object.assign(r, { _minX: minX, _maxX: maxX, _minZ: minZ, _maxZ: maxZ });
      }
      const pad = maxDist + r.blend;
      if (x < r._minX - pad || x > r._maxX + pad || z < r._minZ - pad || z > r._maxZ + pad) continue;
      // Stride samples for speed, then refine around best.
      for (let i = 0; i < r.samples.length; i += 2) {
        const s = r.samples[i];
        const d = Math.hypot(x - s.x, z - s.z);
        if (d < best.dist) best = { dist: d, route: r, sample: s };
      }
    }
    return best;
  }

  /** True if position is inside a hub flattened area. */
  inHub(x, z, pad = 0) {
    for (const h of this.hubs) {
      if (Math.hypot(x - h.x, z - h.z) < h.flatRadius * 0.9 + pad) return h;
    }
    return null;
  }

  regionNameAt(x, z) {
    const info = this.scatterInfo(x, z);
    let region;
    if (info.swamp > 0.42) region = 'Blackwater Swamp';
    else if (info.mud > 0.48) region = 'Muddy Hollow';
    else if (info.snow > 0.45) region = 'Frostpeak Range';
    else if (info.desert > 0.45) region = 'Red Mesa Desert';
    else if (x > 430 && z < -260) region = 'Granite Pass';
    else if (z < -320 && (Math.abs(x + 350) > 380)) region = 'Northern Ranges';
    else if (info.forest > 0.45) region = 'Whisperwood Forest';
    else if (Math.hypot(x + 750, z + 462) < 200) region = 'Rustworks Flats';
    else if (Math.hypot(x + 750, z - 515) < 205) region = 'Pinewood Valley';
    else region = 'Pinewood Hinterlands';
    for (const h of this.hubs) {
      if (Math.hypot(x - h.x, z - h.z) < h.flatRadius * 0.82) return h.region;
    }
    return region;
  }
}
