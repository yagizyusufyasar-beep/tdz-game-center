// Player economy, owned vehicles, upgrades and garage services.
import {
  VEHICLES, VEHICLE_BY_ID, EXTERIOR_CATEGORIES, PERFORMANCE_UPGRADES, PERF_ORDER, TIRE_COMPOUNDS, TIRE_ORDER,
  createVehicleInstance, computeVehicleStats, upgradePrice, exteriorPrice, vehicleInvestedValue, vehicleSellValue,
} from '../data/vehicles.js';
import { GARAGES, FUEL_STATIONS } from '../data/worldLayout.js';
import { clamp, formatMoney } from '../core/MathUtils.js';

export const FUEL_PRICE = 1.85;

export function levelFromXP(xp) {
  let lvl = 1, need = 0, step = 260;
  while (xp >= need + step && lvl < 40) { need += step; step = Math.round(step * 1.28); lvl++; }
  return { level: lvl, current: xp - need, next: step, prevNeed: need };
}

export class GarageSystem {
  constructor(data = null) {
    if (data) this.load(data); else this.reset();
  }

  reset() {
    this.credits = 14000;
    this.xp = 0;
    const starter = createVehicleInstance('kestrel');
    this.vehicles = [starter];
    this.activeVehicleId = 'kestrel';
    this.ownedGarages = ['pinewood'];
    this.lifetimeEarned = 0;
    this.fuelPurchased = 0;
    this.repairsDone = 0;
  }

  load(data) {
    this.credits = data.credits ?? 14000;
    this.xp = data.xp ?? 0;
    this.vehicles = (data.vehicles || []).filter(v => VEHICLE_BY_ID[v.id]).map(v => this._migrateVehicle(v));
    if (!this.vehicles.length) this.vehicles.push(createVehicleInstance('kestrel'));
    this.activeVehicleId = VEHICLE_BY_ID[data.activeVehicleId] && this.vehicles.some(v => v.id === data.activeVehicleId) ? data.activeVehicleId : this.vehicles[0].id;
    this.ownedGarages = Array.isArray(data.ownedGarages) && data.ownedGarages.length ? data.ownedGarages.filter(id => GARAGES.some(g => g.id === id)) : ['pinewood'];
    if (!this.ownedGarages.length) this.ownedGarages = ['pinewood'];
    this.lifetimeEarned = data.lifetimeEarned || 0;
    this.fuelPurchased = data.fuelPurchased || 0;
    this.repairsDone = data.repairsDone || 0;
  }

  _migrateVehicle(v) {
    const fresh = createVehicleInstance(v.id);
    fresh.upgrades = { ...fresh.upgrades, ...(v.upgrades || {}) };
    fresh.upgrades.maxTier = { ...fresh.upgrades.maxTier, ...(v.upgrades?.maxTier || {}) };
    fresh.upgrades.ownedTires = Array.from(new Set([...(v.upgrades?.ownedTires || []), fresh.upgrades.tires].filter(t => TIRE_COMPOUNDS[t])));
    fresh.upgrades.exterior = { ...fresh.upgrades.exterior, ...(v.upgrades?.exterior || {}) };
    fresh.upgrades.ownedExterior = { ...fresh.upgrades.ownedExterior };
    for (const cat of EXTERIOR_CATEGORIES) {
      const cur = v.upgrades?.ownedExterior?.[cat.key] || [];
      fresh.upgrades.ownedExterior[cat.key] = Array.from(new Set([...cur, fresh.upgrades.exterior[cat.key] || cat.options[0].id]));
    }
    fresh.health = { ...fresh.health, ...(v.health || {}) };
    const wheelCount = VEHICLE_BY_ID[fresh.id].wheels.axleZ.length * 2;
    fresh.health.tires = Array.from({ length: wheelCount }, (_, i) => (Array.isArray(v.health?.tires) && v.health.tires[i] !== undefined) ? v.health.tires[i] : 100);
    fresh.fuel = clamp(v.fuel ?? fresh.fuel, 0, computeVehicleStats(VEHICLE_BY_ID[fresh.id], fresh).fuelCapacity);
    fresh.odometer = v.odometer || 0;
    fresh.spareUsed = !!v.spareUsed;
    fresh.networkId = v.networkId || ('veh_' + fresh.id + '_local');
    return fresh;
  }

  serialize() {
    return {
      credits: this.credits, xp: this.xp, vehicles: this.vehicles, activeVehicleId: this.activeVehicleId,
      ownedGarages: this.ownedGarages, lifetimeEarned: this.lifetimeEarned, fuelPurchased: this.fuelPurchased, repairsDone: this.repairsDone,
    };
  }

  get activeDef() { return VEHICLE_BY_ID[this.activeVehicleId]; }
  get activeInst() { return this.vehicles.find(v => v.id === this.activeVehicleId) || this.vehicles[0]; }
  get activeStats() { return computeVehicleStats(this.activeDef, this.activeInst); }
  get levelInfo() { return levelFromXP(this.xp); }

  hasVehicle(id) { return this.vehicles.some(v => v.id === id); }
  getVehicle(id) { return this.vehicles.find(v => v.id === id); }

  addCredits(amount, reason = '') {
    if (amount > 0) this.lifetimeEarned += amount;
    this.credits = Math.max(0, this.credits + amount);
  }
  spend(amount) {
    if (this.credits < amount) return false;
    this.credits -= amount;
    return true;
  }
  addXP(amount) { if (amount > 0) this.xp += amount; }

  /* ---------------- Vehicles ---------------- */
  buyVehicle(defId) {
    const def = VEHICLE_BY_ID[defId];
    if (!def) return { ok: false, message: 'Unknown vehicle.' };
    if (this.hasVehicle(defId)) return { ok: false, message: 'Already in your garage.' };
    if (def.price <= 0) return { ok: false, message: 'Not available for purchase.' };
    if (this.credits < def.price) return { ok: false, message: 'Not enough credits.' };
    this.spend(def.price);
    const inst = createVehicleInstance(defId);
    inst.networkId = 'veh_' + defId + '_' + Date.now().toString(36);
    this.vehicles.push(inst);
    this.activeVehicleId = defId;
    return { ok: true, message: `${def.name} purchased and set as active.`, vehicle: inst };
  }

  sellVehicle(defId) {
    if (this.vehicles.length <= 1) return { ok: false, message: 'You cannot sell your only vehicle.' };
    const idx = this.vehicles.findIndex(v => v.id === defId);
    if (idx < 0) return { ok: false, message: 'Vehicle not owned.' };
    const inst = this.vehicles[idx], def = VEHICLE_BY_ID[defId];
    const price = vehicleSellValue(def, inst);
    this.vehicles.splice(idx, 1);
    this.addCredits(price, 'sale');
    if (this.activeVehicleId === defId) this.activeVehicleId = this.vehicles[0].id;
    return { ok: true, message: `${def.name} sold for ${formatMoney(price)}.`, price, soldActive: defId };
  }

  setActiveVehicle(defId) {
    if (!this.hasVehicle(defId)) return { ok: false, message: 'Vehicle not owned.' };
    this.activeVehicleId = defId;
    return { ok: true, message: `${VEHICLE_BY_ID[defId].name} is now your active vehicle.` };
  }

  sellValue(defId) {
    const def = VEHICLE_BY_ID[defId], inst = this.getVehicle(defId);
    return inst ? vehicleSellValue(def, inst) : 0;
  }
  investedValue(defId) {
    const def = VEHICLE_BY_ID[defId], inst = this.getVehicle(defId);
    return inst ? vehicleInvestedValue(def, inst) : 0;
  }

  /* ---------------- Customisation ---------------- */
  exteriorOption(catKey, optId) {
    const cat = EXTERIOR_CATEGORIES.find(c => c.key === catKey);
    return cat ? cat.options.find(o => o.id === optId) : null;
  }

  buyOrEquipExterior(catKey, optId) {
    const inst = this.activeInst, def = this.activeDef;
    const opt = this.exteriorOption(catKey, optId);
    if (!opt) return { ok: false, message: 'Unknown part.' };
    const up = inst.upgrades;
    const owned = up.ownedExterior[catKey] || (up.ownedExterior[catKey] = []);
    let bought = false, price = 0;
    if (!owned.includes(optId)) {
      price = exteriorPrice(catKey, optId, def);
      if (price > 0) {
        if (!this.spend(price)) return { ok: false, message: 'Not enough credits for this part.' };
      }
      owned.push(optId); bought = price > 0;
    }
    up.exterior[catKey] = optId;
    return { ok: true, bought, price, message: bought ? `${opt.name} installed for ${formatMoney(price)}.` : `${opt.name} equipped.` };
  }

  buyOrEquipTier(kind, tier) {
    const inst = this.activeInst, def = this.activeDef;
    const defn = PERFORMANCE_UPGRADES[kind];
    if (!defn || tier < 0 || tier >= defn.options.length) return { ok: false, message: 'Unknown upgrade.' };
    const up = inst.upgrades;
    const curMax = up.maxTier[kind] || 0;
    let cost = 0;
    if (tier > curMax) {
      for (let t = curMax + 1; t <= tier; t++) cost += upgradePrice(kind, t, def);
      if (!this.spend(cost)) return { ok: false, message: 'Not enough credits for this upgrade.' };
      up.maxTier[kind] = tier;
    }
    up[kind] = tier;
    const opt = defn.options[tier];
    return { ok: true, bought: cost > 0, price: cost, message: cost > 0 ? `${opt.name} installed for ${formatMoney(cost)}.` : `${opt.name} equipped.` };
  }

  buyOrEquipTire(tireKey) {
    const inst = this.activeInst, def = this.activeDef;
    if (!TIRE_COMPOUNDS[tireKey]) return { ok: false, message: 'Unknown tyre compound.' };
    const up = inst.upgrades;
    let bought = false, price = 0;
    if (!up.ownedTires.includes(tireKey)) {
      price = upgradePrice('tire', tireKey, def);
      if (!this.spend(price)) return { ok: false, message: 'Not enough credits for these tyres.' };
      up.ownedTires.push(tireKey); bought = true;
    }
    up.tires = tireKey;
    return { ok: true, bought, price, message: bought ? `${TIRE_COMPOUNDS[tireKey].name} tyres fitted for ${formatMoney(price)}.` : `${TIRE_COMPOUNDS[tireKey].name} tyres fitted.` };
  }

  /* ---------------- Service ---------------- */
  repairCost(inst, def = VEHICLE_BY_ID[inst.id]) {
    const h = inst.health;
    let dmg = (100 - h.engine) + (100 - h.transmission) + (100 - h.suspension) + (100 - h.fuelTank) + (100 - h.lights) + (100 - h.body) + (100 - h.radiator);
    for (const t of h.tires) dmg += (100 - t) * 0.8;
    let cost = Math.ceil(dmg * 2.6 / 5) * 5;
    if (cost > 0) cost = Math.max(45, cost);
    return cost;
  }

  repairActive(free = false) {
    const inst = this.activeInst, def = this.activeDef;
    const cost = this.repairCost(inst, def);
    if (!free && cost > 0) {
      if (!this.spend(cost)) return { ok: false, cost, message: 'Not enough credits for repairs.' };
    }
    const h = inst.health;
    h.engine = 100; h.transmission = 100; h.suspension = 100; h.fuelTank = 100; h.lights = 100; h.body = 100; h.radiator = 100;
    h.tires = h.tires.map(() => 100);
    inst.spareUsed = false;
    this.repairsDone++;
    return { ok: true, cost: free ? 0 : cost, message: cost > 0 ? `Vehicle repaired for ${formatMoney(cost)}.` : 'Vehicle is already in perfect condition.' };
  }

  repairCostForActive() { return this.repairCost(this.activeInst, this.activeDef); }

  refuelCost(inst = this.activeInst) {
    const def = VEHICLE_BY_ID[inst.id];
    const cap = computeVehicleStats(def, inst).fuelCapacity;
    return Math.max(0, cap - inst.fuel) * FUEL_PRICE;
  }

  refuelActive(free = false, partial = true) {
    const inst = this.activeInst, def = this.activeDef;
    const stats = computeVehicleStats(def, inst);
    const missing = Math.max(0, stats.fuelCapacity - inst.fuel);
    if (missing < 0.05) return { ok: true, cost: 0, liters: 0, message: 'Tank is already full.' };
    let liters = missing, cost = missing * FUEL_PRICE;
    if (!free) {
      if (this.credits <= 0.5) return { ok: false, cost, liters: 0, message: 'Not enough credits to refuel.' };
      if (this.credits < cost) {
        if (!partial) return { ok: false, cost, liters: 0, message: 'Not enough credits to fill the tank.' };
        liters = this.credits / FUEL_PRICE; cost = this.credits;
      }
      this.spend(cost);
    } else cost = 0;
    inst.fuel = clamp(inst.fuel + liters, 0, stats.fuelCapacity);
    this.fuelPurchased += liters;
    return { ok: true, cost: free ? 0 : cost, liters, message: `Refuelled ${liters.toFixed(1)} L${free ? '' : ' for ' + formatMoney(cost)}.` };
  }

  /* ---------------- Garages ---------------- */
  garageOwned(id) { return this.ownedGarages.includes(id); }
  garageDef(id) { return GARAGES.find(g => g.id === id); }
  unlockGarage(id) {
    const gd = this.garageDef(id);
    if (!gd) return { ok: false, message: 'Unknown outpost.' };
    if (this.garageOwned(id)) return { ok: false, message: 'Already owned.' };
    if (gd.price > 0 && !this.spend(gd.price)) return { ok: false, message: 'Not enough credits to unlock this outpost.' };
    this.ownedGarages.push(id);
    return { ok: true, message: `${gd.name} unlocked! You can now recover vehicles here.` };
  }
  nearestOwnedGarage(x, z) {
    let best = null, bd = 1e9;
    for (const id of this.ownedGarages) {
      const g = this.garageDef(id);
      if (!g) continue;
      const d = Math.hypot(g.spawnX - x, g.spawnZ - z);
      if (d < bd) { bd = d; best = g; }
    }
    return best || this.garageDef('pinewood');
  }

  /** Relocates the active vehicle in the physics/world; implemented by Game. */
}

export const SHOP_LIST = VEHICLES;
