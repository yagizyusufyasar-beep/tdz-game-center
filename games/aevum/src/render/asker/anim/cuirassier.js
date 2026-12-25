// Heavy horseman of the gunpowder age: a straight sword at the shoulder, a cut from high above down along the horse's right side.
import { mount, reins, drop } from './atli.js';
const M = await mount('at');
export const CLIPS = M.CLIPS;
const CUT = [[0, -.36, .3, .43, -.32, -.42, 1, .24, .3], [.12, -.44, .1, .26, -.5, -.95, .4, .26, .22], [.34, -.46, .06, .06, -.55, -.8, -.2, .16, .02], [.75, -.42, .3, .12, -.3, .8, .3, .02, -.06], [1.16, -.32, .74, -.02, .12, 1, -.55, -.1, -.34], [1.37, -.31, .72, .16, -.02, 1, .2, .06, -.08]];
export function animate(K) {
  const { V3, hold, curve } = K, pole = { R: new V3(-1, -.45, -.5) };
  return M.ride(K, (clip, t, R) => {
    if (clip === 'attack') { const [x, y, z, a, b, c, lean, tw] = curve(CUT, t, CLIPS.attack.T); R.twist(lean, tw); reins(K, R); hold('sword', R.at(x, y, z), new V3(a, b, c), { R: 0 }, pole); return; }
    const run = clip === 'run', s = Math.sin(R.w * (clip === 'walk' ? 2 : 1)); reins(K, R, .06, run ? .2 : .15, (run ? .48 : .38) + .02 * s);
    if (run) hold('sword', R.at(-.35, .3 + .015 * s, .36), new V3(-.1, .75 + .06 * s, 1), { R: 0 }, pole); else hold('sword', R.at(-.33, .16 + .01 * s, .24), new V3(-.12, 1, -.22), { R: 0 }, pole);
  }, fallen);
}
export const fallen = (K, t) => drop(K, 'sword', t, new K.V3(-.35, 2.1, .4), new K.V3(-.1, 1, .1), new K.V3(-2, .02, .55), new K.V3(-.6, .01, 1), new K.V3(-1, .1, 0));
