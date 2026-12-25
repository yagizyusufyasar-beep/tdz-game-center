// How the war machines and the cart move: rigid pieces only. Everything in metres of a 1.8 m figure, baked by suru.js. Time 0 of "attack" = the shot or the blow.
import * as THREE from 'three';
const PI2 = Math.PI * 2, V3 = THREE.Vector3, Q4 = THREE.Quaternion, ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// turns: full turns of the biggest wheel in one walk cycle; T of attack = the unit's rate of fire
export const MACHINES = { kocbasi: { T: 3, turns: 1, bump: .012 }, mancinik: { T: 5, turns: 3, bump: .01 }, top: { T: 5.5, turns: 1, bump: .008 }, obus: { T: 6, turns: 1, bump: .007 }, araba: { turns: 1, bump: .014 } };
export function makine(kind, BONES) {
  const K = MACHINES[kind], names = Object.keys(BONES), R = Object.fromEntries(names.map(n => [n, new V3(...BONES[n].slice(1))])), wheels = names.filter(n => n[0] === 'w'), big = Math.max(...wheels.map(n => R[n].y)), stride = PI2 * big * K.turns, at = Object.fromEntries(names.map((n, i) => [n, i]));
  const clips = { idle: { T: 2, n: 2 }, walk: { T: 1.4, n: K.turns > 1 ? 72 : 32, stride }, die: { T: 1.3, n: 30, once: true } }; if (K.T) clips.attack = { T: K.T, n: 90 };
  const q = names.map(() => new Q4()), p = names.map(() => new V3()), e = new THREE.Euler();
  function set({ pitch = 0, roll = 0, y = 0, z = 0, turn = () => 0, arm = 0, log = 0, kick = 0 }) {   // the frame leans about the ground under its middle
    q[0].setFromEuler(e.set(pitch, 0, roll)); p[0].set(0, y, z);
    for (const n of names.slice(1)) { const i = at[n], v = R[n].clone(); if (n === 'log') v.z += log; if (n === 'barrel') v.z -= kick; p[i].copy(v.applyQuaternion(q[0]).add(p[0])); q[i].copy(q[0]); if (n[0] === 'w') { p[i].y = Math.max(R[n].y, p[i].y * .3 + R[n].y * .7); q[i].multiply(new Q4().setFromEuler(e.set(turn(n), 0, 0))); } if (n === 'arm' || n === 'barrel') q[i].multiply(new Q4().setFromEuler(e.set(arm, 0, 0))); }
  }
  const STOP = .68;   // the throwing arm's way from its rest up to the crossbar
  function pose(clip, t) {
    const C = clips[clip], u = t / C.T, w = PI2 * u;
    if (clip === 'walk') { const j = Math.sin(3 * w) * .6 + Math.sin(5 * w + 1) * .4; set({ y: K.bump * Math.abs(j), pitch: .012 * Math.sin(2 * w + .5), roll: .014 * Math.sin(w) + .006 * j, turn: (n) => PI2 * u * Math.round(K.turns * big / R[n].y), log: .05 * Math.sin(2 * w), arm: kind === 'mancinik' ? .012 * Math.max(0, j) : 0 }); }
    else if (clip === 'attack' && kind === 'kocbasi') { const back = ss(.5, 2.6, t), go = ss(2.72, 3, t) ** 1.6, dec = Math.exp(-2.2 * t), log = t < 2.6 ? .62 * (dec * Math.cos(5.2 * t)) * (1 - back) - .6 * back : -.6 + 1.22 * go, j = Math.exp(-9 * t) * Math.sin(38 * t); set({ log, z: -.06 * Math.exp(-6 * t) * ss(0, .05, t) + .03 * go * (t > 2.7 ? 1 : 0), pitch: -.02 * j + .012 * back - .02 * go, roll: .008 * j }); }
    else if (clip === 'attack' && kind === 'mancinik') { const up = t < .5 ? 1 : 1 - ss(.7, 3.9, t), go = ss(4.8, 5, t) ** 1.5, ring = Math.exp(-6 * t) * Math.sin(30 * t), a = Math.min(1, Math.max(up, go)); set({ arm: STOP * a - .07 * ring, pitch: .045 * Math.exp(-5 * t) * Math.cos(16 * t) * ss(0, .03, t) - .012 * ss(4.4, 4.8, t) * (1 - go), z: .05 * Math.exp(-5 * t) * Math.sin(9 * t), y: 0 }); }
    else if (clip === 'attack') { const big2 = kind === 'top', back = (big2 ? .55 : .34) * ss(0, .16, t) * (1 - ss(.9, 2.7, t)), kick = (big2 ? .12 : .42) * ss(0, .09, t) * (1 - ss(.25, big2 ? .6 : 1.3, t)), jump = Math.exp(-6 * t) * Math.sin(13 * t); set({ z: -back, kick, pitch: -.05 * jump, y: .02 * Math.max(0, jump), turn: () => -back / big, arm: -.05 * jump }); }
    else if (clip === 'die') { const s = ss(0, .75, t), b = Math.exp(-7 * Math.max(0, t - .62)) * Math.sin(20 * Math.max(0, t - .62)); set({ y: -big * .8 * s + .03 * b, pitch: .09 * s, roll: -.2 * s + .03 * b, arm: kind === 'mancinik' ? .3 * Math.sin(Math.PI * Math.min(1, t / .75)) : -.12 * s, log: .5 * s });
      wheels.forEach((n, k) => { const i = at[n], o = Math.sign(R[n].x), f = ss(.05 * k, .6 + .08 * k, t); p[i].set(R[n].x + o * big * 1.5 * f, R[n].y * (1 - f) + .06 * f, R[n].z + (k % 2 ? .2 : -.12) * f); q[i].setFromEuler(e.set(0, 0, o * -1.45 * f)); }); }
    else set({});
    return { q, p };
  }
  return { names, clips, pose, R };
}
