// Aevum - Dalgalar: the War Council's cards (designed with Astra, 2026-12-18). After some waves the player picks one
// of three. A card with fx is permanent: its effects merge into the player's modifiers after the techs (game.js
// _mods, same keys and additive rules as TECHS[].fx). A card with `once` acts a single time when picked.
// Rarity: c common, r rare, g gold (gold cards are offered after a commander falls).

export const BOONS = {
  // ---- common ----
  odun: { r: 'c', name: 'Oduncular Loncası', desc: 'Odun toplama %25 hızlı', ico: 'r-wood', fx: { gather: { wood: 0.25 } } },
  tas: { r: 'c', name: 'Taşçılar Loncası', desc: 'Taş toplama %25 hızlı', ico: 'r-stone', fx: { gather: { stone: 0.25 } } },
  darp: { r: 'c', name: 'Kraliyet Darphanesi', desc: 'Altın toplama %25 hızlı', ico: 'r-gold', fx: { gather: { gold: 0.25 } } },
  hasat: { r: 'c', name: 'Bereketli Hasat', desc: 'Tarlalar %30 fazla ürün verir', ico: 'r-food', fx: { farm: 0.3 } },
  sepet: { r: 'c', name: 'Ağır Sepetler', desc: 'Köylüler 5 kaynak fazla taşır', ico: 'u-villager', fx: { carry: 5 } },
  yuruyus: { r: 'c', name: 'Zorlu Yürüyüş', desc: 'Piyadeler %15 hızlı yürür', ico: 'u-swordsman', fx: { speed: { infantry: 0.15 } } },
  kapi: { r: 'c', name: 'Sağlam Kapılar', desc: 'Sur ve kapılar %30 dayanıklı', ico: 'b-wall', fx: { wallhp: 0.3 } },
  celik: { r: 'c', name: 'Bilenmiş Çelik', desc: 'Piyadelere +2 saldırı', ico: 'u-swordsman', fx: { atk: { infantry: 2 } } },
  okcu: { r: 'c', name: 'Okçu Ustaları', desc: 'Menzilli birimlere +2 saldırı', ico: 'u-archer', fx: { atk: { ranged: 2 } } },
  erzak: { r: 'c', name: 'Acil Erzak', desc: '250 yiyecek ve 300 odun', ico: 'r-food', once: { res: { food: 250, wood: 300 } }, again: true },
  kervan: { r: 'c', name: 'Taş Kervanı', desc: '350 taş', ico: 'r-stone', once: { res: { stone: 350 } }, again: true },
  sifa: { r: 'c', name: 'Sahra Hastanesi', desc: 'Tüm birimlerin canı %30 dolar', ico: 'u-healer', once: { heal: 0.3 }, again: true },
  gocmen: { r: 'c', name: 'Göçmen Köylüler', desc: '3 köylü Şehir Merkezine katılır', ico: 'u-villager', once: { units: { villager: 3 } }, again: true },
  // ---- rare ----
  duvarci: { r: 'r', name: 'Usta Duvarcılar', desc: 'Tüm binalar %20 dayanıklı', ico: 'b-house', fx: { bhp: 0.2 } },
  mazgal: { r: 'r', name: 'Mazgallar', desc: 'Kuleler, kaleler ve Şehir Merkezi +4 saldırı', ico: 'b-tower', fx: { towerAtk: 4 } },
  muhafiz: { r: 'r', name: 'Kıdemli Muhafızlar', desc: 'Piyadelerin canı %25 fazla', ico: 'u-heavyinf', fx: { hp: { infantry: 0.25 } } },
  ahir: { r: 'r', name: 'Kraliyet Ahırları', desc: 'Atlıların canı %20 fazla, %10 hızlı', ico: 'u-knight', fx: { hp: { cavalry: 0.2 }, speed: { cavalry: 0.1 } } },
  seferber: { r: 'r', name: 'Seferberlik', desc: 'Asker eğitimi %25 hızlı', ico: 'b-barracks', fx: { train: 0.25 } },
  yedek: { r: 'r', name: 'Atlı Yedek', desc: '5 hafif süvari katılır', ico: 'u-lightcav', once: { units: { lightcav: 5 } }, again: true },
  muhendis: { r: 'r', name: 'Usta Mühendisler', desc: 'Kuşatma silahları %25 güçlü', ico: 'u-catapult', fx: { atkMul: { siege: 0.25 } } },
  hekim: { r: 'r', name: 'Kutsal Şifa', desc: 'Şifacılar ve tapınak %50 fazla iyileştirir', ico: 'u-healer', fx: { heal: 0.5 } },
  goc: { r: 'r', name: 'Büyük Göç', desc: '6 köylü Şehir Merkezine katılır', ico: 'u-villager', once: { units: { villager: 6 } }, again: true },
  // ---- gold ----
  hisar: { r: 'g', name: 'Hisar', desc: 'Binalar %25, sur ve kapılar ayrıca %35 dayanıklı', ico: 'b-castle', fx: { bhp: 0.25, wallhp: 0.35 } },
  cephane: { r: 'g', name: 'İmparatorluk Cephaneliği', desc: 'Menzilli birimler ve kuşatma %30 güçlü', ico: 'u-cannon', fx: { atkMul: { ranged: 0.3, siege: 0.3 } } },
  lejyon: { r: 'g', name: 'Demir Lejyon', desc: 'Piyadelere +3 zırh ve %20 can', ico: 'u-guardsman', fx: { armor: { infantry: 3 }, hp: { infantry: 0.2 } } },
  ordu: { r: 'g', name: 'Altın Ordu', desc: 'Atlılar %30 güçlü, 4 şövalye katılır', ico: 'u-knight', fx: { atkMul: { cavalry: 0.3 } }, once: { units: { knight: 4 } } },
  dokum: { r: 'g', name: 'Kralın Dökümhanesi', desc: '600 taş, 500 altın; kuleler +5 saldırı', ico: 'b-tower', fx: { towerAtk: 5 }, once: { res: { stone: 600, gold: 500 } } },
  ganimet: { r: 'g', name: 'Savaş Ganimeti', desc: 'Öldürülen her istilacı 5 altın, komutanlar 150 altın getirir', ico: 'r-gold', fx: {}, spoils: true },
  koy: { r: 'g', name: 'Kalabalık Köy', desc: '10 köylü katılır, köylülerin canı %30 fazla', ico: 'u-villager', fx: { vhp: 0.3 }, once: { units: { villager: 10 } } },
};

// merge the player's picked cards into a modifier object made by game.js _mods (same rules as tech fx)
export function boonMods(m, p) {
  if (!p.boons || !p.boons.length) return;
  for (const id of p.boons) {
    const fx = BOONS[id] && BOONS[id].fx; if (!fx) continue;
    for (const k in fx) {
      const v = fx[k];
      if (typeof v === 'number') m[k] = (m[k] || 0) + v;
      else for (const c in v) (m[k] || (m[k] = {}))[c] = (m[k][c] || (k === 'gather' ? 1 : 0)) + v[c];
    }
  }
}

// three different cards for a draft: deterministic from the seed and the draft's number; a gold draft offers three
// gold cards, an ordinary one two common and one rare. Permanent cards already taken are not offered again.
export function drawOffer(seed, k, kind, taken) {
  let s = ((seed | 0) ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0 || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const pool = (r) => Object.keys(BOONS).filter((id) => BOONS[id].r === r && (BOONS[id].again || !taken.includes(id)));
  const want = kind === 'g' ? ['g', 'g', 'g'] : ['c', 'c', 'r'];
  const out = [];
  for (const r of want) {
    const ids = pool(r).filter((id) => !out.includes(id));
    if (ids.length) out.push(ids[Math.floor(rnd() * ids.length)]);
  }
  return out;
}
