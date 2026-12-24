import * as THREE from 'three';
import {
  addBox,
  addCylinder,
  addGroup,
  addInstancedBoxes,
  addSphere,
  addTorus,
  addTube,
  createRng,
} from '../assets/BuildUtils.js';
import { MATERIALS, createGlow, createStandard } from '../assets/Materials.js';
import { batchStaticMeshes } from '../assets/StaticBatcher.js';
import { getAsphaltTexture, getBuildingTexture, getSidewalkTexture } from '../assets/Textures.js';

/**
 * Dış dünya, gökyüzü, ışıklar ve atmosferik parçacıklar.
 * İç mekân aydınlatması az sayıda gölge + dolgu ışığıyla dengelenir.
 */
export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.group = addGroup(scene, 'environment');
    this.dust = null;
    this.dustData = null;

    this.buildSkyAndFog();
    this.buildLights();
    this.buildStreet();
    this.buildBuildings();
    this.buildDust();

    // Dış mekândaki tüm statik parçaları birleştir (gökyüzü shader'ı atlanır)
    batchStaticMeshes(this.group);
  }

  /* ---------------------------------------------------------------- */
  /* Gökyüzü ve sis                                                   */
  /* ---------------------------------------------------------------- */

  buildSkyAndFog() {
    this.scene.fog = new THREE.Fog(0xd4e2ef, 26, 92);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x3c86d6) },
        midColor: { value: new THREE.Color(0x8dc6ef) },
        horizonColor: { value: new THREE.Color(0xffe2c2) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, 6.0, 0.0)).y;
          vec3 color = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          color = mix(color, topColor, smoothstep(0.2, 0.85, h));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), skyMat);
    sky.name = 'sky-dome';
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.group.add(sky);
    this.sky = sky;
  }

  /* ---------------------------------------------------------------- */
  /* Işıklar                                                          */
  /* ---------------------------------------------------------------- */

  buildLights() {
    const scene = this.scene;

    // Genel ortam ışığı (gökyüzü soğuk, zemin sıcak yansıma)
    this.hemi = new THREE.HemisphereLight(0xd8e9ff, 0x6d5a49, 1.02);
    scene.add(this.hemi);

    // Güneş: aydınlık çatı panellerinden içeri süzülen ana yönlü ışık
    this.sun = new THREE.DirectionalLight(0xfff0da, 2.75);
    this.sun.position.set(7.5, 12.0, 9.5);
    this.sun.target.position.set(0.5, 0.0, -2.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -10;
    this.sun.shadow.camera.right = 10;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 40;
    this.sun.shadow.bias = -0.00045;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3.0;
    scene.add(this.sun, this.sun.target);

    // Çalışma masası ana spotu (gölge düşürür)
    this.workSpot = new THREE.SpotLight(0xffe0b8, 26, 9, 0.78, 0.8, 1.7);
    this.workSpot.position.set(1.55, 3.16, -3.95);
    this.workSpot.target.position.set(1.55, 0.9, -4.45);
    this.workSpot.castShadow = true;
    this.workSpot.shadow.mapSize.set(1024, 1024);
    this.workSpot.shadow.camera.near = 0.4;
    this.workSpot.shadow.camera.far = 9;
    this.workSpot.shadow.bias = -0.0006;
    this.workSpot.shadow.normalBias = 0.02;
    this.workSpot.shadow.radius = 2.5;
    scene.add(this.workSpot, this.workSpot.target);

    // Vitrin spotu
    this.showcaseSpot = new THREE.SpotLight(0xffd4aa, 17, 8.5, 0.82, 0.9, 1.8);
    this.showcaseSpot.position.set(5.15, 3.26, -3.55);
    this.showcaseSpot.target.position.set(5.2, 1.1, -5.1);
    scene.add(this.showcaseSpot, this.showcaseSpot.target);

    // Not: Performans için toplam ışık sayısı 6'da tutulur (hemi + güneş + 2 spot + lambader + PC RGB).
    // Vitrin ve raf aydınlatması ağırlıklı olarak emissive LED şeritleri ve güneş/hemi ile sağlanır.

    // Lambader sıcak ışığı
    this.lampLight = new THREE.PointLight(0xffb26b, 5.2, 4.5, 2.0);
    this.lampLight.position.set(-6.02, 1.62, 1.12);
    scene.add(this.lampLight);
  }

  /* ---------------------------------------------------------------- */
  /* Sokak                                                            */
  /* ---------------------------------------------------------------- */

  registerOutsideTextureRepeat(material, repeat) {
    if (!material.map) return;
    material.map.repeat.set(repeat[0], repeat[1]);
    material.map.needsUpdate = true;
  }

  buildStreet() {
    const g = this.group;

    // Arka plan zemini (ufka kadar uzanan şehir zemini)
    addBox(g, createStandard(0x4b5559, { roughness: 0.96, flatShading: false }), [140, 0.12, 90], [0, -0.12, 58], {
      cast: false,
      receive: false,
    });

    // Dükkân önü kaldırım
    addBox(g, MATERIALS.sidewalk, [46, 0.12, 3.1], [0, -0.1, 7.05], { cast: false, receive: true });
    // Bordür
    addBox(g, MATERIALS.curb, [46, 0.16, 0.2], [0, -0.1, 8.68], { cast: false, receive: true });
    // Yol
    addBox(g, MATERIALS.asphalt, [46, 0.06, 6.0], [0, -0.15, 11.8], { cast: false, receive: true });
    // Karşı kaldırım
    addBox(g, MATERIALS.sidewalk, [46, 0.12, 2.85], [0, -0.1, 16.25], { cast: false, receive: true });

    // Yol çizgileri (InstancedMesh)
    const dashItems = [];
    for (let i = -7; i <= 7; i++) {
      dashItems.push({ pos: [i * 3.4, -0.111, 11.8], scale: [1.7, 0.012, 0.11] });
    }
    addInstancedBoxes(g, MATERIALS.roadLine, dashItems, { cast: false, receive: false, name: 'road-dashes' });

    // Yaya geçidi (sağ tarafta, dükkân penceresinden görünür)
    const zebraItems = [];
    for (let i = 0; i < 6; i++) {
      zebraItems.push({ pos: [10.6, -0.111, 9.25 + i * 1.0], scale: [2.3, 0.012, 0.52] });
    }
    addInstancedBoxes(g, MATERIALS.roadLine, zebraItems, { cast: false, receive: false, name: 'zebra-crossing' });

    // Park etmiş araç
    this.buildCar(5.1, -0.12, 10.4, 0);

    // Ağaçlar
    this.buildTree(-4.7, 7.05, 1.0, 1);
    this.buildTree(4.7, 7.1, 0.92, 2);
    this.buildTree(-11.0, 7.05, 1.08, 3);
    this.buildTree(12.2, 7.05, 1.0, 4);

    // Sokak lambaları
    this.buildStreetLamp(-2.2, 8.28);
    this.buildStreetLamp(7.6, 8.28);
  }

  buildCar(x, y, z, rotY = 0) {
    const car = addGroup(this.group, 'parked-car', x, y, z, [0, rotY, 0]);
    const paint = createStandard(0x3a8fa8, { roughness: 0.42, metalness: 0.35 });
    const darkTrim = createStandard(0x161b22, { roughness: 0.6, metalness: 0.2 });
    const windowMat = createStandard(0x0d1c2a, { roughness: 0.15, metalness: 0.4 });
    const wheelMat = MATERIALS.rubber;
    const hubMat = MATERIALS.metalLight;

    // Tekerlekler
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-0.77, 0.77]) {
        addCylinder(car, wheelMat, [0.31, 0.31, 0.22], [wx, 0.31, wz], { segments: 14, rot: [Math.PI / 2, 0, 0] });
        addCylinder(car, hubMat, [0.16, 0.16, 0.235], [wx, 0.31, wz], { segments: 10, rot: [Math.PI / 2, 0, 0] });
      }
    }

    // Gövde
    addBox(car, paint, [3.3, 0.5, 1.5], [0, 0.6, 0], { rounded: 0.14, segments: 3 });
    addBox(car, darkTrim, [3.38, 0.16, 1.54], [0, 0.4, 0], { rounded: 0.06, segments: 2 });
    // Kabin
    addBox(car, paint, [1.9, 0.5, 1.36], [-0.18, 1.06, 0], { rounded: 0.16, segments: 3 });
    // Pencereler
    addBox(car, windowMat, [1.58, 0.34, 1.38], [-0.16, 1.08, 0], { rounded: 0.08, segments: 2, cast: false });
    addBox(car, paint, [0.11, 0.36, 1.39], [-0.18, 1.08, 0], { cast: false });
    // Tamponlar
    addBox(car, darkTrim, [0.2, 0.2, 1.54], [1.6, 0.48, 0], { rounded: 0.06 });
    addBox(car, darkTrim, [0.2, 0.2, 1.54], [-1.6, 0.48, 0], { rounded: 0.06 });
    // Farlar / stoplar
    addBox(car, MATERIALS.emissiveWarm, [0.05, 0.13, 0.28], [1.66, 0.68, 0.46], { rounded: 0.03, cast: false });
    addBox(car, MATERIALS.emissiveWarm, [0.05, 0.13, 0.28], [1.66, 0.68, -0.46], { rounded: 0.03, cast: false });
    addBox(car, createGlow(0x330909, 0xff4030, 1.4), [0.05, 0.12, 0.26], [-1.66, 0.68, 0.46], { rounded: 0.03, cast: false });
    addBox(car, createGlow(0x330909, 0xff4030, 1.4), [0.05, 0.12, 0.26], [-1.66, 0.68, -0.46], { rounded: 0.03, cast: false });
    // Aynalar
    addBox(car, darkTrim, [0.16, 0.09, 0.1], [0.62, 1.0, 0.78], { rounded: 0.03 });
    addBox(car, darkTrim, [0.16, 0.09, 0.1], [0.62, 1.0, -0.78], { rounded: 0.03 });
    return car;
  }

  buildTree(x, z, scale = 1, seed = 1) {
    const rng = createRng(seed * 97 + 11);
    const g = addGroup(this.group, 'street-tree', x, -0.04, z);
    // Ağaç dibi ızgarası / saksı
    addBox(g, createStandard(0x343c45, { roughness: 0.85 }), [1.05, 0.1, 1.05], [0, 0.05, 0], { rounded: 0.04 });
    addBox(g, MATERIALS.soil, [0.82, 0.04, 0.82], [0, 0.105, 0], { cast: false });
    // Gövde
    addCylinder(g, MATERIALS.treeTrunk, [0.11, 0.16, 2.5], [0, 1.3, 0], { segments: 7 });
    // Dallar
    addCylinder(g, MATERIALS.treeTrunk, [0.05, 0.07, 0.9], [0.32, 2.25, 0.12], { segments: 6, rot: [0.2, 0, -0.75] });
    addCylinder(g, MATERIALS.treeTrunk, [0.045, 0.06, 0.85], [-0.3, 2.4, -0.08], { segments: 6, rot: [-0.15, 0, 0.72] });
    // Yaprak kümeleri
    const leafMats = [MATERIALS.treeLeafA, MATERIALS.treeLeafB, MATERIALS.treeLeafC];
    const blobs = [
      [0.0, 3.2, 0.0, 0.82],
      [0.52, 2.92, 0.14, 0.6],
      [-0.52, 2.96, -0.1, 0.62],
      [0.12, 3.52, -0.32, 0.58],
      [-0.22, 3.48, 0.36, 0.55],
      [0.05, 2.78, 0.42, 0.5],
    ];
    blobs.forEach((b, i) => {
      addSphere(g, leafMats[i % leafMats.length], b[3], [b[0], b[1], b[2]], {
        detail: 1,
        scale: [1.0 + rng() * 0.18, 0.86 + rng() * 0.14, 1.0 + rng() * 0.16],
        rot: [rng() * 2, rng() * 3, rng() * 1.5],
      });
    });
    g.scale.setScalar(scale);
    return g;
  }

  buildStreetLamp(x, z) {
    const g = addGroup(this.group, 'street-lamp', x, -0.04, z);
    const metal = createStandard(0x222a33, { roughness: 0.5, metalness: 0.6 });
    addCylinder(g, metal, [0.16, 0.2, 0.14], [0, 0.07, 0], { segments: 10 });
    addCylinder(g, metal, [0.055, 0.085, 4.5], [0, 2.32, 0], { segments: 8 });
    // Yola uzanan kol
    addBox(g, metal, [0.07, 0.07, 1.0], [0, 4.55, 0.46], { rounded: 0.02, rot: [0.12, 0, 0] });
    addBox(g, metal, [0.3, 0.1, 0.48], [0, 4.48, 0.9], { rounded: 0.035 });
    addBox(g, MATERIALS.pendantGlow, [0.22, 0.035, 0.36], [0, 4.415, 0.9], { rounded: 0.012, cast: false });
    return g;
  }

  /* ---------------------------------------------------------------- */
  /* Karşıdaki binalar                                                */
  /* ---------------------------------------------------------------- */

  buildBuildings() {
    const data = [
      { x: -28.5, z: 22.5, w: 8.5, h: 9.5, d: 6, v: 1 },
      { x: -19.2, z: 21.8, w: 9, h: 11.5, d: 6, v: 0 },
      { x: -10.6, z: 22.8, w: 8, h: 8.6, d: 6.5, v: 1 },
      { x: -2.4, z: 22.0, w: 7.2, h: 14.2, d: 7, v: 2 },
      { x: 6.0, z: 21.6, w: 7.6, h: 10.4, d: 6, v: 0 },
      { x: 14.6, z: 22.4, w: 8.6, h: 12.4, d: 6.5, v: 1 },
      { x: 23.4, z: 21.6, w: 8, h: 9.0, d: 6, v: 2 },
    ];

    const awningMats = [
      createStandard(0xe17c3f, { roughness: 0.8 }),
      createStandard(0x2e9bb8, { roughness: 0.8 }),
      createStandard(0xd8c9a8, { roughness: 0.85 }),
    ];
    const roofMat = createStandard(0x2d3742, { roughness: 0.8, metalness: 0.1 });
    const rng = createRng(5511);

    for (const b of data) {
      // Her bina için dokuyu klonla (farklı tekrar oranları)
      const tex = getBuildingTexture(b.v).clone();
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(1, b.w / 11), Math.max(1, b.h / 25));
      tex.needsUpdate = true;

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.32,
        roughness: 0.86,
        metalness: 0.04,
      });

      addBox(this.group, mat, [b.w, b.h, b.d], [b.x, b.h / 2 - 0.05, b.z], { rounded: 0.06, cast: false, receive: false });
      // Çatı korkuluğu ve çatı üstü üniteler
      addBox(this.group, roofMat, [b.w + 0.25, 0.32, b.d + 0.25], [b.x, b.h + 0.06, b.z], { rounded: 0.05, cast: false, receive: false });
      addBox(this.group, roofMat, [b.w * 0.26, 0.85, b.d * 0.28], [b.x - b.w * 0.22, b.h + 0.55, b.z], { rounded: 0.05, cast: false, receive: false });
      addBox(this.group, roofMat, [b.w * 0.18, 0.55, b.d * 0.22], [b.x + b.w * 0.2, b.h + 0.42, b.z + 0.4], { rounded: 0.04, cast: false, receive: false });
      // Zemin kat tenteleri
      const frontZ = b.z - b.d / 2 - 0.32;
      const colorIdx = Math.floor(rng() * awningMats.length);
      addBox(this.group, awningMats[colorIdx], [b.w * 0.56, 0.2, 0.7], [b.x, 3.05, frontZ], { rounded: 0.04, cast: false, receive: false });
      addBox(this.group, MATERIALS.emissiveWarm, [b.w * 0.5, 0.03, 0.5], [b.x, 2.93, frontZ], { cast: false, receive: false });
    }

    // Ufuktaki ikincil siluet katmanı (sisle yumuşar)
    const farMat = createStandard(0x6c8097, { roughness: 0.95, flatShading: false });
    const farData = [
      [-34, 36, 10, 20],
      [-22, 38, 12, 27],
      [-8, 37, 9, 23],
      [4, 39, 14, 31],
      [19, 37, 11, 24],
      [32, 38, 12, 28],
    ];
    for (const [fx, fz, fw, fh] of farData) {
      addBox(this.group, farMat, [fw, fh, 8], [fx, fh / 2 - 0.05, fz], { rounded: 0.1, cast: false, receive: false });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Toz zerreleri                                                     */
  /* ---------------------------------------------------------------- */

  buildDust() {
    const count = 150;
    const rng = createRng(909);
    const positions = new Float32Array(count * 3);
    const data = [];

    for (let i = 0; i < count; i++) {
      const x = -5.6 + rng() * 11.4;
      const y = 0.45 + rng() * 2.85;
      const z = -4.3 + rng() * 8.4;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      data.push({
        baseX: x,
        baseY: y,
        baseZ: z,
        speed: 0.03 + rng() * 0.06,
        driftX: 0.08 + rng() * 0.16,
        driftZ: 0.05 + rng() * 0.12,
        phase: rng() * Math.PI * 2,
        range: 0.18 + rng() * 0.3,
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    // Yumuşak yuvarlak parçacık dokusu
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255, 244, 224, 0.95)');
    grad.addColorStop(0.45, 'rgba(255, 244, 224, 0.45)');
    grad.addColorStop(1, 'rgba(255, 244, 224, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    const spriteTex = new THREE.CanvasTexture(canvas);
    spriteTex.colorSpace = THREE.SRGBColorSpace;

    const material = new THREE.PointsMaterial({
      map: spriteTex,
      color: 0xfff0d8,
      size: 0.045,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.dust = new THREE.Points(geometry, material);
    this.dust.name = 'dust-motes';
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.dustData = data;
  }

  update(dt, elapsed) {
    if (!this.dust || !this.dustData) return;
    const attr = this.dust.geometry.attributes.position;
    const arr = attr.array;
    for (let i = 0; i < this.dustData.length; i++) {
      const d = this.dustData[i];
      const t = elapsed * d.speed + d.phase;
      arr[i * 3] = d.baseX + Math.sin(t * 1.3) * d.range + Math.sin(t * 0.45) * d.driftX * 3;
      arr[i * 3 + 1] = d.baseY + Math.sin(t * 0.9 + 1.7) * d.range * 0.75;
      arr[i * 3 + 2] = d.baseZ + Math.cos(t * 1.1) * d.range + Math.cos(t * 0.5) * d.driftZ * 3;
    }
    attr.needsUpdate = true;
  }
}
