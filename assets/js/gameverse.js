/* ==========================================================================
   GAMEVERSE — Üyelik planları, Premium kullanıcı paneli, Arkadaş sistemi
   ve Yönetim Paneli (Admin Dashboard).

   Bu katman tamamen tarayıcıda çalışır: veriler localStorage'da saklanır,
   topluluk ve moderasyon kayıtları demo amaçlı başlangıç verileriyle gelir.
   ========================================================================== */
(function () {
  'use strict';

  const KEY = 'tdzgc_gameverse_v1';
  const AUTH_KEY = 'tdzgc_gameverse_admin';
  const ADMIN_PASS = 'admin123';
  const DAY = 86400000;
  const HOUR = 3600000;
  const MINUTE = 60000;
  const PAGE_SIZE = 12;

  const BASE_GAMES = Array.isArray(window.TDZ_GAMES) ? window.TDZ_GAMES.slice() : [];
  const BASE_CATEGORIES = Array.isArray(window.TDZ_CATEGORIES) ? window.TDZ_CATEGORIES.slice() : [];
  const BASE_COLLECTIONS = Array.isArray(window.TDZ_COLLECTIONS) ? window.TDZ_COLLECTIONS.slice() : [];

  const ICON_OPTIONS = [
    'sparkles', 'crown', 'star', 'shield', 'zap', 'award', 'trophy', 'gamepad',
    'users', 'globe', 'fire', 'gift', 'flame', 'waves', 'target', 'compass',
    'cube', 'heart', 'play', 'crosshair', 'camp', 'wrench', 'car', 'anchor', 'clock', 'calendar'
  ];

  const FIRST_NAMES = [
    'Ahmet', 'Mehmet', 'Mustafa', 'Ali', 'Hüseyin', 'Hasan', 'İbrahim', 'Osman', 'Yusuf', 'Murat',
    'Ömer', 'Ramazan', 'Halil', 'Süleyman', 'Abdullah', 'Fatih', 'Emre', 'Burak', 'Can', 'Kerem',
    'Eren', 'Mert', 'Onur', 'Serkan', 'Kaan', 'Berkay', 'Deniz', 'Ege', 'Baran', 'Arda',
    'Elif', 'Zeynep', 'Ayşe', 'Fatma', 'Emine', 'Hatice', 'Özlem', 'Merve', 'Büşra', 'Esra',
    'Derya', 'Selin'
  ];
  const LAST_NAMES = [
    'Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Yıldırım', 'Öztürk', 'Aydın', 'Özdemir',
    'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek',
    'Polat', 'Korkmaz', 'Çakır', 'Erdoğan', 'Güneş', 'Bulut', 'Aksoy', 'Tekin', 'Yavuz', 'Bozkurt',
    'Karaca', 'Tunç', 'Sarı', 'Taş', 'Yalçın', 'Uçar', 'Toprak', 'Ateş', 'Kaplan', 'Duman',
    'Bilgin', 'Cesur'
  ];

  /* ------------------------------ Yardımcılar ------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function icon(name, cls) {
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }
  function norm(value) {
    return String(value === null || value === undefined ? '' : value)
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i').replace(/İ/g, 'i')
      .replace(/ş/g, 's').replace(/ğ/g, 'g')
      .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function slugify(value) {
    return norm(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
  }
  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }
  function uniqueId(base, taken) {
    let id = base;
    let n = 2;
    while (taken.has(id)) { id = base + '-' + n; n += 1; }
    return id;
  }
  function hashNum(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => p.charAt(0)).join('').toLocaleUpperCase('tr') || '?';
  }
  function avatarGradient(str) {
    const grads = [
      ['#ff5c8a', '#7c5cff'], ['#34d3ff', '#4f6bff'], ['#c8ff4d', '#22b573'],
      ['#ffb347', '#ff5c8a'], ['#a78bfa', '#34d3ff'], ['#ff9f43', '#7c5cff'],
      ['#2fe6c8', '#0e8f9c'], ['#ffd166', '#ef476f']
    ];
    const g = grads[hashNum(str) % grads.length];
    return 'background:linear-gradient(135deg,' + g[0] + ',' + g[1] + ')';
  }
  function userAvatar(user, extraCls) {
    return '<span class="gv-user-ava' + (extraCls ? ' ' + extraCls : '') + '" style="' + avatarGradient(user && user.id) + '" aria-hidden="true">' +
      esc(initials(user && user.name)) + '</span>';
  }

  /* ------------------------------ Tarih / Sayı Biçimleri ------------------------------ */
  function nowIso() { return new Date().toISOString(); }
  function daysAgo(n) { return new Date(Date.now() - n * DAY).toISOString(); }
  function daysFromNow(n) { return new Date(Date.now() + n * DAY).toISOString(); }
  function hoursAgo(n) { return new Date(Date.now() - n * HOUR).toISOString(); }
  function minutesAgo(n) { return new Date(Date.now() - n * MINUTE).toISOString(); }
  function toDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function fmtDate(value) {
    const d = toDate(value);
    if (!d) return '—';
    return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function fmtShortDate(value) {
    const d = toDate(value);
    if (!d) return '—';
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(value) {
    const d = toDate(value);
    if (!d) return '—';
    return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }
  function fmtRelative(value) {
    const d = toDate(value);
    if (!d) return '—';
    const diff = Date.now() - d.getTime();
    if (diff < 0) {
      const left = Math.abs(diff);
      if (left < HOUR) return Math.max(1, Math.round(left / MINUTE)) + ' dk sonra';
      if (left < DAY) return Math.round(left / HOUR) + ' sa sonra';
      return Math.round(left / DAY) + ' gün sonra';
    }
    if (diff < MINUTE) return 'az önce';
    if (diff < HOUR) return Math.floor(diff / MINUTE) + ' dk önce';
    if (diff < DAY) return Math.floor(diff / HOUR) + ' sa önce';
    if (diff < 7 * DAY) return Math.floor(diff / DAY) + ' gün önce';
    return fmtShortDate(value);
  }
  function fmtDuration(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + ' gün ' + h + ' sa';
    if (h > 0) return h + ' sa ' + m + ' dk';
    if (m > 0) return m + ' dk';
    return s + ' sn';
  }
  function fmtNumber(n) { return Number(n || 0).toLocaleString('tr-TR'); }
  function fmtMoney(n) {
    const v = Number(n) || 0;
    return '₺' + v.toLocaleString('tr-TR', {
      minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
      maximumFractionDigits: 2
    });
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toLocalInput(value) {
    const d = toDate(value) || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fromLocalInput(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  function daysBetween(target, from) {
    const a = toDate(target);
    const b = from ? toDate(from) : new Date();
    if (!a || !b) return 0;
    return Math.ceil((a.getTime() - b.getTime()) / DAY);
  }

  /* ------------------------------ XP / Seviye ------------------------------ */
  function xpForLevel(level) { return 50 * level * (level - 1); } // L2=100, L3=300, L4=600, L5=1000...
  function levelFromXp(xp) {
    let lvl = 1;
    const value = Math.max(0, Number(xp) || 0);
    while (lvl < 99 && xpForLevel(lvl + 1) <= value) lvl += 1;
    return lvl;
  }
  function levelProgress(xp) {
    const value = Math.max(0, Math.floor(Number(xp) || 0));
    const level = levelFromXp(value);
    const floorXp = xpForLevel(level);
    const nextXp = xpForLevel(level + 1);
    const span = Math.max(1, nextXp - floorXp);
    const inLevel = Math.min(span, Math.max(0, value - floorXp));
    return {
      level, xp: value, floorXp, nextXp, inLevel, span,
      pct: Math.min(100, Math.max(0, Math.round((inLevel / span) * 100)))
    };
  }
  function addXp(user, amount) {
    const value = Math.max(0, Math.floor(Number(amount) || 0));
    const before = levelFromXp(user.xp);
    user.xp = Math.max(0, (Number(user.xp) || 0) + value);
    return { before, after: levelFromXp(user.xp), gained: value };
  }

  /* ------------------------------ Varsayılan Paketler / Ödüller ------------------------------ */
  function defaultPlans() {
    return [
      {
        id: 'free', name: 'Free', tag: 'Başlangıç', price: 0, period: 'ay', icon: 'gamepad', color: '#a4accb',
        desc: 'Temel oyun keyfi, tamamen ücretsiz.',
        features: ['Tüm oyunlara sınırsız erişim', 'Temel başarımlar ve rozetler', 'Arkadaş sistemi', 'Favoriler ve oyun geçmişi']
      },
      {
        id: 'plus', name: 'Plus', tag: 'En Popüler', price: 79, period: 'ay', icon: 'crown', color: '#a78bfa',
        desc: 'Daha fazla XP, özel rozetler ve premium ayrıcalıklar.',
        features: ['Tüm Free ayrıcalıkları', 'Günlük +100 XP bonusu', 'Haftalık özel rozet ve +250 XP', 'Plus profil çerçevesi', 'Öncelikli etkinlik erişimi']
      },
      {
        id: 'ultimate', name: 'Ultimate', tag: 'Sınırsız', price: 149, period: 'ay', icon: 'sparkles', color: '#ffc857',
        desc: 'En yüksek XP avantajı, tüm premium ödüller ve ayrıcalıklar.',
        features: ['Tüm Plus ayrıcalıkları', 'Haftalık +500 XP güç takviyesi', 'Ultimate Efsanevi rozeti', 'Altın profil çerçevesi', 'Özel turnuvalar ve etkinlikler']
      }
    ];
  }

  function defaultRewards() {
    return [
      {
        id: 'gunluk-xp', title: 'Günlük XP Bonusu', desc: 'Her gün hesabına +100 XP ekle.',
        icon: 'zap', plans: ['plus', 'ultimate'], xp: 100, badge: '', cooldownHours: 24, active: true
      },
      {
        id: 'haftalik-rozet', title: 'Haftanın Yıldızı', desc: 'Her hafta özel rozet ve +250 XP kazan.',
        icon: 'star', plans: ['plus', 'ultimate'], xp: 250, badge: 'Haftanın Yıldızı', cooldownHours: 168, active: true
      },
      {
        id: 'plus-cerceve', title: 'Plus Profil Çerçevesi', desc: 'Profilinde Plus çerçevesini kalıcı olarak aç.',
        icon: 'sparkles', plans: ['plus', 'ultimate'], xp: 0, badge: 'Plus Çerçevesi', cooldownHours: 0, active: true
      },
      {
        id: 'beta-avcisi', title: 'Beta Avcısı', desc: 'Beta dönemine katılanlara özel rozet ve +150 XP.',
        icon: 'award', plans: ['plus', 'ultimate'], xp: 150, badge: 'Beta Avcısı', cooldownHours: 0, active: true
      },
      {
        id: 'ultimate-boost', title: 'Ultimate Güç Takviyesi', desc: 'Haftalık +500 XP ve Efsanevi rozeti.',
        icon: 'crown', plans: ['ultimate'], xp: 500, badge: 'Efsanevi', cooldownHours: 168, active: true
      },
      {
        id: 'altin-cerceve', title: 'Altın Çerçeve', desc: 'Ultimate üyelere özel kalıcı altın profil çerçevesi.',
        icon: 'shield', plans: ['ultimate'], xp: 0, badge: 'Altın Çerçeve', cooldownHours: 0, active: true
      }
    ];
  }

  /* ------------------------------ Başlangıç Verileri ------------------------------ */
  function buildInitialUsers() {
    const users = [];
    for (let i = 0; i < 1249; i++) {
      const name = FIRST_NAMES[i % FIRST_NAMES.length] + ' ' + LAST_NAMES[Math.floor(i / FIRST_NAMES.length) % LAST_NAMES.length];
      const online = i % 9 === 0;
      const joinedDays = 2 + ((i * 53) % 700);
      const lastSeen = online
        ? new Date(Date.now() - ((i % 10) + 1) * MINUTE).toISOString()
        : new Date(Date.now() - (1 + ((i * 17) % 400)) * HOUR).toISOString();
      const games = 2 + ((i * 13 + 7) % 88);
      const seconds = games * (300 + ((i * 29) % 900));
      users.push({
        id: 'u-' + (1000 + i),
        name,
        email: slugify(name) + (1000 + i) + '@gameverse.demo',
        joinedAt: daysAgo(joinedDays),
        lastSeenAt: lastSeen,
        planId: 'free',
        planStartAt: daysAgo(joinedDays),
        renewsAt: null,
        autoRenew: false,
        xp: 150 + ((i * 97 + 31) % 5400),
        totalGames: games,
        totalSeconds: seconds,
        banned: i % 173 === 0,
        paymentMethod: 'Demo Kart •••• ' + String(1000 + ((i * 37) % 9000)).slice(-4),
        current: false
      });
    }
    // 339 premium demo üye: 72 Ultimate + 267 Plus (mevcut kullanıcıyla toplam 340)
    for (let k = 0; k < 339; k++) {
      const slot = (17 + k * 997) % 1249;
      const u = users[slot];
      u.planId = k < 72 ? 'ultimate' : 'plus';
      u.planStartAt = daysAgo(5 + (slot % 25));
      u.renewsAt = daysFromNow(1 + (slot % 27));
      u.autoRenew = slot % 9 !== 0;
      u.xp += u.planId === 'ultimate' ? 2400 + (slot % 15) * 160 : 900 + (slot % 18) * 100;
    }
    return users;
  }

  function createInitialState() {
    const users = buildInitialUsers();
    const me = {
      id: 'u-me', name: 'Yusuf Yılmaz', email: 'yusuf@tdz.game', current: true,
      joinedAt: daysAgo(182), lastSeenAt: nowIso(),
      planId: 'plus', planStartAt: daysAgo(12), renewsAt: daysFromNow(18), autoRenew: true,
      paymentMethod: 'Demo Kart •••• 4242',
      xp: 2320, totalGames: 14, totalSeconds: 16320,
      playedGames: ['project-abyss', 'saltwater', 'override-fps', 'primal-survival', 'donercim-3d', 'island-royale'],
      perGameSeconds: { 'project-abyss': 4200, 'saltwater': 3900, 'override-fps': 2700, 'primal-survival': 2400, 'donercim-3d': 1900, 'island-royale': 1220 },
      rewardClaims: { 'haftalik-rozet': daysAgo(3) },
      customBadges: [{ name: 'Haftanın Yıldızı', icon: 'star', vip: true }],
      joinedEvents: [],
      friendIds: ['u-1012', 'u-1137', 'u-1412', 'u-1888'],
      incoming: ['u-1042', 'u-1315'],
      outgoing: ['u-1205'],
      blocked: [],
      banned: false
    };
    users.unshift(me);

    const year = new Date().getFullYear();
    const invoices = [
      { id: 'INV-' + year + '-1041', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, date: daysAgo(72), status: 'paid', period: 'Aylık', method: 'Demo Kart •••• 4242' },
      { id: 'INV-' + year + '-1042', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, date: daysAgo(42), status: 'paid', period: 'Aylık', method: 'Demo Kart •••• 4242' },
      { id: 'INV-' + year + '-1043', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, date: daysAgo(12), status: 'paid', period: 'Aylık', method: 'Demo Kart •••• 4242' }
    ];

    const subscriptions = [
      { id: 'SUB-1001', userId: 'u-me', planId: 'free', planName: 'Free', amount: 0, startedAt: daysAgo(182), renewsAt: null, endedAt: daysAgo(72), status: 'changed', autoRenew: false, invoiceId: null },
      { id: 'SUB-1002', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, startedAt: daysAgo(72), renewsAt: daysAgo(42), endedAt: daysAgo(42), status: 'renewed', autoRenew: true, invoiceId: 'INV-' + year + '-1041' },
      { id: 'SUB-1003', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, startedAt: daysAgo(42), renewsAt: daysAgo(12), endedAt: daysAgo(12), status: 'renewed', autoRenew: true, invoiceId: 'INV-' + year + '-1042' },
      { id: 'SUB-1004', userId: 'u-me', planId: 'plus', planName: 'Plus', amount: 79, startedAt: daysAgo(12), renewsAt: daysFromNow(18), endedAt: null, status: 'active', autoRenew: true, invoiceId: 'INV-' + year + '-1043' }
    ];

    const events = [
      {
        id: 'e1', title: 'Kış XP Maratonu', gameId: 'project-abyss', active: true,
        desc: 'Project Abyss derinliklerinde keşfe çık, etkinlik boyunca ekstra XP topla.',
        startsAt: daysAgo(2), endsAt: daysFromNow(8), rewardXp: 500, badge: 'Kış Kaşifi'
      },
      {
        id: 'e2', title: 'Maravista Sokak Yarışı', gameId: 'saltwater', active: true,
        desc: 'Saltwater sokaklarında hızını kanıtla; etkinliğe katılanlar özel rozet kazanır.',
        startsAt: daysAgo(1), endsAt: daysFromNow(5), rewardXp: 350, badge: 'Sokak Efsanesi'
      },
      {
        id: 'e3', title: 'Döner Ustası Haftası', gameId: 'donercim-3d', active: true,
        desc: 'Dönercim 3D’de kasayı doldur, müşterileri memnun et ve ustalık rozetini kap.',
        startsAt: daysAgo(4), endsAt: daysFromNow(3), rewardXp: 300, badge: 'Döner Ustası'
      },
      {
        id: 'e4', title: 'Primal Hayatta Kalma', gameId: 'primal-survival', active: true,
        desc: 'Adada hayatta kalma becerini göster; hayatta kalanlara ada rozeti verilir.',
        startsAt: daysAgo(3), endsAt: daysFromNow(9), rewardXp: 400, badge: 'Ada Hayatta Kalan'
      },
      {
        id: 'e5', title: 'Override Turnuvası', gameId: 'override-fps', active: true,
        desc: '5v5 taktik çatışmalarda üstünlük kur, keskin nişancı rozetini kazan.',
        startsAt: daysAgo(0.5), endsAt: daysFromNow(6), rewardXp: 600, badge: 'Keskin Nişancı'
      },
      {
        id: 'e6', title: 'Hafta Sonu Çifte XP', gameId: null, active: true,
        desc: 'Hafta sonu boyunca tüm oyunlarda ekstra XP fırsatı seni bekliyor.',
        startsAt: daysAgo(1), endsAt: daysFromNow(4), rewardXp: 250, badge: ''
      },
      {
        id: 'e7', title: 'Yılbaşı Özel Turnuvası', gameId: 'island-royale', active: true,
        desc: 'Yeni yıla özel Island Royale turnuvası; şampiyonlara büyük ödül.',
        startsAt: daysFromNow(3), endsAt: daysFromNow(10), rewardXp: 1000, badge: 'Yılbaşı Şampiyonu'
      },
      {
        id: 'e8', title: 'Açılış Etkinliği', gameId: 'project-abyss', active: true,
        desc: 'Gameverse’in açılışına özel keşif etkinliği tamamlandı.',
        startsAt: daysAgo(20), endsAt: daysAgo(10), rewardXp: 200, badge: ''
      }
    ];

    const announcements = [
      {
        id: 'a1', title: 'Gameverse Plus yayında!', tag: 'YENİ', pinned: true, active: true, createdAt: daysAgo(1),
        text: 'Günlük XP bonusları, özel rozetler ve premium ödüller seni bekliyor. Hesabım panelinden üyeliğini yönetebilirsin.'
      },
      {
        id: 'a2', title: 'Kış etkinlikleri başladı', tag: 'ETKİNLİK', pinned: false, active: true, createdAt: daysAgo(3),
        text: '6 aktif etkinlikle XP topla; etkinliklere Hesabım panelindeki Etkinlikler bölümünden katıl.'
      },
      {
        id: 'a3', title: 'Yeni oyunlar eklendi', tag: 'GÜNCELLEME', pinned: false, active: false, createdAt: daysAgo(9),
        text: 'Kataloğa eklenen yeni oyunlara göz at, koleksiyonlardan ilham al.'
      }
    ];

    const reports = [
      { id: 'RPT-2041', reporterId: 'u-1015', targetId: 'u-1044', reason: 'Sohbet / Hakaret', details: 'Maç sırasında sürekli hakaret ediyor ve oyunu sabote ediyor.', gameId: 'override-fps', status: 'open', createdAt: hoursAgo(3), resolution: '', resolvedAt: null },
      { id: 'RPT-2042', reporterId: 'u-1102', targetId: 'u-1203', reason: 'Hile / Üçüncü parti yazılım', details: 'Nişan alma yardımı kullandığından şüpheleniyorum, kill tekrarları anormal.', gameId: 'island-royale', status: 'open', createdAt: hoursAgo(7), resolution: '', resolvedAt: null },
      { id: 'RPT-2043', reporterId: 'u-1050', targetId: 'u-1333', reason: 'Spam / Reklam', details: 'Arkadaşlık istekleri ve sohbet üzerinden sürekli reklam linki gönderiyor.', gameId: null, status: 'reviewing', createdAt: daysAgo(1), resolution: '', resolvedAt: null },
      { id: 'RPT-2044', reporterId: 'u-1111', targetId: 'u-1405', reason: 'Taciz', details: 'Israrlı mesajlar ve rahatsız edici davranışlar.', gameId: 'saltwater', status: 'resolved', createdAt: daysAgo(2), resolution: 'Kullanıcı uyarıldı ve sohbet erişimi 7 gün kısıtlandı.', resolvedAt: daysAgo(1.5) },
      { id: 'RPT-2045', reporterId: 'u-1200', targetId: 'u-1500', reason: 'Uygunsuz kullanıcı adı', details: 'Kullanıcı adı topluluk kurallarına uygun değil.', gameId: null, status: 'dismissed', createdAt: daysAgo(4), resolution: 'İnceleme sonrası kural ihlali bulunmadı.', resolvedAt: daysAgo(3.5) },
      { id: 'RPT-2046', reporterId: 'u-1300', targetId: 'u-1600', reason: 'Dolandırıcılık', details: 'Ödül vaadiyle başka oyuncuların hesap bilgilerini istemeye çalışıyor.', gameId: 'donercim-3d', status: 'resolved', createdAt: daysAgo(6), resolution: 'Hesap kalıcı olarak kapatıldı.', resolvedAt: daysAgo(5) }
    ];

    function nameOf(id) {
      const u = users.find((x) => x.id === id);
      return u ? u.name : 'Bilinmeyen';
    }

    const activity = [
      { icon: 'crown', text: 'Elif Kaya Plus planına yükseldi.', ts: hoursAgo(1) },
      { icon: 'gift', text: nameOf('u-1102') + ' “Haftanın Yıldızı” ödülünü aldı.', ts: hoursAgo(2) },
      { icon: 'calendar', text: '“Kış XP Maratonu” etkinliği yayına alındı.', ts: hoursAgo(3) },
      { icon: 'flag', text: 'Yeni bir şikâyet incelemeye alındı (RPT-2043).', ts: hoursAgo(5) },
      { icon: 'gamepad', text: '“Project Abyss” bugün en çok oynanan oyun oldu.', ts: hoursAgo(8) },
      { icon: 'users', text: '12 yeni oyuncu topluluğa katıldı.', ts: hoursAgo(12) },
      { icon: 'megaphone', text: '“Kış etkinlikleri başladı” duyurusu yayınlandı.', ts: daysAgo(3) },
      { icon: 'star', text: 'Ultimate üyelere özel Altın Çerçeve ödülü eklendi.', ts: daysAgo(4) }
    ];

    const grants = [
      { id: 'g1', userId: 'u-1102', userName: nameOf('u-1102'), reward: '500 XP', note: 'Kış XP Maratonu ödülü', date: hoursAgo(2) },
      { id: 'g2', userId: 'u-1234', userName: nameOf('u-1234'), reward: 'Haftanın Yıldızı rozeti', note: 'Haftalık premium ödül', date: daysAgo(1) },
      { id: 'g3', userId: 'u-1412', userName: nameOf('u-1412'), reward: '30 gün Plus', note: 'Topluluk katkısı', date: daysAgo(2) },
      { id: 'g4', userId: 'u-1888', userName: nameOf('u-1888'), reward: 'Turnuva Şampiyonu rozeti', note: 'Override Turnuvası', date: daysAgo(4) }
    ];

    return {
      version: 1,
      currentUserId: 'u-me',
      users,
      plans: defaultPlans(),
      rewards: defaultRewards(),
      invoices,
      subscriptions,
      events,
      announcements,
      reports,
      activity,
      grants,
      dismissedAnnouncements: [],
      catalog: { hidden: [], customGames: [], edits: {}, categories: null },
      analytics: {
        weeklyPlays: [420, 515, 478, 602, 688, 755, 812],
        gamePlays: {
          'project-abyss': 1840, 'saltwater': 1620, 'override-fps': 1490, 'primal-survival': 1210,
          'island-royale': 980, 'donercim-3d': 860, 'pc-tycoon-3d': 740, 'formula-racer': 720,
          'voxel-haven': 610, 'grand-drive': 560, 'blacktide': 480, 'snow-racers-extreme': 450,
          'celik-ufuk': 430, 'playground': 410, 'whitepass-4x4': 390, 'aevum': 370, 'tra': 620,
          'black-rain': 350, 'project-extreme-terrain': 330
        }
      },
      meta: { invoiceSeq: 1043 }
    };
  }

  /* ------------------------------ Durum Yükleme / Kaydetme ------------------------------ */
  let state = null;

  function normalizeState(raw) {
    if (!raw || !Array.isArray(raw.users) || !raw.users.length) return createInitialState();
    raw.version = 1;
    raw.currentUserId = raw.currentUserId || 'u-me';
    ['plans', 'rewards', 'invoices', 'subscriptions', 'events', 'announcements', 'reports', 'activity', 'grants'].forEach((k) => {
      if (!Array.isArray(raw[k])) raw[k] = [];
    });
    if (!raw.plans.length) raw.plans = defaultPlans();
    if (!raw.rewards.length) raw.rewards = defaultRewards();
    raw.catalog = (raw.catalog && typeof raw.catalog === 'object') ? raw.catalog : { hidden: [], customGames: [], edits: {}, categories: null };
    if (!Array.isArray(raw.catalog.hidden)) raw.catalog.hidden = [];
    if (!Array.isArray(raw.catalog.customGames)) raw.catalog.customGames = [];
    if (!raw.catalog.edits || typeof raw.catalog.edits !== 'object') raw.catalog.edits = {};
    if (!Array.isArray(raw.dismissedAnnouncements)) raw.dismissedAnnouncements = [];
    raw.analytics = (raw.analytics && typeof raw.analytics === 'object') ? raw.analytics : {};
    if (!Array.isArray(raw.analytics.weeklyPlays)) raw.analytics.weeklyPlays = [420, 515, 478, 602, 688, 755, 812];
    if (!raw.analytics.gamePlays || typeof raw.analytics.gamePlays !== 'object') raw.analytics.gamePlays = {};
    raw.meta = (raw.meta && typeof raw.meta === 'object') ? raw.meta : {};
    if (!Number.isFinite(Number(raw.meta.invoiceSeq))) raw.meta.invoiceSeq = 1043;

    let me = raw.users.find((u) => u.id === raw.currentUserId);
    if (!me) { me = raw.users[0]; raw.currentUserId = me.id; }
    raw.users.forEach((u) => { u.current = u.id === raw.currentUserId; });
    ['friendIds', 'incoming', 'outgoing', 'blocked', 'joinedEvents', 'playedGames'].forEach((k) => {
      if (!Array.isArray(me[k])) me[k] = [];
    });
    if (!me.rewardClaims || typeof me.rewardClaims !== 'object') me.rewardClaims = {};
    if (!Array.isArray(me.customBadges)) me.customBadges = [];
    if (!me.perGameSeconds || typeof me.perGameSeconds !== 'object') me.perGameSeconds = {};
    if (!Number.isFinite(Number(me.totalGames))) me.totalGames = 0;
    if (!Number.isFinite(Number(me.totalSeconds))) me.totalSeconds = 0;
    if (!Number.isFinite(Number(me.xp))) me.xp = 0;
    if (!me.planId) me.planId = 'free';
    return raw;
  }

  function saveState() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      if (window.console && console.warn) console.warn('[Gameverse] Veri kaydedilemedi:', err);
    }
  }

  function loadState() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw || raw.version !== 1) {
      state = createInitialState();
      saveState();
    } else {
      state = normalizeState(raw);
    }
    const me = currentUserRaw();
    if (me) me.lastSeenAt = nowIso();
  }

  function currentUserRaw() {
    if (!state) return null;
    return state.users.find((u) => u.id === state.currentUserId) || state.users[0] || null;
  }
  function currentUser() { return currentUserRaw(); }
  function getUserById(id) { return state.users.find((u) => u.id === id) || null; }
  function getPlan(planId) {
    return state.plans.find((p) => p.id === planId) ||
      { id: planId || 'free', name: 'Free', tag: 'Başlangıç', price: 0, period: 'ay', icon: 'gamepad', color: '#a4accb', desc: '', features: [] };
  }
  function isPaidPlan(plan) { return !!plan && plan.id !== 'free' && Number(plan.price) > 0; }

  /* ------------------------------ Premium Durumu ------------------------------ */
  function premiumInfo(user) {
    const plan = getPlan(user && user.planId);
    const paid = isPaidPlan(plan);
    if (!paid) {
      return { active: false, paid: false, expired: false, plan, status: 'free', daysLeft: 0, end: null };
    }
    const end = toDate(user.renewsAt);
    const active = !!end && end.getTime() > Date.now();
    if (active) {
      return {
        active: true, paid: true, expired: false, plan, status: 'active', end,
        daysLeft: Math.max(1, Math.ceil((end.getTime() - Date.now()) / DAY))
      };
    }
    return { active: false, paid: true, expired: true, plan, status: 'expired', end, daysLeft: 0 };
  }
  function isPremiumActive(user) { return premiumInfo(user).active; }

  function planCssClass(planId) {
    if (planId === 'plus') return 'is-plus';
    if (planId === 'ultimate') return 'is-ultimate';
    return '';
  }
  function planCardModifier(planId) {
    if (planId === 'plus') return ' gv-plan--plus';
    if (planId === 'ultimate') return ' gv-plan--ultimate';
    return '';
  }
  function planChip(planId) {
    const plan = getPlan(planId);
    let cls = 'gv-chip';
    if (plan.id === 'plus') cls += ' plus';
    else if (plan.id === 'ultimate') cls += ' ultra';
    else if (plan.id === 'free') cls += '';
    else cls += ' info';
    return '<span class="' + cls + '">' + esc(plan.name) + '</span>';
  }
  function planOptions(selectedId) {
    return state.plans.map((p) =>
      '<option value="' + esc(p.id) + '"' + (p.id === selectedId ? ' selected' : '') + '>' +
      esc(p.name) + ' · ' + (Number(p.price) > 0 ? fmtMoney(p.price) + '/' + esc(p.period || 'ay') : 'Ücretsiz') +
      '</option>'
    ).join('');
  }

  /* ------------------------------ Katalog (Admin tarafından yönetilir) ------------------------------ */
  function storedCategories() {
    if (!Array.isArray(state.catalog.categories) || !state.catalog.categories.length) {
      state.catalog.categories = BASE_CATEGORIES.map((c) => Object.assign({}, c));
    }
    return state.catalog.categories;
  }
  function getCategories() {
    const fixedDiscover = BASE_CATEGORIES.filter((c) => c.group === 'discover').map((c) => Object.assign({}, c));
    const stored = (Array.isArray(state.catalog.categories) && state.catalog.categories.length)
      ? state.catalog.categories
      : BASE_CATEGORIES;
    const genres = stored.filter((c) => c.group === 'genres').map((c) => Object.assign({}, c));
    return fixedDiscover.concat(genres);
  }
  function getAllCatalogGames() {
    const edits = state.catalog.edits || {};
    const map = new Map();
    BASE_GAMES.forEach((base) => {
      const patch = edits[base.id];
      map.set(base.id, Object.assign(clone(base), patch ? clone(patch) : {}));
    });
    (state.catalog.customGames || []).forEach((custom) => {
      const patch = edits[custom.id];
      map.set(custom.id, Object.assign(clone(custom), patch ? clone(patch) : {}));
    });
    return Array.from(map.values());
  }
  function normalizeGameForApp(game) {
    const g = Object.assign({}, game);
    g.title = g.title || 'İsimsiz Oyun';
    g.subtitle = g.subtitle || '';
    g.genres = Array.isArray(g.genres) ? g.genres.slice() : [];
    if (!g.genres.length) g.genres = ['action'];
    g.primaryGenre = g.primaryGenre || 'Oyun';
    g.genreLabel = g.genreLabel || g.primaryGenre;
    g.tagline = g.tagline || '';
    g.description = g.description || g.tagline || '';
    g.tags = Array.isArray(g.tags) && g.tags.length ? g.tags.slice() : ['3D', g.primaryGenre, 'Tarayıcı'];
    g.features = Array.isArray(g.features) && g.features.length ? g.features.slice() : ['Tarayıcıda tek tıkla oynanır', 'İlerleme bu cihazda saklanır'];
    g.controls = Array.isArray(g.controls) && g.controls.length ? g.controls.slice() : [{ keys: ['Fare', 'Klavye'], label: 'Oyun kontrolleri' }];
    g.icon = g.icon || 'gamepad';
    g.accent = g.accent || '#7c5cff';
    g.accent2 = g.accent2 || '#34d3ff';
    g.cover = g.cover || 'assets/img/screens/project-abyss.jpg';
    g.heroPos = g.heroPos || '50% 50%';
    g.badge = g.badge || (g.isNew ? 'Yeni' : 'Oyun');
    g.version = g.version || 'v1.0';
    g.players = g.players || 'Tek Oyunculu';
    g.engine = g.engine || 'Web';
    g.url = g.url || 'games/';
    g.tip = g.tip || 'İyi eğlenceler!';
    g.keywords = g.keywords || [g.title, g.subtitle, g.primaryGenre, g.genreLabel, g.tagline, g.description].join(' ');
    g.rank = Number(g.rank) || 50;
    g.isNew = !!g.isNew;
    g.featured = !!g.featured;
    g.fileOk = g.fileOk !== false;
    return g;
  }
  function getPublishedGames() {
    const hidden = new Set(state.catalog.hidden || []);
    return getAllCatalogGames().filter((g) => !hidden.has(g.id)).map(normalizeGameForApp);
  }
  function isGameHidden(id) { return (state.catalog.hidden || []).indexOf(id) !== -1; }
  function isCustomGame(id) { return (state.catalog.customGames || []).some((g) => g.id === id); }

  function applyCatalog() {
    window.TDZ_CATEGORIES = getCategories();
    window.TDZ_GAMES = getPublishedGames();
    const publishedIds = new Set(window.TDZ_GAMES.map((g) => g.id));
    window.TDZ_COLLECTIONS = BASE_COLLECTIONS.map((c) => Object.assign({}, c, {
      games: (c.games || []).filter((id) => publishedIds.has(id))
    })).filter((c) => c.games.length);
  }
  function applyAndRefreshCatalog() {
    applyCatalog();
    if (window.TDZApp && typeof window.TDZApp.refreshCatalog === 'function') window.TDZApp.refreshCatalog();
  }

  /* ------------------------------ Başarımlar / Rozetler / Etkinlikler ------------------------------ */
  const ACHIEVEMENT_DEFS = [
    { id: 'first', title: 'İlk Adım', desc: 'İlk oyununu oyna.', icon: 'play', target: 1, value: (u) => u.totalGames },
    { id: 'explorer', title: 'Kaşif', desc: '3 farklı oyun dene.', icon: 'compass', target: 3, value: (u) => u.playedGames.length },
    { id: 'collector', title: 'Koleksiyoncu', desc: '6 farklı oyun dene.', icon: 'grid', target: 6, value: (u) => u.playedGames.length },
    { id: 'master', title: 'Oyun Ustası', desc: 'Katalogdaki tüm oyunları oyna.', icon: 'trophy', target: () => Math.max(1, window.TDZ_GAMES.length), value: (u) => u.playedGames.length },
    { id: 'marathon', title: 'Maratoncu', desc: 'Toplam 1 saat oyna.', icon: 'clock', target: 3600, value: (u) => u.totalSeconds, unit: 'time' },
    { id: 'dedicated', title: 'Adanmış Oyuncu', desc: '25 oyun oturumu tamamla.', icon: 'fire', target: 25, value: (u) => u.totalGames },
    { id: 'social', title: 'Sosyal Kelebek', desc: '3 arkadaş edin.', icon: 'users', target: 3, value: (u) => u.friendIds.length },
    { id: 'premium', title: 'Premium Üye', desc: 'Aktif bir Plus veya Ultimate üyeliğe sahip ol.', icon: 'crown', target: 1, value: (u) => premiumInfo(u).active ? 1 : 0 },
    { id: 'event', title: 'Etkinlik Avcısı', desc: 'Bir etkinliğe katıl.', icon: 'calendar', target: 1, value: (u) => u.joinedEvents.length },
    { id: 'level5', title: 'Yükselen Yıldız', desc: 'Seviye 5’e ulaş.', icon: 'zap', target: 5, value: (u) => levelFromXp(u.xp).level }
  ];
  function getAchievements(user) {
    return ACHIEVEMENT_DEFS.map((def) => {
      const target = typeof def.target === 'function' ? def.target(user) : def.target;
      const rawValue = Math.max(0, Number(def.value(user)) || 0);
      const value = Math.min(rawValue, target);
      const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
      return {
        id: def.id, title: def.title, desc: def.desc, icon: def.icon, target, value, rawValue, pct,
        earned: rawValue >= target, progressText: def.unit === 'time' ? fmtDuration(value) + ' / ' + fmtDuration(target) : value + ' / ' + target
      };
    });
  }
  function earnedAchievementSet(user) {
    return new Set(getAchievements(user).filter((a) => a.earned).map((a) => a.id));
  }
  function getBadges(user) {
    const published = Math.max(1, window.TDZ_GAMES.length);
    const defs = [
      { name: 'İlk Adım', icon: 'play', earned: user.totalGames >= 1 },
      { name: 'Kaşif', icon: 'compass', earned: user.playedGames.length >= 3 },
      { name: 'Koleksiyoncu', icon: 'grid', earned: user.playedGames.length >= 6 },
      { name: 'Usta Oyuncu', icon: 'trophy', earned: user.playedGames.length >= published },
      { name: 'Sosyal', icon: 'users', earned: user.friendIds.length >= 3 },
      { name: 'VIP Üye', icon: 'crown', earned: premiumInfo(user).active, vip: true },
      { name: 'Etkinlik Avcısı', icon: 'calendar', earned: user.joinedEvents.length >= 1 },
      { name: 'Yükselen Yıldız', icon: 'zap', earned: levelFromXp(user.xp).level >= 5 }
    ];
    const out = [];
    const byName = new Map();
    defs.forEach((b) => { const item = Object.assign({}, b, { vip: !!b.vip }); out.push(item); byName.set(norm(b.name), item); });
    (user.customBadges || []).forEach((raw) => {
      const cb = typeof raw === 'string' ? { name: raw, icon: 'award' } : raw;
      if (!cb || !cb.name) return;
      const key = norm(cb.name);
      const existing = byName.get(key);
      if (existing) {
        existing.earned = true;
        existing.custom = true;
        existing.icon = cb.icon || existing.icon || 'award';
        existing.vip = cb.vip !== false;
      } else {
        const item = { name: cb.name, icon: cb.icon || 'award', earned: true, custom: true, vip: cb.vip !== false };
        out.push(item);
        byName.set(key, item);
      }
    });
    return out;
  }
  function awardBadge(user, name, iconName, vipFlag) {
    const clean = String(name || '').trim();
    if (!clean) return false;
    const existing = getBadges(user).find((b) => norm(b.name) === norm(clean));
    if (existing && existing.earned) return false;
    if (!Array.isArray(user.customBadges)) user.customBadges = [];
    user.customBadges.push({ name: clean, icon: iconName || 'award', vip: vipFlag !== false });
    return true;
  }

  function eventStatus(ev) {
    if (!ev || !ev.active) return 'disabled';
    const now = Date.now();
    const start = toDate(ev.startsAt);
    const end = toDate(ev.endsAt);
    if (start && now < start.getTime()) return 'upcoming';
    if (end && now > end.getTime()) return 'ended';
    return 'active';
  }
  function eventStatusMeta(ev) {
    const s = eventStatus(ev);
    if (s === 'active') return { label: 'Aktif', cls: 'ok' };
    if (s === 'upcoming') return { label: 'Yaklaşan', cls: 'info' };
    if (s === 'ended') return { label: 'Sona erdi', cls: '' };
    return { label: 'Devre dışı', cls: 'bad' };
  }
  function eventGameTitle(gameId) {
    if (!gameId) return 'Tüm Oyunlar';
    const g = getPublishedGames().find((x) => x.id === gameId);
    return g ? g.title : 'Genel';
  }

  function logActivity(iconName, text) {
    if (!Array.isArray(state.activity)) state.activity = [];
    state.activity.unshift({ icon: iconName || 'info', text: String(text || ''), ts: nowIso() });
    if (state.activity.length > 40) state.activity.length = 40;
  }
  function nextInvoiceId() {
    const seq = (Number(state.meta.invoiceSeq) || 1043) + 1;
    state.meta.invoiceSeq = seq;
    return 'INV-' + new Date().getFullYear() + '-' + seq;
  }

  /* ------------------------------ Paket Değiştirme / Abonelik İşlemleri ------------------------------ */
  let pendingPlanId = null;

  function findPlan(planId) { return state.plans.find((p) => p.id === planId) || null; }

  function changePlanForUser(user, planId, opts) {
    const plan = findPlan(planId);
    if (!user || !plan) return { changed: false, message: 'Paket bulunamadı.' };
    const info = premiumInfo(user);
    const alreadyCurrent = user.planId === plan.id && (plan.id === 'free' || info.active);
    if (alreadyCurrent) return { changed: false, message: 'Bu plan zaten aktif.' };
    const options = opts || {};
    const now = nowIso();
    const paid = isPaidPlan(plan);

    state.subscriptions.forEach((sub) => {
      if (sub.userId === user.id && sub.status === 'active') {
        sub.status = paid ? 'changed' : 'cancelled';
        sub.endedAt = now;
        sub.autoRenew = false;
      }
    });

    user.planId = plan.id;
    user.planStartAt = now;

    if (paid) {
      user.autoRenew = true;
      user.renewsAt = new Date(Date.now() + 30 * DAY).toISOString();
      let invoiceId = null;
      if (options.invoice !== false) {
        invoiceId = nextInvoiceId();
        state.invoices.unshift({
          id: invoiceId, userId: user.id, planId: plan.id, planName: plan.name,
          amount: Number(plan.price), date: now, status: 'paid', period: 'Aylık',
          method: options.method || user.paymentMethod || 'Demo Kart •••• 4242'
        });
      }
      state.subscriptions.unshift({
        id: uid('SUB'), userId: user.id, planId: plan.id, planName: plan.name,
        amount: Number(plan.price), startedAt: now, renewsAt: user.renewsAt,
        endedAt: null, status: 'active', autoRenew: true, invoiceId
      });
      logActivity('crown', user.name + ' ' + plan.name + ' planına geçti.');
    } else {
      user.autoRenew = false;
      user.renewsAt = null;
      state.subscriptions.unshift({
        id: uid('SUB'), userId: user.id, planId: plan.id, planName: plan.name,
        amount: 0, startedAt: now, renewsAt: null, endedAt: now,
        status: 'cancelled', autoRenew: false, invoiceId: null
      });
      logActivity('crown', user.name + ' ücretsiz plana geçti.');
    }

    saveState();
    refreshUi();
    return {
      changed: true,
      message: paid
        ? plan.name + ' planı aktifleştirildi — 30 gün geçerli.'
        : 'Ücretsiz plana geçildi.'
    };
  }

  function grantPremiumDays(user, days) {
    if (!user) return { ok: false, message: 'Kullanıcı bulunamadı.' };
    const addDays = Math.max(1, Math.floor(Number(days) || 0));
    const now = Date.now();
    const info = premiumInfo(user);

    if (!info.paid) {
      const targetPlan = state.plans.find((p) => p.id === 'plus' && isPaidPlan(p)) ||
        state.plans.find((p) => isPaidPlan(p)) || getPlan('plus');
      state.subscriptions.forEach((sub) => {
        if (sub.userId === user.id && sub.status === 'active') {
          sub.status = 'changed'; sub.endedAt = nowIso(); sub.autoRenew = false;
        }
      });
      user.planId = targetPlan.id;
      user.planStartAt = nowIso();
      user.renewsAt = new Date(now + addDays * DAY).toISOString();
      user.autoRenew = false;
      state.subscriptions.unshift({
        id: uid('SUB'), userId: user.id, planId: targetPlan.id, planName: targetPlan.name,
        amount: 0, startedAt: nowIso(), renewsAt: user.renewsAt, endedAt: null,
        status: 'active', autoRenew: false, invoiceId: null
      });
      logActivity('gift', user.name + ' kullanıcısına ' + addDays + ' gün ' + targetPlan.name + ' hediye edildi.');
      return { ok: true, planName: targetPlan.name, message: user.name + ' için ' + addDays + ' gün ' + targetPlan.name + ' tanımlandı.' };
    }

    const base = Math.max(now, user.renewsAt ? new Date(user.renewsAt).getTime() : now);
    user.renewsAt = new Date(base + addDays * DAY).toISOString();
    const activeSub = state.subscriptions.find((s) => s.userId === user.id && s.status === 'active');
    if (activeSub) activeSub.renewsAt = user.renewsAt;
    logActivity('gift', user.name + ' kullanıcısının ' + info.plan.name + ' üyeliği ' + addDays + ' gün uzatıldı.');
    return { ok: true, planName: info.plan.name, message: user.name + ' üyeliği ' + addDays + ' gün uzatıldı.' };
  }

  function toggleAutoRenewForUser(user) {
    if (!user) return { ok: false, message: 'Kullanıcı bulunamadı.' };
    const info = premiumInfo(user);
    if (!info.paid) return { ok: false, message: 'Bu kullanıcının premium paketi yok.' };
    user.autoRenew = !user.autoRenew;
    const activeSub = state.subscriptions.find((s) => s.userId === user.id && s.status === 'active');
    if (activeSub) activeSub.autoRenew = user.autoRenew;
    logActivity('refresh', user.name + ' için otomatik yenileme ' + (user.autoRenew ? 'açıldı' : 'kapatıldı') + '.');
    saveState();
    refreshUi();
    return { ok: true, message: 'Otomatik yenileme ' + (user.autoRenew ? 'açıldı' : 'kapatıldı') + '.' };
  }

  function cancelSubscriptionForUser(user) {
    if (!user) return false;
    const info = premiumInfo(user);
    if (!info.paid) {
      if (window.TDZApp) window.TDZApp.toast('Bu kullanıcı zaten ücretsiz planda.', 'info');
      return false;
    }
    const isMe = user.id === state.currentUserId;
    const ok = window.confirm(isMe
      ? 'Aboneliğini iptal etmek istediğine emin misin? Premium ayrıcalıkların hemen sona erer ve ücretsiz plana geçersin.'
      : user.name + ' kullanıcısının ' + info.plan.name + ' aboneliği iptal edilsin mi? Kullanıcı ücretsiz plana geçirilecek.');
    if (!ok) return false;
    const res = changePlanForUser(user, 'free', { source: 'cancel' });
    if (res.changed && window.TDZApp) {
      window.TDZApp.toast(isMe ? 'Abonelik iptal edildi. Ücretsiz plana geçtin.' : user.name + ' üyeliği iptal edildi.', 'crown');
    }
    return res.changed;
  }

  function getPlanDistribution() {
    const counts = new Map();
    state.plans.forEach((p) => counts.set(p.id, 0));
    state.users.forEach((u) => {
      const info = premiumInfo(u);
      const key = info.active ? info.plan.id : 'free';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return state.plans.map((p) => ({ plan: p, count: counts.get(p.id) || 0 }));
  }
  function getActivePremiumCount() {
    return state.users.filter((u) => premiumInfo(u).active).length;
  }
  function getMonthlyRevenue() {
    return state.users.reduce((sum, u) => {
      const info = premiumInfo(u);
      return sum + (info.active ? Number(info.plan.price) || 0 : 0);
    }, 0);
  }

  /* ------------------------------ Duyurular ------------------------------ */
  function activeAnnouncements() {
    return state.announcements.filter((a) => a.active).slice().sort((a, b) => {
      const pin = Number(!!b.pinned) - Number(!!a.pinned);
      if (pin !== 0) return pin;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }
  function renderAnnouncementBar() {
    const bar = $('#announcementBar');
    if (!bar) return;
    const list = activeAnnouncements().filter((a) => state.dismissedAnnouncements.indexOf(a.id) === -1);
    if (!list.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    const a = list[0];
    bar.hidden = false;
    bar.innerHTML = '<div class="gv-announce-inner">' +
      '<span class="gv-announce-ico">' + icon('megaphone') + '</span>' +
      '<div class="gv-announce-text"><span class="gv-announce-tag">' + esc(a.tag || 'DUYURU') + '</span>' +
      '<b>' + esc(a.title) + '</b> ' + esc(a.text) + '</div>' +
      '<button class="gv-announce-x" type="button" data-gv-action="dismiss-announce" data-id="' + esc(a.id) + '" aria-label="Duyuruyu kapat" title="Kapat">' + icon('close') + '</button>' +
      '</div>';
  }
  function dismissAnnouncement(id) {
    if (!id) return;
    if (state.dismissedAnnouncements.indexOf(id) === -1) state.dismissedAnnouncements.push(id);
    saveState();
    renderAnnouncementBar();
  }

  /* ------------------------------ Üst Bar / Plan Kartları ------------------------------ */
  function syncTopbar() {
    const me = currentUser();
    if (!me) return;
    const info = premiumInfo(me);
    const chip = $('#btnPlan');
    const label = $('#planChipLabel');
    if (chip) {
      chip.classList.toggle('is-plus', info.active && info.plan.id === 'plus');
      chip.classList.toggle('is-ultimate', info.active && info.plan.id === 'ultimate');
      if (label) label.textContent = info.active ? info.plan.name : (info.expired ? 'Planı Yenile' : 'Planlar');
      chip.title = info.active ? info.plan.name + ' üyelik · planları yönet' : 'Üyelik planları';
    }
    const accBtn = $('#btnAccount');
    if (accBtn) {
      accBtn.classList.toggle('is-plus', info.active && info.plan.id === 'plus');
      accBtn.classList.toggle('is-ultimate', info.active && info.plan.id === 'ultimate');
      accBtn.title = 'Hesabım ve premium kullanıcı panelim';
    }
    const avatar = $('#accountAvatar');
    if (avatar) avatar.textContent = String(me.name || '?').trim().charAt(0).toLocaleUpperCase('tr');
    const accLabel = $('.account-label');
    if (accLabel) accLabel.textContent = String(me.name || 'Hesabım').trim().split(/\s+/)[0] || 'Hesabım';

    const friends = (me.friendIds || []).filter((id) => !!getUserById(id));
    const incoming = (me.incoming || []).filter((id) => !!getUserById(id));
    const friendsBtn = $('#btnFriends');
    const count = $('#friendsTopCount');
    if (count) count.textContent = String(friends.length);
    if (friendsBtn) {
      friendsBtn.classList.toggle('has-req', incoming.length > 0);
      friendsBtn.title = friends.length + ' arkadaş' + (incoming.length ? ' · ' + incoming.length + ' yeni istek' : '');
      friendsBtn.setAttribute('aria-label', 'Arkadaşlarım: ' + friends.length + ' arkadaş' + (incoming.length ? ', ' + incoming.length + ' bekleyen istek' : ''));
    }
  }

  function planCardHtml(plan) {
    const me = currentUser();
    const info = premiumInfo(me);
    const paid = isPaidPlan(plan);
    const isCurrent = me.planId === plan.id && (plan.id === 'free' || info.active);
    const features = Array.isArray(plan.features) && plan.features.length ? plan.features : ['Temel özellikler'];
    let cta = '';
    if (isCurrent) {
      cta = '<button class="btn ghost block" type="button" disabled>Mevcut Planın</button>';
      if (paid && info.active) cta += '<button class="link-btn" type="button" data-gv-action="open-account">Aboneliği Yönet</button>';
    } else if (paid) {
      const label = me.planId === plan.id ? 'Üyeliği Yenile' : (info.active ? 'Bu Plana Geç' : 'Planı Seç');
      cta = '<button class="btn ' + (plan.id === 'ultimate' ? 'gold' : 'primary') + ' block" type="button" data-gv-action="choose-plan" data-plan="' + esc(plan.id) + '">' +
        esc(label) + ' ' + icon('arrow-right') + '</button>';
    } else {
      cta = '<button class="btn ghost block" type="button" data-gv-action="choose-plan" data-plan="' + esc(plan.id) + '">Ücretsiz Plana Geç</button>';
    }
    return '<article class="gv-plan' + planCardModifier(plan.id) + (isCurrent ? ' is-current' : '') + '" style="--pa:' + esc(plan.color || '#a78bfa') + '">' +
      '<div class="gv-plan-top">' +
        '<span class="gv-plan-ico">' + icon(plan.icon || 'crown') + '</span>' +
        '<span class="gv-plan-tag">' + esc(plan.tag || 'Paket') + '</span>' +
      '</div>' +
      '<h3 class="gv-plan-name">' + esc(plan.name) + '</h3>' +
      '<p class="gv-plan-desc">' + esc(plan.desc || '') + '</p>' +
      '<div class="gv-plan-price"><b>' + fmtMoney(plan.price) + '</b><span>/ ' + esc(plan.period || 'ay') + '</span></div>' +
      '<ul class="gv-plan-feats">' + features.map((f) => '<li>' + icon('check') + '<span>' + esc(f) + '</span></li>').join('') + '</ul>' +
      '<div class="gv-plan-cta-wrap">' + cta + '</div>' +
    '</article>';
  }

  function renderHomePlans() {
    const section = $('#plansSection');
    const grid = $('#homePlans');
    if (!section || !grid) return;
    section.hidden = false;
    const pill = $('#plansCountPill');
    if (pill) pill.textContent = state.plans.length + ' plan';
    grid.innerHTML = state.plans.map(planCardHtml).join('');
  }
  function renderPlansModal() {
    const grid = $('#plansModalGrid');
    if (!grid) return;
    grid.innerHTML = state.plans.map(planCardHtml).join('');
  }
  function openPlansModal() {
    renderPlansModal();
    if (window.TDZApp) window.TDZApp.openModal('plansModal');
  }

  function openPlanConfirm(planId) {
    const plan = findPlan(planId);
    if (!plan || !window.TDZApp) return;
    pendingPlanId = planId;
    const me = currentUser();
    const info = premiumInfo(me);
    const paid = isPaidPlan(plan);
    const isFree = !paid;
    const isRenew = paid && me.planId === plan.id;
    const title = isFree
      ? 'Ücretsiz plana dönülsün mü?'
      : (isRenew ? plan.name + ' üyeliği yenilensin mi?' : plan.name + ' planına geçilsin mi?');
    let note;
    if (isFree) {
      note = 'Premium ayrıcalıkların dönem sonunu beklemeden hemen kapatılır ve ücretsiz plana geçersin.';
    } else if (info.active && !isRenew) {
      note = 'Yeni plan 30 günlük dönem olarak hemen başlar; mevcut aboneliğin sona erer ve yeni fatura geçmişe eklenir.';
    } else {
      note = 'Demo ödeme: kart bilgisi istenmez ve hiçbir ücret tahsil edilmez. Seçim bu cihazda saklanır; fatura ve abonelik kaydı geçmişe eklenir.';
    }
    const features = (plan.features || []).slice(0, 5);
    const body = $('#planConfirmBody');
    if (!body) return;
    body.innerHTML = '<div class="gv-confirm-inner" style="--pa:' + esc(plan.color || '#a78bfa') + '">' +
      '<span class="gv-confirm-ico">' + icon(plan.icon || 'crown') + '</span>' +
      '<h3 id="planConfirmTitle">' + esc(title) + '</h3>' +
      '<div class="gv-confirm-price"><b>' + fmtMoney(plan.price) + '</b><span>/ ' + esc(plan.period || 'ay') + '</span></div>' +
      '<p class="gv-confirm-note" style="margin:0 0 8px">' + esc(plan.desc || '') + '</p>' +
      (features.length ? '<ul class="gv-confirm-list">' + features.map((f) => '<li>' + icon('check') + '<span>' + esc(f) + '</span></li>').join('') + '</ul>' : '') +
      '<p class="gv-confirm-note">' + esc(note) + '</p>' +
      '<div class="gv-confirm-actions">' +
        '<button class="btn ghost" type="button" data-close-modal="planConfirmModal">Vazgeç</button>' +
        '<button class="btn ' + (isFree ? 'ghost' : 'primary') + '" type="button" data-gv-action="confirm-plan">' + (isFree ? 'Ücretsiz Plana Geç' : 'Onayla ve Başlat') + '</button>' +
      '</div>' +
    '</div>';
    window.TDZApp.openModal('planConfirmModal');
  }

  function confirmPendingPlan() {
    if (!pendingPlanId) { if (window.TDZApp) window.TDZApp.closeModal('planConfirmModal'); return; }
    const planId = pendingPlanId;
    pendingPlanId = null;
    const me = currentUser();
    const res = changePlanForUser(me, planId, { source: 'user' });
    if (window.TDZApp) window.TDZApp.closeModal('planConfirmModal');
    if (res.changed) {
      if (window.TDZApp) window.TDZApp.toast(res.message, 'crown');
      openAccount();
    } else if (res.message && window.TDZApp) {
      window.TDZApp.toast(res.message, 'info');
    }
  }

  /* ------------------------------ Hesabım / Premium Kullanıcı Paneli ------------------------------ */
  function claimRewardState(user, reward) {
    const info = premiumInfo(user);
    const eligible = info.active && Array.isArray(reward.plans) && reward.plans.indexOf(user.planId) !== -1;
    const last = toDate(user.rewardClaims && user.rewardClaims[reward.id]);
    const cooldown = Math.max(0, Number(reward.cooldownHours) || 0);
    let ready = false;
    let cooldownText = '';
    if (!last) {
      ready = true;
    } else if (cooldown <= 0) {
      ready = false;
      cooldownText = 'Alındı';
    } else {
      const left = cooldown * HOUR - (Date.now() - last.getTime());
      if (left <= 0) {
        ready = true;
      } else {
        const totalMinutes = Math.ceil(left / MINUTE);
        const h = Math.floor(totalMinutes / 60);
        const m = totalMinutes % 60;
        cooldownText = (h > 0 ? h + ' sa' + (m ? ' ' + m + ' dk' : '') : m + ' dk') + ' sonra';
      }
    }
    return { eligible, ready: eligible && ready, cooldownText, claimedOnce: !!last };
  }

  function subStatusMeta(status) {
    if (status === 'active') return { label: 'Devam ediyor', cls: 'ok' };
    if (status === 'renewed') return { label: 'Yenilendi', cls: 'info' };
    if (status === 'changed') return { label: 'Plan değişti', cls: '' };
    if (status === 'cancelled') return { label: 'İptal edildi', cls: 'bad' };
    if (status === 'expired') return { label: 'Süresi doldu', cls: 'warn' };
    return { label: status || '—', cls: '' };
  }

  function renderAccount() {
    const body = $('#accountBody');
    const me = currentUser();
    if (!body || !me) return;

    const info = premiumInfo(me);
    const plan = info.plan;
    const lp = levelProgress(me.xp);
    const achievements = getAchievements(me);
    const earnedAch = achievements.filter((a) => a.earned).length;
    const badges = getBadges(me);
    const earnedBadges = badges.filter((b) => b.earned).length;
    const friends = (me.friendIds || []).filter((id) => !!getUserById(id));
    const invoices = state.invoices.filter((i) => i.userId === me.id).slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const subs = state.subscriptions.filter((s) => s.userId === me.id).slice().sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());

    const statusLabel = info.active ? (me.autoRenew ? 'Aktif · Otomatik yenilenir' : 'Aktif · Yenileme kapalı') : (info.expired ? 'Süresi doldu' : 'Ücretsiz Plan');
    const statusCls = info.active ? 'ok' : (info.expired ? 'warn' : '');

    /* Üyelik kartı */
    let membershipBtns = '';
    if (info.active) {
      membershipBtns =
        '<button class="gv-btn" type="button" data-gv-action="open-plans">' + icon('crown') + 'Planları İncele</button>' +
        '<button class="gv-btn" type="button" data-gv-action="toggle-autorenew">' + icon('refresh') + (me.autoRenew ? 'Otomatik Yenilemeyi Kapat' : 'Otomatik Yenilemeyi Aç') + '</button>' +
        '<button class="gv-btn danger" type="button" data-gv-action="cancel-subscription">' + icon('ban') + 'Aboneliği İptal Et</button>';
    } else {
      membershipBtns = '<button class="gv-btn primary" type="button" data-gv-action="open-plans">' + icon('crown') + (info.expired ? 'Üyeliği Yenile' : 'Planları İncele') + '</button>';
    }

    const membershipHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('crown') + 'Premium Üyelik <small>' + esc(plan.name) + ' Paketi</small></h4>' +
        '<div class="gv-kv"><span>Üyelik Durumu</span><b class="' + statusCls + '">' + esc(statusLabel) + '</b></div>' +
        '<div class="gv-kv"><span>Paket</span><b>' + esc(plan.name) + (info.active ? '' : ' · pasif') + '</b></div>' +
        '<div class="gv-kv"><span>' + (info.active && !me.autoRenew ? 'Bitiş Tarihi' : 'Yenilenme Tarihi') + '</span><b>' +
          (isPaidPlan(plan) && me.renewsAt ? esc(fmtDate(me.renewsAt)) + (info.active ? ' · ' + info.daysLeft + ' gün kaldı' : '') : '—') + '</b></div>' +
        '<div class="gv-kv"><span>Abonelik Başlangıcı</span><b>' + (isPaidPlan(plan) ? esc(fmtDate(me.planStartAt)) : '—') + '</b></div>' +
        '<div class="gv-kv"><span>Aylık Ücret</span><b>' + (isPaidPlan(plan) ? esc(fmtMoney(plan.price)) + ' / ' + esc(plan.period || 'ay') : 'Ücretsiz') + '</b></div>' +
        '<div class="gv-kv"><span>Ödeme Yöntemi</span><b>' + (isPaidPlan(plan) ? esc(me.paymentMethod || 'Demo Kart') : '—') + '</b></div>' +
        '<div class="gv-kv"><span>Arkadaşlar</span><b>' + friends.length + ' arkadaş</b></div>' +
        '<div class="gv-btn-row">' + membershipBtns + '</div>' +
      '</div>';

    /* Etkinlik kartı */
    const myEvents = state.events
      .filter((ev) => ['active', 'upcoming'].indexOf(eventStatus(ev)) !== -1)
      .slice()
      .sort((a, b) => {
        const rank = { active: 0, upcoming: 1 };
        const diff = rank[eventStatus(a)] - rank[eventStatus(b)];
        if (diff !== 0) return diff;
        return new Date(a.endsAt || a.startsAt).getTime() - new Date(b.endsAt || b.startsAt).getTime();
      });
    const eventsHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('calendar') + 'Etkinlikler <small>' + myEvents.length + ' açık etkinlik</small></h4>' +
        (myEvents.length ? myEvents.map((ev) => {
          const st = eventStatus(ev);
          const meta = eventStatusMeta(ev);
          const joined = (me.joinedEvents || []).indexOf(ev.id) !== -1;
          const rewardBits = [];
          if (Number(ev.rewardXp) > 0) rewardBits.push('+' + fmtNumber(ev.rewardXp) + ' XP');
          if (ev.badge) rewardBits.push('“' + ev.badge + '” rozeti');
          let actionHtml;
          if (joined) actionHtml = '<span class="gv-chip ok">' + icon('check') + 'Katıldın</span>';
          else if (st === 'active') actionHtml = '<button class="gv-btn sm primary" type="button" data-gv-action="join-event" data-id="' + esc(ev.id) + '">Katıl</button>';
          else actionHtml = '<span class="gv-chip info">Yaklaşan</span>';
          return '<div class="gv-event-row' + (st === 'upcoming' ? ' is-upcoming' : '') + '">' +
            '<span class="dot"></span>' +
            '<div class="gv-event-body">' +
              '<b>' + esc(ev.title) + ' <span class="gv-chip ' + meta.cls + '">' + esc(meta.label) + '</span></b>' +
              '<span>' + esc(fmtDate(ev.startsAt)) + ' – ' + esc(fmtDate(ev.endsAt)) + ' · ' + esc(eventGameTitle(ev.gameId)) + (rewardBits.length ? ' · ' + esc(rewardBits.join(' + ')) : '') + '</span>' +
            '</div>' + actionHtml +
          '</div>';
        }).join('') : '<div class="gv-empty">Şu anda açık etkinlik yok. Yeni etkinlikler için duyuruları takip et.</div>') +
      '</div>';

    /* Başarımlar */
    const achHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('award') + 'Başarımlar <small>' + earnedAch + ' / ' + achievements.length + ' kazanıldı</small></h4>' +
        '<div class="gv-ach-grid">' + achievements.map((a) =>
          '<div class="gv-ach ' + (a.earned ? 'earned' : 'locked') + '">' +
            '<span class="ic">' + icon(a.icon) + '</span>' +
            '<div class="gv-ach-text"><b>' + esc(a.title) + '</b><span>' + esc(a.desc) + '</span></div>' +
            '<span class="gv-ach-prog" title="' + esc(a.progressText) + '">' + (a.earned ? 'Kazanıldı' : esc(a.progressText)) + '</span>' +
          '</div>'
        ).join('') + '</div>' +
      '</div>';

    /* Rozetler */
    const badgeHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('star') + 'Rozetlerim <small>' + earnedBadges + ' / ' + badges.length + ' rozet</small></h4>' +
        '<div class="gv-badges">' + badges.map((b) =>
          '<div class="gv-badge ' + (b.earned ? 'earned' : 'locked') + (b.vip && b.earned ? ' vip' : '') + '" title="' + esc(b.earned ? b.name : b.name + ' (kilitli)') + '">' +
            '<span class="ic">' + icon(b.icon || 'award') + '</span><span>' + esc(b.name) + '</span>' +
          '</div>'
        ).join('') + '</div>' +
      '</div>';

    /* Premium ödülleri */
    const activeRewards = state.rewards.filter((r) => r.active !== false);
    const rewardsHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('gift') + 'Premium Ödülleri <small>' + esc(plan.name) + ' · ' + activeRewards.length + ' ödül</small></h4>' +
        '<div class="gv-rewards">' + (activeRewards.length ? activeRewards.map((r) => {
          const st = claimRewardState(me, r);
          const locked = !st.eligible;
          const cls = locked ? 'locked' : (!st.ready ? 'claimed' : '');
          const bits = [];
          if (Number(r.xp) > 0) bits.push('+' + fmtNumber(r.xp) + ' XP');
          if (r.badge) bits.push('“' + r.badge + '” rozeti');
          let btn;
          if (locked) {
            const paidActive = premiumInfo(me).active;
            btn = '<button class="gv-btn sm" type="button" data-gv-action="open-plans">' + icon('crown') + (paidActive ? 'Yükselt' : 'Planları Gör') + '</button>';
          } else if (st.ready) {
            btn = '<button class="gv-btn sm primary" type="button" data-gv-action="claim-reward" data-id="' + esc(r.id) + '">' + icon('gift') + 'Ödülü Al</button>';
          } else {
            btn = '<button class="gv-btn sm" type="button" disabled>' + esc(st.cooldownText || 'Alındı') + '</button>';
          }
          return '<div class="gv-reward ' + cls + '">' +
            '<span class="ic">' + icon(locked ? 'crown' : (r.icon || 'gift')) + '</span>' +
            '<div class="gv-reward-text"><b>' + esc(r.title) + (r.plans.length === 1 && r.plans[0] === 'ultimate' ? ' <span class="gv-chip ultra">Ultimate</span>' : '') + '</b>' +
            '<span>' + esc(r.desc) + (bits.length ? ' · ' + esc(bits.join(' + ')) : '') + '</span></div>' +
            btn +
          '</div>';
        }).join('') : '<div class="gv-empty">Şu anda tanımlı premium ödül yok.</div>') + '</div>' +
      '</div>';

    /* Fatura geçmişi */
    const invoicesHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('receipt') + 'Fatura Geçmişi <small>' + invoices.length + ' fatura</small></h4>' +
        (invoices.length ?
          '<div class="gv-table-wrap"><table class="gv-table"><thead><tr><th>Fatura No</th><th>Tarih</th><th>Paket</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>' +
          invoices.map((inv) => '<tr>' +
            '<td><b>' + esc(inv.id) + '</b></td>' +
            '<td>' + esc(fmtShortDate(inv.date)) + '</td>' +
            '<td>' + esc(inv.planName) + '</td>' +
            '<td class="num">' + esc(fmtMoney(inv.amount)) + '</td>' +
            '<td><span class="gv-chip ' + (inv.status === 'paid' ? 'ok' : 'warn') + '">' + (inv.status === 'paid' ? 'Ödendi' : esc(inv.status === 'refunded' ? 'İade edildi' : inv.status)) + '</span></td>' +
          '</tr>').join('') +
          '</tbody></table></div>'
          : '<div class="gv-empty">Henüz fatura kaydın yok.</div>') +
      '</div>';

    /* Abonelik geçmişi */
    const subsHtml =
      '<div class="gv-card">' +
        '<h4>' + icon('credit-card') + 'Abonelik Geçmişi <small>' + subs.length + ' kayıt</small></h4>' +
        (subs.length ?
          '<div class="gv-table-wrap"><table class="gv-table"><thead><tr><th>Paket</th><th>Başlangıç</th><th>Bitiş / Yenilenme</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>' +
          subs.map((sub) => {
            const sm = subStatusMeta(sub.status);
            const endText = sub.status === 'active' ? ('Yenilenme: ' + fmtDate(sub.renewsAt)) : ('Bitiş: ' + fmtDate(sub.endedAt || sub.renewsAt));
            return '<tr>' +
              '<td><b>' + esc(sub.planName) + '</b></td>' +
              '<td>' + esc(fmtShortDate(sub.startedAt)) + '</td>' +
              '<td>' + esc(endText) + '</td>' +
              '<td class="num">' + esc(fmtMoney(sub.amount)) + '</td>' +
              '<td><span class="gv-chip ' + sm.cls + '">' + esc(sm.label) + '</span></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
          : '<div class="gv-empty">Henüz abonelik kaydın yok.</div>') +
      '</div>';

    body.innerHTML =
      '<div class="gv-acc-hero">' +
        '<div class="gv-acc-avatar ' + (info.active ? (planCssClass(plan.id) || 'is-plus') : '') + '">' + esc(initials(me.name)) + '</div>' +
        '<div class="gv-acc-id">' +
          '<span class="gv-acc-kicker">PREMIUM KULLANICI PANELİ</span>' +
          '<h2 id="accountTitle">' + esc(me.name) + '</h2>' +
          '<p>' + esc(me.email) + ' · ' + esc(fmtDate(me.joinedAt)) + ' tarihinden beri üye</p>' +
        '</div>' +
        '<div class="gv-acc-plan">' +
          '<small>Üyelik planın</small>' +
          '<span class="gv-plan-badge ' + (info.active ? (planCssClass(plan.id) || '') : '') + '">' + icon(plan.icon || 'crown') + esc(plan.name) + (info.active ? ' Üye' : '') + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="gv-acc-stats">' +
        '<div class="gv-stat"><span class="ic">' + icon('gamepad') + '</span><div><b>' + fmtNumber(me.totalGames) + '</b><span>Oynadığın Toplam Oyun</span></div></div>' +
        '<div class="gv-stat"><span class="ic">' + icon('clock') + '</span><div><b>' + esc(fmtDuration(me.totalSeconds)) + '</b><span>Toplam Oyun Süresi</span></div></div>' +
        '<div class="gv-stat"><span class="ic">' + icon('award') + '</span><div><b>' + earnedAch + ' / ' + achievements.length + '</b><span>Kazanılan Başarım</span></div></div>' +
        '<div class="gv-stat"><span class="ic">' + icon('zap') + '</span><div><b>' + fmtNumber(me.xp) + '</b><span>Kazanılan XP</span></div></div>' +
      '</div>' +

      '<div class="gv-acc-xp">' +
        '<div class="gv-xp-top"><span><b>Seviye ' + lp.level + '</b> · ' + fmtNumber(lp.inLevel) + ' / ' + fmtNumber(lp.span) + ' XP</span><span>Sonraki seviye: <b>' + fmtNumber(lp.nextXp) + ' XP</b></span></div>' +
        '<div class="gv-xp-bar"><i style="width:' + lp.pct + '%"></i></div>' +
      '</div>' +

      '<div class="gv-acc-grid">' + membershipHtml + eventsHtml + '</div>' +
      achHtml +
      '<div class="gv-acc-grid">' + badgeHtml + rewardsHtml + '</div>' +
      invoicesHtml +
      subsHtml;
  }

  function openAccount() {
    renderAccount();
    if (window.TDZApp) window.TDZApp.openModal('accountModal');
  }

  /* ------------------------------ Hesap Aksiyonları ------------------------------ */
  function claimReward(rewardId) {
    const me = currentUser();
    const reward = state.rewards.find((r) => r.id === rewardId && r.active !== false);
    if (!me || !reward) return;
    const st = claimRewardState(me, reward);
    if (!st.eligible) {
      if (window.TDZApp) window.TDZApp.toast('Bu ödül için ' + (reward.plans.indexOf('ultimate') !== -1 && me.planId === 'plus' ? 'Ultimate' : 'Plus veya Ultimate') + ' üyelik gerekli.', 'crown');
      return;
    }
    if (!st.ready) {
      if (window.TDZApp) window.TDZApp.toast('Bu ödül henüz hazır değil: ' + (st.cooldownText || 'Alındı'), 'info');
      return;
    }
    const beforeAch = earnedAchievementSet(me);
    const beforeLevel = levelFromXp(me.xp);
    const gained = Math.max(0, Number(reward.xp) || 0);
    if (gained > 0) addXp(me, gained);
    let badgeGiven = false;
    if (reward.badge) badgeGiven = awardBadge(me, reward.badge, reward.icon || 'award', true);
    me.rewardClaims[reward.id] = nowIso();
    logActivity('gift', me.name + ' “' + reward.title + '” ödülünü aldı' + (gained > 0 ? ' (+' + gained + ' XP).' : '.'));
    saveState();
    refreshUi();

    const bits = [];
    if (gained > 0) bits.push('+' + gained + ' XP');
    if (reward.badge) bits.push('“' + reward.badge + '” rozeti' + (badgeGiven ? '' : ' (zaten vardı)'));
    if (window.TDZApp) window.TDZApp.toast(reward.title + ' alındı' + (bits.length ? ': ' + bits.join(', ') : ''), 'gift');
    notifyUnlocks(me, beforeAch, beforeLevel);
  }

  function joinEvent(eventId) {
    const me = currentUser();
    const ev = state.events.find((e) => e.id === eventId);
    if (!me || !ev) return;
    const st = eventStatus(ev);
    if (st !== 'active') {
      if (window.TDZApp) window.TDZApp.toast(st === 'upcoming' ? 'Bu etkinlik henüz başlamadı.' : 'Bu etkinliğin süresi dolmuş.', 'info');
      return;
    }
    if ((me.joinedEvents || []).indexOf(ev.id) !== -1) {
      if (window.TDZApp) window.TDZApp.toast('Bu etkinliğe zaten katıldın.', 'info');
      return;
    }
    const beforeAch = earnedAchievementSet(me);
    const beforeLevel = levelFromXp(me.xp);
    me.joinedEvents.push(ev.id);
    const gained = Math.max(0, Number(ev.rewardXp) || 0);
    if (gained > 0) addXp(me, gained);
    let badgeGiven = false;
    if (ev.badge) badgeGiven = awardBadge(me, ev.badge, 'calendar', true);
    logActivity('calendar', me.name + ' “' + ev.title + '” etkinliğine katıldı.');
    saveState();
    refreshUi();
    const bits = [];
    if (gained > 0) bits.push('+' + gained + ' XP');
    if (ev.badge && badgeGiven) bits.push('“' + ev.badge + '” rozeti');
    if (window.TDZApp) window.TDZApp.toast('Etkinliğe katıldın: ' + ev.title + (bits.length ? ' · ' + bits.join(' · ') : ''), 'calendar');
    notifyUnlocks(me, beforeAch, beforeLevel);
  }

  function notifyUnlocks(user, beforeAch, beforeLevel) {
    if (!window.TDZApp) return;
    const afterAch = earnedAchievementSet(user);
    const newly = Array.from(afterAch).filter((id) => !beforeAch.has(id));
    newly.slice(0, 2).forEach((id) => {
      const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
      if (def) window.TDZApp.toast('Başarım kazanıldı: ' + def.title, 'award');
    });
    const afterLevel = levelFromXp(user.xp);
    if (afterLevel > beforeLevel) window.TDZApp.toast('Seviye atladın: Seviye ' + afterLevel + '!', 'zap');
  }

  function toggleMyAutoRenew() {
    const res = toggleAutoRenewForUser(currentUser());
    if (window.TDZApp && res.message) window.TDZApp.toast(res.message, 'refresh');
  }
  function cancelMySubscription() {
    cancelSubscriptionForUser(currentUser());
  }

  /* ------------------------------ Arkadaş Sistemi ------------------------------ */
  const friendsUi = { tab: 'friends', query: '' };
  const REPORT_REASONS = [
    'Sohbet / Hakaret', 'Hile / Üçüncü parti yazılım', 'Spam / Reklam',
    'Taciz / Rahatsız etme', 'Uygunsuz kullanıcı adı', 'Dolandırıcılık', 'Diğer'
  ];

  function isOnlineUser(user) {
    if (!user) return false;
    if (user.id === state.currentUserId) return true;
    const seen = toDate(user.lastSeenAt);
    return !!seen && (Date.now() - seen.getTime()) < 15 * MINUTE;
  }
  function cleanFriendLists(me) {
    if (!me) return;
    const valid = (id) => {
      if (id === me.id) return false;
      const u = getUserById(id);
      return !!u && !u.banned;
    };
    me.friendIds = (me.friendIds || []).filter(valid);
    me.incoming = (me.incoming || []).filter(valid);
    me.outgoing = (me.outgoing || []).filter(valid);
    me.blocked = (me.blocked || []).filter(valid);
  }

  function openFriends() {
    const me = currentUser();
    cleanFriendLists(me);
    renderFriends();
    if (window.TDZApp) window.TDZApp.openModal('friendsModal');
  }

  function captureFocus(root) {
    const active = document.activeElement;
    if (!active || !root || !root.contains(active) || !active.id) return null;
    return { id: active.id, start: active.selectionStart, end: active.selectionEnd };
  }
  function restoreFocus(snapshot) {
    if (!snapshot) return;
    const node = document.getElementById(snapshot.id);
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
      if (snapshot.start !== null && snapshot.start !== undefined && typeof node.setSelectionRange === 'function') {
        node.setSelectionRange(snapshot.start, snapshot.end);
      }
    } catch (_) { /* odak geri yüklenemezse sorun değil */ }
  }

  function friendRowHtml(user, actionsHtml) {
    const online = isOnlineUser(user);
    const lp = levelProgress(user.xp);
    const meta = online
      ? 'Çevrimiçi'
      : 'Son görülme: ' + fmtRelative(user.lastSeenAt);
    return '<div class="gv-friend">' +
      userAvatar(user) +
      '<div class="gv-friend-main">' +
        '<b>' + esc(user.name) + ' ' + planChip(user.planId) + '</b>' +
        '<span><i class="gv-online-dot' + (online ? ' on' : '') + '"></i>' + esc(meta) + ' · Seviye ' + lp.level + ' · ' + fmtNumber(user.totalGames) + ' oyun</span>' +
      '</div>' +
      '<div class="gv-friend-actions">' + actionsHtml + '</div>' +
    '</div>';
  }

  function renderFriendsPane(me) {
    const tab = friendsUi.tab || 'friends';
    const friends = (me.friendIds || []).map(getUserById).filter(Boolean);
    const incoming = (me.incoming || []).map(getUserById).filter(Boolean);
    const outgoing = (me.outgoing || []).map(getUserById).filter(Boolean);
    const blocked = (me.blocked || []).map(getUserById).filter(Boolean);

    if (tab === 'friends') {
      let html = friends.length
        ? '<div class="gv-friend-list">' + friends.map((f) =>
            friendRowHtml(f,
              '<button class="gv-btn sm" type="button" data-gv-action="friend-remove" data-id="' + esc(f.id) + '" title="Arkadaşlıktan çıkar">' + icon('close') + 'Çıkar</button>' +
              '<button class="gv-btn sm danger" type="button" data-gv-action="friend-block" data-id="' + esc(f.id) + '" title="Kullanıcıyı engelle" aria-label="' + esc(f.name) + ' kullanıcısını engelle">' + icon('ban') + '</button>'
            )).join('') + '</div>'
        : '<div class="gv-empty">Henüz arkadaşın yok. <b>Keşfet</b> sekmesinden yeni oyunculara istek gönderebilirsin.</div>';

      if (friends.length) {
        html += '<form class="gv-form gv-report-form" data-gv-form="report-user">' +
          '<h4>' + icon('flag') + 'Oyuncu Şikâyet Et</h4>' +
          '<div class="gv-form-grid">' +
            '<label class="gv-field">Oyuncu<select class="gv-select" name="targetId" required>' +
              friends.map((f) => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('') +
            '</select></label>' +
            '<label class="gv-field">Neden<select class="gv-select" name="reason" required>' +
              REPORT_REASONS.map((r) => '<option value="' + esc(r) + '">' + esc(r) + '</option>').join('') +
            '</select></label>' +
            '<label class="gv-field full">Açıklama<textarea class="gv-textarea" name="details" minlength="10" maxlength="500" required placeholder="Ne olduğunu kısaca anlat (en az 10 karakter)..."></textarea></label>' +
          '</div>' +
          '<div class="gv-form-actions"><button class="gv-btn danger" type="submit">' + icon('flag') + 'Şikâyeti Gönder</button></div>' +
        '</form>';
      }
      return html;
    }

    if (tab === 'requests') {
      let html = '<h4 class="gv-friends-subtitle">' + icon('users') + 'Gelen İstekler <span class="gv-chip ' + (incoming.length ? 'warn' : '') + '">' + incoming.length + '</span></h4>';
      html += incoming.length
        ? '<div class="gv-friend-list">' + incoming.map((u) =>
            friendRowHtml(u,
              '<button class="gv-btn sm primary" type="button" data-gv-action="friend-accept" data-id="' + esc(u.id) + '">' + icon('check') + 'Kabul Et</button>' +
              '<button class="gv-btn sm danger" type="button" data-gv-action="friend-reject" data-id="' + esc(u.id) + '">' + icon('close') + 'Reddet</button>'
            )).join('') + '</div>'
        : '<div class="gv-empty">Gelen arkadaşlık isteği yok.</div>';
      html += '<h4 class="gv-friends-subtitle">' + icon('share') + 'Gönderilen İstekler <span class="gv-chip">' + outgoing.length + '</span></h4>';
      html += outgoing.length
        ? '<div class="gv-friend-list">' + outgoing.map((u) =>
            friendRowHtml(u, '<span class="gv-chip warn">' + icon('clock') + 'Yanıt bekleniyor</span>' +
              '<button class="gv-btn sm" type="button" data-gv-action="friend-cancel" data-id="' + esc(u.id) + '">İptal Et</button>')
          ).join('') + '</div>'
        : '<div class="gv-empty">Bekleyen gönderilmiş istek yok.</div>';
      return html;
    }

    if (tab === 'discover') {
      const q = norm(friendsUi.query || '');
      const exclude = new Set([me.id].concat(me.friendIds, me.incoming, me.outgoing, me.blocked));
      let candidates = state.users.filter((u) => !exclude.has(u.id) && !u.banned);
      if (q) {
        candidates = candidates.filter((u) => norm(u.name + ' ' + u.email + ' ' + u.id).indexOf(q) !== -1);
      }
      candidates.sort((a, b) => {
        const onlineDiff = Number(isOnlineUser(b)) - Number(isOnlineUser(a));
        if (onlineDiff !== 0) return onlineDiff;
        const premiumDiff = Number(isPremiumActive(b)) - Number(isPremiumActive(a));
        if (premiumDiff !== 0) return premiumDiff;
        return levelFromXp(b.xp) - levelFromXp(a.xp);
      });
      const shown = candidates.slice(0, 12);
      let html = '<div class="gv-toolbar">' +
        '<input class="gv-input grow" id="gvFriendSearch" type="search" placeholder="Oyuncu adı, e-posta veya ID ara..." value="' + esc(friendsUi.query || '') + '" autocomplete="off" aria-label="Oyuncu ara">' +
        (friendsUi.query ? '<button class="gv-btn" type="button" data-gv-action="friends-clear-search">' + icon('close') + 'Temizle</button>' : '') +
      '</div>' +
      '<p class="gv-friends-note">' + (q
        ? 'Aramana uygun <b>' + fmtNumber(candidates.length) + '</b> yeni oyuncu bulundu' + (candidates.length > shown.length ? ' · ilk ' + shown.length + ' tanesi gösteriliyor' : '') + '.'
        : 'Sana önerilen oyuncular · toplulukta <b>' + fmtNumber(state.users.length) + '</b> oyuncu var.') + '</p>';
      html += shown.length
        ? '<div class="gv-friend-list">' + shown.map((u) =>
            friendRowHtml(u, '<button class="gv-btn sm primary" type="button" data-gv-action="friend-add" data-id="' + esc(u.id) + '">' + icon('plus') + 'İstek Gönder</button>')
          ).join('') + '</div>'
        : '<div class="gv-empty">Aramana uygun yeni oyuncu bulunamadı. Farklı bir isim veya e-posta dene.</div>';
      return html;
    }

    if (tab === 'blocked') {
      return blocked.length
        ? '<div class="gv-friend-list">' + blocked.map((u) =>
            friendRowHtml(u, '<button class="gv-btn sm" type="button" data-gv-action="friend-unblock" data-id="' + esc(u.id) + '">' + icon('check') + 'Engeli Kaldır</button>')
          ).join('') + '</div>'
        : '<div class="gv-empty">Engellediğin oyuncu yok.</div>';
    }
    return '';
  }

  function renderFriends() {
    const body = $('#friendsBody');
    const me = currentUser();
    if (!body || !me) return;
    const snap = captureFocus(body);
    cleanFriendLists(me);
    const friends = (me.friendIds || []).map(getUserById).filter(Boolean);
    const incoming = (me.incoming || []).map(getUserById).filter(Boolean);
    const blocked = (me.blocked || []).map(getUserById).filter(Boolean);
    const onlineCount = friends.filter(isOnlineUser).length;
    const tabs = [
      { id: 'friends', label: 'Arkadaşlarım', icon: 'users', count: friends.length, alert: false },
      { id: 'requests', label: 'İstekler', icon: 'share', count: incoming.length, alert: incoming.length > 0 },
      { id: 'discover', label: 'Keşfet', icon: 'search', count: null, alert: false },
      { id: 'blocked', label: 'Engellenenler', icon: 'ban', count: blocked.length, alert: false }
    ];
    if (!tabs.some((t) => t.id === friendsUi.tab)) friendsUi.tab = 'friends';

    body.innerHTML = '<div class="gv-friends">' +
      '<div class="gv-friends-head">' +
        '<div>' +
          '<span class="kicker"><span class="dot"></span> Gameverse Sosyal</span>' +
          '<h2 id="friendsTitle">Arkadaşlar</h2>' +
          '<p>Arkadaş ekle, istekleri yönet ve birlikte oynayacağın oyuncuları keşfet.</p>' +
        '</div>' +
        '<div class="gv-friend-summary">' +
          '<span class="gv-chip">' + icon('users') + friends.length + ' arkadaş</span>' +
          '<span class="gv-chip ' + (incoming.length ? 'warn' : '') + '">' + icon('share') + incoming.length + ' istek</span>' +
          '<span class="gv-chip ok">' + icon('eye') + onlineCount + ' çevrimiçi</span>' +
        '</div>' +
      '</div>' +
      '<div class="gv-filters gv-friend-tabs" role="tablist" aria-label="Arkadaşlık bölümleri">' +
        tabs.map((t) => '<button class="gv-filter' + (friendsUi.tab === t.id ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (friendsUi.tab === t.id) + '" data-gv-action="friends-tab" data-tab="' + t.id + '">' +
          icon(t.icon) + t.label +
          (t.count !== null ? ' <span class="gv-tab-count' + (t.alert ? ' alert' : '') + '">' + t.count + '</span>' : '') +
        '</button>').join('') +
      '</div>' +
      '<div class="gv-friends-pane">' + renderFriendsPane(me) + '</div>' +
    '</div>';
    restoreFocus(snap);
  }

  function sendFriendRequest(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target || target.id === me.id || target.banned) return;
    if (me.friendIds.indexOf(targetId) !== -1) { if (window.TDZApp) window.TDZApp.toast('Bu oyuncu zaten arkadaşın.', 'info'); return; }
    if (me.incoming.indexOf(targetId) !== -1) { if (window.TDZApp) window.TDZApp.toast('Bu oyuncu sana istek göndermiş; İstekler sekmesinden kabul edebilirsin.', 'info'); return; }
    if (me.blocked.indexOf(targetId) !== -1) { if (window.TDZApp) window.TDZApp.toast('Engellediğin oyuncuya istek gönderemezsin.', 'info'); return; }
    if (me.outgoing.indexOf(targetId) !== -1) return;
    me.outgoing.push(targetId);
    logActivity('users', me.name + ' → ' + target.name + ' arkadaşlık isteği gönderdi.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' kullanıcısına arkadaşlık isteği gönderildi.', 'users');

    // Demo topluluk: istek kısa süre sonra karşı taraftan kabul edilir.
    window.setTimeout(() => {
      const liar = currentUser();
      const liveTarget = getUserById(targetId);
      if (!liar || !liveTarget) return;
      if (liar.outgoing.indexOf(targetId) === -1) return;
      acceptFriendRequest(targetId, true);
    }, 1400);
  }

  function acceptFriendRequest(targetId, auto) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    if (auto) {
      if (me.outgoing.indexOf(targetId) === -1) return;
      me.outgoing = me.outgoing.filter((id) => id !== targetId);
    } else {
      if (me.incoming.indexOf(targetId) === -1 && me.outgoing.indexOf(targetId) === -1) return;
      me.incoming = me.incoming.filter((id) => id !== targetId);
      me.outgoing = me.outgoing.filter((id) => id !== targetId);
    }
    if (me.blocked.indexOf(targetId) !== -1) return;
    if (me.friendIds.indexOf(targetId) === -1) me.friendIds.push(targetId);
    const beforeAch = earnedAchievementSet(me);
    const beforeLevel = levelFromXp(me.xp);
    addXp(me, 25);
    logActivity('users', auto ? target.name + ' arkadaşlık isteğini kabul etti.' : me.name + ', ' + target.name + ' isteğini kabul etti.');
    saveState();
    refreshUi();
    if (window.TDZApp) {
      window.TDZApp.toast(auto
        ? target.name + ' arkadaşlık isteğini kabul etti! Arkadaş oldunuz (+25 XP)'
        : target.name + ' arkadaş olarak eklendi (+25 XP)', 'users');
    }
    notifyUnlocks(me, beforeAch, beforeLevel);
  }

  function rejectFriendRequest(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    me.incoming = me.incoming.filter((id) => id !== targetId);
    me.outgoing = me.outgoing.filter((id) => id !== targetId);
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' isteği reddedildi.', 'close');
  }

  function cancelOutgoingRequest(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    me.outgoing = me.outgoing.filter((id) => id !== targetId);
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' kullanıcısına gönderilen istek iptal edildi.', 'close');
  }

  function removeFriend(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    if (!window.confirm(target.name + ' arkadaş listenden çıkarılsın mı?')) return;
    me.friendIds = me.friendIds.filter((id) => id !== targetId);
    logActivity('users', me.name + ', ' + target.name + ' kullanıcısını arkadaş listesinden çıkardı.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' arkadaş listenden çıkarıldı.', 'users');
  }

  function blockUser(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    if (!window.confirm(target.name + ' kullanıcısını engellemek istediğine emin misin? Arkadaşlık ve istekler kaldırılır.')) return;
    me.friendIds = me.friendIds.filter((id) => id !== targetId);
    me.incoming = me.incoming.filter((id) => id !== targetId);
    me.outgoing = me.outgoing.filter((id) => id !== targetId);
    if (me.blocked.indexOf(targetId) === -1) me.blocked.push(targetId);
    logActivity('ban', me.name + ', ' + target.name + ' kullanıcısını engelledi.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' engellendi.', 'ban');
  }

  function unblockUser(targetId) {
    const me = currentUser();
    const target = getUserById(targetId);
    if (!me || !target) return;
    me.blocked = me.blocked.filter((id) => id !== targetId);
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' için engel kaldırıldı.', 'check');
  }

  function nextReportId() {
    let max = 2040;
    state.reports.forEach((r) => {
      const m = /^RPT-(\d+)$/.exec(r.id || '');
      if (m) max = Math.max(max, Number(m[1]));
    });
    return 'RPT-' + (max + 1);
  }

  function submitUserReport(payload) {
    const me = currentUser();
    const target = getUserById(payload.targetId);
    if (!me || !target) return false;
    const details = String(payload.details || '').trim();
    const reason = String(payload.reason || '').trim();
    if (!reason || details.length < 10) {
      if (window.TDZApp) window.TDZApp.toast('Lütfen nedeni seç ve en az 10 karakterlik bir açıklama yaz.', 'info');
      return false;
    }
    const id = nextReportId();
    state.reports.unshift({
      id, reporterId: me.id, targetId: target.id, reason, details,
      gameId: null, status: 'open', createdAt: nowIso(), resolution: '', resolvedAt: null
    });
    logActivity('flag', me.name + ' tarafından ' + target.name + ' hakkında şikâyet oluşturuldu (' + id + ').');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast('Şikâyetin alındı. Moderasyon ekibi inceleyecek. (' + id + ')', 'flag');
    return true;
  }

  /* ==========================================================================
     YÖNETİM PANELİ (ADMIN DASHBOARD)
     ========================================================================== */
  const ADMIN_TABS = [
    { id: 'overview', label: 'Genel Bakış', icon: 'chart' },
    { id: 'users', label: 'Kullanıcılar', icon: 'users' },
    { id: 'premium', label: 'Premium', icon: 'crown' },
    { id: 'plans', label: 'Paketler', icon: 'sliders' },
    { id: 'games', label: 'Oyunlar', icon: 'gamepad' },
    { id: 'categories', label: 'Kategoriler', icon: 'grid' },
    { id: 'events', label: 'Etkinlikler', icon: 'calendar' },
    { id: 'rewards', label: 'Ödüller', icon: 'gift' },
    { id: 'announcements', label: 'Duyurular', icon: 'megaphone' },
    { id: 'stats', label: 'İstatistikler', icon: 'trophy' },
    { id: 'moderation', label: 'Moderasyon', icon: 'flag' }
  ];

  const adminUi = {
    tab: 'overview',
    userQuery: '', userPlan: 'all', userStatus: 'all', userPage: 1, userForm: false,
    premiumQuery: '', premiumPlan: 'all', premiumPage: 1,
    planForm: null, gameForm: null, categoryForm: null, eventForm: null,
    rewardForm: null, annForm: null,
    reportFilter: 'all'
  };
  let adminMemoryAuth = false;
  let adminForceTop = false;

  function isAdminAuthed() {
    try { return sessionStorage.getItem(AUTH_KEY) === '1'; }
    catch (_) { return adminMemoryAuth; }
  }
  function setAdminAuthed(value) {
    adminMemoryAuth = !!value;
    try {
      if (value) sessionStorage.setItem(AUTH_KEY, '1');
      else sessionStorage.removeItem(AUTH_KEY);
    } catch (_) { /* sessionStorage kapalıysa bellekte tut */ }
  }
  function adminRerenderTop() {
    adminForceTop = true;
    renderAdmin();
  }
  function openAdmin() {
    renderAdmin();
    if (window.TDZApp) window.TDZApp.openModal('adminModal');
  }

  function adminCounts() {
    const totalUsers = state.users.length;
    const premiumUsers = getActivePremiumCount();
    const bannedUsers = state.users.filter((u) => u.banned).length;
    const published = getPublishedGames().length;
    const hiddenGames = (state.catalog.hidden || []).filter((id) => BASE_GAMES.some((g) => g.id === id)).length;
    const customGames = (state.catalog.customGames || []).length;
    const activeEvents = state.events.filter((e) => eventStatus(e) === 'active').length;
    const upcomingEvents = state.events.filter((e) => eventStatus(e) === 'upcoming').length;
    const endedEvents = state.events.filter((e) => eventStatus(e) === 'ended').length;
    const disabledEvents = state.events.filter((e) => eventStatus(e) === 'disabled').length;
    const openReports = state.reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;
    const activeRewards = state.rewards.filter((r) => r.active !== false).length;
    const activeAnnouncementsCount = state.announcements.filter((a) => a.active).length;
    const newUsers7 = state.users.filter((u) => (Date.now() - new Date(u.joinedAt).getTime()) < 7 * DAY).length;
    return {
      totalUsers, premiumUsers, bannedUsers, published, hiddenGames, customGames,
      activeEvents, upcomingEvents, endedEvents, disabledEvents, openReports,
      activeRewards, activeAnnouncementsCount, newUsers7
    };
  }

  function renderAdminLogin() {
    return '<div class="gv-admin-login">' +
      '<span class="gv-admin-logo">GV</span>' +
      '<h3>GAMEVERSE ADMIN</h3>' +
      '<p>Yönetim paneline erişmek için yönetici şifresini gir. Kullanıcıları, paketleri, oyunları ve moderasyonu buradan yönetebilirsin.</p>' +
      '<form data-gv-form="admin-login" autocomplete="off">' +
        '<input class="gv-input" type="password" name="password" placeholder="Yönetici şifresi" aria-label="Yönetici şifresi" autocomplete="current-password" required>' +
        '<button class="gv-btn primary" type="submit">' + icon('shield') + 'Giriş Yap</button>' +
      '</form>' +
      '<p class="gv-err" id="adminLoginErr" role="alert"></p>' +
      '<small>Demo şifresi: <code>' + ADMIN_PASS + '</code> · Panel tarayıcıda yerel demo olarak çalışır.</small>' +
    '</div>';
  }

  function renderAdminShell() {
    if (!ADMIN_TABS.some((t) => t.id === adminUi.tab)) adminUi.tab = 'overview';
    const c = adminCounts();
    const counts = {
      users: c.totalUsers, premium: c.premiumUsers, plans: state.plans.length,
      games: c.published, categories: getCategories().filter((x) => x.group === 'genres').length,
      events: c.activeEvents, rewards: c.activeRewards, announcements: c.activeAnnouncementsCount,
      moderation: c.openReports
    };
    const alerts = { moderation: c.openReports > 0 };
    const nav = ADMIN_TABS.map((t) => {
      const count = counts[t.id];
      const active = adminUi.tab === t.id;
      return '<button class="gv-admin-tab' + (active ? ' active' : '') + '" type="button" data-gv-action="admin-tab" data-tab="' + t.id + '"' + (active ? ' aria-current="page"' : '') + '>' +
        icon(t.icon) + '<span>' + t.label + '</span>' +
        (count !== undefined ? '<span class="count' + (alerts[t.id] ? ' alert' : '') + '">' + fmtNumber(count) + '</span>' : '') +
      '</button>';
    }).join('');

    return '<div class="gv-admin">' +
      '<div class="gv-admin-head">' +
        '<div class="gv-admin-brand">' +
          '<span class="gv-admin-logo">GV</span>' +
          '<div><b>GAMEVERSE ADMIN</b><span>TDZ Game Center yönetim merkezi</span></div>' +
        '</div>' +
        '<div class="gv-admin-head-actions">' +
          '<button class="gv-btn sm" type="button" data-close-modal="adminModal" title="Siteye dön">' + icon('external') + '<span>Siteye Dön</span></button>' +
          '<button class="gv-btn sm danger" type="button" data-gv-action="admin-logout" title="Yönetici oturumunu kapat">' + icon('ban') + '<span>Çıkış</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="gv-admin-body">' +
        '<nav class="gv-admin-nav" aria-label="Yönetim bölümleri">' + nav + '</nav>' +
        '<div class="gv-admin-pane">' + renderAdminPane(adminUi.tab) + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderAdmin() {
    const body = $('#adminBody');
    if (!body) return;
    const snap = captureFocus(body);
    const scroll = body.scrollTop;
    const forceTop = adminForceTop;
    adminForceTop = false;
    body.innerHTML = isAdminAuthed() ? renderAdminShell() : renderAdminLogin();
    body.scrollTop = forceTop ? 0 : scroll;
    restoreFocus(snap);
  }

  function renderAdminPane(tab) {
    switch (tab) {
      case 'users': return renderAdminUsers();
      case 'premium': return renderAdminPremium();
      case 'plans': return renderAdminPlans();
      case 'games': return renderAdminGames();
      case 'categories': return renderAdminCategories();
      case 'events': return renderAdminEvents();
      case 'rewards': return renderAdminRewards();
      case 'announcements': return renderAdminAnnouncements();
      case 'stats': return renderAdminStats();
      case 'moderation': return renderAdminModeration();
      case 'overview':
      default: return renderAdminOverview();
    }
  }

  function paneHead(title, desc, actionsHtml) {
    return '<div class="gv-pane-head"><div><h3>' + title + '</h3><p>' + desc + '</p></div>' +
      (actionsHtml ? '<div class="gv-pane-actions">' + actionsHtml + '</div>' : '') + '</div>';
  }
  function paginate(list, page, size) {
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(Math.max(1, Number(page) || 1), pages);
    const startIndex = (p - 1) * size;
    return {
      items: list.slice(startIndex, startIndex + size),
      page: p, pages, total,
      start: total ? startIndex + 1 : 0,
      end: Math.min(total, startIndex + size)
    };
  }
  function pagerHtml(kind, pg) {
    return '<div class="gv-pager">' +
      '<span>' + (pg.total ? pg.start + '–' + pg.end + ' / ' + fmtNumber(pg.total) + ' kayıt' : 'Kayıt yok') + '</span>' +
      '<div class="gv-pager-btns">' +
        '<button class="gv-btn sm" type="button" data-gv-action="' + kind + '-page" data-delta="-1"' + (pg.page <= 1 ? ' disabled' : '') + '>' + icon('chevron-left') + 'Önceki</button>' +
        '<span>' + pg.page + ' / ' + pg.pages + '</span>' +
        '<button class="gv-btn sm" type="button" data-gv-action="' + kind + '-page" data-delta="1"' + (pg.page >= pg.pages ? ' disabled' : '') + '>Sonraki' + icon('chevron-right') + '</button>' +
      '</div>' +
    '</div>';
  }
  function sel(value, current) { return value === current ? ' selected' : ''; }
  function planSelectShort(selectedId) {
    return state.plans.map((p) => '<option value="' + esc(p.id) + '"' + sel(p.id, selectedId) + '>' + esc(p.name) + '</option>').join('');
  }
  function planFilterOptions(selectedId) {
    return '<option value="all"' + sel('all', selectedId) + '>Tüm paketler</option>' +
      state.plans.map((p) => '<option value="' + esc(p.id) + '"' + sel(p.id, selectedId) + '>' + esc(p.name) + '</option>').join('');
  }

  /* ------------------------------ Admin: Grafik Yardımcıları ------------------------------ */
  function planColor(plan) {
    if (!plan) return '#64709a';
    if (plan.color) return plan.color;
    if (plan.id === 'plus') return '#a78bfa';
    if (plan.id === 'ultimate') return '#ffc857';
    if (plan.id === 'free') return '#64709a';
    return '#34d3ff';
  }
  function weeklyBarsChartHtml() {
    let vals = (state.analytics.weeklyPlays || []).slice(-7).map((v) => Number(v) || 0);
    while (vals.length < 7) vals.unshift(0);
    const max = Math.max(1, Math.max.apply(null, vals));
    const dayNames = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    const now = new Date();
    return '<div class="gv-bars">' + vals.map((v, i) => {
      const d = new Date(now.getTime() - (6 - i) * DAY);
      const h = Math.max(6, Math.round((v / max) * 78));
      return '<div class="gv-bar-wrap' + (i === vals.length - 1 ? ' today' : '') + '" title="' + esc(fmtDate(d.toISOString())) + ': ' + fmtNumber(v) + ' oynama">' +
        '<span class="gv-bar-val">' + fmtNumber(v) + '</span>' +
        '<span class="gv-bar" style="height:' + h + '%"></span>' +
        '<span class="gv-bar-lab">' + dayNames[d.getDay()] + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }
  function donutChartHtml() {
    const dist = getPlanDistribution();
    const total = dist.reduce((s, x) => s + x.count, 0) || 0;
    let acc = 0;
    const stops = [];
    dist.forEach((item) => {
      if (!item.count || !total) return;
      const from = (acc / total) * 100;
      acc += item.count;
      const to = (acc / total) * 100;
      stops.push(planColor(item.plan) + ' ' + from.toFixed(2) + '% ' + to.toFixed(2) + '%');
    });
    const bg = stops.length ? 'conic-gradient(' + stops.join(',') + ')' : 'conic-gradient(#283154 0 100%)';
    const legend = dist.map((item) => {
      const pct = total ? Math.round((item.count / total) * 1000) / 10 : 0;
      return '<div class="gv-legend-row"><span class="dot" style="--c:' + planColor(item.plan) + '"></span>' +
        '<span>' + esc(item.plan.name) + '</span><b>' + fmtNumber(item.count) + '</b><em>%' + pct.toLocaleString('tr-TR') + '</em></div>';
    }).join('');
    return '<div class="gv-donut-wrap">' +
      '<div class="gv-donut" style="background:' + bg + '"><div class="gv-donut-center"><b>' + fmtNumber(total) + '</b><span>oyuncu</span></div></div>' +
      '<div class="gv-legend">' + legend + '</div>' +
    '</div>';
  }
  function loadLocalJSON(key, fallback) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || 'null');
      return raw === null || raw === undefined ? fallback : raw;
    } catch (_) { return fallback; }
  }
  function getGamePlayCounts() {
    const base = state.analytics.gamePlays || {};
    const local = loadLocalJSON('tdzgc_plays_v1', {});
    const map = new Map();
    getPublishedGames().forEach((g) => {
      const seeded = Number(base[g.id]) || 0;
      const mine = Number(local && local[g.id]) || 0;
      map.set(g.id, seeded + mine);
    });
    return map;
  }
  function topGamesHtml(limit) {
    const counts = getGamePlayCounts();
    const games = getPublishedGames().map((g) => ({ g, plays: counts.get(g.id) || 0 }))
      .sort((a, b) => b.plays - a.plays || a.g.title.localeCompare(b.g.title, 'tr'))
      .slice(0, limit || 5);
    if (!games.length) return '<div class="gv-empty">Henüz oyun verisi yok.</div>';
    const max = Math.max(1, games[0].plays);
    return '<div class="gv-toplist">' + games.map((x, i) =>
      '<div class="gv-toprow">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="name">' + esc(x.g.title) + '</span>' +
        '<span class="val">' + fmtNumber(x.plays) + ' oynama</span>' +
        '<span class="track"><i style="width:' + Math.max(3, Math.round((x.plays / max) * 100)) + '%"></i></span>' +
      '</div>'
    ).join('') + '</div>';
  }
  function activityFeedHtml(limit) {
    const list = state.activity.slice(0, limit || 7);
    if (!list.length) return '<div class="gv-empty">Henüz etkinlik kaydı yok.</div>';
    return '<div class="gv-feed">' + list.map((a) =>
      '<div class="gv-feed-row"><span class="ic">' + icon(a.icon || 'info') + '</span>' +
      '<div class="feed-text">' + esc(a.text) + '</div><time>' + esc(fmtRelative(a.ts)) + '</time></div>'
    ).join('') + '</div>';
  }
  function categoryStatsHtml() {
    const counts = getGamePlayCounts();
    const genres = getCategories().filter((c) => c.group === 'genres');
    const map = new Map();
    genres.forEach((c) => map.set(c.id, { cat: c, plays: 0, games: 0 }));
    getPublishedGames().forEach((g) => {
      (g.genres || []).forEach((gid) => {
        if (!map.has(gid)) return;
        const entry = map.get(gid);
        entry.plays += counts.get(g.id) || 0;
        entry.games += 1;
      });
    });
    const rows = Array.from(map.values()).filter((x) => x.games > 0).sort((a, b) => b.plays - a.plays || b.games - a.games).slice(0, 6);
    if (!rows.length) return '<div class="gv-empty">Kategori verisi bulunmuyor.</div>';
    const max = Math.max(1, rows[0].plays);
    return '<div class="gv-toplist">' + rows.map((x, i) =>
      '<div class="gv-toprow">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="name">' + esc(x.cat.label) + '</span>' +
        '<span class="val">' + fmtNumber(x.plays) + ' oynama · ' + x.games + ' oyun</span>' +
        '<span class="track"><i style="width:' + Math.max(3, Math.round((x.plays / max) * 100)) + '%"></i></span>' +
      '</div>'
    ).join('') + '</div>';
  }

  /* ------------------------------ Admin: Genel Bakış ------------------------------ */
  function renderAdminOverview() {
    const c = adminCounts();
    const conversion = c.totalUsers ? Math.round((c.premiumUsers / c.totalUsers) * 1000) / 10 : 0;
    const weeklyTotal = (state.analytics.weeklyPlays || []).reduce((s, v) => s + (Number(v) || 0), 0);
    const recentReports = state.reports.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);
    const reportStatus = { open: 'Açık', reviewing: 'İncelemede', resolved: 'Çözüldü', dismissed: 'Reddedildi' };
    const mrr = getMonthlyRevenue();

    const reportsFeed = recentReports.length
      ? '<div class="gv-feed">' + recentReports.map((r) => {
          const target = getUserById(r.targetId);
          const sm = reportStatus[r.status] || r.status;
          return '<div class="gv-feed-row"><span class="ic">' + icon('flag') + '</span>' +
            '<div class="feed-text"><b>' + esc(r.id) + '</b> · ' + esc(target ? target.name : 'Silinmiş kullanıcı') + ' — ' + esc(r.reason) + ' <span class="gv-chip">' + esc(sm) + '</span></div>' +
            '<time>' + esc(fmtRelative(r.createdAt)) + '</time></div>';
        }).join('') + '</div>'
      : '<div class="gv-empty">Henüz şikâyet yok.</div>';

    const revenueBreakdown = getPlanDistribution().filter((x) => isPaidPlan(x.plan)).map((x) => {
      const rev = x.count * (Number(x.plan.price) || 0);
      return '<div class="gv-kv"><span>' + esc(x.plan.name) + ' · ' + fmtNumber(x.count) + ' üye</span><b>' + fmtMoney(rev) + ' / ay</b></div>';
    }).join('');

    return paneHead('Genel Bakış', 'Topluluk, içerik ve gelir performansına tek bakışta göz at.',
        '<span class="gv-chip info">' + icon('calendar') + esc(fmtDate(nowIso())) + '</span>') +
      '<div class="gv-kpis">' +
        '<div class="gv-kpi"><span class="ic">' + icon('users') + '</span><b>' + fmtNumber(c.totalUsers) + '</b><span>Toplam Kullanıcı</span><small class="up">+' + fmtNumber(c.newUsers7) + ' bu hafta katıldı</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('crown') + '</span><b>' + fmtNumber(c.premiumUsers) + '</b><span>Premium Üye</span><small class="up">%' + conversion.toLocaleString('tr-TR') + ' dönüşüm oranı</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('gamepad') + '</span><b>' + fmtNumber(c.published) + '</b><span>Yayınlanan Oyun</span><small>' + c.hiddenGames + ' kaldırıldı · ' + c.customGames + ' özel oyun</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('calendar') + '</span><b>' + fmtNumber(c.activeEvents) + '</b><span>Aktif Etkinlik</span><small>' + c.upcomingEvents + ' yaklaşan · ' + c.endedEvents + ' sona erdi</small></div>' +
      '</div>' +

      '<div class="gv-two">' +
        '<div class="gv-chart-card"><h4>' + icon('chart') + 'Haftalık Oynama <small>Son 7 gün · ' + fmtNumber(weeklyTotal) + ' oynama</small></h4>' + weeklyBarsChartHtml() + '</div>' +
        '<div class="gv-chart-card"><h4>' + icon('users') + 'Paket Dağılımı <small>Toplam ' + fmtNumber(c.totalUsers) + ' kullanıcı</small></h4>' + donutChartHtml() + '</div>' +
      '</div>' +

      '<div class="gv-two">' +
        '<div class="gv-chart-card"><h4>' + icon('fire') + 'En Çok Oynanan Oyunlar <small>Top 5</small></h4>' + topGamesHtml(5) + '</div>' +
        '<div class="gv-chart-card"><h4>' + icon('clock') + 'Son Aktiviteler <small>Canlı akış</small></h4>' + activityFeedHtml(7) + '</div>' +
      '</div>' +

      '<div class="gv-two">' +
        '<div class="gv-chart-card"><h4>' + icon('credit-card') + 'Gelir Özeti <small>Demo verisi</small></h4>' +
          '<div class="gv-kv"><span>Tahmini aylık gelir (MRR)</span><b>' + fmtMoney(mrr) + '</b></div>' +
          '<div class="gv-kv"><span>Yıllıklandırılmış gelir (ARR)</span><b>' + fmtMoney(mrr * 12) + '</b></div>' +
          '<div class="gv-kv"><span>Premium başına ortalama</span><b>' + fmtMoney(c.premiumUsers ? mrr / c.premiumUsers : 0) + ' / ay</b></div>' +
          revenueBreakdown +
        '</div>' +
        '<div class="gv-chart-card"><h4>' + icon('flag') + 'Son Şikâyetler <small>' + c.openReports + ' açık / incelemede</small></h4>' + reportsFeed + '</div>' +
      '</div>';
  }

  /* ------------------------------ Admin: Kullanıcılar ------------------------------ */
  function renderAdminUsers() {
    const q = norm(adminUi.userQuery || '');
    let list = state.users.filter((u) => {
      if (adminUi.userPlan !== 'all' && u.planId !== adminUi.userPlan) return false;
      if (adminUi.userStatus === 'active' && u.banned) return false;
      if (adminUi.userStatus === 'banned' && !u.banned) return false;
      if (q && norm(u.name + ' ' + u.email + ' ' + u.id).indexOf(q) === -1) return false;
      return true;
    });
    const pg = paginate(list, adminUi.userPage, PAGE_SIZE);
    adminUi.userPage = pg.page;

    const headActions = '<button class="gv-btn primary" type="button" data-gv-action="admin-user-new">' + icon('plus') + 'Kullanıcı Ekle</button>';

    let addForm = '';
    if (adminUi.userForm) {
      addForm = '<form class="gv-form" data-gv-form="admin-add-user">' +
        '<h4>' + icon('users') + 'Yeni Kullanıcı Ekle</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Ad Soyad<input class="gv-input" name="name" required maxlength="50" placeholder="Örn. Deniz Yılmaz"></label>' +
          '<label class="gv-field">E-posta<input class="gv-input" name="email" type="email" required maxlength="80" placeholder="ornek@gameverse.demo"></label>' +
          '<label class="gv-field">Paket<select class="gv-select" name="planId">' + planOptions('free') + '</select></label>' +
          '<label class="gv-field">Başlangıç XP<input class="gv-input" name="xp" type="number" min="0" max="1000000" value="0"></label>' +
        '</div>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="userForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('plus') + 'Kullanıcıyı Ekle</button>' +
        '</div>' +
      '</form>';
    }

    const rows = pg.items.map((u) => {
      const isMe = u.id === state.currentUserId;
      return '<tr>' +
        '<td><div class="gv-user-cell">' + userAvatar(u) + '<div><b>' + esc(u.name) + (isMe ? ' <span class="gv-chip info">Sen</span>' : '') + '</b><span>' + esc(u.email) + ' · ' + esc(u.id) + '</span></div></div></td>' +
        '<td><select class="gv-select sm" data-gv-user-plan="' + esc(u.id) + '" aria-label="' + esc(u.name) + ' paketini değiştir">' + planSelectShort(u.planId) + '</select></td>' +
        '<td>' + (u.banned ? '<span class="gv-chip bad">' + icon('ban') + 'Yasaklı</span>' : '<span class="gv-chip ok">' + icon('check') + 'Aktif</span>') + '</td>' +
        '<td class="num">' + fmtNumber(u.totalGames) + '</td>' +
        '<td class="num">' + esc(fmtDuration(u.totalSeconds)) + '</td>' +
        '<td class="num">' + fmtNumber(u.xp) + '</td>' +
        '<td>' + esc(fmtShortDate(u.joinedAt)) + '</td>' +
        '<td><div class="gv-item-actions">' +
          '<button class="gv-btn sm' + (u.banned ? '' : ' danger') + '" type="button" data-gv-action="admin-toggle-ban" data-id="' + esc(u.id) + '"' + (isMe ? ' disabled title="Kendi hesabını yasaklayamazsın"' : '') + '>' + icon('ban') + (u.banned ? 'Yasağı Kaldır' : 'Yasakla') + '</button>' +
          '<button class="gv-btn sm icon danger" type="button" data-gv-action="admin-delete-user" data-id="' + esc(u.id) + '" title="Kullanıcıyı sil"' + (isMe ? ' disabled' : '') + '>' + icon('trash') + '</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    return paneHead('Kullanıcı Yönetimi', 'Kullanıcıları ara, paketlerini değiştir, yasakla veya yeni oyuncu ekle.', headActions) +
      addForm +
      '<div class="gv-toolbar">' +
        '<input class="gv-input grow" id="gvAdminUserSearch" type="search" placeholder="İsim, e-posta veya ID ara..." value="' + esc(adminUi.userQuery) + '" autocomplete="off" aria-label="Kullanıcı ara">' +
        '<select class="gv-select" id="gvAdminUserPlan" aria-label="Paket filtresi">' + planFilterOptions(adminUi.userPlan) + '</select>' +
        '<select class="gv-select" id="gvAdminUserStatus" aria-label="Durum filtresi">' +
          '<option value="all"' + sel('all', adminUi.userStatus) + '>Tüm durumlar</option>' +
          '<option value="active"' + sel('active', adminUi.userStatus) + '>Aktif</option>' +
          '<option value="banned"' + sel('banned', adminUi.userStatus) + '>Yasaklı</option>' +
        '</select>' +
        '<button class="gv-btn" type="button" data-gv-action="admin-reset-user-filters">' + icon('refresh') + 'Temizle</button>' +
      '</div>' +
      '<div class="gv-table-wrap"><table class="gv-table" style="min-width:960px">' +
        '<thead><tr><th>Kullanıcı</th><th>Paket</th><th>Durum</th><th class="num">Oyun</th><th class="num">Süre</th><th class="num">XP</th><th>Katılım</th><th>İşlemler</th></tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="8"><div class="gv-empty">Filtrelere uygun kullanıcı bulunamadı.</div></td></tr>') + '</tbody>' +
      '</table></div>' +
      pagerHtml('admin-user', pg);
  }

  /* ------------------------------ Admin: Premium Üyelikler ------------------------------ */
  function renderAdminPremium() {
    const q = norm(adminUi.premiumQuery || '');
    const paidPlans = state.plans.filter(isPaidPlan);
    let list = state.users.filter((u) => {
      if (!premiumInfo(u).paid) return false;
      if (adminUi.premiumPlan !== 'all' && u.planId !== adminUi.premiumPlan) return false;
      if (q && norm(u.name + ' ' + u.email + ' ' + u.id).indexOf(q) === -1) return false;
      return true;
    });
    const pg = paginate(list, adminUi.premiumPage, PAGE_SIZE);
    adminUi.premiumPage = pg.page;

    const rows = pg.items.map((u) => {
      const info = premiumInfo(u);
      const renews = toDate(u.renewsAt);
      return '<tr>' +
        '<td><div class="gv-user-cell">' + userAvatar(u) + '<div><b>' + esc(u.name) + (u.banned ? ' <span class="gv-chip bad">Yasaklı</span>' : '') + '</b><span>' + esc(u.email) + '</span></div></div></td>' +
        '<td>' + planChip(u.planId) + '</td>' +
        '<td>' + esc(fmtShortDate(u.planStartAt)) + '</td>' +
        '<td>' + (renews ? esc(fmtShortDate(renews)) : '—') + '</td>' +
        '<td class="num">' + (info.active ? info.daysLeft + ' gün' : '<span class="gv-chip warn">Süresi doldu</span>') + '</td>' +
        '<td><button class="gv-toggle gold' + (u.autoRenew ? ' on' : '') + '" type="button" data-gv-action="admin-premium-autorenew" data-id="' + esc(u.id) + '" aria-pressed="' + (u.autoRenew ? 'true' : 'false') + '" title="Otomatik yenilemeyi aç/kapat"><i></i>' + (u.autoRenew ? 'Açık' : 'Kapalı') + '</button></td>' +
        '<td>' + (info.active ? '<span class="gv-chip ok">' + icon('check') + 'Aktif</span>' : '<span class="gv-chip warn">' + icon('clock') + 'Süresi doldu</span>') + '</td>' +
        '<td><div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-premium-extend" data-id="' + esc(u.id) + '" title="30 gün uzat">' + icon('plus') + '30 Gün</button>' +
          '<button class="gv-btn sm danger" type="button" data-gv-action="admin-premium-cancel" data-id="' + esc(u.id) + '">' + icon('ban') + 'İptal</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    return paneHead('Premium Üyelikler', 'Aktif ve süresi dolmuş premium üyelikleri görüntüle, yenileme tarihlerini yönet.',
        '<span class="gv-chip ultra">' + icon('crown') + fmtNumber(getActivePremiumCount()) + ' aktif üye</span>' +
        '<span class="gv-chip info">' + icon('credit-card') + fmtMoney(getMonthlyRevenue()) + ' / ay</span>') +
      '<div class="gv-toolbar">' +
        '<input class="gv-input grow" id="gvAdminPremiumSearch" type="search" placeholder="Üye adı, e-posta veya ID ara..." value="' + esc(adminUi.premiumQuery) + '" autocomplete="off" aria-label="Premium üye ara">' +
        '<select class="gv-select" id="gvAdminPremiumPlan" aria-label="Premium paket filtresi"><option value="all"' + sel('all', adminUi.premiumPlan) + '>Tüm premium paketler</option>' +
          paidPlans.map((p) => '<option value="' + esc(p.id) + '"' + sel(p.id, adminUi.premiumPlan) + '>' + esc(p.name) + '</option>').join('') +
        '</select>' +
        '<button class="gv-btn" type="button" data-gv-action="admin-reset-premium-filters">' + icon('refresh') + 'Temizle</button>' +
      '</div>' +
      '<div class="gv-table-wrap"><table class="gv-table" style="min-width:1060px">' +
        '<thead><tr><th>Üye</th><th>Paket</th><th>Başlangıç</th><th>Yenilenme</th><th class="num">Kalan</th><th>Otomatik Yenileme</th><th>Durum</th><th>İşlemler</th></tr></thead>' +
        '<tbody>' + (rows || '<tr><td colspan="8"><div class="gv-empty">Filtrelere uygun premium üyelik bulunamadı.</div></td></tr>') + '</tbody>' +
      '</table></div>' +
      pagerHtml('admin-premium', pg);
  }

  /* ------------------------------ Admin: Paketler ------------------------------ */
  function hexColor(value, fallback) {
    const v = String(value || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v : (fallback || '#7c5cff');
  }

  function renderAdminPlans() {
    const showForm = !!adminUi.planForm;
    const editing = adminUi.planForm && adminUi.planForm.id ? findPlan(adminUi.planForm.id) : null;
    const pf = editing || { name: '', tag: '', price: 49, period: 'ay', icon: 'crown', color: '#7c5cff', desc: '', features: [] };
    const isFreeEdit = !!editing && editing.id === 'free';
    let formHtml = '';
    if (showForm) {
      formHtml = '<form class="gv-form" data-gv-form="admin-plan">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Paketi Düzenle: ' + esc(editing.name) : 'Yeni Paket Oluştur') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Paket Adı<input class="gv-input" name="name" required maxlength="30" value="' + esc(pf.name) + '" placeholder="Örn. Pro"></label>' +
          '<label class="gv-field">Etiket<input class="gv-input" name="tag" maxlength="24" value="' + esc(pf.tag || '') + '" placeholder="Örn. En Avantajlı"></label>' +
          '<label class="gv-field">Aylık Ücret (₺)<input class="gv-input" name="price" type="number" min="0" max="100000" step="1" value="' + esc(pf.price) + '"' + (isFreeEdit ? ' readonly title="Ücretsiz paket her zaman 0 ₺ kalır"' : ' required') + '></label>' +
          '<label class="gv-field">Fatura Dönemi<select class="gv-select" name="period">' +
            ['ay', 'yıl', 'hafta'].map((p) => '<option value="' + p + '"' + sel(p, pf.period || 'ay') + '>' + (p === 'ay' ? 'Aylık' : p === 'yıl' ? 'Yıllık' : 'Haftalık') + '</option>').join('') +
          '</select></label>' +
          '<label class="gv-field">İkon<select class="gv-select" name="icon">' +
            ICON_OPTIONS.map((ic) => '<option value="' + ic + '"' + sel(ic, pf.icon || 'crown') + '>' + ic + '</option>').join('') +
          '</select></label>' +
          '<label class="gv-field">Vurgu Rengi<input class="gv-color" name="color" type="color" value="' + hexColor(pf.color, '#7c5cff') + '"></label>' +
          '<label class="gv-field full">Kısa Açıklama<input class="gv-input" name="desc" maxlength="140" value="' + esc(pf.desc || '') + '" placeholder="Paketin avantajını tek cümleyle anlat"></label>' +
          '<label class="gv-field full">Özellikler (her satıra bir özellik)<textarea class="gv-textarea" name="features" rows="5" placeholder="Tüm oyunlara erişim&#10;Günlük XP bonusu">' + esc((pf.features || []).join('\n')) + '</textarea></label>' +
        '</div>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="planForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Paketi Oluştur') + '</button>' +
        '</div>' +
      '</form>';
    }

    const items = state.plans.map((p) => {
      const paid = isPaidPlan(p);
      const members = state.users.filter((u) => p.id === 'free' ? u.planId === 'free' : (u.planId === p.id && premiumInfo(u).active)).length;
      const feats = (p.features || []).length;
      return '<div class="gv-item">' +
        '<span class="gv-item-ico" style="color:' + hexColor(p.color, '#a78bfa') + '">' + icon(p.icon || 'crown') + '</span>' +
        '<div class="gv-item-main"><b>' + esc(p.name) + ' <span class="gv-chip' + (p.id === 'ultimate' ? ' ultra' : (p.id === 'plus' ? ' plus' : '')) + '">' + esc(p.tag || 'Paket') + '</span></b>' +
          '<span>' + esc(p.desc || '') + '</span>' +
          '<span>' + esc(fmtMoney(p.price)) + ' / ' + esc(p.period || 'ay') + ' · ' + feats + ' özellik · ' + fmtNumber(members) + ' üye' + (paid ? ' · aktif' : '') + '</span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-plan-edit" data-id="' + esc(p.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm danger" type="button" data-gv-action="admin-plan-delete" data-id="' + esc(p.id) + '"' + (p.id === 'free' ? ' disabled title="Ücretsiz paket silinemez"' : '') + '>' + icon('trash') + 'Sil</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return paneHead('Paket Yönetimi', 'Üyelik paketlerini oluştur, fiyatlarını ve özelliklerini düzenle. Değişiklikler ana sayfadaki plan kartlarına anında yansır.',
        '<button class="gv-btn primary" type="button" data-gv-action="admin-plan-new">' + icon('plus') + 'Yeni Paket</button>') +
      formHtml +
      '<div class="gv-info-box">' + icon('info') + '<span><b>Free</b> paketi silinemez ve ücreti her zaman 0 ₺’dir. Ücretli bir paketi silersen o paketteki üyeler otomatik olarak <b>Free</b> plana alınır. Fatura ve abonelik geçmişi korunur.</span></div>' +
      '<div class="gv-list">' + items + '</div>';
  }

  /* ------------------------------ Admin: Oyunlar ------------------------------ */
  function renderAdminGames() {
    const editing = adminUi.gameForm && adminUi.gameForm.id
      ? getAllCatalogGames().find((g) => g.id === adminUi.gameForm.id) || null
      : null;
    const genreCats = getCategories().filter((c) => c.group === 'genres');
    let formHtml = '';
    if (adminUi.gameForm) {
      const g = editing || {
        title: '', subtitle: '', primaryGenre: '', genreLabel: '',
        genres: genreCats.length ? [genreCats[0].id] : [],
        url: 'games/', cover: 'assets/img/screens/project-abyss.jpg', badge: 'Yeni', version: 'v1.0',
        players: 'Tek Oyunculu', engine: 'Web', tagline: '', description: '', isNew: true
      };
      formHtml = '<form class="gv-form" data-gv-form="admin-game">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Oyunu Düzenle: ' + esc(g.title) : 'Yeni Oyun Ekle') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Oyun Adı<input class="gv-input" name="title" required maxlength="60" value="' + esc(g.title) + '" placeholder="Örn. Uzay Yarışı"></label>' +
          '<label class="gv-field">Alt Başlık<input class="gv-input" name="subtitle" maxlength="60" value="' + esc(g.subtitle || '') + '" placeholder="Örn. Galaksi Turu"></label>' +
          '<label class="gv-field">Birincil Tür<input class="gv-input" name="primaryGenre" required maxlength="40" value="' + esc(g.primaryGenre || '') + '" placeholder="Örn. Yarış"></label>' +
          '<label class="gv-field">Tür Etiketi<input class="gv-input" name="genreLabel" maxlength="60" value="' + esc(g.genreLabel || '') + '" placeholder="Kartta görünen tür yazısı"></label>' +
          '<label class="gv-field">Oyun Klasörü / URL<input class="gv-input" name="url" required maxlength="160" value="' + esc(g.url || 'games/') + '" placeholder="games/yeni-oyun/"></label>' +
          '<label class="gv-field">Kapak Görseli URL<input class="gv-input" name="cover" list="gvCoverList" maxlength="200" value="' + esc(g.cover || '') + '" placeholder="assets/img/screens/oyun.jpg"></label>' +
          '<label class="gv-field">Rozet<input class="gv-input" name="badge" maxlength="24" value="' + esc(g.badge || '') + '" placeholder="Yeni, Öne Çıkan..."></label>' +
          '<label class="gv-field">Sürüm<input class="gv-input" name="version" maxlength="16" value="' + esc(g.version || 'v1.0') + '"></label>' +
          '<label class="gv-field">Oyuncu Modu<input class="gv-input" name="players" maxlength="32" value="' + esc(g.players || 'Tek Oyunculu') + '"></label>' +
          '<label class="gv-field">Motor / Teknoloji<input class="gv-input" name="engine" maxlength="40" value="' + esc(g.engine || 'Web') + '"></label>' +
          '<label class="gv-field full">Kısa Tanıtım (tagline)<input class="gv-input" name="tagline" maxlength="160" value="' + esc(g.tagline || '') + '"></label>' +
          '<label class="gv-field full">Açıklama<textarea class="gv-textarea" name="description" rows="3" maxlength="1200">' + esc(g.description || '') + '</textarea></label>' +
          '<div class="gv-field full">Kategoriler<div class="gv-checks">' +
            (genreCats.length ? genreCats.map((c) => '<label class="gv-check"><input type="checkbox" name="genres" value="' + esc(c.id) + '"' + ((g.genres || []).indexOf(c.id) !== -1 ? ' checked' : '') + '>' + esc(c.label) + '</label>').join('') : '<span class="gv-chip warn">Henüz kategori yok — Kategoriler sekmesinden ekleyebilirsin.</span>') +
          '</div></div>' +
          '<div class="gv-field full"><label class="gv-check"><input type="checkbox" name="isNew"' + (g.isNew ? ' checked' : '') + '> “Yeni Çıkanlar” bölümünde göster</label></div>' +
        '</div>' +
        '<datalist id="gvCoverList">' + BASE_GAMES.map((x) => '<option value="' + esc(x.cover) + '"></option>').join('') + '</datalist>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="gameForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Oyunu Ekle') + '</button>' +
        '</div>' +
      '</form>';
    }

    const items = getAllCatalogGames().map((g) => {
      const custom = isCustomGame(g.id);
      const hidden = isGameHidden(g.id);
      const genreNames = (g.genres || []).map((gid) => {
        const cat = getCategories().find((c) => c.id === gid);
        return cat ? cat.label : gid;
      });
      const toggleLabel = custom ? 'Kaldır' : (hidden ? 'Yayınla' : 'Yayından Kaldır');
      const toggleCls = custom ? ' danger' : (hidden ? ' primary' : ' danger');
      return '<div class="gv-item' + (hidden ? ' is-off' : '') + '">' +
        '<img class="gv-item-img" src="' + esc(g.cover || '') + '" alt="" loading="lazy">' +
        '<div class="gv-item-main"><b>' + esc(g.title) + ' ' + (hidden ? '<span class="gv-chip bad">Yayında değil</span>' : '<span class="gv-chip ok">Yayında</span>') + (custom ? ' <span class="gv-chip info">Özel</span>' : '') + '</b>' +
          '<span>' + esc(g.subtitle || '—') + ' · ' + esc(g.primaryGenre || 'Oyun') + ' · ' + esc(g.url || '') + '</span>' +
          '<span>' + esc(genreNames.join(', ') || 'Kategorisiz') + ' · ' + esc(g.version || 'v1.0') + ' · ' + (g.isNew ? 'Yeni' : 'Klasik') + '</span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-game-edit" data-id="' + esc(g.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm' + toggleCls + '" type="button" data-gv-action="admin-game-toggle" data-id="' + esc(g.id) + '">' + icon(custom ? 'trash' : (hidden ? 'eye' : 'ban')) + toggleLabel + '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    const c = adminCounts();
    return paneHead('Oyun Yönetimi', 'Kataloğa yeni oyun ekle, mevcut oyunları düzenle veya yayından kaldır. Değişiklikler portalda anında görünür.',
        '<button class="gv-btn primary" type="button" data-gv-action="admin-game-new">' + icon('plus') + 'Oyun Ekle</button>') +
      formHtml +
      '<div class="gv-info-box">' + icon('info') + '<span>Yerleşik bir oyunu <b>Yayından Kaldır</b> yaptığında oyun dosyaları silinmez; yalnızca katalogdan gizlenir ve istediğin zaman <b>Yayınla</b> ile geri getirilebilir. <b>Özel</b> oyunlar ise bu cihazda saklanır; oyun klasörünü <code>games/</code> altına koymayı unutma.</span></div>' +
      '<p class="gv-friends-note"><b>' + fmtNumber(c.published) + '</b> oyun yayında · <b>' + c.hiddenGames + '</b> gizli · <b>' + c.customGames + '</b> özel oyun</p>' +
      '<div class="gv-list">' + items + '</div>';
  }

  /* ------------------------------ Admin: Kategoriler ------------------------------ */
  function renderAdminCategories() {
    const allCats = getCategories();
    const genreCats = allCats.filter((c) => c.group === 'genres');
    const stored = storedCategories();
    const editing = adminUi.categoryForm && adminUi.categoryForm.id
      ? stored.find((c) => c.id === adminUi.categoryForm.id) || null
      : null;
    const cf = editing || { label: '', icon: 'gamepad' };
    let formHtml = '';
    if (adminUi.categoryForm) {
      formHtml = '<form class="gv-form" data-gv-form="admin-category">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Kategoriyi Düzenle: ' + esc(editing.label) : 'Yeni Kategori Ekle') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Kategori Adı<input class="gv-input" name="label" required maxlength="40" value="' + esc(cf.label) + '" placeholder="Örn. Yarış"></label>' +
          '<label class="gv-field">İkon<select class="gv-select" name="icon">' +
            ICON_OPTIONS.map((ic) => '<option value="' + ic + '"' + sel(ic, cf.icon || 'gamepad') + '>' + ic + '</option>').join('') +
          '</select></label>' +
        '</div>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="categoryForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Kategoriyi Ekle') + '</button>' +
        '</div>' +
      '</form>';
    }

    const published = getPublishedGames();
    const items = genreCats.map((c) => {
      const count = published.filter((g) => (g.genres || []).indexOf(c.id) !== -1).length;
      const builtin = BASE_CATEGORIES.some((b) => b.id === c.id && b.group === 'genres');
      return '<div class="gv-item">' +
        '<span class="gv-item-ico">' + icon(c.icon || 'grid') + '</span>' +
        '<div class="gv-item-main"><b>' + esc(c.label) + ' ' + (builtin ? '' : '<span class="gv-chip info">Özel</span>') + '</b>' +
          '<span>' + count + ' oyun · <code>' + esc(c.id) + '</code></span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-category-edit" data-id="' + esc(c.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm danger" type="button" data-gv-action="admin-category-delete" data-id="' + esc(c.id) + '">' + icon('trash') + 'Sil</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return paneHead('Oyun Kategorileri', 'Tür kategorilerini ekle, yeniden adlandır veya kaldır. Kategoriler kenar çubuğunda ve oyun formlarında otomatik güncellenir.',
        '<button class="gv-btn primary" type="button" data-gv-action="admin-category-new">' + icon('plus') + 'Kategori Ekle</button>') +
      formHtml +
      '<div class="gv-info-box">' + icon('info') + '<span><b>Tüm Oyunlar, Popüler, Yeni Çıkanlar, Favorilerim</b> ve <b>Son Oynadıklarım</b> sabit keşif menüleridir. Buradan yalnızca tür kategorileri yönetilir. Bir kategori silindiğinde o kategorideki oyunlar diğer türleriyle görünmeye devam eder.</span></div>' +
      '<div class="gv-list">' + (items || '<div class="gv-empty">Henüz tür kategorisi yok. Yeni bir kategori ekleyerek başla.</div>') + '</div>';
  }

  /* ------------------------------ Admin: Etkinlikler ------------------------------ */
  function eventSortRank(ev) {
    const st = eventStatus(ev);
    return st === 'active' ? 0 : st === 'upcoming' ? 1 : st === 'disabled' ? 2 : 3;
  }

  function renderAdminEvents() {
    const editing = adminUi.eventForm && adminUi.eventForm.id
      ? state.events.find((e) => e.id === adminUi.eventForm.id) || null
      : null;
    const ev = editing || {
      title: '', gameId: '', desc: '', startsAt: nowIso(), endsAt: new Date(Date.now() + 7 * DAY).toISOString(),
      rewardXp: 250, badge: '', active: true
    };
    const allGames = getAllCatalogGames();
    let formHtml = '';
    if (adminUi.eventForm) {
      formHtml = '<form class="gv-form" data-gv-form="admin-event">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Etkinliği Düzenle: ' + esc(ev.title) : 'Yeni Etkinlik Oluştur') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Etkinlik Adı<input class="gv-input" name="title" required maxlength="70" value="' + esc(ev.title) + '" placeholder="Örn. Kış Turnuvası"></label>' +
          '<label class="gv-field">İlgili Oyun<select class="gv-select" name="gameId"><option value="">Tüm oyunlar (genel etkinlik)</option>' +
            allGames.map((g) => '<option value="' + esc(g.id) + '"' + sel(g.id, ev.gameId || '') + '>' + esc(g.title) + (isGameHidden(g.id) ? ' (yayında değil)' : '') + '</option>').join('') +
          '</select></label>' +
          '<label class="gv-field">Başlangıç Tarihi<input class="gv-input" name="startsAt" type="datetime-local" required value="' + toLocalInput(ev.startsAt) + '"></label>' +
          '<label class="gv-field">Bitiş Tarihi<input class="gv-input" name="endsAt" type="datetime-local" required value="' + toLocalInput(ev.endsAt) + '"></label>' +
          '<label class="gv-field">Ödül XP<input class="gv-input" name="rewardXp" type="number" min="0" max="100000" value="' + esc(Number(ev.rewardXp) || 0) + '"></label>' +
          '<label class="gv-field">Ödül Rozeti (isteğe bağlı)<input class="gv-input" name="badge" maxlength="40" value="' + esc(ev.badge || '') + '" placeholder="Örn. Kış Şampiyonu"></label>' +
          '<label class="gv-field full">Etkinlik Açıklaması<textarea class="gv-textarea" name="desc" rows="3" maxlength="500" placeholder="Etkinliğin kuralını ve ödülünü anlat...">' + esc(ev.desc || '') + '</textarea></label>' +
          '<div class="gv-field full"><label class="gv-check"><input type="checkbox" name="active"' + (ev.active ? ' checked' : '') + '> Etkinlik yayında (aktif)</label></div>' +
        '</div>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="eventForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Etkinliği Oluştur') + '</button>' +
        '</div>' +
      '</form>';
    }

    const list = state.events.slice().sort((a, b) => {
      const diff = eventSortRank(a) - eventSortRank(b);
      if (diff !== 0) return diff;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });
    const items = list.map((x) => {
      const meta = eventStatusMeta(x);
      return '<div class="gv-item' + (eventStatus(x) === 'disabled' ? ' is-off' : '') + '">' +
        '<span class="gv-item-ico">' + icon('calendar') + '</span>' +
        '<div class="gv-item-main"><b>' + esc(x.title) + ' <span class="gv-chip ' + meta.cls + '">' + meta.label + '</span>' +
          (x.badge ? ' <span class="gv-chip info">' + icon('award') + esc(x.badge) + '</span>' : '') + '</b>' +
          '<span>' + esc(eventGameTitle(x.gameId)) + ' · ' + esc(fmtDateTime(x.startsAt)) + ' – ' + esc(fmtDateTime(x.endsAt)) + '</span>' +
          '<span>' + esc(x.desc || '') + '</span>' +
          '<span>Ödül: +' + fmtNumber(x.rewardXp || 0) + ' XP' + (x.badge ? ' + “' + esc(x.badge) + '” rozeti' : '') + '</span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-event-edit" data-id="' + esc(x.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm' + (x.active ? ' danger' : ' primary') + '" type="button" data-gv-action="admin-event-toggle" data-id="' + esc(x.id) + '">' + icon(x.active ? 'ban' : 'eye') + (x.active ? 'Devre Dışı' : 'Yayınla') + '</button>' +
          '<button class="gv-btn sm icon danger" type="button" data-gv-action="admin-event-delete" data-id="' + esc(x.id) + '" title="Etkinliği sil">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    const c = adminCounts();
    return paneHead('Etkinlik Yönetimi', 'Etkinlik oluştur, ödülleri belirle ve yayın durumunu yönet. Aktif etkinlikler kullanıcı panelinde “Katıl” butonuyla görünür.',
        '<button class="gv-btn primary" type="button" data-gv-action="admin-event-new">' + icon('plus') + 'Etkinlik Oluştur</button>') +
      formHtml +
      '<div class="gv-info-box">' + icon('info') + '<span><b>' + c.activeEvents + '</b> aktif, <b>' + c.upcomingEvents + '</b> yaklaşan, <b>' + c.endedEvents + '</b> sona ermiş etkinlik var. Kullanıcılar yalnızca tarih aralığı içindeki aktif etkinliklere katılabilir; katıldıklarında XP ve rozet ödüllerini anında alır.</span></div>' +
      '<div class="gv-list">' + (items || '<div class="gv-empty">Henüz etkinlik yok. İlk etkinliği oluşturmak için “Etkinlik Oluştur”a tıkla.</div>') + '</div>';
  }

  /* ------------------------------ Admin: Ödüller ------------------------------ */
  function renderAdminRewards() {
    const me = currentUser();
    const userOptions = state.users.map((u) =>
      '<option value="' + esc(u.id) + '"' + (u.id === (me && me.id) ? ' selected' : '') + '>' +
      esc(u.name) + ' · ' + esc(u.id) + (u.banned ? ' (Yasaklı)' : '') + '</option>'
    ).join('');
    const grantForm = '<form class="gv-form" data-gv-form="admin-grant">' +
      '<h4>' + icon('gift') + 'Ödül Dağıt</h4>' +
      '<div class="gv-form-grid">' +
        '<label class="gv-field">Kullanıcı<select class="gv-select" name="userId" required>' + userOptions + '</select></label>' +
        '<label class="gv-field">Ödül Türü<select class="gv-select" name="type" data-gv-reward-type>' +
          '<option value="xp">XP Ekle</option><option value="badge">Rozet Ver</option>' +
          '<option value="premium">Premium Gün Hediye Et</option><option value="plan">Paket Tanımla</option>' +
        '</select></label>' +
        '<label class="gv-field" data-gv-grant-field="xp">XP Miktarı<input class="gv-input" name="xpAmount" type="number" min="1" max="1000000" value="100"></label>' +
        '<label class="gv-field" data-gv-grant-field="badge" hidden>Rozet Adı<input class="gv-input" name="badgeName" maxlength="40" placeholder="Örn. Turnuva Şampiyonu"></label>' +
        '<label class="gv-field" data-gv-grant-field="premium" hidden>Hediye Gün Sayısı<input class="gv-input" name="days" type="number" min="1" max="3650" value="30"></label>' +
        '<label class="gv-field" data-gv-grant-field="plan" hidden>Yeni Paket<select class="gv-select" name="planId">' + planOptions('plus') + '</select></label>' +
        '<label class="gv-field full">Not (isteğe bağlı)<input class="gv-input" name="note" maxlength="120" placeholder="Örn. Etkinlik ödülü, topluluk katkısı..."></label>' +
      '</div>' +
      '<div class="gv-form-actions"><button class="gv-btn primary" type="submit">' + icon('gift') + 'Ödülü Dağıt</button></div>' +
    '</form>';

    const grants = state.grants.slice(0, 6);
    const grantsHtml = '<h4 class="gv-subhead">' + icon('clock') + 'Son Dağıtılan Ödüller</h4>' +
      (grants.length
        ? '<div class="gv-list">' + grants.map((g) =>
            '<div class="gv-item"><span class="gv-item-ico">' + icon('gift') + '</span>' +
            '<div class="gv-item-main"><b>' + esc(g.userName) + ' — ' + esc(g.reward) + '</b>' +
            '<span>' + esc(g.note || 'Not belirtilmedi') + ' · ' + esc(fmtDateTime(g.date)) + '</span></div></div>'
          ).join('') + '</div>'
        : '<div class="gv-empty">Henüz ödül dağıtılmadı.</div>');

    /* Ödül kataloğu formu */
    const editing = adminUi.rewardForm && adminUi.rewardForm.id
      ? state.rewards.find((r) => r.id === adminUi.rewardForm.id) || null
      : null;
    const rf = editing || { title: '', desc: '', icon: 'gift', plans: ['plus', 'ultimate'], xp: 100, badge: '', cooldownHours: 24, active: true };
    let rewardForm = '';
    if (adminUi.rewardForm) {
      const rewardPlanOptions = state.plans.filter((p) => p.id !== 'free').length
        ? state.plans.filter((p) => p.id !== 'free')
        : state.plans;
      rewardForm = '<form class="gv-form" data-gv-form="admin-reward">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Ödülü Düzenle: ' + esc(editing.title) : 'Yeni Premium Ödül Kuralı') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Ödül Adı<input class="gv-input" name="title" required maxlength="50" value="' + esc(rf.title) + '" placeholder="Örn. Haftalık XP Bonusu"></label>' +
          '<label class="gv-field">İkon<select class="gv-select" name="icon">' +
            ICON_OPTIONS.map((ic) => '<option value="' + ic + '"' + sel(ic, rf.icon || 'gift') + '>' + ic + '</option>').join('') +
          '</select></label>' +
          '<label class="gv-field">Verilecek XP<input class="gv-input" name="xp" type="number" min="0" max="100000" value="' + esc(Number(rf.xp) || 0) + '"></label>' +
          '<label class="gv-field">Bekleme Süresi (saat)<input class="gv-input" name="cooldownHours" type="number" min="0" max="8760" value="' + esc(Number(rf.cooldownHours) || 0) + '" title="24 = günlük, 168 = haftalık, 0 = tek seferlik"></label>' +
          '<label class="gv-field">Verilecek Rozet (isteğe bağlı)<input class="gv-input" name="badge" maxlength="40" value="' + esc(rf.badge || '') + '" placeholder="Örn. Haftanın Yıldızı"></label>' +
          '<div class="gv-field">Uygun Paketler<div class="gv-checks">' +
            rewardPlanOptions.map((p) => '<label class="gv-check"><input type="checkbox" name="plans" value="' + esc(p.id) + '"' + ((rf.plans || []).indexOf(p.id) !== -1 ? ' checked' : '') + '>' + esc(p.name) + '</label>').join('') +
          '</div></div>' +
          '<label class="gv-field full">Açıklama<input class="gv-input" name="desc" maxlength="160" value="' + esc(rf.desc || '') + '" placeholder="Kullanıcı panelinde görünecek açıklama"></label>' +
          '<div class="gv-field full"><label class="gv-check"><input type="checkbox" name="active"' + (rf.active !== false ? ' checked' : '') + '> Ödül aktif (kullanıcı panelinde görünür)</label></div>' +
        '</div>' +
        '<p class="gv-plans-note" style="margin-top:8px">' + icon('info') + '<span>Bekleme süresi: <b>24</b> günlük, <b>168</b> haftalık, <b>0</b> tek seferlik ödül içindir. Paket seçilmezse ödül hiçbir kullanıcıya görünmez.</span></p>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="rewardForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Ödülü Ekle') + '</button>' +
        '</div>' +
      '</form>';
    }

    const rewardItems = state.rewards.map((r) => {
      const cadence = Number(r.cooldownHours) > 0
        ? (Number(r.cooldownHours) === 24 ? 'Günlük' : Number(r.cooldownHours) === 168 ? 'Haftalık' : 'Her ' + r.cooldownHours + ' saatte bir')
        : 'Tek seferlik';
      const bits = [];
      if (Number(r.xp) > 0) bits.push('+' + fmtNumber(r.xp) + ' XP');
      if (r.badge) bits.push('“' + r.badge + '” rozeti');
      return '<div class="gv-item' + (r.active === false ? ' is-off' : '') + '">' +
        '<span class="gv-item-ico">' + icon(r.icon || 'gift') + '</span>' +
        '<div class="gv-item-main"><b>' + esc(r.title) + ' ' + (r.active === false ? '<span class="gv-chip bad">Pasif</span>' : '<span class="gv-chip ok">Aktif</span>') + ' ' +
          (r.plans || []).map((pid) => planChip(pid)).join(' ') + '</b>' +
          '<span>' + esc(r.desc || '') + '</span>' +
          '<span>' + esc(cadence) + (bits.length ? ' · ' + esc(bits.join(' + ')) : '') + '</span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-reward-edit" data-id="' + esc(r.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm danger" type="button" data-gv-action="admin-reward-delete" data-id="' + esc(r.id) + '">' + icon('trash') + 'Sil</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return paneHead('Ödül Yönetimi', 'Kullanıcılara XP, rozet, premium gün veya paket dağıt; premium ödül kurallarını oluştur ve düzenle.', '') +
      grantForm +
      grantsHtml +
      '<h4 class="gv-subhead" style="margin-top:18px">' + icon('gift') + 'Premium Ödül Kataloğu <span class="gv-chip">' + state.rewards.length + ' kural</span>' +
        '<button class="gv-btn sm primary" type="button" data-gv-action="admin-reward-new" style="margin-left:auto">' + icon('plus') + 'Ödül Kuralı Ekle</button></h4>' +
      rewardForm +
      '<div class="gv-list">' + (rewardItems || '<div class="gv-empty">Henüz premium ödül kuralı yok.</div>') + '</div>';
  }

  /* ------------------------------ Admin: Duyurular ------------------------------ */
  function renderAdminAnnouncements() {
    const editing = adminUi.annForm && adminUi.annForm.id
      ? state.announcements.find((a) => a.id === adminUi.annForm.id) || null
      : null;
    const an = editing || { title: '', tag: 'DUYURU', text: '', active: true, pinned: false };
    const tags = ['DUYURU', 'YENİ', 'GÜNCELLEME', 'ETKİNLİK', 'İNDİRİM', 'BAKIM'];
    let formHtml = '';
    if (adminUi.annForm) {
      formHtml = '<form class="gv-form" data-gv-form="admin-announcement">' +
        '<h4>' + icon(editing ? 'edit' : 'plus') + (editing ? 'Duyuruyu Düzenle' : 'Yeni Duyuru Oluştur') + '</h4>' +
        '<div class="gv-form-grid">' +
          '<label class="gv-field">Başlık<input class="gv-input" name="title" required maxlength="90" value="' + esc(an.title) + '" placeholder="Örn. Yeni sezon başladı"></label>' +
          '<label class="gv-field">Etiket<select class="gv-select" name="tag">' +
            tags.map((t) => '<option value="' + esc(t) + '"' + sel(t, an.tag || 'DUYURU') + '>' + esc(t) + '</option>').join('') +
          '</select></label>' +
          '<label class="gv-field full">Duyuru Metni<textarea class="gv-textarea" name="text" rows="3" maxlength="420" required placeholder="Kullanıcılara iletmek istediğin mesaj...">' + esc(an.text || '') + '</textarea></label>' +
          '<div class="gv-field full"><div class="gv-checks">' +
            '<label class="gv-check"><input type="checkbox" name="active"' + (an.active ? ' checked' : '') + '> Yayında</label>' +
            '<label class="gv-check"><input type="checkbox" name="pinned"' + (an.pinned ? ' checked' : '') + '> Sabitle (duyuru şeridinde önce göster)</label>' +
          '</div></div>' +
        '</div>' +
        '<div class="gv-form-actions">' +
          '<button class="gv-btn" type="button" data-gv-action="admin-form-cancel" data-form="annForm">Vazgeç</button>' +
          '<button class="gv-btn primary" type="submit">' + icon('check') + (editing ? 'Değişiklikleri Kaydet' : 'Duyuruyu Yayınla') + '</button>' +
        '</div>' +
      '</form>';
    }

    const list = state.announcements.slice().sort((a, b) => {
      const pin = Number(!!b.pinned) - Number(!!a.pinned);
      if (pin !== 0) return pin;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    const items = list.map((a) =>
      '<div class="gv-item' + (a.active ? '' : ' is-off') + '">' +
        '<span class="gv-item-ico">' + icon('megaphone') + '</span>' +
        '<div class="gv-item-main"><b><span class="gv-announce-tag" style="margin-right:6px">' + esc(a.tag || 'DUYURU') + '</span>' + esc(a.title) +
          (a.active ? ' <span class="gv-chip ok">Yayında</span>' : ' <span class="gv-chip bad">Pasif</span>') +
          (a.pinned ? ' <span class="gv-chip warn">' + icon('star') + 'Sabit</span>' : '') + '</b>' +
          '<span>' + esc(a.text) + '</span>' +
          '<span>' + esc(fmtDateTime(a.createdAt)) + '</span></div>' +
        '<div class="gv-item-actions">' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-ann-edit" data-id="' + esc(a.id) + '">' + icon('edit') + 'Düzenle</button>' +
          '<button class="gv-btn sm" type="button" data-gv-action="admin-ann-pin" data-id="' + esc(a.id) + '" title="Sabitle / kaldır">' + icon('star') + (a.pinned ? 'Sabitlemeyi Kaldır' : 'Sabitle') + '</button>' +
          '<button class="gv-btn sm' + (a.active ? ' danger' : ' primary') + '" type="button" data-gv-action="admin-ann-toggle" data-id="' + esc(a.id) + '">' + icon(a.active ? 'ban' : 'eye') + (a.active ? 'Yayından Kaldır' : 'Yayınla') + '</button>' +
          '<button class="gv-btn sm icon danger" type="button" data-gv-action="admin-ann-delete" data-id="' + esc(a.id) + '" title="Duyuruyu sil">' + icon('trash') + '</button>' +
        '</div>' +
      '</div>'
    ).join('');

    const c = adminCounts();
    return paneHead('Duyuru Yönetimi', 'Ana sayfadaki duyuru şeridinde gösterilecek mesajları yayınla, sabitle veya kaldır.',
        '<button class="gv-btn primary" type="button" data-gv-action="admin-ann-new">' + icon('plus') + 'Yeni Duyuru</button>') +
      formHtml +
      '<div class="gv-info-box">' + icon('info') + '<span>Şu anda <b>' + c.activeAnnouncementsCount + '</b> duyuru yayında. Ana sayfada sabitlenmiş en güncel aktif duyuru gösterilir; kullanıcı kapatırsa bir sonraki aktif duyuru görünür.</span></div>' +
      '<div class="gv-list">' + (items || '<div class="gv-empty">Henüz duyuru yok.</div>') + '</div>';
  }

  /* ------------------------------ Admin: İstatistikler ------------------------------ */
  function renderAdminStats() {
    const c = adminCounts();
    const conversion = c.totalUsers ? Math.round((c.premiumUsers / c.totalUsers) * 1000) / 10 : 0;
    const weeklyVals = (state.analytics.weeklyPlays || []).map((v) => Number(v) || 0);
    const weeklyTotal = weeklyVals.reduce((s, v) => s + v, 0);
    const totalGamesAll = state.users.reduce((s, u) => s + (Number(u.totalGames) || 0), 0);
    const totalSecondsAll = state.users.reduce((s, u) => s + (Number(u.totalSeconds) || 0), 0);
    const avgSession = totalGamesAll ? Math.round(totalSecondsAll / totalGamesAll) : 0;
    const mrr = getMonthlyRevenue();
    const paidPlans = state.plans.filter(isPaidPlan);
    const planRows = paidPlans.map((p) => {
      const members = state.users.filter((u) => premiumInfo(u).active && u.planId === p.id).length;
      const rev = members * (Number(p.price) || 0);
      return { p, members, rev };
    }).sort((a, b) => b.rev - a.rev);
    const revenueRows = planRows.map((x) =>
      '<tr><td><b>' + esc(x.p.name) + '</b> ' + planChip(x.p.id) + '</td>' +
      '<td class="num">' + fmtNumber(x.members) + '</td>' +
      '<td class="num">' + esc(fmtMoney(x.p.price)) + ' / ' + esc(x.p.period || 'ay') + '</td>' +
      '<td class="num">' + esc(fmtMoney(x.rev)) + '</td>' +
      '<td class="num">%' + (mrr ? (Math.round((x.rev / mrr) * 1000) / 10).toLocaleString('tr-TR') : '0') + '</td></tr>'
    ).join('');

    return paneHead('İstatistikler', 'Oynama, kullanıcı bağlılığı ve premium gelir metriklerini detaylı incele.',
        '<span class="gv-chip info">' + icon('chart') + 'Demo analitik</span>') +
      '<div class="gv-kpis">' +
        '<div class="gv-kpi"><span class="ic">' + icon('chart') + '</span><b>' + fmtNumber(weeklyTotal) + '</b><span>Haftalık Oynama</span><small>Son 7 gün toplamı</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('clock') + '</span><b>' + esc(fmtDuration(avgSession)) + '</b><span>Ortalama Oturum</span><small>Kullanıcı başına ortalama</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('crown') + '</span><b>%' + conversion.toLocaleString('tr-TR') + '</b><span>Premium Dönüşüm</span><small>' + fmtNumber(c.premiumUsers) + ' / ' + fmtNumber(c.totalUsers) + ' kullanıcı</small></div>' +
        '<div class="gv-kpi"><span class="ic">' + icon('credit-card') + '</span><b>' + fmtMoney(mrr) + '</b><span>Tahmini Aylık Gelir</span><small>Aktif premium üyelikler</small></div>' +
      '</div>' +
      '<div class="gv-two">' +
        '<div class="gv-chart-card"><h4>' + icon('chart') + 'Haftalık Oynama Trendi <small>Son 7 gün</small></h4>' + weeklyBarsChartHtml() + '</div>' +
        '<div class="gv-chart-card"><h4>' + icon('users') + 'Paket Dağılımı <small>' + fmtNumber(c.totalUsers) + ' kullanıcı</small></h4>' + donutChartHtml() + '</div>' +
      '</div>' +
      '<div class="gv-two">' +
        '<div class="gv-chart-card"><h4>' + icon('fire') + 'Oyun Popülerliği <small>Toplam oynama</small></h4>' + topGamesHtml(5) + '</div>' +
        '<div class="gv-chart-card"><h4>' + icon('grid') + 'Kategori İlgi Dağılımı <small>Oynama sayısına göre</small></h4>' + categoryStatsHtml() + '</div>' +
      '</div>' +
      '<div class="gv-chart-card"><h4>' + icon('credit-card') + 'Paket Bazlı Gelir Tablosu <small>Toplam ' + fmtMoney(mrr) + ' / ay</small></h4>' +
        (planRows.length
          ? '<div class="gv-table-wrap"><table class="gv-table"><thead><tr><th>Paket</th><th class="num">Aktif Üye</th><th class="num">Aylık Ücret</th><th class="num">Aylık Gelir</th><th class="num">Pay</th></tr></thead>' +
            '<tbody>' + revenueRows + '</tbody>' +
            '<tfoot><tr><td><b>Toplam</b></td><td class="num"><b>' + fmtNumber(planRows.reduce((s, x) => s + x.members, 0)) + '</b></td><td></td><td class="num"><b>' + fmtMoney(mrr) + '</b></td><td class="num"><b>%100</b></td></tr></tfoot>' +
            '</table></div>'
          : '<div class="gv-empty">Ücretli paket tanımlı değil.</div>') +
      '</div>' +
      '<div class="gv-chart-card" style="margin-top:12px"><h4>' + icon('info') + 'Topluluk Özeti</h4>' +
        '<div class="gv-kv"><span>Toplam kullanıcı</span><b>' + fmtNumber(c.totalUsers) + '</b></div>' +
        '<div class="gv-kv"><span>Aktif premium üye</span><b>' + fmtNumber(c.premiumUsers) + '</b></div>' +
        '<div class="gv-kv"><span>Yasaklı kullanıcı</span><b>' + fmtNumber(c.bannedUsers) + '</b></div>' +
        '<div class="gv-kv"><span>Bu hafta katılan kullanıcı</span><b>' + fmtNumber(c.newUsers7) + '</b></div>' +
        '<div class="gv-kv"><span>Toplam oynama (kayıtlı)</span><b>' + fmtNumber(totalGamesAll) + '</b></div>' +
        '<div class="gv-kv"><span>Toplam oyun süresi (kayıtlı)</span><b>' + esc(fmtDuration(totalSecondsAll)) + '</b></div>' +
        '<div class="gv-kv"><span>Açık / incelemede şikâyet</span><b>' + fmtNumber(c.openReports) + '</b></div>' +
      '</div>';
  }

  /* ------------------------------ Admin: Moderasyon ------------------------------ */
  function reportStatusMeta(status) {
    if (status === 'open') return { label: 'Açık', cls: 'bad' };
    if (status === 'reviewing') return { label: 'İncelemede', cls: 'warn' };
    if (status === 'resolved') return { label: 'Çözüldü', cls: 'ok' };
    if (status === 'dismissed') return { label: 'Reddedildi', cls: '' };
    return { label: status || '—', cls: '' };
  }

  function renderAdminModeration() {
    const filters = [
      { id: 'all', label: 'Tümü' }, { id: 'open', label: 'Açık' }, { id: 'reviewing', label: 'İncelemede' },
      { id: 'resolved', label: 'Çözüldü' }, { id: 'dismissed', label: 'Reddedildi' }
    ];
    const counts = { all: state.reports.length };
    ['open', 'reviewing', 'resolved', 'dismissed'].forEach((s) => { counts[s] = state.reports.filter((r) => r.status === s).length; });
    const filter = filters.some((f) => f.id === adminUi.reportFilter) ? adminUi.reportFilter : 'all';
    const list = state.reports.filter((r) => filter === 'all' || r.status === filter)
      .slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const items = list.map((r) => {
      const sm = reportStatusMeta(r.status);
      const reporter = getUserById(r.reporterId);
      const target = getUserById(r.targetId);
      const game = r.gameId ? getAllCatalogGames().find((g) => g.id === r.gameId) : null;
      let actions = '';
      if (r.status === 'open') {
        actions += '<button class="gv-btn sm" type="button" data-gv-action="admin-report-status" data-id="' + esc(r.id) + '" data-status="reviewing">' + icon('eye') + 'İncelemeye Al</button>';
      }
      if (r.status === 'open' || r.status === 'reviewing') {
        actions += '<button class="gv-btn sm primary" type="button" data-gv-action="admin-report-status" data-id="' + esc(r.id) + '" data-status="resolved">' + icon('check') + 'Çözüldü</button>';
        actions += '<button class="gv-btn sm" type="button" data-gv-action="admin-report-status" data-id="' + esc(r.id) + '" data-status="dismissed">' + icon('close') + 'Reddet</button>';
      } else {
        actions += '<button class="gv-btn sm" type="button" data-gv-action="admin-report-status" data-id="' + esc(r.id) + '" data-status="open">' + icon('refresh') + 'Yeniden Aç</button>';
      }
      if (target && target.id !== state.currentUserId) {
        if (target.banned) {
          actions += '<span class="gv-chip bad">' + icon('ban') + 'Hedef yasaklı</span>';
        } else {
          actions += '<button class="gv-btn sm danger" type="button" data-gv-action="admin-report-ban" data-id="' + esc(r.id) + '">' + icon('ban') + 'Kullanıcıyı Yasakla</button>';
        }
      }
      return '<div class="gv-report">' +
        '<div class="gv-report-top">' +
          '<span class="gv-report-id">' + esc(r.id) + '</span>' +
          '<span class="gv-chip ' + sm.cls + '">' + esc(sm.label) + '</span>' +
          '<span class="gv-chip">' + icon('flag') + esc(r.reason) + '</span>' +
          (game ? '<span class="gv-chip info">' + icon('gamepad') + esc(game.title) + '</span>' : '') +
        '</div>' +
        '<p class="gv-report-text">' + esc(r.details) + '</p>' +
        '<div class="gv-report-meta">' +
          '<span>Şikâyet eden: <b>' + esc(reporter ? reporter.name : 'Silinmiş kullanıcı') + '</b></span>' +
          '<span>Hedef: <b>' + esc(target ? target.name : 'Silinmiş kullanıcı') + '</b></span>' +
          '<span>Tarih: <b>' + esc(fmtDateTime(r.createdAt)) + '</b></span>' +
          (r.resolution ? '<span>Karar: <b>' + esc(r.resolution) + '</b></span>' : '') +
        '</div>' +
        '<div class="gv-report-actions">' + actions + '</div>' +
      '</div>';
    }).join('');

    const c = adminCounts();
    return paneHead('Şikâyet ve Moderasyon', 'Kullanıcı şikâyetlerini incele, karara bağla ve gerekli durumlarda hesap yaptırımlarını uygula.',
        '<span class="gv-chip ' + (c.openReports ? 'warn' : 'ok') + '">' + icon('flag') + fmtNumber(c.openReports) + ' açık / incelemede</span>') +
      '<div class="gv-filters" role="tablist" aria-label="Şikâyet durumu filtresi">' +
        filters.map((f) => '<button class="gv-filter' + (filter === f.id ? ' active' : '') + '" type="button" data-gv-action="admin-report-filter" data-filter="' + f.id + '">' +
          f.label + ' <span class="gv-tab-count">' + counts[f.id] + '</span></button>').join('') +
      '</div>' +
      (items || '<div class="gv-empty">Bu filtreye uygun şikâyet kaydı yok.</div>');
  }

  /* ==========================================================================
     YÖNETİM PANELİ — VERİ İŞLEMLERİ
     ========================================================================== */
  function resetAdminForms() {
    adminUi.userForm = false;
    adminUi.planForm = null;
    adminUi.gameForm = null;
    adminUi.categoryForm = null;
    adminUi.eventForm = null;
    adminUi.rewardForm = null;
    adminUi.annForm = null;
  }

  function nextUserId() {
    let max = 2248;
    state.users.forEach((u) => {
      const m = /^u-(\d+)$/.exec(u.id || '');
      if (m) max = Math.max(max, Number(m[1]));
    });
    return 'u-' + (max + 1);
  }

  function adminAddUserFromForm(form) {
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim().replace(/\s+/g, ' ');
    const email = String(fd.get('email') || '').trim().toLowerCase();
    if (name.length < 2) { if (window.TDZApp) window.TDZApp.toast('Geçerli bir ad soyad gir.', 'info'); return false; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { if (window.TDZApp) window.TDZApp.toast('Geçerli bir e-posta adresi gir.', 'info'); return false; }
    if (state.users.some((u) => String(u.email || '').toLowerCase() === email)) {
      if (window.TDZApp) window.TDZApp.toast('Bu e-posta adresiyle kayıtlı bir kullanıcı zaten var.', 'info');
      return false;
    }
    const planId = findPlan(String(fd.get('planId') || 'free')) ? String(fd.get('planId') || 'free') : 'free';
    const xp = Math.max(0, Math.min(1000000, Math.floor(Number(fd.get('xp')) || 0)));
    const newUser = {
      id: nextUserId(), name: name.slice(0, 50), email: email.slice(0, 80),
      joinedAt: nowIso(), lastSeenAt: nowIso(),
      planId: 'free', planStartAt: nowIso(), renewsAt: null, autoRenew: false,
      xp, totalGames: 0, totalSeconds: 0, playedGames: [], perGameSeconds: {},
      rewardClaims: {}, customBadges: [], joinedEvents: [],
      friendIds: [], incoming: [], outgoing: [], blocked: [],
      banned: false, paymentMethod: 'Demo Kart •••• 4242', current: false
    };
    state.users.splice(1, 0, newUser);
    adminUi.userForm = false;
    adminUi.userPage = 1;
    logActivity('users', 'Yeni kullanıcı eklendi: ' + newUser.name + ' (' + newUser.id + ').');
    if (planId !== 'free') changePlanForUser(newUser, planId, { method: 'Yönetici Tanımlı' });
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(newUser.name + ' kullanıcısı eklendi' + (planId !== 'free' ? ' · ' + getPlan(planId).name + ' planı tanımlandı.' : '.'), 'users');
    return true;
  }

  function toggleUserBan(userId) {
    const u = getUserById(userId);
    if (!u) return;
    if (u.id === state.currentUserId) {
      if (window.TDZApp) window.TDZApp.toast('Kendi hesabını yasaklayamazsın.', 'info');
      return;
    }
    const willBan = !u.banned;
    const ok = window.confirm(willBan
      ? u.name + ' kullanıcısı yasaklansın mı? Yasaklı kullanıcılar toplulukta görünmez ve arkadaşlık isteklerinden çıkarılır.'
      : u.name + ' kullanıcısının yasağı kaldırılsın mı?');
    if (!ok) return;
    u.banned = willBan;
    u.bannedAt = willBan ? nowIso() : null;
    if (willBan) cleanFriendLists(currentUser());
    logActivity('ban', u.name + ' kullanıcısı ' + (willBan ? 'yasaklandı' : 'yasağı kaldırıldı') + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(u.name + (willBan ? ' yasaklandı.' : ' için yasak kaldırıldı.'), willBan ? 'ban' : 'check');
  }

  function deleteUser(userId) {
    const u = getUserById(userId);
    if (!u) return;
    if (u.id === state.currentUserId) {
      if (window.TDZApp) window.TDZApp.toast('Kendi hesabını silemezsin.', 'info');
      return;
    }
    if (!window.confirm(u.name + ' (' + u.id + ') kullanıcısı kalıcı olarak silinsin mi? Bu işlem geri alınamaz.')) return;
    state.users = state.users.filter((x) => x.id !== userId);
    cleanFriendLists(currentUser());
    logActivity('users', 'Kullanıcı silindi: ' + u.name + ' (' + u.id + ').');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(u.name + ' kullanıcısı silindi.', 'trash');
  }

  function adminExtendPremium(userId, days) {
    const u = getUserById(userId);
    if (!u) return;
    const res = grantPremiumDays(u, days);
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(res.message, 'crown');
  }

  function adminTogglePremiumAutoRenew(userId) {
    const u = getUserById(userId);
    if (!u) return;
    const res = toggleAutoRenewForUser(u);
    if (window.TDZApp) window.TDZApp.toast(res.message, res.ok ? 'refresh' : 'info');
  }

  /* ------------------------------ Paket CRUD ------------------------------ */
  function savePlanFromForm(form) {
    const fd = new FormData(form);
    const existing = adminUi.planForm && adminUi.planForm.id ? findPlan(adminUi.planForm.id) : null;
    const isFree = !!existing && existing.id === 'free';
    const name = String(fd.get('name') || '').trim();
    if (name.length < 2) { if (window.TDZApp) window.TDZApp.toast('Paket adı en az 2 karakter olmalı.', 'info'); return false; }
    if (state.plans.some((p) => p.id !== (existing && existing.id) && norm(p.name) === norm(name))) {
      if (window.TDZApp) window.TDZApp.toast('Bu adda başka bir paket zaten var.', 'info');
      return false;
    }
    let price = isFree ? 0 : Number(fd.get('price'));
    if (!isFree) {
      if (!Number.isFinite(price) || price <= 0) {
        if (window.TDZApp) window.TDZApp.toast('Ücretli bir paketin fiyatı 0’dan büyük olmalı.', 'info');
        return false;
      }
      if (price > 100000) price = 100000;
      price = Math.round(price * 100) / 100;
    }
    const periodRaw = String(fd.get('period') || 'ay');
    const period = ['ay', 'yıl', 'hafta'].indexOf(periodRaw) !== -1 ? periodRaw : 'ay';
    const iconName = ICON_OPTIONS.indexOf(String(fd.get('icon') || '')) !== -1 ? String(fd.get('icon')) : 'crown';
    const color = hexColor(fd.get('color'), '#7c5cff');
    const features = String(fd.get('features') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
    const data = {
      name: name.slice(0, 30), tag: String(fd.get('tag') || '').trim().slice(0, 24) || 'Paket',
      price, period, icon: iconName, color,
      desc: String(fd.get('desc') || '').trim().slice(0, 140),
      features: features.length ? features : ['Temel özellikler']
    };
    if (existing) {
      Object.assign(existing, data);
      logActivity('sliders', existing.name + ' paketi güncellendi.');
    } else {
      const taken = new Set(state.plans.map((p) => p.id));
      const id = uniqueId('plan-' + slugify(name), taken);
      state.plans.push(Object.assign({ id }, data));
      logActivity('sliders', data.name + ' paketi oluşturuldu.');
    }
    adminUi.planForm = null;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(existing ? 'Paket güncellendi.' : 'Yeni paket oluşturuldu.', 'sliders');
    return true;
  }

  function deletePlan(planId) {
    const plan = findPlan(planId);
    if (!plan) return;
    if (planId === 'free') {
      if (window.TDZApp) window.TDZApp.toast('Free paketi silinemez.', 'info');
      return;
    }
    const affected = state.users.filter((u) => u.planId === planId);
    if (!window.confirm(plan.name + ' paketi silinsin mi?' + (affected.length ? ' Bu paketteki ' + affected.length + ' üye Free plana alınacak.' : ''))) return;
    const now = nowIso();
    affected.forEach((u) => {
      state.subscriptions.forEach((sub) => {
        if (sub.userId === u.id && sub.status === 'active') { sub.status = 'cancelled'; sub.endedAt = now; sub.autoRenew = false; }
      });
      u.planId = 'free';
      u.planStartAt = now;
      u.renewsAt = null;
      u.autoRenew = false;
      state.subscriptions.unshift({
        id: uid('SUB'), userId: u.id, planId: 'free', planName: 'Free', amount: 0,
        startedAt: now, renewsAt: null, endedAt: now, status: 'cancelled', autoRenew: false, invoiceId: null
      });
    });
    state.plans = state.plans.filter((p) => p.id !== planId);
    if (adminUi.planForm && adminUi.planForm.id === planId) adminUi.planForm = null;
    if (adminUi.rewardForm && adminUi.rewardForm.id) {
      const rw = state.rewards.find((r) => r.id === adminUi.rewardForm.id);
      if (rw) rw.plans = (rw.plans || []).filter((pid) => pid !== planId);
    }
    logActivity('sliders', plan.name + ' paketi kaldırıldı' + (affected.length ? '; ' + affected.length + ' üye Free plana alındı.' : '.'));
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(plan.name + ' paketi silindi' + (affected.length ? ' · ' + affected.length + ' üye Free plana alındı.' : '.'), 'sliders');
  }

  /* ------------------------------ Oyun CRUD ------------------------------ */
  function normalizeGameUrl(value) {
    let url = String(value || '').trim();
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (/\.html?(\?.*)?$/i.test(url)) return url;
    if (url.charAt(0) === '/') url = url.slice(1);
    return url.endsWith('/') ? url : url + '/';
  }

  function saveGameFromForm(form) {
    const fd = new FormData(form);
    const editing = adminUi.gameForm && adminUi.gameForm.id
      ? getAllCatalogGames().find((g) => g.id === adminUi.gameForm.id) || null
      : null;
    const title = String(fd.get('title') || '').trim();
    const url = normalizeGameUrl(fd.get('url'));
    const genres = fd.getAll('genres').map(String).filter((gid) => getCategories().some((c) => c.id === gid && c.group === 'genres'));
    if (title.length < 2) { if (window.TDZApp) window.TDZApp.toast('Oyun adı en az 2 karakter olmalı.', 'info'); return false; }
    if (!url) { if (window.TDZApp) window.TDZApp.toast('Oyun klasörü / URL alanı zorunlu.', 'info'); return false; }
    if (!genres.length) { if (window.TDZApp) window.TDZApp.toast('En az bir kategori seçmelisin.', 'info'); return false; }
    if (!editing && getAllCatalogGames().some((g) => norm(g.title) === norm(title))) {
      if (window.TDZApp) window.TDZApp.toast('Bu adda bir oyun zaten var. Farklı bir ad seç veya mevcut oyunu düzenle.', 'info');
      return false;
    }
    const primaryGenre = String(fd.get('primaryGenre') || '').trim().slice(0, 40) || 'Oyun';
    const isNew = fd.get('isNew') === 'on';
    const fields = {
      title: title.slice(0, 60),
      subtitle: String(fd.get('subtitle') || '').trim().slice(0, 60),
      primaryGenre,
      genreLabel: String(fd.get('genreLabel') || '').trim().slice(0, 60) || primaryGenre,
      genres,
      url,
      cover: String(fd.get('cover') || '').trim().slice(0, 200) || 'assets/img/screens/project-abyss.jpg',
      badge: String(fd.get('badge') || '').trim().slice(0, 24) || (isNew ? 'Yeni' : 'Oyun'),
      version: String(fd.get('version') || '').trim().slice(0, 16) || 'v1.0',
      players: String(fd.get('players') || '').trim().slice(0, 32) || 'Tek Oyunculu',
      engine: String(fd.get('engine') || '').trim().slice(0, 40) || 'Web',
      tagline: String(fd.get('tagline') || '').trim().slice(0, 160),
      description: String(fd.get('description') || '').trim().slice(0, 1200),
      isNew
    };

    if (editing) {
      state.catalog.edits[editing.id] = Object.assign({}, state.catalog.edits[editing.id] || {}, fields);
      logActivity('gamepad', editing.title + ' oyunu güncellendi.');
      adminUi.gameForm = null;
      saveState();
      applyAndRefreshCatalog();
      refreshUi();
      if (window.TDZApp) window.TDZApp.toast(editing.title + ' güncellendi.', 'gamepad');
      return true;
    }

    const taken = new Set(getAllCatalogGames().map((g) => g.id));
    const id = uniqueId(slugify(title), taken);
    const newGame = normalizeGameForApp(Object.assign({
      id, subtitle: '', primaryGenre, genreLabel: primaryGenre, genres, url,
      cover: fields.cover, badge: fields.badge, version: fields.version,
      players: fields.players, engine: fields.engine, tagline: fields.tagline, description: fields.description, isNew
    }, fields));
    newGame.features = [fields.tagline || 'Tarayıcıda tek tıkla oynanır', 'Klavye ve fare ile oynanır'];
    newGame.controls = [{ keys: ['Fare', 'Klavye'], label: 'Oyun kontrolleri' }];
    newGame.tip = 'Bu oyun Gameverse yönetim paneliyle eklendi. İyi eğlenceler!';
    newGame.keywords = [newGame.title, newGame.subtitle, newGame.primaryGenre, newGame.genreLabel, newGame.tagline, newGame.description, genres.join(' ')].join(' ');
    newGame.rank = 40;
    newGame.featured = false;
    newGame.fileOk = true;
    state.catalog.customGames.push(newGame);
    logActivity('gamepad', newGame.title + ' oyunu kataloğa eklendi.');
    adminUi.gameForm = null;
    saveState();
    applyAndRefreshCatalog();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(newGame.title + ' kataloğa eklendi ve yayınlandı.', 'gamepad');
    return true;
  }

  function toggleGame(id) {
    const g = getAllCatalogGames().find((x) => x.id === id);
    if (!g) return;
    const custom = isCustomGame(id);
    if (custom) {
      if (!window.confirm(g.title + ' oyunu katalogdan kalıcı olarak kaldırılsın mı? (Oyun dosyaları silinmez.)')) return;
      state.catalog.customGames = (state.catalog.customGames || []).filter((x) => x.id !== id);
      delete state.catalog.edits[id];
      state.catalog.hidden = (state.catalog.hidden || []).filter((x) => x !== id);
      if (adminUi.gameForm && adminUi.gameForm.id === id) adminUi.gameForm = null;
      logActivity('gamepad', g.title + ' kataloğdan kaldırıldı.');
      saveState();
      applyAndRefreshCatalog();
      refreshUi();
      if (window.TDZApp) window.TDZApp.toast(g.title + ' katalogdan kaldırıldı.', 'trash');
      return;
    }
    if (isGameHidden(id)) {
      state.catalog.hidden = state.catalog.hidden.filter((x) => x !== id);
      logActivity('gamepad', g.title + ' yeniden yayınlandı.');
      saveState();
      applyAndRefreshCatalog();
      refreshUi();
      if (window.TDZApp) window.TDZApp.toast(g.title + ' yeniden yayınlandı.', 'eye');
      return;
    }
    if (!window.confirm(g.title + ' yayından kaldırılsın mı? Oyun dosyaları silinmez; istediğin zaman yeniden yayınlayabilirsin.')) return;
    state.catalog.hidden.push(id);
    if (adminUi.gameForm && adminUi.gameForm.id === id) adminUi.gameForm = null;
    logActivity('gamepad', g.title + ' yayından kaldırıldı.');
    saveState();
    applyAndRefreshCatalog();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(g.title + ' yayından kaldırıldı.', 'ban');
  }

  /* ------------------------------ Kategori CRUD ------------------------------ */
  function saveCategoryFromForm(form) {
    const fd = new FormData(form);
    const label = String(fd.get('label') || '').trim().replace(/\s+/g, ' ');
    if (label.length < 2) { if (window.TDZApp) window.TDZApp.toast('Kategori adı en az 2 karakter olmalı.', 'info'); return false; }
    const iconName = ICON_OPTIONS.indexOf(String(fd.get('icon') || '')) !== -1 ? String(fd.get('icon')) : 'grid';
    const editingId = adminUi.categoryForm && adminUi.categoryForm.id;
    const cats = storedCategories();
    if (cats.some((c) => c.group === 'genres' && c.id !== editingId && norm(c.label) === norm(label))) {
      if (window.TDZApp) window.TDZApp.toast('Bu adda bir kategori zaten var.', 'info');
      return false;
    }
    if (editingId) {
      const cat = cats.find((c) => c.id === editingId && c.group === 'genres');
      if (!cat) { adminUi.categoryForm = null; renderAdmin(); return false; }
      cat.label = label.slice(0, 40);
      cat.icon = iconName;
      logActivity('grid', cat.label + ' kategorisi güncellendi.');
    } else {
      const id = uniqueId(slugify(label), new Set(cats.map((c) => c.id)));
      cats.push({ id, label: label.slice(0, 40), icon: iconName, group: 'genres' });
      logActivity('grid', label + ' kategorisi eklendi.');
    }
    adminUi.categoryForm = null;
    saveState();
    applyAndRefreshCatalog();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(editingId ? 'Kategori güncellendi.' : 'Yeni kategori eklendi.', 'grid');
    return true;
  }

  function deleteCategory(id) {
    const cats = storedCategories();
    const cat = cats.find((c) => c.id === id && c.group === 'genres');
    if (!cat) return;
    const count = getPublishedGames().filter((g) => (g.genres || []).indexOf(id) !== -1).length;
    if (!window.confirm(cat.label + ' kategorisi silinsin mi?' + (count ? ' Bu kategorideki ' + count + ' oyun diğer türleriyle görünmeye devam eder.' : ''))) return;
    state.catalog.categories = cats.filter((c) => !(c.id === id && c.group === 'genres'));
    if (adminUi.categoryForm && adminUi.categoryForm.id === id) adminUi.categoryForm = null;
    logActivity('grid', cat.label + ' kategorisi kaldırıldı.');
    saveState();
    applyAndRefreshCatalog();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(cat.label + ' kategorisi kaldırıldı.', 'trash');
  }

  /* ------------------------------ Etkinlik CRUD ------------------------------ */
  function saveEventFromForm(form) {
    const fd = new FormData(form);
    const editingId = adminUi.eventForm && adminUi.eventForm.id;
    const editing = editingId ? state.events.find((e) => e.id === editingId) : null;
    const title = String(fd.get('title') || '').trim();
    const startsAt = fromLocalInput(fd.get('startsAt'));
    const endsAt = fromLocalInput(fd.get('endsAt'));
    const gameId = String(fd.get('gameId') || '').trim();
    if (title.length < 2) { if (window.TDZApp) window.TDZApp.toast('Etkinlik adı en az 2 karakter olmalı.', 'info'); return false; }
    if (!startsAt || !endsAt) { if (window.TDZApp) window.TDZApp.toast('Başlangıç ve bitiş tarihlerini gir.', 'info'); return false; }
    if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      if (window.TDZApp) window.TDZApp.toast('Bitiş tarihi başlangıç tarihinden sonra olmalı.', 'info');
      return false;
    }
    if (gameId && !getAllCatalogGames().some((g) => g.id === gameId)) {
      if (window.TDZApp) window.TDZApp.toast('Seçilen oyun bulunamadı.', 'info');
      return false;
    }
    const data = {
      title: title.slice(0, 70), gameId, startsAt, endsAt,
      rewardXp: Math.max(0, Math.min(100000, Math.floor(Number(fd.get('rewardXp')) || 0))),
      badge: String(fd.get('badge') || '').trim().slice(0, 40),
      desc: String(fd.get('desc') || '').trim().slice(0, 500),
      active: fd.get('active') === 'on'
    };
    if (editing) {
      Object.assign(editing, data);
      logActivity('calendar', 'Etkinlik güncellendi: ' + editing.title + '.');
    } else {
      state.events.push(Object.assign({ id: uid('event') }, data));
      logActivity('calendar', 'Yeni etkinlik oluşturuldu: ' + data.title + '.');
    }
    adminUi.eventForm = null;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(editing ? 'Etkinlik güncellendi.' : 'Etkinlik oluşturuldu.', 'calendar');
    return true;
  }

  function toggleEvent(id) {
    const ev = state.events.find((e) => e.id === id);
    if (!ev) return;
    ev.active = !ev.active;
    logActivity('calendar', '“' + ev.title + '” etkinliği ' + (ev.active ? 'yayına alındı' : 'devre dışı bırakıldı') + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast('“' + ev.title + '” ' + (ev.active ? 'yayına alındı.' : 'devre dışı bırakıldı.'), 'calendar');
  }

  function deleteEvent(id) {
    const ev = state.events.find((e) => e.id === id);
    if (!ev) return;
    if (!window.confirm('“' + ev.title + '” etkinliği kalıcı olarak silinsin mi?')) return;
    state.events = state.events.filter((e) => e.id !== id);
    if (adminUi.eventForm && adminUi.eventForm.id === id) adminUi.eventForm = null;
    logActivity('calendar', 'Etkinlik silindi: ' + ev.title + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast('Etkinlik silindi.', 'trash');
  }

  /* ------------------------------ Ödül Katalogu CRUD ------------------------------ */
  function saveRewardFromForm(form) {
    const fd = new FormData(form);
    const editingId = adminUi.rewardForm && adminUi.rewardForm.id;
    const editing = editingId ? state.rewards.find((r) => r.id === editingId) : null;
    const title = String(fd.get('title') || '').trim();
    if (title.length < 2) { if (window.TDZApp) window.TDZApp.toast('Ödül adı en az 2 karakter olmalı.', 'info'); return false; }
    const plans = fd.getAll('plans').map(String).filter((pid) => !!findPlan(pid));
    if (!plans.length) { if (window.TDZApp) window.TDZApp.toast('Ödül için en az bir paket seçmelisin.', 'info'); return false; }
    const data = {
      title: title.slice(0, 50),
      desc: String(fd.get('desc') || '').trim().slice(0, 160),
      icon: ICON_OPTIONS.indexOf(String(fd.get('icon') || '')) !== -1 ? String(fd.get('icon')) : 'gift',
      plans,
      xp: Math.max(0, Math.min(100000, Math.floor(Number(fd.get('xp')) || 0))),
      badge: String(fd.get('badge') || '').trim().slice(0, 40),
      cooldownHours: Math.max(0, Math.min(8760, Math.floor(Number(fd.get('cooldownHours')) || 0))),
      active: fd.get('active') === 'on'
    };
    if (editing) {
      Object.assign(editing, data);
      logActivity('gift', 'Premium ödülü güncellendi: ' + editing.title + '.');
    } else {
      state.rewards.push(Object.assign({ id: uid('reward') }, data));
      logActivity('gift', 'Yeni premium ödülü eklendi: ' + data.title + '.');
    }
    adminUi.rewardForm = null;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(editing ? 'Ödül güncellendi.' : 'Yeni ödül kuralı eklendi.', 'gift');
    return true;
  }

  function deleteReward(id) {
    const r = state.rewards.find((x) => x.id === id);
    if (!r) return;
    if (!window.confirm('“' + r.title + '” ödül kuralı silinsin mi? Kullanıcıların daha önce aldığı rozetler korunur.')) return;
    state.rewards = state.rewards.filter((x) => x.id !== id);
    if (adminUi.rewardForm && adminUi.rewardForm.id === id) adminUi.rewardForm = null;
    logActivity('gift', 'Premium ödülü kaldırıldı: ' + r.title + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast('Ödül kuralı silindi.', 'trash');
  }

  function grantRewardFromForm(form) {
    const fd = new FormData(form);
    const target = getUserById(String(fd.get('userId') || ''));
    if (!target) { if (window.TDZApp) window.TDZApp.toast('Ödül dağıtmak için bir kullanıcı seç.', 'info'); return false; }
    const type = String(fd.get('type') || 'xp');
    const note = String(fd.get('note') || '').trim().slice(0, 120);
    let rewardText = '';
    let notify = null;

    if (type === 'xp') {
      const amount = Math.floor(Number(fd.get('xpAmount')) || 0);
      if (amount < 1) { if (window.TDZApp) window.TDZApp.toast('Geçerli bir XP miktarı gir.', 'info'); return false; }
      if (target.id === state.currentUserId) notify = { ach: earnedAchievementSet(target), level: levelFromXp(target.xp) };
      addXp(target, amount);
      rewardText = '+' + fmtNumber(amount) + ' XP';
      logActivity('gift', target.name + ' kullanıcısına ' + rewardText + ' dağıtıldı.');
    } else if (type === 'badge') {
      const badgeName = String(fd.get('badgeName') || '').trim();
      if (badgeName.length < 2) { if (window.TDZApp) window.TDZApp.toast('Geçerli bir rozet adı gir.', 'info'); return false; }
      const added = awardBadge(target, badgeName, 'award', true);
      rewardText = '“' + badgeName + '” rozeti' + (added ? '' : ' (zaten vardı)');
      logActivity('gift', target.name + ' kullanıcısına ' + rewardText + ' dağıtıldı.');
    } else if (type === 'premium') {
      const days = Math.floor(Number(fd.get('days')) || 0);
      if (days < 1 || days > 3650) { if (window.TDZApp) window.TDZApp.toast('1 ile 3650 arasında bir gün sayısı gir.', 'info'); return false; }
      const res = grantPremiumDays(target, days);
      if (!res.ok) { if (window.TDZApp) window.TDZApp.toast(res.message, 'info'); return false; }
      rewardText = days + ' gün ' + res.planName;
    } else if (type === 'plan') {
      const planId = String(fd.get('planId') || '');
      const plan = findPlan(planId);
      if (!plan) { if (window.TDZApp) window.TDZApp.toast('Tanımlanacak paketi seç.', 'info'); return false; }
      const res = changePlanForUser(target, planId, { method: 'Yönetici Tanımlı' });
      if (!res.changed) { if (window.TDZApp) window.TDZApp.toast(res.message, 'info'); return false; }
      rewardText = planId === 'free' ? 'Free paketi' : plan.name + ' paketi (30 gün)';
      logActivity('gift', target.name + ' kullanıcısına ' + rewardText + ' tanımlandı.');
    } else {
      return false;
    }

    state.grants.unshift({ id: uid('grant'), userId: target.id, userName: target.name, reward: rewardText, note, date: nowIso() });
    if (state.grants.length > 40) state.grants.length = 40;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' kullanıcısına ödül dağıtıldı: ' + rewardText, 'gift');
    if (notify) notifyUnlocks(target, notify.ach, notify.level);
    return true;
  }

  /* ------------------------------ Duyuru CRUD ------------------------------ */
  function saveAnnouncementFromForm(form) {
    const fd = new FormData(form);
    const editingId = adminUi.annForm && adminUi.annForm.id;
    const editing = editingId ? state.announcements.find((a) => a.id === editingId) : null;
    const title = String(fd.get('title') || '').trim();
    const text = String(fd.get('text') || '').trim();
    if (title.length < 2) { if (window.TDZApp) window.TDZApp.toast('Duyuru başlığı en az 2 karakter olmalı.', 'info'); return false; }
    if (text.length < 5) { if (window.TDZApp) window.TDZApp.toast('Duyuru metni en az 5 karakter olmalı.', 'info'); return false; }
    const allowedTags = ['DUYURU', 'YENİ', 'GÜNCELLEME', 'ETKİNLİK', 'İNDİRİM', 'BAKIM'];
    const tag = allowedTags.indexOf(String(fd.get('tag') || '')) !== -1 ? String(fd.get('tag')) : 'DUYURU';
    const data = {
      title: title.slice(0, 90), text: text.slice(0, 420), tag,
      active: fd.get('active') === 'on',
      pinned: fd.get('pinned') === 'on'
    };
    if (editing) {
      Object.assign(editing, data);
      logActivity('megaphone', 'Duyuru güncellendi: ' + editing.title + '.');
    } else {
      state.announcements.unshift(Object.assign({ id: uid('ann'), createdAt: nowIso() }, data));
      logActivity('megaphone', 'Yeni duyuru yayınlandı: ' + data.title + '.');
    }
    adminUi.annForm = null;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(editing ? 'Duyuru güncellendi.' : (data.active ? 'Duyuru yayınlandı.' : 'Duyuru kaydedildi (pasif).'), 'megaphone');
    return true;
  }

  function toggleAnnouncement(id) {
    const a = state.announcements.find((x) => x.id === id);
    if (!a) return;
    a.active = !a.active;
    logActivity('megaphone', 'Duyuru ' + (a.active ? 'yayına alındı' : 'yayından kaldırıldı') + ': ' + a.title + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(a.active ? 'Duyuru yayına alındı.' : 'Duyuru yayından kaldırıldı.', 'megaphone');
  }

  function togglePinAnnouncement(id) {
    const a = state.announcements.find((x) => x.id === id);
    if (!a) return;
    a.pinned = !a.pinned;
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(a.pinned ? 'Duyuru sabitlendi.' : 'Duyuru sabitlemesi kaldırıldı.', 'star');
  }

  function deleteAnnouncement(id) {
    const a = state.announcements.find((x) => x.id === id);
    if (!a) return;
    if (!window.confirm('“' + a.title + '” duyurusu silinsin mi?')) return;
    state.announcements = state.announcements.filter((x) => x.id !== id);
    state.dismissedAnnouncements = (state.dismissedAnnouncements || []).filter((x) => x !== id);
    if (adminUi.annForm && adminUi.annForm.id === id) adminUi.annForm = null;
    logActivity('megaphone', 'Duyuru silindi: ' + a.title + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast('Duyuru silindi.', 'trash');
  }

  /* ------------------------------ Moderasyon İşlemleri ------------------------------ */
  function updateReportStatus(reportId, status) {
    const r = state.reports.find((x) => x.id === reportId);
    if (!r) return;
    const labels = { open: 'yeniden açıldı', reviewing: 'incelemeye alındı', resolved: 'çözüldü olarak işaretlendi', dismissed: 'reddedildi' };
    r.status = status;
    if (status === 'resolved') {
      r.resolution = 'Şikâyet incelendi ve çözüldü olarak kapatıldı.';
      r.resolvedAt = nowIso();
    } else if (status === 'dismissed') {
      r.resolution = 'İnceleme sonrası kural ihlali bulunmadı.';
      r.resolvedAt = nowIso();
    } else if (status === 'open') {
      r.resolution = '';
      r.resolvedAt = null;
    }
    logActivity('flag', r.id + ' ' + (labels[status] || 'güncellendi') + '.');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(r.id + ': ' + (labels[status] || 'güncellendi') + '.', 'flag');
  }

  function banFromReport(reportId) {
    const r = state.reports.find((x) => x.id === reportId);
    if (!r) return;
    const target = getUserById(r.targetId);
    if (!target) { if (window.TDZApp) window.TDZApp.toast('Şikâyet edilen kullanıcı artık mevcut değil.', 'info'); return; }
    if (target.id === state.currentUserId) { if (window.TDZApp) window.TDZApp.toast('Kendi hesabını yasaklayamazsın.', 'info'); return; }
    if (target.banned) { if (window.TDZApp) window.TDZApp.toast(target.name + ' zaten yasaklı.', 'info'); return; }
    if (!window.confirm(target.name + ' kullanıcısı bu şikâyet üzerine kalıcı olarak yasaklansın mı?')) return;
    target.banned = true;
    target.bannedAt = nowIso();
    cleanFriendLists(currentUser());
    r.status = 'resolved';
    r.resolution = 'Şikâyet üzerine kullanıcı yasaklandı.';
    r.resolvedAt = nowIso();
    logActivity('ban', target.name + ' moderasyon kararıyla yasaklandı (' + r.id + ').');
    saveState();
    refreshUi();
    if (window.TDZApp) window.TDZApp.toast(target.name + ' yasaklandı ve şikâyet çözüldü olarak kapatıldı.', 'ban');
  }

  /* ==========================================================================
     OLAY YÖNETİMİ
     ========================================================================== */
  function handleAdminLogin(form) {
    const input = form.querySelector('input[name="password"]');
    const err = $('#adminLoginErr');
    const pass = input ? input.value : '';
    if (pass === ADMIN_PASS) {
      setAdminAuthed(true);
      adminUi.tab = 'overview';
      resetAdminForms();
      adminRerenderTop();
      if (window.TDZApp) window.TDZApp.toast('Yönetici paneline hoş geldin.', 'shield');
    } else {
      if (err) err.textContent = 'Hatalı şifre. Demo şifresi: ' + ADMIN_PASS;
      if (input) { input.value = ''; input.focus(); }
    }
  }

  function handleGvAction(el) {
    const action = el.getAttribute('data-gv-action');
    const id = el.getAttribute('data-id');
    const me = currentUser();
    switch (action) {
      case 'dismiss-announce': dismissAnnouncement(id); break;
      case 'open-account': openAccount(); break;
      case 'open-plans': openPlansModal(); break;
      case 'choose-plan': openPlanConfirm(el.getAttribute('data-plan')); break;
      case 'confirm-plan': confirmPendingPlan(); break;
      case 'toggle-autorenew': {
        const res = toggleAutoRenewForUser(me);
        if (window.TDZApp) window.TDZApp.toast(res.message, res.ok ? 'refresh' : 'info');
        break;
      }
      case 'cancel-subscription': cancelSubscriptionForUser(me); break;
      case 'claim-reward': claimReward(id); break;
      case 'join-event': joinEvent(id); break;

      case 'friends-tab':
        friendsUi.tab = el.getAttribute('data-tab') || 'friends';
        renderFriends();
        break;
      case 'friends-clear-search':
        friendsUi.query = '';
        renderFriends();
        break;
      case 'friend-add': sendFriendRequest(id); break;
      case 'friend-accept': acceptFriendRequest(id, false); break;
      case 'friend-reject': rejectFriendRequest(id); break;
      case 'friend-cancel': cancelOutgoingRequest(id); break;
      case 'friend-remove': removeFriend(id); break;
      case 'friend-block': blockUser(id); break;
      case 'friend-unblock': unblockUser(id); break;

      case 'admin-tab':
        adminUi.tab = el.getAttribute('data-tab') || 'overview';
        resetAdminForms();
        adminRerenderTop();
        break;
      case 'admin-logout':
        setAdminAuthed(false);
        adminUi.tab = 'overview';
        resetAdminForms();
        renderAdmin();
        if (window.TDZApp) window.TDZApp.toast('Yönetici oturumu kapatıldı.', 'shield');
        break;
      case 'admin-form-cancel': {
        const f = el.getAttribute('data-form');
        if (f && Object.prototype.hasOwnProperty.call(adminUi, f)) adminUi[f] = f === 'userForm' ? false : null;
        renderAdmin();
        break;
      }
      case 'admin-user-new':
        adminUi.userForm = !adminUi.userForm;
        adminRerenderTop();
        break;
      case 'admin-reset-user-filters':
        adminUi.userQuery = ''; adminUi.userPlan = 'all'; adminUi.userStatus = 'all'; adminUi.userPage = 1;
        renderAdmin();
        break;
      case 'admin-user-page':
        adminUi.userPage += Number(el.getAttribute('data-delta')) || 0;
        adminRerenderTop();
        break;
      case 'admin-toggle-ban': toggleUserBan(id); break;
      case 'admin-delete-user': deleteUser(id); break;

      case 'admin-reset-premium-filters':
        adminUi.premiumQuery = ''; adminUi.premiumPlan = 'all'; adminUi.premiumPage = 1;
        renderAdmin();
        break;
      case 'admin-premium-page':
        adminUi.premiumPage += Number(el.getAttribute('data-delta')) || 0;
        adminRerenderTop();
        break;
      case 'admin-premium-autorenew': adminTogglePremiumAutoRenew(id); break;
      case 'admin-premium-extend': adminExtendPremium(id, 30); break;
      case 'admin-premium-cancel': cancelSubscriptionForUser(getUserById(id)); break;

      case 'admin-plan-new': adminUi.planForm = { id: null }; adminRerenderTop(); break;
      case 'admin-plan-edit': adminUi.planForm = { id }; adminRerenderTop(); break;
      case 'admin-plan-delete': deletePlan(id); break;

      case 'admin-game-new': adminUi.gameForm = { id: null }; adminRerenderTop(); break;
      case 'admin-game-edit': adminUi.gameForm = { id }; adminRerenderTop(); break;
      case 'admin-game-toggle': toggleGame(id); break;

      case 'admin-category-new': adminUi.categoryForm = { id: null }; adminRerenderTop(); break;
      case 'admin-category-edit': adminUi.categoryForm = { id }; adminRerenderTop(); break;
      case 'admin-category-delete': deleteCategory(id); break;

      case 'admin-event-new': adminUi.eventForm = { id: null }; adminRerenderTop(); break;
      case 'admin-event-edit': adminUi.eventForm = { id }; adminRerenderTop(); break;
      case 'admin-event-toggle': toggleEvent(id); break;
      case 'admin-event-delete': deleteEvent(id); break;

      case 'admin-reward-new': adminUi.rewardForm = { id: null }; adminRerenderTop(); break;
      case 'admin-reward-edit': adminUi.rewardForm = { id }; adminRerenderTop(); break;
      case 'admin-reward-delete': deleteReward(id); break;

      case 'admin-ann-new': adminUi.annForm = { id: null }; adminRerenderTop(); break;
      case 'admin-ann-edit': adminUi.annForm = { id }; adminRerenderTop(); break;
      case 'admin-ann-toggle': toggleAnnouncement(id); break;
      case 'admin-ann-pin': togglePinAnnouncement(id); break;
      case 'admin-ann-delete': deleteAnnouncement(id); break;

      case 'admin-report-filter':
        adminUi.reportFilter = el.getAttribute('data-filter') || 'all';
        adminRerenderTop();
        break;
      case 'admin-report-status': updateReportStatus(id, el.getAttribute('data-status')); break;
      case 'admin-report-ban': banFromReport(id); break;

      default: break;
    }
  }

  function handleGvClick(e) {
    const target = e.target && e.target.closest ? e.target.closest('[data-gv-action]') : null;
    if (!target) return;
    e.preventDefault();
    try { handleGvAction(target); }
    catch (err) {
      if (window.console && console.error) console.error('[Gameverse]', err);
      if (window.TDZApp) window.TDZApp.toast('İşlem tamamlanamadı. Lütfen tekrar dene.', 'info');
    }
  }

  function handleGvChange(e) {
    const t = e.target;
    if (!t || !t.matches) return;
    try {
      if (t.matches('[data-gv-user-plan]')) {
        const u = getUserById(t.getAttribute('data-gv-user-plan'));
        if (!u) return;
        const planId = t.value;
        if (planId === u.planId && (planId === 'free' || premiumInfo(u).active)) return;
        const res = changePlanForUser(u, planId, { method: 'Yönetici Tanımlı' });
        if (window.TDZApp) {
          window.TDZApp.toast(res.changed ? u.name + ' → ' + getPlan(planId).name + ' planına alındı.' : res.message, res.changed ? 'crown' : 'info');
        }
        return;
      }
      if (t.id === 'gvAdminUserPlan') { adminUi.userPlan = t.value; adminUi.userPage = 1; renderAdmin(); return; }
      if (t.id === 'gvAdminUserStatus') { adminUi.userStatus = t.value; adminUi.userPage = 1; renderAdmin(); return; }
      if (t.id === 'gvAdminPremiumPlan') { adminUi.premiumPlan = t.value; adminUi.premiumPage = 1; renderAdmin(); return; }
      if (t.matches('[data-gv-reward-type]')) {
        const form = t.closest('form');
        const type = t.value;
        $$('[data-gv-grant-field]', form).forEach((field) => {
          field.hidden = field.getAttribute('data-gv-grant-field') !== type;
        });
        return;
      }
    } catch (err) {
      if (window.console && console.error) console.error('[Gameverse]', err);
    }
  }

  function handleGvInput(e) {
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'gvAdminUserSearch') {
      adminUi.userQuery = t.value;
      adminUi.userPage = 1;
      renderAdmin();
    } else if (t.id === 'gvAdminPremiumSearch') {
      adminUi.premiumQuery = t.value;
      adminUi.premiumPage = 1;
      renderAdmin();
    } else if (t.id === 'gvFriendSearch') {
      friendsUi.query = t.value;
      if (friendsUi.tab !== 'discover') friendsUi.tab = 'discover';
      renderFriends();
    }
  }

  function handleGvSubmit(e) {
    const form = e.target && e.target.closest ? e.target.closest('form[data-gv-form]') : null;
    if (!form) return;
    e.preventDefault();
    const kind = form.getAttribute('data-gv-form');
    try {
      switch (kind) {
        case 'admin-login': handleAdminLogin(form); break;
        case 'report-user': {
          const ok = submitUserReport({
            targetId: form.elements.targetId ? form.elements.targetId.value : '',
            reason: form.elements.reason ? form.elements.reason.value : '',
            details: form.elements.details ? form.elements.details.value : ''
          });
          if (ok) form.reset();
          break;
        }
        case 'admin-add-user': adminAddUserFromForm(form); break;
        case 'admin-plan': savePlanFromForm(form); break;
        case 'admin-game': saveGameFromForm(form); break;
        case 'admin-category': saveCategoryFromForm(form); break;
        case 'admin-event': saveEventFromForm(form); break;
        case 'admin-reward': saveRewardFromForm(form); break;
        case 'admin-grant': grantRewardFromForm(form); break;
        case 'admin-announcement': saveAnnouncementFromForm(form); break;
        default: break;
      }
    } catch (err) {
      if (window.console && console.error) console.error('[Gameverse]', err);
      if (window.TDZApp) window.TDZApp.toast('İşlem sırasında bir hata oluştu. Lütfen tekrar dene.', 'info');
    }
  }

  function bindEvents() {
    document.addEventListener('click', handleGvClick);
    document.addEventListener('change', handleGvChange);
    document.addEventListener('input', handleGvInput);
    document.addEventListener('submit', handleGvSubmit);

    const bindClick = (sel, fn) => {
      const node = $(sel);
      if (node) node.addEventListener('click', fn);
    };
    bindClick('#btnPlan', () => openPlansModal());
    bindClick('#btnAccount', () => openAccount());
    bindClick('#btnFriends', () => openFriends());
    bindClick('#btnHelp', () => { if (window.TDZApp) window.TDZApp.openModal('helpModal'); });
    bindClick('#btnAdmin', () => openAdmin());

    window.addEventListener('beforeunload', () => { if (session) finalizeSession(true); });
    document.addEventListener('visibilitychange', () => {
      if (!session) return;
      if (document.hidden) {
        creditSessionDelta();
        saveState();
      } else {
        session.lastTick = Date.now();
      }
    });
  }

  /* ==========================================================================
     OYUN OTURUMU / SÜRE VE XP TAKİBİ
     ========================================================================== */
  let session = null;
  let sessionTimer = null;

  function stopSessionTimer() {
    if (sessionTimer) { window.clearInterval(sessionTimer); sessionTimer = null; }
  }

  function creditSessionDelta() {
    if (!session) return 0;
    const now = Date.now();
    let delta = Math.floor((now - session.lastTick) / 1000);
    if (delta <= 0) return 0;
    if (delta > 60) delta = 60; // sistem uykusu / uzun takılmalarda aşırı sayaç oluşmasını engelle
    session.lastTick += delta * 1000;
    const me = currentUser();
    if (!me || me.id !== session.userId) return 0;
    const beforeLevel = levelFromXp(me.xp);
    const prevMinute = Math.floor(session.seconds / 60);
    session.seconds += delta;
    me.totalSeconds = (Number(me.totalSeconds) || 0) + delta;
    if (!me.perGameSeconds || typeof me.perGameSeconds !== 'object') me.perGameSeconds = {};
    me.perGameSeconds[session.gameId] = (Number(me.perGameSeconds[session.gameId]) || 0) + delta;
    const newMinute = Math.floor(session.seconds / 60);
    if (newMinute > prevMinute) {
      const gain = (newMinute - prevMinute) * 5;
      addXp(me, gain);
      session.xpFromTime = (session.xpFromTime || 0) + gain;
    }
    if (levelFromXp(me.xp) > beforeLevel && window.TDZApp) {
      window.TDZApp.toast('Seviye atladın: Seviye ' + levelFromXp(me.xp) + '!', 'zap');
    }
    return delta;
  }

  function finalizeSession(silent) {
    if (!session) return;
    const s = session;
    if (!document.hidden) creditSessionDelta();
    session = null;
    stopSessionTimer();
    saveState();
    syncTopbar();
    if (!silent && s.seconds >= 10 && window.TDZApp) {
      window.TDZApp.toast('Oyun süresi kaydedildi: ' + fmtDuration(s.seconds) + ' · ' + s.title, 'clock');
    }
  }

  function sessionTick() {
    if (!session) return;
    if (document.hidden) { session.lastTick = Date.now(); return; }
    const before = session.seconds;
    const added = creditSessionDelta();
    if (added > 0) {
      const crossedSavePoint = Math.floor(session.seconds / 5) !== Math.floor(before / 5);
      const crossedMinute = Math.floor(session.seconds / 60) !== Math.floor(before / 60);
      if (crossedSavePoint || crossedMinute) {
        saveState();
        syncTopbar();
      }
    }
  }

  function onGameStart(detail) {
    if (!state || !detail || !detail.id) return;
    const me = currentUser();
    if (!me) return;
    if (session) finalizeSession(true);

    const beforeAch = earnedAchievementSet(me);
    const beforeLevel = levelFromXp(me.xp);
    me.totalGames = (Number(me.totalGames) || 0) + 1;
    me.lastSeenAt = nowIso();
    if (!Array.isArray(me.playedGames)) me.playedGames = [];
    const newGame = me.playedGames.indexOf(detail.id) === -1;
    if (newGame) me.playedGames.push(detail.id);
    const gained = 15 + (newGame ? 35 : 0);
    addXp(me, gained);
    logActivity('gamepad', me.name + ' “' + (detail.title || detail.id) + '” oynamaya başladı.');

    session = { userId: me.id, gameId: detail.id, title: detail.title || detail.id, seconds: 0, xpFromTime: 0, startedAt: Date.now(), lastTick: Date.now() };
    stopSessionTimer();
    sessionTimer = window.setInterval(sessionTick, 1000);
    saveState();
    syncTopbar();

    if (window.TDZApp) {
      window.TDZApp.toast((newGame ? 'Yeni oyun keşfedildi: ' : '') + (detail.title || 'Oyun') + ' · +' + gained + ' XP', 'gamepad');
      notifyUnlocks(me, beforeAch, beforeLevel);
    }
  }

  function onGameEnd(detail) {
    if (!session) return;
    finalizeSession(false);
  }

  function refreshUi() {
    syncTopbar();
    renderHomePlans();
    renderAnnouncementBar();
    const plansModal = $('#plansModal');
    if (plansModal && !plansModal.hidden) renderPlansModal();
    const accountModal = $('#accountModal');
    if (accountModal && !accountModal.hidden) renderAccount();
    const friendsModal = $('#friendsModal');
    if (friendsModal && !friendsModal.hidden) renderFriends();
    const adminModal = $('#adminModal');
    if (adminModal && !adminModal.hidden) renderAdmin();
  }

  function initUi() {
    loadState();
    applyCatalog();
    bindEvents();
    syncTopbar();
    renderHomePlans();
    renderAnnouncementBar();
  }

  window.TDZGameverse = {
    onGameStart,
    onGameEnd,
    onAppReady: function () { refreshUi(); }
  };

  initUi();

})();





