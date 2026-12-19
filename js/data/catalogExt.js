// =====================================================================
// VANTAGE: World PvP - js/data/catalogExt.js
// KOZMETİK KATALOĞU GENİŞLEMESİ (Revizyon 35, Aşama D). Sunucu + istemci ortak, Phaser yok.
//
// js/data/cosmetics.js bu dosyadaki satırları KENDİ satır biçimleriyle birleştirir (aynı `mk` üreticisi, aynı fiyat
// tabloları, aynı sade tonlama). Yani buradaki her satır, cosmetics.js'teki elle yazılmış satırlarla BİREBİR aynı şekildedir:
//
//   EMBLEMS_EXT  [id, ad, nadirlik, simge, renk]
//   FRAMES_EXT   [id, ad, nadirlik, tür, renk1, renk2]
//   BORDERS_EXT  [id, ad, nadirlik, renk]
//   TRAILS_EXT   [id, ad, nadirlik, renk, renk2]
//   PATTERNS_EXT [id, ad, nadirlik]                 (çizim türü = id; js/ui/CosmeticArt.js -> patternFactor)
//   BLASTS_EXT   [id, ad, nadirlik, renk1, renk2, şekil]
//   TITLES_EXT   [id, ad, nadirlik]
//   BLDGS_EXT    [id, ad, nadirlik, plaka, parıltı]
//   VICTORIES_EXT[id, ad, nadirlik, palet, şekil]
//   ELIMS_EXT    [id, ad, nadirlik, palet, şekil]
//   CARDS_EXT    [id, ad, nadirlik, tür, renk1, renk2]
//   MAPTHEMES_EXT[id, ad, nadirlik, renkler]
//   SHIPS_EXT    [id, ad, nadirlik, tür, gövde, vurgu]   (YENİ slot: GEMİ SKİNİ, Aşama E'de çizilir)
//   ULTRA_SETS   : üç MİTİK ultra set (her biri 12 slotun birer MİTİK parçası; sabit 20.000 Jeton)
//
// Ürünlerin büyük kısmı renk yolu (colorway) x çizim türü kombinasyonlarıdır; bu yüzden hepsi mevcut çizicilerle
// (CosmeticArt / Effects / Neon) ÇİZİLİR. Yeni çizim yalnızca yeni toprak desenleri (patternFactor) ve gemi skinleri içindir.
// Nadirlik yeni sınıfları: 'basic' (TEMEL, Yaygın'ın altı) ve 'mythic' (MİTİK, Efsanevi'nin üstü).
// =====================================================================

// ---------------------------------------------------------------------
// RENK YOLLARI: anahtar -> [Türkçe ad, renk1 (açık / vurgu), renk2 (koyu / ikincil)]
// ---------------------------------------------------------------------
export const COLORWAYS = Object.freeze({
  komur: Object.freeze(['Kömür', 0x6b7280, 0x1f2937]),
  pas: Object.freeze(['Pas', 0xb45f3c, 0x6b3320]),
  kum: Object.freeze(['Kum', 0xd6c08a, 0x8a7a4a]),
  zeytin: Object.freeze(['Zeytin', 0x8a9a45, 0x3f4a1c]),
  lacivert: Object.freeze(['Lacivert', 0x3b5b9a, 0x1e2f55]),
  gumus: Object.freeze(['Gümüş', 0xcbd5e1, 0x7b8794]),
  bakir: Object.freeze(['Bakır', 0xd08a52, 0x7a4a24]),
  gri: Object.freeze(['Gri', 0x9aa3ad, 0x4b5563]),
  mavi: Object.freeze(['Mavi', 0x5aa9e6, 0x1f4e79]),
  yesil: Object.freeze(['Yeşil', 0x4caf6a, 0x1f5e35]),
  bordo: Object.freeze(['Bordo', 0xa23a4a, 0x5a1a28]),
  kizil: Object.freeze(['Kızıl', 0xe0453a, 0x7a1d18]),
  zumrut: Object.freeze(['Zümrüt', 0x2fbf8a, 0x0f5e44]),
  mor: Object.freeze(['Mor', 0x9b6bd6, 0x4a2a7a]),
  turuncu: Object.freeze(['Turuncu', 0xf08a2a, 0x8a4208]),
  mercan: Object.freeze(['Mercan', 0xff7f6e, 0xa8403a]),
  turkuaz: Object.freeze(['Turkuaz', 0x2ec4c4, 0x0f6666]),
  gece: Object.freeze(['Gece', 0x4a5a9a, 0x0f1730]),
  kehribar: Object.freeze(['Kehribar', 0xf2b441, 0x8a5a0a]),
  safir: Object.freeze(['Safir', 0x3d7bff, 0x12388f]),
  yakut: Object.freeze(['Yakut', 0xe0245e, 0x7a0a30]),
  ametist: Object.freeze(['Ametist', 0xb06bff, 0x5a2a99]),
  obsidyen: Object.freeze(['Obsidyen', 0x5a6070, 0x0a0c10]),
  altin: Object.freeze(['Altın', 0xf5b83d, 0x8a5a0a]),
  pembe: Object.freeze(['Pembe', 0xf08ab8, 0x8a2a5a]),
  buz: Object.freeze(['Buz', 0xbfeaff, 0x5aa9c8]),
  lav: Object.freeze(['Lav', 0xff6a1a, 0x8a1a0a]),
  zehir: Object.freeze(['Zehir', 0x9be22a, 0x3f6a0a]),
  elektrik: Object.freeze(['Elektrik', 0x4df0ff, 0x0a5a8a]),
  gunbatimi: Object.freeze(['Gün Batımı', 0xff9a5a, 0xb02a5a]),
  orman: Object.freeze(['Orman', 0x3f8a4a, 0x16401f]),
  col: Object.freeze(['Çöl', 0xe0b36a, 0x9a6a2a]),
  celik: Object.freeze(['Çelik', 0x8aa0b8, 0x3a4a5e]),
  kar: Object.freeze(['Kar', 0xf0f6ff, 0x9ab0c8]),
  gul: Object.freeze(['Gül', 0xe88aa0, 0x8a3a50]),
});

/** Renk yolundan sevk satırı: [anahtar, ad, renk1, renk2]. */
const ways = (keys) => keys.map((k) => ({ key: k, name: COLORWAYS[k][0], c1: COLORWAYS[k][1], c2: COLORWAYS[k][2] }));

// ---------------------------------------------------------------------
// AMBLEMLER (elle seçilmiş; her biri farklı bir simge)
// ---------------------------------------------------------------------
const emblemBlock = (rarity, rows) => rows.map(([id, name, icon, color]) => [id, name, rarity, icon, color]);

export const EMBLEMS_EXT = Object.freeze([
  // TEMEL
  ...emblemBlock('basic', [
    ['rooster', 'Horoz', 'eg_rooster', 0xd08a52], ['hound', 'Av Köpeği', 'eg_dog', 0xa8855a], ['cat', 'Kedi', 'eg_cat', 0x9aa3ad],
    ['duck', 'Yaban Ördeği', 'eg_duck', 0x6aa070], ['fish', 'Balık', 'eg_fish', 0x5aa9e6], ['pine', 'Çam', 'eg_pine', 0x3f8a4a],
    ['cactus', 'Kaktüs', 'eg_cactus', 0x7a9a4a], ['mountain', 'Dağ', 'eg_mountain', 0x8a94a0], ['bell', 'Çan', 'eg_bell', 0xd6b25a],
    ['key', 'Anahtar', 'eg_key', 0xc8a85a], ['target', 'Hedef', 'eg_target', 0xc84a4a], ['brick', 'Tuğla', 'eg_brick', 0xb45f3c],
    ['camp', 'Kamp', 'eg_tent', 0x9a8a5a], ['wheat', 'Başak', 'eg_wheat', 0xd6b25a], ['leaf', 'Yaprak', 'eg_leaf', 0xb4783a],
    ['shell', 'Deniz Kabuğu', 'eg_shell', 0xe0c8a8], ['magnet', 'Mıknatıs', 'eg_magnet', 0xc84a4a], ['wrench', 'İngiliz Anahtarı', 'eg_wrench', 0x9aa3ad],
    ['gear', 'Dişli', 'eg_gear', 0x8a94a0], ['pickaxe', 'Kazma', 'eg_pickaxe', 0x9a8a7a],
  ]),
  // YAYGIN
  ...emblemBlock('common', [
    ['swan', 'Kuğu', 'eg_swan', 0xe6edf3], ['squirrel', 'Sincap', 'eg_squirrel', 0xc08a4a], ['hedgehog', 'Kirpi', 'eg_hedgehog', 0xa8855a],
    ['kangaroo', 'Kanguru', 'eg_kangaroo', 0xc4955a], ['giraffe', 'Zürafa', 'eg_giraffe', 0xe0b36a], ['bull', 'Boğa', 'eg_bull', 0xa8651f],
    ['gorilla', 'Goril', 'eg_gorilla', 0x6b7280], ['monkey', 'Maymun', 'eg_monkey', 0xa8855a], ['zebra', 'Zebra', 'eg_zebra', 0xe6edf3],
    ['parrot', 'Papağan', 'eg_parrot', 0x3ddc97], ['flamingo', 'Flamingo', 'eg_flamingo', 0xf08ab8], ['penguin', 'Penguen', 'eg_penguin', 0x7dd3fc],
    ['turtle', 'Kaplumbağa', 'eg_turtle', 0x4caf6a], ['crab', 'Yengeç', 'eg_crab', 0xe0453a], ['lobster', 'Istakoz', 'eg_lobster', 0xd04a3a],
    ['dolphin', 'Yunus', 'eg_dolphin', 0x38bdf8], ['whale', 'Balina', 'eg_whale', 0x5aa9e6], ['lizard', 'Kertenkele', 'eg_lizard', 0x84cc16],
    ['bee', 'Arı', 'eg_bee', 0xf5b83d], ['butterfly', 'Kelebek', 'eg_butterfly', 0x7dd3fc], ['ant', 'Karınca', 'eg_ant', 0xb45f3c],
    ['palm', 'Palmiye', 'eg_palm', 0x3f8a4a], ['maple', 'Akçaağaç', 'eg_maple', 0xd0603a], ['sunflower', 'Ayçiçeği', 'eg_sunflower', 0xf5b83d],
    ['bolt2', 'Cıvata', 'eg_nutbolt', 0x9aa3ad], ['pin', 'İğne', 'eg_pin', 0xe0453a], ['nazar', 'Nazar', 'eg_evileye', 0x3b82f6],
    ['hammer', 'Çekiç', 'eg_hammer', 0x9a8a7a], ['axe', 'Balta', 'eg_axe', 0xb4783a], ['lantern', 'Fener', 'eg_lantern', 0xe0453a],
  ]),
  // NADİR
  ...emblemBlock('rare', [
    ['peacock', 'Tavus', 'eg_peacock', 0x2ec4c4], ['trex', 'Dev Sürüngen', 'eg_trex', 0x6aa070], ['sauropod', 'Uzun Boyun', 'eg_sauropod', 0x4caf6a],
    ['unicorn', 'Tek Boynuz', 'eg_unicorn', 0xe0c0f0], ['pufferfish', 'Kirpi Balığı', 'eg_puffer', 0xd6b25a], ['squid', 'Mürekkep Balığı', 'eg_squid', 0xb06bff],
    ['dove', 'Güvercin', 'eg_dove', 0xe6edf3], ['hammerpick', 'Çekiç ve Kazma', 'eg_pickhammer', 0x9aa3ad], ['tools', 'Alet Takımı', 'eg_tools', 0x8aa0b8],
    ['firecracker', 'Fişek', 'eg_dynamite', 0xe0453a], ['fist', 'Yumruk', 'eg_glove', 0xc84a4a], ['canoe', 'Kano', 'eg_canoe', 0xb4783a],
    ['sailboat', 'Yelkenli', 'eg_sailboat', 0x7dd3fc], ['ship', 'Muharebe Gemisi', 'eg_ship', 0x8aa0b8], ['plane', 'Uçak', 'eg_airplane', 0xcbd5e1],
    ['heli', 'Helikopter', 'eg_heli', 0x6aa070], ['train', 'Lokomotif', 'eg_train', 0x6b7280], ['motorbike', 'Motosiklet', 'eg_motorbike', 0xe0453a],
    ['tractor', 'Traktör', 'eg_tractor', 0xc8a85a], ['blast', 'Patlama', 'eg_blast', 0xf08a2a], ['scale', 'Terazi', 'eg_scales', 0xd6b25a],
    ['orb', 'Küre', 'eg_crystal', 0xb06bff], ['telescope', 'Dürbün', 'eg_microscope', 0x9aa3ad], ['hourglass', 'Kum Saati', 'eg_hourglass', 0xd6b25a],
    ['amphora', 'Amfora', 'eg_amphora', 0x9a8a7a], ['tent', 'Karargâh Çadırı', 'eg_circus', 0xe0453a], ['ring', 'Mühür Yüzüğü', 'eg_ring', 0xf5b83d],
    ['anchor2', 'Gemi Çapası', 'eg_lifebuoy', 0xe0453a], ['badge', 'Rozet', 'eg_rosette', 0xd6b25a], ['rosette', 'Madalya Gülü', 'eg_awareness', 0xe0453a],
    ['fireext', 'Yangın Tüpü', 'eg_extinguisher', 0xe0453a], ['radio', 'Telsiz', 'eg_radio', 0x8a94a0], ['binoc', 'Çift Dürbün', 'eg_magnifier', 0x9aa3ad],
  ]),
  // DESTANSI
  ...emblemBlock('epic', [
    ['sparkles', 'Kıvılcım Yağmuru', 'eg_sparkles', 0xffd37a], ['swirl', 'Girdap', 'eg_cyclone', 0x38bdf8], ['thunder', 'Gök Gürültüsü', 'eg_storm', 0xfde047],
    ['newmoon', 'Kararan Ay', 'eg_moonwane', 0x7c3aed], ['fullmoon', 'Dolunay', 'eg_moonfull', 0xffe29a], ['ufo', 'Uçan Daire', 'eg_ufo', 0x4df0ff],
    ['dna', 'Zincir', 'eg_dna', 0x3ddc97], ['atom', 'Atom Çekirdeği', 'eg_atom', 0x4df0ff], ['fireworks', 'Havai Fişek', 'eg_fireworks', 0xff4dd2],
    ['sparkler', 'Meşale Yağmuru', 'eg_sparkler', 0xf5b83d], ['crossbones', 'Çarpraz Kemik', 'eg_skullbones', 0xe5e7eb], ['eye', 'Göz', 'eg_eye', 0xa78bfa],
    ['candle', 'Mum', 'eg_candle', 0xffb066], ['rainbow', 'Gökkuşağı', 'eg_rainbow', 0xff9a5a], ['sunrise', 'Şafak', 'eg_sunrise', 0xff9a5a],
    ['mask', 'Maske', 'eg_mask', 0xe0245e], ['vase', 'Kadim Vazo', 'eg_urn', 0xd08a52], ['snowman', 'Kardan Adam', 'eg_snowman', 0xbfeaff],
    ['meridian', 'Meridyen', 'eg_meridian', 0x5aa9e6], ['fogwall', 'Sis Duvarı', 'eg_fog', 0x2ec4c4], ['lightbulb', 'Parlak Fikir', 'eg_bulb', 0xfde047],
    ['hourglass2', 'Kader Saati', 'eg_hourglass2', 0xb06bff], ['stars3', 'Üç Yıldız', 'eg_dizzy', 0xffd37a], ['bell2', 'Savaş Çanı', 'eg_servicebell', 0xf5b83d],
    ['flagcheck', 'Bitiş Bayrağı', 'eg_chequered', 0xe6edf3], ['barricade', 'Barikat', 'eg_barrier', 0xe0245e], ['gemstone', 'Mavi Elmas', 'eg_bluediamond', 0xb06bff],
    ['blackhole', 'Kara Delik', 'eg_blackcircle', 0x9aa3ad],
  ]),
  // EFSANEVİ
  ...emblemBlock('legendary', [
    ['dawnpeak', 'Yüce Zirve', 'eg_snowpeak', 0xbfeaff], ['mountainrise', 'Doruk Şafağı', 'eg_dawnhills', 0xffb066], ['moonview', 'Ay Seyri', 'eg_moonview', 0xffb066],
    ['hourglass3', 'Zamanın Efendisi', 'eg_alarm', 0xf5b83d], ['sunburst', 'Güneş Patlaması', 'eg_sunface', 0xffd37a], ['fullstar', 'Parlak Yıldız', 'eg_brightbtn', 0xfff3b0],
    ['phoenix', 'Anka', 'eg_bird', 0xff7a1a], ['juggernaut', 'Dev Heykel', 'eg_liberty', 0xf5b83d], ['pegasus', 'Kanatlı At', 'eg_horse', 0xe6edf3],
    ['titan', 'Titan', 'eg_biceps', 0xf5b83d],
  ]),
]);

// ---------------------------------------------------------------------
// ÇERÇEVELER: tür x renk yolu
// ---------------------------------------------------------------------
const KIND_NAME_FRAME = Object.freeze({
  steel: 'Çelik', neon: 'Neon', gold: 'Yaldız', ice: 'Kırağı', toxic: 'Zehirli', royal: 'Asil',
  blood: 'Kanlı', storm: 'Fırtınalı', laurel: 'Defneli', plasma: 'Plazma',
});
const frames = (rarity, kind, keys) => ways(keys).map((w) => [`${kind}_${w.key}`, `${w.name} ${KIND_NAME_FRAME[kind]}`, rarity, kind, w.c1, w.c2]);

export const FRAMES_EXT = Object.freeze([
  ...frames('basic', 'steel', ['komur', 'pas', 'kum', 'gri']),
  ...frames('basic', 'laurel', ['zeytin', 'kum', 'komur']),
  ...frames('common', 'steel', ['lacivert', 'gumus', 'bakir', 'celik']),
  ...frames('common', 'storm', ['gri', 'mavi', 'kum']),
  ...frames('common', 'laurel', ['yesil', 'bordo', 'orman']),
  ...frames('common', 'ice', ['mavi']),
  ...frames('common', 'royal', ['bordo', 'lacivert']),
  ...frames('rare', 'storm', ['celik', 'lacivert', 'col', 'orman']),
  ...frames('rare', 'royal', ['mor', 'zumrut']),
  ...frames('rare', 'toxic', ['yesil', 'zumrut']),
  ...frames('rare', 'ice', ['buz', 'turkuaz', 'kar']),
  ...frames('rare', 'blood', ['bordo', 'pas']),
  ...frames('rare', 'gold', ['bakir', 'kum']),
  ...frames('epic', 'neon', ['kizil', 'turkuaz', 'mor', 'turuncu', 'elektrik']),
  ...frames('epic', 'plasma', ['zumrut', 'safir', 'gunbatimi']),
  ...frames('epic', 'blood', ['yakut', 'lav']),
  ...frames('epic', 'storm', ['kehribar', 'elektrik']),
  ...frames('epic', 'royal', ['ametist', 'safir']),
  ...frames('epic', 'laurel', ['altin']),
  ...frames('legendary', 'plasma', ['yakut', 'ametist', 'buz', 'lav']),
  ...frames('legendary', 'neon', ['gunbatimi', 'zehir']),
  ...frames('legendary', 'gold', ['obsidyen', 'kar']),
  ...frames('legendary', 'royal', ['yakut', 'kehribar']),
  ...frames('basic', 'storm', ['komur', 'pas']),
  ...frames('common', 'toxic', ['zeytin', 'orman']),
  ...frames('rare', 'laurel', ['gumus', 'bakir']),
  ...frames('epic', 'ice', ['safir', 'gece']),
  ...frames('epic', 'toxic', ['zehir']),
  ...frames('legendary', 'storm', ['kar', 'yakut']),
]);

// ---------------------------------------------------------------------
// SINIRLAR: renk yolu (renk1) x nadirlik soneki
// ---------------------------------------------------------------------
const borders = (rarity, suffix, keys) => ways(keys).map((w) => [`${w.key}_${slug(suffix)}`, `${w.name} ${suffix}`, rarity, w.c1]);

export const BORDERS_EXT = Object.freeze([
  ...borders('basic', 'Kenar', ['komur', 'pas', 'kum', 'gri', 'zeytin']),
  ...borders('common', 'Hat', ['lacivert', 'gumus', 'bakir', 'celik', 'yesil', 'bordo', 'orman', 'col']),
  ...borders('rare', 'Şerit', ['mavi', 'zumrut', 'mor', 'turuncu', 'mercan', 'turkuaz', 'kehribar', 'gece', 'pembe', 'buz']),
  ...borders('epic', 'Işıltı', ['kizil', 'safir', 'yakut', 'ametist', 'lav', 'zehir', 'elektrik', 'gunbatimi']),
  ...borders('legendary', 'Taç', ['altin', 'kar', 'obsidyen', 'gul']),
]);

// ---------------------------------------------------------------------
// SALDIRI İZLERİ: renk yolu (renk1 + renk2'nin açığı)
// ---------------------------------------------------------------------
const lighten = (c, a) => {
  const r = (c >> 16) & 255; const g = (c >> 8) & 255; const b = c & 255;
  const f = (v) => Math.round(v + (255 - v) * a);
  return (f(r) << 16) | (f(g) << 8) | f(b);
};
const trails = (rarity, suffix, keys) => ways(keys).map((w) => [`${w.key}_${slug(suffix)}`, `${w.name} ${suffix}`, rarity, w.c1, lighten(w.c1, 0.55)]);

export const TRAILS_EXT = Object.freeze([
  ...trails('basic', 'Çizgi', ['komur', 'pas', 'kum', 'gri']),
  ...trails('common', 'İzi', ['lacivert', 'gumus', 'bakir', 'yesil', 'bordo', 'col']),
  ...trails('rare', 'Akışı', ['mavi', 'zumrut', 'mor', 'turuncu', 'turkuaz', 'kehribar', 'pembe']),
  ...trails('epic', 'Hızı', ['kizil', 'safir', 'yakut', 'ametist', 'lav', 'zehir', 'elektrik']),
  ...trails('legendary', 'Süzülüşü', ['altin', 'kar', 'gunbatimi']),
  ...trails('basic', 'Toz', ['zeytin', 'kum']),
  ...trails('common', 'Rüzgârı', ['celik', 'mercan']),
  ...trails('rare', 'Işığı', ['gece', 'gul', 'buz']),
  ...trails('epic', 'Ateşi', ['turuncu', 'kizil']),
]);

// ---------------------------------------------------------------------
// TOPRAK DESENLERİ: yeni çizim türleri (patternFactor'a eklendi)
// ---------------------------------------------------------------------
export const PATTERNS_EXT = Object.freeze([
  ['dunes', 'Kum Tepeleri', 'basic'],
  ['bricks', 'Tuğla', 'basic'],
  ['chevron', 'Rütbe Şeridi', 'common'],
  ['plaid', 'Ekose', 'common'],
  ['zigzag', 'Zikzak', 'common'],
  ['crosses', 'Haç Dokusu', 'rare'],
  ['rain', 'Yağmur', 'rare'],
  ['mesh', 'Ağ', 'rare'],
  ['scales', 'Pul', 'epic'],
  ['rings', 'Halkalar', 'epic'],
  ['stars', 'Yıldızlı Gece', 'legendary'],
]);

// ---------------------------------------------------------------------
// BOMBA EFEKTLERİ: parçacık şekli x renk yolu
// ---------------------------------------------------------------------
const SHAPE_NAME_BLAST = Object.freeze({
  ring: 'Halka', smoke: 'Duman', pixel: 'Piksel', spark: 'Kıvılcım', snow: 'Kristal', bolt: 'Şimşek', petal: 'Taç Yaprak', star: 'Yıldız',
});
const blasts = (rarity, shape, keys) => ways(keys).map((w) => [`${shape}_${w.key}`, `${w.name} ${SHAPE_NAME_BLAST[shape]}`, rarity, w.c1, lighten(w.c1, 0.5), shape]);

export const BLASTS_EXT = Object.freeze([
  ...blasts('basic', 'smoke', ['komur', 'pas']),
  ...blasts('common', 'ring', ['lacivert', 'zeytin', 'bordo']),
  ...blasts('common', 'smoke', ['gri', 'col']),
  ...blasts('rare', 'spark', ['bakir', 'turuncu', 'kehribar']),
  ...blasts('rare', 'bolt', ['mavi', 'mor']),
  ...blasts('rare', 'pixel', ['yesil', 'turkuaz']),
  ...blasts('rare', 'petal', ['gul', 'mercan']),
  ...blasts('epic', 'star', ['safir', 'altin', 'ametist']),
  ...blasts('epic', 'bolt', ['elektrik', 'zehir']),
  ...blasts('epic', 'ring', ['kizil', 'lav']),
  ...blasts('epic', 'snow', ['buz', 'kar']),
  ...blasts('legendary', 'spark', ['yakut', 'gunbatimi']),
  ...blasts('legendary', 'star', ['kar', 'zumrut']),
  ...blasts('legendary', 'smoke', ['obsidyen']),
  ...blasts('basic', 'ring', ['gri']),
  ...blasts('common', 'spark', ['kum', 'celik']),
  ...blasts('rare', 'star', ['kehribar', 'celik']),
  ...blasts('rare', 'snow', ['gumus']),
  ...blasts('epic', 'petal', ['yakut', 'ametist']),
  ...blasts('epic', 'pixel', ['safir', 'zehir']),
]);

// ---------------------------------------------------------------------
// UNVANLAR (isim altı küçük yazı)
// ---------------------------------------------------------------------
const titleBlock = (rarity, names) => names.map((n) => [slug(n), n, rarity]);

/** Türkçe karakterleri ASCII'ye indirgeyip kimlik üretir. */
export function slug(s) {
  const map = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'Ç': 'c', 'Ğ': 'g', 'İ': 'i', 'I': 'i', 'Ö': 'o', 'Ş': 's', 'Ü': 'u', 'Â': 'a' };
  return String(s).split('').map((ch) => map[ch] ?? ch).join('').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export const TITLES_EXT = Object.freeze([
  ...titleBlock('basic', [
    'Acemi Komutan', 'Nöbetçi', 'Çaylak Subay', 'Yedek Kuvvet', 'Gönüllü', 'Eğitimli', 'Er Kaptan', 'Menzil Bekçisi',
    'Hendek Kazıcı', 'Posta Atı',
  ]),
  ...titleBlock('common', [
    'Taarruz Subayı', 'Mevzi Komutanı', 'Kıyı Gözcüsü', 'Dağ Avcısı', 'Keskin Nişancı', 'Köprü Bekçisi', 'Sefer Neferi',
    'Cephe Kurmayı', 'Kale Dizdarı', 'Ordu Habercisi', 'Ağır Süvari', 'Yeşil Barete', 'Mavi Barete', 'Hudut Muhafızı', 'Gece Nöbetçisi',
    'Taş Duvar', 'Çelik Kalkan', 'Kara Kartal', 'Ak Kartal', 'Çöl Akıncısı',
  ]),
  ...titleBlock('rare', [
    'Demir Pençe', 'Kızıl Kanat', 'Kuzey Yıldızı', 'Güney Rüzgârı', 'Fırtına Avcısı', 'Gölge Kurt', 'Sessiz Mızrak', 'Akıncı Beyi',
    'Deniz Aslanı', 'Dağ Kartalı', 'Çelik Yürek', 'Yılmaz Kaptan', 'Sınır Kralı', 'Savaş Dehası', 'Kurnaz Tilki', 'Öfkeli Boğa',
    'Boz Kurt Başı', 'Kızıl Sancak', 'Zırhlı Tümen', 'Şimşek Alayı', 'Mızrak Ustası', 'Tuğ Sahibi', 'Kuşatma Beyi', 'Okçubaşı',
    'Kıyı Hâkimi', 'Cephe Aslanı',
  ]),
  ...titleBlock('epic', [
    'Kan Fırtınası', 'Demir Hükümdar', 'Alev Kılıç', 'Buz Mızrak', 'Gece Avcısı', 'Sönmeyen Ateş', 'Kara Şahin', 'Zafer Dağıtıcı',
    'Çelik Kasırga', 'Vatan Bekçisi', 'Kırmızı Alarm', 'Taarruz Tanrısı', 'Ölümsüz Alay', 'Yıldırım Efendisi', 'Boz Bulut', 'Cephe Cellâdı',
    'Kadim Kurmay', 'Yüce Komutan', 'Dalgakıran', 'Zırh Kıran', 'Savaş Ağası',
  ]),
  ...titleBlock('legendary', [
    'Cihan Fatihi', 'Dünya Sarsan', 'Yenilmez Han', 'Kızıl İmparator', 'Kutup Hükümdarı', 'Gökyüzü Efendisi', 'Zamanın Muhafızı',
    'Son Kale', 'Büyük Hakan', 'Kader Kılıcı',
  ]),
  ...titleBlock('basic', ['Siperci', 'Su Taşıyıcı', 'Kurye', 'Haberci Er', 'Mevzi Eri', 'Nakliyeci']),
  ...titleBlock('common', ['Tabur Komutanı', 'Alay Subayı', 'Kafile Başı', 'Liman Gözcüsü', 'Sahil Topçusu', 'Keşif Kolu', 'Hudut Kartalı', 'Gümrük Muhafızı']),
  ...titleBlock('rare', ['Filo Komodoru', 'Limana Hâkim', 'Boğaz Bekçisi', 'Kervan Koruyucu', 'Rüzgâr Kaptanı', 'Dümen Ustası']),
  ...titleBlock('epic', ['Açık Deniz Kurdu', 'Filo Amirali', 'Fırtına Kaptanı', 'Okyanus Hâkimi']),
  ...titleBlock('legendary', ['Yedi Deniz Efendisi', 'Ulu Amiral']),
]);

// ---------------------------------------------------------------------
// BİNA TEMALARI: plaka (koyu) + parıltı (açık)
// ---------------------------------------------------------------------
const bldgs = (rarity, suffix, keys) => ways(keys).map((w) => [`${w.key}_${slug(suffix)}`, `${w.name} ${suffix}`, rarity, w.c2, w.c1]);

export const BLDGS_EXT = Object.freeze([
  ...bldgs('basic', 'Plaka', ['komur', 'pas', 'zeytin']),
  ...bldgs('common', 'Zırh', ['lacivert', 'gumus', 'celik', 'bordo', 'col']),
  ...bldgs('rare', 'Kaplama', ['mavi', 'zumrut', 'mor', 'turuncu', 'turkuaz', 'kehribar']),
  ...bldgs('epic', 'Işıltı', ['kizil', 'safir', 'yakut', 'ametist', 'lav', 'elektrik']),
  ...bldgs('legendary', 'Taç', ['altin', 'kar', 'gunbatimi']),
  ...bldgs('basic', 'Kenar', ['gri', 'kum']),
  ...bldgs('common', 'Çerçeve', ['orman', 'turkuaz', 'gece']),
  ...bldgs('rare', 'Parlak', ['kizil', 'bakir']),
  ...bldgs('epic', 'Zırh', ['zehir', 'turuncu']),
]);

// ---------------------------------------------------------------------
// ZAFER TEMALARI / ELENME EFEKTLERİ: şekil x palet
// ---------------------------------------------------------------------
const palette3 = (key) => [COLORWAYS[key][1], lighten(COLORWAYS[key][1], 0.45), COLORWAYS[key][2]];
const SHAPE_NAME_VICTORY = Object.freeze({
  rain: 'Madalya Yağmuru', storm: 'Zafer Fırtınası', firework: 'Havai Fişek', bolt: 'Zafer Şimşeği', flame: 'Zafer Alevi', crown: 'Taç Töreni',
});
const victories = (rarity, shape, keys) => keys.map((k) => [`${shape}_${k}`, `${COLORWAYS[k][0]} ${SHAPE_NAME_VICTORY[shape]}`, rarity, palette3(k), shape]);

export const VICTORIES_EXT = Object.freeze([
  ...victories('basic', 'rain', ['komur']),
  ...victories('common', 'rain', ['bakir', 'celik']),
  ...victories('rare', 'firework', ['mavi', 'zumrut']),
  ...victories('rare', 'storm', ['gri']),
  ...victories('epic', 'firework', ['kizil', 'ametist', 'turkuaz']),
  ...victories('epic', 'bolt', ['elektrik', 'kehribar']),
  ...victories('epic', 'flame', ['lav']),
  ...victories('legendary', 'crown', ['altin', 'kar']),
  ...victories('legendary', 'storm', ['yakut']),
  ...victories('legendary', 'flame', ['gunbatimi']),
  ...victories('common', 'firework', ['kum']),
  ...victories('rare', 'bolt', ['gece', 'turkuaz']),
  ...victories('rare', 'crown', ['bakir']),
  ...victories('epic', 'rain', ['yakut', 'zehir']),
  ...victories('epic', 'storm', ['safir']),
]);

const SHAPE_NAME_ELIM = Object.freeze({
  smoke: 'Duman', ash: 'Kül', shatter: 'Parçalanma', glitch: 'Parazit', spark: 'Kıvılcım', bubbles: 'Baloncuk',
});
const elims = (rarity, shape, keys) => keys.map((k) => [`${shape}_${k}`, `${COLORWAYS[k][0]} ${SHAPE_NAME_ELIM[shape]}`, rarity, palette3(k), shape]);

export const ELIMS_EXT = Object.freeze([
  ...elims('basic', 'smoke', ['komur']),
  ...elims('common', 'ash', ['gri', 'pas']),
  ...elims('rare', 'shatter', ['buz', 'celik']),
  ...elims('rare', 'bubbles', ['turkuaz']),
  ...elims('epic', 'glitch', ['elektrik', 'mor']),
  ...elims('epic', 'spark', ['turuncu', 'kehribar']),
  ...elims('epic', 'ash', ['kizil']),
  ...elims('legendary', 'shatter', ['yakut', 'kar']),
  ...elims('legendary', 'glitch', ['zehir']),
  ...elims('common', 'smoke', ['pas', 'kum']),
  ...elims('rare', 'spark', ['bakir', 'mavi']),
  ...elims('rare', 'ash', ['obsidyen']),
  ...elims('epic', 'bubbles', ['elektrik', 'zumrut']),
  ...elims('epic', 'shatter', ['ametist']),
]);

// ---------------------------------------------------------------------
// KART ZEMİNLERİ: tür x renk yolu
// ---------------------------------------------------------------------
const KIND_NAME_CARD = Object.freeze({
  plate: 'Plaka', radar: 'Radar', camo: 'Kamuflaj', circuit: 'Devre', flame: 'Alev', aurora: 'Aurora', shine: 'Parlaklık', galaxy: 'Galaksi',
});
const cards = (rarity, kind, keys) => ways(keys).map((w) => [`${kind}_${w.key}`, `${w.name} ${KIND_NAME_CARD[kind]}`, rarity, kind, w.c2, w.c1]);

export const CARDS_EXT = Object.freeze([
  ...cards('basic', 'plate', ['komur', 'pas', 'zeytin']),
  ...cards('common', 'plate', ['lacivert', 'bordo']),
  ...cards('common', 'camo', ['orman', 'col', 'kar']),
  ...cards('rare', 'radar', ['zumrut', 'mavi', 'kehribar']),
  ...cards('rare', 'camo', ['gri', 'celik']),
  ...cards('rare', 'circuit', ['turkuaz', 'mor']),
  ...cards('epic', 'circuit', ['elektrik', 'zehir']),
  ...cards('epic', 'flame', ['kizil', 'lav']),
  ...cards('epic', 'aurora', ['turkuaz', 'ametist']),
  ...cards('epic', 'shine', ['safir']),
  ...cards('legendary', 'shine', ['altin', 'kar']),
  ...cards('legendary', 'galaxy', ['yakut', 'ametist', 'gunbatimi']),
  ...cards('basic', 'camo', ['komur', 'zeytin']),
  ...cards('common', 'radar', ['orman', 'gece']),
  ...cards('common', 'circuit', ['gri']),
  ...cards('rare', 'flame', ['bakir', 'bordo']),
  ...cards('rare', 'aurora', ['mavi', 'zumrut']),
  ...cards('epic', 'galaxy', ['safir', 'turkuaz']),
  ...cards('epic', 'radar', ['kizil']),
]);

// ---------------------------------------------------------------------
// HARİTA TEMALARI (yalnızca SEN görürsün; hep sade: en çok Nadir)
// ---------------------------------------------------------------------
export const MAPTHEMES_EXT = Object.freeze([
  ['olive', 'Zeytin Harekâtı', 'basic', { water: 0x1d3a3a, plain: 0x7d8a5c, highland: 0x6f7a4c, strait: 0xb7b88a, bg: 0x12282a }],
  ['ink', 'Mürekkep', 'basic', { water: 0x0a0e1a, plain: 0x424b64, highland: 0x4a5470, strait: 0x7a84a0, bg: 0x06080f }],
  ['steelatlas', 'Çelik Atlas', 'common', { water: 0x1f2a36, plain: 0x6e7c8a, highland: 0x8793a0, strait: 0xa9b4bf, bg: 0x141b24 }],
  ['ember', 'Kor', 'common', { water: 0x2a1a1a, plain: 0x7a4a34, highland: 0x8c5a3c, strait: 0xc08a64, bg: 0x1a1010 }],
  ['tundra', 'Tundra', 'rare', { water: 0x2a4256, plain: 0x9fae9a, highland: 0x8a9a86, strait: 0xc4cdbd, bg: 0x1a2c3c }],
  ['savanna', 'Savan', 'rare', { water: 0x264a4a, plain: 0xc4aa78, highland: 0x9c8450, strait: 0xe4dcb0, bg: 0x182e2e }],
  ['monsoon', 'Muson', 'rare', { water: 0x103a3a, plain: 0x5e8a5a, highland: 0x4e7a4a, strait: 0xa6c49a, bg: 0x0a2626 }],
  ['sandbar', 'Kumsal', 'rare', { water: 0x2a5a6a, plain: 0xcbb98a, highland: 0xb09f72, strait: 0xe6d9ae, bg: 0x1c404c }],
]);

// ---------------------------------------------------------------------
// SINIFA ÖZEL GEMİ SKİNLERİ (Revizyon 45): SAVAŞ / DEVRİYE gemisi, TİCARET gemisi ve ÇIKARMA gemisi ayrı slotlardır; üçü aynı anda
// kuşanılabilir. Sınıfa özel skin varsa o sınıf onu giyer, yoksa genel GEMİ (filo) skinini, o da yoksa mat gri boyayı.
// ---------------------------------------------------------------------
const CLASS_SHIP_NAME = Object.freeze({
  wship: Object.freeze({ plain: 'Devriye Botu', stripe: 'Muhrip', camo: 'Gizli Devriye', plate: 'Zırhlı Kruvazör', ornate: 'Amiral Gemisi', glow: 'Hayalet Savaş Gemisi' }),
  tship: Object.freeze({ plain: 'Yük Gemisi', stripe: 'Konvoy Gemisi', camo: 'Gizli Kargo', plate: 'Zırhlı Kargo', ornate: 'Ticaret Kalyonu', glow: 'Altın Kervan' }),
  lship: Object.freeze({ plain: 'Çıkarma Mavnası', stripe: 'Hücumbot', camo: 'Komando Mavnası', plate: 'Zırhlı Çıkarma', ornate: 'Büyük Çıkarma', glow: 'Gece Baskını' }),
});
const classShips = (cls, rarity, kind, keys) => ways(keys).map((w) => [`${kind}_${w.key}`, `${w.name} ${CLASS_SHIP_NAME[cls][kind]}`, rarity, kind, w.c2, w.c1]);
const classBlock = (cls) => [
  ...classShips(cls, 'basic', 'plain', ['komur', 'zeytin', 'gri']),
  ...classShips(cls, 'common', 'plain', ['lacivert', 'bordo', 'orman', 'col']),
  ...classShips(cls, 'common', 'stripe', ['celik', 'kizil']),
  ...classShips(cls, 'rare', 'stripe', ['mavi', 'turuncu', 'zumrut']),
  ...classShips(cls, 'rare', 'camo', ['orman', 'col', 'kar']),
  ...classShips(cls, 'rare', 'plate', ['celik', 'bakir']),
  ...classShips(cls, 'epic', 'plate', ['obsidyen', 'safir']),
  ...classShips(cls, 'epic', 'ornate', ['altin', 'turkuaz']),
  ...classShips(cls, 'epic', 'glow', ['elektrik']),
  ...classShips(cls, 'legendary', 'ornate', ['gunbatimi', 'yakut']),
  ...classShips(cls, 'legendary', 'glow', ['lav']),
];
export const WSHIPS_EXT = Object.freeze(classBlock('wship'));
export const TSHIPS_EXT = Object.freeze(classBlock('tship'));
export const LSHIPS_EXT = Object.freeze(classBlock('lship'));

// ---------------------------------------------------------------------
// GEMİ SKİNLERİ (YENİ SLOT, Aşama E: ticaret gemisi + savaş gemisi aynı skini taşır)
// tür: plain (düz boya) · stripe (şeritli) · camo (kamuflaj) · plate (zırh plakalı) · ornate (süslü) · glow (ışıltılı, yalnızca prestij)
// ---------------------------------------------------------------------
const SHIP_KIND_NAME = Object.freeze({ plain: 'Boya', stripe: 'Şeritli', camo: 'Kamuflaj', plate: 'Zırhlı', ornate: 'Süslü', glow: 'Işıltılı' });
const ships = (rarity, kind, keys) => ways(keys).map((w) => [`${kind}_${w.key}`, `${w.name} ${SHIP_KIND_NAME[kind]}`, rarity, kind, w.c2, w.c1]);

export const SHIPS_EXT = Object.freeze([
  ...ships('basic', 'plain', ['komur', 'pas', 'zeytin', 'gri']),
  ...ships('common', 'plain', ['lacivert', 'bordo', 'orman', 'col']),
  ...ships('common', 'stripe', ['celik', 'mavi']),
  ...ships('rare', 'stripe', ['kizil', 'zumrut', 'turuncu', 'kehribar']),
  ...ships('rare', 'camo', ['orman', 'col', 'gri', 'kar']),
  ...ships('rare', 'plate', ['celik', 'bakir']),
  ...ships('epic', 'plate', ['obsidyen', 'safir', 'yakut']),
  ...ships('epic', 'ornate', ['altin', 'ametist', 'turkuaz']),
  ...ships('epic', 'glow', ['elektrik', 'zehir']),
  ...ships('legendary', 'ornate', ['kar', 'gunbatimi', 'yakut']),
  ...ships('legendary', 'glow', ['lav', 'ametist']),
  ...ships('basic', 'stripe', ['komur', 'zeytin']),
  ...ships('common', 'camo', ['zeytin', 'celik']),
  ...ships('common', 'plate', ['komur', 'gri']),
  ...ships('rare', 'plain', ['kizil', 'turkuaz', 'altin']),
  ...ships('rare', 'ornate', ['bordo', 'gumus']),
  ...ships('epic', 'stripe', ['yakut', 'elektrik']),
  ...ships('epic', 'camo', ['obsidyen', 'zumrut']),
  ...ships('legendary', 'plate', ['altin', 'zumrut']),
]);

// ---------------------------------------------------------------------
// MİTİK: ÜÇ ULTRA SET (her biri 12 slotun birer MİTİK parçası) + tekil MİTİK ürünler
// ---------------------------------------------------------------------
/**
 * Ultra set kimlikleri. Her slot için `mythic(slot, themeId)` ürünü üretilir; id = `${slotÖneki}:${themeId}` (cosmetics.js PREFIX).
 * emblem: simge / renk · frame: tür + renk yolu · border/trail/ship/card/bldg: renk yolu ·
 * pattern: yeni toprak deseni · blast / victory / elim: şekil + palet · title: metin.
 */
export const ULTRA_THEMES = Object.freeze([
  Object.freeze({
    id: 'ultra_kizil', name: 'Kızıl Hükümdar', icon: 'eg_dragon', color: 0xe0245e, way: 'yakut', way2: 'lav',
    emblem: ['Kızıl Ejder', 'eg_dragon2'], frameKind: 'plasma', borderName: 'Kızıl Hükümdar Hattı', trailName: 'Kızıl Hükümdar İzi',
    pattern: 'embers', blastShape: 'ring', victoryShape: 'flame', elimShape: 'ash', cardKind: 'flame', shipKind: 'glow', title: 'Kızıl Hükümdar',
  }),
  Object.freeze({
    id: 'ultra_buzul', name: 'Kutup Egemeni', icon: 'eg_ice', color: 0xbfeaff, way: 'buz', way2: 'safir',
    emblem: ['Kutup Zirvesi', 'eg_ice'], frameKind: 'plasma', borderName: 'Kutup Egemeni Hattı', trailName: 'Kutup Egemeni İzi',
    pattern: 'frost', blastShape: 'snow', victoryShape: 'firework', elimShape: 'shatter', cardKind: 'aurora', shipKind: 'ornate', title: 'Kutup Egemeni',
  }),
  Object.freeze({
    id: 'ultra_gece', name: 'Gece Hâkimi', icon: 'eg_newmoon', color: 0xb06bff, way: 'ametist', way2: 'obsidyen',
    emblem: ['Karanlık Hâkimiyet', 'eg_newmoon'], frameKind: 'royal', borderName: 'Gece Hâkimi Hattı', trailName: 'Gece Hâkimi İzi',
    pattern: 'void', blastShape: 'star', victoryShape: 'storm', elimShape: 'glitch', cardKind: 'galaxy', shipKind: 'glow', title: 'Gece Hâkimi',
  }),
]);

/** Tekil MİTİK ürünler (ultra set dışı): slot başına 2 tane. */
export const MYTHIC_SINGLES = Object.freeze({
  emblem: Object.freeze([['mythic_sun', 'Gümüş Ay', 'mythic', 'eg_moonface', 0xffd37a], ['mythic_wing', 'Kutsal Işık', 'mythic', 'eg_suncloud', 0xfff3b0]]),
  frame: Object.freeze([['mythic_aurum', 'Mitik Yaldız', 'mythic', 'gold', 0xffd37a, 0xff7a1a], ['mythic_prism', 'Mitik Prizma', 'mythic', 'plasma', 0x4df0ff, 0xff4dd2]]),
  border: Object.freeze([['mythic_aurum', 'Mitik Altın Hat', 'mythic', 0xffd37a], ['mythic_prism', 'Mitik Prizma Hattı', 'mythic', 0x4df0ff]]),
  trail: Object.freeze([['mythic_comet', 'Mitik Kuyruklu Yıldız', 'mythic', 0xfff3b0, 0x4df0ff], ['mythic_dawn', 'Mitik Şafak İzi', 'mythic', 0xff9a5a, 0xfff3b0]]),
  title: Object.freeze([['mythic_eternal', 'Ebedî Komutan', 'mythic'], ['mythic_cosmic', 'Kozmik Hükümdar', 'mythic']]),
  bldg: Object.freeze([['mythic_aurum', 'Mitik Yaldızlı Karargâh', 'mythic', 0x3a2a0a, 0xffd37a], ['mythic_prism', 'Mitik Prizma Karargâh', 'mythic', 0x0a2a3a, 0x4df0ff]]),
  card: Object.freeze([['mythic_aurum', 'Mitik Altın Kart', 'mythic', 'shine', 0x3a2a0a, 0xffd37a], ['mythic_cosmos', 'Mitik Kozmos Kartı', 'mythic', 'galaxy', 0x120a2a, 0x4df0ff]]),
  blast: Object.freeze([['mythic_nova', 'Mitik Süpernova', 'mythic', 0xfff3b0, 0xff5a1f, 'star'], ['mythic_aurora', 'Mitik Aurora Patlaması', 'mythic', 0x5eead4, 0xa78bfa, 'ring']]),
  victory: Object.freeze([['mythic_gold', 'Mitik Altın Zafer', 'mythic', [0xffd37a, 0xfff3b0, 0xb45309], 'crown'], ['mythic_cosmos', 'Mitik Kozmik Zafer', 'mythic', [0x4df0ff, 0xff4dd2, 0xfff3b0], 'firework']]),
  elim: Object.freeze([['mythic_gold', 'Mitik Altın Toz', 'mythic', [0xffd37a, 0xfff3b0, 0xb45309], 'shatter'], ['mythic_cosmos', 'Mitik Kozmik Dağılma', 'mythic', [0x4df0ff, 0xb06bff, 0xffffff], 'glitch']]),
  ship: Object.freeze([['mythic_aurum', 'Mitik Altın Gemi', 'mythic', 'ornate', 0x3a2a0a, 0xffd37a], ['mythic_prism', 'Mitik Prizma Gemi', 'mythic', 'glow', 0x0a2a3a, 0x4df0ff]]),
});

/** Ultra setlerin sabit fiyatı (Jeton): $99.99 paketinin Jetonuna (20.000) eşittir. */
export const ULTRA_SET_PRICE = 20000;
