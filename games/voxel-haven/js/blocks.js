/* Voxel Haven — block & item registry, crafting and smelting data */
(function () {
  'use strict';
  const VH = window.VH = window.VH || {};

  const B = {
    AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLESTONE: 4, SAND: 5, SANDSTONE: 6,
    GRAVEL: 7, WATER: 8, OAK_LOG: 9, OAK_LEAVES: 10, BIRCH_LOG: 11, BIRCH_LEAVES: 12,
    SPRUCE_LOG: 13, SPRUCE_LEAVES: 14, PLANKS: 15, CRAFTING_TABLE: 16, FURNACE: 17,
    COAL_ORE: 18, IRON_ORE: 19, GOLD_ORE: 20, DIAMOND_ORE: 21, BEDROCK: 22, GLASS: 23,
    SNOW: 24, SNOWY_GRASS: 25, ICE: 26, CACTUS: 27, TORCH: 28, STONE_BRICKS: 29,
    WHITE_WOOL: 30, RED_FLOWER: 31, YELLOW_FLOWER: 32, BLUE_FLOWER: 33, TALL_GRASS: 34,
    DEAD_BUSH: 35, PUMPKIN: 36
  };
  VH.B = B;

  const BLOCKS = [];
  function def(id, key, name, props) {
    const b = Object.assign({
      id, key, name, solid: true, opaque: true, render: 'cube', hardness: 1.0,
      tool: null, minTier: 0, drops: undefined, sound: 'stone', light: 0,
      replaceable: false, interact: null, needsSupport: false, damage: 0,
      transparent: false, luminance: 0
    }, props || {});
    b.tiles = b.tiles || key;
    BLOCKS[id] = b;
    return b;
  }

  def(B.AIR, 'air', 'Air', { solid: false, opaque: false, render: 'none', replaceable: true, hardness: -1, drops: [] });
  def(B.GRASS, 'grass', 'Grass Block', { tiles: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, hardness: 0.65, tool: 'shovel', sound: 'grass', particleColor: '#6a9c47', drops: [{ id: 'dirt', min: 1, max: 1 }] });
  def(B.DIRT, 'dirt', 'Dirt', { hardness: 0.55, tool: 'shovel', sound: 'grass', particleColor: '#775237' });
  def(B.STONE, 'stone', 'Stone', { hardness: 1.85, tool: 'pickaxe', minTier: 1, particleColor: '#85858a', drops: [{ id: 'cobblestone', min: 1, max: 1 }] });
  def(B.COBBLESTONE, 'cobblestone', 'Cobblestone', { hardness: 2.1, tool: 'pickaxe', minTier: 1, particleColor: '#7c7c80' });
  def(B.SAND, 'sand', 'Sand', { hardness: 0.55, tool: 'shovel', sound: 'sand', particleColor: '#dac58a' });
  def(B.SANDSTONE, 'sandstone', 'Sandstone', { tiles: { top: 'sandstone_top', side: 'sandstone_side', bottom: 'sandstone_top' }, hardness: 1.1, tool: 'pickaxe', minTier: 1, particleColor: '#cdb67e' });
  def(B.GRAVEL, 'gravel', 'Gravel', { hardness: 0.75, tool: 'shovel', sound: 'gravel', particleColor: '#8f8c86' });
  def(B.WATER, 'water', 'Water', { solid: false, opaque: false, render: 'water', hardness: -1, unbreakable: true, drops: [], replaceable: true, sound: 'water', particleColor: '#4a90d9' });
  def(B.OAK_LOG, 'oak_log', 'Oak Log', { tiles: { top: 'oak_log_top', side: 'oak_log_side', bottom: 'oak_log_top' }, hardness: 1.35, tool: 'axe', sound: 'wood', particleColor: '#6b5132' });
  def(B.OAK_LEAVES, 'oak_leaves', 'Oak Leaves', { opaque: false, render: 'leaves', hardness: 0.25, sound: 'grass', particleColor: '#3f7d32', drops: [{ id: 'apple', chance: 0.13, min: 1, max: 1 }, { id: 'stick', chance: 0.11, min: 1, max: 1 }] });
  def(B.BIRCH_LOG, 'birch_log', 'Birch Log', { tiles: { top: 'birch_log_top', side: 'birch_log_side', bottom: 'birch_log_top' }, hardness: 1.3, tool: 'axe', sound: 'wood', particleColor: '#d8d4c8' });
  def(B.BIRCH_LEAVES, 'birch_leaves', 'Birch Leaves', { opaque: false, render: 'leaves', hardness: 0.25, sound: 'grass', particleColor: '#6b9c45', drops: [{ id: 'apple', chance: 0.1, min: 1, max: 1 }, { id: 'stick', chance: 0.1, min: 1, max: 1 }] });
  def(B.SPRUCE_LOG, 'spruce_log', 'Spruce Log', { tiles: { top: 'spruce_log_top', side: 'spruce_log_side', bottom: 'spruce_log_top' }, hardness: 1.4, tool: 'axe', sound: 'wood', particleColor: '#463421' });
  def(B.SPRUCE_LEAVES, 'spruce_leaves', 'Spruce Leaves', { opaque: false, render: 'leaves', hardness: 0.25, sound: 'grass', particleColor: '#376354', drops: [{ id: 'stick', chance: 0.14, min: 1, max: 1 }] });
  def(B.PLANKS, 'planks', 'Oak Planks', { hardness: 1.05, tool: 'axe', sound: 'wood', particleColor: '#b78a54' });
  def(B.CRAFTING_TABLE, 'crafting_table', 'Crafting Table', { tiles: { top: 'crafting_top', side: 'crafting_side', bottom: 'planks' }, hardness: 1.4, tool: 'axe', sound: 'wood', interact: 'crafting', particleColor: '#9b7849' });
  def(B.FURNACE, 'furnace', 'Furnace', { tiles: { top: 'furnace_top', side: 'furnace_side', front: 'furnace_front', bottom: 'furnace_top' }, hardness: 2.5, tool: 'pickaxe', minTier: 1, interact: 'furnace', particleColor: '#7d7d80' });
  def(B.COAL_ORE, 'coal_ore', 'Coal Ore', { hardness: 2.4, tool: 'pickaxe', minTier: 1, particleColor: '#5c5c60', drops: [{ id: 'coal', min: 1, max: 2 }] });
  def(B.IRON_ORE, 'iron_ore', 'Iron Ore', { hardness: 2.8, tool: 'pickaxe', minTier: 2, particleColor: '#9a8a7c', drops: [{ id: 'raw_iron', min: 1, max: 1 }] });
  def(B.GOLD_ORE, 'gold_ore', 'Gold Ore', { hardness: 3.0, tool: 'pickaxe', minTier: 3, particleColor: '#a59a78', drops: [{ id: 'raw_gold', min: 1, max: 1 }] });
  def(B.DIAMOND_ORE, 'diamond_ore', 'Diamond Ore', { hardness: 3.5, tool: 'pickaxe', minTier: 3, particleColor: '#7a9a98', drops: [{ id: 'diamond', min: 1, max: 2 }] });
  def(B.BEDROCK, 'bedrock', 'Bedrock', { hardness: -1, unbreakable: true, drops: [], particleColor: '#2a2a30' });
  def(B.GLASS, 'glass', 'Glass', { opaque: false, render: 'glass', transparent: true, hardness: 0.35, sound: 'glass', drops: [], particleColor: '#bfe4ee' });
  def(B.SNOW, 'snow', 'Snow Block', { hardness: 0.45, tool: 'shovel', sound: 'snow', particleColor: '#eef3fa' });
  def(B.SNOWY_GRASS, 'snowy_grass', 'Snowy Grass', { tiles: { top: 'snow', side: 'snowy_grass_side', bottom: 'dirt' }, hardness: 0.65, tool: 'shovel', sound: 'snow', particleColor: '#b8c4cf' });
  def(B.ICE, 'ice', 'Packed Ice', { hardness: 0.6, tool: 'pickaxe', sound: 'glass', particleColor: '#9bd3f2' });
  def(B.CACTUS, 'cactus', 'Cactus', { tiles: { top: 'cactus_top', side: 'cactus_side', bottom: 'cactus_top' }, hardness: 0.45, sound: 'grass', damage: 1, particleColor: '#4f8b3b' });
  def(B.TORCH, 'torch', 'Torch', { solid: false, opaque: false, render: 'cross', hardness: 0.05, sound: 'wood', light: 14, needsSupport: true, replaceable: true, particleColor: '#e8b65a' });
  def(B.STONE_BRICKS, 'stone_bricks', 'Stone Bricks', { hardness: 1.8, tool: 'pickaxe', minTier: 1, particleColor: '#87878b' });
  def(B.WHITE_WOOL, 'white_wool', 'White Wool', { hardness: 0.6, sound: 'wool', particleColor: '#ebebe5' });
  def(B.RED_FLOWER, 'red_flower', 'Poppy', { solid: false, opaque: false, render: 'cross', hardness: 0.04, sound: 'grass', needsSupport: true, replaceable: true, particleColor: '#d84a3c' });
  def(B.YELLOW_FLOWER, 'yellow_flower', 'Dandelion', { solid: false, opaque: false, render: 'cross', hardness: 0.04, sound: 'grass', needsSupport: true, replaceable: true, particleColor: '#f4cf3a' });
  def(B.BLUE_FLOWER, 'blue_flower', 'Cornflower', { solid: false, opaque: false, render: 'cross', hardness: 0.04, sound: 'grass', needsSupport: true, replaceable: true, particleColor: '#4b84e6' });
  def(B.TALL_GRASS, 'tall_grass', 'Tall Grass', { solid: false, opaque: false, render: 'cross', hardness: 0.04, sound: 'grass', needsSupport: true, replaceable: true, particleColor: '#5a9a41', drops: [{ id: 'wheat', chance: 0.5, min: 1, max: 1 }] });
  def(B.DEAD_BUSH, 'dead_bush', 'Dead Bush', { solid: false, opaque: false, render: 'cross', hardness: 0.04, sound: 'wood', needsSupport: true, replaceable: true, particleColor: '#7c5d3a', drops: [{ id: 'stick', chance: 0.75, min: 1, max: 1 }] });
  def(B.PUMPKIN, 'pumpkin', 'Pumpkin', { tiles: { top: 'pumpkin_top', side: 'pumpkin_side', bottom: 'pumpkin_top' }, hardness: 1.0, tool: 'axe', sound: 'wood', particleColor: '#d27a26' });

  VH.BLOCKS = BLOCKS;
  BLOCKS.forEach(b => { if (!b.tiles) b.tiles = b.key; });

  // ---------- Tiers ----------
  const TIERS = {
    wood: { name: 'Wooden', tier: 1, material: 'planks', durability: 60, speed: 2.4, color: '#b98a52' },
    stone: { name: 'Stone', tier: 2, material: 'cobblestone', durability: 132, speed: 4.0, color: '#8a8a8f' },
    iron: { name: 'Iron', tier: 3, material: 'iron_ingot', durability: 260, speed: 6.0, color: '#d7dbe0' },
    diamond: { name: 'Diamond', tier: 4, material: 'diamond', durability: 1100, speed: 8.2, color: '#48d8d0' }
  };
  const TIER_NAMES = ['Hand', 'Wooden', 'Stone', 'Iron', 'Diamond'];

  // ---------- Items ----------
  const ITEMS = {};
  function item(id, name, props) {
    const it = Object.assign({ id, name, stack: 64, place: null, food: null, tool: null, fuel: 0 }, props || {});
    ITEMS[id] = it;
    return it;
  }

  // Block items
  BLOCKS.forEach(b => {
    if (!b.id || b.id === B.AIR || b.id === B.WATER) return;
    item(b.key, b.name, { place: b.id, iconKind: b.render === 'cross' ? 'flat' : 'iso', blockId: b.id });
  });
  VH.BLOCKS.forEach(b => { if (ITEMS[b.key]) ITEMS[b.key].fuel = b.fuel || 0; });

  item('stick', 'Stick', { fuel: 5, iconKind: 'item' });
  item('coal', 'Coal', { fuel: 80, iconKind: 'item' });
  item('charcoal', 'Charcoal', { fuel: 80, iconKind: 'item' });
  item('raw_iron', 'Raw Iron', { iconKind: 'item' });
  item('iron_ingot', 'Iron Ingot', { iconKind: 'item' });
  item('raw_gold', 'Raw Gold', { iconKind: 'item' });
  item('gold_ingot', 'Gold Ingot', { iconKind: 'item' });
  item('diamond', 'Diamond', { iconKind: 'item' });
  item('apple', 'Apple', { food: { hunger: 4, saturation: 2.5 }, iconKind: 'item' });
  item('wheat', 'Wheat', { iconKind: 'item' });
  item('bread', 'Bread', { food: { hunger: 6, saturation: 5 }, iconKind: 'item' });
  item('raw_meat', 'Raw Meat', { food: { hunger: 3, saturation: 1.5 }, iconKind: 'item' });
  item('cooked_meat', 'Cooked Meat', { food: { hunger: 8, saturation: 7 }, iconKind: 'item' });
  item('rotten_flesh', 'Rotten Flesh', { food: { hunger: 2, saturation: 0.5 }, iconKind: 'item' });

  // Fuel values for common blocks
  ITEMS.planks.fuel = 15;
  ITEMS.crafting_table.fuel = 15;
  ITEMS.oak_log.fuel = 15;
  ITEMS.birch_log.fuel = 15;
  ITEMS.spruce_log.fuel = 15;
  ITEMS.white_wool.fuel = 5;

  const KIND_INFO = {
    pickaxe: { label: 'Pickaxe', speed: 1, damage: [0, 2.2, 3.2, 4.2, 5.2] },
    axe: { label: 'Axe', speed: 1, damage: [0, 3.2, 4.2, 5.2, 6.2] },
    shovel: { label: 'Shovel', speed: 1, damage: [0, 1.5, 2.4, 3.4, 4.4] },
    sword: { label: 'Sword', speed: 0.8, damage: [0, 4.2, 5.2, 6.4, 7.6] }
  };
  const toolIds = [];
  for (const tierKey of ['wood', 'stone', 'iron', 'diamond']) {
    const t = TIERS[tierKey];
    for (const kind of ['pickaxe', 'sword', 'axe', 'shovel']) {
      const id = `${tierKey}_${kind}`;
      const info = KIND_INFO[kind];
      ITEMS[id] = item(id, `${t.name} ${info.label}`, {
        stack: 1,
        iconKind: 'tool',
        tool: {
          kind, tier: t.tier, tierKey, tierName: t.name, speed: t.tier === 1 ? t.speed : t.speed,
          blockSpeed: kind === 'sword' ? 1.5 : t.speed,
          damage: info.damage[t.tier], durability: t.durability, maxDur: t.durability,
          color: t.color
        },
        fuel: tierKey === 'wood' ? 10 : 0
      });
      toolIds.push(id);
    }
  }

  VH.ITEMS = ITEMS;
  VH.TIERS = TIERS;
  VH.TIER_NAMES = TIER_NAMES;
  VH.toolIds = toolIds;

  VH.getMaxStack = function (itemId) { return ITEMS[itemId] ? ITEMS[itemId].stack : 64; };
  VH.itemName = function (itemId) { return ITEMS[itemId] ? ITEMS[itemId].name : itemId; };

  // ---------- Smelting & fuels ----------
  const SMELT_TIME = 4.5;
  const SMELTING = {
    raw_iron: 'iron_ingot',
    raw_gold: 'gold_ingot',
    sand: 'glass',
    raw_meat: 'cooked_meat',
    cobblestone: 'stone',
    oak_log: 'charcoal',
    birch_log: 'charcoal',
    spruce_log: 'charcoal'
  };
  VH.SMELT_TIME = SMELT_TIME;
  VH.SMELTING = SMELTING;
  VH.getFuelTime = function (itemId) {
    const it = ITEMS[itemId];
    return it && it.fuel ? it.fuel : 0;
  };

  // ---------- Recipes ----------
  const RECIPES = [];
  const LOG_ANY = { any: ['oak_log', 'birch_log', 'spruce_log'], label: 'Any Log', icon: 'oak_log' };
  const COAL_ANY = { any: ['coal', 'charcoal'], label: 'Coal or Charcoal', icon: 'coal' };

  function buildRequirements(cells) {
    const map = new Map();
    for (const cell of cells) {
      if (!cell) continue;
      if (cell.any) {
        const key = 'any:' + cell.any.join(',');
        if (!map.has(key)) map.set(key, { ids: cell.any, count: 0, label: cell.label, icon: cell.icon || cell.any[0] });
        map.get(key).count++;
      } else {
        const key = 'id:' + cell.id;
        if (!map.has(key)) map.set(key, { ids: [cell.id], count: 0, label: ITEMS[cell.id] ? ITEMS[cell.id].name : cell.id, icon: cell.id });
        map.get(key).count++;
      }
    }
    return Array.from(map.values());
  }

  function addRecipe(id, resultId, count, opts) {
    let layout = [];
    if (opts.pattern) {
      for (const row of opts.pattern) {
        if (Array.isArray(row)) layout.push(row.map(c => c || null));
        else {
          const arr = [];
          for (const ch of row) arr.push(ch === ' ' || ch === '.' ? null : (opts.key[ch] || null));
          layout.push(arr);
        }
      }
    } else {
      const cells = [];
      for (const ing of opts.ingredients) {
        const c = ing.any ? ing : { id: ing.id };
        for (let i = 0; i < (ing.count || 1); i++) cells.push(c);
      }
      layout = [cells];
    }
    const height = layout.length;
    const width = Math.max(1, ...layout.map(r => r.length));
    const cells = layout.flat();
    const station = opts.station || (width > 2 || height > 2 ? 'table' : 'inventory');
    RECIPES.push({
      id, result: { id: resultId, count }, layout, width, height, station,
      category: opts.category || 'Basics', requirements: buildRequirements(cells),
      shapeless: !opts.pattern, order: RECIPES.length
    });
  }

  // Basics
  addRecipe('planks', 'planks', 4, { ingredients: [Object.assign({ count: 1 }, LOG_ANY)], category: 'Basics' });
  addRecipe('sticks', 'stick', 4, { pattern: ['P', 'P'], key: { P: { id: 'planks' } }, category: 'Basics' });
  addRecipe('crafting_table', 'crafting_table', 1, { pattern: ['PP', 'PP'], key: { P: { id: 'planks' } }, category: 'Basics' });
  addRecipe('torch', 'torch', 4, { pattern: ['C', 'S'], key: { C: COAL_ANY, S: { id: 'stick' } }, category: 'Basics' });
  addRecipe('bread', 'bread', 1, { pattern: ['WWW'], key: { W: { id: 'wheat' } }, category: 'Survival' });

  // Building
  addRecipe('furnace', 'furnace', 1, { pattern: ['CCC', 'C C', 'CCC'], key: { C: { id: 'cobblestone' } }, category: 'Building' });
  addRecipe('stone_bricks', 'stone_bricks', 4, { pattern: ['SS', 'SS'], key: { S: { id: 'stone' } }, category: 'Building' });
  addRecipe('sandstone', 'sandstone', 1, { pattern: ['SS', 'SS'], key: { S: { id: 'sand' } }, category: 'Building' });

  // Tools
  const TOOL_PATTERNS = {
    pickaxe: ['MMM', ' S ', ' S '],
    axe: ['MM', 'MS', ' S'],
    sword: ['M', 'M', 'S'],
    shovel: ['M', 'S', 'S']
  };
  const TOOL_CATS = { pickaxe: 'Tools', axe: 'Tools', sword: 'Combat', shovel: 'Tools' };
  for (const tierKey of ['wood', 'stone', 'iron', 'diamond']) {
    const t = TIERS[tierKey];
    for (const kind of ['pickaxe', 'axe', 'sword', 'shovel']) {
      addRecipe(`${tierKey}_${kind}`, `${tierKey}_${kind}`, 1, {
        pattern: TOOL_PATTERNS[kind],
        key: { M: { id: t.material }, S: { id: 'stick' } },
        category: TOOL_CATS[kind]
      });
    }
  }
  VH.RECIPES = RECIPES;
  VH.RECIPE_CATS = ['All', 'Basics', 'Building', 'Tools', 'Combat', 'Survival'];

  // ---------- Helpers ----------
  VH.ingredientIcon = function (cell) {
    if (!cell) return null;
    if (cell.icon) return cell.icon;
    if (cell.any) return cell.any[0];
    return cell.id;
  };

  VH.canHarvest = function (block, toolId) {
    if (!block.minTier) return true;
    const it = toolId && ITEMS[toolId];
    if (!it || !it.tool) return false;
    if (block.tool && it.tool.kind !== block.tool) return false;
    return it.tool.tier >= block.minTier;
  };

  VH.harvestHint = function (block) {
    if (!block.minTier) return '';
    const kindLabel = block.tool ? block.tool.charAt(0).toUpperCase() + block.tool.slice(1) : 'Tool';
    return `${TIER_NAMES[block.minTier]} ${kindLabel}`;
  };

  VH.getDrops = function (blockId, toolId, rng) {
    rng = rng || Math.random;
    const block = BLOCKS[blockId];
    if (!block || block.unbreakable) return [];
    if (!VH.canHarvest(block, toolId)) return [];
    let drops = block.drops;
    if (drops === undefined) drops = [{ id: block.key, min: 1, max: 1 }];
    const out = [];
    for (const d of drops) {
      if (d.chance !== undefined && rng() > d.chance) continue;
      const min = d.min || 1, max = d.max || min;
      const count = min + Math.floor(rng() * (max - min + 1));
      if (count > 0) out.push({ id: d.id, count });
    }
    return out;
  };

  VH.getToolForBlock = function (blockId, toolId) {
    const block = BLOCKS[blockId];
    const it = toolId && ITEMS[toolId];
    return !!(block && it && it.tool && block.tool === it.tool.kind);
  };

  VH.getBreakTime = function (blockId, toolId) {
    const block = BLOCKS[blockId];
    if (!block) return Infinity;
    if (block.hardness < 0) return Infinity;
    let time = block.hardness;
    const it = toolId && ITEMS[toolId];
    if (it && it.tool && block.tool === it.tool.kind) {
      time /= it.tool.blockSpeed;
    }
    if (!VH.canHarvest(block, toolId)) time *= 1.5;
    return Math.max(0.06, time);
  };

  VH.canCraft = function (recipe, inventory, station) {
    if (recipe.station === 'table' && station !== 'table') return false;
    for (const req of recipe.requirements) {
      let have = 0;
      for (const stack of inventory) {
        if (stack && req.ids.includes(stack.id)) have += stack.count;
      }
      if (have < req.count) return false;
    }
    return true;
  };

  VH.craftReason = function (recipe, inventory, station) {
    if (recipe.station === 'table' && station !== 'table') return 'Requires a Crafting Table';
    for (const req of recipe.requirements) {
      let have = 0;
      for (const stack of inventory) if (stack && req.ids.includes(stack.id)) have += stack.count;
      if (have < req.count) return `Need ${req.count - have} more ${req.label}`;
    }
    return '';
  };
})();
