/**
 * PC TYCOON 3D — Elle Montaj Durumu (Assembly State)
 *
 * Her bilgisayarın `pc.assembly` alanı, gerçek montaj adımlarının durumunu tutar.
 * `pc.components` hangi parçaların takılı olduğunu söyler; `pc.assembly` ise bu
 * parçaların fiziksel olarak ne kadarının monte edildiğini (vidalar, mandallar,
 * kablolar, kapak) tutar. Eksik bir adım varsa bilgisayar açılamaz.
 *
 * Durum tamamen JSON uyumludur; kayıt sisteminde olduğu gibi saklanır.
 */

import { ARRAY_SLOTS, getPart } from '../computer/HardwareCatalog.js';

export const COVER_SCREW_COUNT = 2;
export const BOARD_SCREW_COUNT = 6;
export const COOLER_SCREW_COUNT = 4;
export const PSU_SCREW_COUNT = 4;
export const FAN_SCREW_COUNT = 4;
export const SATA_SCREW_COUNT = 2;
export const RAM_SLOT_COUNT = 4;
export const PCIE_COVER_COUNT = 4;
export const SATA_BAY_COUNT = 2;
export const M2_SLOT_COUNT = 2;
export const CASE_FAN_SLOT_COUNT = 6;

/** Bu gücün üzerindeki ekran kartları harici PCIe güç kablosu ister. */
export const GPU_POWER_THRESHOLD_W = 75;

export const COVER_STATES = ['closed', 'open', 'removed'];

export function gpuNeedsPower(gpu) {
  return Boolean(gpu && gpu.power > GPU_POWER_THRESHOLD_W);
}

export function isSataStorage(part) {
  if (!part) return false;
  if (part.form || part.interface) {
    if (part.form === 'm2') return false;
    if (part.form === 'sata') return true;
    if (String(part.interface || '').toUpperCase().includes('SATA')) return true;
  }
  return false;
}

function filled(value, count, fillValue = true) {
  const out = new Array(count).fill(fillValue);
  if (Array.isArray(value)) {
    for (let i = 0; i < count; i++) {
      if (typeof value[i] === 'boolean') out[i] = value[i];
    }
  }
  return out;
}

/** Ekran kartı yuvalarının arka panelde kapladığı kapak sıraları. */
export function gpuCoverRows(gpuIndex) {
  if (gpuIndex === 0) return [2, 3];
  if (gpuIndex === 1) return [0, 1];
  return [];
}

/** RAM kitlerinin fiziksel yuva başlangıçlarını (0'dan sıralı) hesaplar. */
export function ramKitSlots(components) {
  const kits = components?.ram || [];
  const out = [];
  let cursor = 0;
  kits.forEach((partId, index) => {
    const part = getPart(partId);
    const sticks = Math.max(1, part?.sticks || 1);
    out.push({ index, partId, part, start: cursor, sticks });
    cursor += sticks;
  });
  return out;
}

/** Depolama sürücülerinin yuva türü ve fiziksel yuva indeksini hesaplar. */
export function storageLayout(components) {
  const list = components?.storage || [];
  let m2Index = 0;
  let sataIndex = 0;
  return list.map((partId, index) => {
    const part = getPart(partId);
    const form = isSataStorage(part) ? 'sata' : 'm2';
    const bay = form === 'sata' ? sataIndex++ : m2Index++;
    return { index, partId, part, form, bay };
  });
}

export function psuCablesRequirement(components) {
  const c = components || {};
  const hasMb = Boolean(getPart(c.motherboard));
  return {
    atx24: hasMb,
    cpu8: hasMb && Boolean(getPart(c.cpu)),
  };
}

/* ------------------------------------------------------------------ */
/* Fabrikalar                                                          */
/* ------------------------------------------------------------------ */

/**
 * Mevcut bileşen listesine göre "tamamen monte edilmiş" durum üretir.
 * Hazır sistemler ve PC Management üzerinden yapılan değişiklikler bu durumu alır.
 */
export function createCompleteAssembly(components) {
  const c = components || {};
  const valid = (id) => {
    const p = getPart(id);
    return p ? p.id : null;
  };

  const gpus = (c.gpu || [])
    .map((id) => getPart(id))
    .filter(Boolean)
    .map((gpu) => ({
      partId: gpu.id,
      seated: true,
      latchOpen: false,
      screws: filled(null, 2, true),
      powerRequired: gpuNeedsPower(gpu),
      powerConnected: true,
    }));

  const pcieCoversRemoved = filled(null, PCIE_COVER_COUNT, false);
  gpus.forEach((_, gi) => {
    for (const row of gpuCoverRows(gi)) pcieCoversRemoved[row] = true;
  });
  // Elle takılan kartlarda tek yuva bile iki kapağı söktürür; 3+ kartta tüm kapaklar gider.
  if (gpus.length > 2) pcieCoversRemoved.fill(true);

  const mbId = valid(c.motherboard);
  const cpuId = valid(c.cpu);
  const coolerId = valid(c.cooler);
  const psuId = valid(c.psu);
  const hasMb = Boolean(mbId);

  const ramKits = ramKitSlots(c);

  const storage = storageLayout(c).map((entry) => ({
    partId: entry.partId,
    form: entry.form,
    bay: entry.bay,
    screwTight: true,
    screws: filled(null, SATA_SCREW_COUNT, true),
    dataConnected: true,
    powerConnected: true,
  }));

  const fans = (c.fans || [])
    .map((id, index) => {
      const part = getPart(id);
      if (!part) return null;
      return {
        partId: part.id,
        slotIndex: index,
        airflowOk: true,
        screws: filled(null, FAN_SCREW_COUNT, true),
        cableConnected: true,
      };
    })
    .filter(Boolean);

  return {
    version: 2,
    cover: 'closed',
    coverScrews: filled(null, COVER_SCREW_COUNT, true),
    pcieCoversRemoved,
    board: hasMb
      ? { partId: mbId, seated: true, screws: filled(null, BOARD_SCREW_COUNT, true) }
      : null,
    cpuSocket: { leverUp: false, coverOpen: false },
    cpu: cpuId
      ? { partId: cpuId, seated: true, coverOpen: false, leverDown: true, pasteApplied: true }
      : null,
    cooler: coolerId
      ? {
          partId: coolerId,
          bracketMounted: true,
          mounted: true,
          screws: filled(null, COOLER_SCREW_COUNT, true),
          fanCable: true,
        }
      : null,
    ramLatchesClosed: filled(null, RAM_SLOT_COUNT, true),
    ramKits: ramKits.map((kit) => ({
      partId: kit.partId,
      start: kit.start,
      sticks: kit.sticks,
      latches: filled(null, kit.sticks, true),
    })),
    gpus,
    psu: psuId
      ? {
          partId: psuId,
          mounted: true,
          screws: filled(null, PSU_SCREW_COUNT, true),
          cables: {
            atx24: hasMb,
            cpu8: hasMb && Boolean(cpuId),
          },
        }
      : null,
    storage,
    fans,
  };
}

/** Elle kurulacak boş kasa için başlangıç durumu (kablo vb. yok). */
export function createEmptyAssembly(components) {
  return createCompleteAssembly(components);
}

/** Var olan / eksik alanları tamamlar. */
export function ensureAssembly(pc) {
  if (!pc) return null;
  if (!pc.assembly || typeof pc.assembly !== 'object' || pc.assembly.version !== 2) {
    pc.assembly = createCompleteAssembly(pc.components);
  }
  normalizeAssembly(pc.assembly, pc.components);
  return pc.assembly;
}

/** Kayıttan yüklenen ya da yarı hazır durumları güvenli hale getirir. */
export function normalizeAssembly(asm, components) {
  if (!asm) return asm;
  if (!COVER_STATES.includes(asm.cover)) asm.cover = 'closed';
  asm.coverScrews = filled(asm.coverScrews, COVER_SCREW_COUNT, true);
  asm.pcieCoversRemoved = filled(asm.pcieCoversRemoved, PCIE_COVER_COUNT, false);
  if (asm.board) {
    asm.board.seated = asm.board.seated !== false;
    asm.board.screws = filled(asm.board.screws, BOARD_SCREW_COUNT, true);
  }
  if (!asm.cpuSocket) asm.cpuSocket = { leverUp: false, coverOpen: false };
  asm.cpuSocket.leverUp = Boolean(asm.cpuSocket.leverUp);
  asm.cpuSocket.coverOpen = Boolean(asm.cpuSocket.coverOpen);
  if (asm.cpu) {
    asm.cpu.seated = asm.cpu.seated !== false;
    asm.cpu.coverOpen = Boolean(asm.cpu.coverOpen);
    asm.cpu.leverDown = asm.cpu.leverDown !== false;
    asm.cpu.pasteApplied = Boolean(asm.cpu.pasteApplied);
  }
  if (asm.cooler) {
    asm.cooler.bracketMounted = Boolean(asm.cooler.bracketMounted);
    asm.cooler.mounted = asm.cooler.mounted !== false;
    asm.cooler.screws = filled(asm.cooler.screws, COOLER_SCREW_COUNT, true);
    asm.cooler.fanCable = Boolean(asm.cooler.fanCable);
  }
  asm.ramLatchesClosed = filled(asm.ramLatchesClosed, RAM_SLOT_COUNT, true);
  if (!Array.isArray(asm.ramKits)) asm.ramKits = [];
  if (!Array.isArray(asm.gpus)) asm.gpus = [];
  asm.gpus.forEach((g) => {
    g.seated = g.seated !== false;
    g.latchOpen = Boolean(g.latchOpen);
    g.screws = filled(g.screws, 2, true);
    g.powerRequired = Boolean(g.powerRequired);
    g.powerConnected = Boolean(g.powerConnected);
  });
  if (asm.psu) {
    asm.psu.mounted = asm.psu.mounted !== false;
    asm.psu.screws = filled(asm.psu.screws, PSU_SCREW_COUNT, true);
    if (!asm.psu.cables) asm.psu.cables = { atx24: false, cpu8: false };
    asm.psu.cables.atx24 = Boolean(asm.psu.cables.atx24);
    asm.psu.cables.cpu8 = Boolean(asm.psu.cables.cpu8);
  }
  if (!Array.isArray(asm.storage)) asm.storage = [];
  asm.storage.forEach((s) => {
    s.screwTight = s.screwTight !== false;
    s.screws = filled(s.screws, SATA_SCREW_COUNT, true);
    s.dataConnected = s.dataConnected !== false;
    s.powerConnected = s.powerConnected !== false;
  });
  if (!Array.isArray(asm.fans)) asm.fans = [];
  asm.fans.forEach((f) => {
    f.airflowOk = f.airflowOk !== false;
    f.screws = filled(f.screws, FAN_SCREW_COUNT, true);
    f.cableConnected = f.cableConnected !== false;
  });
  // Bileşenlerle uzunluk uyumu (güvenlik ağı)
  const c = components || {};
  if (Array.isArray(c.gpu)) {
    while (asm.gpus.length > c.gpu.length) asm.gpus.pop();
  }
  if (Array.isArray(c.ram)) {
    asm.ramLatchesClosed = filled(asm.ramLatchesClosed, RAM_SLOT_COUNT, true);
    syncRamKits(asm, c);
  }
  if (Array.isArray(c.storage) && asm.storage.length !== c.storage.length) {
    // Kayıttan gelen eksik/fazla depolama kayıtlarını bileşenlere uyarla
    asm.storage = storageLayout(c).map((entry, i) => {
      const existing = asm.storage[i];
      if (existing && existing.partId === entry.partId) {
        existing.form = entry.form;
        existing.bay = entry.bay;
        return existing;
      }
      return {
        partId: entry.partId,
        form: entry.form,
        bay: entry.bay,
        screwTight: true,
        screws: filled(null, SATA_SCREW_COUNT, true),
        dataConnected: true,
        powerConnected: true,
      };
    });
  }
  if (Array.isArray(c.fans)) {
    if (asm.fans.length !== c.fans.length) {
      asm.fans = c.fans.map((id, i) => asm.fans[i] || {
        partId: id,
        slotIndex: i,
        airflowOk: true,
        screws: filled(null, FAN_SCREW_COUNT, true),
        cableConnected: true,
      });
    }
    asm.fans.forEach((f, i) => {
      f.slotIndex = i;
    });
    while (asm.fans.length > c.fans.length) asm.fans.pop();
  }
  return asm;
}

/** PC Management üzerinden yapılan değişikliklerde durumu "tamamlanmış" yapar. */
export function resetAssemblyComplete(pc) {
  if (!pc) return null;
  pc.assembly = createCompleteAssembly(pc.components);
  return pc.assembly;
}

/* ------------------------------------------------------------------ */
/* Sorun / eksik listeleri                                             */
/* ------------------------------------------------------------------ */

export function getGpuIssues(pc, index) {
  const asm = ensureAssembly(pc);
  const entry = asm?.gpus?.[index];
  if (!entry) return [];
  if (entry.partId !== (pc.components?.gpu || [])[index]) return [];
  const out = [];
  if (!entry.seated) out.push(`GPU #${index + 1} yuvaya oturtulmadı`);
  if (entry.latchOpen) out.push(`GPU #${index + 1} yuva mandalı açık`);
  const missingScrews = (entry.screws || []).filter((s) => !s).length;
  if (missingScrews > 0) out.push(`GPU #${index + 1} braket vidaları sıkılmadı (${missingScrews} vida eksik)`);
  if (entry.powerRequired && !entry.powerConnected) {
    out.push(`GPU #${index + 1} güç kablosu bağlı değil`);
  }
  return out;
}

/** GPU sökülebilmesi için kalan fiziksel engeller. */
export function getGpuRemovalBlockers(pc, index) {
  const asm = ensureAssembly(pc);
  const entry = asm?.gpus?.[index];
  if (!entry) return [];
  const blockers = [];
  if (entry.powerConnected) blockers.push('güç kablosunu çıkar');
  const tight = (entry.screws || []).filter(Boolean).length;
  if (tight > 0) blockers.push(`braket vidalarını sök (${tight})`);
  if (!entry.latchOpen) blockers.push('yuva mandalını aç');
  return blockers;
}

/**
 * Anakart sökülebilmesi için kalan fiziksel engeller: üzerindeki parçalar,
 * bağlı güç kabloları ve montaj vidaları.
 */
export function getBoardRemovalBlockers(pc) {
  const asm = ensureAssembly(pc);
  const c = pc?.components || {};
  const blockers = [];
  if (c.cpu) blockers.push('önce CPU’yu sök');
  if (c.cooler) blockers.push('önce soğutucuyu sök');
  if ((c.gpu || []).length > 0) blockers.push('önce ekran kartlarını sök');
  if ((c.ram || []).length > 0) blockers.push('önce RAM modüllerini sök');
  if ((c.storage || []).length > 0) blockers.push('önce depolama sürücülerini sök');
  if (asm?.psu?.cables?.atx24) blockers.push('24-pin ATX kablosunu çıkar');
  if (asm?.psu?.cables?.cpu8) blockers.push('8-pin CPU kablosunu çıkar');
  const tight = (asm?.board?.screws || []).filter(Boolean).length;
  if (tight > 0) blockers.push(`anakart montaj vidalarını sök (${tight})`);
  return blockers;
}

/** CPU sökülebilmesi için kalan fiziksel engeller. */
export function getCpuRemovalBlockers(pc) {
  const asm = ensureAssembly(pc);
  const blockers = [];
  if (asm?.cooler) blockers.push('önce soğutucuyu sök');
  if (!asm?.cpuSocket?.leverUp) blockers.push('CPU soket kolunu kaldır');
  if (!asm?.cpuSocket?.coverOpen) blockers.push('CPU soket kapağını aç');
  return blockers;
}

export function getCoolerRemovalBlockers(pc) {
  const asm = ensureAssembly(pc);
  const cooler = asm?.cooler;
  if (!cooler) return [];
  const blockers = [];
  if (cooler.fanCable) blockers.push('fan kablosunu çıkar');
  const tight = (cooler.screws || []).filter(Boolean).length;
  if (tight > 0) blockers.push(`soğutucu vidalarını sök (${tight})`);
  return blockers;
}

export function getPsuRemovalBlockers(pc) {
  const asm = ensureAssembly(pc);
  const psu = asm?.psu;
  if (!psu) return [];
  const blockers = [];
  const cables = [];
  if (psu.cables?.atx24) cables.push('24-pin');
  if (psu.cables?.cpu8) cables.push('8-pin CPU');
  (asm.gpus || []).forEach((g, i) => {
    if (g.powerConnected) cables.push(`GPU #${i + 1} PCIe`);
  });
  (asm.storage || []).forEach((s, i) => {
    if (s.form === 'sata' && s.powerConnected) cables.push(`SATA #${i + 1} güç`);
  });
  if (cables.length > 0) blockers.push(`güç kablolarını çıkar (${cables.join(', ')})`);
  const tight = (psu.screws || []).filter(Boolean).length;
  if (tight > 0) blockers.push(`PSU vidalarını sök (${tight})`);
  return blockers;
}

export function getFanRemovalBlockers(pc, index) {
  const asm = ensureAssembly(pc);
  const fan = asm?.fans?.[index];
  if (!fan) return [];
  const blockers = [];
  if (fan.cableConnected) blockers.push('fan kablosunu çıkar');
  const tight = (fan.screws || []).filter(Boolean).length;
  if (tight > 0) blockers.push(`fan vidalarını sök (${tight})`);
  return blockers;
}

export function getStorageRemovalBlockers(pc, index) {
  const asm = ensureAssembly(pc);
  const st = asm?.storage?.[index];
  if (!st) return [];
  const blockers = [];
  if (st.form === 'sata') {
    if (st.dataConnected) blockers.push('SATA veri kablosunu çıkar');
    if (st.powerConnected) blockers.push('SATA güç kablosunu çıkar');
    const tight = (st.screws || []).filter(Boolean).length;
    if (tight > 0) blockers.push(`yuva vidalarını sök (${tight})`);
  } else if (st.screwTight) {
    blockers.push('M.2 vidasını sök');
  }
  return blockers;
}

export function getRamRemovalBlockers(pc, kitIndex) {
  const asm = ensureAssembly(pc);
  const kit = asm?.ramKits?.[kitIndex];
  if (!kit) return [];
  const closed = [];
  for (let i = 0; i < kit.sticks; i++) {
    const slot = kit.start + i;
    if (asm.ramLatchesClosed[slot] !== false) closed.push(slot + 1);
  }
  if (closed.length > 0) return [`RAM yuvası mandallarını aç (yuva ${closed.join(', ')})`];
  return [];
}

/** Bir RAM kitinin yuvalarına ait mandal durumları. */
export function getKitLatchState(asm, kit) {
  const out = [];
  for (let i = 0; i < kit.sticks; i++) out.push(Boolean(asm.ramLatchesClosed[kit.start + i]));
  return out;
}

/**
 * Bilgisayarın açılmasını / kapanmasını engelleyen tüm montaj eksikleri.
 * @param {object} pc
 * @param {{includeCover?: boolean}} options
 * @returns {string[]}
 */
export function getAssemblyIssues(pc, { includeCover = true } = {}) {
  const asm = ensureAssembly(pc);
  if (!asm) return [];
  const c = pc.components || {};
  const issues = [];

  if (includeCover) {
    if (asm.cover !== 'closed') {
      issues.push(asm.cover === 'removed' ? 'Yan cam panel takılı değil' : 'Yan cam panel açık');
    } else {
      const missing = asm.coverScrews.filter((s) => !s).length;
      if (missing > 0) issues.push(`Yan cam panel vidaları sıkılmadı (${missing} eksik)`);
    }
  }

  // Anakart
  if (asm.board) {
    const missing = asm.board.screws.filter((s) => !s).length;
    if (missing > 0) issues.push(`Anakart montaj vidaları eksik (${missing}/${BOARD_SCREW_COUNT})`);
  }

  // CPU
  if (asm.cpu) {
    if (asm.cpuSocket.coverOpen || asm.cpu.coverOpen) issues.push('CPU soket kapağı açık');
    if (asm.cpuSocket.leverUp || !asm.cpu.leverDown) issues.push('CPU soket kilidi indirilmedi');
  }

  // Soğutucu
  if (asm.cooler) {
    if (asm.cpu && !asm.cpu.pasteApplied) issues.push('Termal macun uygulanmadı');
    if (!asm.cooler.bracketMounted) issues.push('Soğutucu montaj braketi takılmadı');
    const missing = asm.cooler.screws.filter((s) => !s).length;
    if (missing > 0) issues.push(`Soğutucu vidaları sıkılmadı (${missing}/${COOLER_SCREW_COUNT})`);
    if (!asm.cooler.fanCable) issues.push('Soğutucu fan kablosu anakarta bağlı değil');
  }

  // RAM
  asm.ramKits.forEach((kit) => {
    for (let i = 0; i < kit.sticks; i++) {
      const slot = kit.start + i;
      if (!asm.ramLatchesClosed[slot]) issues.push(`RAM yuvası ${slot + 1} mandalı açık`);
    }
  });

  // GPU'lar
  (c.gpu || []).forEach((_, gi) => {
    issues.push(...getGpuIssues(pc, gi));
  });

  // PSU ve kabloları
  if (asm.psu) {
    const missing = asm.psu.screws.filter((s) => !s).length;
    if (missing > 0) issues.push(`PSU montaj vidaları sökük (${missing}/${PSU_SCREW_COUNT})`);
    const req = psuCablesRequirement(c);
    if (req.atx24 && !asm.psu.cables?.atx24) issues.push('24-pin anakart güç kablosu bağlı değil');
    if (req.cpu8 && !asm.psu.cables?.cpu8) issues.push('8-pin CPU güç kablosu bağlı değil');
  }

  // Depolama
  (asm.storage || []).forEach((st, si) => {
    const part = getPart(st.partId) || getPart(c.storage?.[si]);
    const label = `Depolama #${si + 1}`;
    if (st.form === 'sata' || isSataStorage(part)) {
      const missing = (st.screws || []).filter((s) => !s).length;
      if (missing > 0) issues.push(`${label} SATA yuva vidaları sıkılmadı`);
      if (!st.dataConnected) issues.push(`${label} SATA veri kablosu bağlı değil`);
      if (!st.powerConnected) issues.push(`${label} SATA güç kablosu bağlı değil`);
    } else if (!st.screwTight) {
      issues.push(`${label} M.2 vidası sıkılmadı`);
    }
  });

  // Fanlar
  (asm.fans || []).forEach((fan, fi) => {
    const missing = (fan.screws || []).filter((s) => !s).length;
    if (missing > 0) issues.push(`Fan #${fi + 1} vidaları sıkılmadı (${missing} eksik)`);
    if (!fan.cableConnected) issues.push(`Fan #${fi + 1} kablosu anakarta bağlı değil`);
  });

  return issues;
}

export function isAssemblyComplete(pc, options) {
  return getAssemblyIssues(pc, options).length === 0;
}

/** Montajı yapılmamış (manuel) parça var mı? */
export function hasPendingAssembly(pc) {
  return !isAssemblyComplete(pc);
}

/** Özet: sorunlu bileşen sayısı ve ilk birkaç mesaj (HUD için). */
export function summarizeAssemblyIssues(pc, max = 3) {
  const issues = getAssemblyIssues(pc);
  if (issues.length === 0) return null;
  const shown = issues.slice(0, max).join(' · ');
  return issues.length > max ? `${shown} · +${issues.length - max} eksik` : shown;
}

export { ARRAY_SLOTS };

/* ------------------------------------------------------------------ */
/* RAM kit senkronizasyonu ve yuva mandalları                          */
/* ------------------------------------------------------------------ */

/**
 * `ramKits` dizisini bileşenlerdeki kit sırasına göre yeniden kurar.
 * `openFrom` verilirse o indeksten itibaren boş yuvaların mandalı açık kalır.
 */
export function syncRamKits(asm, components, openFrom = null) {
  asm.ramLatchesClosed = filled(asm.ramLatchesClosed, RAM_SLOT_COUNT, true);
  if (openFrom !== null && openFrom !== undefined) {
    for (let slot = Math.max(0, openFrom); slot < RAM_SLOT_COUNT; slot++) asm.ramLatchesClosed[slot] = false;
  }
  asm.ramKits = ramKitSlots(components).map((kit) => ({
    partId: kit.partId,
    start: kit.start,
    sticks: kit.sticks,
    latches: Array.from({ length: kit.sticks }, (_, s) => Boolean(asm.ramLatchesClosed[kit.start + s])),
  }));
  return asm.ramKits;
}

/* ------------------------------------------------------------------ */
/* Anakart hazır mı?                                                   */
/* ------------------------------------------------------------------ */

/** Anakart takılı ve 6 montaj vidası sıkılmış mı? */
export function isBoardSecured(asm) {
  return Boolean(asm?.board && (asm.board.screws || []).every(Boolean));
}

/* ------------------------------------------------------------------ */
/* Elle parça takma / sökme kayıt yardımcıları                         */
/* (PCManager.commitAssemblyPart / removeAssemblyPart tarafından çağrılır) */
/* ------------------------------------------------------------------ */

/** Montaj kaydını bileşenlerle eşitlemeden döndürür (yalnızca eksikse oluşturur). */
function rawAssembly(pc) {
  if (!pc.assembly || typeof pc.assembly !== 'object' || pc.assembly.version !== 2) {
    pc.assembly = createCompleteAssembly(pc.components);
  }
  return pc.assembly;
}

/**
 * Bileşen listesine yeni eklenen parçanın "henüz tamamlanmamış" montaj kaydını ekler.
 * `pc.components` güncellendikten SONRA çağrılmalıdır.
 */
export function addAssemblyEntry(pc, slot, partId) {
  // DİKKAT: pc.components bu çağrıdan önce yeni parçayı içerir. Burada ensureAssembly
  // çağırmak normalizeAssembly'nin "bileşen listesiyle uzunluk eşitleme" güvenlik ağına
  // takılır ve yeni parçayı tamamlanmış (vidaları sıkı, kablosu bağlı) sayardı.
  // Bu yüzden mevcut montaj kaydı doğrudan kullanılır; normalize en sonda çağrılır.
  const asm = rawAssembly(pc);
  const part = getPart(partId);
  const c = pc.components || {};

  switch (slot) {
    case 'motherboard':
      asm.board = { partId, seated: true, screws: filled(null, BOARD_SCREW_COUNT, false) };
      asm.cpuSocket = { leverUp: false, coverOpen: false };
      break;
    case 'cpu':
      asm.cpu = { partId, seated: true, coverOpen: false, leverDown: false, pasteApplied: false };
      asm.cpuSocket.leverUp = true;
      asm.cpuSocket.coverOpen = true;
      break;
    case 'cooler':
      asm.cooler = {
        partId,
        bracketMounted: false,
        mounted: true,
        screws: filled(null, COOLER_SCREW_COUNT, false),
        fanCable: false,
      };
      break;
    case 'gpu':
      asm.gpus.push({
        partId,
        seated: true,
        latchOpen: true,
        screws: filled(null, 2, false),
        powerRequired: gpuNeedsPower(part),
        powerConnected: false,
      });
      gpuCoverRows(asm.gpus.length - 1).forEach((row) => {
        asm.pcieCoversRemoved[row] = true;
      });
      break;
    case 'ram': {
      const count = (c.ram || []).length;
      const kits = ramKitSlots(c);
      const added = kits[count - 1];
      const start = added ? added.start : 0;
      const sticks = added ? added.sticks : 1;
      asm.ramLatchesClosed = filled(asm.ramLatchesClosed, RAM_SLOT_COUNT, true);
      for (let i = 0; i < sticks; i++) asm.ramLatchesClosed[start + i] = false;
      syncRamKits(asm, c);
      break;
    }
    case 'storage': {
      const count = (c.storage || []).length;
      const entry = storageLayout(c)[count - 1];
      const form = entry?.form || 'm2';
      asm.storage.push({
        partId,
        form,
        bay: entry?.bay ?? 0,
        screwTight: false,
        screws: filled(null, SATA_SCREW_COUNT, false),
        dataConnected: form === 'm2',
        powerConnected: form === 'm2',
      });
      break;
    }
    case 'psu':
      asm.psu = {
        partId,
        mounted: true,
        screws: filled(null, PSU_SCREW_COUNT, false),
        cables: { atx24: false, cpu8: false },
      };
      break;
    case 'fans': {
      const idx = (c.fans || []).length - 1;
      asm.fans.push({
        partId,
        slotIndex: idx,
        airflowOk: true,
        screws: filled(null, FAN_SCREW_COUNT, false),
        cableConnected: false,
      });
      break;
    }
    default:
      break;
  }
  normalizeAssembly(asm, c);
  return asm;
}

/**
 * Bileşen listesinden çıkarılan parçanın montaj kaydını temizler.
 * `pc.components` güncellendikten SONRA çağrılmalıdır.
 */
export function removeAssemblyEntry(pc, slot, index = null) {
  // Yine: ensureAssembly burada çağrılırsa uzunluk eşitleme ağı, silinecek kaydı
  // bileşenlerden yeniden türetip yanlış indeksi silebilir. Önce doğrudan kayıttan çıkar.
  const asm = rawAssembly(pc);
  const c = pc.components || {};

  switch (slot) {
    case 'motherboard':
      asm.board = null;
      asm.cpuSocket = { leverUp: false, coverOpen: false };
      break;
    case 'cpu':
      asm.cpu = null;
      asm.cpuSocket = { leverUp: true, coverOpen: true };
      break;
    case 'cooler':
      asm.cooler = null;
      break;
    case 'gpu':
      asm.gpus.splice(index, 1);
      break;
    case 'ram': {
      // Kalan kitler yuvalarında mandallı kalır; boş yuvaların mandalı da kapalı sayılır
      asm.ramLatchesClosed = filled(null, RAM_SLOT_COUNT, true);
      syncRamKits(asm, c);
      break;
    }
    case 'storage':
      asm.storage.splice(index, 1);
      resyncStorageBays(asm, c);
      break;
    case 'psu':
      asm.psu = null;
      break;
    case 'fans':
      asm.fans.splice(index, 1);
      asm.fans.forEach((fan, i) => {
        fan.slotIndex = i;
      });
      break;
    default:
      break;
  }
  normalizeAssembly(asm, c);
  return asm;
}

export function resyncStorageBays(asm, components) {
  const layout = storageLayout(components);
  asm.storage = layout.map((entry, i) => {
    const existing = asm.storage[i];
    if (existing) {
      existing.partId = entry.partId;
      existing.form = entry.form;
      existing.bay = entry.bay;
      return existing;
    }
    return {
      partId: entry.partId,
      form: entry.form,
      bay: entry.bay,
      screwTight: true,
      screws: filled(null, SATA_SCREW_COUNT, true),
      dataConnected: true,
      powerConnected: true,
    };
  });
}

/**
 * Elle parça takmadan önce fiziksel montaj koşulları (anakart vidaları, soket, kapaklar).
 * @returns {{ok:boolean, errors:string[]}}
 */
export function getAssemblyInstallPrecheck(pc, slot) {
  const asm = ensureAssembly(pc);
  const c = pc.components || {};
  const errors = [];
  const err = (message) => errors.push(message);
  const mb = getPart(c.motherboard);

  if (!['motherboard', 'psu', 'fans'].includes(slot)) {
    if (!mb || !asm.board) {
      err('Önce anakartı kasaya monte et.');
    } else if (!isBoardSecured(asm)) {
      const missing = (asm.board.screws || []).filter((s) => !s).length;
      err(`Önce anakartın montaj vidalarını sık (${missing} vida eksik).`);
    }
  }

  if (slot === 'cpu') {
    if (asm.cooler) err('CPU değiştirmek için önce soğutucuyu sök.');
    if (asm.cpu) err('CPU yuvası dolu.');
    if (!asm.cpuSocket.leverUp) err('CPU soket kolunu yukarı kaldır.');
    if (!asm.cpuSocket.coverOpen) err('CPU soket kapağını aç.');
  }

  if (slot === 'cooler') {
    if (!getPart(c.cpu) || !asm.cpu) err('Soğutucuyu takmadan önce CPU takılmalı.');
    else if (asm.cpuSocket.leverUp || asm.cpuSocket.coverOpen || !asm.cpu.leverDown) {
      err('Önce CPU soket kapağını kapat ve kilidi indir.');
    } else if (!asm.cpu.pasteApplied) err('Önce CPU üzerine termal macun sür.');
  }

  if (slot === 'gpu') {
    const gi = (c.gpu || []).length;
    const closed = gpuCoverRows(gi).filter((row) => !asm.pcieCoversRemoved[row]);
    if (closed.length > 0) {
      err(`Arka paneldeki PCIe yuva kapaklarını sök (yuva ${closed.map((r) => r + 1).join(', ')})`);
    }
  }

  if (slot === 'fans') {
    if ((c.fans || []).length >= CASE_FAN_SLOT_COUNT) err('Kasadaki tüm fan yuvaları dolu (6/6).');
  }

  return { ok: errors.length === 0, errors };
}

/* ------------------------------------------------------------------ */
/* Adım listesi ve ilerleme                                            */
/* ------------------------------------------------------------------ */

/** Atomik montaj adımları: [{group, label, ok}] — ilerleme çubuğu ve özet için. */
export function getAssemblyChecklist(pc) {
  const asm = ensureAssembly(pc);
  const c = pc.components || {};
  const items = [];
  const push = (group, label, ok) => items.push({ group, label, ok: Boolean(ok) });

  // Henüz takılmamış zorunlu parçalar (boş/eksik kurulumda ilerleme anlamlı olsun)
  const required = [
    ['Anakart monte edildi', Boolean(c.motherboard && asm.board)],
    ['İşlemci takıldı', Boolean(c.cpu && asm.cpu)],
    ['CPU soğutucusu takıldı', Boolean(c.cooler && asm.cooler)],
    ['RAM kiti takıldı', (c.ram || []).length > 0],
    ['Ekran kartı takıldı', (c.gpu || []).length > 0],
    ['Depolama takıldı', (c.storage || []).length > 0],
    ['Güç kaynağı takıldı', Boolean(c.psu && asm.psu)],
  ];
  for (const [label, ok] of required) {
    if (!ok) push('Eksik Parçalar', label, false);
  }

  push('Kapak', 'Yan cam panel kapalı', asm.cover === 'closed');
  (asm.coverScrews || []).forEach((s, i) => push('Kapak', `Kapak vidası ${i + 1}`, s));

  if (asm.board) {
    (asm.board.screws || []).forEach((s, i) => push('Anakart', `Anakart vidası ${i + 1}/6`, s));
  }
  if (asm.cpu) {
    push('CPU', 'CPU soket kapağı kapalı', !asm.cpuSocket.coverOpen && !asm.cpu.coverOpen);
    push('CPU', 'CPU soket kolu indirildi', !asm.cpuSocket.leverUp && asm.cpu.leverDown);
    push('CPU', 'Termal macun uygulandı', asm.cpu.pasteApplied);
  }
  if (asm.cooler) {
    push('Soğutucu', 'Montaj braketi takıldı', asm.cooler.bracketMounted);
    (asm.cooler.screws || []).forEach((s, i) => push('Soğutucu', `Soğutucu vidası ${i + 1}/4`, s));
    push('Soğutucu', 'Fan kablosu bağlandı', asm.cooler.fanCable);
  }
  (asm.ramKits || []).forEach((kit, ki) => {
    for (let s = 0; s < kit.sticks; s++) {
      push('RAM', `RAM kiti ${ki + 1} · yuva ${kit.start + s + 1} mandalı`, asm.ramLatchesClosed[kit.start + s]);
    }
  });
  (asm.gpus || []).forEach((g, gi) => {
    push('GPU', `GPU #${gi + 1} yuvaya oturdu`, g.seated);
    push('GPU', `GPU #${gi + 1} yuva mandalı kapalı`, !g.latchOpen);
    (g.screws || []).forEach((s, i) => push('GPU', `GPU #${gi + 1} braket vidası ${i + 1}/2`, s));
    if (g.powerRequired) push('GPU', `GPU #${gi + 1} PCIe güç kablosu`, g.powerConnected);
  });
  if (asm.psu) {
    (asm.psu.screws || []).forEach((s, i) => push('PSU', `PSU vidası ${i + 1}/4`, s));
    const req = psuCablesRequirement(c);
    if (req.atx24) push('PSU', '24-pin ATX kablosu', asm.psu.cables?.atx24);
    if (req.cpu8) push('PSU', '8-pin CPU kablosu', asm.psu.cables?.cpu8);
  }
  (asm.storage || []).forEach((st, si) => {
    const bayNo = (st.bay ?? 0) + 1;
    const isSata = st.form === 'sata' || isSataStorage(getPart(st.partId));
    if (isSata) {
      (st.screws || []).forEach((s, i) => push('Depolama', `SATA ${bayNo} yuvası vidası ${i + 1}/2`, s));
      push('Depolama', `SATA ${bayNo} veri kablosu`, st.dataConnected);
      push('Depolama', `SATA ${bayNo} güç kablosu`, st.powerConnected);
    } else {
      push('Depolama', `M.2 ${bayNo} sabitleme vidası`, st.screwTight);
    }
  });
  (asm.fans || []).forEach((f, fi) => {
    (f.screws || []).forEach((s, i) => push('Fan', `Fan #${fi + 1} vidası ${i + 1}/4`, s));
    push('Fan', `Fan #${fi + 1} kablo bağlantısı`, f.cableConnected);
  });

  return items;
}

export function getAssemblyProgress(pc) {
  const items = getAssemblyChecklist(pc);
  const done = items.filter((i) => i.ok).length;
  const total = items.length;
  return {
    done,
    total,
    percent: total > 0 ? Math.round((done / total) * 100) : 100,
    issues: getAssemblyIssues(pc),
  };
}
