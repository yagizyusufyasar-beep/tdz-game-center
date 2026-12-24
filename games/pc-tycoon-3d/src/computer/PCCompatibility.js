import {
  AI_GENERATIONS,
  ARRAY_SLOTS,
  SLOT_INFO,
  SLOT_ORDER,
  cloneComponents,
  getPart,
  getPartsBySlot,
} from './HardwareCatalog.js';
import { SATA_BAY_COUNT } from '../assembly/AssemblyState.js';

const PSU_HEADROOM_FACTOR = 1.2;

/** Bileşen kimliklerini parça nesnelerine çevirir. */
export function resolveBuild(components) {
  const c = components || {};
  return {
    case: getPart(c.case),
    motherboard: getPart(c.motherboard),
    cpu: getPart(c.cpu),
    cooler: getPart(c.cooler),
    psu: getPart(c.psu),
    gpu: (c.gpu || []).map(getPart).filter(Boolean),
    ram: (c.ram || []).map(getPart).filter(Boolean),
    storage: (c.storage || []).map(getPart).filter(Boolean),
    fans: (c.fans || []).map(getPart).filter(Boolean),
  };
}

/* ------------------------------------------------------------------ */
/* Güç, soğutma, sıcaklık, performans                                  */
/* ------------------------------------------------------------------ */

export function computePower(components) {
  const r = resolveBuild(components);
  const gpuPower = r.gpu.reduce((s, p) => s + p.power, 0);
  const ramPower = r.ram.reduce((s, p) => s + p.power, 0);
  const storagePower = r.storage.reduce((s, p) => s + p.power, 0);
  const fanPower = r.fans.reduce((s, p) => s + p.power, 0);

  const dcPower =
    (r.motherboard ? r.motherboard.power : 0) +
    (r.cpu ? r.cpu.tdp : 0) +
    (r.cooler ? r.cooler.power : 0) +
    gpuPower +
    ramPower +
    storagePower +
    fanPower;

  const requiredPsuW = dcPower > 0 ? Math.ceil((dcPower * PSU_HEADROOM_FACTOR) / 10) * 10 : 0;
  const psuWattage = r.psu ? r.psu.wattage : 0;
  const efficiency = r.psu ? r.psu.efficiency : 0.85;
  const acPower = dcPower / efficiency;

  return {
    dcPower,
    gpuPower,
    ramPower,
    storagePower,
    fanPower,
    requiredPsuW,
    psuWattage,
    efficiency,
    acPower,
    headroom: psuWattage > 0 ? psuWattage - requiredPsuW : null,
    psuSufficient: psuWattage > 0 ? psuWattage >= requiredPsuW : false,
  };
}

export function computeCooling(components, assembly = null) {
  const r = resolveBuild(components);
  const coolerScore = r.cooler ? r.cooler.coolingScore : 0;
  let airflow = 0;
  let reversedFans = 0;
  let reversedPenalty = 0;
  r.fans.forEach((fan, index) => {
    const fanAsm = assembly?.fans?.[index];
    if (fanAsm && fanAsm.airflowOk === false && fanAsm.partId === fan.id) {
      // Ters yönde takılan fan sisteme hava taşımaz; ayrıca içerideki sıcak havayı hapseder.
      reversedFans += 1;
      reversedPenalty += fan.airflow;
    } else {
      airflow += fan.airflow;
    }
  });
  const fanSlots = r.case ? r.case.fanSlots : 0;
  const fanCount = r.fans.length;
  const fillRatio = fanSlots > 0 ? Math.min(1, fanCount / fanSlots) : 0;
  const effectiveAirflow = fanCount > 0 ? airflow * (0.75 + 0.25 * fillRatio) : 0;
  const coolingScore = Math.max(0, coolerScore + effectiveAirflow * 0.55 - reversedPenalty * 0.35);

  return {
    coolerScore,
    airflow,
    effectiveAirflow,
    coolingScore,
    fanCount,
    fanSlots,
    fillRatio,
    reversedFans,
  };
}

/** Tek bir bilgisayarın tüm türetilmiş istatistiklerini hesaplar. */
export function computeBuildStats(components, assembly = null) {
  const r = resolveBuild(components);
  const validation = validateBuild(components);
  const power = computePower(components);
  const cooling = computeCooling(components, assembly);

  const gpuCount = r.gpu.length;
  const gpuScore = r.gpu.reduce((s, g) => s + g.score, 0);
  const vramGB = r.gpu.reduce((s, g) => s + g.vramGB, 0);
  const ramGB = r.ram.reduce((s, m) => s + m.capacityGB, 0);
  const ramSticks = r.ram.reduce((s, m) => s + m.sticks, 0);
  const ramSpeed = r.ram.length ? Math.max(...r.ram.map((m) => m.speed)) : 0;
  const storageGB = r.storage.reduce((s, d) => s + d.capacityGB, 0);
  const cpuScore = r.cpu ? r.cpu.score : 0;
  const cpuTdp = r.cpu ? r.cpu.tdp : 0;
  const totalFanAirflow = cooling.airflow;

  // Isı yükü: CPU TDP + GPU gücü + çoklu GPU ek yükü
  const thermalLoad = cpuTdp * 0.35 + power.gpuPower * 0.14 + 18 + Math.max(0, gpuCount - 1) * 3;
  const ratio = cooling.coolingScore > 0 ? thermalLoad / cooling.coolingScore : 3.2;

  const clampTemp = (v) => Math.round(Math.min(99, Math.max(30, v)) * 10) / 10;
  const cpuIdleTemp = r.cpu ? clampTemp(32 + ratio * 7 + cpuTdp * 0.028) : 0;
  const cpuLoadTemp = r.cpu
    ? clampTemp(42 + Math.max(0, thermalLoad - cooling.coolingScore) * 0.45 + ratio * 15)
    : 0;
  const gpuIdleTemp = gpuCount > 0 ? clampTemp(31 + ratio * 6 + power.gpuPower * 0.012) : 0;
  const gpuLoadTemp =
    gpuCount > 0
      ? clampTemp(41 + Math.max(0, thermalLoad - cooling.coolingScore) * 0.42 + ratio * 14 + power.gpuPower * 0.008)
      : 0;

  const maxLoadTemp = Math.max(cpuLoadTemp, gpuLoadTemp);
  // 88°C üzerinde termal kısılma (throttling) başlar
  const throttleFactor = Math.min(1, Math.max(0.6, 1 - Math.max(0, maxLoadTemp - 88) * 0.011));
  const thermalStatus = maxLoadTemp >= 92 ? 'critical' : maxLoadTemp >= 80 ? 'warm' : 'cool';

  const ramScore = Math.min(120, ramGB * 1.5);
  const storageScore = Math.min(60, storageGB / 40);
  const rawScore = cpuScore * 0.25 + gpuScore * 0.55 + ramScore * 0.12 + storageScore * 0.08;
  const performanceScore = Math.round(rawScore * 1.7 * throttleFactor);

  const baseStats = {
    gpuCount,
    gpuScore,
    vramGB,
    ramGB,
    ramSticks,
    ramSpeed,
    storageGB,
    cpuScore,
    cpuTdp,
    totalFanAirflow,
    thermalLoad,
    cpuIdleTemp,
    cpuLoadTemp,
    gpuIdleTemp,
    gpuLoadTemp,
    maxLoadTemp,
    throttleFactor,
    thermalStatus,
    performanceScore,
    power,
    cooling,
    validation,
    missingSlots: validation.missing.map((m) => m.slot),
    complete: validation.valid,
  };

  // AI jenerasyon hazırlığı (tek PC donanım yeterliliği; GEN 4 için küme notu ayrıca belirtilir)
  baseStats.aiGenerations = AI_GENERATIONS.map((gen) => {
    const missing = [];
    if (gpuCount < gen.minGpus) missing.push(`${gen.minGpus} GPU gerekli (şu an ${gpuCount})`);
    if (vramGB < gen.minVramGB) missing.push(`${gen.minVramGB} GB VRAM gerekli (şu an ${vramGB} GB)`);
    if (gpuScore < gen.minGpuScore) missing.push(`GPU puanı ≥${gen.minGpuScore} (şu an ${gpuScore})`);
    if (ramGB < gen.minRamGB) missing.push(`${gen.minRamGB} GB RAM gerekli (şu an ${ramGB} GB)`);
    if (cpuScore < gen.minCpuScore) missing.push(`CPU puanı ≥${gen.minCpuScore} (şu an ${cpuScore})`);
    if (cooling.coolingScore < gen.minCoolingScore) {
      missing.push(`Soğutma puanı ≥${gen.minCoolingScore} (şu an ${Math.round(cooling.coolingScore)})`);
    }
    const hardwareReady = missing.length === 0;
    return {
      ...gen,
      hardwareReady,
      ready: validation.valid && hardwareReady,
      missing,
    };
  });

  return baseStats;
}

/* ------------------------------------------------------------------ */
/* Uyumluluk denetimi                                                  */
/* ------------------------------------------------------------------ */

/**
 * Eksiksiz ve hatasız bir sistem için tüm çakışmaları ve eksik parçaları döndürür.
 * @returns {{valid:boolean, conflicts:{slots:string[], message:string}[], missing:{slot:string, message:string}[]}}
 */
export function validateBuild(components) {
  const c = components || {};
  const r = resolveBuild(c);
  const conflicts = [];
  const missing = [];

  const addConflict = (slots, message) => {
    if (!conflicts.some((x) => x.message === message)) conflicts.push({ slots, message });
  };

  // --- Eksik zorunlu parçalar ---
  if (!r.case) missing.push({ slot: 'case', message: 'Kasa takılı değil.' });
  if (!r.motherboard) missing.push({ slot: 'motherboard', message: 'Anakart takılı değil.' });
  if (!r.cpu) missing.push({ slot: 'cpu', message: 'İşlemci takılı değil.' });
  if (!r.cooler) missing.push({ slot: 'cooler', message: 'CPU soğutucusu takılı değil.' });
  if (!r.psu) missing.push({ slot: 'psu', message: 'Güç kaynağı takılı değil.' });
  if (r.gpu.length === 0) missing.push({ slot: 'gpu', message: 'En az bir ekran kartı gerekli.' });
  if (r.ram.length === 0) missing.push({ slot: 'ram', message: 'En az bir RAM kiti gerekli.' });
  if (r.storage.length === 0) missing.push({ slot: 'storage', message: 'En az bir depolama sürücüsü gerekli.' });

  // --- Kasa ↔ Anakart ---
  if (r.case && r.motherboard && !r.case.formFactors.includes(r.motherboard.formFactor)) {
    addConflict(
      ['case', 'motherboard'],
      `Kasa form faktörü uyumsuz: ${r.motherboard.formFactor} anakart ${r.case.shortName} kasasına sığmaz.`
    );
  }

  // --- Anakart ↔ CPU ---
  if (r.motherboard && r.cpu) {
    if (r.motherboard.socket !== r.cpu.socket) {
      addConflict(
        ['motherboard', 'cpu'],
        `CPU soketi uyumsuz: ${r.cpu.shortName} (${r.cpu.socket}) ≠ ${r.motherboard.shortName} (${r.motherboard.socket}).`
      );
    }
    if (r.cpu.tdp > r.motherboard.maxCpuTdp) {
      addConflict(
        ['motherboard', 'cpu'],
        `Anakart CPU gücünü desteklemiyor: ${r.cpu.shortName} ${r.cpu.tdp}W > ${r.motherboard.maxCpuTdp}W.`
      );
    }
  }

  // --- Soğutucu ↔ CPU ---
  if (r.cooler && r.cpu) {
    if (!r.cooler.sockets.includes(r.cpu.socket)) {
      addConflict(
        ['cooler', 'cpu'],
        `Soğutucu ${r.cpu.socket} soketini desteklemiyor: ${r.cooler.shortName} yalnızca ${r.cooler.sockets.join('/')} ile uyumlu.`
      );
    }
    if (r.cooler.maxTdp < r.cpu.tdp) {
      addConflict(
        ['cooler', 'cpu'],
        `Soğutucu TDP kapasitesi yetersiz: ${r.cpu.shortName} ${r.cpu.tdp}W > ${r.cooler.shortName} ${r.cooler.maxTdp}W.`
      );
    }
  }

  // --- Kasa ↔ Soğutucu ---
  if (r.case && r.cooler) {
    if (r.cooler.radiatorSize > 0) {
      if (r.cooler.radiatorSize > r.case.maxRadiator) {
        addConflict(
          ['case', 'cooler'],
          `Radyatör kasaya sığmıyor: ${r.cooler.radiatorSize}mm > ${r.case.maxRadiator}mm (${r.case.shortName}).`
        );
      }
    } else if (r.cooler.height > r.case.coolerMaxHeight) {
      addConflict(
        ['case', 'cooler'],
        `Soğutucu yüksekliği kasaya sığmıyor: ${r.cooler.height}mm > ${r.case.coolerMaxHeight}mm (${r.case.shortName}).`
      );
    }
  }

  // --- Kasa ↔ GPU ---
  if (r.case && r.gpu.length > 0) {
    const longest = Math.max(...r.gpu.map((g) => g.length));
    if (longest > r.case.maxGpuLength) {
      const longestGpu = r.gpu.find((g) => g.length === longest);
      addConflict(
        ['case', 'gpu'],
        `Ekran kartı kasaya sığmıyor: ${longestGpu.shortName} ${longest}mm > ${r.case.maxGpuLength}mm (${r.case.shortName}).`
      );
    }
  }

  // --- Anakart ↔ GPU ---
  if (r.motherboard && r.gpu.length > r.motherboard.gpuSlots) {
    addConflict(
      ['motherboard', 'gpu'],
      `Anakart en fazla ${r.motherboard.gpuSlots} ekran kartı destekliyor (şu an ${r.gpu.length}).`
    );
  }

  // --- Anakart ↔ RAM ---
  if (r.motherboard && r.ram.length > 0) {
    const wrongType = r.ram.find((m) => m.ramType !== r.motherboard.ramType);
    if (wrongType) {
      addConflict(
        ['motherboard', 'ram'],
        `RAM tipi uyumsuz: ${wrongType.shortName} (${wrongType.ramType}) ≠ ${r.motherboard.shortName} (${r.motherboard.ramType}).`
      );
    }
    const sticks = r.ram.reduce((s, m) => s + m.sticks, 0);
    if (sticks > r.motherboard.ramSlots) {
      addConflict(
        ['motherboard', 'ram'],
        `RAM yuvaları yetersiz: ${sticks} modül > ${r.motherboard.ramSlots} yuva (${r.motherboard.shortName}).`
      );
    }
    const totalGB = r.ram.reduce((s, m) => s + m.capacityGB, 0);
    if (totalGB > r.motherboard.maxRamGB) {
      addConflict(
        ['motherboard', 'ram'],
        `Anakart en fazla ${r.motherboard.maxRamGB} GB RAM destekliyor (şu an ${totalGB} GB).`
      );
    }
  }

  // --- Anakart ↔ M.2 depolama, kasa ↔ SATA yuvaları ---
  if (r.storage.length > 0) {
    const sataCount = r.storage.filter((d) => d.form === 'sata').length;
    const m2Count = r.storage.length - sataCount;
    if (r.motherboard && m2Count > r.motherboard.m2Slots) {
      addConflict(
        ['motherboard', 'storage'],
        `M.2 yuvası yetersiz: ${m2Count} sürücü > ${r.motherboard.m2Slots} yuva (${r.motherboard.shortName}).`
      );
    }
    if (r.case && sataCount > SATA_BAY_COUNT) {
      addConflict(
        ['case', 'storage'],
        `SATA sürücü yuvası yetersiz: ${sataCount} sürücü > ${SATA_BAY_COUNT} yuva.`
      );
    }
  }

  // --- Kasa ↔ Fanlar ---
  if (r.case && r.fans.length > r.case.fanSlots) {
    addConflict(
      ['case', 'fans'],
      `Kasa fan yuvası yetersiz: ${r.fans.length} fan > ${r.case.fanSlots} yuva (${r.case.shortName}).`
    );
  }

  // --- PSU gücü ---
  if (r.psu) {
    const power = computePower(c);
    if (power.dcPower > 0 && r.psu.wattage < power.requiredPsuW) {
      addConflict(
        ['psu'],
        `Güç kaynağı yetersiz: ${Math.ceil(power.dcPower)}W yük için en az ${power.requiredPsuW}W gerekli, ${r.psu.shortName} (${r.psu.wattage}W) yetmiyor.`
      );
    }
  }

  return {
    valid: conflicts.length === 0 && missing.length === 0,
    conflicts,
    missing,
  };
}

/* ------------------------------------------------------------------ */
/* Kurulum ön koşulları ve aday sistem denetimi                        */
/* ------------------------------------------------------------------ */

const INSTALL_PREREQUISITES = {
  case: [],
  motherboard: [],
  cpu: ['motherboard'],
  cooler: ['cpu', 'motherboard'],
  gpu: ['motherboard'],
  ram: ['motherboard'],
  storage: ['motherboard'],
  psu: [],
  fans: ['case'],
};

export function checkInstallPrerequisites(components, slot) {
  const errors = [];
  const required = INSTALL_PREREQUISITES[slot] || [];
  const c = components || {};
  for (const req of required) {
    const present = req === 'case' ? Boolean(getPart(c.case)) : Boolean(getPart(c[req]));
    if (!present) {
      errors.push(`Önce ${SLOT_INFO[req].label.toLowerCase()} takılmalı.`);
    }
  }
  return errors;
}

/**
 * Bir parçayı mevcut sisteme eklemeyi/değiştirmeyi simüle eder.
 * @returns {{ok:boolean, errors:string[], candidate?:object}}
 */
export function checkInstall(components, slot, partId, replaceIndex = null) {
  const part = getPart(partId);
  if (!part) return { ok: false, errors: ['Parça bulunamadı.'] };
  if (part.slot !== slot) return { ok: false, errors: ['Parça bu yuvaya ait değil.'] };

  const prereqErrors = checkInstallPrerequisites(components, slot);
  if (prereqErrors.length > 0) return { ok: false, errors: prereqErrors };

  const candidate = cloneComponents(components);
  if (ARRAY_SLOTS.includes(slot)) {
    const list = [...(candidate[slot] || [])];
    if (replaceIndex !== null && replaceIndex !== undefined) {
      if (replaceIndex < 0 || replaceIndex >= list.length) {
        return { ok: false, errors: ['Değiştirilecek parça bulunamadı.'] };
      }
      list[replaceIndex] = partId;
    } else {
      list.push(partId);
    }
    candidate[slot] = list;
  } else {
    candidate[slot] = partId;
  }

  const validation = validateBuild(candidate);
  if (validation.conflicts.length > 0) {
    return { ok: false, errors: validation.conflicts.map((x) => x.message), candidate };
  }
  return { ok: true, errors: [], candidate };
}

/** Slot listesindeki tek bir parçayı çıkarılmış aday sistem üretir. */
export function simulateRemoval(components, slot, index = null) {
  const candidate = cloneComponents(components);
  let removedId = null;
  if (ARRAY_SLOTS.includes(slot)) {
    const list = [...(candidate[slot] || [])];
    if (index === null || index < 0 || index >= list.length) return { ok: false, errors: ['Parça bulunamadı.'] };
    removedId = list.splice(index, 1)[0];
    candidate[slot] = list;
  } else {
    if (!candidate[slot]) return { ok: false, errors: ['Bu yuvada parça yok.'] };
    removedId = candidate[slot];
    candidate[slot] = null;
  }
  return { ok: true, candidate, removedId };
}

/* ------------------------------------------------------------------ */
/* Yükseltme önerileri                                                 */
/* ------------------------------------------------------------------ */

/**
 * Tamamlanmış bir sistem için uyumlu, anlamlı yükseltme önerileri üretir.
 * Her öneri: slot, part, replaceIndex (varsa), scoreGain, thermalGain,
 * readinessGain, coolingGain, valueGain
 */
export function findUpgradeSuggestions(components) {
  const currentValidation = validateBuild(components);
  if (!currentValidation.valid) return [];
  const current = computeBuildStats(components);
  const currentReady = current.aiGenerations.filter((g) => g.ready).length;
  const suggestions = [];

  for (const slot of SLOT_ORDER) {
    if (slot === 'psu') continue; // PSU tek başına performans artırmaz; uyumsuzluk varsa zaten engellenir
    const options = getPartsBySlot(slot);

    for (const part of options) {
      const attempts = [];

      if (ARRAY_SLOTS.includes(slot)) {
        const installed = components[slot] || [];
        if (installed.includes(part.id)) continue;

        // 1) Yeni parçayı eklemeyi dene
        const addCheck = checkInstall(components, slot, part.id);
        if (addCheck.ok) {
          attempts.push({ candidate: addCheck.candidate, replaceIndex: null, replacedId: null, isAdd: true });
        }

        // 2) Yuva doluysa mevcut parçalardan biriyle değiştirmeyi dene
        const seen = new Set();
        for (let i = 0; i < installed.length; i++) {
          const oldPart = getPart(installed[i]);
          if (!oldPart || seen.has(oldPart.id)) continue;
          seen.add(oldPart.id);
          const replaceCheck = checkInstall(components, slot, part.id, i);
          if (!replaceCheck.ok) continue;
          // Anlamsız (daha zayıf) değişimleri ele
          if (slot === 'gpu' && part.score <= oldPart.score && part.vramGB <= oldPart.vramGB) continue;
          if (slot === 'ram' && part.capacityGB <= oldPart.capacityGB && part.speed <= oldPart.speed) continue;
          if (slot === 'storage' && part.capacityGB <= oldPart.capacityGB) continue;
          if (slot === 'fans' && part.airflow <= oldPart.airflow) continue;
          attempts.push({ candidate: replaceCheck.candidate, replaceIndex: i, replacedId: oldPart.id, isAdd: false });
        }
      } else {
        if (components[slot] === part.id) continue;
        const check = checkInstall(components, slot, part.id);
        if (!check.ok) continue;
        const oldId = components[slot] || null;
        // Kasa/soğutucu gibi parçalarda bariz downgrade'leri ele
        if (slot === 'case' && oldId) {
          const oldCase = getPart(oldId);
          if (
            part.price < oldCase.price &&
            part.fanSlots <= oldCase.fanSlots &&
            part.maxGpuLength <= oldCase.maxGpuLength
          ) {
            continue;
          }
        }
        attempts.push({ candidate: check.candidate, replaceIndex: null, replacedId: oldId, isAdd: !oldId });
      }

      for (const attempt of attempts) {
        const next = computeBuildStats(attempt.candidate);
        const scoreGain = next.performanceScore - current.performanceScore;
        const thermalGain = Math.round((current.maxLoadTemp - next.maxLoadTemp) * 10) / 10;
        const coolingGain = Math.round((next.cooling.coolingScore - current.cooling.coolingScore) * 10) / 10;
        const readinessGain = next.aiGenerations.filter((g) => g.ready).length - currentReady;
        const throttleGain = next.throttleFactor - current.throttleFactor;

        const valueGain =
          scoreGain +
          Math.max(0, thermalGain) * 0.5 +
          throttleGain * 60 +
          readinessGain * 16 +
          Math.max(0, coolingGain) * 0.15;

        if (valueGain < 2.5) continue;

        const replacedPart = attempt.replacedId ? getPart(attempt.replacedId) : null;
        const effects = [];
        if (scoreGain > 0) effects.push(`Performans +${scoreGain}`);
        if (thermalGain > 0.4) effects.push(`Sıcaklık -${thermalGain.toFixed(0)}°C`);
        if (throttleGain > 0.015) effects.push('Termal kısılma azalır');
        if (readinessGain > 0) effects.push(`+${readinessGain} AI jenerasyonu`);
        if (readinessGain === 0 && scoreGain === 0 && thermalGain > 0.4) effects.push('Soğutma iyileşir');

        suggestions.push({
          slot,
          part,
          replaceIndex: attempt.replaceIndex,
          replacedId: attempt.replacedId,
          replacedPart,
          isAdd: attempt.isAdd,
          scoreGain,
          thermalGain,
          coolingGain,
          readinessGain,
          valueGain,
          effects,
          nextStats: next,
        });
      }
    }
  }

  // En değerli yükseltmeler önce; aynı slot/parça tekrarını engelle
  suggestions.sort((a, b) => b.valueGain - a.valueGain || a.part.price - b.part.price);
  return suggestions.slice(0, 24);
}
