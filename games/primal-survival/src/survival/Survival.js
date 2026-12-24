// Player vitals, temperature, status effects, XP/levels, stat points and perks.
import { clamp, lerp, damp } from '../core/Utils.js';
import { ambientTemperature, rawHeight, WATER_LEVEL } from '../world/Terrain.js';

export const PERKS = [
  { id: 'iron_hide', name: 'Iron Hide', cost: 3, icon: '🛡', desc: 'Years of scars have taught your body to turn blows. +25 armour.' },
  { id: 'pack_mule', name: 'Pack Mule', cost: 3, icon: '🎒', desc: 'You know how to balance a load. +40 carry weight.' },
  { id: 'swift_stride', name: 'Swift Stride', cost: 3, icon: '🥾', desc: 'Long-legged loping gait. +8% movement speed.' },
  { id: 'beast_master', name: 'Beast Master', cost: 4, icon: '🐾', desc: 'Wild things read your calm. +15% taming effectiveness.' },
  { id: 'hot_blooded', name: 'Hot-Blooded', cost: 3, icon: '🔥', desc: 'Your metabolism shrugs off weather. Halves temperature extremes.' },
  { id: 'harvester', name: 'Master Harvester', cost: 4, icon: '⛏', desc: 'Nothing goes to waste. +25% resources gathered.' },
];
export const PERK_MAP = Object.fromEntries(PERKS.map((p) => [p.id, p]));
export const STAT_DEFS = [
  { id: 'health', name: 'Vitality', icon: '❤', per: '+12 max health', desc: 'Tougher body, more health.' },
  { id: 'stamina', name: 'Endurance', icon: '⚡', per: '+10 max stamina', desc: 'Sprint, swim and fight longer.' },
  { id: 'melee', name: 'Strength', icon: '⚔', per: '+6% melee damage', desc: 'Hit harder with tools and weapons.' },
  { id: 'weight', name: 'Carrying', icon: '⚖', per: '+18 carry weight', desc: 'Haul more supplies.' },
  { id: 'speed', name: 'Agility', icon: '🏃', per: '+2.5% move speed', desc: 'Move faster on foot.' },
  { id: 'fortitude', name: 'Fortitude', icon: '🌡', per: '+8% elemental resist', desc: 'Resist cold, heat and venom.' },
];
export const MAX_LEVEL = 60;

export function xpToNext(level) { return Math.round(85 + level * 52 + Math.pow(level, 1.55) * 8.5); }

export class Survival {
  constructor(game) {
    this.game = game;
    this.level = 1; this.xp = 0; this.xpTotal = 0;
    this.statPoints = 0; this.insight = 0;
    this.alloc = { health: 0, stamina: 0, melee: 0, weight: 0, speed: 0, fortitude: 0 };
    this.perks = new Set();
    this.health = 100; this.stamina = 100; this.food = 100; this.water = 100; this.oxygen = 100; this.torpor = 0;
    this.temperature = 37; this.envTemp = 24;
    this.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 };
    this.dead = false;
    this._staminaDelay = 0;
    this._torporTimer = 0;
    this._passOut = 0;
    this._dmgTimer = 0;
    this._tempTick = 0;
    this._regenTick = 0;
    this.syncWeight();
    this.refill();
  }

  // --- Derived stats ---
  get maxHealth() { return 100 + this.alloc.health * 12 + (this.perks.has('iron_hide') ? 20 : 0); }
  get maxStamina() { return 100 + this.alloc.stamina * 10; }
  get maxOxygen() { return 100 + (this.alloc.fortitude * 6); }
  get maxTorpor() { return 100; }
  get maxWeight() { return 120 + this.alloc.weight * 18 + (this.perks.has('pack_mule') ? 40 : 0) + (this.level - 1) * 1.2; }
  get meleeMult() { return 1 + this.alloc.melee * 0.06; }
  get speedMult() { return 1 + this.alloc.speed * 0.025 + (this.perks.has('swift_stride') ? 0.08 : 0); }
  get gatherMult() { return this.perks.has('harvester') ? 1.25 : 1; }
  get elementalResist() { return Math.min(0.6, this.alloc.fortitude * 0.03 + (this.perks.has('hot_blooded') ? 0.25 : 0)); }
  get armor() { const eq = this.game.player?.equipment; return (eq ? eq.totalArmor() : 0) + (this.perks.has('iron_hide') ? 25 : 0); }
  get coldResist() { const eq = this.game.player?.equipment; return Math.min(0.65, (eq ? eq.coldResist() : 0) + this.elementalResist * 0.5); }
  get heatResist() { const eq = this.game.player?.equipment; return Math.min(0.65, (eq ? eq.heatResist() : 0) + this.elementalResist * 0.5); }
  get weight() { const inv = this.game.player?.inventory; return inv ? inv.totalWeight() : 0; }
  get overloaded() { return this.weight > this.maxWeight + 0.01; }
  get xpNeeded() { return xpToNext(this.level); }
  get tempState() { return this.temperature < 36.1 ? 'cold' : this.temperature > 38.2 ? 'hot' : 'comfortable'; }
  get comfortLabel() {
    if (this.temperature < 35) return 'Freezing';
    if (this.temperature < 36.2) return 'Chilly';
    if (this.temperature > 39.5) return 'Overheating';
    if (this.temperature > 38.2) return 'Warm';
    return 'Comfortable';
  }

  syncWeight() { const inv = this.game.player?.inventory; if (inv) inv.weightCapacity = this.maxWeight; }
  refill() {
    this.health = this.maxHealth; this.stamina = this.maxStamina; this.food = 100; this.water = 100; this.oxygen = this.maxOxygen; this.torpor = 0; this.temperature = 37;
    this.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 }; this.dead = false; this._passOut = 0;
  }

  addXP(amount) {
    if (amount <= 0) return;
    this.xp += amount; this.xpTotal += amount;
    while (this.level < MAX_LEVEL && this.xp >= xpToNext(this.level)) {
      this.xp -= xpToNext(this.level);
      this.level++;
      this.statPoints += 2;
      this.insight += 1;
      this.health = this.maxHealth; this.stamina = this.maxStamina;
      this.game.onLevelUp(this.level);
    }
    if (this.level >= MAX_LEVEL) this.xp = Math.min(this.xp, xpToNext(MAX_LEVEL));
  }

  spendStat(stat) {
    if (this.statPoints <= 0 || !(stat in this.alloc)) return false;
    const oldMaxH = this.maxHealth, oldMaxS = this.maxStamina;
    this.alloc[stat]++; this.statPoints--;
    if (stat === 'health') this.health += this.maxHealth - oldMaxH;
    if (stat === 'stamina') this.stamina += this.maxStamina - oldMaxS;
    this.syncWeight();
    this.game.audio.play('uiClick');
    return true;
  }

  buyPerk(id) {
    const p = PERK_MAP[id]; if (!p || this.perks.has(id) || this.insight < p.cost) return false;
    this.insight -= p.cost; this.perks.add(id); this.syncWeight();
    this.game.audio.play('levelUp');
    return true;
  }

  useStamina(amount) {
    if (this.stamina < amount) return false;
    this.stamina -= amount; this._staminaDelay = 0.85; return true;
  }

  addTorpor(amount) {
    if (this.dead) return;
    this.torpor = clamp(this.torpor + amount, 0, this.maxTorpor);
    if (this.torpor >= this.maxTorpor && this._passOut <= 0) {
      this._passOut = 8; this.torpor = 60;
      this.game.ui.banner('Overcome by Torpor', 'You black out for a moment...', 'danger');
      this.game.audio.play('death', { vol: 0.4 });
    }
  }
  addEffect(type, dur) { if (type in this.effects) this.effects[type] = Math.max(this.effects[type], dur); }

  applyNutrition(nut) {
    if (!nut) return;
    if (nut.health) this.health = clamp(this.health + nut.health, 0, this.maxHealth);
    if (nut.hunger) this.food = clamp(this.food + nut.hunger, 0, 100);
    if (nut.thirst) this.water = clamp(this.water + nut.thirst, 0, 100);
    if (nut.stamina) this.stamina = clamp(this.stamina + nut.stamina, 0, this.maxStamina);
    if (nut.oxygen) this.oxygen = clamp(this.oxygen + nut.oxygen, 0, this.maxOxygen + nut.oxygen);
    if (nut.torpor) this.addTorpor(nut.torpor);
    if (nut.temp) this.temperature = clamp(this.temperature + nut.temp * 0.06, 33, 43);
    if (nut.cure) for (const c of nut.cure) { if (c in this.effects) this.effects[c] = 0; }
    this.syncWeight();
  }

  heal(amount) { if (!this.dead) this.health = clamp(this.health + amount, 0, this.maxHealth); }

  takeDamage(amount, source = {}) {
    if (this.dead || amount <= 0) return;
    const type = source.type || 'physical';
    let dmg = amount;
    if (!source.bypassArmor && type !== 'true') {
      const armor = this.armor;
      dmg *= 1 - Math.min(0.78, armor / (armor + 130));
    }
    if (type === 'fire') dmg *= 1 - this.heatResist * 0.6;
    if (type === 'cold') dmg *= 1 - this.coldResist * 0.6;
    if (type === 'poison') dmg *= 1 - this.elementalResist * 0.6;
    if (source.effect === 'bleed') this.addEffect('bleed', 6);
    if (source.effect === 'poison' || type === 'poison') this.addEffect('poison', 6);
    if (type === 'fire' || type === 'burn') this.addEffect('burn', 5);
    if (source.effect === 'fear') { this.effects.fear = Math.max(this.effects.fear, 3); this.game.effects.shake(0.4); }
    if (source.torpor) this.addTorpor(source.torpor);
    if (dmg < 0.2) return;
    this.health -= dmg;
    this._dmgTimer = 0.25;
    if (dmg > 2) {
      this.game.audio.play('hurt', { vol: clamp(dmg / 35, 0.3, 1) });
      this.game.ui.damageFlash(clamp(dmg / 40, 0.15, 0.8), type);
      this.game.effects.shake(clamp(dmg / 70, 0.06, 0.55));
    }
    if (this.health <= 0) { this.health = 0; this.die(source); }
  }

  die(source = {}) {
    if (this.dead) return;
    this.dead = true; this.health = 0;
    this.game.onPlayerDeath(source);
  }

  respawn() {
    this.dead = false;
    this.health = Math.round(this.maxHealth * 0.55); this.stamina = Math.round(this.maxStamina * 0.6);
    this.food = Math.max(this.food, 40); this.water = Math.max(this.water, 40); this.oxygen = this.maxOxygen; this.torpor = 0; this.temperature = 37;
    this.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 }; this._passOut = 0;
  }

  update(dt) {
    if (this.dead) return;
    const game = this.game, player = game.player, world = game.world, sky = world.sky;
    this.syncWeight();
    // Pass out timer
    if (this._passOut > 0) { this._passOut -= dt; this.torpor = Math.max(0, this.torpor - dt * 8); }
    // Environmental temperature
    let env;
    if (game.inCave) {
      const theme = game.caves.spec?.id;
      env = theme === 'ember' ? 31 : theme === 'frost' ? -3 : theme === 'verdant' ? 22 : theme === 'tide' ? 16 : 12;
    } else {
      const h = rawHeight(player.position.x, player.position.z);
      env = ambientTemperature(player.position.x, player.position.z, h, world.currentBiome, sky.hour, sky.weather);
      if (sky.weather === 'rain' || sky.weather === 'storm') { if (!player.underwater) env -= 3; }
    }
    // Warmth from fires and beds
    let warmth = 0;
    if (game.structures) {
      for (const st of game.structures) {
        if (st.def?.warmth) {
          const d = Math.hypot(st.x - player.position.x, st.z - player.position.z);
          const r = (st.def.radius || 2) + 3.2;
          if (d < r) warmth = Math.max(warmth, st.def.warmth * (1 - d / r * 0.45));
        }
      }
    }
    this.envTemp = env + warmth;
    let target = 37 + clamp((this.envTemp - 18) * 0.055, -4.6, 5.2);
    // Insulation and perks
    if (target < 37) target = 37 - (37 - target) * (1 - this.coldResist);
    else target = 37 + (target - 37) * (1 - this.heatResist);
    if (player.inWater && !player.inCave) target -= 2.2 * (1 - this.coldResist);
    this.temperature = damp(this.temperature, target, 0.22, dt);

    // Hunger / thirst
    const sprinting = player.sprinting ? 1 : 0;
    const moving = player.moving ? 1 : 0;
    let foodDrain = 0.235 + sprinting * 0.12 + moving * 0.04;
    let waterDrain = 0.31 + sprinting * 0.16 + (this.envTemp > 30 ? 0.15 : 0);
    if (this.effects.burn > 0) waterDrain += 0.25;
    this.food = clamp(this.food - foodDrain * dt, 0, 100);
    this.water = clamp(this.water - waterDrain * dt, 0, 100);

    // Oxygen
    if (player.underwater) {
      this.oxygen = Math.max(0, this.oxygen - dt * 6.5);
      if (this.oxygen <= 0) { this.health -= dt * 7; this._dmgTimer = 0.2; if (this.health <= 0) { this.health = 0; this.die({ name: 'The Deep', type: 'drown' }); return; } }
    } else this.oxygen = clamp(this.oxygen + dt * 22, 0, this.maxOxygen);

    // Stamina regen
    this._staminaDelay -= dt;
    if (this._staminaDelay <= 0) {
      const rate = (this.food > 15 ? 13 : 5) + (player.moving ? 0 : 4);
      this.stamina = clamp(this.stamina + rate * dt, 0, this.maxStamina);
    }
    // Torpor decay
    this.torpor = Math.max(0, this.torpor - dt * (this._passOut > 0 ? 0 : 1.4));
    // Fear just ticks down
    if (this.effects.fear > 0) this.effects.fear = Math.max(0, this.effects.fear - dt);

    // Starvation / dehydration / temperature damage (ticked each 0.5s)
    this._tempTick -= dt;
    if (this._tempTick <= 0) {
      this._tempTick = 0.5;
      let dmg = 0, src = null;
      if (this.food <= 0) { dmg += 1.6; src = { name: 'Starvation', type: 'true' }; }
      if (this.water <= 0) { dmg += 2.2; src = { name: 'Dehydration', type: 'true' }; }
      if (this.temperature < 35) { dmg += 1.4; src = { name: 'Hypothermia', type: 'cold' }; }
      if (this.temperature > 40) { dmg += 1.8; src = { name: 'Heatstroke', type: 'fire' }; }
      // Status effects
      if (this.effects.bleed > 0) { this.effects.bleed -= 0.5; dmg += 1.6; src = src || { name: 'Bleeding', type: 'true' }; }
      if (this.effects.poison > 0) { this.effects.poison -= 0.5; dmg += 1.3; src = src || { name: 'Venom', type: 'poison' }; }
      if (this.effects.burn > 0) { this.effects.burn -= 0.5; dmg += 2.0; src = src || { name: 'Burning', type: 'fire' }; }
      if (dmg > 0) this.takeDamage(dmg, { ...src, bypassArmor: true });
      // slow natural regeneration
      if (this.food > 35 && this.water > 35 && this.health < this.maxHealth && this.health > 0) {
        this.health = clamp(this.health + 1.3, 0, this.maxHealth);
      }
    }
    if (this._dmgTimer > 0) this._dmgTimer -= dt;
  }

  serialize() {
    return {
      level: this.level, xp: this.xp, xpTotal: this.xpTotal, statPoints: this.statPoints, insight: this.insight,
      alloc: { ...this.alloc }, perks: [...this.perks],
      health: this.health, stamina: this.stamina, food: this.food, water: this.water, oxygen: this.oxygen, torpor: this.torpor,
      temperature: this.temperature, effects: { ...this.effects },
    };
  }
  load(d) {
    if (!d) return;
    this.level = d.level || 1; this.xp = d.xp || 0; this.xpTotal = d.xpTotal || 0; this.statPoints = d.statPoints || 0; this.insight = d.insight || 0;
    Object.assign(this.alloc, d.alloc || {});
    this.perks = new Set(d.perks || []);
    this.health = d.health ?? this.maxHealth; this.stamina = d.stamina ?? this.maxStamina; this.food = d.food ?? 100; this.water = d.water ?? 100;
    this.oxygen = d.oxygen ?? this.maxOxygen; this.torpor = d.torpor ?? 0; this.temperature = d.temperature ?? 37;
    Object.assign(this.effects, d.effects || {});
    this.dead = false; this._passOut = 0; this.syncWeight();
  }
}
