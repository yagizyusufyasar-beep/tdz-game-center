// How the four-legged ones move: horses, deer, wolf, bear, sheep. No recorded clips: hooves are placed on the ground and the legs follow,
// so a standing hoof never slides. Everything is worked out in metres of a 1.8 m figure and baked into a table (suru.js).
// Angles turn round the x axis: plus = the lower end goes back.
import * as THREE from 'three';
import { REST as END } from './gidis.js';
const PI2 = Math.PI * 2, V3 = THREE.Vector3, Q4 = THREE.Quaternion, X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, fr = (x) => x - Math.floor(x), bump = (a, b, c, d, x) => ss(a, b, x) - ss(c, d, x);
// legs in the order they land; at: when each hoof lands (fore left, fore right, hind left, hind right); duty: share of the cycle on the ground
const WALK = { at: { FL: .25, FR: .75, HL: 0, HR: .5 }, duty: .62, lift: [.17, .13], bob: .018, beat: 2, nod: .07, pitch: .012, drop: .02 },
  TROT = { at: { FL: 0, FR: .5, HL: .5, HR: 0 }, duty: .42, lift: [.3, .22], bob: .05, beat: 2, nod: .03, pitch: .015, drop: .05 },
  RUN = { at: { HR: 0, HL: .13, FR: .4, FL: .53 }, duty: .29, lift: [.42, .34], bob: .075, beat: 1, nod: .13, pitch: .085, drop: .085, flex: .09, fold: 1 };
// size: metres walked in one cycle; graze: how far neck and head go down to the grass
export const KINDS = {
  at: { walk: { ...WALK, stride: 1.75 }, trot: { ...TROT, stride: 2.9 }, run: { ...RUN, stride: 4.9 }, neck: [.12, -.05], graze: [1.4, -.8], swish: .3 },
  geyik: { walk: { ...WALK, stride: 1.35, lift: [.16, .13] }, run: { ...RUN, stride: 4.1, bob: .16, lift: [.4, .36], pitch: .13, flex: .13 }, neck: [.1, 0], graze: [1.5, -.85], swish: .5 },
  kurt: { walk: { ...WALK, stride: 1.05, lift: [.1, .08], bob: .01 }, run: { ...RUN, stride: 2.6, lift: [.2, .18], bob: .05, flex: .2, pitch: .06 }, neck: [.05, 0], graze: [.55, -.1], swish: .2, bite: 1 },
  ayi: { walk: { ...WALK, stride: 1.4, lift: [.13, .1], bob: .02, sway: .06 }, run: { ...RUN, stride: 2.7, lift: [.2, .18], bob: .09, flex: .16, pitch: .1 }, neck: [.05, 0], graze: [.5, -.1], swish: 0, rear: 1 },
  koyun: { walk: { ...WALK, stride: .6, lift: [.07, .05], bob: .008 }, run: { ...TROT, stride: .95, lift: [.09, .08], bob: .02, drop: .015 }, neck: [0, 0], graze: [.9, -.25], swish: .4 },
}; KINDS.savasati = KINDS.at;
for (const k in KINDS) KINDS[k].step = { ...KINDS[k].walk, stride: .22, sway: 0 };   // on the spot, while it turns round
const TIMES = { idle: { T: 11, n: 88 }, graze: { T: 9, n: 72 }, walk: { T: 1.1, n: 36 }, step: { T: 1, n: 24 }, halt0: { T: END, n: 34, once: true }, halt1: { T: END, n: 34, once: true }, trot: { T: .75, n: 32 }, run: { T: .56, n: 36 }, attack: { T: 1.5, n: 36 }, die: { T: 1.25, n: 36, once: true } };

const GAITS = { walk: 1, step: 1, trot: 1, run: 1 };
export function dort(kind, BONES) {
  const K = KINDS[kind], names = Object.keys(BONES), at = Object.fromEntries(names.map((n, i) => [n, i])), R = Object.fromEntries(names.map(n => [n, new V3(...BONES[n].slice(1))]));
  const clips = {}; for (const c in TIMES) if (!GAITS[c] || K[c]) clips[c] = { ...TIMES[c], ...(GAITS[c] && K[c] ? { stride: K[c].stride } : {}) }; if (K.rear) clips.attack = { T: 2, n: 48 };
  const q = names.map(() => new Q4()), p = names.map(() => new V3()), _q = new Q4(), _v = new V3(), rot = (b, par, x = 0, y = 0, z = 0) => { const i = at[b]; if (par == null) q[i].identity(); else { const j = at[par]; q[i].copy(q[j]); p[i].copy(R[b]).sub(R[par]).applyQuaternion(q[j]).add(p[j]); } if (y) q[i].multiply(_q.setFromAxisAngle(Y, y)); if (z) q[i].multiply(_q.setFromAxisAngle(Z, z)); if (x) q[i].multiply(_q.setFromAxisAngle(X, x)); };
  // a leg = a row of bones whose bends all grow from one number (how much it is folded); the fetlock is brought to a place on the ground
  const LEG = (L, bends) => { const v = L.slice(0, -1).map((b, i) => R[L[i + 1]].clone().sub(R[b])); return { L, bends, v, foot: R[L.at(-1)], long: null }; };
  const LEGS = { FL: LEG(['armL', 'foreL', 'hoofL'], [-.75, 1.25]), FR: LEG(['armR', 'foreR', 'hoofR'], [-.75, 1.25]), HL: LEG(['thighL', 'shinL', 'hockL', 'footL'], [-.85, 1, -1.05]), HR: LEG(['thighR', 'shinR', 'hockR', 'footR'], [-.85, 1, -1.05]) };
  function reach(k, y, z, hoof, dx = 0, max = 2) {   // (y, z): the fetlock; hoof: how far it is bent back
    const G = LEGS[k], par = k[0] === 'F' ? 'chest' : 'hips', a = at[G.L[0]]; p[a].copy(R[G.L[0]]).sub(R[par]).applyQuaternion(q[at[par]]).add(p[at[par]]); const ty = y - p[a].y, tz = z - p[a].z, d = Math.hypot(ty, tz);
    const sum = (f) => { let u = 0, w = 0; G.v.forEach((v, i) => { const c = Math.cos(G.bends[i] * f), s = Math.sin(G.bends[i] * f); u += v.y * c - v.z * s; w += v.y * s + v.z * c; }); return [u, w]; };
    if (G.long == null) { let b = 0; for (let f = -.4; f <= .6; f += .01) { const l = Math.hypot(...sum(f)); if (l > b) { b = l; G.long = f; } } }   // the fold at which this leg is longest: from there on it only gets shorter
    let lo = G.long, hi = max; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2, [u, w] = sum(m); if (Math.hypot(u, w) > d) lo = m; else hi = m; } const [u, w] = sum(lo), th = Math.atan2(tz, ty) - Math.atan2(w, u);
    for (let i = 0; i < G.v.length; i++) { const b = at[G.L[i]], n = at[G.L[i + 1]]; q[b].setFromAxisAngle(X, G.bends[i] * lo + th); p[n].copy(G.v[i]).applyQuaternion(q[b]).add(p[b]); if (dx) p[n].x += dx * (i + 1) / G.v.length; } q[at[G.L.at(-1)]].setFromAxisAngle(X, hoof);
  }
  const stand = (k, h = 0, dz = 0, dy = 0) => { const f = LEGS[k].foot, oy = f.y, oz = -oy * .3, c = Math.cos(h), s = Math.sin(h); reach(k, oy * c - oz * s + dy, f.z + dz + (oy * s + oz * c) - oz, h); };   // rolls over the toe
  function body({ y = 0, z = 0, pitch = 0, flex = 0, bend = 0, roll = 0, neck = 0, head = 0, look = 0, nod = 0, tail = 0, tail2 = 0, wag = 0 }) {
    const i = at.hips; p[i].copy(R.hips); const m = R.hips.z, a = pitch - flex / 2; p[i].y += y + Math.sin(-a) * -m * 0; p[i].z += z; q[i].setFromAxisAngle(X, a); if (roll) q[i].multiply(_q.setFromAxisAngle(Z, roll)); if (bend) q[i].multiply(_q.setFromAxisAngle(Y, -bend / 2));
    p[i].y -= Math.sin(a) * (R.hips.z); rot('chest', 'hips', flex, bend, -roll * .5); rot('neck', 'chest', neck - pitch * .6 - flex / 2, look * .5, 0); rot('head', 'neck', head + nod, look * .5, 0); rot('tail', 'hips', tail, wag * .5, 0); rot('tail2', 'tail', tail2, wag * .7, 0);
  }
  function trunk(g, u) {
    const w = PI2 * u, w2 = g.beat * w; const beat = g.beat === 2 ? Math.cos(2 * w - .6) : Math.cos(w - PI2 * .78);   // highest in the moment of flight
    const rock = Math.sin(w - PI2 * .3), sway = (g.sway || 0) * Math.sin(w); return { y: -g.drop + g.bob * beat, pitch: g.pitch * rock * (g.beat === 1 ? 1 : .5), flex: (g.flex || 0) * Math.sin(w - PI2 * .05), roll: g.beat === 2 ? .018 * Math.sin(w) : 0, bend: sway, neck: K.neck[0] * (g.fold ? 2.2 : 1) + g.nod * (g.beat === 1 ? -rock : Math.cos(2 * w)) * .8, head: K.neck[1] * (g.fold ? 1.5 : 1) - (g.fold ? .16 : 0), nod: g.nod * .4 * Math.sin(w2), tail: g.fold ? .75 + .12 * Math.sin(w) : .12, tail2: g.fold ? -.25 + .16 * Math.sin(w - 1) : 0, wag: .1 * Math.sin(w) };
  }
  function place(k, y, z, h, st) { const f = LEGS[k].foot, oy = f.y, oz = -oy * .3, c = Math.cos(h), n = Math.sin(h); reach(k, oy + y + st * (oy * c - oz * n - oy), f.z + z + st * (oy * n + oz * c - oz), h); }
  // the last steps out of the walk. u0: 0 = the left hind hoof has just landed, .5 = the right one; t 0..1 the body still travels half a stance, then its weight
  // settles until END. The hoof that has landed stays where it is, the other three step beside it one after the other
  function halt(g, u0, t) {
    const a = Math.min(1, t), way = 1 - (1 - a) ** 2, D = g.stride * g.duty, gone = D / 2 * way, k = ss(0, .95, t), b = bump(.1, .7, .95, 1.4, t), f = bump(.95, 1.3, 1.4, END, t), B = trunk(g, u0 + .14 * way), O = { neck: K.neck[0], head: K.neck[1] }, E = { pitch: -.04 * b + .022 * f, y: -.035 * b - .012 * f, z: -.05 * b + .045 * f, flex: .035 * b, neck: -.2 * b + .13 * f, head: .17 * b - .02 * f, tail: .1 * b };
    for (const n in B) B[n] = B[n] * (1 - k) + (O[n] || 0) * k; for (const n in E) B[n] = (B[n] || 0) + E[n]; body(B);
    for (const n in LEGS) { const r = fr(u0 - g.at[n]), lift = g.lift[n[0] === 'F' ? 0 : 1]; let y = 0, z = 0, h = 0, st = 1;
      if (r >= g.duty - 1e-6) { const s0 = (r - g.duty) / (1 - g.duty), q = Math.min(1, t / .36), s = s0 + (1 - s0) * q, z0 = air(g, s0); z = z0 + (D / 2 - z0) * (1 - (1 - q) ** 1.6) - gone; y = lift * Math.sin(Math.PI * s ** .85) ** 1.15; h = .6 * (1 - ss(0, .3, s)) + .8 * bump(0, .3, .55, .95, s); st = 1 - ss(0, .25, s) * (1 - ss(.85, 1, s)); if (q >= 1) { y = h = 0; st = 1; } }
      else { const z0 = D * (.5 - r / g.duty), hind = z0 < -.1 * D, [t0, t1] = hind ? [.2, .66] : [.52, 1], q = z0 > .45 * D ? 0 : Math.max(0, Math.min(1, (t - t0) / (t1 - t0))), gl = D / 2 * (1 - (1 - Math.min(t, t0)) ** 2), heel = (l) => .6 * ss(.66, 1, .5 - l / D);
        if (q <= 0) { z = z0 - gone; h = heel(z); } else { z = z0 + (D / 2 - z0) * ss(0, 1, q) - gone; y = q < 1 ? .72 * lift * Math.sin(Math.PI * q ** .85) ** 1.15 : 0; h = heel(z0 - gl) * (1 - ss(0, .35, q)) + .55 * bump(0, .35, .55, .95, q); st = 1 - ss(0, .3, q) * (1 - ss(.8, 1, q)); } }
      place(n, y, z, h, st); }
  }
  function air(g, s) { const D = g.stride * g.duty, m = -g.stride * (1 - g.duty) * .34, s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * -D / 2 + (s3 - 2 * s2 + s) * m + (3 * s2 - 2 * s3) * D / 2 + (s3 - s2) * m; }
  function gait(g, u) {
    const D = g.stride * g.duty; body(trunk(g, u));
    for (const k in LEGS) { const f = k[0] === 'F', r = fr(u - g.at[k]), mid = (g.fold ? (f ? .1 : -.02) : 0) * g.stride * .2; let y = 0, z, h;
      if (r < g.duty) { const s = r / g.duty; z = D * (.5 - s); h = (g.fold ? .85 : .6) * ss(.66, 1, s); }
      else { const s = (r - g.duty) / (1 - g.duty); z = air(g, s); y = g.lift[f ? 0 : 1] * Math.sin(Math.PI * s ** (f ? .8 : .9)) ** 1.15; h = (g.fold ? .85 : .6) * (1 - ss(0, .3, s)) + (g.fold ? 1.35 : .8) * bump(0, .3, .55, .95, s); }
      place(k, y, mid + z, h, r < g.duty ? 1 : 1 - ss(0, .25, (r - g.duty) / (1 - g.duty))); }
  }
  const G = new Q4(), g3 = new V3();
  function pose(clip, t) {
    const T = clips[clip].T, u = t / T, w = PI2 * u;
    if (GAITS[clip]) gait(K[clip], fr(u));
    else if (clip === 'halt0' || clip === 'halt1') halt(K.walk, clip === 'halt0' ? 0 : .5, t);
    else if (clip === 'idle') { const look = bump(.12, .2, .34, .42, u) - bump(.6, .68, .82, .9, u), low = bump(.4, .48, .56, .64, u), paw = bump(.86, .9, .93, .97, u); body({ y: .006 * Math.sin(3 * w), roll: .012 * Math.sin(w), z: .012 * Math.sin(w), neck: K.neck[0] + .03 * Math.sin(3 * w) + .16 * low, head: K.neck[1] + .03 * Math.sin(3 * w + 1) + .1 * low, look: .55 * look, wag: K.swish * Math.sin(5 * w) * (.4 + .6 * Math.abs(Math.sin(w))), tail2: .05 * Math.sin(5 * w + 1) }); for (const k in LEGS) stand(k, k === 'HR' ? .3 * bump(.1, .16, .5, .56, u) : k === 'FL' ? .5 * paw : 0, 0, 0); }
    else if (clip === 'graze') { const up = bump(.7, .78, .88, .96, u), nib = Math.sin(9 * w) * (1 - up), dn = 1 - up; body({ y: -.012 * dn, pitch: .035 * dn, neck: K.neck[0] + (K.graze[0] - K.neck[0]) * dn + .012 * nib, head: K.neck[1] + (K.graze[1] - K.neck[1]) * dn + .05 * nib, look: (.22 * Math.sin(2 * w)) * dn + .4 * up, wag: K.swish * Math.sin(4 * w) }); for (const k in LEGS) stand(k, 0, k === 'FL' ? .09 * dn : k === 'FR' ? -.05 * dn : 0); }
    else if (clip === 'attack') {   // time 0 = the blow lands
      if (K.rear) { const up = u < .1 ? 1 - ss(0, .1, u) * .3 : u < .5 ? .7 * (1 - ss(.1, .5, u)) : ss(.58, .82, u), hit = bump(-.06, 0, .06, .25, u) + ss(.94, 1, u), paw = Math.max(0, ss(.72, .9, u)) * (1 - ss(.94, 1, u)); body({ y: .03 * up, z: .12 * hit - .05 * paw, pitch: -.34 * up, flex: -.05 * paw, neck: -.12 * paw + .16 * hit + .2 * up, head: -.1 * paw + .2 * up, look: .25 * hit }); for (const k of ['HL', 'HR', 'FL']) stand(k, 0, k === 'FL' ? .05 : 0, k === 'FL' ? .16 * up : 0); const f = LEGS.FR.foot; reach('FR', f.y + .5 * paw + .18 * hit, f.z + .08 * paw + .42 * hit, 1 * paw - .3 * hit); }
      else if (K.bite) { const hit = 1 - ss(.02, .28, u) + ss(.88, 1, u), back = bump(.55, .75, .86, .97, u), snap = 1 - ss(0, .12, u); body({ y: -.05 * back + .02 * hit, z: .2 * hit - .12 * back, pitch: .05 * back - .05 * hit, neck: .3 * hit - .12 * back, head: -.25 * hit + .15 * back + .1 * snap, wag: .15 * Math.sin(3 * w), tail: .2 }); for (const k in LEGS) stand(k, k[0] === 'H' ? .35 * hit : 0, 0); }
      else { const push = 1 - ss(0, .3, u) + ss(.8, 1, u), st = bump(.4, .5, .6, .72, u); body({ y: -.02 - .02 * push, z: .07 * push, pitch: .02 * push - .02 * st, neck: K.neck[0] + .1 * push - .05 * st, head: K.neck[1] - .1 * push, nod: .04 * Math.sin(3 * w), wag: K.swish * Math.sin(3 * w), tail: .15 }); const f = LEGS.FL.foot; for (const k in LEGS) stand(k, k[0] === 'H' ? .2 * push : 0, 0); reach('FL', f.y + .2 * st, f.z + .05 * st, .9 * st); }
    } else {   // the legs give way, the body rolls onto its side
      const s = Math.min(1, t / 1.05), buck = ss(0, .34, s), roll = ss(.2, .8, s) ** 1.3, set = bump(.8, .88, .92, 1, s), half = K.half || (K.half = Math.abs(BONES.armL[1]) * 1.35), H = R.chest.y; body({ y: -.2 * H * buck * (1 - roll * .6), pitch: .1 * buck * (1 - roll), flex: .1 * roll, neck: K.neck[0] - .25 * buck + .5 * roll, head: .2 * roll, wag: .2 * roll, tail: .1 });
      for (const k in LEGS) { const f = LEGS[k].foot, F = k[0] === 'F', L = k[1] === 'L'; reach(k, f.y + .16 * H * roll * (L ? 1 : .5), f.z + (F ? .28 : -.05) * roll * (L ? 1.1 : .4) * H, .5 * roll + .2 * buck); }
      G.setFromAxisAngle(Z, (Math.PI / 2) * (roll + .03 * set) * .985); g3.set(H * .55 * roll, half * roll + .01, 0); for (let i = 0; i < p.length; i++) { p[i].applyQuaternion(G).add(g3); q[i].premultiply(G); }
    }
    return { q, p };
  }
  // where a rider sits: a place fixed to the trunk (seat in metres), with the trunk's lean
  const seat = (clip, t, s) => { pose(clip, t); const v = new V3(...s).sub(R.hips).applyQuaternion(q[at.hips]).add(p[at.hips]), w = new V3(...s).sub(R.chest).applyQuaternion(q[at.chest]).add(p[at.chest]); return { p: v.lerp(w, .5), q: q[at.hips].clone().slerp(q[at.chest], .5) }; };
  return { names, clips, pose, seat, R };
}
