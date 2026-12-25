// Short blade behind a high bronze shield. Catch the opponent on the boss, then stab underneath.
import { PI2, RUN, stand, soldierRun, rearFoot } from './ortak.js';

export const CLIPS = {
  idle: { T: 12.8, n: 96 }, ready: { T: 2.25, n: 36 },
  walk: { T: .55, n: 40, stride: 3.01 }, attack: { T: 1.4, n: 40 },
  die: { T: 1.36, n: 40, once: true }
};

export function animate(K) {
  const { B, V3, curve, ss, hipsAt, plant, sync, inChest, chestDir, hold, wear, put } = K;
  const elbow = { R: new V3(-.84, -.75, -.52), L: new V3(.7, -.9, -.5) };
  const feet = [[.14, .255, .1], [-.15, -.21, .46]];
  function guard(x, y, z, a) {
    wear('L', 'shield', inChest(x, y, z), chestDir(Math.sin(a), 0, Math.cos(a)), chestDir(0, 1, 0), elbow.L);
  }
  function blade(x, y, z, dx, dy, dz) {
    hold('sword', inChest(x, y, z), new V3(dx, dy, dz), { R: 0 }, elbow);
  }

  // Hips yaw, drop, advance | trunk yaw, lean | sword grip in chest space, world aim | shield.
  const poised = [-.21, -.074, 0, -.08, .11,  -.36, 1.13, .21, -.035, .46, 1,  .25, 1.23, .38, .38];
  const stab = [
    [0, .25, -.144, .17, .32, .24,  -.34, 1.32, .45, .05, -.08, 1,  .36, 1.27, .26, .66],
    [.068, .25, -.16, .18, .31, .26,  -.33, 1.30, .44, .06, -.10, 1,  .364, 1.26, .265, .7],
    [.23, -.04, -.119, .077, .04, .2,  -.34, 1.16, .105, .08, .04, 1,  .26, 1.23, .4, .5],
    [.49, ...poised],
    [.76, -.23, -.066, -.025, -.09, .095,  -.36, 1.12, .22, -.01, .55, 1,  .24, 1.2, .35, .4],
    [.94, -.27, -.102, .025, -.1, .17,  -.38, 1.11, .11, -.08, .27, 1,  .26, 1.29, .45, .46],
    [1.045, -.27, -.126, .08, -.16, .19,  -.39, 1.18, .055, -.18, .14, 1,  .28, 1.34, .51, .52],
    [1.19, -.22, -.134, -.015, -.16, .11,  -.38, 1.21, .065, -.15, .1, 1,  .26, 1.31, .4, .58],
    [1.30, .075, -.114, .089, -.02, .16,  -.34, 1.26, .169, .04, 0, 1,  .29, 1.3, .335, .63]
  ];
  function fight([yaw, y, z, wind, lean, x, h, f, dx, dy, dz, ...shield]) {
    hipsAt(.28 * z, y, z);
    B.hips.rotation.set(.28 * lean, yaw, 0);
    B.spine.rotation.set(.4 * lean, wind * .6, -.16 * wind);
    B.chest.rotation.set(.32 * lean, wind * .4, 0);
    B.head.rotation.set(-lean * .82, -.9 * (yaw + wind), .15 * wind);
    K.posture();
    sync();
    plant('L', feet[0][0], .001, feet[0][1], 0, feet[0][2]);
    rearFoot(K, feet[1][0], feet[1][1], .58 * ss(.03, .18, z), feet[1][2], .10, .001);
    sync();
    guard(...shield);
    blade(x, h, f, dx, dy, dz);
  }

  // Buckle, land seated, then the shoulders hit with one knee still up.
  function fall(t) {
    t = Math.min(t, 1.26);
    const [y, z, pitch, fold, chin, l, lk, r, rk, spread] = curve([
      [0, -.08, 0, .02, .08, -.04, .25, .47, .26, .61, .22],
      [.16, -.14, -.09, -.28, -.1, -.27, .61, .76, .43, .97, .33],
      [.34, -.34, -.18, -.43, .26, .3, .99, 1.26, .84, 1.29, .76],
      [.57, -.81, -.39, -.69, .52, .37, .77, 1.22, 1.33, 2.14, 1.09],
      [.66, -.78, -.43, -.85, .41, .23, .69, .95, 1.19, 1.85, 1.17],
      [.91, -.824, -.47, -1.55, -.014, -.04, .12, .26, .97, 1.8, 1.33],
      [1.01, -.817, -.47, -1.49, .04, .15, .23, .29, .91, 1.61, 1.35],
      [1.26, -.833, -.47, -1.54, -.012, .02, .12, .26, .72, 1.32, 1.25],
      [1.36, -.833, -.47, -1.54, -.012, .02, .12, .26, .72, 1.32, 1.25]
    ], t);
    const loose = ss(.09, .59, t);
    // The rear skirt takes the first contact as the pelvis rolls back.
    const seat = .04 * (ss(.49, .61, t) - ss(.77, .92, t));
    hipsAt(-.05 * loose, y + seat + .044 * ss(.73, .9, t), z);
    B.hips.rotation.set(pitch, -.18 * (1 - ss(.05, .26, t)), 0);
    B.spine.rotation.x = fold;
    B.head.rotation.set(chin + .21 * loose, -1.13 * loose, 0);
    for (const [k, s, hip, knee] of [['L', 1, l, lk], ['R', -1, r, rk]]) {
      B['thigh' + k].rotation.set(-hip, s * loose * .12, s * .14);
      B['shin' + k].rotation.x = knee;
      B['foot' + k].rotation.x = .32 * loose;
      // Land on the heels as the knees unfold. Rotate each bent leg as a unit around its hip.
      const leg = B['thigh' + k], ankle = K.at(B['foot' + k]), pivot = K.at(leg);
      const a = ankle.sub(pivot), height = .149 - pivot.y;
      const heel = Math.asin(Math.max(-1, Math.min(1, height / Math.hypot(a.y, a.z))));
      leg.rotation.x += (Math.atan2(a.y, a.z) - heel) * ss(.16, .33, t);
      if (t < .35) {
        const bones = [leg, B['shin' + k], B['foot' + k]];
        const folded = bones.map(o => o.quaternion.clone());
        plant(k, s * .15, .001 + .059 * ss(.21, .31, t), s > 0 ? .245 : -.185, 0, .19);
        bones.forEach((o, i) => o.quaternion.slerp(folded[i], ss(.25, .35, t)));
      }
      B['arm' + k].rotation.set(-.74 + .8 * loose, .34 * s * ss(.64, .92, t), s * spread * (s > 0 ? .61 : .953));
      B['fore' + k].rotation.x = -1.15 + .98 * loose;
    }
    sync();
    // The first recoil opens the fingers. Blend from the grips to free arms.
    const letGo = ss(.005, .17, t);
    if (letGo < 1) {
      const joints = ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'];
      const free = joints.map(k => B[k].quaternion.clone());
      hold('sword', new V3(-.4, 1.13, .22 - .09 * letGo), new V3(.07, .34, 1), { R: 0 }, elbow);
      wear('L', 'shield', new V3(.21, 1.12, .38 - .13 * letGo), new V3(.21, 0, 1), new V3(0, 1, 0), elbow.L);
      joints.forEach((k, i) => B[k].quaternion.slerp(free[i], letGo));
    }
    const d = ss(.045, .59, t), b = ss(.07, .65, t);
    put('sword', new V3(-.4 - .43 * d, 1.13 - 1.1 * d, .22 - .46 * d),
      new V3(.07 - .6 * d, .34 * (1 - d) - .043 * d, 1), new V3(-d, 1 - d, 0));
    put('shield', new V3(.21 + .66 * ss(.047, .51, t), 1.12 - 1.15 * b, .38 + .15 * Math.sin(b * Math.PI) - .49 * b),
      new V3(.21 * (1 - b), b, 1 - b), new V3(0, 1 - b, -b));
  }

  return (clip, t) => {
    const p = t / CLIPS[clip].T, w = PI2 * p, beat = Math.sin(w);
    if (clip === 'attack') fight(curve(stab, t, CLIPS.attack.T));
    else if (clip === 'ready') {
      const r = poised.slice();
      r[0] += .042 * beat; r[1] -= .011 * Math.cos(w); r[2] += .027 * Math.cos(w);
      r[4] += .015 * Math.cos(w - .31);
      r[6] += .019 * beat; r[9] += .095 * Math.sin(w - .62); r[12] -= .024 * beat;
      fight(r);
    } else if (clip === 'walk') {
      soldierRun(K, p, .10, { ...RUN, stride: CLIPS.walk.stride, lean: .15, twist: .092, drop: .101, bob: .032, wide: .072 }, (drive, follow) => {
        // Let the lighter blade swing up beside the coat while the shield stays high.
        const lag = Math.cos(2 * w + .24);
        guard(.26, 1.205 + .017 * lag - .02 * follow, .369 - .052 * follow, .51 + .054 * follow);
        hold('sword', inChest(-.332, 1.11 + .044 * drive + .012 * lag, .16 + .136 * drive),
          chestDir(-.033, .65 + .27 * follow + .064 * lag, 1), { R: 0 }, { R: new V3(-.47, -.87, -1) });
      });
    } else if (clip === 'idle') {
      // Lower the shield to glance over the rim, lift the edge of the sword to inspect it.
      const scan = ss(1, 2.7, t) - ss(3.55, 5.1, t);
      const check = ss(6.4, 7.95, t) - ss(9.1, 10.3, t);
      stand(K, t, CLIPS.idle.T, { feet: [[.13, .075, .18], [-.145, -.06, .45]], yaw: -.14 - .086 * check,
        hips: [.015 * scan, -.032 - .009 * check, .014 * check], lean: .018 + .056 * check, sway: .033 });
      B.head.rotation.y += .54 * scan - .43 * check;
      B.head.rotation.x += .33 * check;
      sync();
      guard(.31 - .06 * scan, 1.01 + .026 * beat + .085 * scan, .20 + .06 * scan, .95 - .45 * scan);
      blade(-.32 + .105 * check, .98 + .33 * check, .14 + .234 * check, -.16 + .53 * check, -.77 + 1.73 * check + .05 * beat, 1 - .47 * check);
    } else fall(t);
  };
}
