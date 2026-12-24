import * as THREE from 'three';
import {
  addBlobShadow,
  addBox,
  addCylinder,
  addGroup,
  addInstancedBoxes,
  addPlane,
  addSphere,
  addTorus,
  addTube,
  getCylinderGeometry,
  getIcoGeometry,
} from '../assets/BuildUtils.js';
import {
  MATERIALS,
  createGlow,
  createStandard,
  getBoxBodyMaterial,
  getBoxLabelMaterial,
  getPosterMaterial,
} from '../assets/Materials.js';
import { batchStaticMeshes } from '../assets/StaticBatcher.js';
import { getTagTexture } from '../assets/Textures.js';

/**
 * Dükkân mobilyaları, teşhir ürünleri ve dekorasyon.
 * Tüm konumlar metre cinsindendir; çarpışma kutuları görsel ölçülerle uyumludur.
 */
export class Furniture {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.group = addGroup(scene, 'shop-furniture');

    // Teşhir bilgisayarları için ortak malzemeler
    this.displayDarkMat = createStandard(0x151b24, { roughness: 0.46, metalness: 0.55 });
    this.displayWhiteMat = createStandard(0xe2ddd2, { roughness: 0.55, metalness: 0.12 });
    this.displayTrimMat = createStandard(0x364252, { roughness: 0.42, metalness: 0.55 });
    this.displayInteriorMat = createStandard(0x0b1016, { roughness: 0.72, metalness: 0.25 });
    this.displayAccents = [
      createGlow(0x062a33, 0x35d6ff, 2.1), // camgöbeği
      createGlow(0x2c0a30, 0xe45bff, 2.1), // mor-pembe
      createGlow(0x33170a, 0xff8a3d, 2.1), // turuncu
      createGlow(0x062a1c, 0x4fe092, 2.0), // yeşil
    ];
    this.knobGeo = getIcoGeometry(1, 0);

    this.buildWorkbench();
    this.buildLeftShelf();
    this.buildRightCabinet();
    this.buildLounge();
    this.buildPedestals();
    this.buildCoffeeBar();
    this.buildPlantsAndDecor();
    this.buildEntrance();

    // Tüm mobilya ve dekor statiktir: malzemeye göre tek mesh'lerde birleştir
    batchStaticMeshes(this.group);
  }

  /* ================================================================ */
  /* Yardımcılar                                                       */
  /* ================================================================ */

  addRod(parent, material, a, b, radius = 0.015, segments = 7) {
    const start = new THREE.Vector3(a[0], a[1], a[2]);
    const end = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = end.clone().sub(start);
    const len = Math.max(0.001, dir.length());
    const fixedLen = Math.round(len * 1000) / 1000;
    const geometry = getCylinderGeometry(radius, radius, fixedLen, segments);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** Raflarda kullanılan markalı ürün kutusu. y parametresi kutunun MERKEZ yüksekliğidir. */
  createProductBox({ w, h, d, label, x, y, z, rotY = 0, parent = this.group }) {
    const g = addGroup(parent, `box-${label}`, x, y, z, [0, rotY, 0]);
    addBox(g, getBoxBodyMaterial(label), [w, h, d], [0, 0, 0], { rounded: 0.012, segments: 2 });
    const labelSize = Math.min(w * 0.88, h * 0.88, 0.5);
    addPlane(g, getBoxLabelMaterial(label), [labelSize, labelSize], [0, 0, d / 2 + 0.002], {
      cast: false,
      receive: false,
    });
    // Koli bandı / üst dudak çizgisi
    addBox(g, MATERIALS.cardboardLight, [w * 0.24, 0.006, 0.045], [0, h / 2 + 0.003, 0], {
      rot: [0, 0, 0],
      rounded: 0.002,
      cast: false,
    });
    // Yan yüz vurgu şeridi
    addBox(g, MATERIALS.tape, [0.006, h * 0.18, d * 0.86], [-w / 2 - 0.002, -h * 0.22, 0], {
      rounded: 0.002,
      cast: false,
    });
    return g;
  }

  /** Markasız sade saklama kolisi. */
  createStorageBox({ w, h, d, x, y, z, rotY = 0, material = MATERIALS.cardboard, parent = this.group }) {
    const g = addGroup(parent, 'storage-box', x, y, z, [0, rotY, 0]);
    addBox(g, material, [w, h, d], [0, 0, 0], { rounded: 0.012, segments: 2 });
    addBox(g, MATERIALS.tape, [w * 0.22, 0.006, d + 0.004], [0, h / 2 + 0.002, 0], { rounded: 0.002, cast: false });
    addBox(g, MATERIALS.tape, [w * 0.22, 0.006, d * 0.3], [0, h / 2 + 0.003, d * 0.36], { rounded: 0.002, cast: false });
    // Etiket
    addBox(g, MATERIALS.paper, [w * 0.3, h * 0.2, 0.005], [w * 0.16, 0.0, d / 2 + 0.003], { cast: false });
    return g;
  }

  /** Küçük sukulent / kaktüs saksısı. */
  createSucculent(parent, x, y, z, scale = 1, potMat = MATERIALS.ceramic) {
    const g = addGroup(parent, 'succulent', x, y, z);
    addCylinder(g, potMat, [0.052, 0.041, 0.07], [0, 0.035, 0], { segments: 8 });
    addCylinder(g, MATERIALS.soil, [0.047, 0.047, 0.008], [0, 0.071, 0], { segments: 8, cast: false });
    const leafMats = [MATERIALS.leafA, MATERIALS.leafC, MATERIALS.leafD, MATERIALS.leafB];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const r = i === 0 ? 0.0 : 0.028;
      const h = i === 0 ? 0.105 : 0.075 + (i % 2) * 0.02;
      addBox(
        g,
        leafMats[i % leafMats.length],
        [0.034, 0.085, 0.022],
        [Math.cos(a) * r, 0.075 + h * 0.42, Math.sin(a) * r],
        {
          rot: [Math.sin(a) * 0.5, a, -Math.cos(a) * 0.5],
          rounded: 0.014,
          segments: 1,
          cast: false,
        }
      );
    }
    g.scale.setScalar(scale);
    return g;
  }

  /** Duvar posteri (çerçeveli). Varsayılan yön +Z'dir; rotY ile duvara çevrilir. */
  addPoster(kind, x, y, z, rotY, w = 1.0, h = 1.5) {
    const g = addGroup(this.group, `poster-${kind}`, x, y, z, [0, rotY, 0]);
    addBox(g, MATERIALS.blackMatte, [w + 0.08, h + 0.08, 0.035], [0, 0, 0], { rounded: 0.012 });
    addBox(g, MATERIALS.woodDark, [w + 0.035, h + 0.035, 0.012], [0, 0, 0.019], { rounded: 0.004, cast: false });
    addPlane(g, getPosterMaterial(kind), [w, h], [0, 0, 0.0265], { cast: false, receive: false });
    return g;
  }

  addSticker(parent, texture, size, position, rot = [0, 0, 0]) {
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.16,
      roughness: 0.6,
      metalness: 0.02,
    });
    return addPlane(parent, material, size, position, { rot, cast: false, receive: false });
  }

  /* ================================================================ */
  /* Teşhir bilgisayarı (sadeleştirilmiş ama detaylı kasa)             */
  /* ================================================================ */

  createDisplayPC({ body = 'dark', accentIndex = 0, x = 0, y = 0, z = 0, rotY = 0, scale = 1 }) {
    const g = addGroup(null, 'display-pc', x, y, z, [0, rotY, 0]);
    const bodyMat = body === 'white' ? this.displayWhiteMat : this.displayDarkMat;
    const trimMat = body === 'white' ? this.displayTrimMat : this.displayDarkMat;
    const accent = this.displayAccents[accentIndex % this.displayAccents.length];
    const W = 0.44;
    const H = 0.46;
    const D = 0.22;

    // Ayaklar
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCylinder(g, MATERIALS.rubber, [0.019, 0.019, 0.025], [sx * 0.16, 0.0125, sz * 0.07], {
          segments: 8,
          cast: false,
        });
      }
    }

    // Kabuk
    addBox(g, bodyMat, [W, 0.024, D], [0, 0.036, 0], { rounded: 0.006 });
    addBox(g, bodyMat, [W, 0.026, D], [0, H - 0.013, 0], { rounded: 0.006 });
    addBox(g, bodyMat, [W, H - 0.05, 0.02], [0, H / 2 + 0.006, -D / 2 + 0.01]);
    addBox(g, bodyMat, [0.024, H - 0.05, D], [-W / 2 + 0.012, H / 2 + 0.006, 0]);

    // Ön çerçeve (+X yönü)
    addBox(g, bodyMat, [0.024, H - 0.04, 0.024], [W / 2 - 0.012, H / 2 + 0.005, D / 2 - 0.012], { rounded: 0.006 });
    addBox(g, bodyMat, [0.024, H - 0.04, 0.024], [W / 2 - 0.012, H / 2 + 0.005, -D / 2 + 0.012], { rounded: 0.006 });
    addBox(g, bodyMat, [0.024, 0.026, D], [W / 2 - 0.012, H - 0.025, 0], { rounded: 0.006 });
    addBox(g, bodyMat, [0.024, 0.032, D], [W / 2 - 0.012, 0.052, 0], { rounded: 0.006 });
    addBox(g, this.displayInteriorMat, [0.01, H - 0.085, D - 0.065], [W / 2 - 0.028, H / 2 + 0.008, 0], {
      cast: false,
    });

    // Ön fan RGB halkaları
    for (const fy of [0.155, 0.27, 0.385]) {
      addTorus(g, accent, [0.043, 0.0065, 5, 18], [W / 2 + 0.002, fy, 0], {
        rot: [0, Math.PI / 2, 0],
        cast: false,
      });
      addCylinder(g, MATERIALS.blackGloss, [0.015, 0.015, 0.014], [W / 2 + 0.004, fy, 0], {
        segments: 8,
        rot: [0, 0, Math.PI / 2],
        cast: false,
      });
      // Fan kanatları (statik, ince çapraz çizgiler)
      addBox(g, MATERIALS.metalMid, [0.004, 0.034, 0.009], [W / 2 + 0.011, fy + 0.018, 0], {
        rot: [0.5, 0, 0],
        cast: false,
      });
      addBox(g, MATERIALS.metalMid, [0.004, 0.034, 0.009], [W / 2 + 0.011, fy - 0.018, 0], {
        rot: [-0.5, 0, 0],
        cast: false,
      });
    }

    // Cam yan panel (+Z yönü)
    addBox(g, MATERIALS.glassPC, [W - 0.055, H - 0.085, 0.006], [0, H / 2 + 0.01, D / 2 - 0.007], {
      cast: false,
      receive: false,
    });
    addBox(g, bodyMat, [0.026, H - 0.045, 0.028], [W / 2 - 0.013, H / 2 + 0.008, D / 2 - 0.014], { rounded: 0.006 });
    addBox(g, bodyMat, [0.026, H - 0.045, 0.028], [-W / 2 + 0.013, H / 2 + 0.008, D / 2 - 0.014], { rounded: 0.006 });
    addBox(g, bodyMat, [W, 0.026, 0.028], [0, H - 0.025, D / 2 - 0.014], { rounded: 0.006 });
    addBox(g, bodyMat, [W, 0.03, 0.028], [0, 0.05, D / 2 - 0.014], { rounded: 0.006 });

    // İç donanım silüetleri (camdan görünür)
    addBox(g, MATERIALS.pcbGreen, [0.24, 0.25, 0.012], [0.01, H * 0.56, -0.035], { rounded: 0.003, cast: false });
    addBox(g, trimMat, [W - 0.09, 0.08, D - 0.055], [0, 0.09, 0.012], { rounded: 0.006, cast: false });
    // İşlemci soğutucusu
    addBox(g, MATERIALS.aluminum, [0.075, 0.09, 0.045], [-0.04, H * 0.66, 0.012], { rounded: 0.004, cast: false });
    addTorus(g, accent, [0.038, 0.006, 5, 20], [-0.04, H * 0.66, 0.045], { cast: false });
    addCylinder(g, MATERIALS.blackGloss, [0.016, 0.016, 0.012], [-0.04, H * 0.66, 0.047], {
      segments: 8,
      rot: [Math.PI / 2, 0, 0],
      cast: false,
    });
    // Ekran kartı
    addBox(g, trimMat, [0.21, 0.046, 0.038], [0.035, H * 0.42, 0.033], { rounded: 0.008, cast: false });
    addBox(g, accent, [0.15, 0.008, 0.006], [0.035, H * 0.42 - 0.014, 0.054], { rounded: 0.002, cast: false });
    // RAM çubukları
    for (let i = 0; i < 2; i++) {
      addBox(g, MATERIALS.metalMid, [0.012, 0.09, 0.028], [0.126 - i * 0.02, H * 0.64, 0.014], {
        rounded: 0.003,
        cast: false,
      });
      addBox(g, accent, [0.013, 0.012, 0.03], [0.126 - i * 0.02, H * 0.64 + 0.05, 0.015], {
        rounded: 0.002,
        cast: false,
      });
    }

    // Üst güç düğmesi
    addTorus(g, accent, [0.011, 0.003, 4, 12], [W / 2 - 0.075, H + 0.001, 0.03], {
      rot: [Math.PI / 2, 0, 0],
      cast: false,
    });

    g.scale.setScalar(scale);
    this.group.add(g);
    return g;
  }

  /* ================================================================ */
  /* Çalışma masası                                                    */
  /* ================================================================ */

  buildWorkbench() {
    const g = this.group;
    const cx = 1.55;
    const cz = -4.52;

    // Masa tablası
    addBox(g, MATERIALS.woodTop, [3.62, 0.065, 0.88], [cx, 0.8875, cz], { rounded: 0.015, segments: 3 });
    addBox(g, MATERIALS.metalDark, [3.46, 0.055, 0.74], [cx, 0.832, cz], { rounded: 0.01 });
    // Ön kenar altı LED şerit
    addBox(g, MATERIALS.ledCool, [3.24, 0.014, 0.022], [cx, 0.842, -4.072], { rounded: 0.004, cast: false });

    // Metal ayaklar
    const legMat = MATERIALS.metalDark;
    const legs = [
      [-0.135, -4.16],
      [-0.135, -4.88],
      [2.095, -4.16],
      [2.095, -4.88],
    ];
    for (const [lx, lz] of legs) {
      addBox(g, legMat, [0.075, 0.80, 0.075], [lx, 0.40, lz], { rounded: 0.01 });
      addBox(g, MATERIALS.rubber, [0.09, 0.022, 0.09], [lx, 0.011, lz], { rounded: 0.008, cast: false });
    }
    // Alt raylar
    addBox(g, legMat, [2.23, 0.05, 0.05], [0.98, 0.795, -4.16], { rounded: 0.008 });
    addBox(g, legMat, [2.23, 0.05, 0.05], [0.98, 0.795, -4.88], { rounded: 0.008 });
    addBox(g, legMat, [0.05, 0.05, 0.72], [-0.135, 0.795, -4.52], { rounded: 0.008 });
    addBox(g, legMat, [0.05, 0.05, 0.72], [2.095, 0.795, -4.52], { rounded: 0.008 });

    // Sağ taraftaki çekmeceli dolap
    const drawerMat = createStandard(0x1c2c3d, { roughness: 0.6, metalness: 0.22 });
    const drawerFrontMat = createStandard(0x24384d, { roughness: 0.55, metalness: 0.2 });
    addBox(g, drawerMat, [1.06, 0.79, 0.72], [2.72, 0.445, -4.52], { rounded: 0.018 });
    addBox(g, MATERIALS.blackMatte, [0.96, 0.05, 0.62], [2.72, 0.028, -4.53], { rounded: 0.01 });
    const drawerYs = [0.205, 0.44, 0.675];
    for (const dy of drawerYs) {
      addBox(g, drawerFrontMat, [0.98, 0.212, 0.032], [2.72, dy, -4.148], { rounded: 0.012 });
      addCylinder(g, MATERIALS.metalLight, [0.013, 0.013, 0.30], [2.72, dy + 0.062, -4.115], {
        segments: 8,
        rot: [0, 0, Math.PI / 2],
      });
      addCylinder(g, MATERIALS.metalLight, [0.011, 0.011, 0.03], [2.6, dy + 0.062, -4.14], {
        segments: 6,
        rot: [Math.PI / 2, 0, 0],
      });
      addCylinder(g, MATERIALS.metalLight, [0.011, 0.011, 0.03], [2.84, dy + 0.062, -4.14], {
        segments: 6,
        rot: [Math.PI / 2, 0, 0],
      });
    }

    // Alt ahşap raf
    addBox(g, MATERIALS.woodOak, [1.9, 0.04, 0.68], [0.95, 0.28, -4.52], { rounded: 0.01 });
    addBox(g, MATERIALS.metalDark, [0.04, 0.10, 0.04], [0.05, 0.35, -4.84], { rounded: 0.006 });
    addBox(g, MATERIALS.metalDark, [0.04, 0.10, 0.04], [1.85, 0.35, -4.84], { rounded: 0.006 });

    // Alt raftaki ürünler
    this.createProductBox({ label: 'aero', w: 0.46, h: 0.32, d: 0.34, x: 0.30, y: 0.30 + 0.16, z: -4.56, rotY: 0.04 });
    this.createProductBox({ label: 'fusion', w: 0.34, h: 0.24, d: 0.28, x: 0.76, y: 0.30 + 0.12, z: -4.52, rotY: -0.06 });

    // Alet çantası
    const toolbox = addGroup(g, 'toolbox', 1.26, 0.30, -4.52, [0, 0.05, 0]);
    addBox(toolbox, MATERIALS.orange, [0.46, 0.25, 0.28], [0, 0.125, 0], { rounded: 0.025 });
    addBox(toolbox, MATERIALS.metalDark, [0.48, 0.03, 0.30], [0, 0.255, 0], { rounded: 0.012 });
    addTorus(toolbox, MATERIALS.metalLight, [0.10, 0.014, 6, 12, Math.PI], [0, 0.27, 0], { rot: [0, 0, 0] });
    addBox(toolbox, MATERIALS.metalLight, [0.06, 0.07, 0.02], [0, 0.19, 0.146], { rounded: 0.006 });
    addBox(toolbox, MATERIALS.blackMatte, [0.07, 0.03, 0.022], [0, 0.205, 0.15], { rounded: 0.004, cast: false });

    // Sarılı kablo makarası
    addTorus(g, MATERIALS.rubber, [0.105, 0.024, 6, 16], [1.68, 0.315, -4.4], { rot: [Math.PI / 2, 0, 0] });
    addTorus(g, MATERIALS.orange, [0.105, 0.02, 6, 16], [1.68, 0.33, -4.4], { rot: [Math.PI / 2, 0, 0.15] });

    /* ---------------- Masa üstü ---------------- */

    // Çalışma matı
    addBox(g, MATERIALS.blackMatte, [1.54, 0.009, 0.47], [1.62, 0.9245, -4.3], { rounded: 0.02, cast: false });
    addPlane(g, MATERIALS.deskMat, [1.50, 0.45], [1.62, 0.9297, -4.3], { rot: [-Math.PI / 2, 0, 0], cast: false, receive: true });

    /* --- Monitör --- */
    addBox(g, MATERIALS.blackMatte, [0.36, 0.022, 0.24], [1.52, 0.931, -4.72], { rounded: 0.012 });
    addBox(g, MATERIALS.metalDark, [0.065, 0.25, 0.05], [1.52, 1.065, -4.755], { rounded: 0.018, rot: [-0.08, 0, 0] });
    const monitor = addGroup(g, 'monitor', 1.52, 1.305, -4.66, [-0.055, 0, 0]);
    addBox(monitor, MATERIALS.blackMatte, [0.96, 0.55, 0.05], [0, 0, 0], { rounded: 0.022, segments: 3 });
    addBox(monitor, MATERIALS.blackMatte, [0.34, 0.28, 0.075], [0, 0, -0.052], { rounded: 0.03 });
    addBox(monitor, MATERIALS.metalDark, [0.20, 0.045, 0.02], [0, -0.03, -0.095], { rounded: 0.01, cast: false });
    addPlane(monitor, MATERIALS.screen, [0.91, 0.505], [0, 0.01, 0.0268], { cast: false, receive: false, name: 'monitor-screen' });
    addBox(monitor, MATERIALS.emissiveCyan, [0.022, 0.006, 0.004], [0.44, -0.263, 0.0265], { cast: false });
    addBox(monitor, MATERIALS.orange, [0.05, 0.012, 0.005], [0, -0.263, 0.0268], { rounded: 0.003, cast: false });
    // Monitör kablosu
    addTube(
      g,
      MATERIALS.rubber,
      [
        [1.52, 1.13, -4.75],
        [1.58, 1.0, -4.82],
        [1.82, 0.945, -4.915],
        [2.1, 0.94, -4.94],
      ],
      0.008,
      { segments: 14, radialSegments: 5 }
    );

    /* --- Klavye --- */
    this.buildKeyboard(1.52, 0.92, -4.252);

    /* --- Mouse --- */
    this.buildMouse(2.01, 0.92, -4.245);

    /* --- Masa lambası --- */
    this.buildDeskLamp();

    /* --- Küçük eşyalar --- */
    // Sukulent
    this.createSucculent(g, 0.88, 0.92, -4.83, 0.95);

    // Parça tepsisi
    const tray = addGroup(g, 'parts-tray', 0.48, 0.92, -4.2, [0, 0.14, 0]);
    addBox(tray, createStandard(0x1d2c3d, { roughness: 0.65, metalness: 0.18 }), [0.31, 0.052, 0.21], [0, 0.026, 0], {
      rounded: 0.014,
    });
    addBox(tray, MATERIALS.blackMatte, [0.09, 0.01, 0.18], [0, 0.054, 0], { rounded: 0.003, cast: false });
    addBox(tray, MATERIALS.blackMatte, [0.09, 0.01, 0.18], [0.1, 0.054, 0], { rounded: 0.003, cast: false });
    // Minik vidalar ve parçalar
    for (let i = 0; i < 4; i++) {
      addCylinder(tray, MATERIALS.metalLight, [0.009, 0.009, 0.02], [-0.1 + i * 0.028, 0.06, -0.045 + (i % 2) * 0.05], {
        segments: 6,
        cast: false,
      });
    }
    addBox(tray, MATERIALS.orange, [0.04, 0.03, 0.04], [0.06, 0.068, 0.045], { rounded: 0.005, cast: false });
    addBox(tray, MATERIALS.metalLight, [0.05, 0.012, 0.03], [0.055, 0.059, -0.04], { rounded: 0.004, cast: false });

    // Termal macun şırıngası
    addBox(g, MATERIALS.orange, [0.09, 0.026, 0.026], [1.04, 0.945, -4.46], { rounded: 0.012, rot: [0, 0.35, 0] });
    addCylinder(g, MATERIALS.metalLight, [0.006, 0.01, 0.04], [1.0, 0.945, -4.475], { segments: 6, rot: [0, 0.35, Math.PI / 2] });

    // Kupa
    const mug = addGroup(g, 'mug', 2.25, 0.92, -4.77);
    addCylinder(mug, MATERIALS.ceramic, [0.043, 0.037, 0.095], [0, 0.0475, 0], { segments: 12 });
    addCylinder(mug, MATERIALS.coffee, [0.035, 0.035, 0.004], [0, 0.094, 0], { segments: 12, cast: false });
    addTorus(mug, MATERIALS.orange, [0.042, 0.0045, 5, 14], [0, 0.07, 0], { rot: [Math.PI / 2, 0, 0], cast: false });
    addTorus(mug, MATERIALS.ceramic, [0.03, 0.009, 6, 12], [0.044, 0.052, 0], { cast: false });
    // Buhar (ince yarı saydam çizgiler)
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      toneMapped: false,
    });
    addPlane(mug, steamMat, [0.015, 0.12], [0.005, 0.17, 0], { rot: [0, 0, 0.12], cast: false, receive: false });
    addPlane(mug, steamMat, [0.012, 0.09], [-0.02, 0.16, 0.01], { rot: [0, 0, -0.15], cast: false, receive: false });

    /* --- Alet panosu (pegboard) üzerindeki aletler --- */
    this.buildPegboardTools();

    // Çarpışma ve temas gölgesi
    this.physics.addStaticBox({
      size: [3.64, 0.96, 0.9],
      position: [cx, 0.48, cz],
      name: 'workbench',
    });
    addBlobShadow(g, 4.1, 1.35, cx, 0.011, cz + 0.02, 0.45);
  }

  buildKeyboard(x, y, z) {
    const g = addGroup(this.group, 'keyboard', x, y, z);
    addBox(g, MATERIALS.blackMatte, [0.47, 0.024, 0.17], [0, 0.012, 0], { rounded: 0.014, segments: 3 });
    addBox(g, MATERIALS.metalDark, [0.45, 0.006, 0.152], [0, 0.0255, 0], { rounded: 0.006, cast: false });

    const cols = 13;
    const rows = 5;
    const stepX = 0.0315;
    const stepZ = 0.0282;
    const keyY = 0.038;
    const keyH = 0.013;
    const keyW = 0.026;
    const keyD = 0.023;
    const startX = -((cols - 1) * stepX) / 2;
    const startZ = -((rows - 1) * stepZ) / 2;

    const accentCells = new Map([
      ['0-0', 'orange'],
      ['2-2', 'cyan'],
      ['3-1', 'cyan'],
      ['3-2', 'cyan'],
      ['3-3', 'cyan'],
      ['2-11', 'orange'],
    ]);
    const spaceCells = new Set(['4-3', '4-4', '4-5', '4-6', '4-7', '4-8']);
    const standardItems = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r}-${c}`;
        if (spaceCells.has(key)) continue;
        const px = startX + c * stepX;
        const pz = startZ + r * stepZ;
        if (accentCells.has(key)) {
          const mat = accentCells.get(key) === 'orange' ? MATERIALS.orange : MATERIALS.cyan;
          addBox(g, mat, [keyW, keyH, keyD], [px, keyY, pz], { rounded: 0.0045, cast: false });
        } else {
          standardItems.push({ pos: [px, keyY, pz], scale: [keyW, keyH, keyD] });
        }
      }
    }
    addInstancedBoxes(g, createStandard(0xd7dce3, { roughness: 0.62, metalness: 0.04 }), standardItems, {
      rounded: 0.17,
      segments: 2,
      cast: false,
      receive: true,
      name: 'keycaps',
    });
    // Boşluk tuşu
    addBox(g, MATERIALS.cyanDark, [0.174, keyH, keyD], [startX + 5.5 * stepX, keyY, startZ + 4 * stepZ], {
      rounded: 0.0045,
      cast: false,
    });
    // Küçük turuncu güç LED'i
    addBox(g, MATERIALS.emissiveOrange, [0.012, 0.005, 0.007], [0.212, 0.028, -0.064], { cast: false });
    // Klavye kablosu
    addTube(g, MATERIALS.rubber, [[0.18, 0.02, -0.06], [0.22, 0.014, -0.12], [0.16, 0.012, -0.2], [0.06, 0.01, -0.22]], 0.005, {
      segments: 10,
      radialSegments: 5,
      cast: false,
    });
  }

  buildMouse(x, y, z) {
    const g = addGroup(this.group, 'mouse', x, y, z, [0, -0.2, 0]);
    addBox(g, MATERIALS.whitePlastic, [0.072, 0.036, 0.12], [0, 0.027, 0], { rounded: 0.027, segments: 3 });
    // Tuş ayrım çizgisi
    addBox(g, MATERIALS.blackMatte, [0.004, 0.004, 0.052], [0, 0.0455, -0.029], { rounded: 0.001, cast: false });
    // Tekerlek
    addCylinder(g, MATERIALS.blackMatte, [0.013, 0.013, 0.014], [0, 0.045, -0.035], { segments: 10, rot: [0, 0, Math.PI / 2] });
    addBox(g, MATERIALS.emissiveCyan, [0.006, 0.012, 0.014], [0, 0.0515, -0.035], { rounded: 0.002, cast: false });
    // Yan RGB şerit
    addBox(g, MATERIALS.emissiveCyan, [0.05, 0.005, 0.006], [0, 0.014, 0.052], { rounded: 0.002, cast: false });
    // Alt taban
    addBox(g, MATERIALS.blackMatte, [0.066, 0.01, 0.112], [0, 0.005, 0], { rounded: 0.02, cast: false });
  }

  buildDeskLamp() {
    const g = this.group;
    const metal = MATERIALS.blackMatte;
    // Taban
    addCylinder(g, metal, [0.105, 0.115, 0.024], [0.42, 0.932, -4.72], { segments: 14 });
    addTorus(g, MATERIALS.orange, [0.072, 0.006, 4, 16], [0.42, 0.946, -4.72], { rot: [Math.PI / 2, 0, 0], cast: false });
    // Eklemli kollar
    const p0 = [0.42, 0.98, -4.72];
    const elbow = [0.33, 1.36, -4.68];
    const headPos = [0.63, 1.42, -4.43];
    this.addRod(g, metal, p0, elbow, 0.015, 8);
    this.addRod(g, metal, elbow, headPos, 0.013, 8);
    addSphere(g, metal, 0.028, elbow, { detail: 1 });
    addSphere(g, metal, 0.026, p0, { detail: 1 });
    addSphere(g, metal, 0.026, headPos, { detail: 1 });

    // Lamba başlığı
    const shadeMat = createStandard(0x1b222c, { roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide });
    const head = addGroup(g, 'lamp-head', headPos[0], headPos[1], headPos[2], [-0.3, 0, 0.45]);
    addCylinder(head, shadeMat, [0.04, 0.115, 0.14], [0, -0.06, 0], { segments: 14, open: true });
    addCylinder(head, MATERIALS.pendantGlow, [0.088, 0.088, 0.014], [0, -0.118, 0], { segments: 14, cast: false });
    addSphere(head, MATERIALS.pendantGlow, 0.036, [0, -0.095, 0], { detail: 1, cast: false });
  }

  buildPegboardTools() {
    const g = addGroup(this.group, 'pegboard-tools');
    const z = -5.36;

    /* Kulaklık */
    const headset = addGroup(g, 'headset', 0.24, 2.105, z - 0.01);
    addTorus(headset, MATERIALS.blackMatte, [0.115, 0.018, 6, 20, Math.PI], [0, -0.03, 0], { cast: false });
    addTorus(headset, MATERIALS.orange, [0.075, 0.009, 5, 16, Math.PI], [0, -0.032, 0.012], { cast: false });
    addCylinder(headset, MATERIALS.blackMatte, [0.056, 0.056, 0.05], [-0.115, -0.055, 0.012], {
      segments: 12,
      rot: [Math.PI / 2, 0, 0],
    });
    addCylinder(headset, MATERIALS.blackMatte, [0.056, 0.056, 0.05], [0.115, -0.055, 0.012], {
      segments: 12,
      rot: [Math.PI / 2, 0, 0],
    });
    addTorus(headset, MATERIALS.emissiveCyan, [0.042, 0.007, 4, 16], [-0.115, -0.055, 0.04], { cast: false });
    addTorus(headset, MATERIALS.emissiveCyan, [0.042, 0.007, 4, 16], [0.115, -0.055, 0.04], { cast: false });
    addBox(g, MATERIALS.metalLight, [0.035, 0.07, 0.03], [0.24, 2.225, z], { rounded: 0.008, cast: false });

    /* Tornavida askısı */
    addBox(g, MATERIALS.woodDark, [0.64, 0.035, 0.05], [1.03, 2.25, z], { rounded: 0.01 });
    addBox(g, MATERIALS.woodDark, [0.04, 0.06, 0.04], [0.75, 2.285, z - 0.01], { rounded: 0.006, cast: false });
    addBox(g, MATERIALS.woodDark, [0.04, 0.06, 0.04], [1.31, 2.285, z - 0.01], { rounded: 0.006, cast: false });
    const screwdrivers = [
      { x: 0.81, color: MATERIALS.orange, h: 0.095 },
      { x: 0.95, color: MATERIALS.cyan, h: 0.085 },
      { x: 1.09, color: MATERIALS.yellow, h: 0.10 },
      { x: 1.23, color: MATERIALS.red, h: 0.09 },
    ];
    for (const sd of screwdrivers) {
      addCylinder(g, sd.color, [0.017, 0.02, sd.h], [sd.x, 2.245 - sd.h / 2, z + 0.005], { segments: 8 });
      addCylinder(g, MATERIALS.metalLight, [0.0055, 0.0055, 0.16], [sd.x, 2.24 - sd.h - 0.078, z + 0.005], { segments: 6 });
    }

    /* İngiliz anahtarı */
    addBox(g, MATERIALS.metalLight, [0.032, 0.25, 0.018], [1.5, 1.98, z + 0.002], { rounded: 0.012, rot: [0, 0, 0.12] });
    addTorus(g, MATERIALS.metalLight, [0.043, 0.014, 5, 14, Math.PI * 1.45], [1.522, 2.118, z + 0.002], {
      rot: [0, 0, -0.9],
    });

    /* Pense */
    const pliers = addGroup(g, 'pliers', 1.78, 1.94, z);
    addBox(pliers, MATERIALS.orange, [0.026, 0.17, 0.02], [-0.022, -0.07, 0], { rounded: 0.012, rot: [0, 0, 0.2] });
    addBox(pliers, MATERIALS.orange, [0.026, 0.17, 0.02], [0.022, -0.07, 0], { rounded: 0.012, rot: [0, 0, -0.2] });
    addBox(pliers, MATERIALS.metalDark, [0.032, 0.12, 0.022], [-0.016, 0.095, 0], { rounded: 0.008, rot: [0, 0, -0.3] });
    addBox(pliers, MATERIALS.metalDark, [0.032, 0.12, 0.022], [0.016, 0.095, 0], { rounded: 0.008, rot: [0, 0, 0.3] });
    addCylinder(pliers, MATERIALS.metalLight, [0.02, 0.02, 0.032], [0, 0.025, 0], { segments: 8, rot: [Math.PI / 2, 0, 0] });

    /* Sıcak hava tabancası */
    const heatGun = addGroup(g, 'heat-gun', 2.22, 1.9, z, [0, 0, 0.95]);
    addCylinder(heatGun, MATERIALS.orange, [0.043, 0.05, 0.16], [0, 0.05, 0], { segments: 10 });
    addCylinder(heatGun, MATERIALS.metalDark, [0.028, 0.04, 0.08], [0, 0.16, 0], { segments: 10 });
    addCylinder(heatGun, MATERIALS.blackMatte, [0.037, 0.04, 0.15], [0, -0.08, 0.055], { segments: 8, rot: [0.35, 0, 0] });
    addBox(heatGun, MATERIALS.blackMatte, [0.03, 0.05, 0.075], [0, 0.03, 0.03], { rounded: 0.01, cast: false });

    /* Küçük raf: spool ve parça kutuları */
    addBox(g, MATERIALS.woodDark, [0.6, 0.035, 0.16], [2.78, 1.43, -5.3], { rounded: 0.01 });
    addBox(g, MATERIALS.metalDark, [0.03, 0.12, 0.03], [2.54, 1.35, -5.36], { rounded: 0.006, cast: false });
    addBox(g, MATERIALS.metalDark, [0.03, 0.12, 0.03], [3.02, 1.35, -5.36], { rounded: 0.006, cast: false });
    // Spool 1 (turuncu kablo)
    addCylinder(g, MATERIALS.orange, [0.055, 0.055, 0.045], [2.64, 1.5025, -5.3], { segments: 12, rot: [Math.PI / 2, 0, 0] });
    addCylinder(g, MATERIALS.metalLight, [0.022, 0.022, 0.052], [2.64, 1.5025, -5.3], { segments: 8, rot: [Math.PI / 2, 0, 0] });
    // Spool 2 (camgöbeği kablo)
    addCylinder(g, MATERIALS.cyan, [0.048, 0.048, 0.04], [2.79, 1.4955, -5.3], { segments: 12, rot: [Math.PI / 2, 0, 0] });
    addCylinder(g, MATERIALS.metalLight, [0.019, 0.019, 0.046], [2.79, 1.4955, -5.3], { segments: 8, rot: [Math.PI / 2, 0, 0] });
    // Parça kutusu
    addBox(g, MATERIALS.metalMid, [0.13, 0.11, 0.13], [2.95, 1.503, -5.3], { rounded: 0.012 });
    addBox(g, MATERIALS.orange, [0.132, 0.014, 0.05], [2.95, 1.535, -5.3], { rounded: 0.005, cast: false });
  }

  /* ================================================================ */
  /* Sol arka raf ünitesi                                              */
  /* ================================================================ */

  buildLeftShelf() {
    const g = this.group;
    const cx = -4.4;
    const cz = -5.24;
    const frame = MATERIALS.woodDark;

    // Arka panel, yan paneller, bölmeler
    addBox(g, createStandard(0x172432, { roughness: 0.82, metalness: 0.08 }), [4.3, 2.52, 0.03], [cx, 1.33, -5.47], {
      cast: false,
    });
    addBox(g, frame, [0.055, 2.65, 0.48], [-6.6, 1.325, cz], { rounded: 0.008 });
    addBox(g, frame, [0.055, 2.65, 0.48], [-2.2, 1.325, cz], { rounded: 0.008 });
    for (const dx of [-5.5, -4.4, -3.3]) {
      addBox(g, frame, [0.045, 2.56, 0.46], [dx, 1.34, cz], { rounded: 0.008 });
    }
    // Raflar
    const shelfYs = [0.12, 0.75, 1.38, 2.01];
    for (const sy of shelfYs) {
      addBox(g, MATERIALS.woodOak, [4.34, 0.042, 0.46], [cx, sy, cz], { rounded: 0.008 });
    }
    // Üst kapak & alt baza
    addBox(g, frame, [4.4, 0.065, 0.5], [cx, 2.6175, cz], { rounded: 0.012 });
    addBox(g, frame, [4.4, 0.1, 0.48], [cx, 0.05, cz], { rounded: 0.008 });
    // Raf altı sıcak LED şeritleri
    for (const sy of [2.0, 1.37, 0.74]) {
      addBox(g, MATERIALS.ledWarm, [4.18, 0.012, 0.02], [cx, sy - 0.02, -5.012], { rounded: 0.004, cast: false });
    }

    const L = [0.141, 0.771, 1.401, 2.031];
    const zBox = -5.23;
    const zPc = -5.17;

    /* --- Bay 0 (x ≈ -6.05) --- */
    this.createProductBox({ label: 'aero', w: 0.62, h: 0.45, d: 0.36, x: -6.05, y: L[0] + 0.225, z: zBox, rotY: 0.04 });
    this.createProductBox({ label: 'hyperRam', w: 0.42, h: 0.31, d: 0.33, x: -6.3, y: L[1] + 0.155, z: zBox, rotY: -0.03 });
    this.createProductBox({ label: 'titan', w: 0.32, h: 0.25, d: 0.30, x: -5.82, y: L[1] + 0.125, z: zBox - 0.01, rotY: 0.05 });
    this.createProductBox({ label: 'fusion', w: 0.42, h: 0.36, d: 0.32, x: -6.22, y: L[2] + 0.18, z: zBox, rotY: 0.03 });
    this.createProductBox({ label: 'hyperSSD', w: 0.30, h: 0.24, d: 0.26, x: -5.77, y: L[2] + 0.12, z: zBox + 0.02, rotY: -0.08 });
    this.createStorageBox({ w: 0.55, h: 0.36, d: 0.36, x: -6.14, y: L[3] + 0.18, z: zBox, rotY: 0.02, material: MATERIALS.cardboardLight });
    this.createStorageBox({ w: 0.30, h: 0.24, d: 0.27, x: -5.73, y: L[3] + 0.12, z: zBox + 0.01, rotY: -0.05 });

    /* --- Bay 1 (x ≈ -4.95) --- */
    this.createProductBox({ label: 'vortex', w: 0.66, h: 0.42, d: 0.36, x: -4.95, y: L[0] + 0.21, z: zBox, rotY: 0.02 });
    this.createDisplayPC({ body: 'white', accentIndex: 2, x: -4.95, y: L[1], z: zPc });
    this.createProductBox({ label: 'hyperSSD', w: 0.32, h: 0.24, d: 0.26, x: -5.17, y: L[2] + 0.12, z: zBox + 0.02, rotY: -0.04 });
    this.createProductBox({ label: 'fusion', w: 0.38, h: 0.32, d: 0.30, x: -4.72, y: L[2] + 0.16, z: zBox, rotY: 0.05 });
    this.createStorageBox({ w: 0.52, h: 0.34, d: 0.36, x: -5.15, y: L[3] + 0.17, z: zBox, rotY: 0.03, material: MATERIALS.cardboardLight });
    this.createStorageBox({ w: 0.32, h: 0.28, d: 0.28, x: -4.72, y: L[3] + 0.14, z: zBox + 0.01, rotY: -0.04, material: createStandard(0x5f6b78, { roughness: 0.88 }) });

    /* --- Bay 2 (x ≈ -3.85) --- */
    this.createProductBox({ label: 'vortex', w: 0.56, h: 0.4, d: 0.34, x: -4.06, y: L[0] + 0.2, z: zBox, rotY: 0.03 });
    this.createProductBox({ label: 'hyperSSD', w: 0.26, h: 0.34, d: 0.26, x: -3.62, y: L[0] + 0.17, z: zBox + 0.03, rotY: 0.06 });
    this.createDisplayPC({ body: 'dark', accentIndex: 0, x: -3.85, y: L[1], z: zPc });
    this.buildRouter(-4.06, L[2], -5.24);
    this.createProductBox({ label: 'titan', w: 0.30, h: 0.22, d: 0.28, x: -3.56, y: L[2] + 0.11, z: zBox, rotY: -0.05 });
    this.createStorageBox({ w: 0.52, h: 0.36, d: 0.36, x: -4.03, y: L[3] + 0.18, z: zBox, rotY: -0.02, material: MATERIALS.cardboardLight });
    this.createStorageBox({ w: 0.32, h: 0.26, d: 0.28, x: -3.59, y: L[3] + 0.13, z: zBox + 0.01, rotY: 0.06, material: MATERIALS.creamPlastic });

    /* --- Bay 3 (x ≈ -2.75) --- */
    this.createProductBox({ label: 'aero', w: 0.5, h: 0.4, d: 0.34, x: -2.98, y: L[0] + 0.2, z: zBox, rotY: 0.03 });
    this.createProductBox({ label: 'fusion', w: 0.34, h: 0.30, d: 0.28, x: -2.47, y: L[0] + 0.15, z: zBox + 0.02, rotY: -0.05 });
    this.createDisplayPC({ body: 'white', accentIndex: 1, x: -2.86, y: L[1], z: zPc });
    this.createSucculent(g, -2.44, L[1], -5.16, 1.15, MATERIALS.potTerracotta);
    this.createProductBox({ label: 'hyperRam', w: 0.42, h: 0.31, d: 0.32, x: -2.95, y: L[2] + 0.155, z: zBox, rotY: -0.03 });
    this.createProductBox({ label: 'hyperSSD', w: 0.28, h: 0.24, d: 0.26, x: -2.48, y: L[2] + 0.12, z: zBox + 0.02, rotY: 0.04 });
    this.createStorageBox({ w: 0.58, h: 0.36, d: 0.38, x: -2.82, y: L[3] + 0.18, z: zBox, rotY: 0.02, material: MATERIALS.cardboardLight });
    this.createStorageBox({ w: 0.42, h: 0.14, d: 0.30, x: -2.83, y: L[3] + 0.36 + 0.07, z: zBox, rotY: -0.03, material: MATERIALS.creamPlastic });

    this.physics.addStaticBox({ size: [4.45, 2.65, 0.52], position: [cx, 1.325, -5.24], name: 'left-shelf' });
    addBlobShadow(g, 4.8, 0.75, cx, 0.011, -4.93, 0.42);
  }

  buildRouter(x, bottomY, z) {
    const g = addGroup(this.group, 'router', x, bottomY, z);
    addBox(g, MATERIALS.blackMatte, [0.42, 0.045, 0.24], [0, 0.032, 0], { rounded: 0.015 });
    addBox(g, MATERIALS.blackGloss, [0.35, 0.008, 0.16], [0, 0.057, 0.015], { rounded: 0.006, cast: false });
    // Antenler
    const antennaOffsets = [
      [-0.18, -0.08, 0.2],
      [-0.18, 0.08, 0.2],
      [0.18, -0.08, -0.2],
      [0.18, 0.08, -0.2],
    ];
    for (const [ax, az, tilt] of antennaOffsets) {
      addCylinder(g, MATERIALS.blackMatte, [0.010, 0.012, 0.26], [ax, 0.17, az], {
        segments: 6,
        rot: [az * 1.4, 0, tilt],
      });
    }
    // LED'ler
    const ledMats = [MATERIALS.emissiveGreen, MATERIALS.emissiveCyan, MATERIALS.emissiveGreen, MATERIALS.emissiveOrange];
    for (let i = 0; i < 4; i++) {
      addBox(g, ledMats[i], [0.018, 0.007, 0.008], [-0.12 + i * 0.05, 0.036, 0.123], { cast: false });
    }
    addBox(g, MATERIALS.rubber, [0.05, 0.012, 0.05], [-0.15, 0.006, 0.08], { rounded: 0.004, cast: false });
    addBox(g, MATERIALS.rubber, [0.05, 0.012, 0.05], [0.15, 0.006, 0.08], { rounded: 0.004, cast: false });
  }

  /* ================================================================ */
  /* Sağ arka vitrin / teşhir dolabı                                   */
  /* ================================================================ */

  buildRightCabinet() {
    const g = this.group;
    const cx = 5.2;
    const cz = -5.23;
    const frame = this.displayTrimMat;

    addBox(g, createStandard(0x122131, { roughness: 0.82, metalness: 0.1 }), [2.6, 2.32, 0.03], [cx, 1.22, -5.46], { cast: false });
    addBox(g, frame, [0.055, 2.45, 0.5], [3.85, 1.225, cz], { rounded: 0.008 });
    addBox(g, frame, [0.055, 2.45, 0.5], [6.55, 1.225, cz], { rounded: 0.008 });
    for (const dx of [4.75, 5.65]) {
      addBox(g, frame, [0.04, 2.38, 0.48], [dx, 1.24, cz], { rounded: 0.008 });
    }
    for (const sy of [0.12, 0.74, 1.36, 1.98]) {
      addBox(g, MATERIALS.woodTop, [2.64, 0.042, 0.48], [cx, sy, cz], { rounded: 0.008 });
    }
    addBox(g, MATERIALS.woodDark, [2.7, 0.065, 0.5], [cx, 2.4175, cz], { rounded: 0.012 });
    addBox(g, MATERIALS.woodDark, [2.7, 0.1, 0.48], [cx, 0.05, cz], { rounded: 0.008 });

    // Arka panel dikey LED şeritleri
    addBox(g, MATERIALS.ledCool, [0.02, 2.1, 0.02], [4.0, 1.27, -5.425], { cast: false });
    addBox(g, MATERIALS.ledCool, [0.02, 2.1, 0.02], [6.4, 1.27, -5.425], { cast: false });
    // Raf altı LED
    for (const sy of [1.97, 1.35, 0.73]) {
      addBox(g, MATERIALS.ledCool, [2.5, 0.012, 0.02], [cx, sy - 0.02, -5.0], { rounded: 0.004, cast: false });
    }

    // Vitrin etiketi
    addBox(g, MATERIALS.blackMatte, [1.05, 0.17, 0.03], [cx, 2.52, -5.46], { rounded: 0.012 });
    this.addSticker(g, getTagTexture('VİTRİN', 'Hazır sistemler · PC TYCOON', '#38bdf8'), [0.98, 0.155], [cx, 2.52, -5.442], [0, 0, 0]);

    const L = [0.141, 0.761, 1.381, 2.001];
    const zBox = -5.22;
    const zPc = -5.16;

    /* --- Bay 0 (x = 4.30) --- */
    this.createProductBox({ label: 'vortex', w: 0.52, h: 0.36, d: 0.34, x: 4.3, y: L[0] + 0.18, z: zBox });
    this.createDisplayPC({ body: 'white', accentIndex: 1, x: 4.3, y: L[1], z: zPc });
    this.createProductBox({ label: 'hyperSSD', w: 0.28, h: 0.24, d: 0.26, x: 4.1, y: L[2] + 0.12, z: zBox + 0.02, rotY: 0.05 });
    this.createProductBox({ label: 'fusion', w: 0.36, h: 0.30, d: 0.30, x: 4.46, y: L[2] + 0.15, z: zBox, rotY: -0.04 });
    this.createProductBox({ label: 'aero', w: 0.56, h: 0.30, d: 0.34, x: 4.3, y: L[3] + 0.15, z: zBox, rotY: 0.02 });

    /* --- Bay 1 (x = 5.20) --- */
    this.createDisplayPC({ body: 'dark', accentIndex: 0, x: 5.2, y: L[0], z: zPc });
    this.createProductBox({ label: 'vortex', w: 0.46, h: 0.32, d: 0.34, x: 5.35, y: L[1] + 0.16, z: zBox, rotY: -0.03 });
    this.createProductBox({ label: 'titan', w: 0.25, h: 0.22, d: 0.26, x: 4.94, y: L[1] + 0.11, z: zBox + 0.03, rotY: 0.06 });
    this.createProductBox({ label: 'hyperRam', w: 0.36, h: 0.28, d: 0.30, x: 5.38, y: L[2] + 0.14, z: zBox, rotY: 0.03 });
    this.createProductBox({ label: 'hyperSSD', w: 0.26, h: 0.22, d: 0.26, x: 4.98, y: L[2] + 0.11, z: zBox + 0.02, rotY: -0.05 });
    this.createStorageBox({ w: 0.46, h: 0.26, d: 0.32, x: 5.08, y: L[3] + 0.13, z: zBox, rotY: 0.02, material: MATERIALS.cardboardLight });
    this.createSucculent(g, 5.47, L[3], -5.16, 1.0, MATERIALS.ceramic);

    /* --- Bay 2 (x = 6.10) --- */
    this.createProductBox({ label: 'aero', w: 0.44, h: 0.36, d: 0.34, x: 6.29, y: L[0] + 0.18, z: zBox, rotY: -0.03 });
    this.createProductBox({ label: 'fusion', w: 0.26, h: 0.26, d: 0.28, x: 5.88, y: L[0] + 0.13, z: zBox + 0.02, rotY: 0.05 });
    this.createDisplayPC({ body: 'dark', accentIndex: 2, x: 6.1, y: L[1], z: zPc });
    this.createProductBox({ label: 'hyperRam', w: 0.34, h: 0.28, d: 0.30, x: 6.27, y: L[2] + 0.14, z: zBox, rotY: 0.04 });
    this.createProductBox({ label: 'hyperSSD', w: 0.26, h: 0.22, d: 0.26, x: 5.89, y: L[2] + 0.11, z: zBox + 0.02, rotY: -0.04 });
    this.createStorageBox({ w: 0.48, h: 0.28, d: 0.34, x: 6.15, y: L[3] + 0.14, z: zBox, rotY: 0.02 });
    this.createSucculent(g, 5.8, L[3], -5.16, 0.95, MATERIALS.potTerracotta);

    this.physics.addStaticBox({ size: [2.76, 2.45, 0.54], position: [cx, 1.225, -5.23], name: 'showcase' });
    addBlobShadow(g, 3.0, 0.75, cx, 0.011, -4.93, 0.42);
  }

  /* ================================================================ */
  /* Bekleme alanı: kanepe, sehpa, halı, lamba                         */
  /* ================================================================ */

  buildLounge() {
    const g = this.group;

    // Halı
    addPlane(g, MATERIALS.rug, [3.5, 3.3], [-4.95, 0.008, 2.95], { rot: [-Math.PI / 2, 0, 0], cast: false, receive: true });

    /* --- Kanepe (sol duvara sırtı dönük, +X yönüne bakar) --- */
    const sofa = addGroup(g, 'sofa', -6.36, 0, 2.8, [0, Math.PI / 2, 0]);
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-0.32, 0.32]) {
        addBox(sofa, MATERIALS.woodDark, [0.07, 0.07, 0.07], [sx, 0.035, sz], { rounded: 0.01 });
      }
    }
    addBox(sofa, MATERIALS.sofa, [2.5, 0.25, 0.9], [0, 0.23, 0], { rounded: 0.07, segments: 3 });
    addBox(sofa, MATERIALS.sofa, [2.5, 0.62, 0.24], [0, 0.64, -0.35], { rounded: 0.08, segments: 3 });
    addBox(sofa, MATERIALS.sofaLight, [1.14, 0.16, 0.68], [-0.58, 0.43, 0.06], { rounded: 0.055, segments: 3 });
    addBox(sofa, MATERIALS.sofaLight, [1.14, 0.16, 0.68], [0.58, 0.43, 0.06], { rounded: 0.055, segments: 3 });
    addBox(sofa, MATERIALS.sofa, [0.22, 0.56, 0.94], [-1.26, 0.44, 0], { rounded: 0.07, segments: 3 });
    addBox(sofa, MATERIALS.sofa, [0.22, 0.56, 0.94], [1.26, 0.44, 0], { rounded: 0.07, segments: 3 });
    // Yastıklar
    addBox(sofa, MATERIALS.creamFabric, [0.58, 0.46, 0.16], [-0.56, 0.72, -0.16], { rounded: 0.06, segments: 2, rot: [-0.18, 0.06, 0.03] });
    addBox(sofa, MATERIALS.creamFabric, [0.58, 0.46, 0.16], [0.56, 0.72, -0.16], { rounded: 0.06, segments: 2, rot: [-0.18, -0.06, -0.03] });
    addBox(sofa, MATERIALS.orangeFabric, [0.42, 0.36, 0.15], [0.02, 0.68, -0.04], { rounded: 0.055, segments: 2, rot: [-0.2, 0.1, 0.08] });
    // Battaniye
    addBox(sofa, MATERIALS.creamFabric, [0.36, 0.05, 0.62], [-1.26, 0.735, 0.04], { rounded: 0.025, rot: [0, 0, 0.04] });
    addBox(sofa, MATERIALS.orangeFabric, [0.38, 0.022, 0.64], [-1.26, 0.765, 0.04], { rounded: 0.01, rot: [0, 0, 0.04], cast: false });
    this.physics.addStaticBox({ size: [0.98, 0.92, 2.56], position: [-6.36, 0.46, 2.8], name: 'sofa' });
    addBlobShadow(g, 1.25, 2.9, -6.34, 0.014, 2.8, 0.42);

    /* --- Sehpa --- */
    const table = addGroup(g, 'coffee-table', -4.55, 0, 2.85);
    addBox(table, MATERIALS.woodLight, [0.64, 0.055, 1.24], [0, 0.425, 0], { rounded: 0.018, segments: 3 });
    for (const sx of [-0.24, 0.24]) {
      for (const sz of [-0.5, 0.5]) {
        addBox(table, MATERIALS.blackMatte, [0.035, 0.4, 0.035], [sx, 0.2, sz], { rounded: 0.008 });
      }
    }
    addBox(table, MATERIALS.woodOak, [0.5, 0.03, 1.02], [0, 0.17, 0], { rounded: 0.01 });
    // Dergiler
    addBox(table, MATERIALS.paper, [0.24, 0.014, 0.32], [0.02, 0.462, -0.33], { rounded: 0.004, rot: [0, 0.25, 0] });
    addBox(table, MATERIALS.cyanDark, [0.22, 0.014, 0.30], [-0.01, 0.474, -0.33], { rounded: 0.004, rot: [0, -0.12, 0] });
    addBox(table, MATERIALS.orange, [0.12, 0.004, 0.15], [0.0, 0.483, -0.335], { rounded: 0.002, rot: [0, -0.12, 0], cast: false });
    addBox(table, MATERIALS.paper, [0.08, 0.004, 0.03], [0.03, 0.487, -0.40], { rounded: 0.002, rot: [0, -0.12, 0], cast: false });
    // Kupa
    addCylinder(table, MATERIALS.ceramic, [0.045, 0.04, 0.10], [-0.12, 0.503, 0.03], { segments: 12 });
    addCylinder(table, MATERIALS.coffee, [0.037, 0.037, 0.004], [-0.12, 0.553, 0.03], { segments: 12, cast: false });
    addTorus(table, MATERIALS.ceramic, [0.03, 0.009, 6, 12], [-0.077, 0.51, 0.03], { cast: false });
    // Sukulent
    this.createSucculent(table, 0.03, 0.452, 0.36, 1.15, MATERIALS.potCharcoal);
    // Kumanda
    addBox(table, MATERIALS.blackMatte, [0.05, 0.018, 0.14], [0.17, 0.461, 0.13], { rounded: 0.008, rot: [0, 0.45, 0] });
    addBox(table, MATERIALS.emissiveOrange, [0.014, 0.006, 0.014], [0.155, 0.472, 0.155], { rounded: 0.003, rot: [0, 0.45, 0], cast: false });
    // Alt rafta dergi yığını
    addBox(table, MATERIALS.paper, [0.36, 0.045, 0.5], [0.0, 0.208, 0.12], { rounded: 0.008, rot: [0, 0.08, 0] });
    addBox(table, MATERIALS.navyFabric, [0.34, 0.04, 0.46], [-0.02, 0.25, 0.1], { rounded: 0.008, rot: [0, -0.06, 0] });

    this.physics.addStaticBox({ size: [0.68, 0.48, 1.28], position: [-4.55, 0.24, 2.85], name: 'coffee-table' });
    addBlobShadow(g, 0.95, 1.55, -4.55, 0.015, 2.85, 0.4);

    /* --- Lambader --- */
    const lamp = addGroup(g, 'floor-lamp', -6.15, 0, 1.08);
    addCylinder(lamp, MATERIALS.metalDark, [0.17, 0.2, 0.035], [0, 0.0175, 0], { segments: 14 });
    addCylinder(lamp, MATERIALS.pendantGlow, [0.11, 0.11, 0.008], [0, 0.04, 0], { segments: 14, cast: false });
    addCylinder(lamp, MATERIALS.metalDark, [0.018, 0.024, 1.55], [0, 0.81, 0], { segments: 8 });
    addTorus(lamp, MATERIALS.metalDark, [0.052, 0.012, 5, 12], [0, 1.56, 0], { rot: [Math.PI / 2, 0, 0] });
    const shadeMat = createStandard(0xeadfc9, { roughness: 0.94, side: THREE.DoubleSide });
    addCylinder(lamp, shadeMat, [0.145, 0.225, 0.29], [0, 1.66, 0], { segments: 14, open: true });
    addTorus(lamp, MATERIALS.woodDark, [0.146, 0.01, 5, 16], [0, 1.805, 0], { rot: [Math.PI / 2, 0, 0], cast: false });
    addTorus(lamp, MATERIALS.woodDark, [0.226, 0.01, 5, 16], [0, 1.515, 0], { rot: [Math.PI / 2, 0, 0], cast: false });
    addSphere(lamp, MATERIALS.pendantGlow, 0.06, [0, 1.64, 0], { detail: 1, cast: false });
    this.physics.addStaticBox({ size: [0.44, 1.85, 0.44], position: [-6.15, 0.925, 1.08], name: 'floor-lamp' });
    addBlobShadow(g, 0.55, 0.55, -6.15, 0.013, 1.08, 0.4);

    /* --- Sol duvar: posterler ve duvar saati --- */
    this.addPoster('gaming', -6.972, 2.24, 2.85, Math.PI / 2, 1.05, 1.575);
    this.addPoster('vortex', -6.972, 2.2, -1.75, Math.PI / 2, 1.0, 1.5);
    this.buildWallClock(-6.965, 2.48, 0.5);
  }

  buildWallClock(x, y, z) {
    const g = addGroup(this.group, 'wall-clock', x, y, z, [0, Math.PI / 2, 0]);
    addCylinder(g, MATERIALS.ceramic, [0.27, 0.27, 0.045], [0, 0, 0], { segments: 20, rot: [Math.PI / 2, 0, 0], cast: false });
    addTorus(g, MATERIALS.blackMatte, [0.27, 0.022, 8, 26], [0, 0, 0.018], { cast: false });
    addCylinder(g, MATERIALS.metalLight, [0.018, 0.018, 0.03], [0, 0, 0.03], { segments: 10, rot: [Math.PI / 2, 0, 0], cast: false });
    // 12 saat işareti
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addBox(g, MATERIALS.blackMatte, [0.014, i % 3 === 0 ? 0.05 : 0.032, 0.008], [Math.sin(a) * 0.205, Math.cos(a) * 0.205, 0.026], {
        rot: [0, 0, -a],
        cast: false,
      });
    }
    // Akrep ve yelkovan (10:10)
    const hourPivot = addGroup(g, 'hour-hand', 0, 0, 0.036, [0, 0, -(10.1667 / 12) * Math.PI * 2]);
    addBox(hourPivot, MATERIALS.blackMatte, [0.024, 0.135, 0.01], [0, 0.055, 0], { rounded: 0.008, cast: false });
    const minutePivot = addGroup(g, 'minute-hand', 0, 0, 0.044, [0, 0, -(10 / 60) * Math.PI * 2]);
    addBox(minutePivot, MATERIALS.blackMatte, [0.016, 0.19, 0.009], [0, 0.08, 0], { rounded: 0.006, cast: false });
    addBox(g, MATERIALS.orange, [0.012, 0.07, 0.01], [0, 0.0, 0.049], { rounded: 0.004, rot: [0, 0, -0.21], cast: false });
  }

  /* ================================================================ */
  /* Teşhir kaideleri (ön sağ)                                         */
  /* ================================================================ */

  buildPedestals() {
    const g = this.group;
    // PC_STATIONS (Layout.js) ile birebir aynı konumlar: 3 teşhir/test kaidesi.
    // Bu kaidelerin üzerindeki bilgisayarlar artık PCManager tarafından dinamik olarak yerleştirilir.
    const configs = [
      {
        z: 2.05,
        baseMat: createStandard(0x1d2a3a, { roughness: 0.6, metalness: 0.22 }),
        title: 'TEŞHİR STANDI 1',
        accent: '#2fb6d9',
      },
      {
        z: 3.65,
        baseMat: createStandard(0xdad1c2, { roughness: 0.82, metalness: 0.03 }),
        title: 'TEŞHİR STANDI 2',
        accent: '#ff8a4c',
      },
      {
        z: 0.5,
        baseMat: createStandard(0x222c37, { roughness: 0.62, metalness: 0.2 }),
        title: 'TEST STANDI',
        accent: '#57e39b',
      },
    ];

    for (const cfg of configs) {
      const x = 6.18;
      addBox(g, cfg.baseMat, [0.78, 0.62, 0.78], [x, 0.31, cfg.z], { rounded: 0.025, segments: 3 });
      addBox(g, MATERIALS.woodTop, [0.86, 0.045, 0.86], [x, 0.6425, cfg.z], { rounded: 0.015, segments: 3 });
      // Kaide üstü LED şeridi
      addBox(g, MATERIALS.ledCool, [0.025, 0.016, 0.72], [x - 0.372, 0.607, cfg.z], { rounded: 0.005, cast: false });
      // Ön yüz vurgu paneli
      addBox(g, MATERIALS.blackMatte, [0.02, 0.2, 0.5], [x - 0.392, 0.29, cfg.z], { rounded: 0.012 });
      addBox(g, MATERIALS.orange, [0.01, 0.022, 0.24], [x - 0.405, 0.222, cfg.z], { rounded: 0.006, cast: false });

      // İstasyon plakası (PC Management'ta P tuşuyla parça değiştirilebilir)
      const plaque = addGroup(g, 'station-plaque', x - 0.408, 0.34, cfg.z, [0, -Math.PI / 2, 0]);
      addBox(plaque, MATERIALS.blackMatte, [0.40, 0.132, 0.018], [0, 0, 0], { rounded: 0.008 });
      addStickerLocal(plaque, getTagTexture(cfg.title, 'PC Management · P', cfg.accent), [0.385, 0.12], [0, 0.002, 0.0105]);

      this.physics.addStaticBox({ size: [0.88, 0.68, 0.88], position: [x, 0.34, cfg.z], name: 'pedestal' });
      addBlobShadow(g, 1.05, 1.05, x, 0.011, cfg.z, 0.45);
    }
  }

  /* ================================================================ */
  /* Kahve / çay barı (sağ duvar)                                      */
  /* ================================================================ */

  buildCoffeeBar() {
    const g = this.group;
    const cx = 6.68;
    const cz = -1.65;
    const cabinetMat = createStandard(0x1c2c3d, { roughness: 0.62, metalness: 0.2 });
    const doorMat = createStandard(0x263b50, { roughness: 0.56, metalness: 0.2 });

    addBox(g, cabinetMat, [0.56, 0.88, 1.5], [cx, 0.46, cz], { rounded: 0.02, segments: 3 });
    addBox(g, MATERIALS.woodTop, [0.64, 0.045, 1.58], [cx - 0.02, 0.9225, cz], { rounded: 0.015, segments: 3 });
    addBox(g, MATERIALS.blackMatte, [0.5, 0.05, 1.42], [cx + 0.01, 0.028, cz], { rounded: 0.01 });
    // Kapaklar
    addBox(g, doorMat, [0.024, 0.72, 0.70], [cx - 0.286, 0.48, cz - 0.36], { rounded: 0.012 });
    addBox(g, doorMat, [0.024, 0.72, 0.70], [cx - 0.286, 0.48, cz + 0.36], { rounded: 0.012 });
    addCylinder(g, MATERIALS.metalLight, [0.012, 0.012, 0.27], [cx - 0.31, 0.53, cz - 0.065], { segments: 8 });
    addCylinder(g, MATERIALS.metalLight, [0.012, 0.012, 0.27], [cx - 0.31, 0.53, cz + 0.065], { segments: 8 });
    // Tezgâh altı ışık
    addBox(g, MATERIALS.ledCool, [0.02, 0.014, 1.36], [cx - 0.292, 0.062, cz], { rounded: 0.005, cast: false });

    const topY = 0.945;

    /* Kahve makinesi */
    const machine = addGroup(g, 'coffee-machine', cx - 0.01, topY, cz - 0.42);
    addBox(machine, MATERIALS.blackMatte, [0.28, 0.35, 0.31], [0, 0.185, 0], { rounded: 0.028, segments: 3 });
    addBox(machine, MATERIALS.metalMid, [0.29, 0.035, 0.32], [0, 0.37, 0], { rounded: 0.012 });
    addBox(machine, MATERIALS.metalLight, [0.10, 0.018, 0.26], [-0.155, 0.012, 0.015], { rounded: 0.006 });
    addBox(machine, MATERIALS.metalDark, [0.03, 0.024, 0.24], [-0.155, 0.033, 0.015], { rounded: 0.006, cast: false });
    addCylinder(machine, MATERIALS.metalLight, [0.022, 0.022, 0.055], [-0.155, 0.255, 0.015], { segments: 8 });
    addBox(machine, MATERIALS.blackGloss, [0.02, 0.085, 0.16], [-0.146, 0.29, 0.015], { rounded: 0.008, cast: false });
    addBox(machine, MATERIALS.emissiveCyan, [0.008, 0.018, 0.03], [-0.158, 0.305, -0.03], { rounded: 0.003, cast: false });
    addBox(machine, MATERIALS.emissiveOrange, [0.008, 0.018, 0.03], [-0.158, 0.305, 0.03], { rounded: 0.003, cast: false });
    // Makinenin altındaki fincan
    addCylinder(machine, MATERIALS.ceramic, [0.04, 0.032, 0.07], [-0.17, 0.058, 0.015], { segments: 10 });
    addTorus(machine, MATERIALS.ceramic, [0.024, 0.007, 5, 10], [-0.132, 0.062, 0.015], { cast: false });
    // Üstteki fincanlar
    addCylinder(machine, MATERIALS.ceramic, [0.036, 0.03, 0.06], [0.03, 0.418, 0.04], { segments: 10 });
    addCylinder(machine, MATERIALS.orange, [0.036, 0.03, 0.06], [0.03, 0.418, -0.06], { segments: 10 });

    /* Su ısıtıcısı */
    const kettle = addGroup(g, 'kettle', cx - 0.02, topY, cz + 0.2);
    addCylinder(kettle, MATERIALS.blackMatte, [0.105, 0.11, 0.028], [0, 0.014, 0], { segments: 14 });
    addCylinder(kettle, MATERIALS.metalMid, [0.078, 0.098, 0.19], [0, 0.125, 0], { segments: 12 });
    addCylinder(kettle, MATERIALS.blackMatte, [0.07, 0.08, 0.02], [0, 0.23, 0], { segments: 12 });
    addCylinder(kettle, MATERIALS.blackMatte, [0.018, 0.025, 0.03], [0, 0.255, 0], { segments: 8 });
    addTorus(kettle, MATERIALS.blackMatte, [0.075, 0.014, 6, 12, Math.PI], [0.085, 0.15, 0], { rot: [0, 0, -Math.PI / 2] });
    addBox(kettle, MATERIALS.emissiveOrange, [0.012, 0.012, 0.012], [-0.086, 0.065, 0], { rounded: 0.004, cast: false });

    /* Tepsi ve kupalar */
    addBox(g, MATERIALS.woodDark, [0.32, 0.02, 0.28], [cx - 0.03, topY + 0.01, cz + 0.62], { rounded: 0.012 });
    const mugData = [
      [cx - 0.12, cz + 0.54, MATERIALS.ceramic],
      [cx - 0.02, cz + 0.7, MATERIALS.orange],
      [cx - 0.14, cz + 0.74, MATERIALS.cyan],
    ];
    for (const [mx, mz, mat] of mugData) {
      addCylinder(g, mat, [0.038, 0.033, 0.085], [mx, topY + 0.02 + 0.0425, mz], { segments: 10 });
      addCylinder(g, MATERIALS.coffee, [0.031, 0.031, 0.004], [mx, topY + 0.02 + 0.086, mz], { segments: 10, cast: false });
      addTorus(g, mat, [0.026, 0.008, 5, 10], [mx + 0.038, topY + 0.02 + 0.045, mz], { cast: false });
    }

    // Kahve kavanozu
    addCylinder(g, MATERIALS.creamPlastic, [0.055, 0.055, 0.15], [cx + 0.1, topY + 0.075, cz - 0.72], { segments: 12 });
    addCylinder(g, MATERIALS.woodDark, [0.06, 0.06, 0.025], [cx + 0.1, topY + 0.162, cz - 0.72], { segments: 12 });
    addBox(g, MATERIALS.coffee, [0.014, 0.07, 0.05], [cx + 0.046, topY + 0.08, cz - 0.72], { rounded: 0.004, cast: false });

    /* Duvar rafları */
    const shelfX = 6.86;
    for (const sy of [1.86, 2.34]) {
      addBox(g, MATERIALS.woodLight, [0.24, 0.035, 1.2], [shelfX, sy, cz], { rounded: 0.01 });
      addBox(g, MATERIALS.metalDark, [0.03, 0.14, 0.03], [6.955, sy - 0.085, cz - 0.45], { rounded: 0.006, cast: false });
      addBox(g, MATERIALS.metalDark, [0.03, 0.14, 0.03], [6.955, sy - 0.085, cz + 0.45], { rounded: 0.006, cast: false });
    }
    // Alt raftaki kupalar
    for (let i = 0; i < 4; i++) {
      const mz = cz - 0.42 + i * 0.27;
      const mat = i % 2 === 0 ? MATERIALS.ceramic : MATERIALS.orange;
      addCylinder(g, mat, [0.04, 0.035, 0.09], [shelfX - 0.01, 1.86 + 0.0175 + 0.045, mz], { segments: 10 });
      addTorus(g, mat, [0.026, 0.008, 5, 10], [shelfX + 0.03, 1.86 + 0.0175 + 0.05, mz], { cast: false });
    }
    // Üst raf: kavanoz ve sukulent
    this.createSucculent(g, shelfX - 0.01, 2.3575, cz - 0.38, 1.0, MATERIALS.potCharcoal);
    addCylinder(g, MATERIALS.cyan, [0.055, 0.055, 0.16], [shelfX - 0.005, 2.3575 + 0.08, cz + 0.05], { segments: 12 });
    addCylinder(g, MATERIALS.woodDark, [0.06, 0.06, 0.025], [shelfX - 0.005, 2.3575 + 0.172, cz + 0.05], { segments: 12 });
    addCylinder(g, MATERIALS.creamPlastic, [0.05, 0.05, 0.12], [shelfX - 0.005, 2.3575 + 0.06, cz + 0.38], { segments: 12 });
    addCylinder(g, MATERIALS.orange, [0.052, 0.052, 0.03], [shelfX - 0.005, 2.3575 + 0.135, cz + 0.38], { segments: 12 });

    this.physics.addStaticBox({ size: [0.66, 0.98, 1.62], position: [6.67, 0.49, cz], name: 'coffee-bar' });
    addBlobShadow(g, 0.9, 1.8, 6.55, 0.011, cz, 0.42);
  }

  /* ================================================================ */
  /* Bitkiler ve duvar dekorları                                       */
  /* ================================================================ */

  buildPlantsAndDecor() {
    // Sağ duvar posterleri
    this.addPoster('vortex', 6.972, 2.24, -3.35, -Math.PI / 2, 1.05, 1.575);
    this.addPoster('builder', 6.972, 2.22, 0.42, -Math.PI / 2, 1.0, 1.5);

    // Büyük salon bitkileri
    this.buildFloorPlant(-6.25, 4.85, 1.06, MATERIALS.potCream, 1.2, 1.0);
    this.buildFloorPlant(6.25, 4.85, 1.02, MATERIALS.potCharcoal, 2.4, 1.05);
    this.buildFloorPlant(-1.62, -4.92, 0.86, MATERIALS.potTerracotta, 3.7, 0.9);
  }

  buildFloorPlant(x, z, scale, potMat, seed = 0, colliderScale = 1) {
    const g = addGroup(this.group, 'floor-plant', x, 0, z);
    addCylinder(g, potMat, [0.20, 0.155, 0.38], [0, 0.19, 0], { segments: 10 });
    addCylinder(g, potMat, [0.215, 0.205, 0.055], [0, 0.37, 0], { segments: 10 });
    addCylinder(g, MATERIALS.soil, [0.18, 0.18, 0.02], [0, 0.398, 0], { segments: 10, cast: false });

    const leafMats = [MATERIALS.leafA, MATERIALS.leafB, MATERIALS.leafC, MATERIALS.leafD];
    const leafGeo = getIcoGeometry(0.21, 0);
    const leafCount = 9;
    for (let i = 0; i < leafCount; i++) {
      const a = (i / leafCount) * Math.PI * 2 + seed;
      const tier = i / (leafCount - 1);
      const radius = 0.18 + (1 - tier) * 0.24 + (i % 2) * 0.05;
      const height = 0.78 + tier * 0.88 + Math.sin(i * 2.1 + seed) * 0.06;
      const lx = Math.cos(a) * radius;
      const lz = Math.sin(a) * radius;
      const leaf = new THREE.Mesh(leafGeo, leafMats[i % leafMats.length]);
      leaf.position.set(lx, height, lz);
      leaf.rotation.set(Math.sin(a) * -0.5 + 0.25, -a + Math.PI / 2, Math.cos(a) * 0.45);
      leaf.scale.set(1.0 + (i % 3) * 0.12, 0.14, 0.68 + (i % 2) * 0.1);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      g.add(leaf);
      // Sap
      this.addRod(g, MATERIALS.treeLeafC, [Math.cos(a) * 0.05, 0.39, Math.sin(a) * 0.05], [lx * 0.86, height - 0.03, lz * 0.86], 0.016, 6);
    }
    g.scale.setScalar(scale);

    const size = 0.55 * colliderScale;
    this.physics.addStaticBox({ size: [size, 0.95 * scale, size], position: [x, 0.475 * scale, z], name: 'plant' });
    addBlobShadow(this.group, 0.85 * scale, 0.85 * scale, x, 0.012, z, 0.42);
    return g;
  }

  /* ================================================================ */
  /* Giriş paspası                                                     */
  /* ================================================================ */

  buildEntrance() {
    addPlane(this.group, MATERIALS.entranceMat, [2.35, 1.18], [0, 0.011, 4.52], {
      rot: [-Math.PI / 2, 0, 0],
      cast: false,
      receive: true,
      name: 'entrance-mat',
    });
  }
}

/** Bir grubun yerel koordinatına etiket düzlemi ekler. */
function addStickerLocal(parent, texture, size, position, rot = [0, 0, 0]) {
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.22,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  return addPlane(parent, material, size, position, { rot, cast: false, receive: false });
}
