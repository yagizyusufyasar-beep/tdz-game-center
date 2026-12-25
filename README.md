# 🎮 TDZ Game Center

> 🌐 **Canlı site (GitHub Pages):** https://yagizyusufyasar-beep.github.io/tdz-game-center/
> 💻 **Kaynak deposu:** https://github.com/yagizyusufyasar-beep/tdz-game-center

CrazyGames ve Poki'den ilham alan, tamamen yerel çalışan oyun portalı.
Bu klasördeki **19 3D oyun** tek bir modern arayüzde toplandı: öne çıkanlar vitrini,
popüler oyunlar sıralaması, koleksiyonlar, kategori menüsü, canlı arama, favoriler, son oynadıklarım,
oyun detay sayfaları ve tam ekran oyun oynatıcısı. Ayrıca **Gameverse** katmanıyla üyelik planları,
premium kullanıcı paneli, arkadaş sistemi ve yönetim paneli (Admin Dashboard) eklendi.

> **Hızlı başlangıç:** `TDZ-Game-Center.bat` dosyasına çift tıkla. Tarayıcı otomatik açılır.

---

## 🚀 Nasıl açılır?

1. `tdz-game-center` klasörüne git.
2. **`TDZ-Game-Center.bat`** dosyasına çift tıkla.
3. Tarayıcıda açılan `http://127.0.0.1:8090/` adresinden oynamaya başla.

Sunucu kapanana kadar portal açık kalır. Kapatmak için açılan komut penceresinde `Ctrl + C` tuşuna bas (veya pencereyi kapat).

### Alternatif yöntemler

| Yöntem | Komut / dosya |
|---|---|
| Python 3 ile | `python sunucu.py` veya `python sunucu.py --port 9000` |
| Node.js ile (yedek) | `node sunucu.js` |
| Tarayıcı açmadan | `python sunucu.py --no-open` |
| Doğrudan `index.html` | Çift tıklanabilir ama bazı oyunlar açılmaz; portal seni uyarır ve `TDZ-Game-Center.bat` dosyasını gösterir. |

> **Neden sunucu gerekiyor?** Oyunlar ES modülleri, WASM (Rapier fizik), GLTF modelleri ve
> fontlar kullanıyor. Tarayıcılar bu dosyaları `file://` üzerinden güvenlik nedeniyle
> engelleyebiliyor. `sunucu.py` yalnızca bu klasörü yerel ağda `127.0.0.1` üzerinden yayınlar;
> internet bağlantısı ya da kurulum gerekmez.

---

## 🕹️ Portaldaki oyunlar (19)

| # | Oyun | Tür | Kaynak klasör (orijinal) | Portal içindeki yolu |
|---|---|---|---|---|
| 1 | **Project Abyss** — The Lost Ocean | Sualtı Hayatta Kalma · Keşif | `project-abyss/` (`PROJECT-ABYSS.html`) | `games/project-abyss/` |
| 2 | **Saltwater** — Maravista Edition v0.5 | Açık Dünya · Macera · Sürüş | `saltwater/dist/` | `games/saltwater/` |
| 3 | **Island Royale** | Battle Royale · Nişancılık | `island-royale/` | `games/island-royale/` |
| 4 | **Dönercim 3D** v1.0 — Dönerci Simülatörü | Simülasyon · Fizik | `donercim-3d-web/dist/` | `games/donercim-3d/` |
| 5 | **Override** v1.0.4 | Taktik FPS · 5v5 | `override-fps/` (`js/game.bundle.js`) | `games/override-fps/` |
| 6 | **Primal Survival** | Hayatta Kalma · Açık Dünya | `primal-survival/` | `games/primal-survival/` |
| 7 | **Çelik Ufuk** | Strateji · Deniz Harp · 6v6 | kök klasör (`index.html`, `css/`, `js/`) | `games/celik-ufuk/` |
| 8 | **Voxel Haven** | Voxel Sandbox · Hayatta Kalma | `voxel-haven/` | `games/voxel-haven/` |
| 9 | **PC Tycoon 3D** | Simülasyon · Tycoon | `pc-tycoon-3d/` | `games/pc-tycoon-3d/` |
| 10 | **Black Rain** — Requiem | FPS · Dalga Hayatta Kalma | doğrudan `games/` içine eklendi | `games/black-rain/` |
| 11 | **Blacktide** — Kara Yelken Düellosu | Deniz Savaşı · Düello | doğrudan `games/` içine eklendi | `games/blacktide/` |
| 12 | **Formula Racer** — Las Vegas at Night | Yarış · Formula | doğrudan `games/` içine eklendi | `games/formula-racer/` |
| 13 | **Whitepass 4×4** — Alpine Off-Road Simulator | Simülasyon · Arazi Sürüşü | doğrudan `games/` içine eklendi | `games/whitepass-4x4/` |
| 14 | **Snow Racers Extreme** | Yarış · Kar Kızağı | `snow-racers-extreme/` | `games/snow-racers-extreme/` |
| 15 | **Playground: İnşa Et ve Patlat** | Sandbox · Yıkım Fiziği | `pleigraund-stroi-i-vzryvai/` | `games/pleigraund-stroi-i-vzryvai/` |
| 16 | **Aevum** — Çağları Aş · Uygarlığını Kur | Strateji · Gerçek Zamanlı | `aevum/` | `games/aevum/` |
| 17 | **Project Extreme Terrain** — Open World 4×4 | Simülasyon · Açık Dünya | `project-extreme-terrain/` | `games/project-extreme-terrain/` |
| 18 | **Grand Drive** — Auto Vice Miami | Açık Dünya · Aksiyon | `grand-drive-auto-vice-miami/` | `games/grand-drive-auto-vice-miami/` |
| 19 | **TRA: İzmir Kurye** — Kordon · Alsancak | Sürüş · Kurye Simülasyonu | `tra/hafif/` (hafif tarayıcı sürümü) | `games/tra/` |

> **Project Abyss** tek dosyalık (`PROJECT-ABYSS.html`) bir derleme olduğu için portala
> `games/project-abyss/index.html` olarak kopyalandı; hem sunucu üzerinden hem de doğrudan
> `index.html` ile (`file://`) açılabilir. Oyun içi dili İngilizcedir.

Orijinal klasörlere **dokunulmadı**; tüm oyunlar portal için kopyalandı. Oyunların
kayıtları tarayıcının `localStorage` alanında ayrı anahtarlarla tutulur.

### Portalın özellikleri

- **Öne çıkanlar vitrini** — otomatik dönen 7 slayt (Project Abyss, Saltwater, Blacktide, Formula Racer, TRA: İzmir Kurye, Voxel Haven, PC Tycoon 3D)
- **Koleksiyonlar** — ruh haline göre seçilmiş 4 oyun listesi (Açık Dünyada Kaybol, Hayatta Kalma Ustası, Nefesini Tut, Rahatla & Yönet)
- **Popüler Oyunlar Top 4** — senin oynama sayılarına göre şekillenen sıralama
- **Kategoriler** — Aksiyon, Nişancılık, Hayatta Kalma, Simülasyon, Açık Dünya, Strateji, Macera, Çok Oyunculu, Yeni Çıkanlar
- **Canlı arama** — Türkçe karakterlere duyarlı, eş anlamlı kelimelerle (ör. "fps", "dinozor", "gta", "minecraft", "döner")
- **Favoriler ve Son Oynadıklarım** — tarayıcıda saklanır
- **Oyun sayfası (modal)** — açıklama, özellikler, kontroller, ipuçları, oynama sayısı
- **Portal içi oynatıcı** — iframe ile oyunu portalda açar; **Çıkış**, **Favori**, **Kontroller**, **Yeniden Başlat**, **Tam Ekran**, **Yeni Sekmede Aç**
- **Rastgele Oyun** — karar veremeyenler için
- **Klavye kısayolları** — `/` arama, `Esc` açık pencereleri kapatır
- **Mobil uyumlu** — çekmece menü, 2 sütunlu oyun ızgarası, dokunmatik dostu kartlar
- **Derin bağlantılar** — `#oyun/saltwater`, `#tur/fps` gibi adresler paylaşılabilir / yenilenebilir
- **Gameverse üyelik planları** — Free, Plus ve Ultimate; plan seçimi, onay penceresi, demo fatura ve abonelik kayıtları (ödeme altyapısı bağlı değildir)
- **Premium kullanıcı paneli** — premium üyelik durumu, yenilenme tarihi, oynanan toplam oyun, toplam oyun süresi, kazanılan başarımlar, XP / seviye, rozetler, premium ödülleri, fatura ve abonelik geçmişi
- **Arkadaş sistemi** — arkadaş listesi, gelen / gönderilen istekler, oyuncu arama ve keşfetme, engelleme, kullanıcı şikâyeti
- **Yönetim paneli (Gameverse Admin)** — dashboard (toplam kullanıcı, premium üye, yayınlanan oyun, aktif etkinlik), kullanıcı yönetimi, premium üyelikler, paket oluşturma / düzenleme, oyun ve kategori ekleme / kaldırma, etkinlik oluşturma, ödül dağıtma, duyuru yayınlama, istatistikler ve şikâyet / moderasyon yönetimi. Demo yönetici şifresi: `admin123`

> Oyunlar klavye + fare için tasarlandığından en iyi deneyim masaüstü tarayıcıdadır
> (Chrome, Edge, Firefox). Oyun içinde fareyi serbest bırakmak için `Esc` tuşuna bas.
>
> Gameverse verileri (üyelik, XP, rozetler, arkadaşlar, yönetim ayarları) tarayıcının `localStorage` alanında
> `tdzgc_gameverse_v1` anahtarıyla saklanır. Topluluk, etkinlik, şikâyet ve istatistik verileri demo amaçlı
> başlangıç verileriyle gelir; gerçek bir sunucu / ödeme altyapısı yoktur.

---

## 📁 Klasör yapısı

```
tdz-game-center/
├── index.html                  Portal arayüzü
├── TDZ-Game-Center.bat         Çift tıkla çalıştır (Windows)
├── sunucu.py                   Python 3 yerel sunucusu (varsayılan port 8090)
├── sunucu.js                   Node.js yedek sunucusu
├── README.md                   Bu dosya
├── manifest.webmanifest        PWA / uygulama manifesti
├── assets/
│   ├── css/style.css           Portal stili
│   ├── css/gameverse.css       Üyelik, kullanıcı paneli, admin ve arkadaş sistemi stilleri
│   ├── js/games.js             Oyun kataloğu (tüm bilgiler burada)
│   ├── js/gameverse.js         Gameverse: planlar, panel, arkadaşlık, yönetim paneli
│   ├── js/app.js               Portal mantığı
│   ├── fonts/                  Outfit & Barlow Condensed (SIL OFL, latin + latin-ext)
│   └── img/
│       ├── favicon.svg
│       ├── icon-192.png / icon-512.png
│       ├── og-cover.jpg
│       └── screens/*.jpg       Oyun kapak görüntüleri (gerçek oyunlardan alındı)
└── games/
    ├── aevum/                  Aevum — 3B gerçek zamanlı strateji
    ├── black-rain/             Black Rain: Requiem (FPS · dalga hayatta kalma)
    ├── blacktide/              Blacktide — Kara Yelken Düellosu
    ├── celik-ufuk/
    ├── donercim-3d/            Dönercim 3D v1.0 (10 aşamalı tam sürüm)
    ├── formula-racer/          Formula Racer — Las Vegas at Night
    ├── grand-drive-auto-vice-miami/  Grand Drive — Auto Vice Miami
    ├── island-royale/
    ├── override-fps/           Override v1.0.4
    ├── pc-tycoon-3d/
    ├── pleigraund-stroi-i-vzryvai/   Playground: İnşa Et ve Patlat
    ├── primal-survival/
    ├── project-abyss/
    ├── project-extreme-terrain/      Project Extreme Terrain
    ├── saltwater/              Saltwater — Maravista Edition v0.5
    ├── snow-racers-extreme/    Snow Racers Extreme
    ├── tra/                    TRA: İzmir Kurye (hafif tarayıcı sürümü)
    ├── voxel-haven/
    └── whitepass-4x4/          Whitepass 4×4 — Alpine Off-Road Simulator
```

---

## ➕ Yeni oyun ekleme

1. Oyunun klasörünü `games/yeni-oyun/` altına kopyala (giriş dosyası `index.html` olmalı).
2. Kapak görüntüsünü `assets/img/screens/yeni-oyun.jpg` olarak ekle (16:9 önerilir).
3. `assets/js/games.js` dosyasındaki listeye yeni bir kayıt ekle:
   `id`, `title`, `genreLabel`, `genres`, `accent`, `icon`, `cover`, `url: 'games/yeni-oyun/'`, kontroller vb.
4. Portalı yenile — oyun otomatik olarak ızgarada, aramada ve kategorilerde görünür.

Sidebar sayaçları, popüler sıralaması ve arama sonuçları katalogdan otomatik hesaplanır.

---

## 🔧 Sorun giderme

| Sorun | Çözüm |
|---|---|
| `TDZ-Game-Center.bat` açılıp kapanıyor | Python 3 kurulu mu? `python --version` dene. Alternatif: `node sunucu.js` (Node 18+). |
| 8090 portu dolu | Sunucu boş portu otomatik bulur (8091, 8092…). Ya da `python sunucu.py --port 9000` kullan. |
| Oyun açılmıyor / siyah ekran | Sayfayı yenile (`F5`). Güncel Chrome/Edge/Firefox kullan. Oyun içi kayıtları sıfırlamak için tarayıcı sitesi verilerini temizle. |
| Fare oyundan çıkmıyor | Oyun içinde `Esc` tuşuna bas; üstteki **Çıkış** düğmesi oyunu kapatır. |
| Tam ekran çalışmıyor | Oynatıcı üst çubuğundaki **Tam Ekran** düğmesini kullan (tarayıcı F11'u da destekler). |
| Çok oyunculu (Çelik Ufuk) | Aynı tarayıcıda ikinci bir sekmede portalı aç; aynı oda adıyla katıl. |

---

## 📌 Kapsam notları

- **Dahil edilenler:** yukarıdaki 19 web oyunu (hepsi tarayıcıda çalışır). `project-abyss/` içindeki tek dosyalık derleme (`PROJECT-ABYSS.html`) portala kopyalandı; kaynak kodu (`src/`, `scripts/`) orijinal klasörde duruyor.
- **TRA notu:** `tra/` klasöründeki Unreal WebAssembly sürümü COOP/COEP başlıkları ve özel sunucu gerektirdiği için portala `tra/hafif/` altındaki **hafif tarayıcı sürümü** (`games/tra/`) eklendi. Bu sürüm statik sunucuda ve GitHub Pages’te çalışır.
- **Dahil edilmeyenler:**
  - `project-wild-west/` — kaynak kodunda stil dosyası (`css/style.css`) ve giriş betiği (`src/main.js`) henüz eksik; yapım aşamasında bir proje.
  - `vice-harbor/` — kaynak kodunda giriş dosyası (`index.html`) ve oyun döngüsü yok; yapım aşamasında bir proje.
  - `parfum/` — oyun değil, 3D parfüm şişesi vitrin deneyimi.
  - `deniz-animasyonu*.html` — oyun değil, deniz animasyonu demoları.
  - `Donercim3D/` — Unity masaüstü projesi; tarayıcıda çalışan sürümü `donercim-3d-web` olduğu için portalda bu sürüm kullanıldı (Unity derlemesi `Donercim3D\Build\Donercim3D\Donercim3D.exe` olarak yerinde duruyor).
  - `saltwater_backup_v01/` — Saltwater'ın eski yedeği.
  - `ai-kod-asistani/`, `server/`, `test/` — oyun dışı araçlar.

## 📜 Kaynaklar ve lisanslar

- Oyunlar: bu çalışma alanındaki özgün projeler (Three.js, Rapier, Vite vb. kullanılarak geliştirilmiş).
- Fontlar: **Outfit** ve **Barlow Condensed** — SIL Open Font License 1.1 (Google Fonts).
- İkonlar: portal için özel çizilmiş satır içi SVG'ler.
- Kapak görüntüleri: her oyunun kendi açılış ekranından Playwright ile alınmış gerçek ekran görüntüleri (`assets/img/screens/`).
