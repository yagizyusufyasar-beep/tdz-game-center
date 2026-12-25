// War bow. Load the back foot, raise the stave, open the shoulders and settle at the ear.
import { RUN, stand, PI2, soldierRun } from './ortak.js';
import { bowKit } from './archer.js';

export const CLIPS = {
  idle: { T: 15.2, n: 96 }, ready: { T: 2.82, n: 40 }, walk: { T: .575, n: 40, stride: 3.06 },
  attack: { T: 2, n: 80 }, die: { T: 1.64, n: 40, once: true },
};

// time, sink, front weight, hip yaw, breastbone yaw, lean, eye pitch,
// bow xyz, azimuth, elevation, cant, draw
const LOOSE = [
  [0, .067, .017, -1.03, -1.49, -.03, -.025, -.124, 1.46, .765, .015, .026, -.251, .816],
  [.104, .061, .038, -1.03, -1.525, -.07, -.04, -.104, 1.484, .744, .035, -.074, -.14, .17],
  [.245, .068, .029, -.99, -1.435, -.03, -.035, -.052, 1.422, .73, .108, -.225, -.26, .17],
  [.45, .097, -.023, -.863, -1.1, .04, .075, .151, 1.235, .563, .415, -.359, -.41, .17],
  [.7, .133, -.095, -.738, -.755, .13, .395, .158, 1.071, .409, .683, -.37, -.28, .17],
  [.915, .14, -.121, -.704, -.692, .154, .448, .061, 1.052, .34, .633, -.39, -.166, .17],
  [1.09, .125, -.103, -.754, -.712, .118, .14, .038, 1.147, .388, .519, -.231, -.154, .215],
  [1.31, .086, -.051, -.893, -.99, .011, -.11, -.034, 1.529, .523, .298, .202, -.17, .374],
  [1.49, .076, -.014, -.988, -1.232, -.047, -.102, -.078, 1.578, .675, .16, .182, -.141, .574],
  [1.733, .07, .019, -1.03, -1.443, -.051, -.058, -.106, 1.476, .755, .061, .071, -.195, .785],
  [1.91, .067, .017, -1.03, -1.49, -.035, -.025, -.124, 1.461, .765, .015, .026, -.251, .816],
];
// Rear hand relative to the figure and arrow angle while clearing the shoulder
const HAND = [
  [0, -.139, 1.51, -.052, -.4, -1, 0],
  [.15, -.192, 1.559, -.224, -.4, -1, 0],
  [.35, -.236, 1.532, -.345, -.2, -.89, -.55],
  [.45, -.299, 1.618, -.35, -.21, -.91, -.46],
  [.583, -.393, 1.747, -.168, -.671, -.765, -.082],
  [.709, -.534, 1.471, .092, -.345, -.42, .827],
  [.823, -.307, 1.276, .215, .403, -.343, .848],
  [.941, -.041, 1.17, .257, .53, -.38, .733],
];

export function animate(K) {
  const { B, curve, ss, hipsAt, plant, sync, inChest } = K;
  const { v, bow, fingers, arrow } = bowKit(K, .17);

  function aim(t, ready) {
    const phase = t / CLIPS.ready.T * PI2;
    const w = ready ? Math.sin(phase) : 0, follow = ready ? Math.sin(phase - .32) : 0;
    const [drop, z, yaw, turn, lean, eyes, a, b, c, az, el, cant, draw] =
      curve(LOOSE, ready ? 1.163 : t, 2);
    const push = ready ? 0 : ss(.9, 1.226, t) - ss(1.31, 1.68, t);
    hipsAt(-.019 + .01 * w, -drop + .007 * w + .009 * push, z + .012 * w + .024 * push);
    B.hips.rotation.set(lean * .43, yaw, 0);
    B.spine.rotation.set(lean * .33, .47 * (turn - yaw), -.027);
    B.chest.rotation.set(lean * .24, .53 * (turn - yaw), -.016);
    B.head.rotation.set(eyes - lean, -turn * .893, -.069 - .211 * (ready ? 0 : 1 - ss(.139, .441, t) + ss(1.34, 1.779, t)));
    K.posture();
    sync();
    plant('L', .123, .001, .309, 0, -.69);
    plant('R', -.156, .001, -.33, 0, 1.287);
    sync();
    const string = !ready && t < .45 ? .17 + .646 * (1 - ss(0, .04, t)) : Math.max(.17, draw);
    const s = bow(v(a, b + .022 * follow, c + .019 * follow), az, el + .045 * follow, cant, string);
    const back = ready ? 0 : 1 - ss(.43, .77, t) + ss(1.26, 1.79, t);
    const pole = v(-.66, -.965 + 1.16 * back, -.55 - .57 * back);
    if (ready || t === 0 || t > .933) arrow(s, null, pole);
    else {
      const [x, y, z, i, j, k] = curve(HAND, t);
      const blend = ss(.786, .933, t), p = v(x, y, z).lerp(s.n, blend);
      if (t < .43) fingers(p, pole);
      else arrow(s, p, pole, v(i, j, k).normalize().lerp(s.d, blend).normalize(), v(0, 1, 0).lerp(s.up, blend).normalize());
    }
  }

  function rest(t) {
    // The bottom nock stays at the same point while the top rocks under the hand.
    const w = Math.sin(PI2 * t / CLIPS.idle.T), look = ss(2, 4.7, t) - ss(6, 7.7, t);
    const stretch = ss(8.57, 10.1, t) - ss(11.56, 13.86, t);
    stand(K, t, CLIPS.idle.T, { feet: [[.185, .142, .25], [-.155, -.143, .81]],
      hips: [.008, -.034, 0], yaw: -.37, lean: .029, sway: .043 });
    B.head.rotation.set(-.082 * look + .177 * stretch, .15 - .72 * look + .24 * stretch, .139 * stretch);
    sync();
    K.relax('R');
    if (stretch) {
      const hand = inChest(-.257, .994, .087).lerp(inChest(-.249, 1.526, .179), stretch);
      hand.z += .187 * Math.sin(Math.PI * stretch);
      const arm = [B.armR, B.foreR, B.handR], rest = arm.map(o => o.quaternion.clone());
      K.reach('R', hand, v(-.87, -.794, -.566));
      arm.forEach((o, i) => o.quaternion.slerp(rest[i], 1 - ss(0, .426, stretch)));
    }
    const angle = -.052 + .048 * w + .074 * stretch;
    bow(v(.342 + .92 * Math.sin(angle), .925 * Math.cos(angle), .206), 0, 0, angle, .17, 0, undefined, .14);
  }

  function run(t) {
    const p = t / CLIPS.walk.T;
    soldierRun(K, p, .105, { ...RUN, stride: CLIPS.walk.stride, drop: .1, lean: .112,
      twist: .082, bob: .032, wide: .067 }, (drive, trail) => {
      // Keep the lower end of the tall stave outside the advancing knee.
      bow(inChest(.351, 1.168 - .027 * drive, .229 - .093 * drive),
        -.74, -.245 - .04 * trail, .158 - .03 * trail, undefined, 0, v(.52, -.7, -1));
    });
  }

  function fall(t) {
    // Staggers back, one knee kicks out. The longbow pivots over its shoe and bounces flat.
    const [drop, z, pitch, arch] = curve([
      [0, .072, .0, -.056, .035],
      [.181, .083, -.099, -.381, -.193],
      [.429, .237, -.245, -.303, -.18],
      [.728, .587, -.39, -.575, -.177],
      [.889, .805, -.501, -1.002, -.121],
      [1.046, .792, -.542, -1.534, .055],
      [1.145, .784, -.559, -1.42, .02],
      [1.369, .807, -.563, -1.499, .03],
      [1.552, .807, -.563, -1.499, .03],
    ], t);
    const f = ss(.22, 1.03, t), h = ss(.075, .95, t);
    hipsAt(.117 * h, -drop, z);
    B.hips.rotation.set(pitch, -.244 + .245 * h, -.31 * f);
    B.spine.rotation.x = arch;
    B.head.rotation.set(.056 + .21 * f, -.496 * h, .081);
    sync();
    const slide = ss(.747, 1.355, t);
    plant('L', .165 + .294 * slide, .001 + .032 * f + .083 * Math.sin(Math.PI * ss(0, .708, t)), .181 + .077 * slide, -1.47 * f, .48);
    plant('R', -.167 + .171 * slide, .001 + .035 * ss(.49, .84, t) - .014 * ss(.92, 1.334, t),
      -.163 + .404 * slide, -1.31 * f, .46);
    for (const sign of [1, -1]) {
      const k = sign === 1 ? 'L' : 'R';
      B['arm' + k].rotation.set(-.83 + .744 * h, (sign > 0 ? .074 : -.143) * f, sign * (.051 + (sign > 0 ? .628 : 1.016) * f));
      B['fore' + k].rotation.set(-.661 + .65 * f, sign * .447 * f, sign * .346 * f);
    }
    sync();
    const toss = ss(.08, .923, t), bounce = .063 * Math.sin(Math.PI * ss(.923, 1.19, t));
    const cant = .291 + 1.28 * toss;
    bow(v(.302 + .667 * toss, .026 + 1.228 * Math.cos(cant) + bounce, .299 + .241 * toss),
      -1.31 * toss, 0, cant, .17, ss(.017, .127, t));
  }

  return (clip, t) => {
    if (clip === 'walk') run(t);
    else if (clip === 'idle') rest(t);
    else if (clip === 'die') fall(t);
    else aim(t, clip === 'ready');
  };
}
