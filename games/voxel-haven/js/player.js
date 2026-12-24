/* Voxel Haven — first-person player: movement, survival, mining, building, inventory */
(function () {
  'use strict';
  const VH = window.VH;
  const B = VH.B, BLOCKS = VH.BLOCKS, ITEMS = VH.ITEMS;
  const { clamp } = VH.Noise;
  const HW = 0.3, HEIGHT = 1.8, EYE = 1.62;
  const MAX_HEALTH = 20, MAX_HUNGER = 20;
  const SWING_DUR = 0.3;

  function damp(a, b, lambda, dt) { return b + (a - b) * Math.exp(-lambda * dt); }

  class Player {
    constructor(game) {
      this.game = game;
      this.camera = game.camera;
      this.world = game.world;
      this.mobs = game.mobs;
      this.particles = game.particles;
      this.audio = game.audio;
      this.ui = game.ui;

      this.pos = new THREE.Vector3(0, 40, 0);
      this.vel = new THREE.Vector3();
      this.yaw = 0; this.pitch = 0;
      this.spawnPoint = new THREE.Vector3(0, 40, 0);
      this.keys = {};
      this.selected = 0;
      this.inventory = new Array(36).fill(null);
      this.dead = false;
      this.active = false;

      this.health = MAX_HEALTH; this.maxHealth = MAX_HEALTH;
      this.hunger = MAX_HUNGER; this.maxHunger = MAX_HUNGER;
      this.saturation = 2;
      this.air = 12; this.maxAir = 12;
      this.exhaustion = 0; this.regenTimer = 0; this.starveTimer = 0; this.drownTimer = 0; this.cactusTimer = 0;
      this.hurtCooldown = 0; this.hurtFlash = 0; this.shake = 0;
      this.fallDistance = 0; this.wasOnGround = false; this.onGround = false;
      this.inWater = false; this.headInWater = false; this.onIce = false; this.sprinting = false;
      this.stepDist = 0; this.bobPhase = 0; this.bobAmt = 0;
      this.cameraRoll = 0; this.currentFov = 75;

      this.miningTarget = null; this.miningProgress = 0; this.digSoundTimer = 0; this.swingTime = 0;
      this.attackCooldown = 0; this.useLatch = false; this.using = false; this.eatTimer = 0; this.eatMax = 0.9;
      this.lookTarget = { blockHit: null, mobHit: null, targetBlock: null, targetMob: null };
      this.hintCooldown = 0;
      this.stats = { blocksMined: 0, blocksPlaced: 0, mobsKilled: 0, distanceWalked: 0, damageTaken: 0, foodEaten: 0, crafted: 0, jumps: 0 };
      this._iconTextures = {};
      this._miniGeo = null;

      this._buildSelectionVisuals();
      this._buildHand();
    }

    // ---------------- visuals: outline, cracks, hand ----------------
    _buildSelectionVisuals() {
      const scene = this.game.scene;
      const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
      this.outline = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x0b0c10, transparent: true, opacity: 0.72 }));
      this.outline.visible = false; this.outline.renderOrder = 5;
      scene.add(this.outline);
      const cracks = VH.Textures.atlas.cracks;
      this.crackMat = new THREE.MeshBasicMaterial({ map: cracks[0], transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.009, 1.009, 1.009), this.crackMat);
      this.crack.visible = false; this.crack.renderOrder = 6;
      scene.add(this.crack);
    }

    _buildHand() {
      this.handRoot = new THREE.Group();
      this.camera.add(this.handRoot);
      this.handRoot.position.set(0.72, -0.64, -1.04);
      this.handRoot.scale.setScalar(0.72);
      this.handBasePos = this.handRoot.position.clone();
      const matSkin = new THREE.MeshLambertMaterial({ color: 0xd7a077, emissive: 0x2a1a10 });
      const matSkinDark = new THREE.MeshLambertMaterial({ color: 0xb9835d, emissive: 0x1c110a });
      const matSleeve = new THREE.MeshLambertMaterial({ color: 0x2f6f73, emissive: 0x0a1c1e });
      const matCuff = new THREE.MeshLambertMaterial({ color: 0x23575a, emissive: 0x071415 });
      this.handMats = [matSkin, matSkinDark, matSleeve, matCuff];
      const arm = new THREE.Group();
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.42), matSkin);
      forearm.position.set(0.075, -0.1, 0.21); forearm.rotation.set(0.5, -0.32, 0.12);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.28), matSleeve);
      sleeve.position.set(0.155, -0.225, 0.4); sleeve.rotation.set(0.5, -0.32, 0.12);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.06), matCuff);
      cuff.position.set(0.122, -0.172, 0.3); cuff.rotation.set(0.5, -0.32, 0.12);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.14, 0.15), matSkin);
      palm.position.set(0.012, -0.025, 0.035); palm.rotation.set(0.15, -0.25, 0.1);
      arm.add(forearm, sleeve, cuff, palm);
      arm.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
      this.armGroup = arm;
      this.handRoot.add(arm);
      this.itemHolder = new THREE.Group();
      this.handRoot.add(this.itemHolder);
      this.emptyHand = true;
      this.heldItemId = undefined;
      this.handRoot.visible = false;
      this.handRoot.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    }

    _iconTexture(itemId) {
      if (!this._iconTextures[itemId]) {
        const canvas = VH.Textures.iconCanvas(itemId);
        const t = new THREE.CanvasTexture(canvas);
        t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
        t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
        this._iconTextures[itemId] = t;
      }
      return this._iconTextures[itemId];
    }

    _makeMiniBlock(block) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const uv = geo.attributes.uv;
      const tilesByFace = [VH.Textures.tileForBlock(block, 'side'), VH.Textures.tileForBlock(block, 'side'), VH.Textures.tileForBlock(block, 'top'), VH.Textures.tileForBlock(block, 'bottom'), VH.Textures.tileForBlock(block, 'side'), VH.Textures.tileForBlock(block, 'side')];
      const mats = [];
      for (let f = 0; f < 6; f++) {
        const r = VH.Textures.atlas.tileUV[tilesByFace[f]];
        for (let v = 0; v < 4; v++) {
          const idx = f * 4 + v;
          const ou = uv.getX(idx), ov = uv.getY(idx);
          uv.setXY(idx, ou < 0.5 ? r.u0 : r.u1, ov < 0.5 ? r.v0 : r.v1);
        }
        mats.push(VH.Textures.getTileMaterial(tilesByFace[f], block.render === 'leaves'));
      }
      uv.needsUpdate = true;
      const mesh = new THREE.Mesh(geo, mats);
      mesh.scale.setScalar(0.25);
      mesh.position.set(0, 0.045, -0.04);
      mesh.rotation.set(0.16, -0.66, 0.04);
      mesh.castShadow = false;
      return mesh;
    }

    _makeFlatItem(itemId) {
      if (!this._planeGeo) this._planeGeo = new THREE.PlaneGeometry(0.4, 0.4);
      const mat = new THREE.MeshBasicMaterial({ map: this._iconTexture(itemId), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, toneMapped: false, depthTest: true });
      const mesh = new THREE.Mesh(this._planeGeo, mat);
      mesh.position.set(0.02, 0.055, -0.035);
      mesh.rotation.set(0.1, -0.46, -0.14);
      return mesh;
    }

    setHeldItem() {
      if (this.heldItemId === this.selected && false) return;
      const stack = this.inventory[this.selected];
      const id = stack ? stack.id : null;
      this.heldItemId = id;
      while (this.itemHolder.children.length) {
        const ch = this.itemHolder.children[0];
        this.itemHolder.remove(ch);
        if (ch.geometry && ch.geometry !== this._planeGeo) ch.geometry.dispose();
        if (ch.material && !Array.isArray(ch.material) && ch.material.map !== undefined) ch.material.dispose();
      }
      this.emptyHand = !id;
      this.armGroup.visible = true;
      if (!id) return;
      const it = ITEMS[id];
      let mesh = null;
      if (it.place != null) {
        const block = BLOCKS[it.place];
        if (block.render === 'cross') mesh = this._makeFlatItem(id);
        else mesh = this._makeMiniBlock(block);
      } else {
        mesh = this._makeFlatItem(id);
      }
      if (mesh) this.itemHolder.add(mesh);
    }

    // ---------------- lifecycle ----------------
    resetForWorld(spawn) {
      this.spawnPoint.copy(spawn);
      this.pos.copy(spawn);
      this.vel.set(0, 0, 0);
      this.health = MAX_HEALTH; this.hunger = MAX_HUNGER; this.saturation = 2; this.air = 12;
      this.exhaustion = 0; this.regenTimer = 0; this.starveTimer = 0; this.drownTimer = 0; this.cactusTimer = 0;
      this.dead = false; this.fallDistance = 0; this.hurtCooldown = 0; this.hurtFlash = 0; this.shake = 0;
      this.inventory = new Array(36).fill(null);
      this.selected = 0;
      this.stats = { blocksMined: 0, blocksPlaced: 0, mobsKilled: 0, distanceWalked: 0, damageTaken: 0, foodEaten: 0, crafted: 0, jumps: 0 };
      this.keys = {};
      this.using = false; this.useLatch = false; this.eatTimer = 0;
      this.miningTarget = null; this.miningProgress = 0;
      this.outline.visible = false; this.crack.visible = false;
      this.heldItemId = undefined;
      this.setHeldItem();
      this.yaw = 0; this.pitch = -0.05;
      this.syncCamera(0);
    }

    setActive(active) {
      this.active = active;
      this.handRoot.visible = active && !this.dead;
      if (!active) {
        this.keys = {};
        this.using = false; this.eatTimer = 0;
        this.miningTarget = null; this.miningProgress = 0;
        this.outline.visible = false; this.crack.visible = false;
        this.sprinting = false;
      }
    }

    setKey(code, down) {
      if (!this.active) return;
      this.keys[code] = down;
    }

    clearKeys() { this.keys = {}; }

    look(dx, dy) {
      if (this.dead) return;
      const sens = 0.0022 * (this.game.settings.sensitivity || 1);
      this.yaw -= dx * sens;
      this.pitch = clamp(this.pitch - dy * sens, -1.53, 1.53);
      if (this.yaw > Math.PI * 4) this.yaw -= Math.PI * 4; if (this.yaw < -Math.PI * 4) this.yaw += Math.PI * 4;
    }

    getEyePos() { return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z); }
    getLookDir() {
      const cp = Math.cos(this.pitch);
      return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    }

    // ---------------- inventory ----------------
    notifyInv() {
      this.setHeldItem();
      if (this.game.onInventoryChanged) this.game.onInventoryChanged();
    }

    makeStack(id, count, dur) {
      const it = ITEMS[id];
      if (!it) return null;
      const stack = { id, count: Math.min(count, it.stack) };
      if (it.tool) stack.dur = dur == null ? it.tool.maxDur : Math.max(1, Math.min(it.tool.maxDur, dur));
      return stack;
    }

    countItem(id) {
      let n = 0;
      for (const s of this.inventory) if (s && s.id === id) n += s.count;
      return n;
    }

    capacityFor(id) {
      const max = VH.getMaxStack(id);
      let cap = 0;
      for (const s of this.inventory) {
        if (!s) cap += max;
        else if (s.id === id && s.count < max) cap += max - s.count;
      }
      return cap;
    }

    canAdd(id, count) { return this.capacityFor(id) >= count; }

    addItem(id, count, dur, silent) {
      const it = ITEMS[id];
      if (!it || count <= 0) return 0;
      let left = count;
      const max = it.stack;
      if (max > 1) {
        for (let i = 0; i < 36 && left > 0; i++) {
          const s = this.inventory[i];
          if (s && s.id === id && s.count < max) {
            const add = Math.min(left, max - s.count);
            s.count += add; left -= add;
          }
        }
      }
      for (let i = 0; i < 36 && left > 0; i++) {
        if (!this.inventory[i]) {
          const add = Math.min(left, max);
          this.inventory[i] = this.makeStack(id, add, dur);
          left -= add;
        }
      }
      const added = count - left;
      if (added > 0 && !silent) this.notifyInv();
      return added;
    }

    removeItem(id, count) {
      let left = count;
      // prefer backpack first, then hotbar
      const order = [];
      for (let i = 9; i < 36; i++) order.push(i);
      for (let i = 0; i < 9; i++) order.push(i);
      for (const i of order) {
        const s = this.inventory[i];
        if (!s || s.id !== id || left <= 0) continue;
        const take = Math.min(left, s.count);
        s.count -= take; left -= take;
        if (s.count <= 0) this.inventory[i] = null;
      }
      return count - left;
    }

    consumeRequirements(reqs, times) {
      times = times || 1;
      for (const req of reqs) {
        let need = req.count * times;
        for (const stack of this.inventory) {
          if (need <= 0) break;
          if (stack && req.ids.includes(stack.id)) {
            const take = Math.min(need, stack.count);
            stack.count -= take; need -= take;
          }
        }
      }
      for (let i = 0; i < 36; i++) if (this.inventory[i] && this.inventory[i].count <= 0) this.inventory[i] = null;
    }

    craftRecipe(recipe, station, craftAll) {
      let crafted = 0;
      const limit = craftAll ? 64 : 1;
      for (let n = 0; n < limit; n++) {
        if (!VH.canCraft(recipe, this.inventory, station)) break;
        if (!this.canAdd(recipe.result.id, recipe.result.count)) break;
        this.consumeRequirements(recipe.requirements, 1);
        this.addItem(recipe.result.id, recipe.result.count, null, true);
        crafted++;
        if (!craftAll) break;
      }
      if (crafted > 0) {
        this.stats.crafted += crafted;
        this.audio.play('craft', { vol: 0.9 });
        this.notifyInv();
        if (this.game.onItemCrafted) this.game.onItemCrafted(recipe, crafted);
      } else if (this.game.ui) {
        this.audio.play('craftFail', { vol: 0.7 });
      }
      return crafted;
    }

    giveStarter() {
      this.addItem('bread', 6, null, true);
      this.notifyInv();
    }

    collectDrops(drops) {
      const got = [];
      for (const d of drops) {
        if (!d) continue;
        const added = this.addItem(d.id, d.count, null, true);
        if (added > 0) got.push({ id: d.id, count: added });
      }
      if (got.length) {
        this.notifyInv();
        this.game.onPickup(got);
      }
      return got;
    }

    useToolDurability(n) {
      const stack = this.inventory[this.selected];
      if (!stack) return;
      const it = ITEMS[stack.id];
      if (!it || !it.tool) return;
      if (stack.dur == null) stack.dur = it.tool.maxDur;
      stack.dur -= n;
      if (stack.dur <= 0) {
        this.inventory[this.selected] = null;
        this.audio.play('tool_break', { vol: 0.8 });
        if (this.game.ui) this.game.ui.toast(`${it.name} broke!`, { icon: stack.id, type: 'warn' });
        this.notifyInv();
      }
    }

    setSelected(i) {
      i = ((i % 9) + 9) % 9;
      if (i === this.selected) return;
      this.selected = i;
      this.using = false; this.eatTimer = 0; this.useLatch = false;
      this.miningTarget = null; this.miningProgress = 0;
      this.audio.play('select', { vol: 0.55 });
      this.setHeldItem();
      if (this.game.ui) {
        this.game.ui.showItemName(this.inventory[i] ? ITEMS[this.inventory[i].id].name : 'Empty Hand');
        this.game.ui.updateHotbar();
      }
      if (this.game.onHotbarChanged) this.game.onHotbarChanged();
    }

    // ---------------- right-click use ----------------
    onUsePress() {
      if (!this.active || this.dead) return;
      this.using = true; this.useLatch = false;
      const eye = this.getEyePos(), dir = this.getLookDir();
      const blockHit = this.world.raycast(eye, dir, 5.3);
      if (blockHit) {
        const block = BLOCKS[blockHit.id];
        if (block.interact) {
          this.using = false;
          this.audio.play('open', { vol: 0.7 });
          this.game.openStation(block.interact, blockHit.x, blockHit.y, blockHit.z);
          return;
        }
      }
      const stack = this.inventory[this.selected];
      if (!stack) return;
      const it = ITEMS[stack.id];
      if (it.food) {
        if (this.hunger >= MAX_HUNGER) {
          if (this.ui) this.ui.toast("You're not hungry.", { type: 'info' });
          this.using = false; this.useLatch = true;
          return;
        }
        this.eatTimer = 0;
        return;
      }
      if (it.place != null && blockHit) {
        this._placeBlock(blockHit, it, stack);
      }
      this.using = true;
    }

    onUseRelease() {
      this.using = false; this.useLatch = false; this.eatTimer = 0;
    }

    _placeBlock(hit, it, stack) {
      const block = BLOCKS[it.place];
      const hitBlock = BLOCKS[hit.id];
      let px = hit.x + hit.nx, py = hit.y + hit.ny, pz = hit.z + hit.nz;
      if (hitBlock.replaceable && hit.id !== B.WATER) { px = hit.x; py = hit.y; pz = hit.z; }
      if (py < 1 || py >= VH.WORLD.HEIGHT) return;
      const cur = this.world.getBlock(px, py, pz);
      if (cur !== 0 && cur !== B.WATER && !BLOCKS[cur].replaceable) return;
      // support rules
      const below = this.world.getBlock(px, py - 1, pz);
      if (it.place === B.TORCH) {
        if (!below || !BLOCKS[below].solid || below === B.CACTUS) { if (this.ui) this.ui.toast('Torches need a solid block below.', { type: 'info' }); return; }
      } else if (it.place === B.CACTUS) {
        if (below !== B.SAND && below !== B.CACTUS) { if (this.ui) this.ui.toast('Cactus needs sand below.', { type: 'info' }); return; }
      } else if (block.needsSupport) {
        if (!below || !BLOCKS[below].solid) return;
      }
      // don't place solid blocks inside the player
      if (block.solid) {
        const p = this.pos, hw = HW;
        if (p.x + hw > px && p.x - hw < px + 1 && p.z + hw > pz && p.z - hw < pz + 1 && p.y + HEIGHT > py && p.y < py + 1) {
          if (this.ui) this.ui.toast('No room to place that here.', { type: 'info' });
          return;
        }
      }
      const ok = this.world.setBlock(px, py, pz, it.place, { record: true, remesh: true });
      if (!ok) return;
      stack.count--;
      if (stack.count <= 0) this.inventory[this.selected] = null;
      this.stats.blocksPlaced++;
      this.audio.play('place', { material: block.sound, vol: 0.8 });
      this.swing();
      this.notifyInv();
      if (this.game.onBlockPlaced) this.game.onBlockPlaced(it.place, px, py, pz);
    }

    // ---------------- left-click actions ----------------
    _resetMining() {
      this.miningTarget = null; this.miningProgress = 0; this.crack.visible = false;
    }

    _breakBlock(hit) {
      const world = this.world;
      const id = world.getBlock(hit.x, hit.y, hit.z);
      if (!id) return;
      const block = BLOCKS[id];
      if (block.unbreakable) return;
      const stack = this.inventory[this.selected];
      const toolId = stack ? stack.id : null;
      const toolIt = toolId ? ITEMS[toolId] : null;
      // drops (including unsupported block above that will pop off)
      const drops = VH.getDrops(id, toolId, Math.random);
      const aboveId = world.getBlock(hit.x, hit.y + 1, hit.z);
      if (aboveId && BLOCKS[aboveId].needsSupport) {
        for (const d of VH.getDrops(aboveId, toolId, Math.random)) drops.push(d);
      }
      // furnace contents
      if (id === B.FURNACE && this.game.collectFurnace) this.game.collectFurnace(hit.x, hit.y, hit.z, drops);
      world.setBlock(hit.x, hit.y, hit.z, 0, { record: true, remesh: true });
      this.particles.burst({ x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 }, block.particleColor || '#888888', 16, { speed: 2.6, up: 1.9, size: 0.09, life: 0.8, collide: true });
      this.audio.play('break', { material: block.sound, vol: 0.85 });
      this.stats.blocksMined++;
      this._resetMining();
      if (drops.length) this.collectDrops(drops);
      const usedTool = toolIt && toolIt.tool && (block.tool === toolIt.tool.kind || block.minTier > 0);
      if (usedTool) this.useToolDurability(1);
      if (id === B.TORCH) this.game.updateTorchLights(0.01, true);
      if (this.game.onBlockBroken) this.game.onBlockBroken(id, hit.x, hit.y, hit.z);
      if (!drops.length && block.minTier && !VH.canHarvest(block, toolId) && this.ui && this.hintCooldown <= 0) {
        this.hintCooldown = 3.5;
        this.ui.toast(`${block.name} requires a ${VH.harvestHint(block)} to collect.`, { type: 'info', icon: block.key });
      }
      this.swing();
    }

    _attackMob(hit) {
      const mob = hit.mob;
      if (!mob || mob.dead) return;
      const stack = this.inventory[this.selected];
      const it = stack ? ITEMS[stack.id] : null;
      const dmg = it && it.tool ? it.tool.damage : 2;
      const isSword = it && it.tool && it.tool.kind === 'sword';
      this.attackCooldown = isSword ? 0.46 : 0.62;
      this.swing();
      this.audio.play('swing', { vol: 0.55 });
      mob.damage(dmg, this.pos, false);
      this.audio.play('hit', { vol: 0.85 });
      this.particles.burst(hit.point, [0xd8504a, 0xa83232, 0xf2b3a0], 5, { speed: 1.6, up: 1.2, size: 0.06, life: 0.45, collide: false });
      if (it && it.tool) this.useToolDurability(1);
    }

    _tryEat(dt) {
      if (!this.using || this.useLatch) { this.eatTimer = 0; return; }
      const stack = this.inventory[this.selected];
      if (!stack) { this.eatTimer = 0; return; }
      const it = ITEMS[stack.id];
      if (!it || !it.food) { this.eatTimer = 0; return; }
      if (this.hunger >= MAX_HUNGER) { this.using = false; this.useLatch = true; this.eatTimer = 0; return; }
      this.eatTimer += dt;
      // eating crumb particles
      if (Math.random() < dt * 10) {
        const eye = this.getEyePos(), dir = this.getLookDir();
        this.particles.spawn({ pos: { x: eye.x + dir.x * 0.7 + (Math.random() - 0.5) * 0.25, y: eye.y - 0.25 + (Math.random() - 0.5) * 0.2, z: eye.z + dir.z * 0.7 + (Math.random() - 0.5) * 0.25 }, vx: (Math.random() - 0.5) * 0.8, vy: 0.3, vz: (Math.random() - 0.5) * 0.8, life: 0.5, size: 0.035, gravity: 6, collide: false, color: stack.id === 'apple' ? 0xe25b4a : 0xd0a060 });
      }
      if (this.eatTimer >= this.eatMax) {
        const f = it.food;
        this.hunger = Math.min(MAX_HUNGER, this.hunger + f.hunger);
        this.saturation = Math.min(8, this.saturation + (f.saturation || 0));
        stack.count--;
        if (stack.count <= 0) this.inventory[this.selected] = null;
        this.stats.foodEaten++;
        this.audio.play('eat', { vol: 0.9 });
        this.audio.play('burp', { vol: 0.45 });
        this.notifyInv();
        if (this.ui) this.ui.showItemName(`Ate ${it.name}`);
        if (this.game.onFoodEaten) this.game.onFoodEaten(it);
        this.eatTimer = 0; this.using = false; this.useLatch = true;
      }
    }

    // ---------------- survival ----------------
    damage(amount, cause, sourcePos, opts) {
      if (this.dead) return;
      opts = opts || {};
      if (this.hurtCooldown > 0 && !opts.ignoreCooldown) return;
      amount = Math.max(0.5, amount);
      this.health = Math.max(0, this.health - amount);
      this.hurtCooldown = 0.32;
      this.hurtFlash = 1;
      this.shake = Math.max(this.shake, Math.min(1.0, 0.3 + amount * 0.08));
      this.stats.damageTaken += amount;
      this.audio.play('hurt', { vol: 0.8 });
      if (this.ui) this.ui.flashHurt(Math.min(1, amount / 6));
      if (sourcePos) {
        const dx = this.pos.x - sourcePos.x, dz = this.pos.z - sourcePos.z;
        const d = Math.hypot(dx, dz) || 1;
        const kb = 5.0 + Math.min(4, amount * 0.35);
        this.vel.x += (dx / d) * kb; this.vel.z += (dz / d) * kb;
        if (!this.inWater) this.vel.y = Math.max(this.vel.y, 4.4);
      }
      this.regenTimer = 0;
      if (this.health <= 0) this.die(cause);
    }

    die(cause) {
      if (this.dead) return;
      this.dead = true;
      this.using = false; this.keys = {};
      this.miningProgress = 0; this.miningTarget = null;
      this.outline.visible = false; this.crack.visible = false;
      this.audio.play('death', { vol: 1.0 });
      if (this.game.onPlayerDeath) this.game.onPlayerDeath(cause || 'Unknown causes');
    }

    respawn(spawn) {
      this.dead = false;
      this.health = MAX_HEALTH; this.hunger = MAX_HUNGER; this.saturation = 3; this.air = 12;
      this.vel.set(0, 0, 0);
      this.pos.copy(spawn || this.spawnPoint);
      this.fallDistance = 0; this.hurtCooldown = 1.2; this.hurtFlash = 0; this.shake = 0;
      this.exhaustion = 0; this.regenTimer = 0; this.starveTimer = 0; this.drownTimer = 0;
      this.keys = {}; this.using = false; this.useLatch = false;
      this.outline.visible = false; this.crack.visible = false;
      this.syncCamera(0);
    }

    _updateSurvival(dt) {
      this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
      this.hintCooldown = Math.max(0, this.hintCooldown - dt);
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.6);
      this.shake *= Math.exp(-dt * 5.5);
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);

      const world = this.world;
      const eyeBlock = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + EYE), Math.floor(this.pos.z));
      this.headInWater = eyeBlock === B.WATER;
      const feetBlock = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.18), Math.floor(this.pos.z));
      this.inWater = feetBlock === B.WATER || this.headInWater;

      // air / drowning
      if (this.headInWater) {
        this.air -= dt;
        if (this.air <= 0) {
          this.air = 0; this.drownTimer += dt;
          if (this.drownTimer >= 1.3) { this.drownTimer = 0; this.damage(2, 'Drowning', null, { ignoreCooldown: true }); }
        }
      } else {
        this.air = Math.min(this.maxAir, this.air + dt * 5);
        this.drownTimer = 0;
      }

      // cactus contact
      let cactus = false;
      const bx = Math.floor(this.pos.x), by = Math.floor(this.pos.y + 0.3), bz = Math.floor(this.pos.z);
      for (let dy = 0; dy <= 1 && !cactus; dy++) {
        for (let dz = -1; dz <= 1 && !cactus; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (world.getBlock(bx + dx, by + dy, bz + dz) === B.CACTUS) {
            const overlapX = Math.abs((bx + dx + 0.5) - this.pos.x) < 0.5 + HW + 0.02;
            const overlapZ = Math.abs((bz + dz + 0.5) - this.pos.z) < 0.5 + HW + 0.02;
            if (overlapX && overlapZ) { cactus = true; break; }
          }
        }
      }
      if (cactus) {
        this.cactusTimer += dt;
        if (this.cactusTimer >= 0.55) { this.cactusTimer = 0; this.damage(1, 'Cactus', null, { ignoreCooldown: false }); }
      } else this.cactusTimer = 0;

      // hunger / exhaustion
      this.exhaustion += dt * 0.012;
      if (this.exhaustion >= 4.0) {
        this.exhaustion -= 4.0;
        if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
        else if (this.hunger > 0) this.hunger -= 1;
      }
      // regeneration
      if (this.hunger >= 18 && this.health < MAX_HEALTH && !this.dead) {
        this.regenTimer += dt;
        if (this.regenTimer >= 3.4) {
          this.regenTimer = 0; this.health = Math.min(MAX_HEALTH, this.health + 1); this.exhaustion += 1.5;
          if (this.ui) this.ui.pulseRegen();
        }
      } else this.regenTimer = 0;
      // starvation
      if (this.hunger <= 0 && !this.dead) {
        this.starveTimer += dt;
        if (this.starveTimer >= 3.8) { this.starveTimer = 0; this.damage(1, 'Starvation', null, { ignoreCooldown: true }); }
      } else this.starveTimer = 0;
    }

    // ---------------- main update ----------------
    update(dt) {
      if (!this.active || this.dead) { if (this.active && this.dead) this.syncCamera(dt); return; }
      const world = this.world;
      this._updateSurvival(dt);
      if (this.dead) return;

      const k = this.keys;
      const f = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
      const s = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
      let wishX = 0, wishZ = 0;
      if (f !== 0 || s !== 0) {
        const inv = 1 / Math.hypot(f, s);
        const ff = f * inv, ss = s * inv;
        const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
        wishX = fwdX * ff + rightX * ss;
        wishZ = fwdZ * ff + rightZ * ss;
      }
      const moving = Math.abs(wishX) + Math.abs(wishZ) > 0.01;
      const onIce = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.15), Math.floor(this.pos.z)) === B.ICE;
      this.onIce = onIce && this.onGround;
      const canSprint = (k.ShiftLeft || k.ShiftRight) && f > 0 && !this.inWater && this.hunger > 6;
      this.sprinting = canSprint && moving;
      const speed = this.inWater ? 2.75 : (this.sprinting ? 6.25 : 4.35);
      let targetVx = wishX * speed, targetVz = wishZ * speed;

      if (this.inWater) {
        this.vel.x = damp(this.vel.x, targetVx, 4.2, dt);
        this.vel.z = damp(this.vel.z, targetVz, 4.2, dt);
        this.vel.y -= 8.5 * dt;
        if (k.Space) this.vel.y += 23 * dt;
        this.vel.y = clamp(this.vel.y, -3.2, 3.3);
        if (this.vel.y > 0) this.vel.y *= Math.exp(-dt * 0.9);
        this.fallDistance = 0;
      } else {
        const accel = this.onGround ? (onIce ? 3.2 : (moving ? 13.5 : 15.5)) : 3.2;
        this.vel.x = damp(this.vel.x, targetVx, accel, dt);
        this.vel.z = damp(this.vel.z, targetVz, accel, dt);
        this.vel.y -= 25.5 * dt;
        if (this.vel.y < -46) this.vel.y = -46;
        if (k.Space && this.onGround) {
          this.vel.y = 8.65; this.onGround = false; this.stats.jumps++; this.exhaustion += 0.055;
          if (this.sprinting) { this.vel.x += -Math.sin(this.yaw) * 0.8; this.vel.z += -Math.cos(this.yaw) * 0.8; }
        }
      }

      const prevX = this.pos.x, prevZ = this.pos.z, prevY = this.pos.y;
      const wasInWater = this.inWater;
      const res = VH.Physics.move(world, this.pos, { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt }, HW, HEIGHT);
      if (res.hitX) this.vel.x = 0;
      if (res.hitZ) this.vel.z = 0;
      if (res.hitY) {
        if (this.vel.y < 0) {
          // landed
          if (!this.inWater) {
            if (this.fallDistance > 3.2 && !wasInWater) {
              const dmg = Math.max(1, Math.floor(this.fallDistance - 2.6));
              if (dmg > 0) this.damage(dmg, 'Fall damage', null, { ignoreCooldown: true });
            }
            if (this.fallDistance > 1.2 && this.ui) this.audio.play('step', { material: 'grass', vol: 0.6, pitch: 0.6 });
          }
          this.fallDistance = 0;
        }
        this.vel.y = 0;
      }
      this.onGround = res.onGround;
      if (this.onGround) this.fallDistance = 0;
      else if (!this.inWater && this.pos.y < prevY) this.fallDistance += (prevY - this.pos.y);
      if (this.inWater) this.fallDistance = 0;

      // safety: if stuck below world
      if (this.pos.y < -5) { this.pos.y = 70; this.vel.set(0, 0, 0); }

      // movement stats / footsteps
      const movedH = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
      this.stats.distanceWalked += movedH;
      if (this.onGround && movedH > 0.002) {
        const curSpeed = movedH / Math.max(dt, 0.0001);
        this.exhaustion += movedH * (this.sprinting ? 0.05 : 0.011);
        this.stepDist += movedH;
        const stride = this.sprinting ? 2.5 : 2.0;
        if (this.stepDist >= stride) {
          this.stepDist = 0;
          const below = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.2), Math.floor(this.pos.z));
          const sb = BLOCKS[below];
          if (sb && sb.sound) this.audio.play('step', { material: sb.sound, vol: this.sprinting ? 0.55 : 0.42, pitch: 0.9 + Math.random() * 0.2 });
        }
      } else if (!this.onGround) {
        this.stepDist = Math.min(this.stepDist, 1.2);
      }

      // camera & visuals
      this.syncCamera(dt, movedH / Math.max(dt, 0.0001));
      this._updateActions(dt);
      this._tryEat(dt);
    }

    syncCamera(dt, curSpeed) {
      const cam = this.camera;
      cam.rotation.order = 'YXZ';
      const enableBob = this.game.settings.headBob !== false && this.active && !this.dead;
      const speedNow = curSpeed == null ? Math.hypot(this.vel.x, this.vel.z) : curSpeed;
      this.bobPhase += dt * (3.2 + speedNow * 1.45);
      const wantBob = this.onGround && this.active && speedNow > 0.5 ? Math.min(1, speedNow / 4.3) * (this.sprinting ? 1.25 : 1) : 0;
      this.bobAmt += (wantBob - this.bobAmt) * Math.min(1, dt * 8);
      const bobY = enableBob ? Math.abs(Math.sin(this.bobPhase)) * 0.052 * this.bobAmt : 0;
      const bobX = enableBob ? Math.cos(this.bobPhase) * 0.028 * this.bobAmt : 0;
      const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
      const shakeX = (Math.random() - 0.5) * this.shake * 0.07, shakeY = (Math.random() - 0.5) * this.shake * 0.07, shakeR = (Math.random() - 0.5) * this.shake * 0.04;
      cam.position.set(this.pos.x + rightX * bobX + shakeX, this.pos.y + EYE + bobY + shakeY, this.pos.z + rightZ * bobX);
      if (enableBob) {
        cam.rotation.set(this.pitch + Math.abs(Math.cos(this.bobPhase)) * 0.005 * this.bobAmt + shakeR * 0.3, this.yaw, -Math.cos(this.bobPhase) * 0.004 * this.bobAmt + (Math.random() - 0.5) * this.shake * 0.025);
      } else {
        cam.rotation.set(this.pitch + (this.dead ? -0.35 : 0), this.yaw, this.dead ? 0.3 : 0);
      }
      // FOV
      const baseFov = this.game.settings.fov || 75;
      const wantFov = baseFov + (this.sprinting ? 5 : 0) - (this.headInWater ? 4 : 0) + (this.sprinting && this.onGround ? Math.min(1, this.bobAmt) * 0.5 : 0);
      this.currentFov = dt > 0 ? damp(this.currentFov, wantFov, 7, dt) : wantFov;
      if (Math.abs(cam.fov - this.currentFov) > 0.02) { cam.fov = this.currentFov; cam.updateProjectionMatrix(); }
      // hand animation
      this.handRoot.visible = this.active && !this.dead;
      if (this.handRoot.visible) {
        this.swingTime = Math.max(0, this.swingTime - dt);
        const sw = this.swingTime > 0 ? Math.sin((1 - this.swingTime / SWING_DUR) * Math.PI) : 0;
        let hx = this.handBasePos.x + (enableBob ? Math.cos(this.bobPhase) * 0.016 * this.bobAmt : 0);
        let hy = this.handBasePos.y + (enableBob ? Math.abs(Math.sin(this.bobPhase)) * 0.02 * this.bobAmt - 0.01 * this.bobAmt : 0);
        let hz = this.handBasePos.z;
        let rx = 0.0, ry = 0.0, rz = 0.0;
        // swing forward & inward
        rx -= sw * 0.95; rz += sw * 0.38; hx -= sw * 0.2; hy += sw * 0.14; hz -= sw * 0.1;
        // eating pose
        let eatT = 0;
        if (this.using && !this.useLatch) {
          const stack = this.inventory[this.selected];
          if (stack && ITEMS[stack.id] && ITEMS[stack.id].food) {
            eatT = Math.min(1, this.eatTimer / this.eatMax);
            const bob = Math.sin(this.eatTimer * 24) * 0.02;
            hx = this.handBasePos.x * (1 - eatT) + 0.02 * eatT - sw * 0.15;
            hy = this.handBasePos.y * (1 - eatT) - 0.06 * eatT + bob;
            hz = this.handBasePos.z * (1 - eatT) - 0.22 * eatT;
            rx += eatT * 0.25; ry += eatT * 0.35;
          }
        }
        // held item idle sway & sprint pose
        if (this.sprinting) { hx -= 0.04; hy -= 0.04; rz -= 0.08; }
        this.handRoot.position.set(hx, hy, hz);
        this.handRoot.rotation.set(rx, ry, rz);
      }
    }

    swing() { if (this.swingTime <= 0.02) this.swingTime = SWING_DUR; }

    _updateActions(dt) {
      const world = this.world, mobs = this.mobs;
      const eye = this.getEyePos(), dir = this.getLookDir();
      const blockHitRaw = world.raycast(eye, dir, 5.8);
      const blockHit = blockHitRaw && blockHitRaw.dist <= 5.2 ? blockHitRaw : null;
      const mobHit = mobs.raycastMob(eye, dir, 3.9);
      let targetMob = mobHit, targetBlock = null;
      if (mobHit && blockHit && blockHit.dist < mobHit.t) targetMob = null;
      if (!targetMob) targetBlock = blockHit;
      this.lookTarget.blockHit = blockHitRaw; this.lookTarget.mobHit = mobHit;
      this.lookTarget.targetBlock = targetBlock; this.lookTarget.targetMob = targetMob;

      // outline for the targeted block
      if (targetBlock) {
        this.outline.visible = true;
        this.outline.position.set(targetBlock.x + 0.5, targetBlock.y + 0.5, targetBlock.z + 0.5);
      } else {
        this.outline.visible = false;
      }

      const left = !!this.keys.__mouseLeft;
      if (!left) {
        this._resetMining();
        return;
      }
      if (targetMob) {
        this._resetMining();
        if (this.attackCooldown <= 0) this._attackMob(targetMob);
        return;
      }
      if (!targetBlock) { this._resetMining(); return; }
      const block = BLOCKS[targetBlock.id];
      if (!block || block.unbreakable) {
        this._resetMining();
        if (this.hintCooldown <= 0) {
          this.hintCooldown = 3.0;
          if (this.ui) this.ui.toast(`${block.name} is unbreakable.`, { type: 'info' });
        }
        return;
      }
      const key = targetBlock.x + ',' + targetBlock.y + ',' + targetBlock.z;
      if (this.miningTarget !== key) {
        this.miningTarget = key; this.miningProgress = 0; this.digSoundTimer = 0;
      }
      const stack = this.inventory[this.selected];
      const toolId = stack ? stack.id : null;
      const breakTime = VH.getBreakTime(targetBlock.id, toolId);
      this.miningProgress += dt / breakTime;
      this.digSoundTimer -= dt;
      if (this.digSoundTimer <= 0) {
        this.digSoundTimer = 0.23;
        this.audio.play('dig', { material: block.sound, vol: 0.6 });
        this.swing();
        this.particles.burst({ x: targetBlock.x + 0.5 + targetBlock.nx * 0.52, y: targetBlock.y + 0.5 + targetBlock.ny * 0.52, z: targetBlock.z + 0.5 + targetBlock.nz * 0.52 }, block.particleColor || '#999999', 2, { speed: 1.4, up: 1.0, size: 0.065, life: 0.5, collide: false, spread: 0.16 });
      }
      if (this.miningProgress > 0.02) {
        this.crack.visible = true;
        this.crack.position.set(targetBlock.x + 0.5, targetBlock.y + 0.5, targetBlock.z + 0.5);
        const stage = Math.min(4, Math.floor(this.miningProgress * 5));
        if (this.crack.material.map !== VH.Textures.atlas.cracks[stage]) {
          this.crack.material.map = VH.Textures.atlas.cracks[stage];
          this.crack.material.needsUpdate = true;
        }
      } else this.crack.visible = false;
      if (this.miningProgress >= 1) {
        this.crack.visible = false;
        this._breakBlock(targetBlock);
      }
    }
  }

  VH.Player = Player;
})();
