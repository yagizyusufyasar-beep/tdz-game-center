/* ÇELİK UFUK — arayüz, liman, ekonomi ve akış */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SAVE_KEY = 'celik_ufuk_save_v1';

  class UI {
    constructor() {
      this.save = this.loadSave();
      this.screen = 'menu';
      this.category = 'ships';
      this.previewId = 'ship_kartal';
      this.battle = null;
      this.currentDefId = null;
      this.lastResult = null;
      this.lastFrame = 0;
      this.frameCount = 0;
      this._toastTimer = null;
      this._modalBound = false;
      this._menuFake = null;
      this.loaded = false;
    }

    init() {
      this.el = {
        screens: {
          menu: $('screen-menu'), port: $('screen-port'),
          battle: $('screen-battle'), result: $('screen-result')
        },
        menuProfile: $('menuProfile'), menuStats: $('menuStats'),
        soundMenu: $('btnSoundMenu'), soundPort: $('btnPortSound'),
        walletCredits: $('walletCredits'), walletLevel: $('walletLevel'),
        walletXpFill: $('walletXpFill'), walletXpText: $('walletXpText'),
        classTabs: $('classTabs'), vehicleList: $('vehicleList'), listCount: $('listCount'),
        previewCanvas: $('previewCanvas'), previewTier: $('previewTier'),
        previewName: $('previewName'), previewModel: $('previewModel'),
        previewRole: $('previewRole'), previewDesc: $('previewDesc'),
        previewTags: $('previewTags'), skinSwatches: $('skinSwatches'),
        statList: $('statList'), weaponList: $('weaponList'), ownershipBox: $('ownershipBox'),
        secondaryPicker: $('secondaryPicker'), secondaryHeading: $('secondaryHeading'),
        upgradeList: $('upgradeList'),
        companyBox: $('companyBox'),
        btnBuy: $('btnBuy'), btnBattle: $('btnBattle'),
        difficultySeg: $('difficultySeg'), portModeLabel: $('portModeLabel'),
        menuCanvas: $('menuCanvas'),
        resultKicker: $('resultKicker'), resultTitle: $('resultTitle'),
        resultSub: $('resultSub'), resultStats: $('resultStats'), rewardBox: $('rewardBox'),
        btnResultPort: $('btnResultPort'), btnRematch: $('btnRematch'),
        modalLayer: $('modalLayer'), modalContent: $('modalContent'),
        battleScreen: $('screen-battle')
      };

      if (window.Audio) window.Audio.setMuted(!this.save.sound);
      this.bindUI();
      this.updateSoundIcons();
      this.showScreen('menu');
      this.updateMenuProfile();
      this.loaded = true;
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }

    /* ------------------------------------------------------------------ */
    loadSave() {
      const def = GameData.defaultSave();
      let s = null;
      try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { s = null; }
      if (!s || typeof s !== 'object') return def;
      const save = Object.assign({}, def, s);
      save.stats = Object.assign({}, def.stats, s.stats || {});
      save.selected = Object.assign({}, def.selected, s.selected || {});
      save.skins = Object.assign({}, def.skins, s.skins || {});
      save.secondaries = Object.assign({}, def.secondaries, s.secondaries || {});
      save.upgrades = Object.assign({}, def.upgrades, s.upgrades || {});
      save.abilities = Object.assign({}, def.abilities, s.abilities || {});
      save.loadouts = Object.assign({}, def.loadouts, s.loadouts || {});
      save.missions = Object.assign({}, def.missions, s.missions || {});
      save.customMaps = Object.assign({}, def.customMaps, s.customMaps || {});
      if (typeof save.radioVoice !== 'boolean') save.radioVoice = true;
      save.owned = Array.isArray(s.owned) ? s.owned.filter(id => GameData.getById(id)) : def.owned.slice();
      if (!save.owned.includes('ship_kartal')) save.owned.unshift('ship_kartal');
      if (!save.owned.includes('mixed_operation')) save.owned.push('mixed_operation');
      if (!save.owned.length) save.owned = def.owned.slice();
      for (const cat of Object.keys(GameData.CATEGORIES)) {
        const sel = save.selected[cat];
        if (sel && !save.owned.includes(sel)) save.selected[cat] = null;
      }
      if (!save.selected.ships) save.selected.ships = 'ship_kartal';
      if (!save.selected.mixed) save.selected.mixed = 'mixed_operation';
      save.credits = Math.max(0, Number(save.credits) || 0);
      save.xp = Math.max(0, Number(save.xp) || 0);
      save.companies = Math.max(2, Math.min(GameData.COMPANY_MAX || 6, Number(save.companies) || 2));
      if (!GameData.DIFFICULTY[save.difficulty]) save.difficulty = 'normal';
      return save;
    }

    persist() {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* no-op */ }
    }

    level() { return GameData.levelFromXp(this.save.xp); }

    /* ------------------------------------------------------------------ */
    showScreen(name) {
      this.screen = name;
      for (const k of Object.keys(this.el.screens)) {
        const el = this.el.screens[k];
        if (el) el.classList.toggle('active', k === name);
      }
      document.body.dataset.screen = name;
      document.body.classList.toggle('in-battle', name === 'battle');
      if (name === 'menu') this.updateMenuProfile();
      if (name === 'port') this.renderPort();
      if (name === 'result') this.renderResult();
    }

    bindUI() {
      const click = (id, fn) => {
        const el = $(id);
        if (!el) return;
        el.addEventListener('click', () => {
          if (window.Audio) { window.Audio.ensure(); window.Audio.click(); }
          fn(el);
        });
      };

      click('btnPlay', () => this.openPort('ships'));
      click('btnHelp', () => this.openHelp());
      click('btnMultiplayer', () => this.openMultiplayer());
      click('btnSettings', () => this.openSettings());
      click('btnCampaign', () => this.openCampaign());
      click('btnEditor', () => this.openEditor());
      click('btnReplays', () => this.openReplays());
      click('btnTech', () => this.openAbilities());
      click('btnLoadout', () => { this.closeModal(); this.openLoadout(this.previewId); });
      click('btnPortBack', () => { this.showScreen('menu'); });
      click('btnSoundMenu', () => this.toggleSound());
      click('btnPortSound', () => this.toggleSound());
      click('btnResultPort', () => { this.showScreen('port'); });
      click('btnRematch', () => {
        if (this.lastExtra && this.lastExtra.net) { this.openMultiplayer(); return; }
        this.startBattle(this.lastExtra || {});
      });

      if (this.el.classTabs) {
        this.el.classTabs.querySelectorAll('button').forEach(btn => {
          btn.addEventListener('click', () => {
            if (window.Audio) window.Audio.click();
            this.setCategory(btn.dataset.cat);
          });
        });
      }
      if (this.el.difficultySeg) {
        this.el.difficultySeg.querySelectorAll('button').forEach(btn => {
          btn.addEventListener('click', () => {
            this.save.difficulty = btn.dataset.diff;
            this.persist();
            if (window.Audio) window.Audio.click();
            this.renderPort();
          });
        });
      }
      click('btnBuy', () => this.onBuy());
      click('btnBattle', () => this.startBattle());

      if (this.el.modalLayer) {
        this.el.modalLayer.addEventListener('click', (e) => {
          if (e.target === this.el.modalLayer) this.closeModal();
        });
      }
      document.addEventListener('keydown', (e) => {
        if (e.code === 'Escape') {
          if (this.el.modalLayer && !this.el.modalLayer.classList.contains('hidden')) {
            this.closeModal();
            e.preventDefault();
          }
        }
      });
    }

    toggleSound() {
      this.save.sound = !this.save.sound;
      if (window.Audio) window.Audio.setMuted(!this.save.sound);
      this.updateSoundIcons();
      this.persist();
      if (this.save.sound && window.Audio) window.Audio.click();
      this.renderPortWallet();
    }

    updateSoundIcons() {
      const ico = this.save.sound ? '🔊' : '🔇';
      if (this.el.soundMenu) this.el.soundMenu.textContent = ico;
      if (this.el.soundPort) this.el.soundPort.textContent = ico;
    }

    /* ------------------------------------------------------------------ */
    updateMenuProfile() {
      const lvl = this.level();
      if (this.el.menuProfile) {
        this.el.menuProfile.innerHTML = `
          <div class="prof-level"><span>SEVİYE</span><b>${lvl}</b></div>
          <div class="prof-info"><b>KOMUTAN</b><span>${U.fmt(this.save.stats.battles)} savaş · ${U.fmt(this.save.stats.wins)} zafer · ${U.fmt(this.save.stats.kills)} av</span></div>
          <div class="prof-credits"><span>KREDİ</span><b>◆ ${U.fmt(this.save.credits)}</b></div>`;
      }
      if (this.el.menuStats) {
        const winrate = this.save.stats.battles ? Math.round(this.save.stats.wins / this.save.stats.battles * 100) : 0;
        this.el.menuStats.textContent = `SEVİYE ${lvl} · ${U.fmt(this.save.stats.battles)} SAVAŞ · %${winrate} ZAFER ORANI`;
      }
    }

    renderPortWallet() {
      if (this.el.walletCredits) this.el.walletCredits.textContent = U.fmt(this.save.credits);
      const lvl = this.level();
      if (this.el.walletLevel) this.el.walletLevel.textContent = lvl;
      const cur = GameData.xpForLevel(lvl);
      const next = GameData.xpForLevel(lvl + 1);
      const span = Math.max(1, next - cur);
      const frac = U.clamp((this.save.xp - cur) / span, 0, 1);
      if (this.el.walletXpFill) this.el.walletXpFill.style.width = (frac * 100).toFixed(1) + '%';
      if (this.el.walletXpText) this.el.walletXpText.textContent = `${U.fmt(this.save.xp - cur)} / ${U.fmt(span)} XP`;
    }

    setCategory(cat) {
      if (!GameData.CATEGORIES[cat]) return;
      this.category = cat;
      const sel = this.save.selected[cat];
      if (sel && this.save.owned.includes(sel)) this.previewId = sel;
      else {
        const ownedInCat = GameData.getVehicles(cat).find(v => this.save.owned.includes(v.id));
        this.previewId = ownedInCat ? ownedInCat.id : GameData.getVehicles(cat)[0].id;
      }
      this.renderPort();
    }

    openPort(cat) {
      if (cat) {
        this.category = cat;
        const sel = this.save.selected[cat];
        this.previewId = (sel && this.save.owned.includes(sel)) ? sel : (GameData.getVehicles(cat).find(v => this.save.owned.includes(v.id)) || GameData.getVehicles(cat)[0]).id;
      }
      this.showScreen('port');
    }

    /* ------------------------------------------------------------------ */
    selectPreview(id) {
      const def = GameData.getById(id);
      if (!def) return;
      this.previewId = id;
      const owned = this.save.owned.includes(id);
      if (owned) {
        this.save.selected[def.category] = id;
        this.category = def.category;
        this.persist();
      }
      this.renderPort();
    }

    renderPort() {
      if (!this.el) return;
      if (!GameData.CATEGORIES[this.category]) this.category = 'ships';
      const catInfo = GameData.CATEGORIES[this.category];
      if (this.el.portModeLabel) this.el.portModeLabel.textContent = catInfo.title;
      this.renderPortWallet();
      this.updateSoundIcons();

      if (this.el.classTabs) {
        this.el.classTabs.querySelectorAll('button').forEach(b => {
          b.classList.toggle('active', b.dataset.cat === this.category);
        });
      }

      const vehicles = GameData.getVehicles(this.category);
      const level = this.level();
      if (!vehicles.some(v => v.id === this.previewId)) {
        const sel = this.save.selected[this.category];
        this.previewId = (sel && vehicles.some(v => v.id === sel)) ? sel : vehicles[0].id;
      }
      const list = this.el.vehicleList;
      if (list) {
        const scroll = list.scrollTop;
        list.innerHTML = '';
        for (const def of vehicles) {
          const owned = this.save.owned.includes(def.id);
          const selected = this.save.selected[this.category] === def.id;
          const levelOk = level >= GameData.TIER_LEVEL[def.tier];
          const card = document.createElement('button');
          card.className = 'vehicle-card' + (owned ? ' owned' : ' locked') + (selected ? ' selected' : '') + (this.previewId === def.id ? ' previewing' : '');
          card.innerHTML = `
            <span class="vc-tier">T${def.tier}</span>
            <span class="vc-main">
              <b>${def.name}</b>
              <small>${def.model}</small>
            </span>
            <span class="vc-side">
              ${owned ? '<em class="tag-owned">SAHİP</em>' : levelOk ? `<em class="tag-price">◆ ${U.fmt(def.price)}</em>` : `<em class="tag-lock">SV. ${GameData.TIER_LEVEL[def.tier]}</em>`}
            </span>`;
          card.addEventListener('click', () => {
            if (window.Audio) window.Audio.click();
            this.selectPreview(def.id);
          });
          list.appendChild(card);
        }
        list.scrollTop = scroll;
      }
      if (this.el.listCount) this.el.listCount.textContent = `${vehicles.length} MODEL`;

      const def = GameData.getById(this.previewId) || vehicles[0];
      this.renderDetail(def, level);

      if (this.el.difficultySeg) {
        this.el.difficultySeg.querySelectorAll('button').forEach(b => {
          b.classList.toggle('active', b.dataset.diff === this.save.difficulty);
        });
      }
    }

    statBar(label, value, max, display) {
      const pct = U.clamp(value / Math.max(0.0001, max) * 100, 2, 100);
      return `<div class="stat-row"><span>${label}</span><div class="stat-bar"><i style="width:${pct}%"></i></div><b>${display}</b></div>`;
    }

    secondaryOptionsFor(def) {
      if (def.category === 'mixed') {
        const shipDef = GameData.getById(def.shipId || 'ship_kartal');
        return GameData.secondaryOptions(shipDef || def);
      }
      return GameData.secondaryOptions(def);
    }

    secondarySelection(def) {
      const options = this.secondaryOptionsFor(def);
      const saved = this.save.secondaries[def.id];
      if (saved && options.some(o => o.id === saved)) return saved;
      if (def.category === 'mixed') {
        const torpedo = options.find(o => o.id === 'torpedo');
        if (torpedo) return torpedo.id;
      }
      return options[0] ? options[0].id : 'none';
    }

    renderSecondaryPicker(def, owned, level) {
      if (!this.el.secondaryPicker) return;
      const options = this.secondaryOptionsFor(def);
      const chosen = this.secondarySelection(def);
      if (this.el.secondaryHeading) {
        this.el.secondaryHeading.textContent = def.category === 'mixed'
          ? 'GEMİ İKİNCİL SİLAHI · F İLE BİNİNCE'
          : 'İKİNCİL SİLAH';
      }
      this.el.secondaryPicker.innerHTML = '';
      for (const opt of options) {
        const btn = document.createElement('button');
        btn.className = 'sec-option' + (opt.id === chosen ? ' active' : '') + (owned ? '' : ' locked');
        const range = opt.weapon ? ` · ${U.fmt(opt.weapon.range)} m` : '';
        btn.innerHTML = `
          <span class="so-key">${opt.id === 'none' ? '—' : 'RMB'}</span>
          <span class="so-info"><b>${opt.label}</b><small>${opt.desc}${range}</small></span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.save.secondaries[def.id] = opt.id;
          this.persist();
          if (window.Audio) window.Audio.click();
          this.renderDetail(def, level);
        });
        this.el.secondaryPicker.appendChild(btn);
      }
    }

    renderUpgrades(def, owned, level) {
      if (!this.el.upgradeList) return;
      const levels = this.save.upgrades[def.id] || {};
      this.el.upgradeList.innerHTML = '';
      for (const track of GameData.UPGRADE_TRACKS) {
        const lvl = Math.min(GameData.UPGRADE_MAX, Number(levels[track.id]) || 0);
        const maxed = lvl >= GameData.UPGRADE_MAX;
        const cost = maxed ? 0 : GameData.upgradeCost(def, track.id, lvl);
        const pips = [];
        for (let i = 0; i < GameData.UPGRADE_MAX; i++) {
          pips.push(`<i class="${i < lvl ? 'on' : ''}"></i>`);
        }
        const row = document.createElement('div');
        row.className = 'upgrade-row';
        row.innerHTML = `
          <div class="upgrade-head"><b>${track.name} · V${lvl + 1}</b><span>V5'E KADAR</span></div>
          <div class="upgrade-pips">${pips.join('')}</div>
          <div class="upgrade-actions">
            <small>${track.desc}</small>
            <button class="upgrade-buy${maxed ? ' max' : ''}" ${(!owned || maxed || this.save.credits < cost) ? 'disabled' : ''}>
              ${maxed ? 'MAKS' : '◆ ' + U.fmt(cost)}
            </button>
          </div>`;
        const btn = row.querySelector('button');
        if (btn && !maxed) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.buyUpgrade(def, track.id);
          });
        }
        this.el.upgradeList.appendChild(row);
      }
    }

    buyUpgrade(def, trackId) {
      if (!this.save.owned.includes(def.id)) {
        this.showToast('Bu aracı önce satın almalısın.', 'warn');
        return;
      }
      const lvl = GameData.upgradeLevel(this.save, def.id, trackId);
      if (lvl >= GameData.UPGRADE_MAX) return;
      const cost = GameData.upgradeCost(def, trackId, lvl);
      if (this.save.credits < cost) {
        this.showToast('Yeterli kredin yok.', 'warn');
        return;
      }
      const track = GameData.UPGRADE_TRACKS.find(t => t.id === trackId);
      this.save.credits -= cost;
      if (!this.save.upgrades[def.id]) this.save.upgrades[def.id] = {};
      this.save.upgrades[def.id][trackId] = lvl + 1;
      this.persist();
      if (window.Audio) window.Audio.purchase();
      this.showToast(`${track ? track.name : 'GELİŞTİRME'} V${lvl + 2} seviyesine yükseltildi.`, 'success');
      this.renderPort();
    }

    renderDetail(def, level) {
      const owned = this.save.owned.includes(def.id);
      const selected = this.save.selected[def.category] === def.id;
      const catVehicles = GameData.getVehicles(def.category);
      const levels = this.save.upgrades[def.id] || {};
      const secondaryId = this.secondarySelection(def);
      const baseEffective = GameData.applyUpgrades(def, levels, def.category === 'mixed' ? undefined : secondaryId);
      const effective = GameData.applyLoadout(baseEffective, GameData.loadoutSelection(this.save, def.id));
      const maxHp = Math.max(...catVehicles.map(v => v.hp));
      const maxSpeed = Math.max(...catVehicles.map(v => v.speed));
      const maxTurn = Math.max(...catVehicles.map(v => v.turn));
      const maxRange = Math.max(...catVehicles.map(v => v.weapons.primary.range));
      const maxAlpha = Math.max(...catVehicles.map(v => v.weapons.primary.damage * v.weapons.primary.count));
      const tierLevel = GameData.TIER_LEVEL[def.tier];
      const levelOk = level >= tierLevel;
      const affordable = this.save.credits >= def.price;

      if (this.el.previewTier) this.el.previewTier.textContent = 'T' + def.tier;
      if (this.el.previewName) this.el.previewName.textContent = def.name;
      if (this.el.previewModel) this.el.previewModel.textContent = def.model;
      if (this.el.previewRole) this.el.previewRole.textContent = def.role;
      if (this.el.previewDesc) this.el.previewDesc.textContent = def.desc;
      if (this.el.previewTags) {
        this.el.previewTags.innerHTML = def.tags.map(t => `<span>${t}</span>`).join('');
      }

      if (this.el.skinSwatches) {
        const skins = GameData.SKINS[def.category];
        const chosen = this.save.skins[def.id] || 'std';
        this.el.skinSwatches.innerHTML = '';
        for (const s of skins) {
          const b = document.createElement('button');
          b.className = 'swatch' + (s.id === chosen ? ' active' : '') + (owned ? '' : ' faded');
          b.title = s.name;
          b.style.background = `linear-gradient(135deg, ${s.hull} 0 55%, ${s.accent} 56% 70%, ${s.deck} 71% 100%)`;
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            this.save.skins[def.id] = s.id;
            this.persist();
            if (window.Audio) window.Audio.click();
            this.renderDetail(def, level);
          });
          this.el.skinSwatches.appendChild(b);
        }
      }

      if (this.el.statList) {
        const prim = effective.weapons.primary;
        const statCat = GameData.CATEGORIES[def.category === 'mixed' ? 'tanks' : def.category];
        this.el.statList.innerHTML = [
          this.statBar('DAYANIKLILIK', effective.hp, maxHp, U.fmt(effective.hp) + ' HP'),
          this.statBar('AZAMİ HIZ', effective.speed, maxSpeed, Math.round(effective.speed / statCat.speedDiv) + ' ' + statCat.unit),
          this.statBar('MANEVRA', effective.turn, maxTurn, effective.turn.toFixed(2)),
          this.statBar('ZIRH', effective.armor, 0.45, '%' + Math.round(effective.armor * 100)),
          this.statBar('MENZİL', prim.range, maxRange, U.fmt(prim.range) + ' m'),
          this.statBar('SALVO HASARI', prim.damage * prim.count, maxAlpha, U.fmt(prim.damage * prim.count))
        ].join('');
      }

      if (this.el.weaponList) {
        const rows = [];
        const kindLabel = (k) => k === 'gun' ? 'ANA TOP' : k === 'mg' ? 'MAKİNELİ' : k === 'torpedo' ? 'TORPİDO' : k === 'bomb' ? 'BOMBA' : k === 'rocket' ? 'ROKET' : k === 'auto' ? 'OTOMATİK' : k.toUpperCase();
        const add = (w, slot) => {
          if (!w) return;
          rows.push(`<div class="weapon-row">
            <span class="w-slot">${slot}</span>
            <div class="w-info"><b>${w.name}</b><small>${kindLabel(w.kind)} · ${U.fmt(w.range)} m · ${w.reload.toFixed(1)} sn</small></div>
            <span class="w-dmg">${U.fmt(w.damage)}${w.count > 1 ? '×' + w.count : ''}</span>
          </div>`);
        };
        add(effective.weapons.primary, 'LMB');
        add(effective.weapons.secondary, 'RMB');
        if (effective.weapons.auto) add(effective.weapons.auto, 'OTO');
        this.el.weaponList.innerHTML = rows.join('');
      }

      this.renderSecondaryPicker(def, owned, level);
      this.renderUpgrades(def, owned, level);

      if (this.el.ownershipBox) {
        if (owned) {
          this.el.ownershipBox.innerHTML = `
            <div class="own-status owned">SAHİPSİN</div>
            <p>${selected ? 'Bu araç aktif filo seçimin.' : 'Filo seçimine eklemek için SEÇ butonunu kullan.'}</p>
            <div class="own-meta"><span>KADEME ${def.tier}</span><span>${GameData.CATEGORIES[def.category].label}</span></div>`;
        } else {
          this.el.ownershipBox.innerHTML = `
            <div class="own-status ${levelOk ? 'buyable' : 'locked'}">${levelOk ? 'SATIN ALINABİLİR' : 'KİLİTLİ'}</div>
            <p>${levelOk ? 'Kredi ile filoya kat. Tüm modeller savaşta kullanılabilir.' : `Bu model için Seviye ${tierLevel} gerekiyor. Şu an Seviye ${level}.`}</p>
            <div class="own-meta"><span>FİYAT ◆ ${U.fmt(def.price)}</span><span>SEVİYE ${tierLevel}</span></div>`;
        }
      }

      this.renderCompanyBox();

      if (this.el.btnBuy) {
        if (owned) {
          this.el.btnBuy.textContent = selected ? 'SEÇİLİ' : 'SEÇ';
          this.el.btnBuy.disabled = selected;
          this.el.btnBuy.className = 'btn btn-buy' + (selected ? ' active' : '');
        } else if (!levelOk) {
          this.el.btnBuy.textContent = `SEVİYE ${tierLevel} GEREKLİ`;
          this.el.btnBuy.disabled = true;
          this.el.btnBuy.className = 'btn btn-buy';
        } else {
          this.el.btnBuy.textContent = `SATIN AL · ◆ ${U.fmt(def.price)}`;
          this.el.btnBuy.disabled = !affordable;
          this.el.btnBuy.className = 'btn btn-buy' + (affordable ? '' : ' disabled');
        }
      }
      if (this.el.btnBattle) {
        this.el.btnBattle.disabled = !owned;
        this.el.btnBattle.innerHTML = owned
          ? 'SAVAŞA ÇIK <span>▶</span>'
          : 'ÖNCE ARACI SEÇ';
      }
    }

    renderCompanyBox() {
      const box = this.el.companyBox;
      if (!box) return;
      const n = this.save.companies;
      const max = GameData.COMPANY_MAX || 6;
      const cost = GameData.companyCost(n);
      let pips = '';
      for (let i = 0; i < max; i++) pips += `<i class="${i < n ? 'on' : ''}"></i>`;
      const canBuy = n < max && this.save.credits >= cost;
      box.innerHTML = `
        <div class="company-head"><span>BÖLÜK</span><b>${n} / ${max}</b></div>
        <div class="company-pips">${pips}</div>
        <p class="company-desc">Müttefik bölük sayısı. Her bölük savaşta ek bir tim getirir.</p>
        <button class="company-buy" data-buy-company ${canBuy ? '' : 'disabled'}>
          ${n >= max ? 'MAKSİMUM BÖLÜK' : `BÖLÜK EKLE · ◆ ${U.fmt(cost)}`}
        </button>`;
      const btn = box.querySelector('[data-buy-company]');
      if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); this.buyCompany(); });
    }

    buyCompany() {
      const n = this.save.companies;
      if (n >= (GameData.COMPANY_MAX || 6)) return;
      const cost = GameData.companyCost(n);
      if (this.save.credits < cost) { this.showToast('Yetersiz kredi.', 'warn'); return; }
      this.save.credits -= cost;
      this.save.companies = n + 1;
      this.persist();
      if (window.Audio) window.Audio.click();
      this.renderPort();
    }

    onBuy() {
      const def = GameData.getById(this.previewId);
      if (!def) return;
      if (this.save.owned.includes(def.id)) {
        this.save.selected[def.category] = def.id;
        this.category = def.category;
        this.persist();
        if (window.Audio) window.Audio.click();
        this.renderPort();
        return;
      }
      const level = this.level();
      const tierLevel = GameData.TIER_LEVEL[def.tier];
      if (level < tierLevel) {
        this.showToast(`Seviye ${tierLevel} gerekiyor.`, 'warn');
        return;
      }
      if (this.save.credits < def.price) {
        this.showToast('Yeterli kredin yok.', 'warn');
        return;
      }
      this.save.credits -= def.price;
      this.save.owned.push(def.id);
      this.save.selected[def.category] = def.id;
      if (!this.save.skins[def.id]) this.save.skins[def.id] = 'std';
      this.persist();
      if (window.Audio) window.Audio.purchase();
      this.showToast(`${def.name} filoya katıldı.`, 'success');
      this.renderPort();
    }

    /* ------------------------------------------------------------------ */
    startBattle(extra) {
      if (this.battle) return;
      extra = extra || {};
      const def = GameData.getById(extra.defId || this.previewId);
      if (!def) return;
      const bypassOwn = !!(extra.mission || extra.net || extra.customMap);
      if (!bypassOwn && !this.save.owned.includes(def.id)) {
        this.showToast('Önce bir araç seçmelisin.', 'warn');
        return;
      }
      this.currentDefId = def.id;
      if (this.save.owned.includes(def.id)) {
        this.save.selected[def.category] = def.id;
        this.persist();
      }
      this.lastExtra = extra;
      this.closeModal();
      const hud = $('battleHud');
      if (hud) hud.classList.remove('hidden');
      this.showScreen('battle');
      if (window.Audio) window.Audio.setMuted(!this.save.sound);
      setTimeout(() => {
        if (this.screen !== 'battle') return;
        try {
          const cfg = {
            canvas: $('battleCanvas'),
            category: def.category,
            def,
            skinId: this.save.skins[def.id] || 'std',
            upgrades: this.save.upgrades[def.id] || {},
            secondaryId: this.secondarySelection(def),
            loadout: GameData.loadoutSelection(this.save, def.id),
            abilities: this.save.abilities,
            companies: extra.companies || this.save.companies,
            difficulty: this.save.difficulty,
            mission: extra.mission || null,
            customMap: extra.customMap || null,
            onEnd: (summary) => this.finishBattle(summary),
            onLeave: () => this.leaveBattle()
          };
          if (extra.net) {
            cfg.netRole = extra.net.role;
            cfg.session = extra.net.session;
            cfg.netRoster = extra.net.roster;
            cfg.myNetId = extra.net.myId;
            cfg.playerName = extra.net.name || 'KOMUTAN';
          }
          if (extra.net && extra.net.role === 'host' && extra.net.session) {
            extra.net.session.send({
              type: 'start',
              config: {
                category: def.category, defId: def.id,
                difficulty: this.save.difficulty, companies: this.save.companies,
                roster: extra.net.roster
              }
            });
          }
          this.battle = new Battle(cfg);
        } catch (err) {
          console.error(err);
          this.showToast('Savaş başlatılamadı: ' + err.message, 'warn');
          this.showScreen('port');
        }
      }, 70);
    }

    finishBattle(summary) {
      if (!summary) return;
      const diff = GameData.DIFFICULTY[summary.difficultyKey] || GameData.DIFFICULTY.normal;
      const mult = diff.reward;
      const base = summary.victory ? 1800 : summary.draw ? 950 : 800;
      let credits = Math.round((base + summary.kills * 220 + summary.captures * 420 + summary.damage * 0.16) * mult);
      let xp = Math.round(((summary.victory ? 430 : summary.draw ? 270 : 220) + summary.kills * 80 + summary.captures * 100 + summary.damage * 0.055) * mult);
      let missionBonus = null;
      if (summary.missionId) {
        const m = GameData.missionById(summary.missionId);
        const prev = this.save.missions[summary.missionId];
        const firstTime = summary.victory && !(prev && prev.done);
        if (m) {
          if (summary.victory) {
            const bCredits = Math.round((m.reward || 0) * (firstTime ? 1 : 0.4));
            const bXp = Math.round((m.xp || 0) * (firstTime ? 1 : 0.4));
            credits += bCredits;
            xp += bXp;
            this.save.missions[m.id] = Object.assign({}, prev || {}, { done: true, best: Math.max((prev && prev.best) || 0, summary.score || 0) });
            missionBonus = firstTime ? { name: m.name, credits: bCredits, xp: bXp, first: true } : { name: m.name, credits: bCredits, xp: bXp, first: false };
          }
        }
      }
      const beforeLevel = this.level();
      this.save.credits += credits;
      this.save.xp += xp;
      this.save.stats.battles++;
      if (summary.victory) this.save.stats.wins++;
      this.save.stats.kills += summary.kills;
      this.save.stats.damage += summary.damage;
      this.save.stats.captures += summary.captures;
      if (summary.replay) this.storeReplay(summary.replay);
      this.persist();
      const afterLevel = this.level();
      this.lastResult = {
        summary, credits, xp, leveledUp: afterLevel > beforeLevel, newLevel: afterLevel,
        missionBonus, firstTimeMission: !!(missionBonus && missionBonus.first)
      };
      if (this.battle) {
        this.battle.destroy();
        this.battle = null;
      }
      this.showScreen('result');
      this.renderResult();
    }

    leaveBattle() {
      this.battle = null;
      this.showScreen('port');
      this.showToast('Savaştan ayrıldın. Bu maç için ödül yok.', 'warn');
    }

    renderResult() {
      if (!this.lastResult) return;
      const r = this.lastResult;
      const s = r.summary;
      const draw = s.draw;
      const win = s.victory;
      if (this.el.resultKicker) this.el.resultKicker.textContent = draw ? 'OPERASYON SONUÇLANDI' : win ? 'OPERASYON BAŞARILI' : 'OPERASYON BAŞARISIZ';
      if (this.el.resultTitle) {
        this.el.resultTitle.textContent = draw ? 'BERABERE' : win ? 'ZAFER' : 'MAĞLUBİYET';
        this.el.resultTitle.className = 'result-title ' + (draw ? 'draw' : win ? 'victory' : 'defeat');
      }
      const diff = GameData.DIFFICULTY[s.difficultyKey] || GameData.DIFFICULTY.normal;
      if (this.el.resultSub) {
        this.el.resultSub.textContent = `${s.vehicleFull} · ${GameData.CATEGORIES[s.category].title} · ${diff.label} · ${U.formatTime(s.duration)}`;
      }
      if (this.el.resultStats) {
        const acc = U.clamp(s.accuracy, 0, 1);
        const stats = [
          ['AVLAR', s.kills], ['KAYIPLAR', s.deaths], ['HASAR', U.fmt(s.damage)],
          ['BÖLGE', s.captures], ['İSABET', '%' + Math.round(acc * 100)], ['SKOR', U.fmt(s.score)]
        ];
        this.el.resultStats.innerHTML = stats.map(([k, v]) =>
          `<div class="rs-item"><span>${k}</span><b>${v}</b></div>`).join('');
      }
      if (this.el.rewardBox) {
        const levelLine = r.leveledUp
          ? `<div class="levelup">SEVİYE ATLADIN → <b>${r.newLevel}</b></div>` : '';
        const missionLine = r.missionBonus
          ? `<div class="reward-row mission-reward"><span>GÖREV ÖDÜLÜ · ${r.missionBonus.name}${r.missionBonus.first ? ' (İLK TAMAMLAMA)' : ''}</span><b class="reward-credit">+◆ ${U.fmt(r.missionBonus.credits)}</b></div>` : '';
        const replayLine = s.replay ? `<div class="reward-row"><span>SAVAŞ KAYDI</span><b>KAYITLAR'A EKLENDİ</b></div>` : '';
        this.el.rewardBox.innerHTML = `
          ${missionLine}
          <div class="reward-row"><span>KREDİ ÖDÜLÜ</span><b class="reward-credit">◆ ${U.fmt(r.credits)}</b></div>
          <div class="reward-row"><span>TECRÜBE</span><b class="reward-xp">+${U.fmt(r.xp)} XP</b></div>
          ${replayLine}
          ${levelLine}`;
      }
    }

    /* ------------------------------------------------------------------ */
    openModal(html, options) {
      if (!this.el.modalLayer || !this.el.modalContent) return;
      options = options || {};
      if (this._replayRaf) { cancelAnimationFrame(this._replayRaf); this._replayRaf = null; }
      this._rpv = null;
      this.el.modalContent.className = 'modal-card ' + (options.className || '');
      this.el.modalContent.innerHTML = html;
      this.el.modalLayer.classList.remove('hidden');
      this.updateSoundIcons();
      const closeBtn = this.el.modalContent.querySelector('[data-close]');
      if (closeBtn) closeBtn.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); });
      if (options.bind) options.bind(this.el.modalContent);
    }

    closeModal() {
      if (this._replayRaf) { cancelAnimationFrame(this._replayRaf); this._replayRaf = null; }
      this._rpv = null;
      clearInterval(this._mpPingTimer);
      this._mpPingTimer = null;
      this._mpLobbyGuest = false;
      if (this.mpSession) {
        const s = this.mpSession;
        this.mpSession = null;
        if (!this._mpKeepSession) {
          try { s.leave(); } catch (e) { /* no-op */ }
        }
      }
      this._mpKeepSession = false;
      if (this.el.modalLayer) this.el.modalLayer.classList.add('hidden');
    }

    openHelp() {
      const html = `
        <div class="modal-head">
          <div><span class="modal-kicker">KOMUTAN EL KİTABI</span><h3>NASIL OYNANIR?</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="help-grid">
          <div class="help-block">
            <h4>KONTROLLER</h4>
            <div class="key-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>Hareket / dümen</span></div>
            <div class="key-row"><kbd>SOL TIK</kbd><span>Ana batarya</span></div>
            <div class="key-row"><kbd>SAĞ TIK</kbd><span>Torpido / roket / bomba</span></div>
            <div class="key-row"><kbd>Q</kbd><span>Onarım ekibi (hasar + modül)</span></div>
            <div class="key-row"><kbd>E</kbd><span>Makine gücü</span></div>
            <div class="key-row"><kbd>X</kbd><span>İkincil silah değiştir / mermi tipi</span></div>
            <div class="key-row"><kbd>1</kbd>–<kbd>5</kbd><span>Yetenekler: topçu, duman, İHA, hava akını, mayın</span></div>
            <div class="key-row"><kbd>G</kbd> <kbd>H</kbd> <kbd>R</kbd><span>Komutan emri: taarruz / mevzide kal / emirleri iptal</span></div>
            <div class="key-row"><kbd>MİNİ HARİTA</kbd><span>Sol tık: tim seç · çift tık: taarruz noktası</span></div>
            <div class="key-row"><kbd>TEKERLEK</kbd><span>Kamera zoom</span></div>
            <div class="key-row"><kbd>TAB</kbd><span>Skor tablosu</span></div>
            <div class="key-row"><kbd>ESC</kbd><span>Duraklat</span></div>
          </div>
          <div class="help-block">
            <h4>OPERASYON</h4>
            <p><b>A · B · C</b> bölgelerini ele geçir. Bölgede tek başına kalınca ilerleme artar. Her ele geçirilen bölge düşmanın taktik puanını sürekli eritir.</p>
            <p>Takım puanı <b>500</b>. Her ölüm ve her tutulan bölge puan kaybettirir. Süre biterse puanı yüksek taraf kazanır.</p>
            <p>Şehir ve köyler bağlı oldukları bölgeyle birlikte el değiştirir. Bayrakları izle.</p>
          </div>
          <div class="help-block">
            <h4>YENİ SİSTEMLER</h4>
            <p><b>Yetenekler:</b> Limanda <b>YETENEKLER</b> ekranından krediyle açılır (SV. 1-3). Savaşta <b>1-5</b> tuşlarıyla imlecin olduğu noktaya kullanılır; seviye arttıkça bekleme süresi kısalır.</p>
            <p><b>Komutan katmanı:</b> Mini haritadan bir tim seç, sonra <b>TAARRUZ / İLERLE / MEVZİ / GERİ ÇEKİL</b> butonlarıyla veya haritaya çift tıklayarak emir ver. Emir vermezsen tüm birlikler serbest kalır.</p>
            <p><b>Hava ve gece:</b> Yağmur, sis, kar ve gece görüşü düşürür; nişan hatası artar. Düşman binası yıkılınca enkaz kalır ve artık siper olmaz.</p>
            <p><b>Donanım:</b> Limanda <b>DONANIM</b> ekranından mermi (AP/HE), zırh (reaktif/hafif) ve motor (turbo/jiroskop) seç.</p>
            <p><b>Kampanya, editör, kayıtlar, çok oyunculu:</b> Ana menüden ulaşılır. Çok oyunculuda aynı tarayıcı sekmeleri anında oynanır; farklı bilgisayarlar için <b>server/server.py</b> (veya server.js) relay sunucusunu çalıştırıp adresini yaz.</p>
          </div>
          <div class="help-block">
            <h4>MODÜL HASARI</h4>
            <p>Her araçta <b>motor, dümen/palet, batarya ve cephane</b> ayrı hasar alır. Vurulan modül performansı düşürür, tamamen kırılırsa işlevini kaybeder.</p>
            <p><b>Q</b> onarımı hem gövdeyi hem modülleri onarır. Cephane hasarı yeniden doldurma süresini uzatır; motor hasarı hızını keser.</p>
          </div>
          <div class="help-block">
            <h4>TAKTİK İPUÇLARI</h4>
            <p>Zırhlı ve tanklarda yan taraftan değil, açı vererek yaklaş. Torpidoları yakın mesafede ve geniş açıyla at.</p>
            <p>Hedefin üzerine gelince nişangâhta <b>önleme noktası</b> belirir. Hareket eden hedefe boşluğu bırakarak ateş et.</p>
            <p>Kendi üssüne yakın oyna, hasar aldığında geri çekil ve onarımı bekle.</p>
          </div>
        </div>
        <div class="modal-foot"><button class="btn btn-primary" data-close>ANLAŞILDI</button></div>`;
      this.openModal(html, { className: 'modal-help' });
    }

    /* ------------------------------------------------------------------ */
    /* BECERİ AĞACI (AKTİF YETENEKLER)                                    */
    /* ------------------------------------------------------------------ */
    openAbilities() {
      const build = () => {
        const rows = GameData.ABILITIES.map(a => {
          const lvl = GameData.abilityLevel(this.save, a.id);
          const maxed = lvl >= GameData.ABILITY_MAX;
          const cost = maxed ? 0 : GameData.abilityCost(a.id, lvl);
          const cd = Math.round(a.cooldown * (1 - Math.min(0.35, lvl * 0.09)) * 10) / 10;
          const pips = Array.from({ length: GameData.ABILITY_MAX }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
          return `<div class="tech-card ${lvl > 0 ? 'unlocked' : ''}">
            <div class="tc-icon">${a.icon}</div>
            <div class="tc-main">
              <div class="tc-title"><b>${a.name}</b><span class="tc-key">TUŞ ${a.key}</span><span class="tc-lvl">SV. ${lvl}/${GameData.ABILITY_MAX}</span></div>
              <p>${a.desc}</p>
              <div class="tc-meta"><div class="tc-pips">${pips}</div><span>Bekleme süresi: ${cd} sn</span></div>
            </div>
            <button class="tc-buy" data-ab="${a.id}" ${maxed || this.save.credits < cost ? 'disabled' : ''}>${maxed ? 'MAKSİMUM' : 'GELİŞTİR · ◆ ' + U.fmt(cost)}</button>
          </div>`;
        }).join('');
        this.openModal(`
          <div class="modal-head">
            <div><span class="modal-kicker">KOMUTAN AKADEMİSİ</span><h3>YETENEK AĞACI</h3></div>
            <button class="modal-close" data-close>✕</button>
          </div>
          <div class="modal-scroll tech-list">${rows}</div>
          <div class="modal-foot">
            <span class="muted">Kredi: ◆ ${U.fmt(this.save.credits)} · Savaşta 1-5 tuşlarıyla kullanılır</span>
            <button class="btn btn-ghost" data-close>KAPAT</button>
          </div>`, {
          className: 'modal-tech',
          bind: (root) => {
            root.querySelectorAll('[data-ab]').forEach(btn => {
              btn.addEventListener('click', () => this.buyAbility(btn.dataset.ab, build));
            });
            root.querySelectorAll('[data-close]').forEach(b => {
              b.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); });
            });
          }
        });
      };
      build();
    }

    buyAbility(id, rebuild) {
      const lvl = GameData.abilityLevel(this.save, id);
      if (lvl >= GameData.ABILITY_MAX) return;
      const cost = GameData.abilityCost(id, lvl);
      if (this.save.credits < cost) { this.showToast('Yeterli kredin yok.', 'warn'); return; }
      this.save.credits -= cost;
      this.save.abilities[id] = lvl + 1;
      this.persist();
      if (window.Audio) window.Audio.purchase();
      const a = GameData.ABILITIES.find(x => x.id === id);
      this.showToast(`${a ? a.name : id} SV.${lvl + 1} açıldı.`, 'success');
      this.renderPortWallet();
      if (rebuild) rebuild();
    }

    /* ------------------------------------------------------------------ */
    /* ARAÇ DONANIMI (MERMİ / ZIRH / MOTOR)                               */
    /* ------------------------------------------------------------------ */
    openLoadout(defId) {
      const def = GameData.getById(defId || this.previewId);
      if (!def) return;
      const sel = GameData.loadoutSelection(this.save, def.id);
      const trackTitles = {
        shell: ['MERMİ TİPİ', 'Ana top mermisi: delici veya patlayıcı'],
        armor: ['ZIRH PAKETİ', 'Koruma ile hız arasındaki denge'],
        engine: ['MOTOR AYARI', 'Sürat veya manevra odaklı ayar']
      };
      const secHtml = Object.keys(GameData.LOADOUTS).map(track => {
        const options = GameData.LOADOUTS[track].map(o => `
          <button class="lo-opt ${sel[track] === o.id ? 'active' : ''}" data-track="${track}" data-id="${o.id}">
            <b>${o.name}</b><small>${o.desc}</small>
          </button>`).join('');
        return `<div class="lo-group">
          <div class="lo-head"><b>${trackTitles[track][0]}</b><span>${trackTitles[track][1]}</span></div>
          <div class="lo-opts">${options}</div>
        </div>`;
      }).join('');
      this.openModal(`
        <div class="modal-head">
          <div><span class="modal-kicker">${def.model}</span><h3>DONANIM · ${def.name}</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-scroll loadout-body">
          <p class="lo-note">Seçimler bu araç için kaydedilir ve savaşta doğrudan uygulanır. Limanda farklı bir araç seçip tekrar DONANIM'a basabilirsin.</p>
          ${secHtml}
        </div>
        <div class="modal-foot">
          <span class="muted">Balistik farklar: AP daha yüksek hasar, HE alan hasarı, reaktif zırh koruma, turbo sürat.</span>
          <button class="btn btn-ghost" data-close>KAPAT</button>
        </div>`, {
        className: 'modal-loadout',
        bind: (root) => {
          root.querySelectorAll('.lo-opt').forEach(btn => {
            btn.addEventListener('click', () => {
              const track = btn.dataset.track, id = btn.dataset.id;
              if (!this.save.loadouts[def.id]) this.save.loadouts[def.id] = { shell: 'std', armor: 'std', engine: 'std' };
              this.save.loadouts[def.id][track] = id;
              this.persist();
              if (window.Audio) window.Audio.click();
              root.querySelectorAll(`.lo-opt[data-track="${track}"]`).forEach(b => b.classList.toggle('active', b === btn));
              if (this.screen === 'port') this.renderPort();
            });
          });
          root.querySelectorAll('[data-close]').forEach(b => {
            b.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); });
          });
        }
      });
    }

    /* ------------------------------------------------------------------ */
    /* KAMPANYA / GÖREVLER                                                */
    /* ------------------------------------------------------------------ */
    openCampaign() {
      const missions = GameData.MISSIONS;
      const cards = missions.map((m, i) => {
        const st = this.save.missions[m.id] || {};
        const prev = i > 0 ? this.save.missions[missions[i - 1].id] : null;
        const locked = i > 0 && !(prev && prev.done);
        const vehicle = GameData.getById(m.vehicle);
        const typeLabel = m.type === 'capture' ? `${m.target} BÖLGE ELE GEÇİR`
          : m.type === 'capture_all' ? `TÜM BÖLGELERİ AL (${m.target})`
          : m.type === 'eliminate' ? `${m.target} DÜŞMAN YOK ET`
          : `${m.target} SN DAYAN`;
        return `<div class="camp-card ${st.done ? 'done' : ''} ${locked ? 'locked' : ''}">
          <div class="cc-index">${String(i + 1).padStart(2, '0')}</div>
          <div class="cc-main">
            <div class="cc-title"><b>${m.name}</b>${st.done ? '<span class="cc-badge done">✓ TAMAMLANDI</span>' : locked ? '<span class="cc-badge lock">KİLİTLİ</span>' : '<span class="cc-badge open">AÇIK</span>'}</div>
            <p>${m.desc}</p>
            <div class="cc-meta">
              <span>HEDEF: ${typeLabel}</span>
              <span>ARAÇ: ${vehicle ? vehicle.name : m.vehicle}</span>
              <span>SÜRE: ${U.formatTime(m.time)}</span>
              <span>ÖDÜL: ◆ ${U.fmt(m.reward)} · ${U.fmt(m.xp)} XP</span>
            </div>
          </div>
          <button class="btn btn-battle cc-start" data-mission="${m.id}" ${locked ? 'disabled' : ''}>${st.done ? 'TEKRAR OYNA' : 'BAŞLAT'} ▶</button>
        </div>`;
      }).join('');
      const doneCount = missions.filter(m => (this.save.missions[m.id] || {}).done).length;
      this.openModal(`
        <div class="modal-head">
          <div><span class="modal-kicker">ÇELİK HAREKÂTI · ${doneCount}/${missions.length} TAMAM</span><h3>KAMPANYA</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-scroll camp-list">${cards}</div>
        <div class="modal-foot">
          <span class="muted">Görevler sırayla açılır. İlk tamamlamada tam ödül, tekrarda %40 ödül verilir.</span>
          <button class="btn btn-ghost" data-close>KAPAT</button>
        </div>`, {
        className: 'modal-campaign',
        bind: (root) => {
          root.querySelectorAll('[data-mission]').forEach(btn => {
            btn.addEventListener('click', () => {
              const m = GameData.missionById(btn.dataset.mission);
              if (!m) return;
              if (window.Audio) window.Audio.click();
              this.closeModal();
              this.startBattle({ mission: m, defId: m.vehicle });
            });
          });
          root.querySelectorAll('[data-close]').forEach(b => {
            b.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); });
          });
        }
      });
    }

    /* ------------------------------------------------------------------ */
    /* HARİTA EDİTÖRÜ                                                     */
    /* ------------------------------------------------------------------ */
    openEditor(loadName) {
      const toolDefs = [
        ['zone', '⬤ BÖLGE'], ['building', '▦ BİNA'], ['tree', '♣ AĞAÇ'],
        ['spawnBlue', '▲ MAVİ ÜS'], ['spawnRed', '▲ KIRMIZI ÜS'], ['erase', '✕ SİL']
      ];
      let ed;
      if (loadName && this.save.customMaps[loadName]) {
        const src = JSON.parse(JSON.stringify(this.save.customMaps[loadName]));
        ed = {
          tool: 'zone', name: loadName,
          zones: src.zones || [], buildings: src.buildings || [], trees: src.trees || [],
          spawnBlue: src.spawnBlue || { x: 1100, y: 4800 }, spawnRed: src.spawnRed || { x: 4900, y: 1200 }
        };
      } else {
        ed = {
          tool: 'zone', name: 'HARİTA ' + (Object.keys(this.save.customMaps).length + 1),
          zones: [{ id: 'A', x: 1700, y: 3000 }, { id: 'B', x: 3000, y: 3000 }, { id: 'C', x: 4300, y: 3000 }],
          buildings: [], trees: [],
          spawnBlue: { x: 1100, y: 4800 }, spawnRed: { x: 4900, y: 1200 }
        };
      }
      this.editor = ed;
      const savedList = () => {
        const names = Object.keys(this.save.customMaps);
        if (!names.length) return '<span class="muted">Henüz kayıtlı harita yok.</span>';
        return names.map(n => `<div class="ed-saved-row"><b>${n}</b>
          <button data-ed-action="play" data-name="${n}">SAVAŞ ▶</button>
          <button data-ed-action="load" data-name="${n}">DÜZENLE</button>
          <button data-ed-action="del" data-name="${n}">SİL</button></div>`).join('');
      };
      const html = `
        <div class="modal-head">
          <div><span class="modal-kicker">SAHA TASARIMCISI · 6000 × 6000</span><h3>HARİTA EDİTÖRÜ</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="ed-layout">
          <div class="ed-main">
            <div class="ed-tools">${toolDefs.map(([id, label]) => `<button data-tool="${id}" class="${ed.tool === id ? 'active' : ''}">${label}</button>`).join('')}</div>
            <canvas id="edCanvas" width="460" height="460"></canvas>
            <div class="ed-hint">Haritaya tıklayarak seçili öğeyi yerleştir. Bölge en fazla 5 adet (A-E).</div>
          </div>
          <div class="ed-side">
            <label class="ed-name">HARİTA ADI <input id="edName" maxlength="18" value="${ed.name}"></label>
            <div class="ed-stats" id="edStats"></div>
            <div class="ed-actions">
              <button id="edClear" class="btn btn-ghost">TEMİZLE</button>
              <button id="edSave" class="btn btn-primary">KAYDET</button>
              <button id="edPlay" class="btn btn-battle">SAVAŞA ÇIK ▶</button>
            </div>
            <h4>KAYITLI HARİTALAR</h4>
            <div id="edSaved" class="ed-saved">${savedList()}</div>
          </div>
        </div>`;
      this.openModal(html, {
        className: 'modal-editor',
        bind: (root) => {
          const canvas = root.querySelector('#edCanvas');
          const ctx = canvas.getContext('2d');
          const WSIZE = 460, WORLD = 6000;
          const draw = () => {
            const edd = this.editor;
            if (!edd) return;
            const g = ctx.createLinearGradient(0, 0, 0, WSIZE);
            g.addColorStop(0, '#243322'); g.addColorStop(1, '#1a2619');
            ctx.fillStyle = g; ctx.fillRect(0, 0, WSIZE, WSIZE);
            ctx.strokeStyle = 'rgba(200,230,200,0.07)'; ctx.lineWidth = 1;
            for (let i = 1; i < 10; i++) {
              const p = i * WSIZE / 10;
              ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, WSIZE); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(WSIZE, p); ctx.stroke();
            }
            const s = WSIZE / WORLD;
            for (const z of edd.zones) {
              ctx.beginPath();
              ctx.arc(z.x * s, z.y * s, 280 * s, 0, U.TAU);
              ctx.fillStyle = 'rgba(255,209,102,0.16)'; ctx.fill();
              ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
              ctx.fillStyle = '#ffe9b0'; ctx.font = 'bold 16px Bahnschrift, sans-serif';
              ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(z.id || '?', z.x * s, z.y * s);
            }
            for (const t of edd.trees) {
              ctx.beginPath(); ctx.arc(t.x * s, t.y * s, 4, 0, U.TAU);
              ctx.fillStyle = '#3f6a35'; ctx.fill();
            }
            for (const b of edd.buildings) {
              ctx.fillStyle = '#b3a68c'; ctx.strokeStyle = '#5f5546'; ctx.lineWidth = 1.5;
              const bw = (b.w || 46) * s, bh = (b.h || 46) * s;
              ctx.fillRect(b.x * s - bw / 2, b.y * s - bh / 2, bw, bh);
              ctx.strokeRect(b.x * s - bw / 2, b.y * s - bh / 2, bw, bh);
            }
            const drawSpawn = (sp, color, label) => {
              const x = sp.x * s, y = sp.y * s;
              ctx.save(); ctx.translate(x, y);
              ctx.fillStyle = color;
              ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, 9); ctx.lineTo(-10, 9); ctx.closePath(); ctx.fill();
              ctx.font = 'bold 11px Bahnschrift, sans-serif'; ctx.textAlign = 'center';
              ctx.fillText(label, 0, 22);
              ctx.restore();
            };
            drawSpawn(edd.spawnBlue, '#4ab7ff', 'MAVİ ÜS');
            drawSpawn(edd.spawnRed, '#ff6a5a', 'KIRMIZI ÜS');
            const st = root.querySelector('#edStats');
            if (st) st.innerHTML = `<span>BÖLGE: <b>${edd.zones.length}/5</b></span><span>BİNA: <b>${edd.buildings.length}</b></span><span>AĞAÇ: <b>${edd.trees.length}</b></span>`;
          };
          const bindSaved = () => {
            const saved = root.querySelector('#edSaved');
            if (saved) saved.innerHTML = savedList();
            if (saved) saved.querySelectorAll('[data-ed-action]').forEach(btn => {
              btn.addEventListener('click', () => {
                const name = btn.dataset.name, act = btn.dataset.edAction;
                if (act === 'load') { this.closeModal(); this.openEditor(name); return; }
                if (act === 'del') { delete this.save.customMaps[name]; this.persist(); bindSaved(); return; }
                if (act === 'play') {
                  const spec = this.save.customMaps[name];
                  if (!spec) return;
                  this.closeModal();
                  this.startBattle(this.customBattleExtra(spec));
                }
              });
            });
          };
          const saveCurrent = () => {
            const nameEl = root.querySelector('#edName');
            const name = (nameEl && nameEl.value.trim()) || ed.name || 'HARİTA';
            this.editor.name = name;
            this.save.customMaps[name] = {
              name, zones: JSON.parse(JSON.stringify(this.editor.zones)),
              buildings: JSON.parse(JSON.stringify(this.editor.buildings)),
              trees: JSON.parse(JSON.stringify(this.editor.trees)),
              spawnBlue: Object.assign({}, this.editor.spawnBlue),
              spawnRed: Object.assign({}, this.editor.spawnRed)
            };
            this.persist();
            this.showToast(`"${name}" kaydedildi.`, 'success');
            bindSaved();
            return name;
          };
          canvas.addEventListener('click', (e) => {
            const r = canvas.getBoundingClientRect();
            const wx = U.clamp((e.clientX - r.left) / r.width, 0, 1) * WORLD;
            const wy = U.clamp((e.clientY - r.top) / r.height, 0, 1) * WORLD;
            const edd = this.editor;
            const tool = edd.tool;
            const sx = wx, sy = wy;
            if (tool === 'zone') {
              if (edd.zones.length >= 5) { this.showToast('En fazla 5 bölge yerleştirilebilir.', 'warn'); return; }
              const used = edd.zones.map(z => z.id);
              const id = ['A', 'B', 'C', 'D', 'E'].find(c => !used.includes(c)) || 'Z';
              edd.zones.push({ id, x: Math.round(sx), y: Math.round(sy) });
            } else if (tool === 'building') {
              if (edd.buildings.length >= 90) { this.showToast('Bina sınırı doldu.', 'warn'); return; }
              const w = 34 + Math.random() * 44, h = 34 + Math.random() * 44;
              edd.buildings.push({ x: Math.round(Math.max(120, Math.min(WORLD - 120, sx))), y: Math.round(Math.max(120, Math.min(WORLD - 120, sy))), w: Math.round(w), h: Math.round(h), angle: 0 });
            } else if (tool === 'tree') {
              if (edd.trees.length >= 160) return;
              edd.trees.push({ x: Math.round(sx), y: Math.round(sy), s: 1 });
            } else if (tool === 'spawnBlue') {
              edd.spawnBlue = { x: Math.round(U.clamp(sx, 250, WORLD - 250)), y: Math.round(U.clamp(sy, 250, WORLD - 250)) };
            } else if (tool === 'spawnRed') {
              edd.spawnRed = { x: Math.round(U.clamp(sx, 250, WORLD - 250)), y: Math.round(U.clamp(sy, 250, WORLD - 250)) };
            } else if (tool === 'erase') {
              const near = (o, rr) => U.dist(o.x, o.y, sx, sy) < rr;
              let bi = -1, bd = 240;
              edd.buildings.forEach((b, i) => { const d = U.dist(b.x, b.y, sx, sy); if (d < bd) { bd = d; bi = i; } });
              if (bi >= 0) { edd.buildings.splice(bi, 1); draw(); return; }
              let ti = -1, td = 170;
              edd.trees.forEach((t, i) => { const d = U.dist(t.x, t.y, sx, sy); if (d < td) { td = d; ti = i; } });
              if (ti >= 0) { edd.trees.splice(ti, 1); draw(); return; }
              let zi = -1;
              edd.zones.forEach((z, i) => { if (near(z, 300)) zi = i; });
              if (zi >= 0) edd.zones.splice(zi, 1);
            }
            draw();
          });
          root.querySelectorAll('[data-tool]').forEach(btn => {
            btn.addEventListener('click', () => {
              this.editor.tool = btn.dataset.tool;
              root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b === btn));
              if (window.Audio) window.Audio.click();
            });
          });
          const clearBtn = root.querySelector('#edClear');
          if (clearBtn) clearBtn.addEventListener('click', () => {
            this.editor.zones = []; this.editor.buildings = []; this.editor.trees = [];
            draw();
          });
          const saveBtn = root.querySelector('#edSave');
          if (saveBtn) saveBtn.addEventListener('click', () => { if (window.Audio) window.Audio.click(); saveCurrent(); });
          const playBtn = root.querySelector('#edPlay');
          if (playBtn) playBtn.addEventListener('click', () => {
            if (!this.editor.zones.length) this.editor.zones = [{ id: 'A', x: 3000, y: 3000 }];
            const name = saveCurrent();
            const spec = this.save.customMaps[name];
            if (window.Audio) window.Audio.click();
            this.closeModal();
            this.startBattle(this.customBattleExtra(spec));
          });
          bindSaved();
          draw();
        }
      });
    }

    customBattleExtra(spec) {
      let defId = this.previewId;
      let def = GameData.getById(defId);
      const okCats = ['tanks', 'planes', 'helis'];
      if (!def || okCats.indexOf(def.category) < 0) {
        defId = 'tank_kaplan';
        this.showToast('Özel harita kara/hava araçlarıyla oynanır — Kaplan tankı seçildi.', 'warn');
      }
      return { customMap: spec, defId };
    }

    /* ------------------------------------------------------------------ */
    /* SAVAŞ KAYITLARI / TEKRAR OYNATICI                                  */
    /* ------------------------------------------------------------------ */
    getReplays() {
      try {
        const arr = JSON.parse(localStorage.getItem('celik_ufuk_replays_v1') || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    }

    storeReplay(data) {
      if (!data || !data.frames || !data.frames.length) return;
      let arr = this.getReplays();
      arr.unshift(data);
      let ok = false;
      for (let keep = Math.min(arr.length, 4); keep >= 1 && !ok; keep--) {
        try {
          localStorage.setItem('celik_ufuk_replays_v1', JSON.stringify(arr.slice(0, keep)));
          ok = true;
        } catch (e) { ok = false; }
      }
      if (!ok) {
        try { localStorage.setItem('celik_ufuk_replays_v1', JSON.stringify([data])); } catch (e) { /* no-op */ }
      }
    }

    openReplays() {
      const arr = this.getReplays();
      const rows = arr.length ? arr.map((r, i) => {
        const d = new Date(r.date || Date.now());
        const dt = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const dur = r.frames.length ? r.frames[r.frames.length - 1].t : 0;
        const res = r.winner === 'blue' ? 'ZAFER' : r.winner === 'red' ? 'MAĞLUBİYET' : 'BERABERE';
        const cls = r.winner === 'blue' ? 'win' : r.winner === 'red' ? 'lose' : 'draw';
        return `<div class="rp-row">
          <div class="rp-info">
            <b>${r.vehicle || 'ARAÇ'} · ${r.kind || 'SAVAŞ'}</b>
            <span>${dt} · ${U.formatTime(dur)} · ${r.frames.length} kare</span>
          </div>
          <span class="rp-res ${cls}">${res}</span>
          <button class="btn btn-mini btn-primary" data-rp-play="${i}">İZLE ▶</button>
          <button class="btn btn-mini" data-rp-del="${i}">SİL</button>
        </div>`;
      }).join('') : '<div class="rp-empty">Henüz kayıtlı savaş yok. Tek oyunculu bir savaş tamamladığında otomatik kaydedilir.</div>';
      this.openModal(`
        <div class="modal-head">
          <div><span class="modal-kicker">SAVAŞ ARŞİVİ</span><h3>KAYITLAR</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-scroll rp-list">${rows}</div>
        <div class="modal-foot">
          <span class="muted">Son 4 savaş kaydedilir. Tekrar oynatıcı 2B taktik görünüm sunar.</span>
          <button class="btn btn-ghost" data-close>KAPAT</button>
        </div>`, {
        className: 'modal-replays',
        bind: (root) => {
          root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); }));
          root.querySelectorAll('[data-rp-play]').forEach(btn => {
            btn.addEventListener('click', () => {
              if (window.Audio) window.Audio.click();
              const rp = this.getReplays()[Number(btn.dataset.rpPlay)];
              if (rp) this.openReplayViewer(rp);
            });
          });
          root.querySelectorAll('[data-rp-del]').forEach(btn => {
            btn.addEventListener('click', () => {
              const arr2 = this.getReplays();
              arr2.splice(Number(btn.dataset.rpDel), 1);
              try { localStorage.setItem('celik_ufuk_replays_v1', JSON.stringify(arr2)); } catch (e) { /* no-op */ }
              this.openReplays();
            });
          });
        }
      });
    }

    openReplayViewer(rp) {
      const html = `
        <div class="modal-head">
          <div><span class="modal-kicker">TEKRAR OYNATICI · ${rp.kind || 'SAVAŞ'}</span><h3>${rp.vehicle || 'SAVAŞ KAYDI'}</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="rpv-wrap">
          <canvas id="rpvCanvas" width="760" height="460"></canvas>
          <div class="rpv-controls">
            <button id="rpvPlay" class="btn btn-mini btn-primary">DURDUR ⏸</button>
            <button id="rpvSpeed" class="btn btn-mini">HIZ 1×</button>
            <input id="rpvSeek" type="range" min="0" max="1000" value="0" step="1">
            <span id="rpvTime">00:00</span>
          </div>
        </div>
        <div class="modal-foot">
          <span class="muted">Mavi üçgenler takımın, kırmızılar düşman. Altın halka senin aracın.</span>
          <button class="btn btn-ghost" id="rpvBack">KAYITLARA DÖN</button>
        </div>`;
      this.openModal(html, {
        className: 'modal-replayview',
        bind: (root) => {
          const canvas = root.querySelector('#rpvCanvas');
          const ctx = canvas.getContext('2d');
          const btnPlay = root.querySelector('#rpvPlay');
          const btnSpeed = root.querySelector('#rpvSpeed');
          const seek = root.querySelector('#rpvSeek');
          const timeEl = root.querySelector('#rpvTime');
          const back = root.querySelector('#rpvBack');
          const frames = rp.frames || [];
          const meta = rp.meta || {};
          const dur = frames.length ? frames[frames.length - 1].t : 1;
          const W = 760, H = 460, FX = 300, FY = 10, FS = 440, WS = 6000;
          const st = { t: 0, playing: true, speed: 1, idx: 0 };
          this._rpv = st;
          const decode = (frame) => {
            const arr = [];
            if (!frame || !frame.v) return arr;
            for (let i = 0; i + 5 < frame.v.length; i += 6) {
              arr.push({ x: frame.v[i] * 10, y: frame.v[i + 1] * 10, ang: frame.v[i + 2] / 256 * U.TAU, hp: frame.v[i + 3], alive: !!frame.v[i + 4], red: !!frame.v[i + 5] });
            }
            return arr;
          };
          let cachedIdx = -1, cachedFrame = null;
          const frameAt = (i) => {
            if (i === cachedIdx) return cachedFrame;
            cachedIdx = i;
            cachedFrame = { raw: frames[i], veh: decode(frames[i]) };
            return cachedFrame;
          };
          const draw = () => {
            const s = st;
            let i = 0;
            while (i < frames.length - 1 && frames[i + 1].t <= s.t) i++;
            const f0 = frameAt(i);
            const f1 = i < frames.length - 1 ? frameAt(i + 1) : f0;
            const span = Math.max(0.0001, f1.raw.t - f0.raw.t);
            const a = U.clamp((s.t - f0.raw.t) / span, 0, 1);
            ctx.fillStyle = '#07121a'; ctx.fillRect(0, 0, W, H);
            // sol bilgi paneli
            ctx.fillStyle = '#0c1c26'; ctx.fillRect(0, 0, 280, H);
            ctx.strokeStyle = 'rgba(120,200,230,0.18)'; ctx.strokeRect(0.5, 0.5, 279, H - 1);
            ctx.fillStyle = '#ffd166'; ctx.font = 'bold 12px Bahnschrift, sans-serif'; ctx.textAlign = 'left';
            ctx.fillText('SAVAŞ TEKRARI', 18, 30);
            ctx.fillStyle = '#e8f6ff'; ctx.font = 'bold 34px Bahnschrift, sans-serif';
            ctx.fillText(U.formatTime(Math.max(0, f0.raw.tl || 0)), 18, 72);
            ctx.font = '13px Bahnschrift, sans-serif';
            ctx.fillStyle = '#7fc7ff'; ctx.fillText('MAVİ  ' + (f0.raw.tk ? f0.raw.tk[0] : '-'), 18, 104);
            ctx.fillStyle = '#ff8f7f'; ctx.fillText('KIRMIZI  ' + (f0.raw.tk ? f0.raw.tk[1] : '-'), 140, 104);
            ctx.fillStyle = 'rgba(200,230,245,0.65)'; ctx.font = '12px Bahnschrift, sans-serif';
            ctx.fillText('SÜRE  ' + U.formatTime(s.t), 18, 132);
            // bölgeler
            let yy = 164;
            for (let zi = 0; zi < (meta.zones || []).length; zi++) {
              const z = meta.zones[zi];
              const zs = (f0.raw.z && f0.raw.z[zi]) || [0, 0];
              const owner = zs[1] === 1 ? 'MAVİ' : zs[1] === 2 ? 'KIRMIZI' : 'NÖTR';
              const col = zs[1] === 1 ? '#4ab7ff' : zs[1] === 2 ? '#ff6a5a' : '#c9d6dc';
              ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(18, yy - 12, 244, 26);
              ctx.fillStyle = col; ctx.fillText(`${z.id} · ${owner}`, 26, yy + 5);
              ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(150, yy - 2, 102, 7);
              ctx.fillStyle = col; ctx.fillRect(150, yy - 2, 102 * U.clamp(Math.abs(zs[0]) / 100, 0, 1), 7);
              yy += 34;
            }
            ctx.fillStyle = 'rgba(200,230,245,0.5)'; ctx.font = '11px Bahnschrift, sans-serif';
            ctx.fillText('BİTİŞ: ' + (rp.winner === 'blue' ? 'ZAFER' : rp.winner === 'red' ? 'MAĞLUBİYET' : 'BERABERE'), 18, H - 22);

            // saha
            ctx.save();
            ctx.beginPath(); ctx.rect(FX, FY, FS, FS); ctx.clip();
            const grd = ctx.createLinearGradient(FX, FY, FX + FS, FY + FS);
            grd.addColorStop(0, '#22331f'); grd.addColorStop(1, '#172415');
            ctx.fillStyle = grd; ctx.fillRect(FX, FY, FS, FS);
            const sc = FS / WS;
            ctx.strokeStyle = 'rgba(200,230,200,0.06)'; ctx.lineWidth = 1;
            for (let k = 1; k < 8; k++) {
              const p = FX + k * FS / 8;
              ctx.beginPath(); ctx.moveTo(p, FY); ctx.lineTo(p, FY + FS); ctx.stroke();
              const q = FY + k * FS / 8;
              ctx.beginPath(); ctx.moveTo(FX, q); ctx.lineTo(FX + FS, q); ctx.stroke();
            }
            for (let zi = 0; zi < (meta.zones || []).length; zi++) {
              const z = meta.zones[zi];
              const zs = (f0.raw.z && f0.raw.z[zi]) || [0, 0];
              const col = zs[1] === 1 ? '#4ab7ff' : zs[1] === 2 ? '#ff6a5a' : '#ffd166';
              ctx.beginPath(); ctx.arc(FX + z.x * sc, FY + z.y * sc, (z.r || 280) * sc, 0, U.TAU);
              ctx.fillStyle = col + '22'; ctx.fill();
              ctx.strokeStyle = col + '99'; ctx.lineWidth = 1.5; ctx.stroke();
              ctx.fillStyle = col; ctx.font = 'bold 13px Bahnschrift, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(z.id, FX + z.x * sc, FY + z.y * sc);
            }
            const vmeta = meta.vehicles || [];
            for (let vi = 0; vi < f0.veh.length; vi++) {
              const v0 = f0.veh[vi], v1 = f1.veh[vi] || v0;
              if (!v0.alive) continue;
              const x = v0.x + (v1.x - v0.x) * a, y = v0.y + (v1.y - v0.y) * a;
              const ang = v0.ang + U.angDiff(v0.ang, v1.ang) * a;
              const m = vmeta[vi] || {};
              const px = FX + x * sc, py = FY + y * sc;
              const col = m.isPlayer ? '#ffe28a' : v0.red ? '#ff6a5a' : '#4ab7ff';
              ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
              ctx.fillStyle = col;
              ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, 5.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, -5.5); ctx.closePath(); ctx.fill();
              ctx.restore();
              if (m.isPlayer) {
                ctx.beginPath(); ctx.arc(px, py, 11, 0, U.TAU);
                ctx.strokeStyle = 'rgba(255,226,138,0.85)'; ctx.lineWidth = 1.6; ctx.stroke();
              }
              if (v0.hp < 100) {
                ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(px - 7, py - 12, 14, 3);
                ctx.fillStyle = v0.red ? '#ff8f7f' : '#7fd8ff'; ctx.fillRect(px - 7, py - 12, 14 * v0.hp / 100, 3);
              }
            }
            ctx.restore();
            ctx.strokeStyle = 'rgba(150,220,245,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(FX + 0.5, FY + 0.5, FS - 1, FS - 1);
            timeEl.textContent = U.formatTime(s.t) + ' / ' + U.formatTime(dur);
            if (document.activeElement !== seek) seek.value = String(Math.round(s.t / Math.max(0.001, dur) * 1000));
          };
          const loop = () => {
            if (this._rpv !== st) return;
            if (st.playing) {
              st.t += (1 / 60) * st.speed;
              if (st.t >= dur) { st.t = dur; st.playing = false; btnPlay.textContent = 'TEKRAR OYNAT ↺'; }
            }
            draw();
            this._replayRaf = requestAnimationFrame(loop);
          };
          btnPlay.addEventListener('click', () => {
            if (!st.playing && st.t >= dur) st.t = 0;
            st.playing = !st.playing;
            btnPlay.textContent = st.playing ? 'DURDUR ⏸' : 'OYNAT ▶';
          });
          btnSpeed.addEventListener('click', () => {
            st.speed = st.speed === 1 ? 2 : st.speed === 2 ? 4 : 1;
            btnSpeed.textContent = 'HIZ ' + st.speed + '×';
          });
          seek.addEventListener('input', () => {
            st.t = Number(seek.value) / 1000 * dur;
            st.playing = false;
            btnPlay.textContent = 'OYNAT ▶';
          });
          back.addEventListener('click', () => { this.openReplays(); });
          root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => this.closeModal()));
          this._rpv = st;
          loop();
        }
      });
    }

    /* ------------------------------------------------------------------ */
    /* ÇOK OYUNCULU: oda kur / katıl (aynı tarayıcı sekmeleri veya WS)     */
    /* ------------------------------------------------------------------ */
    updateNetPeersUI(roster) {
      const el = $('netCount');
      if (el) el.textContent = 'ÇOK OYUNCULU · ' + (roster ? roster.length : 1);
    }

    openMultiplayer() {
      const randRoom = 'ODA' + Math.floor(100 + Math.random() * 900);
      const html = `
        <div class="modal-head">
          <div><span class="modal-kicker">6v6 TAKTİK ÇATIŞMA</span><h3>ÇOK OYUNCULU</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div id="mpBody">
          <div class="mp-hero">
            <div class="mp-radar"><span></span><span></span><span></span><i></i></div>
            <div>
              <h4>ODA KUR VEYA KATIL</h4>
              <p>Aynı tarayıcıdaki sekmeler arasında anında oynanır. Farklı bilgisayarlar için <b>server/server.js</b> relay sunucusunu çalıştırıp sunucu adresini yaz.</p>
            </div>
          </div>
          <div class="mp-form">
            <label>OYUNCU ADI<input id="mpName" maxlength="16" value="KOMUTAN"></label>
            <label>ODA KODU<input id="mpRoom" maxlength="12" value="${randRoom}"></label>
            <label>RELAY SUNUCUSU (OPSİYONEL)<input id="mpUrl" placeholder="ws://localhost:8765" value=""></label>
          </div>
          <div class="mp-actions">
            <button id="mpHost" class="btn btn-battle">ODA KUR ▶</button>
            <button id="mpJoin" class="btn btn-ghost">ODAYA KATIL</button>
          </div>
          <p class="muted mp-tip">İpucu: Host oyunu başlattığında diğer oyuncular mavi takımda senin aracınla savaşa girer; botlar sahayı doldurmaya devam eder.</p>
        </div>`;
      this.openModal(html, {
        className: 'modal-mp',
        bind: (root) => {
          const val = (id) => root.querySelector(id).value.trim();
          root.querySelector('#mpHost').addEventListener('click', () => this.mpCreateRoom(root));
          root.querySelector('#mpJoin').addEventListener('click', () => this.mpJoinRoom(root));
          root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { if (window.Audio) window.Audio.click(); this.closeModal(); }));
        }
      });
    }

    mpReadInputs(root) {
      const name = (root.querySelector('#mpName').value.trim() || 'KOMUTAN').slice(0, 16);
      const room = (root.querySelector('#mpRoom').value.trim().toUpperCase() || 'ODA').replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || 'ODA';
      const url = root.querySelector('#mpUrl').value.trim();
      return { name, room, url };
    }

    mpRenderLobby(isHost, hostName) {
      const body = document.getElementById('mpBody');
      if (!body) return;
      const s = this.mpSession;
      if (!s) return;
      const roster = isHost ? s.roster() : (this.mpPeers && this.mpPeers.length ? this.mpPeers : [{ id: 'host', name: hostName || 'ODA SAHİBİ' }]);
      const rows = roster.map((p, i) => `<div class="mp-player ${p.id === s.id ? 'me' : ''}">
        <span class="mp-slot">${String(i + 1).padStart(2, '0')}</span>
        <b>${p.name || 'OYUNCU'}</b>
        <span class="mp-tag">${i === 0 ? 'HOST' : 'MİSAFİR'}</span>
        ${p.id === s.id ? '<em> SEN</em>' : ''}
      </div>`).join('');
      body.innerHTML = `
        <div class="mp-room-head">
          <div><span>ODA KODU</span><b>${s.room}</b></div>
          <div><span>ROL</span><b>${isHost ? 'ODA SAHİBİ' : 'MİSAFİR'}</b></div>
          <div><span>OYUNCU</span><b>${roster.length} / 12</b></div>
        </div>
        <div class="mp-players">${rows}</div>
        ${!isHost ? '<p class="mp-wait">Oda sahibinin savaşı başlatması bekleniyor…</p>' : ''}
        <div class="modal-foot">
          ${isHost ? '<button id="mpStart" class="btn btn-battle">SAVAŞI BAŞLAT ▶</button>' : ''}
          <button id="mpLeave" class="btn btn-ghost">ODADAN AYRIL</button>
        </div>`;
      const leave = body.querySelector('#mpLeave');
      if (leave) leave.addEventListener('click', () => { this.closeModal(); this.openMultiplayer(); });
      const start = body.querySelector('#mpStart');
      if (start) start.addEventListener('click', () => {
        if (window.Audio) window.Audio.click();
        let def = GameData.getById(this.previewId);
        if (!def || !this.save.owned.includes(def.id)) {
          def = GameData.getById(this.save.selected.ships) || GameData.getById('ship_kartal');
          if (!this.save.owned.includes(def.id)) def = GameData.getById('mixed_operation') || def;
        }
        const sess = s;
        sess.peers = sess.peers.slice(0, 11);
        const rosterFull = sess.roster();
        this._mpKeepSession = true;
        this.mpSession = null;
        this.closeModal();
        this.startBattle({
          defId: def.id,
          net: { role: 'host', session: sess, roster: rosterFull, myId: sess.id, name: sess.name }
        });
      });
    }

    mpCreateRoom(root) {
      const { name, room, url } = this.mpReadInputs(root);
      if (window.Audio) window.Audio.click();
      try {
        const session = new NetSession({ role: 'host', room, name, url });
        this.mpSession = session;
        this.mpPeers = [];
        session.on('hello', (p) => {
          if (session.peers.length >= 11) return;
          session.addPeer(p.id, p.name);
          this.mpPeers = session.peers;
          if (this.mpSession === session) this.mpRenderLobby(true);
        });
        session.on('bye', (p) => {
          session.removePeer(p.id);
          this.mpPeers = session.peers;
          if (this.mpSession === session) this.mpRenderLobby(true);
        });
        session.on('wserror', (msg) => this.showToast(msg, 'warn'));
        this.mpRenderLobby(true);
      } catch (err) {
        this.showToast('Oda kurulamadı: ' + err.message, 'warn');
      }
    }

    mpJoinRoom(root) {
      const { name, room, url } = this.mpReadInputs(root);
      if (window.Audio) window.Audio.click();
      try {
        const session = new NetSession({ role: 'guest', room, name, url });
        this.mpSession = session;
        this.mpPeers = [];
        this._mpLobbyGuest = true;
        const hello = () => { if (this.mpSession === session) session.send({ type: 'hello' }); };
        session.on('welcome', (info) => {
          this.mpPeers = (info.peers || []).slice();
          if (this.mpSession === session) this.mpRenderLobby(false, info.hostName);
        });
        session.on('peers', (list) => {
          this.mpPeers = list || [];
          if (this.mpSession === session && this._mpLobbyGuest) this.mpRenderLobby(false);
        });
        session.on('start', (m) => {
          if (this.mpSession !== session) return;
          const cfg = m.config || {};
          const roster = cfg.roster || (this.mpPeers.length ? this.mpPeers : [{ id: 'host', name: 'HOST' }]);
          const def = GameData.getById(cfg.defId || 'ship_kartal');
          this._mpKeepSession = true;
          this.mpSession = null;
          clearInterval(this._mpPingTimer);
          this.closeModal();
          this.startBattle({
            defId: (def && def.id) || 'ship_kartal',
            companies: cfg.companies || this.save.companies,
            net: { role: 'guest', session, roster, myId: session.id, name: session.name }
          });
        });
        session.on('bye', (info) => {
          if (info.id === 'host' && this.mpSession === session) {
            this.showToast('Oda sahibi odadan ayrıldı.', 'warn');
            this.closeModal();
            this.openMultiplayer();
          }
        });
        session.on('wserror', (msg) => this.showToast(msg, 'warn'));
        hello();
        clearInterval(this._mpPingTimer);
        this._mpPingTimer = setInterval(hello, 900);
        root.querySelector('#mpBody').innerHTML = `
          <div class="mp-wait-box">
            <div class="mp-spinner"></div>
            <h4>ODAYA BAĞLANILIYOR · ${session.room}</h4>
            <p>Oda sahibi bulunuyor… Aynı tarayıcıda host sekmesinin bu odada açık olması gerekir.</p>
            <button id="mpLeave" class="btn btn-ghost">VAZGEÇ</button>
          </div>`;
        const leave = root.querySelector('#mpLeave');
        if (leave) leave.addEventListener('click', () => { this.closeModal(); this.openMultiplayer(); });
      } catch (err) {
        this.showToast('Odaya katılınamadı: ' + err.message, 'warn');
      }
    }

    openSettings() {
      const html = `
        <div class="modal-head">
          <div><span class="modal-kicker">SİSTEM</span><h3>AYARLAR</h3></div>
          <button class="modal-close" data-close>✕</button>
        </div>
        <div class="settings-list">
          <div class="setting-row"><div><b>SES</b><span>Savaş sesleri ve arayüz efektleri</span></div><button class="toggle-btn ${this.save.sound ? 'on' : ''}" id="setSound">${this.save.sound ? 'AÇIK' : 'KAPALI'}</button></div>
          <div class="setting-row"><div><b>EKRAN SARSINTISI</b><span>Patlama ve ağır atış titreşimi</span></div><button class="toggle-btn ${this.save.shake ? 'on' : ''}" id="setShake">${this.save.shake ? 'AÇIK' : 'KAPALI'}</button></div>
          <div class="setting-row"><div><b>KAYIT</b><span>Kredi, araç ve istatistikler tarayıcıda saklanır</span></div><button class="btn btn-mini" id="resetSave">SIFIRLA</button></div>
        </div>
        <div class="settings-note">ÇELİK UFUK v1.0 · Tek oyunculu bot savaşları · 6v6 · Tüm ilerleme bu tarayıcıda tutulur.</div>
        <div class="modal-foot"><button class="btn btn-primary" data-close>KAPAT</button></div>`;
      this.openModal(html, {
        className: 'modal-settings',
        bind: (root) => {
          const sound = root.querySelector('#setSound');
          const shake = root.querySelector('#setShake');
          const reset = root.querySelector('#resetSave');
          sound.addEventListener('click', () => {
            this.toggleSound();
            sound.textContent = this.save.sound ? 'AÇIK' : 'KAPALI';
            sound.classList.toggle('on', this.save.sound);
          });
          shake.addEventListener('click', () => {
            this.save.shake = !this.save.shake;
            this.persist();
            shake.textContent = this.save.shake ? 'AÇIK' : 'KAPALI';
            shake.classList.toggle('on', this.save.shake);
            if (window.Audio) window.Audio.click();
          });
          reset.addEventListener('click', () => {
            if (reset.dataset.armed === '1') {
              try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* no-op */ }
              this.save = GameData.defaultSave();
              this.persist();
              this.closeModal();
              this.showScreen('menu');
              this.updateMenuProfile();
              this.showToast('İlerleme sıfırlandı.', 'warn');
              return;
            }
            reset.dataset.armed = '1';
            reset.textContent = 'EMİN MİSİN?';
            reset.classList.add('danger');
            if (window.Audio) window.Audio.warn();
            setTimeout(() => {
              if (!reset.isConnected) return;
              reset.dataset.armed = '0';
              reset.textContent = 'SIFIRLA';
              reset.classList.remove('danger');
            }, 3500);
          });
        }
      });
    }

    showToast(text, type) {
      let el = $('toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'toast';
        document.body.appendChild(el);
      }
      el.textContent = text;
      el.className = 'toast show ' + (type || '');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { el.className = 'toast ' + (type || ''); }, 2600);
    }

    /* ------------------------------------------------------------------ */
    frame(ts) {
      if (this.screen === 'menu') {
        if (ts - this.lastFrame > 32) {
          this.lastFrame = ts;
          this.drawMenuHero(ts / 1000);
        }
      } else if (this.screen === 'port') {
        if (ts - this.lastFrame > 32) {
          this.lastFrame = ts;
          const def = GameData.getById(this.previewId);
          if (def && this.el.previewCanvas) {
            Renderer.drawPreview(this.el.previewCanvas, def, this.save.skins[def.id] || 'std', ts / 1000);
          }
        }
      }
      requestAnimationFrame(this.frame);
    }

    drawMenuHero(time) {
      const canvas = this.el.menuCanvas;
      if (!canvas) return;
      const w = window.innerWidth, h = window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sea = ctx.createLinearGradient(0, 0, 0, h);
      sea.addColorStop(0, '#050e15');
      sea.addColorStop(0.45, '#071924');
      sea.addColorStop(1, '#041019');
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, w, h);

      /* horizon glow */
      const glow = ctx.createRadialGradient(w * 0.7, h * 0.28, 0, w * 0.7, h * 0.28, Math.max(w, h) * 0.75);
      glow.addColorStop(0, 'rgba(36,110,134,0.28)');
      glow.addColorStop(0.45, 'rgba(15,55,74,0.14)');
      glow.addColorStop(1, 'rgba(4,10,15,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      /* tactical grid */
      ctx.save();
      ctx.strokeStyle = 'rgba(100,185,210,0.05)';
      ctx.lineWidth = 1;
      const step = 90;
      for (let x = (time * 6) % step; x < w; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.restore();

      /* waves */
      for (let i = 0; i < 52; i++) {
        const yy = h * 0.32 + (i / 52) * h * 0.68;
        const depth = (i / 52);
        const xx = ((i * 197 + time * (8 + depth * 20)) % (w + 300)) - 150;
        const alpha = 0.025 + depth * 0.05;
        ctx.strokeStyle = `rgba(120,205,230,${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + 60 + depth * 160, yy);
        ctx.stroke();
      }
      /* distant wake lines */
      ctx.save();
      ctx.strokeStyle = 'rgba(150,225,245,0.09)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const yy = h * 0.34 + i * 24;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(w * 0.3, yy - 8, w * 0.5, yy + 6, w, yy - 2);
        ctx.stroke();
      }
      ctx.restore();

      /* ship */
      const def = GameData.getById('ship_efsane');
      if (def) {
        if (!this._menuFake) {
          this._menuFake = {
            def, type: 'ship', team: 'blue', skin: GameData.skinFor('ships', 'night'),
            angle: 0.22, turretAngle: 0.8, alive: true, hitFlash: 0, invuln: 0,
            modules: {
              engine: { broken: false, ratio: 1 }, steering: { broken: false, ratio: 1 },
              weapon: { broken: false, ratio: 1 }, magazine: { broken: false, ratio: 1 }
            },
            turretPositions: [{ x: def.length * 0.33, y: 0 }, { x: def.length * 0.15, y: 0 }, { x: def.length * -0.08, y: 0 }, { x: def.length * -0.28, y: 0 }]
          };
        }
        const fake = this._menuFake;
        fake.turretAngle = 0.22 + 0.65 + Math.sin(time * 0.5) * 0.22;
        const sx = w * 0.72, sy = h * 0.68;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(Math.max(1.25, Math.min(2.6, w / 1300)), Math.max(1.25, Math.min(2.6, w / 1300)));
        fake.x = 0; fake.y = 0;
        /* wake */
        ctx.save();
        ctx.rotate(fake.angle + Math.PI);
        for (let i = 0; i < 14; i++) {
          ctx.fillStyle = `rgba(150,225,245,${0.12 - i * 0.007})`;
          ctx.beginPath();
          ctx.ellipse(def.length * (0.55 + i * 0.22), 0, 20 + i * 4, 8 + i * 1.5, 0, 0, U.TAU);
          ctx.fill();
        }
        ctx.restore();
        const menuRenderer = window.Renderer2D || window.Renderer;
        if (menuRenderer && menuRenderer.drawVehicle) {
          menuRenderer.drawVehicle(ctx, fake, time, { preview: true });
        }
        ctx.restore();

        /* searchlight beam */
        ctx.save();
        ctx.translate(w * 0.72, h * 0.63);
        const ang = -2.25 + Math.sin(time * 0.3) * 0.14;
        const grd = ctx.createLinearGradient(0, 0, Math.cos(ang) * w * 0.5, Math.sin(ang) * h * 0.55);
        grd.addColorStop(0, 'rgba(180,235,255,0.14)');
        grd.addColorStop(1, 'rgba(180,235,255,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang - 0.08) * w, Math.sin(ang - 0.08) * h);
        ctx.lineTo(Math.cos(ang + 0.08) * w, Math.sin(ang + 0.08) * h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      /* left readability gradient */
      const shade = ctx.createLinearGradient(0, 0, w, 0);
      shade.addColorStop(0, 'rgba(3,9,14,0.94)');
      shade.addColorStop(0.38, 'rgba(3,9,14,0.8)');
      shade.addColorStop(0.66, 'rgba(3,9,14,0.25)');
      shade.addColorStop(1, 'rgba(3,9,14,0.62)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
      const bottom = ctx.createLinearGradient(0, h, 0, h * 0.55);
      bottom.addColorStop(0, 'rgba(2,7,11,0.9)');
      bottom.addColorStop(1, 'rgba(2,7,11,0)');
      ctx.fillStyle = bottom;
      ctx.fillRect(0, h * 0.55, w, h * 0.45);
    }
  }

  window.UI = UI;
})();
