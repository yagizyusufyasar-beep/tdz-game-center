// Weapons and shields of the foot soldiers, built in code: painted corners, no texture, a cheap version for far crowds.
// Every piece has its own SLOT (a bone the animations move). Conventions, in metres of a 1.8 m figure:
//   long weapons: origin = the right hand's grip, +z = towards the point / muzzle, +y = the top (sights, crossbow string side)
//   shields:      origin = the left fist behind the shield, +z = the outside, +y = up
//   bow:          origin = the grip, +z = the way the arrow flies, limbs along y.  "string" = the point where the string is held
//   arrow / bolt: origin = the nock (the tail), +z = the tip.  ramrod: origin = the hand, +z = the end that goes into the barrel
// Team colour: corners marked with team = 1 (white-grey paint times the player's colour).
import * as THREE from 'three';
const V3 = THREE.Vector3, C = { wood: '#8f6a45', dark: '#6e4f35', steel: '#bfc2c0', shade: '#8b8f8f', gold: '#ad8a4a', bronze: '#a87e4a', leather: '#80603f', cream: '#cdbb94', white: '#ffffff', string: '#dccfb2', feather: '#d8d0bf' };
// what a corner is made of, for the surface shader: 0 wood, 1 metal, 2 leather and cloth, 3 painted board
const KIND = { wood: 0, dark: 0, steel: 1, shade: 1, gold: 1, bronze: 1 };
// worn surfaces without a texture: grain, scratches, tarnish and chipped paint are worked out from the place on the piece itself
export const GEARHEAD = 'attribute float aKind; varying float vKind; varying vec3 vLoc;';
export const WORNHEAD = `varying float vKind; varying vec3 vLoc;
float gH(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(gH(i), gH(i + vec3(1,0,0)), f.x), mix(gH(i + vec3(0,1,0)), gH(i + vec3(1,1,0)), f.x), f.y), mix(mix(gH(i + vec3(0,0,1)), gH(i + vec3(1,0,1)), f.x), mix(gH(i + vec3(0,1,1)), gH(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
export const WORN = `float gB = gN(vLoc * 23. + 3.), gS = gN(vLoc * vec3(150., 150., 11.)), gF = gN(vLoc * 95.), gShine = 0.;
if (vKind < .5) diffuseColor.rgb *= .62 + .5 * gS + .22 * gB;
else if (vKind < 1.5) { float r = smoothstep(.45, .85, gB * .7 + gF * .3); diffuseColor.rgb *= mix(vec3(1.02), vec3(.6, .52, .44), r) * (.88 + .2 * gS); gShine = 1. - .7 * r; }
else if (vKind < 2.5) diffuseColor.rgb *= .7 + .3 * gF + .25 * gB;
else { float g = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(g), diffuseColor.rgb, .72) * (1. - .45 * smoothstep(.044, .05, abs(mod(vLoc.x + .05, .1) - .05))) * (.72 + .42 * gB); float w = smoothstep(.6, .72, gB * .55 + gN(vLoc * vec3(60., 9., 60.)) * .45); diffuseColor.rgb = mix(diffuseColor.rgb * (.78 + .3 * gN(vLoc * vec3(10., 120., 10.)) + .1 * gF), vec3(.3, .2, .12) * (.7 + .5 * gF), w * .8); }`;

function builder() {
  const P = [], N = [], K = [], T = [], S = [], M = [], col = new THREE.Color();
  const tri = (a, b, c, color, slot, team, n) => { const m = n || new V3().subVectors(b, a).cross(new V3().subVectors(c, a)).normalize(); col.set(team ? '#e6e6e6' : C[color] || color); [a, b, c].forEach((v, i) => { const q = Array.isArray(m) ? m[i] : m; P.push(v.x, v.y, v.z); N.push(q.x, q.y, q.z); K.push(col.r, col.g, col.b); T.push(team ? 1 : 0); M.push(team ? 3 : KIND[color] ?? 2); S.push(Array.isArray(slot) ? slot[i] : slot); }); };
  const quad = (a, b, c, d, ...r) => { tri(a, b, c, ...r); tri(a, c, d, ...r); };
  // a bar through sections [z, half width x, half height y, x, y]
  const bar = (L, color, slot, team) => { const at = ([z, w, h, x = 0, y = 0]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new V3(x + a * w, y + b * h, z)); for (let i = 0; i + 1 < L.length; i++) { const a = at(L[i]), b = at(L[i + 1]); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(a[k], a[j], b[j], b[k], color, slot, team); } } const a = at(L[0]), b = at(L.at(-1)); quad(a[3], a[2], a[1], a[0], color, slot, team); quad(b[0], b[1], b[2], b[3], color, slot, team); };
  const rod = (z0, z1, r, seg, color, slot, x = 0, y = 0, r1 = r) => { const at = (i, z, q) => new V3(x + Math.cos(i / seg * 6.2832) * q, y + Math.sin(i / seg * 6.2832) * q, z), nn = (i) => new V3(Math.cos(i / seg * 6.2832), Math.sin(i / seg * 6.2832), 0); for (let i = 0; i < seg; i++) { const a = at(i, z0, r), b = at(i + 1, z0, r), c = at(i + 1, z1, r1), d = at(i, z1, r1); tri(a, b, c, color, slot, 0, [nn(i), nn(i + 1), nn(i + 1)]); tri(a, c, d, color, slot, 0, [nn(i), nn(i + 1), nn(i)]); tri(at(i + 1, z0, r), a, new V3(x, y, z0), color, slot); tri(d, c, new V3(x, y, z1), color, slot); } };
  // a flat plate from an outline in (a, z); thin edges, thick middle
  const blade = (L, th, color, slot, up = 0, team = 0) => { const v = (a, z, t) => up ? new V3(t, a, z) : new V3(a, t, z), n = L.length, m = L.reduce((q, p) => [q[0] + p[0] / n, q[1] + p[1] / n], [0, 0]); for (let i = 0; i < n; i++) { const p = L[i], q = L[(i + 1) % n]; for (const s of [1, -1]) { const A = v(p[0], p[1], 0), B = v(q[0], q[1], 0), M = v(m[0], m[1], th * s), f = new V3().subVectors(B, A).cross(new V3().subVectors(M, A)), out = (up ? f.x : f.y) * s; out > 0 ? tri(A, B, M, color, slot, team) : tri(B, A, M, color, slot, team); } } };
  // a curved shield board: outline points (x, y), bulging out by b, with a rim of another colour
  // bands: [from, to, colour or '' for the team colour] painted from the middle outwards; near shields are smooth domes with a raised, studded rim
  const board = (L, b, slot, rim, far, bands) => {
    if (!far) {
      const n = L.length, ph = (p, k, u = 0) => new V3(p[0] * k, p[1] * k, .05 + b * (1 - k * k) + u), nn = (p, k) => { const l = Math.hypot(p[0], p[1]); return new V3(p[0] / l * 2 * b * k / l, p[1] / l * 2 * b * k / l, 1).normalize(); }, BK = [...(bands || [[0, .9, '']]), [.9, 1, rim]], back = new V3(0, 0, -1), H = new V3(0, 0, .035);
      const out = (a, c, d, color, na, nc, nd) => { const m = new V3().subVectors(c, a).cross(new V3().subVectors(d, a)), t = color ? 0 : 1; m.z > 0 ? tri(a, c, d, color || 'white', slot, t, [na, nc, nd]) : tri(a, d, c, color || 'white', slot, t, [na, nd, nc]); };
      for (let i = 0; i < n; i++) { const p = L[i], q = L[(i + 1) % n];
        for (const [k0, k1, color] of BK) { const steps = k1 - k0 > .4 ? 2 : 1, u = k1 === 1 ? .012 : 0; for (let j = 0; j < steps; j++) { const a = k0 + (k1 - k0) * j / steps, c = k0 + (k1 - k0) * (j + 1) / steps, A = ph(p, a, u), B = ph(q, a, u), D = ph(p, c, u), E = ph(q, c, u); out(A, D, E, color, nn(p, a), nn(p, c), nn(q, c)); if (a > 0) out(A, E, B, color, nn(p, a), nn(q, c), nn(q, a)); } }
        const A = ph(p, 1, .012), B = ph(q, 1, .012), A2 = ph(p, 1, -.018), B2 = ph(q, 1, -.018), e = [new V3(p[0], p[1], 0).normalize(), new V3(q[0], q[1], 0).normalize()]; const m = new V3().subVectors(A2, A).cross(new V3().subVectors(B2, A)); if (m.x * p[0] + m.y * p[1] > 0) { tri(A, A2, B2, rim, slot, 0, [e[0], e[0], e[1]]); tri(A, B2, B, rim, slot, 0, [e[0], e[1], e[1]]); } else { tri(A, B2, A2, rim, slot, 0, [e[0], e[1], e[0]]); tri(A, B, B2, rim, slot, 0, [e[0], e[1], e[1]]); }
        const h = new V3().subVectors(A2, H).cross(new V3().subVectors(B2, H)); h.z < 0 ? tri(H, A2, B2, 'dark', slot, 0, back) : tri(H, B2, A2, 'dark', slot, 0, back);
        if (n < 13 || i % 3 === 0) { const c = ph(p, .95, .012); rod(c.z - .004, c.z + .008, .011, 5, 'shade', slot, c.x, c.y, .006); } }
      return;
    }
    const n = L.length, z = (x, y, k) => .05 + b * (1 - k * k), pt = (p, k) => new V3(p[0] * k, p[1] * k, z(0, 0, k)), M = new V3(0, 0, .05 + b); const R = far ? [1] : [.88, 1]; for (let i = 0; i < n; i++) { const p = L[i], q = L[(i + 1) % n], k = R[0]; let A = pt(p, k), B = pt(q, k); const cross = (a, c, d, ...r) => { const m = new V3().subVectors(c, a).cross(new V3().subVectors(d, a)); m.z > 0 ? tri(a, c, d, ...r) : tri(a, d, c, ...r); }; cross(M, A, B, 'white', slot, 1); if (!far) { const D = pt(p, 1), E = pt(q, 1); D.z += .012; E.z += .012; cross(A, D, E, rim, slot, 0); cross(A, E, B, rim, slot, 0); A = D; B = E; } const H = new V3(0, 0, .035), m = new V3().subVectors(A, H).cross(new V3().subVectors(B, H)); m.z < 0 ? tri(H, A, B, 'dark', slot, 0) : tri(H, B, A, 'dark', slot, 0); } };
  const geo = () => { const g = new THREE.BufferGeometry(), A = (k, a, s, F = Float32Array) => g.setAttribute(k, new THREE.BufferAttribute(new F(a), s)); A('position', P, 3); A('normal', N, 3); A('color', K, 3); A('aTeam', T, 1); A('aKind', M, 1); A('slot', S, 1, Uint8Array); return g; };
  return { tri, quad, bar, rod, blade, board, geo, C };
}
// a smoother outline through the same corners
const soft = (L, k = 3) => L.flatMap((p, i) => { const n = L.length, a = L[(i + n - 1) % n], q = L[(i + 1) % n], r = L[(i + 2) % n]; return [...Array(k)].map((_, j) => { const t = j / k, f = (c) => .5 * (2 * p[c] + (q[c] - a[c]) * t + (2 * a[c] - 5 * p[c] + 4 * q[c] - r[c]) * t * t + (3 * p[c] - a[c] - 3 * q[c] + r[c]) * t ** 3); return [f(0), f(1)]; }); });
const ring = (n, rx, ry, a0 = 0) => [...Array(n)].map((_, i) => { const a = a0 + i / n * Math.PI * 2; return [Math.cos(a) * rx, Math.sin(a) * ry]; });

const spear = (b, far, len = [-.85, 1.0]) => { b.rod(len[0], len[1], .017, far ? 3 : 6, 'wood', 0); b.blade([[-.012, len[1] - .02], [-.055, len[1] + .1], [0, len[1] + .34], [.055, len[1] + .1], [.012, len[1] - .02]], .016, 'steel', 0); if (!far) { b.rod(len[1] - .07, len[1] + .02, .026, 6, 'gold', 0); b.rod(len[0] - .05, len[0] + .03, .022, 5, 'gold', 0, 0, 0, .008); } };
const sword = (b, far, L, w, guard, grip) => { b.blade([[-w, .1], [-w * .82, L * .8], [0, L], [w * .82, L * .8], [w, .1]], .012, 'steel', 0, 1); b.bar([[.075, .016, guard], [.1, .02, guard * .92]], 'gold', 0); if (!far) { b.rod(-.07, .08, .017, 6, grip, 0); b.rod(-.115, -.065, .028, 6, 'gold', 0); } };
// a gun: barrel, stock with a real butt, lock, bands
const gun = (b, far, { muzzle, butt, wood = 'wood', long = 0 }) => {
  b.bar([[butt, .02, .062, 0, -.105], [butt + .1, .023, .058, 0, -.09], [-.1, .02, .032, 0, -.03], [.06, .022, .03, 0, -.004], [.3, .02, .026, 0, .0], [muzzle - .2, .014, .018, 0, .004]], wood, 0);
  b.rod(.04, muzzle, .0155, far ? 3 : 7, 'steel', 0, 0, .03); if (far) return;
  b.bar([[-.03, .026, .018, 0, .022], [.07, .026, .02, 0, .024]], 'shade', 0); b.bar([[-.035, .007, .024, .02, .056], [-.012, .007, .012, .02, .066]], 'shade', 0); b.bar([[-.1, .006, .006, 0, -.075], [.03, .006, .006, 0, -.075]], 'gold', 0); b.bar([[butt - .012, .021, .065, 0, -.107], [butt + .004, .022, .066, 0, -.105]], 'gold', 0);
  for (const z of long ? [.42, .72, muzzle - .16] : [.4, muzzle - .16]) b.bar([[z, .019, .027, 0, .014], [z + .025, .019, .027, 0, .014]], 'gold', 0); b.bar([[muzzle - .03, .004, .008, 0, .05], [muzzle - .015, .004, .008, 0, .05]], 'gold', 0);
};
const arrow = (b, far, L, slot) => { b.rod(0, L, .006, 3, 'cream', slot); b.blade([[-.022, L - .02], [0, L + .06], [.022, L - .02]], .006, 'steel', slot); if (!far) for (const u of [0, 1]) b.blade([[-.03, .02], [-.03, .13], [0, .17], [.03, .13], [.03, .02]], .002, 'feather', slot, u); };
// a bow: limbs on slot 0, the string runs from the tips (slot 0) to the held point (slot 1)
const bow = (b, far, H, depth) => {
  const n = far ? 2 : 5, at = (s, i) => { const k = i / n; return [s * (.06 + (H - .06) * k), -depth * k ** 1.7 + (k > .85 && !far ? .03 : 0), .02 * (1 - k * .6)]; };
  for (const s of [1, -1]) for (let i = 0; i < n; i++) { const [y0, z0, w0] = at(s, i), [y1, z1, w1] = at(s, i + 1), p = (y, z, w, a, c) => new V3(a * w, y, z + c * w * .7), A = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => p(y0, z0, w0, a, c)), B = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => p(y1, z1, w1, a, c)); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; s > 0 ? b.quad(A[j], A[k], B[k], B[j], i > n - 2 && !far ? 'gold' : 'wood', 0) : b.quad(A[k], A[j], B[j], B[k], i > n - 2 && !far ? 'gold' : 'wood', 0); } }
  b.bar([[-.026, .02, .07], [.022, .02, .07]], 'leather', 0);
  return { tips: [new V3(0, H, -depth + (far ? 0 : .03)), new V3(0, -H, -depth + (far ? 0 : .03))] };
};
// a string: thin quads whose one end follows the weapon and the other the "string" slot (its origin)
const strings = (tips, w, slot) => ({ tips, w, slot });

const KITE = [[0, .42], [.2, .4], [.27, .3], [.26, .08], [.17, -.24], [0, -.5], [-.17, -.24], [-.26, .08], [-.27, .3], [-.2, .4]], TOWER = [[-.24, .42], [-.12, .47], [.12, .47], [.24, .42], [.27, 0], [.24, -.42], [.12, -.47], [-.12, -.47], [-.24, -.42], [-.27, 0]];
// slots: what each one is called in the animation code
export const GEAR = {
  spearman: { slots: ['spear', 'shield'], make: (b, far) => { spear(b, far); b.board(ring(far ? 8 : 28, .34, .34), .075, 1, 'gold', far, [[0, .5, ''], [.5, .57, 'cream'], [.57, .9, '']]); if (!far) { b.rod(.115, .135, .085, 14, 'shade', 1); b.rod(.135, .18, .07, 14, 'gold', 1, 0, 0, .026); } } },
  swordsman: { slots: ['sword', 'shield'], make: (b, far) => { sword(b, far, .74, .034, .075, 'leather'); b.board(ring(far ? 8 : 30, .37, .37), .1, 1, 'bronze', far, [[0, .36, 'bronze'], [.36, .74, ''], [.74, .8, 'cream'], [.8, .9, '']]); if (!far) { b.rod(.14, .165, .1, 16, 'bronze', 1, 0, 0, .08); b.rod(.165, .2, .07, 16, 'gold', 1, 0, 0, .025); } } },
  heavyinf: { slots: ['sword', 'shield'], make: (b, far) => { sword(b, far, .92, .036, .12, 'leather'); b.board(far ? KITE : soft(KITE), .07, 1, 'steel', far); if (!far) { b.bar([[.115, .025, .3], [.135, .02, .29]], 'gold', 1); b.bar([[.115, .15, .025, 0, .1], [.134, .14, .02, 0, .1]], 'gold', 1); } } },
  guardsman: { slots: ['sword', 'shield'], make: (b, far) => { sword(b, far, .86, .026, .055, 'cream'); if (!far) b.bar([[-.075, .006, .012, 0, -.05], [.09, .006, .012, 0, -.055]], 'gold', 0); b.board(far ? TOWER : soft(TOWER, 2), .08, 1, 'gold', far, [[0, .74, ''], [.74, .79, 'cream'], [.79, .9, '']]); if (!far) { b.rod(.125, .145, .1, 14, 'gold', 1, 0, 0, .085); b.rod(.145, .16, .06, 14, 'shade', 1, 0, 0, .04); } } },
  lightcav: { slots: ['spear'], make: (b, far) => spear(b, far, [-.8, 1.2]) },
  cuirassier: { slots: ['sword'], make: (b, far) => { sword(b, far, .95, .024, .07, 'leather'); if (!far) { b.bar([[-.08, .007, .014, 0, -.055], [.09, .007, .014, 0, -.06]], 'gold', 0); b.rod(.075, .1, .055, 10, 'gold', 0); } } },
  knight: { slots: ['lance', 'shield'], make: (b, far) => { b.rod(-.75, -.12, .032, far ? 3 : 7, 'wood', 0, 0, 0, .024); b.rod(-.12, .12, .02, far ? 3 : 7, 'leather', 0); b.rod(.12, 1.85, .034, far ? 3 : 7, 'wood', 0, 0, 0, .016); b.blade([[-.012, 1.83], [-.04, 1.92], [0, 2.12], [.04, 1.92], [.012, 1.83]], .016, 'steel', 0); if (!far) { b.rod(.12, .22, .1, 12, 'steel', 0, 0, 0, .036); b.rod(1.79, 1.86, .026, 7, 'gold', 0); } b.board(far ? KITE : soft(KITE), .07, 1, 'gold', far, [[0, .3, 'cream'], [.3, .9, '']]); if (!far) b.rod(.115, .15, .07, 14, 'gold', 1, 0, 0, .03); } },
  healer: { slots: ['staff'], make: (b, far) => { b.rod(-1.02, .62, .018, far ? 3 : 7, 'dark', 0, 0, 0, .021); b.rod(.62, .7, .034, far ? 4 : 8, 'gold', 0, 0, 0, .05); b.rod(.7, .775, .05, far ? 5 : 10, '#bfeee6', 0, 0, 0, .075); b.rod(.775, .87, .075, far ? 5 : 10, '#d8fff6', 0, 0, 0, .018); if (!far) { for (const s of [1, -1]) b.bar([[.66, .008, .012, s * .05, 0], [.78, .008, .012, s * .105, 0], [.92, .006, .008, s * .06, 0]], 'gold', 0); b.rod(-1.06, -.98, .024, 6, 'gold', 0, 0, 0, .02); } } },
  bayonet: { slots: ['rifle'], make: (b, far) => { gun(b, far, { muzzle: .84, butt: -.48 }); b.blade([[-.016, .8], [-.017, 1.1], [0, 1.2], [.012, 1.1], [.012, .8]], .008, 'steel', 0, 1); } },
  archer: { slots: ['bow', 'string', 'arrow'], make: (b, far) => { const s = bow(b, far, .58, .16); b.string = strings(s.tips, .004, 1); arrow(b, far, .72, 2); } },
  longbow: { slots: ['bow', 'string', 'arrow'], make: (b, far) => { const s = bow(b, far, .92, .2); b.string = strings(s.tips, .004, 1); arrow(b, far, .84, 2); } },
  crossbow: { slots: ['crossbow', 'string', 'bolt'], make: (b, far) => { b.bar([[-.38, .02, .055, 0, -.05], [-.28, .022, .05, 0, -.035], [-.06, .022, .03, 0, 0], [.4, .02, .024, 0, .005]], 'wood', 0); const h = .38, z = .22; for (const s of [1, -1]) b.bar([[z, .015, .02, 0, .02], [z + .001, .015, .02, 0, .02]], 'steel', 0); for (const s of [1, -1]) { const A = [0, .37], B = [s * .2, .33], D = [s * h, z]; for (const [p, q] of [[A, B], [B, D]]) { const v = (a, y, d) => new V3(a[0], .02 + y, a[1] + d), t = .017, w = .02; b.quad(v(p, t, w), v(q, t, w), v(q, t, -w), v(p, t, -w), 'steel', 0); b.quad(v(p, -t, -w), v(q, -t, -w), v(q, -t, w), v(p, -t, w), 'shade', 0); b.quad(v(p, -t, w), v(q, -t, w), v(q, t, w), v(p, t, w), 'steel', 0); b.quad(v(p, t, -w), v(q, t, -w), v(q, -t, -w), v(p, -t, -w), 'shade', 0); b.quad(v(q, -t, w), v(q, -t, -w), v(q, t, -w), v(q, t, w), 'gold', 0); } } if (!far) { b.bar([[.4, .035, .006, 0, .0], [.5, .03, .006, 0, .0]], 'shade', 0); b.bar([[-.14, .005, .006, 0, -.075], [.02, .005, .006, 0, -.04]], 'gold', 0); } b.string = strings([new V3(h, .02, z), new V3(-h, .02, z)], .005, 1); arrow(b, far, .4, 2); } },
  musketeer: { slots: ['musket', 'ramrod'], make: (b, far) => { gun(b, far, { muzzle: 1.0, butt: -.46, long: 1 }); b.rod(-.75, .05, .006, 3, 'steel', 1); } },
  rifleman: { slots: ['rifle'], make: (b, far) => gun(b, far, { muzzle: .8, butt: -.46 }) },
  sharpshooter: { slots: ['rifle'], make: (b, far) => { gun(b, far, { muzzle: 1.02, butt: -.46, long: 1 }); b.rod(-.08, .3, .02, far ? 4 : 7, 'gold', 0, 0, .085); if (!far) { b.rod(-.1, -.05, .027, 7, 'shade', 0, 0, .085); b.rod(.27, .32, .027, 7, 'shade', 0, 0, .085); for (const z of [-.01, .2]) b.bar([[z, .008, .02, 0, .06], [z + .025, .008, .02, 0, .06]], 'gold', 0); } } },
};
// geometry of one soldier's gear; attributes: position, normal, color, aTeam, slot (which slot moves the corner)
export function gearGeometry(type, far = false) {
  const b = builder(); GEAR[type].make(b, far);
  if (b.string) {   // from each tip (it moves with the weapon) to the held point (it moves with the string slot)
    const { tips, w, slot } = b.string, flat = !tips[0].y;
    for (const t of tips) for (const k of far ? [0] : [0, 1]) { const d = k ? new V3(0, flat ? w : 0, flat ? 0 : w) : flat ? new V3(0, w, 0) : new V3(w, 0, 0), A = t.clone().sub(d), B = t.clone().add(d), M = d.clone().negate(), up = new V3(0, 1, 0); if (k && flat) continue;
      b.tri(A, B, d, 'string', [0, 0, slot], 0, up); b.tri(A, d, M, 'string', [0, slot, slot], 0, up); b.tri(B, A, d, 'string', [0, 0, slot], 0, up); b.tri(d, A, M, 'string', [slot, 0, slot], 0, up); }
  }
  return b.geo();
}
