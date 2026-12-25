// Aevum - automatic sharpness: how many pixels the map is drawn with (the render pixel ratio), judged from frame times.
// (owner 2026-12-22: an iMac with an M1 and a 4480x2520 screen stayed at 43-46 frames a second for ever: the old rule
// was content below 24 ms a frame.) Pure logic, no DOM and no three.js: test/sharpness-test.mjs runs it on simulated machines.
//
// Goal: a steady 60 frames a second at the sharpest picture that allows it.
// - Frames are judged in windows of half a second; a lone hitch is left out, a long gap (hidden tab, loading) starts over.
// - Too slow for two windows: one jump to the estimated ratio (a frame costs a fixed part plus its pixels), then a check
//   that measures the real slope and corrects once or twice. Few resizes: each one builds the canvas buffers anew.
// - Fewer pixels did not help (the processor, or a browser that holds 30 frames a second): back to the sharper picture, and
//   that frame time counts as this machine's floor until frames get faster than it.
// - Back up in small steps when frames are fast; a step that was too much is taken back after half a second and the next
//   try waits twice as long. So the picture never flips to and fro, and no low value, remembered or not, is final.
// - The settled value is remembered per screen size and quality; a match or page load starts there.

export const WINDOW = 500;       // ms of frames per judgement
const MIN_FRAMES = 10;
const AIM = 15.6;                // ms a frame is meant to cost: a little under a 60 Hz screen's 16.7
const GOOD = 17.6, SLOW = 17.8;  // ms: 57 and 56 frames a second
const CLEAN = 16.85;             // ms: what a step up has to hold over three seconds (two late frames), or what it was before
const FIXED = 8;                 // ms: a first guess of the part of a frame that has nothing to do with pixels
const DEEP = 24;                 // ms: only frames slower than this may go below the soft floor
const WAIT = 12000, WAIT_MAX = 120000, NEXT = 5000;         // ms until the first try upwards, the longest wait, the next step after a good one
const RETRY = 30000, RETRY_MAX = 300000;                    // ms until fewer pixels are tried again after they did not help
const STEP = 0.15;
const HARD = 0.75;               // never below this ratio
export const SHARP_KEY = 'aevum.sharp';

const q = (x) => Math.round(x * 20) / 20;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// the remembered ratios: {key: ratio}, at most 8, in localStorage when there is one
export function sharpMemory(ls) {
  let all = {};
  try { const o = JSON.parse(ls.getItem(SHARP_KEY)); if (o && typeof o === 'object' && !Array.isArray(o)) all = o; } catch { all = {}; }
  return {
    get(k) { const v = all[k]; return typeof v === 'number' && v > 0 && v < 4 ? v : null; },
    set(k, v) {   // (null: full sharpness, nothing to remember)
      if (v == null ? !(k in all) : all[k] === v) return;
      delete all[k]; if (v != null) all[k] = v;
      const ks = Object.keys(all); while (ks.length > 8) delete all[ks.shift()];
      try { ls.setItem(SHARP_KEY, JSON.stringify(all)); } catch { /* this visit only */ }
    },
  };
}

export class Sharpness {
  constructor(memory = null) {
    this.mem = memory || sharpMemory(null);
    this.pr = this.max = 1; this.min = this.soft = HARD; this.key = '';
    this.floorMs = 0;        // frames cannot get faster than this, whatever the pixels (0: not known)
    this._reset(0);
    this.wait = WAIT; this.retry = RETRY; this.testAt = 0; this.testMs = 0; this.downAt = -1e9;
  }
  _reset(now) { this._clear(); this.chk = null; this.slowN = 0; this.slowMs = 0; this.fastN = 0; this.still = 0; this.up = null; this.step = STEP; this.gpu0 = 0; this.base = 0; this.upAt = now + (this.wait || WAIT); this.upFrom = now; }
  _clear() { this.f = []; this.sum = 0; }

  // the screen the map is on: css size, device pixel ratio, low quality. Returns the ratio to draw with.
  screen(w, h, dpr, low, now) {
    const max = low ? 1 : Math.min(dpr || 1, 2), key = `${Math.round(w / 100)}x${Math.round(h / 100)}@${Math.round(max * 100) / 100}${low ? 'low' : ''}`;
    const area = Math.max(1, w * h), first = !this.key, sameQ = low === this.low, oldMax = this.max, oldArea = this.area;
    if (key === this.key) { this.area = area; return this.pr; }
    this.key = key; this.area = area; this.low = low; this.max = max; this.min = Math.min(max, HARD); this.soft = clamp(max * 0.6, this.min, Math.min(max, 1));
    const m = this.mem.get(key);
    if (m != null) this.pr = clamp(m, this.min, max);
    else if (first || !sameQ || this.pr >= oldMax - 0.01) this.pr = max;
    else this.pr = clamp(q(this.pr * Math.sqrt(oldArea / area)), this.soft, max);   // (the same number of pixels as before)
    this._reset(now); this.until = now + 500;
    return this.pr;
  }
  // a new world is being shown: its first seconds are loading, not a measure
  begin(now, ms = 1500) { if (now >= this.testAt) this.floorMs = 0; this._clear(); this.slowN = 0; this.until = Math.max(this.until || 0, now + ms); this.wait = Math.min(this.wait, WAIT * 2); this.upAt = Math.min(this.upAt, now + this.wait); }
  // the ratio was set from outside: go on from there
  adopt(pr, now) { this.pr = pr; this.wait = WAIT; this.retry = RETRY; this.testAt = 0; this.floorMs = 0; this._reset(now); }

  // one drawn frame, `ft` ms after the one before; gpuMs: the graphics card's own time per frame if it is known.
  // Returns the ratio to draw with from now on.
  frame(now, ft, gpuMs = 0) {
    if (!(ft > 0) || this.max - this.min < 0.04) return this.pr;
    if (ft > 250) { this._clear(); this.slowN = 0; this.until = now + 300; return this.pr; }
    if (now < this.until) return this.pr;
    this.f.push(ft); this.sum += ft;
    if (this.sum < WINDOW || this.f.length < MIN_FRAMES) return this.pr;
    const s = this.f.slice().sort((a, b) => a - b), lim = s[s.length >> 1] * 3; let n = 0, t = 0;
    for (const x of s) if (x <= lim) { t += x; n++; }
    this._clear();
    this._judge(now, t / n, gpuMs || 0);
    return this.pr;
  }

  _set(pr, now, chk) { this.pr = pr; this.chk = chk; this.slowN = 0; this.slowMs = 0; this.still = 0; this.until = now + 150; }
  _up(now) { this.upFrom = now; this.upAt = now + this.wait; this.step = STEP; }
  _longer() { this.wait = Math.min(WAIT_MAX, this.wait * 2); }

  _tooMuch(now, c) {   // (then a smaller step, then the usual one again)
    const small = this.pr - c.pr > 0.06; this._longer(); this._set(c.pr, now, null); this._up(now); if (small) this.step = 0.05;
  }

  _judge(now, t, gpu) {
    if (this.floorMs && t < this.floorMs * 0.94) { if (++this.fastN >= 2) this.floorMs = 0; } else this.fastN = 0;
    const fl = this.floorMs, good = Math.max(GOOD, fl * 1.06), slow = Math.max(SLOW, fl * 1.15), c = this.chk;
    if (c && c.kind === 'up') {
      if (t > good) { this._tooMuch(now, c); return; }
      c.ms += t; if (++c.n < 6) return;
      if (c.ms / c.n > Math.max(CLEAN, c.base + 0.1, fl * 1.04)) { this._tooMuch(now, c); return; }
      this.chk = null; this.up = { at: now, pr: c.pr }; this.step = Math.min(0.6, this.step * 2); this.upFrom = now; this.upAt = now + NEXT; this.gpu0 = 0;
      if (now - this.downAt > 90000) this.wait = WAIT;
      return;
    }
    if (c && c.kind === 'back') {   // the sharper picture again: is it really no slower?
      if (t > c.low * 1.12 && t > good) { this._set(c.lowPr, now, { kind: 'down', pr: this.pr, t, seen: true }); return; }
      this.chk = null; this.floorMs = Math.min(t, c.low); this.testAt = now + this.retry; this.testMs = t; this.retry = Math.min(RETRY_MAX, this.retry * 2);
      this._up(now); this.step = 0.6; if (this.pr < this.max) this.upAt = now + 1000;
      return;
    }
    if (c) {   // after a step down
      if (t <= good) { this.chk = null; this.gpu0 = 0; this.retry = RETRY; this._up(now); return; }
      const aim = Math.max(AIM, fl * 0.97), p2 = this.pr * this.pr;
      // what the step should have won if pixels are what holds this machine back
      const want = Math.min(c.t - aim, (c.t - Math.min(FIXED, c.t * 0.3)) * (1 - p2 / (c.pr * c.pr)));
      if (c.t - t < want * 0.3 && want > c.t * 0.08 && !c.seen) { this._set(c.pr, now, { kind: 'back', low: t, lowPr: this.pr }); return; }
      const slope = Math.max(0, (c.t - t) / (c.pr * c.pr - p2)), fixed = t - slope * p2;
      const at = (pr) => fixed + slope * pr * pr;
      const least = at(this.soft) > DEEP ? this.min : this.soft;
      const to = slope > 0 && fixed < aim ? clamp(q(Math.sqrt((aim - fixed) / slope)), least, this.pr) : least;
      if (to < this.pr - 0.04 && at(to) < t * 0.95) { this._set(to, now, { kind: 'down', pr: this.pr, t }); return; }
      this._bottom(now, t);
      return;
    }
    if (t > slow) {
      this.still = 0; this.slowN++; this.slowMs += t;
      if (this.slowN < (t > slow * 1.2 ? 2 : 4)) return;
      const ms = this.slowMs / this.slowN; this.slowN = 0; this.slowMs = 0;
      if (this.up && now - this.up.at < 15000 && this.up.pr < this.pr && ms < slow * 1.2) {   // (the last step up was too much after all)
        const pr = this.up.pr; this.up = null; this._longer(); this._set(pr, now, { kind: 'down', pr: this.pr, t: ms }); return;
      }
      const least = this.pr > this.soft + 0.03 ? this.soft : ms > DEEP ? this.min : this.soft;
      if (this.pr <= least + 0.03) { this._bottom(now, ms); return; }
      if (now < this.testAt && ms < this.testMs * 1.4) return;
      if (now - this.downAt < 90000) this._longer(); else this.wait = WAIT;
      this.downAt = now; this.up = null;
      const aim = Math.max(AIM, fl * 0.97), fixed = Math.min(FIXED, ms * 0.3), px = this.pr * this.pr * (aim - fixed) / (ms - fixed);
      this._set(clamp(Math.min(q(Math.sqrt(px)), q(this.pr - 0.1)), least, this.pr), now, { kind: 'down', pr: this.pr, t: ms });
      return;
    }
    this.slowN = 0; this.slowMs = 0;
    this.still++; this.base = this.still === 1 ? t : this.base * 0.8 + t * 0.2;
    if (this.still === 2 && gpu) this.gpu0 = gpu;
    if (this.still === 8) this.mem.set(this.key, this.pr >= this.max - 0.01 ? null : this.pr);
    if (t > good || this.pr >= this.max - 0.01) return;
    // (the graphics card has clearly less to do than when this ratio was settled, say a battle is over: no need to wait longer)
    const due = this.gpu0 && gpu && gpu < this.gpu0 * 0.7 ? Math.min(this.upAt, this.upFrom + WAIT) : this.upAt;
    if (now < due) return;
    let to = q(this.pr + this.step);
    // The card's own timer, where the browser has one, tells how far up it can go: straight there, and no try that is sure
    // to be too much. (A time longer than the frame itself is no measure; and at the longest wait it is tried all the same.)
    if (gpu > 1 && gpu < t) {
      const lim = this.pr * Math.sqrt(Math.max(AIM, fl * 0.97) / gpu);
      if (lim < this.pr + 0.05) { if (now - this.upFrom < WAIT_MAX) return; } else if (this.step > 0.05) to = Math.floor(lim * 20) / 20;
    }
    if (to > this.max - 0.08) to = this.max;
    this._set(to, now, { kind: 'up', pr: this.pr, n: 0, ms: 0, base: this.base });
  }
  // nothing lower helps: this is as fast as it gets here
  _bottom(now, t) { this.chk = null; this.floorMs = t; this._up(now); }
}
