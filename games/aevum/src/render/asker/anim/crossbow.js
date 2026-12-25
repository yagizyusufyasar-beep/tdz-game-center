// A short tiller, spanned by hand. The stirrup stays next to the lead toe
// while both hands pull against it and the legs straighten.
import { RUN, stand, PI2, soldierRun } from './ortak.js';
import { pinch } from './archer.js';

export const CLIPS = {
  idle: { T: 13.6, n: 96 }, ready: { T: 2.63, n: 40 }, walk: { T: .553, n: 40, stride: 2.94 },
  attack: { T: 2.2, n: 88 }, die: { T: 1.52, n: 40, once: true },
};
// time, hips down/back, turn, bend, look, grip xyz, muzzle vector xyz
const SPAN = [
  [0, .092, .064, -.77, .194, .095, -.128, 1.443, .346, .008, .006, 1],
  [.069, .098, .044, -.791, .143, .084, -.143, 1.458, .292, -.025, .113, 1],
  [.174, .102, .037, -.71, .17, .16, -.129, 1.37, .34, .065, -.101, 1],
  [.338, .19, .025, -.373, .433, .56, -.154, 1.122, .462, .235, -.756, .654],
  [.492, .324, .015, -.143, .95, 1.04, -.12, .72, .572, .407, -.94, .053],
  [.66, .408, -.056, -.043, 1.369, 1.294, -.114, .47, .595, .419, -.897, -.143],
  [.782, .419, -.044, -.037, 1.399, 1.319, -.114, .47, .595, .419, -.897, -.143],
  [1.036, .337, -.009, -.085, 1.078, 1.109, -.114, .47, .595, .419, -.897, -.143],
  [1.136, .288, .017, -.135, .838, .826, -.079, .697, .553, .33, -.914, .341],
  [1.314, .149, .057, -.28, .371, .571, -.066, 1.004, .414, .364, -.469, .861],
  [1.533, .127, .032, -.299, .272, .51, -.092, 1.103, .358, .303, -.21, .941],
  [1.687, .119, .019, -.421, .213, .257, -.107, 1.156, .366, .301, -.243, .937],
  [1.933, .087, .056, -.706, .164, .085, -.149, 1.427, .352, .046, .08, 1],
  [2.09, .092, .064, -.77, .194, .095, -.128, 1.443, .346, .008, .006, 1],
];

export function animate(K) {
  const { B, V3, put, hold, curve, ss, hipsAt, sync, plant, inChest, chestDir } = K;
  const v = (x, y, z) => new V3(x, y, z);
  const EL = { L: v(.918, -.849, -.34), R: v(-.998, -.726, -.38) };
  // Restrict the tiller to a steady roll even as the muzzle turns past the vertical.
  function stock(p, d, latch, grips, poles = EL) {
    d.normalize();
    hold('crossbow', p, d, grips, poles);
    const side = v(1, 0, 0).addScaledVector(d, -d.x).normalize();
    const up = v(0, 0, 0).crossVectors(d, side);
    const local = (x, y, z) => p.clone().addScaledVector(side, x).addScaledVector(up, y).addScaledVector(d, z);
    put('string', local(0, .032, latch), d, up);
    return { d, up, side, local };
  }
  function load(t, ready) {
    const phase = PI2 * t / CLIPS.ready.T;
    const w = ready ? Math.sin(phase) : 0, follow = ready ? Math.sin(phase - .34) : 0;
    const [drop, z, yaw, pitch, gaze, x, y, f, i, j, k] = curve(SPAN, ready ? 1.856 : t, 2.2);
    const aiming = ready ? .76 : 1 - ss(.057, .303, t) + ss(1.73, 2.003, t);
    const pull = ready ? 0 : ss(.724, .957, t) - ss(.976, 1.131, t);
    hipsAt(-.013 + .011 * w + .025 * pull, -drop + .007 * w + .014 * pull, z + .013 * w);
    B.hips.rotation.set(.645 * pitch, .538 * yaw, 0);
    B.spine.rotation.set(.217 * pitch, .241 * yaw, .073 * aiming);
    B.chest.rotation.set(.138 * pitch, .221 * yaw, .054 * aiming);
    B.head.rotation.set(gaze - pitch, -.965 * yaw, .121 * aiming - .31 * ss(.372, .914, pitch));
    K.posture();
    sync();
    plant('L', .102, .001, .364, 0, .21);
    plant('R', -.221, .001, -.185, 0, .865);
    sync();
    // Muzzle rests on its stirrup. Don't let spline overshoot drive it into the soil.
    const brace = ready ? 0 : ss(.485, .632, t) - ss(1.035, 1.14, t);
    const p = v(x - .034 * aiming, y + .018 * follow, f).lerp(v(-.114, .47, .595), brace);
    const axis = v(i, j + .026 * follow, k).lerp(v(.419, -.897, -.143), brace).normalize();
    p.y = Math.max(p.y, -.5 * axis.y + .012);
    const latch = ready ? -.034 : .22 - .254 * (1 - ss(0, .034, t) + ss(.761, 1.008, t));
    const { d, up, local } = stock(p, axis, latch, {});
    const span = ready ? 0 : ss(.531, .699, t) - ss(1.023, 1.217, t);
    const bolt = ready ? 0 : ss(1.04, 1.271, t) - ss(1.32, 1.567, t);
    const left = local(0, 0, .112 + .074 * aiming).lerp(local(.081, .032, latch + .021), span);
    const right = p.clone().lerp(local(-.081, .032, latch + .021), span);
    const tail = local(0, .043, -.034);
    if (ready || t === 0 || t >= 1.256) {
      const dir = d.clone().lerp(v(.18, .826, .493), bolt).normalize();
      const arrow = tail.clone().lerp(inChest(-.332, 1.076, .085), bolt);
      arrow.y += .135 * Math.sin(Math.PI * bolt);
      put('bolt', arrow, dir, up);
    }
    if (!ready) {
      const set = ss(1.23, 1.529, t) - ss(1.558, 1.704, t);
      right.lerp(tail, set).lerp(inChest(-.332, 1.076, .085), bolt);
      right.y += (t < 1.27 ? .047 : .135) * Math.sin(Math.PI * bolt);
    }
    pinch(K, 'L', left, EL.L);
    pinch(K, 'R', right, EL.R);
  }

  function idle(t) {
    const w = Math.sin(PI2 * t / CLIPS.idle.T);
    const inspect = ss(2.82, 4.35, t) - ss(6.726, 8.315, t), turn = ss(9, 10.726, t) - ss(11.47, 13.24, t);
    stand(K, t, CLIPS.idle.T, { feet: [[.167, .094, .26], [-.177, -.115, .527]],
      hips: [.017, -.036, 0], yaw: -.257, lean: .04, sway: .043 });
    B.head.rotation.set(.027 + .509 * inspect, .165 + .246 * inspect - .63 * turn, .165 * inspect);
    sync();
    const lift = ss(2.96, 4.49, t) - ss(6.85, 8.44, t);
    const p = inChest(-.178, 1.053 + .207 * lift, .267 + .013 * lift);
    stock(p, chestDir(.804 - .176 * lift, .409 - .624 * lift + .04 * w, .422 + .231 * lift), .22, { L: .198 });
    pinch(K, 'R', p, v(-.46, -.62, -1));
  }

  function run(t) {
    const phase = t / CLIPS.walk.T;
    soldierRun(K, phase, .11, { ...RUN, stride: CLIPS.walk.stride, lean: .139, twist: .063,
      drop: .106, bob: .028, wide: .074 }, (drive, lag) => {
      // The loaded fore-end dips just after each weight transfer.
      const dip = Math.sin(2 * PI2 * phase);
      stock(inChest(-.253, 1.15 + .015 * lag + .011 * dip, .294 + .015 * drive),
        chestDir(.795, .304 - .057 * lag - .033 * dip, .51), .22,
        { R: 0, L: .262 }, { R: v(0, .07, -1), L: EL.L });
    });
  }
  function fall(t) {
    // Buckles to a seat, rolls across the right shoulder. The tiller lands nose first.
    const [x, drop, z, yaw, pitch, arch] = curve([
      [0, 0, .061, 0, -.34, .114, .014],
      [.217, -.032, .143, -.099, -.061, -.12, .372],
      [.476, -.107, .412, -.203, .14, -.023, .473],
      [.719, -.17, .735, -.332, .319, -.56, .304],
      [.891, -.193, .763, -.391, .25, -.886, .244],
      [1.155, -.236, .783, -.452, .086, -1.549, .019],
      [1.248, -.239, .764, -.452, .048, -1.36, .096],
      [1.412, -.235, .811, -.452, .018, -1.565, .023],
      [1.457, -.235, .811, -.452, .018, -1.565, .023],
    ], t);
    const flop = ss(.43, 1.156, t), dropArm = ss(.075, 1.061, t);
    hipsAt(x, -drop, z);
    B.hips.rotation.set(pitch, yaw, .326 * flop);
    B.spine.rotation.x = arch;
    B.head.rotation.set(.315 - .218 * flop, -.921 * flop, 0);
    sync();
    plant('L', .14 + .062 * flop, .001 + .019 * flop, .279, -1.24 * flop, .187);
    plant('R', -.206 - .112 * flop, .001, -.067 + .171 * flop, -.506 * flop, .57);
    B.armL.rotation.set(-.875 + .99 * dropArm, .135 * flop, .01 + .591 * dropArm);
    B.foreL.rotation.x = -.714 + .674 * flop;
    B.armR.rotation.set(-.516 + .638 * dropArm, -.235 * flop, -.106 - 1.103 * dropArm);
    B.foreR.rotation.x = -1.041 + .998 * flop;
    sync();
    const toss = ss(.062, .611, t), settle = ss(.613, .863, t);
    const bounce = .051 * Math.sin(Math.PI * ss(.863, 1.06, t));
    const d = v(.342 - .49 * toss, -.182 - .592 * toss + .673 * settle, .91).normalize();
    const arms = [B.armL, B.foreL, B.handL, B.armR, B.foreR, B.handR];
    const open = ss(0, .18, t), rest = open < 1 && arms.map(o => o.quaternion.clone());
    const p = v(-.121 + .869 * toss, 1.136 * (1 - toss) + .012 - d.y * .5 + bounce, .322 + .193 * toss);
    stock(p, d, .22, rest ? { L: .15 } : {});
    if (rest) pinch(K, 'R', p, EL.R);
    if (rest) arms.forEach((o, i) => o.quaternion.slerp(rest[i], open));
  }
  return (clip, t) => {
    if (clip === 'idle') idle(t);
    else if (clip === 'walk') run(t);
    else if (clip === 'die') fall(t);
    else load(t, clip === 'ready');
  };
}
