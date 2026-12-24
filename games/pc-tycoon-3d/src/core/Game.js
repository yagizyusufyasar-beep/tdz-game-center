import * as THREE from 'three';
import { SceneManager } from './SceneManager.js';
import { PhysicsWorld } from './PhysicsWorld.js';
import { InputManager } from './InputManager.js';
import { Shop } from '../world/Shop.js';
import { Furniture } from '../world/Furniture.js';
import { Environment } from '../world/Environment.js';
import { Player } from '../player/Player.js';
import { PlayerController } from '../player/PlayerController.js';
import { CameraController } from '../player/CameraController.js';
import { HUD } from '../ui/HUD.js';
import { InspectPanel } from '../ui/InspectPanel.js';
import { MenuManager } from '../ui/MenuManager.js';
import { PCManagementUI } from '../ui/PCManagementUI.js';
import { HardwareStoreUI } from '../ui/HardwareStoreUI.js';
import { Economy } from '../economy/Economy.js';
import { PCManager } from '../computer/PCManager.js';
import { AssemblyController } from '../assembly/AssemblyController.js';
import { SaveManager } from './SaveManager.js';
import { SPAWN, PC_STATIONS, getStationInteractPoint } from '../world/Layout.js';

const PROMPT_TITLE = 'Elle Montaja Başla';
const PROMPT_DETAIL = 'Kasa kapağını aç, parçaları tak, kabloları bağla, güç düğmesine bas';

/**
 * Oyunun ana orkestratörü.
 * Durumlar: loading → menu ⇄ playing ⇄ paused, playing ⇄ inspecting, playing/paused/inspecting ⇄ interface, fatal
 */
export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'loading';
    this.activeApp = null;
    this.elapsed = 0;
    this._raf = null;
    this._nearPC = false;
    this._nearPcId = null;
    this._nearestEntry = null;
    this.inspectedPcId = null;
    this.assembledPcId = null;
    this._assemblyPose = null;
    this._savedShowcase = null;
    this.saveManager = null;
    this._autosaveTimer = null;
    this._restoring = false;
    this._autosaveDisabled = false;
    this._ignoreUnlockUntil = 0;
    this._tmpVec = new THREE.Vector3();
    this.lastError = null;
    this.interactMarkers = [];

    // UI katmanları DOM hazır olduğunda kurulur; hata ekranı her zaman çalışır
    this.hud = new HUD();
    this.inspectPanel = new InspectPanel({
      onTogglePanel: () => this.togglePCPanel(),
      onClose: () => this.exitInspection(),
      onManage: () => this.openApp('pc', { pcId: this.inspectedPcId, mode: 'detail' }),
    });
    this.menu = new MenuManager({
      onStart: () => this.startGame(),
      onResume: () => this.resumeGame(),
      onResetCamera: () => this.resetCameraAndResume(),
      onOpenPC: () => this.openApp('pc'),
      onOpenStore: () => this.openApp('store'),
      onSaveNow: () => this.saveNow(true),
      onResetSave: () => this.requestResetSave(),
    });
    this.hud.onPauseClick = () => this.pauseGame();

    // Test / hata ayıklama için denetim kancası
    window.__PC_TYCOON__ = this;
  }

  async init() {
    try {
      this.menu.setLoadingLabel('Fizik motoru başlatılıyor...');
      this.physics = await PhysicsWorld.create();

      this.menu.setLoadingLabel('Grafik sahnesi hazırlanıyor...');
      await nextFrame();
      this.sceneManager = new SceneManager(this.canvas, {
        onContextLost: () => this.handleContextLost(),
      });
      this.scene = this.sceneManager.scene;
      this.camera = this.sceneManager.camera;

      this.menu.setLoadingLabel('Atölye inşa ediliyor...');
      await nextFrame();
      this.environment = new Environment(this.scene);
      this.shop = new Shop(this.scene, this.physics);
      this.furniture = new Furniture(this.scene, this.physics);

      this.menu.setLoadingLabel('Bilgisayarlar ve ekonomi hazırlanıyor...');
      await nextFrame();

      // Ekonomi ve çoklu PC yönetimi
      this.economy = new Economy();
      this.pcManager = new PCManager({ scene: this.scene, economy: this.economy, stations: PC_STATIONS });
      this.economy.onChange(() => this.hud.setMoney(this.economy.format()));
      this.hud.setMoney(this.economy.format());

      // Kayıtlı oyun varsa geri yükle (para, envanter, PC'ler ve elle montaj durumu)
      this.saveManager = new SaveManager();
      this._restoreSavedGame();

      // Karakter, fizik kontrolcüsü ve kamera
      this.player = new Player(this.scene);
      this.playerController = new PlayerController(this.player, this.physics, SPAWN);
      this.cameraController = new CameraController(this.camera, this.physics, this.playerController.collider);

      // Girdi
      this.input = new InputManager(this.canvas);
      this.input.onLockChange = (locked) => this.handleLockChange(locked);

      // Etkileşim işaretçileri ve istasyon bölgeleri
      this.stationZones = PC_STATIONS.map((station) => ({
        station,
        point: getStationInteractPoint(station),
      }));
      this.createInteractMarkers();

      // Uygulama arayüzleri
      this.pcUI = new PCManagementUI({
        pcManager: this.pcManager,
        economy: this.economy,
        hud: this.hud,
        onRequestClose: () => this.closeApp(),
        onInspectPC: (pcId) => this.enterAssembly(pcId),
      });
      this.storeUI = new HardwareStoreUI({
        pcManager: this.pcManager,
        economy: this.economy,
        hud: this.hud,
        onRequestClose: () => this.closeApp(),
      });

      // Elle montaj denetleyicisi (kasa içi sürükle-bırak, vidalar, kablolar)
      this.assemblyController = new AssemblyController({
        scene: this.scene,
        canvas: this.canvas,
        camera: this.camera,
        cameraController: this.cameraController,
        pcManager: this.pcManager,
        economy: this.economy,
        hud: this.hud,
      });
      this.assemblyController.onExit = () => this.exitAssembly();
      this.assemblyController.onOpenApp = (appId, options) => this.openApp(appId, options);
      this.assemblyController.onCameraReset = () => this.resetAssemblyCamera();

      // Otomatik kayıt: para, envanter ve PC değişikliklerini kısa bir gecikmeyle diske yaz
      this._bindAutosave();

      // İlk kareyi hazırla
      this.cameraController.setAttract();
      this.environment.update(0, 0);
      this.pcManager.update(0, 0);
      this.playerController.updateIdle(0);
      this.hideInteractMarkers();

      this.state = 'menu';
      this.menu.hideLoading();
      this.menu.showStart();
      this.startLoop();
      return true;
    } catch (error) {
      this.lastError = error;
      this.state = 'fatal';
      console.error('[PC Tycoon 3D] Başlatma hatası:', error);
      this.menu.showFatal(error);
      return false;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Etkileşim işaretçileri (her PC istasyonu için bir tane)          */
  /* ---------------------------------------------------------------- */

  createInteractMarkerTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.save();
    ctx.shadowColor = 'rgba(53, 214, 255, 0.85)';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(64, 58, 43, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 16, 28, 0.94)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#45dcff';
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(54, 104);
    ctx.lineTo(64, 118);
    ctx.lineTo(74, 104);
    ctx.closePath();
    ctx.fillStyle = '#45dcff';
    ctx.fill();

    ctx.fillStyle = '#f4fbff';
    ctx.font = '900 56px "Bahnschrift", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', 64, 60);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  createInteractMarkers() {
    const texture = this.createInteractMarkerTexture();
    this.interactMarkers = PC_STATIONS.map((station, index) => {
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.name = `pc-interact-marker-${station.id}`;
      sprite.scale.set(0.34, 0.34, 1);
      sprite.renderOrder = 40;
      sprite.visible = false;
      this.scene.add(sprite);
      return { stationIndex: index, sprite, material };
    });
  }

  hideInteractMarkers() {
    for (const marker of this.interactMarkers) marker.sprite.visible = false;
  }

  updateInteractMarkers(nearEntry) {
    if (!this.pcManager) return;
    const playing = this.state === 'playing';
    for (const marker of this.interactMarkers) {
      if (!playing) {
        marker.sprite.visible = false;
        continue;
      }
      const pc = this.pcManager.getPCAtStation(marker.stationIndex);
      const builder = pc ? this.pcManager.getBuilder(pc.id) : null;
      if (!pc || !builder) {
        marker.sprite.visible = false;
        continue;
      }
      const focus = builder.getFocusPoint(this._tmpVec);
      const bob = Math.sin(this.elapsed * 2.2 + marker.stationIndex) * 0.035;
      const isNear = Boolean(nearEntry && nearEntry.pc.id === pc.id);
      marker.sprite.position.set(focus.x, focus.y + bob + (isNear ? 0.02 : 0), focus.z);
      const s = isNear ? 0.4 : 0.31;
      marker.sprite.scale.set(s, s, 1);
      marker.sprite.visible = true;
      marker.material.opacity = isNear ? 1.0 : 0.8;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Ana döngü                                                        */
  /* ---------------------------------------------------------------- */

  startLoop() {
    if (this._raf !== null) cancelAnimationFrame(this._raf);
    this.clock = new THREE.Clock();
    const loop = () => {
      this._raf = requestAnimationFrame(loop);
      const rawDt = this.clock.getDelta();
      const dt = Math.min(Math.max(rawDt, 0), 0.04);
      this.elapsed += dt;
      this.update(dt);
      this.sceneManager.render();
      if (this.input) this.input.endFrame();
    };
    this._raf = requestAnimationFrame(loop);
  }

  update(dt) {
    if (this.state === 'fatal') return;

    if (this.state === 'menu') {
      this.input.consumeLook();
      this.input.consumeWheel();
      this.playerController.updateIdle(dt);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);
      this.cameraController.update(dt, this.playerController.position, this.elapsed);
      this.hideInteractMarkers();
      this.hud.setPromptVisible(false);
      return;
    }

    if (this.state === 'paused') {
      this.input.consumeLook();
      this.input.consumeWheel();
      this.playerController.updateIdle(dt);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);
      this.hideInteractMarkers();
      return;
    }

    if (this.state === 'interface') {
      this.input.consumeLook();
      this.input.consumeWheel();

      if (this.input.wasPressed('pause')) {
        let consumed = false;
        if (this.activeApp === 'pc') consumed = this.pcUI.handleEscape();
        else if (this.activeApp === 'store') consumed = this.storeUI.handleEscape();
        if (!consumed) {
          this.closeApp();
          return;
        }
      }

      this.playerController.updateIdle(dt);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);
      this.cameraController.update(dt, this.playerController.position, this.elapsed);
      this.hideInteractMarkers();
      return;
    }

    if (this.state === 'inspecting') {
      this.input.consumeLook();
      this.input.consumeWheel();

      if (this.input.wasPressed('interact') || this.input.wasPressed('pause')) {
        this.exitInspection();
        return;
      }
      if (this.input.wasPressed('openPC')) {
        const pcId = this.inspectedPcId;
        this.openApp('pc', { pcId, mode: 'detail' });
        return;
      }
      if (this.input.wasPressed('openStore')) {
        this.openApp('store');
        return;
      }

      this.playerController.updateIdle(dt);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);
      this.cameraController.update(dt, this.playerController.position, this.elapsed);
      this.hideInteractMarkers();
      return;
    }

    if (this.state === 'assembling') {
      this.input.consumeLook();
      this.input.consumeWheel();
      const ctrl = this.assemblyController;
      if (!ctrl || !ctrl.active) {
        this.exitAssembly();
        return;
      }

      if (this.input.wasPressed('pause')) {
        if (!ctrl.handleEscape()) {
          this.exitAssembly();
          return;
        }
      }
      if (this.input.wasPressed('cameraReset')) {
        ctrl.handleCameraReset();
      }
      if (this.input.wasPressed('interact')) {
        if (!ctrl.isDragging) {
          this.exitAssembly();
          return;
        }
      }
      if (this.input.wasPressed('openPC')) {
        this.openApp('pc', { pcId: ctrl.pcId, mode: 'detail' });
        return;
      }
      if (this.input.wasPressed('openStore')) {
        this.openApp('store');
        return;
      }

      this.playerController.updateIdle(dt);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);
      this.cameraController.update(dt, this.playerController.position, this.elapsed);
      ctrl.update(dt);
      this.hideInteractMarkers();
      return;
    }

    if (this.state === 'playing') {
      const look = this.input.consumeLook();
      if (look.x !== 0 || look.y !== 0) this.cameraController.applyLook(look.x, look.y);
      const wheel = this.input.consumeWheel();
      if (wheel !== 0) this.cameraController.addZoom(wheel);

      if (this.input.wasPressed('openPC')) {
        this.openApp('pc');
        return;
      }
      if (this.input.wasPressed('openStore')) {
        this.openApp('store');
        return;
      }
      if (this.input.wasPressed('cameraReset')) {
        this.cameraController.resetBehind(this.playerController.position, this.playerController.yaw);
        this.hud.showToast('Kamera karakterin arkasına getirildi.', { duration: 1800 });
      }
      if (this.input.wasPressed('pause')) {
        this.pauseGame();
        return;
      }

      this.playerController.update(dt, this.input, this.cameraController.yaw);
      this.cameraController.update(dt, this.playerController.position, this.elapsed);
      this.pcManager.update(dt, this.elapsed);
      this.environment.update(dt, this.elapsed);

      this.updateInteraction();
    }
  }

  updateInteraction() {
    const pos = this.playerController.position;
    const entries = this.pcManager.getStationEntries();
    let best = null;
    let bestDist = Infinity;

    for (const entry of entries) {
      const zone = this.stationZones[entry.pc.stationIndex];
      if (!zone) continue;
      const dist = Math.hypot(pos.x - zone.point.x, pos.z - zone.point.z);
      if (dist <= zone.point.radius && dist < bestDist) {
        bestDist = dist;
        best = entry;
      }
    }

    const near = Boolean(best);
    const nearId = best ? best.pc.id : null;
    if (near !== this._nearPC || nearId !== this._nearPcId) {
      this._nearPC = near;
      this._nearPcId = nearId;
      this._nearestEntry = best;
      if (near) {
        const label = `PC #${String(best.pc.number).padStart(3, '0')} — ${best.pc.name}`;
        this.hud.setPromptVisible(true, PROMPT_TITLE, `${label} · ${best.station.name}`);
      } else {
        this.hud.setPromptVisible(false);
      }
    }

    this.updateInteractMarkers(best);

    if (near && this.input.wasPressed('interact')) {
      this.enterAssembly(best.pc.id);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Pointer Lock ve duraklatma                                       */
  /* ---------------------------------------------------------------- */

  async activatePointerLock() {
    const ok = await this.input.requestPointerLock();
    if (this.state !== 'playing') return;
    if (ok) {
      this.input.setFallback(false);
    } else {
      this.input.setFallback(true);
      this.hud.showToast('Fare kilidi kullanılamıyor. İmleç gizlendi; fareyi hareket ettirerek bakmaya devam edebilirsin.', {
        tone: 'info',
        duration: 4200,
      });
    }
  }

  handleLockChange(locked) {
    if (!this.input) return;
    if (locked) {
      this.input.setFallback(false);
      return;
    }
    if (this.state === 'playing' && performance.now() >= this._ignoreUnlockUntil) {
      this.pauseGame();
    }
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.clearKeys();
    this.input.setFallback(false);
    this.hud.setPromptVisible(false);
    this.hideInteractMarkers();
    this.input.exitPointerLock();
    this.saveNow(false);
    this.menu.showPause();
  }

  async resumeGame() {
    if (this.state !== 'paused') return;
    blurActiveElement();
    this.menu.hidePause();
    this.state = 'playing';
    this.input.clearKeys();
    this.input.setFallback(false);
    this._nearPC = false;
    this._nearPcId = null;
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    await this.activatePointerLock();
  }

  async resetCameraAndResume() {
    if (this.state !== 'paused') return;
    this.cameraController.resetBehind(this.playerController.position, this.playerController.yaw);
    await this.resumeGame();
  }

  /* ---------------------------------------------------------------- */
  /* Kayıt (LocalStorage)                                             */
  /* ---------------------------------------------------------------- */

  /** Kayıtlı oyunu başlangıçta geri yükler; kayıt yoksa/bozuksa false döner. */
  _restoreSavedGame() {
    const saved = this.saveManager ? this.saveManager.load() : null;
    if (!saved || !saved.pcManager || !Array.isArray(saved.pcManager.pcs) || saved.pcManager.pcs.length === 0) return false;
    this._restoring = true;
    let ok = false;
    const fallback = this.pcManager.serialize();
    try {
      ok = this.pcManager.loadState(saved.pcManager);
    } catch (error) {
      console.warn('[PC Tycoon 3D] Kayıt yüklenemedi, yeni oyun başlatılıyor:', error);
      ok = false;
    }
    if (ok) {
      if (saved.money !== undefined) this.economy.restore(saved.money);
    } else {
      // Bozuk kayıt: varsayılan başlangıç durumuna dön
      try {
        this.pcManager.loadState(fallback);
      } catch (error) {
        console.warn('[PC Tycoon 3D] Varsayılan durum geri yüklenemedi:', error);
      }
    }
    this._restoring = false;
    this.hud.setMoney(this.economy.format());
    return ok;
  }

  _bindAutosave() {
    if (!this.pcManager || !this.economy) return;
    this.pcManager.onChange((event) => {
      if (this._restoring || !event) return;
      if (event.type === 'save-loaded') return;
      if (
        event.type === 'inventory-changed' ||
        event.type === 'pc-created' ||
        event.type === 'pc-changed' ||
        event.type === 'pc-sold' ||
        event.type === 'benchmark'
      ) {
        this._scheduleSave();
      }
    });
    this.economy.onChange(() => {
      if (!this._restoring) this._scheduleSave();
    });
    window.addEventListener('pagehide', () => this.saveNow(false));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.saveNow(false);
    });
  }

  _scheduleSave() {
    if (this._restoring || this._autosaveDisabled || !this.saveManager) return;
    if (this._autosaveTimer !== null) window.clearTimeout(this._autosaveTimer);
    this._autosaveTimer = window.setTimeout(() => {
      this._autosaveTimer = null;
      this.saveNow(false);
    }, 450);
  }

  _buildSaveState() {
    return {
      money: this.economy.money,
      pcManager: this.pcManager.serialize(),
    };
  }

  /**
   * Oyunu şimdi kaydeder.
   * @param {boolean} manual Duraklatma menüsünden elle kayıt (bildirim gösterilir)
   */
  saveNow(manual = false) {
    if (this._autosaveDisabled || this._restoring || !this.saveManager || !this.pcManager || !this.economy) return false;
    if (this._autosaveTimer !== null) {
      window.clearTimeout(this._autosaveTimer);
      this._autosaveTimer = null;
    }
    const ok = this.saveManager.save(this._buildSaveState());
    if (ok) {
      const stamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      if (this.menu && this.menu.setSaveNote) this.menu.setSaveNote(`Otomatik kayıt açık · son kayıt ${stamp}`);
    }
    if (manual) {
      if (ok) this.hud.showToast('Oyun kaydedildi.', { tone: 'success', duration: 2200 });
      else this.hud.showToast('Kayıt yazılamadı: tarayıcı depolaması kullanılamıyor.', { tone: 'warn', duration: 3400 });
    }
    return ok;
  }

  /** "Kaydı Sıfırla": onay ister, kaydı siler ve oyunu sıfırdan başlatır. */
  requestResetSave() {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const ok = window.confirm('Tüm ilerleme ve kayıt kalıcı olarak silinecek. Devam edilsin mi?');
      if (!ok) return;
    }
    this.resetSaveNow();
  }

  resetSaveNow() {
    this._autosaveDisabled = true;
    if (this._autosaveTimer !== null) {
      window.clearTimeout(this._autosaveTimer);
      this._autosaveTimer = null;
    }
    if (this.saveManager) this.saveManager.clear();
    window.location.reload();
  }

  /* ---------------------------------------------------------------- */
  /* Başlangıç                                                        */
  /* ---------------------------------------------------------------- */

  async startGame() {
    if (this.state !== 'menu') return;
    this.state = 'playing';
    blurActiveElement();
    this.menu.hideStart();
    this.hud.show();
    this.hud.setInspectMode(false);
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    this.input.clearKeys();
    this._nearPC = false;
    this._nearPcId = null;
    this.playerController.enabled = true;
    this.player.setVisible(true);
    this.cameraController.startFollow(this.playerController.position, this.playerController.yaw, {
      blend: true,
      reset: true,
    });
    await this.activatePointerLock();
  }

  /* ---------------------------------------------------------------- */
  /* Uygulamalar (PC Management / Hardware Store)                     */
  /* ---------------------------------------------------------------- */

  openApp(appId, options = {}) {
    if (!['playing', 'paused', 'inspecting', 'assembling', 'interface'].includes(this.state)) return;
    if (this.state === 'interface') return;

    blurActiveElement();

    if (this.state === 'assembling') {
      // Montaj oturumunu kapat, ardından uygulamayı aç
      if (this.assemblyController) this.assemblyController.exit();
      this._restoreShowcaseLight();
      this.hud.setInspectMode(false);
      this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
      this.player.setVisible(true);
      this.hideInteractMarkers();
      this.cameraController.exitAssembly(this.playerController.position);
      this.state = 'playing';
    }
    if (this.state === 'inspecting') {
      this._endInspectionSession();
    }
    if (this.state === 'paused') {
      this.menu.hidePause();
    }

    this.state = 'interface';
    this.activeApp = appId;

    this.input.clearKeys();
    this.input.setFallback(false);
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    this.hideInteractMarkers();
    this._ignoreUnlockUntil = performance.now() + 260;
    this.input.exitPointerLock();

    if (appId === 'pc') this.pcUI.open(options);
    else if (appId === 'store') this.storeUI.open(options.tab || null);
  }

  closeApp() {
    if (this.state !== 'interface') return;
    if (this.pcUI.isOpen) this.pcUI.close();
    if (this.storeUI.isOpen) this.storeUI.close();
    this.activeApp = null;
    blurActiveElement();

    this.state = 'playing';
    this.input.clearKeys();
    this.input.setFallback(false);
    this._nearPC = false;
    this._nearPcId = null;
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    this.player.setVisible(true);
    this.activatePointerLock();
  }

  /* ---------------------------------------------------------------- */
  /* PC inceleme modu                                                 */
  /* ---------------------------------------------------------------- */

  enterInspection(pcId, { openPanel = false } = {}) {
    if (!['playing', 'interface'].includes(this.state)) return;
    const pc = this.pcManager.getPC(pcId);
    const builder = pc ? this.pcManager.getBuilder(pc.id) : null;
    if (!pc || !builder) return;

    // Uygulama açıksa kapat (PC Management → 3D'de İncele)
    if (this.state === 'interface') {
      if (this.pcUI.isOpen) this.pcUI.close();
      if (this.storeUI.isOpen) this.storeUI.close();
      this.activeApp = null;
    }

    this.inspectedPcId = pc.id;
    this.state = 'inspecting';

    this.hud.setPromptVisible(false);
    this.hud.setInspectMode(true);
    this.hideInteractMarkers();
    this.player.setVisible(false);

    this.input.clearKeys();
    this.input.setFallback(false);
    this._ignoreUnlockUntil = performance.now() + 260;
    this.input.exitPointerLock();

    if (openPanel) builder.setPanelOpen(true);
    this.cameraController.enterInspect(builder.getInspectPose());
    this.inspectPanel.open(this.pcManager.getInspectionData(pc.id), builder.isPanelOpen);
  }

  _endInspectionSession() {
    this.inspectPanel.close();
    this.hud.setInspectMode(false);
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    this.player.setVisible(true);
    this.input.clearKeys();
    this.input.setFallback(false);
    this._nearPC = false;
    this._nearPcId = null;
    this._ignoreUnlockUntil = performance.now() + 200;
    this.cameraController.exitInspect(this.playerController.position);
  }

  async exitInspection() {
    if (this.state !== 'inspecting') return;
    blurActiveElement();
    this._endInspectionSession();
    this.inspectedPcId = null;
    this.state = 'playing';
    await this.activatePointerLock();
  }

  togglePCPanel() {
    if (this.state !== 'inspecting' || !this.inspectedPcId) return;
    const builder = this.pcManager.getBuilder(this.inspectedPcId);
    if (!builder) return;
    const isOpen = builder.togglePanel();
    this.inspectPanel.setPanelState(isOpen);
    this.hud.showToast(isOpen ? 'Yan cam panel açılıyor...' : 'Yan cam panel kapatılıyor...', {
      duration: 1500,
    });
  }

  /* ---------------------------------------------------------------- */
  /* Elle montaj modu (Assembly Mode)                                 */
  /* ---------------------------------------------------------------- */

  /** Kasanın cam yüzüne bakan varsayılan montaj kamerası pozunu hesaplar. */
  _computeAssemblyPose(builder) {
    const s = builder.caseScale || 1;
    builder.group.updateMatrixWorld(true);
    const theta = builder.group.rotation.y;
    const nx = Math.cos(theta);
    const nz = -Math.sin(theta);
    const target = builder.group.localToWorld(new THREE.Vector3(0.0, 0.27, 0.0));
    const baseYaw = Math.atan2(nx, nz);
    return {
      target,
      yaw: baseYaw + 0.34,
      pitch: 0.2,
      distance: 1.52 * s,
      minDistance: 0.52 * s,
      maxDistance: 2.9 * s,
      fov: 38,
    };
  }

  /**
   * Bir PC'nin yanına gelindiğinde elle montaj modunu açar.
   * 'playing' (E tuşu) veya 'interface' (PC Yönetimi → 3D'de İncele) durumundan çağrılır.
   */
  enterAssembly(pcId) {
    if (!['playing', 'interface'].includes(this.state)) return false;
    const pc = this.pcManager.getPC(pcId);
    const builder = pc ? this.pcManager.getBuilder(pc.id) : null;
    if (!pc || !builder || !this.assemblyController) return false;

    // Uygulama açıksa kapat (PC Yönetimi → 3D'de İncele)
    if (this.state === 'interface') {
      if (this.pcUI.isOpen) this.pcUI.close();
      if (this.storeUI.isOpen) this.storeUI.close();
      this.activeApp = null;
    }

    blurActiveElement();
    this.state = 'assembling';
    this.assembledPcId = pc.id;
    this.inspectedPcId = null;

    this.hud.setPromptVisible(false);
    this.hud.setInspectMode(true);
    this.hideInteractMarkers();
    this.player.setVisible(false);

    this.input.clearKeys();
    this.input.setFallback(false);
    this._ignoreUnlockUntil = performance.now() + 320;
    this.input.exitPointerLock();

    const pose = this._computeAssemblyPose(builder);
    this._assemblyPose = pose;
    this._applyAssemblyLight(builder, pose.target);
    this.cameraController.enterAssembly(pose);
    this.assemblyController.enter(pc.id);
    return true;
  }

  /**
   * Montaj sırasında mevcut vitrin spotunu (ışık sayısı artırılmadan) kasanın
   * üzerine çevirir; karanlık köşelerdeki istasyonlarda bile iç donanım net görünür.
   */
  _applyAssemblyLight(builder, target) {
    const sp = this.environment ? this.environment.showcaseSpot : null;
    if (!sp) return;
    if (!this._savedShowcase) {
      this._savedShowcase = {
        pos: sp.position.clone(),
        target: sp.target.position.clone(),
        intensity: sp.intensity,
        distance: sp.distance,
        angle: sp.angle,
        penumbra: sp.penumbra,
        decay: sp.decay,
        color: sp.color.getHex(),
      };
    }
    const s = builder.caseScale || 1;
    const theta = builder.group.rotation.y;
    const nx = Math.cos(theta);
    const nz = -Math.sin(theta);
    const fx = Math.sin(theta);
    const fz = Math.cos(theta);
    sp.position.set(
      target.x + nx * 0.72 * s + fx * 0.4 * s + 0.05,
      target.y + 0.8 * s,
      target.z + nz * 0.72 * s + fz * 0.4 * s
    );
    sp.target.position.set(target.x + nx * 0.02 * s, target.y, target.z + nz * 0.02 * s);
    sp.target.updateMatrixWorld();
    sp.intensity = 15;
    sp.distance = 6.5;
    sp.angle = 0.76;
    sp.penumbra = 0.82;
    sp.decay = 1.55;
    sp.color.setHex(0xfff1de);
  }

  _restoreShowcaseLight() {
    const sp = this.environment ? this.environment.showcaseSpot : null;
    const sv = this._savedShowcase;
    if (!sp || !sv) return;
    sp.position.copy(sv.pos);
    sp.target.position.copy(sv.target);
    sp.target.updateMatrixWorld();
    sp.intensity = sv.intensity;
    sp.distance = sv.distance;
    sp.angle = sv.angle;
    sp.penumbra = sv.penumbra;
    sp.decay = sv.decay;
    sp.color.setHex(sv.color);
    this._savedShowcase = null;
  }

  /** Montaj kamerasını varsayılan montaj açısına döndürür. */
  resetAssemblyCamera() {
    if (this.state !== 'assembling' || !this._assemblyPose) return;
    const pose = this._assemblyPose;
    this.cameraController.enterAssembly({
      target: pose.target.clone(),
      yaw: pose.yaw,
      pitch: pose.pitch,
      distance: pose.distance,
      minDistance: pose.minDistance,
      maxDistance: pose.maxDistance,
      fov: pose.fov,
      immediate: false,
    });
    this.hud.showToast('Kamera montaj açısına getirildi.', { duration: 1500 });
  }

  /** Montaj oturumunu kapatır ve oyuncu kontrolüne geri döner. */
  async exitAssembly() {
    if (this.state !== 'assembling') return;
    blurActiveElement();
    if (this.assemblyController) this.assemblyController.exit();
    this._restoreShowcaseLight();
    this.assembledPcId = null;
    this.hud.setInspectMode(false);
    this.hud.setPromptVisible(false, PROMPT_TITLE, PROMPT_DETAIL);
    this.player.setVisible(true);
    this.input.clearKeys();
    this.input.setFallback(false);
    this._nearPC = false;
    this._nearPcId = null;
    this._nearestEntry = null;
    this._ignoreUnlockUntil = performance.now() + 280;
    this.cameraController.exitAssembly(this.playerController.position);
    this.state = 'playing';
    this.saveNow(false);
    await this.activatePointerLock();
  }

  handleContextLost() {
    if (this.state === 'fatal') return;
    this.state = 'fatal';
    if (this._raf !== null) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
    if (this.assemblyController) this.assemblyController.exit();
    this._restoreShowcaseLight();
    this.hud.hide();
    this.inspectPanel.close();
    if (this.pcUI?.isOpen) this.pcUI.close();
    if (this.storeUI?.isOpen) this.storeUI.close();
    this.menu.hidePause();
    this.menu.showFatal(new Error('WebGL grafik bağlamı kayboldu. Sayfayı yenileyerek tekrar deneyin.'));
  }

  /* ---------------------------------------------------------------- */
  /* Geliştirici / test yardımcıları                                  */
  /* ---------------------------------------------------------------- */

  teleportPlayer(x, z, y = 0, yaw = null) {
    if (!this.playerController) return;
    this.playerController.teleport(x, z, y, yaw);
    this._nearPC = false;
    this._nearPcId = null;
  }

  getDebugState() {
    const pPos = this.playerController ? this.playerController.position : null;
    const camPos = this.camera ? this.camera.position : null;
    const inspectedBuilder = this.inspectedPcId && this.pcManager ? this.pcManager.getBuilder(this.inspectedPcId) : null;
    return {
      state: this.state,
      activeApp: this.activeApp,
      player: pPos ? { x: +pPos.x.toFixed(3), y: +pPos.y.toFixed(3), z: +pPos.z.toFixed(3) } : null,
      playerYaw: this.playerController ? +this.playerController.yaw.toFixed(3) : null,
      grounded: this.playerController ? this.playerController.grounded : null,
      camera: camPos ? { x: +camPos.x.toFixed(3), y: +camPos.y.toFixed(3), z: +camPos.z.toFixed(3) } : null,
      cameraYaw: this.cameraController ? +this.cameraController.yaw.toFixed(3) : null,
      nearPC: this._nearPC,
      nearPcId: this._nearPcId,
      inspectedPcId: this.inspectedPcId,
      inspectedPanelOpen: inspectedBuilder ? inspectedBuilder.isPanelOpen : null,
      assembledPcId: this.state === 'assembling' ? this.assembledPcId : null,
      assembly: this.assemblyController ? this.assemblyController.getDebugState() : null,
      save: this.saveManager ? { available: this.saveManager.available, savedAt: this.saveManager.getSavedAt() } : null,
      money: this.economy ? this.economy.money : null,
      pcs: this.pcManager
        ? this.pcManager.pcs.map((pc) => ({
            id: pc.id,
            label: this.pcManager.getLabel(pc),
            stationIndex: pc.stationIndex,
            powerOn: pc.powerOn,
            valid: this.pcManager.getStatus(pc).valid,
          }))
        : [],
      pointerLocked: this.input ? this.input.locked : null,
      fallbackLook: this.input ? this.input.fallbackMode : null,
      stats: this.sceneManager ? this.sceneManager.getStats() : null,
      physicsColliders: this.physics ? this.physics.colliderCount : 0,
    };
  }
}

function nextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

function blurActiveElement() {
  const el = document.activeElement;
  if (el && typeof el.blur === 'function' && el !== document.body) {
    el.blur();
  }
}
