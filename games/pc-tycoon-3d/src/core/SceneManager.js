import * as THREE from 'three';

/**
 * Three.js renderer, sahne ve kamera kurulumu.
 * - ACES filmik tone mapping + sRGB çıkış
 * - Yumuşak gölgeler (PCFSoft)
 * - Cihaz piksel oranına göre otomatik kalite düşürme (düşük FPS telafisi)
 */
export class SceneManager {
  constructor(canvas, { onContextLost } = {}) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = this.maxPixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setClearColor(0x0a1420, 1);

    this.scene = new THREE.Scene();
    this.scene.name = 'pc-tycoon-scene';

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.08, 260);
    this.camera.position.set(-2.6, 2.1, 4.1);

    this.width = 1;
    this.height = 1;

    // Kalite izleme
    this._lastFrameTime = 0;
    this._qualityFrames = 0;
    this._qualityElapsed = 0;

    this._onResize = this.resize.bind(this);
    window.addEventListener('resize', this._onResize);

    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (typeof onContextLost === 'function') onContextLost();
    });

    this.resize();
  }

  resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.width = width;
    this.height = height;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    this.trackPerformance();
  }

  /**
   * Ortalama FPS 2,5 saniye boyunca 38'in altında kalırsa piksel oranını
   * kademeli olarak düşürür; oyunun akıcı kalmasını sağlar.
   */
  trackPerformance() {
    const now = performance.now();
    if (this._lastFrameTime === 0) {
      this._lastFrameTime = now;
      return;
    }
    const dt = Math.min(0.25, (now - this._lastFrameTime) / 1000);
    this._lastFrameTime = now;

    if (document.hidden) return;

    this._qualityFrames += 1;
    this._qualityElapsed += dt;

    if (this._qualityElapsed >= 2.5) {
      const fps = this._qualityFrames / this._qualityElapsed;
      this.lastMeasuredFps = fps;
      if (fps < 38 && this.pixelRatio > 1.0) {
        this.pixelRatio = Math.max(1.0, this.pixelRatio - 0.25);
        this.resize();
        console.info(`[PC Tycoon 3D] Performans koruması: piksel oranı ${this.pixelRatio.toFixed(2)} seviyesine düşürüldü (≈${fps.toFixed(0)} FPS).`);
      }
      this._qualityFrames = 0;
      this._qualityElapsed = 0;
    }
  }

  getStats() {
    return {
      fps: this.lastMeasuredFps ?? null,
      pixelRatio: this.pixelRatio,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
  }
}
