// Aevum - silent performance reports (owner 2026-12-16: "arkaplanda çalışan sistem sorunlarını gören bir sistem ...
// fps düştü veya lag oldu, herkes yazmaz ... oyuncuya gecikme olarak gelmeyecek, sisteme de yük bindirmeyecek").
// During a match this only counts: a few integer increments per frame on the frame time main.js already measures, and
// once a second a look at the unit count and the multiplayer net info (ping, input delay, own backlog). Nothing is sent
// while playing. When the match ends (or is left) ONE small record goes to users/{uid}/perf, in idle time, and only
// if the match was bad (low fps, long frames, multiplayer waits / late orders), plus 1 in 20 good matches as a
// baseline, at most 3 a day per browser. A record that could not be sent (page closed, offline, a failed write) waits
// in localStorage (up to PERF_PENDING_MAX, ~1 KB each) and goes out later from the menu.
// Read with: node tools/read-perf.mjs [--since 24h]. No names, no chat: device class and numbers only.

export const PERF_PENDING_KEY = 'aevum.perfPending';
export const PERF_DAY_KEY = 'aevum.perfDay';
export const PERF_DAILY_CAP = 3;
export const PERF_PENDING_MAX = 3;
export const PERF_SAMPLE_GOOD = 20;      // 1 in 20 good matches is sent as a baseline
export const PERF_MIN_SECONDS = 60;      // shorter matches say nothing
// frame time buckets (ms): <20 (50+ fps), <33 (30-50), <50 (20-30), <100 (10-20), <250 (4-10), >=250 (a hitch)
export const FRAME_EDGES = [20, 33.4, 50, 100, 250];

const r1 = (x) => Math.round(x * 10) / 10;

// the frame-time bucket of `ms` (0..5)
export function bucketOf(ms) {
  for (let i = 0; i < FRAME_EDGES.length; i++) if (ms < FRAME_EDGES[i]) return i;
  return FRAME_EDGES.length;
}
// the median frame time's bucket from the counts (-1: no frames)
export function medianBucket(b) {
  let n = 0; for (const c of b) n += c;
  if (!n) return -1;
  let acc = 0;
  for (let i = 0; i < b.length; i++) { acc += b[i]; if (acc * 2 >= n) return i; }
  return b.length - 1;
}

// The maps still loading freeze every page for a moment, which lifts the order delay to its ceiling in the first seconds of
// nearly every match (2026-12-22: 28 of 99 reports, all with a normal average). delayMax starts after that.
export const PERF_SETTLE_MS = 45000;
// was this match worth a report? -> '' (no) | the reason
export function badReason(rec) {
  if (rec && rec.device && rec.device.gfail) return 'gpu-fail';   // a shader program failed to build (Renderer.gfail): always worth a look
  if (!rec || rec.secs < PERF_MIN_SECONDS) return '';
  const f = rec.frames;
  if (f && f.med >= 2) return 'low-fps';                          // the median frame took 33+ ms: under 30 fps most of the time
  if (f && f.long >= 5) return 'hitches';                         // 5+ frames of 250+ ms
  if (f && f.worst10 != null && f.worst10 < 12) return 'fps-dip'; // a 10 s stretch under 12 fps
  const m = rec.mp;
  if (m) {
    if (m.stalls >= 3 || m.stallMs >= 2000) return 'mp-waits';    // waited for another player's orders
    if (m.delayMax >= 400) return 'mp-delay';                     // own orders ran 0.4 s+ late
    if (m.backlogMax >= 10) return 'mp-behind';                   // this device fell behind real time
    if (m.pingMax >= 400) return 'mp-ping';
  }
  return '';
}

// the device class (no fingerprint: engine family, core count, memory class, screen, pixel ratio, GPU model string)
export function deviceInfo(w = globalThis, gl = null) {
  const out = {};
  try {
    const n = w.navigator || {};
    out.cores = n.hardwareConcurrency || null;
    out.mem = n.deviceMemory || null;
    out.touch = !!(w.matchMedia && w.matchMedia('(pointer: coarse)').matches);
    out.dpr = r1(w.devicePixelRatio || 1);
    if (w.screen) out.screen = (w.screen.width | 0) + 'x' + (w.screen.height | 0);
    out.view = ((w.innerWidth | 0) + 'x' + (w.innerHeight | 0));
  } catch { /* ignore */ }
  try {
    if (gl) {
      // (Firefox already names the GPU here and warns about the extension; Chrome / Safari say "WebKit WebGL")
      let s = gl.getParameter(gl.RENDERER);
      if (!s || /^WebKit/i.test(String(s))) { const ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) s = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL); }
      if (s) out.gpu = String(s).slice(0, 90);
    }
  } catch { /* ignore */ }
  return out;
}

const SW_RENDERER_RE = /Basic Render|SwiftShader|llvmpipe|Software/i;
export function isSoftwareRenderer(gpu) {
  return typeof gpu === 'string' && SW_RENDERER_RE.test(gpu);
}

// One compact string describing the active WebGL state at match end (drawing buffer pixel size x active pixel ratio
// after dynamic resolution, quality preset, shadows, MSAA, WebGL version, last-frame draw calls, and whether
// _adaptResolution hit its cap rollback). Evaluated once in record(): zero per-frame cost.
export function gfxInfo(R) {
  try {
    const rr = R && R.renderer; if (!rr) return '';
    const gl = typeof rr.getContext === 'function' ? rr.getContext() : null;
    const w = (gl && gl.drawingBufferWidth) || (rr.domElement && rr.domElement.width) || 0;
    const h = (gl && gl.drawingBufferHeight) || (rr.domElement && rr.domElement.height) || 0;
    const pr = typeof rr.getPixelRatio === 'function' ? r1(rr.getPixelRatio()) : 0;
    const sh = rr.shadowMap && rr.shadowMap.enabled ? 1 : 0;
    const aa = gl && typeof gl.getContextAttributes === 'function' && gl.getContextAttributes()?.antialias ? 1 : 0;
    const gl2 = rr.capabilities && rr.capabilities.isWebGL2 ? 2 : 1;
    const dc = rr.info && rr.info.render ? (rr.info.render.calls | 0) : 0;
    const q = R.quality === 'low' ? 'low' : 'high';
    const ar = R._arCapAvg != null ? ' arcap' : '';
    const lz = R._shLazy ? ' shlazy' : '';   // (the shadow map was being drawn on every third frame)
    return `${w}x${h}@${pr} ${q} sh${sh} aa${aa} gl${gl2} dc${dc}${ar}${lz}`.slice(0, 64);
  } catch { return ''; }
}

export class PerfWatch {
  // opts: {now() ms, ls (localStorage | null), send(rec) -> Promise<bool>, idle(fn), rand() 0..1, today() 'YYYY-MM-DD'}
  constructor(opts = {}) {
    this.now = opts.now || (() => (globalThis.performance ? performance.now() : Date.now()));
    this.ls = opts.ls || null;
    this.send = opts.send || (() => Promise.resolve(false));
    this.idle = opts.idle || ((fn) => { try { if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 5000 }); else setTimeout(fn, 1000); } catch { /* ignore */ } });
    this.rand = opts.rand || Math.random;
    this.today = opts.today || (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    this.m = null;
  }

  // a match starts. info: {mp, humans, ais, mapSize, version, engine, quality, device}
  begin(game, info = {}) {
    this.m = {
      game, info, t0: this.now(), b: [0, 0, 0, 0, 0, 0], long: 0, frames: 0, cpu: 0, secT: 0, secN: 0,
      sim: 0, draw: 0, peak: null, win: [], worst10: null, worstAt: 0, worstUnits: 0, unitsMax: 0,
      pingN: 0, pingSum: 0, pingMax: 0, delayN: 0, delaySum: 0, delayMax: 0, stalls: 0, stallMs: 0, stallT: null, backlogMax: 0, slowS: 0,
      done: false,
    };
  }
  get active() { return !!(this.m && !this.m.done); }

  // every drawn frame: its real length and the main-thread time it took (ms), and how much of that was the simulation and
  // the drawing (the rest is the interface). net: the NetSession or null.
  frame(frameMs, cpuMs, net = null, simMs = 0, drawMs = 0) {
    const m = this.m; if (!m || m.done || !(frameMs > 0)) return;
    m.b[bucketOf(frameMs)]++; m.frames++; m.cpu += cpuMs || 0; m.sim += simMs || 0; m.draw += drawMs || 0;
    // (the longest frame after the first seconds: a freeze with little main-thread time is the graphics card or the browser)
    if (frameMs >= 100 && (!m.peak || frameMs > m.peak[0]) && this.now() - m.t0 >= PERF_SETTLE_MS) m.peak = [frameMs, cpuMs || 0, simMs || 0, drawMs || 0, (this.now() - m.t0) / 60000];
    if (frameMs >= 250) m.long++;
    m.secT += frameMs; m.secN++;
    if (m.secT < 1000) return;
    // once a second
    const fps = m.secN * 1000 / m.secT; m.secT = 0; m.secN = 0;
    m.win.push(fps); if (m.win.length > 10) m.win.shift();
    let units = 0; try { units = (m.game.units && m.game.units.length) || 0; } catch { /* ignore */ }
    if (units > m.unitsMax) m.unitsMax = units;
    if (m.win.length === 10) {
      let s = 0; for (const x of m.win) s += x; s /= 10;
      if (m.worst10 == null || s < m.worst10) { m.worst10 = s; m.worstAt = (this.now() - m.t0) / 60000; m.worstUnits = units; }
    }
    if (net) {
      try {
        const ni = typeof net.netInfo === 'function' ? net.netInfo() : null;
        if (ni) {
          if (ni.ping != null) { m.pingN++; m.pingSum += ni.ping; if (ni.ping > m.pingMax) m.pingMax = ni.ping; }
          if (ni.delay != null) { m.delayN++; m.delaySum += ni.delay; if (ni.delay > m.delayMax && this.now() - m.t0 >= PERF_SETTLE_MS) m.delayMax = ni.delay; }
          if (ni.slow) m.slowS++;
        }
        const back = (net._acc || 0) * 30; if (back > m.backlogMax) m.backlogMax = back;
      } catch { /* ignore */ }
    }
  }
  // multiplayer: we wait for another player's orders (session 'stall' / 'resume')
  stall() { const m = this.m; if (!m || m.done) return; m.stalls++; if (m.stallT == null) m.stallT = this.now(); }
  resume() { const m = this.m; if (!m || m.done || m.stallT == null) return; m.stallMs += this.now() - m.stallT; m.stallT = null; }

  // the record of the running match (null: none)
  record() {
    const m = this.m; if (!m) return null;
    const secs = (this.now() - m.t0) / 1000, i = m.info || {};
    const rec = {
      v: String(i.version || ''), ...(i.build ? { gb: String(i.build).slice(0, 12) } : {}), mode: i.mp ? 'mp' : 'sp', humans: i.humans | 0, ais: i.ais | 0, map: i.mapSize | 0,
      secs: Math.round(secs), engine: String(i.engine || ''), quality: i.quality != null ? String(i.quality) : '', device: i.gfail && i.gfail.length ? Object.assign({}, i.device, { gfail: i.gfail.slice(0, 6).join(' | ').slice(0, 200) }) : (i.device || {}),
      frames: { b: m.b.slice(), med: medianBucket(m.b), long: m.long, cpu: m.frames ? r1(m.cpu / m.frames) : 0, sim: m.frames ? r1(m.sim / m.frames) : 0, draw: m.frames ? r1(m.draw / m.frames) : 0, ...(m.peak ? { peak: m.peak.map(r1) } : {}), worst10: m.worst10 == null ? null : r1(m.worst10), worstMin: r1(m.worstAt), worstUnits: m.worstUnits },
      unitsMax: m.unitsMax,
    };
    const gfx = typeof i.gfx === 'function' ? i.gfx() : i.gfx;
    if (gfx) rec.gfx = String(gfx).slice(0, 64);
    if (i.mp) rec.mp = { pingAvg: m.pingN ? Math.round(m.pingSum / m.pingN) : null, pingMax: m.pingMax, delayAvg: m.delayN ? Math.round(m.delaySum / m.delayN) : null, delayMax: m.delayMax, stalls: m.stalls, stallMs: Math.round(m.stallMs + (m.stallT != null ? this.now() - m.stallT : 0)), backlogMax: r1(m.backlogMax), slowS: m.slowS };
    return rec;
  }

  // the match ended or was left. unloading: the page is closing (no time to send: kept for the next visit)
  end(unloading = false) {
    const m = this.m; if (!m || m.done) return null;
    m.done = true;
    const rec = this.record(); this.m = null;
    const why = badReason(rec);
    if (!rec || rec.secs < PERF_MIN_SECONDS) return null;
    if (!why && !(this.rand() < 1 / PERF_SAMPLE_GOOD)) return null;
    rec.why = why || 'sample';
    if (!this._take()) return null;
    // its own document id, made once: a retry of a send that did reach the server overwrites it (cloud/sync.js logPerf)
    rec.rid = Date.now().toString(36) + '-' + (Math.random().toString(36) + '000000').slice(2, 8);
    if (unloading) { this._keep(rec); return rec; }
    this.idle(() => { this._post(rec); });
    return rec;
  }
  // the records that could not go out: one at a time in idle time, oldest first; each leaves localStorage only once the
  // cloud took it, the first failure stops (call from the menu, after sign in). -> true when something is waiting.
  flushPending() {
    if (this._flushing || !this._queue().length) return false;
    this._flushing = true;
    const step = () => {
      const q = this._queue();
      if (!q.length) { this._flushing = false; return; }
      const rec = q[0], key = JSON.stringify(rec);
      this._sendOk(rec).then(ok => {
        if (!ok) { this._flushing = false; return; }
        const left = this._queue(), i = left.findIndex(r => JSON.stringify(r) === key);
        if (i >= 0) left.splice(i, 1);
        this._save(left);
        this.idle(step);
      });
    };
    this.idle(step);
    return true;
  }
  _sendOk(rec) { let p; try { p = Promise.resolve(this.send(rec)); } catch { p = Promise.resolve(false); } return p.then(ok => !!ok, () => false); }
  // send now; a refused or failed write is kept for the next try (it used to be dropped)
  _post(rec) { this._sendOk(rec).then(ok => { if (!ok) this._keep(rec); }); }
  // the waiting records (0.9.44 and older kept one object under the same key: read as a list of one)
  _queue() {
    let v = null; try { v = this.ls ? JSON.parse(this.ls.getItem(PERF_PENDING_KEY) || 'null') : null; } catch { v = null; }
    return Array.isArray(v) ? v.filter(r => r && typeof r === 'object') : (v && typeof v === 'object' ? [v] : []);
  }
  _save(q) { try { if (!this.ls) return; if (q.length) this.ls.setItem(PERF_PENDING_KEY, JSON.stringify(q)); else this.ls.removeItem(PERF_PENDING_KEY); } catch { /* ignore */ } }
  _keep(rec) { if (!this.ls) return; const q = this._queue(); q.push(rec); this._save(q.slice(-PERF_PENDING_MAX)); }
  // the daily cap (per browser): false when 3 went out today
  _take() {
    const day = this.today();
    let o = null; try { o = this.ls ? JSON.parse(this.ls.getItem(PERF_DAY_KEY) || 'null') : null; } catch { o = null; }
    const n = o && o.d === day ? o.n | 0 : 0;
    if (n >= PERF_DAILY_CAP) return false;
    try { if (this.ls) this.ls.setItem(PERF_DAY_KEY, JSON.stringify({ d: day, n: n + 1 })); } catch { /* ignore */ }
    return true;
  }
}
