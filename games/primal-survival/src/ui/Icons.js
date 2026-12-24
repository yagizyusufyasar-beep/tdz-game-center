// Procedural SVG art for every item and species card. No image files are used.
export function shade(hex, f) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#999999');
  if (!m) return hex;
  let r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  if (f < 0) { const k = 1 + f; r *= k; g *= k; b *= k; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  const h = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

const wrap = (inner) => `<svg class="item-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const L = (pts, stroke, w = 2, extra = '') => `<path d="${pts}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

function drawIcon(key, tint) {
  const d = shade(tint, -0.35), l = shade(tint, 0.32), k = '#1c211c', w = '#f4ecd8';
  switch (key) {
    case 'fiber': return wrap(P('M10 40 C12 28 17 17 22 8 C21 20 18 30 16 40 Z', tint) + P('M20 41 C24 28 30 19 38 12 C34 23 28 32 26 41 Z', l) + P('M25 41 C31 33 38 28 43 26 C38 33 33 37 30 41 Z', shade(tint, -0.12)) + P('M8 41 C11 35 15 31 20 29 C16 35 14 38 13 41 Z', d));
    case 'thatch': return wrap(P('M6 37 C13 24 26 14 42 10 C38 20 33 27 27 33 C22 31 15 35 10 41 Z', tint) + L('M12 36 C20 27 29 20 39 13', d, 1.6) + L('M17 38 C24 31 31 25 37 21', d, 1.4) + P('M14 40 L20 43 L38 42 L42 38 L24 37 Z', d));
    case 'wood': return wrap(`<rect x="7" y="15" width="32" height="18" rx="8" fill="${tint}" stroke="${d}" stroke-width="1.5"/><ellipse cx="37" cy="24" rx="5.5" ry="9" fill="${l}" stroke="${d}" stroke-width="1.5"/><ellipse cx="37" cy="24" rx="2.8" ry="4.8" fill="none" stroke="${d}" stroke-width="1.3"/><path d="M11 20 Q20 24 11 28 M18 18 Q25 24 18 30" fill="none" stroke="${d}" stroke-width="1.3" opacity=".6"/>`);
    case 'stone': return wrap(P('M8 33 L14 20 L25 12 L38 17 L42 30 L34 40 L15 40 Z', tint) + P('M25 12 L38 17 L30 27 L20 23 Z', l) + P('M8 33 L20 23 L30 27 L34 40 L15 40 Z', d, 'opacity=".35"'));
    case 'flint': return wrap(P('M10 36 L19 13 L29 8 L38 22 L31 38 L22 41 Z', tint) + P('M29 8 L38 22 L31 38 L25 26 Z', l) + P('M19 13 L29 8 L25 26 L16 27 Z', d, 'opacity=".5"'));
    case 'obsidian': return wrap(P('M12 38 L20 11 L29 6 L36 25 L32 40 L21 42 Z', tint) + P('M29 6 L36 25 L32 40 L26 25 Z', l) + L('M20 11 L26 25 L21 42', d, 1.4));
    case 'hide': case 'pelt': return wrap(P('M14 10 C18 6 30 6 34 10 L41 16 L36 23 L39 34 L30 39 L18 39 L9 34 L12 23 L7 16 Z', tint) + P('M18 15 C22 12 27 12 30 15 L33 24 L29 33 L20 33 L15 24 Z', l, 'opacity=".55"') + (key === 'pelt' ? L('M16 18 L20 26 M22 16 L25 30 M29 17 L30 28 M34 20 L33 29', w, 1.3, 'opacity=".6"') : ''));
    case 'chitin': return wrap(P('M9 16 C14 7 28 5 36 11 L40 22 L34 30 L36 39 L24 42 L12 37 L8 27 Z', tint) + P('M24 8 L34 14 L35 25 L27 33 L24 20 Z', l, 'opacity=".7"') + L('M13 17 C19 15 25 17 29 21 M11 26 C18 25 23 28 26 33', d, 1.6));
    case 'horn': return wrap(P('M10 39 C11 27 19 16 38 8 C34 20 28 27 23 31 C20 34 19 38 19 40 Z', tint) + P('M12 36 C15 27 22 19 34 12 C28 21 22 27 17 34 Z', l, 'opacity=".6"') + L('M13 30 L17 34 M17 24 L21 28 M22 18 L26 22', d, 1.3));
    case 'bone': return wrap(P('M14 33 L34 13 C33 9 36 6 40 7 C44 8 45 12 42 15 C45 17 44 22 40 23 C36 24 34 21 34 18 L15 37 C16 40 13 43 9 42 C5 41 4 37 7 34 C4 32 5 27 9 26 C13 25 15 29 14 33 Z', tint) + P('M17 32 L32 17', w, 'opacity="0"') + `<path d="M17 31 L31 17" stroke="${d}" stroke-width="2" stroke-linecap="round" opacity=".45"/>`);
    case 'ore': return wrap(P('M7 34 L13 20 L25 13 L39 19 L42 32 L33 41 L14 40 Z', '#8f8377') + P('M16 25 L23 18 L31 22 L29 31 L20 33 Z', tint) + P('M28 35 L35 26 L39 32 L34 39 Z', tint) + P('M8 34 L14 26 L19 36 Z', l, 'opacity=".7"'));
    case 'ingot': return wrap(P('M5 34 L10 21 L40 21 L43 34 Z', d) + P('M6 31 L10 19 L39 19 L42 31 Z', tint) + P('M10 19 L14 14 L37 14 L39 19 Z', l) + `<rect x="10" y="35" width="28" height="4" rx="1.5" fill="${shade(tint, -0.55)}"/>`);
    case 'crystal': return wrap(P('M24 4 L34 17 L29 40 L24 44 L19 40 L14 17 Z', tint) + P('M24 4 L24 44 L19 40 L14 17 Z', d, 'opacity=".45"') + P('M24 4 L34 17 L24 24 Z', l, 'opacity=".7"') + P('M10 24 L15 16 L17 38 L12 40 Z', l, 'opacity=".8"') + P('M38 24 L33 16 L31 38 L36 40 Z', d, 'opacity=".85"'));
    case 'sulfur': return wrap(P('M10 38 L15 25 L22 31 L26 17 L33 29 L39 33 L34 41 L16 42 Z', tint) + P('M23 8 L28 16 L23 23 L18 16 Z', l) + P('M36 12 L41 19 L37 25 L33 18 Z', l));
    case 'oil': return wrap(`<path d="M20 8 H28 V14 C34 17 37 23 37 30 C37 38 31 42 24 42 C17 42 11 38 11 30 C11 23 14 17 20 14 Z" fill="${shade(tint, 0.35)}" stroke="${d}" stroke-width="1.5"/><path d="M13 29 C15 24 20 21 24 17 C29 21 34 24 35 29 C35 36 30 40 24 40 C18 40 13 36 13 29 Z" fill="${tint}"/><circle cx="28" cy="29" r="3" fill="${l}" opacity=".8"/><rect x="18" y="6" width="12" height="5" rx="2" fill="${d}"/>`);
    case 'coal': return wrap(P('M7 34 L14 21 L25 16 L36 21 L41 32 L32 41 L15 40 Z', tint) + P('M14 21 L25 16 L31 25 L21 29 Z', l, 'opacity=".45"') + P('M31 26 L38 25 L39 34 L32 37 Z', d, 'opacity=".5"'));
    case 'powder': return wrap(P('M8 37 C12 26 20 25 24 30 C29 22 38 27 41 37 Z', tint) + `<circle cx="17" cy="18" r="2" fill="${l}"/><circle cx="27" cy="12" r="1.6" fill="${tint}"/><circle cx="34" cy="18" r="2" fill="${l}"/><path d="M16 42 H33" stroke="${d}" stroke-width="2" stroke-linecap="round"/>`);
    case 'paste': return wrap(`<path d="M7 24 H41 C40 35 33 42 24 42 C15 42 8 35 7 24 Z" fill="${shade(tint, -0.35)}"/><ellipse cx="24" cy="24" rx="17" ry="5" fill="${l}"/><path d="M13 24 C16 18 21 20 24 15 C27 20 33 18 35 24 Z" fill="${tint}"/>`);
    case 'clay': return wrap(P('M8 36 C8 27 14 22 19 23 C22 15 32 14 35 23 C41 24 43 31 40 37 C34 42 15 42 8 36 Z', tint) + P('M18 25 C22 19 29 19 33 24 C29 28 22 29 18 25 Z', l, 'opacity=".55"'));
    case 'sand': case 'dust': return wrap(P('M7 37 C11 27 17 20 24 20 C31 20 38 27 41 37 Z', tint) + `<circle cx="15" cy="16" r="2" fill="${l}"/><circle cx="29" cy="12" r="1.8" fill="${tint}"/><circle cx="36" cy="19" r="1.5" fill="${l}"/><path d="M15 40 H33" stroke="${shade(tint, -0.4)}" stroke-width="2" stroke-linecap="round"/>`);
    case 'salt': return wrap(`<rect x="11" y="22" width="15" height="15" rx="2" fill="${tint}" stroke="${d}" stroke-width="1.2"/><rect x="24" y="15" width="14" height="14" rx="2" fill="${l}" stroke="${d}" stroke-width="1.2"/><rect x="26" y="29" width="11" height="11" rx="2" fill="${tint}" stroke="${d}" stroke-width="1.2"/><path d="M15 26 L21 26 M28 19 L34 19" stroke="#fff" stroke-width="1.5" opacity=".7"/>`);
    case 'mushroom': return wrap(`<path d="M19 40 C18 33 19 27 22 24 H27 C30 27 31 33 30 40 Z" fill="${w}"/><path d="M6 26 C8 12 20 6 24 6 C31 6 41 13 42 26 C34 30 15 30 6 26 Z" fill="${tint}"/><circle cx="17" cy="17" r="2.2" fill="${l}"/><circle cx="29" cy="14" r="1.8" fill="${l}"/><circle cx="33" cy="22" r="2.2" fill="${shade(tint, 0.55)}"/><circle cx="22" cy="23" r="1.5" fill="${l}"/>`);
    case 'berry': return wrap(`<circle cx="18" cy="27" r="8" fill="${tint}"/><circle cx="30" cy="25" r="8.5" fill="${l}"/><circle cx="24" cy="35" r="7" fill="${d}"/><circle cx="15" cy="24" r="2" fill="#fff" opacity=".55"/><circle cx="27" cy="21" r="2.2" fill="#fff" opacity=".55"/><path d="M24 18 C24 12 27 9 33 7 C32 11 29 13 27 15 C31 13 35 13 38 14 C33 18 28 19 24 18 Z" fill="#6fae5a"/>`);
    case 'meat': return wrap(P('M11 33 C6 26 10 17 19 15 C28 13 34 17 37 12 C42 14 43 22 39 27 C35 33 26 35 21 40 C16 42 11 39 11 33 Z', tint) + P('M20 20 C25 17 31 19 33 23 C30 28 24 30 19 28 Z', shade(tint, 0.3), 'opacity=".65"') + `<circle cx="36" cy="18" r="3.2" fill="${w}"/><circle cx="36" cy="18" r="1.3" fill="${d}"/>`);
    case 'fish': return wrap(P('M8 24 C14 13 28 12 36 21 L44 14 L41 24 L44 34 L36 27 C28 36 14 35 8 24 Z', tint) + `<circle cx="16" cy="22" r="2" fill="${k}"/><circle cx="15.4" cy="21.4" r=".7" fill="#fff"/><path d="M22 16 C25 22 25 27 22 33 M27 18 C30 23 30 26 27 31" fill="none" stroke="${d}" stroke-width="1.5"/>`);
    case 'jerky': return wrap(P('M10 30 C12 18 21 10 31 9 C35 18 32 31 22 38 C17 40 10 37 10 30 Z', tint) + P('M15 29 C17 21 22 16 28 14 C29 21 27 29 21 33 Z', l, 'opacity=".5"') + L('M15 22 L22 14 M19 32 L28 22', d, 1.5));
    case 'jar': return wrap(`<rect x="13" y="16" width="22" height="26" rx="5" fill="${l}" stroke="${d}" stroke-width="1.5"/><rect x="15" y="23" width="18" height="17" rx="3" fill="${tint}"/><rect x="12" y="10" width="24" height="7" rx="2.5" fill="${shade(tint, -0.42)}"/><path d="M17 12 H31" stroke="${l}" stroke-width="1.4" opacity=".7"/><circle cx="22" cy="30" r="2.5" fill="${l}" opacity=".55"/><circle cx="28" cy="34" r="1.8" fill="${l}" opacity=".45"/>`);
    case 'stew': return wrap(`<path d="M6 24 H42 C41 35 34 41 24 41 C14 41 7 35 6 24 Z" fill="${shade(tint, -0.4)}"/><ellipse cx="24" cy="24" rx="18" ry="5" fill="${l}"/><ellipse cx="24" cy="24" rx="14" ry="3.4" fill="${tint}"/><path d="M18 18 C15 15 21 13 18 9 M25 17 C22 14 28 12 25 7 M32 18 C29 15 35 13 32 9" fill="none" stroke="${w}" stroke-width="2" stroke-linecap="round" opacity=".75"/>`);
    case 'ration': return wrap(P('M9 32 C13 20 23 13 38 12 C37 24 30 34 18 38 C13 39 9 37 9 32 Z', '#7fae5a') + P('M15 30 C19 23 26 18 34 16 C32 24 27 30 19 33 Z', tint) + L('M15 33 C23 29 30 23 36 15', w, 2));
    case 'bar': return wrap(`<rect x="8" y="16" width="32" height="17" rx="4" fill="${tint}" stroke="${d}" stroke-width="1.5"/><path d="M10 21 H38" stroke="${l}" stroke-width="2.5" opacity=".5"/><circle cx="15" cy="26" r="2" fill="${d}"/><circle cx="23" cy="24" r="1.6" fill="${d}"/><circle cx="31" cy="27" r="2.2" fill="${d}"/><path d="M13 33 L20 21 L27 33 Z" fill="${shade(tint, -0.2)}" opacity=".35"/>`);
    case 'brew': return wrap(`<rect x="19" y="5" width="10" height="6" rx="2" fill="${d}"/><path d="M20 11 H28 V17 C35 20 38 26 36 33 C34 39 29 42 24 42 C19 42 14 39 12 33 C10 26 13 20 20 17 Z" fill="${shade(tint, 0.45)}" opacity=".85" stroke="${d}" stroke-width="1.5"/><path d="M13 29 C17 24 31 24 35 29 C34 37 29 40 24 40 C19 40 14 37 13 29 Z" fill="${tint}"/><circle cx="21" cy="33" r="2" fill="${l}" opacity=".75"/><circle cx="28" cy="35" r="1.3" fill="${l}" opacity=".7"/>`);
    case 'sherbet': return wrap(`<path d="M12 22 H36 L32 41 H16 Z" fill="${l}" stroke="${d}" stroke-width="1.5"/><path d="M11 22 C14 12 20 10 24 13 C28 8 36 13 37 22 Z" fill="${tint}"/><path d="M23 5 L27 15 L21 15 Z" fill="${d}" opacity=".5"/><path d="M18 30 H30" stroke="${d}" stroke-width="1.5" opacity=".5"/>`);
    case 'salve': return wrap(`<ellipse cx="24" cy="27" rx="16" ry="12" fill="${shade(tint, -0.4)}"/><ellipse cx="24" cy="24" rx="16" ry="10" fill="${tint}"/><ellipse cx="24" cy="23" rx="11" ry="6" fill="${l}"/><path d="M17 23 C20 19 28 19 31 23 M20 26 C23 23 27 23 29 26" fill="none" stroke="#6fae5a" stroke-width="2" stroke-linecap="round"/>`);
    case 'cake': return wrap(P('M8 36 L15 18 L34 12 L41 28 L32 39 Z', '#d8a05a') + P('M15 18 L34 12 L38 21 L21 26 Z', tint) + P('M21 26 L38 21 L41 28 L32 39 L24 34 Z', l) + `<circle cx="27" cy="14" r="3.2" fill="#e2584e"/><circle cx="33" cy="18" r="2.2" fill="#f4ecd8"/>`);
    case 'platter': return wrap(`<ellipse cx="24" cy="32" rx="19" ry="8" fill="${d}"/><ellipse cx="24" cy="30" rx="19" ry="7" fill="${l}"/><path d="M13 26 C15 16 29 12 35 20 C38 25 34 30 26 30 C20 30 14 29 13 26 Z" fill="${tint}"/><circle cx="33" cy="20" r="4" fill="${shade(tint, 0.35)}"/><circle cx="15" cy="25" r="3" fill="#6fae5a"/><circle cx="21" cy="29" r="2.2" fill="#e2584e"/>`);
    // Tools & weapons
    case 'pickaxe': return wrap(`<path d="M15 42 L33 12" stroke="${w}" stroke-width="4.5" stroke-linecap="round"/><path d="M15 42 L33 12" stroke="${d}" stroke-width="1.5" stroke-linecap="round" opacity=".6"/><path d="M11 17 C20 6 36 5 43 14 C34 12 25 16 20 24 C17 21 14 19 11 17 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.3"/>`);
    case 'hatchet': return wrap(`<path d="M15 43 L31 12" stroke="${w}" stroke-width="4.5" stroke-linecap="round"/><path d="M27 9 C34 7 40 12 41 21 L33 26 C31 20 29 16 23 15 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.4"/>`);
    case 'spear': return wrap(`<path d="M8 42 L36 11" stroke="${w}" stroke-width="3.2" stroke-linecap="round"/><path d="M31 6 L43 6 L38 18 L33 13 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.3"/><path d="M25 23 L32 29" stroke="${d}" stroke-width="2.5" stroke-linecap="round"/>`);
    case 'club': return wrap(`<path d="M12 42 L17 37 C15 27 20 14 29 8 C37 10 40 19 35 26 C30 32 24 32 23 37 L18 43 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.4"/><circle cx="27" cy="17" r="1.8" fill="${d}"/><circle cx="33" cy="21" r="1.5" fill="${d}"/><circle cx="24" cy="24" r="1.6" fill="${d}"/><circle cx="30" cy="26" r="1.4" fill="${d}"/>`);
    case 'sword': return wrap(`<path d="M10 38 L34 8 L41 7 L40 14 L16 42 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.4"/><path d="M11 37 L36 10" stroke="${l}" stroke-width="1.4" opacity=".8"/><path d="M8 32 L20 44" stroke="${d}" stroke-width="4" stroke-linecap="round"/><path d="M7 41 L11 37" stroke="${w}" stroke-width="4" stroke-linecap="round"/>`);
    case 'pike': return wrap(`<path d="M6 43 L36 13" stroke="${w}" stroke-width="3" stroke-linecap="round"/><path d="M29 8 L41 7 L38 19 L34 14 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.2"/><path d="M16 29 C19 32 22 33 26 32" fill="none" stroke="${tint}" stroke-width="4" stroke-linecap="round"/>`);
    case 'slingshot': return wrap(`<path d="M24 42 V26 M24 26 L13 8 M24 26 L35 8" fill="none" stroke="${tint}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 13 C18 21 30 21 35 13" fill="none" stroke="${d}" stroke-width="2"/><ellipse cx="24" cy="20" rx="4" ry="5" fill="${d}"/>`);
    case 'bow': return wrap(`<path d="M13 7 C37 14 37 34 13 41" fill="none" stroke="${tint}" stroke-width="5" stroke-linecap="round"/><path d="M13 7 L13 41" stroke="${w}" stroke-width="1.4"/><path d="M13 24 L41 24 M37 19 L43 24 L37 29" fill="none" stroke="${d}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
    case 'crossbow': return wrap(`<path d="M8 16 C17 21 24 23 42 24 C24 25 17 27 8 32" fill="none" stroke="${tint}" stroke-width="5" stroke-linecap="round"/><path d="M8 16 L8 32" stroke="${w}" stroke-width="1.3"/><path d="M8 24 H42 M36 20 L43 24 L36 28" fill="none" stroke="${d}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 36 L18 25" stroke="${d}" stroke-width="3" stroke-linecap="round"/>`);
    case 'rifle': return wrap(`<path d="M4 33 L17 26 L31 21 L43 21 L43 26 L30 28 L25 32 L20 30 L16 38 L9 39 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.3"/><rect x="19" y="17" width="14" height="4" rx="1.5" fill="${d}"/><path d="M27 28 L26 35" stroke="${d}" stroke-width="2.5"/>`);
    case 'torch': return wrap(`<path d="M18 43 L26 22" stroke="${w}" stroke-width="4" stroke-linecap="round"/><path d="M26 22 C17 18 20 9 25 5 C27 10 34 11 33 18 C32 22 29 24 26 22 Z" fill="#ff9f3a"/><path d="M26 21 C23 17 25 13 27 11 C28 14 31 16 29 20 Z" fill="#ffe27a"/>`);
    case 'spyglass': return wrap(`<path d="M6 30 L14 21 L41 12 L43 19 L17 34 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.4"/><path d="M17 34 L6 30 L14 21 L22 24 Z" fill="${l}"/><ellipse cx="42" cy="15.5" rx="3" ry="5.5" transform="rotate(-15 42 15.5)" fill="${shade(tint, 0.6)}"/>`);
    case 'compass': return wrap(`<circle cx="24" cy="24" r="18" fill="${d}"/><circle cx="24" cy="24" r="14" fill="${tint}"/><circle cx="24" cy="24" r="11" fill="${shade(tint, -0.55)}"/><path d="M24 12 L28 24 L24 36 L20 24 Z" fill="#e2584e"/><path d="M24 24 L28 24 L24 36 L20 24 Z" fill="#f4ecd8"/><circle cx="24" cy="24" r="2.2" fill="${w}"/><circle cx="24" cy="9" r="1.6" fill="${w}"/>`);
    case 'waterskin': return wrap(`<path d="M19 11 H29 V17 C38 21 40 30 36 37 C32 43 16 43 12 37 C8 30 10 21 19 17 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.5"/><path d="M12 31 C18 36 30 36 36 31 L35 37 C30 42 18 42 13 37 Z" fill="${d}" opacity=".5"/><rect x="18" y="7" width="12" height="5" rx="2" fill="${shade(tint, -0.45)}"/><path d="M26 29 C29 27 32 29 32 32" fill="none" stroke="${l}" stroke-width="1.5"/>`);
    case 'canteen': return wrap(`<rect x="11" y="14" width="26" height="28" rx="8" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.6"/><rect x="18" y="6" width="12" height="9" rx="2.5" fill="${d}"/><rect x="14" y="22" width="20" height="3" fill="${shade(tint, -0.45)}" opacity=".55"/><path d="M15 34 C19 37 29 37 33 34" stroke="${l}" stroke-width="1.5" fill="none" opacity=".6"/>`);
    case 'bola': return wrap(`<circle cx="24" cy="12" r="5" fill="${tint}"/><circle cx="12" cy="34" r="5" fill="${tint}"/><circle cx="36" cy="34" r="5" fill="${tint}"/><path d="M24 12 L12 34 M24 12 L36 34 M12 34 L36 34" stroke="${d}" stroke-width="1.7"/><circle cx="24" cy="12" r="2" fill="${l}"/><circle cx="12" cy="34" r="2" fill="${l}"/><circle cx="36" cy="34" r="2" fill="${l}"/>`);
    case 'shield': return wrap(`<path d="M24 5 L40 11 C40 24 36 35 24 43 C12 35 8 24 8 11 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M24 9 L36 13 C36 23 33 32 24 39 Z" fill="${l}" opacity=".45"/><path d="M24 9 V39 M12 18 H36" stroke="${d}" stroke-width="2" opacity=".65"/>`);
    case 'rod': return wrap(`<path d="M6 40 C16 30 30 16 43 7" fill="none" stroke="${tint}" stroke-width="3.2" stroke-linecap="round"/><path d="M43 7 C37 18 34 28 36 37" fill="none" stroke="${w}" stroke-width="1.2"/><path d="M36 37 C36 42 30 44 28 40" fill="none" stroke="${d}" stroke-width="2"/><circle cx="12" cy="35" r="4" fill="${d}"/>`);
    case 'climbpick': return wrap(`<path d="M14 43 L34 9" stroke="${w}" stroke-width="4.5" stroke-linecap="round"/><path d="M28 7 C35 6 41 11 42 20 L35 16 L30 18 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.3"/><path d="M16 36 L28 39" stroke="${d}" stroke-width="3" stroke-linecap="round"/>`);
    case 'lantern': return wrap(`<path d="M19 13 C19 6 29 6 29 13" fill="none" stroke="${d}" stroke-width="2.5"/><rect x="15" y="13" width="18" height="6" rx="2" fill="${d}"/><rect x="13" y="19" width="22" height="20" rx="4" fill="${tint}" opacity=".45" stroke="${d}" stroke-width="1.8"/><path d="M24 22 C29 28 29 34 24 36 C19 34 19 28 24 22 Z" fill="#ffe08a"/><rect x="12" y="38" width="24" height="5" rx="2" fill="${d}"/>`);
    case 'hammer': return wrap(`<path d="M14 42 L30 15" stroke="${w}" stroke-width="4.2" stroke-linecap="round"/><path d="M22 8 L38 6 L42 19 L30 23 L24 16 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.4"/>`);
    case 'whistle': return wrap(`<path d="M8 24 C8 17 15 15 21 17 L37 17 C42 17 43 23 41 27 L38 33 C36 38 29 39 24 36 L15 30 C10 29 8 27 8 24 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.5"/><circle cx="17" cy="24" r="3.2" fill="${d}"/><path d="M28 22 H37" stroke="${d}" stroke-width="2" stroke-linecap="round"/><path d="M10 17 C7 12 11 8 15 8" fill="none" stroke="${w}" stroke-width="1.6" stroke-linecap="round"/>`);
    case 'kit': return wrap(`<rect x="7" y="17" width="34" height="23" rx="5" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.6"/><path d="M17 17 C17 8 31 8 31 17" fill="none" stroke="${d}" stroke-width="3"/><path d="M7 26 H41" stroke="${d}" stroke-width="2" opacity=".6"/><rect x="21" y="23" width="6" height="7" rx="1.5" fill="${l}"/>`);
    case 'arrow': return wrap(`<path d="M7 41 L37 11" stroke="${w}" stroke-width="2.6" stroke-linecap="round"/><path d="M31 8 L42 8 L40 19 L36 14 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.1"/><path d="M7 41 L5 33 M7 41 L15 42 M13 35 L9 30 M13 35 L18 39" fill="none" stroke="${tint}" stroke-width="2.2" stroke-linecap="round"/>`);
    case 'bolt': return wrap(`<path d="M6 42 L38 10" stroke="${w}" stroke-width="3.2" stroke-linecap="round"/><path d="M30 8 L43 6 L41 19 L36 14 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.1"/><path d="M8 38 L5 31 L13 33 L12 42 Z" fill="${shade(tint, -0.2)}"/>`);
    case 'bullet': return wrap(`<path d="M16 14 H30 V35 L28 41 H18 L16 35 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.4"/><path d="M16 14 C16 8 22 5 23 5 C25 5 30 8 30 14 Z" fill="${shade(tint, 0.45)}" stroke="${shade(tint, -0.5)}" stroke-width="1.3"/><path d="M17 35 H29" stroke="${d}" stroke-width="2"/><path d="M23 5 C25 5 30 8 30 14 H23 Z" fill="${shade(tint, 0.2)}"/>`);
    case 'flare': return wrap(`<path d="M18 44 L24 22" stroke="${w}" stroke-width="4" stroke-linecap="round"/><circle cx="26" cy="17" r="9" fill="${tint}"/><circle cx="26" cy="17" r="5" fill="#ffe27a"/><path d="M26 3 V7 M36 8 L33 11 M40 17 H36 M15 8 L18 11" stroke="${tint}" stroke-width="2.4" stroke-linecap="round"/>`);
    // Armour
    case 'helm': return wrap(`<path d="M9 30 C9 14 17 6 24 6 C31 6 39 14 39 30 L39 39 H9 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M13 26 H35 V33 H13 Z" fill="${k}" opacity=".8"/><path d="M24 7 V39" stroke="${l}" stroke-width="2.4" opacity=".65"/><path d="M24 25 L24 40" stroke="${l}" stroke-width="3" opacity=".7"/>`);
    case 'chest': return wrap(`<path d="M12 11 L21 8 C20 17 28 17 27 8 L36 11 L41 22 L34 26 L33 41 H15 L14 26 L7 22 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M24 9 V41 M16 28 H32" stroke="${l}" stroke-width="2" opacity=".6"/>`);
    case 'legs': return wrap(`<path d="M13 7 H35 L33 24 L31 43 H24 L23 25 L21 43 H14 L12 24 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M13 12 H35 M14 27 H22 M26 27 H34" stroke="${l}" stroke-width="2" opacity=".65"/>`);
    case 'gloves': return wrap(`<path d="M14 43 V25 L8 17 C7 13 11 11 14 14 L18 19 V7 C18 4 23 4 23 7 V17 L25 6 C26 3 30 4 30 8 L29 19 L33 11 C35 7 39 9 38 13 L35 25 L37 43 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.6"/><path d="M14 35 H37" stroke="${l}" stroke-width="2" opacity=".6"/>`);
    case 'boots': return wrap(`<path d="M15 5 H29 L30 27 C36 29 42 33 41 40 H11 C10 32 14 28 15 22 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M11 40 H41 V43 H11 Z" fill="${shade(tint, -0.55)}"/><path d="M16 15 H29 M15 23 H30" stroke="${l}" stroke-width="2" opacity=".6"/>`);
    case 'saddle': return wrap(`<path d="M8 22 C10 13 22 12 27 14 C35 10 41 15 40 23 C38 27 34 27 32 24 C29 29 25 35 24 42 H15 C15 34 12 30 8 22 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M24 14 V42" stroke="${l}" stroke-width="2.4"/><circle cx="20" cy="20" r="2.2" fill="${d}"/><circle cx="33" cy="19" r="2" fill="${d}"/>`);
    case 'egg': return wrap(`<ellipse cx="24" cy="27" rx="13" ry="17" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.6"/><ellipse cx="19" cy="20" rx="4" ry="6" fill="#fff" opacity=".35"/><circle cx="29" cy="25" r="2.4" fill="${shade(tint, -0.22)}"/><circle cx="22" cy="34" r="2" fill="${shade(tint, -0.22)}"/><circle cx="31" cy="35" r="1.6" fill="${shade(tint, -0.22)}"/><circle cx="19" cy="28" r="1.4" fill="${shade(tint, -0.22)}"/>`);
    case 'relic': return wrap(`<path d="M24 4 L36 15 L33 34 L24 44 L15 34 L12 15 Z" fill="${tint}" stroke="${shade(tint, -0.5)}" stroke-width="1.8"/><path d="M24 10 L30 18 L24 38 L18 18 Z" fill="${l}" opacity=".7"/><circle cx="24" cy="21" r="4" fill="${shade(tint, 0.55)}"/><path d="M8 24 H4 M44 24 H40 M24 4 V1" stroke="${tint}" stroke-width="2" stroke-linecap="round"/>`);
    case 'claw': return wrap(`<path d="M12 42 C14 27 23 13 39 6 C34 18 29 28 21 37 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.5"/><path d="M16 37 C21 26 28 17 36 10" fill="none" stroke="${l}" stroke-width="1.6" opacity=".65"/>`);
    case 'fang': return wrap(`<path d="M12 8 C24 8 34 16 37 31 C38 37 36 42 33 43 C26 34 18 24 12 8 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.5"/><path d="M18 12 C25 17 31 25 34 35" fill="none" stroke="${l}" stroke-width="2" opacity=".7"/>`);
    case 'heart': return wrap(`<path d="M24 42 C10 32 5 24 7 16 C9 8 18 7 24 15 C30 7 39 8 41 16 C43 24 38 32 24 42 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.6"/><path d="M13 15 C15 12 19 12 21 15" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".55"/><path d="M17 26 L22 31 L27 23 L31 27" fill="none" stroke="${shade(tint, 0.55)}" stroke-width="2" stroke-linecap="round"/>`);
    case 'key': return wrap(`<circle cx="15" cy="17" r="9" fill="none" stroke="${tint}" stroke-width="5"/><path d="M21 24 L40 42 M31 34 L36 29 M36 39 L41 34" fill="none" stroke="${tint}" stroke-width="5" stroke-linecap="round"/><circle cx="15" cy="17" r="3" fill="${d}"/>`);
    case 'map': return wrap(`<path d="M7 13 L18 9 L30 14 L41 9 V36 L30 40 L18 35 L7 39 Z" fill="${tint}" stroke="${shade(tint, -0.45)}" stroke-width="1.5"/><path d="M18 9 V35 M30 14 V40" stroke="${shade(tint, -0.35)}" stroke-width="1.3" opacity=".65"/><path d="M12 28 C17 22 20 31 26 22 C30 17 33 20 37 16" fill="none" stroke="#b5543d" stroke-width="1.8" stroke-dasharray="3 2"/><circle cx="35" cy="17" r="2.6" fill="#b5543d"/>`);
    case 'sigil': return wrap(`<circle cx="24" cy="24" r="18" fill="none" stroke="${tint}" stroke-width="3.5"/><path d="M24 6 L38 32 H10 Z" fill="none" stroke="${tint}" stroke-width="3" stroke-linejoin="round"/><circle cx="24" cy="24" r="4.5" fill="${l}"/>`);
    default: return wrap(P('M10 34 L14 18 L26 10 L38 18 L40 34 L30 42 L16 40 Z', tint) + `<circle cx="24" cy="26" r="6" fill="${l}" opacity=".6"/>`);
  }
}

export function itemIcon(item) {
  const it = typeof item === 'string' ? { icon: 'stone', tint: '#a8adb0' } : item;
  return drawIcon(it.icon || 'stone', it.tint || '#b8c2b2');
}

// Species portrait - a stylised side-on silhouette using species colours and body type.
export function creatureSilhouette(sp) {
  const c1 = sp.colors?.primary || '#8c7a5e', c2 = sp.colors?.secondary || shade(c1, 0.25), c3 = sp.colors?.accent || '#e0b24a', dark = shade(c1, -0.45), light = shade(c1, 0.28);
  const bt = sp.bodyType;
  let body = '';
  const horn = (x, y, s = 1, col = c3) => `<path d="M${x} ${y} L${x + 5 * s} ${y - 11 * s} L${x + 9 * s} ${y - 1 * s} Z" fill="${col}" stroke="${dark}" stroke-width="1"/>`;
  const leg = (x, w = 6, col = c1) => `<path d="M${x} 58 L${x - 2} 96 H${x + w} L${x + w + 1} 58 Z" fill="${col}" stroke="${dark}" stroke-width="1.2"/>`;
  switch (bt) {
    case 'theropod': case 'boss':
      body = `<path d="M54 56 C68 36 118 32 152 46 C164 52 170 48 178 34 C184 25 198 27 204 39 L224 49 L204 54 C198 63 184 64 176 58 C158 69 122 72 92 66 C74 64 62 63 54 56 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M60 62 C72 80 66 92 38 100 L28 108 L48 95 C70 85 84 74 88 66 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        leg(92, 8) + leg(122, 8, c2) +
        `<path d="M124 50 L148 58 L140 86 L134 85 L136 63 L122 58 Z" fill="${c2}" stroke="${dark}" stroke-width="1.3"/>` +
        `<path d="M200 42 L214 47 L201 49 Z" fill="${dark}"/><circle cx="192" cy="40" r="2.4" fill="${c3}"/>` +
        (sp.features?.includes('sail') ? `<path d="M78 46 C92 12 136 12 152 44 Z" fill="${c3}" opacity=".8" stroke="${dark}" stroke-width="1.4"/>` : '') +
        (sp.bodyType === 'boss' ? `<path d="M70 44 L76 24 L86 42 L94 16 L104 40 L114 20 L122 42" fill="${c3}" opacity=".85" stroke="${dark}" stroke-width="1.3"/>` : '');
      break;
    case 'sauropod':
      body = `<ellipse cx="108" cy="60" rx="48" ry="28" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M142 48 C164 40 168 14 186 12 C200 12 208 22 200 31 C190 42 180 44 166 66 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M54 58 C22 50 12 70 4 86 C22 74 38 76 62 70 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        leg(78, 10) + leg(98, 10, c2) + leg(128, 10, c2) + leg(144, 10) +
        `<circle cx="196" cy="21" r="2.2" fill="${c3}"/><path d="M126 46 C140 38 152 42 158 50" fill="none" stroke="${light}" stroke-width="3" opacity=".5"/>`;
      break;
    case 'ceratopsian':
      body = `<ellipse cx="104" cy="66" rx="50" ry="28" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M54 64 C34 60 22 68 12 78 C28 78 40 78 56 76 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        `<path d="M132 50 C140 26 172 24 184 48 C190 62 170 76 150 72 Z" fill="${c3}" stroke="${dark}" stroke-width="2" opacity=".9"/>` +
        `<path d="M150 66 C166 62 190 68 202 80 C186 86 168 86 150 80 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        horn(176, 66, 1.1, '#f1e6cc') + horn(188, 72, 0.7, '#f1e6cc') + horn(166, 60, 0.8, '#f1e6cc') +
        leg(74, 11) + leg(96, 11, c2) + leg(126, 11, c2) + leg(144, 11) + `<circle cx="178" cy="72" r="2.2" fill="#1c211c"/>`;
      break;
    case 'stego':
      body = `<path d="M54 58 C62 38 110 30 148 44 C168 52 178 58 190 76 C170 78 152 72 128 72 C98 74 68 72 54 58 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M138 44 C128 28 134 14 142 4 C150 18 154 32 152 46 Z M118 38 C108 22 112 10 120 2 C128 16 132 28 130 40 Z M98 38 C88 24 92 12 100 4 C108 18 112 28 110 40 Z" fill="${c3}" stroke="${dark}" stroke-width="1.4"/>` +
        `<path d="M58 64 C40 70 28 82 10 82 C24 88 40 84 54 76 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        `<path d="M12 80 L2 68 M16 82 L8 92 M22 84 L18 96" stroke="${c3}" stroke-width="3" stroke-linecap="round"/>` +
        `<path d="M150 62 C166 60 178 68 190 76 C180 84 164 82 150 76 Z" fill="${c1}" stroke="${dark}" stroke-width="1.8"/><circle cx="182" cy="74" r="2" fill="#1c211c"/>` +
        leg(84, 9) + leg(122, 10, c2) + leg(140, 9);
      break;
    case 'ankylo':
      body = `<ellipse cx="112" cy="72" rx="56" ry="26" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M66 60 C90 40 138 42 162 60 C142 68 90 70 66 60 Z" fill="${c2}" stroke="${dark}" stroke-width="1.6"/>` +
        `<circle cx="96" cy="56" r="6" fill="${c3}" opacity=".7"/><circle cx="118" cy="52" r="7" fill="${c3}" opacity=".7"/><circle cx="140" cy="58" r="6" fill="${c3}" opacity=".7"/>` +
        `<path d="M162 74 C178 76 190 82 200 86 C188 92 174 90 162 84 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/><circle cx="198" cy="86" r="12" fill="${c2}" stroke="${dark}" stroke-width="1.8"/><path d="M206 76 L214 70 M208 88 L218 90 M204 97 L210 104" stroke="${c3}" stroke-width="3" stroke-linecap="round"/>` +
        `<ellipse cx="64" cy="74" rx="22" ry="16" fill="${c1}" stroke="${dark}" stroke-width="2"/><circle cx="52" cy="72" r="2.2" fill="#1c211c"/>` +
        leg(84, 11) + leg(106, 11, c2) + leg(138, 11, c2) + leg(154, 10) + horn(64, 62, 0.7, c3) + horn(78, 60, 0.6, c3);
      break;
    case 'hadrosaur':
      body = `<ellipse cx="104" cy="66" rx="46" ry="27" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M134 52 C148 40 152 22 168 20 C184 19 196 28 192 40 C180 36 170 40 162 56 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M186 34 L208 38 L200 47 L184 43 Z" fill="${c2}" stroke="${dark}" stroke-width="1.4"/>` +
        (sp.features?.includes('crest') ? `<path d="M160 22 C150 8 132 6 124 10 C136 16 144 24 152 34 Z" fill="${c3}" stroke="${dark}" stroke-width="1.4"/>` : '') +
        `<path d="M58 64 C34 58 20 70 8 82 C28 78 42 78 58 76 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        leg(76, 9) + leg(94, 9, c2) + leg(124, 10, c2) + leg(142, 10) + `<circle cx="178" cy="31" r="2.3" fill="#1c211c"/>`;
      break;
    case 'mammal':
      body = `<ellipse cx="106" cy="64" rx="50" ry="30" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M138 48 C154 42 158 26 176 28 C194 30 200 44 190 56 C180 64 162 64 150 68 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M132 42 C146 34 154 36 160 44" fill="none" stroke="${c2}" stroke-width="7" stroke-linecap="round"/>` +
        `<path d="M54 60 C40 62 28 70 16 78" fill="none" stroke="${c2}" stroke-width="6" stroke-linecap="round"/>` +
        leg(72, 13) + leg(92, 13, c2) + leg(124, 14, c2) + leg(144, 14) +
        (sp.features?.includes('tusks') ? `<path d="M188 56 C202 62 212 54 214 42 C206 48 198 48 190 50 Z" fill="#f1e6cc" stroke="${dark}" stroke-width="1.2"/><path d="M166 32 L160 16 L170 26 Z M182 30 L184 14 L190 28 Z" fill="${c2}" stroke="${dark}" stroke-width="1"/>` : '') +
        (sp.features?.includes('sabers') ? `<path d="M186 52 C194 66 198 76 198 86 C192 74 188 66 180 58 Z" fill="#f1e6cc" stroke="${dark}" stroke-width="1.2"/>` : '') +
        `<circle cx="182" cy="42" r="2.4" fill="${c3}"/>` +
        (sp.features?.includes('mane') ? `<path d="M136 36 C140 22 156 20 168 26 C158 30 150 38 146 50 Z" fill="${c2}" stroke="${dark}" stroke-width="1.2"/>` : '');
      break;
    case 'pachy':
      body = `<path d="M60 58 C74 38 122 34 148 48 C160 54 166 48 174 38 C182 30 196 32 202 44 L212 52 L198 56 C190 62 178 62 170 58 C150 68 116 70 90 66 C76 64 66 63 60 58 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M176 36 C178 24 190 22 196 32 C198 38 190 42 184 40 Z" fill="${c3}" stroke="${dark}" stroke-width="1.6"/>` +
        `<path d="M64 62 C72 82 64 94 34 100 L24 106 L46 94 C68 86 82 76 88 66 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>` +
        leg(90, 8) + leg(120, 8, c2) + `<path d="M126 50 L148 58 L140 84 L134 83 L136 63 L124 58 Z" fill="${c2}" stroke="${dark}" stroke-width="1.3"/>` +
        `<circle cx="194" cy="42" r="2.2" fill="#1c211c"/><circle cx="184" cy="34" r="3" fill="${c3}"/><circle cx="192" cy="31" r="2.6" fill="${c3}"/>`;
      break;
    case 'flyer':
      body = `<path d="M150 44 C128 18 86 6 48 8 C68 22 84 38 96 54 C112 62 134 62 150 52 Z" fill="${c2}" stroke="${dark}" stroke-width="1.8"/>` +
        `<path d="M150 44 C176 20 210 14 236 18 C220 30 206 42 196 52 C180 58 162 56 150 52 Z" fill="${c2}" stroke="${dark}" stroke-width="1.8"/>` +
        `<path d="M150 52 C130 38 104 32 72 32 M152 52 C176 40 202 34 228 32" fill="none" stroke="${c1}" stroke-width="3" opacity=".6"/>` +
        `<ellipse cx="142" cy="54" rx="34" ry="14" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M166 50 C178 38 188 26 202 22 C212 20 220 24 220 30 L240 34 L216 38 C206 48 194 54 176 58 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M190 24 C176 8 152 4 140 8 C154 12 166 20 178 30 Z" fill="${c3}" stroke="${dark}" stroke-width="1.6"/>` +
        `<path d="M120 68 L114 92 L104 94 M138 68 L138 92 L128 94" fill="none" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>` +
        `<circle cx="204" cy="29" r="2.2" fill="#1c211c"/>`;
      break;
    case 'aquatic':
      body = `<path d="M24 66 C42 42 90 32 132 46 C160 54 178 54 198 44 C212 38 228 40 234 52 L216 62 C204 74 182 78 156 76 C124 82 76 84 44 74 C32 72 26 70 24 66 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M48 50 C70 20 100 16 112 44 C98 36 80 38 62 52 Z" fill="${c2}" stroke="${dark}" stroke-width="1.8"/>` +
        `<path d="M66 76 C74 94 98 96 118 80 C102 82 88 78 80 72 Z" fill="${c2}" stroke="${dark}" stroke-width="1.6"/>` +
        `<path d="M70 74 C58 92 36 98 14 94 C34 86 46 78 52 68 Z" fill="${c2}" stroke="${dark}" stroke-width="1.6"/>` +
        `<circle cx="156" cy="58" r="3" fill="${c3}"/><path d="M188 56 L192 64 L198 58 L202 66 L206 58" fill="none" stroke="#f1e6cc" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M126 74 L134 88 L144 76" fill="none" stroke="${c2}" stroke-width="5" stroke-linecap="round"/>`;
      break;
    case 'tortoise':
      body = `<path d="M40 72 C42 42 70 30 104 30 C142 30 164 46 170 72 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M58 68 C64 52 78 44 94 44 M110 34 V70 M140 44 C152 52 158 62 158 70" fill="none" stroke="${c2}" stroke-width="2.4" opacity=".7"/>` +
        `<path d="M170 68 C184 60 196 58 208 62 C216 64 220 72 212 78 L184 82 Z" fill="${c2}" stroke="${dark}" stroke-width="2"/>` +
        `<circle cx="202" cy="66" r="2.2" fill="#1c211c"/>` + `<path d="M66 78 L58 96 H70 L74 80 Z M144 78 L142 96 H154 L158 78 Z" fill="${c1}" stroke="${dark}" stroke-width="1.5"/>` +
        `<path d="M40 70 C28 70 20 76 12 82 C24 82 34 80 44 76 Z" fill="${c2}" stroke="${dark}" stroke-width="1.5"/>`;
      break;
    case 'bird':
    default:
      body = `<ellipse cx="120" cy="66" rx="44" ry="32" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M100 48 C110 34 126 34 132 46 C126 58 108 58 100 48 Z" fill="${c2}" opacity=".8"/>` +
        `<path d="M148 54 C158 40 160 26 174 24 C190 22 198 34 192 44 L214 47 L192 52 C186 62 174 64 162 62 Z" fill="${c1}" stroke="${dark}" stroke-width="2"/>` +
        `<path d="M214 44 L226 48 L212 52 Z" fill="${c3}" stroke="${dark}" stroke-width="1.2"/>` +
        `<path d="M88 52 C66 44 48 44 32 50 C48 56 62 64 76 68 Z" fill="${c2}" stroke="${dark}" stroke-width="1.6"/>` +
        `<path d="M108 94 L104 104 H118 L120 96 M136 94 L140 104 H154 L148 94" fill="${c1}" stroke="${dark}" stroke-width="1.6"/>` +
        `<circle cx="180" cy="34" r="2.4" fill="#1c211c"/>`;
  }
  return `<svg class="creature-svg" viewBox="0 0 246 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
}

export function biomeIcon(icon) { return icon || ''; }
