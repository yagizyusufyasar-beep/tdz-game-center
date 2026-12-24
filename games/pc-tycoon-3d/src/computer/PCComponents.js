/**
 * AŞAMA 1 başlangıç kasası verileri.
 * İlerleyen aşamalarda mağaza, envanter ve montaj sistemleri bu yapıyı
 * genişletecek; şimdilik yalnızca 3D modelde gerçekten bulunan parçalar listelenir.
 */

export const STARTER_PC = {
  id: 'tycoon-starter-x1',
  name: 'Tycoon Starter X1',
  tagline: 'Atölye başlangıç kasası · Aero Flow ATX',
  status: {
    title: 'Montaj tamamlandı',
    detail: '7/7 bileşen yerinde · İç donanımı görmek için yan paneli aç',
  },
  stats: [
    { label: 'Performans', value: '78', unit: '/100' },
    { label: 'Güç tüketimi', value: '420', unit: 'W' },
    { label: 'Kasa', value: 'Aero Flow', unit: 'ATX' },
  ],
  components: [
    {
      code: 'CPU',
      slot: 'İşlemci',
      name: 'Fusion F6 6-Core',
      spec: '6 çekirdek · 3.6 GHz',
      color: '#ff8a4c',
    },
    {
      code: 'GPU',
      slot: 'Ekran Kartı',
      name: 'Vortex VX 6600 8GB',
      spec: '8 GB GDDR6 · 2 fan',
      color: '#38bdf8',
    },
    {
      code: 'RAM',
      slot: 'Bellek',
      name: 'Hyper 16GB DDR4',
      spec: '2×8 GB · 3200 MHz',
      color: '#f472b6',
    },
    {
      code: 'MB',
      slot: 'Anakart',
      name: 'Forge B660M',
      spec: 'Mikro-ATX · DDR4',
      color: '#34d399',
    },
    {
      code: 'SSD',
      slot: 'Depolama',
      name: 'Hyper NVMe 512GB',
      spec: 'PCIe 3.0 · 3500 MB/s',
      color: '#a78bfa',
    },
    {
      code: 'PSU',
      slot: 'Güç Kaynağı',
      name: 'Titan 650W',
      spec: '80+ Bronze · 650W',
      color: '#facc15',
    },
    {
      code: 'FAN',
      slot: 'İşlemci Soğutucusu',
      name: 'Aero Tower RGB',
      spec: 'Kule tipi · 120 mm fan',
      color: '#22d3ee',
    },
  ],
};
