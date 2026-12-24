import * as THREE from 'three';
import {
  addBox,
  addCylinder,
  addGroup,
  addInstancedBoxes,
  addPlane,
  addTorus,
  addTube,
  getFanBladeGeometry,
} from '../assets/BuildUtils.js';
import { MATERIALS, createStandard } from '../assets/Materials.js';
import { batchStaticMeshes } from '../assets/StaticBatcher.js';
import { getTagTexture } from '../assets/Textures.js';
import { resolveBuild } from './PCCompatibility.js';
import { gpuCoverRows, isSataStorage, storageLayout } from '../assembly/AssemblyState.js';

/* M.2 yuvalarının anakart üzerindeki yerleşimi (yerel koordinatlar). */
export const M2_SLOTS = [
  { startZ: -0.126, endZ: -0.05, y: 0.170 },
  { startZ: -0.038, endZ: 0.038, y: 0.170 },
];
export const SATA_BAY_Z = [0.108, 0.168];

/** Verilen GPU sayısı için dikey yerleşim: [{y, h}] (ilk kart en üstte). */
export function computeGpuHeights(n) {
  if (n <= 0) return [];
  if (n === 1) return [{ y: 0.208, h: 0.058 }];
  const top = 0.237;
  const bottom = 0.133;
  const gap = 0.006;
  const h = Math.min(0.052, (top - bottom - (n - 1) * gap) / n);
  const start = bottom + h / 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({ y: r3(start + (n - 1 - i) * (h + gap)), h });
  }
  return out;
}

/**
 * Veri odaklı, tamamen dinamik 3D bilgisayar kasası.
 *
 * `setPC(pcData)` çağrıldığında kasa, anakart, CPU soğutucusu, GPU'lar, RAM
 * modülleri, depolama sürücüleri, PSU etiketi ve fanlar pcData.components
 * içeriğine göre yeniden inşa edilir. Böylece her bilgisayarın 3D görünümü
 * kendi parça listesini birebir yansıtır.
 *
 * Yerel eksenler: +X cam yan panel, +Z kasa ön yüzü, +Y yukarı.
 */

const STICKER_MATERIALS = new Map();
const ACCENT_MATERIALS = new Map();

function getStickerMaterial(texture) {
  let material = STICKER_MATERIALS.get(texture);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.2,
      roughness: 0.55,
      metalness: 0.05,
    });
    STICKER_MATERIALS.set(texture, material);
  }
  return material;
}

function getAccentMaterial(cssColor) {
  let material = ACCENT_MATERIALS.get(cssColor);
  if (!material) {
    const color = new THREE.Color(cssColor);
    material = new THREE.MeshStandardMaterial({
      color,
      emissive: color.clone().multiplyScalar(0.38),
      emissiveIntensity: 0.6,
      roughness: 0.4,
      metalness: 0.35,
      flatShading: true,
    });
    ACCENT_MATERIALS.set(cssColor, material);
  }
  return material;
}

function r3(value) {
  return Math.round(value * 1000) / 1000;
}

export class PCBuilder {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'managed-pc';
    this.group.position.set(2.72, 0.92, -4.46);
    this.group.rotation.y = -Math.PI / 2;

    this.caseGroup = null;
    this.panelPivot = null;
    this.rgbLight = null;
    this.fans = [];
    this.ssdAnchors = [];
    this.gpuCableAnchors = [];
    this.assembly = null;

    this.panelOpen = false;
    this.panelRemoved = false;
    this.panelAngle = 0;
    this.panelTarget = 0;
    this.panelOpenAngle = 1.76;

    this.running = true;
    this.load = 0;
    this.caseScale = 1;
    this.focusHeight = 0.68;
    this.pcData = null;
    this.specs = null;
    this.elapsed = 0;
    this.disposed = false;

    // Kasa içi RGB malzemeleri (her PCBuilder örneğine özeldir)
    this.rgbPrimary = new THREE.MeshStandardMaterial({
      color: 0x0a2a33,
      emissive: 0x35d6ff,
      emissiveIntensity: 1.9,
      roughness: 0.3,
      metalness: 0.1,
    });
    this.rgbSecondary = new THREE.MeshStandardMaterial({
      color: 0x33170a,
      emissive: 0xff8a3d,
      emissiveIntensity: 1.75,
      roughness: 0.3,
      metalness: 0.1,
    });
    this.rgbSoft = new THREE.MeshStandardMaterial({
      color: 0x14262e,
      emissive: 0x35d6ff,
      emissiveIntensity: 0.95,
      roughness: 0.45,
      metalness: 0.0,
    });

    // Yeniden kullanılan, bu örneğe ait malzemeler
    this.mats = {
      case: createStandard(0x171c24, { roughness: 0.46, metalness: 0.62 }),
      tray: createStandard(0x1c232d, { roughness: 0.52, metalness: 0.55 }),
      interior: createStandard(0x0d1117, { roughness: 0.72, metalness: 0.3 }),
      shroud: createStandard(0x242c37, { roughness: 0.45, metalness: 0.5 }),
      fanBlade: createStandard(0x5c6879, { roughness: 0.38, metalness: 0.35 }),
      ram: createStandard(0x424d5b, { roughness: 0.42, metalness: 0.55 }),
      cable: createStandard(0x090c11, { roughness: 0.86, metalness: 0.05 }),
      accent: createStandard(0xff8a3d, { roughness: 0.52, metalness: 0.35 }),
      pcb: createStandard(0x11362a, { roughness: 0.6, metalness: 0.18 }),
      gpuBody: createStandard(0x232b36, { roughness: 0.4, metalness: 0.55 }),
      gpuTrim: createStandard(0x4a5668, { roughness: 0.35, metalness: 0.6 }),
      pumpBody: createStandard(0x1a2028, { roughness: 0.42, metalness: 0.55 }),
      radBody: createStandard(0x1b222c, { roughness: 0.5, metalness: 0.5 }),
      tubeDark: createStandard(0x11161d, { roughness: 0.55, metalness: 0.35 }),
      coolant: new THREE.MeshStandardMaterial({
        color: 0x062a33,
        emissive: 0x35d6ff,
        emissiveIntensity: 1.5,
        roughness: 0.25,
        metalness: 0.1,
      }),
      frontPane: new THREE.MeshStandardMaterial({
        color: 0x0a1622,
        transparent: true,
        opacity: 0.3,
        roughness: 0.18,
        metalness: 0.25,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      glare: new THREE.MeshBasicMaterial({
        color: 0xbfe9ff,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        toneMapped: false,
      }),
    };
  }

  /* ================================================================ */
  /* Veri uygulama / temizleme                                        */
  /* ================================================================ */

  /**
   * @param {{components:object, powerOn?:boolean}} pcData
   */
  setPC(pcData) {
    if (this.disposed) return;
    this.pcData = pcData;
    this.running = pcData?.powerOn !== false;
    this.assembly = pcData?.assembly || null;

    // Kapak durumu montaj kaydından gelir (açık / çıkarılmış / kapalı)
    if (this.assembly) {
      const cover = this.assembly.cover || 'closed';
      this.panelOpen = cover === 'open' || cover === 'removed';
      this.panelRemoved = cover === 'removed';
      this.panelTarget = this.panelOpen ? this.panelOpenAngle : 0;
      this.panelAngle = this.panelTarget;
    }

    this._clearBuild();

    const components = pcData?.components || {};
    const resolved = resolveBuild(components);
    this.specs = resolved;

    const pcCase = resolved.case;
    this.caseScale = pcCase ? pcCase.scaleFactor : 1;
    this.focusHeight = 0.7 * this.caseScale;
    this.group.scale.setScalar(this.caseScale);

    this._applyCaseColors(pcCase);

    this.caseGroup = addGroup(this.group, 'case-body');

    this.buildShell(pcCase);
    this.buildRear();
    this.buildFrontAndTop(pcCase);
    this.buildInterior(resolved);
    this.buildCooler(resolved.cooler);
    this.buildGPUs(resolved.gpu);
    this.buildFansAndCables(resolved);
    this.buildGlassPanel(pcCase);
    this.buildStickers(resolved);

    // Animasyonlu grupları koru, kalan statik parçaları malzemeye göre birleştir
    if (this.panelPivot) {
      // Önce panelin kendi statik çerçevesini birleştir, sonra gövde birleştirmesinden hariç tut
      batchStaticMeshes(this.panelPivot);
      this.panelPivot.userData.noBatch = true;
      this.panelPivot.rotation.y = this.panelAngle;
      this.panelPivot.visible = !this.panelRemoved;
    }
    for (const fan of this.fans) fan.object.userData.noBatch = true;

    batchStaticMeshes(this.caseGroup, {
      skipMaterials: new Set([this.rgbPrimary, this.rgbSecondary, this.rgbSoft]),
    });

    this._applyPowerVisuals(true);
    this.update(0, this.elapsed);
  }

  _clearBuild() {
    if (this.caseGroup) {
      this.group.traverse((obj) => {
        if (obj.isMesh && (obj.userData.isStaticBatch || obj.userData.ownedGeometry)) {
          if (obj.geometry) obj.geometry.dispose();
        }
      });
    }
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.caseGroup = null;
    this.panelPivot = null;
    this.rgbLight = null;
    this.fans = [];
    this.ssdAnchors = [];
    this.gpuCableAnchors = [];
  }

  dispose() {
    if (this.disposed) return;
    this._clearBuild();
    for (const material of [this.rgbPrimary, this.rgbSecondary, this.rgbSoft, ...Object.values(this.mats)]) {
      material.dispose();
    }
    if (this.group.parent) this.group.parent.remove(this.group);
    this.disposed = true;
  }

  _applyCaseColors(pcCase) {
    const c = pcCase || {
      bodyColor: '#181d25',
      trimColor: '#202731',
      accentColor: '#ff8a3d',
      shroudColor: '#242c37',
      interiorColor: '#0d1117',
      style: 'starter',
    };
    this.mats.case.color.set(c.bodyColor);
    this.mats.tray.color.set(c.trimColor);
    this.mats.shroud.color.set(c.shroudColor);
    this.mats.interior.color.set(c.interiorColor);
    this.mats.accent.color.set(c.accentColor);
    this.mats.ram.color.set('#424d5b');
  }

  /* ================================================================ */
  /* Kabuk, arka panel, ön panel                                      */
  /* ================================================================ */

  buildShell(pcCase) {
    const c = this.caseGroup;
    const style = pcCase?.style || 'starter';
    const mat = this.mats.case;

    // Lastik ayaklar
    for (const p of [
      [-0.085, 0.015, -0.175],
      [0.085, 0.015, -0.175],
      [-0.085, 0.015, 0.175],
      [0.085, 0.015, 0.175],
    ]) {
      addCylinder(c, MATERIALS.rubber, [0.022, 0.022, 0.03], p, { segments: 8 });
    }

    // Taban ve tavan
    addBox(c, mat, [0.23, 0.012, 0.45], [0, 0.036, 0], { rounded: 0.004 });
    addBox(c, mat, [0.23, 0.018, 0.45], [0, 0.481, 0], { rounded: 0.005 });

    // Sol (cam olmayan) yan panel
    addBox(c, mat, [0.01, 0.446, 0.446], [-0.118, 0.26, 0], { rounded: 0.003 });

    // Arka panel
    addBox(c, mat, [0.23, 0.44, 0.012], [0, 0.26, -0.226]);

    // Anakart tepsisi
    addBox(c, this.mats.tray, [0.008, 0.43, 0.43], [-0.091, 0.26, 0]);

    // Kablo geçiş lastikleri
    addBox(c, MATERIALS.rubber, [0.01, 0.05, 0.15], [-0.085, 0.215, 0.14], { rounded: 0.006, cast: false });
    addBox(c, MATERIALS.rubber, [0.01, 0.17, 0.045], [-0.085, 0.3, -0.15], { rounded: 0.004, cast: false });

    // Sol yan panel vurgu şeritleri
    addBox(c, this.mats.accent, [0.004, 0.34, 0.014], [-0.1245, 0.26, -0.12], { cast: false });
    if (style === 'workstation') {
      addBox(c, MATERIALS.metalDark, [0.011, 0.07, 0.06], [-0.122, 0.05, -0.19], { rounded: 0.008 });
      addBox(c, MATERIALS.metalDark, [0.011, 0.07, 0.06], [-0.122, 0.05, 0.19], { rounded: 0.008 });
      addBox(c, MATERIALS.metalDark, [0.011, 0.06, 0.06], [-0.122, 0.465, 0.19], { rounded: 0.008 });
      addBox(c, this.mats.accent, [0.004, 0.25, 0.01], [-0.1245, 0.26, -0.14], { cast: false });
    } else if (style === 'gaming') {
      addBox(c, this.mats.accent, [0.008, 0.012, 0.38], [-0.001, 0.4915, 0], { cast: false });
      addBox(c, MATERIALS.metalDark, [0.011, 0.05, 0.05], [-0.122, 0.05, 0.19], { rounded: 0.008 });
    }
  }

  buildRear() {
    const c = this.caseGroup;
    const removedCovers = this.assembly?.pcieCoversRemoved || [];

    // Anakart arka G/Ç kalkanı
    addBox(c, MATERIALS.metalMid, [0.072, 0.08, 0.007], [-0.05, 0.395, -0.235], { rounded: 0.004 });

    // Genleşme yuvası kapakları (sökülenler artık yok)
    for (let i = 0; i < 4; i++) {
      if (removedCovers[i]) continue;
      addBox(c, MATERIALS.metalMid, [0.135, 0.011, 0.004], [-0.012, 0.15 + i * 0.021, -0.2335]);
    }

    // Güç kaynağı arka paneli
    addBox(c, MATERIALS.blackMatte, [0.14, 0.075, 0.006], [-0.02, 0.09, -0.235]);
    addBox(c, MATERIALS.metalLight, [0.032, 0.026, 0.007], [-0.06, 0.09, -0.239]);
    addBox(c, MATERIALS.blackMatte, [0.016, 0.012, 0.008], [-0.06, 0.09, -0.2425]);
    addBox(c, MATERIALS.red, [0.018, 0.012, 0.007], [0.02, 0.1, -0.239]);

    // Arka panel havalandırma delikleri
    for (let i = 0; i < 5; i++) {
      addBox(c, this.mats.interior, [0.05, 0.004, 0.003], [0.058, 0.14 + i * 0.012, -0.2335], { cast: false });
    }

    // Menteşe gövdeleri
    addCylinder(c, MATERIALS.metalMid, [0.009, 0.009, 0.03], [0.115, 0.14, -0.228], { segments: 8 });
    addCylinder(c, MATERIALS.metalMid, [0.009, 0.009, 0.03], [0.115, 0.38, -0.228], { segments: 8 });
  }

  buildFrontAndTop(pcCase) {
    const c = this.caseGroup;
    const style = pcCase?.style || 'starter';
    const mat = this.mats.case;

    // Ön çerçeve
    addBox(c, mat, [0.022, 0.44, 0.026], [-0.102, 0.26, 0.226], { rounded: 0.005 });
    addBox(c, mat, [0.022, 0.44, 0.026], [0.102, 0.26, 0.226], { rounded: 0.005 });
    addBox(c, mat, [0.224, 0.036, 0.028], [0, 0.4675, 0.227], { rounded: 0.006 });
    addBox(c, mat, [0.224, 0.046, 0.028], [0, 0.0575, 0.227], { rounded: 0.006 });

    // Füme ön cam (fanlar arkadan görünür)
    this.mats.frontPane.opacity = style === 'gaming' ? 0.16 : style === 'starter' ? 0.32 : style === 'compact' ? 0.38 : 0.24;
    addBox(c, this.mats.frontPane, [0.186, 0.375, 0.004], [0, 0.263, 0.232], { cast: false, receive: false });

    // Panjur çizgileri
    const slatYs =
      style === 'workstation'
        ? [0.112, 0.195, 0.275, 0.355, 0.435]
        : style === 'gaming'
          ? [0.24, 0.36]
          : [0.112, 0.24, 0.36];
    for (const sy of slatYs) {
      addBox(c, mat, [0.19, 0.007, 0.008], [0, sy, 0.236], { rounded: 0.003, cast: false });
    }

    // Ön kenar RGB / vurgu şeritleri
    if (style === 'gaming') {
      addBox(c, this.rgbSoft, [0.007, 0.35, 0.008], [-0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
      addBox(c, this.rgbSoft, [0.007, 0.35, 0.008], [0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
    } else if (style === 'workstation') {
      addBox(c, this.mats.accent, [0.008, 0.36, 0.008], [-0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
      addBox(c, this.rgbSoft, [0.007, 0.34, 0.008], [0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
      // Ağır hizmet köşe takozları
      for (const [bx, by] of [
        [-0.094, 0.455],
        [0.094, 0.455],
        [-0.094, 0.065],
        [0.094, 0.065],
      ]) {
        addBox(c, MATERIALS.metalDark, [0.034, 0.034, 0.036], [bx, by, 0.236], { rounded: 0.008 });
      }
    } else if (style === 'starter') {
      addBox(c, this.rgbSoft, [0.008, 0.34, 0.008], [0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
    } else {
      // compact: yalnızca ince renkli şerit
      addBox(c, this.mats.accent, [0.007, 0.25, 0.008], [0.112, 0.262, 0.231], { rounded: 0.003, cast: false });
    }

    // Üst panel havalandırma ızgarası
    addBox(c, this.mats.interior, [0.15, 0.003, 0.135], [0, 0.4912, 0.02], { cast: false });
    for (let i = 0; i < 6; i++) {
      addBox(c, mat, [0.165, 0.004, 0.011], [0, 0.4932, -0.034 + i * 0.024], { rounded: 0.002, cast: false });
    }

    // Üst panel RGB kenar şeridi
    addBox(c, this.rgbSoft, [0.007, 0.007, 0.32], [0.108, 0.492, -0.04], { rounded: 0.003, cast: false });
    if (style === 'gaming') {
      addBox(c, this.rgbSoft, [0.007, 0.007, 0.32], [-0.108, 0.492, -0.04], { rounded: 0.003, cast: false });
    }

    // Workstation taşıma kolları
    if (style === 'workstation') {
      addBox(c, MATERIALS.metalDark, [0.018, 0.026, 0.12], [-0.086, 0.507, 0.145], { rounded: 0.008 });
      addBox(c, MATERIALS.metalDark, [0.018, 0.026, 0.12], [0.086, 0.507, 0.145], { rounded: 0.008 });
      addBox(c, MATERIALS.metalLight, [0.024, 0.014, 0.026], [-0.086, 0.502, 0.092], { rounded: 0.005 });
      addBox(c, MATERIALS.metalLight, [0.024, 0.014, 0.026], [0.086, 0.502, 0.092], { rounded: 0.005 });
      addBox(c, MATERIALS.metalLight, [0.024, 0.014, 0.026], [-0.086, 0.502, 0.198], { rounded: 0.005 });
      addBox(c, MATERIALS.metalLight, [0.024, 0.014, 0.026], [0.086, 0.502, 0.198], { rounded: 0.005 });
    }

    // Üst G/Ç: güç düğmesi
    addCylinder(c, MATERIALS.metalLight, [0.014, 0.014, 0.008], [0.038, 0.494, 0.178], { segments: 12 });
    addTorus(c, this.rgbPrimary, [0.015, 0.003, 5, 18], [0.038, 0.497, 0.178], { rot: [Math.PI / 2, 0, 0], cast: false });
    addBox(c, this.rgbPrimary, [0.006, 0.004, 0.006], [0.038, 0.499, 0.178], { rounded: 0.002, cast: false });

    // USB portları
    for (let i = 0; i < 2; i++) {
      const x = -0.025 - i * 0.042;
      addBox(c, MATERIALS.blackMatte, [0.028, 0.005, 0.012], [x, 0.494, 0.178], { rounded: 0.002, cast: false });
      addBox(c, MATERIALS.cyan, [0.02, 0.002, 0.004], [x, 0.497, 0.178], { cast: false });
    }
    addCylinder(c, MATERIALS.emissiveGreen, [0.005, 0.005, 0.004], [-0.095, 0.494, 0.178], { segments: 8, cast: false });
  }

  /* ================================================================ */
  /* İç donanım                                                       */
  /* ================================================================ */

  buildInterior(r) {
    const c = this.caseGroup;

    /* --- PSU shroud (her zaman yapısal olarak mevcut) --- */
    addBox(c, this.mats.shroud, [0.172, 0.086, 0.30], [-0.008, 0.086, 0.045], { rounded: 0.008 });
    addBox(c, this.mats.case, [0.13, 0.004, 0.22], [-0.026, 0.1305, 0.052], { rounded: 0.002, cast: false });
    if (r.fans.some((f) => f.rgb)) {
      addBox(c, this.rgbSoft, [0.10, 0.003, 0.008], [-0.026, 0.1336, 0.02], { rounded: 0.002, cast: false });
    }

    /* --- Anakart --- */
    if (r.motherboard) {
      this.buildMotherboard(r.motherboard);
    } else {
      // Anakart yoksa tepside boş montaj vidaları görünsün
      for (const [vy, vz] of [
        [0.4, -0.12],
        [0.4, 0.09],
        [0.17, 0.09],
        [0.17, -0.12],
      ]) {
        addCylinder(c, MATERIALS.metalLight, [0.011, 0.011, 0.012], [-0.085, vy, vz], {
          segments: 6,
          rot: [0, 0, Math.PI / 2],
          cast: false,
        });
      }
    }

    /* --- CPU (soğutucu yoksa görünür) --- */
    if (r.cpu && !r.cooler) {
      addBox(c, MATERIALS.metalLight, [0.014, 0.055, 0.055], [-0.065, 0.334, -0.04], { rounded: 0.004 });
      addBox(c, this.mats.pcb, [0.008, 0.065, 0.065], [-0.073, 0.334, -0.04], { rounded: 0.002, cast: false });
      // Termal macun uygulandıysa CPU yüzeyinde gri macun tabakası görünür
      if (this.assembly?.cpu?.pasteApplied) {
        addBox(c, MATERIALS.aluminum, [0.0032, 0.04, 0.04], [-0.056, 0.334, -0.04], { rounded: 0.0014, cast: false });
        addBox(c, MATERIALS.metalLight, [0.002, 0.022, 0.022], [-0.0542, 0.334, -0.04], { rounded: 0.004, cast: false });
      }
    }

    /* --- RAM --- */
    this.buildMemory(r.ram, Boolean(r.motherboard));

    /* --- Depolama: M.2 sürücüler anakartta, SATA SSD'ler shroud rafında --- */
    const storageInfo = storageLayout({ storage: r.storage.map((p) => p.id) });
    for (const st of storageInfo) {
      const ssd = st.part;
      if (!ssd) continue;
      if (st.form === 'm2') {
        if (!r.motherboard) continue;
        const slot = M2_SLOTS[Math.min(st.bay, M2_SLOTS.length - 1)];
        const len = slot.endZ - slot.startZ;
        const zC = r3((slot.startZ + slot.endZ) / 2);
        // M.2 kartı (yatay, anakart yüzeyine paralel)
        addBox(c, MATERIALS.pcbDark, [0.007, 0.024, len], [-0.0645, slot.y, zC], { rounded: 0.002 });
        addBox(c, this.mats.gpuTrim, [0.005, 0.018, len * 0.68], [-0.0605, slot.y, zC], { rounded: 0.001, cast: false });
        addBox(c, MATERIALS.blackMatte, [0.006, 0.022, 0.008], [-0.0645, slot.y, r3(slot.startZ + 0.004)], { cast: false });
        // Sabitleme vidası (montaj dişlisi)
        addCylinder(c, MATERIALS.metalLight, [0.004, 0.004, 0.006], [-0.064, slot.y, r3(slot.endZ + 0.004)], {
          segments: 8,
          rot: [0, 0, Math.PI / 2],
          cast: false,
        });
        this.ssdAnchors.push({ part: ssd, x: -0.0578, y: slot.y, z: zC, form: 'm2' });
      } else {
        const z = SATA_BAY_Z[Math.min(st.bay, SATA_BAY_Z.length - 1)];
        addBox(c, MATERIALS.metalMid, [0.012, 0.062, 0.054], [0.084, 0.087, z], { rounded: 0.004 });
        addBox(c, MATERIALS.blackMatte, [0.003, 0.012, 0.03], [0.09, 0.06, z], { cast: false });
        this.ssdAnchors.push({ part: ssd, x: 0.0908, y: 0.087, z, form: 'sata', bay: st.bay });
      }
    }
  }

  buildMotherboard(mb) {
    const c = this.caseGroup;
    this.mats.pcb.color.set(mb.boardColor);

    addBox(c, this.mats.pcb, [0.012, 0.30, 0.27], [-0.078, 0.285, -0.01], { rounded: 0.002 });
    // PCB izleri
    addBox(c, MATERIALS.cyanDark, [0.002, 0.085, 0.004], [-0.0715, 0.235, -0.118], { cast: false });
    addBox(c, MATERIALS.cyanDark, [0.002, 0.004, 0.08], [-0.0715, 0.185, 0.07], { cast: false });
    addBox(c, MATERIALS.cyanDark, [0.002, 0.05, 0.003], [-0.0715, 0.33, 0.115], { cast: false });

    // VRM soğutucuları
    addBox(c, MATERIALS.metalDark, [0.034, 0.042, 0.094], [-0.057, 0.413, -0.075], { rounded: 0.005 });
    addBox(c, this.rgbSoft, [0.004, 0.012, 0.066], [-0.0385, 0.413, -0.075], { cast: false });
    addBox(c, MATERIALS.metalDark, [0.034, 0.086, 0.032], [-0.057, 0.365, -0.128], { rounded: 0.005 });
    addBox(c, this.rgbSoft, [0.004, 0.056, 0.008], [-0.0385, 0.365, -0.128], { cast: false });

    // Yonga seti soğutucusu
    addBox(c, MATERIALS.metalDark, [0.028, 0.06, 0.056], [-0.06, 0.158, 0.075], { rounded: 0.005 });
    addBox(c, this.rgbSecondary, [0.004, 0.01, 0.038], [-0.045, 0.158, 0.075], { cast: false });

    // Alt PCIe yuvası
    addBox(c, MATERIALS.blackMatte, [0.014, 0.012, 0.125], [-0.068, 0.148, 0.03]);

    // Ön panel konektörleri
    addBox(c, MATERIALS.blackMatte, [0.018, 0.052, 0.012], [-0.066, 0.288, 0.118]);
    addBox(c, MATERIALS.cyan, [0.008, 0.008, 0.013], [-0.07, 0.302, 0.118], { cast: false });
    addBox(c, MATERIALS.orange, [0.008, 0.008, 0.013], [-0.062, 0.302, 0.118], { cast: false });

    // Kondansatörler
    for (const p of [
      [-0.064, 0.392, -0.112],
      [-0.064, 0.392, -0.096],
      [-0.064, 0.386, -0.08],
      [-0.064, 0.338, -0.122],
    ]) {
      addCylinder(c, MATERIALS.metalLight, [0.007, 0.007, 0.016], p, { segments: 6, rot: [0, 0, Math.PI / 2] });
    }

    // M.2 yuvaları (boş yuvalar her zaman görünür: konektör + sabitleme dişlisi)
    const m2Count = Math.min(2, mb.m2Slots || 0);
    for (let i = 0; i < m2Count; i++) {
      const slot = M2_SLOTS[i];
      addBox(c, MATERIALS.blackMatte, [0.01, 0.028, 0.008], [-0.067, slot.y, r3(slot.startZ - 0.003)], { cast: false });
      addBox(c, MATERIALS.gold, [0.008, 0.02, 0.004], [-0.066, slot.y, r3(slot.startZ - 0.001)], { cast: false });
      addCylinder(c, MATERIALS.metalMid, [0.0055, 0.0055, 0.006], [-0.068, slot.y, r3(slot.endZ + 0.004)], {
        segments: 6,
        rot: [0, 0, Math.PI / 2],
        cast: false,
      });
    }
  }

  buildMemory(rams, hasMotherboard) {
    const c = this.caseGroup;
    if (!hasMotherboard && rams.length === 0) return;

    // DIMM yuvaları
    if (hasMotherboard) {
      for (let i = 0; i < 4; i++) {
        addBox(c, MATERIALS.blackMatte, [0.008, 0.128, 0.007], [-0.074, 0.335, 0.058 + i * 0.0135], { cast: false });
      }
    }

    const visualSticks = Math.min(4, rams.reduce((sum, m) => sum + m.sticks, 0));
    if (visualSticks === 0) return;

    const isDdr5 = rams.some((m) => m.ramType === 'DDR5');
    this.mats.ram.color.set(isDdr5 ? '#4b5b72' : '#3f4957');

    for (let i = 0; i < visualSticks; i++) {
      const z = 0.058 + i * 0.0135;
      addBox(c, this.mats.ram, [0.038, 0.118, 0.0085], [-0.058, 0.342, z], { rounded: 0.002 });
      addBox(c, MATERIALS.metalLight, [0.04, 0.006, 0.0092], [-0.058, 0.395, z], { cast: false });
      addBox(c, this.rgbPrimary, [0.026, 0.012, 0.0096], [-0.052, 0.407, z], { rounded: 0.002, cast: false });
    }
  }

  /* ================================================================ */
  /* CPU soğutucuları                                                 */
  /* ================================================================ */

  buildCooler(cooler) {
    if (!cooler) return;
    const style = cooler.style;
    if (style === 'basic') this.buildBasicCooler();
    else if (style === 'tower') this.buildTowerCooler(false);
    else if (style === 'dual') this.buildTowerCooler(true);
    else this.buildLiquidCooler(cooler);
  }

  buildBasicCooler() {
    const c = this.caseGroup;
    const yC = 0.334;
    const zC = -0.04;

    addBox(c, MATERIALS.metalDark, [0.026, 0.062, 0.062], [-0.059, yC, zC], { rounded: 0.006 });
    const fins = [];
    for (let i = 0; i < 7; i++) {
      fins.push({ pos: [-0.026, 0.3 + i * 0.011, zC], scale: [0.045, 0.004, 0.092] });
    }
    addInstancedBoxes(c, MATERIALS.aluminum, fins, { name: 'cooler-fins-basic' });
    addBox(c, MATERIALS.metalDark, [0.032, 0.012, 0.094], [-0.026, 0.382, zC], { rounded: 0.004 });

    // Küçük 92mm fan (cama bakar)
    const fx = 0.002;
    const fy = yC - 0.004;
    addTorus(c, MATERIALS.metalDark, [0.035, 0.005, 5, 18], [fx, fy, zC], { rot: [0, Math.PI / 2, 0] });
    addTorus(c, this.rgbSecondary, [0.039, 0.003, 5, 20], [fx + 0.0015, fy, zC], { rot: [0, Math.PI / 2, 0], cast: false });
    addCylinder(c, MATERIALS.blackGloss, [0.013, 0.013, 0.012], [fx + 0.003, fy, zC], { segments: 8, rot: [0, 0, Math.PI / 2] });

    const spin = addGroup(c, 'cpu-fan-spin', fx + 0.006, fy, zC);
    addCylinder(spin, MATERIALS.blackGloss, [0.012, 0.012, 0.01], [0.002, 0, 0], { segments: 8, rot: [0, 0, Math.PI / 2] });
    const blades = new THREE.Mesh(
      getFanBladeGeometry({ blades: 7, chord: 0.011, length: 0.026, thickness: 0.004, tilt: 0.5, offset: 0.011 }),
      this.mats.fanBlade
    );
    blades.rotation.y = Math.PI / 2;
    blades.castShadow = false;
    spin.add(blades);
    this.fans.push({ object: spin, axis: 'x', speed: 8, dir: 1 });
  }

  buildTowerCooler(dual) {
    const c = this.caseGroup;
    const yC = 0.334;
    const zC = -0.04;

    addBox(c, MATERIALS.metalDark, [0.024, 0.07, 0.072], [-0.061, yC, zC], { rounded: 0.004 });

    if (!dual) {
      // Tek kule (Aero Tower RGB)
      for (const [px, pz] of [
        [-0.031, -0.078],
        [-0.031, -0.002],
        [-0.008, -0.078],
        [-0.008, -0.002],
      ]) {
        addCylinder(c, MATERIALS.copper, [0.006, 0.006, 0.165], [px, 0.33, pz], { segments: 6 });
      }
      const fins = [];
      for (let i = 0; i < 11; i++) {
        fins.push({ pos: [-0.012, 0.256 + i * 0.013, zC], scale: [0.066, 0.004, 0.106] });
      }
      addInstancedBoxes(c, MATERIALS.aluminum, fins, { name: 'cooler-fins' });
      addBox(c, this.mats.case, [0.068, 0.01, 0.108], [-0.012, 0.394, zC], { rounded: 0.003 });
      addBox(c, this.rgbSecondary, [0.046, 0.003, 0.012], [-0.012, 0.4005, zC], { rounded: 0.001, cast: false });
    } else {
      // Çift kule (Dual Tower): iki ayrı kanatçık bloğu
      const zStacks = [zC - 0.054, zC + 0.054];
      for (const pz of zStacks) {
        addCylinder(c, MATERIALS.copper, [0.006, 0.006, 0.168], [-0.031, 0.33, pz - 0.018], { segments: 6 });
        addCylinder(c, MATERIALS.copper, [0.006, 0.006, 0.168], [-0.007, 0.33, pz + 0.018], { segments: 6 });
      }
      const fins = [];
      for (let i = 0; i < 11; i++) {
        const y = 0.254 + i * 0.014;
        fins.push({ pos: [-0.014, y, zStacks[0]], scale: [0.07, 0.004, 0.094] });
        fins.push({ pos: [-0.014, y, zStacks[1]], scale: [0.07, 0.004, 0.094] });
      }
      addInstancedBoxes(c, MATERIALS.aluminum, fins, { name: 'cooler-fins-dual' });
      for (const pz of zStacks) {
        addBox(c, this.mats.case, [0.072, 0.01, 0.098], [-0.014, 0.402, pz], { rounded: 0.003 });
        addBox(c, this.rgbSecondary, [0.05, 0.003, 0.012], [-0.014, 0.4085, pz], { rounded: 0.001, cast: false });
      }
    }

    // 120mm kule fanı (cama bakar)
    const fx = 0.034;
    const fy = 0.326;
    const fz = zC;
    addBox(c, MATERIALS.blackMatte, [0.026, 0.014, 0.108], [fx, fy + 0.047, fz], { rounded: 0.004 });
    addBox(c, MATERIALS.blackMatte, [0.026, 0.014, 0.108], [fx, fy - 0.047, fz], { rounded: 0.004 });
    addBox(c, MATERIALS.blackMatte, [0.026, 0.08, 0.014], [fx, fy, fz + 0.047], { rounded: 0.004 });
    addBox(c, MATERIALS.blackMatte, [0.026, 0.08, 0.014], [fx, fy, fz - 0.047], { rounded: 0.004 });
    addTorus(c, this.rgbSecondary, [0.047, 0.0055, 6, 26], [fx + 0.0145, fy, fz], { rot: [0, Math.PI / 2, 0], cast: false });
    addCylinder(c, MATERIALS.blackGloss, [0.021, 0.021, 0.012], [fx + 0.012, fy, fz], { segments: 12, rot: [0, 0, Math.PI / 2] });

    const spin = addGroup(c, 'cooler-fan-spin', fx + 0.0165, fy, fz);
    addCylinder(spin, MATERIALS.blackGloss, [0.019, 0.019, 0.012], [0.002, 0, 0], { segments: 10, rot: [0, 0, Math.PI / 2] });
    addCylinder(spin, this.rgbSoft, [0.008, 0.008, 0.004], [0.009, 0, 0], { segments: 8, rot: [0, 0, Math.PI / 2], cast: false });
    const blades = new THREE.Mesh(
      getFanBladeGeometry({ blades: 7, chord: 0.016, length: 0.036, thickness: 0.0045, tilt: 0.55, offset: 0.012 }),
      this.mats.fanBlade
    );
    blades.rotation.y = Math.PI / 2;
    blades.castShadow = false;
    spin.add(blades);
    this.fans.push({ object: spin, axis: 'x', speed: dual ? 10 : 9.5, dir: 1 });
  }

  buildLiquidCooler(cooler) {
    const c = this.caseGroup;
    const yC = 0.334;
    const zC = -0.04;
    const custom = cooler.style === 'custom';
    const radFans = cooler.style === 'aio120' ? 1 : cooler.style === 'aio240' ? 2 : 3;
    const radZ = -0.005;

    /* Pompa bloğu (CPU üzerinde) */
    addBox(c, this.mats.pumpBody, [0.04, 0.07, 0.07], [-0.045, yC, zC], { rounded: 0.014 });
    addBox(c, MATERIALS.metalDark, [0.024, 0.06, 0.06], [-0.064, yC, zC], { rounded: 0.004 });
    addTorus(c, this.rgbSecondary, [0.027, 0.005, 5, 22], [-0.022, yC, zC], { rot: [0, Math.PI / 2, 0], cast: false });
    addCylinder(c, MATERIALS.blackGloss, [0.02, 0.02, 0.007], [-0.02, yC, zC], { segments: 14, rot: [0, 0, Math.PI / 2] });
    addCylinder(c, this.rgbSoft, [0.011, 0.011, 0.004], [-0.0165, yC, zC], { segments: 10, rot: [0, 0, Math.PI / 2], cast: false });

    /* Radyatör (üst-ön bölgede dikey, camdan görünür) */
    const radLen = radFans === 1 ? 0.125 : radFans === 2 ? 0.235 : 0.355;
    addBox(c, this.mats.radBody, [0.044, 0.086, radLen], [0.05, 0.428, radZ], { rounded: 0.008 });
    addBox(c, MATERIALS.metalDark, [0.048, 0.009, radLen + 0.008], [0.05, 0.474, radZ], { rounded: 0.003 });
    addBox(c, MATERIALS.metalDark, [0.048, 0.009, radLen + 0.008], [0.05, 0.382, radZ], { rounded: 0.003 });
    addBox(c, custom ? this.rgbSecondary : this.mats.accent, [0.006, 0.01, radLen * 0.8], [0.026, 0.462, radZ], { cast: false });
    // Radyatör ince kanatçık dokusu
    const radFins = [];
    const finCount = Math.max(4, Math.round(radLen / 0.022));
    for (let i = 0; i < finCount; i++) {
      const fz = radZ - radLen / 2 + 0.018 + (i * (radLen - 0.036)) / (finCount - 1);
      radFins.push({ pos: [0.051, 0.429, fz], scale: [0.046, 0.08, 0.004] });
    }
    addInstancedBoxes(c, MATERIALS.aluminum, radFins, { name: 'radiator-fins' });

    /* Radyatör fanları (cama bakar) */
    const fanY = 0.428;
    const fanX = 0.076;
    for (let i = 0; i < radFans; i++) {
      const fz = radZ + (i - (radFans - 1) / 2) * 0.11;
      addTorus(c, MATERIALS.metalDark, [0.04, 0.006, 5, 20], [fanX, fanY, fz], { rot: [0, Math.PI / 2, 0] });
      addTorus(c, this.rgbPrimary, [0.045, 0.0035, 5, 22], [fanX + 0.002, fanY, fz], { rot: [0, Math.PI / 2, 0], cast: false });
      addCylinder(c, MATERIALS.blackGloss, [0.016, 0.016, 0.012], [fanX + 0.003, fanY, fz], { segments: 8, rot: [0, 0, Math.PI / 2] });

      const spin = addGroup(c, `rad-fan-${i}`, fanX + 0.0065, fanY, fz);
      addCylinder(spin, MATERIALS.blackGloss, [0.015, 0.015, 0.01], [0.002, 0, 0], { segments: 8, rot: [0, 0, Math.PI / 2] });
      const blades = new THREE.Mesh(
        getFanBladeGeometry({ blades: 7, chord: 0.012, length: 0.03, thickness: 0.004, tilt: 0.5, offset: 0.012 }),
        this.mats.fanBlade
      );
      blades.rotation.y = Math.PI / 2;
      blades.castShadow = false;
      spin.add(blades);
      this.fans.push({ object: spin, axis: 'x', speed: custom ? 7.5 : 7, dir: 1 });
    }

    /* Hortumlar */
    const hoseMat = custom ? this.mats.coolant : this.mats.tubeDark;
    const hoseRadius = custom ? 0.0065 : 0.0085;
    const zA = radZ - radLen * 0.28;
    const zB = radZ + radLen * 0.28;
    addTube(
      c,
      hoseMat,
      [
        [-0.026, 0.368, zC - 0.012],
        [-0.014, 0.402, zC - 0.02],
        [0.012, 0.448, zA],
        [0.038, 0.455, zA],
      ],
      hoseRadius,
      { segments: 20, radialSegments: 6 }
    );
    addTube(
      c,
      hoseMat,
      [
        [-0.026, 0.35, zC + 0.018],
        [-0.002, 0.386, zC + 0.034],
        [0.02, 0.43, zB + 0.012],
        [0.038, 0.443, zB],
      ],
      hoseRadius,
      { segments: 20, radialSegments: 6 }
    );

    if (custom) {
      // Rezervuar + ek döngü
      addCylinder(c, MATERIALS.metalDark, [0.023, 0.023, 0.02], [0.072, 0.154, -0.15], { segments: 12 });
      addCylinder(c, this.mats.coolant, [0.018, 0.018, 0.16], [0.072, 0.244, -0.15], { segments: 12, cast: false });
      addCylinder(c, MATERIALS.metalDark, [0.023, 0.023, 0.02], [0.072, 0.334, -0.15], { segments: 12 });
      addTube(
        c,
        this.mats.coolant,
        [
          [0.072, 0.346, -0.15],
          [0.06, 0.4, -0.13],
          [0.046, 0.448, -0.09],
          [0.039, 0.455, -0.06],
        ],
        0.0055,
        { segments: 18, radialSegments: 6 }
      );
      addTube(
        c,
        this.mats.coolant,
        [
          [0.072, 0.155, -0.15],
          [0.05, 0.122, -0.125],
          [-0.018, 0.148, -0.08],
          [-0.03, 0.302, -0.068],
        ],
        0.0055,
        { segments: 18, radialSegments: 6 }
      );
      addBox(c, this.rgbSecondary, [0.006, 0.006, radLen * 0.82], [0.026, 0.398, radZ], { rounded: 0.002, cast: false });
    }
  }

  /* ================================================================ */
  /* Ekran kartları                                                   */
  /* ================================================================ */

  buildGPUs(gpus) {
    if (!gpus.length) return;
    const c = this.caseGroup;
    const layout = computeGpuHeights(gpus.length);

    gpus.forEach((gpu, gi) => {
      const y = layout[gi].y;
      const h = layout[gi].h;
      const zC = 0.032;
      const k = h / 0.058;
      const accentMat = getAccentMaterial(gpu.accentColor);

      this.mats.gpuBody.color.set(gpu.bodyColor);
      this.mats.gpuTrim.color.set(gpu.trimColor);

      // PCB ve arka plaka
      addBox(c, MATERIALS.pcbDark, [0.008, Math.max(0.02, h + 0.012), 0.256], [-0.052, y, zC]);
      addBox(c, this.mats.gpuBody, [0.048, h, 0.252], [-0.026, y, zC], { rounded: 0.012 });

      // Gümüş alt şerit
      const stripH = Math.max(0.006, 0.009 * k);
      addBox(c, this.mats.gpuTrim, [0.007, stripH, 0.215], [-0.001, y - h / 2 + stripH * 1.1, zC], {
        rounded: 0.002,
        cast: false,
      });
      // Model rengine özel üst vurgu
      addBox(c, accentMat, [Math.max(0.01, 0.016 * k), 0.004, 0.15], [-0.02, y + h / 2 - 0.002, zC - 0.01], {
        rounded: 0.001,
        cast: false,
      });

      const fanCount = gpu.fans;
      const baseFanR = fanCount >= 3 ? 0.03 : fanCount === 2 ? 0.037 : 0.043;
      const fanR = fanCount > 0 ? Math.min(baseFanR, h / 2 - 0.0065) : 0;

      if (fanCount > 0 && fanR >= 0.013) {
        const offsets = fanCount === 1 ? [0] : fanCount === 2 ? [-0.062, 0.062] : [-0.084, 0, 0.084];
        for (let fi = 0; fi < fanCount; fi++) {
          const fz = zC + offsets[fi];
          addTorus(c, MATERIALS.metalDark, [r3(fanR), 0.0055, 5, 20], [0, y, fz], { rot: [0, Math.PI / 2, 0] });
          addTorus(c, this.rgbSecondary, [r3(fanR + 0.0055), 0.0032, 5, 22], [0.0015, y, fz], {
            rot: [0, Math.PI / 2, 0],
            cast: false,
          });
          addCylinder(c, MATERIALS.blackGloss, [r3(fanR * 0.36), r3(fanR * 0.36), 0.01], [0.004, y, fz], {
            segments: 8,
            rot: [0, 0, Math.PI / 2],
          });

          const spin = addGroup(c, `gpu-fan-${gi}-${fi}`, 0.006, y, fz);
          addCylinder(spin, MATERIALS.blackGloss, [r3(fanR * 0.34), r3(fanR * 0.34), 0.009], [0.002, 0, 0], {
            segments: 8,
            rot: [0, 0, Math.PI / 2],
          });
          const blades = new THREE.Mesh(
            getFanBladeGeometry({
              blades: 7,
              chord: r3(fanR * 0.42),
              length: r3(fanR * 0.66),
              thickness: 0.004,
              tilt: 0.5,
              offset: r3(fanR * 0.26),
            }),
            this.mats.fanBlade
          );
          blades.rotation.y = Math.PI / 2;
          blades.castShadow = false;
          spin.add(blades);
          this.fans.push({ object: spin, axis: 'x', speed: 10.5, dir: gi % 2 === 0 ? -1 : 1 });
        }
      } else {
        // Enterprise / pasif blower kartı: altın şeritler ve hava üfleme halkası
        addBox(c, accentMat, [0.006, h * 0.34, 0.19], [0.0, y, zC], { rounded: 0.003, cast: false });
        addTorus(c, MATERIALS.metalDark, [Math.min(0.022, h * 0.33), 0.005, 5, 18], [0.001, y, zC - 0.085], {
          rot: [0, Math.PI / 2, 0],
        });
        addTorus(c, accentMat, [Math.min(0.026, h * 0.38), 0.003, 5, 18], [0.002, y, zC - 0.085], {
          rot: [0, Math.PI / 2, 0],
          cast: false,
        });
        addCylinder(c, MATERIALS.blackGloss, [Math.min(0.014, h * 0.22), Math.min(0.014, h * 0.22), 0.01], [0.004, y, zC - 0.085], {
          segments: 8,
          rot: [0, 0, Math.PI / 2],
        });
      }

      // GPU güç konektörü + kablo bağlantı noktası
      if (gi < 2) {
        addBox(c, MATERIALS.blackMatte, [0.018, 0.01, 0.028], [-0.018, y + h / 2 + 0.005, zC + 0.06], {
          rounded: 0.003,
          cast: false,
        });
        this.gpuCableAnchors.push({ yTop: y + h / 2 + 0.015, z: zC + 0.06, index: gi });
      }
    });

    // En alttaki kart için destek ayağı
    const lowest = layout[layout.length - 1];
    const lowestY = lowest.y;
    const lowestH = lowest.h;
    const bottomEdge = lowestY - lowestH / 2;
    if (bottomEdge - 0.131 > 0.006) {
      const supportH = bottomEdge - 0.131;
      addBox(c, MATERIALS.blackMatte, [0.026, r3(supportH), 0.024], [-0.012, r3(0.131 + supportH / 2), 0.152], {
        rounded: 0.004,
      });
    }
  }

  /* ================================================================ */
  /* Fanlar, kablolar, RGB ışık                                       */
  /* ================================================================ */

  buildFansAndCables(r) {
    const c = this.caseGroup;
    const fans = r.fans;
    const anyRgb = fans.some((f) => f.rgb);

    /* --- Ön fan yuvaları (3 adet) --- */
    const frontYs = [0.18, 0.3, 0.42];
    frontYs.forEach((y, index) => {
      const fan = fans[index] || null;
      const sizeMul = fan && fan.size === 140 ? 1.09 : 1.0;

      addBox(c, this.mats.interior, [0.112, 0.112, 0.008], [-0.008, y, 0.194], { rounded: 0.022, cast: false });
      addTorus(c, MATERIALS.metalDark, [r3(0.047 * sizeMul), 0.006, 5, 20], [-0.008, y, 0.202]);

      if (!fan) {
        // Boş fan yuvası: çerçeve + montaj kulakları
        addTorus(c, MATERIALS.metalMid, [0.04, 0.003, 4, 16], [-0.008, y, 0.201], { cast: false });
        addBox(c, MATERIALS.metalDark, [0.004, 0.09, 0.004], [-0.008, y, 0.2], { cast: false });
        addBox(c, MATERIALS.metalDark, [0.004, 0.004, 0.09], [-0.008, y, 0.2], { cast: false });
        return;
      }

      const ringMat = fan.rgb ? this.rgbPrimary : MATERIALS.metalMid;
      addTorus(c, ringMat, [r3(0.052 * sizeMul), 0.0038, 5, 24], [-0.008, y, 0.2065], { cast: false });

      const spin = addGroup(c, `front-fan-${index}`, -0.008, y, 0.201);
      addCylinder(spin, MATERIALS.blackGloss, [0.019, 0.019, 0.014], [0, 0, 0.002], { segments: 10, rot: [Math.PI / 2, 0, 0] });
      if (fan.rgb) {
        addCylinder(spin, this.rgbSoft, [0.007, 0.007, 0.004], [0, 0, 0.0105], { segments: 8, rot: [Math.PI / 2, 0, 0], cast: false });
      }
      const blades = new THREE.Mesh(
        getFanBladeGeometry({
          blades: 7,
          chord: r3(0.014 * sizeMul),
          length: r3(0.036 * sizeMul),
          thickness: 0.005,
          tilt: 0.55,
          offset: r3(0.012 * sizeMul),
        }),
        this.mats.fanBlade
      );
      blades.position.z = 0.004;
      blades.castShadow = false;
      spin.add(blades);
      this.fans.push({ object: spin, axis: 'z', speed: fan.rgb ? 6.5 : 5.6, dir: 1 });
    });

    /* --- Arka egzoz fanı (4. fan) --- */
    const rearFan = fans[3] || null;
    addTorus(c, MATERIALS.metalDark, [0.048, 0.007, 6, 20], [-0.005, 0.35, -0.235]);
    if (rearFan) {
      const ringMat = rearFan.rgb ? this.rgbPrimary : MATERIALS.metalMid;
      addTorus(c, ringMat, [0.05, 0.0035, 5, 22], [-0.005, 0.35, -0.2405], { cast: false });
      addCylinder(c, MATERIALS.blackGloss, [0.02, 0.02, 0.014], [-0.005, 0.35, -0.232], { segments: 10, rot: [Math.PI / 2, 0, 0] });
      const rearSpin = addGroup(c, 'rear-fan-spin', -0.005, 0.35, -0.236);
      addCylinder(rearSpin, MATERIALS.blackGloss, [0.018, 0.018, 0.012], [0, 0, 0.002], { segments: 10, rot: [Math.PI / 2, 0, 0] });
      const blades = new THREE.Mesh(
        getFanBladeGeometry({ blades: 7, chord: 0.013, length: 0.034, thickness: 0.0045, tilt: 0.55, offset: 0.012 }),
        this.mats.fanBlade
      );
      rearSpin.add(blades);
      this.fans.push({ object: rearSpin, axis: 'z', speed: 6.2, dir: -1 });
    }

    /* --- Ek fanlar (5. ve 6.) üst iç bölgede --- */
    for (let extra = 4; extra < Math.min(fans.length, 6); extra++) {
      const fan = fans[extra];
      const idx = extra - 4;
      const fx = -0.036;
      const fy = 0.452;
      const fz = 0.075 - idx * 0.14;
      addTorus(c, MATERIALS.metalDark, [0.04, 0.0055, 5, 20], [fx, fy, fz], { rot: [0, Math.PI / 2, 0] });
      addTorus(c, fan.rgb ? this.rgbPrimary : MATERIALS.metalMid, [0.045, 0.0035, 5, 22], [fx + 0.002, fy, fz], {
        rot: [0, Math.PI / 2, 0],
        cast: false,
      });
      addCylinder(c, MATERIALS.blackGloss, [0.016, 0.016, 0.012], [fx + 0.003, fy, fz], { segments: 8, rot: [0, 0, Math.PI / 2] });

      const spin = addGroup(c, `top-fan-${idx}`, fx + 0.0065, fy, fz);
      addCylinder(spin, MATERIALS.blackGloss, [0.015, 0.015, 0.01], [0.002, 0, 0], { segments: 8, rot: [0, 0, Math.PI / 2] });
      const blades = new THREE.Mesh(
        getFanBladeGeometry({ blades: 7, chord: 0.012, length: 0.03, thickness: 0.004, tilt: 0.5, offset: 0.012 }),
        this.mats.fanBlade
      );
      blades.rotation.y = Math.PI / 2;
      blades.castShadow = false;
      spin.add(blades);
      this.fans.push({ object: spin, axis: 'x', speed: 6.4, dir: 1 });
    }

    /* --- İç aydınlatma LED şeridi --- */
    if (anyRgb) {
      addBox(c, this.rgbSoft, [0.008, 0.008, 0.34], [0.076, 0.465, 0.01], { rounded: 0.003, cast: false });
    }

    /* --- Kablolar (montaj kaydına göre: bağlı olmayan kablo görünmez) --- */
    const asm = this.assembly;
    const hasPsu = Boolean(r.psu);
    const psuCables = asm ? asm.psu?.cables || { atx24: false, cpu8: false } : { atx24: hasPsu, cpu8: hasPsu };
    if (r.motherboard && hasPsu && psuCables.atx24) {
      // 24-pin ATX anakart güç kablosu
      addTube(
        c,
        this.mats.cable,
        [
          [-0.028, 0.131, 0.118],
          [-0.012, 0.172, 0.124],
          [-0.024, 0.226, 0.118],
          [-0.048, 0.272, 0.112],
          [-0.058, 0.315, 0.112],
        ],
        0.006,
        { segments: 18, radialSegments: 5 }
      );
    }
    if (r.motherboard && hasPsu && psuCables.cpu8) {
      // 8-pin CPU EPS güç kablosu (üstteki VRM başlığına)
      addTube(
        c,
        this.mats.cable,
        [
          [-0.03, 0.132, 0.02],
          [-0.062, 0.19, 0.0],
          [-0.085, 0.33, -0.02],
          [-0.08, 0.41, -0.02],
          [-0.068, 0.424, -0.018],
        ],
        0.0048,
        { segments: 18, radialSegments: 5 }
      );
    }

    this.gpuCableAnchors.forEach((anchor, idx) => {
      const entry = asm?.gpus?.[idx];
      const connected = asm ? Boolean(entry?.powerConnected) : hasPsu;
      if (!hasPsu || !connected) return;
      const xOff = idx * -0.012;
      addTube(
        c,
        this.mats.cable,
        [
          [-0.02 + xOff, 0.134, 0.1],
          [-0.006 + xOff, 0.16, 0.108],
          [-0.004 + xOff, Math.min(anchor.yTop - 0.03, 0.19), 0.1],
          [-0.014 + xOff, anchor.yTop, 0.094],
          [-0.018, anchor.yTop, anchor.z],
        ],
        0.0042,
        { segments: 16, radialSegments: 5 }
      );
    });

    // SATA veri + güç kabloları (bağlıysa)
    if (asm) {
      const storageEsp = storageLayout({ storage: r.storage.map((p) => p.id) });
      storageEsp.forEach((st, si) => {
        if (st.form !== 'sata' || st.bay >= SATA_BAY_Z.length) return;
        const state = asm.storage?.[si];
        if (!state) return;
        const z = SATA_BAY_Z[st.bay];
        if (state.dataConnected) {
          addTube(
            c,
            createStandard(st.part?.color || '#f59e0b', { roughness: 0.6, metalness: 0.15 }),
            [
              [0.086, 0.096, z],
              [0.07, 0.118, z + 0.02],
              [0.0, 0.14, 0.1],
              [-0.05, 0.166, 0.116],
              [-0.066, 0.172, 0.117],
            ],
            0.0032,
            { segments: 16, radialSegments: 5 }
          );
        }
        if (state.powerConnected) {
          addTube(
            c,
            this.mats.cable,
            [
              [0.086, 0.08, z],
              [0.1, 0.1, z - 0.012],
              [0.075, 0.13, 0.02],
              [0.055, 0.134, 0.03],
            ],
            0.0038,
            { segments: 14, radialSegments: 5 }
          );
        }
      });
    }

    // Soğutucu fan kablosu → anakart CPU_FAN başlığı
    const coolerCable = asm?.cooler ? Boolean(asm.cooler.fanCable) : Boolean(r.cooler);
    if (r.cooler && coolerCable) {
      const liquid = ['aio120', 'aio240', 'aio360', 'custom'].includes(r.cooler.style);
      const points = liquid
        ? [
            [-0.028, 0.304, -0.028],
            [-0.004, 0.288, 0.032],
            [-0.036, 0.298, 0.078],
            [-0.066, 0.326, 0.1],
          ]
        : [
            [0.012, 0.294, -0.028],
            [-0.014, 0.284, 0.036],
            [-0.044, 0.3, 0.082],
            [-0.066, 0.326, 0.1],
          ];
      addTube(c, createStandard(r.cooler.color || '#22d3ee', { roughness: 0.7, metalness: 0.1 }), points, 0.0032, {
        segments: 14,
        radialSegments: 5,
      });
    }

    // Kasa fan kabloları (anakart fan başlıklarına)
    const fanPositions = [
      [-0.008, 0.18, 0.19],
      [-0.008, 0.3, 0.19],
      [-0.008, 0.42, 0.19],
      [-0.005, 0.35, -0.228],
      [-0.03, 0.452, 0.075],
      [-0.03, 0.452, -0.065],
    ];
    if (asm) {
      (asm.fans || []).forEach((fa, fi) => {
        if (fa.cableConnected === false) return;
        const fp = fanPositions[fi];
        if (!fp || !fans[fi]) return;
        addTube(
          c,
          createStandard('#3d4756', { roughness: 0.8, metalness: 0.1 }),
          [
            [fp[0], fp[1], fp[2]],
            [fp[0] + 0.02, fp[1] - 0.03, fp[2] - 0.03],
            [-0.03, 0.31, 0.112],
            [-0.058, 0.306, 0.1],
          ],
          0.0022,
          { segments: 10, radialSegments: 4 }
        );
      });
    }

    /* --- Kasa içi RGB nokta ışığı --- */
    this.rgbLight = new THREE.PointLight(0x35d6ff, 0.7, 1.5, 2);
    this.rgbLight.position.set(0.105, 0.31, 0.02);
    c.add(this.rgbLight);
  }

  /* ================================================================ */
  /* Cam yan panel                                                    */
  /* ================================================================ */

  buildGlassPanel(pcCase) {
    const style = pcCase?.style || 'starter';
    this.panelPivot = addGroup(this.caseGroup, 'glass-panel-pivot', 0.116, 0, -0.226);
    const p = this.panelPivot;

    // Temperli cam
    addBox(p, MATERIALS.glassPC, [0.004, 0.405, 0.425], [0.004, 0.26, 0.224], { cast: false, receive: false });

    // İnce metal çerçeve
    addBox(p, this.mats.case, [0.016, 0.022, 0.451], [0.006, 0.4675, 0.2255], { rounded: 0.004 });
    addBox(p, this.mats.case, [0.016, 0.022, 0.451], [0.006, 0.0525, 0.2255], { rounded: 0.004 });
    addBox(p, this.mats.case, [0.016, 0.438, 0.02], [0.006, 0.26, 0.441], { rounded: 0.004 });
    addBox(p, this.mats.case, [0.016, 0.438, 0.018], [0.006, 0.26, 0.009], { rounded: 0.004 });

    // Tutma kolu (kasa stilinin vurgu rengiyle)
    addBox(p, MATERIALS.metalLight, [0.02, 0.11, 0.012], [0.017, 0.3, 0.444], { rounded: 0.004 });
    addBox(p, style === 'gaming' ? this.mats.accent : this.mats.accent, [0.026, 0.032, 0.016], [0.019, 0.332, 0.444], {
      rounded: 0.005,
    });

    // Hafif cam parlaması
    addPlane(p, this.mats.glare, [0.055, 0.33], [0.0067, 0.26, 0.27], {
      rot: [0, Math.PI / 2, 0.38],
      cast: false,
      receive: false,
    });
    addPlane(p, this.mats.glare, [0.022, 0.25], [0.0067, 0.25, 0.35], {
      rot: [0, Math.PI / 2, 0.38],
      cast: false,
      receive: false,
    });
  }

  /* ================================================================ */
  /* Etiketler (PSU, SSD)                                             */
  /* ================================================================ */

  buildStickers(r) {
    const c = this.caseGroup;
    const addSticker = (texture, size, position, rot) => {
      return addPlane(c, getStickerMaterial(texture), size, position, { rot, cast: false, receive: false });
    };

    if (r.psu) {
      const tex = getTagTexture(r.psu.name, `${r.psu.rating} · ${r.psu.efficiency * 100}% verim`, r.psu.color);
      addSticker(tex, [0.1, 0.05], [0.0795, 0.087, 0.02], [0, Math.PI / 2, 0]);
    } else {
      const tex = getTagTexture('PSU YOK', 'Güç kaynağı takılı değil', '#ff6b6b');
      addSticker(tex, [0.1, 0.05], [0.0795, 0.087, 0.02], [0, Math.PI / 2, 0]);
    }

    for (const anchor of this.ssdAnchors) {
      const part = anchor.part;
      const tex = getTagTexture(part.shortName, `${part.interface} · ${part.readMBs} MB/s`, part.color);
      const size = anchor.form === 'm2' ? [0.046, 0.018] : [0.058, 0.029];
      addSticker(tex, size, [anchor.x, anchor.y, anchor.z], [0, Math.PI / 2, 0]);
    }
  }

  /* ================================================================ */
  /* Güç, yük ve animasyon                                            */
  /* ================================================================ */

  setPower(on) {
    this.running = Boolean(on);
    this._applyPowerVisuals(false);
    if (this.running) this.update(0, this.elapsed);
  }

  /** 0..1 arası yük: eğitim/benchmark sırasında fan devrini ve parlaklığı artırır. */
  setLoad(load) {
    this.load = Math.min(1, Math.max(0, Number(load) || 0));
  }

  _applyPowerVisuals(forceHue = false) {
    if (!this.rgbLight) return;
    if (!this.running) {
      this.rgbLight.intensity = 0;
      this.rgbPrimary.emissiveIntensity = 0;
      this.rgbSecondary.emissiveIntensity = 0;
      this.rgbSoft.emissiveIntensity = 0;
      this.mats.coolant.emissiveIntensity = 0.15;
      return;
    }
    this.mats.coolant.emissiveIntensity = 1.5;
    if (forceHue) {
      const pulse = 0.96 + this.load * 0.1;
      applyEmissiveHue(this.rgbPrimary, 0.56, 1.9 * pulse);
      applyEmissiveHue(this.rgbSecondary, 0.08, 1.75 * pulse);
      applyEmissiveHue(this.rgbSoft, 0.56, 0.95 * pulse);
      this.rgbLight.color.setHSL(0.56, 0.85, 0.6);
      this.rgbLight.intensity = (0.7 + this.load * 0.5) * pulse;
    }
  }

  update(dt, elapsed) {
    this.elapsed = elapsed;

    // Yan panel yumuşak açılma / kapanma
    this.panelAngle = THREE.MathUtils.damp(this.panelAngle, this.panelTarget, 8.5, dt);
    if (Math.abs(this.panelAngle - this.panelTarget) < 0.0008) this.panelAngle = this.panelTarget;
    if (this.panelPivot) this.panelPivot.rotation.y = this.panelAngle;

    if (!this.running) {
      if (this.rgbLight) this.rgbLight.intensity = 0;
      return;
    }

    // Fanlar (yük arttıkça hızlanır)
    const speedMul = 1 + this.load * 1.8;
    for (const fan of this.fans) {
      const step = fan.speed * speedMul * fan.dir * dt;
      if (fan.axis === 'x') fan.object.rotation.x += step;
      else if (fan.axis === 'z') fan.object.rotation.z += step;
      else fan.object.rotation.y += step;
    }

    // RGB döngüsü: camgöbeği → mavi → mor → pembe; ikincil sıcak turuncu/kehribar
    const pulse = 0.94 + 0.06 * Math.sin(elapsed * 2.4) + this.load * 0.08;
    const cycle = 0.5 - 0.5 * Math.cos(elapsed * 0.22);
    const huePrimary = 0.51 + cycle * 0.36;
    const hueSecondary = 0.075 + cycle * 0.035 + Math.sin(elapsed * 0.3) * 0.008;

    applyEmissiveHue(this.rgbPrimary, huePrimary, (1.7 + this.load * 0.35) * pulse);
    applyEmissiveHue(this.rgbSecondary, hueSecondary, (1.55 + this.load * 0.3) * pulse);
    applyEmissiveHue(this.rgbSoft, huePrimary, (0.85 + this.load * 0.25) * pulse);

    if (this.rgbLight) {
      this.rgbLight.color.setHSL(huePrimary, 0.85, 0.6);
      this.rgbLight.intensity = (0.6 + this.load * 0.55) * pulse;
    }
  }

  /* ================================================================ */
  /* Etkileşim / inceleme API'si                                      */
  /* ================================================================ */

  get isPanelOpen() {
    return this.panelOpen;
  }

  setPanelOpen(open) {
    this.panelOpen = Boolean(open);
    this.panelTarget = this.panelOpen ? this.panelOpenAngle : 0;
    return this.panelOpen;
  }

  togglePanel() {
    return this.setPanelOpen(!this.panelOpen);
  }

  /**
   * Assembly Mode kapağı açarken/kapatırken tüm kasayı yeniden inşa etmeden
   * sadece cam panelin menteşe animasyonunu yönetir.
   * @param {'closed'|'open'|'removed'} cover
   */
  applyCoverState(cover) {
    if (this.pcData?.assembly) this.pcData.assembly.cover = cover;
    this.panelOpen = cover === 'open' || cover === 'removed';
    this.panelRemoved = cover === 'removed';
    this.panelTarget = this.panelOpen ? this.panelOpenAngle : 0;
    if (this.panelPivot) {
      this.panelPivot.visible = !this.panelRemoved;
      if (!this.panelRemoved && this.panelAngle < 0.02 && cover === 'removed') {
        this.panelAngle = this.panelOpenAngle;
      }
    }
  }

  /** İnceleme kamerası için dünya koordinatlarında poz ve bakış hedefi. */
  getInspectPose() {
    const base = this.group.position;
    const s = this.caseScale || 1;
    const theta = this.group.rotation.y;

    // Cam yüzeyin dünya normali (yerel +X)
    const nx = Math.cos(theta);
    const nz = -Math.sin(theta);
    // Kameranın sağ vektörü (kamera ileri = -n)
    const rx = nz;
    const rz = -nx;

    return {
      position: new THREE.Vector3(
        base.x + nx * 1.65 * s + rx * 0.44 * s,
        base.y + 0.56 * s,
        base.z + nz * 1.65 * s + rz * 0.44 * s
      ),
      target: new THREE.Vector3(
        base.x + nx * 0.03 * s + rx * 0.2 * s,
        base.y + 0.28 * s,
        base.z + nz * 0.03 * s + rz * 0.2 * s
      ),
      fov: 38,
    };
  }

  /** PC üzerinde yüzen etkileşim işaretçisinin dünya konumu. */
  getFocusPoint(target = new THREE.Vector3()) {
    const base = this.group.position;
    const s = this.caseScale || 1;
    return target.set(base.x, base.y + 0.7 * s, base.z);
  }
}

function applyEmissiveHue(material, hue, intensity) {
  material.color.setHSL(hue, 0.7, 0.1);
  material.emissive.setHSL(hue, 0.95, 0.5);
  material.emissiveIntensity = intensity;
}
