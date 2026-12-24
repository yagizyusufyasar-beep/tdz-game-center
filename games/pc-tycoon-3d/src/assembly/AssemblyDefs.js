/**
 * PC TYCOON 3D — Elle Montaj geometri tanımları
 *
 * Tüm konumlar PCBuilder'ın kasa-yerel koordinatlarıdır (+X cam panel, +Y yukarı, +Z ön).
 * AssemblyController bu sabitleri kullanarak tıklanabilir hedefleri, sürükleme
 * yuvalarını, hayalet parçaları ve kablo portlarını kurar.
 */

import { computeGpuHeights, M2_SLOTS, SATA_BAY_Z } from '../computer/PCBuilder.js';

export { M2_SLOTS, SATA_BAY_Z };

/** Hayalet parçanın kasa içinde kalacağı sınırlar. */
export const CASE_LIMITS = {
  minY: 0.07,
  maxY: 0.47,
  minZ: -0.2,
  maxZ: 0.2,
};

/* ------------------------------------------------------------------ */
/* Kapak / güç düğmesi / arka panel                                    */
/* ------------------------------------------------------------------ */

export const COVER_HANDLE_POS = [0.134, 0.3, 0.214];
export const COVER_REMOVE_POS = [0.128, 0.3, 0.13];
export const COVER_ATTACH_POS = [0.1, 0.3, -0.188];
export const COVER_SCREW_POS = [
  [0.127, 0.068, -0.212],
  [0.127, 0.452, -0.212],
];
export const COVER_HIGHLIGHT = {
  handle: { min: [0.104, 0.2, 0.15], max: [0.15, 0.4, 0.24] },
  full: { min: [0.108, 0.04, -0.228], max: [0.142, 0.48, 0.228] },
  hinge: { min: [0.086, 0.08, -0.23], max: [0.15, 0.44, 0.02] },
};

export const POWER_BUTTON_POS = [0.038, 0.497, 0.178];
export const POWER_BUTTON_HIGHLIGHT = { min: [-0.02, 0.478, 0.15], max: [0.07, 0.502, 0.2] };

export const PCIE_COVER_POS = [0, 1, 2, 3].map((row) => [-0.012, 0.15 + row * 0.021, -0.232]);
export const pcieCoverHighlight = (row) => ({
  min: [-0.082, 0.15 + row * 0.021 - 0.007, -0.24],
  max: [0.058, 0.15 + row * 0.021 + 0.007, -0.226],
});

/* ------------------------------------------------------------------ */
/* Anakart                                                             */
/* ------------------------------------------------------------------ */

export const BOARD_ANCHOR = [-0.074, 0.285, -0.01];
export const BOARD_HIGHLIGHT = { min: [-0.092, 0.13, -0.15], max: [-0.064, 0.44, 0.13] };
export const BOARD_SCREW_POS = [
  [-0.0705, 0.4, -0.12],
  [-0.0705, 0.4, 0.09],
  [-0.0705, 0.4, -0.015],
  [-0.0705, 0.17, 0.09],
  [-0.0705, 0.17, -0.015],
  [-0.0705, 0.17, -0.12],
];

/* ------------------------------------------------------------------ */
/* CPU / soğutucu                                                      */
/* ------------------------------------------------------------------ */

export const CPU_ANCHOR = [-0.07, 0.334, -0.04];
export const CPU_LEVER_POS = [-0.06, 0.374, -0.092];
export const CPU_COVER_POS = [-0.062, 0.376, 0.014];
export const CPU_PASTE_POS = [-0.056, 0.341, -0.04];
export const CPU_HIGHLIGHT = { min: [-0.088, 0.3, -0.078], max: [-0.052, 0.378, -0.002] };

export const COOLER_ANCHOR = [-0.045, 0.334, -0.04];
export const COOLER_BRACKET_POS = [-0.028, 0.386, 0.022];
export const COOLER_SCREW_POS = [
  [-0.058, 0.371, -0.075],
  [-0.058, 0.371, -0.005],
  [-0.058, 0.297, -0.075],
  [-0.058, 0.297, -0.005],
];

export function isLiquidCooler(style) {
  return ['aio120', 'aio240', 'aio360', 'custom'].includes(style);
}

export function coolerFanCablePos(style) {
  if (isLiquidCooler(style)) return [-0.018, 0.354, -0.04];
  if (style === 'basic') return [0.012, 0.332, -0.004];
  return [0.048, 0.334, 0.0];
}

export function coolerHighlight(style) {
  if (isLiquidCooler(style)) return { min: [-0.09, 0.28, -0.095], max: [0.085, 0.482, 0.06] };
  if (style === 'basic') return { min: [-0.09, 0.29, -0.092], max: [0.04, 0.394, 0.012] };
  return { min: [-0.09, 0.245, -0.108], max: [0.06, 0.416, 0.028] };
}

/* ------------------------------------------------------------------ */
/* RAM                                                                 */
/* ------------------------------------------------------------------ */

export function ramSlotZ(slot) {
  return 0.058 + slot * 0.0135;
}

export function ramSlotAnchor(slot) {
  return [-0.058, 0.342, ramSlotZ(slot)];
}

export function ramKitAnchor(start, sticks) {
  return [-0.058, 0.342, ramSlotZ(start + (Math.max(1, sticks) - 1) / 2)];
}

export function ramLatchPos(slot) {
  return [-0.06, 0.404, ramSlotZ(slot)];
}

export function ramSlotHighlight(slot) {
  const z = ramSlotZ(slot);
  return { min: [-0.083, 0.272, z - 0.008], max: [-0.044, 0.414, z + 0.008] };
}

export function ramHighlight(start, sticks) {
  const n = Math.max(1, sticks);
  return {
    min: [-0.083, 0.272, ramSlotZ(start) - 0.008],
    max: [-0.038, 0.416, ramSlotZ(start + n - 1) + 0.008],
  };
}

/* ------------------------------------------------------------------ */
/* GPU                                                                 */
/* ------------------------------------------------------------------ */

/** Kurulacak GPU'nun (indeks n) kasadaki montaj noktası. */
export function gpuInstallAnchor(n) {
  const layout = computeGpuHeights(n + 1);
  const slot = layout[n] || layout[0];
  return [-0.03, slot.y, 0.032];
}

/** Toplam GPU sayısına göre her kartın geometrisi. */
export function gpuGeometry(index, total) {
  const layout = computeGpuHeights(Math.max(1, total));
  const slot = layout[Math.min(index, layout.length - 1)];
  const y = slot.y;
  const h = slot.h;
  return {
    y,
    h,
    latch: [-0.058, y - 0.03, 0.166],
    screws: [
      [-0.084, y + 0.022, -0.232],
      [-0.084, y - 0.022, -0.232],
    ],
    power: [-0.018, y + h / 2 + 0.006, 0.092],
    highlight: {
      min: [-0.062, y - h / 2 - 0.012, -0.108],
      max: [0.01, y + h / 2 + 0.014, 0.162],
    },
  };
}

/* ------------------------------------------------------------------ */
/* PSU                                                                 */
/* ------------------------------------------------------------------ */

export const PSU_ANCHOR = [-0.008, 0.1, 0.05];
export const PSU_HIGHLIGHT = { min: [-0.094, 0.042, -0.104], max: [0.08, 0.132, 0.196] };
export const PSU_SCREW_POS = [
  [0.082, 0.108, -0.072],
  [0.082, 0.108, 0.166],
  [0.082, 0.066, -0.072],
  [0.082, 0.066, 0.166],
];

/* ------------------------------------------------------------------ */
/* Depolama                                                            */
/* ------------------------------------------------------------------ */

export function storageAnchor(form, bay) {
  if (form === 'sata') {
    const z = SATA_BAY_Z[Math.min(Math.max(0, bay), SATA_BAY_Z.length - 1)];
    return [0.084, 0.087, z];
  }
  const slot = M2_SLOTS[Math.min(Math.max(0, bay), M2_SLOTS.length - 1)];
  return [-0.062, slot.y, (slot.startZ + slot.endZ) / 2];
}

export function m2Length(bay) {
  const slot = M2_SLOTS[Math.min(Math.max(0, bay), M2_SLOTS.length - 1)];
  return slot.endZ - slot.startZ;
}

export function m2ScrewPos(bay) {
  const slot = M2_SLOTS[Math.min(Math.max(0, bay), M2_SLOTS.length - 1)];
  return [-0.0645, slot.y + 0.005, slot.endZ + 0.004];
}

export function sataScrewPositions(bay) {
  const z = SATA_BAY_Z[Math.min(Math.max(0, bay), SATA_BAY_Z.length - 1)];
  return [
    [0.092, 0.11, z - 0.016],
    [0.092, 0.11, z + 0.016],
  ];
}

export function sataPorts(bay) {
  const z = SATA_BAY_Z[Math.min(Math.max(0, bay), SATA_BAY_Z.length - 1)];
  return {
    data: [0.094, 0.097, z],
    power: [0.094, 0.078, z],
  };
}

export function storageHighlight(form, bay) {
  if (form === 'sata') {
    const z = SATA_BAY_Z[Math.min(Math.max(0, bay), SATA_BAY_Z.length - 1)];
    return { min: [0.074, 0.05, z - 0.032], max: [0.096, 0.124, z + 0.032] };
  }
  const slot = M2_SLOTS[Math.min(Math.max(0, bay), M2_SLOTS.length - 1)];
  return {
    min: [-0.076, slot.y - 0.016, slot.startZ - 0.012],
    max: [-0.052, slot.y + 0.018, slot.endZ + 0.014],
  };
}

/* ------------------------------------------------------------------ */
/* Kasa fanları                                                        */
/* ------------------------------------------------------------------ */

export function fanSlotAnchor(index) {
  const i = Math.max(0, Math.min(5, index));
  if (i < 3) return [-0.008, 0.18 + i * 0.12, 0.2];
  if (i === 3) return [-0.005, 0.35, -0.232];
  return [-0.036, 0.452, i === 4 ? 0.075 : -0.065];
}

export function fanSlotLabel(index) {
  const i = Math.max(0, Math.min(5, index));
  if (i < 3) return `Ön fan yuvası ${i + 1}`;
  if (i === 3) return 'Arka egzoz fan yuvası';
  return `Üst fan yuvası ${i - 3}`;
}

export function fanScrewPositions(index) {
  const i = Math.max(0, Math.min(5, index));
  if (i < 3) {
    const y = 0.18 + i * 0.12;
    return [
      [-0.004, y + 0.038, 0.238],
      [-0.004, y + 0.038, 0.162],
      [-0.004, y - 0.038, 0.238],
      [-0.004, y - 0.038, 0.162],
    ];
  }
  if (i === 3) {
    const [cx, cy, cz] = [-0.005, 0.35, -0.231];
    return [
      [cx - 0.036, cy + 0.036, cz],
      [cx + 0.036, cy + 0.036, cz],
      [cx - 0.036, cy - 0.036, cz],
      [cx + 0.036, cy - 0.036, cz],
    ];
  }
  const cy = 0.452;
  const fz = i === 4 ? 0.075 : -0.065;
  const x = -0.034;
  return [
    [x, cy + 0.036, fz + 0.036],
    [x, cy + 0.036, fz - 0.036],
    [x, cy - 0.036, fz + 0.036],
    [x, cy - 0.036, fz - 0.036],
  ];
}

export function fanCablePos(index) {
  const a = fanSlotAnchor(index);
  return [a[0] + 0.012, a[1] - 0.036, a[2] + 0.012];
}

export function fanHighlight(index) {
  const a = fanSlotAnchor(index);
  return {
    min: [a[0] - 0.014, a[1] - 0.058, a[2] - 0.058],
    max: [a[0] + 0.022, a[1] + 0.058, a[2] + 0.058],
  };
}

/* ------------------------------------------------------------------ */
/* Hayalet parça görselleri                                            */
/* ------------------------------------------------------------------ */

export const ROTATION_SENSITIVE = new Set(['cpu', 'ram', 'fans']);
/** Sürükleme başladığında hayaletin dönüş adımı (0..3, 90°'lik adımlar). */
export const INITIAL_ROTATION_STEP = { cpu: 3, ram: 3, fans: 0 };
/** Doğru oturma için gereken dönüş adımı (cpu/ram dik ve çentik hizalı). Fanlar her yönde takılabilir. */
export const REQUIRED_ROTATION_STEP = { cpu: 0, ram: 0 };

/** Dönüş adımı bu yuva için doğru mu? (Fanlar: her zaman yerleşir, yön hava akışını değiştirir.) */
export function isRotationValid(slot, rotStep) {
  if (!ROTATION_SENSITIVE.has(slot) || slot === 'fans') return true;
  const step = ((Math.round(rotStep) % 4) + 4) % 4;
  return step === (REQUIRED_ROTATION_STEP[slot] ?? 0);
}

/** Fan rotoru düzgün hava akışı yönünde mi? (çift adımlar doğru, tek adımlar ters) */
export function fanAirflowOk(rotStep) {
  return ((Math.round(rotStep) % 2) + 2) % 2 === 0;
}

export function rotationError(slot) {
  if (slot === 'cpu') {
    return 'CPU yanlış yönde: altın köşe işareti anakart soketindeki işaretle aynı köşeye gelmeli. Sürüklerken R veya sağ tık ile 90° döndür.';
  }
  if (slot === 'ram') {
    return 'RAM ters takılmış: çentik anakart yuvasındaki çıkıntıya denk gelmiyor. Sürüklerken R veya sağ tık ile 90° döndür.';
  }
  return 'Parça bu yönde takılamaz; R veya sağ tık ile döndür.';
}

/**
 * @param {object} part Katalog parçası
 * @param {{form?:string, bay?:number}} ctx
 * @returns {{size:[number,number,number], color:string, notch?:[number,number,number]|null}}
 */
export function ghostSpec(part, ctx = {}) {
  switch (part.slot) {
    case 'motherboard':
      return { size: [0.014, 0.3, 0.27], color: '#22c55e' };
    case 'cpu':
      return { size: [0.02, 0.055, 0.055], color: '#cbd5e1', notch: [0.011, 0.019, 0.019] };
    case 'cooler': {
      const liquid = isLiquidCooler(part.style);
      return {
        size: liquid ? [0.055, 0.075, 0.075] : [0.075, 0.15, 0.11],
        color: liquid ? '#38bdf8' : part.color || '#94a3b8',
      };
    }
    case 'ram': {
      const sticks = Math.max(1, part.sticks || 1);
      return {
        size: [0.038, 0.118, 0.011 * sticks + 0.004],
        color: part.color || '#60a5fa',
        notch: [0.02, 0.045, 0.008 * sticks + 0.004],
      };
    }
    case 'gpu': {
      const len = Math.max(0.242, Math.min(0.345, (part.length || 260) / 1000));
      return { size: [0.05, 0.058, len], color: part.color || '#84cc16' };
    }
    case 'psu':
      return { size: [0.15, 0.07, 0.14], color: part.color || '#f59e0b' };
    case 'storage': {
      const form = ctx.form || (part.form === 'sata' ? 'sata' : 'm2');
      if (form === 'sata') return { size: [0.012, 0.062, 0.054], color: part.color || '#f59e0b' };
      return { size: [0.008, 0.024, ctx.m2Length || 0.07], color: part.color || '#38bdf8' };
    }
    case 'fans':
      return { size: [0.03, 0.1, 0.1], color: part.rgb ? '#22d3ee' : '#94a3b8' };
    default:
      return { size: [0.05, 0.05, 0.05], color: part.color || '#7dd3fc' };
  }
}

/* ------------------------------------------------------------------ */
/* Montaj çekmecesi grupları                                           */
/* ------------------------------------------------------------------ */

export const TRAY_SLOT_ORDER = ['gpu', 'cpu', 'cooler', 'ram', 'storage', 'motherboard', 'psu', 'fans'];

export const SLOT_TRAY_LABEL = {
  gpu: 'Ekran Kartı',
  cpu: 'İşlemci',
  cooler: 'Soğutucu',
  ram: 'RAM',
  storage: 'Depolama',
  motherboard: 'Anakart',
  psu: 'Güç Kaynağı',
  fans: 'Kasa Fanı',
};

export const SLOT_NEEDS_COVER_OPEN = new Set(TRAY_SLOT_ORDER);
