// Procedural creature models for all 13 body archetypes and 50+ silhouette features.
// Forward is -Z, root origin sits at the ground under the creature.
import * as THREE from 'three';
import { clamp, lerp, TAU } from '../core/Utils.js';

const GEO = {};
function geo(key, make) { return GEO[key] || (GEO[key] = make()); }
const sphereGeo = () => geo('sphere', () => new THREE.SphereGeometry(1, 12, 9));
const sphereLo = () => geo('sphereLo', () => new THREE.SphereGeometry(1, 8, 6));
const coneGeo = (seg = 7) => geo('cone' + seg, () => new THREE.ConeGeometry(1, 1, seg));
const boxGeo = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const cylGeo = (seg = 8) => geo('cyl' + seg, () => new THREE.CylinderGeometry(1, 1, 1, seg));
const torusGeo = (r = 0.5, tube = 0.12, arc = Math.PI * 2, rs = 6, ts = 16) => geo(`torus_${r}_${tube}_${arc}_${rs}_${ts}`, () => new THREE.TorusGeometry(r, tube, rs, ts, arc));

function mat(color, rough = 0.82, metal = 0.0, emissive = 0x000000, ei = 0) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, emissive: new THREE.Color(emissive), emissiveIntensity: ei });
}
function colorLum(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
function makePart(geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function buildCreatureModel(sp) {
  const U = sp.size;
  const C = sp.colors;
  const F = sp.features || [];
  const has = (f) => F.includes(f);
  const glowBright = colorLum(C.glow) > 0.3;
  const bodyType = sp.bodyType;

  const mPrimary = mat(C.primary, 0.84);
  const mSecondary = mat(C.secondary, 0.86);
  const mBelly = mat(C.belly, 0.82);
  const mAccent = mat(C.accent, 0.74);
  const mDark = mat('#221d1b', 0.9);
  const mIvory = mat('#eee4c8', 0.55);
  const eyeColor = glowBright ? C.glow : '#17130f';
  const mEye = mat(eyeColor, 0.3, 0, glowBright ? C.glow : 0x000000, glowBright ? 1.4 : 0);
  const glowMats = [];
  const mGlow = () => { const m = mat(C.glow, 0.4, 0.1, C.glow, 1.8); glowMats.push(m); return m; };
  const mFeather = mat(C.accent, 0.88);
  const mHorn = mat(C.accent, 0.62);
  const mClaw = mat(C.belly, 0.6);

  const group = new THREE.Group(); group.name = 'creature_' + sp.id;
  const body = new THREE.Group(); group.add(body);
  const model = {
    group, body, legs: [], arms: [], wingL: null, wingR: null,
    headPivot: new THREE.Group(), jaw: null, tail: null, tail2: null, neckPivot: null,
    tailTip: new THREE.Vector3(), headCenter: new THREE.Vector3(), bodyCenterY: 1, bodyR: 1, height: 2, length: 3, radius: 0.8,
    eyeMat: mEye, glowMats, sp, phase: 0,
  };

  // -------------------------------------------------------------------------
  // Leg builder (pivot at hip on root, extends down -Y)
  // -------------------------------------------------------------------------
  const addLeg = (x, hipY, z, len, thick, front, side, opts = {}) => {
    const pivot = new THREE.Group(); pivot.position.set(x, hipY, z); group.add(pivot);
    const upperMat = opts.upperMat || mPrimary;
    const lowerMat = opts.lowerMat || mSecondary;
    const thighLen = len * 0.52, shinLen = len * 0.48;
    const thickT = thick * (opts.bulky ? 1.35 : 1);
    if (opts.bulky) {
      const thigh = makePart(sphereGeo(), upperMat, 0, -thighLen * 0.45, 0, thickT * 1.15, thighLen * 0.82, thickT * 1.25); pivot.add(thigh);
    } else {
      const thigh = makePart(cylGeo(), upperMat, 0, -thighLen * 0.5, 0, thickT, thighLen, thickT * 1.05); thigh.scale.x = thickT * 1.05; pivot.add(thigh);
    }
    const shin = new THREE.Group(); shin.position.set(0, -thighLen, 0); pivot.add(shin);
    const shinMesh = makePart(cylGeo(), lowerMat, 0, -shinLen * 0.5, 0, thickT * 0.8, shinLen, thickT * 0.85); shin.add(shinMesh);
    const footW = thickT * 1.25, footH = thick * 0.42, footL = thickT * 2.1;
    const foot = makePart(boxGeo(), opts.footMat || mSecondary, 0, -shinLen - footH * 0.25, -footL * 0.22, footW, footH, footL); shin.add(foot);
    // toes
    for (const tx of [-0.28, 0, 0.28]) {
      const toe = makePart(coneGeo(5), opts.clawMat || mClaw, tx * footW, -shinLen - footH * 0.25, -footL * 0.82, footW * 0.2, footH * 0.5, footW * 0.5, -Math.PI / 2, 0, 0); shin.add(toe);
      if (has('sickle_claw') && side > 0 && tx === 0.28 && opts.raptorFoot) {
        const claw = makePart(coneGeo(5), mIvory, tx * footW, -shinLen - footH * 0.05, -footL * 0.7, footW * 0.16, footW * 0.16 * 2.2, footW * 0.2, 0.9, 0, 0); shin.add(claw);
      }
    }
    if (opts.hoof) {
      const hoof = makePart(cylGeo(), mDark, 0, -shinLen - footH * 0.45, -footL * 0.12, footW * 1.05, footH * 1.1, footL * 0.8); shin.add(hoof);
    }
    const leg = { pivot, shin, front, side, hipY, len };
    model.legs.push(leg);
    return leg;
  };

  const addQuadLegs = (hipX, legLen, thick, frontZ, hindZ, opts = {}) => {
    const fOpts = { ...opts, bulky: opts.frontBulky ?? opts.bulky ?? false };
    addLeg(-hipX, legLen, frontZ, legLen, thick, true, -1, fOpts);
    addLeg(hipX, legLen, frontZ, legLen, thick, true, 1, fOpts);
    addLeg(-hipX * (opts.hindSpread || 1.05), legLen, hindZ, legLen, thick, false, -1, opts);
    addLeg(hipX * (opts.hindSpread || 1.05), legLen, hindZ, legLen, thick, false, 1, opts);
  };

  // -------------------------------------------------------------------------
  // Feature helpers (operate in body frame unless pivot passed)
  // -------------------------------------------------------------------------
  const addCone = (parent, material, x, y, z, r, h, rx = 0, ry = 0, rz = 0, seg = 6) => {
    const m = makePart(coneGeo(seg), material, x, y, z, r, h, r, rx, ry, rz); parent.add(m); return m;
  };
  const addBall = (parent, material, x, y, z, sx, sy = sx, sz = sx, lo = false) => {
    const m = makePart(lo ? sphereLo() : sphereGeo(), material, x, y, z, sx, sy, sz); parent.add(m); return m;
  };
  const addHornsOnHead = (material, len, r, spread, y, z, tilt = -0.9, curve = 0.35) => {
    for (const s of [-1, 1]) {
      const horn = addCone(model.headPivot, material, s * spread, y, z, r, len, tilt, 0, s * curve, 6);
      horn.position.y += len * 0.28; horn.position.z -= len * 0.3;
    }
  };

  const applyHeadFeatures = () => {
    const hp = model.headPivot;
    const hc = model.headCenter;
    const hs = model.headSize || 0.3 * U;
    if (has('horns')) addHornsOnHead(mHorn, hs * 3.0, hs * 0.28, hs * 0.62, hs * 0.42, -hs * 0.25);
    if (has('brow_horns')) addHornsOnHead(mHorn, hs * 1.1, hs * 0.16, hs * 0.72, hs * 0.45, -hs * 0.75, -1.05, 0.15);
    if (has('bull')) { for (const s of [-1, 1]) addCone(hp, mHorn, s * hs * 0.95, hs * 0.35, -hs * 0.35, hs * 0.2, hs * 1.5, -0.35, 0, s * -1.1); }
    if (has('crest')) {
      const crest = makePart(coneGeo(8), mAccent, 0, hs * 0.85, hs * 0.85, hs * 0.36, hs * 3.0, hs * 0.3, 1.02, 0, 0); hp.add(crest);
      const crestS = makePart(sphereGeo(), mAccent, 0, hs * 0.5, hs * 0.58, hs * 0.16, hs * 0.5, hs * 1.1, 0.95, 0, 0); hp.add(crestS);
    }
    if (has('crest_pair')) {
      for (const s of [-1, 1]) {
        const c = makePart(coneGeo(6), mAccent, s * hs * 0.34, hs * 0.62, -hs * 0.2, hs * 0.16, hs * 1.5, hs * 0.12, 1.25, 0, s * 0.18); hp.add(c);
      }
    }
    if (has('long_crest') || has('tall_crest')) {
      const L = hs * (has('tall_crest') ? 3.4 : 2.5);
      const c = makePart(coneGeo(7), mAccent, 0, hs * (has('tall_crest') ? 0.95 : 0.62), hs * 0.75, hs * 0.26, L, hs * 0.12, 1.32 + (has('tall_crest') ? 0.25 : 0), 0, 0); hp.add(c);
    }
    if (has('dome')) addBall(hp, mHorn, 0, hs * 0.75, -hs * 0.2, hs * 0.85, hs * 0.55, hs * 0.8);
    if (has('frill') && bodyType !== 'ceratopsian') {
      for (const s of [-1, 1]) {
        const fr = addBall(hp, mAccent, s * hs * 0.95, hs * 0.05, hs * 0.15, hs * 0.14, hs * 0.95, hs * 0.8);
        fr.rotation.z = s * -0.45; fr.rotation.y = s * 0.3;
      }
    }
    if (has('long_snout')) {
      const sn = makePart(boxGeo(), mPrimary, 0, -hs * 0.15, -hs * 1.7, hs * 0.7, hs * 0.42, hs * 1.5, 0.06, 0, 0); hp.add(sn);
      addBall(hp, mSecondary, 0, hs * 0.1, -hs * 1.05, hs * 0.5, hs * 0.34, hs * 0.9);
    }
    if (has('big_jaws') || has('bone_jaws') || bodyType === 'boss') {
      const extra = has('bone_jaws') ? 1.5 : 1.15;
      const upper = makePart(boxGeo(), has('bone_jaws') ? mHorn : mPrimary, 0, hs * 0.02, -hs * 1.05 * extra, hs * 0.95, hs * 0.42, hs * 1.15 * extra); hp.add(upper);
      for (let i = 0; i < 5; i++) addCone(hp, mIvory, (i - 2) * hs * 0.18, -hs * 0.24, -hs * (1.1 + i * 0.09) * extra, hs * 0.075, hs * 0.3, Math.PI, 0, 0, 4);
      if (has('bone_jaws')) {
        for (let i = 0; i < 4; i++) for (const s of [-1, 1]) addCone(hp, mHorn, s * hs * 0.42, hs * 0.05, -hs * (0.8 + i * 0.22), hs * 0.1, hs * 0.4, -Math.PI / 2, 0, 0, 4);
      }
    }
    if (has('fangs') || has('sabers')) {
      const L = has('sabers') ? hs * 2.1 : hs * 0.62;
      for (const s of [-1, 1]) addCone(hp, mIvory, s * hs * 0.3, -hs * 0.42 - L * 0.35, has('sabers') ? -hs * 0.95 : -hs * 1.15, hs * (has('sabers') ? 0.15 : 0.085), L, Math.PI - (has('sabers') ? 0.25 : 0), 0, 0, 5);
    }
    if (has('tusks')) {
      for (const s of [-1, 1]) {
        const t = makePart(coneGeo(7), mIvory, s * hs * 0.72, -hs * 0.15, -hs * 1.55, hs * 0.17, hs * 2.7, hs * 0.17, -2.25, s * -0.25, s * -0.3); hp.add(t);
      }
    }
    if (has('trunk')) {
      let prev = new THREE.Group(); prev.position.set(0, -hs * 0.15, -hs * 1.1); hp.add(prev);
      for (let i = 0; i < 6; i++) {
        const seg = makePart(cylGeo(7), i % 2 ? mSecondary : mPrimary, 0, 0, 0, hs * (0.34 - i * 0.035), hs * 0.46, hs * (0.34 - i * 0.035));
        seg.rotation.x = 0.25 + i * 0.12; seg.position.set(0, -hs * 0.18, -hs * (0.1 + i * 0.07)); prev.add(seg);
        if (i < 5) { const next = new THREE.Group(); next.position.set(0, -hs * 0.34, -hs * 0.02); prev.add(next); prev = next; }
      }
    }
    if (has('ears')) {
      for (const s of [-1, 1]) {
        const ear = addBall(hp, mSecondary, s * hs * 0.82, hs * 0.55, hs * 0.18, hs * 0.12, hs * 0.55, hs * 0.42);
        ear.rotation.z = s * -0.25;
      }
    }
    if (has('beak')) {
      addCone(hp, mAccent, 0, -hs * 0.12, -hs * 1.18, hs * 0.34, hs * 0.95, -Math.PI / 2 - 0.12, 0, 0, 6);
    }
    if (has('big_eyes')) {
      for (const s of [-1, 1]) addBall(hp, mEye, s * hs * 0.62, hs * 0.18, -hs * 0.38, hs * 0.28);
    }
    if (has('magma_crown')) {
      const crown = new THREE.Group(); crown.position.set(0, hs * 0.78, 0); hp.add(crown);
      const ring = makePart(torusGeo(0.5, 0.11, Math.PI * 2, 6, 18), mGlow(), 0, 0, 0, hs * 1.5, hs * 1.5, hs * 1.5, Math.PI / 2, 0, 0); crown.add(ring);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU, r = hs * 0.8;
        const spikeH = hs * (i % 2 ? 1.0 : 1.5);
        addCone(crown, i % 3 === 0 ? mHorn : mGlow(), Math.cos(a) * r, spikeH * 0.35, Math.sin(a) * r, hs * 0.17, spikeH, Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22, 5);
      }
      // floating crown shards
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + 0.5;
        const shard = makePart(coneGeo(4), mGlow(), Math.cos(a) * hs * 1.7, hs * (0.9 + (i % 2) * 0.5), Math.sin(a) * hs * 1.4, hs * 0.15, hs * 0.7, hs * 0.15, 0.3, a, 0.4); crown.add(shard);
        crown.userData.shards = crown.userData.shards || []; crown.userData.shards.push(shard);
      }
      model.crown = crown;
    }
    model.headBaseY = hp.position.y; model.headBaseZ = hp.position.z;
    // Eye pair on generic head (if not already built by base)
    if (!model._eyesBuilt) {
      for (const s of [-1, 1]) addBall(hp, mEye, s * hc.x * 0.72, hc.y + hs * 0.12, hc.z - hs * 0.16, hs * 0.15, hs * 0.15, hs * 0.12, true);
    }
  };

  const applyBodyFeatures = (tailLen, bodyLen) => {
    // ---- Back / plates / armor / spines ----
    if (has('plates')) {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const z = lerp(-bodyLen * 0.45, bodyLen * 0.55, t);
        const arch = Math.sin(t * Math.PI);
        const hgt = (0.45 + arch * 0.85) * U * (i % 2 ? 0.85 : 1.05);
        const plate = makePart(coneGeo(4), i % 2 ? mAccent : mSecondary, (i % 2 ? 1 : -1) * 0.06 * U, model.bodyR * (0.72 + arch * 0.28), z, hgt * 0.34, hgt, hgt * 0.14, 0, Math.PI / 4, (i % 2 ? 1 : -1) * 0.12);
        body.add(plate);
      }
    }
    if (has('spines')) {
      for (let i = 0; i < 6; i++) {
        const z = lerp(-bodyLen * 0.35, bodyLen * 0.6, i / 5);
        addCone(body, mAccent, 0, model.bodyR * 0.98, z, 0.09 * U, 0.42 * U, 0.2, 0, 0, 5);
      }
    }
    if (has('armor') || bodyType === 'ankylo') {
      const rows = 3, cols = 4;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const z = lerp(-bodyLen * 0.38, bodyLen * 0.42, c / (cols - 1));
          const ang = (r - 1) * 0.62;
          const rr = model.bodyR * 0.98;
          const x = Math.sin(ang) * model.bodyR * 0.82, y = Math.cos(ang) * rr;
          const plate = makePart(sphereLo(), r === 1 ? mHorn : mSecondary, x * 0.95, y * 0.9 + 0.05 * U, z, 0.2 * U, 0.11 * U, 0.24 * U);
          plate.rotation.z = -ang; body.add(plate);
          addCone(body, mDark, x * 1.02, y * 1.02, z, 0.07 * U, 0.2 * U, 0, 0, -ang, 5);
        }
      }
    }
    if (has('shell') && bodyType !== 'tortoise') {
      const sh = addBall(body, mSecondary, 0, model.bodyR * 0.55, 0.05 * U, model.bodyR * 0.95, model.bodyR * 0.72, bodyLen * 0.48);
      sh.material = mSecondary;
    }
    if (has('sail')) {
      const sail = makePart(cylGeo(14), mAccent, 0, model.bodyR * 0.72, 0.05 * bodyLen, 0.075 * U, 0.86 * U * 2, 0.92 * U * 2, 0, 0, Math.PI / 2);
      sail.scale.set(0.08 * U, 0.95 * U * 2, 0.95 * U * 2); // cylinder radius (x/z), height (y)
      // Cylinder axis after rotZ(PI/2) is X; set radius via X? Keep custom: disc axis X.
      sail.scale.set(0.85 * U, 0.09 * U, 1.15 * U);
      body.add(sail);
      for (let i = 0; i < 5; i++) {
        const a = -0.6 + i * 0.3;
        addCone(body, mAccent, 0.0, model.bodyR * 0.72 + Math.cos(a) * 0.82 * U, 0.05 * bodyLen + Math.sin(a) * 0.9 * U, 0.045 * U, 0.5 * U, Math.PI / 2 - a * 0.9, 0, 0, 4).scale.z = 0.6;
      }
    }
    if (has('magma_cracks') || bodyType === 'boss') {
      const gm = mGlow();
      for (let i = 0; i < 7; i++) {
        const s = i % 2 ? 1 : -1;
        const crack = makePart(boxGeo(), gm, s * model.bodyR * 0.86, (0.25 - (i % 3) * 0.28) * U, lerp(-bodyLen * 0.4, bodyLen * 0.45, i / 6), 0.05 * U, 0.07 * U, 0.5 * U, (i - 3) * 0.06, 0, s * 0.2);
        body.add(crack);
      }
      for (let i = 0; i < 5; i++) addCone(body, gm, (i % 2 ? 1 : -1) * 0.16 * U, model.bodyR * 0.95, lerp(-bodyLen * 0.3, bodyLen * 0.55, i / 4), 0.09 * U, 0.36 * U, 0.1, 0, 0, 5);
    }
    if (has('fur')) {
      for (let r = 0; r < 4; r++) {
        const z = lerp(-bodyLen * 0.42, bodyLen * 0.38, r / 3);
        const ringR = model.bodyR * 0.94;
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI + Math.PI * 0.02; // upper half + sides
          const x = Math.cos(a) * model.bodyR * 0.92, y = Math.sin(a) * ringR * 0.92 + 0.1 * U;
          const tuft = addCone(body, r % 2 ? mPrimary : mSecondary, x, y, z, 0.13 * U, 0.5 * U, 0.4 + (i % 3) * 0.1, 0, -a + Math.PI / 2, 5);
          tuft.scale.z = 0.22 * U / (0.5 * U) * 0.9;
        }
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * model.bodyR * 0.38;
          const tuft = addCone(body, mSecondary, x, -model.bodyR * 0.88, z, 0.12 * U, 0.45 * U, Math.PI - 0.15, 0, 0, 5);
        }
      }
    }
    if (has('mane')) {
      const mg = new THREE.Group(); mg.position.set(0, model.headBaseY ?? model.bodyR * 0.5, -bodyLen * 0.34); body.add(mg); model.mane = mg;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        addCone(mg, i % 2 ? mSecondary : mPrimary, Math.cos(a) * model.bodyR * 0.72, Math.sin(a) * model.bodyR * 0.7, 0, 0.17 * U, 0.5 * U, Math.PI / 2 - 0.55, 0, -a + Math.PI / 2, 5);
      }
    }
    if (has('thumb_spikes') || has('claws')) {
      for (const arm of model.arms) {
        addCone(arm, mIvory, 0, -0.08 * U, -0.15 * U, 0.05 * U, 0.3 * U, -1.2, 0, 0, 5);
        if (has('claws')) addCone(arm, mClaw, 0, -0.16 * U, -0.26 * U, 0.05 * U, 0.22 * U, -1.5, 0, 0, 5);
      }
    }
    if (has('feathers')) {
      // feather crest along neck/back and tail base
      for (let i = 0; i < 7; i++) {
        const z = lerp(-bodyLen * 0.38, bodyLen * 0.2, i / 6);
        const f = addCone(body, i % 2 ? mFeather : mAccent, 0, model.bodyR * 0.98 - i * 0.01, z, 0.075 * U, 0.46 * U, 0.95, 0, 0, 4);
      }
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) addCone(body, mFeather, s * model.bodyR * 0.82, 0.12 * U, lerp(-0.1, 0.55, i / 2) * bodyLen, 0.07 * U, 0.48 * U, 1.15, 0, s * 0.35, 4);
      }
    }
    if (has('tiny_arms') && model.arms.length === 0) {
      for (const s of [-1, 1]) {
        const arm = new THREE.Group(); arm.position.set(s * model.bodyR * 0.72, -model.bodyR * 0.25, -bodyLen * 0.34); body.add(arm);
        const up = makePart(cylGeo(), mPrimary, 0, -0.14 * U, -0.05 * U, 0.09 * U, 0.36 * U, 0.09 * U, 0.5, 0, 0); arm.add(up);
        addCone(arm, mClaw, 0, -0.3 * U, -0.18 * U, 0.05 * U, 0.18 * U, -1.1, 0, 0, 4);
        arm.rotation.x = -0.3;
        model.arms.push(arm);
      }
    }
    // ---- Tail features ----
    if (model.tail) {
      if (has('tail_spikes') || has('long_spikes')) {
        const n = has('long_spikes') ? 7 : 4;
        for (let i = 0; i < n; i++) {
          const t = 0.18 + i * (0.62 / n);
          const len = (has('long_spikes') ? 0.75 : 0.45) * U * (1 - t * 0.45);
          const sp = addCone(model.tail, mHorn, (i % 2 ? 1 : -1) * 0.12 * U, (0.24 - t * 0.22) * U, tailLen * (t - 0.1), 0.09 * U, len, -0.55, 0, (i % 2 ? -1 : 1) * 0.5, 5);
        }
        if (has('long_spikes')) {
          for (const s of [-1, 1]) for (let i = 0; i < 2; i++) addCone(body, mHorn, s * model.bodyR * 0.8, model.bodyR * 0.3, lerp(-0.1, 0.25, i) * bodyLen, 0.09 * U, 0.8 * U, 0.1, 0, s * 1.15, 5);
        }
      }
      if (has('tail_club')) addBall(model.tail, mSecondary, 0, 0, tailLen * 0.92, 0.36 * U, 0.32 * U, 0.42 * U, true);
    }
  };

  // -------------------------------------------------------------------------
  // Body archetypes
  // -------------------------------------------------------------------------
  if (bodyType === 'theropod' || bodyType === 'boss' || bodyType === 'hadrosaur' || bodyType === 'pachy' || bodyType === 'bird') {
    const biped = true;
    let legLen, rx, ry, rz, bodyY, legThick, headSize, headPos, neckInfo, tailLen, bodyLen;
    if (bodyType === 'bird') {
      legLen = 0.48 * U; rx = 0.5 * U; ry = 0.55 * U; rz = 0.62 * U; bodyY = legLen + ry * 0.55; legThick = 0.12 * U;
      headSize = 0.32 * U; headPos = [0, 0.46 * U, -0.62 * U]; neckInfo = [0.14 * U, 0.36 * U, 0.1 * U]; tailLen = 0.5 * U; bodyLen = 1.2 * U;
    } else if (bodyType === 'hadrosaur') {
      legLen = 1.0 * U; rx = 0.46 * U; ry = 0.52 * U; rz = 1.02 * U; bodyY = legLen + ry * 0.45; legThick = 0.24 * U;
      headSize = 0.34 * U; headPos = [0, 0.42 * U, -0.95 * U]; neckInfo = [0.26 * U, 0.62 * U, -0.42 * U]; tailLen = 2.0 * U; bodyLen = 2.04 * U;
    } else if (bodyType === 'pachy') {
      legLen = 0.96 * U; rx = 0.44 * U; ry = 0.5 * U; rz = 0.9 * U; bodyY = legLen + ry * 0.45; legThick = 0.26 * U;
      headSize = 0.36 * U; headPos = [0, 0.42 * U, -0.86 * U]; neckInfo = [0.2 * U, 0.4 * U, 0.2 * U]; tailLen = 1.55 * U; bodyLen = 1.8 * U;
    } else {
      // theropod & boss
      legLen = 0.98 * U; rx = 0.44 * U; ry = 0.48 * U; rz = 0.94 * U; bodyY = legLen + ry * 0.55; legThick = (bodyType === 'boss' ? 0.34 : 0.25) * U;
      headSize = (bodyType === 'boss' ? 0.44 : 0.36) * U; headPos = [0, 0.36 * U, -0.9 * U]; neckInfo = [0.22 * U, 0.45 * U, 0.25 * U]; tailLen = 1.75 * U; bodyLen = 1.88 * U;
      if (U < 0.8) { legThick = 0.19 * U; headSize = 0.33 * U; legLen = 0.85 * U; bodyY = legLen + ry * 0.52; }
    }
    body.position.set(0, bodyY, -0.08 * U);
    model.bodyCenterY = bodyY; model.bodyR = ry; model.bodyLen = bodyLen;
    // Torso: two fused ellipsoids for a nicer silhouette
    addBall(body, mPrimary, 0, 0, 0, rx, ry, rz);
    addBall(body, mSecondary, 0, 0.12 * U, 0.18 * U, rx * 0.92, ry * 0.92, rz * 0.72);
    addBall(body, mBelly, 0, -ry * 0.42, -0.08 * U, rx * 0.82, ry * 0.6, rz * 0.82);
    if (bodyType === 'boss') {
      // dark scorched plates & spiked back
      for (let i = 0; i < 6; i++) addCone(body, mDark, (i % 2 ? 1 : -1) * 0.14 * U, ry * 0.95, lerp(-0.5, 0.65, i / 5) * U, 0.12 * U, 0.55 * U, 0.15, 0, (i % 2 ? -1 : 1) * 0.2, 5);
      for (let i = 0; i < 4; i++) addBall(body, mSecondary, 0, ry * 0.9 - i * 0.04, lerp(-0.6, 0.7, i / 3) * U, 0.3 * U, 0.16 * U, 0.26 * U, true);
    }
    // Tail (two segments)
    const tail = new THREE.Group(); tail.position.set(0, 0.02 * U, rz * 0.82); body.add(tail); model.tail = tail;
    const tailMid = tailLen * 0.55, tailEnd = tailLen * 0.45;
    const t1 = makePart(coneGeo(8), mPrimary, 0, 0.02 * U, tailMid * 0.5, rx * 0.72, tailMid, ry * 0.74, Math.PI / 2, 0, 0); tail.add(t1);
    const tail2 = new THREE.Group(); tail2.position.set(0, 0, tailMid); tail.add(tail2); model.tail2 = tail2;
    const t2 = makePart(coneGeo(8), mSecondary, 0, 0.01 * U, tailEnd * 0.5, rx * 0.36, tailEnd, ry * 0.38, Math.PI / 2, 0, 0); tail2.add(t2);
    if (bodyType === 'bird') {
      // tail fan
      for (let i = -2; i <= 2; i++) { const f = addCone(tail, i % 2 ? mAccent : mPrimary, i * 0.1 * U, 0.08 * U, 0.28 * U, 0.12 * U, 0.5 * U, -2.0, 0, i * -0.28, 5); }
    }
    if (has('whip_tail')) addCone(tail2, mSecondary, 0, 0, tailEnd * 0.48, rx * 0.12, tailEnd * 0.8, Math.PI / 2, 0, 0, 5);
    if (has('feathers')) {
      for (let i = 0; i < 4; i++) addCone(tail, mFeather, 0, 0.14 * U * (1 - i * 0.2), tailLen * (0.2 + i * 0.16), 0.08 * U, 0.42 * U, 1.1, 0, 0, 4);
    }
    // Legs
    addLeg(-0.28 * U, legLen + legLen * 0.0, 0.06 * U, legLen, legThick, true, -1, { raptorFoot: true, bulky: bodyType === 'bird' });
    addLeg(0.28 * U, legLen, 0.06 * U, legLen, legThick, true, 1, { raptorFoot: true, bulky: bodyType === 'bird' });
    if (bodyType === 'bird') model.legs.forEach((l) => { l.pivot.position.x *= 0.75; });
    // Neck
    const nk = new THREE.Group(); nk.position.set(0, ry * 0.45, -rz * 0.72); nk.rotation.x = -0.72; body.add(nk);
    const neckLen = Math.hypot(headPos[1] - ry * 0.45, Math.abs(headPos[2]) - rz * 0.72) || 0.4 * U;
    const nM = makePart(cylGeo(8), mPrimary, 0, neckLen * 0.5, 0, rx * 0.52, neckLen * 1.1, ry * 0.52); nk.add(nM);
    const nBelly = makePart(cylGeo(8), mBelly, 0, neckLen * 0.5, -rx * 0.16, rx * 0.34, neckLen * 0.98, ry * 0.36); nk.add(nBelly);
    // Head pivot
    const hp = model.headPivot; hp.position.set(headPos[0], headPos[1], headPos[2]); body.add(hp);
    model.headSize = headSize; model.headCenter.set(0, 0.05 * U, -0.25 * headSize);
    model._eyesBuilt = false;
    if (bodyType === 'bird') {
      addBall(hp, mPrimary, 0, 0.02 * U, -0.12 * U, headSize * 0.95, headSize * 1.0, headSize * 1.0);
      // beak
      addCone(hp, mAccent, 0, -0.07 * U, -0.42 * U, headSize * 0.48, headSize * 1.15, -Math.PI / 2 - 0.35, 0, 0, 7).position.y += 0.02 * U;
      addBall(hp, mSecondary, 0, -0.12 * U, -0.25 * U, headSize * 0.5, headSize * 0.32, headSize * 0.6); // wattle/cheek
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.66, 0.18 * U, -0.28 * U, headSize * 0.17);
    } else {
      // elongated skull + snout + lower jaw
      addBall(hp, mPrimary, 0, 0.04 * U, -0.18 * U, headSize * 0.84, headSize * 0.8, headSize * 1.05);
      addBall(hp, mSecondary, 0, 0.0, -headSize * 1.15, headSize * 0.6, headSize * 0.46, headSize * 0.85);
      if (bodyType === 'pachy') addBall(hp, mHorn, 0, 0.32 * U, 0.02 * U, headSize * 0.95, headSize * 0.72, headSize * 0.95);
      if (bodyType === 'hadrosaur') {
        addCone(hp, mAccent, 0, 0.26 * U, 0.38 * U, headSize * 0.3, headSize * 2.2, 1.08, 0, 0, 7);
        addBall(hp, mAccent, 0, 0.2 * U, 0.22 * U, headSize * 0.18, headSize * 0.34, headSize * 0.7);
      }
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.3, -headSize * 0.35); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.78, headSize * 0.52, headSize * 0.24, headSize * 0.88);
      if (bodyType === 'boss') {
        addBall(hp, mGlow(), 0, -headSize * 0.12, -headSize * 1.12, headSize * 0.6, headSize * 0.2, headSize * 0.82);
        for (let i = 0; i < 6; i++) addCone(hp, mIvory, (i - 2.5) * headSize * 0.16, -headSize * 0.34, -headSize * (0.72 + i * 0.13), headSize * 0.065, headSize * 0.32, Math.PI, 0, 0, 4);
        addBall(hp, mGlow(), 0, headSize * 0.22, -headSize * 0.95, headSize * 0.13, headSize * 0.1, headSize * 0.34);
      }
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.68, headSize * 0.28, -headSize * 0.82, headSize * 0.18, headSize * 0.14, headSize * 0.16, true);
    }
    model._eyesBuilt = true;
    // Tiny forelimbs for theropods
    if (bodyType === 'theropod' || bodyType === 'boss') {
      if (!has('tiny_arms') && (U >= 1.3 || bodyType === 'boss')) {
        for (const s of [-1, 1]) {
          const arm = new THREE.Group(); arm.position.set(s * rx * 0.75, -ry * 0.28, -rz * 0.55); body.add(arm);
          const up = makePart(cylGeo(), mPrimary, 0, -0.16 * U, -0.06 * U, 0.085 * U, 0.4 * U, 0.085 * U, 0.45, 0, s * 0.18); arm.add(up);
          const fore = makePart(cylGeo(), mSecondary, 0, -0.34 * U, -0.2 * U, 0.07 * U, 0.3 * U, 0.07 * U, -0.85, 0, s * 0.1); arm.add(fore);
          for (let c = 0; c < 2; c++) addCone(arm, mClaw, (c - 0.5) * 0.08 * U, -0.45 * U, -0.35 * U, 0.045 * U, 0.14 * U, -0.6, 0, 0, 4);
          model.arms.push(arm);
        }
      }
    }
    if (bodyType === 'bird') {
      // small folded wings
      for (const s of [-1, 1]) {
        const wing = addBall(body, mSecondary, s * rx * 0.86, 0.05 * U, 0.1 * U, 0.1 * U, 0.4 * U, 0.62 * U);
        wing.rotation.x = 0.25; wing.rotation.z = s * -0.1;
      }
    }
    applyHeadFeatures();
    applyBodyFeatures(tailLen, bodyLen);
    model.height = bodyY + ry + headPos[1] + headSize * 2.2;
    model.length = bodyLen + tailLen + 0.6 * U;
    model.radius = Math.max(0.45, rx * 1.18);
    model.neckInfo = neckInfo;
  } else if (['ceratopsian', 'stego', 'ankylo', 'sauropod', 'mammal', 'tortoise'].includes(bodyType)) {
    // -----------------------------------------------------------------------
    // Quadrupeds
    // -----------------------------------------------------------------------
    let legLen, rx, ry, rz, bodyY, legThick, bodyLen, headSize, headPos, tailLen, thighOpts = {};
    if (bodyType === 'ceratopsian') {
      legLen = 0.78 * U; rx = 0.62 * U; ry = 0.56 * U; rz = 1.02 * U; bodyY = legLen + ry * 0.28; legThick = 0.34 * U; bodyLen = 2.04 * U;
      headSize = 0.42 * U; headPos = [0, 0.1 * U, -0.92 * U]; tailLen = 1.05 * U;
      thighOpts = { bulky: true, frontBulky: true };
    } else if (bodyType === 'stego') {
      legLen = 0.76 * U; rx = 0.52 * U; ry = 0.62 * U; rz = 1.1 * U; bodyY = legLen + ry * 0.32; legThick = 0.27 * U; bodyLen = 2.2 * U;
      headSize = 0.24 * U; headPos = [0, 0.02 * U, -1.02 * U]; tailLen = 1.65 * U;
      thighOpts = { bulk: false };
    } else if (bodyType === 'ankylo') {
      legLen = 0.46 * U; rx = 0.72 * U; ry = 0.46 * U; rz = 1.06 * U; bodyY = legLen + ry * 0.4; legThick = 0.27 * U; bodyLen = 2.12 * U;
      headSize = 0.28 * U; headPos = [0, -0.02 * U, -1.0 * U]; tailLen = 1.55 * U;
      thighOpts = { bulky: true };
    } else if (bodyType === 'sauropod') {
      legLen = 1.15 * U; rx = 0.72 * U; ry = 0.72 * U; rz = 1.15 * U; bodyY = legLen + ry * 0.05; legThick = 0.36 * U; bodyLen = 2.3 * U;
      headSize = 0.26 * U; headPos = [0, 1.75 * U, -1.35 * U]; tailLen = 2.65 * U;
      thighOpts = { bulky: true, hindSpread: 1.05 };
    } else if (bodyType === 'tortoise') {
      legLen = 0.3 * U; rx = 0.9 * U; ry = 0.58 * U; rz = 1.06 * U; bodyY = legLen + ry * 0.5; legThick = 0.27 * U; bodyLen = 2.1 * U;
      headSize = 0.24 * U; headPos = [0, -0.06 * U, -0.98 * U]; tailLen = 0.34 * U;
      thighOpts = { bulky: true };
    } else {
      // mammal
      const big = has('trunk') || U > 1.4;
      legLen = (big ? 0.74 : 0.62) * U; rx = (big ? 0.62 : 0.4) * U; ry = (big ? 0.58 : 0.43) * U; rz = (big ? 0.98 : 0.84) * U; bodyY = legLen + ry * 0.36; legThick = (big ? 0.3 : 0.2) * U; bodyLen = rz * 2;
      headSize = (big ? 0.44 : 0.3) * U; headPos = [0, (big ? 0.1 : 0.18) * U, -(rz + headSize * 0.35)]; tailLen = (big ? 0.7 : 1.1) * U;
      thighOpts = { bulky: big, hoof: !big && !has('ears') ? false : false };
      for (let i = 0; i < model.legs.length; i++);
    }
    body.position.set(0, bodyY, 0);
    model.bodyCenterY = bodyY; model.bodyR = ry; model.bodyLen = bodyLen;
    addBall(body, mPrimary, 0, 0, 0, rx, ry, rz);
    addBall(body, mSecondary, 0, ry * 0.16, rz * 0.14, rx * 0.92, ry * 0.9, rz * 0.76);
    addBall(body, mBelly, 0, -ry * 0.4, -0.04 * U, rx * 0.82, ry * 0.6, rz * 0.82);
    if (bodyType === 'stego') {
      // arched back
      addBall(body, mSecondary, 0, ry * 0.42, 0.05 * U, rx * 0.86, ry * 0.78, rz * 0.8);
      // tail raised, two segments pointing back-up
      const tail = new THREE.Group(); tail.position.set(0, ry * 0.1, rz * 0.82); tail.rotation.x = -0.32; body.add(tail); model.tail = tail;
      const tm = tailLen * 0.52, te = tailLen * 0.48;
      tail.add(makePart(coneGeo(8), mPrimary, 0, 0, tm * 0.5, rx * 0.56, tm, ry * 0.56, Math.PI / 2, 0, 0));
      const tail2 = new THREE.Group(); tail2.position.set(0, 0, tm); tail.add(tail2); model.tail2 = tail2;
      tail2.add(makePart(coneGeo(8), mSecondary, 0, 0, te * 0.5, rx * 0.26, te, ry * 0.26, Math.PI / 2, 0, 0));
      addCone(tail2, mAccent, 0, 0, te * 0.48, 0.06 * U, 0.5 * U, -0.9, 0, 0, 5);
    } else {
      const tail = new THREE.Group(); tail.position.set(0, bodyType === 'mammal' ? ry * 0.25 : 0.04 * U, rz * 0.8); body.add(tail); model.tail = tail;
      const tm = tailLen * 0.55, te = tailLen * 0.45;
      if (bodyType === 'tortoise' || bodyType === 'ankylo' || bodyType === 'mammal') {
        tail.add(makePart(coneGeo(8), mPrimary, 0, 0, tm * 0.5, (bodyType === 'mammal' ? 0.13 : rx * 0.46) * U * (bodyType === 'mammal' ? 1 : 1), tm, (bodyType === 'mammal' ? 0.13 : ry * 0.46) * U, Math.PI / 2, 0, 0));
      } else {
        tail.add(makePart(coneGeo(8), mPrimary, 0, 0, tm * 0.5, rx * 0.62, tm, ry * 0.62, Math.PI / 2, 0, 0));
      }
      const tail2 = new THREE.Group(); tail2.position.set(0, 0, tm); tail.add(tail2); model.tail2 = tail2;
      if (bodyType === 'mammal') {
        addBall(tail2, mAccent, 0, 0, te * 0.4, 0.17 * U, 0.17 * U, te * 0.6); // fluffy brush / tuft
      } else {
        tail2.add(makePart(coneGeo(8), mSecondary, 0, 0, te * 0.5, rx * 0.3, te, ry * 0.3, Math.PI / 2, 0, 0));
      }
      if (has('whip_tail')) addCone(tail2, mSecondary, 0, 0, te * 0.5, rx * 0.08, te * 0.9, Math.PI / 2, 0, 0, 5);
    }
    // Legs
    const hipX = rx * 0.62, fz = -rz * 0.58, hz = rz * 0.6;
    addQuadLegs(hipX, legLen, legThick, fz, hz, thighOpts);
    if (bodyType === 'mammal' && has('trunk')) {
      // pillar legs for mammoth
      model.legs.forEach((l) => { l.pivot.scale.set(1.25, 1, 1.25); });
    }
    // Neck & head
    let neckMesh = null;
    if (bodyType === 'sauropod') {
      const neckLen = Math.hypot(1.75 * U, 0.52 * U);
      const nk = new THREE.Group(); nk.position.set(0, ry * 0.25, -rz * 0.72); nk.rotation.x = -Math.atan2(0.5 * U, 0.75 * U); body.add(nk);
      nk.add(makePart(cylGeo(9), mPrimary, 0, neckLen * 0.5, 0, 0.28 * U, neckLen * 1.05, 0.3 * U));
      nk.add(makePart(cylGeo(9), mBelly, 0, neckLen * 0.5, -0.09 * U, 0.19 * U, neckLen * 0.98, 0.2 * U));
      model.neckPivot = nk;
    } else if (bodyType === 'mammal' && (has('fur') || has('trunk'))) {
      const nkLen = 0.4 * U;
      const nk = new THREE.Group(); nk.position.set(0, ry * 0.25, -rz * 0.7); nk.rotation.x = -1.1; body.add(nk);
      nk.add(makePart(cylGeo(8), mPrimary, 0, nkLen * 0.5, 0, rx * 0.56, nkLen * 1.1, ry * 0.56));
      model.neckPivot = nk;
    } else {
      const nkLen = 0.34 * U;
      const nk = new THREE.Group(); nk.position.set(0, ry * 0.18, -rz * 0.72); nk.rotation.x = -1.15; body.add(nk);
      nk.add(makePart(cylGeo(8), mPrimary, 0, nkLen * 0.5, 0, rx * 0.6, nkLen * 1.1, ry * 0.58));
      model.neckPivot = nk;
    }
    const hp = model.headPivot; hp.position.set(headPos[0], headPos[1], headPos[2]); body.add(hp);
    model.headSize = headSize; model.headCenter.set(0, 0.02 * U, -0.25 * headSize); model._eyesBuilt = false;
    if (bodyType === 'ceratopsian') {
      addBall(hp, mPrimary, 0, 0.02 * U, -0.1 * U, headSize * 0.92, headSize * 0.82, headSize * 0.96);
      addBall(hp, mSecondary, 0, -0.02 * U, -headSize * 1.0, headSize * 0.58, headSize * 0.44, headSize * 0.82);
      addCone(hp, mAccent, 0, -0.05 * U, -headSize * 1.5, headSize * 0.24, headSize * 0.7, -Math.PI / 2 - 0.5, 0, 0, 6);
      addBall(hp, mAccent, 0.0, headSize * 0.34, -headSize * 1.28, headSize * 0.2, headSize * 0.22, headSize * 0.55); // nose horn bump
      addCone(hp, mHorn, 0, headSize * 0.48, -headSize * 1.3, headSize * 0.18, headSize * 0.85, -1.15, 0, 0, 6);
      // Big frill
      const frill = new THREE.Group(); frill.position.set(0, headSize * 0.5, headSize * 0.32); frill.rotation.x = 0.42; hp.add(frill);
      const fr = makePart(cylGeo(16), mAccent, 0, headSize * 0.7, 0, headSize * 1.65, headSize * 0.22, headSize * 1.45, Math.PI / 2, 0, 0); frill.add(fr);
      const fr2 = makePart(torusGeo(0.5, 0.12, Math.PI * 2, 6, 20), mHorn, 0, headSize * 0.7, 0, headSize * 1.9, headSize * 1.9, headSize * 1.2, 0, 0, 0); fr2.rotation.x = 0; frill.add(fr2);
      // frill scallop knobs around rim
      for (let i = 0; i < 7; i++) { const a = Math.PI * (0.08 + i * 0.14); addBall(frill, mHorn, Math.cos(a) * headSize * 1.4, headSize * 0.7 + Math.sin(a) * headSize * 1.25, -headSize * 0.12, headSize * 0.2, headSize * 0.2, headSize * 0.16, true); }
      model.frill = frill;
      for (const s of [-1, 1]) addCone(hp, mHorn, s * headSize * 0.5, headSize * 0.55, -headSize * 0.62, headSize * 0.22, headSize * 1.9, -0.95, 0, s * 0.18, 7);
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.68, headSize * 0.22, -headSize * 0.66, headSize * 0.17, headSize * 0.15, headSize * 0.15, true);
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.26, -headSize * 0.4); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.62, headSize * 0.46, headSize * 0.22, headSize * 0.72);
      addCone(hp, mAccent, 0, -headSize * 0.3, -headSize * 1.3, headSize * 0.3, headSize * 0.55, -Math.PI / 2 - 0.2, 0, 0, 6); // beak
    } else if (bodyType === 'tortoise') {
      // Shell dome & rim
      addBall(body, mSecondary, 0, ry * 0.38, 0, rx * 1.02, ry * 0.95, rz * 1.03);
      addBall(body, mPrimary, 0, ry * 1.02, 0, rx * 0.88, ry * 0.5, rz * 0.9);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBall(body, mHorn, sx * rx * 0.72, ry * 0.55, sz * rz * 0.6, rx * 0.28, ry * 0.28, rz * 0.26, true);
      for (let i = 0; i < 5; i++) addBall(body, mAccent, 0, ry * 1.42 - Math.abs(i - 2) * 0.07 * U, (i - 2) * rz * 0.32, rx * 0.2, ry * 0.14, rz * 0.16, true);
      const rim = makePart(torusGeo(0.5, 0.07, Math.PI * 2, 6, 24), mAccent, 0, ry * 0.35, 0, rx * 2.0, rz * 2.0, ry * 1.1, Math.PI / 2, 0, 0); body.add(rim);
      addBall(body, mBelly, 0, -ry * 0.42, 0, rx * 0.86, ry * 0.3, rz * 0.88);
      addBall(hp, mPrimary, 0, 0.02 * U, -0.12 * U, headSize * 0.95, headSize * 0.9, headSize * 1.15);
      addCone(hp, mAccent, 0, -0.04 * U, -headSize * 1.25, headSize * 0.42, headSize * 0.75, -Math.PI / 2 - 0.15, 0, 0, 6);
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.62, headSize * 0.22, -headSize * 0.55, headSize * 0.17, headSize * 0.16, headSize * 0.15, true);
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.22, -headSize * 0.4); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.5, headSize * 0.42, headSize * 0.2, headSize * 0.62);
    } else {
      // Generic quadruped head (stego / ankylo / sauropod / mammal)
      const snoutLen = bodyType === 'ankylo' ? 0.8 : bodyType === 'stego' ? 0.7 : bodyType === 'sauropod' ? 0.62 : (has('trunk') ? 1.05 : 1.12);
      addBall(hp, mPrimary, 0, 0.03 * U, -0.1 * U, headSize * 0.9, headSize * 0.82, headSize * 1.0);
      addBall(hp, bodyType === 'mammal' ? mSecondary : mPrimary, 0, -0.02 * U, -headSize * snoutLen, headSize * 0.6, headSize * 0.46, headSize * (snoutLen * 0.82));
      if (bodyType === 'mammal') addBall(hp, mBelly, 0, -headSize * 0.34, -headSize * 0.7, headSize * 0.48, headSize * 0.26, headSize * 0.72);
      if (bodyType === 'stego' || bodyType === 'ankylo') addBall(hp, mSecondary, 0, headSize * 0.25, headSize * 0.25, headSize * 0.72, headSize * 0.55, headSize * 0.5);
      if (bodyType === 'sauropod') addBall(hp, mPrimary, 0, headSize * 0.55, -headSize * 0.25, headSize * 0.55, headSize * 0.5, headSize * 0.8);
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.28, -headSize * 0.35); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.62, headSize * 0.5, headSize * 0.22, headSize * 0.8);
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.66, headSize * 0.2, bodyType === 'mammal' ? -headSize * 0.78 : -headSize * 0.55, headSize * 0.16, headSize * 0.14, headSize * 0.15, true);
      if (bodyType === 'mammal' && !has('trunk')) {
        addBall(hp, mDark, 0, -headSize * 0.02, -headSize * snoutLen * 1.72, headSize * 0.17, headSize * 0.15, headSize * 0.15, true);
      }
      if (bodyType === 'sauropod') for (const s of [-1, 1]) addBall(hp, mSecondary, s * headSize * 0.25, headSize * 0.66, -headSize * 0.1, headSize * 0.16, headSize * 0.16, headSize * 0.16, true);
    }
    model._eyesBuilt = true;
    applyHeadFeatures();
    applyBodyFeatures(tailLen, bodyLen);
    // Heights
    const headTop = headPos[1] + headSize * 2.2;
    model.height = bodyY + Math.max(ry * 1.4, headTop);
    model.length = bodyLen + tailLen + 0.5 * U;
    model.radius = Math.max(0.5, rx * 1.05);
    // Mammoth / sauropod extra leg scale handled visually; collision radius reflects bulk.
    if (bodyType === 'sauropod') model.radius = rx * 1.15;
  } else if (bodyType === 'flyer') {
    // -----------------------------------------------------------------------
    // Flyers: pterosaurs & drake
    // -----------------------------------------------------------------------
    const bat = has('bat_wings');
    const U2 = U;
    const bodyY = 0.82 * U;
    const rx = 0.3 * U, ry = 0.36 * U, rz = 0.7 * U;
    body.position.set(0, bodyY, -0.05 * U);
    model.bodyCenterY = bodyY; model.bodyR = ry; model.bodyLen = rz * 2;
    addBall(body, mPrimary, 0, 0, 0, rx, ry, rz);
    addBall(body, mBelly, 0, -ry * 0.36, -0.08 * U, rx * 0.82, ry * 0.6, rz * 0.82);
    addBall(body, mSecondary, 0, ry * 0.25, 0.1 * U, rx * 0.9, ry * 0.82, rz * 0.7);
    // tail
    const tail = new THREE.Group(); tail.position.set(0, 0, rz * 0.84); body.add(tail); model.tail = tail;
    const tLen = has('long_tail') ? 1.15 * U : 0.42 * U;
    tail.add(makePart(coneGeo(7), mSecondary, 0, 0, tLen * 0.5, rx * 0.34, tLen, ry * 0.34, Math.PI / 2, 0, 0));
    if (has('tail_vanes')) {
      const vane = makePart(coneGeo(4), mAccent, 0, 0, tLen * 0.86, 0.03 * U, 0.42 * U, 0.34 * U, 0, 0, Math.PI / 2); tail.add(vane);
    }
    if (has('long_tail')) {
      const spade = makePart(coneGeo(4), mAccent, 0, 0, tLen * 0.95, 0.2 * U, 0.4 * U, 0.06 * U, 0, 0, 0); tail.add(spade);
    }
    // head
    const hp = model.headPivot; hp.position.set(0, 0.3 * U, -0.62 * U); body.add(hp);
    const headSize = 0.3 * U; model.headSize = headSize; model.headCenter.set(0, 0.02 * U, -0.3 * headSize); model._eyesBuilt = true;
    if (bat) {
      addBall(hp, mPrimary, 0, 0.03 * U, -0.1 * U, headSize, headSize * 0.86, headSize * 1.12);
      addBall(hp, mSecondary, 0, -0.02 * U, -headSize * 1.05, headSize * 0.62, headSize * 0.5, headSize * 0.95);
      for (const s of [-1, 1]) addBall(hp, mGlow(), s * headSize * 0.62, headSize * 0.24, -headSize * 0.72, headSize * 0.17, headSize * 0.12, headSize * 0.2, true);
      // fire glow in throat
      addBall(hp, mGlow(), 0, -headSize * 0.2, -headSize * 0.95, headSize * 0.3, headSize * 0.16, headSize * 0.46);
    } else {
      addBall(hp, mPrimary, 0, 0.02 * U, -0.08 * U, headSize * 0.9, headSize * 0.8, headSize * 1.1);
      addBall(hp, mSecondary, 0, headSize * 0.3, headSize * 0.25, headSize * 0.7, headSize * 0.46, headSize * 0.6);
      // long beak
      const beakU = makePart(coneGeo(7), mAccent, 0, 0.02 * U, -headSize * 1.75, headSize * 0.42, headSize * 2.1, headSize * 0.3, -Math.PI / 2 - 0.08, 0, 0); hp.add(beakU);
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.2, -headSize * 0.45); hp.add(jaw); model.jaw = jaw;
      const beakL = makePart(coneGeo(7), mSecondary, 0, -0.01 * U, -headSize * 1.1, headSize * 0.32, headSize * 1.75, headSize * 0.24, -Math.PI / 2 + 0.06, 0, 0); jaw.add(beakL);
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.64, headSize * 0.22, -headSize * 0.55, headSize * 0.17, headSize * 0.15, headSize * 0.16, true);
      addBall(hp, mAccent, 0, -headSize * 0.28, -headSize * 0.15, headSize * 0.36, headSize * 0.42, headSize * 0.5); // throat pouch
    }
    applyHeadFeatures();
    // wings
    const wingSpan = bat ? 1.9 * U : (has('huge_wings') ? 2.75 * U : 2.15 * U);
    const wingChord = bat ? 1.05 * U : 1.2 * U;
    const makeWing = (side) => {
      const pivot = new THREE.Group(); pivot.position.set(side * rx * 0.78, 0.16 * U, -0.12 * U); body.add(pivot);
      const wm = bat ? mSecondary : mPrimary;
      // arm / leading edge
      const arm = makePart(cylGeo(6), wm, side * wingSpan * 0.34, 0.04 * U, -wingChord * 0.08, 0.075 * U, wingSpan * 0.72, 0.075 * U, 1.32, 0, side * Math.PI / 2 * 0.94); pivot.add(arm);
      // membrane: flattened cones/triangles sweeping back
      const inner = makePart(coneGeo(4), bat ? mAccent : mSecondary, side * wingSpan * 0.26, -0.01 * U, wingChord * 0.34, wingChord * 0.46, wingSpan * 0.58, 0.035 * U, 0, 0, side * (Math.PI / 2 - 0.28), 4);
      inner.rotation.y = side * -0.5; inner.scale.y = wingSpan * 0.34; pivot.add(inner);
      const mid = makePart(coneGeo(4), bat ? mSecondary : mPrimary, side * wingSpan * 0.62, 0, wingChord * 0.22, wingChord * 0.4, wingSpan * 0.62, 0.032 * U, 0, side * -0.28, side * (Math.PI / 2 + 0.12), 4);
      pivot.add(mid);
      const tip = makePart(coneGeo(4), bat ? mAccent : mSecondary, side * wingSpan * 0.9, 0, wingChord * 0.02, wingChord * 0.26, wingSpan * 0.5, 0.03 * U, 0, side * 0.12, side * (Math.PI / 2 + 0.1), 4);
      pivot.add(tip);
      // claw fingers at joint
      if (!bat) addCone(pivot, mAccent, side * wingSpan * 0.5, 0.02 * U, -wingChord * 0.42, 0.05 * U, 0.34 * U, -0.45, 0, 0, 4);
      if (bat) addCone(pivot, mHorn, side * wingSpan * 0.5, 0.03 * U, -wingChord * 0.46, 0.06 * U, 0.3 * U, -0.55, 0, 0, 5);
      pivot.userData = { side, foldedY: side * 1.15, span: wingSpan };
      pivot.rotation.y = side * 1.15;
      return pivot;
    };
    model.wingL = makeWing(-1); model.wingR = makeWing(1);
    // Legs: small tucked limbs
    addLeg(-0.16 * U, bodyY - ry * 0.3, 0.15 * U, 0.5 * U, 0.085 * U, false, -1, { lowerMat: mAccent });
    addLeg(0.16 * U, bodyY - ry * 0.3, 0.15 * U, 0.5 * U, 0.085 * U, false, 1, { lowerMat: mAccent });
    model.legs.forEach((l) => { l.pivot.position.y = bodyY - ry * 0.3; });
    applyBodyFeatures(0, rz * 2);
    if (has('fire_breath')) { /* glow mats already added in head */ }
    model.height = bodyY + ry + 0.6 * U;
    model.length = 2.2 * U;
    model.radius = Math.max(0.4, 0.5 * U);
    model.isFlyer = true;
    model.flyerBat = bat;
  } else if (bodyType === 'aquatic') {
    // -----------------------------------------------------------------------
    // Marine reptiles & fish
    // -----------------------------------------------------------------------
    const U2 = U;
    const bodyY = 0.5 * U;
    const long = has('long_body') ? 1.28 : 1.0;
    const rx = 0.42 * U, ry = 0.48 * U, rz = 0.95 * U * long;
    body.position.set(0, bodyY, 0);
    model.bodyCenterY = bodyY; model.bodyR = ry; model.bodyLen = rz * 2;
    addBall(body, mPrimary, 0, 0, 0, rx, ry, rz);
    addBall(body, mSecondary, 0, ry * 0.2, rz * 0.1, rx * 0.92, ry * 0.86, rz * 0.82);
    addBall(body, mBelly, 0, -ry * 0.38, 0, rx * 0.86, ry * 0.6, rz * 0.86);
    if (has('armor_head')) addBall(body, mSecondary, 0, ry * 0.1, -rz * 0.42, rx * 1.02, ry * 0.94, rz * 0.52);
    const tail = new THREE.Group(); tail.position.set(0, 0, rz * 0.86); body.add(tail); model.tail = tail;
    const tLen = (has('short_tail') ? 0.65 : 1.35) * U * long;
    const tCone = makePart(coneGeo(9), mPrimary, 0, 0, tLen * 0.5, rx * 0.62, tLen, ry * 0.66, Math.PI / 2, 0, 0); tail.add(tCone);
    const tail2 = new THREE.Group(); tail2.position.set(0, 0, tLen * 0.55); tail.add(tail2); model.tail2 = tail2;
    if (has('tail_fin') || has('shark') || has('dolphin') || has('flippers')) {
      const vertical = has('tail_fin') || has('shark') || has('dolphin');
      const fan = makePart(coneGeo(4), mAccent, 0, 0, tLen * 0.32, 0.06 * U, tLen * 0.95, (has('shark') || has('dolphin') ? 0.6 : 0.44) * U, 0, 0, vertical ? 0 : 0);
      // vertical tail fin (cone pointing up and down)
      const fin = addCone(tail2, mSecondary, 0, tLen * 0.16, tLen * 0.18, 0.08 * U, tLen * 0.72, -0.5, 0, 0, 4); fin.scale.z = 0.5;
      const fin2 = addCone(tail2, mSecondary, 0, -tLen * 0.14, tLen * 0.2, 0.08 * U, tLen * 0.6, Math.PI + 0.55, 0, 0, 4); fin2.scale.z = 0.5;
      if (has('shark')) {
        const tailTop = addCone(tail, mSecondary, 0, tLen * 0.34, tLen * 0.1, 0.1 * U, tLen * 0.9, -0.75, 0, 0, 4); tailTop.scale.z = 0.5;
        const tailBot = addCone(tail, mSecondary, 0, -tLen * 0.28, tLen * 0.05, 0.09 * U, tLen * 0.62, Math.PI - 0.3, 0, 0, 4); tailBot.scale.z = 0.5;
        tail.add(makePart(coneGeo(4), mSecondary, 0, 0, tLen * 0.34, 0.08 * U, tLen * 0.55, 0.8 * U, 0, 0, 0));
      }
    } else {
      addCone(tail2, mSecondary, 0, 0, tLen * 0.2, rx * 0.26, tLen * 0.6, Math.PI / 2, 0, 0, 6);
    }
    if (has('dorsal_fin')) {
      const fin = addCone(body, mSecondary, 0, ry * 0.9, has('shark') ? 0.0 : 0.05 * U, 0.1 * U, 0.86 * U, -0.25, 0, 0, 4); fin.scale.z = 0.72; fin.scale.x = 0.45;
    }
    // Flippers
    const flipperMat = mSecondary;
    const addFlipper = (x, y, z, side, len, back = 0.45) => {
      const f = new THREE.Group(); f.position.set(x, y, z); body.add(f);
      const paddle = makePart(coneGeo(4), flipperMat, side * len * 0.45, 0, back * len * 0.3, 0.11 * U, len, 0.44 * U, 0, 0, side * -(Math.PI / 2 + 0.25));
      paddle.rotation.y = side * 0.5; paddle.scale.x = 0.35; f.add(paddle);
      f.rotation.x = 0.15; return f;
    };
    const fl = addFlipper(-rx * 0.85, -ry * 0.25, -rz * 0.32, -1, 0.85 * U, 0.5);
    const fr = addFlipper(rx * 0.85, -ry * 0.25, -rz * 0.32, 1, 0.85 * U, 0.5);
    if (has('flippers')) {
      addFlipper(-rx * 0.82, -ry * 0.3, rz * 0.3, -1, 0.62 * U, 0.65);
      addFlipper(rx * 0.82, -ry * 0.3, rz * 0.3, 1, 0.62 * U, 0.65);
    }
    model.flippers = [fl, fr];
    // Head
    const hp = model.headPivot; hp.position.set(0, 0.02 * U, -rz * 0.9); body.add(hp);
    const headSize = 0.32 * U; model.headSize = headSize; model.headCenter.set(0, 0.0, -headSize * 0.7); model._eyesBuilt = true;
    if (has('dolphin')) {
      addBall(hp, mPrimary, 0, 0, -headSize * 0.2, headSize * 0.9, headSize * 0.86, headSize * 1.1);
      addBall(hp, mPrimary, 0, -headSize * 0.08, -headSize * 1.15, headSize * 0.62, headSize * 0.5, headSize * 0.82);
      addCone(hp, mSecondary, 0, 0.05 * U, -headSize * 1.95, headSize * 0.3, headSize * 0.7, -Math.PI / 2, 0, 0, 6);
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.62, headSize * 0.2, -headSize * 0.72, headSize * 0.17, headSize * 0.16, headSize * 0.16, true);
      // beak smile
      addBall(hp, mBelly, 0, -headSize * 0.2, -headSize * 1.3, headSize * 0.46, headSize * 0.2, headSize * 0.6);
    } else if (has('shark')) {
      addBall(hp, mPrimary, 0, 0, -headSize * 0.45, headSize * 0.88, headSize * 0.8, headSize * 1.15);
      addBall(hp, mSecondary, 0, 0.1 * U, -headSize * 1.05, headSize * 0.68, headSize * 0.5, headSize * 0.7);
      // underslung jaw
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.25, -headSize * 0.5); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.5, headSize * 0.66, headSize * 0.36, headSize * 0.8);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) addCone(jaw, mIvory, s * headSize * 0.5, headSize * (0.18 + (i % 2) * 0.06), -headSize * (0.15 + i * 0.17), headSize * 0.07, headSize * 0.3, 0.1, 0, s * 0.15, 4);
      for (const s of [-1, 1]) addBall(hp, mDark, s * headSize * 0.62, headSize * 0.2, -headSize * 0.62, headSize * 0.13, headSize * 0.13, headSize * 0.16, true);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const gill = makePart(boxGeo(), mDark, s * rx * 0.86, -0.02 * U, -rz * 0.32 + i * 0.12 * U, 0.03 * U, 0.22 * U, 0.035 * U); body.add(gill); }
    } else {
      // generic marine reptile / fish / plesiosaur
      if (has('long_neck') && bodyType === 'aquatic') {
        // plesiosaur: neck rising forward
        const nkLen = 1.15 * U;
        const nk = new THREE.Group(); nk.position.set(0, ry * 0.25, -rz * 0.58); nk.rotation.x = -0.88; body.add(nk);
        nk.add(makePart(cylGeo(9), mPrimary, 0, nkLen * 0.5, 0, rx * 0.42, nkLen * 1.12, ry * 0.42));
        nk.add(makePart(cylGeo(9), mBelly, 0, nkLen * 0.5, -rx * 0.15, rx * 0.28, nkLen * 0.98, ry * 0.28));
        model.neckPivot = nk;
        hp.position.set(0, 0.86 * U, -rz * 0.58 - Math.cos(0.88) * nkLen * 0.98);
      }
      addBall(hp, mPrimary, 0, 0.03 * U, -0.12 * U, headSize * 0.9, headSize * 0.8, headSize * 1.05);
      const snoutL = has('long_neck') ? 0.9 : (has('big_jaws') ? 1.0 : 1.25);
      addBall(hp, mSecondary, 0, 0.0, -headSize * snoutL, headSize * (has('big_jaws') ? 0.62 : 0.52), headSize * 0.42, headSize * 0.92);
      const jaw = new THREE.Group(); jaw.position.set(0, -headSize * 0.26, -headSize * 0.4); hp.add(jaw); model.jaw = jaw;
      addBall(jaw, mBelly, 0, 0, -headSize * 0.72, headSize * 0.48, headSize * 0.24, headSize * (has('big_jaws') ? 0.95 : 0.8));
      if (has('big_jaws')) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) addCone(hp, mIvory, s * headSize * 0.4, -headSize * 0.26, -headSize * (0.65 + i * 0.16), headSize * 0.06, headSize * 0.26, Math.PI, 0, 0, 4);
      const eyeR = has('big_eyes') ? 0.28 : 0.15;
      for (const s of [-1, 1]) addBall(hp, mEye, s * headSize * 0.64, headSize * 0.22, (has('big_eyes') ? -headSize * 0.35 : -headSize * 0.6), headSize * eyeR, headSize * eyeR, headSize * (eyeR * 0.9), !has('big_eyes'));
    }
    model._eyesBuilt = true;
    applyHeadFeatures();
    if (has('spines')) applyBodyFeatures(0, rz * 2);
    model.height = 1.25 * U;
    model.length = (rz + tLen) * 2;
    model.radius = Math.max(0.5, rx * 1.25 + 0.15 * U);
    model.isAquatic = true;
  }

  // Common: store rest info & finish
  if (!model._eyesBuilt) { applyHeadFeatures(); }
  model.legs.forEach((l) => { l.restX = 0; });
  model.nextAttack = 0; model.state = 'idle';
  model.group.userData.creatureModel = model;
  return model;
}

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------
export function animateCreatureModel(model, dt, st = {}) {
  const t = (model.phase += dt);
  const state = st.state || 'idle';
  const speed = st.speed || 0;
  const moving = speed > 0.15;
  const fly = !!st.flying;
  const body = model.body;
  const baseY = model.bodyCenterY;
  const sp = model.sp;
  const type = sp.bodyType;
  const big = sp.size;
  const dead = state === 'dead' || st.dead;
  const sleeping = st.unconscious || state === 'unconscious';
  const graze = state === 'graze' || state === 'drink';

  // Attack lunge timer
  if (st.attacking) model.nextAttack = 1;
  if (model.nextAttack > 0) model.nextAttack = Math.max(0, model.nextAttack - dt * 3.4);
  const lunge = Math.sin(model.nextAttack * Math.PI);

  // Body bob / tilt
  const stride = (type === 'aquatic' ? 2.2 : type === 'flyer' ? 3.5 : 2.6) + speed * (type === 'aquatic' ? 0.7 : 1.1);
  const bob = moving ? Math.abs(Math.sin(t * stride)) * 0.045 * big : Math.sin(t * 1.6) * 0.012 * big;
  let bodyY = baseY + bob;
  let tiltX = 0, tiltZ = 0, rollY = 0;

  if (state === 'graze' || state === 'drink') { tiltX = 0.1; }
  if (dead) { tiltZ = 1.48; bodyY = model.bodyR * 0.62; }
  if (sleeping && !dead) { tiltZ = 1.12; bodyY = Math.max(0.25, model.bodyR * 0.72); }
  if (lunge > 0) { tiltX = -0.16 * lunge; bodyY += 0.04 * big * lunge; }
  if (model.body.userData.hurt > 0) { model.body.userData.hurt = Math.max(0, model.body.userData.hurt - dt * 4); tiltZ += Math.sin(model.body.userData.hurt * 22) * 0.06; }
  if (type === 'aquatic') {
    const swimBob = Math.sin(t * 2.2 + model.phase) * 0.08 * big;
    bodyY = baseY + (st.swimming ? swimBob : 0);
    tiltX += st.swimming ? Math.sin(t * 1.7) * 0.05 : 0;
    model.group.rotation.z = st.swimming ? Math.sin(t * 1.2) * 0.1 : (sleeping ? tiltZ : 0);
  }
  if (type === 'flyer') {
    if (fly) { bodyY = baseY + Math.sin(t * 2.3) * 0.12 * big; tiltX = clamp(speed * 0.035, -0.1, 0.4); }
    else if (!dead && !sleeping) { bodyY = baseY * 0.88; tiltX = 0.1; }
  }
  if (fly && model.isFlyer) tiltZ += Math.sin(t * 2.3) * 0.08 * (st.staminaLow ? 1.8 : 1);

  body.position.y = bodyY;
  body.rotation.x = tiltX;
  body.rotation.z = type === 'aquatic' ? 0 : tiltZ;
  body.rotation.y = 0;

  // Legs
  const legAmp = moving ? clamp(speed / Math.max(1.8, sp.stats.sprint * 0.65), 0.35, 1.1) * (type === 'bird' ? 0.95 : 0.72) : 0;
  for (let i = 0; i < model.legs.length; i++) {
    const leg = model.legs[i];
    const phaseOff = (leg.front ? 0 : Math.PI) + (leg.side > 0 ? Math.PI : 0);
    let targetX = 0, targetShin = 0;
    if (dead || sleeping) { targetX = type === 'theropod' || type === 'boss' || type === 'hadrosaur' || type === 'pachy' || type === 'bird' ? -0.5 : (leg.front ? -0.5 : 0.45); targetShin = 0.15; }
    else if (type === 'flyer') {
      if (fly) { targetX = -0.75; targetShin = 1.15; }
      else { targetX = (leg.front ? 1 : 1) * 0 - 0.18; targetShin = 0.42; }
    } else if (type === 'aquatic') { targetX = 0; targetShin = 0; }
    else if (moving) {
      const s = Math.sin(t * stride + phaseOff);
      const c = Math.cos(t * stride + phaseOff);
      targetX = s * legAmp;
      targetShin = Math.max(0, -c) * legAmp * 1.15 + (type === 'theropod' || type === 'boss' ? 0.12 : 0.0);
      if (leg.front && (type === 'ceratopsian' || type === 'stego' || type === 'ankylo' || type === 'sauropod' || type === 'mammal' || type === 'tortoise')) targetX *= 0.82;
    } else {
      targetX = Math.sin(t * 0.8 + i) * 0.015;
    }
    leg.pivot.rotation.x = lerp(leg.pivot.rotation.x, targetX, 1 - Math.exp(-dt * 12));
    leg.shin.rotation.x = lerp(leg.shin.rotation.x, -targetShin, 1 - Math.exp(-dt * 12));
  }

  // Tail sway (hierarchical)
  if (model.tail) {
    const swayAmp = type === 'aquatic' ? 0.42 : (moving ? 0.2 : 0.09);
    const swaySpeed = type === 'aquatic' ? (moving ? 5.5 : 2.2) : (moving ? 2.6 : 1.2);
    const sway = Math.sin(t * swaySpeed + (moving ? 0 : 1.3)) * swayAmp;
    model.tail.rotation.y = lerp(model.tail.rotation.y, sway, 1 - Math.exp(-dt * 8));
    if (model.tail2) model.tail2.rotation.y = lerp(model.tail2.rotation.y, sway * 0.85, 1 - Math.exp(-dt * 8));
    if (type === 'theropod' || type === 'boss' || type === 'hadrosaur' || type === 'pachy') {
      // keep tail lifted horizontally: base pose already along +Z via cone orientation, group rotates y only
    }
    if (type === 'aquatic') {
      // dorsal-ventral undulation for marine mammals
      model.tail.rotation.x = Math.sin(t * swaySpeed - 0.5) * 0.16;
      if (model.tail2) model.tail2.rotation.x = Math.sin(t * swaySpeed - 1.2) * 0.24;
    }
  }

  // Head / neck
  const hp = model.headPivot;
  let targetHeadX = Math.sin(t * 1.1 + 0.5) * 0.04;
  let targetHeadY = 0;
  if (state === 'graze') targetHeadX = 0.72 + Math.sin(t * 1.7) * 0.06;
  else if (state === 'drink') targetHeadX = 0.58 + Math.sin(t * 2.1) * 0.08;
  else if (state === 'attack' || lunge > 0) targetHeadX = -0.3 + lunge * 0.75;
  else if (moving) targetHeadX = 0.05 + Math.sin(t * stride * 2) * 0.03;
  else if (dead || sleeping) targetHeadX = 0.25;
  if (state === 'follow' || state === 'idle') {
    // occasional look around
    targetHeadY = Math.sin(t * 0.55 + model.phase) * 0.22;
  }
  if (st.lookAt) {
    // handled externally via st.headYaw/headPitch
  }
  if (st.headPitch !== undefined) targetHeadX = st.headPitch;
  if (st.headYaw !== undefined) targetHeadY = st.headYaw;
  if (model.neckPivot && (state === 'graze' || state === 'drink')) {
    model.neckPivot.rotation.x = lerp(model.neckPivot.rotation.x, type === 'sauropod' ? 0.55 : 0.1, 1 - Math.exp(-dt * 4));
  }
  if (!dead && !sleeping) {
    hp.rotation.x = lerp(hp.rotation.x, targetHeadX, 1 - Math.exp(-dt * 6));
    hp.rotation.y = lerp(hp.rotation.y, targetHeadY, 1 - Math.exp(-dt * 4));
  } else {
    hp.rotation.x = lerp(hp.rotation.x, targetHeadX, 1 - Math.exp(-dt * 4));
  }
  // Jaw open when attacking / roaring / flying drake
  if (model.jaw) {
    const open = (state === 'attack' ? 0.55 : 0) + lunge * 0.6 + (state === 'flee' ? 0.12 : 0) + (type === 'flyer' && fly && sp.id === 'skydrake' ? 0.22 : 0);
    model.jaw.rotation.x = lerp(model.jaw.rotation.x, open, 1 - Math.exp(-dt * 12));
  }
  // Wings
  if (model.wingL && model.wingR) {
    const fold = fly ? 0 : 1;
    const flap = fly ? Math.sin(t * 6.5) * (model.flyerBat ? 0.62 : 0.5) : 0;
    const gliding = fly && speed > 6 && Math.sin(t * 0.4) > 0.2;
    const flapAmt = gliding ? Math.sin(t * 2.2) * 0.12 : flap;
    for (const [wing, s] of [[model.wingL, -1], [model.wingR, 1]]) {
      const targetY = fold ? wing.userData.foldedY : 0;
      const targetZ = fold ? (type === 'flyer' ? s * -0.25 : 0) : -s * (0.1 + flapAmt);
      wing.rotation.y = lerp(wing.rotation.y, targetY, 1 - Math.exp(-dt * 5));
      wing.rotation.z = lerp(wing.rotation.z, targetZ, 1 - Math.exp(-dt * (fly ? 14 : 5)));
    }
    if (fly) { model.wingL.rotation.x = 0; model.wingR.rotation.x = 0; }
  }
  // Crown shards orbit for boss
  if (model.crown?.userData.shards) {
    model.crown.userData.shards.forEach((sh, i) => { sh.rotation.y += dt * (0.9 + i * 0.2); sh.position.y += Math.sin(t * 2 + i) * dt * 0.25; });
  }
  // Glow pulse
  for (const m of model.glowMats) {
    m.emissiveIntensity = 1.5 + Math.sin(t * 3 + model.phase) * 0.55;
  }
  // Frill deploy when aggressive (dilophosaur)
  if (model.frill && sp.id !== 'triceratops') {
    const deployed = state === 'attack' || state === 'chase' || state === 'threat';
    model.frill.scale.setScalar(lerp(model.frill.scale.x, deployed ? 1.25 : 1, 1 - Math.exp(-dt * 5)));
    model.frill.rotation.x = lerp(model.frill.rotation.x, deployed ? 0.15 : 0.42, 1 - Math.exp(-dt * 5));
  }
}
