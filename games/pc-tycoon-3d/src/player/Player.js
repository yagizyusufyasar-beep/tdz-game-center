import * as THREE from 'three';
import {
  addBlobShadow,
  addBox,
  addCylinder,
  addGroup,
  addSphere,
  addTorus,
} from '../assets/BuildUtils.js';
import { createGlow, createStandard } from '../assets/Materials.js';

/**
 * Low-poly oyuncu karakteri (atölye teknisyeni / genç girişimci).
 * Model tamamen Three.js geometrileriyle kurulur; yürüme, koşma, zıplama,
 * düşme, iniş ve boşta bekleme animasyonları prosedürel olarak üretilir.
 *
 * Modelin ön yönü +Z'dir. Kök nokta ayak tabanıdır (y = 0).
 */
export class Player {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'player';
    scene.add(this.group);

    this.materials = {
      hoodie: createStandard(0xf28a3e, { roughness: 0.84 }),
      hoodieDark: createStandard(0xc75f24, { roughness: 0.86 }),
      pocket: createStandard(0xdc742e, { roughness: 0.86 }),
      pants: createStandard(0x24364b, { roughness: 0.88 }),
      pantsLight: createStandard(0x30495f, { roughness: 0.88 }),
      shoeWhite: createStandard(0xf0eee8, { roughness: 0.74 }),
      shoeDark: createStandard(0x263240, { roughness: 0.8 }),
      skin: createStandard(0xe7b28b, { roughness: 0.78 }),
      skinDark: createStandard(0xcb946e, { roughness: 0.8 }),
      hair: createStandard(0x2a1f1a, { roughness: 0.9 }),
      eyeWhite: createStandard(0xf7f4ee, { roughness: 0.5 }),
      eyeDark: createStandard(0x17202b, { roughness: 0.45 }),
      mouth: createStandard(0x8d4c40, { roughness: 0.8 }),
      headphone: createStandard(0x1b222c, { roughness: 0.55, metalness: 0.35 }),
      badge: createStandard(0xf6f1e7, { roughness: 0.7 }),
      zipper: createStandard(0x2d343e, { roughness: 0.5, metalness: 0.4 }),
      accent: createGlow(0x062a33, 0x35d6ff, 1.8),
    };

    // Animasyon durumu
    this.phase = 0;
    this.idleTime = 0;
    this.moveBlend = 0;
    this.runBlend = 0;
    this.airBlend = 0;
    this.landTimer = 0;
    this.landDuration = 0.22;

    this.buildModel();

    // Karakterin altındaki yumuşak temas gölgesi (zıplarken küçülür / solar)
    this.shadowBlob = addBlobShadow(scene, 1.05, 1.05, 0, 0.013, 0, 0.46);
    this.group.rotation.y = Math.PI;
  }

  buildModel() {
    const m = this.materials;

    /* ---------------- Kalça ve gövde ---------------- */
    this.hips = addGroup(this.group, 'hips', 0, 0.92, 0);
    addBox(this.hips, m.pants, [0.34, 0.2, 0.23], [0, 0.02, 0], { rounded: 0.065, segments: 2 });

    this.torso = addGroup(this.hips, 'torso', 0, 0.06, 0);

    // Kapüşonlu Sweatshirt gövdesi
    addBox(this.torso, m.hoodie, [0.47, 0.46, 0.29], [0, 0.25, 0], { rounded: 0.09, segments: 2 });
    addBox(this.torso, m.hoodieDark, [0.43, 0.075, 0.28], [0, 0.035, 0], { rounded: 0.035, segments: 2 });
    // Kanguru cebi
    addBox(this.torso, m.pocket, [0.27, 0.125, 0.04], [0, 0.135, 0.142], { rounded: 0.03, segments: 2 });
    addBox(this.torso, m.hoodieDark, [0.2, 0.012, 0.012], [0, 0.195, 0.165], { rounded: 0.005, cast: false });
    // Fermuar
    addBox(this.torso, m.zipper, [0.014, 0.39, 0.014], [0, 0.255, 0.151], { rounded: 0.004, cast: false });
    addBox(this.torso, m.zipper, [0.026, 0.032, 0.02], [0, 0.425, 0.156], { rounded: 0.006, cast: false });
    // Göğüs arma / yaka etiketi
    addBox(this.torso, m.badge, [0.085, 0.052, 0.012], [0.125, 0.365, 0.15], { rounded: 0.012, cast: false });
    addBox(this.torso, m.accent, [0.046, 0.014, 0.008], [0.125, 0.365, 0.158], { rounded: 0.004, cast: false });

    // İndirilmiş kapüşon
    addSphere(this.torso, m.hoodieDark, 0.145, [0.0, 0.475, -0.14], {
      detail: 1,
      scale: [1.12, 0.52, 0.72],
      rot: [0.25, 0, 0],
    });
    addSphere(this.torso, m.hoodie, 0.12, [0.0, 0.5, -0.11], {
      detail: 1,
      scale: [1.0, 0.46, 0.7],
      rot: [0.35, 0, 0],
    });
    // Yaka kenarları
    addBox(this.torso, m.hoodieDark, [0.105, 0.05, 0.15], [-0.108, 0.492, 0.025], {
      rounded: 0.025,
      rot: [0.1, 0, -0.32],
    });
    addBox(this.torso, m.hoodieDark, [0.105, 0.05, 0.15], [0.108, 0.492, 0.025], {
      rounded: 0.025,
      rot: [0.1, 0, 0.32],
    });

    // Boyun
    addCylinder(this.torso, m.skin, [0.068, 0.076, 0.11], [0, 0.512, 0.005], { segments: 8 });

    // Boyunda kulaklık (boyun bandı + kulaklık yastıkları)
    this.buildHeadphones();

    /* ---------------- Kafa ---------------- */
    this.head = addGroup(this.torso, 'head', 0, 0.555, 0.005);

    addSphere(this.head, m.skin, 0.15, [0, 0.105, 0], { detail: 2, scale: [0.95, 1.1, 0.97] });
    // Kulaklar
    addSphere(this.head, m.skinDark, 0.034, [-0.146, 0.105, -0.005], { detail: 1, scale: [0.55, 1.0, 0.75] });
    addSphere(this.head, m.skinDark, 0.034, [0.146, 0.105, -0.005], { detail: 1, scale: [0.55, 1.0, 0.75] });

    // Gözler
    for (const side of [-1, 1]) {
      addSphere(this.head, m.eyeWhite, 0.028, [side * 0.055, 0.118, 0.128], {
        detail: 1,
        scale: [0.85, 1.05, 0.45],
        cast: false,
      });
      addSphere(this.head, m.eyeDark, 0.016, [side * 0.055, 0.116, 0.142], {
        detail: 1,
        scale: [0.9, 1.15, 0.5],
        cast: false,
      });
      // Kaşlar
      addBox(this.head, m.hair, [0.056, 0.013, 0.014], [side * 0.056, 0.16, 0.138], {
        rounded: 0.005,
        rot: [0, 0, side * -0.09],
        cast: false,
      });
    }
    // Burun
    addSphere(this.head, m.skinDark, 0.024, [0, 0.086, 0.147], { detail: 1, scale: [0.75, 1.05, 1.15] });
    // Ağız (hafif gülümseme)
    addBox(this.head, m.mouth, [0.05, 0.01, 0.012], [0, 0.036, 0.139], { rounded: 0.004, cast: false });
    addBox(this.head, m.mouth, [0.015, 0.01, 0.011], [-0.03, 0.041, 0.137], {
      rounded: 0.004,
      rot: [0, 0, 0.35],
      cast: false,
    });
    addBox(this.head, m.mouth, [0.015, 0.01, 0.011], [0.03, 0.041, 0.137], {
      rounded: 0.004,
      rot: [0, 0, -0.35],
      cast: false,
    });

    // Saç: geriye yatık low-poly başlık + ön perçem
    const hairGeo = new THREE.SphereGeometry(0.164, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const hairCap = new THREE.Mesh(hairGeo, m.hair);
    hairCap.position.set(0, 0.135, -0.012);
    hairCap.rotation.x = -0.42;
    hairCap.castShadow = true;
    hairCap.receiveShadow = true;
    this.head.add(hairCap);
    addSphere(this.head, m.hair, 0.085, [0.04, 0.232, 0.088], {
      detail: 1,
      scale: [1.32, 0.55, 0.82],
      rot: [0.15, 0.3, 0.12],
    });
    addSphere(this.head, m.hair, 0.062, [-0.072, 0.215, 0.094], {
      detail: 1,
      scale: [0.9, 0.52, 0.78],
      rot: [0.1, -0.2, -0.2],
    });
    // Arka saç tutamı
    addSphere(this.head, m.hair, 0.095, [0, 0.105, -0.115], { detail: 1, scale: [1.15, 0.85, 0.5] });

    /* ---------------- Kollar ---------------- */
    this.leftShoulder = addGroup(this.torso, 'shoulder-L', -0.292, 0.425, 0);
    this.leftElbow = this.buildArm(this.leftShoulder, -1);
    this.rightShoulder = addGroup(this.torso, 'shoulder-R', 0.292, 0.425, 0);
    this.rightElbow = this.buildArm(this.rightShoulder, 1);

    /* ---------------- Bacaklar ---------------- */
    this.leftHip = addGroup(this.hips, 'hip-L', -0.105, -0.01, 0);
    this.leftKnee = this.buildLeg(this.leftHip, -1);
    this.rightHip = addGroup(this.hips, 'hip-R', 0.105, -0.01, 0);
    this.rightKnee = this.buildLeg(this.rightHip, 1);

    // Duruş pozisyonları
    this.leftHip.rotation.z = -0.025;
    this.rightHip.rotation.z = 0.025;
    this.leftShoulder.rotation.z = -0.07;
    this.rightShoulder.rotation.z = 0.07;
    this.leftElbow.rotation.x = -0.24;
    this.rightElbow.rotation.x = -0.24;
  }

  buildArm(shoulder, side) {
    const m = this.materials;
    addSphere(shoulder, m.hoodie, 0.098, [0, 0, 0], { detail: 1 });
    addCylinder(shoulder, m.hoodie, [0.088, 0.076, 0.28], [0, -0.155, 0], { segments: 7 });
    addCylinder(shoulder, m.hoodieDark, [0.081, 0.079, 0.032], [0, -0.272, 0], { segments: 7 });

    const elbow = addGroup(shoulder, 'elbow', 0, -0.3, 0);
    addSphere(elbow, m.hoodie, 0.078, [0, 0, 0], { detail: 1 });
    addCylinder(elbow, m.hoodie, [0.076, 0.062, 0.23], [0, -0.12, 0], { segments: 7 });
    addCylinder(elbow, m.hoodieDark, [0.064, 0.064, 0.05], [0, -0.245, 0], { segments: 7 });
    // El
    addSphere(elbow, m.skin, 0.06, [0, -0.3, 0.006], { detail: 1, scale: [0.85, 1.12, 0.78] });
    // Başparmak
    addSphere(elbow, m.skin, 0.028, [side * -0.018, -0.282, 0.048], { detail: 1, scale: [0.75, 1.05, 0.75] });
    return elbow;
  }

  buildLeg(hip, side) {
    const m = this.materials;
    addCylinder(hip, m.pants, [0.102, 0.085, 0.41], [0, -0.205, 0], { segments: 7 });
    // Kargo cep detayı
    addBox(hip, m.pantsLight, [0.032, 0.115, 0.105], [side * 0.088, -0.225, 0.005], { rounded: 0.014, segments: 1 });

    const knee = addGroup(hip, 'knee', 0, -0.42, 0);
    addSphere(knee, m.pants, 0.086, [0, 0, 0], { detail: 1 });
    addCylinder(knee, m.pants, [0.084, 0.07, 0.38], [0, -0.19, 0], { segments: 7 });
    addCylinder(knee, m.pantsLight, [0.074, 0.07, 0.04], [0, -0.375, 0], { segments: 7 });

    // Ayakkabı
    const shoe = addGroup(knee, 'shoe', 0, -0.39, 0);
    addBox(shoe, m.shoeWhite, [0.132, 0.058, 0.285], [0, -0.065, 0.055], { rounded: 0.028, segments: 2 });
    addBox(shoe, m.shoeDark, [0.12, 0.08, 0.23], [0, -0.008, 0.045], { rounded: 0.035, segments: 2 });
    addBox(shoe, m.shoeWhite, [0.124, 0.058, 0.095], [0, -0.032, 0.14], { rounded: 0.026, segments: 2 });
    // Bağcıklar
    addBox(shoe, m.shoeWhite, [0.075, 0.012, 0.014], [0, 0.033, 0.052], { rounded: 0.005, cast: false });
    addBox(shoe, m.shoeWhite, [0.075, 0.012, 0.014], [0, 0.034, 0.086], { rounded: 0.005, cast: false });
    // Topuk etiketi
    addBox(shoe, m.hoodie, [0.045, 0.05, 0.02], [0, 0.015, -0.068], { rounded: 0.008 });
    // Ayakkabı yan şeridi
    addBox(shoe, m.shoeWhite, [0.128, 0.016, 0.12], [0, -0.02, 0.02], { rounded: 0.007, cast: false });
    return knee;
  }

  buildHeadphones() {
    const m = this.materials;
    // Boyun arkasından geçen yarım halka
    addTorus(this.torso, m.headphone, [0.155, 0.019, 6, 18, Math.PI], [0, 0.458, -0.035], { cast: false });
    addTorus(this.torso, m.accent, [0.12, 0.007, 4, 16, Math.PI], [0, 0.46, -0.02], { cast: false });
    for (const side of [-1, 1]) {
      // Kulaklık yastığı
      addCylinder(this.torso, m.headphone, [0.06, 0.06, 0.045], [side * 0.166, 0.478, 0.005], {
        segments: 12,
        rot: [0, 0, Math.PI / 2],
      });
      addCylinder(this.torso, m.zipper, [0.044, 0.044, 0.05], [side * 0.168, 0.478, 0.005], {
        segments: 10,
        rot: [0, 0, Math.PI / 2],
        cast: false,
      });
      addTorus(this.torso, m.accent, [0.04, 0.008, 4, 14], [side * 0.195, 0.478, 0.005], {
        rot: [0, Math.PI / 2, 0],
        cast: false,
      });
    }
  }

  /**
   * Prosedürel animasyon.
   * @param {number} dt
   * @param {{speed?:number, speedRatio?:number, grounded?:boolean, vy?:number, landed?:number}} motion
   */
  update(dt, motion = {}) {
    const speed = motion.speed ?? 0;
    const speedRatio = motion.speedRatio ?? 0;
    const grounded = motion.grounded ?? true;
    const vy = motion.vy ?? 0;
    const landed = motion.landed ?? 0;

    this.idleTime += dt;

    // Yürüme/kosma ritmi hıza bağlıdır
    if (speed > 0.08) {
      this.phase += dt * (1.35 + speed * 2.1);
    }

    const moveTarget = speed > 0.08 ? 1 : 0;
    const runTarget = THREE.MathUtils.clamp((speed - 2.85) / 1.7, 0, 1);
    this.moveBlend = THREE.MathUtils.damp(this.moveBlend, moveTarget, 11, dt);
    this.runBlend = THREE.MathUtils.damp(this.runBlend, runTarget, 8, dt);
    this.airBlend = THREE.MathUtils.damp(this.airBlend, grounded ? 0 : 1, 12, dt);

    if (landed > 0.05) {
      this.landTimer = this.landDuration * Math.min(1, 0.55 + landed * 0.6);
    }
    let squash = 0;
    if (this.landTimer > 0) {
      this.landTimer = Math.max(0, this.landTimer - dt);
      const progress = 1 - this.landTimer / this.landDuration;
      squash = Math.sin(Math.min(1, progress) * Math.PI);
    }

    const p = this.phase;
    const sinP = Math.sin(p);
    const cosP = Math.cos(p);
    const move = this.moveBlend * (1 - this.airBlend);
    const run = this.runBlend;
    const air = this.airBlend;
    const idle = 1 - this.moveBlend;

    const breath = Math.sin(this.idleTime * 1.7) * 0.007;
    const idleSway = Math.sin(this.idleTime * 0.85);

    /* Gövde / kalça */
    this.hips.position.y = 0.92
      - Math.abs(cosP) * (0.026 + run * 0.022) * move
      - squash * 0.10
      + breath * 0.35;
    this.hips.rotation.y = -sinP * 0.075 * move;
    this.hips.rotation.z = idleSway * 0.014 * idle;

    this.torso.position.y = 0.06 + breath * 0.5;
    this.torso.rotation.x = (0.035 + run * 0.145) * move + breath * 0.6 + squash * 0.13 + air * 0.05;
    this.torso.rotation.y = sinP * 0.1 * move * (1 + run * 0.25);
    this.torso.rotation.z = idleSway * 0.016 * idle;

    /* Kafa */
    this.head.rotation.y = -sinP * 0.05 * move + Math.sin(this.idleTime * 0.42) * 0.065 * idle;
    this.head.rotation.x = -0.015 - this.torso.rotation.x * 0.45 + air * 0.04;
    this.head.rotation.z = -this.torso.rotation.z * 0.6;

    /* Bacaklar */
    const legAmp = 0.5 + run * 0.43;
    const leftHipWalk = -sinP * legAmp * move;
    const rightHipWalk = sinP * legAmp * move;
    const leftKneeWalk = Math.max(0, Math.sin(p - 0.65)) * (0.55 + run * 0.62) * move + run * 0.1 * move;
    const rightKneeWalk = Math.max(0, Math.sin(p + Math.PI - 0.65)) * (0.55 + run * 0.62) * move + run * 0.1 * move;

    const airTilt = THREE.MathUtils.clamp(vy * 0.035, -0.16, 0.16);
    const airHipL = -0.42 + airTilt;
    const airHipR = 0.24 - airTilt * 0.5;
    const airKneeL = 0.86;
    const airKneeR = 0.52;

    this.leftHip.rotation.x = THREE.MathUtils.lerp(leftHipWalk + squash * 0.22, airHipL, air);
    this.rightHip.rotation.x = THREE.MathUtils.lerp(rightHipWalk + squash * 0.22, airHipR, air);
    this.leftHip.rotation.z = -0.025 - air * 0.05;
    this.rightHip.rotation.z = 0.025 + air * 0.05;

    this.leftKnee.rotation.x = THREE.MathUtils.lerp(leftKneeWalk + 0.035 + squash * 0.5, airKneeL, air);
    this.rightKnee.rotation.x = THREE.MathUtils.lerp(rightKneeWalk + 0.035 + squash * 0.5, airKneeR, air);

    /* Kollar */
    const armAmp = 0.48 + run * 0.36;
    const armSwing = sinP * armAmp * move;
    const baseBend = -(0.24 + run * 0.66 * move + 0.16 * move + air * 0.28);

    const leftArmX = armSwing - air * 0.32 + idleSway * 0.018 * idle;
    const rightArmX = -armSwing - air * 0.32 - idleSway * 0.018 * idle;

    this.leftShoulder.rotation.x = leftArmX;
    this.rightShoulder.rotation.x = rightArmX;
    this.leftShoulder.rotation.z = -0.07 - air * 0.38;
    this.rightShoulder.rotation.z = 0.07 + air * 0.38;
    this.leftElbow.rotation.x = baseBend - Math.max(0, -leftArmX) * 0.22 - air * 0.2;
    this.rightElbow.rotation.x = baseBend - Math.max(0, -rightArmX) * 0.22 - air * 0.2;

    // Hız arttıkça hafifçe öne eğilmiş silüet (görsel geri bildirim)
    const leanFromSpeed = THREE.MathUtils.clamp(speedRatio, 0, 1) * 0.03;
    this.torso.rotation.x += leanFromSpeed * move;
  }

  /** Karakter gölgesini zeminle senkronize eder. */
  updateShadow(x, z, feetY) {
    const airHeight = Math.max(0, feetY);
    const s = 1 + Math.min(0.5, airHeight * 0.32);
    this.shadowBlob.position.set(x, 0.013, z);
    this.shadowBlob.scale.set(s, s, 1);
    this.shadowBlob.material.opacity = 0.46 * Math.max(0.28, 1 - airHeight * 0.45);
  }

  setVisible(visible) {
    this.group.visible = visible;
    this.shadowBlob.visible = visible;
  }
}
