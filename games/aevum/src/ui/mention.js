import { tr } from '../i18n.js';
import { FB_MAX, chatMax } from '../chatlog.js';
// Aevum - @claude in the chat inputs (lobby and in-game): typing "@" opens a small list with @claude (arrow keys +
// Enter/Tab, or a click), and while typing, @claude is highlighted inside the input itself (a mirror of the text
// drawn over the input, whose own text is made transparent). A line with @claude is feedback for the developer.
// Keeps input.maxLength at FB_MAX (2000) so long pastes and write-first-tag-@claude-later never lose text, while
// showing the remaining/overage character count against the active limit (200 normally, 2000 with @claude).
const OPTIONS = [{ tag: '@claude', label: tr('Geliştiriciye hata / öneri gönder') }];
const WORD_CH = /[\p{L}\p{N}_]/u;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const hasClaude = (t) => /@claude/i.test(String(t || ''));

// Turkish-aware case folding so İ/i, I/ı, Ş/ş, Ğ/ğ, Ç/ç, Ö/ö, Ü/ü match case-insensitively
export function foldTr(s) {
  return String(s || '').toLocaleLowerCase('tr').normalize('NFC');
}

// Build folded string plus a char-by-char index map back to raw UTF-16 offsets (handles any length-changing Unicode)
function foldWithMap(raw) {
  const s = String(raw || '');
  let folded = '';
  const starts = [], ends = [];
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i);
    const step = cp > 0xffff ? 2 : 1;
    const ch = s.slice(i, i + step);
    const f = ch.toLocaleLowerCase('tr').normalize('NFC');
    for (let j = 0; j < f.length; j++) {
      folded += f[j];
      starts.push(i);
      ends.push(i + step);
    }
    i += step;
  }
  return { folded, starts, ends };
}

// Find all non-overlapping whole-name @mentions in `text` (longest name first, case-insensitive Turkish, spaces ok)
export function findMentions(text, names) {
  const raw = String(text || '');
  if (!raw.includes('@') || !Array.isArray(names) || !names.length) return [];
  const seen = new Set(), targets = [];
  for (const n of names) {
    const clean = String(n || '').trim();
    if (!clean) continue;
    const f = foldTr(clean);
    if (!f || seen.has(f)) continue;
    seen.add(f);
    targets.push({ raw: clean, fold: f });
  }
  if (!targets.length) return [];
  targets.sort((a, b) => b.fold.length - a.fold.length);
  const { folded, starts, ends } = foldWithMap(raw);
  const out = [];
  for (let i = 0; i < folded.length; i++) {
    if (folded[i] !== '@') continue;
    if (i > 0 && WORD_CH.test(folded[i - 1])) continue;
    for (const t of targets) {
      const end = i + 1 + t.fold.length;
      if (end > folded.length || !folded.startsWith(t.fold, i + 1)) continue;
      if (end < folded.length && WORD_CH.test(folded[end])) continue;
      out.push({ start: starts[i], end: ends[end - 1], name: t.raw, text: raw.slice(starts[i], ends[end - 1]) });
      i = end - 1;
      break;
    }
  }
  return out;
}

export function hasMention(text, name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  return findMentions(text, [clean]).length > 0;
}

export function highlightMentionsHtml(text, names) {
  const raw = String(text || '').replace(/[\r\n]+/g, ' ');
  const list = ['claude', ...(Array.isArray(names) ? names : [])];
  const hits = findMentions(raw, list);
  if (!hits.length) return esc(raw);
  let out = '', prev = 0;
  for (const m of hits) {
    if (m.start > prev) out += esc(raw.slice(prev, m.start));
    out += '<span class="mn-hit">' + esc(raw.slice(m.start, m.end)) + '</span>';
    prev = m.end;
  }
  if (prev < raw.length) out += esc(raw.slice(prev));
  return out;
}

export function chatLimitState(text) {
  const s = String(text || '');
  const max = chatMax(s);
  const rem = max - s.length;
  const warn = max >= FB_MAX ? 100 : 40;
  return { max, rem, show: rem <= warn, near: rem <= 20 && rem > 0, over: rem <= 0 };
}

// wraps the input -> the wrapper to put in the page instead of the input
// opts.names: optional () => string[] of chat participant names to offer alongside @claude
export function withMention(input, opts = null) {
  const wrap = document.createElement('div'); wrap.className = 'mn-wrap';
  const mirror = document.createElement('div'); mirror.className = 'mn-mirror'; mirror.setAttribute('aria-hidden', 'true');
  const count = document.createElement('span'); count.className = 'mn-count hidden'; count.setAttribute('aria-live', 'polite');
  const pop = document.createElement('div'); pop.className = 'mn-pop hidden'; pop.setAttribute('role', 'listbox');
  wrap.append(input, mirror, count, pop);
  let styled = false, sel = 0, token = null;   // token: {start, end} of the "@xx" being typed
  const getNames = opts && typeof opts.names === 'function' ? opts.names : null;

  // the mirror copies the input's text box exactly (font, padding, border width) once the input is on the page
  const copyStyle = () => {
    if (!input.isConnected || typeof getComputedStyle !== 'function') return;
    const cs = getComputedStyle(input);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'textIndent', 'boxSizing']) mirror.style[k] = cs[k];
    const innerH = input.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    if (innerH > 0) mirror.style.lineHeight = innerH + 'px';
    if (!styled) {
      mirror.style.color = (cs.color && cs.color !== 'transparent' && cs.color !== 'rgba(0, 0, 0, 0)') ? cs.color : 'var(--ink)';
      styled = true;
    }
  };
  const sync = () => { mirror.scrollLeft = input.scrollLeft; };
  const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn());
  const draw = () => {
    const v = String(input.value || '');
    const st = chatLimitState(v);
    count.classList.toggle('hidden', !st.show);
    if (st.show) {
      count.textContent = String(st.rem);
      count.classList.toggle('near', st.near);
      count.classList.toggle('over', st.over);
      count.title = st.rem < 0
        ? tr('{0} karakter sınırı aşıldı ({1} fazla)', st.max, -st.rem)
        : tr('{0} karakter kaldı (en fazla {1})', st.rem, st.max);
    } else {
      count.textContent = '';
      count.classList.remove('near', 'over');
      count.title = '';
    }
    const on = v.includes('@');
    if (on) {
      copyStyle();
      const extra = getNames ? getNames() : null;
      mirror.innerHTML = highlightMentionsHtml(v, extra) + ' ';
      raf(sync);
    } else mirror.textContent = '';
    wrap.classList.toggle('mn-on', on);
    wrap.classList.toggle('mn-claude', hasClaude(v));
  };

  // the list: open while the text at the caret is "@" + the start of an option (supports Turkish letters and spaces)
  const close = () => { token = null; pop.classList.add('hidden'); };
  const options = () => {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const m = /(?:^|\s)@([^\r\n@]{0,24})$/.exec(before);
    if (!m) return [];
    const qRaw = m[1], q = foldTr(qRaw);
    const list = [];
    for (const o of OPTIONS) {
      const f = o.tag.slice(1);
      if (f.startsWith(q) && f !== q) list.push(o);
    }
    if (getNames) {
      const seen = new Set(['claude']);
      for (const name of getNames() || []) {
        const clean = String(name || '').trim();
        if (!clean) continue;
        const f = foldTr(clean);
        if (!f || seen.has(f)) continue;
        seen.add(f);
        if (f.startsWith(q) && f !== q) {
          list.push({ tag: '@' + clean, label: '', player: true });
          if (list.length >= 8) break;
        }
      }
    }
    if (list.length) token = { start: pos - qRaw.length - 1, end: pos };
    return list;
  };
  const openList = () => {
    const list = options();
    if (!list.length) { close(); return; }
    sel = Math.min(sel, list.length - 1);
    pop.textContent = '';
    list.forEach((o, k) => {
      const it = document.createElement('div');
      it.className = 'mn-item' + (k === sel ? ' on' : ''); it.setAttribute('role', 'option');
      const b = document.createElement('b'); b.textContent = o.tag;
      it.append(b);
      if (o.label) { const s = document.createElement('span'); s.textContent = o.label; it.append(s); }
      it.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); pick(o); };   // (keeps the focus in the input)
      it.onmouseenter = () => { sel = k; pop.querySelectorAll('.mn-item').forEach((x, j) => x.classList.toggle('on', j === k)); };
      pop.append(it);
    });
    pop.classList.remove('hidden');
  };
  const pick = (o) => {
    if (!token) return;
    const v = input.value, rest = v.slice(token.end).replace(/^[\p{L}\p{N}_]*/u, '');
    const before = v.slice(0, token.start) + o.tag + ' ';
    input.value = before + rest.replace(/^ /, '');
    input.setSelectionRange(before.length, before.length);
    close(); draw(); input.focus();
  };

  // runs before the chat's own Enter / Escape handling (a capture listener on the target fires first)
  input.addEventListener('keydown', (ev) => {
    if (pop.classList.contains('hidden')) return;
    const n = pop.children.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { sel = (sel + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; openList(); }
    else if (ev.key === 'Enter' || ev.key === 'Tab') { const list = options(); if (list[sel]) pick(list[sel]); }
    else if (ev.key === 'Escape') close();
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation(); ev.stopPropagation();
  }, true);
  if (input.maxLength !== FB_MAX) input.maxLength = FB_MAX;
  input.addEventListener('input', () => { sel = 0; draw(); openList(); });
  for (const t of ['keyup', 'click', 'scroll', 'select']) input.addEventListener(t, () => { raf(sync); if (t !== 'scroll' && t !== 'select') { if (String(input.value || '').includes('@')) openList(); else close(); } });
  input.addEventListener('blur', () => setTimeout(close, 120));
  // the chat clears the input after sending (value set from code fires no input event)
  const desc = typeof HTMLInputElement !== 'undefined' && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (desc && desc.get && desc.set) {
    Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); draw(); } });
  }
  draw();
  return wrap;
}

export default { withMention, hasClaude, chatLimitState, foldTr, findMentions, hasMention, highlightMentionsHtml };
