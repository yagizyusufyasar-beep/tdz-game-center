// Aevum - Kabus's learned settings (owner 2026-12-17: "Kabus hile yapmaz, her maçta insanlardan öğrendiği tekniklerle
// kendini geliştirir"). Kabus (the Nightmare AI) plays by the same rules and economy as a human. What it learns lives
// here: tools/kabus-train.mjs rewrites this file at night after playing hundreds of matches against the Hard AI and
// against the styles of real players taken from matches against Kabus (tools/read-kabus.mjs, src/kabuswatch.js).
// It ships with a release, so every player in a match runs the very same Kabus (the simulation stays in lockstep).
// Do not edit by hand: the trainer keeps the history and only adopts settings that won more on fresh seeds.

export const KABUS_BRAIN = {
  version: 4,
  trainedAt: "2026-12-18",
  games: 1348,
  styles: 2,
  notes: [
    {
      v: 4,
      tr: "Ordu payını 1.05 yerine 1.6 yaptı, saldırı arasını 140 sn yerine 160 sn yaptı, köylü sayısını 1.4 yerine 1.45 yaptı",
      en: "Its army share: 1.05 to 1.6, the time between attacks: 140 to 160 s, its villager count: 1.4 to 1.45"
    },
    {
      v: 3,
      tr: "Köylü sayısını 1.1 yerine 1.4 yaptı, şehir merkezi sayısını 1 yerine 2 yaptı, yeni merkez için gereken köylüyü 12 yerine 6 yaptı, ikinci merkezden önceki köylüyü 18 yerine 12 yaptı, yayılma mesafesini 30 yerine 60 yaptı, merkez için ayırdığı taşı 200 yerine 0 yaptı, ek kamp sayısını 0 yerine 4 yaptı, üretim binası sayısını 1 yerine 1.5 yaptı, aynı anda kurduğu bina sayısını 4 yerine 8 yaptı",
      en: "Its villager count: 1.1 to 1.4, its town center count: 1 to 2, villagers per new town center: 12 to 6, villagers before a second town center: 18 to 12, how far it expands: 30 to 60, stone kept back from a town center: 200 to 0, extra camps: 0 to 4, its production buildings: 1 to 1.5, buildings going up at once: 4 to 8"
    },
    {
      v: 2,
      tr: "Köylü sayısını yüzde 10 artırdı, kule hattını yarıya indirip parayı orduya verdi, ilk baskını 7 yerine 5. dakikada yapıyor, saldırılara 20 yerine 28 askerle gidiyor ve ancak rakipten yüzde 50 güçlüyken saldırıyor",
      en: "Ten percent more villagers, half the tower line with the savings going to the army, first raid at minute 5 instead of 7, attacks with 28 soldiers instead of 20, and attacks only when 50 percent stronger than the enemy"
    }
  ],
  genes: {
    raidFrom: 5,
    pushBase: 28,
    pushGap: 160,
    edgeK: 1.5,
    towerLineK: 0.5,
    armyK: 1.6,
    villK: 1.45,
    tcK: 2,
    tcPer: 6,
    tc2Vill: 12,
    tcFar: 60,
    tcStone: 0,
    campX: 4,
    prodK: 1.5,
    builds: 8
  }
};

// gene -> how it changes the Nightmare table; ranges are what the trainer may try
export const KABUS_GENES = {
  raidFrom: { min: 5, max: 14, step: 1 },        // minute of the first raid
  pushFrom: { min: 8, max: 20, step: 1 },        // minute pushes may start
  firstPush: { min: 10, max: 30, step: 2 },      // size of the first push
  pushBase: { min: 12, max: 40, step: 2 },       // size of a later push
  pushGrow: { min: 2, max: 10, step: 1 },        // each push grows by this
  pushGap: { min: 60, max: 240, step: 20 },      // seconds between pushes
  edgeK: { min: 1.1, max: 2.0, step: 0.1 },      // how much stronger it must be to push
  gunPer: { min: 2, max: 5, step: 1 },           // one cannon per this many enemy towers
  gunMax: { min: 4, max: 14, step: 1 },          // cannons at most
  lineR: { min: 11, max: 20, step: 1 },          // tower line distance from the town center
  towerLineK: { min: 0.5, max: 1.5, step: 0.25 }, // (owner 2026-12-18: never no defence, so never below half)  // tower line length (x the base table)
  armyK: { min: 0.8, max: 2.4, step: 0.1 },     // army share of the population (x the base table)
  villK: { min: 0.85, max: 2, step: 0.05 },    // villager targets (x the base table)
  // greed / expansion (owner 2026-12-18: "aç gözlü, yayılacak, tüm madenlere konacak")
  tcK: { min: 1, max: 3, step: 0.25 },           // town centers per age (x the base table; Nemesis has no cap: tcNoCap)
  tcPer: { min: 4, max: 14, step: 2 },           // one more town center per this many villagers
  tc2Vill: { min: 10, max: 18, step: 2 },        // villagers before the second town center
  tcFar: { min: 30, max: 90, step: 10 },         // how far from home the next town center may go (tiles)
  tcStone: { min: 0, max: 200, step: 50 },       // stone it keeps after paying for a town center
  campX: { min: 0, max: 8, step: 1 },            // extra lumber / mine camps
  prodK: { min: 0.8, max: 3, step: 0.1 },        // production buildings (x the base table; more while money floats: prodNoCap)
  builds: { min: 4, max: 12, step: 1 },          // buildings it may have going up at once
  greedSafe: { min: 0, max: 2, step: 0.25 },     // 0 = greedy always; else expands only while its army is this x the enemy's seen
};

// the Nightmare table with the learned genes on top (a new object; the base table is not changed)
export function applyKabusBrain(base, genes = KABUS_BRAIN.genes) {
  const d = { ...base, tcNoCap: true, prodNoCap: true };
  if (!genes) return d;
  for (const k of ['raidFrom', 'pushFrom', 'firstPush', 'pushBase', 'pushGrow', 'pushGap', 'edgeK', 'gunPer', 'gunMax', 'lineR', 'tcK', 'tcPer', 'tc2Vill', 'tcFar', 'tcStone', 'campX', 'builds', 'greedSafe']) if (genes[k] != null) d[k] = genes[k];
  if (genes.prodK != null && base.prod) { d.prod = base.prod.map(x => Math.round(x * genes.prodK)); if (base.prodMax) d.prodMax = base.prodMax.map(x => Math.round(x * genes.prodK)); }
  if (genes.towerLineK != null && base.towerLine) d.towerLine = base.towerLine.map(x => Math.round(x * genes.towerLineK));
  if (genes.armyK != null && base.army) d.army = base.army.map(x => Math.min(1.2, Math.round(x * genes.armyK * 100) / 100));
  if (genes.villK != null && base.vill) d.vill = base.vill.map(x => Math.round(x * genes.villK));
  return d;
}
