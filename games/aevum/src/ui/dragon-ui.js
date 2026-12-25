// Aevum - the dragon of the Danger Zone in the interface: the warning, the mark on the minimap and one line when it has
// gone (view only; the rules: src/sim/dragon.js). Loaded for a match that has a dragon, nowhere else.
// Nobody learns from it where a rival lives: only the player it comes for, their allies and spectators are told the place,
// and the mark follows the same fog as the dragon itself (src/render/dragon.js).
import { tr } from '../i18n.js';
import { dragonAt } from '../sim/dragon.js';
import { BUILDINGS } from '../data.js';

const NEAR = 27;            // over one's own burning land it is always seen (as in render/dragon.js)
const BURNT_MS = 20000;     // how long the burnt places stay on the minimap
const WING = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 7.2l1.3-2.6.5 2.9C16.600 5.600 20 5.200 23 6.600c-2 .8-3 2.200-3.300 4.200-1.500-.8-2.800-.7-3.800.3-1-.4-1.800-.2-2.500.6L12.900 17 12 20.400 11.100 17l-.5-5.300c-.7-.8-1.500-1-2.500-.6-1-1-2.300-1.100-3.800-.3C4 8.800 3 7.400 1 6.600c3-1.400 6.400-1 9.200.9l.5-2.900z"/></svg>';

export function dragonEvents(ui, game) {
  const live = () => ui.app.game === game, me = () => ui._me();
  const S = { burnt: [], v: game.dragon.visit, fell: [], at: -1e9 };
  const on = (n, fn) => game.events.on(n, (p) => { if (!live()) return; try { fn(p || {}); } catch (e) { console.error('[dragon-ui]', e); } });   // (spectators too: ui.js' own list leaves them out)
  const close = (pid) => pid >= 0 && (pid === me() || ui._isSpec() || !!game.isAlly?.(pid, me()));

  on('dragonWarn', (p) => {
    S.v = game.dragon.visit; S.fell = [];
    const mine = p.pid === me() && !ui._isSpec(), who = game.players[p.pid];
    if (!close(p.pid)) { banner(ui, tr('Gökyüzünde bir ejderha var'), tr('Bu kez sana gelmiyor.'), null, 5000); return; }
    const s = Math.max(5, Math.round(S.v ? S.v.fire[0][0] - game.time : 12));
    ui.pings.push({ x: p.x, z: p.z, t: performance.now(), big: true }); ui.app.lastAlert = { x: p.x, z: p.z };
    banner(ui, mine ? tr('Ejderha sana geliyor!') : tr('Ejderha geliyor: {0}', ui._statsName(who)),
      mine ? tr('{0} saniye sonra alev püskürecek. İşçilerini uzaklaştır!', s) : tr('{0} saniye sonra alev püskürecek.', s), p, 9000);
  });
  on('dragonFlame', (p) => {
    const l = S.burnt[S.burnt.length - 1], t = performance.now();
    if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 2.2) S.burnt.push({ x: p.x, z: p.z, t, seen: seen(p.x, p.z) });
  });
  on('death', ({ e }) => { if (e && e.kind === 'building' && e.owner === me() && S.v && S.v.burn.some((b) => b.falls && b.id === e.id)) S.fell.push(e.type); });
  on('dragonGone', () => {
    const v = S.v; S.v = null; if (!v || ui._isSpec()) return;
    const n = v.dead[me()]?.n || 0, lost = []; if (n) lost.push(tr('{0} birim', n)); for (const t of new Set(S.fell)) lost.push(S.fell.filter((q) => q === t).length + ' ' + tr(BUILDINGS[t]?.name || t));
    if (lost.length) ui.toast(tr('Ejderha gitti. Kaybın: {0}', lost.join(', ')), 'warn', v.x, v.z);
    else if (v.pid === me()) ui.toast(tr('Ejderha gitti, kaybın yok.'), 'good', v.x, v.z);
  });

  function seen(x, z) {
    const v = S.v, N = game.map.size; if (ui._isSpec() || game.reveal) return true;
    if (v && v.pid === me() && (Math.hypot(x - v.x, z - v.z) < NEAR || Math.hypot(x - v.path[6][0], z - v.path[6][2]) < NEAR)) return true;
    const tx = x | 0, tz = z | 0; return x >= 0 && z >= 0 && tx < N && tz < N && game.fog[tz * N + tx] === 2;
  }

  // called at the end of every minimap picture (k: pixels per tile)
  ui._dragonMap = (ctx, k) => {
    if (!live()) return; const t = performance.now();
    if (S.burnt.length) {
      S.burnt = S.burnt.filter((b) => t - b.t < BURNT_MS);
      for (const b of S.burnt) { if (!b.seen) continue; const a = 1 - (t - b.t) / BURNT_MS; ctx.fillStyle = `rgba(255,${(90 + 90 * a) | 0},40,${(0.25 + 0.65 * a).toFixed(2)})`; ctx.beginPath(); ctx.arc(b.x * k, b.z * k, 2.2, 0, 6.3); ctx.fill(); }
    }
    const p = dragonAt(game.dragon.visit, game.time); if (!p || !seen(p.x, p.z)) return;
    const l = Math.hypot(p.vx, p.vz) || 1, f = 1 + 0.18 * Math.sin(t / 110);
    ctx.save(); ctx.translate(p.x * k, p.z * k); ctx.transform(-p.vz / l, p.vx / l, -p.vx / l, -p.vz / l, 0, 0);   // (its head is up, -y)
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(1.8, -4); ctx.lineTo(6 * f, -3); ctx.lineTo(11 * f, 4); ctx.lineTo(6 * f, 2); ctx.lineTo(1.8, 4); ctx.lineTo(0, 11);
    ctx.lineTo(-1.8, 4); ctx.lineTo(-6 * f, 2); ctx.lineTo(-11 * f, 4); ctx.lineTo(-6 * f, -3); ctx.lineTo(-1.8, -4); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 2.6; ctx.strokeStyle = '#1a0406'; ctx.stroke(); ctx.fillStyle = p.fire > 0 ? '#ffb347' : '#ff3b30'; ctx.fill(); ctx.restore();
  };
}

// the attack banner's look in the dragon's colours; it steps below that one when both are up (style.css)
function banner(ui, big, small, at, ms) {
  let b = ui._dragonEl;
  if (!b) {
    b = ui._dragonEl = document.createElement('div'); ui.hudEl.append(b);
    b.onclick = () => { if (b._at) { ui._click(); ui.app.focus?.(b._at.x, b._at.z); } };
  }
  b._at = at; b.innerHTML = `<b>${WING}<i></i></b><span></span>${at ? '<small></small>' : ''}`;
  b.querySelector('i').textContent = big; b.querySelector('span').textContent = small; if (at) b.querySelector('small').textContent = document.documentElement.classList.contains('mobile') ? tr('Dokun: oraya git') : tr('Tıkla ya da Boşluk: oraya git');
  b.className = 'attackbanner dragonbanner' + (at ? '' : ' far'); void b.offsetWidth; b.classList.add('show');
  clearTimeout(ui._dragonT); ui._dragonT = setTimeout(() => { b.className = 'attackbanner dragonbanner hidden'; }, ms);
}
