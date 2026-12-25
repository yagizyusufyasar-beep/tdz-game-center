// Long sword and kite shield. Set the feet wide and let the weight of the blade finish the cut.
import { PI2, RUN, stand, soldierRun, rearFoot } from './ortak.js';

export const CLIPS = {
  idle: { T: 15, n: 96 }, ready: { T: 2.88, n: 40 },
  walk: { T: .57, stride: 2.88, n: 40 }, attack: { T: 1.6, n: 40 },
  die: { T: 1.68, n: 40, once: true }
};

export function animate(K) {
  const { B, V3, curve, ss, hipsAt, sync, plant, hold, wear, put, inChest, chestDir } = K;
  const poles = { R: new V3(-.82, -1, -.58), L: new V3(.86, -1, -.68) };
  function kite(x, y, z, out) {
    wear('L', 'shield', inChest(x, y, z), chestDir(out, .07, 1), chestDir(0, 1, 0), poles.L);
  }
  // Hips advance, drop, turn | lean, wind, bank | fist, blade axis | kite grip, opening.
  const brace = [0, -.088, -.22, .14, -.07, 0,  -.37, 1.32, .34, -.11, .87, .57,  .235, 1.19, .413, .45];
  const chop = [
    [0, .135, -.143, .27, .31, .34, -.10,  -.30, 1.39, .477, .20, -.18, 1,  .4, 1.13, .18, 1.5],
    [.12, .138, -.161, .33, .39, .4, -.155,  -.205, 1.24, .435, .46, -.57, .91,  .43, 1.11, .15, 1.8],
    [.27, .098, -.148, .23, .35, .31, -.13,  -.24, 1.17, .37, .38, -.59, .9,  .42, 1.11, .19, 1.5],
    [.51, -.012, -.113, -.06, .23, .06, .005,  -.405, 1.11, .255, -.22, .05, 1,  .31, 1.15, .365, .8],
    [.76, ...brace],
    [.98, -.045, -.093, -.26, .13, -.14, .04,  -.38, 1.365, .31, -.16, 1, .29,  .19, 1.24, .4, .45],
    [1.22, -.09, -.11, -.33, .044, -.245, .09,  -.41, 1.63, .19, -.32, .83, -.59,  .185, 1.28, .41, .59],
    [1.37, -.026, -.088, -.091, .005, -.32, .1,  -.4, 1.78, .175, -.39, .53, -.89,  .24, 1.29, .36, .69],
    [1.48, .078, -.096, .16, .118, -.066, .03,  -.412, 1.77, .315, -.5, 1, .08,  .33, 1.21, .29, .99],
    [1.553, .11, -.127, .236, .24, .2, -.055,  -.36, 1.57, .458, -.24, .56, 1,  .38, 1.16, .21, 1.38]
  ];
  function fight([z, drop, turn, lean, twist, bank, x, h, f, dx, dy, dz, ...shield]) {
    hipsAt(.34 * z, drop, z);
    B.hips.rotation.set(.3 * lean, turn, .2 * bank);
    B.spine.rotation.set(.4 * lean, twist * .55, bank * .45);
    B.chest.rotation.set(.3 * lean, twist * .45, bank * .35);
    B.head.rotation.set(-.76 * lean, -.86 * (turn + twist), -.74 * bank);
    K.posture();
    sync();
    plant('L', .198, .001, .24, 0, .18);
    rearFoot(K, -.196, -.245, .45 * ss(.01, .14, z), .56, .12, .001);
    sync();
    kite(...shield);
    hold('sword', inChest(x, h, f), new V3(dx, dy, dz), { R: 0 }, poles, .64);
  }

  function fall(t) {
    t = Math.min(t, 1.59);
    // Give at the waist, hit the knees, pause on the greaves and pitch onto the breastplate.
    const [y, z, pitch, slump, chin, thigh, knee, toe, spread, elbow] = curve([
      [0, -.085, 0, .05, .08, -.08, -.37, .74, 0, .23, -.89],
      [.17, -.153, .035, .19, .36, .31, -.6, 1.1, .26, .54, -.78],
      [.31, -.26, .081, .24, .39, .37, -.65, 1.53, .53, .89, -.52],
      [.55, -.47, .149, .31, .34, .44, -.41, 1.67, .94, .73, -.35],
      [.67, -.451, .147, .25, .28, .24, -.32, 1.67, 1, .51, -.32],
      [.91, -.47, .17, .44, .28, .19, -.49, 1.69, 1.12, .38, -.22],
      [1.13, -.544, .38, .82, .22, -.15, -.31, 1.12, 1.12, .53, -.21],
      [1.32, -.804, .569, 1.47, .10, -.19, -.08, .33, 1.03, 1.11, -.2],
      [1.41, -.769, .59, 1.45, .056, -.17, -.09, .51, .94, 1.17, -.29],
      [1.59, -.81, .608, 1.497, .08, -.135, -.037, .24, 1.11, 1.19, -.08],
      [1.68, -.81, .608, 1.497, .08, -.135, -.037, .24, 1.11, 1.19, -.08]
    ], t);
    const down = ss(.4, 1.29, t), open = ss(.065, .33, t);
    const support = curve([[0, 0], [.33, 0], [.57, -.008], [.77, -.028], [.94, .001],
      [1.1, .06], [1.22, .097], [1.35, .056], [1.59, .031], [1.68, .031]], t)[0];
    const prone = ss(1.115, 1.341, t);
    // The skirt of the coat sits ahead of the thighs on the ground.
    hipsAt(0, y + support + .01 + .079 * prone, z);
    B.hips.rotation.x = pitch;
    B.spine.rotation.x = slump + .105 * ss(1.32, 1.59, t) + .203 * prone;
    B.head.rotation.set(chin, -.95 * down, 0);
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      B['thigh' + k].rotation.set(thigh - s * .21 * (1 - open), 0, s * (.14 + .054 * down));
      B['shin' + k].rotation.x = knee + .21 * (ss(.32, .401, t) - ss(.401, .545, t)) - .137 * ss(.335, .74, t) - .058 * down - .162 * prone;
      B['foot' + k].rotation.x = toe - .48 * down;
      if (t < .5) {
        const bones = [B['thigh' + k], B['shin' + k], B['foot' + k]];
        const folded = bones.map(o => o.quaternion.clone());
        const heel = .5 * ss(0, .43, t);
        plant(k, .183 * s, .001 + .12 * Math.sin(heel) + .05 * ss(.15, .37, t), s > 0 ? -.08 : -.22, heel, .18);
        bones.forEach((o, i) => o.quaternion.slerp(folded[i], ss(.3, .5, t)));
      }
      B['arm' + k].rotation.set(-.72 * (1 - down) + .04 * down, s > 0 ? -.15 * ss(1.27,1.58,t) : 0, s * spread * (s > 0 ? .48 + .33 * down : 1.18));
      B['fore' + k].rotation.x = elbow + .075 * ss(1.31, 1.58, t);
    }
    // Roll the support from toes to greaves, then onto the breastplate.
    // Translate the complete pose after the blend so the ankles follow the knees.
    B.hips.position.y -= curve([[0,0],[.168,0],[.252,.021],[.307,.037],[.354,.009],[.38,0],
      [.406,.013],[.463,.073],[.52,.03],[.58,.003],[.65,.012],[.76,.006],
      [.98,.008],[1.17,.019],[1.28,.011],[1.41,.021],[1.59,.002]], t)[0];
    sync();
    const sword = inChest(-.41, 1.27, .27), shield = inChest(.36, 1.19, .33);
    const drop = ss(.12, .63, t), tilt = ss(.13, .69, t);
    if (open < 1) {
      const joints = ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'];
      const limp = joints.map(k => B[k].quaternion.clone());
      hold('sword', sword, new V3(-.28, .52, 1), { R: 0 }, poles);
      wear('L', 'shield', shield, new V3(.6, 0, 1), new V3(0, 1, 0), poles.L);
      joints.forEach((k, i) => B[k].quaternion.slerp(limp[i], open));
    }
    put('sword', sword.lerp(new V3(-1.042, .03, .34), drop), new V3(-.28 + .34 * drop, .52 * (1 - drop) - .031 * drop, 1), new V3(drop, 1 - drop, 0));
    shield.lerp(new V3(.98, -.03, .36), tilt);
    shield.z += .19 * Math.sin(tilt * Math.PI);
    shield.y += .304 * tilt * (1 - tilt); // clear the lower corner as the kite turns over
    put('shield', shield, new V3(.6 * (1 - tilt), tilt, 1 - tilt), new V3(0, 1 - tilt, -tilt));
  }

  return (clip, t) => {
    const p = t / CLIPS[clip].T, w = PI2 * p, b = Math.sin(w);
    if (clip === 'attack') fight(curve(chop, t, CLIPS.attack.T));
    else if (clip === 'ready') {
      const r = brace.slice();
      r[0] += .024 * b; r[1] -= .011 * b; r[3] += .022 * Math.sin(w - .24);
      r[7] += .02 * Math.cos(w - .42); r[11] += .095 * Math.sin(w - .48); r[13] -= .014 * b;
      fight(r);
    } else if (clip === 'walk') {
      soldierRun(K, p, .12, { ...RUN, stride: CLIPS.walk.stride, drop: .112, bob: .026,
        lean: .158, twist: .068, wide: .088 }, (drive, follow) => {
        // Short arm swing in plate, the heavy gear settles after both footfalls.
        const lag = Math.cos(2 * w - .15);
        kite(.297, 1.19 + .016 * lag - .012 * follow, .353 - .036 * follow, .79);
        hold('sword', inChest(-.349, 1.188 + .024 * drive + .016 * lag, .241 + .066 * drive),
          chestDir(-.085, .665 + .108 * follow + .057 * lag, 1), { R: 0 }, { R: new V3(-.54, -1, -.92) }, .41);
      });
    } else if (clip === 'idle') {
      // Rest the point on the ground. Test the weight of the shield and look past the rim.
      const lift = ss(3.8, 5.16, t) - ss(6.94, 8.31, t);
      const look = ss(4.24, 5.6, t) - ss(6.35, 7.83, t);
      const bow = ss(10, 11.97, t) - ss(12.28, 14.11, t);
      stand(K, t, CLIPS.idle.T, { feet: [[.2, .063, .28], [-.197, -.096, .38]],
        hips: [-.014 - .018 * lift, -.06 - .014 * lift, .013 * bow], lean: .053 + .048 * bow, sway: .026 });
      B.head.rotation.set(.26 * bow - .135 * look, .54 * look - .2 * bow, -.077 * lift);
      sync();
      kite(.353 - .137 * lift, 1.017 + .252 * lift + .025 * b, .205 + .187 * lift, 1.28 - .82 * lift);
      hold('sword', new V3(-.36, .912, .146), new V3(.012, -1, .145), { R: 0 }, poles);
    } else fall(t);
  };
}
