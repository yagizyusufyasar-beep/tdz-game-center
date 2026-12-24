/* ÇELİK UFUK — büyük harita üretimi ve kabartma (bake) */
(function () {
  'use strict';

  let W = 6000;
  let H = 6000;
  const BASE_W = 6000;
  const ZONE_R = 300;
  const MapGen = {};

  function seeded(mode) {
    if (mode === 'naval') return U.mulberry32(0x5EA10);
    if (mode === 'mixed') return U.mulberry32(0x4A17E);
    return U.mulberry32(0xA17E);
  }

  function makeIsland(cx, cy, r, rng, opts) {
    opts = opts || {};
    const pts = U.blobPoints(cx, cy, r, rng, opts.points || 24, opts.irregularity || 0.26);
    return {
      id: opts.id || ('isl_' + Math.round(cx) + '_' + Math.round(cy)),
      cx, cy, r, points: pts,
      bounds: U.polyBounds(pts),
      rock: !!opts.rock,
      village: opts.village || null
    };
  }

  function makeWaterPoly(cx, cy, r, rng, squash, rot) {
    const pts = U.blobPoints(cx, cy, r, rng, 26, 0.22);
    if (squash) {
      const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
      pts.forEach(p => {
        const dx = (p.x - cx) * squash;
        const dy = (p.y - cy) / Math.max(0.25, squash);
        p.x = cx + dx * c - dy * s;
        p.y = cy + dx * s + dy * c;
      });
    }
    return { cx, cy, r, points: pts, bounds: U.polyBounds(pts) };
  }

  const ROOF_COLORS = ['#8e5b47', '#7d5747', '#6e6d6a', '#5f6c55', '#596a78', '#856b4d'];
  const WALL_COLORS = ['#bcae91', '#b3a68c', '#9f9a8a', '#c2b79c'];

  function addBuilding(map, rng, x, y, city, island) {
    let w = city ? 24 + rng() * 34 : 14 + rng() * 14;
    let h = city ? 18 + rng() * 28 : 12 + rng() * 10;
    if (rng() < 0.12) { w *= 1.7; h *= 1.35; }
    const angle = (rng() < 0.55 ? 0 : Math.PI / 2) + (rng() - 0.5) * 0.28;
    if (island && !U.pointInPoly(x, y, island.points)) return null;
    const rr = Math.max(w, h) * 0.52;
    for (const b of map.buildings) {
      if (U.dist2(x, y, b.x, b.y) < Math.pow(rr + b.r + 5, 2)) return null;
    }
    const b = {
      x, y, w, h, angle, r: rr,
      roof: ROOF_COLORS[Math.floor(rng() * ROOF_COLORS.length)],
      wall: WALL_COLORS[Math.floor(rng() * WALL_COLORS.length)],
      kind: w > 48 ? 'block' : 'house'
    };
    map.buildings.push(b);
    return b;
  }

  function addTown(map, rng, opts) {
    const town = {
      id: opts.id, zoneId: opts.zoneId || null, name: opts.name,
      x: opts.x, y: opts.y, radius: opts.radius || 200, kind: opts.kind || 'town',
      flag: { x: opts.x + 6, y: opts.y - 4 },
      buildings: []
    };
    const count = opts.kind === 'city' ? 16 : 10;
    for (let i = 0; i < count; i++) {
      const a = rng() * U.TAU;
      const rad = (opts.radius || 200) * (0.28 + rng() * 0.62);
      const b = addBuilding(map, rng, opts.x + Math.cos(a) * rad, opts.y + Math.sin(a) * rad, opts.kind === 'city', opts.island);
      if (b) town.buildings.push(b);
    }
    map.towns.push(town);
    map.roads.push(...townRoads(rng, town));
    return town;
  }

  function townRoads(rng, town) {
    const roads = [];
    const n = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const a = rng() * U.TAU;
      const len = town.radius * (0.95 + rng() * 0.5);
      roads.push([
        { x: town.x + Math.cos(a) * 40, y: town.y + Math.sin(a) * 40 },
        { x: town.x + Math.cos(a) * len * 0.55, y: town.y + Math.sin(a) * len * 0.55 },
        { x: town.x + Math.cos(a + 0.15) * len, y: town.y + Math.sin(a + 0.15) * len }
      ]);
    }
    return roads;
  }

  function addVillage(map, rng, opts) {
    const v = {
      id: opts.id, zoneId: opts.zoneId || null, name: opts.name,
      x: opts.x, y: opts.y, radius: 78, kind: 'village',
      flag: { x: opts.x + 4, y: opts.y - 2 }, buildings: []
    };
    for (let i = 0; i < 6; i++) {
      const a = rng() * U.TAU;
      const rad = 38 + rng() * 52;
      const b = addBuilding(map, rng, v.x + Math.cos(a) * rad, v.y + Math.sin(a) * rad, false, opts.island);
      if (b) v.buildings.push(b);
    }
    map.villages.push(v);
    return v;
  }

  function addTreesOnIsland(map, rng, island, count) {
    for (let i = 0; i < count; i++) {
      const a = rng() * U.TAU;
      const rad = Math.sqrt(rng()) * island.r * 0.88;
      const x = island.cx + Math.cos(a) * rad;
      const y = island.cy + Math.sin(a) * rad;
      if (!U.pointInPoly(x, y, island.points)) continue;
      let nearTown = false;
      for (const t of map.towns) if (U.dist2(x, y, t.x, t.y) < 130 * 130) nearTown = true;
      for (const v of map.villages) if (U.dist2(x, y, v.x, v.y) < 70 * 70) nearTown = true;
      if (nearTown) continue;
      map.trees.push({ x, y, r: 6 + rng() * 9, dark: rng() < 0.45 });
    }
  }

  function addForest(map, rng, cx, cy, radius, count) {
    for (let i = 0; i < count; i++) {
      const a = rng() * U.TAU;
      const rad = Math.sqrt(rng()) * radius;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (U.pointInPoly(x, y, map.lakePoly)) continue;
      if (map.isWaterAt(x, y)) continue;
      map.trees.push({ x, y, r: 5 + rng() * 8, dark: rng() < 0.5 });
    }
  }

  function addField(map, rng, x, y, w, h, angle) {
    const colors = ['#6e7c3c', '#7d8446', '#5d6b34', '#8a8350', '#6a7038'];
    map.fields.push({
      x, y, w, h, angle: angle || 0,
      color: colors[Math.floor(rng() * colors.length)],
      furrow: rng() < 0.55
    });
  }

  function zoneTown(map, zone) {
    return map.towns.find(t => t.zoneId === zone.id) || null;
  }

  /* ------------------------------------------------------------------ */
  /* NAVAL MAP                                                          */
  /* ------------------------------------------------------------------ */
  function generateNaval(rng) {
    const map = {
      mode: 'naval', width: W, height: H,
      islands: [], lakes: [], bridges: [], towns: [], villages: [], buildings: [],
      trees: [], rocks: [], fields: [], roads: [], docks: [], zones: [], spawns: {},
      waterSpots: [], ambient: []
    };

    map.isLandAt = function (x, y) {
      for (const isl of map.islands) {
        if (x < isl.bounds.minX || x > isl.bounds.maxX || y < isl.bounds.minY || y > isl.bounds.maxY) continue;
        if (U.pointInPoly(x, y, isl.points)) return true;
      }
      return false;
    };
    map.isWaterAt = function (x, y) { return !map.isLandAt(x, y); };

    const zoneInfo = [
      { id: 'A', x: 1500, y: 3000, name: 'KARTAL LİMANI' },
      { id: 'B', x: 3000, y: 3000, name: 'MARMARA' },
      { id: 'C', x: 4500, y: 3000, name: 'DOĞU LİMANI' }
    ];

    const townIslandSpecs = [
      { cx: 1500, cy: 2130, r: 345, name: 'Kartal Limanı', city: 'city' },
      { cx: 3000, cy: 2050, r: 380, name: 'Marmara Şehri', city: 'city' },
      { cx: 4500, cy: 2130, r: 345, name: 'Doğu Limanı', city: 'city' }
    ];

    const townIslands = [];
    townIslandSpecs.forEach((s, i) => {
      const isl = makeIsland(s.cx, s.cy, s.r, rng, { id: 'town_' + i });
      isl.town = true;
      map.islands.push(isl);
      townIslands.push(isl);
      const t = addTown(map, rng, {
        id: 'town_' + i, zoneId: zoneInfo[i].id, name: s.name,
        x: s.cx, y: s.cy - 10, radius: i === 1 ? 245 : 215,
        kind: s.city, island: isl
      });
      t.zoneLink = zoneInfo[i];
    });

    const cornerSpecs = [
      { cx: 620, cy: 1040, r: 430, name: 'Kuzey Feneri' },
      { cx: 5410, cy: 1120, r: 405, name: 'Yelken Adası' },
      { cx: 650, cy: 4900, r: 440, name: 'Güney Çamlığı' },
      { cx: 5330, cy: 4790, r: 420, name: 'Fener Koyu' },
      { cx: 960, cy: 3380, r: 235, name: null },
      { cx: 5060, cy: 3560, r: 250, name: null },
      { cx: 2330, cy: 1260, r: 105, name: null, rock: true },
      { cx: 3680, cy: 1290, r: 88, name: null, rock: true },
      { cx: 2380, cy: 4720, r: 96, name: null, rock: true },
      { cx: 3820, cy: 4670, r: 112, name: null, rock: true },
      { cx: 2600, cy: 3460, r: 54, name: null, rock: true },
      { cx: 3410, cy: 3400, r: 62, name: null, rock: true },
      { cx: 1880, cy: 3370, r: 58, name: null, rock: true },
      { cx: 4120, cy: 3380, r: 65, name: null, rock: true }
    ];

    cornerSpecs.forEach((s, i) => {
      const isl = makeIsland(s.cx, s.cy, s.r, rng, {
        id: 'corner_' + i, rock: !!s.rock, points: s.rock ? 16 : 22,
        irregularity: s.rock ? 0.42 : 0.3
      });
      map.islands.push(isl);
      if (s.rock) {
        map.rocks.push({ x: s.cx, y: s.cy, r: s.r });
      } else if (s.r > 200) {
        addTreesOnIsland(map, rng, isl, Math.floor(s.r / 5));
        if (s.name) {
          const v = addVillage(map, rng, {
            id: 'vill_' + i, zoneId: null, name: s.name,
            x: s.cx + (rng() - 0.5) * s.r * 0.25,
            y: s.cy + (rng() - 0.5) * s.r * 0.25, island: isl
          });
          v.island = isl;
        }
      }
    });

    /* Zone island villages */
    const zoneVillageNames = ['Çamlık', 'Taşburun', 'Yelkenköy'];
    townIslands.forEach((isl, i) => {
      addTreesOnIsland(map, rng, isl, 65);
      const v = addVillage(map, rng, {
        id: 'zonevit_' + i, zoneId: zoneInfo[i].id, name: zoneVillageNames[i],
        x: isl.cx + (i === 1 ? -265 : 205), y: isl.cy + 105,
        island: isl
      });
      v.island = isl;
    });

    /* Docks */
    townIslands.forEach((isl, i) => {
      map.docks.push({
        x: isl.cx - 55, y: isl.cy + isl.r * 0.72,
        angle: Math.PI / 2, len: 150, width: 18
      });
      map.docks.push({
        x: isl.cx + 60, y: isl.cy + isl.r * 0.68,
        angle: Math.PI / 2 + 0.12, len: 105, width: 13
      });
    });

    /* Zones */
    zoneInfo.forEach((z, i) => {
      const town = map.towns.find(t => t.zoneId === z.id);
      map.zones.push({
        id: z.id, x: z.x, y: z.y, r: ZONE_R,
        control: 0, owner: null, contested: false, blueIn: 0, redIn: 0,
        townId: town ? town.id : null, name: z.name
      });
    });

    map.spawns = {
      blue: { x: 3000, y: 5420, angle: -Math.PI / 2 },
      red: { x: 3000, y: 560, angle: Math.PI / 2 }
    };

    /* Water glints */
    for (let i = 0; i < 1600 && map.waterSpots.length < 760; i++) {
      const x = 90 + rng() * (W - 180);
      const y = 90 + rng() * (H - 180);
      if (!map.isLandAt(x, y)) {
        map.waterSpots.push({
          x, y, len: 9 + rng() * 28, phase: rng() * U.TAU, amp: 0.35 + rng() * 0.65
        });
      }
    }

    /* Buoy ambient */
    for (let i = 0; i < 26; i++) {
      const x = 400 + rng() * 5200;
      const y = 400 + rng() * 5200;
      if (!map.isLandAt(x, y)) map.ambient.push({ type: 'buoy', x, y, phase: rng() * U.TAU });
    }

    return map;
  }

  /* ------------------------------------------------------------------ */
  /* GROUND / AIR MAP                                                   */
  /* ------------------------------------------------------------------ */
  function generateGround(rng) {
    const map = {
      mode: 'ground', width: W, height: H,
      islands: [], lakes: [], bridges: [], towns: [], villages: [], buildings: [],
      trees: [], rocks: [], fields: [], roads: [], docks: [], zones: [], spawns: {},
      waterSpots: [], ambient: [], lakePoly: null
    };

    const zoneInfo = [
      { id: 'A', x: 1500, y: 3000, name: 'KARTAL' },
      { id: 'B', x: 3000, y: 3000, name: 'MARMARA' },
      { id: 'C', x: 4500, y: 3000, name: 'DOĞU' }
    ];

    const lakeSpecs = [
      { cx: 850, cy: 4580, r: 445, squash: 1.2, rot: 0.35 },
      { cx: 5220, cy: 4470, r: 300, squash: 1.35, rot: -0.2 },
      { cx: 5010, cy: 1320, r: 245, squash: 1.1, rot: 0.7 },
      { cx: 2060, cy: 1550, r: 145, squash: 1.3, rot: 0.2 }
    ];
    lakeSpecs.forEach((l, i) => {
      const w = makeWaterPoly(l.cx, l.cy, l.r, rng, l.squash, l.rot);
      w.id = 'lake_' + i;
      map.lakes.push(w);
    });
    map.lakePoly = map.lakes[0].points;

    map.isLandAt = function () { return false; };
    map.isWaterAt = function (x, y) {
      for (const l of map.lakes) {
        if (x < l.bounds.minX || x > l.bounds.maxX || y < l.bounds.minY || y > l.bounds.maxY) continue;
        if (U.pointInPoly(x, y, l.points)) return true;
      }
      return false;
    };

    /* Towns at zones */
    zoneInfo.forEach((z, i) => {
      const t = addTown(map, rng, {
        id: 'town_' + i, zoneId: z.id, name: z.name,
        x: z.x, y: z.y, radius: i === 1 ? 250 : 215,
        kind: i === 1 ? 'city' : 'town', island: null
      });
      t.zoneLink = z;
    });

    /* Villages */
    const villageSpecs = [
      { x: 1120, y: 3450, zoneId: 'A', name: 'Çamlık' },
      { x: 3480, y: 2570, zoneId: 'B', name: 'Taşburun' },
      { x: 4900, y: 3420, zoneId: 'C', name: 'Yelkenköy' },
      { x: 2180, y: 4190, zoneId: null, name: 'Bozköy' },
      { x: 4210, y: 4320, zoneId: null, name: 'Sahilköy' },
      { x: 1680, y: 1470, zoneId: null, name: 'Kuzeytepe' },
      { x: 4550, y: 1760, zoneId: null, name: 'Fındıklı' },
      { x: 2500, y: 890, zoneId: null, name: 'Kızılçam' }
    ];
    villageSpecs.forEach((v, i) => {
      if (map.isWaterAt(v.x, v.y)) return;
      addVillage(map, rng, {
        id: 'vill_' + i, zoneId: v.zoneId, name: v.name,
        x: v.x, y: v.y, island: null
      });
    });

    /* Fields */
    for (let i = 0; i < 38; i++) {
      const x = 350 + rng() * 5300;
      const y = 350 + rng() * 5300;
      if (map.isWaterAt(x, y)) continue;
      let nearTown = false;
      for (const t of map.towns) if (U.dist2(x, y, t.x, t.y) < 330 * 330) nearTown = true;
      if (nearTown) continue;
      addField(map, rng, x, y, 70 + rng() * 130, 45 + rng() * 80, rng() * Math.PI);
    }

    /* Forests */
    const forestSpots = [
      [1850, 2050, 240], [4050, 2150, 260], [1050, 2450, 190],
      [3650, 4200, 280], [1700, 4150, 230], [2700, 1750, 190],
      [4700, 2650, 180], [2250, 4750, 210], [5450, 4200, 180],
      [1150, 1200, 220], [3800, 750, 200], [5300, 3000, 150]
    ];
    forestSpots.forEach(f => addForest(map, rng, f[0], f[1], f[2], Math.floor(f[2] / 5)));

    /* Roads: long campaign route */
    const roadSets = [
      [{ x: 3000, y: 5900 }, { x: 3000, y: 5100 }, { x: 3000, y: 3900 }, { x: 3000, y: 3000 }],
      [{ x: 3000, y: 2100 }, { x: 3000, y: 1300 }, { x: 3000, y: 650 }],
      [{ x: 3000, y: 3000 }, { x: 2350, y: 3000 }, { x: 1500, y: 3000 }, { x: 950, y: 3400 }],
      [{ x: 3000, y: 3000 }, { x: 3700, y: 3000 }, { x: 4500, y: 3000 }, { x: 5050, y: 3500 }],
      [{ x: 1500, y: 3000 }, { x: 1320, y: 2350 }, { x: 1500, y: 1600 }, { x: 2100, y: 900 }, { x: 2800, y: 780 }],
      [{ x: 4500, y: 3000 }, { x: 4700, y: 2350 }, { x: 4400, y: 1600 }, { x: 3400, y: 780 }],
      [{ x: 2150, y: 4200 }, { x: 2600, y: 3700 }, { x: 3000, y: 3300 }],
      [{ x: 4200, y: 4300 }, { x: 3800, y: 3750 }, { x: 3300, y: 3350 }],
      [{ x: 1680, y: 1470 }, { x: 980, y: 1050 }, { x: 600, y: 700 }],
      [{ x: 4550, y: 1760 }, { x: 5250, y: 1450 }, { x: 5600, y: 800 }]
    ];
    roadSets.forEach(r => map.roads.push(r));

    /* Zones */
    zoneInfo.forEach((z) => {
      const town = map.towns.find(t => t.zoneId === z.id);
      map.zones.push({
        id: z.id, x: z.x, y: z.y, r: ZONE_R,
        control: 0, owner: null, contested: false, blueIn: 0, redIn: 0,
        townId: town ? town.id : null, name: z.name
      });
    });

    map.spawns = {
      blue: { x: 3000, y: 5400, angle: -Math.PI / 2 },
      red: { x: 3000, y: 640, angle: Math.PI / 2 }
    };

    for (let i = 0; i < 900; i++) {
      const x = 80 + rng() * (W - 160);
      const y = 80 + rng() * (H - 160);
      map.ambient.push({
        type: 'dust', x, y, phase: rng() * U.TAU,
        len: 4 + rng() * 12
      });
    }

    return map;
  }

  /* ------------------------------------------------------------------ */
  /* MIXED MAP — NEHİR HATTI                                            */
  /* ------------------------------------------------------------------ */
  function generateMixed(rng) {
    /* Karma saha daha büyük: 8000 × 8000 */
    W = 8000; H = 8000;
    const S = W / BASE_W; // 4/3
    const map = {
      mode: 'mixed', width: W, height: H,
      islands: [], lakes: [], bridges: [], towns: [], villages: [], buildings: [],
      trees: [], rocks: [], fields: [], roads: [], docks: [], zones: [], spawns: {},
      waterSpots: [], ambient: [], lakePoly: null, river: null
    };

    const centerAt = (y) => S * (3000 + Math.sin((y / S - 3000) / 1050) * 170 + Math.sin((y / S) / 620) * 55);
    const halfAt = (y) => S * (430 + Math.cos((y / S - 2800) / 900) * 82);

    const left = [];
    const right = [];
    for (let y = 0; y <= H; y += 150) {
      const cx = centerAt(y);
      const hw = halfAt(y);
      left.push({ x: cx - hw, y: y });
      right.push({ x: cx + hw, y: y });
    }
    const riverPoints = left.concat(right.slice().reverse());
    map.river = {
      id: 'river', cx: 3000, cy: 3000, r: 3000,
      points: riverPoints, bounds: U.polyBounds(riverPoints)
    };
    map.lakePoly = riverPoints;

    const island = makeIsland(3000 * S, 3000 * S, 350 * S, rng, {
      id: 'isl_adakale', points: 26, irregularity: 0.1, village: 'Adakale'
    });
    island.height = 2.4;
    map.islands.push(island);

    const bridgeAt = (x, y) => {
      for (const b of map.bridges) {
        if (Math.abs(x - b.x) <= b.w * 0.5 && Math.abs(y - b.y) <= b.d * 0.5) return b;
      }
      return null;
    };

    map.bridgeAt = bridgeAt;
    map.isMixedLand = function (x, y) {
      if (bridgeAt(x, y)) return true;
      for (const isl of map.islands) {
        if (x < isl.bounds.minX || x > isl.bounds.maxX || y < isl.bounds.minY || y > isl.bounds.maxY) continue;
        if (U.pointInPoly(x, y, isl.points)) return true;
      }
      return !U.pointInPoly(x, y, map.river.points);
    };
    map.isLandAt = function (x, y) { return map.isMixedLand(x, y); };
    map.isWaterAt = function (x, y) { return !map.isMixedLand(x, y); };

    map.surfaceY = function (x, y) {
      const b = bridgeAt(x, y);
      if (b) return b.height || 1.8;
      for (const isl of map.islands) {
        if (x < isl.bounds.minX || x > isl.bounds.maxX || y < isl.bounds.minY || y > isl.bounds.maxY) continue;
        if (U.pointInPoly(x, y, isl.points)) return isl.height || 2;
      }
      return 0;
    };

    /* Nehir geçiş köprüleri: batı kıyı → ada → doğu kıyı */
    const yMid = 3000 * S;
    const westBank = centerAt(yMid) - halfAt(yMid);
    const eastBank = centerAt(yMid) + halfAt(yMid);
    map.bridges.push({ id: 'br_w', x: (westBank + (island.cx - island.r)) * 0.5, y: yMid, w: Math.abs((island.cx - island.r) - westBank) + 90 * S, d: 88 * S, angle: 0, height: 1.8 });
    map.bridges.push({ id: 'br_e', x: (eastBank + (island.cx + island.r)) * 0.5, y: yMid, w: Math.abs(eastBank - (island.cx + island.r)) + 90 * S, d: 88 * S, angle: 0, height: 1.8 });
    map.bridges.forEach(b => {
      if (!b.w || b.w < 80 * S) b.w = 120 * S;
    });

    const zoneInfo = [
      { id: 'A', x: 2340 * S, y: yMid, name: 'BATI KIYISI' },
      { id: 'B', x: 3000 * S, y: yMid, name: 'ADAKALE' },
      { id: 'C', x: 3660 * S, y: yMid, name: 'DOĞU KIYISI' }
    ];

    /* Kasabalar */
    zoneInfo.forEach((z, i) => {
      if (z.id === 'B') return;
      const t = addTown(map, rng, {
        id: 'town_' + z.id, zoneId: z.id, name: z.name,
        x: z.x, y: z.y, radius: 170 * S, kind: 'town', island: null
      });
      t.zoneLink = z;
    });
    addVillage(map, rng, {
      id: 'vill_adakale', zoneId: 'B', name: 'Adakale',
      x: 3000 * S, y: 3070 * S, island: island
    });
    addVillage(map, rng, { id: 'vill_bati', zoneId: null, name: 'Sazlık', x: 1720 * S, y: 3560 * S });
    addVillage(map, rng, { id: 'vill_dogu', zoneId: null, name: 'Kavaklı', x: 4300 * S, y: 2420 * S });

    /* İskeleler: tankı gemiye çeviren geçiş noktaları */
    const addDock = (side, y) => {
      const cx = centerAt(y);
      const hw = halfAt(y);
      const bank = side === 'west' ? cx - hw : cx + hw;
      const baseX = side === 'west' ? bank - 58 * S : bank + 58 * S;
      const len = 122 * S;
      const width = 27 * S;
      const landX = side === 'west' ? baseX - 46 * S : baseX + 46 * S;
      const shipX = side === 'west' ? bank + 155 * S : bank - 155 * S;
      map.docks.push({
        id: 'dock_' + side + '_' + Math.round(y), x: baseX, y: y,
        width: width, len: len, angle: side === 'west' ? -Math.PI / 2 : Math.PI / 2,
        side: side, land: { x: landX, y: y }, ship: { x: shipX, y: y },
        shipAngle: Math.PI / 2
      });
    };
    addDock('west', 2080 * S);
    addDock('west', 3920 * S);
    addDock('east', 2080 * S);
    addDock('east', 3920 * S);

    /* Tarlalar ve ormanlar */
    for (let i = 0; i < 34; i++) {
      const x = 260 + rng() * (W - 520);
      const y = 260 + rng() * (H - 520);
      if (map.isWaterAt(x, y)) continue;
      if (bridgeAt(x, y)) continue;
      let nearTown = false;
      for (const t of map.towns) if (U.dist2(x, y, t.x, t.y) < 280 * S * 280 * S) nearTown = true;
      if (nearTown) continue;
      addField(map, rng, x, y, (70 + rng() * 120) * S, (42 + rng() * 70) * S, rng() * Math.PI);
    }
    const forestSpots = [
      [1200, 1300, 260], [1700, 2350, 230], [900, 4000, 240], [1900, 5000, 280],
      [4300, 900, 260], [4100, 2050, 220], [5050, 3400, 250], [4300, 4700, 260],
      [2500, 4700, 200], [3480, 1250, 200]
    ].map(f => [f[0] * S, f[1] * S, f[2] * S]);
    forestSpots.forEach(f => addForest(map, rng, f[0], f[1], f[2], Math.floor(f[2] / 6)));
    addTreesOnIsland(map, rng, island, 54);

    /* Yollar: kıyı boyunca ve köprü yaklaşımlarında */
    map.roads.push([{ x: 1500, y: 5200 }, { x: 1560, y: 4700 }, { x: 1680, y: 4120 }, { x: 1850, y: 3360 }, { x: 2180, y: 3100 }, { x: 2420, y: 3000 }].map(p => ({ x: p.x * S, y: p.y * S })));
    map.roads.push([{ x: 2320, y: 2200 }, { x: 2260, y: 2500 }, { x: 2260, y: 2780 }, { x: 2340, y: 3000 }].map(p => ({ x: p.x * S, y: p.y * S })));
    map.roads.push([{ x: 4500, y: 800 }, { x: 4440, y: 1300 }, { x: 4340, y: 1880 }, { x: 4200, y: 2600 }, { x: 3880, y: 2920 }, { x: 3580, y: 3000 }].map(p => ({ x: p.x * S, y: p.y * S })));
    map.roads.push([{ x: 3600, y: 3800 }, { x: 3720, y: 3500 }, { x: 3780, y: 3240 }, { x: 3660, y: 3000 }].map(p => ({ x: p.x * S, y: p.y * S })));
    map.roads.push([{ x: 2340, y: 3000 }, { x: 2000, y: 3400 }, { x: 1750, y: 3100 }, { x: 1720, y: 3560 }].map(p => ({ x: p.x * S, y: p.y * S })));
    map.roads.push([{ x: 3660, y: 3000 }, { x: 4000, y: 2600 }, { x: 4250, y: 2860 }, { x: 4300, y: 2420 }].map(p => ({ x: p.x * S, y: p.y * S })));

    map.ambient = [];
    for (let i = 0; i < 900; i++) {
      const x = 80 + rng() * (W - 160);
      const y = 80 + rng() * (H - 160);
      if (map.isWaterAt(x, y)) continue;
      map.ambient.push({ type: 'dust', x, y, phase: rng() * U.TAU, len: 4 + rng() * 11 });
    }

    /* Bölgeler */
    zoneInfo.forEach(z => {
      map.zones.push({
        id: z.id, x: z.x, y: z.y, r: 280 * S,
        control: 0, owner: null, contested: false, blueIn: 0, redIn: 0,
        townId: z.id === 'B' ? 'vill_adakale' : 'town_' + z.id, name: z.name
      });
    });

    const blueShipX = centerAt(4880 * S);
    const redShipX = centerAt(1120 * S);
    map.spawns = {
      blue: { x: 1500 * S, y: 5200 * S, angle: -Math.PI / 2 },
      red: { x: 4500 * S, y: 800 * S, angle: Math.PI / 2 },
      blueShip: { x: blueShipX, y: 4880 * S, angle: -Math.PI / 2 },
      redShip: { x: redShipX, y: 1120 * S, angle: Math.PI / 2 }
    };

    /* Askeri üsler: piyade ordularının çıktığı noktalar */
    map.bases = [
      { id: 'base_blue', team: 'blue', x: 1200 * S, y: 4950 * S, r: 155 * S, spawn: { x: 1330 * S, y: 4820 * S } },
      { id: 'base_red', team: 'red', x: 4800 * S, y: 1050 * S, r: 155 * S, spawn: { x: 4670 * S, y: 1180 * S } }
    ];

    /* Su üstünde kalan binaları temizle */
    map.buildings = map.buildings.filter(b => !map.isWaterAt(b.x, b.y) && !bridgeAt(b.x, b.y));
    map.towns.forEach(t => { t.buildings = t.buildings.filter(b => map.buildings.indexOf(b) >= 0); });
    map.villages.forEach(v => { v.buildings = v.buildings.filter(b => map.buildings.indexOf(b) >= 0); });

    return map;
  }

  /* ------------------------------------------------------------------ */
  /* ÖZEL HARİTA (editör çıktısı) — düz arazi, yerleştirilen bölge/bina   */
  /* ------------------------------------------------------------------ */
  MapGen.generateCustom = function (spec) {
    spec = spec || {};
    const map = MapGen.generate('ground');
    const Wc = 6000, Hc = 6000;
    map.custom = true;
    map.name = spec.name || 'ÖZEL HARİTA';
    map.width = Wc; map.height = Hc;
    const roofCols = ['#8e5b47', '#7d5747', '#6e6d6a', '#5f6c55', '#596a78', '#856b4d'];
    const wallCols = ['#bcae91', '#b3a68c', '#9f9a8a', '#c2b79c'];

    const bs = Array.isArray(spec.buildings) ? spec.buildings : [];
    map.buildings = bs.map((b, i) => {
      const w = U.clamp(Number(b.w) || 46, 16, 140);
      const h = U.clamp(Number(b.h) || 46, 16, 140);
      return {
        x: U.clamp(Number(b.x) || 0, 200, Wc - 200),
        y: U.clamp(Number(b.y) || 0, 200, Hc - 200),
        w, h, angle: Number(b.angle) || 0,
        r: Math.max(w, h) * 0.52,
        roof: roofCols[i % roofCols.length],
        wall: wallCols[i % wallCols.length],
        kind: w > 48 ? 'block' : 'house'
      };
    });
    /* Binalar su içinde kalmasın: göl tanımlarını temizle (düz ova) */
    map.lakes = [];
    map.isLandAt = function () { return false; };
    map.isWaterAt = function () { return false; };
    map.canStand = function (x, y, pad) {
      if (x < 120 || y < 120 || x > Wc - 120 || y > Hc - 120) return false;
      for (const b of map.buildings) {
        if (U.dist2(x, y, b.x, b.y) < Math.pow(b.r + (pad || 0), 2)) return false;
      }
      return true;
    };

    const zs = Array.isArray(spec.zones) && spec.zones.length ? spec.zones : [
      { id: 'A', x: 1700, y: 3000 }, { id: 'B', x: 3000, y: 3000 }, { id: 'C', x: 4300, y: 3000 }
    ];
    const zr = U.clamp(Number(spec.zoneRadius) || 280, 140, 520);
    map.zones = zs.slice(0, 5).map((z, i) => ({
      id: z.id || String.fromCharCode(65 + i),
      x: U.clamp(Number(z.x) || 3000, 200, Wc - 200),
      y: U.clamp(Number(z.y) || 3000, 200, Hc - 200),
      r: z.r || zr, control: 0, owner: null, contested: false, blueIn: 0, redIn: 0,
      townId: null, name: z.name || ('BÖLGE ' + (z.id || String.fromCharCode(65 + i)))
    }));

    const sb = spec.spawnBlue || { x: 1100, y: 4800, angle: -Math.PI / 2 };
    const sr = spec.spawnRed || { x: 4900, y: 1200, angle: Math.PI / 2 };
    map.spawns = {
      blue: { x: U.clamp(Number(sb.x) || 1100, 250, Wc - 250), y: U.clamp(Number(sb.y) || 4800, 250, Hc - 250), angle: sb.angle !== undefined ? sb.angle : -Math.PI / 2 },
      red: { x: U.clamp(Number(sr.x) || 4900, 250, Wc - 250), y: U.clamp(Number(sr.y) || 1200, 250, Hc - 250), angle: sr.angle !== undefined ? sr.angle : Math.PI / 2 }
    };
    map.towns = [];
    map.villages = [];
    map.fields = [];
    map.forestSpots = [];
    map.trees = (Array.isArray(spec.trees) ? spec.trees : []).map(t => ({
      x: U.clamp(Number(t.x) || 0, 150, Wc - 150),
      y: U.clamp(Number(t.y) || 0, 150, Hc - 150),
      r: 7 + (t.s || 1) * 5, dark: Math.random() < 0.5
    }));
    map.roads = Array.isArray(spec.roads) ? spec.roads : [];
    return map;
  };

  /* ------------------------------------------------------------------ */
  MapGen.generate = function (mode) {
    W = BASE_W; H = BASE_W;
    const rng = seeded(mode);
    const map = mode === 'naval' ? generateNaval(rng) : mode === 'mixed' ? generateMixed(rng) : generateGround(rng);
    map.islandRng = rng;

    if (map.mode === 'naval') {
      map.isLandAt = function (x, y) {
        for (const isl of map.islands) {
          if (x < isl.bounds.minX || x > isl.bounds.maxX || y < isl.bounds.minY || y > isl.bounds.maxY) continue;
          if (U.pointInPoly(x, y, isl.points)) return true;
        }
        return false;
      };
      map.isWaterAt = function (x, y) { return !map.isLandAt(x, y); };
    } else if (map.mode === 'ground') {
      map.isLandAt = function () { return false; };
      map.isWaterAt = function (x, y) {
        for (const l of map.lakes) {
          if (x < l.bounds.minX || x > l.bounds.maxX || y < l.bounds.minY || y > l.bounds.maxY) continue;
          if (U.pointInPoly(x, y, l.points)) return true;
        }
        return false;
      };
    }

    map.nearLand = function (x, y, radius) {
      if (map.mode !== 'naval' && map.mode !== 'mixed') return false;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * U.TAU;
        if (map.isLandAt(x + Math.cos(a) * radius, y + Math.sin(a) * radius)) return true;
      }
      return map.isLandAt(x, y);
    };

    map.buildingAt = function (x, y) {
      for (const b of map.buildings) {
        if (U.dist2(x, y, b.x, b.y) < b.r * b.r) return b;
      }
      return null;
    };

    map.canStand = function (x, y, pad) {
      if (x < 120 || y < 120 || x > W - 120 || y > H - 120) return false;
      if (map.isWaterAt(x, y)) return false;
      if (map.isLandAt(x, y)) return false;
      for (const b of map.buildings) {
        if (U.dist2(x, y, b.x, b.y) < Math.pow(b.r + pad, 2)) return false;
      }
      return true;
    };

    return map;
  };

  /* ------------------------------------------------------------------ */
  /* BAKING — statik haritayı offscreen canvas'a çiz                     */
  /* ------------------------------------------------------------------ */

  function drawIsland(ctx, isl) {
    const pts = isl.points;
    const deep = U.scalePoly(pts, isl.cx, isl.cy, 1.15);
    const sand = U.scalePoly(pts, isl.cx, isl.cy, 1.06);

    ctx.save();
    ctx.shadowColor = 'rgba(44,154,182,0.45)';
    ctx.shadowBlur = 70;
    U.smoothClosedPath(ctx, deep);
    ctx.fillStyle = 'rgba(19,87,110,0.55)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    U.smoothClosedPath(ctx, sand);
    ctx.fillStyle = '#c6b27c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(238,224,170,0.55)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    const g = ctx.createRadialGradient(isl.cx, isl.cy, isl.r * 0.1, isl.cx, isl.cy, isl.r * 1.02);
    g.addColorStop(0, isl.rock ? '#7d7d70' : '#6e7f4d');
    g.addColorStop(0.62, isl.rock ? '#64645a' : '#55663c');
    g.addColorStop(1, isl.rock ? '#4f4f47' : '#3e4d2d');
    U.smoothClosedPath(ctx, pts);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,212,158,0.35)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (!isl.rock) {
      const rng = U.mulberry32(Math.round(isl.cx * 7 + isl.cy * 13));
      for (let i = 0; i < 20; i++) {
        const a = rng() * U.TAU;
        const rad = Math.sqrt(rng()) * isl.r * 0.8;
        const x = isl.cx + Math.cos(a) * rad;
        const y = isl.cy + Math.sin(a) * rad;
        if (!U.pointInPoly(x, y, pts)) continue;
        ctx.fillStyle = i % 2 ? 'rgba(44,60,30,0.22)' : 'rgba(132,148,92,0.12)';
        ctx.beginPath();
        ctx.ellipse(x, y, isl.r * (0.08 + rng() * 0.1), isl.r * (0.04 + rng() * 0.06), a, 0, U.TAU);
        ctx.fill();
      }
    }
  }

  function drawTree(ctx, t) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.arc(t.x + 3, t.y + 4, t.r, 0, U.TAU);
    ctx.fill();
    ctx.fillStyle = t.dark ? '#263c22' : '#3f5c30';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, U.TAU);
    ctx.fill();
    ctx.fillStyle = t.dark ? '#34502b' : '#557a3c';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.22, t.y - t.r * 0.24, t.r * 0.55, 0, U.TAU);
    ctx.fill();
  }

  function drawBuilding(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fillRect(-b.w / 2 + 5, -b.h / 2 + 6, b.w, b.h);
    ctx.fillStyle = b.wall;
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.fillStyle = b.roof;
    ctx.fillRect(-b.w / 2 + 2, -b.h / 2 + 2, b.w - 4, b.h - 4);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-b.w / 2 + 3, 0);
    ctx.lineTo(b.w / 2 - 3, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,235,190,0.35)';
    const wd = Math.max(3, b.w * 0.12);
    ctx.fillRect(-b.w * 0.25, -b.h / 2 + 4, wd, 2);
    ctx.fillRect(b.w * 0.15, -b.h / 2 + 4, wd, 2);
    ctx.restore();
  }

  function drawRoad(ctx, road, wide, color, edge) {
    if (road.length < 2) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    U.smoothOpenPath(ctx, road);
    ctx.strokeStyle = edge || 'rgba(54,48,34,0.65)';
    ctx.lineWidth = wide + 10;
    ctx.stroke();
    U.smoothOpenPath(ctx, road);
    ctx.strokeStyle = color || '#a6956d';
    ctx.lineWidth = wide;
    ctx.stroke();
    ctx.restore();
  }

  function drawDock(ctx, d) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-d.width / 2 + 5, 0, d.width, d.len);
    ctx.fillStyle = '#6d5438';
    ctx.fillRect(-d.width / 2, 0, d.width, d.len);
    ctx.fillStyle = '#9a7a50';
    for (let y = 6; y < d.len; y += 16) {
      ctx.fillRect(-d.width / 2, y, d.width, 4);
    }
    ctx.restore();
    ctx.fillStyle = '#4a6a74';
    ctx.beginPath();
    ctx.ellipse(d.x + 34, d.y + d.len + 16, 15, 6, 0.2, 0, U.TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,240,250,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawBaseCamp(ctx, x, y, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = U.rgba(color, 0.25);
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.arc(0, 0, 190, 0, U.TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    const rng = U.mulberry32(x + y);
    for (let i = 0; i < 8; i++) {
      const a = rng() * U.TAU;
      const rad = 80 + rng() * 90;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-18, -11, 38, 26);
      ctx.fillStyle = i % 3 === 0 ? '#6f7157' : '#8a8260';
      ctx.fillRect(-20, -14, 40, 26);
      ctx.strokeStyle = 'rgba(40,36,28,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-20, -2);
      ctx.lineTo(20, -2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function bakeNaval(ctx, map, rng) {
    /* Water */
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#071d29');
    bg.addColorStop(0.5, '#082330');
    bg.addColorStop(1, '#061721');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 90; i++) {
      const x = rng() * W, y = rng() * H, r = 80 + rng() * 340;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(28,74,92,0.16)');
      g.addColorStop(1, 'rgba(28,74,92,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, U.TAU);
      ctx.fill();
    }

    /* Tactical grid */
    ctx.save();
    ctx.strokeStyle = 'rgba(110,180,205,0.055)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= W; x += 500) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 500) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();

    /* Islands */
    for (const isl of map.islands) drawIsland(ctx, isl);

    /* Docks */
    for (const d of map.docks) drawDock(ctx, d);

    /* Town roads */
    ctx.save();
    for (const road of map.roads) {
      drawRoad(ctx, road, 7, 'rgba(166,148,111,0.55)', 'rgba(60,52,38,0.35)');
    }
    ctx.restore();

    /* Plazas */
    for (const town of map.towns) {
      ctx.fillStyle = 'rgba(159,144,112,0.23)';
      ctx.beginPath();
      ctx.arc(town.x, town.y, 56, 0, U.TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226,210,166,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const t of map.trees) drawTree(ctx, t);
    for (const b of map.buildings) drawBuilding(ctx, b);

    /* Town names baked */
    ctx.save();
    ctx.textAlign = 'center';
    for (const t of map.towns) {
      ctx.font = '600 34px Bahnschrift, Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(236,226,194,0.72)';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 8;
      ctx.fillText(t.name.toUpperCase(), t.x, t.y - 88);
    }
    for (const v of map.villages) {
      ctx.font = '500 22px Bahnschrift, Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(226,218,190,0.55)';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      ctx.fillText(v.name.toUpperCase(), v.x, v.y - 46);
    }
    ctx.restore();

    /* Shore foam dashes */
    ctx.save();
    ctx.strokeStyle = 'rgba(215,240,246,0.25)';
    ctx.lineWidth = 2;
    for (const isl of map.islands) {
      for (let i = 0; i < isl.points.length; i += 2) {
        const p = isl.points[i];
        const a = Math.atan2(p.y - isl.cy, p.x - isl.cx);
        if (rng() < 0.4) {
          const x = isl.cx + Math.cos(a) * isl.r * 1.12;
          const y = isl.cy + Math.sin(a) * isl.r * 1.12;
          ctx.beginPath();
          ctx.arc(x, y, 5 + rng() * 10, a - 0.4, a + 0.4);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function bakeGround(ctx, map, rng) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#414c30');
    bg.addColorStop(0.48, '#485534');
    bg.addColorStop(1, '#37412a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* Terrain noise patches */
    for (let i = 0; i < 260; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = rng() < 0.5 ? '74,86,49' : '93,99,58';
      g.addColorStop(0, `rgba(${col},0.16)`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, U.TAU);
      ctx.fill();
    }
    for (let i = 0; i < 2200; i++) {
      const x = rng() * W, y = rng() * H;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(30,40,22,0.25)' : 'rgba(132,140,80,0.16)';
      ctx.beginPath();
      ctx.arc(x, y, 1 + rng() * 3.5, 0, U.TAU);
      ctx.fill();
    }

    /* Fields */
    for (const f of map.fields) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.fillStyle = f.color;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(42,48,26,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
      if (f.furrow) {
        ctx.strokeStyle = 'rgba(44,48,26,0.28)';
        ctx.lineWidth = 1.5;
        for (let x = -f.w / 2 + 8; x < f.w / 2; x += 12) {
          ctx.beginPath();
          ctx.moveTo(x, -f.h / 2 + 4);
          ctx.lineTo(x, f.h / 2 - 4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    /* Long roads */
    for (const r of map.roads) drawRoad(ctx, r, 22, '#a2916b', 'rgba(48,44,32,0.7)');
    for (const r of map.roads) {
      ctx.save();
      ctx.setLineDash([18, 26]);
      U.smoothOpenPath(ctx, r);
      ctx.strokeStyle = 'rgba(235,222,180,0.22)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    /* Lakes */
    for (const l of map.lakes) {
      const shore = U.scalePoly(l.points, l.cx, l.cy, 1.05);
      U.smoothClosedPath(ctx, shore);
      ctx.fillStyle = '#b4a272';
      ctx.fill();
      const g = ctx.createRadialGradient(l.cx, l.cy, 10, l.cx, l.cy, l.r);
      g.addColorStop(0, '#1c566e');
      g.addColorStop(0.75, '#14475e');
      g.addColorStop(1, '#0e3548');
      U.smoothClosedPath(ctx, l.points);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(207,236,242,0.28)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.strokeStyle = 'rgba(150,214,230,0.14)';
      ctx.lineWidth = 2;
      const lr = U.mulberry32(Math.round(l.cx));
      for (let i = 0; i < 16; i++) {
        const a = lr() * U.TAU;
        const rad = Math.sqrt(lr()) * l.r * 0.7;
        const x = l.cx + Math.cos(a) * rad;
        const y = l.cy + Math.sin(a) * rad;
        if (!U.pointInPoly(x, y, l.points)) continue;
        ctx.beginPath();
        ctx.arc(x, y, 6 + lr() * 18, a, a + 0.8);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* Trees */
    for (const t of map.trees) drawTree(ctx, t);

    /* Buildings */
    for (const b of map.buildings) drawBuilding(ctx, b);

    /* Plazas in towns */
    for (const town of map.towns) {
      ctx.fillStyle = 'rgba(161,146,114,0.33)';
      ctx.beginPath();
      ctx.arc(town.x, town.y, 68, 0, U.TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(230,214,170,0.28)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    /* Town / village names */
    ctx.save();
    ctx.textAlign = 'center';
    for (const t of map.towns) {
      ctx.font = '600 36px Bahnschrift, Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(240,231,200,0.8)';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 8;
      ctx.fillText(t.name.toUpperCase(), t.x, t.y - 92);
    }
    for (const v of map.villages) {
      ctx.font = '500 23px Bahnschrift, Segoe UI, sans-serif';
      ctx.fillStyle = 'rgba(232,224,196,0.62)';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 6;
      ctx.fillText(v.name.toUpperCase(), v.x, v.y - 46);
    }
    ctx.restore();

    /* Bases */
    drawBaseCamp(ctx, map.spawns.blue.x, map.spawns.blue.y, '#4ab7ff');
    drawBaseCamp(ctx, map.spawns.red.x, map.spawns.red.y, '#ff5d5d');

    /* Border road / wall */
    ctx.strokeStyle = 'rgba(30,37,22,0.6)';
    ctx.lineWidth = 18;
    ctx.strokeRect(40, 40, W - 80, H - 80);
  }

  function addBorder(ctx) {
    const g1 = ctx.createLinearGradient(0, 0, 0, 120);
    g1.addColorStop(0, 'rgba(2,8,12,0.85)');
    g1.addColorStop(1, 'rgba(2,8,12,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, 120);
    const g2 = ctx.createLinearGradient(0, H, 0, H - 120);
    g2.addColorStop(0, 'rgba(2,8,12,0.85)');
    g2.addColorStop(1, 'rgba(2,8,12,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, H - 120, W, 120);
    const g3 = ctx.createLinearGradient(0, 0, 120, 0);
    g3.addColorStop(0, 'rgba(2,8,12,0.7)');
    g3.addColorStop(1, 'rgba(2,8,12,0)');
    ctx.fillStyle = g3;
    ctx.fillRect(0, 0, 120, H);
    const g4 = ctx.createLinearGradient(W, 0, W - 120, 0);
    g4.addColorStop(0, 'rgba(2,8,12,0.7)');
    g4.addColorStop(1, 'rgba(2,8,12,0)');
    ctx.fillStyle = g4;
    ctx.fillRect(W - 120, 0, 120, H);

    ctx.strokeStyle = 'rgba(217,179,108,0.18)';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, W - 56, H - 56);
  }

  MapGen.bake = function (map) {
    const scale = 0.5;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const rng = U.mulberry32(map.mode === 'naval' ? 771 : 449);

    if (map.mode === 'naval') bakeNaval(ctx, map, rng);
    else bakeGround(ctx, map, rng);
    addBorder(ctx);

    map.baked = canvas;
    map.bakedScale = scale;

    const thumb = document.createElement('canvas');
    thumb.width = 240;
    thumb.height = 240;
    thumb.getContext('2d').drawImage(canvas, 0, 0, 240, 240);
    map.thumb = thumb;
    return canvas;
  };

  window.MapGen = MapGen;
})();
