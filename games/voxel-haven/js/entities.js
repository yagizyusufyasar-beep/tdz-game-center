/* Voxel Haven — physics, particles, blocky animals & hostile creatures */
(function () {
  'use strict';
  const VH = window.VH;
  const B = VH.B, BLOCKS = VH.BLOCKS;
  const { clamp, hashString, mulberry32 } = VH.Noise;
  const TAU = Math.PI * 2;

  // ============================================================
  // Physics helpers (AABB vs voxels)
  // ============================================================
  const Physics = {
    collides(world, x, y, z, hw, h) {
      const e = 1e-4;
      const minX = Math.floor(x - hw + e), maxX = Math.floor(x + hw - e);
      const minY = Math.floor(y + e), maxY = Math.floor(y + h - e);
      const minZ = Math.floor(z - hw + e), maxZ = Math.floor(z + hw - e);
      for (let by = minY; by <= maxY; by++) {
        if (by < 0) return true;
        if (by >= VH.WORLD.HEIGHT) continue;
        for (let bz = minZ; bz <= maxZ; bz++) {
          for (let bx = minX; bx <= maxX; bx++) {
            const id = world.getBlock(bx, by, bz);
            if (id && BLOCKS[id].solid) return true;
          }
        }
      }
      return false;
    },

    // moves pos by motion.x/y/z, resolving collisions. Returns collision flags.
    move(world, pos, motion, hw, h) {
      const res = { hitX: false, hitY: false, hitZ: false, onGround: false, ceiling: false };
      const maxStep = 0.28;
      // X
      if (motion.x !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(motion.x) / maxStep));
        const d = motion.x / steps;
        for (let i = 0; i < steps; i++) {
          pos.x += d;
          if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) {
            const before = pos.x;
            pos.x = d > 0 ? Math.floor(pos.x + hw) - hw - 0.0001 : Math.floor(pos.x - hw) + 1 + hw + 0.0001;
            if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) pos.x = before - d;
            res.hitX = true; break;
          }
        }
      }
      // Z
      if (motion.z !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(motion.z) / maxStep));
        const d = motion.z / steps;
        for (let i = 0; i < steps; i++) {
          pos.z += d;
          if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) {
            const before = pos.z;
            pos.z = d > 0 ? Math.floor(pos.z + hw) - hw - 0.0001 : Math.floor(pos.z - hw) + 1 + hw + 0.0001;
            if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) pos.z = before - d;
            res.hitZ = true; break;
          }
        }
      }
      // Y
      if (motion.y !== 0) {
        const steps = Math.max(1, Math.ceil(Math.abs(motion.y) / maxStep));
        const d = motion.y / steps;
        for (let i = 0; i < steps; i++) {
          pos.y += d;
          if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) {
            const before = pos.y;
            if (d < 0) pos.y = Math.floor(pos.y) + 1.0001;
            else pos.y = Math.floor(pos.y + h) - h - 0.0001;
            if (Physics.collides(world, pos.x, pos.y, pos.z, hw, h)) pos.y = before - d;
            res.hitY = true;
            if (d < 0) res.onGround = true; else res.ceiling = true;
            break;
          }
        }
      }
      if (!res.onGround && motion.y <= 0.0001) {
        res.onGround = Physics.collides(world, pos.x, pos.y - 0.04, pos.z, hw, h);
      }
      return res;
    },

    blockSolid(world, x, y, z) {
      const id = world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
      return !!(id && BLOCKS[id].solid);
    }
  };
  VH.Physics = Physics;

  // ============================================================
  // Particles (instanced little cubes)
  // ============================================================
  class ParticleSystem {
    constructor(scene) {
      this.MAX = 420;
      this.ptr = 0;
      this.list = [];
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this.mesh = new THREE.InstancedMesh(geo, mat, this.MAX);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = false;
      this.mesh.receiveShadow = false;
      this.dummy = new THREE.Object3D();
      this.tmpColor = new THREE.Color();
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      for (let i = 0; i < this.MAX; i++) {
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        this.mesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
        this.list.push({ active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, maxLife: 1, size: 0.1, gravity: 16, collide: true, rot: new THREE.Euler(), rotSpeed: new THREE.Vector3(), shrink: true });
      }
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
      scene.add(this.mesh);
    }

    clear() {
      this.dummy.scale.setScalar(0.0001);
      for (let i = 0; i < this.MAX; i++) {
        const p = this.list[i]; p.active = false; p.life = 0;
        this.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    spawn(opts) {
      const i = this.ptr;
      this.ptr = (this.ptr + 1) % this.MAX;
      const p = this.list[i];
      p.active = true;
      p.pos.copy(opts.pos);
      p.vel.set(opts.vx || 0, opts.vy || 0, opts.vz || 0);
      p.life = p.maxLife = opts.life || 0.7;
      p.size = opts.size || 0.09;
      p.gravity = opts.gravity == null ? 18 : opts.gravity;
      p.collide = !!opts.collide;
      p.shrink = opts.shrink !== false;
      p.rot.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
      p.rotSpeed.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
      p.color = opts.color || 0xffffff;
      this.tmpColor.setHex(p.color);
      this.mesh.setColorAt(i, this.tmpColor);
      this.mesh.instanceColor.needsUpdate = true;
      // write initial matrix immediately
      this._writeMatrix(i, p, 1);
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    _writeMatrix(i, p, scaleMul) {
      const d = this.dummy;
      d.position.copy(p.pos);
      d.rotation.copy(p.rot);
      d.scale.setScalar(Math.max(0.0001, p.size * scaleMul));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }

    burst(pos, color, count, opts) {
      opts = opts || {};
      const speed = opts.speed == null ? 3.2 : opts.speed;
      const up = opts.up == null ? 2.4 : opts.up;
      const spread = opts.spread == null ? 0.22 : opts.spread;
      for (let k = 0; k < count; k++) {
        this.spawn({
          pos: { x: pos.x + (Math.random() - 0.5) * spread * 2, y: pos.y + (Math.random() - 0.5) * spread * 2, z: pos.z + (Math.random() - 0.5) * spread * 2 },
          vx: (Math.random() - 0.5) * speed * 2, vy: up + Math.random() * up, vz: (Math.random() - 0.5) * speed * 2,
          life: (opts.life || 0.75) * (0.6 + Math.random() * 0.6),
          size: (opts.size || 0.085) * (0.6 + Math.random() * 0.8),
          gravity: opts.gravity == null ? 18 : opts.gravity,
          collide: opts.collide !== false,
          color: Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color
        });
      }
    }

    explosion(pos) {
      const gray = [0x55565c, 0x6d6e75, 0x3e3f45, 0x8a8b90];
      const fire = [0xffb347, 0xff7b2e, 0xffe08a, 0xf04e24];
      this.burst(pos, gray, 26, { speed: 6.5, up: 3.6, size: 0.32, life: 1.45, gravity: -1.2, collide: false, shrink: true });
      this.burst(pos, fire, 18, { speed: 7.5, up: 4.2, size: 0.26, life: 0.65, gravity: 1.5, collide: false, shrink: true });
      this.burst(pos, [0x2b2b30, 0x4a3a30], 12, { speed: 4, up: 2, size: 0.2, life: 1.1, gravity: 12, collide: true });
    }

    poof(pos, color, count) {
      this.burst(pos, color || 0xdddddd, count || 12, { speed: 2.0, up: 1.6, size: 0.13, life: 0.75, gravity: -0.8, collide: false });
    }

    update(dt, world) {
      let changed = false;
      for (let i = 0; i < this.MAX; i++) {
        const p = this.list[i];
        if (!p.active) continue;
        changed = true;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this._writeMatrix(i, p, 0);
          continue;
        }
        p.vel.y -= p.gravity * dt;
        const nx = p.pos.x + p.vel.x * dt, ny = p.pos.y + p.vel.y * dt, nz = p.pos.z + p.vel.z * dt;
        if (p.collide && world) {
          if (Physics.blockSolid(world, nx, ny - p.size * 0.5, p.pos.z)) {
            p.vel.y = -p.vel.y * 0.28; p.vel.x *= 0.6; p.vel.z *= 0.6;
            if (Math.abs(p.vel.y) < 0.6) p.vel.y = 0;
          } else p.pos.y = ny;
          if (!Physics.blockSolid(world, nx, p.pos.y, p.pos.z)) p.pos.x = nx; else p.vel.x *= -0.3;
          if (!Physics.blockSolid(world, p.pos.x, p.pos.y, nz)) p.pos.z = nz; else p.vel.z *= -0.3;
        } else {
          p.pos.x = nx; p.pos.y = ny; p.pos.z = nz;
        }
        p.rot.x += p.rotSpeed.x * dt; p.rot.y += p.rotSpeed.y * dt; p.rot.z += p.rotSpeed.z * dt;
        const t = p.life / p.maxLife;
        const sc = p.shrink ? Math.min(1, t * 2.8) : 1;
        this._writeMatrix(i, p, sc);
      }
      if (changed) this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  VH.ParticleSystem = ParticleSystem;

  // ============================================================
  // Mob definitions & face textures
  // ============================================================
  const MOB_DEFS = {
    pig: { name: 'Pig', hostile: false, health: 10, speed: 1.55, fleeSpeed: 3.1, halfW: 0.34, height: 1.1, drops: [{ id: 'raw_meat', min: 1, max: 2 }], face: 'pig', sound: 'mob_pig', soundRate: [5, 11], poofColor: 0xf2a3a8 },
    cow: { name: 'Cow', hostile: false, health: 14, speed: 1.4, fleeSpeed: 2.9, halfW: 0.43, height: 1.45, drops: [{ id: 'raw_meat', min: 1, max: 3 }], face: 'cow', sound: 'mob_cow', soundRate: [6, 13], poofColor: 0x5b3c28 },
    sheep: { name: 'Sheep', hostile: false, health: 10, speed: 1.5, fleeSpeed: 3.0, halfW: 0.4, height: 1.36, drops: [{ id: 'raw_meat', min: 1, max: 2 }, { id: 'white_wool', min: 1, max: 1 }], face: 'sheep', sound: 'mob_sheep', soundRate: [5, 12], poofColor: 0xece7db },
    chicken: { name: 'Chicken', hostile: false, health: 5, speed: 1.85, fleeSpeed: 3.2, halfW: 0.24, height: 0.85, drops: [{ id: 'raw_meat', min: 1, max: 1 }], face: 'chicken', sound: 'mob_chicken', soundRate: [6, 13], poofColor: 0xf5f5ef },
    zombie: { name: 'Zombie', hostile: true, health: 20, speed: 2.05, fleeSpeed: 2.05, halfW: 0.31, height: 1.84, damage: 3, attackRange: 1.65, attackCooldown: 1.25, drops: [{ id: 'rotten_flesh', min: 1, max: 1, chance: 0.65 }], face: 'zombie', sound: 'mob_zombie', soundRate: [4, 9], burns: true, knockResist: 0.42, poofColor: 0x5d8b4d },
    creeper: { name: 'Creeper', hostile: true, health: 16, speed: 1.85, fleeSpeed: 1.85, halfW: 0.3, height: 1.8, damage: 0, drops: [], face: 'creeper', sound: 'creeper_hiss', soundRate: [40, 60], burns: false, knockResist: 0.3, poofColor: 0x4c9b44 }
  };
  VH.MOB_DEFS = MOB_DEFS;

  const faceCache = {};
  function getFaceTexture(kind) {
    if (faceCache[kind]) return faceCache[kind];
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const rng = mulberry32(hashString('face-' + kind) + 77);
    const P = (px, py, w, h, col) => { x.fillStyle = col; x.fillRect(px, py, w, h); };
    const noise = (cols) => { for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) { x.fillStyle = cols[Math.floor(rng() * cols.length)]; x.fillRect(xx, yy, 1, 1); } };
    if (kind === 'pig') {
      noise(['#f2a3a8', '#ee9ba1', '#f5abb0', '#e9969d']);
      P(3, 6, 3, 3, '#fbf5ee'); P(11, 6, 3, 3, '#fbf5ee'); P(5, 8, 1, 1, '#2a2022'); P(11, 8, 1, 1, '#2a2022');
      P(2, 9, 2, 1, '#e58a93'); P(13, 9, 2, 1, '#e58a93'); P(2, 4, 4, 1, '#d9848c'); P(10, 4, 4, 1, '#d9848c');
    } else if (kind === 'cow') {
      noise(['#5b3c28', '#523522', '#64432e', '#4c301e']);
      P(6, 0, 4, 16, '#e9e2d4'); P(5, 8, 6, 8, '#e9e2d4'); P(7, 0, 2, 8, '#f3eee3');
      P(3, 6, 3, 3, '#f8f4ec'); P(11, 6, 3, 3, '#f8f4ec'); P(5, 7, 1, 2, '#1d1715'); P(11, 7, 1, 2, '#1d1715');
      P(5, 11, 6, 4, '#d5968d'); P(6, 12, 1, 2, '#6c3c3b'); P(9, 12, 1, 2, '#6c3c3b');
      P(2, 4, 4, 1, '#3a2517'); P(10, 4, 4, 1, '#3a2517');
    } else if (kind === 'sheep') {
      noise(['#f0ebe0', '#e7e1d5', '#f6f2e9']);
      P(2, 5, 12, 11, '#7a6b5c'); P(4, 6, 3, 3, '#f7f2e8'); P(10, 6, 3, 3, '#f7f2e8');
      P(5, 7, 2, 2, '#1f1b18'); P(10, 7, 2, 2, '#1f1b18');
      P(6, 11, 4, 2, '#4e4137'); P(5, 12, 6, 3, '#6d5d50'); P(7, 13, 2, 1, '#3c3129');
      for (let i = 0; i < 16; i += 2) P(i, 0, 2, 7, '#efeae0');
      P(0, 4, 3, 9, '#ece6db'); P(13, 4, 3, 9, '#ece6db');
    } else if (kind === 'chicken') {
      noise(['#f6f6f1', '#eeeFe8', '#fbfbf7', '#e8e8e1'.toLowerCase()]);
      P(3, 6, 2, 3, '#1e1b18'); P(11, 6, 2, 3, '#1e1b18'); P(3, 6, 1, 1, '#ffffff'); P(11, 6, 1, 1, '#ffffff');
      P(2, 10, 3, 2, '#f2b3b3'); P(11, 10, 3, 2, '#f2b3b3'); P(6, 11, 4, 2, '#e2a12a'); P(7, 12, 2, 1, '#bc7c1c');
    } else if (kind === 'zombie') {
      noise(['#5e8b4f', '#588347', '#648f53', '#527c43']);
      P(0, 0, 16, 5, '#2f3a2e'); P(2, 4, 3, 2, '#2f3a2e'); P(7, 4, 2, 3, '#2f3a2e'); P(11, 4, 3, 2, '#2f3a2e');
      P(3, 6, 4, 4, '#1b231a'); P(9, 6, 4, 4, '#1b231a');
      P(4, 7, 2, 1, '#9db75b'); P(10, 7, 2, 1, '#9db75b');
      P(7, 9, 2, 2, '#456738'); P(5, 12, 6, 2, '#26331f'); P(6, 12, 1, 1, '#c6c98b'); P(9, 12, 1, 1, '#c6c98b');
      P(2, 10, 1, 2, '#456738'); P(13, 10, 1, 2, '#456738');
    } else if (kind === 'creeper') {
      noise(['#4fa64a', '#489a43', '#57ae51', '#418f3d', '#62b65c']);
      P(2, 5, 4, 4, '#0f140e'); P(10, 5, 4, 4, '#0f140e');
      P(6, 8, 4, 4, '#0f140e'); P(4, 11, 3, 4, '#0f140e'); P(9, 11, 3, 4, '#0f140e');
      P(3, 5, 1, 1, '#1f3a1c'); P(11, 5, 1, 1, '#1f3a1c');
      P(0, 0, 2, 2, '#3f8c3b'); P(14, 13, 2, 3, '#3f8c3b'); P(13, 0, 3, 2, '#63b55d');
    } else {
      noise(['#d0d0d0', '#bdbdbd', '#dddddd']);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    faceCache[kind] = tex;
    return tex;
  }

  const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

  class RigBuilder {
    constructor(mob, faceKind) {
      this.group = new THREE.Group();
      this.mats = new Map();
      this.materials = [];
      this.faceMat = new THREE.MeshLambertMaterial({ map: getFaceTexture(faceKind) });
      this.materials.push(this.faceMat);
      this.head = null; this.legs = []; this.arms = []; this.parts = {};
    }
    mat(color) {
      let m = this.mats.get(color);
      if (!m) {
        m = new THREE.MeshLambertMaterial({ color });
        this.mats.set(color, m); this.materials.push(m);
      }
      return m;
    }
    box(parent, w, h, d, x, y, z, color, opts) {
      const mesh = new THREE.Mesh(UNIT_BOX, this.mat(color));
      mesh.scale.set(w, h, d); mesh.position.set(x, y, z);
      if (opts && opts.rot) mesh.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    faceBox(parent, w, h, d, x, y, z, color) {
      const side = this.mat(color);
      const mesh = new THREE.Mesh(UNIT_BOX, [side, side, side, side, this.faceMat, side]);
      mesh.scale.set(w, h, d); mesh.position.set(x, y, z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    pivot(parent, x, y, z) {
      const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
    }
    leg(parent, x, z, w, h, d, color, yTop) {
      const p = this.pivot(parent, x, yTop == null ? h : yTop, z);
      this.box(p, w, h, d, 0, -h / 2, 0, color);
      this.legs.push(p);
      return p;
    }
  }

  function buildPigRig(mob) {
    const b = new RigBuilder(mob, 'pig'); const root = b.group;
    b.box(root, 0.62, 0.48, 0.95, 0, 0.68, -0.04, '#f2a3a8');
    b.box(root, 0.635, 0.2, 0.32, 0, 0.79, -0.26, '#e69198');
    b.box(root, 0.42, 0.14, 0.2, 0, 0.94, 0.08, '#f6b0b4');
    const head = b.pivot(root, 0, 0.84, 0.42); b.head = head;
    b.faceBox(head, 0.5, 0.46, 0.44, 0, 0.02, 0.22, '#f2a3a8');
    b.box(head, 0.28, 0.16, 0.1, 0, -0.1, 0.46, '#e08790');
    b.box(head, 0.06, 0.04, 0.02, -0.06, -0.1, 0.515, '#a75c68'); b.box(head, 0.06, 0.04, 0.02, 0.06, -0.1, 0.515, '#a75c68');
    b.box(head, 0.14, 0.13, 0.08, -0.18, 0.27, 0.1, '#e9959c', { rot: [0, 0, 0.28] });
    b.box(head, 0.14, 0.13, 0.08, 0.18, 0.27, 0.1, '#e9959c', { rot: [0, 0, -0.28] });
    b.leg(root, -0.2, 0.26, 0.16, 0.46, 0.16, '#e9959c', 0.46);
    b.leg(root, 0.2, 0.26, 0.16, 0.46, 0.16, '#f2a3a8', 0.46);
    b.leg(root, -0.2, -0.36, 0.16, 0.46, 0.16, '#e9959c', 0.46);
    b.leg(root, 0.2, -0.36, 0.16, 0.46, 0.16, '#f2a3a8', 0.46);
    const tail = b.pivot(root, 0, 0.82, -0.54); b.box(tail, 0.07, 0.07, 0.16, 0, 0, -0.07, '#e69198', { rot: [0.5, 0, 0] }); b.parts.tail = tail;
    return b;
  }
  function buildCowRig(mob) {
    const b = new RigBuilder(mob, 'cow'); const root = b.group;
    b.box(root, 0.78, 0.62, 1.18, 0, 0.96, 0, '#5b3c28');
    b.box(root, 0.795, 0.34, 0.36, 0, 0.83, -0.22, '#e9e2d4');
    b.box(root, 0.795, 0.3, 0.34, 0, 1.1, 0.2, '#e9e2d4');
    b.box(root, 0.36, 0.2, 1.185, 0, 1.22, -0.15, '#5b3c28');
    const head = b.pivot(root, 0, 1.04, 0.58); b.head = head;
    b.faceBox(head, 0.54, 0.5, 0.46, 0, 0.05, 0.22, '#5b3c28');
    b.box(head, 0.32, 0.17, 0.13, 0, -0.1, 0.47, '#d5968d');
    b.box(head, 0.05, 0.05, 0.02, -0.07, -0.08, 0.545, '#6c3c3b'); b.box(head, 0.05, 0.05, 0.02, 0.07, -0.08, 0.545, '#6c3c3b');
    b.box(head, 0.08, 0.1, 0.08, -0.25, 0.36, 0.1, '#e0d8c3'); b.box(head, 0.08, 0.1, 0.08, 0.25, 0.36, 0.1, '#e0d8c3');
    b.box(head, 0.14, 0.08, 0.1, -0.32, 0.16, 0.08, '#4a3020', { rot: [0, 0, 0.3] }); b.box(head, 0.14, 0.08, 0.1, 0.32, 0.16, 0.08, '#4a3020', { rot: [0, 0, -0.3] });
    b.leg(root, -0.27, 0.42, 0.19, 0.65, 0.19, '#5b3c28', 0.65);
    b.leg(root, 0.27, 0.42, 0.19, 0.65, 0.19, '#5b3c28', 0.65);
    b.leg(root, -0.27, -0.42, 0.19, 0.65, 0.19, '#5b3c28', 0.65);
    b.leg(root, 0.27, -0.42, 0.19, 0.65, 0.19, '#5b3c28', 0.65);
    const tail = b.pivot(root, 0, 1.08, -0.59); b.box(tail, 0.06, 0.5, 0.06, 0, -0.22, -0.04, '#4a3020', { rot: [-0.15, 0, 0] }); b.box(tail, 0.11, 0.14, 0.11, 0, -0.48, -0.08, '#2f2016'); b.parts.tail = tail;
    return b;
  }
  function buildSheepRig(mob) {
    const b = new RigBuilder(mob, 'sheep'); const root = b.group;
    b.box(root, 0.72, 0.62, 0.98, 0, 0.82, 0, '#ece7db');
    b.box(root, 0.5, 0.22, 0.6, 0, 1.16, -0.05, '#f0ece2');
    b.box(root, 0.14, 0.44, 0.62, -0.35, 0.84, 0, '#e4dfd4');
    b.box(root, 0.14, 0.44, 0.62, 0.35, 0.84, 0, '#e4dfd4');
    b.box(root, 0.52, 0.44, 0.16, 0, 0.88, -0.5, '#e4dfd4');
    b.box(root, 0.56, 0.42, 0.16, 0, 0.86, 0.5, '#f0ece2');
    const head = b.pivot(root, 0, 0.99, 0.5); b.head = head;
    b.faceBox(head, 0.38, 0.4, 0.36, 0, 0, 0.2, '#7a6b5c');
    b.box(head, 0.44, 0.22, 0.42, 0, 0.23, 0.18, '#ece7db');
    b.box(head, 0.12, 0.12, 0.16, -0.24, 0.08, 0.16, '#e4dfd4'); b.box(head, 0.12, 0.12, 0.16, 0.24, 0.08, 0.16, '#e4dfd4');
    b.leg(root, -0.21, 0.31, 0.15, 0.56, 0.15, '#5f5347', 0.55);
    b.leg(root, 0.21, 0.31, 0.15, 0.56, 0.15, '#5f5347', 0.55);
    b.leg(root, -0.21, -0.32, 0.15, 0.56, 0.15, '#5f5347', 0.55);
    b.leg(root, 0.21, -0.32, 0.15, 0.56, 0.15, '#5f5347', 0.55);
    return b;
  }
  function buildChickenRig(mob) {
    const b = new RigBuilder(mob, 'chicken'); const root = b.group;
    b.box(root, 0.34, 0.32, 0.48, 0, 0.4, 0, '#f5f5ef');
    b.box(root, 0.06, 0.23, 0.34, -0.195, 0.42, -0.02, '#e6e6df'); b.box(root, 0.06, 0.23, 0.34, 0.195, 0.42, -0.02, '#e6e6df');
    b.box(root, 0.18, 0.2, 0.16, 0, 0.58, -0.24, '#f5f5ef', { rot: [-0.55, 0, 0] });
    const head = b.pivot(root, 0, 0.55, 0.19); b.head = head;
    b.faceBox(head, 0.24, 0.24, 0.22, 0, 0.07, 0.06, '#f5f5ef');
    b.box(head, 0.12, 0.06, 0.13, 0, 0.02, 0.21, '#f0a92e');
    b.box(head, 0.07, 0.09, 0.06, 0, -0.07, 0.18, '#d83a32');
    b.box(head, 0.05, 0.09, 0.14, 0, 0.23, 0.04, '#d83a32'); b.box(head, 0.05, 0.07, 0.08, 0, 0.21, -0.05, '#c4302a');
    const l1 = b.leg(root, -0.09, 0.02, 0.05, 0.27, 0.05, '#e5b23c', 0.27);
    const l2 = b.leg(root, 0.09, 0.02, 0.05, 0.27, 0.05, '#e5b23c', 0.27);
    b.box(l1, 0.14, 0.04, 0.17, 0, -0.25, 0.05, '#e5b23c'); b.box(l2, 0.14, 0.04, 0.17, 0, -0.25, 0.05, '#e5b23c');
    return b;
  }
  function buildZombieRig(mob) {
    const b = new RigBuilder(mob, 'zombie'); const root = b.group;
    b.leg(root, -0.145, 0, 0.24, 0.76, 0.26, '#2f3d63', 0.76);
    b.leg(root, 0.145, 0, 0.24, 0.76, 0.26, '#2f3d63', 0.76);
    b.box(root, 0.52, 0.62, 0.28, 0, 1.07, 0, '#3e7c78');
    b.box(root, 0.535, 0.09, 0.295, 0, 0.82, 0, '#5a4332');
    b.box(root, 0.24, 0.16, 0.292, -0.1, 1.16, 0.0, '#356c69');
    const aL = b.pivot(root, -0.355, 1.27, 0); const aR = b.pivot(root, 0.355, 1.27, 0);
    b.box(aL, 0.21, 0.64, 0.21, 0, -0.3, 0, '#5d8b4d'); b.box(aL, 0.235, 0.25, 0.235, 0, -0.11, 0, '#3e7c78');
    b.box(aR, 0.21, 0.64, 0.21, 0, -0.3, 0, '#5d8b4d'); b.box(aR, 0.235, 0.25, 0.235, 0, -0.11, 0, '#3e7c78');
    aL.rotation.x = -1.32; aR.rotation.x = -1.32;
    b.arms.push(aL, aR);
    const head = b.pivot(root, 0, 1.37, 0); b.head = head;
    b.faceBox(head, 0.44, 0.44, 0.44, 0, 0.18, 0.02, '#5e8b4f');
    b.box(head, 0.47, 0.12, 0.47, 0, 0.42, 0.0, '#2f3a2e');
    b.box(head, 0.47, 0.22, 0.12, 0, 0.31, -0.18, '#2f3a2e');
    b.box(head, 0.05, 0.15, 0.42, -0.235, 0.26, -0.03, '#2f3a2e'); b.box(head, 0.05, 0.15, 0.42, 0.235, 0.26, -0.03, '#2f3a2e');
    return b;
  }
  function buildCreeperRig(mob) {
    const b = new RigBuilder(mob, 'creeper'); const root = b.group;
    b.leg(root, -0.17, 0.24, 0.24, 0.43, 0.24, '#4c9b44', 0.43);
    b.leg(root, 0.17, 0.24, 0.24, 0.43, 0.24, '#4c9b44', 0.43);
    b.leg(root, -0.17, -0.24, 0.24, 0.43, 0.24, '#46923f', 0.43);
    b.leg(root, 0.17, -0.24, 0.24, 0.43, 0.24, '#46923f', 0.43);
    b.box(root, 0.5, 0.82, 0.34, 0, 0.86, 0, '#4c9b44');
    b.box(root, 0.52, 0.16, 0.35, 0, 1.08, 0, '#3f8a3b');
    b.box(root, 0.52, 0.12, 0.35, 0, 0.7, 0, '#3f8a3b');
    b.box(root, 0.2, 0.16, 0.36, -0.12, 0.92, 0, '#58a94f');
    b.box(root, 0.22, 0.14, 0.36, 0.12, 1.2, 0, '#58a94f');
    const head = b.pivot(root, 0, 1.25, 0); b.head = head;
    b.faceBox(head, 0.5, 0.5, 0.46, 0, 0.25, 0.03, '#4fa64a');
    b.box(head, 0.24, 0.12, 0.47, -0.15, 0.46, 0.02, '#58ac51');
    b.box(head, 0.18, 0.12, 0.47, 0.18, 0.02, 0.02, '#428e3d');
    return b;
  }
  const RIG_BUILDERS = { pig: buildPigRig, cow: buildCowRig, sheep: buildSheepRig, chicken: buildChickenRig, zombie: buildZombieRig, creeper: buildCreeperRig };

  function wrapAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }
  function angleLerp(a, b, t) { return a + wrapAngle(b - a) * t; }

  // ============================================================
  // Mob
  // ============================================================
  class Mob {
    constructor(manager, type, x, y, z) {
      this.manager = manager;
      this.type = type;
      this.def = MOB_DEFS[type];
      this.pos = new THREE.Vector3(x, y, z);
      this.vel = new THREE.Vector3();
      this.knock = new THREE.Vector3();
      this.home = new THREE.Vector3(x, y, z);
      this.health = this.def.health; this.maxHealth = this.def.health;
      this.yaw = Math.random() * TAU; this.facingYaw = this.yaw;
      this.seed = Math.random() * 10;
      this.age = 0; this.dead = false; this.onGround = false;
      this.moving = false; this.fleeTimer = 0; this.aiTimer = 0.4 + Math.random() * 2.0;
      this.walkPhase = Math.random() * 6; this.walkAmt = 0; this.lastX = x; this.lastZ = z;
      this.attackCooldown = 0; this.hurtFlash = 0; this.flashMode = '';
      this.fuseActive = false; this.fuse = 0; this.fuseSoundPlayed = false;
      this.burnTimer = 0; this.burnCheck = 0; this.exposed = true; this.stuckTimer = 0;
      this.soundTimer = 2 + Math.random() * 8;
      this.rig = (RIG_BUILDERS[type] || buildPigRig)(this);
      this.rig.group.position.copy(this.pos);
      this.rig.group.rotation.y = this.yaw;
      manager.scene.add(this.rig.group);
    }

    get center() { return new THREE.Vector3(this.pos.x, this.pos.y + this.def.height * 0.5, this.pos.z); }

    setFlash(r, g, b) {
      for (const m of this.rig.materials) m.emissive.setRGB(r, g, b);
    }

    update(dt, player, env) {
      if (this.dead) return;
      this.age += dt;
      this.hurtFlash = Math.max(0, this.hurtFlash - dt);
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      this.stuckTimer = Math.max(0, this.stuckTimer - dt);
      const world = this.manager.world;
      const def = this.def;
      const px = player ? player.pos.x : this.pos.x, pz = player ? player.pos.z : this.pos.z;
      const dxp = px - this.pos.x, dzp = pz - this.pos.z;
      const distP = Math.hypot(dxp, dzp);
      let speedWanted = 0, moveX = 0, moveZ = 0;
      let desiredFacing = this.facingYaw;

      if (def.hostile) {
        desiredFacing = this._hostileAI(dt, player, env, distP, dxp, dzp);
        const beforeX = this.pos.x, beforeZ = this.pos.z;
        // movement applied inside hostileAI via _move; compute actual speed after
        speedWanted = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ) / Math.max(dt, 0.0001);
      } else {
        desiredFacing = this._passiveAI(dt, player, world, distP, dxp, dzp);
        const beforeX = this.lastX, beforeZ = this.lastZ;
        speedWanted = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ) / Math.max(dt, 0.0001);
      }
      if (this.dead || !this.rig) return this.facingYaw;

      // facing
      const turn = this.def.hostile ? 9 : 6;
      this.facingYaw = angleLerp(this.facingYaw, desiredFacing, Math.min(1, turn * dt));
      this.rig.group.position.copy(this.pos);
      this.rig.group.rotation.y = this.facingYaw;

      // walking animation
      this.walkAmt += (Math.min(1, speedWanted / 1.5) - this.walkAmt) * Math.min(1, dt * 8);
      this.walkPhase += dt * (2.0 + Math.min(speedWanted, 4.5) * 3.3);
      this._animate(dt, speedWanted);

      // emissive flash (hit / creeper fuse)
      let mode = '';
      if (this.fuseActive) {
        const v = Math.max(0, Math.sin(this.age * 26 + this.seed)) * (0.35 + (1.6 - this.fuse) * 0.5);
        this.setFlash(v, v, v); mode = 'fuse';
      } else if (this.hurtFlash > 0) {
        this.setFlash(0.55, 0.04, 0.04); mode = 'hurt';
      } else if (this.flashMode !== '') {
        this.setFlash(0, 0, 0);
      }
      this.flashMode = mode;

      // ambient sounds
      this.soundTimer -= dt;
      if (this.soundTimer <= 0) {
        const rate = def.soundRate || [6, 12];
        this.soundTimer = rate[0] + Math.random() * (rate[1] - rate[0]);
        const pd = player ? Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z) : 99;
        if (pd < 19 && def.sound !== 'creeper_hiss') {
          this.manager.audio.play(def.sound, { vol: clamp(1 - pd / 24, 0.08, 0.8) * 0.55, pitch: 0.86 + Math.random() * 0.28 });
        }
      }
      this.lastX = this.pos.x; this.lastZ = this.pos.z;
    }

    _passiveAI(dt, player, world, distP, dxp, dzp) {
      const def = this.def;
      this.aiTimer -= dt;
      if (this.fleeTimer > 0) {
        this.fleeTimer -= dt;
        const away = Math.atan2(-dxp, -dzp) + Math.sin(this.age * 3 + this.seed) * 0.35;
        this.yaw = away;
        if (this._safeAhead(world, Math.sin(this.yaw), Math.cos(this.yaw))) {
          this._move(dt, Math.sin(this.yaw), Math.cos(this.yaw), def.fleeSpeed);
        } else { this.yaw += 1.5; this._move(dt, 0, 0, 0); }
        this.moving = true;
        if (this.fleeTimer <= 0) this.aiTimer = 0.2;
        return this.yaw;
      }
      const dhx = this.home.x - this.pos.x, dhz = this.home.z - this.pos.z;
      const distHome = Math.hypot(dhx, dhz);
      if (distHome > 22 || (distP > 34)) {
        this.yaw = Math.atan2(dhx, dhz); this.moving = true; this.aiTimer = 1.2;
      } else if (this.aiTimer <= 0) {
        this.aiTimer = 1.4 + Math.random() * 3.6;
        if (Math.random() < 0.62) {
          this.moving = true;
          this.yaw = Math.random() * TAU;
        } else { this.moving = false; }
      }
      if (this.moving) {
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        if (this._safeAhead(world, fx, fz) || distHome > 22) {
          // if far from home and direct path blocked, still try jumping
          this._move(dt, fx, fz, def.speed);
        } else {
          this.stuckTimer += dt;
          if (this.stuckTimer > 0.25) { this.yaw += 1.1 + Math.random() * 2.0; this.stuckTimer = 0; }
          this._move(dt, 0, 0, 0);
        }
      } else {
        this._move(dt, 0, 0, 0);
      }
      return this.yaw;
    }

    _safeAhead(world, dx, dz) {
      const hw = this.def.halfW;
      const ax = Math.floor(this.pos.x + dx * (hw + 0.65));
      const az = Math.floor(this.pos.z + dz * (hw + 0.65));
      const fy = Math.floor(this.pos.y + 0.01);
      const b0 = world.getBlock(ax, fy, az), b1 = world.getBlock(ax, fy + 1, az);
      if (b0 && BLOCKS[b0].solid && b1 && BLOCKS[b1].solid) return false;
      if (b0 === B.WATER || b1 === B.WATER) return false;
      let support = false;
      for (let d = 1; d <= 3; d++) {
        const id = world.getBlock(ax, fy - d, az);
        if (id === B.WATER) return false;
        if (id && BLOCKS[id].solid) { support = true; break; }
      }
      return support;
    }

    _move(dt, wx, wz, speed) {
      const world = this.manager.world;
      const def = this.def;
      const hw = def.halfW;
      // horizontal wish + knockback
      this.knock.x *= Math.exp(-dt * 5.2); this.knock.z *= Math.exp(-dt * 5.2);
      const vx = wx * speed + this.knock.x, vz = wz * speed + this.knock.z;
      const inWater = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.35), Math.floor(this.pos.z)) === B.WATER;
      if (inWater) {
        this.vel.y += (2.8 - this.vel.y) * Math.min(1, dt * 4);
      } else {
        this.vel.y -= 25 * dt;
        if (this.vel.y < -32) this.vel.y = -32;
      }
      const res = Physics.move(world, this.pos, { x: vx * dt, y: this.vel.y * dt, z: vz * dt }, hw, def.height);
      if (res.hitY) { if (this.vel.y < 0) { this.onGround = true; this.vel.y = 0; } else this.vel.y = 0; }
      this.onGround = res.onGround;
      if (res.hitX) this.knock.x *= -0.15;
      if (res.hitZ) this.knock.z *= -0.15;
      if ((res.hitX || res.hitZ) && (wx !== 0 || wz !== 0) && this.onGround) {
        // obstacle -> jump if it's a 1-block step or closed, bonk on walls
        const testY = this.pos.y + 1.08;
        const blockedAtOne = Physics.collides(world, this.pos.x + wx * 0.45, testY, this.pos.z + wz * 0.45, hw, def.height * 0.8);
        if (!blockedAtOne) {
          this.vel.y = 8.1;
          this.onGround = false;
        } else {
          // turn around when stuck; creeper/zombie will retry
          if (this.fuseActive) { this.onGround = true; }
        }
      }
      return res;
    }

    _lineOfSightBlocked(world, tx, ty, tz) {
      // sample along the line; mostly about whether we need to jump
      const steps = Math.max(1, Math.ceil(Math.hypot(tx - this.pos.x, tz - this.pos.z)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = this.pos.x + (tx - this.pos.x) * t, z = this.pos.z + (tz - this.pos.z) * t;
        const id = world.getBlock(Math.floor(x), Math.floor(this.pos.y + 0.9), Math.floor(z));
        if (id && BLOCKS[id].solid) return true;
      }
      return false;
    }

    _hostileAI(dt, player, env, distP, dxp, dzp) {
      const def = this.def, world = this.manager.world;
      const playerAlive = player && !player.dead;
      if (!playerAlive) { this._move(dt, 0, 0, 0); return this.yaw; }
      // burning in daylight
      if (def.burns) {
        this.burnCheck -= dt;
        if (this.burnCheck <= 0) {
          this.burnCheck = 0.4;
          this.exposed = this._isExposed(world);
        }
        if (this.exposed && env.dayFactor > 0.5 && env.sunny > 0.45) {
          this.burnTimer += dt;
          if (this.burnTimer >= 1.0) {
            this.burnTimer = 0;
            this.damage(2, player, true);
            if (this.dead) return this.yaw;
            const c = this.center;
            this.manager.particles.burst(c, [0xff9a2e, 0xffcf5c, 0x5a5a5a], 5, { speed: 0.8, up: 1.2, size: 0.12, life: 0.55, gravity: -1.5, collide: false });
          }
        } else this.burnTimer = 0;
      }
      if (distP > 26) {
        // idle wander near home
        this.aiTimer -= dt;
        if (this.aiTimer <= 0) { this.aiTimer = 1.5 + Math.random() * 3; this.moving = Math.random() < 0.5; if (this.moving) this.yaw = Math.random() * TAU; }
        if (this.moving) this._move(dt, Math.sin(this.yaw), Math.cos(this.yaw), def.speed * 0.5);
        else this._move(dt, 0, 0, 0);
        return this.yaw;
      }
      // chase player
      const targetYaw = Math.atan2(dxp, dzp);
      this.yaw = angleLerp(this.yaw, targetYaw, Math.min(1, dt * 6));
      this.moving = true;

      if (this.type === 'creeper') {
        if (this.fuseActive) {
          this.fuse -= dt;
          this._move(dt, 0, 0, 0);
          if (distP > 6.0) { this.fuseActive = false; this.fuse = 0; }
          if (this.fuse <= 0) {
            this._explode(player);
          }
          return this.yaw;
        }
        if (distP < 3.1) {
          this.fuseActive = true; this.fuse = 1.55;
          this.manager.audio.play('creeper_hiss', { vol: 0.95 });
          this._move(dt, 0, 0, 0);
          return this.yaw;
        }
        this._move(dt, Math.sin(this.yaw), Math.cos(this.yaw), def.speed);
        return this.yaw;
      }

      // zombie
      const dy = Math.abs((player.pos.y + 0.9) - (this.pos.y + 0.9));
      if (distP <= def.attackRange && dy < 1.9) {
        if (this.attackCooldown <= 0) {
          this.attackCooldown = def.attackCooldown;
          player.damage(def.damage, 'Zombie', this.pos);
          this.manager.audio.play('hit', { vol: 0.85 });
          // little lunge
          this.rig.arms.forEach(a => a.rotation.x = -1.72);
        }
        this._move(dt, 0, 0, 0);
      } else {
        const speed = distP > 14 ? def.speed * 1.12 : def.speed;
        this._move(dt, Math.sin(this.yaw), Math.cos(this.yaw), speed);
      }
      return this.yaw;
    }

    _isExposed(world) {
      const bx = Math.floor(this.pos.x), bz = Math.floor(this.pos.z);
      const startY = Math.floor(this.pos.y + this.def.height);
      for (let y = startY; y < VH.WORLD.HEIGHT; y++) {
        const id = world.getBlock(bx, y, bz);
        if (!id) continue;
        const b = BLOCKS[id];
        if (b.opaque || id === B.OAK_LEAVES || id === B.BIRCH_LEAVES || id === B.SPRUCE_LEAVES) return false;
      }
      return true;
    }

    _explode(player) {
      const c = new THREE.Vector3(this.pos.x, this.pos.y + 0.9, this.pos.z);
      this.manager.explode(c, 3.1, this, player);
      this.dead = true;
      this.manager.removeMob(this, true);
    }

    _animate(dt, speed) {
      const rig = this.rig;
      const amp = Math.min(1, speed / 1.6) * 0.62;
      if (this.type === 'zombie') {
        const sw = Math.sin(this.age * 2.1 + this.seed) * 0.06;
        const lunge = this.attackCooldown > this.def.attackCooldown - 0.28 ? Math.sin((1 - (this.attackCooldown - (this.def.attackCooldown - 0.28)) / 0.28) * Math.PI) * -0.45 : 0;
        rig.arms[0].rotation.x = -1.32 + sw + lunge; rig.arms[1].rotation.x = -1.32 - sw + lunge;
        rig.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(this.walkPhase + (i % 2 === 0 ? 0 : Math.PI)) * amp * 0.85; });
        rig.head.rotation.x = 0.08 + Math.sin(this.age * 1.3 + this.seed) * 0.04;
        rig.head.rotation.y = Math.sin(this.age * 0.9 + this.seed) * 0.16;
        rig.group.position.y = this.pos.y + Math.abs(Math.sin(this.walkPhase)) * 0.025 * (amp / 0.62);
      } else if (this.type === 'creeper') {
        rig.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(this.walkPhase * 1.25 + (i === 0 || i === 3 ? 0 : Math.PI)) * amp * 1.15; });
        rig.head.rotation.y = Math.sin(this.age * 0.8 + this.seed) * 0.14;
        rig.head.rotation.x = this.fuseActive ? 0.12 : 0;
      } else {
        rig.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(this.walkPhase + (i % 2 === 0 ? 0 : Math.PI)) * amp; });
        let look = Math.sin(this.age * 0.7 + this.seed) * 0.25;
        if (!this.moving && this.fleeTimer <= 0 && this.manager.game && this.manager.game.player) {
          const p = this.manager.game.player;
          const ddx = p.pos.x - this.pos.x, ddz = p.pos.z - this.pos.z;
          const dist = Math.hypot(ddx, ddz);
          if (dist < 8 && dist > 0.3) look = clamp(wrapAngle(Math.atan2(ddx, ddz) - this.facingYaw), -0.7, 0.7);
        } else if (this.fleeTimer > 0) look = 0;
        rig.head.rotation.y += (look - rig.head.rotation.y) * Math.min(1, dt * 4.5);
        rig.head.rotation.x = Math.sin(this.age * 1.1 + this.seed) * 0.055 + (this.type === 'chicken' ? Math.sin(this.walkPhase * 2) * 0.12 * amp : 0);
        if (rig.parts.tail) rig.parts.tail.rotation.z = Math.sin(this.age * 2.4 + this.seed) * 0.28 + Math.sin(this.walkPhase) * 0.12;
        if (this.type === 'chicken') rig.group.position.y = this.pos.y;
      }
    }

    damage(amount, source, quiet) {
      if (this.dead) return;
      this.health -= amount;
      this.hurtFlash = 0.22;
      if (source && source.x != null) {
        // source may be player.pos or mob.pos; knock away
        const dx = this.pos.x - source.x, dz = this.pos.z - source.z;
        const d = Math.hypot(dx, dz) || 1;
        const k = 5.2 * (this.def.knockResist || 0.55);
        this.knock.x += (dx / d) * k; this.knock.z += (dz / d) * k;
        this.vel.y = Math.max(this.vel.y, 3.0 * (this.def.knockResist || 0.55) + 1.0);
      }
      if (!this.def.hostile) this.fleeTimer = 4.2;
      if (this.health <= 0) {
        this.die(source);
      } else if (!quiet) {
        if (this.type === 'cow') this.manager.audio.play('mob_cow', { vol: 0.7, pitch: 1.15 });
        else if (this.type === 'pig') this.manager.audio.play('mob_pig', { vol: 0.7, pitch: 1.2 });
        else if (this.type === 'sheep') this.manager.audio.play('mob_sheep', { vol: 0.7, pitch: 1.2 });
      }
    }

    die(source) {
      if (this.dead) return;
      this.dead = true;
      const c = this.center;
      this.manager.particles.poof(c, this.def.poofColor, 16);
      const rng = Math.random;
      const drops = [];
      for (const d of this.def.drops || []) {
        if (d.chance !== undefined && rng() > d.chance) continue;
        const min = d.min || 1, max = d.max || min;
        drops.push({ id: d.id, count: min + Math.floor(rng() * (max - min + 1)) });
      }
      this.manager.onMobDeath(this, drops, source);
      this.manager.removeMob(this, true);
    }
  }

  // ============================================================
  // Mob Manager
  // ============================================================
  class MobManager {
    constructor(scene, world, particles, audio, game) {
      this.scene = scene; this.world = world; this.particles = particles; this.audio = audio; this.game = game;
      this.mobs = [];
      this.maxPassive = 9; this.maxHostile = 9;
      this.spawnTimer = 1.2;
      this.PASSIVE_WEIGHTS = [['pig', 0.3], ['cow', 0.24], ['sheep', 0.28], ['chicken', 0.18]];
    }

    clear() {
      for (const m of this.mobs) {
        if (m.rig && m.rig.group.parent) this.scene.remove(m.rig.group);
        if (m.rig) for (const mat of m.rig.materials) mat.dispose();
      }
      this.mobs = [];
      this.spawnTimer = 1.2;
    }

    removeMob(mob, silent) {
      if (mob.rig && mob.rig.group.parent) this.scene.remove(mob.rig.group);
      if (mob.rig) for (const mat of mob.rig.materials) mat.dispose();
      mob.dead = true;
      mob.rig = null;
      if (!silent) this.mobs = this.mobs.filter(m => m !== mob);
    }

    onMobDeath(mob, drops, source) {
      if (this.game && this.game.onMobKilled) this.game.onMobKilled(mob, drops, source);
    }

    count(hostile) {
      let n = 0; for (const m of this.mobs) if (!m.dead && m.def.hostile === hostile) n++;
      return n;
    }

    spawnMob(type, x, y, z) {
      const m = new Mob(this, type, x, y, z);
      this.mobs.push(m);
      return m;
    }

    _findSurfaceSpot(wx, wz, allowGrounds) {
      if (!this.world.isLoaded(wx, wz)) return null;
      for (let y = VH.WORLD.HEIGHT - 4; y >= VH.WORLD.SEA + 1; y--) {
        const id = this.world.getBlock(wx, y, wz);
        if (!id) continue;
        const b = BLOCKS[id];
        if (b.render === 'cross') continue;
        if (!b.solid) return null;
        if (!allowGrounds.includes(id)) return null;
        const a1 = this.world.getBlock(wx, y + 1, wz), a2 = this.world.getBlock(wx, y + 2, wz);
        if (a1 === B.WATER || a2 === B.WATER) return null;
        if (BLOCKS[a1].solid || BLOCKS[a2].solid) return null;
        return { x: wx + 0.5, y: y + 1.001, z: wz + 0.5, top: id, wy: y };
      }
      return null;
    }

    populateInitial(center, count) {
      const grass = [B.GRASS];
      const types = ['pig', 'cow', 'sheep', 'chicken'];
      let made = 0, tries = 0;
      while (made < count && tries++ < 80) {
        const a = Math.random() * TAU, d = 6 + Math.random() * 16;
        const wx = Math.floor(center.x + Math.cos(a) * d), wz = Math.floor(center.z + Math.sin(a) * d);
        const spot = this._findSurfaceSpot(wx, wz, grass);
        if (!spot) continue;
        const type = types[Math.floor(Math.random() * types.length)];
        this.spawnMob(type, spot.x, spot.y, spot.z);
        made++;
      }
      // if not enough grass nearby, try scanning around for any surface
      if (made === 0) {
        for (let dz = -8; dz <= 8 && made < count; dz += 2) for (let dx = -8; dx <= 8 && made < count; dx += 2) {
          const spot = this._findSurfaceSpot(Math.floor(center.x) + dx, Math.floor(center.z) + dz, [B.GRASS, B.SAND]);
          if (spot) { this.spawnMob(types[made % types.length], spot.x, spot.y, spot.z); made++; }
        }
      }
      return made;
    }

    update(dt, player, env) {
      env = env || {};
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 1.7;
        if (env.allowSpawning !== false && player) {
          if (env.dayFactor > 0.32 && this.count(false) < this.maxPassive) this.trySpawnPassive(player, env);
          if (env.dayFactor < 0.24 && env.allowHostile !== false && this.count(true) < this.maxHostile) this.trySpawnHostile(player, env);
        }
      }
      for (const mob of this.mobs) {
        if (mob.dead) continue;
        mob.update(dt, player, env);
      }
      // despawn far mobs
      if (player && !env.noDespawn) {
        for (const mob of this.mobs) {
          if (mob.dead) continue;
          const d = Math.hypot(mob.pos.x - player.pos.x, mob.pos.z - player.pos.z);
          if (d > 62) { mob.dead = true; this.removeMob(mob, true); }
        }
      }
      if (this.mobs.some(m => m.dead)) this.mobs = this.mobs.filter(m => !m.dead);
    }

    trySpawnPassive(player, env) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const a = Math.random() * TAU, d = 13 + Math.random() * 22;
        const wx = Math.floor(player.pos.x + Math.cos(a) * d), wz = Math.floor(player.pos.z + Math.sin(a) * d);
        const spot = this._findSurfaceSpot(wx, wz, [B.GRASS]);
        if (!spot) continue;
        let r = Math.random(), type = 'pig';
        for (const [t, w] of this.PASSIVE_WEIGHTS) { if (r <= w) { type = t; break; } r -= w; }
        const groupN = 1 + Math.floor(Math.random() * 3);
        this.spawnMob(type, spot.x, spot.y, spot.z);
        for (let g = 1; g < groupN; g++) {
          const ox = Math.floor((Math.random() - 0.5) * 6), oz = Math.floor((Math.random() - 0.5) * 6);
          if (Math.abs(ox) + Math.abs(oz) < 1) continue;
          if (this.count(false) >= this.maxPassive) break;
          const s2 = this._findSurfaceSpot(Math.floor(spot.x) + ox, Math.floor(spot.z) + oz, [B.GRASS]);
          if (s2) this.spawnMob(type, s2.x, s2.y, s2.z);
        }
        return true;
      }
      return false;
    }

    trySpawnHostile(player, env) {
      for (let attempt = 0; attempt < 9; attempt++) {
        const a = Math.random() * TAU, d = 14 + Math.random() * 20;
        const wx = Math.floor(player.pos.x + Math.cos(a) * d), wz = Math.floor(player.pos.z + Math.sin(a) * d);
        if (this.world.hasTorchNear(wx, wz, 9)) continue;
        const spot = this._findSurfaceSpot(wx, wz, [B.GRASS, B.SAND, B.DIRT, B.SNOWY_GRASS, B.COARSE]);
        if (!spot) continue;
        const type = Math.random() < 0.76 ? 'zombie' : 'creeper';
        this.spawnMob(type, spot.x, spot.y, spot.z);
        return true;
      }
      return false;
    }

    // Returns {mob, t, point} for closest mob along ray
    raycastMob(origin, dir, maxDist) {
      let best = null;
      for (const mob of this.mobs) {
        if (mob.dead) continue;
        const hw = mob.def.halfW + 0.08;
        const h = mob.def.height + 0.04;
        const minX = mob.pos.x - hw, maxX = mob.pos.x + hw;
        const minY = mob.pos.y - 0.02, maxY = mob.pos.y + h;
        const minZ = mob.pos.z - hw, maxZ = mob.pos.z + hw;
        let tmin = 0, tmax = maxDist, hit = true, axis = 0, sign = 1;
        // X
        for (let a = 0; a < 3; a++) {
          const o = a === 0 ? origin.x : a === 1 ? origin.y : origin.z;
          const d = a === 0 ? dir.x : a === 1 ? dir.y : dir.z;
          const mn = a === 0 ? minX : a === 1 ? minY : minZ;
          const mx = a === 0 ? maxX : a === 1 ? maxY : maxZ;
          if (Math.abs(d) < 1e-8) { if (o < mn || o > mx) { hit = false; break; } continue; }
          let t1 = (mn - o) / d, t2 = (mx - o) / d;
          let s = -1;
          if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
          if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) { hit = false; break; }
        }
        if (!hit) continue;
        if (tmin >= 0 && tmin <= maxDist && (!best || tmin < best.t)) {
          const point = new THREE.Vector3(origin.x + dir.x * tmin, origin.y + dir.y * tmin, origin.z + dir.z * tmin);
          best = { mob, t: tmin, point };
        }
      }
      return best;
    }

    damageInRadius(center, radius, amount, sourcePos) {
      for (const mob of [...this.mobs]) {
        if (mob.dead) continue;
        const d = Math.hypot(mob.pos.x - center.x, mob.pos.y + mob.def.height * 0.5 - center.y, mob.pos.z - center.z);
        if (d <= radius) mob.damage(amount * (1 - d / radius * 0.5), sourcePos || center, true);
      }
    }

    explode(center, radius, sourceMob, player) {
      const world = this.world;
      const R = radius;
      const br = Math.ceil(R);
      const cx = Math.floor(center.x), cy = Math.floor(center.y), cz = Math.floor(center.z);
      const removed = [];
      for (let dy = -br; dy <= br; dy++) for (let dz = -br; dz <= br; dz++) for (let dx = -br; dx <= br; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > R) continue;
        const bx = cx + dx, by = cy + dy, bz = cz + dz;
        if (by < 2 || by >= VH.WORLD.HEIGHT - 1) continue;
        const id = world.getBlock(bx, by, bz);
        if (!id || id === B.WATER || id === B.BEDROCK) continue;
        if (dist > R - 0.4 && Math.random() < 0.35) continue;
        if (id === B.FURNACE) world.deleteFurnace(bx, by, bz);
        world.setBlock(bx, by, bz, 0, { record: true, remesh: false });
        removed.push([bx, by, bz]);
      }
      world.flushDirty();
      this.particles.explosion(center);
      this.audio.play('explosion', { vol: 1.0 });
      // damage entities
      this.damageInRadius(center, R + 1.6, 11, center);
      if (player && !player.dead) {
        const pd = Math.hypot(player.pos.x - center.x, player.pos.y + 0.9 - center.y, player.pos.z - center.z);
        if (pd < 6.2) {
          const dmg = Math.max(2, Math.round(12 * (1 - pd / 6.5)));
          player.damage(dmg, 'Creeper explosion', center, { ignoreCooldown: true });
          player.shake = Math.max(player.shake, 1.0);
        }
      }
      if (this.game && this.game.onExplosion) this.game.onExplosion(center, removed.length);
    }
  }
  VH.Mob = Mob;
  VH.MobManager = MobManager;
})();
