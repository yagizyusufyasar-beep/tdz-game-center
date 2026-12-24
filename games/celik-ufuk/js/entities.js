/* ÇELİK UFUK — araçlar, modül hasarı, mermiler ve parçacıklar */
(function () {
  'use strict';

  const MODULE_SPECS = {
    ship: [
      { id: 'engine', name: 'MOTOR', x: -0.36, y: 0, hp: 0.2 },
      { id: 'steering', name: 'DÜMEN', x: -0.44, y: 0, hp: 0.15 },
      { id: 'weapon', name: 'BATARYA', x: 0.22, y: 0, hp: 0.21 },
      { id: 'magazine', name: 'CEPHANE', x: 0.02, y: 0, hp: 0.17 }
    ],
    tank: [
      { id: 'engine', name: 'MOTOR', x: -0.32, y: 0, hp: 0.21 },
      { id: 'steering', name: 'PALET', x: -0.05, y: 0.32, hp: 0.16 },
      { id: 'weapon', name: 'TOP', x: 0.12, y: 0, hp: 0.22 },
      { id: 'magazine', name: 'CEPHANE', x: 0, y: 0, hp: 0.16 }
    ],
    plane: [
      { id: 'engine', name: 'MOTOR', x: -0.2, y: 0, hp: 0.21 },
      { id: 'steering', name: 'KANAT', x: 0.04, y: 0.34, hp: 0.17 },
      { id: 'weapon', name: 'SİLAH', x: 0.27, y: 0, hp: 0.2 },
      { id: 'magazine', name: 'CEPHANE', x: 0, y: 0, hp: 0.15 }
    ],
    heli: [
      { id: 'engine', name: 'MOTOR', x: -0.24, y: 0, hp: 0.21 },
      { id: 'steering', name: 'ROTOR', x: 0, y: 0, hp: 0.16 },
      { id: 'weapon', name: 'TOP', x: 0.18, y: 0, hp: 0.21 },
      { id: 'magazine', name: 'CEPHANE', x: -0.02, y: 0, hp: 0.15 }
    ],
    infantry: [
      { id: 'engine', name: 'BACAKLAR', x: -0.14, y: 0, hp: 0.32 },
      { id: 'weapon', name: 'TÜFEK', x: 0.14, y: 0, hp: 0.3 },
      { id: 'magazine', name: 'CEPHANE', x: 0, y: 0, hp: 0.24 }
    ]
  };

  const TURRET_POSITIONS = {
    1: [0.18],
    2: [0.3, -0.16],
    3: [0.32, 0.04, -0.23],
    4: [0.33, 0.15, -0.08, -0.28]
  };

  class Module {
    constructor(spec, maxHp) {
      this.id = spec.id;
      this.name = spec.name;
      this.maxHp = maxHp;
      this.hp = maxHp;
      this.broken = false;
      this.autoRepair = 0;
      this.flash = 0;
    }
    get ratio() { return this.maxHp > 0 ? U.clamp(this.hp / this.maxHp, 0, 1) : 0; }
  }

  class Vehicle {
    constructor(def, opts) {
      opts = opts || {};
      this.def = def;
      this.category = def.category;
      this.type = def.type;
      this.team = opts.team || 'blue';
      this.isPlayer = !!opts.isPlayer;
      this.isBot = !this.isPlayer;
      this.name = opts.name || 'BOT';
      this.title = opts.title || '';
      this.skinId = opts.skinId || 'std';
      this.skin = GameData.skinFor(def.category, this.skinId);
      this.damageScale = opts.damageScale || 1;
      this.statScale = opts.statScale || 1;
      this.isAlly = this.team === 'blue';

      this.x = opts.x || 0;
      this.y = opts.y || 0;
      this.angle = opts.angle || 0;
      this.spawnX = this.x;
      this.spawnY = this.y;
      this.spawnAngle = this.angle;

      this.maxHp = Math.round(def.hp * this.statScale);
      this.hp = this.maxHp;
      this.alive = true;
      this.speed = 0;
      this.throttle = 0;
      this.rudder = 0;
      this.turretAngle = this.angle;
      this.aimAngle = this.angle;
      this.aimX = this.x + Math.cos(this.angle) * 500;
      this.aimY = this.y + Math.sin(this.angle) * 500;

      this.primaryTimer = 0;
      this.secondaryTimer = 0;
      this.autoTimer = 0;
      this.weaponMode = def.weapons.secondary ? 'heavy' : (def.weapons.auto ? 'light' : 'none');
      this.repairCd = 0;
      this.repairActive = 0;
      this.boostCd = 0;
      this.boostActive = 0;
      this.invuln = 2.0;
      this.respawnTimer = 0;

      this.kills = 0;
      this.deaths = 0;
      this.damageDealt = 0;
      this.score = 0;
      this.captures = 0;
      this.hitFlash = 0;
      this.lastHitAt = -99;
      this.deadAt = 0;
      this.smokeClock = 0;
      this.wakeClock = 0;
      this.sinking = false;

      this.initModules();
      this.ai = {
        think: 0, target: null, mode: 'cap', waypoint: null,
        strafeDir: U.chance(0.5) ? 1 : -1, flankSide: U.chance(0.5) ? 1 : -1,
        zoneOffset: { x: U.rand(-150, 150), y: U.rand(-150, 150) },
        aimError: 0.08, order: null, coverUntil: 0, role: opts.role || null
      };
      this.destroyed = false;

      /* Komutan katmanı, uzaktan oyuncu ve takım kimliği */
      this.remote = !!opts.remote;
      this.commanderOrder = null;
      this.squadId = opts.squadId || null;
      this.squadLeader = opts.squadLeader || null;
      this.squadSlot = opts.squadSlot || 0;
      this.isInfantry = this.type === 'infantry';
      this.netId = opts.netId || null;
      this.radioCd = 0;
      this.spottedUntil = 0;
      this.killStreak = 0;
    }

    initModules() {
      this.modules = {};
      const specs = MODULE_SPECS[this.type] || MODULE_SPECS.ship;
      this.moduleList = [];
      for (const s of specs) {
        const m = new Module(s, Math.max(32, Math.round(this.maxHp * s.hp)));
        this.modules[s.id] = m;
        this.moduleList.push(m);
      }
    }

    /* Karma modda tank ⇄ gemi dönüşümü. Can oranı korunur. */
    morph(def, opts) {
      opts = opts || {};
      const ratio = this.maxHp > 0 ? U.clamp(this.hp / this.maxHp, 0.05, 1) : 1;
      this.def = def;
      this.category = def.category;
      this.type = def.type;
      this.maxHp = Math.max(1, Math.round(def.hp * (opts.statScale || this.statScale || 1)));
      this.hp = opts.keepHealth === false || opts.fullHeal
        ? this.maxHp
        : Math.max(1, Math.round(this.maxHp * ratio));
      this.skinId = opts.skinId || this.skinId || 'std';
      this.skin = GameData.skinFor(def.category, this.skinId);

      this.x = opts.x === undefined ? this.x : opts.x;
      this.y = opts.y === undefined ? this.y : opts.y;
      this.angle = opts.angle === undefined ? this.angle : opts.angle;
      this.spawnX = this.x;
      this.spawnY = this.y;
      this.spawnAngle = this.angle;

      this.speed = 0;
      this.throttle = 0;
      this.rudder = 0;
      this.turretAngle = this.angle;
      this.aimAngle = this.angle;
      this.aimX = this.x + Math.cos(this.angle) * 500;
      this.aimY = this.y + Math.sin(this.angle) * 500;
      this.primaryTimer = 0;
      this.secondaryTimer = 0;
      this.autoTimer = 0;
      this.weaponMode = def.weapons.secondary ? 'heavy' : (def.weapons.auto ? 'light' : 'none');
      this.repairCd = 0;
      this.repairActive = 0;
      this.boostCd = 0;
      this.boostActive = 0;
      this.invuln = 1.4;
      this.respawnTimer = 0;
      this.destroyed = false;
      this.sinking = false;
      this.alive = true;
      this.initModules();
      this.ai.target = null;
      this.ai.mode = 'cap';
      this.ai.think = 0;
      this.ai.waypoint = null;
    }

    get primary() { return this.def.weapons.primary; }
    get secondary() { return this.def.weapons.secondary; }
    get autoWeapon() { return this.def.weapons.auto; }
    get hasHeavy() { return !!this.def.weapons.secondary; }
    get hasLight() { return !!this.def.weapons.auto; }
    get canSwitchWeapon() { return this.hasHeavy && this.hasLight; }
    get activeSecondaryWeapon() {
      if (this.weaponMode === 'light' && this.hasLight) return this.def.weapons.auto;
      return this.hasHeavy ? this.def.weapons.secondary : (this.hasLight ? this.def.weapons.auto : null);
    }
    get hpRatio() { return this.maxHp > 0 ? this.hp / this.maxHp : 0; }

    get speedMultiplier() {
      let m = 1;
      const e = this.modules.engine;
      if (e) {
        if (e.broken) m *= 0.42;
        else if (e.ratio < 0.45) m *= 0.74;
        else if (e.ratio < 0.75) m *= 0.9;
      }
      if (this.boostActive > 0) m *= 1.35;
      return m;
    }

    get turnMultiplier() {
      let m = 1;
      const s = this.modules.steering;
      if (s) {
        if (s.broken) m *= 0.45;
        else if (s.ratio < 0.4) m *= 0.7;
      }
      return m;
    }

    get reloadMultiplier() {
      let m = 1;
      const w = this.modules.weapon;
      const mag = this.modules.magazine;
      if (w && w.broken) m *= 1.35;
      else if (w && w.ratio < 0.35) m *= 1.18;
      if (mag && mag.broken) m *= 1.5;
      else if (mag && mag.ratio < 0.3) m *= 1.2;
      return m;
    }

    canFirePrimary() {
      return !this.modules.weapon.broken;
    }

    resetRespawn(x, y, angle) {
      this.x = x; this.y = y; this.angle = angle; this.spawnX = x; this.spawnY = y; this.spawnAngle = angle;
      this.hp = this.maxHp;
      this.alive = true;
      this.speed = 0;
      this.throttle = 0;
      this.rudder = 0;
      this.turretAngle = angle;
      this.aimAngle = angle;
      this.primaryTimer = 0;
      this.secondaryTimer = 0;
      this.autoTimer = 0;
      this.repairCd = 0;
      this.repairActive = 0;
      this.boostCd = 0;
      this.boostActive = 0;
      this.invuln = 2.5;
      this.respawnTimer = 0;
      this.hitFlash = 0;
      this.lastHitAt = -99;
      this.destroyed = false;
      this.smokeClock = 0;
      this.wakeClock = 0;
      this.ai.target = null;
      this.ai.mode = 'cap';
      this.ai.think = 0;
      for (const m of this.moduleList) {
        m.hp = m.maxHp;
        m.broken = false;
        m.autoRepair = 0;
        m.flash = 0;
      }
    }

    updateTimers(dt) {
      this.primaryTimer = Math.max(0, this.primaryTimer - dt);
      this.secondaryTimer = Math.max(0, this.secondaryTimer - dt);
      this.autoTimer = Math.max(0, this.autoTimer - dt);
      this.repairCd = Math.max(0, this.repairCd - dt);
      this.boostCd = Math.max(0, this.boostCd - dt);
      this.repairActive = Math.max(0, this.repairActive - dt);
      this.boostActive = Math.max(0, this.boostActive - dt);
      this.invuln = Math.max(0, this.invuln - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt * 2.4);
      for (const m of this.moduleList) {
        m.flash = Math.max(0, m.flash - dt * 2);
        if (m.broken) {
          m.autoRepair += dt;
          if (m.autoRepair > 26) {
            m.broken = false;
            m.hp = m.maxHp * 0.32;
            m.autoRepair = 0;
          }
        }
      }
      if (this.repairActive > 0 && this.alive) {
        this.hp = Math.min(this.maxHp, this.hp + (this.maxHp * 0.065) * dt);
      }
    }

    useRepair() {
      if (!this.alive || this.repairCd > 0) return false;
      if (this.hp >= this.maxHp && !this.moduleList.some(m => m.broken)) return false;
      this.repairCd = 52;
      this.repairActive = 4.2;
      for (const m of this.moduleList) {
        if (m.broken) {
          m.broken = false;
          m.autoRepair = 0;
        }
        m.hp = Math.max(m.hp, m.maxHp * 0.65);
      }
      return true;
    }

    useBoost() {
      if (!this.alive || this.boostCd > 0) return false;
      this.boostCd = 26;
      this.boostActive = 4.0;
      return true;
    }

    damageModule(id, amount, battle, px, py, sourceKind) {
      const m = this.modules[id];
      if (!m) return;
      m.flash = 1;
      m.hp = Math.max(0, m.hp - amount);
      if (m.hp <= 0 && !m.broken) {
        m.broken = true;
        m.autoRepair = 0;
        battle.onModuleBroken(this, m, px, py, sourceKind);
      }
    }

    pickModule(px, py) {
      const dx = px - this.x;
      const dy = py - this.y;
      const c = Math.cos(-this.angle), s = Math.sin(-this.angle);
      const lx = dx * c - dy * s;
      const l = this.def.length;
      const weights = { engine: 1, steering: 0.7, weapon: 1.1, magazine: 0.8 };
      if (this.type === 'ship' || this.type === 'tank') {
        if (lx < -l * 0.12) { weights.engine *= 2.1; weights.steering *= 1.7; weights.weapon *= 0.25; }
        else if (lx > l * 0.13) { weights.weapon *= 2.4; weights.magazine *= 1.4; weights.engine *= 0.35; }
        else { weights.magazine *= 1.7; weights.steering *= 1.2; }
      } else {
        weights.engine *= 1.6;
        weights.steering *= 1.3;
      }
      let total = 0;
      for (const k in weights) total += weights[k];
      let r = Math.random() * total;
      for (const k in weights) {
        r -= weights[k];
        if (r <= 0) return this.modules[k] || this.moduleList[0];
      }
      return this.moduleList[0];
    }

    takeDamage(amount, attacker, battle, opts) {
      if (!this.alive || this.invuln > 0) return 0;
      opts = opts || {};
      const armor = this.def.armor;
      let dmg = amount * (1 - armor) * U.rand(0.9, 1.1);
      if (opts.crit) dmg *= 1.5;
      const dealt = Math.max(1, Math.round(dmg));
      this.hp -= dealt;
      this.hitFlash = 1;
      this.lastHitAt = battle.time;
      this.lastAttacker = attacker;
      if (attacker) {
        attacker.damageDealt += dealt;
        if (attacker.isPlayer && battle.stats) battle.stats.damage += dealt;
      }

      const px = opts.px === undefined ? this.x : opts.px;
      const py = opts.py === undefined ? this.y : opts.py;
      battle.addDamageText(px, py, '-' + dealt, opts.crit ? '#ffd166' : '#ff8d7a', opts.crit ? 25 : 18);

      /* Modül vurulma şansı */
      const moduleChance = opts.moduleChance === undefined ? (opts.crit ? 0.5 : 0.26) : opts.moduleChance;
      if (Math.random() < moduleChance) {
        const m = this.pickModule(px, py);
        const mDmg = amount * (opts.crit ? 0.9 : 0.62);
        this.damageModule(m.id, mDmg, battle, px, py, opts.kind);
      }

      if (opts.kind === 'torpedo') {
        battle.addDamageText(px, py - 16, 'TORPİDO!', '#8fe7ff', 16);
      } else if (opts.crit) {
        battle.addDamageText(px, py - 18, 'KRİTİK!', '#ffe08a', 17);
      }

      if (this.hp <= 0) {
        this.hp = 0;
        battle.killVehicle(this, attacker, opts);
      }
      return dealt;
    }

    update(dt, battle) {
      if (!this.alive) return;
      if (this.isPlayer || this.remote) this.playerControl(battle, dt);
      else this.aiControl(battle, dt);

      this.move(dt, battle);
      this.updateWeapons(dt, battle);
      this.updateEffects(dt, battle);
    }

    playerControl(battle, dt) {
      const inp = this.remote
        ? ((battle.remoteInputs && battle.remoteInputs[this.netId]) || {})
        : battle.input;
      this.throttle = 0;
      this.rudder = 0;
      if (this.type === 'plane') {
        this.throttle = 0.84 + (inp.up ? 0.22 : 0) - (inp.down ? 0.25 : 0);
        if (inp.left) this.rudder = -1;
        if (inp.right) this.rudder = 1;
      } else if (this.type === 'ship') {
        if (inp.up) this.throttle = 1;
        else if (inp.down) this.throttle = -0.42;
        if (inp.left) this.rudder = -1;
        if (inp.right) this.rudder = 1;
      } else if (this.type === 'heli') {
        if (inp.up) this.throttle = 1;
        else if (inp.down) this.throttle = -0.35;
        if (inp.left) this.rudder = -1;
        if (inp.right) this.rudder = 1;
      } else {
        if (inp.up) this.throttle = 1;
        else if (inp.down) this.throttle = -0.55;
        if (inp.left) this.rudder = -1;
        if (inp.right) this.rudder = 1;
      }

      const wx = this.remote && isFinite(inp.aimX) ? inp.aimX : battle.mouseWorld.x;
      const wy = this.remote && isFinite(inp.aimY) ? inp.aimY : battle.mouseWorld.y;
      this.aimX = wx;
      this.aimY = wy;
      this.aimAngle = Math.atan2(wy - this.y, wx - this.x);
      const turretSpeed = this.def.turretSpeed * (this.modules.weapon.broken ? 0.45 : 1);
      this.turretAngle = U.angApproach(this.turretAngle, this.aimAngle, turretSpeed * dt);

      // Ensure target is set
      if (!this.ai.target && this.alive) {
        const enemies = battle.vehicles.filter(v => v.alive && v.team !== this.team);
        let best = null;
        let bestD = Infinity;
        for (const e of enemies) {
          const d = U.dist(this.x, this.y, e.x, e.y);
          if (d < bestD) { best = e; bestD = d; }
        }
        this.ai.target = best;
        this.ai.mode = best ? 'fight' : 'cap';
      }
      
      if (inp.firePrimary) this.fire('primary', battle, this.aimAngle);
      if (inp.fireSecondary) this.fireActiveSecondary(battle, this.aimAngle);
    }

    aiControl(battle, dt) {
      const ai = this.ai;
      ai.think -= dt;
      if (ai.think <= 0) {
        ai.think = 0.38 + Math.random() * 0.32 + battle.diff.reaction * 0.2;
        ai.aimOffset = U.rand(-1, 1);
        this.planAI(battle);
      }
      // Fallback: ensure target is always set
      if (!this.ai.target && this.alive) {
        const enemies = battle.vehicles.filter(v => v.alive && v.team !== this.team);
        let best = null;
        let bestD = Infinity;
        for (const e of enemies) {
          const d = U.dist(this.x, this.y, e.x, e.y);
          if (d < bestD) { best = e; bestD = d; }
        }
        this.ai.target = best;
        this.ai.mode = best ? 'fight' : 'cap';
      }

      const wp = ai.waypoint || { x: this.x, y: this.y };
      let desired = Math.atan2(wp.y - this.y, wp.x - this.x);
      const distWP = U.dist(this.x, this.y, wp.x, wp.y);
      const look = this.type === 'ship' ? 250 : this.type === 'tank' ? 110 : this.type === 'infantry' ? 70 : 0;
      if (look > 0) desired = this.avoidSteer(battle, desired, look);

      const diff = U.angDiff(this.angle, desired);
      this.rudder = U.clamp(diff * 2.2, -1, 1);
      let throttle = 1;
      if (this.type === 'ship') {
        throttle = Math.abs(diff) > 1.25 ? 0.55 : (distWP < 180 ? 0.35 : 1);
      } else if (this.type === 'tank' || this.type === 'infantry') {
        throttle = Math.abs(diff) > 1.35 ? 0.28 : (distWP < 140 ? 0.3 : 1);
      } else if (this.type === 'heli') {
        throttle = Math.abs(diff) > 1.4 ? 0.35 : (distWP < 160 ? 0.2 : 0.85);
      } else {
        throttle = 0.88;
      }
      if (ai.mode === 'retreat') throttle = Math.max(throttle, 0.8);
      this.throttle = throttle;

      /* Sıkışma kurtarma: takılı kalan tank/gemi geri dönüp yön değiştirir */
      if (this.type === 'tank' || this.type === 'ship' || this.type === 'infantry') {
        if (this.unstickT === undefined) { this.unstickT = 0; this.stuckT = 0; this.unstickDir = 1; }
        if (this.unstickT > 0) {
          this.unstickT -= dt;
          this.throttle = -0.5;
          this.rudder = this.unstickDir;
        } else if (Math.abs(this.speed) < 8 && throttle > 0.4) {
          this.stuckT += dt;
          if (this.stuckT > 1.0) {
            this.stuckT = 0;
            this.unstickT = 0.7;
            this.unstickDir = Math.random() < 0.5 ? -1 : 1;
            const esc = this.angle + this.unstickDir * 1.7;
            ai.waypoint = { x: this.x + Math.cos(esc) * 320, y: this.y + Math.sin(esc) * 320 };
            if (battle.mixed && (this.type === 'tank' || this.type === 'infantry')) {
              ai.waypoint = battle.groundRoute(this, ai.waypoint.x, ai.waypoint.y);
            }
          }
        } else {
          this.stuckT = 0;
        }
      }

      /* Aim */
      let aimAngle = this.angle;
      const target = ai.target;
      if (target && target.alive) {
        const w = this.primary;
        const dist = U.dist(this.x, this.y, target.x, target.y);
        const flight = dist / (w ? w.speed : 900);
        const lead = battle.diff.lead;
        const dx = target.x + Math.cos(target.angle) * target.speed * flight * lead - this.x;
        const dy = target.y + Math.sin(target.angle) * target.speed * flight * lead - this.y;
        aimAngle = Math.atan2(dy, dx);
        let err = battle.diff.aimError * (0.55 + Math.min(1.7, dist / 1300)) * (1 + (1 - this.hpRatio) * 0.35);
        if (battle.env) err *= battle.env.aimErrorMul || 1;
        if (battle.inSmoke && battle.inSmoke(this.x, this.y)) err *= 1.85;
        if (this.team === 'blue' && battle.droneTime > 0) err *= 0.62;
        aimAngle += err * (ai.aimOffset === undefined ? 0 : ai.aimOffset);
      }
      this.aimX = this.x + Math.cos(aimAngle) * 500;
      this.aimY = this.y + Math.sin(aimAngle) * 500;
      this.aimAngle = aimAngle;
      this.turretAngle = U.angApproach(this.turretAngle, aimAngle, this.def.turretSpeed * (this.modules.weapon.broken ? 0.4 : 1) * dt);

      if (target && target.alive) {
        const w = this.primary;
        const dist = U.dist(this.x, this.y, target.x, target.y);
        const aligned = Math.abs(U.angDiff(this.turretAngle, aimAngle)) < 0.09;
        if (w && aligned && dist < w.range * 1.02 && this.primaryTimer <= 0 && this.canFirePrimary()) {
          this.fire('primary', battle, this.turretAngle);
        }
        const sec = this.secondary;
        if (sec && this.secondaryTimer <= 0) {
          const behind = U.angDiff(this.angle, aimAngle);
          if (dist < sec.range * 0.92 && Math.abs(behind) < 1.1) {
            this.fire('secondary', battle, aimAngle);
          }
        }
        if (this.autoWeapon && dist < this.autoWeapon.range && this.autoTimer <= 0) {
          this.fireAuto(battle, target);
        }
      }

      /* Onarım */
      if ((this.hpRatio < 0.45 || this.moduleList.some(m => m.broken)) && this.repairCd <= 0) {
        const nearEnemy = target && target.alive && U.dist(this.x, this.y, target.x, target.y) < 900;
        if (!nearEnemy || this.hpRatio < 0.25) this.useRepair();
      }
    }

    planAI(battle) {
      const ai = this.ai;
      const enemies = battle.vehicles.filter(v => v.alive && v.team !== this.team);
      const weaponRange = this.primary ? this.primary.range : 700;
      const detectMul = battle.env ? battle.env.detectMul : 1;
      const detect = this.def.detect * detectMul * (this.team === 'blue' && battle.droneTime > 0 ? 1.25 : 1);
      const focus = battle.focusTargets ? battle.focusTargets[this.team] : null;
      let best = null;
      let bestD = Infinity;
      let bestScore = Infinity;
      for (const e of enemies) {
        const d = U.dist(this.x, this.y, e.x, e.y);
        let score = d;
        if (d > weaponRange * 1.35) score += 700;      // menzil dışı hedef daha az tercih edilir
        score += e.hpRatio * 320;                       // yaralı düşmanı bitir
        if (e.type === 'ship' || e.type === 'tank' || e.type === 'plane') score -= 60; // tehdit önceliği
        if (e.isPlayer) score -= 90;                    // oyuncuya baskı
        if (e === focus) score -= 230;                  // odaklanmış ateş: takım hedefi
        if (battle.inSmoke && battle.inSmoke(e.x, e.y)) score += 480; // duman içindeki hedef zor görünür
        if (e.isInfantry) score += 40;
        if (score < bestScore) { bestScore = score; best = e; bestD = d; }
      }
      ai.target = best;

      /* Komutan emirleri (RTS-lite): taarruz / ilerle / tut / geri çekil */
      const ord = (ai.order && battle.time < ai.order.until) ? ai.order : null;
      const routeMixed = (wp) => {
        if (!battle.mixed) return wp;
        if (this.type === 'ship') return battle.mixedShipWaypoint(this, wp);
        if (this.type === 'tank' || this.type === 'infantry') return battle.groundRoute(this, wp.x, wp.y);
        return wp;
      };
      if (ord && ord.type === 'move') {
        ai.mode = 'move';
        ai.waypoint = routeMixed({ x: ord.x, y: ord.y });
        return;
      }
      if (ord && ord.type === 'retreat') {
        ai.mode = 'retreat';
        const rb = battle.mixed && this.type === 'ship'
          ? (this.team === 'blue' ? battle.map.spawns.blueShip : battle.map.spawns.redShip)
          : battle.map.spawns[this.team];
        ai.waypoint = routeMixed({ x: rb.x, y: rb.y });
        return;
      }
      if (ord && ord.type === 'hold') {
        const dOrd = U.dist(this.x, this.y, ord.x, ord.y);
        if (dOrd > 130) {
          ai.mode = 'hold';
          ai.waypoint = routeMixed({ x: ord.x, y: ord.y });
          return;
        }
        if (!best || bestD > detect * 1.05) {
          ai.mode = 'hold';
          const pa = battle.time * 0.45 + this.squadSlot * 1.3;
          ai.waypoint = routeMixed({ x: ord.x + Math.cos(pa) * 75, y: ord.y + Math.sin(pa) * 75 });
          return;
        }
      }
      if (ord && ord.type === 'attack') {
        const dOrd = U.dist(this.x, this.y, ord.x, ord.y);
        if (dOrd > 170) {
          ai.mode = 'fight';
          ai.waypoint = routeMixed({ x: ord.x, y: ord.y });
          return;
        }
      }

      if (best && this.hpRatio < 0.28 && bestD < 950) {
        ai.mode = 'retreat';
        const base = battle.mixed && this.type === 'ship'
          ? (this.team === 'blue' ? battle.map.spawns.blueShip : battle.map.spawns.redShip)
          : battle.map.spawns[this.team];
        ai.waypoint = { x: base.x + U.rand(-220, 220), y: base.y + U.rand(-160, 160) };
        if (battle.mixed && this.type === 'ship') {
          ai.waypoint = battle.mixedShipWaypoint(this, ai.waypoint);
        } else if (battle.mixed && (this.type === 'tank' || this.type === 'infantry')) {
          ai.waypoint = battle.groundRoute(this, ai.waypoint.x, ai.waypoint.y);
        }
        return;
      }

      if (best && bestD < detect * 1.15) {
        ai.mode = 'fight';
        const dist = bestD;
        const range = this.primary ? this.primary.range : 700;
        const a = Math.atan2(best.y - this.y, best.x - this.x);
        const strafe = ai.strafeDir;
        const flank = ai.flankSide;
        /* Siper kullanımı: yaralı tank/piyade yakındaki binanın arkasına mevzilenir */
        if ((this.type === 'tank' || this.type === 'infantry') && this.hpRatio < 0.45 && bestD < range * 0.95 &&
            ai.coverUntil < battle.time && battle.nearestCover) {
          const cv = battle.nearestCover(this.x, this.y, best.x, best.y, 560);
          if (cv) {
            ai.coverUntil = battle.time + 5.5;
            ai.mode = 'cover';
            ai.waypoint = battle.mixed ? battle.groundRoute(this, cv.x, cv.y) : cv;
            return;
          }
        }
        if (this.type === 'ship') {
          if (dist > range * 0.82) {
            /* Kanat açma: doğrudan değil, hedefin yanına yaklaş */
            const off = 260 * flank;
            ai.waypoint = { x: best.x + Math.cos(a + Math.PI / 2 * flank) * off - Math.cos(a) * 120, y: best.y + Math.sin(a + Math.PI / 2 * flank) * off - Math.sin(a) * 120 };
          } else if (dist < range * 0.34) {
            ai.waypoint = { x: this.x - Math.cos(a) * 500, y: this.y - Math.sin(a) * 500 };
          } else {
            ai.waypoint = {
              x: best.x + Math.cos(a + Math.PI / 2 * flank) * 420,
              y: best.y + Math.sin(a + Math.PI / 2 * flank) * 420
            };
          }
        } else if (this.type === 'tank' || this.type === 'infantry') {
          if (dist > range * 0.8) {
            const off = this.type === 'tank' ? 250 : 130;
            ai.waypoint = {
              x: best.x + Math.cos(a + Math.PI / 2 * flank) * off,
              y: best.y + Math.sin(a + Math.PI / 2 * flank) * off
            };
          } else if (dist < range * 0.3) {
            ai.waypoint = { x: this.x - Math.cos(a) * 260, y: this.y - Math.sin(a) * 260 };
          } else if (Math.random() < 0.35) ai.waypoint = {
            x: this.x + Math.cos(a + Math.PI / 2 * strafe) * 180,
            y: this.y + Math.sin(a + Math.PI / 2 * strafe) * 180
          };
        } else if (this.type === 'plane' || this.type === 'heli') {
          if (this.type === 'plane') {
            const off = ai.strafeDir * 380;
            ai.waypoint = dist > 460
              ? { x: best.x + Math.cos(a + Math.PI) * 180, y: best.y + Math.sin(a + Math.PI) * 180 }
              : { x: best.x + Math.cos(a + Math.PI / 2 * strafe) * off, y: best.y + Math.sin(a + Math.PI / 2 * strafe) * off };
          } else {
            if (dist > range * 0.75) ai.waypoint = { x: best.x, y: best.y };
            else ai.waypoint = {
              x: best.x + Math.cos(a + Math.PI / 2 * strafe) * 260,
              y: best.y + Math.sin(a + Math.PI / 2 * strafe) * 260
            };
          }
        }
        if (battle.mixed && ai.waypoint) {
          if (this.type === 'ship' && best.type !== 'ship') {
            ai.waypoint = battle.mixedShipWaypoint(this, best);
          } else if (this.type === 'tank' || this.type === 'infantry') {
            ai.waypoint = battle.groundRoute(this, ai.waypoint.x, ai.waypoint.y);
          }
        }
        return;
      }

      /* Tim düzeni: liderden kopan piyade liderin çevresine döner */
      if (!ord && ai.squadLeader && ai.squadLeader.alive && ai.squadLeader !== this) {
        const ld = U.dist(this.x, this.y, ai.squadLeader.x, ai.squadLeader.y);
        if (ld > 360) {
          const ang = this.squadSlot * 1.7 + battle.time * 0.15;
          const la = ai.squadLeader.angle;
          const wp = {
            x: ai.squadLeader.x - Math.cos(la) * 110 + Math.cos(ang) * 60,
            y: ai.squadLeader.y - Math.sin(la) * 110 + Math.sin(ang) * 60
          };
          ai.waypoint = battle.mixed ? battle.groundRoute(this, wp.x, wp.y) : wp;
          return;
        }
      }

      /* Bölge seç */
      ai.mode = 'cap';
      let zone = null;
      let zd = Infinity;
      for (const z of battle.zones) {
        if (z.owner === this.team) continue;
        const d = U.dist(this.x, this.y, z.x, z.y);
        if (d < zd) { zd = d; zone = z; }
      }
      if (!zone) {
        for (const z of battle.zones) {
          const d = U.dist(this.x, this.y, z.x, z.y);
          if (d < zd) { zd = d; zone = z; }
        }
      }
      if (zone) {
        const a = Math.atan2(zone.y - this.y, zone.x - this.x);
        ai.waypoint = {
          x: zone.x + Math.cos(a) * Math.min(zd * 0.5, 120) + ai.zoneOffset.x,
          y: zone.y + Math.sin(a) * Math.min(zd * 0.5, 120) + ai.zoneOffset.y
        };
        if (U.dist(this.x, this.y, ai.waypoint.x, ai.waypoint.y) < 120) {
          const pa = battle.time * 0.4 + this.x * 0.001;
          const orbit = 150;
          ai.waypoint = { x: zone.x + Math.cos(pa) * orbit, y: zone.y + Math.sin(pa) * orbit };
        }
        if (battle.mixed) {
          if (this.type === 'ship') ai.waypoint = battle.mixedShipWaypoint(this, zone);
          else if (this.type === 'tank' || this.type === 'infantry') ai.waypoint = battle.groundRoute(this, ai.waypoint.x, ai.waypoint.y);
        }
      } else {
        const base = battle.mixed && this.type === 'ship'
          ? (this.team === 'blue' ? battle.map.spawns.blueShip : battle.map.spawns.redShip)
          : battle.map.spawns[this.team];
        ai.waypoint = { x: base.x, y: base.y };
      }
    }

    avoidSteer(battle, desired, look) {
      const offsets = [0, 0.28, -0.28, 0.58, -0.58, 0.92, -0.92, 1.28, -1.28, 1.7, -1.7, 2.3, -2.3];
      for (const off of offsets) {
        const a = desired + off;
        let clear = true;
        for (let s = 0.5; s <= 1.5; s += 0.5) {
          const x = this.x + Math.cos(a) * look * s;
          const y = this.y + Math.sin(a) * look * s;
          if (!battle.canOccupy(this, x, y, 0.5)) { clear = false; break; }
        }
        if (clear) return a;
      }
      return desired + Math.PI;
    }

    move(dt, battle) {
      const maxSpeed = this.def.speed * this.speedMultiplier;
      let target;
      if (this.type === 'plane') {
        target = maxSpeed * U.clamp(this.throttle, 0.5, 1.3);
      } else {
        target = maxSpeed * this.throttle;
      }
      let accel;
      if (this.type === 'ship') accel = 38;
      else if (this.type === 'tank') accel = 78;
      else if (this.type === 'infantry') accel = 120;
      else if (this.type === 'heli') accel = 95;
      else accel = 150;
      this.speed = U.approach(this.speed, target, accel * dt);
      if (Math.abs(this.speed) < 1.2 && Math.abs(target) < 1.2) this.speed = 0;

      const absRatio = U.clamp(Math.abs(this.speed) / Math.max(1, this.def.speed), 0, 1.4);
      let turnFactor;
      if (this.type === 'ship') turnFactor = U.clamp(0.18 + absRatio * 1.35, 0.18, 1);
      else if (this.type === 'plane') turnFactor = U.clamp(0.6 + absRatio * 0.65, 0.55, 1.25);
      else if (this.type === 'heli') turnFactor = 1;
      else turnFactor = absRatio < 0.15 ? 0.55 : 1;

      this.angle += this.rudder * this.def.turn * this.turnMultiplier * turnFactor * dt;
      this.angle = (this.angle + U.TAU) % U.TAU;

      const dx = Math.cos(this.angle) * this.speed * dt;
      const dy = Math.sin(this.angle) * this.speed * dt;
      if (this.type === 'plane') {
        this.x += dx;
        this.y += dy;
        this.x = U.clamp(this.x, 90, battle.map.width - 90);
        this.y = U.clamp(this.y, 90, battle.map.height - 90);
      } else {
        battle.moveEntity(this, dx, dy);
      }

      /* İz / bulut */
      if (this.type === 'ship' && Math.abs(this.speed) > 25) {
        this.wakeClock -= dt;
        if (this.wakeClock <= 0) {
          this.wakeClock = 0.055;
          if (battle.inView(this.x, this.y, 200)) {
            const bx = this.x - Math.cos(this.angle) * this.def.length * 0.46;
            const by = this.y - Math.sin(this.angle) * this.def.length * 0.46;
            battle.particles.push(new Particle({
              kind: 'wake', x: bx + U.rand(-8, 8), y: by + U.rand(-8, 8),
              vx: -Math.cos(this.angle) * 10, vy: -Math.sin(this.angle) * 10,
              life: 1.6, size: 12, grow: 22, color: '#bfe8f2', alpha: 0.2
            }));
          }
        }
      }
    }

    updateWeapons(dt, battle) {
      /* Otomatik ikincil silah — botlar her zaman; oyuncu yalnızca tek silahı varsa.
         Hem füze hem makineli olan oyuncu X ile seçer (manuel). */
      const auto = this.autoWeapon;
      if (auto && this.autoTimer <= 0 && this.alive && (!this.isPlayer || !this.canSwitchWeapon)) {
        let best = null, bd = auto.range;
        for (const v of battle.vehicles) {
          if (!v.alive || v.team === this.team) continue;
          const d = U.dist(this.x, this.y, v.x, v.y);
          if (d < bd) { bd = d; best = v; }
        }
        if (best) {
          this.autoTimer = auto.reload * this.reloadMultiplier;
          this.fireAuto(battle, best);
        }
      }
    }

    fireAuto(battle, target) {
      const w = this.autoWeapon;
      if (!w || this.modules.weapon.broken) return;
      const a = Math.atan2(target.y - this.y, target.x - this.x) + U.rand(-w.spread, w.spread);
      const px = this.x + Math.cos(a) * this.def.length * 0.2;
      const py = this.y + Math.sin(a) * this.def.length * 0.2;
      battle.projectiles.push(new Projectile({
        kind: 'auto', x: px, y: py, angle: a,
        speed: w.speed, damage: w.damage * this.damageScale,
        range: w.range, radius: w.radius || 2.5,
        team: this.team, owner: this, color: w.color, spread: w.spread
      }));
      battle.spawnMuzzle(px, py, a, w.color, 0.45);
      battle.playShot('auto', this);
    }

    /* İkincil silah modu: ağır (füze/torpido/roket) ↔ hafif (makineli) */
    toggleWeaponMode() {
      if (!this.canSwitchWeapon) return false;
      this.weaponMode = this.weaponMode === 'heavy' ? 'light' : 'heavy';
      return true;
    }

    fireActiveSecondary(battle, aimAngle) {
      if (this.weaponMode === 'light' && this.hasLight) return this.fireAutoAngle(battle, aimAngle);
      if (this.hasHeavy) return this.fire('secondary', battle, aimAngle);
      if (this.hasLight) return this.fireAutoAngle(battle, aimAngle);
      return false;
    }

    fireAutoAngle(battle, aimAngle) {
      const w = this.autoWeapon;
      if (!w || this.modules.weapon.broken) return false;
      if (this.autoTimer > 0) return false;
      this.autoTimer = w.reload * this.reloadMultiplier;
      const a = aimAngle + U.rand(-w.spread, w.spread);
      const px = this.x + Math.cos(a) * this.def.length * 0.2;
      const py = this.y + Math.sin(a) * this.def.length * 0.2;
      battle.projectiles.push(new Projectile({
        kind: 'auto', x: px, y: py, angle: a,
        speed: w.speed, damage: w.damage * this.damageScale,
        range: w.range, radius: w.radius || 2.5,
        team: this.team, owner: this, color: w.color, spread: w.spread
      }));
      battle.spawnMuzzle(px, py, a, w.color, 0.45);
      battle.playShot('auto', this);
      return true;
    }

    updateEffects(dt, battle) {
      if (!battle.inView(this.x, this.y, 300)) return;
      const engine = this.modules.engine;
      const mag = this.modules.magazine;
      const damaged = this.hpRatio < 0.35;
      this.smokeClock -= dt;
      if (this.smokeClock <= 0) {
        this.smokeClock = 0.22 + Math.random() * 0.25;
        if (this.type === 'ship') {
          if (engine.broken || engine.ratio < 0.4 || damaged) {
            const bx = this.x - Math.cos(this.angle) * this.def.length * 0.35;
            const by = this.y - Math.sin(this.angle) * this.def.length * 0.35;
            battle.particles.push(new Particle({
              kind: 'smoke', x: bx + U.rand(-10, 10), y: by + U.rand(-10, 10),
              vx: U.rand(-7, 7), vy: U.rand(-12, -4), life: 2.5,
              size: 14 + Math.random() * 12, grow: 30,
              color: engine.broken ? '#1a1c1e' : '#5d6467', alpha: 0.45
            }));
            if (engine.broken && Math.random() < 0.35) {
              battle.particles.push(new Particle({
                kind: 'fire', x: bx, y: by, vx: U.rand(-12, 12), vy: U.rand(-22, -6),
                life: 0.6, size: 9, grow: 4, color: '#ff9a3c', alpha: 0.9
              }));
            }
          }
          if (mag.broken && Math.random() < 0.3) {
            battle.particles.push(new Particle({
              kind: 'fire', x: this.x + U.rand(-20, 20), y: this.y + U.rand(-12, 12),
              vx: U.rand(-8, 8), vy: U.rand(-20, -5), life: 0.7, size: 7, grow: 4, color: '#ffb347', alpha: 0.8
            }));
          }
        } else if (this.type === 'tank' || this.type === 'heli') {
          if (engine.broken || engine.ratio < 0.35 || damaged) {
            const bx = this.x - Math.cos(this.angle) * this.def.length * 0.3;
            const by = this.y - Math.sin(this.angle) * this.def.length * 0.3;
            battle.particles.push(new Particle({
              kind: 'smoke', x: bx, y: by, vx: U.rand(-5, 5), vy: U.rand(-18, -6),
              life: 2, size: 8 + Math.random() * 8, grow: 22,
              color: '#3a3c3c', alpha: 0.4
            }));
          }
        } else if (this.type === 'plane') {
          if (engine.broken || engine.ratio < 0.4 || damaged) {
            const bx = this.x - Math.cos(this.angle) * this.def.length * 0.3;
            const by = this.y - Math.sin(this.angle) * this.def.length * 0.3;
            battle.particles.push(new Particle({
              kind: 'smoke', x: bx, y: by, vx: U.rand(-10, 10), vy: U.rand(-10, 10),
              life: 1.6, size: 7 + Math.random() * 6, grow: 16,
              color: engine.broken ? '#1b1d1e' : '#7a7f82', alpha: 0.42
            }));
          }
        }
      }
    }

    fire(slot, battle, aimAngle) {
      const w = this.def.weapons[slot];
      if (!w) return false;
      const timer = slot === 'primary' ? this.primaryTimer : this.secondaryTimer;
      if (timer > 0) return false;
      if (slot === 'primary' && !this.canFirePrimary()) return false;
      if (slot === 'secondary' && this.modules.weapon.broken && w.kind === 'gun') return false;

      const reload = w.reload * this.reloadMultiplier * (this.isBot ? 1 : 1.03);
      if (slot === 'primary') this.primaryTimer = reload;
      else this.secondaryTimer = reload;

      const isPlayer = this.isPlayer;
      const spreadMult = isPlayer ? 0.85 : 1;
      const positions = this.mountPositions(slot, w);
      const base = aimAngle;
      const n = w.count || 1;

      for (let i = 0; i < n; i++) {
        const mount = positions[i % positions.length];
        const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
        const ox = this.x + mount.x * ca - mount.y * sa;
        const oy = this.y + mount.x * sa + mount.y * ca;
        let spread = (Math.random() - 0.5) * 2 * w.spread * spreadMult;
        if (slot === 'secondary' && w.kind === 'torpedo') spread = (i - (n - 1) / 2) * 0.035 + (Math.random() - 0.5) * w.spread;
        if (slot === 'secondary' && w.kind === 'bomb') spread = (Math.random() - 0.5) * w.spread;
        const a = base + spread;
        const speed = w.speed;
        const damage = w.damage * this.damageScale * (this.modules.weapon.ratio < 0.35 ? 0.82 : 1);
        
        battle.projectiles.push(new Projectile({
          kind: w.kind, x: ox, y: oy, angle: a, speed,
          damage, range: w.range, radius: w.radius || 3,
          team: this.team, owner: this, color: w.color,
          aoe: w.aoe || 0,
          fuze: w.kind === 'bomb' ? 0.55 : 0,
          size: w.kind === 'torpedo' ? 7 : (this.type === 'ship' && this.def.tier >= 4 ? 5 : 3.5)
        }));
        if (w.kind !== 'torpedo') {
          battle.spawnMuzzle(ox, oy, a, w.color, w.kind === 'bomb' ? 1 : 0.7);
        } else {
          battle.particles.push(new Particle({
            kind: 'wake', x: ox, y: oy, vx: Math.cos(a) * 20, vy: Math.sin(a) * 20,
            life: 1.2, size: 9, grow: 14, color: '#c8f1fb', alpha: 0.35
          }));
        }
      }
      if (isPlayer) battle.stats.shots += n;
      battle.playShot(w.kind === 'gun' ? this.type : w.kind, this);
      if (isPlayer && (this.type === 'ship' || this.type === 'tank') && w.damage > 300) battle.shake = Math.max(battle.shake, 0.35);
      return true;
    }

    mountPositions(slot, w) {
      if (this.type === 'ship') {
        const l = this.def.length;
        if (slot === 'secondary' && w.kind === 'torpedo') {
          return [{ x: -l * 0.12, y: -l * 0.07 }, { x: -l * 0.18, y: 0 }, { x: -l * 0.12, y: l * 0.07 }];
        }
        const arr = TURRET_POSITIONS[Math.min(4, w.count || 1)] || TURRET_POSITIONS[1];
        return arr.map(f => ({ x: f * l, y: 0 }));
      }
      if (this.type === 'plane') {
        return [{ x: this.def.length * 0.15, y: -this.def.beam * 0.2 }, { x: this.def.length * 0.15, y: this.def.beam * 0.2 }];
      }
      if (this.type === 'heli') {
        return [{ x: this.def.length * 0.3, y: -8 }, { x: this.def.length * 0.3, y: 8 }];
      }
      return [{ x: this.def.length * 0.12, y: 0 }];
    }

    get turretPositions() {
      const w = this.primary;
      const arr = TURRET_POSITIONS[Math.min(4, w.count || 1)] || TURRET_POSITIONS[1];
      return arr.map(f => ({ x: f * this.def.length, y: 0 }));
    }
  }

  /* ------------------------------------------------------------------ */
  class Projectile {
    constructor(opts) {
      Object.assign(this, opts);
      this.traveled = 0;
      this.alive = true;
      this.age = 0;
      this.trail = [];
      this.lastTrail = 0;
      this.aoe = opts.aoe !== undefined ? opts.aoe : (opts.kind === 'bomb' ? 135 : (opts.kind === 'rocket' ? 52 : 0));
      this.armTime = opts.kind === 'bomb' ? 0.6 : 0;
    }

    update(dt, battle) {
      if (!this.alive) return;
      this.age += dt;
      const w = this.owner ? this.owner.def.weapons : null;
      if (this.kind === 'bomb') {
        this.speed *= Math.pow(0.22, dt);
      }
      const stepLen = this.speed * dt;
      this.traveled += stepLen;
      const steps = Math.max(1, Math.ceil(stepLen / 26));
      const sx = Math.cos(this.angle) * (stepLen / steps);
      const sy = Math.sin(this.angle) * (stepLen / steps);

      for (let s = 0; s < steps; s++) {
        this.x += sx;
        this.y += sy;
        this.trailClock = (this.trailClock || 0) + dt / steps;
        if (this.trailClock > 0.03) {
          this.trailClock = 0;
          this.trail.push({ x: this.x, y: this.y, a: 1 });
          if (this.trail.length > 7) this.trail.shift();
        }
        if (this.x < 40 || this.y < 40 || this.x > battle.map.width - 40 || this.y > battle.map.height - 40) {
          this.impact(battle, this.x, this.y, true);
          return;
        }
        // Yalnızca torpido ve bomba karaya çarpar. Top/makineli/roket mermileri
        // kara üzerinde serbestçe uçar (tanklar karada savaşır).
        const terrainBlocks = this.kind === 'torpedo' || this.kind === 'bomb';
        if (terrainBlocks && (this.kind !== 'bomb' || this.age > this.armTime)) {
          if (battle.map.isLandAt(this.x, this.y) || battle.map.buildingAt(this.x, this.y)) {
            this.impact(battle, this.x, this.y, true);
            return;
          }
        }
        for (const v of battle.vehicles) {
          if (!v.alive || v.team === this.team) continue;
          const rr = v.def.hitRadius + this.radius;
          if (U.dist2(this.x, this.y, v.x, v.y) < rr * rr) {
            this.impact(battle, this.x, this.y, false, v);
            return;
          }
        }
        if (this.traveled > this.range) {
          this.impact(battle, this.x, this.y, true);
          return;
        }
      }
      if (this.kind === 'bomb' && this.age > 2.6) {
        this.impact(battle, this.x, this.y, true);
      }
    }

    impact(battle, x, y, ground, target) {
      if (!this.alive) return;
      this.alive = false;
      battle.projectileImpact(this, x, y, ground, target);
    }
  }

  /* ------------------------------------------------------------------ */
  class Particle {
    constructor(opts) {
      Object.assign(this, opts);
      this.age = 0;
      this.life = opts.life || 1;
      this.size = opts.size || 10;
      this.grow = opts.grow || 0;
      this.alpha = opts.alpha === undefined ? 1 : opts.alpha;
      this.vx = opts.vx || 0;
      this.vy = opts.vy || 0;
      this.drag = opts.drag === undefined ? 1 : opts.drag;
      this.gravity = opts.gravity || 0;
      this.rot = opts.rot || 0;
      this.vr = opts.vr || 0;
      this.color = opts.color || '#ffffff';
      this.kind = opts.kind || 'circle';
      this.text = opts.text || '';
      this.fontSize = opts.fontSize || 18;
      this.dead = false;
    }

    update(dt) {
      this.age += dt;
      if (this.age >= this.life) { this.dead = true; return; }
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const damp = Math.pow(this.drag, dt * 60);
      this.vx *= damp;
      this.vy *= damp;
      this.vy += this.gravity * dt;
      this.rot += this.vr * dt;
      this.size += this.grow * dt;
    }

    get t() { return U.clamp(this.age / this.life, 0, 1); }
  }

  window.Vehicle = Vehicle;
  window.Projectile = Projectile;
  window.Particle = Particle;
  window.MODULE_SPECS = MODULE_SPECS;
})();
