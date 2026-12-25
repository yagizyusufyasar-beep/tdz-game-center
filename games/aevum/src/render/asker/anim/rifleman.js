// Standing bolt-action rifle. Short, sharp cheek weld, a snap up and back of the right elbow.
import { RUN, soldierRun, PI2, stand } from './ortak.js';
export const CLIPS = {
  idle: { T: 12, n: 96 }, ready: { T: 2.25, n: 36 },
  walk: { T: .565, stride: 3.06, n: 40 }, attack: { T: 2, n: 80 }, die: { T: 1.48, once: true, n: 40 }
};

// All three stocks have the same 46 cm pull. Pivot at the butt plate so it
// stays seated even as the barrel kicks and the shoulder moves underneath.
export function firearm(K, name = 'rifle', seatHeight = .11) {
  const { B, V3, THREE, root, setWorld, reach, at } = K;
  const poles = { R: new V3(-1, -.84, -.25), L: new V3(.1, -1, -.23) };
  function look(pitch, yaw, roll) {
    setWorld(B.head, root.getWorldQuaternion(new THREE.Quaternion()).multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'))));
  }
  function stock(axis) {
    return at(B.armR).add(new V3(.018, seatHeight, .056)).addScaledVector(axis, .46);
  }
  function present(grip, axis, support, lift = 0, pull = 0) {
    K.put(name, grip, axis);
    const wrist = grip.clone().addScaledVector(axis, -.052 - pull).add(new V3(-.045 - .057 * lift, -.041 + .024 * lift, 0));
    reach('R', wrist, new V3(-1, -1.2 + .74 * lift, -.25));
    reach('L', grip.clone().addScaledVector(axis, support - .045).add(new V3(.024, -.071, 0)), poles.L);
  }
  function mount(elevation, yaw, support, lift = 0, pull = 0) {
    const axis = new V3(Math.sin(yaw), Math.tan(elevation), Math.cos(yaw)).normalize();
    present(stock(axis), axis, support, lift, pull);
  }
  return { look, mount, poles, stock, present };
}

export function animate(K) {
  const { B, V3, hold, curve, plant, hipsAt, sync, ss, put, reach, at, inChest, chestDir } = K;
  const { look, mount, poles } = firearm(K);
  // time, settle, body pitch, barrel elevation, turn, cheek lift, unlock, bolt travel
  const cycle = [
    [0,     0, .19, .008, 0, 0, 0, 0],
    [.078, -.016, .08, .141, -.038, .16, 0, 0],
    [.23, -.024, .126, .042, -.018, .39, 0, 0],
    [.38, -.013, .12, -.052, .05, .89, .94, 0],
    [.47, -.006, .113, -.078, .071, 1, 1, .014],
    [.64, .005, .084, -.103, .083, 1, 1, .166],
    [.715, .008, .087, -.105, .08, 1, 1, .169],
    [.91, -.004, .122, -.076, .05, .95, 1, .004],
    [1.04, -.008, .137, -.09, .042, .84, .1, 0],
    [1.19, -.004, .14, -.065, .03, .57, 0, 0],
    [1.48, .003, .18, .027, -.015, .08, 0, 0],
    [1.79, .001, .19, .006, .002, 0, 0, 0]
  ];
  function shoulder([sink, lean, pitch, turn, away, unlock, pull], shift) {
    hipsAt(-.01 + .023 * away + .4 * shift, -.073 + sink, .036 - .037 * away + shift);
    B.hips.rotation.set(.03, -.43 + .04 * unlock, -.015 * unlock);
    B.spine.rotation.set(lean * .59, -.29 + turn * .75, .077 - .04 * away);
    B.chest.rotation.set(lean * .41, -.257, .108 - .095 * away);
    K.posture();
    sync();
    plant('L', .13, .001, .205, 0, .04);
    plant('R', -.168, .001, -.21, 0, .84);
    look(.18 - .154 * away, turn, .31 - .24 * away);
    mount(pitch, turn, .207, unlock, pull);
  }
  // Knees hit first. The chest follows, hands open to either side, boots kick up.
  function fall(t) {
    const [height, advance, pitch, knees, heels, chin] = curve([
      [0, -.065, .04, .12, -.5, .76, -.1],
      [.16, -.117, .06, .47, -.66, 1.05, .08],
      [.56, -.465, .12, .72, -.15, 1.846, -.36],
      [.7, -.444, .137, .79, .08, 1.85, -.39],
      [.82, -.584, .282, 1.103, .669, 1.982, -.184],
      [.92, -.738, .432, 1.414, 1.257, 2.128, .009],
      [1.025, -.776, .49, 1.592, 1.47, 2.17, .04],
      [1.135, -.771, .495, 1.51, 1.456, 1.99, -.04],
      [1.36, -.783, .495, 1.595, 1.448, 1.746, .03],
      [1.48, -.783, .495, 1.595, 1.448, 1.746, .03]
    ], t);
    const drop = ss(0, .57, t), land = ss(.55, 1.07, t);
    hipsAt(0, height, advance);
    B.hips.rotation.set(pitch, -.32 * (1 - drop), 0);
    B.head.rotation.set(chin, .94 * land, .06);
    for (const [k, side] of [['L', 1], ['R', -1]]) {
      B['thigh' + k].rotation.set(knees - pitch + side * .3 * (1 - drop), 0, -.12 * side);
      B['shin' + k].rotation.x = heels - knees;
      B['foot' + k].rotation.x = -heels + 1.44 * drop;
      if (t < .62) {
        const leg = ['thigh', 'shin', 'foot'].map(n => B[n + k]), end = leg.map(b => b.quaternion.clone());
        plant(k, side * .143, .003 + .112 * drop + .041 * ss(.352, .528, t), .13 * side - .06 - .333 * ss(.34, .61, t), .92 * drop, .25);
        leg.forEach((b, i) => b.quaternion.slerp(end[i], ss(.402, .62, t)));
      }
    }
    sync();
    const dir = new V3(.44 * (1 - drop) - .16, -.29 * Math.sin(drop * Math.PI), 1);
    const flight = Math.min(1, t / .57), rebound = ss(.57, .618, t) - ss(.618, .711, t);
    const p = new V3(-.108 - .48 * drop, .027 + 1.123 * (1 - flight * flight) + .033 * rebound, .31 - .25 * drop);
    put('rifle', p, dir, new V3(-drop, 1 - drop, 0));
    for (const [k, side] of [['L', 1], ['R', -1]]) {
      const wrist = at(B['arm' + k]).add(new V3(side * (.308 - .059 * side), -.327 + (.256 - .015 * side) * land, .13 + .085 * side));
      reach(k, p.clone().addScaledVector(dir, k === 'L' ? .17 : 0).lerp(wrist, ss(0, .33, t)), new V3(side, -.4 + .45 * land, -1));
    }
  }
  return (clip, t) => {
    if (clip === 'attack') {
      // The shot moves the shoulder first. Knees then catch the weight,
      // and the push off the back foot leads the return to the sights.
      const shift = curve([[0,0],[.127,-.032],[.33,-.013],[.73,-.02],[1.14,.017],[1.53,.005],[1.8,0]], t, CLIPS.attack.T);
      shoulder(curve(cycle, t, CLIPS.attack.T), shift[0]);
    }
    else if (clip === 'ready') {
      const p = PI2 * t / CLIPS.ready.T, b = Math.sin(p), follow = Math.sin(p - .22);
      shoulder([b * .006, .162 + b * .019, -.084 + .026 * follow, .032 * follow, .58 - .19 * b, 0, 0], .011 * Math.sin(p + .29));
    } else if (clip === 'walk') {
      const p = t / CLIPS.walk.T, absorb = Math.cos(PI2 * (2 * p - .03));
      soldierRun(K, p, .137, { ...RUN, stride: CLIPS.walk.stride, lean: .132, twist: .091, drop: .096, bob: .033 }, (drive, lag) => {
        hold('rifle', inChest(-.172, 1.147 + .026 * drive + .011 * absorb, .282 + .032 * drive),
          chestDir(.76, .43 - .103 * lag, .31), { R: 0, L: .349 }, poles);
      });
    } else if (clip === 'idle') {
      const p = PI2 * t / CLIPS.idle.T;
      const [inspect, scan] = curve([[0, 0, 0], [2, 0, .59], [3.1, 0, .53], [4.4, 0, 0],
        [5.5, 0, -.14], [6.46, 1, -.12], [7.68, .98, .12], [8.83, 0, .03], [10.26, 0, -.61], [12, 0, 0]], t);
      stand(K, t, CLIPS.idle.T, { feet: [[.155, .075, .18], [-.128, -.09, .47]], yaw: -.24, sway: .03, lean: .073 * inspect });
      look(.048 + .57 * inspect, scan, -.071 * Math.sin(p));
      hold('rifle', inChest(-.171, .983 + .219 * inspect, .227 + .056 * inspect),
        chestDir(.84, .17 + .045 * Math.sin(3 * p) - .17 * inspect, .17), { R: 0, L: .386 }, poles, -.63 * inspect);
    } else fall(t);
  };
}
