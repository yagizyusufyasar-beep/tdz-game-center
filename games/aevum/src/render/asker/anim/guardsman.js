// Guardsman: upright bearing, shoulder carry and a quick diagonal sabre cut with a circling recovery.
import { PI2, RUN, stand, soldierRun, rearFoot } from './ortak.js';

export const CLIPS = {
  idle: { T: 14, n: 96 }, ready: { T: 2.55, n: 36 },
  walk: { T: .565, stride: 3.035, n: 40 }, attack: { T: 1.4, n: 40 },
  die: { T: 1.49, n: 40, once: true }
};

export function animate(K) {
  const { B, V3, sync, plant, hipsAt, curve, ss, hold, wear, put, inChest, chestDir } = K;
  const poles = { L: new V3(.74, -1, -.5), R: new V3(-.68, -1, -.38) };
  function tower(x, h, z, angle) {
    wear('L', 'shield', inChest(x, h, z), chestDir(Math.sin(angle), 0, Math.cos(angle)), chestDir(0, 1, 0), poles.L);
  }

  // Hips yaw, advance, drop | ribcage twist, pitch | sword hand, direction | shield hand, angle.
  const salute = [-.16, 0, -.054, -.12, .046,  -.32, 1.28, .34, .085, .83, .58,  .255, 1.195, .33, .47];
  const moulinet = [
    [0, .235, .117, -.095, .325, .144,  -.30, 1.41, .47, .27, -.04, 1,  .36, 1.16, .217, .95],
    [.103, .26, .125, -.111, .39, .17,  -.245, 1.32, .419, .48, -.32, .93,  .38, 1.14, .22, .96],
    [.238, .19, .072, -.077, .272, .135,  -.293, 1.205, .396, .225, -.57, .89,  .365, 1.13, .24, .91],
    [.4, -.022, .003, -.064, .105, .072,  -.43, 1.185, .283, -.65, -.22, .79,  .31, 1.163, .294, .66],
    [.556, -.134, -.017, -.052, -.023, .035,  -.41, 1.235, .29, -.4, .67, .64,  .287, 1.177, .312, .55],
    [.756, ...salute],
    [.943, -.19, -.026, -.06, -.17, .036,  -.328, 1.33, .314, .075, .94, .356,  .23, 1.227, .381, .46],
    [1.126, -.29, -.066, -.079, -.26, -.013,  -.423, 1.52, .19, -.59, .81, -.098,  .22, 1.26, .416, .59],
    [1.205, -.085, -.012, -.071, -.29, -.023,  -.49, 1.633, .135, -.88, .61, -.31,  .27, 1.24, .376, .69],
    [1.309, .103, .059, -.072, .049, .052,  -.458, 1.6, .319, -.72, .469, .757,  .312, 1.192, .285, .84],
    [1.365, .193, .102, -.085, .231, .113,  -.339, 1.493, .451, .037, .141, .97,  .347, 1.177, .243, .923]
  ];
  function fight([turn, z, drop, twist, lean, x, y, f, dx, dy, dz, ...shield]) {
    hipsAt(z * .24, drop, z);
    B.hips.rotation.set(lean * .25, turn, 0);
    B.spine.rotation.set(lean * .4, twist * .45, -.094 * twist);
    B.chest.rotation.set(lean * .35, twist * .55, -.14 * twist);
    B.head.rotation.set(-lean * .78 - .036, -(turn + twist) * .9, .21 * twist);
    K.posture();
    sync();
    plant('L', .13, .006, .179, 0, .12);
    rearFoot(K, -.137, -.194, .32 * ss(.005, .125, z), .52, .07, .006);
    sync();
    tower(...shield);
    hold('sword', inChest(x, y, f), new V3(dx, dy, dz), { R: 0 }, poles, .88);
  }

  function fall(t) {
    t = Math.min(t, 1.393);
    // Stagger to the sword side, roll over the right shoulder, draw the top knee forward.
    const [x, y, bank, fold, tuck, bend, elbow] = curve([
      [0, 0, -.057, 0, .03, .04, .22, -.73],
      [.18, -.047, -.088, .112, -.24, -.13, .29, -.92],
      [.4, -.174, -.19, .337, -.01, .17, .44, -.64],
      [.642, -.349, -.414, .834, .148, .21, .76, -.69],
      [.884, -.577, -.742, 1.354, .11, .37, .89, -.88],
      [1.02, -.654, -.758, 1.511, .156, .14, .85, -.93],
      [1.129, -.683, -.731, 1.456, .076, .144, .69, -1.01],
      [1.393, -.718, -.762, 1.522, .103, .21, .63, -1.17],
      [1.49, -.718, -.762, 1.522, .103, .21, .63, -1.17]
    ], t);
    const roll = ss(.28, .935, t), release = ss(.074, .29, t);
    hipsAt(x, y + .041 * roll, -.045 * release);
    B.hips.rotation.set(0, 0, bank);
    B.spine.rotation.set(fold, .06 * roll, -.021 * roll);
    B.head.rotation.set(tuck, .24 * roll, .326 * roll);
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      B['thigh' + k].rotation.set(-bend * (1 + .48 * s * roll), .12 * s, s > 0 ? .093 - .37 * roll : -.06 + .496 * ss(.29, .57, t) - .371 * ss(.642, 1.06, t) + .022 * (ss(.75, .895, t) - ss(1.18, 1.39, t)));
      B['shin' + k].rotation.x = bend * (1.78 - .25 * roll);
      B['foot' + k].rotation.x = .42 * roll;
      if (t < .69) {
        const bones = [B['thigh' + k], B['shin' + k], B['foot' + k]];
        const free = bones.map(o => o.quaternion.clone());
        plant(k, .14 * s, .006 + .013 * ss(.28, .4, t) + (s < 0 ? .221 * ss(.369, .536, t) : 0), .164 * s, 0, .19);
        bones.forEach((o, i) => o.quaternion.slerp(free[i], ss(.37, .69, t)));
      }
      B['arm' + k].rotation.set(-.82 - (s > 0 ? -.16 : .55) * roll, 0, s * (.29 + .45 * release - (s > 0 ? 1.96 : 1.193) * roll));
      B['fore' + k].rotation.x = elbow * (s > 0 ? 1.15 : .59);
      if (s > 0) B.foreL.rotation.z = -.396 * roll;
    }
    // The outside boot takes the weight until the right thigh hits.
    B.hips.position.y -= curve([[0,0],[.29,0],[.39,.011],[.48,.002],[.57,.012],
      [.6,.018],[.68,.061],[.728,.055],[.827,.018],[.902,0],[1.035,.024],
      [1.136,.002],[1.393,.009]], t)[0];
    sync();
    const sword = inChest(-.38, 1.254, .285), shield = inChest(.306, 1.183, .314);
    if (release < 1) {
      const joints = ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'];
      const free = joints.map(k => B[k].quaternion.clone());
      hold('sword', sword, new V3(-.26, .97, .16), { R: 0 }, poles);
      wear('L', 'shield', shield, new V3(.64, 0, 1), new V3(0, 1, 0), poles.L);
      joints.forEach((k, i) => B[k].quaternion.slerp(free[i], release));
    }
    const a = ss(.123, .69, t), b = ss(.184, .721, t);
    put('sword', sword.lerp(new V3(-.63, .031, .919), a), new V3(-.26 - a, .97 * (1 - a) - .044 * a, .16), new V3(0, 1 - a, a));
    put('shield', shield.lerp(new V3(.773, -.03, .179), b), new V3(.64 * (1 - b), b, 1 - b), new V3(0, 1 - b, -b));
  }

  return (clip, t) => {
    const p = t / CLIPS[clip].T, w = PI2 * p, b = Math.sin(w);
    if (clip === 'attack') fight(curve(moulinet, t, CLIPS.attack.T));
    else if (clip === 'ready') {
      const r = salute.slice();
      r[0] += .032 * b; r[1] += .017 * b; r[2] -= .007 * b; r[6] += .018 * Math.sin(w - .4);
      r[8] += .073 * Math.sin(w - .5); r[10] += .101 * Math.cos(w); r[12] -= .014 * b;
      fight(r);
    } else if (clip === 'walk') {
      soldierRun(K, p, .07, { ...RUN, stride: CLIPS.walk.stride, lean: .077, twist: .071,
        drop: .092, bob: .03, wide: .061, soleLift: .0015 }, (drive, follow) => {
        // Carry the sabre just outside the tall cap. The forearm takes most of the shock.
        const lag = Math.cos(2 * w + .19);
        tower(.296, 1.16 + .015 * lag - .014 * follow, .347 - .051 * follow, .79 + .042 * follow);
        hold('sword', inChest(-.312, 1.197 + .024 * drive + .014 * lag, .274 + .057 * drive),
          chestDir(-.064, 1, -.424 + .082 * follow + .03 * lag), { R: 0 }, poles);
      });
    } else if (clip === 'idle') {
      // Eyes left, then a measured salute. The steel clears the tall headdress.
      const eyes = ss(1.64, 2.42, t) - ss(4.25, 5.24, t);
      const lift = ss(7.34, 8.41, t) - ss(10.71, 11.62, t);
      const dip = ss(8.66, 9.41, t) - ss(9.82, 10.46, t);
      const brace = ss(7.02, 7.9, t) - ss(11.4, 11.98, t);
      stand(K, t, CLIPS.idle.T, { feet: [[.099, .023, .22], [-.104, -.027, .24]], sole: .006,
        sway: .011, hips: [-.014 * brace, -.032 + .012 * brace, .011 * dip], breath: .8 });
      B.head.rotation.set(-.071 + .16 * dip, .626 * eyes - .058 * lift, 0);
      sync();
      tower(.329 - .054 * lift, 1.041 + .107 * lift + .017 * b, .217 + .076 * lift, 1.07 - .29 * lift);
      hold('sword', inChest(-.321 + .193 * lift, 1.117 + .319 * lift, .237 + .163 * lift),
        chestDir(-.066 + .083 * lift, 1, -.412 + .557 * lift + .47 * dip), { R: 0 }, poles);
    } else fall(t);
  };
}
