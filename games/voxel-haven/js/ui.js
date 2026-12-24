/* Voxel Haven — HUD, title flow, inventory/crafting, furnace, menus & overlays */
(function () {
  'use strict';
  const VH = window.VH;
  const ITEMS = VH.ITEMS, BLOCKS = VH.BLOCKS;
  const { clamp } = VH.Noise;
  const $ = (id) => document.getElementById(id);

  const TIPS = [
    'Punch a tree, craft a crafting table, and make tools before dusk.',
    'Torches keep hostile creatures from spawning nearby. Light your camp.',
    'Stone cannot be collected by hand — craft a wooden pickaxe first.',
    'Raw food fills you up a little. Smelt it in a furnace for a proper meal.',
    'Creepers hiss before they explode. Sprint away if one starts to flash.',
    'Zombies burn in sunlight. Hold out until dawn and they will crumble.',
    'Ice is slippery, water slows you down, and falling hurts. Plan your path.',
    'Right-click a crafting table to unlock 3×3 recipes like tools and furnaces.',
    'Shift-click items in the furnace screen to slip fuel and ore into place.',
    'Press E to check your recipe book — it highlights everything you can craft.',
    'Export your world from the pause menu to keep a backup file.',
    'Deserts hide cacti, and snowy peaks hide spectacular views. Go exploring!'
  ];

  const WEATHER_ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.1" fill="currentColor" fill-opacity=".22"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M19.6 14.5A8.2 8.2 0 0 1 9.5 4.4a8.3 8.3 0 1 0 10.1 10.1Z" fill="currentColor" fill-opacity=".18"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 18.4h10.2a3.7 3.7 0 0 0 .5-7.36A5.6 5.6 0 0 0 7.2 9.3a4.55 4.55 0 0 0 0 9.1Z" fill="currentColor" fill-opacity=".13"/></svg>',
    partly: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="8.5" r="3.2" fill="currentColor" fill-opacity=".2"/><path d="M8.5 2.4v1.5M2.4 8.5h1.5M4.2 4.2l1 1M12.8 4.2l-1 1"/><path d="M10 19.2h7.8a3.25 3.25 0 0 0 .4-6.47 4.9 4.9 0 0 0-9.3-1.7A4 4 0 0 0 10 19.2Z" fill="#14201c"/></svg>',
    rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:#8ac7ff"><path d="M7 15.2h10a3.5 3.5 0 0 0 .5-6.97 5.3 5.3 0 0 0-10-1.8A4.3 4.3 0 0 0 7 15.2Z" fill="currentColor" fill-opacity=".13"/><path d="M8.3 18.2 7.5 20.5M12.3 18.2l-.8 2.3M16.3 18.2l-.8 2.3"/></svg>',
    storm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:#e7c46b"><path d="M7 14.8h10a3.5 3.5 0 0 0 .5-6.97 5.3 5.3 0 0 0-10-1.8A4.3 4.3 0 0 0 7 14.8Z" fill="currentColor" fill-opacity=".13"/><path d="M12.6 14.5 10 18.6h3l-1.4 3.6 4-4.7h-3.1l1.1-3Z" fill="currentColor" stroke-width="1.2"/></svg>',
    snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:#d9efff"><path d="M7 14.5h10a3.5 3.5 0 0 0 .5-6.97 5.3 5.3 0 0 0-10-1.8A4.3 4.3 0 0 0 7 14.5Z" fill="currentColor" fill-opacity=".13"/><path d="M8 18v2M7 18.6l2 1.4M9 18.6l-2 1.4M12.5 19v2.3M11.3 19.7l2.4 1.5M13.7 19.7l-2.4 1.5M16.5 18v2M15.5 18.6l2 1.4M17.5 18.6l-2 1.4"/></svg>'
  };

  const GUIDE_TASKS = [
    { key: 'wood', title: 'Gather wood', sub: 'Hold left click on a tree trunk to chop it down. Any log will do.' },
    { key: 'table', title: 'Craft a crafting table', sub: 'Press E, craft planks and a table from the recipe book, then place it.' },
    { key: 'pickaxe', title: 'Craft a pickaxe', sub: 'Right-click your placed table for 3×3 recipes. A wooden pickaxe is enough to start.' },
    { key: 'light', title: 'Light up the night', sub: 'Mine coal or burn logs for charcoal, then craft and place a torch.' },
    { key: 'survivedNight', title: 'Survive until dawn', sub: 'Build a shelter, eat something, and make it through your first night.' }
  ];

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function formatAgo(ts) {
    if (!ts) return '';
    const d = Math.max(0, Date.now() - ts);
    const min = Math.floor(d / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} hr ago`;
    const days = Math.floor(hr / 24);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  }

  const ITEM_DESC = {
    planks: 'Cut from logs. The backbone of every early shelter and tool.',
    stick: 'A simple handle for torches and tools.',
    crafting_table: 'Place it, then right-click to unlock 3×3 recipes like tools, furnaces and bread.',
    furnace: 'Smelts ores, sand and raw food when fueled. Right-click to open.',
    torch: 'A warm light source. Hostile creatures avoid spawning near torches.',
    bread: 'Wholesome baked food. Restores 6 hunger.',
    apple: 'A crisp wild snack. Restores 4 hunger.',
    coal: 'Burns long and hot in a furnace. Also crafts four torches with a stick.',
    charcoal: 'Smelted from logs. Works just like coal for torches and fuel.',
    raw_iron: 'Smelt it in a furnace to make an iron ingot.',
    iron_ingot: 'Strong, reliable metal for tools and armour-grade ideas.',
    raw_gold: 'Smelt it in a furnace to make a gold ingot.',
    gold_ingot: 'A soft, gleaming ingot. Mostly a trophy — and a nice block of potential.',
    diamond: 'A brilliant, incredibly hard gem. The finest tools are forged from it.',
    wheat: 'Gathered from tall grass. Three bundles bake into bread.',
    raw_meat: 'Edible, but unappetizing. Smelt it for a far better meal.',
    cooked_meat: 'Hearty and filling. Restores 8 hunger.',
    rotten_flesh: 'It will keep you alive… barely. Restores 2 hunger.',
    glass: 'Clear and fragile. Smelted from sand. Drops nothing when broken.',
    oak_log: 'A sturdy log. Craft into planks or burn it for charcoal.', birch_log: 'A pale log. Craft into planks or burn it for charcoal.', spruce_log: 'A dark, resinous log. Craft into planks or burn it for charcoal.',
    stone: 'Mined with a pickaxe. Smelt cobblestone to get smooth stone.',
    cobblestone: 'The workhorse of early building. Eight make a furnace.',
    crafting_table_desc: ''
  };
  const BLOCK_DESC = {
    grass: 'Lush turf with a dirt base. Breaks into dirt.', dirt: 'Simple soil. Nothing fancy, everything useful.',
    stone: 'A solid grey block. Drop cobblestone with any pickaxe.', cobblestone: 'Rugged and reliable. Used for furnaces, tools and walls.',
    sand: 'Soft sand. Smelt it into glass or craft sandstone.', sandstone: 'A neat building stone made from sand.',
    gravel: 'Loose stones. Easy to dig with a shovel.', oak_leaves: 'Leafy canopy. May drop apples or sticks.', birch_leaves: 'Light, airy leaves. May drop apples or sticks.', spruce_leaves: 'Dense evergreen needles. May drop sticks.',
    coal_ore: 'Ore-speckled stone. Drops coal — bring a pickaxe.', iron_ore: 'Iron-bearing stone. Needs a stone pickaxe or better.', gold_ore: 'Gold-bearing stone. Needs an iron pickaxe or better.', diamond_ore: 'A rare, glittering seam. Needs an iron pickaxe or better.',
    bedrock: 'The impenetrable foundation of the world.', snow: 'Cold, soft and quiet. A clean building block.', snowy_grass: 'Frozen turf with snow on top.', ice: 'Slippery frozen water. Move carefully across it.',
    cactus: 'Prickly desert plant. Collect with care — touching it hurts.', stone_bricks: 'Refined masonry for tidy builds.', white_wool: 'Soft wool from sheep. Burns in a furnace.',
    red_flower: 'A cheerful poppy. Purely decorative.', yellow_flower: 'A bright dandelion.', blue_flower: 'A little cornflower.', tall_grass: 'Wild grass that sometimes yields wheat.', dead_bush: 'A dry desert shrub. Sometimes drops a stick.',
    pumpkin: 'A plump orange gourd. Decorative and cheerful.'
  };
  function itemType(item) {
    if (!item) return '';
    if (item.tool) return `${item.tool.tierName} ${item.tool.kind}`;
    if (item.food) return 'Food';
    if (item.place != null) {
      const b = BLOCKS[item.place];
      if (b.render === 'cross') return "Plant / Decoration";
      if (b.interact === 'furnace') return 'Utility Block';
      if (b.interact === 'crafting') return 'Utility Block';
      if (b.light) return 'Light Source';
      if (['oak_log', 'birch_log', 'spruce_log', 'oak_leaves', 'birch_leaves', 'spruce_leaves', 'cactus', 'pumpkin'].includes(b.key)) return 'Natural Block';
      return 'Building Block';
    }
    return 'Material';
  }
  function itemDesc(item, stack) {
    if (!item) return '';
    if (item.tool) {
      const t = item.tool;
      let s = '';
      if (t.kind === 'pickaxe') s = `Mines stone and ores at ×${t.blockSpeed.toFixed(1)} speed. Deals ${t.damage.toFixed(1)} damage.`;
      else if (t.kind === 'axe') s = `Chops wood at ×${t.blockSpeed.toFixed(1)} speed. Deals ${t.damage.toFixed(1)} damage.`;
      else if (t.kind === 'shovel') s = `Digs soil, sand and gravel at ×${t.blockSpeed.toFixed(1)} speed. Deals ${t.damage.toFixed(1)} damage.`;
      else s = `A quick blade dealing ${t.damage.toFixed(1)} damage per swing.`;
      return s;
    }
    if (item.food) return (ITEM_DESC[item.id] || 'Tasty and filling.') + ` Restores ${item.food.hunger} hunger.`;
    if (item.place != null) {
      const b = BLOCKS[item.place];
      return BLOCK_DESC[b.key] || ITEM_DESC[item.id] || 'A placeable block. Right-click to place it in the world.';
    }
    return ITEM_DESC[item.id] || 'A useful crafting material.';
  }
  function tooltipHTML(stack) {
    if (!stack) return '';
    const it = ITEMS[stack.id];
    if (!it) return '';
    let html = `<div class="tt-name">${escapeHtml(it.name)}</div><div class="tt-type">${escapeHtml(itemType(it))}</div>`;
    if (it.tool) {
      html += `<div class="tt-dura">Durability <b>${stack.dur != null ? stack.dur : it.tool.maxDur} / ${it.tool.maxDur}</b></div>`;
    }
    html += `<div class="tt-desc">${escapeHtml(itemDesc(it, stack))}</div>`;
    if (it.fuel) html += `<div class="tt-dura">Burns for <b>${it.fuel}s</b> in a furnace</div>`;
    return html;
  }

  // ---------------- status pixel icons ----------------
  function genBarIcons() {
    const heartMap = [
      '................', '..####....####..', '.######..######.', '.##############.',
      '################', '################', '################', '.##############.',
      '..############..', '...##########...', '....########....', '.....######.....',
      '......####......', '.......##.......', '................', '................'
    ];
    const heartFilled = (px, py) => py >= 0 && py < 16 && px >= 0 && px < 16 && heartMap[py][px] === '#';
    const heart = (state) => {
      const c = document.createElement('canvas'); c.width = 16; c.height = 16;
      const x = c.getContext('2d');
      for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
        if (!heartFilled(px, py)) continue;
        const edge = !heartFilled(px - 1, py) || !heartFilled(px + 1, py) || !heartFilled(px, py - 1) || !heartFilled(px, py + 1) ||
          !heartFilled(px - 1, py - 1) || !heartFilled(px + 1, py - 1) || !heartFilled(px - 1, py + 1) || !heartFilled(px + 1, py + 1);
        const isFull = state === 'full' || (state === 'half' && px < 8);
        let col;
        if (!isFull) { col = edge ? '#181010' : '#2c2020'; }
        else if (edge) col = '#571414';
        else if ((py <= 3 && px >= 2 && px <= 4) || (py === 4 && px === 2) || (py === 2 && px === 5)) col = '#ffb0a4';
        else if (py >= 8 || (px >= 11 && py >= 5)) col = '#b62c2b';
        else if (py === 1 || px <= 3) col = '#f25b4f';
        else col = '#e6473d';
        x.fillStyle = col; x.fillRect(px, py, 1, 1);
      }
      return c.toDataURL('image/png');
    };
    const haunchMap = [
      '................', '....DDDDDD......', '...DMMMMMMD.....', '..DMMLLLLMMD....',
      '..DMMLLLLMMMD...', '..DMMMMMMMMMD...', '..DMMMMMMMMMD...', '...DMMMMMMMD....',
      '....DMMMMMD.....', '.....DMMMD......', '......DMD.......', '......DBD.......',
      '.....DBBBD......', '....DBBBBD......', '....DBBBD.......', '.....DDD........'
    ];
    const haunch = (state) => {
      const c = document.createElement('canvas'); c.width = 16; c.height = 16;
      const x = c.getContext('2d');
      const fullPal = { D: '#3c2416', M: '#bb6c35', L: '#f0b36b', B: '#f2ead7', b: '#b3a58c' };
      const emptyPal = { D: '#191412', M: '#2e2622', L: '#3a2f2a', B: '#39312d', b: '#2c2521' };
      for (let py = 0; py < 16; py++) {
        const row = haunchMap[py];
        for (let px = 0; px < row.length; px++) {
          const ch = row[px]; if (ch === '.') continue;
          const isFull = state === 'full' || (state === 'half' && px < 8);
          x.fillStyle = (isFull ? fullPal : emptyPal)[ch]; x.fillRect(px, py, 1, 1);
        }
      }
      return c.toDataURL('image/png');
    };
    const bubble = (full) => {
      const c = document.createElement('canvas'); c.width = 16; c.height = 16;
      const x = c.getContext('2d');
      for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
        const dx = px - 7.5, dy = py - 7.5, d = Math.sqrt(dx * dx + dy * dy);
        if (d > 6.6) continue;
        let col;
        if (d > 5.4) col = full ? '#d6f1ff' : 'rgba(160,200,225,0.36)';
        else if (full) col = (dx < -1 && dy < -1 && dx * dx + dy * dy < 7) ? '#ffffff' : (dx > 1.5 && dy > 1.5 ? '#6db2e8' : '#a5d8ff');
        else col = 'rgba(120,165,195,0.14)';
        x.fillStyle = col; x.fillRect(px, py, 1, 1);
      }
      return c.toDataURL('image/png');
    };
    return {
      heartFull: heart('full'), heartHalf: heart('half'), heartEmpty: heart('empty'),
      hungerFull: haunch('full'), hungerHalf: haunch('half'), hungerEmpty: haunch('empty'),
      bubbleFull: bubble(true), bubbleEmpty: bubble(false)
    };
  }

  class UI {
    constructor(game) {
      this.game = game;
      this.barIcons = genBarIcons();

      // cached elements
      this.titleScreen = $('title-screen');
      this.loadingScreen = $('loading-screen');
      this.hud = $('hud');
      this.pauseScreen = $('pause-screen');
      this.invScreen = $('inventory-screen');
      this.furnaceScreen = $('furnace-screen');
      this.deathScreen = $('death-screen');
      this.settingsScreen = $('settings-screen');
      this.helpScreen = $('help-screen');
      this.captureOverlay = $('capture-overlay');
      this.hotbarEl = $('hotbar');
      this.heartsEl = $('hearts');
      this.hungerEl = $('hunger');
      this.bubblesEl = $('bubbles');
      this.toastsEl = $('toasts');
      this.cursorEl = $('item-cursor');
      this.targetLabel = $('target-label');
      this.crosshair = $('crosshair');
      this.mineProgress = $('mine-progress');
      this.itemNameEl = $('item-name');
      this.underwaterOverlay = $('underwater-overlay');
      this.hurtVignette = $('hurt-vignette');
      this.lowHealthVignette = $('low-health-vignette');
      this.saveIndicator = $('save-indicator');

      // state
      this.cursor = null;
      this.activeFurnace = null;
      this.station = 'inventory';
      this.stationPos = null;
      this.recipeCategory = 'All';
      this.selectedRecipeId = 'planks';
      this.settingsReturn = 'title';
      this.helpReturn = 'title';
      this.loadingTip = TIPS[0];
      this._loadingTimer = 0;
      this._itemNameTimer = 0;
      this._saveTimer = 0;
      this._objectiveCache = '';
      this._barsCache = {};
      this._statusCache = '';
      this._targetCache = '';
      this._compassHeading = null;
      this._furnaceSig = '';
      this._furnaceTick = 0;
      this._overlayState = { hurt: -1, low: -1, uw: null };
      this._lastPunch = 0;

      this.initCompass();
      this.initSettingControls();
      this.buildStaticUI();
      this.bindEvents();
    }

    // ---------------- static UI setup ----------------
    initCompass() {
      const strip = $('compass-strip');
      const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const normLabels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      this.compassTicks = [];
      for (let i = 0; i < 24; i++) {
        const angle = i * 45 - 360;
        const norm = ((angle % 360) + 360) % 360;
        const idx = norm / 45;
        const label = normLabels[idx];
        if (label !== 'N' && label !== 'NE' && label !== 'E' && label !== 'SE' && label !== 'S' && label !== 'SW' && label !== 'W' && label !== 'NW') continue;
        const el = document.createElement('div');
        const cardinal = norm % 90 === 0;
        el.className = 'compass-tick' + (cardinal ? ' cardinal' : '') + (norm === 0 ? ' north' : '');
        el.innerHTML = `${cardinal ? label : '·'}<i></i>`;
        strip.appendChild(el);
        this.compassTicks.push({ el, angle });
      }
    }

    buildStaticUI() {
      // smelt grid in furnace panel
      const smeltGrid = $('smelt-grid');
      const smeltList = [
        ['raw_iron', 'Iron Ingot'], ['raw_gold', 'Gold Ingot'], ['sand', 'Glass'],
        ['raw_meat', 'Cooked Meat'], ['cobblestone', 'Stone'], ['oak_log', 'Charcoal'], ['wheat', null]
      ];
      let html = '';
      for (const [inp, outName] of smeltList) {
        const out = VH.SMELTING[inp];
        if (!out) continue;
        const label = inp === 'oak_log' ? 'Any Log' : inp === 'cobblestone' ? 'Cobble' : inp === 'raw_meat' ? 'Raw Meat' : inp === 'raw_iron' ? 'Raw Iron' : inp === 'raw_gold' ? 'Raw Gold' : ITEMS[inp].name;
        html += `<div class="smelt-item"><img src="${VH.Textures.icon(inp)}" alt=""><span class="arr">→</span><img src="${VH.Textures.icon(out)}" alt=""><span>${escapeHtml(label)}</span></div>`;
      }
      smeltGrid.innerHTML = html;
      // recipe tabs
      this.renderTabs();
    }

    renderTabs() {
      const tabs = $('recipe-tabs');
      tabs.innerHTML = VH.RECIPE_CATS.map(c => `<button class="tab${c === this.recipeCategory ? ' active' : ''}" data-cat="${c}">${c}</button>`).join('');
    }

    // ---------------- event binding ----------------
    bindEvents() {
      const g = this.game;
      // Title
      $('btn-continue').addEventListener('click', () => { this.game.audio.init(); this.game.audio.play('click'); g.continueGame(); });
      $('btn-new-world').addEventListener('click', () => {
        this.game.audio.init(); this.game.audio.play('click');
        const p = $('new-world-panel'); p.classList.remove('hidden');
        $('seed-input').focus();
      });
      $('nw-close').addEventListener('click', () => { $('new-world-panel').classList.add('hidden'); this.game.audio.play('close'); });
      $('btn-random-seed').addEventListener('click', () => {
        const seeds = ['emerald-valley', 'cloudpeak', 'driftwood-bay', 'amber-ridge', 'moonlit-grove', 'red-mesa', 'frostfall', 'lucky-meadow', 'fern-cove', 'copper-canyon', 'sunken-star', 'whisper-pines'];
        let s = seeds[Math.floor(Math.random() * seeds.length)] + '-' + Math.floor(Math.random() * 900 + 100);
        $('seed-input').value = s; $('seed-input').focus(); this.game.audio.play('select');
      });
      $('nw-presets').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-seed]'); if (!b) return;
        $('seed-input').value = b.dataset.seed; this.game.audio.play('select'); $('seed-input').focus();
      });
      $('btn-create-world').addEventListener('click', () => {
        this.game.audio.init(); this.game.audio.play('click');
        const val = $('seed-input').value.trim();
        g.startNewWorld(val);
      });
      $('seed-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.game.audio.init(); g.startNewWorld($('seed-input').value.trim()); }
      });
      $('btn-import-save').addEventListener('click', () => { this.game.audio.play('click'); $('import-file').click(); });
      $('import-file').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0]; if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const obj = JSON.parse(reader.result);
            if (!obj || typeof obj !== 'object' || obj.seedLabel == null || !obj.player) throw new Error('Invalid save');
            g.importSaveObject(obj);
          } catch (err) {
            this.toast('That file is not a valid Voxel Haven save.', { type: 'warn', symbol: '!' });
          }
        };
        reader.readAsText(file);
        e.target.value = '';
      });
      $('btn-title-settings').addEventListener('click', () => { this.game.audio.play('click'); this.openSettings('title'); });
      $('btn-title-help').addEventListener('click', () => { this.game.audio.play('click'); this.openHelp('title'); });

      // Pause
      $('btn-resume').addEventListener('click', () => g.resume());
      $('btn-save').addEventListener('click', () => g.saveGame(true));
      $('btn-export').addEventListener('click', () => g.exportSave());
      $('btn-pause-settings').addEventListener('click', () => { this.game.audio.play('click'); this.openSettings('pause'); });
      $('btn-pause-help').addEventListener('click', () => { this.game.audio.play('click'); this.openHelp('pause'); });
      $('btn-quit-title').addEventListener('click', () => g.quitToTitle());

      // Death
      $('btn-respawn').addEventListener('click', () => g.respawnPlayer());
      $('btn-death-title').addEventListener('click', () => g.quitToTitle());

      // Inventory
      $('inv-close').addEventListener('click', () => g.closeStation());
      $('recipe-tabs').addEventListener('click', (e) => {
        const b = e.target.closest('.tab'); if (!b) return;
        this.recipeCategory = b.dataset.cat; this.game.audio.play('select', { vol: 0.5 });
        this.renderTabs(); this.renderRecipeList();
      });
      $('recipe-list').addEventListener('click', (e) => {
        const c = e.target.closest('.recipe-card'); if (!c) return;
        this.selectedRecipeId = c.dataset.recipe; this.game.audio.play('select', { vol: 0.45 });
        this.renderRecipeList(); this.renderDetail();
      });
      $('recipe-detail').addEventListener('click', (e) => {
        if (e.target.closest('.craft-btn')) g.craftSelected(!!e.shiftKey);
      });
      // Furnace
      $('furnace-close').addEventListener('click', () => g.closeStation());

      // Slot interaction for both modal screens
      for (const screen of [this.invScreen, this.furnaceScreen]) {
        screen.addEventListener('click', (e) => {
          const slot = e.target.closest('.slot'); if (!slot) return;
          if (slot.dataset.fslot) this.handleFurnaceSlotClick(slot.dataset.fslot, e.button, e.shiftKey);
          else if (slot.dataset.index != null) this.handleInvSlotClick(parseInt(slot.dataset.index, 10), e.button, e.shiftKey);
        });
        screen.addEventListener('contextmenu', (e) => {
          const slot = e.target.closest('.slot'); if (!slot) return;
          e.preventDefault();
          if (slot.dataset.fslot) this.handleFurnaceSlotClick(slot.dataset.fslot, 2, false);
          else if (slot.dataset.index != null) this.handleInvSlotClick(parseInt(slot.dataset.index, 10), 2, e.shiftKey);
        });
        screen.addEventListener('mousemove', (e) => this.onModalMouseMove(e));
        screen.addEventListener('mouseleave', () => { if (!this.cursor) this.hideTooltip(); });
      }

      // Settings
      $('settings-close').addEventListener('click', () => this.closeSettings());
      $('btn-settings-back').addEventListener('click', () => this.closeSettings());
      $('help-close').addEventListener('click', () => this.closeHelp());
      $('btn-help-back').addEventListener('click', () => this.closeHelp());
      // Settings inputs
      const bindRange = (id, outId, fmt, apply) => {
        const el = $(id), out = $(outId);
        el.addEventListener('input', () => {
          const val = parseFloat(el.value);
          out.textContent = fmt(val);
          apply(val);
          this.game.applySettingsFromUI();
        });
      };
      bindRange('set-sensitivity', 'out-sensitivity', v => v.toFixed(2) + '×', v => { this.game.settings.sensitivity = v; });
      bindRange('set-fov', 'out-fov', v => Math.round(v) + '°', v => { this.game.settings.fov = v; });
      bindRange('set-render', 'out-render', v => Math.round(v) + ' chunks', v => { this.game.settings.renderDistance = v; });
      bindRange('set-volume', 'out-volume', v => Math.round(v) + '%', v => { this.game.settings.volume = v; });
      const bindToggle = (id, apply) => { $(id).addEventListener('change', () => { apply($(id).checked); this.game.applySettingsFromUI(); }); };
      bindToggle('set-shadows', v => { this.game.settings.shadows = v; });
      bindToggle('set-headbob', v => { this.game.settings.headBob = v; });
      bindToggle('set-music', v => { this.game.settings.music = v; });

      // capture overlay
      this.captureOverlay.addEventListener('click', () => { this.game.audio.init(); this.game.requestPointerLock(); });

      // hotbar click (when pointer is free)
      this.hotbarEl.addEventListener('click', (e) => {
        const slot = e.target.closest('.slot'); if (!slot) return;
        if (this.game.state === 'playing') { this.game.player.setSelected(parseInt(slot.dataset.slot, 10)); }
      });
      document.addEventListener('mousemove', (e) => {
        if (this.cursor) { this.cursorEl.style.left = e.clientX + 'px'; this.cursorEl.style.top = e.clientY + 'px'; }
      });
    }

    initSettingControls() { /* populated by syncSettings when opened */ }

    syncSettings() {
      const s = this.game.settings;
      $('set-sensitivity').value = s.sensitivity; $('out-sensitivity').textContent = Number(s.sensitivity).toFixed(2) + '×';
      $('set-fov').value = s.fov; $('out-fov').textContent = Math.round(s.fov) + '°';
      $('set-render').value = s.renderDistance; $('out-render').textContent = Math.round(s.renderDistance) + ' chunks';
      $('set-volume').value = s.volume; $('out-volume').textContent = Math.round(s.volume) + '%';
      $('set-shadows').checked = !!s.shadows; $('set-headbob').checked = s.headBob !== false; $('set-music').checked = s.music !== false;
    }

    // ---------------- loading & title ----------------
    showLoading(seedLabel, tip, status) {
      this.titleScreen.classList.add('hidden');
      this.hud.classList.add('hidden');
      [this.pauseScreen, this.invScreen, this.furnaceScreen, this.deathScreen, this.settingsScreen, this.helpScreen, this.captureOverlay].forEach(el => el.classList.add('hidden'));
      this.loadingScreen.classList.remove('hidden');
      $('loading-fill').style.width = '0%';
      $('loading-percent').textContent = '0%';
      $('loading-status').textContent = status || 'Shaping the world…';
      $('loading-seed').textContent = seedLabel ? 'Seed · ' + seedLabel : '';
      if (tip) { this.loadingTip = tip; $('loading-tip-text').textContent = tip; }
      else { $('loading-tip-text').textContent = TIPS[Math.floor(Math.random() * TIPS.length)]; }
    }

    setLoading(progress, status) {
      const p = Math.round(clamp(progress, 0, 1) * 100);
      $('loading-fill').style.width = p + '%';
      $('loading-percent').textContent = p + '%';
      if (status) $('loading-status').textContent = status;
    }

    hideLoading() { this.loadingScreen.classList.add('hidden'); }

    showTitle(meta, seedLabel) {
      this.loadingScreen.classList.add('hidden');
      this.hud.classList.add('hidden');
      this.titleScreen.classList.remove('hidden');
      $('new-world-panel').classList.add('hidden');
      $('title-seed-label').textContent = seedLabel || '';
      const cont = $('btn-continue'), newBtn = $('btn-new-world');
      if (meta) {
        cont.classList.remove('hidden');
        newBtn.classList.remove('primary');
        $('continue-meta').textContent = `Day ${meta.day || 1} · ${formatAgo(meta.savedAt)}${meta.seedLabel ? ' · ' + meta.seedLabel : ''}`;
      } else {
        cont.classList.add('hidden');
        newBtn.classList.add('primary');
      }
    }

    hideTitle() { this.titleScreen.classList.add('hidden'); }
    showHUD(show) { this.hud.classList.toggle('hidden', !show); }
    showCaptureOverlay(show) { this.captureOverlay.classList.toggle('hidden', !show); }

    // ---------------- pause / death ----------------
    showPause(info) {
      $('pause-info').innerHTML = info.map(it => `<div class="pi-item"><span>${escapeHtml(it[0])}</span><b>${escapeHtml(String(it[1]))}</b></div>`).join('');
      this.pauseScreen.classList.remove('hidden');
      this.captureOverlay.classList.add('hidden');
    }
    hidePause() { this.pauseScreen.classList.add('hidden'); }

    showDeath(cause, stats) {
      $('death-cause').textContent = cause;
      $('death-stats').innerHTML = stats.map(it => `<div class="ds"><span>${escapeHtml(it[0])}</span><b>${escapeHtml(String(it[1]))}</b></div>`).join('');
      this.deathScreen.classList.remove('hidden');
      this.cursorEl.classList.add('hidden');
    }
    hideDeath() { this.deathScreen.classList.add('hidden'); }

    // ---------------- settings & help ----------------
    openSettings(returnTo) {
      this.settingsReturn = returnTo;
      if (returnTo === 'title') this.titleScreen.classList.add('hidden');
      if (returnTo === 'pause') this.pauseScreen.classList.add('hidden');
      this.syncSettings();
      this.settingsScreen.classList.remove('hidden');
    }
    closeSettings() {
      this.game.audio.play('close', { vol: 0.6 });
      this.settingsScreen.classList.add('hidden');
      if (this.settingsReturn === 'pause') this.pauseScreen.classList.remove('hidden');
      else this.titleScreen.classList.remove('hidden');
    }
    openHelp(returnTo) {
      this.helpReturn = returnTo;
      if (returnTo === 'title') this.titleScreen.classList.add('hidden');
      if (returnTo === 'pause') this.pauseScreen.classList.add('hidden');
      this.helpScreen.classList.remove('hidden');
    }
    closeHelp() {
      this.game.audio.play('close', { vol: 0.6 });
      this.helpScreen.classList.add('hidden');
      if (this.helpReturn === 'pause') this.pauseScreen.classList.remove('hidden');
      else this.titleScreen.classList.remove('hidden');
    }
    handleBack() {
      if (!this.settingsScreen.classList.contains('hidden')) { this.closeSettings(); return true; }
      if (!this.helpScreen.classList.contains('hidden')) { this.closeHelp(); return true; }
      if (this.game.state === 'title' && !$('new-world-panel').classList.contains('hidden')) {
        $('new-world-panel').classList.add('hidden'); return true;
      }
      return false;
    }

    // ---------------- toasts / item name / saved ----------------
    toast(html, opts) {
      opts = opts || {};
      const div = document.createElement('div');
      div.className = 'toast' + (opts.type ? ' ' + opts.type : '');
      let iconHtml;
      if (opts.icon && ITEMS[opts.icon]) iconHtml = `<img src="${VH.Textures.icon(opts.icon)}" alt="">`;
      else iconHtml = `<span class="t-icon">${opts.symbol || '✦'}</span>`;
      div.innerHTML = iconHtml + `<span>${html}</span>`;
      this.toastsEl.appendChild(div);
      while (this.toastsEl.children.length > 5) this.toastsEl.removeChild(this.toastsEl.firstChild);
      setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 3150);
    }

    showItemName(text) {
      this.itemNameEl.textContent = text;
      this.itemNameEl.classList.add('show');
      clearTimeout(this._itemNameTimer);
      this._itemNameTimer = setTimeout(() => this.itemNameEl.classList.remove('show'), 1500);
    }

    showSaved(text) {
      this.saveIndicator.textContent = text || 'Saved';
      this.saveIndicator.classList.add('show');
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => this.saveIndicator.classList.remove('show'), 2400);
    }

    // ---------------- HUD ----------------
    updateHotbar() {
      const p = this.game.player; if (!p) return;
      let html = '';
      for (let i = 0; i < 9; i++) {
        const stack = p.inventory[i];
        html += `<div class="slot hud-slot${i === p.selected ? ' selected' : ''}" data-slot="${i}"><span class="slot-key">${i + 1}</span>${this.stackInner(stack)}</div>`;
      }
      this.hotbarEl.innerHTML = html;
    }

    stackInner(stack) {
      if (!stack) return '';
      const it = ITEMS[stack.id]; if (!it) return '';
      let h = `<img class="slot-icon" src="${VH.Textures.icon(stack.id)}" alt="" draggable="false">`;
      if (it.tool) {
        const maxDur = it.tool.maxDur, dur = stack.dur == null ? maxDur : stack.dur;
        const pct = clamp(dur / maxDur, 0, 1) * 100;
        h += `<span class="slot-dur${pct < 26 ? ' low' : ''}"><i style="width:${pct.toFixed(1)}%"></i></span>`;
      }
      if (stack.count > 1) h += `<span class="slot-count">${stack.count}</span>`;
      return h;
    }

    updateBars(force) {
      const p = this.game.player; if (!p) return;
      const maxH = p.maxHealth, hearts = clamp(Math.round(maxH / 2), 1, 20);
      // hearts (always 10)
      const hp = Math.max(0, Math.round(p.health * 2) / 2);
      let heartsHtml = '';
      for (let i = 0; i < 10; i++) {
        let state = 'empty';
        if (hp >= (i + 1) * 2) state = 'full';
        else if (hp >= i * 2 + 1) state = 'half';
        const src = state === 'full' ? this.barIcons.heartFull : state === 'half' ? this.barIcons.heartHalf : this.barIcons.heartEmpty;
        heartsHtml += `<img src="${src}" class="${state}" alt="" draggable="false">`;
      }
      const hkey = hp + '|' + this.game.stats.damageTakenRounded;
      if (this._barsCache.hpKey !== hkey || force) {
        this._barsCache.hpKey = hkey; this.heartsEl.innerHTML = heartsHtml;
      }
      // hunger
      const hunger = clamp(Math.round(p.hunger), 0, 20);
      let hungerHtml = '';
      for (let i = 0; i < 10; i++) {
        let state = 'empty';
        if (hunger >= (i + 1) * 2) state = 'full';
        else if (hunger >= i * 2 + 1) state = 'half';
        const src = state === 'full' ? this.barIcons.hungerFull : state === 'half' ? this.barIcons.hungerHalf : this.barIcons.hungerEmpty;
        hungerHtml += `<img src="${src}" class="${state} drum" alt="" draggable="false">`;
      }
      if (this._barsCache.hungerKey !== hunger || force) {
        this._barsCache.hungerKey = hunger; this.hungerEl.innerHTML = hungerHtml;
      }
      // bubbles
      const showBubbles = p.air < p.maxAir - 0.08;
      const bubbleCount = showBubbles ? Math.max(0, Math.ceil((p.air / p.maxAir) * 10)) : -1;
      if (this._barsCache.bubbles !== bubbleCount || force) {
        this._barsCache.bubbles = bubbleCount;
        if (bubbleCount < 0) this.bubblesEl.classList.add('hidden');
        else {
          this.bubblesEl.classList.remove('hidden');
          let bh = '';
          for (let i = 0; i < 10; i++) bh += `<img src="${i < bubbleCount ? this.barIcons.bubbleFull : this.barIcons.bubbleEmpty}" alt="" draggable="false">`;
          this.bubblesEl.innerHTML = bh;
        }
      }
    }

    flashHurt(strength) {
      this.hurtOverlay = Math.max(this.hurtOverlay || 0, strength == null ? 0.8 : strength);
      this.heartsEl.classList.remove('shake');
      void this.heartsEl.offsetWidth;
      this.heartsEl.classList.add('shake');
      clearTimeout(this._heartTimer);
      this._heartTimer = setTimeout(() => this.heartsEl.classList.remove('shake'), 400);
    }

    pulseRegen() {
      this.heartsEl.classList.remove('regen');
      void this.heartsEl.offsetWidth;
      this.heartsEl.classList.add('regen');
      clearTimeout(this._regenTimer);
      this._regenTimer = setTimeout(() => this.heartsEl.classList.remove('regen'), 650);
    }

    updateGuide(obj) {
      const key = JSON.stringify(obj);
      if (key === this._objectiveCache) return;
      this._objectiveCache = key;
      const dotsEl = $('guide-dots');
      let dots = '', cur = -1;
      for (let i = 0; i < GUIDE_TASKS.length; i++) {
        const done = !!obj[GUIDE_TASKS[i].key];
        if (!done && cur < 0) cur = i;
        dots += `<span class="gdot${done ? ' done' : (i === cur ? ' active' : '')}"></span>`;
      }
      dotsEl.innerHTML = dots;
      const card = $('guide-card');
      if (cur < 0) {
        card.classList.add('complete');
        $('guide-task').textContent = "You've found your footing";
        $('guide-sub').textContent = 'The world is yours — build boldly, explore far, and thrive.';
      } else {
        card.classList.remove('complete');
        $('guide-task').textContent = GUIDE_TASKS[cur].title;
        $('guide-sub').textContent = GUIDE_TASKS[cur].sub;
      }
    }

    updateCompass(yaw) {
      let heading = ((-yaw * 180 / Math.PI) % 360 + 360) % 360;
      heading = Math.round(heading * 5) / 5;
      if (this._compassHeading === heading) return;
      this._compassHeading = heading;
      for (const tick of this.compassTicks) {
        let delta = ((tick.angle - heading + 540) % 360) - 180;
        if (Math.abs(delta) <= 68) {
          const px = delta * 2.35;
          tick.el.style.display = 'flex';
          tick.el.style.transform = `translateX(calc(-50% + ${px.toFixed(1)}px))`;
          tick.el.style.opacity = String(clamp(1 - Math.abs(delta) / 72, 0.05, 1).toFixed(2));
        } else {
          tick.el.style.display = 'none';
        }
      }
    }

    updateStatus() {
      const g = this.game, p = g.player, sky = g.sky, weather = g.weather;
      const info = g.skyInfo || {};
      const wx = p.pos.x, wz = p.pos.z;
      const cInfo = g.world.getColumnInfo(Math.floor(wx), Math.floor(wz));
      const biome = cInfo.biomeName;
      const coords = `X ${Math.floor(wx)} · Y ${Math.floor(p.pos.y)} · Z ${Math.floor(wz)}`;
      let wLabel = weather.label || 'Clear';
      if (weather.rain > 0.05 && weather.snow) wLabel = 'Snowfall';
      else if (weather.state === 'clear') wLabel = info.isNight ? 'Clear night' : 'Clear skies';
      else if (weather.state === 'partly') wLabel = 'Partly cloudy';
      else if (weather.state === 'overcast') wLabel = 'Overcast';
      else if (weather.state === 'rain') wLabel = 'Rain showers';
      else if (weather.state === 'storm') wLabel = 'Thunderstorm';
      let iconKey = 'sun';
      if (weather.state === 'storm') iconKey = 'storm';
      else if (weather.rain > 0.16) iconKey = weather.snow ? 'snow' : 'rain';
      else if (weather.state === 'overcast') iconKey = 'cloud';
      else if (weather.state === 'partly') iconKey = info.isNight ? 'moon' : 'partly';
      else iconKey = info.isNight ? 'moon' : 'sun';
      const key = `${biome}|${coords}|${info.dayLabel}|${sky.getTimeString()}|${wLabel}|${iconKey}`;
      if (key === this._statusCache) return;
      this._statusCache = key;
      $('biome-name').textContent = biome;
      $('coords').textContent = coords;
      $('time-main').textContent = `Day ${sky.day} · ${sky.getTimeString()}`;
      $('weather-label').textContent = wLabel;
      const wi = $('weather-icon');
      if (wi.dataset.icon !== iconKey) { wi.dataset.icon = iconKey; wi.innerHTML = WEATHER_ICONS[iconKey] || WEATHER_ICONS.sun; }
    }

    updateTargetAndCrosshair() {
      const p = this.game.player;
      const lt = p.lookTarget || {};
      let html = '', cls = '', showLabel = false;
      if (lt.targetMob) {
        const m = lt.targetMob.mob;
        const pct = clamp(m.health / m.maxHealth, 0, 1) * 100;
        html = `<span class="tar-dot" style="background:#${(m.def.poofColor || 0x888888).toString(16).padStart(6, '0')}"></span><b>${escapeHtml(m.def.name)}</b><span class="tar-hp"><span class="tar-bar"><i style="width:${pct.toFixed(0)}%"></i></span>${Math.ceil(m.health)}</span>`;
        cls = 'attack'; showLabel = true;
      } else if (lt.targetBlock) {
        const tb = lt.targetBlock;
        const b = BLOCKS[tb.id];
        const iconKey = ITEMS[b.key] ? b.key : null;
        const stack = p.inventory[p.selected];
        const toolId = stack ? stack.id : null;
        let sub = '';
        if (b.interact) sub = 'Right-click to use';
        else if (b.unbreakable) sub = 'Unbreakable';
        else if (b.minTier && !VH.canHarvest(b, toolId)) sub = 'Needs ' + VH.harvestHint(b);
        html = `${iconKey ? `<img src="${VH.Textures.icon(iconKey)}" alt="">` : ''}<span>${escapeHtml(b.name)}</span>${sub ? `<span class="tar-sub">${escapeHtml(sub)}</span>` : ''}`;
        cls = b.interact ? 'interact' : '';
        showLabel = true;
      }
      if (showLabel) {
        if (html !== this._targetCache) { this._targetCache = html; this.targetLabel.innerHTML = html; }
        this.targetLabel.classList.remove('hidden');
      } else {
        this._targetCache = '';
        this.targetLabel.classList.add('hidden');
      }
      let chCls = '';
      if (cls === 'attack') chCls = 'attack';
      else if (lt.targetBlock && BLOCKS[lt.targetBlock.id].interact) chCls = 'interact';
      const mining = p.miningProgress > 0.02 && p.miningTarget && lt.targetBlock;
      if (mining) chCls += ' mining';
      if (this.crosshair.className !== chCls) this.crosshair.className = chCls.trim();
      if (mining) this.mineProgress.style.setProperty('--p', clamp(p.miningProgress, 0, 1).toFixed(3));
    }

    updateHUD(dt) {
      const g = this.game, p = g.player; if (!p) return;
      this.hurtOverlay = Math.max(0, (this.hurtOverlay || 0) - dt * 2.3);
      const hurtOpacity = Math.round(Math.min(0.95, this.hurtOverlay) * 100) / 100;
      if (hurtOpacity !== this._overlayState.hurt) {
        this._overlayState.hurt = hurtOpacity;
        this.hurtVignette.style.opacity = hurtOpacity;
      }
      let lowOpacity = 0;
      if (p.health <= 6 && !p.dead) lowOpacity = Math.round((0.32 + 0.16 * Math.sin(performance.now() / 280)) * (1 - p.health / 8) * 100) / 100;
      if (lowOpacity !== this._overlayState.low) {
        this._overlayState.low = lowOpacity;
        this.lowHealthVignette.style.opacity = Math.max(0, lowOpacity);
      }
      const uw = !!p.headInWater;
      if (uw !== this._overlayState.uw) {
        this._overlayState.uw = uw;
        this.underwaterOverlay.classList.toggle('active', uw);
      }
      this.updateBars(false);
      this.updateCompass(p.yaw);
      this.updateTargetAndCrosshair();
      this._hudTick = (this._hudTick || 0) + dt;
      if (this._hudTick > 0.12) { this._hudTick = 0; this.updateStatus(); }
      if (g.objectives) this.updateGuide(g.objectives);
    }

    // ---------------- slot helpers ----------------
    getStackByRef(ref) {
      const g = this.game;
      if (ref.kind === 'inv') return g.player.inventory[ref.index] || null;
      if (this.activeFurnace) {
        if (ref.key === 'input') return this.activeFurnace.input || null;
        if (ref.key === 'fuel') return this.activeFurnace.fuel || null;
        if (ref.key === 'output') return this.activeFurnace.output || null;
      }
      return null;
    }
    setStackByRef(ref, stack) {
      const g = this.game;
      if (ref.kind === 'inv') g.player.inventory[ref.index] = stack || null;
      else if (this.activeFurnace) {
        if (ref.key === 'input') this.activeFurnace.input = stack || null;
        else if (ref.key === 'fuel') this.activeFurnace.fuel = stack || null;
        else if (ref.key === 'output') this.activeFurnace.output = stack || null;
      }
    }

    canAcceptFurnaceSlot(key, stack) {
      if (!stack) return false;
      if (key === 'input') return !!VH.SMELTING[stack.id];
      if (key === 'fuel') return VH.getFuelTime(stack.id) > 0;
      return false;
    }

    setCursor(stack) {
      this.cursor = stack || null;
      if (!this.cursor) { this.cursorEl.classList.add('hidden'); this.cursorEl.innerHTML = ''; }
      else {
        const it = ITEMS[this.cursor.id];
        this.cursorEl.innerHTML = `<img src="${VH.Textures.icon(this.cursor.id)}" alt="">` + (this.cursor.count > 1 ? `<span class="cursor-count">${this.cursor.count}</span>` : '');
        this.cursorEl.classList.remove('hidden');
      }
      this.hideTooltip();
    }

    returnCursorToInventory() {
      if (!this.cursor) return;
      const p = this.game.player;
      const c = this.cursor;
      this.setCursor(null);
      if (!c || !ITEMS[c.id]) return;
      const left = c.count - p.addItem(c.id, c.count, c.dur, true);
      if (left > 0) {
        // find any slot with space; shouldn't normally happen
        let placed = false;
        for (let i = 0; i < 36 && !placed; i++) {
          const s = p.inventory[i];
          if (!s) { p.inventory[i] = p.makeStack(c.id, left, c.dur); placed = true; }
        }
        if (!placed) this.toast(`No room for ${ITEMS[c.id].name} — it was left behind.`, { type: 'warn' });
      }
      p.notifyInv();
    }

    // ---------------- inventory screen ----------------
    openInventory(station, pos) {
      this.station = station === 'table' ? 'table' : 'inventory';
      this.stationPos = pos || null;
      this.setCursor(null);
      this.hideTooltip();
      this.invScreen.classList.remove('hidden');
      if (!VH.RECIPES.some(r => r.id === this.selectedRecipeId)) this.selectedRecipeId = 'planks';
      $('inv-title').textContent = this.station === 'table' ? 'Crafting Table' : 'Inventory';
      $('inv-kicker').textContent = this.station === 'table' ? 'WORKBENCH & STORAGE' : 'CARRY & CRAFT';
      const badge = $('inv-station');
      badge.classList.toggle('table', this.station === 'table');
      $('inv-station-text').textContent = this.station === 'table' ? 'Crafting Table · 3×3' : 'Field Crafting · 2×2';
      this.renderInventory();
    }

    renderInventory() {
      const p = this.game.player;
      const filtered = VH.RECIPES.filter(r => this.recipeCategory === 'All' || r.category === this.recipeCategory);
      const readyCount = VH.RECIPES.filter(r => VH.canCraft(r, p.inventory, this.station)).length;
      $('recipe-count').textContent = `${filtered.length} shown · ${readyCount} ready`;
      const prevScroll = $('recipe-list').scrollTop;
      this.renderRecipeListInner(filtered);
      $('recipe-list').scrollTop = prevScroll;
      this.renderDetail();
      // backpack slots (9..35)
      let gh = '';
      for (let i = 9; i < 36; i++) gh += `<div class="slot" data-index="${i}">${this.stackInner(p.inventory[i])}</div>`;
      $('inventory-grid').innerHTML = gh;
      let hh = '';
      for (let i = 0; i < 9; i++) hh += `<div class="slot${i === p.selected ? ' inv-selected' : ''}" data-index="${i}">${this.stackInner(p.inventory[i])}</div>`;
      $('inventory-hotbar').innerHTML = hh;
      let used = 0, total = 0;
      for (const s of p.inventory) if (s) { used++; total += s.count; }
      $('inv-foot').innerHTML = `<span>${used}/36 slots used</span><span>${total} items carried</span>`;
      $('inventory-hotbar').dataset.selected = p.selected;
    }

    renderRecipeList() {
      const filtered = VH.RECIPES.filter(r => this.recipeCategory === 'All' || r.category === this.recipeCategory);
      const p = this.game.player;
      const readyCount = VH.RECIPES.filter(r => VH.canCraft(r, p.inventory, this.station)).length;
      const countEl = $('recipe-count'); if (countEl) countEl.textContent = `${filtered.length} shown · ${readyCount} ready`;
      const list = $('recipe-list'); const prev = list ? list.scrollTop : 0;
      this.renderRecipeListInner(filtered);
      if (list) list.scrollTop = prev;
    }

    renderRecipeListInner(filtered) {
      const inv = this.game.player.inventory, station = this.station;
      let h = '';
      for (const r of filtered) {
        const can = VH.canCraft(r, inv, station);
        const locked = r.station === 'table' && station !== 'table';
        const res = ITEMS[r.result.id];
        const summary = r.requirements.map(q => `${q.count}× ${q.label.split(' ').slice(-1)[0]}`).join(' · ');
        h += `<button class="recipe-card${r.id === this.selectedRecipeId ? ' selected' : ''}${locked ? ' locked' : ''}${can ? ' craftable' : ''}${r.station === 'table' ? ' table-recipe' : ''}" data-recipe="${r.id}">
          <span class="rc-icon"><img src="${VH.Textures.icon(r.result.id)}" alt=""></span>
          <span class="rc-info"><b>${escapeHtml(res.name)}${r.result.count > 1 ? ' ×' + r.result.count : ''}</b><small>${escapeHtml(summary)}</small></span>
          <span class="rc-state"></span>
        </button>`;
      }
      $('recipe-list').innerHTML = h || '<div style="padding:14px;color:#84958b;font-size:12px">No recipes in this category.</div>';
    }

    renderDetail() {
      const p = this.game.player, inv = p.inventory, station = this.station;
      let recipe = VH.RECIPES.find(r => r.id === this.selectedRecipeId);
      if (!recipe) { recipe = VH.RECIPES[0]; this.selectedRecipeId = recipe.id; }
      const resItem = ITEMS[recipe.result.id];
      const size = (recipe.width > 2 || recipe.height > 2) ? 3 : 2;
      const grid = Array.from({ length: size * size }, () => null);
      const offX = Math.floor((size - Math.min(size, recipe.width)) / 2);
      const offY = Math.floor((size - Math.min(size, recipe.height)) / 2);
      for (let ry = 0; ry < recipe.height && ry < size; ry++) {
        for (let rx = 0; rx < recipe.layout[ry].length && rx < size; rx++) {
          grid[(ry + offY) * size + (rx + offX)] = recipe.layout[ry][rx];
        }
      }
      // requirement availability
      const reqHave = recipe.requirements.map(req => {
        let have = 0; for (const s of inv) if (s && req.ids.includes(s.id)) have += s.count;
        return have;
      });
      let cells = '';
      grid.forEach((cell) => {
        if (!cell) { cells += '<div class="craft-cell empty"></div>'; return; }
        const reqIdx = recipe.requirements.findIndex(q => (cell.any && q.ids === cell.any) || (!cell.any && q.ids.length === 1 && q.ids[0] === cell.id));
        // find by ids content because cell objects may be clones
        let idx = reqIdx;
        if (idx < 0) idx = recipe.requirements.findIndex(q => cell.any ? q.ids.join(',') === cell.any.join(',') : (q.ids.length === 1 && q.ids[0] === cell.id));
        const have = idx >= 0 ? reqHave[idx] : 1, need = idx >= 0 ? recipe.requirements[idx].count : 1;
        const missing = have < need;
        const iconId = VH.ingredientIcon(cell);
        cells += `<div class="craft-cell${missing ? ' missing' : ''}" title="${escapeHtml(cell.any ? cell.label : ITEMS[cell.id].name)}${missing ? ' (missing)' : ''}"><img src="${VH.Textures.icon(iconId)}" alt=""></div>`;
      });
      const locked = recipe.station === 'table' && station !== 'table';
      const can = VH.canCraft(recipe, inv, station);
      const room = p.canAdd(recipe.result.id, recipe.result.count);
      let chips = '';
      recipe.requirements.forEach((req, i) => {
        const ok = reqHave[i] >= req.count;
        chips += `<span class="req-chip${ok ? ' ok' : ' missing'}"><img src="${VH.Textures.icon(req.icon || req.ids[0])}" alt="">${req.count}× ${escapeHtml(req.label)} <b>${Math.min(reqHave[i], 99)}/${req.count}</b></span>`;
      });
      let btnLabel, disabled = false, hint = 'Shift-click to craft as many as possible';
      if (locked) { disabled = true; btnLabel = 'Requires a Crafting Table'; hint = 'Place a crafting table, then right-click it'; }
      else if (can && !room) { disabled = true; btnLabel = 'Backpack is full'; hint = 'Free up a slot or two'; }
      else if (can) { btnLabel = `Craft ${escapeHtml(resItem.name)}${recipe.result.count > 1 ? ' ×' + recipe.result.count : ''}`; }
      else { disabled = true; const why = VH.craftReason(recipe, inv, station); btnLabel = why || 'Missing ingredients'; hint = 'Gather the highlighted ingredients first'; }
      const desc = itemDesc(resItem, null);
      const stationBadge = recipe.station === 'table'
        ? `<span class="detail-lock">3×3 TABLE</span>`
        : `<span class="detail-cat">ANYWHERE</span>`;
      $('recipe-detail').innerHTML = `
        <div class="detail-head">
          <div><div class="kicker" style="margin-bottom:1px">${escapeHtml(recipe.category)} recipe</div><h3>${escapeHtml(resItem.name)}${recipe.result.count > 1 ? ` <span style="color:var(--gold);font-size:13px">×${recipe.result.count}</span>` : ''}</h3></div>
          <div>${stationBadge}</div>
        </div>
        <div class="craft-area">
          <div class="craft-grid" style="grid-template-columns:repeat(${size}, 1fr)">${cells}</div>
          <div class="craft-arrow">→</div>
          <div class="craft-result"><img src="${VH.Textures.icon(recipe.result.id)}" alt="">${recipe.result.count > 1 ? `<span class="slot-count">${recipe.result.count}</span>` : ''}</div>
        </div>
        <div class="detail-req">${chips}</div>
        <p class="detail-desc">${escapeHtml(desc)}</p>
        <button class="craft-btn" ${disabled ? 'disabled' : ''}>${disabled ? '⛔ ' : '⚒ '}${btnLabel}</button>
        <div class="craft-hint">${escapeHtml(hint)}</div>`;
    }

    // ---------------- inventory slot interaction ----------------
    onInvSelect(index) {
      // unused
    }

    handleInvSlotClick(index, button, shift) {
      if (this.cursor && !shift) {
        // placing into ordinary inventory is always allowed
      }
      if (shift) {
        if (this.cursor) return;
        const stack = this.game.player.inventory[index];
        if (!stack) return;
        if (this.game.state === 'furnace' && this.activeFurnace) this.quickMoveToFurnace(index);
        else this.quickMoveInv(index);
        this.game.audio.play('select', { vol: 0.45 });
        this.afterSlotChange();
        return;
      }
      const ref = { kind: 'inv', index };
      this._transferSlot(ref, button);
      this.afterSlotChange();
    }

    handleFurnaceSlotClick(key, button, shift) {
      if (!this.activeFurnace) return;
      const ref = { kind: 'furnace', key };
      if (shift) {
        if (this.cursor) return;
        const stack = this.getStackByRef(ref);
        if (!stack) return;
        if (key === 'output') {
          // take all into backpack
          const left = stack.count - this.game.player.addItem(stack.id, stack.count, stack.dur, true);
          if (left <= 0) this.setStackByRef(ref, null); else stack.count = left;
          this.game.audio.play('pickup', { vol: 0.6 });
        } else {
          const left = stack.count - this.game.player.addItem(stack.id, stack.count, stack.dur, true);
          if (left <= 0) this.setStackByRef(ref, null); else stack.count = left;
          this.game.audio.play('pickup', { vol: 0.6 });
        }
        this.afterSlotChange();
        return;
      }
      this._transferSlot(ref, button);
      this.afterSlotChange();
    }

    // Generic cursor <-> slot transfer (left=0, right=2)
    _transferSlot(ref, button) {
      const p = this.game.player;
      const isFurnaceSlot = ref.kind === 'furnace';
      const isOutput = isFurnaceSlot && ref.key === 'output';
      const stack = this.getStackByRef(ref);
      const cursor = this.cursor;

      if (isOutput) {
        // output can only be taken
        if (!stack) return;
        if (!cursor) {
          if (button === 2) {
            // take half? keep simple: take all
          }
          this.setStackByRef(ref, null);
          this.setCursor(stack);
          this.game.audio.play('pickup', { vol: 0.55 });
        } else if (cursor.id === stack.id) {
          const max = VH.getMaxStack(cursor.id);
          const add = Math.min(stack.count, max - cursor.count);
          if (add > 0) {
            cursor.count += add; stack.count -= add;
            if (stack.count <= 0) this.setStackByRef(ref, null);
            this._refreshCursorDom();
          }
        }
        return;
      }

      if (button === 2) {
        // right click
        if (!cursor) {
          if (!stack) return;
          if (stack.count > 1) {
            const take = Math.ceil(stack.count / 2);
            const picked = p.makeStack(stack.id, take, stack.dur);
            stack.count -= take;
            this.setCursor(picked);
          } else {
            this.setStackByRef(ref, null);
            this.setCursor(stack);
          }
          this.game.audio.play('select', { vol: 0.45 });
        } else {
          // place one
          if (isFurnaceSlot && !this.canAcceptFurnaceSlot(ref.key, cursor)) {
            this.toast(ref.key === 'input' ? "That can't be smelted." : "That won't burn as fuel.", { type: 'info' });
            this.game.audio.play('craftFail', { vol: 0.5 });
            return;
          }
          if (!stack) {
            const one = p.makeStack(cursor.id, 1, cursor.dur);
            this.setStackByRef(ref, one);
            cursor.count--;
            if (cursor.count <= 0) this.setCursor(null); else this._refreshCursorDom();
            this.game.audio.play('place', { material: 'wool', vol: 0.35 });
          } else if (stack.id === cursor.id && !ITEMS[stack.id].tool && stack.count < VH.getMaxStack(stack.id)) {
            stack.count++; cursor.count--;
            if (cursor.count <= 0) this.setCursor(null); else this._refreshCursorDom();
            this.game.audio.play('place', { material: 'wool', vol: 0.35 });
          }
        }
        return;
      }

      // left click
      if (!cursor) {
        if (!stack) return;
        this.setStackByRef(ref, null);
        this.setCursor(stack);
        this.game.audio.play('select', { vol: 0.45 });
        return;
      }
      // cursor holds something
      if (isFurnaceSlot && !this.canAcceptFurnaceSlot(ref.key, cursor)) {
        this.toast(ref.key === 'input' ? "That can't be smelted." : "That won't burn as fuel.", { type: 'info' });
        this.game.audio.play('craftFail', { vol: 0.5 });
        return;
      }
      if (!stack) {
        this.setStackByRef(ref, cursor);
        this.setCursor(null);
        this.game.audio.play('place', { material: 'wool', vol: 0.35 });
      } else if (stack.id === cursor.id && !ITEMS[stack.id].tool) {
        const max = VH.getMaxStack(stack.id);
        const add = Math.min(cursor.count, max - stack.count);
        if (add > 0) {
          stack.count += add; cursor.count -= add;
          if (cursor.count <= 0) this.setCursor(null); else this._refreshCursorDom();
        } else {
          // swap full stack
          this.setStackByRef(ref, cursor); this.setCursor(stack);
        }
      } else if (isFurnaceSlot) {
        // don't swap arbitrary items into furnace slots via left click when incompatible; validation already handled cursor accept, but existing stack might be present -> swap only if existing is also valid? avoid confusion
        this.setStackByRef(ref, cursor); this.setCursor(stack);
      } else {
        this.setStackByRef(ref, cursor); this.setCursor(stack);
      }
    }

    _refreshCursorDom() {
      if (!this.cursor) { this.setCursor(null); return; }
      const el = $('item-cursor');
      el.innerHTML = `<img src="${VH.Textures.icon(this.cursor.id)}" alt="">` + (this.cursor.count > 1 ? `<span class="cursor-count">${this.cursor.count}</span>` : '');
    }

    afterSlotChange() {
      const p = this.game.player;
      p.notifyInv(); // triggers Game.onInventoryChanged -> rerenders active modal & hotbar
    }

    quickMoveInv(index) {
      const p = this.game.player, inv = p.inventory;
      const stack = inv[index]; if (!stack) return;
      const range = index < 9 ? [9, 36] : [0, 9];
      const max = VH.getMaxStack(stack.id);
      for (let i = range[0]; i < range[1] && stack.count > 0; i++) {
        const s = inv[i];
        if (s && s.id === stack.id && !ITEMS[stack.id].tool && s.count < max) {
          const add = Math.min(stack.count, max - s.count); s.count += add; stack.count -= add;
        }
      }
      for (let i = range[0]; i < range[1] && stack.count > 0; i++) {
        if (!inv[i]) { inv[i] = stack; inv[index] = null; return; }
      }
      if (stack.count <= 0) inv[index] = null;
    }

    quickMoveToFurnace(index) {
      const p = this.game.player, inv = p.inventory, f = this.activeFurnace;
      const stack = inv[index]; if (!stack || !f) return;
      const canInput = !!VH.SMELTING[stack.id];
      const canFuel = VH.getFuelTime(stack.id) > 0;
      let moved = 0;
      if (canInput) {
        if (!f.input) { f.input = p.makeStack(stack.id, stack.count, stack.dur); moved = stack.count; stack.count = 0; }
        else if (f.input.id === stack.id && f.input.count < 64) {
          const add = Math.min(stack.count, 64 - f.input.count); f.input.count += add; stack.count -= add; moved = add;
        }
      }
      if (moved === 0 && canFuel) {
        if (!f.fuel) { f.fuel = p.makeStack(stack.id, stack.count, stack.dur); moved = stack.count; stack.count = 0; }
        else if (f.fuel.id === stack.id && f.fuel.count < 64) {
          const add = Math.min(stack.count, 64 - f.fuel.count); f.fuel.count += add; stack.count -= add; moved = add;
        }
      }
      if (moved === 0) {
        if (!canInput && !canFuel) this.toast("That item can't be smelted or used as fuel.", { type: 'info' });
        else if (canInput) this.toast('The smelting slot is full.', { type: 'info' });
        else this.toast('The fuel slot is full.', { type: 'info' });
      } else {
        if (stack.count <= 0) inv[index] = null;
        this.game.audio.play('place', { material: 'wool', vol: 0.4 });
      }
    }

    // ---------------- tooltip ----------------
    hideTooltip() {
      const tip = $('slot-tooltip'); if (tip) tip.remove();
    }
    onModalMouseMove(e) {
      if (this.cursor) { this.hideTooltip(); return; }
      const slot = e.target.closest('.slot');
      if (!slot) { this.hideTooltip(); return; }
      let stack = null;
      if (slot.dataset.fslot && this.activeFurnace) stack = this.getStackByRef({ kind: 'furnace', key: slot.dataset.fslot });
      else if (slot.dataset.index != null) stack = this.game.player.inventory[parseInt(slot.dataset.index, 10)];
      if (!stack) { this.hideTooltip(); return; }
      let tip = $('slot-tooltip');
      const html = tooltipHTML(stack);
      if (!tip) {
        tip = document.createElement('div'); tip.id = 'slot-tooltip'; document.body.appendChild(tip);
        tip.innerHTML = html;
      } else if (tip._last !== html) { tip.innerHTML = html; }
      tip._last = html;
      const tw = tip.offsetWidth || 220, th = tip.offsetHeight || 80;
      let x = e.clientX + 16, y = e.clientY + 14;
      if (x + tw > window.innerWidth - 8) x = e.clientX - tw - 12;
      if (y + th > window.innerHeight - 8) y = e.clientY - th - 12;
      tip.style.left = Math.max(6, x) + 'px'; tip.style.top = Math.max(6, y) + 'px';
    }

    // ---------------- furnace screen ----------------
    openFurnace(furnace) {
      this.activeFurnace = furnace;
      this.setCursor(null);
      this.hideTooltip();
      this._furnaceSig = '';
      this.furnaceScreen.classList.remove('hidden');
      this.renderFurnace();
    }

    renderFurnace() {
      if (!this.activeFurnace) return;
      const p = this.game.player, f = this.activeFurnace;
      $('furnace-input').innerHTML = this.stackInner(f.input);
      $('furnace-fuel').innerHTML = this.stackInner(f.fuel);
      $('furnace-output').innerHTML = this.stackInner(f.output);
      let gh = '';
      for (let i = 9; i < 36; i++) gh += `<div class="slot" data-index="${i}">${this.stackInner(p.inventory[i])}</div>`;
      $('furnace-inventory-grid').innerHTML = gh;
      let hh = '';
      for (let i = 0; i < 9; i++) hh += `<div class="slot" data-index="${i}">${this.stackInner(p.inventory[i])}</div>`;
      $('furnace-inventory-hotbar').innerHTML = hh;
      this._furnaceSig = this._furnaceSignature();
      this.updateFurnaceDynamic();
    }

    _furnaceSignature() {
      const f = this.activeFurnace; if (!f) return '';
      const st = s => s ? `${s.id}:${s.count}:${s.dur || ''}` : '-';
      const inv = this.game.player.inventory.map(st).join(',');
      return `${st(f.input)}|${st(f.fuel)}|${st(f.output)}|${inv}|${this.game.player.selected}`;
    }

    updateFurnaceDynamic() {
      const f = this.activeFurnace; if (!f) return;
      const flame = $('furnace-flame');
      const burning = f.burn > 0;
      flame.classList.toggle('lit', burning);
      const fuelPct = f.burnMax > 0 ? clamp(f.burn / f.burnMax, 0, 1) * 100 : 0;
      $('furnace-fuel-fill').style.width = fuelPct.toFixed(1) + '%';
      const cookPct = clamp(f.cook / VH.SMELT_TIME, 0, 1) * 100;
      $('furnace-arrow-fill').style.width = cookPct.toFixed(1) + '%';
      const timer = $('furnace-timer');
      const outId = f.input ? VH.SMELTING[f.input.id] : null;
      let msg;
      if (!f.input) {
        if (f.fuel && !burning && f.burn <= 0 && f.output) msg = 'Take the result — add something new to smelt.';
        else msg = 'Add something to smelt and fuel to burn.';
      } else {
        const outFull = f.output && (f.output.id !== outId || f.output.count >= VH.getMaxStack(outId));
        if (outFull) msg = 'Output is full — take it out to continue.';
        else if (!burning) { const ft = f.fuel ? VH.getFuelTime(f.fuel.id) : 0; msg = ft > 0 ? `Ready to light — ${ft}s of fuel waiting.` : 'Add fuel to light the furnace.'; }
        else msg = `Smelting ${ITEMS[outId].name}… ${Math.round(cookPct)}%`;
      }
      if (timer.textContent !== msg) timer.textContent = msg;
    }

    tickFurnaceUI(dt) {
      if (this.game.state !== 'furnace' || !this.activeFurnace) return;
      this._furnaceTick += dt;
      // signature check 5x/sec
      if (this._furnaceTick > 0.12) {
        this._furnaceTick = 0;
        const sig = this._furnaceSignature();
        if (sig !== this._furnaceSig) this.renderFurnace();
      }
      this.updateFurnaceDynamic();
    }

    // ---------------- station open/close helpers ----------------
    hideStationScreens() {
      this.returnCursorToInventory();
      this.invScreen.classList.add('hidden');
      this.furnaceScreen.classList.add('hidden');
      this.cursorEl.classList.add('hidden');
      this.hideTooltip();
      this.activeFurnace = null;
      this.stationPos = null;
    }

    // called by Game when crafting succeeded / inventory changed
    refreshOpenInventory() {
      if (this.game.state === 'inventory') this.renderInventory();
      else if (this.game.state === 'furnace') this.renderFurnace();
    }
  }

  VH.UI = UI;
})();
