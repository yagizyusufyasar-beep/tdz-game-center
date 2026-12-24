// Streaming overworld: terrain chunks, blended biome materials, instanced resources,
// landmarks, journal pages, hidden pockets, cave entrances and the Ashcrown Gate.
import * as THREE from 'three';
import { clamp, lerp, rand, RNG, hashString, TAU } from '../core/Utils.js';
import { getQuality } from '../core/Quality.js';
import { HALF, SIZE, WATER_LEVEL, VOLC, SNOW, LAKES, BIOMES, heightAt, rawHeight, biomeAt, landBiomeAt, findLandNear, nearestWater } from './Terrain.js';
import { SkySystem } from './Sky.js';

const CHUNK = 128;
const TEX_KEYS = ['leafy_grass', 'forrest_ground_01', 'coast_sand_01', 'brown_mud_02', 'rock_face', 'snow_02', 'bark_brown_02', 'rock_boulder_dry'];

const POCKET_HINTS = [
  [-900, 900], [900, 900], [-1100, 0], [1100, -100], [0, -1100], [-700, -900], [700, -880], [1180, 600], [-1220, 640],
  [320, 1120], [-520, 1120], [1010, 520], [-1000, -600], [420, -720], [-200, 860], [150, -50], [-660, -540],
];
const JOURNAL_HINTS = [
  [-60, 1020], [140, 780], [-340, 560], [-520, 160], [230, 660], [64, 420], [720, 120], [880, 360], [380, -120],
  [-380, -700], [-560, -500], [520, -430], [-180, 200], [-680, 300], [900, -780],
];
const CAVE_HINTS = [
  { x: -680, z: 700, name: 'Tideglass Cavern', theme: 'tide', color: 0x4fc3e8, relic: 'relic_tide' },
  { x: 430, z: -250, name: 'Emberdeep Mine', theme: 'ember', color: 0xff7a3a, relic: 'relic_ember' },
  { x: -585, z: -535, name: 'Frostvault', theme: 'frost', color: 0xa9dcf2, relic: 'relic_frost' },
  { x: -220, z: 190, name: 'Rootbound Warren', theme: 'verdant', color: 0x8ed17b, relic: 'relic_verdant' },
  { x: 330, z: -80, name: 'Umbral Rift', theme: 'void', color: 0xb08be6, relic: 'relic_void' },
];

export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.root = new THREE.Group();
    this.root.name = 'overworld';
    this.scene.add(this.root);
    this.sky = new SkySystem(game);
    this.chunks = new Map();
    this.chunkGroup = new THREE.Group();
    this.root.add(this.chunkGroup);
    this.landmarkGroup = new THREE.Group();
    this.root.add(this.landmarkGroup);
    this.textures = {};
    this.chunkMats = new Map();
    this.time = 0;
    this.harvested = {}; // node id -> absolute respawn time
    this.discovered = new Set();
    this.looted = new Set();
    this.landmarks = [];
    this.landmarkPositions = [];
    this.caveEntrances = [];
    this.bossGate = null;
    this.currentBiome = 'plains';
    this.inCave = false;
    this.spawnPoint = { x: -80, y: 2, z: 1150 };
    this.lastChunk = '';
    this._chunkTimer = 0;
    this._nearNodes = [];
    this._matCache = new Map();
    this._dummy = new THREE.Object3D();
    this.quality = 'medium';
    this.mapCanvas = null;
    this.attractPos = new THREE.Vector3(120, 95, 420);
  }

  async init() {
    const q = getQuality(this.game.settings.quality || 'medium');
    this.quality = this.game.settings.quality || 'medium';
    this.viewRadius = q.viewRadius;
    this.nearSegs = q.nearSegs; this.farSegs = q.farSegs;

    // Spawn point on the south beach.
    const sp = findLandNear(-80, 1150, { minH: 1.8, maxH: 30, maxSlope: 0.6, radius: 120 });
    this.spawnPoint = { x: sp.x, y: Math.max(sp.y, rawHeight(sp.x, sp.z)), z: sp.z };

    // Load the 8 Poly Haven ground textures.
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy());
    await Promise.all(TEX_KEYS.map(async (k) => {
      try {
        const tex = await loader.loadAsync(`./assets/textures/${k}.jpg`);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        this.textures[k] = tex;
      } catch (e) {
        console.warn('Texture failed', k, e);
        this.textures[k] = this._fallbackTexture();
      }
    }));

    this._buildSharedMaterials();
    this._buildWater();
    this._buildLandmarks();
    this._buildMapCanvas(128);
    // Initial chunk streaming around the spawn.
    this.updateChunks(this.spawnPoint.x, this.spawnPoint.z, true);
    this.sky.applyQuality(this.quality);
    this.sky.setWeather('clear', true);
  }

  _fallbackTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#7f8a70'; ctx.fillRect(0, 0, 16, 16);
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; return tex;
  }

  _mat(color, opts = {}) {
    const key = `${color}_${opts.emissive || 0}_${opts.ei || 0}_${opts.rough ?? 0.85}_${opts.metal ?? 0}_${opts.side || 0}_${opts.transparent ? opts.opacity : 1}`;
    if (this._matCache.has(key)) return this._matCache.get(key);
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color), roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.0,
      emissive: new THREE.Color(opts.emissive || 0x000000), emissiveIntensity: opts.ei ?? 1,
      side: opts.side ?? THREE.FrontSide, transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
      flatShading: opts.flat ?? false,
    });
    this._matCache.set(key, m); return m;
  }

  _mesh(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = cast; m.receiveShadow = true; return m;
  }

  _buildSharedMaterials() {
    const t = this.textures;
    this.trunkMat = new THREE.MeshStandardMaterial({ map: t.bark_brown_02, color: 0xc7a47e, roughness: 0.95 });
    this.canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 });
    this.bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    this.plantMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide });
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1, emissive: 0x59d8ff, emissiveIntensity: 0.75 });
    this.geo = {
      trunk: new THREE.CylinderGeometry(0.36, 0.58, 1, 7).translate(0, 0.5, 0),
      canopy: new THREE.ConeGeometry(1, 1.9, 8),
      rock: new THREE.DodecahedronGeometry(1, 0),
      bush: new THREE.IcosahedronGeometry(1, 1),
      plant: new THREE.ConeGeometry(0.55, 1.5, 5).translate(0, 0.75, 0),
      crystal: new THREE.OctahedronGeometry(0.7, 0).translate(0, 0.7, 0),
    };
  }

  _buildWater() {
    const geo = new THREE.PlaneGeometry(3600, 3600, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x237a9c, transparent: true, opacity: 0.74, roughness: 0.16, metalness: 0.15, depthWrite: false });
    this.water = new THREE.Mesh(geo, this.waterMat);
    this.water.position.y = WATER_LEVEL;
    this.water.renderOrder = 2;
    this.root.add(this.water);
    // A darker deep-water plane for a richer sea.
    const deepGeo = new THREE.PlaneGeometry(3600, 3600, 1, 1); deepGeo.rotateX(-Math.PI / 2);
    this.deepWater = new THREE.Mesh(deepGeo, new THREE.MeshBasicMaterial({ color: 0x0b3448, transparent: true, opacity: 0.35, depthWrite: false }));
    this.deepWater.position.y = WATER_LEVEL - 1.4;
    this.root.add(this.deepWater);
  }

  // ---------------------------------------------------------------------------
  // Terrain chunks and material blending
  // ---------------------------------------------------------------------------
  _chunkMaterial(keys) {
    const ck = keys.join('|');
    if (this.chunkMats.has(ck)) return this.chunkMats.get(ck);
    const texs = keys.map((k) => this.textures[k] || this.textures.leafy_grass);
    const mat = new THREE.MeshStandardMaterial({ map: texs[0], vertexColors: true, roughness: 0.94, metalness: 0 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tA = { value: texs[0] };
      shader.uniforms.tB = { value: texs[1] };
      shader.uniforms.tC = { value: texs[2] };
      shader.uniforms.tD = { value: texs[3] };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 splat;\nvarying vec4 vSplat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tC; uniform sampler2D tD;\nvarying vec4 vSplat;')
        .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(tA, vMapUv) * vSplat.x + texture2D(tB, vMapUv) * vSplat.y + texture2D(tC, vMapUv) * vSplat.z + texture2D(tD, vMapUv) * vSplat.w;\n\tdiffuseColor *= sampledDiffuseColor;`);
    };
    mat.customProgramCacheKey = () => 'primal-chunk-blend';
    this.chunkMats.set(ck, mat);
    return mat;
  }

  _buildChunkGeometry(cx, cz, segs) {
    const n = segs + 1;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const pos = new Float32Array(n * n * 3);
    const uv = new Float32Array(n * n * 2);
    const col = new Float32Array(n * n * 3);
    const splat = new Float32Array(n * n * 4);
    const hgt = new Float32Array(n * n);
    const bio = new Array(n * n);
    const counts = new Map();
    const tmpC = new THREE.Color();
    const bcol = {};
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const x = x0 + (i / segs) * CHUNK, z = z0 + (j / segs) * CHUNK;
        const h = rawHeight(x, z); hgt[k] = h;
        const b = biomeAt(x, z, h); bio[k] = b;
        counts.set(b, (counts.get(b) || 0) + 1);
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 13.5; uv[k * 2 + 1] = z / 13.5;
      }
    }
    // Dominant biome determines the 4-texture palette for the whole chunk.
    let domB = 'plains', domN = -1;
    for (const [b, c] of counts) { if (b !== 'ocean' && c > domN) { domN = c; domB = b; } }
    if (domN < 0) domB = 'ocean';
    const keys = [...BIOMES[domB].textures];
    const keyIndex = Object.fromEntries(keys.map((k, i) => [k, i]));
    for (let k = 0; k < n * n; k++) {
      const b = bio[k];
      const meta = BIOMES[b] || BIOMES.plains;
      // vertex colour: biome map colour + height / noise variation
      const h = hgt[k];
      const mc = meta.mapColor;
      const shade = clamp(0.80 + h * 0.0016 + (Math.sin(pos[k * 3] * 0.07) + Math.cos(pos[k * 3 + 2] * 0.09)) * 0.035, 0.72, 1.06);
      if (b === 'ocean') tmpC.setRGB((72 / 255) * 0.65, (96 / 255) * 0.65, (86 / 255) * 0.65);
      else tmpC.setRGB(mc[0] / 255, mc[1] / 255, mc[2] / 255);
      tmpC.multiplyScalar(b === 'ocean' ? 1 : shade);
      col[k * 3] = tmpC.r; col[k * 3 + 1] = tmpC.g; col[k * 3 + 2] = tmpC.b;
      // splat weights from biome texture list
      const w = [0.6, 0.27, 0.13];
      const sw = [0, 0, 0, 0];
      const ts = meta.textures;
      for (let t = 0; t < 3; t++) {
        const idx = keyIndex[ts[t]] ?? 0;
        sw[idx] += w[t];
      }
      splat[k * 4] = sw[0]; splat[k * 4 + 1] = sw[1]; splat[k * 4 + 2] = sw[2]; splat[k * 4 + 3] = sw[3];
    }
    const idx = [];
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return { geo, keys, domB };
  }

  _buildTerrainChunk(cx, cz) {
    const p = this._focus || this.spawnPoint;
    const cxm = (cx + 0.5) * CHUNK, czm = (cz + 0.5) * CHUNK;
    const dist = Math.hypot(cxm - p.x, czm - p.z);
    const segs = dist <= CHUNK * 2.2 ? this.nearSegs : this.farSegs;
    const { geo, keys, domB } = this._buildChunkGeometry(cx, cz, segs);
    const mesh = new THREE.Mesh(geo, this._chunkMaterial(keys));
    mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    const group = new THREE.Group();
    group.add(mesh);
    this.chunkGroup.add(group);
    const chunk = { cx, cz, key: `${cx},${cz}`, segs, domB, group, mesh, nodes: [], meshes: [mesh] };
    this._createChunkResources(chunk);
    this.chunks.set(chunk.key, chunk);
    return chunk;
  }

  _removeChunk(key) {
    const ch = this.chunks.get(key); if (!ch) return;
    this.chunkGroup.remove(ch.group);
    ch.mesh.geometry.dispose();
    for (const m of ch.meshes) { if (m.isInstancedMesh) m.dispose(); }
    this.chunks.delete(key);
  }

  updateChunks(px, pz, force = false) {
    this._focus = { x: px, z: pz };
    const ccx = Math.floor(px / CHUNK), ccz = Math.floor(pz / CHUNK);
    const key = `${ccx},${ccz}|${this.viewRadius}`;
    if (!force && key === this.lastChunk) return;
    this.lastChunk = key;
    const R = this.viewRadius;
    const wanted = new Set();
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > (R + 0.45) * (R + 0.45)) continue;
      const cx = ccx + dx, cz = ccz + dz;
      if (Math.abs(cx * CHUNK + CHUNK / 2) > HALF + CHUNK || Math.abs(cz * CHUNK + CHUNK / 2) > HALF + CHUNK) continue;
      const k = `${cx},${cz}`; wanted.add(k);
      if (!this.chunks.has(k)) this._buildTerrainChunk(cx, cz);
    }
    for (const k of [...this.chunks.keys()]) if (!wanted.has(k)) this._removeChunk(k);
  }

  refreshAllChunks() {
    for (const k of [...this.chunks.keys()]) this._removeChunk(k);
    this.lastChunk = '';
    const p = this._focus || this.spawnPoint;
    this.updateChunks(p.x, p.z, true);
  }

  applyQuality(q) {
    const preset = getQuality(q);
    this.quality = q; this.viewRadius = preset.viewRadius; this.nearSegs = preset.nearSegs; this.farSegs = preset.farSegs;
    this.sky.applyQuality(q);
    this.refreshAllChunks();
  }

  // ---------------------------------------------------------------------------
  // Instanced resources
  // ---------------------------------------------------------------------------
  _nearLandmark(x, z, r = 8) {
    for (const lp of this.landmarkPositions) { const dx = lp.x - x, dz = lp.z - z; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }

  _resourceFor(kind, x, z, h, b, rng) {
    const node = { id: '', kind, name: '', yields: [], tool: null, color: '#ffffff', scale: 1, height: 1, radius: 1, xp: 4, rot: rng.range(0, TAU), parts: [] };
    if (kind === 'tree') {
      const names = { redwood: 'Redwood', jungle: 'Jungle Tree', swamp: 'Swamp Cypress', bamboo: 'Bamboo Cluster', mangrove: 'Mangrove', snow: 'Snow Pine', highlands: 'Mountain Pine', beach: 'Palm', plains: 'Oak', badlands: 'Deadwood' };
      const cols = { redwood: '#2c6a3d', jungle: '#358548', swamp: '#5c7047', bamboo: '#9cbd55', mangrove: '#608c46', snow: '#67867b', highlands: '#53755b', beach: '#7ba24b', plains: '#79a349', badlands: '#8a7656' };
      node.name = names[b] || 'Tree'; node.tool = 'hatchet';
      const bonus = b === 'redwood' ? 2 : 0;
      node.yields = [['wood', 3 + bonus, 5 + bonus], ['thatch', 1, b === 'bamboo' ? 4 : 2]];
      node.color = cols[b] || '#79a349';
      node.scale = rng.range(0.85, 1.25); node.height = (b === 'redwood' ? rng.range(9, 14) : b === 'snow' || b === 'highlands' ? rng.range(6, 9) : rng.range(4.8, 8.2));
      node.radius = rng.range(1.9, 2.9) * (b === 'bamboo' ? 1.25 : 1); node.xp = 6;
    } else if (kind === 'rock') {
      const cols = { volcano: '#4c4040', snow: '#a8b2ba', highlands: '#8c9194', badlands: '#b07b58' };
      node.name = 'Rock Outcrop'; node.tool = 'pickaxe'; node.color = cols[b] || '#8e928d'; node.scale = rng.range(0.8, 1.55); node.xp = 7;
      node.yields = [['stone', 3, 5]];
      const nearWater = h < 7 && (b === 'beach' || b === 'mangrove' || b === 'swamp');
      if (b === 'volcano') {
        if (rng.chance(0.42)) { node.yields.push(['obsidian', 1, 2]); node.name = 'Obsidian Outcrop'; }
        if (rng.chance(0.38)) { node.yields.push(['sulfur', 1, 2]); }
        if (rng.chance(0.34)) { node.yields.push(['metal_ore', 1, 2]); }
        if (rng.chance(0.12)) { node.yields.push(['coal', 1, 2]); }
      } else if (b === 'badlands') {
        if (rng.chance(0.5)) node.yields.push(['metal_ore', 1, 2]);
        if (rng.chance(0.35)) node.yields.push(['coal', 1, 2]);
        if (rng.chance(0.4)) node.yields.push(['flint', 1, 2]);
      } else if (b === 'snow' || b === 'highlands') {
        if (rng.chance(0.48)) node.yields.push(['metal_ore', 1, 2]);
        if (rng.chance(0.35)) node.yields.push(['coal', 1, 2]);
        if (rng.chance(0.4)) node.yields.push(['flint', 1, 2]);
        if (rng.chance(0.08)) { node.yields.push(['crystal', 1, 1]); node.name = 'Crystal Vein'; }
      } else if (b === 'redwood' || b === 'jungle') {
        if (rng.chance(0.35)) node.yields.push(['coal', 1, 2]);
        if (rng.chance(0.35)) node.yields.push(['flint', 1, 2]);
        if (rng.chance(0.08)) node.yields.push(['crystal', 1, 1]);
      } else {
        if (rng.chance(0.55)) node.yields.push(['flint', 1, 2]);
        if (nearWater) { node.yields.push(['clay', 1, 3]); node.yields.push(['sand', 1, 3]); node.name = 'Clay Bank'; }
      }
      if (b === 'beach' && rng.chance(0.25)) node.yields.push(['salt', 1, 2]);
    } else if (kind === 'bush') {
      node.name = 'Berry Bush'; node.color = ['#4f8f4c', '#5c9a50', '#6a9a4a', '#4b8046'][rng.int(0, 3)];
      node.scale = rng.range(0.85, 1.35); node.xp = 4;
      node.yields = [['fiber', 2, 4]];
      if (['beach', 'plains', 'jungle', 'bamboo', 'redwood', 'mangrove', 'highlands'].includes(b)) {
        const r = rng.next();
        if (r < 0.5) { node.yields.push(['sunberry', 1, 2]); node.color = '#7f9a4a'; }
        else if (r < 0.88) { node.yields.push(['azureberry', 1, 2]); node.color = '#4f8f6a'; }
        if (rng.chance(0.22)) node.yields.push(['narcoberry', 1, 1]);
        if (rng.chance(0.22)) node.yields.push(['stimberry', 1, 1]);
      }
      if ((b === 'swamp' || b === 'redwood' || b === 'snow') && rng.chance(0.28)) { node.yields.push(['rare_mushroom', 1, 1]); node.name = 'Glowcap Cluster'; node.color = '#82c9a8'; }
    } else if (kind === 'plant') {
      node.name = ['Tall Grass', 'Reeds', 'Fern', 'Sedge'][rng.int(0, 3)]; node.color = b === 'beach' ? '#b9c26d' : b === 'swamp' || b === 'mangrove' ? '#7f9a5a' : '#86b158';
      node.scale = rng.range(0.8, 1.35); node.xp = 3;
      node.yields = [['fiber', 3, 5], ['thatch', 1, b === 'beach' || b === 'mangrove' ? 3 : 2]];
    } else if (kind === 'crystal') {
      node.name = 'Primal Crystal'; node.color = '#8fe8ff'; node.scale = rng.range(0.7, 1.25); node.tool = 'pickaxe'; node.xp = 16;
      node.yields = [['crystal', 1, 2], ['ancient_dust', 0, 1]];
    }
    return node;
  }

  _generateChunkNodes(cx, cz) {
    const rng = new RNG(hashString(`chunk_${cx}_${cz}`));
    const nodes = [];
    const add = (kind, x, z, forced = false) => {
      if (!forced && (this._nearLandmark(x, z, 8) || Math.hypot(x - this.spawnPoint.x, z - this.spawnPoint.z) < 3.5)) return;
      const h = rawHeight(x, z); if (h < 1.8) return;
      const b = biomeAt(x, z, h); if (b === 'ocean') return;
      const node = this._resourceFor(kind, x, z, h, b, rng);
      node.x = x; node.y = h; node.z = z; node.biome = b; node.id = `n_${cx}_${cz}_${nodes.length}`;
      nodes.push(node);
    };
    // Starter grove around the spawn point so the first mission is always possible.
    const scx = Math.floor(this.spawnPoint.x / CHUNK), scz = Math.floor(this.spawnPoint.z / CHUNK);
    if (cx === scx && cz === scz) {
      const sx = this.spawnPoint.x, sz = this.spawnPoint.z;
      const starter = [
        ['bush', -6, 4], ['bush', 7, 2], ['bush', -10, -3], ['bush', 4, 10], ['bush', -15, -8],
        ['rock', -4, 8], ['rock', 8, -6], ['rock', -12, 6], ['rock', 14, 2], ['rock', -7, 14], ['rock', 15, -10],
        ['tree', 6, -11], ['tree', -9, -12], ['tree', 18, 8], ['plant', -3, -9], ['plant', 11, 5], ['plant', -16, 2], ['bush', 20, -3],
      ];
      for (const [kind, dx, dz] of starter) add(kind, sx + dx, sz + dz, true);
    }
    // Deterministic scattered resources, density depending on biome.
    const attempts = 38;
    for (let i = 0; i < attempts; i++) {
      const x = (cx + rng.next()) * CHUNK, z = (cz + rng.next()) * CHUNK;
      const h = rawHeight(x, z); if (h < 1.8) continue;
      const b = biomeAt(x, z, h); if (b === 'ocean') continue;
      if (this._nearLandmark(x, z, 7) || Math.hypot(x - this.spawnPoint.x, z - this.spawnPoint.z) < 3.5) continue;
      const r = rng.next();
      let kind = null;
      const treeChance = { redwood: 0.58, jungle: 0.5, swamp: 0.42, bamboo: 0.46, mangrove: 0.35, plains: 0.28, highlands: 0.3, snow: 0.24, beach: 0.14, badlands: 0.08, volcano: 0.03 }[b] ?? 0.2;
      const bushChance = { plains: 0.22, jungle: 0.24, redwood: 0.2, bamboo: 0.22, beach: 0.24, mangrove: 0.22, swamp: 0.22, highlands: 0.16, snow: 0.1, badlands: 0.1, volcano: 0.05 }[b] ?? 0.15;
      const rockChance = { badlands: 0.45, volcano: 0.52, highlands: 0.36, snow: 0.3, beach: 0.24, plains: 0.16, redwood: 0.14, jungle: 0.14, bamboo: 0.16, swamp: 0.14, mangrove: 0.16 }[b] ?? 0.2;
      const crystalChance = (b === 'volcano' || b === 'snow' || b === 'highlands') ? 0.05 : 0.015;
      if (r < crystalChance) kind = 'crystal';
      else if (r < crystalChance + treeChance) kind = 'tree';
      else if (r < crystalChance + treeChance + rockChance) kind = 'rock';
      else if (r < crystalChance + treeChance + rockChance + bushChance) kind = 'bush';
      else kind = 'plant';
      add(kind, x, z);
    }
    // A flint-rich rock near the spawn guarantees two flint for the first campfire.
    return nodes;
  }

  _makeInstanced(geo, mat, items) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.castShadow = this.game.settings.quality !== 'low'; mesh.receiveShadow = true;
    const dummy = this._dummy;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0); dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      if (it.color) mesh.setColorAt(i, new THREE.Color(it.color));
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere && mesh.computeBoundingSphere();
    return mesh;
  }

  _createChunkResources(chunk) {
    const nodes = this._generateChunkNodes(chunk.cx, chunk.cz);
    chunk.nodes = nodes;
    const byCat = { tree: [], rock: [], bush: [], plant: [], crystal: [] };
    for (const n of nodes) byCat[n.kind]?.push(n);
    const group = chunk.group;
    const addInstanced = (mesh, nodesList, partsFn) => {
      if (!mesh) return;
      group.add(mesh); chunk.meshes.push(mesh);
      nodesList.forEach((node, i) => {
        const parts = partsFn(node, i);
        for (const p of parts) {
          const zero = new THREE.Matrix4().makeScale(0, 0, 0); zero.setPosition(p.x, p.y, p.z);
          node.parts.push({ mesh: p.mesh || mesh, index: i, matrix: p.matrix, zero });
        }
      });
    };
    const dummy = this._dummy;
    // Trees (trunk + canopy share the same node index)
    if (byCat.tree.length) {
      const trunks = byCat.tree.map((n) => ({ x: n.x, y: n.y - 0.25, z: n.z, ry: n.rot, sx: n.scale * 1.05, sy: n.height, sz: n.scale * 1.05 }));
      const canopies = byCat.tree.map((n) => ({ x: n.x, y: n.y + n.height * 0.94, z: n.z, ry: n.rot + 0.4, sx: n.radius, sy: n.radius * 1.5, sz: n.radius, color: n.color }));
      const trunkMesh = this._makeInstanced(this.geo.trunk, this.trunkMat, trunks);
      const canopyMesh = this._makeInstanced(this.geo.canopy, this.canopyMat, canopies);
      group.add(trunkMesh, canopyMesh); chunk.meshes.push(trunkMesh, canopyMesh);
      byCat.tree.forEach((node, i) => {
        const m1 = new THREE.Matrix4(); dummy.position.set(trunks[i].x, trunks[i].y, trunks[i].z); dummy.rotation.set(0, trunks[i].ry, 0); dummy.scale.set(trunks[i].sx, trunks[i].sy, trunks[i].sz); dummy.updateMatrix(); m1.copy(dummy.matrix);
        const m2 = new THREE.Matrix4(); dummy.position.set(canopies[i].x, canopies[i].y, canopies[i].z); dummy.rotation.set(0, canopies[i].ry, 0); dummy.scale.set(canopies[i].sx, canopies[i].sy, canopies[i].sz); dummy.updateMatrix(); m2.copy(dummy.matrix);
        const z1 = new THREE.Matrix4().makeScale(0, 0, 0); z1.setPosition(trunks[i].x, trunks[i].y, trunks[i].z);
        const z2 = new THREE.Matrix4().makeScale(0, 0, 0); z2.setPosition(canopies[i].x, canopies[i].y, canopies[i].z);
        node.parts.push({ mesh: trunkMesh, index: i, matrix: m1, zero: z1 }, { mesh: canopyMesh, index: i, matrix: m2, zero: z2 });
      });
    }
    // Rocks
    if (byCat.rock.length) {
      const items = byCat.rock.map((n) => ({ x: n.x, y: n.y + n.scale * 0.22, z: n.z, ry: n.rot, rx: 0.12, sx: n.scale * 1.12, sy: n.scale * 0.82, sz: n.scale, color: n.color }));
      const mesh = this._makeInstanced(this.geo.rock, this.rockMat, items);
      group.add(mesh); chunk.meshes.push(mesh);
      byCat.rock.forEach((node, i) => {
        dummy.position.set(items[i].x, items[i].y, items[i].z); dummy.rotation.set(items[i].rx, items[i].ry, 0); dummy.scale.set(items[i].sx, items[i].sy, items[i].sz); dummy.updateMatrix();
        const m = dummy.matrix.clone(); const z = new THREE.Matrix4().makeScale(0, 0, 0); z.setPosition(items[i].x, items[i].y, items[i].z);
        node.parts.push({ mesh, index: i, matrix: m, zero: z });
      });
    }
    // Bushes
    if (byCat.bush.length) {
      const items = byCat.bush.map((n) => ({ x: n.x, y: n.y + 0.42 * n.scale, z: n.z, ry: n.rot, sx: n.scale * 1.2, sy: n.scale * 0.82, sz: n.scale * 1.15, color: n.color }));
      const mesh = this._makeInstanced(this.geo.bush, this.bushMat, items);
      group.add(mesh); chunk.meshes.push(mesh);
      byCat.bush.forEach((node, i) => {
        dummy.position.set(items[i].x, items[i].y, items[i].z); dummy.rotation.set(0, items[i].ry, 0); dummy.scale.set(items[i].sx, items[i].sy, items[i].sz); dummy.updateMatrix();
        const m = dummy.matrix.clone(); const z = new THREE.Matrix4().makeScale(0, 0, 0); z.setPosition(items[i].x, items[i].y, items[i].z);
        node.parts.push({ mesh, index: i, matrix: m, zero: z });
      });
    }
    // Plants
    if (byCat.plant.length) {
      const items = byCat.plant.map((n) => ({ x: n.x, y: n.y, z: n.z, ry: n.rot, sx: n.scale, sy: n.scale * 1.15, sz: n.scale, color: n.color }));
      const mesh = this._makeInstanced(this.geo.plant, this.plantMat, items);
      group.add(mesh); chunk.meshes.push(mesh);
      byCat.plant.forEach((node, i) => {
        dummy.position.set(items[i].x, items[i].y, items[i].z); dummy.rotation.set(0, items[i].ry, 0); dummy.scale.set(items[i].sx, items[i].sy, items[i].sz); dummy.updateMatrix();
        const m = dummy.matrix.clone(); const z = new THREE.Matrix4().makeScale(0, 0, 0); z.setPosition(items[i].x, items[i].y, items[i].z);
        node.parts.push({ mesh, index: i, matrix: m, zero: z });
      });
    }
    // Crystals
    if (byCat.crystal.length) {
      const items = byCat.crystal.map((n) => ({ x: n.x, y: n.y, z: n.z, ry: n.rot, sx: n.scale, sy: n.scale * 1.2, sz: n.scale, color: n.color }));
      const mesh = this._makeInstanced(this.geo.crystal, this.crystalMat, items);
      group.add(mesh); chunk.meshes.push(mesh);
      byCat.crystal.forEach((node, i) => {
        dummy.position.set(items[i].x, items[i].y, items[i].z); dummy.rotation.set(0, items[i].ry, 0); dummy.scale.set(items[i].sx, items[i].sy, items[i].sz); dummy.updateMatrix();
        const m = dummy.matrix.clone(); const z = new THREE.Matrix4().makeScale(0, 0, 0); z.setPosition(items[i].x, items[i].y, items[i].z);
        node.parts.push({ mesh, index: i, matrix: m, zero: z });
      });
    }
    // Restore harvested state.
    for (const n of nodes) {
      const at = this.harvested[n.id];
      if (at && at > this.time) { n.harvested = true; n.respawnAt = at; this._setNodeVisible(n, false, true); }
    }
  }

  _setNodeVisible(node, visible, silent = false) {
    for (const p of node.parts) {
      p.mesh.setMatrixAt(p.index, visible ? p.matrix : p.zero);
      if (!silent) p.mesh.instanceMatrix.needsUpdate = true;
    }
    if (silent) for (const p of node.parts) p.mesh.instanceMatrix.needsUpdate = true;
  }

  findNearestNode(x, z, maxDist = 4.6, y = null) {
    let best = null, bd = maxDist;
    for (const ch of this.chunks.values()) {
      // quick chunk rejection
      const cx0 = ch.cx * CHUNK, cz0 = ch.cz * CHUNK;
      if (x < cx0 - bd || x > cx0 + CHUNK + bd || z < cz0 - bd || z > cz0 + CHUNK + bd) continue;
      for (const n of ch.nodes) {
        if (n.harvested) continue;
        const d = Math.hypot(n.x - x, n.z - z);
        const reach = maxDist + (n.kind === 'tree' ? 1.0 : 0.6);
        if (d < reach && d < bd + 0.8) {
          if (y !== null && Math.abs(n.y - y) > 9) continue;
          best = n; bd = d;
        }
      }
    }
    return best;
  }

  harvestNode(node, toolInfo = null, gatherMult = 1) {
    if (!node || node.harvested) return null;
    const mul = gatherMult;
    let toolMult = 1;
    if (node.tool) {
      if (toolInfo && toolInfo.tool === node.tool) toolMult = toolInfo.tier === 'metal' ? 1.8 : 1.45;
      else toolMult = 0.7;
    }
    const out = {};
    for (const [id, a, b] of node.yields) {
      const lo = Math.max(0, a), hi = Math.max(lo, b);
      let qty = Math.round((lo + Math.random() * (hi - lo + 1)) * (id === 'crystal' || id === 'rare_mushroom' || id === 'obsidian' ? 1 : toolMult * mul));
      if (b === 0 && Math.random() > 0.5) qty = 0;
      if (id === 'stone' || id === 'wood' || id === 'fiber') qty = Math.max(1, Math.round(qty * toolMult * mul));
      if (qty > 0) out[id] = (out[id] || 0) + qty;
    }
    node.harvested = true;
    node.respawnAt = this.time + 95 + Math.random() * 85;
    this.harvested[node.id] = node.respawnAt;
    this._setNodeVisible(node, false);
    return out;
  }

  _regrowTick() {
    const dirty = new Set();
    for (const ch of this.chunks.values()) {
      for (const n of ch.nodes) {
        if (n.harvested && n.respawnAt <= this.time) {
          n.harvested = false; delete this.harvested[n.id]; this._setNodeVisible(n, true); dirty.add(ch.key);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Landmarks
  // ---------------------------------------------------------------------------
  _snap(x, z, opts = {}) {
    return findLandNear(x, z, { minH: 2.8, maxH: 140, maxSlope: 1.0, radius: 520, step: 30, ...opts });
  }

  _registerLandmark(def) {
    const lm = { ...def, discovered: false, group: new THREE.Group() };
    lm.group.position.set(lm.x, lm.y, lm.z);
    this.landmarkGroup.add(lm.group);
    this.landmarks.push(lm);
    this.landmarkPositions.push({ x: lm.x, z: lm.z, type: lm.type });
    if (lm.type === 'cave') this.caveEntrances.push(lm);
    if (lm.type === 'gate') this.bossGate = lm;
    return lm;
  }

  _buildLandmarks() {
    const ruinDefs = [
      { id: 'ruin_sun', name: 'Temple of the Sun', hint: [-320, 520] },
      { id: 'ruin_sky', name: 'Fallen Observatory', hint: [460, -40] },
      { id: 'ruin_root', name: 'Rootbound Sanctum', hint: [-760, -320] },
    ];
    for (const r of ruinDefs) {
      const p = this._snap(r.hint[0], r.hint[1], { maxH: 110 });
      const lm = this._registerLandmark({ ...r, type: 'ruin', x: p.x, y: p.y, z: p.z, radius: 14, loot: [['ancient_dust', 2], ['crystal', 1], ['med_brew', 1], ['stone', 4]] });
      this._meshRuin(lm);
    }
    const resDefs = [
      { id: 'research_east', name: 'Halloway Survey Camp', hint: [220, 680] },
      { id: 'research_ridge', name: 'East Ridge Field Station', hint: [780, 80] },
      { id: 'research_frost', name: 'Frostpeak Research Post', hint: [-380, -720] },
    ];
    for (const r of resDefs) {
      const p = this._snap(r.hint[0], r.hint[1], { maxH: 130 });
      const lm = this._registerLandmark({ ...r, type: 'research', x: p.x, y: p.y, z: p.z, radius: 13, loot: [['sparkpowder', 4], ['metal_ore', 3], ['camp_kit', 1], ['cooked_meat', 2]] });
      this._meshResearch(lm);
    }
    const nestDefs = [
      { id: 'nest_meadow', name: 'Dodo Nesting Meadow', hint: [140, 820], egg: 'dodo_egg' },
      { id: 'nest_redwood', name: 'Redwood Crèche', hint: [-520, 120], egg: 'parasaur_egg' },
      { id: 'nest_bamboo', name: 'Bamboo Hatchery', hint: [620, 520], egg: 'raptor_egg' },
      { id: 'nest_tarn', name: 'Highland Tarn Nest', hint: [-160, -320], egg: 'stego_egg' },
    ];
    for (const n of nestDefs) {
      const p = this._snap(n.hint[0], n.hint[1], { maxH: 110 });
      const lm = this._registerLandmark({ ...n, type: 'nest', x: p.x, y: p.y, z: p.z, radius: 5.5 });
      this._meshNest(lm);
    }
    const vistaDefs = [
      { id: 'vista_frost', name: 'Frostpeak Summit', hint: [-520, -460] },
      { id: 'vista_caldera', name: 'Caldera Overlook', hint: [600, -470] },
      { id: 'vista_heart', name: 'Heart of the Island', hint: [0, 0] },
      { id: 'vista_dawn', name: 'Dawnwatch Point', hint: [940, 300] },
      { id: 'vista_sunset', name: 'Sunset Bluff', hint: [-980, 200] },
    ];
    for (const v of vistaDefs) {
      const p = this._snap(v.hint[0], v.hint[1], { maxH: 260, maxSlope: 1.4 });
      const lm = this._registerLandmark({ ...v, type: 'vista', x: p.x, y: p.y, z: p.z, radius: 12 });
      this._meshVista(lm);
    }
    // Hidden resource pockets
    POCKET_HINTS.forEach((h, i) => {
      const p = this._snap(h[0], h[1], { maxH: 160, avoid: (x, z) => this.discovered.has(`pocket_${i}`) });
      const lm = this._registerLandmark({
        id: `pocket_${i}`, type: 'pocket', name: `Hidden Cache ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII'][i]}`,
        x: p.x, y: p.y, z: p.z, radius: 16, loot: [
          ['crystal', 1 + (i % 2)], ['metal_ore', 3], ['ancient_dust', 2], ['rare_mushroom', 2],
          i % 3 === 0 ? ['obsidian', 2] : ['prime_hide', 2], i % 4 === 0 ? ['primal_sigil', 1] : ['med_brew', 1],
        ],
      });
      this._meshPocket(lm);
    });
    // Journal pages
    JOURNAL_HINTS.forEach((h, i) => {
      const p = this._snap(h[0], h[1], { maxH: 140 });
      const lm = this._registerLandmark({ id: `journal_${i + 1}`, type: 'journal', name: `Journal Page ${i + 1}`, pageIndex: i, x: p.x, y: p.y, z: p.z, radius: 3.2 });
      this._meshJournal(lm);
    });
    // Cave entrances
    CAVE_HINTS.forEach((c, i) => {
      const p = this._snap(c.x, c.z, { maxH: 150, maxSlope: 1.2 });
      const lm = this._registerLandmark({ ...c, id: `cave_${i}`, type: 'cave', caveIndex: i, x: p.x, y: p.y, z: p.z, radius: 7.5 });
      this._meshCaveEntrance(lm);
    });
    // Ashcrown Gate at the caldera
    const gp = this._snap(VOLC[0], VOLC[1], { maxH: 300, maxSlope: 1.5, radius: 90, step: 8 });
    this._registerLandmark({ id: 'gate', type: 'gate', name: 'Ashcrown Gate', x: gp.x, y: gp.y, z: gp.z, radius: 9 });
    this._meshGate(this.bossGate);
  }

  _addStoneCircle(group, r, count, col = '#8c8d84', y = 0.2) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      this._mesh(new THREE.DodecahedronGeometry(0.35, 0), this._mat(col), Math.cos(a) * r, y, Math.sin(a) * r, 0, a, 0);
    }
  }

  _meshRuin(lm) {
    const g = lm.group, stone = '#8f9187', moss = '#5f7a50', gold = '#c9a85a';
    g.add(this._mesh(new THREE.CylinderGeometry(7.5, 8.5, 0.7, 12), this._mat('#7f8079'), 0, 0.25, 0));
    g.add(this._mesh(new THREE.CylinderGeometry(5.5, 6.2, 0.5, 12), this._mat('#9a9b91'), 0, 0.7, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3, h = [4.8, 2.6, 5.4, 1.7, 4.2, 3.1][i];
      const px = Math.cos(a) * 5.6, pz = Math.sin(a) * 5.6;
      g.add(this._mesh(new THREE.CylinderGeometry(0.55, 0.72, h, 8), this._mat(stone), px, 0.95 + h / 2, pz, 0, a, (i % 2 ? 0.04 : -0.03)));
      g.add(this._mesh(new THREE.BoxGeometry(1.8, 0.45, 1.8), this._mat('#a3a498'), px, 0.95 + h + 0.2, pz, 0, a, 0));
      g.add(this._mesh(new THREE.BoxGeometry(1.5, 0.3, 1.5), this._mat(moss), px, 0.95 + h + 0.5, pz, 0, a + 0.5, 0));
    }
    g.add(this._mesh(new THREE.BoxGeometry(1.1, 3.2, 1.1), this._mat(stone), 0, 2.6, 0));
    g.add(this._mesh(new THREE.ConeGeometry(1.2, 1.8, 4), this._mat(gold, { metal: 0.6, rough: 0.35, emissive: 0x7a5a18, ei: 0.5 }), 0, 4.8, 0, 0, 0.6, 0));
    g.add(this._mesh(new THREE.SphereGeometry(0.42, 10, 8), this._mat('#ffd47a', { emissive: 0xffb347, ei: 1.6 }), 0, 5.1, 0, 0, 0, 0, false));
    // offering bowl
    g.add(this._mesh(new THREE.CylinderGeometry(0.9, 0.55, 0.8, 10), this._mat('#6f6d62'), 3.6, 1.35, 2.4));
    g.children[g.children.length - 1].userData.isRuinLoot = true;
  }

  _meshResearch(lm) {
    const g = lm.group, canvas = '#c9b88f', wood = '#8d6a45', metal = '#9a9fa3', rust = '#a66742';
    g.add(this._mesh(new THREE.BoxGeometry(6.2, 0.28, 5.2), this._mat('#8b7d68'), 0, 0.2, 0));
    // tent
    const tent = this._mesh(new THREE.ConeGeometry(2.6, 3.1, 4), this._mat(canvas), -1.5, 1.85, 0, 0, Math.PI / 4, 0); g.add(tent);
    g.add(this._mesh(new THREE.BoxGeometry(1.3, 2.0, 0.08), this._mat('#3c3228'), -1.5, 1.35, 1.82));
    // table + radio
    g.add(this._mesh(new THREE.BoxGeometry(2.2, 0.14, 1.0), this._mat(wood), 1.4, 1.05, 0.4));
    g.add(this._mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), this._mat(wood), 0.5, 0.6, 0.4));
    g.add(this._mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), this._mat(wood), 2.3, 0.6, 0.4));
    g.add(this._mesh(new THREE.BoxGeometry(0.9, 0.5, 0.55), this._mat('#56605a'), 1.2, 1.38, 0.4));
    g.add(this._mesh(new THREE.BoxGeometry(0.65, 0.35, 0.05), this._mat('#e7b64b', { emissive: 0xe7b64b, ei: 0.9 }), 1.2, 1.4, 0.7, 0, 0, 0, false));
    // antenna mast
    g.add(this._mesh(new THREE.CylinderGeometry(0.06, 0.1, 7.5, 6), this._mat(metal, { metal: 0.5 }), 2.6, 4.0, -1.5));
    g.add(this._mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), this._mat(metal, { metal: 0.5 }), 2.6, 6.9, -1.5, Math.PI / 2, 0, 0));
    g.add(this._mesh(new THREE.SphereGeometry(0.14, 8, 6), this._mat('#ff5b47', { emissive: 0xff3b2f, ei: 2 }), 2.6, 7.8, -1.5, 0, 0, 0, false));
    // crates
    g.add(this._mesh(new THREE.BoxGeometry(1.1, 0.9, 1.0), this._mat(wood), 2.1, 0.8, 1.6, 0, 0.25, 0));
    g.add(this._mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), this._mat(rust), 0.9, 0.7, 1.8, 0, -0.2, 0));
    g.add(this._mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), this._mat(wood), -3.4, 1.6, 1.9));
    g.add(this._mesh(new THREE.BoxGeometry(1.3, 0.75, 0.05), this._mat('#b3493d'), -2.8, 2.55, 1.9, 0, 0, 0, false));
  }

  _meshNest(lm) {
    const g = lm.group;
    g.add(this._mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.35, 16), this._mat('#8a6a45'), 0, 0.2, 0));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      g.add(this._mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.4, 5), this._mat(i % 2 ? '#b28b58' : '#8b6b45'), Math.cos(a) * 2.7, 0.75, Math.sin(a) * 2.7, Math.cos(a) * 0.5, a, -Math.sin(a) * 0.5));
      if (i % 3 === 0) g.add(this._mesh(new THREE.IcosahedronGeometry(0.45, 0), this._mat('#8fa6a0'), Math.cos(a) * 2.0, 0.6, Math.sin(a) * 2.0));
    }
    lm.eggMeshes = [];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.4;
      const egg = this._mesh(new THREE.SphereGeometry(0.34, 10, 8), this._mat(['#e8d8b0', '#c9d6b0', '#e3c9a8'][i], { rough: 0.4 }), Math.cos(a) * 0.75, 0.68, Math.sin(a) * 0.75);
      egg.scale.set(0.85, 1.15, 0.85); g.add(egg); lm.eggMeshes.push(egg);
    }
    g.add(this._mesh(new THREE.ConeGeometry(4.2, 5.5, 7, 1, true), this._mat('#6f8f4d', { transparent: true, opacity: 0.45, side: THREE.DoubleSide }), 0, 3.0, 0).rotateX(Math.PI));
  }

  _meshVista(lm) {
    const g = lm.group;
    for (let i = 0; i < 5; i++) {
      const s = 0.9 - i * 0.13;
      g.add(this._mesh(new THREE.DodecahedronGeometry(s, 0), this._mat(i % 2 ? '#91938c' : '#7d7f79'), (i % 2 ? 0.15 : -0.1), 0.45 + i * 0.62, 0, i * 0.4, i * 0.7, i * 0.2));
    }
    g.add(this._mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 6), this._mat('#7a5e3d'), 1.6, 2.7, 0.5));
    const flag = this._mesh(new THREE.BoxGeometry(1.7, 1.0, 0.05), this._mat('#e0a54a', { side: THREE.DoubleSide, rough: 0.8 }), 2.45, 4.7, 0.5, 0, 0, 0, false);
    flag.userData.flag = true; g.add(flag); lm.flag = flag;
    g.add(this._mesh(new THREE.CylinderGeometry(0.5, 0.38, 0.4, 8), this._mat('#5e5d56'), 0, 0.3, 1.4));
    g.add(this._mesh(new THREE.SphereGeometry(0.14, 6, 5), this._mat('#ffd27a', { emissive: 0xffb347, ei: 1.3 }), 0, 0.58, 1.4, 0, 0, 0, false));
  }

  _meshPocket(lm) {
    const g = lm.group;
    g.add(this._mesh(new THREE.DodecahedronGeometry(1.5, 0), this._mat('#737a78'), -0.6, 0.6, 0.2, 0.2, 0.4, 0.1));
    g.add(this._mesh(new THREE.DodecahedronGeometry(1.0, 0), this._mat('#8b8f8b'), 1.0, 0.45, -0.5, 0, 1.2, 0.2));
    lm.crystals = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26, r = 0.8 + (i % 2) * 0.5;
      const c = this._mesh(new THREE.OctahedronGeometry(0.22 + (i % 3) * 0.08, 0), this._mat(i % 2 ? '#7fe1e8' : '#ffd27a', { emissive: i % 2 ? 0x4fd8e8 : 0xffb347, ei: 1.5, rough: 0.2 }), Math.cos(a) * r, 1.0 + (i % 3) * 0.22, Math.sin(a) * r, 0.2, a, 0.3, false);
      c.scale.y = 1.8; g.add(c); lm.crystals.push(c);
    }
    lm.lootedMask = null;
  }

  _meshJournal(lm) {
    const g = lm.group;
    g.add(this._mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.5, 6), this._mat('#8c8b80'), 0, 0.15, 0));
    const paper = this._mesh(new THREE.BoxGeometry(0.55, 0.04, 0.75), this._mat('#f2e4bd', { emissive: 0xffe6a8, ei: 0.8 }), 0, 0.65, 0, 0.25, 0, 0.1, false);
    paper.userData.paper = true; g.add(paper); lm.paper = paper;
    const glow = this._mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5), this._mat('#ffe6a8', { emissive: 0xffe0a0, ei: 2, transparent: true, opacity: 0.25 }), 0, 1.2, 0, 0, 0, 0, false);
    g.add(glow); lm.glow = glow;
  }

  _meshCaveEntrance(lm) {
    const g = lm.group, col = lm.color;
    // dark mouth
    g.add(this._mesh(new THREE.CylinderGeometry(3.6, 4.4, 1.2, 12), this._mat('#66675f'), 0, 0.4, 0));
    const archGeo = new THREE.TorusGeometry(3.2, 0.85, 8, 12, Math.PI);
    g.add(this._mesh(archGeo, this._mat('#777870'), 0, 0.9, 0));
    g.add(this._mesh(new THREE.BoxGeometry(0.0, 0, 0), this._mat('#555'), 0, 0, 0));
    const portal = this._mesh(new THREE.CircleGeometry(2.75, 24), this._mat(col, { emissive: col, ei: 0.9, transparent: true, opacity: 0.62, side: THREE.DoubleSide }), 0, 2.0, 0.15, 0, 0, 0, false);
    g.add(portal); lm.portal = portal;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1 + 0.3, r = 4.2 + (i % 2) * 0.6;
      const c = this._mesh(new THREE.OctahedronGeometry(0.35 + (i % 3) * 0.1, 0), this._mat(col, { emissive: col, ei: 1.4 }), Math.cos(a) * r, 0.5, Math.sin(a) * r + 0.6, 0.2, a, 0.25, false);
      c.scale.y = 1.9; g.add(c);
    }
    // A floating sigil above the arch
    const sig = this._mesh(new THREE.OctahedronGeometry(0.45, 0), this._mat(col, { emissive: col, ei: 1.8 }), 0, 4.7, 0.1, 0, 0, 0, false);
    g.add(sig); lm.sigil = sig;
  }

  _meshGate(lm) {
    const g = lm.group;
    const ob = '#2a2633', hot = '#ff8a3d';
    g.add(this._mesh(new THREE.CylinderGeometry(8, 9.2, 1.0, 12), this._mat('#39343a'), 0, 0.4, 0));
    // Obsidian pillars
    for (const sx of [-4.8, 4.8]) {
      g.add(this._mesh(new THREE.BoxGeometry(1.9, 9.5, 2.2), this._mat(ob, { rough: 0.35, metal: 0.25 }), sx, 5.2, 0, 0, 0, sx > 0 ? 0.03 : -0.03));
      for (let i = 0; i < 4; i++) g.add(this._mesh(new THREE.ConeGeometry(0.55, 2.4, 5), this._mat(ob, { rough: 0.35 }), sx + (i - 1.5) * 0.45, 10.8 + (i % 2) * 0.5, 0));
      g.add(this._mesh(new THREE.BoxGeometry(0.25, 6.4, 0.1), this._mat(hot, { emissive: hot, ei: 1.8 }), sx + (sx > 0 ? -0.98 : 0.98), 5.2, 1.12, 0, 0, 0, false));
    }
    g.add(this._mesh(new THREE.BoxGeometry(12.5, 1.7, 2.4), this._mat(ob, { rough: 0.35, metal: 0.25 }), 0, 10.2, 0));
    // Gate slab (visible when closed; hidden when boss starts/defeated)
    lm.gateSlab = this._mesh(new THREE.BoxGeometry(7.8, 8.6, 0.7), this._mat('#1d1a24', { rough: 0.45, emissive: 0x2a1620, ei: 0.5 }), 0, 5.0, 0);
    g.add(lm.gateSlab);
    // Five relic sockets
    lm.sockets = [];
    const sockCols = [0x5fc3df, 0xff8547, 0xa9dcf2, 0x8ed17b, 0xb08be6];
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 1.45;
      g.add(this._mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.35, 10), this._mat('#15131c', { metal: 0.4 }), x, 5.0, 0.55, Math.PI / 2, 0, 0));
      const gem = this._mesh(new THREE.OctahedronGeometry(0.34, 0), this._mat(sockCols[i], { emissive: sockCols[i], ei: 0.15, rough: 0.2 }), x, 5.0, 0.85, 0, 0, 0, false);
      g.add(gem); lm.sockets.push(gem);
    }
    // Brazier flames
    for (const sx of [-7.5, 7.5]) {
      g.add(this._mesh(new THREE.CylinderGeometry(0.8, 0.5, 1.2, 8), this._mat('#3b3740'), sx, 1.0, 1.5));
      const f = this._mesh(new THREE.ConeGeometry(0.55, 1.7, 6), this._mat(hot, { emissive: hot, ei: 2 }), sx, 2.4, 1.5, 0, 0, 0, false);
      g.add(f); lm.flame = lm.flame || []; lm.flame.push(f);
    }
  }

  updateGateVisuals(relicCount) {
    if (!this.bossGate) return;
    this.bossGate.sockets.forEach((gem, i) => { gem.material.emissiveIntensity = i < relicCount ? 2.2 : 0.15; });
    const open = relicCount >= 5 && this.game.bossStarted;
    this.bossGate.gateSlab.visible = !open;
  }

  applyLandmarkStates() {
    for (const lm of this.landmarks) {
      lm.discovered = this.discovered.has(lm.id);
      if (lm.type === 'journal' && this.looted.has(lm.id)) { lm.paper.visible = false; lm.glow.visible = false; }
      if (lm.type === 'nest' && this.looted.has(lm.id)) lm.eggMeshes.forEach((e) => { e.visible = false; });
      if (lm.type === 'pocket' && this.looted.has(lm.id)) { lm.crystals.forEach((c) => { c.visible = false; }); }
      if (lm.type === 'cave') lm.portal.material.opacity = 0.62;
    }
    this.updateGateVisuals(this.game.relicCount ? this.game.relicCount() : 0);
  }

  // ---------------------------------------------------------------------------
  // Map image for minimap / map tab
  // ---------------------------------------------------------------------------
  _buildMapCanvas(size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size); const d = img.data;
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = -HALF + ((i + 0.5) / size) * SIZE, z = -HALF + ((j + 0.5) / size) * SIZE;
        const h = rawHeight(x, z);
        const b = biomeAt(x, z, h);
        const k = (j * size + i) * 4;
        if (b === 'ocean' && h < -0.5) {
          const dd = clamp(-h / 30, 0, 1);
          d[k] = 26 - dd * 10; d[k + 1] = 95 - dd * 38; d[k + 2] = 126 - dd * 36;
        } else {
          const mc = BIOMES[b].mapColor;
          // simple hillshade using neighbour height
          const hx = rawHeight(x + 14, z) - h, hz = rawHeight(x, z + 14) - h;
          const sh = clamp(1 + (hx * 0.65 + hz * 0.45) * 0.045, 0.6, 1.35);
          d[k] = clamp(mc[0] * sh, 0, 255); d[k + 1] = clamp(mc[1] * sh, 0, 255); d[k + 2] = clamp(mc[2] * sh, 0, 255);
        }
        d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // subtle contour/vignette
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(4,10,14,0.5)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
    this.mapCanvas = c;
  }

  worldToMap(x, z, size = 256) {
    return { x: ((x + HALF) / SIZE) * size, y: ((z + HALF) / SIZE) * size };
  }

  // ---------------------------------------------------------------------------
  // Update
  // ---------------------------------------------------------------------------
  update(dt, pos) {
    this.time += dt;
    this._focus = { x: pos.x, z: pos.z };
    this._chunkTimer -= dt;
    if (this._chunkTimer <= 0) { this._chunkTimer = 0.35; this.updateChunks(pos.x, pos.z); }
    const b = landBiomeAt(pos.x, pos.z);
    this.currentBiome = b;
    // water shimmer
    this.water.position.y = WATER_LEVEL + Math.sin(this.time * 0.7) * 0.035;
    this.waterMat.opacity = 0.72 + Math.sin(this.time * 0.5) * 0.025;
    this.deepWater.position.y = WATER_LEVEL - 1.4 + Math.sin(this.time * 0.4 + 1) * 0.03;

    // landmark animations + discovery
    const player = this.game.player;
    for (const lm of this.landmarks) {
      if (lm.portal) { lm.portal.rotation.z = this.time * 0.3; lm.sigil.rotation.y = this.time * 1.2; lm.sigil.position.y = 4.7 + Math.sin(this.time * 2) * 0.18; }
      if (lm.paper) { lm.paper.position.y = 0.65 + Math.sin(this.time * 2 + lm.x) * 0.12; lm.paper.rotation.y = this.time * 0.8; lm.glow.scale.y = 1 + Math.sin(this.time * 3) * 0.12; }
      if (lm.crystals && !this.looted.has(lm.id)) lm.crystals.forEach((c, i) => { c.rotation.y = this.time * (0.5 + i * 0.1); c.material.emissiveIntensity = 1.1 + Math.sin(this.time * 2 + i) * 0.5; });
      if (lm.flag) lm.flag.rotation.y = Math.sin(this.time * 2.5) * 0.18;
      if (lm.flame) lm.flame.forEach((f, i) => { f.scale.y = 1 + Math.sin(this.time * 9 + i * 2) * 0.18; f.scale.x = 1 + Math.sin(this.time * 7 + i) * 0.1; });
      if (lm.type === 'gate') { lm.sockets.forEach((g, i) => { if (i < (this.game.relicCount ? this.game.relicCount() : 0)) g.material.emissiveIntensity = 1.8 + Math.sin(this.time * 3 + i) * 0.5; }); continue; }
      if (!player || !lm.discovered) {
        if (player && this.time % 0.2 < 0.05) {
          const dx = player.position.x - lm.x, dz = player.position.z - lm.z;
          if (dx * dx + dz * dz < lm.radius * lm.radius && Math.abs(player.position.y - lm.y) < 35 && ['ruin', 'research', 'vista', 'pocket'].includes(lm.type)) {
            this.game.discoverLandmark(lm);
          }
        }
      }
    }
    this.sky.update(dt, new THREE.Vector3(pos.x, pos.y + 2, pos.z));
    // Regrow every half second
    if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this._regrowTick();
    // gate visuals
    this.updateGateVisuals(this.game.relicCount ? this.game.relicCount() : 0);
  }

  // Attract mode: slow aerial drift over the island.
  updateAttract(dt) {
    this.time += dt;
    const a = this.time * 0.045;
    const cx = 60 + Math.cos(a) * 520, cz = 140 + Math.sin(a) * 520;
    const gy = rawHeight(cx, cz);
    this._focus = { x: cx, z: cz };
    this._chunkTimer -= dt;
    if (this._chunkTimer <= 0) { this._chunkTimer = 0.6; this.updateChunks(cx, cz); }
    this.water.position.y = WATER_LEVEL + Math.sin(this.time * 0.7) * 0.035;
    this.sky.update(dt, new THREE.Vector3(cx, Math.max(gy, 30) + 30, cz));
    for (const lm of this.landmarks) {
      if (lm.portal) { lm.portal.rotation.z = this.time * 0.3; lm.sigil.rotation.y = this.time * 1.2; }
      if (lm.paper) { lm.paper.position.y = 0.65 + Math.sin(this.time * 2 + lm.x) * 0.12; lm.glow.scale.y = 1 + Math.sin(this.time * 3) * 0.12; }
      if (lm.flag) lm.flag.rotation.y = Math.sin(this.time * 2.5) * 0.18;
      if (lm.flame) lm.flame.forEach((f, i) => { f.scale.y = 1 + Math.sin(this.time * 9 + i * 2) * 0.18; });
    }
    this.updateGateVisuals(this.game.relicCount ? this.game.relicCount() : 0);
  }

  // ---------------------------------------------------------------------------
  // Save / load
  // ---------------------------------------------------------------------------
  reset() {
    this.time = 0; this.harvested = {}; this.discovered = new Set(); this.looted = new Set(); this.lastChunk = '';
    for (const lm of this.landmarks) {
      lm.discovered = false;
      if (lm.paper) { lm.paper.visible = true; lm.glow.visible = true; }
      if (lm.eggMeshes) lm.eggMeshes.forEach((e) => { e.visible = true; });
      if (lm.crystals) lm.crystals.forEach((c) => { c.visible = true; });
    }
    this.applyLandmarkStates();
    this.refreshAllChunks();
  }

  serialize() {
    const harvested = {};
    for (const [id, at] of Object.entries(this.harvested)) { const rem = at - this.time; if (rem > 0) harvested[id] = Math.round(rem * 10) / 10; }
    return { time: this.time, harvested, discovered: [...this.discovered], looted: [...this.looted], sky: this.sky.serialize() };
  }

  load(data, playerPos) {
    this.time = data.time || 0;
    this.harvested = {};
    for (const [id, rem] of Object.entries(data.harvested || {})) this.harvested[id] = this.time + rem;
    this.discovered = new Set(data.discovered || []);
    this.looted = new Set(data.looted || []);
    this.applyLandmarkStates();
    if (data.sky) this.sky.load(data.sky);
    this.lastChunk = '';
    this.updateChunks(playerPos.x, playerPos.z, true);
  }
}
