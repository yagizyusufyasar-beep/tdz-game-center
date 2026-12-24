// Construction system: 46 placeable options, snapping ghost preview, support rules, stations,
// storage inventories, lighting, sleeping/respawn, drying and persistence.
import * as THREE from 'three';
import { allBuildOptions, findBuildOption, STATION_MAP, TIERS } from './BuildingData.js';
import { Inventory } from '../items/Inventory.js';
import { getItem, itemName } from '../items/ItemDatabase.js';
import { rawHeight, WATER_LEVEL, slopeAt, findLandNear } from '../world/Terrain.js';
import { clamp, damp, rand, TAU, uid } from '../core/Utils.js';

const SNAP_PIECE = 4;
const SNAP_STATION = 1;
const BUILD_OPTS = allBuildOptions();
const OPT_MAP = Object.fromEntries(BUILD_OPTS.map((o) => [o.id, o]));

const TIER_COLORS = { wood: 0x8a6945, stone: 0x8b908e, metal: 0x9aa7b2 };
const TIER_ROOF = { wood: 0xb08a52, stone: 0x6f7479, metal: 0x7f8d99 };

export class BuildingSystem {
  constructor(game) {
    this.game = game;
    this.structures = [];
    this.root = new THREE.Group();
    this.root.name = 'structures';
    game.scene.add(this.root);
    this.ghostRoot = new THREE.Group();
    this.ghostRoot.visible = false;
    game.scene.add(this.ghostRoot);
    this.buildMode = null; // { option, rot, valid, reason, x, y, z, ghost, mats }
    this.optionIndex = 0;
    this.time = 0;
    this.fxTimer = 0;
    this.dryTimer = 0;
    this.respawnId = null;
    this._matCache = new Map();
    this.ghostOption = null;
  }

  // -------------------------------------------------------------------------
  // Materials & meshes
  // -------------------------------------------------------------------------
  _mat(color, opts = {}) {
    const key = `${color}|${opts.rough ?? ''}|${opts.metal ?? ''}|${opts.emissive ?? ''}|${opts.ei ?? ''}|${opts.opacity ?? ''}`;
    if (this._matCache.has(key)) return this._matCache.get(key);
    const m = new THREE.MeshStandardMaterial({
      color, roughness: opts.rough ?? 0.82, metalness: opts.metal ?? 0.05,
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 0,
      transparent: opts.opacity != null && opts.opacity < 1, opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    });
    this._matCache.set(key, m);
    return m;
  }

  _add(group, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = shadow; m.receiveShadow = true;
    group.add(m);
    return m;
  }

  _buildStructureMesh(opt, st, ghost = false) {
    const g = new THREE.Group();
    if (opt.kind === 'piece') this._buildPiece(g, opt, st);
    else this._buildStation(g, opt, st);
    if (ghost) {
      const mats = [];
      g.traverse((o) => {
        if (o.isMesh) {
          o.material = o.material.clone();
          o.material.transparent = true; o.material.opacity = 0.55; o.material.depthWrite = false;
          o.castShadow = false; o.receiveShadow = false;
          if (o.userData.noGhostTint !== true) { o.material.emissive = new THREE.Color(0x6bff9a); o.material.emissiveIntensity = 0.35; mats.push(o.material); }
        }
        if (o.isLight) o.visible = false;
      });
      g.userData.ghostMats = mats;
    }
    return g;
  }

  _buildPiece(g, opt, st) {
    const tier = opt.tier || 'wood';
    const base = TIER_COLORS[tier] || TIER_COLORS.wood;
    const roof = TIER_ROOF[tier] || TIER_ROOF.wood;
    const wood = this._mat(base, { rough: 0.85, metal: tier === 'metal' ? 0.55 : 0.05 });
    const woodDark = this._mat(new THREE.Color(base).multiplyScalar(0.72).getHex(), { rough: 0.9, metal: tier === 'metal' ? 0.5 : 0.05 });
    const trim = this._mat(tier === 'metal' ? 0x4a535c : tier === 'stone' ? 0x707572 : 0x5c4530, { rough: 0.85 });
    const piece = opt.piece;
    if (piece === 'foundation') {
      this._add(g, new THREE.BoxGeometry(3.95, 0.34, 3.95), wood, 0, 0.17, 0);
      for (const sx of [-1.75, 1.75]) for (const sz of [-1.75, 1.75]) this._add(g, new THREE.BoxGeometry(0.4, 0.42, 0.4), trim, sx, 0.2, sz);
      // plank lines
      for (let i = -1; i <= 1; i++) this._add(g, new THREE.BoxGeometry(3.96, 0.035, 0.07), trim, 0, 0.35, i * 1.2, 0, 0, 0, false);
    } else if (piece === 'wall') {
      this._add(g, new THREE.BoxGeometry(3.9, 2.75, 0.24), wood, 0, 1.4, 0);
      for (const sx of [-1.82, 1.82]) this._add(g, new THREE.BoxGeometry(0.24, 2.95, 0.32), trim, sx, 1.48, 0);
      this._add(g, new THREE.BoxGeometry(4.0, 0.2, 0.3), trim, 0, 2.86, 0);
      for (let i = -1; i <= 1; i++) this._add(g, new THREE.BoxGeometry(3.92, 0.06, 0.27), woodDark, 0, 0.7 + i * 0.72, 0, 0, 0, 0, false);
    } else if (piece === 'doorframe') {
      for (const sx of [-1.45, 1.45]) this._add(g, new THREE.BoxGeometry(0.34, 2.8, 0.36), trim, sx, 1.4, 0);
      this._add(g, new THREE.BoxGeometry(3.6, 0.36, 0.4), trim, 0, 2.86, 0);
    } else if (piece === 'door') {
      const hinge = new THREE.Group();
      hinge.position.set(-1.25, 0, 0);
      g.add(hinge);
      g.userData.hinge = hinge;
      this._add(hinge, new THREE.BoxGeometry(2.45, 2.5, 0.14), wood, 1.25, 1.3, 0);
      this._add(hinge, new THREE.BoxGeometry(2.55, 0.2, 0.2), trim, 1.25, 2.48, 0);
      this._add(hinge, new THREE.BoxGeometry(2.55, 0.2, 0.2), trim, 1.25, 0.5, 0);
      this._add(hinge, new THREE.SphereGeometry(0.09, 8, 6), this._mat(0xd9b25c, { metal: 0.7, rough: 0.35 }), 2.2, 1.35, 0.12);
      hinge.rotation.y = st.doorOpen ? -1.45 : 0;
    } else if (piece === 'window') {
      this._add(g, new THREE.BoxGeometry(3.9, 0.95, 0.26), wood, 0, 0.62, 0);
      this._add(g, new THREE.BoxGeometry(3.9, 0.55, 0.26), wood, 0, 2.55, 0);
      for (const sx of [-1.82, 1.82]) this._add(g, new THREE.BoxGeometry(0.26, 2.9, 0.3), trim, sx, 1.48, 0);
      for (const sx of [-0.62, 0.62]) this._add(g, new THREE.BoxGeometry(0.12, 1.15, 0.2), trim, sx, 1.78, 0);
      this._add(g, new THREE.BoxGeometry(3.9, 0.12, 0.22), trim, 0, 1.78, 0);
    } else if (piece === 'ceiling') {
      this._add(g, new THREE.BoxGeometry(3.95, 0.26, 3.95), wood, 0, 0, 0);
      this._add(g, new THREE.BoxGeometry(3.96, 0.1, 0.22), trim, 0, -0.17, -1.8);
      this._add(g, new THREE.BoxGeometry(3.96, 0.1, 0.22), trim, 0, -0.17, 1.8);
    } else if (piece === 'railing') {
      for (const sx of [-1.8, 0, 1.8]) this._add(g, new THREE.BoxGeometry(0.16, 1.1, 0.16), trim, sx, 0.55, 0);
      this._add(g, new THREE.BoxGeometry(3.9, 0.14, 0.18), wood, 0, 1.08, 0);
      this._add(g, new THREE.BoxGeometry(3.9, 0.1, 0.12), trim, 0, 0.6, 0);
    } else if (piece === 'ramp') {
      this._add(g, new THREE.BoxGeometry(3.7, 0.22, 4.6), wood, 0, 0.85, 0, -0.42, 0, 0);
      for (let i = 0; i < 6; i++) this._add(g, new THREE.BoxGeometry(3.72, 0.08, 0.24), trim, 0, 0.3 + i * 0.28, -1.75 + i * 0.72, -0.42, 0, 0, false);
    } else if (piece === 'stairs') {
      for (let i = 0; i < 7; i++) {
        this._add(g, new THREE.BoxGeometry(3.3, 0.2, 0.55), i % 2 ? wood : woodDark, 0, 0.22 + i * 0.32, -1.65 + i * 0.52);
      }
      for (const sx of [-1.6, 1.6]) this._add(g, new THREE.BoxGeometry(0.16, 2.3, 3.9), trim, sx, 1.15, 0, -0.55, 0, 0);
    } else if (piece === 'pillar') {
      this._add(g, new THREE.BoxGeometry(0.95, 0.35, 0.95), trim, 0, 0.17, 0);
      this._add(g, new THREE.CylinderGeometry(0.34, 0.42, 3.1, 8), wood, 0, 1.8, 0);
      this._add(g, new THREE.BoxGeometry(0.95, 0.3, 0.95), trim, 0, 3.45, 0);
    } else if (piece === 'roof') {
      this._add(g, new THREE.ConeGeometry(3.25, 2.1, 4), this._mat(roof, { rough: 0.92 }), 0, 1.05, 0, 0, Math.PI / 4, 0);
      this._add(g, new THREE.BoxGeometry(4.05, 0.18, 4.05), woodDark, 0, 0.05, 0);
    }
  }

  _buildStation(g, opt, st) {
    const id = opt.station;
    const wood = this._mat(0x7a5a3c, { rough: 0.9 });
    const woodDark = this._mat(0x4c3826, { rough: 0.92 });
    const stone = this._mat(0x7d807c, { rough: 0.95 });
    const stoneDark = this._mat(0x5b5e5c, { rough: 0.95 });
    const metal = this._mat(0x8a949c, { rough: 0.4, metal: 0.7 });
    const hide = this._mat(0x8f6b4c, { rough: 0.95 });
    const cloth = this._mat(0x41556b, { rough: 0.95 });
    const flameMat = this._mat(0xffa23a, { emissive: 0xff7a1f, ei: 2.4, rough: 0.4 });
    const emberMat = this._mat(0xffca5c, { emissive: 0xff9a2a, ei: 1.6, rough: 0.5 });
    let flames = [];
    if (id === 'campfire') {
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; this._add(g, new THREE.DodecahedronGeometry(0.24, 0), i % 2 ? stone : stoneDark, Math.cos(a) * 0.72, 0.15, Math.sin(a) * 0.72); }
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; this._add(g, new THREE.CylinderGeometry(0.09, 0.11, 1.05, 6), woodDark, 0, 0.32, 0, 0.95, a, 0); }
      this._add(g, new THREE.SphereGeometry(0.3, 8, 6), emberMat, 0, 0.24, 0, 0, 0, 0, false);
      const f1 = this._add(g, new THREE.ConeGeometry(0.26, 0.8, 6), flameMat, 0, 0.72, 0, 0, 0, 0, false);
      const f2 = this._add(g, new THREE.ConeGeometry(0.16, 0.55, 5), emberMat, 0.12, 0.62, 0.05, 0, 0, 0.18, false);
      flames.push(f1, f2);
      if (!st.lit) { g.children.forEach((c) => { if (c === f1 || c === f2) c.visible = false; }); }
    } else if (id === 'standing_torch') {
      this._add(g, new THREE.CylinderGeometry(0.2, 0.3, 0.24, 8), stone, 0, 0.12, 0);
      this._add(g, new THREE.CylinderGeometry(0.055, 0.08, 2.3, 6), woodDark, 0, 1.25, 0);
      this._add(g, new THREE.CylinderGeometry(0.2, 0.13, 0.3, 7), metal, 0, 2.4, 0);
      const f = this._add(g, new THREE.ConeGeometry(0.19, 0.55, 6), flameMat, 0, 2.82, 0, 0, 0, 0, false);
      flames.push(f);
      if (!st.lit) f.visible = false;
    } else if (id === 'sleeping_bag') {
      this._add(g, new THREE.BoxGeometry(1.05, 0.16, 2.2), hide, 0, 0.1, 0);
      this._add(g, new THREE.BoxGeometry(1.0, 0.2, 0.6), cloth, 0, 0.2, -0.78);
      this._add(g, new THREE.SphereGeometry(0.26, 8, 6), this._mat(0xd9cbb2, { rough: 0.9 }), 0, 0.24, -1.02).scale.set(1.4, 0.45, 0.8);
    } else if (id === 'bed') {
      this._add(g, new THREE.BoxGeometry(1.35, 0.3, 2.35), woodDark, 0, 0.42, 0);
      for (const sx of [-0.6, 0.6]) for (const sz of [-1.05, 1.05]) this._add(g, new THREE.BoxGeometry(0.16, 0.55, 0.16), wood, sx, 0.27, sz);
      this._add(g, new THREE.BoxGeometry(1.42, 0.85, 0.14), wood, 0, 0.75, -1.14);
      this._add(g, new THREE.BoxGeometry(1.24, 0.22, 2.1), hide, 0, 0.68, 0);
      this._add(g, new THREE.BoxGeometry(1.18, 0.18, 0.75), cloth, 0, 0.86, 0.55);
      this._add(g, new THREE.BoxGeometry(0.85, 0.16, 0.45), this._mat(0xe4dccb, { rough: 0.9 }), 0, 0.86, -0.75);
    } else if (id === 'storage_chest') {
      this._add(g, new THREE.BoxGeometry(1.35, 0.7, 0.85), wood, 0, 0.38, 0);
      this._add(g, new THREE.BoxGeometry(1.4, 0.22, 0.9), woodDark, 0, 0.82, 0);
      for (const sx of [-0.52, 0.52]) this._add(g, new THREE.BoxGeometry(0.12, 0.78, 0.9), metal, sx, 0.42, 0);
      this._add(g, new THREE.BoxGeometry(0.2, 0.24, 0.07), this._mat(0xd9b25c, { metal: 0.7, rough: 0.3 }), 0, 0.72, 0.45);
    } else if (id === 'large_crate') {
      this._add(g, new THREE.BoxGeometry(1.75, 1.3, 1.3), wood, 0, 0.68, 0);
      this._add(g, new THREE.BoxGeometry(1.82, 0.16, 1.38), woodDark, 0, 1.38, 0);
      for (const sx of [-0.68, 0.68]) this._add(g, new THREE.BoxGeometry(0.14, 1.36, 1.36), metal, sx, 0.72, 0);
      for (const sz of [-0.5, 0.5]) this._add(g, new THREE.BoxGeometry(1.8, 0.16, 0.14), metal, 0, 0.45, sz);
      this._add(g, new THREE.BoxGeometry(0.26, 0.3, 0.08), this._mat(0xd9b25c, { metal: 0.7, rough: 0.3 }), 0, 0.95, 0.68);
    } else if (id === 'workbench') {
      this._add(g, new THREE.BoxGeometry(2.3, 0.16, 1.05), wood, 0, 1.0, 0);
      for (const sx of [-1.0, 1.0]) for (const sz of [-0.4, 0.4]) this._add(g, new THREE.BoxGeometry(0.14, 0.95, 0.14), woodDark, sx, 0.5, sz);
      this._add(g, new THREE.BoxGeometry(2.0, 0.1, 0.8), woodDark, 0, 0.42, 0);
      this._add(g, new THREE.BoxGeometry(0.16, 0.28, 0.62), metal, -0.78, 1.22, 0);
      this._add(g, new THREE.BoxGeometry(0.1, 0.5, 0.1), wood, -0.45, 1.3, 0.22, 0, 0, -0.4);
      this._add(g, new THREE.BoxGeometry(0.42, 0.14, 0.16), metal, -0.36, 1.56, 0.22, 0, 0, -0.4);
      this._add(g, new THREE.BoxGeometry(0.7, 0.09, 0.24), wood, 0.35, 1.13, -0.1, 0, 0.2, 0);
      this._add(g, new THREE.TorusGeometry(0.2, 0.05, 6, 12), this._mat(0xb08a52, { rough: 0.7 }), 0.95, 1.16, -0.25, Math.PI / 2, 0, 0);
    } else if (id === 'smithy') {
      this._add(g, new THREE.BoxGeometry(2.6, 0.55, 1.7), stone, 0, 0.28, 0);
      this._add(g, new THREE.BoxGeometry(2.2, 0.85, 1.25), stoneDark, 0, 0.92, 0);
      this._add(g, new THREE.BoxGeometry(1.5, 0.16, 0.95), emberMat, 0, 1.28, 0, 0, 0, 0, false);
      this._add(g, new THREE.BoxGeometry(0.5, 1.6, 0.5), stone, -1.05, 1.5, -0.4);
      this._add(g, new THREE.BoxGeometry(0.8, 0.22, 0.7), this._mat(0x3b3f45, { metal: 0.6, rough: 0.5 }), -1.05, 2.32, -0.4);
      // anvil
      this._add(g, new THREE.BoxGeometry(0.7, 0.2, 0.3), this._mat(0x2f3338, { metal: 0.8, rough: 0.4 }), 1.85, 0.72, 0.35);
      this._add(g, new THREE.BoxGeometry(0.38, 0.42, 0.3), woodDark, 1.85, 0.4, 0.35);
      this._add(g, new THREE.CylinderGeometry(0.08, 0.11, 0.55, 6), metal, 2.3, 0.9, 0.35, 0, 0, Math.PI / 2);
      const f = this._add(g, new THREE.ConeGeometry(0.3, 0.75, 6), flameMat, 0, 1.65, 0, 0, 0, 0, false);
      flames.push(f);
      if (!st.lit) f.visible = false;
    } else if (id === 'forge') {
      this._add(g, new THREE.BoxGeometry(2.3, 1.7, 1.8), stoneDark, 0, 0.85, 0);
      this._add(g, new THREE.BoxGeometry(1.9, 1.1, 1.9), stone, 0, 0.75, 0.05);
      const mouth = this._add(g, new THREE.BoxGeometry(1.15, 0.8, 0.12), this._mat(0x1d1614, { rough: 0.9 }), 0, 0.82, 0.93);
      const glow = this._add(g, new THREE.BoxGeometry(0.95, 0.55, 0.1), emberMat, 0, 0.7, 0.96, 0, 0, 0, false);
      this._add(g, new THREE.CylinderGeometry(0.5, 0.62, 1.9, 8), stone, 1.05, 2.4, -0.55);
      this._add(g, new THREE.CylinderGeometry(0.62, 0.5, 0.25, 8), stoneDark, 1.05, 3.4, -0.55);
      this._add(g, new THREE.BoxGeometry(0.8, 0.9, 0.08), woodDark, -0.2, 0.7, 1.0);
      const f = this._add(g, new THREE.ConeGeometry(0.28, 0.7, 6), flameMat, 0, 1.16, 0.92, 0, 0, 0, false);
      flames.push(f);
      if (!st.lit) { f.visible = false; glow.material = this._mat(0x2a201c, { rough: 0.9 }); }
    } else if (id === 'cookpot') {
      for (const a of [-0.5, 0.5]) {
        this._add(g, new THREE.BoxGeometry(0.1, 1.15, 0.1), woodDark, a, 0.58, 0.48, 0.32, 0, 0);
        this._add(g, new THREE.BoxGeometry(0.1, 1.15, 0.1), woodDark, a, 0.58, -0.48, -0.32, 0, 0);
      }
      this._add(g, new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6), metal, 0, 1.36, 0, 0, 0, Math.PI / 2);
      this._add(g, new THREE.SphereGeometry(0.5, 12, 8, 0, TAU, Math.PI * 0.42, Math.PI * 0.58), this._mat(0x3a3e42, { metal: 0.65, rough: 0.45, side: THREE.DoubleSide }), 0, 0.72, 0);
      this._add(g, new THREE.CylinderGeometry(0.48, 0.48, 0.05, 12), this._mat(0xb98a4a, { rough: 0.4 }), 0, 0.95, 0, 0, 0, 0, false);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; this._add(g, new THREE.DodecahedronGeometry(0.2, 0), i % 2 ? stone : stoneDark, Math.cos(a) * 0.52, 0.12, Math.sin(a) * 0.52); }
      const c = this._add(g, new THREE.ConeGeometry(0.15, 0.4, 5), flameMat, 0, 0.24, 0, 0, 0, 0, false);
      if (st.lit) flames.push(c); else c.visible = false;
    } else if (id === 'mortar_pestle') {
      this._add(g, new THREE.CylinderGeometry(0.55, 0.65, 0.4, 10), wood, 0, 0.42, 0);
      for (const sx of [-0.4, 0.4]) this._add(g, new THREE.BoxGeometry(0.14, 0.45, 0.14), woodDark, sx, 0.22, 0);
      this._add(g, new THREE.CylinderGeometry(0.42, 0.32, 0.42, 12), stone, 0, 0.82, 0);
      this._add(g, new THREE.CylinderGeometry(0.36, 0.36, 0.05, 12), this._mat(0x8fbf7a, { rough: 0.5, emissive: 0x3d7a3a, ei: 0.25 }), 0, 1.02, 0, 0, 0, 0, false);
      this._add(g, new THREE.CylinderGeometry(0.07, 0.11, 0.8, 6), stoneDark, 0.16, 1.28, 0.05, 0.3, 0, -0.35);
      for (let i = 0; i < 4; i++) { const a = i * 1.6; this._add(g, new THREE.SphereGeometry(0.11, 6, 5), this._mat(i % 2 ? 0xc84f55 : 0x6b8fd9, { rough: 0.6 }), Math.cos(a) * 0.75, 0.12, Math.sin(a) * 0.75); }
    } else if (id === 'drying_rack') {
      for (const sx of [-1.1, 1.1]) {
        this._add(g, new THREE.CylinderGeometry(0.07, 0.09, 2.1, 6), woodDark, sx, 1.02, -0.55, 0.25, 0, 0);
        this._add(g, new THREE.CylinderGeometry(0.07, 0.09, 2.1, 6), woodDark, sx, 1.02, 0.55, -0.25, 0, 0);
      }
      for (const sz of [-0.25, 0.25]) this._add(g, new THREE.CylinderGeometry(0.055, 0.055, 2.6, 6), wood, 0, 1.95, sz, 0, 0, Math.PI / 2);
      for (let i = 0; i < 4; i++) this._add(g, new THREE.BoxGeometry(0.3, 0.5, 0.09), this._mat(i % 2 ? 0xa34d42 : 0x8a5d3c, { rough: 0.85 }), -0.85 + i * 0.56, 1.6, 0.1 + (i % 2 ? 0.1 : -0.1), 0.12, 0, 0);
      const f = this._add(g, new THREE.ConeGeometry(0.14, 0.35, 5), flameMat, 0, 0.22, 0, 0, 0, 0, false);
      flames.push(f);
    } else if (id === 'preserving_bin') {
      this._add(g, new THREE.BoxGeometry(1.45, 1.05, 1.0), wood, 0, 0.55, 0);
      this._add(g, new THREE.BoxGeometry(1.52, 0.15, 0.12), metal, 0, 0.98, 0.5);
      this._add(g, new THREE.BoxGeometry(1.52, 0.15, 0.12), metal, 0, 0.98, -0.5);
      for (const sx of [-0.62, 0.62]) this._add(g, new THREE.BoxGeometry(0.14, 1.1, 1.06), woodDark, sx, 0.6, 0);
      this._add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.32, 9), this._mat(0x9a8d74, { rough: 0.6 }), -0.3, 1.24, 0);
      this._add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.32, 9), this._mat(0x9a8d74, { rough: 0.6 }), 0.18, 1.24, 0.05);
      this._add(g, new THREE.CylinderGeometry(0.15, 0.15, 0.26, 9), this._mat(0x6f8f6a, { rough: 0.6 }), 0.5, 1.21, -0.1);
    }
    if (flames.length) g.userData.flames = flames;
    g.userData.fireBaseY = 0.6;
  }

  // -------------------------------------------------------------------------
  // Structure lifecycle
  // -------------------------------------------------------------------------
  _createStructure(opt, x, y, z, rot, extra = {}) {
    const st = {
      id: extra.id || uid('st'), def: opt, optionId: opt.id, kind: opt.kind,

      piece: opt.piece || null, tier: opt.tier || null, stationId: opt.station || null,
      x, y, z, rot: rot || 0, hp: extra.hp ?? opt.hp, maxHp: extra.maxHp ?? opt.hp,
      lit: extra.lit ?? true, doorOpen: !!extra.doorOpen, builtAt: Date.now(),
      light: 0, role: null, warmth: 0, radius: opt.radius || 2, utility: null, respawn: false, storage: null, lightObj: null,
      _flicker: rand(0, 10),
    };
    if (opt.kind === 'station') {
      const def = STATION_MAP[opt.station] || {};
      st.stationId = opt.station;
      st.role = def.station || null;
      st.light = def.light || 0;
      st.warmth = def.warmth || 0;
      st.radius = def.radius || 2;
      st.utility = def.utility || null;
      st.respawn = !!def.respawn;
      st.foodStation = def.station || null;
      st.isStation = true;
      if (def.storage) {
        const inv = new Inventory(def.storage, { kind: 'storage' });
        inv.label = def.name;
        if (extra.storage) inv.load(extra.storage);
        st.storage = inv;
      }
    }
    const group = new THREE.Group();
    group.position.set(st.x, st.y, st.z);
    group.rotation.y = st.rot;
    st.mesh = this._buildStructureMesh(opt, st, false);
    group.add(st.mesh);
    st.group = group;
    st.mesh.userData.structureId = st.id;
    if (st.light > 0) {
      const isFire = ['campfire', 'standing_torch', 'smithy', 'forge', 'cookpot', 'drying_rack'].includes(st.stationId);
      const light = new THREE.PointLight(isFire ? 0xffa04a : 0xffd9a0, isFire ? 2.4 : 1.5, st.light * 2.2, 2);
      light.position.set(0, st.stationId === 'standing_torch' ? 2.8 : 1.4, 0);
      group.add(light);
      st.lightObj = light;
    }
    this.root.add(group);
    return st;
  }

  addStructure(st) {
    this.structures.push(st);
    return st;
  }

  placeFromOptionId(optionId, x, z, rot = 0, extra = {}) {
    const opt = OPT_MAP[optionId];
    if (!opt) return null;
    const y = extra.y ?? rawHeight(x, z);
    const st = this._createStructure(opt, x, y, z, rot, extra);
    this.addStructure(st);
    if (st.respawn) this.setRespawn(st);
    return st;
  }

  removeStructure(st, opts = {}) {
    const i = this.structures.indexOf(st);
    if (i < 0) return;
    this.structures.splice(i, 1);
    if (st.group?.parent) st.group.parent.remove(st.group);
    if (this.respawnId === st.id) {
      this.respawnId = null;
      const alt = this.structures.find((s) => s.respawn);
      if (alt) this.respawnId = alt.id;
    }
    if (!opts.silent) {
      const p = new THREE.Vector3(st.x, st.y + 0.6, st.z);
      this.game.effects?.burst?.(p, { count: 18, colors: [0xcdbfa5, 0x8a6945, 0x9a9a92], speed: 4, life: 0.9, size: 0.35, gravity: -9, up: 1.4, spread: 0.8 });
      this.game.effects?.dust?.(p, 8);
      this.game.audio?.play?.('demolish', { vol: 0.8 });
    }
  }

  damageStructure(st, amount, source = {}) {
    if (!st || amount <= 0) return;
    st.hp = Math.max(0, st.hp - amount);
    this.game.effects?.sparks?.(new THREE.Vector3(st.x, st.y + 1, st.z), 6);
    this.game.effects?.damageNumber?.(new THREE.Vector3(st.x, st.y + 2.2, st.z), Math.round(amount), 'rock');
    if (st.hp <= 0) {
      this.game.ui?.toast?.(`${st.def.name} was destroyed!`, 'danger', 4);
      this.removeStructure(st);
    }
  }

  repairStructure(st, amount, player) {
    if (!st || st.hp >= st.maxHp) return false;
    const add = Math.min(st.maxHp - st.hp, amount);
    st.hp += add;
    this.game.effects?.heal?.(new THREE.Vector3(st.x, st.y + 1, st.z), 6);
    this.game.audio?.play?.('build', { vol: 0.5 });
    return true;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------
  get(id) { return this.structures.find((s) => s.id === id) || null; }

  getNearbyStations(pos, radius = 9) {
    const out = new Set();
    for (const st of this.structures) {
      if (!st.role || st.hp <= 0) continue;
      if (Math.hypot(st.x - pos.x, st.z - pos.z) <= radius + (st.radius || 0) * 0.5) out.add(st.role);
    }
    return out;
  }

  getNearestStructure(pos, maxDist = 4.5, filter = null) {
    let best = null, bd = maxDist;
    for (const st of this.structures) {
      if (filter && !filter(st)) continue;
      const d = Math.hypot(st.x - pos.x, st.z - pos.z);
      const rr = st.radius || 1.5;
      const lim = maxDist + rr * 0.75;
      if (d < lim && d - rr * 0.5 < bd) { bd = d - rr * 0.5; best = st; }
    }
    return best;
  }

  getAimedStructure(origin, dir, maxDist = 4.2) {
    let best = null, bs = maxDist;
    for (const st of this.structures) {
      const cx = st.x, cy = st.y + 1.2, cz = st.z;
      const to = new THREE.Vector3(cx - origin.x, cy - origin.y, cz - origin.z);
      const t = to.dot(dir);
      if (t < 0 || t > maxDist) continue;
      const perp = to.addScaledVector(dir, -t).length();
      const rr = Math.max(1.1, (st.radius || 2) + 0.2);
      if (perp < rr && t < bs) { bs = t; best = st; }
    }
    return best;
  }

  isOnStructure(pos) {
    if (!pos) return false;
    for (const st of this.structures) {
      if (!st.piece) continue;
      if (!['foundation', 'ceiling', 'ramp', 'stairs'].includes(st.piece)) continue;
      if (Math.abs(pos.x - st.x) < 2.05 && Math.abs(pos.z - st.z) < 2.05 && Math.abs(pos.y - (st.y + (st.piece === 'ceiling' ? 2.9 : 0.34))) < 1.2) return true;
    }
    return false;
  }

  setRespawn(st) {
    this.respawnId = st.id;
    this.game.ui?.toast?.(`Respawn point set: ${st.def.name}.`, 'info', 3);
  }

  getRespawnPos() {
    const st = this.get(this.respawnId);
    if (!st) return null;
    return { x: st.x + 1.2, y: rawHeight(st.x + 1.2, st.z + 1.2) + 0.2, z: st.z + 1.2 };
  }

  getNearestRespawn(pos, maxDist = 4.5) {
    return this.getNearestStructure(pos, maxDist, (s) => !!s.respawn);
  }

  // -------------------------------------------------------------------------
  // Build mode
  // -------------------------------------------------------------------------
  get options() { return BUILD_OPTS; }

  enterBuildMode(optionId = null) {
    if (optionId) {
      const idx = BUILD_OPTS.findIndex((o) => o.id === optionId);
      if (idx >= 0) this.optionIndex = idx;
    }
    const opt = BUILD_OPTS[this.optionIndex];
    this.buildMode = { option: opt, rot: 0, valid: false, reason: '', x: 0, y: 0, z: 0 };
    this._rebuildGhost();
    this.ghostRoot.visible = true;
    this.game.ui?.toast?.('Build mode — LMB place, R rotate, wheel next piece, RMB / B cancel.', 'info', 4);
    return this.buildMode;
  }

  exitBuildMode() {
    this.buildMode = null;
    this.ghostRoot.visible = false;
    this.ghostRoot.clear();
  }

  selectOption(optionId) {
    const idx = BUILD_OPTS.findIndex((o) => o.id === optionId);
    if (idx < 0) return;
    this.optionIndex = idx;
    if (this.buildMode) {
      this.buildMode.option = BUILD_OPTS[idx]; this.buildMode.rot = 0;
      this._rebuildGhost();
    }
  }

  cycleOption(dir = 1) {
    this.optionIndex = (this.optionIndex + dir + BUILD_OPTS.length) % BUILD_OPTS.length;
    if (this.buildMode) {
      this.buildMode.option = BUILD_OPTS[this.optionIndex]; this.buildMode.rot = 0;
      this._rebuildGhost();
    }
    this.game.audio?.play?.('uiClick', { vol: 0.4 });
    return this.buildMode?.option;
  }

  rotateBuild() {
    if (!this.buildMode) return;
    this.buildMode.rot += Math.PI / 2;
    this._rebuildGhost();
  }

  _rebuildGhost() {
    const bm = this.buildMode; if (!bm) return;
    this.ghostRoot.clear();
    const temp = { doorOpen: false, lit: true };
    bm.ghost = this._buildStructureMesh(bm.option, temp, true);
    bm.mats = bm.ghost.userData.ghostMats || [];
    this.ghostRoot.add(bm.ghost);
    this.ghostRoot.rotation.y = bm.rot;
  }

  _anchoredGrid(x, z, anchor) {
    if (anchor) {
      return { x: anchor.x + Math.round((x - anchor.x) / SNAP_PIECE) * SNAP_PIECE, z: anchor.z + Math.round((z - anchor.z) / SNAP_PIECE) * SNAP_PIECE };
    }
    return { x: Math.round(x / 2) * 2, z: Math.round(z / 2) * 2 };
  }

  _supportPieceNear(x, z, maxDist = 6.2) {
    for (const st of this.structures) {
      if (st.kind !== 'piece') continue;
      if (!['wall', 'doorframe', 'window', 'pillar'].includes(st.piece)) continue;
      if (Math.hypot(st.x - x, st.z - z) <= maxDist) return st;
    }
    return null;
  }

  _computeCandidate() {
    const bm = this.buildMode, player = this.game.player, camera = this.game.camera;
    const opt = bm.option;
    // Ray-march look direction onto terrain.
    const origin = camera.position.clone();
    const dir = player.getLookDir(new THREE.Vector3());
    let px = player.position.x - Math.sin(player.camYaw) * 4, pz = player.position.z - Math.cos(player.camYaw) * 4;
    if (dir.y < -0.02) {
      let t = 1.0, found = false;
      while (t < 16) {
        const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
        const h = rawHeight(x, z);
        if (y <= h + 0.1) { px = x; pz = z; found = true; break; }
        t += 0.5;
      }
      if (!found) { px = player.position.x + dir.x * 6; pz = player.position.z + dir.z * 6; }
    }
    // Clamp reach
    const dx = px - player.position.x, dz = pz - player.position.z;
    const dd = Math.hypot(dx, dz);
    const maxReach = 9.5;
    if (dd > maxReach) { px = player.position.x + dx / dd * maxReach; pz = player.position.z + dz / dd * maxReach; }
    // Snap
    let nx, nz;
    let anchor = null;
    if (opt.kind === 'piece') {
      for (const st of this.structures) {
        if (st.kind === 'piece' && Math.hypot(st.x - px, st.z - pz) < 16) {
          if (!anchor || Math.hypot(st.x - px, st.z - pz) < Math.hypot(anchor.x - px, anchor.z - pz)) anchor = st;
        }
      }
      const g = this._anchoredGrid(px, pz, anchor);
      nx = g.x; nz = g.z;
    } else {
      nx = Math.round(px / SNAP_STATION) * SNAP_STATION;
      nz = Math.round(pz / SNAP_STATION) * SNAP_STATION;
    }
    let ny = rawHeight(nx, nz);
    const piece = opt.piece;
    if (piece === 'ceiling' || piece === 'roof') ny += 2.95;
    bm.x = nx; bm.y = ny; bm.z = nz;
    // Validity checks
    let valid = true, reason = '';
    const inv = player.inventory;
    const missing = [];
    for (const [id, qty] of Object.entries(opt.cost)) {
      const have = inv.countItem(id);
      if (have < qty) missing.push(`${itemName(id)} ${have}/${qty}`);
    }
    if (missing.length) { valid = false; reason = `Missing: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`; }
    const rawHere = rawHeight(nx, nz);
    if (valid && rawHere < WATER_LEVEL + 0.25) { valid = false; reason = 'Cannot build in deep water'; }
    if (valid && slopeAt(nx, nz) > 1.3) { valid = false; reason = 'Ground is too steep'; }
    if (valid && player.inCave) { valid = false; reason = 'Cannot build inside caves'; }
    if (valid && Math.hypot(nx - player.position.x, nz - player.position.z) < 1.3) { valid = false; reason = 'Too close to yourself'; }
    if (valid && opt.kind === 'piece') {
      if (piece === 'door') {
        const frame = this.structures.find((s) => s.kind === 'piece' && s.piece === 'doorframe' && Math.hypot(s.x - nx, s.z - nz) < 2.6);
        if (!frame) { valid = false; reason = 'Doors need a doorframe on the same spot'; }
      }
      if (piece === 'ceiling' || piece === 'roof') {
        if (!this._supportPieceNear(nx, nz)) { valid = false; reason = `Needs a nearby ${piece === 'roof' ? 'pillar' : 'wall or pillar'} for support`; }
      }
      // duplicate piece at the same cell
      if (valid) {
        const dup = this.structures.find((s) => s.kind === 'piece' && s.piece === piece && s.tier === opt.tier && Math.hypot(s.x - nx, s.z - nz) < 0.9);
        if (dup) { valid = false; reason = 'Something is already built there'; }
      }
      if (valid && piece !== 'foundation' && piece !== 'door') {
        // pieces other than doors may overlap foundations, but not other non-door pieces
        const conflict = this.structures.find((s) => s.kind === 'piece' && Math.hypot(s.x - nx, s.z - nz) < 0.9 && s.piece !== 'foundation' && !(piece === 'foundation'));
        if (conflict) { valid = false; reason = 'Blocked by another structure'; }
      }
    } else if (valid && opt.kind === 'station') {
      const near = this.structures.find((s) => Math.hypot(s.x - nx, s.z - nz) < 1.7);
      if (near) { valid = false; reason = 'Too close to another structure'; }
    }
    bm.valid = valid; bm.reason = reason;
    return bm;
  }

  updatePreview() {
    const bm = this.buildMode; if (!bm) return;
    this._computeCandidate();
    this.ghostRoot.position.set(bm.x, bm.y, bm.z);
    this.ghostRoot.rotation.y = bm.rot;
    if (bm.ghost) {
      const col = bm.valid ? 0x6bff9a : 0xff5a4a;
      for (const m of bm.mats) { m.emissive.setHex(col); m.emissiveIntensity = 0.35 + Math.sin(this.time * 6) * 0.1; }
      // Point flame meshes at the build state; hide flames when not litness
    }
    if (bm.option.kind === 'station' && bm.ghost?.userData?.flames) {
      for (const f of bm.ghost.userData.flames) f.visible = bm.valid;
    }
  }

  placeCurrent() {
    const bm = this.buildMode; if (!bm) return false;
    this._computeCandidate();
    if (!bm.valid) {
      this.game.audio?.play?.('uiError', { vol: 0.5 });
      this.game.ui?.toast?.(bm.reason || 'Cannot build here', 'warning', 2.5);
      return false;
    }
    const opt = bm.option, player = this.game.player, inv = player.inventory;
    for (const [id, qty] of Object.entries(opt.cost)) {
      if (inv.countItem(id) < qty) { this.game.ui?.toast?.(`Missing ${itemName(id)}`, 'warning'); return false; }
    }
    for (const [id, qty] of Object.entries(opt.cost)) inv.removeItem(id, qty);
    const st = this._createStructure(opt, bm.x, bm.y, bm.z, bm.rot);
    this.structures.push(st);
    if (st.respawn) this.setRespawn(st);
    // Feedback
    const pos = new THREE.Vector3(st.x, st.y + 0.5, st.z);
    this.game.effects?.dust?.(pos, 8);
    this.game.effects?.ring?.(pos, 0xffd27a, 0.3, 3.2, 0.4);
    this.game.audio?.play?.('place', { vol: 0.8 });
    const key = opt.kind === 'station' ? opt.station : opt.piece;
    this.game.missions?.record?.('build', key, 1);
    this.game.missions?.record?.('build', 'any', 1);
    // Leveling / tracking for a few build-related missions
    if (st.role === 'workbench') this.game.ui?.toast?.(`Workbench built — crafting stations nearby: Workbench.`, 'success', 3);
    // Rebuild ghost for next placement (materials may have run out)
    this._computeCandidate();
    return true;
  }

  // -------------------------------------------------------------------------
  // Interactions
  // -------------------------------------------------------------------------
  getInteraction(player) {
    // Aimed structure first for storage / doors / sleeping
    const origin = player.getEyePosition(new THREE.Vector3());
    const dir = player.getLookDir(new THREE.Vector3());
    let st = this.getAimedStructure(origin, dir, 4.6);
    if (!st) st = this.getNearestStructure(player.position, 3.2, (s) => !!s.storage || s.piece === 'door' || !!s.respawn);
    if (!st) return null;
    if (st.storage) return { type: 'structureStorage', structure: st, label: `Open ${st.def.name}`, key: 'E', icon: 'chest' };
    if (st.piece === 'door') return { type: 'door', structure: st, label: st.doorOpen ? 'Close Door' : 'Open Door', key: 'E' };
    if (st.respawn) return { type: 'sleep', structure: st, label: `Sleep in ${st.def.name}`, key: 'E' };
    return null;
  }

  toggleDoor(st) {
    if (!st || st.piece !== 'door') return;
    st.doorOpen = !st.doorOpen;
    const hinge = st.mesh?.userData?.hinge;
    if (hinge) hinge.rotation.y = st.doorOpen ? -1.45 : 0;
    this.game.audio?.play?.('uiOpen', { vol: 0.5 });
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------
  update(dt) {
    this.time += dt;
    if (this.buildMode) this.updatePreview();
    this.fxTimer -= dt;
    const fxTick = this.fxTimer <= 0;
    if (fxTick) this.fxTimer = 0.28;
    const player = this.game.player;
    const px = player ? player.position.x : 0, pz = player ? player.position.z : 0;
    for (const st of this.structures) {
      // Flicker lights & flames
      if (st.lightObj) {
        const fl = 0.85 + Math.sin(this.time * 9 + st._flicker) * 0.08 + Math.sin(this.time * 23.7 + st._flicker * 2) * 0.05;
        st.lightObj.intensity = (st.lit ? 2.35 : 0) * fl;
        st.lightObj.visible = st.lit;
      }
      const flames = st.mesh?.userData?.flames;
      if (flames) {
        for (let i = 0; i < flames.length; i++) {
          const f = flames[i];
          f.visible = st.lit;
          if (st.lit) {
            f.scale.y = 1 + Math.sin(this.time * 11 + i * 2.1 + st._flicker) * 0.22;
            f.scale.x = 1 + Math.sin(this.time * 8 + i) * 0.1;
            f.rotation.y = this.time * 1.5 + i;
          }
        }
      }
      if (fxTick && st.lit && st.light > 0) {
        const d = Math.hypot(st.x - px, st.z - pz);
        if (d < 55 && this.game.effects?.embers) {
          const fireY = st.y + (st.stationId === 'standing_torch' ? 2.7 : st.stationId === 'forge' ? 1.2 : 0.9);
          this.game.effects.embers(new THREE.Vector3(st.x + rand(-0.2, 0.2), fireY, st.z + rand(-0.2, 0.2)), 1);
        }
      }
    }
    // Drying racks convert raw meat to jerky over time.
    this.dryTimer -= dt;
    if (this.dryTimer <= 0) {
      this.dryTimer = 6;
      for (const st of this.structures) {
        if (st.utility !== 'drying' || !st.storage) continue;
        const inv = st.storage;
        for (let i = 0; i < inv.slots.length; i++) {
          const s = inv.slots[i];
          if (s && s.id === 'raw_meat') {
            const left = inv.addItem('jerky', 1, {});
            if (left === 0) { inv.removeFromSlot(i, 1); st._dried = (st._dried || 0) + 1; }
            break;
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  serialize() {
    return {
      respawnId: this.respawnId,
      structures: this.structures.map((st) => ({
        id: st.id, optionId: st.optionId, x: st.x, y: st.y, z: st.z, rot: st.rot, hp: Math.round(st.hp), maxHp: st.maxHp,
        lit: st.lit, doorOpen: st.doorOpen, builtAt: st.builtAt,
        storage: st.storage ? st.storage.serialize() : null,
      })),
    };
  }

  load(data) {
    this.exitBuildMode();
    for (const st of [...this.structures]) this.removeStructure(st, { silent: true });
    this.respawnId = null;
    if (!data) return;
    for (const d of data.structures || []) {
      const opt = OPT_MAP[d.optionId];
      if (!opt) continue;
      try {
        const st = this._createStructure(opt, d.x, d.y, d.z, d.rot || 0, {
          id: d.id, hp: d.hp, maxHp: d.maxHp, lit: d.lit, doorOpen: d.doorOpen, storage: d.storage, builtAt: d.builtAt,
        });
        this.structures.push(st);
        st._flicker = rand(0, 10);
      } catch (e) { console.warn('Failed to restore structure', d.optionId, e); }
    }
    this.respawnId = data.respawnId && this.get(data.respawnId) ? data.respawnId : (this.structures.find((s) => s.respawn)?.id || null);
  }

  reset() {
    this.exitBuildMode();
    for (const st of [...this.structures]) this.removeStructure(st, { silent: true });
    this.respawnId = null;
    this.time = 0;
  }
}
