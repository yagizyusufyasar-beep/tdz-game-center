/* ==========================================================================
   ISLAND ROYALE — UI, HUD, MINIMAP, INVENTORY, MAP & END SCREENS
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR;
  const T = THREE;
  const UI = (IR.UI = {});
  const el = (UI.el = {});
  const cache = new Map();
  const W2 = 380; // minimap internal resolution
  let confettiParts = [], confettiCtx = null, confettiW = 0, confettiH = 0, confettiRunning = false;

  function $(id) { return document.getElementById(id); }
  function setText(id, txt) {
    if (cache.get(id) === txt) return;
    cache.set(id, txt);
    const e = el[id] || (el[id] = $(id));
    if (e) e.textContent = txt;
  }
  function setClass(node, cls, on) { if (!node) return; if (on) node.classList.add(cls); else node.classList.remove(cls); }
  function clearNode(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function rarityClass(r) { return 'rarity-' + IR.clamp(r || 1, 1, 5); }
  function itemInfo(id) {
    if (IR.WEAPONS[id]) {
      const d = IR.WEAPONS[id];
      return { name: d.name, sub: d.cat + ' · ' + IR.RARITY[d.rarity].name + ' · ' + IR.AMMO[d.ammo].name + ' · ' + d.mag + ' rounds', desc: d.desc, rarity: d.rarity, kind: 'weapon' };
    }
    if (IR.AMMO[id]) {
      const a = IR.AMMO[id];
      return { name: a.name + ' Rounds', sub: 'Ammunition · ' + a.pickup + ' per box · max ' + a.max, desc: 'Ammunition for compatible weapons.', rarity: a.rarity, kind: 'ammo' };
    }
    const d = IR.ITEMS[id];
    if (!d) return { name: 'Unknown', sub: '', desc: '', rarity: 1, kind: 'misc' };
    return { name: d.name, sub: d.desc, desc: d.desc, rarity: d.rarity, kind: d.kind };
  }
  function iconFor(id) {
    if (IR.AMMO[id]) return 'i-bullet';
    const d = IR.ITEMS[id];
    if (!d) return 'i-crate';
    switch (d.kind) {
      case 'heal': return id === 'bandage' ? 'i-bandage' : 'i-medkit';
      case 'boost': return id === 'energy' ? 'i-drink' : 'i-pills';
      case 'helmet': return 'i-helmet';
      case 'vest': return 'i-vest';
      case 'backpack': return 'i-bag';
    }
    return 'i-crate';
  }

  /* ====================================================================== */
  /* INITIALISE                                                             */
  /* ====================================================================== */
  UI.init = function () {
    // cache frequent elements
    const ids = [
      'hud', 'menu', 'loading', 'game-canvas', 'compass-track', 'compass', 'zone-banner', 'zone-phase', 'zone-timer', 'zone-progress-fill',
      'outside-warning', 'zone-dps', 'stat-alive', 'stat-kills', 'stat-time', 'minimap', 'minimap-zone-label', 'minimap-coords', 'kill-feed',
      'crosshair', 'hitmarker', 'enemy-tag', 'enemy-tag-name', 'enemy-tag-fill', 'kill-banner', 'kill-banner-title', 'kill-banner-sub',
      'action-progress', 'action-label', 'action-fill', 'plane-prompt', 'auto-jump-text', 'drop-prompt', 'drop-prompt-big', 'interact-hint',
      'interact-text', 'alt-mode', 'alt-value', 'alt-speed', 'alt-fill', 'alt-marker', 'notifications', 'heal-hud', 'vitals', 'weapon-hud',
      'vehicle-hud', 'vehicle-name', 'vehicle-speed', 'controls-bar', 'boost-fill', 'hp-fill', 'hp-text', 'hp-status', 'chip-helmet', 'chip-vest',
      'chip-bag', 'weapon-cat', 'weapon-name', 'ammo-mag', 'ammo-reserve', 'wslot-0', 'wslot-1', 'fire-mode', 'reload-hint-top',
      'inventory-overlay', 'map-overlay', 'pause-overlay', 'end-overlay', 'inventory-overlay', 'bigmap', 'inv-capacity', 'inv-gear',
      'inv-weapons', 'inv-backpack', 'inv-nearby', 'inv-nearby-count', 'inv-bag-label', 'map-timer-label', 'map-zone-info', 'end-kicker',
      'end-banner', 'end-subtitle', 'end-placement', 'end-placement-of', 'end-killer', 'end-stats', 'end-foot', 'confetti', 'btn-deploy', 'btn-howto',
      'btn-resume', 'btn-restart-pause', 'btn-quit', 'btn-again', 'btn-menu', 'set-sens', 'set-sens-val', 'set-vol', 'set-vol-val', 'set-scale',
      'set-scale-val', 'cam-select', 'difficulty-select', 'pause-alive', 'vignette-damage', 'vignette-zone', 'scope-overlay', 'damage-numbers',
      'loading-text', 'loading-bar', 'fps-debug', 'enemy-tag'
    ];
    for (const id of ids) el[id] = $(id);
    el.compassCaret = document.querySelector('.compass-caret');
    el.hpFill = el['hp-fill'];
    buildCompass();
    bindStaticEvents();
    confettiCtx = el.confetti ? el.confetti.getContext('2d') : null;
    window.addEventListener('resize', () => { cache.delete('compassCenter'); });
  };

  UI.buildCompass = buildCompass;
  function buildCompass() {
    const track = el['compass-track'];
    if (!track) return;
    const pxPerDeg = 3.0;
    let html = '';
    for (let d = -360; d <= 720; d += 5) {
      const x = (d + 360) * pxPerDeg;
      const norm = ((d % 360) + 360) % 360;
      let cls = 'ctick', label = null, lcls = 'ctick-label';
      if (norm % 45 === 0) {
        cls += ' major';
        const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
        label = names[norm]; lcls += ' major';
        if (norm === 0) lcls += ' north';
      } else if (norm % 15 === 0) {
        cls += ' mid'; label = String(norm);
      }
      html += '<span class="' + cls + '" style="left:' + x + 'px"></span>';
      if (label) html += '<span class="' + lcls + '" style="left:' + x + 'px">' + label + '</span>';
    }
    track.innerHTML = html;
    track.style.width = (1080 * pxPerDeg) + 'px';
  }

  /* ====================================================================== */
  /* STATIC EVENTS                                                          */
  /* ====================================================================== */
  function bindStaticEvents() {
    const G = IR.game;
    if (el['btn-deploy']) el['btn-deploy'].addEventListener('click', () => { IR.audio.init(); IR.audio.playClick(); G.deploy(); });
    if (el['btn-howto']) el['btn-howto'].addEventListener('click', () => {
      const menu = el.menu; menu.classList.toggle('manual-open');
      const panel = menu.querySelector('.menu-right'); if (panel) panel.classList.toggle('flash');
    });
    if (el['difficulty-select']) el['difficulty-select'].addEventListener('click', (e) => {
      const btn = e.target.closest('[data-diff]'); if (!btn) return;
      G.setDifficulty(btn.dataset.diff);
      el['difficulty-select'].querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      const feat = document.querySelector('.menu-features .feat b');
      if (feat) feat.textContent = String((IR.DIFFICULTIES[btn.dataset.diff] || IR.DIFFICULTIES.normal).bots + 1);
    });
    // overlays close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => G.closeOverlay()));
    // overlay backdrop click closes (but not sheet)
    for (const id of ['inventory-overlay', 'map-overlay', 'pause-overlay']) {
      const ov = $(id);
      if (ov) ov.addEventListener('mousedown', (e) => { if (e.target === ov) G.closeOverlay(); });
    }
    // inventory actions
    if (el['inventory-overlay']) el['inventory-overlay'].addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]'); if (!t) return;
      const a = t.dataset.action;
      if (a === 'close') G.closeOverlay();
      else if (a === 'use') { G.useItem(t.dataset.id); UI.renderInventory(); }
      else if (a === 'drop') { G.dropStack(t.dataset.id); UI.renderInventory(); }
      else if (a === 'equip') { G.switchWeapon(parseInt(t.dataset.slot, 10)); UI.renderInventory(); }
      else if (a === 'dropweapon') { G.dropWeaponSlot(parseInt(t.dataset.slot, 10)); UI.renderInventory(); }
      else if (a === 'dropgear') { G.dropGear(t.dataset.kind); UI.renderInventory(); }
      else if (a === 'take') { G.pickupLootById(parseInt(t.dataset.id, 10)); UI.renderInventory(); }
    });
    // map click
    if (el.bigmap) el.bigmap.addEventListener('click', (e) => {
      const rect = el.bigmap.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * el.bigmap.width;
      const py = ((e.clientY - rect.top) / rect.height) * el.bigmap.height;
      G.setWaypointFromBigMap(px, py);
    });
    // pause buttons
    if (el['btn-resume']) el['btn-resume'].addEventListener('click', () => G.closeOverlay());
    if (el['btn-restart-pause']) el['btn-restart-pause'].addEventListener('click', () => G.restartMatch());
    if (el['btn-quit']) el['btn-quit'].addEventListener('click', () => G.quitToMenu());
    if (el['btn-again']) el['btn-again'].addEventListener('click', () => G.restartMatch());
    if (el['btn-menu']) el['btn-menu'].addEventListener('click', () => G.quitToMenu());
    // settings
    if (el['set-sens']) el['set-sens'].addEventListener('input', () => {
      G.settings.sensitivity = parseFloat(el['set-sens'].value);
      el['set-sens-val'].textContent = G.settings.sensitivity.toFixed(2);
    });
    if (el['set-vol']) el['set-vol'].addEventListener('input', () => {
      G.settings.volume = parseFloat(el['set-vol'].value);
      el['set-vol-val'].textContent = Math.round(G.settings.volume * 100) + '%';
      IR.audio.setVolume(G.settings.volume);
    });
    if (el['set-scale']) el['set-scale'].addEventListener('input', () => {
      G.settings.renderScale = parseFloat(el['set-scale'].value);
      el['set-scale-val'].textContent = Math.round(G.settings.renderScale * 100) + '%';
      G.applyRenderScale();
    });
    if (el['cam-select']) el['cam-select'].addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cam]'); if (!btn) return;
      G.setCameraMode(btn.dataset.cam);
    });
  }

  /* ====================================================================== */
  /* NOTIFICATIONS / FEED / FLOATING TEXT                                   */
  /* ====================================================================== */
  UI.notify = function (text, type) {
    const box = el.notifications; if (!box) return;
    while (box.children.length >= 5) box.removeChild(box.firstChild);
    const d = document.createElement('div');
    d.className = 'toast' + (type ? ' ' + type : '');
    d.textContent = text;
    box.appendChild(d);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 380); }, 3300);
  };

  UI.addKillFeed = function (entry) {
    // entry: {killer, victim, weapon, me, zone}
    const box = el['kill-feed']; if (!box) return;
    const d = document.createElement('div');
    d.className = 'kf-entry' + (entry.me ? ' me' : '') + (entry.zone ? ' zone' : '');
    let html = '';
    if (entry.zone) {
      html = '<span class="kf-killer">BLUE ZONE</span><span class="kf-weap">eliminated</span><span class="kf-victim">' + IR.escapeHtml(entry.victim) + '</span>';
    } else {
      html = '<span class="kf-killer">' + IR.escapeHtml(entry.killer) + '</span><span class="kf-weap">[ <b>' + IR.escapeHtml(entry.weapon || '—') + '</b> ]</span><span class="kf-victim">' + IR.escapeHtml(entry.victim) + '</span>';
    }
    d.innerHTML = html;
    box.insertBefore(d, box.firstChild);
    while (box.children.length > 6) box.removeChild(box.lastChild);
    setTimeout(() => { d.classList.add('out'); setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 450); }, 7000);
  };

  UI.clearKillFeed = function () { clearNode(el['kill-feed']); };
  UI.clearNotifications = function () { clearNode(el.notifications); };

  UI.showDamageNumber = function (text, cls) {
    const box = el['damage-numbers']; if (!box) return;
    const d = document.createElement('div');
    d.className = 'dmg-num ' + (cls || '');
    d.textContent = text;
    d.style.left = (50 + (Math.random() * 7 - 3.5)) + '%';
    d.style.top = (46 + (Math.random() * 5 - 2.5)) + '%';
    box.appendChild(d);
    setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 760);
  };

  UI.showHitmarker = function (kill, head) {
    const h = el.hitmarker; if (!h) return;
    h.classList.remove('show', 'kill', 'head');
    if (kill) h.classList.add('kill');
    else if (head) h.classList.add('head');
    void h.offsetWidth;
    h.classList.add('show');
  };

  let bannerTimer = null;
  UI.showKillBanner = function (title, sub, danger) {
    const b = el['kill-banner']; if (!b) return;
    el['kill-banner-title'].textContent = title;
    el['kill-banner-sub'].textContent = sub || '';
    b.style.borderColor = danger ? 'rgba(255,80,80,.7)' : '';
    el['kill-banner-title'].style.color = danger ? '#ff8a7f' : '';
    b.classList.add('show');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), 2300);
  };
  UI.hideKillBanner = function () { if (el['kill-banner']) el['kill-banner'].classList.remove('show'); };

  UI.setInteract = function (text, rarity) {
    if (!text) { el['interact-hint'].classList.remove('show'); return; }
    setText('interact-text', text);
    el['interact-hint'].style.setProperty('--rar', rarity ? IR.RARITY[rarity].color : '#f6a821');
    el['interact-hint'].classList.add('show');
  };
  UI.clearInteract = function () { if (el['interact-hint']) el['interact-hint'].classList.remove('show'); };

  /* ====================================================================== */
  /* COMPASS / MINIMAP / MAP                                                 */
  /* ====================================================================== */
  function updateCompass(yaw) {
    const track = el['compass-track']; if (!track) return;
    let center = cache.get('compassCenter');
    if (!center) { center = el.compass ? el.compass.clientWidth / 2 : 230; cache.set('compassCenter', center); }
    let deg = ((yaw * 180 / Math.PI) % 360 + 360) % 360;
    track.style.transform = 'translateX(' + (center - (deg + 360) * 3.0).toFixed(1) + 'px)';
  }
  UI.refreshCompassCenter = function () { cache.delete('compassCenter'); };

  function drawMapCommon(ctx, W, full) {
    const G = IR.game, z = G.zone, World = IR.World;
    const s = W / IR.WORLD_SIZE;
    const toPx = full ? (x, zz) => [(x + IR.HALF) * s, (zz + IR.HALF) * s] : null;
    // ---- zone circles and blue overlay
    const zNow = toPx(z.center.x, z.center.z), zNext = toPx(z.nextCenter.x, z.nextCenter.z);
    const rNow = z.currentR * s, rNext = z.nextR * s;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, W);
    ctx.arc(zNow[0], zNow[1], Math.max(1, rNow), 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(38,132,230,0.28)';
    ctx.fill('evenodd');
    ctx.restore();
    // current circle
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = full ? 2.5 : 2.2;
    ctx.shadowColor = 'rgba(70,180,255,.9)'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(zNow[0], zNow[1], Math.max(1, rNow), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // next circle
    ctx.save();
    ctx.setLineDash([full ? 7 : 5, full ? 5 : 4]);
    ctx.strokeStyle = '#b8ebff'; ctx.lineWidth = full ? 2 : 1.7;
    ctx.beginPath(); ctx.arc(zNext[0], zNext[1], Math.max(1, rNext), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // ---- flight path
    if (G.plane) {
      const t = G.plane.t;
      const active = t < G.plane.duration + 1;
      if (active || full) {
        const a = toPx(G.plane.start.x, G.plane.start.z), b = toPx(G.plane.end.x, G.plane.end.z);
        ctx.save();
        ctx.setLineDash([full ? 8 : 6, full ? 6 : 5]);
        ctx.strokeStyle = active ? 'rgba(255,209,102,.92)' : 'rgba(255,209,102,.38)';
        ctx.lineWidth = full ? 2.2 : 1.8;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        if (active) {
          const p = toPx(G.plane.pos.x, G.plane.pos.z);
          ctx.setLineDash([]);
          ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(G.plane.yaw);
          ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(0, -(full ? 9 : 7)); ctx.lineTo(full ? 8 : 6, full ? 7 : 5); ctx.lineTo(0, full ? 3 : 2); ctx.lineTo(-(full ? 8 : 6), full ? 7 : 5); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // ---- vehicles
    for (const v of G.vehicles) {
      if (!v || !v.root.visible) continue;
      if (G.player.vehicle === v) continue;
      const p = toPx(v.pos.x, v.pos.z);
      if (p[0] < -10 || p[0] > W + 10 || p[1] < -10 || p[1] > W + 10) continue;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(v.yaw);
      const sz = full ? 1 : 0.72;
      ctx.fillStyle = 'rgba(235,243,250,.92)'; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-3.2 * sz, -5.5 * sz, 6.4 * sz, 11 * sz, 2 * sz) : ctx.rect(-3 * sz, -5 * sz, 6 * sz, 10 * sz); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(30,45,60,.85)'; ctx.fillRect(-2.1 * sz, -2.2 * sz, 4.2 * sz, 4.4 * sz);
      ctx.restore();
    }

    // ---- airdrops
    for (const a of G.airdrops) {
      if (!a.active) continue;
      const p = toPx(a.x, a.z);
      const pulse = 1 + Math.sin(G.time * 5) * 0.15;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.scale((full ? 1.1 : 0.9) * pulse, (full ? 1.1 : 0.9) * pulse);
      ctx.fillStyle = '#ff4d4d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }

    // ---- waypoint
    if (G.waypoint) {
      const p = toPx(G.waypoint.x, G.waypoint.z);
      ctx.save(); ctx.translate(p[0], p[1]);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4; ctx.fillStyle = 'rgba(246,168,33,.35)';
      ctx.beginPath(); ctx.arc(0, 0, full ? 7 : 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // ---- player arrow
    const pl = G.player;
    let px, py, pyaw;
    if (G.mode === 'vehicle' && pl.vehicle) { px = pl.vehicle.pos.x; py = pl.vehicle.pos.z; pyaw = pl.vehicle.yaw; }
    else if (G.mode === 'plane' && G.plane) { px = G.plane.pos.x; py = G.plane.pos.z; pyaw = G.plane.yaw; }
    else { px = pl.pos.x; py = pl.pos.z; pyaw = pl.yaw; }
    if (!(G.mode === 'plane')) {
      const p = toPx(px, py);
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(pyaw);
      const sc = full ? 1.1 : 0.95;
      ctx.fillStyle = '#ffb43c'; ctx.strokeStyle = '#1b1305'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(0, -9 * sc); ctx.lineTo(6.2 * sc, 7 * sc); ctx.lineTo(0, 3.5 * sc); ctx.lineTo(-6.2 * sc, 7 * sc); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      if (full) {
        // subtle view cone
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(pyaw);
        ctx.fillStyle = 'rgba(255,180,60,.16)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 46, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawTownLabels(ctx, W, full, view) {
    // view: {cx, cz, radius, scalePx} in canvas pixels
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const town of IR.TOWNS) {
      const dx = town.x - view.cx, dz = town.z - view.cz;
      const px = dx * view.scalePx + W / 2, py = dz * view.scalePx + W / 2;
      if (px < 20 || px > W - 20 || py < 16 || py > W - 16) continue;
      const main = !town.outpost;
      const fs = full ? (main ? 16 : 13) : (main ? 17 : 14); // minimap canvas is 2x CSS resolution
      ctx.font = '700 ' + fs + 'px Bahnschrift, "Arial Narrow", Arial, sans-serif';
      ctx.lineWidth = full ? 3.5 : 4.5; ctx.strokeStyle = 'rgba(4,12,20,.85)'; ctx.lineJoin = 'round';
      const label = town.name.toUpperCase();
      ctx.strokeText(label, px, py);
      ctx.fillStyle = main ? 'rgba(255,255,255,.95)' : 'rgba(225,236,246,.85)';
      ctx.fillText(label, px, py);
    }
    ctx.restore();
  }

  // The minimap draws its dynamic layer in screen space so icons and labels keep a consistent size.
  UI.drawMinimap = function () {
    const G = IR.game, cv = el.minimap; if (!cv || !IR.World.mapCanvas) return;
    const ctx = cv.getContext('2d'); const W = cv.width;
    let cx, cz, viewR, pyaw;
    if (G.mode === 'plane' && G.plane) { cx = G.plane.pos.x; cz = G.plane.pos.z; viewR = 360; }
    else if (G.mode === 'vehicle' && G.player.vehicle) { cx = G.player.vehicle.pos.x; cz = G.player.vehicle.pos.z; viewR = 250; }
    else if (G.mode === 'drop') { cx = G.player.pos.x; cz = G.player.pos.z; viewR = 270; }
    else { cx = G.player.pos.x; cz = G.player.pos.z; viewR = 225; }
    const scalePx = W / (2 * viewR);
    const map = IR.World.mapCanvas, mapS = map.width / IR.WORLD_SIZE;
    const sx = (cx - viewR + IR.HALF) * mapS, sy = (cz - viewR + IR.HALF) * mapS, sw = 2 * viewR * mapS;
    const toPx = (x, z) => [(x - cx) * scalePx + W / 2, (z - cz) * scalePx + W / 2];
    ctx.save();
    ctx.fillStyle = '#0b2638'; ctx.fillRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(map, sx, sy, sw, sw, 0, 0, W, W);
    ctx.fillStyle = 'rgba(4,14,24,.12)'; ctx.fillRect(0, 0, W, W);
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, W); ctx.clip();
    // zone overlay + circles
    const z = G.zone;
    const zP = toPx(z.center.x, z.center.z), zN = toPx(z.nextCenter.x, z.nextCenter.z);
    const rP = z.currentR * scalePx, rN = z.nextR * scalePx;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, W); ctx.arc(zP[0], zP[1], Math.max(1, rP), 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(38,132,230,.27)'; ctx.fill('evenodd');
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.94)'; ctx.lineWidth = 4.2; ctx.shadowColor = 'rgba(70,180,255,.9)'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(zP[0], zP[1], Math.max(1, rP), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.setLineDash([10, 8]); ctx.strokeStyle = '#b8ebff'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(zN[0], zN[1], Math.max(1, rN), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // flight path
    if (G.plane) {
      const active = G.plane.t < G.plane.duration + 1;
      if (active) {
        const a = toPx(G.plane.start.x, G.plane.start.z), b = toPx(G.plane.end.x, G.plane.end.z);
        ctx.save(); ctx.setLineDash([12, 10]); ctx.strokeStyle = 'rgba(255,209,102,.92)'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        const p = toPx(G.plane.pos.x, G.plane.pos.z);
        ctx.setLineDash([]);
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(G.plane.yaw);
        ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(13, 12); ctx.lineTo(0, 6); ctx.lineTo(-13, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore(); ctx.restore();
      }
    }

    // vehicles
    for (const v of G.vehicles) {
      if (!v || !v.root.visible || G.player.vehicle === v) continue;
      const p = toPx(v.pos.x, v.pos.z);
      if (p[0] < -15 || p[0] > W + 15 || p[1] < -15 || p[1] > W + 15) continue;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(v.yaw);
      ctx.fillStyle = '#eaf2f9'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-7, -11, 14, 22, 4); else ctx.rect(-7, -11, 14, 22);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#23384b'; ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }

    // airdrops
    for (const a of G.airdrops) {
      if (!a.active) continue;
      const p = toPx(a.x, a.z);
      const pulse = 1 + Math.sin(G.time * 5) * 0.16;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1.8 * pulse, 1.8 * pulse);
      ctx.fillStyle = '#ff4d4d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }

    // waypoint
    if (G.waypoint) {
      const p = toPx(G.waypoint.x, G.waypoint.z);
      ctx.save(); ctx.translate(p[0], p[1]);
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4; ctx.fillStyle = 'rgba(246,168,33,.35)';
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // player arrow
    if (G.mode !== 'plane') {
      const p = toPx(cx, cz);
      let yaw = 0;
      if (G.mode === 'vehicle' && G.player.vehicle) yaw = G.player.vehicle.yaw; else yaw = G.player.yaw;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(yaw);
      ctx.fillStyle = '#ffb43c'; ctx.strokeStyle = '#1b1305'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(13, 15); ctx.lineTo(0, 7); ctx.lineTo(-13, 15); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // town labels
    drawTownLabels(ctx, W, false, { cx, cz, scalePx });
  };

  // Fix labels on minimap: drawTownLabels uses px = dx*scale + W/2, fine for minimap; for full map use scale=W/WORLD_SIZE and cx=0,cz=0.
  UI.drawBigMap = function () {
    const G = IR.game, cv = el.bigmap; if (!cv || !IR.World.mapCanvas) return;
    const ctx = cv.getContext('2d'); const W = cv.width;
    ctx.clearRect(0, 0, W, W);
    ctx.drawImage(IR.World.mapCanvas, 0, 0, W, W);
    ctx.fillStyle = 'rgba(4,14,24,.1)'; ctx.fillRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, W); ctx.clip();
    drawMapCommon(ctx, W, true);
    ctx.restore();
    drawTownLabels(ctx, W, true, { cx: 0, cz: 0, scalePx: W / IR.WORLD_SIZE });
    // grid coordinates
    ctx.save();
    ctx.font = '600 10px Bahnschrift, Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    for (let i = 0; i < 5; i++) {
      ctx.fillText(String.fromCharCode(65 + i), (W * i) / 5 + 5, 5);
      ctx.fillText(String(i + 1), 5, (W * i) / 5 + 5);
    }
    ctx.restore();
  };

  UI.updateMapSide = function () {
    const G = IR.game, z = G.zone;
    const info = el['map-zone-info'], lbl = el['map-timer-label'];
    if (!info) return;
    let status, timer;
    if (!z.started) { status = 'Waiting for drop'; timer = 'PHASE 1'; }
    else if (z.final) { status = 'Final Zone'; timer = 'FINAL ZONE'; }
    else if (z.shrinking) { status = 'Zone closing'; timer = 'PHASE ' + (z.phaseIndex + 1) + ' · CLOSING'; }
    else { status = 'Next shrink in'; timer = 'PHASE ' + (z.phaseIndex + 1) + ' · ' + IR.formatTime(z.timeLeft); }
    if (lbl) lbl.textContent = timer;
    const dps = z.shrinking || z.phaseIndex > 0 || z.started ? z.dps : IR.ZONE_PHASES[0].dps;
    const distToNext = Math.max(0, Math.hypot(G.player.pos.x - z.nextCenter.x, G.player.pos.z - z.nextCenter.z) - z.nextR);
    info.innerHTML =
      '<div class="mzi-row"><span>Status</span><b>' + status + '</b></div>' +
      '<div class="mzi-row"><span>Time</span><b>' + IR.formatTime(z.timeLeft) + '</b></div>' +
      '<div class="mzi-row"><span>Current radius</span><b>' + Math.round(z.currentR) + ' m</b></div>' +
      '<div class="mzi-row"><span>Next radius</span><b>' + Math.round(z.nextR) + ' m</b></div>' +
      '<div class="mzi-row"><span>Outside damage</span><b>' + dps.toFixed(1) + ' HP/s</b></div>' +
      '<div class="mzi-row"><span>Distance to safety</span><b>' + (distToNext <= 0 ? 'INSIDE' : Math.round(distToNext) + ' m') + '</b></div>';
  };

  /* ====================================================================== */
  /* INVENTORY                                                              */
  /* ====================================================================== */
  UI.renderInventory = function () {
    const G = IR.game, p = G.player, inv = p.inventory, cap = G.getCapacity(), used = inv.length;
    setText('inv-capacity', 'CAPACITY ' + used + ' / ' + cap);
    if (el['inv-bag-label']) el['inv-bag-label'].textContent = p.gear.backpack ? IR.ITEMS[p.gear.backpack.id].name : 'No Backpack';

    // gear
    let gHtml = '';
    const gearKinds = [['helmet', 'Helmet'], ['vest', 'Vest'], ['backpack', 'Backpack']];
    for (const [kind, label] of gearKinds) {
      const gear = p.gear[kind];
      const ic = kind === 'backpack' ? 'i-bag' : 'i-' + kind;
      if (gear) {
        const def = IR.ITEMS[gear.id];
        let sub = 'Lv.' + gear.lvl + ' ' + label + ' · ' + Math.round((gear.reduction || 0) * 100) + '% reduction';
        if (kind === 'backpack') sub = 'Lv.' + gear.lvl + ' Backpack · ' + cap + ' slots';
        else sub += ' · Durability ' + Math.ceil(gear.dur) + '/' + gear.maxDur;
        gHtml += '<div class="inv-row ' + rarityClass(def.rarity) + '"><div class="inv-ic"><svg><use href="#' + ic + '"/></svg></div><div class="inv-main"><div class="inv-name">' + def.name + '</div><div class="inv-sub">' + sub + '</div></div><div class="inv-actions"><button class="mini-btn danger" data-action="dropgear" data-kind="' + kind + '">DROP</button></div></div>';
      } else {
        gHtml += '<div class="inv-row empty"><div class="inv-ic"><svg><use href="#' + ic + '"/></svg></div><div class="inv-main"><div class="inv-name">No ' + label + '</div><div class="inv-sub">Find one while looting</div></div></div>';
      }
    }
    el['inv-gear'].innerHTML = gHtml;

    // weapons
    let wHtml = '';
    for (let s = 0; s < 2; s++) {
      const w = p.weapons[s];
      if (w) {
        const def = IR.WEAPONS[w.id]; const active = s === p.activeSlot;
        wHtml += '<div class="inv-wslot ' + (active ? 'active ' : '') + rarityClass(def.rarity) + '" data-action="equip" data-slot="' + s + '">' +
          '<div class="slot-no">' + (s + 1) + '</div><div class="iw-main"><div class="iw-name">' + def.name + '</div><div class="iw-sub">' + def.cat + ' · ' + IR.AMMO[def.ammo].name + ' · Mag ' + w.mag + '/' + def.mag + (active ? ' · EQUIPPED' : '') + '</div></div>' +
          '<div class="iw-actions">' + (!active ? '<button class="mini-btn primary" data-action="equip" data-slot="' + s + '">EQUIP</button>' : '') + '<button class="mini-btn danger" data-action="dropweapon" data-slot="' + s + '">DROP</button></div></div>';
      } else {
        wHtml += '<div class="inv-wslot empty"><div class="slot-no">' + (s + 1) + '</div><div class="iw-main"><div class="iw-name">Empty Weapon Slot</div><div class="iw-sub">Weapons you find can be equipped here</div></div></div>';
      }
    }
    el['inv-weapons'].innerHTML = wHtml;

    // backpack
    if (!inv.length) {
      el['inv-backpack'].innerHTML = '<div class="inv-empty">Backpack is empty.<br>Search houses, warehouses and supply drops for ammo, healing items and gear.</div>';
    } else {
      let bHtml = '';
      for (const st of inv) {
        const info = itemInfo(st.id);
        const kind = IR.ITEMS[st.id] ? IR.ITEMS[st.id].kind : 'ammo';
        const usable = kind === 'heal' || kind === 'boost';
        bHtml += '<div class="inv-item ' + rarityClass(info.rarity) + '"><div class="ii-badge"><svg><use href="#' + iconFor(st.id) + '"/></svg></div>' +
          '<div class="ii-main"><div class="ii-name">' + info.name + '</div><div class="ii-sub">' + info.sub + '</div></div><div class="ii-count">×' + st.count + '</div>' +
          '<div class="ii-actions">' + (usable ? '<button class="mini-btn primary" data-action="use" data-id="' + st.id + '">USE</button>' : '') +
          '<button class="mini-btn danger" data-action="drop" data-id="' + st.id + '">DROP</button></div></div>';
      }
      el['inv-backpack'].innerHTML = bHtml;
    }

    // nearby loot
    const near = [];
    for (const n of G.loot.nodes) {
      if (!n.active) continue;
      const dx = n.x - p.pos.x, dz = n.z - p.pos.z, dy = n.y - p.pos.y;
      if (Math.abs(dx) > 6.5 || Math.abs(dz) > 6.5 || dy < -1.5 || dy > 4.5) continue;
      near.push({ n, d: Math.hypot(dx, dz, dy) });
    }
    near.sort((a, b) => a.d - b.d);
    setText('inv-nearby-count', near.length ? near.length + ' nearby' : '');
    if (!near.length) {
      el['inv-nearby'].innerHTML = '<div class="inv-empty">Nothing nearby.<br>Walk up to glowing loot and press <kbd>F</kbd>, or open this panel next to items.</div>';
    } else {
      let nHtml = '';
      for (const item of near.slice(0, 10)) {
        const n = item.n; const info = itemInfo(n.itemId);
        let name = info.name;
        if (n.weapon) name = IR.WEAPONS[n.weapon].name + ' <span style="color:#9eb0c1;font-weight:400">· mag ' + n.mag + '</span>';
        const sub = info.sub || (n.count > 1 ? '×' + n.count : '');
        nHtml += '<div class="inv-item ' + rarityClass(info.rarity) + '"><div class="ii-badge"><svg><use href="#' + (n.weapon ? 'i-bullet' : iconFor(n.itemId)) + '"/></svg></div>' +
          '<div class="ii-main"><div class="ii-name">' + name + '</div><div class="ii-sub">' + (n.weapon ? (IR.WEAPONS[n.weapon].cat + ' · ' + IR.RARITY[info.rarity].name) : info.sub) + '</div></div>' +
          (n.count > 1 && !n.weapon ? '<div class="ii-count">×' + n.count + '</div>' : '') +
          '<div class="ii-actions"><button class="mini-btn primary" data-action="take" data-id="' + n.id + '">TAKE</button></div></div>';
      }
      el['inv-nearby'].innerHTML = nHtml;
    }
  };

  /* ====================================================================== */
  /* HUD UPDATE                                                             */
  /* ====================================================================== */
  UI.updateHUD = function (dt) {
    const G = IR.game, p = G.player, z = G.zone;
    if (!G || G.state === 'menu' || G.state === 'loading') return;
    const t = G.time;

    // ----- compass
    let cyaw = p.yaw;
    if (G.mode === 'plane' && G.plane) cyaw = G.plane.yaw;
    else if (G.mode === 'vehicle' && p.vehicle) cyaw = p.vehicle.yaw;
    updateCompass(cyaw);

    // ----- stats
    setText('stat-alive', String(G.aliveCount));
    setText('stat-kills', String(p.stats.kills));
    setText('stat-time', IR.formatClock(G.matchTime));

    // ----- zone banner
    const banner = el['zone-banner']; const phase = z.phaseIndex;
    if (!z.started) {
      setText('zone-phase', 'PHASE 1');
      setText('zone-timer', IR.formatTime(z.timeLeft));
      setClass(banner, 'closing', false); setClass(banner, 'final', false);
      el['zone-progress-fill'].style.width = '100%';
      setText('minimap-zone-label', 'PHASE 1');
    } else if (z.final) {
      setText('zone-phase', 'FINAL ZONE');
      setText('zone-timer', 'SUDDEN DEATH');
      setClass(banner, 'closing', false); setClass(banner, 'final', true);
      el['zone-progress-fill'].style.width = '100%';
      setText('minimap-zone-label', 'FINAL ZONE');
    } else if (z.shrinking) {
      setText('zone-phase', 'PHASE ' + (phase + 1) + ' · CLOSING');
      const remain = Math.max(0, z.shrinkDur - z.shrinkT);
      setText('zone-timer', IR.formatTime(remain));
      setClass(banner, 'closing', true); setClass(banner, 'final', false);
      el['zone-progress-fill'].style.width = Math.max(0, (1 - z.shrinkT / z.shrinkDur) * 100).toFixed(1) + '%';
      setText('minimap-zone-label', 'PHASE ' + (phase + 1) + ' CLOSING');
    } else {
      setText('zone-phase', 'PHASE ' + (phase + 1));
      setText('zone-timer', IR.formatTime(z.timeLeft));
      setClass(banner, 'closing', z.timeLeft <= 10); setClass(banner, 'final', false);
      const total = IR.ZONE_PHASES[Math.min(phase, IR.ZONE_PHASES.length - 1)].wait;
      el['zone-progress-fill'].style.width = IR.clamp((z.timeLeft / total) * 100, 0, 100).toFixed(1) + '%';
      setText('minimap-zone-label', 'PHASE ' + (phase + 1));
    }
    const outside = z.started && (G.mode === 'ground' || G.mode === 'vehicle') && Math.hypot(p.pos.x - z.center.x, p.pos.z - z.center.z) > z.currentR;
    setClass(el['outside-warning'], 'show', outside);
    if (outside) setText('zone-dps', '−' + z.dps.toFixed(1) + ' HP/S');
    el['vignette-zone'].style.opacity = outside ? '0.9' : '0';
    // damage flash
    el['vignette-damage'].style.opacity = String(IR.clamp(G.damageFlash, 0, 1));

    // ----- vitals
    const hp = Math.max(0, Math.min(100, p.hp));
    el['hp-fill'].style.width = hp.toFixed(1) + '%';
    el['hp-fill'].classList.toggle('low', hp <= 30);
    el['hp-fill'].classList.toggle('healing', !!p.healing && p.healing.def.kind === 'heal');
    el['hp-text'].innerHTML = '<b>' + Math.ceil(hp) + '</b><span>/ 100</span>';
    el['boost-fill'].style.width = IR.clamp(p.boost, 0, 100) + '%';
    setText('hp-status', p.healing ? p.healing.def.name.toUpperCase() : (p.boost > 0 ? 'BOOSTED' : ''));
    // gear chips
    const chips = [['chip-helmet', p.gear.helmet, 'HELMET', 'NO HELMET'], ['chip-vest', p.gear.vest, 'VEST', 'NO VEST'], ['chip-bag', p.gear.backpack, 'PACK', 'NO PACK']];
    for (const [id, gear, label, none] of chips) {
      const c = el[id]; if (!c) continue;
      c.classList.toggle('on', !!gear);
      c.classList.toggle('lv2', !!gear && gear.lvl === 2);
      c.classList.toggle('lv3', !!gear && gear.lvl === 3);
      const span = c.querySelector('span');
      const txt = gear ? label + ' LV.' + gear.lvl : none;
      if (span.textContent !== txt) span.textContent = txt;
      let dur = 100;
      if (gear) {
        if (gear.maxDur) dur = IR.clamp((gear.dur / gear.maxDur) * 100, 0, 100);
        else if (id === 'chip-bag') dur = (gear.lvl / 3) * 100;
      }
      c.style.setProperty('--dur', dur.toFixed(0) + '%');
    }
    // heal counts
    const q = G.quickHeals;
    for (const id of q) {
      const cnt = G.countItem(id);
      setText('cnt-' + id, String(cnt));
      const slot = document.querySelector('.heal-slot[data-heal="' + id + '"]');
      if (slot) { slot.classList.toggle('has', cnt > 0); slot.classList.toggle('active', !!p.healing && p.healing.id === id); }
    }

    // ----- weapon hud
    const aw = G.activeWeapon();
    if (aw) {
      const def = IR.WEAPONS[aw.id];
      setText('weapon-cat', def.cat + ' · ' + IR.RARITY[def.rarity].name);
      setText('weapon-name', def.name);
      setText('ammo-mag', String(aw.mag));
      const reserve = G.countItem(def.ammo);
      setText('ammo-reserve', '/ ' + reserve);
      el['ammo-mag'].classList.toggle('low', aw.mag <= Math.max(1, Math.ceil(def.mag * 0.2)));
      setText('fire-mode', def.auto ? 'AUTO' : (def.pellets > 1 ? '2× SHOT' : (def.cat === 'Sniper Rifle' ? 'BOLT' : 'SEMI')));
      const rh = aw.mag === 0 && reserve > 0;
      el['reload-hint-top'].classList.toggle('empty', rh);
      setText('reload-hint-top', aw.mag === 0 && reserve === 0 ? 'NO AMMO' : 'R RELOAD');
    } else {
      setText('weapon-cat', 'UNARMED');
      setText('weapon-name', 'Unarmed');
      setText('ammo-mag', '—'); setText('ammo-reserve', '/ —');
      el['ammo-mag'].classList.remove('low');
      setText('fire-mode', '—'); setText('reload-hint-top', 'R RELOAD');
    }
    for (let s = 0; s < 2; s++) {
      const ws = el['wslot-' + s]; if (!ws) continue;
      ws.classList.toggle('active', s === p.activeSlot);
      const w = p.weapons[s];
      const b = ws.querySelector('b'), sp = ws.querySelector('span');
      const nm = w ? IR.WEAPONS[w.id].name : 'Empty';
      const sub = w ? IR.WEAPONS[w.id].cat : '—';
      if (b.textContent !== nm) b.textContent = nm;
      if (sp.textContent !== sub) sp.textContent = sub;
    }

    // ----- crosshair
    const ch = el.crosshair;
    if (ch) {
      ch.classList.toggle('no-weapon', !aw);
      ch.classList.toggle('reloading', !!p.reloading);
      const spread = G.currentSpread || 0.02;
      const gap = IR.clamp(5 + spread * 300 + (p.movingFast ? 4 : 0) - G.adsAmt * 3, 4.5, 26);
      ch.style.setProperty('--gap', gap.toFixed(1) + 'px');
    }
    document.body.classList.toggle('ads', G.adsAmt > 0.55 && G.mode === 'ground');
    document.body.classList.toggle('scoped', !!G.scopedIn);
    el['scope-overlay'].classList.toggle('active', !!G.scopedIn);

    // ----- action progress
    const ap = el['action-progress'];
    if (p.reloading) {
      ap.classList.add('show'); setText('action-label', 'RELOADING');
      el['action-fill'].style.width = IR.clamp((p.reloading.time / p.reloading.dur) * 100, 0, 100) + '%';
    } else if (p.healing) {
      ap.classList.add('show'); setText('action-label', 'USING ' + p.healing.def.name.toUpperCase());
      el['action-fill'].style.width = IR.clamp((p.healing.time / p.healing.dur) * 100, 0, 100) + '%';
    } else ap.classList.remove('show');

    // ----- plane / drop prompts
    if (G.mode === 'plane' && G.plane) {
      const remain = Math.max(0, G.plane.autoJump - G.plane.t);
      setText('auto-jump-text', 'Auto-jump in ' + IR.formatClock(remain) + '  ·  Flight path shown on map');
    }
    if (G.mode === 'drop') {
      const gy = Math.max(0, IR.heightAt(p.pos.x, p.pos.z));
      const agl = Math.max(0, p.pos.y - gy);
      setText('alt-mode', p.chuteOpen ? 'PARACHUTE' : 'FREEFALL');
      setText('alt-value', String(Math.round(agl)));
      setText('alt-speed', (p.vel.y >= 0 ? '+' : '') + Math.round(p.vel.y) + ' m/s');
      const pct = IR.clamp(agl / 290, 0, 1) * 100;
      el['alt-fill'].style.height = pct.toFixed(1) + '%';
      el['alt-marker'].style.bottom = pct.toFixed(1) + '%';
      if (p.chuteOpen) {
        if (el['drop-prompt-big'].dataset.mode !== 'chute') {
          el['drop-prompt-big'].dataset.mode = 'chute';
          el['drop-prompt-big'].innerHTML = '<kbd>W</kbd> GLIDE FASTER &nbsp;·&nbsp; <kbd>A</kbd><kbd>D</kbd> STEER';
          el['drop-prompt-big'].nextElementSibling.innerHTML = 'Mouse steers your parachute · Land near a town to loot';
        }
      } else {
        if (el['drop-prompt-big'].dataset.mode !== 'free') {
          el['drop-prompt-big'].dataset.mode = 'free';
          el['drop-prompt-big'].innerHTML = '<kbd>SPACE</kbd> OPEN PARACHUTE';
          el['drop-prompt-big'].nextElementSibling.innerHTML = 'Mouse steers · <kbd>W</kbd> dive faster · <kbd>S</kbd> slow down';
        }
      }
    }

    // ----- vehicle
    if (G.mode === 'vehicle' && p.vehicle) {
      setText('vehicle-name', p.vehicle.name);
      setText('vehicle-speed', String(Math.round(Math.abs(p.vehicle.speed) * 3.6)));
    }

    // ----- enemy name tag (near crosshair)
    const et = el['enemy-tag'];
    if (et) {
      let best = null, bestD = 1e9;
      if ((G.mode === 'ground' || G.mode === 'vehicle') && G.camera) {
        const W = window.innerWidth, H = window.innerHeight;
        for (const b of G.bots) {
          if (!b.alive || b.state !== 'active') continue;
          const dx = b.pos.x - G.camera.position.x, dz = b.pos.z - G.camera.position.z;
          const dd = dx * dx + dz * dz;
          if (dd > 130 * 130) continue;
          _etVec.set(b.pos.x, b.pos.y + 1.86, b.pos.z).project(G.camera);
          if (_etVec.z > 1 || _etVec.z < -1) continue;
          if (Math.abs(_etVec.x) > 0.085 || Math.abs(_etVec.y) > 0.14) continue;
          const score = Math.abs(_etVec.x) + Math.abs(_etVec.y) * 0.6 + dd * 0.00004;
          if (score < bestD) { bestD = score; best = { b, x: (_etVec.x * 0.5 + 0.5) * W, y: (-_etVec.y * 0.5 + 0.5) * H - 22 }; }
        }
      }
      if (best) {
        et.style.display = 'flex'; et.style.left = best.x.toFixed(1) + 'px'; et.style.top = best.y.toFixed(1) + 'px';
        setText('enemy-tag-name', best.b.name);
        el['enemy-tag-fill'].style.width = IR.clamp(best.b.hp, 0, 100) + '%';
      } else { et.style.display = 'none'; }
    }

    // ----- minimap
    UI.drawMinimap();
    const coords = Math.round(p.pos.x) + ', ' + Math.round(p.pos.z);
    setText('minimap-coords', coords);
  };
  const _etVec = new T.Vector3();

  /* ====================================================================== */
  /* OVERLAYS                                                               */
  /* ====================================================================== */
  UI.showSheet = function (name) {
    for (const id of ['inventory-overlay', 'map-overlay', 'pause-overlay']) {
      const node = el[id]; if (node) node.classList.toggle('hidden', id !== name + '-overlay');
    }
    if (name === 'inventory') UI.renderInventory();
    if (name === 'map') { UI.drawBigMap(); UI.updateMapSide(); }
    if (name === 'pause') {
      const G = IR.game;
      setText('pause-alive', G.aliveCount + ' ALIVE · ' + G.player.stats.kills + ' KILLS');
      if (el['set-sens']) { el['set-sens'].value = G.settings.sensitivity; el['set-sens-val'].textContent = G.settings.sensitivity.toFixed(2); }
      if (el['set-vol']) { el['set-vol'].value = G.settings.volume; el['set-vol-val'].textContent = Math.round(G.settings.volume * 100) + '%'; }
      if (el['set-scale']) { el['set-scale'].value = G.settings.renderScale; el['set-scale-val'].textContent = Math.round(G.settings.renderScale * 100) + '%'; }
      if (el['cam-select']) el['cam-select'].querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cam === G.player.camMode));
    }
  };
  UI.hideSheets = function () {
    for (const id of ['inventory-overlay', 'map-overlay', 'pause-overlay']) {
      const node = el[id]; if (node) node.classList.add('hidden');
    }
  };
  UI.showMenu = function () {
    el.menu.classList.remove('hidden');
    el.hud.classList.add('hidden');
    el['end-overlay'].classList.add('hidden');
    el['end-overlay'].classList.remove('victory', 'defeat');
    UI.hideSheets();
  };
  UI.hideMenu = function () { el.menu.classList.add('hidden'); el.hud.classList.remove('hidden'); };
  UI.setCameraButtons = function (mode) {
    if (el['cam-select']) el['cam-select'].querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
  };

  /* ====================================================================== */
  /* END SCREEN + CONFETTI                                                  */
  /* ====================================================================== */
  UI.showEnd = function (info) {
    const G = IR.game;
    const ov = el['end-overlay'];
    ov.classList.remove('hidden', 'victory', 'defeat');
    ov.classList.add(info.victory ? 'victory' : 'defeat');
    UI.hideSheets();
    el.hud.classList.add('hidden');
    if (info.victory) {
      el['end-kicker'].textContent = 'MATCH COMPLETE · LAST ONE STANDING';
      el['end-banner'].textContent = 'WINNER WINNER CHICKEN DINNER!';
      el['end-subtitle'].textContent = 'You outlasted ' + (info.total - 1) + ' opponents and claimed the island.';
      el['end-killer'].innerHTML = 'Flawless survival. The blue zone never stood a chance.';
    } else {
      el['end-kicker'].textContent = 'MATCH COMPLETE · ELIMINATED';
      el['end-banner'].textContent = 'ELIMINATED';
      el['end-subtitle'].textContent = 'You fought hard, but the island had other plans. Gear up and drop again.';
      let kline = '';
      if (info.source === 'zone') kline = 'Consumed by the <b>Blue Zone</b>.';
      else if (info.source === 'fall') kline = 'Took a fatal fall. Watch that altitude.';
      else kline = 'Eliminated by <b>' + IR.escapeHtml(info.killerName || 'Unknown') + '</b>' + (info.weaponName ? ' with ' + IR.escapeHtml(info.weaponName) : '') + '.';
      el['end-killer'].innerHTML = kline;
    }
    el['end-placement'].textContent = '#' + info.placement;
    el['end-placement-of'].textContent = 'OF ' + info.total;
    const stats = [
      ['KILLS', String(info.kills), true],
      ['DAMAGE DEALT', String(Math.round(info.damage)), false],
      ['SURVIVED', IR.formatClock(info.time), false],
      ['ACCURACY', Math.round(info.accuracy) + '%', false],
      ['DISTANCE', info.distance >= 1000 ? (info.distance / 1000).toFixed(2) + ' km' : Math.round(info.distance) + ' m', false],
      ['ITEMS LOOTED', String(info.looted), false]
    ];
    el['end-stats'].innerHTML = stats.map((s) => '<div class="es-card' + (s[2] ? ' highlight' : '') + '"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>').join('');
    el['end-foot'].textContent = 'ISLAND ROYALE · ' + (G.diff.label || 'Regular').toUpperCase() + ' · ' + info.total + ' COMBATANTS';
    if (info.victory) startConfetti();
    else { confettiRunning = false; if (confettiCtx) confettiCtx.clearRect(0, 0, el.confetti.width, el.confetti.height); }
  };

  function startConfetti() {
    const cv = el.confetti; if (!cv) return;
    confettiW = cv.width = window.innerWidth; confettiH = cv.height = window.innerHeight;
    confettiParts = [];
    const colors = ['#ffd166', '#f6a821', '#ffffff', '#ff8a3d', '#48c5ff', '#7ed957'];
    for (let i = 0; i < 170; i++) {
      confettiParts.push({
        x: Math.random() * confettiW, y: Math.random() * -confettiH - 20,
        w: 5 + Math.random() * 7, h: 8 + Math.random() * 10,
        vx: (Math.random() - 0.5) * 70, vy: 110 + Math.random() * 160,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 8,
        color: colors[Math.floor(Math.random() * colors.length)], sway: Math.random() * 6.28
      });
    }
    confettiRunning = true;
  }

  UI.updateConfetti = function (dt) {
    if (!confettiRunning || !confettiCtx || !el.confetti) return;
    const cv = el.confetti;
    if (cv.width !== window.innerWidth || cv.height !== window.innerHeight) { confettiW = cv.width = window.innerWidth; confettiH = cv.height = window.innerHeight; }
    const ctx = confettiCtx;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of confettiParts) {
      p.sway += dt * 2.2;
      p.x += (p.vx + Math.sin(p.sway) * 34) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.y > cv.height + 30) { p.y = -25; p.x = Math.random() * cv.width; }
      if (p.x < -30) p.x = cv.width + 20; else if (p.x > cv.width + 30) p.x = -20;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.globalAlpha = 0.9;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (0.4 + 0.6 * Math.abs(Math.cos(p.rot))));
      ctx.restore();
    }
  };
  UI.stopConfetti = function () { confettiRunning = false; };

  /* ====================================================================== */
  /* MISC UI STATE                                                          */
  /* ====================================================================== */
  UI.resetMatchUI = function () {
    cache.clear();
    if (el['end-overlay']) { el['end-overlay'].classList.add('hidden'); el['end-overlay'].classList.remove('victory', 'defeat'); }
    UI.clearKillFeed(); UI.clearNotifications(); UI.hideKillBanner(); UI.clearInteract();
    if (el['interact-hint']) el['interact-hint'].classList.remove('show');
    if (el['hitmarker']) el['hitmarker'].classList.remove('show');
    if (el['damage-numbers']) clearNode(el['damage-numbers']);
    if (el['drop-prompt-big']) { el['drop-prompt-big'].dataset.mode = ''; }
    if (el['action-progress']) el['action-progress'].classList.remove('show');
    UI.stopConfetti();
  };

  // Small helper for loading text
  UI.setLoading = function (pct, text) {
    const bar = $('loading-bar'), txt = $('loading-text');
    if (bar) bar.style.width = pct + '%';
    if (txt && text) txt.textContent = text;
  };

})();
