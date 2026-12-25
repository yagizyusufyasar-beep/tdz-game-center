// Aevum - brings the picture back when the graphics context is lost (owner 2026-12-22: "bellek doluyor, ekran kartı
// doluyor ... beyaz ekrana düşüyor"). Measured in Chrome: a first loss is restored by the browser within about a second.
// When the graphics process dies again shortly after, the browser blocks WebGL for this site for about 2 minutes, never
// restores the old canvas and shows it plain white; location.reload() does not end the block, the browser's own reload
// (F5) does. So: hold a
// single-player match, save it, cover the white canvas, and ask again every few seconds until a new canvas gets a
// context; the renderer then moves to that canvas (Renderer.revive) and the match goes on where it stood.
export const SIGN_MS = 1200;    // a loss the browser repairs at once shows nothing
export const WAIT_MS = 2500;    // from here on the browser is not going to repair it: save, start asking
export const RETRY_MS = 3000;

export class GLGuard {
  // hooks: {lost() -> is the current context lost?, revive() -> got a new one?, hold(on), sign(on), save()}; later(fn, ms) and now() for tests
  constructor(hooks, later = (f, ms) => setTimeout(f, ms), now = () => performance.now()) {
    this.h = hooks; this.later = later; this.now = now; this.t0 = -1; this.signed = false; this.saved = false; this.gen = 0;
  }
  get waiting() { return this.t0 >= 0; }
  _do(name, ...a) { try { return this.h[name] && this.h[name](...a); } catch (err) { console.warn('[gl]', name, err); return undefined; } }
  onLost() {
    if (this.waiting) return;
    this.t0 = this.now(); this.signed = this.saved = false;
    this._do('hold', true);
    this._next(SIGN_MS);
  }
  onBack() {
    if (!this.waiting) return;
    this.t0 = -1; this.gen++;
    if (this.signed) this._do('sign', false);
    this._do('hold', false);
  }
  _next(ms) { const g = this.gen; this.later(() => { if (g === this.gen && this.waiting) this._step(); }, ms); }
  _step() {
    if (this._do('lost') === false) { this.onBack(); return; }
    const t = this.now() - this.t0;
    if (!this.signed) { this.signed = true; this._do('sign', true); }
    if (t < WAIT_MS) { this._next(WAIT_MS - t); return; }
    if (!this.saved) { this.saved = true; this._do('save'); }
    if (this._do('revive') === true) { this.onBack(); return; }
    this._next(RETRY_MS);
  }
}

// does this browser give a WebGL context right now? (the probe's own context is let go at once)
export function glAvailable() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl || gl.isContextLost()) return false;
    const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    return true;
  } catch { return false; }
}
