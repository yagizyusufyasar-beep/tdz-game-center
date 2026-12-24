// A single living creature: stats, procedural model, wild/tamed AI, taming, combat, growth and breeding.
import * as THREE from 'three';
import { clamp, lerp, damp, angleLerp, angleDiff, TAU, rand, randInt, pick, chance, uid } from '../core/Utils.js';
import { getSpecies, FOOD_LABELS } from './SpeciesDatabase.js';
import { buildCreatureModel, animateCreatureModel } from './CreatureModel.js';
import { rawHeight, WATER_LEVEL } from '../world/Terrain.js';
import { CAVE_Y } from '../world/Caves.js';
import { getItem, itemName } from '../items/ItemDatabase.js';

const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
export const PLAYER_TARGET = { isPlayer: true };

export const WHISTLE_ORDERS = [
  { id: 'follow', key: '1', name: 'Follow', icon: '🐾', desc: 'Come with me' },
  { id: 'stay', key: '2', name: 'Stay', icon: '✋', desc: 'Wait here' },
  { id: 'move', key: '3', name: 'Move To', icon: '🎯', desc: 'Go to the marked spot' },
  { id: 'attack', key: '4', name: 'Attack', icon: '⚔', desc: 'Attack my target' },
  { id: 'stop', key: '5', name: 'Stop', icon: '⏹', desc: 'Halt all orders' },
  { id: 'guard', key: '6', name: 'Guard', icon: '🛡', desc: 'Defend this place' },
  { id: 'return', key: '7', name: 'Return', icon: '🌀', desc: 'Come to my side' },
  { id: 'passive', key: '8', name: 'Passive', icon: '🕊', desc: 'Never fight back' },
  { id: 'neutral', key: '9', name: 'Neutral', icon: '⚖', desc: 'Retaliate only' },
  { id: 'aggressive', key: '0', name: 'Aggressive', icon: '🔥', desc: 'Attack wild threats' },
];

export function speciesLoot(sp) {
  const f = sp.features || [];
  const out = [];
  const big = (sp.stats.hp || 100) > 280;
  const size = sp.size || 1;
  if (sp.id === 'ashcrown') return out;
  // Meat
  if (sp.diet === 'herbivore') out.push(['raw_meat', Math.max(1, Math.round(2 + size * 3))]);
  else if (sp.diet === 'piscivore') out.push(['raw_fish', Math.max(1, Math.round(2 + size * 2))], ['raw_meat', 1 + Math.floor(size)]);
  else out.push(['raw_meat', Math.max(2, Math.round(3 + size * 3))]);
  if (big || chance(0.35)) out.push(['prime_meat', big ? 2 : 1]);
  // Hides, pelts, chitin, bones, horn
  const isArmored = f.includes('armor') || f.includes('shell') || f.includes('armor_head') || f.includes('bone_jaws');
  const isFurry = f.includes('fur') || f.includes('mane') || f.includes('sabers');
  const isFeathery = f.includes('feathers') || sp.bodyType === 'bird' || sp.bodyType === 'flyer';
  if (isArmored) out.push(['chitin', 2 + Math.floor(size * 2)]);
  if (isFurry || sp.bodyType === 'mammal') out.push(['pelt', 1 + Math.floor(size)]);
  if (isFeathery) out.push(['hide', 1 + Math.round(size)]);
  if (!isArmored && !isFurry && !isFeathery) out.push(['hide', 1 + Math.round(size * 2)]);
  if (big) out.push(['prime_hide', 1]);
  if (chance(big ? 0.9 : 0.45)) out.push(['bone', 1 + Math.floor(size * 2)]);
  if (f.includes('horns') || f.includes('tusks') || f.includes('brow_horns') || f.includes('crest') || f.includes('long_crest') || f.includes('tall_crest') || f.includes('bull') || f.includes('tail_spikes')) out.push(['keratin', 1 + Math.floor(size)]);
  return out;
}

export class Creature {
  constructor(manager, species, opts = {}) {
    this.manager = manager;
    this.game = manager.game;
    this.sp = typeof species === 'string' ? getSpecies(species) : species;
    this.speciesId = this.sp.id;
    this.id = opts.id || uid('cr');
    this.model = buildCreatureModel(this.sp);
    this.group = this.model.group;
    this.group.userData.creature = this;
    this.model.phase = rand(0, 20);
    this.seed = rand(0, 100);

    this.level = Math.max(1, opts.level ?? randInt(this.sp.levelRange[0], this.sp.levelRange[1]));
    this.wild = opts.wild ?? !opts.tamed;
    this.tamed = opts.tamed ?? !this.wild;
    this.name = opts.name || this.sp.name;
    this.customName = !!opts.customName;
    this.gender = opts.gender || (chance(0.5) ? 'male' : 'female');
    this.growth = clamp(opts.growth ?? 1, 0.45, 1);
    this.care = opts.care ?? 70;
    this.generation = opts.generation ?? 0;
    this.bonuses = { hp: 1, melee: 1, speed: 1, stamina: 1, ...(opts.bonuses || {}) };
    this.mutation = opts.mutation || null;
    this.tamedAt = opts.tamedAt || null;
    this.raisedFromBaby = !!opts.raisedFromBaby || this.growth < 0.99;

    this.tameProgress = opts.tameProgress ?? 0;
    this.effectiveness = opts.effectiveness ?? 1;
    this.knockedOut = false;
    this.torpor = 0;
    this.ridden = false;
    this.flying = false;
    this.swimming = false;
    this.rooted = 0;
    this.attacking = 0;
    this.attackCd = 0;
    this.attackCooldowns = this.sp.attacks.map(() => 0);
    this.bleed = 0; this.burn = 0; this.poison = 0;
    this._statusTickT = 0;
    this.order = opts.order || 'follow';
    this.state = this.tamed ? (opts.state || 'follow') : 'idle';
    this.stateTimer = rand(1, 4);
    this.aiTimer = rand(0.1, 0.5);
    this.scanTimer = rand(0.2, 0.7);
    this.callTimer = rand(4, 16);
    this.aggro = false;
    this.target = null;
    this.attackTarget = null;
    this.movedFromFlee = 0;
    this.unreachable = 0;
    this.wanderTarget = null;
    this.moveTarget = null;
    this.investigatePoint = null;
    this.lastThreatPos = null;
    this.saddle = opts.saddle || null;
    this.breedCooldown = opts.breedCooldown ?? 0;
    this.pregnant = opts.pregnant || null;
    this.herdLeader = null;
    this.caveIndex = opts.caveIndex ?? null;
    this._spawnCaveZ = opts._spawnCaveZ ?? null;
    this.isGuardian = !!opts.isGuardian;
    this.isBoss = this.sp.bodyType === 'boss' || this.sp.id === 'ashcrown';
    this.isAquatic = this.sp.bodyType === 'aquatic' || !!this.model.isAquatic;
    this.isFlyer = this.sp.bodyType === 'flyer' || !!this.model.isFlyer;
    this.canSwimSpecies = !!this.sp.ride?.swims || ['spinosaurus', 'carbonemys'].includes(this.sp.id);
    this.dead = false; this.deadTime = 0; this._lastPlayerHitAt = -99;
    this.yaw = opts.yaw ?? rand(0, TAU);
    this.velocity = new THREE.Vector3();
    this.mountedSpeed = 0;
    this.stamina = 0;

    this._applyScale();
    this.recomputeStats(true);
    this.stamina = this.maxStamina;
    this.hp = opts.hp ?? this.maxHp;
    const px = opts.x ?? 0, pz = opts.z ?? 0;
    this.group.position.set(px, 0, pz);
    this.home = new THREE.Vector3(px, 0, pz);
    this._placeInitial(px, opts.y ?? null, pz);
    this.home.copy(this.group.position);
    this.yaw = this.group.rotation.y = opts.yaw ?? rand(0, TAU);
    if (this.isFlyer && this.wild) this.flying = true;
    if (this.knockedOut) { /* restored via opts below if needed */ }
    if (this.tamed) {
      this.state = opts.state || (this.order === 'stay' ? 'stay' : this.order === 'guard' ? 'guard' : 'follow');
      this.name = opts.name || this.sp.name;
    }
    this.refreshTameLabel();
  }

  // -------------------------------------------------------------------------
  // Derived values
  // -------------------------------------------------------------------------
  get pos() { return this.group.position; }
  get radius() { return Math.max(0.32, this.model.radius * this.growth); }
  get modelLength() { return this.model.length * this.growth; }
  get rideHeight() { return Math.max(0.8, this.model.bodyCenterY * this.growth + this.model.bodyR * 0.35 * this.growth); }
  get isAdult() { return this.growth >= 0.995; }
  get ageStage() { return this.growth >= 0.995 ? 'adult' : this.growth < 0.7 ? 'juvenile' : 'adolescent'; }
  get displayName() { return this.name || this.sp.name; }
  get temperament() { return this.sp.temperament || 'passive'; }
  get canBeTamed() { return this.wild && !this.dead && !this.isBoss && !this.isGuardian && this.sp.tame && this.sp.tame.method !== 'none'; }
  get favoriteFood() { return this.sp.tame?.favorite || null; }
  get favoriteName() { return this.sp.tame?.favorite ? (FOOD_LABELS[this.sp.tame.favorite] || itemName(this.sp.tame.favorite)) : '—'; }

  _applyScale() {
    this.group.scale.setScalar(this.growth);
  }

  recomputeStats(refill = false) {
    const s = this.sp.stats;
    const lv = this.isBoss ? 1 : 1 + 0.055 * (this.level - 1);
    const tameHp = this.tamed ? 1.15 : 1;
    const guard = this.isGuardian ? 1.15 : 1;
    this.maxHp = Math.max(1, Math.round(s.hp * lv * tameHp * (this.bonuses.hp || 1) * guard));
    this.maxStamina = Math.round(s.stamina * (1 + 0.03 * (this.level - 1)) * (this.bonuses.stamina || 1));
    this.maxTorpor = this.isBoss ? 999999 : Math.round(s.torpor * (1 + 0.035 * (this.level - 1)) * (this.isGuardian ? 1.15 : 1));
    this.meleeMult = lv * (this.tamed ? 1.08 : 1) * (this.bonuses.melee || 1) * (this.isGuardian ? 1.12 : 1);
    this.speedMult = (1 + 0.012 * (this.level - 1)) * (this.bonuses.speed || 1) * (this.isGuardian ? 1.05 : 1);
    if (refill) { this.hp = this.maxHp; this.stamina = this.maxStamina; }
  }

  refreshTameLabel() {
    this._foodLabel = this.favoriteName;
  }

  _placeInitial(x, y, z) {
    const pos = this.group.position;
    if (this.caveIndex != null) {
      pos.set(x, CAVE_Y, CAVE_Y + (this._caveLocalZ ?? -14));
      // For guardian spawns manager passes local z via opts._caveLocalZ (treated as z offset from CAVE_Y)
      if (this._spawnCaveZ != null) pos.z = CAVE_Y + this._spawnCaveZ;
      this.flying = false;
      return;
    }
    const raw = rawHeight(x, z);
    if (this.isAquatic) {
      this.flying = false;
      if (raw > WATER_LEVEL - 1.1) pos.y = raw + 0.35;
      else pos.y = clamp(y ?? raw + 1.3, WATER_LEVEL - 5.5, WATER_LEVEL - 0.85);
    } else if (this.isFlyer) {
      if (y != null) { pos.y = y; this.flying = true; }
      else if (this.wild) { pos.y = Math.max(raw, WATER_LEVEL) + 11 + rand(0, 7); this.flying = true; }
      else { pos.y = raw; this.flying = false; }
    } else {
      pos.y = y ?? raw;
    }
  }

  setPosition(x, z, y = null) {
    const pos = this.group.position;
    pos.x = x; pos.z = z;
    const raw = rawHeight(x, z);
    if (this.caveIndex != null) pos.y = CAVE_Y;
    else if (this.isAquatic) pos.y = raw > WATER_LEVEL - 1.1 ? raw + 0.35 : clamp(y ?? raw + 1.3, WATER_LEVEL - 5.5, WATER_LEVEL - 0.85);
    else if (this.isFlyer) pos.y = this.flying ? Math.max(raw, WATER_LEVEL) + 12 : raw;
    else pos.y = y ?? raw;
    this.home.copy(pos);
  }

  // -------------------------------------------------------------------------
  // Riding & saddles
  // -------------------------------------------------------------------------
  get saddleSlotType() { return this.sp.ride?.saddle || null; }
  saddleFits(itemId) {
    const it = typeof itemId === 'string' ? getItem(itemId) : itemId;
    const need = this.saddleSlotType;
    return !!(it && need && it.fits && it.fits.includes(need));
  }
  canRide() {
    return this.tamed && !this.wild && !this.dead && !this.knockedOut && this.isAdult && !!this.sp.ride && !!this.saddle && this.saddleFits(this.saddle);
  }
  saddleItem() { return this.saddle ? getItem(this.saddle) : null; }

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  update(dt) {
    const mgr = this.manager, player = this.game.player;
    if (this.dead) {
      this.deadTime += dt;
      this._animate(dt, 0);
      return;
    }
    if (this.attacking > 0) this.attacking = Math.max(0, this.attacking - dt);
    if (this.attackCd > 0) this.attackCd -= dt;
    for (let i = 0; i < this.attackCooldowns.length; i++) if (this.attackCooldowns[i] > 0) this.attackCooldowns[i] -= dt;
    if (this.rooted > 0) this.rooted -= dt;
    this._statusTick(dt);
    if (this.dead) return;
    if (this.growth < 1 && !this.wild) this._grow(dt);
    else if (this.growth < 1 && this.wild) this.growth = Math.min(1, this.growth + dt * 0.0002);
    if (this.tamed) this.care = Math.max(0, this.care - dt * 0.045);
    if (this.breedCooldown > 0) this.breedCooldown -= dt;
    if (this.pregnant) this._gestate(dt);
    if (this.knockedOut) this.torpor = Math.max(0, this.torpor - dt * (2.2 + this.maxTorpor * 0.011));
    if (this.stamina < this.maxStamina) this.stamina = Math.min(this.maxStamina, this.stamina + dt * (this.ridden ? 0 : 5.5));

    // Ambient calls
    if (!this.isBoss) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) {
        const d = Math.hypot(this.pos.x - player.position.x, this.pos.z - player.position.z);
        if (d < 150 && mgr.callBudget <= 0) this.say(false);
        else this.callTimer = rand(2.5, 6);
      }
    }

    if (this.ridden) {
      this._animate(dt, this.mountedSpeed || Math.hypot(this.velocity.x, this.velocity.z));
      return;
    }

    if (this.knockedOut) {
      this.velocity.set(0, 0, 0);
      this.state = 'unconscious';
      // Flyers settle to the ground when knocked out.
      if (this.isFlyer && this.caveIndex == null) {
        this.flying = false;
        const raw = rawHeight(this.pos.x, this.pos.z);
        this.pos.y = damp(this.pos.y, raw, 8, dt);
      }
      this._clampCave();
      this._animate(dt, 0);
      return;
    }

    if (!this.isFlyer) this.flying = false;
    else if (this.wild) this.flying = true;

    if (this.wild) this._updateWild(dt);
    else this._updateTamed(dt);

    if (!this.ridden) {
      // Global bounds
      if (this.caveIndex != null) {
        this.pos.x = clamp(this.pos.x, -27, 27);
        const lz = clamp(this.pos.z - CAVE_Y, -20.5, 26);
        this.pos.z = CAVE_Y + lz;
        this.pos.y = CAVE_Y;
        this.home.set(0, CAVE_Y, CAVE_Y - 14);
      } else {
        this.pos.x = clamp(this.pos.x, -1460, 1460);
        this.pos.z = clamp(this.pos.z, -1460, 1460);
      }
      this.group.rotation.y = this.yaw;
    }
    this._animate(dt, Math.hypot(this.velocity.x, this.velocity.z));
  }

  _clampCave() {
    if (this.caveIndex == null) return;
    this.pos.x = clamp(this.pos.x, -27, 27);
    this.pos.z = CAVE_Y + clamp(this.pos.z - CAVE_Y, -20.5, 26);
    this.pos.y = CAVE_Y;
  }

  _animate(dt, speed) {
    const state = this.dead ? 'dead' : this.knockedOut ? 'unconscious' : this.state;
    animateCreatureModel(this.model, dt, {
      state, speed, flying: this.flying, swimming: this.swimming, unconscious: this.knockedOut, dead: this.dead,
      attacking: this.attacking > 0, staminaLow: this.stamina < this.maxStamina * 0.18,
    });
  }

  // -------------------------------------------------------------------------
  // Calls
  // -------------------------------------------------------------------------
  say(force = true, vol = 1) {
    const c = this.sp.call;
    if (!c) return;
    if (!force && this.manager.callBudget > 0) return;
    this.game.audio.creatureCall(c, { x: this.pos.x, y: this.pos.y + this.model.bodyCenterY * this.growth, z: this.pos.z }, vol);
    this.manager.callBudget = rand(1.0, 2.0);
    this.callTimer = rand(7, 22);
  }

  // -------------------------------------------------------------------------
  // Status effects & growth & gestation
  // -------------------------------------------------------------------------
  _statusTick(dt) {
    if (this.bleed > 0 || this.burn > 0 || this.poison > 0) {
      this.bleed = Math.max(0, this.bleed - dt); this.burn = Math.max(0, this.burn - dt); this.poison = Math.max(0, this.poison - dt);
      this._statusTickT -= dt;
      if (this._statusTickT <= 0) {
        this._statusTickT = 1;
        let dmg = 0;
        if (this.bleed > 0) dmg += Math.max(1.5, this.maxHp * 0.012);
        if (this.burn > 0) dmg += Math.max(2, this.maxHp * 0.016);
        if (this.poison > 0) dmg += Math.max(1.2, this.maxHp * 0.009);
        if (this.tamed) dmg *= 0.5;
        if (dmg > 0) {
          this.hp -= dmg;
          if (this.burn > 0) this.game.effects.fire(_tmp.set(this.pos.x, this.pos.y + this.model.bodyCenterY * this.growth, this.pos.z), 3, 0.5);
          if (this.hp <= 0) { this.hp = 0; this.die({ credited: this.manager.time - this._lastPlayerHitAt < 30 }); }
        }
      }
    }
    this._statusTickT = this._statusTickT || 0;
  }

  _grow(dt) {
    const mature = Math.max(30, this.sp.breed?.mature || 200);
    const careFactor = 0.78 + (this.care / 100) * 0.42;
    if (!this.game.inCave) this.care = Math.min(100, this.care + dt * 0.08);
    const before = this.growth;
    this.growth = Math.min(1, this.growth + (dt / mature) * careFactor * (this.raisedFromBaby ? 1 : 0.6));
    if (this.growth !== before) {
      this.hp = Math.min(this.maxHp, this.hp + (this.growth - before) * this.maxHp);
      this._applyScale();
      if (this.growth >= 1) {
        this.hp = this.maxHp;
        this.raisedFromBaby = false;
        this.manager.game.missions?.record('adult', this.speciesId, 1);
        this.manager.game.missions?.record('adult', 'any', 1);
        if (this.game.ui) this.game.ui.toast(`${this.displayName} has reached adulthood!`, 'success', 4);
        this.game.audio.play('levelUp', { vol: 0.45 });
        this.game.effects.heal(_tmp.set(this.pos.x, this.pos.y + 1, this.pos.z), 10);
      }
    }
  }

  _gestate(dt) {
    const p = this.pregnant; if (!p) return;
    p.timer -= dt;
    if (p.timer <= 0) {
      this.pregnant = null;
      this.breedCooldown = Math.max(30, (this.sp.breed.gestation || 40) * 1.4);
      this.manager._completeBirth(this, p);
    }
  }

  // -------------------------------------------------------------------------
  // Target helpers
  // -------------------------------------------------------------------------
  _targetPos(out) {
    if (!this.target) return null;
    if (this.target.isPlayer) return out.copy(this.game.player.position);
    return out.copy(this.target.group.position);
  }
  _targetY() {
    if (!this.target) return this.pos.y;
    if (this.target.isPlayer) return this.game.player.position.y;
    const t = this.target;
    return t.pos.y + (t.model?.bodyCenterY || 1) * t.growth * 0.55;
  }
  _targetRadius() {
    if (!this.target) return 0;
    if (this.target.isPlayer) return 0.45;
    return this.target.radius || 0.5;
  }
  _targetAlive() {
    if (!this.target) return false;
    if (this.target.isPlayer) return !this.game.player.dead && !this.game.survival.dead;
    return !this.target.dead && !this.target.wild === false ? !this.target.dead : !this.target.dead;
  }
  _isValidEnemy(t) {
    return t && t !== this && !t.dead && t.wild && !t.tamed && !t.knockedOut && t.caveIndex === this.caveIndex;
  }

  // -------------------------------------------------------------------------
  // Wild AI
  // -------------------------------------------------------------------------
  _updateWild(dt) {
    const player = this.game.player;
    this.aiTimer -= dt;
    if (this.aiTimer <= 0) { this.aiTimer = 0.32; this._wildPerceive(); }
    if (this.aggro && this.target) {
      if (!this._targetAlive()) { this._dropAggro(); }
      else if (!this.target.isPlayer && this.target.dead) this._dropAggro();
      else {
        // Leash check
        const d = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
        const leash = this.isGuardian || this.isBoss ? 60 : 62 + this.sp.size * 10;
        if (!this.isGuardian && !this.isBoss && d > leash) this._dropAggro();
        else if (this.isGuardian && this.caveIndex != null && Math.hypot(this.pos.x - player.position.x, this.pos.z - player.position.z) > 55) this._dropAggro();
        else { this._combat(dt, this.target); return; }
      }
    }
    if (this.state === 'flee') {
      this.stateTimer -= dt;
      const threat = this.lastThreatPos || player.position;
      if (!this.wanderTarget) this.wanderTarget = this._pickFleeTarget(threat.x, threat.z);
      const dThreat = Math.hypot(this.pos.x - threat.x, this.pos.z - threat.z);
      if (this.stateTimer <= 0 || dThreat > 46 + this.sp.size * 8 || !this.wanderTarget) {
        this.state = 'return'; this.wanderTarget = null; this.velocity.set(0, 0, 0);
      } else {
        this._steer(this.wanderTarget.x, this.wanderTarget.z, this._runSpeed(true) * 0.95, dt, null);
      }
      return;
    }
    if (this.state === 'investigate') {
      this.stateTimer -= dt;
      if (!this.investigatePoint || this.stateTimer <= 0) { this.state = 'idle'; this.stateTimer = rand(1, 3); return; }
      const d = Math.hypot(this.pos.x - this.investigatePoint.x, this.pos.z - this.investigatePoint.z);
      if (d < 3) {
        this.velocity.set(0, 0, 0); this.stateTimer = Math.min(this.stateTimer, 2.5);
        this.yaw += dt * 0.6 * Math.sin(this.manager.time * 1.3 + this.seed);
        this.group.rotation.y = this.yaw;
        if (this.stateTimer <= 0) { this.state = 'idle'; this.stateTimer = rand(2, 5); }
      } else this._steer(this.investigatePoint.x, this.investigatePoint.z, this._runSpeed(false), dt, null);
      return;
    }
    if (this.state === 'return') {
      const d = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
      if (d < 4 || this.stateTimer-- <= 0) { this.state = 'idle'; this.stateTimer = rand(2, 6); this.velocity.set(0, 0, 0); }
      else this._steer(this.home.x, this.home.z, this._runSpeed(true) * 0.85, dt, this._homeY());
      return;
    }
    if (this.state === 'graze' || this.state === 'drink') {
      this.velocity.set(0, 0, 0);
      this._alignY(dt, null);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) { this.state = 'idle'; this.stateTimer = rand(1.5, 5); }
      return;
    }
    if (this.state === 'wander' && this.wanderTarget) {
      this.stateTimer -= dt;
      const d = Math.hypot(this.pos.x - this.wanderTarget.x, this.pos.z - this.wanderTarget.z);
      if (d < 2.2 || this.stateTimer <= 0) {
        this.state = 'idle'; this.stateTimer = rand(1.5, 6); this.velocity.set(0, 0, 0);
      } else {
        this._steer(this.wanderTarget.x, this.wanderTarget.z, this._walkSpeed(), dt, this._wanderY(this.wanderTarget));
      }
      return;
    }
    // idle
    this.velocity.set(0, 0, 0);
    this._alignY(dt, null);
    this.state = 'idle';
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) this._chooseIdleActivity();
    else if (this.isFlyer && this.flying) {
      // Hover gently above home while idle
      this.pos.y = damp(this.pos.y, this._flyHeightAt(this.home.x, this.home.z), 1.6, dt);
    }
  }

  _homeY() {
    if (this.caveIndex != null) return CAVE_Y;
    const raw = rawHeight(this.home.x, this.home.z);
    if (this.isAquatic) return clamp(raw + 1.3, WATER_LEVEL - 5, WATER_LEVEL - 0.9);
    if (this.isFlyer) return Math.max(raw, WATER_LEVEL) + 12;
    return raw;
  }
  _flyHeightAt(x, z) { return Math.max(rawHeight(x, z), WATER_LEVEL) + 12 + Math.sin(this.manager.time * 0.35 + this.seed) * 2.2; }
  _wanderY(t) {
    if (!t) return null;
    if (this.isFlyer) return this._flyHeightAt(t.x, t.z);
    if (this.isAquatic) return clamp(rawHeight(t.x, t.z) + 1.6, WATER_LEVEL - 4.5, WATER_LEVEL - 0.9);
    return null;
  }

  _walkSpeed() {
    const s = this.sp.stats.speed * this.speedMult * (0.72 + 0.28 * this.growth);
    return s * (this.state === 'return' ? 0.85 : 0.55);
  }
  _runSpeed(sprint = true) {
    const sp = this.sp.stats;
    const base = (sprint && this.stamina > 2 ? sp.sprint : sp.speed) * this.speedMult * (0.72 + 0.28 * this.growth);
    return base;
  }

  _chooseIdleActivity() {
    const diet = this.sp.diet;
    if (diet === 'herbivore' && chance(0.55)) { this.state = 'graze'; this.stateTimer = rand(4, 9); return; }
    if (this._nearWater(9) && chance(0.45)) { this.state = 'drink'; this.stateTimer = rand(3.5, 6.5); return; }
    const t = this._pickWanderTarget();
    if (t) {
      this.wanderTarget = t; this.state = 'wander'; this.stateTimer = rand(9, 20);
    } else { this.state = 'idle'; this.stateTimer = rand(2, 5); }
  }

  _nearWater(r) {
    if (this.caveIndex != null) return false;
    for (let a = 0; a < 8; a++) {
      const ang = a * Math.PI / 4;
      if (rawHeight(this.home.x + Math.cos(ang) * r, this.home.z + Math.sin(ang) * r) < WATER_LEVEL - 0.2) return true;
    }
    return false;
  }

  _isValidPoint(x, z) {
    if (Math.abs(x) > 1440 || Math.abs(z) > 1440) return false;
    if (this.caveIndex != null) return true;
    const raw = rawHeight(x, z);
    const depth = WATER_LEVEL - raw;
    if (this.isAquatic) return depth > 2.6;
    if (this.isFlyer) return true;
    if (this.canSwimSpecies) return depth < 2.6;
    return depth < 1.15;
  }

  _pickWanderTarget() {
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU), r = rand(10, this.isAquatic ? 42 : this.isFlyer ? 36 : 26);
      const x = this.home.x + Math.cos(a) * r, z = this.home.z + Math.sin(a) * r;
      if (this.caveIndex != null) return { x: clamp(x, -24, 24), z: CAVE_Y + clamp(z - CAVE_Y, -18, 22) };
      if (this._isValidPoint(x, z)) return { x, z };
    }
    return null;
  }

  _pickFleeTarget(tx, tz) {
    const dx = this.pos.x - tx, dz = this.pos.z - tz;
    const dl = Math.hypot(dx, dz) || 1;
    const base = Math.atan2(dz, dx);
    let best = null, bestDot = -2;
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.1, -2.1, Math.PI]) {
      const a = base + off;
      const r = 26 + i_safe(this.seed) * 6;
      const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      if (!this._isValidPoint(x, z)) continue;
      const dot = Math.cos(off);
      if (dot > bestDot) { bestDot = dot; best = { x, z }; }
    }
    return best || { x: clamp(this.pos.x + Math.cos(base) * 12, -1450, 1450), z: clamp(this.pos.z + Math.sin(base) * 12, -1450, 1450) };
  }

  _wildPerceive() {
    const game = this.game, player = game.player;
    // Guardian & boss behave differently
    if (this.isBoss) {
      const dp = Math.hypot(player.position.x - this.pos.x, player.position.z - this.pos.z);
      const inRealm = !this.game.inCave;
      if (!player.dead && inRealm && dp < 120) { this.aggro = true; this.target = PLAYER_TARGET; this.state = 'chase'; }
      else {
        this.aggro = false; this.target = null;
        const dh = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z);
        if (dh > 7) { this.state = 'return'; this.stateTimer = 20; this.wanderTarget = null; }
        else { this.state = 'idle'; this.stateTimer = 2; }
      }
      return;
    }
    if (this.isGuardian) {
      if (this.game.inCave && this.caveIndex != null) {
        const d = Math.hypot(player.position.x - this.home.x, player.position.z - this.home.z);
        if (!player.dead && d < 50) { this.aggro = true; this.target = PLAYER_TARGET; this.state = 'chase'; return; }
      }
      this.aggro = false; this.target = null;
      const dh = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z);
      if (dh > 5) { this.state = 'return'; this.stateTimer = 15; this.wanderTarget = null; }
      else { this.state = 'idle'; this.stateTimer = 2; }
      return;
    }
    // Drop target if player died
    if (this.aggro && this.target?.isPlayer && (player.dead || game.inCave)) { this._dropAggro(); return; }
    if (this.aggro && this.target && !this.target.isPlayer && (this.target.dead || this.target.wild || this.target.tamed === false)) { /* keep checking in update */ }

    const dx = player.position.x - this.pos.x, dz = player.position.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const dy = Math.abs((player.position.y + 1) - (this.pos.y + this.model.bodyCenterY * this.growth * 0.5));
    const temp = this.temperament;
    const size = this.sp.size || 1;
    const caveDiff = (this.caveIndex != null) !== !!game.inCave;
    if (caveDiff || player.dead) return;

    // Aquatic creatures only care about players in the water (or on an aquatic mount).
    if (this.isAquatic && !player.inWater && !player.underwater && !player.mount?.isAquatic) {
      if (this.aggro) this._dropAggro();
      return;
    }
    const playerStealth = player.crouching && !player.sprinting ? 0.55 : 1;
    const mounted = player.mount ? 1.15 : 1;
    let detect = temp === 'aggressive' ? 26 + size * 6 : temp === 'territorial' ? 17 + size * 4 : temp === 'defensive' ? 10 + size * 2.2 : temp === 'skittish' ? 11 + size * 2 : 7;
    if (this.sp.activity === 'nocturnal' && game.world.sky.isNight) detect *= 1.15;
    if (this.sp.activity === 'diurnal' && game.world.sky.isNight) detect *= 0.75;
    detect *= playerStealth * mounted;
    if (dy > 16 + size * 10 && !this.isFlyer) return;
    // Tamed companions can provoke aggressive predators
    if (temp === 'aggressive' || temp === 'territorial') {
      if (dist < detect || this.aggro) {
        let target = null;
        const consider = (dist < detect + 10 || this.aggro);
        if (consider) {
          // Prefer the player unless a tamed companion is much closer and the creature is aggressive.
          let bestTamed = null, bd = temp === 'aggressive' ? 15 + size * 3 : 9;
          for (const c of this.manager.list) {
            if (!c.tamed || c.dead || c.knockedOut || c.ridden) continue;
            const dd = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z);
            if (dd < bd && this._isValidEnemy(c)) { bd = dd; bestTamed = c; }
          }
          if (bestTamed) target = bestTamed;
          else if (dist < detect + (this.aggro ? 14 : 0)) { target = PLAYER_TARGET; this.aggro = true; detect = detect; }
        }
        if (target) {
          if (!this.aggro) { this.say(true, 0.9); }
          this.target = target; this.aggro = true; this.state = 'chase'; this.unreachable = 0;
          return;
        }
      }
    } else if (temp === 'defensive') {
      if (dist < detect && !this.aggro) {
        this.target = PLAYER_TARGET; this.aggro = true; this.state = 'chase'; this.unreachable = 0; this.say(true, 0.8);
      }
      return;
    } else if (temp === 'skittish' || temp === 'passive') {
      if (!this.aggro && dist < detect && temp === 'skittish' && !player.crouching) {
        this._startFlee(player.position);
      } else if (!this.aggro && temp === 'passive' && dist < detect * 0.6 && player.sprinting) {
        this._startFlee(player.position);
      }
    }
  }

  _dropAggro() {
    if (this.isBoss || this.isGuardian) {
      this.aggro = false; this.target = null;
      const dh = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z);
      if (dh > 5) { this.state = 'return'; this.stateTimer = 20; this.wanderTarget = null; }
      return;
    }
    this.aggro = false; this.target = null; this.unreachable = 0;
    if (this.state === 'flee') return;
    this.state = 'return'; this.stateTimer = 14; this.wanderTarget = null;
  }

  _startFlee(threatPos) {
    this.aggro = false; this.target = null;
    this.lastThreatPos = { x: threatPos.x, y: threatPos.y, z: threatPos.z };
    this.state = 'flee'; this.stateTimer = rand(4.5, 7.5);
    this.wanderTarget = this._pickFleeTarget(threatPos.x, threatPos.z);
    this.say(true, 0.7);
  }

  alertToThreat(threatPos, attackerIsPlayer = false) {
    if (this.dead || this.knockedOut || !this.wild) return;
    if (this.caveIndex != null && !this.game.inCave) return;
    this.aggro = true;
    const temp = this.temperament;
    if (temp === 'passive' || temp === 'skittish') {
      this._startFlee(threatPos);
    } else {
      this.target = PLAYER_TARGET;
      if (attackerIsPlayer || !attackerIsPlayer) this.aggro = true;
      this.state = 'chase'; this.unreachable = 0;
      this.say(true, 0.9);
    }
  }

  // -------------------------------------------------------------------------
  // Shared steering
  // -------------------------------------------------------------------------
  _steer(tx, tz, speed, dt, desiredY) {
    const pos = this.pos;
    let dx = tx - pos.x, dz = tz - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05 || speed <= 0 || this.rooted > 0 || this.dead) {
      this.velocity.x = damp(this.velocity.x, 0, 8, dt);
      this.velocity.z = damp(this.velocity.z, 0, 8, dt);
      return dist;
    }
    const ux = dx / dist, uz = dz / dist;
    const step = Math.max(0.6, speed * dt * 2.4);
    const nx = pos.x + ux * step, nz = pos.z + uz * step;
    if (this.caveIndex == null) {
      if (this.isAquatic) {
        if (rawHeight(nx, nz) > WATER_LEVEL - 1.6) {
          this.velocity.x = damp(this.velocity.x, 0, 9, dt); this.velocity.z = damp(this.velocity.z, 0, 9, dt);
          return dist + 20; // treats as unreachable
        }
      } else if (!this.isFlyer) {
        const depth = WATER_LEVEL - rawHeight(nx, nz);
        if (depth > 1.35 && !this.canSwimSpecies) {
          this.velocity.x = damp(this.velocity.x, 0, 9, dt); this.velocity.z = damp(this.velocity.z, 0, 9, dt);
          return dist + 20;
        }
      }
    }
    const targetYaw = Math.atan2(-ux, -uz);
    this.yaw += angleDiff(this.yaw, targetYaw) * Math.min(1, dt * 7);
    this.velocity.x = damp(this.velocity.x, ux * speed, 5, dt);
    this.velocity.z = damp(this.velocity.z, uz * speed, 5, dt);
    pos.x += this.velocity.x * dt;
    pos.z += this.velocity.z * dt;
    this._alignY(dt, desiredY);
    return dist;
  }

  _alignY(dt, desiredY) {
    const pos = this.pos;
    if (this.caveIndex != null) { pos.y = CAVE_Y; this.swimming = false; return; }
    const raw = rawHeight(pos.x, pos.z);
    if (this.isAquatic) {
      this.flying = false;
      if (raw > WATER_LEVEL - 1.1) { pos.y = damp(pos.y, raw + 0.35, 8, dt); this.swimming = false; }
      else {
        let ty = desiredY != null ? desiredY : clamp(raw + 1.4, WATER_LEVEL - 5.2, WATER_LEVEL - 0.9);
        ty = clamp(ty, Math.max(raw + 0.9, WATER_LEVEL - 6.0), WATER_LEVEL - 0.85);
        pos.y = damp(pos.y, ty, 2.6, dt);
        this.swimming = true;
      }
      return;
    }
    if (this.isFlyer) {
      if (this.flying) {
        const base = Math.max(raw, WATER_LEVEL);
        let ty = desiredY != null ? desiredY : this._flyHeightAt(pos.x, pos.z);
        ty = Math.max(ty, base + 1.4);
        pos.y = damp(pos.y, ty, 2.8, dt);
        this.swimming = false;
      } else {
        pos.y = damp(pos.y, raw, 10, dt);
        this.swimming = false;
      }
      return;
    }
    const depth = WATER_LEVEL - raw;
    if (depth > 1.05 && this.canSwimSpecies) {
      pos.y = damp(pos.y, WATER_LEVEL - 0.82, 5, dt);
      this.swimming = depth > 1.5;
    } else {
      pos.y = damp(pos.y, raw, 14, dt);
      this.swimming = false;
    }
  }

  // -------------------------------------------------------------------------
  // Combat (shared by wild & tamed)
  // -------------------------------------------------------------------------
  _attackDmg(atk) {
    const lv = this.isBoss ? 1 : this.meleeMult;
    const growthF = 0.62 + 0.38 * this.growth;
    return atk.dmg * lv * growthF;
  }

  _combat(dt, target) {
    const pos = this.pos;
    this.target = target;
    const tp = this._targetPos(_tmp);
    if (!tp) return;
    const dx = tp.x - pos.x, dz = tp.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const targetR = this._targetRadius();
    const ty = this._targetY();
    const isPlayerTarget = !!target.isPlayer;
    const attacks = this.sp.attacks || [];
    // Choose an available attack that can reach.
    let chosen = -1;
    for (let attempt = 0; attempt < attacks.length; attempt++) {
      const idx = (this._atkCycle = ((this._atkCycle ?? -1) + 1) % attacks.length);
      const a = attacks[idx];
      if (this.attackCooldowns[idx] > 0) continue;
      const reach = a.range + targetR + this.radius * 0.6;
      const dy3 = Math.abs((this.isFlyer ? pos.y : ty) - ty);
      const inReach = a.ranged ? (dist <= a.range + targetR && dist > 1.2) : (dist <= reach && (this.isFlyer ? dy3 <= 4.5 + this.sp.size * 2 : true));
      if (inReach) { chosen = idx; break; }
    }
    // Movement
    if (this.rooted <= 0) {
      let desiredY = null;
      let stopDist;
      if (this.isAquatic) {
        desiredY = clamp(ty - 0.35, WATER_LEVEL - 5.6, WATER_LEVEL - 0.85);
        stopDist = Math.max(1.4, (attacks[0]?.range || 2.5) * 0.5) + targetR + this.radius;
      } else if (this.isFlyer && this.flying) {
        desiredY = ty + 1.0 + targetR * 0.9;
        stopDist = 2.0 + this.radius * 0.5 + targetR;
      } else {
        stopDist = Math.max(1.5, (attacks[0]?.range || 2.5) * 0.55) + targetR + this.radius * 0.35;
      }
      if (this.isBoss) stopDist = 4.2 + targetR;
      const wantMove = dist > stopDist && chosen < 0;
      if (wantMove) {
        const canSprint = this.stamina > 3 && dist > stopDist + 5;
        const speed = this._runSpeed(canSprint);
        if (canSprint && !this.isGuardian) this.stamina = Math.max(0, this.stamina - dt * 2.6);
        const res = this._steer(tp.x, tp.z, speed, dt, desiredY);
        // Did steering get blocked by water? Detect via very low actual velocity.
        const actual = Math.hypot(this.velocity.x, this.velocity.z);
        if (res > dist + 10 || actual < 0.15) {
          this.unreachable += dt;
          if (this.unreachable > 3.5 && !this.isBoss && !this.isGuardian) {
            this._dropAggro();
            return;
          }
        } else this.unreachable = 0;
      } else {
        this.velocity.x = damp(this.velocity.x, 0, 8, dt);
        this.velocity.z = damp(this.velocity.z, 0, 8, dt);
        this._alignY(dt, desiredY);
        // Face target
        if (dist > 0.05) this.yaw += angleDiff(this.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 8);
      }
    }
    // Attack
    if (chosen >= 0 && this.attackCd <= 0) {
      const atk = attacks[chosen];
      this._performAttack(chosen, target, atk);
      this.attackCooldowns[chosen] = atk.cooldown;
      this.attackCd = Math.min(0.6, atk.cooldown * 0.55);
      this.attacking = 0.42;
    }
  }

  _performAttack(idx, target, atk) {
    const game = this.game, pos = this.pos;
    const isPlayer = !!target.isPlayer;
    const tp = isPlayer ? _tmp.copy(game.player.position) : _tmp.copy(target.pos);
    const targetY = isPlayer ? tp.y + 1.1 : tp.y + (target.model?.bodyCenterY || 1) * target.growth * 0.6;
    const headY = pos.y + this.model.bodyCenterY * this.growth + 0.3;
    const origin = _tmp2.set(pos.x, headY, pos.z);
    const dmg = this._attackDmg(atk);
    if (atk.ranged) {
      game.effects.tracer(origin, new THREE.Vector3(tp.x, targetY, tp.z), atk.fire ? 0xff8a3d : 0x9fe28c, 0.22);
      if (atk.fire) game.effects.fire(new THREE.Vector3(tp.x, targetY, tp.z), 8, 1.0);
      game.audio.play(atk.fire ? 'fire' : 'bow', { vol: 0.55 });
      if (chance(0.12) && !this.isBoss) return; // occasional miss
    }
    if (atk.aoe) {
      game.effects.ring(new THREE.Vector3(tp.x, tp.y + 0.6, tp.z), atk.fire ? 0xff8a3d : 0xcfc6a8, 0.6, 3.2 + (atk.range || 4) * 0.45, 0.45);
      game.effects.shake(clamp(0.15 + dmg / 220, 0.12, 0.55));
    }
    if (isPlayer) {
      const player = game.player;
      const dist = Math.hypot(player.position.x - pos.x, player.position.z - pos.z);
      const reach = (atk.range || 2.5) + 1.4 + (atk.ranged ? 1.5 : 0);
      if (dist > reach + 1.0) return; // out of range by now
      const src = {
        name: this.displayName, type: atk.fire ? 'fire' : 'physical', effect: atk.effect || (atk.bleed ? 'bleed' : null),
        torpor: atk.torpor || 0, armorPierce: atk.armorPierce, from: this.id,
      };
      const d = player.takeDamage(dmg, src);
      if (atk.fire) game.survival.addEffect('burn', 4);
      if (atk.knockback) {
        const dx = player.position.x - pos.x, dz = player.position.z - pos.z; const dl = Math.hypot(dx, dz) || 1;
        player.velocity.x += (dx / dl) * atk.knockback * 2.0;
        player.velocity.z += (dz / dl) * atk.knockback * 2.0;
        player.velocity.y = Math.max(player.velocity.y, atk.knockback * 0.42);
        player.onGround = false;
      }
      if (this.sp.attacks.length > 1) this.say(true, 0.85);
    } else {
      // Ally (tamed) attacking a wild creature
      const t = target;
      if (t && !t.dead) {
        t.takeDamage(dmg, {
          creditPlayer: true, byAlly: this, type: atk.fire ? 'fire' : 'physical', effect: atk.effect || (atk.bleed ? 'bleed' : null),
          sourceName: this.displayName, attacker: this, armorPierce: atk.armorPierce, aoe: atk.aoe,
        });
      }
    }
    // AoE splash onto nearby tamed companions when a wild creature attacks the player
    if (atk.aoe && isPlayer) {
      for (const c of this.manager.list) {
        if (!c.tamed || c.dead || c === this) continue;
        const dc = Math.hypot(c.pos.x - tp.x, c.pos.z - tp.z);
        if (dc < 6 + (atk.range || 4) * 0.4) {
          c.takeDamage(dmg * 0.55, { byCreature: this, force: true, type: atk.fire ? 'fire' : 'physical', effect: atk.effect, sourceName: this.displayName });
        }
      }
    }
    if (atk.fire) {
      // Leave a brief visual ember burst at the impact
      game.effects.embers(new THREE.Vector3(tp.x, targetY, tp.z), 5);
    }
  }

  // -------------------------------------------------------------------------
  // Damage, knockout, death
  // -------------------------------------------------------------------------
  addTorpor(amount) {
    if (this.dead || this.tamed || this.isBoss || this.isGuardian) return;
    if (this.sp.tame?.method === 'hand') { this.torpor = Math.min(this.maxTorpor * 0.85, this.torpor + amount); return; }
    this.torpor = clamp(this.torpor + amount, 0, this.maxTorpor);
    if (this.torpor >= this.maxTorpor && !this.knockedOut) this._knockOut();
  }

  _knockOut() {
    if (this.knockedOut || this.dead) return;
    this.knockedOut = true; this.aggro = false; this.target = null; this.attackTarget = null;
    this.state = 'unconscious'; this.torpor = this.maxTorpor;
    this.velocity.set(0, 0, 0);
    this.tameProgress = 0; this.effectiveness = 1;
    if (this.isFlyer) {
      this.flying = false;
      const raw = rawHeight(this.pos.x, this.pos.z);
      this.pos.y = Math.max(raw, this.caveIndex != null ? CAVE_Y : raw);
    }
    this.manager.onKnockout(this);
  }

  wakeUp() {
    if (!this.knockedOut) return;
    this.knockedOut = false; this.torpor = 0; this.tameProgress = 0; this.effectiveness = 0;
    this.state = this.temperament === 'passive' || this.temperament === 'skittish' ? 'flee' : 'chase';
    if (this.state === 'flee') { this._startFlee(this.game.player.position); }
    else { this.aggro = true; this.target = PLAYER_TARGET; }
    this.manager.onWake(this);
  }

  takeDamage(amount, opts = {}) {
    if (this.dead) return { damage: 0, killed: false, ignored: true };
    if (this.tamed && opts.byPlayer && !opts.force && !opts.byCreature) {
      return { damage: 0, killed: false, ignored: true, friendly: true };
    }
    let dmg = amount;
    if (opts.headshot) dmg *= this.isBoss ? 1.35 : 1.9;
    if (opts.sneak) dmg *= opts.sneakMult || 1.5;
    if (opts.armorPierce) dmg *= 1.12;
    dmg = Math.max(1, dmg);
    this.hp -= dmg;
    this.model.body.userData.hurt = 1;
    this.attacking = Math.max(this.attacking, 0.22);
    const bodyPos = this.model.body.localToWorld(new THREE.Vector3(0, 0, 0));
    const hitPos = _tmp.set(bodyPos.x, bodyPos.y + rand(-0.2, 0.3), bodyPos.z);
    this.game.effects.blood(hitPos, Math.min(14, 5 + Math.floor(dmg / 12)));
    this.game.effects.damageNumber(_tmp2.set(hitPos.x, hitPos.y + 0.8, hitPos.z), Math.round(dmg), opts.headshot ? 'crit' : 'normal', !!opts.headshot);
    this.game.audio.play('hit', { vol: clamp(0.35 + dmg / 90, 0.4, 1) });
    if (opts.byPlayer || opts.creditPlayer) this._lastPlayerHitAt = this.manager.time;
    if (opts.effect === 'bleed' || opts.bleed) this.bleed = Math.max(this.bleed, 6);
    if (opts.effect === 'burn' || opts.burn || opts.type === 'fire') this.burn = Math.max(this.burn, 5);
    if (opts.effect === 'poison' || opts.type === 'poison') this.poison = Math.max(this.poison, 6);

    // Torpor (only applies to wild, non-boss, non-guardian creatures)
    if (opts.torpor && this.wild) {
      const t = opts.torpor * (opts.headshot ? 1.35 : 1) * (opts.torporMult || 1);
      this.addTorpor(t);
      if (this.knockedOut) {
        this.manager.onHitFeedback?.(this, opts, { killed: false, knockedOut: true });
        return { damage: dmg, killed: false, knockedOut: true };
      }
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.die({ credited: opts.byPlayer || opts.creditPlayer || (this.manager.time - this._lastPlayerHitAt < 30), opts });
      this.manager.onHitFeedback?.(this, opts, { killed: true });
      return { damage: dmg, killed: true, knockedOut: false };
    }
    // Being attacked provokes a response
    if (this.wild && !this.knockedOut) {
      const fromPlayer = opts.creditPlayer || opts.byPlayer;
      if (!this.aggro || this.state === 'flee' || this.state === 'idle' || this.state === 'graze' || this.state === 'drink' || this.state === 'wander') {
        if (opts.byCreature && this._isValidEnemy(opts.byCreature)) {
          this.aggro = true; this.target = opts.byCreature; this.state = 'chase';
        } else {
          this.alertToThreat(this.game.player.position, fromPlayer);
        }
      }
    } else if (this.tamed && opts.byCreature && this._isValidEnemy(opts.byCreature)) {
      this._onAttackedByCreature(opts.byCreature);
    }
    this.manager.onHitFeedback?.(this, opts, { killed: false, knockedOut: false });
    return { damage: dmg, killed: false, knockedOut: false };
  }

  die(opts = {}) {
    if (this.dead) return;
    this.dead = true; this.hp = 0; this.state = 'dead'; this.deadTime = 0;
    this.knockedOut = false; this.aggro = false; this.target = null; this.attackTarget = null;
    this.velocity.set(0, 0, 0);
    if (this.ridden) {
      try { this.game.player.dismount(); } catch (_) { /* ignore */ }
    }
    this.manager.onCreatureDeath(this, opts);
  }

  // -------------------------------------------------------------------------
  // Taming
  // -------------------------------------------------------------------------
  handFeed(itemId) {
    if (!this.canBeTamed || this.sp.tame.method !== 'hand' || this.knockedOut) return { ok: false, msg: 'It cannot be hand-fed right now.' };
    const it = getItem(itemId);
    const foods = this.sp.tame.foods || {};
    let pct = 0;
    if (it && it.handTame && (itemId === this.sp.tame.favorite || foods[itemId])) pct = it.handTame;
    else if (foods[itemId]) pct = foods[itemId] * 0.85;
    if (pct <= 0) return { ok: false, msg: `${this.displayName} does not want ${it ? it.name : 'that'}. Try ${this.favoriteName}.` };
    const gain = pct * (0.9 + 0.1 * this.effectiveness);
    this.tameProgress = Math.min(100, this.tameProgress + gain);
    this.effectiveness = Math.max(0.4, this.effectiveness - 0.015);
    this.game.effects.heal(_tmp.set(this.pos.x, this.pos.y + this.model.bodyCenterY * this.growth, this.pos.z), 6);
    this.game.audio.play('tameFeed', { vol: 0.8 });
    this.say(true, 0.6);
    if (this.tameProgress >= 100) { this._finishTame('hand'); return { ok: true, tamed: true, progress: 100 }; }
    this.state = 'idle'; this.stateTimer = rand(2, 4);
    return { ok: true, tamed: false, progress: this.tameProgress };
  }

  feedKnockout(itemId) {
    if (!this.canBeTamed || !this.knockedOut || this.sp.tame.method !== 'knockout') return { ok: false, msg: 'It is not ready for knockout taming.' };
    const foods = this.sp.tame.foods || {};
    const pct = foods[itemId] || 0;
    const it = getItem(itemId);
    if (pct <= 0) return { ok: false, msg: `${this.displayName} prefers ${this.favoriteName} while unconscious.` };
    this.effectiveness = Math.max(0.15, this.effectiveness - 0.035);
    const gain = pct * this.effectiveness;
    this.tameProgress = Math.min(100, this.tameProgress + gain);
    // Feeding keeps torpor topped up a little.
    this.torpor = Math.min(this.maxTorpor, this.torpor + this.maxTorpor * 0.06);
    this.game.effects.heal(_tmp.set(this.pos.x, this.pos.y + this.model.bodyCenterY * this.growth, this.pos.z), 6);
    this.game.audio.play('tameFeed', { vol: 0.8 });
    if (this.tameProgress >= 100) { this._finishTame('knockout'); return { ok: true, tamed: true, progress: 100 }; }
    return { ok: true, tamed: false, progress: this.tameProgress };
  }

  giveNarco(amount) {
    if (!this.knockedOut || this.dead) return false;
    this.torpor = Math.min(this.maxTorpor, this.torpor + amount);
    this.game.audio.play('eat', { vol: 0.55 });
    this.game.effects.heal(_tmp.set(this.pos.x, this.pos.y + this.model.bodyCenterY * this.growth, this.pos.z), 5);
    return true;
  }

  _finishTame(method) {
    const wasWild = this.wild;
    this.wild = false; this.tamed = true; this.knockedOut = false; this.tameProgress = 100;
    this.effectiveness = 1; this.torpor = 0; this.aggro = false; this.target = null; this.attackTarget = null;
    this.state = 'follow'; this.order = 'follow'; this.tamedAt = Date.now();
    this.care = 100; this.breedCooldown = 0;
    this.recomputeStats(false);
    this.hp = this.maxHp; this.stamina = this.maxStamina;
    this.home.copy(this.pos);
    if (this.isFlyer) { this.flying = false; }
    this.manager.onTame(this, method, wasWild);
  }

  // -------------------------------------------------------------------------
  // Tamed AI & orders
  // -------------------------------------------------------------------------
  _updateTamed(dt) {
    const game = this.game, player = game.player;
    // Active attack target takes precedence
    if (this.attackTarget) {
      const t = this.attackTarget;
      if (!t || t.dead || !t.wild || t.knockedOut || Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) > 48 || this.caveIndex !== t.caveIndex) {
        this.attackTarget = null; this.target = null; this.aggro = false; this.unreachable = 0;
        if (this.order === 'attack') this.order = 'follow';
        if (this.order === 'guard') this.state = 'guard';
        else if (this.order === 'stay') this.state = 'stay';
      } else {
        this.aggro = true; this.state = 'chase';
        this._combat(dt, t);
        return;
      }
    }
    const distPlayer = Math.hypot(player.position.x - this.pos.x, player.position.z - this.pos.z);
    const inCave = player.inCave;
    switch (this.order) {
      case 'passive':
      case 'neutral':
      case 'aggressive': {
        // Aggressive scans for nearby wild threats while following.
        if (this.order === 'aggressive' && !inCave && !player.dead) {
          this.scanTimer -= dt;
          if (this.scanTimer <= 0) {
            this.scanTimer = 0.6;
            const enemy = this._findEnemy(24, player.position, 28);
            if (enemy) { this.attackTarget = enemy; this.aggro = true; this.target = enemy; this.state = 'chase'; return; }
          }
        }
        this._followPlayer(dt, distPlayer);
        return;
      }
      case 'follow':
        this._followPlayer(dt, distPlayer);
        return;
      case 'return': {
        if (!inCave && distPlayer > 70) this._teleportNearPlayer();
        if (inCave) { this.velocity.set(0, 0, 0); this._alignY(dt, null); this.state = 'idle'; return; }
        this.state = 'return';
        if (distPlayer < 5 + this.radius) { this.order = 'follow'; this.state = 'follow'; this.velocity.set(0, 0, 0); return; }
        let desiredY = null;
        if (this.isFlyer) { this.flying = distPlayer > 8; desiredY = this.flying ? player.position.y + 7 + this.radius : null; }
        this._steer(player.position.x, player.position.z, this._runSpeed(true), dt, desiredY);
        return;
      }
      case 'stay': {
        this.velocity.set(0, 0, 0);
        if (this.isFlyer) this.flying = false;
        this._alignY(dt, null);
        this.state = 'stay';
        return;
      }
      case 'guard': {
        this.state = 'guard';
        this.scanTimer -= dt;
        if (this.scanTimer <= 0) {
          this.scanTimer = 0.55;
          const enemy = this._findEnemy(18, this.home, 24);
          if (enemy) { this.attackTarget = enemy; this.aggro = true; this.target = enemy; this.state = 'chase'; return; }
        }
        const dh = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z);
        if (dh > 3 + this.radius * 0.5) {
          let desiredY = null;
          if (this.isFlyer) { this.flying = dh > 9; desiredY = this.flying ? this.home.y + 6 : null; }
          this._steer(this.home.x, this.home.z, this._runSpeed(false), dt, desiredY);
        } else {
          this.velocity.set(0, 0, 0);
          if (this.isFlyer) this.flying = false;
          this._alignY(dt, null);
          this.yaw += Math.sin(this.manager.time * 0.5 + this.seed) * dt * 0.4;
          this.group.rotation.y = this.yaw;
        }
        return;
      }
      case 'move': {
        this.state = 'move';
        if (!this.moveTarget) { this.velocity.set(0, 0, 0); return; }
        const d = Math.hypot(this.moveTarget.x - this.pos.x, this.moveTarget.z - this.pos.z);
        if (d < 2 + this.radius * 0.4) { this.velocity.set(0, 0, 0); this.order = 'stop'; this.state = 'idle'; this.moveTarget = null; return; }
        let desiredY = null;
        if (this.isFlyer) { this.flying = d > 10; desiredY = this.flying ? Math.max(rawHeight(this.moveTarget.x, this.moveTarget.z), WATER_LEVEL) + 7 : null; }
        if (this.caveIndex != null) this.moveTarget.z = CAVE_Y + clamp(this.moveTarget.z - CAVE_Y, -19, 24);
        this._steer(this.moveTarget.x, this.moveTarget.z, this._runSpeed(true) * 0.9, dt, desiredY);
        return;
      }
      case 'stop':
      default: {
        this.velocity.set(0, 0, 0);
        if (this.isFlyer) this.flying = false;
        this._alignY(dt, null);
        this.state = 'idle';
        return;
      }
    }
  }

  _followPlayer(dt, distPlayer) {
    const player = this.game.player;
    this.state = 'follow';
    if (player.inCave) {
      this.velocity.set(0, 0, 0);
      if (this.isFlyer) this.flying = false;
      this._alignY(dt, null);
      return;
    }
    const followDist = 4.2 + this.radius * 1.1;
    const playerMounted = !!player.mount;
    if (distPlayer > 74) { this._teleportNearPlayer(); return; }
    if (distPlayer <= followDist) {
      this.velocity.x = damp(this.velocity.x, 0, 8, dt); this.velocity.z = damp(this.velocity.z, 0, 8, dt);
      if (this.isFlyer) { this.flying = false; }
      this._alignY(dt, null);
      this.yaw += angleDiff(this.yaw, Math.atan2(-(player.position.x - this.pos.x), -(player.position.z - this.pos.z))) * Math.min(1, dt * 3);
      this.group.rotation.y = this.yaw;
      return;
    }
    // Target a spot slightly behind the player to avoid crowding.
    const fx = Math.sin(player.camYaw), fz = Math.cos(player.camYaw);
    const tx = player.position.x + fx * Math.min(followDist * 0.55, 3.2);
    const tz = player.position.z + fz * Math.min(followDist * 0.55, 3.2);
    let speed = this._runSpeed(true);
    if (distPlayer < 12 + followDist) speed = Math.max(this._walkSpeed() * 1.3, speed * 0.55);
    if (player.sprinting) speed = this._runSpeed(true);
    if (this.isFlyer) {
      const wantFly = distPlayer > 14 + this.radius;
      if (wantFly) {
        this.flying = true;
        const desiredY = player.position.y + 6.5 + this.radius * 0.6;
        this._steer(tx, tz, speed, dt, desiredY);
        if (distPlayer < 9) { this.flying = false; }
        return;
      } else this.flying = false;
    }
    const desiredY = (this.isAquatic) ? clamp(player.position.y + 1.0, WATER_LEVEL - 5.5, WATER_LEVEL - 0.85) : null;
    this._steer(tx, tz, speed, dt, desiredY);
  }

  _teleportNearPlayer() {
    const player = this.game.player, pos = this.pos;
    if (player.inCave) return false;
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU), r = 3.2 + this.radius + rand(0, 2.2);
      const x = player.position.x + Math.cos(a) * r, z = player.position.z + Math.sin(a) * r;
      if (Math.abs(x) > 1450 || Math.abs(z) > 1450) continue;
      const raw = rawHeight(x, z);
      if (this.isAquatic) {
        if (raw > WATER_LEVEL - 2.2) continue;
        pos.set(x, clamp(raw + 1.4, WATER_LEVEL - 4.5, WATER_LEVEL - 0.9), z);
      } else if (this.isFlyer) {
        this.flying = false; pos.set(x, raw, z);
      } else {
        if (WATER_LEVEL - raw > 1.25) continue;
        pos.set(x, raw, z);
      }
      this.velocity.set(0, 0, 0); this.home.copy(pos);
      this.manager.effects?.sparkle?.(pos, [0xbfe8f5, 0xffffff]);
      return true;
    }
    return false;
  }

  _findEnemy(radius, aroundPos, maxFromSelf = 30) {
    let best = null, bd = radius;
    for (const c of this.manager.list) {
      if (!c.wild || c.tamed || c.dead || c.knockedOut || c === this || c.speciesId === 'ashcrown') continue;
      if (c.caveIndex !== this.caveIndex) continue;
      const d = Math.hypot(c.pos.x - aroundPos.x, c.pos.z - aroundPos.z);
      // Ignore passive creatures unless very close; skittish/passive are not threats.
      if (c.temperament === 'passive' || c.temperament === 'skittish') continue;
      if (d < bd) {
        const ds = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z);
        if (ds <= maxFromSelf) { best = c; bd = d; }
      }
    }
    return best;
  }

  _onAttackedByCreature(attacker) {
    if (this.order === 'passive' || this.knockedOut || this.dead) return;
    if (!this.attackTarget && this._isValidEnemy(attacker)) {
      this.attackTarget = attacker; this.aggro = true; this.target = attacker; this.state = 'chase';
    }
  }

  applyOrder(order, opts = {}) {
    if (!this.tamed || this.dead) return;
    this.order = order;
    this.attackTarget = null; this.target = null; this.aggro = false; this.unreachable = 0;
    this.moveTarget = null;
    const player = this.game.player;
    if (order === 'follow') { this.state = 'follow'; }
    else if (order === 'stay') { this.state = 'stay'; this.velocity.set(0, 0, 0); if (this.isFlyer) this.flying = false; }
    else if (order === 'move') {
      if (opts.point) {
        this.moveTarget = new THREE.Vector3(opts.point.x, CAVE_Y, opts.point.z || 0);
        if (this.caveIndex != null || player.inCave) this.moveTarget.z = CAVE_Y + clamp((opts.point.z ?? CAVE_Y) - CAVE_Y, -19, 24);
        else this.moveTarget.y = rawHeight(opts.point.x, opts.point.z);
        this.moveTarget.y = this.caveIndex != null ? CAVE_Y : rawHeight(opts.point.x, opts.point.z);
        this.state = 'move';
      } else { this.state = 'idle'; }
    }
    else if (order === 'attack') {
      if (opts.target && !opts.target.dead && opts.target.wild) {
        this.attackTarget = opts.target; this.target = opts.target; this.aggro = true; this.state = 'chase';
      } else { this.order = 'follow'; this.state = 'follow'; }
    }
    else if (order === 'stop') { this.state = 'idle'; this.velocity.set(0, 0, 0); this.home.copy(this.pos); }
    else if (order === 'guard') { this.home.copy(this.pos); this.state = 'guard'; this.velocity.set(0, 0, 0); if (this.isFlyer) this.flying = false; }
    else if (order === 'return') {
      this.state = 'return';
      const dist = Math.hypot(player.position.x - this.pos.x, player.position.z - this.pos.z);
      if (!player.inCave && dist > 70) this._teleportNearPlayer();
      if (!player.inCave && dist <= 70 && this.isFlyer) this.flying = dist > 8;
    }
    else if (order === 'aggressive' || order === 'neutral' || order === 'passive') {
      this.state = 'follow'; this.scanTimer = 0.1;
    }
  }

  heal(amount) {
    if (this.dead) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  serialize() {
    const p = this.pos;
    return {
      id: this.id, speciesId: this.speciesId, level: this.level, name: this.name, customName: this.customName,
      gender: this.gender, growth: Math.round(this.growth * 1000) / 1000, care: Math.round(this.care * 10) / 10,
      generation: this.generation, bonuses: { ...this.bonuses }, mutation: this.mutation, tamedAt: this.tamedAt,
      raisedFromBaby: this.raisedFromBaby, order: this.order, state: this.state,
      x: p.x, y: p.y, z: p.z, home: { x: this.home.x, y: this.home.y, z: this.home.z }, yaw: this.yaw,
      hp: Math.round(this.hp), stamina: Math.round(this.stamina), saddle: this.saddle,
      breedCooldown: Math.round(this.breedCooldown), pregnant: this.pregnant ? { ...this.pregnant } : null,
    };
  }
}

// Tiny helper kept outside the class to avoid shadowing the imported RNG helpers.
function i_safe(seed) { return ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1; }
