// Drops onto the right knee and lets the breathing settle before breaking the shot.
import { RUN, soldierRun, PI2, stand } from './ortak.js';
import { firearm } from './rifleman.js';
export const CLIPS = {
  idle: { T: 14.8, n: 96 }, ready: { T: 2.96, n: 40 },
  walk: { T: .557, stride: 2.98, n: 40 }, attack: { T: 3.2, n: 96 }, die: { T: 1.57, once: true, n: 40 }
};
export function animate(K) {
  const { B, V3, curve, ss, hipsAt, plant, hold, reach, sync, inChest, chestDir, at, put } = K;
  const { look, mount, poles, stock } = firearm(K, 'rifle', .078);
  // Barrel rise, small correction across the target, spine, eye relief, bolt lift and travel.
  const cycle = [
    [0, .003, 0, .237, 0, 0, 0],
    [.096, .109, -.015, .081, .12, 0, 0],
    [.28, .054, -.024, .135, .27, 0, 0],
    [.51, -.027, -.048, .118, .9, .18, 0],
    [.68, -.04, -.058, .096, 1, .98, .002],
    [.875, -.029, -.066, .066, 1, 1, .172],
    [.99, -.02, -.064, .065, .98, 1, .174],
    [1.245, -.058, -.041, .112, .93, 1, .008],
    [1.395, -.068, -.028, .142, .76, .12, 0],
    [1.61, -.041, -.019, .186, .53, 0, 0],
    [1.96, .013, .018, .215, .16, 0, 0],
    [2.36, .008, .009, .224, .025, 0, 0],
    [2.87, .002, -.001, .237, 0, 0, 0]
  ];
  function kneel([pitch, yaw, lean, away, bolt, pull], shift) {
    hipsAt(-.031 + .23 * shift, -.511 - .18 * shift, -.026 + shift);
    B.hips.rotation.set(.026, -.35, 0);
    B.spine.rotation.set(.68 * lean, -.341 + yaw, .07 - .06 * away);
    B.chest.rotation.set(.32 * lean, -.337, .109 - .08 * away);
    K.posture();
    sync();
    plant('L', .139, .001, .446, 0, .11);
    plant('R', -.14, .129, -.641, 1.29, -.05);
    look(-.083 + .062 * away, yaw, .114 - .063 * away);
    mount(pitch, yaw, .249, bolt, pull);
  }
  // He rocks back off the kneeling leg. The heel swings out, leaving the other knee up.
  function fall(t) {
    const [height, back, lean, legX, legZ, kick, chin] = curve([
      [0, -.512, -.026, .24, -.14, -.641, 0, -.09],
      [.18, -.446, -.079, -.08, -.14, -.641, 0, -.22],
      [.46, -.632, -.222, -.42, -.53, -.277, .06, .18],
      [.72, -.813, -.314, -.69, -.598, .075, .138, .28],
      [.87, -.774, -.34, -.937, -.51, .194, .143, .36],
      [1.13, -.804, -.362, -1.375, -.354, .415, .051, .02],
      [1.24, -.794, -.362, -1.272, -.352, .461, 0, .125],
      [1.44, -.805, -.362, -1.373, -.351, .478, 0, .005],
      [1.57, -.805, -.362, -1.373, -.351, .478, 0, .005]
    ], t);
    const tilt = ss(0, .83, t), limp = ss(.49, 1.17, t);
    hipsAt(-.031 + .065 * tilt, height, back);
    B.hips.rotation.set(lean, -.35 * (1 - tilt), -.04 * tilt);
    B.chest.rotation.y = -.61 * (1 - tilt);
    B.head.rotation.set(chin, .82 - 1.49 * tilt, .065);
    sync();
    plant('L', .139, .001, .446, -.19 * limp, .11);
    plant('R', legX, Math.max(.032, kick, .131 * (1 - ss(.29, .78, t))), legZ, 1.29 - 2.36 * ss(.15, 1.14, t), -.05 + .196 * tilt);
    const toss = ss(.052, .71, t);
    const flight = Math.min(1, t / .71), rebound = ss(.71, .76, t) - ss(.76, .87, t);
    const p = new V3(-.12 - .631 * toss, .029 + 1.033 * (1 - flight * flight) + .027 * rebound, .356 - .401 * toss);
    const d = new V3(.2 * toss, .347 * Math.sin(toss * Math.PI), 1);
    put('rifle', p, d, new V3(-toss, 1 - toss, 0));
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const free = at(B['arm' + k]).add(new V3(s * (.334 - .08 * s), -.287 + (.211 - .026 * s) * limp, .23 * s * limp));
      const wrist = p.clone().addScaledVector(d, k === 'L' ? .19 : -.056).add(new V3(0, -.05, 0));
      reach(k, wrist.lerp(free, ss(.012, .34, t)), new V3(s, -.75 + .68 * limp, -.62));
    }
  }
  return (clip, t) => {
    if (clip === 'attack') {
      const [shift] = curve([[0,0],[.16,-.021],[.4,-.008],[.93,-.015],[1.56,.009],[2.24,0],[2.97,0]], t, CLIPS.attack.T);
      kneel(curve(cycle, t, CLIPS.attack.T), shift);
    }
    else if (clip === 'ready') {
      const p = PI2 * t / CLIPS.ready.T;
      kneel([.004 + .009 * Math.sin(p - .51), .036 * Math.cos(p), .218 + .012 * Math.sin(p - .36), .07, 0, 0], .006 * Math.sin(p));
    } else if (clip === 'walk') {
      const p = t / CLIPS.walk.T, absorb = Math.cos(PI2 * (2 * p - .04));
      soldierRun(K, p, .129, { ...RUN, stride: CLIPS.walk.stride, twist: .072, lean: .147, drop: .103, bob: .029 }, (drive, lag) => {
        const grip = inChest(-.167, 1.187 + .022 * drive + .012 * absorb, .301 + .022 * drive);
        const axis = chestDir(.77, -.09 - .047 * lag, .21);
        hold('rifle', grip, axis, { L: .302 }, poles);
        // Right forearm nearly parallel to the low stock. Keep the wrist behind
        // the lock instead of rolling it around the barrel as the elbow passes.
        reach('R', grip.add(chestDir(-.043, -.016, -.05)), new V3(-.4, -1, -.8));
      });
    } else if (clip === 'idle') {
      // Slowly glass the horizon, then rest the long stock across the belt.
      const [raise, scan] = curve([[0, 0, -.14], [2.2, 0, .41], [3.42, .12, .03], [4.85, 1, -.02],
        [6.49, 1, -.218], [7.62, 1, -.193], [9.7, 1, .199], [10.63, 1, .175],
        [11.84, .045, .141], [13.26, 0, -.42], [14.8, 0, -.14]], t);
      const aim = ss(.02, .98, raise), b = Math.sin(PI2 * t / 3.7);
      stand(K, t, CLIPS.idle.T, { feet: [[.147, .188, .16], [-.16, -.17, .74]], hips: [0, -.057, 0], yaw: -.486, sway: .017 });
      B.spine.rotation.set(.089 * aim, -.23 * aim, .057 * aim);
      B.chest.rotation.set(.088 * aim, (-.323 + scan) * aim, .104 * aim);
      sync();
      look(.067 - .154 * aim, scan, .106 * aim);
      const dir = chestDir(.77, -.09 + .033 * b, .21).lerp(new V3(Math.sin(scan), .035, Math.cos(scan)), aim).normalize();
      const p = inChest(-.167, 1.187, .301).lerp(stock(dir), aim);
      const support = .302 - .065 * aim;
      hold('rifle', p, dir, { L: support }, poles);
      if (aim > 0) {
        const wrist = at(B.handL), palm = B.handL.quaternion.clone();
        const rest = p.clone().addScaledVector(dir, support - .045).add(new V3(.024, -.071, 0));
        reach('L', wrist.lerp(rest, aim), poles.L);
        B.handL.quaternion.slerp(palm, 1 - aim);
      }
      const rear = chestDir(-.043, -.016, -.05).lerp(new V3(-.045, -.041, 0).addScaledVector(dir, -.052), aim);
      reach('R', p.clone().add(rear), new V3(-.4, -1, -.8).lerp(new V3(-1, -1.2, -.25), aim));
    } else fall(t);
  };
}
