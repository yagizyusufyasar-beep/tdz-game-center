import {
  ARRAY_SLOTS,
  SLOT_INFO,
  SLOT_ORDER,
  cloneComponents,
  getPart,
  getPartsBySlot,
} from '../computer/HardwareCatalog.js';
import { checkInstall, computeBuildStats, validateBuild } from '../computer/PCCompatibility.js';
import { PC3DPreview } from './PC3DPreview.js';

const BENCHMARK_DURATION_MS = 1900;

/**
 * PC Management uygulaması (Aşama 1).
 * - Çoklu PC listesi ve detay paneli
 * - Yeni PC satın alma (hazır sistemler + boş kasa ile özel kurulum)
 * - Parça düzenleme: uyumluluk kontrollü takma / çıkarma / satın alıp takma
 * - Yükseltme önerileri, güç açma/kapama, benchmark, silme/satma
 * - Canlı 3D önizleme (PC3DPreview) + ana dünyadaki 3D kasanın anında güncellenmesi
 */
export class PCManagementUI {
  constructor({ pcManager, economy, hud, onRequestClose, onInspectPC }) {
    this.pcManager = pcManager;
    this.economy = economy;
    this.hud = hud;
    this.onRequestClose = onRequestClose;
    this.onInspectPC = onInspectPC;

    this.overlay = document.getElementById('app-pc');
    this.mainView = document.getElementById('pc-manager-main');
    this.editorView = document.getElementById('pc-editor');
    this.newView = document.getElementById('pc-new');

    this.moneyEls = {
      manager: document.getElementById('pc-manager-money'),
      editor: document.getElementById('editor-money'),
      newPc: document.getElementById('new-pc-money'),
    };

    this.pcListEl = document.getElementById('pc-list');
    this.capacityEl = document.getElementById('pc-capacity');
    this.freeStationsEl = document.getElementById('pc-free-stations');
    this.detailEl = document.getElementById('pc-detail');
    this.btnNewPc = document.getElementById('btn-new-pc');
    this.btnClose = document.getElementById('btn-pc-close');

    this.btnEditorBack = document.getElementById('btn-editor-back');
    this.editorPcName = document.getElementById('editor-pc-name');
    this.editorModeBadge = document.getElementById('editor-mode-badge');
    this.editorValidation = document.getElementById('editor-validation');
    this.editorSlots = document.getElementById('editor-slots');
    this.pickerEyebrow = document.getElementById('picker-eyebrow');
    this.pickerTitle = document.getElementById('picker-title');
    this.pickerHint = document.getElementById('picker-hint');
    this.pickerList = document.getElementById('picker-list');
    this.btnUpgradeAll = document.getElementById('btn-upgrade-all');
    this.previewHost = document.getElementById('pc-preview-host');

    this.btnNewBack = document.getElementById('btn-new-back');
    this.newPcBody = document.getElementById('pc-new-body');

    this.isOpen = false;
    this.view = 'main';
    this.selectedPcId = null;
    this.editorSlot = 'gpu';
    this.editorMode = 'edit'; // 'edit' | 'upgrade'
    this.confirmSellId = null;
    this.benchmark = null;

    this.newPcTab = 'preset';
    this.customCaseId = null;
    this.customPcName = '';

    // Canlı 3D önizleme (başarısız olursa arayüz çalışmaya devam eder)
    this.preview = null;
    try {
      this.preview = new PC3DPreview(this.previewHost);
    } catch (error) {
      console.warn('[PC Management] 3D önizleme başlatılamadı:', error);
      const fallback = document.createElement('div');
      fallback.className = 'preview-fallback';
      fallback.textContent = '3D önizleme bu ortamda kullanılamıyor.';
      this.previewHost.appendChild(fallback);
    }

    this._bindEvents();

    this.economy.onChange(() => this._refreshMoney());
    this.pcManager.onChange((event) => this._onManagerChange(event));
  }

  /* ================================================================ */
  /* Olay bağlama                                                     */
  /* ================================================================ */

  _bindEvents() {
    this.btnClose.addEventListener('click', () => {
      if (typeof this.onRequestClose === 'function') this.onRequestClose();
    });

    this.btnNewPc.addEventListener('click', () => {
      this._cancelBenchmark();
      this.customCaseId = null;
      this.customPcName = '';
      this._showView('new');
      this._renderNewView();
    });

    this.pcListEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-select-pc]');
      if (!btn) return;
      this.selectedPcId = btn.dataset.selectPc;
      this.confirmSellId = null;
      this._cancelBenchmark();
      this._showView('main');
      this._renderMain();
    });

    this.detailEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      this._handleDetailAction(btn.dataset.action, btn.dataset);
    });

    this.btnEditorBack.addEventListener('click', () => this._goMain());

    this.editorSlots.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-editor-slot]');
      if (!btn) return;
      this.editorSlot = btn.dataset.editorSlot;
      this.editorMode = 'edit';
      this._renderEditor(this.pcManager.getPC(this.selectedPcId));
    });

    this.btnUpgradeAll.addEventListener('click', () => {
      this.editorMode = this.editorMode === 'upgrade' ? 'edit' : 'upgrade';
      this._renderEditor(this.pcManager.getPC(this.selectedPcId));
    });

    this.pickerList.addEventListener('click', (event) => {
      const removeBtn = event.target.closest('[data-remove-slot]');
      if (removeBtn) {
        this._handleRemove(removeBtn.dataset.removeSlot, removeBtn.dataset.removeIndex);
        return;
      }
      const installBtn = event.target.closest('[data-install-part]');
      if (installBtn) {
        this._handleInstall(installBtn.dataset);
      }
    });

    this.btnNewBack.addEventListener('click', () => this._goMain());

    this.newPcBody.addEventListener('click', (event) => {
      const tabBtn = event.target.closest('[data-new-tab]');
      if (tabBtn) {
        this._captureCustomInputs();
        this.newPcTab = tabBtn.dataset.newTab;
        this._renderNewView();
        return;
      }
      const presetBtn = event.target.closest('[data-buy-preset]');
      if (presetBtn) {
        this._buyPreset(presetBtn.dataset.buyPreset);
        return;
      }
      const customBtn = event.target.closest('[data-buy-custom]');
      if (customBtn) {
        this._buyCustom();
      }
    });

    this.newPcBody.addEventListener('change', (event) => {
      if (event.target.id === 'custom-case-select') {
        this.customCaseId = event.target.value;
        this._renderNewView();
      } else if (event.target.id === 'custom-pc-name') {
        this.customPcName = event.target.value;
      }
    });

    this.newPcBody.addEventListener('input', (event) => {
      if (event.target.id === 'custom-pc-name') this.customPcName = event.target.value;
    });
  }

  /* ================================================================ */
  /* Açma / kapatma / görünüm yönetimi                                */
  /* ================================================================ */

  open({ pcId = null, mode = 'detail', slot = null, upgrade = false } = {}) {
    this.isOpen = true;
    this.overlay.classList.remove('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'false');

    if (pcId && this.pcManager.getPC(pcId)) this.selectedPcId = pcId;
    else if (!this.selectedPcId || !this.pcManager.getPC(this.selectedPcId)) {
      this.selectedPcId = this.pcManager.pcs[0] ? this.pcManager.pcs[0].id : null;
    }
    this.confirmSellId = null;
    this._refreshMoney();

    if (mode === 'editor' && this.selectedPcId) {
      if (slot) this.editorSlot = slot;
      this.editorMode = upgrade ? 'upgrade' : 'edit';
      this._showView('editor');
      this._renderEditor(this.pcManager.getPC(this.selectedPcId));
    } else {
      this._showView('main');
      this._renderMain();
    }
  }

  close() {
    this._cancelBenchmark();
    this.isOpen = false;
    this.confirmSellId = null;
    this.view = 'main';
    this.overlay.classList.add('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'true');
    this.mainView.classList.remove('is-hidden');
    this.editorView.classList.add('is-hidden');
    this.newView.classList.add('is-hidden');
    if (this.preview) this.preview.setActive(false);
  }

  /** Escape: alt görünümdeyse ana görünüme döner (true), değilse Game uygulamayı kapatır (false). */
  handleEscape() {
    if (!this.isOpen) return true;
    if (this.view !== 'main') {
      this._goMain();
      return true;
    }
    return false;
  }

  _showView(view) {
    this.view = view;
    this.mainView.classList.toggle('is-hidden', view !== 'main');
    this.editorView.classList.toggle('is-hidden', view !== 'editor');
    this.newView.classList.toggle('is-hidden', view !== 'new');
    if (view !== 'editor' && this.preview) this.preview.setActive(false);
    if (view !== 'main') this._cancelBenchmark();
  }

  _goMain() {
    this._showView('main');
    this.confirmSellId = null;
    this._renderMain();
  }

  _refreshMoney() {
    const value = this.economy.format().replace('$', '');
    for (const el of Object.values(this.moneyEls)) {
      if (el) el.textContent = value;
    }
  }

  _onManagerChange(event) {
    if (!this.isOpen) return;
    this._refreshMoney();

    if (this.benchmark && event && event.type === 'pc-changed' && event.pcId === this.benchmark.pcId) {
      this._cancelBenchmark();
    }

    if (!this.selectedPcId || !this.pcManager.getPC(this.selectedPcId)) {
      this.selectedPcId = this.pcManager.pcs[0] ? this.pcManager.pcs[0].id : null;
    }

    if (this.view === 'main') {
      this._renderMain();
    } else if (this.view === 'editor') {
      const pc = this.pcManager.getPC(this.selectedPcId);
      if (!pc) {
        this._goMain();
        return;
      }
      this._renderEditor(pc);
    } else if (this.view === 'new') {
      this._captureCustomInputs();
      this._renderNewView();
    }
  }

  /* ================================================================ */
  /* Ana görünüm: PC listesi + detay                                  */
  /* ================================================================ */

  _renderMain() {
    this._refreshMoney();
    this.capacityEl.textContent = `${this.pcManager.pcs.length} / ${this.pcManager.capacity} İSTASYON`;
    this.freeStationsEl.textContent = String(this.pcManager.freeStationCount);

    this._renderPcList();

    const pc = this.selectedPcId ? this.pcManager.getPC(this.selectedPcId) : null;
    if (!pc) {
      this.detailEl.innerHTML = `
        <div class="detail-empty">
          <span class="empty-icon">＋</span>
          <h3>Henüz bilgisayar yok</h3>
          <p>“Yeni PC Satın Al” ile hazır bir sistem ya da boş kasa satın alarak atölyeni kurmaya başla.</p>
        </div>`;
      return;
    }

    this.detailEl.innerHTML = this._buildDetailHtml(pc);
  }

  _renderPcList() {
    this.pcListEl.replaceChildren();
    if (this.pcManager.pcs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pc-list-empty';
      empty.textContent = 'Henüz sahip olduğun bir bilgisayar yok.';
      this.pcListEl.appendChild(empty);
      return;
    }

    for (const pc of this.pcManager.pcs) {
      const station = this.pcManager.getStation(pc.stationIndex);
      const status = this.pcManager.getStatus(pc);
      const stats = computeBuildStats(pc.components, pc.assembly);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pc-list-item pc-tone--${status.tone}${pc.id === this.selectedPcId ? ' is-selected' : ''}`;
      btn.dataset.selectPc = pc.id;
      btn.innerHTML = `
        <span class="pc-item-top">
          <span class="pc-item-id">PC #${String(pc.number).padStart(3, '0')}</span>
          <span class="pc-status pc-status--${status.tone}"><i></i>${esc(status.label)}</span>
        </span>
        <strong class="pc-item-name">${esc(pc.name)}</strong>
        <small class="pc-item-sub">${esc(station ? station.name : 'İstasyon yok')} · ${esc(this._caseName(pc))}</small>
        <span class="pc-item-metrics">
          <span>Puan <b>${stats.performanceScore}</b></span>
          <span>GPU <b>${stats.gpuCount}×</b></span>
          <span><b>${stats.vramGB}</b> GB VRAM</span>
        </span>`;
      this.pcListEl.appendChild(btn);
    }
  }

  _caseName(pc) {
    const c = getPart(pc.components.case);
    return c ? c.name : 'Kasa yok';
  }

  _buildDetailHtml(pc) {
    const status = this.pcManager.getStatus(pc);
    const stats = computeBuildStats(pc.components, pc.assembly);
    const validation = validateBuild(pc.components);
    const station = this.pcManager.getStation(pc.stationIndex);
    const label = this.pcManager.getLabel(pc);
    const r = stats;
    const confirmOpen = this.confirmSellId === pc.id;
    const sellRefund = Math.round(this._installedValue(pc) * 0.6);
    const benchmarkActive = this.benchmark && this.benchmark.pcId === pc.id;
    const benchmark = pc.lastBenchmark;

    const actionButtons = `
      <div class="detail-actions">
        <button class="btn btn-primary btn-sm action-btn" type="button" data-action="view3d" title="Bu bilgisayarı 3D dünyada incele">
          <span>3D'de İncele</span><span class="btn-mini-icon">◉</span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn" type="button" data-action="edit">
          <span>Parçaları Düzenle</span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn" type="button" data-action="upgrade">
          <span>Yükselt</span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn ${pc.powerOn ? 'is-power-on' : ''}" type="button" data-action="power">
          <span>${pc.powerOn ? 'Kapat' : 'Başlat'}</span>
          <span class="power-dot"></span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn" type="button" data-action="benchmark">
          <span>Benchmark Çalıştır</span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn is-disabled" type="button" disabled title="AI modelleri Aşama 2'de eklenecek">
          <span>AI Modeli Ata</span><span class="soon-badge">AŞAMA 2</span>
        </button>
        <button class="btn btn-ghost btn-sm action-btn action-danger" type="button" data-action="sell">
          <span>Sil / Sat</span>
        </button>
      </div>`;

    const confirmBox = confirmOpen
      ? `<div class="confirm-sell-box">
           <div>
             <strong>${esc(label)} satılsın mı?</strong>
             <p>Bilgisayar ve üzerindeki tüm parçalar kaldırılır; istasyon boşalır. Parça değerinin %60'ı iade edilir: <b>${this.economy.format(sellRefund)}</b></p>
           </div>
           <div class="confirm-sell-actions">
             <button class="btn btn-ghost btn-sm" type="button" data-action="cancel-sell">Vazgeç</button>
             <button class="btn btn-danger btn-sm" type="button" data-action="confirm-sell">Sat ve Kaldır (+${this.economy.format(sellRefund)})</button>
           </div>
         </div>`
      : '';

    const benchmarkBox = benchmarkActive
      ? `<div class="benchmark-box">
           <div class="benchmark-head"><span>Benchmark çalışıyor</span><strong id="benchmark-percent">%${Math.round((this.benchmark.progress || 0) * 100)}</strong></div>
           <div class="benchmark-track"><span id="benchmark-fill" style="width:${Math.round((this.benchmark.progress || 0) * 100)}%"></span></div>
           <small>CPU, GPU, bellek ve depolama test ediliyor... Fanlar tam yükte.</small>
         </div>`
      : '';

    const statsCards = `
      <div class="stat-grid">
        <div class="stat-card stat-card--accent">
          <small>PERFORMANS PUANI</small>
          <strong>${stats.performanceScore}</strong>
          <span>GPU puanı ${stats.gpuScore} · CPU puanı ${stats.cpuScore}</span>
        </div>
        <div class="stat-card">
          <small>EKRAN KARTI</small>
          <strong>${stats.gpuCount}× GPU</strong>
          <span>${stats.vramGB} GB toplam VRAM · Puan ${stats.gpuScore}</span>
        </div>
        <div class="stat-card">
          <small>BELLEK</small>
          <strong>${stats.ramGB} GB</strong>
          <span>${stats.ramSticks} modül · ${stats.ramSpeed || '—'} MHz</span>
        </div>
        <div class="stat-card">
          <small>GÜÇ TÜKETİMİ</small>
          <strong>${Math.ceil(stats.power.acPower)} W</strong>
          <span>${stats.power.requiredPsuW}W gerekli · PSU ${stats.power.psuWattage}W</span>
        </div>
        <div class="stat-card stat-card--${stats.thermalStatus}">
          <small>SICAKLIK (TAM YÜK)</small>
          <strong>CPU ${stats.cpuLoadTemp}°C</strong>
          <span>GPU ${stats.gpuLoadTemp}°C · Boşta CPU ${stats.cpuIdleTemp}°C</span>
        </div>
        <div class="stat-card">
          <small>SOĞUTMA & TERMAL</small>
          <strong>${Math.round(stats.cooling.coolingScore)} puan</strong>
          <span>Hava akışı ${stats.cooling.airflow} · Fan ${stats.cooling.fanCount}/${stats.cooling.fanSlots} · Kısılma %${Math.round(stats.throttleFactor * 100)}</span>
        </div>
      </div>`;

    const aiCards = stats.aiGenerations
      .map((g) => {
        const ok = g.ready;
        const missing = g.missing.length ? g.missing.join(' · ') : 'Tüm gereksinimler karşılanıyor';
        const clusterNote = g.minPcs > 1 ? ` · ${g.minPcs} PC kümesi gerekir` : '';
        return `<div class="ai-gen-card ${ok ? 'is-ready' : ''}" style="--gen-color:${g.color}" title="${esc(missing + clusterNote)}">
          <span class="ai-gen-code" style="color:${g.color}">${g.code}</span>
          <div><strong>${g.name}</strong><small>${ok ? 'Hazır' : g.missing[0] || 'Eksik'}${clusterNote}</small></div>
          <span class="ai-gen-state">${ok ? '✓' : '…'}</span>
        </div>`;
      })
      .join('');

    const slotCards = SLOT_ORDER.map((slot) => {
      const summary = this._slotSummary(pc, slot);
      const missing = !summary.installed;
      return `<div class="detail-slot-card${missing ? ' is-missing' : ''}">
        <span class="slot-code">${SLOT_INFO[slot].code}</span>
        <div class="detail-slot-info">
          <small>${SLOT_INFO[slot].label}</small>
          <strong>${esc(summary.text)}</strong>
        </div>
        <button class="slot-edit-btn" type="button" data-action="manage-slot" data-slot="${slot}">${missing ? 'Tak' : 'Değiştir'}</button>
      </div>`;
    }).join('');

    const benchmarkHtml = benchmark
      ? `<div class="benchmark-result">
          <span class="eyebrow">SON BENCHMARK</span>
          <strong>${benchmark.score} puan</strong>
          <span>CPU ${benchmark.cpuLoadTemp}°C · GPU ${benchmark.gpuLoadTemp}°C · ${benchmark.acPower}W · Termal kısılma %${benchmark.throttlePercent}</span>
        </div>`
      : '';

    const missingBlock =
      !validation.valid && validation.missing.length
        ? `<div class="detail-warning">
            <strong>Montaj tamamlanmadı.</strong>
            <span>Eksik: ${validation.missing.map((m) => SLOT_INFO[m.slot].label).join(', ')}. PC'yi açmak ve benchmark çalıştırmak için tüm zorunlu parçaları tak.</span>
          </div>`
        : '';

    return `
      <div class="detail-head">
        <div>
          <span class="eyebrow">PC #${String(pc.number).padStart(3, '0')} · ${esc(station ? station.name : 'İstasyon')}</span>
          <h3>${esc(pc.name)} <span class="pc-status pc-status--${status.tone}"><i></i>${esc(status.label)}</span></h3>
        </div>
      </div>
      ${actionButtons}
      ${confirmBox}
      ${benchmarkBox}
      ${benchmarkHtml}
      ${missingBlock}
      <div class="detail-section">
        <div class="detail-section-head"><span>SİSTEM DURUMU</span><span>Anlık hesaplanan değerler</span></div>
        ${statsCards}
      </div>
      <div class="detail-section">
        <div class="detail-section-head"><span>AI JENERASYON HAZIRLIĞI</span><span>Tek PC donanım yeterliliği</span></div>
        <div class="ai-gen-grid">${aiCards}</div>
      </div>
      <div class="detail-section">
        <div class="detail-section-head"><span>DONANIM PARÇALARI</span><span>Parçayı değiştirmek için tıkla</span></div>
        <div class="detail-slots">${slotCards}</div>
      </div>
      <p class="detail-footnote">${esc(label)} · ${validation.valid ? `Kurulum tamam · Performans ${stats.performanceScore} puan · ${Math.ceil(stats.power.acPower)}W tüketim` : 'Eksik parçalar var — PC bu haliyle açılamaz'} · Tüm değişiklikler 3D kasaya anında yansır.</p>`;
  }

  _installedValue(pc) {
    let total = 0;
    for (const slot of SLOT_ORDER) {
      const val = pc.components[slot];
      if (Array.isArray(val)) {
        for (const id of val) total += getPart(id)?.price || 0;
      } else {
        total += getPart(val)?.price || 0;
      }
    }
    return total;
  }

  _slotSummary(pc, slot) {
    const val = pc.components[slot];
    if (slot === 'fans') {
      const list = val || [];
      if (!list.length) return { installed: false, text: 'Takılı değil' };
      const rgbCount = list.filter((id) => getPart(id)?.rgb).length;
      return { installed: true, text: `${list.length} fan${rgbCount ? ` · ${rgbCount} RGB` : ''}` };
    }
    if (Array.isArray(val)) {
      if (!val.length) return { installed: false, text: 'Takılı değil' };
      const names = val.map((id) => getPart(id)?.shortName || '?');
      if (names.length === 1) return { installed: true, text: names[0] };
      const unique = new Set(val);
      if (unique.size === 1) return { installed: true, text: `${val.length}× ${names[0]}` };
      return { installed: true, text: names.join(' + ') };
    }
    const part = getPart(val);
    return part ? { installed: true, text: part.shortName } : { installed: false, text: 'Takılı değil' };
  }

  _handleDetailAction(action, data) {
    const pc = this.pcManager.getPC(this.selectedPcId);
    if (!pc && action !== 'cancel-sell') return;

    switch (action) {
      case 'view3d': {
        this._cancelBenchmark();
        if (typeof this.onInspectPC === 'function') this.onInspectPC(pc.id);
        break;
      }
      case 'edit': {
        this.editorMode = 'edit';
        this.openEditor(pc.id, 'edit', this.editorSlot);
        break;
      }
      case 'upgrade': {
        this.openEditor(pc.id, 'upgrade', null);
        break;
      }
      case 'manage-slot': {
        this.openEditor(pc.id, 'edit', data.slot);
        break;
      }
      case 'power': {
        const result = this.pcManager.togglePower(pc.id);
        if (!result.ok) {
          this._reportErrors(result.errors);
        } else {
          this.hud.showToast(
            pc.powerOn ? `${this.pcManager.getLabel(pc)} başlatıldı.` : `${this.pcManager.getLabel(pc)} kapatıldı.`,
            { tone: 'info', duration: 1900 }
          );
        }
        break;
      }
      case 'benchmark': {
        this._startBenchmark(pc.id);
        break;
      }
      case 'sell': {
        this.confirmSellId = pc.id;
        this._renderMain();
        break;
      }
      case 'cancel-sell': {
        this.confirmSellId = null;
        this._renderMain();
        break;
      }
      case 'confirm-sell': {
        this._cancelBenchmark();
        const result = this.pcManager.sellPC(pc.id);
        this.confirmSellId = null;
        if (!result.ok) this._reportErrors(result.errors);
        else this.hud.showToast(`${result.label} satıldı. Hesaba ${this.economy.format(result.refund)} eklendi.`, { tone: 'success', duration: 3200 });
        break;
      }
      default:
        break;
    }
  }

  /* ================================================================ */
  /* Benchmark                                                        */
  /* ================================================================ */

  _startBenchmark(pcId) {
    if (this.benchmark) return;
    const pc = this.pcManager.getPC(pcId);
    if (!pc) return;
    const validation = validateBuild(pc.components);
    if (!validation.valid) {
      this.hud.showToast('Benchmark için önce eksik parçaları tamamlamalısın.', { tone: 'warn', duration: 3000 });
      return;
    }
    if (!pc.powerOn) {
      this.hud.showToast('Benchmark çalıştırmak için bilgisayarı açmalısın.', { tone: 'warn', duration: 3000 });
      return;
    }

    const builder = this.pcManager.getBuilder(pcId);
    if (builder) builder.setLoad(1);

    this.benchmark = {
      pcId,
      progress: 0,
      startedAt: performance.now(),
      timer: null,
    };

    this.benchmark.timer = window.setInterval(() => {
      if (!this.benchmark) return;
      const elapsed = performance.now() - this.benchmark.startedAt;
      const progress = Math.min(1, elapsed / BENCHMARK_DURATION_MS);
      this.benchmark.progress = progress;
      this._updateBenchmarkProgress(progress);
      if (progress >= 1) {
        const bench = this.benchmark;
        window.clearInterval(bench.timer);
        this.benchmark = null;
        if (builder) builder.setLoad(0);
        const result = this.pcManager.runBenchmark(bench.pcId);
        if (result.ok && this.isOpen) {
          this.hud.showToast(
            `Benchmark tamamlandı: ${result.result.score} puan · CPU ${result.result.cpuLoadTemp}°C · GPU ${result.result.gpuLoadTemp}°C`,
            { tone: 'success', duration: 3600 }
          );
        }
      }
    }, 40);

    this._renderMain();
  }

  _updateBenchmarkProgress(progress) {
    const fill = document.getElementById('benchmark-fill');
    const pct = document.getElementById('benchmark-percent');
    if (fill) fill.style.width = `${Math.round(progress * 100)}%`;
    if (pct) pct.textContent = `%${Math.round(progress * 100)}`;
  }

  _cancelBenchmark() {
    if (!this.benchmark) return;
    const { timer, pcId } = this.benchmark;
    window.clearInterval(timer);
    const builder = this.pcManager.getBuilder(pcId);
    if (builder) builder.setLoad(0);
    this.benchmark = null;
  }

  /* ================================================================ */
  /* Parça düzenleme / yükseltme görünümü                             */
  /* ================================================================ */

  openEditor(pcId, mode = 'edit', slot = null) {
    const pc = this.pcManager.getPC(pcId);
    if (!pc) return;
    this._cancelBenchmark();
    this.selectedPcId = pcId;
    this.editorMode = mode === 'upgrade' ? 'upgrade' : 'edit';
    if (slot) this.editorSlot = slot;
    else if (!this.editorSlot) this.editorSlot = 'gpu';
    this.confirmSellId = null;
    this._showView('editor');
    this._renderEditor(pc);
  }

  _renderEditor(pc) {
    if (!pc) return;
    this._refreshMoney();
    const validation = validateBuild(pc.components);
    const stats = computeBuildStats(pc.components, pc.assembly);

    this.editorPcName.textContent = this.pcManager.getLabel(pc);
    this.editorModeBadge.textContent = this.editorMode === 'upgrade' ? 'YÜKSELTME ÖNERİLERİ' : 'PARÇA DÜZENLEME';
    this.editorModeBadge.classList.toggle('is-upgrade', this.editorMode === 'upgrade');
    this.btnUpgradeAll.querySelector('span').textContent =
      this.editorMode === 'upgrade' ? 'Parça Düzenle' : 'Yükseltme Önerileri';

    // 3D önizleme
    if (this.preview) {
      this.preview.setPC(pc);
      this.preview.setActive(true);
    }

    // Doğrulama kutusu
    if (validation.valid) {
      this.editorValidation.className = 'validation-box is-valid';
      this.editorValidation.innerHTML = `
        <span class="validation-icon">✓</span>
        <div>
          <strong>Sistem tamamlandı · Çalışmaya hazır</strong>
          <small>Performans ${stats.performanceScore} puan · ${Math.ceil(stats.power.acPower)}W tüketim · Tam yük ${stats.maxLoadTemp}°C · PSU ihtiyacı ${stats.power.requiredPsuW}W</small>
        </div>`;
    } else {
      const missingLabels = validation.missing.map((m) => SLOT_INFO[m.slot].label).join(', ');
      const conflictLines = validation.conflicts.map((c) => `<li>${esc(c.message)}</li>`).join('');
      this.editorValidation.className = 'validation-box is-incomplete';
      this.editorValidation.innerHTML = `
        <span class="validation-icon">!</span>
        <div>
          <strong>${validation.conflicts.length ? 'Uyumsuz parçalar var' : 'Montaj tamamlanmadı'}</strong>
          <small>${validation.missing.length ? `Eksik: ${esc(missingLabels)}` : 'Çakışmaları giderin.'}</small>
          ${conflictLines ? `<ul class="validation-conflicts">${conflictLines}</ul>` : ''}
        </div>`;
    }

    // Slot kartları (3×3)
    const slotCards = SLOT_ORDER.map((slot) => {
      const summary = this._slotSummary(pc, slot);
      const active = this.editorMode === 'edit' && slot === this.editorSlot;
      return `<button type="button" class="slot-card${active ? ' is-active' : ''}${summary.installed ? '' : ' is-missing'}" data-editor-slot="${slot}">
        <span class="slot-card-top"><span class="slot-code">${SLOT_INFO[slot].code}</span><span class="slot-state">${summary.installed ? '✓' : '!'}</span></span>
        <small>${SLOT_INFO[slot].label}</small>
        <strong>${esc(summary.text)}</strong>
      </button>`;
    }).join('');
    this.editorSlots.innerHTML = slotCards;

    // Seçici panel
    if (this.editorMode === 'upgrade') {
      this._renderUpgradePicker(pc);
    } else {
      this._renderEditPicker(pc, this.editorSlot);
    }
  }

  _renderEditPicker(pc, slot) {
    const info = SLOT_INFO[slot];
    const isArray = ARRAY_SLOTS.includes(slot);
    const validation = validateBuild(pc.components);

    this.pickerEyebrow.textContent = `${info.code} · PARÇA SEÇ`;
    this.pickerTitle.textContent = info.label;
    this.pickerHint.textContent = info.desc;

    const installed = pc.components[slot];
    const installedList = isArray
      ? (installed || []).map((id, index) => ({ part: getPart(id), index })).filter((x) => x.part)
      : installed
        ? [{ part: getPart(installed), index: null }].filter((x) => x.part)
        : [];

    let html = '';

    // Mevcut takılı parçalar
    html += `<div class="installed-box">
      <div class="installed-head"><span>TAKILI ${installedList.length > 1 ? `(${installedList.length})` : ''}</span><span>${info.label}</span></div>`;
    if (installedList.length === 0) {
      html += `<p class="installed-empty">Bu yuvada henüz parça yok. Aşağıdan uyumlu bir parça takabilirsin.</p>`;
    } else {
      html += installedList
        .map(({ part, index }) => {
          const rev = this.pcManager.economy.format(part.price);
          return `<div class="installed-item">
            <span class="part-dot" style="background:${part.color}"></span>
            <div class="installed-info"><strong>${esc(part.name)}</strong><small>${esc(part.spec)}</small></div>
            <span class="installed-price">${rev}</span>
            <button type="button" class="btn btn-ghost btn-xs" data-remove-slot="${slot}" data-remove-index="${index === null ? '' : index}">Çıkar</button>
          </div>`;
        })
        .join('');
    }
    html += '</div>';

    if (!validation.valid) {
      const missingHere = validation.missing.some((m) => m.slot === slot);
      if (missingHere && installedList.length === 0) {
        html += `<p class="picker-note picker-note--warn">Bu yuva zorunlu: sistemin tamamlanması için buraya uygun bir parça takılmalı.</p>`;
      }
    }

    // Aday parçalar
    const parts = getPartsBySlot(slot);
    html += `<div class="picker-cards">`;
    for (const part of parts) {
      const current = !isArray && installed === part.id;
      const owned = this.pcManager.getInventoryCount(part.id);
      const canAfford = this.economy.canAfford(part.price);

      // Aksiyon belirleme: ekle veya (çoklu yuvada doluysa) değiştir
      let evalResult = checkInstall(pc.components, slot, part.id, null);
      let replaceIndex = null;
      let actionWord = isArray ? 'Ekle' : 'Değiştir';
      let replacedPart = null;

      if (current) {
        // Zaten takılı
      } else if (!evalResult.ok && isArray) {
        const existing = pc.components[slot] || [];
        for (let i = 0; i < existing.length; i++) {
          const alt = checkInstall(pc.components, slot, part.id, i);
          if (alt.ok) {
            evalResult = alt;
            replaceIndex = i;
            replacedPart = getPart(existing[i]);
            actionWord = 'Değiştir';
            break;
          }
        }
      }

      if (!isArray && (pc.components[slot] || null)) actionWord = 'Değiştir';

      let cardClass = 'picker-card';
      let statusHtml = '';
      let actionsHtml = '';

      if (current) {
        cardClass += ' is-current';
        statusHtml = `<p class="picker-status picker-status--ok">✓ Bu parça şu anda takılı.</p>`;
      } else if (evalResult.ok) {
        cardClass += ' is-compatible';
        if (replacedPart) {
          statusHtml = `<p class="picker-status picker-status--ok">✓ Uyumlu · <b>${esc(replacedPart.shortName)}</b> yerine takılacak (eski parça envantere döner).</p>`;
        } else if (isArray && (pc.components[slot] || []).length > 0) {
          statusHtml = `<p class="picker-status picker-status--ok">✓ Uyumlu · mevcut sistemin yanına eklenecek.</p>`;
        } else {
          statusHtml = `<p class="picker-status picker-status--ok">✓ Uyumlu · bu yuvaya takılabilir.</p>`;
        }

        const replaceAttr = replaceIndex === null ? '' : String(replaceIndex);
        const inventoryBtn =
          owned > 0
            ? `<button type="button" class="btn btn-primary btn-sm" data-install-part="${part.id}" data-slot="${slot}" data-buy="0" data-replace="${replaceAttr}">${actionWord} · Envanterden (${owned})</button>`
            : '';
        const buyBtn = `<button type="button" class="btn ${owned > 0 ? 'btn-ghost' : 'btn-primary'} btn-sm${canAfford ? '' : ' is-disabled'}" data-install-part="${part.id}" data-slot="${slot}" data-buy="1" data-replace="${replaceAttr}" ${canAfford ? '' : 'disabled'}>${canAfford ? `Satın Al & ${actionWord}` : 'Yetersiz bütçe'} · ${this.economy.format(part.price)}</button>`;
        actionsHtml = `<div class="picker-actions">${inventoryBtn}${buyBtn}</div>`;
      } else {
        cardClass += ' is-locked';
        const reasons = evalResult.errors.map((err) => `<li>${esc(err)}</li>`).join('');
        statusHtml = `<ul class="picker-reasons">${reasons}</ul>`;
        actionsHtml = `<div class="picker-actions"><button type="button" class="btn btn-ghost btn-sm is-disabled" disabled>Uyumsuz</button></div>`;
      }

      html += `<article class="${cardClass}" style="--part-color:${part.color}">
        <div class="picker-card-main">
          <div class="picker-card-head">
            <span class="part-tier">T${part.tier}</span>
            <strong>${esc(part.name)}</strong>
            <span class="part-owned">Envanter: ${owned}</span>
            <span class="picker-price">${this.economy.format(part.price)}</span>
          </div>
          <p class="picker-spec">${esc(part.spec)}</p>
          <p class="picker-desc">${esc(part.description)}</p>
          ${statusHtml}
        </div>
        ${actionsHtml}
      </article>`;
    }
    html += '</div>';

    this.pickerList.innerHTML = html;
  }

  _renderUpgradePicker(pc) {
    this.pickerEyebrow.textContent = 'AKILLI YÜKSELTME';
    this.pickerTitle.textContent = 'Yükseltme Önerileri';
    this.pickerHint.textContent =
      'Uyumluluk denetiminden geçen; performans, sıcaklık veya AI hazırlığı kazandıran yükseltmeler.';

    const validation = validateBuild(pc.components);
    if (!validation.valid) {
      this.pickerList.innerHTML = `<div class="picker-empty">
        <strong>Önce sistemi tamamla</strong>
        <p>Yükseltme önerileri yalnızca eksiksiz ve uyumlu sistemler için hesaplanır. Sol taraftaki eksik yuvaları tamamla.</p>
      </div>`;
      return;
    }

    const suggestions = this.pcManager.getUpgradeSuggestions(pc.id);
    if (!suggestions.length) {
      this.pickerList.innerHTML = `<div class="picker-empty">
        <strong>Bu sistem için yeni bir yükseltme önerisi yok</strong>
        <p>Mevcut donanım, katalogdaki tüm anlamlı geliştirmeleri zaten karşılıyor. Farklı bir yuva seçip manuel olarak parça değiştirebilirsin.</p>
      </div>`;
      return;
    }

    const html = suggestions
      .map((s) => {
        const owned = this.pcManager.getInventoryCount(s.part.id);
        const canAfford = this.economy.canAfford(s.part.price);
        const targetText = s.replacedPart
          ? `<b>${esc(s.replacedPart.shortName)}</b> yerine`
          : s.isAdd
            ? (pc.components[s.slot] || []).length > 0
              ? 'Mevcut sistemin yanına'
              : 'Boş yuvaya'
            : 'Mevcut parçanın yerine';
        const replaceAttr = s.replaceIndex === null || s.replaceIndex === undefined ? '' : String(s.replaceIndex);
        const inventoryBtn =
          owned > 0
            ? `<button type="button" class="btn btn-primary btn-sm" data-install-part="${s.part.id}" data-slot="${s.slot}" data-buy="0" data-replace="${replaceAttr}">Uygula · Envanterden (${owned})</button>`
            : '';
        const buyBtn = `<button type="button" class="btn ${owned > 0 ? 'btn-ghost' : 'btn-primary'} btn-sm${canAfford ? '' : ' is-disabled'}" data-install-part="${s.part.id}" data-slot="${s.slot}" data-buy="1" data-replace="${replaceAttr}" ${canAfford ? '' : 'disabled'}>${canAfford ? 'Satın Al & Uygula' : 'Yetersiz bütçe'} · ${this.economy.format(s.part.price)}</button>`;

        return `<article class="picker-card picker-card--suggestion is-compatible" style="--part-color:${s.part.color}">
          <div class="picker-card-main">
            <div class="picker-card-head">
              <span class="part-tier">${SLOT_INFO[s.slot].code}</span>
              <span class="suggestion-slot">${SLOT_INFO[s.slot].label}</span>
              <span class="part-owned">Envanter: ${owned}</span>
              <span class="picker-price">${this.economy.format(s.part.price)}</span>
            </div>
            <strong class="suggestion-name">${esc(s.part.name)}</strong>
            <p class="picker-spec">${esc(s.part.spec)}</p>
            <p class="picker-desc">${targetText} takılacak · ${esc(s.part.description)}</p>
            <div class="effect-chips">${s.effects.map((e) => `<span class="effect-chip">${esc(e)}</span>`).join('')}</div>
          </div>
          <div class="picker-actions">${inventoryBtn}${buyBtn}</div>
        </article>`;
      })
      .join('');

    this.pickerList.innerHTML = html;
  }

  _handleInstall(data) {
    const pc = this.pcManager.getPC(this.selectedPcId);
    if (!pc) return;
    const slot = data.slot;
    const partId = data.installPart;
    const buy = data.buy === '1';
    const replaceIndex = data.replace === '' || data.replace === undefined ? null : Number(data.replace);

    const result = this.pcManager.installPart(pc.id, slot, partId, { buy, replaceIndex });
    if (!result.ok) {
      this._reportErrors(result.errors);
      return;
    }
    const part = getPart(partId);
    if (buy) {
      this.hud.showToast(`${part.name} satın alındı ve takıldı.`, { tone: 'success', duration: 2400 });
    } else {
      this.hud.showToast(`${part.name} envanterden takıldı${result.oldId ? ` · ${getPart(result.oldId)?.shortName || 'eski parça'} envantere döndü` : ''}.`, {
        tone: 'success',
        duration: 2400,
      });
    }
  }

  _handleRemove(slot, indexRaw) {
    const pc = this.pcManager.getPC(this.selectedPcId);
    if (!pc) return;
    const isArray = ARRAY_SLOTS.includes(slot);
    const index = isArray ? Number(indexRaw) : null;
    const partName = isArray
      ? getPart((pc.components[slot] || [])[index])?.name || 'Parça'
      : getPart(pc.components[slot])?.name || 'Parça';
    const result = this.pcManager.removePart(pc.id, slot, index);
    if (!result.ok) {
      this._reportErrors(result.errors);
      return;
    }
    this.hud.showToast(`${partName} çıkarıldı ve envantere eklendi.`, { tone: 'info', duration: 2200 });
  }

  /* ================================================================ */
  /* Yeni PC satın alma görünümü                                      */
  /* ================================================================ */

  _captureCustomInputs() {
    const nameInput = document.getElementById('custom-pc-name');
    const caseSelect = document.getElementById('custom-case-select');
    if (nameInput) this.customPcName = nameInput.value;
    if (caseSelect) this.customCaseId = caseSelect.value;
  }

  _renderNewView() {
    this._refreshMoney();
    const free = this.pcManager.getFreeStationIndex();
    const presets = this.pcManager.getPresets();
    const cases = getPartsBySlot('case');
    if (!this.customCaseId || !getPart(this.customCaseId)) this.customCaseId = cases[0]?.id || null;

    let html = `
      <div class="new-tabs">
        <button type="button" class="new-tab${this.newPcTab === 'preset' ? ' is-active' : ''}" data-new-tab="preset">Hazır Sistemler</button>
        <button type="button" class="new-tab${this.newPcTab === 'custom' ? ' is-active' : ''}" data-new-tab="custom">Boş Kasa ile Özel Kurulum</button>
        <span class="new-station-info">${free === null ? 'Tüm istasyonlar dolu' : `Yeni PC için istasyon: <b>${esc(this.pcManager.getStation(free).name)}</b>`}</span>
      </div>`;

    if (free === null) {
      html += `<div class="new-warning"><strong>Dükkân kapasitesi dolu.</strong> Yeni bir bilgisayar alabilmek için önce mevcut bir PC'yi satmalısın.</div>`;
    }

    if (this.newPcTab === 'preset') {
      html += `<div class="preset-grid">`;
      for (const preset of presets) {
        const canAfford = this.economy.canAfford(preset.price);
        const disabled = free === null || !canAfford || !preset.validation.valid;
        const readyGens = preset.stats.aiGenerations.filter((g) => g.ready).map((g) => g.code);
        const r = preset.components;
        const partLine = [
          getPart(r.case)?.shortName,
          getPart(r.cpu)?.shortName,
          r.gpu.map((id) => getPart(id)?.shortName).join(' + '),
          `${preset.stats.ramGB}GB RAM`,
          `${preset.stats.vramGB}GB VRAM`,
        ]
          .filter(Boolean)
          .join(' · ');
        html += `<article class="preset-card" style="--preset-accent:${preset.accent}">
          <div class="preset-head">
            <span class="preset-tag">HAZIR SİSTEM</span>
            <span class="preset-ai">AI: ${readyGens.length ? readyGens.join(', ') : '—'}</span>
          </div>
          <h4>${esc(preset.name)}</h4>
          <p class="preset-tagline">${esc(preset.tagline)}</p>
          <p class="preset-parts">${esc(partLine)}</p>
          <div class="preset-metrics">
            <span><small>Performans</small><b>${preset.stats.performanceScore}</b></span>
            <span><small>Güç</small><b>${Math.ceil(preset.stats.power.acPower)}W</b></span>
            <span><small>Sıcaklık</small><b>${preset.stats.maxLoadTemp}°C</b></span>
            <span><small>Soğutma</small><b>${Math.round(preset.stats.cooling.coolingScore)}</b></span>
          </div>
          <div class="preset-foot">
            <strong class="preset-price">${this.economy.format(preset.price)}</strong>
            <button type="button" class="btn btn-primary btn-sm${disabled ? ' is-disabled' : ''}" data-buy-preset="${preset.id}" ${disabled ? 'disabled' : ''}>
              ${free === null ? 'İstasyon Yok' : canAfford ? 'Satın Al & Kur' : 'Yetersiz Bütçe'}
            </button>
          </div>
        </article>`;
      }
      html += `</div>
      <p class="new-footnote">Hazır sistemler katalogdaki güncel parça fiyatlarıyla hesaplanır. Satın aldıktan sonra PC Management içinden tüm parçaları değiştirebilirsin.</p>`;
    } else {
      const selectedCase = getPart(this.customCaseId);
      const casePrice = selectedCase ? selectedCase.price : 0;
      const canAfford = this.economy.canAfford(casePrice);
      const disabled = free === null || !selectedCase || !canAfford;
      const caseOptions = cases
        .map(
          (c) =>
            `<option value="${c.id}" ${c.id === this.customCaseId ? 'selected' : ''}>${esc(c.name)} — ${this.economy.format(c.price)} (${c.formFactors.join('/')}, GPU ≤${c.maxGpuLength}mm, ${c.fanSlots} fan)</option>`
        )
        .join('');
      html += `<div class="custom-build">
        <div class="custom-form">
          <span class="eyebrow">ÖZEL KURULUM</span>
          <h4>Boş kasayla başla, parçaları tek tek tak</h4>
          <p>Yalnızca kasayı satın alarak başlarsın. Ardından PC Management → Parçaları Düzenle ekranında anakart, CPU, GPU, RAM, depolama, PSU, soğutucu ve fanları envanterden ya da mağazadan satın alarak takarsın. Sistem tamamlanmadan PC açılmaz.</p>
          <label class="form-row" for="custom-pc-name"><span>Bilgisayar adı</span>
            <input id="custom-pc-name" type="text" maxlength="32" placeholder="Örn. Atölye PC" value="${esc(this.customPcName)}" autocomplete="off" spellcheck="false">
          </label>
          <label class="form-row" for="custom-case-select"><span>Kasa modeli</span>
            <select id="custom-case-select">${caseOptions}</select>
          </label>
          ${selectedCase ? `<p class="custom-case-detail"><b>${esc(selectedCase.name)}</b> · ${esc(selectedCase.spec)}<br>${esc(selectedCase.description)}</p>` : ''}
        </div>
        <div class="custom-summary">
          <small>BAŞLANGIÇ MALİYETİ</small>
          <strong>${this.economy.format(casePrice)}</strong>
          <span>${selectedCase ? `${esc(selectedCase.shortName)} kasası` : 'Kasa seçilmedi'}</span>
          <button type="button" class="btn btn-primary${disabled ? ' is-disabled' : ''}" data-buy-custom="1" ${disabled ? 'disabled' : ''}>
            ${free === null ? 'İstasyon Yok' : canAfford ? 'Kasayı Satın Al & Kuruluma Başla' : 'Yetersiz Bütçe'}
          </button>
          <p>Kurulum sonrası parça düzenleyici otomatik açılır.</p>
        </div>
      </div>`;
    }

    this.newPcBody.innerHTML = html;
  }

  _buyPreset(presetId) {
    const result = this.pcManager.createPCFromPreset(presetId, { stationIndex: null });
    if (!result.ok) {
      this._reportErrors(result.errors);
      return;
    }
    this.selectedPcId = result.pc.id;
    this.newPcTab = 'preset';
    this._showView('main');
    this._renderMain();
    this.hud.showToast(`${this.pcManager.getLabel(result.pc)} satın alındı ve istasyona kuruldu.`, {
      tone: 'success',
      duration: 3200,
    });
  }

  _buyCustom() {
    this._captureCustomInputs();
    const result = this.pcManager.createCustomPC({
      name: this.customPcName,
      caseId: this.customCaseId,
      stationIndex: null,
    });
    if (!result.ok) {
      this._reportErrors(result.errors);
      return;
    }
    this.selectedPcId = result.pc.id;
    this.customPcName = '';
    this.customCaseId = null;
    this.hud.showToast(`${this.pcManager.getLabel(result.pc)} için kasa satın alındı. Şimdi parçaları tak.`, {
      tone: 'success',
      duration: 3200,
    });
    this.openEditor(result.pc.id, 'edit', 'motherboard');
  }

  /* ================================================================ */
  /* Yardımcılar                                                      */
  /* ================================================================ */

  _reportErrors(errors) {
    const list = Array.isArray(errors) && errors.length ? errors : ['İşlem gerçekleştirilemedi.'];
    this.hud.showToast(list[0], { tone: 'warn', duration: 3800 });
    if (list.length > 1) {
      for (const extra of list.slice(1, 2)) {
        window.setTimeout(() => this.hud.showToast(extra, { tone: 'warn', duration: 3800 }), 350);
      }
    }
  }
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
