// Aevum - Dalgalar on screen (src/sim/waves.js): the campaign strip at the top, the 30 s warning, the big wave title,
// the commander's health bar, the War Council's three cards and the run's result with the local best.

import { tr } from '../i18n.js';
import { ico } from '../icons.js';
import { WAVE_COUNT, LANE_NAME } from '../sim/wave-data.js';
import { BOONS } from '../sim/boons.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return ((s / 60) | 0) + ':' + String(s % 60).padStart(2, '0'); };
const REC_KEY = 'aevum.waves.v1';
const MEDAL = { bronze: ['Bronz', '#c98a52'], silver: ['Gümüş', '#c9d3dc'], gold: ['Altın', '#f2c14e'] };

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `
.wv-title{position:absolute;left:50%;top:22%;transform:translate(-50%,-50%);text-align:center;pointer-events:none;z-index:25;opacity:0;transition:opacity .5s,transform .5s}
.wv-title.on{opacity:1;transform:translate(-50%,-50%) scale(1.02)}
.wv-title .n{font:700 64px/1 var(--serif,Georgia,serif);letter-spacing:.12em;color:#f3e3c3;text-shadow:0 4px 24px #000,0 0 2px #000}
.wv-title .t{margin-top:8px;font:600 26px/1.2 var(--serif,Georgia,serif);color:#e9b872;text-shadow:0 2px 12px #000}
.wv-title .b{margin-top:6px;font:600 18px/1.2 var(--serif,Georgia,serif);color:#ff8a6a;text-shadow:0 2px 10px #000;letter-spacing:.06em}
.wv-boss{position:absolute;left:50%;top:92px;transform:translateX(-50%);width:min(460px,60vw);z-index:25;pointer-events:none;text-align:center}
.wv-boss .nm{font:700 16px/1.2 var(--serif,Georgia,serif);color:#f6d9a8;text-shadow:0 2px 8px #000;letter-spacing:.05em}
.wv-boss .bar{margin-top:4px;height:12px;border-radius:7px;background:rgba(10,8,6,.75);border:1px solid #c79a4a;overflow:hidden;box-shadow:0 2px 10px #0008}
.wv-boss .bar i{display:block;height:100%;background:linear-gradient(90deg,#8e1d16,#d8452c);transition:width .25s}
.peace-badge.wave-near{color:#ffb08a}
.wv-council{width:min(860px,94vw);text-align:center}
.wv-council h1{margin:0 0 2px;letter-spacing:.08em}
.wv-council .sub{color:var(--dim);margin-bottom:16px}
.wv-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.wv-card{position:relative;padding:18px 14px 16px;border-radius:12px;border:1px solid #6b5636;background:linear-gradient(180deg,rgba(60,45,28,.92),rgba(28,22,15,.95));cursor:pointer;transition:transform .15s,border-color .15s,box-shadow .15s;color:#efe2c8;font:inherit}
.wv-card:hover{transform:translateY(-4px);border-color:#e3b465;box-shadow:0 8px 26px #000a}
.wv-card .ic{height:54px;display:flex;align-items:center;justify-content:center}
.wv-card .ic .gi{width:46px;height:46px}
.wv-card b{display:block;margin:8px 0 6px;font:700 18px/1.2 var(--serif,Georgia,serif)}
.wv-card p{margin:0;font-size:14px;line-height:1.35;color:#d9c9a8}
.wv-card .r{position:absolute;top:8px;right:10px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#a99572}
.wv-card.r-r{border-color:#4f7bb3}.wv-card.r-r .r{color:#8fb7ee}
.wv-card.r-g{border-color:#d8a83f;box-shadow:0 0 18px #d8a83f44}.wv-card.r-g .r{color:#f2c14e}
.wv-next{margin-top:14px;color:#ffb08a;font-size:14px}
.wv-res .medal{display:inline-block;margin:6px 0 2px;padding:3px 12px;border-radius:12px;font-weight:700;border:1px solid currentColor}
.wv-res .score{font:700 30px/1.2 var(--serif,Georgia,serif);color:#f3e3c3;margin-top:6px}
.wv-res .best{color:var(--dim);font-size:13px}
.wv-res .picks{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:10px 0 4px}
.wv-res .picks span{padding:3px 9px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid #6b5636;font-size:12px}
`;
  document.head.append(s);
}

const iconOf = (k) => ico(k || 'x-tech');

// the top strip: wave number, its name, the countdown (or the enemies left)
export function wavesHud(ui, g) {
  const W = g.waves, el = ui.peaceEl;
  let txt;
  if (W.offer) txt = tr('Savaş Konseyi');
  else if (W.fight) txt = tr('Dalga {0}/{1}', W.n, WAVE_COUNT) + ' · ' + tr(W.plan(W.n).name) + ' · ' + tr('{0} düşman', W.alive());
  else if (W.n >= WAVE_COUNT) txt = tr('Dalga {0}/{1}', W.n, WAVE_COUNT);
  else txt = tr('Dalga {0}/{1}', W.n + 1, WAVE_COUNT) + ' · ' + mmss(W.remaining());
  if (ui._peaceTxt !== txt) { ui._peaceTxt = txt; el.textContent = txt; }
  el.classList.toggle('wave-near', !W.fight && !W.offer && W.remaining() <= 30);
  if (el.classList.contains('hidden')) el.classList.remove('hidden');
  // the commander's health
  const b = W.boss && g.entities.get(W.boss.id);
  if (b && !b.dead) {
    style();
    if (!ui._wvBoss) { ui._wvBoss = document.createElement('div'); ui._wvBoss.className = 'wv-boss'; ui._wvBoss.innerHTML = '<div class="nm"></div><div class="bar"><i></i></div>'; ui.hudEl.append(ui._wvBoss); }
    ui._wvBoss.style.display = '';
    const nm = tr('Komutan') + ' ' + b.boss;
    const nmEl = ui._wvBoss.firstChild; if (nmEl.textContent !== nm) nmEl.textContent = nm;
    ui._wvBoss.querySelector('i').style.width = Math.max(0, Math.min(100, 100 * b.hp / b.maxHp)).toFixed(1) + '%';
  } else if (ui._wvBoss) ui._wvBoss.style.display = 'none';
}

function title(ui, big, sub, boss) {
  style();
  if (!ui._wvTitle) { ui._wvTitle = document.createElement('div'); ui._wvTitle.className = 'wv-title'; ui.hudEl.append(ui._wvTitle); }
  const t = ui._wvTitle;
  t.innerHTML = `<div class="n">${esc(big)}</div>${sub ? `<div class="t">${esc(sub)}</div>` : ''}${boss ? `<div class="b">${esc(boss)}</div>` : ''}`;
  t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2800);
}

export function wavesEvents(ui, game, on) {
  const seen = new Set(['N']);
  const laneTr = (l) => tr(LANE_NAME[l] || l);
  on('waveWarn', (p) => {
    for (const e of p.lanes || []) ui.pings.push({ x: e.x, z: e.z, t: performance.now(), big: true });
    if (p.x != null) ui.app.lastAlert = { x: p.x, z: p.z };
    const fresh = (p.lanes || []).filter((e) => !seen.has(e.lane)); fresh.forEach((e) => seen.add(e.lane));
    const roads = (p.lanes || []).map((e) => laneTr(e.lane)).join(', ');
    ui.toast(`⚔ ${tr('Dalga {0} · {1}: 30 saniye sonra {2}', p.n, tr(p.name), roads)}${p.boss ? ' · ' + tr('Komutan {0} başlarında!', p.boss) : ''}`, 'warn', p.x, p.z);
    if (fresh.length) { ui.toast(`🏔 ${tr('Yeni geçit açıldı: {0}', fresh.map((e) => laneTr(e.lane)).join(', '))}`, 'warn', fresh[0].x, fresh[0].z); title(ui, tr('YENİ GEÇİT'), fresh.map((e) => laneTr(e.lane)).join(' · ')); }
  });
  on('waveStart', (p) => {
    if (p.x != null) { ui.pings.push({ x: p.x, z: p.z, t: performance.now(), big: true }); ui.app.lastAlert = { x: p.x, z: p.z }; }
    title(ui, tr('DALGA {0}', p.n), tr(p.name), p.boss ? tr('Komutan {0}', p.boss) : '');
    ui.toast(`⚔ ${tr('Dalga {0} geldi: {1} düşman!', p.n, p.count)}`, 'warn', p.x, p.z);
  });
  on('waveClear', (p) => { ui.toast(`✔ ${tr('Dalga {0} püskürtüldü!', p.n)} (${tr('Skor {0}', p.score)})`, 'good'); });
  on('bossCall', (p) => { ui.pings.push({ x: p.x, z: p.z, t: performance.now(), big: true }); ui.toast(`⚔ ${tr('{0} takviye çağırdı: {1}!', p.name, laneTr(p.lane))}`, 'warn', p.x, p.z); });
  on('bossDown', (p) => { title(ui, tr('KOMUTAN DÜŞTÜ'), p.name); ui.toast(`★ ${tr('Komutan {0} düştü!', p.name)}`, 'good', p.x, p.z); });
  on('waveCouncil', (p) => council(ui, game, p.ids, p.kind));
  // (a save loaded while the council waited)
  if (game.waves && game.waves.offer) setTimeout(() => { if (ui.app.game === game && ui.mode === 'hud' && game.waves.offer) council(ui, game, game.waves.offer.ids, game.waves.offer.kind); }, 300);
}

const RAR = { c: 'Sıradan', r: 'Nadir', g: 'Altın' };
function council(ui, game, ids, kind) {
  style();
  if (ui.gameOverShown) return;
  ui.modalEl.innerHTML = ''; ui.modalLocked = true;
  const W = game.waves, nx = W.plan(W.n + 1);
  const m = document.createElement('div'); m.className = 'modal panel wv-council';
  m.innerHTML = `<h1>${esc(tr('Savaş Konseyi'))}</h1><div class="sub">${esc(kind === 'g' ? tr('Komutan düştü. Altın bir lütuf seç.') : tr('Dalga {0} püskürtüldü. Bir lütuf seç.', W.n))}</div>`;
  const row = document.createElement('div'); row.className = 'wv-cards'; m.append(row);
  for (const id of ids) {
    const b = BOONS[id]; if (!b) continue;
    const c = document.createElement('button'); c.type = 'button'; c.className = 'wv-card r-' + b.r;
    c.innerHTML = `<span class="r">${esc(tr(RAR[b.r]))}</span><div class="ic">${iconOf(b.ico)}</div><b>${esc(tr(b.name))}</b><p>${esc(tr(b.desc))}</p>`;
    c.onclick = () => {
      if (!game.cmdWavePick(id)) return;
      ui._click?.(); ui.modalLocked = false; ui._closeModal(true); hold(ui, false);
      ui.toast(`★ ${tr(b.name)}: ${tr(b.desc)}`, 'good');
    };
    row.append(c);
  }
  if (nx) {
    const units = {}; for (const co of nx.co) for (const t in co.units) units[t] = (units[t] || 0) + co.units[t];
    const roads = W.lanesOf(W.n + 1).map((l) => tr(LANE_NAME[l])).join(', ');
    const nxt = document.createElement('div'); nxt.className = 'wv-next';
    nxt.textContent = tr('Sıradaki: Dalga {0} · {1} · {2}', W.n + 1, tr(nx.name), roads) + (nx.boss ? ' · ' + tr('Komutan {0}', nx.boss.name) : '');
    m.append(nxt);
  }
  ui.modalEl.append(m); ui.modalEl.classList.remove('hidden');
  hold(ui, true);
}
// the council stops the single-player clock without the pause menu (app.setPaused would open it)
function hold(ui, on) { const a = ui.app; ui._wvHold = !!on; if (a.game && a.game.mp) return; a.paused = !!on; }

// the result screen's head; also keeps the local best
export function wavesResult(ui, g) {
  style();
  const W = g.waves, o = g.over || {}, won = !!o.won, score = o.score != null ? o.score : W.score(), medal = o.medal != null ? o.medal : W.medal();
  let rec = {}; try { rec = JSON.parse(localStorage.getItem(REC_KEY) || '{}') || {}; } catch (e) { rec = {}; }
  const best = rec.best || 0, isBest = score > best;
  if (!ui._wvSaved) {
    ui._wvSaved = true;
    rec.runs = (rec.runs || 0) + 1; if (won) rec.wins = (rec.wins || 0) + 1;
    if (isBest) { rec.best = score; rec.bestWave = W.cleared; rec.bestMedal = medal; }
    try { localStorage.setItem(REC_KEY, JSON.stringify(rec)); } catch (e) { /* private mode */ }
  }
  const me = g.players[ui._me()] || {}, picks = (me.boons || []).map((id) => BOONS[id] && tr(BOONS[id].name)).filter(Boolean);
  const md = MEDAL[medal];
  return `<div class="wv-res"><h1 class="${won ? 'win' : 'lose'}">${won ? tr('KALE AYAKTA!') : tr('KÖYÜN DÜŞTÜ')}</h1>
<div style="color:var(--dim)">${won ? tr('Yirmi dalganın hepsini püskürttün.') : tr('{0}. dalgada düştün, {1} dalga püskürttün.', Math.max(1, W.n), W.cleared)} ${tr('Süre: {0}', mmss(g.time || 0))}</div>
${md ? `<div class="medal" style="color:${md[1]}">${esc(tr(md[0]))} ${esc(tr('madalya'))}</div>` : ''}
<div class="score">${esc(tr('{0} puan', score.toLocaleString('tr-TR')))}</div>
<div class="best">${isBest ? esc(tr('Yeni rekor!')) : esc(tr('Rekorun: {0} puan', best.toLocaleString('tr-TR')))} · ${esc(tr('{0} komutan devrildi', W.bossKills))}</div>
${picks.length ? `<div class="picks">${picks.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}</div>`;
}
