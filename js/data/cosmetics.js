// =====================================================================
// VANTAGE: World PvP - js/data/cosmetics.js
// KOZMETİK KATALOĞU (sunucu + istemci ortak, Phaser yok).
//
// 13 SLOT (Revizyon 35: GEMİ SKİNİ eklendi). 12'si haritada/oyunda HERKESİN gördüğü, 1'i yalnızca sahibinin gördüğü:
//   emblem  AMBLEM         isim etiketinin yanındaki logo rozeti + düşman kartı
//   frame   ÇERÇEVE        isim etiketini saran animasyonlu çerçeve
//   border  SINIR          toprağının sınır çizgisinin rengi / parıltısı
//   trail   İZ             saldırı oku ve fetih dalgasının rengi
//   pattern TOPRAK DESENİ  topraklarının iç dokusu (çok silik; sınırları örtmez)
//   blast   BOMBA EFEKTİ   füze izi + patlama renkleri/parçacıkları (tehlike halkası standart)
//   title   UNVAN          isim etiketinin altında küçük yazı
//   bldg    BİNA TEMASI    bina plakası / parıltısı (bina SİMGELERİ standart kalır)
//   victory ZAFER TEMASI   kazandığında maç sonu ekranında herkese görünen kutlama
//   elim    ELENME EFEKTİ  elendiğinde son toprağında oynayan efekt
//   card    KART ZEMİNİ    düşman kartı, lobi listesi ve profildeki arka plan
//   ship    GEMİ SKİNİ     ticaret gemisi + savaş gemisi boyası (Aşama E: liman sistemi)
//   maptheme HARİTA TEMASI yalnızca SEN görürsün (kendi ekranının arazi renkleri)
//
// ADİL OYUN: hiçbiri oyun gücünü etkilemez. Okunabilirlik kuralları (bkz. TEST_REHBERI):
//   - bomba tehlike halkası ve bina simgeleri hep standart,
//   - desenler en fazla %14 aydınlatma/koyulaştırma yapar,
//   - rastgele kutu YOK: her ürün doğrudan satın alınır veya kazanılır.
//
// ÜÇ EDİNME YOLU:
//   price > 0, earn yok  -> Jeton ile satın alınır
//   earn: {kind, n}      -> KAZANILIR (otomatik sahip olunur, satın alınamaz)
//   req: {league}        -> Ranked'de o lige ulaşan oyuncu satın alabilir (eski kilit)
// earn türleri: free · matches · wins · level · league (en yüksek lig) · rankedWins · supporter
//                ach {id} = BAŞARIM ödülü (js/data/quests.js; başarım toplanınca açılır)
//                season {season, tier[, track:'premium']} = SEZON ödül hattı kademesi (js/data/season.js; kademe toplanınca açılır, KALICI)
// =====================================================================
import { STORE_CONFIG, getRankedInfo, RANKED } from '../config.js';
import { matte } from './colorMath.js';
import { getAchievement } from './quests.js';
import { getSeasonDef, registerSeasonPool } from './season.js';
import {
  EMBLEMS_EXT, FRAMES_EXT, BORDERS_EXT, TRAILS_EXT, PATTERNS_EXT, BLASTS_EXT, TITLES_EXT, BLDGS_EXT, VICTORIES_EXT,
  ELIMS_EXT, CARDS_EXT, MAPTHEMES_EXT, SHIPS_EXT, WSHIPS_EXT, TSHIPS_EXT, LSHIPS_EXT, ULTRA_THEMES, MYTHIC_SINGLES, ULTRA_SET_PRICE, COLORWAYS,
} from './catalogExt.js';

export const COSMETIC_SLOTS = Object.freeze([
  'emblem', 'frame', 'border', 'trail',
  'pattern', 'blast', 'title', 'bldg', 'victory', 'elim', 'card', 'ship', 'wship', 'tship', 'lship', 'maptheme',
]);

/** Ağda başkalarına gönderilmeyen (yalnızca sahibine görünen) slotlar. */
export const SELF_ONLY_SLOTS = Object.freeze(['maptheme']);

export const COSMETIC_TYPES = Object.freeze({
  emblem: { label: 'AMBLEM', short: 'Amblem', help: 'İsmin yanında logo olarak görünür.' },
  frame: { label: 'ÇERÇEVE', short: 'Çerçeve', help: 'İsim etiketini saran animasyonlu çerçeve.' },
  border: { label: 'SINIR', short: 'Sınır', help: 'Toprağının sınır çizgisinin rengi.' },
  trail: { label: 'İZ', short: 'Saldırı İzi', help: 'Saldırı oku ve fetih dalgasının rengi.' },
  pattern: { label: 'DESEN', short: 'Toprak Deseni', help: 'Topraklarının iç dokusu; herkes görür.' },
  blast: { label: 'BOMBA', short: 'Bomba Efekti', help: 'Füze izi ve patlama görünümü. Tehlike halkası değişmez.' },
  title: { label: 'UNVAN', short: 'Unvan', help: 'İsim etiketinin altında küçük yazı olarak görünür.' },
  bldg: { label: 'BİNA', short: 'Bina Teması', help: 'Bina plakası ve parıltısı. Bina simgeleri değişmez.' },
  victory: { label: 'ZAFER', short: 'Zafer Teması', help: 'Maçı kazanınca bitiş ekranında herkese görünen kutlama.' },
  elim: { label: 'ELENME', short: 'Elenme Efekti', help: 'Elenince son toprağında oynayan efekt.' },
  card: { label: 'KART', short: 'Kart Zemini', help: 'Oyuncu kartı, lobi listesi ve profildeki arka plan.' },
  ship: { label: 'FİLO', short: 'Filo', help: 'Tüm gemilerin boyası; sınıfa özel skin varsa o önceliklidir. Herkes görür.' },
  wship: { label: 'DEVRİYE', short: 'Devriye', help: 'Savaş (devriye) gemisinin boyası; herkes görür.' },
  tship: { label: 'KARGO', short: 'Kargo', help: 'Ticaret gemilerinin boyası; herkes görür.' },
  lship: { label: 'ÇIKARMA', short: 'Çıkarma', help: 'Çıkarma gemilerinin boyası; herkes görür.' },
  maptheme: { label: 'HARİTA', short: 'Harita Teması', help: 'Yalnızca kendi ekranında görünür: arazi renkleri.' },
});

// MAĞAZA SEGMENTASYONU (Revizyon 20: Ciddi Askeri Tema)
//   SADE  (Temel, Yaygın, Nadir) : mat renkler, 20-200 Jeton. Arayüzde mat plaka kart.
//   PRESTİJ (Destansı, Efsanevi, Mitik): neon / plazma / alevli / animasyonlu, 450-4.000 Jeton. Yalnızca
//                                 burada parlama serbesttir (Neon.js: neon çerçeve + PRESTİJ rozeti + kıvılcım).
//   ULTRA SET: üç MİTİK set (12 slotun birer parçası), sabit 20.000 Jeton ($99.99 paketi).
//   HARİTA TEMALARI her zaman sadedir (en fazla 'rare', 50-100 Jeton): oyun ekranının okunurluğu için.
export const COSMETIC_RARITY = Object.freeze({
  basic: { label: 'TEMEL', color: 0x4a5568, tier: 'standard' },      // Revizyon 35: Yaygın'ın altı; en ucuz basamak (mat koyu arduvaz)
  common: { label: 'YAYGIN', color: 0x6b7280, tier: 'standard' },     // paslı gri
  rare: { label: 'NADİR', color: 0x6a8fb0, tier: 'standard' },        // soluk taktik mavi
  epic: { label: 'DESTANSI', color: 0xb388ff, tier: 'prestige' },     // plazma moru
  legendary: { label: 'EFSANEVİ', color: 0xffb020, tier: 'prestige' }, // sıcak altın
  mythic: { label: 'MİTİK', color: 0xe0245e, tier: 'prestige' },      // Revizyon 35: Efsanevi'nin üstü; yakut kırmızısı. Ultra setler yalnızca bu sınıftandır
});

/** Nadirlik sırası (küçükten büyüğe); sıralama ve fiyat tabloları için. */
export const RARITY_ORDER = Object.freeze(['basic', 'common', 'rare', 'epic', 'legendary', 'mythic']);

/** Nadirlik prestij segmentinde mi? (epic / legendary) */
export function isPrestigeRarity(rarity) {
  return !!COSMETIC_RARITY[rarity] && COSMETIC_RARITY[rarity].tier === 'prestige';
}

/**
 * Ürün prestij segmentinde mi? Kozmetik: nadirlik Destansı / Efsanevi (harita temaları hariç, hep sade).
 * Bayrak: 'legendary' türü (hayali / efsanevi bayraklar). Ülke ve tarihi bayraklar sadedir.
 */
export function isPrestigeItem(item) {
  if (!item) return false;
  if (item.type === 'legendary') return true;
  if (item.type === 'maptheme') return false;
  return isPrestigeRarity(item.rarity);
}

// Fiyat tabloları (Jeton) - Revizyon 35'te SIFIRDAN kuruldu. Temel basamak config.js -> STORE_CONFIG.cosmeticPrices
// (Temel 25 / Yaygın 60 / Nadir 120 / Destansı 450 / Efsanevi 1.800 / Mitik 3.000; Nadir = $0.99 paketi sabiti korunur). Diğer slotlar görünürlük / etkiye göre
// kendi basamağını taşır (bomba, bina, zafer, gemi daha görünür = daha pahalı; unvan en az görünür = en ucuz).
// Mitik tekil ürün $25 civarıdır (3.000-4.000 Jeton); 12 slotluk ULTRA SET sabit 20.000 Jeton ($99.99 paketi).
const BASE = STORE_CONFIG.cosmeticPrices;
const ladder = (basic, common, rare, epic, legendary, mythic) => Object.freeze({ basic, common, rare, epic, legendary, mythic });
export const SLOT_PRICES = Object.freeze({
  emblem: BASE,
  frame: BASE,
  border: BASE,
  trail: BASE,
  card: BASE,
  pattern: ladder(30, 90, 175, 600, 2000, 3200),
  blast: ladder(40, 110, 190, 650, 2200, 3600),
  title: ladder(20, 60, 120, 450, 1500, 2500),
  bldg: ladder(40, 110, 190, 650, 2200, 3600),
  victory: ladder(40, 120, 200, 750, 2500, 4000),
  elim: ladder(35, 95, 170, 550, 2000, 3200),
  ship: ladder(40, 110, 190, 650, 2200, 3600),
  wship: ladder(40, 110, 190, 650, 2200, 3600),
  tship: ladder(40, 110, 190, 650, 2200, 3600),
  lship: ladder(40, 110, 190, 650, 2200, 3600),
  // Harita temaları hep sade: epic / legendary / mythic kullanılmaz (tablo yalnızca güvenlik için doldurulur)
  maptheme: ladder(30, 70, 100, 100, 100, 100),
});

// ---------------------------------------------------------------------
// KATALOG VERİSİ
// Kazanma koşulu (varsa) en sondaki alan: { kind, n }
// ---------------------------------------------------------------------
const W = (n) => ({ kind: 'wins', n });
const M = (n) => ({ kind: 'matches', n });
const L = (n) => ({ kind: 'level', n });
const G = (n) => ({ kind: 'league', n });
const FREE = { kind: 'free', n: 0 };
const ACH = (id) => ({ kind: 'ach', id }); // başarım ödülü: başarım toplanınca açılır (hesap: progress.ach)
const SEASON = (season, tier) => ({ kind: 'season', season, tier }); // sezon ÜCRETSİZ hat: kademe toplanınca açılır (hesap: seasonClaims "1:5")
const SEASON_P = (season, tier) => ({ kind: 'season', season, tier, track: 'premium' }); // sezon ÜCRETLİ hat (bilet gerekir; hesap: "1:5:p")
const SUPPORTER = { kind: 'supporter', n: 1 }; // yalnızca Destekçi Paketi ile

// [id, ad, nadirlik, simge (js/ui/EmblemIcons.js içindeki mat vektör simge kimliği: eg_<ad>), vurgu rengi, lig kilidi?, kazanma?]
const EMBLEMS = [
  ['eagle', 'Kartal', 'common', 'eg_eagle', 0xf5b83d],
  ['wolf', 'Kurt', 'common', 'eg_wolf', 0x8b9bb0],
  ['lion', 'Aslan', 'common', 'eg_lion', 0xf59e0b],
  ['bear', 'Ayı', 'common', 'eg_bear', 0xa8650f],
  ['shark', 'Köpekbalığı', 'common', 'eg_shark', 0x38bdf8],
  ['anchor', 'Çapa', 'common', 'eg_anchor', 0x38bdf8],
  ['star', 'Yıldız', 'common', 'eg_star', 0xffd37a],
  ['shield', 'Kalkan', 'common', 'eg_shield', 0x5aa9e6],
  ['fox', 'Tilki', 'common', 'eg_fox', 0xff8a2a],
  ['horse', 'Süvari', 'common', 'eg_stallion', 0xc08a4a],
  ['helmet', 'Miğfer', 'common', 'eg_helmet', 0x8b9bb0, null, L(3)],
  ['compass', 'Pusula', 'common', 'eg_compass', 0x7dd3fc, null, M(5)],
  ['globe', 'Dünya', 'common', 'eg_globe', 0x3ddc97],
  ['flagpole', 'Sancak', 'common', 'eg_flagpole', 0xf0524f],
  ['swords', 'Kılıçlar', 'rare', 'eg_swords', 0xe2e8f0],
  ['archer', 'Okçu', 'rare', 'eg_bow', 0x84cc16],
  ['cobra', 'Kobra', 'rare', 'eg_cobra', 0x56e39b],
  ['scorpion', 'Akrep', 'rare', 'eg_scorpion', 0xff7a1a],
  ['owl', 'Baykuş', 'rare', 'eg_owl', 0xc4b5fd],
  ['castle', 'Kale', 'rare', 'eg_castle', 0x8b9bb0],
  ['trident', 'Üç Dişli', 'rare', 'eg_trident', 0x38bdf8],
  ['veteran', 'Gazi Madalyası', 'rare', 'eg_ribbonmedal', 0xf5b83d, { league: 2 }],
  ['panther', 'Pars', 'rare', 'eg_leopard', 0xffd37a],
  ['ram', 'Koç', 'rare', 'eg_ram', 0xc3cedb],
  ['spider', 'Örümcek', 'rare', 'eg_spider', 0xe6edf3],
  ['octopus', 'Ahtapot', 'rare', 'eg_octopus', 0xf472b6],
  ['moon', 'Hilal', 'rare', 'eg_moon', 0xffdd99],
  ['sun', 'Güneş', 'rare', 'eg_sun', 0xffb066],
  ['snowflake', 'Kar Tanesi', 'rare', 'eg_snowflake', 0x9be7ff],
  ['radar', 'Radar', 'rare', 'eg_radar', 0x3ddc97],
  ['skull', 'Kurukafa', 'epic', 'eg_skull', 0xe5e7eb],
  ['dragon', 'Ejderha', 'epic', 'eg_dragon', 0xf0524f],
  ['flame', 'Alev', 'epic', 'eg_flame', 0xff7a1a],
  ['bolt', 'Yıldırım', 'epic', 'eg_bolt', 0xffd37a],
  ['volcano', 'Volkan', 'epic', 'eg_volcano', 0xff4d2d],
  ['rocket', 'Füze Ustası', 'epic', 'eg_rocket', 0xf47a76],
  ['tornado', 'Kasırga', 'epic', 'eg_tornado', 0xb7c3d1],
  ['comet', 'Kuyruklu Yıldız', 'epic', 'eg_comet', 0xff8a2a],
  ['alien', 'Piksel Yaratık', 'epic', 'eg_invader', 0x7be6b4],
  ['ghost', 'Hayalet', 'epic', 'eg_ghost', 0xe6edf3],
  ['wave', 'Dev Dalga', 'epic', 'eg_wave', 0x38bdf8],
  ['satellite', 'Uydu', 'epic', 'eg_satellite', 0x9be7ff],
  ['crown', 'Taç', 'legendary', 'eg_crown', 0xf5b83d],
  ['diamond', 'Elmas', 'legendary', 'eg_gem', 0x7dd3fc],
  ['nuke', 'Atom', 'legendary', 'eg_radiation', 0xa3e635],
  ['trophy', 'Şampiyon Kupası', 'legendary', 'eg_trophy', 0xf5b83d],
  ['galaxy', 'Samanyolu', 'legendary', 'eg_galaxy', 0xa78bfa],
  ['planet', 'Gezegen', 'legendary', 'eg_planet', 0xffb066],
  ['sword', 'Efsane Kılıç', 'legendary', 'eg_sword', 0xe6edf3],
  ['medal', 'Altın Madalya', 'legendary', 'eg_medal1', 0xf5b83d, null, W(25)],
  // --- başarım ödülleri ---
  ['honor', 'Şeref Nişanı', 'epic', 'eg_ribbonmedal', 0xe0b84a, null, ACH('wins_50')],
  ['warhead', 'Harp Başlığı', 'epic', 'eg_bomb', 0xff7a1a, null, ACH('bombs_50')],
  ['marshalstar', 'Mareşal Yıldızı', 'legendary', 'eg_fleur', 0xff6a00, null, ACH('league_8')],
  ['supporter', 'Destekçi', 'legendary', 'eg_hexgem', 0x38bdf8, null, SUPPORTER],
  // --- Sezon 1: Büyük Fetih (ödül hattı; satın alınmaz) ---
  ['sz1_map', 'Fetih Haritası', 'rare', 'eg_map', 0x7dd3fc, null, SEASON(1, 3)],
  ['sz1_horn', 'Taarruz Borusu', 'rare', 'eg_horn', 0xf5b83d, null, SEASON(1, 7)],
  ['sz1_dagger', 'Kılıç Ustası', 'rare', 'eg_sword', 0xc3cedb, null, SEASON(1, 11)],
  ['sz1_castle', 'Fetih Kalesi', 'epic', 'eg_castle', 0xc4b5fd, null, SEASON(1, 14)],
  ['sz1_banner', 'Kara Sancak', 'rare', 'eg_banner', 0x8b9bb0, null, SEASON(1, 17)],
  ['sz1_volcano', 'Yanardağ', 'epic', 'eg_volcano', 0xff7a1a, null, SEASON(1, 22)],
  ['sz1_crown', 'Büyük Fatih Tacı', 'legendary', 'eg_crown', 0xffb020, null, SEASON(1, 27)],
  ['sz1_bridge', 'Köprübaşı', 'rare', 'eg_bridge', 0x7dd3fc, null, SEASON(1, 33)],
  ['sz1_telescope', 'Keşif Dürbünü', 'rare', 'eg_telescope', 0xc3cedb, null, SEASON(1, 39)],
  ['sz1_scroll', 'Fetih Fermanı', 'rare', 'eg_scroll', 0xe6d3a3, null, SEASON(1, 44)],
  ['sz1_citadel', 'Yüksek Hisar', 'epic', 'eg_citadel', 0xe0b84a, null, SEASON(1, 46)],
  ['sz1_bugle', 'Savaş Borazanı', 'epic', 'eg_bugle', 0xf5b83d, null, SEASON(1, 52)],
  ['sz1_column', 'Zafer Sütunu', 'epic', 'eg_column', 0xe6edf3, null, SEASON(1, 57)],
  ['sz1_star', 'Fetih Yıldızı', 'legendary', 'eg_glowstar', 0xffd37a, null, SEASON(1, 60)],
  // --- Sezon 1: ÜCRETLİ HAT (Sezon Bileti) ---
  ['szp1_seal', 'Fetih Mührü', 'rare', 'eg_seal', 0xe0b84a, null, SEASON_P(1, 2)],
  ['szp1_boar', 'Yaban Domuzu', 'epic', 'eg_boar', 0xc08a4a, null, SEASON_P(1, 8)],
  ['szp1_rhino', 'Zırhlı Gergedan', 'epic', 'eg_rhino', 0xb7c3d1, null, SEASON_P(1, 13)],
  ['szp1_tiger', 'Fetih Kaplanı', 'epic', 'eg_tiger', 0xff8a2a, null, SEASON_P(1, 17)],
  ['szp1_elephant', 'Harp Fili', 'rare', 'eg_elephant', 0xa8b0bb, null, SEASON_P(1, 22)],
  ['szp1_bat', 'Gece Kanadı', 'rare', 'eg_bat', 0x8b9bb0, null, SEASON_P(1, 27)],
  ['szp1_camel', 'Çöl Kervanı', 'rare', 'eg_camel', 0xd9b26f, null, SEASON_P(1, 31)],
  ['szp1_crocodile', 'Nehir Zırhı', 'epic', 'eg_croc', 0x7be6b4, null, SEASON_P(1, 36)],
  ['szp1_deer', 'Orman Boynuzu', 'rare', 'eg_deer', 0xc08a4a, null, SEASON_P(1, 42)],
  ['szp1_meteor', 'Fetih Göktaşı', 'epic', 'eg_shootingstar', 0xffd37a, null, SEASON_P(1, 47)],
  ['szp1_moai', 'Taş Muhafız', 'epic', 'eg_moai', 0xc3cedb, null, SEASON_P(1, 52)],
  ['szp1_medal', 'Fetih Nişanı', 'legendary', 'eg_medal2', 0xffb020, null, SEASON_P(1, 60)],
];

// [id, ad, nadirlik, çizim türü, renk1, renk2, lig kilidi?, kazanma?]
const FRAMES = [
  ['steel', 'Çelik', 'common', 'steel', 0x9fb3c8, 0x4b5d73],
  ['neon', 'Mavi Hat', 'common', 'neon', 0x38bdf8, 0x2aa3c9],
  ['bronze', 'Bronz', 'common', 'steel', 0xcd7f32, 0x7a4a1a, null, G(1)],
  ['magenta', 'Mor Hat', 'common', 'neon', 0xff4dd2, 0x732982],
  ['gold', 'Altın Kuşak', 'rare', 'gold', 0xf5b83d, 0xa8650f],
  ['ice', 'Buz Kristali', 'rare', 'ice', 0xbae6fd, 0x38bdf8],
  ['toxic', 'Zehir', 'rare', 'toxic', 0x84cc16, 0x3f6212],
  ['lime', 'Zeytin Hat', 'rare', 'neon', 0xa3e635, 0x3f6212],
  ['amethyst', 'Ametist', 'rare', 'ice', 0xc4b5fd, 0x7c3aed],
  ['royal', 'Kraliyet', 'epic', 'royal', 0xa78bfa, 0xf5b83d],
  ['blood', 'Kan Kırmızısı', 'epic', 'blood', 0xff2d55, 0x7d2b2e],
  ['storm', 'Fırtına', 'epic', 'storm', 0x93c5fd, 0xffd37a],
  ['laurel', 'Defne Çelengi', 'epic', 'laurel', 0x86efac, 0xf5b83d, { league: 4 }],
  ['lava', 'Lav', 'epic', 'toxic', 0xff5a1f, 0x7d2b2e],
  ['aurora', 'Aurora', 'epic', 'storm', 0x5eead4, 0xa78bfa],
  ['rosegold', 'Roz Altın', 'epic', 'gold', 0xfbcfe8, 0xc08a4a],
  ['plasma', 'Plazma', 'legendary', 'plasma', 0xff4dd2, 0x38bdf8],
  ['cobalt', 'Kobalt Plazma', 'legendary', 'plasma', 0x3b82f6, 0xa78bfa],
  ['supporter', 'Destekçi', 'legendary', 'royal', 0x7dd3fc, 0xf5b83d, null, SUPPORTER],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_line', 'Fetih Hattı', 'rare', 'neon', 0xf59e0b, 0x7a4a1a, null, SEASON(1, 8)],
  ['sz1_wreath', 'Fetih Çelengi', 'epic', 'laurel', 0xfbbf24, 0xc28b35, null, SEASON(1, 16)],
  ['sz1_torch', 'Fetih Meşalesi', 'epic', 'blood', 0xff8a2a, 0x7d2b2e, null, SEASON(1, 18)],
  ['sz1_grand', 'Büyük Fetih', 'legendary', 'plasma', 0xffb020, 0xff5a1f, null, SEASON(1, 30)],
  ['sz1_iron', 'Fetih Demiri', 'rare', 'steel', 0xc4b08a, 0x6b5a3a, null, SEASON(1, 41)],
  ['sz1_bastion', 'Fetih Burcu', 'epic', 'storm', 0xe8c776, 0x93c5fd, null, SEASON(1, 51)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_brass', 'Pirinç Kuşak', 'rare', 'steel', 0xb8a15a, 0x6b5a2a, null, SEASON_P(1, 5)],
  ['szp1_gilded', 'Fetih Yaldızı', 'epic', 'gold', 0xf5b83d, 0x7a4a1a, null, SEASON_P(1, 10)],
  ['szp1_emperor', 'İmparatorluk Çerçevesi', 'legendary', 'royal', 0xffd37a, 0xb45309, null, SEASON_P(1, 20)],
  ['szp1_crown', 'Fetih Defnesi', 'legendary', 'laurel', 0xfbbf24, 0xb45309, null, SEASON_P(1, 30)],
  ['szp1_ember', 'Kızıl Siper', 'epic', 'blood', 0xff6a3a, 0x7d2b2e, null, SEASON_P(1, 45)],
  ['szp1_storm', 'Fetih Fırtınası', 'legendary', 'storm', 0xffd37a, 0x93c5fd, null, SEASON_P(1, 59)],
];

// [id, ad, nadirlik, renk, lig kilidi?, kazanma?]
const BORDERS = [
  ['white', 'Beyaz Hat', 'common', 0xffffff],
  ['emerald', 'Zümrüt', 'common', 0x3ddc97],
  ['turquoise', 'Turkuaz', 'common', 0x2dd4bf],
  ['sky', 'Gökyüzü', 'common', 0x7dd3fc],
  ['lime', 'Limon', 'common', 0xbef264],
  ['victory', 'Zafer Hattı', 'common', 0xffd37a, null, W(10)],
  ['bastion', 'Tahkimat', 'rare', 0x8b9bb0, null, ACH('built_150')],
  ['sentinel', 'Nöbetçi Hattı', 'rare', 0x7dd3fc, null, ACH('quests_30')],
  ['ice', 'Buz Mavisi', 'rare', 0x9be7ff],
  ['violet', 'Mor Işın', 'rare', 0xc084fc],
  ['pink', 'Pembe Hat', 'rare', 0xff4dd2],
  ['coral', 'Mercan', 'rare', 0xfb7185],
  ['copper', 'Bakır', 'rare', 0xe08a00],
  ['silver', 'Gümüş', 'rare', 0xe2e8f0],
  ['lavender', 'Lavanta', 'rare', 0xc4b5fd],
  ['crimson', 'Kızıl', 'epic', 0xff3355],
  ['gold', 'Altın Hat', 'epic', 0xf5b83d],
  ['magma', 'Magma', 'epic', 0xff5a1f],
  ['void', 'Boşluk', 'epic', 0x7c3aed],
  ['blaze', 'Alev Hattı', 'legendary', 0xff7a1a, { league: 6 }],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_edge', 'Fetih Sınırı', 'rare', 0xb8c46a, null, SEASON(1, 37)],
  ['sz1_amber', 'Kehribar Hat', 'epic', 0xffb020, null, SEASON(1, 47)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_olive', 'Zeytin Mührü', 'rare', 0x8a9a45, null, SEASON_P(1, 3)],
  ['szp1_flame', 'Fetih Ateşi', 'epic', 0xff6a1f, null, SEASON_P(1, 11)],
  ['szp1_frost', 'Kutup Sınırı', 'rare', 0x9bd0e6, null, SEASON_P(1, 23)],
  ['szp1_royal', 'Kraliyet Sınırı', 'epic', 0xa78bfa, null, SEASON_P(1, 33)],
  ['szp1_plasma', 'Fetih Plazması', 'legendary', 0xffb020, null, SEASON_P(1, 49)],
];

// [id, ad, nadirlik, renk, renk2, lig kilidi?, kazanma?]
const TRAILS = [
  ['fire', 'Ateş İzi', 'common', 0xff7a1a, 0xffd23f],
  ['toxic', 'Zehir İzi', 'common', 0x84cc16, 0xd9f99d],
  ['ocean', 'Okyanus İzi', 'common', 0x38bdf8, 0x0ea5e9],
  ['emerald', 'Zümrüt İzi', 'common', 0x3ddc97, 0xa7f3d0],
  ['veteran', 'Gazi İzi', 'rare', 0xf5b83d, 0xfff3b0, null, M(50)],
  ['scorched', 'Yanık Toprak İzi', 'epic', 0xff5a1f, 0xffc27a, null, ACH('tiles_match_6k')],
  ['ice', 'Buz İzi', 'rare', 0x9be7ff, 0xffffff],
  ['rose', 'Gül İzi', 'rare', 0xff4dd2, 0xfbcfe8],
  ['sakura', 'Kiraz İzi', 'rare', 0xf9a8d4, 0xfce7f3],
  ['violet', 'Mor İz', 'rare', 0xa78bfa, 0xddd6fe],
  ['sun', 'Güneş İzi', 'rare', 0xfbbf24, 0xfff3b0],
  ['shadow', 'Gölge İzi', 'epic', 0xa78bfa, 0x4c1d95],
  ['gold', 'Altın İz', 'epic', 0xf5b83d, 0xfff7c2],
  ['void', 'Boşluk İzi', 'epic', 0x7c3aed, 0x1e1b4b],
  ['aurora', 'Aurora İzi', 'epic', 0x5eead4, 0xa78bfa],
  ['marshal', 'Mareşal İzi', 'legendary', 0xfff3b0, 0xff7a1a, { league: 8 }],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_march', 'Fetih Yürüyüşü', 'rare', 0xc9a45c, 0xf3e2a9, null, SEASON(1, 43)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_dust', 'Çöl Tozu İzi', 'rare', 0xd9b26f, 0xf3e2a9, null, SEASON_P(1, 6)],
  ['szp1_ember', 'Kızıl Kor İzi', 'epic', 0xff5a1f, 0xffd37a, null, SEASON_P(1, 15)],
  ['szp1_gold', 'Fetih Altını İzi', 'epic', 0xf5b83d, 0xfff7c2, null, SEASON_P(1, 29)],
  ['szp1_azure', 'Lacivert İz', 'rare', 0x5aa9e6, 0xbae6fd, null, SEASON_P(1, 41)],
  ['szp1_nova', 'Süpernova İzi', 'legendary', 0xfff3b0, 0xff5a1f, null, SEASON_P(1, 53)],
];

// [id, ad, nadirlik, kazanma?]  — çizim türü = id (GameScene._patternFactor)
const PATTERNS = [
  ['stripes', 'Çizgili', 'common', L(6)],
  ['dots', 'Noktalı', 'common', L(9)],
  ['grid', 'Izgara', 'common'],
  ['hex', 'Petek', 'rare'],
  ['camo', 'Kamuflaj', 'rare'],
  ['waves', 'Dalga', 'rare'],
  ['circuit', 'Devre', 'epic'],
  ['diamond', 'Elmas', 'epic'],
  ['stardust', 'Yıldız Tozu', 'epic'],
  ['flame', 'Alev Dokusu', 'legendary'],
];

// [id, ad, nadirlik, renk1, renk2, parçacık şekli, kazanma?]
const BLASTS = [
  ['neon', 'Mavi Nabız', 'common', 0x38bdf8, 0x7dd3fc, 'ring', M(20)],
  ['toxic', 'Zehir Bulutu', 'common', 0x84cc16, 0xd9f99d, 'smoke'],
  ['pixel', 'Retro 8-bit', 'common', 0xff4df0, 0xffd37a, 'pixel'],
  ['gold', 'Altın Patlama', 'rare', 0xf5b83d, 0xfff3b0, 'spark'],
  ['ice', 'Buz Kristali', 'rare', 0x9be7ff, 0xffffff, 'snow'],
  ['electric', 'Elektrik', 'rare', 0xfde047, 0x7dd3fc, 'bolt'],
  ['sakura', 'Kiraz Çiçeği', 'rare', 0xf9a8d4, 0xfce7f3, 'petal'],
  ['crimson', 'Kızıl Yağmur', 'epic', 0xff3355, 0xff8d89, 'spark'],
  ['aurora', 'Aurora', 'epic', 0x5eead4, 0xa78bfa, 'ring'],
  ['firework', 'Havai Fişek', 'epic', 0xffd37a, 0xff4dd2, 'star'],
  ['void', 'Kara Delik', 'legendary', 0x7c3aed, 0x1e1b4b, 'smoke'],
  ['nova', 'Süpernova', 'legendary', 0xfff3b0, 0xff7a1a, 'star'],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_cannon', 'Fetih Topçusu', 'epic', 0xe0b84a, 0xfff3b0, 'spark', SEASON(1, 53)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_ember', 'Kızıl Kor', 'epic', 0xff5a1f, 0xffd37a, 'spark', SEASON_P(1, 21)],
  ['szp1_iron', 'Çelik Yıldırım', 'epic', 0x93c5fd, 0xffffff, 'bolt', SEASON_P(1, 39)],
  ['szp1_feast', 'Fetih Şöleni', 'legendary', 0xffb020, 0xff5a1f, 'star', SEASON_P(1, 54)],
];

// [id, ad, nadirlik, kazanma?]  (metin olarak çizilir; renk nadirlikten gelir)
const TITLES = [
  // --- kazanılanlar ---
  ['newcmd', 'Yeni Komutan', 'common', M(1)],
  ['brave', 'Cesur Yürek', 'common', M(10)],
  ['veteran', 'Cephe Gazisi', 'rare', M(50)],
  ['weary', 'Savaş Yorgunu', 'epic', M(150)],
  ['firstwin', 'İlk Zafer', 'common', W(1)],
  ['conqueror', 'Fatih', 'common', W(5)],
  ['warlord', 'Serdar', 'rare', W(15)],
  ['greatconq', 'Büyük Fatih', 'epic', W(40)],
  ['worldlord', 'Cihan Hakimi', 'legendary', W(100)],
  ['centurion', 'Yüzler Komutanı', 'rare', ACH('matches_100')],
  ['demolisher', 'Yıkım Ustası', 'epic', ACH('destroyed_match_10')],
  ['overlord', 'Hâkim', 'epic', ACH('percent_50')],
  ['experienced', 'Tecrübeli', 'common', L(5)],
  ['master', 'Usta Strateji', 'rare', L(10)],
  ['grandstrat', 'Büyük Stratejist', 'epic', L(16)],
  ['leaguestar', 'Liglerin Yıldızı', 'rare', G(3)],
  ['colonel', 'Albay Onuru', 'epic', G(5)],
  ['supreme', 'Ordular Komutanı', 'legendary', G(8)],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_apprentice', 'Fetih Çırağı', 'common', SEASON(1, 2)],
  ['sz1_guard', 'Sınır Bekçisi', 'rare', SEASON(1, 6)],
  ['sz1_raider', 'Akın Komutanı', 'rare', SEASON(1, 9)],
  ['sz1_conq', 'Toprak Fatihi', 'epic', SEASON(1, 13)],
  ['sz1_wolf', 'Cephe Kurdu', 'rare', SEASON(1, 19)],
  ['sz1_rider', 'Fetih Süvarisi', 'epic', SEASON(1, 23)],
  ['sz1_hero', 'Büyük Fetih Kahramanı', 'legendary', SEASON(1, 25)],
  ['sz1_scout', 'Ön Hat Keşifçisi', 'common', SEASON(1, 32)],
  ['sz1_vanguard', 'Öncü Kıdemli', 'rare', SEASON(1, 38)],
  ['sz1_tactician', 'Fetih Taktisyeni', 'epic', SEASON(1, 42)],
  ['sz1_warden', 'Toprak Muhafızı', 'epic', SEASON(1, 49)],
  ['sz1_legend', 'Fetih Efsanesi', 'legendary', SEASON(1, 54)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_charter', 'Fetih Beratlısı', 'rare', SEASON_P(1, 1)],
  ['szp1_ranger', 'Sınır Avcısı', 'rare', SEASON_P(1, 7)],
  ['szp1_guard', 'Cephe Muhafızı', 'epic', SEASON_P(1, 9)],
  ['szp1_marshal', 'Fetih Mareşali', 'epic', SEASON_P(1, 14)],
  ['szp1_dawn', 'Şafak Komutanı', 'rare', SEASON_P(1, 19)],
  ['szp1_warlord', 'Sefer Serdarı', 'epic', SEASON_P(1, 26)],
  ['szp1_caravan', 'Çöl Seferi Komutanı', 'rare', SEASON_P(1, 32)],
  ['szp1_siege', 'Kuşatma Ustası', 'epic', SEASON_P(1, 38)],
  ['szp1_ironlord', 'Demir Efendi', 'epic', SEASON_P(1, 44)],
  ['szp1_legend', 'Fetih Efsanesi Komutanı', 'legendary', SEASON_P(1, 50)],
  ['szp1_emperor', 'Fetih İmparatoru', 'legendary', SEASON_P(1, 58)],
  // --- satılanlar ---
  ['ironfist', 'Demir Yumruk', 'common'],
  ['nightraider', 'Gece Baskıncı', 'common'],
  ['landlord', 'Toprak Ağası', 'common'],
  ['desertfox', 'Çöl Tilkisi', 'common'],
  ['northwolf', 'Kuzey Kurdu', 'common'],
  ['seawolf', 'Deniz Kurdu', 'common'],
  ['silenthunter', 'Sessiz Avcı', 'common'],
  ['swiftstrike', 'Yıldırım Hamle', 'common'],
  ['wanderer', 'Çöl Yolcusu', 'common'],
  ['bombmaster', 'Bomba Ustası', 'rare'],
  ['unbreakable', 'Yıkılmaz Kale', 'rare'],
  ['peacemaker', 'Barış Elçisi', 'rare'],
  ['redstorm', 'Kızıl Fırtına', 'rare'],
  ['iceking', 'Buz Kralı', 'rare'],
  ['shadowcmd', 'Gölge Komutan', 'rare'],
  ['steelwill', 'Çelik Irade', 'rare'],
  ['emperor', 'Cihangir', 'epic'],
  ['flamelord', 'Alev Efendisi', 'epic'],
  ['sovereign', 'Hükümdar', 'epic'],
  ['dragonheart', 'Ejderha Yürekli', 'epic'],
  ['stormchild', 'Fırtınanın Çocuğu', 'epic'],
  ['fatemaker', 'Kader Çizen', 'epic'],
  ['worldmaster', 'Dünyanın Efendisi', 'legendary'],
  ['lastking', 'Son Hükümdar', 'legendary'],
  ['absolute', 'Mutlak Komutan', 'legendary'],
  ['supporter', 'Destekçi', 'legendary', SUPPORTER],
];

// [id, ad, nadirlik, plaka rengi, parıltı rengi, kazanma?]
const BLDGS = [
  ['bronze', 'Bronz', 'common', 0x3a2410, 0xcd7f32, L(4)],
  ['stone', 'Taş Kale', 'common', 0x2c313b, 0x9ca3af, L(8)],
  ['neon', 'Radar Mavisi', 'rare', 0x061a24, 0x38bdf8],
  ['glacier', 'Buzul', 'rare', 0x0f2a3a, 0xbae6fd],
  ['pixel', 'Retro Piksel', 'rare', 0x1a1030, 0xff4df0],
  ['gold', 'Altın', 'epic', 0x3a2a0c, 0xf5b83d],
  ['cyber', 'Siberpunk', 'epic', 0x180a2e, 0x22d3ee],
  ['crystal', 'Kristal', 'legendary', 0x1a0f3a, 0xc4b5fd],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_olive', 'Zeytin Hisarı', 'rare', 0x1f2a14, 0x8a9a45, SEASON_P(1, 18)],
  ['szp1_marble', 'Mermer Kale', 'epic', 0x2a2a30, 0xe6edf3, SEASON_P(1, 43)],
  ['szp1_treasure', 'Fetih Hazinesi', 'legendary', 0x3a2a0c, 0xffb020, SEASON_P(1, 57)],
];

// [id, ad, nadirlik, renk paleti, şekil, kazanma?]
const VICTORIES = [
  ['medals', 'Madalya Yağmuru', 'common', [0xa8a070, 0x8a9a45, 0xb7a06a], 'rain', W(3)],
  // Eski "Konfeti": Revizyon 20'de prestije alındı (id aynı kaldı), Revizyon 21'de animasyonu baştan yazıldı:
  // şimşek çakmaları + rüzgâr çizgileri + amber / plazma moru parçacık fırtınası + sarsıntı (ui/Storm.js).
  ['confetti', 'Zafer Fırtınası', 'epic', [0xffb020, 0xffe08a, 0xb388ff, 0x9d6bff, 0xff9a3c], 'storm'],
  ['goldrain', 'Altın Yağmuru', 'rare', [0xf5b83d, 0xffd37a, 0xfff3b0], 'rain', W(25)],
  ['firework', 'Havai Fişek', 'rare', [0xff4dd2, 0xffd37a, 0x38bdf8], 'firework'],
  ['lightning', 'Şimşek', 'epic', [0xfde047, 0x7dd3fc, 0xffffff], 'bolt'],
  ['dragonfire', 'Ejderha Alevi', 'epic', [0xff5a1f, 0xff8a2a, 0xffd37a], 'flame'],
  ['crowning', 'Taç Töreni', 'legendary', [0xf5b83d, 0xffffff, 0xa78bfa], 'crown'],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_rain', 'Fetih Yağmuru', 'epic', [0xe0b84a, 0xffd37a, 0xfff3b0], 'rain', SEASON_P(1, 25)],
  ['szp1_feast', 'Fetih Şenliği', 'epic', [0xff5a1f, 0xffd37a, 0xffffff], 'firework', SEASON_P(1, 40)],
  ['szp1_triumph', 'Fetih Töreni', 'legendary', [0xffb020, 0xffffff, 0xb388ff], 'crown', SEASON_P(1, 55)],
];

// [id, ad, nadirlik, renk paleti, şekil, kazanma?]
const ELIMS = [
  ['smoke', 'Duman', 'common', [0x56657a, 0x8b9bb0, 0xc3cedb], 'smoke', FREE],
  ['ash', 'Kül', 'common', [0x3a2020, 0x8b9bb0, 0xff7a3d], 'ash', M(8)],
  ['glass', 'Cam Kırılması', 'rare', [0x9be7ff, 0xffffff, 0x38bdf8], 'shatter', W(10)],
  ['glitch', 'Glitch', 'rare', [0xff4dd2, 0x38bdf8, 0x3ddc97], 'glitch'],
  ['sparks', 'Kıvılcım', 'epic', [0xffd37a, 0xff7a1a, 0xffffff], 'spark'],
  ['bubbles', 'Kara Delik', 'legendary', [0x7c3aed, 0x1e1b4b, 0xc4b5fd], 'bubbles'],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_dust', 'Çöl Tozu', 'rare', [0x8a7a52, 0xc3b48a, 0xe6dcb8], 'smoke', SEASON_P(1, 16)],
  ['szp1_flare', 'Fetih Alevi', 'epic', [0xff8a2a, 0xffd37a, 0xffffff], 'spark', SEASON_P(1, 35)],
  ['szp1_void', 'Fetih Boşluğu', 'legendary', [0x7c3aed, 0x1e1b4b, 0xffd37a], 'bubbles', SEASON_P(1, 48)],
];

// [id, ad, nadirlik, çizim türü, renk1, renk2, kazanma?]
const CARDS = [
  ['steel', 'Çelik Plaka', 'common', 'plate', 0x1a2533, 0x56657a, M(3)],
  ['radar', 'Radar Ekranı', 'common', 'radar', 0x061a24, 0x3ddc97, L(4)],
  ['camo', 'Kamuflaj', 'rare', 'camo', 0x1f2a1c, 0x56e39b],
  ['circuit', 'Devre Kartı', 'rare', 'circuit', 0x0b1a2a, 0x38bdf8],
  ['flame', 'Alev', 'epic', 'flame', 0x2a0e08, 0xff7a1a],
  ['aurora', 'Aurora', 'epic', 'aurora', 0x081a24, 0x5eead4],
  ['goldshine', 'Altın Işıltı', 'legendary', 'shine', 0x2a1f08, 0xf5b83d],
  ['galaxy', 'Galaksi', 'legendary', 'galaxy', 0x0d0820, 0xa78bfa],
  // --- Sezon 1: Büyük Fetih ---
  ['sz1_plate', 'Harekât Zemini', 'rare', 'plate', 0x1f2a1c, 0x8a9a45, SEASON(1, 34)],
  ['sz1_shine', 'Fetih Işıltısı', 'epic', 'shine', 0x2a1f08, 0xe0b84a, SEASON(1, 58)],
  // --- Sezon 1: ÜCRETLİ HAT ---
  ['szp1_trench', 'Siper Zemini', 'rare', 'camo', 0x1a2314, 0x8a9a45, SEASON_P(1, 28)],
  ['szp1_ember', 'Kor Zemini', 'epic', 'flame', 0x2a0e08, 0xff7a1a, SEASON_P(1, 37)],
  ['szp1_gold', 'Altın Harekât', 'legendary', 'shine', 0x2a1f08, 0xffb020, SEASON_P(1, 51)],
];

// [id, ad, nadirlik, {water, plain, highland, strait, bg}, kazanma?]
const MAPTHEMES = [
  // 'classic' = oyunun varsayılan görünümü (js/ui/Theme.js haritası ile birebir aynı: test t30)
  ['classic', 'Gündüz Okyanus', 'common', { water: 0x153f5e, plain: 0x889c6e, highland: 0x938766, strait: 0xd5ca9f, shallow: 0x4d89a8, shore: 0xe6e1c6, bg: 0x0d2a40 }, FREE],
  ['radar', 'Radar', 'common', { water: 0x0f1e22, plain: 0x2f5a62, highland: 0x3f7480, strait: 0x6d9aa3, bg: 0x0a1417 }],
  ['polar', 'Kutup', 'rare', { water: 0x24435f, plain: 0xc3ccd3, highland: 0xa7b3bd, strait: 0x93a6b6, bg: 0x162c42 }],
  ['desert', 'Çöl Fırtınası', 'rare', { water: 0x24404f, plain: 0xb99d6e, highland: 0x93774f, strait: 0xd3bd8f, bg: 0x182c38 }],
  ['night', 'Gece Görüş', 'rare', { water: 0x0b1a12, plain: 0x2f5a3a, highland: 0x3d7149, strait: 0x6a9a74, bg: 0x070f0a }],
  ['dusk', 'Alacakaranlık', 'rare', { water: 0x1b1a2b, plain: 0x5c5878, highland: 0x6e6a8e, strait: 0x9a96b4, bg: 0x111020 }],
  ['paper', 'Kağıt Atlas', 'rare', { water: 0x6b8e9c, plain: 0xddd3b6, highland: 0xc4b895, strait: 0xe7dcb2, bg: 0x587888 }],
];

// ---------------------------------------------------------------------
// ÜRÜN OLUŞTURMA
// ---------------------------------------------------------------------
/**
 * MİKRO KATMAN (Revizyon 33): 25 Jeton (STORE_CONFIG.cosmeticPrices.micro). Çok ucuz, görünürlüğü düşük ürünler:
 * Jetonla satılan Yaygın UNVANLAR (isim altında küçük yazı). Nadirlik (renk / rozet) Yaygın kalır; yalnızca FİYAT değişir.
 * Amaç: bilet için biriktiren oyuncunun reklam / günlük ödülle bile arada küçük bir alışveriş yapabilmesi.
 */
export const MICRO_IDS = Object.freeze([
  'n:ironfist', 'n:nightraider', 'n:landlord', 'n:desertfox', 'n:northwolf',
  'n:seawolf', 'n:silenthunter', 'n:swiftstrike', 'n:wanderer',
]);
const MICRO_SET = new Set(MICRO_IDS);

/** Ürün mikro katmanda mı? (fiyatı = STORE_CONFIG.cosmeticPrices.micro) */
export function isMicroItem(item) {
  return !!item && MICRO_SET.has(item.id);
}

const PREFIX = Object.freeze({
  emblem: 'e', frame: 'f', border: 'b', trail: 't',
  pattern: 'p', blast: 'x', title: 'n', bldg: 'g', victory: 'v', elim: 'l', card: 'k', ship: 's', wship: 'w', tship: 'y', lship: 'u', maptheme: 'm',
});

/**
 * SADE tonlama (Yaygın / Nadir): vurgu renkleri mat yapılır (doygunluk -%50, hafif koyulaşma).
 * Destansı / Efsanevi (prestij) renkleri olduğu gibi, canlı kalır. Harita temaları elle matlaştırılmıştır.
 */
const TONE_FIELDS = Object.freeze({
  emblem: ['color'], frame: ['c1', 'c2'], border: ['color'], trail: ['color', 'color2'],
  blast: ['c1', 'c2'], bldg: ['plate', 'glow'], card: ['c1', 'c2'], ship: ['c1', 'c2'], wship: ['c1', 'c2'], tship: ['c1', 'c2'], lship: ['c1', 'c2'],
});
const SADE = Object.freeze({ amount: 0.5, dark: 0.06 });
function tone(type, rarity, extra) {
  if (isPrestigeRarity(rarity)) return extra;
  const out = { ...extra };
  for (const k of TONE_FIELDS[type] || []) {
    if (typeof out[k] === 'number') out[k] = matte(out[k], SADE.amount, SADE.dark);
  }
  if ((type === 'victory' || type === 'elim') && Array.isArray(out.palette)) {
    out.palette = out.palette.map((c) => matte(c, SADE.amount, SADE.dark));
  }
  return out;
}

const mk = (type, id, name, rarity, extra0, req, earn) => {
  const extra = tone(type, rarity, extra0);
  return {
  id: `${PREFIX[type]}:${id}`,
  type,
  name,
  rarity,
  // Kazanılan ürünler satın alınmaz: price 0 + earn
  price: earn ? 0 : MICRO_SET.has(`${PREFIX[type]}:${id}`) ? BASE.micro : SLOT_PRICES[type][rarity],
  req: req || null,
  earn: earn || null,
  ...extra,
  };
};

/**
 * MİTİK ürünler: ultra set başına her slottan bir tane + slot başına iki tekil ürün. Kimlik: `${slotÖneki}:${temaKimliği}`.
 * @returns {Array} cosmetics.js satır biçiminde (mk çağrılarına hazır) { type, id, name, rarity, extra }
 */
function mythicRows() {
  const out = [];
  const add = (type, id, name, extra) => out.push({ type, id, name, extra });
  for (const t of ULTRA_THEMES) {
    const w = COLORWAYS[t.way];
    const w2 = COLORWAYS[t.way2];
    const pal = [w[1], w2[1], w[2]];
    add('emblem', t.id, t.emblem[0], { icon: t.emblem[1], color: w[1] });
    add('frame', t.id, `${t.name} Çerçevesi`, { kind: t.frameKind, c1: w[1], c2: w2[1] });
    add('border', t.id, t.borderName, { color: w[1] });
    add('trail', t.id, t.trailName, { color: w[1], color2: w2[1] });
    add('pattern', t.id, `${t.name} Dokusu`, { kind: t.pattern });
    add('blast', t.id, `${t.name} Patlaması`, { c1: w[1], c2: w2[1], shape: t.blastShape });
    add('title', t.id, t.title, {});
    add('bldg', t.id, `${t.name} Karargâhı`, { plate: w[2], glow: w[1] });
    add('victory', t.id, `${t.name} Zaferi`, { palette: pal, shape: t.victoryShape });
    add('elim', t.id, `${t.name} Sonu`, { palette: pal, shape: t.elimShape });
    add('card', t.id, `${t.name} Kartı`, { kind: t.cardKind, c1: w[2], c2: w[1] });
    add('ship', t.id, `${t.name} Filosu`, { kind: t.shipKind, c1: w[2], c2: w[1] });
  }
  for (const r of MYTHIC_SINGLES.emblem) add('emblem', r[0], r[1], { icon: r[3], color: r[4] });
  for (const r of MYTHIC_SINGLES.frame) add('frame', r[0], r[1], { kind: r[3], c1: r[4], c2: r[5] });
  for (const r of MYTHIC_SINGLES.border) add('border', r[0], r[1], { color: r[3] });
  for (const r of MYTHIC_SINGLES.trail) add('trail', r[0], r[1], { color: r[3], color2: r[4] });
  for (const r of MYTHIC_SINGLES.title) add('title', r[0], r[1], {});
  for (const r of MYTHIC_SINGLES.bldg) add('bldg', r[0], r[1], { plate: r[3], glow: r[4] });
  for (const r of MYTHIC_SINGLES.card) add('card', r[0], r[1], { kind: r[3], c1: r[4], c2: r[5] });
  for (const r of MYTHIC_SINGLES.blast) add('blast', r[0], r[1], { c1: r[3], c2: r[4], shape: r[5] });
  for (const r of MYTHIC_SINGLES.victory) add('victory', r[0], r[1], { palette: r[3], shape: r[4] });
  for (const r of MYTHIC_SINGLES.elim) add('elim', r[0], r[1], { palette: r[3], shape: r[4] });
  for (const r of MYTHIC_SINGLES.ship) add('ship', r[0], r[1], { kind: r[3], c1: r[4], c2: r[5] });
  return out;
}

export const COSMETIC_CATALOG = Object.freeze([
  ...EMBLEMS.map(([id, n, r, icon, color, req, earn]) => mk('emblem', id, n, r, { icon, color }, req, earn)),
  ...FRAMES.map(([id, n, r, kind, c1, c2, req, earn]) => mk('frame', id, n, r, { kind, c1, c2 }, req, earn)),
  ...BORDERS.map(([id, n, r, color, req, earn]) => mk('border', id, n, r, { color }, req, earn)),
  ...TRAILS.map(([id, n, r, color, color2, req, earn]) => mk('trail', id, n, r, { color, color2 }, req, earn)),
  ...PATTERNS.map(([id, n, r, earn]) => mk('pattern', id, n, r, { kind: id }, null, earn)),
  ...BLASTS.map(([id, n, r, c1, c2, shape, earn]) => mk('blast', id, n, r, { c1, c2, shape }, null, earn)),
  ...TITLES.map(([id, n, r, earn]) => mk('title', id, n, r, {}, null, earn)),
  ...BLDGS.map(([id, n, r, plate, glow, earn]) => mk('bldg', id, n, r, { plate, glow }, null, earn)),
  ...VICTORIES.map(([id, n, r, palette, shape, earn]) => mk('victory', id, n, r, { palette, shape }, null, earn)),
  ...ELIMS.map(([id, n, r, palette, shape, earn]) => mk('elim', id, n, r, { palette, shape }, null, earn)),
  ...CARDS.map(([id, n, r, kind, c1, c2, earn]) => mk('card', id, n, r, { kind, c1, c2 }, null, earn)),
  ...MAPTHEMES.map(([id, n, r, colors, earn]) => mk('maptheme', id, n, r, { colors }, null, earn)),
  // --- Revizyon 35: genişleme (js/data/catalogExt.js); hepsi Jeton ile satın alınır ---
  ...EMBLEMS_EXT.map(([id, n, r, icon, color]) => mk('emblem', id, n, r, { icon, color })),
  ...FRAMES_EXT.map(([id, n, r, kind, c1, c2]) => mk('frame', id, n, r, { kind, c1, c2 })),
  ...BORDERS_EXT.map(([id, n, r, color]) => mk('border', id, n, r, { color })),
  ...TRAILS_EXT.map(([id, n, r, color, color2]) => mk('trail', id, n, r, { color, color2 })),
  ...PATTERNS_EXT.map(([id, n, r]) => mk('pattern', id, n, r, { kind: id })),
  ...BLASTS_EXT.map(([id, n, r, c1, c2, shape]) => mk('blast', id, n, r, { c1, c2, shape })),
  ...TITLES_EXT.map(([id, n, r]) => mk('title', id, n, r, {})),
  ...BLDGS_EXT.map(([id, n, r, plate, glow]) => mk('bldg', id, n, r, { plate, glow })),
  ...VICTORIES_EXT.map(([id, n, r, palette, shape]) => mk('victory', id, n, r, { palette, shape })),
  ...ELIMS_EXT.map(([id, n, r, palette, shape]) => mk('elim', id, n, r, { palette, shape })),
  ...CARDS_EXT.map(([id, n, r, kind, c1, c2]) => mk('card', id, n, r, { kind, c1, c2 })),
  ...MAPTHEMES_EXT.map(([id, n, r, colors]) => mk('maptheme', id, n, r, { colors })),
  ...SHIPS_EXT.map(([id, n, r, kind, c1, c2]) => mk('ship', id, n, r, { kind, c1, c2 })),
  ...WSHIPS_EXT.map(([id, n, r, kind, c1, c2]) => mk('wship', id, n, r, { kind, c1, c2 })),
  ...TSHIPS_EXT.map(([id, n, r, kind, c1, c2]) => mk('tship', id, n, r, { kind, c1, c2 })),
  ...LSHIPS_EXT.map(([id, n, r, kind, c1, c2]) => mk('lship', id, n, r, { kind, c1, c2 })),
  ...mythicRows().map((m) => mk(m.type, m.id, m.name, 'mythic', m.extra)),
]);

const BY_ID = new Map(COSMETIC_CATALOG.map((c) => [c.id, c]));

export function getCosmetic(id) { return id ? BY_ID.get(id) || null : null; }

export function getCosmeticsByType(type) { return COSMETIC_CATALOG.filter((c) => c.type === type); }

/**
 * SEZON HAVUZU (Revizyon 35): elle hazırlanmamış sezonların Elit / Komuta / ücretsiz hatları ve Komuta hattı bu havuzdan
 * deterministik seçilir. Yalnızca SATIN ALINABİLİR (earn / lig kilidi yok), mikro olmayan ürünler; harita temaları hariç
 * (kişisel görünüm; hediye olarak az değerlidir).
 */
export function seasonPoolIds() {
  const pool = {};
  for (const r of RARITY_ORDER) {
    pool[r] = COSMETIC_CATALOG.filter((c) => c.rarity === r && !c.earn && !c.req && c.type !== 'maptheme' && !isMicroItem(c)).map((c) => c.id);
  }
  return pool;
}
registerSeasonPool(seasonPoolIds());

// ---------------------------------------------------------------------
// SETLER: 6-7 parçalık temalı paketler. Fiyat = henüz sahip olunmayan parçaların
// toplamının %75'i (aynı parçaya iki kez para ödenmez). Yalnızca satın alınabilir
// parçalar içerir (kazanılan / lig kilitli parça yok).
// ---------------------------------------------------------------------
export const SET_DISCOUNT = 0.75;

export const COSMETIC_SETS = Object.freeze([
  { id: 'dragon', name: 'Ejderha Hanedanı', icon: 'eg_dragon', color: 0xf0524f,
    items: ['e:dragon', 'f:blood', 'b:crimson', 't:fire', 'x:crimson', 'n:dragonheart'] },
  { id: 'glacier', name: 'Buzul Alayı', icon: 'eg_snowflake', color: 0x9be7ff,
    items: ['e:snowflake', 'f:ice', 'b:ice', 't:ice', 'x:ice', 'g:glacier', 'n:iceking'] },
  { id: 'cyber', name: 'Siber Ordu', icon: 'eg_invader', color: 0x38bdf8,
    items: ['e:alien', 'f:magenta', 'b:violet', 'p:circuit', 'g:cyber', 'x:electric', 'k:circuit'] },
  { id: 'empire', name: 'Altın İmparatorluk', icon: 'eg_crown', color: 0xf5b83d,
    items: ['e:crown', 'f:gold', 'b:gold', 't:gold', 'g:gold', 'n:sovereign'] },
  { id: 'desert', name: 'Çöl Fırtınası', icon: 'eg_scorpion', color: 0xe08a00,
    items: ['e:scorpion', 'f:storm', 'b:copper', 'p:camo', 'm:desert', 'n:desertfox'] },
  { id: 'night', name: 'Gece Baskını', icon: 'eg_owl', color: 0x7c3aed,
    items: ['e:owl', 'f:amethyst', 'b:void', 't:shadow', 'x:void', 'n:nightraider', 'm:dusk'] },
  { id: 'seawolf', name: 'Deniz Kurdu', icon: 'eg_shark', color: 0x38bdf8,
    items: ['e:shark', 'f:neon', 'b:sky', 't:ocean', 'p:waves', 'n:seawolf'] },
  { id: 'volcano', name: 'Volkan Lordu', icon: 'eg_volcano', color: 0xff5a1f,
    items: ['e:volcano', 'f:lava', 'b:magma', 'p:flame', 'k:flame', 'n:flamelord'] },
  { id: 'hunter', name: 'Orman Avcısı', icon: 'eg_bow', color: 0x56e39b,
    items: ['e:archer', 'f:toxic', 'b:emerald', 't:toxic', 'p:camo', 'k:camo', 'n:silenthunter'] },
  { id: 'redeagle', name: 'Kızıl Kartal', icon: 'eg_eagle', color: 0xf47a76,
    items: ['e:eagle', 'f:rosegold', 'b:coral', 't:sakura', 'x:firework', 'n:redstorm'] },
  // --- Revizyon 35: yeni temalı setler (genişleme ürünleri) ---
  { id: 'harbor', name: 'Liman Filosu', icon: 'eg_anchor', color: 0x5aa9e6,
    items: ['e:ship', 's:plate_celik', 'k:radar_mavi', 'f:steel_celik', 'b:celik_hat', 'n:filo_komodoru'] },
  { id: 'savanna', name: 'Savan Akını', icon: 'eg_giraffe', color: 0xe0b36a,
    items: ['e:giraffe', 'f:storm_col', 'b:col_hat', 't:col_izi', 'p:dunes', 'm:savanna', 'n:col_akincisi'] },
  { id: 'polar', name: 'Kutup Seferi', icon: 'eg_penguin', color: 0xbfeaff,
    items: ['e:penguin', 'f:ice_buz', 'b:buz_serit', 't:buz_isigi', 'x:snow_gumus', 'm:tundra', 'n:kuzey_yildizi'] },
  { id: 'forest', name: 'Orman Taburu', icon: 'eg_pine', color: 0x3f8a4a,
    items: ['e:pine', 'f:laurel_orman', 'b:orman_hat', 'p:camo', 's:camo_orman', 'k:camo_orman', 'n:dag_avcisi'] },
  { id: 'thunder', name: 'Şimşek Alayı', icon: 'eg_bolt', color: 0x4df0ff,
    items: ['e:thunder', 'f:neon_elektrik', 'b:elektrik_isilti', 't:elektrik_hizi', 'x:bolt_elektrik', 'v:bolt_elektrik', 'n:simsek_alayi'] },
  { id: 'inferno', name: 'Cehennem Hattı', icon: 'eg_flame', color: 0xff6a1a,
    items: ['e:firecracker', 'f:blood_lav', 'b:lav_isilti', 't:kizil_atesi', 'x:ring_lav', 'l:ash_kizil', 'n:alev_kilic'] },
  { id: 'jade', name: 'Zümrüt Saray', icon: 'eg_peacock', color: 0x2fbf8a,
    items: ['e:peacock', 'f:royal_zumrut', 'b:zumrut_serit', 't:zumrut_akisi', 'g:zumrut_kaplama', 'k:radar_zumrut', 'n:vatan_bekcisi'] },
  { id: 'sapphire', name: 'Safir Donanma', icon: 'eg_wave', color: 0x3d7bff,
    items: ['e:squid', 'f:plasma_safir', 'b:safir_isilti', 'x:star_safir', 's:plate_safir', 'k:galaxy_safir', 'n:okyanus_hakimi'] },
  { id: 'ruby', name: 'Yakut Hanedanı', icon: 'eg_mask', color: 0xe0245e,
    items: ['e:mask', 'f:blood_yakut', 'b:yakut_isilti', 't:yakut_hizi', 'g:yakut_isilti', 's:stripe_yakut', 'n:kan_firtinasi'] },
  { id: 'ironclad', name: 'Demir Alay', icon: 'eg_gear', color: 0x9aa3ad,
    items: ['e:gear', 'f:steel_gumus', 'b:gumus_hat', 't:gumus_izi', 'g:celik_zirh', 's:plain_lacivert', 'n:celik_kalkan'] },
  // --- Revizyon 35: ULTRA SETLER (MİTİK; 12 slotun birer parçası; sabit 20.000 Jeton) ---
  ...ULTRA_THEMES.map((t) => ({
    id: t.id, name: t.name, icon: t.icon, color: t.color, ultra: true, cap: ULTRA_SET_PRICE,
    items: ['e', 'f', 'b', 't', 'p', 'x', 'n', 'g', 'v', 'l', 'k', 's'].map((pre) => `${pre}:${t.id}`),
  })),
]);

const SET_BY_ID = new Map(COSMETIC_SETS.map((s) => [s.id, s]));
export function getCosmeticSet(id) { return id ? SET_BY_ID.get(id) || null : null; }

/** Sete ait, henüz sahip olunmayan parçalar. `ownedIds`: Set | dizi (sahip + kazanılan). */
export function setMissingItems(set, ownedIds) {
  const owned = ownedIds instanceof Set ? ownedIds : new Set(ownedIds || []);
  return set.items.filter((id) => !owned.has(id)).map((id) => BY_ID.get(id)).filter(Boolean);
}

/** Setin güncel fiyatı (Jeton); eksik parça yoksa 0. */
export function setPrice(set, ownedIds) {
  const missing = setMissingItems(set, ownedIds);
  const sum = missing.reduce((a, c) => a + c.price, 0);
  let price = Math.round((sum * SET_DISCOUNT) / 5) * 5;
  // Ultra setler: sabit üst sınır (20.000). Sahip olunan parçalar oranında düşer: eksik parça başına tam fiyatın payı.
  if (set.cap && missing.length) {
    const total = set.items.reduce((a, id) => a + (BY_ID.get(id) ? BY_ID.get(id).price : 0), 0) || 1;
    price = Math.min(price, Math.round(((set.cap * sum) / total) / 5) * 5);
  }
  return price;
}

// ---------------------------------------------------------------------
// KİLİT / KAZANMA
// ---------------------------------------------------------------------
/** Lig kilidi: null = açık; aksi hâlde kullanıcıya gösterilecek kilit metni. */
export function cosmeticLock(item, peakLeagueIndex, leagueNames) {
  if (!item || !item.req) return null;
  if (typeof item.req.league === 'number' && peakLeagueIndex < item.req.league) {
    const name = leagueNames && leagueNames[item.req.league] ? leagueNames[item.req.league] : `Lig ${item.req.league + 1}`;
    return `Dereceli: ${name}`;
  }
  return null;
}

/**
 * Hesap istatistiklerinden kazanma durumu.
 * @param {{matches?:number, wins?:number, level?:number, league?:number, rankedWins?:number}} s
 */
/**
 * "LİMİTLİ" etiketi: yalnızca gerçekten kısıtlı ürünler (Ranked lig kilidi veya
 * Ranked / Destekçi ile kazanılanlar). Süre sınırı yoktur; "özel / sınırlı erişim" demektir.
 * (Günün Teklifi ayrıca js/data/deals.js ile süreli olarak işaretlenir.)
 */
export function isLimitedItem(item) {
  if (!item) return false;
  if (item.req && typeof item.req.league === 'number') return true;
  return !!item.earn && ['supporter', 'league', 'rankedWins', 'ach', 'season'].includes(item.earn.kind);
}

export function isEarned(item, s) {
  if (!item || !item.earn) return false;
  const e = item.earn;
  const st = s || {};
  switch (e.kind) {
    case 'free': return true;
    case 'matches': return (st.matches || 0) >= e.n;
    case 'wins': return (st.wins || 0) >= e.n;
    case 'level': return (st.level || 1) >= e.n;
    case 'league': return (st.league || 0) >= e.n;
    case 'rankedWins': return (st.rankedWins || 0) >= e.n;
    case 'supporter': return !!st.supporter;
    case 'ach': return Array.isArray(st.achievements) && st.achievements.includes(e.id);
    case 'season': return Array.isArray(st.seasonClaims) && st.seasonClaims.includes(`${e.season}:${e.tier}${e.track === 'premium' ? ':p' : e.track === 'command' ? ':c' : ''}`);
    default: return false;
  }
}

/** Hesap/cüzdan alanlarından kazanma istatistikleri (sunucu ve istemci aynı hesabı yapar). */
export function earnStats(src) {
  const s = src || {};
  const rankIndex = Number.isFinite(s.rankIndex) ? s.rankIndex : 0;
  return {
    matches: s.matches || 0,
    wins: s.wins || 0,
    level: rankIndex + 1,
    league: getRankedInfo(s.peakLp || 0).leagueIndex,
    rankedWins: s.rankedWins || 0,
    supporter: !!s.adsRemoved,
    achievements: Array.isArray(s.achievements) ? s.achievements : [], // toplanmış başarım kimlikleri
    seasonClaims: Array.isArray(s.seasonClaims) ? s.seasonClaims : [], // toplanmış sezon kademeleri ("1:5")
  };
}

/** Kazanılmış tüm ürün kimlikleri. */
export function earnedIds(stats) {
  return COSMETIC_CATALOG.filter((c) => isEarned(c, stats)).map((c) => c.id);
}

/** Kazanma koşulunun insan okunur hâli. `short` = dar kart satırı için kısa biçim (tam metin dokunma bildiriminde). */
export function earnText(item, short = false) {
  if (!item || !item.earn) return '';
  const e = item.earn;
  switch (e.kind) {
    case 'free': return 'Ücretsiz';
    case 'matches': return `${e.n} maç oyna`;
    case 'wins': return `${e.n} zafer kazan`;
    case 'level': return `Seviye ${e.n}`;
    case 'league': {
      const lg = RANKED.leagues[e.n];
      return `Dereceli: ${lg ? lg.name : `Lig ${e.n + 1}`}`;
    }
    case 'rankedWins': return `${e.n} Dereceli zaferi`;
    case 'supporter': return 'Destekçi Paketi';
    case 'ach': {
      const a = getAchievement(e.id);
      return a ? (short ? a.name : `Başarım: ${a.name}`) : 'Başarım';
    }
    case 'season': {
      const pass = e.track === 'premium' ? 'Elit ' : e.track === 'command' ? 'Komuta ' : '';
      return short ? `Sezon ${e.season}: ${pass}Kademe ${e.tier}` : `Sezon ${e.season} (${getSeasonDef(e.season).name}): ${pass}Kademe ${e.tier}`;
    }
    default: return '';
  }
}

// ---------------------------------------------------------------------
// KUŞANIM
// ---------------------------------------------------------------------
/** Hesaptaki kuşanım nesnesini temizler (yalnızca geçerli id'ler; eksik slotlar null). */
export function normalizeEquipped(raw) {
  const out = {};
  for (const slot of COSMETIC_SLOTS) out[slot] = null;
  if (!raw || typeof raw !== 'object') return out;
  for (const slot of COSMETIC_SLOTS) {
    const c = getCosmetic(raw[slot]);
    out[slot] = c && c.type === slot ? c.id : null;
  }
  return out;
}

/** Ağ üzerinden taşınacak kısa biçim: sadece dolu ve herkese görünen slotlar. */
export function compactEquipped(eq) {
  const out = {};
  if (!eq) return out;
  for (const slot of COSMETIC_SLOTS) {
    if (SELF_ONLY_SLOTS.includes(slot)) continue;
    if (eq[slot]) out[slot] = eq[slot];
  }
  return out;
}
