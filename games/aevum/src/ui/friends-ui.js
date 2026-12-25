// Aevum - friends: the "Arkadaşlar" screen (my friends with online status, registered players, search by name),
// the invite panel of the lobby and the incoming invite card. Room codes keep working as before; an invite only
// sends the code to a friend, who joins with one click. All names go in via textContent.
import { avatarEl, tpText } from './cloud-ui.js';
import { levelOf } from '../rank.js';
import { ask } from './ask.js';
import { tr } from '../i18n.js';
import { withBusy, busyOn } from './busy.js';
import { clearSkel, skelKeep, ghost, ghostText, ghostW, ghostAv } from './skeleton.js';
import { INVITE_COOLDOWN_MS, inviteWaitSec, markInviteSent, bindInviteCooldown, isUserBlocked } from './invite-guard.js';

export { INVITE_COOLDOWN_MS, inviteWaitSec, markInviteSent, bindInviteCooldown };
export const INVITE_TTL_MS = 90000;
const recvInviteAt = new WeakMap();  // ui -> Map(senderKey -> timestamp (ms))

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
const safe = (fn, fb) => { try { return fn(); } catch (e) { console.warn(e); return fb; } };
// (a handler that returns a promise puts its button in the working state: src/ui/busy.js)
const btn = (cls, text, fn) => { const b = h('button', cls, text); b.type = 'button'; b.onclick = (ev) => busyOn(b, fn(ev)); return b; };
const errText = (e) => (e && e.message) || String(e || tr('Hata'));

// a name that opens the player's card (gchat-ui showPlayer: profile, "Mesaj Gönder"); ui = the game UI
export function openable(ui, elts, card) {
  if (!ui || !card || !/^[A-Za-z0-9]{1,128}$/.test(String(card.fb || ''))) return;
  const tpVal = card.tp != null && Number.isFinite(Number(card.tp)) && Number(card.tp) >= 0 ? Math.floor(Number(card.tp)) : null;
  const go = (ev) => { if (ev) ev.stopPropagation(); import('./gchat-ui.js').then((g) => g.showPlayer(ui, { fb: card.fb, name: card.name, av: card.avatar || card.av || null, uid: card.uid || '', tp: tpVal })).catch((e) => console.warn('[profile]', e)); };
  for (const e of elts) {
    if (!e) continue;
    e.classList.add('pl-open'); e.title = tr('Profil'); e.setAttribute('role', 'button'); e.tabIndex = 0;
    e.onclick = go;
    e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(ev); } };
  }
}

// ---------- loading ghosts ----------
// (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler gelir... çerçeve oynuyor"): while a list
// loads it shows ghost rows built by the same shell as its real rows (src/ui/skeleton.js ghost), as many as it showed the
// last time, or a ghost of its empty message if it was empty then; the panel keeps its size and only the data fills in.
// How many rows a list showed the last time (stored by skelKeep), 0 included: skelN never gives 0, and an empty list
// shows its empty message, not rows. def = before the first load.
function lastN(key, def, max) {
  try { const v = localStorage.getItem('aevum.skel.' + key); if (v != null && v !== '' && isFinite(+v)) return Math.max(0, Math.min(max, +v | 0)); } catch (e) { /* private mode */ }
  return def;
}
// a ghost row's button: the real classes and caption, disabled
const ghostBtn = (cls, text) => { const b = h('button', cls, text); b.type = 'button'; b.disabled = true; b.tabIndex = -1; return b; };
// a fixed text as frosted bars, one per word at about its width (px = its font size; a letter of the menu font averages
// 0.46 em) with the text's own spaces between, so that it wraps onto as many lines as the text would
function ghostPhrase(text, px = 13) {
  const out = [];
  for (const w of String(text).trim().split(/\s+/)) { if (out.length) out.push(' '); out.push(ghostText(Math.max(4, Math.round(w.length * px * 0.46)))); }
  return out;
}
// an empty list's message; as a loading ghost (g) the same element with bars in place of its text
const emptyMsg = (tag, cls, text, g) => { const e = h(tag, cls); if (g) ghost(e).append(...ghostPhrase(text)); else e.textContent = text; return e; };
// a text, or a node in place of the text (a ghost's bar)
const put = (e, v) => { if (v != null && typeof v === 'object') e.append(v); else if (v != null) e.textContent = String(v); return e; };

const FR_AV = 'av-md';   // (the row's avatar size: avatarEl adds it to 'av', the ghost's circle takes the same)
// the player row's shell, shared by a real row and its ghost so the two cannot drift apart: div.fr-row > span.fr-av
// (avatar, online dot unless online is null) + span.fr-txt (b.fr-name, small.fr-sub) + span.fr-acts
function rowShell(avatar, online, name, sub, actions) {
  const r = h('div', 'fr-row');
  const av = h('span', 'fr-av'); av.append(avatar);
  if (online != null) av.append(h('i', 'fr-dot' + (online ? ' on' : ''), ''));
  const nm = put(h('b', 'fr-name'), name);
  const t = h('span', 'fr-txt'); t.append(nm, put(h('small', 'fr-sub'), sub));
  const a = h('span', 'fr-acts'); for (const x of actions) a.append(x);
  r.append(av, t, a);
  return { r, av, nm };
}
// one player row: avatar, name (+ stats), online dot, actions
function row(card, { online, actions = [], sub, ui }) {
  const { r, av, nm } = rowShell(avatarEl(card.avatar, card.fb, FR_AV), online, card.name,
    sub != null ? sub : (online == null ? '' : online ? tr('Çevrimiçi') : tr('Çevrimdışı')) + (card.games ? (online == null ? '' : ' · ') + tr('{0} maç · {1} zafer', card.games, card.wins) : ''), actions);
  openable(ui, [av, nm], card);
  return r;
}
// its loading ghost (i = its place in the list): a frosted avatar, bars for the name and the line under it, the row's
// buttons with their real captions (ghostBtn); no online dot (that is data, and it takes no room)
function ghostRow(i, actions) {
  return ghost(rowShell(ghostAv('av ' + FR_AV), null, ghostText(ghostW(i, 110), 12), ghostText(ghostW(i + 4, 130), 10), actions).r);
}

// ---------- the Arkadaşlar screen ----------
export function menuFriends(ui, note) {
  askNotify();
  const cloud = ui.app.cloud;
  if (!cloud || !cloud.loggedIn) { ui._menuMain(); return; }
  const box = ui._menuBox('');
  box.classList.add('friends');
  // (owner 2026-12-13: the back button sits in the top-left corner, above the two scrolling lists, not at the bottom)
  const back = ui._mbtn(box, '‹ ' + tr('Geri'), () => ui._menuMain(), 'small');
  back.style.cssText = 'position:absolute;top:14px;left:14px;width:auto;margin:0;z-index:2';
  box.style.position = 'relative';
  ui.quietShown = ui.quietInvites || 0;
  ui.quietInvites = 0;
  const heading = h('h2', '', tr('Arkadaşlar'));
  const badge = ui.quietInviteBadge = h('small', 'mpnote', tr('Sessiz davetler · {0}', ui.quietShown));
  badge.hidden = !ui.quietShown;
  heading.append(' ', badge);
  box.append(heading,
    h('div', 'mpnote', tr('Arkadaşlarını ekle; çevrimiçi olanları tek tıkla oyununa davet et.')));
  const msg = h('div', 'mperr' + (note ? ' prof-ok' : ' hidden'), note || ''); msg.setAttribute('role', 'status'); box.append(msg);
  const say = (t, good) => { msg.textContent = t; msg.className = 'mperr' + (good ? ' prof-ok' : ''); };

  // my friends
  box.append(h('h3', 'prof-h', tr('Arkadaşlarım')));
  const mine = h('div', 'fr-list'); box.append(mine);   // (both lists open with their loading ghosts: drawMine / drawAll(true) below)
  // find players
  box.append(h('h3', 'prof-h', tr('Oyuncu Bul')));
  const form = h('form', 'fr-search');
  const inp = h('input', 'mpinput'); inp.placeholder = tr('Kullanıcı adı'); inp.maxLength = 20; inp.setAttribute('aria-label', tr('Kullanıcı adı ara'));
  inp.onkeydown = (ev) => ev.stopPropagation();
  const go = h('button', 'mbtn small', tr('Ara')); go.type = 'submit';
  form.append(inp, go); box.append(form);
  const found = h('div', 'fr-list'); box.append(found);
  box.append(h('h3', 'prof-h', tr('Kayıtlı Oyuncular')));
  const all = h('div', 'fr-list fr-scroll'); box.append(all);

  // (friendsOk / playersOk: the list came from the server, so its length is worth remembering for the next ghost)
  let friends = [], friendsOk = false, onl = new Set(), friendSet = new Set();
  // g: the loading ghost instead (as many rows as last time, or the empty message's ghost)
  const drawMine = (g) => {
    if (!g) { if (friendsOk) skelKeep('friends', friends.length); clearSkel(mine); }
    const n = g ? lastN('friends', 0, 12) : friends.length;
    if (!n) { mine.append(emptyMsg('div', 'prof-empty', tr('Henüz arkadaşın yok. Aşağıdan oyuncu ekleyebilirsin.'), g)); return; }
    if (g) { for (let i = 0; i < n; i++) mine.append(ghostRow(i, [ghostBtn('mbtn small primary', tr('Davet Et')), ghostBtn('lb-x', '✕')])); return; }
    const sorted = friends.slice().sort((a, b) => (onl.has(b.fb) - onl.has(a.fb)) || a.name.localeCompare(b.name, 'tr'));
    for (const f of sorted) {
      const inv = btn('mbtn small primary', tr('Davet Et'), () => inviteFromMenu(ui, f, say, inv));
      inv.disabled = !onl.has(f.fb);
      inv.title = onl.has(f.fb) ? tr('Bir oda kurar ve {0} oyuncusunu davet eder', f.name) : tr('Şu an çevrimdışı');
      bindInviteCooldown(inv, f.fb, { canEnable: () => onl.has(f.fb) });
      const rm = btn('lb-x', '✕', () => {
        Promise.resolve(ask({ title: tr('Arkadaşı Çıkar'), text: tr('{0} arkadaş listenden çıkarılsın mı?', f.name), ok: tr('Çıkar'), danger: true })).then((yes) => {
          if (!yes) return;
          withBusy(rm, async () => {
            const r = await cloud.removeFriend(f.fb);
            if (!r.ok) { say(r.error, false); return; }
            friends = friends.filter((x) => x.fb !== f.fb); friendSet.delete(f.fb); drawMine(); drawAll();
          });
        });
      });
      rm.title = tr('Listeden çıkar');
      mine.append(row(f, { online: onl.has(f.fb), actions: [inv, rm], ui }));
    }
  };
  const addBtn = (c) => {
    if (friendSet.has(c.fb)) return h('span', 'fr-tag', tr('✔ Arkadaşın'));
    const b = btn('mbtn small', tr('+ Ekle'), async () => {
      const r = await cloud.addFriend(c);
      if (!r.ok) { say(r.error, false); return; }
      friends.push(c); friendSet.add(c.fb);
      say(tr('{0} arkadaş listene eklendi.', c.name), true);
      refreshOnline(); drawMine(); drawAll(); drawFound();
    });
    return b;
  };
  let players = [], playersOk = false, foundCard = null;
  const drawAll = (g) => {
    if (!g) { if (playersOk) skelKeep('players', players.length); clearSkel(all); }
    const n = g ? lastN('players', 5, 6) : players.length;   // (6 rows already fill the list's 300 px)
    if (!n) { all.append(emptyMsg('div', 'prof-empty', tr('Başka kayıtlı oyuncu yok.'), g)); return; }
    if (g) { for (let i = 0; i < n; i++) all.append(ghostRow(i, [ghostBtn('mbtn small', tr('+ Ekle'))])); return; }
    for (const c of players) all.append(row(c, { online: onl.has(c.fb), actions: [addBtn(c)], ui }));
  };
  const drawFound = () => { found.textContent = ''; if (foundCard) found.append(row(foundCard, { online: onl.has(foundCard.fb), actions: [addBtn(foundCard)], ui })); };
  form.onsubmit = (ev) => {
    ev.preventDefault(); safe(() => ui._click());
    const q = inp.value.trim(); if (!q) return;
    withBusy(go, async () => {
      try {
        foundCard = await cloud.findPlayer(q);
        if (!foundCard) say(tr('"{0}" adında bir oyuncu yok.', q), false);
        else if (foundCard.fb === cloud.user.uid) { foundCard = null; say(tr('Bu sensin.'), true); }
        else { say('', true); msg.className = 'mperr hidden'; }
        drawFound();
      } catch (e) { say(tr('Aranamadı: {0}', errText(e)), false); }
    });
  };
  const refreshOnline = async () => {
    try { onl = await cloud.online([...new Set([...friends, ...players].map((c) => c.fb))]); } catch (e) { onl = new Set(); }
    try { friends = await cloud.friends(); friendsOk = true; } catch (e) { /* keep previous list */ }
    if (!box.isConnected) return;
    drawMine(); drawAll(); drawFound();
  };
  drawMine(true); drawAll(true);
  (async () => {
    try { friends = await cloud.friends(); friendsOk = true; } catch (e) { friends = []; say(tr('Arkadaş listesi alınamadı: {0}', errText(e)), false); }
    friendSet = new Set(friends.map((f) => f.fb));
    drawMine();
    try { players = await cloud.players(); playersOk = true; } catch (e) { players = []; all.textContent = tr('Oyuncu listesi alınamadı ({0}). Adıyla arayabilirsin.', errText(e)); }
    if (players.length || all.querySelector('.skel-ghost')) drawAll();
    await refreshOnline();
    // online status stays fresh while the screen is open
    const t = setInterval(() => { if (!box.isConnected) { clearInterval(t); return; } refreshOnline(); }, 10000);
  })();
}

// "Davet Et" on the friends screen: open a room, invite the friend, show the lobby
async function inviteFromMenu(ui, f, say, b) {
  if (inviteWaitSec(f.fb) > 0) { bindInviteCooldown(b, f.fb, { canEnable: () => true }); return; }
  safe(() => ui._click());
  say(tr('Oda kuruluyor...'), true);   // (the button shows its ring meanwhile: the btn factory)
  try {
    const s = await ui._mpSession();
    await s.host();
    ui.showLobby(s);
    const r = await ui.app.cloud.invite(f.fb, s.state.code);
    markInviteSent(f.fb);
    bindInviteCooldown(b, f.fb, { canEnable: () => true });
    safe(() => ui.toast(r.online ? '✉ ' + tr('{0} davet edildi.', f.name) : tr('{0} şu an çevrimdışı.', f.name), r.online ? 'good' : 'warn'));
    safe(() => ui._lobbyNote?.(r.online ? tr('{0} davet edildi; kabul edince lobiye girer.', f.name) : tr('{0} şu an çevrimdışı.', f.name)));
  } catch (e) { say(tr('Davet edilemedi: {0}', errText(e)), false); }
}

// ---------- the lobby's invite panel ----------
// online friends with a "Davet Et" button; refreshes every 10 s while the lobby is open
export function lobbyInvites(ui, session) {
  const cloud = ui.app.cloud;
  const wrap = h('div', 'lb-invite');
  if (!cloud || !cloud.loggedIn) return wrap;
  const head = h('div', 'lb-invite-h'); head.append(h('span', '', tr('Arkadaşını davet et')));
  const list = h('div', 'lb-invite-list');
  wrap.append(head, list);
  let friends = null;
  // a friend's chip, shared by a real one and its ghost: span.lb-friend > avatar (av-sm), span (name), button
  const chip = (avatar, name, b) => { const c = h('span', 'lb-friend'); c.append(avatar, put(h('span', ''), name), b); return c; };
  // no friends at all: a note and the "Arkadaş ekle" link; nobody to invite: a note. g: their loading ghosts
  const noFriends = (g) => {
    list.append(emptyMsg('span', 'prof-dim', tr('Henüz arkadaşın yok. '), g));
    list.append(g ? ghost(ghostBtn('acc-link', tr('Arkadaş ekle'))) : btn('acc-link', tr('Arkadaş ekle'), () => { safe(() => session.close()); ui.lobbySession = null; menuFriends(ui); }));
  };
  const noneOnline = (g) => list.append(emptyMsg('span', 'prof-dim', tr('Davet edilebilecek çevrimiçi arkadaşın yok. Soldaki listeden herkesi davet edebilirsin.'), g));
  // the list's loading ghost: what it showed the last time (no friends / nobody online / n chips), so the lobby keeps its
  // size when the list comes ('friends' is the friends screen's count too: the same list)
  const drawGhost = () => {
    if (!lastN('friends', 0, 12)) { noFriends(true); return; }
    const n = lastN('invites', 0, 12);
    if (!n) { noneOnline(true); return; }
    for (let i = 0; i < n; i++) list.append(ghost(chip(ghostAv('av av-sm'), ghostText(ghostW(i, 64)), ghostBtn('mbtn small', tr('Davet Et')))));
  };
  const draw = async () => {
    if (!wrap.isConnected && friends) return false;
    try { if (!friends) friends = await cloud.friends(); } catch (e) { list.textContent = tr('Arkadaş listesi alınamadı.'); return true; }
    if (!friends.length) {
      skelKeep('friends', 0);
      clearSkel(list);
      noFriends(false);
      return true;
    }
    let onl = new Set();
    try { onl = await cloud.online(friends.map((f) => f.fb)); } catch (e) { /* shown as offline */ }
    try { friends = await cloud.friends(); } catch (e) { /* keep previous list */ }
    // (friends already in the room are not offered: match by verified account uid first, name only for unverified slots)
    const humanSlots = ((session.state && session.state.slots) || []).filter((s) => s.kind === 'human' && s.peer);
    const inRoomFbs = new Set(humanSlots.map((s) => s.fb).filter(Boolean));
    const inRoomNames = new Set(humanSlots.filter((s) => !s.fb).map((s) => String(s.name).toLocaleLowerCase('tr')));
    clearSkel(list);
    const on = friends.filter((f) => onl.has(f.fb) && !inRoomFbs.has(f.fb) && !inRoomNames.has(String(f.name).toLocaleLowerCase('tr')));
    skelKeep('friends', friends.length); skelKeep('invites', on.length);
    if (!on.length) { noneOnline(false); return true; }
    for (const f of on) {
      const b = btn('mbtn small', tr('Davet Et'), async () => {
        if (inviteWaitSec(f.fb) > 0) { bindInviteCooldown(b, f.fb); return; }
        safe(() => ui._click());
        const code = session.state && session.state.code;
        if (!code) return;
        try {
          const r = await cloud.invite(f.fb, code);
          markInviteSent(f.fb);
          if (r.online) bindInviteCooldown(b, f.fb);
          else { b.textContent = tr('Çevrimdışı'); b.disabled = true; }
        } catch (e) { b.textContent = tr('Gönderilemedi'); }
      });
      list.append(chip(avatarEl(f.avatar, f.fb, 'av-sm'), f.name, b));
      bindInviteCooldown(b, f.fb);
    }
    return true;
  };
  drawGhost();
  draw();
  const t = setInterval(async () => { if (!wrap.isConnected || ui.lobbySession !== session) { clearInterval(t); return; } await draw(); }, 10000);
  return wrap;
}

// ---------- an incoming invite ----------
// Dismiss any open invite popup matching room `code` (e.g. player joined via lobby Join button or room closed).
export function dismissInvite(ui, code) {
  const want = String(code || '').trim().toUpperCase();
  if (!want || typeof document === 'undefined') return 0;
  const host = ui?.root || document.body;
  const stack = host?.querySelector?.('.invites') || document.querySelector?.('.invites');
  if (!stack) return 0;
  let removed = 0;
  for (const c of stack.querySelectorAll('.invite-card')) {
    if (String(c.dataset?.code || '').toUpperCase() === want) {
      if (typeof c._close === 'function') c._close();
      else c.remove();
      removed++;
    }
  }
  if (!stack.querySelector('.invite-card')) stack.remove();
  return removed;
}

// Reconcile open invite cards against room lists the client already fetched (zero extra requests):
// - drop any card past its client expiry timestamp
// - drop any card whose room moved to liveRooms (match already started)
// - track public rooms once seen in openRooms, and drop the card if that room later disappears
export function syncInvitesWithRooms(ui, openRooms, liveRooms) {
  if (typeof document === 'undefined') return 0;
  const host = ui?.root || document.body;
  const stack = host?.querySelector?.('.invites') || document.querySelector?.('.invites');
  if (!stack) return 0;
  const openSet = new Set();
  for (const r of Array.isArray(openRooms) ? openRooms : []) {
    const k = String(r?.code || '').trim().toUpperCase();
    if (k) openSet.add(k);
  }
  const liveSet = new Set();
  for (const r of Array.isArray(liveRooms) ? liveRooms : []) {
    const k = String(r?.code || '').trim().toUpperCase();
    if (k) liveSet.add(k);
  }
  const now = Date.now();
  let removed = 0;
  for (const c of stack.querySelectorAll('.invite-card')) {
    const code = String(c.dataset?.code || '').toUpperCase();
    if (!code) continue;
    const expired = c._expiresAt != null && now >= c._expiresAt;
    const started = liveSet.has(code);
    const inOpen = openSet.has(code);
    if (inOpen) c._seenInRooms = true;
    const gone = !inOpen && !!c._seenInRooms;
    if (expired || started || gone) {
      if (typeof c._close === 'function') c._close();
      else c.remove();
      removed++;
    }
  }
  if (!stack.querySelector('.invite-card')) stack.remove();
  return removed;
}

// m: {type:'invite', code, from: {fb, name, av, tp}}
export function showInvite(ui, m) {
  if (ui?.app?.net) return;   // never show during a live multiplayer session
  if (!m || m.type !== 'invite' || !/^[A-Z0-9]{5}$/.test(m.code || '') || !m.from) return;
  const curCode = String(ui?.lobbySession?.state?.code || ui?.lobbySession?.room || '').toUpperCase();
  if (curCode && curCode === m.code) return;   // already in that room
  const now = Date.now();
  const ttlMs = Number.isFinite(m.ttlMs) && m.ttlMs > 0 ? m.ttlMs : INVITE_TTL_MS;
  const expiresAt = Number.isFinite(m.expiresAt) ? m.expiresAt : (Number.isFinite(m.at) ? m.at + ttlMs : now + ttlMs);
  if (expiresAt <= now) return;   // already expired
  const senderFb = m.from.fb ? String(m.from.fb) : '';
  if (senderFb && (isUserBlocked(senderFb) || ui?.blockedUsers?.has?.(senderFb))) return;
  const senderKey = senderFb || m.from.uid || m.from.name || '';
  if (ui && typeof ui === 'object' && senderKey) {
    let seen = recvInviteAt.get(ui);
    if (!seen) { seen = new Map(); recvInviteAt.set(ui, seen); }
    const prev = seen.get(senderKey);
    if (prev != null && now - prev < INVITE_COOLDOWN_MS) return;
    seen.set(senderKey, now);
  }
  if (ui.settings?.blockInvites) {
    const badge = ui.quietInviteBadge;
    if (badge?.isConnected) {
      badge.textContent = tr('Sessiz davetler · {0}', ++ui.quietShown);
      badge.hidden = false;
    } else ui.quietInvites = (ui.quietInvites || 0) + 1;
    return;
  }
  const host = ui.root || document.body;
  let stack = host.querySelector('.invites');
  if (!stack) { stack = h('div', 'invites'); host.append(stack); }
  const inGame = !!(ui?.mode === 'hud' && ui?.app?.game && !ui.app.demo && !ui.app.net);
  stack.classList.toggle('in-game', inGame);
  for (const c of stack.querySelectorAll('.invite-card')) if (c.dataset.code === m.code) { if (typeof c._close === 'function') c._close(); else c.remove(); }
  if (!host.querySelector('.invites')) host.append(stack);   // (closing the last card takes the empty stack away)
  const card = h('div', 'invite-card panel');
  card.dataset.code = m.code;
  card._expiresAt = expiresAt;
  card._seenInRooms = false;
  if (senderFb) card.dataset.fb = senderFb;
  card.setAttribute('role', 'alertdialog');
  const top = h('div', 'invite-top');
  top.append(avatarEl(m.from.av, m.from.uid, 'av-md'));
  const t = h('div', 'invite-txt');
  const fromNm = h('b', '', m.from.name || tr('Bir oyuncu'));
  t.append(fromNm, h('span', '', tr(' seni oyununa davet ediyor')));
  openable(ui, [fromNm], { fb: m.from.fb, name: m.from.name, av: m.from.av, uid: m.from.uid, tp: m.from.tp });
  const L = levelOf(m.from.tp | 0);
  t.append(h('small', '', tr('Seviye {0}', L.level) + ' · ' + tpText(m.from.tp | 0)));
  top.append(t);
  const acts = h('div', 'invite-acts');
  let closed = false, timer = null, visHandler = null;
  const close = () => {
    if (closed) return;
    closed = true;
    if (timer) { clearTimeout(timer); timer = null; }
    if (visHandler && typeof document !== 'undefined') { document.removeEventListener('visibilitychange', visHandler); visHandler = null; }
    card.remove();
    if (!stack.querySelector('.invite-card')) stack.remove();
  };
  card._close = close;
  const yes = btn('mbtn small primary', tr('Katıl'), async () => {
    safe(() => ui._click());
    const app = ui.app;
    if (app.net) { if (!(await ask({ title: tr('Davete Katıl'), text: tr('Şu an çok oyunculu bir maçtasın. Ondan çıkıp davete katılmak istiyor musun?'), ok: tr('Katıl') }))) return; safe(() => app.leaveMultiplayer()); }
    else if (app.game && !app.demo) {
      if (!app.game.over) {
        if (!(await ask({ title: tr('Davete Katıl'), text: app.game.cfg?.tutorial ? tr('Öğretici kapanacak (öğretici kaydedilmez). Davete katılınsın mı?') : tr('Oyunun kapanacak (otomatik kayıt alınır). Davete katılınsın mı?'), ok: tr('Katıl') }))) return;
        if (!app.game.cfg?.tutorial) await Promise.resolve(safe(() => app.saveGame('auto'))).catch(() => {});
      }
      safe(() => app.toMenu());
    }
    if (ui.lobbySession) { safe(() => ui.lobbySession.close()); ui.lobbySession = null; }
    yes.textContent = tr('Katılınıyor...');
    try {
      const s = await ui._mpSession();
      await s.join(m.code);
      close();
      ui.showLobby(s);
    } catch (e) { yes.textContent = tr('Katıl'); t.append(h('small', 'mperr', tr('Katılınamadı: {0}', errText(e)))); }
  });
  const no = btn('mbtn small', tr('Reddet'), () => { safe(() => ui._click()); close(); });
  acts.append(yes, no);
  card.append(top, acts);
  stack.append(card);
  safe(() => (inGame && ui.app.audio?.play ? ui.app.audio.play('invite') : ui.app.audio?.ui('select')));
  // (owner 2026-11-25: an invite that came while the game was in another tab was lost) such a card waits until the player
  // is back and its time starts then; an invite whose room is gone or has started is still taken away (syncInvitesWithRooms)
  const schedule = () => {
    if (closed) return;
    const left = card._expiresAt - Date.now();
    if (left <= 0) { close(); return; }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (Date.now() >= card._expiresAt) close();
      else schedule();
    }, left);
  };
  let away = typeof document !== 'undefined' && !!document.hidden;
  if (away) card._expiresAt = Infinity; else schedule();
  if (typeof document !== 'undefined') {
    visHandler = () => {
      if (closed) return;
      if (!document.hidden) {
        if (away) { away = false; card._expiresAt = Date.now() + ttlMs; }
        if (Date.now() >= card._expiresAt) close();
        else schedule();
      }
    };
    document.addEventListener('visibilitychange', visHandler);
    if (document.hidden) {
      safe(() => ui.app.audio?.play('invite'));
      const who = m.from.name || tr('Bir oyuncu');
      safe(() => blinkTitle('🔔 ' + tr('{0} seni davet ediyor', who)));
      safe(() => { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { const n = new Notification('Aevum', { body: tr('{0} seni oyununa davet ediyor', who), tag: 'aevum-invite' }); n.onclick = () => { try { window.focus(); n.close(); } catch (e) { /* */ } }; } });
    }
  }
}

// (owner 2026-12-17) somebody started watching this match: a short card where invites show, gone by itself
export function showWatcherJoined(ui, w) {
  if (!w) return;
  const host = ui.root || document.body;
  let stack = host.querySelector('.invites');
  if (!stack) { stack = h('div', 'invites'); host.append(stack); }
  stack.classList.toggle('in-game', ui?.mode === 'hud');
  const card = h('div', 'invite-card panel watch-card');
  const top = h('div', 'invite-top');
  top.append(avatarEl(w.av, w.uid, 'av-md'));
  const t = h('div', 'invite-txt');
  const nm = h('b', '', w.name || tr('Bir izleyici'));
  t.append(nm, h('span', '', tr(' maçı izlemeye başladı')));
  if (w.fb) openable(ui, [nm], { fb: w.fb, name: w.name, av: w.av, uid: w.uid, tp: w.tp });
  top.append(t);
  card.append(top);
  stack.append(card);
  setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 400); }, 5000);
}

// the tab title blinks until the tab is shown again
let _blink = null;
function blinkTitle(msg) {
  if (_blink) return;
  const base = document.title; let on = false;
  _blink = setInterval(() => { if (!document.hidden) { clearInterval(_blink); _blink = null; document.title = base; return; } on = !on; document.title = on ? msg : base; }, 1000);
}
function askNotify() {
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); } catch (e) { /* */ }
}

export default { menuFriends, lobbyInvites, showInvite, dismissInvite, syncInvitesWithRooms, inviteWaitSec, markInviteSent, bindInviteCooldown, INVITE_COOLDOWN_MS, INVITE_TTL_MS };
