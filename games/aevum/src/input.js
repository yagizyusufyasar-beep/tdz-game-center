// Mouse / keyboard input: selection, commands, placement, camera.
import { BUILDINGS, UNITS, PLAYER_COLORS, FARM_SLOTS } from './data.js';
import { KING_WALK } from './sim/game.js';
import { RES_ICONS } from './icons.js';
import { MINE_CAP, NO_ROTATE } from './sim/game.js';
import { tr } from './i18n.js';
import { pickCursor, cursorCss } from './cursor.js';
import { myAegis } from './ui/aegis-ui.js';

// the king's model and rig (render/king-model.js, king-rig.js; they need three.js) are fetched when King Mode starts
let kingMods = null, kingLoad = null, kingFailAt = 0;
function loadKing() {
  if (!kingLoad && kingFailAt && performance.now() - kingFailAt < 5000) return null;   // (after a failure: again in 5 s, not every frame)
  if (!kingLoad) kingLoad = Promise.all([import('./render/king-model.js'), import('./render/king-rig.js')])
    .then(([a, b]) => { kingMods = { makeKing: a.makeKing, rigKing: b.rigKing, KingMotion: b.KingMotion }; return kingMods; })
    .catch((e) => { kingLoad = null; if (!kingFailAt) console.warn('[king]', e); kingFailAt = performance.now(); });
  return kingLoad;
}

export function isIdleMilitary(u) {
  if (u.dead || u.aboard || u.garrisoned || u.state !== 'idle' || u.order) return false;
  const d = UNITS[u.type];
  return !!d && d.cls !== 'civil' && d.cls !== 'train' && u.type !== 'fishboat' && u.type !== 'transport';
}

const DRAG_PX = 5;
const TAB_HOLD_MS = 400;
// (players 2026-11-22..12-16: edge scrolling in windowed mode, Opera GX and Mac fullscreen)
// ~24 px edge zone measured from the viewport/canvas inner edge (36 px at the top on open canvas and 12 px at the
// top rim above HUD buttons so MacBook touchpads pan up reliably below the toolbar/notch without breaking top-bar clicks).
const EDGE_PX = 24, EDGE_TOP_PX = 36, EDGE_HUD_PX = 5, EDGE_TOP_HUD_PX = 12, EDGE_MIN = 0.35;
const TP_PAN = 0.0028;   // touchpad mode: world tiles per wheel pixel, per tile of camera distance
const PAN_FAST = 2.5;   // camera pan speed multiplier while Shift is held
const C_MOVE = 0x7dff7a, C_ATTACK = 0xff4a3d, C_GATHER = 0xffd84a, C_BUILD = 0x6ab8ff, C_RALLY = 0xffffff;

export class Input {
  constructor(app) {
    this.app = app;
    this.canvas = app.renderer.canvas || document.getElementById('game');
    this.placing = null;
    this.movingId = null;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, inside: false, overHud: false };
    this.drag = null;      // left button box select {x0,y0,active}
    this.rot = null;       // middle button rotate {x,y}
    this.mpan = null;      // middle button drag pan {x,y}
    this.wallStart = null; // {tx,tz}
    this.groups = {};
    this.lastGroupTap = { n: -1, t: 0 };
    this.idleIdx = 0;
    this.tcIdx = 0;
    this.shift = false;
    // html.mobile (phones / tablets, set once at boot by index.html): the touch-first controls below. Desktop and touch
    // laptops (html.touch only) never get it, so every mobile branch keeps their behaviour as it was.
    this.mobile = (() => { try { return document.documentElement.classList.contains('mobile'); } catch (e) { return false; } })();
    this.touchQueue = false;   // mobile "Sıra" chip: the touch events carry Shift (queue orders, add to selection, multi-place)
    this.mobileRally = false;  // mobile "Toplanma" chip: the next map tap sets the rally point of the selected buildings

    this.box = document.createElement('div');
    this.box.style.cssText = 'position:fixed;display:none;z-index:50;pointer-events:none;' +
      'border:1px solid #9dff8a;background:rgba(120,255,110,0.12);box-shadow:0 0 0 1px rgba(0,0,0,.5)';
    document.body.appendChild(this.box);
    // right-drag formation facing (BFME-style): a ghost arrow from the press point along the drag
    this.fline = document.createElement('div');
    // (owner 2026-12-04: the green line with a "▶" - an emoji square on Windows - did not fit the game; now a gold
    //  tapered arrow in the UI's palette, drawn as an SVG polygon that _fArrow() stretches to the drag length)
    this.fline.style.cssText = 'position:fixed;display:none;z-index:50;pointer-events:none;height:26px;transform-origin:0 50%;' +
      'filter:drop-shadow(0 1px 3px rgba(0,0,0,.35))';   // (matte, no outline, the gold of the chosen command button: owner 2026-12-04)
    this.fline.innerHTML = '<svg width="0" height="26" style="display:block;overflow:visible;opacity:.95" aria-hidden="true">' +
      '<circle cx="0" cy="13" r="4.5" fill="#efbd52"/>' +
      '<polygon fill="#efbd52"/></svg>';
    document.body.appendChild(this.fline);

    const c = this.canvas;
    c.addEventListener('mousedown', e => this.onDown(e));
    window.addEventListener('mousemove', e => this.onMove(e));
    window.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && this.touchMode) this.touchMode = false; });
    const markTouch = () => { this._lastTouchT = performance.now(); };
    window.addEventListener('touchstart', markTouch, { capture: true, passive: true });
    window.addEventListener('touchend', markTouch, { capture: true, passive: true });
    window.addEventListener('mouseup', e => this._winUp(e));
    c.addEventListener('dblclick', e => this.onDbl(e));
    c.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('contextmenu', e => { if (this._eatCtx) { e.preventDefault(); this._eatCtx = false; } }, true);
    c.addEventListener('auxclick', e => e.preventDefault());
    window.addEventListener('keydown', e => this.onKeyDown(e));
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code); this.shift = e.shiftKey;
      if (e.key === 'Tab') this.clearTabHold();
      if (e.key === ' ' && this.rot && this.rot.space) {
        const tap = this.rot.moved < 4; this.rot = null;
        if (tap && this.app.lastAlert) this.app.focus(this.app.lastAlert.x, this.app.lastAlert.z);
      }
      // Shift released after Shift-placing several buildings: the placement tool stays (2026-11-17 playtest: "letting go
      // of Shift drops the building, you have to pick it from the list again"); the next plain click places the last
      // one and ends it, Esc / right click end it as before
      if (e.key === 'Shift' && this.shiftPlaced) this.shiftPlaced = false;
    });
    this._bindTouch(c);
    const clearActive = () => { this.keys.clear(); this.shift = false; this.mouse.inside = false; this.endDrag(); this.rot = null; this.mpan = null; this._eatCtx = false; this.clearTabHold(); };
    window.addEventListener('blur', clearActive);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearActive(); });
    const isFullscreen = () => !!(
      document.fullscreenElement || document.webkitFullscreenElement ||
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: fullscreen)').matches)
    );
    const onLeave = (e) => {
      // On macOS Chrome in fullscreen (Fullscreen API or native green-button fullscreen), pushing the pointer to the
      // very top edge reveals the OS menu bar / toolbar and fires mouseleave/pointerleave/mouseout. Keep top-edge
      // panning alive while the window still has focus (moving back down, leaving another side, or blur stops it).
      const cr = this._viewRect();
      const x = e && typeof e.clientX === 'number' ? e.clientX : this.mouse.x;
      const y = e && typeof e.clientY === 'number' ? e.clientY : this.mouse.y;
      const lx = x - cr.left, ly = y - cr.top;
      if (isFullscreen() && document.hasFocus() && !this.touchMode && cr.width > 0 && lx >= -2 && lx <= cr.width + 2 && ly <= EDGE_TOP_PX) {
        this.mouse.x = Math.max(cr.left, Math.min(cr.left + cr.width, x));
        this.mouse.y = cr.top;
        this.mouse.overHud = false;
        this.mouse.inside = true;
        return;
      }
      this.mouse.inside = false;
      this.setHoverLabel(null);
    };
    document.addEventListener('mouseleave', e => onLeave(e));
    document.addEventListener('pointerleave', e => onLeave(e));
    window.addEventListener('mouseout', e => { if (!e.relatedTarget) onLeave(e); });
    // only trust "inside" together with real coordinates (a bare mouseenter left x/y at 0,0 -> edge scroll to the corner)
    document.addEventListener('mouseenter', e => {
      if (this.mobile && this.placing) return;   // (the first tap on the placement bar must not move the ghost)
      if (e && e.clientX != null && (e.clientX || e.clientY)) {
        const cr = this._viewRect();
        const lx = e.clientX - cr.left, ly = e.clientY - cr.top;
        this.mouse.x = e.clientX; this.mouse.y = e.clientY;
        this.mouse.inside = !this.touchMode && lx >= -2 && ly >= -2 && lx <= cr.width + 2 && ly <= cr.height + 2;
        this.mouse.overHud = !!(e.target && e.target !== this.canvas && e.target !== document.body && e.target !== document.documentElement);
      }
    });
  }

  get game() { return this.app.game; }
  get active() { return !!this.app.game && !this.app.demo; }
  me() { return this.app.game?.me ?? 0; }
  // other player on our team (not ourselves): friendly but not controllable
  isAllyOwner(o) { const g = this.app.game, me = this.me(); if (o == null || o < 0 || o === me) return false; try { const r = g?.isAlly?.(me, o); if (r !== undefined) return !!r; } catch (err) { /* ignore */ } return false; }
  isEnemyOwner(o) { const g = this.app.game, me = this.me(); if (o == null || o < 0 || o === me) return false; try { const r = g?.isEnemy?.(me, o); if (r !== undefined) return !!r; } catch (err) { /* ignore */ } return !this.isAllyOwner(o); }

  clearTabHold() {
    if (this._tabHold) { clearTimeout(this._tabHold); this._tabHold = null; }
  }
  reset() {
    this.clearTabHold();
    this.placing = null;
    this.movingId = null; this.wallStart = null; this.placeDown = false; this.groups = {}; this.keys.clear(); this.placeRot = 0; this.tcIdx = 0;
    this.endDrag(); this.rot = null; this.mpan = null; this.setLineLabel(null); this.setHoverLabel(null);
    this._lineKey = null; this._linePlan = null; this._lineGame = null;
    try { this.app.renderer.setGhost(null); } catch (err) { /* ignore */ }
  }

  // ---------- helpers ----------
  ent(id) { return id == null ? null : this.game.getEntity(id); }
  ownUnits() { return this.app.selection.filter(id => { const e = this.ent(id); return e && e.kind === 'unit' && e.owner === this.me() && !e.dead && !e.aboard && !e.garrisoned; }); }
  ownVillagers() { return this.app.selection.filter(id => { const e = this.ent(id); return e && e.kind === 'unit' && e.owner === this.me() && !e.dead && !e.aboard && !e.garrisoned && e.type === 'villager'; }); }
  // a building that trains units (only those take a rally flag)
  _trains(id) { const e = this.ent(id); return !!e && !!BUILDINGS[e.type] && (BUILDINGS[e.type].trains || []).length > 0; }
  // a drop-off camp (lumber camp, mining camp, mill): a rally flag on it sends new villagers to work around it
  _dropCamp(e) { const d = BUILDINGS[e.type]; return !!d && !!d.dropoff && !(d.trains || []).length; }
  ownBuildings() { return this.app.selection.filter(id => { const e = this.ent(id); return e && e.kind === 'building' && e.owner === this.me(); }); }
  sfx(name, kind) { try { if (name !== 'command') this.app.audio.ui(name);   // (owner 2026-12-11: no click on map orders, the unit's answer is enough)
    if (name === 'command') this.app.audio.voice?.(this.app.selection, kind); } catch (err) { /* ignore */ } }
  // the target an order went to pulses for a moment (renderer.flashTarget), so the player sees which one was taken
  flash(id, col) { const r = this.app.renderer; try { if (r && typeof r.flashTarget === 'function') r.flashTarget(id, col); } catch (err) { /* ignore */ } }

  tileFor(type, g) {
    const mv = this.movingId != null ? this.ent(this.movingId) : null;
    const size = (mv && mv.size) || (BUILDINGS[type] && BUILDINGS[type].size) || 1;
    const tx = Math.round(g.x - size / 2), tz = Math.round(g.z - size / 2);
    return mv ? { tx, tz } : type === 'wall' ? this.wallSnap(tx, tz) : type === 'tower' ? this.towerSnap(tx, tz) : { tx, tz };
  }

  // ---------- placement ----------
  startPlacement(type) {
    if (!this.active || !BUILDINGS[type] || BUILDINGS[type].legacy) return;
    this.movingId = null;
    this.placing = type; this.wallStart = null; this.placeDown = false; this.shiftPlaced = false;
    this.placeRot = this.canTurn(type) ? (this.placeRot | 0) & 3 : 0;   // (the last turn is kept for the next building)
    this.syncGhostRot();
    try { this.app.ui.setPlacement(type); } catch (err) { /* ignore */ }
    this.updateGhost();
  }
  startMoveBuilding(id) {
    if (!this.active) return false;
    const b = this.ent(id);
    if (!b || !this.game.canMoveBuilding?.(this.me(), id)) return false;
    this.cancelTargeting();
    this.movingId = id;
    this.placing = b.type; this.wallStart = null; this.placeDown = false; this.shiftPlaced = false;
    this.placeRot = this.canTurn(b.type) ? (b.rot | 0) & 3 : 0;
    this.syncGhostRot();
    try { this.app.ui.setPlacement(b.type, { move: true }); } catch (err) { /* ignore */ }
    this.updateGhost();
    return true;
  }
  canTurn(type) { return !!type && !NO_ROTATE.has(type) && !this.isLineTool(type); }
  syncGhostRot() { const r = this.app.renderer; try { if (r && typeof r.setGhostRot === 'function') r.setGhostRot(this.placeRot | 0); } catch (err) { /* ignore */ } }
  // R while placing: a quarter turn
  turnPlacement() {
    if (!this.placing || !this.canTurn(this.placing)) return false;
    this.placeRot = ((this.placeRot | 0) + 1) & 3;
    this.syncGhostRot(); this.updateGhost();
    return true;
  }
  cancelPlacement() {
    if (!this.placing) return;
    this.placing = null;
    this.movingId = null; this.wallStart = null; this.placeDown = false;
    this._lineKey = null; this._linePlan = null;
    try { this.app.renderer.setGhost(null); } catch (err) { /* ignore */ }
    try { this.app.ui.setPlacement(null); } catch (err) { /* ignore */ }
    this.setLineLabel(null);
  }
  // mobile placement bar ✓: place the ghost where it stands (taps and drags on the map only move it). A wall line is
  // two steps: the first press fixes the start ('start'), the next one places the line ('done').
  mobileConfirmPlace() {
    if (!this.placing) return null;
    const f = { clientX: this.mouse.x, clientY: this.mouse.y, button: 0, shiftKey: !!this.touchQueue, altKey: false, ctrlKey: false, preventDefault() {} };
    if (this.isDragLine(this.placing) && this.movingId == null && !this.placeDown) { this.onDown(f); return 'start'; }
    if (!this.placeDown) this.onDown(f);
    this.onUp(f);
    return 'done';
  }
  // wall-like tools: drag a line of 2x2 pieces
  isLineTool(type) { return type === 'wall' || type === 'gate'; }
  // drag-line tools (start tile -> end tile); a gate is one piece per click
  isDragLine(type) { return type === 'wall'; }
  // 4-connected tile line (corner tile inserted on diagonal steps, so the wall stays closed)
  lineTiles(x0, z0, x1, z1) {
    const out = [[x0, z0]], dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0), sx = x1 > x0 ? 1 : -1, sz = z1 > z0 ? 1 : -1;
    let x = x0, z = z0, ix = 0, iz = 0;
    while ((ix < dx || iz < dz) && out.length < 120) {
      if ((0.5 + ix) / dx < (0.5 + iz) / dz) { x += sx; ix++; } else { z += sz; iz++; }
      out.push([x, z]);
    }
    return out;
  }
  // own wall/gate/tower already on the whole piece: skipped silently (counts as connected)
  ownLinkAt(tx, tz) {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (!this._ownLink(tx + i, tz + j)) return false;
    return true;
  }
  // a wall started or ended beside an own piece goes on along that piece's own two-tile grid (no half pieces, no step),
  // one beside an own tower runs into the middle of its side
  wallSnap(tx, tz) {
    const at = [];
    for (const b of this._ownNear(tx, tz, 3)) {
      if (b.size === 2) for (const [x, z] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) at.push([b.tx + x, b.tz + z]);
      else if (b.type === 'tower' && b.size === 4) at.push([b.tx + 1, b.tz - 2], [b.tx + 1, b.tz + 4], [b.tx - 2, b.tz + 1], [b.tx + 4, b.tz + 1]);
    }
    return this._snapTo(at, tx, tz, 1.5);
  }
  // a tower beside a wall end: the wall in the middle of its side
  towerSnap(tx, tz) {
    const at = [], g = this.game, me = this.me();
    for (const b of this._ownNear(tx, tz, 5)) if (b.size === 2) for (const [x, z] of [[-1, -4], [-1, 2], [-4, -1], [2, -1]]) if (g.canPlace('tower', b.tx + x, b.tz + z, me)) at.push([b.tx + x, b.tz + z]);
    return this._snapTo(at, tx, tz, 2.3);
  }
  _ownNear(tx, tz, r) {
    const out = new Set(), g = this.game, me = this.me();
    for (let z = tz - r; z <= tz + r + 1; z++) for (let x = tx - r; x <= tx + r + 1; x++) { const b = g.buildingAt(x, z); if (b && b.owner === me && (b.type === 'wall' || b.type === 'gate' || b.type === 'tower')) out.add(b); }
    return out;
  }
  _snapTo(at, tx, tz, max) {
    let best = null, bd = max * max + 1e-6;
    for (const [x, z] of at) { const d = (x - tx) * (x - tx) + (z - tz) * (z - tz); if (d < bd) { bd = d; best = { tx: x, tz: z }; } }
    return best || { tx, tz };
  }
  _ownLink(tx, tz) {
    const b = this.game.buildingAt ? this.game.buildingAt(tx, tz) : null;
    if (!b || b.owner !== this.me()) return false;
    if (this.placing === 'rail') return b.type === 'rail';
    return b.type === 'wall' || b.type === 'gate' || b.type === 'tower';
  }
  // the tiles the current line would place: [{tx,tz,valid}]
  linePlan(end, start) {
    const type = this.placing, game = this.game, d = BUILDINGS[type];
    const s = !this.isDragLine(type) ? end : start || (this.placeDown && this.wallStart) || end;
    const res = Object.assign({}, game.players[this.me()].res), out = [];
    // never short of the end: the last piece may stand half over what it joins (dragged onto an own piece: not past it)
    const up = this.ownLinkAt(end.tx, end.tz) ? Math.floor : Math.ceil, half = (v) => Math.sign(v) * up(Math.abs(v) / 2);
    const line = type === 'wall' ? this.lineTiles(0, 0, half(end.tx - s.tx), half(end.tz - s.tz)).map(([x, z]) => [s.tx + x * 2, s.tz + z * 2]) : this.lineTiles(s.tx, s.tz, end.tx, end.tz);
    for (const [tx, tz] of line) {
      if (this.isDragLine(type) && this.ownLinkAt(tx, tz)) continue;
      let valid = !!game.canPlace(type, tx, tz, this.me());
      if (valid) { for (const k in d.cost) if ((res[k] || 0) < d.cost[k]) valid = false; if (valid) for (const k in d.cost) res[k] -= d.cost[k]; }
      out.push({ type, tx, tz, valid });
    }
    return out;
  }
  setLineLabel(plan) {
    if (!plan) { if (this.lineLbl) this.lineLbl.style.display = 'none'; return; }
    if (!this.lineLbl) {
      this.lineLbl = document.createElement('div');
      this.lineLbl.style.cssText = 'position:fixed;z-index:60;pointer-events:none;padding:calc(2px * var(--uiz, 1)) calc(7px * var(--uiz, 1));border-radius:4px;font:600 calc(12px * var(--uiz, 1)) system-ui,sans-serif;background:rgba(10,12,16,.82);white-space:nowrap';
      document.body.appendChild(this.lineLbl);
    }
    const d = BUILDINGS[this.placing], n = plan.filter(p => p.valid).length, want = plan.length;
    const cost = Object.keys(d.cost).map(k => (RES_ICONS[k] || k) + ' ' + d.cost[k] * want).join(' ');
    const l = this.lineLbl, ok = n === want && want > 0;
    const html = tr('{0} parça · {1}', want, cost) + (ok ? '' : ' ' + tr('({0} yerleşir)', n));   // (numbers and our icons only)
    if (l._html !== html) { l._html = html; l.innerHTML = html; }   // (written every frame before: only when it changes)
    l.style.color = ok ? '#bfffb0' : '#ff7a6a';
    if (this.mobile) { l.style.left = this.mouse.x + 'px'; l.style.top = (this.mouse.y - 48) + 'px'; l.style.transform = 'translateX(-50%)'; l.style.display = 'block'; return; }   // (above the finger, not under it)
    l.style.left = (this.mouse.x + 16) + 'px'; l.style.top = (this.mouse.y + 18) + 'px'; l.style.display = 'block';
  }
  // lazy (the per-frame call from update()): a wall / rail line whose tiles, drag start and game tick are the ones of
  // the last call is not planned again (up to 120 tiles, each a canPlace and a ghost update); only its label follows
  // the mouse. Every other caller (a click, a new tool, a turn) computes it.
  updateGhost(lazy = false) {
    if (!this.placing) return;
    const g = this.app.renderer.screenToGround(this.mouse.x, this.mouse.y);
    if (!g) { this._lineKey = null; this.app.renderer.setGhost(null); this.setLineLabel(null); return; }
    if (!this.isLineTool(this.placing) || this.movingId != null) this._lineKey = null;
    if (this.movingId != null) {
      const mv = this.ent(this.movingId);
      if (!mv || !this.game.canMoveBuilding?.(this.me(), this.movingId)) { this.cancelPlacement(); return; }
      const { tx, tz } = this.tileFor(this.placing, g);
      const valid = !!this.game.canMoveBuildingTo?.(this.me(), this.movingId, tx, tz);
      const hx = (mv.homeTx != null ? mv.homeTx : mv.tx) + (mv.size || 1) / 2;
      const hz = (mv.homeTz != null ? mv.homeTz : mv.tz) + (mv.size || 1) / 2;
      this.app.renderer.setGhost({ type: this.placing, tx, tz, valid, rot: this.placeRot | 0, size: mv.size, moveHome: [hx, hz] });
      return;
    }
    const { tx, tz } = this.tileFor(this.placing, g);
    if (this.isLineTool(this.placing)) {
      const ws = this.wallStart, key = this.placing + '|' + tx + '|' + tz + '|' + (this.placeDown ? 1 : 0) + '|' + (ws ? ws.tx + ',' + ws.tz : '') + '|' + this.game.tick + '|' + this.me();
      // (a paused game has no ticks, but a command still changes it: no shortcut then)
      const same = lazy && !this.app.paused && key === this._lineKey && this._linePlan && this._lineGame === this.game;
      const plan = same ? this._linePlan : this.linePlan({ tx, tz });
      this._lineKey = key; this._linePlan = plan; this._lineGame = this.game;
      if (!same) this.app.renderer.setGhost(plan.length ? plan : null);
      this.setLineLabel(plan.length && (this.placeDown || plan.length !== 1) ? plan : null);
      return;
    }
    const valid = !!this.game.canPlace(this.placing, tx, tz, this.me()) && !!this.game.canAfford(this.me(), BUILDINGS[this.placing].cost);
    this.app.renderer.setGhost({ type: this.placing, tx, tz, valid, rot: this.placeRot | 0 });
  }
  placeAt(tx, tz, queue = false) {
    const id = this.game.placeBuilding(this.me(), this.placing, tx, tz, this.ownVillagers(), !!queue, this.canTurn(this.placing) ? this.placeRot | 0 : 0);
    return id != null && id !== false;
  }
  finishPlacement(e) {
    const type = this.placing;
    const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
    if (!g) { this.wallStart = null; return; }
    if (this.movingId != null) {
      const id = this.movingId, mv = this.ent(id);
      if (!mv || !this.game.canMoveBuilding?.(this.me(), id)) { this.cancelPlacement(); return; }
      const end = this.tileFor(type, g);
      this.wallStart = null;
      if (this.game.canMoveBuildingTo?.(this.me(), id, end.tx, end.tz) && this.game.cmdMoveBuilding(this.me(), id, end.tx, end.tz, this.canTurn(type) ? this.placeRot | 0 : null)) {
        this.sfx('place');
        this.cancelPlacement();
      } else {
        this.sfx('error');
        try {
          const ui = this.app.ui;
          if (this.game.moveInRange && !this.game.moveInRange(mv, end.tx, end.tz)) {
            if (ui && ui.toast) ui.toast(tr('Bina bu kadar uzağa taşınamaz'), 'warn');
            else if (ui && ui.hint) ui.hint('place', tr('Bina bu kadar uzağa taşınamaz'));
          } else if (ui && ui.hint) {
            if (type === 'dock') ui.hint('place', tr('⛔ Kıyıya yerleştir: bir kısmı suda olmalı'));
            else ui.hint('place', tr('⛔ Buraya taşınamaz — boş bir alan seç'));
          }
        } catch (err) { /* ignore */ }
      }
      return;
    }
    const end = this.tileFor(type, g);
    let placed = 0;
    if (this.isLineTool(type)) {
      const plan = this.linePlan(end, this.wallStart).filter(p => this.game.canPlace(type, p.tx, p.tz, this.me()));
      const want = plan.length;
      const ids = want ? this.game.placeLine(this.me(), type, plan.map(p => [p.tx, p.tz]), this.ownVillagers(), !!e.shiftKey) : [];
      // Multiplayer returns acceptance now and creates the segment ids in lockstep.
      placed = ids === true ? plan.filter(p => p.valid).length : ids.length;
      this.wallStart = null;
      this.setLineLabel(null);
      if (placed) {
        this.sfx('place');
        if (want > 1) { try { this.app.ui.toast(tr('{0} / {1} {2} parçası yerleştirildi', placed, want, tr(BUILDINGS[type].name || '')) + (placed < want ? tr(' (kaynak yetmedi)') : ''), placed < want ? 'warn' : 'info'); } catch (err) { /* ignore */ } }
        this.updateGhost();
        return; // tool stays active: press again to continue the wall
      }
    } else if (this.placeAt(end.tx, end.tz, !!e.shiftKey)) placed = 1;
    this.wallStart = null;
    if (placed) {
      this.sfx('place');
      if (!e.shiftKey) this.cancelPlacement(); else this.shiftPlaced = true; // Shift held: keep placing, villagers queue the jobs
    } else {
      this.sfx('error');
      try {
        const ui = this.app.ui, d = BUILDINGS[type];
        if (ui && ui.hint) {
          if (d && d.cost && !this.game.canAfford(this.me(), d.cost)) ui.hint('afford', tr('⛔ Yetersiz kaynak: {0} için kaynağın yetmiyor', (d.name ? tr(d.name) : tr('bina'))));
          else if (type === 'dock') ui.hint('place', tr('⛔ Kıyıya yerleştir: bir kısmı suda olmalı'));
          else if (type === 'gate') ui.hint('place', tr('⛔ Kapı bitmiş bir sur parçasına ya da boş bir kareye konur'));
          else ui.hint('place', tr('⛔ Buraya inşa edilemez — boş ve keşfedilmiş bir alan seç'));
        }
      } catch (err) { /* ignore */ }
    }
  }

  // ---------- one-shot targeting (transport unload, attack-move, patrol) ----------
  startUnload(transportId) {
    if (!this.game.cmdUnload) return false;
    return this.startTargeting({ kind: 'unload', id: transportId }, this.mobile ? tr('⚓ Boşaltma noktası: kıyıya dokun') : tr('⚓ Boşaltma noktası: kıyıya sol tık · Esc / sağ tık: iptal'));
  }
  // kind 'amove' / 'patrol': the next left click on the ground gives the order to the selected units (Shift: queued)
  startGroundCmd(kind) {
    if (!this.ownUnits().length) return false;
    return this.startTargeting({ kind }, this.groundCmdLabel(kind));
  }
  groundCmdLabel(kind) {
    if (this.mobile) return kind === 'patrol' ? tr('🔁 Devriye: hedef noktaya dokun') : tr('⚔ Saldırarak yürü: hedef noktaya dokun');   // (phones: no keys, no right click)
    return kind === 'patrol' ? tr('🔁 Devriye: hedef noktaya sol tık · Shift: sıraya ekle · Esc / sağ tık: iptal') : tr('⚔ Saldırarak yürü: hedef noktaya sol tık · Shift: sıraya ekle · Esc / sağ tık: iptal');
  }
  startTargeting(t, label) {
    this.cancelPlacement();
    this.setHoverLabel(null);
    this.targeting = t;
    if (!this.tgtLbl) {
      this.tgtLbl = document.createElement('div');
      this.tgtLbl.style.cssText = 'position:fixed;z-index:60;pointer-events:none;padding:calc(2px * var(--uiz, 1)) calc(7px * var(--uiz, 1));border-radius:4px;font:600 calc(12px * var(--uiz, 1)) system-ui,sans-serif;background:rgba(10,12,16,.82);color:#bfe6ff;white-space:nowrap';
      document.body.appendChild(this.tgtLbl);
    }
    this.tgtLbl.textContent = label;
    this.tgtLbl.style.left = (this.mouse.x + 16) + 'px'; this.tgtLbl.style.top = (this.mouse.y + 18) + 'px';
    this.tgtLbl.style.display = this.mobile ? 'none' : 'block';   // (mobile: the HUD's top banner, in touch wording, instead of a label under the finger)
    try { this.canvas.style.cursor = 'crosshair'; } catch (err) { /* ignore */ }
    return true;
  }
  cancelTargeting() {
    this.targeting = null;
    if (this.tgtLbl) this.tgtLbl.style.display = 'none';
    try { this.canvas.style.cursor = ''; } catch (err) { /* ignore */ }
  }
  finishTargeting(e) {
    const t = this.targeting; this.cancelTargeting();
    if (!t || !this.active) return;
    const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
    if (!g) return;
    if (t.kind === 'unload' && this.game.cmdUnload?.(t.id, g.x, g.z)) { this.app.renderer.addMarker(g.x, g.z, C_MOVE); this.sfx('command'); }
    // (the whole selection in one command: the sim gives villagers, carts, healers and unarmed ships a plain move in the same formation)
    else if ((t.kind === 'amove' || t.kind === 'patrol') && this.game[t.kind === 'patrol' ? 'cmdPatrol' : 'cmdAttackMove']?.(this.ownUnits(), g.x, g.z, !!e.shiftKey)) {
      this.app.renderer.addMarker(g.x, g.z, C_ATTACK); this.sfx('command', t.kind === 'patrol' ? 'move' : 'attack');
      // Shift held: stay armed for the next waypoint
      if (e.shiftKey) this.startTargeting(t, this.groundCmdLabel(t.kind));
    }
    else this.sfx('error');
  }

  // ---------- mouse ----------
  onDown(e) {
    this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true;
    if (e.button === 1) {
      e.preventDefault();
      this.rot = { x: e.clientX, y: e.clientY };
      return;
    }
    if (!this.active) return;
    if (this.targeting && (e.button === 0 || e.button === 2)) {
      e.preventDefault();
      if (e.button === 0) this.finishTargeting(e); else this.cancelTargeting();
      return;
    }
    // (owner 2026-12-20) Alt + right click: a flare and the Aegis order wheel round it; with no Aegis to command it stays
    // a plain right click
    if (e.altKey && e.button === 2 && !this.flareArmed && !this.placing && myAegis(this.game)) {
      e.preventDefault(); this._eatCtx = true;   // (the release lands on the wheel: no browser menu there)
      const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
      if (g) this.app.flare?.(g.x, g.z, e.clientX, e.clientY, true);
      return;
    }
    // map flare: Alt + left click, or a left click after the 📍 button (right click cancels)
    if ((this.flareArmed || (e.altKey && e.button === 0)) && (e.button === 0 || e.button === 2)) {
      e.preventDefault();
      const armed = this.flareArmed; this.disarmFlare();
      if (e.button === 2 && armed) return;
      const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
      if (g) this.app.flare?.(g.x, g.z);
      return;
    }
    if (e.button === 0) {
      if (this.placing) {
        const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
        this.wallStart = g ? this.tileFor(this.placing, g) : null;
        this.placeDown = true;
        this.updateGhost();
        return;
      }
      this.drag = { x0: e.clientX, y0: e.clientY, active: false };
    } else if (e.button === 2) {
      e.preventDefault();
      if (this.placing) { this.cancelPlacement(); return; }
      this._lastMove = null; this.fdrag = null; this.fline.style.display = 'none';
      if (!this.ownUnits().length && !this.ownBuildings().some(id => this._trains(id) || this._dropCamp(this.ent(id)))) {
        this.mpan = { x: e.clientX, y: e.clientY, right: true };
        this._eatCtx = true;
        return;
      }
      this._deferGround = true;
      try { this.contextCommand(e); } finally { this._deferGround = false; }
      // a plain ground move: holding the button and dragging then sets the formation's facing (on release)
      const lm = this._lastMove; this._lastMove = null;
      if (lm) { this.fdrag = { x0: e.clientX, y0: e.clientY, t0: performance.now(), ...lm, active: false }; this._eatCtx = true; }
    }
  }

  _viewRect() {
    const r = this.canvas && typeof this.canvas.getBoundingClientRect === 'function' ? this.canvas.getBoundingClientRect() : null;
    if (r && r.width > 0 && r.height > 0) return r;
    const de = typeof document !== 'undefined' ? document.documentElement : null;
    return {
      left: 0,
      top: 0,
      width: (de && de.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 0),
      height: (de && de.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 0),
    };
  }

  // Mobile placement bar: the tap on its Bitir button makes the browser send a mouse press and release at the button too.
  // That release ended the wall line right there, under the button (player 2026-12-22); only the bar or the map ends it.
  _winUp(e) {
    if (this.mobile && this.placing && this.placeDown && e.target !== this.canvas) return;
    this.onUp(e);
  }
  onMove(e) {
    if (e.isTrusted && this._lastTouchT && performance.now() - this._lastTouchT < 500) return;
    const cr = this._viewRect();
    const lx = e.clientX - cr.left, ly = e.clientY - cr.top;
    const overHud = !!(e.target && e.target !== this.canvas && e.target !== document.body && e.target !== document.documentElement);
    // (mobile placement: the ghost stays where the finger left it while the pointer goes to the bar's buttons)
    if (!(this.mobile && this.placing && overHud)) { this.mouse.x = e.clientX; this.mouse.y = e.clientY; }
    this.mouse.inside = !this.touchMode && lx >= -2 && ly >= -2 && lx <= cr.width + 2 && ly <= cr.height + 2;
    this.mouse.overHud = overHud;
    this.shift = e.shiftKey;
    // (the placement ghost follows in update(), once per frame: it was computed here and there again, twice a frame)
    if (this.targeting && this.tgtLbl) { this.tgtLbl.style.left = (e.clientX + 16) + 'px'; this.tgtLbl.style.top = (e.clientY + 18) + 'px'; }
    if (this.hoverLbl && this.hoverLbl.style.display === 'block') this._posHoverLabel(e.clientX, e.clientY);
    if (this.mpan) {
      if (this.mpan.right && e.buttons != null && !(e.buttons & 2)) {
        this.mpan = null;
      } else {
        if (this.active) {
          const cam = this.app.renderer.cam;
          this.pan(-(e.clientX - this.mpan.x), e.clientY - this.mpan.y, Math.max(10, cam.dist) * TP_PAN * 1.15, false);
        }
        this.mpan.x = e.clientX; this.mpan.y = e.clientY;
        return;
      }
    }
    if (this.rot) {
      const cam = this.app.renderer.cam;
      if (this.rot.space) this.rot.moved += Math.abs(e.clientX - this.rot.x) + Math.abs(e.clientY - this.rot.y);
      cam.yaw -= (e.clientX - this.rot.x) * 0.006;
      cam.pitch += (e.clientY - this.rot.y) * 0.003;
      this.rot.x = e.clientX; this.rot.y = e.clientY;
      return;
    }
    if (this.fdrag) {
      if (e.buttons != null && !(e.buttons & 2)) {
        const f = this.fdrag; this.fdrag = null; this.fline.style.display = 'none'; this._sendHeld(f);
      } else {
        const f = this.fdrag, dx = e.clientX - f.x0, dy = e.clientY - f.y0, len = Math.hypot(dx, dy);
        if (len > 30 && performance.now() - f.t0 > 140) f.active = true;   // (2026-12-11: a plain right click that wobbles a little must not become a second, facing order - it felt like a double click)
        // (owner 2026-12-11: the arrow popped in at full length) it is drawn from the first pixels of the drag, tiny and
        // faint, and grows with it; the facing order itself still needs the real drag (f.active)
        if (len > 3) { const s = this.fline.style; s.display = 'block'; s.opacity = f.active ? '1' : String(Math.min(1, len / 30)); s.left = f.x0 + 'px'; s.top = (f.y0 - 13) + 'px'; s.width = len + 'px'; s.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)'; this._fArrow(len); }
      }
    }
    if (this.drag) {
      const d = this.drag;
      if (!d.active && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > DRAG_PX) d.active = true;
      if (d.active) {
        const s = this.box.style;
        s.display = 'block';
        s.left = Math.min(d.x0, e.clientX) + 'px'; s.top = Math.min(d.y0, e.clientY) + 'px';
        s.width = Math.abs(e.clientX - d.x0) + 'px'; s.height = Math.abs(e.clientY - d.y0) + 'px';
      }
    }
    this.hoverCursor(e);
  }

  _posHoverLabel(cx, cy) {
    const l = this.hoverLbl; if (!l) return;
    const w = typeof window !== 'undefined' ? window.innerWidth : 0;
    const left = Math.max(6, Math.min((w ? w - 110 : cx + 16), cx + 16));
    const top = Math.max(6, cy - 26);
    l.style.left = left + 'px';
    l.style.top = top + 'px';
  }
  setHoverLabel(info, cx, cy) {
    if (!info) { if (this.hoverLbl) this.hoverLbl.style.display = 'none'; return; }
    if (!this.hoverLbl) {
      this.hoverLbl = document.createElement('div');
      this.hoverLbl.style.cssText = 'position:fixed;z-index:60;pointer-events:none;padding:calc(2px * var(--uiz, 1)) calc(7px * var(--uiz, 1));border-radius:4px;font:600 calc(12px * var(--uiz, 1)) system-ui,sans-serif;background:rgba(10,12,16,.82);color:#e8f1e6;white-space:nowrap';
      document.body.appendChild(this.hoverLbl);
    }
    const l = this.hoverLbl;
    const txt = info.cap > 0 ? tr('{0}/{1} işçi', info.n, info.cap) : tr('{0} işçi', info.n);
    if (l._txt !== txt) { l._txt = txt; l.textContent = txt; }
    l.style.color = info.cap > 0 && info.n >= info.cap ? '#ffd599' : '#e8f1e6';
    this._posHoverLabel(cx, cy);
    l.style.display = 'block';
  }
  // Count own villagers actively gathering the hovered resource (or farm/pasture). View only, no sim change.
  _hoverGatherInfo(t) {
    if (!t || t.dead) return null;
    const g = this.game, me = this.me();
    if (!g) return null;
    if (t.kind === 'resource') {
      if (t.type === 'fish' || (t.live && (t.type === 'wolf' || t.type === 'bear'))) return null;
      if ((t.type === 'stone' || t.type === 'gold') && typeof g.mineLoad === 'function' && typeof g._depOf === 'function') {
        return { n: g.mineLoad(g._depOf(t), me), cap: MINE_CAP };
      }
      let n = 0;
      for (const u of g.unitsOf ? g.unitsOf(me) : (g.units || [])) {
        if (!u || u.dead || u.owner !== me || u.type !== 'villager' || u.aboard || u.garrisoned) continue;
        let o = u.order; if (o && o.type === 'return') o = o.resume;
        if (o && o.type === 'gather' && o.targetId === t.id) n++;
      }
      return { n, cap: 0 };
    }
    if (t.kind === 'building' && t.done && t.owner === me && (t.type === 'farm' || t.type === 'pasture')) {
      let n = 0;
      for (const u of g.unitsOf ? g.unitsOf(me) : (g.units || [])) {
        if (!u || u.dead || u.owner !== me || u.type !== 'villager' || u.aboard || u.garrisoned) continue;
        let o = u.order; if (o && o.type === 'return') o = o.resume;
        if (o && o.type === 'gather' && o.targetId === t.id) n++;
      }
      return { n, cap: t.type === 'farm' ? FARM_SLOTS : 6 };
    }
    return null;
  }

  // context cursor (axe / pickaxe / food / hammer / sword) for what a right click would do; view only, picks at most every 50 ms
  hoverCursor(e) {
    const now = performance.now();
    if (now - (this._curT || 0) < 50) return;
    this._curT = now;
    if (this.targeting || this.flareArmed) { this._cur = null; this.setHoverLabel(null); return; }   // (they own the crosshair; re-set after)
    let name = '', gInfo = null;
    try {
      const busy = !this.active || this.placing || this.rot || this.mpan || (this.drag && this.drag.active) || (this.fdrag && this.fdrag.active)
        || e.target !== this.canvas || document.documentElement.classList.contains('touch');
      if (!busy) {
        const sel = { villagers: false, military: false };
        for (const id of this.ownUnits()) { if (this.ent(id).type === 'villager') sel.villagers = true; else sel.military = true; }
        if (sel.villagers || sel.military) {
          let t = this.ent(this.app.renderer.pick(e.clientX, e.clientY, { preferBehind: false, fallback: 'command' }));
          if (t && !this.game.isEntityVisible(t)) t = null;
          name = pickCursor(sel, t, this.me(), o => this.isEnemyOwner(o));
          if (sel.villagers && t) gInfo = this._hoverGatherInfo(t);
        }
      }
    } catch (err) { name = ''; gInfo = null; }
    if (name !== this._cur) { this._cur = name; try { this.canvas.style.cursor = cursorCss(name); } catch (err) { /* ignore */ } }
    this.setHoverLabel(gInfo, e.clientX, e.clientY);
  }

  // the formation arrow for a drag of `len` px: a shaft widening from 2 to 4.5 px, then a 22 px head 22 px wide
  _fArrow(len) {
    const L = Math.round(len); if (L === this._fLen) return; this._fLen = L;
    if (!this._fPoly) { this._fSvg = this.fline.firstChild; this._fPoly = this._fSvg?.querySelector?.('polygon'); if (!this._fPoly) return; }
    const hs = Math.max(L - 22, Math.round(L * 0.4)), hw = Math.min(11, 1.5 + L * 0.2), sw = Math.min(2, 0.6 + L * 0.05), c = 13;
    this._fSvg.setAttribute('width', L);
    this._fPoly.setAttribute('points', `0,${c - sw} ${hs},${c - sw * 2.25} ${hs},${c - hw} ${L},${c} ${hs},${c + hw} ${hs},${c + sw * 2.25} 0,${c + sw}`);
  }

  // a held right-press move goes out now (plain, or facing [dx, dz])
  _sendHeld(f, facing) { if (f && f.pending && this.active) this.game.cmdMove(f.units, f.x, f.z, false, null, facing || undefined); }

  endDrag() { this.drag = null; this.box.style.display = 'none'; const f = this.fdrag; this.fdrag = null; this.fline.style.display = 'none'; this._sendHeld(f); }

  onUp(e) {
    if (e.button === 1) { if (!(this.rot && this.rot.space)) this.rot = null; this.mpan = null; return; }
    if (e.button === 2 && this.mpan && this.mpan.right) { this.mpan = null; setTimeout(() => { this._eatCtx = false; }, 0); return; }
    if (e.button === 2 && this.fdrag) {
      const f = this.fdrag; this.fdrag = null; this.fline.style.display = 'none';
      setTimeout(() => { this._eatCtx = false; }, 0);
      if (!f.active || !this.active) { this._sendHeld(f); return; }
      const g = this.app.renderer.screenToGround(e.clientX, e.clientY);
      if (!g) { this._sendHeld(f); return; }
      const dx = g.x - f.x, dz = g.z - f.z;
      if (Math.hypot(dx, dz) < 0.5) { this._sendHeld(f); return; }
      // the same move again, now facing the drag direction (replaces the order the press gave)
      this.game.cmdMove(f.units, f.x, f.z, false, null, [dx, dz]);   // (no second marker or voice: it is the same order, turned)
      return;
    }
    if (e.button !== 0) return;
    if (this.placing && this.placeDown) {
      this.placeDown = false;
      if (this.active) this.finishPlacement(e);
      return;
    }
    this.placeDown = false;
    const d = this.drag;
    if (!d) return;
    this.endDrag();
    if (!this.active) return;
    const app = this.app;
    if (d.active) {
      const rx0 = Math.min(d.x0, e.clientX), ry0 = Math.min(d.y0, e.clientY);
      const rx1 = Math.max(d.x0, e.clientX), ry1 = Math.max(d.y0, e.clientY);
      const curBld = e.shiftKey && app.selection.length > 0 && app.selection.every(i => { const x = this.ent(i); return x && x.owner === this.me() && x.kind === 'building'; });
      let ids = curBld ? [] : (app.renderer.unitsInRect(rx0, ry0, rx1, ry1) || []);
      if (!ids.length && app.renderer.buildingsInRect) {
        ids = app.renderer.buildingsInRect(rx0, ry0, rx1, ry1, true) || [];
      }
      if (e.shiftKey) {
        const wantKind = ids.length ? this.ent(ids[0])?.kind : null;
        const base = wantKind ? app.selection.filter(i => { const x = this.ent(i); return x && x.owner === this.me() && x.kind === wantKind; }) : app.selection;
        app.select(base.concat(ids));
      } else app.select(ids);
      return;
    }
    const id = this.mobile ? app.renderer.pick(e.clientX, e.clientY, { r: 24 }) : app.renderer.pick(e.clientX, e.clientY);   // (a finger: a wider pick)
    const ent = this.ent(id);
    if (!ent || ent.dead || !this.game.isEntityVisible(ent)) { if (!e.shiftKey) app.select([]); return; }
    if (e.shiftKey && ent.owner === this.me()) {
      // only keep a homogeneous own selection when shift-adding
      const cur = app.selection.filter(i => { const x = this.ent(i); return x && x.owner === this.me() && x.kind === ent.kind; }); // units with units, buildings with buildings
      if (cur.includes(id)) app.select(cur.filter(i => i !== id));
      else app.select(cur.concat([id]));
    } else app.select([id]);
  }

  onDbl(e) {
    if (!this.active || this.placing || e.button !== 0) return;
    const ent = this.ent(this.app.renderer.pick(e.clientX, e.clientY));
    if (ent && ent.owner === this.me() && ent.kind === 'building' && !ent.dead) {
      // all own buildings of the same type and completion state (finished with finished, foundations with foundations) on screen
      const r = this.app.renderer, W = window.innerWidth, H = window.innerHeight;
      const wantDone = !!ent.done;
      const ids = this.game.buildingsOf(this.me()).filter(b => !b.dead && !!b.done === wantDone && b.type === ent.type && (() => { const s = r.worldToScreen(b.x, r.groundY ? r.groundY(b.x, b.z) : 0, b.z); return s.visible && s.x >= 0 && s.y >= 0 && s.x <= W && s.y <= H; })()).map(b => b.id);
      if (!ids.includes(ent.id)) ids.unshift(ent.id);
      this.app.select(ids);
      return;
    }
    if (!ent || ent.owner !== this.me() || ent.kind !== 'unit' || ent.dead) return;
    const wantLoaded = ent.type === 'transport' ? !!(ent.cargo && ent.cargo.length) : null;
    const ids = (this.app.renderer.unitsInRect(0, 0, window.innerWidth, window.innerHeight) || [])
      .filter(id => {
        const u = this.ent(id);
        if (!u || u.type !== ent.type) return false;
        return wantLoaded === null || !!(u.cargo && u.cargo.length) === wantLoaded;
      });
    if (ids.length) this.app.select(ids);
  }

  onWheel(e) {
    e.preventDefault();
    const r = this.app.renderer, cam = r.cam;
    // touchpad mode (Settings): two-finger scroll pans, a pinch (the browser sends it as a wheel with ctrlKey) zooms
    const tp = !!this.app.ui?.settings?.touchpad;
    if (tp && !e.ctrlKey) {
      if (!this.active || this.rot) return;
      const px = e.deltaMode === 1 ? 33 : 1;
      this.pan(e.deltaX * px, -e.deltaY * px, Math.max(10, cam.dist) * TP_PAN);
      return;
    }
    const f = Math.pow(tp ? 1.01 : 1.0015, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY);
    const old = cam.dist;
    const nd = Math.max(8, Math.min(110, old * f));
    const k = nd / old;
    if (this.active && k < 1) {
      const g = r.screenToGround(e.clientX, e.clientY);
      if (g) { cam.tx = g.x + (cam.tx - g.x) * k; cam.tz = g.z + (cam.tz - g.z) * k; }
    }
    cam.dist = nd;
  }

  // ---------- commands ----------
  contextCommand(e) {
    const app = this.app, game = this.game, r = app.renderer;
    const queue = e.shiftKey;
    let units = this.ownUnits();
    const g = r.screenToGround(e.clientX, e.clientY);
    const pickMeta = {};
    let target = this.ent(r.pick(e.clientX, e.clientY, { preferBehind: false, fallback: 'command', meta: pickMeta }));
    if (target && (target.dead || !game.isEntityVisible(target))) target = null;

    if (!units.length) {
      const blds = this.ownBuildings().filter(id => this._trains(id));
      if (!blds.length) return;
      const work = target && (target.kind === 'resource' || (target.kind === 'building' && target.owner === this.me() && (target.type === 'farm' || target.type === 'pasture' || this._dropCamp(target))));
      const p = work ? { x: target.x, z: target.z } : g;
      if (!p) return;
      let ok = false;
      for (const id of blds) ok = game.setRally(id, p.x, p.z, work ? target.id : null) || ok;
      if (ok) { r.addMarker(p.x, p.z, work ? C_GATHER : C_RALLY); this.sfx('command'); if (work) app.ui?.hint?.('rallywork', tr(target.type === 'fish' ? '🚩 Yeni balıkçı tekneleri doğrudan burada avlanacak' : '🚩 Yeni köylüler doğrudan burada çalışacak'), 'info', 4); }
      return;
    }

    if (target) {
      if (!pickMeta.fallback) this._lastGroundR = null;
    } else if (g) {
      const now = performance.now(), lr = this._lastGroundR;
      const selKey = units.join(',');
      const hasMil = units.some(id => { const u = this.ent(id), d = u && UNITS[u.type]; return !!(d && d.cls !== 'civil' && d.atk > 0); });
      if (!queue && hasMil && lr && lr.sel === selKey && now - lr.t <= 350 && Math.hypot(e.clientX - lr.x, e.clientY - lr.y) <= 20) {
        this._lastGroundR = { t: now, x: e.clientX, y: e.clientY, sel: selKey, am: true };
        if (game.cmdAttackMove?.(units, g.x, g.z, false)) { r.addMarker(g.x, g.z, C_ATTACK); this.sfx('command', 'attack'); return; }
      }
      this._lastGroundR = !queue ? { t: now, x: e.clientX, y: e.clientY, sel: selKey } : null;
    }

    const villagers = this.ownVillagers();
    // ships: their own commands; land units of a mixed selection continue below
    const isShip = (id) => { const u = this.ent(id); return !!(u && (u.naval || UNITS[u.type]?.naval)); };
    const ships = units.filter(isShip);
    if (ships.length) {
      const land = units.filter(id => !ships.includes(id));
      this.shipCommand(ships, target, g, queue, land.length > 0);
      if (!land.length) return;
      units = land;
    }
    if (target && target.type === 'wall' && target.size === 2 && target.owner === this.me() && target.done && !target.dead) {   // shooters go up on their own wall
      const up = units.filter(id => game.canClimb(this.ent(id)));
      if (up.length && game.cmdClimb(up, target.id)) {
        r.addMarker(target.x, target.z, C_GATHER); this.flash(target.id, C_GATHER); this.sfx('command');
        units = units.filter(id => !up.includes(id)); if (!units.length) return;
      }
    }
    if (target && target.kind === 'unit' && target.owner === this.me() && target.type === 'transport' && !target.dead) {
      if (game.cmdBoard?.(units, target.id)) { r.addMarker(target.x, target.z, C_GATHER); this.sfx('command'); }
      return;
    }
    if (target && target.kind === 'unit' && target.owner === this.me() && !target.dead && target.hp < target.maxHp && UNITS[target.type]?.cls === 'siege' && villagers.length) {
      if (game.cmdRepair?.(villagers, target.id, queue)) {
        const rest = units.filter(id => !villagers.includes(id));
        if (rest.length) game.cmdMove(rest, target.x, target.z, queue);
        r.addMarker(target.x, target.z, C_BUILD); this.flash(target.id, C_BUILD); this.sfx('command', 'build');
        return;
      }
    }
    if (target) {
      if (target.owner >= 0 && target.owner !== this.me() && this.isEnemyOwner(target.owner)) {
        if (game.isPeace?.()) { this.sfx('error'); app.ui?.hint?.('peace', tr('🕊 Barış süresi devam ediyor — düşmana saldırılamaz.'), 'warn', 3); return; }
        if (game.cmdAttack(units, target.id, queue)) { r.addMarker(target.x, target.z, C_ATTACK); this.flash(target.id, C_ATTACK); this.sfx('command', 'attack'); }
        return;
      }
      if (target.kind === 'resource' && target.live) {   // (a live wolf / bear: everyone who can fight goes for it)
        if (game.cmdAttack(units, target.id, queue)) { r.addMarker(target.x, target.z, C_ATTACK); this.flash(target.id, C_ATTACK); this.sfx('command', 'attack'); }
        return;
      }
      if (target.kind === 'resource') {
        if (villagers.length) {
          game.cmdGather(villagers, target.id, queue);
          const rest = units.filter(id => !villagers.includes(id));
          if (rest.length) game.cmdMove(rest, target.x, target.z, queue);
          r.addMarker(target.x, target.z, C_GATHER); this.flash(target.id, C_GATHER); this.sfx('command', 'gather:' + ({ tree: 'wood', stone: 'stone', gold: 'gold', berries: 'wildfood', deer: 'wildfood', fish: 'wildfood' })[target.type]);
          return;
        }
      } else if (target.kind === 'building' && target.owner === this.me() && villagers.length) {
        const rad = (target.size || 0) * 0.71;   // (the ring goes round the footprint, not under the model)
        if (!target.done || target.hp < target.maxHp) {
          game.cmdBuild(villagers, target.id, queue);
          r.addMarker(target.x, target.z, C_BUILD, rad); this.flash(target.id, C_BUILD); this.sfx('command', 'build');
          return;
        }
        if (target.type === 'farm' || target.type === 'pasture') {
          if (game.cmdGather(villagers, target.id, queue) !== false) {
            r.addMarker(target.x, target.z, C_GATHER, rad); this.flash(target.id, C_GATHER); this.sfx('command', target.type === 'farm' ? 'gather:food' : 'gather:wildfood');
          } else this.sfx('error');
          return;
        }
        // carrying villagers right-clicking a matching finished drop-off building (TC, storage, lumber/mine camp, mill): drop load there
        const drop = BUILDINGS[target.type]?.dropoff;
        const carriers = drop ? villagers.filter(id => { const u = this.ent(id); return u && u.carry && u.carry.amount > 0 && drop.includes(u.carry.type); }) : [];
        if (carriers.length && game.cmdReturn?.(carriers, target.id, queue)) {
          const empty = villagers.filter(id => !carriers.includes(id));
          if (empty.length && (target.type === 'lumbercamp' || target.type === 'minecamp')) {
            const best = this._campRes(target, empty);
            if (best) game.cmdGather(empty, best.id, queue);
          }
          const rest = units.filter(id => !villagers.includes(id));
          if (rest.length) game.cmdMove(rest, target.x, target.z, queue);
          r.addMarker(target.x, target.z, C_GATHER, rad); this.flash(target.id, C_GATHER); this.sfx('command', 'gather:' + (this.ent(carriers[0])?.carry?.type || 'wood'));
          return;
        }
        // a lumber camp / mine camp: work the nearest tree / stone or gold to it on explored tiles (a mine whose
        // deposit already has MINE_CAP of my villagers, not counting these, only when no other one has room)
        if (target.type === 'lumbercamp' || target.type === 'minecamp') {
          const best = this._campRes(target, villagers);
          if (best && game.cmdGather(villagers, best.id, queue)) {
            // (the rest of a mixed selection walks to the camp, as with a right click on a resource)
            const rest = units.filter(id => !villagers.includes(id));
            if (rest.length) game.cmdMove(rest, target.x, target.z, queue);
            r.addMarker(target.x, target.z, C_GATHER, rad); r.addMarker(best.x, best.z, C_GATHER); this.flash(best.id, C_GATHER); this.sfx('command', 'gather:' + ({ tree: 'wood', stone: 'stone', gold: 'gold', berries: 'wildfood', deer: 'wildfood', fish: 'wildfood' })[best.type]); return;
          }
        }
      }
    }
    const p = g || (target ? { x: target.x, z: target.z } : null);
    if (p) this.commandGround(p.x, p.z, queue);
  }

  // right click with ships selected (silent=true: land units of the same selection get the sound/marker)
  shipCommand(ships, target, g, queue, silent) {
    const game = this.game, r = this.app.renderer;
    const ok = (x, z, col) => { if (!silent) { r.addMarker(x, z, col); this.sfx('command'); } };
    if (target) {
      if (target.owner >= 0 && target.owner !== this.me() && this.isEnemyOwner(target.owner)) {
        if (game.isPeace?.()) {
          if (!silent) { this.sfx('error'); this.app.ui?.hint?.('peace', tr('🕊 Barış süresi devam ediyor — düşmana saldırılamaz.'), 'warn', 3); }
          return;
        }
        const war = ships.filter(id => { const u = this.ent(id); return u && !['fishboat', 'transport'].includes(u.type); });
        if (war.length && game.cmdAttack(war, target.id, queue)) { ok(target.x, target.z, C_ATTACK); }
        const rest = ships.filter(id => !war.includes(id));
        if (rest.length && g) game.cmdMove(rest, g.x, g.z, queue);
        return;
      }
      const fish = ships.filter(id => this.ent(id)?.type === 'fishboat');
      const others = ships.filter(id => !fish.includes(id));
      if (fish.length && target.kind === 'resource' && (target.type === 'fish' || target.res === 'fish')) {
        game.cmdGather(fish, target.id); ok(target.x, target.z, C_GATHER);
        if (others.length && g) game.cmdMove(others, g.x, g.z, queue);
        return;
      }
      if (fish.length && target.kind === 'building' && target.owner === this.me() && target.type === 'dock' && target.done) {
        const done = game.cmdReturn ? game.cmdReturn(fish, target.id) : game.cmdGather(fish, target.id);
        if (!done) game.cmdMove(fish, target.x, target.z, queue);
        ok(target.x, target.z, C_GATHER);
        if (others.length && g) game.cmdMove(others, g.x, g.z, queue);
        return;
      }
    }
    const p = g || (target ? { x: target.x, z: target.z } : null);
    // loaded transports ordered onto land: sail to the nearest coast point there and unload everyone
    if (p && game.cmdUnload && game._navWater && !game._navWater(Math.floor(p.x), Math.floor(p.z))) {
      const full = ships.filter(id => { const u = this.ent(id); return u && u.type === 'transport' && (u.cargo || []).length; });
      const done = full.filter(id => game.cmdUnload(id, p.x, p.z));
      if (done.length) { ok(p.x, p.z, C_GATHER); ships = ships.filter(id => !done.includes(id)); if (!ships.length) return; }
    }
    if (p && game.cmdMove(ships, p.x, p.z, queue)) ok(p.x, p.z, C_MOVE);
  }

  // the resource villagers sent to their own lumber / mine camp go to work: the nearest tree (or stone / gold) to the
  // camp on an explored tile; for a mine, the nearest one on a deposit that still has room comes first
  _campRes(camp, vils) {
    const game = this.game, N = game.map.size, fog = game.fog, wood = camp.type === 'lumbercamp', me = this.me();
    const cap = !wood && typeof game.mineLoad === 'function' && typeof game._depOf === 'function';
    // places the selected villagers already hold, per deposit (they free them when they switch)
    const mineOf = new Map();
    if (cap) for (const id of vils) { const u = this.ent(id); let o = u && u.order; if (o && o.type === 'return') o = o.resume; if (o && o.type === 'gather' && o.dadm) mineOf.set(o.dadm, (mineOf.get(o.dadm) || 0) + 1); }
    const room = new Map();
    let best = null, bd = Infinity, full = null, fd = Infinity;
    for (const e of game.entities.values()) {
      if (e.kind !== 'resource' || e.dead || !(e.amount > 0) || (wood ? e.type !== 'tree' : (e.type !== 'stone' && e.type !== 'gold'))) continue;
      if (fog && !fog[(e.z | 0) * N + (e.x | 0)]) continue;
      const d = (e.x - camp.x) ** 2 + (e.z - camp.z) ** 2; if (d >= bd) continue;
      if (cap) {
        const dep = game._depOf(e); let ok = room.get(dep);
        if (ok === undefined) { ok = game.mineLoad(dep, me) - (mineOf.get(dep) || 0) < MINE_CAP; room.set(dep, ok); }
        if (!ok) { if (d < fd) { fd = d; full = e; } continue; }
      }
      bd = d; best = e;
    }
    return best || full;
  }

  commandGround(x, z, queue = false) {
    if (!this.active) return;
    const units = this.ownUnits();
    if (units.length) {
      // (2026-12-11) a plain right-press move is not sent yet: marker and voice answer at once, the order itself goes on
      // release - plain, or turned by the facing arrow. Sending it on press and again on release made units stop and
      // restart mid-step (the owner felt it as clicks that do not take or come late).
      // (owner 2026-12-11: right clicks felt clogged) the order goes out on the press itself, no wait for the release;
      // only a real facing drag (held and pulled) sends the same order again, turned, on release
      if (this.game.cmdMove(units, x, z, queue)) { this.app.renderer.addMarker(x, z, C_MOVE); this.sfx('command'); if (!queue) this._lastMove = { units: units.slice(), x, z }; }
      return;
    }
    const blds = this.ownBuildings().filter(id => this._trains(id));
    let ok = false;
    for (const id of blds) ok = this.game.setRally(id, x, z) || ok;
    if (ok) { this.app.renderer.addMarker(x, z, C_RALLY); this.sfx('command'); }
  }

  // ---------- keyboard ----------
  onKeyDown(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    // a confirmation dialog (src/ui/ask.js) is open: it owns the keyboard (it already swallows keys in the capture phase)
    try { if (this.app.ui && this.app.ui.askOpen && this.app.ui.askOpen()) return; } catch (err) { /* ignore */ }
    this.shift = e.shiftKey;
    const app = this.app, game = this.game;
    const k = e.key, code = e.code;

    if (code === 'F5') { e.preventDefault(); if (this.active && !app.net) app.saveGame(); return; }
    if (!this.active) return;
    if (k === 'Enter' && (app.net || (game && !app.demo))) { e.preventDefault(); try { app.ui.openChat?.(); } catch (err) { /* ignore */ } return; }
    if (code === 'F10' || ((k === 'p' || k === 'P') && !e.ctrlKey)) {
      e.preventDefault();
      if (app.ui && app.ui._wvHold) return;   // the War Council card choice keeps the game paused
      // single player: pause; multiplayer: pause / resume the match for everybody
      if (!e.repeat) { if (!app.net) app.setPaused(!app.paused); else if (typeof app.net.requestPause === 'function') app.net.requestPause(!app.net.paused); }
      return;
    }
    if (k === 'Escape' && this.king) {   // the first Esc only frees the mouse (the browser does that itself), the next one leaves
      if (document.pointerLockElement === this.canvas) { try { document.exitPointerLock(); } catch (err) { /* ignore */ } return; }
      if (performance.now() - (this.king.unlockAt || 0) < 400) return;
      this.stopKing(); return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      const modal = app.ui && app.ui.modalEl;
      if (modal && !modal.classList.contains('hidden')) { try { app.ui._closeModal(); } catch (err) { /* ignore */ } } // an open modal (tech tree, stats) closes first
      else if (app.ui && app.ui.gameMenuVisible && app.ui.gameMenuVisible()) { try { app.ui.toggleGameMenu(false); } catch (err) { /* ignore */ } }
      else if (this.flareArmed) this.disarmFlare();
      else if (this.targeting) this.cancelTargeting();
      else if (this.placing) this.cancelPlacement();
      else if (app.ui && app.ui.cardBack && app.ui.cardBack()) { /* a build page was open: back to the main card */ }
      else if (app.selection.length) app.select([]);
      else { try { app.ui.toggleGameMenu(true); } catch (err) { /* ignore */ } }   // nothing to cancel: the game menu
      return;
    }
    // Handle the actual symbol before control groups (Turkish + can be Shift+4).
    if (!app.net && !game.mp && !game.over && !e.ctrlKey && !e.metaKey && !e.altKey &&
        (k === '+' || k === '-' || code === 'NumpadAdd' || code === 'NumpadSubtract')) {
      e.preventDefault();
      if (!e.repeat) {
        const step = k === '+' || code === 'NumpadAdd' ? 0.5 : -0.5;
        app.gameSpeed = Math.max(0.5, Math.min(2, (app.gameSpeed || 1) + step));
        app.ui.toast(tr('Oyun hızı · {0}×', app.gameSpeed), 'info');
      }
      return;
    }
    // control groups
    if (/^Digit[1-9]$/.test(code)) {
      const n = +code.slice(5);
      if (e.ctrlKey) {
        e.preventDefault();
        this.setGroup(n);
        return;
      }
      if (!e.altKey && !e.metaKey) {
        const now = performance.now();
        this.recallGroup(n, this.lastGroupTap.n === n && now - this.lastGroupTap.t < 400);
        this.lastGroupTap = { n, t: now };
        return;
      }
    }
    if (e.ctrlKey && !e.altKey && !e.metaKey && code === 'KeyA') {
      e.preventDefault();
      if (!e.repeat) this.selectAllUnits();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // W/A/S/D are camera-only: never routed to the command card or any other shortcut
    if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') { this.keys.add(code); return; }
    if (k === 'Home' || k === 'Backspace') { if (k === 'Backspace') e.preventDefault(); this.goHome(); return; }
    if (k === ' ') {
      e.preventDefault();
      // held: the mouse turns the camera like the middle button; released without turning: jump to the last alert (keyup)
      if (!e.repeat && !this.rot) this.rot = { x: this.mouse.x, y: this.mouse.y, space: true, moved: 0 };
      return;
    }
    if (k === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) { this.clearTabHold(); this.nextIdleVillager(true); return; }
      if (e.repeat) return;
      this.nextIdleVillager(false);
      this.clearTabHold();
      this._tabHold = setTimeout(() => {
        this._tabHold = null;
        if (this.active && !this.app.paused) this.nextIdleVillager(true);
      }, TAB_HOLD_MS);
      return;
    }
    if (k === '.' || k === ':') { e.preventDefault(); this.nextIdleVillager(e.shiftKey); return; }   // (with Shift: all of them, owner 2026-11-20)
    // comma: cycle idle military (Shift+,: all idle military). Turkish Q: ',' and Shift ';'; US: ',' and Shift '<'; the
    // physical comma key (code Comma) too, unless it types a letter there (Turkish Q: 'ö')
    if (k === ',' || k === ';' || k === '<' || (code === 'Comma' && !/\p{L}/u.test(k))) { e.preventDefault(); this.nextIdleMilitary(e.shiftKey); return; }
    if (k === 'Delete') {
      if (e.repeat) return;
      if (app.ui && typeof app.ui.confirmDelete === 'function') app.ui.confirmDelete(app.selection);
      else {
        const own = app.selection.filter(id => { const x = this.ent(id); return x && x.owner === this.me(); });
        for (const id of own) game.deleteEntity(id);
      }
      return;
    }
    if (k.startsWith('Arrow')) { e.preventDefault(); this.keys.add(code); return; }
    // R while placing turns the building (the card's R hotkey waits until the placement ends)
    if (code === 'KeyR' && this.placing) { if (!e.repeat) this.turnPlacement(); return; }

    if (k.length === 1 && /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(k)) {
      if (!e.repeat) {
        let handled = false;
        try { handled = !!(app.ui.hotkey && app.ui.hotkey(k.toLowerCase())); } catch (err) { console.warn(err); }
        if (handled) return;
        if (code === 'KeyQ' && !app.selection.length && !this.placing && !this.targeting) { this.selectAllMilitary(); return; }
        if (code === 'KeyE' && !app.selection.length && !this.placing && !this.targeting) { this.selectAllVillagers(); return; }
        if (code === 'KeyH' && !this.placing && !this.targeting) { this.goHome(); return; }
        if (code === 'KeyL' && !this.placing && !this.targeting) { this.boardNearestTransport(); return; }
      }
    }
  }

  // ---------- King mode (third-person, owner 2026-12-14): its own camera and controls, apart from the RTS view ----------
  // Click to grab the mouse (pointer lock): the mouse looks around (up and down too), the wheel zooms, W/A/S/D walk
  // relative to the view. The walking is ordinary move orders, so the lockstep stays as is. Esc frees the mouse, Esc again leaves.
  toggleKing() { if (this.king) this.stopKing(); else this.startKing(); }
  startKing() {
    loadKing();
    const game = this.game, me = this.me(), r = this.app.renderer;
    let u = this.ownUnits().map(id => this.ent(id))[0];
    if (!u) {   // nothing selected: the own unit nearest the camera
      let best = 1e9;
      for (const x of game.unitsOf(me)) { if (x.aboard || x.garrisoned) continue; const d = Math.hypot(x.x - r.cam.tx, x.z - r.cam.tz); if (d < best) { best = d; u = x; } }
    }
    if (!u) { this.app.ui?.toast?.(tr('Kral Modu için bir birimin olmalı'), 'warn'); return false; }
    if (this.placing) this.cancelPlacement();
    if (this.targeting) this.cancelTargeting();
    if (u.type === 'villager') game.cmdKing(me, u.id);
    this.king = { id: u.id, villager: u.type === 'villager', prev: { yaw: r.cam.yaw, dist: r.cam.dist, pitch: r.cam.pitch }, t: 0, walking: false };
    r.tps = { id: u.id, yaw: r.cam.yaw, pitch: 0.18, dist: 2.2, dy: r.cam.yaw, dp: 0.18, dd: 2.2 };
    this.app.select([]);   // (no selection ring or health bar over the walked unit)
    const hud = this.app.ui && this.app.ui.hudEl; if (hud) { this.king.hudDisp = hud.style.display; hud.style.display = 'none'; }
    const hint = this.king.hint = document.createElement('div');
    hint.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:50;padding:8px 16px;border-radius:8px;background:rgba(20,14,8,.72);color:#f3e6c8;font:600 14px/1.3 system-ui,sans-serif;pointer-events:none;text-align:center';
    document.body.append(hint);
    const cross = this.king.cross = document.createElement('div');
    cross.style.cssText = 'position:fixed;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:rgba(255,255,255,.8);z-index:50;pointer-events:none;display:none';
    document.body.append(cross);
    const locked = () => document.pointerLockElement === this.canvas;
    const upd = () => { const on = locked(); cross.style.display = on ? '' : 'none'; hint.textContent = on ? tr('WASD yürü · Shift koş · Fareyle bak · Tekerlek yakınlaş · Esc fareyi bırak') : tr('Kral Modu: tıkla ve fareyle bak · Esc ile çık'); };
    const H = this.king.h = {
      down: (e) => { if (e.target !== this.canvas && !locked()) return; e.preventDefault(); e.stopImmediatePropagation(); if (!locked()) { try { const p = this.canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (err) { /* ignore */ } }); } catch (err) { try { this.canvas.requestPointerLock(); } catch (e2) { /* ignore */ } } } },
      up: (e) => { if (e.target !== this.canvas && !locked()) return; e.stopImmediatePropagation(); },
      // (Chrome's pointer lock now and then reports a huge jump in one event, which snapped the view round: such spikes are
      // dropped; the renderer eases the drawn angle toward this aim, so the view never jumps in one frame)
      move: (e) => { if (!locked()) return; e.stopImmediatePropagation(); const t = r.tps; if (!t) return; const mx = e.movementX || 0, my = e.movementY || 0; if (Math.abs(mx) > 150 || Math.abs(my) > 150) return; t.yaw -= mx * 0.0024; t.pitch = Math.min(1.25, Math.max(-0.7, t.pitch + my * 0.0024)); },
      wheel: (e) => { if (e.target !== this.canvas) return; e.preventDefault(); e.stopImmediatePropagation(); const t = r.tps; if (t) t.dist = Math.min(9, Math.max(1.2, t.dist * Math.pow(1.0015, e.deltaY))); },
      lock: () => { if (document.pointerLockElement !== this.canvas && this.king) this.king.unlockAt = performance.now(); upd(); },
    };
    window.addEventListener('mousedown', H.down, true); window.addEventListener('mouseup', H.up, true);
    window.addEventListener('mousemove', H.move, true); window.addEventListener('wheel', H.wheel, { capture: true, passive: false });
    document.addEventListener('pointerlockchange', H.lock);
    upd();
    return true;
  }
  stopKing() {
    const k = this.king; if (!k) return;
    this.king = null;
    if (k.villager) this.game?.cmdKing(this.me(), 0);
    const r = this.app.renderer;
    if (r) { const kv = r.entityView && r.entityView.views.get(k.id); if (kv) delete kv.ovr; if (r.tps) r.cam.yaw = r.tps.yaw; r.tps = null; r.cam.dist = k.prev.dist; r.cam.pitch = k.prev.pitch; }
    this._kingSkinOff(k);
    const H = k.h;
    window.removeEventListener('mousedown', H.down, true); window.removeEventListener('mouseup', H.up, true);
    window.removeEventListener('mousemove', H.move, true); window.removeEventListener('wheel', H.wheel, { capture: true });
    document.removeEventListener('pointerlockchange', H.lock);
    if (document.pointerLockElement === this.canvas) { try { document.exitPointerLock(); } catch (err) { /* ignore */ } }
    k.hint.remove(); k.cross.remove();
    const hud = this.app.ui && this.app.ui.hudEl; if (hud) hud.style.display = k.hudDisp || '';
    if (k.walking) { const u = this.ent(k.id); if (u && !u.dead) this.game.cmdStop([u.id]); }
  }
  // in a building's doorway or room: the drawn unit walks on its own (view only) in the room and the doorway corridor,
  // around the furniture; walking back out past the porch hands it back to the sim unit, which waited at the door
  _kingInside(dt, u, kv, IN, dx, dz) {
    const r = this.app.renderer, I = r.tps.inside;
    if (!IN || !IN.tc || IN.tc.dead) { r.tps.inside = null; if (kv) delete kv.ovr; return; }
    const moving = dx !== 0 || dz !== 0;
    if (moving) {
      const o = IN.toLocal(IN.tc.x + dx, IN.tc.z + dz), sp = (this._kingRun() ? 2.2 : KING_WALK) * dt;
      let lx = I.lx + o[0] * sp, lz = I.lz + o[1] * sp;
      const b = IN.bounds, d = IN.door;
      if (lz > d.out) { r.tps.inside = null; if (kv) delete kv.ovr; return; }   // back out on the porch
      if (lz > b.z1) {   // the porch funnels into the doorway: drift toward its middle while walking in, narrower near the wall
        if (o[1] < 0) lx += (d.x - lx) * Math.min(1, 5 * dt);
        const hw = d.half + Math.max(0, lz - 1.7) * 0.9;
        lx = Math.min(d.x + hw, Math.max(d.x - hw, lx));
      }
      else { lx = Math.min(b.x1, Math.max(b.x0, lx)); lz = Math.max(b.z0, lz); }
      for (const [bx, bz, br] of IN.blocks) {
        const ex = lx - bx, ez = lz - bz, e = Math.hypot(ex, ez);
        if (e < br + 0.2) { const s = (br + 0.2) / (e || 1); lx = bx + ex * s; lz = bz + ez * s; }
      }
      I.lx = lx; I.lz = lz;
      const w = IN.toWorld(lx, lz); I.wx = w[0]; I.wz = w[1];
      I.rot = Math.atan2(dx, dz);
    }
    if (kv) kv.ovr = { x: I.wx, z: I.wz, y: IN.floorAt ? IN.floorAt(I.lx, I.lz) : null, rot: I.rot, walk: moving };
  }
  // the walked unit is drawn as the king (render/king-model.js, Astra 2026-12-14): his model stands in the scene on
  // its own, the unit's body is not drawn (view.kingBody; villagers are instanced), and renderer._syncKingSkin puts him
  // where the unit is drawn and animates him there (render/king-rig.js) every frame, after the views moved
  _kingSkin(kv) {
    const k = this.king, r = this.app.renderer; if (!kv) return;
    if (!k.skin) {
      const M = kingMods; if (!M) { loadKing(); return; }   // (the first frames of King Mode, while the model's code arrives: the unit's own body)
      k.skin = M.makeKing(PLAYER_COLORS[this.me()] ?? 0x497c83); M.rigKing(k.skin); k.skin.motion = new M.KingMotion(k.skin.rig, kv.root.rotation.y); r.scene.add(k.skin.root);
    }
    kv.kingBody = true; if (kv.inner) kv.inner.visible = false;
    if (r.tps) r.tps.skin = k.skin;
  }
  _kingRun() { return !!this.shift; }   // (Shift held: onKeyDown / keyup track it; it is not in this.keys)
  _kingSkinOff(k) {
    if (!k.skin) return;
    const r = this.app.renderer; if (k.skin.root.parent) k.skin.root.parent.remove(k.skin.root);
    const kv = r && r.entityView && r.entityView.views.get(k.id);
    if (kv) { kv.kingBody = false; if (kv.inner) kv.inner.visible = true; }
  }
  _kingTick(dt) {
    const k = this.king, u = this.ent(k.id), r = this.app.renderer, cam = r.cam, K = this.keys;
    if (!u || u.dead || u.owner !== this.me() || u.aboard || u.garrisoned || !r.tps) { this.stopKing(); return; }
    let mx = 0, mz = 0;
    if (K.has('KeyW') || K.has('ArrowUp')) mz += 1;
    if (K.has('KeyS') || K.has('ArrowDown')) mz -= 1;
    if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
    if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1;
    if (this.stick && (this.stick.x || this.stick.y)) { mx += this.stick.x; mz -= this.stick.y; }
    cam.tx = u.x; cam.tz = u.z;
    const yaw = r.tps.yaw, sy = Math.sin(yaw), cy = Math.cos(yaw);
    // forward (away from the camera) = (-sin, -cos); right = (cos, -sin)
    let dx = -sy * mz + cy * mx, dz = -cy * mz - sy * mx;
    const L = Math.hypot(dx, dz);
    const IN = r._int, kv = r.entityView && r.entityView.views.get(u.id);
    this._kingSkin(kv);
    if (r.tps.inside) { this._kingInside(dt, u, kv, IN, L > 0.01 ? dx / L : 0, L > 0.01 ? dz / L : 0); return; }
    // walking into the doorway of the Stone Age town centre (renderer._placeInterior): step inside
    if (IN && IN.tc && L > 0.01) {
      // (from where the unit is DRAWN, so there is no jump: it just keeps walking, now on its own)
      const px = kv ? kv.x : u.x, pz = kv ? kv.z : u.z;
      const l = IN.toLocal(px, pz), ld = IN.toLocal(IN.tc.x + dx / L, IN.tc.z + dz / L);
      if (Math.abs(l[0] - IN.door.x) < 1.8 && l[1] > IN.bounds.z1 && l[1] < IN.door.out && ld[1] < -0.5) {
        if (k.walking) { this.game.cmdStop([u.id]); k.walking = false; }
        const lx = l[0], lz = l[1];
        const w = IN.toWorld(lx, lz);
        r.tps.inside = { lx, lz, wx: w[0], wz: w[1], rot: kv ? kv.rot : 0 };
        if (kv) kv.ovr = { x: w[0], z: w[1], y: IN.floorAt ? IN.floorAt(lx, lz) : null, rot: r.tps.inside.rot, walk: true };
        return;
      }
    }
    k.t -= dt;
    if (L > 0.01) {
      dx /= L; dz /= L;
      const turned = !k.walking || (k.dx * dx + k.dz * dz) < 0.97;
      if (k.t <= 0 || turned) {
        const N = this.game.N || r.N || 96, s = 3;
        const tx = Math.min(N - 0.5, Math.max(0.5, u.x + dx * s)), tz = Math.min(N - 0.5, Math.max(0.5, u.z + dz * s));
        this.game.cmdMove([u.id], tx, tz, false, this._kingRun() ? null : 'walk');   // (walks; Shift runs at the unit's speed)
        k.t = 0.15; k.walking = true; k.dx = dx; k.dz = dz;
      }
    } else if (k.walking) { this.game.cmdStop([u.id]); k.walking = false; }
  }

  goHome() {
    const game = this.game;
    // (feedback ff827ac0e) Home also puts the camera back to the start angle, tilt and zoom
    const cam = this.app.renderer && this.app.renderer.cam;
    if (cam) { cam.yaw = 0; cam.pitch = 0.87; cam.dist = 26; }
    const tcs = game.buildingsOf(this.me()).filter(b => b.type === 'towncenter' && !b.dead).sort((a, b) => a.id - b.id);
    if (tcs.length) {
      const tc = tcs[this.tcIdx++ % tcs.length];
      this.app.focus(tc.x, tc.z);
    } else {
      const p = game.players[this.me()];
      this.app.focus(p.startX, p.startZ);
    }
  }

  // ---- map flare (the 📍 button): the next left click on the map or the minimap places it
  armFlare() {
    if (this.placing) this.cancelPlacement();
    if (this.targeting) this.cancelTargeting();
    this.flareArmed = true;
    try { this.canvas.style.cursor = 'crosshair'; } catch (err) { /* ignore */ }
  }
  disarmFlare() {
    if (!this.flareArmed) return;
    this.flareArmed = false;
    try { this.canvas.style.cursor = ''; } catch (err) { /* ignore */ }
  }

  // ---- control groups (Ctrl+1..9 / the shortcut bar above the bottom panel); own living entities only
  groupIds(n) {
    const me = this.app.game ? this.app.game.me : 0;
    const ids = (this.groups[n] || []).filter(id => { const x = this.ent(id); return x && !x.dead && x.owner === me; });
    this.groups[n] = ids;
    return ids;
  }
  setGroup(n, ids) {
    const me = this.app.game ? this.app.game.me : 0;
    const prev = this.groupIds(n);
    const list = (ids || this.app.selection).filter(id => { const x = this.ent(id); return x && !x.dead && x.owner === me; });
    if (list.length) this.groups[n] = list.slice(); else delete this.groups[n];
    this.groupsRev = (this.groupsRev || 0) + 1;
    this._saveGroup(n, list);
    this._inheritGroupSettings(prev, list);
    return list.length;
  }
  // When adding newly trained (default stance/formation) units to an existing control group whose
  // members share an explicitly set stance or formation, apply it to the new units so the group's
  // stance/formation do not drop or reset without touching existing units' own settings.
  _inheritGroupSettings(prev, list) {
    const g = this.app.game;
    if (!g || this.app.demo || !prev.length || !list.length) return;
    const prevSet = new Set(prev);
    const kept = [], added = [];
    for (const id of list) {
      const u = this.ent(id);
      if (!u || u.dead || u.kind !== 'unit') continue;
      const d = UNITS[u.type];
      if (!d || d.cls === 'civil' || !(d.atk > 0)) continue;
      if (prevSet.has(id)) kept.push(u); else added.push(u);
    }
    if (!kept.length || !added.length) return;
    // only a real reinforcement inherits: every living old member is still in the group and the new units do not
    // outnumber them more than 2:1 (a re-bind to a mostly new army keeps the new units' own stance)
    const listSet = new Set(list);
    if (prev.some((id) => { const u = this.ent(id); return u && !u.dead && !listSet.has(id); }) || added.length > kept.length * 2) return;
    const st0 = kept[0].stance;
    if (st0 && kept.every(u => u.stance === st0) && typeof g.cmdStance === 'function') {
      const need = added.filter(u => !u.stance).map(u => u.id);
      if (need.length) { try { g.cmdStance(need, st0); } catch (err) { console.warn('[groups]', err); } }
    }
    const keptLand = kept.filter(u => !u.naval);
    const fm0 = keptLand.length ? keptLand[0].form : null;
    if (fm0 && keptLand.every(u => u.form === fm0) && typeof g.cmdFormation === 'function') {
      const need = added.filter(u => !u.naval && !u.form).map(u => u.id);
      if (need.length) { try { g.cmdFormation(need, fm0); } catch (err) { console.warn('[groups]', err); } }
    }
  }
  clearGroup(n) { delete this.groups[n]; this.groupsRev = (this.groupsRev || 0) + 1; this._saveGroup(n, []); }
  // the sim keeps a copy per player for the save (a lockstep command in multiplayer, see Game.cmdGroup)
  _saveGroup(n, ids) { const g = this.app.game; if (!g || this.app.demo || typeof g.cmdGroup !== 'function') return; try { g.cmdGroup(g.me ?? 0, n, ids.slice()); } catch (err) { console.warn('[groups]', err); } }
  // after a load: the groups saved with the game, by entity id (dead units are gone)
  restoreGroups(game) {
    const cg = game && typeof game.controlGroups === 'function' ? game.controlGroups(game.me ?? 0) : {};
    this.groups = {}; for (const n in cg) this.groups[n] = cg[n].slice();
    this.groupsRev = (this.groupsRev || 0) + 1;
  }
  recallGroup(n, focus) {
    const ids = this.groupIds(n);
    if (!ids.length) return false;
    this.app.select(ids);
    if (focus) {
      let sx = 0, sz = 0;
      for (const id of ids) { const x = this.ent(id); sx += x.x; sz += x.z; }
      this.app.focus(sx / ids.length, sz / ids.length);
    }
    return true;
  }

  // Ctrl+A: all own commandable units on the map
  selectAllUnits() {
    const ids = this.game.unitsOf(this.me()).filter(u => !u.dead && !u.aboard && !u.garrisoned && u.type !== 'train').map(u => u.id);
    if (ids.length) this.app.select(ids);
  }
  // Q (with nothing selected): all own military units (land soldiers, support, siege, and warships)
  selectAllMilitary() {
    const ids = this.game.unitsOf(this.me()).filter(u => {
      if (u.dead || u.aboard || u.garrisoned) return false;
      const d = UNITS[u.type];
      return !!d && d.cls !== 'civil' && d.cls !== 'train' && u.type !== 'fishboat' && u.type !== 'transport';
    }).map(u => u.id);
    if (!ids.length) {
      this.game.events.emit('notify', { text: tr('Askerî birlik yok.'), type: 'info' });
      return;
    }
    this.app.select(ids);
  }
  // E (with nothing selected): every own villager on the map, busy or idle (2026-12-04 feedback f6ba4e6b)
  selectAllVillagers() {
    const ids = this.game.unitsOf(this.me()).filter(u => u.type === 'villager' && !u.dead && !u.aboard && !u.garrisoned && !u.sheltered).map(u => u.id);
    if (!ids.length) {
      this.game.events.emit('notify', { text: tr('Köylü yok.'), type: 'info' });
      return;
    }
    this.app.select(ids);
  }
  // L: spread selected land units across as many nearby own transports as needed (nearest first)
  boardNearestTransport() {
    const game = this.game; if (!game) return false;
    const land = this.ownUnits().filter(id => { const u = this.ent(id); return u && !u.naval && !UNITS[u.type]?.naval && !u.train; });
    if (!land.length) return false;
    let cx = 0, cz = 0;
    for (const id of land) { const u = this.ent(id); cx += u.x; cz += u.z; }
    cx /= land.length; cz /= land.length;
    const all = game.unitsOf(this.me()).filter(u => !u.dead && u.type === 'transport');
    if (!all.length) {
      this.sfx('error');
      this.app.ui?.hint?.('board', tr('Nakliye gemisi yok.'), 'info', 2.5);
      return false;
    }
    const landSet = new Set(land);
    const pending = new Map();
    for (const u of game.unitsOf(this.me())) {
      if (u.dead || u.aboard || landSet.has(u.id)) continue;
      if (u.order && u.order.type === 'board' && u.order.targetId != null) {
        pending.set(u.order.targetId, (pending.get(u.order.targetId) || 0) + 1);
      }
    }
    const open = all
      .map(t => ({ t, free: Math.max(0, game.transportCapacity(t) - (t.cargo ? t.cargo.length : 0) - (pending.get(t.id) || 0)), d2: (t.x - cx) ** 2 + (t.z - cz) ** 2 }))
      .filter(x => x.free > 0)
      .sort((a, b) => (a.d2 - b.d2) || (a.t.id - b.t.id));
    if (!open.length) {
      this.sfx('error');
      this.app.ui?.hint?.('board', tr('Tüm nakliye gemileri dolu ({0}/{0}).', game.transportCapacity(all[0])), 'warn', 2.5);
      return false;
    }
    // Pick shore-reachable transports needed to carry the selection before issuing, since MP wrapNetCommands always returns true.
    const chosen = [];
    let need = land.length;
    for (const { t, free } of open) {
      if (need <= 0) break;
      if (typeof game._navShore === 'function' && !game._navShore(t.x, t.z, t.owner, 14, true)) continue;
      chosen.push(t);
      need -= free;
    }
    if (!chosen.length) {
      this.sfx('error');
      this.app.ui?.hint?.('board', tr('Kıyıya yakın nakliye gemisi yok.'), 'warn', 2.5);
      return false;
    }
    if (game.cmdBoard?.(land, chosen[0].id, true)) {
      for (const t of chosen) this.app.renderer?.addMarker?.(t.x, t.z, C_GATHER);
      this.sfx('command');
      return true;
    }
    this.sfx('error');
    this.app.ui?.hint?.('board', tr('Kıyıya yakın nakliye gemisi yok.'), 'warn', 2.5);
    return false;
  }

  // the next idle villager; all: every idle villager at once (Shift), the camera on the one nearest the middle of them
  nextIdleVillager(all = false) {
    const idle = this.game.unitsOf(this.me()).filter(u => u.type === 'villager' && u.state === 'idle' && !u.dead && !u.aboard && !u.garrisoned && !u.sheltered).sort((a, b) => a.id - b.id);
    if (!idle.length) {
      this.game.events.emit('notify', { text: tr('Boşta köylü yok.'), type: 'info' });
      return;
    }
    if (all) {
      let cx = 0, cz = 0; for (const v of idle) { cx += v.x; cz += v.z; } cx /= idle.length; cz /= idle.length;
      let f = idle[0], fd = Infinity; for (const v of idle) { const d = (v.x - cx) ** 2 + (v.z - cz) ** 2; if (d < fd) { fd = d; f = v; } }
      this.app.select(idle.map(v => v.id));
      this.app.focus(f.x, f.z);
      return;
    }
    const u = idle[this.idleIdx++ % idle.length];
    this.app.select([u.id]);
    this.app.focus(u.x, u.z);
  }

  // the next idle military unit (comma); all: every idle military unit at once (Shift+,)
  nextIdleMilitary(all = false) {
    const idle = this.game.unitsOf(this.me()).filter(isIdleMilitary).sort((a, b) => a.id - b.id);
    if (!idle.length) {
      this.game.events.emit('notify', { text: tr('Boşta askerî birlik yok.'), type: 'info' });
      return;
    }
    if (all) {
      let cx = 0, cz = 0; for (const v of idle) { cx += v.x; cz += v.z; } cx /= idle.length; cz /= idle.length;
      let f = idle[0], fd = Infinity; for (const v of idle) { const d = (v.x - cx) ** 2 + (v.z - cz) ** 2; if (d < fd) { fd = d; f = v; } }
      this.app.select(idle.map(v => v.id));
      this.app.focus(f.x, f.z);
      return;
    }
    const u = idle[(this.idleMilIdx = (this.idleMilIdx || 0)) % idle.length];
    this.idleMilIdx++;
    this.app.select([u.id]);
    this.app.focus(u.x, u.z);
  }

  // ---------- per frame ----------
  update(dt) {
    this.touchTick();
    if (!this.active) { if (this.king) this.stopKing(); return; }
    if (this.king) { this._kingTick(dt); return; }
    const r = this.app.renderer, cam = r.cam, K = this.keys;
    let mx = 0, mz = 0; // right, forward
    if (this.stick && (this.stick.x || this.stick.y)) { mx += this.stick.x * 1.4; mz -= this.stick.y * 1.4; }   // touch stick (_bindTouch)
    if (K.has('KeyW') || K.has('ArrowUp')) mz += 1;
    if (K.has('KeyS') || K.has('ArrowDown')) mz -= 1;
    if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
    if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1;
    const edgeOn = this.app.ui?.settings?.edgePan !== false;
    const modalOpen = !!(this.app.ui?.modalEl && !this.app.ui.modalEl.classList.contains('hidden')) || !!(this.app.ui?.pauseEl && !this.app.ui.pauseEl.classList.contains('hidden'));
    if (edgeOn && !this.touchMode && this.mouse.inside && document.hasFocus() && !this.rot && !this.mpan && !this.app.paused && !modalOpen) {
      const cr = this._viewRect(), m = this.mouse;
      const lx = m.x - cr.left, ly = m.y - cr.top, w = cr.width, h = cr.height;
      if (w > 0 && h > 0 && lx >= -2 && ly >= -2 && lx <= w + 2 && ly <= h + 2) {
        const clx = Math.max(0, Math.min(w, lx)), cly = Math.max(0, Math.min(h, ly));
        let overHud = !!m.overHud;
        if (!overHud && (clx <= EDGE_PX || clx >= w - EDGE_PX || cly <= EDGE_TOP_PX || cly >= h - EDGE_PX) && typeof document.elementFromPoint === 'function') {
          const hit = document.elementFromPoint(m.x, m.y);
          if (hit && hit !== this.canvas && hit !== document.body && hit !== document.documentElement) overHud = true;
        }
        const ex = overHud ? EDGE_HUD_PX : EDGE_PX;
        const et = overHud ? EDGE_TOP_HUD_PX : EDGE_TOP_PX;
        const ramp = (d, z = ex) => EDGE_MIN + (1 - EDGE_MIN) * Math.min(1, Math.max(0, 1 - d / z));
        if (clx <= ex) mx -= ramp(clx, ex); else if (clx >= w - ex) mx += ramp(w - clx, ex);
        if (cly <= et) mz += ramp(cly, et); else if (cly >= h - ex) mz -= ramp(h - cly, ex);
      } else {
        this.mouse.inside = false;
      }
    }
    // Shift held: pan PAN_FAST times faster (keys and screen edge); a diagonal is no faster than a straight pan
    if (mx || mz) this.pan(mx, mz, Math.max(10, cam.dist * 0.9) * (this.shift ? PAN_FAST : 1) * dt / Math.max(1, Math.hypot(mx, mz)));
    if (this.placing) this.updateGhost(true);
    this._updateRoutePreview(r, modalOpen);
  }
  _updateRoutePreview(r, modalOpen) {
    if (!r || typeof r.setRoutePreview !== 'function') return;
    const want = this.active && !this.placing && !this.mpan && !this.rot && !modalOpen && !this.touchMode && this.mouse.inside && !this.mouse.overHud && this.shift;
    const units = want ? this.ownUnits() : null;
    if (!units || !units.length || !this.game || typeof this.game.previewPath !== 'function') {
      if (this._rpKey) { this._rpKey = null; r.setRoutePreview(null); }
      return;
    }
    const now = performance.now();
    if (now - (this._rpT || 0) < 120) return;
    this._rpT = now;
    const g = r.screenToGround(this.mouse.x, this.mouse.y);
    if (!g) { if (this._rpKey) { this._rpKey = null; r.setRoutePreview(null); } return; }
    const lead = units[0];
    const key = lead + ':' + (g.x | 0) + ',' + (g.z | 0);
    if (key === this._rpKey) return;
    this._rpKey = key;
    r.setRoutePreview(this.game.previewPath(lead, g.x, g.z));
  }
  // ---------- touch (phones / tablets; owner 2026-11-23: players want to play on the phone) ----------
  // One finger drags the map, two fingers pinch-zoom (and pan), a tap selects, a tap with own units selected gives the
  // order a right click would (move, gather, attack, build...), a long press then drag is the selection box, a double
  // tap selects all of that type on screen. The "Bırak" button drops the selection (a ground tap would be an order).
  _bindTouch(c) {
    const T = { pts: new Map(), mode: null, x0: 0, y0: 0, t0: 0, long: 0, pinch: null, lastTap: 0, lx: 0, ly: 0 };
    // (shiftKey: the mobile "Sıra" chip; false everywhere else)
    const fake = (x, y, button) => ({ clientX: x, clientY: y, button, shiftKey: !!this.touchQueue, altKey: false, ctrlKey: false, preventDefault() {} });
    const mid = () => { const p = [...T.pts.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) }; };
    this.dropBtn = document.createElement('button');
    this.dropBtn.type = 'button';
    this.dropBtn.textContent = tr('Bırak');
    this.dropBtn.className = 'mbtn small touch-drop';
    this.dropBtn.style.cssText = 'position:fixed;right:calc(12px + env(safe-area-inset-right));top:52px;z-index:40;display:none';
    this.dropBtn.onclick = (e) => {
      e.stopPropagation();
      if (this.placing) this.cancelPlacement();
      else if (this.targeting) this.cancelTargeting();
      else if (this.flareArmed) this.disarmFlare();
      else this.app.select([]);
    };
    document.body.appendChild(this.dropBtn);
    // (owner 2026-11-23: "a gamepad analog stick") bottom-right stick pans the map: direction and speed follow the thumb;
    // with the stick for panning, a one-finger drag on the map is always the selection box
    // (html.mobile too: owner 2026-12-15 "joystick olsun, haritadan zor olur"; the stick sits above the left thumb rail)
    this.boxMode = true;
    this.stick = { x: 0, y: 0, id: null };
    const pad = this.modeBtn = document.createElement('div');
    pad.className = 'touch-stick';
    pad.style.cssText = 'position:fixed;left:calc(14px + env(safe-area-inset-left));bottom:165px;width:112px;height:112px;border-radius:50%;z-index:40;display:none;' +
      'background:radial-gradient(circle,rgba(20,26,38,.35),rgba(20,26,38,.6));border:1px solid rgba(230,200,120,.35);touch-action:none';
    const knob = document.createElement('div');
    knob.style.cssText = 'position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;' +
      'background:rgba(230,200,120,.55);border:1px solid rgba(255,230,160,.8);box-shadow:0 2px 6px rgba(0,0,0,.5);pointer-events:none';
    pad.appendChild(knob);
    document.body.appendChild(pad);
    const R = 40;
    const setStick = (cx, cy) => {
      const r = pad.getBoundingClientRect(), dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2), l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / R);
      this.stick.x = dx / l * k; this.stick.y = dy / l * k;
      knob.style.transform = `translate(${this.stick.x * R}px,${this.stick.y * R}px)`;
    };
    const stop = () => { this.stick.x = this.stick.y = 0; this.stick.id = null; knob.style.transform = ''; };
    pad.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; this.stick.id = t.identifier; setStick(t.clientX, t.clientY); }, { passive: false });
    pad.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === this.stick.id) setStick(t.clientX, t.clientY); }, { passive: false });
    pad.addEventListener('touchend', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === this.stick.id) stop(); }, { passive: false });
    pad.addEventListener('touchcancel', stop);
    const opts = { passive: false };
    // html.touch: the compact phone layout in style.css (a touch screen, or the first touch)
    try { if (window.matchMedia && matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch'); } catch (err) { /* */ }
    c.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.touchMode = true; this.mouse.inside = false; this._lastTouchT = performance.now();
      document.documentElement.classList.add('touch');
      for (const t of e.changedTouches) T.pts.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (this.mobile) this._fling = null;   // a new touch stops the glide of the last pan
      if (T.pts.size === 1) {
        const t = e.changedTouches[0];
        T.mode = 'tap'; T.x0 = T.lx = t.clientX; T.y0 = T.ly = t.clientY; T.t0 = performance.now(); T.pt = 0;
        this.mouse.x = t.clientX; this.mouse.y = t.clientY;
        if (this.placing) { this.updateGhost(); }
        clearTimeout(T.long);
        T.long = setTimeout(() => {   // long press: box select
          if (T.mode !== 'tap' || !this.active || this.placing || this.targeting) return;
          if (this.mobile) {
            if (this.flareArmed || this.mobileRally) return;
            // mobile: a long press on a unit / building / resource selects it (inspect an enemy, switch to an own
            // building, without the tap turning into an order); on empty ground it starts the box as before
            const ent = this.ent(this.app.renderer.pick(T.x0, T.y0, { preferBehind: false, r: 24 }));
            if (ent && !ent.dead && this.game.isEntityVisible(ent)) {
              this.app.select([ent.id]);
              if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* */ }
              T.mode = 'held';
              return;
            }
          }
          T.mode = 'box'; this.drag = { x0: T.x0, y0: T.y0, active: true };
          if (navigator.vibrate) try { navigator.vibrate(15); } catch (err) { /* */ }
        }, 450);
      } else if (T.pts.size === 2) {
        clearTimeout(T.long);
        if (T.mode === 'box') this.endDrag();
        T.mode = 'pinch'; T.pinch = mid(); T.tw = 0; T.twOn = false;
      }
    }, opts);
    c.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (T.pts.has(t.identifier)) T.pts.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (!this.active) return;
      const cam = this.app.renderer.cam;
      if (T.mode === 'pinch' && T.pts.size >= 2) {
        const m = mid(), p = T.pinch;
        if (p.d > 0 && m.d > 0) cam.dist = Math.max(8, Math.min(110, cam.dist * p.d / m.d));
        this.pan(-(m.x - p.x), (m.y - p.y), Math.max(10, cam.dist) * TP_PAN * 0.9);
        if (this.mobile) {
          // two-finger twist turns the camera (a clockwise twist turns the world clockwise, as the fingers go);
          // a 0.12 rad dead zone keeps a plain pinch-zoom from rotating
          let dA = m.a - p.a;
          if (dA > Math.PI) dA -= 2 * Math.PI; else if (dA < -Math.PI) dA += 2 * Math.PI;
          T.tw = (T.tw || 0) + dA;
          if (!T.twOn && Math.abs(T.tw) > 0.12) T.twOn = true;
          if (T.twOn) cam.yaw += dA;
        }
        T.pinch = m; return;
      }
      const t = e.changedTouches[0]; if (!t) return;
      this.mouse.x = t.clientX; this.mouse.y = t.clientY;
      if (T.mode === 'tap' && Math.hypot(t.clientX - T.x0, t.clientY - T.y0) > 12) {
        clearTimeout(T.long);
        if (this.placing) T.mode = 'place';
        else if (this.boxMode && !this.targeting) { T.mode = 'box'; this.drag = { x0: T.x0, y0: T.y0, active: true }; }
        else T.mode = 'pan';
      }
      if (T.mode === 'place') { this.updateGhost(); return; }
      if (T.mode === 'pan') {
        if (this.mobile) this._grabPan(t.clientX - T.lx, t.clientY - T.ly, T);
        else this.pan(-(t.clientX - T.lx), (t.clientY - T.ly), Math.max(10, cam.dist) * TP_PAN * 0.9);
      } else if (T.mode === 'box') {
        this.onMove(fake(t.clientX, t.clientY, 0));
      }
      T.lx = t.clientX; T.ly = t.clientY;
    }, opts);
    const end = (e) => {
      e.preventDefault();
      clearTimeout(T.long);
      const t = e.changedTouches[0];
      for (const x of e.changedTouches) T.pts.delete(x.identifier);
      if (T.mode === 'pinch') { if (T.pts.size === 0) T.mode = null; return; }
      if (T.pts.size) return;
      const mode = T.mode; T.mode = null;
      if (!t || e.type === 'touchcancel') { this.endDrag(); return; }
      const x = t.clientX, y = t.clientY;
      // mobile placement: a tap or drag only moves the ghost; the placement bar's ✓ places it (mobileConfirmPlace)
      if (this.mobile && this.placing && (mode === 'tap' || mode === 'place')) { this.mouse.x = x; this.mouse.y = y; this.updateGhost(); return; }
      if (mode === 'held') return;   // (mobile long press: it already selected)
      if (mode === 'box') { this.onUp(fake(x, y, 0)); return; }
      if (mode === 'place') { this.onDown(fake(x, y, 0)); this.onUp(fake(x, y, 0)); return; }
      if (mode === 'pan' && this.mobile) { this._startFling(T); return; }
      if (mode !== 'tap') return;
      this.app.audio?.resume?.();
      this.mouse.x = x; this.mouse.y = y;
      const now = performance.now();
      if (now - T.lastTap < 320 && Math.hypot(x - T.tx, y - T.ty) < 30) {
        T.lastTap = 0;
        // mobile: with own units selected, a double tap on the ground or an enemy is a second order at the same
        // spot, which contextCommand turns into attack-move (its double right-click); on an own unit it selects
        // all of that type, as before
        if (this.mobile && this.active && this.ownUnits().length) {
          const tg = this.ent(this.app.renderer.pick(x, y, { preferBehind: false, fallback: false }));
          if (!(tg && !tg.dead && tg.owner === this.me() && tg.kind === 'unit')) { this._tap(x, y, fake); return; }
        }
        this.onDbl(fake(x, y, 0)); return;
      }
      T.lastTap = now; T.tx = x; T.ty = y;
      this._tap(x, y, fake);
    };
    c.addEventListener('touchend', end, opts);
    c.addEventListener('touchcancel', end, opts);
  }
  _tap(x, y, fake) {
    if (!this.active) return;
    if (this.placing || this.targeting || this.flareArmed) { this.onDown(fake(x, y, 0)); this.onUp(fake(x, y, 0)); return; }
    // mobile "Toplanma" chip: this tap sets the rally (ground, resource, farm or camp) of the selected buildings
    if (this.mobileRally) { this.mobileRally = false; this.contextCommand(fake(x, y, 2)); return; }
    const app = this.app, own = this.ownUnits();
    const target = this.ent(app.renderer.pick(x, y, { preferBehind: false, fallback: false }));
    const isOwnUnit = target && !target.dead && target.owner === this.me() && target.kind === 'unit';
    // Tapping a friendly transport with land units selected is a boarding order.
    if (isOwnUnit && target.type === 'transport' && own.some(id => !this.ent(id)?.naval)) {
      this.contextCommand(fake(x, y, 2)); return;
    }
    // own units selected and the tap is not on another own unit: that is an order (the desktop right click)
    if (own.length && !isOwnUnit) { this.contextCommand(fake(x, y, 2)); return; }
    this.drag = { x0: x, y0: y, active: false };
    this.onUp(fake(x, y, 0));
  }
  // the touch "Bırak" / "İptal" button shows while a placement/target tool is active or something is selected
  touchTick() {
    if (!this.dropBtn) return;
    if (this.mobile) {
      // mobile: no Bırak button (the HUD has its own × and placement bar); the pan stick sits above the left thumb rail,
      // shrunk to fit the gap under the control-group row on short screens
      if (!this._mobHid) { this._mobHid = true; this.dropBtn.style.display = 'none'; }
      const on = !!this.active;
      if (on !== this._modeOn) { this._modeOn = on; this.modeBtn.style.display = on ? 'block' : 'none'; if (!on) this.stick.x = this.stick.y = 0; }
      if (on) {
        // (owner 2026-12-19: the minimap moved bottom-left) the stick stands on whatever is in the left column under it:
        // the minimap, or the rail when it is there
        const grp = document.querySelector('.hud .groupbar'), gr = grp && grp.getBoundingClientRect();
        const wh = window.innerHeight;
        let under = wh;
        for (const e of document.querySelectorAll('.hud .m-rail, .hud .minimap')) { const r = e.getBoundingClientRect(); if (r.height > 0 && r.left < 60) under = Math.min(under, r.top); }
        const bot = under < wh ? Math.ceil(wh - under) + 10 : 230;
        const top = gr && gr.height > 0 ? gr.bottom + 8 : 100;
        // (owner 2026-12-19: on 320 px tall phones the stick sat over the control groups and the FPS label) when the gap
        // under the group row is too small, the stick takes the left column from the group row down and the groups,
        // the FPS label and the chat lines move to its right (html.m-stick-side, src/ui/mobile.css)
        const side = wh - bot - top < 84;
        let size = side ? Math.max(76, Math.min(124, wh - bot - (gr && gr.height > 0 ? gr.top : 52))) : Math.max(84, Math.min(124, wh - bot - top));
        // (phones: the HUD is drawn at 85 % times Settings > Arayüz Boyutu, the stick follows both)
        if (wh < 600) { const uk = Math.max(0.7, Math.min(1, Number(this.app.ui?.settings?.uiScale) || 1)); size = Math.max(60, Math.min(150, Math.round(size * 0.88 * uk))); }
        // and never wider than the left column: the rail stands right of the minimap
        const rl = document.querySelector('.hud .m-rail')?.getBoundingClientRect();
        if (rl && rl.width > 0 && rl.left > 40) size = Math.max(48, Math.min(size, Math.floor(rl.left) - 16));
        const key = bot * 1000 + size + (side ? 1e7 : 0);
        if (key !== this._stickKey) {
          this._stickKey = key;
          const s = this.modeBtn.style; s.bottom = bot + 'px'; s.width = s.height = size + 'px';
          const de = document.documentElement;
          de.classList.toggle('m-stick-side', side);
          de.style.setProperty('--m-stick-w', size + 'px');
        }
      }
      this._flingTick();
      return;
    }
    const tool = !!(this.placing || this.targeting || this.flareArmed);
    const on = !!(this.touchMode && this.active && (tool || (this.app.selection && this.app.selection.length)));
    if (on !== this._dropOn) { this._dropOn = on; this.dropBtn.style.display = on ? 'block' : 'none'; }
    if (on && tool !== this._dropTool) {
      this._dropTool = tool;
      this.dropBtn.textContent = tool ? tr('İptal') : tr('Bırak');
      this.dropBtn.classList.toggle('cancel', tool);
    }
    const m = !!(this.touchMode && this.active);
    if (m !== this._modeOn) { this._modeOn = m; this.modeBtn.style.display = m ? 'block' : 'none'; }
    if (m) {
      // Place the touch stick above the bottom-left HUD block (minimap + resources) so it never covers the minimap on tablets
      const bl = typeof document !== 'undefined' ? document.querySelector('.hudbl') : null;
      const br = bl && typeof bl.getBoundingClientRect === 'function' ? bl.getBoundingClientRect() : null;
      const wh = typeof window !== 'undefined' ? window.innerHeight : 0;
      const raw = br && br.height > 0 && wh > 0 ? Math.ceil(wh - br.top) + 14 : 165;
      const bot = Math.max(165, wh > 0 ? Math.min(raw, Math.max(165, wh - 130)) : raw);
      if (bot !== this._stickBot) { this._stickBot = bot; this.modeBtn.style.bottom = bot + 'px'; }
    }
  }
  // mobile one-finger pan: the ground follows the finger (the world size of a screen pixel is measured at the view
  // centre each move, so it holds at every zoom and tilt); the finger's speed is kept for the release glide
  _grabPan(dx, dy, T) {
    const r = this.app.renderer, cam = r.cam;
    const fb = Math.max(10, cam.dist) * TP_PAN * 0.9;
    let kx = 0, kz = 0;
    try {
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2, h = 40, g0 = r.screenToGround(cx, cy);
      if (g0) {
        const side = (p) => (p ? Math.hypot(p.x - g0.x, p.z - g0.z) / h : 0);   // (the larger half: a map edge clamps the other)
        kx = Math.max(side(r.screenToGround(cx - h, cy)), side(r.screenToGround(cx + h, cy)));
        kz = Math.max(side(r.screenToGround(cx, cy - h)), side(r.screenToGround(cx, cy + h)));
      }
    } catch (err) { /* ignore */ }
    if (!(kx > 0) || kx > fb * 4) kx = fb;
    if (!(kz > 0) || kz > kx * 6) kz = kx;
    const tx0 = cam.tx, tz0 = cam.tz;
    this.pan(-dx * kx, dy * kz, 1, false);
    const now = performance.now(), dt = Math.max(4, now - (T.pt || now - 16)) / 1000;
    const vx = (cam.tx - tx0) / dt, vz = (cam.tz - tz0) / dt, fresh = T.pt && now - T.pt < 100;
    T.vx = fresh ? T.vx * 0.5 + vx * 0.5 : vx; T.vz = fresh ? T.vz * 0.5 + vz * 0.5 : vz;
    T.pt = now;
  }
  // a pan released while the finger still moved glides on and slows down (touchTick moves it)
  _startFling(T) {
    const now = performance.now(), pt = T.pt; T.pt = 0;
    if (!pt || now - pt > 80) return;
    let vx = T.vx || 0, vz = T.vz || 0;
    const sp = Math.hypot(vx, vz), max = Math.max(10, this.app.renderer.cam.dist) * 3;
    if (sp < 1.5) return;
    if (sp > max) { vx *= max / sp; vz *= max / sp; }
    this._fling = { vx, vz, t: now };
  }
  _flingTick() {
    const f = this._fling;
    if (!f) return;
    if (!this.active) { this._fling = null; return; }
    const now = performance.now(), dt = Math.min(0.05, (now - f.t) / 1000); f.t = now;
    const cam = this.app.renderer.cam, N = this.game.map.size;
    cam.tx = Math.max(0, Math.min(N, cam.tx + f.vx * dt));
    cam.tz = Math.max(0, Math.min(N, cam.tz + f.vz * dt));
    const k = Math.exp(-dt * 5); f.vx *= k; f.vz *= k;
    if (Math.hypot(f.vx, f.vz) < 0.4) this._fling = null;
  }
  // move the camera target by (mx right, mz forward) * sp on the ground, clamped to the map
  // foreshorten: scale forward/back (mz) by 1/sin(pitch) so up/down screen speed matches left/right
  pan(mx, mz, sp, foreshorten = true) {
    const r = this.app.renderer, cam = r.cam;
    // derive ground-plane basis from the actual camera matrix (independent of yaw convention)
    const el = r.camera.matrixWorld.elements;
    let rx = el[0], rz = el[2];
    let fx = -el[8], fz = -el[10];
    if (Math.hypot(fx, fz) < 0.05) { fx = el[4]; fz = el[6]; }
    let l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
    const sy = Math.abs(el[9]);
    const fy = foreshorten && sy > 0 ? Math.min(1.7, Math.max(1, 1 / sy)) : 1;
    cam.tx += (rx * mx + fx * mz * fy) * sp;
    cam.tz += (rz * mx + fz * mz * fy) * sp;
    const N = this.game.map.size;
    cam.tx = Math.max(0, Math.min(N, cam.tx));
    cam.tz = Math.max(0, Math.min(N, cam.tz));
  }
}
