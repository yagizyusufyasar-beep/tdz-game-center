// Fixed bayonet. The right hand drives the stock, the forward hand steers the blade.
import { PI2, RUN, stand, soldierRun, rearFoot } from './ortak.js';

const CHARGE = { ...RUN, stride: 3.04, drop: .099, bob: .031, lean: .155, twist: .083, wide: .076 };
export const CLIPS = {
  idle: { T: 12.8, n: 96 }, ready: { T: 2.68, n: 36 },
  walk: { T: .556, stride: CHARGE.stride, n: 40 },
  attack: { T: 1.4, n: 40 }, die: { T: 1.56, n: 40, once: true }
};

// Pelvis xyz and yaw, turn above belt, lean, rear heel, then lock position and barrel direction.
// Draw back against the rear leg. The belt starts forward before the arms extend.
const DRIVE = [
  [0,    .055,-.185, .248,-.32,-.17,.355,.87, -.211,1.086,.486,.182,.092],
  [.065, .062,-.19,  .25, -.34,-.17,.36, .89, -.21, 1.062,.474,.18, .082],
  [.19,  .03, -.152, .145,-.41,-.19,.255,.48, -.253,1.031,.25, .26, .19],
  [.39, -.026,-.118,-.009,-.44,-.23,.143,.04, -.287,1.066,.016,.394,.37],
  [.59, -.032,-.094,-.045,-.41,-.23,.104,0,   -.26, 1.129,.004,.356,.32],
  [.89,  .002,-.105, .008,-.39,-.21,.162,0,   -.25, 1.102,.095,.31, .241],
  [1.08,-.044,-.14, -.063,-.49,-.27,.142,0,   -.314,1.017,-.08,.39, .212],
  [1.18,-.055,-.17, -.061,-.45,-.34,.161,.09, -.351,.979,-.165,.45, .18],
  [1.27, .001,-.175, .076,-.37,-.32,.258,.49, -.285,1.006,.044,.35, .129],
  [1.35, .046,-.184, .215,-.32,-.21,.344,.8,  -.23, 1.064,.38, .23, .10]
];

export function animate(K) {
  const { B, V3, THREE, curve, ss, hipsAt, sync, plant, hold, put, inChest, chestDir } = K;
  const elbows = { R: new V3(-.84,-.49,-1), L: new V3(.43,-1,-.46) };
  const carry = (p,d) => {
    hold('rifle',p,d,{L:.396},elbows,-.13);
    // Palm above the stock, including the instant the elbow draws behind the belt.
    K.reach('R',p.clone().add(new V3(-.059,.069-.061*ss(.16,.48,p.z),-.033)),elbows.R);
  };
  function brace(x,y,z,hip,turn,lean,heel) {
    hipsAt(x,y,z);
    B.hips.rotation.set(lean*.38,hip,0);
    B.spine.rotation.set(lean*.36,turn*.62,-.035);
    B.chest.rotation.set(lean*.26,turn*.38,.055);
    B.head.rotation.set(-lean*.81,-hip-turn,-.045);
    K.posture();
    sync();
    plant('L',.153,.001,.283,0,.07);
    rearFoot(K,-.177,-.281,Math.max(heel,0),.45,.115);
    sync();
  }
  function fall(t) {
    // Stumble onto the knees. The right shoulder drops and the trailing boots kick up.
    const [y,z,pitch,thigh,knee,chin] = curve([
      [0,-.10,0,.09,-.31,.64,-.09], [.16,-.14,-.066,-.12,-.3,.83,-.21],
      [.34,-.268,.022,.25,-.19,1.18,.23], [.57,-.381,.21,.48,.05,1.45,.32],
      [.68,-.395,.28,.62,.23,1.32,.08], [.87,-.586,.47,1.05,.82,.87,-.13],
      [1.035,-.776,.636,1.53,1.37,.61,.02], [1.135,-.758,.663,1.47,1.32,.81,-.09],
      [1.365,-.777,.684,1.54,1.42,.124,-.04], [1.49,-.777,.684,1.54,1.42,.124,-.04]
    ],t);
    const buckle = ss(.12,.56,t), prone = ss(.61,1.035,t), slip = ss(.17,.34,t);
    hipsAt(-.033+.115*buckle,y,z);
    B.hips.rotation.set(pitch,-.33*(1-buckle),.055*buckle);
    B.spine.rotation.set(.052+.12*prone,-.15*(1-buckle),.06*(1-prone));
    B.head.rotation.set(chin,.44+.66*prone,-.04);
    sync();
    if (slip < 1) carry(new V3(-.263-.04*slip,1.204+y,z+.064+.08*slip),new V3(.336,.31-.15*slip,1));
    const bend = (b,x,y,z,w) => b.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z)),w);
    for (const s of [1,-1]) {
      const k = s > 0 ? 'L' : 'R', fold = ss(.19,.56,t);
      if (fold < 1) plant(k,s*.16,.01+(s > 0 ? .225 : .073)*(ss(.205,.34,t)-ss(.34,.464,t)),s*.28,fold*1.28,s > 0 ? .07 : .45);
      bend(B['thigh'+k],thigh-pitch,0,s*.05,fold);
      bend(B['shin'+k],knee + (s > 0 ? .83 : .56)*(ss(.15,.32,t)-ss(.32,.557,t)),0,0,fold);
      bend(B['foot'+k],.79-.18*prone,0,s*.34,fold);
      const brace = ss(.55,1.06,t);
      bend(B['arm'+k],-.34+(s > 0 ? .37 : .32)*brace,s > 0 ? .168*brace : 0,s*(.12+(s > 0 ? 1.32 : .19)*brace),slip);
      bend(B['fore'+k],-1.04+.75*ss(.57,1.071,t),0,0,slip);
      bend(B['hand'+k],0,0,0,slip);
    }
    sync();
    if (t > .17) {
      const a = ss(.17,.73,t), b = ss(.22,.754,t), bounce = ss(.754,.802,t)-ss(.802,.92,t);
      put('rifle',new V3(-.264-.506*a,1.055-1.025*b+.061*bounce,.001+.35*a),
        new V3(.336-.45*a,.31*(1-b)-.025*bounce,1),new V3(a,1-a,0));
    }
  }
  return (clip,t) => {
    const p = t / CLIPS[clip].T, w = Math.sin(PI2*p);
    if (clip === 'idle') {
      // Stand at ease with the heel of the stock grounded. Inspect the socket and return to watch.
      const check = ss(3.46,4.64,t)-ss(5.87,7.15,t), glance = ss(8.8,9.36,t)-ss(10.3,11.37,t);
      stand(K,t,CLIPS.idle.T,{feet:[[.151,.018,.16],[-.153,-.021,.22]],yaw:.14,sway:.025,lean:.052*check});
      B.head.rotation.set(-.148*check+.01*w,-.4*check+.69*glance-.05,.08*check);
      K.relax('L');
      sync();
      const d = new V3(.034+.226*check,1,.05+.18*check+.02*w).normalize();
      // Pivot on the low corner of the butt plate as the barrel inclines.
      const up = new V3(0,d.z,-d.y).normalize(), right = new V3().crossVectors(up,d);
      const lock = new V3(-.323,.002,.39).addScaledVector(d,.492).addScaledVector(up,.172).addScaledVector(right,-.021);
      hold('rifle',lock,d,{R:.564+.19*check},elbows);
    } else if (clip === 'walk') {
      const absorb = Math.cos(PI2*(2*p-.04));
      soldierRun(K,p,.103,CHARGE,(drive,lag)=>hold('rifle',inChest(-.21,1.116+.012*absorb+.029*drive,.295+.028*drive),
        chestDir(.84,.59-.10*lag+.018*absorb,.34-.043*lag),{R:0,L:.396},elbows,-.13));
    } else if (clip === 'ready') {
      brace(-.012+.014*w,-.101-.007*w,.018*w,-.4,-.216,.14+.015*w,0);
      const follow = Math.sin(PI2*p-.25);
      carry(new V3(-.26,1.106+.016*follow,.063+.033*follow),new V3(.335,.284-.025*follow,1));
    } else if (clip === 'attack') {
      const [x,y,z,h,r,l,f,gx,gy,gz,dx,dy] = curve(DRIVE,t,CLIPS.attack.T);
      brace(x,y,z,h,r,l,f);
      carry(new V3(gx,gy,gz),new V3(dx,dy,1));
    } else fall(t);
  };
}
