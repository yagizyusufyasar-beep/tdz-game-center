// Knight on the armoured horse: shield on the left arm, a long lance that is couched under the arm for the blow.
import { mount, drop } from './atli.js';
const M = await mount('savasati');
export const CLIPS = M.CLIPS;
const LANCE = [[0, -.27, .22, .42, .1, -.2, 1, .24, .28], [.1, -.27, .21, .41, .1, -.21, 1, .24, .27], [.45, -.32, .2, .18, .06, .02, 1, .08, .02], [.85, -.33, .22, .1, .05, .12, 1, .02, -.08], [1.2, -.33, .24, -.1, .08, -.05, 1, .0, -.32], [1.38, -.3, .23, .08, .09, -.13, 1, .12, -.1]];
export function animate(K) {
  const { V3, hold, wear, curve } = K, pole = { R: new V3(-1, -.7, -.7), L: new V3(1, -.8, -.4) };
  const shield = (R, y, z, a) => wear('L', 'shield', R.at(.33, y, z), new V3(1, .05, a), new V3(0, 1, 0), pole.L);
  return M.ride(K, (clip, t, R) => {
    if (clip === 'attack') { const [x, y, z, a, b, c, lean, tw] = curve(LANCE, t, CLIPS.attack.T); R.twist(lean, tw); shield(R, .2, .27, .8); hold('lance', R.at(x, y, z), new V3(a, b, c), { R: 0 }, pole); return; }
    const run = clip === 'run', s = Math.sin(R.w * (clip === 'walk' ? 2 : 1)); shield(R, .17 + .01 * s, run ? .3 : .2, run ? .55 : .3);
    hold('lance', R.at(-.34, .22 + .012 * s, run ? .3 : .2), new V3(-.06, run ? .72 + .04 * s : 1, run ? 1 : .14), { R: 0 }, pole);
  }, fallen);
}
export const fallen = (K, t) => { drop(K, 'lance', t, new K.V3(-.34, 2.1, .3), new K.V3(-.06, 1, .2), new K.V3(-2.05, .03, -.2), new K.V3(-.25, .02, 1)); drop(K, 'shield', t, new K.V3(.33, 2.05, .25), new K.V3(1, .05, .3), new K.V3(-1.15, .05, 1.1), new K.V3(0, 1, .05), new K.V3(0, 0, 1)); };
