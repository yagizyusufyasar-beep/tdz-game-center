// Five hand-built themed cave levels below the island. Each has hazards, crystals,
// a guardian, a breakable barrier and a relic vault.
import * as THREE from 'three';
import { clamp, rand, TAU } from '../core/Utils.js';
import { getItem } from '../items/ItemDatabase.js';
import { rawHeight as heightAt } from './Terrain.js';

export const CAVE_Y = -900;
export const CAVE_FLOOR_Y = CAVE_Y + 0.0;

export const CAVE_SPECS = [
  {
    id: 'tide', name: 'Tideglass Cavern', relic: 'relic_tide', relicName: 'Relic of Tides', themeName: 'The Drowned Gallery',
    desc: 'Sea-carved limestone dripping with bioluminescent tide pools.',
    floor: '#3a545c', wall: '#2b4048', accent: '#59d4ee', fog: 0x06161d, hazard: 'water', hazardColor: '#2d9fbe',
    guardianSpecies: 'raptor', guardianLevel: 10, guardianName: 'Tideclaw', wallHp: 90, crystals: [['#59d4ee', '#59d4ee'], ['#8be6ff', '#59d4ee']],
    intro: 'The air tastes of salt and old stone. Something moves between the tide pools.',
  },
  {
    id: 'ember', name: 'Emberdeep Mine', relic: 'relic_ember', relicName: 'Relic of Embers', themeName: 'The Cinder Vein',
    desc: 'An ancient excavation cut into the volcano flank, lit by slow rivers of fire.',
    floor: '#4a3832', wall: '#392b28', accent: '#ff8a3d', fog: 0x1a0a06, hazard: 'lava', hazardColor: '#ff6a1f',
    guardianSpecies: 'carnotaurus', guardianLevel: 14, guardianName: 'Cinderfang', wallHp: 115, crystals: [['#ffb347', '#ff7a2a'], ['#ff6b2c', '#ff8a3d']],
    intro: 'Heat rolls over you in waves. The walls glow where the mountain bleeds.',
  },
  {
    id: 'frost', name: 'Frostvault', relic: 'relic_frost', relicName: 'Relic of Frost', themeName: 'The Glass Cathedral',
    desc: 'A frozen cavern under Frostpeak where every breath hangs in the air.',
    floor: '#536a7c', wall: '#3d5164', accent: '#a9dcf2', fog: 0x08141e, hazard: 'ice', hazardColor: '#bfe9ff',
    guardianSpecies: 'direwolf', guardianLevel: 16, guardianName: 'Rimehowl', wallHp: 140, crystals: [['#bfe9ff', '#89d4f5'], ['#e8f8ff', '#a9dcf2']],
    intro: 'The cold bites through your clothes. Ice crystals chime softly in the dark.',
  },
  {
    id: 'verdant', name: 'Rootbound Warren', relic: 'relic_verdant', relicName: 'Relic of Verdance', themeName: 'The Green Throat',
    desc: 'A living cave threaded with luminous roots and warm, murky pools.',
    floor: '#3c4a36', wall: '#2f3b2b', accent: '#8ed17b', fog: 0x08140a, hazard: 'acid', hazardColor: '#7fbf5a',
    guardianSpecies: 'allosaurus', guardianLevel: 18, guardianName: 'Thornmaw', wallHp: 165, crystals: [['#9fe28c', '#63c97a'], ['#d8f28a', '#8ed17b']],
    intro: 'Roots pulse overhead like veins. The whole cave smells of rain and moss.',
  },
  {
    id: 'void', name: 'Umbral Rift', relic: 'relic_void', relicName: 'Relic of the Void', themeName: 'The Starless Deep',
    desc: 'A place where light falls upward and the dark has weight.',
    floor: '#2e2a3d', wall: '#252133', accent: '#b08be6', fog: 0x07040f, hazard: 'void', hazardColor: '#7a4fd0',
    guardianSpecies: 'tyrannosaurus', guardianLevel: 22, guardianName: 'Nullmaw', wallHp: 195, crystals: [['#c4a6ff', '#8f6fe0'], ['#8f6fe0', '#b08be6']],
    intro: 'The shadows here are not empty. Your torchlight bends toward the dark.',
  },
];

const HAZARDS = [
  { x: -13, z: 2, r: 6.2 }, { x: 14, z: 13, r: 5.4 }, { x: 15, z: -10, r: 4.6 },
];

export class CaveSystem {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    this.root.position.set(0, CAVE_Y, CAVE_Y);
    this.root.visible = false;
    this.game.scene.add(this.root);
    this.current = null;
    this.index = -1;
    this.active = false;
    this.guardian = null;
    this.cache = new Map();
    this._matCache = new Map();
    this._time = 0;
    this._hazardTick = 0;
    this._relicMeshes = [];
    this._crystalMeshes = [];
    this._lights = [];
    this._wall = null;
    this._relicTaken = false;
    this._savedVisibility = [];
  }

  _mat(color, opts = {}) {
    const key = `${color}_${opts.emissive || 0}_${opts.ei || 0}_${opts.rough ?? 0.9}_${opts.metal || 0}_${opts.opacity ?? 1}_${opts.side || 0}`;
    if (this._matCache.has(key)) return this._matCache.get(key);
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: opts.rough ?? 0.9, metalness: opts.metal || 0, emissive: new THREE.Color(opts.emissive || 0), emissiveIntensity: opts.ei ?? 1, transparent: (opts.opacity ?? 1) < 1, opacity: opts.opacity ?? 1, side: opts.side || THREE.FrontSide });
    this._matCache.set(key, m); return m;
  }
  _mesh(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = null) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = false; m.receiveShadow = true;
    (parent || this._group).add(m); return m;
  }

  _buildCave(index) {
    const spec = CAVE_SPECS[index];
    const g = new THREE.Group(); g.name = `cave_${spec.id}`;
    this._group = g;
    const floorMat = this._mat(spec.floor);
    const wallMat = this._mat(spec.wall);
    const accent = spec.accent;
    // Floors
    this._mesh(new THREE.BoxGeometry(65, 0.6, 61), floorMat, 0, -0.3, 6);
    this._mesh(new THREE.BoxGeometry(25, 0.6, 23), floorMat, 0, -0.3, -35);
    // Main room ceiling
    this._mesh(new THREE.BoxGeometry(66, 0.8, 62), this._mat(spec.wall), 0, 10.4, 6);
    this._mesh(new THREE.BoxGeometry(26, 0.8, 24), this._mat(spec.wall), 0, 10.4, -35);
    // Main perimeter walls
    const wallH = 10.5, wy = wallH / 2;
    this._mesh(new THREE.BoxGeometry(1.2, wallH, 62), wallMat, -32.4, wy, 6);
    this._mesh(new THREE.BoxGeometry(1.2, wallH, 62), wallMat, 32.4, wy, 6);
    this._mesh(new THREE.BoxGeometry(66, wallH, 1.2), wallMat, 0, wy, 36.4);
    this._mesh(new THREE.BoxGeometry(21, wallH, 1.2), wallMat, -22, wy, -24.4);
    this._mesh(new THREE.BoxGeometry(21, wallH, 1.2), wallMat, 22, wy, -24.4);
    // Vault walls
    this._mesh(new THREE.BoxGeometry(1.2, wallH, 24), wallMat, -12.4, wy, -35);
    this._mesh(new THREE.BoxGeometry(1.2, wallH, 24), wallMat, 12.4, wy, -35);
    this._mesh(new THREE.BoxGeometry(26, wallH, 1.2), wallMat, 0, wy, -46.4);
    this._mesh(new THREE.BoxGeometry(9.6, wallH, 1.2), wallMat, -7.4, wy, -24.4);
    this._mesh(new THREE.BoxGeometry(9.6, wallH, 1.2), wallMat, 7.4, wy, -24.4);
    this._mesh(new THREE.BoxGeometry(5.4, 2.4, 1.2), wallMat, 0, 9.3, -24.4); // lintel above barrier

    // Stalagmites and rock details along the edges
    const rockMat = this._mat(spec.wall, { rough: 0.95 });
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * rand(25, 31), z = rand(-21, 34);
      const h = rand(1.6, 4.6);
      this._mesh(new THREE.ConeGeometry(rand(0.5, 1.1), h, 6), rockMat, x, h / 2, z, rand(-0.1, 0.1), rand(0, 3), rand(-0.1, 0.1));
    }
    for (let i = 0; i < 8; i++) {
      const h = rand(1.2, 3.5);
      this._mesh(new THREE.ConeGeometry(rand(0.4, 0.9), h, 6), rockMat, rand(-28, 28), 10.2 - h / 2, rand(-20, 34), Math.PI, 0, 0);
    }
    // Vault pillars and rubble
    for (const sx of [-10, 10]) { this._mesh(new THREE.CylinderGeometry(0.8, 1.0, 10, 8), rockMat, sx, 5, -35); }

    // Hazards / pools
    const hazards = HAZARDS.map((h) => ({ ...h }));
    for (const h of hazards) {
      const pool = this._mesh(new THREE.CircleGeometry(h.r, 28), this._mat(spec.hazardColor, { emissive: spec.hazardColor, ei: spec.hazard === 'lava' ? 1.0 : 0.45, transparent: true, opacity: 0.82, rough: 0.25, side: THREE.DoubleSide }), h.x, 0.05, h.z, -Math.PI / 2, 0, 0);
      pool.renderOrder = 1; h.mesh = pool;
      // rim rocks
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU; const r = 0.35 + (i % 3) * 0.12;
        this._mesh(new THREE.DodecahedronGeometry(r, 0), rockMat, h.x + Math.cos(a) * (h.r + 0.2), 0.15, h.z + Math.sin(a) * (h.r + 0.2), 0, a, 0);
      }
    }
    // Entry stairs / ledge
    this._mesh(new THREE.BoxGeometry(5, 0.7, 4), this._mat(spec.wall), 0, 0.2, 34.6);
    this._mesh(new THREE.TorusGeometry(2.3, 0.32, 8, 20, Math.PI), this._mat(accent, { emissive: accent, ei: 0.6, metal: 0.2, rough: 0.4 }), 0, 1.0, 35.6);
    const exitGlow = this._mesh(new THREE.CircleGeometry(2.05, 24), this._mat(0xfff0c9, { emissive: 0xffe6b0, ei: 1.3, transparent: true, opacity: 0.65, side: THREE.DoubleSide }), 0, 1.95, 35.45, 0, Math.PI, 0);
    this._exitGlow = exitGlow;

    // Crystals and lights
    this._crystalMeshes = [];
    const crystalPositions = [
      [-27, 4, 28], [-24, 5, -18], [26, 8, 26], [24, 6, -16], [-29, 9, 6], [29, 7, -2],
      [-9, 3, -42], [9, 8, -44], [-22, 12, 18], [22, 5, 18],
    ];
    crystalPositions.forEach((p, i) => {
      const c = spec.crystals[i % 2];
      const size = 0.55 + (i % 3) * 0.32;
      const m = this._mesh(new THREE.OctahedronGeometry(size, 0), this._mat(c[0], { emissive: c[1], ei: 1.5, rough: 0.2, transparent: true, opacity: 0.92 }), p[0], p[1], p[2], 0.15, i, 0.2);
      m.scale.y = 2.1; m.userData.phase = i * 0.7; this._crystalMeshes.push(m);
      if (i < 3) this._mesh(new THREE.OctahedronGeometry(size * 0.6, 0), m.material, p[0] + 0.6, p[1] - 0.6, p[2] + 0.3, 0.3, i, 0.4).scale.y = 1.7;
    });
    // Glowcap clusters
    for (let i = 0; i < 18; i++) {
      const x = rand(-30, 30), z = rand(-20, 34);
      if (Math.hypot(x, z - 34) < 6) continue;
      this._mesh(new THREE.SphereGeometry(rand(0.14, 0.3), 7, 5), this._mat(i % 3 ? accent : '#ffe6a0', { emissive: i % 3 ? accent : '#ffd070', ei: 0.9, rough: 0.5 }), x, 0.25, z).scale.y = 0.6;
    }
    // Point lights (kept few)
    this._lights = [];
    const addLight = (color, intensity, dist, x, y, z) => { const l = new THREE.PointLight(color, intensity, dist, 1.6); l.position.set(x, y, z); g.add(l); this._lights.push(l); return l; };
    addLight(accent, 28, 34, 0, 4.5, 32);
    addLight(accent, 40, 44, 0, 6, -34);
    addLight(spec.hazardColor, spec.hazard === 'lava' ? 55 : 18, 36, 0, 4, 4);
    addLight(0x96a8c0, 10, 30, -22, 5, -8);

    // Barrier wall
    const wallGroup = new THREE.Group();
    wallGroup.position.set(0, 5, -24.4);
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(5.4, 10, 1.3), this._mat(spec.wall, { rough: 0.82 }));
    wallMesh.castShadow = false; wallMesh.receiveShadow = true; wallGroup.add(wallMesh);
    for (let i = 0; i < 4; i++) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.5 - i * 0.7, 0.08), this._mat(accent, { emissive: accent, ei: 1.1 }));
      crack.position.set((i - 1.5) * 1.1, (i % 2 ? 1 : -0.5), 0.7); crack.rotation.z = (i % 2 ? 0.45 : -0.35); wallGroup.add(crack);
    }
    g.add(wallGroup);
    this._wallGroup = wallGroup; this._wallMesh = wallMesh;

    // Relic pedestal in vault
    this._mesh(new THREE.CylinderGeometry(1.5, 1.9, 0.5, 8), this._mat(spec.wall), 0, 0.25, -35);
    this._mesh(new THREE.CylinderGeometry(1.0, 1.25, 1.0, 8), this._mat(spec.wall), 0, 0.95, -35);
    this._mesh(new THREE.CylinderGeometry(1.35, 1.15, 0.22, 8), this._mat(accent, { emissive: accent, ei: 0.6, rough: 0.3 }), 0, 1.55, -35);
    this._relicMeshes = [];
    const relicColor = getItem(spec.relic)?.tint || accent;
    const relicM = this._mesh(new THREE.OctahedronGeometry(0.6, 0), this._mat(relicColor, { emissive: relicColor, ei: 1.7, rough: 0.15, metal: 0.25 }), 0, 3.0, -35);
    relicM.scale.y = 1.6; this._relicMeshes.push(relicM);
    for (let i = 0; i < 3; i++) {
      const ring = this._mesh(new THREE.TorusGeometry(1.1 + i * 0.22, 0.05, 6, 28), this._mat(relicColor, { emissive: relicColor, ei: 1.3 }), 0, 3.0, -35, i * 1.1 + 0.4, i * 0.8, 0);
      this._relicMeshes.push(ring);
    }
    // Treasure piles in vault
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU), r = rand(2.5, 7);
      const x = Math.cos(a) * r, z = -37 + Math.sin(a) * r;
      if (z < -44) continue;
      this._mesh(new THREE.OctahedronGeometry(rand(0.12, 0.24), 0), this._mat(i % 2 ? '#ffd47a' : relicColor, { emissive: i % 2 ? '#ffb347' : relicColor, ei: 1.2, metal: 0.5, rough: 0.25 }), x, 0.2, z, 0.3, a, 0.2);
    }
    this._group = g;
    this._buildRefs = { hazards };
    return g;
  }

  enter(index, player) {
    if (this.active || !CAVE_SPECS[index]) return;
    const spec = CAVE_SPECS[index];
    this.index = index; this.spec = spec; this.active = true; this._time = 0; this._guardianDead = false;
    if (!this.game.caveProgress) this.game.caveProgress = {};
    if (!this.game.caveProgress[index]) this.game.caveProgress[index] = { visited: false, wallBroken: false, guardianDead: false, relicTaken: false };
    this.progress = this.game.caveProgress[index];
    // Build or reuse cave geometry
    if (!this.cache.has(index)) this.cache.set(index, this._buildCave(index));
    const g = this.cache.get(index);
    if (g.parent !== this.root) this.root.add(g);
    for (const [k, other] of this.cache) if (k !== index && other.parent === this.root) this.root.remove(other);
    // Re-bind per-cave references by rebuilding visuals? We cache meshes inside group userData.
    if (!g.userData.refs) {
      // refs are captured during build of this group; since _buildCave sets fields, only store on first build.
      g.userData.refs = { wallGroup: this._wallGroup, wallMesh: this._wallMesh, hazards: this._buildRefs.hazards, exitGlow: this._exitGlow, crystals: this._crystalMeshes, relicMeshes: this._relicMeshes, lights: this._lights };
    }
    const refs = g.userData.refs;
    this._wallGroup = refs.wallGroup; this._wallMesh = refs.wallMesh; this._exitGlow = refs.exitGlow; this._crystalMeshes = refs.crystals; this._relicMeshes = refs.relicMeshes; this._lights = refs.lights;
    this._hazards = refs.hazards;
    this._wallHp = this._wallHpMax = spec.wallHp;
    if (this.progress.wallBroken) { this._wallGroup.visible = false; this._wallHp = 0; }
    this._relicTaken = !!this.progress.relicTaken;
    this._relicMeshes.forEach((m) => { m.visible = !this._relicTaken; });
    if (this._relicTaken) {
      // leave a faint empty glow ring? no
    }
    this.root.visible = true;
    // Hide overworld & sky props
    const world = this.game.world, sky = world.sky;
    this._savedVisibility = [
      [world.root, world.root.visible], [sky.skyDome, sky.skyDome.visible], [sky.stars, sky.stars.visible], [sky.moon, sky.moon.visible],
      [sky.rain, sky.rain.visible], [sky.ashPoints, sky.ashPoints.visible],
    ];
    world.root.visible = false; sky.skyDome.visible = false; sky.stars.visible = false; sky.moon.visible = false; sky.rain.visible = false; sky.ashPoints.visible = false;
    // Position player at entrance
    player.position.set(0, CAVE_Y, CAVE_Y + 31.5);
    player.velocity.set(0, 0, 0);
    player.yaw = Math.PI; // face into the cave (-Z)
    player.caveZone = 'main';
    player.onGround = true;
    player.inCave = true;
    this.game.inCave = true;
    this.game.audio.setInCave(true);
    this._spawnGuardian(index);
    if (!this.progress.visited) { this.progress.visited = true; this.game.missions.record('cave', spec.id, 1); }
    this.game.missions.record('cave', 'any', 1);
    this.game.audio.play('caveEnter');
    this.game.ui.banner(spec.name, spec.themeName, 'cave');
    this.game.ui.toast(spec.intro, 'info', 6);
    this.game.ui.setCave(true, spec);
    this.applyAtmosphere();
  }

  _spawnGuardian(index) {
    const spec = CAVE_SPECS[index];
    if (this.progress.guardianDead || this.progress.relicTaken) { this.guardian = null; return; }
    this.guardian = this.game.creatures.spawnCaveGuardian(spec, index);
    this._guardianDead = false;
  }

  onGuardianDeath() {
    this._guardianDead = true;
    if (this.progress) this.progress.guardianDead = true;
    this.guardian = null;
  }

  applyAtmosphere() {
    const spec = this.spec; if (!spec) return;
    const scene = this.game.scene, sky = this.game.world.sky;
    scene.fog.color.setHex(spec.fog);
    scene.fog.density = 0.02;
    sky.sun.intensity = 0; sky.moonLight.intensity = 0;
    sky.hemi.intensity = 0.55; sky.hemi.color.set(spec.accent); sky.hemi.groundColor.set(spec.fog);
    sky.ambient.intensity = 0.5; sky.ambient.color.set(spec.accent);
  }

  hitWall(origin, dir, range, damage, byPlayer = true) {
    if (!this.active || this._wallGroup.visible === false) return false;
    const wallPos = new THREE.Vector3(0, CAVE_Y + 5, CAVE_Y - 24.4);
    const to = wallPos.clone().sub(origin);
    const dist = to.length();
    if (dist > range + 6.5) return false;
    // Check the player is actually facing the barrier and close enough.
    to.normalize();
    if (to.dot(dir) < 0.05) return false;
    const dx = this.game.player.position.x, dz = this.game.player.position.z - CAVE_Y;
    if (dz < -23.6) return false; // already inside the vault
    if (Math.abs(dx) > 8.5 || dz > 12) return false;
    const dmg = Math.max(4, damage);
    this._wallHp -= dmg;
    this.game.effects.damageNumber(new THREE.Vector3(0, CAVE_Y + 4.5 + Math.random() * 2, CAVE_Y - 23.8), Math.round(dmg), 'rock');
    this.game.effects.sparks(new THREE.Vector3((Math.random() - 0.5) * 3, CAVE_Y + 3 + Math.random() * 3, CAVE_Y - 23.6), 10);
    this.game.effects.shake(0.12);
    this.game.audio.play('mine');
    if (this._wallHp <= 0) this._breakWall();
    else {
      const f = clamp(1 - this._wallHp / this._wallHpMax, 0, 1);
      this._wallMesh.material.emissive.setHex(this.spec.accent); this._wallMesh.material.emissiveIntensity = f * 0.35;
      this.game.ui.setCaveWall(this._wallHp, this._wallHpMax);
    }
    return true;
  }

  _breakWall() {
    this._wallHp = 0; this.progress.wallBroken = true;
    this._wallGroup.visible = false;
    this.game.effects.burst(new THREE.Vector3(0, CAVE_Y + 4, CAVE_Y - 24), { count: 42, colors: [0x9a9a92, 0x6b6b65, 0xffd27a], speed: 8, life: 1.3, size: 0.5, gravity: -12, up: 2.2, spread: 1.8 });
    this.game.effects.shake(0.65);
    this.game.audio.play('demolish'); this.game.audio.play('explosion', { vol: 0.4 });
    this.game.ui.banner('Barrier Shattered', 'The relic vault lies open', 'discovery');
    this.game.ui.toast('The ancient barrier crumbles to rubble. The guardian will not be pleased.', 'success', 5);
  }

  getInteraction(player) {
    if (!this.active) return null;
    const px = player.position.x, pz = player.position.z - CAVE_Y;
    const spec = this.spec;
    if (this._relicMeshes[0]?.visible && Math.hypot(px, pz + 35) < 5.5) {
      return { type: 'caveRelic', label: `Take ${spec.relicName}`, key: 'E', icon: 'relic' };
    }
    if (pz > 29.5 && Math.hypot(px, pz - 34.5) < 5.5) {
      return { type: 'caveExit', label: `Leave ${spec.name}`, key: 'E' };
    }
    return null;
  }

  takeRelic() {
    if (!this.spec || this._relicTaken) return null;
    this._relicTaken = true; this.progress.relicTaken = true;
    const id = this.spec.relic;
    this._relicMeshes.forEach((m) => { m.visible = false; });
    const pos = new THREE.Vector3(0, CAVE_Y + 3, CAVE_Y - 35);
    this.game.effects.sparkle(pos, [0x9ee7ff, 0xffd27a, 0xffffff]);
    this.game.effects.ring(pos, 0xffd27a, 0.5, 8, 0.7);
    this.game.audio.play('relic');
    this.game.ui.banner(this.spec.relicName, 'A key to the Ashcrown Gate', 'relic');
    return id;
  }

  exit(player) {
    if (!this.active) return;
    const idx = this.index, spec = this.spec;
    // Remove guardian and despawn cave creatures
    this.game.creatures.despawnCaveCreatures();
    this.guardian = null;
    this.active = false;
    this.root.visible = false;
    const world = this.game.world, sky = world.sky;
    world.root.visible = true;
    // Restore visibility recorded on enter
    for (const [obj, vis] of this._savedVisibility) obj.visible = vis;
    sky.skyDome.visible = true; sky.stars.visible = true; sky.rain.visible = false; sky.ashPoints.visible = false;
    this.game.inCave = false;
    this.game.audio.setInCave(false);
    this.game.audio.play('caveExit');
    this.game.ui.setCave(false, null);
    // Move player back outside the cave entrance
    const entrance = world.caveEntrances[idx];
    const ex = entrance ? entrance.x : world.spawnPoint.x, ez = entrance ? entrance.z + 8 : world.spawnPoint.z;
    const ey = heightAt(ex, ez);
    player.position.set(ex, Math.max(1, ey) + 0.3, ez);
    player.velocity.set(0, 0, 0);
    player.inCave = false; player.caveZone = null; player.onGround = false;
    world.lastChunk = '';
    world.updateChunks(ex, ez, true);
    this.game.ui.toast(`You emerge from ${spec.name}.`, 'info', 4);
  }

  update(dt, player) {
    if (!this.active) return;
    this._time += dt;
    this.applyAtmosphere();
    const spec = this.spec;
    const camPos = this.game.camera.position;
    // Animate crystals & relic
    for (const c of this._crystalMeshes) { c.rotation.y += dt * 0.35; c.material.emissiveIntensity = 1.3 + Math.sin(this._time * 2.2 + (c.userData.phase || 0)) * 0.45; }
    this._relicMeshes.forEach((m, i) => { if (i === 0) { m.rotation.y += dt * 0.9; m.position.y = 3.0 + Math.sin(this._time * 1.8) * 0.22; } else m.rotation.z += dt * (0.3 + i * 0.12); });
    this._exitGlow.material.emissiveIntensity = 1.1 + Math.sin(this._time * 2.5) * 0.3;
    // Hazard pools: animate + damage
    this._hazardTick -= dt;
    if (player) {
      const lx = player.position.x, lz = player.position.z - CAVE_Y;
      let inHazard = null;
      for (const h of this._hazards) {
        if (h.mesh) h.mesh.material.emissiveIntensity = (spec.hazard === 'lava' ? 0.9 : 0.4) + Math.sin(this._time * 1.3 + h.x) * 0.16;
        if (Math.hypot(lx - h.x, lz - h.z) < h.r - 0.3) inHazard = h;
      }
      if (inHazard) {
        if (spec.hazard === 'lava' || spec.hazard === 'acid' || spec.hazard === 'void') {
          if (this._hazardTick <= 0) {
            this._hazardTick = 0.6;
            const dmg = spec.hazard === 'lava' ? 13 : spec.hazard === 'acid' ? 8 : 7;
            player.takeDamage(dmg, { name: spec.themeName, type: spec.hazard === 'lava' ? 'fire' : spec.hazard === 'acid' ? 'poison' : 'void', hazard: true });
            this.game.effects.burst(new THREE.Vector3(lx, player.position.y + 0.4, player.position.z), { count: 12, colors: spec.hazard === 'lava' ? [0xff8a3d, 0xffd27a, 0xff4a1f] : [0x9fe28c, 0xb08be6, 0xffffff], speed: 3, life: 0.6, size: 0.22, gravity: 1.5, up: 1.2 });
          }
        } else if (spec.hazard === 'water') {
          player.inCaveWater = true;
        }
      } else player.inCaveWater = false;
      if (spec.hazard === 'ice' && inHazard) player.icePatch = true;
    }
    // animate guardian handled by CreatureManager
  }
}
