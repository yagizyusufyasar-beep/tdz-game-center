// Aevum - the "Çevrimiçi Oyuncular" panel on the right of the multiplayer screen and the lobby: everyone signed in
// with the game open, each with "Davet Et" (no need to be friends), and "Herkesi Davet Et" for everyone in the menus.
// An invite needs a room: without one, a room is opened first and its lobby shown. All names go in via textContent.
import { avatarEl } from './cloud-ui.js';
import { levelOf } from '../rank.js';
import { tr, pn } from '../i18n.js';
import { withBusy, showBusy } from './busy.js';
import { openable } from './friends-ui.js';
import { inviteWaitSec, markInviteSent, bindInviteCooldown } from './invite-guard.js';

import { clearSkel, skelKeep, ghost, ghostText, ghostW, ghostAv } from './skeleton.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
// Ghost rows while the list loads (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler gelir...
// çerçeve oynuyor"): the real row's elements and classes (draw() below), only the data frosted, as many rows as the list
// had last time; a list that was empty then shows its empty text's ghost. ui.js _onlinePanel builds the same rows for its
// stand-in (_opGhosts there): keep the two alike.
// the rows the list had last time, 0 included (skelN would make it at least 1); null = never loaded in this browser
const lastN = (key) => { try { const v = localStorage.getItem('aevum.skel.' + key); return v != null && isFinite(+v) ? Math.max(0, +v | 0) : null; } catch (e) { return null; } };
const keepN = (key, n) => { if (lastN(key) !== n) skelKeep(key, n); };
function ghostRow(i) {
  const r = h('div', 'op-row');
  const av = h('span', 'fr-av'), dot = h('i', 'fr-dot'); dot.style.visibility = 'hidden';   // (the state dot is data)
  av.append(ghostAv('av av-sm'), dot);
  const t = h('span', 'fr-txt'), nm = h('b', 'fr-name'), sub = h('small', 'fr-sub');
  nm.append(ghostText(ghostW(i, 88))); sub.append(ghostText(ghostW(i + 1, 92), 8));
  t.append(nm, sub);
  const b = h('button', 'mbtn small op-inv', tr('Davet Et')); b.type = 'button'; b.disabled = true; b.tabIndex = -1;
  r.append(av, t, b);
  return ghost(r);
}
function ghostRows(list) {
  const n = lastN('online') ?? 3;
  if (!n) { const e = h('div', 'prof-dim op-empty'); e.append(ghostText(170)); list.append(ghost(e)); return; }
  for (let i = 0; i < Math.min(8, n); i++) list.append(ghostRow(i));
}
// the count pill's ghost: as wide as the digits of the last count
const ghostCount = () => ghostText(8 * String(lastN('online') ?? 3).length, 10);
const safe = (fn, fb) => { try { return fn(); } catch (e) { console.warn(e); return fb; } };
const errText = (e) => (e && e.message) || String(e || tr('Hata'));
const STATE_TR = { menu: tr('Menüde'), sp: tr('Tek oyunculu maçta'), mp: tr('Çok oyunculu maçta') };
const REFRESH_MS = 8000;

// last "invite everyone" (individual 60 s cooldowns are shared via friends-ui.js)
let allAt = 0, allCode = '';

// the lobby we are in (a normal room with a code), or a new room opened for the invite
async function roomFor(ui) {
  const s = ui.lobbySession;
  if (s && s.state && s.state.code) return s;
  if (ui._roomForP) return ui._roomForP;
  ui._roomForP = (async () => {
    const n = await ui._mpSession();
    await n.host();
    ui.showLobby(n);
    return n;
  })().finally(() => { ui._roomForP = null; });
  return ui._roomForP;
}
// uids of the humans already seated in the lobby
const seated = (ui) => new Set(((ui.lobbySession && ui.lobbySession.state && ui.lobbySession.state.slots) || []).filter((s) => s.kind === 'human' && s.uid).map((s) => s.uid));

// -> the panel element (it refreshes itself while it is on screen)
export function onlinePanel(ui) {
  const cloud = ui.app.cloud;
  const wrap = h('aside', 'online-panel panel');
  if (!cloud || !cloud.loggedIn) return wrap;
  const head = h('div', 'op-head');
  const count = h('span', 'op-count'); count.append(ghostCount());   // (owner 2026-12-14: frosted while the list loads)
  head.append(h('span', 'op-title', tr('Çevrimiçi Oyuncular')), count);
  const all = h('button', 'mbtn small primary op-all', tr('Herkesi Davet Et')); all.type = 'button';
  const msg = h('div', 'op-msg hidden'); msg.setAttribute('role', 'status');
  const list = h('div', 'op-list'); ghostRows(list);
  // (owner 2026-11-20: the list grew with every player and pushed the menu off the screen) only the rows scroll; the
  // wheel over them scrolls the list and nothing behind the menu
  list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  wrap.append(head, all, msg, list);
  const say = (t, good) => { msg.textContent = t || ''; msg.className = 'op-msg' + (t ? '' : ' hidden') + (good ? ' ok' : ''); };

  let players = [];
  const pending = new Set();   // fb of the invites on their way: the list is redrawn meanwhile, their buttons keep the ring
  const hasRoom = () => !!(ui.lobbySession && ui.lobbySession.state && ui.lobbySession.state.code);
  const meEntry = () => {
    const prof = safe(() => ui.app.getProfile(), null);
    const fb = (cloud.user && cloud.user.uid) || '';
    if (!prof && !fb) return null;
    return {
      fb,
      uid: (prof && prof.uid) || '',
      name: (prof && prof.name) || tr('Oyuncu'),
      av: (prof && prof.avatar) || null,
      tp: (cloud.tp && cloud.tp.tp) | 0,
      s: 'menu',
      self: true,
    };
  };
  const draw = () => {
    const inRoom = seated(ui);
    const code = ui.lobbySession && ui.lobbySession.state && ui.lobbySession.state.code;
    const me = meEntry();
    const shown = me && !players.some((p) => p.fb && p.fb === me.fb) ? [me, ...players] : players;
    count.textContent = String(shown.length);
    const free = players.filter((p) => p.s === 'menu' && !inRoom.has(p.uid)).length;
    const wait = allAt && Date.now() - allAt < 120000 && allCode === code;
    all.disabled = !free || !!wait;
    all.title = !free ? tr('Menüde bekleyen davet edilebilecek oyuncu yok') : wait ? tr('Herkese davet gitti; 2 dakikada bir gönderilebilir') : tr('Menüde olan herkese oda davetini gönderir ({0} kişi)', free);
    keepN('online', shown.length);   // (the latest count: the next ghost list opens with as many rows)
    clearSkel(list);
    for (const p of shown) {
      const r = h('div', 'op-row' + (p.self ? ' mine' : '') + (p.s !== 'menu' ? ' busy' : ''));
      const av = h('span', 'fr-av'); av.append(avatarEl(p.av, p.uid, 'av-sm'), h('i', 'fr-dot on' + (p.s !== 'menu' ? ' busy' : ''), ''));
      const t = h('span', 'fr-txt');
      const nm = h('b', 'fr-name', pn(p.name) || tr('Oyuncu'));
      if (p.self) nm.append(' ', h('small', 'op-self', tr('(sen)')));
      openable(ui, [av, nm], { fb: p.fb, name: p.name, av: p.av, uid: p.uid, tp: p.tp });
      t.append(nm, h('small', 'fr-sub', (STATE_TR[p.s] || STATE_TR.menu) + ' · ' + tr('Sv {0}', levelOf(p.tp | 0).level)));
      r.append(av, t);
      if (inRoom.has(p.uid)) r.append(h('span', 'fr-tag', tr('Odada')));
      else if (!p.self) {
        const b = h('button', 'mbtn small op-inv', tr('Davet Et')); b.type = 'button';
        b.title = (p.name ? tr('Oda davetini {0} gönderir', p.name) : tr('Oda davetini oyuncuya gönderir')) + (p.s !== 'menu' ? tr(' (şu an maçta)') : '');
        bindInviteCooldown(b, p.fb);
        if (pending.has(p.fb)) showBusy(b);
        b.onclick = () => {
          if (inviteWaitSec(p.fb) > 0) { bindInviteCooldown(b, p.fb); return; }
          safe(() => ui._click());
          if (pending.has(p.fb)) return;
          pending.add(p.fb);
          say(hasRoom() ? '' : tr('Oda kuruluyor...'), true);   // (without a room, one is opened first)
          withBusy(b, async () => {
            try {
              const s = await roomFor(ui);
              const r2 = await cloud.invite(p.fb, s.state.code);
              markInviteSent(p.fb);
              if (r2.online) bindInviteCooldown(b, p.fb);
              else { b.textContent = tr('Çevrimdışı'); b.disabled = true; }
              if (wrap.isConnected) say('', false);
              safe(() => ui._lobbyNote?.(r2.online ? tr('{0} davet edildi; kabul edince lobiye girer.', p.name || tr('Oyuncu')) : tr('{0} az önce çıktı.', p.name || tr('Oyuncu'))));
            } catch (e) { say(tr('Davet edilemedi: {0}', errText(e)), false); }
          }).finally(() => { pending.delete(p.fb); if (!b.isConnected && wrap.isConnected) draw(); });
        };
        r.append(b);
      }
      list.append(r);
    }
    if (!players.length) list.append(h('div', 'prof-dim op-empty', tr('Şu an senden başka çevrimiçi oyuncu yok.')));
  };
  all.onclick = () => {
    safe(() => ui._click());
    say(hasRoom() ? '' : tr('Oda kuruluyor...'), true);
    withBusy(all, async () => {
      try {
        const s = await roomFor(ui);
        const inRoom = seated(ui);
        const skip = players.filter((p) => inRoom.has(p.uid)).map((p) => p.fb);
        const r = await cloud.inviteAll(s.state.code, skip);
        allAt = Date.now(); allCode = s.state.code;
        for (const p of players) if (p.s === 'menu' && !skip.includes(p.fb)) markInviteSent(p.fb, allAt);
        const t = r.sent ? tr('{0} oyuncuya davet gitti; kabul edenler lobiye girer.', r.sent) : tr('Davet edilecek kimse kalmadı.');
        safe(() => ui.toast('✉ ' + t, r.sent ? 'good' : 'warn'));
        safe(() => ui._lobbyNote?.(t));
        all.disabled = true;
        if (wrap.isConnected) { say(t, true); draw(); }
      } catch (e) { if (wrap.isConnected) say(errText(e), false); else safe(() => ui.toast(errText(e), 'warn')); }
    });
  };
  const load = async () => {
    try { players = (await cloud.onlinePlayers()).players; } catch (e) { if (!players.length) { list.textContent = errText(e); count.textContent = '-'; } return; }
    if (wrap.isConnected) draw();
  };
  load();
  const timer = setInterval(() => { if (!wrap.isConnected) { clearInterval(timer); return; } load(); }, REFRESH_MS);
  return wrap;
}

export default { onlinePanel };
