// Procedural skinned-style explorer character with visible armour tiers, held gear and a full run/swim/ride rig.
import * as THREE from 'three';
import { clamp, lerp, damp } from '../core/Utils.js';
import { getItem } from '../items/ItemDatabase.js';

const ARMOR_COLORS = {
  hide: { color: '#8a5d3b', rough: 0.9, metal: 0.0 },
  fur: { color: '#c8b48c', rough: 0.95, metal: 0.0 },
  chitin: { color: '#4f7a68', rough: 0.55, metal: 0.15 },
  iron: { color: '#9fa9b3', rough: 0.4, metal: 0.75 },
  obsidian: { color: '#41356b', rough: 0.28, metal: 0.45 },
  shield: { color: '#8a6238', rough: 0.8, metal: 0.05 },
};

function mat(color, rough = 0.8, metal = 0.0, emissive = 0x000000, ei = 0) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, emissive: new THREE.Color(emissive), emissiveIntensity: ei });
}

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function createHumanoid() {
  const skin = mat('#d2a077', 0.82);
  const cloth = mat('#3f7d70', 0.88);
  const leather = mat('#6f5137', 0.86);
  const dark = mat('#2c2a2a', 0.9);
  const hair = mat('#3a2a1d', 0.92);

  const group = new THREE.Group();
  group.name = 'explorer';
  const hips = new THREE.Group(); hips.position.y = 0.94; group.add(hips);

  // Legs
  const makeLeg = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(0.13 * side, 0, 0); hips.add(pivot);
    const thigh = mesh(new THREE.CapsuleGeometry(0.095, 0.28, 4, 8), cloth, 0, -0.22, 0); thigh.scale.set(1, 1, 1.05); pivot.add(thigh);
    const shinPivot = new THREE.Group(); shinPivot.position.set(0, -0.45, 0); pivot.add(shinPivot);
    const shin = mesh(new THREE.CapsuleGeometry(0.08, 0.26, 4, 8), skin, 0, -0.2, 0); shinPivot.add(shin);
    const wrap = mesh(new THREE.CylinderGeometry(0.092, 0.085, 0.16, 8), leather, 0, -0.27, 0); shinPivot.add(wrap);
    const foot = mesh(new THREE.BoxGeometry(0.16, 0.11, 0.3), leather, 0, -0.405, -0.06); shinPivot.add(foot);
    return { pivot, shinPivot, thigh, shin, foot };
  };
  const legL = makeLeg(-1), legR = makeLeg(1);

  // Spine & torso
  const spine = new THREE.Group(); spine.position.y = 0; hips.add(spine);
  const pelvis = mesh(new THREE.BoxGeometry(0.38, 0.22, 0.25), leather, 0, 0.02, 0); spine.add(pelvis);
  const belt = mesh(new THREE.BoxGeometry(0.41, 0.07, 0.27), mat('#c9a05a', 0.5, 0.3), 0, 0.1, 0); spine.add(belt);
  const torso = mesh(new THREE.CapsuleGeometry(0.19, 0.3, 5, 10), cloth, 0, 0.4, 0); torso.scale.set(1.22, 1.0, 0.82); spine.add(torso);
  const chestPlate = mesh(new THREE.BoxGeometry(0.44, 0.34, 0.29), mat('#7a5a3c', 0.85), 0, 0.46, -0.01); spine.add(chestPlate);
  const strap = mesh(new THREE.BoxGeometry(0.07, 0.62, 0.3), leather, 0.05, 0.4, 0.0); strap.rotation.z = 0.55; spine.add(strap);
  const backRoll = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 8), mat('#8c7a5c', 0.95), 0, 0.44, 0.19); backRoll.rotation.z = Math.PI / 2; spine.add(backRoll);
  const collar = mesh(new THREE.TorusGeometry(0.175, 0.055, 6, 12), cloth, 0, 0.72, 0); collar.rotation.x = Math.PI / 2; collar.scale.set(1.05, 1, 0.95); spine.add(collar);

  // Head
  const headPivot = new THREE.Group(); headPivot.position.y = 0.78; spine.add(headPivot);
  const neck = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 8), skin, 0, 0.02, 0); headPivot.add(neck);
  const head = mesh(new THREE.SphereGeometry(0.185, 14, 12), skin, 0, 0.2, 0); head.scale.set(0.92, 1.08, 0.96); headPivot.add(head);
  const hairCap = mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, 0, 0.215, 0.022); hairCap.scale.set(0.94, 1.08, 1.0); headPivot.add(hairCap);
  const ponytail = mesh(new THREE.ConeGeometry(0.075, 0.38, 7), hair, 0, 0.06, 0.2); ponytail.rotation.x = 2.75; headPivot.add(ponytail);
  const brow = mesh(new THREE.BoxGeometry(0.22, 0.035, 0.06), mat('#a67a58', 0.85), 0, 0.24, -0.158); headPivot.add(brow);
  const eyeMat = mat('#1c1712', 0.4);
  const eyeL = mesh(new THREE.SphereGeometry(0.027, 6, 5), eyeMat, -0.075, 0.205, -0.168); headPivot.add(eyeL);
  const eyeR = mesh(new THREE.SphereGeometry(0.027, 6, 5), eyeMat, 0.075, 0.205, -0.168); headPivot.add(eyeR);
  const nose = mesh(new THREE.ConeGeometry(0.04, 0.09, 5), mat('#c4926b', 0.85), 0, 0.165, -0.185); nose.rotation.x = -Math.PI / 2; headPivot.add(nose);

  // Arms
  const makeArm = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(0.3 * side, 0.64, 0); spine.add(pivot);
    const shoulder = mesh(new THREE.SphereGeometry(0.115, 9, 8), cloth, 0, 0, 0); shoulder.scale.set(1.05, 0.9, 0.95); pivot.add(shoulder);
    const upper = mesh(new THREE.CapsuleGeometry(0.078, 0.2, 4, 8), skin, 0, -0.17, 0); pivot.add(upper);
    const elbow = new THREE.Group(); elbow.position.set(0, -0.33, 0); pivot.add(elbow);
    const fore = mesh(new THREE.CapsuleGeometry(0.068, 0.2, 4, 8), skin, 0, -0.14, 0); elbow.add(fore);
    const bracer = mesh(new THREE.CylinderGeometry(0.083, 0.076, 0.17, 8), leather, 0, -0.23, 0); elbow.add(bracer);
    const hand = mesh(new THREE.SphereGeometry(0.078, 8, 7), skin, 0, -0.35, 0); hand.scale.set(0.95, 1.1, 1.05); elbow.add(hand);
    return { pivot, elbow, upper, fore, hand };
  };
  const armL = makeArm(-1), armR = makeArm(1);
  // Default relaxed arm pose
  armL.pivot.rotation.z = -0.1; armR.pivot.rotation.z = 0.1;
  armL.elbow.rotation.x = -0.18; armR.elbow.rotation.x = -0.22;

  // ---- Armour overlays ----
  const gear = {};
  // Helm
  const helm = new THREE.Group();
  const helmMat = mat('#9fa9b3', 0.4, 0.75);
  const helmDome = mesh(new THREE.SphereGeometry(0.215, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), helmMat, 0, 0.225, 0.01); helmDome.scale.set(0.96, 1.04, 1.03); helm.add(helmDome);
  const helmBand = mesh(new THREE.TorusGeometry(0.192, 0.035, 6, 14), mat('#6b5a45', 0.6, 0.3), 0, 0.245, 0); helmBand.rotation.x = Math.PI / 2; helmBand.scale.set(0.96, 1.02, 1); helm.add(helmBand);
  const helmCrest = mesh(new THREE.BoxGeometry(0.045, 0.14, 0.34), mat('#b5533c', 0.8), 0, 0.42, 0.03); helm.add(helmCrest);
  const helmNose = mesh(new THREE.BoxGeometry(0.045, 0.16, 0.04), helmMat, 0, 0.19, -0.195); helm.add(helmNose);
  helm.visible = false; headPivot.add(helm); gear.head = helm;
  // Chest
  const chest = new THREE.Group();
  const cuirass = mesh(new THREE.CylinderGeometry(0.27, 0.235, 0.5, 10, 1, false, Math.PI * 0.22, Math.PI * 1.56), helmMat, 0, 0.42, 0); cuirass.scale.set(1.08, 1, 0.82); chest.add(cuirass);
  const pauldronL = mesh(new THREE.SphereGeometry(0.14, 9, 7), helmMat, -0.335, 0.65, 0); pauldronL.scale.set(1.1, 0.72, 1.05); chest.add(pauldronL);
  const pauldronR = mesh(new THREE.SphereGeometry(0.14, 9, 7), helmMat, 0.335, 0.65, 0); pauldronR.scale.set(1.1, 0.72, 1.05); chest.add(pauldronR);
  const chestRidge = mesh(new THREE.BoxGeometry(0.11, 0.46, 0.05), mat('#d8c48a', 0.45, 0.5), 0, 0.43, -0.225); chest.add(chestRidge);
  chest.visible = false; spine.add(chest); gear.chest = chest;
  // Legs (greaves + tassets)
  const legs = new THREE.Group();
  const tassetL = mesh(new THREE.BoxGeometry(0.17, 0.28, 0.06), helmMat, -0.13, 0.03, -0.145); tassetL.rotation.x = 0.06; legs.add(tassetL);
  const tassetR = mesh(new THREE.BoxGeometry(0.17, 0.28, 0.06), helmMat, 0.13, 0.03, -0.145); tassetR.rotation.x = 0.06; legs.add(tassetR);
  hips.add(legs); gear.legs = legs;
  const greaveL = mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.32, 8, 1, false, Math.PI * 0.55, Math.PI * 0.9), helmMat, 0, -0.23, -0.015); legL.shinPivot.add(greaveL);
  const greaveR = mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.32, 8, 1, false, Math.PI * 0.55, Math.PI * 0.9), helmMat, 0, -0.23, -0.015); legR.shinPivot.add(greaveR);
  legs.visible = false; greaveL.visible = false; greaveR.visible = false;
  gear.legs.userData = { greaves: [greaveL, greaveR] };
  // Hands (gauntlets)
  const hands = new THREE.Group();
  const gauntL = mesh(new THREE.BoxGeometry(0.15, 0.18, 0.14), helmMat, 0, -0.34, 0); armL.elbow.add(gauntL);
  const gauntR = mesh(new THREE.BoxGeometry(0.15, 0.18, 0.14), helmMat, 0, -0.34, 0); armR.elbow.add(gauntR);
  gauntL.visible = gauntR.visible = false; hands.visible = false; gear.hands = { group: hands, parts: [gauntL, gauntR] };
  // Feet (boots)
  const boots = new THREE.Group();
  const bootL = mesh(new THREE.BoxGeometry(0.19, 0.24, 0.33), helmMat, 0, -0.35, -0.06); legL.shinPivot.add(bootL);
  const bootR = mesh(new THREE.BoxGeometry(0.19, 0.24, 0.33), helmMat, 0, -0.35, -0.06); legR.shinPivot.add(bootR);
  bootL.visible = bootR.visible = false; boots.visible = false; gear.feet = { group: boots, parts: [bootL, bootR] };
  // Offhand shield
  const shield = new THREE.Group();
  const disc = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 16), mat('#8a6238', 0.8, 0.05), 0, 0, 0); disc.rotation.x = Math.PI / 2; shield.add(disc);
  const rim = mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 18), mat('#5d6066', 0.45, 0.6), 0, 0, 0); shield.add(rim);
  const boss = mesh(new THREE.SphereGeometry(0.12, 10, 8), mat('#c9a04c', 0.35, 0.8), 0, 0, -0.07); boss.scale.z = 0.6; shield.add(boss);
  const band1 = mesh(new THREE.BoxGeometry(0.8, 0.05, 0.075), mat('#5d4a36', 0.7), 0, 0, -0.02); band1.rotation.z = 0.78; shield.add(band1);
  shield.position.set(0, -0.3, -0.14); shield.rotation.set(Math.PI / 2, 0.25, 0); shield.visible = false;
  armL.elbow.add(shield); gear.offhand = shield;

  // Gear materials list to re-colour per armour tier
  const gearMats = [helmMat, mat('#6b5a45', 0.6, 0.3), mat('#b5533c', 0.8), mat('#d8c48a', 0.45, 0.5)];
  const shieldMats = { wood: shield.children[0].material, rim: rim.material, boss: boss.material };

  // Held item anchor in right hand
  const held = new THREE.Group(); held.position.set(0, -0.36, -0.02); armR.elbow.add(held);
  let heldMesh = null; let heldItemId = null;

  const rig = {
    group, hips, spine, headPivot, head, torso, legL, legR, armL, armR, shield, gear, held, skin, cloth,
    walkPhase: 0, moveBlend: 0, crouchBlend: 0, swimBlend: 0, rideBlend: 0, attackT: 0, hurtT: 0, poseLock: 0,
    baseHipY: 0.94,
  };

  rig.setArmor = (equipment) => {
    if (!equipment) return;
    const tierOf = (slotKey) => { const it = equipment.item(slotKey); return it && it.tier ? it.tier : null; };
    const t = { head: tierOf('head'), chest: tierOf('chest'), legs: tierOf('legs'), hands: tierOf('hands'), feet: tierOf('feet') };
    const apply = (tier) => {
      const c = ARMOR_COLORS[tier] || ARMOR_COLORS.iron;
      return { color: new THREE.Color(c.color), rough: c.rough, metal: c.metal };
    };
    // helm
    helm.visible = !!t.head;
    if (t.head) { const s = apply(t.head); gearMats[0].color.copy(s.color); gearMats[0].roughness = s.rough; gearMats[0].metalness = s.metal; gearMats[1].color.set(t.head === 'obsidian' ? '#8d6fe0' : t.head === 'chitin' ? '#7ab59d' : '#b8863f'); }
    // chest
    chest.visible = !!t.chest;
    if (t.chest) {
      const s = apply(t.chest);
      const cm = cuirass.material; cm.color.copy(s.color); cm.roughness = s.rough; cm.metalness = s.metal;
      pauldronL.material = cm; pauldronR.material = cm;
    }
    // legs
    const hasLegs = !!t.legs;
    legs.visible = hasLegs; greaveL.visible = hasLegs; greaveR.visible = hasLegs;
    if (hasLegs) {
      const s = apply(t.legs);
      for (const m of [tassetL, tassetR, greaveL, greaveR]) { m.material.color.copy(s.color); m.material.roughness = s.rough; m.material.metalness = s.metal; }
    }
    // hands
    const hasHands = !!t.hands; gauntL.visible = gauntR.visible = hasHands;
    if (hasHands) { const s = apply(t.hands); for (const m of [gauntL, gauntR]) { m.material.color.copy(s.color); m.material.roughness = s.rough; m.material.metalness = s.metal; } }
    // feet
    const hasFeet = !!t.feet; bootL.visible = bootR.visible = hasFeet;
    if (hasFeet) { const s = apply(t.feet); for (const m of [bootL, bootR]) { m.material.color.copy(s.color); m.material.roughness = s.rough; m.material.metalness = s.metal; } }
    // shield
    const off = equipment.item('offhand');
    shield.visible = !!off;
  };

  rig.setHeld = (itemId) => {
    if (itemId === heldItemId) return;
    heldItemId = itemId;
    if (heldMesh) { held.remove(heldMesh); heldMesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); heldMesh = null; }
    if (!itemId) return;
    const it = getItem(itemId); if (!it) return;
    const g = new THREE.Group();
    const kind = it.weapon?.kind || it.toolType || (it.icon === 'torch' ? 'torch' : '');
    const wood = mat('#8a653f', 0.85), metal = mat('#c2cbd3', 0.35, 0.8), flint = mat('#6b7480', 0.6, 0.1);
    if (itemId === 'torch') {
      g.add(mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.62, 6), wood, 0, 0.05, 0));
      const wrap = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 7), mat('#4a3524', 0.9), 0, 0.34, 0); g.add(wrap);
      const flame = mesh(new THREE.ConeGeometry(0.075, 0.28, 6), mat('#ffb347', 0.4, 0, 0xff8a2a, 2.4), 0, 0.52, 0); g.add(flame);
      g.rotation.x = 0.35;
    } else if (itemId === 'spear' || itemId === 'pike') {
      const len = itemId === 'pike' ? 2.1 : 1.8, m = it.rarity === 'common' ? flint : metal;
      g.add(mesh(new THREE.CylinderGeometry(0.026, 0.03, len, 7), wood, 0, 0.42, 0));
      const tip = mesh(new THREE.ConeGeometry(0.075, 0.38, 6), m, 0, len * 0.5 + 0.55, 0); g.add(tip);
      const lash = mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.12, 7), mat('#c9b68a', 0.9), 0, len * 0.5 + 0.31, 0); g.add(lash);
      g.rotation.x = 0.55;
    } else if (itemId === 'sword') {
      g.add(mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.2, 6), mat('#4a3626', 0.9), 0, -0.02, 0));
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.07), mat('#c9a04c', 0.35, 0.8), 0, 0.1, 0));
      g.add(mesh(new THREE.BoxGeometry(0.075, 0.95, 0.022), metal, 0, 0.6, 0));
      const tip = mesh(new THREE.ConeGeometry(0.054, 0.2, 4), metal, 0, 1.16, 0); tip.rotation.y = Math.PI / 4; g.add(tip);
      g.rotation.x = 0.65;
    } else if (itemId === 'club') {
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.95, 7), wood, 0, 0.38, 0));
      g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), wood, 0, 0.9, 0));
      g.rotation.x = 0.6;
    } else if (itemId === 'stone_pickaxe' || itemId === 'metal_pickaxe') {
      g.add(mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.95, 6), wood, 0, 0.32, 0));
      const head = mesh(new THREE.BoxGeometry(0.62, 0.09, 0.085), itemId === 'metal_pickaxe' ? metal : flint, 0, 0.74, 0); head.rotation.z = 0.08; g.add(head);
      const tipL = mesh(new THREE.ConeGeometry(0.055, 0.17, 4), itemId === 'metal_pickaxe' ? metal : flint, -0.36, 0.72, 0); tipL.rotation.z = Math.PI / 2 - 0.15; g.add(tipL);
      g.rotation.x = 0.55;
    } else if (itemId === 'stone_hatchet' || itemId === 'metal_hatchet') {
      g.add(mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.7, 6), wood, 0, 0.22, 0));
      const head = mesh(new THREE.BoxGeometry(0.28, 0.22, 0.07), itemId === 'metal_hatchet' ? metal : flint, -0.11, 0.58, 0); head.rotation.z = -0.12; g.add(head);
      g.rotation.x = 0.55;
    } else if (itemId === 'bow') {
      const curve = new THREE.TorusGeometry(0.52, 0.022, 5, 18, Math.PI * 0.92); curve.rotateZ(Math.PI * 0.04);
      const arc = new THREE.Mesh(curve, wood); arc.position.y = 0.36; arc.rotation.y = Math.PI / 2; g.add(arc);
      const str = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.94, 4), mat('#e6dcc0', 0.9), 0, 0.36, 0.1); str.rotation.x = 0.09; g.add(str);
      g.rotation.x = -0.15; g.rotation.z = 0.2;
    } else if (itemId === 'crossbow') {
      g.add(mesh(new THREE.BoxGeometry(0.085, 0.85, 0.09), wood, 0, 0.25, 0));
      const bow = mesh(new THREE.BoxGeometry(1.0, 0.06, 0.07), metal, 0, 0.62, -0.06); g.add(bow);
      g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 5), mat('#d9d2bc', 0.8), 0, 0.24, 0.06));
      g.rotation.x = 0.5;
    } else if (itemId === 'rifle') {
      g.add(mesh(new THREE.BoxGeometry(0.075, 0.55, 0.1), wood, 0, -0.05, 0.05));
      g.add(mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.05, 8), mat('#4c5157', 0.35, 0.8), 0, 0.58, -0.01));
      g.add(mesh(new THREE.BoxGeometry(0.03, 0.12, 0.05), metal, 0, 0.44, -0.08));
      g.rotation.x = 0.55;
    } else if (itemId === 'slingshot') {
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.24, 6), wood, 0, 0.0, 0));
      for (const sx of [-1, 1]) { const fork = mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.3, 5), wood, sx * 0.07, 0.24, 0); fork.rotation.z = -sx * 0.35; g.add(fork); }
      g.rotation.x = 0.35;
    } else if (itemId === 'torch_bundle' || it.icon === 'lantern') {
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 8), mat('#4c5157', 0.4, 0.7), 0, 0.1, 0));
      g.add(mesh(new THREE.BoxGeometry(0.11, 0.17, 0.11), mat('#ffd27a', 0.3, 0, 0xffb347, 1.8), 0, 0.29, 0));
      g.add(mesh(new THREE.ConeGeometry(0.08, 0.07, 8), mat('#3a3d40', 0.5, 0.6), 0, 0.41, 0));
      g.rotation.x = 0.2;
    } else if (itemId === 'spyglass') {
      g.add(mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.42, 10), mat('#b08c5e', 0.4, 0.5), 0, 0.16, 0)); g.rotation.x = 0.9;
    } else if (kind === 'melee') {
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 6), wood, 0, 0.2, 0)); g.rotation.x = 0.55;
    } else {
      return;
    }
    heldMesh = g; held.add(g);
  };

  group.userData.rig = rig;
  return rig;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function animateHumanoid(rig, dt, st = {}) {
  const speed = st.speed || 0;
  const moving = speed > 0.15;
  rig.moveBlend = damp(rig.moveBlend, moving && st.onGround !== false ? clamp(speed / 5.2, 0.35, 1.25) : 0, 9, dt);
  rig.crouchBlend = damp(rig.crouchBlend, st.crouching ? 1 : 0, 10, dt);
  rig.swimBlend = damp(rig.swimBlend, st.swimming ? 1 : 0, 7, dt);
  rig.rideBlend = damp(rig.rideBlend, st.riding ? 1 : 0, 9, dt);
  if (rig.attackT > 0) rig.attackT = Math.max(0, rig.attackT - dt * 4.2);
  rig.hurtT = damp(rig.hurtT, 0, 5, dt);

  const phase = (rig.walkPhase += dt * (moving ? 2.6 + speed * 1.55 : 0));
  const mv = rig.moveBlend;
  const sw = Math.sin(phase), cw = Math.cos(phase);
  const idle = Math.sin(performance.now() * 0.0016) * 0.012;

  // Reset core pose values smoothly.
  const crouch = rig.crouchBlend, swim = rig.swimBlend, ride = rig.rideBlend;
  const airborne = st.onGround === false && !swim && !ride;

  // Hips height: lower when crouching / riding.
  rig.hips.position.y = rig.baseHipY - crouch * 0.32 - ride * 0.04 + (moving && !swim ? Math.abs(Math.sin(phase)) * 0.035 * mv : 0) + idle;
  rig.hips.rotation.set(0, 0, 0);
  rig.spine.rotation.x = -(0.06 * mv + crouch * 0.34 + (st.sprinting ? 0.12 : 0)) + swim * 0.1;
  rig.spine.rotation.y = sw * 0.07 * mv * (1 - swim);
  rig.spine.rotation.z = 0;
  rig.headPivot.rotation.x = 0.05 * mv + crouch * 0.22 - (st.aiming ? 0.08 : 0);

  if (swim > 0.02) {
    // Prone swimming: rotate whole figure forward at the hips.
    rig.hips.rotation.x = -1.18 * swim;
    rig.hips.position.y = rig.baseHipY - 0.28 * swim;
    rig.spine.rotation.x = 0.1;
    rig.headPivot.rotation.x = 0.95 * swim;
  }
  if (airborne) {
    rig.legL.pivot.rotation.x = lerp(rig.legL.pivot.rotation.x, -0.35, 0.2);
    rig.legR.pivot.rotation.x = lerp(rig.legR.pivot.rotation.x, 0.25, 0.2);
    rig.armL.pivot.rotation.x = lerp(rig.armL.pivot.rotation.x, -0.5, 0.15);
    rig.armR.pivot.rotation.x = lerp(rig.armR.pivot.rotation.x, -0.4, 0.15);
  }

  // Legs
  const legAmp = (st.sprinting ? 0.95 : 0.72) * mv * (1 - swim) * (1 - ride * 0.85);
  const crouchBend = crouch * 0.85;
  rig.legL.pivot.rotation.x = sw * legAmp - crouch * 0.55 - ride * 0.55 + swim * Math.sin(phase * 1.6) * 0.25;
  rig.legR.pivot.rotation.x = -sw * legAmp - crouch * 0.55 - ride * 0.55 - swim * Math.sin(phase * 1.6) * 0.25;
  rig.legL.shinPivot.rotation.x = Math.max(0, -cw * 0.85 * mv) + crouchBend + ride * 0.75;
  rig.legR.shinPivot.rotation.x = Math.max(0, cw * 0.85 * mv) + crouchBend + ride * 0.75;
  rig.legL.pivot.rotation.z = -ride * 0.28 + swim * 0.05;
  rig.legR.pivot.rotation.z = ride * 0.28 - swim * 0.05;

  // Arms: swing opposite to legs
  const armAmp = 0.62 * mv * (1 - swim * 0.6);
  let armLx = -sw * armAmp + Math.sin(phase * 1.4) * 0.6 * swim - 0.05;
  let armRx = sw * armAmp - 0.08;
  let elbowL = -0.18 - Math.max(0, sw) * 0.55 * mv - swim * 0.6;
  let elbowR = -0.22 - Math.max(0, -sw) * 0.55 * mv - swim * 0.6;

  if (st.aiming || st.holdingRanged) {
    armRx = -1.25 - (st.pitch || 0) * 0.6; elbowR = -0.12; armR.pivot.rotation.z = -0.08;
    rig.armR.pivot.rotation.x = armRx; rig.armR.elbow.rotation.x = elbowR;
  }
  if (swim > 0.3) {
    armLx = -Math.PI * (0.55 + Math.sin(phase * 1.6) * 0.45);
    armRx = -Math.PI * (0.55 - Math.sin(phase * 1.6) * 0.45);
    rig.armL.pivot.rotation.z = -0.35; rig.armR.pivot.rotation.z = 0.35;
  } else if (ride > 0.3) {
    armLx = -0.95; armRx = -0.95; elbowL = -0.45; elbowR = -0.45;
    rig.armL.pivot.rotation.z = -0.25; rig.armR.pivot.rotation.z = 0.25;
  } else if (!(st.aiming || st.holdingRanged)) {
    rig.armL.pivot.rotation.z = -0.1 - airborne * 0.2; rig.armR.pivot.rotation.z = 0.1 + airborne * 0.2;
  }
  rig.armL.pivot.rotation.x = armLx;
  if (!(st.aiming || st.holdingRanged)) rig.armR.pivot.rotation.x = armRx - (airborne ? 0.5 : 0);
  rig.armL.elbow.rotation.x = elbowL;
  if (!(st.aiming || st.holdingRanged)) rig.armR.elbow.rotation.x = elbowR;

  // Attack swing overlay
  if (rig.attackT > 0) {
    const t = 1 - rig.attackT; // 0..1
    const swing = Math.sin(Math.min(1, t * 1.35) * Math.PI);
    rig.armR.pivot.rotation.x = -2.25 + swing * 1.75;
    rig.armR.pivot.rotation.z = 0.28 - swing * 0.62;
    rig.armR.elbow.rotation.x = -0.35 - swing * 0.35;
    rig.spine.rotation.y += -0.35 + swing * 0.7;
  }
  // Block / shield raise
  if (st.blocking) {
    rig.armL.pivot.rotation.x = -1.35; rig.armL.elbow.rotation.x = -0.9; rig.armL.pivot.rotation.z = -0.3;
    rig.shield.rotation.set(Math.PI / 2 - 0.2, 0.1, 0.45);
  } else {
    rig.shield.rotation.set(Math.PI / 2, 0.25, 0);
  }
  // Hurt flinch
  if (rig.hurtT > 0.01) { rig.spine.rotation.x += rig.hurtT * 0.25; rig.headPivot.rotation.x -= rig.hurtT * 0.2; }
  // Dead handled by hiding the model externally.
}
