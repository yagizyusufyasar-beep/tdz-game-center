/* ÇELİK UFUK — araç, sınıf ve denge verileri */
(function () {
  'use strict';

  const CATEGORIES = {
    ships: {
      key: 'ships', type: 'ship', label: 'DENİZ', short: 'GEMİ', icon: '⚓',
      title: 'DENİZ KUVVETLERİ', mode: 'naval',
      desc: 'Zırhlılar, kruvazörler ve muhriplerle kıyı hattını ve A-B-C deniz bölgelerini ele geçir.',
      unit: 'kn', speedDiv: 10
    },
    tanks: {
      key: 'tanks', type: 'tank', label: 'KARA', short: 'TANK', icon: '▰',
      title: 'ZIRHLI BİRLİKLER', mode: 'ground',
      desc: 'Şehir ve köyleri tanklarınla savun. Mesafe, zırh ve manevra her şeyi belirler.',
      unit: 'km/s', speedDiv: 4
    },
    planes: {
      key: 'planes', type: 'plane', label: 'UÇAK', short: 'UÇAK', icon: '✈',
      title: 'HAVA KUVVETLERİ', mode: 'air',
      desc: 'Avcı ve taarruz uçaklarıyla gökyüzünden baskın yap; bölgeleri havadan kontrol et.',
      unit: 'kt', speedDiv: 12
    },
    helis: {
      key: 'helis', type: 'heli', label: 'HELİKOPTER', short: 'HELİ', icon: '⬢',
      title: 'TAARRUZ HELİKOPTERLERİ', mode: 'air',
      desc: 'Alçak irtifa, yüksek ateş gücü. Helikopterlerle cephenin üzerinde dolaş ve vur.',
      unit: 'kt', speedDiv: 12
    },
    mixed: {
      key: 'mixed', type: 'mixed', label: 'KARMA', short: 'KARMA', icon: '⚔',
      title: 'KARMA HAREKÂT', mode: 'mixed',
      desc: 'Tankla kıyıya ilerle, iskeleden gemiye bin ve nehri geç. Kara ve deniz gücünü aynı savaşta kullan.',
      unit: 'kn', speedDiv: 10
    },
    infantry: {
      key: 'infantry', type: 'infantry', label: 'PİYADE', short: 'PİYADE', icon: '★',
      title: 'PİYADE BİRLİKLERİ', mode: 'ground',
      desc: 'Askeri üsten çıkan piyade timleriyle şehirleri sokak sokak ele geçir. Kalabalık, hızlı ve gözü kara.',
      unit: 'km/s', speedDiv: 4
    }
  };

  const SKINS = {
    ships: [
      { id: 'std', name: 'Standart', hull: '#59666f', deck: '#39444d', turret: '#4a5660', accent: '#d8b26a', stripe: '#c8d3dc', style: 'steel', price: 0 },
      { id: 'ocean', name: 'Okyanus', hull: '#3c5b70', deck: '#284353', turret: '#345266', accent: '#79d3e8', stripe: '#bfe9f5', style: 'steel', price: 5000 },
      { id: 'night', name: 'Gece', hull: '#2c3339', deck: '#1a2127', turret: '#252c33', accent: '#e0a94b', stripe: '#8d99a3', style: 'night', price: 12000 },
      { id: 'flame', name: 'Alev', hull: '#3a2526', deck: '#241719', turret: '#312021', accent: '#ff7a3d', stripe: '#e0a27a', style: 'flame', price: 20000 },
      { id: 'candy', name: 'Şeker Gemi', hull: '#f2a6c2', deck: '#ffe4ef', turret: '#f7c9db', accent: '#7fe0c3', stripe: '#fff4f8', style: 'candy', price: 25000 }
    ],
    tanks: [
      { id: 'std', name: 'Standart', hull: '#5c6642', deck: '#475032', turret: '#525c3a', accent: '#d8b26a', stripe: '#c9d3b0', style: 'steel', price: 0 },
      { id: 'desert', name: 'Çöl', hull: '#a08a5c', deck: '#85724a', turret: '#93805a', accent: '#e8d29a', stripe: '#e8dcb8', style: 'desert', price: 6000 },
      { id: 'winter', name: 'Kış', hull: '#a9b5b8', deck: '#8e9ca0', turret: '#9da9ae', accent: '#57a7d8', stripe: '#e8f2f5', style: 'winter', price: 12000 },
      { id: 'candy', name: 'Şeker Tank', hull: '#f2a6c2', deck: '#ffe4ef', turret: '#f7c9db', accent: '#7fe0c3', stripe: '#fff4f8', style: 'candy', price: 22000 },
      { id: 'forest', name: 'Orman Kamaflaj', hull: '#4b6040', deck: '#394a32', turret: '#435638', accent: '#c9d07a', stripe: '#c8d6bb', style: 'forest', price: 15000 }
    ],
    planes: [
      { id: 'std', name: 'Filo', hull: '#677b8c', deck: '#4a5a69', turret: '#586b7b', accent: '#e2b45e', stripe: '#dfe8ee', style: 'steel', price: 0 },
      { id: 'forest', name: 'Orman', hull: '#4b6040', deck: '#394a32', turret: '#435638', accent: '#c9d07a', stripe: '#c8d6bb', style: 'forest', price: 8000 },
      { id: 'night', name: 'Gece', hull: '#303842', deck: '#222930', turret: '#2a323a', accent: '#ff7657', stripe: '#97a4b0', style: 'night', price: 16000 },
      { id: 'sunset', name: 'Gün Batımı', hull: '#6b4a77', deck: '#4a3158', turret: '#5b4169', accent: '#ffb36b', stripe: '#ffd9b0', style: 'sunset', price: 20000 },
      { id: 'candy', name: 'Şeker Uçak', hull: '#f2a6c2', deck: '#ffe4ef', turret: '#f7c9db', accent: '#7fe0c3', stripe: '#fff4f8', style: 'candy', price: 25000 },
      { id: 'shark', name: 'Köpek Balığı', hull: '#4a5568', deck: '#343d4a', turret: '#414b58', accent: '#ff6b6b', stripe: '#c0c8d0', style: 'shark', price: 20000 }
    ],
    helis: [
      { id: 'std', name: 'Filo', hull: '#55624d', deck: '#414b3b', turret: '#4a563f', accent: '#d8b26a', stripe: '#c9d2c2', style: 'steel', price: 0 },
      { id: 'desert', name: 'Çöl', hull: '#9a8458', deck: '#7e6b45', turret: '#8d7a50', accent: '#e5c98c', stripe: '#e6d7b3', style: 'desert', price: 8000 },
      { id: 'arctic', name: 'Arktik', hull: '#aeb9bd', deck: '#93a0a5', turret: '#a3afb4', accent: '#58a8d8', stripe: '#e6f1f5', style: 'winter', price: 16000 },
      { id: 'candy', name: 'Şeker Helikopter', hull: '#f0a8c0', deck: '#ffdbe8', turret: '#f6c7d8', accent: '#7be0c0', stripe: '#fff0f6', style: 'candy', price: 22000 },
      { id: 'tiger', name: 'Kaplan', hull: '#c97b2d', deck: '#a05f2a', turret: '#b86a2d', accent: '#ffd93d', stripe: '#f5e6c0', style: 'tiger', price: 20000 }
    ],
    mixed: [
      { id: 'std', name: 'Sefer', hull: '#5c6642', deck: '#475032', turret: '#525c3a', accent: '#d8b26a', stripe: '#c9d3b0', style: 'steel', price: 0 },
      { id: 'river', name: 'Nehir', hull: '#4d6258', deck: '#39493f', turret: '#43574c', accent: '#7fd3c0', stripe: '#c4ded6', style: 'steel', price: 5000 },
      { id: 'night', name: 'Gece', hull: '#343c3a', deck: '#252c2b', turret: '#2e3533', accent: '#e0a94b', stripe: '#9aa8a4', style: 'night', price: 12000 },
      { id: 'candy', name: 'Şeker', hull: '#f2a6c2', deck: '#ffe4ef', turret: '#f7c9db', accent: '#7fe0c3', stripe: '#fff4f8', style: 'candy', price: 25000 }
    ],
    infantry: [
      { id: 'std', name: 'Standart', hull: '#4a5240', deck: '#3a4032', turret: '#424a38', accent: '#d8b26a', stripe: '#c8d3b0', style: 'steel', price: 0 },
      { id: 'desert', name: 'Çöl', hull: '#8a7a52', deck: '#6e6040', turret: '#7d6f4c', accent: '#e8d29a', stripe: '#e8dcb8', style: 'desert', price: 4000 },
      { id: 'urban', name: 'Şehir', hull: '#585e66', deck: '#434950', turret: '#50565e', accent: '#e0a94b', stripe: '#c8d0d8', style: 'steel', price: 6000 },
      { id: 'night', name: 'Gece', hull: '#2f3733', deck: '#212827', turret: '#2a302e', accent: '#e0a94b', stripe: '#93a09b', style: 'night', price: 8000 }
    ]
  };

  function gun(name, damage, reload, range, speed, count, spread, color) {
    return { name, kind: 'gun', damage, reload, range, speed, count, spread, radius: 4, color: color || '#ffd27a', barrelSize: 1 };
  }
  function torp(name, damage, reload, range, speed, count, spread) {
    return { name, kind: 'torpedo', damage, reload, range, speed, count, spread: spread || 0.05, radius: 7, color: '#d7f4ff' };
  }
  function rockets(name, damage, reload, range, speed, count, spread) {
    return { name, kind: 'rocket', damage, reload, range, speed, count, spread: spread || 0.07, radius: 5, color: '#ffb35c' };
  }
  function bombs(name, damage, reload, range, speed, count, spread) {
    return { name, kind: 'bomb', damage, reload, range, speed, count, spread: spread || 0.09, radius: 7, color: '#ffcf7a' };
  }
  function mg(name, damage, reload, range, speed, count, spread) {
    return { name, kind: 'mg', damage, reload, range, speed, count, spread: spread || 0.02, radius: 2.5, color: '#ffe9a8', barrelSize: 0.4 };
  }
  function auto(name, damage, reload, range, speed) {
    return { name, kind: 'auto', damage, reload, range, speed, count: 1, spread: 0.035, radius: 2.5, color: '#ffdd8f' };
  }

  const VEHICLES = {
    ships: [
      {
        id: 'ship_kartal', category: 'ships', type: 'ship', tier: 1, price: 0,
        name: 'KARTAL', model: 'Kartal Sınıfı Hücumbot', role: 'HÜCUMBOT',
        desc: 'Filonun çevik öncüsü. Düşük zırhına karşın yüksek manevrası ve hızlı top atışıyla erken baskınlar için biçilmiş kaftan. Yeni komutanların ilk gemisi.',
        tags: ['Acemi dostu', 'Çevik', 'Hızlı ateş'],
        hp: 1600, speed: 235, turn: 0.98, armor: 0.06, length: 96, beam: 18, hitRadius: 26,
        turretSpeed: 2.2, detect: 1600, barrels: 1, modelVariant: 'corvette',
        weapons: {
          primary: gun('2 × 76 mm', 95, 2.1, 980, 920, 2, 0.03),
          secondary: null, auto: null
        }
      },
      {
        id: 'ship_firtina', category: 'ships', type: 'ship', tier: 2, price: 14000,
        name: 'FIRTINA', model: 'Fırtına Sınıfı Muhrip', role: 'MUHRİP',
        desc: 'Uzun menzilli torpido salvoları ve hızlı toplarıyla büyük hedefleri avlar. Su üstünde kalmak için sürekli hareket etmelisin.',
        tags: ['Torpido', 'Hız', 'Pusu'],
        hp: 2500, speed: 285, turn: 1.12, armor: 0.09, length: 126, beam: 21, hitRadius: 32,
        turretSpeed: 2.04, detect: 1700, barrels: 1, modelVariant: 'destroyer',
        weapons: {
          primary: gun('3 × 127 mm', 125, 2.9, 1180, 950, 3, 0.028),
          secondary: torp('2 × 3 Torpido', 760, 17, 780, 240, 3, 0.07),
          auto: null
        }
      },
      {
        id: 'ship_yildirim', category: 'ships', type: 'ship', tier: 3, price: 34000,
        name: 'YILDIRIM', model: 'Yıldırım Sınıfı Hafif Kruvazör', role: 'KRUVAZÖR',
        desc: 'Filonun belkemiği. Dengeli zırh, güçlü ana batarya ve torpido tehdidiyle hem baskın hem destek görevi yapar. B bölgesinin gerçek sahibi.',
        tags: ['Dengeli', 'Destek', 'Torpido'],
        hp: 3900, speed: 245, turn: 0.94, armor: 0.15, length: 168, beam: 28, hitRadius: 44,
        turretSpeed: 1.85, detect: 1850, barrels: 2, modelVariant: 'light_cruiser',
        weapons: {
          primary: gun('4 × 2 × 152 mm', 160, 4.2, 1330, 1050, 4, 0.024),
          secondary: torp('2 × 3 Torpido', 840, 20, 820, 245, 3, 0.065),
          auto: auto('Uçaksavar / Yardımcı', 18, 1.8, 520, 620)
        }
      },
      {
        id: 'ship_zafer', category: 'ships', type: 'ship', tier: 4, price: 70000,
        name: 'ZAFER', model: 'Zafer Sınıfı Zırhlı', role: 'ZIRHLI',
        desc: 'Yüzen bir kale. Ağır ana bataryası tek salvoda düşmanı paramparça edebilir; ancak dönüşü yavaştır. Konumlanmayı bilen komutanın elinde kusursuzdur.',
        tags: ['Ağır zırh', 'Tek salvo', 'Yavaş'],
        hp: 6400, speed: 195, turn: 0.68, armor: 0.25, length: 218, beam: 38, hitRadius: 62,
        turretSpeed: 1.35, detect: 2100, barrels: 3, modelVariant: 'battleship',
        weapons: {
          primary: gun('3 × 3 × 356 mm', 430, 10, 1580, 1200, 3, 0.018),
          secondary: null,
          auto: auto('152 mm Yardımcı Batarya', 38, 1.25, 680, 940)
        }
      },
      {
        id: 'ship_efsane', category: 'ships', type: 'ship', tier: 5, price: 120000,
        name: 'EFSANE', model: 'Efsane Sınıfı Süper Zırhlı', role: 'SÜPER ZIRHLI',
        desc: 'Donanmanın amiral gemisi. 406 mm’lik topları ve kalın zırh kuşağıyla denizde adeta bir deprem yaratır. Limana dönüşü ise uzun bir tören gibidir.',
        tags: ['Amiral gemisi', '406 mm', 'Efsane'],
        hp: 8400, speed: 185, turn: 0.62, armor: 0.31, length: 252, beam: 44, hitRadius: 72,
        turretSpeed: 1.25, detect: 2300, barrels: 3, modelVariant: 'super_battleship',
        weapons: {
          primary: gun('4 × 3 × 406 mm', 400, 11, 1720, 1260, 4, 0.016),
          secondary: null,
          auto: auto('127 mm Yardımcı Batarya', 44, 1.1, 720, 980)
        }
      }
    ],

    tanks: [
      {
        id: 'tank_kaplan', category: 'tanks', type: 'tank', tier: 1, price: 6000,
        name: 'KAPLAN', model: 'Kaplan Hafif Tank', role: 'HAFİF TANK',
        desc: 'Hızlı, küçük ve öğrenmesi kolay. Şehir sokaklarında sürpriz baskınlar yapmak, köy yollarını kapatmak için idealdir.',
        tags: ['Çevik', 'Keşif', 'Ucuz'],
        hp: 850, speed: 155, turn: 2.0, armor: 0.12, length: 50, beam: 24, hitRadius: 22,
        turretSpeed: 2.9, detect: 1400, barrels: 1, modelVariant: 'light',
        weapons: {
          primary: gun('37 mm Top', 70, 1.15, 720, 900, 1, 0.03),
          secondary: null,
          auto: null
        }
      },
      {
        id: 'tank_bozkurt', category: 'tanks', type: 'tank', tier: 2, price: 16000,
        name: 'BOZKURT', model: 'Bozkurt Orta Tank', role: 'ORTA TANK',
        desc: 'Kara savaşının güvenilir atı. Zırh, hız ve ateş gücü arasında kurduğu dengeyle her haritada iş görür.',
        tags: ['Dengeli', 'Orta zırh', 'Çok yönlü'],
        hp: 1250, speed: 145, turn: 1.8, armor: 0.2, length: 58, beam: 27, hitRadius: 25,
        turretSpeed: 2.5, detect: 1550, barrels: 1, modelVariant: 'medium',
        weapons: {
          primary: gun('90 mm Top', 150, 2.9, 860, 950, 1, 0.025),
          secondary: null,
          auto: auto('Makineli Tüfek', 10, 0.4, 430, 800)
        }
      },
      {
        id: 'tank_alparslan', category: 'tanks', type: 'tank', tier: 3, price: 36000,
        name: 'ALPARSLAN', model: 'Alparslan Ağır Tank', role: 'AĞIR TANK',
        desc: 'Ön zırhı neredeyse geçilmez. Yavaş ama acımasız; cepheyi kırmak ve savunmayı tutmak için tasarlandı.',
        tags: ['Ağır zırh', 'Cephe', 'Yavaş'],
        hp: 1850, speed: 120, turn: 1.45, armor: 0.3, length: 64, beam: 30, hitRadius: 28,
        turretSpeed: 2.2, detect: 1650, barrels: 1, modelVariant: 'heavy',
        weapons: {
          primary: gun('120 mm Top', 260, 4.4, 990, 1000, 1, 0.02),
          secondary: null,
          auto: auto('Makineli Tüfek', 12, 0.35, 460, 820)
        }
      },
      {
        id: 'tank_fatih', category: 'tanks', type: 'tank', tier: 4, price: 72000,
        name: 'FATİH', model: 'Fatih Ana Muharebe Tankı', role: 'ANA MUHAREBE',
        desc: 'Modern elektronik ateş kontrolü ve reaktif zırh. Uzun menzilden tek atışta zırh deler, yakın dövüşte ise adeta bir canavar.',
        tags: ['MBT', 'Uzun menzil', 'Reaktif zırh'],
        hp: 2300, speed: 125, turn: 1.5, armor: 0.38, length: 70, beam: 32, hitRadius: 30,
        turretSpeed: 2.0, detect: 1800, barrels: 2, modelVariant: 'mbt_dual',
        weapons: {
          primary: gun('125 mm Top', 320, 5.6, 1060, 1050, 1, 0.017),
          secondary: null,
          auto: auto('Uzaktan Komutalı MG', 15, 0.3, 500, 900)
        }
      },
      {
        id: 'tank_oguz', category: 'tanks', type: 'tank', tier: 5, price: 118000,
        name: 'OĞUZ', model: 'Oğuz Prototip MBT', role: 'PROTOTİP MBT',
        desc: 'Milli savunma sanayisinin deneysel gururu. Aktif koruma sistemi, 140 mm top ve hidropnömatik süspansiyonla geleceğin savaşını bugüne taşır.',
        tags: ['Prototip', '140 mm', 'Aktif koruma'],
        hp: 2850, speed: 135, turn: 1.6, armor: 0.44, length: 74, beam: 34, hitRadius: 32,
        turretSpeed: 2.1, detect: 1950, barrels: 1, modelVariant: 'prototype',
        weapons: {
          primary: gun('140 mm Top', 380, 6.4, 1160, 1100, 1, 0.015),
          secondary: null,
          auto: auto('Aktif Koruma / MG', 18, 0.28, 520, 920)
        }
      }
    ],

    planes: [
      {
        id: 'plane_sahin', category: 'planes', type: 'plane', tier: 1, price: 9000,
        name: 'ŞAHİN', model: 'Şahin Avcı Uçağı', role: 'AVCI UÇAK',
        desc: 'Gökyüzünün çevik avcısı. Çift 20 mm topu ve kısa menzilli roketleriyle düşman uçaklarını ve hafif hedefleri avlar.',
        tags: ['Avcı', 'Çevik', 'Hava üstünlüğü'],
        hp: 420, speed: 640, turn: 2.2, armor: 0.03, length: 48, beam: 40, hitRadius: 18,
        turretSpeed: 5.0, detect: 2200, barrels: 1, modelVariant: 'fighter_prop',
        weapons: {
          primary: mg('2 × 20 mm', 24, 0.12, 570, 1700, 2, 0.018),
          secondary: rockets('2 × Roket', 230, 6, 640, 700, 2, 0.06),
          auto: null
        }
      },
      {
        id: 'plane_kartal', category: 'planes', type: 'plane', tier: 2, price: 19000,
        name: 'KARTAL', model: 'Kartal Taarruz Uçağı', role: 'TAARRUZ UÇAĞI',
        desc: 'Yer hedeflerini yok etmek için doğdu. Dört adet serbest düşüş bombası ve 30 mm topuyla zırhlı kolonları dağıtır.',
        tags: ['Taarruz', 'Bomba', 'Yer desteği'],
        hp: 560, speed: 570, turn: 1.9, armor: 0.04, length: 52, beam: 46, hitRadius: 20,
        turretSpeed: 4.6, detect: 2100, barrels: 1, modelVariant: 'attack_prop',
        weapons: {
          primary: mg('2 × 30 mm', 38, 0.2, 590, 1650, 2, 0.02),
          secondary: bombs('4 × 250 kg Bomba', 420, 7, 280, 320, 4, 0.12),
          auto: null
        }
      },
      {
        id: 'plane_yildirim', category: 'planes', type: 'plane', tier: 3, price: 40000,
        name: 'YILDIRIM', model: 'Yıldırım Jet Avcı', role: 'JET AVCI',
        desc: 'Ses hızına yaklaşan jet motoru ve güdümsüz roket podları. Vur-kaç taktiklerinin kralı; ancak zırhı kâğıt gibidir.',
        tags: ['Jet', 'Hız', 'Vur-kaç'],
        hp: 640, speed: 830, turn: 1.95, armor: 0.03, length: 56, beam: 50, hitRadius: 21,
        turretSpeed: 5.2, detect: 2400, barrels: 1, modelVariant: 'fighter_jet',
        weapons: {
          primary: mg('2 × 30 mm', 44, 0.1, 630, 1800, 2, 0.016),
          secondary: rockets('6 × Roket Podu', 280, 8, 740, 820, 6, 0.07),
          auto: null
        }
      },
      {
        id: 'plane_kaan', category: 'planes', type: 'plane', tier: 4, price: 78000,
        name: 'KAAN', model: 'Kaan Taarruz Jet', role: 'TAARRUZ JETİ',
        desc: 'Milli jet programının amiral uçağı. Ağır roket yükü ve gelişmiş sensörleriyle tek geçişte bir bölgeyi savunmasız bırakabilir.',
        tags: ['Jet', 'Ağır yük', 'Taarruz'],
        hp: 820, speed: 770, turn: 1.75, armor: 0.05, length: 60, beam: 54, hitRadius: 23,
        turretSpeed: 4.9, detect: 2600, barrels: 1, modelVariant: 'strike_jet',
        weapons: {
          primary: mg('2 × 35 mm', 55, 0.12, 660, 1850, 2, 0.015),
          secondary: rockets('8 × Ağır Roket', 330, 8.5, 780, 840, 8, 0.075),
          auto: null
        }
      }
    ],

    helis: [
      {
        id: 'heli_ari', category: 'helis', type: 'heli', tier: 1, price: 10000,
        name: 'ARI', model: 'Arı Keşif Helikopteri', role: 'SİLAHLI KEŞİF',
        desc: 'Küçük gövdesi ve çevik manevrasıyla cephe hattının gözü. Hafif roketleriyle piyade ve hafif araçlara karşı etkili.',
        tags: ['Keşif', 'Çevik', 'Alçak irtifa'],
        hp: 720, speed: 250, turn: 1.8, armor: 0.05, length: 42, beam: 16, hitRadius: 20,
        turretSpeed: 3.4, detect: 1900, barrels: 1, modelVariant: 'light_scout',
        weapons: {
          primary: gun('Makineli Tüfek', 14, 0.09, 490, 1500, 1, 0.03),
          secondary: rockets('4 × Roket', 190, 6, 660, 720, 4, 0.07),
          auto: null
        }
      },
      {
        id: 'heli_atak', category: 'helis', type: 'heli', tier: 2, price: 22000,
        name: 'ATAK', model: 'Atak Taarruz Helikopteri', role: 'TAARRUZ HELİKOPTERİ',
        desc: 'Savaş alanının en tehlikeli avcısı. 20 mm top kulesi ve güdümlü roketleriyle zırhlı hedefleri uzaktan yok eder.',
        tags: ['Taarruz', 'Top kulesi', 'Roket'],
        hp: 980, speed: 270, turn: 1.65, armor: 0.07, length: 46, beam: 18, hitRadius: 22,
        turretSpeed: 3.2, detect: 2100, barrels: 1, modelVariant: 'attack_turret',
        weapons: {
          primary: gun('20 mm Top Kulesi', 24, 0.11, 550, 1550, 2, 0.025),
          secondary: rockets('6 × Roket', 250, 7, 680, 740, 6, 0.065),
          auto: null
        }
      },
      {
        id: 'heli_simsek', category: 'helis', type: 'heli', tier: 3, price: 46000,
        name: 'ŞİMŞEK', model: 'Şimşek Ağır Gunship', role: 'AĞIR GUNSHIP',
        desc: 'Çift motor, ağır zırh ve geniş roket podları. Tek başına bir bölgeyi temizleyebilecek ateş gücüne sahip.',
        tags: ['Ağır', 'Roket yağmuru', 'Dayanıklı'],
        hp: 1350, speed: 290, turn: 1.5, armor: 0.11, length: 50, beam: 20, hitRadius: 24,
        turretSpeed: 3.0, detect: 2200, barrels: 1, modelVariant: 'heavy_gunship',
        weapons: {
          primary: gun('30 mm Top', 38, 0.13, 630, 1600, 1, 0.022),
          secondary: rockets('10 × Roket', 290, 8, 700, 760, 10, 0.06),
          auto: null
        }
      },
      {
        id: 'heli_firtina', category: 'helis', type: 'heli', tier: 4, price: 85000,
        name: 'FIRTINA', model: 'Fırtına Ağır Taarruz', role: 'AĞIR TAARRUZ',
        desc: 'Gece operasyonları için tasarlanmış son nesil taarruz helikopteri. Radar güdümlü roketleri ve aktif koruma sistemiyle cephenin korkulu rüyası.',
        tags: ['Gece', 'Ağır', 'Son nesil'],
        hp: 1650, speed: 310, turn: 1.4, armor: 0.14, length: 54, beam: 22, hitRadius: 26,
        turretSpeed: 3.0, detect: 2400, barrels: 1, modelVariant: 'stealth_gunship',
        weapons: {
          primary: gun('30 mm Top', 42, 0.12, 650, 1650, 1, 0.018),
          secondary: rockets('12 × Roket', 330, 8.5, 730, 780, 12, 0.055),
          auto: null
        }
      }
    ],

    mixed: [
      {
        id: 'mixed_operation', category: 'mixed', type: 'tank', tier: 1, price: 0,
        name: 'KARMA SEFER', model: 'Tank + Gemi Müşterek Timi', role: 'AMFİBİK HAREKÂT',
        desc: 'Kara ve deniz unsurlarını tek operasyonda birleştir. Tankla kıyı hattına ilerle, iskelede F ile gemiye bin ve nehri geç. Düşman kıyısına inerek bölgeleri arkadan sar.',
        tags: ['Tank + Gemi', 'İskele geçişi', 'Nehir harekâtı'],
        hp: 1300, speed: 118, turn: 1.32, armor: 0.18, length: 44, beam: 22, hitRadius: 18,
        turretSpeed: 2.2, detect: 1700, barrels: 1,
        tankId: 'tank_kaplan', shipId: 'ship_kartal',
        weapons: {
          primary: gun('105 mm Tank Topu', 280, 5.2, 820, 1050, 1, 0.02),
          secondary: rockets('Gemi Füzesi', 190, 8.0, 700, 780, 2, 0.055),
          auto: auto('Makineli Tüfek', 12, 0.20, 440, 1250)
        }
      }
    ],

    infantry: [
      {
        id: 'inf_piyade', category: 'infantry', type: 'infantry', tier: 1, price: 0,
        name: 'PİYADE', model: 'Piyade Timi', role: 'PİYADE',
        desc: 'Askeri üsten çıkan temel piyade timi. Ucuz, hızlı ve kalabalık; bölgeleri doldurup düşmanı oyalar.',
        tags: ['Kalabalık', 'Hızlı', 'Ucuz'],
        hp: 130, speed: 108, turn: 4.2, armor: 0.02, length: 12, beam: 10, hitRadius: 8,
        turretSpeed: 6.5, detect: 950, barrels: 1, modelVariant: 'rifle',
        weapons: {
          primary: mg('Piyade Tüfeği', 13, 0.32, 430, 1500, 1, 0.05),
          secondary: null, auto: null
        }
      },
      {
        id: 'inf_komando', category: 'infantry', type: 'infantry', tier: 2, price: 0,
        name: 'KOMANDO', model: 'Komando Timi', role: 'KOMANDO',
        desc: 'Elit komando timi. Daha dayanıklı ve hızlı ateş eder; sokak çatışmalarının efendisidir.',
        tags: ['Elit', 'Sert', 'Seri ateş'],
        hp: 175, speed: 120, turn: 4.6, armor: 0.05, length: 13, beam: 10, hitRadius: 8,
        turretSpeed: 7.0, detect: 1050, barrels: 1, modelVariant: 'rifle',
        weapons: {
          primary: mg('Komando Tüfeği', 16, 0.26, 470, 1600, 1, 0.045),
          secondary: null, auto: null
        }
      },
      {
        id: 'inf_nisanci', category: 'infantry', type: 'infantry', tier: 3, price: 0,
        name: 'NİŞANCI', model: 'Keskin Nişancı', role: 'NİŞANCI',
        desc: 'Uzun menzilli keskin nişancı. Yavaş ama tek isabette zırhı deler; cephe gerisinden avlar.',
        tags: ['Uzun menzil', 'Yüksek hasar', 'Yavaş'],
        hp: 120, speed: 94, turn: 3.8, armor: 0.03, length: 13, beam: 10, hitRadius: 8,
        turretSpeed: 6.0, detect: 1500, barrels: 1, modelVariant: 'sniper',
        weapons: {
          primary: gun('Keskin Nişancı Tüfeği', 95, 2.0, 950, 1700, 1, 0.008, '#ffe9a8'),
          secondary: null, auto: null
        }
      }
    ]
  };

  const ALL = [];
  Object.keys(VEHICLES).forEach(k => VEHICLES[k].forEach(v => ALL.push(v)));

  const BY_ID = {};
  ALL.forEach(v => { BY_ID[v.id] = v; });

  const LEVEL_XP = [0, 700, 1800, 3400, 5300, 7600, 10400, 13700, 17500, 21800, 26700, 32200, 38300, 45000, 52300];
  const TIER_LEVEL = { 1: 1, 2: 2, 3: 4, 4: 6, 5: 9 };

  const DIFFICULTY = {
    easy: { key: 'easy', label: 'KOLAY', aimError: 0.17, lead: 0.45, reaction: 1.05, damage: 0.68, reward: 0.75 },
    normal: { key: 'normal', label: 'NORMAL', aimError: 0.11, lead: 0.76, reaction: 0.58, damage: 1.0, reward: 1.0 },
    hard: { key: 'hard', label: 'ZOR', aimError: 0.06, lead: 0.95, reaction: 0.3, damage: 1.24, reward: 1.5 }
  };

  const BOT_NAMES = [
    'POYRAZ', 'BORA', 'TARKAN', 'ALP', 'METE', 'DORUK', 'EFE', 'CENGİZ',
    'YAVUZ', 'KILIÇ', 'SARP', 'TUNA', 'KURT', 'ŞAHİN', 'ÖZTÜRK', 'DENİZ',
    'MERT', 'BARBAROS', 'PİRİ', 'TURGUT', 'UMUT', 'GÖKÇE', 'ATLAS', 'RÜZGAR'
  ];

  const BOT_TITLES = ['KAPTAN', 'BİNBAŞI', 'YÜZBAŞI', 'KOMUTAN', 'TEGMEN', 'ÇAVUŞ'];

  function levelFromXp(xp) {
    let lvl = 1;
    for (let i = 0; i < LEVEL_XP.length; i++) {
      if (xp >= LEVEL_XP[i]) lvl = i + 1;
      else break;
    }
    return lvl;
  }

  function xpForLevel(level) {
    if (level <= 1) return 0;
    return LEVEL_XP[Math.min(LEVEL_XP.length - 1, level - 1)] || LEVEL_XP[LEVEL_XP.length - 1];
  }

  function getVehicles(category) {
    return VEHICLES[category] || [];
  }

  function getById(id) {
    return BY_ID[id] || null;
  }

  function skinFor(category, skinId) {
    const list = SKINS[category] || SKINS.ships;
    return list.find(s => s.id === skinId) || list[0];
  }

  /* İkincil silah alternatifleri */
  const SECONDARY_LIBRARY = {
    ships: [
      { id: 'torpedo', label: 'TORPİDO SALVOSU', desc: 'Yakın mesafede ağır hasar', weapon: torp('3 × Ağır Torpido', 700, 18, 820, 245, 3, 0.07) },
      { id: 'mortar', label: 'HAVAN BOMBASI', desc: 'Alan hasarı · 650 m', weapon: bombs('6 × Havan Bombası', 190, 9, 650, 430, 2, 0.1) }
    ],
    tanks: [
      { id: 'mg', label: 'MAKİNELİ TÜFEK', desc: 'Hızlı, isabetli yakın destek', weapon: mg('12.7 mm Makineli', 11, 0.24, 440, 1250, 1, 0.035) },
      { id: 'rockets', label: 'ROKET PODU', desc: 'Zırhlı hedeflere patlama hasarı', weapon: rockets('4 × Roket', 150, 7.5, 680, 760, 4, 0.07) }
    ],
    planes: [
      { id: 'rockets', label: 'ROKET PODU', desc: 'Hızlı ve çevik taarruz', weapon: rockets('2 × Roket', 230, 6, 640, 700, 2, 0.06) },
      { id: 'bombs', label: 'BOMBA SALVOSU', desc: 'Alan hasarı · ağır', weapon: bombs('2 × 250 kg Bomba', 460, 7, 300, 320, 2, 0.12) }
    ],
    helis: [
      { id: 'rockets', label: 'ROKET PODU', desc: 'Geniş alan baskısı', weapon: rockets('4 × Roket', 190, 6, 660, 720, 4, 0.07) },
      { id: 'mg', label: 'KAPIDA MAKİNELİ', desc: 'Sürekli hafif ateş', weapon: mg('12.7 mm Kapı MG', 9, 0.18, 420, 1300, 1, 0.03) }
    ],
    infantry: [
      { id: 'armor_pierce', label: 'ZIRH DELEN', desc: 'Tanklara karşı etkili mermi', weapon: gun('Zırh Delen Tüfek', 55, 0.9, 560, 1650, 1, 0.02, '#ffd27a') },
      { id: 'smg', label: 'TABANCA', desc: 'Çok seri, kısa menzil', weapon: mg('Hafif Makineli', 10, 0.16, 320, 1400, 1, 0.06) }
    ]
  };

  /* Aktif yetenekler (beceri ağacı): krediyle 0→3 kademe açılır */
  const ABILITY_MAX = 3;
  const ABILITIES = [
    {
      id: 'artillery', name: 'TOPÇU ATEŞİ', key: '1', icon: '✹', baseCost: 6500,
      desc: 'İmleç noktasına 3 saniye sonra 8 top mermisi yağdırır. Alan hasarı verir, binaları yıkar.',
      cooldown: 58
    },
    {
      id: 'smoke', name: 'DUMAN PERDESİ', key: '2', icon: '☁', baseCost: 4200,
      desc: 'Geniş bir alanı 12 saniye dumanla kaplar. İçindeki düşmanların görüşü ve isabeti düşer.',
      cooldown: 44
    },
    {
      id: 'drone', name: 'KEŞİF İHA', key: '3', icon: '◉', baseCost: 5200,
      desc: '20 saniye boyunca tüm düşmanları işaretler; isabetli ateş ve taktik görüş sağlar.',
      cooldown: 50
    },
    {
      id: 'airstrike', name: 'HAVA DESTEĞİ', key: '4', icon: '✈', baseCost: 9000,
      desc: 'İmleç hattı boyunca üç taarruz uçağı bomba atar. Ağır alan hasarı.',
      cooldown: 82
    },
    {
      id: 'mine', name: 'MAYIN', key: '5', icon: '◆', baseCost: 3200,
      desc: 'Bulunduğun noktaya düşman geçişinde patlayan mayın bırakır.',
      cooldown: 30
    }
  ];

  function abilityCost(abilityId, level) {
    const a = ABILITIES.find(x => x.id === abilityId);
    if (!a) return 0;
    const l = Math.max(0, Math.min(ABILITY_MAX, Number(level) || 0));
    return Math.round(a.baseCost * Math.pow(1.7, l));
  }

  function abilityLevel(save, abilityId) {
    const v = save && save.abilities && save.abilities[abilityId];
    return Math.max(0, Math.min(ABILITY_MAX, Number(v) || 0));
  }

  /* Donanım seçenekleri: mermi, zırh, motor */
  const LOADOUTS = {
    shell: [
      { id: 'std', name: 'STANDART', desc: 'Dengeli fabrika mermisi', dmg: 1, reload: 1, aoe: 0 },
      { id: 'ap', name: 'ZIRH DELEN · AP', desc: '+22% hasar · %10 yavaş dolum', dmg: 1.22, reload: 1.1, aoe: 0 },
      { id: 'he', name: 'PATLAYICI · HE', desc: '+48 alan hasarı · %12 az hasar', dmg: 0.88, reload: 1.0, aoe: 48 }
    ],
    armor: [
      { id: 'std', name: 'STANDART', desc: 'Fabrika zırh paketi', armor: 0, speed: 1, turn: 1 },
      { id: 'reactive', name: 'REAKTİF ZIRH', desc: '+8 zırh · %8 yavaş', armor: 0.08, speed: 0.92, turn: 0.98 },
      { id: 'light', name: 'HAFİF ZIRH', desc: '-4 zırh · +%12 hız/manevra', armor: -0.04, speed: 1.12, turn: 1.1 }
    ],
    engine: [
      { id: 'std', name: 'STANDART', desc: 'Fabrika motor ayarı', speed: 1, turn: 1 },
      { id: 'turbo', name: 'TURBO', desc: '+%14 hız · %8 manevra kaybı', speed: 1.14, turn: 0.92 },
      { id: 'gyro', name: 'JIROSKOP', desc: '+%16 manevra · %6 hız kaybı', speed: 0.94, turn: 1.16 }
    ]
  };

  function loadoutSelection(save, defId) {
    const l = (save && save.loadouts && save.loadouts[defId]) || {};
    return { shell: l.shell || 'std', armor: l.armor || 'std', engine: l.engine || 'std' };
  }

  function applyLoadout(def, loadout) {
    if (!def) return def;
    const lo = loadout || {};
    const pick = (track, id) => (LOADOUTS[track] || []).find(o => o.id === id) || LOADOUTS[track][0];
    const shell = pick('shell', lo.shell);
    const armor = pick('armor', lo.armor);
    const engine = pick('engine', lo.engine);
    const out = Object.assign({}, def);
    out.weapons = {
      primary: cloneWeapon(def.weapons.primary),
      secondary: cloneWeapon(def.weapons.secondary),
      auto: cloneWeapon(def.weapons.auto)
    };
    if (out.weapons.primary) {
      out.weapons.primary.damage = Math.round(out.weapons.primary.damage * shell.dmg * 10) / 10;
      out.weapons.primary.reload = Math.round(out.weapons.primary.reload * shell.reload * 100) / 100;
      if (shell.aoe && (out.weapons.primary.kind === 'gun' || out.weapons.primary.kind === 'auto')) {
        out.weapons.primary.aoe = shell.aoe;
      }
    }
    out.armor = Math.max(0, Math.min(0.68, Math.round((def.armor + armor.armor) * 1000) / 1000));
    out.speed = Math.round(def.speed * armor.speed * engine.speed);
    out.turn = Math.round(def.turn * armor.turn * engine.turn * 1000) / 1000;
    out.loadout = { shell: shell.id, armor: armor.id, engine: engine.id };
    return out;
  }

  /* Görevler / mini kampanya */
  const MISSIONS = [
    {
      id: 'm1', name: 'İLK ÇIKARMA', mode: 'tanks', vehicle: 'tank_kaplan',
      type: 'capture', target: 2, time: 300, reward: 3200, xp: 420,
      desc: 'Kıyı kasabasına ilerle ve iki bölgeyi ele geçir. Zırhlı birliklerinle köprü başını tut.'
    },
    {
      id: 'm2', name: 'ADAKALE KÖPRÜSÜ', mode: 'mixed', vehicle: 'mixed_operation',
      type: 'capture_all', target: 3, time: 420, reward: 5200, xp: 700,
      desc: 'Nehrin iki yakasını ve adayı kontrol et. Tankla başla, iskeleden gemiye bin, üç bölgeyi de al.'
    },
    {
      id: 'm3', name: 'ÇELİK YAĞMURU', mode: 'tanks', vehicle: 'tank_kaplan',
      type: 'eliminate', target: 12, time: 360, reward: 4400, xp: 600,
      desc: 'Düşman zırhlı birliklerini kır. On iki aracı yok et, hattı yar.'
    },
    {
      id: 'm4', name: 'DENİZ ÜSTÜNLÜĞÜ', mode: 'ships', vehicle: 'ship_firtina',
      type: 'eliminate', target: 8, time: 360, reward: 4600, xp: 620,
      desc: 'Kıyı sularını temizle. Sekiz düşman gemisini batır, deniz yolunu aç.'
    },
    {
      id: 'm5', name: 'GÖKYÜZÜ HÂKİMİYETİ', mode: 'planes', vehicle: 'plane_sahin',
      type: 'eliminate', target: 8, time: 300, reward: 4800, xp: 650,
      desc: 'Hava sahasını düşmandan temizle. Sekiz hava aracını düşür.'
    },
    {
      id: 'm6', name: 'SON SAVUNMA', mode: 'mixed', vehicle: 'mixed_operation',
      type: 'survive', target: 180, time: 180, reward: 7000, xp: 900,
      desc: 'Üç dakika boyunca hattı tut. Takım puanın tükenmeden savunmayı sürdür.'
    }
  ];

  function missionById(id) {
    return MISSIONS.find(m => m.id === id) || null;
  }

  function secondaryOptions(def) {
    const list = [];
    if (def.weapons.secondary) {
      list.push({ id: 'default', label: 'FABRİKA DONANIMI', desc: def.weapons.secondary.name, weapon: def.weapons.secondary });
    } else {
      list.push({ id: 'none', label: 'TAKILI DEĞİL', desc: 'İkincil silah yuvası boş', weapon: null });
    }
    const lib = SECONDARY_LIBRARY[def.category] || [];
    for (const opt of lib) {
      if (def.weapons.secondary && opt.weapon.kind === def.weapons.secondary.kind) continue;
      list.push(opt);
    }
    return list;
  }

  function secondaryFor(def, id) {
    if (!id || id === 'default') return def.weapons.secondary || null;
    if (id === 'none') return null;
    const opt = secondaryOptions(def).find(o => o.id === id);
    return opt ? opt.weapon : (def.weapons.secondary || null);
  }

  /* Geliştirmeler: motor, mermi, zırh — V1 stok, V5 en üst */
  const UPGRADE_TRACKS = [
    { id: 'engine', name: 'MOTOR', desc: 'Hız +%6 · manevra +%2 / kademe' },
    { id: 'shells', name: 'MERMİ', desc: 'Hasar +%8 · menzil +%2 / kademe' },
    { id: 'armor', name: 'ZIRH', desc: 'Dayanıklılık +%9 · zırh +%1.5 / kademe' }
  ];
  const UPGRADE_MAX = 4;

  function upgradeCost(def, trackId, level) {
    const tier = def ? def.tier : 1;
    const base = trackId === 'armor' ? 1100 : trackId === 'shells' ? 1000 : 850;
    return Math.round((base + tier * 900) * Math.pow(1.55, level));
  }

  function upgradeLevel(save, defId, trackId) {
    const up = save && save.upgrades && save.upgrades[defId];
    return up && up[trackId] ? Math.min(UPGRADE_MAX, Math.max(0, Number(up[trackId]) || 0)) : 0;
  }

  function cloneWeapon(w) {
    return w ? Object.assign({}, w) : null;
  }

  /* Seçilen ikincil silah + motor/mermi/zırh kademelerini araca uygular. */
  function applyUpgrades(def, levels, secondaryId) {
    if (!def) return def;
    levels = levels || {};
    const lv = (id) => Math.min(UPGRADE_MAX, Math.max(0, Math.round(Number(levels[id]) || 0)));
    const engine = lv('engine');
    const shells = lv('shells');
    const armor = lv('armor');
    const out = Object.assign({}, def);
    out.weapons = {
      primary: cloneWeapon(def.weapons.primary),
      secondary: secondaryId === undefined ? cloneWeapon(def.weapons.secondary) : cloneWeapon(secondaryFor(def, secondaryId)),
      auto: cloneWeapon(def.weapons.auto)
    };
    out.speed = Math.round(def.speed * (1 + engine * 0.06));
    out.turn = Math.round(def.turn * (1 + engine * 0.02) * 1000) / 1000;
    out.hp = Math.round(def.hp * (1 + armor * 0.09));
    out.armor = Math.min(0.62, Math.round((def.armor + armor * 0.015) * 1000) / 1000);
    const boost = (w, damageMul, rangeMul) => {
      if (!w) return;
      w.damage = Math.round(w.damage * damageMul * 10) / 10;
      w.range = Math.round(w.range * rangeMul);
    };
    const damageMul = 1 + shells * 0.08;
    const rangeMul = 1 + shells * 0.02;
    boost(out.weapons.primary, damageMul, rangeMul);
    boost(out.weapons.secondary, damageMul, rangeMul);
    boost(out.weapons.auto, damageMul, 1);
    out.upgradeLevels = { engine: engine, shells: shells, armor: armor };
    out.secondaryId = secondaryId === undefined ? (def.weapons.secondary ? 'default' : 'none') : secondaryId;
    return out;
  }

  /* Bölük (şirket) sistemi: oyuncunun müttefik bölük sayısı */
  const COMPANY_MAX = 6;
  function companyCost(current) {
    const c = Math.max(2, Math.min(COMPANY_MAX, Number(current) || 2));
    return Math.round(5200 * Math.pow(1.55, c - 2));
  }

  function defaultSave() {
    return {
      version: 1,
      credits: 25000,
      xp: 0,
      owned: ['ship_kartal', 'mixed_operation'],
      selected: { ships: 'ship_kartal', tanks: null, planes: null, helis: null, mixed: 'mixed_operation' },
      skins: { ship_kartal: 'std', mixed_operation: 'std' },
      secondaries: {},
      upgrades: {},
      companies: 2,
      abilities: {},
      loadouts: {},
      missions: {},
      customMaps: {},
      difficulty: 'normal',
      sound: true,
      shake: true,
      stats: { battles: 0, wins: 0, kills: 0, damage: 0, captures: 0 }
    };
  }

  window.GameData = {
    CATEGORIES, SKINS, VEHICLES, ALL, BY_ID, LEVEL_XP, TIER_LEVEL,
    DIFFICULTY, BOT_NAMES, BOT_TITLES, UPGRADE_TRACKS, UPGRADE_MAX,
    levelFromXp, xpForLevel, getVehicles, getById, skinFor, defaultSave,
    secondaryOptions, secondaryFor, upgradeCost, upgradeLevel, applyUpgrades,
    companyCost, COMPANY_MAX,
    ABILITIES, ABILITY_MAX, abilityCost, abilityLevel,
    LOADOUTS, loadoutSelection, applyLoadout,
    MISSIONS, missionById
  };
})();
