// Turkish translations. `ui` is keyed by the English source text used in the interface; `data` is keyed by database ids.
import { TR_ITEM_DESC, TR_SPECIES_TEXT, TR_NOTES } from './tr-data.js';
const items = {
  // resources
  wood: 'Odun', stone: 'Taş', thatch: 'Saz', fiber: 'Lif', flint: 'Çakmaktaşı', metal_ore: 'Metal Cevheri', metal_ingot: 'Metal Külçe', crystal: 'Kristal', obsidian: 'Obsidyen', charcoal: 'Odun Kömürü', hide: 'Deri', pelt: 'Kürk', keratin: 'Keratin', chitin: 'Kitin', bone: 'Kemik', feather: 'Tüy', oil: 'Yağ', pearl: 'Siyah İnci', resin: 'Bağlayıcı Reçine', black_powder: 'Kara Barut', plant_seed: 'Bitki Tohumu',
  // food
  sunberry: 'Güneş Meyvesi', emberberry: 'Kor Meyvesi', duskberry: 'Alacakaranlık Meyvesi', mushroom: 'Mantar', rare_mushroom: 'Işıkkapak', raw_meat: 'Çiğ Et', cooked_meat: 'Pişmiş Et', prime_meat: 'Çiğ Seçkin Et', cooked_prime: 'Seçkin Kavurma', raw_fish: 'Çiğ Balık', cooked_fish: 'Izgara Balık', egg: 'Yumurta', cooked_egg: 'Haşlanmış Yumurta', stew: 'Hayatta Kalan Çorbası', savory_ration: 'Lezzetli Azık',
  // consumables
  waterskin: 'Su Tulumu', healing_salve: 'İyileştirici Merhem', sedative_tonic: 'Yatıştırıcı Tonik', vigor_tonic: 'Canlandırıcı Tonik', fertile_egg: 'Döllenmiş Yumurta',
  // tools
  stone_pick: 'Taş Kazma', stone_hatchet: 'Taş Balta', metal_pick: 'Metal Kazma', metal_hatchet: 'Metal Balta', torch: 'Meşale', climb_claws: 'Tırmanma Pençeleri',
  // weapons
  spear: 'Mızrak', club: 'Kemik Sopa', sword: 'Kılıç', pike: 'Uzun Mızrak', slingshot: 'Sapan', bow: 'Yay', crossbow: 'Arbalet', carbine: 'Meridyen Karabini',
  // ammunition
  stone_arrow: 'Taş Ok', sedative_arrow: 'Yatıştırıcı Ok', metal_arrow: 'Metal Ok', cartridge: 'Fişek', sedative_dart: 'Yatıştırıcı Dart',
  // armour
  cloth_head: 'Kumaş Başlık', cloth_chest: 'Kumaş Tunik', cloth_legs: 'Kumaş Pantolon', cloth_feet: 'Kumaş Çizme', hide_head: 'Deri Başlık', hide_chest: 'Deri Yelek', hide_legs: 'Deri Pantolon', hide_feet: 'Deri Çizme', fur_head: 'Kürk Başlık', fur_chest: 'Kürk Mont', fur_legs: 'Kürk Pantolon', fur_feet: 'Kürk Çizme', scale_head: 'Pul Miğfer', scale_chest: 'Pul Göğüslük', scale_legs: 'Pul Dizlik', scale_feet: 'Pul Çizme', metal_head: 'Metal Miğfer', metal_chest: 'Metal Göğüslük', metal_legs: 'Metal Dizlik', metal_feet: 'Metal Çizme', diving_mask: 'Dalgıç Maskesi',
  // saddles
  saddle_light: 'Hafif Eyer', saddle_heavy: 'Ağır Eyer', saddle_sky: 'Gök Koşumu', saddle_aqua: 'Dalga Eyeri',
  // special
  relic_echo: 'Yankı Kalıntısı', relic_mire: 'Bataklık Kalıntısı', relic_frost: 'Ayaz Kalıntısı', relic_ember: 'Kor Kalıntısı', relic_tide: 'Gelgit Kalıntısı', warden_crest: 'Muhafız Arması', field_note: 'Saha Notu',
  // stations
  campfire: 'Kamp Ateşi', mortar: 'Havan ve Tokmak', storage_box: 'Depolama Sandığı', large_storage: 'Büyük Depolama Sandığı', sleeping_bag: 'Uyku Tulumu', bed: 'Yatak', forge: 'Arıtma Ocağı', smithy: 'Demirci Atölyesi', standing_torch: 'Ayaklı Meşale', trough: 'Yem Teknesi', crop_plot: 'Ekim Parseli', water_barrel: 'Yağmur Fıçısı', incubator: 'Sıcak Yuva'
};
const TIER = { wood: 'Ahşap', stone: 'Taş', metal: 'Metal' }, PART = { foundation: 'Temel', wall: 'Duvar', doorframe: 'Kapı Kasası', window: 'Pencere Duvarı', door: 'Kapı', ceiling: 'Tavan', roof: 'Eğimli Çatı', stairs: 'Merdiven', pillar: 'Sütun', fence: 'Çit', gate: 'Büyük Kapı' };
for (const t in TIER) for (const p in PART) items[`${t}_${p}`] = `${TIER[t]} ${PART[p]}`;

export const TR = {
  ui: {
    // main menu & modals
    'A shipwreck, an uncharted island, and thirty species that got here first.': 'Bir gemi enkazı, haritasız bir ada ve oraya ilk gelen otuz tür.',
    'Continue': 'Devam Et', 'New game': 'Yeni Oyun', 'Load game': 'Oyun Yükle', 'Settings': 'Ayarlar', 'Controls': 'Kontroller', 'day': 'gün',
    'This page cannot reach browser storage, so progress lasts only until you close it. Run the game from its own address to keep saves.': 'Bu sayfa tarayıcı depolamasına erişemiyor; ilerleme sayfayı kapatana kadar sürer. Kayıtları korumak için oyunu kendi adresinden başlat.',
    "Survivor's name": 'Hayatta kalanın adı', 'Castaway': 'Kazazede', 'Save slot': 'Kayıt yuvası', 'Slot': 'Yuva',
    'All slots are used. Starting will overwrite the chosen one.': 'Tüm yuvalar dolu. Başlamak seçilen yuvanın üzerine yazacak.',
    'Sandbox': 'Kum Havuzu', 'no hunger, thirst, weight or damage': 'açlık, susuzluk, ağırlık ve hasar yok',
    'Begin': 'Başla', 'Back': 'Geri', 'This will overwrite {name}, level {level}.': 'Bu, {name} adlı kaydın (seviye {level}) üzerine yazacak.',
    'Slot {n} is empty': 'Yuva {n} boş', 'Load': 'Yükle', 'Export': 'Dışa Aktar', 'Import save': 'Kayıt İçe Aktar', 'Delete': 'Sil',
    'Delete this save?': 'Bu kayıt silinsin mi?', '{name}, level {level}. This cannot be undone.': '{name}, seviye {level}. Bu işlem geri alınamaz.',
    'Level {level}, day {day}, {tames} companion, {time}': 'Seviye {level}, gün {day}, {tames} yoldaş, {time}',
    'Level {level}, day {day}, {tames} companions, {time}': 'Seviye {level}, gün {day}, {tames} yoldaş, {time}',
    'min': 'dk', 'h': 'sa', 'Save imported to slot {n}.': 'Kayıt {n}. yuvaya aktarıldı.',
    // settings
    'Graphics': 'Grafikler', 'Shadows': 'Gölgeler', 'Draw distance': 'Görüş mesafesi', 'Field of view': 'Görüş açısı', 'Mouse sensitivity': 'Fare hassasiyeti', 'Invert vertical look': 'Dikey bakışı ters çevir', 'Head bob': 'Kafa sallanması', 'Damage numbers': 'Hasar sayıları', 'Autosave every minute': 'Her dakika otomatik kaydet', 'Show frame rate': 'Kare hızını göster', 'Master volume': 'Ana ses', 'Effects': 'Efektler', 'Ambience': 'Ortam sesi', 'Music': 'Müzik', 'Difficulty': 'Zorluk', 'Mouse look': 'Fare ile bakış', 'Screen shake': 'Ekran sarsıntısı', 'Colour blind palette': 'Renk körü paleti', 'Language': 'Dil', 'Done': 'Tamam',
    'Low': 'Düşük', 'Medium': 'Orta', 'High': 'Yüksek', 'Ultra': 'Ultra', 'Auto': 'Otomatik', 'Off': 'Kapalı', 'Easy': 'Kolay', 'Normal': 'Normal', 'Hard': 'Zor',
    'Lock (pointer lock)': 'Kilitli (pointer lock)', 'Free (no cursor lock)': 'Serbest (imleç kilidi yok)', 'Deuteranopia': 'Döteranopi', 'Protanopia': 'Protanopi', 'Tritanopia': 'Tritanopi', 'English': 'English', 'Türkçe': 'Türkçe',
    // controls
    'Fixed keys': 'Sabit tuşlar', 'Hotbar': 'Kısayol çubuğu', 'Inventory': 'Envanter', 'Pause / close': 'Duraklat / kapat', 'Quick save': 'Hızlı kaydet', 'Zoom / rotate building': 'Yakınlaştır / yapıyı döndür', 'Click a key and press a new one. Esc cancels.': 'Bir tuşa tıkla ve yenisine bas. Esc iptal eder.', 'Reset to defaults': 'Varsayılanlara dön', 'Press a key…': 'Bir tuşa bas…',
    'Gamepad: left stick move, right stick look, RT attack, LT aim, A jump, B crouch, X interact, Y pack, LB view, RB whistle, Back map, Start pause, d-pad up/down hotbar.': 'Oyun kolu: sol çubuk hareket, sağ çubuk bakış, RT saldırı, LT nişan, A zıpla, B eğil, X etkileşim, Y çanta, LB bakış, RB ıslık, Back harita, Start duraklat, d-pad yukarı/aşağı kısayol.',
    'Move forward': 'İleri git', 'Move back': 'Geri git', 'Strafe left': 'Sola yan adım', 'Strafe right': 'Sağa yan adım', 'Jump / swim up / fly up': 'Zıpla / yüz / uç', 'Sprint': 'Koş', 'Crouch / dive / descend': 'Eğil / dal / alçal',
    'Interact, gather, ride': 'Etkileşim, topla, bin', 'Creature pack and taming': 'Yaratık çantası ve evcilleştirme', 'Whistle orders (hold)': 'Islık komutları (basılı tut)', 'First / third person': 'Birinci / üçüncü şahıs', 'Rotate building, change ammunition': 'Yapıyı döndür, mermi değiştir', 'Demolish what you look at': 'Baktığın yapıyı yık',
    'Crafting': 'Üretim', 'Blueprints': 'Planlar', 'Creatures': 'Yaratıklar', 'Map': 'Harita', 'Missions': 'Görevler',
    // pause & death
    'Paused': 'Duraklatıldı', '{name}, day {day}, {place}': '{name}, gün {day}, {place}', 'Resume': 'Devam', 'Save game': 'Oyunu Kaydet', 'Save and quit to menu': 'Kaydet ve menüye dön',
    'You died': 'Öldün', 'Your belongings are in a bag where you fell. It is marked on your map for an hour.': 'Eşyaların düştüğün yerde bir çantada. Haritanda bir saat boyunca işaretli.', 'Wake at {name} ({biome})': '{name} ({biome}) noktasında uyan', 'Wake on the beach': 'Kıyıda uyan',
    'Killed by': 'Öldüren:', 'You fell too far': 'Çok yüksekten düştün', 'You drowned': 'Boğuldun', 'You burned': 'Yandın', 'You froze to death': 'Donarak öldün', 'You died of heatstroke': 'Sıcaktan öldün', 'You died of thirst': 'Susuzluktan öldün', 'You starved': 'Açlıktan öldün', 'You bled out': 'Kan kaybından öldün', 'You were poisoned': 'Zehirlendin', 'Death by cactus': 'Bir kaktüs öldürdü',
    // ui manager
    'Close': 'Kapat', 'Put it in the journal': 'Günlüğe ekle', '{name} tamed': '{name} evcilleştirildi', 'Level {level}, {eff}% effectiveness.': 'Seviye {level}, %{eff} verim.', ' Needs a {saddle} to ride.': ' Binmek için {saddle} gerekli.', 'Name': 'İsim', 'Welcome': 'Hoş geldin', 'Cancel': 'İptal',
    // HUD
    'Freezing': 'Donuyor', 'Shaken': 'Sarsılmış', 'Blinded': 'Kör oldu', 'Bleeding': 'Kanıyor', 'Warm': 'Sıcak', 'Well rested': 'Dinlenmiş', 'Sheltered': 'Barınakta', 'Crouched': 'Eğilmiş', 'Overloaded': 'Aşırı Yüklü',
    'Click': 'Tıkla', 'Place': 'Yerleştir', 'or wheel to rotate': 'veya tekerlek: döndür', 'Click to look around': 'Etrafa bakmak için tıkla', 'Mouse look on — move the mouse to turn': 'Fare ile bakış açık — dönmek için fareyi oynat', 'Unconscious…': 'Baygın…',
    // save manager & game
    'Game saved': 'Oyun kaydedildi', 'Saved for this session only (browser storage is blocked here)': 'Yalnızca bu oturum için kaydedildi (tarayıcı depolaması engelli)', 'Save failed: {msg}': 'Kayıt başarısız: {msg}',
    'This file is not a valid save.': 'Bu dosya geçerli bir kayıt değil.', 'This file is not a Primal Survival save.': 'Bu dosya bir Primal Survival kaydı değil.', 'All slots are used. Delete a save before importing.': 'Tüm yuvalar dolu. İçe aktarmadan önce bir kaydı sil.',
    'Graphics set to {q} for a smoother frame rate': 'Daha akıcı kare hızı için grafikler {q} seviyesine alındı',
    'You feel stronger. Spend your points (press N for blueprints, I for stats)': 'Daha güçlüsün. Puanlarını harca (planlar için N, istatistikler için I)',
    'The tide comes in…': 'Dalga yaklaşıyor…', 'Day': 'Gün', 'Underground': 'Yeraltı', 'Dark': 'Karanlık', 'Level {level}': 'Seviye {level}',
    'Clear': 'Açık', 'Overcast': 'Kapalı', 'Rain': 'Yağmurlu', 'Thunderstorm': 'Gök Gürültülü Fırtına', 'Fog': 'Sisli', 'High Winds': 'Sert Rüzgâr', 'Snow': 'Karlı', 'Blizzard': 'Tipi',
    // inventory & crafting panels
    'Search…': 'Ara…', 'Sort': 'Sırala', 'Worn': 'Giyilen', 'Survivor': 'Hayatta Kalan', 'level {level}': 'seviye {level}', 'overloaded': 'aşırı yüklü', 'Take all': 'Hepsini al',
    'All': 'Tümü', 'Tools': 'Aletler', 'Weapons': 'Silahlar', 'Survival': 'Hayatta Kalma', 'Clothing': 'Giyim', 'Stations': 'İstasyonlar', 'Furniture': 'Mobilya', 'Saddles': 'Eyerler', 'Wood Building': 'Ahşap Yapı', 'Stone Building': 'Taş Yapı', 'Metal Building': 'Metal Yapı',
    '{pts} insight points · level {level}': '{pts} içgörü puanı · seviye {level}', 'Near: {list}': 'Yakında: {list}', 'By hand': 'Elle', 'Craftable only': 'Sadece üretilebilir', 'Learned': 'Öğrenildi', 'Level {level} · {pts} insight': 'Seviye {level} · {pts} içgörü', 'Can make {n}': '{n} adet yapılabilir', 'Missing materials': 'Malzeme eksik', 'Nothing matches.': 'Eşleşen yok.', 'Nothing here yet.': 'Burada henüz bir şey yok.', 'Queue': 'Sıra', 'click to cancel and refund': 'iptal ve iade için tıkla',
    'Armor': 'Zırh', 'Cold': 'Soğuk', 'Heat': 'Sıcaklık', 'Damage': 'Hasar', 'Torpor': 'Uyuşukluk', 'Made by hand': 'Elle yapılır', 'Made at {station} in {time}s': '{station} istasyonunda {time} sn', 'Already learned': 'Zaten öğrenildi', 'Learn for {pts} insight': '{pts} içgörü ile öğren', 'Craft': 'Üret', 'Craft {n}': '{n} Üret', 'All ({n})': 'Tümü ({n})', 'Learned: {name}': 'Öğrenildi: {name}',
    // round 2: stats, HUD plates, tooltips, creature panel, map, missions, events
    'You are freezing. Find fire, shelter or warmer clothes.': 'Donuyorsun. Ateş, barınak veya daha kalın giysiler bul.', 'The heat is draining you. Drink, find shade or wear lighter clothes.': 'Sıcak seni tüketiyor. Su iç, gölgeye geç veya daha hafif giyin.', 'You are hungry. Eat something soon.': 'Acıktın. Bir an önce bir şeyler ye.', 'You are thirsty. Find fresh water.': 'Susadın. Tatlı su bul.', 'Low oxygen! Surface now.': 'Oksijen azalıyor! Hemen yüzeye çık.', 'Out of breath': 'Nefesin tükendi', 'You are badly wounded': 'Ağır yaralısın',
    'Unconscious': 'Baygın', 'Taming': 'Evcilleştirme', 'Male': 'Erkek', 'Female': 'Dişi', 'Baby': 'Yavru', 'Juvenile': 'Genç', 'Adolescent': 'Ergen', 'Adult': 'Yetişkin', 'Trust': 'Güven', 'Passive': 'Pasif', 'Neutral': 'Nötr', 'Aggressive': 'Saldırgan', 'Ruler of the island': 'Adanın hükümdarı', 'torpor': 'uyuşukluk', 'Night': 'Gece', 'Daytime': 'Gündüz',
    'Roaming': 'Geziniyor', 'Eating': 'Yiyor', 'Drinking': 'İçiyor', 'Sleeping': 'Uyuyor', 'Investigating': 'Araştırıyor', 'Fleeing': 'Kaçıyor', 'Hunting': 'Avlıyor', 'Attacking': 'Saldırıyor', 'Defending': 'Savunuyor', 'Warning': 'Uyarıyor', 'Following': 'Takip ediyor', 'Returning home': 'Eve dönüyor', 'Staying': 'Bekliyor', 'Moving': 'Hareket ediyor', 'Guarding': 'Koruyor', 'Curious': 'Meraklı', 'Resting': 'Dinleniyor',
    'Health': 'Sağlık', 'Stamina': 'Dayanıklılık', 'Oxygen': 'Oksijen', 'Food': 'Tokluk', 'Water': 'Su', 'Weight': 'Ağırlık', 'Melee': 'Yakın Dövüş', 'Fortitude': 'Metanet', 'Speed': 'Hız',
    'More damage before you fall': 'Düşmeden önce daha fazla hasar', 'Sprint, climb and swing for longer': 'Daha uzun koş, tırman ve savur', 'Stay underwater longer, swim calmer': 'Suda daha uzun kal, daha rahat yüz', 'Go further between meals': 'Öğünler arası daha dayan', 'Go further between drinks': 'Suyunu daha uzun idare et', 'Carry more before slowing down': 'Yavaşlamadan daha fazla taşı', 'Hit and harvest harder (%)': 'Daha sert vur ve topla (%)', 'Resist cold, heat and torpor': 'Soğuğa, sıcağa ve uyuşukluğa diren',
    'Comfortable from': 'Rahat aralık', 'Raise {name}': '{name} artır',
    'Wear': 'Giy', 'Consume': 'Tüket', 'Place': 'Yerleştir', 'Use': 'Kullan', 'Transfer': 'Aktar', 'Split half': 'Yarıya böl', 'Drop one': 'Birini bırak', 'Drop all': 'Hepsini bırak', 'Drop': 'Bırak',
    'Cold protection': 'Soğuk koruması', 'Heat protection': 'Sıcak koruması', 'Warmth (s)': 'Isı (sn)', 'Durability': 'Dayanıklılık', 'Species': 'Tür', 'Incubated': 'Kuluçka', 'each': 'adet',
    'That does not go there': 'Buraya olmaz', 'Cannot be saddled': 'Eyer takılamaz', 'No room': 'Yer yok', 'Stack to here': 'Buraya yığ', 'Burning: put out': 'Yanıyor: söndür', 'Light the fire': 'Ateşi yak', 'Fuel for {s}s': '{s} sn yakıt', 'Add wood as fuel, then light it': 'Yakıt olarak odun ekle, sonra yak',
    'Smelts 2 ore into 1 ingot, and wood into charcoal.': '2 cevheri 1 külçeye, odunu da kömüre çevirir.', 'Cooks meat, fish and eggs placed inside.': 'İçine konan et, balık ve yumurtayı pişirir.', 'Hungry companions within 22 m eat from here.': '22 m içindeki aç yoldaşlar buradan yer.',
    'Double-click to use or wear. Shift-click to move quickly. Right-click for more. Drag outside to drop.': 'Kullanmak veya giymek için çift tıkla. Hızlı taşımak için Shift+tıkla. Dahası için sağ tıkla. Bırakmak için dışarı sürükle.',
    'Companions': 'Yoldaşlar', 'Companions ({n})': 'Yoldaşlar ({n})', 'Field guide': 'Alan Rehberi', 'No companions yet. A Dodo is a good first friend: hold Sunberries and offer them by hand.': 'Henüz yoldaşın yok. Dodo iyi bir ilk dosttur: Güneş Meyvesi tut ve elle uzat.', 'Remembered': 'Anılanlar',
    'Not yet seen': 'Henüz görülmedi', 'Herbivore': 'Otçul', 'Predator': 'Yırtıcı', 'Aquatic': 'Su Altı', 'Flyer': 'Uçan', 'Small': 'Küçük',
    'Temperament': 'Mizaç', 'Runs from you': 'Senden kaçar', 'Keeps its distance': 'Mesafesini korur', 'Peaceful until crowded': 'Sıkıştırılana dek barışçıl', 'Defends its ground': 'Toprağını savunur', 'Attacks on sight': 'Görünce saldırır', 'Apex predator': 'Zirve yırtıcısı', 'Bold in numbers': 'Kalabalıkta cesur', 'Fearless and harmless': 'Korkusuz ve zararsız', 'Follows the kill': 'Leşin peşinden gider', 'Friendly': 'Canayakın',
    'Lives in': 'Yaşam alanı', 'Active hours': 'Aktiflik', 'Diet': 'Beslenme', 'Meat': 'Et', 'Plants': 'Bitkiler', 'Anything': 'Her şey', 'Special': 'Özel Yetenek', 'Knock out, then feed': 'Bayılt, sonra besle', 'By hand': 'Elle', 'crouched': 'eğilerek', 'Favourite food': 'Favori yemek', 'Rides': 'Binek', 'Cannot be ridden': 'Binilemez', 'Young': 'Yavru', 'Eggs, {a} to {b}°C': 'Yumurta, {a} ile {b}°C arası', 'Live birth': 'Doğrudan doğum', 'Health / Speed': 'Sağlık / Hız',
    'Get within 45 metres of this creature to record it.': 'Bu yaratığı kaydetmek için 45 metreye yaklaş.', 'Generation': 'Nesil', 'Mutations': 'Mutasyon', 'mutation': 'mutasyon', 'mutations': 'mutasyon', 'Wants {care}': 'İstiyor: {care}', 'a cuddle': 'sevgi gösterisi', 'a treat from your hand': 'elden ödül', 'a walk beside you': 'yanında yürüyüş',
    'Experience': 'Deneyim', 'points to spend': 'harcanacak puan', 'Order': 'Emir', 'Follow': 'Takip et', 'Stay': 'Bekle', 'Guard here': 'Burada koru', 'Go to base': 'Üsse dön', 'Temper': 'Huy', 'Doing': 'Şu an', 'Bond': 'Bağ', 'Distance': 'Mesafe', 'Elsewhere': 'Uzakta', 'Kills': 'Öldürme', 'Parents': 'Ebeveynler', 'and': 've',
    'Looking for a mate': 'Eş arıyor', 'Allow breeding': 'Çiftleşmeye izin ver', 'Release': 'Serbest bırak', 'Resting {n} min': 'Dinleniyor {n} dk',
    'pack': 'çantası', 'Saddled and ready': 'Eyerli ve hazır', 'Drop a {saddle} here': 'Buraya {saddle} bırak', 'This species cannot be ridden': 'Bu tür binilemez', 'Feed it': 'Besle', 'Put food in here. It eats when hungry.': 'Buraya yemek koy. Acıkınca yer.', 'Unconscious for about {n} min': 'Yaklaşık {n} dk baygın kalır', 'Effectiveness': 'Verim', 'favourite': 'favori', 'about {n} min': 'yaklaşık {n} dk', 'Sedate ({a} tonics, {b} duskberries)': 'Uyut ({a} tonik, {b} alacakaranlık meyvesi)', 'An alpha answers to no one.': 'Alfa kimseye kulak vermez.', 'This species only trusts an open hand. Offer food while it is awake.': 'Bu tür yalnızca açık ele güvenir. Uyanıkken yemek uzat.', 'Release {name}?': '{name} serbest bırakılsın mı?', '{name} will return to the wild for good.': '{name} sonsuza dek vahşi doğaya dönecek.', '{name} is free again': '{name} yeniden özgür', 'Keep {name} close to a willing mate of the same species': '{name} adlı yoldaşı aynı türden istekli bir eşe yakın tut',
    'Move to': 'Buraya git', 'Attack': 'Saldır', 'Stop': 'Dur', 'Guard area': 'Bölgeyi koru', 'Return to base': 'Üsse dön', 'Stay close to me': 'Yanımda kal', 'Hold position': 'Yerini koru', 'Go where I am looking': 'Baktığım yere git', 'Attack what I am looking at': 'Baktığım şeye saldır', 'Break off the attack': 'Saldırıyı kes', 'Patrol and defend this spot': 'Bu noktayı koru ve devriye gez', 'Go back to my bed or foundation': 'Yatağıma veya temelime dön', 'Never fight': 'Asla savaşma', 'Fight back when attacked': 'Saldırılınca karşılık ver', 'Attack hostile creatures on sight': 'Düşman yaratıklara görünce saldır', 'To base': 'Üsse', 'Guard': 'Koru', 'Move the mouse to an order': 'Bir emre doğru fareyi oynat', '{n} nearby': 'yakında {n}',
    'World map': 'Dünya haritası', 'Places': 'Yerler', '{a} of {b}': '{a} / {b}', 'Click the map to set a marker. Scroll to zoom, drag to pan.': 'İşaret koymak için haritaya tıkla. Yakınlaştırmak için tekerlek, kaydırmak için sürükle.', 'Clear marker': 'İşareti kaldır',
    'Missions ({a}/{b})': 'Görevler ({a}/{b})', 'Journal pages ({a}/{b})': 'Günlük sayfaları ({a}/{b})', 'Perks ({n})': 'Perkler ({n})', 'Tracking': 'Takip ediliyor', 'Track': 'Takip et', 'Complete': 'Tamamlandı', 'Locked': 'Kilitli', 'Finish “{title}” first.': 'Önce “{title}” görevini bitir.', 'Missing page': 'Kayıp sayfa', 'Somewhere on the island.': 'Adanın bir yerinde.', 'Active': 'Etkin', 'From “{title}”': '“{title}” görevinden',
    'UI scale': 'Arayüz ölçeği', 'Small': 'Küçük', 'Large': 'Büyük', 'Extra large': 'Çok büyük',
    'Dodge / roll': 'Yuvarlan / atıl', 'Photo mode (hide HUD)': 'Fotoğraf modu (HUD gizle)', 'Photo mode on — P to exit': 'Fotoğraf modu açık — çıkmak için P', 'Photo mode off': 'Fotoğraf modu kapalı',
    'Last saved: {time} ago': 'Son kayıt: {time} önce', 'Saved just now': 'Az önce kaydedildi', 's': 'sn',
    'Supplies washed ashore': 'Kıyıya erzak vurdu', 'A crate is waiting where the marker points': 'İşaretin gösterdiği yerde bir sandık seni bekliyor', 'Washed-up supplies': 'Kıyıya vuran erzak', 'Meteor fall': 'Göktaşı düştü', 'Something struck the ground nearby': 'Yakınlara bir şey çakıldı', 'Meteorite': 'Göktaşı', 'Beasts on the move': 'Yaratıklar yollarda', '{species} have been seen nearby': 'Yakınlarda {species} görüldü', 'A meteor streaked across the sky': 'Gökyüzünden bir göktaşı geçti'
  },
  data: {
    items, itemDesc: TR_ITEM_DESC, speciesText: TR_SPECIES_TEXT, notes: TR_NOTES,
    species: {
      parasaur: 'Parasaurolophus', trike: 'Triceratops', stego: 'Stegosaurus', bronto: 'Brontosaurus', anky: 'Ankylosaurus', iguanodon: 'Iguanodon', galli: 'Gallimimus', moschops: 'Moschops', pachy: 'Pachycephalosaurus', mammoth: 'Mamut', rex: 'Tyrannosaurus', raptor: 'Raptor', spino: 'Spinosaurus', carno: 'Carnotaurus', dilo: 'Dilophosaurus', allo: 'Allosaurus', theri: 'Therizinosaurus', megalo: 'Megalosaurus', megalodon: 'Megalodon', ichthy: 'Ichthyosaurus', plesio: 'Plesiosaurus', mosa: 'Mosasaurus', dunkle: 'Dunkleosteus', pteranodon: 'Pteranodon', argentavis: 'Argentavis', quetzal: 'Quetzalcoatlus', tapejara: 'Tapejara', dodo: 'Dodo', compy: 'Compsognathus', lystro: 'Lystrosaurus'
    },
    biomes: { ocean: 'Açık Deniz', beach: 'Kıyı Şeridi', grassland: 'Uzun Otlaklar', jungle: 'Kehribar Ormanı', pine: 'Sessiz Çamlık', swamp: 'Sazlık Bataklığı', mountain: 'Gri Omuzlar', snow: 'Varkuun Kar Ovaları', volcanic: 'Kor Yamaçları', badlands: 'Kızılsırt Masaları', cave: 'Yeraltı' },
    missions: {
      land: { title: 'Kıyıya Vurmak', blurb: 'Sahip olduğun her şey körfezin dibinde. Kıyının verdikleriyle başla.', steps: ['Çalılardan Lif topla', 'Taş ve Çakmaktaşı topla', 'Ağaca vurup Odun çıkar'] },
      tools: { title: 'Kenar ve Sivri Uç', blurb: 'Çakmaktaşı, sopa, sicim. İnsanlar daha azıyla daha çok şey yaptı.', steps: ['Taş Kazma üret', 'Taş Balta üret', '50 Odun topla'] },
      fire: { title: 'İlk Gece', blurb: 'Hava soğuyor, tepeli küçük yaratıklar karanlıkta avlanıyor. Ateş ikisine de iyi gelir.', steps: ['Kamp Ateşi üret ve yerleştir', 'Temiz su iç', 'Biraz et pişir'] },
      shelter: { title: 'Dört Duvar', blurb: 'Çatı varsa hava artık başkasının derdi.', steps: ['Bir Temel yerleştir', '4 duvar, kapı kasası veya pencere yerleştir', 'Bir Tavan veya Eğimli Çatı ekle', 'Bir Kapı tak'] },
      metal: { title: 'Metal Çağı', blurb: 'Çamların arasında ve yukarılarda cevher damarları parlıyor. Ocak ve demirci atölyesi onları kalıcı aletlere çevirir.', steps: ['Metal Cevheri çıkar', '6 Metal Külçe dök', 'Metal bir alet üret'] },
      dodo: { title: 'Adı Öğle Yemeği Olan Dost', blurb: "Dodolar hiçbir şeyden korkmaz, Güneş Meyvesi'ne bayılır. Birkaç tane tut ve elle uzat.", steps: ['Bir Dodo evcilleştir'] },
      ko: { title: 'Baygın', blurb: 'Büyük yaratıklar önce bayıltılmalı. Uyuşukluğunu artır, sonra uyurken besle.', steps: ['Bir yaratığı bayılt', 'Yemle bir yaratık evcilleştir'] },
      ride: { title: 'Yerden Yükselmek', blurb: 'Bir eyer, adanın boyutunu değiştirir.', steps: ['Bir eyer üret', 'Bir yaratığa bin', 'Islıkla komut ver'] },
      wings: { title: "Varga'nın 41. Günü", blurb: 'Günlük sayfaları açık: gökyüzü buna değer.', steps: ['Uçan bir yaratık evcilleştir', 'Ona bin'] },
      brood: { title: 'Yeni Kan', blurb: 'Aynı türden iki evcil, güvenli bir yer ve sabır.', steps: ['İki yaratığı çiftleştir', 'Bir yavruyu yetişkinliğe büyüt'] },
      look: { title: 'Araziyi Tanı', blurb: 'Hiç görmediğin bir yerde yol planlayamazsın.', steps: ['4 adlandırılmış yer keşfet'] },
      ruins: { title: 'Bizden Eski', blurb: 'Bu sütun dizilerini birileri yaptı, hem de Keşif Ekibi değil.', steps: ['Bir harabeyi ziyaret et', '3 günlük sayfası oku', 'Bir vazo veya sandık aç'] },
      cave: { title: 'Karanlığa İniş', blurb: 'Yamaçlar nefes alıyor. Işık, kazma ve dişli birini getir.', steps: ['Bir mağaraya gir', '10 Kristal topla'] },
      peak: { title: 'Dünyanın Çatısı', blurb: 'Varkuun Dağı. Kürk ya da bir mamut getir.', steps: ["Varkuun Zirvesi'ne ulaş"] },
      deep: { title: 'Dalgaların Altında', blurb: 'Deniz tabanı, kimsenin haritalamadığı ikinci bir ada.', steps: ['5 Siyah İnci topla', '5 Yağ topla'] },
      hunt: { title: 'Av Değil', blurb: 'Er ya da geç biri kavga çıkarır.', steps: ['Bir silah üret', '3 yırtıcıyı alt et'] },
      alpha: { title: 'Daha Büyük Dişler', blurb: 'Hiç kaybetmemiş birini alt et.', steps: ['Zirve yırtıcısını alt et'] },
      relics: { title: 'Beş Derin Yer', blurb: "Beş mağaza, beş kalıntı. Oduya onları birleştirmenin kötü fikir olduğunu düşünüyordu. Muhtemelen haklıydı.", steps: ['Beş kalıntının hepsini topla'] },
      king: { title: 'Yaşlı Kral', blurb: "Beşini Güneş Batığı Saray'a götür ve kürsüde birini kullan. Duyacaktır.", steps: ["Güneş Batığı Saray'da Yaşlı Kral'ı çağır", 'Onu yen'] }
    },
    perks: {
      forager: ['Toplayıcı', 'Her bitkiden yarım kat fazla verim'], forester: ['Ormancı', 'Ağaç ve kayadan %20 daha fazla'], beastfriend: ['Can Dostu', 'Yaratıklar %30 daha hızlı evcilleşir'], artisan: ['Zanaatkâr', '%35 daha hızlı üretim'], ghost: ['Sessiz Adım', 'Yırtıcılar seni daha geç fark eder'], warden: ['Adanın Muhafızı', "Yaşlı Kral'ı yendin"]
    }
  }
};
