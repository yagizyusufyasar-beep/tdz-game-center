// Aevum mobile HUD (phones and tablets, html.mobile; index.html sets the class at boot and loads src/ui/mobile.css).
// A thumb-zone layout over the same HUD nodes ui.js builds: nothing here runs on a desktop (ui.js imports this module only
// when html.mobile is set). The existing nodes are re-laid out by mobile.css and a few are moved (idle villagers and home
// to the left rail, the secondary top-bar buttons to the More sheet); the new pieces are the rail, the More sheet, the
// context chips, the placement bar, the target banner, the long-press info sheet, the group sheet and the rotate hint.
// All game actions go through the public UI / Input methods (see MOBILE-SPEC.md).
import { ico } from '../icons.js';
import { tr } from '../i18n.js';
import { ensureCss } from './menu-shared.js';

const LONG_MS = 420;        // a long press on a HUD control opens its info sheet
const MM_LONG_MS = 450;     // a long press on the minimap gives a move / rally order there
const MOVE_TOL = 10;        // a finger that moves further than this is not a long press
const DBL_MS = 350;         // two taps on a control group within this: select it and go there
const INFO_MS = 8000;       // the info sheet closes by itself after this long
const ALERT_MS = 25000;     // the rail's alert button stays this long after an attack
const ALERT_PULSE_MS = 6000;
const MM_KEY = 'aevum.mm.off', TIP_KEY = 'aevum.m.tip1';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const safe = (fn, def) => { try { return fn(); } catch (err) { return def; } };
const vib = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (err) { /* no vibration */ } };
const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').trim();
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (err) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (err) { /* no storage */ } };
const fn = (o, name) => (o && typeof o[name] === 'function' ? o[name].bind(o) : null);

const SVG_DOTS = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>';
const SVG_X = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>';
const SVG_OK = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 16.6 4.9 12.3 3.5 13.7l5.7 5.7L20.6 8 19.2 6.6z"/></svg>';
const SVG_MAP = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.2 9 2 3 4.3v17.5l6-2.3 6 2.2 6-2.3V2zM10 4.6l4 1.5v13.3l-4-1.5zM5 5.6l3-1.1v13.3l-3 1.1zm14 12.8-3 1.1V6.2l3-1.1z"/></svg>';
const SVG_SHRINK = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.6 3 21 4.4 15.4 10H19v2h-7V5h2v3.6zM5 12h7v7h-2v-3.6L4.4 21 3 19.6 8.6 14H5z"/></svg>';
const SVG_ALERT = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 1 21h22zm0 5.5 7.5 12h-15zM11 10v5h2v-5zm0 6.5v2h2v-2z"/></svg>';
const SVG_PIN = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';

export function initMobileHud(ui) {
  // (a cached index.html from before this module: the stylesheet comes from here; the same id never loads twice)
  safe(() => ensureCss('aevum-mobile-css', new URL('./mobile.css', import.meta.url).href));
  const app = ui.app, hud = ui.hudEl, root = ui.root;
  const inp = () => app.input || null;
  const mob = { x5: false, swallow: false, swallowT: 0, open: null, selSig: '', placing: false, alertAt: -1e9, alertPos: null, infoT: 0, grpN: 0, tick };
  const now = () => performance.now();

  // ---------------------------------------------------------------- rotate hint (portrait phones; menus too)
  if (!document.querySelector('.m-rotate')) {
    const rot = el('div', 'm-rotate', `<div class="m-rot-ph"><i></i></div><b>${tr('Aevum yatay ekranda oynanır')}</b><span>${tr('Telefonunu yan çevir')}</span>`);
    document.body.append(rot);
  }

  // ---------------------------------------------------------------- hover tooltips off: the info sheet replaces them
  // (on touch the emulated mouseenter left tooltips stuck; the long-press sheet shows the same _showTip content)
  const showTip = ui._showTip.bind(ui);
  ui._showTip = () => {};
  ui._tipKeep = () => {};
  const tipEl = ui.tipEl;
  // the compatibility mouseleave that follows a touch runs ui._tip's handler, which hides the tooltip: while the info
  // sheet is open it must not (a capture listener on the ancestor runs before the target's own non-bubbling handler)
  root.addEventListener('mouseleave', (e) => { if (tipEl.classList.contains('m-info')) e.stopImmediatePropagation(); }, true);

  // ---------------------------------------------------------------- top-right cluster: More (⋯) next to Menu (☰)
  if (ui.kingBtn) ui.kingBtn.classList.add('m-king');
  const tbrow = ui.pauseBtn?.parentElement;
  const moreBtn = el('button', 'tbtn m-morebtn', SVG_DOTS + '<i class="m-dot hidden"></i>');
  moreBtn.type = 'button';
  ui._tip(moreBtn, () => ({ name: tr('Diğer'), desc: tr('Teknoloji, istatistik, bildirimler, işaret, sohbet, mesajlar, kayıt ve tam ekran.') }));
  if (tbrow && ui.pauseBtn) tbrow.insertBefore(moreBtn, ui.pauseBtn);
  const more = el('div', 'm-more m-surf hidden');
  hud.append(more);
  // the secondary buttons, found before any of them moves
  const statsBtn = ui.logBtn?.previousElementSibling || null;
  const globeBtn = ui.chatBtn?.nextElementSibling || null;
  const mailBtn = globeBtn?.nextElementSibling || null;
  const tiles = [ui.techBtn, statsBtn, ui.logBtn, ui.flareBtn, ui.tribBtn, ui.chatBtn, globeBtn, mailBtn, ui.saveBtn, ui.fsBtn].filter((b) => b && b.tagName === 'BUTTON');
  for (const b of tiles) {
    const name = stripHtml(safe(() => b._tipSpec?.()?.name, '') || '');
    const lbl = el('span', 'm-lbl', '');
    lbl.textContent = b === ui.fsBtn ? tr('Tam Ekran') : b === ui.logBtn ? tr('Bildirimler') : b === ui.tribBtn ? tr('Kaynak Gönder') : name;
    b.classList.add('m-tile');
    b.append(lbl);
    more.append(b);
  }
  // the fullscreen button rewrites its own icon (ui._buildFullscreenBtn): keep its label, and lock landscape on Android
  if (ui.fsBtn) {
    const fsLbl = ui.fsBtn.querySelector('.m-lbl');
    safe(() => new MutationObserver(() => { if (fsLbl && !fsLbl.isConnected) ui.fsBtn.append(fsLbl); }).observe(ui.fsBtn, { childList: true }));
    ui.fsBtn.addEventListener('click', () => { setTimeout(() => safe(() => { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); }), 250); });
  }
  more.addEventListener('click', () => closeAll(), true);
  moreBtn.onclick = () => { ui._click(); toggle('more'); };

  // ---------------------------------------------------------------- age chip: the age panel drops down from it
  const ageTap = () => { ui._click(); toggle('age'); };
  ui.ageEl?.addEventListener('click', ageTap);
  ui.clockEl?.addEventListener('click', ageTap);
  // the dropdown stays open after an age-up so the player sees it start (agebtn click: nothing to close)

  // ---------------------------------------------------------------- resource bar: a tap shows income and workers
  ui.resPanel?.addEventListener('click', () => { ui._click(); toggle('res'); });
  // (column heads of the opened panel: the income per minute and the workers; hidden while it is closed)
  if (ui.resPanel) ui.resPanel.append(el('div', 'm-reshd', `<span></span><span></span><span>${tr('Gelir/dk')}</span><span>${tr('İşçi')}</span>`));

  // ---------------------------------------------------------------- minimap: collapse tab, touch handlers
  const mmWrap = ui.mm?.parentElement;
  const mmTab = el('button', 'm-mmtab', SVG_SHRINK);
  mmTab.type = 'button'; mmTab.setAttribute('aria-label', tr('Mini harita'));
  const mmIcon = el('span', 'm-mmico', SVG_MAP);
  if (mmWrap) mmWrap.append(mmTab, mmIcon);
  let mmOff = lsGet(MM_KEY) === '1';
  mmTab.onclick = (e) => { e.stopPropagation(); ui._click(); mmOff = !mmOff; lsSet(MM_KEY, mmOff ? '1' : '0'); hud.classList.toggle('m-mmoff', mmOff); };
  if (ui.mm && mmWrap) {
    const mm = ui.mm;
    let mmT = null, mmP = null, mmMoved = false, mmId = null;
    const pos = (ev) => {
      const r = mm.getBoundingClientRect(), N = ui.game?.map?.size || 1;
      return { x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * N, z: Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)) * N, cx: ev.clientX, cy: ev.clientY };
    };
    // the collapsed map is a round button: a tap opens it again
    mmWrap.addEventListener('click', (e) => { if (mmOff && e.target !== mmTab) { ui._click(); mmOff = false; lsSet(MM_KEY, '0'); hud.classList.remove('m-mmoff'); } });
    mm.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'touch' || !ui.game || mmOff) return;
      ev.preventDefault();   // (no compat mousedown: the desktop handler never runs for a touch)
      safe(() => mm.setPointerCapture(ev.pointerId));
      mmId = ev.pointerId;
      const p = mmP = pos(ev); mmMoved = false;
      const I = inp();
      if (I && I.flareArmed) { safe(() => I.disarmFlare()); safe(() => app.flare?.(p.x, p.z)); mmId = null; return; }
      safe(() => app.focus?.(p.x, p.z));
      clearTimeout(mmT);
      mmT = setTimeout(() => {
        mmT = null;
        const I2 = inp(); if (!I2 || mmMoved) return;
        const sel = app.selection || [];
        const can = safe(() => I2.ownUnits().length, 0) > 0 || sel.some((id) => safe(() => I2._trains(id), false));
        if (!can) return;
        safe(() => app.commandGround?.(mmP.x, mmP.z));
        vib(12);
      }, MM_LONG_MS);
    });
    mm.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== mmId || !ui.game) return;
      const p = pos(ev);
      if (Math.hypot(p.cx - mmP.cx, p.cy - mmP.cy) > 8) { mmMoved = true; if (mmT) { clearTimeout(mmT); mmT = null; } }
      if (mmMoved) { mmP = p; safe(() => app.focus?.(p.x, p.z)); }
    });
    const mmEnd = (ev) => { if (ev.pointerId !== mmId) return; mmId = null; if (mmT) { clearTimeout(mmT); mmT = null; } safe(() => mm.releasePointerCapture(ev.pointerId)); };
    mm.addEventListener('pointerup', mmEnd); mm.addEventListener('pointercancel', mmEnd);
  }

  // ---------------------------------------------------------------- left thumb rail
  const rail = el('div', 'm-rail');
  hud.append(rail);
  const railBtn = (cls, icon) => { const b = el('button', 'm-rb ' + cls, icon + '<b class="m-badge hidden"></b>'); b.type = 'button'; return b; };
  if (ui.idleEl) { ui.idleEl.classList.add('m-rb'); rail.append(ui.idleEl); }
  const armyBtn = railBtn('m-army', ico('u-spearman'));
  armyBtn.onclick = () => { ui._click(); safe(() => inp()?.selectAllMilitary()); };
  ui._tip(armyBtn, () => ({ name: tr('Ordu'), desc: tr('Dokun: bütün askerlerini seç. Basılı tut: boştaki askerleri seç.') }));
  rail.append(armyBtn);
  if (ui.homeBtn) { ui.homeBtn.classList.add('m-rb'); rail.append(ui.homeBtn); }
  const alertBtn = railBtn('m-alert hidden', SVG_ALERT);
  alertBtn.onclick = () => { ui._click(); const a = mob.alertPos || app.lastAlert; if (a) safe(() => app.focus?.(a.x, a.z)); };
  rail.append(alertBtn);
  // only an attack lights the alert button (ui._attackAlert runs for underAttack)
  if (typeof ui._attackAlert === 'function') {
    const atk = ui._attackAlert.bind(ui);
    ui._attackAlert = (x, z) => { mob.alertAt = now(); mob.alertPos = { x, z }; return atk(x, z); };
  }
  // rail long presses: all idle villagers / all idle soldiers (no info sheet there)
  const railLong = (node, run) => {
    let t = null, x0 = 0, y0 = 0;
    node.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      x0 = e.clientX; y0 = e.clientY; clearTimeout(t);
      t = setTimeout(() => { t = null; vib(12); swallowNext(); run(); }, LONG_MS);
    });
    node.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE_TOL) { clearTimeout(t); t = null; } });
    const end = () => { if (t) { clearTimeout(t); t = null; } };
    node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  };
  if (ui.idleEl) railLong(ui.idleEl, () => { safe(() => inp()?.nextIdleVillager(true)); ui.slowT = -99; });
  railLong(armyBtn, () => safe(() => inp()?.nextIdleMilitary(true)));

  // ---------------------------------------------------------------- context chips (×5, Sıra, Toplanma) and deselect
  const ctx = el('div', 'm-ctx');
  const chip = (cls, html, title) => { const b = el('button', 'm-chip ' + cls, html); b.type = 'button'; if (title) b.setAttribute('aria-label', title); ctx.append(b); return b; };
  const x5Chip = chip('m-x5', '×5');
  const queueChip = chip('m-queue', tr('Sıra'));
  const rallyChip = chip('m-rally', SVG_PIN + '<span>' + tr('Toplanma') + '</span>');
  const selX = chip('m-selx', SVG_X, tr('Seçimi bırak'));
  hud.append(ctx);
  hud.append(selX);   // (owner 2026-12-19: the deselect × sits right above the command card, not among the chips)
  x5Chip.onclick = () => { ui._click(); mob.x5 = !mob.x5; };
  queueChip.onclick = () => { ui._click(); const I = inp(); if (I) I.touchQueue = !I.touchQueue; };
  rallyChip.onclick = () => { ui._click(); const I = inp(); if (I) I.mobileRally = !I.mobileRally; };
  selX.onclick = () => { ui._click(); safe(() => app.select([])); };
  ui._tip(x5Chip, () => ({ name: tr('5 kat'), desc: tr('Açıkken bir birim ya da araştırma düğmesi 5 kez sıraya girer; pazarda 5 kez alır ya da satar.') }));
  ui._tip(queueChip, () => ({ name: tr('Sıra'), desc: tr('Açıkken emirler sıraya eklenir, dokunduğun birlikler seçime eklenir ve aynı binadan birkaç tane yerleştirebilirsin.') }));
  ui._tip(rallyChip, () => ({ name: tr('Toplanma'), desc: tr('Sonra haritaya dokun: seçili binalardan çıkan birlikler oraya gider. Bir kaynağa dokunursan oraya çalışmaya giderler.') }));

  // ---------------------------------------------------------------- command card: ×5 and the building delete
  if (ui.cardEl) {
    ui.cardEl.addEventListener('click', (e) => {
      const node = e.target?.closest?.('.cmd');
      const b = node && (ui.buttons || []).find((x) => x && x.node === node);
      if (b && b.spec && b.spec.mobileDel) {
        e.stopPropagation(); e.preventDefault();
        ui._click();
        ui.hint('mdel', tr('Binayı yıkmak için basılı tut'), 'info', 3);
        return;
      }
      const I = inp(); if (I && mob.x5) I.shift = true;
    }, true);
    ui.cardEl.addEventListener('click', () => { const I = inp(); if (I && mob.x5) I.shift = false; });
  }

  // ---------------------------------------------------------------- placement bar
  const place = el('div', 'm-placebar m-surf hidden');
  const plTop = el('div', 'm-pl-top', '<span class="m-pl-name"></span><span class="m-pl-cost"></span><span class="m-pl-hint"></span>');
  const plX = el('button', 'm-pl-x', SVG_X + '<span>' + tr('İptal') + '</span>');
  const plRot = el('button', 'm-pl-rot', ico('c-rotate') + '<span>' + tr('Döndür') + '</span>');
  const plOk = el('button', 'm-pl-ok', SVG_OK + '<span class="m-pl-okt">' + tr('Yerleştir') + '</span>');
  for (const b of [plX, plRot, plOk]) b.type = 'button';
  const plBtns = el('div', 'm-pl-btns'); plBtns.append(plX, plRot, plOk);
  place.append(plTop, plBtns);
  hud.append(place);
  const plName = plTop.querySelector('.m-pl-name'), plCost = plTop.querySelector('.m-pl-cost'), plHint = plTop.querySelector('.m-pl-hint'), plOkT = plOk.querySelector('.m-pl-okt');
  plX.onclick = () => { ui._click(); safe(() => inp()?.cancelPlacement()); tick(); };
  plRot.onclick = () => { ui._click(); safe(() => inp()?.turnPlacement()); };
  plOk.onclick = () => {
    const I = inp(); if (!I || !I.placing) return;
    ui._click();
    if (typeof I.mobileConfirmPlace === 'function') safe(() => I.mobileConfirmPlace());
    tick();
  };

  // ---------------------------------------------------------------- target banner (attack-move, patrol, unload, flare, rally)
  const target = el('div', 'm-target m-surf hidden', '<span class="m-tg-t"></span>');
  const tgX = el('button', 'm-tg-x', SVG_X); tgX.type = 'button'; tgX.setAttribute('aria-label', tr('İptal'));
  target.append(tgX); hud.append(target);
  const tgT = target.querySelector('.m-tg-t');
  tgX.onclick = () => {
    ui._click(); const I = inp(); if (!I) return;
    if (I.targeting) safe(() => I.cancelTargeting());
    else if (I.flareArmed) safe(() => I.disarmFlare());
    else if (I.mobileRally) I.mobileRally = false;
    tick();
  };

  // ---------------------------------------------------------------- group sheet (long press on a control group)
  const gsheet = el('div', 'm-sheet m-gsheet m-surf hidden');
  hud.append(gsheet);
  const openGroupSheet = (n, node) => {
    closeAll();
    const I = inp(); if (!I) return;
    const st = (ui._grpState || [])[n - 1] || {};
    gsheet.innerHTML = '';
    gsheet.append(el('div', 'm-sh-h', tr('Grup ') + n + (st.count ? ' · ' + st.count : '')));
    const act = (label, cls, run) => { const b = el('button', 'm-sh-b ' + cls, label); b.type = 'button'; b.onclick = () => { ui._click(); run(); closeAll(); safe(() => ui._refreshGroups()); }; gsheet.append(b); };
    act(tr('Seçimi buraya ata'), '', () => { if (!safe(() => I.setGroup(n), false)) ui.toast(tr('Önce birlik ya da bina seç, sonra buraya tıkla.'), 'info'); });
    if (st.count) {
      act(tr('Git'), '', () => safe(() => I.recallGroup(n, true)));
      act(tr('Grubu temizle'), 'm-danger', () => safe(() => I.clearGroup(n)));
    }
    const r = node.getBoundingClientRect(), hr = hud.getBoundingClientRect();
    gsheet.style.left = Math.max(8, Math.round(r.left - hr.left)) + 'px';
    gsheet.classList.remove('hidden');
    mob.open = 'grp';
  };
  // a second tap on a group within DBL_MS: select it and move the camera there
  if (ui.grpEl) {
    let lastN = 0, lastT = 0;
    ui.grpEl.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch' || mob.swallow) return;
      const b = e.target?.closest?.('.grp'); if (!b) return;
      const n = (ui._grpBtns || []).indexOf(b) + 1; if (n < 1) return;
      const t = now();
      if (n === lastN && t - lastT < DBL_MS) { lastN = 0; const s = (ui._grpState || [])[n - 1]; if (s && s.count) setTimeout(() => safe(() => inp()?.recallGroup(n, true)), 0); }
      else { lastN = n; lastT = t; }
    });
  }

  // ---------------------------------------------------------------- info sheet: a long press on any HUD control
  let lp = null;
  const swallowNext = () => { mob.swallow = true; mob.swallowT = now(); };
  const closeInfo = () => {
    if (!tipEl.classList.contains('m-info')) return;
    tipEl.classList.remove('m-info'); tipEl.classList.add('hidden'); ui._tipNode = null;
  };
  const openInfo = (node) => {
    const spec = safe(() => node._tipSpec(), null);
    if (!spec || spec.repeat) return false;
    closeAll();
    ui._tipNode = null;
    showTip(node, spec);
    tipEl.classList.add('m-info');
    // actions: the building delete (the card's Sil slot) and "Uygula" for a card button that can be used now
    const b = (ui.buttons || []).find((x) => x && x.node === node);
    const acts = el('div', 'm-acts');
    if (b && b.spec && b.spec.mobileDel) {
      // the desktop text names the Delete key: a phone has none
      // (the phone tooltip leaves the key sentence out, ui.js phoneText: the line is added when it is gone)
      let desc = tipEl.querySelector('.td');
      if (!desc) { desc = el('div', 'td'); const tn = tipEl.querySelector('.tn'); if (tn) tn.after(desc); else tipEl.prepend(desc); }
      desc.textContent = tr('Seçili binayı yıkar; önce onay sorulur.');
      const d = el('button', 'm-act m-danger', ico('x-delete') + '<span>' + tr('Binayı yık') + '</span>'); d.type = 'button';
      d.onclick = () => {
        ui._click(); closeInfo();
        const sel = app.selection || [];
        // confirmDelete itself keeps the last Town Centre and asks first
        safe(() => ui.confirmDelete(sel));
      };
      acts.append(d);
    } else if (b && b.spec && typeof b.spec.run === 'function' && safe(() => (b.spec.check ? b.spec.check() : { ok: true }).ok, false) && ui.cardEl.contains(node)) {
      const u = el('button', 'm-act m-primary', '<span>' + tr('Uygula') + '</span>'); u.type = 'button';
      u.onclick = () => { closeInfo(); const I = inp(); if (I && mob.x5) I.shift = true; safe(() => ui._press(b)); if (I && mob.x5) I.shift = false; };
      acts.append(u);
    }
    if (acts.childElementCount) tipEl.append(acts);
    mob.open = 'info'; mob.infoT = now();
    return true;
  };
  root.addEventListener('pointerdown', (e) => {
    mob.swallow = false;
    if (e.pointerType !== 'touch') return;
    let node = e.target;
    while (node && node !== root && !node._tipSpec) node = node.parentElement;
    if (!node || node === root || node.closest('.m-rail') || node.closest('.minimap')) return;
    if (tipEl.contains(node)) return;
    const isGrp = node.classList.contains('grp');
    const x0 = e.clientX, y0 = e.clientY;
    if (lp) clearTimeout(lp.t);
    lp = { x0, y0, id: e.pointerId, t: setTimeout(() => {
      const L = lp; lp = null; if (!L) return;
      if (isGrp) { const n = (ui._grpBtns || []).indexOf(node) + 1; if (n > 0) { vib(12); swallowNext(); openGroupSheet(n, node); } return; }
      if (openInfo(node)) { vib(12); swallowNext(); }
    }, LONG_MS) };
  }, true);
  root.addEventListener('pointermove', (e) => { if (lp && e.pointerId === lp.id && Math.hypot(e.clientX - lp.x0, e.clientY - lp.y0) > MOVE_TOL) { clearTimeout(lp.t); lp = null; } }, true);
  const lpEnd = (e) => { if (lp && e.pointerId === lp.id) { clearTimeout(lp.t); lp = null; } if (mob.swallow) mob.swallowT = now(); };
  root.addEventListener('pointerup', lpEnd, true); root.addEventListener('pointercancel', lpEnd, true);
  // the click that ends a long press does not press the button too
  root.addEventListener('click', (e) => {
    if (!mob.swallow) return;
    mob.swallow = false;
    if (now() - mob.swallowT > 700) return;
    e.stopPropagation(); e.preventDefault();
  }, true);
  // no browser menu on a long press, and no right-click actions (group clear, card back) from it
  root.addEventListener('contextmenu', (e) => { if (e.target === tipEl || !tipEl.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  root.addEventListener('dblclick', (e) => { if (e.target?.closest?.('.grp')) e.stopPropagation(); }, true);   // (the double tap above already went there)

  // ---------------------------------------------------------------- popovers: one open at a time, an outside touch closes it
  const POP = { more: () => [more, moreBtn], age: () => [ui.objEl, ui.ageEl, ui.clockEl], res: () => [ui.resPanel], info: () => [tipEl], grp: () => [gsheet] };
  function closeAll() {
    mob.open = null;
    more.classList.add('hidden'); moreBtn.classList.remove('on');
    hud.classList.remove('m-age', 'm-res');
    gsheet.classList.add('hidden');
    closeInfo();
  }
  function toggle(k) {
    const was = mob.open === k;
    closeAll();
    if (was) return;
    mob.open = k;
    if (k === 'more') { more.classList.remove('hidden'); moreBtn.classList.add('on'); }
    else if (k === 'age') hud.classList.add('m-age');
    else if (k === 'res') hud.classList.add('m-res');
  }
  document.addEventListener('pointerdown', (e) => {
    const k = mob.open; if (!k) return;
    const keep = (POP[k] ? POP[k]() : []).filter(Boolean);
    if (keep.some((n) => n.contains(e.target))) return;
    closeAll();
  }, true);

  // ---------------------------------------------------------------- windows (tech tree, statistics, tribute…): a pinned ✕
  // (their Kapat sits at the end of the content, screens below on a phone, and a phone has no Esc key)
  if (ui.modalEl) {
    const modalX = () => {
      const m = ui.modalEl;
      if (m.classList.contains('hidden') || ui.modalLocked || !m.querySelector(':scope > .modal') || m.querySelector(':scope > .m-modal-x')) return;
      const x = el('button', 'm-modal-x', SVG_X); x.type = 'button'; x.setAttribute('aria-label', tr('Kapat'));
      x.onclick = (e) => { e.stopPropagation(); ui._click(); safe(() => ui._closeModal()); };
      m.append(x);
    };
    safe(() => new MutationObserver(modalX).observe(ui.modalEl, { childList: true, attributes: true, attributeFilter: ['class'] }));
  }

  // ---------------------------------------------------------------- the first game on a phone: one hint about long presses
  let tipShown = lsGet(TIP_KEY) === '1';

  // ---------------------------------------------------------------- tick (UI.update, 8 Hz)
  function tick() {
    const I = inp(), g = ui.game;
    if (!g || !I) return;
    const sel = app.selection || [];
    // selection changed: the ×5 / queue modifiers and an open info sheet go
    const sig = sel.length + ':' + (sel.length < 64 ? sel.join(',') : sel[0] + '..' + sel[sel.length - 1]);
    if (sig !== mob.selSig) {
      mob.selSig = sig; mob.x5 = false;
      if (!sel.length) { I.touchQueue = false; I.mobileRally = false; }
      if (mob.open === 'info') closeAll();
    }
    if (mob.open === 'info' && (tipEl.classList.contains('hidden') || now() - mob.infoT > INFO_MS)) closeAll();
    if (!tipShown && ui.mode === 'hud' && !app.demo) { tipShown = true; lsSet(TIP_KEY, '1'); setTimeout(() => ui.toast(tr('İpucu: bir düğmeye basılı tutarsan açıklamasını görürsün'), 'info'), 2500); }

    // state classes
    const placing = !!I.placing;
    hud.classList.toggle('m-placing', placing);
    hud.classList.toggle('m-tut', !!ui.tut);
    hud.classList.toggle('m-mmoff', mmOff);
    hud.classList.toggle('m-sel', sel.length > 0);
    // the deselect × sits on top of the command card: follow the card's height (rows come and go)
    const cardH = ui.cardEl && !ui.cardEl.classList.contains('empty') ? ui.cardEl.offsetHeight : 0;
    if (cardH !== mob.cardH) { mob.cardH = cardH; hud.style.setProperty('--m-card-h', cardH + 'px'); }
    // (owner 2026-12-19: on a narrow phone the resource bar ran under the age box) twice a second, if the bar reaches the
    // top-right box, step down: 1 = compact resources, 2 = also hide the age name; a new screen width starts over
    if (!(mob.fitT > now() - 500)) {
      mob.fitT = now();
      if (mob.fitW !== innerWidth) { mob.fitW = innerWidth; mob.fit = 0; hud.classList.remove('m-fit1', 'm-fit2'); }
      const rp = ui.resPanel || hud.querySelector('.respanel'), tb = hud.querySelector('.hudtop .topbar');
      if (rp && tb && !hud.classList.contains('m-res') && mob.fit < 2) {
        const a = rp.getBoundingClientRect(), b = tb.getBoundingClientRect();
        if (a.width && b.width && a.right > b.left - 6) { mob.fit++; hud.classList.add('m-fit' + mob.fit); }
      }
    }

    // placement bar
    place.classList.toggle('hidden', !placing);
    if (placing) {
      if (!mob.placing) {   // (rising edge: the ghost starts in the middle of the view)
        safe(() => { I.mouse.x = innerWidth / 2; I.mouse.y = innerHeight * 0.45; I.updateGhost(); });
        if (mob.open) closeAll();
      }
      const pe = ui.placeEl;
      const nm = pe?.querySelector('b')?.innerHTML || '';
      if (plName._h !== nm) { plName._h = nm; plName.innerHTML = `${pe?.querySelector('span .gi, span img')?.outerHTML || ''}<b>${nm}</b>`; }
      const cost = pe?.querySelector('.tc')?.innerHTML || '';
      if (plCost._h !== cost) { plCost._h = cost; plCost.innerHTML = cost; }
      // (a gate is a one-tile tool: only the wall is placed in two steps)
      const line = safe(() => I.isDragLine(I.placing), false) && I.movingId == null;
      const ok = line ? (I.placeDown ? tr('Bitir') : tr('Başlat')) : I.movingId != null ? tr('Taşı') : tr('Yerleştir');
      if (plOkT.textContent !== ok) plOkT.textContent = ok;
      const hint = line && I.placeDown ? tr('Bitiş için dokun · iki parmakla kaydır') : tr('Dokun ya da sürükle · iki parmakla kaydır');
      if (plHint.textContent !== hint) plHint.textContent = hint;
      // the ✓ dims while the ghost stands where the building cannot go (red ghost; one building, not a wall line)
      const gs = safe(() => app.renderer._ghostSpec, null);
      plOk.classList.toggle('off', !!(gs && gs.valid === false));
      const turn = safe(() => I.canTurn(I.placing), false);
      plRot.classList.toggle('hidden', !turn);
      place.classList.toggle('m-line', !!line);
    }
    mob.placing = placing;

    // target banner
    const tg = I.targeting === 'amove' ? tr('Saldırarak yürü: haritada bir yere dokun') : I.targeting === 'patrol' ? tr('Devriye: varış noktasına dokun') : I.targeting === 'unload' ? tr('Boşalt: kıyıda bir yere dokun') : I.targeting ? tr('Haritada bir yere dokun') : I.flareArmed ? tr('İşaret: haritaya ya da mini haritaya dokun') : I.mobileRally ? tr('Toplanma noktası: haritaya dokun') : '';
    target.classList.toggle('hidden', !tg);
    if (tg && tgT.textContent !== tg) tgT.textContent = tg;

    // context chips
    const units = safe(() => I.ownUnits().length, 0) > 0;
    const bld = sel.length > 0 && safe(() => I.ownBuildings().length, 0) === sel.length;
    const costly = bld && (ui.buttons || []).some((b) => b && b.spec && b.spec.cost);
    const trains = bld && sel.some((id) => safe(() => I._trains(id), false));
    x5Chip.classList.toggle('hidden', !costly);
    queueChip.classList.toggle('hidden', !units);
    rallyChip.classList.toggle('hidden', !trains);
    selX.classList.toggle('hidden', !sel.length);
    x5Chip.classList.toggle('on', !!mob.x5);
    queueChip.classList.toggle('on', !!I.touchQueue);
    rallyChip.classList.toggle('on', !!I.mobileRally);
    ctx.classList.toggle('hidden', !sel.length || placing);

    // rail badges: idle soldiers on the army button, the alert button after an attack
    const im = ui.idleMilEl, imB = armyBtn.querySelector('.m-badge');
    const imN = im && !im.classList.contains('hidden') ? (im.querySelector('b')?.textContent || '') : '';
    if (imB.textContent !== imN) imB.textContent = imN;
    imB.classList.toggle('hidden', !imN || imN === '0');
    const aAge = now() - mob.alertAt;
    alertBtn.classList.toggle('hidden', aAge > ALERT_MS);
    alertBtn.classList.toggle('m-pulse', aAge < ALERT_PULSE_MS);

    // the age chip's gold dot when the next age can start
    ui.ageEl?.classList.toggle('m-ready', !!ui.ageBtn?.classList.contains('ready'));
    // More: a dot for unread mail or chat; the chat tile whenever there is a chat (single player: @claude feedback)
    const mailDot = mailBtn?.querySelector('.tb-dot');
    const unread = (mailDot && !mailDot.classList.contains('hidden')) || !!(ui.chatBadge && !ui.chatBadge.classList.contains('hidden') && ui.chatBadge.textContent);
    moreBtn.querySelector('.m-dot')?.classList.toggle('hidden', !unread);
    if (ui.chatBtn) { const d = safe(() => ui._chatAllowed(), false) ? '' : 'none'; if (ui.chatBtn.style.display !== d) ui.chatBtn.style.display = d; }
  }

  hud.classList.toggle('m-mmoff', mmOff);
  // ---------------------------------------------------------------- tech tree: one age at a time (tabs), no sideways scroll
  // ui.showTech builds the desktop grid (a label column, then one column per age); here each cell is tagged with its age
  // and only the chosen age's column shows next to the labels. Tiles, states and clicks stay ui.js's own.
  const showTech = fn(ui, 'showTech');
  if (showTech) ui.showTech = function () {
    showTech();
    const m = this.modalEl && this.modalEl.querySelector('.techmodal');
    const grid = m && m.querySelector('.techgrid');
    const n = (this.techAgeEls || []).length;
    if (!grid || !n) return;
    m.classList.add('mm-tech');
    [...grid.children].forEach((c, i) => { const k = i % (n + 1); if (k) c.dataset.age = String(k - 1); });
    const cur = safe(() => this.game.players[this._me()].age | 0, 0);
    const tabs = el('div', 'm-agetabs');
    const show = (a) => {
      this._mTechAge = a;
      grid.querySelectorAll('[data-age]').forEach((c) => c.classList.toggle('m-off', +c.dataset.age !== a));
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.a === a));
      grid.scrollTop = 0;
    };
    for (let a = 0; a < n; a++) {
      const b = el('button', a > cur ? 'm-fut' : '', (a > cur ? ico('x-lock') : '') + `<span>${tr('{0}. Çağ', a + 1)}</span>`);
      b.type = 'button'; b.dataset.a = String(a); b.disabled = a > cur;
      b.onclick = () => { safe(() => this._click()); show(a); };
      tabs.append(b);
    }
    const h2 = m.querySelector(':scope > h2');
    (h2 || m.firstChild).after(tabs);
    // the close and research-all buttons and the legend go into one foot row
    const foot = el('div', 'm-techfoot');
    const legend = m.querySelector(':scope > .techlegend');
    if (legend) foot.append(legend);
    m.querySelectorAll(':scope > .mbtn').forEach((b) => foot.append(b));
    m.append(foot);
    show(Math.min(this._mTechAge ?? cur, cur));
  };

  return mob;
}
