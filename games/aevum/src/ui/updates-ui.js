// Aevum - the "Güncellemeler" screen: every release with its date and what came with it (src/changelog.js).
// The menu button gets a "Yeni" mark until the player has opened the screen once after a release.
import { CHANGELOG, LATEST } from '../changelog.js';
import { tr } from '../i18n.js';

const KEY = 'aevum.seenVersion';
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const fmtDate = (d) => { const [y, m, dd] = String(d).split('-').map(Number); return dd + ' ' + (AYLAR[m - 1] ? tr(AYLAR[m - 1]) : '') + ' ' + y; };

export function hasUnseen() { try { return localStorage.getItem(KEY) !== LATEST; } catch (e) { return false; } }

function parseVer(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d+(?:\.\d+)*)$/);
  return m ? m[1].split('.').map(Number) : null;
}
function cmpVer(a, b) {
  const pa = parseVer(a), pb = parseVer(b);
  if (!pa || !pb) return 0;
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
export function isUnseenEntry(entry, index, seen, list = CHANGELOG) {
  if (!entry) return false;
  if (!seen) return index === 0;
  const seenIdx = list.findIndex((r) => r.v === seen);
  if (seenIdx >= 0) return index < seenIdx;
  if (!parseVer(seen)) return index === 0;
  return cmpVer(entry.v, seen) > 0;
}

export function menuUpdates(ui) {
  let seen = null;
  try { seen = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  const box = ui._menuBox('');
  box.classList.add('updates');
  // (owner 2026-11-20: the way back sits at the top, always in view while the list scrolls)
  const top = h('div', 'up-top');
  const back = h('button', 'mbtn small up-back', tr('← Geri')); back.type = 'button';
  back.onclick = () => { try { ui._click(); } catch (e) { /* ignore */ } ui._menuMain(); };
  top.append(back, h('h2', '', tr('Güncellemeler')));
  box.append(top);
  box.append(h('div', 'mpnote', tr('Oyuna ne zaman ne geldi. Bir hata ya da önerin varsa oyun içi sohbete @claude yazman yeter.')));
  const list = h('div', 'up-list');
  CHANGELOG.forEach((r, i) => {
    const unseen = isUnseenEntry(r, i, seen, CHANGELOG);
    const sec = h('section', 'up-rel' + (i === 0 || unseen ? ' latest' : '') + (unseen ? ' unseen' : ''));
    const head = h('div', 'up-head');
    head.append(h('b', 'up-v', tr('Sürüm {0}', r.v)), h('span', 'up-title', tr(r.title)), h('span', 'up-date', fmtDate(r.date)));
    if (i === 0) head.append(h('span', 'up-new', tr('En yeni')));
    else if (unseen) head.append(h('span', 'up-new', tr('Yeni')));
    const ul = h('ul', 'up-items');
    for (const t of r.items) ul.append(h('li', '', tr(t)));
    sec.append(head, ul);
    // the people whose GitHub pull requests came with this release, linked to their profiles
    const names = (r.thanks || []).filter((n) => /^[A-Za-z0-9-]{1,39}$/.test(n));
    if (names.length) {
      const th = h('div', 'up-thanks', tr('Katkıda bulunanlar:') + ' ');
      names.forEach((n, k) => {
        const a = h('a', '', n); a.href = 'https://github.com/' + n; a.target = '_blank'; a.rel = 'noopener noreferrer';
        if (k) th.append(', ');
        th.append(a);
      });
      sec.append(th);
    }
    // (owner 2026-12-09) the players whose in-game @claude suggestions and bug reports went into this release (plain text)
    const pl = (r.players || []).map((n) => String(n).trim().slice(0, 32)).filter(Boolean);
    if (pl.length) sec.append(h('div', 'up-thanks up-players', tr('Önerileri ve bildirimleriyle katkı verenler:') + ' ' + pl.join(', ')));
    list.append(sec);
  });
  box.append(list);
  ui._mbtn(box, tr('Geri'), () => ui._menuMain());
  try { localStorage.setItem(KEY, LATEST); } catch (e) { /* private mode */ }
}

export default { menuUpdates, hasUnseen };
