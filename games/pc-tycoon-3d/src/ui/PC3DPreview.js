import * as THREE from 'three';
import { PCBuilder } from '../computer/PCBuilder.js';
import { getContactShadowTexture } from '../assets/Textures.js';

/**
 * PC Management içindeki canlı 3D önizleme.
 * Ana dünyadaki PCBuilder ile aynı veri odaklı modeli kullanır; parça her
 * değiştiğinde önizleme de anında yeniden inşa edilir.
 */
export class PC3DPreview {
  constructor(container) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pc-preview-canvas';
    this.canvas.setAttribute('aria-label', '3D bilgisayar önizlemesi');
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 12);

    // Önizleme ışıkları
    this.scene.add(new THREE.HemisphereLight(0xd8e9ff, 0x5a4a3c, 1.4));
    const key = new THREE.DirectionalLight(0xfff1dd, 2.8);
    key.position.set(2.2, 3.0, 2.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -0.85;
    key.shadow.camera.right = 0.85;
    key.shadow.camera.top = 0.85;
    key.shadow.camera.bottom = -0.85;
    key.shadow.camera.near = 0.2;
    key.shadow.camera.far = 8;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    const warm = new THREE.PointLight(0xffb673, 0.8, 3.2, 2);
    warm.position.set(-0.9, 1.1, 1.0);
    this.scene.add(warm);

    const cool = new THREE.PointLight(0x46d8ff, 1.1, 3.2, 2);
    cool.position.set(0.9, 1.3, -0.8);
    this.scene.add(cool);

    // Zemin temas gölgesi
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      color: 0x000000,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    });
    this.groundShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.82), shadowMat);
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.position.y = 0.002;
    this.scene.add(this.groundShadow);

    this.builder = new PCBuilder();
    this.builder.group.position.set(0, 0, 0);
    this.builder.group.rotation.y = -Math.PI / 2;
    this.builder.setPanelOpen(true);
    this.scene.add(this.builder.group);

    this.orbit = 0.34;
    this.dragging = false;
    this.dragPointerId = null;
    this.lastPointerX = 0;
    this.resumeAutoAt = 0;
    this.active = false;
    this.raf = null;
    this.lastTime = 0;
    this.time = 0;
    this.caseScale = 1;

    this._loop = this._loop.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointercancel', this._onPointerUp);
  }

  _onPointerDown(event) {
    this.dragging = true;
    this.dragPointerId = event.pointerId;
    this.lastPointerX = event.clientX;
    this.resumeAutoAt = 0;
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // yoksay
    }
    this.canvas.classList.add('is-dragging');
  }

  _onPointerMove(event) {
    if (!this.dragging || event.pointerId !== this.dragPointerId) return;
    const dx = event.clientX - this.lastPointerX;
    this.lastPointerX = event.clientX;
    this.orbit += dx * 0.011;
  }

  _onPointerUp(event) {
    if (event.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
    this.canvas.classList.remove('is-dragging');
    // 2,5 saniye sonra otomatik dönüşe devam et
    this.resumeAutoAt = performance.now() + 2500;
  }

  setPC(pcData) {
    if (!pcData) return;
    // Önizlemede sistem her zaman aydınlatılmış görünür (kapalı olsa bile parçalar seçilebilsin)
    this.builder.setPanelOpen(true);
    this.builder.setPC({ ...pcData, powerOn: true });
    this.caseScale = this.builder.caseScale || 1;
    this.groundShadow.scale.set(this.caseScale, this.caseScale, 1);
    this.resize();
  }

  setActive(active) {
    this.active = Boolean(active);
    if (this.active) {
      this.resize();
      if (!this.raf) {
        this.lastTime = performance.now();
        this.resumeAutoAt = 0;
        this.raf = requestAnimationFrame(this._loop);
      }
    } else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  _loop(now) {
    if (!this.active) {
      this.raf = null;
      return;
    }
    this.raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.time += dt;

    if (!this.dragging && now >= this.resumeAutoAt) {
      this.orbit += dt * 0.3;
    }

    const s = this.caseScale || 1;
    this.builder.group.rotation.y = -Math.PI / 2 + this.orbit;
    this.builder.update(dt, this.time);

    // Kamera: kasa boyutuna göre hafifçe uzaklaşır
    this.camera.position.set(0.06 * s, 0.4 * s + 0.05, 1.42 * s + 0.14);
    this.camera.lookAt(0.0, 0.275 * s, 0.0);
    this.renderer.render(this.scene, this.camera);
  }
}
