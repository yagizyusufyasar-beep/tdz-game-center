// Aevum - Dalgalar: the twenty waves (designed with Astra, 2026-12-18; the player starts with one villager, so the
// first waves are small and come late). Each wave: a name, the age its troops belong to (tier), companies (a lane:
// N / E / W, the units, a delay in seconds after the wave arrives) and, on every fifth, a named commander.
// Lanes open over the run: waves 1-5 only the north road, 6-10 north and east, 11-20 all three.

export const WAVE_COUNT = 20;
export const FIRST_WAVE = 300;                       // the first wave arrives at 5:00 (the town starts from nothing)
export const AFTER_CLEAR = 45;                       // and never sooner than this after the last one fell
export const gapBefore = (n) => n <= 5 ? 150 : n <= 10 ? 130 : n <= 15 ? 120 : 110;   // start to start
export const tierOf = (n) => n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4;
export const DRAFTS = { 1: 'c', 3: 'c', 5: 'g', 7: 'c', 9: 'c', 10: 'g', 12: 'c', 14: 'c', 15: 'g', 17: 'c', 19: 'c' };   // a War Council after these
export const LANE_NAME = { N: 'Kuzey Yolu', E: 'Irmak Geçidi', W: 'Kara Geçit' };

const c = (lane, units, delay = 0) => ({ lane, units, delay });
export const WAVES = [
  null,
  { name: 'Öncüler', co: [c('N', { spearman: 3 })] },
  { name: 'Ok Yağmuru', co: [c('N', { spearman: 3 }), c('N', { archer: 3 }, 4)] },
  { name: 'Toz Atlıları', co: [c('N', { lightcav: 4 }), c('N', { spearman: 4 }, 8)] },
  { name: 'Sel', co: [c('N', { spearman: 8 }), c('N', { spearman: 6, archer: 2 }, 12)] },
  { name: 'Kapı Kıran', co: [c('N', { swordsman: 7 }), c('N', { archer: 5 }, 5)],
    boss: { name: 'Kara Balta', type: 'swordsman', hp: 600, lane: 'N', on: [{ hp: 0.5, lane: 'N', units: { lightcav: 5 } }] } },
  { name: 'Unutulmuş Geçit', co: [c('E', { swordsman: 8 }), c('E', { crossbow: 5 }, 5)] },
  { name: 'İkiz Kılıç', co: [c('N', { heavyinf: 6, archer: 4 }), c('E', { heavyinf: 5, archer: 3 })] },
  { name: 'Kereste ve Demir', co: [c('N', { swordsman: 10 }), c('N', { crossbow: 6 }, 5), c('N', { ram: 2 }, 3)] },
  { name: 'Demir Toynak', co: [c('E', { knight: 10 }), c('N', { crossbow: 7 }, 6), c('N', { spearman: 6 }, 6)] },
  { name: 'Kuşatma Ustası', co: [c('N', { heavyinf: 11 }), c('N', { crossbow: 7 }, 5), c('N', { ram: 2 }, 3), c('E', { heavyinf: 6 })],
    boss: { name: 'Demir Usta', type: 'heavyinf', hp: 1425, lane: 'N', on: [{ t: 35, lane: 'N', units: { ram: 2 } }] } },
  { name: 'Kara Geçit', co: [c('W', { knight: 10 }), c('W', { longbow: 8 }, 6)] },
  { name: 'Barut Dumanı', co: [c('E', { heavyinf: 8 }), c('E', { musketeer: 12 }, 5), c('N', { heavyinf: 6 })] },
  { name: 'Uzun Namlular', co: [c('W', { heavyinf: 11 }), c('W', { longbow: 9 }, 5), c('W', { cannon: 3 }, 8)] },
  { name: 'Üç Ateş', co: [c('N', { swordsman: 12 }), c('E', { musketeer: 11 }), c('W', { knight: 11 })] },
  { name: 'Kızıl Mareşal', co: [c('W', { cuirassier: 12 }), c('W', { musketeer: 10 }, 5), c('W', { cannon: 2 }, 8), c('E', { musketeer: 7 })],
    boss: { name: 'Kızıl Mareşal', type: 'cuirassier', hp: 2175, lane: 'W', on: [{ hp: 0.6, lane: 'weak', units: { knight: 12 } }] } },
  { name: 'Yeni Ordu', co: [c('N', { bayonet: 12 }), c('N', { rifleman: 10 }, 5), c('E', { bayonet: 8, rifleman: 6 })] },
  { name: 'Karanlıktaki Gözler', co: [c('W', { guardsman: 14 }), c('W', { sharpshooter: 10 }, 6), c('N', { cuirassier: 10 })] },
  { name: 'Yer Sarsan', co: [c('N', { guardsman: 14 }), c('N', { artillery: 2 }, 8), c('W', { rifleman: 12 }), c('W', { artillery: 2 }, 8)] },
  { name: 'Son Akın', co: [c('N', { bayonet: 16 }), c('E', { rifleman: 16 }, 10), c('W', { cuirassier: 12 }, 20)] },
  { name: 'Kara İmparator', co: [c('N', { guardsman: 14 }), c('N', { rifleman: 8 }, 5), c('N', { artillery: 2 }, 8), c('E', { rifleman: 10 }), c('E', { cuirassier: 8 }),
    c('W', { guardsman: 10 }), c('W', { cuirassier: 8 }), c('W', { artillery: 2 }, 8)],
    boss: { name: 'Kara İmparator', type: 'guardsman', hp: 4200, lane: 'N', on: [{ hp: 0.7, lane: 'N', units: { artillery: 2 } }, { hp: 0.35, lane: 'weak', units: { cuirassier: 12 } }] } },
];
