// Muzzle loader. Strong kick, trail the butt down, ram the charge and bring it back to the shoulder.
import { RUN, soldierRun, stand, PI2 } from './ortak.js';
import { firearm } from './rifleman.js';
export const CLIPS = {
  idle: { T: 14, n: 96 }, ready: { T: 2.72, n: 36 },
  walk: { T: .56, stride: 2.94, n: 40 }, attack: { T: 3, n: 96 }, die: { T: 1.6, n: 40, once: true }
};
export function animate(K) {
  const { B, V3, plant, hold, put, reach, at, hipsAt, curve, ss, sync, inChest, chestDir } = K;
  const { look, poles, stock, present } = firearm(K, 'musket', .093);
  // time, lean, rise, shift, elevation at shoulder, turn, eyes off sights
  const fire = [
    [0, .183, 0, .032, .003, 0, 0],
    [.097, -.084, -.023, -.027, .263, -.057, .361],
    [.228, -.039, -.034, -.054, .21, -.045, .76],
    [.43, .069, -.013, -.032, .171, .014, .93],
    [.78, .089, .009, -.01, .13, 0, 1],
    [1.105, -.02, .016, -.023, .14, 0, 1],
    [1.405, .118, -.037, .018, .14, 0, 1],
    [1.57, .069, -.009, .02, .14, 0, 1],
    [1.8, -.044, .018, -.017, .14, 0, 1],
    [2.136, .077, 0, -.02, .14, 0, 1],
    [2.36, .048, -.009, -.048, .188, .076, .95],
    [2.63, .122, -.011, .013, -.054, .031, .41],
    [2.818, .173, -.004, .026, .016, -.01, .114]
  ];
  // The mesh is 75 cm behind the slot origin. Grip partway along it
  // when fully extended, then slide the palm up for the downstroke.
  // time, extraction, rack offset, wrist height relative to muzzle
  const rod = [
    [.675, 0, -.087, -.264], [.785, .014, -.087, -.044],
    [1.032, .755, -.079, .265], [1.139, .76, 0, .237],
    [1.325, .229, 0, .195], [1.425, .031, 0, .002],
    [1.508, .078, 0, .043], [1.58, .025, 0, -.002],
    [1.804, .748, 0, .23], [1.919, .755, -.091, .233],
    [2.12, .016, -.088, -.02], [2.194, 0, -.088, -.232]
  ];
  function drill(t, [lean, rise, shift, elevation, turn, away]) {
    // Transfer the load across the feet before the hands lower the heavy butt.
    const brace = ss(.142, .665, t) * (1 - ss(2.028, 2.568, t));
    const load = ss(.236, .759, t) * (1 - ss(2.109, 2.649, t));
    hipsAt(-.018 * brace + .31 * shift, -.077 + rise, shift);
    B.hips.rotation.set(.031, -.429 + .313 * brace, .022 * brace);
    B.spine.rotation.set(.56 * lean, -.267 + .26 * brace, .057 * (1 - away) - .019 * brace);
    B.chest.rotation.set(.44 * lean, -.304 + .32 * load + turn, .086 * (1 - away));
    K.posture();
    sync();
    plant('L', .137, .003, .196, 0, .075);
    plant('R', -.182, .003, -.211, 0, .762);
    look(.127 - .154 * away + load * (.033 + .043 * Math.cos(9 * t)), turn - .157 * load, .188 - .159 * away);
    const axis = new V3(Math.sin(turn), Math.tan(elevation), Math.cos(turn)).normalize();
    if (!load) {
      present(stock(axis), axis, .209);
      return;
    }
    const pitch = elevation + (Math.PI / 2 - elevation) * load;
    const dir = new V3(Math.sin(turn) * Math.cos(pitch), Math.sin(pitch), Math.cos(turn) * Math.cos(pitch));
    const grip = stock(axis).lerp(new V3(-.103, .473, .366), load);
    grip.z -= .146 * Math.sin(Math.PI * load);
    grip.y += .165 * Math.sin(Math.PI * load);
    const up = new V3(-Math.sin(turn) * Math.sin(pitch), Math.cos(pitch), -Math.cos(turn) * Math.sin(pitch));
    put('musket', grip, dir, up);
    const left = grip.clone().addScaledVector(dir, .164 + .468 * load ** 3).add(new V3(.024 + .025 * load, -.071 + .071 * load, -.046 * load));
    reach('L', left, poles.L);
    const right = grip.clone().addScaledVector(dir, -.052 + .612 * load ** 2).add(new V3(-.045, -.041 + .041 * load, -.066 * load));
    if (t >= .675 && t <= 2.194) {
      const [draw, rack, hand] = curve(rod, t);
      const tip = grip.clone().addScaledVector(dir, 1).addScaledVector(up, .03);
      tip.x += rack;
      if (t >= .759 && t <= 2.109) put('ramrod', tip.clone().addScaledVector(dir, draw), dir, up);
      right.lerp(tip.addScaledVector(dir, hand).add(new V3(-.055, -.011, -.014)),
        ss(.675, .781, t) * (1 - ss(2.065, 2.194, t)));
    }
    reach('R', right, new V3(-1, -1.2 + .66 * load, -.25));
  }
  function fall(t) {
    // Buckle to the right, rolling onto the outside shoulder.
    const [height, drift, roll, fold, kick] = curve([
      [0, -.068, .012, .024, -.45, .8],
      [.163, -.103, -.019, .13, -.43, .95],
      [.471, -.356, -.195, .39, -.74, 1.21],
      [.78, -.578, -.347, .91, -.638, 1.009],
      [1.1, -.724, -.531, 1.552, -.45, .78],
      [1.232, -.714, -.544, 1.48, -.38, .712],
      [1.472, -.725, -.552, 1.56, -.34, .601],
      [1.6, -.725, -.552, 1.56, -.34, .601]
    ], t);
    const low = ss(.31, 1.06, t), toss = ss(.087, .812, t);
    hipsAt(drift, height, 0);
    B.hips.rotation.set(0, -.316 * (1 - low), roll);
    B.chest.rotation.x = .132 * low;
    B.head.rotation.set(.096, -.26 + .48 * low, -.501 * low);
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const angle = (k === 'R' ? 1.715 + .38 * (1 - ss(.679, .904, t)) : 1.096) - roll;
      B['thigh' + k].quaternion.setFromEuler(new K.THREE.Euler(fold - .245 * s * low, 0, angle, 'ZXY'));
      B['shin' + k].rotation.x = kick + .28 * s * low;
      B['foot' + k].rotation.x = -.31 * kick;
      if (t < 1.051) {
        const leg = ['thigh', 'shin', 'foot'].map(n => B[n + k]), end = leg.map(b => b.quaternion.clone());
        const rise = k === 'R' ? .129 * ss(.46, .675, t) * (1 - ss(.724, .914, t)) : 0;
        plant(k, .139 * s, .004 + rise, .159 * s, 0, .44);
        leg.forEach((b, i) => b.quaternion.slerp(end[i], ss(.468, 1.051, t)));
      }
    }
    sync();
    const flight = Math.min(1, Math.max(0, (t - .087) / .725));
    const rebound = ss(.812, .866, t) - ss(.866, .974, t);
    const p = new V3(-.101 + .342 * toss, .027 + 1.181 * (1 - flight * flight) + .042 * rebound, .291 + .429 * toss);
    const dir = new V3(.83 - 1.78 * toss, .231 * Math.sin(toss * Math.PI), .48 + .486 * Math.sin(toss * Math.PI));
    put('musket', p, dir, new V3(.38 * toss, 1 - toss, toss));
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const wrist = at(B['arm' + k]).add(new V3(.263 * s * (1 - low) + .094 * low, -.357 + (k === 'L' ? .101 : .47) * low, .144 + .213 * low));
      reach(k, p.clone().addScaledVector(dir, k === 'L' ? .341 : 0).lerp(wrist, ss(.043, .378, t)), new V3(s, -.57 + .81 * low, -.12));
    }
  }
  return (clip, t) => {
    if (clip === 'attack') drill(t, curve(fire, t, CLIPS.attack.T));
    else if (clip === 'ready') {
      const p = PI2 * t / CLIPS.ready.T, b = Math.sin(p), trail = Math.sin(p - .32);
      drill(0, [.105 + .026 * b, .009 * b, .01 + .012 * Math.sin(p + .31), .073 + .028 * trail, .043 - .025 * trail, .808 - .111 * b]);
    } else if (clip === 'walk') {
      // Free left arm drives the run. The right elbow absorbs impact while the long muzzle trails.
      const p = t / CLIPS.walk.T, absorb = Math.cos(PI2 * (2 * p - .04));
      soldierRun(K, p, .118, { ...RUN, stride: CLIPS.walk.stride, lean: .116, twist: .083, drop: .103, bob: .027, wide: .079 }, (drive, lag) => {
        const grip = inChest(-.345, 1.12 + .024 * lag + .014 * absorb, .22 + .06 * drive);
        const axis = chestDir(-.117, 1, -.39 + .086 * lag);
        put('musket', grip, axis, chestDir(0, 0, -1));
        reach('R', grip.clone().add(new V3(-.014, -.021, -.064)), new V3(-.52, -1, -.84), axis);
      });
    } else if (clip === 'idle') {
      const [shift, turn, lift] = curve([[0, 0, .037, 0], [2.1, -.25, -.54, 0], [4.3, 0, -.19, 0],
        [5.3, 1, -.42, .42], [6.461, .95, -.37, .33], [7.63, 0, -.066, 0], [10.2, -.22, .69, 0],
        [11.7, -.19, .58, 0], [14, 0, .037, 0]], t);
      stand(K, t, CLIPS.idle.T, { feet: [[.141, .059, .32], [-.154, -.036, .38]], sway: .027, lean: .07 * shift, sole: .003 });
      look(.044 + lift, turn, .045 * shift);
      K.relax('L');
      const barrel = new V3(-.021 - .089 * shift, 1, .088 + .133 * shift).normalize();
      // Anchor the lower corner of the butt plate as he tips the barrel to inspect it.
      const base = new V3(-.31, .004, .127).addScaledVector(barrel, .472);
      base.y += .176 * barrel.z + .024 * Math.abs(barrel.x);
      hold('musket', base, barrel, { R: .601 + .127 * shift }, poles);
    } else fall(t);
  };
}
