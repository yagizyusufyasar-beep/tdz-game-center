import { tr } from '../i18n.js';
import { clearSkel, skelKeep, ghost, ghostText, ghostW } from './skeleton.js';
// Aevum - the "İstatistikler" screen: who is playing right now and the last 30 days (visitors, signed-in players,
// matches). Only the game's owner gets the button (the server checks it again: AEVUM_OWNERS in server.js).
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
const DAYS_TR = [tr('Paz'), tr('Pzt'), tr('Sal'), tr('Çar'), tr('Per'), tr('Cum'), tr('Cmt')];
const dayLabel = (d) => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, dd)); return dd + '.' + String(m).padStart(2, '0') + ' ' + DAYS_TR[t.getUTCDay()]; };
// a text, or (the loading screen) the frosted bar in its place
const put = (e, v) => { if (v != null) e.append(typeof v === 'object' ? v : String(v)); return e; };
// what the screen had the last time (this browser); 0 counts too (skelN starts at 1)
const lastN = (key, def, max) => {
  try { const v = localStorage.getItem('aevum.skel.' + key); if (v != null && isFinite(+v)) return Math.max(0, Math.min(max, +v | 0)); } catch (e) { /* private mode */ }
  return def;
};

function tile(label, value, sub) {
  const t = h('div', 'st-tile');
  t.append(put(h('b', 'st-num'), value), h('span', 'st-lab', label));
  if (sub) t.append(put(h('small', 'st-sub'), sub));
  return t;
}

// The screen's sections. gh = the loading screen (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler
// gelir"): built by this same code, with the same elements and classes and as many day rows as last time, so it has the
// loaded screen's size and nothing moves when the numbers come; only they are frosted, headings and labels are the real ones.
function fill(body, r, gh) {
  const num = (i, v) => (gh ? ghostText(ghostW(i, 40), 18) : v);
  const sub = (i, v) => (gh ? ghostText(ghostW(i, 84), 8) : v);
  const mark = (e) => (gh ? ghost(e) : e);
  const o = r.online || {};
  body.append(h('h3', 'prof-h', tr('Şu an')));
  const now = h('div', 'st-tiles');
  now.append(tile(tr('çevrimiçi'), num(0, o.total | 0), sub(0, tr('{0} giriş yapmış', o.signedIn | 0))), tile(tr('menüde'), num(1, o.menu | 0)), tile(tr('tek oyunculu'), num(2, o.sp | 0)), tile(tr('çok oyunculu'), num(3, o.mp | 0)));
  body.append(mark(now));
  const td = r.today || {};
  body.append(h('h3', 'prof-h', tr('Bugün')));
  const today = h('div', 'st-tiles');
  today.append(tile(tr('ziyaretçi'), num(4, td.visitors | 0)), tile(tr('oyuncu'), num(5, td.players | 0)), tile(tr('maç'), num(6, (td.sp | 0) + (td.mp | 0)), sub(6, tr('{0} tek · {1} çok', td.sp | 0, td.mp | 0))), tile(tr('en yoğun an'), num(7, td.peak | 0), tr('aynı anda')));
  body.append(mark(today));
  body.append(h('h3', 'prof-h', tr('Son 30 gün')));
  const days = gh ? Array.from({ length: lastN('statsdays', 30, 60) }, () => ({})) : Array.isArray(r.days) ? r.days : [];
  const max = Math.max(1, ...days.map((d) => d.visitors | 0));
  const tbl = h('div', 'st-table');
  const head = h('div', 'st-row st-headrow');
  for (const c of [tr('Gün'), tr('Ziyaretçi'), tr('Oyuncu'), tr('Maç'), tr('Zirve')]) head.append(h('span', '', c));
  tbl.append(head);
  const cell = (i, base, v) => put(h('span', ''), gh ? ghostText(ghostW(i, base), 9) : v);
  days.forEach((d, i) => {
    const row = h('div', 'st-row');
    const vis = h('span', 'st-vis');
    if (gh) vis.append(ghostText(ghostW(i, 130), 9));
    else {
      const bar = h('i', 'st-bar'); bar.style.width = Math.round(((d.visitors | 0) / max) * 100) + '%';
      vis.append(bar, h('em', '', d.visitors | 0));
    }
    row.append(put(h('span', 'st-day'), gh ? ghostText(ghostW(i, 50), 9) : dayLabel(d.day)), vis, cell(i + 1, 16, d.players | 0), cell(i + 2, 16, (d.sp | 0) + (d.mp | 0)), cell(i + 3, 16, d.peak | 0));
    tbl.append(mark(row));
  });
  body.append(tbl);
  // (the hint is a fixed text: real in the loading screen too, the variant the server had last time)
  const persisted = gh ? !lastN('statsnp', 0, 1) : r.persisted;
  body.append(h('div', 'lb-hint', persisted
    ? tr('Ziyaretçi: oyunu açan tarayıcı. Oyuncu: Google ile giriş yapan hesap. Günler Türkiye saatine göre. Ekran dakikada bir yenilenir.')
    : tr('⚠ Kalıcı kayıt kapalı (sunucuda AEVUM_SA yok): sayılar sunucu yeniden başlayınca sıfırlanır.')));
  if (!gh) { skelKeep('statsdays', days.length); skelKeep('statsnp', r.persisted ? 0 : 1); }
}

export function menuStats(ui) {
  const cloud = ui.app.cloud;
  if (!cloud || !cloud.loggedIn) { ui._menuMain(); return; }
  const box = ui._menuBox('');
  box.classList.add('stats');
  box.append(h('h2', '', tr('İstatistikler')));
  const body = h('div', 'st-body');
  fill(body, {}, true);   // (the loading screen, see fill)
  body.setAttribute('aria-busy', 'true');
  box.append(body);
  let timer = null;
  const load = () => cloud.stats().then((r) => {
    if (!box.isConnected) { clearInterval(timer); return; }
    clearSkel(body); body.removeAttribute('aria-busy');
    fill(body, r, false);
  }).catch((e) => { if (box.isConnected) { body.removeAttribute('aria-busy'); body.textContent = (e && e.message) || tr('İstatistikler alınamadı.'); } });
  load();
  // (the server keeps the past days in memory: a refresh costs no Firestore read; a hidden tab does not ask)
  timer = setInterval(() => { if (!box.isConnected) { clearInterval(timer); return; } if (!document.hidden) load(); }, 60 * 1000);
  ui._mbtn(box, tr('Geri'), () => { clearInterval(timer); ui._menuMain(); });
}
