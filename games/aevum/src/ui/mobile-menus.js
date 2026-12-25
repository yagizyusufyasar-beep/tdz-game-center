// Aevum phone menus (html.mobile only; src/ui/ui.js imports this module only when index.html set that class, so a
// desktop never runs a line of it). The phone gets its own app layout instead of the desktop screens squeezed down
// (owner 2026-12-19: "mobil tamamen farklı olsun ... yatayda bir mobil uygulama yapıyormuş gibi"):
//   - a navigation rail on the left (avatar, Oyna, Çok Oyunculu, Kayıtlar, Arkadaşlar, Sohbet, Ayarlar) in place of
//     the desktop top bar; every menu page sits right of it with a slim header (back chevron + title)
//   - a home screen of tiles, and a New Game screen of its own (map card + Başla on the left, three tabs of compact
//     rows on the right; long option lists open a side sheet)
//   - the other screens (multiplayer, lobby, saves, settings, profile, friends, updates) are the desktop builders'
//     own content inside the page, laid out for the phone by src/ui/mobile-menus.css; settings get tabs
// Every control calls the same UI / app methods the desktop screens call. Design: design/mobile/mock.html (v1).
import { safe, h, htmlEl, ensureCss, clickOf, frameDemoCamera, confirmLogout, buildMenuChat, warmMenuModules, SVG_GEAR, SVG_MAIL, SVG_BELL, SVG_FS, SVG_FS_EXIT, SVG_CHAT, SVG_USERS, SVG_HOME, SVG_LOGOUT, SVG_USER } from './menu-shared.js';
import { avatarEl, tpText } from './cloud-ui.js';
import { levelOf } from '../rank.js';
import { openNews, hasUnreadNews } from './news-ui.js';
import { menuUpdates, hasUnseen } from './updates-ui.js';
import { interruptedEntry } from './notice-ui.js';
import { ico } from '../icons.js';
import { tr } from '../i18n.js';
import { withBusy } from './busy.js';
import { mapPreview, previewClimate } from './map-preview.js';
import { AGES } from '../data.js';
import { LATEST } from '../changelog.js';
import { nemesisCard } from './menu3.js';
import { nemesisAllows, nemesisPatch } from './nemesis-limits.js';

const CSS_ID = 'aevum-mobile-menus-css';
const SVG_BACK = '<svg class="md-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>';
const SVG_X = '<svg class="md-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>';
const SVG_DOWN = '<svg class="md-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.4 8.6 4 10l8 8 8-8-1.4-1.4L12 15.2z"/></svg>';
const SVG_SAVE = '<svg class="md-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 2v5h9V5zm5 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>';
const SVG_SWORD2 = '<svg class="md-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 3H3v3.2l7.1 7.1-2.2 2.2-1.4-1.4-1.4 1.4 2.1 2.1-2.4 2.4 1.4 1.4 2.4-2.4 2.1 2.1 1.4-1.4-1.4-1.4 2.2-2.2zM17.8 3H21v3.2l-5.6 5.6-3.2-3.2z"/></svg>';

export function closeSheets() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.mm-sheet-ov').forEach((o) => {
    if (typeof o._close === 'function') o._close();
    else o.remove();
  });
}

// ---------------------------------------------------------------- the rail and the page
// active: 'home' | 'multi' | 'saves' | 'friends' | 'chat' | 'settings' | 'profile' | null
function shell(ui, active, opts = {}) {
  ensureCss(CSS_ID, new URL('./mobile-menus.css', import.meta.url).href);
  const menu = ui.menuEl;
  closeSheets();   // (a side sheet belongs to the page it was opened on)
  menu.innerHTML = '';
  menu.classList.remove('with-hud', 'm-left', 'm3-sub');
  menu.classList.add('mm');
  const click = (fn) => clickOf(ui, fn);
  const root = h('div', 'mm-shell' + (opts.noRail ? ' mm-norail' : ''));
  if (!opts.noRail) root.append(rail(ui, active, click));
  const page = h('div', 'mm-page');
  root.append(page);
  menu.append(root);
  return { root, page, click };
}

function rail(ui, active, click) {
  const nav = h('nav', 'mm-rail');
  nav.setAttribute('aria-label', tr('Ana Menü'));
  const prof = safe(() => ui.app.getProfile(), null);
  const cloud = ui.app.cloud;
  const me = h('button', 'mm-me' + (active === 'profile' ? ' on' : ''));
  me.type = 'button'; me.title = tr('Profil'); me.setAttribute('aria-label', tr('Profil'));
  me.append(avatarEl(prof ? prof.avatar : null, prof ? prof.uid : '', 'mm-av'));
  const L = levelOf(cloud && cloud.loggedIn && cloud.tp ? cloud.tp.tp : 0);
  me.append(h('i', 'mm-lv', String(L.level)));
  me.onclick = click(() => import('./profile-ui.js').then((m) => m.openProfile(ui)));
  nav.append(me);
  const item = (key, icon, label, fn, badge) => {
    const b = h('button', 'mm-ri' + (active === key ? ' on' : ''));
    b.type = 'button'; b.dataset.k = key;
    b.innerHTML = `<span class="mm-ric">${icon}</span><span class="mm-ril"></span>`;
    b.querySelector('.mm-ril').textContent = label;
    if (badge) b.append(badge);
    b.onclick = click(fn);
    nav.append(b);
    return b;
  };
  item('home', ico('m-home'), tr('Oyna'), () => ui._menuMain());
  item('multi', ico('x-ally'), tr('Çok Oyun.'), () => ui._menuMulti());
  item('saves', ico('x-save'), tr('Kayıtlar'), () => ui._menuSaves());
  item('friends', SVG_USERS, tr('Arkadaşlar'), () => import('./friends-ui.js').then((m) => m.menuFriends(ui)));
  item('chat', SVG_CHAT, tr('Sohbet'), () => chatPage(ui));
  nav.append(h('span', 'mm-rsp'));
  item('settings', SVG_GEAR, tr('Ayarlar'), () => ui._menuSettings());
  return nav;
}

// the slim page header: back chevron, title, then whatever the caller adds on the right
function header(page, title, onBack, click) {
  const bar = h('header', 'mm-hdr');
  if (onBack) {
    const b = htmlEl('button', 'mm-back', SVG_BACK);
    b.type = 'button'; b.title = tr('Geri'); b.setAttribute('aria-label', tr('Geri'));
    b.onclick = click(onBack);
    bar.append(b);
  }
  const t = h('h1', 'mm-title', title);
  bar.append(t, h('span', 'mm-sp'));
  page.append(bar);
  return bar;
}

// a side sheet from the right edge over a scrim (long option lists, the map types, the More menus)
export function sheet(ui, title, build, opts = {}) {
  ensureCss(CSS_ID, new URL('./mobile-menus.css', import.meta.url).href);
  closeSheets();
  const ov = h('div', 'mm-sheet-ov');
  const sh = h('div', 'mm-sheet' + (opts.wide ? ' wide' : ''));
  const hd = h('div', 'mm-sh-h');
  hd.append(h('h2', '', title));
  if (opts.count) hd.append(h('small', '', opts.count));
  const x = htmlEl('button', 'mm-ibtn', SVG_X); x.type = 'button'; x.setAttribute('aria-label', tr('Kapat'));
  hd.append(x);
  const body = h('div', 'mm-sh-b mm-scroll');
  sh.append(hd, body);
  ov.append(sh);
  let closed = false;
  const close = () => { if (closed) return; closed = true; ov.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (!ov.isConnected) { close(); return; } if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation(); close(); } };
  ov._close = close;
  x.onclick = () => { safe(() => ui._click()); close(); };
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', onKey, true);
  (document.getElementById('ui') || document.body).append(ov);
  build(body, close);
  scrollCue(body);
  return { close, body };
}

// a list of options in a sheet, the current one ticked; pick(v) is called with the chosen value
function pickSheet(ui, title, opts, cur, pick) {
  sheet(ui, title, (body, close) => {
    const list = h('div', 'mm-opts');
    for (const [v, t, dis] of opts) {
      const b = h('button', 'mm-opt' + (v === cur ? ' on' : ''));
      b.type = 'button'; b.disabled = !!dis;
      b.append(h('span', '', t));
      b.onclick = () => { safe(() => ui._click()); close(); pick(v); };
      list.append(b);
    }
    body.append(list);
  }, { count: opts.length > 6 ? String(opts.length) : '' });
}

// a scroll area shows that more is below: a fade at the bottom while it is not at the end
function scrollCue(el) {
  const sync = () => el.classList.toggle('mm-more', el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  el.addEventListener('scroll', sync, { passive: true });
  requestAnimationFrame(sync); setTimeout(sync, 400);
  safe(() => new ResizeObserver(sync).observe(el));
}

// ---------------------------------------------------------------- the home screen
function home(ui, K, note) {
  const { page, click } = shell(ui, 'home');
  frameDemoCamera(ui, { dist: 46, pitch: 1.0 });
  page.classList.add('mm-home');
  const cloud = ui.app.cloud;
  const top = h('div', 'mm-htop');
  const brand = htmlEl('div', 'mm-brand', '<b>AEVUM</b><small></small>');
  brand.querySelector('small').textContent = tr('Çağları aş · Uygarlığını kur');
  top.append(brand, h('span', 'mm-sp'));
  const tp = h('div', 'mm-tp', tpText(safe(() => cloud.tp.tp, 0)));
  top.append(tp);
  const rbtn = (svg, title, fn, dot) => {
    const b = htmlEl('button', 'mm-ibtn', svg); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    if (dot) b.append(dot);
    b.onclick = click(fn); top.append(b); return b;
  };
  const bellDot = h('i', 'mm-dot');
  const syncBell = () => bellDot.classList.toggle('hidden', !(hasUnreadNews() || !!document.querySelector('.invite-card')));
  syncBell();
  rbtn(SVG_BELL, tr('Bildirimler'), () => openNews(ui, syncBell), bellDot);
  const mailDot = h('i', 'mm-dot hidden');
  rbtn(SVG_MAIL, tr('Mesajlar'), () => import('./dm-ui.js').then((d) => d.openMessages(ui)), mailDot);
  if (cloud && cloud.loggedIn) import('./dm-ui.js').then((d) => { mailDot.classList.toggle('hidden', !(d.dmUnread() > 0)); d.refreshDmUnread?.(ui); }).catch(() => {});
  if (safe(() => ui.canFullscreen(), false)) {
    const fs = rbtn(safe(() => ui.isFullscreen(), false) ? SVG_FS_EXIT : SVG_FS, tr('Tam Ekran'), () => { ui.toggleFullscreen(); setTimeout(() => { fs.innerHTML = safe(() => ui.isFullscreen(), false) ? SVG_FS_EXIT : SVG_FS; }, 300); });
  }
  if (cloud && cloud.loggedIn) rbtn(SVG_LOGOUT, tr('Çıkış'), () => confirmLogout(ui));
  page.append(top);
  if (cloud?.banNotice || note) page.append(h('div', 'mm-note', String(cloud?.banNotice || note)));

  const tiles = h('div', 'mm-tiles');
  // the big one: Yeni Oyun
  const big = h('button', 'mm-tile mm-big');
  big.type = 'button';
  big.innerHTML = `<span class="mm-art">${ico('b-towncenter')}</span><b class="mm-tt"></b><small class="mm-ts"></small><span class="mm-gbtn"></span>`;
  big.querySelector('.mm-tt').textContent = tr('Yeni Oyun');
  big.querySelector('.mm-ts').textContent = tr('Harita, rakipler ve kurallar');
  big.querySelector('.mm-gbtn').textContent = tr('Oyna');
  big.onclick = click(() => ui._menuSetup());
  tiles.append(big);
  const tile = (icon, title, sub, fn, cls = '') => {
    const b = h('button', 'mm-tile' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.innerHTML = `<span class="mm-tic">${icon}</span><b class="mm-tt"></b><small class="mm-ts"></small>`;
    b.querySelector('.mm-tt').textContent = title;
    b.querySelector('.mm-ts').textContent = sub || '';
    b.onclick = click(fn);
    tiles.append(b);
    return b;
  };
  // Devam Et, or Oyuna Dön while a single player game is paused behind the menu
  if (ui.game && !ui.game.over && !ui.app.demo && !ui.app.net) {
    tile(ico('x-speed'), tr('Oyuna Dön'), tr('kaldığın yer'), () => { ui.showHUD(); ui.app.setPaused?.(false); }, 'mm-resume');
  } else {
    const cont = tile(ico('x-explore'), tr('Devam Et'), '…', () => withBusy(cont, () => Promise.resolve(safe(() => ui.app.continueLast(), false)).then((ok) => {
      if (!ok && ui.app.lastLoadError && ui.mode === 'menu') ui._menuSaves(ui.app.lastLoadError);
    }).catch(() => {}), { paint: true }));
    cont.disabled = true;
    const fill = (l, last) => {
      if (!cont.isConnected) return;
      const n = (l && l.length) | 0;
      cont.disabled = !n;
      cont.querySelector('.mm-ts').textContent = n ? tr('Son kayıttan') : last ? tr('Kayıt yok') : '…';
    };
    if (ui.app.watchSaves) safe(() => ui.app.watchSaves(fill));
    else Promise.resolve(safe(() => ui.app.listSaves(), [])).then((l) => fill(l, true), () => fill([], true));
  }
  const multi = tile(ico('x-ally'), tr('Çok Oyunculu'), tr('Davet et, birlikte oyna'), () => ui._menuMulti());
  // the Nemesis card of the desktop menu (its eye follows the finger too), as a tile
  const nem = safe(() => nemesisCard(ui, click, true), null);
  if (nem) { nem.classList.add('mm-tile', 'mm-nem'); tiles.append(nem); }
  // (as the desktop menu) Hayatta Kalma has its own tile, with the "YENİ" tag
  const wv = tile(ico('b-castle'), tr('Hayatta Kalma'), tr('Yirmi dalgaya dayan'), () => ui._menuSetup(false, true), 'mm-wv');
  wv.append(h('span', 'mm-new', tr('YENİ')));
  page.append(tiles);
  // an interrupted multiplayer match: its resume row goes in a strip of its own
  const intr = h('div', 'mm-intr');
  const anchor = h('span', 'mm-anchor'); intr.append(anchor);
  page.append(intr);
  safe(() => interruptedEntry(ui, intr, anchor));

  const bot = h('div', 'mm-hbot');
  const upd = h('button', 'mm-chipbtn');
  upd.type = 'button';
  upd.innerHTML = `<i class="${hasUnseen() ? 'on' : ''}"></i><b>v${LATEST}</b><span></span>`;
  upd.querySelector('span').textContent = tr('Güncellemeler');
  upd.onclick = click(() => menuUpdates(ui));
  const sbx = h('button', 'mm-chipbtn');
  sbx.type = 'button'; sbx.innerHTML = `<span></span>`; sbx.querySelector('span').textContent = tr('Sandbox');
  sbx.onclick = click(() => ui._menuSetup(true));
  const fb = h('button', 'mm-fb');
  fb.type = 'button';
  fb.innerHTML = tr('Önerin mi var? Sohbete <b>@claude</b> yaz');
  fb.onclick = click(() => ui._fbBox());
  // (the tutorial: a chip here, the tiles keep two rows of two next to Yeni Oyun)
  const how = h('button', 'mm-chipbtn');
  how.type = 'button'; how.innerHTML = `${ico('x-quests')}<span></span>`; how.querySelector('span').textContent = tr('Nasıl Oynanır');
  how.onclick = click(() => ui._menuHowto());
  bot.append(upd, sbx, how, h('span', 'mm-sp'), fb);
  page.append(bot);
  void multi;
  warmMenuModules(ui);
}

// ---------------------------------------------------------------- general chat as a page
function chatPage(ui) {
  const { page, click } = shell(ui, 'chat');
  header(page, tr('Genel Sohbet'), () => ui._menuMain(), click);
  const wrap = h('div', 'mm-chatwrap');
  safe(() => {
    const gc = buildMenuChat(ui, { cls: 'mm-chat', iconOnlySend: true });
    if (gc) wrap.append(gc);
  });
  page.append(wrap);
}

// ---------------------------------------------------------------- New Game
function setup(ui, K, sandbox, waves) {
  const S = ui.setup;
  if (!sandbox && !(S.enemies >= 1)) S.enemies = 1;
  // (as the desktop screen) Hayatta Kalma has its own button; the mode is set by the way in
  const W = !sandbox && !!waves;
  S.mode = W ? 'waves' : 'normal';
  const { page, click } = shell(ui, 'home');
  page.classList.add('mm-setup');
  if (W) page.classList.add('mm-waves');
  const bar = header(page, W ? tr('Hayatta Kalma') : tr('Yeni Oyun'), () => ui._menuMain(), click);
  if (!W) {
    const mode = h('div', 'mm-seg');
    for (const [v, t] of [[false, tr('Klasik')], [true, tr('Sandbox')]]) {
      const b = h('button', v === !!sandbox ? 'on' : '', t); b.type = 'button';
      b.onclick = click(() => { if (v !== !!sandbox) setup(ui, K, v); });
      mode.append(b);
    }
    bar.append(mode);
  }

  // ---- left: the map card, the summary and Başla
  const left = h('section', 'mm-ngl');
  const card = h('button', 'mm-mapcard');
  card.type = 'button';
  const pic = h('div', 'mm-mappic');
  const lbl = htmlEl('div', 'mm-maplbl', '<span><small></small><b></b></span><span class="mm-chg"></span>');
  lbl.querySelector('small').textContent = tr('Harita');
  lbl.querySelector('.mm-chg').textContent = tr('Değiştir');
  card.append(pic, lbl);
  const sum = h('div', 'mm-sum');
  const start = h('button', 'mm-gbtn mm-start', tr('Başla'));
  start.type = 'button';
  left.append(card, sum, h('span', 'mm-sp'), start);

  // the picture of map type t into holder (the baked previews, as the desktop cards)
  const drawPic = (t, holder, px) => {
    holder.innerHTML = ''; holder.dataset.t = t;
    if (t === 'random' || t === 'random_no_islands') { holder.append(h('div', 'mm-rand', '?')); return; }
    const put = (c) => {
      if (!c || holder.dataset.t !== t) return;
      holder._src = c; holder.innerHTML = '';
      const k = document.createElement('canvas'); k.width = px; k.height = px;
      const x = k.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(c, 0, 0, px, px);
      holder.append(k);
    };
    const c = mapPreview(t, S.enemies | 0, previewClimate(S.climate), put);
    if (c) put(c); else holder.append(h('div', 'mm-wait'));
  };
  const nameOf = (opts, v) => (opts.find((o) => o[0] === v) || [v, String(v)])[1];

  // ---- right: tabs of rows
  const right = h('section', 'mm-ngr');
  const tabs = h('div', 'mm-tabs');
  const body = h('div', 'mm-tabbody mm-scroll');
  right.append(tabs, body);
  page.append(left, right);

  const sizeOpts = [[192, tr('Minik')], [256, tr('Küçük')], [320, tr('Orta')], [384, tr('Büyük')], [448, tr('Çok Büyük')], [512, tr('Dev')]];
  const ageOpts = AGES.map((a, i) => [i, tr(a.name)]);
  const resOpts = [['low', tr('Düşük')], ['normal', tr('Normal')], ['high', tr('Yüksek')]];
  const fogOpts = [['explored', tr('Keşfedilmiş')], ['dark', tr('Karanlık')]];
  const diffOpts = [['easy', tr('Kolay')], ['normal', tr('Normal')], ['hard', tr('Zor')], ['nightmare', 'Nemesis']];
  const enemyOpts = sandbox ? [[0, '0'], [1, '1'], [2, '2'], [3, '3']] : [[1, '1'], [2, '2'], [3, '3']];

  const redraw = () => {
    if (W) {   // Hayatta Kalma: its own fortress map (Üç Geçit), always dark; only the climate and the speed are picked
      pic.innerHTML = `<div class="mm-wvart">${ico('b-castle')}</div>`;
      lbl.querySelector('b').textContent = tr('Üç Geçit');
      sum.innerHTML = '';
      for (const s of [tr('20 dalga'), tr('Karanlık harita'), nameOf(K.CLIMATE_OPTS, S.climate ?? 'random'), tr('Hız') + ': ' + nameOf(K.SPEED_UI_OPTS, S.ecoSpeed ?? 1)]) sum.append(h('span', '', s));
      return;
    }
    const t = S.mapType || 'random';
    drawPic(t, pic, 240);
    lbl.querySelector('b').textContent = K.MAP_TYPE_TR[t] || t;
    sum.innerHTML = '';
    for (const s of [nameOf(sizeOpts, S.mapSize ?? 320), nameOf(K.CLIMATE_OPTS, S.climate ?? 'random'), (S.enemies | 0) + ' ' + tr('rakip'), nameOf(diffOpts, S.difficulty ?? 'normal'), tr('Barış') + ': ' + nameOf(K.PEACE_UI_OPTS, S.peaceTime ?? 0)]) sum.append(h('span', '', s));
  };
  const nightmare = () => S.difficulty === 'nightmare';
  // (owner 2026-12-21) Nemesis plays only the maps and settings it was trained on (src/ui/nemesis-limits.js): while it
  // is picked the other choices are disabled (as the desktop screen) and the current ones snap to allowed values
  const nmOn = () => !sandbox && !W && nightmare();
  const nmOff = (key, v) => nmOn() && !nemesisAllows(key, v);
  if (nmOn()) Object.assign(S, nemesisPatch(S));
  // rows: a segmented control for a few short options, a picker (side sheet) for the rest
  const segRow = (parent, label, key, opts, after) => {
    const r = h('div', 'mm-row'); r.append(h('label', '', label));
    const g = h('div', 'mm-seg');
    for (const [v, t] of opts) {
      const b = h('button', (S[key] === v ? 'on' : '') + (v === 'nightmare' ? ' danger' : ''), t); b.type = 'button';
      b.disabled = nmOff(key, v);
      b.onclick = () => { safe(() => ui._click()); S[key] = v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); redraw(); if (after) after(); };
      g.append(b);
    }
    r.append(g); parent.append(r); return r;
  };
  const pickRow = (parent, label, key, opts, after, lock) => {
    const r = h('div', 'mm-row'); r.append(h('label', '', label));
    const b = htmlEl('button', 'mm-pick', `<span></span>${SVG_DOWN}`); b.type = 'button';
    const sync = () => { b.querySelector('span').textContent = nameOf(opts, S[key]); b.disabled = !!(lock && lock()); };
    b.onclick = () => { safe(() => ui._click()); pickSheet(ui, label, opts.map(([v, t, d]) => [v, t, !!d || nmOff(key, v)]), S[key], (v) => { S[key] = v; sync(); redraw(); if (after) after(); }); };
    sync(); r.append(b); parent.append(r); r._sync = sync; return r;
  };
  const mapRow = (parent) => {
    const r = h('div', 'mm-row'); r.append(h('label', '', tr('Harita Türü')));
    const b = htmlEl('button', 'mm-pick', `<span></span>${SVG_DOWN}`); b.type = 'button';
    const sync = () => { b.querySelector('span').textContent = K.MAP_TYPE_TR[S.mapType || 'random']; };
    b.onclick = () => openMaps(sync); sync(); r.append(b); parent.append(r); return r;
  };
  const openMaps = (after) => {
    safe(() => ui._click());
    sheet(ui, tr('Harita Türü'), (sb, close) => {
      const g = h('div', 'mm-maps');
      for (const [t, name] of K.MAP_TYPES) {
        const b = h('button', 'mm-mt' + ((S.mapType || 'random') === t ? ' on' : ''));
        b.type = 'button'; b.title = K.MAP_DESC[t] || '';
        if (nmOff('mapType', t)) { b.disabled = true; b.classList.add('locked'); b.title = K.nemesisLockTip('mapType'); }
        const ph = h('div', 'mm-mtp'); drawPic(t, ph, 120);
        b.append(ph, h('span', '', name));
        b.onclick = () => { safe(() => ui._click()); S.mapType = t; close(); redraw(); if (after) after(); };
        g.append(b);
      }
      sb.append(g);
      const d = h('p', 'mm-mapdesc', K.MAP_DESC[S.mapType || 'random'] || ''); sb.append(d);
    }, { count: K.MAP_TYPES.length + ' ' + tr('harita'), wide: true });
  };
  if (W) { card.disabled = true; lbl.querySelector('.mm-chg').remove(); } else card.onclick = () => openMaps(() => show(cur));

  let peaceRow = null, defeatRow = null;
  const nemNote = h('div', 'mm-nemnote');
  nemNote.innerHTML = `<span>${SVG_SWORD2}</span><div><b></b> <span></span><small></small></div>`;
  nemNote.querySelector('b').textContent = tr('Öğrenen yapay zekâ');
  nemNote.querySelector(':scope > div > span').textContent = K.nemesisText();   // (:scope: 'div > span' alone also matched the icon's span, nemNote itself being a div)
  if (!sandbox) nemNote.querySelector('small').textContent = K.nemesisMapsText();
  const syncNem = () => {
    nemNote.classList.toggle('show', nightmare());
    if (nightmare()) { S.peaceTime = 0; S.defeatRule = 'buildings'; }
    if (nmOn()) { Object.assign(S, nemesisPatch(S)); redraw(); }
    peaceRow?._sync();
    defeatRow?._sync();
  };
  const tabRows = {};
  const devRow = (p) => {
    // developer mode (offered to the owner): the same switch as the desktop screen
    const dev = h('div', 'mm-row hidden');
    dev.append(h('label', '', tr('Geliştirici modu')));
    const sw = h('button', 'mm-switch' + (ui.devOn ? ' on' : '')); sw.type = 'button';
    sw.onclick = () => { safe(() => ui._click()); ui.devOn = !ui.devOn; sw.classList.toggle('on', !!ui.devOn); };
    dev.append(sw); p.append(dev);
    if (K.devModeOffered()) dev.classList.remove('hidden');
    else { ui.devOn = false; Promise.resolve(safe(() => ui.app.cloud.isOwner(), false)).then((own) => { if (own && dev.isConnected) dev.classList.remove('hidden'); }).catch(() => {}); }
    p._dev = dev;
  };
  const build = {
    // Hayatta Kalma: one page, no tabs (desktop shows only İklim and Oyun Hızı for it)
    waves: (p) => {
      const d = h('div', 'mm-wvdesc');
      d.textContent = tr('Dağlarla çevrili yıkık bir kalede tek bir köylüyle başlarsın. Yirmi dalga üç geçitten iner; her beşincisinin başında bir komutan vardır. Dalgaları püskürttükçe Savaş Konseyi sana lütuf kartları sunar. Şehir Merkezin düşerse biter.');
      p.append(d);
      pickRow(p, tr('İklim'), 'climate', K.CLIMATE_OPTS);
      pickRow(p, tr('Oyun Hızı'), 'ecoSpeed', K.SPEED_UI_OPTS);
      devRow(p);
      tabRows.kural = p;
    },
    harita: (p) => {
      mapRow(p);
      pickRow(p, tr('Harita Boyutu'), 'mapSize', sizeOpts);
      pickRow(p, tr('İklim'), 'climate', K.CLIMATE_OPTS);
      segRow(p, tr('Görünürlük'), 'fog', fogOpts);
    },
    rakip: (p) => {
      segRow(p, tr('Düşman Sayısı'), 'enemies', enemyOpts);
      segRow(p, tr('Zorluk'), 'difficulty', diffOpts, syncNem);
      p.append(nemNote);
      peaceRow = pickRow(p, tr('Barış Süresi'), 'peaceTime', K.PEACE_UI_OPTS.map(([v, t]) => [v, t, false]), null, nightmare);
      defeatRow = pickRow(p, tr('Yenilgi Koşulu'), 'defeatRule', K.DEFEAT_UI_OPTS.map(([v, t]) => [v, t, false]), null, nightmare);
      syncNem();
    },
    kural: (p) => {
      segRow(p, tr('Başlangıç Kaynakları'), 'startRes', resOpts);
      pickRow(p, tr('Başlangıç Çağı'), 'startAge', ageOpts);
      pickRow(p, tr('Oyun Hızı'), 'ecoSpeed', K.SPEED_UI_OPTS);
      devRow(p);
    },
  };
  const TABS = [['harita', tr('Harita'), ico('b-towncenter')], ['rakip', tr('Rakipler'), ico('c-mil')], ['kural', tr('Kurallar'), ico('x-speed')]];
  let cur = W ? 'waves' : (ui._mmTab || 'harita');
  const show = (k) => {
    cur = k; if (!W) ui._mmTab = k;
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    body.innerHTML = '';
    const p = h('div', 'mm-rows'); body.append(p);
    build[k](p); tabRows[k] = p;
    body.scrollTop = 0;
  };
  if (W) tabs.classList.add('hidden');
  else for (const [k, t, icon] of TABS) {
    const b = htmlEl('button', '', `${icon}<span></span>`); b.type = 'button'; b.dataset.k = k;
    b.querySelector('span').textContent = t;
    b.onclick = click(() => show(k));
    tabs.append(b);
  }
  show(cur);
  scrollCue(body);
  redraw();

  start.onclick = () => { closeSheets(); safe(() => ui._click()); withBusy(start, () => {
    const d = !!ui.devOn && !!(tabRows.kural ? !tabRows.kural._dev?.classList.contains('hidden') : K.devModeOffered());
    const cfg = { ...ui.setup, sandbox: !!sandbox || d, dev: d, seed: (Math.random() * 1e9) | 0 };
    if (!sandbox && cfg.mode !== 'waves' && cfg.difficulty === 'nightmare') Object.assign(cfg, nemesisPatch(cfg));   // (safety net: Nemesis only on its trained settings)
    if (sandbox || cfg.mode !== 'waves') delete cfg.mode;
    else {   // Hayatta Kalma: the player alone against the waves (the same cfg as the desktop screen)
      const pn = safe(() => ui.app.getProfile?.()?.name, null) || tr('Oyuncu 1');
      cfg.enemies = 0; cfg.peaceTime = 0; cfg.defeatRule = 'buildings'; cfg.players = [{ kind: 'human', team: 1, name: pn }];
      cfg.mapType = 'passes'; cfg.mapSize = 192; cfg.startAge = 0; cfg.startRes = 'normal';
      cfg.fog = 'dark';
    }
    if ((cfg.enemies | 0) >= 2 && !cfg.players) {
      const pn = safe(() => ui.app.getProfile?.()?.name, null) || tr('Oyuncu 1');
      cfg.spFfa = true;
      cfg.players = [{ kind: 'human', team: 1, name: pn }];
      for (let i = 1; i <= (cfg.enemies | 0); i++) cfg.players.push({ kind: 'ai', team: i + 1, difficulty: cfg.difficulty });
    }
    ui.app.newGame(cfg);
  }, { paint: true, loading: tr('Dünya kuruluyor'), card: () => ({ el: pic, src: pic._src, name: W ? tr('Hayatta Kalma') : K.MAP_TYPE_TR[S.mapType || 'random'] }) }); };
}

// ---------------------------------------------------------------- the desktop builders' pages, dressed for the phone
// UI._menuBox makes the page; once the builder has filled it (a microtask later) its h2 becomes the header title and
// its own "Geri" button the header's back chevron
const ACTIVE_BY_CLS = { 't3-saves': 'saves', 't3-settings': 'settings' };
function dressPage(ui, box, page, click) {
  const lobby = box.classList.contains('lobby');
  const h2 = box.querySelector(':scope > h2, :scope > .up-top > h2');
  // (the title is the h2's own text; what else sits in it, e.g. the friends page's quiet-invites badge, goes beside it)
  const title = h2 ? ([...h2.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() || h2.textContent) : lobby ? tr('Lobi') : '';
  const extras = h2 ? [...h2.children] : [];
  const isBack = (t) => t === tr('Geri') || t === '← ' + tr('Geri') || t === '‹ ' + tr('Geri');
  const backs = [...box.querySelectorAll(':scope > .mbtn, :scope > .su-acts > .mbtn, :scope > .mp-acts > .mbtn, :scope > .up-top > .mbtn')].filter((b) => isBack(b.textContent.trim()));
  const back = backs[backs.length - 1] || null;
  // (a back button the builder marked with _mobileBack is looked up at tap time: the lobby redraws its own)
  const onBack = () => { const b = box.querySelector('[data-mm-back]') || (back?.isConnected ? back : null); if (b) b.click(); else ui._menuMain(); };
  const bar = header(page, title, onBack, click);
  page.prepend(bar);
  for (const x of extras) bar.querySelector('.mm-sp')?.before(x);
  if (h2) h2.remove();
  if (back) back.classList.add('mm-hide');
  box.querySelector(':scope > .up-top')?.classList.add('mm-hide');
  box.classList.add('mm-scroll');
  scrollCue(box);
  // settings: tabs over the rows (Ses / Görüntü / Oyun)
  if (box.classList.contains('t3-settings')) settingsTabs(ui, box, bar, click);
  // multiplayer and lobby: the box, the online players and the chat side by side on desktop; one at a time here
  const wrap = box.parentElement;
  if (wrap && wrap.classList.contains('mp-wrap')) wrapTabs(ui, wrap, bar, click, lobby);
  // the lobby's room code and settings button sit in the header (its head is redrawn in place, so it can move)
  const lbHead = lobby && box.querySelector(':scope > .lb-head');
  if (lbHead) bar.querySelector('.mm-sp')?.before(lbHead);
}

function wrapTabs(ui, wrap, bar, click, lobby) {
  wrap.classList.add('mm-wrap');
  const seg = h('div', 'mm-seg mm-wtabs');
  const show = (k) => { wrap.dataset.mmTab = k; seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); };
  for (const [k, t, ic] of [['box', lobby ? tr('Lobi') : tr('Odalar'), ico('x-ally')], ['online', tr('Çevrimiçi'), SVG_USERS], ['chat', tr('Sohbet'), SVG_CHAT]]) {
    const b = htmlEl('button', '', ic + '<span>' + t + '</span>'); b.type = 'button'; b.dataset.k = k;
    b.onclick = click(() => show(k));
    seg.append(b);
  }
  bar.append(seg);
  show('box');
}

export function settingsTabs(ui, box, bar, click) {
  const rows = [...box.querySelectorAll(':scope > .frow')];
  if (!rows.length) return;
  const vol = [], view = [], game = [];
  const VIEW = [tr('Grafik Kalitesi'), tr('Arayüz Boyutu'), tr('Menü kamerasını döndür'), tr('Touchpad modu'), tr('Kenar kaydırma')];
  for (const r of rows) {
    const t = (r.querySelector('label')?.textContent || '').trim();
    if (r.querySelector('.vol-mute')) vol.push(r); else if (VIEW.includes(t)) view.push(r); else game.push(r);
  }
  const groups = [['ses', tr('Ses'), vol], ['gor', tr('Görüntü'), view], ['oyun', tr('Oyun'), game]].filter((g) => g[2].length);
  const tabs = h('div', 'mm-tabs mm-settabs');
  const show = (k) => {
    ui._mmSetTab = k;
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    for (const [gk, , rs] of groups) for (const r of rs) r.classList.toggle('mm-hide', gk !== k);
    box.scrollTop = 0;
  };
  for (const [k, t] of groups) {
    const b = h('button', '', t); b.type = 'button'; b.dataset.k = k;
    b.onclick = click(() => show(k));
    tabs.append(b);
  }
  if (bar) bar.after(tabs); else box.prepend(tabs);
  show(groups.find((g) => g[0] === ui._mmSetTab) ? ui._mmSetTab : groups[0][0]);
}

// ---------------------------------------------------------------- wiring
export function initMobileMenus(ui, K) {
  ensureCss(CSS_ID, new URL('./mobile-menus.css', import.meta.url).href);
  const origMain = ui._menuMain.bind(ui);
  const origBox = ui._menuBox.bind(ui);
  ui._menuMain = function (note) {
    if (!this._signedIn()) { this.menuEl.classList.remove('mm'); return origMain(note); }
    this._closeLobby();
    if (K.inviteCode(false)) { this._menuMulti(); return; }
    home(this, K, note);
  };
  ui._menuSetup = function (sandbox = false, waves = false) { this._closeLobby(); setup(this, K, sandbox, waves); };
  // the builders' "Geri" / "Ayrıl" that _mobileBack would move to the top: the header's back chevron takes their place
  ui._mobileBack = function (hdr, button) {
    button.dataset.mmBack = '1';
    if (!button.closest('.lb-foot')) button.classList.add('mm-hide');
  };
  ui._menuBox = function (html, cls, opts) {
    // the sign-in screen keeps the desktop builder's own page (no rail before signing in)
    if (!this._signedIn()) { this.menuEl.classList.remove('mm'); return origBox(html, cls, opts); }
    if (!opts?.keepLobby) this._closeLobby();
    const lobby = !!opts?.keepLobby;
    const { page, click } = shell(this, lobby ? null : (ACTIVE_BY_CLS[cls] || this._mmActive || null), { noRail: lobby });
    this._mmActive = null;
    const box = h('div', 'menu-box panel mm-box' + (cls ? ' ' + cls : ''));
    box.innerHTML = html;
    page.append(box);
    Promise.resolve().then(() => { if (box.isConnected) dressPage(this, box, page, click); });
    return box;
  };
  // rail highlights for the screens built elsewhere
  const mark = (name, key) => { const f = ui[name]; if (typeof f !== 'function') return; ui[name] = function (...a) { this._mmActive = key; return f.apply(this, a); }; };
  mark('_menuMulti', 'multi'); mark('_menuSaves', 'saves'); mark('_menuSettings', 'settings'); mark('_menuHowto', 'home');
  // the menu on screen was built before this module arrived: build it again in the phone layout
  if (ui.mode === 'menu' && ui.menuEl && !ui.menuEl.classList.contains('hidden')) safe(() => ui._menuMain());
  return { sheet: (t, b, o) => sheet(ui, t, b, o), pickSheet: (t, o, c, p) => pickSheet(ui, t, o, c, p), closeSheets, settingsTabs: (box, bar) => settingsTabs(ui, box, bar, (fn) => clickOf(ui, fn)) };
}
