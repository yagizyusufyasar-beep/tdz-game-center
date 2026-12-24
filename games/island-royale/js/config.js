/* ==========================================================================
   ISLAND ROYALE — GAME CONFIGURATION & DATA
   ========================================================================== */
(function () {
  'use strict';
  const IR = (window.IR = window.IR || {});

  IR.VERSION = '1.0.0';
  IR.WORLD_SIZE = 1500;
  IR.HALF = 750;
  IR.ISLAND_RADIUS = 500;
  IR.TERRAIN_SEGMENTS = 240;
  IR.SEA_LEVEL = 0.0;
  IR.INITIAL_ZONE_RADIUS = 545;
  IR.FLOOR_H = 0.25; // walkable floor height above a building foundation

  /* ------------------------------------------------------------------ RARITY */
  IR.RARITY = {
    1: { name: 'Common', color: '#cfd6dd', hex: 0xcfd6dd },
    2: { name: 'Uncommon', color: '#7ed957', hex: 0x7ed957 },
    3: { name: 'Rare', color: '#49a9ff', hex: 0x49a9ff },
    4: { name: 'Epic', color: '#b26cff', hex: 0xb26cff },
    5: { name: 'Legendary', color: '#ffb347', hex: 0xffb347 }
  };

  /* ------------------------------------------------------------------ AMMO */
  IR.AMMO = {
    '9mm':  { name: '9mm',       pickup: 30, max: 240, rarity: 1, color: 0xd7b25c },
    '.45':  { name: '.45 ACP',   pickup: 30, max: 240, rarity: 1, color: 0xc97b4b },
    '5.56': { name: '5.56mm',    pickup: 30, max: 240, rarity: 2, color: 0x7fb36b },
    '7.62': { name: '7.62mm',    pickup: 30, max: 240, rarity: 2, color: 0xb86c4c },
    '12g':  { name: '12 Gauge',  pickup: 10, max: 80,  rarity: 1, color: 0xc8493f },
    '.300': { name: '.300 Mag',  pickup: 10, max: 60,  rarity: 4, color: 0xd6b34a }
  };

  /* ------------------------------------------------------------------ WEAPONS
     spread values are radians (hip / ADS). recoil is visual degrees per shot.
     range is effective range in meters before heavy damage falloff.            */
  IR.WEAPONS = {
    p92: {
      name: 'P92', cat: 'Pistol', ammo: '9mm', rarity: 1, damage: 23, rpm: 450, mag: 15,
      reload: 1.8, auto: false, pellets: 1, spread: 0.016, adsSpread: 0.0055, recoil: 1.25,
      range: 110, zoomFov: 52, headMult: 1.9, botDmg: 9, botRange: 46, moveMult: 1.04,
      desc: 'Reliable sidearm. Fast handling, low recoil.'
    },
    ump45: {
      name: 'UMP45', cat: 'SMG', ammo: '.45', rarity: 2, damage: 27, rpm: 600, mag: 25,
      reload: 2.2, auto: true, pellets: 1, spread: 0.028, adsSpread: 0.011, recoil: 1.1,
      range: 130, zoomFov: 50, headMult: 1.8, botDmg: 8, botRange: 70, moveMult: 0.98,
      desc: 'Steady close-quarters SMG with a 25-round magazine.'
    },
    vector: {
      name: 'Vector', cat: 'SMG', ammo: '.45', rarity: 3, damage: 23, rpm: 1000, mag: 25,
      reload: 2.0, auto: true, pellets: 1, spread: 0.03, adsSpread: 0.012, recoil: 0.8,
      range: 110, zoomFov: 50, headMult: 1.8, botDmg: 8, botRange: 64, moveMult: 0.98,
      desc: 'Blistering rate of fire. Shreds targets up close.'
    },
    m416: {
      name: 'M416', cat: 'Assault Rifle', ammo: '5.56', rarity: 2, damage: 34, rpm: 700, mag: 30,
      reload: 2.3, auto: true, pellets: 1, spread: 0.018, adsSpread: 0.005, recoil: 1.2,
      range: 280, zoomFov: 44, headMult: 2.0, botDmg: 11, botRange: 105, moveMult: 0.95,
      desc: 'Balanced all-round assault rifle. Controllable and accurate.'
    },
    akm: {
      name: 'AKM', cat: 'Assault Rifle', ammo: '7.62', rarity: 2, damage: 46, rpm: 580, mag: 30,
      reload: 2.6, auto: true, pellets: 1, spread: 0.024, adsSpread: 0.008, recoil: 1.95,
      range: 260, zoomFov: 44, headMult: 2.0, botDmg: 13, botRange: 100, moveMult: 0.93,
      desc: 'Hard-hitting rifle with hefty recoil. Rewards short bursts.'
    },
    groza: {
      name: 'Groza', cat: 'Assault Rifle', ammo: '7.62', rarity: 4, damage: 48, rpm: 720, mag: 30,
      reload: 2.5, auto: true, pellets: 1, spread: 0.02, adsSpread: 0.007, recoil: 1.6,
      range: 200, zoomFov: 46, headMult: 2.0, botDmg: 14, botRange: 95, moveMult: 0.94,
      airdropOnly: true, desc: 'Supply-drop bullpup rifle. Devastating in every fight.'
    },
    s686: {
      name: 'S686', cat: 'Shotgun', ammo: '12g', rarity: 1, damage: 18, pellets: 8, rpm: 220, mag: 2,
      reload: 2.4, auto: false, spread: 0.07, adsSpread: 0.052, recoil: 3.0,
      range: 42, zoomFov: 54, headMult: 1.5, botDmg: 5, botRange: 26, moveMult: 0.97,
      desc: 'Double-barrel shotgun. Eight pellets per blast, deadly up close.'
    },
    mini14: {
      name: 'Mini 14', cat: 'DMR', ammo: '5.56', rarity: 3, damage: 47, rpm: 320, mag: 20,
      reload: 2.5, auto: false, pellets: 1, spread: 0.008, adsSpread: 0.002, recoil: 2.0,
      range: 450, zoomFov: 30, headMult: 2.0, botDmg: 15, botRange: 130, moveMult: 0.93,
      desc: 'Semi-auto marksman rifle. Fast follow-up shots at long range.'
    },
    kar98k: {
      name: 'Kar98k', cat: 'Sniper Rifle', ammo: '7.62', rarity: 3, damage: 88, rpm: 48, mag: 5,
      reload: 3.2, auto: false, pellets: 1, spread: 0.004, adsSpread: 0.0007, recoil: 4.5,
      range: 600, zoomFov: 18, headMult: 2.25, botDmg: 32, botRange: 150, moveMult: 0.9,
      scope: true, desc: 'Bolt-action sniper. A clean headshot ends most fights.'
    },
    awm: {
      name: 'AWM', cat: 'Sniper Rifle', ammo: '.300', rarity: 5, damage: 130, rpm: 42, mag: 5,
      reload: 3.4, auto: false, pellets: 1, spread: 0.003, adsSpread: 0.0005, recoil: 5.0,
      range: 800, zoomFov: 14, headMult: 2.4, botDmg: 46, botRange: 165, moveMult: 0.88,
      scope: true, airdropOnly: true, desc: 'Legendary supply-drop sniper. One shot, one kill.'
    },
    m249: {
      name: 'M249', cat: 'LMG', ammo: '5.56', rarity: 5, damage: 38, rpm: 820, mag: 100,
      reload: 5.0, auto: true, pellets: 1, spread: 0.038, adsSpread: 0.014, recoil: 1.3,
      range: 220, zoomFov: 46, headMult: 1.8, botDmg: 12, botRange: 100, moveMult: 0.82,
      airdropOnly: true, desc: '100-round light machine gun. Suppress everything that moves.'
    }
  };
  IR.GROUND_WEAPONS = ['p92', 's686', 'ump45', 'm416', 'akm', 'vector', 'mini14', 'kar98k'];
  IR.AIRDROP_WEAPONS = ['groza', 'awm', 'm249'];
  IR.WEAPON_CATS = ['Pistol', 'SMG', 'Assault Rifle', 'Shotgun', 'DMR', 'Sniper Rifle', 'LMG'];

  /* ------------------------------------------------------------------ ITEMS */
  IR.ITEMS = {
    bandage:    { name: 'Bandage',       kind: 'heal',     rarity: 1, stack: 5, useTime: 2.4, heal: 15,  cap: 75,  desc: '+15 HP over 2.4s · up to 75 HP' },
    firstaid:   { name: 'First Aid Kit', kind: 'heal',     rarity: 2, stack: 2, useTime: 4.0, heal: 55,  cap: 75,  desc: '+55 HP over 4s · up to 75 HP' },
    energy:     { name: 'Energy Drink',  kind: 'boost',    rarity: 1, stack: 4, useTime: 2.0, boost: 25, desc: '+25 Boost · speeds up & regenerates health' },
    painkiller: { name: 'Painkiller',    kind: 'boost',    rarity: 2, stack: 3, useTime: 3.0, boost: 50, desc: '+50 Boost · speeds up & regenerates health' },
    medkit:     { name: 'Med Kit',       kind: 'heal',     rarity: 4, stack: 1, useTime: 6.0, heal: 100, cap: 100, desc: 'Fully restores health over 6s' },
    helmet1:    { name: 'Motorcycle Helmet', kind: 'helmet',   lvl: 1, rarity: 1, stack: 1, reduction: 0.20, durability: 80,  desc: 'Lv.1 Helmet · 20% head damage reduction' },
    helmet2:    { name: 'Military Helmet',   kind: 'helmet',   lvl: 2, rarity: 2, stack: 1, reduction: 0.35, durability: 130, desc: 'Lv.2 Helmet · 35% head damage reduction' },
    helmet3:    { name: 'Spetsnaz Helmet',   kind: 'helmet',   lvl: 3, rarity: 4, stack: 1, reduction: 0.50, durability: 200, desc: 'Lv.3 Helmet · 50% head damage reduction' },
    vest1:      { name: 'Police Vest',       kind: 'vest',     lvl: 1, rarity: 1, stack: 1, reduction: 0.22, durability: 100, desc: 'Lv.1 Vest · 22% body damage reduction' },
    vest2:      { name: 'Tactical Vest',     kind: 'vest',     lvl: 2, rarity: 2, stack: 1, reduction: 0.38, durability: 160, desc: 'Lv.2 Vest · 38% body damage reduction' },
    vest3:      { name: 'Heavy Assault Vest', kind: 'vest',    lvl: 3, rarity: 4, stack: 1, reduction: 0.52, durability: 230, desc: 'Lv.3 Vest · 52% body damage reduction' },
    pack1:      { name: 'Utility Backpack',  kind: 'backpack', lvl: 1, rarity: 1, stack: 1, capacity: 16, desc: 'Lv.1 Backpack · 16 inventory slots' },
    pack2:      { name: 'Field Backpack',    kind: 'backpack', lvl: 2, rarity: 2, stack: 1, capacity: 20, desc: 'Lv.2 Backpack · 20 inventory slots' },
    pack3:      { name: 'Expedition Backpack', kind: 'backpack', lvl: 3, rarity: 4, stack: 1, capacity: 24, desc: 'Lv.3 Backpack · 24 inventory slots' }
  };

  IR.GEAR_POOL = {
    helmet: ['helmet1', 'helmet2', 'helmet3'],
    vest: ['vest1', 'vest2', 'vest3'],
    backpack: ['pack1', 'pack2', 'pack3']
  };

  /* ------------------------------------------------------------------ BOT NAMES */
  IR.BOT_NAMES = [
    'Viper', 'Nomad', 'Kestrel', 'Rook', 'FrostByte', 'RedMamba', 'Ghost', 'Atlas', 'Nyx', 'Havoc',
    'Saber', 'Drift', 'Onyx', 'Talon', 'Echo', 'Blitz', 'Cinder', 'Wraith', 'Torque', 'Bolt',
    'Mirage', 'Rogue', 'Juno', 'Striker', 'Titan', 'Vex', 'Zephyr', 'Kodiak', 'Pilot', 'Riot',
    'Sable', 'Mako', 'Nova', 'Orbit', 'Pike', 'Quill', 'Ranger', 'Slick', 'Tundra', 'Umbra',
    'Vandal', 'Warden', 'Xeno', 'Yeti', 'Zigzag', 'Cobalt', 'Dusk', 'Ember'
  ];

  /* ------------------------------------------------------------------ DIFFICULTY */
  IR.DIFFICULTIES = {
    easy:   { label: 'Recruit', bots: 23, accuracy: 0.70, damage: 0.80, aggro: 0.80, coarse: 0.72, reaction: 0.85 },
    normal: { label: 'Regular', bots: 29, accuracy: 1.00, damage: 1.00, aggro: 1.00, coarse: 1.00, reaction: 0.55 },
    hard:   { label: 'Veteran', bots: 35, accuracy: 1.24, damage: 1.15, aggro: 1.18, coarse: 1.22, reaction: 0.38 }
  };

  /* ------------------------------------------------------------------ SAFE ZONE PHASES */
  IR.ZONE_PHASES = [
    { wait: 42, shrink: 30, radius: 380, dps: 0.8 },
    { wait: 34, shrink: 26, radius: 260, dps: 1.5 },
    { wait: 28, shrink: 22, radius: 170, dps: 3.0 },
    { wait: 24, shrink: 18, radius: 110, dps: 5.0 },
    { wait: 20, shrink: 15, radius: 68,  dps: 7.0 },
    { wait: 16, shrink: 13, radius: 40,  dps: 9.0 },
    { wait: 14, shrink: 11, radius: 20,  dps: 12.0 },
    { wait: 12, shrink: 9,  radius: 8,   dps: 16.0 }
  ];

  /* ------------------------------------------------------------------ BUILDING TYPES */
  IR.BUILDING_TYPES = {
    shed: {
      label: 'Shed', w: 4.6, d: 3.8, stories: 1, storyH: 2.55, roof: 'gable', roofH: 1.15, roofMat: 'wood',
      doorW: 1.35, doorH: 2.05, doorX: 0, lootBoost: -0.25, windows: []
    },
    house: {
      label: 'House', w: 8.8, d: 6.8, stories: 1, storyH: 3.05, roof: 'gable', roofH: 2.0, roofMat: 'shingle',
      doorW: 1.65, doorH: 2.25, doorX: 0, lootBoost: 0.0,
      windows: [{ wall: 'front', off: -0.31 }, { wall: 'front', off: 0.31 }, { wall: 'left', off: 0 }, { wall: 'right', off: 0 }, { wall: 'back', off: -0.22 }, { wall: 'back', off: 0.22 }]
    },
    house2: {
      label: 'Two-Story House', w: 9.2, d: 7.8, stories: 2, storyH: 3.1, roof: 'gable', roofH: 2.1, roofMat: 'shingle',
      doorW: 1.65, doorH: 2.25, doorX: 0, lootBoost: 0.18, stairs: true,
      windows: [{ wall: 'front', off: -0.32 }, { wall: 'front', off: 0.32 }, { wall: 'left', off: 0 }, { wall: 'right', off: 0 }, { wall: 'back', off: -0.24 }, { wall: 'back', off: 0.24 }]
    },
    shop: {
      label: 'Shop', w: 10.2, d: 8.0, stories: 1, storyH: 3.45, roof: 'flat', roofH: 0.55, roofMat: 'concrete',
      doorW: 1.9, doorH: 2.35, doorX: 0, lootBoost: 0.12, storefront: true,
      windows: [{ wall: 'front', off: -0.3 }, { wall: 'front', off: 0.3 }, { wall: 'left', off: 0 }, { wall: 'right', off: 0 }]
    },
    warehouse: {
      label: 'Warehouse', w: 15.0, d: 10.5, stories: 1, storyH: 5.2, roof: 'gable', roofH: 1.45, roofMat: 'metal',
      doorW: 4.6, doorH: 3.9, doorX: 0, lootBoost: 0.28, concreteFloor: true,
      windows: [{ wall: 'front', off: -0.36 }, { wall: 'front', off: 0.36 }, { wall: 'left', off: 0 }, { wall: 'right', off: 0 }, { wall: 'back', off: -0.25 }, { wall: 'back', off: 0.25 }], highWindows: true
    },
    barn: {
      label: 'Barn', w: 12.0, d: 9.0, stories: 1, storyH: 4.3, roof: 'gable', roofH: 2.75, roofMat: 'metal',
      doorW: 3.2, doorH: 3.45, doorX: 0, lootBoost: 0.06, concreteFloor: true,
      windows: [{ wall: 'front', off: -0.36 }, { wall: 'front', off: 0.36 }, { wall: 'left', off: 0 }, { wall: 'right', off: 0 }, { wall: 'back', off: -0.25 }, { wall: 'back', off: 0.25 }]
    },
    apartment: {
      label: 'Apartment', w: 11.4, d: 8.8, stories: 2, storyH: 3.15, roof: 'flat', roofH: 0.6, roofMat: 'concrete',
      doorW: 1.8, doorH: 2.3, doorX: 0, lootBoost: 0.3, stairs: true, concreteFloor: true,
      windows: [{ wall: 'front', off: -0.34 }, { wall: 'front', off: -0.14 }, { wall: 'front', off: 0.34 }, { wall: 'left', off: -0.22 }, { wall: 'left', off: 0.22 }, { wall: 'right', off: -0.22 }, { wall: 'right', off: 0.22 }, { wall: 'back', off: -0.26 }, { wall: 'back', off: 0.26 }]
    }
  };

  /* ------------------------------------------------------------------ TOWNS & OUTPOSTS
     Street towns place buildings at local street coords (u = along street, v = across).
     v < 0 side faces +v; v > 0 side faces -v. Outposts use absolute world positions. */
  IR.TOWNS = [
    {
      id: 'crossroads', name: 'Crossroads', x: 0, z: 0, angle: 0, radius: 94, tier: 1, cross: true, street: true,
      desc: 'Central hub · Very high risk',
      placements: [
        { type: 'house', u: -52, v: -16 }, { type: 'shop', u: -31, v: -17 },
        { type: 'house2', u: 31, v: -16.5 }, { type: 'house', u: 52, v: -15.5 },
        { type: 'apartment', u: -50, v: 19 }, { type: 'house', u: -28, v: 15.5 },
        { type: 'warehouse', u: 28, v: 18.5 }, { type: 'house2', u: 52, v: 16.5 }
      ]
    },
    {
      id: 'harbor', name: 'Harbor Bay', x: 110, z: 350, angle: 0, radius: 88, tier: 1, street: true,
      desc: 'Southern port · Warehouses & loot',
      placements: [
        { type: 'warehouse', u: -55, v: -19 }, { type: 'shop', u: -34, v: -17.5 }, { type: 'house', u: -17.5, v: -15.5 },
        { type: 'barn', u: 25, v: -18 }, { type: 'house', u: 48, v: -16 },
        { type: 'house2', u: -48, v: 17 }, { type: 'house', u: -26, v: 16 },
        { type: 'warehouse', u: 24, v: 18.5 }, { type: 'shop', u: 49, v: 17 }
      ]
    },
    {
      id: 'northgate', name: 'Northgate', x: -120, z: -320, angle: 0, radius: 84, tier: 2, street: true,
      desc: 'Northern town · Quiet drop',
      placements: [
        { type: 'house2', u: -46, v: -16.5 }, { type: 'house', u: -26, v: -15.5 }, { type: 'shop', u: 28, v: -17 }, { type: 'house', u: 50, v: -15.5 },
        { type: 'warehouse', u: -49, v: 18 }, { type: 'house', u: -25, v: 16 }, { type: 'house', u: 26, v: 16 }, { type: 'house2', u: 50, v: 16.5 }
      ]
    },
    {
      id: 'eastfield', name: 'Eastfield', x: 320, z: -45, angle: 0, radius: 84, tier: 2, street: true,
      desc: 'Eastern farmland · Balanced loot',
      placements: [
        { type: 'barn', u: -46, v: -18 }, { type: 'house', u: -25, v: -16 }, { type: 'house2', u: 28, v: -16.5 }, { type: 'house', u: 50, v: -15.5 },
        { type: 'shop', u: -48, v: 17 }, { type: 'house', u: -25, v: 15.5 }, { type: 'shop', u: 27, v: 17 }, { type: 'apartment', u: 50, v: 19 }
      ]
    },
    {
      id: 'westbrook', name: 'Westbrook', x: -305, z: 25, angle: 90, radius: 84, tier: 2, street: true,
      desc: 'Western town · Main north-south road',
      placements: [
        { type: 'house', u: -48, v: -16 }, { type: 'shop', u: -27, v: -17 }, { type: 'house2', u: 27, v: -16.5 }, { type: 'house', u: 50, v: -15.5 },
        { type: 'warehouse', u: -49, v: 18 }, { type: 'house', u: -25, v: 16 }, { type: 'house', u: 26, v: 15.5 }, { type: 'barn', u: 49, v: 18 }
      ]
    },
    {
      id: 'farm', name: 'Misty Farm', x: -158, z: 162, angle: 0, radius: 48, tier: 3, outpost: true, dirt: true,
      desc: 'South-western farmstead',
      placements: [
        { type: 'barn', x: -180, z: 148, rot: 0 }, { type: 'house', x: -145, z: 168, rot: 180 }, { type: 'shed', x: -168, z: 185, rot: 90 }
      ]
    },
    {
      id: 'cove', name: "Fisherman's Cove", x: -298, z: 298, angle: 0, radius: 50, tier: 2, outpost: true, dirt: true,
      desc: 'Remote south-west coast',
      placements: [
        { type: 'warehouse', x: -292, z: 318, rot: 180 }, { type: 'house', x: -310, z: 281, rot: 90 }, { type: 'shed', x: -286, z: 294, rot: 0 }
      ]
    },
    {
      id: 'ranger', name: 'Ranger Station', x: 56, z: -260, angle: 0, radius: 44, tier: 2, outpost: true, dirt: true,
      desc: 'Northern forest outpost',
      placements: [
        { type: 'house2', x: 45, z: -272, rot: 0 }, { type: 'warehouse', x: 70, z: -258, rot: 270 }, { type: 'shed', x: 44, z: -249, rot: 180 }
      ]
    },
    {
      id: 'ridge', name: 'Radio Ridge', x: 224, z: 142, angle: 0, radius: 44, tier: 2, outpost: true, dirt: true,
      desc: 'Hilltop relay station',
      placements: [
        { type: 'shop', x: 215, z: 135, rot: 0 }, { type: 'house2', x: 240, z: 150, rot: 90 }, { type: 'shed', x: 216, z: 152, rot: 180 }
      ]
    }
  ];

  /* ------------------------------------------------------------------ MAIN ROADS
     Connectors link town street endpoints. Control points are generated with curves. */
  IR.MAIN_ROADS = [
    { from: 'crossroads', end: 'w', to: 'westbrook', end2: 'n', mid: [-192, -52], bow: 28 },
    { from: 'crossroads', end: 'e', to: 'eastfield', end2: 'w', mid: [160, -34], bow: -24 },
    { from: 'crossroads', end: 's', to: 'harbor', end2: 'w', mid: [8, 205], bow: 52 },
    { from: 'crossroads', end: 'n', to: 'northgate', end2: 'e', mid: [-30, -198], bow: -42 },
    { from: 'eastfield', end: 'e', to: 'harbor', end2: 'e', mid: [405, 165], bow: 25 },
    { from: 'westbrook', end: 's', to: 'harbor', end2: 'w', mid: [-152, 268], bow: -38 }
  ];

  /* Dirt tracks use absolute control points; rendered with dirt texture, driveable. */
  IR.DIRT_ROADS = [
    { pts: [[-134, 160], [-92, 198], [-40, 254], [12, 312], [35, 350]] },
    { pts: [[-148, 178], [-196, 208], [-238, 248], [-270, 284], [-276, 302]] },
    { pts: [[-45, -323], [-14, -302], [18, -282], [42, -260], [55, -244]] },
    { pts: [[320, -45], [331, -8], [318, 42], [282, 92], [246, 118], [226, 118]] }
  ];

  /* ------------------------------------------------------------------ VEHICLES */
  IR.VEHICLES = [
    { type: 'jeep',  town: 'crossroads', u: -11, v: 8.7, yawOff: 0 },
    { type: 'buggy', town: 'crossroads', u: 62, v: -8.6, yawOff: 180 },
    { type: 'jeep',  town: 'harbor', u: 11, v: 8.9, yawOff: 0 },
    { type: 'buggy', town: 'harbor', u: -68, v: -8.4, yawOff: 180 },
    { type: 'jeep',  town: 'northgate', u: 12, v: -8.6, yawOff: 0 },
    { type: 'buggy', town: 'northgate', u: -66, v: 8.4, yawOff: 180 },
    { type: 'jeep',  town: 'eastfield', u: -10, v: 8.7, yawOff: 0 },
    { type: 'buggy', town: 'eastfield', u: 64, v: -8.5, yawOff: 180 },
    { type: 'jeep',  town: 'westbrook', u: -62, v: 8.6, yawOff: 0 },
    { type: 'buggy', town: 'westbrook', u: 22, v: -8.5, yawOff: 180 },
    { type: 'jeep',  x: -128, z: 150, yaw: 0.55 },
    { type: 'buggy', x: 228, z: 126, yaw: 0.15 }
  ];

  /* ------------------------------------------------------------------ SUPPLY DROPS */
  IR.AIRDROP = {
    firstDelay: 48,
    interval: 72,
    maxActive: 3,
    crateLoot: [
      { type: 'weapon', id: 'awm', chance: 0.55 },
      { type: 'weapon', id: 'groza', chance: 0.55 },
      { type: 'weapon', id: 'm249', chance: 0.55 },
      { type: 'item', id: 'helmet3', chance: 0.8 },
      { type: 'item', id: 'vest3', chance: 0.8 },
      { type: 'item', id: 'medkit', chance: 0.8 },
      { type: 'item', id: 'painkiller', chance: 0.6 },
      { type: 'ammo', id: '.300', chance: 0.5 },
      { type: 'ammo', id: '5.56', chance: 0.6 },
      { type: 'ammo', id: '7.62', chance: 0.6 },
      { type: 'item', id: 'pack3', chance: 0.35 }
    ]
  };

  /* ------------------------------------------------------------------ LOOT TABLES */
  IR.LOOT = {
    // weights for rarity when rolling an item (boosted by building tier)
    rarityWeights: [44, 32, 17, 5.8, 1.2],
    // chance a loot spot is filled
    fillChance: 0.8,
    // category weights
    categoryWeights: { weapon: 29, ammo: 25, heal: 22, armor: 14, backpack: 7, boost: 8 }
  };
})();
