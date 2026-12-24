import * as THREE from 'three';
import {
  addBox,
  addCylinder,
  addGroup,
  addInstancedBoxes,
  addPlane,
  addSphere,
} from '../assets/BuildUtils.js';
import { MATERIALS, createStandard } from '../assets/Materials.js';
import { batchStaticMeshes } from '../assets/StaticBatcher.js';
import { getOpenSignTexture } from '../assets/Textures.js';
import { ROOM } from './Layout.js';

/**
 * Dükkân kabuğu: zemin, duvar, vitrin, tavan ve yapısal çarpışmalar.
 * Mobilya ve dekorasyon Furniture.js içinde üretilir.
 */
export class Shop {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.group = addGroup(scene, 'shop-structure');

    this.buildFloor();
    this.buildWalls();
    this.buildStorefront();
    this.buildCeiling();
    this.buildPendants();
    this.buildBackWall();
    this.buildColliders();

    // Statik yapı parçalarını malzemeye göre birleştir (draw-call optimizasyonu)
    batchStaticMeshes(this.group);
  }

  buildFloor() {
    // Ana ahşap zemin
    addPlane(
      this.group,
      MATERIALS.floor,
      [ROOM.halfW * 2, ROOM.halfD * 2],
      [0, 0, 0],
      { rot: [-Math.PI / 2, 0, 0], cast: false, receive: true, name: 'shop-floor' }
    );

    // Dükkânın dışarıdan görünen kaidesi (zeminin altında kalır)
    addBox(
      this.group,
      MATERIALS.facade,
      [14.4, 0.5, 11.4],
      [0, -0.27, 0],
      { rounded: 0.02, cast: false, receive: false }
    );
  }

  buildWalls() {
    const h = ROOM.height;

    // Arka duvar (koyu lacivert akustik panel hissi)
    addBox(this.group, MATERIALS.wallAccent, [14.6, h, 0.3], [0, h / 2, -5.65]);

    // Yan duvarlar (sıcak krem sıva)
    addBox(this.group, MATERIALS.wallLight, [0.3, h, 11.3], [-7.15, h / 2, 0]);
    addBox(this.group, MATERIALS.wallLight, [0.3, h, 11.3], [7.15, h / 2, 0]);

    // Çalışma masası arkasındaki ahşap lamel panel
    addBox(this.group, MATERIALS.wallTrim, [4.36, 3.64, 0.018], [1.52, 1.94, -5.486], { cast: false });
    const slatItems = [];
    for (let i = 0; i < 38; i++) {
      slatItems.push({
        pos: [-0.61 + i * 0.115, 1.94, -5.47],
        scale: [0.056, 3.62, 0.035],
      });
    }
    addInstancedBoxes(this.group, MATERIALS.slatWood, slatItems, {
      name: 'back-wall-slats',
      cast: false,
      receive: true,
    });

    // Süpürgelikler
    addBox(this.group, MATERIALS.wallTrim, [13.92, 0.14, 0.045], [0, 0.07, -5.478], { cast: false });
    addBox(this.group, MATERIALS.wallTrim, [0.045, 0.14, 10.92], [-6.978, 0.07, 0], { cast: false });
    addBox(this.group, MATERIALS.wallTrim, [0.045, 0.14, 10.92], [6.978, 0.07, 0], { cast: false });

    // Yan duvarlarda ince koyu renkli wainscot bandı (modern vurgu)
    addBox(this.group, MATERIALS.wallTrim, [0.03, 0.76, 10.9], [-6.985, 1.02, 0], { cast: false });
    addBox(this.group, MATERIALS.wallTrim, [0.03, 0.76, 10.9], [6.985, 1.02, 0], { cast: false });

    // Yan duvarların üst kısmında ahşap çıta detayı
    addBox(this.group, MATERIALS.slatWood, [0.035, 0.09, 10.9], [-6.975, 2.84, 0], { cast: false });
    addBox(this.group, MATERIALS.slatWood, [0.035, 0.09, 10.9], [6.975, 2.84, 0], { cast: false });
  }

  buildStorefront() {
    const z = 5.65;

    // Üst lento, alt denizlik duvarı ve kapı üstü kiriş
    addBox(this.group, MATERIALS.facade, [14.6, 0.45, 0.3], [0, 3.575, z], { rounded: 0.01 });
    addBox(this.group, MATERIALS.facade, [14.6, 0.45, 0.3], [0, 0.225, z], { rounded: 0.01 });
    addBox(this.group, MATERIALS.facade, [2.16, 0.30, 0.3], [0, 3.20, z]);

    // İç denizlik (ahşap görünümlü)
    addBox(this.group, MATERIALS.sill, [14.0, 0.05, 0.16], [0, 0.4725, 5.46], { rounded: 0.012, cast: false });

    // Kapı yanı kolonlar
    addBox(this.group, MATERIALS.facade, [0.18, 2.9, 0.28], [-1.06, 1.9, 5.64]);
    addBox(this.group, MATERIALS.facade, [0.18, 2.9, 0.28], [1.06, 1.9, 5.64]);

    // Büyük vitrin camları
    const glassH = 2.81;
    const glassY = 0.5 + glassH / 2;
    const panes = [
      { x: -5.55, w: 2.86 },
      { x: -2.57, w: 2.82 },
      { x: 2.57, w: 2.82 },
      { x: 5.55, w: 2.86 },
    ];
    for (const pane of panes) {
      addBox(
        this.group,
        MATERIALS.glassStorefront,
        [pane.w, glassH, 0.02],
        [pane.x, glassY, 5.64],
        { cast: false, receive: false }
      );
    }

    // Düşey kayıtlar (mullion)
    addBox(this.group, MATERIALS.windowFrame, [0.085, 2.9, 0.14], [-4.05, 1.9, 5.62]);
    addBox(this.group, MATERIALS.windowFrame, [0.085, 2.9, 0.14], [4.05, 1.9, 5.62]);

    // Yatay kayıtlar
    addBox(this.group, MATERIALS.windowFrame, [14.0, 0.05, 0.13], [0, 0.475, 5.61]);
    addBox(this.group, MATERIALS.windowFrame, [14.0, 0.07, 0.13], [0, 3.33, 5.61]);
    addBox(this.group, MATERIALS.windowFrame, [13.96, 0.055, 0.10], [0, 2.78, 5.62]);

    // Çift kanatlı cam giriş kapısı
    for (const s of [-1, 1]) {
      const leafX = s * 0.496;
      // Kasa profilleri
      addBox(this.group, MATERIALS.windowFrame, [0.06, 2.97, 0.055], [s * 0.925, 1.545, 5.655]);
      addBox(this.group, MATERIALS.windowFrame, [0.07, 2.97, 0.055], [s * 0.062, 1.545, 5.655]);
      addBox(this.group, MATERIALS.windowFrame, [0.80, 0.10, 0.055], [leafX, 2.98, 5.655]);
      addBox(this.group, MATERIALS.windowFrame, [0.80, 0.10, 0.055], [leafX, 0.11, 5.655]);
      // Kapı camı
      addBox(
        this.group,
        MATERIALS.glassStorefront,
        [0.82, 2.78, 0.018],
        [leafX, 1.545, 5.658],
        { cast: false, receive: false }
      );
      // Kolu (iç taraftan)
      addCylinder(this.group, MATERIALS.metalLight, [0.017, 0.017, 0.52], [s * 0.16, 1.35, 5.575], { segments: 10 });
      addCylinder(this.group, MATERIALS.metalLight, [0.011, 0.011, 0.085], [s * 0.16, 1.16, 5.61], {
        segments: 8,
        rot: [Math.PI / 2, 0, 0],
      });
      addCylinder(this.group, MATERIALS.metalLight, [0.011, 0.011, 0.085], [s * 0.16, 1.54, 5.61], {
        segments: 8,
        rot: [Math.PI / 2, 0, 0],
      });
    }

    // Kapı üzerindeki "AÇIK" tabelası (içeri bakar)
    const openSignMat = new THREE.MeshBasicMaterial({
      map: getOpenSignTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    addPlane(this.group, openSignMat, [0.46, 0.46], [0.5, 2.38, 5.622], {
      rot: [0, Math.PI, 0],
      cast: false,
      receive: false,
      name: 'open-sign',
    });

    // Vitrin üzerindeki dükkân yazısı (içeriden okunur)
    addPlane(this.group, MATERIALS.frontDecal, [2.65, 0.414], [2.57, 2.3, 5.62], {
      rot: [0, Math.PI, 0],
      cast: false,
      receive: false,
      name: 'window-decal',
    });
  }

  buildCeiling() {
    // Tavan plakası (güneş ışığının içeri girebilmesi için gölge düşürmez)
    addBox(this.group, MATERIALS.ceiling, [14.4, 0.18, 11.4], [0, 3.89, 0], { cast: false, receive: false });

    // Çelik/ahşap karma görünümlü kirişler
    const beamXs = [-5.2, -2.6, 0, 2.6, 5.2];
    beamXs.forEach((x, index) => {
      addBox(this.group, MATERIALS.beam, [0.16, 0.20, 10.95], [x, 3.70, 0], {
        rounded: 0.012,
        cast: index !== 0 && index !== 4,
      });
    });
    addBox(this.group, MATERIALS.beam, [13.9, 0.13, 0.13], [0, 3.725, -2.2], { rounded: 0.01, cast: false });
    addBox(this.group, MATERIALS.beam, [13.9, 0.13, 0.13], [0, 3.725, 2.2], { rounded: 0.01, cast: false });

    // Aydınlık tavan panelleri (sanki yukarıdan ışık gelen aydınlık boşluklar)
    for (const x of [-1.3, 1.3]) {
      for (const z of [-3.4, -0.4, 2.6]) {
        addBox(this.group, MATERIALS.skylight, [2.16, 0.035, 2.55], [x, 3.795, z], {
          cast: false,
          receive: false,
        });
        addBox(this.group, MATERIALS.windowFrame, [2.18, 0.035, 0.07], [x, 3.782, z], { cast: false, receive: false });
        addBox(this.group, MATERIALS.windowFrame, [0.07, 0.035, 2.56], [x, 3.782, z], { cast: false, receive: false });
      }
    }
  }

  buildPendants() {
    const shadeMat = createStandard(0x1a212b, {
      roughness: 0.42,
      metalness: 0.6,
      side: THREE.DoubleSide,
    });

    // Çalışma masasının üzerinde üç sarkıt lamba
    const xs = [0.55, 1.55, 2.55];
    const z = -3.95;
    for (const x of xs) {
      addCylinder(this.group, MATERIALS.blackMatte, [0.007, 0.007, 0.34], [x, 3.62, z], { segments: 6, cast: false });
      addCylinder(this.group, MATERIALS.blackMatte, [0.045, 0.045, 0.045], [x, 3.445, z], { segments: 10 });
      addCylinder(this.group, shadeMat, [0.045, 0.165, 0.17], [x, 3.34, z], { segments: 14, open: true });
      addCylinder(this.group, MATERIALS.pendantGlow, [0.135, 0.135, 0.014], [x, 3.302, z], {
        segments: 14,
        cast: false,
      });
      addSphere(this.group, MATERIALS.pendantGlow, 0.045, [x, 3.265, z], { detail: 1, cast: false });
    }
  }

  buildBackWall() {
    // Arka duvardaki aydınlatmalı ana tabela
    addBox(this.group, MATERIALS.blackMatte, [3.06, 0.8, 0.06], [1.55, 3.10, -5.43], { rounded: 0.025 });
    addPlane(this.group, MATERIALS.sign, [2.96, 0.74], [1.55, 3.10, -5.397], {
      cast: false,
      receive: false,
      name: 'main-sign',
    });

    // Alet panosu (pegboard) arka planı
    addBox(this.group, MATERIALS.pegboard, [3.2, 1.16, 0.04], [1.55, 1.84, -5.41], {
      rounded: 0.01,
      cast: false,
    });
    // Ahşap çerçeve
    addBox(this.group, MATERIALS.woodDark, [3.32, 0.065, 0.065], [1.55, 2.445, -5.405], { rounded: 0.01 });
    addBox(this.group, MATERIALS.woodDark, [3.32, 0.065, 0.065], [1.55, 1.235, -5.405], { rounded: 0.01 });
    addBox(this.group, MATERIALS.woodDark, [0.065, 1.16, 0.065], [-1.645, 1.84, -5.405], { rounded: 0.01 });
    addBox(this.group, MATERIALS.woodDark, [0.065, 1.16, 0.065], [4.745, 1.84, -5.405], { rounded: 0.01 });
    addBox(this.group, MATERIALS.woodDark, [0.10, 0.14, 0.05], [1.55, 2.545, -5.45], { rounded: 0.01, cast: false });

    // Tezgâh üstü aydınlatma şeridi
    addBox(this.group, MATERIALS.ledWarm, [3.08, 0.022, 0.028], [1.55, 2.385, -5.375], {
      rounded: 0.006,
      cast: false,
    });
  }

  buildColliders() {
    const p = this.physics;
    const h = ROOM.height;
    const t = ROOM.wallThickness;

    p.addStaticBox({ size: [14.6, 0.5, 11.6], position: [0, -0.25, 0], name: 'floor', friction: 0.9 });
    p.addStaticBox({ size: [14.6, 0.3, 11.6], position: [0, h + 0.15, 0], name: 'ceiling' });

    p.addStaticBox({ size: [14.6, h, t], position: [0, h / 2, -(ROOM.halfD + t / 2)], name: 'back-wall' });
    p.addStaticBox({ size: [t, h, 11.3], position: [-(ROOM.halfW + t / 2), h / 2, 0], name: 'left-wall' });
    p.addStaticBox({ size: [t, h, 11.3], position: [ROOM.halfW + t / 2, h / 2, 0], name: 'right-wall' });
    p.addStaticBox({ size: [14.6, h, t], position: [0, h / 2, ROOM.halfD + t / 2], name: 'storefront' });
  }
}
