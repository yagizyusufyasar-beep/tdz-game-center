import { SLOT_INFO, getPartsBySlot } from '../computer/HardwareCatalog.js';

const STORE_TABS = ['gpu', 'cpu', 'ram', 'motherboard', 'cooler', 'fans', 'psu', 'case', 'storage'];

/**
 * Hardware Store: parçaları tek tek satın alıp envantere ekler.
 * Takma işlemi PC Management içindeki parça düzenleyiciden yapılır.
 */
export class HardwareStoreUI {
  constructor({ pcManager, economy, hud, onRequestClose }) {
    this.pcManager = pcManager;
    this.economy = economy;
    this.hud = hud;
    this.onRequestClose = onRequestClose;

    this.overlay = document.getElementById('app-store');
    this.moneyEl = document.getElementById('store-money');
    this.tabsEl = document.getElementById('store-tabs');
    this.gridEl = document.getElementById('store-grid');
    this.closeBtn = document.getElementById('btn-store-close');

    this.isOpen = false;
    this.activeTab = 'gpu';

    this.closeBtn.addEventListener('click', () => {
      if (typeof this.onRequestClose === 'function') this.onRequestClose();
    });

    this.tabsEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-slot]');
      if (!btn) return;
      this.activeTab = btn.dataset.slot;
      this.render();
    });

    this.gridEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-buy-part]');
      if (!btn) return;
      this._buy(btn.dataset.buyPart);
    });

    this.economy.onChange(() => this.refreshMoney());
    this.pcManager.onChange(() => {
      if (this.isOpen) this.render();
    });
  }

  open(tab = null) {
    if (tab && STORE_TABS.includes(tab)) this.activeTab = tab;
    this.isOpen = true;
    this.overlay.classList.remove('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'false');
    this.render();
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.add('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'true');
  }

  handleEscape() {
    // Üst seviye görünüm: Escape'i Game'e bırak (uygulamayı kapatır)
    return false;
  }

  refreshMoney() {
    if (this.moneyEl) this.moneyEl.textContent = this.economy.format().replace('$', '');
  }

  _buy(partId) {
    const result = this.pcManager.buyPart(partId, 1);
    if (!result.ok) {
      this.hud.showToast(result.errors[0] || 'Satın alma başarısız.', { tone: 'warn', duration: 3200 });
      return;
    }
    this.hud.showToast(`${result.part.name} envantere eklendi.`, { tone: 'success', duration: 2200 });
    this.render();
  }

  render() {
    this.refreshMoney();
    this._renderTabs();
    this._renderGrid();
  }

  _renderTabs() {
    this.tabsEl.replaceChildren();
    for (const slot of STORE_TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `store-tab${slot === this.activeTab ? ' is-active' : ''}`;
      btn.dataset.slot = slot;
      btn.textContent = SLOT_INFO[slot].label;
      this.tabsEl.appendChild(btn);
    }
  }

  _renderGrid() {
    const parts = getPartsBySlot(this.activeTab);
    const info = SLOT_INFO[this.activeTab];
    this.gridEl.replaceChildren();

    const intro = document.createElement('div');
    intro.className = 'store-section-intro';
    intro.innerHTML = `<span class="eyebrow">${info.code} KATEGORİSİ</span><p>${info.desc}</p>`;
    this.gridEl.appendChild(intro);

    const grid = document.createElement('div');
    grid.className = 'store-cards';

    for (const part of parts) {
      const owned = this.pcManager.getInventoryCount(part.id);
      const canAfford = this.economy.canAfford(part.price);

      const card = document.createElement('article');
      card.className = 'store-card';
      card.style.setProperty('--part-color', part.color);

      const head = document.createElement('div');
      head.className = 'store-card-head';
      head.innerHTML = `<span class="part-tier">T${part.tier}</span><span class="part-owned">Envanter: ${owned}</span>`;

      const title = document.createElement('h3');
      title.textContent = part.name;

      const spec = document.createElement('p');
      spec.className = 'store-card-spec';
      spec.textContent = part.spec;

      const desc = document.createElement('p');
      desc.className = 'store-card-desc';
      desc.textContent = part.description;

      const foot = document.createElement('div');
      foot.className = 'store-card-foot';
      const price = document.createElement('strong');
      price.className = 'store-price';
      price.textContent = this.economy.format(part.price);
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.className = `btn btn-primary btn-sm${canAfford ? '' : ' is-disabled'}`;
      buy.dataset.buyPart = part.id;
      buy.disabled = !canAfford;
      buy.innerHTML = `<span>${canAfford ? 'Satın Al' : 'Yetersiz Bütçe'}</span>`;
      foot.append(price, buy);

      card.append(head, title, spec, desc, foot);
      grid.appendChild(card);
    }

    this.gridEl.appendChild(grid);
  }
}
