// Aevum - Private messages (DM) window between signed-in players.
// Two columns on desktop (conversation list + active thread), single column with a back arrow under 640 px.
// Refreshes on open, on live inbox push (dmIn) and after sending; no background polling timers.
// Every player name, message and server error goes in via textContent only.
import { avatarEl } from './cloud-ui.js';
import { h, htmlEl, ensureCss, safe } from './menu-shared.js';
import { ask, askOpen } from './ask.js';
import { withBusy } from './busy.js';
import { tr, pn, loc } from '../i18n.js';
import { clearSkel, skelKeep, ghost, ghostText, ghostW, ghostAv } from './skeleton.js';
import { blockedUsers, isUserBlocked, setBlockedUsers, setUserBlocked } from './invite-guard.js';

const CSS_ID = 'dm-css';
const MAX_LEN = 300;
const SVG_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 5.4 8.8 12l6.6 6.6-1.4 1.4-8-8 8-8z"/></svg>';

const errText = (e) => (e && e.message) || String(e || tr('Hata'));

let unreadCount = 0;
let active = null;
export { isUserBlocked, setBlockedUsers, setUserBlocked };

function setUnread(n) {
  const v = Math.max(0, Number(n) | 0);
  if (v === unreadCount) return;
  unreadCount = v;
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    safe(() => window.dispatchEvent(new CustomEvent('aevum:dm-unread', { detail: { n: v } })));
  }
}

export function dmUnread() {
  return unreadCount;
}

export async function refreshDmUnread(ui) {
  const cloud = ui && ui.app && ui.app.cloud;
  if (!cloud || !cloud.loggedIn || typeof cloud.dmList !== 'function') {
    setUnread(0);
    blockedUsers.clear();
    return 0;
  }
  try {
    const r = await cloud.dmList();
    if (r && r.unread != null) setUnread(r.unread);
    if (r && Array.isArray(r.blocked)) setBlockedUsers(r.blocked);
  } catch (e) {
    /* ignore: caller expects refreshDmUnread never to throw */
  }
  return unreadCount;
}

function fmtTime(t) {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function dayKey(t) {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function fmtDay(t) {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (isSameDay(d, now)) return tr('Bugün');
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameDay(d, yest)) return tr('Dün');
  return d.toLocaleDateString(loc(), {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function fmtListTime(t) {
  if (!t) return '';
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (isSameDay(d, now)) return fmtTime(t);
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameDay(d, yest)) return tr('Dün');
  return d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
}

function clipToast(s, max = 60) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// ---- ghost rows (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler gelir... çerçeve oynuyor") ----
// While the server answers, the list and the conversation show GHOSTS built from the same shells as the real rows and
// bubbles below (same elements, same classes, same children), so they have the real size and place; only the data is
// frosted, and when it comes it just fills in. No minimum time, no delay: the ghosts stand only while the data is on its way.

// one conversation row: button.dm-row > span.dm-row-av + span.dm-row-body > (top: name, time) (bot: last line, badge)
function rowShell(on) {
  const row = h('button', 'dm-row' + (on ? ' on' : ''));
  row.type = 'button';
  const av = h('span', 'dm-row-av'), body = h('span', 'dm-row-body');
  const top = h('span', 'dm-row-top'), bot = h('span', 'dm-row-bot');
  const name = h('span', 'dm-row-name'), time = h('span', 'dm-row-time'), last = h('span', 'dm-row-last');
  top.append(name, time);
  bot.append(last);
  body.append(top, bot);
  row.append(av, body);
  return { row, av, name, time, last, bot };
}
// one message: div.dm-mrow.me|them > div.dm-bub > span.dm-btxt + span.dm-btime
function bubShell(me, extra = '') {
  const row = h('div', 'dm-mrow ' + (me ? 'me' : 'them') + extra);
  const bub = h('div', 'dm-bub'), txt = h('span', 'dm-btxt'), time = h('span', 'dm-btime');
  bub.append(txt, time);
  row.append(bub);
  return { row, txt, time };
}
// a day line: div.dm-day > span
function dayShell() {
  const sep = h('div', 'dm-day'), lab = h('span', '');
  sep.append(lab);
  return { sep, lab };
}

// frosted bars for a text about px wide, at most `line` px each (the last one shorter): they wrap like the text would
function textBars(px, line, height = 10) {
  const out = [];
  for (let left = Math.max(14, Math.round(px)); left > 0 && out.length < 8; left -= line) out.push(ghostText(Math.max(14, Math.min(line, left)), height));
  return out;
}

// how many conversation rows the list had last time (this browser); 0 counts too (skelN would make it 1)
const LIST_KEY = 'dm-list', LIST_MAX = 12;
function keptRows(def) {
  try {
    const v = localStorage.getItem('aevum.skel.' + LIST_KEY);
    if (v != null && v !== '' && isFinite(+v)) return Math.max(0, Math.min(LIST_MAX, +v | 0));
  } catch (e) { /* private mode */ }
  return def;
}

// the list's ghost: as many ghost rows as last time, or (it was empty) a ghost of the empty-list line
function listGhost() {
  const n = keptRows(3);
  if (!n) {
    const e = h('div', 'dm-empty-list');
    e.append(...textBars(tr('Henüz mesajın yok. Bir oyuncunun adına tıklayıp profilinden mesaj gönderebilirsin.').length * 6.8, 200));
    return [ghost(e)];
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = rowShell(false);
    r.row.tabIndex = -1;
    r.av.append(ghostAv('av av-sm'));
    r.name.append(ghostText(ghostW(i, 84), 11));
    r.time.append(ghostText(30, 8));
    r.last.append(ghostText(ghostW(i + 2, 150), 9));
    out.push(ghost(r.row));
  }
  return out;
}

// The shape of each conversation's last lines (this browser), so its ghost bubbles stand where the real ones will:
// per player a short string, 'd' = a day line, 'm' / 't' + characters = my / their bubble. Sides and lengths only, never text.
const SHAPE_KEY = 'aevum.skel.dm-thread', SHAPE_TOKS = 14, SHAPE_PEERS = 30;
let shapes = null;
function shapeMap() {
  if (shapes) return shapes;
  shapes = {};
  try {
    const o = JSON.parse(localStorage.getItem(SHAPE_KEY) || '{}');
    if (o && typeof o === 'object' && !Array.isArray(o)) shapes = o;
  } catch (e) { /* private mode / damaged */ }
  return shapes;
}
function keepShape(fb, msgs) {
  if (!fb) return;
  const toks = [];
  let prev = '';
  for (const m of msgs) {
    const dk = m.t ? dayKey(m.t) : '';
    if (dk && dk !== prev) { prev = dk; toks.push('d'); }
    toks.push((m.me ? 'm' : 't') + Math.min(MAX_LEN, String(m.text || '').length));
  }
  const s = toks.slice(-SHAPE_TOKS).join(','), map = shapeMap();
  if (map[fb] === s) return;
  delete map[fb];
  map[fb] = s;
  const keys = Object.keys(map);
  for (let i = 0; i < keys.length - SHAPE_PEERS; i++) delete map[keys[i]];
  try { localStorage.setItem(SHAPE_KEY, JSON.stringify(map)); } catch (e) { /* private mode */ }
}

// The conversation's ghost: its remembered shape; else (a known conversation, nothing remembered yet) a few bubbles that
// end on the side and length of its last line; else (no conversation yet) a ghost of the empty line (none when a line of
// mine is already pending below).
function threadGhost(peer, known, pending) {
  let s = peer ? shapeMap()[peer.fb] : null;
  if (typeof s !== 'string') {
    const last = known && known.last;
    s = '';
    if (last) {
      const me = !!last.me, toks = ['d'];
      [18, 34, 12, 26].forEach((n, i) => toks.push(((i % 2 === 0) === me ? 'm' : 't') + n));
      toks.push((me ? 'm' : 't') + String(last.text || '').length);
      s = toks.join(',');
    }
  }
  if (!s) {
    if (pending) return [];
    const e = h('div', 'dm-empty-msgs');
    e.append(ghostText(Math.round(tr('Henüz mesaj yok.').length * 6.8), 10));
    return [ghost(e)];
  }
  const out = [];
  for (const tok of s.split(',')) {
    if (tok === 'd') {
      const d = dayShell();
      d.lab.append(ghostText(46, 9));
      out.push(ghost(d.sep));
      continue;
    }
    const b = bubShell(tok[0] === 'm');
    b.txt.append(...textBars(Math.min(MAX_LEN, parseInt(tok.slice(1), 10) || 8) * 7, 360));
    b.time.append(ghostText(28, 8));
    out.push(ghost(b.row));
  }
  return out;
}

function getActive() {
  if (!active) return null;
  // (review 2026-12-04) a window left in a menu that a match start hid (no client rects) counts as closed: closed for good
  if (!active.ov || !active.ov.isConnected || !active.ov.getClientRects().length) {
    const a = active;
    safe(() => (a.ov && a.ov.isConnected ? a.close() : a.cleanup()));
    active = null;
    return null;
  }
  return active;
}

// Live push from the server inbox (wired by main.js): m = { type: 'dm', from: { fb, uid, name, av }, t, text }
export function dmIn(ui, m) {
  if (!m || !m.from || !m.from.fb) return;
  const from = m.from;
  const cloud = ui && ui.app && ui.app.cloud;
  const myFb = safe(() => cloud && cloud.user && cloud.user.uid, '') || '';
  if (myFb && from.fb === myFb) return;
  safe(() => ui.app.audio?.play('msg'));   // (owner 2026-12-19: a message comes with a notification sound)
  const ts = m.t || Date.now();
  const text = String(m.text || '');

  const cur = getActive();
  if (cur && cur.loggedIn) {
    if (cur.peer && cur.peer.fb === from.fb) {
      // Currently viewing this conversation: append and mark read quietly on the server
      const dup = cur.msgs.some((x) => !x.me && x.t === ts && x.text === text);
      if (!dup) {
        cur.msgs.push({ t: ts, text, me: false });
        cur.threadLoaded = true;
      }
      if (from.name) cur.peer.name = from.name;
      if (from.av !== undefined) cur.peer.av = from.av;
      if (from.uid) cur.peer.uid = from.uid;
      cur.upsertThread(from, { t: ts, text, me: false }, false);
      cur.renderHeader();
      cur.renderList();
      cur.renderMsgs(true);
      if (cloud && typeof cloud.dmThread === 'function') {
        Promise.resolve(cloud.dmThread(from.fb)).catch(() => {});
      }
      return;
    }
    // Window is open on the list (or another conversation): update list right away and sync with server
    cur.upsertThread(from, { t: ts, text, me: false }, true);
    setUnread(unreadCount + 1);
    cur.renderList();
    cur.loadList({ quiet: true });
    return;
  }

  // Window is closed: bump unread count and show a card where game invites show (owner 2026-12-20); a click opens
  // this conversation. Never while the messages window is open (handled above).
  setUnread(unreadCount + 1);
  if (cur) return;   // (owner 2026-12-20) the messages window is open: no card on top of it
  const who = pn(from.name) || tr('Oyuncu');
  if (!safe(() => dmCard(ui, from, who, text), false)) safe(() => ui && ui.toast && ui.toast('✉ ' + who + ': ' + clipToast(text, 60), 'info'));
}

// the incoming message card: avatar, "X sana mesaj gönderdi", the start of the text; one per sender (the newest
// replaces the older), gone by itself after a while or when the messages window opens
function dmCard(ui, from, who, text) {
  if (typeof document === 'undefined') return false;
  const host = (ui && ui.root) || document.body;
  let stack = host.querySelector('.invites');
  if (!stack) { stack = h('div', 'invites'); host.append(stack); }
  stack.classList.toggle('in-game', !!(ui && ui.mode === 'hud'));
  for (const c of stack.querySelectorAll('.dm-card')) if (c.dataset.fb === from.fb) c.remove();
  const card = h('div', 'invite-card panel watch-card dm-card');
  card.dataset.fb = from.fb;
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.title = tr('Mesajı aç');
  const top = h('div', 'invite-top');
  top.append(avatarEl(from.av, from.uid, 'av-md'));
  const t = h('div', 'invite-txt');
  t.append(h('b', '', who), h('span', '', tr(' sana mesaj gönderdi')), h('small', '', clipToast(text, 80)));
  top.append(t);
  card.append(top);
  let timer = 0;
  const close = () => { clearTimeout(timer); card.classList.add('out'); setTimeout(() => card.remove(), 400); };
  const go = (ev) => { if (ev) ev.stopPropagation(); safe(() => ui._click && ui._click()); card.remove(); clearTimeout(timer); openMessages(ui, { fb: from.fb, name: from.name, av: from.av, uid: from.uid }); };
  card.addEventListener('click', go);
  card.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(ev); } });
  card.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  stack.append(card);
  const arm = () => { timer = setTimeout(close, 9000); };
  if (document.hidden) { const back = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', back); arm(); }; document.addEventListener('visibilitychange', back); } else arm();
  return true;
}

// Open the private messages window; optional peer = { fb, name, av, uid } jumps straight to that conversation.
export function openMessages(ui, peer) {
  if (typeof document === 'undefined') return null;
  for (const c of document.querySelectorAll('.invites .dm-card')) c.remove();   // (the window shows them now)
  ensureCss(CSS_ID, new URL('./dm-ui.css', import.meta.url).href);

  // the menu layer, or #ui while a game hides the menu (the same rule as gchat-ui layerOf, so a profile opened from here stacks above)
  const menuEl = ui && ui.menuEl;
  const mount = (menuEl && menuEl.getClientRects().length ? menuEl : null) || document.getElementById('ui') || menuEl || document.body;
  if (!mount) return null;

  // Only one messages window at a time
  if (active) safe(() => active.close());
  mount.querySelector('.dm-ov')?.remove();
  // Cleanly close any open profile/rules popup so it does not linger behind messages
  const prevGc = mount.querySelector('.gc-ov');
  if (prevGc) {
    const gx = prevGc.querySelector('.news-x');
    if (gx) safe(() => gx.click());
    else prevGc.remove();
  }

  const ov = h('div', 'dm-ov');
  const modal = h('div', 'dm-modal panel');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-label', tr('Mesajlar'));

  const head = h('div', 'dm-head');
  const title = h('h2', 'dm-title', tr('Mesajlar'));
  const closeBtn = h('button', 'dm-close', '✕');
  closeBtn.type = 'button';
  closeBtn.title = tr('Kapat');
  closeBtn.setAttribute('aria-label', tr('Kapat'));
  head.append(title, closeBtn);
  modal.append(head);
  ov.append(modal);
  mount.append(ov);

  let closed = false;
  const state = {
    ui,
    ov,
    loggedIn: false,
    threads: [],
    listLoaded: false,
    listErr: '',
    listSeq: 0,
    blockedSet: new Set(blockedUsers),
    peer: null,
    msgs: [],
    pending: null,
    outbox: [],   // (owner 2026-12-11) messages still being sent in the background, oldest first: {t, text, me, fb}
    threadLoaded: false,
    threadFetched: false,   // (the open conversation came from the server: its shape is worth remembering for its ghost)
    threadErr: '',
    threadSeq: 0,
    peerBlocked: false,
    sending: false,
    cleanup: () => {},
    close: () => {},
    renderHeader: () => {},
    renderList: () => {},
    renderMsgs: () => {},
    upsertThread: () => {},
    loadList: () => Promise.resolve(),
  };

  const onKey = (ev) => {
    if (!ov.isConnected) { state.cleanup(); return; }
    if (!ov.getClientRects().length) { state.close(); return; }   // (hidden by a match start: let the game have the key)
    if (ev.key !== 'Escape') return;
    if (askOpen()) return;
    // If a player profile card (showPlayer -> .gc-ov) is stacked above us, let it close first
    const gc = mount.querySelector('.gc-ov');
    if (gc && (ov.compareDocumentPosition(gc) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    ev.stopPropagation();
    state.close();
  };

  state.cleanup = () => {
    if (closed) return;
    closed = true;
    if (typeof removeEventListener === 'function') removeEventListener('keydown', onKey, true);
    if (active === state) active = null;
  };
  state.close = () => {
    state.cleanup();
    ov.remove();
  };

  closeBtn.onclick = () => { safe(() => ui && ui._click && ui._click()); state.close(); };
  let downOnOv = false;
  ov.onmousedown = (ev) => { downOnOv = ev.target === ov; };
  ov.onclick = (ev) => { if (downOnOv && ev.target === ov) state.close(); downOnOv = false; };
  ov.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  if (typeof addEventListener === 'function') addEventListener('keydown', onKey, true);

  active = state;

  const cloud = ui && ui.app && ui.app.cloud;
  if (!cloud || !cloud.loggedIn) {
    setUnread(0);
    modal.append(h('div', 'dm-notice', tr('Özel mesajlar için giriş yap.')));
    return { close: state.close };
  }

  state.loggedIn = true;
  const myFb = safe(() => cloud.user && cloud.user.uid, '') || '';

  // Two-column layout: conversation list on the left, active conversation on the right
  const body = h('div', 'dm-body');

  const left = h('aside', 'dm-left');
  const listErrEl = h('div', 'dm-err dm-lerr hidden');
  const listEl = h('div', 'dm-list');
  listEl.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  left.append(listErrEl, listEl);

  const right = h('section', 'dm-right');
  const emptyRight = h('div', 'dm-empty-right', tr('Bir konuşma seç.'));
  const chatWrap = h('div', 'dm-chat hidden');

  const chead = h('div', 'dm-chead');
  const backBtn = htmlEl('button', 'dm-back', SVG_BACK);
  backBtn.type = 'button';
  backBtn.title = tr('Geri');
  backBtn.setAttribute('aria-label', tr('Geri'));

  const peerBtn = h('button', 'dm-peer');
  peerBtn.type = 'button';
  peerBtn.title = tr('Profili gör');

  const blockBtn = h('button', 'dm-block-btn', tr('Engelle'));
  blockBtn.type = 'button';

  chead.append(backBtn, peerBtn, blockBtn);

  const msgsEl = h('div', 'dm-msgs');
  msgsEl.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });

  const foot = h('div', 'dm-foot');
  const chatErrEl = h('div', 'dm-err hidden');
  const blockedBar = h('div', 'dm-blocked hidden', tr('Bu oyuncuyu engelledin.'));
  const form = h('form', 'dm-form');
  const inpWrap = h('div', 'dm-inp-wrap');
  const inp = h('input', 'mpinput dm-inp');
  inp.type = 'text';
  inp.maxLength = MAX_LEN;
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  inp.placeholder = tr('Mesaj yaz...');
  inp.setAttribute('aria-label', tr('Mesaj yaz'));
  inp.onkeydown = (ev) => { if (ev.key !== 'Escape') ev.stopPropagation(); };
  inp.onkeyup = (ev) => ev.stopPropagation();
  const countEl = h('span', 'mn-count hidden');
  countEl.setAttribute('aria-live', 'polite');
  const updateCount = () => {
    const rem = MAX_LEN - String(inp.value || '').length;
    const show = rem <= 40;
    countEl.classList.toggle('hidden', !show);
    if (show) {
      countEl.textContent = String(rem);
      countEl.classList.toggle('near', rem <= 20 && rem > 0);
      countEl.classList.toggle('over', rem <= 0);
      countEl.title = tr('{0} karakter kaldı (en fazla {1})', Math.max(0, rem), MAX_LEN);
    } else {
      countEl.textContent = '';
      countEl.classList.remove('near', 'over');
      countEl.title = '';
    }
  };
  inp.addEventListener('input', updateCount);
  inpWrap.append(inp, countEl);

  const sendBtn = h('button', 'mbtn small primary dm-send', tr('Gönder'));
  sendBtn.type = 'submit';
  form.append(inpWrap, sendBtn);
  foot.append(chatErrEl, blockedBar, form);

  chatWrap.append(chead, msgsEl, foot);
  right.append(emptyRight, chatWrap);
  body.append(left, right);
  modal.append(body);

  const alive = () => !closed && active === state && ov.isConnected;
  const sayListErr = (t) => {
    listErrEl.textContent = t || '';
    listErrEl.classList.toggle('hidden', !t);
  };
  const sayChatErr = (t) => {
    chatErrEl.textContent = t || '';
    chatErrEl.classList.toggle('hidden', !t);
  };
  const scrollMsgs = () => {
    msgsEl.scrollTop = msgsEl.scrollHeight;
  };

  state.upsertThread = (p, last, bump) => {
    if (!p || !p.fb) return;
    const idx = state.threads.findIndex((t) => t.fb === p.fb);
    const prev = idx >= 0 ? state.threads[idx] : null;
    const item = {
      fb: p.fb,
      name: p.name || (prev && prev.name) || '',
      av: p.av !== undefined ? p.av : (prev ? prev.av : null),
      uid: p.uid || (prev && prev.uid) || p.fb,
      last: last || (prev && prev.last) || null,
      unread: bump ? ((prev && prev.unread) | 0) + 1 : 0,
    };
    if (idx >= 0) state.threads.splice(idx, 1);
    state.threads.unshift(item);
  };

  const renderFooter = () => {
    blockedBar.classList.toggle('hidden', !state.peerBlocked);
    form.classList.toggle('hidden', state.peerBlocked);
    inp.disabled = false;
    sendBtn.disabled = false;
  };

  state.renderHeader = () => {
    if (!state.peer) return;
    peerBtn.textContent = '';
    peerBtn.append(
      avatarEl(state.peer.av, state.peer.uid || state.peer.fb, 'av-sm'),
      h('span', 'dm-peer-name', pn(state.peer.name) || tr('Oyuncu')),
    );
    blockBtn.textContent = state.peerBlocked ? tr('Engeli kaldır') : tr('Engelle');
    blockBtn.classList.toggle('is-blocked', state.peerBlocked);
  };

  state.renderList = () => {
    clearSkel(listEl);
    // until the list has come: its ghost rows (also when a conversation is already open or a line came in meanwhile, so
    // no row stands alone first and moves when the others arrive)
    listEl.setAttribute('aria-busy', state.listLoaded ? 'false' : 'true');
    if (!state.listLoaded) {
      listEl.append(...listGhost());
      return;
    }
    const rows = state.threads.slice();
    if (state.peer && !rows.some((t) => t.fb === state.peer.fb)) {
      rows.unshift({
        fb: state.peer.fb,
        name: state.peer.name,
        av: state.peer.av,
        uid: state.peer.uid,
        last: null,
        unread: 0,
      });
    }
    if (!rows.length) {
      if (!state.listErr) {
        listEl.append(h('div', 'dm-empty-list', tr('Henüz mesajın yok. Bir oyuncunun adına tıklayıp profilinden mesaj gönderebilirsin.')));
      }
      return;
    }
    for (const t of rows) {
      const isOn = !!(state.peer && state.peer.fb === t.fb);
      const r = rowShell(isOn);   // (the ghost rows in listGhost use the same shell)
      // the avatar opens that player's profile (the rest of the row opens the conversation)
      r.av.title = tr('Profili gör');
      r.av.append(avatarEl(t.av, t.uid || t.fb, 'av-sm'));
      r.av.onclick = (ev) => {
        ev.stopPropagation();
        safe(() => ui && ui._click && ui._click());
        import('./gchat-ui.js').then((g) => g.showPlayer(ui, { fb: t.fb, name: t.name, av: t.av || null, uid: t.uid || t.fb })).catch(() => {});
      };

      r.name.textContent = pn(t.name) || tr('Oyuncu');
      const timeStr = t.last && t.last.t ? fmtListTime(t.last.t) : '';
      if (timeStr) r.time.textContent = timeStr;
      else r.time.remove();

      const preview = t.last && t.last.text
        ? (t.last.me ? tr('Sen') + ': ' : '') + t.last.text
        : '';
      r.last.textContent = preview;
      const u = t.unread | 0;
      if (u > 0) r.bot.append(h('span', 'dm-badge', u > 99 ? '99+' : String(u)));

      r.row.onclick = () => {
        safe(() => ui && ui._click && ui._click());
        selectPeer({ fb: t.fb, name: t.name, av: t.av, uid: t.uid });
      };
      listEl.append(r.row);
    }
  };

  state.renderMsgs = (forceScroll = false) => {
    const nearEnd = forceScroll || (msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60);
    clearSkel(msgsEl);
    const pend = state.peer ? state.outbox.filter((o) => o.fb === state.peer.fb) : [];
    let prevDay = '';
    msgsEl.setAttribute('aria-busy', state.threadLoaded ? 'false' : 'true');
    if (!state.threadLoaded) {
      // until the conversation has come: its ghost bubbles (lines of mine still being sent stand below them)
      const known = state.peer ? state.threads.find((t) => t.fb === state.peer.fb) : null;
      msgsEl.append(...threadGhost(state.peer, known, pend.length > 0));
      if (known && known.last && known.last.t) prevDay = dayKey(known.last.t);
    } else {
      if (state.threadFetched && state.peer) keepShape(state.peer.fb, state.msgs);
      if (!state.msgs.length && !pend.length) {
        if (!state.threadErr) msgsEl.append(h('div', 'dm-empty-msgs', tr('Henüz mesaj yok.')));
        return;
      }
    }
    const items = pend.length ? state.msgs.concat(pend) : state.msgs;
    for (const m of items) {
      const ts = m.t || 0;
      if (ts) {
        const dk = dayKey(ts);
        if (dk && dk !== prevDay) {
          prevDay = dk;
          const d = dayShell();   // (the ghosts in threadGhost use the same shells)
          d.lab.textContent = fmtDay(ts);
          msgsEl.append(d.sep);
        }
      }
      const isPending = pend.includes(m);
      const b = bubShell(m.me, isPending ? ' dm-pending' : '');
      b.txt.textContent = m.text || '';
      if (ts) b.time.textContent = fmtTime(ts);
      else b.time.remove();
      msgsEl.append(b.row);
    }
    if (nearEnd) scrollMsgs();
  };

  async function selectPeer(p) {
    if (!p || !p.fb || p.fb === myFb) return;
    const same = !!(state.peer && state.peer.fb === p.fb);
    const known = state.threads.find((t) => t.fb === p.fb);
    state.peer = {
      fb: p.fb,
      name: p.name || (known && known.name) || '',
      av: p.av !== undefined ? p.av : (known ? known.av : null),
      uid: p.uid || (known && known.uid) || p.fb,
    };

    body.classList.add('dm-in-chat');
    emptyRight.classList.add('hidden');
    chatWrap.classList.remove('hidden');
    sayChatErr('');

    if (!same) {
      state.msgs = [];
      state.pending = null;
      state.threadLoaded = false;
      state.threadFetched = false;
      state.threadErr = '';
      state.peerBlocked = state.blockedSet.has(p.fb);
      inp.value = ''; updateCount();
    }

    if (known && (known.unread | 0) > 0) {
      const drop = known.unread | 0;
      known.unread = 0;
      setUnread(Math.max(0, unreadCount - drop));
    }

    state.renderHeader();
    renderFooter();
    state.renderList();
    state.renderMsgs(true);

    const seq = ++state.threadSeq;
    const targetFb = state.peer.fb;
    try {
      const data = await cloud.dmThread(targetFb);
      if (!alive() || seq !== state.threadSeq || !state.peer || state.peer.fb !== targetFb) return;
      state.threadLoaded = true;
      state.threadFetched = true;
      state.threadErr = '';
      if (data && data.peer) {
        state.peer = {
          fb: data.peer.fb || targetFb,
          name: data.peer.name || state.peer.name,
          av: data.peer.av !== undefined ? data.peer.av : state.peer.av,
          uid: data.peer.uid || state.peer.uid || targetFb,
        };
        const trItem = state.threads.find((t) => t.fb === targetFb);
        if (trItem) {
          if (state.peer.name) trItem.name = state.peer.name;
          if (state.peer.av !== undefined) trItem.av = state.peer.av;
          if ((trItem.unread | 0) > 0) {
            const drop = trItem.unread | 0;
            trItem.unread = 0;
            setUnread(Math.max(0, unreadCount - drop));
          }
        }
      }
      state.msgs = Array.isArray(data && data.msgs) ? data.msgs.slice() : [];
      state.peerBlocked = !!(data && data.blocked);
      if (state.peerBlocked) state.blockedSet.add(targetFb);
      else state.blockedSet.delete(targetFb);
      setUserBlocked(targetFb, state.peerBlocked);
      state.renderHeader();
      renderFooter();
      state.renderList();
      state.renderMsgs(true);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { if (alive()) scrollMsgs(); });
      }
      if (!state.peerBlocked && !document.documentElement.classList.contains('touch')) {
        safe(() => inp.focus());
      }
    } catch (e) {
      if (!alive() || seq !== state.threadSeq) return;
      state.threadLoaded = true;
      state.threadErr = errText(e);
      sayChatErr(state.threadErr);
      state.renderMsgs(false);
    }
  }

  state.loadList = async (opts = {}) => {
    const seq = ++state.listSeq;
    if (!opts.quiet) sayListErr('');
    try {
      const data = await cloud.dmList();
      if (!alive() || seq !== state.listSeq) return;
      state.listLoaded = true;
      state.listErr = '';
      sayListErr('');
      const blocked = Array.isArray(data && data.blocked) ? data.blocked : [];
      state.blockedSet = new Set(blocked);
      setBlockedUsers(blocked);
      let totalUnread = Number(data && data.unread) | 0;
      const list = Array.isArray(data && data.threads) ? data.threads.map((t) => ({ ...t })) : [];
      // If a thread is open right now, keep it read even if dmList raced ahead of dmThread
      if (state.peer) {
        const cur = list.find((t) => t.fb === state.peer.fb);
        if (cur && (cur.unread | 0) > 0) {
          totalUnread = Math.max(0, totalUnread - (cur.unread | 0));
          cur.unread = 0;
        }
        if (!state.threadLoaded) {
          state.peerBlocked = state.blockedSet.has(state.peer.fb);
          state.renderHeader();
          renderFooter();
        }
      }
      state.threads = list;
      skelKeep(LIST_KEY, Math.min(LIST_MAX, list.length));   // (the next opening's ghost rows: as many, 0 included)
      setUnread(totalUnread);
      state.renderList();
    } catch (e) {
      if (!alive() || seq !== state.listSeq) return;
      const first = !state.listLoaded;
      state.listLoaded = true;
      // (a quiet refresh that took over the first load and failed: the ghost rows give way to the error, never stay)
      if (!opts.quiet || first) {
        state.listErr = errText(e);
        sayListErr(state.listErr);
        state.renderList();
      }
    }
  };

  backBtn.onclick = () => {
    safe(() => ui && ui._click && ui._click());
    state.peer = null;
    state.msgs = [];
    state.pending = null;
    state.threadLoaded = false;
    state.threadFetched = false;
    state.threadErr = '';
    sayChatErr('');
    body.classList.remove('dm-in-chat');
    chatWrap.classList.add('hidden');
    emptyRight.classList.remove('hidden');
    state.renderList();
  };

  peerBtn.onclick = () => {
    if (!state.peer) return;
    safe(() => ui && ui._click && ui._click());
    const p = {
      fb: state.peer.fb,
      name: state.peer.name,
      av: state.peer.av || null,
      uid: state.peer.uid || state.peer.fb,
    };
    import('./gchat-ui.js').then((g) => g.showPlayer(ui, p)).catch(() => {});
  };

  blockBtn.onclick = async () => {
    if (!state.peer) return;
    safe(() => ui && ui._click && ui._click());
    const target = { ...state.peer };
    const next = !state.peerBlocked;
    if (next) {
      const ok = await ask({
        title: tr('Oyuncuyu Engelle'),
        text: tr('{0} engellensin mi? Sana özel mesaj gönderemez.', pn(target.name) || tr('Oyuncu')),
        ok: tr('Engelle'),
        danger: true,
      });
      if (!ok || !alive() || !state.peer || state.peer.fb !== target.fb) return;
    }
    withBusy(blockBtn, async () => {
      sayChatErr('');
      try {
        const r = await cloud.dmBlock(target.fb, next);
        if (!alive()) return;
        const isBlocked = r && typeof r.blocked === 'boolean' ? r.blocked : next;
        if (isBlocked) state.blockedSet.add(target.fb);
        else state.blockedSet.delete(target.fb);
        setUserBlocked(target.fb, isBlocked);
        if (isBlocked && typeof document !== 'undefined') {
          document.querySelectorAll('.invite-card').forEach((c) => {
            if (c.dataset && c.dataset.fb === target.fb) c.remove();
          });
        }
        if (state.peer && state.peer.fb === target.fb) {
          state.peerBlocked = isBlocked;
          state.renderHeader();
          renderFooter();
        }
      } catch (e) {
        if (!alive()) return;
        sayChatErr(errText(e));
      }
    });
  };

  form.onsubmit = (ev) => {
    ev.preventDefault();
    if (!state.peer || state.peerBlocked) return;
    const raw = inp.value.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const text = raw.slice(0, MAX_LEN);
    const target = { ...state.peer };

    // (owner 2026-12-11: "mesaj hemen gitsin, akıcı bir şekilde yazmaya devam edebilelim") the message shows at once as
    // pending and is sent in the background, one after another in order; the box stays free to type the next one
    sayChatErr('');
    state.outbox.push({ t: Date.now(), text, me: true, fb: target.fb, target });
    inp.value = '';
    updateCount();
    state.renderMsgs(true);
    safe(() => inp.focus());
    drain();
  };

  const drain = async () => {
    if (state.sending) return;
    state.sending = true;
    try {
      while (state.outbox.length && alive()) {
        const o = state.outbox[0], target = o.target, text = o.text;
        try {
          const sent = await cloud.dmSend(target.fb, text, { name: target.name, av: target.av });
          if (!alive()) return;
          state.outbox.shift();
          const msg = (sent && typeof sent === 'object')
            ? { t: sent.t || Date.now(), text: sent.text != null ? sent.text : text, me: true }
            : { t: Date.now(), text, me: true };
          if (state.peer && state.peer.fb === target.fb) {
            state.msgs.push(msg);
            state.threadLoaded = true;
            state.threadErr = '';
            state.renderMsgs(false);
          }
          state.upsertThread(target, msg, false);
          state.renderList();
        } catch (e) {
          if (!alive()) return;
          // this one and the ones queued after it for the same player failed: give the text back to the box (if it is empty)
          const failed = state.outbox.filter((x) => x.fb === target.fb);
          state.outbox = state.outbox.filter((x) => x.fb !== target.fb);
          if (state.peer && state.peer.fb === target.fb) {
            if (!inp.value) { inp.value = failed.map((x) => x.text).join(' ').slice(0, MAX_LEN); updateCount(); }
            sayChatErr(errText(e));
            state.renderMsgs(false);
          } else {
            safe(() => ui && ui.toast && ui.toast(tr('Mesaj gönderilemedi.') + ' ' + (pn(target.name) || '') + ': ' + clipToast(text, 40), 'warn'));
          }
        }
      }
      if (alive()) state.loadList({ quiet: true });
    } finally {
      state.sending = false;
    }
  };

  state.renderList();
  state.loadList();
  if (peer && peer.fb && peer.fb !== myFb) {
    selectPeer(peer);
  }

  return { close: state.close };
}

export default { openMessages, dmIn, refreshDmUnread, dmUnread, isUserBlocked, setBlockedUsers, setUserBlocked };
