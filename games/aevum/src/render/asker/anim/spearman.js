// Keep the point trained down the right-hand lane, even as the shoulders turn.
import { RUN, stand, PI2, soldierRun, rearFoot } from './ortak.js';

const RUNNING = { ...RUN, stride: 3.04, drop: .098, bob: .034, lean: .138, twist: .096, wide: .066, soleLift: .0045 };
export const CLIPS = {
  idle: { T: 14.4, n: 96 }, ready: { T: 2.4, n: 36 },
  walk: { T: .56, n: 40, stride: RUNNING.stride },
  attack: { T: 1.4, n: 40 }, die: { T: 1.46, n: 40, once: true }
};

// Time, pelvis x/drop/z, hip turn, shoulder turn, lean, rear heel,
// spear grip xyz and elevation, shield grip xyz and opening angle.
const THRUST = [
  [0,    .036,-.143, .184, .26, .34,.24,.64, -.26,1.22,.81, .01,  .31,1.16,.43,.84],
  [.065, .038,-.157, .19,  .25, .32,.25,.65, -.265, 1.20,.808,.005, .32,1.15,.44,.86],
  [.19, -.002,-.114, .106, .10, .09,.18,.36, -.265,1.17,.48, .075, .245,1.21,.46,.52],
  [.42, -.024,-.083,-.005,-.14,-.12,.09,.03, -.315,1.15,.1,  .14,  .17,1.24,.43,.14],
  [.69, -.006,-.076, .006,-.13,-.08,.12,0,   -.307,1.18,.16, .09,  .18,1.22,.42,.16],
  [.96,  .004,-.086, .018,-.16,-.13,.13,0,   -.30, 1.18,.145,.07,  .165,1.23,.45,.1],
  [1.15,-.04, -.118,-.068,-.26,-.23,.09,0,   -.383,1.107,-.102,.045, .135,1.28,.50,.04],
  [1.23,-.034,-.139,-.031,-.11,-.23,.11,.12, -.389,1.09,-.116,.012, .14,1.29,.51,.08],
  [1.32, .017,-.135, .124, .21, .10,.21,.49, -.327,1.148,.38, .008, .245,1.22,.49,.52]
];
export function animate(K) {
  const { B, V3, THREE, plant, hipsAt, sync, hold, wear, put, curve, ss, inChest } = K;
  const poles = { L: new V3(1, -.85, -.45), R: new V3(-1, -.88, -.72) };
  const board = (p, a) => wear('L', 'shield', p, new V3(Math.sin(a), 0, Math.cos(a)), new V3(0, 1, 0), poles.L);
  function guard([x,y,z,pitch, sx,sy,sz,angle]) {
    // Keep the butt outside the upper arm even in the deepest wind-up.
    const d = new V3(.18,pitch,1), p = new V3(x-.035,y,z);
    hold('spear',p,d,{R:0},{R:new V3(-.12,-1,-1.28)});
    board(new V3(sx,sy,sz), angle);
  }
  function fall(t) {
    // Buckle backwards, one knee still up. The rim lands before the shaft.
    const [y,z,pitch,nod,knee] = curve([
      [0,-.08,0,.05,-.1,.2], [.16,-.105,-.058,-.23,-.19,.3],
      [.38,-.29,-.142,-.31,.14,.7], [.62,-.594,-.28,-.59,.32,1.36],
      [.79,-.762,-.38,-1.03,.36,1.22], [.97,-.784,-.43,-1.57,.07,.86],
      [1.055,-.77,-.44,-1.49,.16,.72], [1.22,-.784,-.45,-1.56,.11,.66],
      [1.38,-.784,-.45,-1.56,.11,.66]
    ], t);
    hipsAt(-.025-.032*ss(.17,.62,t),y,z);
    B.hips.rotation.set(pitch,-.13 * (1 - ss(.16,.8,t)),0);
    B.spine.rotation.x = .09 * (1 - ss(.53,.98,t));
    B.head.rotation.set(nod, .39 * ss(.96,1.3,t), 0);
    sync();
    const bend = (b,x,y,z,w) => b.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z)), w);
    const free = ss(.19,.51,t), settle = ss(.65,1.16,t);
    if (free < 1) {
      hold('spear', inChest(-.345,1.15,.15), new V3(.11,.09,1), { R: 0 }, poles);
      board(inChest(.23,1.24,.41), .25);
    }
    for (const s of [1,-1]) {
      const k = s > 0 ? 'L' : 'R', a = knee * (s > 0 ? 1 : 1 - .54 * settle);
      const loose = s > 0 ? ss(.665,.89,t) : ss(.43,.72,t);
      const kick = s < 0 ? ss(.39,.55,t)-ss(.55,.67,t) : 0;
      if (loose < 1) plant(k,.14*s,.006+.006*ss(.35,.58,t)+.133*kick+.012*loose,.23*s,-.34*loose,s > 0 ? .14 : .52);
      bend(B['thigh'+k], -.54*a - .94*(1.56+pitch) - .162*kick + .049*ss(1.10,1.26,t),0,s*.054,loose);
      bend(B['shin'+k], a,0,0,loose);
      bend(B['foot'+k], -.14,0,s*.17,loose);
      bend(B['arm'+k], -.84 + .99*settle,s*(s > 0 ? .296 : .33)*settle,s*(.41 + (s > 0 ? .27 : .66)*settle),free);
      bend(B['fore'+k], -.75 + .6*settle,0,0,free);
      bend(B['hand'+k],0,0,0,free);
    }
    sync();
    if (t > .19) {
      const a = ss(.19,.83,t), b = ss(.19,.74,t), hit = ss(.74,.81,t)-ss(.81,.93,t);
      const spear = inChest(-.345,1.15,.15).lerp(new V3(-.856,.026,.26),a);
      const rim = inChest(.23,1.24,.41).lerp(new V3(.884,-.03,.385),b);
      rim.y += .026*hit;
      put('spear', spear, new V3(.11-.28*a,.09*(1-a),1));
      put('shield', rim, new V3(.25*(1-b),b,1-b),new V3(0,1-b,-b));
    }
  }
  return (clip,t) => {
    const p = t / CLIPS[clip].T, wave = Math.sin(PI2*p);
    if (clip === 'idle') {
      // Lean on the grounded butt, glance along the line, lift and reseat the shield.
      const look = ss(2,3.1,t)-ss(4.3,5.4,t), lift = ss(8,8.74,t)-ss(9.14,10.56,t);
      stand(K,t,CLIPS.idle.T,{feet:[[.135,.09,.21],[-.15,-.095,.42]],sole:.006,
        hips:[-.013-.015*lift,-.032-.012*lift,0],sway:.032,yaw:-.12});
      B.head.rotation.y += .66*look-.41*lift;
      B.head.rotation.x += .24*lift-.048*look;
      sync();
      const d = new V3(.044+.041*wave,1,.065-.12*look).normalize();
      hold('spear',new V3(-.388,.003,.124).addScaledVector(d,.9),d,{R:.265+.08*lift-.036*wave},poles);
      board(inChest(.295-.07*lift,1.01+.22*lift,.15+.16*lift),1.03-.52*lift);
    } else if (clip === 'ready') {
      const press = Math.sin(PI2*p+.52);
      stand(K,t,CLIPS.ready.T,{feet:[[.14,.23,.14],[-.14,-.23,.52]],sole:.006,
        hips:[-.007,-.082-.008*press,.023*press],yaw:-.28,lean:.118+.014*wave,sway:.014});
      guard([-.31,1.17-.011*wave,.14+.028*wave,.095-.024*wave,.18,1.23-.012*wave,.435+.014*wave,.16]);
    } else if (clip === 'walk') {
      soldierRun(K,p,.09,RUNNING,(drive,follow)=>{
        // The shaft stays in its lane. The wrist absorbs each landing before the point dips.
        const lag = Math.cos(PI2*(2*p+.025));
        hold('spear',inChest(-.324,1.105+.023*drive+.014*lag,.145+.105*drive),
          new V3(.05,.39+.036*lag+.054*follow,1),{R:0},{R:new V3(-.48,-1,-.89)});
        board(inChest(.255,1.205+.019*lag-.02*follow,.332-.051*follow),.52+.08*follow);
      });
    } else if (clip === 'attack') {
      const [x,y,z,h,r,l,heel,...g] = curve(THRUST,t,CLIPS.attack.T);
      hipsAt(x,y,z);
      B.hips.rotation.set(l*.23,h,0);
      B.spine.rotation.set(l*.51,r*.55,.02);
      B.chest.rotation.set(l*.26,r*.45,0);
      B.head.rotation.set(-l*.89,-h-r,0);
      sync();
      plant('L',.14,.006,.23,0,.14);
      rearFoot(K,-.14,-.23,Math.max(0,heel),.52,.09,.006);
      sync();
      guard(g);
    } else fall(t);
  };
}
