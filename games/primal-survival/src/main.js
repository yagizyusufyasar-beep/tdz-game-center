// Primal Survival — game orchestrator. Boots Three.js, wires every system together,
// runs the simulation loop and handles save/load, interaction, caves, the boss and UI flow.
import * as THREE from 'three';
import { clamp } from './core/Utils.js';
import { Input } from './core/Input.js';
import { AudioEngine } from './core/Audio.js';
import { Effects } from './core/Effects.js';
import { SaveSystem } from './core/SaveSystem.js';
import { QUALITY_PRESETS, nextLowerQuality, getQuality } from './core/Quality.js';
import { World } from './world/World.js';
import { CaveSystem, CAVE_SPECS } from './world/Caves.js';
import { rawHeight, landBiomeAt, BIOMES } from './world/Terrain.js';
import { Player } from './player/Player.js';
import { Survival } from './survival/Survival.js';
import { CreatureManager } from './dinosaurs/CreatureManager.js';
import { WHISTLE_ORDERS } from './dinosaurs/Creature.js';
import { CombatSystem } from './combat/CombatSystem.js';
import { BuildingSystem } from './building/BuildingSystem.js';
import { CraftingSystem } from './crafting/CraftingSystem.js';
import { MissionSystem } from './missions/MissionSystem.js';
import { JOURNAL_PAGES } from './missions/MissionDatabase.js';
import { getItem, itemName } from './items/ItemDatabase.js';
import { UI } from './ui/UI.js';

const RELIC_IDS = ['relic_tide', 'relic_ember', 'relic_frost', 'relic_verdant', 'relic_void'];
const STARTING_KIT = [['waterskin', 2], ['sunberry', 8], ['torch', 1]];
const LANDMARK_LABEL = {
  ruin: 'Ruin', research: 'Research Site', vista: 'Vista', pocket: 'Hidden Resource Pocket',
  journal: 'Journal Page', nest: 'Nesting Ground', cave: 'Cave', gate: 'Ashcrown Gate',
};
const JOURNAL_TABS = ['inventory', 'crafting', 'blueprints', 'creatures', 'map', 'missions', 'survivor'];
const ZERO_ALLOC = { health: 0, stamina: 0, melee: 0, weight: 0, speed: 0, fortitude: 0 };

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.saveSystem = new SaveSystem();
    this.settings = this.saveSystem.loadSettings();
    this._appliedQuality = this.settings.quality || 'medium';

    // Gameplay / flow state
    this.state = 'menu'; // 'menu' | 'playing' | 'paused'
    this.inMenu = true;
    this.slot = 0;
    this.playTime = 0;
    this.inCave = false;
    this.bossStarted = false;
    this.bossDefeated = false;
    this.caveProgress = {};
    this.journalPages = new Set();
    this.interactTarget = null;
    this._quiet = false;
    this._ready = false;
    this._victoryTimer = null;
    this._pendingBossSpawn = 0;
    this._volcanoSeen = false;
    this._pausedAt = 0;
    this._autoSaveT = 0;
    this._menuT = 0;
    this._lastFrame = 0;
    this._perfAcc = 0; this._perfFrames = 0; this._fps = 60; this._lowFpsT = 0;
    this._musicScanT = 0; this._nearHostile = 0;
    this._audioRight = new THREE.Vector3(1, 0, 0);
    this._tmp = new THREE.Vector3();

    // ----- Renderer / scene / camera -----
    const preset = getQuality(this._appliedQuality);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = !!preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.name = 'primal-survival';
    this.camera = new THREE.PerspectiveCamera(this.settings.fov || 72, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 4200);
    this._resizeRenderer();

    // ----- Systems (order matters: later systems read earlier ones) -----
    this.input = new Input(this.canvas);
    this.input.sensitivity = this.settings.sensitivity ?? 0.0022;
    this.input.invertY = !!this.settings.invertY;
    this.input.wantLock = false;

    this.audio = new AudioEngine();
    this._applyAudioSettings();

    this.effects = new Effects(this);
    this.world = new World(this);
    this.caves = new CaveSystem(this);
    this.player = new Player(this);
    this.survival = new Survival(this);
    this.creatures = new CreatureManager(this);
    this.combat = new CombatSystem(this);
    this.building = new BuildingSystem(this);
    this.crafting = new CraftingSystem(this);
    this.missions = new MissionSystem(this);
    this.ui = new UI(this);
  }

  // -------------------------------------------------------------------------
  // Small accessors used by other systems
  // -------------------------------------------------------------------------
  get structures() { return this.building ? this.building.structures : []; }

  relicCount() {
    const inv = this.player?.inventory;
    if (!inv) return 0;
    let n = 0;
    for (const id of RELIC_IDS) if (inv.countItem(id) > 0) n++;
    return n;
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  async init() {
    const ui = this.ui;
    ui.setLoading(true, 'Carving coastlines, planting forests and waking old bones.');
    await this.world.init();

    // Apply the graphics preset to renderer + world now that everything exists.
    const preset = getQuality(this._appliedQuality);
    this.renderer.shadowMap.enabled = !!preset.shadows;
    this.world.sky.sun.castShadow = !!preset.shadows;
    this.world.applyQuality(this._appliedQuality);

    // Pointer lock -> pause flow
    this.input.onLockChange = (locked) => this._onLockChange(locked);

    // Audio can only start after a user gesture.
    this._unlockAudio = () => { this.audio.init(); this._applyAudioSettings(); };
    window.addEventListener('pointerdown', this._unlockAudio, { passive: true });
    window.addEventListener('keydown', this._unlockAudio);
    window.addEventListener('resize', () => this._resizeRenderer());
    window.addEventListener('beforeunload', () => this._persistOnExit());
    window.addEventListener('pagehide', () => this._persistOnExit());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._onHidden(); });

    this._enterMenu(true);
    this._ready = true;
    window.__game = this;

    requestAnimationFrame(() => {
      ui.setLoading(false);
      this._lastFrame = performance.now();
      this._perfAcc = 0; this._perfFrames = 0;
      requestAnimationFrame((t) => this._frame(t));
    });
  }

  _resizeRenderer() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const p = getQuality(this.settings.quality);
    const ratio = Math.min(2, Math.max(0.5, (window.devicePixelRatio || 1) * p.pixelRatio));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  }

  _applyAudioSettings() {
    const st = this.settings;
    this.audio.vol.master = clamp(st.master ?? 0.8, 0, 1);
    this.audio.vol.music = clamp(st.music ?? 0.55, 0, 1);
    this.audio.vol.sfx = clamp(st.sfx ?? 0.85, 0, 1);
    this.audio.vol.ambience = clamp(st.ambience ?? 0.7, 0, 1);
    this.audio.muted = !!st.muted;
    this.audio.applyVolumes();
  }

  // -------------------------------------------------------------------------
  // Settings & quality
  // -------------------------------------------------------------------------
  applySettings() {
    const st = this.settings;
    this._applyAudioSettings();
    this.input.sensitivity = st.sensitivity ?? 0.0022;
    this.input.invertY = !!st.invertY;
    if (this.ui?.el?.fps) this.ui.el.fps.classList.toggle('hidden', !st.showFps);
    if (st.quality !== this._appliedQuality) this.setQuality(st.quality);
    this.saveSystem.saveSettings(st);
  }

  setQuality(q) {
    if (!QUALITY_PRESETS[q]) q = 'medium';
    const prev = this._appliedQuality;
    this.settings.quality = q;
    this._appliedQuality = q;
    const p = QUALITY_PRESETS[q];
    this._resizeRenderer();
    const shadows = !!p.shadows;
    const changed = this.renderer.shadowMap.enabled !== shadows;
    this.renderer.shadowMap.enabled = shadows;
    if (this.world) {
      this.world.sky.sun.castShadow = shadows;
      this.world.applyQuality(q);
    }
    if (changed && this.scene) {
      // Materials must recompile when the shadow-map state flips.
      this.scene.traverse((o) => {
        const mat = o.material;
        if (!mat) return;
        const mats = Array.isArray(mat) ? mat : [mat];
        for (const m of mats) if (m) m.needsUpdate = true;
      });
    }
    this.saveSystem.saveSettings(this.settings);
    if (this._ready && this.ui && prev !== q) {
      this.ui.toast(`Graphics quality: ${p.name}`, 'info', 2.2);
    }
  }

  // -------------------------------------------------------------------------
  // Attract mode / menu
  // -------------------------------------------------------------------------
  _enterMenu(showScreen = true) {
    this.state = 'menu';
    this.inMenu = true;
    this.inCave = false;
    this._pendingBossSpawn = 0;
    this.interactTarget = null;
    this.input.wantLock = false;
    this.input.clearAll();
    this.input.releaseLock();
    if (this.player.mount) { try { this.player.dismount(); } catch (_) { /* ignore */ } }
    this.player.mount = null;
    this.player.aiming = false;
    this.player.controlsEnabled = false;
    this.player.model.visible = false;
    this.player.light.intensity = 0;
    this.effects.shakeAmt = 0;
    this.ui.showHud(false);
    this.ui.setPrompt(null);
    this.audio.setIntensity(0.12);
    if (showScreen) this.ui.openScreen('menu');
    // Stream and compose the first attract frame immediately.
    const a = this.world.time * 0.045;
    this.world.currentBiome = landBiomeAt(60 + Math.cos(a) * 520, 140 + Math.sin(a) * 520);
    this.world.updateAttract(0.001);
    this._updateMenuCamera(0);
  }

  _updateMenuCamera() {
    const w = this.world;
    const a = w.time * 0.045;
    const cx = 60 + Math.cos(a) * 520, cz = 140 + Math.sin(a) * 520;
    const gy = rawHeight(cx, cz);
    const camY = Math.max(gy + 62, 80);
    this.camera.position.set(cx, camY, cz);
    const la = a + 0.42;
    const lx = 60 + Math.cos(la) * 520, lz = 140 + Math.sin(la) * 520;
    const ly = Math.max(rawHeight(lx, lz), 8) + 14;
    this.camera.lookAt(lx, ly, lz);
  }

  // -------------------------------------------------------------------------
  // Starting / loading / saving
  // -------------------------------------------------------------------------
  _resetSurvivalNew() {
    const s = this.survival;
    s.level = 1; s.xp = 0; s.xpTotal = 0; s.statPoints = 0; s.insight = 0;
    s.alloc = { ...ZERO_ALLOC };
    s.perks = new Set();
    s.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 };
    s.dead = false; s._passOut = 0; s._staminaDelay = 0; s._torporTimer = 0; s._dmgTimer = 0; s._tempTick = 0; s._regenTick = 0;
    s.envTemp = 24;
    s.syncWeight();
    s.refill();
  }

  _beginPlaying() {
    this.state = 'playing';
    this.inMenu = false;
    this._quiet = false;
    this._autoSaveT = 0;
    this._pausedAt = 0;
    this._lowFpsT = 0;
    this._perfAcc = 0; this._perfFrames = 0;
    this._musicScanT = 0; this._nearHostile = 0;
    this._volcanoSeen = false;
    this.input.clearAll();
    this.ui.closeScreens();
    this.ui.showHud(true);
    this.ui.setPrompt(null);
    this.player.controlsEnabled = true;
    this.player.model.visible = true;
    this.player.light.visible = true;
    this.ui.setActiveMission(this.missions.activeMission, this.missions);
    this.ui._hudCache.mission = '';
    this.audio.init();
    this._applyAudioSettings();
    this.input.wantLock = true;
    this.input.requestLock();
  }

  startNewGame(slot) {
    if (this.state !== 'menu' && this.state !== 'paused') return;
    if (this._victoryTimer) { clearTimeout(this._victoryTimer); this._victoryTimer = null; }
    this._quiet = true;
    try {
      this.slot = slot | 0;
      this.playTime = 0;
      this.bossStarted = false; this.bossDefeated = false; this._pendingBossSpawn = 0;
      this.caveProgress = {};
      this.journalPages = new Set();
      this.inCave = false;
      if (this.caves.active) { this.caves.exit(this.player); }
      this.caves.active = false; this.caves.index = -1; this.caves.spec = null; this.caves.progress = null; this.caves.guardian = null;
      this.caves.root.visible = false;
      this.ui.setCave(false, null);

      // Reset gameplay systems
      this.creatures.reset();
      this.building.reset();
      this.crafting.reset();
      this.missions.reset();
      this.world.reset();
      const sky = this.world.sky;
      sky.time = 8.2; sky.day = 1; sky.setWeather('clear', true); sky.weatherBlend = 1; sky.weatherTimer = 170; sky.lightning = 0; sky.ash = 0;
      this.world.root.visible = true;
      sky.skyDome.visible = true; sky.stars.visible = true; sky.moon.visible = true; sky.sun.visible = true;
      sky.rain.visible = false; sky.ashPoints.visible = false;
      this.scene.fog.density = 0.00065;

      // Reset survivor + player
      this._resetSurvivalNew();
      const p = this.player;
      if (p.mount) { try { p.dismount(); } catch (_) { /* ignore */ } }
      p.mount = null; p.firstPerson = false; p.hotbarIndex = 0; p.crouching = false; p.aiming = false;
      p.deathT = 0; p.climbing = false; p.onStructure = null; p.inCaveWater = false; p.icePatch = false;
      p.inWater = false; p.underwater = false; p.swimming = false; p.diving = false; p.sprinting = false; p.moving = false;
      p.stepAccum = 0; p.fallStartY = null; p.lastDamageTime = -99; p.caveZone = 'main';
      p.inventory.slots.fill(null);
      for (const k of Object.keys(p.equipment.slots)) p.equipment.slots[k] = null;
      p.resetAtSpawn();
      p.refreshArmor(); p.refreshHeld();
      this.world.updateChunks(this.world.spawnPoint.x, this.world.spawnPoint.z, true);

      // Starter kit (does not count toward gather missions)
      for (const [id, n] of STARTING_KIT) p.inventory.add(id, n, {});
      this.survival.syncWeight();
      this.missions._syncIndex();
    } finally {
      this._quiet = false;
    }
    this._beginPlaying();
    this.saveGame(true);
    this.ui.banner('Shipwrecked', 'A nameless shore. An island full of old bones.', 'discovery');
    this.ui.toast('You washed ashore with a waterskin, sunberries and a torch. Press H for controls.', 'info', 6.5);
    this.audio.play('discover', { vol: 0.6 });
    return true;
  }

  continueGame() {
    if (this.state !== 'menu') return false;
    const latest = this.saveSystem.latestSlot();
    if (latest == null) {
      this.ui.toast('No saved expedition found. Start a New Expedition.', 'info', 3);
      this.ui.openScreen('menu');
      return false;
    }
    return this.loadSlot(latest);
  }

  loadSlot(slot) {
    const data = this.saveSystem.load(slot);
    if (!data || !data.summary) {
      this.ui.toast('No saved expedition in that slot.', 'warning', 2.5);
      this.audio.play('uiError', { gain: 0.5 });
      return false;
    }
    if (this._victoryTimer) { clearTimeout(this._victoryTimer); this._victoryTimer = null; }
    this._quiet = true;
    let ok = false;
    try {
      this.slot = slot | 0;
      this._applySaveData(data);
      ok = true;
    } catch (err) {
      console.error('Failed to load expedition:', err);
      this.ui.toast('That expedition could not be loaded. Starting a fresh state.', 'danger', 4);
    } finally {
      this._quiet = false;
    }
    if (!ok) {
      try { this.startNewGame(slot | 0); } catch (_) { /* ignore */ }
      return false;
    }
    this._beginPlaying();
    if (this.bossStarted && !this.bossDefeated && !this.inCave && !this.creatures.boss) this._pendingBossSpawn = 1.8;
    this.ui.banner('Welcome Back', `Slot ${this.slot + 1} · Day ${this.world.sky.day} · Level ${this.survival.level}`, 'info');
    this.ui.toast(this.inCave ? `You wake inside ${this.caves.spec?.name || 'the dark'}.` : 'Your expedition resumes.', 'info', 3.5);
    return true;
  }

  _applySaveData(data) {
    const player = this.player;
    this.playTime = Number(data.playTime) || 0;
    this._autoSaveT = 0;
    this.bossStarted = !!data.bossStarted;
    this.bossDefeated = !!data.bossDefeated;
    this._pendingBossSpawn = 0;
    this.journalPages = new Set(Array.isArray(data.journalPages) ? data.journalPages : []);
    this.caveProgress = data.caveProgress && typeof data.caveProgress === 'object' ? JSON.parse(JSON.stringify(data.caveProgress)) : {};
    const caveIndex = (data.caveIndex != null && CAVE_SPECS[data.caveIndex]) ? data.caveIndex : null;

    // Close any live cave from a previous session
    if (this.caves.active) { this.caves.exit(player); }
    this.caves.active = false; this.caves.index = -1; this.caves.spec = null; this.caves.progress = null; this.caves.guardian = null;
    this.caves.root.visible = false;
    this.inCave = false;

    // Clear live systems
    if (player.mount) { try { player.dismount(); } catch (_) { /* ignore */ } }
    player.mount = null;
    this.creatures.reset();
    this.building.reset();
    this.crafting.reset();
    this.missions.reset();

    // Survival + player
    this.survival.perks = new Set();
    this.survival.alloc = { ...ZERO_ALLOC };
    this.survival.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 };
    this.survival.load(data.survival || {});
    this.survival.dead = false;
    this.survival._passOut = 0;
    player.load(data.player || {});
    player.controlsEnabled = true; player.aiming = false; player.mount = null; player.deathT = 0;
    player.inCave = false; player.caveZone = 'main'; player.inCaveWater = false; player.icePatch = false;
    player.swimming = false; player.diving = false; player.underwater = false; player.inWater = false;
    player.climbing = false; player.onGround = false; player.sprinting = false; player.moving = false;
    player.fallStartY = null;

    // World + sky
    this.world.root.visible = true;
    const skies = this.world.sky;
    skies.skyDome.visible = true; skies.stars.visible = true; skies.moon.visible = true; skies.sun.visible = true;
    skies.rain.visible = false; skies.ashPoints.visible = false; skies.lightning = 0;
    this.world.reset();
    this.world.load(data.world || {}, player.position);

    // Systems that restore world objects
    this.crafting.load(data.crafting);
    this.building.load(data.building);
    this.missions.load(data.missions);

    // Companions + incubation eggs (before entering a cave so the guardian is spawned afterwards)
    let anchor = player.position;
    if (caveIndex != null) {
      const ent = this.world.caveEntrances[caveIndex];
      anchor = ent ? { x: ent.x, y: ent.y, z: ent.z } : this.world.spawnPoint;
    }
    this.creatures.load(data.creatures, anchor);

    // Restore cave state
    if (caveIndex != null) {
      this.caves.enter(caveIndex, player);
      // Put the player back exactly where they saved inside the cave.
      const pd = data.player || {};
      player.position.set(pd.x ?? 0, pd.y ?? player.position.y, pd.z ?? player.position.z);
      player.velocity.set(0, 0, 0);
      player.camYaw = pd.yaw ?? 0; player.camPitch = pd.pitch ?? -0.06; player.yaw = player.camYaw;
      player.onGround = true; player.inCave = true;
      this.inCave = true;
      this.caves.applyAtmosphere();
    } else {
      this.world.sky.update(0.0001, this._tmp.set(player.position.x, player.position.y + 2, player.position.z));
    }

    player._initialisedCam = false;
    player.refreshArmor(); player.refreshHeld();
    this.survival.syncWeight();
    this.world.updateGateVisuals(this.relicCount());
    this.world.updateChunks(player.position.x, player.position.z, true);
    this.ui.setActiveMission(this.missions.activeMission, this.missions);
    this.ui._hudCache.mission = '';
  }

  serialize() {
    const sky = this.world.sky;
    const mission = this.missions.activeMission;
    const biomeName = this.inCave ? (this.caves.spec?.name || 'Cave') : (BIOMES[this.world.currentBiome]?.name || 'Island');
    return {
      slot: this.slot,
      playTime: this.playTime,
      player: this.player.serialize(),
      survival: this.survival.serialize(),
      world: this.world.serialize(),
      creatures: this.creatures.serialize(),
      building: this.building.serialize(),
      crafting: this.crafting.serialize(),
      missions: this.missions.serialize(),
      journalPages: [...this.journalPages],
      caveProgress: this.caveProgress,
      caveIndex: this.caves.active ? this.caves.index : null,
      bossStarted: this.bossStarted,
      bossDefeated: this.bossDefeated,
      summary: {
        slot: this.slot,
        level: this.survival.level,
        day: sky.day,
        hour: sky.hour,
        biome: biomeName,
        mission: mission ? mission.title : 'Complete',
        tamed: this.creatures.tamedList.length,
        playTime: Math.floor(this.playTime),
        inCave: !!this.inCave,
        bossDefeated: !!this.bossDefeated,
      },
    };
  }

  saveGame(silent = false) {
    if (this.state === 'menu') return false;
    if (!this.survival || this.survival.dead) {
      if (!silent) this.ui.toast('You cannot save while dead.', 'warning', 2.2);
      return false;
    }
    const ok = this.saveSystem.save(this.slot, this.serialize());
    if (ok) {
      this._autoSaveT = 0;
      if (!silent) {
        this.ui.toast(`Expedition saved to Slot ${(this.slot | 0) + 1}.`, 'success', 2.5);
        this.audio.play('uiClick', { gain: 0.6 });
      }
    } else if (!silent) {
      this.ui.toast('Save failed — browser storage is unavailable or full.', 'warning', 3);
    }
    return ok;
  }

  saveToSlot(slot) {
    this.slot = slot | 0;
    return this.saveGame(false);
  }

  deleteSlot(slot) {
    this.saveSystem.delete(slot);
    this.audio.play('uiClose', { gain: 0.6 });
  }

  // -------------------------------------------------------------------------
  // Pause / resume / quit / screens
  // -------------------------------------------------------------------------
  pauseGame() {
    if (this.state !== 'playing') return;
    if (this.survival?.dead) return;
    if (this.ui.screen === 'victory') return;
    this.state = 'paused';
    this._pausedAt = performance.now();
    this.input.wantLock = false;
    this.input.releaseLock();
    this.input.clearAll();
    this.player.aiming = false;
    if (this.building.buildMode) this.building.exitBuildMode();
    this.ui.setPrompt(null);
    this.audio.setIntensity(0.08);
    this.ui.openScreen('pause');
    this.saveGame(true);
  }

  resumeGame() {
    if (this._quiet) return;
    const wasPaused = this.state === 'paused';
    const wasVictory = this.state === 'playing' && this.ui.screen === 'victory';
    if (!wasPaused && !wasVictory) return;
    if (this.survival.dead) return;
    this.state = 'playing';
    this.inMenu = false;
    this.ui.closeScreens();
    this.audio.init();
    this._applyAudioSettings();
    this.player.controlsEnabled = true;
    this.input.clearAll();
    this.input.wantLock = true;
    this.input.requestLock();
    this._lowFpsT = 0; this._perfAcc = 0; this._perfFrames = 0;
  }

  quitToMenu() {
    if (this.state === 'menu') return;
    const alive = this.survival && !this.survival.dead;
    if (alive) this.saveGame(true);
    if (this._victoryTimer) { clearTimeout(this._victoryTimer); this._victoryTimer = null; }
    // Switch state first so closing overlays does not ask for pointer lock again.
    this.state = 'menu';
    this.inMenu = true;
    if (this.building.buildMode) this.building.exitBuildMode();
    if (this.player.mount) { try { this.player.dismount(); } catch (_) { /* ignore */ } }
    if (this.caves.active) { this.caves.exit(this.player); }
    this.inCave = false;
    this.ui.closePage(true);
    this.ui.closeContainer(true);
    this.ui.closeBuildPalette(true);
    this.ui.closeJournal(true);
    if (this.ui.wheelOpen) this.ui.closeWheel();
    this.ui.closeScreens();
    this._enterMenu(true);
  }

  openSettings(from = 'menu') {
    const ui = this.ui;
    if (from === 'inGame') { this.input.wantLock = false; this.input.releaseLock(); ui.openScreen('settings', { back: 'inGame' }); }
    else if (from === 'pause' || this.state === 'paused') ui.openScreen('settings', { back: 'pause' });
    else if (this.state === 'playing') { this.input.wantLock = false; this.input.releaseLock(); ui.openScreen('settings', { back: 'inGame' }); }
    else ui.openScreen('settings', { back: 'menu' });
    this.input.clearAll();
  }

  openControls(from = 'menu') {
    const ui = this.ui;
    if (from === 'inGame') { this.input.wantLock = false; this.input.releaseLock(); ui.openScreen('controls', { back: 'inGame' }); }
    else if (from === 'pause' || this.state === 'paused') ui.openScreen('controls', { back: 'pause' });
    else if (this.state === 'playing') { this.input.wantLock = false; this.input.releaseLock(); ui.openScreen('controls', { back: 'inGame' }); }
    else ui.openScreen('controls', { back: 'menu' });
    this.input.clearAll();
  }

  onScreenBack() {
    const ui = this.ui;
    const cur = ui.screen;
    if (!cur) return;
    const back = ui.screenOpts?.back || null;
    if (cur === 'settings' || cur === 'controls' || cur === 'credits') {
      if (back === 'pause') { ui.openScreen('pause'); this.input.clearAll(); return; }
      if (back === 'inGame') {
        ui.closeScreens();
        this.input.clearAll();
        if (this.state === 'playing' && !ui.blocksGameplay()) { this.input.wantLock = true; this.input.requestLock(); }
        return;
      }
      ui.openScreen('menu');
      return;
    }
    if (cur === 'slots') { ui.openScreen('menu'); return; }
    if (cur === 'pause') { this.resumeGame(); return; }
    if (cur === 'victory') { this.resumeGame(); return; }
    // menu / death: nothing to go back to
  }

  respawnPlayer() {
    if (this.state === 'menu') return;
    if (this._victoryTimer) { clearTimeout(this._victoryTimer); this._victoryTimer = null; }
    if (this.caves.active) this.caves.exit(this.player);
    this.caves._hazardTick = 0;
    this.inCave = false;
    this.player.inCaveWater = false; this.player.icePatch = false;
    this.survival.respawn();
    const rp = this.building.getRespawnPos();
    if (rp) {
      this.player.position.set(rp.x, rp.y + 0.35, rp.z);
      this.player.velocity.set(0, 0, 0);
      this.player.onGround = false;
      this.ui.toast('You wake beside your bed, sore but alive.', 'success', 3.5);
    } else {
      this.player.resetAtSpawn();
      this.ui.toast('You wash ashore again, sore but alive.', 'success', 3.5);
    }
    this.player.mount = null; this.player.deathT = 0; this.player.controlsEnabled = true; this.player.aiming = false;
    this.player.crouching = false; this.player.swimming = false; this.player.diving = false; this.player.underwater = false;
    this.player._initialisedCam = false;
    this.player.model.visible = true;
    this.player.model.position.copy(this.player.position);
    this.survival.syncWeight();
    this.world.lastChunk = '';
    this.world.updateChunks(this.player.position.x, this.player.position.z, true);
    this.state = 'playing'; this.inMenu = false;
    this.ui.closeScreens();
    this.ui.showHud(true);
    this.ui.setPrompt(null);
    this.input.clearAll();
    this.input.wantLock = true; this.input.requestLock();
    this.audio.play('heal', { gain: 0.6 });
    this.effects.heal(this.player.getChestPosition(this._tmp).clone(), 16);
    this.saveGame(true);
  }

  // -------------------------------------------------------------------------
  // Gameplay callbacks from other systems
  // -------------------------------------------------------------------------
  discoverLandmark(lm) {
    if (!lm) return;
    if (this.world.discovered.has(lm.id)) return;
    this.world.discovered.add(lm.id);
    lm.discovered = true;
    const table = {
      ruin: { xp: 70, ins: 2 }, research: { xp: 60, ins: 1 }, vista: { xp: 55, ins: 1 }, pocket: { xp: 70, ins: 1 },
      journal: { xp: 50, ins: 1 }, nest: { xp: 60, ins: 1 },
    };
    const rw = table[lm.type] || { xp: 40, ins: 0 };
    this.survival.addXP(rw.xp);
    if (rw.ins) this.survival.insight += rw.ins;
    this.missions.record('discover', lm.type, 1, { silent: true });
    this.missions.record('discover', 'any', 1);
    const pos = new THREE.Vector3(lm.x, lm.y + 2, lm.z);
    this.effects.ring(pos, 0xffd27a, 1.2, lm.radius || 8, 0.9);
    this.effects.sparkle(pos, [0xffd27a, 0xffffff, 0xffb347]);
    if (!this._quiet) {
      this.audio.play('discover', { vol: 0.8 });
      const parts = [`+${rw.xp} XP`];
      if (rw.ins) parts.push(`+${rw.ins} Insight`);
      this.ui.banner(lm.name, `${LANDMARK_LABEL[lm.type] || 'Landmark'} discovered · ${parts.join(' · ')}`, 'discovery');
      this.ui.toast(`Discovered ${lm.name}`, 'success', 3.2);
    }
  }

  onLevelUp(level) {
    this.survival?.syncWeight();
    if (this._quiet) return;
    this.ui.banner('Level Up', `Level ${level} · +2 stat points · +1 insight`, 'levelup');
    this.ui.flashLevel();
    this.ui.toast(`Level ${level} reached! Spend stat points in the Survivor tab (Tab).`, 'success', 4.5);
    this.audio.play('levelUp', { vol: 0.9 });
    if (this.player) {
      const pos = this.player.getChestPosition(new THREE.Vector3());
      this.effects.ring(pos, 0xffd27a, 0.4, 5, 0.8);
      this.effects.ring(pos, 0xfff3c4, 0.2, 3, 0.55);
      this.effects.sparkle(pos, [0xffd27a, 0xfff5dc, 0xffb347]);
    }
    this.missions?.checkLevel();
  }

  onPlayerDeath(source = {}) {
    const ui = this.ui;
    if (ui.screen === 'death') return;
    this.player.aiming = false;
    if (this.building.buildMode) this.building.exitBuildMode();
    ui.closePage(true);
    ui.closeContainer(true);
    ui.closeBuildPalette(true);
    ui.closeJournal(true);
    if (ui.wheelOpen) { ui.wheelOpen = false; ui.el.wheel?.classList.add('hidden'); }
    this.interactTarget = null;
    ui.setPrompt(null);
    this.input.wantLock = false;
    this.input.releaseLock();
    this.input.clearAll();
    ui.openScreen('death', { cause: source });
    this.audio.play('death', { vol: 0.85 });
  }

  onBossDefeated(boss) {
    if (this.bossDefeated) return;
    this.bossDefeated = true;
    this._pendingBossSpawn = 0;
    // Spoils
    const gained = [];
    for (const [id, qty] of [['boss_heart', 1], ['prime_hide', 5], ['crystal', 4], ['ancient_dust', 4]]) {
      const left = this.player.give(id, qty, { silent: true });
      const got = qty - left;
      if (got > 0) gained.push(`${itemName(id)} ×${got}`);
    }
    this.survival.addXP(1200);
    this.survival.insight += 8;
    this.missions.record('kill', 'ashcrown', 1, { silent: true });
    this.missions.record('boss', 'ashcrown', 1);
    this.missions.checkCompletion();
    // Spectacle
    if (boss) {
      const pos = (boss.pos ? boss.pos.clone() : new THREE.Vector3()).add(new THREE.Vector3(0, 2, 0));
      this.effects.burst(pos, { count: 70, colors: [0xff8a3d, 0xffd27a, 0x4a4048, 0xffffff], speed: 13, life: 1.7, size: 0.65, gravity: -4, up: 2.6 });
      this.effects.ring(pos, 0xffd27a, 1, 26, 1.1);
      this.effects.sparkle(pos, [0xffd27a, 0xfff5dc, 0xff8a3d]);
      this.effects.shake(0.95);
      const corpse = boss;
      setTimeout(() => { try { this.creatures.removeCreature(corpse); } catch (_) { /* ignore */ } }, 2600);
    }
    this.audio.play('explosion', { vol: 0.8 });
    this.audio.play('relic', { vol: 0.9 });
    this.audio.play('levelUp', { vol: 0.7 });
    this.ui.banner('The Ashcrown Falls', 'The caldera is quiet. The island is yours.', 'boss');
    this.ui.toast(`Champion's spoils: ${gained.join(', ')} · +1200 XP · +8 Insight`, 'success', 8);
    this.world.updateGateVisuals(this.relicCount());
    this.saveGame(true);
    this._victoryTimer = setTimeout(() => {
      this._victoryTimer = null;
      if (this.state !== 'playing' || !this.bossDefeated || this.survival.dead) return;
      this.player.aiming = false;
      this.input.wantLock = false;
      this.input.releaseLock();
      this.input.clearAll();
      this.ui.openScreen('victory', {
        stats: { tamed: this.creatures.stats.tamed, kills: this.creatures.stats.killed + 1, bred: this.creatures.stats.bred },
      });
    }, 2000);
  }

  _startBossGate() {
    if (this.bossStarted || this.bossDefeated) return;
    if (this.relicCount() < 5) return;
    this.bossStarted = true;
    this.world.updateGateVisuals(this.relicCount());
    const gate = this.world.bossGate;
    if (gate) {
      const p = new THREE.Vector3(gate.x, gate.y + 5, gate.z);
      this.effects.ring(p, 0xff8a3d, 1, 18, 1.0);
      this.effects.ring(p, 0xffd27a, 0.4, 9, 0.6);
      this.effects.sparkle(p, [0xff8a3d, 0xffd27a, 0xffffff]);
      this.effects.shake(0.85);
    }
    this.audio.play('bossRoar', { vol: 0.85 });
    this.audio.play('relic', { vol: 0.8 });
    this.ui.banner('The Ashcrown Gate Opens', 'The caldera shudders. Something ancient has smelled blood.', 'boss');
    this.ui.toast('All five relics blaze in their sockets. Prepare for the Ashcrown.', 'warning', 5);
    this._pendingBossSpawn = 1.4;
    this.saveGame(true);
  }

  // -------------------------------------------------------------------------
  // Interaction (E)
  // -------------------------------------------------------------------------
  _detectInteraction() {
    const player = this.player;
    if (player.mount) return { type: 'dismount', label: `Dismount ${player.mount.displayName}`, key: 'E' };

    // 1) Player structures (storage, doors, beds)
    const bs = this.building.getInteraction(player);
    if (bs) return bs;

    // 2) Cave points of interest / overworld landmarks.
    // Landmarks take priority over companions so followers never block looting or reading pages.
    const inCave = !!this.caves.active;
    if (inCave) {
      const ci = this.caves.getInteraction(player);
      if (ci) return ci;
    } else {
      const lm = this._detectLandmarkInteraction(player);
      if (lm) return lm;
    }

    // 3) Creatures — aimed first, then nearest in reach
    let aimed = null;
    try { aimed = this.combat.getAimedCreatureInfo(inCave ? 22 : 18, {}); } catch (_) { aimed = null; }
    let c = null, cScore = Infinity;
    if (aimed && aimed.creature && !aimed.creature.dead) {
      c = aimed.creature;
      cScore = aimed.dist;
    }
    if (!c) {
      const reach = inCave ? 9 : 6.8;
      for (const cr of this.creatures.list) {
        if (cr.dead || cr === player.mount) continue;
        if (inCave ? cr.caveIndex == null : cr.caveIndex != null) continue;
        if (Math.abs(cr.pos.y - player.position.y) > 7) continue;
        const d = Math.hypot(cr.pos.x - player.position.x, cr.pos.z - player.position.z) - (cr.radius || 0) * 0.5;
        if (d < reach && d < cScore) { cScore = d; c = cr; }
      }
    }
    if (c) {
      if (c.tamed) {
        if (c.canRide()) return { type: 'ride', creature: c, label: `Ride ${c.displayName}`, sub: c.sp.name, key: 'E' };
        return {
          type: 'feedTamed', creature: c, label: `Feed ${c.displayName}`, key: 'E',
          sub: c.hp < c.maxHp - 0.5 ? `${Math.ceil(c.hp)}/${Math.ceil(c.maxHp)} HP` : c.favoriteName,
        };
      }
      if (c.isBoss || c.isGuardian) return null;
      if (!c.wild) return null;
      const method = c.sp?.tame?.method;
      const awakeKnockoutOnly = !c.knockedOut && method !== 'hand' && method !== 'none';
      return {
        type: 'feed', creature: c, key: 'E',
        label: awakeKnockoutOnly ? `Tranquilise ${c.displayName} first` : `Feed ${c.displayName}`,
        sub: c.favoriteName,
      };
    }
    if (inCave) return null;
    return null;
  }

  _detectLandmarkInteraction(player) {
    const world = this.world;
    let best = null, bestD = Infinity;
    for (const lm of world.landmarks) {
      const d = Math.hypot(lm.x - player.position.x, lm.z - player.position.z);
      if (d > 12) continue;
      let type = null, reachD = 0, label = '', sub = '', disabled = false;
      switch (lm.type) {
        case 'journal':
          if (world.looted.has(lm.id)) continue;
          type = 'journal'; reachD = 4.8; label = `Read ${lm.name}`; sub = 'Field Note';
          break;
        case 'nest': {
          if (world.looted.has(lm.id)) continue;
          const egg = getItem(lm.egg);
          type = 'nest'; reachD = 6.8; label = `Take ${egg ? egg.name : 'Egg'}`; sub = lm.name;
          break;
        }
        case 'ruin': case 'research':
          if (world.looted.has(lm.id)) continue;
          type = 'loot'; reachD = 6.8; label = `Search ${lm.name}`; sub = LANDMARK_LABEL[lm.type];
          break;
        case 'pocket':
          if (world.looted.has(lm.id)) continue;
          type = 'loot'; reachD = 5.4; label = `Open ${lm.name}`; sub = 'Hidden Cache';
          break;
        case 'cave':
          type = 'caveEnter'; reachD = 6.8; label = `Enter ${lm.name}`; sub = CAVE_SPECS[lm.caveIndex]?.themeName || '';
          break;
        case 'gate': {
          if (this.bossDefeated || this.bossStarted) continue;
          type = 'gate'; reachD = 9.2;
          const n = this.relicCount();
          if (n >= 5) { label = 'Open the Ashcrown Gate'; sub = 'All five relics resonate'; }
          else { label = 'Ashcrown Gate'; sub = `Sealed — relics ${n}/5`; disabled = true; }
          break;
        }
        default: continue;
      }
      if (type && d <= reachD && d < bestD) {
        bestD = d;
        best = { type, lm, label, sub, disabled, key: 'E' };
      }
    }
    return best;
  }

  _triggerInteraction(t) {
    if (!t) return;
    const player = this.player, ui = this.ui;
    switch (t.type) {
      case 'dismount': {
        const name = player.mount?.displayName || 'your mount';
        player.dismount();
        ui.toast(`You dismount ${name}.`, 'info', 2);
        break;
      }
      case 'ride': {
        const c = t.creature;
        if (!c || c.dead) break;
        if (player.mountCreature(c)) ui.toast(`You climb onto ${c.displayName}.`, 'success', 2.4);
        break;
      }
      case 'feed': {
        try { this.combat.feedCreature(t.creature); } catch (err) { console.warn('Feed failed', err); }
        break;
      }
      case 'feedTamed': this._feedTamed(t.creature); break;
      case 'structureStorage':
        this.input.clearAll();
        ui.openContainer(t.structure);
        break;
      case 'door':
        this.building.toggleDoor(t.structure);
        break;
      case 'sleep':
        this._sleep(t.structure);
        break;
      case 'caveRelic':
        this._takeRelic();
        break;
      case 'caveExit':
        this._exitCave();
        break;
      case 'journal':
        this._takeJournalPage(t.lm);
        break;
      case 'nest':
        this._takeNestEgg(t.lm);
        break;
      case 'loot':
        this._takeLoot(t.lm);
        break;
      case 'caveEnter':
        this._enterCaveFromLandmark(t.lm);
        break;
      case 'gate':
        if (t.disabled) {
          this.audio.play('uiError', { gain: 0.6 });
          ui.toast(`The Ashcrown Gate is sealed. Bring all five cave relics (${this.relicCount()}/5).`, 'warning', 4);
        } else this._startBossGate();
        break;
      default: break;
    }
  }

  _feedTamed(c) {
    if (!c || c.dead) return;
    const inv = this.player.inventory;
    const tam = c.sp.tame || {};
    const order = [tam.favorite, ...Object.keys(tam.foods || {})].filter(Boolean);
    const hpFull = c.hp >= c.maxHp - 0.5;
    const careFull = (c.care ?? 100) >= 99.5;
    if (hpFull && careFull) { this.ui.toast(`${c.displayName} is healthy and content.`, 'info', 2); return; }
    for (const id of order) {
      if (inv.countItem(id) > 0) {
        inv.removeItem(id, 1);
        const healAmt = Math.round(c.maxHp * 0.16) + 10;
        c.heal(healAmt);
        c.care = Math.min(100, (c.care ?? 100) + 8);
        this.audio.play('tameFeed', { gain: 0.7 });
        const p = c.pos.clone(); p.y += (c.model?.bodyCenterY || 1) * c.growth * 0.8;
        this.effects.heal(p, 12);
        this.ui.toast(`${c.displayName} enjoyed ${itemName(id)} (+${healAmt} HP, care ${Math.round(c.care)}%)`, 'success', 2.8);
        return;
      }
    }
    this.ui.toast(`${c.displayName} would love some ${c.favoriteName} — you have none in your pack.`, 'info', 3);
  }

  _sleep(st) {
    const sky = this.world.sky, s = this.survival;
    if (st) this.building.setRespawn(st);
    if (sky.hour >= 6.3) sky.day += 1;
    sky.setTime(6.3);
    sky.weatherTimer = 45;
    s.health = s.maxHealth; s.stamina = s.maxStamina; s.torpor = 0; s.oxygen = s.maxOxygen; s.temperature = 37;
    s.effects = { bleed: 0, poison: 0, burn: 0, fear: 0 };
    s.food = Math.min(100, s.food + 14); s.water = Math.min(100, s.water + 14);
    this.player.aiming = false;
    this.audio.play('sleep', { gain: 0.8 });
    this.ui.flashHeal();
    this.ui.banner(`Day ${sky.day}`, 'You wake at dawn, rested and healed', 'success');
    this.ui.toast(`Rested in ${st?.def?.name || 'camp'} — respawn point set. Game saved.`, 'success', 4);
    this.saveGame(true);
  }

  _takeRelic() {
    const cav = this.caves;
    if (!cav.spec || !cav.active) return;
    const id = cav.spec.relic;
    if (cav._relicTaken) return;
    if (this.player.inventory.canAdd(id, 1, true) < 1) {
      this.ui.toast('Your pack is full — free a slot to carry the relic.', 'warning', 3);
      this.audio.play('uiError', { gain: 0.5 });
      return;
    }
    const got = cav.takeRelic();
    if (!got) return;
    this.player.inventory.addItem(got, 1, {});
    const spec = cav.spec;
    this.survival.addXP(120);
    this.survival.insight += 2;
    this.missions.record('relic', spec.id, 1, { silent: true });
    this.missions.record('relic', 'any', 1);
    this.world.updateGateVisuals(this.relicCount());
    this.world.discovered.add(`cave_${cav.index}`);
    this.audio.play('pickup', { gain: 0.7 });
    this.ui.toast(`${spec.relicName} claimed (${this.relicCount()}/5) · +120 XP · +2 Insight`, 'relic', 5);
    this.saveGame(true);
  }

  _enterCaveFromLandmark(lm) {
    if (this.caves.active) return;
    this.player.aiming = false;
    if (this.building.buildMode) this.building.exitBuildMode();
    this.caves.enter(lm.caveIndex, this.player);
    if (!this.caves.active) return;
    // Face into the cave (-Z) and snap the camera to the entrance.
    this.player.camYaw = 0; this.player.yaw = 0; this.player.camPitch = -0.05;
    this.player._initialisedCam = false;
    this.player.onGround = true; this.player.inCave = true;
    this.inCave = true;
    this.input.clearAll();
  }

  _exitCave() {
    if (!this.caves.active) return;
    this.caves.exit(this.player);
    this.inCave = false;
    this.player._initialisedCam = false;
    this.player.onGround = false;
    this.player.inCaveWater = false; this.player.icePatch = false;
    this.input.clearAll();
    if (this.bossStarted && !this.bossDefeated && !this.creatures.boss) this._pendingBossSpawn = 1.5;
  }

  _takeJournalPage(lm) {
    if (!lm || this.world.looted.has(lm.id)) return;
    const idx = lm.pageIndex;
    this.world.looted.add(lm.id);
    this.world.discovered.add(lm.id);
    lm.discovered = true;
    this.journalPages.add(idx);
    this.world.applyLandmarkStates();
    const rw = { xp: 50, ins: 1 };
    this.survival.addXP(rw.xp);
    this.survival.insight += rw.ins;
    this.missions.record('journal', 'any', 1);
    const pos = new THREE.Vector3(lm.x, lm.y + 1.2, lm.z);
    this.effects.sparkle(pos, [0xffe6a8, 0xffffff, 0xffd27a]);
    this.effects.ring(pos, 0xffe6a8, 0.3, 3.5, 0.6);
    this.audio.play('journal', { gain: 0.8 });
    this.audio.play('pickup', { gain: 0.6 });
    this.ui.toast(`Field note recovered (${this.journalPages.size}/${JOURNAL_PAGES.length}) · +${rw.xp} XP · +${rw.ins} Insight`, 'success', 4);
    this.ui.openPage(idx);
    this.input.clearAll();
  }

  _takeNestEgg(lm) {
    if (!lm || this.world.looted.has(lm.id)) return;
    const egg = lm.egg;
    const def = getItem(egg);
    if (!def) return;
    const left = this.player.give(egg, 1, { silent: true });
    if (left > 0) {
      this.ui.toast(`You can't carry the ${def.name} right now.`, 'warning', 2.6);
      this.audio.play('uiError', { gain: 0.5 });
      return;
    }
    this.world.looted.add(lm.id);
    this.world.discovered.add(lm.id);
    lm.discovered = true;
    this.world.applyLandmarkStates();
    this.survival.addXP(60);
    this.survival.insight += 1;
    this.missions.checkCompletion();
    const pos = new THREE.Vector3(lm.x, lm.y + 1, lm.z);
    this.effects.ring(pos, 0x95e08a, 0.3, 3.5, 0.6);
    this.effects.sparkle(pos, [0x95e08a, 0xfff2c4, 0xffffff]);
    this.audio.play('pickup', { gain: 0.8 });
    this.ui.toast(`Took ${def.name} from ${lm.name} · +60 XP · +1 Insight`, 'loot', 4);
  }

  _takeLoot(lm) {
    if (!lm || this.world.looted.has(lm.id)) return;
    const source = Array.isArray(lm.loot) ? lm.loot : [];
    const gained = [];
    const remaining = [];
    let anyGot = false;
    for (const [id, qty] of source) {
      const def = getItem(id);
      if (!def) continue;
      const left = this.player.give(id, qty, { silent: true });
      const got = qty - left;
      if (got > 0) { anyGot = true; gained.push(`${def.name} ×${got}`); }
      if (left > 0) remaining.push([id, left]);
    }
    if (!anyGot) {
      this.ui.toast('Your pack is full or too heavy to carry any of it.', 'warning', 2.8);
      this.audio.play('uiError', { gain: 0.5 });
      return;
    }
    lm.loot = remaining;
    this.world.discovered.add(lm.id);
    lm.discovered = true;
    if (remaining.length === 0) this.world.looted.add(lm.id);
    this.world.applyLandmarkStates();
    const isPocket = lm.type === 'pocket';
    const xp = isPocket ? 70 : 55, ins = isPocket ? 1 : 0;
    this.survival.addXP(xp);
    if (ins) this.survival.insight += ins;
    this.missions.checkCompletion();
    const pos = new THREE.Vector3(lm.x, lm.y + 1.2, lm.z);
    this.effects.ring(pos, isPocket ? 0xc59bff : 0xffd27a, 0.4, 4, 0.6);
    this.effects.sparkle(pos, [0xffd27a, 0xffffff, 0xc59bff]);
    this.audio.play('chest', { gain: 0.8 });
    this.audio.play('pickup', { gain: 0.6 });
    const bonus = [`+${xp} XP`]; if (ins) bonus.push(`+${ins} Insight`);
    if (remaining.length > 0) bonus.push('some loot left behind');
    this.ui.toast(`${lm.name}: ${gained.join(', ')} · ${bonus.join(' · ')}`, 'loot', 5);
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------
  _frame(now) {
    requestAnimationFrame((t) => this._frame(t));
    if (!this._lastFrame) this._lastFrame = now;
    const rawDt = (now - this._lastFrame) / 1000;
    this._lastFrame = now;
    const dt = clamp(rawDt > 0 ? rawDt : 0.0001, 0.0001, 0.05);
    try {
      this._tick(dt, now, rawDt);
    } catch (err) {
      console.error('Frame error:', err);
    } finally {
      this.input.endFrame();
    }
  }

  _tick(dt, now, rawDt) {
    if (this.state === 'menu') { this._tickMenu(dt, rawDt); return; }
    if (this.state === 'paused') { this._tickPaused(dt, now); return; }
    this._tickPlaying(dt, now, rawDt);
  }

  _tickMenu(dt, rawDt) {
    // Keep the attract fly-over & sky in sync with the streaming focus.
    const a = this.world.time * 0.045;
    this.world.currentBiome = landBiomeAt(60 + Math.cos(a) * 520, 140 + Math.sin(a) * 520);
    this.world.updateAttract(dt);
    this._updateMenuCamera();
    this.effects.update(dt);
    this._updateAudio(dt, true);
    this._updatePerf(rawDt);
    this.ui.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _tickPaused(dt, now) {
    const ui = this.ui, input = this.input;
    if (ui.screen === 'pause') {
      if (input.hit('Escape') && now - this._pausedAt > 300) this.resumeGame();
    } else if (ui.screen === 'settings' || ui.screen === 'controls' || ui.screen === 'credits' || ui.screen === 'slots') {
      if (input.hit('Escape') && now - this._pausedAt > 250) this.onScreenBack();
    }
    if (this.state !== 'paused') return; // resumed this frame
    this.audio.setIntensity(0.08);
    this.audio.update(dt);
    this.ui.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _tickPlaying(dt, now, rawDt) {
    this._handlePlayingKeys(now);
    if (this.state === 'paused') {
      // Esc paused the game this frame — draw the freshly opened pause screen.
      this.audio.setIntensity(0.08);
      this.audio.update(dt);
      this.ui.update(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const ui = this.ui, player = this.player, surv = this.survival, input = this.input;
    const blocked = ui.blocksGameplay();
    const dead = surv.dead;
    if (blocked && this.building.buildMode) this.building.exitBuildMode();

    if (!dead) {
      this.playTime += dt;
      this._autoSaveT += dt;
      if (this._autoSaveT >= 60) { this._autoSaveT = 0; this.saveGame(true); }
    }

    // Delayed boss entrance at the caldera gate
    if (this._pendingBossSpawn > 0) {
      this._pendingBossSpawn -= dt;
      if (this._pendingBossSpawn <= 0) {
        this._pendingBossSpawn = 0;
        const boss = this.creatures.spawnBoss();
        if (boss) {
          ui.banner('Ashcrown', 'The Crown of Ash rises from the caldera', 'boss');
          this.audio.play('bossRoar', { vol: 1 });
          this.effects.shake(0.6);
        }
      }
    }

    // ---- Player control / camera
    if (!blocked && !dead) {
      player.aiming = input.mouseDown(2) && !this.building.buildMode;
      player.update(dt);
    } else {
      player.aiming = false;
      player.updateVisuals(dt);
    }

    // ---- Combat / tools / building placement
    this.combat.update(dt);
    if (!blocked && !surv.dead) {
      const held = player.heldItem;
      if (this.building.buildMode) {
        if (input.mouseHit(0)) this.combat.tryPrimary();
        if (input.mouseHit(2)) {
          this.building.exitBuildMode();
          ui.toast('Build mode cancelled.', 'info', 1.6);
        }
      } else {
        const continuous = !!player.mount || !held || held.useKind === 'weapon';
        if (continuous ? input.mouseDown(0) : input.mouseHit(0)) this.combat.tryPrimary();
      }
    }
    // Mouse wheel: cycle build options or hotbar slots
    if (input.wheel !== 0 && !blocked && !surv.dead) {
      const dir = Math.sign(input.wheel);
      if (this.building.buildMode) this.building.cycleOption(dir);
      else if (!ui.wheelOpen) { player.cycleHotbar(dir); player.refreshHeld(); }
    }

    // ---- World, caves, creatures, survival, crafting, building
    if (this.caves.active) {
      this.caves.update(dt, player);
    } else {
      this.world.update(dt, player.position);
      if (this.world.currentBiome === 'volcano' && !this._volcanoSeen) {
        this._volcanoSeen = true;
        this.missions.record('biome', 'volcano', 1);
      }
    }
    this.creatures.update(dt);
    if (!surv.dead) this.survival.update(dt);
    this.crafting.update(dt);
    this.building.update(dt);
    this.missions.checkLevel();
    // Some sources (harvesting, loot, taming rewards...) record progress silently; sweep for completions.
    this._missionTick = (this._missionTick || 0) - dt;
    if (this._missionTick <= 0) {
      this._missionTick = 0.35;
      if (!this.survival.dead) this.missions.checkCompletion();
    }

    // ---- Interaction prompt + E
    if (!blocked && !this.survival.dead) {
      const target = this._detectInteraction();
      this.interactTarget = target;
      ui.setPrompt(target ? { key: target.key || 'E', label: target.label, sub: target.sub, disabled: !!target.disabled } : null);
      if (target && input.hit('KeyE')) this._triggerInteraction(this._detectInteraction() || target);
    } else if (this.interactTarget !== null || ui._prompt) {
      this.interactTarget = null;
      ui.setPrompt(null);
    }

    // ---- Effects, camera shake, audio, HUD
    this.effects.update(dt);
    const sh = this.effects.getShake(dt);
    if (sh.x || sh.y || sh.roll) {
      this.camera.position.x += sh.x;
      this.camera.position.y += sh.y;
      this.camera.rotateZ(sh.roll);
    }
    this._updateAudio(dt, false);
    this._updatePerf(rawDt);
    ui.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _openOverlay(fn) {
    this.input.clearAll();
    this.input.mdx = 0; this.input.mdy = 0;
    fn();
    if (!this.ui.blocksGameplay()) {
      this.input.wantLock = true;
      this.input.requestLock();
    }
  }

  _handlePlayingKeys(now) {
    const input = this.input, ui = this.ui, player = this.player;
    const key = (c) => input.hit(c);
    const dead = this.survival.dead;

    // A modal screen opened from gameplay (controls help, victory): Esc closes it.
    if (ui.screen) {
      if (ui.screen === 'controls' && (key('Escape') || key('KeyH'))) { this.onScreenBack(); return; }
      if (ui.screen === 'victory' && key('Escape')) { this.resumeGame(); return; }
      return;
    }

    // Whistle wheel
    if (ui.wheelOpen) {
      if (key('Escape') || key('KeyQ')) { ui.closeWheel(); return; }
      for (let i = 0; i < 10; i++) {
        const code = i === 9 ? 'Digit0' : `Digit${i + 1}`;
        if (key(code)) {
          const ord = WHISTLE_ORDERS[i];
          if (ord) ui.applyWhistleById(ord.id);
          return;
        }
      }
      return;
    }

    // Journal page reader
    if (ui.pageOpen) {
      if (key('Escape')) ui.closePage();
      return;
    }

    // Build palette
    if (ui.buildPaletteOpen) {
      if (key('Escape') || key('KeyB')) ui.closeBuildPalette();
      return;
    }

    // Storage container
    if (ui.containerOpen) {
      if (key('Escape') || key('KeyE')) ui.closeContainer();
      return;
    }

    // Field journal
    if (ui.journalOpen) {
      if (key('Escape') || key('Tab')) { ui.closeJournal(); return; }
      if (!ui.journalState.renamingId) {
        for (let i = 0; i < JOURNAL_TABS.length; i++) {
          if (key(`Digit${i + 1}`)) {
            ui.journalTab = JOURNAL_TABS[i];
            ui.picked = null; ui.hideTooltip(); ui._lastHoverTip = '';
            ui.renderJournal();
            return;
          }
        }
        if (key('KeyM')) { ui.journalTab = 'map'; ui.picked = null; ui.renderJournal(); return; }
        if (key('KeyF')) { ui.journalTab = 'creatures'; ui.journalState.creatureTab = 'roster'; ui.renderJournal(); return; }
        if (key('KeyC')) { ui.journalTab = 'crafting'; ui.renderJournal(); return; }
      }
      return;
    }

    if (dead) return;

    // ----- Normal gameplay keys -----
    if (key('Escape')) { this.pauseGame(); return; }
    if (key('Tab')) { this._openOverlay(() => ui.openJournal()); return; }
    if (key('KeyM')) { this._openOverlay(() => ui.openJournal('map')); return; }
    if (key('KeyF')) {
      this._openOverlay(() => { ui.journalState.creatureTab = 'roster'; ui.openJournal('creatures'); });
      return;
    }
    if (key('KeyQ')) { this._openOverlay(() => ui.openWheel()); return; }
    if (key('KeyB')) {
      if (this.building.buildMode) {
        this.building.exitBuildMode();
        ui.toast('Build mode cancelled.', 'info', 1.6);
      } else this._openOverlay(() => ui.openBuildPalette());
      return;
    }
    if (key('KeyH')) { this.openControls('inGame'); return; }
    if (key('KeyV')) {
      player.firstPerson = !player.firstPerson;
      ui.toast(player.firstPerson ? 'First-person view' : 'Third-person view', 'info', 1.4);
    }
    if (key('KeyX')) this.combat.cycleAmmo();
    if (key('KeyR') && this.building.buildMode) this.building.rotateBuild();
    for (let i = 0; i < 8; i++) {
      if (key(`Digit${i + 1}`)) { player.selectHotbar(i); player.refreshHeld(); break; }
    }
  }

  _updateAudio(dt, menu) {
    const audio = this.audio;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    this._audioRight.set(e[0], 0, e[2]);
    if (this._audioRight.lengthSq() < 1e-6) this._audioRight.set(1, 0, 0); else this._audioRight.normalize();
    audio.setListener(cam.position, this._audioRight, this.player ? this.player.camYaw : 0);

    const sky = this.world.sky;
    const caveOn = !menu && !!this.caves.active;
    const wmap = { clear: 'clear', fog: 'fog', rain: 'rain', storm: 'thunderstorm' };
    if (caveOn) {
      audio.setBiome(this.caves.spec?.theme || 'cave');
      audio.setWeather('clear');
    } else {
      audio.setBiome(this.world.currentBiome || 'plains');
      audio.setWeather(wmap[sky.weather] || 'clear');
    }
    audio.setNight(!!sky.isNight);
    audio.setInCave(caveOn);

    if (menu) {
      audio.setIntensity(0.12);
    } else {
      this._musicScanT -= dt;
      if (this._musicScanT <= 0) {
        this._musicScanT = 0.5;
        let near = 0;
        const p = this.player.position;
        for (const c of this.creatures.list) {
          if (c.dead || !c.wild || c.tamed) continue;
          if ((c.caveIndex != null) !== caveOn) continue;
          if (!(c.aggro || c.state === 'chase' || c.state === 'attack')) continue;
          const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
          if (d < 36) near = Math.max(near, 0.74 * (1 - d / 55));
        }
        this._nearHostile = near;
      }
      const boss = this.creatures.boss;
      const intensity = this.survival.dead ? 0.05 : (boss && !boss.dead ? 1 : Math.max(caveOn ? 0.4 : 0.12, this._nearHostile));
      audio.setIntensity(intensity);
    }
    audio.update(dt);
  }

  _updatePerf(rawDt) {
    if (!(rawDt > 0) || rawDt > 1.5) { this._perfAcc = 0; this._perfFrames = 0; return; }
    this._perfAcc += rawDt; this._perfFrames++;
    if (this._perfAcc < 0.5) return;
    const fps = this._perfFrames / this._perfAcc;
    this._perfAcc = 0; this._perfFrames = 0; this._fps = fps;
    const st = this.settings;
    if (this.ui.el.fps) {
      this.ui.el.fps.classList.toggle('hidden', !st.showFps);
      if (st.showFps) this.ui.fpsText(`${Math.round(fps)} FPS · ${QUALITY_PRESETS[st.quality]?.name || st.quality}`);
    }
    if (this.state !== 'playing' || document.hidden) return;
    const blocked = this.ui.blocksGameplay();
    if (st.autoStepDown && this.playTime > 6 && !blocked && !this.survival.dead && fps < 22) {
      this._lowFpsT += 0.5;
      if (this._lowFpsT >= 7) {
        this._lowFpsT = 0;
        const lower = nextLowerQuality(st.quality);
        if (lower) {
          this.setQuality(lower);
          this.ui.toast(`Low frame rate — graphics quality lowered to ${QUALITY_PRESETS[lower].name}.`, 'info', 4.5);
          this.saveSystem.saveSettings(this.settings);
        }
      }
    } else if (fps >= 25 || blocked) {
      this._lowFpsT = 0;
    }
  }

  // -------------------------------------------------------------------------
  // Pointer lock / tab visibility / persistence
  // -------------------------------------------------------------------------
  _onLockChange(locked) {
    if (locked) { this.input.wantLock = true; return; }
    // Unexpected pointer-lock loss while playing (Esc, alt-tab) pauses the expedition.
    if (this.state === 'playing' && !this.survival.dead && !this.ui.blocksGameplay()) this.pauseGame();
  }

  _onHidden() {
    if (this.state === 'menu') return;
    if (this.survival?.dead) return;
    if (this.state === 'playing' && !this.ui.blocksGameplay()) this.pauseGame();
    else this.saveGame(true);
  }

  _persistOnExit() {
    if (this.state === 'menu') return;
    if (!this.survival || this.survival.dead) return;
    this.saveGame(true);
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
async function boot() {
  try {
    const game = new Game();
    window.__game = game;
    await game.init();
  } catch (err) {
    console.error('Primal Survival failed to start:', err);
    const sub = document.getElementById('loading-sub');
    const msg = document.getElementById('loading-msg');
    const bar = document.querySelector('#loading-screen .ld-bar');
    if (bar) bar.style.display = 'none';
    if (sub) sub.textContent = 'The island could not wake.';
    if (msg) {
      msg.textContent = `Startup error: ${err && err.message ? err.message : err}. Make sure WebGL is enabled and the game is opened through a local HTTP server (run baslat.bat or serve.mjs).`;
    }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
