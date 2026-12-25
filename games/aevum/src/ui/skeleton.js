// Aevum - loading skeletons (owner 2026-12-14, "x.com gibi"): a panel that waits on the server opens at its final size
// with frosted placeholders shaped like what is coming (avatars, text bars, buttons), and the real content takes their
// place the moment it arrives. Only while the data is on its way: no minimum time and no delay ("ekstradan süreyi
// uzatmaması lazım"). Styles: style.css (.skel*). View only.
import { tr } from '../i18n.js';

const W = [78, 56, 88, 64, 72, 48, 82, 60];   // (bar widths in %, fixed: a skeleton looks the same every time)
const mk = (cls, style) => { const e = document.createElement('div'); e.className = cls; if (style) e.style.cssText = style; return e; };

/** How many rows a list showed the last time (this browser), so its skeleton opens with as many: the panel keeps its
 *  height when the real rows come. def = before the first load; at least 1, at most max. */
export function skelN(key, def = 3, max = 6) {
  try { const v = localStorage.getItem('aevum.skel.' + key); if (v != null && isFinite(+v)) return Math.max(1, Math.min(max, +v | 0)); } catch (e) { /* private mode */ }
  return def;
}
export function skelKeep(key, n) { try { localStorage.setItem('aevum.skel.' + key, String(Math.max(0, n | 0))); } catch (e) { /* private mode */ } }

/** A skeleton block.
 *  kind 'rows': per row an avatar circle, text bars and an optional button pill (lists: friends, players, matches);
 *  'lines': text bars; 'tiles': stat tiles in a grid; 'block': one area (a chart, a card); 'bubbles': chat bubbles,
 *  every second one on the right (a conversation).
 *  opt: av (avatar px, 0 = none), lines (bars per row), pill (button width px, 0 = none), rowH (row height px),
 *  cols (tiles per row), h (tile / block height px), gap (px between rows), boxed (rows framed like list cards). */
export function skel(kind = 'rows', n = 3, opt = {}) {
  const box = mk('skel skel-' + kind, opt.gap != null ? `gap:${opt.gap}px` : '');
  box.setAttribute('role', 'status'); box.setAttribute('aria-busy', 'true'); box.setAttribute('aria-label', tr('Yükleniyor...'));
  if (kind === 'tiles') {
    box.style.gridTemplateColumns = `repeat(${opt.cols || 3}, 1fr)`;
    for (let i = 0; i < n; i++) box.append(mk('skel-s skel-tile', opt.h ? `height:${opt.h}px` : ''));
    return box;
  }
  if (kind === 'bubbles') {
    for (let i = 0; i < n; i++) box.append(mk('skel-s skel-bubble' + (i % 2 ? ' me' : ''), `width:${Math.round(W[i % W.length] * 0.55 + 12)}%;height:${i % 3 === 1 ? 52 : 34}px`));
    return box;
  }
  if (kind === 'block') { for (let i = 0; i < n; i++) box.append(mk('skel-s skel-block', `height:${opt.h || 120}px`)); return box; }
  if (kind === 'lines') { for (let i = 0; i < n; i++) box.append(mk('skel-s skel-bar' + (opt.big ? ' t' : ''), `width:${W[i % W.length]}%`)); return box; }
  const av = opt.av ?? 34, pill = opt.pill || 0, lines = opt.lines || 2;
  for (let i = 0; i < n; i++) {
    const r = mk('skel-row' + (opt.boxed ? ' boxed' : ''), opt.rowH ? `min-height:${opt.rowH}px` : '');
    if (av) r.append(mk('skel-s skel-av', `width:${av}px;height:${av}px`));
    const c = mk('skel-col');
    for (let j = 0; j < lines; j++) c.append(mk('skel-s skel-bar' + (j ? '' : ' t'), `width:${W[(i * 3 + j) % W.length] - (j ? 20 : 0)}%`));
    r.append(c);
    if (pill) r.append(mk('skel-s skel-pill', `width:${pill}px`));
    box.append(r);
  }
  return box;
}

/** Ghost rows (owner 2026-12-14: "2 farklı görünüm olmaz, boş alanlara sadece bilgiler gelir... çerçeve oynuyor, aşırı
 *  rahatsız edici"): while a list loads it shows rows built with the REAL row's element and classes, so they have the
 *  real row's height, padding and columns and nothing moves when the data comes; only the data is frosted (ghostText in
 *  place of a text, ghostAv in place of an avatar), fixed labels and buttons are the real ones. ghost() marks such a row
 *  (clearSkel / unskel treat it like a skeleton). */
export function ghost(el) { el.classList.add('skel-ghost'); el.setAttribute('aria-hidden', 'true'); return el; }
/** a frosted bar in place of a text, inline so the text's line keeps its height; width px */
export function ghostText(width, height = 10) { return skelBar(width, height); }
/** a fixed width for the i-th ghost text around base px (rows differ a little, the same every time) */
export function ghostW(i, base) { return Math.round(base * (0.7 + 0.5 * (W[(i * 3 + 1) % W.length] / 100))); }
/** a frosted circle in place of an avatar: cls = the classes the real avatar element has (its size comes from them) */
export function ghostAv(cls) { const a = mk('skel-s skel-av-g ' + (cls || '')); a.setAttribute('aria-hidden', 'true'); return a; }

/** One frosted bar inline (a name, a number still on its way): width in px or a CSS length, height px. */
export function skelBar(width = 80, height = 12) {
  const b = mk('skel-s skel-bar skel-inline', `width:${typeof width === 'number' ? width + 'px' : width};height:${height}px`);
  b.setAttribute('aria-hidden', 'true');
  return b;
}

/** Put the loaded content in place of the skeleton at once, with no fade (owner 2026-12-14: "veriler yüklenince bir göz
 *  kırpıyor, ne gerek var"): the ghosts already stand where the data goes, so the data just appears in its place. */
export function unskel(container, ...nodes) {
  if (!container) return;
  container.replaceChildren(...nodes);
}

/** Empty a container before it is filled (its skeleton or ghosts go; no fade). */
export function clearSkel(container) {
  if (!container) return;
  container.textContent = '';
}
