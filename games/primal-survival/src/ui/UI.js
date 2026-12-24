// HUD, modal screens, journal tabs, containers, build palette and overlays.
// The UI reads live game state every frame for the HUD, and re-renders
// interactive panels on demand after every user action.

import { clamp, fmt, escapeHtml, cap } from '../core/Utils.js';
import { HALF, SIZE, BIOMES } from '../world/Terrain.js';
import { getItem, itemName, CATEGORY_LABELS } from '../items/ItemDatabase.js';
import { itemIcon, creatureSilhouette } from './Icons.js';
import { EQUIP_SLOTS, EQUIP_SLOT_KEYS, equipSlotFor } from '../items/Inventory.js';
import { RECIPE_LIST, getRecipe, STATIONS, STATION_ORDER } from '../crafting/RecipeDatabase.js';
import { allBuildOptions, TIERS, TIER_ORDER } from '../building/BuildingData.js';
import { SPECIES_LIST, getSpecies, FOOD_LABELS } from '../dinosaurs/SpeciesDatabase.js';
import { WHISTLE_ORDERS } from '../dinosaurs/Creature.js';
import { MISSIONS, JOURNAL_PAGES } from '../missions/MissionDatabase.js';
import { PERKS, PERK_MAP, STAT_DEFS, MAX_LEVEL, xpToNext } from '../survival/Survival.js';
import { QUALITY_ORDER, QUALITY_PRESETS } from '../core/Quality.js';
import { CAVE_SPECS } from '../world/Caves.js';

const SADDLE_LABELS = { land: 'Standard land saddle', land_large: 'Reinforced / large land saddle', land_giant: 'Giant land saddle', air: 'Aerial saddle', water: 'Aquatic saddle' };
const COMPASS_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const KIND_LABELS = { ruin: 'Ruin', research: 'Research Site', vista: 'Vista', pocket: 'Hidden Pocket', cave: 'Cave', journal: 'Journal Page', nest: 'Nesting Ground', gate: 'Ashcrown Gate' };
const SLOT_LABELS = { inventory: 'Backpack', crafting: 'Crafting', blueprints: 'Blueprints', creatures: 'Creatures', map: 'Map', missions: 'Missions', survivor: 'Survivor' };
const COMPASS_DEG_PER_PX = 360 / 936; // total cycle must be 936px (360 deg * 2.6px)

function clockText(hour) {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function pct(a, b) { return clamp((a / Math.max(1e-6, b)) * 100, 0, 100); }

export class UI {
  constructor(game) {
    this.game = game;
    this.wheelOpen = false;
    this.screen = null;
    this.screenOpts = {};
    this.journalOpen = false;
    this.journalTab = 'inventory';
    this.containerOpen = false;
    this.container = null;
    this.buildPaletteOpen = false;
    this.buildTab = 'stations';
    this.pageOpen = false;
    this.picked = null;
    this.journalState = {
      station: 'all', search: '', selectedRecipe: 'stone_pickaxe', selectedItemId: null,
      creatureTab: 'roster', renamingId: null, confirm: null,
    };
    this._confirmSlot = null; this._confirmDelete = null; this._slotMode = 'load';
    this._bannerTimer = 0;
    this._flash = 0; this._flashType = '';
    this._healFlash = 0; this._levelFlash = 0;
    this._prompt = null; this._promptKey = '';
    this._cache = {};
    this._mapTick = 0; this._fpsAcc = 0; this._fpsFrames = 0; this._fpsText = '';
    this._lastHoverTip = '';
    this._minimapCtx = null;
    this._compassBuilt = false;
    this._buildStatic();
    this._initElements();
    this._buildScreens();
    this._buildOverlays();
    this._bindEvents();
  }

  /* ======================================================================
   *  Static HUD construction
   * ==================================================================== */

  _buildStatic() {
    // Compass strip: three cycles of ticks so it wraps seamlessly.
    const strip = document.getElementById('compass-strip');
    if (strip) {
      const RENDER_W = 936; // px per full 360 deg
      let html = '';
      for (let cycle = 0; cycle < 3; cycle++) {
        const base = cycle * RENDER_W;
        for (let d = 0; d < 360; d += 15) {
          const left = base + (d / 360) * RENDER_W;
          const isCard = d % 45 === 0;
          const label = isCard ? COMPASS_DIRS[(d / 45) % 8] : `${d}`;
          const w = isCard ? 54 : 34;
          const style = `position:absolute;left:${(left - w / 2).toFixed(1)}px;top:0;width:${w}px;text-align:center;line-height:26px;`;
          if (isCard) html += `<span class="${d % 90 === 0 ? 'card' : 'tick'}" style="${style}font-family:var(--display);font-weight:700;font-size:${d % 90 === 0 ? 17 : 14}px;color:${d % 90 === 0 ? 'var(--amber-2)' : 'var(--text-2)'};">${label}</span>`;
          else if (d % 45 === 0) html += `<span class="tick" style="${style}font-size:13px;font-weight:600;color:var(--text-2);">${label}</span>`;
          else html += `<span class="tick" style="${style}font-size:11px;color:var(--muted);">&#183;</span>`;
        }
      }
      strip.style.width = `${RENDER_W * 3}px`;
      strip.innerHTML = html;
      this._compassW = RENDER_W;
    }

    // Hotbar: 8 slots.
    const hotbar = document.getElementById('hotbar');
    if (hotbar) {
      let html = '';
      for (let i = 0; i < 8; i++) {
        html += `<div class="slot empty-hot" data-slot-kind="player" data-idx="${i}" data-hot-key="${i + 1}"><span class="key">${i + 1}</span></div>`;
      }
      hotbar.innerHTML = html;
    }

    // Vitals rows.
    const vit = document.getElementById('vitals');
    if (vit) {
      const defs = [['health', '&#10010;', 'Health'], ['stamina', '&#9889;', 'Stamina'], ['food', '&#9673;', 'Food'], ['water', '&#8776;', 'Water'], ['oxygen', '&#9675;', 'Oxygen'], ['torpor', '&#9790;', 'Torpor'], ['weight', '&#9878;', 'Weight']];
      vit.innerHTML = defs.map(([k, ico, label]) => `
        <div class="vital ${k}" data-vital="${k}">
          <div class="v-ico">${ico}</div>
          <div class="v-bar"><div class="v-fill" style="width:100%"></div></div>
          <div class="v-val">0</div>
        </div>`).join('') + `<div class="vital temp ok" id="vital-temp"><span>Body <b>37.0&deg;C</b></span><span class="muted" id="vital-temp-lbl">Comfortable</span></div>`;
    }

    // Whistle wheel.
    const wheel = document.getElementById('whistle-wheel');
    if (wheel) {
      const items = WHISTLE_ORDERS.map((o, i) => {
        const ang = (-90 + i * 36) * Math.PI / 180;
        const x = 260 + Math.cos(ang) * 188, y = 260 + Math.sin(ang) * 188;
        const key = i === 9 ? '0' : String(i + 1);
        return `<div class="ww-item" data-order="${escapeHtml(o.id)}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px" title="${escapeHtml(o.desc || '')}">
          <span class="wi-key">${key}</span>
          <span class="wi-name">${escapeHtml(o.name)}</span>
          <span class="wi-desc">${escapeHtml(o.desc || '')}</span>
        </div>`;
      }).join('');
      wheel.innerHTML = `<div class="ww-bg"></div>
        <div class="ww-center"><h3>Whistle</h3><p>Give an order to every companion.<br/>Click or press 1 &ndash; 0.<br/>Q or Esc closes.</p></div>${items}`;
    }
  }

  _initElements() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'), screens: $('screens'), overlays: $('overlays'), tooltip: $('item-tooltip'),
      loading: $('loading-screen'), loadingMsg: $('loading-msg'), loadingSub: $('loading-sub'),
      fxUnderwater: $('fx-underwater'), fxCave: $('fx-cave'), fxDamage: $('fx-damage'), fxHeal: $('fx-heal'), fxLevel: $('fx-levelup'),
      day: $('hud-day'), time: $('hud-time'), weather: $('hud-weather'), biome: $('hud-biome'), temp: $('hud-temp'),
      compassStrip: $('compass-strip'), minimap: $('minimap'), minimapLabel: $('minimap-label'),
      mtIndex: $('mt-index'), mtTitle: $('mt-title'), mtObjs: $('mt-objectives'),
      statusFx: $('status-effects'), vitTemp: $('vital-temp'), vitTempLbl: $('vital-temp-lbl'),
      hotbar: $('hotbar'), heldInfo: $('held-info'), buildBar: $('build-bar'),
      mountPanel: $('mount-panel'), caveWall: $('cave-wall'), caveWallNum: $('cave-wall-num'), caveWallFill: $('cave-wall-fill'), caveInfo: $('cave-info'),
      crosshair: $('crosshair'), hitmarker: $('hitmarker'), hmText: document.querySelector('#hitmarker .hm-text'),
      targetInfo: $('target-info'), prompt: $('interaction-prompt'),
      banner: $('banner'), bannerKicker: $('banner-kicker'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'),
      bossBar: $('boss-bar'), bossName: $('boss-name'), bossSub: $('boss-sub'), bossFill: $('boss-fill'),
      toasts: $('toasts'), fps: $('fps'), wheel: $('whistle-wheel'),
    };
    this.vit = {};
    for (const k of ['health', 'stamina', 'food', 'water', 'oxygen', 'torpor', 'weight']) {
      const row = this.el.hud.querySelector(`[data-vital="${k}"]`);
      if (row) this.vit[k] = { row, fill: row.querySelector('.v-fill'), val: row.querySelector('.v-val') };
    }
    if (this.el.banner) this.el.banner.classList.remove('hidden');
    if (this.el.minimap) this._minimapCtx = this.el.minimap.getContext('2d');
    // compact live HUD caches
    this._hudCache = {};
  }

  _buildScreens() {
    const ids = ['menu', 'pause', 'settings', 'slots', 'controls', 'credits', 'death', 'victory'];
    this.el.screens.innerHTML = ids.map((n) => `<div class="screen hidden" id="screen-${n}"></div>`).join('');
  }

  _buildOverlays() {
    this.el.overlays.innerHTML = `
      <div id="journal-screen" class="screen hidden"></div>
      <div id="container-screen" class="screen hidden"></div>
      <div id="build-palette" class="screen hidden"></div>
      <div id="page-screen" class="screen hidden"></div>`;
    this.el.journal = document.getElementById('journal-screen');
    this.el.container = document.getElementById('container-screen');
    this.el.palette = document.getElementById('build-palette');
    this.el.page = document.getElementById('page-screen');
  }

  /* ======================================================================
   *  Events
   * ==================================================================== */

  _bindEvents() {
    const input = () => this.game.input;
    // Screens (menus / settings / slots / death / victory)
    this.el.screens.addEventListener('click', (e) => {
      const t = e.target;
      const actionEl = t.closest('[data-action]');
      if (actionEl) { this._onAction(actionEl.dataset.action, actionEl); return; }
      const backEl = t.closest('[data-screen-back]');
      if (backEl) { this.game.onScreenBack(); return; }
      const slotEl = t.closest('[data-slot-action]');
      if (slotEl) { this._onSlotAction(slotEl.dataset.slotAction, +slotEl.dataset.slot, slotEl); return; }
      const toggle = t.closest('[data-toggle]');
      if (toggle) { this._onToggleSetting(toggle.dataset.toggle, toggle); return; }
      const qual = t.closest('[data-quality-pick]');
      if (qual) { this._setSetting('quality', qual.dataset.qualityPick); return; }
    });
    this.el.screens.addEventListener('input', (e) => {
      const r = e.target.closest('[data-setting]');
      if (r && r.tagName === 'INPUT') this._onSlider(r);
    });
    this.el.screens.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-setting]');
      if (sel) this._setSetting(sel.dataset.setting, sel.value);
    });

    // Overlays (journal, container, build palette, page reader)
    this.el.overlays.addEventListener('click', (e) => this._onOverlayClick(e));
    this.el.overlays.addEventListener('contextmenu', (e) => {
      const slotEl = e.target.closest('.slot, .equip-slot');
      if (!slotEl) return;
      e.preventDefault();
      this._slotRightClick(slotEl);
    });
    this.el.overlays.addEventListener('dblclick', (e) => {
      const slotEl = e.target.closest('.slot, .equip-slot');
      if (!slotEl) return;
      const pos = this._parseSlotEl(slotEl);
      if (pos) this._useSlot(pos);
    });
    this.el.overlays.addEventListener('dragstart', (e) => {
      const slotEl = e.target.closest('.slot, .equip-slot');
      if (!slotEl) return;
      const pos = this._parseSlotEl(slotEl);
      if (!pos) { e.preventDefault(); return; }
      const inv = this._invFor(pos);
      const data = pos.kind === 'equip' ? this.game.player.equipment.slots[pos.equipKey] : inv?.slots[pos.idx];
      if (!data) { e.preventDefault(); return; }
      try { e.dataTransfer.setData('text/plain', JSON.stringify(pos)); e.dataTransfer.effectAllowed = 'move'; } catch (_) { /* ignore */ }
      slotEl.classList.add('dragging');
      this.picked = null;
      this.hideTooltip();
    });
    this.el.overlays.addEventListener('dragend', (e) => {
      const slotEl = e.target.closest?.('.slot, .equip-slot');
      if (slotEl) slotEl.classList.remove('dragging');
      this.el.overlays.querySelectorAll('.dragover').forEach((el) => el.classList.remove('dragover'));
    });
    this.el.overlays.addEventListener('dragover', (e) => {
      const slotEl = e.target.closest('.slot, .equip-slot');
      if (!slotEl) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'move'; } catch (_) { /* ignore */ }
      slotEl.classList.add('dragover');
    });
    this.el.overlays.addEventListener('dragleave', (e) => {
      const slotEl = e.target.closest?.('.slot, .equip-slot');
      if (slotEl) slotEl.classList.remove('dragover');
    });
    this.el.overlays.addEventListener('drop', (e) => {
      const slotEl = e.target.closest('.slot, .equip-slot');
      if (!slotEl) return;
      e.preventDefault();
      slotEl.classList.remove('dragover');
      let from = this.picked;
      try { const raw = e.dataTransfer.getData('text/plain'); if (raw) from = JSON.parse(raw); } catch (_) { /* ignore */ }
      const to = this._parseSlotEl(slotEl);
      this.picked = null;
      if (from && to) {
        const fromSame = from.kind === to.kind && from.idx === to.idx && from.equipKey === to.equipKey;
        if (!fromSame) { if (this._moveSlot(from, to)) this._syncAfterInventoryChange(); else this._refreshOpenViews(); }
        else this._refreshOpenViews();
      }
    });
    this.el.overlays.addEventListener('keydown', (e) => {
      if (e.target && e.target.id === 'rename-input') {
        if (e.key === 'Enter') { e.preventDefault(); this._commitRename(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.journalState.renamingId = null; this.renderJournal(); }
      } else if (e.target && e.target.id === 'recipe-search') {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.value = ''; this.journalState.search = ''; this._applyRecipeSearchFilter(''); }
      }
    });
    this.el.overlays.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'recipe-search') {
        this.journalState.search = e.target.value;
        this._applyRecipeSearchFilter(e.target.value);
      }
    });

    // HUD clicks: hotbar selection, whistle wheel orders
    this.el.hud.addEventListener('click', (e) => {
      const ord = e.target.closest('[data-order]');
      if (ord) { this.applyWhistleById(ord.dataset.order); return; }
      const slotEl = e.target.closest('#hotbar .slot');
      if (slotEl && !this.blocksGameplay()) {
        const idx = +slotEl.dataset.idx;
        this.game.player.selectHotbar(idx); this.game.player.refreshHeld();
        this._hudCache.hotbar = '';
      }
    });

    // Tooltips
    document.addEventListener('mousemove', (e) => this._hoverTooltip(e));

    // Container / palette close by backdrop clicks
    this.el.container.addEventListener('mousedown', (e) => { if (e.target === this.el.container) this.closeContainer(); });
    this.el.palette.addEventListener('mousedown', (e) => { if (e.target === this.el.palette) this.closeBuildPalette(); });

    // Hover sounds on buttons
    document.addEventListener('mouseover', (e) => {
      const btn = e.target.closest?.('.btn, .jtab, .build-card, .ww-item, .filter-btn');
      if (btn && !btn.classList.contains('disabled')) { try { this.game.audio.play('uiHover', { vol: 0.25 }); } catch (_) { /* ignore */ } }
    });
  }

  /* ======================================================================
   *  Small feedback helpers
   * ==================================================================== */

  banner(title, sub = '', kind = 'quest') {
    if (!this.el.banner) return;
    const kick = { quest: 'Mission', discovery: 'Discovered', cave: 'Cavern', relic: 'Relic Found', danger: 'Danger', tame: 'New Companion', success: 'Well Done', levelup: 'Level Up', boss: 'Apex Predator', info: 'Notice' }[kind] || 'Notice';
    this.el.bannerKicker.textContent = kick;
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub || '';
    this.el.banner.classList.remove('hidden', 'show', 'success', 'relic', 'danger', 'discovery', 'cave');
    this.el.banner.classList.add(kind);
    // restart CSS transition
    void this.el.banner.offsetWidth;
    this.el.banner.classList.add('show');
    this._bannerTimer = 3.9;
  }

  toast(msg, kind = 'info', dur = 3) {
    if (!this.el.toasts) return;
    const d = document.createElement('div');
    d.className = `toast ${kind}`;
    d.innerHTML = escapeHtml(String(msg));
    this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 5) this.el.toasts.removeChild(this.el.toasts.firstChild);
    const life = Math.max(1.2, dur) * 1000;
    setTimeout(() => { d.classList.add('out'); setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 420); }, life);
  }

  damageFlash(amount = 10, type = 'hit') {
    const cls = ['cold', 'freeze', 'poison', 'fire', 'burn', 'heat', 'bleed'].includes(type) ? type.replace('freeze', 'cold').replace('burn', 'fire').replace('heat', 'fire') : '';
    this._flash = Math.min(0.9, this._flash + clamp(amount / 60, 0.18, 0.65));
    this._flashType = cls;
    if (this.el.fxDamage) {
      this.el.fxDamage.className = cls;
      this.el.fxDamage.style.opacity = this._flash.toFixed(2);
    }
  }

  flashHeal() {
    this._healFlash = 0.7;
    if (this.el.fxHeal) this.el.fxHeal.style.opacity = '0.7';
  }

  flashLevel() {
    this._levelFlash = 1;
    if (this.el.fxLevel) this.el.fxLevel.style.opacity = '1';
  }

  fpsText(txt) { if (this.el.fps) { this.el.fps.textContent = txt; if (this._fpsText !== txt) this._fpsText = txt; } }

  setLoading(show, msg) {
    if (!this.el.loading) return;
    if (msg && this.el.loadingMsg) this.el.loadingMsg.textContent = msg;
    this.el.loading.classList.toggle('fade', !show);
  }

  showHud(on) {
    if (this.el.hud) this.el.hud.classList.toggle('hidden', !on);
    if (!on) { this.hideTooltip(); if (this.wheelOpen) { this.wheelOpen = false; this.el.wheel?.classList.add('hidden'); } }
  }

  setCave(active, spec) {
    if (spec) this._caveSpec = spec;
    if (this.el.fxCave) this.el.fxCave.classList.toggle('on', !!active);
    if (this.el.caveInfo) {
      this.el.caveInfo.classList.toggle('hidden', !active);
      if (active && spec) {
        this.el.caveInfo.innerHTML = `<div class="ci-name">${escapeHtml(spec.name)}</div><div class="ci-sub">${escapeHtml(spec.themeName || '')} &middot; hazard: ${escapeHtml(cap(spec.hazard || 'darkness'))} &middot; relic: ${escapeHtml(spec.relicName || '')}</div>`;
      }
    }
    if (!active) {
      if (this.el.caveWall) this.el.caveWall.classList.add('hidden');
      this._hudCache.caveInfo = '';
    }
  }

  setCaveWall(hp, max) {
    if (!this.el.caveWall) return;
    const show = hp > 0 && max > 0;
    this.el.caveWall.classList.toggle('hidden', !show);
    if (show) {
      this.el.caveWallNum.textContent = `${Math.ceil(hp)} / ${Math.ceil(max)}`;
      this.el.caveWallFill.style.width = `${pct(hp, max)}%`;
    }
  }

  setActiveMission(mission, system) {
    this._hudCache.mission = '';
    if (this.el.mtTitle) {
      // immediate lightweight refresh (full update happens next frame)
      if (mission) this.el.mtTitle.textContent = mission.title;
    }
  }

  setPrompt(p) {
    const key = !p ? '' : `${p.key || ''}|${p.label || ''}|${p.sub || ''}|${p.alt || ''}|${p.disabled ? 1 : 0}`;
    if (key === this._promptKey) return;
    this._promptKey = key;
    this._prompt = p;
    if (!this.el.prompt) return;
    if (!p) { this.el.prompt.classList.add('hidden'); return; }
    const keyHtml = p.key === null || p.key === undefined ? '' : `<span class="key">${escapeHtml(p.key)}</span>`;
    this.el.prompt.innerHTML = `${keyHtml}<span>${escapeHtml(p.label || '')}</span>${p.sub ? `<span class="sub">${escapeHtml(p.sub)}</span>` : ''}${p.alt ? `<span class="alt">${escapeHtml(p.alt)}</span>` : ''}`;
    this.el.prompt.classList.remove('hidden');
    if (p.disabled) this.el.prompt.style.opacity = '0.85'; else this.el.prompt.style.opacity = '';
  }

  blocksGameplay() {
    return !!this.screen || this.journalOpen || this.containerOpen || this.buildPaletteOpen || this.pageOpen || this.wheelOpen;
  }

  /* ======================================================================
   *  Main per-frame UI update
   * ==================================================================== */

  update(dt) {
    // banner
    if (this._bannerTimer > 0) {
      this._bannerTimer -= dt;
      if (this._bannerTimer <= 0) this.el.banner?.classList.remove('show');
    }
    // damage flash
    if (this._flash > 0) {
      this._flash = Math.max(0, this._flash - dt * 1.9);
      if (this.el.fxDamage) this.el.fxDamage.style.opacity = this._flash.toFixed(2);
    }
    if (this._healFlash > 0) {
      this._healFlash = Math.max(0, this._healFlash - dt * 1.6);
      if (this.el.fxHeal) this.el.fxHeal.style.opacity = (this._healFlash * 0.9).toFixed(2);
    }
    if (this._levelFlash > 0) {
      this._levelFlash = Math.max(0, this._levelFlash - dt * 1.4);
      if (this.el.fxLevel) this.el.fxLevel.style.opacity = this._levelFlash.toFixed(2);
    }
    if (this.journalOpen) this._updateLive(dt);
    if (!this.el.hud || this.el.hud.classList.contains('hidden')) return;
    this._updateHud(dt);
  }

  _cache(key, value, apply) {
    if (this._cache[key] === value) return false;
    this._cache[key] = value;
    apply(value);
    return true;
  }

  _updateHud(dt) {
    const g = this.game, p = g.player, s = g.survival, w = g.world, sky = w?.sky;
    if (!p || !s || !sky) return;
    const inCave = !!g.caves?.active;
    const hour = sky.hour;
    // ---- clock & place
    this.el.day.textContent = `Day ${sky.day}`;
    this.el.time.textContent = clockText(hour);
    this.el.weather.textContent = inCave ? 'Underground' : (sky.weatherLabel || cap(sky.weather || 'clear'));
    const biomeDef = BIOMES[w.currentBiome];
    const biomeName = inCave ? (g.caves.spec?.name || 'Cave') : (biomeDef?.name || cap(w.currentBiome || 'Island'));
    if (this.el.biome.textContent !== biomeName) this.el.biome.textContent = biomeName;
    const st = s.tempState;
    const cls = st === 'cold' ? 'cold' : st === 'hot' ? 'hot' : 'ok';
    const tempTxt = `${Math.round(s.envTemp)}°C \u2014 ${s.comfortLabel}`;
    if (this.el.temp.textContent !== tempTxt) this.el.temp.textContent = tempTxt;
    if (!this.el.temp.classList.contains(cls)) this.el.temp.className = `temp ${cls}`;

    // ---- compass ribbon
    const heading = (((-p.camYaw * 180 / Math.PI) % 360) + 360) % 360;
    if (this.el.compassStrip && this._compassW) {
      const tx = 160 - this._compassW - (heading / 360) * this._compassW;
      const tr = `translateX(${tx.toFixed(1)}px)`;
      if (this._cache.compass !== tr) { this._cache.compass = tr; this.el.compassStrip.style.transform = tr; }
    }

    // ---- minimap
    this._mapTick += dt;
    if (this._mapTick >= 0.09) { this._mapTick = 0; this._drawMinimap(p, heading, inCave); }

    // ---- overlay toggles
    if (this.el.fxUnderwater) this.el.fxUnderwater.classList.toggle('on', !!p.underwater);
    if (this.el.fxCave) this.el.fxCave.classList.toggle('on', inCave);

    this._updateVitals(p, s, inCave);
    this._updateMissionTracker();
    this._updateStatusChips(p, s, inCave);
    this._updateHotbar(p);
    this._updateHeldInfo(p, g);
    this._updatePanels(p, s, g, inCave);
    this._updateTargetInfo(g);
    this._updateCrosshairHit(g);
  }

  _updateVitals(p, s, inCave) {
    const setBar = (k, val, max, text, low = false) => {
      const r = this.vit[k]; if (!r) return;
      const w = `${pct(val, max).toFixed(1)}%`;
      if (r.fill.style.width !== w) r.fill.style.width = w;
      if (r.val.textContent !== text) r.val.textContent = text;
      r.fill.classList.toggle('low', low);
    };
    setBar('health', s.health, s.maxHealth, `${Math.ceil(s.health)} / ${Math.round(s.maxHealth)}`, s.health / s.maxHealth < 0.25);
    setBar('stamina', s.stamina, s.maxStamina, `${Math.ceil(s.stamina)} / ${Math.round(s.maxStamina)}`, s.stamina / s.maxStamina < 0.18);
    setBar('food', s.food, 100, `${Math.ceil(s.food)} / 100`, s.food < 22);
    setBar('water', s.water, 100, `${Math.ceil(s.water)} / 100`, s.water < 22);
    const showOxy = s.oxygen < s.maxOxygen - 0.5 || p.underwater || p.swimming;
    if (this.vit.oxygen) {
      const r = this.vit.oxygen.row;
      if (r.classList.contains('hidden') === showOxy) r.classList.toggle('hidden', !showOxy);
      if (showOxy) setBar('oxygen', s.oxygen, s.maxOxygen, `${Math.ceil(s.oxygen)} / ${Math.round(s.maxOxygen)}`, s.oxygen / s.maxOxygen < 0.25);
    }
    const showTorpor = s.torpor > 0.5;
    if (this.vit.torpor) {
      const r = this.vit.torpor.row;
      if (r.classList.contains('hidden') === showTorpor) r.classList.toggle('hidden', !showTorpor);
      if (showTorpor) setBar('torpor', s.torpor, s.maxTorpor, `${Math.ceil(s.torpor)} / ${Math.round(s.maxTorpor)}`, s.torpor / s.maxTorpor > 0.75);
    }
    const wt = s.weight, mw = s.maxWeight;
    setBar('weight', wt, mw, `${wt.toFixed(0)} / ${Math.round(mw)}`, false);
    if (this.vit.weight) this.vit.weight.row.classList.toggle('over', s.overloaded);
    if (this.el.vitTemp) {
      const st = s.tempState;
      const cls = `vital temp ${st === 'cold' ? 'cold' : st === 'hot' ? 'hot' : 'ok'}`;
      if (this.el.vitTemp.className !== cls) this.el.vitTemp.className = cls;
      const html = `<span>Body <b>${s.temperature.toFixed(1)}&deg;C</b></span><span class="muted">${escapeHtml(inCave ? (this._caveSpec?.name || 'Cave') : s.comfortLabel)}</span>`;
      if (this._cache.vitTemp !== html) { this._cache.vitTemp = html; this.el.vitTemp.innerHTML = html; }
    }
  }

  _drawMinimap(p, heading, inCave) {
    const ctx = this._minimapCtx; if (!ctx) return;
    const g = this.game, w = g.world;
    const S = 200, span = 760;
    const px = p.position.x, pz = p.position.z;
    const cx = clamp(px, -HALF + span / 2, HALF - span / 2);
    const cz = clamp(pz, -HALF + span / 2, HALF - span / 2);
    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#08141a'; ctx.fillRect(0, 0, S, S);
    const map = w.mapCanvas;
    if (map) {
      const ms = map.width;
      const sx = ((cx - span / 2 + HALF) / SIZE) * ms;
      const sy = ((cz - span / 2 + HALF) / SIZE) * ms;
      const sw = (span / SIZE) * ms;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(map, sx, sy, sw, sw, 0, 0, S, S);
    }
    if (inCave) {
      ctx.fillStyle = 'rgba(6, 8, 14, 0.72)'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = 'rgba(190, 160, 255, 0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 62, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(230, 220, 255, 0.8)'; ctx.font = '600 13px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('CAVE', S / 2, S / 2 + 4);
    } else {
      const sc = S / span;
      const mx = (x) => S / 2 + (x - cx) * sc, my = (z) => S / 2 + (z - cz) * sc;
      // landmarks
      for (const lm of w.landmarks) {
        let show = false, col = '#ffd27a', shape = 'dot';
        switch (lm.type) {
          case 'ruin': show = w.discovered.has(lm.id); col = '#ffb347'; shape = 'square'; break;
          case 'research': show = w.discovered.has(lm.id); col = '#6fc3ff'; shape = 'diamond'; break;
          case 'vista': show = w.discovered.has(lm.id); col = '#9be8ff'; shape = 'tri'; break;
          case 'pocket': show = w.discovered.has(lm.id); col = '#c59bff'; shape = 'dot'; break;
          case 'cave': show = true; col = '#b79bff'; shape = 'cave'; break;
          case 'gate': show = true; col = '#ff6a4d'; shape = 'gate'; break;
          case 'journal': show = w.discovered.has(lm.id) && !w.looted.has(lm.id); col = '#f1e3b5'; shape = 'dot'; break;
          case 'nest': show = w.discovered.has(lm.id) && !w.looted.has(lm.id); col = '#95e08a'; shape = 'dot'; break;
          default: break;
        }
        if (!show) continue;
        const x = mx(lm.x), y = my(lm.z);
        if (x < -8 || y < -8 || x > S + 8 || y > S + 8) continue;
        ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 1.5;
        if (shape === 'square') { ctx.fillRect(x - 3.5, y - 3.5, 7, 7); ctx.strokeRect(x - 3.5, y - 3.5, 7, 7); }
        else if (shape === 'diamond') { ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        else if (shape === 'tri') { ctx.beginPath(); ctx.moveTo(x, y - 5.5); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        else if (shape === 'cave') {
          ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(20, 12, 34, 0.95)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = col; ctx.font = '700 9px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String((lm.caveIndex ?? 0) + 1), x, y + 3);
        } else if (shape === 'gate') {
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
        } else { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
      // gate always visible even if other markers off
    }
    // player arrow at the true player position relative to crop center
    const plx = S / 2 + (px - cx) * (S / span), ply = S / 2 + (pz - cz) * (S / span);
    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(-p.camYaw);
    ctx.fillStyle = '#fff5dc'; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, -8.5); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();

    // label
    const lbl = inCave ? (this._caveSpec?.name || 'Cave') : `${biomeDefName(w.currentBiome)} \u00b7 ${Math.round(px)}, ${Math.round(pz)}`;
    if (this.el.minimapLabel.textContent !== lbl) this.el.minimapLabel.textContent = lbl;
  }

  _updateMissionTracker() {
    const g = this.game, ms = g.missions;
    if (!ms) return;
    const active = ms.activeMission;
    if (!active) {
      const sig = 'done';
      if (this._cache.mission !== sig) {
        this._cache.mission = sig;
        this.el.mtIndex.textContent = `${MISSIONS.length} / ${MISSIONS.length}`;
        this.el.mtTitle.textContent = 'Island Mastered';
        this.el.mtObjs.innerHTML = `<div class="mt-obj done"><span>All missions complete</span><span class="cnt">&#10003;</span></div>`;
      }
      return;
    }
    const idx = ms.activeIndex;
    const prog = active.objectives.map((o) => Math.min(o.count, ms.progressOf(o)));
    const sig = `${active.id}|${prog.join(',')}`;
    if (this._cache.mission === sig) return;
    this._cache.mission = sig;
    this.el.mtIndex.textContent = `${pad2(idx + 1)} / ${pad2(MISSIONS.length)}`;
    this.el.mtTitle.textContent = active.title;
    this.el.mtObjs.innerHTML = active.objectives.map((o, i) => {
      const done = prog[i] >= o.count;
      return `<div class="mt-obj ${done ? 'done' : ''}"><span>${escapeHtml(o.label || `${cap(o.type)} ${o.target}`)}</span><span class="cnt">${done ? '\u2713' : `${fmt(prog[i])}/${fmt(o.count)}`}</span></div>`;
    }).join('');
  }

  _updateStatusChips(p, s, inCave) {
    const chips = [];
    if (s.tempState === 'cold') chips.push(['Cold', 'cold']);
    if (s.tempState === 'hot') chips.push(['Hot', 'warn']);
    if (s.food < 25) chips.push(['Starving', 'bad']);
    if (s.water < 25) chips.push(['Dehydrated', 'bad']);
    if (s.overloaded) chips.push(['Overloaded', 'warn']);
    if (s.torpor > 35) chips.push(['Drowsy', 'bad']);
    if (s.effects.bleed > 0) chips.push(['Bleeding', 'bad']);
    if (s.effects.poison > 0) chips.push(['Poisoned', 'bad']);
    if (s.effects.burn > 0) chips.push(['Burning', 'warn']);
    if (s.effects.fear > 0) chips.push(['Panicked', 'warn']);
    if (p.mount) chips.push(['Mounted', 'good']);
    if (inCave) chips.push(['Deep Dark', 'cold']);
    if (this._caveSpec && inCave) chips.push([cap(this._caveSpec.hazard || 'hazard'), 'bad']);
    const weatherKey = this.game.world.sky.weather;
    if (!inCave && (weatherKey === 'rain' || weatherKey === 'storm')) chips.push([weatherKey === 'storm' ? 'Storm' : 'Rain', 'cold']);
    const sig = chips.map((c) => c.join(':')).join('|');
    if (this._cache.chips === sig) return;
    this._cache.chips = sig;
    this.el.statusFx.innerHTML = chips.map(([t, k]) => `<span class="fx-chip ${k}">${escapeHtml(t)}</span>`).join('');
  }

  _updateHotbar(p) {
    const inv = p.inventory;
    if (!this.el.hotbar) return;
    let sig = `${p.hotbarIndex}|`;
    for (let i = 0; i < 8; i++) {
      const s = inv.slots[i];
      sig += s ? `${s.id}:${s.count}:${s.dur ?? ''}|` : '-|';
    }
    if (this._cache.hotbar === sig) return;
    this._cache.hotbar = sig;
    const d = document.createElement('div');
    d.innerHTML = inv.slots.slice(0, 8).map((s, i) => this.slotHTML('player', i, s, { extraClass: i === p.hotbarIndex ? 'selected' : '', key: String(i + 1), source: 'hud' })).join('');
    // preserve the wrapper children (replace only slot nodes)
    this.el.hotbar.querySelectorAll('.slot').forEach((el) => el.remove());
    while (d.firstChild) this.el.hotbar.appendChild(d.firstChild);
  }

  _updateHeldInfo(p, g) {
    const s = p.heldSlotItem, it = s ? getItem(s.id) : null;
    let html;
    if (!it) html = `<span class="muted">Unarmed &mdash; press <kbd class="kbd">1</kbd>&ndash;<kbd class="kbd">8</kbd> or gather with your fists</span>`;
    else {
      const parts = [`<b>${escapeHtml(it.name)}</b>`];
      if ((s.count || 1) > 1) parts.push(`\u00d7${s.count}`);
      if (it.useKind === 'weapon' && it.weapon?.kind === 'ranged') {
        const ammo = g.combat.currentAmmoDef(it.weapon, it);
        if (ammo) {
          const have = p.inventory.countItem(ammo.id);
          parts.push(`<span class="ammo">${have > 0 ? '' : 'warn '}${escapeHtml(ammo.name)} \u00d7${have}</span>`);
        }
      } else if (it.useKind === 'weapon' && it.weapon?.kind === 'thrown' && !it.stack) {
        // thrown weapons display nothing special
      }
      if (s.dur != null && it.durability) parts.push(`<span class="muted">${Math.ceil(s.dur)}/${it.durability}</span>`);
      html = parts.join(' ');
    }
    if (this._cache.held === html) return;
    this._cache.held = html;
    this.el.heldInfo.innerHTML = html;

    // Build bar
    const bm = g.building?.buildMode;
    if (bm) {
      const opt = bm.option;
      const costHtml = Object.entries(opt.cost).map(([id, qty]) => {
        const have = p.inventory.countItem(id);
        return `<span class="${have >= qty ? 'ok' : 'bad'}">${escapeHtml(itemName(id))} ${have}/${qty}</span>`;
      }).join(' ');
      const bhtml = `<b>${escapeHtml(opt.name)}</b> ${costHtml} <span class="muted">&middot; LMB place &middot; R rotate &middot; Wheel cycle &middot; RMB cancel</span>`;
      if (this._cache.buildBar !== bhtml) { this._cache.buildBar = bhtml; this.el.buildBar.innerHTML = bhtml; }
      if (this.el.buildBar.classList.contains('hidden')) this.el.buildBar.classList.remove('hidden');
    } else if (!this.el.buildBar.classList.contains('hidden')) {
      this.el.buildBar.classList.add('hidden'); this._cache.buildBar = '';
    }
  }

  _updatePanels(p, s, g, inCave) {
    // ---- mount panel
    const m = p.mount;
    if (m) {
      const ms = m._mountState || {};
      const hint = m.isFlyer || m.sp?.ride?.flies ? 'Space: take off / rise &middot; C: descend / land &middot; E: dismount' : m.isAquatic || m.sp?.ride?.swims ? 'Space: surface &middot; C: dive &middot; E: dismount' : 'Space: jump &middot; Shift: gallop &middot; LMB: attack &middot; E: dismount';
      const sub = `${m.sp.name} &middot; Lv ${m.level}${m.saddleItem() ? ' &middot; ' + escapeHtml(m.saddleItem().name) : ''}${ms.flying ? ' &middot; Airborne' : ms.swimming ? ' &middot; Swimming' : ''}`;
      const sig = `${m.id}|${m.displayName}|${Math.ceil(m.hp)}|${Math.ceil(m.stamina)}|${sub}|${hint}`;
      if (this._cache.mount !== sig) {
        this._cache.mount = sig;
        this.el.mountPanel.innerHTML = `
          <div class="mp-name"><span>${escapeHtml(m.displayName)}</span><span class="muted" style="font-size:15px">&times; E dismount</span></div>
          <div class="mp-sub">${sub}</div>
          <div class="bar"><i style="width:${pct(m.hp, m.maxHp).toFixed(0)}%"></i></div>
          <div class="bar stam"><i style="width:${pct(m.stamina, m.maxStamina).toFixed(0)}%"></i></div>
          <div class="mp-hint">${hint}</div>`;
      }
      if (this.el.mountPanel.classList.contains('hidden')) this.el.mountPanel.classList.remove('hidden');
    } else if (!this.el.mountPanel.classList.contains('hidden')) {
      this.el.mountPanel.classList.add('hidden'); this._cache.mount = '';
    }

    // ---- cave wall
    if (inCave && g.caves._wallGroup && g.caves._wallGroup.visible && g.caves._wallHp > 0) {
      this.setCaveWall(g.caves._wallHp, g.caves._wallHpMax);
    } else if (!this.el.caveWall.classList.contains('hidden')) {
      this.el.caveWall.classList.add('hidden');
    }

    // ---- cave info text refresh (relic/guardian state)
    if (inCave && g.caves.spec) {
      const spec = g.caves.spec, pr = g.caves.progress || {};
      const html = `<div class="ci-name">${escapeHtml(spec.name)}</div><div class="ci-sub">${escapeHtml(spec.themeName || '')} &middot; Hazard: ${escapeHtml(cap(spec.hazard || 'dark'))} &middot; Guardian: ${pr.guardianDead ? 'slain' : 'alive'} &middot; Relic: ${pr.relicTaken ? 'taken' : 'hidden'}</div>`;
      if (this._cache.caveInfo !== html) { this._cache.caveInfo = html; this.el.caveInfo.innerHTML = html; }
    }

    // ---- boss bar
    const boss = g.creatures?.boss;
    if (boss && !boss.dead && boss.hp > 0) {
      if (this.el.bossBar.classList.contains('hidden')) this.el.bossBar.classList.remove('hidden');
      const nm = boss.displayName || 'Ashcrown';
      if (this._cache.bossName !== nm) { this._cache.bossName = nm; this.el.bossName.textContent = nm; this.el.bossSub.textContent = `The Crown of Ash \u00b7 Lv ${boss.level}`; }
      this.el.bossFill.style.width = `${pct(boss.hp, boss.maxHp).toFixed(1)}%`;
    } else {
      if (!this.el.bossBar.classList.contains('hidden')) { this.el.bossBar.classList.add('hidden'); this._cache.bossName = ''; }
    }
  }

  _updateTargetInfo(g) {
    const c = g.combat?.aimInfo?.creature;
    const el = this.el.targetInfo;
    if (!c || c.dead || g.combat.aimInfo.dist > 72 || g.caves?.active && c.caveIndex == null && !c.tamed) {
      if (!el.classList.contains('hidden')) el.classList.add('hidden');
      this._cache.target = '';
      return;
    }
    const sp = c.sp;
    const tag = c.knockedOut ? 'Unconscious' : c.isBoss ? 'Apex Predator' : c.isGuardian ? 'Guardian' : c.tamed ? 'Tamed' : cap(c.temperament || 'wild');
    const order = c.tamed && c.order ? WHISTLE_ORDERS.find((o) => o.id === c.order) : null;
    let html = `<div class="ti-name"><span>${escapeHtml(c.displayName)}</span><span class="lvl">Lv ${c.level}</span><span class="gender">${c.gender === 'male' ? '\u2642' : '\u2640'}</span></div>`;
    html += `<div class="ti-sub">${escapeHtml(sp.name)} &middot; <span class="tag">${escapeHtml(tag)}</span>${order ? ` &middot; ${escapeHtml(order.name)}` : ''}${c.pregnant ? ' &middot; Expecting' : ''}</div>`;
    html += `<div class="bar"><i style="width:${pct(c.hp, c.maxHp).toFixed(1)}%"></i></div><div class="bar-lbl"><span>Health</span><span>${Math.ceil(c.hp)} / ${Math.ceil(c.maxHp)}</span></div>`;
    if (c.torpor > 0.5 && !c.tamed) {
      html += `<div class="bar torpor"><i style="width:${pct(c.torpor, c.maxTorpor).toFixed(1)}%"></i></div><div class="bar-lbl"><span>Torpor</span><span>${Math.ceil(c.torpor)} / ${Math.round(c.maxTorpor)}</span></div>`;
    }
    if (c.wild && !c.tamed && sp.tame && sp.tame.method !== 'none') {
      const tamePct = clamp(c.tameProgress, 0, 100);
      if (c.knockedOut && tamePct <= 0) {
        html += `<div class="ti-sub" style="margin:4px 0 0;color:var(--amber-2)">Knocked out &mdash; feed ${escapeHtml(c.favoriteName)} to tame</div>`;
      } else if (tamePct > 0) {
        html += `<div class="bar tame"><i style="width:${tamePct.toFixed(1)}%"></i></div><div class="bar-lbl"><span>Taming ${Math.round(tamePct)}% &middot; Eff ${Math.round((c.effectiveness || 1) * 100)}%</span><span>Fav: ${escapeHtml(c.favoriteName)}</span></div>`;
      } else if (sp.tame.method === 'hand') {
        html += `<div class="ti-sub" style="margin:4px 0 0;color:var(--jade-2)">Hand-tame: feed ${escapeHtml(c.favoriteName)}</div>`;
      }
    }
    if (el.innerHTML !== html) el.innerHTML = html;
    if (el.classList.contains('hidden')) el.classList.remove('hidden');
  }

  _updateCrosshairHit(g) {
    const ch = this.el.crosshair;
    const hot = !!(g.combat?.aimInfo || g.combat?.aimNode || g.combat?.aimStructure);
    const build = !!g.building?.buildMode;
    const cls = `hot${hot ? ' hot' : ''}${build ? ' build' : ''}`;
    if (this._cache.chCls !== cls) { this._cache.chCls = cls; ch.className = cls; }
    const hm = g.combat?.hitMarker;
    if (hm && hm.t > 0) {
      const sig = `${hm.kind}|${hm.text || ''}`;
      if (this._cache.hm !== sig) {
        this._cache.hm = sig;
        this.el.hitmarker.className = hm.kind || 'hit';
        if (this.el.hmText) this.el.hmText.textContent = hm.text || '';
      }
      this.el.hitmarker.style.opacity = clamp(hm.t * 3.2, 0, 1).toFixed(2);
    } else if (this._cache.hmShown) {
      this._cache.hmShown = false; this.el.hitmarker.style.opacity = '0';
    }
    if (hm && hm.t > 0) this._cache.hmShown = true;
  }

  /* ======================================================================
   *  Screens (menus)
   * ==================================================================== */

  openScreen(name, opts = {}) {
    this.screen = name;
    this.screenOpts = opts || {};
    this.hideTooltip();
    const inp = this.game.input;
    inp.wantLock = false; inp.releaseLock();
    this._renderScreen(name, this.screenOpts);
    for (const el of this.el.screens.querySelectorAll('.screen')) el.classList.add('hidden');
    const target = document.getElementById(`screen-${name}`);
    if (target) target.classList.remove('hidden');
  }

  closeScreens() {
    for (const el of this.el.screens.querySelectorAll('.screen')) el.classList.add('hidden');
    this.screen = null; this.screenOpts = {};
    this.hideTooltip();
  }

  _renderScreen(name, opts) {
    const target = document.getElementById(`screen-${name}`);
    if (!target) return;
    switch (name) {
      case 'menu': this._renderMenu(target); break;
      case 'pause': this._renderPause(target); break;
      case 'settings': this._renderSettings(target); break;
      case 'slots': this._renderSlots(target, opts.mode || 'load'); break;
      case 'controls': this._renderControls(target); break;
      case 'credits': this._renderCredits(target); break;
      case 'death': this._renderDeath(target, opts); break;
      case 'victory': this._renderVictory(target, opts); break;
      default: break;
    }
  }

  _renderMenu(target) {
    const g = this.game;
    const list = g.saveSystem.listSlots();
    const latest = g.saveSystem.latestSlot();
    const latestInfo = latest != null ? list[latest] : null;
    let foot;
    if (latestInfo?.exists) {
      const sm = latestInfo.summary || {};
      const when = sm.savedAt ? new Date(sm.savedAt).toLocaleString() : 'recently';
      foot = `Latest save &mdash; <b>Slot ${latest + 1}</b> &middot; Level ${sm.level ?? 1} &middot; Day ${sm.day ?? 1} &middot; ${escapeHtml(sm.biome || 'Island')} &middot; ${sm.tamed ?? 0} companion${(sm.tamed ?? 0) === 1 ? '' : 's'} &middot; <span class="muted">${escapeHtml(when)}</span>`;
    } else {
      foot = 'No expedition saved yet. Three slots &middot; autosave every minute &middot; everything runs locally in your browser.';
    }
    target.innerHTML = `
      <div class="menu-wrap">
        <div>
          <div class="menu-badge">Three.js r188 &middot; Offline Island Survival</div>
          <div class="menu-kicker">Shipwrecked &middot; Untamed &middot; Alive</div>
          <h1 class="menu-title">PRIMAL<em>SURVIVAL</em></h1>
          <p class="menu-tag">Tame the island's beasts, raise a tribe, delve the caves beneath the volcano &mdash; and face the Ashcrown.</p>
        </div>
        <div>
          <div class="menu-buttons">
            <button class="btn primary wide" data-action="continue-game" ${latestInfo?.exists ? '' : 'disabled'}>${latestInfo?.exists ? `Continue &mdash; Slot ${latest + 1}` : 'Continue'}</button>
            <button class="btn wide" data-action="new">New Expedition</button>
            <button class="btn wide" data-action="load">Load Game</button>
            <div class="row" style="gap:9px">
              <button class="btn ghost grow" data-action="settings">Settings</button>
              <button class="btn ghost grow" data-action="controls">Controls</button>
              <button class="btn ghost grow" data-action="credits">Credits</button>
            </div>
          </div>
          <div class="menu-foot">${foot}</div>
        </div>
      </div>
      <div class="menu-version">v1.0 &middot; 30 species &middot; 138 items &middot; 100 blueprints &middot; 19 missions</div>`;
    target.classList.remove('hidden');
  }

  _onAction(action, el) {
    const g = this.game;
    switch (action) {
      case 'continue-game': g.continueGame(); break;
      case 'new': this.openScreen('slots', { mode: 'new' }); break;
      case 'load': this.openScreen('slots', { mode: 'load' }); break;
      case 'settings':
        if (g.state === 'playing') g.openSettings('inGame');
        else if (this.screen === 'slots' || this.screen === 'credits') this.openScreen('settings', { back: 'menu' });
        else this.openScreen('settings', { back: g.state === 'paused' ? 'pause' : 'menu' });
        break;
      case 'controls':
        if (g.state === 'playing') g.openControls('inGame');
        else this.openScreen('controls', { back: g.state === 'paused' ? 'pause' : (this.screen === 'menu' ? 'menu' : this.screenOpts.back || 'menu') });
        break;
      case 'credits': this.openScreen('credits', { back: g.state === 'paused' ? 'pause' : 'menu' }); break;
      case 'pause': g.pauseGame(); break;
      case 'resume': g.resumeGame(); break;
      case 'save': g.saveGame(false); if (this.screen === 'pause') this._renderPause(document.getElementById('screen-pause')); break;
      case 'quit': g.quitToMenu(); break;
      case 'respawn': g.respawnPlayer(); break;
      case 'victory-continue': g.resumeGame(); break;
      default: break;
    }
    if (el) el.blur?.();
  }

  /* ---------- Slots screen ---------- */

  _renderSlots(target, mode) {
    this._slotMode = mode;
    this._confirmSlot = null; this._confirmDelete = null;
    target.innerHTML = `
      <div class="window" style="max-width:1120px">
        <div class="window-head">
          <div><h2>${mode === 'new' ? 'New Expedition' : 'Load Expedition'}</h2>
          <div class="sub">${mode === 'new' ? 'Pick a save slot for your castaway. Existing expeditions in that slot will be overwritten.' : 'Choose a saved expedition to return to the island.'}</div></div>
          <button class="window-close" data-screen-back title="Back">&#10005;</button>
        </div>
        <div class="slot-cards">${this._slotCardsHTML(mode)}</div>
        <div class="row between" style="margin-top:14px">
          <span class="muted small">Saves live in your browser's localStorage. Autosave runs every minute, on sleep and when you leave the page.</span>
          <button class="btn ghost small" data-screen-back>Back</button>
        </div>
      </div>`;
    target.classList.remove('hidden');
  }

  _slotCardsHTML(mode) {
    const list = this.game.saveSystem.listSlots();
    return list.map((s) => {
      let inner = '';
      if (!s.exists) {
        inner = `<div class="sc-num">Slot ${s.slot + 1}</div>
          <div class="sc-name">Untouched Shore</div>
          <div class="sc-empty-note">Empty. A fresh coast, a warm sun, and no idea what lives past the treeline.</div>
          <div class="sc-actions">${mode === 'new' ? `<button class="btn primary small" data-slot-action="new" data-slot="${s.slot}">Start Here</button>` : ''}</div>`;
      } else {
        const sm = s.summary || {};
        const name = `Level ${sm.level ?? 1} Survivor`;
        const confirmNew = this._confirmSlot === s.slot, confirmDel = this._confirmDelete === s.slot;
        inner = `<div class="sc-num">Slot ${s.slot + 1}</div>
          <span class="sc-mode">${sm.bossDefeated ? 'Champion' : sm.inCave ? 'In a cave' : 'Expedition'}</span>
          <div class="sc-name">${escapeHtml(name)}</div>
          <div class="sc-line"><span>Day</span><b>${sm.day ?? 1} &middot; ${clockText(sm.hour ?? 8)}</b></div>
          <div class="sc-line"><span>Region</span><b>${escapeHtml(sm.biome || 'Island')}</b></div>
          <div class="sc-line"><span>Mission</span><b>${escapeHtml(sm.mission || 'Complete')}</b></div>
          <div class="sc-line"><span>Companions</span><b>${sm.tamed ?? 0}</b></div>
          <div class="sc-line"><span>Played</span><b>${fmtDuration(sm.playTime || 0)}</b></div>
          <div class="sc-line"><span>Saved</span><b>${sm.savedAt ? new Date(sm.savedAt).toLocaleString() : '\u2014'}</b></div>
          <div class="sc-actions">
            ${mode === 'new'
              ? `<button class="btn ${confirmNew ? 'danger' : 'primary'} small grow" data-slot-action="new" data-slot="${s.slot}">${confirmNew ? 'Click again to overwrite' : 'Overwrite &amp; Start'}</button>`
              : `<button class="btn primary small grow" data-slot-action="load" data-slot="${s.slot}">Load</button>`}
            <button class="btn ${confirmDel ? 'danger' : 'ghost'} small" data-slot-action="delete" data-slot="${s.slot}">${confirmDel ? 'Confirm' : 'Delete'}</button>
          </div>`;
      }
      return `<div class="slot-card ${s.exists ? '' : 'empty'}">${inner}</div>`;
    }).join('');
  }

  _onSlotAction(action, slot, el) {
    const g = this.game;
    const mode = this._slotMode;
    if (action === 'new') {
      const info = g.saveSystem.listSlots()[slot];
      if (info?.exists && this._confirmSlot !== slot) {
        this._confirmSlot = slot; this._confirmDelete = null;
        this._refreshSlots();
        return;
      }
      g.startNewGame(slot);
    } else if (action === 'load') {
      g.loadSlot(slot);
    } else if (action === 'delete') {
      if (this._confirmDelete !== slot) {
        this._confirmDelete = slot; this._confirmSlot = null;
        this._refreshSlots();
        return;
      }
      g.deleteSlot(slot);
      this._confirmDelete = null;
      this._refreshSlots();
    }
  }

  _refreshSlots() {
    const t = document.getElementById('screen-slots');
    if (t) this._renderSlots(t, this._slotMode);
  }

  /* ---------- Pause screen ---------- */

  _renderPause(target) {
    const g = this.game, s = g.survival, p = g.player, sky = g.world.sky;
    const active = g.missions.activeMission;
    const wt = s?.weight || 0, mw = s?.maxWeight || 0;
    target.innerHTML = `
      <div class="window">
        <div class="window-head">
          <div><h2>Paused</h2><div class="sub">Expedition in progress &middot; the island waits.</div></div>
          <button class="window-close" data-action="resume" title="Resume (Esc)">&#10005;</button>
        </div>
        <div class="summary">
          <span>Level <b>${s?.level ?? 1}</b></span>
          <span>Day <b>${sky?.day ?? 1} &middot; ${clockText(sky?.hour ?? 0)}</b></span>
          <span>Mission <b>${escapeHtml(active?.title || 'All complete')}</b></span>
          <span>Region <b>${escapeHtml(g.inCave ? (g.caves.spec?.name || 'Cave') : (BIOMES[g.world.currentBiome]?.name || 'Island'))}</b></span>
          <span>Companions <b>${g.creatures.tamedList.length}</b></span>
          <span>Weight <b>${wt.toFixed(0)} / ${Math.round(mw)}</b></span>
          <span>Played <b>${fmtDuration(g.playTime || 0)}</b></span>
          <span>Slot <b>${(g.slot ?? 0) + 1}</b></span>
        </div>
        <div class="stack-buttons">
          <button class="btn primary wide" data-action="resume">Resume Expedition</button>
          <div class="row" style="gap:9px">
            <button class="btn jade grow" data-action="save">Save Now</button>
            <button class="btn grow" data-action="settings">Settings</button>
            <button class="btn grow" data-action="controls">Controls</button>
          </div>
          <button class="btn danger wide" data-action="quit">Save &amp; Quit to Main Menu</button>
        </div>
        <div class="muted small" style="margin-top:12px;text-align:center">Autosave runs every minute, when you sleep, and when you close the page.</div>
      </div>`;
    target.classList.remove('hidden');
  }

  /* ---------- Settings screen ---------- */

  _settingSlider(label, key, min, max, step, fmtFn) {
    const v = this.game.settings[key];
    return `<div class="setting-row">
      <label>${label}</label>
      <input type="range" data-setting="${key}" data-fmt="${key}" min="${min}" max="${max}" step="${step}" value="${v}" />
      <output data-out="${key}">${fmtFn(v)}</output>
    </div>`;
  }

  _renderSettings(target) {
    const st = this.game.settings;
    const fmtVol = (v) => `${Math.round(v * 100)}%`;
    target.innerHTML = `
      <div class="window" style="max-width:1040px">
        <div class="window-head">
          <div><h2>Settings</h2><div class="sub">Audio, controls, graphics quality and field-of-view. Changes apply immediately.</div></div>
          <button class="window-close" data-screen-back title="Back">&#10005;</button>
        </div>
        <div class="settings-cols">
          <div class="settings-col">
            <h3>Audio</h3>
            ${this._settingSlider('Master Volume', 'master', 0, 1, 0.01, fmtVol)}
            ${this._settingSlider('Music', 'music', 0, 1, 0.01, fmtVol)}
            ${this._settingSlider('Effects', 'sfx', 0, 1, 0.01, fmtVol)}
            ${this._settingSlider('Ambience', 'ambience', 0, 1, 0.01, fmtVol)}
            <div class="setting-row"><label>Mute All</label><div class="toggle ${st.muted ? 'on' : ''}" data-toggle="muted" role="switch" aria-checked="${st.muted ? 'true' : 'false'}"></div><span></span></div>
            <h3 style="margin-top:18px">Controls</h3>
            ${this._settingSlider('Look Sensitivity', 'sensitivity', 0.0008, 0.005, 0.0001, (v) => `${(v / 0.0022).toFixed(1)}\u00d7`)}
            <div class="setting-row"><label>Invert Y Axis</label><div class="toggle ${st.invertY ? 'on' : ''}" data-toggle="invertY" role="switch" aria-checked="${st.invertY ? 'true' : 'false'}"></div><span></span></div>
          </div>
          <div class="settings-col">
            <h3>Graphics</h3>
            ${this._settingSlider('Field of View', 'fov', 55, 100, 1, (v) => `${v}\u00b0`)}
            <div class="setting-row" style="grid-template-columns:128px 1fr 0;padding-bottom:2px"><label>Quality Preset</label><div></div><span></span></div>
            <div class="row wrap" style="gap:6px;margin-bottom:8px">
              ${QUALITY_ORDER.map((q) => `<button class="btn small ${st.quality === q ? 'primary' : 'ghost'}" data-quality-pick="${q}" title="${QUALITY_PRESETS[q].shadows ? 'Shadows on' : 'No shadows'}">${QUALITY_PRESETS[q].name}</button>`).join('')}
            </div>
            <div class="setting-row" style="grid-template-columns:1fr;border-bottom:none;padding-top:0"><span class="muted small">${escapeHtml(qualityDesc(st.quality))}</span></div>
            <div class="setting-row"><label>Show FPS</label><div class="toggle ${st.showFps ? 'on' : ''}" data-toggle="showFps" role="switch" aria-checked="${st.showFps ? 'true' : 'false'}"></div><span></span></div>
            <div class="setting-row"><label>Auto Step-Down</label><div class="toggle ${st.autoStepDown ? 'on' : ''}" data-toggle="autoStepDown" role="switch" aria-checked="${st.autoStepDown ? 'true' : 'false'}"></div><span></span></div>
            <div class="setting-row" style="grid-template-columns:1fr;border-bottom:none"><span class="muted small">Auto step-down lowers quality one notch if the frame rate stays low. Streaming chunks, LOD distance and shadow budgets follow the preset.</span></div>
            <div class="divider"></div>
            <div class="muted small">Settings are stored separately from your expeditions, so they carry across all three save slots.</div>
          </div>
        </div>
        <div class="row between" style="margin-top:16px">
          <span class="muted small">Press <kbd class="kbd">Esc</kbd> to go back.</span>
          <button class="btn primary" data-screen-back>Done</button>
        </div>
      </div>`;
    target.classList.remove('hidden');
  }

  _onSlider(input) {
    const key = input.dataset.setting;
    const val = parseFloat(input.value);
    const out = document.querySelector(`[data-out="${key}"]`);
    if (out) out.textContent = key === 'fov' ? `${val}\u00b0` : key === 'sensitivity' ? `${(val / 0.0022).toFixed(1)}\u00d7` : `${Math.round(val * 100)}%`;
    this.game.settings[key] = val;
    this.game.applySettings();
  }

  _onToggleSetting(key) {
    const v = !this.game.settings[key];
    this.game.settings[key] = v;
    const tog = document.querySelector(`#screen-settings [data-toggle="${key}"]`);
    if (tog) { tog.classList.toggle('on', v); tog.setAttribute('aria-checked', v ? 'true' : 'false'); }
    this.game.applySettings();
  }

  _setSetting(key, val) {
    this.game.settings[key] = val;
    this.game.applySettings();
    const t = document.getElementById('screen-settings');
    if (t && this.screen === 'settings') this._renderSettings(t);
  }

  /* ---------- Controls & credits ---------- */

  _renderControls(target) {
    const rows = (list) => list.map(([k, v]) => `<div class="ctrl-row"><span>${v}</span><span class="keys">${k.split(' ').map((x) => (x === '/' || x === '·' || x === '—' ? `<span class="muted">${x}</span>` : `<kbd class="kbd">${escapeHtml(x)}</kbd>`)).join('')}</span></div>`).join('');
    target.innerHTML = `
      <div class="window" style="max-width:1080px">
        <div class="window-head">
          <div><h2>Controls</h2><div class="sub">Every key can be reached with one hand on the keyboard and one on the mouse.</div></div>
          <button class="window-close" data-screen-back title="Back">&#10005;</button>
        </div>
        <div class="controls-grid">
          <div>
            <div class="chapter-title">On Foot</div>
            ${rows([['W A S D / Arrows', 'Move'], ['Shift', 'Sprint (hold)'], ['Space', 'Jump / swim up / fly up / climb'], ['C', 'Crouch toggle / dive / descend'], ['Left Click', 'Attack / harvest / use / place'], ['Right Click', 'Aim, zoom (hold) / cancel build'], ['E', 'Interact / ride / dismount / loot'], ['Mouse', 'Look around'], ['V', 'First / third person camera']])}
            <div class="chapter-title">Building</div>
            ${rows([['B', 'Open build palette / cancel build mode'], ['Left Click', 'Place highlighted piece'], ['R', 'Rotate piece 90\u00b0'], ['Mouse Wheel', 'Cycle to next piece'], ['Right Click', 'Leave build mode']])}
          </div>
          <div>
            <div class="chapter-title">Companions</div>
            ${rows([['Q', 'Whistle wheel (10 orders)'], ['1 &ndash; 0', 'Pick an order while the wheel is open'], ['E', 'Feed wild / knocked-out creature, ride tamed'], ['F', 'Open roster & field guide'], ['LMB', 'Mounted attack / mounted harvesting']])}
            <div class="chapter-title">Journal & Hotbar</div>
            ${rows([['Tab', 'Field journal'], ['M', 'Open map tab'], ['1 &ndash; 8', 'Select hotbar slot'], ['Mouse Wheel', 'Cycle hotbar'], ['X', 'Cycle ammunition type'], ['H', 'This help sheet'], ['Esc', 'Pause / close open panel'], ['Shift + Click', 'Quick move / quick equip in journal'], ['Right Click', 'Use, equip or split a stack'], ['Double Click', 'Use or equip']])}
          </div>
        </div>
        <div class="row between" style="margin-top:14px">
          <span class="muted small">Click the game view to capture the mouse. Press Esc to release it.</span>
          <button class="btn primary" data-screen-back>Back</button>
        </div>
      </div>`;
    target.classList.remove('hidden');
  }

  _renderCredits(target) {
    target.innerHTML = `
      <div class="window credits-body" style="max-width:820px">
        <div class="window-head">
          <div><h2>Credits</h2><div class="sub">Built with care and very few files.</div></div>
          <button class="window-close" data-screen-back title="Back">&#10005;</button>
        </div>
        <h3>Engine</h3>
        <p><b>Three.js r188</b> &mdash; MIT License, Copyright &copy; 2010-2026 three.js authors. Bundled locally under <code>vendor/three/</code> with its license file (<code>THREE_LICENSE</code>).</p>
        <h3>Ground Textures &mdash; Poly Haven (CC0)</h3>
        <p>The eight local ground textures are from <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, released under CC0: <em>leafy_grass</em>, <em>forrest_ground_01</em>, <em>coast_sand_01</em>, <em>brown_mud_02</em>, <em>rock_face</em>, <em>snow_02</em>, <em>bark_brown_02</em> and <em>rock_boulder_dry</em>.</p>
        <h3>Typefaces</h3>
        <p><b>Big Shoulders Display</b> and <b>Barlow Condensed</b> &mdash; SIL Open Font License 1.1. Bundled locally under <code>assets/fonts/</code>.</p>
        <h3>Everything Else</h3>
        <p>Terrain, creatures, models, item icons, sound effects, biome ambience, adaptive music and interface art are original and generated procedurally at runtime &mdash; polygons, shaders, WebAudio synthesis and inline SVG.</p>
        <h3>Island Field Notes</h3>
        <p>30 species across 11 biomes, 5 cave levels beneath a dormant volcano, 19 expedition missions, and one very large problem wearing a crown of lava.</p>
        <div class="row between" style="margin-top:16px">
          <span class="muted small">Thanks for washing ashore.</span>
          <button class="btn primary" data-screen-back>Back</button>
        </div>
      </div>`;
    target.classList.remove('hidden');
  }

  _renderDeath(target, opts) {
    const g = this.game, s = g.survival;
    let cause = opts.cause || opts.source;
    if (cause && typeof cause === 'object') cause = cause.name || cause.label || cause.type || 'the island';
    cause = cause ? cap(String(cause)) : 'the island';
    const active = g.missions.activeMission;
    target.innerHTML = `
      <div class="window">
        <h1>You Died</h1>
        <div class="cause">${escapeHtml(cause)} claimed you on Day ${g.world.sky.day}.</div>
        <div class="victory-stats" style="grid-template-columns:repeat(3,1fr)">
          <div class="vs"><b>${s.level}</b><span>Level</span></div>
          <div class="vs"><b>${g.creatures.tamedList.length}</b><span>Companions</span></div>
          <div class="vs"><b>${fmtDuration(g.playTime || 0)}</b><span>Survived</span></div>
        </div>
        <div class="muted small" style="margin-bottom:14px">Mission in progress: ${escapeHtml(active?.title || 'none')} &middot; Your gear stays with you when you wake.</div>
        <div class="stack-buttons">
          <button class="btn primary wide" data-action="respawn">Respawn at Bed / Shore</button>
          <button class="btn ghost wide" data-action="quit">Quit to Main Menu</button>
        </div>
        <div class="tips">Tip: sleeping bags and beds set your respawn point. Carry food, water and a torch into the caves.</div>
      </div>`;
    target.classList.remove('hidden');
  }

  _renderVictory(target, opts) {
    const g = this.game, s = g.survival, stats = opts.stats || {};
    target.innerHTML = `
      <div class="window">
        <div class="menu-badge" style="margin-bottom:10px">Island Champion</div>
        <h1>The Ashcrown Falls</h1>
        <div class="vsub">The mountain is quiet. The island breathes again &mdash; and it is yours.</div>
        <div class="victory-stats">
          <div class="vs"><b>${s.level}</b><span>Level</span></div>
          <div class="vs"><b>${fmtDuration(g.playTime || 0)}</b><span>Play Time</span></div>
          <div class="vs"><b>${g.creatures.stats.tamed || stats.tamed || 0}</b><span>Tamed</span></div>
          <div class="vs"><b>${g.creatures.stats.hatched || 0}</b><span>Hatched</span></div>
        </div>
        <div class="muted small" style="margin-bottom:16px">${stats.kills ?? g.creatures.stats.killed ?? 0} creatures faced &middot; ${stats.bred ?? g.creatures.stats.bred ?? 0} breeds &middot; ${g.missions.completed.length} / ${MISSIONS.length} missions complete</div>
        <div class="stack-buttons">
          <button class="btn primary wide" data-action="victory-continue">Continue Exploring</button>
          <button class="btn ghost wide" data-action="quit">Quit to Main Menu</button>
        </div>
      </div>`;
    target.classList.remove('hidden');
  }

  /* ======================================================================
   *  Whistle wheel
   * ==================================================================== */

  openWheel() {
    if (this.wheelOpen) return;
    this.wheelOpen = true;
    const inp = this.game.input;
    inp.wantLock = false; inp.releaseLock();
    this.el.wheel.classList.remove('hidden');
    this.game.audio?.play?.('uiOpen', { vol: 0.5 });
  }

  closeWheel() {
    if (!this.wheelOpen) return;
    this.wheelOpen = false;
    this.el.wheel.classList.add('hidden');
    if (this.game.state === 'playing' && !this.blocksGameplay()) {
      this.game.input.wantLock = true; this.game.input.requestLock();
    }
  }

  toggleWheel() { if (this.wheelOpen) this.closeWheel(); else this.openWheel(); }

  applyWhistleById(id) {
    const res = this.game.creatures.applyWhistle(id, {});
    if (res?.msg) this.toast(res.msg, res.count > 0 ? 'success' : 'info', 2.2);
    this.closeWheel();
  }

  /* ======================================================================
   *  Slots, tooltips, item helpers
   * ==================================================================== */

  slotHTML(kind, idx, s, opts = {}) {
    const it = s ? getItem(s.id) : null;
    const cls = ['slot'];
    if (it) cls.push('filled', `rarity-${it.rarity || 'common'}`);
    else if (opts.hotbar) cls.push('empty-hot');
    if (opts.extraClass) cls.push(opts.extraClass);
    if (this.picked && this.picked.kind === kind && this.picked.idx === idx && (this.picked.equipKey || null) === null) cls.push('picked');
    const attrs = [`class="${cls.join(' ')}"`, `data-slot-kind="${kind}"`, `data-idx="${idx}"`];
    if (it) { attrs.push(`data-item-id="${escapeHtml(s.id)}"`, 'draggable="true"'); }
    else attrs.push('draggable="false"');
    let inner = '';
    if (it) {
      inner += itemIcon(it);
      if ((s.count || 1) > 1) inner += `<span class="count">${fmtCount(s.count)}</span>`;
      if (it.durability && s.dur != null) {
        const dp = clamp((s.dur / it.durability) * 100, 0, 100);
        inner += `<span class="dur"><b class="${dp < 25 ? 'low' : dp < 55 ? 'mid' : ''}" style="width:${dp.toFixed(0)}%"></b></span>`;
      }
    }
    if (opts.key !== undefined && opts.key !== null) inner += `<span class="key">${escapeHtml(String(opts.key))}</span>`;
    return `<div ${attrs.join(' ')}>${inner}</div>`;
  }

  _parseSlotEl(el) {
    if (!el || !el.dataset) return null;
    const kind = el.dataset.slotKind;
    if (!kind) return null;
    if (kind === 'equip') return { kind: 'equip', equipKey: el.dataset.equip, idx: -1 };
    return { kind, idx: +el.dataset.idx, equipKey: null };
  }

  _samePos(a, b) {
    return !!a && !!b && a.kind === b.kind && a.idx === b.idx && (a.equipKey || null) === (b.equipKey || null);
  }

  _invFor(pos) {
    if (!pos) return null;
    if (pos.kind === 'player') return this.game.player.inventory;
    if (pos.kind === 'storage') return this.container?.inv || null;
    return null;
  }

  _slotData(pos) {
    if (!pos) return null;
    if (pos.kind === 'equip') return this.game.player.equipment.slots[pos.equipKey] || null;
    const inv = this._invFor(pos);
    return inv ? inv.slots[pos.idx] || null : null;
  }

  equipSlotHTML(def) {
    const eq = this.game.player.equipment;
    const s = eq.slots[def.key];
    const it = s ? getItem(s.id) : null;
    const cls = ['equip-slot', it ? 'filled' : 'empty'];
    const picked = this.picked && this.picked.kind === 'equip' && this.picked.equipKey === def.key;
    if (picked) cls.push('picked');
    const glyphs = { head: '&#9678;', chest: '&#11042;', legs: '&#11043;', hands: '&#9995;', feet: '&#128099;', offhand: '&#11040;' };
    let inner = '';
    if (it) {
      let durHtml = '';
      if (it.durability && s.dur != null) {
        const dp = clamp((s.dur / it.durability) * 100, 0, 100);
        durHtml = `<span class="dur" style="position:absolute;left:6px;right:6px;bottom:6px;"><b class="${dp < 25 ? 'low' : dp < 55 ? 'mid' : ''}" style="width:${dp.toFixed(0)}%"></b></span>`;
      }
      inner = itemIcon(it) + durHtml;
    } else {
      inner = `<span class="es-ph">${glyphs[def.key] || '&#9671;'}</span>`;
    }
    return `<div class="${cls.join(' ')}" data-slot-kind="equip" data-equip="${def.key}" ${it ? `data-item-id="${escapeHtml(s.id)}" draggable="true"` : 'draggable="false"'}>
      ${inner}<span class="es-label">${escapeHtml(def.name)}</span></div>`;
  }

  _itemLines(it, slot) {
    const lines = [];
    const add = (k, v) => { if (v !== undefined && v !== null && v !== '') lines.push([k, v]); };
    add('Category', CATEGORY_LABELS[it.cat] || cap(it.cat || ''));
    add('Rarity', cap(it.rarity || 'common'));
    const count = slot ? (slot.count || 1) : 1;
    if (slot && ((it.stack || 1) > 1 || count > 1)) add('Quantity', `${count} / ${it.stack || 1}`);
    if (it.weight != null) add('Weight', `${(it.weight * count).toFixed(2)} kg${count > 1 ? ` (${it.weight} each)` : ''}`);
    if (it.durability) add('Durability', `${Math.ceil(slot?.dur ?? it.durability)} / ${it.durability}`);
    if (it.armor) add('Armour', `+${it.armor}`);
    if (it.coldResist) add('Cold Resist', `+${Math.round(it.coldResist * 100)}%`);
    if (it.heatResist) add('Heat Resist', `+${Math.round(it.heatResist * 100)}%`);
    if (it.equipSlot) add('Equip Slot', cap(it.equipSlot));
    if (it.useKind === 'weapon' && it.weapon) {
      const w = it.weapon, parts = [];
      if (w.kind) parts.push(cap(w.kind));
      if (w.damage) parts.push(`${w.damage} dmg`);
      if (w.torpor) parts.push(`${w.torpor} torpor`);
      if (w.range) parts.push(`range ${w.range}m`);
      if (w.cooldown) parts.push(`${w.cooldown}s`);
      add('Weapon', parts.join(' \u00b7 '));
      if (w.tool) {
        const g = Object.entries(w.gather || {});
        add(`Tool (${cap(w.tool)})`, g.length ? g.slice(0, 4).map(([k, v]) => `${itemName(k)} \u00d7${v}`).join(', ') : 'Harvesting');
      }
      if (Array.isArray(w.ammo)) add('Ammo', w.ammo.map(itemName).join(', '));
      if (w.sneakMult) add('Sneak Attack', `\u00d7${w.sneakMult}`);
    }
    if (it.ammoType) add('Ammo Type', cap(it.ammoType));
    if (it.nutrition) {
      const n = it.nutrition, parts = [];
      const names = { hunger: 'Hunger', thirst: 'Thirst', health: 'Health', stamina: 'Stamina', oxygen: 'Oxygen', torpor: 'Torpor', temp: 'Warmth' };
      for (const [k, v] of Object.entries(n)) {
        if (k === 'cure' || !v) continue;
        parts.push(`${names[k] || cap(k)} ${v > 0 ? '+' : ''}${v}`);
      }
      if (parts.length) add('Nutrition', parts.join(' \u00b7 '));
      if (Array.isArray(n.cure) && n.cure.length) add('Cures', n.cure.map(cap).join(', '));
    }
    if (it.fits) add('Fits', it.fits.map((f) => SADDLE_LABELS[f] || cap(f)).join(', '));
    if (it.eggSpecies) { const sp = getSpecies(it.eggSpecies); if (sp) add('Species', `${sp.name} (${sp.breed?.tempMin ?? '?'}\u2013${sp.breed?.tempMax ?? '?'}\u00b0C)`); }
    if (it.relicIndex != null) add('Relic', `${it.relicIndex + 1} of 5 \u2014 opens the Ashcrown Gate`);
    if (it.light) add('Light', 'Glows in the dark');
    if (it.lore) add('Lore', it.lore);
    return lines;
  }

  _tooltipHTML(it, slot) {
    const rar = `rarity-text-${it.rarity || 'common'}`;
    const lines = this._itemLines(it, slot).filter(([k]) => k !== 'Category' && k !== 'Rarity');
    const hint = slot
      ? 'Right-click: use, equip or split \u00b7 Shift-click: quick move \u00b7 Drag: rearrange'
      : 'Click to inspect';
    return `<div class="tt-name ${rar}">${escapeHtml(it.name)}</div>
      <div class="tt-sub">${escapeHtml(CATEGORY_LABELS[it.cat] || cap(it.cat || ''))} \u00b7 <span class="${rar}">${escapeHtml(cap(it.rarity || 'common'))}</span></div>
      <div class="tt-desc">${escapeHtml(it.desc || '')}</div>
      ${lines.map(([k, v]) => `<div class="tt-line"><span>${escapeHtml(k)}</span><b>${escapeHtml(String(v))}</b></div>`).join('')}
      <div class="tt-hint">${hint}</div>`;
  }

  hideTooltip() {
    if (this.el.tooltip) this.el.tooltip.classList.add('hidden');
  }

  _hoverTooltip(e) {
    const tip = this.el.tooltip;
    if (!tip) return;
    const t = e.target;
    if (!t || !t.closest) { this.hideTooltip(); return; }
    if (t.closest('#item-tooltip')) return;
    const holder = t.closest('[data-item-id]');
    if (!holder || !holder.closest('#overlays, #hud, #screens')) { this.hideTooltip(); return; }
    if (holder.closest('#hotbar') && this.blocksGameplay()) { this.hideTooltip(); return; }
    if (holder.closest('.recipe-row') && this._dragActive) { this.hideTooltip(); return; }
    const it = getItem(holder.dataset.itemId);
    if (!it) { this.hideTooltip(); return; }
    let slot = null;
    if (holder.classList.contains('slot') || holder.classList.contains('equip-slot')) {
      const pos = this._parseSlotEl(holder);
      if (pos) slot = this._slotData(pos);
    }
    const html = this._tooltipHTML(it, slot);
    if (this._lastHoverTip !== html) { this._lastHoverTip = html; tip.innerHTML = html; }
    tip.classList.remove('hidden');
    const pad = 12, tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = e.clientX + 20, y = e.clientY + 18;
    if (x + tw + pad > window.innerWidth) x = e.clientX - tw - 16;
    if (y + th + pad > window.innerHeight) y = Math.max(pad, e.clientY - th - 14);
    tip.style.left = `${Math.max(pad, x)}px`;
    tip.style.top = `${Math.max(pad, y)}px`;
  }

  _itemDetailHTML(it, slot, actions = '') {
    const rar = `rarity-text-${it.rarity || 'common'}`;
    const lines = this._itemLines(it, slot).filter(([k]) => k !== 'Category' && k !== 'Rarity');
    const grid = lines.map(([k, v]) => `<div><span class="muted">${escapeHtml(k)}:</span> <b>${escapeHtml(String(v))}</b></div>`).join('');
    return `<div class="item-detail" data-item-id="${escapeHtml(it.id)}">
      <div class="id-head">
        <div class="id-icon">${itemIcon(it)}</div>
        <div><div class="id-name ${rar}">${escapeHtml(it.name)}</div>
        <div class="id-cat">${escapeHtml(CATEGORY_LABELS[it.cat] || cap(it.cat || ''))} \u00b7 <span class="${rar}">${escapeHtml(cap(it.rarity || 'common'))}</span></div></div>
      </div>
      <div class="id-desc">${escapeHtml(it.desc || '')}</div>
      <div class="id-grid">${grid}</div>
      ${actions}
    </div>`;
  }

  /* ======================================================================
   *  Inventory operations
   * ==================================================================== */

  _afterInvChange() {
    const g = this.game, p = g.player;
    p.refreshArmor?.();
    p.refreshHeld?.();
    g.survival.syncWeight?.();
    this._cache.hotbar = '';
    this._refreshOpenViews();
  }

  _syncAfterInventoryChange() { this._afterInvChange(); }

  _refreshOpenViews() {
    this.hideTooltip();
    this._lastHoverTip = '';
    if (this.journalOpen) this.renderJournal();
    if (this.containerOpen) this.renderContainer();
  }

  _quickMove(pos) {
    const g = this.game, p = g.player, invP = p.inventory, eq = p.equipment;
    if (pos.kind === 'equip') {
      const left = eq.unequip(invP, pos.equipKey);
      if (!left) { this.toast('Backpack is full or too heavy.', 'warning', 2); return; }
      this._afterInvChange(); return;
    }
    const inv = this._invFor(pos);
    if (!inv) return;
    const A = inv.slots[pos.idx];
    if (!A) return;
    const it = getItem(A.id);
    if (pos.kind === 'storage') {
      const moved = inv.transferTo(invP, pos.idx, Infinity, -1);
      if (moved > 0) { this._afterInvChange(); return; }
      this.toast(invP.freeSlots <= 0 ? 'Backpack is full.' : 'Too heavy to carry any more.', 'warning', 2);
      return;
    }
    // player inventory
    if (this.containerOpen && this.container?.inv) {
      const moved = inv.transferTo(this.container.inv, pos.idx, Infinity, -1);
      if (moved > 0) { this._afterInvChange(); return; }
      this.toast('Storage is full.', 'warning', 2);
      return;
    }
    const eqKey = equipSlotFor(it);
    if (eqKey) {
      if (eq.equip(invP, pos.idx, eqKey)) { g.audio?.play?.('equip', { gain: 0.6 }); this._afterInvChange(); }
    }
  }

  _moveSlot(from, to) {
    const g = this.game, p = g.player, eq = p.equipment, invP = p.inventory;
    const a = this._slotData(from);
    if (!a) return false;
    if (from.kind === 'equip' && to.kind === 'equip') return false;
    if (from.kind === 'equip') {
      const inv = this._invFor(to);
      if (!inv) return false;
      const left = inv.add(a.id, 1, { dur: a.dur ?? undefined });
      if (left > 0) { this.toast('No room in the backpack.', 'warning', 2); return false; }
      eq.slots[from.equipKey] = null;
      this._afterInvChange();
      return true;
    }
    if (to.kind === 'equip') {
      if (from.kind !== 'player') { this.toast('Move the item into your backpack first.', 'info', 2); return false; }
      const ok = eq.equip(invP, from.idx, to.equipKey);
      if (ok) { g.audio?.play?.('equip', { gain: 0.6 }); this._afterInvChange(); }
      return ok;
    }
    const invA = this._invFor(from), invB = this._invFor(to);
    if (!invA || !invB) return false;
    const A = invA.slots[from.idx];
    if (!A) return false;
    if (invA === invB) {
      const ok = invA.swapSlots(from.idx, to.idx);
      if (ok) this._afterInvChange();
      return ok;
    }
    const B = invB.slots[to.idx];
    const it = getItem(A.id), max = it?.stack || 1;
    if (B && B.id === A.id && max > 1) {
      const take = Math.min(max - B.count, A.count);
      if (take > 0) {
        B.count += take; A.count -= take;
        if (A.count <= 0) invA.slots[from.idx] = null;
        this._afterInvChange(); return true;
      }
      return false;
    }
    if (!B) {
      const moved = invA.transferTo(invB, from.idx, Infinity, to.idx);
      if (moved > 0) { this._afterInvChange(); return true; }
      if (invB.kind === 'player') this.toast('Too heavy to carry.', 'warning', 2);
      return false;
    }
    // swap two different items between inventories, honouring the player's carry weight
    if (invB.kind === 'player' && invA.kind !== 'player') {
      const curW = invB.totalWeight();
      const wA = (it?.weight || 0) * A.count, wB = (getItem(B.id)?.weight || 0) * B.count;
      if (curW - wB + wA > g.survival.maxWeight + 1e-6) { this.toast('Too heavy to swap.', 'warning', 2); return false; }
    }
    invB.slots[to.idx] = A; invA.slots[from.idx] = B;
    this._afterInvChange();
    return true;
  }

  _slotClick(el, e) {
    const pos = this._parseSlotEl(el);
    if (!pos) return;
    const data = this._slotData(pos);
    if (!data && !this.picked) return;
    if (e.shiftKey) { this._quickMove(pos); return; }
    if (this.picked) {
      const from = this.picked; this.picked = null;
      if (this._samePos(from, pos)) { this._refreshOpenViews(); return; }
      this._moveSlot(from, pos);
      return;
    }
    if (data) {
      if (pos.kind !== 'equip') this.journalState.selectedItemId = data.id;
      this.picked = pos;
      this.game.audio?.play?.('uiClick', { gain: 0.35 });
      this._refreshOpenViews();
    }
  }

  _slotRightClick(slotEl) {
    const pos = this._parseSlotEl(slotEl);
    if (!pos) return;
    const data = this._slotData(pos);
    if (!data) { this.picked = null; this._refreshOpenViews(); return; }
    this.picked = null;
    if (pos.kind === 'equip') {
      const ok = this.game.player.equipment.unequip(this.game.player.inventory, pos.equipKey);
      if (!ok) this.toast('Backpack is full or too heavy.', 'warning', 2);
      this._afterInvChange();
      return;
    }
    if (pos.kind === 'storage') { this._quickMove(pos); return; }
    if ((data.count || 1) > 1) {
      const inv = this._invFor(pos);
      if (inv && inv.splitSlot(pos.idx)) { this._afterInvChange(); return; }
    }
    this._useSlot(pos);
  }

  _useSlot(pos) {
    const g = this.game, p = g.player, s = g.survival;
    if (!pos || s.dead) return;
    if (pos.kind === 'equip') {
      const ok = p.equipment.unequip(p.inventory, pos.equipKey);
      if (!ok) this.toast('Backpack is full or too heavy.', 'warning', 2);
      this._afterInvChange(); return;
    }
    if (pos.kind === 'storage') { this._quickMove(pos); return; }
    const inv = p.inventory, slot = inv.slots[pos.idx];
    if (!slot) return;
    const it = getItem(slot.id);
    if (!it) return;
    const eqKey = equipSlotFor(it);
    if (eqKey) {
      if (p.equipment.equip(inv, pos.idx, eqKey)) { g.audio?.play?.('equip', { gain: 0.6 }); this._afterInvChange(); }
      return;
    }
    if ((it.useKind === 'food' || it.useKind === 'tonic') && it.nutrition) {
      s.applyNutrition(it.nutrition);
      inv.removeFromSlot(pos.idx, 1);
      g.audio?.play?.(it.useKind === 'tonic' ? 'potion' : 'eat', { gain: 0.7 });
      this.flashHeal();
      if (g.effects?.heal) { const v = p.getChestPosition ? p.getChestPosition(new (p.position.constructor)()) : null; if (v) g.effects.heal(v, 5); }
      g.missions?.record?.('use', it.id, 1, { silent: true });
      this.toast(`Used ${it.name}`, 'success', 1.6);
      this._afterInvChange();
      return;
    }
    if (it.useKind === 'map') { this.journalTab = 'map'; this.renderJournal(); return; }
    if (it.useKind === 'weapon' || it.cat === 'tool' || it.cat === 'ammo') {
      const hb = p.hotbarIndex;
      if (pos.idx !== hb) {
        inv.swapSlots(pos.idx, hb);
        this.toast(`${it.name} moved to hotbar ${hb + 1}.`, 'info', 1.8);
        this._afterInvChange();
      }
      return;
    }
    if (it.useKind === 'saddle') { this.toast('Hold the saddle in your hotbar and left-click near an unsaddled companion to put it on.', 'info', 3.2); return; }
    if (it.useKind === 'egg') { this.toast('Eggs hatch in nests kept at the right temperature. Tamed pairs lay fertilised eggs.', 'info', 3.2); return; }
    if (it.useKind === 'relic' || it.useKind === 'sigil') { this.toast('Carry this to the Ashcrown Gate in the caldera.', 'info', 2.4); return; }
    if (pos.idx < 8) { p.selectHotbar(pos.idx); this.toast(`${it.name} readied.`, 'info', 1.4); }
    else { this._quickMove({ kind: 'player', idx: pos.idx }); }
  }

  /* ======================================================================
   *  Journal — open / close / render
   * ==================================================================== */

  openJournal(tab = null) {
    const g = this.game;
    if (g.state !== 'playing') return;
    if (g.survival?.dead) return;
    if (this.pageOpen) { this.closePage(true); }
    if (this.journalOpen) {
      if (tab && SLOT_LABELS[tab] && tab !== this.journalTab) { this.journalTab = tab; this.renderJournal(); }
      return;
    }
    if (this.containerOpen) this.closeContainer(true);
    if (this.buildPaletteOpen) this.closeBuildPalette(true);
    if (this.wheelOpen) this.closeWheel();
    if (tab && SLOT_LABELS[tab]) this.journalTab = tab;
    this.journalOpen = true;
    this.picked = null;
    this.journalState.renamingId = null;
    this.journalState.confirm = null;
    this.hideTooltip();
    this._lastHoverTip = '';
    const inp = g.input;
    inp.wantLock = false; inp.releaseLock();
    this.el.journal.classList.remove('hidden');
    this.renderJournal();
    g.audio?.play?.('journal', { gain: 0.7 });
  }

  closeJournal(keepLock = false) {
    if (!this.journalOpen) return;
    this.journalOpen = false;
    this.picked = null;
    this.journalState.renamingId = null;
    this.journalState.confirm = null;
    this.hideTooltip();
    this._lastHoverTip = '';
    this.el.journal.classList.add('hidden');
    this.el.journal.innerHTML = '';
    if (!keepLock && this.game.state === 'playing' && !this.blocksGameplay()) {
      this.game.input.wantLock = true; this.game.input.requestLock();
    }
  }

  renderJournal() {
    const g = this.game;
    if (!this.journalOpen || !g.player || !g.survival) return;
    if (!SLOT_LABELS[this.journalTab]) this.journalTab = 'inventory';
    const el = this.el.journal;
    // remember scroll positions of inner scrollers
    const scrolls = {};
    el.querySelectorAll('[data-scroll-key]').forEach((n) => { scrolls[n.dataset.scrollKey] = n.scrollTop; });
    const activeInput = document.activeElement && document.activeElement.id === 'recipe-search' ? document.activeElement : null;
    const selStart = activeInput ? activeInput.selectionStart : null;

    const tab = this.journalTab;
    const s = g.survival, p = g.player, sky = g.world.sky;
    const xpNeed = s.level >= MAX_LEVEL ? 1 : xpToNext(s.level);
    const xpPct = s.level >= MAX_LEVEL ? 100 : pct(s.xp, xpNeed);
    const meta = `
      <div class="journal-meta">
        <div class="jh-stat"><span>Level</span><b class="amber">${s.level}${s.level >= MAX_LEVEL ? ' MAX' : ''}</b><div class="xp-mini"><i style="width:${xpPct.toFixed(1)}%"></i></div></div>
        <div class="jh-stat"><span>Insight</span><b class="violet">${s.insight}</b></div>
        ${s.statPoints > 0 ? `<div class="jh-stat"><span>Stat Points</span><b class="amber">${s.statPoints}</b></div>` : ''}
        <div class="jh-stat"><span>Day</span><b>${sky.day} \u00b7 ${clockText(sky.hour)}</b></div>
        <div class="jh-stat"><span>Slot ${(g.slot ?? 0) + 1}</span><b>${escapeHtml(g.inCave ? (g.caves.spec?.name || 'Cave') : (BIOMES[g.world.currentBiome]?.name || 'Island'))}</b></div>
        <button class="window-close" data-journal-close title="Close (Tab / Esc)">&#10005;</button>
      </div>`;

    const tabDefs = [['inventory', 'Inventory', ''], ['crafting', 'Crafting', g.crafting.queue.length ? String(g.crafting.queue.length) : ''], ['blueprints', 'Blueprints', ''], ['creatures', 'Creatures', g.creatures.tamedList.length ? String(g.creatures.tamedList.length) : ''], ['map', 'Map', ''], ['missions', 'Missions', `${g.missions.completed.length}/${MISSIONS.length}`], ['survivor', 'Survivor', s.statPoints > 0 ? String(s.statPoints) : '']];
    const tabsHtml = tabDefs.map(([id, label, badge], i) => `<button class="jtab ${id === tab ? 'active' : ''}" data-jtab="${id}"><span class="jt-key">${i + 1}</span>${label}${badge ? `<span class="jt-badge">${badge}</span>` : ''}</button>`).join('');

    let body = '', foot = '';
    switch (tab) {
      case 'inventory': body = this._journalInventory(); foot = '<span><b>Right-click</b> use / equip / split</span><span><b>Shift-click</b> quick equip or move</span><span><b>Drag</b> rearrange</span><span><b>Double-click</b> use</span>'; break;
      case 'crafting': body = this._journalCrafting(); foot = '<span>Stations must be within 9.5 m</span><span><b>Queue</b> up to 6 jobs</span><span>Crafting continues while you explore</span>'; break;
      case 'blueprints': body = this._journalBlueprints(); foot = '<span>Spend <b>Insight</b> (from XP and discoveries) to learn new blueprints</span><span>75 blueprints are known from the start; 25 armour recipes unlock over time</span>'; break;
      case 'creatures': body = this._journalCreatures(); foot = '<span><b>Q</b> whistle wheel in the field</span><span>Feed wild creatures with <b>E</b></span><span>Ride needs adulthood and the right saddle</span>'; break;
      case 'map': body = this._journalMap(); foot = '<span>Discovered places stay marked</span><span>Cave entrances and the gate are always charted</span>'; break;
      case 'missions': body = this._journalMissions(); foot = '<span>Missions unlock in order</span><span>Rewards arrive automatically on completion</span>'; break;
      case 'survivor': body = this._journalSurvivor(); foot = '<span><b>2 stat points</b> per level</span><span>Perks cost Insight</span><span>Field notes are hidden across the island</span>'; break;
      default: break;
    }

    el.innerHTML = `<div class="journal-window" data-journal-tab="${tab}">
      <div class="journal-head">
        <div class="jh-title"><h1>Field Journal</h1><span class="jh-sub">${this.journalTab === 'map' ? 'Survey Map' : 'Expedition Log'}</span></div>
        ${meta}
      </div>
      <div class="journal-tabs">${tabsHtml}</div>
      <div class="journal-body">${body}</div>
      <div class="journal-foot">${foot}</div>
    </div>`;

    this._liveQueueLen = g.crafting.queue.length;
    // restore scroll positions
    el.querySelectorAll('[data-scroll-key]').forEach((n) => {
      const k = n.dataset.scrollKey;
      if (scrolls[k] != null) n.scrollTop = scrolls[k];
    });
    if (tab === 'map') requestAnimationFrame(() => this._drawJournalMap());
    if (tab === 'crafting' && activeInput) {
      const inp = document.getElementById('recipe-search');
      if (inp) { inp.focus(); try { inp.setSelectionRange(selStart, selStart); } catch (_) { /* ignore */ } }
    }
    if (this.journalState.renamingId) {
      const ri = document.getElementById('rename-input');
      if (ri) { ri.focus(); ri.select(); }
    }
  }

  _journalInventory() {
    const g = this.game, p = g.player, inv = p.inventory, eq = p.equipment, s = g.survival;
    const selId = this.journalState.selectedItemId;
    let selIt = selId ? getItem(selId) : null;
    let selSlot = null;
    if (selIt) selSlot = inv.slots.find((x) => x && x.id === selId) || eq.slots && Object.values(eq.slots).find((x) => x && x.id === selId) || null;
    if (selId && !selSlot) { selIt = null; }

    let actions = '';
    if (selIt) {
      if (equipSlotFor(selIt)) actions = `<button class="btn mini primary" data-use-item="${escapeHtml(selIt.id)}">Equip</button>`;
      else if (selIt.useKind === 'food' || selIt.useKind === 'tonic') actions = `<button class="btn mini jade" data-use-item="${escapeHtml(selIt.id)}">Use</button>`;
      else if (selIt.useKind === 'map') actions = `<button class="btn mini" data-use-item="${escapeHtml(selIt.id)}">Open Map</button>`;
      else if (selIt.useKind === 'weapon' || selIt.cat === 'tool' || selIt.cat === 'ammo') actions = `<button class="btn mini" data-use-item="${escapeHtml(selIt.id)}">Ready on Hotbar</button>`;
    }
    const detailHtml = selIt
      ? this._itemDetailHTML(selIt, selSlot, actions)
      : `<div class="muted small" style="line-height:1.5">Click an item to inspect it here.<br/><br/><b class="amber">Hotbar 1 \u2013 8</b> is the strip at the top of your pack. Equip armour, carry food and water, and keep a tool or weapon ready for each job.<br/><br/><b class="amber">Field tip:</b> your fists can gather fiber, thatch, stone, flint and wood \u2014 slow but free. A pickaxe or hatchet transforms what you can harvest.</div>`;

    let hotHtml = '', packHtml = '';
    for (let i = 0; i < inv.slotCount; i++) {
      const isHot = i < 8;
      const html = this.slotHTML('player', i, inv.slots[i], isHot ? { key: String(i + 1), hotbar: true, extraClass: i === p.hotbarIndex ? 'selected' : '' } : {});
      if (isHot) hotHtml += html; else packHtml += html;
    }
    const wt = s.weight, mw = s.maxWeight;
    return `<div class="inv-layout">
      <div class="inv-side" data-scroll-key="inv-side">
        <div class="panel-block">
          <h3>Equipment <span class="h-note">Armour ${eq.totalArmor()}</span></h3>
          <div class="equip-grid">${EQUIP_SLOTS.map((d) => this.equipSlotHTML(d)).join('')}</div>
          <div class="armor-line"><span>Armour total</span><b>${eq.totalArmor()}</b></div>
          <div class="armor-line"><span>Cold resistance</span><b>${Math.round((s.coldResist || 0) * 100)}%</b></div>
          <div class="armor-line"><span>Heat resistance</span><b>${Math.round((s.heatResist || 0) * 100)}%</b></div>
        </div>
        <div class="panel-block">
          <h3>Item Details <span class="h-note">${selIt ? escapeHtml(selIt.name) : 'Nothing selected'}</span></h3>
          ${detailHtml}
        </div>
      </div>
      <div class="inv-main">
        <div class="inv-head">
          <h3>Backpack</h3>
          <div class="weight ${s.overloaded ? 'over' : ''}">Weight <b>${wt.toFixed(1)}</b> / ${Math.round(mw)} kg &nbsp;\u00b7&nbsp; ${inv.usedSlots} / ${inv.slotCount} slots ${s.overloaded ? '<span class="red">\u00b7 Overloaded!</span>' : ''}</div>
        </div>
        <div class="inv-lists" data-scroll-key="inv-main">
          <div class="list-label"><span>Hotbar</span><span>Keys 1 \u2013 8 \u00b7 wheel cycles</span></div>
          <div class="slot-grid hotbar-strip">${hotHtml}</div>
          <div class="list-label"><span>Pack</span><span class="row" style="gap:8px"><button class="btn mini ghost" data-inv-action="sort">Sort Pack</button></span></div>
          <div class="slot-grid pack">${packHtml}</div>
        </div>
      </div>
    </div>`;
  }

  _applyRecipeSearchFilter(q) {
    this.journalState.search = q;
    if (this.journalOpen && this.journalTab === 'crafting') this.renderJournal();
  }

  /* ======================================================================
   *  Journal — Crafting tab
   * ==================================================================== */

  _journalCrafting() {
    const g = this.game, cs = g.crafting, inv = g.player.inventory, s = g.survival, st = this.journalState;
    const stations = cs.getAvailableStations();
    const q = (st.search || '').trim().toLowerCase();
    const station = st.station || 'all', cat = st.cat || 'all';

    const matches = (r) => {
      if (station !== 'all' && r.station !== station) return false;
      if (cat !== 'all' && r.cat !== cat) return false;
      if (st.knownOnly && !cs.isUnlocked(r.id)) return false;
      if (q) {
        const hay = `${r.name} ${r.desc || ''} ${r.cat} ${r.ingredients.map(([id]) => itemName(id)).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };
    const list = RECIPE_LIST.filter(matches);
    if (!list.some((r) => r.id === st.selectedRecipe)) st.selectedRecipe = list.length ? list[0].id : null;
    const selId = st.selectedRecipe;

    const stationCounts = {}, catCounts = {};
    for (const r of RECIPE_LIST) { stationCounts[r.station] = (stationCounts[r.station] || 0) + 1; catCounts[r.cat] = (catCounts[r.cat] || 0) + 1; }
    const cats = Object.keys(catCounts);
    const filtersHtml = `
      <div class="filter-group">
        <div class="fg-title">Stations</div>
        <button class="filter-btn ${station === 'all' ? 'active' : ''}" data-station-filter="all"><span>All Stations</span><span class="cnt">${RECIPE_LIST.length}</span></button>
        ${STATION_ORDER.map((id) => {
          const on = cs.stationAvailable(id, stations);
          return `<button class="filter-btn ${station === id ? 'active' : ''}" data-station-filter="${id}" title="${escapeHtml(STATIONS[id]?.desc || '')}"><span class="dot ${on ? 'on' : ''}"></span><span>${escapeHtml(STATIONS[id]?.name || cap(id))}</span><span class="cnt">${stationCounts[id] || 0}</span></button>`;
        }).join('')}
      </div>
      <div class="filter-group">
        <div class="fg-title">Categories</div>
        <button class="filter-btn ${cat === 'all' ? 'active' : ''}" data-cat-filter="all"><span>All Categories</span><span class="cnt">${RECIPE_LIST.length}</span></button>
        ${cats.map((c) => `<button class="filter-btn ${cat === c ? 'active' : ''}" data-cat-filter="${escapeHtml(c)}"><span>${escapeHtml(c)}</span><span class="cnt">${catCounts[c]}</span></button>`).join('')}
      </div>
      <div class="filter-group">
        <div class="fg-title">Show</div>
        <button class="filter-btn ${st.knownOnly ? 'active' : ''}" data-craft-known="1"><span>Known blueprints only</span><span class="cnt">${cs.unlockedCount()}</span></button>
      </div>`;

    const listHtml = list.length ? list.map((r) => {
      const it = getItem(r.output);
      const unlocked = cs.isUnlocked(r.id);
      const stOn = cs.stationAvailable(r.station, stations);
      const chk = unlocked ? cs.canCraft(r.id, { stations }) : null;
      return `<div class="recipe-row ${r.id === selId ? 'selected' : ''} ${!unlocked ? 'locked' : ''}" data-recipe="${r.id}" data-item-id="${escapeHtml(r.output)}">
        <div class="rr-icon">${itemIcon(it)}${!unlocked ? '<span class="lock">&#128274;</span>' : ''}</div>
        <div class="grow">
          <div class="rr-name">${escapeHtml(r.name)}${(r.count || 1) > 1 ? ` <span class="muted" style="font-weight:500;font-size:14px">\u00d7${r.count}</span>` : ''}</div>
          <div class="rr-sub">
            <span class="st ${stOn ? '' : 'missing'}">${escapeHtml(STATIONS[r.station]?.name || cap(r.station))}</span>
            ${r.ingredients.map(([id, n]) => { const have = inv.countItem(id); return `<span class="${have >= n ? 'ok' : 'no'}">${escapeHtml(itemName(id))} ${have}/${n}</span>`; }).join('')}
          </div>
        </div>
        <div class="rr-actions">${unlocked ? (chk?.ok ? '<span class="pill good">Ready</span>' : `<span class="pill">Lv ${r.level}</span>`) : `<span class="pill violet">${r.insight} \u2726</span>`}</div>
      </div>`;
    }).join('') : `<div class="queue-empty" style="padding:14px 4px">No recipes match those filters.</div>`;

    const r = selId ? getRecipe(selId) : null;
    let detailHtml;
    if (!r) {
      detailHtml = `<div class="recipe-detail"><div class="muted">Select a recipe to see its details.</div></div>`;
    } else {
      const it = getItem(r.output);
      const unlocked = cs.isUnlocked(r.id);
      const chk = cs.canCraft(r.id, { stations });
      const stOn = cs.stationAvailable(r.station, stations);
      const ingHtml = r.ingredients.map(([id, n]) => { const have = inv.countItem(id); return `<div class="ing ${have >= n ? 'ok' : 'no'}"><span>${escapeHtml(itemName(id))} <span class="muted">(have ${have})</span></span><b>${n}</b></div>`; }).join('');
      let actionsHtml;
      if (!unlocked) {
        const ui = cs.unlockInfo(r.id);
        actionsHtml = `<div class="rd-reason">${escapeHtml(ui.ok ? `Blueprint locked \u2014 learn it for ${ui.cost} insight.` : (ui.reason || 'Locked'))}</div>
          <button class="btn ${ui.ok ? 'primary' : 'ghost'} small" data-unlock="${r.id}" ${ui.ok ? '' : 'disabled'}>Unlock Blueprint (${r.insight} insight)</button>`;
      } else {
        let maxN = 6;
        for (const [id, n] of r.ingredients) maxN = Math.min(maxN, Math.floor(inv.countItem(id) / n));
        maxN = Math.max(1, Math.min(6, maxN));
        actionsHtml = `<div class="row wrap" style="gap:7px">
          <button class="btn primary small" data-craft="${r.id}" data-count="1" ${chk.ok ? '' : 'disabled'}>Craft</button>
          <button class="btn small" data-craft="${r.id}" data-count="5" ${chk.ok ? '' : 'disabled'}>Craft \u00d75</button>
          <button class="btn small ghost" data-craft="${r.id}" data-count="${maxN}" ${(chk.ok && maxN > 1) ? '' : 'disabled'}>Craft Max (${maxN})</button>
        </div>${!chk.ok ? `<div class="rd-reason">${escapeHtml(chk.reason || 'Cannot craft yet')}</div>` : ''}`;
      }
      detailHtml = `<div class="recipe-detail">
        <div class="rd-head"><div class="rd-icon">${itemIcon(it)}</div><div>
          <h3>${escapeHtml(r.name)}${(r.count || 1) > 1 ? ` <span class="muted" style="font-size:18px">\u00d7${r.count}</span>` : ''}</h3>
          <div class="rd-cat">${escapeHtml(r.cat)} \u00b7 ${escapeHtml(CATEGORY_LABELS[it.cat] || '')}</div>
        </div></div>
        <div class="rd-desc">${escapeHtml(r.desc || it.desc || '')}</div>
        <div class="rd-ing">${ingHtml}</div>
        <div class="rd-meta">
          <span>Station <span class="badge-station ${stOn ? 'on' : 'off'}">${escapeHtml(STATIONS[r.station]?.name || cap(r.station))}</span></span>
          <span>Time <b>${r.time}s</b></span><span>XP <b>+${r.xp}</b></span><span>Insight <b>+${r.insight || 0}</b></span><span>Level <b>${r.level}</b></span>
        </div>
        ${actionsHtml}
      </div>`;
    }

    const queue = cs.queue;
    const qHtml = queue.length ? queue.map((j, i) => {
      const jr = getRecipe(j.recipeId); if (!jr) return '';
      const jit = getItem(jr.output);
      const total = Math.max(0.1, j.timeTotal || jr.time), left = Math.max(0, j.timeLeft);
      const prog = clamp(100 * (1 - left / total), 0, 100);
      const rightTxt = j.blocked ? 'Waiting for space' : `${left.toFixed(1)}s`;
      return `<div class="queue-item ${j.blocked ? 'blocked' : ''}" data-job="${i}">
        <div class="qi-icon">${itemIcon(jit)}</div>
        <div><div class="qi-name">${escapeHtml(jr.name)} <span data-job-time="${i}">${rightTxt}</span></div><div class="qi-bar"><i data-job-bar="${i}" style="width:${prog.toFixed(1)}%"></i></div></div>
        <button class="btn mini ghost" data-cancel-job="${i}" title="Cancel and refund ingredients">&#10005;</button>
      </div>`;
    }).join('') : `<div class="queue-empty">Nothing queued. Crafted items finish while you explore \u2014 up to 6 jobs at once.</div>`;

    return `<div class="craft-layout">
      <div class="craft-filters" data-scroll-key="craft-filters">${filtersHtml}</div>
      <div style="display:flex;flex-direction:column;min-height:0">
        <input class="search-input" id="recipe-search" type="text" placeholder="Search recipes, stations or ingredients\u2026" value="${escapeHtml(st.search || '')}" autocomplete="off" spellcheck="false" />
        <div class="recipe-list" data-scroll-key="recipe-list">${listHtml}</div>
      </div>
      <div class="craft-side" data-scroll-key="craft-side">
        ${detailHtml}
        <div class="craft-queue"><h3>Crafting Queue <span>${queue.length} / 6 jobs</span></h3>${qHtml}</div>
      </div>
    </div>`;
  }

  /* ======================================================================
   *  Journal — Blueprints tab
   * ==================================================================== */

  _journalBlueprints() {
    const g = this.game, cs = g.crafting, s = g.survival;
    const filter = this.journalState.bpFilter || 'all';
    const knownTotal = cs.unlockedCount();
    const tierInfo = {
      1: ['Tier I \u00b7 Field Basics', 'Known from the start'],
      2: ['Tier II \u00b7 Survival Blueprints', '1 insight each'],
      3: ['Tier III \u00b7 Expedition Blueprints', '2 insight each'],
      4: ['Tier IV \u00b7 Master Blueprints', '3 insight each'],
      5: ['Tier V \u00b7 Primal Blueprints', '4 \u2013 5 insight each'],
    };
    const shown = RECIPE_LIST.filter((r) => {
      const unlocked = cs.isUnlocked(r.id);
      if (filter === 'known' && !unlocked) return false;
      if (filter === 'locked' && unlocked) return false;
      return true;
    });
    const byTier = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const r of shown) (byTier[r.tier] || byTier[1]).push(r);
    const tiersHtml = [1, 2, 3, 4, 5].map((t) => {
      const rs = byTier[t]; if (!rs.length) return '';
      const cards = rs.map((r) => {
        const it = getItem(r.output);
        const unlocked = cs.isUnlocked(r.id);
        let status;
        if (unlocked) status = `<span class="ok">&#10003; Known</span> \u00b7 ${escapeHtml(STATIONS[r.station]?.name || cap(r.station))}`;
        else {
          const ui = cs.unlockInfo(r.id);
          status = ui.ok
            ? `<button class="btn mini primary" data-unlock="${r.id}">Learn \u00b7 ${ui.cost} insight</button>`
            : `<span class="no">${escapeHtml(ui.reason || 'Locked')}</span>`;
        }
        return `<div class="bp-card ${unlocked ? 'known' : ''}" data-item-id="${escapeHtml(r.output)}">
          <div class="bp-icon">${itemIcon(it)}</div>
          <div class="grow">
            <div class="bp-name">${escapeHtml(r.name)}${(r.count || 1) > 1 ? ` <span class="muted" style="font-size:13px">\u00d7${r.count}</span>` : ''}</div>
            <div class="bp-sub">${status}</div>
          </div>
          ${unlocked ? '<div class="bp-lock" style="color:var(--jade-2)">&#10003;</div>' : '<div class="bp-lock">&#128274;</div>'}
        </div>`;
      }).join('');
      return `<div class="bp-tier"><div class="bp-tier-head"><h4>${tierInfo[t][0]}</h4><span>${tierInfo[t][1]} \u00b7 ${rs.length} blueprint${rs.length === 1 ? '' : 's'}</span></div><div class="bp-grid">${cards}</div></div>`;
    }).join('');
    const filterBtns = [['all', 'All'], ['known', 'Known'], ['locked', 'Locked']].map(([id, label]) => `<button class="btn small ${filter === id ? 'primary' : 'ghost'}" data-bp-filter="${id}">${label}</button>`).join('');
    return `<div style="height:100%;display:flex;flex-direction:column;min-height:0">
      <div class="bp-head">
        <div><h3>Blueprint Atlas</h3><div class="muted small">${knownTotal} of ${RECIPE_LIST.length} blueprints learned \u00b7 <b class="violet">${s.insight}</b> insight available</div></div>
        <div class="row" style="gap:6px">${filterBtns}</div>
      </div>
      <div class="tab-scroll" data-scroll-key="bp-scroll" style="flex:1;min-height:0">${tiersHtml || '<div class="queue-empty">No blueprints match this filter.</div>'}</div>
    </div>`;
  }

  /* ======================================================================
   *  Journal — Creatures tab
   * ==================================================================== */

  _journalCreatures() {
    const g = this.game, cm = g.creatures;
    const sub = this.journalState.creatureTab || 'roster';
    const tamed = cm.tamedList;
    const seen = SPECIES_LIST.filter((sp) => cm.guideFor(sp.id)?.seen).length;
    const subBtns = `<div class="subtabs">
      <button class="subtab ${sub === 'roster' ? 'active' : ''}" data-creature-tab="roster">Companions <span class="muted">(${tamed.length})</span></button>
      <button class="subtab ${sub === 'guide' ? 'active' : ''}" data-creature-tab="guide">Field Guide <span class="muted">(${seen} / ${SPECIES_LIST.length})</span></button>
    </div>`;
    let content;
    if (sub === 'roster') {
      if (!tamed.length) {
        content = `<div class="panel-block" style="max-width:640px"><h3>No companions yet</h3>
          <div class="muted small" style="line-height:1.6">Tame wild creatures by feeding them. <b class="amber">Hand-taming</b> (Dodos, Parasaurs and other gentle species) only needs the right food in your pack \u2014 walk up and press <kbd class="kbd">E</kbd>. <b class="amber">Knockout taming</b> needs torpor first: slingshot stones, clubs or tranq arrows, then feed while it sleeps.<br/><br/>Once tamed, companions follow you, carry gear, fight beside you and can be ridden with the right saddle. Set Q for whistle orders and F to open this roster in the field.</div></div>`;
      } else {
        content = `<div class="roster-grid">${tamed.map((c) => this._rosterCardHTML(c)).join('')}</div>`;
      }
    } else {
      content = `<div class="guide-grid">${SPECIES_LIST.map((sp) => this._guideCardHTML(sp)).join('')}</div>`;
    }
    return `<div style="height:100%;display:flex;flex-direction:column;min-height:0">
      <div class="row between" style="align-items:flex-start;flex-wrap:wrap;gap:8px">${subBtns}<div class="muted small" style="padding-top:8px">Tamed ${cm.stats.tamed || 0} \u00b7 Hatched ${cm.stats.hatched || 0} \u00b7 Bred ${cm.stats.bred || 0}</div></div>
      <div class="tab-scroll" data-scroll-key="creatures-scroll" style="flex:1;min-height:0">${content}</div>
    </div>`;
  }

  _rosterCardHTML(c) {
    const g = this.game, p = g.player, sp = c.sp;
    const mounted = p.mount === c;
    const order = WHISTLE_ORDERS.find((o) => o.id === c.order);
    const saddle = c.saddleItem ? c.saddleItem() : (c.saddle ? getItem(c.saddle) : null);
    const renaming = this.journalState.renamingId === c.id;
    const confirm = this.journalState.confirm === `release:${c.id}`;
    const canRideNow = c.canRide ? c.canRide() : false;
    const inCaveMismatch = !!g.inCave && c.caveIndex == null;
    const badges = [];
    if (mounted) badges.push('<span class="pill good">Riding</span>');
    badges.push(`<span class="pill ${c.isAdult ? '' : 'warn'}">${escapeHtml(cap(c.ageStage || 'adult'))}</span>`);
    if (c.pregnant) badges.push('<span class="pill violet">Expecting</span>');
    if (saddle) badges.push(`<span class="pill good">${escapeHtml(saddle.name)}</span>`);
    else if (sp.ride) badges.push(`<span class="pill">Needs ${escapeHtml(SADDLE_LABELS[sp.ride.saddleType || c.saddleSlotType()] || 'a saddle')}</span>`);
    if (order) badges.push(`<span class="pill">${escapeHtml(order.name)}</span>`);
    if ((c.generation || 1) > 1) badges.push(`<span class="pill violet">Gen ${c.generation}</span>`);
    if (c.mutation) badges.push('<span class="pill violet">Mutation</span>');
    if (c.raisedFromBaby) badges.push('<span class="pill good">Hand-raised</span>');
    if (c.knockedOut) badges.push('<span class="pill red">Unconscious</span>');

    const bar = (cls, label, val, max, txt) => `<div class="mini-bar ${cls}"><div class="mb-top"><span>${label}</span><b>${txt ?? `${Math.ceil(val)} / ${Math.round(max)}`}</b></div><div class="mb-track"><i style="width:${pct(val, max).toFixed(1)}%"></i></div></div>`;
    const growthPct = clamp((c.growth ?? 1) * 100, 0, 100);
    const careVal = clamp(c.care ?? 0, 0, 100);
    const rideLabel = mounted ? 'Dismount' : 'Ride';
    const breedInfo = sp.breed && sp.breed.mode ? (sp.breed.mode === 'egg' ? 'Lays eggs' : 'Live birth') : 'Cannot breed';
    const tipRide = mounted ? 'Dismount' : (canRideNow ? 'Ride this companion' : !c.isAdult ? 'Too young to ride' : !c.saddle ? 'Saddle required \u2014 hold it in your hotbar and left-click nearby' : 'Saddle does not fit');

    return `<div class="roster-card ${mounted ? 'mounted' : ''}" data-creature="${escapeHtml(c.id)}">
      <div class="rc-top">
        <div class="rc-portrait">${creatureSilhouette(sp)}</div>
        <div class="grow">
          <div class="rc-name">${escapeHtml(c.displayName)}</div>
          <div class="rc-sub"><span class="lvl">Lv ${c.level}</span> \u00b7 ${escapeHtml(sp.name)} \u00b7 ${c.gender === 'male' ? '\u2642' : '\u2640'}${c.isBoss ? ' \u00b7 Apex' : ''}${inCaveMismatch ? ' \u00b7 <span class="muted">outside (in cave with you? no)</span>' : ''}</div>
          <div class="rc-badges">${badges.join('')}</div>
        </div>
      </div>
      <div class="rc-bars">
        ${bar('hp', 'Health', c.hp, c.maxHp)}
        ${bar('stam', 'Stamina', c.stamina, c.maxStamina)}
        ${c.isAdult ? bar('care', 'Care', careVal, 100, `${Math.round(careVal)}%`) : `<div class="mini-bar care"><div class="mb-top"><span>Growth</span><b>${Math.round(growthPct)}%</b></div><div class="mb-track"><i style="width:${growthPct.toFixed(1)}%"></i></div></div>`}
        <div class="mini-bar"><div class="mb-top"><span>Food</span><b>${escapeHtml(c.favoriteName || '\u2014')}</b></div><div class="mb-top" style="margin:0"><span>Breeding</span><b>${escapeHtml(breedInfo)}${c.breedCooldown > 0 ? ` \u00b7 rest ${Math.ceil(c.breedCooldown)}s` : ''}</b></div></div>
      </div>
      ${renaming ? `<div class="row" style="gap:6px"><input id="rename-input" class="search-input" style="margin:0;flex:1" maxlength="24" value="${escapeHtml(c.name || c.displayName)}" placeholder="Name your companion" autocomplete="off" spellcheck="false" /><button class="btn mini primary" data-creature-action="rename-save" data-id="${escapeHtml(c.id)}">Save</button><button class="btn mini ghost" data-creature-action="rename-cancel">Cancel</button></div>` : ''}
      <div class="rc-actions">
        <button class="btn mini ${mounted ? 'primary' : canRideNow ? 'jade' : 'ghost'}" data-creature-action="ride" data-id="${escapeHtml(c.id)}" title="${escapeHtml(tipRide)}">${rideLabel}</button>
        <button class="btn mini ghost" data-creature-action="rename" data-id="${escapeHtml(c.id)}">Rename</button>
        <button class="btn mini ghost" data-creature-action="breed" data-id="${escapeHtml(c.id)}" title="Ask this companion to breed with a nearby eligible mate">Breed</button>
        <button class="btn mini ${confirm ? 'danger' : 'ghost'}" data-creature-action="release" data-id="${escapeHtml(c.id)}" title="Release back into the wild">${confirm ? 'Confirm release?' : 'Release'}</button>
      </div>
    </div>`;
  }

  _guideCardHTML(sp) {
    const g = this.game, cm = g.creatures;
    const info = cm.guideFor(sp.id) || {};
    const hab = (sp.habitat || []).map((h) => BIOMES[h]?.name || cap(h)).join(', ');
    if (!info.seen) {
      return `<div class="guide-card unknown">
        <div class="gc-portrait" style="opacity:.32;filter:grayscale(1) brightness(.8)">${creatureSilhouette(sp)}</div>
        <div class="gc-name" style="color:var(--muted)">? ? ?</div>
        <div class="gc-sub">Not yet encountered</div>
        <div class="gc-sub" style="margin-top:2px">Somewhere in: ${escapeHtml(hab || 'the island')}</div>
      </div>`;
    }
    const st = sp.stats || {};
    const tam = sp.tame || {};
    const tameTxt = tam.method === 'none' ? 'Cannot be tamed' : tam.method === 'hand' ? `Hand-feed ${FOOD_LABELS[tam.favorite] || tam.favorite}` : `Knockout \u00b7 feed ${FOOD_LABELS[tam.favorite] || tam.favorite}`;
    const rideTxt = sp.ride ? `Rideable (${SADDLE_LABELS[sp.ride.saddleType] || sp.ride.saddleType || 'saddle'})` : 'Not rideable';
    const rar = sp.rarity || 'common';
    const tags = [
      `<span class="pill">${escapeHtml(cap(sp.diet || ''))}</span>`,
      `<span class="pill">${escapeHtml(cap(sp.activity || ''))}</span>`,
      `<span class="pill ${sp.temperament === 'aggressive' ? 'red' : sp.temperament === 'passive' ? 'good' : 'warn'}">${escapeHtml(cap(sp.temperament || ''))}</span>`,
      sp.group && sp.group.type !== 'solitary' ? `<span class="pill">${sp.group.type === 'pack' ? 'Pack' : 'Herd'} \u00d7${sp.group.min}\u2013${sp.group.max}</span>` : '<span class="pill">Solitary</span>',
      `<span class="pill ${rar === 'legendary' ? 'warn' : rar === 'rare' || rar === 'epic' ? 'violet' : ''}">${escapeHtml(cap(rar))}</span>`,
    ].join('');
    return `<div class="guide-card">
      <div class="gc-top">
        <div class="gc-portrait">${creatureSilhouette(sp)}</div>
        <div class="grow">
          <div class="gc-name">${escapeHtml(sp.name)}</div>
          <div class="gc-sub"><em>${escapeHtml(sp.epithet || '')}</em></div>
          <div class="gc-sub">Lv ${sp.levelRange?.[0] ?? 1}\u2013${sp.levelRange?.[1] ?? 1} \u00b7 ${escapeHtml(hab)}</div>
        </div>
      </div>
      <div class="gc-desc">${escapeHtml(sp.desc || '')}</div>
      <div class="gc-stats">
        <span>Health <b>${st.hp}</b></span><span>Melee <b>${st.melee}%</b></span><span>Torpor <b>${st.torpor}</b></span>
        <span>Speed <b>${st.speed}</b></span><span>Sprint <b>${st.sprint}</b></span><span>XP <b>${st.xp}</b></span>
        <span>Carry <b>${st.weight}</b></span><span>Seen <b>${info.seen}</b></span><span>Tamed <b>${info.tamed || 0}</b></span>
        <span>Killed <b>${info.killed || 0}</b></span><span>Best Lv <b>${info.maxLevel || '\u2014'}</b></span><span>${escapeHtml(tameTxt)}</span>
      </div>
      <div class="gc-sub">${escapeHtml(rideTxt)}${sp.breed?.mode ? ` \u00b7 ${sp.breed.mode === 'egg' ? `Lays eggs (${sp.breed.tempMin}\u2013${sp.breed.tempMax}\u00b0C)` : 'Live birth'}` : ''}</div>
      <div class="gc-tags">${tags}</div>
    </div>`;
  }

  _commitRename() {
    const id = this.journalState.renamingId;
    if (!id) return;
    const inp = document.getElementById('rename-input');
    const c = this.game.creatures.list.find((x) => x.id === id);
    const val = (inp?.value || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (c) {
      c.customName = val || null;
      c.name = val || null;
      this.toast(val ? `Renamed to ${val}` : `Name cleared \u2014 ${c.sp.name}`, 'success', 2);
    }
    this.journalState.renamingId = null;
    this.renderJournal();
  }

  /* ======================================================================
   *  Journal — Map tab
   * ==================================================================== */

  _journalMap() {
    const g = this.game, w = g.world, cm = g.creatures, s = g.survival;
    const count = (type) => w.landmarks.filter((l) => l.type === type && (w.discovered.has(l.id) || l.type === 'cave' || l.type === 'gate')).length;
    const totalType = (type) => w.landmarks.filter((l) => l.type === type).length;
    const visitedCaves = g.caves ? Object.values(g.caveProgress || {}).filter((c) => c.visited).length : 0;
    const relics = g.relicCount ? g.relicCount() : 0;
    const pages = g.journalPages ? g.journalPages.size : 0;
    const found = w.landmarks.filter((l) => ['ruin', 'research', 'vista', 'pocket', 'journal', 'nest'].includes(l.type) && w.discovered.has(l.id));
    const typeLabel = { ruin: 'Ruin', research: 'Research Site', vista: 'Vista', pocket: 'Hidden Pocket', journal: 'Journal Page', nest: 'Nesting Ground' };
    const typeCol = { ruin: '#ffb347', research: '#6fc3ff', vista: '#9be8ff', pocket: '#c59bff', journal: '#f1e3b5', nest: '#95e08a' };
    const lmRows = found.length ? found.map((l) => `<div class="lm"><span><span style="color:${typeCol[l.type]}">\u25cf</span> ${escapeHtml(l.name)}${l.type === 'journal' && w.looted.has(l.id) ? ' <span class="muted">(read)</span>' : ''}</span><span>${typeLabel[l.type]}</span></div>`).join('') : '<div class="muted small">Nothing charted yet. Explore to reveal ruins, research camps, vistas and hidden caches.</div>';

    const caveRows = w.caveEntrances.map((lm) => {
      const spec = CAVE_SPECS[lm.caveIndex];
      const prog = g.caveProgress?.[lm.caveIndex] || {};
      const cn = spec?.name || `Cave ${lm.caveIndex + 1}`;
      return `<div class="lm"><span><span style="color:#b79bff">\u25c9</span> ${escapeHtml(cn)} <span class="muted">(#${lm.caveIndex + 1})</span></span><span>${prog.visited ? (prog.relicTaken ? 'Cleared' : 'Explored') : 'Unentered'}</span></div>`;
    }).join('');

    const gateOpen = relics >= 5;
    const legend = `<div class="map-legend">
      <div class="lg"><span class="dot" style="background:#ffb347"></span>Ruin</div>
      <div class="lg"><span class="dot" style="background:#6fc3ff"></span>Research Site</div>
      <div class="lg"><span class="dot" style="background:#9be8ff"></span>Vista</div>
      <div class="lg"><span class="dot" style="background:#c59bff"></span>Hidden Pocket</div>
      <div class="lg"><span class="dot" style="background:#b79bff"></span>Cave</div>
      <div class="lg"><span class="dot" style="background:#95e08a"></span>Nesting Ground</div>
      <div class="lg"><span class="dot" style="background:#ff6a4d"></span>Ashcrown Gate</div>
      <div class="lg"><span class="dot" style="background:#fff5dc"></span>You</div>
    </div>`;

    return `<div class="map-layout">
      <div class="map-wrap">
        <canvas id="map-canvas" width="900" height="900"></canvas>
        ${legend}
      </div>
      <div class="map-side" data-scroll-key="map-side">
        <div class="panel-block">
          <h3>Survey Progress <span class="h-note">${Math.round((found.length / Math.max(1, w.landmarks.filter((l) => ['ruin', 'research', 'vista', 'pocket', 'journal', 'nest'].includes(l.type)).length)) * 100)}% charted</span></h3>
          <div class="disc-row"><span>Ruins</span><b>${count('ruin')} / ${totalType('ruin')}</b></div>
          <div class="disc-row"><span>Research Sites</span><b>${count('research')} / ${totalType('research')}</b></div>
          <div class="disc-row"><span>Vistas</span><b>${count('vista')} / ${totalType('vista')}</b></div>
          <div class="disc-row"><span>Hidden Pockets</span><b>${count('pocket')} / ${totalType('pocket')}</b></div>
          <div class="disc-row"><span>Nesting Grounds</span><b>${count('nest')} / ${totalType('nest')}</b></div>
          <div class="disc-row"><span>Journal Pages Read</span><b>${pages} / ${JOURNAL_PAGES.length}</b></div>
          <div class="disc-row"><span>Caves Explored</span><b>${visitedCaves} / ${w.caveEntrances.length}</b></div>
          <div class="disc-row"><span>Relics Carried</span><b>${relics} / 5</b></div>
        </div>
        <div class="panel-block">
          <h3>Ashcrown Gate <span class="h-note">${gateOpen ? (g.bossDefeated ? 'Silent' : g.bossStarted ? 'Open' : 'Ready') : 'Sealed'}</span></h3>
          <div class="muted small" style="line-height:1.45;margin-bottom:6px">${g.bossDefeated ? 'The Ashcrown is slain. The caldera is quiet.' : gateOpen ? 'The five relics hum in their sockets. Climb to the caldera gate and face the Ashcrown.' : 'Five relics lie hidden in the caves of the island. Bring all five to the gate at the volcano caldera.'}</div>
          <div class="lm-list">${caveRows}</div>
        </div>
        <div class="panel-block">
          <h3>Charted Places <span class="h-note">${found.length} found</span></h3>
          <div class="lm-list">${lmRows}</div>
        </div>
      </div>
    </div>`;
  }

  _drawJournalMap() {
    const c = document.getElementById('map-canvas');
    if (!c) return;
    const g = this.game, w = g.world, p = g.player, cm = g.creatures;
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    if (!w.mapCanvas || w.mapCanvas.width < 512) w._buildMapCanvas(512);
    ctx.clearRect(0, 0, W, H);
    if (w.mapCanvas) { ctx.imageSmoothingEnabled = true; ctx.drawImage(w.mapCanvas, 0, 0, W, H); }
    // soft water tint vignette
    const mx = (x) => w.worldToMap(x, 0, W).x;
    const my = (z) => w.worldToMap(0, z, W).y;

    // subtle latitude/longitude grid
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const t = (W / 6) * i; ctx.beginPath(); ctx.moveTo(t, 0); ctx.lineTo(t, H); ctx.moveTo(0, t); ctx.lineTo(W, t); ctx.stroke(); }
    ctx.restore();

    const font = (px, weight = 600) => `${weight} ${px}px "Barlow Condensed", sans-serif`;
    const label = (text, x, y, color = '#fff5dc', px = 15) => {
      ctx.font = font(px, 700);
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = 'rgba(4, 9, 9, 0.72)';
      ctx.fillRect(x - tw / 2 - 4, y - 1, tw + 8, px + 6);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y + 1);
    };
    const marker = (x, y, shape, color, size = 6) => {
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(3, 8, 8, 0.9)'; ctx.fillStyle = color;
      if (shape === 'square') { ctx.fillRect(x - size, y - size, size * 2, size * 2); ctx.strokeRect(x - size, y - size, size * 2, size * 2); }
      else if (shape === 'diamond') { ctx.beginPath(); ctx.moveTo(x, y - size * 1.35); ctx.lineTo(x + size * 1.15, y); ctx.lineTo(x, y + size * 1.35); ctx.lineTo(x - size * 1.15, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (shape === 'tri') { ctx.beginPath(); ctx.moveTo(x, y - size * 1.3); ctx.lineTo(x + size * 1.2, y + size); ctx.lineTo(x - size * 1.2, y + size); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    };

    for (const lm of w.landmarks) {
      const x = mx(lm.x), y = my(lm.z);
      if (lm.type === 'cave') {
        const specName = CAVE_SPECS[lm.caveIndex]?.name || null;
        ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(18, 10, 32, 0.92)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#b79bff'; ctx.stroke();
        ctx.fillStyle = '#e8dcff'; ctx.font = font(15, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String((lm.caveIndex ?? 0) + 1), x, y + 1);
        label(specName || `Cave ${(lm.caveIndex ?? 0) + 1}`, x, y + 15, '#d9c8ff', 14);
        continue;
      }
      if (lm.type === 'gate') {
        marker(x, y, 'diamond', '#ff6a4d', 9);
        label('Ashcrown Gate', x, y + 15, '#ffb3a6', 15);
        continue;
      }
      if (!w.discovered.has(lm.id)) continue;
      if (lm.type === 'ruin') { marker(x, y, 'square', '#ffb347', 6); label(lm.name, x, y + 9, '#ffe0b0', 14); }
      else if (lm.type === 'research') { marker(x, y, 'diamond', '#6fc3ff', 6); label(lm.name, x, y + 9, '#cdeaff', 14); }
      else if (lm.type === 'vista') { marker(x, y, 'tri', '#9be8ff', 6); label(lm.name, x, y + 9, '#d7f7ff', 14); }
      else if (lm.type === 'pocket') { marker(x, y, 'dot', '#c59bff', 4.5); }
      else if (lm.type === 'journal' && !w.looted.has(lm.id)) { marker(x, y, 'dot', '#f1e3b5', 4.5); }
      else if (lm.type === 'nest' && !w.looted.has(lm.id)) { marker(x, y, 'dot', '#95e08a', 5); }
    }

    // tamed companions in the overworld
    if (!g.inCave) {
      for (const cr of cm.tamedList) {
        if (cr.caveIndex != null) continue;
        const x = mx(cr.pos.x), y = my(cr.pos.z);
        ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#4fbf94'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(3, 8, 8, 0.85)'; ctx.stroke();
      }
    }
    // boss marker
    const boss = cm.boss;
    if (boss && !boss.dead) {
      const x = mx(boss.pos.x), y = my(boss.pos.z);
      marker(x, y, 'diamond', '#ff7a45', 8);
      label('Ashcrown', x, y + 12, '#ffb3a6', 15);
    }
    // player marker at world position (even in caves show the entrance nearest / gate)
    if (p) {
      const px = g.inCave ? (w.caveEntrances[g.caves.index]?.x ?? 0) : p.position.x;
      const pz = g.inCave ? (w.caveEntrances[g.caves.index]?.z ?? 0) : p.position.z;
      const x = mx(px), y = my(pz);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-(p.camYaw || 0));
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath();
      ctx.fillStyle = '#fff5dc'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(3, 8, 8, 0.9)'; ctx.stroke();
      ctx.restore();
      // pulse ring
      ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 245, 220, 0.35)'; ctx.lineWidth = 2; ctx.stroke();
    }
    // compass rose
    ctx.save();
    ctx.translate(W - 46, 46);
    ctx.fillStyle = 'rgba(4, 9, 9, 0.65)'; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(227, 165, 69, 0.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffd27a'; ctx.font = font(20, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', 0, 0);
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(5, -15); ctx.lineTo(-5, -15); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /* ======================================================================
   *  Journal — Missions tab
   * ==================================================================== */

  _journalMissions() {
    const g = this.game, ms = g.missions, s = g.survival;
    const active = ms.activeMission, idx = ms.activeIndex;
    const all = ms.getAll();
    let activeHtml;
    if (!active) {
      activeHtml = `<div class="mission-active"><div class="ma-kicker">All ${MISSIONS.length} Missions Complete</div><h3>Island Mastered</h3><div class="ma-desc">Every chapter of the expedition is written. Hunt the Ashcrown if you have not already, finish your field guide, or keep building your camp.</div></div>`;
    } else {
      const objs = active.objectives.map((o) => {
        const prog = Math.min(o.count, ms.progressOf(o));
        const done = prog >= o.count;
        const text = o.label || `${cap(o.type)} ${o.target === 'any' ? '' : itemName(o.target)}`.trim();
        return `<div class="obj-row ${done ? 'done' : ''}"><div class="ob-check">${done ? '&#10003;' : ''}</div><div class="ob-label">${escapeHtml(text)}</div><div class="ob-track"><i style="width:${pct(prog, o.count).toFixed(1)}%"></i></div><div class="ob-count">${fmt(prog)} / ${fmt(o.count)}</div></div>`;
      }).join('');
      const rw = active.rewards || {};
      const chips = [];
      if (rw.xp) chips.push(`<span class="reward-chip"><b class="amber">+${rw.xp}</b> XP</span>`);
      if (rw.insight) chips.push(`<span class="reward-chip"><b class="violet">+${rw.insight}</b> Insight</span>`);
      for (const [id, n] of rw.items || []) { const it = getItem(id); chips.push(`<span class="reward-chip" data-item-id="${escapeHtml(id)}">${itemIcon(it)} ${escapeHtml(itemName(id))} \u00d7${n}</span>`); }
      activeHtml = `<div class="mission-active">
        <div class="ma-kicker">Mission ${pad2(idx + 1)} of ${MISSIONS.length} \u00b7 ${escapeHtml(active.chapter || '')}</div>
        <h3>${escapeHtml(active.title)}</h3>
        <div class="ma-sub">${escapeHtml(active.subtitle || '')}</div>
        <div class="ma-desc">${escapeHtml(active.desc || '')}</div>
        ${objs}
        <div class="reward-row">${chips.join('')}</div>
      </div>`;
    }
    const cards = all.map(({ mission, index, completed, active: isActive, locked }) => `<div class="mission-card ${completed ? 'done' : ''} ${isActive ? 'active' : ''} ${locked ? 'locked' : ''}">
      <div class="mc-num">${completed ? '&#10003;' : pad2(index + 1)}</div>
      <div><div class="mc-title">${escapeHtml(mission.title)}</div>
      <div class="mc-sub">${escapeHtml(mission.subtitle || mission.chapter || '')} \u00b7 ${completed ? 'Complete' : isActive ? 'In progress' : locked ? 'Locked' : 'Available'}</div></div>
    </div>`).join('');
    const w = g.world;
    const cavesVisited = Object.values(g.caveProgress || {}).filter((c) => c.visited).length;
    return `<div class="missions-layout">
      <div data-scroll-key="missions-left" style="overflow:auto;min-height:0;padding-right:4px">
        <div class="chapter-title">Active Mission</div>
        ${activeHtml}
        <div class="panel-block">
          <h3>Expedition Record <span class="h-note">${ms.completed.length} / ${MISSIONS.length} missions</span></h3>
          <div class="summary-grid">
            <div class="sg"><span>Level</span><b>${s.level} / ${MAX_LEVEL}</b></div>
            <div class="sg"><span>Play Time</span><b>${fmtDuration(g.playTime || 0)}</b></div>
            <div class="sg"><span>Companions</span><b>${g.creatures.tamedList.length}</b></div>
            <div class="sg"><span>Relics</span><b>${g.relicCount ? g.relicCount() : 0} / 5</b></div>
            <div class="sg"><span>Caves Explored</span><b>${cavesVisited} / ${w.caveEntrances.length}</b></div>
            <div class="sg"><span>Journal Pages</span><b>${g.journalPages ? g.journalPages.size : 0} / ${JOURNAL_PAGES.length}</b></div>
            <div class="sg"><span>Creatures Documented</span><b>${SPECIES_LIST.filter((sp) => g.creatures.guideFor(sp.id)?.seen).length} / ${SPECIES_LIST.length}</b></div>
            <div class="sg"><span>Ashcrown</span><b>${g.bossDefeated ? 'Defeated' : g.bossStarted ? 'Awake' : 'Dormant'}</b></div>
          </div>
        </div>
      </div>
      <div data-scroll-key="missions-right" style="overflow:auto;min-height:0;padding-right:4px">
        <div class="chapter-title">Expedition Chapters</div>
        ${cards}
      </div>
    </div>`;
  }

  /* ======================================================================
   *  Journal — Survivor tab
   * ==================================================================== */

  _journalSurvivor() {
    const g = this.game, s = g.survival, w = g.world;
    const xpNeed = s.level >= MAX_LEVEL ? 1 : xpToNext(s.level);
    const xpPct = s.level >= MAX_LEVEL ? 100 : pct(s.xp, xpNeed);
    const statRows = STAT_DEFS.map((def) => `<div class="stat-row">
        <div class="sr-name">${def.icon} ${escapeHtml(def.name)}</div>
        <div class="sr-per">${escapeHtml(def.per)} <span class="muted">\u00b7 ${escapeHtml(def.desc || '')}</span></div>
        <div class="sr-pts">${s.alloc[def.id] || 0}</div>
        <button class="btn mini ${s.statPoints > 0 ? 'primary' : 'ghost'}" data-spend-stat="${def.id}" ${s.statPoints > 0 ? '' : 'disabled'} title="Spend 1 stat point">+</button>
      </div>`).join('');
    const perkCards = PERKS.map((pk) => {
      const owned = s.perks.has(pk.id);
      const can = !owned && s.insight >= pk.cost;
      return `<div class="perk-card ${owned ? 'owned' : ''}">
        <div class="pc-head"><div class="pc-ico">${pk.icon}</div><div class="pc-name">${escapeHtml(pk.name)}</div><div class="pc-cost">${owned ? '<span class="jade">Active</span>' : `${pk.cost} insight`}</div></div>
        <div class="pc-desc">${escapeHtml(pk.desc)}</div>
        ${owned ? '' : `<button class="btn mini ${can ? 'jade' : 'ghost'}" data-buy-perk="${pk.id}" ${can ? '' : 'disabled'}>${can ? 'Learn Perk' : 'Need more insight'}</button>`}
      </div>`;
    }).join('');
    const pages = JOURNAL_PAGES.map((pg, i) => {
      const found = !!g.journalPages && g.journalPages.has(i);
      return `<button class="page-chip ${found ? 'found' : ''}" data-page="${i}" ${found ? '' : 'disabled'} title="${found ? escapeHtml(pg.title) : 'Undiscovered field note'}">${found ? `${i + 1}. ${escapeHtml(pg.title)}` : `#${i + 1} \u00b7 Undiscovered`}</button>`;
    }).join('');
    const sg = (k, v) => `<div class="sg"><span>${k}</span><b>${v}</b></div>`;
    return `<div class="survivor-layout">
      <div data-scroll-key="survivor-left" style="overflow:auto;min-height:0;padding-right:4px">
        <div class="panel-block">
          <div class="level-big">
            <div class="lb-num">${s.level}</div>
            <div class="lb-info">
              <div class="lbl">Survivor Level ${s.level} / ${MAX_LEVEL}</div>
              <div class="xp-track"><i style="width:${xpPct.toFixed(1)}%"></i></div>
              <div class="muted small">${s.level >= MAX_LEVEL ? 'Maximum level reached' : `${fmt(Math.floor(s.xp))} / ${fmt(xpNeed)} XP to next level`} \u00b7 ${s.statPoints} stat point${s.statPoints === 1 ? '' : 's'} \u00b7 ${s.insight} insight</div>
            </div>
          </div>
          <div class="summary-grid">
            ${sg('Health', `${Math.ceil(s.health)} / ${Math.round(s.maxHealth)}`)}
            ${sg('Stamina', `${Math.ceil(s.stamina)} / ${Math.round(s.maxStamina)}`)}
            ${sg('Carry Weight', `${s.weight.toFixed(1)} / ${Math.round(s.maxWeight)} kg`)}
            ${sg('Melee Damage', `\u00d7${(s.meleeMult || 1).toFixed(2)}`)}
            ${sg('Move Speed', `\u00d7${(s.speedMult || 1).toFixed(2)}`)}
            ${sg('Gather Yield', `\u00d7${(s.gatherMult || 1).toFixed(2)}`)}
            ${sg('Armour', `${Math.round(s.armor)}`)}
            ${sg('Elemental Resist', `${Math.round((s.elementalResist || 0) * 100)}%`)}
            ${sg('Cold Resist', `${Math.round((s.coldResist || 0) * 100)}%`)}
            ${sg('Heat Resist', `${Math.round((s.heatResist || 0) * 100)}%`)}
            ${sg('Difficulty (Temperature)', `${s.temperature.toFixed(1)}\u00b0C \u00b7 ${s.comfortLabel}`)}
            ${sg('Time Played', fmtDuration(g.playTime || 0))}
            ${sg('Day', `${w.sky.day} \u00b7 ${clockText(w.sky.hour)}`)}
            ${sg('Companions / Hatched', `${g.creatures.tamedList.length} / ${g.creatures.stats.hatched || 0}`)}
            ${sg('Relics', `${g.relicCount ? g.relicCount() : 0} / 5`)}
            ${sg('Missions Complete', `${g.missions.completed.length} / ${MISSIONS.length}`)}
          </div>
        </div>
        <div class="panel-block">
          <h3>Attributes <span class="h-note">${s.statPoints} point${s.statPoints === 1 ? '' : 's'} to spend</span></h3>
          ${statRows}
        </div>
        <div class="panel-block">
          <h3>Field Notes <span class="h-note">${g.journalPages ? g.journalPages.size : 0} / ${JOURNAL_PAGES.length} found</span></h3>
          <div class="journal-pages">${pages}</div>
        </div>
      </div>
      <div data-scroll-key="survivor-right" style="overflow:auto;min-height:0;padding-right:4px">
        <div class="panel-block">
          <h3>Survivor Perks <span class="h-note">${s.insight} insight available</span></h3>
          <div class="perk-grid">${perkCards}</div>
        </div>
        <div class="panel-block">
          <h3>Field Notes <span class="h-note">Pages recovered from the castaways before you</span></h3>
          <div class="muted small" style="line-height:1.5">Glowing pages are scattered across the island \u2014 on beaches, ruins, lookouts and deep in the wilds. Walk up to a page and press <kbd class="kbd">E</kbd> to read it. Ten pages are needed for the Cartographer mission.</div>
        </div>
      </div>
    </div>`;
  }

  /* ======================================================================
   *  Storage container
   * ==================================================================== */

  openContainer(structure) {
    if (!structure || !structure.storage) return;
    const g = this.game;
    if (g.state !== 'playing' || g.survival?.dead) return;
    if (this.journalOpen) this.closeJournal(true);
    if (this.buildPaletteOpen) this.closeBuildPalette(true);
    if (this.containerOpen) this.closeContainer(true);
    if (this.wheelOpen) this.closeWheel();
    this.container = { structure, inv: structure.storage, title: structure.def?.name || 'Storage' };
    this.containerOpen = true;
    this.picked = null;
    this.hideTooltip();
    this._lastHoverTip = '';
    const inp = g.input;
    inp.wantLock = false; inp.releaseLock();
    this.el.container.classList.remove('hidden');
    this.renderContainer();
    g.audio?.play?.('chest', { gain: 0.7 });
  }

  closeContainer(keepLock = false) {
    if (!this.containerOpen) return;
    this.containerOpen = false;
    this.picked = null;
    this.container = null;
    this.hideTooltip();
    this.el.container.classList.add('hidden');
    this.el.container.innerHTML = '';
    if (!keepLock && this.game.state === 'playing' && !this.blocksGameplay()) {
      this.game.input.wantLock = true; this.game.input.requestLock();
    }
  }

  renderContainer() {
    if (!this.containerOpen || !this.container) return;
    const g = this.game, p = g.player, s = g.survival, invP = p.inventory, box = this.container.inv;
    const el = this.el.container;
    const scrolls = {};
    el.querySelectorAll('[data-scroll-key]').forEach((n) => { scrolls[n.dataset.scrollKey] = n.scrollTop; });
    const label = (this.container.title || box.label || 'Storage');
    let pHtml = '', sHtml = '';
    for (let i = 0; i < invP.slotCount; i++) pHtml += this.slotHTML('player', i, invP.slots[i], i < 8 && i === p.hotbarIndex ? { key: String(i + 1), extraClass: 'selected' } : {});
    for (let i = 0; i < box.slotCount; i++) sHtml += this.slotHTML('storage', i, box.slots[i], {});
    el.innerHTML = `<div class="container-window">
      <div class="window-head" style="margin-bottom:0">
        <div><h2>${escapeHtml(label)}</h2><div class="sub">${this.container.structure.def ? escapeHtml(this.container.structure.def.desc || '') : ''}</div></div>
        <button class="window-close" data-container-close title="Close (Esc)">&#10005;</button>
      </div>
      <div class="container-cols">
        <div>
          <h3>Backpack <span>${invP.usedSlots} / ${invP.slotCount} slots &middot; ${s.weight.toFixed(1)} / ${Math.round(s.maxWeight)} kg</span></h3>
          <div class="slot-grid pack" data-scroll-key="container-player" style="grid-template-columns:repeat(10,54px);padding-bottom:4px">${pHtml}</div>
        </div>
        <div>
          <h3>${escapeHtml(label)} <span>${box.usedSlots} / ${box.slotCount} slots</span></h3>
          <div class="slot-grid storage-grid" data-scroll-key="container-storage" style="grid-template-columns:repeat(8,54px);padding-bottom:4px">${sHtml}</div>
        </div>
      </div>
      <div class="row between" style="border-top:1px solid var(--line);padding-top:10px">
        <span class="container-hint"><b>Click</b> to pick up or swap &middot; <b>Right-click</b> to split / use / equip &middot; <b>Shift-click</b> to transfer the whole stack &middot; <b>Drag</b> between grids</span>
        <button class="btn small ghost" data-container-close>Close</button>
      </div>
    </div>`;
    el.querySelectorAll('[data-scroll-key]').forEach((n) => { const k = n.dataset.scrollKey; if (scrolls[k] != null) n.scrollTop = scrolls[k]; });
  }

  /* ======================================================================
   *  Build palette
   * ==================================================================== */

  openBuildPalette() {
    const g = this.game;
    if (g.state !== 'playing' || g.survival?.dead) return;
    if (this.journalOpen) this.closeJournal(true);
    if (this.containerOpen) this.closeContainer(true);
    if (this.wheelOpen) this.closeWheel();
    if (this.buildPaletteOpen) return;
    this.buildPaletteOpen = true;
    this.hideTooltip();
    this._lastHoverTip = '';
    const inp = g.input;
    inp.wantLock = false; inp.releaseLock();
    this.el.palette.classList.remove('hidden');
    this.renderBuildPalette();
    g.audio?.play?.('uiOpen', { gain: 0.7 });
  }

  closeBuildPalette(keepLock = false) {
    if (!this.buildPaletteOpen) return;
    this.buildPaletteOpen = false;
    this.hideTooltip();
    this.el.palette.classList.add('hidden');
    this.el.palette.innerHTML = '';
    if (!keepLock && this.game.state === 'playing' && !this.blocksGameplay() && !this.game.building?.buildMode) {
      this.game.input.wantLock = true; this.game.input.requestLock();
    }
  }

  renderBuildPalette() {
    if (!this.buildPaletteOpen) return;
    const g = this.game, inv = g.player.inventory;
    const all = allBuildOptions();
    const tabs = [['stations', 'Stations & Furniture'], ['wood', 'Wood Pieces'], ['stone', 'Stone Pieces'], ['metal', 'Metal Pieces']];
    if (!tabs.some(([id]) => id === this.buildTab)) this.buildTab = 'stations';
    const opts = all.filter((o) => this.buildTab === 'stations' ? o.kind === 'station' : (o.kind === 'piece' && o.tier === this.buildTab));
    const glyphs = {
      campfire: '\ud83d\udd25', standing_torch: '\ud83d\udd6f', sleeping_bag: '\ud83d\udecc', bed: '\ud83d\udecf', storage_chest: '\ud83d\udce6', large_crate: '\ud83d\udce6',
      workbench: '\u2692', smithy: '\u2692', forge: '\ud83d\udd25', cookpot: '\ud83c\udf72', mortar_pestle: '\u2697', drying_rack: '\ud83c\udf56', preserving_bin: '\ud83e\uded9',
    };
    const pieceGlyph = { foundation: '\u25a6', wall: '\u25a5', doorframe: '\u25a1', door: '\u25a8', window: '\u25a3', ceiling: '\u25ad', railing: '\u2550', ramp: '\u25e2', stairs: '\u25e4', pillar: '\u25ae', roof: '\u25e2' };
    const cards = opts.map((o) => {
      const affordable = Object.entries(o.cost).every(([id, n]) => inv.countItem(id) >= n);
      const glyph = o.kind === 'station' ? (glyphs[o.station] || '\u2692') : (pieceGlyph[o.piece] || '\u25a6');
      const tierTint = o.kind === 'piece' ? (TIERS[o.tier]?.tint || '#d6b36a') : '#d6b36a';
      const costHtml = Object.entries(o.cost).map(([id, n]) => { const have = inv.countItem(id); return `<span class="${have >= n ? '' : 'no'}">${itemIcon(getItem(id))} ${escapeHtml(itemName(id))} ${have}/${n}</span>`; }).join('');
      const meta = o.kind === 'piece' ? `${TIERS[o.tier]?.name || cap(o.tier)} \u00b7 ${o.hp} HP \u00b7 ${TIERS[o.tier]?.desc || ''}` : `${o.hp} HP \u00b7 ${STATIONS_DESC[o.station] || 'Station'}`;
      return `<button class="build-card ${affordable ? '' : 'cant'}" data-build-option="${escapeHtml(o.id)}">
        <div class="bc-top">
          <div class="bc-glyph" style="background:${tierTint}">${glyph}</div>
          <div><div class="bc-name">${escapeHtml(o.name)}</div><div class="bc-meta">${escapeHtml(meta)}</div></div>
        </div>
        <div class="bc-desc">${escapeHtml(o.desc || '')}</div>
        <div class="bc-cost">${costHtml}</div>
      </button>`;
    }).join('');
    this.el.palette.innerHTML = `<div class="build-window">
      <div class="window-head" style="margin-bottom:2px">
        <div><h2>Build Mode</h2><div class="sub">Pick a piece, then place it in the world with a live ghost preview. ${all.length} options &middot; 11 pieces \u00d7 3 material tiers &middot; 13 stations</div></div>
        <button class="window-close" data-palette-close title="Close (B / Esc)">&#10005;</button>
      </div>
      <div class="build-tabs">${tabs.map(([id, label]) => `<button class="build-tab ${this.buildTab === id ? 'active' : ''}" data-btab="${id}">${label}</button>`).join('')}</div>
      <div class="build-grid">${cards}</div>
      <div class="build-foot">
        <span><b>LMB</b> place &middot; <b>R</b> rotate &middot; <b>Wheel</b> cycle piece &middot; <b>RMB</b> / <b>B</b> cancel build mode &middot; Pieces snap to foundations and each other</span>
        <button class="btn small ghost" data-palette-close>Close</button>
      </div>
    </div>`;
  }

  _pickBuildOption(optionId) {
    const g = this.game;
    this.closeBuildPalette(true);
    g.building.enterBuildMode(optionId);
    this._cache.buildBar = '';
    if (g.state === 'playing' && !this.blocksGameplay()) {
      g.input.wantLock = true; g.input.requestLock();
    }
  }

  /* ======================================================================
   *  Journal page reader
   * ==================================================================== */

  openPage(index, returnTab = null) {
    const pg = JOURNAL_PAGES[index];
    if (!pg) return;
    const g = this.game;
    if (g.state !== 'playing') return;
    let ret = returnTab;
    if (this.journalOpen) { if (!ret) ret = this.journalTab; this.closeJournal(true); }
    if (this.containerOpen) this.closeContainer(true);
    if (this.buildPaletteOpen) this.closeBuildPalette(true);
    if (this.wheelOpen) this.closeWheel();
    this._pageReturnTab = ret || null;
    this.pageOpen = true;
    this.pageIndex = index;
    const inp = g.input;
    inp.wantLock = false; inp.releaseLock();
    this.el.page.classList.remove('hidden');
    this.el.page.innerHTML = `<div class="page-paper">
      <div class="pp-kicker">Field Note ${index + 1} of ${JOURNAL_PAGES.length}</div>
      <h2>${escapeHtml(pg.title)}</h2>
      <div class="pp-text">${escapeHtml(pg.text)}</div>
      <div class="pp-foot"><span>${this._pageReturnTab ? 'Added to your journal \u2014 Survivor tab' : 'A castaway\'s note, recovered'}</span><button class="btn small primary" data-page-close>Close</button></div>
    </div>`;
    g.audio?.play?.('journal', { gain: 0.6 });
  }

  closePage(keepLock = false) {
    if (!this.pageOpen) return;
    this.pageOpen = false;
    this.pageIndex = -1;
    this.el.page.classList.add('hidden');
    this.el.page.innerHTML = '';
    const ret = this._pageReturnTab;
    this._pageReturnTab = null;
    this.game.audio?.play?.('uiClose', { gain: 0.6 });
    if (ret && this.game.state === 'playing') { this.openJournal(ret); return; }
    if (!keepLock && this.game.state === 'playing' && !this.blocksGameplay()) {
      this.game.input.wantLock = true; this.game.input.requestLock();
    }
  }

  /* ======================================================================
   *  Overlay click dispatcher
   * ==================================================================== */

  _onOverlayClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const g = this.game;

    // ---- page reader
    if (this.pageOpen) {
      if (t.closest('[data-page-close]') || t === this.el.page) this.closePage();
      return;
    }

    // ---- build palette
    if (this.buildPaletteOpen) {
      const tab = t.closest('[data-btab]');
      if (tab) { this.buildTab = tab.dataset.btab; this.renderBuildPalette(); return; }
      const card = t.closest('[data-build-option]');
      if (card) { this._pickBuildOption(card.dataset.buildOption); return; }
      if (t.closest('[data-palette-close]')) this.closeBuildPalette();
      return;
    }

    // ---- storage container
    if (this.containerOpen) {
      if (t.closest('[data-container-close]')) { this.closeContainer(); return; }
      const slotEl = t.closest('.slot');
      if (slotEl && slotEl.closest('#container-screen')) { this._slotClick(slotEl, e); return; }
      return;
    }

    // ---- journal
    if (this.journalOpen) {
      if (t.closest('[data-journal-close]') || t === this.el.journal) { this.closeJournal(); return; }
      const jtab = t.closest('[data-jtab]');
      if (jtab) {
        this.journalTab = jtab.dataset.jtab;
        this.picked = null; this.journalState.renamingId = null; this.journalState.confirm = null;
        this.hideTooltip(); this._lastHoverTip = '';
        this.renderJournal(); return;
      }
      const slotEl = t.closest('.slot, .equip-slot');
      if (slotEl && slotEl.closest('#journal-screen')) { this._slotClick(slotEl, e); return; }

      const useItem = t.closest('[data-use-item]');
      if (useItem) {
        const inv = g.player.inventory, id = useItem.dataset.useItem;
        const idx = inv.slots.findIndex((sl) => sl && sl.id === id);
        if (idx >= 0) this._useSlot({ kind: 'player', idx });
        return;
      }
      const invAct = t.closest('[data-inv-action]');
      if (invAct) {
        if (invAct.dataset.invAction === 'sort') { g.player.inventory.sort(); g.audio?.play?.('uiClick', { gain: 0.5 }); this._afterInvChange(); }
        return;
      }

      // crafting
      const sf = t.closest('[data-station-filter]');
      if (sf) { this.journalState.station = sf.dataset.stationFilter; this.renderJournal(); return; }
      const cf = t.closest('[data-cat-filter]');
      if (cf) { this.journalState.cat = cf.dataset.catFilter; this.renderJournal(); return; }
      const ko = t.closest('[data-craft-known]');
      if (ko) { this.journalState.knownOnly = !this.journalState.knownOnly; this.renderJournal(); return; }
      const rr = t.closest('[data-recipe]');
      if (rr) { this.journalState.selectedRecipe = rr.dataset.recipe; this.renderJournal(); return; }
      const craft = t.closest('[data-craft]');
      if (craft) { this._doCraft(craft.dataset.craft, +craft.dataset.count || 1); return; }
      const cancel = t.closest('[data-cancel-job]');
      if (cancel) { this._doCancelJob(+cancel.dataset.cancelJob); return; }
      const unlock = t.closest('[data-unlock]');
      if (unlock) { this._doUnlock(unlock.dataset.unlock); return; }
      const bpf = t.closest('[data-bp-filter]');
      if (bpf) { this.journalState.bpFilter = bpf.dataset.bpFilter; this.renderJournal(); return; }

      // creatures
      const ctab = t.closest('[data-creature-tab]');
      if (ctab) { this.journalState.creatureTab = ctab.dataset.creatureTab; this.journalState.renamingId = null; this.journalState.confirm = null; this.renderJournal(); return; }
      const cact = t.closest('[data-creature-action]');
      if (cact) { this._creatureAction(cact.dataset.creatureAction, cact.dataset.id); return; }

      // survivor
      const ss = t.closest('[data-spend-stat]');
      if (ss) { if (g.survival.spendStat(ss.dataset.spendStat)) this.renderJournal(); return; }
      const bpk = t.closest('[data-buy-perk]');
      if (bpk) {
        const ok = g.survival.buyPerk(bpk.dataset.buyPerk);
        if (ok) this.toast(`Perk learned: ${PERK_MAP[bpk.dataset.buyPerk]?.name || ''}`, 'success', 3);
        else this.toast('Not enough insight for that perk.', 'info', 2.2);
        this.renderJournal(); return;
      }
      const pgc = t.closest('[data-page]');
      if (pgc) { this.openPage(+pgc.dataset.page); return; }
      return;
    }
  }

  _doCraft(recipeId, count = 1) {
    const g = this.game, r = getRecipe(recipeId);
    if (!r) return;
    const res = g.crafting.craft(recipeId, Math.max(1, Math.min(20, count)));
    if (res.ok) {
      this.toast(`Queued ${res.queued} \u00d7 ${r.name}`, 'craft', 2.2);
    } else {
      this.toast(res.reason || 'Cannot craft that yet.', 'warning', 2.6);
      g.audio?.play?.('uiError', { gain: 0.6 });
    }
    this._afterInvChange();
  }

  _doCancelJob(index) {
    const g = this.game;
    const res = g.crafting.cancelJob(index);
    if (res) g.audio?.play?.('uiClose', { gain: 0.6 });
    this._afterInvChange();
  }

  _doUnlock(recipeId) {
    const g = this.game;
    const res = g.crafting.unlock(recipeId);
    if (!res.ok && res.reason) { this.toast(res.reason, 'info', 2.6); g.audio?.play?.('uiError', { gain: 0.6 }); }
    this.renderJournal();
  }

  _creatureAction(action, id) {
    const g = this.game, cm = g.creatures, p = g.player;
    if (action === 'rename-cancel') { this.journalState.renamingId = null; this.renderJournal(); return; }
    if (action === 'rename-save') { this._commitRename(); return; }
    const c = cm.list.find((x) => x.id === id) || cm.tamedList.find((x) => x.id === id);
    if (!c) return;
    if (action === 'rename') { this.journalState.renamingId = c.id; this.journalState.confirm = null; this.renderJournal(); return; }
    if (action === 'release') {
      if (this.journalState.confirm !== `release:${c.id}`) { this.journalState.confirm = `release:${c.id}`; this.renderJournal(); return; }
      this.journalState.confirm = null;
      if (p.mount === c) p.dismount();
      cm.removeCreature(c);
      this.toast(`${c.displayName} is released back into the wild.`, 'info', 3.2);
      this.renderJournal(); return;
    }
    if (action === 'breed') {
      const res = cm.breed(c);
      this.toast(res.msg || (res.ok ? 'Breeding started.' : 'Cannot breed right now.'), res.ok ? 'success' : 'info', 3.4);
      if (res.ok) this.renderJournal();
      return;
    }
    if (action === 'ride') {
      if (p.mount === c) {
        p.dismount();
        this.toast(`Dismounted ${c.displayName}.`, 'info', 2);
        this.renderJournal(); return;
      }
      if (p.mount) { this.toast('Dismount first.', 'warning', 2); return; }
      if (!c.canRide || !c.canRide()) {
        let why;
        if (!c.isAdult) why = `${c.displayName} is still ${c.ageStage} and too young to ride.`;
        else if (!c.sp.ride) why = `${c.sp.name} cannot be ridden.`;
        else if (!c.saddle) why = `${c.displayName} needs ${SADDLE_LABELS[c.saddleSlotType ? c.saddleSlotType() : c.sp.ride.saddleType] || 'a saddle'}. Hold a saddle in your hotbar and left-click nearby to fit it.`;
        else why = `${c.displayName}'s saddle does not fit properly.`;
        this.toast(why, 'info', 3.8);
        g.audio?.play?.('uiError', { gain: 0.6 });
        return;
      }
      this.closeJournal();
      p.mountCreature(c);
      return;
    }
  }

  /* ======================================================================
   *  Live updates while the journal is open
   * ==================================================================== */

  _updateLive(dt) {
    const g = this.game;
    if (this.journalTab !== 'crafting') return;
    const q = g.crafting.queue;
    if (this._liveQueueLen !== q.length) { this._liveQueueLen = q.length; this.renderJournal(); return; }
    const root = this.el.journal;
    for (let i = 0; i < q.length; i++) {
      const j = q[i];
      const total = Math.max(0.1, j.timeTotal || 1), left = Math.max(0, j.timeLeft);
      const bar = root.querySelector(`[data-job-bar="${i}"]`);
      if (bar) { const w = `${clamp(100 * (1 - left / total), 0, 100).toFixed(1)}%`; if (bar.style.width !== w) bar.style.width = w; }
      const tm = root.querySelector(`[data-job-time="${i}"]`);
      if (tm) { const txt = j.blocked ? 'Waiting for space' : `${left.toFixed(1)}s`; if (tm.textContent !== txt) tm.textContent = txt; }
    }
  }
}

const STATIONS_DESC = {
  campfire: 'Cooks food \u00b7 warmth \u00b7 counts as Cooking Pot',
  standing_torch: 'Light \u00b7 slight warmth',
  sleeping_bag: 'Sleep \u00b7 respawn point',
  bed: 'Sleep \u00b7 full heal \u00b7 respawn point',
  storage_chest: '24 storage slots',
  large_crate: '48 storage slots',
  workbench: 'Crafting station',
  smithy: 'Crafting station',
  forge: 'Crafting station \u00b7 light & warmth',
  cookpot: 'Crafting station',
  mortar_pestle: 'Crafting station',
  drying_rack: 'Crafting station \u00b7 light',
  preserving_bin: 'Crafting station',
};

function fmtCount(n) { return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n); }

function biomeDefName(key) {
  return (BIOMES[key]?.name || cap(key || 'Island'));
}
function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec % 60}s`;
  return `${sec}s`;
}
function qualityDesc(q) {
  const p = QUALITY_PRESETS[q] || QUALITY_PRESETS.medium;
  return `${p.name}: chunk view radius ${p.viewRadius} chunks, terrain ${p.nearSegs}/${p.farSegs} segments, ${p.shadows ? `shadows on (${p.shadowSize}px)` : 'shadows off'}, pixel ratio ${p.pixelRatio}\u00d7, up to ${p.maxLights} dynamic lights.`;
}
