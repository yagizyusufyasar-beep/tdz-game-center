/**
 * PC TYCOON 3D — Elle Montaj Kontrolcüsü (Assembly Mode Controller)
 *
 * Kasadaki her parça gerçek 3B geometridir. Bu kontrolcü:
 *  - Kasa-yerel bir "rig" katmanında tıklanabilir hedef işaretleri, hayalet
 *    parçalar, bağlantı noktaları ve vurgu kutuları çizer,
 *  - Fare ışını (Raycaster) ile hedef / parça / port seçimi yapar,
 *  - Envanter çekmecesinden sürükle-bırak, 90° döndürme, yuvaya oturtma,
 *    vida sıkma, mandal/kapak/kol hareketleri, kablo bağlama ve sökme akışlarını
 *    yürütür,
 *  - Tüm fiziksel durumu pc.assembly üzerinde tutar (AssemblyState) ve
 *    PCManager üzerinden 3B kasayı / PC Yönetimi'ni anında senkronlar.
 */

import * as THREE from 'three';
import { SLOT_INFO, getPart, getPartsBySlot } from '../computer/HardwareCatalog.js';
import { checkInstall, computeBuildStats, validateBuild } from '../computer/PCCompatibility.js';
import {
  COOLER_SCREW_COUNT,
  COVER_SCREW_COUNT,
  PCIE_COVER_COUNT,
  PSU_SCREW_COUNT,
  RAM_SLOT_COUNT,
  SATA_SCREW_COUNT,
  ensureAssembly,
  getAssemblyChecklist,
  getAssemblyInstallPrecheck,
  getAssemblyIssues,
  getAssemblyProgress,
  getBoardRemovalBlockers,
  getCoolerRemovalBlockers,
  getCpuRemovalBlockers,
  getFanRemovalBlockers,
  getGpuRemovalBlockers,
  getPsuRemovalBlockers,
  getRamRemovalBlockers,
  getStorageRemovalBlockers,
  gpuCoverRows,
  isBoardSecured,
  psuCablesRequirement,
  ramKitSlots,
  storageLayout,
  syncRamKits,
} from './AssemblyState.js';
import { AssemblyRig } from './AssemblyRig.js';
import {
  BOARD_ANCHOR,
  BOARD_HIGHLIGHT,
  BOARD_SCREW_POS,
  CASE_LIMITS,
  COOLER_ANCHOR,
  COOLER_BRACKET_POS,
  COOLER_SCREW_POS,
  COVER_ATTACH_POS,
  COVER_HANDLE_POS,
  COVER_REMOVE_POS,
  COVER_SCREW_POS,
  CPU_ANCHOR,
  CPU_COVER_POS,
  CPU_HIGHLIGHT,
  CPU_LEVER_POS,
  CPU_PASTE_POS,
  INITIAL_ROTATION_STEP,
  PCIE_COVER_POS,
  POWER_BUTTON_HIGHLIGHT,
  PSU_ANCHOR,
  PSU_HIGHLIGHT,
  PSU_SCREW_POS,
  SLOT_NEEDS_COVER_OPEN,
  SLOT_TRAY_LABEL,
  TRAY_SLOT_ORDER,
  coolerFanCablePos,
  coolerHighlight,
  fanAirflowOk,
  fanCablePos,
  fanHighlight,
  fanScrewPositions,
  fanSlotAnchor,
  fanSlotLabel,
  ghostSpec,
  gpuGeometry,
  gpuInstallAnchor,
  isLiquidCooler,
  isRotationValid,
  m2Length,
  m2ScrewPos,
  pcieCoverHighlight,
  ramHighlight,
  ramKitAnchor,
  ramLatchPos,
  ramSlotZ,
  rotationError,
  sataPorts,
  sataScrewPositions,
  storageAnchor,
  storageHighlight,
} from './AssemblyDefs.js';

const SNAP_RADIUS_PX = 36;
const ORBIT_BUTTONS = new Set([0, 2]);

const SLOT_REMOVAL_LABEL = {
  motherboard: 'Anakart',
  cpu: 'İşlemci',
  cooler: 'Soğutucu',
  ram: 'RAM kiti',
  gpu: 'Ekran kartı',
  psu: 'Güç kaynağı',
  storage: 'Depolama',
  fans: 'Kasa fanı',
};

const CABLE_LABELS = {
  atx24: { name: '24-pin ATX güç kablosu', short: '24-pin ATX', detail: 'Anakart ana güç', color: '#fbbf24' },
  cpu8: { name: '8-pin CPU güç kablosu', short: '8-pin CPU', detail: 'CPU güç beslemesi', color: '#f59e0b' },
  gpu: { name: 'PCIe 8-pin güç kablosu', short: 'PCIe 8-pin', detail: 'Ekran kartı güç', color: '#fb7185' },
  sataPower: { name: 'SATA güç kablosu', short: 'SATA güç', detail: 'SATA SSD güç', color: '#f59e0b' },
  sataData: { name: 'SATA veri kablosu', short: 'SATA veri', detail: 'SATA SSD veri', color: '#38bdf8' },
};

const PORT_LABELS = {
  atx24: '24-pin ATX güç portu (anakart)',
  cpu8: '8-pin CPU güç portu (anakart)',
  gpu: 'PCIe güç portu (ekran kartı)',
  sataPower: 'SATA güç portu (SSD)',
  sataData: 'SATA veri portu (SSD)',
};

export function cableBaseName(key) {
  return String(key || '').split(':')[0];
}

export function describeCable(key) {
  const base = cableBaseName(key);
  const idx = Number(String(key).split(':')[1] ?? 0);
  const info = CABLE_LABELS[base] || { name: 'Kablo', short: 'Kablo', detail: '', color: '#38bdf8' };
  if (base === 'gpu') return { ...info, detail: `GPU #${idx + 1} güç`, name: `${info.name} (GPU #${idx + 1})` };
  if (base === 'sataPower') return { ...info, detail: `SATA #${idx + 1} güç`, name: `${info.name} (SATA #${idx + 1})` };
  if (base === 'sataData') return { ...info, detail: `SATA #${idx + 1} veri`, name: `${info.name} (SATA #${idx + 1})` };
  return info;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function boxAround(pos, half) {
  const hx = Array.isArray(half) ? half[0] : half;
  const hy = Array.isArray(half) ? half[1] : half;
  const hz = Array.isArray(half) ? half[2] : half;
  return {
    min: [pos[0] - hx, pos[1] - hy, pos[2] - hz],
    max: [pos[0] + hx, pos[1] + hy, pos[2] + hz],
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class AssemblyController {
  constructor({ scene, canvas, camera, cameraController, pcManager, economy, hud }) {
    this.scene = scene;
    this.canvas = canvas;
    this.camera = camera;
    this.cameraController = cameraController;
    this.pcManager = pcManager;
    this.economy = economy;
    this.hud = hud;

    this.rig = new AssemblyRig(scene);
    this.active = false;
    this.pcId = null;
    this.pc = null;
    this.builder = null;
    this.drag = null;
    this.orbit = null;
    this.rmb = null;
    this.biosOpen = false;
    this._mutating = false;
    this._rafPending = false;

    this.hover = { target: null, pick: null };
    this.hoverTargetId = null;
    this.hoverPickKey = null;

    this.pointer = {
      clientX: 0,
      clientY: 0,
      ndcX: 0,
      ndcY: 0,
      inCanvas: false,
      has: false,
    };

    this._raycaster = new THREE.Raycaster();
    this._dragPlane = new THREE.Plane();
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpV3 = new THREE.Vector3();

    // Geri çağrılar (Game tarafından atanır)
    this.onExit = null;
    this.onOpenApp = null;
    this.onCameraReset = null;

    this._dom = this._collectDom();
    this._bindDom();
    this._bindGlobalEvents();
  }

  /* ---------------------------------------------------------------- */
  /* DOM                                                              */
  /* ---------------------------------------------------------------- */

  _collectDom() {
    const byId = (id) => document.getElementById(id);
    return {
      overlay: byId('assembly-overlay'),
      pcName: byId('assembly-pc-name'),
      progressFill: byId('assembly-progress-fill'),
      progressText: byId('assembly-progress-text'),
      checklist: byId('assembly-checklist'),
      tray: byId('assembly-tray'),
      cables: byId('assembly-cables'),
      dock: byId('assembly-dock'),
      tooltip: byId('assembly-tooltip'),
      hintbar: byId('assembly-hintbar'),
      bios: byId('bios-overlay'),
      biosBody: byId('bios-body'),
      btnExit: byId('btn-assembly-exit'),
      btnCamera: byId('btn-assembly-camera'),
      btnPcManage: byId('btn-assembly-pcmanage'),
      btnBiosClose: byId('btn-bios-close'),
      btnBiosPowerOff: byId('btn-bios-poweroff'),
    };
  }

  _bindDom() {
    const d = this._dom;
    if (d.btnExit) d.btnExit.addEventListener('click', () => this.onExit && this.onExit());
    if (d.btnCamera) d.btnCamera.addEventListener('click', () => this.onCameraReset && this.onCameraReset());
    if (d.btnPcManage) {
      d.btnPcManage.addEventListener('click', () => this.onOpenApp && this.onOpenApp('pc', { pcId: this.pcId, mode: 'detail' }));
    }
    if (d.btnBiosClose) d.btnBiosClose.addEventListener('click', () => this.closeBios());
    if (d.btnBiosPowerOff) {
      d.btnBiosPowerOff.addEventListener('click', () => {
        this.closeBios();
        if (this.pc && this.pc.powerOn) {
          this._mutate(() => this.pcManager.setPower(this.pcId, false));
          this._refreshAll();
        }
      });
    }

    const wheelScroll = (el) => {
      if (!el) return;
      el.addEventListener(
        'wheel',
        (event) => {
          if (el.scrollWidth <= el.clientWidth + 4) return;
          const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
          const before = el.scrollLeft;
          el.scrollLeft += delta;
          if (el.scrollLeft !== before) event.preventDefault();
        },
        { passive: false }
      );
    };
    wheelScroll(d.tray);
    wheelScroll(d.cables);
    if (d.tray) {
      d.tray.addEventListener('pointerdown', (event) => {
        const card = event.target.closest && event.target.closest('.tray-part');
        if (!card) return;
        event.preventDefault();
        event.stopPropagation();
        this.beginTrayDrag(card.dataset.partId, event);
      });
    }
    if (d.cables) {
      d.cables.addEventListener('pointerdown', (event) => {
        const chip = event.target.closest && event.target.closest('.cable-chip');
        if (!chip) return;
        event.preventDefault();
        event.stopPropagation();
        this.beginCableDrag(chip.dataset.cableKey, event);
      });
    }
  }

  _bindGlobalEvents() {
    this._onCanvasPointerDown = this._onCanvasPointerDown.bind(this);
    this._onCanvasMouseDown = this._onCanvasMouseDown.bind(this);
    this._onCanvasContextMenu = this._onCanvasContextMenu.bind(this);
    this._onCanvasWheel = this._onCanvasWheel.bind(this);
    this._onWindowPointerMove = this._onWindowPointerMove.bind(this);
    this._onWindowPointerUp = this._onWindowPointerUp.bind(this);
    this._onWindowMouseMove = this._onWindowMouseMove.bind(this);
    this._onWindowMouseUp = this._onWindowMouseUp.bind(this);
    this._onKeyDownCapture = this._onKeyDownCapture.bind(this);

    this.canvas.addEventListener('pointerdown', this._onCanvasPointerDown);
    this.canvas.addEventListener('contextmenu', this._onCanvasContextMenu);
    window.addEventListener('contextmenu', this._onCanvasContextMenu, true);
    this.canvas.addEventListener('wheel', this._onCanvasWheel, { passive: false });
    window.addEventListener('pointermove', this._onWindowPointerMove);
    window.addEventListener('pointerup', this._onWindowPointerUp);
    window.addEventListener('mousedown', this._onCanvasMouseDown);
    window.addEventListener('mousemove', this._onWindowMouseMove);
    window.addEventListener('mouseup', this._onWindowMouseUp);
    window.addEventListener('keydown', this._onKeyDownCapture, true);

    this.pcManager.onChange((event) => this._onManagerEvent(event));
  }

  _onManagerEvent(event) {
    if (!this.active || this._mutating) return;
    if (event.type === 'save-loaded' || event.type === 'pc-created' || event.type === 'pc-sold') {
      // Bu PC artık yoksa oturumu kapat
      if (!this.pcManager.getPC(this.pcId)) {
        this.onExit && this.onExit();
        return;
      }
      this._refreshAll();
      return;
    }
    if (event.type === 'inventory-changed') {
      this._renderTray();
      return;
    }
    if (event.type === 'pc-changed' && event.pcId === this.pcId) {
      const reason = event.reason || '';
      if (reason === 'power') {
        this._renderHeader();
        this._rebuildRig();
        this._updateTooltip();
      } else {
        this._refreshAll();
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Oturum                                                           */
  /* ---------------------------------------------------------------- */

  enter(pcId) {
    const pc = this.pcManager.getPC(pcId);
    const builder = pc ? this.pcManager.getBuilder(pcId) : null;
    if (!pc || !builder) return false;

    this.active = true;
    this.pcId = pcId;
    this.pc = pc;
    this.builder = builder;
    this.drag = null;
    this.orbit = null;
    this.rmb = null;
    this.biosOpen = false;
    this.hover = { target: null, pick: null };
    this.hoverTargetId = null;
    this.hoverPickKey = null;
    this.pointer.inCanvas = false;
    this.pointer.has = false;

    ensureAssembly(pc);
    // Elle montaj başlarken güç güvenli biçimde kapalı olmalı
    if (pc.powerOn) {
      this._mutate(() => {
        pc.powerOn = false;
        builder.setPower(false);
      });
    }
    builder.applyCoverState(pc.assembly.cover);

    document.body.classList.add('assembly-active');
    if (this._dom.overlay) {
      this._dom.overlay.classList.remove('is-hidden');
      this._dom.overlay.setAttribute('aria-hidden', 'false');
    }
    this.closeBios(false);
    this.rig.setActive(true);
    this.rig.sync(builder.group);
    this._refreshAll();
    this._renderHeader();
    return true;
  }

  exit() {
    if (!this.active) return;
    this.cancelDrag({ silent: true });
    this.orbit = null;
    this.rmb = null;
    this.closeBios(false);

    // Çıkışta bilgisayar daima güvenli biçimde kapatılır
    const pc = this.pc;
    if (pc && pc.powerOn) {
      const pcId = this.pcId;
      this._mutate(() => this.pcManager.setPower(pcId, false));
    }

    this.active = false;
    this.pc = null;
    this.builder = null;
    this.pcId = null;
    this.hover = { target: null, pick: null };
    this.hoverTargetId = null;
    this.hoverPickKey = null;

    this.rig.setActive(false);
    this.rig.clearTargets();
    document.body.classList.remove('assembly-active', 'assembly-dragging', 'assembly-cable-drag');
    if (this._dom.overlay) {
      this._dom.overlay.classList.add('is-hidden');
      this._dom.overlay.setAttribute('aria-hidden', 'true');
    }
    this._hideTooltip();
    if (this._dom.tray) this._dom.tray.classList.remove('is-drop-target');
  }

  /* ---------------------------------------------------------------- */
  /* Kare güncellemesi / kamera yardımcıları                          */
  /* ---------------------------------------------------------------- */

  update(dt) {
    if (!this.active || !this.builder) return;
    this.rig.sync(this.builder.group);
    this.rig.update(dt, this.builder.elapsed ?? 0);
  }

  orbitCamera(dx, dy) {
    this.cameraController.orbitAssembly(dx, dy);
  }

  zoomCamera(wheel) {
    this.cameraController.zoomAssembly(wheel);
  }

  /** Escape: önce sürüklemeyi iptal eder, sonra BIOS'u kapatır. Tükettiyse true. */
  handleEscape() {
    if (this.drag) {
      this.cancelDrag({ silent: false, message: 'Sürükleme iptal edildi.' });
      return true;
    }
    if (this.biosOpen) {
      this.closeBios();
      return true;
    }
    return false;
  }

  get isDragging() {
    return Boolean(this.drag);
  }

  /* ---------------------------------------------------------------- */
  /* Debug / test yardımcıları                                        */
  /* ---------------------------------------------------------------- */

  _projectLocal(local) {
    this.camera.updateMatrixWorld();
    this.rig.root.updateMatrixWorld(true);
    const world = this.rig.localToWorld(local[0], local[1], local[2], new THREE.Vector3());
    const v = world.clone().project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: Math.round(rect.left + (v.x * 0.5 + 0.5) * rect.width),
      y: Math.round(rect.top + (-v.y * 0.5 + 0.5) * rect.height),
      ndc: { x: v.x, y: v.y, z: v.z },
      inFront: v.z > -1 && v.z < 1,
    };
  }

  /** Görünür bir hedef işaretinin ekran koordinatı (test / erişilebilirlik). */
  getTargetScreen(id) {
    if (!this.active) return null;
    const spec = this.rig.targets.find((t) => t.id === id);
    if (!spec) return null;
    const p = this._projectLocal(spec._center);
    return { ...p, visible: Boolean(spec._group && spec._group.visible), label: spec.label || '' };
  }

  /** Monte parçanın vurgu kutusu merkezinin ekran koordinatı. */
  getPartScreen(key) {
    if (!this.active) return null;
    const spec = this.rig.picks.find((p) => p.key === key);
    if (!spec) return null;
    const p = this._projectLocal(spec._center);
    return { ...p, label: spec.label || '' };
  }

  /** Çekmecedeki bir parçanın bırakılacağı montaj noktasının ekran koordinatı (test / erişilebilirlik). */
  getSlotScreen(slot, partId = null) {
    if (!this.active) return null;
    const pc = this._ensure();
    if (!pc) return null;
    const part = partId ? getPart(partId) : null;
    const snap = this._computeSnapForPart(slot, part || { slot, sticks: 1 }, pc);
    const p = this._projectLocal(snap.anchor);
    return { ...p, anchor: snap.anchor };
  }

  getDebugState() {
    if (!this.active || !this.pc) {
      return { active: false };
    }
    const pc = this.pc;
    const progress = getAssemblyProgress(pc);
    const drag = this.drag
      ? {
          kind: this.drag.kind,
          slot: this.drag.slot || null,
          index: this.drag.index ?? null,
          partId: this.drag.partId || null,
          key: this.drag.key || null,
          label: this.drag.label || '',
          rotStep: this.drag.rotStep ?? null,
          snapped: Boolean(this.drag.snapped),
          valid:
            this.drag.kind === 'part'
              ? Boolean(this.drag.snapped && this.drag.rotationValid && this.drag.precheckOk && this.drag.checkOk)
              : null,
          ghost: this.drag.ghostPos ? [...this.drag.ghostPos] : null,
          liveMessage: this.drag.liveMessage || '',
          targetPort: this.drag.targetPort ? this.drag.targetPort.key : null,
          wrongPort: Boolean(this.drag.wrongPort),
          blockers: this.drag.blockers ? [...this.drag.blockers] : null,
        }
      : null;
    return {
      active: true,
      pcId: this.pcId,
      cover: pc.assembly.cover,
      powerOn: Boolean(pc.powerOn),
      biosOpen: this.biosOpen,
      dragging: drag,
      hoverTarget: this.hoverTargetId,
      hoverPick: this.hoverPickKey,
      progress,
      issues: getAssemblyIssues(pc),
      checklist: getAssemblyChecklist(pc),
      targets: this.rig.targets
        .filter((t) => t._group && t._group.visible)
        .map((t) => ({ id: t.id, kind: t.kind, label: t.label, center: t._center })),
      picks: this.rig.picks.map((p) => ({ key: p.key, slot: p.slot, index: p.index ?? null, label: p.label })),
      tray: [...(this._dom.tray?.querySelectorAll('.tray-part') || [])].map((el) => ({
        partId: el.dataset.partId,
        count: el.dataset.qty,
      })),
      cables: [...(this._dom.cables?.querySelectorAll('.cable-chip') || [])].map((el) => el.dataset.cableKey),
      ghost: this.rig.ghost ? this.rig.ghost.group.position.toArray() : null,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Toast / yardımcı                                                 */
  /* ---------------------------------------------------------------- */

  _toast(message, tone = 'info', duration = 3200) {
    if (message) this.hud?.showToast(message, { tone, duration });
  }

  _mutate(fn) {
    this._mutating = true;
    let result;
    try {
      result = fn();
    } finally {
      this._mutating = false;
    }
    return result;
  }

  _ensure() {
    if (!this.active) return null;
    this.pc = this.pcManager.getPC(this.pcId);
    if (!this.pc) return null;
    if (!this.builder) this.builder = this.pcManager.getBuilder(this.pcId);
    ensureAssembly(this.pc);
    return this.pc;
  }
  /* ---------------------------------------------------------------- */
  /* Veri yardımcıları                                                */
  /* ---------------------------------------------------------------- */

  _cpuPhase(cpu, sock) {
    if (!cpu) return null;
    if (cpu.socketPhase) return cpu.socketPhase;
    if (!sock.leverUp && cpu.leverDown) return 'locked';
    if (sock.leverUp && sock.coverOpen && !cpu.leverDown) return 'placed';
    if (sock.leverUp && !sock.coverOpen && !cpu.leverDown) return 'closed';
    return 'locked';
  }

  /** Bağlanması gereken tüm kablolar (bağlı olsun ya da olmasın). */
  _cableRequirements(pc, asm) {
    const c = pc.components || {};
    const out = [];
    const psu = asm.psu;
    const hasBoard = Boolean(c.motherboard && asm.board);
    if (psu) {
      if (hasBoard) out.push({ key: 'atx24', connected: Boolean(psu.cables?.atx24) });
      if (hasBoard && c.cpu && asm.cpu) out.push({ key: 'cpu8', connected: Boolean(psu.cables?.cpu8) });
      (asm.gpus || []).forEach((g, gi) => {
        if (g.powerRequired) out.push({ key: `gpu:${gi}`, connected: Boolean(g.powerConnected) });
      });
    }
    (asm.storage || []).forEach((st, si) => {
      if (st.form !== 'sata') return;
      out.push({ key: `sataData:${si}`, connected: Boolean(st.dataConnected) });
      if (psu) out.push({ key: `sataPower:${si}`, connected: Boolean(st.powerConnected) });
    });
    return out;
  }

  /**
   * Kasa içindeki gerçek kablo portları. Portlar yalnızca ilgili donanım
   * takılıysa vardır; yanlış porta bırakılan kablo reddedilir.
   */
  _portDefinitions(pc, asm) {
    const c = pc.components || {};
    const ports = [];
    const hasPsu = Boolean(asm.psu);
    const hasBoard = Boolean(c.motherboard && asm.board);

    if (hasBoard) {
      ports.push({
        id: 'port-atx24',
        key: 'atx24',
        base: 'atx24',
        label: '24-pin ATX güç portu',
        pos: [-0.058, 0.315, 0.112],
        half: [0.03, 0.04, 0.032],
        connected: Boolean(asm.psu?.cables?.atx24),
        pending: hasPsu,
        undoHover: ['motherboard', 'psu'],
        color: '#fbbf24',
      });
      if (c.cpu && asm.cpu) {
        ports.push({
          id: 'port-cpu8',
          key: 'cpu8',
          base: 'cpu8',
          label: '8-pin CPU güç portu',
          pos: [-0.068, 0.424, -0.018],
          half: [0.028, 0.026, 0.03],
          connected: Boolean(asm.psu?.cables?.cpu8),
          pending: hasPsu,
          undoHover: ['motherboard', 'psu'],
          color: '#f59e0b',
        });
      }
    }

    (asm.gpus || []).forEach((g, gi) => {
      if (!g.powerRequired) return;
      const geom = gpuGeometry(gi, asm.gpus.length);
      ports.push({
        id: `port-gpu-${gi}`,
        key: `gpu:${gi}`,
        base: 'gpu',
        label: `PCIe güç portu (GPU #${gi + 1})`,
        pos: geom.power,
        half: [0.03, 0.028, 0.032],
        connected: Boolean(g.powerConnected),
        pending: hasPsu,
        undoHover: [`gpu:${gi}`, 'psu'],
        color: '#fb7185',
      });
    });

    (asm.storage || []).forEach((st, si) => {
      if (st.form !== 'sata') return;
      const sp = sataPorts(st.bay);
      ports.push({
        id: `port-sata-data-${si}`,
        key: `sataData:${si}`,
        base: 'sataData',
        label: `SATA veri portu (SATA #${si + 1})`,
        pos: sp.data,
        half: [0.022, 0.019, 0.022],
        connected: Boolean(st.dataConnected),
        pending: true,
        undoHover: [`storage:${si}`, 'motherboard'],
        color: '#38bdf8',
      });
      ports.push({
        id: `port-sata-power-${si}`,
        key: `sataPower:${si}`,
        base: 'sataPower',
        label: `SATA güç portu (SATA #${si + 1})`,
        pos: sp.power,
        half: [0.022, 0.019, 0.022],
        connected: Boolean(st.powerConnected),
        pending: hasPsu,
        undoHover: [`storage:${si}`, 'psu'],
        color: '#f59e0b',
      });
    });

    return ports;
  }

  /** Çekmeceden sürüklenen parçanın montaj noktası ve hayalet görünümü. */
  _computeSnapForPart(slot, part, pc) {
    const c = pc.components || {};
    const ctx = {};
    let anchor;
    let info = {};
    switch (slot) {
      case 'motherboard':
        anchor = [...BOARD_ANCHOR];
        break;
      case 'cpu':
        anchor = [...CPU_ANCHOR];
        break;
      case 'cooler':
        anchor = [...COOLER_ANCHOR];
        break;
      case 'ram': {
        const sticks = Math.max(1, part.sticks || 1);
        const installed = (c.ram || []).reduce((sum, id) => sum + Math.max(1, getPart(id)?.sticks || 1), 0);
        const start = Math.min(installed, RAM_SLOT_COUNT - 1);
        anchor = ramKitAnchor(start, sticks);
        ctx.sticks = sticks;
        info = { start, sticks };
        break;
      }
      case 'gpu': {
        const gi = (c.gpu || []).length;
        anchor = gpuInstallAnchor(gi);
        info = { gpuIndex: gi };
        break;
      }
      case 'psu':
        anchor = [...PSU_ANCHOR];
        break;
      case 'storage': {
        const form = part.form === 'sata' ? 'sata' : 'm2';
        const layout = storageLayout(c);
        const used = layout.filter((e) => e.form === form).map((e) => e.bay);
        const bay = used.length > 0 ? Math.max(...used) + 1 : 0;
        ctx.form = form;
        if (form === 'm2') ctx.m2Length = m2Length(Math.min(bay, 1));
        anchor = storageAnchor(form, Math.min(bay, 1));
        info = { form, bay };
        break;
      }
      case 'fans': {
        const idx = (c.fans || []).length;
        anchor = fanSlotAnchor(Math.min(idx, 5));
        info = { slotIndex: idx };
        break;
      }
      default:
        anchor = [0, 0.25, 0];
    }
    const spec = ghostSpec(part, ctx);
    return { anchor, spec, ctx, info };
  }

  _pickByKey(key) {
    return this.rig.picks.find((p) => p.key === key) || null;
  }

  _installedAnchor(pick) {
    const pc = this._ensure();
    if (!pc) return [0, 0.25, 0];
    const asm = pc.assembly;
    switch (pick.slot) {
      case 'motherboard':
        return [...BOARD_ANCHOR];
      case 'cpu':
        return [...CPU_ANCHOR];
      case 'cooler':
        return [...COOLER_ANCHOR];
      case 'ram': {
        const kit = asm.ramKits?.[pick.index];
        return kit ? ramKitAnchor(kit.start, kit.sticks) : [-0.058, 0.342, 0.058];
      }
      case 'gpu': {
        const geom = gpuGeometry(pick.index, asm.gpus.length);
        return [-0.03, geom.y, 0.032];
      }
      case 'psu':
        return [...PSU_ANCHOR];
      case 'storage': {
        const st = asm.storage?.[pick.index];
        return st ? storageAnchor(st.form, st.bay) : [0.084, 0.087, 0.108];
      }
      case 'fans': {
        const fan = asm.fans?.[pick.index];
        return fanSlotAnchor(fan?.slotIndex ?? pick.index);
      }
      default:
        return [0, 0.25, 0];
    }
  }

  _ghostSpecForPick(pick) {
    const pc = this._ensure();
    const asm = pc.assembly;
    const c = pc.components || {};
    const slot = pick.slot;
    const partId = slot === 'gpu' ? c.gpu?.[pick.index] : slot === 'ram' ? c.ram?.[pick.index] : slot === 'storage' ? c.storage?.[pick.index] : slot === 'fans' ? c.fans?.[pick.index] : c[slot];
    const part = getPart(partId);
    if (!part) return null;
    const ctx = {};
    if (slot === 'ram') ctx.sticks = Math.max(1, asm.ramKits?.[pick.index]?.sticks || part.sticks || 1);
    if (slot === 'storage') {
      const st = asm.storage?.[pick.index];
      ctx.form = st?.form || 'm2';
      if (ctx.form === 'm2') ctx.m2Length = m2Length(st?.bay ?? 0);
    }
    return { part, spec: ghostSpec(part, ctx) };
  }

  _removalBlockers(slot, index) {
    const pc = this._ensure();
    if (!pc) return [];
    switch (slot) {
      case 'motherboard':
        return getBoardRemovalBlockers(pc);
      case 'cpu':
        return getCpuRemovalBlockers(pc);
      case 'cooler':
        return getCoolerRemovalBlockers(pc);
      case 'ram':
        return getRamRemovalBlockers(pc, index);
      case 'gpu':
        return getGpuRemovalBlockers(pc, index);
      case 'psu':
        return getPsuRemovalBlockers(pc);
      case 'storage':
        return getStorageRemovalBlockers(pc, index);
      case 'fans':
        return getFanRemovalBlockers(pc, index);
      default:
        return [];
    }
  }
  /* ---------------------------------------------------------------- */
  /* Rig kurulumu (hedef işaretleri + monte parça vurguları)           */
  /* ---------------------------------------------------------------- */

  _decorateCable(base) {
    return (CABLE_LABELS[base] || { short: 'Kablo' }).short;
  }

  _rebuildRig() {
    const pc = this._ensure();
    if (!pc) return;
    const asm = ensureAssembly(pc);
    const c = pc.components || {};
    const hover = this.hoverPickKey;
    const cableDragKey = this.drag && this.drag.kind === 'cable' ? this.drag.key : null;
    const cover = asm.cover;
    const coverOpen = cover !== 'closed';

    this.rig.clearTargets();
    this.rig.sync(this.builder.group);

    const add = (spec) =>
      this.rig.addTarget({
        pulse: spec.pulse !== undefined ? spec.pulse : true,
        hitPad: spec.hitPad ?? 1.7,
        ...spec,
      });
    const addPick = (spec) => this.rig.addPick(spec);

    const screwTarget = (id, pos, tight, labels, fn, opts = {}) => {
      const visible = tight
        ? opts.undoWhen
          ? opts.undoWhen()
          : true
        : opts.pendingWhen
          ? opts.pendingWhen()
          : true;
      if (!visible) return;
      add({
        id,
        kind: opts.kind || 'screw',
        label: tight ? labels[1] : labels[0],
        detail: opts.detail || (tight ? 'Sökmek için tıkla (vida gevşer)' : 'Sıkmak için tıkla'),
        color: tight ? '#60a5fa' : opts.color || '#fbbf24',
        box: boxAround(pos, opts.half ?? 0.0085),
        pulse: !tight,
        opacity: tight ? 0.16 : 0.26,
        hitPad: opts.hitPad ?? 2.3,
        onActivate: fn,
      });
    };

    /* --- Güç düğmesi (her zaman erişilebilir) --- */
    add({
      id: 'power-button',
      kind: 'power',
      label: pc.powerOn ? 'Gücü kapat' : 'Güç düğmesine bas',
      detail: pc.powerOn ? 'Sistemi kapat' : 'Montaj bittiyse sistemi başlat',
      color: pc.powerOn ? '#f87171' : '#22d3ee',
      box: POWER_BUTTON_HIGHLIGHT,
      pulse: !pc.powerOn,
      opacity: pc.powerOn ? 0.32 : 0.18,
      hitPad: 1.3,
      onActivate: () => this._actPowerButton(),
    });

    /* --- Yan cam kapak --- */
    if (cover === 'closed') {
      add({
        id: 'cover-handle-open',
        kind: 'cover',
        label: 'Yan cam kapağı aç',
        detail: 'Menteşeli cam paneli aç',
        color: '#38bdf8',
        box: boxAround(COVER_HANDLE_POS, [0.024, 0.06, 0.028]),
        hitPad: 1.35,
        onActivate: () => this._actCoverOpen(),
      });
    } else if (cover === 'open') {
      COVER_SCREW_POS.forEach((pos, i) => {
        const tight = Boolean(asm.coverScrews[i]);
        add({
          id: `cover-screw-${i}`,
          kind: 'cover-screw',
          label: tight ? `Kapak vidası ${i + 1}: sök` : `Kapak vidası ${i + 1}: sık`,
          detail: tight ? 'Kapağı çıkarmak için gevşet' : 'Kapağı kapatmak için sık',
          color: tight ? '#60a5fa' : '#fbbf24',
          box: boxAround(pos, [0.0085, 0.0085, 0.0085]),
          pulse: !tight,
          opacity: tight ? 0.2 : 0.26,
          hitPad: 2.3,
          onActivate: () => this._actCoverScrew(i),
        });
      });
      add({
        id: 'cover-handle-close',
        kind: 'cover',
        label: 'Yan cam kapağı kapat',
        detail: 'Menteşe üzerinde kapat',
        color: '#38bdf8',
        box: boxAround(COVER_HANDLE_POS, [0.024, 0.06, 0.028]),
        hitPad: 1.35,
        onActivate: () => this._actCoverClose(),
      });
      if (asm.coverScrews.every((s) => !s)) {
        add({
          id: 'cover-remove',
          kind: 'cover',
          label: 'Cam kapağı çıkar',
          detail: 'Kapağı menteşeden kaldır',
          color: '#f97316',
          box: boxAround(COVER_REMOVE_POS, [0.018, 0.072, 0.048]),
          hitPad: 1.3,
          onActivate: () => this._actCoverRemove(),
        });
      }
    } else {
      add({
        id: 'cover-attach',
        kind: 'cover',
        label: 'Cam kapağı menteşeye tak',
        detail: 'Kapağı menteşe yuvasına oturt',
        color: '#38bdf8',
        box: boxAround(COVER_ATTACH_POS, [0.02, 0.075, 0.045]),
        hitPad: 1.4,
        onActivate: () => this._actCoverAttach(),
      });
    }

    /* --- Kapak açıkken iç donanım hedefleri --- */
    if (coverOpen) {
      /* Arka PCIe yuva kapakları */
      for (let row = 0; row < PCIE_COVER_COUNT; row++) {
        if (asm.pcieCoversRemoved[row]) continue;
        add({
          id: `pcie-cover-${row}`,
          kind: 'pcie-cover',
          label: `PCIe yuva kapağı ${row + 1}: sök`,
          detail: 'Arka panelden ekran kartı için aç',
          color: '#f97316',
          box: pcieCoverHighlight(row),
          hitPad: 1.2,
          opacity: 0.16,
          onActivate: () => this._actPcieCover(row),
        });
      }

      /* Anakart vidaları */
      if (asm.board) {
        BOARD_SCREW_POS.forEach((pos, i) => {
          const tight = Boolean(asm.board.screws[i]);
          screwTarget(
            `board-screw-${i}`,
            pos,
            tight,
            [`Anakart vidası ${i + 1}/6: sık`, `Anakart vidası ${i + 1}/6: sök`],
            () => this._actBoardScrew(i),
            { undoWhen: () => hover === 'motherboard', half: 0.009, color: '#34d399' }
          );
        });
      }

      const secured = Boolean(asm.board && isBoardSecured(asm));

      /* CPU soket kapağı / kolu / termal macun */
      if (secured && !asm.cooler) {
        const sock = asm.cpuSocket;
        const cpuEntry = asm.cpu;
        const hoverCpu = hover === 'cpu';
        if (!cpuEntry) {
          if (!sock.leverUp) {
            add({
              id: 'cpu-lever',
              kind: 'cpu-lever',
              label: 'CPU soket kolunu kaldır',
              detail: 'Kilidi açmak için kolu yukarı kaldır',
              color: '#fbbf24',
              box: boxAround(CPU_LEVER_POS, [0.017, 0.018, 0.024]),
              hitPad: 1.7,
              onActivate: () => this._actCpuLever(),
            });
          } else if (!sock.coverOpen) {
            add({
              id: 'cpu-cover',
              kind: 'cpu-cover',
              label: 'CPU soket kapağını aç',
              detail: 'Metal kapağı menteşeden kaldır',
              color: '#fbbf24',
              box: boxAround(CPU_COVER_POS, [0.018, 0.018, 0.024]),
              hitPad: 1.7,
              onActivate: () => this._actCpuCover(),
            });
          }
        } else {
          const phase = this._cpuPhase(cpuEntry, sock);
          if (phase === 'placed') {
            add({
              id: 'cpu-cover',
              kind: 'cpu-cover',
              label: 'CPU soket kapağını kapat',
              detail: 'CPU’yu sabitlemek için kapağı indir',
              color: '#fbbf24',
              box: boxAround(CPU_COVER_POS, [0.018, 0.018, 0.024]),
              hitPad: 1.7,
              onActivate: () => this._actCpuCover(),
            });
          } else if (phase === 'closed') {
            add({
              id: 'cpu-lever',
              kind: 'cpu-lever',
              label: 'CPU soket kolunu indir (kilitle)',
              detail: 'Kolu indirerek CPU’yu kilitle',
              color: '#fbbf24',
              box: boxAround(CPU_LEVER_POS, [0.017, 0.018, 0.024]),
              hitPad: 1.7,
              onActivate: () => this._actCpuLever(),
            });
          } else if (phase === 'raising') {
            add({
              id: 'cpu-cover',
              kind: 'cpu-cover',
              label: 'CPU soket kapağını aç',
              detail: 'CPU’yu sökmek için kapağı kaldır',
              color: '#fbbf24',
              box: boxAround(CPU_COVER_POS, [0.018, 0.018, 0.024]),
              hitPad: 1.7,
              onActivate: () => this._actCpuCover(),
            });
          } else if (phase === 'locked' && hoverCpu) {
            add({
              id: 'cpu-lever',
              kind: 'cpu-lever',
              label: 'CPU soket kolunu kaldır (söküm)',
              detail: 'CPU’yu sökmek için kilidi aç',
              color: '#60a5fa',
              box: boxAround(CPU_LEVER_POS, [0.017, 0.018, 0.024]),
              pulse: false,
              opacity: 0.18,
              hitPad: 1.7,
              onActivate: () => this._actCpuLever(),
            });
          }
          if ((phase === 'closed' || phase === 'locked') && !cpuEntry.pasteApplied) {
            add({
              id: 'cpu-paste',
              kind: 'cpu-paste',
              label: 'Termal macun uygula',
              detail: 'CPU yüzeyine ince bir tabaka sür',
              color: '#fbbf24',
              box: boxAround(CPU_PASTE_POS, [0.019, 0.019, 0.019]),
              hitPad: 1.8,
              opacity: 0.22,
              onActivate: () => this._actCpuPaste(),
            });
          }
        }
      }

      /* Soğutucu */
      if (asm.cooler) {
        const cl = asm.cooler;
        const hoverCooler = hover === 'cooler';
        const part = getPart(cl.partId);
        if (!cl.bracketMounted || hoverCooler) {
          add({
            id: 'cooler-bracket',
            kind: 'cooler-bracket',
            label: cl.bracketMounted ? 'Montaj braketini sök' : 'Montaj braketini tak',
            detail: cl.bracketMounted ? 'Söküm için braketi çıkar' : 'Soğutucuyu sabitleyen braketi yerleştir',
            color: cl.bracketMounted ? '#60a5fa' : '#fbbf24',
            box: boxAround(COOLER_BRACKET_POS, [0.018, 0.013, 0.018]),
            pulse: !cl.bracketMounted,
            opacity: cl.bracketMounted ? 0.18 : 0.26,
            hitPad: 2,
            onActivate: () => this._actCoolerBracket(),
          });
        }
        if (cl.bracketMounted) {
          COOLER_SCREW_POS.forEach((pos, i) => {
            const tight = Boolean(cl.screws[i]);
            screwTarget(
              `cooler-screw-${i}`,
              pos,
              tight,
              [`Soğutucu vidası ${i + 1}/4: sık`, `Soğutucu vidası ${i + 1}/4: sök`],
              () => this._actCoolerScrew(i),
              { undoWhen: () => hoverCooler, half: 0.0085, hitPad: 2.3 }
            );
          });
          const allTight = cl.bracketMounted && (cl.screws || []).every(Boolean);
          const cablePos = coolerFanCablePos(part?.style || 'tower');
          if (cl.fanCable) {
            if (hoverCooler) {
              add({
                id: 'cooler-cable',
                kind: 'cooler-cable',
                label: 'Soğutucu fan kablosunu çıkar',
                detail: 'Anakart fan başlığından ayır',
                color: '#60a5fa',
                box: boxAround(cablePos, [0.013, 0.013, 0.013]),
                pulse: false,
                opacity: 0.2,
                hitPad: 2,
                onActivate: () => this._actCoolerCable(),
              });
            }
          } else if (allTight) {
            add({
              id: 'cooler-cable',
              kind: 'cooler-cable',
              label: 'Soğutucu fan kablosunu bağla',
              detail: 'Fan kablosunu anakart CPU_FAN başlığına tak',
              color: '#38bdf8',
              box: boxAround(cablePos, [0.013, 0.013, 0.013]),
              hitPad: 2,
              onActivate: () => this._actCoolerCable(),
            });
          }
        }
      }

      /* RAM mandalları */
      (asm.ramKits || []).forEach((kit, ki) => {
        const hoverKit = hover === `ram:${ki}`;
        for (let s = 0; s < kit.sticks; s++) {
          const slot = kit.start + s;
          const closed = asm.ramLatchesClosed[slot] !== false;
          if (closed && !hoverKit) continue;
          add({
            id: `ram-latch-${slot}`,
            kind: 'ram-latch',
            label: closed ? `RAM yuvası ${slot + 1} mandalını aç` : `RAM yuvası ${slot + 1} mandalını kapat`,
            detail: closed ? 'Söküm için mandalı aç' : 'RAM modülünü kilitle',
            color: closed ? '#60a5fa' : '#fbbf24',
            box: boxAround(ramLatchPos(slot), [0.011, 0.012, 0.011]),
            pulse: !closed,
            opacity: closed ? 0.18 : 0.26,
            hitPad: 2,
            onActivate: () => this._actRamLatch(slot),
          });
        }
      });

      /* Ekran kartları */
      (asm.gpus || []).forEach((g, gi) => {
        const geom = gpuGeometry(gi, asm.gpus.length);
        const hoverGpu = hover === `gpu:${gi}`;
        if (g.latchOpen || hoverGpu) {
          add({
            id: `gpu-latch-${gi}`,
            kind: 'gpu-latch',
            label: g.latchOpen ? `GPU #${gi + 1} yuva mandalını kapat` : `GPU #${gi + 1} yuva mandalını aç (söküm)`,
            detail: g.latchOpen ? 'Kartı yuvada kilitle' : 'Söküm için mandalı aç',
            color: g.latchOpen ? '#fbbf24' : '#60a5fa',
            box: boxAround(geom.latch, [0.012, 0.011, 0.011]),
            pulse: g.latchOpen,
            opacity: g.latchOpen ? 0.26 : 0.18,
            hitPad: 2.2,
            onActivate: () => this._actGpuLatch(gi),
          });
        }
        geom.screws.forEach((pos, si) => {
          const tight = Boolean(g.screws[si]);
          screwTarget(
            `gpu-screw-${gi}-${si}`,
            pos,
            tight,
            [`GPU #${gi + 1} braket vidası ${si + 1}/2: sık`, `GPU #${gi + 1} braket vidası ${si + 1}/2: sök`],
            () => this._actGpuScrew(gi, si),
            {
              undoWhen: () => hoverGpu,
              pendingWhen: () => !g.latchOpen || hoverGpu,
              half: 0.008,
              hitPad: 2.3,
            }
          );
        });
      });

      /* Güç kaynağı vidaları */
      if (asm.psu) {
        PSU_SCREW_POS.forEach((pos, i) => {
          const tight = Boolean(asm.psu.screws[i]);
          screwTarget(
            `psu-screw-${i}`,
            pos,
            tight,
            [`PSU vidası ${i + 1}/4: sık`, `PSU vidası ${i + 1}/4: sök`],
            () => this._actPsuScrew(i),
            { undoWhen: () => hover === 'psu', half: 0.009, hitPad: 2.3 }
          );
        });
      }

      /* Depolama yuvaları */
      (asm.storage || []).forEach((st, si) => {
        const hoverSt = hover === `storage:${si}`;
        if (st.form === 'sata') {
          sataScrewPositions(st.bay).forEach((pos, i) => {
            const tight = Boolean(st.screws[i]);
            screwTarget(
              `sata-screw-${si}-${i}`,
              pos,
              tight,
              [`SATA #${si + 1} yuva vidası ${i + 1}/2: sık`, `SATA #${si + 1} yuva vidası ${i + 1}/2: sök`],
              () => this._actStorageScrew(si, i),
              { undoWhen: () => hoverSt, half: 0.008, hitPad: 2.3 }
            );
          });
        } else {
          const tight = Boolean(st.screwTight);
          screwTarget(
            `m2-screw-${si}`,
            m2ScrewPos(st.bay),
            tight,
            [`M.2 #${si + 1} sabitleme vidası: sık`, `M.2 #${si + 1} sabitleme vidası: sök`],
            () => this._actM2Screw(si),
            { undoWhen: () => hoverSt, half: 0.008, hitPad: 2.3 }
          );
        }
      });

      /* Kasa fanları */
      (asm.fans || []).forEach((fan, fi) => {
        const slotIndex = fan.slotIndex ?? fi;
        const hoverFan = hover === `fans:${fi}`;
        fanScrewPositions(slotIndex).forEach((pos, i) => {
          const tight = Boolean(fan.screws[i]);
          screwTarget(
            `fan-screw-${fi}-${i}`,
            pos,
            tight,
            [`Fan #${fi + 1} vidası ${i + 1}/4: sık`, `Fan #${fi + 1} vidası ${i + 1}/4: sök`],
            () => this._actFanScrew(fi, i),
            { undoWhen: () => hoverFan, half: 0.0085, hitPad: 2.3 }
          );
        });
        const allTight = (fan.screws || []).every(Boolean);
        const cablePos = fanCablePos(slotIndex);
        if (fan.cableConnected) {
          if (hoverFan) {
            add({
              id: `fan-cable-${fi}`,
              kind: 'fan-cable',
              label: `Fan #${fi + 1} kablosunu çıkar`,
              detail: 'Anakart fan başlığından ayır',
              color: '#60a5fa',
              box: boxAround(cablePos, [0.013, 0.013, 0.013]),
              pulse: false,
              opacity: 0.2,
              hitPad: 2,
              onActivate: () => this._actFanCable(fi),
            });
          }
        } else if (allTight) {
          add({
            id: `fan-cable-${fi}`,
            kind: 'fan-cable',
            label: `Fan #${fi + 1} kablosunu bağla`,
            detail: 'Fan kablosunu anakarttaki fan başlığına tak',
            color: '#38bdf8',
            box: boxAround(cablePos, [0.013, 0.013, 0.013]),
            hitPad: 2,
            onActivate: () => this._actFanCable(fi),
          });
        }
      });

      /* Kablo portları (PSU, GPU, SATA) */
      const ports = this._portDefinitions(pc, asm);
      for (const port of ports) {
        let visible = false;
        let color = port.color;
        let label = port.label;
        let detail = '';
        if (cableDragKey) {
          visible = true;
          color = port.key === cableDragKey ? '#22c55e' : '#94a3b8';
          label = `${port.label} · ${this._decorateCable(port.base)}`;
          detail = port.key === cableDragKey ? 'Buraya bırak' : 'Bu porta uymaz';
        } else if (port.connected) {
          visible = port.undoHover.includes(hover);
          color = '#60a5fa';
          label = `${this._decorateCable(port.base)} sök · ${port.label}`;
          detail = 'Bağlı kabloyu çıkarmak için tıkla';
        } else {
          visible = Boolean(port.pending);
          color = port.color;
          label = `${port.label} · ${this._decorateCable(port.base)} bekle`;
          detail = 'Kabloyu çekmeceden sürükleyip bu porta bırak';
        }
        if (!visible) continue;
        add({
          id: port.id,
          kind: 'port',
          label,
          detail,
          color,
          box: boxAround(port.pos, port.half),
          pulse: !cableDragKey && !port.connected,
          opacity: cableDragKey ? (port.key === cableDragKey ? 0.42 : 0.16) : port.connected ? 0.2 : 0.26,
          hitPad: 1.5,
          data: { port },
          onActivate: () => this._onPortClick(port),
        });
      }
    }

    /* --- Monte parça tıklama/vurgu kutuları --- */
    if (coverOpen) {
      if (asm.board) {
        addPick({
          key: 'motherboard',
          slot: 'motherboard',
          label: getPart(asm.board.partId)?.name || 'Anakart',
          box: BOARD_HIGHLIGHT,
        });
      }
      if (asm.cpu) {
        addPick({
          key: 'cpu',
          slot: 'cpu',
          label: getPart(asm.cpu.partId)?.name || 'İşlemci',
          box: CPU_HIGHLIGHT,
        });
      }
      if (asm.cooler) {
        const style = getPart(asm.cooler.partId)?.style || 'tower';
        addPick({
          key: 'cooler',
          slot: 'cooler',
          label: getPart(asm.cooler.partId)?.name || 'Soğutucu',
          box: coolerHighlight(style),
        });
      }
      (asm.ramKits || []).forEach((kit, ki) => {
        addPick({
          key: `ram:${ki}`,
          slot: 'ram',
          index: ki,
          label: getPart(kit.partId)?.name || 'RAM',
          box: ramHighlight(kit.start, kit.sticks),
        });
      });
      (asm.gpus || []).forEach((g, gi) => {
        addPick({
          key: `gpu:${gi}`,
          slot: 'gpu',
          index: gi,
          label: getPart(g.partId)?.name || 'Ekran kartı',
          box: gpuGeometry(gi, asm.gpus.length).highlight,
        });
      });
      if (asm.psu) {
        addPick({
          key: 'psu',
          slot: 'psu',
          label: getPart(asm.psu.partId)?.name || 'Güç kaynağı',
          box: PSU_HIGHLIGHT,
        });
      }
      (asm.storage || []).forEach((st, si) => {
        addPick({
          key: `storage:${si}`,
          slot: 'storage',
          index: si,
          label: getPart(st.partId)?.name || 'Depolama',
          box: storageHighlight(st.form, st.bay),
        });
      });
      (asm.fans || []).forEach((fan, fi) => {
        addPick({
          key: `fans:${fi}`,
          slot: 'fans',
          index: fi,
          label: `${getPart(fan.partId)?.name || 'Fan'} · ${fanSlotLabel(fan.slotIndex ?? fi)}`,
          box: fanHighlight(fan.slotIndex ?? fi),
        });
      });
    }

    this._applyHoverHighlight();
  }

  _applyHoverHighlight() {
    const target = this.hoverTargetId
      ? this.rig.targets.find((t) => t.id === this.hoverTargetId && t._group && t._group.visible) || null
      : null;
    if (!target) this.hoverTargetId = null;
    const pick = this.hoverPickKey ? this.rig.picks.find((p) => p.key === this.hoverPickKey) || null : null;
    if (!pick) this.hoverPickKey = null;
    this.hover = { target, pick };
    let color = '#4ade80';
    if (pick) {
      const blockers = this._removalBlockers(pick.slot, pick.index);
      if (blockers.length > 0) color = '#f87171';
    }
    this.rig.setHover(target, pick, color);
  }

  /* ---------------------------------------------------------------- */
  /* Hedef eylemleri                                                  */
  /* ---------------------------------------------------------------- */

  _actPowerButton() {
    const pc = this._ensure();
    if (!pc) return;
    if (pc.powerOn) {
      this.closeBios(false);
      this._mutate(() => this.pcManager.setPower(this.pcId, false));
      this._toast('Bilgisayar kapatıldı.', 'info', 1800);
      this._refreshAll();
      return;
    }
    const validation = validateBuild(pc.components);
    if (!validation.valid) {
      const errs = validation.conflicts.length
        ? validation.conflicts.map((x) => x.message)
        : validation.missing.map((x) => x.message);
      this._toast(`Güç açılamadı: ${errs.slice(0, 2).join(' · ')}`, 'warn', 4400);
      return;
    }
    const issues = getAssemblyIssues(pc);
    if (issues.length > 0) {
      const more = issues.length > 3 ? ` · +${issues.length - 3} eksik` : '';
      this._toast(`Güç açılamadı — montaj tamamlanmadı: ${issues.slice(0, 3).join(' · ')}${more}`, 'warn', 4800);
      return;
    }
    const res = this._mutate(() => this.pcManager.setPower(this.pcId, true));
    if (!res.ok) {
      this._toast(`Güç açılamadı: ${(res.errors || []).slice(0, 2).join(' · ')}`, 'warn', 4400);
      return;
    }
    this._refreshAll();
    this._toast('Güç düğmesine basıldı — sistem POST yapıyor...', 'success', 2400);
    this.openBios();
  }

  _actCoverOpen() {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover !== 'closed') return;
    this._mutate(() => {
      pc.assembly.cover = 'open';
      this.builder.applyCoverState('open');
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cover' });
    });
    this._toast('Yan cam panel açıldı. İç donanım erişilebilir.', 'info', 2200);
    this._refreshAll();
  }

  _actCoverClose() {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover !== 'open') return;
    if (pc.assembly.coverScrews.some((s) => !s)) {
      this._toast('Kapağı kapatmadan önce 2 kapak vidasını da sık.', 'warn', 3200);
      return;
    }
    this._mutate(() => {
      pc.assembly.cover = 'closed';
      this.builder.applyCoverState('closed');
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cover' });
    });
    const remaining = getAssemblyIssues(pc);
    if (remaining.length > 0) {
      const more = remaining.length > 2 ? ` · +${remaining.length - 2} eksik` : '';
      this._toast(`Yan cam panel kapatıldı. Dikkat — montajda eksik var: ${remaining.slice(0, 2).join(' · ')}${more}`, 'warn', 4200);
    } else {
      this._toast('Yan cam panel kapatıldı. Vidalar sıkılı — güç düğmesine basmaya hazır.', 'success', 2600);
    }
    this._refreshAll();
  }

  _actCoverScrew(i) {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover !== 'open') return;
    this._mutate(() => {
      pc.assembly.coverScrews[i] = !pc.assembly.coverScrews[i];
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cover-screw' });
    });
    this.rig.screwFx(COVER_SCREW_POS[i], pc.assembly.coverScrews[i] ? '#7dd3fc' : '#fbbf24');
    this._refreshAll();
  }

  _actCoverRemove() {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover !== 'open') return;
    if (pc.assembly.coverScrews.some((s) => s)) {
      this._toast('Cam kapağı çıkarmak için iki kapak vidasını da sök.', 'warn', 3200);
      return;
    }
    this._mutate(() => {
      pc.assembly.cover = 'removed';
      this.builder.applyCoverState('removed');
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cover' });
    });
    this._toast('Cam panel menteşeden çıkarıldı. Kasada tam erişim var.', 'info', 2400);
    this._refreshAll();
  }

  _actCoverAttach() {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover !== 'removed') return;
    this._mutate(() => {
      pc.assembly.cover = 'open';
      this.builder.applyCoverState('open');
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cover' });
    });
    this._toast('Cam panel menteşeye takıldı; kapağı kapatabilirsin.', 'success', 2400);
    this._refreshAll();
  }

  _actPcieCover(row) {
    const pc = this._ensure();
    if (!pc || pc.assembly.cover === 'closed') return;
    if (pc.assembly.pcieCoversRemoved[row]) return;
    this._mutate(() => {
      pc.assembly.pcieCoversRemoved[row] = true;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-pcie-cover' });
    });
    this.rig.flashAt(PCIE_COVER_POS[row], '#f97316');
    this._toast(`PCIe yuva kapağı ${row + 1} söküldü.`, 'info', 1800);
    this._refreshAll();
  }

  _actBoardScrew(i) {
    const pc = this._ensure();
    if (!pc || !pc.assembly.board) return;
    const next = !pc.assembly.board.screws[i];
    this._mutate(() => {
      pc.assembly.board.screws[i] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-board-screw' });
    });
    this.rig.screwFx(BOARD_SCREW_POS[i]);
    if (next && pc.assembly.board.screws.every(Boolean)) {
      this._toast('Anakart 6 vida ile sabitlendi. CPU, RAM ve diğer parçalar artık monte edilebilir.', 'success', 3200);
    }
    this._refreshAll();
  }

  _actCpuLever() {
    const pc = this._ensure();
    if (!pc || !pc.assembly.board || pc.assembly.cooler) return;
    const asm = pc.assembly;
    const sock = asm.cpuSocket;
    const cpu = asm.cpu;
    if (!cpu) {
      if (sock.leverUp) return;
      this._mutate(() => {
        sock.leverUp = true;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-lever' });
      });
      this._toast('CPU soket kolu kaldırıldı. Şimdi soket kapağını aç.', 'info', 2400);
      this._refreshAll();
      return;
    }
    const phase = this._cpuPhase(cpu, sock);
    if (phase === 'closed') {
      this._mutate(() => {
        sock.leverUp = false;
        sock.coverOpen = false;
        cpu.leverDown = true;
        cpu.coverOpen = false;
        cpu.socketPhase = 'locked';
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-lock' });
      });
      this._toast('CPU soket kilidi indirildi. CPU sabitlendi.', 'success', 2400);
      this._refreshAll();
    } else if (phase === 'locked') {
      this._mutate(() => {
        sock.leverUp = true;
        sock.coverOpen = false;
        cpu.leverDown = false;
        cpu.socketPhase = 'raising';
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-unlock' });
      });
      this._toast('Soket kolu kaldırıldı. Şimdi soket kapağını açıp CPU’yu çıkarabilirsin.', 'info', 2800);
      this._refreshAll();
    } else if (phase === 'placed') {
      this._toast('Önce CPU soket kapağını kapat.', 'warn', 2400);
    } else {
      this._toast('Soket kolu zaten açık; CPU’yu çıkarmak için kapağı aç.', 'info', 2200);
    }
  }

  _actCpuCover() {
    const pc = this._ensure();
    if (!pc || !pc.assembly.board || pc.assembly.cooler) return;
    const asm = pc.assembly;
    const sock = asm.cpuSocket;
    const cpu = asm.cpu;
    if (!cpu) {
      if (!sock.leverUp) {
        this._toast('Soket kapağını açmadan önce CPU soket kolunu kaldır.', 'warn', 2800);
        return;
      }
      if (sock.coverOpen) return;
      this._mutate(() => {
        sock.coverOpen = true;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-cover' });
      });
      this._toast('CPU soket kapağı açıldı. İşlemciyi altın köşe işaretine hizalayarak bırak.', 'info', 3000);
      this._refreshAll();
      return;
    }
    const phase = this._cpuPhase(cpu, sock);
    if (phase === 'placed') {
      this._mutate(() => {
        sock.coverOpen = false;
        cpu.coverOpen = false;
        cpu.socketPhase = 'closed';
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-cover' });
      });
      this._toast('CPU soket kapağı kapatıldı. Şimdi soket kolunu indir.', 'info', 2600);
      this._refreshAll();
    } else if (phase === 'raising') {
      this._mutate(() => {
        sock.coverOpen = true;
        cpu.coverOpen = true;
        cpu.socketPhase = 'unlocked';
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cpu-cover' });
      });
      this._toast('Soket kapağı açıldı; CPU’yu çıkarabilirsin.', 'info', 2600);
      this._refreshAll();
    } else if (phase === 'closed') {
      this._toast('Kapağı açmak için önce soket kolunu kaldır.', 'warn', 2400);
    } else if (phase === 'locked') {
      this._toast('Soket kapağını açmadan önce soket kolunu kaldır.', 'warn', 2600);
    } else {
      this._toast('Soket kapağı zaten açık.', 'info', 1800);
    }
  }

  _actCpuPaste() {
    const pc = this._ensure();
    if (!pc || !pc.assembly.cpu || pc.assembly.cooler) return;
    if (pc.assembly.cpu.pasteApplied) return;
    this._mutate(() => {
      pc.assembly.cpu.pasteApplied = true;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-cpu-paste' });
    });
    this.rig.flashAt(CPU_PASTE_POS, '#e2e8f0');
    this._toast('Termal macun CPU yüzeyine uygulandı.', 'success', 2400);
    this._refreshAll();
  }

  _actCoolerBracket() {
    const pc = this._ensure();
    const cl = pc?.assembly.cooler;
    if (!cl) return;
    if (cl.bracketMounted) {
      if ((cl.screws || []).some(Boolean)) {
        this._toast('Braketi sökmeden önce soğutucunun 4 vidasını sök.', 'warn', 3000);
        return;
      }
      this._mutate(() => {
        cl.bracketMounted = false;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cooler' });
      });
      this._toast('Montaj braketi söküldü.', 'info', 2000);
    } else {
      this._mutate(() => {
        cl.bracketMounted = true;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cooler' });
      });
      this.rig.flashAt(COOLER_BRACKET_POS, '#38bdf8');
      this._toast('Soğutucu montaj braketi yerleştirildi. Şimdi 4 vidayı sık.', 'success', 2600);
    }
    this._refreshAll();
  }

  _actCoolerScrew(i) {
    const pc = this._ensure();
    const cl = pc?.assembly.cooler;
    if (!cl) return;
    if (!cl.bracketMounted) {
      this._toast('Soğutucu vidalarını sıkmadan önce montaj braketini tak.', 'warn', 2600);
      return;
    }
    const next = !cl.screws[i];
    this._mutate(() => {
      cl.screws[i] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-cooler-screw' });
    });
    this.rig.screwFx(COOLER_SCREW_POS[i]);
    if (next && cl.screws.every(Boolean)) {
      this._toast('Soğutucu 4 vida ile sabitlendi. Fan kablosunu bağla.', 'info', 2600);
    }
    this._refreshAll();
  }

  _actCoolerCable() {
    const pc = this._ensure();
    const cl = pc?.assembly.cooler;
    if (!cl) return;
    const part = getPart(cl.partId);
    const pos = coolerFanCablePos(part?.style || 'tower');
    if (cl.fanCable) {
      this._mutate(() => {
        cl.fanCable = false;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-cooler-cable' });
      });
      this._toast('Soğutucu fan kablosu çıkarıldı.', 'info', 2000);
    } else {
      if (!cl.bracketMounted || !(cl.screws || []).every(Boolean)) {
        this._toast('Fan kablosunu bağlamadan önce braketi tak ve 4 vidayı sık.', 'warn', 3000);
        return;
      }
      this._mutate(() => {
        cl.fanCable = true;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-cooler-cable' });
      });
      this.rig.flashAt(pos, '#38bdf8');
      this._toast('Soğutucu fan kablosu anakart CPU_FAN başlığına bağlandı.', 'success', 2600);
    }
    this._refreshAll();
  }

  _actRamLatch(slot) {
    const pc = this._ensure();
    if (!pc) return;
    const asm = pc.assembly;
    const nextClosed = !asm.ramLatchesClosed[slot];
    this._mutate(() => {
      asm.ramLatchesClosed[slot] = nextClosed;
      syncRamKits(asm, pc.components);
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-ram-latch' });
    });
    const pos = ramLatchPos(slot);
    this.rig.flashAt([pos[0] + 0.006, pos[1] - 0.05, pos[2]], nextClosed ? '#4ade80' : '#fbbf24');
    this._toast(
      nextClosed ? `RAM yuvası ${slot + 1} mandalı kapandı.` : `RAM yuvası ${slot + 1} mandalı açıldı.`,
      nextClosed ? 'success' : 'info',
      1800
    );
    this._refreshAll();
  }

  _actGpuLatch(gi) {
    const pc = this._ensure();
    const g = pc?.assembly.gpus?.[gi];
    if (!g) return;
    const geom = gpuGeometry(gi, pc.assembly.gpus.length);
    const nextOpen = !g.latchOpen;
    this._mutate(() => {
      g.latchOpen = nextOpen;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-gpu-latch' });
    });
    this.rig.flashAt(geom.latch, nextOpen ? '#fbbf24' : '#4ade80');
    this._toast(
      nextOpen ? `GPU #${gi + 1} yuva mandalı açıldı.` : `GPU #${gi + 1} yuva mandalı kapandı; kart yuvaya kilitlendi.`,
      nextOpen ? 'info' : 'success',
      2400
    );
    this._refreshAll();
  }

  _actGpuScrew(gi, si) {
    const pc = this._ensure();
    const g = pc?.assembly.gpus?.[gi];
    if (!g) return;
    if (!g.screws[si] && g.latchOpen) {
      this._toast(`GPU #${gi + 1} braket vidasını sıkmadan önce yuva mandalını kapat.`, 'warn', 2600);
      return;
    }
    const geom = gpuGeometry(gi, pc.assembly.gpus.length);
    const next = !g.screws[si];
    this._mutate(() => {
      g.screws[si] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-gpu-screw' });
    });
    this.rig.screwFx(geom.screws[si]);
    if (next && g.screws.every(Boolean) && g.powerRequired && !g.powerConnected && !pc.assembly.psu) {
      this._toast('GPU vidaları sıkıldı. Bu kart harici güç ister; bir güç kaynağı takıp PCIe kablosunu bağla.', 'info', 3400);
    } else if (next && g.screws.every(Boolean)) {
      this._toast(`GPU #${gi + 1} braket vidaları sıkıldı.`, 'success', 2200);
    }
    this._refreshAll();
  }

  _actPsuScrew(i) {
    const pc = this._ensure();
    const psu = pc?.assembly.psu;
    if (!psu) return;
    const next = !psu.screws[i];
    this._mutate(() => {
      psu.screws[i] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-psu-screw' });
    });
    this.rig.screwFx(PSU_SCREW_POS[i]);
    if (next && psu.screws.every(Boolean)) {
      this._toast('Güç kaynağı 4 vida ile sabitlendi. Şimdi kabloları bağla.', 'info', 2600);
    }
    this._refreshAll();
  }

  _actStorageScrew(si, i) {
    const pc = this._ensure();
    const st = pc?.assembly.storage?.[si];
    if (!st || st.form !== 'sata') return;
    const next = !st.screws[i];
    this._mutate(() => {
      st.screws[i] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-sata-screw' });
    });
    this.rig.screwFx(sataScrewPositions(st.bay)[i]);
    this._refreshAll();
  }

  _actM2Screw(si) {
    const pc = this._ensure();
    const st = pc?.assembly.storage?.[si];
    if (!st || st.form === 'sata') return;
    const next = !st.screwTight;
    this._mutate(() => {
      st.screwTight = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-m2-screw' });
    });
    this.rig.screwFx(m2ScrewPos(st.bay));
    if (next) this._toast(`M.2 #${si + 1} sabitleme vidası sıkıldı.`, 'success', 1800);
    this._refreshAll();
  }

  _actFanScrew(fi, i) {
    const pc = this._ensure();
    const fan = pc?.assembly.fans?.[fi];
    if (!fan) return;
    const next = !fan.screws[i];
    this._mutate(() => {
      fan.screws[i] = next;
      this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-fan-screw' });
    });
    this.rig.screwFx(fanScrewPositions(fan.slotIndex ?? fi)[i]);
    if (next && fan.screws.every(Boolean)) {
      this._toast(`Fan #${fi + 1} vidaları sıkıldı. Şimdi fan kablosunu bağla.`, 'info', 2400);
    }
    this._refreshAll();
  }

  _actFanCable(fi) {
    const pc = this._ensure();
    const fan = pc?.assembly.fans?.[fi];
    if (!fan) return;
    const pos = fanCablePos(fan.slotIndex ?? fi);
    if (fan.cableConnected) {
      this._mutate(() => {
        fan.cableConnected = false;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-fan-cable' });
      });
      this._toast(`Fan #${fi + 1} kablo bağlantısı çıkarıldı.`, 'info', 2000);
    } else {
      if (!(fan.screws || []).every(Boolean)) {
        this._toast(`Fan #${fi + 1} kablosunu bağlamadan önce 4 vidayı sık.`, 'warn', 2600);
        return;
      }
      this._mutate(() => {
        fan.cableConnected = true;
        this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-fan-cable' });
      });
      this.rig.flashAt(pos, '#38bdf8');
      this._toast(`Fan #${fi + 1} kablosu anakarta bağlandı.`, 'success', 2400);
    }
    this._refreshAll();
  }

  /* ---------------------------------------------------------------- */
  /* Kablolar                                                         */
  /* ---------------------------------------------------------------- */

  _onPortClick(port) {
    const pc = this._ensure();
    if (!pc) return;
    const fresh = this._portDefinitions(pc, pc.assembly).find((p) => p.id === port.id);
    if (!fresh) return;
    if (!fresh.connected) {
      const cable = this._decorateCable(fresh.base);
      this._toast(
        `${fresh.label} boş. ${cable} kablosunu alttaki kablo çekmecesinden sürükleyip bu porta bırak.`,
        'info',
        3600
      );
      return;
    }
    this._disconnectCable(fresh.key, fresh.label);
  }

  _disconnectCable(key, label = null) {
    const pc = this._ensure();
    if (!pc) return;
    const asm = pc.assembly;
    const [base, idxRaw] = String(key).split(':');
    const idx = Number(idxRaw);
    let ok = false;
    this._mutate(() => {
      if (base === 'atx24' && asm.psu?.cables?.atx24) {
        asm.psu.cables.atx24 = false;
        ok = true;
      } else if (base === 'cpu8' && asm.psu?.cables?.cpu8) {
        asm.psu.cables.cpu8 = false;
        ok = true;
      } else if (base === 'gpu' && asm.gpus?.[idx]?.powerConnected) {
        asm.gpus[idx].powerConnected = false;
        ok = true;
      } else if (base === 'sataPower' && asm.storage?.[idx]?.powerConnected) {
        asm.storage[idx].powerConnected = false;
        ok = true;
      } else if (base === 'sataData' && asm.storage?.[idx]?.dataConnected) {
        asm.storage[idx].dataConnected = false;
        ok = true;
      }
      if (ok) this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-cable-off' });
    });
    if (!ok) return;
    this._toast(`${describeCable(key).name} çıkarıldı.`, 'info', 2200);
    this._refreshAll();
  }

  _connectCable(key) {
    const pc = this._ensure();
    if (!pc) return { ok: false };
    const asm = pc.assembly;
    const [base, idxRaw] = String(key).split(':');
    const idx = Number(idxRaw);
    let ok = false;
    this._mutate(() => {
      if (base === 'atx24' && asm.psu && pc.components.motherboard) {
        asm.psu.cables.atx24 = true;
        ok = true;
      } else if (base === 'cpu8' && asm.psu && pc.components.motherboard && pc.components.cpu) {
        asm.psu.cables.cpu8 = true;
        ok = true;
      } else if (base === 'gpu' && asm.psu && asm.gpus?.[idx]?.powerRequired) {
        asm.gpus[idx].powerConnected = true;
        ok = true;
      } else if (base === 'sataPower' && asm.psu && asm.storage?.[idx]?.form === 'sata') {
        asm.storage[idx].powerConnected = true;
        ok = true;
      } else if (base === 'sataData' && asm.storage?.[idx]?.form === 'sata') {
        asm.storage[idx].dataConnected = true;
        ok = true;
      }
      if (ok) this.pcManager.notifyAssemblyChange(pc, { rebuild: true, reason: 'assembly-cable-on' });
    });
    if (!ok) return { ok: false };
    const port = this._portDefinitions(pc, asm).find((p) => p.key === key);
    this.rig.flashAt(port ? port.pos : [0, 0.25, 0], '#22c55e');
    this._toast(`${describeCable(key).name} bağlandı.`, 'success', 2400);
    this._refreshAll();
    return { ok: true };
  }

  /* ---------------------------------------------------------------- */
  /* BIOS / POST ekranı                                               */
  /* ---------------------------------------------------------------- */

  openBios() {
    const pc = this._ensure();
    if (!pc) return;
    const stats = computeBuildStats(pc.components, ensureAssembly(pc));
    const data = this.pcManager.getInspectionData(pc.id);
    const rows = data?.components || [];
    const aiReady = (stats.aiGenerations || []).filter((g) => g.ready).map((g) => g.name);
    const reversed = stats.cooling.reversedFans || 0;
    const iconFor = (code) =>
      ({ CPU: 'CPU', GPU: 'GPU', RAM: 'RAM', MB: 'MB', SSD: 'SSD', PSU: 'PSU', COOL: 'COOL', FAN: 'FAN' }[code] || code);
    const html = `
      <div class="bios-grid">
        ${rows
          .map(
            (row) => `
          <div class="bios-row" data-bios-code="${escapeHtml(row.code)}">
            <span class="bios-code" style="--bios-accent:${escapeHtml(row.color || '#38bdf8')}">${escapeHtml(iconFor(row.code))}</span>
            <div class="bios-row-copy">
              <strong>${escapeHtml(row.name)}</strong>
              <small>${escapeHtml(row.spec)}</small>
            </div>
          </div>`
          )
          .join('')}
      </div>
      <div class="bios-metrics">
        <div class="bios-metric"><span>Performans</span><strong id="bios-performance">${stats.performanceScore}</strong><small>PUAN</small></div>
        <div class="bios-metric"><span>CPU Sıcaklığı</span><strong>${stats.cpuLoadTemp}°C</strong><small>yük altında · boşta ${stats.cpuIdleTemp}°C</small></div>
        <div class="bios-metric"><span>GPU Sıcaklığı</span><strong>${stats.gpuLoadTemp}°C</strong><small>yük altında · boşta ${stats.gpuIdleTemp}°C</small></div>
        <div class="bios-metric"><span>Güç Tüketimi</span><strong>${Math.ceil(stats.power.acPower)} W</strong><small>AC · ${stats.power.requiredPsuW}W sistem ihtiyacı</small></div>
        <div class="bios-metric"><span>RAM</span><strong>${stats.ramGB} GB</strong><small>${stats.ramSticks} modül · ${stats.ramSpeed} MHz</small></div>
        <div class="bios-metric"><span>Hava Akışı</span><strong>${Math.round(stats.cooling.coolingScore)}</strong><small>soğutma puanı${reversed ? ` · ${reversed} fan ters yönde!` : ''}</small></div>
      </div>
      <div class="bios-footer-row">
        <span class="bios-ok">✓ POST başarılı · Tüm montaj adımları doğrulandı</span>
        <span class="bios-ai">AI hazırlığı: ${aiReady.length ? escapeHtml(aiReady.join(', ')) : 'ek donanım gerekli'}</span>
      </div>`;
    if (this._dom.biosBody) this._dom.biosBody.innerHTML = html;
    this.biosOpen = true;
    this._hideTooltip();
    if (this._dom.bios) {
      this._dom.bios.classList.remove('is-hidden');
      this._dom.bios.setAttribute('aria-hidden', 'false');
    }
    this.hoverTargetId = null;
    this.hoverPickKey = null;
    this._rebuildRig();
  }

  closeBios(focus = true) {
    const wasOpen = this.biosOpen;
    this.biosOpen = false;
    if (this._dom.bios) {
      this._dom.bios.classList.add('is-hidden');
      this._dom.bios.setAttribute('aria-hidden', 'true');
    }
    if (wasOpen && this.active) {
      this._refreshAll();
      if (focus) this._toast('BIOS ekranı kapatıldı. Sistem çalışıyor; güç düğmesiyle kapatabilirsin.', 'info', 2600);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Arayüz (HUD) çizimi                                              */
  /* ---------------------------------------------------------------- */

  _refreshAll() {
    if (!this.active) return;
    const pc = this._ensure();
    if (!pc) return;
    this._renderHeader();
    this._renderChecklist();
    this._renderTray();
    this._renderCables();
    this._renderHint();
    this._rebuildRig();
    this._updateTooltip();
  }

  _renderHeader() {
    const pc = this._ensure();
    if (!pc) return;
    const d = this._dom;
    const progress = getAssemblyProgress(pc);
    if (d.pcName) d.pcName.textContent = pc.name || 'PC';
    if (d.progressFill) d.progressFill.style.width = `${progress.percent}%`;
    if (d.progressText) d.progressText.textContent = `${progress.percent}% · ${progress.done}/${progress.total}`;
    if (d.overlay) d.overlay.classList.toggle('is-complete', progress.total > 0 && progress.done === progress.total);
  }

  _renderChecklist() {
    const pc = this._ensure();
    const host = this._dom.checklist;
    if (!pc || !host) return;
    const items = getAssemblyChecklist(pc);
    let html = '';
    let current = null;
    for (const item of items) {
      if (item.group !== current) {
        if (current !== null) html += '</div>';
        html += `<div class="check-group"><div class="check-group-title">${escapeHtml(item.group)}</div>`;
        current = item.group;
      }
      html += `<div class="check-item ${item.ok ? 'is-ok' : ''}"><span class="check-mark">${item.ok ? '✓' : '○'}</span><span class="check-label">${escapeHtml(item.label)}</span></div>`;
    }
    if (current !== null) html += '</div>';
    if (!html) {
      html = '<div class="check-empty">Henüz montaj adımı yok. Parçaları alttaki çekmeceden kasadaki yuvalarına sürükle.</div>';
    }
    host.innerHTML = html;
  }

  _renderTray() {
    const pc = this._ensure();
    const host = this._dom.tray;
    if (!pc || !host) return;
    const inv = this.pcManager.inventory || {};
    let html = '';
    for (const slot of TRAY_SLOT_ORDER) {
      const parts = (getPartsBySlot(slot) || []).filter((p) => (inv[p.id] || 0) > 0);
      for (const part of parts) {
        const qty = inv[part.id] || 0;
        const tone = SLOT_TRAY_LABEL[slot] || SLOT_INFO[slot]?.label || slot;
        html += `
          <button type="button" class="tray-part" draggable="false" data-part-id="${escapeHtml(part.id)}" data-slot="${escapeHtml(slot)}" data-qty="${qty}">
            <span class="tray-part-top"><span class="tray-part-slot">${escapeHtml(tone)}</span><span class="tray-part-qty">×${qty}</span></span>
            <span class="tray-part-name">${escapeHtml(part.name)}</span>
            <span class="tray-part-spec">${escapeHtml(part.spec || '')}</span>
          </button>`;
      }
    }
    if (!html) {
      html = '<div class="tray-empty">Envanterde takılabilir parça yok. Mağazadan (B) parça satın alıp buraya dön.</div>';
    }
    host.innerHTML = html;
  }

  _renderCables() {
    const pc = this._ensure();
    const host = this._dom.cables;
    if (!pc || !host) return;
    const asm = pc.assembly;
    const reqs = this._cableRequirements(pc, asm);
    const pending = reqs.filter((r) => !r.connected);
    let html = '';
    if (reqs.length === 0) {
      html = '<span class="cables-empty">Bağlanacak kablo yok — PSU, GPU, CPU ve SATA depolama takınca kablolar burada belirir.</span>';
    } else if (pending.length === 0) {
      html = '<span class="cables-empty cables-empty--ok">Tüm güç ve veri kabloları bağlı ✓</span>';
    } else {
      for (const req of pending) {
        const info = describeCable(req.key);
        html += `
          <button type="button" class="cable-chip" draggable="false" data-cable-key="${escapeHtml(req.key)}" style="--cable-color:${info.color}">
            <span class="cable-dot"></span>
            <span class="cable-copy">
              <span class="cable-name">${escapeHtml(info.name)}</span>
              <span class="cable-detail">${escapeHtml(info.detail)}</span>
            </span>
            <span class="cable-hint">Sürükle → porta bırak</span>
          </button>`;
      }
    }
    host.innerHTML = html;
  }

  _renderHint() {
    const host = this._dom.hintbar;
    if (!host) return;
    let text;
    if (this.drag && this.drag.kind === 'cable') {
      text = 'Kabloyu uyumlu porta sürükleyip bırak · Yanlış port bağlantıyı reddeder · Sağ tık sürükle: kamerayı döndür · Esc: iptal';
    } else if (this.drag) {
      text = 'Parçayı doğru yuvaya hizala (yeşil çerçeve) ve bırak · R / sağ tık: 90° döndür · Sağ tık sürükle: kamerayı döndür · Esc: iptal';
    } else {
      text = 'Sol tık: seç / sürükle · Boş alana sol tık sürükle: kamerayı döndür · Tekerlek: yakınlaştır · R: kamerayı sıfırla · E veya Esc: montajdan çık';
    }
    host.textContent = text;
  }

  /* ---------------------------------------------------------------- */
  /* İpucu balonu (tooltip)                                           */
  /* ---------------------------------------------------------------- */

  _setTooltip(html, x, y) {
    const el = this._dom.tooltip;
    if (!el) return;
    el.innerHTML = html;
    el.classList.remove('is-hidden');
    const w = el.offsetWidth || 260;
    const h = el.offsetHeight || 60;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x + 18;
    let top = y + 20;
    if (left + w > vw - 10) left = x - w - 16;
    if (top + h > vh - 10) top = y - h - 14;
    left = Math.max(8, Math.min(vw - w - 8, left));
    top = Math.max(8, Math.min(vh - h - 8, top));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  _hideTooltip() {
    const el = this._dom.tooltip;
    if (el) el.classList.add('is-hidden');
  }

  _updateTooltip() {
    if (!this.active) {
      this._hideTooltip();
      return;
    }
    const px = this.pointer.clientX;
    const py = this.pointer.clientY;
    if (this.drag) {
      const drag = this.drag;
      if (drag.kind === 'cable') {
        const color = drag.wrongPort ? '#f87171' : drag.targetPort ? '#4ade80' : '#38bdf8';
        const msg = drag.liveMessage || 'Kabloyu uyumlu porta sürükle';
        this._setTooltip(
          `<div class="tt-title" style="color:${color}">${escapeHtml(drag.label)}</div>` +
            `<div class="tt-detail">${escapeHtml(msg)}</div>` +
            `<div class="tt-keys">Sağ tık sürükle: kamera · Esc: iptal</div>`,
          px,
          py
        );
        return;
      }
      const color = drag.ghostColor || '#38bdf8';
      let title = drag.source === 'pick' ? `${drag.label} — söküm` : drag.label;
      let detail = drag.liveMessage || (drag.snapped ? '' : 'Parçayı bir montaj noktasına yaklaştır');
      const rotInfo = drag.slot === 'fans' ? '' : ` · Yön: ${drag.rotStep % 4 === 0 ? 'doğru ✓' : `${drag.rotStep * 90}° dönük`}`;
      if (drag.source === 'pick') {
        const blockers = drag.blockers || [];
        title = blockers.length ? `${drag.label} — sökülemez` : `${drag.label} — sökmek için çek`;
        detail = blockers.length
          ? blockers.join(' · ')
          : 'Parçayı çekip bırak (veya alttaki çekmeceye bırak) — envantere döner';
      }
      this._setTooltip(
        `<div class="tt-title" style="color:${color}">${escapeHtml(title)}</div>` +
          `<div class="tt-detail">${escapeHtml(detail)}${drag.source === 'tray' ? escapeHtml(rotInfo) : ''}</div>` +
          `<div class="tt-keys">R / sağ tık: 90° döndür · Sağ tık sürükle: kamera · Esc: iptal</div>`,
        px,
        py
      );
      return;
    }
    const target = this.hover.target;
    const pick = this.hover.pick;
    if (target) {
      this._setTooltip(
        `<div class="tt-title" style="color:${target.color || '#fbbf24'}">${escapeHtml(target.label || '')}</div>` +
          `<div class="tt-detail">${escapeHtml(target.detail || '')}</div>` +
          `<div class="tt-keys">Sol tık: uygula</div>`,
        px,
        py
      );
      return;
    }
    if (pick) {
      const blockers = this._removalBlockers(pick.slot, pick.index);
      const detail = blockers.length
        ? `Söküm engeli: ${blockers.join(' · ')}`
        : 'Sürükleyip kasadan çıkar (veya çekmeceye bırak) — envantere döner.';
      this._setTooltip(
        `<div class="tt-title" style="color:${blockers.length ? '#f87171' : '#4ade80'}">${escapeHtml(pick.label || '')}</div>` +
          `<div class="tt-detail">${escapeHtml(detail)}</div>`,
        px,
        py
      );
      return;
    }
    this._hideTooltip();
  }

  /* ---------------------------------------------------------------- */
  /* Fare / klavye olayları                                           */
  /* ---------------------------------------------------------------- */

  _pointerRay(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    return this._raycaster;
  }

  _pickAt(clientX, clientY) {
    if (!this.active) return null;
    const ray = this._pointerRay(clientX, clientY);
    const open = Boolean(this.pc && this.pc.assembly && this.pc.assembly.cover !== 'closed');
    return this.rig.raycast(ray, {
      includePicks: open,
      pointer: { x: clientX, y: clientY },
      project: (center) => this._projectLocal(center),
    });
  }

  _onCanvasPointerDown(event) {
    if (!this.active || this.biosOpen) return;
    if (event.button === 0) {
      if (this.drag) return;
      event.preventDefault();
      const hit = this._pickAt(event.clientX, event.clientY);
      if (hit && hit.role === 'target' && hit.marker.onActivate) {
        this.orbit = null;
        hit.marker.onActivate();
        return;
      }
      if (hit && hit.role === 'pick') {
        this.beginPickDrag(hit.marker, event);
        return;
      }
      if (typeof event.pointerId === 'number' && this.canvas.setPointerCapture) {
        try {
          this.canvas.setPointerCapture(event.pointerId);
        } catch (error) {
          // yoksay
        }
      }
      this.orbit = { lastX: event.clientX, lastY: event.clientY, dist: 0 };
      this.canvas.classList.add('is-orbiting');
      this._setHover(null, null);
      this._updateTooltip();
    } else if (event.button === 2) {
      event.preventDefault();
      if (!this.rmb) {
        this.rmb = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
      }
    } else if (event.button === 1) {
      event.preventDefault();
      this.orbit = { lastX: event.clientX, lastY: event.clientY, dist: 0 };
      this.canvas.classList.add('is-orbiting');
    }
  }

  /**
   * Sağ tuş: Pointer Events'te sol tuş basılıyken ikinci tuş için pointerdown
   * tetiklenmez; bu yüzden sağ tık (döndürme) mousedown üzerinden yakalanır.
   */
  _onCanvasMouseDown(event) {
    if (!this.active || this.biosOpen || event.button !== 2) return;
    if (event.target !== this.canvas && !this.drag) return;
    event.preventDefault();
    if (!this.rmb) {
      this.rmb = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
    }
  }

  _onCanvasContextMenu(event) {
    if (!this.active) return;
    if (event.target === this.canvas || this.drag || this.rmb) event.preventDefault();
  }

  /**
   * Sağ tuş basılı tutulup sürüklendiğinde kamera döner (mouse olaylarıyla;
   * Pointer Events ikinci tuş için pointerdown/pointerup üretmez).
   */
  _onWindowMouseMove(event) {
    if (!this.active || !this.rmb) return;
    const rmb = this.rmb;
    const dx = event.clientX - rmb.lastX;
    const dy = event.clientY - rmb.lastY;
    rmb.lastX = event.clientX;
    rmb.lastY = event.clientY;
    if (!rmb.moved && Math.hypot(event.clientX - rmb.x, event.clientY - rmb.y) > 6) {
      rmb.moved = true;
    }
    if (rmb.moved) {
      this._hideTooltip();
      this.orbitCamera(dx, dy);
    }
  }

  /** Sağ tuş hareket etmeden bırakıldıysa: sürüklenen parçayı 90° döndür. */
  _onWindowMouseUp(event) {
    if (!this.active || event.button !== 2 || !this.rmb) return;
    const rmb = this.rmb;
    this.rmb = null;
    if (!rmb.moved && this.drag) this.rotateDrag();
  }

  _onCanvasWheel(event) {
    if (!this.active || this.biosOpen) return;
    event.preventDefault();
    this.zoomCamera(event.deltaY);
  }

  _onWindowPointerMove(event) {
    if (!this.active) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.clientX = event.clientX;
    this.pointer.clientY = event.clientY;
    this.pointer.inCanvas =
      event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;

    if (this.orbit) {
      const dx = event.clientX - this.orbit.lastX;
      const dy = event.clientY - this.orbit.lastY;
      this.orbit.lastX = event.clientX;
      this.orbit.lastY = event.clientY;
      this.orbit.dist += Math.abs(dx) + Math.abs(dy);
      if (this.orbit.dist > 2) this.orbitCamera(dx, dy);
      return;
    }

    if (this.rmb) return;

    if (this.drag) {
      this._updateDragFromPointer(event.clientX, event.clientY);
      return;
    }

    if (this.biosOpen) return;
    if (this.pointer.inCanvas) {
      this._updateHover(event.clientX, event.clientY);
    } else {
      this._setHover(null, null);
    }
    this._updateTooltip();
  }

  _onWindowPointerUp(event) {
    if (!this.active) return;
    if (event.button === 2) return; // sağ tuş mouse olaylarıyla yönetilir
    if (this.orbit) {
      this.orbit = null;
      this.canvas.classList.remove('is-orbiting');
      if (typeof event.pointerId === 'number' && this.canvas.releasePointerCapture) {
        try {
          this.canvas.releasePointerCapture(event.pointerId);
        } catch (error) {
          // yoksay
        }
      }
      return;
    }
    if (this.drag && event.button === 0) {
      this.pointer.clientX = event.clientX;
      this.pointer.clientY = event.clientY;
      this._updateDragFromPointer(event.clientX, event.clientY);
      this._dropDrag();
    }
  }

  _onKeyDownCapture(event) {
    if (!this.active) return;
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (event.target && event.target.isContentEditable)) return;
    if (event.code === 'KeyR' && this.drag) {
      event.preventDefault();
      event.stopPropagation();
      this.rotateDrag();
    }
  }

  /** R tuşu / kamera düğmesi: sürükleme varsa parçayı döndür, yoksa kamerayı sıfırla. */
  handleCameraReset() {
    if (!this.active) return;
    if (this.drag) {
      this.rotateDrag();
      return;
    }
    if (this.onCameraReset) this.onCameraReset();
  }

  /* ---------------------------------------------------------------- */
  /* Hover (hedef / monte parça vurgusu)                              */
  /* ---------------------------------------------------------------- */

  _setHover(targetId, pickKey) {
    const prevPick = this.hoverPickKey;
    const prevTarget = this.hoverTargetId;
    if (targetId === prevTarget && pickKey === prevPick) {
      this._applyHoverHighlight();
      return;
    }
    this.hoverTargetId = targetId;
    this.hoverPickKey = pickKey;
    if (pickKey !== prevPick) this._rebuildRig();
    else this._applyHoverHighlight();
  }

  _updateHover(clientX, clientY) {
    if (!this.active || this.biosOpen || this.drag) return;
    const hit = this._pickAt(clientX, clientY);
    if (!hit) {
      this._setHover(null, null);
      return;
    }
    if (hit.role === 'target') {
      this._setHover(hit.marker.id, this.hoverPickKey);
    } else if (hit.role === 'pick') {
      this._setHover(null, hit.marker.key);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Sürükle-bırak: parça / kablo / söküm                             */
  /* ---------------------------------------------------------------- */

  _pointInElement(el, x, y) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  _precheckErrors(pc, slot) {
    const pre = getAssemblyInstallPrecheck(pc, slot);
    if (!pre) return [];
    if (Array.isArray(pre)) return pre;
    if (pre.ok === false || pre.errors) return pre.errors || [];
    return [];
  }

  beginTrayDrag(partId, event) {
    if (!this.active || this.biosOpen || this.drag) return false;
    const pc = this._ensure();
    if (!pc) return false;
    const part = getPart(partId);
    if (!part) return false;
    const slot = part.slot;
    if ((this.pcManager.inventory[partId] || 0) <= 0) return false;
    const asm = pc.assembly;

    if (SLOT_NEEDS_COVER_OPEN.has(slot) && asm.cover === 'closed') {
      this._toast('Önce yan cam kapağı aç (kasadaki cam tutamacına tıkla).', 'warn', 3000);
      return false;
    }
    if (pc.powerOn) {
      this._toast('Parça takmadan önce bilgisayarı güç düğmesinden kapat.', 'warn', 3000);
      return false;
    }

    const snap = this._computeSnapForPart(slot, part, pc);
    const preErrors = this._precheckErrors(pc, slot);
    const check = checkInstall(pc.components, slot, partId);
    const rotStep = INITIAL_ROTATION_STEP[slot] ?? 0;

    this.drag = {
      kind: 'part',
      source: 'tray',
      pointerId: event?.pointerId ?? null,
      slot,
      partId,
      index: null,
      label: part.name,
      part,
      spec: snap.spec,
      anchor: [...snap.anchor],
      rotStep,
      ghostPos: [...snap.anchor],
      ghostColor: snap.spec.color,
      snapped: false,
      rotationValid: isRotationValid(slot, rotStep),
      precheckOk: preErrors.length === 0,
      preErrors,
      checkOk: Boolean(check.ok),
      checkErrors: check.errors || [],
      liveMessage: '',
      overTray: false,
      blockers: [],
      startX: event?.clientX ?? 0,
      startY: event?.clientY ?? 0,
    };

    this.hoverTargetId = null;
    this.hoverPickKey = null;
    this.hover = { target: null, pick: null };
    document.body.classList.add('assembly-dragging');
    this.canvas.classList.add('is-dragging');
    this.rig.setHover(null, null);
    this.rig.showGhost(snap.spec, rotStep);
    this.rig.setGhostPosition(snap.anchor[0], snap.anchor[1], snap.anchor[2]);
    this._renderHint();
    this._updateDragFromPointer(event?.clientX ?? this.pointer.clientX, event?.clientY ?? this.pointer.clientY);
    return true;
  }

  beginPickDrag(pick, event) {
    if (!this.active || this.biosOpen || this.drag) return false;
    const pc = this._ensure();
    if (!pc) return false;
    if (pc.powerOn) {
      this._toast('Parçayı sökmeden önce bilgisayarı güç düğmesinden kapat.', 'warn', 3000);
      return false;
    }
    const info = this._ghostSpecForPick(pick);
    if (!info) return false;
    const anchor = this._installedAnchor(pick);
    const blockers = this._removalBlockers(pick.slot, pick.index);

    this.drag = {
      kind: 'part',
      source: 'pick',
      pointerId: event?.pointerId ?? null,
      slot: pick.slot,
      index: pick.index ?? null,
      partId: info.part.id,
      label: pick.label || info.part.name,
      part: info.part,
      spec: info.spec,
      anchor: [...anchor],
      rotStep: 0,
      ghostPos: [...anchor],
      ghostColor: blockers.length ? '#f87171' : '#4ade80',
      snapped: false,
      rotationValid: true,
      precheckOk: true,
      preErrors: [],
      checkOk: true,
      checkErrors: [],
      liveMessage: '',
      overTray: false,
      blockers,
      startX: event?.clientX ?? 0,
      startY: event?.clientY ?? 0,
    };

    document.body.classList.add('assembly-dragging');
    this.canvas.classList.add('is-dragging');
    this.rig.setHover(null, null);
    this.rig.showGhost(info.spec, 0);
    this.rig.setGhostPosition(anchor[0], anchor[1], anchor[2]);
    this.rig.setGhostColor(this.drag.ghostColor);
    this._renderHint();
    this._updateDragFromPointer(event?.clientX ?? this.pointer.clientX, event?.clientY ?? this.pointer.clientY);
    return true;
  }

  beginCableDrag(key, event) {
    if (!this.active || this.biosOpen || this.drag) return false;
    const pc = this._ensure();
    if (!pc) return false;
    if (pc.assembly.cover === 'closed') {
      this._toast('Kablo bağlamak için önce yan cam kapağı aç.', 'warn', 3000);
      return false;
    }
    const req = this._cableRequirements(pc, pc.assembly).find((r) => r.key === key);
    if (!req || req.connected) return false;
    const info = describeCable(key);

    this.drag = {
      kind: 'cable',
      key,
      base: cableBaseName(key),
      label: info.name,
      color: info.color || '#38bdf8',
      pointerId: event?.pointerId ?? null,
      spec: { size: [0.022, 0.022, 0.042], color: info.color || '#38bdf8' },
      rotStep: 0,
      ghostPos: [-0.02, 0.3, 0.06],
      ghostColor: info.color || '#38bdf8',
      snapped: false,
      targetPort: null,
      wrongPort: false,
      liveMessage: `${info.name} — uyumlu porta sürükle`,
      overTray: false,
      startX: event?.clientX ?? 0,
      startY: event?.clientY ?? 0,
    };

    this.hoverTargetId = null;
    this.hoverPickKey = null;
    this.hover = { target: null, pick: null };
    document.body.classList.add('assembly-dragging', 'assembly-cable-drag');
    this.canvas.classList.add('is-dragging');
    this.rig.setHover(null, null);
    this.rig.showGhost(this.drag.spec, 0);
    this._rebuildRig();
    this.rig.setGhostPosition(this.drag.ghostPos[0], this.drag.ghostPos[1], this.drag.ghostPos[2]);
    this.rig.setGhostColor(this.drag.ghostColor);
    this._renderHint();
    this._updateDragFromPointer(event?.clientX ?? this.pointer.clientX, event?.clientY ?? this.pointer.clientY);
    return true;
  }

  rotateDrag() {
    const drag = this.drag;
    if (!drag || drag.kind !== 'part') return;
    drag.rotStep = ((drag.rotStep ?? 0) + 1) % 4;
    this.rig.setGhostRotation(drag.rotStep);
    if (drag.source === 'pick') return;
    this._updateDragFromPointer(this.pointer.clientX, this.pointer.clientY);
  }

  _updateDragFromPointer(clientX, clientY) {
    const drag = this.drag;
    if (!drag || !this.active) return;
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointer.clientX = clientX;
    this.pointer.clientY = clientY;
    this._raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    const ray = this._raycaster.ray;
    const rig = this.rig;

    drag.overTray = this._pointInElement(this._dom.tray, clientX, clientY) || this._pointInElement(this._dom.dock, clientX, clientY);
    if (this._dom.tray) this._dom.tray.classList.toggle('is-drop-target', Boolean(drag.overTray && drag.kind === 'part' && drag.source === 'pick'));

    /* ---- Kablo sürükleme ---- */
    if (drag.kind === 'cable') {
      const center = rig.localToWorld(-0.02, 0.3, 0.06, this._tmpV2);
      const normal = this.camera.getWorldDirection(this._tmpV3);
      this._dragPlane.setFromNormalAndCoplanarPoint(normal, center);
      if (ray.intersectPlane(this._dragPlane, this._tmpV)) {
        const local = rig.worldToLocal(this._tmpV);
        drag.ghostPos = [clamp(local.x, -0.2, 0.2), clamp(local.y, 0.08, 0.46), clamp(local.z, -0.2, 0.2)];
      }

      let port = null;
      const portHit = rig.raycast(this._raycaster, {
        includePicks: false,
        pointer: { x: clientX, y: clientY },
        project: (center) => this._projectLocal(center),
      });
      if (portHit && portHit.role === 'target') {
        const marker = portHit.marker;
        if (marker && marker.kind === 'port' && marker.data && marker.data.port) port = marker.data.port;
      }
      drag.targetPort = port;
      if (port) {
        drag.ghostPos = [...port.pos];
        if (port.key === drag.key) {
          drag.wrongPort = false;
          drag.ghostColor = '#4ade80';
          drag.liveMessage = `✓ ${port.label} — bırak ve bağla`;
        } else {
          drag.wrongPort = true;
          drag.ghostColor = '#f87171';
          drag.liveMessage = `Yanlış port: ${drag.label} buraya takılmaz (${port.label})`;
        }
      } else {
        drag.wrongPort = false;
        drag.ghostColor = drag.color;
        drag.liveMessage = `${drag.label} — uyumlu porta sürükle ve bırak`;
      }
      rig.setGhostPosition(drag.ghostPos[0], drag.ghostPos[1], drag.ghostPos[2]);
      rig.setGhostColor(drag.ghostColor);
      this._updateTooltip();
      return;
    }

    /* ---- Parça sürükleme (çekmece veya monte parça) ---- */
    const anchor = drag.anchor;
    const anchorWorld = rig.localToWorld(anchor[0], anchor[1], anchor[2], this._tmpV2);
    const camDir = this.camera.getWorldDirection(this._tmpV3);
    this._dragPlane.setFromNormalAndCoplanarPoint(camDir, anchorWorld);
    let local = null;
    if (ray.intersectPlane(this._dragPlane, this._tmpV)) {
      const inv = rig.worldToLocal(this._tmpV);
      local = [inv.x, inv.y, inv.z];
    } else {
      local = [...anchor];
    }

    if (drag.source === 'pick') {
      drag.snapped = false;
      drag.ghostPos = [clamp(local[0], -0.36, 0.36), clamp(local[1], 0.03, 0.6), clamp(local[2], -0.34, 0.34)];
      drag.ghostColor = drag.blockers.length > 0 ? '#f87171' : drag.overTray ? '#4ade80' : '#38bdf8';
      drag.liveMessage = drag.blockers.length > 0 ? drag.blockers[0] : drag.overTray ? 'Bırak: parçayı sök ve envantere koy' : 'Sökmek için parçayı çekip bırak';
      rig.hideSnap();
      rig.setGhostPosition(drag.ghostPos[0], drag.ghostPos[1], drag.ghostPos[2]);
      rig.setGhostColor(drag.ghostColor);
      this._updateTooltip();
      return;
    }

    local[0] = clamp(local[0], -0.17, 0.17);
    local[1] = clamp(local[1], CASE_LIMITS.minY, CASE_LIMITS.maxY);
    local[2] = clamp(local[2], CASE_LIMITS.minZ, CASE_LIMITS.maxZ);

    const anchorPx = this._projectLocal(anchor);
    const pdist = Math.hypot(anchorPx.x - clientX, anchorPx.y - clientY);
    const near = pdist <= SNAP_RADIUS_PX;
    drag.snapped = near;
    drag.rotationValid = isRotationValid(drag.slot, drag.rotStep);

    let color = drag.spec.color || '#38bdf8';
    let msg = 'Parçayı bir montaj noktasına yaklaştır (yeşil çerçeve)';
    if (near) {
      if (!drag.precheckOk) {
        color = '#fb923c';
        msg = drag.preErrors[0] || 'Montaj ön koşulu eksik';
      } else if (!drag.checkOk) {
        color = '#f87171';
        msg = drag.checkErrors[0] || 'Bu parça sisteme uyumlu değil';
      } else if (!drag.rotationValid) {
        color = '#f87171';
        msg = rotationError(drag.slot);
      } else if (drag.slot === 'fans' && !fanAirflowOk(drag.rotStep)) {
        color = '#fbbf24';
        msg = 'Dikkat: fan ters yönde — hava akışı tersine döner ve soğutma düşer. Yine de bırakabilirsin.';
      } else {
        color = '#4ade80';
        msg = drag.slot === 'fans' ? 'Bırak: fanı yuvaya oturt (hava akışı doğru yönde)' : 'Bırak: parçayı yuvaya oturt';
      }
    }

    drag.ghostColor = color;
    drag.liveMessage = msg;
    drag.ghostPos = near ? [...anchor] : [local[0], local[1], local[2]];
    rig.setGhostPosition(drag.ghostPos[0], drag.ghostPos[1], drag.ghostPos[2]);
    rig.setGhostColor(color);
    if (near) {
      rig.showSnap(anchor, drag.spec.size, color);
      rig.setSnapColor(color);
    } else {
      rig.hideSnap();
    }
    this._updateTooltip();
  }

  _dropDrag() {
    const drag = this.drag;
    if (!drag) return;
    const pc = this._ensure();
    if (!pc) {
      this.cancelDrag({ silent: true });
      return;
    }

    /* ---- Kablo bırakma ---- */
    if (drag.kind === 'cable') {
      const key = drag.key;
      const label = drag.label;
      const port = drag.targetPort;
      if (port && port.key === key) {
        this.cancelDrag({ silent: true });
        this._connectCable(key);
        return;
      }
      this.cancelDrag({ silent: true });
      if (port) {
        this._toast(`Yanlış port: ${label}, ${port.label} portuna takılmaz. Doğru porta tak.`, 'warn', 3800);
      } else {
        this._toast(`Kablo bağlanmadı: ${label} için doğru portu hedefle.`, 'warn', 3200);
      }
      return;
    }

    /* ---- Monte parçayı sökme ---- */
    if (drag.source === 'pick') {
      const blockers = this._removalBlockers(drag.slot, drag.index);
      if (blockers.length > 0) {
        this.cancelDrag({ silent: true });
        this._toast(`Sökülemez — önce şunları tamamla: ${blockers.join(' · ')}`, 'warn', 4200);
        return;
      }
      const moved = Math.hypot(this.pointer.clientX - drag.startX, this.pointer.clientY - drag.startY);
      if (!drag.overTray && moved <= 24) {
        this.cancelDrag({ silent: true });
        return;
      }
      const { slot, index, label } = drag;
      this.cancelDrag({ silent: true });
      const res = this._mutate(() => this.pcManager.removeAssemblyPart(this.pcId, slot, index));
      if (!res || !res.ok) {
        this._toast(`Sökülemedi: ${((res && res.errors) || ['Bilinmeyen hata']).join(' · ')}`, 'warn', 3600);
        this._refreshAll();
        return;
      }
      this._toast(`${res.part?.name || label} söküldü ve envantere geri kondu.`, 'success', 2800);
      this._refreshAll();
      return;
    }

    /* ---- Çekmeceden parça takma ---- */
    if (drag.overTray) {
      this.cancelDrag({ silent: true });
      return;
    }
    if (!drag.snapped) {
      this._toast('Parça yuvaya oturmadı: hayalet parçayı doğru montaj noktasına hizala (yeşil çerçeve) ve bırak.', 'warn', 3400);
      this.cancelDrag({ silent: true });
      return;
    }
    if (!drag.precheckOk) {
      this._toast(`Montaj engellendi: ${drag.preErrors.join(' · ')}`, 'warn', 4200);
      this.cancelDrag({ silent: true });
      return;
    }
    if (!drag.checkOk) {
      this._toast(`Bu parça takılamaz: ${drag.checkErrors.join(' · ')}`, 'warn', 4200);
      this.cancelDrag({ silent: true });
      return;
    }
    if (!drag.rotationValid) {
      this._toast(rotationError(drag.slot), 'warn', 4600);
      this.cancelDrag({ silent: true });
      return;
    }

    const { slot, partId, part, rotStep } = drag;
    this.cancelDrag({ silent: true });
    const res = this._mutate(() => this.pcManager.commitAssemblyPart(this.pcId, slot, partId));
    if (!res || !res.ok) {
      this._toast(`Montaj başarısız: ${((res && res.errors) || ['Bilinmeyen hata']).join(' · ')}`, 'warn', 3800);
      this._refreshAll();
      return;
    }

    let tone = 'success';
    let message = `${part.name} yuvaya oturtuldu.`;
    if (slot === 'motherboard') {
      message = `${part.name} kasaya oturtuldu. Şimdi 6 montaj vidasını sık.`;
    } else if (slot === 'cpu') {
      message = `${part.name} sokete yerleşti. Soket kapağını kapat, sonra kolu indir.`;
    } else if (slot === 'cooler') {
      message = `${part.name} CPU üzerine oturtuldu. Montaj braketini takıp 4 vidayı sık.`;
    } else if (slot === 'ram') {
      message = `${part.name} yuvalara yerleşti. Mandalları kapat.`;
    } else if (slot === 'gpu') {
      const hasPower = Boolean(pc.assembly.gpus?.[pc.assembly.gpus.length - 1]?.powerRequired);
      message = hasPower
        ? `${part.name} PCIe yuvasına oturdu. Yuva mandalını kapat, 2 vidayı sık ve PCIe güç kablosunu bağla.`
        : `${part.name} PCIe yuvasına oturdu. Yuva mandalını kapat ve 2 braket vidasını sık.`;
    } else if (slot === 'psu') {
      message = `${part.name} yuvasına yerleşti. 4 vidayı sıkıp kabloları bağla.`;
    } else if (slot === 'storage') {
      const st = pc.assembly.storage?.[pc.assembly.storage.length - 1];
      message =
        st && st.form === 'sata'
          ? `${part.name} SATA yuvasına yerleşti. 2 vidayı sıkıp veri ve güç kablolarını bağla.`
          : `${part.name} M.2 yuvasına oturdu. Sabitleme vidasını sık.`;
    } else if (slot === 'fans') {
      const asm = pc.assembly;
      const fan = asm.fans?.[asm.fans.length - 1];
      const airflowOk = fanAirflowOk(rotStep);
      if (fan) {
        this._mutate(() => {
          fan.airflowOk = airflowOk;
          this.pcManager.notifyAssemblyChange(pc, { rebuild: false, reason: 'assembly-fan-airflow' });
        });
      }
      if (airflowOk) {
        message = `${part.name} yuvaya oturtuldu. 4 vidayı sıkıp fan kablosunu bağla.`;
      } else {
        tone = 'warn';
        message = `${part.name} ters yönde takıldı! Fan havayı ters üfler; soğutma performansı düşecek.`;
      }
    }
    this._toast(message, tone, slot === 'gpu' || slot === 'motherboard' ? 4200 : 3200);
    this._refreshAll();
  }

  cancelDrag({ silent = true, message = null } = {}) {
    if (!this.drag) return;
    this.drag = null;
    this.rig.hideGhost();
    this.rig.hideSnap();
    document.body.classList.remove('assembly-dragging', 'assembly-cable-drag');
    this.canvas.classList.remove('is-dragging');
    if (this._dom.tray) this._dom.tray.classList.remove('is-drop-target');
    this._renderHint();
    if (this.active) {
      this._rebuildRig();
    }
    if (message && !silent) this._toast(message, 'info', 2200);
    this._updateTooltip();
  }
}
// __ASSEMBLY_CONTROLLER_PART6__

