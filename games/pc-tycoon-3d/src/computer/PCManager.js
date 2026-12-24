import { PCBuilder } from './PCBuilder.js';
import {
  ARRAY_SLOTS,
  PC_PRESETS,
  SLOT_INFO,
  calculatePartsValue,
  cloneComponents,
  createEmptyComponents,
  getPart,
  getPreset,
} from './HardwareCatalog.js';
import {
  checkInstall,
  computeBuildStats,
  findUpgradeSuggestions,
  resolveBuild,
  simulateRemoval,
  validateBuild,
} from './PCCompatibility.js';
import {
  addAssemblyEntry,
  createCompleteAssembly,
  ensureAssembly,
  getAssemblyChecklist,
  getAssemblyIssues,
  getAssemblyProgress,
  isAssemblyComplete,
  normalizeAssembly,
  removeAssemblyEntry,
  resetAssemblyComplete,
} from '../assembly/AssemblyState.js';
import { PC_STATIONS } from '../world/Layout.js';

/** Başlangıç bilgisayarı: katalogdaki gerçek parçalardan oluşur. */
export const STARTER_PC_COMPONENTS = {
  case: 'case_starter',
  motherboard: 'mb_b550m',
  cpu: 'cpu_f6',
  cooler: 'cooler_adv_air',
  gpu: ['gpu_rtx4060'],
  ram: ['ram_16_ddr4'],
  storage: ['ssd_512'],
  psu: 'psu_650',
  fans: ['fan_rgb', 'fan_rgb', 'fan_rgb', 'fan_120'],
};

/**
 * Çoklu bilgisayar yöneticisi.
 * - Sahip olunan tüm PC'leri, istasyonları ve 3D modelleri yönetir
 * - Parça alım/satım, takma/çıkarma, güç ve benchmark işlemlerini yürütür
 * - Her PC bağımsız bir bileşen nesnesine ve PCBuilder örneğine sahiptir
 */
export class PCManager {
  constructor({ scene, economy, stations = PC_STATIONS }) {
    this.scene = scene;
    this.economy = economy;
    this.stations = stations;
    this.inventory = {};
    this.pcs = [];
    this.builders = new Map();
    this.listeners = new Set();
    this.nextNumber = 1;

    // Başlangıç bilgisayarı (ücretsiz, atölye masasında açık)
    this._addPC({
      name: 'Tycoon Starter X1',
      stationIndex: 0,
      components: cloneComponents(STARTER_PC_COMPONENTS),
      powerOn: true,
      presetId: 'starter',
    });
  }

  /* ---------------------------------------------------------------- */
  /* Olaylar                                                          */
  /* ---------------------------------------------------------------- */

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _emit(type, payload = {}) {
    const event = { type, ...payload };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[PCManager] Dinleyici hatası:', error);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Sorgular                                                         */
  /* ---------------------------------------------------------------- */

  get capacity() {
    return this.stations.length;
  }

  get freeStationCount() {
    return this.capacity - this.pcs.length;
  }

  getPC(pcId) {
    return this.pcs.find((pc) => pc.id === pcId) || null;
  }

  getBuilder(pcId) {
    return this.builders.get(pcId) || null;
  }

  getPCAtStation(stationIndex) {
    return this.pcs.find((pc) => pc.stationIndex === stationIndex) || null;
  }

  getStation(stationIndex) {
    return this.stations[stationIndex] || null;
  }

  getFreeStationIndex() {
    for (let i = 0; i < this.capacity; i++) {
      if (!this.getPCAtStation(i)) return i;
    }
    return null;
  }

  getStationEntries() {
    return this.pcs
      .map((pc) => ({ pc, station: this.stations[pc.stationIndex], builder: this.builders.get(pc.id) || null }))
      .filter((entry) => entry.station)
      .sort((a, b) => a.pc.stationIndex - b.pc.stationIndex);
  }

  getInventoryCount(partId) {
    return this.inventory[partId] || 0;
  }

  getStatus(pc) {
    const validation = validateBuild(pc.components);
    const assemblyIssues = getAssemblyIssues(pc);
    let label = 'Hazır';
    let tone = 'ok';
    if (validation.conflicts.length > 0) {
      label = 'Uyumsuz';
      tone = 'danger';
    } else if (!validation.valid) {
      label = 'Eksik';
      tone = 'warn';
    } else if (assemblyIssues.length > 0) {
      label = 'Montaj';
      tone = 'warn';
    } else if (pc.powerOn) {
      label = 'Çalışıyor';
      tone = 'running';
    } else {
      label = 'Kapalı';
      tone = 'off';
    }
    return { ...validation, label, tone, assemblyIssues };
  }

  getLabel(pc) {
    return `PC #${String(pc.number).padStart(3, '0')} — ${pc.name}`;
  }

  getPresets() {
    return PC_PRESETS.map((preset) => {
      const components = cloneComponents(preset.components);
      return {
        ...preset,
        components,
        price: calculatePartsValue(components),
        stats: computeBuildStats(components),
        validation: validateBuild(components),
      };
    });
  }

  /* ---------------------------------------------------------------- */
  /* 3D model yönetimi                                                */
  /* ---------------------------------------------------------------- */

  _addPC({ name, stationIndex, components, powerOn, presetId = 'custom' }) {
    const number = this.nextNumber++;
    const validation = validateBuild(components);
    const pc = {
      id: `pc-${String(number).padStart(3, '0')}`,
      number,
      name: (name || '').trim() || `PC #${number}`,
      stationIndex,
      components,
      powerOn: Boolean(powerOn) && validation.valid,
      presetId,
      lastBenchmark: null,
      createdAt: Date.now(),
      assembly: createCompleteAssembly(components),
    };
    this.pcs.push(pc);

    const builder = new PCBuilder();
    this.scene.add(builder.group);
    this.builders.set(pc.id, builder);
    this._attachBuilder(pc);
    return pc;
  }

  _attachBuilder(pc) {
    const builder = this.builders.get(pc.id);
    const station = this.stations[pc.stationIndex];
    if (!builder || !station) return;
    builder.group.position.set(station.x, station.y, station.z);
    builder.group.rotation.y = station.rotationY;
    builder.setPC(pc);
  }

  _rebuildPC(pc) {
    const builder = this.builders.get(pc.id);
    if (!builder) return;
    builder.setPC(pc);
  }

  update(dt, elapsed) {
    for (const builder of this.builders.values()) {
      builder.update(dt, elapsed);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Mağaza / envanter                                                */
  /* ---------------------------------------------------------------- */

  buyPart(partId, qty = 1) {
    const part = getPart(partId);
    if (!part) return { ok: false, errors: ['Parça bulunamadı.'] };
    const count = Math.max(1, Math.floor(qty));
    const total = part.price * count;
    if (!this.economy.canAfford(total)) {
      return {
        ok: false,
        errors: [`Yetersiz bütçe: ${part.name} için ${this.economy.format(total)} gerekiyor.`],
      };
    }
    this.economy.spend(total, `${count > 1 ? `${count}× ` : ''}${part.name} satın alındı`);
    this.inventory[partId] = (this.inventory[partId] || 0) + count;
    this._emit('inventory-changed', { partId, qty: count });
    return { ok: true, cost: total, part };
  }

  /* ---------------------------------------------------------------- */
  /* PC satın alma                                                    */
  /* ---------------------------------------------------------------- */

  _validateStation(stationIndex) {
    if (stationIndex === null || stationIndex === undefined) {
      return { ok: false, errors: ['Boş istasyon bulunamadı. Dükkân kapasitesi dolu.'] };
    }
    if (stationIndex < 0 || stationIndex >= this.capacity) {
      return { ok: false, errors: ['Geçersiz istasyon seçimi.'] };
    }
    if (this.getPCAtStation(stationIndex)) {
      return { ok: false, errors: ['Seçilen istasyon dolu. Başka bir istasyon seçin.'] };
    }
    return { ok: true };
  }

  createPCFromPreset(presetId, { name = null, stationIndex = null } = {}) {
    const preset = getPreset(presetId);
    if (!preset) return { ok: false, errors: ['Hazır sistem bulunamadı.'] };

    const resolvedStation = stationIndex === null || stationIndex === undefined ? this.getFreeStationIndex() : stationIndex;
    const stationCheck = this._validateStation(resolvedStation);
    if (!stationCheck.ok) return stationCheck;

    const components = cloneComponents(preset.components);
    const validation = validateBuild(components);
    if (!validation.valid) {
      return { ok: false, errors: ['Hazır sistem tanımı geçersiz.'] };
    }

    const price = calculatePartsValue(components);
    if (!this.economy.canAfford(price)) {
      return {
        ok: false,
        errors: [`Yetersiz bütçe: ${preset.name} için ${this.economy.format(price)} gerekiyor.`],
      };
    }

    this.economy.spend(price, `${preset.name} satın alındı`);
    const pc = this._addPC({
      name: name || preset.name,
      stationIndex: resolvedStation,
      components,
      powerOn: true,
      presetId: preset.id,
    });
    this._emit('pc-created', { pcId: pc.id });
    return { ok: true, pc, cost: price };
  }

  /** Yalnızca seçilen kasayı satın alıp boş bir kurulum başlatır. */
  createCustomPC({ name = '', caseId, stationIndex = null } = {}) {
    const casePart = getPart(caseId);
    if (!casePart || casePart.slot !== 'case') {
      return { ok: false, errors: ['Geçerli bir kasa seçin.'] };
    }

    const resolvedStation = stationIndex === null || stationIndex === undefined ? this.getFreeStationIndex() : stationIndex;
    const stationCheck = this._validateStation(resolvedStation);
    if (!stationCheck.ok) return stationCheck;

    const price = casePart.price;
    if (!this.economy.canAfford(price)) {
      return {
        ok: false,
        errors: [`Yetersiz bütçe: ${casePart.name} için ${this.economy.format(price)} gerekiyor.`],
      };
    }

    this.economy.spend(price, `${casePart.name} kasası satın alındı`);
    const pc = this._addPC({
      name: name || `Özel Kurulum ${this.nextNumber}`,
      stationIndex: resolvedStation,
      components: createEmptyComponents(caseId),
      powerOn: false,
      presetId: 'custom',
    });
    this._emit('pc-created', { pcId: pc.id });
    return { ok: true, pc, cost: price };
  }

  renamePC(pcId, name) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    const clean = String(name || '').trim().slice(0, 32);
    if (!clean) return { ok: false, errors: ['İsim boş olamaz.'] };
    pc.name = clean;
    this._emit('pc-changed', { pcId, reason: 'rename' });
    return { ok: true };
  }

  /* ---------------------------------------------------------------- */
  /* Parça takma / çıkarma                                            */
  /* ---------------------------------------------------------------- */

  installPart(pcId, slot, partId, { buy = false, replaceIndex = null } = {}) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };

    const part = getPart(partId);
    if (!part || part.slot !== slot) return { ok: false, errors: ['Parça bu yuvaya ait değil.'] };

    const isArray = ARRAY_SLOTS.includes(slot);
    const check = checkInstall(pc.components, slot, partId, isArray ? replaceIndex : null);
    if (!check.ok) return { ok: false, errors: check.errors };

    // Değiştirilecek / çıkarılacak eski parça
    let oldId = null;
    if (isArray) {
      if (replaceIndex !== null && replaceIndex !== undefined) {
        oldId = pc.components[slot][replaceIndex] || null;
      }
    } else {
      oldId = pc.components[slot] || null;
    }

    // Parçayı edin: satın al veya envanterden düş
    if (buy) {
      if (!this.economy.canAfford(part.price)) {
        return {
          ok: false,
          errors: [`Yetersiz bütçe: ${part.name} için ${this.economy.format(part.price)} gerekiyor.`],
        };
      }
      this.economy.spend(part.price, `${part.name} satın alındı ve takıldı`);
    } else {
      const owned = this.inventory[partId] || 0;
      if (owned <= 0) {
        return { ok: false, errors: [`${part.name} envanterde yok. Önce mağazadan satın al.`] };
      }
      if (owned === 1) delete this.inventory[partId];
      else this.inventory[partId] = owned - 1;
    }

    // Eski parça envantere döner
    if (oldId) {
      this.inventory[oldId] = (this.inventory[oldId] || 0) + 1;
    }

    pc.components = check.candidate;
    // PC Management üzerinden yapılan değişiklik otomatik/eksiksiz monte edilmiş sayılır
    resetAssemblyComplete(pc);
    const after = validateBuild(pc.components);
    if (!after.valid) {
      pc.powerOn = false;
      pc.lastBenchmark = null;
    } else if (oldId && oldId !== partId) {
      pc.lastBenchmark = null; // donanım değişti, eski benchmark geçersiz
    }

    this._rebuildPC(pc);
    if (!after.valid) {
      const builder = this.builders.get(pc.id);
      builder?.setPower(false);
    }
    this._emit('pc-changed', { pcId, reason: 'install', slot, partId });
    return { ok: true, part, oldId };
  }

  removePart(pcId, slot, index = null) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };

    const isArray = ARRAY_SLOTS.includes(slot);
    const sim = simulateRemoval(pc.components, slot, isArray ? index : null);
    if (!sim.ok) return sim;

    pc.components = sim.candidate;
    resetAssemblyComplete(pc);
    this.inventory[sim.removedId] = (this.inventory[sim.removedId] || 0) + 1;

    const after = validateBuild(pc.components);
    if (!after.valid) {
      pc.powerOn = false;
    }
    pc.lastBenchmark = null;

    this._rebuildPC(pc);
    const builder = this.builders.get(pc.id);
    if (builder && !pc.powerOn) builder.setPower(false);

    this._emit('pc-changed', { pcId, reason: 'remove', slot });
    const removed = getPart(sim.removedId);
    return { ok: true, removedId: sim.removedId, part: removed };
  }

  /* ---------------------------------------------------------------- */
  /* Elle montaj (Assembly Mode) işlemleri                            */
  /* ---------------------------------------------------------------- */

  /**
   * Envanterdeki bir parçayı elle monte eder: bileşenlere ekler ve
   * "henüz tamamlanmamış" fiziksel montaj kaydını oluşturur. Vidalar,
   * mandallar ve kablolar Assembly Mode içinde tek tek tamamlanır.
   */
  commitAssemblyPart(pcId, slot, partId) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    const part = getPart(partId);
    if (!part || part.slot !== slot) return { ok: false, errors: ['Parça bu yuvaya ait değil.'] };
    if ((this.inventory[partId] || 0) <= 0) {
      return { ok: false, errors: [`${part.name} envanterde yok. Önce mağazadan satın al.`] };
    }

    const check = checkInstall(pc.components, slot, partId, null);
    if (!check.ok) return { ok: false, errors: check.errors };

    // Önce mevcut montaj kaydını eski bileşenlerle tutarlı hale getir; ardından
    // bileşenleri güncelle ve yeni parçanın "tamamlanmamış" montaj kaydını ekle.
    ensureAssembly(pc);
    if ((this.inventory[partId] || 0) === 1) delete this.inventory[partId];
    else this.inventory[partId] -= 1;

    pc.components = check.candidate;
    addAssemblyEntry(pc, slot, partId);
    pc.powerOn = false;
    pc.lastBenchmark = null;

    this._rebuildPC(pc);
    const builder = this.builders.get(pc.id);
    if (builder) builder.setPower(false);

    this._emit('inventory-changed', { partId, qty: -1 });
    this._emit('pc-changed', { pcId, reason: 'assemble-install', slot, partId });
    return { ok: true, part, pc };
  }

  /**
   * Elle monte edilmiş bir parçayı söker ve envantere geri koyar.
   * Fiziksel engeller (vida, kablo, mandal) Assembly Mode içinde kontrol edilir.
   */
  removeAssemblyPart(pcId, slot, index = null) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    const isArray = ARRAY_SLOTS.includes(slot);
    const sim = simulateRemoval(pc.components, slot, isArray ? index : null);
    if (!sim.ok) return sim;

    pc.components = sim.candidate;
    removeAssemblyEntry(pc, slot, isArray ? index : null);
    this.inventory[sim.removedId] = (this.inventory[sim.removedId] || 0) + 1;
    pc.powerOn = false;
    pc.lastBenchmark = null;

    this._rebuildPC(pc);
    const builder = this.builders.get(pc.id);
    if (builder) builder.setPower(false);

    this._emit('inventory-changed', { partId: sim.removedId, qty: 1 });
    this._emit('pc-changed', { pcId, reason: 'assemble-remove', slot });
    const removed = getPart(sim.removedId);
    return { ok: true, removedId: sim.removedId, part: removed };
  }

  /** Assembly Mode içindeki vida/mandal/kablo değişikliklerini yayınlar. */
  notifyAssemblyChange(pc, { rebuild = false, powerOff = false, reason = 'assembly' } = {}) {
    if (!pc) return;
    if (powerOff && pc.powerOn) {
      pc.powerOn = false;
      this.builders.get(pc.id)?.setPower(false);
    }
    if (rebuild) {
      this._rebuildPC(pc);
      const builder = this.builders.get(pc.id);
      if (builder) builder.setPower(pc.powerOn);
    }
    this._emit('pc-changed', { pcId: pc.id, reason });
  }

  /* ---------------------------------------------------------------- */
  /* Güç, benchmark, satış                                            */
  /* ---------------------------------------------------------------- */

  setPower(pcId, on) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    if (on) {
      const validation = validateBuild(pc.components);
      if (!validation.valid) {
        const errors = validation.conflicts.length
          ? validation.conflicts.map((c) => c.message)
          : validation.missing.map((m) => m.message);
        return { ok: false, errors };
      }
      const assemblyIssues = getAssemblyIssues(pc);
      if (assemblyIssues.length > 0) {
        return { ok: false, errors: assemblyIssues };
      }
    }
    pc.powerOn = Boolean(on);
    const builder = this.builders.get(pc.id);
    if (builder) builder.setPower(pc.powerOn);
    this._emit('pc-changed', { pcId, reason: 'power' });
    return { ok: true, powerOn: pc.powerOn };
  }

  togglePower(pcId) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    return this.setPower(pcId, !pc.powerOn);
  }

  runBenchmark(pcId) {
    const pc = this.getPC(pcId);
    if (!pc) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    const validation = validateBuild(pc.components);
    if (!validation.valid) {
      const errors = validation.conflicts.length
        ? validation.conflicts.map((c) => c.message)
        : validation.missing.map((m) => m.message);
      return { ok: false, errors };
    }
    if (!pc.powerOn) {
      return { ok: false, errors: ['Benchmark çalıştırmak için bilgisayarı açmalısın.'] };
    }
    const assemblyIssues = getAssemblyIssues(pc);
    if (assemblyIssues.length > 0) {
      return { ok: false, errors: assemblyIssues };
    }

    const stats = computeBuildStats(pc.components, pc.assembly);
    const result = {
      score: stats.performanceScore,
      cpuLoadTemp: stats.cpuLoadTemp,
      gpuLoadTemp: stats.gpuLoadTemp,
      acPower: Math.ceil(stats.power.acPower),
      throttlePercent: Math.round(stats.throttleFactor * 100),
      timestamp: Date.now(),
    };
    pc.lastBenchmark = result;
    this._emit('benchmark', { pcId, result });
    return { ok: true, result };
  }

  sellPC(pcId) {
    const index = this.pcs.findIndex((pc) => pc.id === pcId);
    if (index < 0) return { ok: false, errors: ['Bilgisayar bulunamadı.'] };
    const pc = this.pcs[index];
    const value = calculatePartsValue(pc.components);
    const refund = Math.round(value * 0.6);
    const label = this.getLabel(pc);

    const builder = this.builders.get(pc.id);
    if (builder) {
      builder.dispose();
      this.builders.delete(pc.id);
    }
    this.pcs.splice(index, 1);
    this.economy.earn(refund, `PC satışı: ${label}`);
    this._emit('pc-sold', { pcId, refund, stationIndex: pc.stationIndex });
    return { ok: true, refund, label };
  }

  getUpgradeSuggestions(pcId) {
    const pc = this.getPC(pcId);
    if (!pc) return [];
    return findUpgradeSuggestions(pc.components);
  }

  /* ---------------------------------------------------------------- */
  /* İnceleme paneli verisi                                           */
  /* ---------------------------------------------------------------- */

  getInspectionData(pcId) {
    const pc = this.getPC(pcId);
    if (!pc) return null;
    const validation = validateBuild(pc.components);
    const asm = ensureAssembly(pc);
    const stats = computeBuildStats(pc.components, asm);
    const assemblyIssues = getAssemblyIssues(pc);
    const progress = getAssemblyProgress(pc);
    const r = resolveBuild(pc.components);
    const station = this.stations[pc.stationIndex];
    const rows = [];

    if (r.cpu) {
      rows.push({ code: 'CPU', slot: 'İşlemci', name: r.cpu.name, spec: r.cpu.spec, color: r.cpu.color });
    }
    if (r.gpu.length > 0) {
      const names = collapsePartNames(r.gpu);
      rows.push({
        code: 'GPU',
        slot: 'Ekran Kartı',
        name: names,
        spec: `${r.gpu.length} GPU · ${stats.vramGB} GB toplam VRAM · Puan ${stats.gpuScore}`,
        color: r.gpu[0].color,
      });
    }
    if (r.ram.length > 0) {
      const latency = Math.min(...r.ram.map((m) => m.latency));
      rows.push({
        code: 'RAM',
        slot: 'Bellek',
        name: r.ram.length === 1 ? r.ram[0].name : `${stats.ramGB} GB ${r.ram[0].ramType} (${r.ram.length} kit)`,
        spec: `${stats.ramSticks} modül · ${stats.ramSpeed} MHz · CL${latency}`,
        color: r.ram[0].color,
      });
    }
    if (r.motherboard) {
      rows.push({
        code: 'MB',
        slot: 'Anakart',
        name: r.motherboard.name,
        spec: r.motherboard.spec,
        color: '#34d399',
      });
    }
    if (r.storage.length > 0) {
      const sataCount = r.storage.filter((d) => d.form === 'sata').length;
      const m2Count = r.storage.length - sataCount;
      rows.push({
        code: 'SSD',
        slot: 'Depolama',
        name: collapsePartNames(r.storage),
        spec: `${formatStorage(stats.storageGB)} toplam · ${[m2Count ? `${m2Count} M.2 NVMe` : '', sataCount ? `${sataCount} SATA` : ''].filter(Boolean).join(' + ')}`,
        color: r.storage[0].color,
      });
    }
    if (r.psu) {
      rows.push({
        code: 'PSU',
        slot: 'Güç Kaynağı',
        name: r.psu.name,
        spec: `${r.psu.rating} · İhtiyaç ${stats.power.requiredPsuW}W / ${r.psu.wattage}W`,
        color: r.psu.color,
      });
    }
    if (r.cooler) {
      rows.push({
        code: 'COOL',
        slot: 'Soğutucu',
        name: r.cooler.name,
        spec: r.cooler.spec,
        color: r.cooler.color,
      });
    }
    if (r.fans.length > 0) {
      const rgbCount = r.fans.filter((f) => f.rgb).length;
      const reversed = stats.cooling.reversedFans || 0;
      rows.push({
        code: 'FAN',
        slot: 'Fanlar',
        name: `${r.fans.length} fan takılı${rgbCount ? ` · ${rgbCount} RGB` : ''}${reversed ? ` · ${reversed} ters` : ''}`,
        spec: `Hava akışı ${stats.cooling.airflow} · Soğutma puanı ${Math.round(stats.cooling.coolingScore)}`,
        color: reversed ? '#f97316' : '#22d3ee',
      });
    }

    const missingLabels = validation.missing.map((m) => SLOT_INFO[m.slot].label);
    const assembled = assemblyIssues.length === 0;
    const status = !validation.valid
      ? {
          title: 'Montaj tamamlanmadı',
          detail: `Eksik: ${missingLabels.join(', ')}`,
        }
      : !assembled
        ? {
            title: `Elle montaj sürüyor · %${progress.percent}`,
            detail: `${assemblyIssues.length} adım kaldı · ${assemblyIssues[0]}${assemblyIssues.length > 1 ? ' …' : ''}`,
          }
        : {
            title: `Montaj tamamlandı · ${pc.powerOn ? 'Çalışıyor' : 'Kapalı'}`,
            detail: `${rows.length} bileşen yerinde · ${station ? station.name : 'İstasyon'}`,
          };

    const casePart = r.case;
    return {
      id: pc.id,
      name: pc.name,
      tagline: `${station ? station.name : 'İstasyon'} · ${casePart ? casePart.name : 'Kasa yok'} · ${pc.powerOn ? 'Güç açık' : 'Güç kapalı'}`,
      status,
      assembly: {
        cover: asm.cover,
        complete: assembled && validation.valid,
        percent: progress.percent,
        done: progress.done,
        total: progress.total,
        issues: assemblyIssues,
      },
      stats: [
        { label: 'Performans', value: String(stats.performanceScore), unit: 'PUAN' },
        { label: 'Güç tüketimi', value: String(Math.ceil(stats.power.acPower)), unit: 'W' },
        {
          label: 'Kasa',
          value: casePart ? casePart.shortName : '—',
          unit: casePart ? casePart.formFactor : '',
        },
      ],
      components: rows,
      complete: validation.valid,
    };
  }

  /* ---------------------------------------------------------------- */
  /* Kayıt / yükleme                                                  */
  /* ---------------------------------------------------------------- */

  serialize() {
    return {
      nextNumber: this.nextNumber,
      inventory: { ...this.inventory },
      pcs: this.pcs.map((pc) => ({
        id: pc.id,
        number: pc.number,
        name: pc.name,
        stationIndex: pc.stationIndex,
        components: cloneComponents(pc.components),
        powerOn: Boolean(pc.powerOn),
        presetId: pc.presetId || 'custom',
        lastBenchmark: pc.lastBenchmark ? { ...pc.lastBenchmark } : null,
        createdAt: pc.createdAt || Date.now(),
        assembly: JSON.parse(JSON.stringify(ensureAssembly(pc))),
      })),
    };
  }

  loadState(state) {
    if (!state || !Array.isArray(state.pcs) || state.pcs.length === 0) return false;

    for (const builder of this.builders.values()) builder.dispose();
    this.builders.clear();
    this.pcs = [];
    this.inventory = {};

    const inv = state.inventory && typeof state.inventory === 'object' ? state.inventory : {};
    for (const [partId, qty] of Object.entries(inv)) {
      const count = Math.floor(Number(qty) || 0);
      if (getPart(partId) && count > 0) this.inventory[partId] = count;
    }

    let maxNumber = 0;
    const usedIds = new Set();
    const restored = [];
    for (const saved of state.pcs) {
      if (!saved || !this.stations[Number(saved.stationIndex)]) continue;
      const stationIndex = Number(saved.stationIndex);
      if (restored.some((p) => p.stationIndex === stationIndex)) continue;
      const components = cloneComponents(saved.components || {});
      if (!getPart(components.case)) continue;

      let number = Math.max(1, Math.floor(Number(saved.number) || 0));
      if (!number || restored.some((p) => p.number === number)) {
        number = Math.max(maxNumber, restored.length) + 1;
      }
      let id = typeof saved.id === 'string' && /^pc-\d+$/.test(saved.id) ? saved.id : `pc-${String(number).padStart(3, '0')}`;
      if (usedIds.has(id)) {
        number = Math.max(maxNumber, ...restored.map((p) => p.number)) + 1;
        id = `pc-${String(number).padStart(3, '0')}`;
      }
      usedIds.add(id);
      maxNumber = Math.max(maxNumber, number);

      const validation = validateBuild(components);
      let assembly;
      if (saved.assembly && typeof saved.assembly === 'object' && saved.assembly.version === 2) {
        assembly = JSON.parse(JSON.stringify(saved.assembly));
        normalizeAssembly(assembly, components);
      } else {
        assembly = createCompleteAssembly(components);
      }

      const candidate = {
        id,
        number,
        name: String(saved.name || `PC #${number}`).trim().slice(0, 32) || `PC #${number}`,
        stationIndex,
        components,
        powerOn: Boolean(saved.powerOn) && validation.valid,
        presetId: saved.presetId || 'custom',
        lastBenchmark: saved.lastBenchmark ? { ...saved.lastBenchmark } : null,
        createdAt: Number(saved.createdAt) || Date.now(),
        assembly,
      };
      if (candidate.powerOn && getAssemblyIssues(candidate).length > 0) candidate.powerOn = false;
      restored.push(candidate);
    }

    if (restored.length === 0) return false;

    for (const pc of restored) {
      this.pcs.push(pc);
      const builder = new PCBuilder();
      this.scene.add(builder.group);
      this.builders.set(pc.id, builder);
      this._attachBuilder(pc);
      builder.setPower(pc.powerOn);
    }

    this.nextNumber = Math.max(Number(state.nextNumber) || 1, maxNumber + 1);
    this._emit('save-loaded', {});
    return true;
  }
}

function collapsePartNames(parts) {
  if (parts.length === 1) return parts[0].name;
  const unique = new Set(parts.map((p) => p.id));
  if (unique.size === 1) return `${parts.length}× ${parts[0].shortName}`;
  return parts.map((p) => p.shortName).join(' + ');
}

function formatStorage(gb) {
  return gb >= 1024 ? `${Math.round((gb / 1024) * 10) / 10} TB` : `${gb} GB`;
}
