/* Voxel Haven — procedural world, chunk streaming, meshing, lighting & edits */
(function () {
  'use strict';
  const VH = window.VH;
  const { smoothstep, clamp, hash2i, hash3i, mulberry32 } = VH.Noise;
  const B = VH.B, BLOCKS = VH.BLOCKS;

  const CS = 16, CH = 80, SEA = 28;
  const SHIFT = 4, MASK = 15;
  VH.WORLD = { CHUNK: CS, HEIGHT: CH, SEA: SEA };

  const BIOME_NAMES = {
    ocean: 'Ocean', shallows: 'Shallows', beach: 'Sandy Beach', snowy_coast: 'Frozen Shore',
    plains: 'Meadow Plains', forest: 'Oak Forest', birch_forest: 'Birch Grove', taiga: 'Spruce Taiga',
    snowy_plains: 'Snowy Plains', desert: 'Sunbaked Desert', mountains: 'Highlands', snowy_peaks: 'Snowy Peaks'
  };
  VH.BIOME_NAMES = BIOME_NAMES;

  function ckey(cx, cz) { return cx + ',' + cz; }

  // ---------------- geometry builder ----------------
  class Builder {
    constructor() {
      this.pos = []; this.norm = []; this.uv = []; this.col = []; this.idx = [];
    }
    get empty() { return this.idx.length === 0; }
    // verts: 4 [x,y,z] triples, uv: 4 [u,v], colors: 4 [r,g,b], normal [x,y,z]
    quad(verts, normal, uv, colors, flip) {
      const base = this.pos.length / 3;
      for (let i = 0; i < 4; i++) {
        const v = verts[i];
        this.pos.push(v[0], v[1], v[2]);
        this.norm.push(normal[0], normal[1], normal[2]);
        this.uv.push(uv[i][0], uv[i][1]);
        const c = colors[i];
        this.col.push(c[0], c[1], c[2]);
      }
      if (flip) {
        this.idx.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
      } else {
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }

  // Face definitions (CCW when viewed from outside)
  const FACES = [
    { dir: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.86, face: 'side', axes: [1, 2] },
    { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.86, face: 'side', axes: [1, 2] },
    { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, face: 'top', axes: [0, 2] },
    { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.62, face: 'bottom', axes: [0, 2] },
    { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.93, face: 'side', axes: [0, 1] },
    { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.93, face: 'side', axes: [0, 1] }
  ];
  const FACE_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const AO_LEVELS = [0.46, 0.64, 0.82, 1.0];

  // ---------------- world ----------------
  class World {
    constructor(scene) {
      this.scene = scene;
      this.group = new THREE.Group();
      this.group.name = 'World';
      scene.add(this.group);

      this.chunks = new Map();
      this.editChunks = new Map();
      this.edits = new Map();
      this.furnaces = new Map();
      this.torches = new Map();
      this.colCache = new Map();
      this.centerCX = 999999; this.centerCZ = 999999;
      this.genQueue = [];
      this.renderDistance = 4;
      this._queueDirty = true;
      this.rendererForAniso = null;
      this.time = 0;
      this.seed = 1337;
      this.stats = { generated: 0, meshed: 0, genMs: 0, meshMs: 0 };

      this._createMaterials();
      this.setSeed(1337);
    }

    _createMaterials() {
      const atlas = VH.Textures.atlas;
      this.atlas = atlas;
      this.matOpaque = new THREE.MeshLambertMaterial({
        map: atlas.texture, vertexColors: true, alphaTest: 0.5, side: THREE.FrontSide
      });
      this.matGlass = new THREE.MeshPhongMaterial({
        map: atlas.texture, vertexColors: true, transparent: true, opacity: 0.95,
        depthWrite: false, shininess: 110, specular: 0xbfe6ff, side: THREE.FrontSide
      });
      const waterUniforms = { uTime: { value: 0 } };
      this.waterUniforms = waterUniforms;
      this.matWater = new THREE.MeshPhongMaterial({
        map: atlas.texture, vertexColors: true, transparent: true, opacity: 0.8,
        depthWrite: false, shininess: 130, specular: 0xbfe4ff, side: THREE.FrontSide
      });
      this.matWater.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = waterUniforms.uTime;
        shader.vertexShader = 'uniform float uTime;\nvarying vec3 vWaterWorld;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 vhW = modelMatrix * vec4(transformed, 1.0);
           float vhTop = smoothstep(0.55, 0.80, fract(transformed.y + 0.01));
           transformed.y += vhTop * (sin(vhW.x * 0.85 + uTime * 1.55) * 0.035 + cos(vhW.z * 0.95 + uTime * 1.2) * 0.035);
           vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
        shader.fragmentShader = 'uniform float uTime;\nvarying vec3 vWaterWorld;\n' + shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float vhShimmer = sin(vWaterWorld.x * 1.45 + uTime * 1.9) * cos(vWaterWorld.z * 1.6 - uTime * 1.35);
           diffuseColor.rgb += vec3(0.025, 0.06, 0.085) * vhShimmer;
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.24, 0.44), 0.22);`
        );
        this.waterShader = shader;
      };
      this.matWater.customProgramCacheKey = () => 'vh-water-v1';
    }

    setSeed(seedInt) {
      this.seed = seedInt | 0;
      const s = this.seed;
      this.nCont = new VH.Noise.Perlin(s + 11);
      this.nDetail = new VH.Noise.Perlin(s + 23);
      this.nRidge = new VH.Noise.Perlin(s + 37);
      this.nTemp = new VH.Noise.Perlin(s + 41);
      this.nMoist = new VH.Noise.Perlin(s + 53);
      this.nVariant = new VH.Noise.Perlin(s + 67);
      this.nMtn = new VH.Noise.Perlin(s + 71);
      this.nOre = new VH.Noise.Perlin(s + 83);
      this.nCaveA = new VH.Noise.Perlin(s + 97);
      this.nCaveB = new VH.Noise.Perlin(s + 101);
      this.nCaveC = new VH.Noise.Perlin(s + 113);
      this.colCache.clear();
    }

    reset(seedInt, edits, furnaces) {
      // Dispose old meshes
      for (const ch of this.chunks.values()) this._disposeChunkMeshes(ch);
      while (this.group.children.length) this.group.remove(this.group.children[0]);
      this.chunks.clear();
      this.genQueue = [];
      this.edits.clear(); this.editChunks.clear(); this.torches.clear(); this.furnaces.clear();
      this.colCache.clear();
      this.centerCX = 999999; this.centerCZ = 999999;
      this._queueDirty = true;
      this.setSeed(seedInt);
      if (edits) this.setEdits(edits);
      if (furnaces) this.loadFurnaces(furnaces);
      this.stats = { generated: 0, meshed: 0, genMs: 0, meshMs: 0 };
    }

    setRenderDistance(rd) {
      this.renderDistance = Math.max(2, Math.min(8, rd | 0));
      this._queueDirty = true;
      this.centerCX = 999999; this.centerCZ = 999999;
    }

    // ---------------- terrain functions ----------------
    getColumnInfo(wx, wz) {
      const key = wx + ',' + wz;
      const cached = this.colCache.get(key);
      if (cached) return cached;
      if (this.colCache.size > 70000) this.colCache.clear();

      const c = this.nCont.fbm2(wx * 0.0024, wz * 0.0024, 4, 2.0, 0.5);
      const detail = this.nDetail.fbm2(wx * 0.011 + 3.1, wz * 0.011 - 7.7, 4, 2.0, 0.5);
      const ridge = this.nRidge.ridged2(wx * 0.0062 + 17.3, wz * 0.0062 - 9.1, 4);
      const temp = this.nTemp.fbm2(wx * 0.00095 + 12.3, wz * 0.00095 - 7.1, 3);
      const moist = this.nMoist.fbm2(wx * 0.0013 - 5.4, wz * 0.0013 + 8.2, 3);
      const variant = this.nVariant.fbm2(wx * 0.004 + 50.2, wz * 0.004 - 20.7, 2);
      const mountN = this.nMtn.fbm2(wx * 0.0018 - 13.4, wz * 0.0018 + 8.8, 3);

      const coast = smoothstep(-0.34, -0.07, c);
      const mMask = smoothstep(0.065, 0.27, mountN + (c - 0.04) * 0.42) * smoothstep(-0.025, 0.045, c);
      let h = SEA - 9 + coast * 13.2 + detail * (2.2 + coast * 2.6);
      if (c < -0.34) h += (c + 0.34) * 26;
      if (c > -0.07) h += (c + 0.07) * 18;
      const mountainH = mMask * (4.0 + Math.pow(ridge, 1.55) * 34.0 + Math.max(0, detail) * 5.0);
      h += mountainH;
      h = Math.floor(clamp(h, 5, 71));

      const cold = temp < -0.16;
      const hot = temp > 0.135;
      const dry = moist < 0.025;
      let biome, topBlock, fillerBlock = B.DIRT, fillerDepth = 3;
      let freeze = false;

      if (h < SEA) {
        const deep = h < SEA - 5;
        biome = (c < -0.2 || h < SEA - 4) ? 'ocean' : 'shallows';
        topBlock = (deep && hash2i(wx, wz, this.seed + 5) < 0.45) ? B.GRAVEL : B.SAND;
        fillerBlock = B.SAND; fillerDepth = 3;
        freeze = temp < -0.17;
      } else if (h <= SEA + 1) {
        if (cold) { biome = 'snowy_coast'; topBlock = B.SNOW; fillerBlock = B.SNOW; fillerDepth = 2; }
        else { biome = 'beach'; topBlock = B.SAND; fillerBlock = B.SAND; fillerDepth = 3; }
      } else {
        const snowLine = 62.5 + temp * 16;
        const rockLine = 55.5 + temp * 10;
        if (h > snowLine) {
          biome = 'snowy_peaks'; topBlock = B.SNOW; fillerBlock = B.STONE; fillerDepth = 1;
        } else if (h > rockLine || (mMask > 0.72 && h > 51)) {
          biome = 'mountains';
          if (cold && h > 52) { topBlock = B.STONE; fillerBlock = B.STONE; }
          else { topBlock = cold ? B.SNOWY_GRASS : B.GRASS; fillerBlock = cold ? B.DIRT : B.STONE; }
          fillerDepth = cold && topBlock === B.SNOWY_GRASS ? 2 : (topBlock === B.STONE ? 1 : 2);
        } else if (cold) {
          if (moist > -0.015) { biome = 'taiga'; topBlock = B.SNOWY_GRASS; fillerBlock = B.DIRT; fillerDepth = 3; }
          else { biome = 'snowy_plains'; topBlock = B.SNOWY_GRASS; fillerBlock = B.DIRT; fillerDepth = 3; }
        } else if (hot && dry) {
          biome = 'desert'; topBlock = B.SAND; fillerBlock = B.SANDSTONE; fillerDepth = 4;
        } else if (moist > 0.045) {
          biome = (temp > -0.01 && variant > 0.015) ? 'birch_forest' : 'forest';
          topBlock = B.GRASS; fillerBlock = B.DIRT; fillerDepth = 3;
        } else {
          biome = 'plains'; topBlock = B.GRASS; fillerBlock = B.DIRT; fillerDepth = 3;
        }
      }

      const info = {
        wx, wz, height: h, biome, biomeName: BIOME_NAMES[biome] || biome, temp, moist,
        topBlock, fillerBlock, fillerDepth,
        water: h < SEA, freeze, mountain: mMask, continent: c
      };
      this.colCache.set(key, info);
      return info;
    }

    findInitialColumn() {
      let fallback = null;
      const preferred = ['plains', 'forest', 'birch_forest'];
      for (let ring = 0; ring <= 70; ring++) {
        const r = ring * 13;
        const steps = ring === 0 ? 1 : Math.max(10, Math.floor(r * 0.6));
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2 + ring * 1.31;
          const wx = Math.round(Math.cos(a) * r), wz = Math.round(Math.sin(a) * r);
          const info = this.getColumnInfo(wx, wz);
          if (info.height > SEA + 1 && info.height < SEA + 15 && info.topBlock === B.GRASS) {
            if (preferred.includes(info.biome)) return info;
            if (!fallback) fallback = info;
          } else if (!fallback && info.height >= SEA + 1 && info.topBlock !== B.WATER) {
            // only keep as last resort after some searching
            if (ring > 22) fallback = info;
          }
        }
        if (fallback && ring > 16) return fallback;
      }
      return fallback || this.getColumnInfo(0, 0);
    }

    refineSpawn(px, pz, radius) {
      radius = radius || 10;
      const bx = Math.floor(px), bz = Math.floor(pz);
      let best = null;
      for (let r = 0; r <= radius; r++) {
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const wx = bx + dx, wz = bz + dz;
          if (!this.getChunkAtBlock(wx, wz)) continue;
          for (let y = CH - 1; y >= 1; y--) {
            const id = this.getBlock(wx, y, wz);
            if (id === 0 || !BLOCKS[id].solid) continue;
            if (id === B.OAK_LEAVES || id === B.BIRCH_LEAVES || id === B.SPRUCE_LEAVES || id === B.OAK_LOG || id === B.BIRCH_LOG || id === B.SPRUCE_LOG || id === B.CACTUS) break;
            const up1 = this.getBlock(wx, y + 1, wz), up2 = this.getBlock(wx, y + 2, wz);
            if (!BLOCKS[up1].solid && !BLOCKS[up2].solid && y > SEA) {
              return { x: wx + 0.5, y: y + 1.001, z: wz + 0.5, info: this.getColumnInfo(wx, wz) };
            }
            break;
          }
        }
        if (r >= 2 && best) break;
      }
      const info = this.getColumnInfo(bx, bz);
      return { x: bx + 0.5, y: info.height + 1.001, z: bz + 0.5, info };
    }

    // ---------------- chunk generation ----------------
    ensureChunk(cx, cz) {
      const key = ckey(cx, cz);
      let ch = this.chunks.get(key);
      if (ch) return ch;
      ch = this.generateChunk(cx, cz);
      return ch;
    }

    _ensureNeighborChunks(cx, cz) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        this.ensureChunk(cx + dx, cz + dz);
      }
    }

    generateChunk(cx, cz) {
      const t0 = performance.now();
      const key = ckey(cx, cz);
      const wx0 = cx * CS, wz0 = cz * CS;
      const blocks = new Uint8Array(CS * CS * CH);
      const chunk = {
        cx, cz, key, wx0, wz0, blocks, heightMap: new Uint8Array(CS * CS),
        generated: true, meshed: false, dirty: true, meshes: []
      };
      this.chunks.set(key, chunk);
      const seed = this.seed;

      const infos = new Array(256);
      // Base terrain
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const wx = wx0 + lx, wz = wz0 + lz;
          const info = this.getColumnInfo(wx, wz);
          const col = lx + (lz << SHIFT);
          infos[col] = info;
          const h = info.height;
          blocks[col] = B.BEDROCK;
          for (let y = 1; y <= h; y++) blocks[col + (y << 8)] = B.STONE;
          for (let y = 1; y <= 2; y++) {
            if (hash3i(wx, y, wz, seed + 31) < (y === 1 ? 0.7 : 0.35)) blocks[col + (y << 8)] = B.BEDROCK;
          }
          for (let d = 0; d < info.fillerDepth; d++) {
            const y = h - d;
            if (y <= 2) break;
            blocks[col + (y << 8)] = d === 0 ? info.topBlock : info.fillerBlock;
          }
          if (info.water) {
            for (let y = h + 1; y <= SEA; y++) blocks[col + (y << 8)] = B.WATER;
            if (info.freeze) blocks[col + (SEA << 8)] = B.ICE;
          }
        }
      }

      // Caves
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const col = lx + (lz << SHIFT);
          const info = infos[col];
          const maxY = Math.min(info.height - 5, CH - 4);
          if (maxY < 4) continue;
          const wx = wx0 + lx, wz = wz0 + lz;
          for (let y = 4; y <= maxY; y++) {
            const idx = col + (y << 8);
            const id = blocks[idx];
            if (id === 0 || id === B.BEDROCK || id === B.WATER) continue;
            const n1 = this.nCaveA.noise3(wx * 0.038, y * 0.06, wz * 0.038);
            const n2 = this.nCaveB.noise3(wx * 0.038 + 31.7, y * 0.06 - 17.2, wz * 0.038 + 11.5);
            let carve = (n1 * n1 + n2 * n2) < 0.0065;
            if (!carve && y < 31) {
              const n3 = this.nCaveC.noise3(wx * 0.018 + 7.7, y * 0.03, wz * 0.018 - 4.2);
              if (n3 > 0.68) carve = true;
            }
            if (carve) blocks[idx] = 0;
          }
        }
      }

      // Ores (replace stone only)
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const col = lx + (lz << SHIFT);
          const info = infos[col];
          const maxY = Math.min(info.height - 3, 64);
          const wx = wx0 + lx, wz = wz0 + lz;
          for (let y = 3; y <= maxY; y++) {
            const idx = col + (y << 8);
            if (blocks[idx] !== B.STONE) continue;
            const n = this.nOre.noise3(wx * 0.173 + 5.2, y * 0.22 + 1.7, wz * 0.173 - 3.4);
            if (n > 0.74) {
              if (y <= 14 && n > 0.93) blocks[idx] = B.DIAMOND_ORE;
              else if (y <= 27 && n > 0.875) blocks[idx] = B.GOLD_ORE;
              else if (y <= 44 && n > 0.80) blocks[idx] = B.IRON_ORE;
              else if (y <= 62) blocks[idx] = B.COAL_ORE;
            }
          }
        }
      }

      // Surface decoration (plants)
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const col = lx + (lz << SHIFT);
          const info = infos[col];
          const wx = wx0 + lx, wz = wz0 + lz;
          let y = info.height + 1;
          if (y >= CH - 2) continue;
          const cur = blocks[col + (y << 8)];
          if (cur !== 0) continue;
          if (info.topBlock === B.GRASS && info.water === false) {
            const r1 = hash2i(wx, wz, seed + 501);
            const r2 = hash2i(wx, wz, seed + 777);
            const r3 = hash2i(wx, wz, seed + 888);
            let grassChance = 0.14, flowerChance = 0.022;
            if (info.biome === 'forest') { grassChance = 0.07; flowerChance = 0.012; }
            else if (info.biome === 'birch_forest') { grassChance = 0.085; flowerChance = 0.02; }
            else if (info.biome === 'mountains') { grassChance = 0.05; flowerChance = 0.012; }
            if (r1 < grassChance) blocks[col + (y << 8)] = B.TALL_GRASS;
            else if (r1 < grassChance + flowerChance) {
              blocks[col + (y << 8)] = r2 < 0.36 ? B.RED_FLOWER : r2 < 0.72 ? B.YELLOW_FLOWER : B.BLUE_FLOWER;
            } else if (r3 < 0.0016) blocks[col + (y << 8)] = B.PUMPKIN;
          } else if (info.topBlock === B.SAND && info.height > SEA) {
            if (hash2i(wx, wz, seed + 611) < 0.012) blocks[col + (y << 8)] = B.DEAD_BUSH;
          }
        }
      }

      // Cacti in desert
      for (let lz = 0; lz < CS; lz++) {
        for (let lx = 0; lx < CS; lx++) {
          const col = lx + (lz << SHIFT);
          const info = infos[col];
          if (info.biome !== 'desert' || info.topBlock !== B.SAND) continue;
          const wx = wx0 + lx, wz = wz0 + lz;
          if (hash2i(wx, wz, seed + 2222) > 0.013) continue;
          const ch = 2 + Math.floor(hash2i(wx, wz, seed + 2223) * 3);
          for (let i = 0; i < ch; i++) {
            const y = info.height + 1 + i;
            if (y >= CH - 1) break;
            blocks[col + (y << 8)] = B.CACTUS;
          }
        }
      }

      // Trees (with margin so canopies cross chunk borders seamlessly)
      for (let dz = -3; dz <= CS + 2; dz++) {
        for (let dx = -3; dx <= CS + 2; dx++) {
          const wx = wx0 + dx, wz = wz0 + dz;
          let info;
          if (dx >= 0 && dx < CS && dz >= 0 && dz < CS) info = infos[dx + (dz << SHIFT)];
          else info = this.getColumnInfo(wx, wz);
          let density = 0;
          switch (info.biome) {
            case 'forest': density = 0.024; break;
            case 'birch_forest': density = 0.025; break;
            case 'taiga': density = 0.028; break;
            case 'plains': density = 0.0032; break;
            case 'snowy_plains': density = 0.0022; break;
            case 'mountains': density = info.height < 56 ? 0.0065 : 0; break;
            default: density = 0;
          }
          if (density <= 0) continue;
          if (hash2i(wx, wz, seed + 1234) > density) continue;
          if (info.height <= SEA + 1 || info.height > 58) continue;
          if (info.topBlock !== B.GRASS && info.topBlock !== B.SNOWY_GRASS) continue;
          const hv = hash2i(wx, wz, seed + 4321);
          let type;
          if (info.biome === 'taiga' || info.biome === 'snowy_plains') type = 'spruce';
          else if (info.biome === 'mountains') type = hv < 0.68 ? 'spruce' : 'oak';
          else if (info.biome === 'birch_forest') type = hv < 0.86 ? 'birch' : 'oak';
          else if (info.biome === 'forest') type = hv < 0.84 ? 'oak' : 'birch';
          else type = 'oak';
          this._placeTree(chunk, wx, wz, info, type);
        }
      }

      // Apply edits
      const em = this.editChunks.get(key);
      if (em) { for (const [idx, id] of em) blocks[idx] = id; }

      // Height map (top opaque block per column)
      for (let col = 0; col < 256; col++) {
        let top = 0;
        for (let y = CH - 1; y >= 0; y--) {
          if (BLOCKS[blocks[col + (y << 8)]].opaque) { top = y; break; }
        }
        chunk.heightMap[col] = top;
      }
      chunk.dirty = true;
      this.stats.generated++;
      this.stats.genMs += performance.now() - t0;
      return chunk;
    }

    _placeTree(chunk, wx, wz, info, type) {
      const seed = this.seed;
      const rng = mulberry32((hash2i(wx, wz, seed + 9091) * 4294967296) >>> 0);
      const baseY = info.height + 1;
      let trunkH, logId, leafId, shape;
      if (type === 'oak') { trunkH = 4 + Math.floor(rng() * 3); logId = B.OAK_LOG; leafId = B.OAK_LEAVES; shape = 'oak'; }
      else if (type === 'birch') { trunkH = 5 + Math.floor(rng() * 3); logId = B.BIRCH_LOG; leafId = B.BIRCH_LEAVES; shape = 'birch'; }
      else { trunkH = 6 + Math.floor(rng() * 4); logId = B.SPRUCE_LOG; leafId = B.SPRUCE_LEAVES; shape = 'spruce'; }
      const lx0 = wx - chunk.wx0, lz0 = wz - chunk.wz0;
      const putLog = (x, y, z, id) => {
        const lx = x - chunk.wx0, lz = z - chunk.wz0;
        if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y < 1 || y >= CH) return;
        chunk.blocks[lx + (lz << SHIFT) + (y << 8)] = id;
      };
      const putLeaf = (x, y, z, id) => {
        const lx = x - chunk.wx0, lz = z - chunk.wz0;
        if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y < 1 || y >= CH) return;
        const idx = lx + (lz << SHIFT) + (y << 8);
        const cur = chunk.blocks[idx];
        if (cur === 0 || BLOCKS[cur].render === 'cross' || BLOCKS[cur].key === 'air') chunk.blocks[idx] = id;
      };
      const topY = baseY + trunkH - 1;
      for (let i = 0; i < trunkH; i++) putLog(wx, baseY + i, wz, logId);

      if (shape === 'oak' || shape === 'birch') {
        const layers = shape === 'oak'
          ? [{ dy: -2, r: 2, trim: 0.5 }, { dy: -1, r: 2, trim: 0.4 }, { dy: 0, r: 1, trim: 0.32 }, { dy: 1, r: 1, trim: 1 }]
          : [{ dy: -2, r: 2, trim: 0.55 }, { dy: -1, r: 2, trim: 0.35 }, { dy: 0, r: 1, trim: 0.5 }, { dy: 1, r: 1, trim: 1 }];
        for (const layer of layers) {
          const yy = topY + layer.dy;
          for (let dz = -layer.r; dz <= layer.r; dz++) {
            for (let dx = -layer.r; dx <= layer.r; dx++) {
              const corner = Math.abs(dx) === layer.r && Math.abs(dz) === layer.r;
              let skip = false;
              if (corner) skip = rng() < layer.trim;
              if (!skip) putLeaf(wx + dx, yy, wz + dz, leafId);
            }
          }
        }
        if (rng() < 0.55) putLeaf(wx, topY + 2, wz, leafId);
      } else {
        const radii = [0, 1, 1, 2, 1, 2, 1, 2];
        let k = 0;
        for (let yy = topY + 1; yy >= baseY + 2; yy--, k++) {
          const r = radii[Math.min(k, radii.length - 1)];
          if (r === 0) { putLeaf(wx, yy, wz, leafId); continue; }
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const corner = Math.abs(dx) === r && Math.abs(dz) === r;
              let skip = false;
              if (corner) skip = rng() < (r === 2 ? 0.72 : 0.96);
              if (!skip) putLeaf(wx + dx, yy, wz + dz, leafId);
            }
          }
        }
        putLeaf(wx, topY + 2, wz, leafId);
      }
    }

    // ---------------- block access ----------------
    getChunkAtBlock(wx, wz) {
      return this.chunks.get(ckey(wx >> SHIFT, wz >> SHIFT)) || null;
    }

    getBlock(wx, wy, wz) {
      if (wy < 0) return B.BEDROCK;
      if (wy >= CH) return 0;
      const ch = this.chunks.get(ckey(wx >> SHIFT, wz >> SHIFT));
      if (!ch) return 0;
      return ch.blocks[(wx & MASK) + ((wz & MASK) << SHIFT) + (wy << 8)];
    }

    isLoaded(wx, wz) {
      return this.chunks.has(ckey(wx >> SHIFT, wz >> SHIFT));
    }

    getTopOpaque(wx, wz) {
      const ch = this.chunks.get(ckey(wx >> SHIFT, wz >> SHIFT));
      if (!ch) return -1;
      return ch.heightMap[(wx & MASK) + ((wz & MASK) << SHIFT)];
    }

    _recalcColumnHeight(ch, lx, lz) {
      const col = lx + (lz << SHIFT);
      let top = 0;
      for (let y = CH - 1; y >= 0; y--) {
        if (BLOCKS[ch.blocks[col + (y << 8)]].opaque) { top = y; break; }
      }
      ch.heightMap[col] = top;
    }

    setBlock(wx, wy, wz, id, opts) {
      opts = opts || {};
      if (wy < 1 || wy >= CH) return false;
      wx |= 0; wy |= 0; wz |= 0;
      const cx = wx >> SHIFT, cz = wz >> SHIFT;
      let ch = this.chunks.get(ckey(cx, cz));
      if (!ch) ch = this.ensureChunk(cx, cz);
      const lx = wx & MASK, lz = wz & MASK;
      const idx = lx + (lz << SHIFT) + (wy << 8);
      const old = ch.blocks[idx];
      if (old === id) return false;
      ch.blocks[idx] = id;
      const record = opts.record !== false;
      if (record) this._recordEdit(wx, wy, wz, id);

      const key = wx + ',' + wy + ',' + wz;
      if (old === B.TORCH) this.torches.delete(key);
      if (id === B.TORCH) this.torches.set(key, { x: wx, y: wy, z: wz });

      // pop off unsupported blocks above when removing
      if (id === 0 && wy + 1 < CH) {
        const upIdx = idx + 256;
        const upId = ch.blocks[upIdx];
        if (upId && BLOCKS[upId].needsSupport) {
          this.setBlock(wx, wy + 1, wz, 0, { record, remesh: false });
        }
      }

      this._recalcColumnHeight(ch, lx, lz);

      const xs = [cx]; if (lx === 0) xs.push(cx - 1); if (lx === 15) xs.push(cx + 1);
      const zs = [cz]; if (lz === 0) zs.push(cz - 1); if (lz === 15) zs.push(cz + 1);
      for (const ax of xs) for (const az of zs) {
        const c = this.chunks.get(ckey(ax, az));
        if (c) c.dirty = true;
      }
      if (opts.remesh !== false) this.flushDirty();
      return true;
    }

    _recordEdit(wx, wy, wz, id) {
      const key = wx + ',' + wy + ',' + wz;
      this.edits.set(key, id);
      const cx = wx >> SHIFT, cz = wz >> SHIFT;
      const ck = ckey(cx, cz);
      let m = this.editChunks.get(ck);
      if (!m) { m = new Map(); this.editChunks.set(ck, m); }
      m.set((wx & MASK) + ((wz & MASK) << SHIFT) + (wy << 8), id);
    }

    setEdits(arr) {
      this.edits.clear(); this.editChunks.clear(); this.torches.clear();
      if (!Array.isArray(arr)) return;
      for (const e of arr) {
        if (!e || e.length < 4) continue;
        const x = e[0] | 0, y = e[1] | 0, z = e[2] | 0, id = e[3] | 0;
        if (y < 0 || y >= CH) continue;
        this._recordEdit(x, y, z, id);
        if (id === B.TORCH) this.torches.set(x + ',' + y + ',' + z, { x, y, z });
      }
    }

    serializeEdits() {
      const out = [];
      for (const [key, id] of this.edits) {
        const p = key.split(',');
        out.push([parseInt(p[0], 10), parseInt(p[1], 10), parseInt(p[2], 10), id]);
      }
      return out;
    }

    loadFurnaces(arr) {
      this.furnaces.clear();
      if (!Array.isArray(arr)) return;
      for (const f of arr) {
        if (!f) continue;
        const key = f.x + ',' + f.y + ',' + f.z;
        this.furnaces.set(key, {
          x: f.x, y: f.y, z: f.z,
          input: f.input || null, fuel: f.fuel || null, output: f.output || null,
          burn: f.burn || 0, burnMax: f.burnMax || 0, cook: f.cook || 0
        });
      }
    }

    serializeFurnaces() {
      const out = [];
      for (const f of this.furnaces.values()) {
        out.push({ x: f.x, y: f.y, z: f.z, input: f.input, fuel: f.fuel, output: f.output, burn: f.burn, burnMax: f.burnMax, cook: f.cook });
      }
      return out;
    }

    getFurnace(wx, wy, wz, create) {
      const key = wx + ',' + wy + ',' + wz;
      let f = this.furnaces.get(key);
      if (!f && create) {
        f = { x: wx, y: wy, z: wz, input: null, fuel: null, output: null, burn: 0, burnMax: 0, cook: 0 };
        this.furnaces.set(key, f);
      }
      return f || null;
    }

    deleteFurnace(wx, wy, wz) { this.furnaces.delete(wx + ',' + wy + ',' + wz); }

    getNearestTorches(pos, count) {
      const arr = [];
      for (const t of this.torches.values()) {
        const dx = t.x + 0.5 - pos.x, dy = t.y + 0.75 - pos.y, dz = t.z + 0.5 - pos.z;
        arr.push({ t, d: dx * dx + dy * dy + dz * dz });
      }
      arr.sort((a, b) => a.d - b.d);
      return arr.slice(0, count || 6).map(a => a.t);
    }

    hasTorchNear(wx, wz, radius) {
      const r2 = radius * radius;
      for (const t of this.torches.values()) {
        const dx = t.x - wx, dz = t.z - wz;
        if (dx * dx + dz * dz <= r2) return true;
      }
      return false;
    }

    // ---------------- raycast (voxel DDA) ----------------
    raycast(origin, dir, maxDist) {
      maxDist = maxDist || 6;
      let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
      const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
      const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
      const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
      const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
      const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
      const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;
      let tMaxX = stepX > 0 ? (x + 1 - origin.x) * tDeltaX : stepX < 0 ? (origin.x - x) * tDeltaX : Infinity;
      let tMaxY = stepY > 0 ? (y + 1 - origin.y) * tDeltaY : stepY < 0 ? (origin.y - y) * tDeltaY : Infinity;
      let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) * tDeltaZ : stepZ < 0 ? (origin.z - z) * tDeltaZ : Infinity;
      let nx = 0, ny = 0, nz = 0, t = 0;
      for (let i = 0; i < 180; i++) {
        if (y >= 0 && y < CH) {
          const id = this.getBlock(x, y, z);
          if (id !== 0 && id !== B.WATER) {
            return { x, y, z, id, nx, ny, nz, dist: t };
          }
        }
        if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
          if (tMaxX > maxDist) break;
          t = tMaxX; x += stepX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
        } else if (tMaxY <= tMaxZ) {
          if (tMaxY > maxDist) break;
          t = tMaxY; y += stepY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
        } else {
          if (!isFinite(tMaxZ) || tMaxZ > maxDist) break;
          t = tMaxZ; z += stepZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
        }
      }
      return null;
    }

    // ---------------- chunk mesh builder ----------------
    _disposeChunkMeshes(ch) {
      for (const m of ch.meshes) {
        this.group.remove(m);
        if (m.geometry) m.geometry.dispose();
      }
      ch.meshes = [];
      ch.meshed = false;
    }

    flushDirty() {
      const rd = this.renderDistance;
      for (const ch of this.chunks.values()) {
        if (!ch.dirty || !ch.generated) continue;
        const dx = ch.cx - this.centerCX, dz = ch.cz - this.centerCZ;
        const d2 = dx * dx + dz * dz;
        if (!ch.meshed && d2 > (rd + 0.75) * (rd + 0.75)) continue;
        this.buildMesh(ch, true);
      }
    }

    buildMesh(ch, force) {
      if (!ch || !ch.generated) return;
      if (ch.meshed && !force && !ch.dirty) return;
      const t0 = performance.now();
      const cx = ch.cx, cz = ch.cz, wx0 = ch.wx0, wz0 = ch.wz0;
      this._ensureNeighborChunks(cx, cz);

      const nb = this._nbCache || (this._nbCache = new Array(9));
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        nb[(dz + 1) * 3 + (dx + 1)] = this.chunks.get(ckey(cx + dx, cz + dz));
      }
      const getW = (wx, wy, wz) => {
        if (wy < 0 || wy >= CH) return 0;
        const dxx = (wx >> SHIFT) - cx, dzz = (wz >> SHIFT) - cz;
        let c;
        if (dxx >= -1 && dxx <= 1 && dzz >= -1 && dzz <= 1) c = nb[(dzz + 1) * 3 + (dxx + 1)];
        else c = this.chunks.get(ckey(wx >> SHIFT, wz >> SHIFT));
        if (!c) return 0;
        return c.blocks[(wx & MASK) + ((wz & MASK) << SHIFT) + (wy << 8)];
      };
      const getTop = (wx, wz) => {
        const dxx = (wx >> SHIFT) - cx, dzz = (wz >> SHIFT) - cz;
        let c;
        if (dxx >= -1 && dxx <= 1 && dzz >= -1 && dzz <= 1) c = nb[(dzz + 1) * 3 + (dxx + 1)];
        else c = this.chunks.get(ckey(wx >> SHIFT, wz >> SHIFT));
        if (!c) return 0;
        return c.heightMap[(wx & MASK) + ((wz & MASK) << SHIFT)];
      };
      const isOpaque = (id) => BLOCKS[id].opaque;
      const skyLight = (ax, ay, az) => {
        const top = getTop(ax, az);
        const depth = top - ay;
        if (top <= 0 || depth <= 0) return 1.0;
        return Math.max(0.45, 0.82 - depth * 0.035);
      };
      const tileRect = (tile) => this.atlas.tileUV[tile];
      const atlas = this.atlas;

      const solidB = new Builder(), glassB = new Builder(), waterB = new Builder();
      const blocks = ch.blocks;

      for (let y = 0; y < CH; y++) {
        for (let lz = 0; lz < CS; lz++) {
          for (let lx = 0; lx < CS; lx++) {
            const id = blocks[lx + (lz << SHIFT) + (y << 8)];
            if (id === 0) continue;
            const block = BLOCKS[id];
            const wx = wx0 + lx, wz = wz0 + lz;
            const render = block.render;

            if (render === 'cross') {
              const jx = (hash2i(wx, wz, 771) - 0.5) * 0.14, jz = (hash2i(wx, wz, 772) - 0.5) * 0.14;
              const bright = Math.min(1.05, skyLight(wx, y, wz));
              const c = [bright, bright, bright];
              const r = tileRect(VH.Textures.tileForBlock(block, 'side'));
              const uv = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
              const inset = 0.13;
              const x0 = lx + inset + jx, x1 = lx + 1 - inset + jx;
              const z0 = lz + inset + jz, z1 = lz + 1 - inset + jz;
              const hgt = 1.0;
              const planes = [
                [[x0, y, z0], [x1, y, z1], [x1, y + hgt, z1], [x0, y + hgt, z0]],
                [[x1, y, z0], [x0, y, z1], [x0, y + hgt, z1], [x1, y + hgt, z0]]
              ];
              for (const p of planes) {
                solidB.quad(p, [0, 1, 0], uv, [c, c, c, c], false);
                solidB.quad([p[0], p[3], p[2], p[1]], [0, 1, 0], [uv[0], uv[3], uv[2], uv[1]], [c, c, c, c], false);
              }
              continue;
            }

            if (render === 'water') {
              const above = getW(wx, y + 1, wz);
              const topH = above === B.WATER ? 1.0 : 0.88;
              const canTop = above !== B.WATER && !isOpaque(above);
              const cTop = [0.96, 0.98, 1.0], cSide = [0.82, 0.86, 0.9];
              const rw = tileRect('water');
              const uvW = [[rw.u0, rw.v0], [rw.u1, rw.v0], [rw.u1, rw.v1], [rw.u0, rw.v1]];
              if (canTop) {
                const v = [[lx, y + topH, lz + 1], [lx + 1, y + topH, lz + 1], [lx + 1, y + topH, lz], [lx, y + topH, lz]];
                waterB.quad(v, [0, 1, 0], uvW, [cTop, cTop, cTop, cTop], false);
              }
              // sides
              for (let fi = 0; fi < 6; fi++) {
                if (fi === 2 || fi === 3) continue;
                const f = FACES[fi];
                const nid = getW(wx + f.dir[0], y + f.dir[1], wz + f.dir[2]);
                if (nid === B.WATER || isOpaque(nid)) continue;
                const vs = f.corners.map(c => [lx + c[0], y + c[1] * topH, lz + c[2]]);
                waterB.quad(vs, f.dir, uvW, [cSide, cSide, cSide, cSide], false);
              }
              // bottom (rare)
              const below = getW(wx, y - 1, wz);
              if (below !== B.WATER && !isOpaque(below)) {
                const cb = [0.65, 0.72, 0.8];
                const v = [[lx, y, lz], [lx + 1, y, lz], [lx + 1, y, lz + 1], [lx, y, lz + 1]];
                waterB.quad(v, [0, -1, 0], uvW, [cb, cb, cb, cb], false);
              }
              continue;
            }

            if (render === 'glass') {
              const top = getTop(wx, wz);
              const depth = top - y;
              const lit = depth > 0 ? Math.max(0.45, 0.82 - depth * 0.035) : 1.0;
              const br = 0.94 * lit;
              const cg = [br, br, br];
              for (const f of FACES) {
                const nid = getW(wx + f.dir[0], y + f.dir[1], wz + f.dir[2]);
                if (isOpaque(nid) || nid === B.GLASS) continue;
                const tile = VH.Textures.tileForBlock(block, f.face);
                const r = tileRect(tile);
                const vs = f.corners.map(c => [lx + c[0], y + c[1], lz + c[2]]);
                const uv = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
                glassB.quad(vs, f.dir, uv, [cg, cg, cg, cg], false);
              }
              continue;
            }

            // opaque cubes & cutout leaves
            const isLeaves = render === 'leaves';
            for (const f of FACES) {
              const nid = getW(wx + f.dir[0], y + f.dir[1], wz + f.dir[2]);
              if (isOpaque(nid)) continue;
              if (isLeaves && nid === id) continue;
              const tile = VH.Textures.tileForBlock(block, f.face);
              const r = tileRect(tile);
              const uv = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
              const ax = wx + f.dir[0], ay = y + f.dir[1], az = wz + f.dir[2];
              const depthLight = skyLight(ax, ay, az);
              const baseShade = f.shade * depthLight;
              const ao = [3, 3, 3, 3];
              if (!isLeaves) {
                for (let vi = 0; vi < 4; vi++) {
                  const c = f.corners[vi];
                  const a0 = f.axes[0], a1 = f.axes[1];
                  const s0 = c[a0] === 1 ? 1 : -1, s1 = c[a1] === 1 ? 1 : -1;
                  const o0 = [0, 0, 0], o1 = [0, 0, 0];
                  o0[a0] = s0; o1[a1] = s1;
                  const s1Occ = isOpaque(getW(ax + o0[0], ay + o0[1], az + o0[2]));
                  const s2Occ = isOpaque(getW(ax + o1[0], ay + o1[1], az + o1[2]));
                  const cOcc = isOpaque(getW(ax + o0[0] + o1[0], ay + o0[1] + o1[1], az + o0[2] + o1[2]));
                  ao[vi] = (s1Occ && s2Occ) ? 0 : 3 - ((s1Occ ? 1 : 0) + (s2Occ ? 1 : 0) + (cOcc ? 1 : 0));
                }
              }
              const colors = ao.map(a => { const b = baseShade * AO_LEVELS[a]; return [b, b, b]; });
              const vs = f.corners.map(c => [lx + c[0], y + c[1], lz + c[2]]);
              const flip = (ao[0] + ao[2]) < (ao[1] + ao[3]);
              solidB.quad(vs, f.dir, uv, colors, flip);
            }
          }
        }
      }

      // Replace old meshes
      this._disposeChunkMeshes(ch);
      const addMesh = (builder, material, castShadow, receiveShadow, renderOrder) => {
        if (builder.empty) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(builder.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(builder.norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(builder.uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(builder.col, 3));
        geo.setIndex(builder.idx);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, material);
        mesh.position.set(wx0, 0, wz0);
        mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
        mesh.renderOrder = renderOrder || 0;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        mesh.frustumCulled = true;
        this.group.add(mesh);
        ch.meshes.push(mesh);
      };
      addMesh(solidB, this.matOpaque, true, true, 0);
      addMesh(glassB, this.matGlass, false, true, 1);
      addMesh(waterB, this.matWater, false, true, 2);
      ch.meshed = true; ch.dirty = false;
      this.stats.meshed++;
      this.stats.meshMs += performance.now() - t0;
      return ch;
    }

    // ---------------- streaming ----------------
    _rebuildGenQueue() {
      const rd = this.renderDistance;
      const lim = rd + 0.3;
      const maxR = Math.ceil(rd);
      const q = [];
      const cx = this.centerCX, cz = this.centerCZ;
      for (let dz = -maxR; dz <= maxR; dz++) {
        for (let dx = -maxR; dx <= maxR; dx++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > lim * lim) continue;
          if (this.chunks.has(ckey(cx + dx, cz + dz))) continue;
          q.push({ cx: cx + dx, cz: cz + dz, d2 });
        }
      }
      q.sort((a, b) => a.d2 - b.d2);
      this.genQueue = q;
    }

    update(px, pz, dt) {
      this.time += dt || 0;
      this.waterUniforms.uTime.value = this.time;
      const cx = Math.floor(px / CS), cz = Math.floor(pz / CS);
      if (cx !== this.centerCX || cz !== this.centerCZ || this._queueDirty) {
        this.centerCX = cx; this.centerCZ = cz; this._queueDirty = false;
        this._rebuildGenQueue();
        // prune very distant chunks
        const limit = this.renderDistance + 2;
        for (const [key, ch] of Array.from(this.chunks)) {
          const dx = Math.abs(ch.cx - cx), dz = Math.abs(ch.cz - cz);
          if (dx > limit || dz > limit) {
            this._disposeChunkMeshes(ch);
            this.chunks.delete(key);
          }
        }
      }
      // Generation budget
      const t0 = performance.now();
      let genCount = 0;
      while (this.genQueue.length && performance.now() - t0 < 4.5 && genCount < 2) {
        const item = this.genQueue.shift();
        if (!this.chunks.has(ckey(item.cx, item.cz))) {
          this.generateChunk(item.cx, item.cz);
          genCount++;
        }
      }
      // Meshing budget
      const t1 = performance.now();
      const budget = 6.5;
      let meshCount = 0;
      while (performance.now() - t1 < budget && meshCount < 4) {
        let best = null, bestD = Infinity;
        for (const ch of this.chunks.values()) {
          if (!ch.dirty || !ch.generated) continue;
          const dx = ch.cx - cx, dz = ch.cz - cz;
          const d2 = dx * dx + dz * dz;
          if (!ch.meshed && d2 > (this.renderDistance + 0.55) * (this.renderDistance + 0.55)) {
            // outer neighbor ring: never needs a mesh
            ch.dirty = false; continue;
          }
          if (d2 < bestD) { bestD = d2; best = ch; }
        }
        if (!best) break;
        this.buildMesh(best, true);
        meshCount++;
      }
    }

    async ensureArea(px, pz, radius, onProgress) {
      const ccx = Math.floor(px / CS), ccz = Math.floor(pz / CS);
      const lim = radius + 0.3;
      const list = [];
      const maxR = Math.ceil(radius);
      for (let dz = -maxR; dz <= maxR; dz++) for (let dx = -maxR; dx <= maxR; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 <= lim * lim) list.push({ cx: ccx + dx, cz: ccz + dz, d2 });
      }
      list.sort((a, b) => a.d2 - b.d2);
      const total = list.length;
      let i = 0;
      while (i < total) {
        const t0 = performance.now();
        while (i < total && performance.now() - t0 < 14) {
          const item = list[i++];
          const ch = this.ensureChunk(item.cx, item.cz);
          if (ch) this.buildMesh(ch, true);
          if (onProgress) onProgress(i / total);
        }
        await new Promise(r => setTimeout(r, 0));
      }
      this.centerCX = ccx; this.centerCZ = ccz; this._queueDirty = true;
      return total;
    }
  }

  VH.World = World;
})();
