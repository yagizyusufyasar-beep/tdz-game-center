/**
 * Klavye, fare, tekerlek ve Pointer Lock yönetimi.
 *
 * Pointer Lock kullanılamazsa (bazı tarayıcılar / ortamlar) otomatik olarak
 * "fallback" moduna geçer: fare imleci gizlenir ve fare hareketiyle kamera
 * yine kontrol edilir. Böylece oyun her ortamda oynanabilir kalır.
 */

const ACTION_CODES = {
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
  pause: ['Escape'],
  cameraReset: ['KeyR'],
  openPC: ['KeyP'],
  openStore: ['KeyB'],
};

const KEY_TO_ACTION = {};
for (const [action, codes] of Object.entries(ACTION_CODES)) {
  for (const code of codes) KEY_TO_ACTION[code] = action;
}

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.pointerLockSupported = typeof canvas.requestPointerLock === 'function';

    this.codesDown = new Set();
    this.pressed = new Set();

    this.locked = false;
    this.fallbackMode = false;

    this.lookDelta = { x: 0, y: 0 };
    this.wheelDelta = 0;

    this.lastFallbackX = null;
    this.lastFallbackY = null;

    // Game tarafından atanır
    this.onLockChange = null;
    this.onLockError = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onPointerLockError = this._onPointerLockError.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onMouseLeave = this._onMouseLeave.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    document.addEventListener('pointerlockerror', this._onPointerLockError);
    window.addEventListener('blur', this._onBlur);
    canvas.addEventListener('mousedown', this._onMouseDown);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this._onContextMenu);
    canvas.addEventListener('mouseleave', this._onMouseLeave);
  }

  /* ---------------------------------------------------------------- */
  /* Durum sorguları                                                  */
  /* ---------------------------------------------------------------- */

  isDown(action) {
    const codes = ACTION_CODES[action];
    if (!codes) return false;
    for (const code of codes) {
      if (this.codesDown.has(code)) return true;
    }
    return false;
  }

  wasPressed(action) {
    return this.pressed.has(action);
  }

  consumeLook() {
    const dx = this.lookDelta.x;
    const dy = this.lookDelta.y;
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    return { x: dx, y: dy };
  }

  consumeWheel() {
    const delta = this.wheelDelta;
    this.wheelDelta = 0;
    return delta;
  }

  endFrame() {
    this.pressed.clear();
    // Fallback modunda her karede biriken küçük hareketleri sınırla
  }

  clearKeys() {
    this.codesDown.clear();
    this.pressed.clear();
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    this.wheelDelta = 0;
  }

  /* ---------------------------------------------------------------- */
  /* Pointer Lock                                                     */
  /* ---------------------------------------------------------------- */

  async requestPointerLock() {
    if (!this.pointerLockSupported) return false;
    if (document.pointerLockElement === this.canvas) {
      this.locked = true;
      return true;
    }
    try {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.then === 'function') {
        await result;
      }
      // Bazı tarayıcılarda kilit durumu promise çözüldükten hemen sonra güncellenir
      if (document.pointerLockElement === this.canvas) {
        this.locked = true;
        return true;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 40));
      return document.pointerLockElement === this.canvas;
    } catch (error) {
      return false;
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (error) {
        // yoksay
      }
    }
    this.locked = false;
  }

  setFallback(enabled) {
    this.fallbackMode = Boolean(enabled) && !this.locked;
    document.body.classList.toggle('fallback-look', this.fallbackMode);
    this.lastFallbackX = null;
    this.lastFallbackY = null;
  }

  /* ---------------------------------------------------------------- */
  /* Olay işleyicileri                                                */
  /* ---------------------------------------------------------------- */

  _onKeyDown(event) {
    if (isTextInput(event.target)) return;
    const action = KEY_TO_ACTION[event.code];
    if (!action) return;

    if ((this.locked || this.fallbackMode) && PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }

    if (event.repeat) return;

    this.codesDown.add(event.code);
    this.pressed.add(action);
  }

  _onKeyUp(event) {
    this.codesDown.delete(event.code);
  }

  _onMouseMove(event) {
    if (this.locked) {
      const dx = clamp(event.movementX || 0, -180, 180);
      const dy = clamp(event.movementY || 0, -180, 180);
      this.lookDelta.x += dx;
      this.lookDelta.y += dy;
      return;
    }
    if (this.fallbackMode) {
      if (this.lastFallbackX === null || this.lastFallbackY === null) {
        this.lastFallbackX = event.clientX;
        this.lastFallbackY = event.clientY;
        return;
      }
      const dx = clamp(event.clientX - this.lastFallbackX, -160, 160);
      const dy = clamp(event.clientY - this.lastFallbackY, -160, 160);
      this.lastFallbackX = event.clientX;
      this.lastFallbackY = event.clientY;
      this.lookDelta.x += dx;
      this.lookDelta.y += dy;
    }
  }

  _onMouseDown(event) {
    // Fallback modunda tıklama, Pointer Lock'ı yeniden denemek için kullanılır
    if (this.fallbackMode && event.button === 0) {
      this.requestPointerLock().then((ok) => {
        if (ok) this.setFallback(false);
      });
    }
  }

  _onWheel(event) {
    if (this.locked || this.fallbackMode) {
      event.preventDefault();
      this.wheelDelta += clamp(event.deltaY, -240, 240);
    }
  }

  _onPointerLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    this.locked = locked;
    if (locked) {
      this.fallbackMode = false;
      document.body.classList.remove('fallback-look');
      this.lastFallbackX = null;
      this.lastFallbackY = null;
    }
    if (typeof this.onLockChange === 'function') {
      this.onLockChange(locked);
    }
  }

  _onPointerLockError() {
    this.locked = false;
    if (typeof this.onLockError === 'function') {
      this.onLockError();
    }
  }

  _onBlur() {
    this.codesDown.clear();
  }

  _onContextMenu(event) {
    event.preventDefault();
  }

  _onMouseLeave() {
    this.lastFallbackX = null;
    this.lastFallbackY = null;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    document.removeEventListener('pointerlockerror', this._onPointerLockError);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    this.canvas.removeEventListener('mouseleave', this._onMouseLeave);
    document.body.classList.remove('fallback-look');
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isTextInput(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}
