// Light bow. A fast over-shoulder fetch and a short, canted draw.
import { RUN, stand, PI2, soldierRun } from './ortak.js';
export const CLIPS = {
  idle: { T: 12.8, n: 96 }, ready: { T: 2.3, n: 36 }, walk: { T: .568, n: 40, stride: 3.12 },
  attack: { T: 1.8, n: 72 }, die: { T: 1.38, n: 40, once: true },
};

// Pinching a nock or squeezing the trigger lets the fingers angle across it.
// Solve for the palm centre along the forearm so the wrist doesn't fold when
// the fingers travel in line with the string.
export function pinch(K, k, point, pole) {
  let back = K.at(K.B['arm' + k]).sub(point);
  for (let i = 0; i < 4; i++) {
    back = K.reach(k, point.clone().addScaledVector(back.normalize(), .083), pole, null, i < 3);
  }
}

// Geometry shared by both hand bows. Measure the draw along the arrow, even with
// the bow canted. The arrow rides just above the bow hand on the left of the stave.
export function bowKit(K, brace) {
  const { V3, B, wear, put } = K;
  const v = (x, y, z) => new V3(x, y, z);
  const left = v(.95, -.65, -.42);
  function bow(p, yaw, elevation, cant, draw = brace, loose = 0, pole = left, grip = 0) {
    const d = v(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
    const up = v(-Math.sin(yaw) * Math.sin(elevation), Math.cos(elevation), -Math.cos(yaw) * Math.sin(elevation)).applyAxisAngle(d, -cant);
    if (loose >= 1) put('bow', p, d, up);
    else {
      const arm = [B.armL, B.foreL, B.handL], rest = loose && arm.map(o => o.quaternion.clone());
      if (pole === left) {
        put('bow', p, d, up);
        pinch(K, 'L', p.clone().addScaledVector(up, grip), pole);
      } else wear('L', 'bow', p, d, up, pole);
      if (loose) arm.forEach((o, i) => o.quaternion.slerp(rest[i], loose));
    }
    const n = p.clone().addScaledVector(d, -draw).addScaledVector(up, .066);
    put('string', n, d, up);
    return { n, d, up };
  }
  const fingers = (p, pole) => pinch(K, 'R', p, pole);
  function arrow({ n, d, up }, hand, pole, shaft, axis = up) {
    const h = hand || n, dir = shaft || d;
    put('arrow', h.clone().addScaledVector(v(0, 0, 0).crossVectors(up, dir), .024), dir, axis);
    fingers(h, pole);
  }
  return { v, bow, fingers, arrow };
}

const FEET = [[.105, .225, -.34], [-.11, -.22, 1.12]];
// time, weight x/drop/z, hip turn, total turn, inclination, look down,
// grip xyz, azimuth, elevation, cant, draw
const SHOT = [
  [0, -.01, .052, .025, -.82, -1.28, .04, 0, -.132, 1.467, .761, .012, .02, -.10, .706],
  [.082, -.01, .05, .025, -.83, -1.31, .025, 0, -.076, 1.425, .703, .04, -.095, .25, .13],
  [.23, -.01, .052, .014, -.81, -1.23, .045, .025, .015, 1.34, .63, .18, -.28, .46, .13],
  [.48, .018, .078, -.033, -.57, -.72, .11, .18, .23, 1.107, .44, .52, -.52, .68, .13],
  [.71, .025, .09, -.04, -.39, -.45, .135, .45, .115, 1.037, .41, .72, -.42, .26, .13],
  [.86, .018, .085, -.03, -.38, -.41, .12, .49, .048, 1.063, .406, .67, -.28, .18, .13],
  [1.03, .01, .081, -.019, -.46, -.48, .11, .24, .055, 1.13, .45, .55, -.22, .33, .19],
  [1.24, -.004, .073, .01, -.72, -.85, .075, .03, .015, 1.37, .58, .28, .015, .34, .35],
  [1.49, -.012, .053, .03, -.83, -1.25, .05, 0, -.119, 1.49, .713, .06, .07, -.069, .625],
  [1.67, -.01, .051, .027, -.82, -1.28, .041, 0, -.132, 1.471, .761, .012, .027, -.09, .706],
];
// The nock clears the feather on the outside. The point sweeps round below the hand.
const FETCH = [
  [0, -.139, 1.52, .045, 0, -1, 0],
  [.074, -.193, 1.557, -.077, 0, -1, 0],
  [.14, -.181, 1.562, -.188, 0, -1, 0],
  [.31, -.214, 1.545, -.306, -.23, -1, -.43],
  [.42, -.254, 1.626, -.307, -.31, -1, -.4],
  [.535, -.362, 1.78, -.115, -.67, -.75, .05],
  [.645, -.466, 1.44, .18, -.32, -.46, .83],
  [.77, -.228, 1.22, .278, .45, -.37, .81],
  [.87, -.06, 1.152, .324, .57, -.26, .76],
];

export function animate(K) {
  const { B, curve, ss, plant, hipsAt, sync, inChest } = K;
  const { v, bow, arrow, fingers } = bowKit(K, .13);
  function aim(t, waiting) {
    const r = curve(SHOT, waiting ? 1.075 : t, CLIPS.attack.T);
    const [x, drop, z, yaw, turn, lean, gaze, a, b, c, az, el, cant, draw] = r;
    const phase = PI2 * t / CLIPS.ready.T;
    const air = waiting ? Math.sin(phase) : 0, follow = waiting ? Math.sin(phase - .31) : 0;
    const push = waiting ? 0 : ss(.85, 1.19, t) - ss(1.21, 1.51, t);
    hipsAt(x + .012 * air, -drop - .006 * air + .009 * push, z + .019 * push + .012 * air);
    B.hips.rotation.set(.2 * lean, yaw, 0);
    B.spine.rotation.set(.45 * lean, .45 * (turn - yaw), .02 * follow);
    B.chest.rotation.set(.35 * lean, .55 * (turn - yaw), 0);
    B.head.rotation.set(gaze - lean, -turn * .91, -.096 - .184 * (waiting ? 0 : 1 - ss(.09, .37, t) + ss(1.25, 1.565, t)));
    K.posture();
    sync();
    FEET.forEach(([px, pz, py], i) => plant(i ? 'R' : 'L', px, .001, pz, 0, py));
    sync();
    const string = !waiting && t < .42 ? .13 + .576 * (1 - ss(0, .035, t)) : Math.max(.13, draw);
    const s = bow(v(a, b + .017 * follow, c), az, el + .03 * follow, cant, string);
    const open = waiting ? 0 : 1 - ss(.34, .71, t) + ss(1.17, 1.56, t);
    const pole = v(-.68, -.93 + .98 * open, -.56 - .46 * open);
    if (waiting || t >= .865 || t === 0) arrow(s, null, pole);
    else {
      const [x, y, z, i, j, k] = curve(FETCH, t), join = ss(.745, .865, t);
      const hand = v(x, y, z).lerp(s.n, join);
      if (t < .405) fingers(hand, pole);
      else arrow(s, hand, pole, v(i, j, k).normalize().lerp(s.d, join).normalize(), v(0, 1, 0).lerp(s.up, join).normalize());
    }
  }
  function rest(t) {
    const check = ss(3, 4.7, t) - ss(6.4, 7.8, t), glance = ss(8.1, 9.8, t) - ss(10, 11.8, t);
    const pluck = ss(4.6, 5.65, t) - ss(5.65, 5.9, t);
    stand(K, t, CLIPS.idle.T, { feet: [[.14, .1, .16], [-.126, -.09, .51]], yaw: -.21, sway: .035 });
    B.head.rotation.y += .34 * check - .68 * glance;
    B.head.rotation.x += .47 * check;
    sync();
    const s = bow(inChest(.336 - .224 * check, .996 + .224 * check, .151 + .273 * check),
      .24 + .99 * check, -.49 + .34 * check, .42 - .31 * check, .13 + .078 * pluck);
    K.relax('R');
    if (check) {
      const hand = K.at(B.handR).lerp(s.n, check);
      hand.z += .104 * Math.sin(Math.PI * check);
      const arm = [B.armR, B.foreR, B.handR], rest = arm.map(o => o.quaternion.clone());
      fingers(hand, v(-1, -.67, -.7));
      arm.forEach((o, i) => o.quaternion.slerp(rest[i], 1 - ss(0, .47, check)));
    }
  }
  function fall(t) {
    // Pitches forward, knees touch down before the ribs. The bow tumbles over his left arm.
    const [drop, z, pitch, knee, bend, nod] = curve([
      [0, .005, 0, .06, .361, .72, -.05], [.16, .013, .04, .43, .759, .99, .21],
      [.41, .187, .19, .91, 1.09, 1.46, .26], [.61, .38, .355, 1.08, .894, 1.38, .06],
      [.84, .789, .54, 1.55, .012, .683, -.03], [.936, .789, .544, 1.5, .07, .68, -.13],
      [1.14, .802, .56, 1.55, .034, .052, -.11], [1.176, .802, .56, 1.55, .034, .042, -.11],
    ], t);
    const land = ss(.41, .87, t), spread = ss(.12, .83, t);
    const knees = ss(.55, .64, t) - ss(.64, .72, t), ribs = ss(.74, .806, t) - ss(.81, .857, t);
    hipsAt(-.105 * spread, -drop - .032 * ss(.49, .66, t) - .035 * knees - .032 * ribs, z);
    B.hips.rotation.set(pitch, -.19 * (1 - land), -.2 * land);
    B.head.rotation.set(nod, 1.14 * land, 0);
    sync();
    for (const s of [1, -1]) {
      const k = s > 0 ? 'L' : 'R';
      B['thigh' + k].rotation.set(-knee + s * (.016 - .019 * land), 0, s * .091);
      B['shin' + k].rotation.x = bend;
      B['foot' + k].rotation.x = .54 * spread;
      // Pivot about the toes until his knees take the load, then let the
      // trailing heels lift and come down behind the falling torso.
      const free = ss(.475, .673, t);
      if (free < 1) {
        const leg = [B['thigh' + k], B['shin' + k], B['foot' + k]];
        const falling = leg.map(o => o.quaternion.clone());
        const roll = 1.35 * ss(s > 0 ? .18 : .09, .667, t);
        plant(k, s * .126, .002 + .09 * Math.sin(roll) + .105 * free,
          s * .069 + .09 * (1 - Math.cos(roll)) - .31 * free, roll);
        leg.forEach((o, i) => o.quaternion.slerp(falling[i], free));
      }
      B['arm' + k].rotation.set(-.58 + .57 * spread, 0, s * (.08 + (s > 0 ? .71 : 1.27) * spread));
      B['fore' + k].rotation.set(-.96 + .91 * spread - .132 * land, 0, s * .57 * spread);
    }
    sync();
    const f = ss(.07, .71, t), bounce = .041 * Math.sin(Math.PI * ss(.71, .93, t));
    bow(v(.26 + .735 * f, 1.19 * (1 - f) + .021 + bounce, .42 + .16 * f),
      .18, -.18 * (1 - f), .29 + 1.281 * f, .13, ss(.03, .221, t));
  }
  return (clip, t) => {
    if (clip === 'attack' || clip === 'ready') aim(t, clip === 'ready');
    else if (clip === 'idle') rest(t);
    else if (clip === 'walk') {
      const p = t / CLIPS.walk.T;
      soldierRun(K, p, .09, { ...RUN, stride: CLIPS.walk.stride, lean: .147, wide: .061,
        drop: .094, twist: .102, bob: .036 }, (drive, trail) => {
        // The bow hand follows the opposite wrist on a much smaller arc.
        // The stave pitches a little later, once the hand has changed direction.
        bow(inChest(.379, 1.026 - .03 * drive, .14 - .124 * drive),
          -1.56, -.065 - .047 * trail, .526 + .094 * trail, undefined, 0, v(.65, -.36, -1));
      });
    } else fall(t);
  };
}
