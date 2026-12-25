// Aevum - silent crash reports (owner 2026-12-22: "bir çökme yaptı ... bu rapor sistemi arka planda çalışsın, oyuncuya
// yansımasın"). A page that dies (white screen, out of memory) cannot report itself, so while a match runs a small
// mark stays in localStorage: what the game looked like a moment ago. Leaving a match or the page in any normal way
// takes the mark away; a mark whose page is gone is therefore a crash, and the next visit turns it into a report.
// Two more kinds are caught while the page still lives: the graphics context was lost (black / white map) and an
// error in the game's own code. Nothing is shown to the player and nothing is sent during play: reports wait in
// localStorage and go to users/{uid}/perf (why 'crash') from the menu, in idle time, a few a day at most.
// Read with: node tools/read-perf.mjs (its own section). No names, no chat, no positions: versions, numbers, device
// class, and the last few things clicked by type ("sel villager", "place towncenter").

export const CRASH_MARK = 'aevum.crash.';            // + page id: one mark per open page
export const CRASH_PENDING_KEY = 'aevum.crashPending';
export const CRASH_DAY_KEY = 'aevum.crashDay';
export const CRASH_DAILY_CAP = 5;
export const CRASH_PENDING_MAX = 10;
export const BEAT_MS = 5000;             // the mark is refreshed this often
export const ACT_MS = 400;               // an action refreshes it too, at most this often
const ACTS = 8, ERRS = 3;
const MIN_AGE_MS = 3000;                 // a younger mark may belong to a page that is just opening
const NOLOCK_AGE_MS = 10 * 60 * 1000;    // without the Web Locks API a living page is told by its beats alone (a hidden page beats about once a minute)
const MAX_AGE_MS = 14 * 86400e3;

const cut = (s, n) => String(s == null ? '' : s).slice(0, n);

// an error as one short line: name, message, and where in our code (file:line:column, no address)
export function errText(err) {
  if (err == null) return '';
  const msg = cut((err.name ? err.name + ': ' : '') + (err.message != null ? err.message : err), 160).replace(/https?:\/\/\S+/g, (u) => u.replace(/^.*\//, '').replace(/[?#].*$/, ''));
  const at = [];
  for (const l of String(err.stack || '').split('\n')) {
    const m = /([\w.-]+\.js)(?:\?[^:]*)?:(\d+):(\d+)/.exec(l);
    if (m) at.push(m[1] + ':' + m[2] + ':' + m[3]);
    if (at.length >= 3) break;
  }
  return (msg + (at.length ? ' @ ' + at.join(' < ') : '')).slice(0, 260);
}
// a rejected promise that is a bug in the code, not a network answer
export function isCodeError(err) {
  return !!err && /^(TypeError|ReferenceError|RangeError|SyntaxError)$/.test(err.name || '') && !/fetch|network|load failed|import|aborted/i.test(err.message || '');
}

export class CrashWatch {
  // opts: {ls, locks (navigator.locks | null), send(rec) -> Promise<bool>, wall() ms, idle(fn), today(), every(fn, ms) -> stop(), later(fn, ms), hidden(), id}
  constructor(opts = {}) {
    this.ls = opts.ls || null;
    this.locks = opts.locks || null;
    this.send = opts.send || (() => Promise.resolve(false));
    this.wall = opts.wall || (() => Date.now());
    this.idle = opts.idle || ((fn) => { try { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 5000 }); else setTimeout(fn, 1000); } catch { /* ignore */ } });
    this.today = opts.today || (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    this.every = opts.every || ((fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); });
    this.later = opts.later || ((fn, ms) => setTimeout(fn, ms));
    this.hidden = opts.hidden || (() => typeof document !== 'undefined' && document.hidden);
    this.id = opts.id || Date.now().toString(36) + '-' + (Math.random().toString(36) + '000000').slice(2, 8);
    this.m = null; this._stop = null; this._free = null; this._last = 0; this._soon = false; this._flushing = false;
  }
  get active() { return !!this.m; }

  // a real match begins to load. info: plain facts {v, gb, mode, humans, ais, map, engine, quality, device}; status() the live numbers
  begin(info = {}, status = null) {
    this.end();
    this.m = { info, status, t0: this.wall(), phase: 'load', acts: [], errs: [], gl: null, st: null };
    this._hold();
    this.beat();
    this._stop = this.every(() => this.beat(), BEAT_MS);
  }
  // the world is built, the player plays
  ready() { if (this.m) { this.m.phase = 'play'; this.beat(); } }
  // the match was left the normal way (menu, another match)
  end() { this._close(); }
  // pagehide: a page closed over a dead map or a repeating error was closed because of it
  leave() { this._close(); }
  // the page came back from the browser's back/forward cache with its match
  back(m) { if (m && !this.m) { this.m = m; m.gl = null; m.errs = [];   // (reported when it was left)
    this._hold(); this.beat(); this._stop = this.every(() => this.beat(), BEAT_MS); } }

  // something the player did, by type only ("sel villager x3", "place towncenter")
  note(what) {
    const m = this.m; if (!m) return;
    const s = cut(what, 40), n = m.acts.length;
    if (n && m.acts[n - 1].w === s) m.acts[n - 1].t = this.wall();
    else { m.acts.push({ t: this.wall(), w: s }); if (n >= ACTS) m.acts.shift(); }
    if (this.wall() - this._last >= ACT_MS) this.beat();
    else if (!this._soon) { this._soon = true; this.later(() => { this._soon = false; if (this.m) this.beat(); }, ACT_MS); }
  }
  error(err) {
    const m = this.m; if (!m) return;
    const s = errText(err); if (!s) return;
    const e = m.errs.find((x) => x.e === s);
    if (e) { e.n++; return; }   // (a frame error repeats 60 times a second: the beat writes the count)
    if (m.errs.length >= ERRS) return;
    m.errs.push({ e: s, n: 1, s: Math.round((this.wall() - m.t0) / 1000) });
    this.beat();
  }
  // (seen: it happened, or was still so, in front of the player; a loss in the background that came back is no report)
  glLost() { const m = this.m; if (!m) return; const g = m.gl || (m.gl = { n: 0, ms: 0, seen: 0, bg: 0 }); g.n++; g.at = this.wall(); g.lost = true; if (this.hidden()) g.bg = 1; else g.seen = 1; this.beat(); }
  glBack() { const m = this.m; if (!m || !m.gl || !m.gl.lost) return; m.gl.lost = false; m.gl.ms = this.wall() - m.gl.at; this.beat(); }

  // write the mark (synchronous and small, ~1 KB: it has to be there when the page dies in the next moment)
  beat() {
    const m = this.m; if (!m || !this.ls) return;
    this._last = this.wall();
    if (m.status && !(m.gl && m.gl.lost)) { try { m.st = m.status() || m.st; } catch { /* keep the last numbers */ } }
    try { this.ls.setItem(CRASH_MARK + this.id, JSON.stringify(this._mark())); } catch { /* storage full or blocked */ }
  }
  _mark() {
    const m = this.m, now = this.wall();
    return {
      t0: m.t0, t: now, hid: this.hidden() ? 1 : 0, phase: m.phase, info: m.info, st: m.st,
      acts: m.acts.map((a) => Math.max(0, Math.round((now - a.t) / 1000)) + 's ' + a.w),
      ...(m.errs.length ? { errs: m.errs } : {}), ...(m.gl ? { gl: { n: m.gl.n, lost: !!m.gl.lost, ms: m.gl.ms, seen: m.gl.seen, bg: m.gl.bg } } : {}),
    };
  }
  // the page is alive while it holds this lock: another tab must not take its mark for a crash
  _hold() {
    if (!this.locks) return;
    try {
      const p = this.locks.request(CRASH_MARK + this.id, () => new Promise((free) => { if (this.m) this._free = free; else free(); }));
      if (p && p.catch) p.catch(() => { /* ignore */ });
    } catch { /* ignore */ }
  }
  _close() {
    const m = this.m; if (!m) return;
    if (this._stop) { this._stop(); this._stop = null; }
    let kind = '';
    if (m.gl && (m.gl.lost || m.gl.seen)) kind = 'gpu-lost'; else if (m.errs.length) kind = 'error';
    if (kind) { if (m.gl && m.gl.lost) m.gl.ms = this.wall() - m.gl.at; this._queueReport(this._mark(), kind); }
    this.m = null;
    try { if (this.ls) this.ls.removeItem(CRASH_MARK + this.id); } catch { /* ignore */ }
    if (this._free) { const f = this._free; this._free = null; try { f(); } catch { /* ignore */ } }
  }

  // marks left by pages that are gone -> reports. Resolves to how many were found.
  async collect() {
    if (!this.ls) return 0;
    let keys = [];
    try { for (let i = 0; i < this.ls.length; i++) { const k = this.ls.key(i); if (k && k.startsWith(CRASH_MARK) && k !== CRASH_MARK + this.id) keys.push(k); } } catch { return 0; }
    if (!keys.length) return 0;
    let held = null;
    if (this.locks && typeof this.locks.query === 'function') { try { const q = await this.locks.query(); held = new Set([...(q.held || []), ...(q.pending || [])].map((l) => l.name)); } catch { held = null; } }
    let n = 0;
    for (const k of keys) {
      if (held && held.has(k)) continue;
      let raw = null, x = null;
      try { raw = this.ls.getItem(k); x = JSON.parse(raw || 'null'); } catch { x = null; }
      if (raw == null) continue;   // (its page took it away meanwhile)
      const age = x && x.t > 0 ? this.wall() - x.t : Infinity;
      if (age < (held ? MIN_AGE_MS : NOLOCK_AGE_MS) && age > -60000) continue;
      // (a page in the background is put to sleep or closed by phones and memory savers: not a crash the player saw;
      // what had gone wrong before that still counts)
      const bad = !x || !x.info || age > MAX_AGE_MS, gl = !bad && x.gl && (x.gl.lost || x.gl.seen);
      const kind = bad ? '' : gl && (x.gl.lost || x.hid) ? 'gpu-lost' : !x.hid ? 'vanished' : x.errs ? 'error' : '';
      if (kind && !this._queueReport(x, kind, Math.round(age / 1000))) continue;   // (over today's cap: the mark waits for tomorrow)
      try { this.ls.removeItem(k); } catch { /* ignore */ }
      if (kind) n++;
    }
    return n;
  }

  _queueReport(x, kind, gap = null) {
    const i = x.info || {};
    const rec = {
      why: 'crash', kind, v: cut(i.v, 16), ...(i.gb ? { gb: cut(i.gb, 12) } : {}), mode: cut(i.mode, 4), humans: i.humans | 0, ais: i.ais | 0, map: i.map | 0,
      secs: Math.max(0, Math.round((x.t - x.t0) / 1000)), phase: cut(x.phase, 8), hid: x.hid ? 1 : 0,
      engine: cut(i.engine, 16), quality: cut(i.quality, 8), device: i.device || {}, st: x.st || {},
      acts: (Array.isArray(x.acts) ? x.acts : []).slice(-ACTS).map((a) => cut(a, 48)),
      t: x.t, ...(gap != null ? { gap } : {}), ...(x.errs ? { errs: x.errs.slice(0, ERRS) } : {}), ...(x.gl ? { gl: x.gl } : {}),
      rid: Date.now().toString(36) + '-' + (Math.random().toString(36) + '000000').slice(2, 8),
    };
    if (!this._take(kind)) return false;
    const q = this._queue(); q.push(rec); this._save(q.slice(-CRASH_PENDING_MAX));
    return true;
  }
  _queue() { let v = null; try { v = this.ls ? JSON.parse(this.ls.getItem(CRASH_PENDING_KEY) || 'null') : null; } catch { v = null; } return Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []; }
  _save(q) { try { if (!this.ls) return; if (q.length) this.ls.setItem(CRASH_PENDING_KEY, JSON.stringify(q)); else this.ls.removeItem(CRASH_PENDING_KEY); } catch { /* ignore */ } }
  // at most CRASH_DAILY_CAP reports a day per browser; dead pages have their own count, so small errors never crowd out a crash
  _take(kind) {
    const f = kind === 'vanished' ? 'v' : 'n';
    const day = this.today();
    let o = null; try { o = this.ls ? JSON.parse(this.ls.getItem(CRASH_DAY_KEY) || 'null') : null; } catch { o = null; }
    if (!o || o.d !== day) o = { d: day, n: 0, v: 0 };
    if ((o[f] | 0) >= CRASH_DAILY_CAP) return false;
    o[f] = (o[f] | 0) + 1;
    try { if (this.ls) this.ls.setItem(CRASH_DAY_KEY, JSON.stringify(o)); } catch { /* ignore */ }
    return true;
  }

  // from the menu, signed in: find crashed pages, then send what waits one by one in idle time; the first failure stops
  async flush() {
    if (this._flushing) return;
    this._flushing = true;
    try {
      await this.collect();
      for (let i = 0; i < CRASH_PENDING_MAX; i++) {
        const rec = this._queue()[0]; if (!rec || this.m) break;
        await new Promise((r) => this.idle(r));
        if (this.m) break;   // (a match began meanwhile: the rest waits for the menu)
        let ok = false; try { ok = !!(await this.send(rec)); } catch { ok = false; }
        if (!ok) break;
        this._save(this._queue().filter((r) => r.rid !== rec.rid));
      }
    } catch { /* never in the way */ } finally { this._flushing = false; }
  }
}

// the live numbers of the running match (read every 5 s and at an action: counts that exist anyway, nothing is walked)
export function gameStatus(app) {
  const g = app.game, R = app.renderer, out = {};
  if (!g) return out;
  out.gt = Math.round(g.time || 0);
  const me = g.players && g.players[app.me];
  if (me) out.age = me.age | 0;
  out.units = (g.units && g.units.length) | 0; out.blds = (g.buildings && g.buildings.length) | 0;
  if (app.input && app.input.king) out.king = 1;
  if (app.paused) out.paused = 1;
  if (g.over) out.over = 1;
  try { const pm = performance.memory; if (pm) { out.heap = Math.round(pm.usedJSHeapSize / 1e6); out.heapMax = Math.round(pm.jsHeapSizeLimit / 1e6); } } catch { /* Chrome only */ }
  try {
    const inf = R.renderer.info; out.geo = inf.memory.geometries | 0; out.tex = inf.memory.textures | 0; out.prog = (inf.programs && inf.programs.length) | 0;
    const sb = R.entityView && R.entityView._sb; if (sb) { out.mrg = Math.round((sb._mBytes || 0) / 1e6); out.inst = sb.instBatches.size; }
    const c = R.renderer.domElement; out.buf = c.width + 'x' + c.height;
  } catch { /* ignore */ }
  return out;
}
