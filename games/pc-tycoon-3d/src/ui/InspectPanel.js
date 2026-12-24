/**
 * Bilgisayar inceleme paneli (Aşama 1).
 * Veriler PCComponents.js içindeki STARTER_PC tanımından gelir; panel yalnızca
 * gerçekten var olan bilgileri gösterir ve yan panel düğmesi 3D modeli kontrol eder.
 */
export class InspectPanel {
  constructor({ onTogglePanel, onClose, onManage }) {
    this.overlay = document.getElementById('inspect-overlay');
    this.title = document.getElementById('inspect-title');
    this.tagline = document.getElementById('inspect-tagline');
    this.statusTitle = document.getElementById('inspect-status-title');
    this.statusDetail = document.getElementById('inspect-status-detail');
    this.statsEl = document.getElementById('inspect-stats');
    this.listEl = document.getElementById('inspect-list');
    this.countEl = document.getElementById('inspect-count');
    this.toggleBtn = document.getElementById('btn-toggle-panel');
    this.toggleLabel = document.getElementById('toggle-panel-label');
    this.toggleSub = document.getElementById('toggle-panel-sub');
    this.panelHint = document.getElementById('inspect-panel-hint');
    this.closeBtn = document.getElementById('btn-inspect-close');
    this.manageBtn = document.getElementById('btn-inspect-manage');

    this.isOpen = false;

    this.toggleBtn.addEventListener('click', () => {
      if (typeof onTogglePanel === 'function') onTogglePanel();
    });
    this.closeBtn.addEventListener('click', () => {
      if (typeof onClose === 'function') onClose();
    });
    this.manageBtn.addEventListener('click', () => {
      if (typeof onManage === 'function') onManage();
    });
  }

  render(data) {
    this.title.textContent = data.name;
    this.tagline.textContent = data.tagline;
    this.statusTitle.textContent = data.status.title;
    this.statusDetail.textContent = data.status.detail;

    // İstatistik kutuları
    this.statsEl.replaceChildren();
    for (const stat of data.stats) {
      const box = document.createElement('div');
      box.className = 'inspect-stat';

      const value = document.createElement('strong');
      value.textContent = stat.value;
      if (stat.unit) {
        const unit = document.createElement('span');
        unit.textContent = stat.unit;
        value.appendChild(unit);
      }
      const label = document.createElement('small');
      label.textContent = stat.label;

      box.append(value, label);
      this.statsEl.appendChild(box);
    }

    // Bileşen listesi
    this.listEl.replaceChildren();
    for (const comp of data.components) {
      const item = document.createElement('li');
      item.className = 'component-item';

      const badge = document.createElement('span');
      badge.className = 'component-badge';
      badge.textContent = comp.code;
      badge.style.setProperty('--badge-color', comp.color);

      const info = document.createElement('span');
      info.className = 'component-info';
      const name = document.createElement('strong');
      name.textContent = comp.name;
      const spec = document.createElement('small');
      spec.textContent = `${comp.slot} · ${comp.spec}`;
      info.append(name, spec);

      const check = document.createElement('span');
      check.className = 'component-check';
      check.textContent = '✓';
      check.setAttribute('aria-label', 'Takılı');

      item.append(badge, info, check);
      this.listEl.appendChild(item);
    }

    this.countEl.textContent = `${data.components.length} BİLEŞEN`;
  }

  open(data, panelOpen) {
    this.render(data);
    this.setPanelState(panelOpen);
    this.isOpen = true;
    this.overlay.classList.remove('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'false');
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.add('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'true');
  }

  setPanelState(isOpen) {
    this.toggleBtn.setAttribute('aria-pressed', isOpen ? 'true' : 'false');
    this.toggleBtn.classList.toggle('is-active', isOpen);
    this.toggleLabel.textContent = isOpen ? 'Yan Paneli Kapat' : 'Yan Paneli Aç';
    this.toggleSub.textContent = isOpen ? 'Paneli kapat ve kasayı koru' : 'Kasanın içini incele';
    this.panelHint.textContent = isOpen
      ? 'Yan cam panel açık. Kasa içi donanım görünür durumda.'
      : 'Yan cam panel kapalı. İç donanımı görmek için paneli aç.';
  }
}
