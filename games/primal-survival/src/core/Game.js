import * as THREE from 'three';
import { settings, storage } from './Settings.js';
import { applyLanguage, t } from './I18n.js';
import { SceneManager, U } from './SceneManager.js';
import { AssetManager } from './AssetManager.js';
import { InputManager } from './InputManager.js';
import { TimeManager } from './TimeManager.js';
import { SaveManager } from './SaveManager.js';
import { AudioManager } from './AudioManager.js';
import { EffectsSystem } from './EffectsSystem.js';
import { InteractionSystem } from './InteractionSystem.js';
import { Emitter, SpatialHash, dist2D } from './Utils.js';
import { WorldGenerator } from '../world/WorldGenerator.js';
import { WorldEvents } from '../world/WorldEvents.js';
import { BiomeManager, BIOMES, B } from '../world/BiomeManager.js';
import { Terrain } from '../world/Terrain.js';
import { Grass } from '../world/Grass.js';
import { Water } from '../world/Water.js';
import { ResourceSpawner } from '../world/ResourceSpawner.js';
import { Vegetation } from '../world/Vegetation.js';
import { Landmarks } from '../world/Landmarks.js';
import { Caves, CAVES } from '../world/Caves.js';
import { ITEMS } from '../items/ItemDatabase.js';
import { ItemModels } from '../items/ItemModels.js';
import { LootSystem } from '../items/LootSystem.js';
import { initCreatureMaterials } from '../dinosaurs/DinosaurModel.js';
import { SPECIES } from '../dinosaurs/SpeciesDatabase.js';
import { DinosaurManager } from '../dinosaurs/DinosaurManager.js';
import { DinosaurBreeding } from '../dinosaurs/DinosaurBreeding.js';
import { CommandSystem } from '../dinosaurs/CommandSystem.js';
import { Player } from '../player/Player.js';
import { CameraController } from '../player/CameraController.js';
import { RidingSystem } from '../player/RidingSystem.js';
import { WeatherManager } from '../survival/WeatherManager.js';
import { GatheringSystem } from '../survival/GatheringSystem.js';
import { Progression } from '../survival/Progression.js';
import { CraftingSystem } from '../crafting/CraftingSystem.js';
import { BuildingSystem } from '../building/BuildingSystem.js';
import { CombatSystem } from '../combat/CombatSystem.js';
import { MissionManager } from '../missions/MissionManager.js';
import { UIManager } from '../ui/UIManager.js';
import { MapRenderer } from '../ui/MapRenderer.js';
export class Game {
  constructor(canvas) { this.canvas = canvas; this.running = false; this.paused = false; this.frame = 0; this.dt = 0; this.items = ITEMS; this.settings = settings; this.seed = 1337; this.playtime = 0; this.saveName = 'Castaway'; this.zone = null; this.look = { x: 0, y: 0 }; this.menuT = 0; this.sandbox = false; this.photo = false; this.qT = 0; this.qF = 0; this.autoQ = false; this.clock = performance.now(); }
  // ---------- boot ----------
  async boot(progress) {
    const step = async (v, t) => { progress(v, t); await new Promise(r => setTimeout(r)); }; await step(.02, 'Waking the renderer'); this.autoQuality(); this.sm = new SceneManager(this.canvas); this.camera = new CameraController(this); this.assets = new AssetManager(); await this.assets.load(k => progress(.03 + k * .1, 'Loading textures')); this.gen = new WorldGenerator(this.seed); let last = 0; await this.gen.generate(async (v, t) => { const n = performance.now(); if (n - last > 60) { last = n; await step(.14 + v * .42, t); } });
    this.events = new Emitter(); this.time = new TimeManager(); this.colliders = new SpatialHash(8); this.biomes = new BiomeManager(this.gen); this.input = new InputManager(this.canvas); this.audio = new AudioManager(this); this.save = new SaveManager(this); this.ui = new UIManager(this); await step(.57, 'Laying the ground'); this.terrain = new Terrain(this); this.grass = new Grass(this); this.water = new Water(this); this.fx = new EffectsSystem(this); await step(.64, 'Planting the jungle'); this.spawner = new ResourceSpawner(this); this.veg = new Vegetation(this); initCreatureMaterials(this.assets); this.itemModels = new ItemModels(this); await step(.7, 'Carving tools'); await this.itemModels.makeIcons(v => step(.7 + v * .12, 'Carving tools')); await step(.83, 'Raising the ruins'); this.loot = new LootSystem(this); this.landmarks = new Landmarks(this); this.caves = new Caves(this); this.building = new BuildingSystem(this); this.weather = new WeatherManager(this); this.createState(); await step(.9, 'Drawing the map'); this.map = new MapRenderer(this); applyLanguage(); this.ui.init(); this.applySettings(false); this.input.onKey = (c, e) => { if (c === 'Tab' && this.ui.menu.m) return; this.ui.key(c, e); }; this.input.onUnlock = () => { if (this.running && !this.paused && !this.ui.current && !this.ui.menu.m && !this.ui.menu.d) this.pause(); }; addEventListener('beforeunload', () => { if (this.running && !this.player.dead && settings.autosave) this.save.save(true); }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.running && !this.paused) this.pause(); }); await step(.94, 'Waking the herds'); this.enterMenu(); for (let i = 0; i < 40; i++) this.terrain.update(this.player.pos.x, this.player.pos.z, 12); this.tick(.016); this.sm.renderer.compile(this.sm.scene, this.sm.camera); await step(1, 'Ready'); this.clock = performance.now(); this.loop();
  }
  autoQuality() {
    // Otomatik kalite izleme açıktır; oyuncu Ayarlar'dan kaliteyi elle seçtiyse (qLock) ona dokunulmaz.
    const saved = storage.get('primal.settings');
    if (saved) { try { if (JSON.parse(saved).qLock) { this.autoQ = false; return; } } catch (e) { /* bozuk ayar: otomatik devam */ } }
    this.autoQ = true;
    if (saved) return;
    try {
      const g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'), n = e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL) || '') : '';
      g?.getExtension('WEBGL_lose_context')?.loseContext();
      // Yazılım / sanal GPU -> low; güçlü masaüstü GPU -> high; diğerleri (dahili GPU, bilinmeyen) -> medium.
      settings.quality = /swiftshader|llvmpipe|software|basic render|virtualbox|vmware|hyper-v/i.test(n) ? 'low'
        : /intel/i.test(n) ? (/arc/i.test(n) ? 'high' : 'medium')
        : /nvidia|geforce|rtx|gtx|quadro|radeon\s*(rx|pro)|apple\s*m\d/i.test(n) ? 'high'
        : 'medium';
    } catch (e) { settings.quality = 'medium'; }
  }
  // Fresh gameplay state. World objects persist; everything the player can change is rebuilt.
  createState() {
    this.ui.menu.d?.remove(); this.ui.menu.d = null;
    if (this.player) { this.sm.scene.remove(this.player.model.root); this.sm.camera.remove(this.player.view.root); if (this.player.torch) this.sm.removeLight(this.player.torch); for (const d of this.dinos.list.slice()) this.dinos.remove(d); for (const e of this.breeding.eggs.slice()) this.breeding.removeEgg(e); for (const s of this.building.list.slice()) { s.inv = null; } while (this.building.list.length) { const s = this.building.list[0]; this.building.destroy(s, true); } while (this.combat.proj.live.length) this.combat.proj.kill(0); this.caves.leaveCurrent(); this.loot.leaveCave(); for (const b of this.loot.bags) this.sm.scene.remove(b.mesh); this.loot.bags = []; this.loot.load({ opened: {}, stolen: {}, read: [], bags: [] }); for (const c of this.loot.containers) c.inv = null; for (const c of this.caves.built.values()) this.caves.group.remove(c.group); this.caves.built.clear(); this.caves.broken.clear(); this.veg.depleted.clear(); for (const l of this.veg.chunks.values()) for (const it of l) { it.dead = false; it.hp = undefined; this.veg.addCollider(it); } this.veg.dirty = true; }
    this.events = new Emitter(); this.time.total = new TimeManager().total; this.time.scale = 1; this.zone = null; this.deathMark = null; this.lastOutside = null; this.playtime = 0; this.progress = new Progression(this); this.gathering = new GatheringSystem(this); this.combat = this.combat || new CombatSystem(this); this.dinos = new DinosaurManager(this); this.breeding = new DinosaurBreeding(this); this.player = new Player(this); this.crafting = new CraftingSystem(this); this.riding = new RidingSystem(this); this.commands = new CommandSystem(this); this.interact = new InteractionSystem(this); this.missions = new MissionManager(this); this.weather.load({ type: 'clear', left: 260, cloud: .2, rain: 0, wind: .25, fog: 0 }); this.worldEvents = new WorldEvents(this); if (this.map) { this.map.fog.fill(0); this.map.way = null; this.map.dirty = true; } if (this.ui.hud) this.ui.dirtyTracker();
  }
  enterMenu() { this.running = false; this.paused = false; this.player.dead = true; this.player.pos.set(95, 0, 430); this.player.pos.y = this.gen.heightAt(95, 430); this.player.model.root.visible = false; this.time.total = 1500 * (17.6 / 24); this.menuT = 0; const at = (sp, x, z, n) => this.dinos.spawnHerd(sp, x, z, n, 12); at('trike', 78, 402, 2); at('parasaur', 104, 388, 4); at('bronto', 52, 350, 1); at('stego', 120, 372, 1); this.ui.showHud(false); this.ui.menu.main(); this.input.setEnabled(false); }
  // ---------- session control ----------
  begin() { this.ui.menu.closeMain(); this.ui.showHud(true); this.running = true; this.paused = false; this.camera.snap = true; this.input.pressed.clear(); this.input.setEnabled(true); this.qT = 0; this.qF = 0; }
  // Prewarm runs in short slices so the loading screen keeps painting and the page stays responsive.
  async prewarm() {
    const p = this.player.pos; if (this.zone) return;
    for (let i = 0; i < 60; i++) { this.terrain.update(p.x, p.z, 14); if (i % 5 === 4) await new Promise(r => setTimeout(r)); }
    for (let i = 0; i < 26; i++) { this.dinos.populate(true); if (i % 4 === 3) await new Promise(r => setTimeout(r)); }
  }
  // The click that starts a session is a user gesture: ask for pointer lock right away, before the async prewarm can
  // outlive the browser's activation window.
  start(fn) { this.ui.fade(true, t('The tide comes in…')); this.audio.init(); this.input.requestLock(); setTimeout(async () => { fn(); await this.prewarm(); this.begin(); setTimeout(() => this.ui.fade(false), 350); }, 480); }
  newGame(slot, name, sandbox) { this.save.slot = slot; this.save.lastSaved = 0; this.start(() => { this.sandbox = !!sandbox; this.createState(); this.saveName = name; const s = this.gen.start, p = this.player; p.pos.set(s.x, s.y, s.z); p.ctrl.fallTop = s.y; this.camera.yaw = .35; this.camera.pitch = -.08; p.yaw = this.camera.yaw + Math.PI; this.dinos.spawnHerd('dodo', s.x + 16, s.z - 26, 4, 2); this.dinos.spawnHerd('parasaur', s.x - 34, s.z - 60, 3, 3); this.save.timer = 0; setTimeout(() => { this.ui.notify('Gather fiber, stones and wood along the shore. Press I for your pack.', 'info'); this.save.save(true); }, 2500); }); }
  loadGame(slot) { const d = this.save.peek(slot); if (!d) return this.ui.menu.main(); this.save.slot = slot; this.save.lastSaved = d.meta.saved || 0; this.start(() => { this.createState(); this.restore(d); }); }
  pause() { if (!this.running || this.paused || this.player.dead) return; if (this.photo) this.togglePhoto(); this.paused = true; this.ui.radial.close(false); if (this.ui.current) this.ui.close(); this.input.setEnabled(false); this.ui.menu.pause(); }
  resume() { this.paused = false; if (!this.running) return; this.ui.showHud(true); this.input.setEnabled(true); }
  quit() { this.save.save(true); this.running = false; this.ui.fade(true); setTimeout(() => { this.createState(); this.enterMenu(); this.ui.fade(false); }, 450); }
  serialize() { const s = this.player.serialize(); return { meta: { day: this.time.day, playtime: Math.round(this.playtime), saved: Date.now(), place: this.placeName() }, player: { level: this.progress.level, ...s }, zone: this.zone, out: this.lastOutside, death: this.deathMark, time: Math.round(this.time.total * 10) / 10, weather: this.weather.serialize(), progress: this.progress.serialize(), missions: this.missions.serialize(), crafting: this.crafting.serialize(), tames: this.dinos.serialize(), seen: [...this.dinos.seen], graves: this.dinos.graves, eggs: this.breeding.serialize(), structures: this.building.serialize(), nodes: this.veg.serialize(), loot: this.loot.serialize(), caves: this.caves.serialize(), map: this.map.serialize(), events: this.worldEvents.serialize(), sandbox: !!this.sandbox }; }
  restore(d) {
    this.sandbox = !!d.sandbox; this.worldEvents.load(d.events); this.saveName = d.name; this.time.total = d.time; this.playtime = d.meta.playtime; this.weather.load(d.weather); this.progress.load(d.progress); this.missions.load(d.missions); this.crafting.load(d.crafting); this.dinos.seen = new Set(d.seen); this.dinos.graves = d.graves || []; this.map.load(d.map); this.deathMark = d.death; this.lastOutside = d.out; for (const k of d.caves) this.caves.broken.add(k); this.loot.load(d.loot); this.veg.restore(d.nodes); for (const [k, l] of this.veg.chunks) for (const it of l) if (this.veg.depleted.has(it.id)) { it.dead = true; if (it.col) { this.colliders.remove(it.col); it.col = null; } } this.veg.dirty = true; this.building.load(d.structures); if (d.zone) this.goInside(d.zone); for (const t of d.tames) this.dinos.spawn(t); for (const e of d.eggs || []) this.breeding.addEgg(e); this.player.load(d.player); if (d.player.stats.hp <= 0) { this.player.stats.hp = 30; this.player.respawn(); } this.ui.dirtyTracker();
  }
  // ---------- world queries ----------
  zoneOf(p) { return p.x > 2500 ? this.caves.idAt(p.x) : null; }
  baseGround(x, z) { return x > 2500 ? this.caves.floorAt(x, z) : this.gen.heightAt(x, z); }
  groundAt(x, z, top = 1e4) { return x > 2500 ? this.caves.floorAt(x, z) : Math.max(this.gen.heightAt(x, z), this.building.floorAt(x, z, top)); }
  normalAt(x, z, o) { if (x > 2500) { o.x = o.z = 0; o.y = 1; return o; } return this.gen.normalAt(x, z, o); }
  waterLevelAt(p) { return p.x > 2500 ? this.caves.waterAt(p.x, p.z) : this.gen.waterAt(p.x, p.z); }
  airTempAt(p) { return this.zone ? CAVES[this.zone].temp : this.biomes.airTemperature(p.x, p.y, p.z, this.time.daylight, this.weather); }
  surfaceAt(p) { if (this.zone) return 'rock'; const f = this.building.floorAt(p.x, p.z, p.y + .5); if (f > this.gen.heightAt(p.x, p.z) + .1) { return 'wood'; } return { [B.BEACH]: 'sand', [B.OCEAN]: 'sand', [B.SNOW]: 'snow', [B.MOUNTAIN]: 'rock', [B.VOLCANIC]: 'rock', [B.BADLANDS]: 'sand', [B.SWAMP]: 'mud' }[this.gen.biomeAt(p.x, p.z)] || 'grass'; }
  noise(p, r, kind) { this.dinos.hearNoise(p, r, kind); }
  speciesName(sp) { return SPECIES[sp].name; }
  placeName() { if (this.zone) return CAVES[this.zone].name; const p = this.player.pos; for (const q of this.gen.places) if (this.missions.found.has(q.id) && dist2D(p, q) < (q.radius || Math.max(q.pad, 22) + 14)) return q.name; return BIOMES[this.gen.biomeAt(p.x, p.z)].name; }
  // ---------- caves ----------
  goInside(id) { this.caves.enter(id, true); this.loot.enterCave(this.caves.cur); }
  enterCave(x) { const p = this.player, near = this.dinos.tames().filter(d => d.distP < 26 && d.order.mode === 'follow' && d.radius < 1.25 && d.def.group !== 'aquatic' && !d.rider); this.ui.fade(true, x.place.name); this.input.setEnabled(false); setTimeout(() => { this.lastOutside = { x: x.out.x, z: x.out.z, yaw: x.out.yaw }; this.goInside(x.cave); const s = this.caves.cur.start; p.pos.set(s.x, this.caves.floorAt(s.x, s.z), s.z); p.ctrl.vel.set(0, 0, 0); p.ctrl.fallTop = p.pos.y; this.camera.yaw = s.yaw + Math.PI; this.camera.snap = true; near.forEach((d, i) => { const a = i * 1.7; d.pos.set(s.x + Math.sin(a) * 3, s.y, s.z + Math.cos(a) * 3); this.caves.resolve(d.pos, .6); d.pos.y = this.caves.floorAt(d.pos.x, d.pos.z); d.zone = x.cave; d.mode = 'ground'; d.ai.reset(); }); this.ui.banner(this.caves.cur.D.name, 'Something moves in the dark'); this.events.emit('cave', x.cave); this.ui.fade(false); this.input.setEnabled(true); }, 520); }
  exitCave(now) { const go = () => { const id = this.zone, o = this.lastOutside || this.gen.start, p = this.player; this.caves.leaveCurrent(); this.loot.leaveCave(); p.pos.set(o.x, this.gen.heightAt(o.x, o.z), o.z); p.ctrl.vel.set(0, 0, 0); p.ctrl.fallTop = p.pos.y; if (o.yaw !== undefined) this.camera.yaw = o.yaw + Math.PI; this.camera.snap = true; let i = 0; for (const d of this.dinos.list.slice()) if (d.zone === id) { if (d.tamed && (d.order.mode === 'follow' || now)) { const a = i++ * 1.9; d.zone = null; d.pos.set(o.x + Math.sin(a) * 4, 0, o.z + Math.cos(a) * 4); d.pos.y = this.gen.heightAt(d.pos.x, d.pos.z); d.ai.reset(); } else if (!d.tamed) this.dinos.remove(d); } for (let k = 0; k < 40; k++) this.terrain.update(p.pos.x, p.pos.z, 14); }; if (now) return go(); this.ui.fade(true); this.input.setEnabled(false); setTimeout(() => { go(); this.ui.fade(false); this.input.setEnabled(true); }, 480); }
  // ---------- settings ----------
  applySettings(full) {
    this.audio.applyVolumes(); document.body.dataset.colorblind = settings.colorblind && settings.colorblind !== 'off' ? settings.colorblind : '';
    document.documentElement.style.setProperty('--ui-zoom', { small: .9, normal: 1, large: 1.15, xlarge: 1.3 }[settings.uiScale] || 1);
    if (full) { this.sm.applySettings(); this.grass.rebuild(); this.veg.dirty = true; this.autoQ = false; }
  }
  // Swaps interface and data language in place, then refreshes whatever is on screen.
  setLanguage() { applyLanguage(); this.applySettings(false); if (this.ui.current) this.ui.refresh(); this.ui.dirtyTracker?.(); }
  // Photo mode hides the HUD and the first-person hands so screenshots are clean.
  togglePhoto() { this.photo = !this.photo; this.ui.showHud(!this.photo); }
  // Oyun içinde FPS 4 saniyelik pencerede 28'in altındaysa kaliteyi bir kademe düşürür, seçimi hatırlar ve ölçmeye devam eder.
  watchPerf(dt) {
    if (!this.autoQ || document.hidden) return;
    this.qT += dt; this.qF++;
    if (this.qT < 4) return;
    const fps = this.qF / this.qT, order = ['low', 'medium', 'high', 'ultra'], i = order.indexOf(settings.quality);
    this.qT = this.qF = 0;
    if (fps < 28 && i > 0) {
      settings.quality = order[i - 1];
      this.applySettings(true);
      this.autoQ = true; // yeni kademeyi de ölç
      settings.save();   // seçimi kalıcı yap (sonraki açılışlar akıcı başlasın)
      const q = settings.quality;
      this.ui.notify(t('Graphics set to {q} for a smoother frame rate', { q: t(q[0].toUpperCase() + q.slice(1)) }), 'info');
    } else this.autoQ = false;
  }
  // ---------- frame ----------
  loop() { requestAnimationFrame(() => this.loop()); const n = performance.now(), raw = (n - this.clock) / 1000; this.clock = n; if (raw <= 0 || this.manual) return; try { this.tick(Math.min(raw, .06)); if (this.running && !this.paused) this.watchPerf(raw); } catch (e) { if (!this.err || this.err !== e.message) { this.err = e.message; console.error(e); } } }
  controls() { const i = this.input, p = this.player; if (!i.enabled || p.dead) return; if (i.hit('KeyV')) this.camera.toggle(); if (i.hit('KeyP')) this.togglePhoto(); if (i.hit('PadNext')) p.select((Math.max(p.sel, -1) + 1) % 10); if (i.hit('PadPrev')) p.select((Math.max(p.sel, -1) + 9) % 10); for (let k = 0; k < 10; k++) if (i.hit('Digit' + (k + 1) % 10)) p.select(k); const R = this.ui.radial; if (i.hit('KeyT') && !this.building.placing) R.open(this.interact.cur?.d?.tamed ? this.interact.cur.d : null); if (R.active) { R.move(this.look); this.look = { x: 0, y: 0 }; if (!i.down('KeyT')) R.close(true); } }
  tick(dt) {
    this.dt = dt; this.frame++; const p = this.player, cam = this.sm.camera; this.look = this.input.look(dt);
    if (!this.paused) {
      this.time.update(this.running ? dt : dt * .15); this.weather.update(dt); if (this.running) { this.playtime += dt; this.controls(); p.update(dt); if (this.zone) this.caves.update(dt); this.crafting.update(dt); this.missions.update(dt); this.loot.update(dt); this.interact.update(dt); this.worldEvents.update(dt); this.save.update(dt, settings.autosave && !p.dead); }
      this.dinos.update(dt); if (this.running) this.breeding.update(dt); this.building.update(dt); this.combat.update(dt); this.fx.update(dt);
      if (this.running) this.camera.update(dt, this.look); else this.menuCamera(dt);
    }
    if (!this.zone) this.terrain.update(p.pos.x, p.pos.z, 3); this.veg.update(this.paused ? 0 : dt, cam.position, this.camera.yaw); U.uPlayer.value.copy(p.pos); const cw = this.waterLevelAt(cam.position), under = cam.position.y < cw && !(this.zone && this.caves.cur?.D.lava); this.grass.update(cam.position, !this.zone && !under); this.water.update(cam, !!this.zone); this.landmarks.update(cam.position, !!this.zone); this.terrainVisible(!this.zone);
    const b = this.zone ? BIOMES[B.CAVE] : BIOMES[this.gen.biomeAt(p.pos.x, p.pos.z)]; this.sm.update(dt, { time: this.time, weather: this.zone ? { ...ZW, wind: .1 } : { cloud: this.weather.cloud, rain: this.weather.local || 0, wind: this.weather.wind, fog: this.weather.fog }, biome: b, focus: p.pos, underwater: under, depth: cw - cam.position.y, waterFog: .028 + (b.id === 'swamp' ? .05 : 0), hurt: 0, cave: this.zone ? CAVES[this.zone].env : null }); this.audio.update(dt); if (this.running) this.ui.update(dt); this.sm.render(); this.input.endFrame();
  }
  terrainVisible(v) { if (this._tv === v) return; this._tv = v; this.terrain.setVisible?.(v); }
  menuCamera(dt) { this.menuT += dt; const a = 2.75 + Math.sin(this.menuT * .035) * .42, c = this.sm.camera, x = 95, z = 432, y = this.gen.heightAt(x, z) + 2.5; c.position.set(x + Math.sin(this.menuT * .05) * 3, y + Math.sin(this.menuT * .13) * .2, z); this.camera.yaw = a - 2.4; c.rotation.set(.03, this.camera.yaw, 0, 'YXZ'); c.updateMatrixWorld(); }
}
const ZW = { cloud: 0, rain: 0, wind: .1, fog: 0 };
