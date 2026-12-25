// The healer leans on a tall staff, walks with it and casts by swinging its head forward; time 0 of the cast = the bolt leaves.
import { RUN, stand, PI2, soldierRun } from './ortak.js';
export const CLIPS = {
  idle: { T: 13.2, n: 96 }, ready: { T: 3, n: 40 }, walk: { T: .54, n: 40, stride: 2.86 },
  attack: { T: 2, n: 60 }, die: { T: 1.6, n: 44, once: true },
};
// time, hips down/forward, turn, lean, staff grip xyz, staff direction xyz, free hand xyz
const CAST = [
  [0, .13, .1, .3, .2, -.12, 1.36, .5, .05, .62, 1, .4, 1.3, .42],
  [.14, .135, .11, .3, .22, -.12, 1.34, .51, .05, .58, 1, .42, 1.3, .4],
  [.5, .1, .04, .1, .08, -.22, 1.2, .38, .02, 1, .5, .34, 1.12, .3],
  [.95, .06, 0, -.05, .02, -.3, 1.12, .3, -.02, 1, .1, .28, 1.06, .28],
  [1.45, .08, -.05, -.34, -.06, -.27, 1.42, .12, -.05, 1, -.28, .3, 1.42, .34],
  [1.78, .1, -.05, -.38, -.09, -.24, 1.5, .1, -.05, 1, -.36, .36, 1.5, .36],
];
export function animate(K) {
  const { B, V3, hold, put, reach, curve, ss, hipsAt, sync, plant, inChest, chestDir } = K, v = (x, y, z) => new V3(x, y, z);
  const EL = { R: v(-1, -.8, -.6), L: v(1, -.9, -.5) };
  const free = (x, y, z, d = v(-.2, .5, 1)) => reach('L', v(x, y, z), EL.L, d);
  function fall(t) {
    const [y, z, pitch, fold, chin, knee] = curve([[0, -.05, 0, .04, .05, 0, .1], [.2, -.16, .02, .12, .3, .25, .6], [.45, -.5, .02, .1, .5, .4, 1.5], [.62, -.56, .04, .14, .42, .3, 1.62], [.9, -.62, .2, .75, .25, .1, 1.5], [1.15, -.85, .3, 1.42, .05, -.12, .5], [1.28, -.84, .31, 1.38, .08, -.06, .42], [1.6, -.855, .31, 1.43, .04, -.1, .3]], t), low = ss(.6, 1.12, t);
    hipsAt(.02, y, z); B.hips.rotation.set(pitch, .1, .1 * low); B.spine.rotation.x = fold * .5; B.chest.rotation.x = fold * .5; B.head.rotation.set(chin, .55 * low, 0); sync();
    const kn = ss(.1, .45, t); for (const [k, s] of [['L', 1], ['R', -1]]) { if (t < .12) { plant(k, s * .12, .001, s * .05, 0, .2); continue; } B['thigh' + k].rotation.set(-.08 * kn * (1 - low) - pitch * (1 - low) - .1 * low, 0, s * .08); B['shin' + k].rotation.x = knee; B['foot' + k].rotation.x = .9 * kn; }
    sync(); const g = 1 - ss(.35, .75, t); B.armL.rotation.set(-.4 - .9 * low, 0, .3 + .5 * low); B.foreL.rotation.x = -.9 + .3 * low; B.armR.rotation.set(-.4 - 1.5 * low, 0, -.3 - .4 * low); B.foreR.rotation.x = -.6; sync();
    if (g > .02) hold('staff', v(-.34, 1.1 + y * .55, .28), v(-.05 - .2 * (1 - g), 1, .1 + .3 * (1 - g)), { R: 0 }, EL);
    const u = ss(.45, 1.02, t); if (g <= .02 || u > 0) put('staff', v(-.34 - .25 * u, (1.1 + y * .55) * (1 - u * u) + .03, .28 + .35 * u), v(-.05 - .4 * u, 1 - u, .1 + .95 * u));
  }
  return (clip, t) => {
    const T = CLIPS[clip].T, w = PI2 * t / T;
    if (clip === 'attack' || clip === 'ready') {
      const r = curve(CAST, clip === 'attack' ? t : .95, 2), b = clip === 'ready' ? Math.sin(w) : 0, [down, z, yaw, lean, x, y, f, a, c, d, l, m, n] = r;
      hipsAt(.01 + .012 * b, -down, z); B.hips.rotation.set(lean * .3, yaw * .5, 0); B.spine.rotation.set(lean * .4, yaw * .3, 0); B.chest.rotation.set(lean * .3 + .014 * b, yaw * .3, 0); B.head.rotation.set(-lean * .6, -yaw * .8, 0); K.posture(); sync();
      plant('L', .13, .001, .2, 0, .1); plant('R', -.15, .001, -.16, 0, .5); sync();
      free(l, m + .02 * b, n); hold('staff', v(x, y + .012 * b, f), v(a, c, d), { R: 0 }, EL);
    } else if (clip === 'walk') {
      soldierRun(K, t / T, .1, { ...RUN, stride: CLIPS.walk.stride, lean: .13, twist: .08, drop: .1, bob: .028, wide: .066 }, (drive, follow) => {
        const lag = Math.cos(2 * w + .3); hold('staff', inChest(-.32, 1.1 + .02 * lag + .03 * drive, .2 + .1 * drive), chestDir(-.05, 1, .5 + .1 * follow + .04 * lag), { R: 0 }, EL);
      });
    } else if (clip === 'idle') {
      const look = ss(1.2, 2.6, t) - ss(4, 5.4, t), up = ss(7, 8.4, t) - ss(10, 11.6, t);
      stand(K, t, T, { feet: [[.115, .05, .2], [-.13, -.05, .4]], yaw: -.08, lean: .03, sway: .022, hips: [0, -.03, 0] }); B.head.rotation.y += .55 * look - .3 * up; B.head.rotation.x -= .16 * up; sync();
      free(.27, 1.02 + .3 * up, .2 + .14 * up, v(-.5, .3, 1)); hold('staff', v(-.33, 1.16 + .03 * up, .27), v(-.02 + .015 * Math.sin(w), 1, .03 + .1 * up), { R: 0 }, EL);
    } else fall(t);
  };
}
