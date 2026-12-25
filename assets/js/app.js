/* ==========================================================================
   TDZ GAME CENTER — Portal Mantığı
   Saf JavaScript (bağımlılık yok). Oyun kataloğu: assets/js/games.js
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------ Sabitler ------------------------------ */
  const GAMES = window.TDZ_GAMES || [];
  const CATEGORIES = window.TDZ_CATEGORIES || [];
  const GAME_MAP = new Map(GAMES.map((g) => [g.id, g]));
  const CAT_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));
  const IS_FILE = location.protocol === 'file:';
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const HERO_INTERVAL = 6500;
  const MODAL_IDS = [
    'detailModal', 'controlsModal', 'serverModal', 'helpModal',
    'plansModal', 'planConfirmModal', 'accountModal', 'adminModal', 'friendsModal'
  ];
  const STORE = {
    fav: 'tdzgc_favorites_v1',
    recent: 'tdzgc_recent_v1',
    plays: 'tdzgc_plays_v1'
  };
  const PAGE_TITLE = 'TDZ Game Center — Oyun Portalı';

  /* ------------------------------ Depolama ------------------------------ */
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const val = JSON.parse(raw);
      return val === null || val === undefined ? fallback : val;
    } catch (_) {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) { /* depolama kapalıysa sessizce geç */ }
  }
  function sanitizeIdList(value) {
    return Array.isArray(value) ? value.filter((id) => GAME_MAP.has(id)) : [];
  }
  function sanitizePlays(value) {
    const out = {};
    if (value && typeof value === 'object') {
      Object.keys(value).forEach((id) => {
        if (GAME_MAP.has(id) && Number.isFinite(Number(value[id])) && Number(value[id]) > 0) {
          out[id] = Math.floor(Number(value[id]));
        }
      });
    }
    return out;
  }

  /* ------------------------------ Durum ------------------------------ */
  const state = {
    category: 'all',
    query: '',
    sort: 'recommended',
    favorites: new Set(sanitizeIdList(loadJSON(STORE.fav, []))),
    recent: sanitizeIdList(loadJSON(STORE.recent, [])),
    plays: sanitizePlays(loadJSON(STORE.plays, {})),
    heroIndex: 0,
    currentGame: null,
    detailId: null,
    controlsId: null,
    playerPushed: false
  };

  /* ------------------------------ Yardımcılar ------------------------------ */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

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
  function heartIcon(isFav) {
    return icon(isFav ? 'heart-fill' : 'heart', isFav ? 'fill' : '');
  }
  function norm(text) {
    return String(text || '')
      .toLocaleLowerCase('tr')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i');
  }
  function playCount(id) { return state.plays[id] || 0; }
  function compareEditorial(a, b) {
    return (b.rank - a.rank) || a.title.localeCompare(b.title, 'tr');
  }
  function comparePopular(a, b) {
    return (playCount(b.id) - playCount(a.id)) || (b.rank - a.rank) || a.title.localeCompare(b.title, 'tr');
  }
  function matchesQuery(game, query) {
    const terms = norm(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const hay = norm([
      game.title, game.subtitle, game.genreLabel, game.primaryGenre, game.tagline,
      game.description, game.players, game.engine, (game.tags || []).join(' '), game.keywords || ''
    ].join(' '));
    return terms.every((t) => hay.indexOf(t) !== -1);
  }

  /* ------------------------------ DOM ------------------------------ */
  const el = {};
  function cacheDom() {
    el.hero = $('#hero');
    el.popularSection = $('#popularSection');
    el.popularGrid = $('#popularGrid');
    el.collectionsSection = $('#collectionsSection');
    el.collectionsGrid = $('#collectionsGrid');
    el.collectionsCount = $('#collectionsCount');
    el.grid = $('#gameGrid');
    el.gridTitle = $('#gridTitle');
    el.gridCount = $('#gridCount');
    el.searchNote = $('#searchNote');
    el.empty = $('#emptyState');
    el.sortSelect = $('#sortSelect');
    el.sidebar = $('#sidebar');
    el.navDiscover = $('#navDiscover');
    el.navGenres = $('#navGenres');
    el.scrim = $('#scrim');
    el.menuBtn = $('#menuBtn');
    el.sideClose = $('#sideClose');
    el.searchInput = $('#searchInput');
    el.searchClear = $('#searchClear');
    el.searchKbd = $('#searchKbd');
    el.favTop = $('#btnFavTop');
    el.favTopCount = $('#favTopCount');
    el.randomBtn = $('#btnRandom');
    el.sideRandom = $('#sideRandom');
    el.fileBanner = $('#fileBanner');
    el.brandLink = $('#brandLink');
    el.sideFootMeta = $('#sideFootMeta');
    el.footerMeta = $('#footerMeta');

    el.player = $('#player');
    el.playerShell = $('#playerShell');
    el.playerBack = $('#playerBack');
    el.playerThumb = $('#playerThumb');
    el.playerTitle = $('#playerTitle');
    el.playerMeta = $('#playerMeta');
    el.playerFav = $('#playerFav');
    el.playerHelp = $('#playerHelp');
    el.playerReload = $('#playerReload');
    el.playerFull = $('#playerFull');
    el.playerNewTab = $('#playerNewTab');
    el.playerLoading = $('#playerLoading');
    el.playerLoadingTitle = $('#playerLoadingTitle');
    el.playerTip = $('#playerTip');
    el.playerStage = $('#playerStage');
    el.frame = null;

    el.detailModal = $('#detailModal');
    el.detailCard = $('#detailModal .modal-card');
    el.detailContent = $('#detailContent');
    el.controlsModal = $('#controlsModal');
    el.controlsCard = $('#controlsModal .modal-card');
    el.controlsContent = $('#controlsContent');
    el.serverModal = $('#serverModal');
    el.toastWrap = $('#toastWrap');
  }

  /* ------------------------------ Toast ------------------------------ */
  function notifyGameverse(event, detail) {
    try {
      const gv = window.TDZGameverse;
      if (gv && typeof gv[event] === 'function') gv[event](detail);
    } catch (_) { /* Gameverse katmanı yoksa portal çalışmaya devam eder */ }
  }

  function showToast(message, iconName) {
    if (!el.toastWrap) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = icon(iconName || 'check') + '<span>' + esc(message) + '</span>';
    el.toastWrap.appendChild(toast);
    while (el.toastWrap.children.length > 3) el.toastWrap.firstElementChild.remove();
    window.setTimeout(() => {
      toast.classList.add('out');
      window.setTimeout(() => toast.remove(), 260);
    }, 2300);
  }

  /* ------------------------------ Kategori / Sayılar ------------------------------ */
  function categoryCount(catId) {
    if (catId === 'all' || catId === 'popular') return GAMES.length;
    if (catId === 'new') return GAMES.filter((g) => g.isNew).length;
    if (catId === 'favorites') return state.favorites.size;
    if (catId === 'recent') return state.recent.length;
    return GAMES.filter((g) => g.genres.indexOf(catId) !== -1).length;
  }

  /* ------------------------------ Sidebar ------------------------------ */
  function renderSidebar() {
    const activeCat = state.query ? 'all' : state.category;
    const navButton = (cat) => {
      const active = activeCat === cat.id;
      return '<button class="nav-item' + (active ? ' active' : '') + '" type="button" data-cat="' + cat.id + '"' +
        (active ? ' aria-current="page"' : '') + '>' +
        '<span class="nav-ico">' + icon(cat.icon) + '</span>' +
        '<span class="nav-label">' + esc(cat.label) + '</span>' +
        '<span class="nav-count">' + categoryCount(cat.id) + '</span>' +
        '</button>';
    };
    el.navDiscover.innerHTML = '<span class="side-title">KEŞFET</span>' +
      CATEGORIES.filter((c) => c.group === 'discover').map(navButton).join('');
    el.navGenres.innerHTML = '<span class="side-title">TÜRLER</span>' +
      CATEGORIES.filter((c) => c.group === 'genres').map(navButton).join('');
  }

  function updateFavTop() {
    el.favTopCount.textContent = String(state.favorites.size);
  }
  function updateMetaCounts() {
    if (el.sideFootMeta) el.sideFootMeta.textContent = 'v1.5 · ' + GAMES.length + ' oyun · Yerel arşiv';
    if (el.footerMeta) el.footerMeta.textContent = 'Yerel oyun portalı · ' + GAMES.length + ' oyun · Tek tıkla oyna';
  }

  /* ------------------------------ Sidebar aç/kapat (mobil) ------------------------------ */
  function sidebarIsOpen() { return el.sidebar.classList.contains('open'); }
  function openSidebar() {
    el.sidebar.classList.add('open');
    el.scrim.hidden = false;
    el.menuBtn.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('no-scroll');
  }
  function closeSidebar() {
    if (!sidebarIsOpen()) return;
    el.sidebar.classList.remove('open');
    el.scrim.hidden = true;
    el.menuBtn.setAttribute('aria-expanded', 'false');
    if (el.player.hidden && !anyModalOpen()) document.documentElement.classList.remove('no-scroll');
  }

  /* ------------------------------ HERO ------------------------------ */
  let heroGames = [];
  let heroTimer = null;
  let heroPaused = false;

  function heroCanRotate() {
    return heroGames.length > 1 && !REDUCED_MOTION && !el.hero.hidden && !document.hidden && !heroPaused && el.player.hidden;
  }
  function stopHeroTimer() {
    if (heroTimer) { window.clearInterval(heroTimer); heroTimer = null; }
  }
  function startHeroTimer(force) {
    stopHeroTimer();
    if (!heroCanRotate()) return;
    if (force && heroPaused) { heroPaused = false; }
    heroTimer = window.setInterval(() => {
      setHero(state.heroIndex + 1, false);
    }, HERO_INTERVAL);
  }

  function renderHero() {
    heroGames = GAMES.filter((g) => g.featured);
    if (!heroGames.length) heroGames = GAMES.slice(0, 3);
    if (!heroGames.length) { el.hero.hidden = true; return; }
    if (state.heroIndex >= heroGames.length) state.heroIndex = 0;

    const slides = heroGames.map((g, i) => {
      const active = i === state.heroIndex;
      return '<article class="hero-slide' + (active ? ' active' : '') + '" data-id="' + g.id + '" ' +
        'style="--g:' + g.accent + ';--g2:' + g.accent2 + ';--pos:' + (g.heroPos || '78% 50%') + '">' +
        '<div class="hero-art"><img src="' + g.cover + '" alt="" decoding="async"></div>' +
        '<div class="hero-content">' +
          '<span class="kicker"><span class="dot"></span> Öne Çıkan Oyun</span>' +
          '<h1 class="hero-title">' + esc(g.title) + '</h1>' +
          '<p class="hero-sub">' + esc(g.subtitle) + '</p>' +
          '<p class="hero-tag">' + esc(g.tagline) + '</p>' +
          '<div class="hero-meta">' +
            '<span class="pill">' + icon('sparkles') + esc(g.primaryGenre) + '</span>' +
            '<span class="pill">' + icon('users') + esc(g.players) + '</span>' +
            '<span class="pill">' + icon('cpu') + esc(g.engine) + '</span>' +
          '</div>' +
          '<div class="hero-cta">' +
            '<button class="btn primary lg" type="button" data-play="' + g.id + '">' + icon('play', 'fill') + 'Hemen Oyna</button>' +
            '<button class="btn ghost lg" type="button" data-detail="' + g.id + '">' + icon('info') + 'İncele</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    const dots = heroGames.map((g, i) =>
      '<button class="hero-dot' + (i === state.heroIndex ? ' active' : '') + '" type="button" data-hero-dot="' + i + '" ' +
      'aria-label="' + esc(g.title) + ' oyununu göster" aria-current="' + (i === state.heroIndex) + '"></button>'
    ).join('');

    el.hero.innerHTML = '<div class="hero-slides">' + slides + '</div>' +
      '<div class="hero-nav">' +
        '<div class="hero-dots" role="tablist" aria-label="Öne çıkan oyunlar">' + dots + '</div>' +
        '<div class="hero-arrows">' +
          '<button class="hero-arrow" type="button" data-hero-dir="-1" aria-label="Önceki öne çıkan oyun">' + icon('chevron-left') + '</button>' +
          '<button class="hero-arrow" type="button" data-hero-dir="1" aria-label="Sonraki öne çıkan oyun">' + icon('chevron-right') + '</button>' +
        '</div>' +
      '</div>';

    startHeroTimer();
  }

  function setHero(index, restart) {
    if (!heroGames.length) return;
    const count = heroGames.length;
    state.heroIndex = ((index % count) + count) % count;
    $$('.hero-slide', el.hero).forEach((slide, i) => slide.classList.toggle('active', i === state.heroIndex));
    $$('.hero-dot', el.hero).forEach((dot, i) => {
      const active = i === state.heroIndex;
      dot.classList.toggle('active', active);
      dot.setAttribute('aria-current', String(active));
    });
    if (restart !== false) startHeroTimer();
  }

  /* ------------------------------ KARTLAR ------------------------------ */
  function buildCard(game, opts) {
    const options = opts || {};
    const fav = state.favorites.has(game.id);
    const delay = options.delay ? 'animation-delay:' + options.delay + 'ms;' : '';
    return '<article class="game-card" data-id="' + game.id + '" style="--g:' + game.accent + ';--g2:' + game.accent2 + ';' + delay + '">' +
      '<button class="card-thumb" type="button" data-play="' + game.id + '" tabindex="-1" aria-label="' + esc(game.title) + ' oyununu hemen oyna">' +
        '<img src="' + game.cover + '" alt="' + esc(game.title) + ' ekran görüntüsü" decoding="async">' +
        '<span class="thumb-shade"></span>' +
        (options.rank
          ? '<span class="rank-badge">#' + options.rank + '</span>'
          : '<span class="card-badge">' + esc(game.badge) + '</span>') +
        '<span class="card-genre">' + esc(game.primaryGenre) + '</span>' +
        '<span class="card-play">' + icon('play', 'fill') + '</span>' +
      '</button>' +
      '<button class="card-fav' + (fav ? ' is-fav' : '') + '" type="button" data-fav="' + game.id + '" aria-pressed="' + fav + '" ' +
        'aria-label="' + esc(game.title) + (fav ? ' favorilerden çıkar' : ' favorilere ekle') + '" title="' + (fav ? 'Favorilerden çıkar' : 'Favorilere ekle') + '">' +
        heartIcon(fav) +
      '</button>' +
      '<div class="card-body">' +
        '<div class="card-text">' +
          '<h3 class="card-h"><button class="card-title" type="button" data-play="' + game.id + '">' + esc(game.title) + '</button></h3>' +
          '<p class="card-meta">' + esc(game.players) + '</p>' +
        '</div>' +
        '<button class="card-more" type="button" data-detail="' + game.id + '" aria-label="' + esc(game.title) + ' hakkında bilgi" title="Bilgi ve kontroller">' + icon('info') + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderPopularRow(show) {
    if (!show) { el.popularGrid.innerHTML = ''; return; }
    const top = GAMES.slice().sort(comparePopular).slice(0, 4);
    el.popularGrid.innerHTML = top.map((g, i) => buildCard(g, { rank: i + 1 })).join('');
  }

  /* ------------------------------ Koleksiyonlar ------------------------------ */
  function renderCollections(show) {
    const collections = Array.isArray(window.TDZ_COLLECTIONS) ? window.TDZ_COLLECTIONS : [];
    if (!el.collectionsSection) return;
    el.collectionsSection.hidden = !show || !collections.length;
    if (!show || !collections.length) {
      if (el.collectionsGrid) el.collectionsGrid.innerHTML = '';
      return;
    }
    if (el.collectionsCount) el.collectionsCount.textContent = collections.length + ' liste';
    el.collectionsGrid.innerHTML = collections.map((c, i) => {
      const count = (c.games || []).filter((id) => GAME_MAP.has(id)).length;
      if (!count) return '';
      return '<article class="coll-card" style="--g:' + (c.accent || '#7c5cff') + ';--g2:' + (c.accent2 || '#34d3ff') + ';animation-delay:' + (i * 55) + 'ms">' +
        '<div class="coll-art"><img src="' + esc(c.cover || '') + '" alt="" decoding="async" loading="lazy"></div>' +
        '<div class="coll-shade"></div>' +
        '<div class="coll-body">' +
          '<span class="coll-ico">' + icon(c.icon || 'sparkles') + '</span>' +
          '<div class="coll-text"><h3>' + esc(c.title) + '</h3><p>' + esc(c.tagline || '') + '</p></div>' +
          '<div class="coll-foot">' +
            '<span>' + count + ' oyun</span>' +
            '<button class="coll-play" type="button" data-collection="' + esc(c.id) + '" aria-label="' + esc(c.title) + ' koleksiyonundan rastgele oyun aç">' + icon('play', 'fill') + ' Oyna</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function openCollection(id) {
    const collections = Array.isArray(window.TDZ_COLLECTIONS) ? window.TDZ_COLLECTIONS : [];
    const coll = collections.find((c) => c.id === id);
    if (!coll) return;
    let pool = (coll.games || []).map((gid) => GAME_MAP.get(gid)).filter(Boolean);
    if (IS_FILE) {
      const playable = pool.filter((g) => g.fileOk);
      if (!playable.length) { openModal('serverModal'); return; }
      pool = playable;
    }
    if (pool.length > 1 && state.currentGame) pool = pool.filter((g) => g.id !== state.currentGame.id);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) openGame(pick.id);
  }

  function getSectionTitle() {
    if (state.query) return 'Arama Sonuçları';
    if (state.category === 'all') return 'Tüm Oyunlar';
    if (state.category === 'popular') return 'Popüler Oyunlar';
    if (state.category === 'new') return 'Yeni Çıkanlar';
    if (state.category === 'favorites') return 'Favorilerim';
    if (state.category === 'recent') return 'Son Oynadıklarım';
    const cat = CAT_MAP.get(state.category);
    return cat ? cat.label : 'Oyunlar';
  }

  function getVisibleGames() {
    const hasQuery = state.query.length > 0;
    let list;
    if (hasQuery) {
      list = GAMES.filter((g) => matchesQuery(g, state.query));
    } else if (state.category === 'favorites') {
      list = GAMES.filter((g) => state.favorites.has(g.id));
    } else if (state.category === 'recent') {
      list = state.recent.map((id) => GAME_MAP.get(id)).filter(Boolean);
      if (state.sort === 'recommended') return list; // son oynanma sırası korunur
    } else if (state.category === 'new') {
      list = GAMES.filter((g) => g.isNew || /yeni/i.test(g.badge || ''));
    } else if (state.category === 'all' || state.category === 'popular') {
      list = GAMES.slice();
    } else {
      list = GAMES.filter((g) => g.genres.indexOf(state.category) !== -1);
    }

    let sort = state.sort;
    if ((state.category === 'popular' || state.category === 'new') && !hasQuery && sort === 'recommended') sort = 'popular';

    list = list.slice();
    if (sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title, 'tr'));
    else if (sort === 'za') list.sort((a, b) => b.title.localeCompare(a.title, 'tr'));
    else if (sort === 'popular') list.sort(comparePopular);
    else list.sort(compareEditorial);
    return list;
  }

  function renderEmpty(kind) {
    let ico = 'search';
    let title = 'Sonuç bulunamadı';
    let text = 'Aradığın kriterlere uygun bir oyun bulamadık. Farklı bir kelime deneyebilirsin.';
    let action = '<button class="btn primary" type="button" data-action="clear-search">' + icon('refresh') + 'Aramayı Temizle</button>';
    if (kind === 'favorites') {
      ico = 'heart';
      title = 'Henüz favorin yok';
      text = 'Beğendiğin oyunların kalp simgesine tıkla; hepsi burada toplansın.';
      action = '<button class="btn primary" type="button" data-cat="all">' + icon('grid') + 'Oyunları Keşfet</button>';
    } else if (kind === 'recent') {
      ico = 'history';
      title = 'Henüz oyun oynamadın';
      text = 'Bir oyuna başladığında son oynadıkların burada listelenir. Hadi ilk macerana başla!';
      action = '<button class="btn primary" type="button" data-cat="all">' + icon('play', 'fill') + 'Oyun Seç</button>';
    } else if (kind === 'query') {
      ico = 'search';
      title = 'Sonuç bulunamadı';
      text = '"' + esc(state.query) + '" ile eşleşen bir oyun yok. Farklı bir kelime dene ya da tüm oyunlara göz at.';
      action = '<button class="btn primary" type="button" data-action="clear-search">' + icon('refresh') + 'Tüm Oyunları Göster</button>';
    }
    el.empty.innerHTML = '<span class="empty-ico">' + icon(ico) + '</span>' +
      '<h3>' + title + '</h3><p>' + text + '</p>' + action;
  }

  function renderGrid() {
    const hasQuery = state.query.length > 0;
    const list = getVisibleGames();

    el.gridTitle.textContent = getSectionTitle();
    el.gridCount.textContent = list.length + ' oyun';
    el.sortSelect.value = state.sort;

    // Arama notu
    if (hasQuery) {
      el.searchNote.hidden = false;
      el.searchNote.innerHTML = icon('search') +
        '<span><b>"' + esc(state.query) + '"</b> için ' + list.length + ' sonuç bulundu · tüm oyunlarda arandı</span>' +
        '<button class="link-btn" type="button" data-action="clear-search">Aramayı temizle</button>';
    } else {
      el.searchNote.hidden = true;
      el.searchNote.innerHTML = '';
    }

    if (!list.length) {
      el.grid.innerHTML = '';
      el.grid.hidden = true;
      el.empty.hidden = false;
      renderEmpty(hasQuery ? 'query' : (state.category === 'favorites' || state.category === 'recent' ? state.category : 'query'));
      return;
    }

    el.empty.hidden = true;
    el.empty.innerHTML = '';
    el.grid.hidden = false;
    el.grid.innerHTML = list.map((g, i) => buildCard(g, { delay: i > 0 ? Math.min(i, 9) * 35 : 0 })).join('');
  }

  function renderAll() {
    const hasQuery = state.query.length > 0;
    const showHero = !hasQuery && (state.category === 'all' || state.category === 'popular');
    const showPopular = !hasQuery && state.category === 'all';
    const showCollections = !hasQuery && state.category === 'all';

    if (el.hero.hidden === showHero) {
      el.hero.hidden = !showHero;
      if (showHero) startHeroTimer(); else stopHeroTimer();
    }
    el.popularSection.hidden = !showPopular;

    renderPopularRow(showPopular);
    renderCollections(showCollections);
    renderGrid();
    renderSidebar();
    updateFavTop();
  }

  /* ------------------------------ Favoriler ------------------------------ */
  function updateDetailFav() {
    const btn = $('#detailFav');
    if (!btn || !state.detailId) return;
    const fav = state.favorites.has(state.detailId);
    btn.classList.toggle('is-fav', fav);
    btn.setAttribute('aria-pressed', String(fav));
    btn.innerHTML = heartIcon(fav) + (fav ? 'Favorilerde' : 'Favorilere Ekle');
  }
  function updatePlayerFav() {
    const g = state.currentGame;
    if (!g) return;
    const fav = state.favorites.has(g.id);
    el.playerFav.classList.toggle('is-fav', fav);
    el.playerFav.setAttribute('aria-pressed', String(fav));
    el.playerFav.title = fav ? 'Favorilerden çıkar' : 'Favorilere ekle';
    el.playerFav.innerHTML = heartIcon(fav) + '<span>Favori</span>';
  }
  function toggleFavorite(id) {
    const game = GAME_MAP.get(id);
    if (!game) return;
    const wasFav = state.favorites.has(id);
    if (wasFav) state.favorites.delete(id); else state.favorites.add(id);
    saveJSON(STORE.fav, Array.from(state.favorites));
    showToast(wasFav ? game.title + ' favorilerden çıkarıldı' : game.title + ' favorilere eklendi', 'heart');
    renderAll();
    updateDetailFav();
    updatePlayerFav();
  }

  /* ------------------------------ Arama / Kategori ------------------------------ */
  function updateSearchUI() {
    const has = el.searchInput.value.trim().length > 0;
    el.searchClear.hidden = !has;
    el.searchKbd.hidden = has;
  }
  function clearSearch(keepFocus) {
    el.searchInput.value = '';
    state.query = '';
    updateSearchUI();
    renderAll();
    if (keepFocus) el.searchInput.focus();
  }
  function applyCategory(cat, opts) {
    const options = opts || {};
    if (!CAT_MAP.has(cat)) cat = 'all';
    state.category = cat;
    if (!options.fromHash) {
      state.query = '';
      el.searchInput.value = '';
      updateSearchUI();
    }
    renderAll();
  }
  function selectCategory(cat) {
    if (!CAT_MAP.has(cat)) cat = 'all';
    const hadSidebarFocus = el.sidebar.contains(document.activeElement);
    state.category = cat;
    state.query = '';
    el.searchInput.value = '';
    updateSearchUI();

    const hash = cat === 'all' ? '#/' : '#tur/' + cat;
    if ((location.hash || '#/') !== hash) history.pushState(null, '', hash);

    closeSidebar();
    renderAll();

    if (hadSidebarFocus) {
      const activeBtn = $('.nav-item.active', el.sidebar);
      if (activeBtn) activeBtn.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  }

  /* ------------------------------ Modallar ------------------------------ */
  const modalReturnFocus = new Map();
  function anyModalOpen() {
    return MODAL_IDS.some((id) => { const m = document.getElementById(id); return m && !m.hidden; });
  }
  function openModal(name) {
    const modal = document.getElementById(name);
    if (!modal) return;
    MODAL_IDS.forEach((other) => { if (other !== name) closeModal(other, true); });
    if (!modalReturnFocus.has(name) && document.activeElement && document.activeElement !== document.body) {
      modalReturnFocus.set(name, document.activeElement);
    }
    modal.hidden = false;
    document.documentElement.classList.add('no-scroll');
    const focusTarget = modal.querySelector('.modal-x');
    if (focusTarget) window.setTimeout(() => focusTarget.focus({ preventScroll: true }), 40);
    if (name === 'serverModal') {
      const ok = modal.querySelector('[data-close-modal="serverModal"].btn');
      if (ok) window.setTimeout(() => ok.focus({ preventScroll: true }), 60);
    }
  }
  function closeModal(name, silent) {
    const modal = document.getElementById(name);
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (name === 'detailModal') state.detailId = null;
    if (name === 'controlsModal') state.controlsId = null;
    if (!anyModalOpen() && el.player && el.player.hidden) {
      document.documentElement.classList.remove('no-scroll');
    }
    const back = modalReturnFocus.get(name);
    modalReturnFocus.delete(name);
    if (!silent && back && back.isConnected && typeof back.focus === 'function') {
      window.setTimeout(() => {
        const rect = back.getBoundingClientRect();
        if (rect.width || rect.height) back.focus({ preventScroll: true });
      }, 30);
    } else if (!silent && name === 'controlsModal' && state.currentGame) {
      window.setTimeout(() => el.playerBack.focus({ preventScroll: true }), 30);
    }
  }
  function closeAllModals(silent) {
    MODAL_IDS.forEach((id) => closeModal(id, silent));
  }

  /* ------------------------------ Detay Modalı ------------------------------ */
  function renderDetail(id) {
    const g = GAME_MAP.get(id);
    if (!g) return;
    state.detailId = id;
    const fav = state.favorites.has(id);
    const plays = playCount(id);
    el.detailCard.style.setProperty('--g', g.accent);
    el.detailCard.style.setProperty('--g2', g.accent2);

    const controls = g.controls.map((c) =>
      '<div class="ctrl-row"><span class="ctrl-keys">' + c.keys.map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</span>' +
      '<span class="ctrl-label">' + esc(c.label) + '</span></div>'
    ).join('');

    const warn = (IS_FILE && !g.fileOk)
      ? '<p class="side-warn">' + icon('info') + '<span>Bu oyunu oynatıcıda açmak için portalı <b>TDZ-Game-Center.bat</b> ile başlat.</span></p>'
      : '';

    el.detailContent.innerHTML =
      '<div class="detail-hero"><img src="' + g.cover + '" alt="' + esc(g.title) + ' ekran görüntüsü"></div>' +
      '<div class="detail-head">' +
        '<span class="detail-icon">' + icon(g.icon) + '</span>' +
        '<div class="detail-titles">' +
          '<span class="detail-kicker">' + esc(g.genreLabel) + '</span>' +
          '<h2 id="detailTitle">' + esc(g.title) + '</h2>' +
          '<p>' + esc(g.subtitle) + ' · ' + esc(g.version) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="detail-body">' +
        '<div class="detail-main">' +
          '<p class="detail-lead">' + esc(g.tagline) + '</p>' +
          '<p class="detail-desc">' + esc(g.description) + '</p>' +
          '<div class="detail-tags">' + g.tags.map((t) => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' +
          '<h4 class="detail-h">' + icon('sparkles') + 'Öne Çıkan Özellikler</h4>' +
          '<ul class="detail-features">' + g.features.map((f) => '<li>' + icon('check') + '<span>' + esc(f) + '</span></li>').join('') + '</ul>' +
        '</div>' +
        '<aside class="detail-side">' +
          '<div class="side-box">' +
            '<div class="side-row"><span>Tür</span><b>' + esc(g.primaryGenre) + '</b></div>' +
            '<div class="side-row"><span>Oyuncu</span><b>' + esc(g.players) + '</b></div>' +
            '<div class="side-row"><span>Motor</span><b>' + esc(g.engine) + '</b></div>' +
            '<div class="side-row"><span>Sürüm</span><b>' + esc(g.version) + '</b></div>' +
            '<div class="side-row"><span>Senin oynama sayın</span><b>' + (plays ? plays + ' kez' : 'İlk kez') + '</b></div>' +
          '</div>' +
          '<button class="btn primary lg block" type="button" data-play="' + g.id + '">' + icon('play', 'fill') + 'Hemen Oyna</button>' +
          '<button class="btn ghost block' + (fav ? ' is-fav' : '') + '" type="button" id="detailFav" data-fav="' + g.id + '" aria-pressed="' + fav + '">' +
            heartIcon(fav) + (fav ? 'Favorilerde' : 'Favorilere Ekle') +
          '</button>' +
          warn +
        '</aside>' +
      '</div>' +
      '<div class="detail-controls">' +
        '<div class="controls-head"><h4>Kontroller</h4><span class="controls-hint">Fareyi serbest bırakmak için <kbd>Esc</kbd></span></div>' +
        '<div class="ctrl-grid">' + controls + '</div>' +
        '<div class="tip-box">' + icon('sparkles') + '<p><b>İpucu:</b> ' + esc(g.tip) + '</p></div>' +
      '</div>';
    el.detailContent.scrollTop = 0;
  }
  function openDetail(id) {
    if (!GAME_MAP.has(id)) return;
    renderDetail(id);
    openModal('detailModal');
  }

  /* ------------------------------ Kontroller Modalı ------------------------------ */
  function openControls(id) {
    const g = GAME_MAP.get(id);
    if (!g) return;
    state.controlsId = id;
    el.controlsCard.style.setProperty('--g', g.accent);
    el.controlsCard.style.setProperty('--g2', g.accent2);
    const controls = g.controls.map((c) =>
      '<div class="ctrl-row"><span class="ctrl-keys">' + c.keys.map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</span>' +
      '<span class="ctrl-label">' + esc(c.label) + '</span></div>'
    ).join('');
    el.controlsContent.innerHTML =
      '<div class="controls-inner">' +
        '<div class="controls-title">' +
          '<span class="detail-icon">' + icon(g.icon) + '</span>' +
          '<div><h3 id="controlsTitle">' + esc(g.title) + ' · Kontroller</h3><p>' + esc(g.genreLabel) + ' · Klavye ve fare</p></div>' +
        '</div>' +
        '<div class="ctrl-grid">' + controls + '</div>' +
        '<div class="tip-box">' + icon('sparkles') + '<p><b>İpucu:</b> ' + esc(g.tip) + '</p></div>' +
        '<div class="controls-foot">' +
          '<span class="controls-hint">' + icon('info') + 'Fareyi serbest bırakmak için <kbd>Esc</kbd></span>' +
          '<button class="btn primary" type="button" data-close-modal="controlsModal">Anladım</button>' +
        '</div>' +
      '</div>';
    el.controlsContent.scrollTop = 0;
    openModal('controlsModal');
  }

  /* ------------------------------ Oynatıcı ------------------------------ */
  let loadingShownAt = 0;

  /* Her açılışta taze bir iframe oluşturulur. Böylece iframe gezinmeleri
     tarayıcının oturum geçmişine eklenmez ve "geri" tuşu her zaman portalı kapatır. */
  function loadFrame(game) {
    if (el.frame && el.frame.parentNode) el.frame.parentNode.removeChild(el.frame);

    const frame = document.createElement('iframe');
    frame.id = 'gameFrame';
    frame.className = 'game-frame';
    frame.title = game.title + ' oyun alanı';
    frame.setAttribute('allow', 'fullscreen; autoplay; gamepad');
    frame.setAttribute('allowfullscreen', '');
    frame.addEventListener('load', () => {
      if (frame !== el.frame || !state.currentGame) return;
      const src = frame.getAttribute('src') || '';
      if (!src || src === 'about:blank') return;
      const elapsed = performance.now() - loadingShownAt;
      const wait = Math.max(0, 450 - elapsed);
      window.setTimeout(() => {
        if (frame === el.frame && state.currentGame) el.playerLoading.classList.add('hide');
      }, wait);
    });

    el.frame = frame;
    // file:// modunda klasör URL'si dizin listesi döndürür; açıkça index.html hedeflenir.
    let src = IS_FILE ? game.url + 'index.html' : game.url + (game.url.indexOf('?') === -1 ? '?' : '&') + 'tdz=' + Date.now();
    frame.src = src;
    el.playerStage.appendChild(frame);
  }

  function removeFrame() {
    if (el.frame && el.frame.parentNode) el.frame.parentNode.removeChild(el.frame);
    el.frame = null;
  }

  function showLoading(game, title) {
    loadingShownAt = performance.now();
    el.playerLoadingTitle.textContent = title || (game.title + ' hazırlanıyor...');
    el.playerLoading.classList.remove('hide');
  }

  function recordPlay(id) {
    state.plays[id] = playCount(id) + 1;
    saveJSON(STORE.plays, state.plays);
    state.recent = [id].concat(state.recent.filter((x) => x !== id)).slice(0, GAMES.length);
    saveJSON(STORE.recent, state.recent);
  }

  function openGame(id, opts) {
    const options = opts || {};
    const game = GAME_MAP.get(id);
    if (!game) return;

    if (IS_FILE && !game.fileOk) {
      openModal('serverModal');
      return;
    }

    closeAllModals(true);
    closeSidebar();
    stopHeroTimer(); // oyun oynanırken arka planda hero slaytları dönmesin (GPU/CPU tasarrufu)
    state.currentGame = game;

    el.playerTitle.textContent = game.title;
    el.playerMeta.textContent = game.genreLabel + ' · ' + game.version;
    el.playerThumb.src = game.cover;
    el.playerThumb.alt = '';
    el.playerTip.textContent = 'İpucu: ' + game.tip;
    el.playerNewTab.href = IS_FILE ? game.url + 'index.html' : game.url;
    updatePlayerFav();

    notifyGameverse('onGameStart', { id: game.id, title: game.title });
    showLoading(game);
    loadFrame(game);

    document.documentElement.classList.add('no-scroll');
    el.player.hidden = false;
    el.player.setAttribute('aria-hidden', 'false');
    document.title = game.title + ' — TDZ Game Center';

    if (!options.fromHash) {
      history.pushState({ player: id }, '', '#oyun/' + id);
      state.playerPushed = true;
    } else {
      state.playerPushed = false;
    }

    recordPlay(id);
    renderAll();

    window.setTimeout(() => {
      if (state.currentGame) el.playerBack.focus({ preventScroll: true });
    }, 70);
  }

  function closePlayerNow() {
    if (!state.currentGame) return;
    notifyGameverse('onGameEnd', { id: state.currentGame.id });
    state.currentGame = null;
    el.player.hidden = true;
    el.player.setAttribute('aria-hidden', 'true');
    removeFrame();
    el.playerLoading.classList.remove('hide');
    document.title = PAGE_TITLE;
    if (!anyModalOpen()) document.documentElement.classList.remove('no-scroll');
    if (document.fullscreenElement === el.playerShell) {
      const p = document.exitFullscreen && document.exitFullscreen();
      if (p && p.catch) p.catch(() => {});
    } else if (document.webkitFullscreenElement === el.playerShell) {
      if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
    updateFullButton();
    renderAll();
    heroPaused = false;
    startHeroTimer();
  }

  function requestClosePlayer() {
    if (!state.currentGame) return;
    if (state.playerPushed) {
      state.playerPushed = false;
      history.back();
    } else {
      history.replaceState(null, '', '#/');
      closePlayerNow();
      applyCategory('all', { fromHash: true });
    }
  }

  function reloadGame() {
    const game = state.currentGame;
    if (!game) return;
    showLoading(game, game.title + ' yeniden başlatılıyor...');
    loadFrame(game);
    showToast('Oyun yeniden başlatıldı', 'refresh');
  }

  function openRandom() {
    let pool = GAMES.slice();
    if (IS_FILE) pool = pool.filter((g) => g.fileOk);
    if (!pool.length) { openModal('serverModal'); return; }
    if (pool.length > 1 && state.currentGame) pool = pool.filter((g) => g.id !== state.currentGame.id);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) openGame(pick.id);
  }

  /* ------------------------------ Tam ekran ------------------------------ */
  function fsElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  function updateFullButton() {
    const active = fsElement() === el.playerShell;
    el.playerFull.innerHTML = icon(active ? 'minimize' : 'fullscreen') + '<span>' + (active ? 'Tam Ekrandan Çık' : 'Tam Ekran') + '</span>';
    el.playerFull.title = active ? 'Tam ekrandan çık' : 'Tam ekran';
  }
  function toggleFullscreen() {
    if (fsElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        const p = exit.call(document);
        if (p && p.catch) p.catch(() => {});
      }
      return;
    }
    const req = el.playerShell.requestFullscreen || el.playerShell.webkitRequestFullscreen;
    if (!req) { showToast('Tarayıcın tam ekranı desteklemiyor', 'info'); return; }
    try {
      const p = req.call(el.playerShell);
      if (p && p.catch) p.catch(() => showToast('Tam ekran başlatılamadı', 'info'));
    } catch (_) {
      showToast('Tam ekran başlatılamadı', 'info');
    }
  }

  /* ------------------------------ Yönlendirme (hash) ------------------------------ */
  function syncFromHash() {
    const hash = location.hash || '#/';
    if (hash.indexOf('#oyun/') === 0) {
      let id = '';
      try { id = decodeURIComponent(hash.slice(6)); } catch (_) { id = ''; }
      if (GAME_MAP.has(id)) {
        if (!state.currentGame || state.currentGame.id !== id) openGame(id, { fromHash: true });
        return;
      }
      history.replaceState(null, '', '#/');
      syncFromHash();
      return;
    }
    if (state.currentGame) closePlayerNow();
    const match = hash.match(/^#tur\/([a-z0-9-]+)$/);
    const cat = match && CAT_MAP.has(match[1]) ? match[1] : 'all';
    applyCategory(cat, { fromHash: true });
  }
  let syncScheduled = false;
  function scheduleSyncFromHash() {
    if (syncScheduled) return;
    syncScheduled = true;
    queueMicrotask(() => {
      syncScheduled = false;
      syncFromHash();
    });
  }

  /* ------------------------------ Olaylar ------------------------------ */
  function bindEvents() {
    /* Üst bar */
    el.menuBtn.addEventListener('click', () => { if (sidebarIsOpen()) closeSidebar(); else openSidebar(); });
    el.sideClose.addEventListener('click', closeSidebar);
    el.scrim.addEventListener('click', closeSidebar);
    el.brandLink.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.currentGame) {
        if (state.playerPushed) { state.playerPushed = false; history.back(); } else { history.replaceState(null, '', '#/'); closePlayerNow(); }
      }
      selectCategory('all');
    });
    el.favTop.addEventListener('click', () => selectCategory('favorites'));
    el.randomBtn.addEventListener('click', openRandom);
    el.sideRandom.addEventListener('click', openRandom);
    el.sortSelect.addEventListener('change', () => {
      state.sort = el.sortSelect.value;
      renderAll();
    });

    /* Arama */
    el.searchInput.addEventListener('input', () => {
      state.query = el.searchInput.value.trim();
      updateSearchUI();
      renderAll();
    });
    el.searchClear.addEventListener('click', (e) => {
      e.preventDefault();
      clearSearch(true);
    });
    el.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (el.searchInput.value) clearSearch(true); else el.searchInput.blur();
      }
    });

    /* Hero */
    el.hero.addEventListener('mouseenter', () => { heroPaused = true; stopHeroTimer(); });
    el.hero.addEventListener('mouseleave', () => { heroPaused = false; startHeroTimer(); });
    el.hero.addEventListener('focusin', () => { heroPaused = true; stopHeroTimer(); });
    el.hero.addEventListener('focusout', (e) => {
      if (!el.hero.contains(e.relatedTarget)) { heroPaused = false; startHeroTimer(); }
    });

    /* Genel tıklama delegasyonu */
    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!target || !target.closest) return;

      const playEl = target.closest('[data-play]');
      if (playEl) { e.preventDefault(); openGame(playEl.getAttribute('data-play')); return; }

      const favEl = target.closest('[data-fav]');
      if (favEl) { e.preventDefault(); toggleFavorite(favEl.getAttribute('data-fav')); return; }

      const detailEl = target.closest('[data-detail]');
      if (detailEl) { e.preventDefault(); openDetail(detailEl.getAttribute('data-detail')); return; }

      const collEl = target.closest('[data-collection]');
      if (collEl) { e.preventDefault(); openCollection(collEl.getAttribute('data-collection')); return; }

      const catEl = target.closest('[data-cat]');
      if (catEl) { e.preventDefault(); selectCategory(catEl.getAttribute('data-cat')); return; }

      const closeEl = target.closest('[data-close-modal]');
      if (closeEl) { e.preventDefault(); closeModal(closeEl.getAttribute('data-close-modal')); return; }

      const actionEl = target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-action');
        if (action === 'clear-search') { e.preventDefault(); clearSearch(true); }
        return;
      }

      const dotEl = target.closest('[data-hero-dot]');
      if (dotEl) { setHero(Number(dotEl.getAttribute('data-hero-dot')), true); return; }

      const dirEl = target.closest('[data-hero-dir]');
      if (dirEl) { setHero(state.heroIndex + Number(dirEl.getAttribute('data-hero-dir')), true); return; }
    });

    /* Oynatıcı */
    el.playerBack.addEventListener('click', requestClosePlayer);
    el.playerFav.addEventListener('click', () => { if (state.currentGame) toggleFavorite(state.currentGame.id); });
    el.playerHelp.addEventListener('click', () => { if (state.currentGame) openControls(state.currentGame.id); });
    el.playerReload.addEventListener('click', reloadGame);
    el.playerFull.addEventListener('click', toggleFullscreen);

    document.addEventListener('fullscreenchange', updateFullButton);
    document.addEventListener('webkitfullscreenchange', updateFullButton);

    /* Klavye kısayolları */
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

      if (e.key === '/' && !typing && !anyModalOpen() && el.player.hidden) {
        e.preventDefault();
        el.searchInput.focus();
        el.searchInput.select();
        return;
      }
      if (e.key === 'Escape') {
        if (anyModalOpen()) { e.preventDefault(); closeAllModals(); return; }
        if (sidebarIsOpen()) { e.preventDefault(); closeSidebar(); return; }
        if (!el.player.hidden) {
          // Fare oyun içindeyse (iframe odaklıysa) Esc oyuna gider; portal yalnızca üst çubukta odaklıyken kapanır.
          if (document.activeElement !== el.frame) { e.preventDefault(); requestClosePlayer(); }
          return;
        }
        if (document.activeElement === el.searchInput && el.searchInput.value) {
          e.preventDefault();
          clearSearch(true);
        }
      }
    });

    /* Pencere / görünürlük */
    window.addEventListener('popstate', scheduleSyncFromHash);
    window.addEventListener('hashchange', scheduleSyncFromHash);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopHeroTimer();
      else if (el.hero && !el.hero.hidden) startHeroTimer();
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1040 && sidebarIsOpen()) closeSidebar();
    });
    window.addEventListener('storage', (e) => {
      if (e.key === STORE.fav) {
        state.favorites = new Set(sanitizeIdList(loadJSON(STORE.fav, [])));
        renderAll(); updateDetailFav(); updatePlayerFav();
      }
    });

    /* Resim yüklenemezse kartı yine de kullanılabilir tut */
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (img && img.tagName === 'IMG' && img.closest && img.closest('.card-thumb')) {
        img.style.opacity = '0';
      }
    }, true);
  }

  /* ------------------------------ Katalog Yenileme (Gameverse Admin) ------------------------------ */
  /* Yönetim paneli oyun/kategori eklediğinde veya kaldırdığında çağrılır. */
  function refreshCatalog() {
    const nextGames = Array.isArray(window.TDZ_GAMES) ? window.TDZ_GAMES : [];
    const nextCats = Array.isArray(window.TDZ_CATEGORIES) ? window.TDZ_CATEGORIES : [];

    GAMES.length = 0;
    nextGames.forEach((g) => GAMES.push(g));
    CATEGORIES.length = 0;
    nextCats.forEach((c) => CATEGORIES.push(c));
    GAME_MAP.clear();
    GAMES.forEach((g) => GAME_MAP.set(g.id, g));
    CAT_MAP.clear();
    CATEGORIES.forEach((c) => CAT_MAP.set(c.id, c));

    state.favorites = new Set(Array.from(state.favorites).filter((id) => GAME_MAP.has(id)));
    state.recent = sanitizeIdList(state.recent);
    state.plays = sanitizePlays(state.plays);
    saveJSON(STORE.fav, Array.from(state.favorites));
    saveJSON(STORE.recent, state.recent);
    saveJSON(STORE.plays, state.plays);

    if (state.detailId && !GAME_MAP.has(state.detailId)) { state.detailId = null; closeModal('detailModal', true); }
    if (state.controlsId && !GAME_MAP.has(state.controlsId)) { state.controlsId = null; closeModal('controlsModal', true); }
    if (state.currentGame && !GAME_MAP.has(state.currentGame.id)) {
      const wasPushed = state.playerPushed;
      state.playerPushed = false;
      if (wasPushed) history.replaceState(null, '', '#/');
      closePlayerNow();
    }
    if (!CAT_MAP.has(state.category)) {
      state.category = 'all';
      if ((location.hash || '').indexOf('#tur/') === 0) history.replaceState(null, '', '#/');
    }

    stopHeroTimer();
    updateMetaCounts();
    if (el.hero) renderHero();
    updateSearchUI();
    renderAll();
    if (state.currentGame) updatePlayerFav();
  }

  /* ------------------------------ Gameverse Köprüsü ------------------------------ */
  window.TDZApp = {
    openModal: openModal,
    closeModal: closeModal,
    toast: showToast,
    refreshCatalog: refreshCatalog,
    openGame: openGame,
    openDetail: openDetail
  };

  /* ------------------------------ Başlat ------------------------------ */
  function init() {
    if (!GAMES.length) return;
    cacheDom();
    bindEvents();
    updateMetaCounts();
    if (IS_FILE) {
      document.documentElement.classList.add('file-mode');
      el.fileBanner.hidden = false;
    }
    renderHero();
    updateSearchUI();

    const hash = location.hash || '#/';
    if (hash.indexOf('#oyun/') === 0) {
      renderAll();
      syncFromHash();
    } else {
      syncFromHash();
    }
    notifyGameverse('onAppReady', {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
