import { clamp } from './Utils.js';
import { settings } from './Settings.js';
import { resolveKey } from './Keymap.js';
// Keyboard/mouse/gamepad state. Pointer lock is the primary mouse look. Where the browser refuses the lock
// (sandboxed frames, embedded previews) or the player picked free look, the cursor is hidden and mouse look falls
// back to relative movement plus edge turning when the pointer reaches the side of the window.
// Gamepad layout: left stick move (push far to sprint), right stick look, RT attack, LT aim, A jump, B crouch,
// X interact, Y pack, LB view, RB whistle, L3/R3 reload/rotate, Back map, Start pause, d-pad up/down hotbar.
const PAD_BUTTONS = { 0: 'Space', 1: 'KeyC', 2: 'KeyE', 3: 'KeyF', 4: 'KeyV', 5: 'KeyT', 8: 'KeyM', 9: 'Escape', 11: 'KeyR', 12: 'PadPrev', 13: 'PadNext' };
const PAD_MOUSE = { 6: 2, 7: 0 };
export class InputManager {
  constructor(el) {
    this.el = el; this.keys = new Set(); this.pressed = new Set(); this.released = new Set(); this.mouse = [false, false, false]; this.mousePressed = [false, false, false]; this.mouseReleased = [false, false, false];
    this.dx = 0; this.dy = 0; this.wheel = 0; this.enabled = false; this.locked = false; this.lockFailed = false; this.fails = 0; this.hasPromise = false; this.releasing = false; this.nx = 0; this.ny = 0; this.onUnlock = null;
    this.padKeys = new Set(); this.padHeld = {}; this.padDX = 0; this.padDY = 0;
    const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '');
    addEventListener('keydown', e => { if (typing(e)) return; const c = resolveKey(e.code, settings.keys); if (!c) return; if (['Tab', 'Space', 'F1', 'F3', 'F5', 'F9', 'Slash', 'AltLeft'].includes(c)) e.preventDefault(); if (!e.repeat) { this.keys.add(c); this.pressed.add(c); this.onKey?.(c, e); } });
    addEventListener('keyup', e => { const c = resolveKey(e.code, settings.keys); if (c) { this.keys.delete(c); this.released.add(c); } });
    addEventListener('blur', () => { this.keys.clear(); this.padKeys.clear(); this.padHeld = {}; this.mouse.fill(false); this.nx = this.ny = 0; });
    el.addEventListener('mousedown', e => { if (!this.enabled) return; if (!this.locked && !this.lockFailed) { this.requestLock(); return; } this.mouse[e.button] = true; this.mousePressed[e.button] = true; });
    addEventListener('mouseup', e => { if (this.mouse[e.button]) this.mouseReleased[e.button] = true; this.mouse[e.button] = false; });
    addEventListener('mousemove', e => { this.nx = e.clientX / innerWidth * 2 - 1; this.ny = e.clientY / innerHeight * 2 - 1; if (!this.enabled || !(this.locked || this.lockFailed)) return; if (Math.abs(e.movementX) < 400) this.dx += e.movementX; if (Math.abs(e.movementY) < 400) this.dy += e.movementY; });
    addEventListener('wheel', e => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    el.addEventListener('contextmenu', e => e.preventDefault());
    document.documentElement.addEventListener('mouseleave', () => { this.nx = this.ny = 0; });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (this.locked) this.fails = 0; else if (was) { if (this.releasing) { if (this.enabled) this.requestLock(); } else if (this.enabled) this.onUnlock?.(); } this.releasing = false; this.syncCursor(); });
    document.addEventListener('pointerlockerror', () => { if (!this.hasPromise) this.failed(); });
  }
  // Hides the cursor while the cursorless look is steering the camera, so the pointer never visibly wanders over the game.
  syncCursor() { document.body.classList.toggle('mouse-look', this.enabled && !this.locked && this.lockFailed); }
  // A refusal right after Esc or from an automatic request is normal; the next click retries. Browsers that can
  // never grant pointer lock (embedded or sandboxed pages) say so with WrongDocumentError / NotSupportedError, or
  // keep refusing; only then do we switch to the cursorless fallback look.
  failed(e) { this.fails++; if (e?.name === 'WrongDocumentError' || e?.name === 'NotSupportedError' || this.fails >= 4) { this.lockFailed = true; this.syncCursor(); } }
  requestLock() {
    if (this.lockFailed || this.locked || settings.mouseLook === 'free') return;
    if (!this.el.requestPointerLock) { this.lockFailed = true; this.syncCursor(); return; }
    try { const p = this.el.requestPointerLock(); if (p?.catch) { this.hasPromise = true; p.catch(e => { if (e.name !== 'InvalidStateError') this.failed(e); }); } } catch (e) { this.failed(e); }
  }
  setEnabled(v) {
    this.enabled = v;
    if (v) { this.fails = 0; this.lockFailed = settings.mouseLook === 'free'; this.requestLock(); }
    else { this.mouse.fill(false); this.keys.clear(); this.padKeys.clear(); this.nx = this.ny = 0; if (document.pointerLockElement) { this.releasing = true; document.exitPointerLock(); } }
    this.syncCursor();
  }
  // Translates a connected gamepad into the same logical keys, mouse buttons and look deltas the rest of the game reads.
  pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : null; let gp = null; if (pads) for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { if (this.padKeys.size) for (const k of [...this.padKeys]) { this.padKeys.delete(k); this.released.add(k); } return; }
    const b = gp.buttons, ax = gp.axes, btn = i => !!(b[i] && (b[i].pressed || b[i].value > .5)), dz = .18;
    const lx = Math.abs(ax[0] || 0) > dz ? ax[0] : 0, ly = Math.abs(ax[1] || 0) > dz ? ax[1] : 0;
    const move = { KeyA: lx < -.35 || btn(14), KeyD: lx > .35 || btn(15), KeyW: ly < -.35, KeyS: ly > .35, ShiftLeft: Math.hypot(lx, ly) > .92 };
    for (const k in move) { const on = this.enabled && move[k], was = this.padKeys.has(k); if (on && !was) { this.padKeys.add(k); this.pressed.add(k); } else if (!on && was) { this.padKeys.delete(k); this.released.add(k); } }
    for (const i in PAD_BUTTONS) {
      const on = btn(+i), was = !!this.padHeld[i]; if (on === was) continue; this.padHeld[i] = on; const c = PAD_BUTTONS[i];
      if (on) {
        if (this.enabled) { this.pressed.add(c); this.padKeys.add(c); }
        else if (i === '0') { const el = document.querySelector('.modal .btn.pri, #death .btn.pri, #menu nav button'); if (el) el.click(); }
        this.onKey?.(c, null);
      } else { this.padKeys.delete(c); this.released.add(c); }
    }
    for (const i in PAD_MOUSE) {
      const on = this.enabled && btn(+i), was = !!this.padHeld['m' + i]; if (on === was) continue; this.padHeld['m' + i] = on; const m = PAD_MOUSE[i];
      if (on) { this.mouse[m] = true; this.mousePressed[m] = true; } else { if (this.mouse[m]) this.mouseReleased[m] = true; this.mouse[m] = false; }
    }
    const rx = Math.abs(ax[2] || 0) > dz ? ax[2] : 0, ry = Math.abs(ax[3] || 0) > dz ? ax[3] : 0;
    if (this.enabled) { this.padDX += rx * 1500 * dt; this.padDY += ry * 950 * dt; }
  }
  down(c) { return this.keys.has(c) || this.padKeys.has(c); }
  hit(c) { return this.pressed.has(c); }
  up(c) { return this.released.has(c); }
  axis() { return { x: (this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0), y: (this.down('KeyW') ? 1 : 0) - (this.down('KeyS') ? 1 : 0) }; }
  look(dt) {
    this.pollGamepad(dt);
    let x = this.dx + this.padDX, y = this.dy + this.padDY; this.dx = this.dy = this.padDX = this.padDY = 0;
    if (this.enabled && !this.locked && this.lockFailed) { const e = .82; if (Math.abs(this.nx) > e) x += Math.sign(this.nx) * (Math.abs(this.nx) - e) / (1 - e) * 900 * dt; if (Math.abs(this.ny) > e) y += Math.sign(this.ny) * (Math.abs(this.ny) - e) / (1 - e) * 500 * dt; }
    const s = .0022 * settings.sensitivity; return { x: clamp(x * s, -1, 1), y: clamp(y * s * (settings.invertY ? -1 : 1), -1, 1) };
  }
  endFrame() { this.pressed.clear(); this.released.clear(); this.mousePressed.fill(false); this.mouseReleased.fill(false); this.wheel = 0; }
}
