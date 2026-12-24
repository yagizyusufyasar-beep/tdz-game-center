/* ÇELİK UFUK — savaş motoru */
(function () {
  'use strict';

  const MATCH_TIME = 480;
  const START_TICKETS = 500;
  const TOTAL_ENEMIES = 6;
  const TOTAL_ALLIES = 5;

  const $ = (id) => document.getElementById(id);

  class Battle {
    constructor(opts) {
      this.canvas = opts.canvas;
      this.category = opts.category;
      this.def = opts.def;
      this.skinId = opts.skinId || 'std';
      this.upgrades = opts.upgrades || {};
      this.secondaryId = opts.secondaryId;
      this.loadout = opts.loadout || { shell: 'std', armor: 'std', engine: 'std' };
      this.abilities = opts.abilities || {};
      this.mission = opts.mission || null;
      this.baseDef = this.def;
      const LO = (d) => (d ? GameData.applyLoadout(d, this.loadout) : d);
      if (this.category === 'mixed') {
        const tankBase = Object.assign({}, this.def, { category: 'mixed', type: 'tank' });
        const shipBase = GameData.getById(this.def.shipId || 'ship_kartal') ||
          GameData.getById('ship_kartal');
        const shipUpgraded = GameData.applyUpgrades(shipBase, this.upgrades, this.secondaryId);
        this.playerTankDef = LO(GameData.applyUpgrades(tankBase, this.upgrades, undefined));
        this.playerShipDef = Object.assign({}, LO(shipUpgraded), { category: 'mixed' });
        const infList = GameData.getVehicles('infantry');
        const infBase = infList[1] || infList[0];
        this.playerInfDef = infBase
          ? Object.assign({}, LO(GameData.applyUpgrades(infBase, this.upgrades, undefined)), { category: 'infantry' })
          : null;
        const planeList = GameData.getVehicles('planes');
        const planeBase = planeList[Math.min(1, planeList.length - 1)] || planeList[0];
        this.playerPlaneDef = planeBase
          ? Object.assign({}, LO(GameData.applyUpgrades(planeBase, this.upgrades, undefined)), { category: 'planes' })
          : null;
        this.playerDef = this.playerTankDef;
      } else {
        this.playerTankDef = null;
        this.playerShipDef = null;
        this.playerDef = LO(GameData.applyUpgrades(this.def, this.upgrades, this.secondaryId));
      }
      this.difficultyKey = opts.difficulty || 'normal';
      this.companies = Math.max(2, Math.min(6, Number(opts.companies) || 2));
      this.diff = GameData.DIFFICULTY[this.difficultyKey] || GameData.DIFFICULTY.normal;
      this.onEnd = opts.onEnd || function () {};
      this.onLeave = opts.onLeave || function () {};
      this.netOptions = opts.net || null;
      this.netRole = opts.netRole || null;
      this.netSession = opts.session || null;
      this.isGuest = this.netRole === 'guest';
      this.isHostNet = this.netRole === 'host';
      this.myNetId = opts.myNetId || null;
      this.netRoster = opts.netRoster || null;
      this.netSnap = null;
      this.netClock = 0;
      this.netInputClock = 0;
      this.captureAt = opts.captureAt || null;

      this.mode = GameData.CATEGORIES[this.category].mode;
      this.mixed = this.mode === 'mixed';
      if (opts.map) this.map = opts.map;
      else if (opts.customMap) this.map = MapGen.generateCustom(opts.customMap);
      else this.map = MapGen.generate(this.mode);
      this.zones = this.map.zones;
      this.zones.forEach(z => { z.control = 0; z.owner = null; z.contested = false; z.blueIn = 0; z.redIn = 0; });

      this.vehicles = [];
      this.projectiles = [];
      this.particles = [];
      this.texts = [];
      this.wrecks = [];
      this.tickets = { blue: START_TICKETS, red: START_TICKETS };
      this.time = 0;
      this.timeLeft = this.mission ? (this.mission.time || MATCH_TIME) : MATCH_TIME;

      /* Yeni sistem durumları */
      this.timers = [];
      this.smokeZones = [];
      this.mines = [];
      this.strikePlanes = [];
      this.strikeMark = null;
      this.orderMarks = [];
      this.orderPoint = null;
      this.selSquad = null;
      this.squadSeq = 0;
      this.focusTargets = {};
      this.focusTimer = 0;
      this.droneTime = 0;
      this.abilityCooldowns = {};
      this.playerStreak = 0;
      this.bestStreak = 0;
      this.radioTimer = 6;
      this.musicClock = 0;
      this.remoteInputs = {};
      this.missionProgress = '';
      this.env = {
        dark: 0, rain: 0, fog: 0, snow: 0, flash: 0,
        detectMul: 1, aimErrorMul: 1, label: 'AÇIK'
      };
      this.weatherKey = 'clear';
      this.weatherLabel = 'AÇIK';
      this.weatherClock = 22 + Math.random() * 14;

      /* Yıkılabilir çevre: her binaya dayanıklılık ver */
      for (const b of this.map.buildings) {
        b.maxHp = Math.round(240 + b.w * b.h * 0.085);
        b.hp = b.maxHp;
        b.destroyed = false;
      }
      this.over = false;
      this.winner = null;
      this.endDelay = 0;
      this.ended = false;
      this.paused = false;
      this.destroyed = false;
      this.shake = 0;
      this.hurt = 0;
      this.hoverTarget = null;
      this.lastDeath = null;
      this.hudClock = 0;
      this.mapClock = 0;
      this.scoreboardVisible = false;
      this.matchCleanup = [];

      this.stats = { kills: 0, deaths: 0, damage: 0, captures: 0, shots: 0, hits: 0 };
      this.playerName = opts.playerName || 'KOMUTAN';

      /* Savaş tekrarı kaydı (yaklaşık 2 kare/sn, sıkıştırılmış) */
      this.replayFrames = [];
      this.replayMeta = null;
      this.replayClock = 0.4;

      this.input = {
        up: false, down: false, left: false, right: false,
        firePrimary: false, fireSecondary: false,
        mx: 0, my: 0
      };
      this.mouseWorld = { x: 3000, y: 3000 };
      this.keys = new Set();
      this.cameraMode = 'combat';
      this.pointerLocked = false;

      this.camera = {
        x: 3000, y: 3000, yaw: 0,
        zoom: this.baseZoom(), targetZoom: this.baseZoom()
      };

      this.cssW = 0;
      this.cssH = 0;
      this.dpr = 1;
      this.viewRect = { x: 0, y: 0, w: 1, h: 1 };

      this.cacheHud();
      this.setupTeams();
      this.setupHud();
      this.bindEvents();
      Renderer.init(this.canvas);
      this.resize();
      Renderer.buildWorld(this);
      this.snapCamera();
      this.setupNet();
      this.last = performance.now();
      this.boundLoop = this.loop.bind(this);
      this.raf = requestAnimationFrame(this.boundLoop);
    }

    baseZoom() {
      return this.cameraMode === 'tactical' ? 0.62 : 1;
    }

    zoomLimits() {
      if (this.cameraMode === 'tactical') return this.category === 'tanks' ? [0.5, 1.05] : [0.44, 0.9];
      return this.category === 'tanks' || this.category === 'mixed' ? [0.55, 2.1] : [0.55, 2.25];
    }

    cacheHud() {
      this.el = {
        blueTickets: $('blueTickets'), redTickets: $('redTickets'),
        blueTicketBar: $('blueTicketBar'), redTicketBar: $('redTicketBar'),
        capStrip: $('capStrip'), clock: $('battleClock'),
        killFeed: $('killFeed'), announce: $('announce'), objective: $('objectiveLabel'),
        hudName: $('hudShipName'), hudClass: $('hudShipClass'),
        hpBar: $('hudHpBar'), hpText: $('hudHpText'),
        speed: $('hudSpeed'), speedUnit: $('hudSpeedUnit'), armor: $('hudArmor'), score: $('hudScore'),
        consRepair: $('consRepair'), consBoost: $('consBoost'),
        cdRepair: $('cdRepair'), cdBoost: $('cdBoost'),
        reloadPrimary: $('reloadPrimary'), reloadSecondary: $('reloadSecondary'),
        secondaryWrap: $('secondaryReloadWrap'), secondaryLabel: $('secondaryLabel'),
        moduleStrip: $('moduleStrip'),
        respawn: $('respawnOverlay'), respawnTimer: $('respawnTimer'), respawnLabel: $('respawnLabel'),
        hint: $('hintBar'), vignette: $('damageVignette'),
        interactPrompt: $('interactPrompt'),
        pause: $('pauseOverlay'), pauseSound: $('btnPauseSound'),
        scoreboard: $('scoreboardOverlay'), scoreboardContent: $('scoreboardContent'),
        minimap: $('minimap'),
        btnResume: $('btnResume'), btnLeave: $('btnLeaveBattle'),
        envLabel: $('envLabel'), abilityBar: $('abilityBar'),
        cmdPanel: $('commanderPanel'), cmdInfo: $('cmdInfo'),
        missionLabel: $('missionLabel')
      };
    }

    setupHud() {
      const cat = GameData.CATEGORIES[this.category];
      if (this.el.respawn) this.el.respawn.classList.add('hidden');
      if (this.el.pause) this.el.pause.classList.add('hidden');
      if (this.el.scoreboard) this.el.scoreboard.classList.add('hidden');
      if (this.el.killFeed) this.el.killFeed.innerHTML = '';
      if (this.el.announce) this.el.announce.className = 'announce';
      if (this.el.interactPrompt) this.el.interactPrompt.classList.add('hidden');
      this.nearDock = null;
      this.refreshPlayerHud(false);
      if (this.el.objective) {
        this.el.objective.textContent = this.mission
          ? ('GÖREV · ' + this.mission.name + ' — ' + this.missionShortText())
          : 'A · B · C BÖLGELERİNİ ELE GEÇİR';
      }
      if (this.el.envLabel) this.el.envLabel.textContent = 'AÇIK';
      this.setupAbilitiesHud();
      this.updateCommanderHud();

      if (this.el.capStrip) {
        this.el.capStrip.innerHTML = '';
        this.zoneEls = {};
        for (const z of this.zones) {
          const d = document.createElement('div');
          d.className = 'cap-chip neutral';
          d.innerHTML = `<b>${z.id}</b><div class="chip-bar"><i></i></div>`;
          this.el.capStrip.appendChild(d);
          this.zoneEls[z.id] = d;
        }
      }

      if (this.el.moduleStrip) this.buildModuleStrip();

      if (this.el.respawnLabel) {
        this.el.respawnLabel.textContent = this.player && this.player.type === 'ship' ? 'GEMİNİ KAYBETTİN' : 'ARACINI KAYBETTİN';
      }
      if (this.el.hint) {
        this.el.hint.classList.remove('hidden', 'dim');
        const t = setTimeout(() => {
          if (this.el.hint) this.el.hint.classList.add('dim');
        }, 12000);
        this.matchCleanup.push(t);
      }
      if (this.el.clock) this.el.clock.textContent = U.formatTime(this.timeLeft);
      if (this.el.blueTickets) this.el.blueTickets.textContent = START_TICKETS;
      if (this.el.redTickets) this.el.redTickets.textContent = START_TICKETS;
    }

    weaponKindLabel(kind) {
      if (kind === 'gun') return 'ANA TOP';
      if (kind === 'mg') return 'MAKİNELİ';
      if (kind === 'torpedo') return 'TORPİDO';
      if (kind === 'bomb') return 'BOMBA';
      if (kind === 'rocket') return 'ROKET';
      if (kind === 'auto') return 'MAKİNELİ';
      return (kind || '').toUpperCase();
    }

    buildModuleStrip() {
      if (!this.el.moduleStrip || !this.player) return;
      this.el.moduleStrip.innerHTML = '';
      this.moduleEls = {};
      for (const m of this.player.moduleList) {
        const d = document.createElement('div');
        d.className = 'module-chip good';
        d.innerHTML = `<span>${m.name}</span><div><i></i></div>`;
        this.el.moduleStrip.appendChild(d);
        this.moduleEls[m.id] = d;
      }
    }

    /* ------------------------------------------------------------------ */
    /* GÖREV / KAMPANYA                                                   */
    /* ------------------------------------------------------------------ */
    missionShortText() {
      const m = this.mission;
      if (!m) return '';
      if (m.type === 'capture') return `HEDEF: ${m.target} BÖLGE ELE GEÇİR`;
      if (m.type === 'capture_all') return `HEDEF: TÜM BÖLGELER (${m.target})`;
      if (m.type === 'eliminate') return `HEDEF: ${m.target} DÜŞMAN YOK ET`;
      if (m.type === 'survive') return `HEDEF: ${m.target} SANİYE DAYAN`;
      return '';
    }

    checkMission() {
      const m = this.mission;
      if (!m || this.over) return false;
      if (m.type === 'capture' || m.type === 'capture_all') {
        let n = 0;
        for (const z of this.zones) if (z.owner === 'blue') n++;
        const need = m.type === 'capture_all' ? this.zones.length : Math.min(m.target, this.zones.length);
        this.missionProgress = n + '/' + need;
        if (n >= need) { this.endMatch('blue'); return true; }
      } else if (m.type === 'eliminate') {
        this.missionProgress = Math.min(m.target, this.stats.kills) + '/' + m.target;
        if (this.stats.kills >= m.target) { this.endMatch('blue'); return true; }
      } else if (m.type === 'survive') {
        this.missionProgress = Math.max(0, Math.ceil(this.timeLeft)) + ' sn';
        if (this.timeLeft <= 0) { this.endMatch(this.tickets.blue > 0 ? 'blue' : 'red'); return true; }
      }
      if (this.el.objective && this.missionProgress) {
        const txt = 'GÖREV · ' + m.name + ' — ' + this.missionShortText() + ' · ' + this.missionProgress;
        if (this.el.objective.textContent !== txt) this.el.objective.textContent = txt;
      }
      return false;
    }

    /* ------------------------------------------------------------------ */
    /* AKTİF YETENEKLER (BECERİ AĞACI)                                    */
    /* ------------------------------------------------------------------ */
    abilityLevel(id) {
      return Math.max(0, Math.min(GameData.ABILITY_MAX || 3, Number(this.abilities && this.abilities[id]) || 0));
    }

    abilityCooldown(id) {
      const a = GameData.ABILITIES.find(x => x.id === id);
      if (!a) return 1;
      return a.cooldown * (1 - Math.min(0.35, this.abilityLevel(id) * 0.09));
    }

    setupAbilitiesHud() {
      if (!this.el.abilityBar) return;
      this.el.abilityBar.innerHTML = '';
      this.abilityEls = {};
      for (const a of GameData.ABILITIES) {
        const lvl = this.abilityLevel(a.id);
        const btn = document.createElement('button');
        btn.className = 'ability-btn' + (lvl > 0 ? '' : ' locked');
        btn.dataset.ability = a.id;
        btn.title = a.desc;
        btn.innerHTML = `<span class="ab-key">${a.key}</span><span class="ab-icon">${a.icon}</span><span class="ab-name">${a.name}</span><span class="ab-cd"></span><span class="ab-lvl">${lvl > 0 ? 'SV.' + lvl : 'KİLİT'}</span>`;
        btn.addEventListener('click', (e) => { e.stopPropagation(); this.useAbility(a.id); });
        this.el.abilityBar.appendChild(btn);
        this.abilityEls[a.id] = btn;
      }
      this.updateAbilityHud();
    }

    updateAbilityHud() {
      if (!this.abilityEls) return;
      for (const a of GameData.ABILITIES) {
        const el = this.abilityEls[a.id];
        if (!el) continue;
        const lvl = this.abilityLevel(a.id);
        const cd = this.abilityCooldowns[a.id] || 0;
        const max = this.abilityCooldown(a.id) || 1;
        el.classList.toggle('locked', lvl <= 0);
        el.classList.toggle('cooling', cd > 0);
        el.classList.toggle('ready', lvl > 0 && cd <= 0 && this.player && this.player.alive);
        el.classList.toggle('active', a.id === 'drone' && this.droneTime > 0);
        const cdEl = el.querySelector('.ab-cd');
        if (cdEl) {
          cdEl.textContent = cd > 0 ? Math.ceil(cd) : '';
          cdEl.style.height = cd > 0 ? U.clamp(cd / max * 100, 0, 100) + '%' : '0%';
        }
      }
    }

    useAbility(id) {
      if (this.over || this.paused || !this.player || !this.player.alive) return false;
      if (this.isGuest) {
        if ((this.abilityCooldowns[id] || 0) > 0) return false;
        this.abilityCooldowns[id] = this.abilityCooldown(id);
        this.updateAbilityHud();
        if (this.netSession) {
          this.netSession.send({ type: 'event', event: 'ability', ability: id, x: Math.round(this.mouseWorld.x), y: Math.round(this.mouseWorld.y) });
        }
        this.announce('YETENEK TALEBİ GÖNDERİLDİ', 'blue-small', 1200);
        return true;
      }
      const lvl = this.abilityLevel(id);
      if (lvl <= 0) {
        this.announce('YETENEK KİLİTLİ — LİMANDA "YETENEKLER"DEN AÇ', 'warn', 1800);
        if (window.Audio) window.Audio.warn();
        return false;
      }
      if ((this.abilityCooldowns[id] || 0) > 0) return false;
      const mw = this.mouseWorld;
      let ok = false;
      if (id === 'artillery') ok = this.callArtillery(mw.x, mw.y, lvl);
      else if (id === 'smoke') ok = this.callSmoke(mw.x, mw.y, lvl);
      else if (id === 'drone') {
        this.droneTime = 12 + lvl * 4;
        if (window.Audio) window.Audio.ability('drone');
        this.announce('KEŞİF İHA HAVADA — DÜŞMANLAR İŞARETLENDİ', 'blue-small', 2000);
        ok = true;
      } else if (id === 'airstrike') ok = this.callAirstrike(mw.x, mw.y, lvl);
      else if (id === 'mine') ok = this.placeMine(this.player, lvl);
      if (ok) {
        this.abilityCooldowns[id] = this.abilityCooldown(id);
        this.updateAbilityHud();
      }
      return ok;
    }

    callArtillery(x, y, lvl) {
      const radius = 165 + lvl * 28;
      const shells = 6 + lvl * 2;
      this.strikeMark = { x, y, until: this.time + 3.4 };
      if (window.Audio) window.Audio.ability('artillery');
      this.announce('TOPÇU ATEŞİ — 3 SANİYE İÇİNDE İSABET', 'gold', 1700);
      for (let i = 0; i < shells; i++) {
        const a = Math.random() * U.TAU;
        const r = Math.sqrt(Math.random()) * radius;
        const sx = x + Math.cos(a) * r, sy = y + Math.sin(a) * r;
        const delay = 2.5 + i * 0.14;
        this.timers.push({
          t: delay, fn: () => {
            if (this.over || this.destroyed) return;
            if (this.isGuest) return;
            const water = this.map.isWaterAt(sx, sy);
            this.spawnExplosion(sx, sy, 1.7, { water });
            this.explodeArea(sx, sy, 122 + lvl * 14, 195 + lvl * 55, 'blue', this.player, 'artillery');
            this.damageBuildingsAt(sx, sy, 122 + lvl * 14, 230 + lvl * 70, this.player);
          }
        });
      }
      return true;
    }

    callSmoke(x, y, lvl) {
      const r = 215 + lvl * 45;
      const dur = 9 + lvl * 3;
      this.smokeZones.push({ x, y, r, until: this.time + dur });
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * U.TAU;
        const rr = Math.sqrt(Math.random()) * r * 0.85;
        this.particles.push(new Particle({
          kind: 'smoke', x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr,
          vx: U.rand(-14, 14), vy: U.rand(-16, 4),
          life: dur * 0.85 + Math.random() * 1.5, size: 34 + Math.random() * 26, grow: 26,
          color: i % 3 ? '#c9cfcf' : '#aeb6b6', alpha: 0.5
        }));
      }
      if (window.Audio) window.Audio.ability('smoke');
      this.announce('DUMAN PERDESİ KONUŞLANDI', 'blue-small', 1600);
      return true;
    }

    callAirstrike(x, y, lvl) {
      const planes = 2 + lvl;
      const dir = Math.random() < 0.5 ? 0 : Math.PI;
      const dx = Math.cos(dir), dy = Math.sin(dir);
      this.strikeMark = { x, y, until: this.time + 6 };
      if (window.Audio) window.Audio.ability('airstrike');
      this.announce('HAVA DESTEĞİ YOLDA — HAT TEMİZLENİYOR', 'gold', 2000);
      for (let k = 0; k < planes; k++) {
        const off = (k - (planes - 1) / 2) * 130;
        this.strikePlanes.push({
          x: x - dx * 980 + (-dy) * off, y: y - dy * 980 + dx * off,
          angle: dir, speed: 920, dropped: false, life: 0,
          altitude: 130 + k * 34, variant: k % 2
        });
      }
      return true;
    }

    placeMine(p, lvl) {
      if (this.mines.length > 14) this.mines.shift();
      this.mines.push({
        x: p.x - Math.cos(p.angle) * 46, y: p.y - Math.sin(p.angle) * 46,
        team: p.team, owner: p, radius: 74 + lvl * 12, damage: 270 + lvl * 95,
        arm: 1.2, life: 70, dead: false
      });
      if (window.Audio) window.Audio.ability('mine');
      this.announce('MAYIN BIRAKILDI', 'blue-small', 1200);
      return true;
    }

    inSmoke(x, y) {
      for (const s of this.smokeZones) {
        if (this.time < s.until && U.dist2(x, y, s.x, s.y) < s.r * s.r) return true;
      }
      return false;
    }

    updateAbilitiesState(dt) {
      for (const id in this.abilityCooldowns) {
        if (this.abilityCooldowns[id] > 0) this.abilityCooldowns[id] = Math.max(0, this.abilityCooldowns[id] - dt);
      }
      this.droneTime = Math.max(0, this.droneTime - dt);
      if (this.timers.length) {
        for (const t of this.timers) {
          t.t -= dt;
          if (t.t <= 0 && !t.done) { t.done = true; t.fn(); }
        }
        this.timers = this.timers.filter(t => !t.done);
      }
      if (this.smokeZones.length) this.smokeZones = this.smokeZones.filter(s => this.time < s.until);
      if (this.strikeMark && this.time > this.strikeMark.until) this.strikeMark = null;
      if (this.orderMarks.length) this.orderMarks = this.orderMarks.filter(m => m.until > this.time);

      /* Hava destek uçakları */
      for (const s of this.strikePlanes) {
        s.x += Math.cos(s.angle) * s.speed * dt;
        s.y += Math.sin(s.angle) * s.speed * dt;
        s.life += dt;
        if (!s.dropped && this.strikeMark && U.dist(s.x, s.y, this.strikeMark.x, this.strikeMark.y) < 540) {
          s.dropped = true;
          const bx = this.strikeMark.x + (Math.random() - 0.5) * 260;
          const by = this.strikeMark.y + (Math.random() - 0.5) * 260;
          const lvl = this.abilityLevel('airstrike');
          this.timers.push({
            t: 0.5 + Math.random() * 0.3, fn: () => {
              if (this.over || this.destroyed || this.isGuest) return;
              const water = this.map.isWaterAt(bx, by);
              this.spawnExplosion(bx, by, 1.8, { water });
              this.explodeArea(bx, by, 150, 340 + lvl * 70, 'blue', this.player, 'bomb');
              this.damageBuildingsAt(bx, by, 150, 400, this.player);
            }
          });
        }
        if (s.life > 2.8) s.dead = true;
      }
      if (this.strikePlanes.length) this.strikePlanes = this.strikePlanes.filter(s => !s.dead);

      /* Mayınlar */
      for (const m of this.mines) {
        if (m.dead) continue;
        m.arm = Math.max(0, m.arm - dt);
        m.life -= dt;
        if (m.life <= 0) { m.dead = true; continue; }
        if (m.arm > 0) continue;
        for (const v of this.vehicles) {
          if (!v.alive || v.team === m.team) continue;
          if (v.type === 'plane' || v.type === 'heli') continue;
          if (U.dist(v.x, v.y, m.x, m.y) < m.radius * 0.5 + v.def.hitRadius) {
            m.dead = true;
            this.spawnExplosion(m.x, m.y, 1.3, { water: this.map.isWaterAt(m.x, m.y) });
            this.explodeArea(m.x, m.y, m.radius, m.damage, m.team, m.owner, 'mine');
            this.damageBuildingsAt(m.x, m.y, m.radius, 170, m.owner);
            break;
          }
        }
      }
      if (this.mines.length) this.mines = this.mines.filter(m => !m.dead);
    }

    /* ------------------------------------------------------------------ */
    /* YIKILABİLİR ÇEVRE                                                  */
    /* ------------------------------------------------------------------ */
    damageBuildingsAt(x, y, radius, damage, owner) {
      if (!this.map.buildings || !this.map.buildings.length) return 0;
      let hit = 0;
      for (const b of this.map.buildings) {
        if (b.destroyed) continue;
        const d = U.dist(x, y, b.x, b.y);
        const rr = radius + b.r;
        if (d > rr) continue;
        const falloff = 1 - U.clamp(d / rr, 0, 1) * 0.6;
        const dealt = Math.max(4, Math.round(damage * falloff * 0.5));
        b.hp -= dealt;
        hit++;
        if (b.hp <= 0) this.destroyBuilding(b, owner);
      }
      return hit;
    }

    destroyBuilding(b, owner) {
      if (b.destroyed) return;
      b.destroyed = true;
      b.hp = 0;
      this.spawnExplosion(b.x, b.y, 1.5 + Math.min(1.6, b.w / 42), {});
      this.spawnDebris(b.x, b.y, U.rand(0, U.TAU), '#6b6354', 16, 1.6);
      for (let i = 0; i < 8; i++) {
        this.particles.push(new Particle({
          kind: 'smoke', x: b.x + U.rand(-b.w / 2, b.w / 2), y: b.y + U.rand(-b.h / 2, b.h / 2),
          vx: U.rand(-14, 14), vy: U.rand(-32, -10), life: 2.6 + Math.random() * 1.6,
          size: 18 + Math.random() * 14, grow: 30, color: '#4a4a46', alpha: 0.5
        }));
      }
      if (window.Renderer && Renderer.destroyBuilding) Renderer.destroyBuilding(b, this);
      this.shake = Math.max(this.shake, 0.5);
      if (owner && owner.isPlayer) {
        owner.score += 60;
        this.stats.buildings = (this.stats.buildings || 0) + 1;
        this.addDamageText(b.x, b.y - 30, 'BİNA YIKILDI +60', '#ffd166', 16);
      }
    }

    /* ------------------------------------------------------------------ */
    /* KOMUTAN KATMANI (RTS-LITE)                                         */
    /* ------------------------------------------------------------------ */
    minimapToWorld(clientX, clientY) {
      const canvas = this.el.minimap;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const w = canvas.clientWidth || rect.width;
      const h = canvas.clientHeight || rect.height;
      const mx = clientX - rect.left, my = clientY - rect.top;
      const pad = 5;
      const size = Math.min(w, h) - pad * 2;
      const ox = (w - size) / 2, oy = (h - size) / 2;
      if (mx < ox || my < oy || mx > ox + size || my > oy + size) return null;
      return {
        x: U.clamp((mx - ox) / size, 0, 1) * this.map.width,
        y: U.clamp((my - oy) / size, 0, 1) * this.map.height
      };
    }

    selectSquadNear(x, y, radius) {
      let best = null, bestD = radius || 520;
      for (const v of this.vehicles) {
        if (!v.alive || v.team !== this.player.team || v.isPlayer || !v.squadId) continue;
        const d = U.dist(v.x, v.y, x, y);
        if (d < bestD) { bestD = d; best = v; }
      }
      if (!best) return null;
      this.selSquad = best.squadId;
      this.orderPoint = { x, y };
      for (const v of this.vehicles) v._cmdSel = (v.squadId === this.selSquad);
      this.updateCommanderHud();
      if (window.Audio) window.Audio.click();
      return best.squadId;
    }

    issueOrder(type, pt) {
      const target = pt || this.orderPoint || {
        x: this.player.x + Math.cos(this.player.angle) * 320,
        y: this.player.y + Math.sin(this.player.angle) * 320
      };
      const point = { x: U.clamp(target.x, 120, this.map.width - 120), y: U.clamp(target.y, 120, this.map.height - 120) };
      let list;
      if (this.selSquad) {
        list = this.vehicles.filter(v => v.alive && v.team === 'blue' && v.squadId === this.selSquad);
      }
      if (!list || !list.length) {
        list = this.vehicles.filter(v => v.alive && v.team === 'blue' && !v.isPlayer && !v.remote &&
          (type === 'retreat' ? true : true));
        if (list.length > 26) list = list.slice(0, 26);
      }
      if (!list.length) return;
      const until = this.time + (type === 'hold' ? 24 : 19);
      for (const v of list) {
        const ord = { type, x: point.x, y: point.y, until };
        v.commanderOrder = ord;
        v.ai.order = ord;
        v.ai.think = 0;
      }
      this.orderPoint = point;
      this.orderMarks.push({ x: point.x, y: point.y, type, until: this.time + 12 });
      const labels = { attack: 'TAARRUZ', hold: 'MEVZİYİ TUT', move: 'İLERLE', retreat: 'GERİ ÇEKİL' };
      this.announce(`EMİR: ${labels[type] || type.toUpperCase()} — ${list.length} BİRLİK`, 'gold', 1800);
      if (window.Audio) window.Audio.click();
      this.updateCommanderHud();
    }

    clearOrders() {
      for (const v of this.vehicles) {
        v.commanderOrder = null;
        if (v.ai) v.ai.order = null;
      }
      this.orderMarks = [];
      this.announce('TÜM EMİRLER İPTAL — BİRLİKLER SERBEST', 'blue-small', 1400);
      this.updateCommanderHud();
    }

    updateCommanderHud() {
      if (!this.el.cmdInfo) return;
      if (this.selSquad) {
        const n = this.vehicles.filter(v => v.alive && v.team === 'blue' && v.squadId === this.selSquad).length;
        if (n <= 0) { this.selSquad = null; }
      }
      let txt = this.selSquad ? `SEÇİLİ TİM: ${this.selSquad} (${this.vehicles.filter(v => v.alive && v.team === 'blue' && v.squadId === this.selSquad).length} kişi)` : 'SEÇİLİ TİM YOK — TÜM BİRLİKLER';
      if (this.el.cmdInfo.textContent !== txt) this.el.cmdInfo.textContent = txt;
      if (this.el.cmdPanel) this.el.cmdPanel.classList.toggle('has-selection', !!this.selSquad);
    }

    nearestCover(x, y, tx, ty, range) {
      let best = null, bestD = range;
      const al = Math.hypot(x - tx, y - ty) || 1;
      const nx = (x - tx) / al, ny = (y - ty) / al;
      for (const b of this.map.buildings) {
        if (b.destroyed) continue;
        const d = U.dist(x, y, b.x, b.y);
        if (d > bestD) continue;
        const bx = b.x + nx * (b.r + 30), by = b.y + ny * (b.r + 30);
        if (this.map.isWaterAt && this.map.isWaterAt(bx, by)) continue;
        if (!this.canOccupy({ type: 'tank', def: { hitRadius: 14 } }, bx, by, 1)) continue;
        bestD = d;
        best = { x: bx, y: by };
      }
      return best;
    }

    /* Takım odak hedefi: her iki takım için en tehditkâr düşman */
    updateFocusTargets(dt) {
      this.focusTimer -= dt;
      if (this.focusTimer > 0) return;
      this.focusTimer = 2.4;
      for (const team of ['blue', 'red']) {
        let best = null, bestScore = -Infinity;
        for (const v of this.vehicles) {
          if (!v.alive || v.team === team) continue;
          const cx = team === 'blue' ? (this.vehicles.find(x => x.isPlayer) || v).x : v.x;
          const d = U.dist(v.x, v.y, cx, this.player ? this.player.y : v.y);
          let score = (1 - v.hpRatio) * 130 + (v.type === 'ship' ? 55 : v.type === 'tank' ? 45 : v.type === 'plane' ? 30 : 5) - d * 0.012;
          if (v.isPlayer) score += 55;
          if (v === this.focusTargets[team]) score += 40;
          if (score > bestScore) { bestScore = score; best = v; }
        }
        this.focusTargets[team] = best;
      }
    }

    /* ------------------------------------------------------------------ */
    /* HAVA DURUMU / GECE-GÜNDÜZ                                          */
    /* ------------------------------------------------------------------ */
    updateEnv(dt) {
      const env = this.env;
      const cyc = this.time % 330;
      let dark = 0;
      if (cyc < 170) dark = 0;
      else if (cyc < 212) dark = (cyc - 170) / 42 * 0.84;
      else if (cyc < 282) dark = 0.84;
      else dark = Math.max(0, 0.84 * (1 - (cyc - 282) / 46));

      this.weatherClock -= dt;
      if (this.weatherClock <= 0) {
        this.weatherClock = 52 + Math.random() * 28;
        const pool = ['clear', 'clear', 'rain', 'fog', 'storm'];
        if (dark > 0.25) pool.push('snow');
        const k = pool[Math.floor(Math.random() * pool.length)];
        this.weatherKey = k;
        const labels = { clear: 'AÇIK', rain: 'YAĞMURLU', fog: 'SİSLİ', storm: 'FIRTINA', snow: 'KARLI' };
        this.weatherLabel = labels[k] || 'AÇIK';
        if (k !== 'clear') this.announce('HAVA DURUMU: ' + this.weatherLabel, 'blue-small', 1800);
      }
      const wt = this.weatherKey;
      const tRain = wt === 'rain' ? 0.72 : wt === 'storm' ? 1 : 0.05;
      const tFog = wt === 'fog' ? 0.85 : wt === 'rain' ? 0.15 : wt === 'storm' ? 0.32 : 0.03;
      const tSnow = wt === 'snow' ? 0.85 : 0;
      const k = 1 - Math.exp(-dt * 0.4);
      env.rain += (tRain - env.rain) * k;
      env.fog += (tFog - env.fog) * k;
      env.snow += (tSnow - env.snow) * k;
      env.dark = dark;
      env.flash = Math.max(0, (env.flash || 0) - dt * 2.4);
      if (wt === 'storm' && !this.over && Math.random() < dt * 0.085) {
        env.flash = 1;
        if (window.Audio) window.Audio.thunder();
      }
      env.detectMul = U.clamp(1 - Math.max(0, dark - 0.3) * 0.45 - env.fog * 0.2 - env.snow * 0.18, 0.5, 1);
      env.aimErrorMul = 1 + Math.max(0, dark - 0.3) * 0.6 + env.rain * 0.12 - (env.flash > 0.5 ? 0.2 : 0);
      env.label = (this.weatherLabel || 'AÇIK') + (dark > 0.45 ? ' · GECE' : dark > 0.2 ? ' · ALACAKARANLIK' : '');
      if (this.el.envLabel && this.el.envLabel.textContent !== env.label) this.el.envLabel.textContent = env.label;
    }

    /* Telsiz çağrıları ve zafer serisi */
    updateRadio(dt) {
      this.radioTimer -= dt;
      if (this.radioTimer > 0 || !this.player || !this.player.alive || this.over) return;
      this.radioTimer = 11 + Math.random() * 7;
      const p = this.player;
      if (p.hpRatio < 0.32) {
        if (window.Audio) window.Audio.radio('Komutan, aracın ağır hasarlı. Onarım için Q tuşuna bas.');
        return;
      }
      let near = null, nd = 1600;
      for (const v of this.vehicles) {
        if (!v.alive || v.team === p.team) continue;
        const d = U.dist(p.x, p.y, v.x, v.y);
        if (d < nd) { nd = d; near = v; }
      }
      if (near) {
        const ang = Math.atan2(near.y - p.y, near.x - p.x);
        let deg = (ang - p.angle) * 180 / Math.PI;
        deg = ((deg % 360) + 360) % 360;
        const clock = Math.round(deg / 30) || 12;
        const tn = near.type === 'ship' ? 'Düşman gemisi' : near.type === 'tank' ? 'Düşman tankı' :
          near.type === 'plane' ? 'Düşman uçağı' : near.type === 'heli' ? 'Düşman helikopteri' : 'Düşman piyadesi';
        if (window.Audio) window.Audio.radio(`${tn} saat ${clock} yönünde, ${Math.round(nd)} metre.`);
      } else {
        const ez = this.zones.find(z => z.owner === 'red');
        if (ez && window.Audio) window.Audio.radio(`${ez.id} bölgesi düşman elinde. Taarruz bekleniyor.`);
      }
    }

    onPlayerKill(v, kind) {
      this.playerStreak++;
      if (this.playerStreak > this.bestStreak) this.bestStreak = this.playerStreak;
      const s = this.playerStreak;
      if (s === 2) this.addDamageText(v.x, v.y - 34, 'İKİLİ AV!', '#ffd166', 18);
      if (s === 3 || s === 5 || s === 8 || s === 12) {
        const bonus = s * 40;
        this.player.score += bonus;
        this.player.repairCd = Math.max(0, this.player.repairCd - 8);
        this.player.boostCd = Math.max(0, this.player.boostCd - 6);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.player.maxHp * 0.08);
        this.announce(`${s} SERİ AV! +${bonus} SKOR · ONARIM HAZIR`, 'gold', 2200);
        if (window.Audio) window.Audio.streak(s);
        this.addDamageText(this.player.x, this.player.y - 44, `${s} SERİ!`, '#ffd166', 22);
      }
    }

    refreshPlayerHud(resetRespawnLabel) {
      const p = this.player;
      if (!p) return;
      if (this.el.hudName) this.el.hudName.textContent = p.def.name;
      if (this.el.hudClass) this.el.hudClass.textContent = p.def.model;
      const sec = p.activeSecondaryWeapon;
      if (this.el.secondaryLabel) {
        const sw = p.canSwitchWeapon ? ' ⇄' : '';
        this.el.secondaryLabel.textContent = sec ? (this.weaponKindLabel(sec.kind) + sw) : 'İKİNCİL';
      }
      if (this.el.secondaryWrap) this.el.secondaryWrap.style.display = sec ? '' : 'none';
      if (this.el.speedUnit) this.el.speedUnit.textContent = this.speedUnitFor(p);
      if (resetRespawnLabel !== false && this.el.respawnLabel) {
        this.el.respawnLabel.textContent = p.type === 'ship' ? 'GEMİNİ KAYBETTİN' : 'ARACINI KAYBETTİN';
      }
      if (this.el.moduleStrip) this.buildModuleStrip();
    }

    toggleWeaponMode() {
      const p = this.player;
      if (!p || !p.alive) return;
      if (!p.canSwitchWeapon) {
        this.announce('BU ARAÇTA DEĞİŞTİRİLECEK SİLAH YOK', 'blue-small', 1200);
        return;
      }
      p.toggleWeaponMode();
      this.refreshPlayerHud(false);
      const sec = p.activeSecondaryWeapon;
      this.announce('İKİNCİL SİLAH: ' + this.weaponKindLabel(sec ? sec.kind : ''), 'blue-small', 1200);
      if (window.Audio) window.Audio.click();
    }

    speedUnitFor(v) {
      if (v && v.type === 'ship') return 'kn';
      if (v && (v.type === 'tank' || v.type === 'infantry' || (!v && this.category === 'tanks'))) return 'km/s';
      if (v && (v.type === 'heli' || v.type === 'plane')) return 'kt';
      const cat = GameData.CATEGORIES[this.category];
      return cat ? cat.unit : 'kn';
    }

    speedDivFor(v) {
      if (v && v.type === 'ship') return 10;
      if (v && (v.type === 'tank' || v.type === 'infantry')) return 4;
      if (v && (v.type === 'heli' || v.type === 'plane')) return 12;
      const cat = GameData.CATEGORIES[this.category];
      return cat ? cat.speedDiv : 10;
    }

    /* Ağ üzerinden gelen gerçek oyuncular için uzaktan kumandalı araç */
    spawnRemotePlayers(base, defFor, mixed) {
      if (!this.netRoster || !this.netRoster.length) return;
      let ri = 0;
      for (const p of this.netRoster) {
        if (p.id === this.myNetId) continue;
        const off = (mixed ? 110 : 150) * (ri + 1);
        const v = new Vehicle(defFor, {
          team: 'blue', x: base.x - off, y: base.y + (mixed ? 40 : 30), angle: base.angle,
          name: p.name || 'OYUNCU', title: 'OYUNCU', skinId: 'std',
          statScale: 1, damageScale: 1, netId: p.id, remote: true
        });
        v.spawnX = base.x; v.spawnY = base.y;
        v.isRemoteHuman = true;
        this.vehicles.push(v);
        ri++;
      }
    }

    assignSquads() {
      const groups = {};
      for (const v of this.vehicles) {
        if (v.team !== 'blue' || v.isPlayer || v.remote) continue;
        if (v.squadId) {
          if (!groups[v.squadId]) groups[v.squadId] = [];
          groups[v.squadId].push(v);
        }
      }
      let curId = null, curCount = 0;
      for (const v of this.vehicles) {
        if (v.team !== 'blue' || v.isPlayer || v.remote || v.squadId) continue;
        if (!curId || curCount >= 4) {
          curId = 'T' + (++this.squadSeq);
          curCount = 0;
          groups[curId] = [];
        }
        v.squadId = curId;
        v.squadSlot = curCount;
        groups[curId].push(v);
        curCount++;
      }
      for (const id in groups) {
        const g = groups[id];
        const leader = g[0];
        for (let i = 0; i < g.length; i++) {
          g[i].squadId = id;
          if (g[i].squadSlot === undefined || g[i].squadSlot === null) g[i].squadSlot = i;
          g[i].squadLeader = leader;
        }
      }
    }

    setupTeams() {
      if (this.isGuest) {
        /* Misafir: araç listesi sunucudan gelen anlık görüntüyle doldurulur */
        const player = new Vehicle(this.playerDef, {
          team: 'blue', x: this.map.spawns.blue.x, y: this.map.spawns.blue.y,
          angle: this.map.spawns.blue.angle, isPlayer: true, name: this.playerName, title: 'KOMUTAN',
          skinId: this.skinId, damageScale: 1, statScale: 1, netId: null, remote: true
        });
        player.placeholder = true;
        this.player = player;
        this.vehicles.push(player);
        return;
      }
      const defs = GameData.getVehicles(this.category);
      const playerTier = this.def.tier;
      const spawnBlue = this.map.spawns.blue;
      const spawnRed = this.map.spawns.red;
      const names = U.shuffle(GameData.BOT_NAMES);
      let ni = 0;

      const nextName = () => {
        const n = names[ni % names.length] + (ni >= names.length ? ' II' : '');
        ni++;
        return n;
      };

      const buildBot = (def, team, x, y, angle, isEnemy) => {
        const statScale = U.rand(0.9, 1.04);
        const dmgScale = isEnemy ? this.diff.damage * U.rand(0.9, 1.06) : U.rand(0.85, 1.0);
        const skins = GameData.SKINS[def.category] || GameData.SKINS.ships;
        const v = new Vehicle(def, {
          team, x, y, angle, name: nextName(),
          title: U.pick(GameData.BOT_TITLES),
          skinId: U.pick(skins).id,
          statScale, damageScale: dmgScale
        });
        v.ai.aimError = this.diff.aimError;
        this.vehicles.push(v);
        return v;
      };

      if (this.mixed) {
        const player = new Vehicle(this.playerTankDef, {
          team: 'blue', x: spawnBlue.x, y: spawnBlue.y - 150, angle: spawnBlue.angle,
          isPlayer: true, name: this.playerName, title: 'KOMUTAN',
          skinId: this.skinId, damageScale: 1, statScale: 1
        });
        this.player = player;
        this.vehicles.push(player);
        this.spawnRemotePlayers(spawnBlue, this.playerTankDef, true);

        const tankDefs = GameData.getVehicles('tanks').filter(d => d.tier <= 2);
        const shipDefs = GameData.getVehicles('ships').filter(d => d.tier <= 2);
        const planeDefs = GameData.getVehicles('planes').filter(d => d.tier <= 2);

        /* Kıyıya tank kolonu (kama düzeni) */
        const spawnLandBot = (team, idx, count, isEnemy) => {
          const base = team === 'blue' ? spawnBlue : spawnRed;
          const def = tankDefs[idx % tankDefs.length];
          const dir = isEnemy ? -1 : 1;
          const row = Math.floor(idx / 2), col = (idx % 2) - 0.5;
          const v = buildBot(def, team,
            base.x + col * 95, base.y + dir * (70 + row * 78),
            base.angle, isEnemy);
          let placed = false;
          for (let i = 0; i < 24; i++) {
            const xx = base.x + U.rand(-240, 240);
            const yy = base.y + U.rand(-175, 175);
            if (this.canOccupy(v, xx, yy, 1)) { v.x = xx; v.y = yy; placed = true; break; }
          }
          if (!placed) { v.x = base.x; v.y = base.y; }
          v.spawnX = v.x; v.spawnY = v.y;
          return v;
        };
        const spawnShipBot = (team, idx, count, isEnemy) => {
          const base = team === 'blue' ? this.map.spawns.blueShip : this.map.spawns.redShip;
          const def = shipDefs[idx % shipDefs.length];
          const dir = team === 'blue' ? -1 : 1;
          const v = buildBot(def, team,
            base.x + (idx - (count - 1) / 2) * 85,
            base.y + (idx - (count - 1) / 2) * 150 * -dir,
            base.angle, isEnemy);
          let placed = false;
          for (let i = 0; i < 28; i++) {
            const xx = base.x + U.rand(-130, 130);
            const yy = base.y + U.rand(-260, 260);
            if (this.canOccupy(v, xx, yy, 1)) { v.x = xx; v.y = yy; placed = true; break; }
          }
          if (!placed) { v.x = base.x; v.y = base.y; }
          v.spawnX = v.x; v.spawnY = v.y;
          return v;
        };
        /* Hava filosu */
        const spawnPlaneBot = (team, idx, count, isEnemy) => {
          const base = team === 'blue' ? spawnBlue : spawnRed;
          const def = planeDefs[idx % planeDefs.length];
          const dir = isEnemy ? -1 : 1;
          const v = buildBot(def, team,
            base.x + (idx - (count - 1) / 2) * 75,
            base.y + dir * (210 + idx * 55),
            team === 'blue' ? -Math.PI / 2 : Math.PI / 2, isEnemy);
          v.spawnX = v.x; v.spawnY = v.y;
          return v;
        };

        /* Askeri üsten piyade bölüğü (tim düzeni) */
        const infList = GameData.getVehicles('infantry');
        this.infantryCap = 18;
        this.infantryCd = 6;
        this.spawnInfantrySquad = (team) => {
          const base = team === 'blue' ? this.map.bases[0] : this.map.bases[1];
          const angle = team === 'blue' ? -Math.PI / 2 : Math.PI / 2;
          const fx = Math.cos(angle), fy = Math.sin(angle);
          const px = -fy, py = fx;
          let squadId = null, leader = null;
          for (let i = 0; i < 4; i++) {
            const def = U.pick(infList);
            const row = Math.floor(i / 2), col = (i % 2) - 0.5;
            const x = base.spawn.x + fx * row * 26 + px * col * 34;
            const y = base.spawn.y + fy * row * 26 + py * col * 34;
            const v = buildBot(def, team, x, y, angle, team === 'red');
            let placed = false;
            for (let k = 0; k < 16; k++) {
              const xx = x + U.rand(-38, 38);
              const yy = y + U.rand(-38, 38);
              if (this.canOccupy(v, xx, yy, 1)) { v.x = xx; v.y = yy; placed = true; break; }
            }
            v.spawnX = v.x; v.spawnY = v.y;
            v.spawnBase = base;
            v.isInfantry = true;
            if (team === 'blue') {
              if (!squadId) { squadId = 'T' + (++this.squadSeq); leader = v; }
              v.squadId = squadId;
              v.squadSlot = i;
              v.squadLeader = leader;
            }
          }
        };

        const allyTanks = 4 + this.companies * 2;
        for (let i = 0; i < allyTanks; i++) spawnLandBot('blue', i, allyTanks, false);
        for (let i = 0; i < 4; i++) spawnShipBot('blue', i, 4, false);
        for (let i = 0; i < 3; i++) spawnPlaneBot('blue', i, 3, false);
        for (let i = 0; i < 8; i++) spawnLandBot('red', i, 8, true);
        for (let i = 0; i < 4; i++) spawnShipBot('red', i, 4, true);
        for (let i = 0; i < 3; i++) spawnPlaneBot('red', i, 3, true);
        for (let i = 0; i < 3; i++) this.spawnInfantrySquad('blue');
        for (let i = 0; i < 3; i++) this.spawnInfantrySquad('red');
        this.assignSquads();
        return;
      }

      const makeBot = (team, x, y, angle, isEnemy) => {
        const candidates = defs.filter(d => Math.abs(d.tier - playerTier) <= 1);
        const def = U.pick(candidates.length ? candidates : defs);
        return buildBot(def, team, x, y, angle, isEnemy);
      };

      const player = new Vehicle(this.playerDef, {
        team: 'blue', x: spawnBlue.x, y: spawnBlue.y - 80, angle: spawnBlue.angle,
        isPlayer: true, name: this.playerName, title: 'KOMUTAN',
        skinId: this.skinId, damageScale: 1, statScale: 1
      });
      this.player = player;
      this.vehicles.push(player);
      this.spawnRemotePlayers(spawnBlue, this.playerDef, false);

      const allyCount = Math.max(6, this.companies * 3);
      for (let i = 0; i < allyCount; i++) {
        const ox = (i - (allyCount - 1) / 2) * 165;
        makeBot('blue', spawnBlue.x + ox, spawnBlue.y + (i % 2 === 0 ? 60 : 150) + Math.floor(i / 2) * -40, spawnBlue.angle, false);
      }
      const enemyCount = 8;
      for (let i = 0; i < enemyCount; i++) {
        const ox = (i - (enemyCount - 1) / 2) * 150;
        makeBot('red', spawnRed.x + ox, spawnRed.y - (i % 2 === 0 ? 65 : 150) + Math.floor(i / 2) * 40, spawnRed.angle, true);
      }
      this.assignSquads();
    }

    /* ------------------------------------------------------------------ */
    /* AĞ: ana makine simülasyonu yürütür, misafirler anlık görüntü çizer   */
    /* ------------------------------------------------------------------ */
    setupNet() {
      const s = this.netSession;
      if (!s) return;
      this.net = s;
      if (this.isHostNet) {
        s.on('event', (m) => this.handleNetEvent(m));
        s.on('input', (m) => {
          if (!m || !m.id) return;
          const inp = m.input || {};
          this.remoteInputs[m.id] = {
            up: !!inp.up, down: !!inp.down, left: !!inp.left, right: !!inp.right,
            firePrimary: !!inp.firePrimary, fireSecondary: !!inp.fireSecondary,
            aimX: Number(inp.aimX), aimY: Number(inp.aimY)
          };
        });
        s.on('bye', (m) => {
          const v = this.vehicles.find(x => x.netId === m.id);
          if (v && v.alive) {
            v.remote = false;
            v.isRemoteHuman = false;
            v.ai.mode = 'cap';
            v.ai.think = 0;
          }
          s.removePeer(m.id);
          this.announce('BİR OYUNCU SAVAŞTAN AYRILDI', 'warn', 1700);
          if (window.GameUI) window.GameUI.updateNetPeersUI(s.roster());
        });
        this.matchCleanup.push(setTimeout(() => { this.announce('ÇOK OYUNCULU SAHA — ' + s.roster().length + ' OYUNCU', 'gold', 2000); }, 600));
      } else if (this.isGuest) {
        s.on('snapshot', (m) => { if (m && m.snap) this.netSnap = m.snap; });
        s.on('event', (m) => this.handleNetEvent(m));
        s.on('start', () => { /* yeniden başlatma isteği yok sayılır */ });
        s.on('bye', (m) => {
          const hostId = this.netRoster && this.netRoster[0] ? this.netRoster[0].id : null;
          if (m && m.id && hostId && m.id !== hostId) {
            this.announce('BİR OYUNCU SAVAŞTAN AYRILDI', 'warn', 1700);
            return;
          }
          this.announce('ODA SAHİBİ AYRILDI — SAVAŞ SONA ERDİ', 'red', 2400);
          if (!this.over) this.endMatch('red');
        });
      }
    }

    handleNetEvent(m) {
      if (!m || !m.event) return;
      if (m.event === 'feed') {
        this.addFeed(m.killer || '', m.victim || '', m.kind || 'gun', m.kt || 'blue', m.vt || 'red');
      } else if (m.event === 'announce') {
        this.announce(m.text || '', m.cls || 'blue-small', m.dur || 1800);
      } else if (m.event === 'end') {
        this.endMatch(m.winner || 'draw');
      } else if (m.event === 'boost') {
        if (this.player) this.player.useBoost();
      } else if (m.event === 'repair') {
        if (this.player) this.player.useRepair();
      } else if (m.event === 'respawn') {
        const v = this.vehicles.find(x => x.netId === m.id);
        if (v) { v.hp = v.maxHp; }
      } else if (m.event === 'fx') {
        this.spawnExplosion(m.x || 0, m.y || 0, m.size || 1, { water: !!m.water });
      } else if (m.event === 'ability') {
        const v = this.vehicles.find(x => x.netId === m.from);
        const lvl = 1;
        const x = Number(m.x) || 3000, y = Number(m.y) || 3000;
        if (m.ability === 'artillery') this.callArtillery(x, y, lvl);
        else if (m.ability === 'smoke') this.callSmoke(x, y, lvl);
        else if (m.ability === 'airstrike') this.callAirstrike(x, y, lvl);
        else if (m.ability === 'mine' && v) this.placeMine(v, lvl);
        else if (m.ability === 'drone') { this.droneTime = 16; if (window.Audio) window.Audio.ability('drone'); }
      }
    }

    buildSnapshot() {
      const r1 = (n) => Math.round(n * 10) / 10;
      const r3 = (n) => Math.round(n * 1000) / 1000;
      const vs = [];
      for (let i = 0; i < this.vehicles.length && i < 96; i++) {
        const v = this.vehicles[i];
        const human = v.isPlayer || v.remote || v.isRemoteHuman;
        vs.push([
          v.def.id, v.type, v.def.category || (v.type === 'tank' ? 'tanks' : v.type + 's'), v.team,
          v.name, v.skinId || 'std',
          r1(v.x), r1(v.y), r3(v.angle), r3(v.turretAngle), r1(v.turretAngle - v.angle),
          r3(v.hp / v.maxHp), v.alive ? 1 : 0,
          v.netId || '', human ? 1 : 0, Math.round(v.score), v.kills, v.deaths,
          r3(v.rudder || 0), r3(v.throttle || 0), v.speed || 0
        ]);
      }
      const ps = [];
      for (let i = 0; i < this.projectiles.length && i < 70; i++) {
        const p = this.projectiles[i];
        if (!p.alive) continue;
        ps.push([p.kind, r1(p.x), r1(p.y), r3(p.angle), p.team, p.size || 3.5, Math.round(p.age * 100) / 100]);
      }
      return {
        t: this.time, tl: this.timeLeft,
        tk: [Math.ceil(this.tickets.blue), Math.ceil(this.tickets.red)],
        z: this.zones.map(z => [Math.round(z.control * 10) / 10, z.owner === 'blue' ? 1 : z.owner === 'red' ? 2 : 0, z.contested ? 1 : 0]),
        v: vs, p: ps
      };
    }

    sendSnapshot() {
      if (!this.netSession || !this.isHostNet) return;
      this.netSession.send({ type: 'snapshot', snap: this.buildSnapshot() });
    }

    applySnapshot(snap) {
      if (!snap) return;
      this.time = snap.t;
      this.timeLeft = snap.tl;
      if (snap.tk) { this.tickets.blue = snap.tk[0]; this.tickets.red = snap.tk[1]; }
      if (snap.z) {
        for (let i = 0; i < this.zones.length && i < snap.z.length; i++) {
          const z = this.zones[i], s = snap.z[i];
          z.control = s[0];
          z.owner = s[1] === 1 ? 'blue' : s[1] === 2 ? 'red' : null;
          z.contested = !!s[2];
        }
      }
      const vs = snap.v || [];
      const old = this.vehicles;
      const next = [];
      for (let i = 0; i < vs.length; i++) {
        const e = vs[i];
        const netId = e[13] || '';
        let v = null;
        if (netId) {
          v = old.find(x => x.netId === netId) || null;
        } else {
          const cand = old[i];
          if (cand && !cand.placeholder && !cand.netId && cand.def.id === e[0] && cand.type === e[1] && cand.team === e[3]) v = cand;
        }
        const wasAlive = v ? (v.placeholder ? true : v.alive) : true;
        if (!v) {
          const base = GameData.getById(e[0]) || this.def;
          const def = Object.assign({}, base, { type: e[1], category: e[2] });
          v = new Vehicle(def, {
            team: e[3], x: e[6], y: e[7], angle: e[8], name: e[4], title: 'OYUNCU',
            skinId: e[5], statScale: 1, damageScale: 1, netId: netId || null, remote: true
          });
        }
        v.placeholder = false;
        v.netId = netId || null;
        v.remote = !!netId;
        v.isRemoteHuman = !!e[14];
        v.isPlayer = false;
        v.isBot = false;
        v.def = v.def || GameData.getById(e[0]) || this.def;
        v.x = e[6]; v.y = e[7]; v.angle = e[8]; v.turretAngle = v.angle + (e[10] || 0);
        v.hp = Math.max(0, Math.min(1, e[11])) * v.maxHp;
        v.alive = !!e[12];
        if (v.alive && !wasAlive) this.spawnSpawnBurst(v);
        if (!v.alive && wasAlive) this.spawnExplosion(v.x, v.y, v.type === 'ship' ? 1.8 : 1.1, {});
        v.score = e[15] || 0; v.kills = e[16] || 0; v.deaths = e[17] || 0;
        v.rudder = e[18] || 0; v.throttle = e[19] || 0; v.speed = e[20] || 0;
        v.hitFlash = 0;
        v.invuln = 0;
        next.push(v);
      }
      this.vehicles = next;
      if (this.player && vs.length) {
        const mine = next.find(v => v.netId && v.netId === this.myNetId);
        if (mine) { if (this.player !== mine) { this.player = mine; mine.isPlayer = true; } }
        else if (next.length) { this.player = next[0]; }
      }
      /* Mermiler: görsel kopyalar */
      const projs = [];
      if (snap.p) {
        const col = { blue: '#8fe3ff', red: '#ff9a7a' };
        for (const e of snap.p) {
          projs.push({
            kind: e[0], x: e[1], y: e[2], angle: e[3], team: e[4], size: e[5], age: e[6] || 0,
            color: col[e[4]] || '#ffd166', alive: true, owner: null
          });
        }
      }
      this.projectiles = projs;
    }

    guestUpdate(dt) {
      this.time += dt;
      this.updateMouseWorld();
      if (this.timeLeft > 0) this.timeLeft -= dt;
      /* Girdileri ana makineye gönder */
      this.netInputClock -= dt;
      if (this.netInputClock <= 0 && this.netSession) {
        this.netInputClock = 0.05;
        this.netSession.send({
          type: 'input', id: this.myNetId,
          input: {
            up: this.input.up, down: this.input.down, left: this.input.left, right: this.input.right,
            firePrimary: this.input.firePrimary, fireSecondary: this.input.fireSecondary,
            aimX: Math.round(this.mouseWorld.x), aimY: Math.round(this.mouseWorld.y)
          }
        });
      }
      if (this.netSnap) {
        this.applySnapshot(this.netSnap);
        this.netSnap = null;
      }
      this.updateEnv(dt);
      for (const p of this.particles) p.update(dt);
      if (this.particles.length) this.particles = this.particles.filter(p => !p.dead);
      for (const t of this.texts) { t.age += dt; t.y -= (t.rise || 34) * dt; }
      if (this.texts.length) this.texts = this.texts.filter(t => t.age < t.life);
      this.hurt = Math.max(0, this.hurt - dt * 0.8);
      this.shake = Math.max(0, this.shake - dt * 1.8);
      if (this.el.vignette) this.el.vignette.style.opacity = String(U.clamp(this.hurt * 0.8, 0, 0.85));
      this.updateCamera(dt);
      this.hudClock -= dt;
      if (this.hudClock <= 0) {
        this.hudClock = 0.1;
        this.updateHud();
        this.updateAbilityHud();
        this.updateCommanderHud();
        if (this.el.objective) {
          const txt = 'ÇOK OYUNCULU SAHA · ' + (this.netRoster ? this.netRoster.length : 2) + ' OYUNCU';
          if (this.el.objective.textContent !== txt && !this.mission) this.el.objective.textContent = txt;
        }
      }
      this.mapClock -= dt;
      if (this.mapClock <= 0) {
        this.mapClock = 0.22;
        if (this.el.minimap) Renderer.drawMinimap(this.el.minimap, this);
      }
      if (this.scoreboardVisible) this.updateScoreboard();
      if (this.over) { /* no-op */ }
    }

    snapCamera() {
      const target = this.player;
      this.camera.x = target.x;
      this.camera.y = target.y;
      this.camera.yaw = target.angle || 0;
      this.updateViewRect();
      Renderer.syncCamera(this, true);
    }

    toggleCameraMode() {
      this.cameraMode = this.cameraMode === 'combat' ? 'tactical' : 'combat';
      this.camera.targetZoom = this.cameraMode === 'combat' ? 1 : 0.62;
      this.camera.zoom = this.camera.targetZoom;
      if (this.player) this.camera.yaw = this.player.angle || 0;
      if (this.cameraMode !== 'combat' && document.pointerLockElement === this.canvas && document.exitPointerLock) {
        document.exitPointerLock();
      }
      Renderer.setFreelook(false);
      Renderer.resetFreelook();
      this.updateViewRect();
      Renderer.syncCamera(this, true);
      this.announce(this.cameraMode === 'combat' ? 'YAKIN TAKİP KAMERASI (Sağ tık / orta tık: bakış, V: FOV) — C: DEĞİŞTİR' : 'TAKTİK KAMERA (V: FOV) — C: DEĞİŞTİR', 'blue-small', 1800);
    }

    /* Orta fare tuşu: imleç kilidi (fare ile kamerayı sürekli döndür) */
    togglePointerLock() {
      if (this.over) return;
      if (this.cameraMode !== 'combat') {
        this.announce('KİLİTLİ KAMERA İÇİN YAKIN MODA GEÇ (C)', 'blue-small', 1400);
        return;
      }
      if (document.pointerLockElement === this.canvas) {
        if (document.exitPointerLock) document.exitPointerLock();
      } else if (this.canvas.requestPointerLock) {
        const p = this.canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      }
    }

    updateViewRect() {
      const z = this.camera.zoom;
      const w = this.cssW / z, h = this.cssH / z;
      this.viewRect = { x: this.camera.x - w / 2, y: this.camera.y - h / 2, w, h };
    }

    inView(x, y, margin) {
      const m = margin || 0;
      const vr = this.viewRect;
      return x > vr.x - m && x < vr.x + vr.w + m && y > vr.y - m && y < vr.y + vr.h + m;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.cssW = Math.max(320, rect.width || window.innerWidth);
      this.cssH = Math.max(240, rect.height || window.innerHeight);
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.updateViewRect();
      if (window.Renderer) Renderer.resize(this.cssW, this.cssH);
      if (this.input && this.input.mx === 0 && this.input.my === 0) {
        this.input.mx = this.cssW * 0.5;
        this.input.my = this.cssH * 0.42;
      }
    }

    screenToWorld(sx, sy) {
      if (!this.camera) return { x: 0, y: 0 };
      return Renderer.screenToWorld(this, sx, sy);
    }

    worldToScreen(x, y) {
      return {
        x: (x - this.camera.x) * this.camera.zoom + this.cssW / 2,
        y: (y - this.camera.y) * this.camera.zoom + this.cssH / 2
      };
    }

    bindEvents() {
      this._onKeyDown = (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) e.preventDefault();
        if (e.repeat) return;
        if (code === 'Escape') { this.togglePause(); return; }
        if (this.paused || this.over) return;
        if (code === 'KeyW' || code === 'ArrowUp') this.input.up = true;
        if (code === 'KeyS' || code === 'ArrowDown') this.input.down = true;
        if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
        if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
        if (code === 'Tab') { this.setScoreboard(true); }
        if (code === 'KeyQ') this.useRepair();
        if (code === 'KeyE') this.useBoost();
        if (code === 'KeyC') this.toggleCameraMode();
        if (code === 'KeyV') { Renderer.toggleFov(); this.announce(Renderer.getFovIndex() === 1 ? 'GENİŞ GÖRÜŞ (FOV)' : 'NORMAL GÖRÜŞ', 'blue-small', 1000); }
        if (code === 'KeyX') this.toggleWeaponMode();
        if (code === 'KeyF') this.interact();
        if (code === 'Digit1') this.useAbility('artillery');
        if (code === 'Digit2') this.useAbility('smoke');
        if (code === 'Digit3') this.useAbility('drone');
        if (code === 'Digit4') this.useAbility('airstrike');
        if (code === 'Digit5') this.useAbility('mine');
        if (code === 'KeyG') this.issueOrder('attack', this.mouseWorld);
        if (code === 'KeyH') this.issueOrder('hold', this.mouseWorld);
        if (code === 'KeyR') this.clearOrders();
      };
      this._onKeyUp = (e) => {
        const code = e.code;
        if (code === 'KeyW' || code === 'ArrowUp') this.input.up = false;
        if (code === 'KeyS' || code === 'ArrowDown') this.input.down = false;
        if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
        if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
        if (code === 'Tab') this.setScoreboard(false);
      };
      this._onMouseMove = (e) => {
        const r = this.canvas.getBoundingClientRect();
        const mx = e.clientX - r.left;
        const my = e.clientY - r.top;
        if (this.pointerLocked && this.cameraMode === 'combat') {
          // İmleç kilitli: fare hareketiyle kamerayı sürekli döndür (araç merkezde)
          Renderer.setFreelookOffset(e.movementX, e.movementY);
          this.input.mx = r.width * 0.5;
          this.input.my = r.height * 0.5;
          return;
        }
        if (this.input.freelook && this.cameraMode === 'combat') {
          const dx = mx - this.input.mx;
          const dy = my - this.input.my;
          Renderer.setFreelookOffset(dx, dy);
        }
        this.input.mx = mx;
        this.input.my = my;
      };
      this._onMouseDown = (e) => {
        if (this.paused || this.over) return;
        if (e.button === 1) { e.preventDefault(); this.togglePointerLock(); return; }
        if (e.button === 0) this.input.firePrimary = true;
        if (e.button === 2) {
          this.input.fireSecondary = true;
          if (!this.pointerLocked) {
            this.input.freelook = true;
            const r = this.canvas.getBoundingClientRect();
            this.input.mx = e.clientX - r.left;
            this.input.my = e.clientY - r.top;
            Renderer.setFreelook(true);
          }
        }
        if (window.Audio) window.Audio.ensure();
      };
      this._onMouseUp = (e) => {
        if (e.button === 0) this.input.firePrimary = false;
        if (e.button === 2) {
          this.input.fireSecondary = false;
          if (!this.pointerLocked) {
            this.input.freelook = false;
            Renderer.setFreelook(false);
            Renderer.resetFreelook();
          }
        }
      };
      this._onMouseLeave = () => { this.input.firePrimary = false; this.input.fireSecondary = false; };
      this._onContext = (e) => e.preventDefault();
      this._onAuxClick = (e) => { if (e.button === 1) e.preventDefault(); };
      this._onPointerLockChange = () => {
        this.pointerLocked = document.pointerLockElement === this.canvas;
        Renderer.setFreelook(this.pointerLocked);
        if (this.pointerLocked) {
          const r = this.canvas.getBoundingClientRect();
          this.input.mx = r.width * 0.5;
          this.input.my = r.height * 0.5;
        } else {
          Renderer.setFreelook(false);
        }
        this.announce(this.pointerLocked ? 'KAMERA KİLİTLİ — fare ile dön (orta tık: çık)' : 'KAMERA SERBEST', 'blue-small', 1200);
      };
      this._onWheel = (e) => {
        e.preventDefault();
        const limits = this.zoomLimits();
        this.camera.targetZoom = U.clamp(this.camera.targetZoom * (e.deltaY > 0 ? 0.92 : 1.08), limits[0], limits[1]);
      };
      this._onResize = () => this.resize();
      this._onBlur = () => { if (!this.over && !this.paused) this.setPaused(true); };
      this._onVisibility = () => { if (document.hidden && !this.over) this.setPaused(true); };

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      this.canvas.addEventListener('mousemove', this._onMouseMove);
      this.canvas.addEventListener('mousedown', this._onMouseDown);
      window.addEventListener('mouseup', this._onMouseUp);
      this.canvas.addEventListener('mouseleave', this._onMouseLeave);
      this.canvas.addEventListener('contextmenu', this._onContext);
      this.canvas.addEventListener('auxclick', this._onAuxClick);
      document.addEventListener('pointerlockchange', this._onPointerLockChange);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
      window.addEventListener('resize', this._onResize);
      window.addEventListener('blur', this._onBlur);
      document.addEventListener('visibilitychange', this._onVisibility);

      if (this.el.btnResume) this.el.btnResume.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.setPaused(false); });
      if (this.el.consRepair) this.el.consRepair.addEventListener('click', () => this.useRepair());
      if (this.el.consBoost) this.el.consBoost.addEventListener('click', () => this.useBoost());

      /* Komutan katmanı: mini haritaya sol tık = tim seç, çift tık/sağ tık = emir noktası */
      if (this.el.minimap) {
        this._onMapDown = (e) => {
          if (this.paused || this.over) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.button !== 0) return;
          const pt = this.minimapToWorld(e.clientX, e.clientY);
          if (!pt) return;
          const now = performance.now();
          if (this._lastMapClick && now - this._lastMapClick < 340 &&
              U.dist(pt.x, pt.y, this._lastMapClickPt.x, this._lastMapClickPt.y) < 400) {
            this.orderPoint = pt;
            this.issueOrder('attack', pt);
            this._lastMapClick = 0;
            return;
          }
          this._lastMapClick = now;
          this._lastMapClickPt = pt;
          this.selectSquadNear(pt.x, pt.y, 700);
        };
        this.el.minimap.addEventListener('mousedown', this._onMapDown);
      }
      const cmdPanel = this.el.cmdPanel || (this.el.cmdPanel = $('commanderPanel'));
      if (cmdPanel) {
        this._onCmdClick = (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('[data-order]') : null;
          if (!btn) return;
          e.stopPropagation();
          if (this.paused || this.over) return;
          if (btn.dataset.order === 'clear') this.clearOrders();
          else this.issueOrder(btn.dataset.order, this.mouseWorld);
        };
        cmdPanel.addEventListener('click', this._onCmdClick);
      }
      if (this.el.btnLeave) this.el.btnLeave.addEventListener('click', () => {
        if (window.Audio) window.Audio.click();
        this.leaveBattle();
      });
      if (this.el.pauseSound) {
        this.el.pauseSound.addEventListener('click', () => {
          const muted = !(window.Audio && window.Audio.muted);
          if (window.Audio) window.Audio.setMuted(muted);
          this.setPauseSoundLabel();
          if (window.GameUI) window.GameUI.save.sound = !muted;
          if (window.GameUI) window.GameUI.persist();
        });
        this.setPauseSoundLabel();
      }
    }

    setPauseSoundLabel() {
      if (!this.el.pauseSound) return;
      const muted = window.Audio && window.Audio.muted;
      this.el.pauseSound.textContent = muted ? 'SES: KAPALI' : 'SES: AÇIK';
    }

    togglePause() {
      if (this.over) return;
      this.setPaused(!this.paused);
    }

    setPaused(p) {
      if (this.over) return;
      this.paused = p;
      if (this.el.pause) this.el.pause.classList.toggle('hidden', !p);
      if (p) {
        this.input.up = this.input.down = this.input.left = this.input.right = false;
        this.input.firePrimary = this.input.fireSecondary = false;
        this.input.freelook = false;
        Renderer.setFreelook(false);
        Renderer.resetFreelook();
        if (this.el.interactPrompt) this.el.interactPrompt.classList.add('hidden');
      }
    }

    setScoreboard(show) {
      this.scoreboardVisible = show;
      if (!this.el.scoreboard) return;
      this.el.scoreboard.classList.toggle('hidden', !show);
      if (show) this.updateScoreboard();
    }

    useRepair() {
      if (!this.player.alive) return;
      if (this.player.useRepair()) {
        if (window.Audio) window.Audio.repair();
        this.spawnHeal(this.player);
        this.announce('ONARIM EKİBİ GÖREVE HAZIR', 'blue-small', 1500);
      }
    }

    useBoost() {
      if (!this.player.alive) return;
      if (this.player.useBoost()) {
        if (window.Audio) window.Audio.boost();
        this.announce('MAKİNE TAM GÜÇ', 'blue-small', 1400);
      }
    }

    /* ------------------------------------------------------------------ */
    /* KARMA MOD: iskelede tank ⇄ gemi, üste tank ⇄ piyade              */
    /* ------------------------------------------------------------------ */
    dockForPlayer() {
      if (!this.mixed || !this.player || !this.player.alive) return null;
      const p = this.player;
      const limit = p.type === 'ship' ? 170 : 135;
      let best = null, bestD = limit;
      for (const d of this.map.docks) {
        const point = p.type === 'ship' ? d.ship : d.land;
        const dist = U.dist(p.x, p.y, point.x, point.y);
        if (dist < bestD) { bestD = dist; best = d; }
      }
      return best;
    }

    baseForPlayer() {
      if (!this.mixed || !this.player || !this.player.alive) return null;
      const p = this.player;
      if (p.type === 'ship') return null;
      let best = null, bestD = 190;
      for (const b of this.map.bases) {
        if (b.team !== p.team) continue;
        const d = U.dist(p.x, p.y, b.x, b.y);
        if (d < bestD) { bestD = d; best = b; }
      }
      return best;
    }

    updateInteractPrompt() {
      if (!this.el.interactPrompt) return;
      const base = this.baseForPlayer();
      const dock = base ? null : this.dockForPlayer();
      this.nearBase = base;
      this.nearDock = dock;
      const show = (!!base || !!dock) && this.player.alive && !this.over && !this.paused;
      this.el.interactPrompt.classList.toggle('hidden', !show);
      if (show) {
        const label = this.el.interactPrompt.querySelector('span');
        let text = '';
        if (base) {
          const cur = this.player.type;
          const next = cur === 'tank' ? 'PİYADE' : cur === 'infantry' ? 'UÇAK' : 'TANK';
          text = next + ' OL';
        } else {
          text = this.player.type === 'ship' ? 'KARAYA ÇIK' : 'GEMİYE BİN';
        }
        if (label) label.textContent = text;
      }
    }

    interact() {
      if (!this.mixed || this.over || this.paused || !this.player.alive) return;
      const base = this.baseForPlayer();
      if (base) {
        const order = ['tank', 'infantry', 'plane'];
        const cur = this.player.type === 'infantry' ? 'infantry' : this.player.type === 'plane' ? 'plane' : 'tank';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        this.morphToForm(next);
        return;
      }
      const dock = this.dockForPlayer();
      if (!dock) return;
      if (this.player.type === 'ship') this.disembarkAt(dock);
      else this.boardShipAt(dock);
    }

    /* Üste form değişimi: tank → piyade → uçak → tank */
    morphToForm(form) {
      const p = this.player;
      let def = this.playerTankDef, msg = 'TANKA DÖNDÜN';
      if (form === 'infantry') { def = this.playerInfDef; msg = 'PİYADE OLDUN'; }
      else if (form === 'plane') { def = this.playerPlaneDef; msg = 'UÇAĞA BİNDİN'; }
      if (!def) return;
      p.morph(def, {
        x: p.x, y: p.y, angle: p.angle,
        skinId: this.skinId, keepHealth: true
      });
      this.afterPlayerMorph(msg + ' — F İLE SIRADAKİ FORMA GEÇ');
      if (window.Audio) window.Audio.boost();
    }

    morphToInfantry() { this.morphToForm('infantry'); }
    morphToTank() { this.morphToForm('tank'); }

    boardShipAt(dock) {
      const p = this.player;
      p.morph(this.playerShipDef, {
        x: dock.ship.x, y: dock.ship.y, angle: dock.shipAngle,
        skinId: this.skinId, keepHealth: true
      });
      this.afterPlayerMorph('GEMİYE BİNDİN — F İLE KARAYA ÇIKABİLİRSİN');
      if (window.Audio) window.Audio.boost();
    }

    disembarkAt(dock) {
      const p = this.player;
      const angle = dock.side === 'west' ? Math.PI : 0;
      p.morph(this.playerTankDef, {
        x: dock.land.x, y: dock.land.y, angle,
        skinId: this.skinId, keepHealth: true
      });
      this.afterPlayerMorph('KARAYA ÇIKTIN — F İLE TEKRAR GEMİYE BİN');
      if (window.Audio) window.Audio.click();
    }

    afterPlayerMorph(message) {
      this.refreshPlayerHud();
      this.snapCamera();
      this.updateInteractPrompt();
      this.announce(message, 'blue-small', 2200);
    }

    /* ------------------------------------------------------------------ */
    update(dt) {
      if (this.isGuest) { this.guestUpdate(dt); return; }
      this.time += dt;
      if (this.timeLeft > 0) this.timeLeft -= dt;

      this.updateMouseWorld();
      this.updateHover();

      if (this.isHostNet) {
        this.netClock -= dt;
        if (this.netClock <= 0) {
          this.netClock = 0.1;
          this.sendSnapshot();
        }
      }

      if (!this.isGuest && !this.isHostNet) {
        this.replayClock -= dt;
        if (this.replayClock <= 0) {
          this.replayClock = 0.55;
          this.recordReplayFrame();
        }
      }

      for (const v of this.vehicles) {
        if (v.alive) {
          v.updateTimers(dt);
          v.update(dt, this);
        } else if (!this.over) {
          v.respawnTimer -= dt;
          if (v.respawnTimer <= 0) this.respawnVehicle(v);
        }
      }

      for (const p of this.projectiles) p.update(dt, this);
      if (this.projectiles.length) this.projectiles = this.projectiles.filter(p => p.alive);

      for (const p of this.particles) p.update(dt);
      if (this.particles.length) this.particles = this.particles.filter(p => !p.dead);

      for (const t of this.texts) {
        t.age += dt;
        t.y -= (t.rise || 34) * dt;
      }
      if (this.texts.length) this.texts = this.texts.filter(t => t.age < t.life);

      for (const w of this.wrecks) {
        w.age += dt;
        if (w.age < 24 && Math.random() < dt * 4) {
          this.particles.push(new Particle({
            kind: 'smoke', x: w.x + U.rand(-w.def.length * 0.2, w.def.length * 0.2),
            y: w.y + U.rand(-w.def.width || -20, 20),
            vx: U.rand(-6, 6), vy: U.rand(-24, -8), life: 3.5,
            size: 16 + Math.random() * 14, grow: 25, color: '#1d2021', alpha: 0.4
          }));
        }
      }
      if (this.wrecks.length) this.wrecks = this.wrecks.filter(w => w.age < 42);

      this.updateZones(dt);
      this.updateTickets(dt);
      this.updateCamera(dt);
      this.updateEnv(dt);
      this.updateFocusTargets(dt);
      if (!this.isGuest) this.updateAbilitiesState(dt);
      this.updateRadio(dt);

      /* Dinamik müzik yoğunluğu: yakın çatışma ve kalan bilet */
      this.musicClock -= dt;
      if (this.musicClock <= 0 && window.Audio && window.Audio.setIntensity) {
        this.musicClock = 1.6;
        let near = 0;
        if (this.player && this.player.alive) {
          for (const v of this.vehicles) {
            if (!v.alive || v.team === this.player.team) continue;
            if (U.dist(v.x, v.y, this.player.x, this.player.y) < 1700) near++;
          }
        }
        const urgency = 1 - U.clamp(Math.min(this.tickets.blue, this.tickets.red) / 900, 0, 1);
        window.Audio.setIntensity(U.clamp(near / 14 + urgency * 0.35, 0, 1));
      }

      /* Askeri üslerden piyade bölüğü takviyesi */
      if (this.mixed && this.spawnInfantrySquad && !this.over) {
        this.infantryCd -= dt;
        if (this.infantryCd <= 0) {
          this.infantryCd = 9;
          for (const team of ['blue', 'red']) {
            let alive = 0;
            for (const v of this.vehicles) if (v.isInfantry && v.team === team && v.alive) alive++;
            if (alive <= this.infantryCap - 4) this.spawnInfantrySquad(team);
          }
        }
      }

      this.hurt = Math.max(0, this.hurt - dt * 0.8);
      this.shake = Math.max(0, this.shake - dt * 1.8);
      if (this.el.vignette) this.el.vignette.style.opacity = String(U.clamp(this.hurt * 0.8, 0, 0.85));

      this.hudClock -= dt;
      if (this.hudClock <= 0) {
        this.hudClock = 0.1;
        this.updateHud();
        this.updateInteractPrompt();
        this.updateAbilityHud();
        this.updateCommanderHud();
      }
      this.mapClock -= dt;
      if (this.mapClock <= 0) {
        this.mapClock = 0.22;
        if (this.el.minimap) Renderer.drawMinimap(this.el.minimap, this);
      }
      if (this.scoreboardVisible) this.updateScoreboard();

      if (!this.over) {
        if (this.mission && this.checkMission()) {
          /* görev tamamlandı, maç bitti */
        } else if (this.tickets.blue <= 0) this.endMatch('red');
        else if (this.tickets.red <= 0) this.endMatch('blue');
        else if (this.timeLeft <= 0) {
          let w;
          if (this.mission && this.mission.type !== 'survive') w = 'red';
          else w = this.tickets.blue > this.tickets.red ? 'blue' : this.tickets.red > this.tickets.blue ? 'red' : 'draw';
          this.endMatch(w);
        }
      }
    }

    recordReplayFrame() {
      if (this.replayFrames.length >= 1100) return;
      if (!this.replayMeta) {
        this.replayMeta = {
          mapMode: this.mode, width: this.map.width, height: this.map.height,
          zones: this.map.zones.map(z => ({ id: z.id, x: z.x, y: z.y, r: z.r })),
          vehicles: this.vehicles.map(v => ({
            defId: v.def.id, type: v.type, team: v.team, skinId: v.skinId || 'std',
            isPlayer: !!v.isPlayer, name: v.name
          }))
        };
      }
      const v = [];
      for (const x of this.vehicles) {
        v.push(
          Math.round(x.x / 10), Math.round(x.y / 10),
          Math.round(((x.angle % U.TAU) + U.TAU) % U.TAU / U.TAU * 256) & 255,
          Math.round(x.hp / x.maxHp * 100), x.alive ? 1 : 0, x.team === 'red' ? 1 : 0
        );
      }
      const z = this.zones.map(zz => [Math.round(zz.control), zz.owner === 'blue' ? 1 : zz.owner === 'red' ? 2 : 0]);
      this.replayFrames.push({
        t: Math.round(this.time * 10) / 10,
        tl: Math.round(this.timeLeft),
        tk: [Math.ceil(this.tickets.blue), Math.ceil(this.tickets.red)],
        z, v
      });
    }

    getReplayData() {
      if (!this.replayMeta || !this.replayFrames.length) return null;
      return {
        date: Date.now(),
        category: this.category,
        vehicle: this.def.name,
        victory: this.winner === 'blue',
        winner: this.winner,
        kind: this.mission ? ('GÖREV: ' + this.mission.name) : (this.isHostNet ? 'ÇOK OYUNCULU' : 'SAVAŞ'),
        meta: this.replayMeta,
        frames: this.replayFrames.slice()
      };
    }

    updateMouseWorld() {
      this.mouseWorld = this.screenToWorld(this.input.mx, this.input.my);
    }

    updateHover() {
      this.hoverTarget = null;
      const wx = this.mouseWorld.x, wy = this.mouseWorld.y;
      let best = null;
      let bestD = Infinity;
      for (const v of this.vehicles) {
        if (!v.alive || v.team === this.player.team) continue;
        const rr = v.def.hitRadius + 26 / this.camera.zoom;
        const d = U.dist2(wx, wy, v.x, v.y);
        if (d < rr * rr && d < bestD) { best = v; bestD = d; }
      }
      this.hoverTarget = best;
    }

    updateCamera(dt) {
      const target = this.player.alive ? this.player : (this.lastDeath || this.player);
      if (this.cameraMode === 'tactical') {
        const k = 1 - Math.exp(-dt * 4.2);
        this.camera.x = U.lerp(this.camera.x, target.x, k);
        this.camera.y = U.lerp(this.camera.y, target.y, k);
      } else {
        /* Yakın kamerada araç kilitli: dönüşler anında takip edilir. */
        this.camera.x = target.x;
        this.camera.y = target.y;
        this.camera.yaw = target.angle || 0;
      }
      this.camera.zoom = U.lerp(this.camera.zoom, this.camera.targetZoom, 1 - Math.exp(-dt * 8));
      this.updateViewRect();
      Renderer.syncCamera(this);
    }

    updateZones(dt) {
      for (const z of this.zones) {
        let blue = 0, red = 0;
        for (const v of this.vehicles) {
          if (!v.alive) continue;
          if (U.dist2(v.x, v.y, z.x, z.y) <= z.r * z.r) {
            if (v.team === 'blue') blue++;
            else red++;
          }
        }
        z.blueIn = blue; z.redIn = red;
        z.contested = blue > 0 && red > 0;
        const prevOwner = z.owner;
        if (blue > 0 && red === 0) {
          const rate = 7 + Math.min(3, blue) * 4;
          z.control = Math.min(100, z.control + rate * dt);
        } else if (red > 0 && blue === 0) {
          const rate = 7 + Math.min(3, red) * 4;
          z.control = Math.max(-100, z.control - rate * dt);
        }
        if (z.control >= 100) z.owner = 'blue';
        else if (z.control <= -100) z.owner = 'red';
        else z.owner = null;

        if (z.owner !== prevOwner) {
          if (z.owner) this.onZoneChange(z, prevOwner);
          else this.updateZoneOwnershipOnly();
        }
      }
    }

    updateZoneOwnershipOnly() {
      /* no announcement when neutral */
    }

    onZoneChange(z, prevOwner) {
      const owner = z.owner;
      if (!owner) return;
      const blue = owner === 'blue';
      this.announce(
        blue ? `${z.id} BÖLGESİ ELE GEÇİRİLDİ` : `${z.id} BÖLGESİ KAYBEDİLDİ`,
        blue ? 'gold' : 'red',
        2300
      );
      if (window.Audio) window.Audio.capture(owner);
      if (blue && this.player.alive) {
        if (U.dist2(this.player.x, this.player.y, z.x, z.y) <= z.r * z.r) {
          this.stats.captures++;
          this.player.captures++;
          this.player.score += 80;
          this.addDamageText(z.x, z.y - z.r * 0.35, 'BÖLGE ELE GEÇİRİLDİ +80', '#ffd166', 18);
        }
      }
      this.updateHudNow = true;
    }

    updateTickets(dt) {
      let blueZones = 0, redZones = 0;
      for (const z of this.zones) {
        if (z.owner === 'blue') blueZones++;
        else if (z.owner === 'red') redZones++;
      }
      this.tickets.red = Math.max(0, this.tickets.red - blueZones * 0.78 * dt);
      this.tickets.blue = Math.max(0, this.tickets.blue - redZones * 0.78 * dt);
    }

    /* ------------------------------------------------------------------ */
    canOccupy(v, x, y, scale) {
      const s = scale || 1;
      if (x < 100 || y < 100 || x > this.map.width - 100 || y > this.map.height - 100) return false;
      if (v.type === 'plane' || v.type === 'heli') return true;
      if (v.type === 'ship') {
        const pad = Math.max(12, v.def.hitRadius * 0.6 * s);
        return !this.map.nearLand(x, y, pad);
      }
      if (v.type === 'tank' || v.type === 'infantry') {
        if (this.map.isWaterAt(x, y)) return false;
        const pad = v.def.hitRadius * 0.35 * s;
        for (const b of this.map.buildings) {
          if (b.destroyed) continue;
          if (U.dist2(x, y, b.x, b.y) < Math.pow(b.r + pad, 2)) return false;
        }
        return true;
      }
      return true;
    }

    pathCrossesWater(x1, y1, x2, y2) {
      const d = U.dist(x1, y1, x2, y2);
      const steps = Math.max(2, Math.ceil(d / 34));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (this.map.isWaterAt(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return true;
      }
      return false;
    }

    /* Tank botları için köprü üzerinden hedefe yönlendirir. */
    groundRoute(v, tx, ty) {
      if (!this.mixed || (v.type !== 'tank' && v.type !== 'infantry')) return { x: tx, y: ty };
      if (!this.pathCrossesWater(v.x, v.y, tx, ty)) return { x: tx, y: ty };
      let best = null, bestScore = Infinity;
      for (const b of this.map.bridges) {
        const dir = tx >= b.x ? 1 : -1;
        let ex = b.x + dir * (b.w * 0.5 + 95);
        for (let i = 0; i < 8 && this.map.isWaterAt(ex, b.y); i++) ex += dir * 42;
        const score = U.dist(v.x, v.y, b.x, b.y) + U.dist(ex, b.y, tx, ty);
        if (score < bestScore) {
          bestScore = score;
          best = { x: ex, y: b.y };
        }
      }
      return best || { x: tx, y: ty };
    }

    /* Gemi botları için kıyıya en yakın güvenli su noktası. */
    mixedShipWaypoint(v, target) {
      let best = null, bestScore = Infinity;
      const goal = target || v;
      for (let r = 150; r <= 1050; r += 75) {
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * U.TAU;
          const x = goal.x + Math.cos(a) * r;
          const y = goal.y + Math.sin(a) * r;
          if (x < 120 || y < 120 || x > this.map.width - 120 || y > this.map.height - 120) continue;
          if (!this.map.isWaterAt(x, y) || this.map.nearLand(x, y, 34)) continue;
          const score = r * 1.25 + U.dist(v.x, v.y, x, y) * 0.4;
          if (score < bestScore) {
            bestScore = score;
            best = { x, y };
          }
        }
        if (best && r > 500) break;
      }
      if (best) return best;
      const base = v.team === 'blue' ? this.map.spawns.blueShip : this.map.spawns.redShip;
      return { x: base.x, y: base.y };
    }

    moveEntity(v, dx, dy) {
      if (this.canOccupy(v, v.x + dx, v.y + dy, 1)) {
        v.x += dx; v.y += dy;
        return true;
      }
      if (this.canOccupy(v, v.x + dx, v.y, 1)) {
        v.x += dx;
        v.speed *= 0.55;
        return true;
      }
      if (this.canOccupy(v, v.x, v.y + dy, 1)) {
        v.y += dy;
        v.speed *= 0.55;
        return true;
      }
      v.speed *= 0.4;
      return false;
    }

    respawnVehicle(v) {
      let base = this.map.spawns[v.team];
      let angle = base.angle;
      if (this.mixed && v.type === 'ship') {
        base = v.team === 'blue' ? this.map.spawns.blueShip : this.map.spawns.redShip;
        angle = base.angle;
      } else if (this.mixed && v.type === 'infantry' && this.map.bases) {
        const b = this.map.bases.find(x => x.team === v.team);
        if (b) {
          base = b.spawn;
          angle = v.team === 'blue' ? -Math.PI / 2 : Math.PI / 2;
        }
      }
      let x = base.x, y = base.y;
      const sx = v.type === 'infantry' ? 110 : 280;
      const sy = v.type === 'infantry' ? 90 : 160;
      for (let i = 0; i < 30; i++) {
        const xx = base.x + U.rand(-sx, sx);
        const yy = base.y + U.rand(-sy, sy);
        if (this.canOccupy(v, xx, yy, 1)) { x = xx; y = yy; break; }
      }
      v.resetRespawn(x, y, angle);
      this.spawnSpawnBurst(v);
      if (v.isPlayer) {
        this.camera.x = x;
        this.camera.y = y;
        this.el.respawn.classList.add('hidden');
        this.announce('YENİDEN GÖREVE DÖNDÜN', 'blue-small', 1600);
      }
    }

    /* ------------------------------------------------------------------ */
    playShot(kind, v) {
      if (!window.Audio) return;
      const d = U.dist(v.x, v.y, this.player.x, this.player.y);
      const prox = v.isPlayer ? 1 : U.clamp(1 - d / 3000, 0.05, 0.8);
      window.Audio.shot(kind === 'torpedo' || kind === 'bomb' || kind === 'rocket' ? kind : kind === 'mg' ? 'mg' : 'gun', prox);
    }

    spawnMuzzle(x, y, angle, color, scale) {
      const s = scale || 1;
      this.particles.push(new Particle({
        kind: 'flash', x, y, vx: Math.cos(angle) * 40, vy: Math.sin(angle) * 40,
        life: 0.14, size: 12 * s, grow: 8, color: color || '#ffd27a', alpha: 0.9
      }));
      for (let i = 0; i < 3; i++) {
        this.particles.push(new Particle({
          kind: 'spark', x, y, vx: Math.cos(angle + U.rand(-0.4, 0.4)) * U.rand(50, 180),
          vy: Math.sin(angle + U.rand(-0.4, 0.4)) * U.rand(50, 180),
          life: 0.3 + Math.random() * 0.25, size: 2, color: '#ffe6a8', alpha: 0.9
        }));
      }
    }

    spawnSplash(x, y, size) {
      const s = size || 1;
      this.particles.push(new Particle({
        kind: 'ring', x, y, life: 0.7, size: 8 * s, grow: 54 * s, color: '#b7e9f5', alpha: 0.55
      }));
      for (let i = 0; i < 7; i++) {
        this.particles.push(new Particle({
          kind: 'splash', x, y, vx: U.rand(-50, 50) * s, vy: U.rand(-90, -25) * s,
          gravity: 190, life: 0.5 + Math.random() * 0.4, size: U.rand(2, 5) * s,
          color: '#c9f0fa', alpha: 0.85
        }));
      }
    }

    spawnExplosion(x, y, size, opts) {
      opts = opts || {};
      const s = size || 1;
      this.particles.push(new Particle({
        kind: 'ring', x, y, life: 0.55, size: 10 * s, grow: 120 * s, color: opts.color || '#ffb35c', alpha: 0.7
      }));
      for (let i = 0; i < 7; i++) {
        this.particles.push(new Particle({
          kind: 'fire', x: x + U.rand(-14, 14) * s, y: y + U.rand(-14, 14) * s,
          vx: U.rand(-40, 40) * s, vy: U.rand(-55, 10) * s,
          life: 0.4 + Math.random() * 0.4, size: (10 + Math.random() * 16) * s,
          grow: 16 * s, color: i % 2 ? '#ffb347' : '#ff7a30', alpha: 0.9
        }));
      }
      for (let i = 0; i < 5; i++) {
        this.particles.push(new Particle({
          kind: 'smoke', x: x + U.rand(-20, 20) * s, y: y + U.rand(-20, 20) * s,
          vx: U.rand(-20, 20), vy: U.rand(-38, -8), life: 1.8 + Math.random() * 1.2,
          size: 14 * s, grow: 26 * s, color: '#363b3c', alpha: 0.45
        }));
      }
      for (let i = 0; i < 8; i++) {
        this.particles.push(new Particle({
          kind: 'spark', x, y, vx: U.rand(-190, 190) * s, vy: U.rand(-190, 190) * s,
          life: 0.35 + Math.random() * 0.5, size: 2.2,
          color: '#ffd27a', alpha: 0.9
        }));
      }
      if (opts.water) this.spawnSplash(x, y, s * 1.4);
      const d = U.dist(x, y, this.player.x, this.player.y);
      if (d < 900) this.shake = Math.max(this.shake, (1 - d / 900) * 0.5 * s);
      if (window.Audio) window.Audio.explosion(s * 0.9, U.clamp(1 - d / 2700, 0.05, 1));
    }

    spawnDebris(x, y, angle, color, count, power) {
      for (let i = 0; i < count; i++) {
        const a = angle + U.rand(-1.1, 1.1);
        const sp = U.rand(40, 190) * (power || 1);
        this.particles.push(new Particle({
          kind: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 1.1 + Math.random() * 1.2, size: U.rand(5, 13),
          rot: U.rand(0, U.TAU), vr: U.rand(-5, 5), points: 3 + Math.floor(Math.random() * 3),
          color: color || '#3b3b36', alpha: 1, drag: 0.97, gravity: 24
        }));
      }
    }

    spawnHeal(v) {
      for (let i = 0; i < 12; i++) {
        this.particles.push(new Particle({
          kind: 'flash', x: v.x + U.rand(-v.def.length * 0.3, v.def.length * 0.3),
          y: v.y + U.rand(-18, 18), vx: U.rand(-10, 10), vy: U.rand(-30, -8),
          life: 0.8 + Math.random() * 0.6, size: 3, grow: 1, color: '#7dffa4', alpha: 0.8
        }));
      }
    }

    spawnSpawnBurst(v) {
      for (let i = 0; i < 16; i++) {
        this.particles.push(new Particle({
          kind: 'ring', x: v.x, y: v.y, life: 0.6, size: 8, grow: 90,
          color: v.team === 'blue' ? '#57c7ff' : '#ff6f6f', alpha: 0.5
        }));
      }
    }

    addDamageText(x, y, text, color, size) {
      this.texts.push({
        x, y, text, color: color || '#ffd166', size: size || 16,
        age: 0, life: 1.15, rise: 42
      });
      if (this.texts.length > 60) this.texts.shift();
    }

    /* ------------------------------------------------------------------ */
    projectileImpact(p, x, y, ground, target) {
      if (!p || !p.alive && p.hitDone) return;
      p.hitDone = true;
      const owner = p.owner;
      const isAoe = p.kind === 'bomb' || p.kind === 'rocket' || (p.aoe > 0 && p.kind !== 'torpedo');
      const water = this.map.isWaterAt(x, y);

      if (isAoe) {
        this.explodeArea(x, y, p.aoe || 80, p.damage, p.team, owner, p.kind, p);
        return;
      }

      if (target) {
        const crit = Math.random() < (p.kind === 'torpedo' ? 0.3 : p.kind === 'mg' ? 0.05 : 0.14);
        target.takeDamage(p.damage, owner, this, {
          px: x, py: y, crit, kind: p.kind,
          moduleChance: p.kind === 'torpedo' ? 0.45 : undefined
        });
        if (owner && owner.isPlayer) {
          this.stats.hits++;
          this.addDamageText(x, y - 12, crit ? 'KRİTİK' : 'İSABET', crit ? '#ffe28a' : '#d7f6ff', 13);
        }
        if (water) this.spawnSplash(x, y, 0.8);
        else this.spawnExplosion(x, y, p.kind === 'torpedo' ? 1.5 : 0.55, { water });
        if (p.kind === 'torpedo') {
          if (window.Audio) window.Audio.torpedoHit();
          this.shake = Math.max(this.shake, 0.65);
        } else if (owner && owner.isPlayer && window.Audio) {
          window.Audio.hit();
        }
      } else {
        if (water) {
          this.spawnSplash(x, y, p.kind === 'torpedo' ? 1.5 : 0.9);
          if (window.Audio) window.Audio.splash(U.clamp(1 - U.dist(x, y, this.player.x, this.player.y) / 2400, 0.05, 1));
        } else {
          const b = this.map.buildingAt(x, y);
          this.spawnExplosion(x, y, p.kind === 'torpedo' ? 1.2 : 0.5, {});
          if (b) {
            this.spawnDebris(x, y, p.angle, '#6b6354', 5, 0.8);
            if (!b.destroyed) {
              b.hp -= p.damage;
              if (b.hp <= 0) this.destroyBuilding(b, owner);
            }
          }
        }
      }
    }

    explodeArea(x, y, radius, damage, team, owner, kind, projectile) {
      this.spawnExplosion(x, y, kind === 'bomb' ? 1.7 : 1.0, { water: this.map.isWaterAt(x, y) });
      if (kind === 'bomb' && this.map.isWaterAt(x, y)) this.spawnSplash(x, y, 2.2);
      this.spawnDebris(x, y, U.rand(0, U.TAU), '#3f413b', 6, 1.2);
      for (const v of this.vehicles) {
        if (!v.alive || v.team === team) continue;
        const d = U.dist(x, y, v.x, v.y);
        const rr = radius + v.def.hitRadius;
        if (d > rr) continue;
        const falloff = 1 - U.clamp(d / rr, 0, 1) * 0.55;
        v.takeDamage(damage * falloff, owner, this, {
          px: v.x, py: v.y, kind, crit: false, moduleChance: kind === 'bomb' ? 0.35 : 0.2
        });
        if (owner && owner.isPlayer) this.stats.hits++;
      }
      if (radius > 70) this.damageBuildingsAt(x, y, radius, damage * 0.85, owner);
    }

    /* ------------------------------------------------------------------ */
    killVehicle(v, attacker, opts) {
      if (!v.alive || this.over) {
        v.alive = false;
        return;
      }
      opts = opts || {};
      v.alive = false;
      v.deaths++;
      v.speed = 0;
      v.respawnTimer = (v.isPlayer || v.remote || v.isRemoteHuman) ? 8 : 11;
      v.deadAt = this.time;

      this.wrecks.push({
        def: v.def, type: v.type, x: v.x, y: v.y, angle: v.angle,
        skin: v.skin, team: v.team, age: 0, seed: U.rand(0, 10)
      });
      if (this.wrecks.length > 18) this.wrecks.shift();

      this.spawnExplosion(v.x, v.y, v.type === 'ship' ? 1.8 : 1.1, {});
      const debrisColor = v.type === 'tank' ? '#3a3c2c' : v.type === 'ship' ? '#40454a' : '#3a4044';
      this.spawnDebris(v.x, v.y, v.angle, debrisColor, v.type === 'ship' ? 20 : 12, v.type === 'ship' ? 1.8 : 1.1);
      if (v.type === 'ship') {
        for (let i = 0; i < 8; i++) {
          this.particles.push(new Particle({
            kind: 'oil', x: v.x + U.rand(-40, 40), y: v.y + U.rand(-30, 30),
            life: 4 + Math.random() * 3, size: U.rand(14, 28), grow: 10,
            color: '#0a0d0d', alpha: 0.35, rot: U.rand(0, U.TAU)
          }));
        }
      }

      const ticketLoss = v.type === 'infantry' ? 3 : 13;
      this.tickets[v.team] = Math.max(0, this.tickets[v.team] - ticketLoss);
      if (attacker && attacker !== v) {
        attacker.kills++;
        attacker.score += 120;
        if (attacker.isPlayer) {
          this.stats.kills++;
          if (window.Audio) window.Audio.kill();
          this.onPlayerKill(v, opts.kind);
        }
      }
      if (v.isPlayer) {
        this.stats.deaths++;
        this.lastDeath = { x: v.x, y: v.y };
        this.hurt = 0.85;
        if (window.Audio) window.Audio.death();
        this.announce('ARACIN YOK EDİLDİ', 'red', 2200);
        this.el.respawn.classList.remove('hidden');
      }

      const kn = attacker ? attacker.name : 'BÖLGE';
      this.addFeed(kn, v.name, opts.kind || 'patlama', attacker ? attacker.team : 'blue', v.team);
      if (this.isHostNet && this.netSession) {
        this.netSession.send({ type: 'event', event: 'feed', killer: kn, victim: v.name, kind: opts.kind || 'gun', kt: attacker ? attacker.team : 'blue', vt: v.team });
        if (v.remote) this.netSession.send({ type: 'event', event: 'announce', text: 'ARACIN YOK EDİLDİ', cls: 'red', dur: 2000 });
      }
    }

    addFeed(killer, victim, kind, killerTeam, victimTeam) {
      if (!this.el.killFeed) return;
      const row = document.createElement('div');
      row.className = 'feed-row';
      const k = document.createElement('span');
      k.className = 'kf-name ' + killerTeam;
      k.textContent = killer;
      const w = document.createElement('span');
      w.className = 'kf-weapon';
      w.textContent = kind === 'torpedo' ? '⚓' : kind === 'bomb' ? '✹' : kind === 'rocket' ? '➤' : '✜';
      const v = document.createElement('span');
      v.className = 'kf-name ' + victimTeam;
      v.textContent = victim;
      row.appendChild(k); row.appendChild(w); row.appendChild(v);
      this.el.killFeed.appendChild(row);
      while (this.el.killFeed.children.length > 5) this.el.killFeed.firstChild.remove();
      const timer = setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 350); }, 6500);
      this.matchCleanup.push(timer);
    }

    announce(text, cls, duration) {
      if (!this.el.announce) return;
      const a = this.el.announce;
      a.textContent = text;
      a.className = 'announce show ' + (cls || '');
      clearTimeout(this._announceTimer);
      this._announceTimer = setTimeout(() => {
        a.className = 'announce ' + (cls || '');
      }, duration || 2100);
      this.matchCleanup.push(this._announceTimer);
    }

    /* ------------------------------------------------------------------ */
    onModuleBroken(v, module, px, py, kind) {
      const color = module.id === 'engine' ? '#ff9c5b' : module.id === 'weapon' ? '#ffd166' : '#9fd9ff';
      this.spawnDebris(px || v.x, py || v.y, v.angle, '#3a3d3b', 6, 0.9);
      this.particles.push(new Particle({
        kind: 'ring', x: px || v.x, y: py || v.y, life: 0.45, size: 5, grow: 60,
        color, alpha: 0.65
      }));
      if (v.isPlayer) {
        const map = {
          engine: 'MOTOR ARIZASI — HIZ DÜŞTÜ',
          steering: 'DÜMEN ARIZASI — MANEVRA DÜŞTÜ',
          weapon: 'BATARYA ARIZASI — ATEŞ DURDU',
          magazine: 'CEPHANE HASARI — YENİDEN DOLDURMA YAVAŞ'
        };
        this.announce(map[module.id] || 'MODÜL HASARI', 'warn', 2100);
        this.hurt = Math.max(this.hurt, 0.5);
        this.shake = Math.max(this.shake, 0.4);
        if (window.Audio) window.Audio.warn();
      }
      this.addDamageText(v.x, v.y - 24, module.name + ' ARIZASI', color, 13);
      if (module.id === 'engine' || module.id === 'magazine') {
        for (let i = 0; i < 4; i++) {
          this.particles.push(new Particle({
            kind: 'smoke', x: v.x, y: v.y, vx: U.rand(-30, 30), vy: U.rand(-40, -10),
            life: 1.6, size: 12, grow: 30, color: '#1f2222', alpha: 0.5
          }));
        }
      }
    }

    /* ------------------------------------------------------------------ */
    updateHud() {
      const p = this.player;
      if (!p) return;
      if (this.el.blueTickets) this.el.blueTickets.textContent = Math.ceil(this.tickets.blue);
      if (this.el.redTickets) this.el.redTickets.textContent = Math.ceil(this.tickets.red);
      if (this.el.blueTicketBar) this.el.blueTicketBar.style.width = U.clamp(this.tickets.blue / START_TICKETS * 100, 0, 100) + '%';
      if (this.el.redTicketBar) this.el.redTicketBar.style.width = U.clamp(this.tickets.red / START_TICKETS * 100, 0, 100) + '%';
      if (this.el.clock) this.el.clock.textContent = U.formatTime(this.timeLeft);

      for (const z of this.zones) {
        const el = this.zoneEls && this.zoneEls[z.id];
        if (!el) continue;
        el.className = 'cap-chip ' + (z.contested ? 'contested' : z.owner || 'neutral');
        const bar = el.querySelector('.chip-bar i');
        if (bar) {
          bar.style.width = U.clamp(Math.abs(z.control), 0, 100) + '%';
          bar.style.background = z.control > 0 ? '#4ab7ff' : z.control < 0 ? '#ff5d5d' : 'rgba(200,220,230,0.4)';
        }
      }

      if (this.el.hpBar) this.el.hpBar.style.width = U.clamp(p.hp / p.maxHp * 100, 0, 100) + '%';
      if (this.el.hpText) this.el.hpText.textContent = Math.round(U.clamp(p.hp / p.maxHp * 100, 0, 100)) + '%';
      if (this.el.speed) this.el.speed.textContent = Math.round(Math.abs(p.speed) / this.speedDivFor(p));
      if (this.el.speedUnit) this.el.speedUnit.textContent = this.speedUnitFor(p);
      if (this.el.armor) this.el.armor.textContent = '%' + Math.round(p.def.armor * 100);
      if (this.el.score) this.el.score.textContent = p.score;
      if (this.el.hudHpBar) this.el.hudHpBar.classList.toggle('critical', p.hp / p.maxHp < 0.3);

      const prim = p.primary;
      if (this.el.reloadPrimary && prim) {
        const rr = prim.reload * p.reloadMultiplier;
        const pr = p.primaryTimer <= 0 ? 1 : 1 - U.clamp(p.primaryTimer / rr, 0, 1);
        this.el.reloadPrimary.style.width = (pr * 100) + '%';
      }
      const sec = p.activeSecondaryWeapon;
      if (this.el.reloadSecondary && sec) {
        const rr = sec.reload * p.reloadMultiplier;
        const isLight = p.weaponMode === 'light' && p.hasLight;
        const t = isLight ? p.autoTimer : p.secondaryTimer;
        const pr = t <= 0 ? 1 : 1 - U.clamp(t / rr, 0, 1);
        this.el.reloadSecondary.style.width = (pr * 100) + '%';
      }

      const setCd = (el, cdEl, cd, max) => {
        if (!el) return;
        el.classList.toggle('cooling', cd > 0);
        if (cdEl) {
          cdEl.style.height = U.clamp(cd / max * 100, 0, 100) + '%';
          cdEl.textContent = cd > 0 ? Math.ceil(cd) : '';
        }
      };
      setCd(this.el.consRepair, this.el.cdRepair, p.repairCd, 52);
      setCd(this.el.consBoost, this.el.cdBoost, p.boostCd, 26);

      if (this.moduleEls) {
        for (const m of p.moduleList) {
          const el = this.moduleEls[m.id];
          if (!el) continue;
          el.className = 'module-chip ' + (m.broken ? 'broken' : m.ratio < 0.5 ? 'damaged' : 'good');
          const bar = el.querySelector('i');
          if (bar) bar.style.width = (m.broken ? 0 : m.ratio * 100) + '%';
        }
      }

      if (this.el.respawn) {
        const show = !p.alive && !this.over;
        this.el.respawn.classList.toggle('hidden', !show);
        if (show && this.el.respawnTimer) this.el.respawnTimer.textContent = Math.ceil(Math.max(0, p.respawnTimer));
      }
      if (this.el.vignette) this.el.vignette.style.opacity = String(U.clamp(this.hurt * 0.8, 0, 0.85));
    }

    updateScoreboard() {
      if (!this.el.scoreboardContent) return;
      const el = this.el.scoreboardContent;
      el.innerHTML = '';
      const makeTeam = (team) => {
        const wrap = document.createElement('div');
        wrap.className = 'sb-team ' + team;
        const head = document.createElement('h4');
        head.innerHTML = `<span>${team === 'blue' ? 'MAVİ TAKIM' : 'KIRMIZI TAKIM'}</span><b>${Math.ceil(this.tickets[team])}</b>`;
        wrap.appendChild(head);
        const rows = this.vehicles.filter(v => v.team === team).sort((a, b) => b.score - a.score);
        for (const v of rows) {
          const row = document.createElement('div');
          row.className = 'sb-row' + (v.isPlayer ? ' me' : '') + (v.alive ? '' : ' dead');
          row.innerHTML = `
            <span class="sb-name">${v.isPlayer ? 'KOMUTAN' : v.name}</span>
            <span class="sb-vehicle">${v.def.name}</span>
            <span>${v.kills}</span><span>${v.deaths}</span><span>${Math.round(v.damageDealt)}</span><span>${v.score}</span>`;
          wrap.appendChild(row);
        }
        return wrap;
      };
      el.appendChild(makeTeam('blue'));
      el.appendChild(makeTeam('red'));
    }

    /* ------------------------------------------------------------------ */
    endMatch(winner) {
      if (this.over) return;
      this.over = true;
      this.winner = winner;
      this.endDelay = 1.9;
      this.input.firePrimary = this.input.fireSecondary = false;
      this.input.up = this.input.down = this.input.left = this.input.right = false;
      if (this.el.respawn) this.el.respawn.classList.add('hidden');
      if (this.el.hint) this.el.hint.classList.add('dim');
      const win = winner === 'blue';
      const draw = winner === 'draw';
      this.announce(draw ? 'BERABERE' : win ? 'ZAFER' : 'MAĞLUBİYET', win ? 'gold match-end' : draw ? 'warn match-end' : 'red match-end', 1900);
      if (window.Audio) {
        if (win) window.Audio.victory();
        else if (!draw) window.Audio.defeat();
        else window.Audio.warn();
      }
      this.el.scoreboard.classList.add('hidden');
      if (window.Audio && window.Audio.stopRadio) window.Audio.stopRadio();
      if (this.isHostNet && this.netSession) {
        this.netSession.send({ type: 'event', event: 'end', winner: winner });
      }
    }

    getSummary() {
      const acc = this.stats.shots > 0 ? this.stats.hits / this.stats.shots : 0;
      return {
        winner: this.winner,
        victory: this.winner === 'blue',
        draw: this.winner === 'draw',
        kills: this.stats.kills,
        deaths: this.stats.deaths,
        damage: Math.round(this.stats.damage),
        captures: this.stats.captures,
        shots: this.stats.shots,
        hits: this.stats.hits,
        accuracy: acc,
        score: this.player.score,
        duration: MATCH_TIME - this.timeLeft,
        category: this.category,
        vehicleName: this.def.name,
        vehicleFull: this.def.model,
        difficultyKey: this.difficultyKey,
        netMode: this.isGuest ? 'guest' : this.isHostNet ? 'host' : null,
        missionId: this.mission ? this.mission.id : null,
        missionName: this.mission ? this.mission.name : null,
        bestStreak: this.bestStreak,
        buildings: this.stats.buildings || 0,
        tickets: { blue: Math.ceil(this.tickets.blue), red: Math.ceil(this.tickets.red) }
      };
    }

    finish() {
      if (this.ended) return;
      this.ended = true;
      if (!this.isGuest && !this.isHostNet) {
        this.recordReplayFrame();
        const summary = this.getSummary();
        summary.replay = this.getReplayData();
        if (this.onEnd) this.onEnd(summary);
        return;
      }
      if (this.onEnd) this.onEnd(this.getSummary());
    }

    leaveBattle() {
      if (this.destroyed) return;
      this.destroy();
      if (this.onLeave) this.onLeave();
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      cancelAnimationFrame(this.raf);
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('mouseup', this._onMouseUp);
      window.removeEventListener('resize', this._onResize);
      window.removeEventListener('blur', this._onBlur);
      document.removeEventListener('visibilitychange', this._onVisibility);
      this.canvas.removeEventListener('mousemove', this._onMouseMove);
      this.canvas.removeEventListener('mousedown', this._onMouseDown);
      this.canvas.removeEventListener('mouseleave', this._onMouseLeave);
      this.canvas.removeEventListener('contextmenu', this._onContext);
      this.canvas.removeEventListener('auxclick', this._onAuxClick);
      document.removeEventListener('pointerlockchange', this._onPointerLockChange);
      if (document.pointerLockElement === this.canvas && document.exitPointerLock) document.exitPointerLock();
      this.canvas.removeEventListener('wheel', this._onWheel);
      if (this.el && this.el.minimap && this._onMapDown) this.el.minimap.removeEventListener('mousedown', this._onMapDown);
      if (this.el && this.el.cmdPanel && this._onCmdClick) this.el.cmdPanel.removeEventListener('click', this._onCmdClick);
      if (window.Audio) {
        if (window.Audio.stopMusic) window.Audio.stopMusic();
        if (window.Audio.stopRadio) window.Audio.stopRadio();
        if (window.Audio.setIntensity) window.Audio.setIntensity(0);
      }
      if (this.net) {
        try { this.net.leave(); } catch (e) { /* no-op */ }
        this.net = null;
      }
      for (const t of this.matchCleanup) clearTimeout(t);
      clearTimeout(this._announceTimer);
      Renderer.disposeBattle();
      this.vehicles = [];
      this.projectiles = [];
      this.particles = [];
    }

    /* ------------------------------------------------------------------ */
    updateEnd(dt) {
      this.time += dt;
      this.endDelay -= dt;
      for (const p of this.particles) p.update(dt);
      this.particles = this.particles.filter(p => !p.dead);
      for (const t of this.texts) { t.age += dt; t.y -= (t.rise || 34) * dt; }
      this.texts = this.texts.filter(t => t.age < t.life);
      for (const w of this.wrecks) w.age += dt;
      this.shake = Math.max(0, this.shake - dt * 1.8);
      if (this.el.vignette) this.el.vignette.style.opacity = String(U.clamp(this.hurt * 0.8, 0, 0.85));
      this.hurt = Math.max(0, this.hurt - dt * 0.5);
      if (this.endDelay <= 0) this.finish();
    }

    loop(ts) {
      if (this.destroyed) return;
      let dt = (ts - this.last) / 1000;
      if (!isFinite(dt) || dt <= 0) dt = 0.016;
      dt = Math.min(0.05, dt);
      this.last = ts;

      if (!this.paused) {
        if (!this.over) this.update(dt);
        else this.updateEnd(dt);
      }
      this.draw(dt);
      this.raf = requestAnimationFrame(this.boundLoop);
    }

    draw(dt) {
      Renderer.render(this, dt);
    }
  }

  window.Battle = Battle;
})();
