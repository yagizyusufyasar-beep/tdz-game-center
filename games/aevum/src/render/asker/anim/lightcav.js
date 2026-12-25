// Light horseman: the spear stands beside the shoulder on the move and drives down past the horse's neck.
import { mount, reins, drop } from './atli.js';
const M = await mount('at');
export const CLIPS = M.CLIPS;
// time (0 = the hit), grip xyz from the hips, spear direction, lean, twist
const STAB = [[0, -.25, .36, .5, -.02, -.34, 1, .2, .34], [.1, -.25, .34, .5, -.02, -.36, 1, .21, .33], [.42, -.38, .3, .2, -.05, -.02, 1, .05, .02], [.8, -.4, .36, .12, -.05, .16, 1, 0, -.1], [1.2, -.37, .52, -.12, .02, -.12, 1, -.08, -.4], [1.38, -.33, .52, .04, .02, -.22, 1, .05, -.18]];
export function animate(K) {
  const { V3, hold, curve } = K, pole = { R: new V3(-1, -.5, -.6) };
  return M.ride(K, (clip, t, R) => {
    if (clip === 'attack') { const [x, y, z, a, b, c, lean, tw] = curve(STAB, t, CLIPS.attack.T); R.twist(lean, tw); reins(K, R); hold('spear', R.at(x, y, z), new V3(a, b, c), { R: 0 }, pole); return; }
    if (clip === 'die') { const a = R.at(-.36, .3, .22); reins(K, R); hold('spear', a, new V3(-.1, 1, .35), { R: 0 }, pole); return; }
    const run = clip === 'run', s = Math.sin(R.w * (clip === 'walk' ? 2 : 1)); reins(K, R, .06, run ? .2 : .15, (run ? .48 : .38) + .02 * s);
    hold('spear', R.at(-.36, .28 + .012 * s, run ? .3 : .22), new V3(-.12, 1, run ? .62 + .05 * s : .16 + .02 * s), { R: 0 }, pole);
  }, fallen);
}
export const fallen = (K, t) => drop(K, 'spear', t, new K.V3(-.36, 2.2, .35), new K.V3(-.1, 1, .35), new K.V3(-1.9, .03, .7), new K.V3(.35, .02, 1));
