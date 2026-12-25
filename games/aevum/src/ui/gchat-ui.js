// Aevum - "Genel Sohbet": one chat room for everyone signed in, shown on the right of the main menu and on the
// multiplayer screen (owner 2026-11-26). Lines come from the game server (server.js /mp/gchat): the history when a panel
// opens, then each new line through the inbox long-poll the game already keeps (main.js -> gchatIn), so it costs no
// extra connection. Community rules are shown once before the first line. A name opens a small profile card with
// "Arkadaş Ekle" and "Davet Et". Every name and line goes in via textContent.
import { avatarEl, rankBadge, placementBadge } from './cloud-ui.js';
import { levelOf } from '../rank.js';
import { logChat, clipChat, FB_MAX, chatMax } from '../chatlog.js';
import { withMention, hasClaude, findMentions, hasMention, foldTr } from './mention.js';
import { inviteWaitSec, markInviteSent, bindInviteCooldown, isUserBlocked } from './invite-guard.js';
import { tr, pn } from '../i18n.js';
import { withBusy } from './busy.js';
import { skelBar, clearSkel, skelKeep, ghost, ghostText, ghostW, ghostAv } from './skeleton.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
// (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler gelir... çerçeve oynuyor") while data is on its
// way, the lists and the player card show ghosts: the real elements with their real classes, only the data frosted.
// gEl: an element of the real kind and classes with a frosted bar (width px, height px) in place of its text
const gEl = (tag, cls, w, hh) => { const e = h(tag, cls); e.append(ghostText(w, hh)); return e; };
// a ghost that keeps a text line's height (a zero-width character beside the bar): for places where a line of text comes
const gLine = (tag, cls, w, hh) => { const e = h(tag, cls, '\u200b'); e.append(ghostText(w, hh)); return e; };
// how many rows a list showed the last time (skelKeep writes it): unlike skelN a list that was empty stays 0
const keptN = (key, def, max) => {
  try { const v = localStorage.getItem('aevum.skel.' + key); if (v != null && v !== '' && isFinite(+v)) return Math.max(0, Math.min(max, +v | 0)); } catch (e) { /* private mode */ }
  return def;
};
const safe = (fn, fb) => { try { return fn(); } catch (e) { console.warn(e); return fb; } };
const errText = (e) => (e && e.message) || String(e || tr('Hata'));
const RULES_KEY = 'aevum.gchatRules';
const MAX = 80;

// the lines seen so far (kept while the page is open, shared by every panel) and the open panels' redraw functions
const lines = [];
let lastId = 0;
let fetched = false;   // the history has come back at least once (before that an empty list means "on its way", not "no lines")
const views = new Set();
const openPanels = new Set();
const MENTION_COOLDOWN_MS = 20000;
let lastMentionNoticeAt = -1e9;

function seenNames(excludeFb = '') {
  const out = [], seen = new Set(['claude']);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i];
    if (!m || !m.name) continue;
    if (excludeFb && m.fb && m.fb === excludeFb) continue;
    const nm = pn(m.name);
    if (!nm) continue;
    const f = foldTr(nm);
    if (!f || seen.has(f)) continue;
    seen.add(f);
    out.push(nm);
  }
  return out;
}

function isGchatOpen(ui) {
  for (const el of openPanels) {
    if (!el || !el.isConnected) { openPanels.delete(el); continue; }
    if (typeof el.closest === 'function' && el.closest('.hidden')) continue;
    if (ui && ui.mode === 'hud' && typeof el.closest === 'function' && !el.closest('.hud-gchat')) continue;
    return true;
  }
  return false;
}

function myIdentity(ui) {
  const cloud = ui && ui.app && ui.app.cloud;
  const fb = safe(() => cloud && cloud.user && cloud.user.uid, '') || '';
  const rawName = safe(() => (ui && ui.app && ui.app.getProfile && ui.app.getProfile()?.name) || (cloud && cloud.user && cloud.user.displayName) || '', '');
  return { fb, name: pn(rawName) || '' };
}

export function shouldNotifyMention(m, opts = {}) {
  if (!m || !m.text) return false;
  if (opts.enabled === false) return false;
  if (opts.inMpMatch) return false;
  if (opts.chatOpen) return false;
  if (opts.myFb && m.fb && m.fb === opts.myFb) return false;
  if (m.fb && (opts.blocked ? opts.blocked(m.fb) : isUserBlocked(m.fb))) return false;
  if (!opts.myName || !hasMention(m.text, opts.myName)) return false;
  const now = opts.now != null ? opts.now : Date.now();
  const last = opts.lastAt != null ? opts.lastAt : lastMentionNoticeAt;
  if (now - last < MENTION_COOLDOWN_MS) return false;
  return true;
}

function clipPreview(s, max = 80) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function showMentionNotice(ui, m) {
  if (typeof document === 'undefined' || !ui) return false;
  const host = ui.root || document.body;
  let stack = host.querySelector('.invites');
  if (!stack) { stack = h('div', 'invites'); host.append(stack); }
  stack.classList.toggle('in-game', ui.mode === 'hud');
  for (const c of stack.querySelectorAll('.gc-mention-card')) c.remove();
  const who = pn(m.name) || tr('Oyuncu');
  const card = h('div', 'invite-card panel watch-card dm-card gc-mention-card');
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.title = tr('Genel Sohbeti aç');
  const top = h('div', 'invite-top');
  top.append(avatarEl(m.av, m.uid, 'av-md'));
  const t = h('div', 'invite-txt');
  t.append(h('b', '', who), h('span', '', tr(' genel sohbette senden bahsetti')), h('small', '', clipPreview(m.text, 80)));
  top.append(t);
  card.append(top);
  let timer = 0;
  const close = () => { clearTimeout(timer); card.classList.add('out'); setTimeout(() => card.remove(), 400); };
  const go = (ev) => {
    if (ev) ev.stopPropagation();
    safe(() => ui._click && ui._click());
    card.remove();
    clearTimeout(timer);
    if (ui.mode === 'hud') {
      if (!ui.hudEl?.querySelector('.hud-gchat')) safe(() => ui._hudGchat && ui._hudGchat());
    } else {
      const tab = document.querySelector('.gc-room-panel .gc-tab:not(.on)');
      if (tab && tab.textContent === tr('Genel Sohbet')) safe(() => tab.click());
    }
  };
  card.addEventListener('click', go);
  card.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(ev); } });
  card.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  stack.append(card);
  const arm = () => { timer = setTimeout(close, 8000); };
  if (document.hidden) { const back = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', back); arm(); }; document.addEventListener('visibilitychange', back); } else arm();
  // in HUD mode main.js gchatPing stays silent, so play the existing message sound here
  if (ui.mode === 'hud') safe(() => ui.app && ui.app.audio && ui.app.audio.play('msg'));
  return true;
}

function add(arr) {
  let n = 0;
  for (const m of arr || []) {
    if (!m || typeof m.id !== 'number' || m.id <= lastId) continue;
    lines.push(m); lastId = m.id; n++;
  }
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  if (n) for (const v of views) safe(() => v());
  return n;
}
// a line pushed by the server through the inbox (main.js)
export function gchatIn(m, ui = null) {
  const added = add([m]);
  if (!added || !ui || !m) return;
  const { fb: myFb, name: myName } = myIdentity(ui);
  const inMpMatch = !!(ui.mode === 'hud' && ((ui.game && ui.game.mp && !ui.game.over) || (ui.app && ui.app.net && ui.game && !ui.game.over)));
  const now = Date.now();
  if (shouldNotifyMention(m, {
    enabled: !ui.settings || ui.settings.gchatMention !== false,
    inMpMatch,
    chatOpen: isGchatOpen(ui),
    myFb,
    myName,
    now,
    lastAt: lastMentionNoticeAt,
  })) {
    lastMentionNoticeAt = now;
    safe(() => showMentionNotice(ui, m));
  }
}
// (server.js gchatMaskOut) an account was banned: its lines already on screen get every letter as '*'
export function gchatMask(fb) {
  let n = 0;
  for (const m of lines) if (m.fb === fb && /[^\s*]/.test(m.text || '')) { m.text = String(m.text).replace(/\S/g, '*'); n++; }
  if (n) for (const v of views) safe(() => v());
}

const rulesOk = () => { try { return localStorage.getItem(RULES_KEY) === '1'; } catch (e) { return false; } };
const RULES = [
  'Herkese saygılı ol: hakaret, küfür, aşağılama ve kişisel saldırı yok.',
  'Irk, din, cinsiyet ya da kimlik üzerinden nefret söylemi yasak.',
  'Spam, flood ve reklam yapma; aynı şeyi tekrar tekrar yazma.',
  'Kendinin ya da başkasının kişisel bilgilerini (telefon, adres, şifre) paylaşma.',
  'Maç içi atışma oyunun tadı kadar; gerçek hayata ve kişiye taşıma.',
  'Kuralları çiğneyen hesaplar uyarısız olarak oyundan uzaklaştırılabilir.',
];

// a small overlay with a panel on the menu
// where a window goes: the menu layer, or #ui while a game hides the menu (a profile opened from the messages window in a game)
export function layerOf(ui) {
  const m = ui && ui.menuEl;
  if (m && m.getClientRects().length) return m;
  return document.getElementById('ui') || m || document.body;
}
let ovClose = null;   // the open overlay's close (a new one replaces it)
function overlay(ui, cls) {
  if (ovClose) safe(() => ovClose());
  document.querySelectorAll('.gc-ov').forEach((o) => o.remove());
  const ov = h('div', 'gc-ov');
  const p = h('div', 'gc-modal panel ' + (cls || ''));
  const x = h('button', 'news-x', '✕'); x.type = 'button'; x.title = tr('Kapat');
  const close = () => { ov.remove(); removeEventListener('keydown', key, true); removeEventListener('pointerdown', barDown, true); if (ovClose === close) ovClose = null; };
  const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
  // (review 2026-12-04) the menu's top bar stays usable over a window; pressing it closes the window first
  const barDown = (ev) => { if (ev.target && ev.target.closest && ev.target.closest('.m3-topbar')) close(); };
  addEventListener('pointerdown', barDown, true);
  ovClose = close;
  x.onclick = close;
  ov.onclick = (ev) => { if (ev.target === ov) close(); };
  addEventListener('keydown', key, true);
  p.append(x); ov.append(p); layerOf(ui).append(ov);
  return { p, close };
}

// the community rules; onOk: shown with "Kabul ediyorum" before the first line
export function showRules(ui, onOk) {
  const { p, close } = overlay(ui, 'gc-rules');
  p.append(h('h2', '', tr('Topluluk Kuralları')));
  const ul = h('ul', 'gc-rlist'); for (const r of RULES) ul.append(h('li', '', tr(r))); p.append(ul);
  p.append(h('p', 'gc-rnote', tr('Sohbet herkese açıktır ve kayıt altındadır. Uygunsuz bir şey görürsen @claude ile bildirebilirsin.')));
  if (onOk) {
    const b = h('button', 'mbtn primary', tr('Kabul ediyorum')); b.type = 'button';
    b.onclick = () => { try { localStorage.setItem(RULES_KEY, '1'); } catch (e) { /* ignore */ } close(); onOk(); };
    p.append(b);
  }
}

// a player's card: avatar, name, level, online state, games; "Mesaj Gönder", "Arkadaş Ekle" and "Davet Et"
// (owner 2026-12-04: "adamın üzerine tıkladığımda profil olsa, oradan özel mesaj gönderebilsem")
const PSTATE = { menu: 'Menüde', sp: 'Tek oyunculu maçta', mp: 'Çok oyunculu maçta' };
const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_R = 46;
const RING_C = Math.round(2 * Math.PI * RING_R * 100) / 100;
function levelRingEl() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pf-ring');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  const bg = document.createElementNS(SVG_NS, 'circle');
  bg.setAttribute('class', 'pf-ring-bg');
  bg.setAttribute('cx', '50'); bg.setAttribute('cy', '50'); bg.setAttribute('r', String(RING_R));
  const fg = document.createElementNS(SVG_NS, 'circle');
  fg.setAttribute('class', 'pf-ring-fg');
  fg.setAttribute('cx', '50'); fg.setAttribute('cy', '50'); fg.setAttribute('r', String(RING_R));
  fg.setAttribute('stroke-dasharray', String(RING_C));
  fg.setAttribute('stroke-dashoffset', String(RING_C));
  svg.append(bg, fg);
  return { svg, fg };
}
export async function showPlayer(ui, m) {
  m = Object.assign({}, m);
  safe(() => ui._click());
  const cloud = ui.app.cloud;
  // (2026-12-04) full profile window: hero header (avatar with level ring, name, rank, level, actions) + public body
  const { p, close } = overlay(ui, 'gc-prof gc-pfull');
  const top = h('div', 'gc-ptop');
  const avBox = h('span', 'gc-pav pf-avring');
  const ring = levelRingEl();
  const avInner = h('span', 'pf-avinner');
  const lvPill = h('span', 'pf-lvpill');
  const drawAv = () => { avInner.textContent = ''; avInner.append(avatarEl(m.av, m.uid, 'av-lg')); };
  drawAv();
  avBox.append(ring.svg, avInner, lvPill);
  top.append(avBox);

  const nm = h('div', 'gc-pname');
  const nmTop = h('div', 'gc-pnamerow');
  const nmB = h('b', '', pn(m.name) || tr('Oyuncu'));
  const lvRow = h('div', 'pf-lvrow');
  const lvEl = h('span', 'pf-lvtitle');
  const lvNext = h('span', 'pf-lvnext');
  lvRow.append(lvEl, lvNext);
  const live = h('div', 'gc-plive hidden');
  // (owner 2026-12-14: "yerleşim değişiyor") when the game server is asked, the level and online lines keep their place even
  // when it has no level or state to tell (an offline player, a failed answer): a blank line, so the name does not jump
  const headInfo = !!(cloud && cloud.loggedIn && typeof cloud.playerInfo === 'function' && m.fb);
  const profAsked = !!(cloud && cloud.loggedIn && typeof cloud.playerProfile === 'function' && m.fb);
  const hasTp = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;
  let tpKnown = hasTp(m.tp);
  if (tpKnown) m.tp = Math.floor(Number(m.tp));
  const setTp = (v) => {
    if (!hasTp(v)) return false;
    const n = Math.floor(Number(v));
    if (!tpKnown || n > (m.tp | 0)) { m.tp = n; tpKnown = true; return true; }
    return false;
  };
  let infoWait = false, profDone = !profAsked;   // (server / profile answers in flight: the level row keeps a bar)
  const drawHead = () => {
    nmTop.textContent = '';
    nmB.textContent = pn(m.name) || tr('Oyuncu');
    nmTop.append(nmB);
    if (m.rt) { const tb = rankBadge(m.rt, 'gc-tier'); if (tb) nmTop.append(tb); }
    else if (m.mpNeed) nmTop.append(placementBadge(m.mp, m.mpNeed, 'gc-tier'));   // (no tier yet: the placement progress)
    // (owner 2026-12-14: "yerleşim değişiyor") the game server always sends a tier or a placement count: its pill's place waits
    else if (infoWait) nmTop.append(gLine('span', 'rk-tier rk-unplaced gc-tier', 74, 8));
    if (m.own) nmTop.append(h('span', 'gc-own', tr('Geliştirici')));
    const lv = levelOf(m.tp | 0);
    const known = tpKnown;
    const waitLv = !known && (infoWait || !profDone);
    const blank = !known && !waitLv;
    const keepSpace = headInfo || profAsked;
    lvRow.classList.toggle('hidden', blank && !keepSpace); lvRow.classList.toggle('gc-pblank', blank && keepSpace); lvPill.classList.toggle('hidden', !known);
    lvNext.classList.toggle('gc-pblank', !known && waitLv);   // (kept, invisible: its line height stays)
    if (!known && waitLv) { lvEl.replaceChildren('\u00a0', skelBar(150, 11)); lvNext.textContent = '\u00a0'; return; }
    if (!known) { lvEl.textContent = '\u00a0'; lvNext.textContent = '\u00a0'; return; }
    lvPill.textContent = String(lv.level);
    lvEl.textContent = tr('Seviye {0} · {1}', lv.level, lv.rank);
    const rem = Math.max(0, lv.next - lv.tp);
    lvNext.textContent = tr('sonraki seviyeye {0} TP', rem);
    lvNext.title = tr('{0} TP', lv.tp);
  };
  const drawLv = () => {
    const lv = levelOf(m.tp | 0);
    const frac = tpKnown ? Math.max(0, Math.min(1, lv.frac || 0)) : 0;
    ring.fg.setAttribute('stroke-dashoffset', String(Math.round(RING_C * (1 - frac) * 100) / 100));
  };
  drawHead();
  drawLv();
  nm.append(nmTop, lvRow, live);
  top.append(nm);
  const acts = h('div', 'gc-pacts');
  top.append(acts);
  p.append(top);

  const msg = h('div', 'mperr hidden'); p.append(msg);
  const say = (t, good) => { msg.textContent = t; msg.className = 'mperr' + (good ? ' prof-ok' : ''); };
  const body = h('div', 'prof-body gc-pbody'); p.append(body);

  const me = cloud && cloud.user && cloud.user.uid;
  const isMe = !!(me && m.fb === me);
  const infoAsked = !!(cloud && cloud.loggedIn && typeof cloud.playerInfo === 'function' && m.fb);
  // (owner 2026-12-14) while the profile loads, the body shows its own sections as ghosts at their real sizes: the rank
  // card when the game server is asked (it always sends a placement count, so profile-ui's buildMpCard always makes one),
  // the full page when the player has played (a chat line's TP, a leaderboard row) or the short "not shared yet" one
  // when not, as many matches as this player's card showed the last time on this page
  const seen = m.fb ? profShape.get(m.fb) : null;
  if (profAsked) {
    body.append(...profileGhost({
      own: isMe,
      mp: infoAsked,
      placed: seen ? seen.placed : !!m.rt,
      pub: isMe || (seen ? seen.pub : m.played !== false),
      recs: seen ? seen.recs : 10,
    }));
  }
  // (owner 2026-12-14) what the game server tells (online state, level) keeps its place while it is on its way: a bar
  if (infoAsked && !isMe) { live.replaceChildren(h('span', '', '\u200b'), skelBar(110, 10)); live.classList.remove('hidden'); }
  if (infoAsked) { infoWait = true; drawHead(); }
  let pubData = null, infoData = null, puMod = null, cardData = null;
  // (owner 2026-12-14: "çerçeve oynuyor") the body is filled once both answers are in: the profile, and the game server's
  // card that puts the rank strip near the top; filled with the profile alone, the strip would come a moment later and
  // push every section under it down. An answer that fails counts as in (noInfo).
  const drawBody = () => {
    if (!p.isConnected || !profDone || infoWait) return;
    const render = (pu) => {
      if (!p.isConnected) return;
      pu.renderPublic(body, pubData, { info: infoData, own: isMe, card: cardData });
      if (m.fb) profShape.set(m.fb, { pub: !!pubData, recs: pubData && Array.isArray(pubData.r) ? pubData.r.length : 0, placed: !!(infoData && infoData.rt) });
    };
    if (puMod) { render(puMod); return; }
    import('./profile-ui.js').then((pu) => { puMod = pu; render(pu); }).catch((e) => {
      if (p.isConnected) { body.textContent = ''; body.append(h('div', 'prof-empty', errText(e))); }
    });
  };

  if (profAsked) {
    safe(() => cloud.playerProfile(m.fb).then((c) => {
      if (!p.isConnected) return;
      if (c && c.avatar && !m.av) { m.av = c.avatar; drawAv(); }
      if (c && c.name && !m.name) { m.name = c.name; drawHead(); }
      cardData = c || null;
      const finish = (lp) => {
        if (!p.isConnected) return;
        pubData = lp || (c ? c.pub : null);
        profDone = true;
        let lvRedo = false;
        if (pubData && pubData.s && setTp(pubData.s.tp)) lvRedo = true;
        else if (!tpKnown && !infoWait && cardData && (cardData.games | 0) === 0 && setTp(0)) lvRedo = true;
        if (lvRedo) { drawHead(); drawLv(); }
        else if (lvEl.querySelector('.skel-s') && !infoWait) drawHead();
        drawBody();
      };
      // own page: this browser's full history (fresher than the published copy)
      if (isMe) import('./profile-ui.js').then((pu) => { puMod = pu; return pu.ownPublic(ui.app); }).then(finish, () => finish(null));
      else finish(null);
    }).catch((e) => {
      if (!p.isConnected) return;
      // (review 2026-12-04) one's own page needs no cloud read: offline it still shows this browser's history
      const showErr = () => { if (p.isConnected) { body.textContent = ''; body.append(h('div', 'prof-empty', errText(e))); } };
      if (!isMe) { profDone = true; if (!infoWait && lvEl.querySelector('.skel-s')) drawHead(); showErr(); return; }
      import('./profile-ui.js').then((pu) => { puMod = pu; return pu.ownPublic(ui.app); })
        .then((lp) => { if (!p.isConnected) return; pubData = lp || null; profDone = true; drawBody(); }, showErr);
    }));
  } else { body.textContent = ''; body.append(h('div', 'prof-empty', cloud && cloud.loggedIn ? tr('Profil bulunamadı.') : tr('Profilleri görmek için giriş yap.'))); }

  // online state, rank and TP from the game server (used for both own profile and other players)
  if (cloud && cloud.loggedIn && typeof cloud.playerInfo === 'function' && m.fb) {
    const noInfo = () => {
      infoWait = false;
      if (!p.isConnected) return;
      if (!tpKnown && profDone && cardData && (cardData.games | 0) === 0 && setTp(0)) drawLv();
      if (live.querySelector('.skel-s')) live.classList.add('gc-pblank');
      drawHead(); drawBody();
    };
    const asked = safe(() => cloud.playerInfo(m.fb).then((r) => {
      if (!r) { noInfo(); return; }
      infoWait = false;
      if (!p.isConnected) return;
      infoData = r;
      if (!isMe) {
        live.textContent = '';
        live.append(h('i', 'gc-pdot' + (r.online ? ' on' : '') + (r.online && r.s && r.s !== 'menu' ? ' busy' : '')), h('span', '', r.online ? tr(PSTATE[r.s] || PSTATE.menu) : tr('Çevrimdışı')));
        live.classList.remove('hidden');
      }
      let redo = false, avRedo = false;
      if (r.rt && (r.rt !== m.rt || (r.rr != null && r.rr !== m.rr))) { m.rt = r.rt; m.rr = r.rr; redo = true; }   // (the server's current tier wins over the one a chat line carried)
      if (!r.rt && !m.rt && (r.mpNeed | 0) > 0 && m.mpNeed == null) { m.mp = r.mp | 0; m.mpNeed = r.mpNeed | 0; redo = true; }
      if (Number.isFinite(Number(r.rr)) && m.rr == null) { m.rr = r.rr; redo = true; }
      if (setTp(r.tp)) redo = true;
      else if (!tpKnown && profDone && cardData && (cardData.games | 0) === 0 && setTp(0)) redo = true;
      if (r.own && !m.own) { m.own = 1; redo = true; }
      if (!m.uid && r.uid) { m.uid = r.uid; avRedo = true; }
      if (!m.av && r.av) { m.av = r.av; avRedo = true; }
      if (redo) { drawHead(); drawLv(); }
      else if (lvEl.querySelector('.skel-s') && profDone) drawHead();   // (no level after all: the bar goes)
      if (avRedo) drawAv();
      if (profDone) drawBody();
    }).catch(noInfo));
    if (!asked) noInfo();   // (the request could not even start: the body must not wait for it)
  }

  if (isMe) {
    const edit = h('button', 'mbtn small', tr('Profili Düzenle')); edit.type = 'button';
    edit.onclick = () => { safe(() => ui._click()); close(); import('./profile-ui.js').then((pu) => pu.menuProfile(ui)).catch((e) => console.warn('[profile]', e)); };
    acts.append(edit, h('div', 'prof-dim pf-ownnote', tr('Diğer oyuncular seni böyle görür.')));
    return;
  }
  if (!m.fb || !cloud || !cloud.loggedIn) return;
  const card = { fb: m.fb, name: m.name, get avatar() { return m.av || null; } };   // (the avatar may arrive with the profile)

  const dm = h('button', 'mbtn small gc-pdm', tr('Mesaj Gönder')); dm.type = 'button';
  dm.onclick = () => {
    safe(() => ui._click());
    close();
    import('./dm-ui.js').then((d) => d.openMessages(ui, { fb: m.fb, name: m.name, av: card.avatar || m.av || null, uid: m.uid || '' })).catch((e) => console.warn('[dm]', e));
  };
  const add = h('button', 'mbtn small gc-padd', tr('+ Arkadaş Ekle')); add.type = 'button';
  const inv = h('button', 'mbtn small primary', tr('Davet Et')); inv.type = 'button';
  // (review 2026-12-04) not during a single-player game: a lobby would open over the running match
  acts.append(dm, add);
  if (!(ui._isInSinglePlayer && safe(() => ui._isInSinglePlayer()))) {
    acts.append(inv);
    bindInviteCooldown(inv, m.fb);
  }
  safe(() => cloud.friends().then((l) => { if (l.some((f) => f.fb === m.fb)) { add.disabled = true; add.textContent = tr('✔ Arkadaşın'); } }).catch(() => {}));
  add.onclick = () => {
    safe(() => ui._click());
    withBusy(add, async () => {
      const r = await cloud.addFriend(card);
      if (!r.ok) { say(r.error, false); return; }
      add.textContent = tr('✔ Arkadaşın'); add.disabled = true; say(tr('{0} arkadaş listene eklendi.', pn(m.name)), true);
    });
  };
  inv.onclick = () => {
    if (inviteWaitSec(m.fb) > 0) { bindInviteCooldown(inv, m.fb); return; }
    safe(() => ui._click()); say(tr('Oda kuruluyor...'), true);
    withBusy(inv, async () => {
      try {
        let s = ui.lobbySession;
        if (!(s && s.state && s.state.code)) { s = await ui._mpSession(); await s.host(); }
        const r = await cloud.invite(m.fb, s.state.code);
        markInviteSent(m.fb);
        close();
        if (ui.lobbySession !== s) ui.showLobby(s);
        safe(() => ui.toast(r.online ? '✉ ' + tr('{0} davet edildi.', pn(m.name)) : tr('{0} şu an çevrimdışı.', pn(m.name)), r.online ? 'good' : 'warn'));
      } catch (e) { say(tr('Davet edilemedi: {0}', errText(e)), false); }
    });
  };
}

// what a player's card showed the last time on this page (fb -> { pub, recs, placed }), so its ghost repeats it
const profShape = new Map();

// The public profile's body while it loads: renderPublic's sections (profile-ui.js) in its order, built from the same
// elements and classes, so every section has its real size; the fixed labels are the real ones, the data frosted.
// sh = { own, mp (the rank card comes), placed (with a rating), pub (a shared history), recs (recent matches) }.
// The counts are renderPublic's: 6 at-a-glance tiles, 10 achievement tracks (achievements.js ACHIEVEMENT_TRACKS) with
// 4 tiers each, 4 resources + 7 stats + the highest age in the totals, at most 10 matches (profile.js PUB_RECENT).
function profileGhost(sh) {
  // the rank strip (renderPublic: buildGoalCard on one's own page, buildMpCard when the game server answered)
  let strip = null;
  if (sh.own || sh.mp) {
    strip = h('div', 'pf-strip' + (sh.own && sh.mp ? ' two' : ''));
    if (sh.own) {
      const gc = h('div', 'pf-goalcard');
      const col = h('div', 'pf-goal-col');
      const pr = h('div', 'pf-goal-prog');
      pr.append(h('div', 'pf-bar'), gEl('span', 'pf-goal-num', 56, 9));
      col.append(gEl('div', 'pf-goal-line', 260, 10), pr);
      gc.append(h('span', 'pf-ico pf-goal-ico'), col);
      strip.append(gc);
    }
    if (sh.mp) {
      const mc = h('div', 'pf-mpcard');
      const left = h('div', 'pf-mp-left'), head = h('div', 'pf-mp-head');
      if (sh.placed) head.append(gEl('b', 'pf-mp-val', 46, 16), gEl('span', 'rk-tier pf-mptier', 34, 8));
      else head.append(gEl('span', 'rk-tier rk-unplaced pf-mptier', 70, 8));
      left.append(head, h('span', 'pf-mp-lbl', tr('Rank puanı')));
      const mid = h('div', 'pf-mp-mid');
      mid.append(h('div', 'pf-bar'), gEl('div', 'pf-mp-cap', 120, 8));
      const right = h('div', 'pf-mp-right');
      const kv = (lbl) => { const d = h('div', 'pf-mp-kv'); d.append(gEl('b', '', 48, 10), h('span', '', lbl)); return d; };
      if (sh.placed) right.append(kv(tr('Dereceli')));
      right.append(kv(tr('Çok oyunculu maç')));
      mc.append(left, mid, right);
      strip.append(mc);
    }
  }
  // no shared history: the strip and one line of text
  if (!sh.pub) return (strip ? [strip] : []).concat(gEl('div', 'prof-empty', 420, 10)).map(ghost);
  const out = [];

  // 1. at a glance: six tiles (the value, the real label, a small line under it where the real tile has one)
  const tile = (label, valEl, subW, cls) => {
    const d = h('div', 'pf-tile' + (cls ? ' ' + cls : ''));
    d.append(valEl, h('span', 'pf-tlbl', label));
    if (subW) d.append(gEl('small', 'pf-tsub', subW, 8));
    return d;
  };
  const ring = h('div', 'pf-wring'); const disc = ghostAv(''); disc.style.cssText = 'width:100%;height:100%'; ring.append(disc);
  const gm = h('b', 'pf-tval pf-gm'); gm.append(gEl('span', '', 58, 16));
  const pips = h('div', 'pf-pips'); pips.append(ghostText(92, 14));
  const gl = h('div', 'pf-glance');
  gl.append(tile(tr('Maç'), gEl('b', 'pf-tval', 40, 16), 84), tile(tr('Kazanma Oranı'), ring, 70, 'pf-tile-ring'),
    tile(tr('G / M'), gm), tile(tr('Toplam Süre'), gEl('b', 'pf-tval pf-tval-sm', 70, 13)),
    tile(tr('En Çok Oynanan'), gEl('b', 'pf-tval pf-tval-sm', 84, 13), 46), tile(tr('Son Form'), pips, 76, 'pf-tile-form'));
  out.push(gl);

  // 2. the rank strip
  if (strip) out.push(strip);

  // 3. achievements: the heading with its count, the medal cards (emblem, tier pips, name, progress)
  const ah = h('h3', 'prof-h pf-ach-h');
  ah.append(h('span', '', tr('Başarımlar')), gEl('span', 'pf-ach-cnt', 64, 9));
  const ag = h('div', 'pf-ach-grid');
  for (let i = 0; i < 10; i++) {
    const c = h('div', 'pf-ach');
    const top = h('div', 'pf-ach-top'), meta = h('div', 'pf-ach-meta'), tp = h('div', 'pf-ach-pips');
    for (let k = 0; k < 4; k++) tp.append(h('i', 'pf-apip'));
    meta.append(tp, gEl('span', 'pf-ach-tier', 34, 7));
    top.append(h('span', 'pf-ico pf-ach-emblem'), meta);
    const txt = h('div', 'pf-ach-txt');
    txt.append(gEl('b', '', ghostW(i, 86), 10), gEl('small', '', ghostW(i + 1, 64), 8));
    const prog = h('div', 'pf-ach-prog'), cap = h('div', 'pf-ach-cap');
    cap.append(gEl('span', 'pf-ach-nxt', 34, 7), gEl('span', 'pf-ach-num', ghostW(i + 2, 44), 7));
    prog.append(h('div', 'pf-bar'), cap);
    c.append(top, txt, prog);
    ag.append(c);
  }
  out.push(ah, ag);

  // 4. the totals: an icon, the real label, the value
  out.push(h('h3', 'prof-h', tr('Toplam İstatistikler')));
  const sg = h('div', 'pf-totals');
  const lbls = ['Yiyecek', 'Odun', 'Taş', 'Altın'].map((r) => tr('Toplanan {0}', tr(r))).concat(
    [tr('Eğitilen Birim'), tr('Kaybedilen Birim'), tr('Öldürülen Düşman'), tr('İnşa Edilen Bina'), tr('Kaybedilen Bina'),
      tr('Yıkılan Düşman Binası'), tr('Araştırma'), tr('En yüksek çağ')]);
  lbls.forEach((lbl, i) => {
    const d = h('div', 'pf-stat'), ic = h('span', 'pf-ico pf-stat-ico'), col = h('div', 'pf-stat-col');
    const sq = ghostAv(''); sq.style.cssText = 'width:24px;height:24px;border-radius:6px'; ic.append(sq);
    col.append(h('span', 'pf-stat-lbl', lbl), gEl('b', 'pf-stat-val', ghostW(i, 40), 10));
    d.append(ic, col);
    sg.append(d);
  });
  out.push(sg);

  // 5. the recent matches: result and map on the first line, the opponents under it, the date and length on the right
  out.push(h('h3', 'prof-h', tr('Son Maçlar')));
  if (!sh.recs) out.push(gEl('div', 'prof-empty', 300, 10));
  else {
    const list = h('div', 'prof-list pf-matches');
    for (let i = 0; i < sh.recs; i++) {
      const d = h('div', 'saveitem prof-item'), row = h('div', 'prof-row'), main = h('span', 'prof-main');
      const what = h('span', '', ' '); what.append(ghostText(ghostW(i, 190), 10));
      main.append(gEl('b', 'prof-res', 40, 10), what, h('br'), gEl('small', '', ghostW(i + 3, 150), 8));
      const when = h('small', 'prof-when');
      when.append(gEl('span', '', 64, 8), h('br'), gEl('span', '', 52, 8));
      row.append(main, when);
      d.append(row);
      list.append(d);
    }
    out.push(list);
  }
  return out.map(ghost);
}

const fmtTime = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const renderChatText = (s, names = null, myName = '') => {
  const sp = h('span', 'gc-text');
  const raw = String(s || '');
  const list = ['claude'];
  if (myName) list.push(myName);
  if (Array.isArray(names)) for (const n of names) list.push(n);
  const hits = findMentions(raw, list);
  if (!hits.length) { sp.append(document.createTextNode(raw)); return sp; }
  const myFold = myName ? foldTr(myName) : '';
  let prev = 0;
  for (const m of hits) {
    if (m.start > prev) sp.append(document.createTextNode(raw.slice(prev, m.start)));
    const isMe = !!(myFold && foldTr(m.name) === myFold);
    sp.append(h('span', isMe ? 'cmention cmention-me' : 'cmention', raw.slice(m.start, m.end)));
    prev = m.end;
  }
  if (prev < raw.length) sp.append(document.createTextNode(raw.slice(prev)));
  return sp;
};

// A chat line while the history is on its way (owner 2026-12-14): the real line's elements and classes (draw() in
// gchatPanel: the time, the name button, the level gem, the colon, the text) with the data frosted; every fourth one
// runs over two lines like a longer message.
const GTXT = [150, 96, 186, 64, 128, 170, 84, 118];
function ghostLine(i) {
  const r = h('div', 'gc-line lv-after');
  const n = h('button', 'gc-name'); n.type = 'button'; n.tabIndex = -1;
  n.append(ghostText(ghostW(i, 64), 10));
  const lb = h('span', 'gc-lv');
  lb.append(h('i', 'gc-gem'), gEl('b', '', 10, 7));
  const tx = h('span', 'gc-text');
  tx.append(ghostText(GTXT[i % GTXT.length], 10));
  if (i % 4 === 2) tx.append(h('br'), ghostText(GTXT[(i + 3) % GTXT.length] + 40, 10));
  r.append(gEl('span', 'gc-time', 30, 8), n, lb, h('span', 'gc-colon', ':'), tx);
  return ghost(r);
}

// subtle cozy name colours for menu2 (deterministic per player)
const NAME_COLS = ['#e6c26b', '#d99b66', '#9ec5e6', '#9cd4a4', '#d8a6cf', '#e3a691', '#b7c9e2', '#d2c28b'];
function nameCol(key) {
  let s = String(key || ''), x = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
  return NAME_COLS[x % NAME_COLS.length];
}

// -> the panel element (it keeps itself up to date while it is on screen)
export function gchatPanel(ui, opts) {
  const cloud = ui.app.cloud;
  if (!cloud || !cloud.loggedIn) return null;   // yerel mod: genel sohbet hesap gerektirir
  const colorNames = !!(opts && opts.colorNames);
  const showWeekly = !!(opts && opts.weekly);
  const wrap = h('aside', 'gchat panel');
  const head = h('div', 'gc-head');
  const title = h('span', 'gc-title', tr('Genel Sohbet'));
  const onBadge = h('span', 'gc-online hidden');
  const onDot = h('i', 'gc-ondot');
  const onNum = h('b', '', '');
  const onTot = h('span', 'gc-ontot', '');   // (owner 2026-12-04) "/ all" quieter than the online count
  onBadge.append(onDot, onNum, onTot);
  head.append(title, onBadge);
  let weeklyBox = null, weeklySec = null, wSub = null, tabWeekly = null, tabRanks = null;
  const rb = h('button', 'gc-rbtn', tr('Kurallar')); rb.type = 'button'; rb.onclick = () => { safe(() => ui._click()); showRules(ui); };
  head.append(rb);
  const list = h('div', 'gc-list');
  list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  // (owner 2026-12-02: "ikiye böl, üst genel sohbet, alt haftanın oyuncuları; tıklamak durumunda kalınmasın") the weekly
  // top list sits under the chat, always in view, with tabs for "Haftalık" (default) and "Sıralama" (Elo rating)
  if (showWeekly) {
    wrap.classList.add('gc-split');
    weeklySec = h('section', 'gc-wsec');
    const wh = h('div', 'gc-whead');
    // (owner 2026-12-04: "haftalık ve sıralama aynı kategori değil": the weekly TP list and the rank ladder are two lists of
    // their own, so the card's title is the switch: two peer headings, the shown one bright and underlined in gold)
    const wt = h('span', 'gc-wtitle');
    const wTabs = h('div', 'gc-wtabs');
    wTabs.setAttribute('role', 'tablist');
    tabWeekly = h('button', 'gc-wtab on', tr('Haftanın Oyuncuları'));
    tabWeekly.type = 'button'; tabWeekly.setAttribute('role', 'tab'); tabWeekly.setAttribute('aria-selected', 'true');
    tabRanks = h('button', 'gc-wtab', tr('Rank Sıralaması'));
    tabRanks.type = 'button'; tabRanks.setAttribute('role', 'tab'); tabRanks.setAttribute('aria-selected', 'false');
    wTabs.append(tabWeekly, tabRanks);
    wt.append(wTabs);
    wh.append(wt);
    wSub = h('div', 'gc-wsub', tr('Son 7 günde kazanılan TP'));
    weeklyBox = h('div', 'gc-weekly');
    weeklyBox.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
    weeklySec.append(wh, wSub, weeklyBox);
  }
  const form = h('form', 'gc-form');
  const inp = h('input', 'mpinput gc-inp');
  inp.maxLength = FB_MAX;
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  inp.placeholder = tr('Herkese yaz… (@claude: hata / öneri)');
  inp.setAttribute('aria-label', tr('Genel sohbete yaz'));
  inp.onkeydown = (ev) => ev.stopPropagation();
  inp.onkeyup = (ev) => ev.stopPropagation();
  const go = h('button', 'mbtn small primary gc-go', tr('Gönder')); go.type = 'submit';
  const msg = h('div', 'gc-msg hidden');
  form.append(withMention(inp, { names: () => seenNames(safe(() => cloud && cloud.user && cloud.user.uid, '')) }), go);
  wrap.append(head, list, msg, form);
  if (weeklySec) wrap.append(weeklySec);
  let loadWeekly = null;
  if (showWeekly && weeklyBox) {
    let wSeq = 0, wDone = false, rDone = false, wTab = 'weekly';
    // one leaderboard row: the rank, the avatar, the name, (rank list) the tier badge, the score. The rows that wait for
    // the list are this same row with the data frosted (the rank is the row's place, not data: it stays)
    const wRow = (rank, av, name, tier, score) => {
      const row = h('div', 'gc-wrow' + (rank <= 3 ? ' top' + rank : ''));
      row.append(h('span', 'gc-wrank', '#' + rank), av, name);
      if (tier) row.append(tier);
      row.append(score);
      return row;
    };
    // (owner 2026-12-14) while a list loads: as many ghost rows as it showed the last time (the server sends the top 50),
    // or the ghost of its empty text when it was empty, so the rows sit where the real ones come
    const W_KEY = { weekly: 'gc.weekly', ranks: 'gc.ranks' };
    const showWait = (kind) => {
      const n = keptN(W_KEY[kind], 10, 50), rk = kind === 'ranks';
      weeklyBox.textContent = '';
      if (!n) { weeklyBox.append(ghost(gEl('div', 'prof-dim gc-empty', 230, 10))); return; }
      for (let i = 0; i < n; i++) {
        weeklyBox.append(ghost(wRow(i + 1, ghostAv('av av-sm'), gEl('span', 'gc-wname', ghostW(i, 96), 10),
          rk ? gEl('span', 'rk-tier gc-wtier', 34, 8) : null, gEl('span', 'gc-wtp', rk ? 32 : 44, 10))));
      }
    };
    const bindRowProfile = (row, p) => {
      row.classList.add('clickable');
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.title = tr('Profili gör');
      const open = () => showPlayer(ui, {
        fb: p.fb || '',
        name: p.name,
        av: p.avatar || null,
        rt: p.tier || undefined,
        rr: p.r != null ? p.r : undefined,
        played: true,   // (on a leaderboard: has played, so the card's ghost is the full page)
      });
      row.onclick = open;
      row.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } };
    };
    const renderWeekly = (rows) => {
      clearSkel(weeklyBox);
      skelKeep(W_KEY.weekly, rows.length);
      if (!rows.length) { weeklyBox.append(h('div', 'prof-dim gc-empty', tr('Son 7 günde henüz TP kazanan oyuncu yok.'))); return; }
      rows.forEach((p, idx) => {
        const rank = idx + 1;
        const row = wRow(rank, avatarEl(p.avatar, p.name || String(rank), 'av-sm'), h('span', 'gc-wname', pn(p.name) || tr('Oyuncu')),
          null, h('span', 'gc-wtp', tr('{0} TP', p.tp | 0)));
        bindRowProfile(row, p);
        weeklyBox.append(row);
      });
    };
    const renderRanks = (rows) => {
      clearSkel(weeklyBox);
      skelKeep(W_KEY.ranks, rows.length);
      if (!rows.length) { weeklyBox.append(h('div', 'prof-dim gc-empty', tr('Henüz sıralamaya giren oyuncu yok.'))); return; }
      rows.forEach((p, idx) => {
        const rank = idx + 1;
        const row = wRow(rank, avatarEl(p.avatar, p.name || String(rank), 'av-sm'), h('span', 'gc-wname', pn(p.name) || tr('Oyuncu')),
          rankBadge(p.tier, 'gc-wtier'), h('span', 'gc-wtp', String(p.r | 0)));
        bindRowProfile(row, p);
        weeklyBox.append(row);
      });
    };
    loadWeekly = async () => {
      const seq = ++wSeq;
      if (!wDone) showWait('weekly');
      try {
        const data = cloud && cloud.weeklyTop
          ? await cloud.weeklyTop()
          : await fetch('/mp/weekly').then((r) => (r.ok ? r.json() : Promise.reject(new Error(tr('Sıralama alınamadı ({0}).', r.status)))));
        if (seq !== wSeq || wTab !== 'weekly') return;
        wDone = true;
        renderWeekly(Array.isArray(data && data.players) ? data.players : []);
      } catch (e) {
        if (seq !== wSeq || wTab !== 'weekly' || wDone) return;
        weeklyBox.textContent = '';
        weeklyBox.append(h('div', 'prof-dim gc-empty', errText(e)));
      }
    };
    const loadRanks = async () => {
      const seq = ++wSeq;
      if (!rDone) showWait('ranks');
      try {
        const data = cloud && cloud.rankTop
          ? await cloud.rankTop()
          : await fetch('/mp/ranks').then((r) => (r.ok ? r.json() : Promise.reject(new Error(tr('Sıralama alınamadı ({0}).', r.status)))));
        if (seq !== wSeq || wTab !== 'ranks') return;
        rDone = true;
        renderRanks(Array.isArray(data && data.players) ? data.players : []);
      } catch (e) {
        if (seq !== wSeq || wTab !== 'ranks' || rDone) return;
        weeklyBox.textContent = '';
        weeklyBox.append(h('div', 'prof-dim gc-empty', errText(e)));
      }
    };
    const setWTab = (next) => {
      if (next === wTab) return;
      safe(() => ui._click());
      wTab = next;
      const isW = wTab === 'weekly';
      if (tabWeekly) { tabWeekly.classList.toggle('on', isW); tabWeekly.setAttribute('aria-selected', String(isW)); }
      if (tabRanks) { tabRanks.classList.toggle('on', !isW); tabRanks.setAttribute('aria-selected', String(!isW)); }
      if (wSub) wSub.textContent = isW ? tr('Son 7 günde kazanılan TP') : tr('İnsan rakiplere karşı Rank puanı');
      if (isW) { wDone = false; loadWeekly(); } else { rDone = false; loadRanks(); }
    };
    if (tabWeekly) tabWeekly.onclick = () => setWTab('weekly');
    if (tabRanks) tabRanks.onclick = () => setWTab('ranks');
    loadWeekly();
    // (the list changes slowly: again every 5 minutes while the menu is open)
    const wt = setInterval(() => {
      if (wrap._shown && !wrap.isConnected) { clearInterval(wt); return; }
      if (!document.hidden && wrap.isConnected) { if (wTab === 'weekly') loadWeekly(); else loadRanks(); }
    }, 300000);
  }
  if (!cloud || !cloud.loggedIn) {
    list.append(h('div', 'prof-dim gc-empty', tr('Sohbet için giriş yap.')));
    form.classList.add('hidden');
    return wrap;
  }
  let msgT = 0;
  const say = (t, ok = false) => {
    clearTimeout(msgT);
    msg.textContent = t || '';
    msg.className = 'gc-msg' + (ok ? ' prof-ok' : '') + (t ? '' : ' hidden');
    if (t && ok) msgT = setTimeout(() => { msg.textContent = ''; msg.className = 'gc-msg hidden'; }, 4000);
  };
  const fmt = fmtTime;
  const renderText = renderChatText;
  let pending = null;   // {text, t, name, fb}: the line being sent
  let loadErr = '';     // the history request failed (shown while there is no line)
  const draw = () => {
    if (!wrap.isConnected) { if (wrap._shown) { views.delete(draw); openPanels.delete(wrap); } return; }   // (not on the page yet: drawn once it is)
    wrap._shown = true;
    openPanels.add(wrap);
    const { fb: myFb, name: myName } = myIdentity(ui);
    const known = seenNames('');
    const end = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    clearSkel(list);
    if (!lines.length && !pending) {
      // (owner 2026-12-01: the menu said "no messages" while the lines were still on their way) ghost lines until the
      // first answer (owner 2026-12-14): as many as the history had the last time (scrolled to the bottom like the real
      // ones), or the ghost of the empty text when it was empty; the empty text only for a history that really is empty
      if (loadErr) list.append(h('div', 'prof-dim gc-empty', loadErr));
      else if (fetched) list.append(h('div', 'prof-dim gc-empty', tr('Henüz mesaj yok. İlk merhabayı sen de.')));
      else {
        const n = keptN('gc.chat', 30, MAX);
        if (!n) list.append(ghost(gEl('div', 'prof-dim gc-empty', 240, 10)));
        for (let i = 0; i < n; i++) list.append(ghostLine(i));
      }
    }
    for (const m of lines) {
      const tagsMe = !!(myName && (!myFb || m.fb !== myFb) && hasMention(m.text, myName));
      const r = h('div', 'gc-line' + (m.own ? ' own' : '') + (tagsMe ? ' gc-mention-me' : ''));
      r.append(h('span', 'gc-time', fmt(m.t)));
      const dispName = pn(m.name) || tr('Oyuncu');
      const n = h('button', 'gc-name', dispName); n.type = 'button';
      if (colorNames) n.style.color = m.own ? '#f0cf7a' : nameCol(m.fb || m.name);
      n.title = tr('Profili gör · Shift+tık: etiketle');
      // (played: a line carries its sender's TP; none yet = no match finished, so the card's ghost is the short page)
      n.onclick = (ev) => {
        if (ev && ev.shiftKey) {
          ev.preventDefault();
          safe(() => ui._click());
          const cur = inp.value;
          const prefix = cur && !/\s$/.test(cur) ? cur + ' ' : cur;
          setInp(prefix + '@' + dispName + ' ');
          inp.focus();
          safe(() => inp.setSelectionRange(inp.value.length, inp.value.length));
          return;
        }
        showPlayer(ui, Object.assign({}, m, { played: (m.tp | 0) > 0 }));
      };
      r.append(n);
      // (owner 2026-12-04: "ranklar levellar genel sohbette gözükmesi lazım, motive etmesi için… sadece isminin sağında ayrı
      // olarak taş ve seviyesi… 2 nokta üst üsteden önce olması lazım") "Name ◆13: text": a small gem in the rank league's colour (grey before placement) and the
      // level, quieter than the name so the two never read as one; the league name is in the tooltip
      const lvN = (m.tp | 0) > 0 ? levelOf(m.tp | 0).level : 0;
      const rkB = m.rt ? rankBadge(m.rt, '') : null;
      if (lvN || rkB) {
        const lb = h('span', 'gc-lv');
        if (rkB) lb.dataset.rk = m.rt;
        lb.append(h('i', 'gc-gem'));
        const tip = [];
        if (lvN) { lb.append(h('b', '', String(lvN))); tip.push(tr('Seviye {0}', lvN)); }
        if (rkB) tip.push(rkB.textContent);
        lb.title = tip.join(' · ');
        // the name's colon moves behind the badge, so the badge belongs to the name and not to the message
        r.classList.add('lv-after');
        const col = h('span', 'gc-colon', ':');
        if (n.style.color) col.style.color = n.style.color;
        r.append(lb, col);
      }
      if (m.own) r.append(h('span', 'gc-own', tr('Geliştirici')));
      r.append(renderText(m.text, known, myName));
      list.append(r);
    }
    if (pending) {
      // (my line on its way to the server: shown at once, dimmed)
      const r = h('div', 'gc-line gc-pending');
      const n = h('span', 'gc-name', pending.name || tr('Oyuncu'));
      if (colorNames) n.style.color = nameCol(pending.fb || pending.name);
      r.append(h('span', 'gc-time', fmt(pending.t)), n, renderText(pending.text, known, myName));
      list.append(r);
    }
    if (end) list.scrollTop = list.scrollHeight;
  };
  views.add(draw);
  const loadOnline = () => {
    if (!cloud || typeof cloud.onlinePlayers !== 'function') return;
    cloud.onlinePlayers().then((r) => {
      if (!wrap.isConnected && wrap._shown) return;
      const n = ((r && (r.total ?? (r.players && r.players.length))) | 0) + 1;
      // (owner 2026-12-02) online / every account that ever signed in
      const all = r && r.accounts > 0 ? Math.max(r.accounts | 0, n) : 0;
      onNum.textContent = String(n);
      onTot.textContent = all ? '/ ' + all : '';
      onBadge.title = all ? tr('{0} oyuncu çevrimiçi, toplam {1} oyuncu', n, all) : tr('{0} oyuncu çevrimiçi', n);
      onBadge.classList.remove('hidden');
    }).catch(() => {});
  };
  const load = () => cloud.gchatLines(lastId).then((a) => { fetched = true; loadErr = ''; add(a); skelKeep('gc.chat', lines.length); if (!lines.length) draw(); }).catch((e) => { loadErr = errText(e); if (!lines.length) draw(); });
  requestAnimationFrame(() => { draw(); list.scrollTop = list.scrollHeight; });
  load();
  loadOnline();
  // (a line the inbox missed, e.g. during a reconnect) a light check every 20 s while the panel is shown
  const timer = setInterval(() => { if (wrap._shown && !wrap.isConnected) { clearInterval(timer); views.delete(draw); return; } if (!document.hidden) { load(); loadOnline(); } }, 20000);
  // (the box is emptied and the line shown at once, dimmed; the server's answer replaces it, an error puts the text back)
  const setInp = (v) => { inp.value = v; safe(() => inp.dispatchEvent(new Event('input'))); };
  const send = () => withBusy(go, async () => {
    const raw = inp.value.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const lim = chatMax(raw);
    if (raw.length > lim) { say(tr('{0} karakter sınırı aşıldı ({1} fazla)', lim, raw.length - lim)); inp.focus(); return; }
    const text = clipChat(raw);
    const fb = hasClaude(text);
    say('');
    const myName = safe(() => ui.app.getProfile()?.name, '') || '';
    pending = { text, t: Date.now(), name: myName, fb: safe(() => cloud.user.uid, '') };
    setInp(''); draw(); list.scrollTop = list.scrollHeight;
    try {
      const m = await cloud.gchatSend(text);
      pending = null;
      if (m) add([m]);
      draw();
      const name = (m && m.name) || myName || '?';
      safe(() => logChat({ room: 'GENEL', name, text, mine: true }));
      if (fb) say(tr('✔ Geri bildirimin geliştiriciye iletildi, teşekkürler!'), true);
      list.scrollTop = list.scrollHeight;
    } catch (e) { pending = null; draw(); if (!inp.value) setInp(text); say(errText(e)); }
    inp.focus();
  });
  form.onsubmit = (ev) => {
    ev.preventDefault();
    if (!inp.value.trim()) return;
    if (!rulesOk()) { showRules(ui, send); return; }
    send();
  };
  return wrap;
}

// Lobby chat panel: replaces general chat while inside a multiplayer room (owner 2026-12-02).
// Shows "Oda Sohbeti" by default with two top tab buttons to switch between room chat and general chat.
export function lobbyChatPanel(ui, room) {
  const wrap = h('aside', 'gchat panel gc-room-panel');
  const tabs = h('div', 'seg gc-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabRoom = h('button', 'gc-tab on', tr('Oda Sohbeti'));
  tabRoom.type = 'button'; tabRoom.setAttribute('role', 'tab'); tabRoom.setAttribute('aria-selected', 'true');
  const dot = h('i', 'gc-tdot hidden');
  tabRoom.append(dot);
  const tabGen = h('button', 'gc-tab', tr('Genel Sohbet'));
  tabGen.type = 'button'; tabGen.setAttribute('role', 'tab'); tabGen.setAttribute('aria-selected', 'false');
  tabs.append(tabRoom, tabGen);

  // room chat pane
  const roomPane = h('div', 'gc-pane gc-pane-room');
  const list = h('div', 'gc-list');
  list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  const msg = h('div', 'gc-msg hidden');
  const form = h('form', 'gc-form');
  const inp = h('input', 'mpinput gc-inp');
  inp.maxLength = FB_MAX;
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  inp.placeholder = tr('Odaya yaz… (@claude: hata / öneri)');
  inp.setAttribute('aria-label', tr('Oda sohbetine yaz'));
  inp.onkeydown = (ev) => ev.stopPropagation();
  inp.onkeyup = (ev) => ev.stopPropagation();
  const go = h('button', 'mbtn small primary gc-go', tr('Gönder')); go.type = 'submit';
  form.append(withMention(inp), go);
  roomPane.append(list, msg, form);

  let msgT = 0;
  const say = (t, ok = false) => {
    clearTimeout(msgT);
    msg.textContent = t || '';
    msg.className = 'gc-msg' + (ok ? ' prof-ok' : '') + (t ? '' : ' hidden');
    if (t && ok) msgT = setTimeout(() => { msg.textContent = ''; msg.className = 'gc-msg hidden'; }, 4000);
  };

  const drawRoom = () => {
    const end = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.textContent = '';
    const log = (room && room.log) || [];
    if (!log.length) {
      list.append(h('div', 'prof-dim gc-empty', tr('Henüz oda mesajı yok.')));
    } else {
      for (const m of log.slice(-MAX)) {
        const r = h('div', 'gc-line');
        if (m.t) r.append(h('span', 'gc-time', fmtTime(m.t)));
        r.append(h('span', 'gc-name gc-rname', pn(m.name) || '?'), renderChatText(m.text));
        list.append(r);
      }
    }
    if (end) list.scrollTop = list.scrollHeight;
  };

  const setInp = (v) => { inp.value = v; safe(() => inp.dispatchEvent(new Event('input'))); };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const raw = inp.value.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const lim = chatMax(raw);
    if (raw.length > lim) { say(tr('{0} karakter sınırı aşıldı ({1} fazla)', lim, raw.length - lim)); inp.focus(); return; }
    const text = clipChat(raw);
    setInp('');
    safe(() => room && room.send && room.send(text));
    if (hasClaude(text)) say(tr('✔ Geri bildirimin geliştiriciye iletildi, teşekkürler!'), true);
    else say('');
    list.scrollTop = list.scrollHeight;
    inp.focus();
  };

  // general chat pane (reuses existing gchatPanel)
  const genPane = h('div', 'gc-pane gc-pane-gen hidden');
  const genPanel = gchatPanel(ui);
  genPanel.classList.remove('panel');
  genPanel.classList.add('gc-embed');
  genPane.append(genPanel);

  let curTab = 'room';
  const setTab = (next) => {
    if (next === curTab) return;
    safe(() => ui._click());
    curTab = next;
    const isRoom = curTab === 'room';
    tabRoom.classList.toggle('on', isRoom);
    tabRoom.setAttribute('aria-selected', String(isRoom));
    tabGen.classList.toggle('on', !isRoom);
    tabGen.setAttribute('aria-selected', String(!isRoom));
    roomPane.classList.toggle('hidden', !isRoom);
    genPane.classList.toggle('hidden', isRoom);
    if (isRoom) {
      dot.classList.add('hidden');
      drawRoom();
      requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
    } else {
      const gl = genPanel.querySelector('.gc-list');
      if (gl) requestAnimationFrame(() => { gl.scrollTop = gl.scrollHeight; });
    }
  };
  tabRoom.onclick = () => setTab('room');
  tabGen.onclick = () => setTab('gen');

  if (room) {
    room.refresh = () => {
      if (!wrap.isConnected) return;
      drawRoom();
      if (curTab !== 'room') dot.classList.remove('hidden');
    };
  }

  wrap.append(tabs, roomPane, genPane);
  drawRoom();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { drawRoom(); list.scrollTop = list.scrollHeight; });
  return wrap;
}

export default { gchatPanel, lobbyChatPanel, gchatIn, shouldNotifyMention, showRules, showPlayer };
