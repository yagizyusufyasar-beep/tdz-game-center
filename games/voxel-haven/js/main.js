/* Voxel Haven — game orchestration, input, saving, lighting, UI flow */
(function () {
  'use strict';
  const VH = window.VH;
  const { clamp } = VH.Noise;
  const B = VH.B, BLOCKS = VH.BLOCKS, ITEMS = VH.ITEMS;
  const SAVE_KEY = 'voxelhaven.save.v1';
  const SETTINGS_KEY = 'voxelhaven.settings.v1';
  const DEFAULT_SETTINGS = { sensitivity: 1.0, fov: 75, renderDistance: 4, volume: 70, shadows: true, headBob: true, music: true };
  const SEED_WORDS = ['emerald', 'amber', 'misty', 'sunny', 'wild', 'quiet', 'copper', 'willow', 'mossy', 'drifting', 'golden', 'frosted', 'hidden', 'lucky'];
  const SEED_NOUNS = ['valley', 'hollow', 'grove', 'ridge', 'meadow', 'cove', 'peak', 'glade', 'shore', 'canyon', 'timber', 'falls'];

  function freshObjectives() { return { wood: false, table: false, pickaxe: false, light: false, survivedNight: false }; }

  class Game {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.state = 'boot';
      this.settings = this._loadSettings();
      this.savedRaw = null; this.savedMeta = null;
      this.skyInfo = null;
      this.objectives = freshObjectives();
      this.stats = { deaths: 0, daysSurvived: 0, totalKills: 0 };
      this.seedLabel = 'voxel-haven'; this.seedInt = 1;
      this.titleTime = 0; this.titleFocus = new THREE.Vector3();
      this.autosaveTimer = 40;
      this._torchTimer = 0; this._emberTimer = 0;
      this.lockFail = false; this.unlockedTime = 0; this._hadLock = false;
      this.sprintingUI = false;

      this._initRenderer();
      this._initScene();
      this._initSystems();
      this._initLights();
      this.ui = new VH.UI(this);
      this.player = new VH.Player(this);
      this._bindEvents();

      window.__game = this;
      this._lastTime = performance.now();
      this._loop = this._loop.bind(this);
      requestAnimationFrame(this._loop);
      this.boot().catch(err => this._fatal(err));
    }

    // ---------------- setup ----------------
    _loadSettings() {
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) { const s = JSON.parse(raw); return Object.assign({}, DEFAULT_SETTINGS, s); }
      } catch (e) { /* ignore */ }
      return Object.assign({}, DEFAULT_SETTINGS);
    }

    _saveSettings() {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    }

    _initRenderer() {
      if (!window.THREE) throw new Error('Three.js failed to load.');
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    _initScene() {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(this.settings.fov || 75, window.innerWidth / Math.max(1, window.innerHeight), 0.055, 700);
      this.camera.rotation.order = 'YXZ';
      this.scene.add(this.camera);
    }

    _initSystems() {
      VH.Textures.buildAtlas(this.renderer.capabilities.getMaxAnisotropy());
      this.audio = new VH.AudioManager();
      this.audio.volume = (this.settings.volume == null ? 70 : this.settings.volume) / 100;
      this.audio.setMusicEnabled(this.settings.music !== false);
      this.sky = new VH.SkySystem(this.scene, this.camera, this.renderer);
      this.sky.setShadows(this.settings.shadows !== false);
      this.weather = new VH.WeatherSystem(this.scene, this.camera, this.audio);
      this.weather.rng = Math.random;
      this.world = new VH.World(this.scene);
      this.world.setRenderDistance(this.settings.renderDistance || 4);
      this.particles = new VH.ParticleSystem(this.scene);
      this.mobs = new VH.MobManager(this.scene, this.world, this.particles, this.audio, this);
    }

    _initLights() {
      this.torchPool = [];
      for (let i = 0; i < 6; i++) {
        const l = new THREE.PointLight(0xffa34a, 0, 14, 2);
        l.visible = false; l.castShadow = false;
        this.scene.add(l);
        this.torchPool.push(l);
      }
    }

    _fatal(err) {
      console.error(err);
      const st = document.getElementById('loading-status');
      if (st) st.textContent = 'Could not start the game: ' + (err && err.message ? err.message : err);
      const screen = document.getElementById('loading-screen');
      if (screen) screen.classList.remove('hidden');
    }

    // ---------------- loading & world setup ----------------
    _readSaved() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || data.seedLabel == null) return null;
        this.savedRaw = raw; this.savedMeta = data;
        return data;
      } catch (e) { return null; }
    }

    async prepareWorld(seedLabel, edits, furnaces, center, worldSpawn) {
      const seedInt = VH.Noise.hashString(seedLabel) & 0x7fffffff;
      this.seedLabel = seedLabel; this.seedInt = seedInt;
      this.world.reset(seedInt, edits || [], furnaces || []);
      this.world.setRenderDistance(this.settings.renderDistance || 4);
      this.mobs.clear(); this.particles.clear();
      for (const l of this.torchPool) l.visible = false;

      let base;
      if (center) base = { x: Math.floor(center.x), z: Math.floor(center.z) };
      else { const info = this.world.findInitialColumn(); base = { x: info.wx, z: info.wz }; }
      this.ui.setLoading(0.04, 'Raising terrain…');
      await new Promise(r => setTimeout(r, 20));
      await this.world.ensureArea(base.x + 0.5, base.z + 0.5, 2, (p) => {
        this.ui.setLoading(0.05 + p * 0.82, p < 0.55 ? 'Raising terrain…' : 'Growing forests & caves…');
      });
      this.ui.setLoading(0.92, 'Finding a place to stand…');
      await new Promise(r => setTimeout(r, 0));
      if (worldSpawn && worldSpawn.length >= 3) {
        this.spawnPoint = new THREE.Vector3(worldSpawn[0], worldSpawn[1], worldSpawn[2]);
      } else if (center) {
        const sp = this.world.refineSpawn(center.x, center.z, 6);
        this.spawnPoint = new THREE.Vector3(sp.x, sp.y, sp.z);
      } else {
        const sp = this.world.refineSpawn(base.x + 0.5, base.z + 0.5, 10);
        this.spawnPoint = new THREE.Vector3(sp.x, sp.y, sp.z);
      }
      this.ui.setLoading(1, 'Ready');
      this.player.spawnPoint.copy(this.spawnPoint);
    }

    async boot() {
      const saved = this._readSaved();
      const previewLabel = 'emerald-valley';
      this.ui.showLoading(previewLabel, null, 'Preparing your world…');
      this.state = 'loading';
      await this.prepareWorld(previewLabel, null, null, null, null);
      // preview setting
      this.sky.setTime(1, 9.1);
      this.sky.dayLength = 480;
      this.weather.reset('partly', 999999);
      this.titleTime = 0;
      this.player.pos.copy(this.spawnPoint);
      this.player.spawnPoint.copy(this.spawnPoint);
      this.player.setActive(false);
      this.player.outline.visible = false; this.player.crack.visible = false; this.player.handRoot.visible = false;
      this.mobs.populateInitial(this.spawnPoint, 5);
      this.ui.hideLoading();
      this.ui.showTitle(this.savedMeta ? { seedLabel: saved.seedLabel, day: saved.sky ? saved.sky.day : 1, savedAt: saved.savedAt } : null, previewLabel);
      this.ui.showHUD(false);
      this.state = 'title';
      this._refreshPreviewWeather();
      this.titleTime = 0;
      this.updateTitleCamera(0);
      this.skyInfo = this.sky.update(0, { advance: false, weather: this.weather, focus: this.spawnPoint, renderDistance: this.settings.renderDistance, underwater: false });
    }

    _refreshPreviewWeather() {
      this.weather.reset('partly', 999999);
      this.weather.timer = 999999;
    }

    _seedLabelFor(input) {
      let label = (input || '').trim().slice(0, 24);
      if (!label) {
        label = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)] + '-' + SEED_NOUNS[Math.floor(Math.random() * SEED_NOUNS.length)] + '-' + Math.floor(100 + Math.random() * 900);
      }
      return label;
    }

    _chooseViewYaw(pos) {
      const eye = new THREE.Vector3(pos.x, pos.y + 1.62, pos.z);
      let bestYaw = 0.35, bestScore = -1;
      for (let i = 0; i < 24; i++) {
        const yaw = (i / 24) * Math.PI * 2;
        const dir = new THREE.Vector3(-Math.sin(yaw), -0.035, -Math.cos(yaw)).normalize();
        const hit = this.world.raycast(eye, dir, 20);
        const clear = hit ? hit.dist : 20;
        // gently prefer views toward open sky/horizon rather than slopes
        const skyHit = this.world.raycast(eye, new THREE.Vector3(dir.x, 0.08, dir.z).normalize(), 20);
        const score = clear + (skyHit ? skyHit.dist * 0.25 : 6);
        if (score > bestScore + 0.01) { bestScore = score; bestYaw = yaw; }
      }
      return bestYaw;
    }

    async startNewWorld(inputSeed) {
      if (this.state !== 'title') return;
      const label = this._seedLabelFor(inputSeed);
      this.state = 'loading';
      this.audio.init(); this.audio.resume();
      this.ui.showLoading(label, null, 'Shaping a brand new world…');
      await this.prepareWorld(label, null, null, null, null);
      this.mobs.clear(); this.particles.clear();
      this.objectives = freshObjectives();
      this.stats = { deaths: 0, daysSurvived: 0, totalKills: 0 };
      this.sky.setTime(1, 7.35); this.sky.dayLength = 480;
      this.weather.reset('clear', 85);
      this.autosaveTimer = 24;
      this.player.resetForWorld(this.spawnPoint);
      this.player.setActive(true);
      this.player.yaw = this._chooseViewYaw(this.spawnPoint); this.player.pitch = -0.045;
      this.player.giveStarter();
      this.player.syncCamera(0);
      this.mobs.populateInitial(this.spawnPoint, 4);
      this.ui.hideTitle(); this.ui.hideLoading(); this.ui.showHUD(true);
      this.ui._statusCache = ''; this.ui._targetCache = ''; this.ui._barsCache = {}; this.ui._objectiveCache = '';
      this.ui.updateHotbar(); this.ui.updateBars(true); this.ui.updateGuide(this.objectives);
      this.state = 'playing';
      this.unlockedTime = 0; this.lockFail = false; this._hadLock = false;
      this.ui.showItemName('Voxel Haven');
      this.ui.toast(`<b>Day 1</b> — gather wood and craft before nightfall.`, { type: 'good', symbol: '☀' });
      this.requestPointerLock();
    }

    async continueGame(overrideSave) {
      if (this.state !== 'title' && !overrideSave) return;
      let save = overrideSave;
      if (!save) {
        try { save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { save = null; }
      }
      if (!save || save.seedLabel == null || !save.player) {
        this.ui.toast('No saved world was found.', { type: 'warn', icon: 'compass' });
        return;
      }
      if (this.state === 'title') {
        this.state = 'loading';
        this.audio.init(); this.audio.resume();
        this.ui.showLoading(save.seedLabel, null, 'Rebuilding your world…');
      }
      await this.prepareWorld(save.seedLabel, save.edits || [], save.furnaces || [], { x: save.player.x, z: save.player.z }, save.spawn || save.worldSpawn || null);
      const p = this.player;
      // inventory
      p.inventory = new Array(36).fill(null);
      if (Array.isArray(save.player.inventory)) {
        for (let i = 0; i < 36; i++) {
          const s = save.player.inventory[i];
          if (s && ITEMS[s.id] && s.count > 0) p.inventory[i] = p.makeStack(s.id, s.count, s.dur);
        }
      }
      p.selected = clamp(save.player.selected | 0, 0, 8);
      p.pos.set(save.player.x, save.player.y, save.player.z);
      p.yaw = save.player.yaw || 0; p.pitch = save.player.pitch || 0;
      p.health = clamp(save.player.health == null ? 20 : save.player.health, 1, 20);
      p.hunger = clamp(save.player.hunger == null ? 20 : save.player.hunger, 0, 20);
      p.saturation = save.player.saturation == null ? 2 : save.player.saturation;
      p.air = save.player.air == null ? 12 : save.player.air;
      p.dead = false; p.vel.set(0, 0, 0);
      p.stats = Object.assign({ blocksMined: 0, blocksPlaced: 0, mobsKilled: 0, distanceWalked: 0, damageTaken: 0, foodEaten: 0, crafted: 0, jumps: 0 }, save.player.stats || {});
      const ws = save.worldWpawn || save.worldSpawn;
      if (Array.isArray(save.spawn) && save.spawn.length >= 3) p.spawnPoint.set(save.spawn[0], save.spawn[1], save.spawn[2]);
      p.fallDistance = 0; p.hurtCooldown = 1.0; p.hurtFlash = 0; p.shake = 0; p.using = false; p.useLatch = false; p.keys = {};
      const skySave = save.sky || {};
      this.sky.setTime(skySave.day || 1, skySave.timeOfDay == null ? 7.5 : skySave.timeOfDay);
      this.sky.dayLength = 480;
      this.weather.load(save.weather);
      this.objectives = Object.assign(freshObjectives(), save.objectives || {});
      this.stats = Object.assign({ deaths: 0, daysSurvived: 0, totalKills: 0 }, save.stats || {});
      this.autosaveTimer = 40;
      // ensure player's loaded chunks are already there (prepareWorld centered on them)
      p.heldItemId = undefined;
      p.setHeldItem();
      p.setActive(true);
      p.syncCamera(0);
      this.ui.hideTitle(); this.ui.hideLoading(); this.ui.showHUD(true);
      this.ui._statusCache = ''; this.ui._targetCache = ''; this.ui._barsCache = {}; this.ui._objectiveCache = '';
      this.ui.updateHotbar(); this.ui.updateBars(true); this.ui.updateGuide(this.objectives);
      this.state = 'playing';
      this.unlockedTime = 0; this.lockFail = false; this._hadLock = false;
      this.ui.showItemName('Welcome back');
      this.ui.toast(`<b>Day ${this.sky.day}</b> — your journey continues.`, { type: 'good', symbol: '✦' });
      this.requestPointerLock();
    }

    importSaveObject(obj) {
      try { obj = JSON.parse(JSON.stringify(obj)); } catch (e) { return; }
      if (!obj || obj.seedLabel == null || !obj.player) { this.ui.toast('That file is not a valid Voxel Haven save.', { type: 'warn', symbol: '!' }); return; }
      // store as current save then load it
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(obj)); } catch (e) { /* ignore */ }
      this.savedRaw = JSON.stringify(obj); this.savedMeta = obj;
      this.continueGame(obj);
    }

    // ---------------- pointer lock ----------------
    requestPointerLock() {
      if (this.state !== 'playing') return;
      try {
        const p = this.canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => { this.lockFail = true; });
      } catch (e) { this.lockFail = true; }
    }

    exitPointerLock() {
      try { if (document.pointerLockElement === this.canvas) document.exitPointerLock(); } catch (e) { /* ignore */ }
    }

    _onPointerLockChange() {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        this.pointerLocked = true; this._hadLock = true; this.lockFail = false; this.unlockedTime = 0;
        this.ui.showCaptureOverlay(false);
        this.audio.init(); this.audio.resume();
      } else {
        const wasHad = this._hadLock;
        this.pointerLocked = false; this._hadLock = false;
        if (this.player) { this.player.keys.__mouseLeft = false; this.player.onUseRelease(); }
        if (wasHad && this.state === 'playing') this.openPause();
      }
    }

    // ---------------- pause / resume / quit / death ----------------
    openPause() {
      if (this.state !== 'playing') return;
      if (this.player.dead) return;
      this.state = 'paused';
      this.player.setActive(false);
      this.ui.showCaptureOverlay(false);
      const p = this.player, info = this.world.getColumnInfo(Math.floor(p.pos.x), Math.floor(p.pos.z));
      this.ui.showPause([
        ['Day', `${this.sky.day} · ${this.sky.getTimeString()}`],
        ['Biome', info.biomeName],
        ['Position', `${Math.floor(p.pos.x)}, ${Math.floor(p.pos.y)}, ${Math.floor(p.pos.z)}`],
        ['World seed', this.seedLabel],
        ['Blocks mined', p.stats.blocksMined],
        ['Creatures faced', this.stats.totalKills]
      ]);
      this.audio.play('open', { vol: 0.6 });
      this.exitPointerLock();
      this.saveGame(false, true);
    }

    resume() {
      if (this.state !== 'paused') return;
      this.audio.init(); this.audio.resume(); this.audio.play('click');
      this.ui.hidePause();
      this.ui.showCaptureOverlay(false);
      this.state = 'playing';
      this.player.setActive(true);
      this.unlockedTime = 0; this._hadLock = false; this.lockFail = false;
      this.autosaveTimer = Math.max(this.autosaveTimer, 15);
      this.requestPointerLock();
      this._lastTime = performance.now();
    }

    openStation(type, x, y, z) {
      if (this.state !== 'playing') return;
      this.state = type === 'furnace' ? 'furnace' : 'inventory';
      this.player.setActive(false);
      this.ui.showCaptureOverlay(false);
      this.exitPointerLock();
      if (type === 'furnace') {
        const f = this.world.getFurnace(x, y, z, true);
        this.ui.openFurnace(f);
        this.activeStationPos = { x, y, z, type };
      } else {
        this.ui.openInventory('table', { x, y, z });
        this.activeStationPos = { x, y, z, type: 'table' };
      }
      this.audio.setAmbience(this.weather.rain, this.weather.wind, this.skyInfo ? this.skyInfo.nightFactor : 0);
    }

    openInventoryKey() {
      if (this.state !== 'playing') return;
      this.state = 'inventory';
      this.player.setActive(false);
      this.ui.showCaptureOverlay(false);
      this.exitPointerLock();
      this.ui.openInventory('inventory', null);
      this.audio.init(); this.audio.play('open', { vol: 0.55 });
    }

    closeStation() {
      if (this.state !== 'inventory' && this.state !== 'furnace') return;
      this.state = 'playing';
      this.player.setActive(true);
      this.ui.hideStationScreens();
      this.audio.play('close', { vol: 0.55 });
      this.unlockedTime = 0; this._hadLock = false; this.lockFail = false;
      this.requestPointerLock();
      this.activeStationPos = null;
    }

    onPlayerDeath(cause) {
      if (this.state === 'dead') return;
      this.state = 'dead';
      this.stats.deaths = (this.stats.deaths || 0) + 1;
      this.player.setActive(false);
      this.player.syncCamera(0);
      this.ui.showCaptureOverlay(false);
      this.ui.hideStationScreens();
      this.exitPointerLock();
      const messages = {
        'Fall damage': 'You fell from a great height.',
        'Zombie': 'A zombie overpowered you in the dark.',
        'Creeper explosion': 'A creeper got too close.',
        'Starvation': 'You starved in the wilderness.',
        'Drowning': 'You ran out of breath beneath the waves.',
        'Cactus': 'A cactus got the better of you.'
      };
      const msg = messages[cause] || `You were lost to ${String(cause || 'the wilderness').toLowerCase()}.`;
      this.ui.showDeath(msg, [
        ['Day reached', this.sky.day],
        ['Blocks mined', this.player.stats.blocksMined],
        ['Mobs slain', this.stats.totalKills || 0],
        ['Distance', Math.round(this.player.stats.distanceWalked) + 'm'],
        ['Food eaten', this.player.stats.foodEaten],
        ['Deaths', this.stats.deaths]
      ]);
    }

    async respawnPlayer() {
      if (this.state !== 'dead') return;
      this.state = 'loading';
      this.ui.hideDeath();
      this.ui.showLoading(this.seedLabel, null, 'Waking up at camp…');
      const sp = this.player.spawnPoint;
      // ensure area around spawn is loaded
      await this.world.ensureArea(sp.x, sp.z, 2, (p) => this.ui.setLoading(0.08 + p * 0.84, 'Waking up at camp…'));
      this.world.setRenderDistance(this.settings.renderDistance || 4);
      this.mobs.clear(); this.particles.clear();
      // Stand the player at the saved camp spot; if a build is occupying it, nudge upward gently.
      const camp = sp.clone();
      this.world.ensureChunk(Math.floor(camp.x) >> 4, Math.floor(camp.z) >> 4);
      for (let k = 0; k < 5 && VH.Physics.collides(this.world, camp.x, camp.y, camp.z, 0.3, 1.8); k++) camp.y += 1;
      this.player.respawn(camp);
      this.player.setActive(true);
      this.ui.hideLoading(); this.ui.showHUD(true);
      this.ui._barsCache = {}; this.ui._objectiveCache = ''; this.ui._statusCache = '';
      this.ui.updateBars(true); this.ui.updateHotbar();
      this.state = 'playing';
      this.unlockedTime = 0; this._hadLock = false; this.lockFail = false;
      this.sky.setTime(this.sky.day, Math.max(this.sky.timeOfDay, 6.4));
      this.ui.showItemName('Back at camp');
      this.ui.toast('You wake up at camp with your backpack intact.', { type: 'good', symbol: '↻' });
      this.requestPointerLock();
    }

    async quitToTitle() {
      if (this.state === 'title' || this.state === 'loading' || this.state === 'boot') return;
      const wasInGame = ['playing', 'paused', 'inventory', 'furnace'].includes(this.state);
      if (wasInGame && this.player && !this.player.dead) this.saveGame(false, true);
      this.state = 'loading';
      this.exitPointerLock();
      this.player.setActive(false);
      this.ui.hidePause(); this.ui.hideDeath(); this.ui.showCaptureOverlay(false);
      this.ui.hideStationScreens();
      this.ui.showHUD(false);
      this._readSaved();
      const previewLabel = 'emerald-valley';
      this.ui.showLoading(previewLabel, null, 'Returning to the title…');
      try {
        await this.prepareWorld(previewLabel, null, null, null, null);
        this._refreshPreviewWeather();
        this.sky.setTime(1, 9.1);
        this.titleTime = 0;
        this.player.pos.copy(this.spawnPoint);
        this.player.spawnPoint.copy(this.spawnPoint);
        this.player.outline.visible = false; this.player.crack.visible = false; this.player.handRoot.visible = false;
        this.mobs.populateInitial(this.spawnPoint, 5);
        this.ui.hideLoading();
        this.ui.showTitle(this.savedMeta ? { seedLabel: this.savedMeta.seedLabel, day: this.savedMeta.sky ? this.savedMeta.sky.day : 1, savedAt: this.savedMeta.savedAt } : null, previewLabel);
        this.ui.showHUD(false);
        this.state = 'title';
        this.updateTitleCamera(0);
      } catch (e) { this._fatal(e); }
    }

    // ---------------- save / load ----------------
    buildSaveData() {
      const p = this.player;
      const inv = p.inventory.map(s => s ? { id: s.id, count: s.count, dur: s.dur } : null);
      let spawn;
      if (this.spawnPoint && isFinite(this.spawnPoint.x)) spawn = [this.spawnPoint.x, this.spawnPoint.y, this.spawnPoint.z];
      else spawn = [p.pos.x, p.pos.y, p.pos.z];
      return {
        version: 1, seedLabel: this.seedLabel, seedInt: this.seedInt, savedAt: Date.now(),
        player: {
          x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch,
          health: p.health, hunger: p.hunger, saturation: p.saturation, air: p.air, selected: p.selected,
          inventory: inv, stats: p.stats
        },
        sky: { day: this.sky.day, timeOfDay: this.sky.timeOfDay },
        weather: this.weather.serialize(),
        edits: this.world.serializeEdits(),
        furnaces: this.world.serializeFurnaces(),
        objectives: this.objectives,
        stats: this.stats,
        spawn
      };
    }

    saveGame(manual, silent) {
      if (!this.player || this.state === 'title' || this.state === 'loading' || this.state === 'boot' || this.player.dead) {
        if (manual && this.player && this.player.dead) this.ui.toast('Respawn first — the dead cannot save.', { type: 'warn', symbol: '!' });
        return false;
      }
      try {
        const data = this.buildSaveData();
        const raw = JSON.stringify(data);
        localStorage.setItem(SAVE_KEY, raw);
        this.savedRaw = raw; this.savedMeta = data;
        if (manual && !silent) {
          this.ui.toast('World saved to this browser.', { type: 'good', symbol: '✓' });
        }
        this.ui.showSaved(manual ? 'Saved' : 'Autosaved');
        return true;
      } catch (e) {
        if (!silent) this.ui.toast('Could not save — browser storage is unavailable or full.', { type: 'warn', symbol: '!' });
        return false;
      }
    }

    exportSave() {
      if (this.state === 'playing') this.saveGame(false, true);
      try {
        const data = (this.state === 'title' && this.savedRaw) ? JSON.parse(this.savedRaw) : this.buildSaveData();
        const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safe = String(data.seedLabel || 'world').replace(/[^a-z0-9-_]/gi, '_');
        a.href = url; a.download = `voxel-haven-${safe}-day${data.sky ? data.sky.day : 1}.json`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        this.ui.toast('Save file downloaded.', { type: 'good', symbol: '⇩' });
      } catch (e) {
        this.ui.toast('Could not export save.', { type: 'warn', symbol: '!' });
      }
    }

    // ---------------- callbacks from gameplay ----------------
    onInventoryChanged() {
      if (!this.ui || !this.player) return;
      this.ui.updateHotbar();
      if (this.state === 'inventory') this.ui.renderInventory();
      else if (this.state === 'furnace') this.ui.renderFurnace();
    }

    onHotbarChanged() { /* hotbar handled by setSelected */ }

    onPickup(list) {
      let sound = false;
      for (const d of list) {
        if (!d || d.count <= 0) continue;
        this.ui.toast(`<b>+${d.count}</b> ${VH.itemName(d.id)}`, { icon: d.id, type: 'good' });
        sound = true;
        if (['oak_log', 'birch_log', 'spruce_log'].includes(d.id) && !this.objectives.wood) {
          this.objectives.wood = true;
        }
      }
      if (sound) this.audio.play('pickup', { vol: 0.5 });
      this.ui.updateGuide(this.objectives);
    }

    onItemCrafted(recipe, count) {
      const id = recipe.result.id;
      if (id === 'crafting_table') this.objectives.table = true;
      if (/_pickaxe$/.test(id)) this.objectives.pickaxe = true;
      if (id === 'torch') this.objectives.light = true;
      this.ui.toast(`<b>${recipe.result.count * count > 1 ? '+' + recipe.result.count * count + ' ' : ''}${VH.itemName(id)}</b> crafted`, { icon: id, type: 'good' });
      this.ui.updateGuide(this.objectives);
    }

    onBlockPlaced(blockId, x, y, z) {
      if (blockId === B.TORCH && !this.objectives.light) this.objectives.light = true;
      this.ui.updateGuide(this.objectives);
      if (blockId === B.TORCH) this.updateTorchLights(0.01, true);
    }

    onBlockBroken(blockId, x, y, z) {
      if (blockId === B.FURNACE && this.state === 'furnace' && this.activeStationPos && this.activeStationPos.x === x && this.activeStationPos.y === y && this.activeStationPos.z === z) {
        // furnace broken while open cannot happen normally
      }
    }

    onFoodEaten(it) { this.ui.showItemName(`Ate ${it.name}`); }

    onMobKilled(mob, drops, source) {
      this.stats.totalKills = (this.stats.totalKills || 0) + 1;
      this.player.stats.mobsKilled++;
      if (drops && drops.length) {
        const dist = Math.hypot(mob.pos.x - this.player.pos.x, mob.pos.z - this.player.pos.z);
        if (dist < 28) this.player.collectDrops(drops);
      }
    }

    onExplosion(center, blocksDestroyed) {
      // if the active furnace blew up, close it
      if (this.activeStationPos && this.state === 'furnace') {
        const p = this.activeStationPos;
        if (Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z) < 4.5) this.closeStation();
      }
      if (blocksDestroyed > 0) this.player.shake = Math.max(this.player.shake, 0.5);
    }

    craftSelected(all) {
      const ui = this.ui;
      const recipe = VH.RECIPES.find(r => r.id === ui.selectedRecipeId);
      if (!recipe) return;
      this.player.craftRecipe(recipe, ui.station, all);
      if (this.state === 'inventory') ui.renderInventory();
    }

    collectFurnace(x, y, z, drops) {
      const f = this.world.getFurnace(x, y, z, false);
      if (f) {
        if (f.input) drops.push({ id: f.input.id, count: f.input.count, dur: f.input.dur });
        if (f.fuel) drops.push({ id: f.fuel.id, count: f.fuel.count, dur: f.fuel.dur });
        if (f.output) drops.push({ id: f.output.id, count: f.output.count, dur: f.output.dur });
        this.world.deleteFurnace(x, y, z);
      }
    }

    onNewDay() {
      this.stats.daysSurvived = (this.stats.daysSurvived || 0) + 1;
      this.ui.toast(`<b>Day ${this.sky.day}</b> begins. Keep a torch close until sunrise.`, { type: 'good', symbol: '✦' });
    }

    _checkDawn() {
      if (this.objectives.survivedNight) return;
      if (this.sky.day >= 2 && this.sky.timeOfDay >= 5.25 && this.sky.timeOfDay < 12) {
        this.objectives.survivedNight = true;
        this.ui.toast('<b>Dawn breaks</b> — you survived the night!', { type: 'good', symbol: '☀' });
        this.ui.updateGuide(this.objectives);
      }
    }

    // ---------------- settings ----------------
    applySettingsFromUI() {
      const s = this.settings;
      this._saveSettings();
      this.audio.setVolume((s.volume == null ? 70 : s.volume) / 100);
      this.audio.setMusicEnabled(s.music !== false);
      this.sky.setShadows(s.shadows !== false);
      const rd = clamp(s.renderDistance | 0, 3, 6);
      if (this.world.renderDistance !== rd) this.world.setRenderDistance(rd);
      if (this.state === 'playing') this.player.currentFov = s.fov;
    }

    // ---------------- furnace ticking ----------------
    tickFurnaces(dt) {
      const world = this.world;
      for (const [key, f] of Array.from(world.furnaces)) {
        if (!world.isLoaded(f.x, f.z)) continue;
        if (world.getBlock(f.x, f.y, f.z) !== B.FURNACE) { world.furnaces.delete(key); continue; }
        this._tickFurnace(f, dt);
      }
    }

    _tickFurnace(f, dt) {
      const outId = f.input ? VH.SMELTING[f.input.id] : null;
      const canSmelt = !!(outId && (!f.output || (f.output.id === outId && f.output.count < VH.getMaxStack(outId))));
      if (f.burn <= 0 && canSmelt && f.fuel) {
        const ft = VH.getFuelTime(f.fuel.id);
        if (ft > 0) {
          f.burn = ft; f.burnMax = ft;
          f.fuel.count--;
          if (f.fuel.count <= 0) f.fuel = null;
        }
      }
      if (f.burn > 0) {
        f.burn = Math.max(0, f.burn - dt);
        if (canSmelt) {
          f.cook += dt;
          if (f.cook >= VH.SMELT_TIME) {
            f.cook -= VH.SMELT_TIME;
            if (!f.output) f.output = { id: outId, count: 1 }; else f.output.count++;
            f.input.count--;
            if (f.input.count <= 0) { f.input = null; f.cook = 0; }
          }
        } else f.cook = Math.max(0, f.cook - dt * 2);
      } else {
        f.cook = Math.max(0, f.cook - dt * 2);
        if (f.burn < 0) f.burn = 0;
      }
    }

    // ---------------- lights & embers ----------------
    updateTorchLights(dt, force) {
      this._torchTimer -= dt;
      if (!force && this._torchTimer > 0) return;
      this._torchTimer = 0.28;
      const focus = (this.state === 'playing' || this.state === 'inventory' || this.state === 'furnace' || this.state === 'paused' || this.state === 'dead') && this.player ? this.player.pos : this.spawnPoint;
      const near = this.world.getNearestTorches(focus, 6);
      const dayF = this.skyInfo ? this.skyInfo.dayFactor : 1;
      for (let i = 0; i < this.torchPool.length; i++) {
        const l = this.torchPool[i], t = near[i];
        if (t) {
          l.visible = true;
          l.position.set(t.x + 0.5, t.y + 0.72, t.z + 0.5);
          l.intensity = (5.0 + 16.0 * (1 - dayF * 0.62)) * (0.93 + 0.07 * Math.sin(this.sky.elapsed * 9 + i * 1.7));
        } else { l.visible = false; l.intensity = 0; }
      }
    }

    emitTorchEmbers(dt) {
      const focus = this.player.pos;
      this._emberTimer -= dt;
      if (this._emberTimer > 0) return;
      this._emberTimer = 0.14;
      const near = this.world.getNearestTorches(focus, 4);
      for (const t of near) {
        const dx = t.x - focus.x, dz = t.z - focus.z;
        if (dx * dx + dz * dz > 16 * 16) continue;
        if (Math.random() < 0.55) {
          this.particles.spawn({
            pos: { x: t.x + 0.5 + (Math.random() - 0.5) * 0.16, y: t.y + 0.86 + Math.random() * 0.1, z: t.z + 0.5 + (Math.random() - 0.5) * 0.16 },
            vx: (Math.random() - 0.5) * 0.3, vy: 0.5 + Math.random() * 0.55, vz: (Math.random() - 0.5) * 0.3,
            life: 0.5 + Math.random() * 0.5, size: 0.035, gravity: -0.35, collide: false,
            color: Math.random() < 0.5 ? 0xffc45a : 0xff8a2e
          });
        }
      }
    }

    // ---------------- title camera & simulation ----------------
    updateTitleCamera(dt) {
      this.titleTime += dt;
      const s = this.spawnPoint;
      const t = this.titleTime * 0.038 + 2.35;
      const radius = 14.5;
      const cx = s.x + Math.sin(t) * radius + 1.6;
      const cz = s.z + Math.cos(t) * radius + 1.8;
      // Keep the camera comfortably above terrain, water and the forest canopy.
      let highest = -1;
      for (let dz = -4; dz <= 4; dz += 4) for (let dx = -4; dx <= 4; dx += 4) {
        const bx = Math.floor(cx + dx), bz = Math.floor(cz + dz);
        if (!this.world.isLoaded(bx, bz)) continue;
        for (let y = VH.WORLD.HEIGHT - 1; y >= 0; y--) {
          const id = this.world.getBlock(bx, y, bz);
          if (id && BLOCKS[id].solid) { if (y > highest) highest = y; break; }
        }
      }
      const sea = VH.WORLD.SEA;
      let cy = s.y + 9.0 + Math.sin(t * 0.8) * 0.6;
      if (highest >= 0) cy = Math.max(cy, highest + 3.0);
      cy = Math.max(cy, sea + 2.2);
      this.camera.fov = 70; this.camera.updateProjectionMatrix();
      this.camera.position.set(cx, cy, cz);
      this.camera.rotation.set(0, 0, 0);
      this.camera.lookAt(s.x + 0.8, s.y + 4.2, s.z - 1.2);
    }

    _tickTitle(dt) {
      this.titleTime += 0; // camera adds dt itself
      this.updateTitleCamera(dt);
      const cInfo = this.world.getColumnInfo(Math.floor(this.spawnPoint.x), Math.floor(this.spawnPoint.z));
      this.sky.update(dt, { advance: false, weather: this.weather, focus: this.spawnPoint, renderDistance: this.settings.renderDistance, underwater: false });
      this.skyInfo = this.sky.info;
      this.weather.update(dt, { active: false, camPos: this.camera.position, temp: cInfo.temp, sheltered: false, underwater: false });
      this.world.update(this.spawnPoint.x, this.spawnPoint.z, dt);
      this.mobs.update(dt, null, { allowSpawning: false, noDespawn: true, dayFactor: 1, allowHostile: false });
      this.particles.update(dt, this.world);
      this.audio.setAmbience(0.02, 0.3, 0);
    }

    _tickPlaying(dt) {
      const p = this.player, world = this.world;
      world.update(p.pos.x, p.pos.z, dt);
      const cInfo = world.getColumnInfo(Math.floor(p.pos.x), Math.floor(p.pos.z));
      const skyInfo = this.sky.update(dt, { advance: true, weather: this.weather, focus: p.pos, renderDistance: this.settings.renderDistance, underwater: p.headInWater });
      this.skyInfo = skyInfo;
      if (skyInfo.newDay) this.onNewDay();
      this._checkDawn();
      // sheltered: opaque ceiling above camera
      let sheltered = false;
      if (!p.headInWater) {
        const top = world.getTopOpaque(Math.floor(p.pos.x), Math.floor(p.pos.z));
        if (top > Math.floor(p.pos.y + 1.8)) sheltered = true;
      }
      this.weather.update(dt, { active: true, camPos: this.camera.position, temp: cInfo.temp, sheltered, underwater: p.headInWater });
      if (this.weather.consumeThunder()) this.audio.play('thunder', { vol: 0.8 + Math.random() * 0.2 });
      p.update(dt);
      if (this.state !== 'playing') return;
      this.mobs.update(dt, p, { dayFactor: skyInfo.dayFactor, sunny: Math.max(0, 1 - this.weather.rain * 0.9 - this.weather.cloudCover * 0.3), allowHostile: true, allowSpawning: true });
      if (this.state !== 'playing') return;
      this.particles.update(dt, world);
      this.tickFurnaces(dt);
      this.updateTorchLights(dt);
      this.emitTorchEmbers(dt);
      this.audio.setAmbience(this.weather.rain, this.weather.wind, skyInfo.nightFactor);
      this.audio.updateMusic(dt, true, skyInfo.isNight);
      this.ui.updateHUD(dt);
      // capture overlay when pointer lock is unavailable
      if (!this.pointerLocked) {
        this.unlockedTime += dt;
        if (this.unlockedTime > 0.42) this.ui.showCaptureOverlay(true);
      } else {
        this.unlockedTime = 0;
        this.ui.showCaptureOverlay(false);
      }
      // autosave
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) {
        this.autosaveTimer = 38;
        this.saveGame(false, true);
      }
    }

    _tickModal(dt) {
      // inventory / furnace: world paused, furnaces keep smelting
      this.tickFurnaces(dt);
      if (this.state === 'furnace') this.ui.tickFurnaceUI(dt);
      // keep atmosphere stable
      if (this.skyInfo) this.audio.setAmbience(this.weather.rain, this.weather.wind, this.skyInfo.nightFactor);
    }

    _loop(now) {
      requestAnimationFrame(this._loop);
      let dt = (now - this._lastTime) / 1000;
      this._lastTime = now;
      if (!isFinite(dt)) dt = 0.016;
      dt = Math.min(dt, 0.05);
      try {
        if (this.state === 'title') this._tickTitle(dt);
        else if (this.state === 'playing') this._tickPlaying(dt);
        else if (this.state === 'inventory' || this.state === 'furnace') this._tickModal(dt);
      } catch (e) {
        console.error('Tick error:', e);
      }
      if (this.renderer && this.scene && this.camera) {
        try { this.renderer.render(this.scene, this.camera); } catch (e) { console.error('Render error:', e); }
      }
    }

    // ---------------- input ----------------
    _bindEvents() {
      window.addEventListener('resize', () => {
        const w = window.innerWidth, h = Math.max(1, window.innerHeight);
        this.renderer.setSize(w, h, false);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      });
      document.addEventListener('pointerlockchange', () => this._onPointerLockChange());
      document.addEventListener('pointerlockerror', () => { this.lockFail = true; });
      window.addEventListener('contextmenu', (e) => { if (this.state === 'playing') e.preventDefault(); });

      this.canvas.addEventListener('mousedown', (e) => {
        if (this.state !== 'playing') return;
        this.audio.init(); this.audio.resume();
        if (document.pointerLockElement !== this.canvas) {
          this.requestPointerLock();
          return;
        }
        e.preventDefault();
        if (e.button === 0) {
          this.player.keys.__mouseLeft = true;
        } else if (e.button === 2) {
          this.player.onUsePress();
        }
      });
      window.addEventListener('mouseup', (e) => {
        if (!this.player) return;
        if (e.button === 0) this.player.keys.__mouseLeft = false;
        else if (e.button === 2) this.player.onUseRelease();
      });
      document.addEventListener('mousemove', (e) => {
        if (this.state === 'playing' && document.pointerLockElement === this.canvas) {
          this.player.look(e.movementX || 0, e.movementY || 0);
        }
      });
      window.addEventListener('wheel', (e) => {
        if (this.state !== 'playing') return;
        if (document.pointerLockElement === this.canvas || !this.ui.captureOverlay.classList.contains('hidden')) {
          e.preventDefault();
          this.player.setSelected(this.player.selected + (e.deltaY > 0 ? 1 : -1));
        }
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (e.repeat) {
          if (this.state === 'playing' && (code === 'Space' || code === 'Tab')) e.preventDefault();
          return;
        }
        const st = this.state;
        if (st === 'inventory' || st === 'furnace') {
          if (code === 'KeyE' || code === 'Escape') { e.preventDefault(); this.closeStation(); }
          return;
        }
        if (st === 'paused') {
          if (code === 'Escape') { e.preventDefault(); if (!this.ui.handleBack()) this.resume(); }
          else if (this.ui.handleBack()) { e.preventDefault(); }
          return;
        }
        if (st === 'title') {
          if (code === 'Escape') { this.ui.handleBack(); return; }
          const active = document.activeElement;
          if (active && active.tagName === 'INPUT') return;
          if (code === 'KeyN') { document.getElementById('btn-new-world').click(); }
          return;
        }
        if (st === 'dead') {
          if (code === 'Enter') { e.preventDefault(); this.respawnPlayer(); }
          return;
        }
        if (st === 'playing') {
          this.audio.init(); this.audio.resume();
          if (code === 'KeyE') { e.preventDefault(); this.openInventoryKey(); return; }
          if (code === 'Escape') {
            e.preventDefault();
            this.openPause();
            return;
          }
          if (/^Digit[1-9]$/.test(code)) {
            e.preventDefault();
            this.player.setSelected(parseInt(code.slice(5), 10) - 1);
            return;
          }
          if (code === 'Space' || code === 'Tab' || code === 'ArrowUp' || code === 'ArrowDown') e.preventDefault();
          this.player.setKey(code, true);
        }
      });
      window.addEventListener('keyup', (e) => {
        if (this.player) this.player.setKey(e.code, false);
      });
      window.addEventListener('blur', () => {
        if (this.player) { this.player.clearKeysForBlur ? this.player.clearKeysForBlur() : (this.player.keys = {}); }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === 'playing') { this.openPause(); }
      });
      window.addEventListener('beforeunload', () => {
        if (['playing', 'inventory', 'furnace', 'paused'].includes(this.state) && this.player && !this.player.dead) {
          this.saveGame(false, true);
        }
      });
    }
  }

  window.addEventListener('DOMContentLoaded', () => { window.voxelGame = new Game(); });
  // scripts are deferred at end of body — DOMContentLoaded may already have fired in some embeddings
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    if (!window.voxelGame && !window.__game) window.voxelGame = new Game();
  }
  VH.Game = Game;
})();
