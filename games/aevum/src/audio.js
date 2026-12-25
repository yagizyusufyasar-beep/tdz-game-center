// Aevum audio manager. Web Audio API, real recorded samples only (see assets/sfx/LICENSES.md).
// Never throws: missing files / missing AudioContext simply result in silence.

import { fetchAsset } from './cdn.js';
import { tr, LANG } from './i18n.js';
import { UNITS } from './data.js';
import { VO_GROUPS, VO_COUNTS } from './voice-lines.js';

const BASE = 'sfx/';   // (under assets/: from jsDelivr on the live site, src/cdn.js)

const sfxN = (n, k) => Array.from({ length: k }, (_, i) => n + (i + 1));   // n1 ... nk
const bt = (n, k) => Array.from({ length: k }, (_, i) => 'bt_' + n + (i + 1));   // the battle recordings of one group

// Logical sound -> { files, vol, cat, minGap (s), pitch (+- fraction), range (world tiles, 0 = non positional) }
export const SOUNDS = {
  // gathering
  // (chop2 / chop3 were dropped 2026-11-13: hissy recordings, most of their energy above 4 kHz - the owner's "gırç gırç")
  // (owner 2026-12-20: chop1 replaced by his three Pixabay picks, one at random per hit; chop1 stays in assets)
  chop:      { files: ['chop4', 'chop5', 'chop6'], vol: 0.34, minGap: 0.3, range: 34, pitch: 0.1 },
  // (owner 2026-12-22: a real pickaxe on rock; gold keeps the old thuds) work: booked on the drawn swing, see _swingIn
  pickStone: { files: sfxN('mine_stone', 8), vol: 0.62, minGap: 0.38, range: 32, pitch: 0.03, work: 1 },
  pickGold:  { files: ['thud1', 'thud2', 'thud3'], vol: 0.2, minGap: 0.5, range: 30, rate: 0.85, work: 1 },
  rustle:    { files: ['rustle1', 'rustle2', 'rustle3'], vol: 0.3, minGap: 0.3, range: 28 },
  deposit:   { files: ['coins1', 'coins2'], vol: 0.05, minGap: 1.5, range: 26 },
  // building
  // (2026-11-13: solid wooden knocks; hammer1-3 were creaky door-close recordings, the owner's "gırç" while building)
  // (owner 2026-12-22: soft real wooden knocks instead of those)
  hammer:    { files: sfxN('build_wood', 7), vol: 0.62, minGap: 0.38, range: 32, pitch: 0.03, work: 1 },
  buildDone: { files: ['hammer4', 'bld_hit2'], vol: 0.72, minGap: 0.3, range: 60 },   // (latch: a hissy metal latch, dropped)
  treeFall:  { files: ['creak1', 'creak2'], vol: 0.6, minGap: 0.3, range: 40 },
  // combat (owner 2026-12-22: every battle sound replaced by new real recordings, bt_*.mp3, see LICENSES.md). Each file
  // starts at the blow itself, so play() with a delay lands it on the frame where the weapon meets its target (CONTACT).
  // combat: 1 = small voice, shares MAX_COMBAT (a nearer blow takes the place of a farther one), 2 = big one-shot, never dropped
  // melee contact, picked by attacker / target in attach()
  swordClash:  { files: bt('sword', 10), vol: 0.56, minGap: 0.05, range: 40, pitch: 0.05, combat: 1 },
  heavyClang:  { files: bt('heavy', 6), vol: 0.56, minGap: 0.05, range: 42, pitch: 0.05, combat: 1 },
  spearHit:    { files: bt('spear', 8), vol: 0.5, minGap: 0.05, range: 40, pitch: 0.06, combat: 1 },
  armorHit:    { files: bt('shield', 7), vol: 0.5, minGap: 0.05, range: 40, pitch: 0.06, combat: 1 },
  fleshHit:    { files: bt('flesh', 8), vol: 0.5, minGap: 0.05, range: 38, pitch: 0.06, combat: 1 },
  cavHit:      { files: bt('cav', 5), vol: 0.56, minGap: 0.06, range: 42, pitch: 0.06, combat: 1 },
  toolHit:     { files: bt('tool', 4), vol: 0.5, minGap: 0.07, range: 36, pitch: 0.06, combat: 1 },
  bldHit:      { files: bt('build', 5), vol: 0.48, minGap: 0.07, range: 40, pitch: 0.06, combat: 1 },
  ram:         { files: bt('ram', 4), vol: 0.6, minGap: 0.12, range: 52, pitch: 0.05, combat: 2 },
  swing:       { files: bt('swing', 5), vol: 0.42, minGap: 0.16, range: 26, pitch: 0.08, combat: 1 },
  // ranged release: one shot per archer / gunner, so a line of them makes its own volley
  bow:         { files: bt('bow', 8), vol: 0.5, minGap: 0.035, range: 38, pitch: 0.07, combat: 1 },
  crossbow:    { files: bt('xbow', 4), vol: 0.45, minGap: 0.05, range: 40, pitch: 0.06, combat: 1 },
  musket:      { files: bt('musket', 6), vol: 0.52, minGap: 0.05, range: 60, pitch: 0.06, combat: 1 },
  rifle:       { files: bt('rifle', 5), vol: 0.48, minGap: 0.05, range: 60, pitch: 0.06, combat: 1 },
  cannon:      { files: bt('cannon', 4), vol: 0.62, minGap: 0.1, range: 80, pitch: 0.06, combat: 2 },
  catapult:    { files: bt('catapult', 4), vol: 0.55, minGap: 0.12, range: 50, pitch: 0.05, combat: 1 },
  // projectile impacts
  arrowHit:    { files: bt('arrow', 6), vol: 0.42, minGap: 0.05, range: 34, pitch: 0.07, combat: 1 },
  stoneCrash:  { files: bt('stone', 4), vol: 0.6, minGap: 0.1, range: 62, pitch: 0.06, combat: 2 },
  explosion:   { files: bt('blast', 4), vol: 0.62, minGap: 0.12, range: 80, pitch: 0.06, combat: 2 },
  // deaths: the cry with the blow, the body on the ground when its fall ends
  death:       { files: bt('die', 13), vol: 0.5, minGap: 0.22, range: 38, pitch: 0.06, combat: 1 },
  deathF:      { files: bt('dief', 4), vol: 0.45, minGap: 0.22, range: 36, pitch: 0.05, combat: 1 },
  bodyFall:    { files: bt('fall', 4), vol: 0.5, minGap: 0.09, range: 30, pitch: 0.08, combat: 1 },
  horseCry:    { files: bt('horse', 4), vol: 0.5, minGap: 0.8, range: 44, pitch: 0.05, combat: 1 },
  battleCry:   { files: bt('cry', 3), vol: 0.5, minGap: 20, range: 60, pitch: 0.03, combat: 2 },
  shipSink:    { files: bt('ship', 2), vol: 0.7, minGap: 0.5, range: 70, pitch: 0.05, combat: 2 },
  wreck:       { files: bt('wreck', 2), vol: 0.6, minGap: 0.25, range: 60, pitch: 0.06, combat: 2 },
  collapseSmall: { files: bt('house', 3), vol: 0.65, minGap: 0.3, range: 65, pitch: 0.05, combat: 2 },
  collapseLarge: { files: bt('ruin', 2), vol: 0.7, minGap: 0.4, range: 78, pitch: 0.04, combat: 2 },
  // the dragon of the Danger Zone (dragon: 1 = fetched only for a match that has one)
  dragonCall: { files: ['dragon_call'], vol: 0.8, minGap: 20, range: 0, pitch: 0, combat: 2, dragon: 1 },   // far away, with the warning
  dragonRoar: { files: sfxN('dragon_roar', 2), vol: 0.9, minGap: 5, range: 75, pitch: 0.03, combat: 2, dragon: 1 },
  dragonHuff: { files: sfxN('dragon_huff', 2), vol: 0.75, minGap: 3, range: 55, pitch: 0.04, combat: 2, dragon: 1 },
  dragonFire: { files: sfxN('dragon_fire', 3), vol: 0.85, minGap: 4, range: 62, pitch: 0.04, combat: 2, dragon: 1 },
  dragonWing: { files: sfxN('dragon_wing', 3), vol: 0.6, minGap: 0.6, range: 40, pitch: 0.06, combat: 2, dragon: 1 },
  fire:      { files: ['fire1'], vol: 0.4, minGap: 1.0, range: 40 },
  // production / progress
  trained:   { files: ['equip1', 'equip2'], vol: 0.45, minGap: 0.3, range: 50 },
  researched:{ files: ['k_bell'], vol: 0.5, minGap: 0.5, range: 0 },
  quest:     { files: ['k_cash'], vol: 0.55, minGap: 0.5, range: 0 },
  questBell: { files: ['bells'], vol: 0.4, minGap: 0.5, range: 0 },
  ageHorn:   { files: ['horn_age'], vol: 0.9, minGap: 2, range: 0, pitch: 0 },
  ageRiser:  { files: ['k_riser'], vol: 0.5, minGap: 2, range: 0, pitch: 0 },
  ageBoom:   { files: ['impact_big', 'k_boom'], vol: 0.8, minGap: 2, range: 0, pitch: 0 },
  enemyAge:  { files: ['horn_alarm'], vol: 0.3, minGap: 5, range: 0, rate: 0.85 },
  // under attack (owner 2026-11-14: not noticed): the low horn blown twice at full level over a deep drum boom
  alarm:     { files: ['horn_alarm'], vol: 1.0, minGap: 8, range: 0, pitch: 0 },
  alarm2:    { files: ['horn_alarm'], vol: 0.85, minGap: 8, range: 0, pitch: 0, rate: 0.94 },
  alarmDrum: { files: ['k_boom'], vol: 0.6, minGap: 8, range: 0, pitch: 0 },
  gameWon:   { files: ['horn_end'], vol: 0.9, minGap: 5, range: 0, pitch: 0 },
  gameLost:  { files: ['horn_end'], vol: 0.9, minGap: 5, range: 0, pitch: 0, rate: 0.8 },
  notify:    { files: ['k_hud'], vol: 0.3, minGap: 0.6, range: 0 },
  invite:    { files: ['bells'], vol: 0.8, minGap: 3, range: 0, pitch: 0 },   // a friend's invite while the tab is hidden
  trade:     { files: ['k_coin', 'coins1'], vol: 0.5, minGap: 0.15, range: 0 },
  // (owner 2026-12-18: the birds taking off - the 'furrr' heard since the first version - is gone for good)
  step:      { files: ['step1', 'step2', 'step3'], vol: 0.2, minGap: 0.12, range: 22 },
  // ships / railway (existing files only, quiet and rate limited)
  board:     { files: ['step1', 'step2', 'step3'], vol: 0.14, minGap: 0.35, range: 24 },
  trainCoin: { files: ['coins2'], vol: 0.12, minGap: 5, range: 40 },
  // interface
  ui_click:  { files: ['click_a', 'click_b'], vol: 0.5, minGap: 0.04, range: 0, cat: 'ui', rotate: true, pitch: 0.02 },
  ui_select: { files: ['k_tick'], vol: 0.2, minGap: 0.15, range: 0, cat: 'ui' },
  ui_command:{ files: ['click_a', 'click_b'], vol: 0.2, minGap: 0.05, rotate: true, pitch: 0.02, range: 0, cat: 'ui' },
  ui_order:  { files: ['click_a', 'click_b'], lead: { click_a: 0.036, click_b: 0.072 }, vol: 0.2, minGap: 0.05, rotate: true, pitch: 0.02, range: 0, cat: 'ui' },   // (right-click orders: the same clicks with the quiet head skipped, crisper; menus keep ui_command)
  ui_error:  { files: ['mclick'], vol: 0.6, minGap: 0.15, range: 0, cat: 'ui', rate: 0.75 },
  // laying a foundation (owner 2026-11-13: "güzel bir ses"): a deep thud, then earth and gravel settling (see ui())
  ui_place:  { files: ['k_hit'], vol: 0.62, minGap: 0.1, range: 0, cat: 'ui', pitch: 0.04 },
  ui_placeGravel: { files: ['stone_crash2'], vol: 0.3, minGap: 0.1, range: 0, cat: 'ui', rate: 0.82, pitch: 0.05 },
  ui_chat:   { files: ['dclick7'], vol: 0.8, minGap: 0.25, range: 0, cat: 'ui', rate: 1.12 },   // a map flare
  // (owner 2026-12-19: "mesaj gelince bildirim sesi") someone else's message: in-game chat, lobby chat, a private message, the global chat
  msg:       { files: ['equip2'], vol: 0.7, minGap: 1.2, range: 0, cat: 'notif', pitch: 0 },   // (owner picked the armour sound: "çok güzelmiş")
  lobbyJoin: { files: ['bells'], vol: 0.6, minGap: 0.8, range: 0, cat: 'notif', pitch: 0 },   // another player joined our multiplayer lobby
};

// What is loaded when (2026-12-01: the page fetched and decoded all 99 effect files and then 123 voice lines at boot,
// 222 requests next to the modules and models the menu was waiting for):
// - at boot only MENU_SOUNDS, the few sounds the menu itself plays;
// - the rest (every other effect, the ambient beds, then the voice lines) a few at a time once the menu has been up
//   for a moment (loadRest), or at once when a match starts before that (attach);
// - a sound that is asked for before its file is there starts that file's download and is skipped that one time.
const MENU_SOUNDS = ['ui_click', 'ui_select', 'ui_command', 'ui_order', 'ui_error', 'ui_chat', 'msg', 'lobbyJoin', 'invite', 'notify'];
const REST_AFTER_MS = 3000;          // the menu's head start before the background loading begins
const REST_PAR = 3, REST_PAR_NOW = 12;   // files at a time: in the background / when a match needs them

// (wind removed 2026-11-13: the owner did not want the constant wind bed - its crackle was the "gırç" too)
// (owner 2026-11-23: "oyunu daha canlı hissettir", very quiet, like soft white noise) the world's beds: they follow what
// the camera looks at: woods, your own village, open grass, water. AMB_MAX: each bed's top level under the ambient volume.
const AMBIENT = { water: 'amb_water', forest: 'amb_forest', village: 'amb_village', meadow: 'amb_meadow', rain: 'amb_rain', gust: 'amb_gust' };
// (owner 2026-11-23: the meadow's wind got tiring after a while) meadow halved
// (owner 2026-12-23: "çok hafif" rain and wind) rain sounds only while a shower is on the screen (renderer.rain, set by
// mood.js); the wind is never a constant bed again (it got tiring): one soft gust now and then, silence in between
const AMB_MAX = { forest: 0.16, village: 0.13, meadow: 0.05, rain: 0.14, gust: 0.1 };
const GUST = { first: [12, 25], rest: [28, 65], rise: 3.5, hold: [1.5, 4], fall: 5 };   // seconds
const CATS = ['master', 'sfx', 'voice', 'ambient', 'ui', 'notif', 'music'];
const DEFAULT_VOL = { master: 0.8, sfx: 0.9, voice: 0.9, ambient: 0.5, ui: 0.7, notif: 0.6, music: 0.7 };
// Muzik kapali (yerel surum): menu ve savas muzigi hic yuklenmez/calinmaz. Ses efektleri calismaya devam eder.
const MUSIC_ENABLED = false;
// battle music (owner 2026-11-23): starts when an enemy attacks you, stays under the game, fades out a while after the
// fighting stops. MUSIC_LEVEL is the track's own level under the 'music' volume; the file streams (no 60 MB decode).
const BATTLE_TRACK = 'music/empires-at-war.m4a';
const MUSIC_LEVEL = 0.32, MUSIC_IN = 2.0, MUSIC_OUT = 3.5, MUSIC_HOLD = 25;
// main menu music (owner 2026-11-23): plays while the menu (its background battle) is up, fades out when a game starts
const MENU_TRACK = 'music/echoes-of-legend.m4a', MENU_LEVEL = 0.45;
const LS_KEY = 'aevum.volume';
const MAX_VOICES = 14;
const MAX_COMBAT = 14;  // simultaneous small combat voices (combat: 1); beyond that the nearest / loudest ones are heard
// when the weapon meets the target after the 'attack' event (the event is the start of the swing), read off the
// animations in render/entities.js: a sword arm passes the target at 0.17 s, a spear thrust peaks at 0.17 s, the ram's
// log at 0.25 s; the catapult's arm is up at 0.2 s (its recording has 0.12 s of ropes before the thump); a body lies at 0.5 s
const CONTACT = 0.17, RAM_CONTACT = 0.25, CATAPULT_LEAD = 0.05, BODY_DOWN = 0.46;
// the battle's bed (many men fighting) and the horses' hooves: their level follows how much of it is near the camera
const WAR_BEDS = { war: 'bt_war', hooves: 'bt_hooves', steps: 'mv_steps', march: 'mv_march', wheels: 'mv_wheels' };
// (owner 2026-12-23: soldiers and cannons moved without a sound) a few men on foot: 'steps'; a troop: 'march' takes over; guns, rams, catapults and carts: 'wheels'
const STEP_LEVEL = 0.62, MARCH_LEVEL = 0.32, WHEEL_LEVEL = 0.3, WHEEL_UNITS = { ram: 1, catapult: 1, cannon: 1, artillery: 1, tradecart: 1 };
const WORKER_STEP = 0.5, WORKER_MOST = 2.2;   // workers walk all match long: lighter than soldiers, and a busy town never sounds like a marching army
const WAR_TAU = 2.5, WAR_FROM = 7, WAR_FULL = 60, WAR_LEVEL = 0.62, HOOF_LEVEL = 0.5;   // (WAR_*: blows struck near the camera in the last seconds)
const CRY_AT = 11, CRY_REST = 40;   // a charge cry once a fight has grown to this size, then a pause

const CANNON_UNITS = { cannon: 1, artillery: 1, galleon: 1, ironclad: 1 };
const CAV_UNITS = { lightcav: 1, knight: 1, cuirassier: 1 };
const SPEAR_UNITS = { spearman: 1, bayonet: 1 }, HEAVY_UNITS = { heavyinf: 1 }, RIFLE_UNITS = { rifleman: 1, sharpshooter: 1 };
const SIEGE_UNITS = { ram: 1, catapult: 1, cannon: 1, artillery: 1, train: 1 };
// unarmoured / lightly armoured targets: melee on them sounds like a body hit, not steel on steel
const SOFT_UNITS = { villager: 1, archer: 1, crossbow: 1, tradecart: 1, musketeer: 1, longbow: 1, healer: 1, rifleman: 1, sharpshooter: 1 };
// the only sounds played while the tab is hidden (the game keeps running there): alerts, not the battle itself
const BACKGROUND_SOUNDS = { invite: 1, msg: 1, lobbyJoin: 1, alarm: 1, alarm2: 1, alarmDrum: 1, dragonCall: 1, notify: 1, gameWon: 1, gameLost: 1 };

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.gains = {};
    this.volumes = Object.assign({}, DEFAULT_VOL);
    this.listener = { x: 0, z: 0, dist: 40 };
    this.lastPlay = {}; this._booked = {};
    this.rot = {};
    this.voices = 0;
    this.cVoices = 0;
    this._cv = [];          // the small combat voices playing now
    this._war = 0; this._warT = 0; this._cryT = -99;
    this.lastFile = {};
    this.game = null;
    this._subs = [];
    this._amb = {};
    this._ambStarted = false;
    this._ambTimer = null;
    this._ready = false;
    this._req = new Map();   // file -> the promise of its one load (kept: a file is never asked for twice)
    this._restQ = null; this._restRun = 0; this._restPar = 0;
    this.background = false;
    this._hushed = false;   // the trailer window is open: the master output is held at zero (hush)
    try {
      const raw = (typeof localStorage !== 'undefined') && localStorage.getItem(LS_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        for (const c of CATS) if (typeof o[c] === 'number') this.volumes[c] = Math.min(1, Math.max(0, o[c]));
      }
    } catch (e) { /* ignore */ }
  }

  async init() {
    try {
      if (!this.ctx) {
        const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return;
        this.ctx = new AC();
        const ctx = this.ctx;
        this.gains.master = ctx.createGain();
        // Gentle limiter so big moments (age up, explosions) do not clip.
        let out = ctx.destination;
        try {
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 6;
          comp.attack.value = 0.003; comp.release.value = 0.2;
          comp.connect(ctx.destination);
          out = comp;
        } catch (e) { /* ignore */ }
        this.gains.master.connect(out);
        for (const c of ['sfx', 'voice', 'ambient', 'ui', 'notif', 'music']) {
          this.gains[c] = ctx.createGain();
          this.gains[c].connect(this.gains.master);
        }
        // the battle has a limiter of its own: forty swords must not push the voices and the alarms down
        this.gains.combat = ctx.createGain();
        let cOut = this.gains.sfx;
        try {
          const cc = ctx.createDynamicsCompressor();
          cc.threshold.value = -16; cc.knee.value = 10; cc.ratio.value = 4; cc.attack.value = 0.002; cc.release.value = 0.14;
          cc.connect(cOut); cOut = cc;
        } catch (e) { /* ignore */ }
        this.gains.combat.connect(cOut);
        for (const c of CATS) this.gains[c].gain.value = c === 'master' && this._hushed ? 0 : this.volumes[c];
      }
      if (this._initStarted) return;
      this._initStarted = true;

      // only the menu's own sounds now; everything else after the menu had its head start (see MENU_SOUNDS)
      const names = new Set();
      for (const k of MENU_SOUNDS) for (const f of SOUNDS[k].files) names.add(f);
      if (typeof setTimeout === 'function') setTimeout(() => this._idle(() => this.loadRest(false)), REST_AFTER_MS);
      await Promise.all([...names].map((n) => this._load(n)));
    } catch (e) {
      // never throw
    }
  }

  _idle(fn) {
    try {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 4000 }); else setTimeout(fn, 1);
    } catch (e) { /* ignore */ }
  }

  // load every sound that is not here yet: the effects in SOUNDS' order, the ambient beds, then the voice lines.
  // now: a match is starting (many at a time); else in the background (a few at a time, the menu stays fluid)
  loadRest(now) {
    try {
      if (!this.ctx || this._ready) return;
      this._restPar = Math.max(this._restPar, now ? REST_PAR_NOW : REST_PAR);
      if (!this._restQ) {
        const q = [], seen = new Set();
        const add = (f) => { if (!seen.has(f)) { seen.add(f); q.push(f); } };
        for (const k in SOUNDS) if (!SOUNDS[k].dragon) for (const f of SOUNDS[k].files) add(f);
        for (const k in AMBIENT) add(AMBIENT[k]);
        for (const k in WAR_BEDS) add(WAR_BEDS[k]);
        this._restQ = q;
      }
      this._restPump();
    } catch (e) { /* never throw */ }
  }
  _restPump() {
    const q = this._restQ;
    while (this._restRun < this._restPar && q.length) {
      const n = q.shift();
      if (this.buffers.has(n)) continue;
      this._restRun++;
      const done = () => { this._restRun--; this._restPump(); };
      this._load(n).then(done, done);
    }
    if (!q.length && !this._restRun && !this._ready) {
      this._ready = true;
      this._voPreload();
      if (this._wantAmbient) this._startAmbient();
    }
  }
  // a sound was asked for and its file is not here: fetch it (once), for the next time
  _want(name) { if (this.ctx && !this._req.has(name)) this._load(name); }

  // one file, once: the same promise for everyone who asks (never rejects)
  _load(name) {
    let p = this._req.get(name);
    if (!p) { p = this._fetch(name); this._req.set(name, p); }
    return p;
  }
  async _fetch(name) {
    try {
      const res = await fetchAsset(BASE + name + '.mp3');
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      const buf = await new Promise((ok, fail) => {
        try {
          const p = this.ctx.decodeAudioData(arr, ok, fail);
          if (p && p.then) p.then(ok, fail);
        } catch (e) { fail(e); }
      });
      if (buf) this.buffers.set(name, buf);
    } catch (e) { /* missing file: silent */ }
  }

  _syncAudioSession() {
    if (typeof navigator === 'undefined' || !navigator.audioSession) return;
    const v = this.volumes;
    const want = (v.master > 0 && (v.sfx > 0 || v.voice > 0 || v.music > 0 || v.ambient > 0)) ? 'playback' : 'ambient';
    if (navigator.audioSession.type !== want) {
      try { navigator.audioSession.type = want; } catch (e) { /* ignore */ }
    }
  }

  resume() {
    try {
      this._syncAudioSession();
      if (!this.ctx) { Promise.resolve(this.init()).catch(() => {}); }
      const ctx = this.ctx;
      if (!ctx) return;
      if (!this._unlocked && ctx.createBuffer && ctx.createBufferSource) {
        try {
          const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
          s.buffer = b; s.connect(ctx.destination); s.start(0);
          this._unlocked = true;
        } catch (e) { /* ignore */ }
      }
      this._wantAmbient = true;
      const after = () => {
        if (this._ready) this._startAmbient();
        this._menuApply();
      };
      // iOS Safari / standalone home-screen web apps use 'interrupted' as well as 'suspended'
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && p.then) p.then(after, () => {});
      }
      after();   // (the browser lets music start only after the first click, tap or key)
    } catch (e) { /* ignore */ }
  }

  // (owner 2026-12-14: "fragmanı izle'ye tıklayınca arkadaki oyunu sessize alsın, kapatınca tekrar açılsın") the whole
  // game goes silent while the trailer plays and comes back when its window closes. Only the master output moves: the
  // saved volumes stay as they are, and a volume change meanwhile is kept for after.
  hush(on) {
    try {
      this._hushed = !!on;
      if (this.gains.master && this.ctx) this.gains.master.gain.setTargetAtTime(on ? 0 : this.volumes.master, this.ctx.currentTime, 0.08);
    } catch (e) { /* ignore */ }
  }

  setVolume(cat, v) {
    try {
      if (!CATS.includes(cat)) return;
      v = Math.min(1, Math.max(0, +v || 0));
      this.volumes[cat] = v;
      if (this.gains[cat] && this.ctx && !(cat === 'master' && this._hushed)) this.gains[cat].gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
      this._syncAudioSession();
      if ((cat === 'music' || cat === 'master') && v > 0 && this._menuWanted) this._menuApply();
      try { localStorage.setItem(LS_KEY, JSON.stringify(this.volumes)); } catch (e) { /* ignore */ }
    } catch (e) { /* ignore */ }
  }

  getVolume(cat) { return CATS.includes(cat) ? this.volumes[cat] : 0; }

  setListener(x, z, dist) {
    this.listener.x = +x || 0;
    this.listener.z = +z || 0;
    if (dist > 0) this.listener.dist = dist;
    this._updateAmbient();
    this._updateMusic();
    this._updateWar();
  }

  // ---------- battle & menu music (Web Audio BufferSource: avoids OS / Android media notification cards) ----------
  _webTrack(rel) {
    const g = this.ctx.createGain(); g.gain.value = 0;
    g.connect(this.gains.music);
    return { rel, g, buf: null, loading: false, src: null, on: false, stopT: 0, wantLevel: 0, wantTau: 1 };
  }
  _trackPlayBuf(m) {
    if (!m || !m.buf || !m.on || !this.ctx || this.ctx.state !== 'running') return;
    if (!m.src) {
      const src = this.ctx.createBufferSource();
      src.buffer = m.buf; src.loop = true;
      src.connect(m.g);
      src.onended = () => { if (m.src === src) m.src = null; try { src.disconnect(); } catch (e) { /* */ } };
      src.start(0);
      m.src = src;
    }
    const now = this.ctx.currentTime;
    m.g.gain.cancelScheduledValues(now);
    m.g.gain.setTargetAtTime(m.wantLevel, now, m.wantTau);
  }
  _trackStart(m, level, tau) {
    if (!m || !this.ctx) return;
    m.on = true; m.stopT = 0; m.wantLevel = level; m.wantTau = tau;
    if (m.buf) { this._trackPlayBuf(m); return; }
    if (m.loading) return;
    m.loading = true;
    (async () => {
      try {
        const res = await fetchAsset(m.rel);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const buf = await new Promise((ok, fail) => {
          try {
            const p = this.ctx.decodeAudioData(arr, ok, fail);
            if (p && p.then) p.then(ok, fail);
          } catch (e) { fail(e); }
        });
        if (buf && (m.on || m.stopT)) { m.buf = buf; this._trackPlayBuf(m); }   // (stopped meanwhile: dropped)
      } catch (e) { /* missing file: silent */ } finally { m.loading = false; }
    })();
  }
  _trackStop(m, tau, delay) {
    if (!m || !this.ctx) return;
    const now = this.ctx.currentTime;
    m.on = false; m.stopT = now + delay;
    m.g.gain.cancelScheduledValues(now);
    m.g.gain.setTargetAtTime(0, now, tau);
  }
  _trackHalt(m) {
    if (!m) return;
    m.stopT = 0;
    if (m.src) { const s = m.src; m.src = null; try { s.stop(); s.disconnect(); } catch (e) { /* */ } }
    m.buf = null;   // (a decoded track is ~70 MB: not kept while it is silent, _trackStart decodes it again)
  }
  // the menu track on (the menu is up) or off (a game started); waits for the audio to be allowed
  setMenuMusic(on) { if (!MUSIC_ENABLED) return; this._menuWanted = !!on; this._menuApply(); }
  _menuApply() {
    try {
      if (!MUSIC_ENABLED) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (!this._menuMus) {
        if (!this._menuWanted || this.volumes.music <= 0 || this.volumes.master <= 0) return;
        this._menuMus = this._webTrack(MENU_TRACK);
      }
      const m = this._menuMus;
      if (this._menuWanted) this._trackStart(m, MENU_LEVEL, 1.2);
      else if (m.on) this._trackStop(m, 1.0, 6);
    } catch (e) { /* never break the game for music */ }
  }
  _musicEnsure() {
    if (!MUSIC_ENABLED) return null;
    if (this._mus || !this.ctx) return this._mus || null;
    if (this.volumes.music <= 0 || this.volumes.master <= 0) return null;
    try { this._mus = this._webTrack(BATTLE_TRACK); } catch (e) { this._mus = null; }
    return this._mus;
  }
  // a fight between you (or an ally) and an enemy player: start the music if this is the start of one, keep it going
  _fight(start) {
    try {
      if (!this.ctx || !this.game || this.game.over) return;
      this._lastFight = this.ctx.currentTime;
      if (!start) return;
      const m = this._musicEnsure(); if (!m) return;
      this._trackStart(m, MUSIC_LEVEL, MUSIC_IN / 3);
    } catch (e) { /* never break the game for music */ }
  }
  _musicStop(fast) {
    this._trackStop(this._mus, fast ? 0.4 : MUSIC_OUT, fast ? 1.5 : MUSIC_OUT * 3);
  }
  _updateMusic() {
    try {
      const mm = this._menuMus;
      if (mm && !mm.on && mm.stopT && this.ctx && this.ctx.currentTime > mm.stopT) this._trackHalt(mm);
      const m = this._mus; if (!m || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (m.on && (!this.game || this.game.over || now - (this._lastFight || 0) > MUSIC_HOLD)) this._musicStop(!this.game || this.game.over);
      if (!m.on && m.stopT && now > m.stopT) this._trackHalt(m);
    } catch (e) { /* ignore */ }
  }


  ui(name) {
    this.play('ui_' + name);
    if (name === 'place') setTimeout(() => this.play('ui_placeGravel'), 70);   // (the gravel layer of the foundation sound)
  }

  // tab hidden: only BACKGROUND_SOUNDS play (a battle running in a background tab must not spam the speakers)
  setBackground(b) { this.background = !!b; if (this.background) this._warQuiet(0.1); }

  // Schedule on the audio clock: background tabs can defer ordinary timers for a minute.
  async matchChime(game) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      await this._load('bells');
      if (ctx.state !== 'running') await ctx.resume();
      const buf = this.buffers.get('bells');
      if (!buf || this.game !== game || ctx.state !== 'running') return;
      const at = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        src.buffer = buf; gain.gain.value = .55;
        src.connect(gain); gain.connect(this.gains.sfx);
        src.onended = () => gain.disconnect();
        src.start(at + i * .4);
      }
    } catch (err) { /* playback blocked */ }
  }

  // play(name, {x, z, vol, rate}) ; positional when x/z given and the sound has a range.
  play(name, opts) {
    try {
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return false;
      const def = SOUNDS[name];
      if (!def) return false;
      if (this.background && !BACKGROUND_SOUNDS[name]) return false;
      const now = ctx.currentTime;
      const at = now + (opts && opts.delay > 0 ? opts.delay : 0);
      const last = this.lastPlay[name];
      if (last !== undefined && Math.abs(at - last) < (def.minGap || 0.08)) return false;
      // work blows are booked ahead (_swingIn), not in order: keep clear of every booked one, so two never land on top of each other
      if (def.work) {
        const q = this._booked[name] = (this._booked[name] || []).filter((t) => t > now - 1);
        if (q.some((t) => Math.abs(at - t) < (def.minGap || 0.08))) return false;
      }

      let vol = def.vol * (opts && opts.vol !== undefined ? opts.vol : 1);
      let pan = 0, far = 0;
      const cat = def.cat || 'sfx';
      const positional = def.range > 0 && opts && typeof opts.x === 'number' && typeof opts.z === 'number';
      if (positional) {
        const L = this.listener;
        const dx = opts.x - L.x, dz = opts.z - L.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        // Zoomed out -> the audible radius grows a little but everything gets quieter.
        const range = def.range + L.dist * 0.5;
        if (d > range) return false;
        const fall = 1 - d / range;
        const zoom = Math.min(1.15, Math.max(0.3, 34 / (L.dist + 10)));
        vol *= fall * fall * zoom;
        far = d * 0.7 + L.dist;
        pan = Math.max(-0.85, Math.min(0.85, dx / Math.max(12, L.dist * 0.9)));
        if (vol < 0.012) return false;
      }
      if (!def.combat && cat === 'sfx' && this.voices - this.cVoices >= MAX_VOICES && vol < 0.5) return false;
      let steal = null;
      if (def.combat === 1 && this._cv.length >= MAX_COMBAT) {   // full: the quietest one makes room, if this one is clearly louder
        for (const v of this._cv) if (!steal || v.vol < steal.vol) steal = v;
        if (!steal || steal.vol * 1.35 > vol) return false;
      }

      let file;
      if (def.rotate) {
        const i = this.rot[name] || 0;
        file = def.files[i % def.files.length];
        this.rot[name] = i + 1;
      } else {
        // random pick among the loaded variants (combat: never the same variant twice in a row)
        let avail = def.files.filter((f) => this.buffers.has(f));
        if (avail.length < def.files.length) for (const f of def.files) this._want(f);   // (not loaded yet: for the next time)
        if (!avail.length) return false;
        if ((def.combat || def.work) && avail.length > 1) avail = avail.filter((f) => f !== this.lastFile[name]);
        file = avail[(Math.random() * avail.length) | 0];
        this.lastFile[name] = file;
      }
      const buf = this.buffers.get(file);
      if (!buf) { this._want(file); return false; }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const p = def.pitch !== undefined ? def.pitch : 0.06;
      src.playbackRate.value = (def.rate || 1) * (opts && opts.rate ? opts.rate : 1) * (1 + (Math.random() * 2 - 1) * p);
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      let tail = g;
      if (pan !== 0 && ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner();
        pn.pan.value = pan;
        g.connect(pn);
        tail = pn;
      }
      const cv = !!def.combat;
      if (cv && far > 30 && ctx.createBiquadFilter) {   // far away: the air takes the edge off, a near blow stays crisp
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4; lp.frequency.value = Math.max(2200, 15000 - (far - 30) * 230);
        tail.connect(lp); tail = lp;
      }
      tail.connect(cv ? this.gains.combat : this.gains[cat]);
      this.voices++;
      if (cv) this.cVoices++;
      const me = def.combat === 1 ? { src, g, vol } : null;
      if (steal) {
        const k = this._cv.indexOf(steal); if (k >= 0) this._cv.splice(k, 1);
        try { steal.g.gain.setTargetAtTime(0, now, 0.012); steal.src.stop(now + 0.07); } catch (e) { /* already over */ }
      }
      if (me) this._cv.push(me);
      src.onended = () => {
        this.voices = Math.max(0, this.voices - 1);
        if (cv) this.cVoices = Math.max(0, this.cVoices - 1);
        if (me) { const k = this._cv.indexOf(me); if (k >= 0) this._cv.splice(k, 1); }
        try { tail.disconnect(); } catch (e) { /* */ }
      };
      src.start(at, (def.lead && def.lead[file]) || 0);   // (lead: silence at the head of a file, skipped so it answers at once)
      this.lastPlay[name] = at; if (def.work) this._booked[name].push(at);
      return true;
    } catch (e) { return false; }
  }

  // ---------- unit voices (owner 2026-11-25: "Emrin olur", "Saldırın!") ----------
  // assets/sfx/vo/<voice>_<lang>_<kind><n>.mp3, made by tools/gen-voices.mjs. One voice talks at a time; a new order cuts the
  // last line, a re-select never does; a line is not repeated until the others of its set were heard.
  _voPreload() {
    const lang = LANG === 'en' ? 'en' : 'tr';
    const names = [];
    for (const k in VO_COUNTS) if (k.split('_')[1] === lang) for (let i = 1; i <= VO_COUNTS[k]; i++) names.push('vo/' + k + i);
    // (a few at a time, after the game's own sounds, so the start is not slowed down)
    let i = 0;
    const next = () => { if (i < names.length) this._load(names[i++]).then(next, next); };
    for (let k = 0; k < 4; k++) next();
  }
  _voFor(u) {
    let grp = u.type === 'villager' ? (u.id & 1 ? 'vf' : 'vm') : u.naval ? 'sh' : 'sd';
    const list = VO_GROUPS[grp];
    if (!list || !list.length) return null;
    return list[((u.id >> 1) * 7919 >>> 0) % list.length];
  }
  // ids: the selection; kind: select | move | attack | build | gather:<res>
  voice(ids, kind) {
    try {
      const ctx = this.ctx, g = this.game;
      if (!ctx || ctx.state !== 'running' || this.background || this.demo || !g || !ids || !ids.length) return;
      if (this.volumes.voice <= 0 || this.volumes.master <= 0) return;
      let u = null;
      for (const id of ids) { const e = g.getEntity(id); if (e && e.kind === 'unit' && !e.dead && this._isMine(e.owner)) { u = e; break; } }
      if (!u) return;
      const vid = this._voFor(u);
      if (!vid) return;
      const grp = vid.slice(0, 2), isV = grp === 'vm' || grp === 'vf';
      let k = kind || 'move';
      if (k.startsWith('gather:')) k = isV ? k.slice(7) : 'move';
      // berries, deer and fish: only "Yiyecek toplarım" (line 1); "Tarlaya gidiyorum" (line 2) is for farms (feedback f3853d30)
      let only = 0;
      if (k === 'wildfood') { k = 'food'; only = 1; }
      if (k === 'build' && !isV) k = 'move';
      if (k === 'attack' && isV) k = 'move';
      const now = ctx.currentTime, sel = k === 'select';
      const v = this._vo || (this._vo = { end: 0, src: null, at: 0, hist: {} });
      if (sel ? now < v.end || now - v.at < 1.2 : now - v.at < 0.6) return;
      const lang = LANG === 'en' ? 'en' : 'tr';
      const set = vid + '_' + lang + '_' + k;
      const n = VO_COUNTS[set];
      if (!n) return;
      const h = v.hist[set] || (v.hist[set] = []);
      for (let i = 1; i <= n; i++) this._want('vo/' + set + i);   // (a set that is not loaded yet: for the next order)
      let pool = [];
      for (let i = 1; i <= n; i++) if ((!only || i === only) && !h.includes(i) && this.buffers.has('vo/' + set + i)) pool.push(i);
      if (!pool.length) { if (!only) h.length = 0; for (let i = 1; i <= n; i++) if ((!only || i === only) && this.buffers.has('vo/' + set + i)) pool.push(i); }
      if (!pool.length) return;
      const pick = pool[(Math.random() * pool.length) | 0];
      h.push(pick); if (h.length >= n) h.splice(0, h.length - 1);
      const buf = this.buffers.get('vo/' + set + pick);
      if (v.src) { try { v.src.stop(); } catch (e) { /* */ } }
      const src = ctx.createBufferSource(), gn = ctx.createGain();
      // (owner 2026-12-11) the answer comes from the unit out on the field, not from next to the ear: quieter and duller
      // the farther the camera is from it, and from its side of the screen (playback only - the files are untouched)
      const L = this.listener || { x: u.x, z: u.z, dist: 30 };
      const dx = u.x - L.x, dz = u.z - L.z, far = Math.sqrt(dx * dx + dz * dz) * 0.6 + (L.dist || 30);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(1800, Math.min(6500, 9000 - far * 70)); lp.Q.value = 0.5;
      const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pn) pn.pan.value = Math.max(-0.6, Math.min(0.6, dx / Math.max(12, (L.dist || 30) * 0.9)));
      src.buffer = buf; gn.gain.value = 0.85 * Math.max(0.32, Math.min(0.75, 26 / (far + 6)));
      src.connect(lp); lp.connect(gn); if (pn) { gn.connect(pn); pn.connect(this.gains.voice || this.gains.sfx); } else gn.connect(this.gains.voice || this.gains.sfx);
      src.onended = () => { try { gn.disconnect(); lp.disconnect(); if (pn) pn.disconnect(); } catch (e) { /* */ } if (v.src === src) v.src = null; };
      src.start(now);
      v.src = src; v.at = now; v.end = now + buf.duration;
    } catch (e) { /* never throw */ }
  }

  // ---------- ambient bed ----------
  _startAmbient() {
    try {
      if (this._ambStarted || !this.ctx) return;
      this._ambStarted = true;
      const mk = (key, vol) => {
        const buf = this.buffers.get(AMBIENT[key]);
        if (!buf) return;
        const g = this.ctx.createGain();
        g.gain.value = 0;
        g.gain.setTargetAtTime(vol, this.ctx.currentTime, 1.5);
        g.connect(this.gains.ambient);
        const bed = { g, vol, buf, next: 0, off: -99 };
        this._amb[key] = bed;
        this._bedFill(bed);
      };
      // (no wind bed: owner decision 2026-11-13)
      mk('water', 0); mk('forest', 0); mk('village', 0); mk('meadow', 0); mk('rain', 0); mk('gust', 0);
    } catch (e) { /* ignore */ }
  }

  // (owner 2026-11-23: "a short loop, you can tell it repeats") a bed is not looped as one file: it is played as
  // overlapping chunks of 7-13 s from random places in it, each slightly faster or slower, with equal-power
  // crossfades, so the 17 s recording never comes round in the same order. Scheduled ~4 s ahead.
  _bedFill(bed) {
    const ctx = this.ctx, d = bed.buf.duration, X = 1.6;
    if (!this._xIn) {
      const n = 64; this._xIn = new Float32Array(n); this._xOut = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = i / (n - 1); this._xIn[i] = Math.sin(p * Math.PI / 2); this._xOut[i] = Math.cos(p * Math.PI / 2); }
    }
    let guard = 0;
    while (bed.next < ctx.currentTime + 4 && guard++ < 4) {
      const len = Math.min(d - 0.05, 7 + Math.random() * 6);
      let off = Math.random() * Math.max(0, d - len);
      if (Math.abs(off - bed.off) < 3 && d - len > 6) off = (off + (d - len) / 2) % (d - len);   // not the same stretch twice in a row
      bed.off = off;
      const rate = 0.95 + Math.random() * 0.1, dur = len / rate;
      const t0 = Math.max(bed.next, ctx.currentTime + 0.02);
      const s = ctx.createBufferSource(); s.buffer = bed.buf; s.playbackRate.value = rate;
      const cg = ctx.createGain(); cg.gain.value = 0;
      cg.gain.setValueCurveAtTime(this._xIn, t0, X);
      cg.gain.setValueCurveAtTime(this._xOut, t0 + dur - X, X);
      s.connect(cg); cg.connect(bed.g);
      s.start(t0, off, len);
      s.onended = () => { try { s.disconnect(); cg.disconnect(); } catch (e) { /* */ } };
      bed.next = t0 + dur - X;
    }
  }

  _updateAmbient() {
    try {
      if (!this.ctx || !this._ambStarted) return;
      for (const k in this._amb) { const b = this._amb[k]; if (b && b.buf) this._bedFill(b); }
      const now = this.ctx.currentTime;
      if (this._ambT !== undefined && now - this._ambT < 0.4) return;
      this._ambT = now;
      let frac = 0;
      const map = this.game && this.game.map;
      if (map && map.tiles) {
        const N = map.size, L = this.listener;
        let n = 0, w = 0;
        const r = 8;
        for (let dz = -r; dz <= r; dz += 2) for (let dx = -r; dx <= r; dx += 2) {
          const tx = Math.floor(L.x) + dx, tz = Math.floor(L.z) + dz;
          if (tx < 0 || tz < 0 || tx >= N || tz >= N) continue;
          n++;
          const t = map.tiles[tz * N + tx];
          if (t === 3 || t === 4) w++;
        }
        frac = n ? w / n : 0;
      }
      this._waterFrac = frac;
      const zoom = Math.min(1, Math.max(0.25, 40 / (this.listener.dist + 10)));
      const wa = this._amb.water, wi = this._amb.wind;
      if (wa) wa.g.gain.setTargetAtTime(Math.min(0.8, frac * 1.6) * zoom, now, 0.6);
      // woods / own village / open grass around the camera (trees and buildings within ~12 tiles)
      const g = this.game, L2 = this.listener;
      let trees = 0, homes = 0;
      if (g && !this.demo) {
        // trees: a coarse 8-tile density grid, rebuilt every 15 s (the trees are thousands of entities); own buildings: a direct count
        const N = g.map && g.map.size;
        if (N && (!this._treeG || this._treeG.g !== g || now - this._treeG.t > 15)) {
          const C = Math.ceil(N / 8), a = new Uint16Array(C * C);
          if (g.entities) for (const e of g.entities.values()) if (e && e.type === 'tree' && !e.dead) { const i = ((e.z / 8) | 0) * C + ((e.x / 8) | 0); if (i >= 0 && i < a.length) a[i]++; }
          this._treeG = { g, t: now, C, a };
        }
        const T = this._treeG;
        if (T) { const cx = (L2.x / 8) | 0, cz = (L2.z / 8) | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, z = cz + dz; if (x >= 0 && z >= 0 && x < T.C && z < T.C) trees += T.a[z * T.C + x]; } }
        const me = this._me();
        for (const b of g.buildings || []) if (b && !b.dead && b.owner === me && (b.x - L2.x) ** 2 + (b.z - L2.z) ** 2 < 144) homes++;
      }
      const fo = Math.min(1, trees / 40), vi = Math.min(1, homes / 5), me2 = Math.max(0, 1 - fo - frac) * (1 - vi * 0.5);
      const near = Math.min(1, Math.max(0.35, 30 / (L2.dist + 6)));   // (a little quieter when zoomed far out)
      const set = (k, v) => { const b = this._amb[k]; if (b) b.g.gain.setTargetAtTime(v * near, now, 1.2); };
      set('forest', fo * AMB_MAX.forest); set('village', vi * AMB_MAX.village); set('meadow', (this.demo ? 0 : me2) * AMB_MAX.meadow);
      set('rain', (g && !this.demo ? this.rain || 0 : 0) * AMB_MAX.rain * Math.max(0.7, near) / near);   // (it rains everywhere: hardly quieter from high up)
      set('gust', (g && !this.demo ? this._gustNow(now, g) : 0) * AMB_MAX.gust);
      // more wind when zoomed far out
      if (wi) wi.g.gain.setTargetAtTime(0.3 + 0.4 * (1 - zoom), now, 0.8);
    } catch (e) { /* ignore */ }
  }

  // how strong the wind blows now, 0..1: gusts that rise, stay a moment and die away, each of its own strength
  _gustNow(now, g) {
    const pick = (a) => a[0] + Math.random() * (a[1] - a[0]);
    let w = this._gust;
    if (!w || w.g !== g) w = this._gust = { g, t: now + pick(GUST.first), hold: pick(GUST.hold), k: 0.6 + Math.random() * 0.4 };
    const s = now - w.t, end = GUST.rise + w.hold + GUST.fall;
    if (s > end) { this._gust = { g, t: now + pick(GUST.rest), hold: pick(GUST.hold), k: 0.6 + Math.random() * 0.4 }; return 0; }
    const up = Math.min(1, Math.max(0, s / GUST.rise)), down = Math.min(1, Math.max(0, (end - s) / GUST.fall)), e = Math.min(up, down);
    return w.k * e * e * (3 - 2 * e);
  }

  // ---------- the battle as a whole ----------
  // one blow or shot struck at x, z: near the camera it counts fully, at the edge of hearing not at all
  _warHit(x, z) {
    const now = this.ctx ? this.ctx.currentTime : 0, L = this.listener, R = 26 + L.dist * 0.5;
    const f = 1 - Math.hypot(x - L.x, z - L.z) / R;
    if (f <= 0) return;
    this._war = this._war * Math.exp(-(now - this._warT) / WAR_TAU) + Math.min(1, f * 1.6); this._warT = now;
    if (this._war > CRY_AT && now - this._cryT > CRY_REST && this.play('battleCry', { x, z })) this._cryT = now;
    else if (this._war > CRY_AT) this._cryT = Math.max(this._cryT, now - CRY_REST + 12);   // (still the same fight: no new cry in its middle)
  }
  _updateWar() {
    try {
      const ctx = this.ctx, g = this.game;
      if (!ctx || ctx.state !== 'running' || !this._ready) return;
      const now = ctx.currentTime;
      if (this._warU !== undefined && now - this._warU < 0.25) return;
      this._warU = now;
      let war = 0, hoof = 0, steps = 0, march = 0, wheels = 0;
      if (g && !g.over && !this.demo && !this.background) {
        const L = this.listener, zoom = Math.min(1.1, Math.max(0.35, 34 / (L.dist + 10)));
        war = Math.min(1, Math.max(0, (this._war * Math.exp(-(now - this._warT) / WAR_TAU) - WAR_FROM) / (WAR_FULL - WAR_FROM)));
        war = Math.pow(war, 0.6) * WAR_LEVEL * zoom;
        const R = 14 + L.dist * 0.4; let n = 0, foot = 0, work = 0, roll = 0;
        for (const u of g.units || []) {
          if (!u || u.dead || u.anim !== 'walk') continue;
          const cav = CAV_UNITS[u.type], wheel = WHEEL_UNITS[u.type], cls = !cav && !wheel && UNITS[u.type] && UNITS[u.type].cls;
          const worker = u.type === 'villager';
          if (!cav && !wheel && !worker && cls !== 'infantry' && cls !== 'ranged' && cls !== 'support') continue;   // (ships)
          const f = 1 - Math.hypot(u.x - L.x, u.z - L.z) / R;
          if (f > 0 && this._audible(u.x, u.z, u)) { if (cav) n += f; else if (wheel) roll += f; else if (worker) work += f * WORKER_STEP; else foot += f; }
        }
        hoof = Math.pow(Math.min(1, n / 9), 0.7) * HOOF_LEVEL * zoom;
        wheels = Math.pow(Math.min(1, roll / 5), 0.6) * WHEEL_LEVEL * zoom;
        const troop = Math.min(1, Math.max(0, (foot - 4) / 8));   // 4 men near the camera: still single steps; 12: a troop
        steps = Math.pow(Math.min(1, (foot + Math.min(WORKER_MOST, work)) / 5), 0.7) * Math.cos(troop * Math.PI / 2) * STEP_LEVEL * zoom;
        march = Math.pow(Math.min(1, foot / 26), 0.5) * Math.sin(troop * Math.PI / 2) * MARCH_LEVEL * zoom;
      }
      this._warBed('war', war, 0.7, now); this._warBed('hooves', hoof, 0.25, now);
      this._warBed('steps', steps, 0.2, now); this._warBed('march', march, 0.3, now); this._warBed('wheels', wheels, 0.3, now);
    } catch (e) { /* never break the game for sound */ }
  }
  _warBed(k, level, tau, now) {
    let b = this._wb && this._wb[k];
    if (!b) {
      const buf = this.buffers.get(WAR_BEDS[k]);
      if (!buf || level <= 0) return;
      const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.gains.sfx);
      b = (this._wb || (this._wb = {}))[k] = { g, buf, next: 0, off: -99, lvl: 0, heard: 0 };
    }
    if (level > 0) b.heard = now;
    if (Math.abs(level - b.lvl) > 0.004 || (!level && b.lvl)) { b.lvl = level; b.g.gain.setTargetAtTime(level, now, level ? tau : tau * 1.6); }
    if (now - b.heard < 5) this._bedFill(b);   // (nothing is scheduled while there is no fight)
  }
  _warQuiet(tau) {
    this._war = 0;
    try { for (const k in this._wb || {}) { this._wb[k].lvl = 0; this._wb[k].g.gain.setTargetAtTime(0, this.ctx.currentTime, tau); } } catch (e) { /* */ }
  }
  // seconds from now until a moment dt after the event is SEEN: the sound card's own delay is taken off, a hair of
  // scatter keeps a line of soldiers from striking as one
  _in(dt) {
    const c = this.ctx, lag = c ? Math.min(0.12, (c.baseLatency || 0) + (c.outputLatency || 0)) : 0;
    return Math.max(0, dt - lag + (Math.random() - 0.5) * 0.024);
  }

  // ---------- game binding ----------
  _audible(x, z, e) {
    try {
      const g = this.game;
      if (!g) return false;
      if (e && this._isAllyOwner(e.owner)) return true;
      if (e && e.kind === 'unit' && typeof g.isEntityVisible === 'function') return !!g.isEntityVisible(e);
      const map = g.map, fog = g.fog;
      if (!map || !fog) return true;
      const N = map.size;
      const tx = Math.floor(x), tz = Math.floor(z);
      if (tx < 0 || tz < 0 || tx >= N || tz >= N) return false;
      return fog[tz * N + tx] >= 1;
    } catch (err) { return true; }
  }

  // local player id (multiplayer: game.me; single-player: 0)
  _me() { const g = this.game; return g && g.me != null ? g.me : 0; }
  _isMine(owner) { return owner === this._me(); }
  // own or allied (same team) owner; falls back to own-only when the game has no team API
  _isAllyOwner(owner) {
    const g = this.game, me = this._me();
    if (owner === me) return true;
    if (owner == null || owner < 0) return false;
    try { if (g && typeof g.isAlly === 'function') return !!g.isAlly(me, owner); } catch (err) { /* */ }
    return false;
  }

  _at(name, e, vol, delay, rate) {
    if (!e || typeof e.x !== 'number') return;
    if (!this._audible(e.x, e.z, e)) return;
    this.play(name, { x: e.x, z: e.z, vol: vol === undefined ? 1 : vol, delay: delay || 0, rate: rate || 1 });
  }

  // seconds until this worker's tool next comes down (the drawn swing: sin(7.5 t), entities.js _animHuman), so the
  // blow is heard as it lands; workClock is the renderer's time (main.js)
  _swingIn(u) {
    const t = this.workClock ? this.workClock() : NaN; if (!(t >= 0) || !u) return 0;
    const w = 2 * Math.PI, a = (Math.PI / 2 - 7.5 * (t + ((u.id || 0) * 1.618) % 6.283)) % w;
    return (a < 0 ? a + w : a) / 7.5;
  }

  // melee contact sound group for attacker -> target
  _meleeGroup(attacker, target) {
    const at = attacker.type;
    if (target && target.kind === 'building') return 'bldHit';
    const soft = !target || SOFT_UNITS[target.type];
    const r = Math.random();
    if (CAV_UNITS[at]) {
      if (soft || r < 0.45) return 'cavHit';
      return at === 'lightcav' ? 'swordClash' : 'heavyClang';
    }
    if (soft && r < 0.7) return 'fleshHit';
    if (!soft && r < 0.2) return 'armorHit';   // shield / armour block
    if (SPEAR_UNITS[at]) return 'spearHit';
    if (HEAVY_UNITS[at]) return 'heavyClang';
    return 'swordClash';
  }

  attach(game, spectator = false) {
    try {
      // unsubscribe from the previous game
      if (this.game && this.game.events && this.game.events.off) {
        for (const [n, fn] of this._subs) { try { this.game.events.off(n, fn); } catch (e) { /* */ } }
      }
      this._subs = [];
      if (this._mus && this._mus.on) this._musicStop(true);
      this.game = game;
      this._warQuiet(0.2); this._cryT = -99;
      if (game && !this.demo) this.loadRest(true);   // a match: its sounds now, if the background loading has not got to them
      if (!game || !game.events || !game.events.on) return;
      const on = (name, fn) => {
        if (spectator && ['notify', 'underAttack', 'questDone', 'trained', 'researched', 'ageUpStart', 'ageUp', 'deposit', 'trainArrive'].includes(name)) return;
        const safe = (p) => { try { fn(p || {}); } catch (e) { /* never break the sim */ } };
        game.events.on(name, safe);
        this._subs.push([name, safe]);
      };

      on('gatherTick', ({ unit, res }) => {
        if (res === 'fish' || unit?.type === 'fishboat' || unit?.naval) return; // no short water sound in assets/sfx
        // food (farms, berries, hunting) is silent: the 'rustle' cloth swish on every farmer's tick was the endless "gırç gırç" (2026-11-13)
        if (res !== 'wood' && res !== 'stone' && res !== 'gold') return;
        const n = res === 'wood' ? 'chop' : res === 'gold' ? 'pickGold' : 'pickStone';
        this._at(n, unit, undefined, res === 'wood' ? 0 : this._swingIn(unit));
      });
      on('deposit', ({ unit, owner, res }) => {
        if (!this._isMine(owner)) return;
        this._at('deposit', unit, res === 'gold' ? 1.3 : 1);
      });
      on('board', ({ unit, transport }) => { this._at('board', unit || transport); });
      on('unload', ({ transport }) => { if (transport) this._at('board', transport, 0.9); });
      on('trainArrive', ({ e, station }) => { if (this._isMine((e || station)?.owner)) this._at('trainCoin', station || e); });
      on('buildStart', ({ e }) => { this._at('hammer', e, 1.2); });
      on('buildTick', ({ unit }) => { this._at('hammer', unit, undefined, this._swingIn(unit)); }); // every second per working builder (construction and repair)
      on('buildComplete', ({ e }) => { this._at('buildDone', e); });
      on('treeFelled', ({ e }) => { this._at('treeFall', e); });
      // (farm harvest: silent too, see gatherTick)

      on('attack', ({ attacker, target, ranged }) => {
        if (!attacker || (this.demo && attacker.anim !== 'build')) return;   // (the village behind the menu: its builders' hammers only)
        // battle music: an enemy player attacking you or an ally starts it; your side fighting back keeps it going
        if (target && !this.game?.cfg?.tutorial && !this.demo) {
          const pl = this.game?.players || [], a = attacker.owner, b = target.owner;
          const side = (o) => (o == null || !pl[o] ? 0 : this._isMine(o) || this._isAllyOwner(o) ? 1 : 2);
          const sa = side(a), sb = side(b);
          if (sa === 2 && sb === 1) this._fight(true); else if (sa === 1 && sb === 2) this._fight(false);
        }
        if (attacker.kind === 'unit' && attacker.anim === 'build') { this._at('hammer', attacker); return; }
        const t = attacker.type, spot = target || attacker;
        if (attacker.kind === 'unit' && t !== 'villager' && this._audible(attacker.x, attacker.z, attacker)) this._warHit(attacker.x, attacker.z);
        if (ranged) {
          let n = 'bow';
          if (attacker.kind === 'building') {   // castles shoot bolts; towers arrows, cannonballs from the Gunpowder Age on
            const age = this.game && this.game.players && this.game.players[attacker.owner] ? this.game.players[attacker.owner].age | 0 : 0;
            n = t === 'castle' ? 'crossbow' : t === 'tower' && age >= 3 ? 'cannon' : 'bow';
          }
          else if (CANNON_UNITS[t]) n = 'cannon';
          else if (t === 'musketeer') n = 'musket';
          else if (RIFLE_UNITS[t]) n = 'rifle';
          else if (t === 'catapult') n = 'catapult';
          else if (t === 'crossbow') n = 'crossbow';
          this._at(n, attacker, 1, n === 'catapult' ? this._in(CATAPULT_LEAD) : 0);
        } else if (t === 'ram') {
          this._at('ram', spot, 1, this._in(RAM_CONTACT));
        } else if (t === 'villager') {
          this._at('toolHit', spot, 0.85, this._in(CONTACT));
        } else {
          // the swing starts now, the weapon lands CONTACT later (the sim has already taken the damage off)
          if (Math.random() < 0.6) this._at('swing', attacker, 1, SPEAR_UNITS[t] ? 0.02 : 0);
          this._at(this._meleeGroup(attacker, target), spot, 1, this._in(CONTACT));
        }
      });
      on('hit', ({ target, x, z, proj }) => {
        if (!proj || this.demo) return;   // melee contact already played on 'attack'
        const px = typeof x === 'number' ? x : target && target.x;
        const pz = typeof z === 'number' ? z : target && target.z;
        if (typeof px !== 'number' || typeof pz !== 'number') return;
        if (!this._audible(px, pz, target && target.kind === 'unit' ? target : null)) return;
        const unitHit = target && target.kind === 'unit' && !target.naval;
        let n, vol = 1;
        if (proj === 'arrow') { if (!unitHit) return; n = 'arrowHit'; }   // (owner 2026-12-11: no ground-hit sound for arrows)
        else if (proj === 'bullet') { n = unitHit ? 'arrowHit' : 'bldHit'; vol = unitHit ? 0.7 : 0.35; }
        else if (proj === 'stone') n = 'stoneCrash';
        else if (proj === 'cannonball') n = 'explosion';
        else return;
        this.play(n, { x: px, z: pz, vol });
      });
      on('death', ({ e, killer }) => {
        if (!e) return;
        if (e.kind === 'building') { this._at((e.size || 2) >= 3 ? 'collapseLarge' : 'collapseSmall', e); return; }
        if (e.kind !== 'unit') return;
        if (e.naval) { this._at('shipSink', e); return; }
        if (SIEGE_UNITS[e.type]) { this._at('wreck', e); return; }
        // a melee blow kills when it lands, not when the swing starts
        const k = killer && killer.kind === 'unit' ? UNITS[killer.type] : null, at = k && !k.proj ? CONTACT + 0.03 : 0.02;
        const cav = CAV_UNITS[e.type];
        if (cav && Math.random() < 0.55) this._at('horseCry', e, 1, this._in(at));
        else if (Math.random() < 0.85) this._at(e.type === 'villager' && (e.id & 1) ? 'deathF' : 'death', e, 1, this._in(at));
        this._at('bodyFall', e, cav ? 1.35 : 1, this._in(BODY_DOWN), cav ? 0.82 : 1);
      });

      on('trained', ({ e, building }) => { if (e && this._isMine(e.owner)) this._at('trained', building || e); });
      on('researched', ({ owner }) => { if (this._isMine(owner)) this.play('researched'); });
      on('ageUpStart', ({ owner }) => { if (this._isMine(owner)) this.play('ageRiser', { vol: 0.7 }); });
      on('ageUp', ({ owner, dev }) => {
        if (this._isMine(owner) && !dev) {
          this.play('ageRiser');
          this.play('ageHorn', { delay: 0.5 });
          this.play('ageBoom', { delay: 1.9 });
        } else if (this._isAllyOwner(owner)) {
          // ally aged up: soft positive cue (existing 'bells' mapping, quiet)
          this.play('questBell', { vol: 0.5 });
        } else {
          this.play('enemyAge');
        }
      });
      if (game.dragon) {   // (seen by the same rule as its picture: where the fog is open, and always over one's own burning land)
        const seen = (p) => { const v = game.dragon.visit, N = game.map.size, x = p.x | 0, z = p.z | 0; return spectator || (v && v.pid === this._me()) || (p.x >= 0 && p.z >= 0 && x < N && z < N && game.fog[z * N + x] === 2); };
        for (const k in SOUNDS) if (SOUNDS[k].dragon) for (const f of SOUNDS[k].files) this._want(f);
        on('dragonWarn', ({ pid }) => { const mine = spectator || pid === this._me(); if (!this.play('dragonCall', { vol: mine ? 1 : 0.45 }) && mine) this.play('alarm'); });
        on('dragonVoice', (p) => { if (seen(p)) this.play(p.k ? 'dragonHuff' : 'dragonRoar', { x: p.x, z: p.z }); });
        on('dragonFlame', (p) => { if (seen(p)) this.play('dragonFire', p); });
        on('dragonWing', (p) => { if (seen(p)) this.play('dragonWing', { x: p.x, z: p.z, vol: 0.55 + 0.45 * p.up }); });
      }
      on('questDone', () => { this.play('quest'); this.play('questBell', { delay: 0.25 }); });
      on('underAttack', () => { this.play('alarm'); });   // (one horn, 2026-11-17: the three-part alarm was too much)
      on('notify', ({ type, text }) => { if (type === 'warn' && text !== 'Saldırı altındasın!' && text !== tr('Saldırı altındasın!')) this.play('notify'); });   // (the attack has its own alarm)
      // Dalgalar (src/sim/waves.js): only sounds the game already has
      on('waveWarn', () => { this.play('enemyAge'); });
      on('waveStart', ({ boss }) => { this.play('ageHorn'); if (boss) this.play('ageBoom', { delay: 0.6 }); });
      on('waveClear', () => { this.play('questBell'); });
      on('bossDown', () => { this.play('quest'); });
      on('gameOver', ({ won }) => { this._musicStop(true); this.play(won ? 'gameWon' : 'gameLost'); });
    } catch (e) { /* never throw */ }
  }
}
