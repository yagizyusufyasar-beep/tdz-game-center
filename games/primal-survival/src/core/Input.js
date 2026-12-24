// Keyboard, mouse and pointer-lock input. Tracks held keys, edge presses, look deltas and wheel.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.buttons = new Set();
    this.buttonsPressed = new Set();
    this.buttonsReleased = new Set();
    this.mdx = 0; this.mdy = 0;
    this.wheel = 0;
    this.pointerLocked = false;
    this.sensitivity = 0.0022;
    this.invertY = false;
    this.enabled = true;
    this.onLockChange = null;
    this.onKeyDownHook = null;
    this.onKeyUpHook = null;
    this.ignoreNextUnlock = false;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'F5') { e.preventDefault(); if (this.onKeyDownHook) this.onKeyDownHook(e); return; }
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F1'].includes(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
      if (e.repeat) { if (this.onKeyDownHook) this.onKeyDownHook(e, true); return; }
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (this.onKeyDownHook) this.onKeyDownHook(e, false);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.released.add(e.code);
      if (this.onKeyUpHook) this.onKeyUpHook(e);
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.buttons.add(e.button);
      this.buttonsPressed.add(e.button);
      if (e.button === 0 && !this.pointerLocked && this.wantLock) this.requestLock();
    });
    window.addEventListener('mouseup', (e) => {
      this.buttons.delete(e.button);
      this.buttonsReleased.add(e.button);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.pointerLocked) {
        this.mdx += e.movementX || 0;
        this.mdy += e.movementY || 0;
      }
    });
    this.canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      const was = this.pointerLocked;
      this.pointerLocked = locked;
      if (!locked && was) {
        if (this.ignoreNextUnlock) { this.ignoreNextUnlock = false; }
        else if (this.onLockChange) this.onLockChange(false);
      } else if (locked && !was) {
        this.ignoreNextUnlock = false;
        if (this.onLockChange) this.onLockChange(true);
      }
    });
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (_) { /* ignore */ }
  }
  releaseLock() {
    if (document.pointerLockElement === this.canvas) {
      this.ignoreNextUnlock = true;
      document.exitPointerLock();
    }
  }
  get lockAvailable() { return 'requestPointerLock' in this.canvas; }

  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  mouseDown(btn = 0) { return this.buttons.has(btn); }
  mouseHit(btn = 0) { return this.buttonsPressed.has(btn); }
  mouseUp(btn = 0) { return this.buttonsReleased.has(btn); }
  consumeLook() {
    const out = { dx: this.mdx * this.sensitivity, dy: this.mdy * this.sensitivity * (this.invertY ? -1 : 1) };
    this.mdx = 0; this.mdy = 0;
    return out;
  }
  endFrame() {
    this.pressed.clear(); this.released.clear();
    this.buttonsPressed.clear(); this.buttonsReleased.clear();
    this.wheel = 0;
  }
  clearAll() {
    this.keys.clear(); this.pressed.clear(); this.buttons.clear(); this.buttonsPressed.clear();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
  }
}
