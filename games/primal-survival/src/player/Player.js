// Player controller: movement, swimming, diving, climbing, riding, camera and visuals.
import * as THREE from 'three';
import { clamp, lerp, damp, TAU } from '../core/Utils.js';
import { Inventory, Equipment, equipSlotFor } from '../items/Inventory.js';
import { getItem } from '../items/ItemDatabase.js';
import { rawHeight, WATER_LEVEL, BIOMES, HALF, slopeAt } from '../world/Terrain.js';
import { CAVE_Y } from '../world/Caves.js';
import { createHumanoid, animateHumanoid } from './Character.js';

const WALK_SPEED = 4.5;
const SPRINT_SPEED = 7.0;
const CROUCH_SPEED = 2.25;
const SWIM_SPEED = 3.3;
const SWIM_SPRINT = 5.0;
const JUMP_VEL = 7.2;
const GRAVITY = 20.0;
const HOTBAR_SIZE = 8;

export class Player {
  constructor(game) {
    this.game = game;
    this.position = new THREE.Vector3(-80, 6, 1150);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI; // facing south (+Z) toward the sea at spawn? camera looks -Z for yaw 0; PI looks +Z
    this.pitch = -0.05;
    this.camYaw = this.yaw; this.camPitch = -0.08;
    this.firstPerson = false;
    this.cameraDistance = 4.8;
    this.fov = 72;
    this.aiming = false;
    this.onGround = false;
    this.crouching = false;
    this.sprinting = false;
    this.moving = false;
    this.inWater = false;
    this.underwater = false;
    this.swimming = false;
    this.diving = false;
    this.inCave = false;
    this.inCaveWater = false;
    this.icePatch = false;
    this.caveZone = 'main';
    this.onStructure = null;
    this.climbing = false;
    this.mount = null;
    this.controlsEnabled = true;
    this.stepAccum = 0;
    this.swimStroke = 0;
    this.fallStartY = null;
    this.hotbarIndex = 0;
    this.lastDamageTime = -99;
    this.hotbar = [0, 1, 2, 3, 4, 5, 6, 7];
    this.deathT = 0;

    this.inventory = new Inventory(60, { kind: 'player', weightCapacity: 120 });
    this.equipment = new Equipment();

    // Model
    this.rig = createHumanoid();
    this.model = this.rig.group;
    this.model.position.copy(this.position);
    game.scene.add(this.model);
    this.model.visible = false;

    // Dynamic light carried by the player (torch / lantern / campfire glow).
    this.light = new THREE.PointLight(0xffb060, 0, 18, 1.7);
    this.light.position.set(0, 1.6, 0);
    game.scene.add(this.light);

    // Camera state
    this._camPos = new THREE.Vector3();
    this._camTarget = new THREE.Vector2();
    this._fwd = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._initialisedCam = false;
    this._attackAnim = 0;
    this._blockT = 0;
    this._lastHurt = 0;
  }

  // ---------------------------------------------------------------------------
  // Basic getters
  // ---------------------------------------------------------------------------
  get survival() { return this.game.survival; }
  get eyeHeight() { return this.crouching ? 1.15 : 1.62; }
  get dead() { return this.survival?.dead; }
  get heldSlotItem() { return this.inventory.slots[this.hotbarIndex] || null; }
  get heldItem() { const s = this.heldSlotItem; return s ? getItem(s.id) : null; }
  get heldItemId() { const s = this.heldSlotItem; return s ? s.id : null; }
  get heldItemDef() { return this.heldItem; }
  get armor() { return this.equipment; }
  get rideSpeedMult() { return (this.survival?.speedMult || 1) * (this.survival?.overloaded ? 0.62 : 1); }

  getLookDir(out = new THREE.Vector3()) {
    const cp = Math.cos(this.camPitch);
    out.set(-Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp);
    return out.normalize();
  }
  getForwardFlat(out = new THREE.Vector3()) {
    out.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    return out;
  }
  getRightFlat(out = new THREE.Vector3()) {
    out.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    return out;
  }
  getEyePosition(out = new THREE.Vector3()) {
    if (this.mount) return out.set(this.position.x, this.position.y + 1.6 + this.mount.rideHeight * 0.55, this.position.z);
    return out.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }
  getChestPosition(out = new THREE.Vector3()) {
    return out.set(this.position.x, this.position.y + (this.mount ? 1.9 + this.mount.rideHeight * 0.5 : 1.2), this.position.z);
  }

  // ---------------------------------------------------------------------------
  // Inventory helpers
  // ---------------------------------------------------------------------------
  give(id, count = 1, opts = {}) {
    const it = getItem(id); if (!it) return count;
    const left = this.inventory.add(id, count, opts);
    const added = count - left;
    if (added > 0) {
      this.game.missions.record('gather', id, added, { silent: opts.silent });
      if (!opts.silent) this.game.ui.toast(`+${added} ${it.name}`, 'loot', 2.2);
    }
    if (left > 0 && !opts.silent) this.game.ui.toast(`Inventory full / too heavy for ${it.name}`, 'warn', 2.5);
    return left;
  }
  hasItem(id, count = 1) { return this.inventory.hasItem(id, count); }
  countItem(id) { return this.inventory.countItem(id); }
  removeItem(id, count = 1) { return this.inventory.removeItem(id, count); }

  selectHotbar(i) {
    this.hotbarIndex = ((i % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
    this.game.audio.play('uiHover');
    this.refreshArmor();
  }
  cycleHotbar(dir) { this.selectHotbar(this.hotbarIndex + dir); }

  refreshArmor() {
    if (this.rig?.setArmor) this.rig.setArmor(this.equipment);
  }
  refreshHeld() {
    if (!this.rig?.setHeld) return;
    this.rig.setHeld(this.mount ? null : this.heldItemId);
  }

  // ---------------------------------------------------------------------------
  // Movement
  // ---------------------------------------------------------------------------
  update(dt) {
    if (!this.controlsEnabled) return;
    const input = this.game.input, surv = this.survival;
    if (surv.dead) { this.updateDead(dt); return; }

    // Look
    const look = input.consumeLook();
    if (!this.game.ui.wheelOpen) {
      this.camYaw -= look.dx;
      this.camPitch = clamp(this.camPitch - look.dy, -1.35, 1.25);
      if (this.camYaw > Math.PI) this.camYaw -= TAU; else if (this.camYaw < -Math.PI) this.camYaw += TAU;
    }
    this.yaw = this.camYaw;

    // Toggle crouch on C (ground only; in water/mount handled below)
    if (input.hit('KeyC')) {
      if (this.mount) { /* mount descent handled as held key */ }
      else if (this.swimming) this.diving = true;
      else if (!this.inWater) { this.crouching = !this.crouching; }
    }
    if (!input.down('KeyC') && this.swimming && !this.mount) {
      // keep diving while held, surface floats back unless C held; auto-float gently upward
    }
    if (this.crouching && this.swimming) this.crouching = false;

    if (this.mount) { this.updateMounted(dt); this.updateVisuals(dt); return; }
    this.updateOnFoot(dt);
    this.updateVisuals(dt);
  }

  _inputVector() {
    const input = this.game.input;
    let ix = 0, iz = 0;
    if (input.down('KeyW') || input.down('ArrowUp')) iz += 1;
    if (input.down('KeyS') || input.down('ArrowDown')) iz -= 1;
    if (input.down('KeyD') || input.down('ArrowRight')) ix += 1;
    if (input.down('KeyA') || input.down('ArrowLeft')) ix -= 1;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    return { ix, iz, len: Math.min(1, len) };
  }

  updateOnFoot(dt) {
    const input = this.game.input, surv = this.survival;
    const { ix, iz, len } = this._inputVector();
    const inCave = this.inCave;
    const pos = this.position, vel = this.velocity;

    // --- Environment under feet ---
    let ground = inCave ? CAVE_Y : rawHeight(pos.x, pos.z);
    const waterSurface = WATER_LEVEL;
    const rawDepth = waterSurface - ground; // how deep water is at this spot
    const isCaveWater = inCave && this.inCaveWater;
    const wasSwimming = this.swimming;

    // Surface swimming begins when feet fall below surface and water is deep enough.
    if (!inCave && rawDepth > 1.45 && pos.y < waterSurface - 0.35) {
      this.swimming = true;
    }
    if (this.swimming && (inCave || rawDepth <= 1.25 || (this.onGround && rawDepth < 1.2))) {
      // Reached shallow water or shore.
      if (rawDepth <= 1.25) this.swimming = false;
    }

    let wx = 0, wz = 0;
    const fwd = this.getForwardFlat(this._fwd);
    wx = fwd.x * iz + (-fwd.z) * ix;
    wz = fwd.z * iz + (fwd.x) * ix;
    const wishLen = Math.hypot(wx, wz);
    if (wishLen > 1) { wx /= wishLen; wz /= wishLen; }

    const wantSprint = (input.down('ShiftLeft') || input.down('ShiftRight')) && iz > 0.1 && !this.crouching;

    if (this.swimming) {
      // ------------- Swimming / diving -------------
      this.onGround = false; this.climbing = false; this.sprinting = false;
      let targetY = waterSurface - 1.05;
      const diveHeld = input.down('KeyC');
      if (diveHeld) this.diving = true;
      if (input.down('Space')) { this.diving = false; targetY = waterSurface - 0.95; }
      if (!this.diving) {
        // Float up gently toward surface; Space boosts upward slightly.
        vel.y = damp(vel.y, input.down('Space') ? 2.4 : (pos.y < targetY - 0.05 ? 1.6 : 0.0), 4, dt);
      } else {
        vel.y = damp(vel.y, input.down('Space') ? 2.2 : -2.8, 4, dt);
      }
      // Horizontal swim
      const sp = (wantSprint && surv.stamina > 1 ? SWIM_SPRINT : SWIM_SPEED) * (wantSprint ? Math.max(0.9, surv.speedMult) : Math.min(1.25, surv.speedMult));
      const accel = 5.5;
      vel.x = damp(vel.x, wx * sp, accel, dt);
      vel.z = damp(vel.z, wz * sp, accel, dt);
      pos.x += vel.x * dt; pos.z += vel.z * dt; pos.y += vel.y * dt;
      if (wantSprint && wishLen > 0.1) { surv.stamina = Math.max(0, surv.stamina - dt * 3.2); surv._staminaDelay = 0.6; this.sprinting = true; }
      // Don't sink below the sea floor or rise above the surface
      const floorY = ground + 0.55;
      const maxY = waterSurface - 0.82;
      if (pos.y < floorY) { pos.y = floorY; if (vel.y < 0) vel.y = 0; }
      if (pos.y > maxY) { pos.y = maxY; if (vel.y > 0) vel.y = 0; }
      if (pos.y >= maxY - 0.06 && !diveHeld) this.diving = false;
      this.inWater = true;
      this.underwater = pos.y + 1.45 < waterSurface - 0.03;
      this.moving = wishLen > 0.1;
      // Wake / stroke audio
      this.swimStroke += dt * (1.4 + Math.hypot(vel.x, vel.z) * 0.42);
      if (this.swimStroke > 0.8) {
        this.swimStroke = 0;
        if (!this.underwater) { this.game.audio.play('swim', { vol: 0.5 }); this.game.effects.splash(new THREE.Vector3(pos.x, waterSurface, pos.z), 5, 0.4); }
        else this.game.audio.play('swim', { vol: 0.3 });
      }
      if (!wasSwimming) { this.game.audio.play('splash'); this.game.effects.splash(new THREE.Vector3(pos.x, waterSurface, pos.z), 18, 1); }
      this._resolveWorldBounds();
      return;
    }

    // ------------- Ground / wading -------------
    this.diving = false;
    const depthHere = Math.max(0, waterSurface - ground);
    const wading = !inCave && depthHere > 0.15 && pos.y < waterSurface + 0.4;
    this.inWater = wading || isCaveWater;
    this.underwater = false;

    let speed = this.crouching ? CROUCH_SPEED : (wantSprint && iz > 0.1 ? SPRINT_SPEED : WALK_SPEED);
    speed *= surv.speedMult;
    if (surv.overloaded) speed *= 0.62;
    if (surv.effects.fear > 0) speed *= 0.85;
    if (wading) speed *= clamp(1 - depthHere * 0.25, 0.45, 0.94);
    if (inCave) speed *= 0.95;

    // Slope handling
    let slope = 0;
    if (!inCave && wishLen > 0.05) {
      const ahead = rawHeight(pos.x + wx * 1.4, pos.z + wz * 1.4);
      slope = (ahead - ground) / 1.4;
    }
    const slopeAlong = wishLen > 0.05 ? slope : 0;
    this.climbing = !inCave && slopeAlong > 1.15 && this.onGround;
    if (slopeAlong > 0.45 && !this.climbing) speed *= clamp(1 - (slopeAlong - 0.45) * 0.5, 0.45, 1);
    if (this.climbing) {
      speed = Math.min(speed, 2.3) * (this.hasClimbingPick() ? 1.25 : 0.82);
      // Climbing costs stamina
      if (wishLen > 0.1 && !surv.useStamina(dt * (this.hasClimbingPick() ? 2.2 : 5.2))) speed *= 0.35;
    }
    if (this.crouching) this.climbing = false;

    // Sprint stamina
    this.sprinting = false;
    if (wantSprint && wishLen > 0.1 && !this.crouching && !this.climbing && this.onGround) {
      if (surv.stamina > 0.5) {
        this.sprinting = true;
        surv.stamina = Math.max(0, surv.stamina - dt * (surv.food > 10 ? 8.2 : 12));
        surv._staminaDelay = 0.75;
      } else speed = Math.min(speed, WALK_SPEED * surv.speedMult);
    }

    // Horizontal velocity (snappy on ground, less control in air)
    const accel = this.onGround ? 14 : 5.0;
    const targetVX = wx * speed, targetVZ = wz * speed;
    vel.x = damp(vel.x, targetVX, accel, dt);
    vel.z = damp(vel.z, targetVZ, accel, dt);

    // Jump / climb step-up
    if (input.hit('Space') && this.onGround) {
      if (wishLen > 0.1 && slopeAlong > 0.95) {
        // hop up steep slopes
        vel.y = JUMP_VEL * 0.92;
      } else {
        vel.y = this.crouching ? JUMP_VEL * 0.72 : JUMP_VEL;
        if (this.crouching) this.crouching = false;
      }
      this.onGround = false; this.fallStartY = pos.y;
      surv.useStamina(4);
      this.game.audio.play('jump', { vol: 0.6 });
    }

    // Gravity
    vel.y -= GRAVITY * dt;
    if (vel.y < -38) vel.y = -38;

    pos.x += vel.x * dt; pos.z += vel.z * dt; pos.y += vel.y * dt;
    this._resolveWorldBounds();
    if (this.inCave) { ground = CAVE_Y; }
    else ground = rawHeight(pos.x, pos.z);

    // Land / stay on ground
    const wasOnGround = this.onGround;
    if (pos.y <= ground + 0.001) {
      if (!wasOnGround) {
        const impact = -vel.y;
        if (impact > 9.5) {
          this.game.audio.play('land', { vol: clamp(impact / 20, 0.3, 1) });
          this.game.effects.dust(this._tmp.set(pos.x, pos.y + 0.1, pos.z), 5);
          if (impact > 13.5) {
            const dmg = (impact - 13.5) * 4.2;
            this.survival.takeDamage(dmg, { name: 'A hard fall', type: 'true', bypassArmor: false });
          }
          if (impact > 17) this.game.effects.shake(clamp((impact - 14) * 0.035, 0.1, 0.5));
        }
      }
      if (this.fallStartY == null || pos.y < this.fallStartY) this.fallStartY = pos.y;
      pos.y = ground; vel.y = 0; this.onGround = true;
    } else {
      if (this.fallStartY == null) this.fallStartY = pos.y;
      this.onGround = false;
    }

    // If we just walked into deep water while on foot (no jump), start swimming.
    if (!inCave) {
      const depthAfter = WATER_LEVEL - rawHeight(pos.x, pos.z);
      if (depthAfter > 1.45 && pos.y < WATER_LEVEL - 0.3) { this.swimming = true; this.game.audio.play('splash', { vol: 0.8 }); this.game.effects.splash(new THREE.Vector3(pos.x, WATER_LEVEL, pos.z), 12, 0.8); }
      if (this.icePatch) this.icePatch = false;
    }

    this.moving = wishLen > 0.08 && (Math.abs(vel.x) + Math.abs(vel.z) > 0.4);

    // Footsteps
    if (this.onGround && this.moving) {
      const sp = Math.hypot(vel.x, vel.z);
      this.stepAccum += sp * dt;
      const stride = this.sprinting ? 2.55 : this.crouching ? 1.5 : 2.05;
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        const surface = this._surfaceUnderfoot();
        const vol = this.crouching ? 0.35 : (this.sprinting ? 0.95 : 0.68);
        this.game.audio.footstep(surface, vol, this.sprinting);
        if (surface === 'mud' || surface === 'sand' || surface === 'snow') this.game.effects.dust(new THREE.Vector3(pos.x, pos.y + 0.05, pos.z), surface === 'snow' ? 3 : 1);
        if (surface === 'water') this.game.effects.splash(new THREE.Vector3(pos.x, WATER_LEVEL, pos.z), 3, 0.3);
      }
    } else this.stepAccum = Math.min(this.stepAccum, 1.4);
  }

  hasClimbingPick() {
    // Climbing pick in hotbar or offhand speeds climbing.
    if (this.inventory.slots.slice(0, 8).some((s) => s && s.id === 'climbing_pick')) return true;
    return this.equipment.item('offhand')?.toolType === 'climbing_pick';
  }

  _surfaceUnderfoot() {
    if (this.inCave) return 'cave';
    if (this.inWater) return 'water';
    const b = this.game.world.currentBiome;
    const meta = BIOMES[b];
    if (this.game.building?.isOnStructure?.(this.position)) return 'wood';
    return meta?.surface || 'grass';
  }

  _resolveWorldBounds() {
    const pos = this.position;
    if (this.inCave) {
      const lz = pos.z - CAVE_Y;
      const cave = this.game.caves;
      const wallBroken = cave.progress?.wallBroken;
      if (lz > 35.0) { pos.z = CAVE_Y + 35.0; }
      if (lz < -44.8) { pos.z = CAVE_Y - 44.8; }
      // Vault inside walls
      if (lz < -25.3) {
        if (!wallBroken) { pos.z = CAVE_Y - 25.3; }
        else if (pos.x < -11.0) pos.x = -11.0; else if (pos.x > 11.0) pos.x = 11.0;
      }
      // Main room & barrier doorway
      if (lz >= -25.3 && lz < -22.2) {
        if (!wallBroken || Math.abs(pos.x) > 2.2) {
          // Block: push back to whichever side the player came from
          const prevSide = this._prevCaveZ !== undefined ? this._prevCaveZ : 0;
          if (prevSide < -24.4) { pos.z = CAVE_Y - 25.45; }
          else { pos.z = CAVE_Y - 22.1; }
          if (wallBroken && lz >= -24.4) {
            // slide along doorway edges
            if (pos.x > 2.2) pos.x = 2.2; else if (pos.x < -2.2) pos.x = -2.2;
          }
        }
        pos.x = clamp(pos.x, -30.9, 30.9);
      } else if (lz >= -22.2) {
        pos.x = clamp(pos.x, -30.9, 30.9);
      } else {
        pos.x = clamp(pos.x, -11.0, 11.0);
      }
      this._prevCaveZ = pos.z - CAVE_Y;
      return;
    }
    pos.x = clamp(pos.x, -HALF + 30, HALF - 30);
    pos.z = clamp(pos.z, -HALF + 30, HALF - 30);
    // Soft boundary: beyond island edge the player treads water; no hard wall needed.
  }

  // ---------------------------------------------------------------------------
  // Mounted movement
  // ---------------------------------------------------------------------------
  updateMounted(dt) {
    const input = this.game.input, m = this.mount, sp = m.sp, ride = sp.ride, surv = this.survival;
    const { ix, iz, len } = this._inputVector();
    const pos = this.position; // follows mount
    m.group.position.copy(pos);
    const looking = true;

    // Turn mount toward camera direction when moving.
    if (len > 0.08 || m.flying) {
      let dyaw = this.camYaw - m.yaw;
      while (dyaw > Math.PI) dyaw -= TAU; while (dyaw < -Math.PI) dyaw += TAU;
      m.yaw += dyaw * Math.min(1, dt * (m.flying ? 6 : 8));
      if (m.flying) this.camYaw = m.yaw + clamp(dyaw * 0.0, -1, 1) + (this.camYaw - m.yaw); // keep camera free
    }

    const forward = new THREE.Vector3(-Math.sin(m.yaw), 0, -Math.cos(m.yaw));
    const right = new THREE.Vector3(Math.cos(m.yaw), 0, -Math.sin(m.yaw));

    // Movement capabilities
    const canFly = !!ride.flies;
    const isAquatic = sp.bodyType === 'aquatic';
    const isSwimmer = !!ride.swims;
    const ground = rawHeight(pos.x, pos.z);
    const waterSurface = WATER_LEVEL;
    const deepWater = (waterSurface - ground) > 1.6;

    const wantSprint = (input.down('ShiftLeft') || input.down('ShiftRight')) && iz > 0.1;
    const canSprint = wantSprint && m.stamina > 1;
    let baseSpeed, sprintSpeed;
    if (canFly && m.flying) { baseSpeed = sp.stats.speed * ride.speed * 1.9; sprintSpeed = sp.stats.sprint * ride.speed * 1.55; }
    else if (isAquatic && deepWater) { baseSpeed = sp.stats.speed * ride.speed * 1.55; sprintSpeed = sp.stats.sprint * ride.speed * 1.3; }
    else if (isSwimmer && deepWater && pos.y < waterSurface - 0.9) { baseSpeed = sp.stats.speed * ride.speed * 1.15; sprintSpeed = sp.stats.sprint * ride.speed * 1.05; }
    else { baseSpeed = sp.stats.speed * ride.speed * 1.12; sprintSpeed = sp.stats.sprint * ride.speed * 1.12; }
    const mult = Math.max(0.85, surv.speedMult);
    const speed = (canSprint ? sprintSpeed : baseSpeed) * mult;

    let vx = 0, vz = 0;
    if (len > 0.01) {
      // W/S move relative to the mount's facing, A/D steer by strafing + turning toward camera.
      const fx = -Math.sin(this.camYaw) * iz + Math.cos(this.camYaw) * ix;
      const fz = -Math.cos(this.camYaw) * iz - Math.sin(this.camYaw) * ix;
      const fl = Math.hypot(fx, fz) || 1;
      vx = (fx / fl) * speed; vz = (fz / fl) * speed;
    }
    m.velocity.x = damp(m.velocity.x, vx, 4.5, dt);
    m.velocity.z = damp(m.velocity.z, vz, 4.5, dt);

    // Vertical control
    const upHeld = input.down('Space');
    const downHeld = input.down('KeyC');
    let flying = m.flying;

    if (canFly) {
      const minFlyY = Math.max(ground, waterSurface - 0.2) + 0.15;
      if (!flying && upHeld) {
        if (m.stamina > 2) { flying = true; m.velocity.y = 6.5; this.game.audio.play('whistle', { vol: 0.3 }); }
      }
      if (flying) {
        let vy = 0;
        if (upHeld && m.stamina > 0.5) { vy += 6.8; m.stamina = Math.max(0, m.stamina - dt * 5); }
        if (downHeld) vy -= 7.5;
        if (!upHeld && !downHeld) vy = m.stamina > 1 ? 0.35 : -2.2;
        if (canSprint && m.stamina > 0.5) m.stamina = Math.max(0, m.stamina - dt * 2.2);
        m.velocity.y = damp(m.velocity.y, vy, 5, dt);
        pos.y += m.velocity.y * dt;
        if (pos.y <= minFlyY) { pos.y = minFlyY; m.velocity.y = 0; if (!upHeld) { flying = false; } }
        if (pos.y > 150) { pos.y = 150; if (m.velocity.y > 0) m.velocity.y = 0; }
        if (downHeld && pos.y <= minFlyY + 0.2) flying = false;
      } else {
        pos.y = damp(pos.y, minFlyY, 12, dt); m.velocity.y = 0;
      }
    } else if (isSwimmer && deepWater) {
      // Surface swim or dive (aquatic mounts dive; semi-aquatic can swim at surface)
      const surfaceY = waterSurface - (isAquatic ? 0.9 : 0.75);
      if (isAquatic) {
        let vy = 0;
        if (downHeld) vy -= 3.8;
        if (upHeld) vy += 3.4;
        if (!downHeld && !upHeld) vy = pos.y < surfaceY - 0.1 ? 0.6 : (pos.y > surfaceY + 0.1 ? -0.4 : 0);
        m.velocity.y = damp(m.velocity.y, vy, 4, dt);
        pos.y += m.velocity.y * dt;
        const floorY = ground + 0.9;
        const topY = waterSurface - 0.55;
        if (pos.y < floorY) { pos.y = floorY; if (m.velocity.y < 0) m.velocity.y = 0; }
        if (pos.y > topY) { pos.y = topY; if (m.velocity.y > 0) m.velocity.y = 0; }
      } else {
        // Semiaquatic mount floats on the surface; C dives briefly
        const target = downHeld ? Math.max(ground + 0.7, surfaceY - 2.2) : surfaceY;
        pos.y = damp(pos.y, target, 3, dt); m.velocity.y = 0;
      }
      if (canSprint && m.stamina > 0.5) m.stamina = Math.max(0, m.stamina - dt * 1.5);
    } else {
      // Ground / wading
      if (isAquatic && deepWater) {
        // Aquatic mount cannot leave water; hold near surface
        pos.y = waterSurface - 0.75; m.velocity.y = 0;
      } else {
        const moveLen = Math.hypot(m.velocity.x, m.velocity.z);
        const y = pos.y + (pos.y > ground + 0.6 ? -0.6 : 0);
        // Snap to terrain (climb slopes smoothly)
        let gy = ground;
        if (pos.y > ground + 1.2) { m.velocity.y -= GRAVITY * dt; pos.y += m.velocity.y * dt; if (pos.y < ground) { pos.y = ground; m.velocity.y = 0; } }
        else { pos.y = damp(pos.y, Math.max(ground, WATER_LEVEL - 1.0), 18, dt); m.velocity.y = 0; }
        if (canSprint && m.stamina > 0.5 && moveLen > 1) m.stamina = Math.max(0, m.stamina - dt * 3.5);
      }
      // Flying mount can take off again with Space handled above; otherwise Space hops? ignored.
    }

    pos.x += m.velocity.x * dt; pos.z += m.velocity.z * dt;
    pos.x = clamp(pos.x, -HALF + 30, HALF - 30); pos.z = clamp(pos.z, -HALF + 30, HALF - 30);

    // Sync mount
    m.group.position.copy(pos);
    m.group.rotation.y = m.yaw;
    m.flying = flying;
    m.mountedSpeed = Math.hypot(m.velocity.x, m.velocity.z);
    m.state = 'mounted';
    m.ridden = true;
    if (m.stamina < m.maxStamina) m.stamina = Math.min(m.maxStamina, m.stamina + dt * 3.2);

    // Environment flags
    this.inWater = pos.y + 0.4 < waterSurface && (waterSurface - ground) > 0.4;
    this.underwater = pos.y + (canFly && flying ? 2.0 : 1.2) < waterSurface - 0.15;
    this.swimming = isSwimmer && this.inWater && this.underwater;
    this.onGround = !flying && pos.y <= Math.max(ground, 0) + 0.7;
    this.moving = m.mountedSpeed > 0.4;
    this.sprinting = canSprint && len > 0.1;

    // Rotate mount smoothly when idle too (third-person camera uses camYaw directly)
    if (len > 0.05) {
      m.yaw = Math.atan2(-m.velocity.x, -m.velocity.z);
      // Blend camYaw softly behind mount so W continues forward along camera.
    }
    m.group.rotation.y = m.yaw + (len > 0.05 ? 0 : 0);
    // Face camera yaw when moving straight so camera-forward movement lines up.
    if (len > 0.05) {
      let targetYaw = this.camYaw;
      let d = targetYaw - m.yaw; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      m.yaw = targetYaw;
      m.group.rotation.y = m.yaw;
    }

    // HUD mount info
    this._mountState = { flying, swimming: this.swimming, canFly, isAquatic };
  }

  mountCreature(creature) {
    if (!creature || !creature.canRide()) return false;
    this.mount = creature;
    creature.ridden = true; creature.state = 'mounted';
    creature.velocity.set(0, 0, 0);
    this.position.copy(creature.group.position);
    // Face where the player was looking
    this.camYaw = creature.yaw;
    this.crouching = false; this.swimming = false; this.climbing = false;
    this.rig.setHeld(null);
    this.game.audio.play('whistle', { vol: 0.5 });
    this.game.missions.record('ride', creature.speciesId, 1);
    this.game.missions.record('ride', 'any', 1);
    if (creature.sp.ride?.flies) this.game.missions.record('fly', creature.speciesId, 1);
    return true;
  }

  dismount() {
    if (!this.mount) return;
    const m = this.mount;
    const pos = this.position.clone();
    // Place player beside the mount.
    const side = new THREE.Vector3(Math.cos(m.yaw), 0, -Math.sin(m.yaw));
    for (const s of [1, -1]) {
      const nx = pos.x + side.x * s * (m.radius + 1.2), nz = pos.z + side.z * s * (m.radius + 1.2);
      const gy = rawHeight(nx, nz);
      const wet = (WATER_LEVEL - gy) > 1.4;
      if (m.isAquatic) {
        // Aquatic mounts: dismount onto nearest shallow ground or tread water
        this.position.set(nx, wet ? WATER_LEVEL - 1.0 : gy, nz);
        if (wet) this.swimming = true;
        break;
      }
      if (!wet) { this.position.set(nx, Math.max(gy, WATER_LEVEL - 0.6), nz); break; }
      this.position.set(pos.x, pos.y + 0.5, pos.z);
    }
    m.ridden = false; m.flying = false; m.velocity.set(0, 0, 0); m.state = 'follow'; m.order = 'follow';
    m.group.position.copy(pos); m.group.position.y = Math.min(pos.y, Math.max(rawHeight(pos.x, pos.z), WATER_LEVEL - 1.0));
    if (m.isAquatic) m.group.position.y = Math.max(rawHeight(pos.x, pos.z) + 0.9, WATER_LEVEL - 0.9);
    this.mount = null; this.onGround = false; this.velocity.set(0, 0, 0);
    if (m.isAquatic && m.group.position.y > WATER_LEVEL - 0.6) {
      // Aquatic mount was on land: teleport it gently to the water surface if possible
      const w = this.game.world;
      m.group.position.y = Math.max(WATER_LEVEL - 0.9, rawHeight(pos.x, pos.z));
    }
    this.rig.setHeld(this.heldItemId);
    this.game.audio.play('uiClose');
  }

  updateDead(dt) {
    this.deathT += dt;
    const look = this.game.input.consumeLook();
    this.camYaw -= look.dx * 0.4; this.camPitch = clamp(this.camPitch - look.dy * 0.4, -0.6, 0.9);
  }

  // ---------------------------------------------------------------------------
  // Visual rig + camera
  // ---------------------------------------------------------------------------
  updateVisuals(dt) {
    const model = this.model;
    const rig = this.rig;
    if (this.mount) {
      model.visible = false;
    } else {
      model.visible = !this.firstPerson || this.gorge;
      model.position.copy(this.position);
      model.rotation.y = this.camYaw;
      const sp = Math.hypot(this.velocity.x, this.velocity.z);
      if (this._attackAnim > 0) { rig.attackT = Math.min(1, this._attackAnim); this._attackAnim = 0; }
      if (rig.hurtT <= 0.01 && this._pendingHurt) { rig.hurtT = 1; this._pendingHurt = false; }
      const aimingRanged = this.aiming && this.heldItem?.weapon?.kind === 'ranged';
      animateHumanoid(rig, dt, {
        speed: this.swimming ? 1.5 : sp, onGround: this.onGround || this.swimming || this.inCave, sprinting: this.sprinting, crouching: this.crouching,
        swimming: this.swimming, riding: false, aiming: aimingRanged, holdingRanged: (this.heldItem?.weapon?.kind === 'ranged') && !this.swimming,
        blocking: this._blockT > 0, pitch: this.camPitch,
      });
      rig.setHeld(this.heldItemId);
    }
    // Light: torch/lantern in hotbar or cave
    this._updateHeldLight();
    this._updateCamera(dt);
    if (this._camPos.x === undefined) this._camPos.copy(this.game.camera.position);
  }

  _updateHeldLight() {
    const id = this.heldItemId;
    const hasTorch = id === 'torch' || this.inventory.slots.slice(0, 8).some((s) => s && (s.id === 'torch' || s.id === 'lantern'));
    let intensity = 0, dist = 18;
    if (hasTorch) { intensity = 2.6; dist = 20; }
    if (id === 'torch') { intensity = 3.6; dist = 24; }
    if (id === 'lantern') { intensity = 3.2; dist = 22; }
    // campfires near
    const p = this.position;
    const b = this.game.building;
    if (b) {
      for (const st of b.structures) {
        if (st.light && st.lit !== false) {
          const d = Math.hypot(st.x - p.x, st.z - p.z);
          if (d < 9) intensity = Math.max(intensity, 1.4 + (1 - d / 9) * 0.8);
        }
      }
    }
    // Slight pulsing for torchlight
    this.light.intensity = damp(this.light.intensity, intensity, 6, 1 / 60);
    this.light.distance = dist;
    this.light.position.set(p.x, p.y + (this.mount ? 2.6 : 1.7), p.z);
  }

  _updateCamera(dt) {
    const cam = this.game.camera, input = this.game.input;
    const held = this.heldItem;
    const weapon = held?.weapon;
    // Aiming (RMB) zooms; spyglass zooms further.
    const zoomFactor = this.aiming ? (weapon?.aimZoom || (held?.toolType === 'spyglass' ? 2.6 : 1.25)) : 1;
    const baseFov = this.game.settings?.fov || 72;
    const targetFov = baseFov / zoomFactor;
    this.fov = damp(this.fov, targetFov, 14, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }

    let target, dist, shoulder = 0.65, height = 0.12;
    const eye = this.getEyePosition(this._tmp);
    if (this.mount) {
      const m = this.mount;
      target = new THREE.Vector3(this.position.x, this.position.y + 2.0 + m.rideHeight * 0.55, this.position.z);
      dist = this.firstPerson ? 0 : (8.5 + m.modelLength * 0.55) / zoomFactor;
      shoulder = 1.1; height = 0.9;
    } else if (this.firstPerson) {
      target = eye.clone(); dist = 0; shoulder = 0; height = 0;
      // In first person the body stays hidden but we still want to see the held weapon slightly.
    } else {
      const crouchDrop = this.crouching ? 0.38 : 0;
      target = new THREE.Vector3(this.position.x, this.position.y + this.eyeHeight - crouchDrop + height, this.position.z);
      dist = (this.swimming ? 3.4 : this.aiming ? 2.3 : this.cameraDistance) / zoomFactor;
      if (this.inCave) dist *= 0.8;
    }

    this._camTarget = { x: this.inCave ? 0 : 0, yaw: this.camYaw };
    const dir = this.getLookDir(new THREE.Vector3());
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    // camera pivot = target + right*shoulder
    const pivot = target.clone().addScaledVector(right, shoulder);
    let desired;
    if (dist <= 0.01) {
      desired = target.clone();
    } else {
      desired = pivot.clone().addScaledVector(dir, -dist);
      // Prevent camera clipping into terrain or cave floor.
      const floor = this.inCave ? CAVE_Y + 0.5 : Math.max(rawHeight(desired.x, desired.z), WATER_LEVEL - 2.5) + 0.55;
      if (desired.y < floor) desired.y = floor;
      if (this.inCave) {
        desired.x = clamp(desired.x, -31, 31);
        const lz = desired.z - CAVE_Y;
        if (lz > 35.2) desired.z = CAVE_Y + 35.2;
        if (lz < -23.6 && !this.game.caves.progress?.wallBroken) desired.z = CAVE_Y - 23.6;
        desired.y = Math.min(desired.y, CAVE_Y + 9.6);
      }
    }
    if (!this._initialisedCam) { this._camPos.copy(desired); this._initialisedCam = true; }
    else this._camPos.lerp(desired, 1 - Math.exp(-dt * (this.firstPerson || dist <= 0.01 ? 40 : 14)));
    // Extra collision for third-person camera against terrain after smoothing
    let camY = this._camPos.y;
    if (!this.inCave) { const f = Math.max(rawHeight(this._camPos.x, this._camPos.z), WATER_LEVEL - 3) + 0.45; if (camY < f) { camY = f; this._camPos.y = f; } }
    cam.position.copy(this._camPos);

    // Look-at: when third person, look slightly above target; camera at desired looks along dir into pivot.
    if (dist <= 0.01) {
      const lookAt = target.clone().add(dir);
      cam.lookAt(lookAt);
    } else {
      const lookAt = pivot.clone().addScaledVector(dir, 6).add(new THREE.Vector3(0, height * 0.2, 0));
      cam.lookAt(lookAt);
    }
    // Underwater tint handled by sky fog; add slight roll while swimming?
    cam.rotation.z = 0;
  }

  // ---------------------------------------------------------------------------
  // Damage / healing
  // ---------------------------------------------------------------------------
  takeDamage(amount, source = {}) {
    if (this.dead) return;
    this.survival.takeDamage(amount, source);
    this.rig.hurtT = 1;
    this.game.ui.damageFlash?.(clamp(amount / 35, 0.12, 0.7), source.type || 'physical');
  }
  heal(amount) { this.survival.heal(amount); }

  resetAtSpawn() {
    const sp = this.game.world.spawnPoint;
    this.position.set(sp.x, rawHeight(sp.x, sp.z) + 0.2, sp.z);
    this.velocity.set(0, 0, 0);
    this.yaw = this.camYaw = 0.4; this.camPitch = -0.06; // look inland toward the island centre (north-west)
    this.mount = null; this.inCave = false; this.swimming = false; this.diving = false; this.underwater = false; this.onGround = false;
    this._initialisedCam = false;
    this.model.position.copy(this.position);
  }

  serialize() {
    return {
      x: this.position.x, y: this.position.y, z: this.position.z, yaw: this.camYaw, pitch: this.camPitch, firstPerson: this.firstPerson,
      hotbarIndex: this.hotbarIndex, crouching: this.crouching, inCave: !!this.inCave,
      inventory: this.inventory.serialize(), equipment: this.equipment.serialize(),
    };
  }
  load(d) {
    if (!d) return;
    this.position.set(d.x ?? 0, d.y ?? 5, d.z ?? 0);
    this.velocity.set(0, 0, 0); this.camYaw = d.yaw ?? 0; this.camPitch = d.pitch ?? -0.06; this.yaw = this.camYaw;
    this.firstPerson = !!d.firstPerson; this.hotbarIndex = d.hotbarIndex || 0; this.crouching = !!d.crouching;
    this.inventory.load(d.inventory); this.equipment.load(d.equipment);
    this._initialisedCam = false;
    this.refreshArmor(); this.refreshHeld();
  }
}
