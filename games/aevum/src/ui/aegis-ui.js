// Aegis on screen (owner 2026-12-20): the order wheel that opens round my map flare (Alt + right click), the orders typed in
// the chat, and Aegis's answers as chat lines. The orders go out as the lockstep command cmdAegis (src/sim/aegis.js);
// what Aegis says comes back as 'aegis' events with a code and numbers, turned into sentences here.
import { tr } from '../i18n.js';
import { ico } from '../icons.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RES_TR = { food: 'yemek', wood: 'odun', gold: 'altın', stone: 'taş' };

// the wheel, clockwise from the top; each with a short line shown in the middle while the pointer is on it.
// (owner 2026-12-20 "çok fazla gereksiz şeyler var": six orders; Şimdi! sits in the middle only while Aegis waits for
// it; resources, "sen yönet" and the rest stay in the chat)
const WHEEL = [
  { verb: 'attack', icon: 'x-atk', name: 'Saldır', desc: 'Aegis ordusunu buraya saldırtır.' },
  { verb: 'together', icon: 'x-pop', name: 'Birlikte saldır', desc: 'Aegis burada hazırlanır; hazır olunca ortadaki Şimdi! ile birlikte girersiniz.' },
  { verb: 'help', icon: 'x-ally', name: 'Destek', desc: 'Aegis buraya yardıma gelir.' },
  { verb: 'tower', icon: 'b-tower', name: 'Kule yap', desc: 'Aegis buraya bir kule kurar (100 odun, 300 taş).' },
  { verb: 'hold', icon: 'x-stance-hold', name: 'Burayı tut', desc: 'Aegis askerlerini burada toplar ve gelen düşmanı karşılar.' },
  { verb: 'retreat', icon: 'x-back', name: 'Geri çekil', desc: 'Aegis ordusunu kendi üssüne çeker.' },
];

// the Aegis of my team I may give orders to (its captain, or anyone on its team when the captain is gone), or null
export function myAegis(game) {
  if (!game || !game.players) return null;
  const me = game.me;
  // (multiplayer: two humans of one team can each have an Aegis; my own one first, then one whose captain is gone)
  const ok = (p) => p && p.aegis && !p.defeated && game.canCommandAegis && game.canCommandAegis(me, p.id);
  return game.players.find((p) => ok(p) && p.captain === me) || game.players.find(ok) || null;
}
export function sendAegis(ui, order) {
  const g = ui.game, a = myAegis(g); if (!a) return false;
  try { g.cmdAegis(g.me, a.id, order); return true; } catch (e) { console.warn(e); return false; }
}

// (owner 2026-12-21: "sade ciddi bir şey, sadece kafa olabilir"; he picked Astra's "Q. Demir Yüz") Aegis's face, a plain
// iron helm with two narrow green eye slits (the menu mascot and the first match guide). The iris group (.m3-aeg-iris)
// may be moved a little to look at the pointer (the slits are narrow: about 3.5 x 1.6 units); the lid (.m3-aeg-lid)
// covers both slits at translateY(14px) and is clear of them at translateY(-30px).
// (each copy has its own clip id: a hidden copy left in the menu must not be the one a later visible copy finds)
let faceSeq = 0;
export function aegisFace() {
  const cid = 'm3AegEyeClip' + (++faceSeq);
  return '<svg viewBox="0 0 100 112">' +
    '<defs><clipPath id="' + cid + '"><path d="M17 43 L45 46 43 57 29 57 20 53 Z M83 43 L55 46 57 57 71 57 80 53 Z"/></clipPath></defs>' +
    '<path fill="#171f1e" d="M50 4 Q88 10 89 43 L85 55 83 87 61 106 39 106 17 87 15 55 11 43 Q12 10 50 4 Z"/>' +
    '<path fill="#626e66" d="M50 4 Q88 10 89 43 L58 49 55 75 50 80 45 75 42 49 11 43 Q12 10 50 4 Z"/>' +
    '<path fill="#9ca595" d="M50 4 L50 80 45 75 42 49 11 43 Q12 10 50 4 Z"/>' +
    '<path fill="#424f49" d="M11 43 L42 39 50 44 58 39 89 43 58 49 50 44 42 49 Z"/>' +
    '<path fill="#9ca595" d="M15 52 L37 63 40 105 17 87 Z"/>' +
    '<path fill="#626e66" d="M85 52 L63 63 60 105 83 87 Z M15 52 L25 80 40 105 17 87 Z"/>' +
    '<path fill="#424f49" d="M85 52 L75 80 60 105 83 87 Z"/>' +
    '<g clip-path="url(#' + cid + ')">' +
    '<rect x="16" y="42" width="68" height="16" fill="#293833"/>' +
    '<g class="m3-aeg-iris" fill="#b1f3c9"><path d="M25 47.5 L38 50 36 54 30 54 Z M75 47.5 L62 50 64 54 70 54 Z"/></g>' +
    '<rect class="m3-aeg-lid" x="16" y="-40" width="68" height="84" fill="#171f1e"/>' +
    '</g>' +
    '</svg>';
}

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `
.ag-wheel{position:fixed;width:0;height:0;z-index:60;pointer-events:none}
.ag-wheel .ag-disc{position:absolute;left:-74px;top:-74px;width:148px;height:148px;border-radius:50%;background:radial-gradient(circle,rgba(20,16,11,.92) 55%,rgba(20,16,11,.55) 100%);border:1px solid #c79a4a;box-shadow:0 6px 30px #000a;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 22px;box-sizing:border-box;pointer-events:auto;opacity:0;transform:scale(.6);transition:opacity .14s,transform .14s}
.ag-wheel.on .ag-disc{opacity:1;transform:scale(1)}
.ag-wheel .ag-t{font:700 15px/1.15 var(--serif,Georgia,serif);color:#f6d9a8;letter-spacing:.03em}
.ag-wheel .ag-d{margin-top:5px;font:12px/1.25 system-ui,sans-serif;color:#d9ccb4}
.ag-wheel .ag-k{font:600 11px/1 system-ui,sans-serif;color:#9fd0ff;letter-spacing:.12em;margin-bottom:4px}
.ag-wheel .ag-b{position:absolute;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;border:1px solid #c79a4a;background:rgba(32,25,17,.94);color:#f3e3c3;display:flex;align-items:center;justify-content:center;cursor:pointer;pointer-events:auto;box-shadow:0 3px 12px #0009;transform:translate(0,0) scale(.4);opacity:0;transition:transform .16s,opacity .16s,background .1s,border-color .1s;padding:0}
.ag-wheel.on .ag-b{opacity:1;transform:translate(var(--x),var(--y)) scale(1)}
.ag-wheel .ag-b:hover,.ag-wheel .ag-b:focus-visible{background:#5a3d16;border-color:#ffd27a;outline:none;transform:translate(var(--x),var(--y)) scale(1.12)}
.ag-wheel .ag-b .gi{width:26px;height:26px}
.ag-wheel .ag-disc.ag-go{cursor:pointer;border-color:#ff9a5a;box-shadow:0 0 0 3px #ff9a5a55,0 6px 30px #000a}
.ag-wheel .ag-disc.ag-go .ag-t{color:#ffb27a;font-size:19px}
.ag-wheel .ag-disc.ag-go:hover{background:radial-gradient(circle,rgba(90,40,14,.95) 55%,rgba(20,16,11,.6) 100%)}
.cl.aegis .cn{color:#8fd3ff}
.cl.aegis .cx{color:#e7f4ff}
.ag-intro{position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:70;display:flex;gap:16px;align-items:center;width:min(560px,calc(100vw - 24px));box-sizing:border-box;padding:16px 18px 14px 14px;border-radius:16px;background:linear-gradient(180deg,rgba(30,40,36,.96),rgba(18,25,22,.97));border:1px solid rgba(177,243,201,.3);box-shadow:0 10px 40px #000b,0 0 26px rgba(120,220,160,.12);color:#eef3e8;animation:agIn .45s cubic-bezier(.2,1.4,.4,1) both}
.ag-intro.out{opacity:0;transform:translate(-50%,-8px);transition:.25s}
.ag-intro .ag-face{flex:none;width:78px;height:88px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.55));animation:agBob 3.2s ease-in-out infinite}
.ag-intro .ag-face svg{width:100%;height:100%;display:block;overflow:visible}
.ag-intro .m3-aeg-lid{transform:translateY(-30px);animation:agBlink 5.3s 1s infinite}
.ag-intro .ag-ib{flex:1;min-width:0}
.ag-intro .ag-ik{font:700 11px/1 Cinzel,serif;letter-spacing:.3em;color:#b1f3c9;margin-bottom:4px}
.ag-intro .ag-it{font:800 21px/1.15 Alegreya,Georgia,serif;color:#fff}
.ag-intro .ag-id{margin-top:5px;font:600 14px/1.4 Nunito,system-ui,sans-serif;color:#cfd9cb}
.ag-intro .ag-id b{color:#ffe3a3}.ag-intro .ag-id i{color:#b1f3c9}
.ag-intro .ag-if{display:flex;align-items:center;gap:10px;margin-top:10px}
.ag-intro .ag-dots{flex:1;display:flex;gap:6px}.ag-intro .ag-dots i{width:7px;height:7px;border-radius:50%;background:#ffffff33}.ag-intro .ag-dots i.on{background:#b1f3c9}
.ag-intro button{cursor:pointer;border:0;border-radius:9px;font:800 15px/1 Alegreya,Georgia,serif;padding:9px 16px}
.ag-intro .ag-skip{background:none;color:#a3b1a4;padding:9px 6px}.ag-intro .ag-skip:hover{color:#fff}
.ag-intro .ag-next{background:#3d5a4c;color:#fff;box-shadow:inset 0 -3px 0 #0003}.ag-intro .ag-next:hover{background:#4b6d5c}
@keyframes agIn{from{opacity:0;transform:translate(-50%,-14px) scale(.94)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes agBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px) rotate(-2deg)}}
@keyframes agBlink{0%,93%,100%{transform:translateY(-30px)}96%{transform:translateY(14px)}}
`;
  document.head.append(s);
}

// ---- the wheel round a flare at screen (sx, sy), map (x, z)
export function openWheel(ui, sx, sz, x, z) {
  const a = myAegis(ui.game); if (!a) return;
  style();
  closeWheel(ui);
  const root = document.getElementById('ui') || document.body;
  const W = el('div', 'ag-wheel');
  const R = 96, M = 64;
  const cx = Math.max(R + M, Math.min(innerWidth - R - M, sx)), cy = Math.max(R + M, Math.min(innerHeight - R - M, sz));
  W.style.left = cx + 'px'; W.style.top = cy + 'px';
  const disc = el('div', 'ag-disc');
  let idle = () => { disc.innerHTML = `<div class="ag-k">AEGIS</div><div class="ag-t">${esc(tr('Emir ver'))}</div><div class="ag-d">${esc(tr('Bir simgenin üzerine gel'))}</div>`; };
  idle();
  W.append(disc);
  const waiting = !!(ui.game.ais || []).find((ai) => ai.pid === a.id && ai.ag && ai.ag.mil && (ai.ag.mil.verb === 'together' || ai.ag.mil.verb === 'rally' || ai.ag.mil.verb === 'hold'));
  // Aegis waits for the signal: the middle of the wheel is the Şimdi! button
  if (waiting) {
    disc.classList.add('ag-go'); disc.setAttribute('role', 'button'); disc.tabIndex = 0;
    idle = () => { disc.innerHTML = `<div class="ag-k">AEGIS</div><div class="ag-t">${esc(tr('Şimdi!'))}</div><div class="ag-d">${esc(tr('Bekleyen ordu hemen saldırır.'))}</div>`; };
    idle();
    const go = (e) => { e.stopPropagation(); e.preventDefault(); safe(() => ui._click?.()); closeWheel(ui); sendAegis(ui, { verb: 'go' }); };
    disc.addEventListener('click', go); disc.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  }
  const put = (items, pick) => {
    W.querySelectorAll('.ag-b').forEach((b) => b.remove());
    items.forEach((it, i) => {
      const an = -Math.PI / 2 + i * 2 * Math.PI / items.length;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ag-b';
      b.style.setProperty('--x', Math.round(Math.cos(an) * R) + 'px'); b.style.setProperty('--y', Math.round(Math.sin(an) * R) + 'px');
      b.innerHTML = ico(it.icon); b.setAttribute('aria-label', tr(it.name));
      const show = () => { disc.innerHTML = `<div class="ag-k">AEGIS</div><div class="ag-t">${esc(tr(it.name))}</div><div class="ag-d">${esc(tr(it.desc))}</div>`; };
      b.addEventListener('pointerenter', show); b.addEventListener('focus', show); b.addEventListener('pointerleave', idle);
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); safe(() => ui._click?.()); pick(it); });
      W.append(b);
      setTimeout(() => W.classList.add('on'), 20);   // (a timer, not a frame callback: it opens in a background tab too)
    });
  };
  put(WHEEL, (it) => {
    closeWheel(ui);
    const o = { verb: it.verb };
    if (it.verb !== 'go' && it.verb !== 'retreat' && it.verb !== 'auto') { o.x = Math.round(x); o.z = Math.round(z); }
    sendAegis(ui, o);
  });
  root.append(W);
  const off = (e) => { if (!W.contains(e.target)) closeWheel(ui); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeWheel(ui); } };
  setTimeout(() => { addEventListener('pointerdown', off, true); addEventListener('keydown', key, true); }, 0);
  ui._agWheel = { el: W, off, key };
}
export function closeWheel(ui) {
  const w = ui._agWheel; if (!w) return;
  ui._agWheel = null;
  removeEventListener('pointerdown', w.off, true); removeEventListener('keydown', w.key, true);
  w.el.classList.remove('on'); setTimeout(() => w.el.remove(), 160);
}

// ---- orders typed in the chat. Single player: any line that reads as an order; multiplayer: lines with @aegis.
// "buraya" = my last flare (30 s). Returns true when the line was an order (sent or answered here).
export function chatOrder(ui, text, mp, before) {
  const g = ui.game; if (!g || !g.players) return false;
  if (!g.players.some((p) => p && p.aegis && g.isAlly(g.me, p.id))) return false;
  let t = String(text || '');
  // (multiplayer: @aegis anywhere, or a line that starts with his name; İ / ı as a Turkish keyboard types them)
  if (mp) { if (!/@aeg[iİı]s\b|^\s*aeg[iİı]s\b/i.test(t)) return false; }
  t = t.replace(/@aeg[iİı]s\b|^\s*aeg[iİı]s\b/ig, ' ').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  const has = (re) => re.test(t);
  const fl = (ui.flares || []).filter((f) => f.mine && performance.now() - f.t < 30000).pop();
  const pt = fl ? { x: Math.round(fl.x), z: Math.round(fl.z) } : null;
  let o = null;
  const res = has(/yemek|food/) ? 'food' : has(/odun|wood/) ? 'wood' : has(/altın|altin|gold/) ? 'gold' : has(/taş|tas\b|stone/) ? 'stone' : null;
  if (res && has(/gönder|gonder|ver|yolla|send|lazım|lazim|iste|need|give/)) { const n = +(t.match(/\d+/) || [200])[0]; o = { verb: 'tribute', res, amount: n }; }
  else if (has(/sen yönet|sen yonet|kendin|serbest|\bauto\b|on your own/)) o = { verb: 'auto' };
  else if (has(/geri çekil|geri cekil|çekil|cekil|eve dön|eve don|retreat|fall back/)) o = { verb: 'retreat' };
  else if (has(/birlikte|beraber|together|ortak/)) o = { verb: 'together' };
  else if (has(/^(şimdi|simdi|hadi|now|go)\b|şimdi saldır|simdi saldir|attack now|düşmana saldır|dusmana saldir/)) o = { verb: 'go' };
  else if (has(/destek|yardım|yardim|help|imdat|bana gel|kurtar/)) o = { verb: 'help' };
  else if (has(/kule|tower/)) o = { verb: 'tower' };
  else if (has(/tut|savun|hold|defend|koru/)) o = { verb: 'hold' };
  else if (has(/biriktir|topla|toplan|rally|gather|bekle/)) o = { verb: 'rally' };
  else if (has(/saldır|saldir|attack|vur|hücum|hucum/)) o = { verb: pt ? 'attack' : 'go' };
  if (!o) return false;
  if (before) before();   // (my own line first, then the answer)
  const a = myAegis(g);
  if (!a) { aegisSay(ui, { pid: g.players.find((p) => p && p.aegis && g.isAlly(g.me, p.id))?.id, code: 'notCaptain' }); return true; }   // (an ally Aegis answers, never the other side's)
  if (o.verb === 'help' && pt) { o.x = pt.x; o.z = pt.z; }
  if (o.verb === 'attack' || o.verb === 'together' || o.verb === 'rally' || o.verb === 'hold' || o.verb === 'tower') {
    if (!pt && o.verb === 'hold') { const tc = g.buildingsOf(g.me).find((b) => b.type === 'towncenter'); if (tc) { o.x = Math.round(tc.x); o.z = Math.round(tc.z); } }
    else if (!pt) { aegisSay(ui, { pid: a.id, code: 'needPoint' }); return true; }
    else { o.x = pt.x; o.z = pt.z; }
  }
  sendAegis(ui, o);
  return true;
}

// ---- what Aegis says
const LINES = {
  ackAttack: 'Anlaşıldı, saldırıya hazırlanıyorum.',
  out: '{0} askerle yola çıktım.',
  charge: 'Saldırıyoruz!',
  ackRally: 'Tamam, askerlerimi oraya topluyorum.',
  massed: '{0} askerim toplandı, emrini bekliyorum.',
  ackHelp: 'Geliyorum, dayan!',
  helpOut: '{0} askerle yardıma geliyorum.',
  helpDone: 'Bölge temiz, üssüme dönüyorum.',
  ackTogether: 'Tamam, hedefin önünde toplanıyorum. Hazır olunca haber veririm.',
  ready: '{0} askerle hazırım. Şimdi dediğinde giriyoruz!',
  goAlone: 'Çok bekledik, saldırıya başlıyorum.',
  ackHold: 'Burayı tutuyorum.',
  retreat: 'Geri çekiliyorum.',
  auto: 'Tamam, kendi planımla devam ediyorum.',
  few: 'Şu an {0} askerim var, {1} olunca çıkıyorum. Asker üretiyorum.',
  none: 'Henüz hazır askerim yok, üretiyorum. {1} olunca çıkıyorum.',
  done: 'Hedef temizlendi, geri dönüyorum.',
  beaten: 'Ağır kayıp verdik, geri çekiliyorum.',
  noTarget: 'Saldıracak bir hedef göremiyorum.',
  timeout: 'Emir çok uzadı, kendi planıma dönüyorum.',
  released: 'Bekleme bitti, askerlerimi serbest bırakıyorum.',
  homeHit: 'Üssüme saldırı var ({0} düşman), geri dönüyorum!',
  askHelp: 'Üssüme saldırıyorlar! Yardım edebilir misin?',
  warn: 'Dikkat: üssüne {0} kişilik bir düşman ordusu geliyor!',
  armyReady: '{0} askerim hazır. Birlikte saldıralım mı?',
  ownPush: '{0} askerle saldırıya çıkıyorum.',
  sent: 'Sana {0} {1} gönderdim.',
  sentPart: 'Şimdilik ancak {0} {1} gönderebildim.',
  noRes: 'Gönderecek kadar {1} yok, elimde {0} var.',
  towerAck: 'Tamam, oraya kule kuruyorum.',
  towerStart: 'Köylülerim kuleyi kurmaya gitti.',
  towerSave: 'Kule için kaynak biriktiriyorum: {0}/{1} taş.',
  towerLocked: 'Kule için önce Tunç Devri’ne geçmem lazım.',
  towerNoSpot: 'Oraya kule sığmıyor, başka bir yer göster.',
  towerDone: 'Kule hazır.',
  towerLost: 'Kuleyi bitiremeden yıktılar.',
  needPoint: 'Nereye? Önce haritada Alt + tık ile bir yer işaretle.',
  notCaptain: 'Emirleri takım kaptanından alıyorum.',
};
export function aegisSay(ui, e) {
  const g = ui.game; if (!g || !e || e.pid == null) return;
  if (!g.isAlly(g.me, e.pid) || g.me === e.pid) return;
  if (e.to != null && e.to !== g.me && (e.code === 'warn' || e.code === 'few' || e.code === 'none' || e.code === 'noRes' || e.code === 'sent' || e.code === 'sentPart' || e.code === 'towerSave')) return;
  const src = LINES[e.code]; if (!src) return;
  const resName = e.res ? tr(RES_TR[e.res] || e.res) : '';
  const text = tr(src, e.code === 'noRes' ? e.n : e.n, e.code === 'sent' || e.code === 'sentPart' || e.code === 'noRes' ? resName : e.m);
  safe(() => ui._chatPush({ pid: e.pid, name: 'Aegis', text, aegis: true }));
  // a call that points at a place: a flare there too (minimap rings, ground pulses, a clickable toast)
  if ((e.code === 'askHelp' || e.code === 'warn' || e.code === 'ready') && e.x != null) safe(() => ui.showFlare({ pid: e.pid, name: 'Aegis', x: e.x, z: e.z }));
}

function el(tag, cls, html) { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; }
function safe(f) { try { return f(); } catch (e) { console.warn(e); return undefined; } }

// ---- (owner 2026-12-21 "Aegis'la ilk defa maça girene bir tutorial gibi bir şey çıksın") the first match with Aegis: a
// small card with Aegis's face walks through who it is and how to give it orders, three pages, once per account (an
// account seen first on this computer gets it too; signed out: once per browser)
const INTRO_KEY = 'aevum.aegisIntro';
const introKey = (ui) => { let u = null; try { u = ui.app?.getProfile?.()?.uid; } catch (e) { /* none */ } return u ? INTRO_KEY + '.' + u : INTRO_KEY; };
const INTRO = [
  { t: 'Ben Aegis, senin müttefikin.', d: 'Nemesis’in beyniyle senin takımında oynarım. Hile yapmam: üssüm, köylülerim ve ordum seninki gibi sıfırdan başlar.' },
  { t: 'Emir çarkı: Alt + sağ tık', d: 'Haritada bir yere Alt + sağ tık yap, çark açılır: <b>Saldır</b>, <b>Birlikte saldır</b>, <b>Destek</b>, <b>Kule yap</b>, <b>Burayı tut</b>, <b>Geri çekil</b>. Birlikte saldırıda hazır olunca ortadaki <b>Şimdi!</b> ile beraber gireriz.' },
  { t: 'Bana yazabilirsin', d: 'Enter’a bas ve yaz: <i>bana destek gel</i>, <i>geri çekil</i>, <i>bana 200 odun gönder</i>, <i>sen yönet</i>. Önemli bir şey olunca ben de sana sohbetten haber veririm.' },
];
export function aegisIntro(ui) {
  const g = ui.game;
  if (!g || !myAegis(g) || g.cfg?.tutorial) return;
  const key = introKey(ui);
  try { if (localStorage.getItem(key)) return; } catch (e) { return; }
  style();
  document.querySelector('.ag-intro')?.remove();
  const box = el('div', 'ag-intro');
  box.innerHTML = '<div class="ag-face">' + aegisFace() + '</div><div class="ag-ib"><div class="ag-ik">AEGIS</div><div class="ag-it"></div><div class="ag-id"></div>' +
    '<div class="ag-if"><span class="ag-dots"></span><button type="button" class="ag-skip"></button><button type="button" class="ag-next"></button></div></div>';
  let i = 0;
  const done = () => { try { localStorage.setItem(key, '1'); } catch (e) { /* private mode */ } box.classList.add('out'); setTimeout(() => box.remove(), 250); };
  const show = () => {
    box.querySelector('.ag-it').textContent = tr(INTRO[i].t);
    box.querySelector('.ag-id').innerHTML = tr(INTRO[i].d) + (i === INTRO.length - 1 && ui.app?.net ? ' ' + tr('Çok oyunculuda satıra <b>Aegis</b> diye başla: <i>Aegis geri çekil</i>.') : '');
    box.querySelector('.ag-dots').innerHTML = INTRO.map((_, k) => '<i' + (k === i ? ' class="on"' : '') + '></i>').join('');
    box.querySelector('.ag-next').textContent = i < INTRO.length - 1 ? tr('İleri') : tr('Anladım');
    box.querySelector('.ag-skip').textContent = tr('Geç');
    box.querySelector('.ag-skip').style.visibility = i < INTRO.length - 1 ? '' : 'hidden';
  };
  box.querySelector('.ag-next').onclick = (ev) => { ev.stopPropagation(); if (i < INTRO.length - 1) { i++; show(); } else done(); };
  box.querySelector('.ag-skip').onclick = (ev) => { ev.stopPropagation(); done(); };
  box.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  show();
  document.body.append(box);
}
