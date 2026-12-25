// Aevum - the ember veins of the Nemesis card (owner 2026-12-22: "damarlı bir şeyler ... sanki yayılıyormuş gibi", like
// the glowing cracks of the Danger Zone). They break out of the rim of the eye, creep a little way over the card,
// and now and then a faint light runs through them from the eye to the tips.
// Drawn once as SVG: only the first seconds repaint (the growing), the running light is opacity alone.
const VIEW = [-128, -84, 690, 168];        // units of the card (--p), the eye's middle at 0 0
const SPEED = 34, BAND = 20, BANDS = 3;

function rnd(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// every vein: { p: [[x, y], ...], at: how far from the eye it starts, w: width }
function grow() {
  const R = rnd(20261222), out = [];
  const vein = (x, y, a, len, w, at, depth, aim) => {
    const p = [[x, y]]; let d = 0, turn = 0;
    while (d < len) {
      const step = 6 + R() * 11 * (depth ? 0.75 : 1);
      if (aim) { const [gx, gy] = aim(d / len, x, y), want = Math.atan2(gy, gx); a += Math.atan2(Math.sin(want - a), Math.cos(want - a)) * 0.5; }
      turn = (turn < 0 ? 1 : -1) * (0.1 + R() * 0.42);          // (zigzag, as rock cracks)
      x += Math.cos(a + turn) * step; y += Math.sin(a + turn) * step; d += step;
      if (Math.abs(y) > 50 || x < -80 || (x > 72 && Math.abs(y) < 47)) break;   // (inside the card, never over the words)
      p.push([x, y]);
      if (d > 10 && d < len * 0.86 && !depth && R() < 0.3) vein(x, y, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), (len - d) * (0.16 + R() * 0.24) + 9, w * 0.55, at + d, depth + 1, null);
    }
    out.push({ p, at, w });
  };
  const rim = (deg) => { const t = deg * Math.PI / 180; return [Math.cos(t) * 62, Math.sin(t) * 22]; };
  const start = (deg, a, len, w, aim) => { const [x, y] = rim(deg); vein(x, y, a, len, w, 0, 0, aim); };
  // (owner 2026-12-22: "daha sade") a few thin ones close round the eye, inside the card and clear of the words
  start(-128, -2.5, 46, 1.5); start(-96, -1.75, 26, 1.2); start(-52, -0.75, 58, 1.5, (t, x, y) => [1, (-49 - y) * 0.03]);
  start(180, 3.14, 24, 1.3); start(128, 2.5, 42, 1.4); start(80, 1.4, 25, 1.2); start(48, 0.75, 52, 1.4, (t, x, y) => [1, (49 - y) * 0.03]);
  return out;
}

const n1 = (v) => Math.round(v * 10) / 10;
const line = (p) => 'M' + p.map(([x, y]) => n1(x) + ' ' + n1(y)).join('L');
const lenOf = (p) => { let d = 0; for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return d; };
const svg = (cls, body, style = '') => '<svg class="' + cls + '" viewBox="' + VIEW.join(' ') + '"' + (style ? ' style="' + style + '"' : '') + '>' + body + '</svg>';

let html = '';
function build() {
  const veins = grow(), bands = Array.from({ length: BANDS }, () => ''); let deep = '', core = '';
  for (const v of veins) {
    // thick at the root, a hair at the tip: the same line three times, each shorter and wider than the last
    [[1, 0.42], [0.66, 0.72], [0.36, 1]].forEach(([f, k], i) => {
      const p = v.p.slice(0, Math.max(2, Math.ceil(v.p.length * f))), t = 'style="animation-duration:' + n1(lenOf(p) / SPEED + 0.05) + 's;animation-delay:' + n1(0.5 + v.at / SPEED) + 's"', d = 'd="' + line(p) + '" pathLength="1" ' + t;
      if (i !== 1) deep += '<path ' + d + ' stroke-width="' + n1(v.w * k + 2) + '"/>';
      core += '<path ' + d + ' stroke-width="' + Math.max(0.6, n1(v.w * k)) + '"/>';
    });
    let d = v.at; for (let i = 1; i < v.p.length; i++) { const a = v.p[i - 1], b = v.p[i]; bands[Math.min(BANDS - 1, (d / BAND) | 0)] += line([a, b]); d += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  }
  html = svg('m3-nv-base', '<defs><radialGradient id="m3NemVein" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="120">' +
      '<stop offset=".2" stop-color="#e2582c"/><stop offset=".5" stop-color="#b8341f"/><stop offset="1" stop-color="#7a1c14" stop-opacity=".25"/></radialGradient></defs>' +
      '<g stroke="#1c0503" stroke-opacity=".5">' + deep + '</g><g stroke="url(#m3NemVein)">' + core + '</g>') +
    bands.map((d, i) => (d ? svg('m3-nv-run', '<path d="' + d + '"/>', 'animation-delay:' + n1(3.6 + i * 0.3) + 's') : '')).join('');
}

export function nemesisVeins() {
  if (!html) build();
  const e = document.createElement('span'); e.className = 'm3-nem-veins'; e.setAttribute('aria-hidden', 'true'); e.innerHTML = html;
  return e;
}
