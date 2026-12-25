// Keyboard, mouse and wheel input with edge-triggered "pressed" queries.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.justPressed = new Set();
    this.mouseDX = 0; this.mouseDY = 0;
    this.wheel = 0;
    this.pointerLocked = false;
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (!t || t.tagName !== 'BUTTON') e.preventDefault();
      }
      if (e.repeat) return;
      if (!this.down.has(e.code)) this.justPressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => { this.down.clear(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.down.clear(); });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas) {
        this.mouseDX += e.movementX || 0;
        this.mouseDY += e.movementY || 0;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.enabled && !this.pointerLocked && this.wantPointerLock) this.requestPointerLock();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.wantPointerLock = false;
  }

  requestPointerLock() {
    try { if (this.canvas.requestPointerLock) this.canvas.requestPointerLock(); } catch (e) { /* ignore */ }
  }
  exitPointerLock() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  }

  isDown(code) { return this.down.has(code); }
  pressed(code) { return this.justPressed.has(code); }
  consume(code) {
    if (this.justPressed.has(code)) { this.justPressed.delete(code); return true; }
    return false;
  }
  get shiftDown() { return this.down.has('ShiftLeft') || this.down.has('ShiftRight'); }

  /** Call once at the end of every rendered frame. */
  endFrame() {
    this.justPressed.clear();
    this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
  }

  clearPressed() { this.justPressed.clear(); }
}
