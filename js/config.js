// =====================================================================
// VANTAGE: World PvP - js/config.js
// Oyunun kalbi. Hem istemci (Phaser) hem sunucu (Node) tarafından
// import edilir. Bu dosyada DOM / Phaser / Node'a özel hiçbir şey yok.
// =====================================================================

// ---------------------------------------------------------------------
// 1) ANA OYUN KURALLARI
// ---------------------------------------------------------------------
export const GAME_RULES = Object.freeze({
  // Oyun içinde geri sayım / maç sayacı GÖSTERİLMEZ.
  showInGameTimer: false,

  // Maç, bir takım/oyuncu haritanın %60'ini fethedince biter.
  winConquestPercent: 60,

  // MAÇ SÜRE SINIRI: Bu süre dolduğunda maç anında biter ve en çok karoya
  // sahip oyuncu 1. olur (eşitlikte asker sayısı, sonra düşük sahip no).
  // Sunucu bu süreyi gizli tutar; istemci sayaç göstermez.
  matchMaxMinutes: 22, // RANKED sınırı (normal mod için aşağıdaki `modes`)

  // Varsayılan (Ranked): 15. dakikada KALICI Ani Ölüm başlar, maç sınırına (22. dk) kadar sürer.
  // Normal modun süreleri aşağıdaki `modes` tablosundadır.
  // Altın çarpanı 1,5x: geç oyunda altın bolluğu bomba yağmuruna dönmesin.
  suddenDeath: Object.freeze({
    triggerMinute: 15,
    goldMultiplier: 1.5,
    soldierMultiplier: 2,
    permanent: true,
  }),

  // MOD BAZLI SÜRE: normal mod telefon oturumuna göre kısa (15 dk, Ani Ölüm 10. dk);
  // Ranked uzun ve stratejik kalır (22 dk, Ani Ölüm 15. dk). Çarpanlar iki modda aynıdır.
  modes: Object.freeze({
    casual: Object.freeze({ matchMaxMinutes: 15, suddenDeathMinute: 10 }),
    ranked: Object.freeze({ matchMaxMinutes: 22, suddenDeathMinute: 15 }),
  }),
});

/** Modun süre kuralları: { matchMaxMinutes, suddenDeathMinute }. Bilinmeyen mod = casual. */
export function getModeRules(mode) {
  return GAME_RULES.modes[mode === 'ranked' ? 'ranked' : 'casual'];
}

// ---------------------------------------------------------------------
// 2) BİNALAR (6 Temel Bina) - fiyatlar Altın cinsindendir
// ---------------------------------------------------------------------
export const BUILDINGS = Object.freeze({
  DEFENSE_POST: Object.freeze({
    id: 'DEFENSE_POST', name: 'Savunma Karakolu', goldCost: 30000, size: 2,
    icon: 'b_post', color: 0x6a8fb0, desc: 'Menzilindeki düşman kaybını 3 katına çıkarır.',
  }),
  FACTORY: Object.freeze({
    id: 'FACTORY', name: 'Fabrika', goldCost: 55000, size: 2,
    icon: 'b_factory', color: 0xc28b35, desc: 'Dakikada +12K altın üretir (yığında her ek Fabrika biraz daha verimsiz). Yakın Şehirlere kamyon gönderir: ek gelir.',
  }),
  CITY: Object.freeze({
    id: 'CITY', name: 'Şehir', goldCost: 65000, size: 3,
    icon: 'b_city', color: 0x8a9a45, desc: 'Asker kapasitesini +25K artırır. Yakın Fabrikalardan kamyon gelir.',
  }),
  SAM: Object.freeze({
    id: 'SAM', name: 'SAM', goldCost: 75000, size: 3,
    icon: 'b_sam', color: 0x8576a0, desc: 'Menzilindeki gelen füzeleri engelleyebilir.',
  }),
  PORT: Object.freeze({
    id: 'PORT', name: 'Liman', goldCost: 80000, size: 2,
    icon: 'b_port', color: 0x5f9aa0, desc: 'Kıyıya kurulur; deniz çıkarması ve +15K/dk.',
  }),
  MISSILE_SILO: Object.freeze({
    id: 'MISSILE_SILO', name: 'Füze Silosu', goldCost: 100000, size: 5,
    icon: 'b_silo', color: 0xb23a34, desc: 'Bomba fırlatmak için gerekir.',
  }),
});

/**
 * BİNA FİYAT MERDİVENİ (Revizyon 28: yumuşatıldı): Aynı türden elindeki her bina, o türün sonraki fiyatını artırır.
 *   İlk PRICE_EXP_COUNT bina üstel artar:  fiyat = taban x (1 + artış)^sahip olunan sayı
 *   Sonrası DOĞRUSAL artar:               fiyat = (8. binanın fiyatı) x (1 + (sayı - 8) x artış)
 * Eski eğri tamamen üsteldi (Fabrika 20. bina ~46 milyon Altın) ve bir noktadan sonra "sonsuz yığma" kâğıt üstünde
 * kalıyordu; yeni eğri sert başlar (ilk binalar hâlâ kademeli pahalanır) ama sonradan patlamaz. Hepsi 1000'e yuvarlanır.
 *   - Her tür kendi sayacını kullanır; bina yıkılır / kaybedilirse sayaç düşer, fiyat geri iner.
 *   - Gelir binaları en sert artar (fabrika yığmayı sınırlar), karakol en yumuşak.
 * Sunucu bu fiyatı yetkili olarak tahsil eder; istemci aynı fonksiyonla yalnızca gösterir.
 */
export const BUILDING_PRICE_STEP = Object.freeze({
  DEFENSE_POST: 0.12,
  FACTORY: 0.25,
  CITY: 0.18,
  SAM: 0.20,
  PORT: 0.25,
  MISSILE_SILO: 0.30,
});

/** Üstel artışın sürdüğü bina sayısı; ötesi doğrusal. */
export const PRICE_EXP_COUNT = 8;

/**
 * @param {string} buildingId
 * @param {number} ownedCount  O an sahip olunan aynı türden bina sayısı
 * @returns {number} Altın cinsinden sıradaki bina fiyatı
 */
export function buildingCost(buildingId, ownedCount = 0) {
  const def = BUILDINGS[buildingId];
  if (!def) return Infinity;
  const step = BUILDING_PRICE_STEP[buildingId] || 0;
  const n = Math.max(0, Math.floor(ownedCount) || 0);
  const expPart = Math.pow(1 + step, Math.min(n, PRICE_EXP_COUNT));
  const tail = n > PRICE_EXP_COUNT ? 1 + (n - PRICE_EXP_COUNT) * step : 1;
  return Math.round((def.goldCost * expPart * tail) / 1000) * 1000;
}

// ---------------------------------------------------------------------
// 2b) İNŞA SİSTEMİ (Revizyon 29): bina artık ANINDA kurulmaz
//   Yerleştirme anında altın düşer ve bina İSKELE olarak görünür: iskele savunmasızdır (bomba / fetih yıkar),
//   inşa bitene kadar HİÇBİR etkisi (gelir, kapasite, menzil, füze, liman) yoktur. Süre binaya göre değişir;
//   aynı türden elindeki her bina süreyi %10 uzatır (en çok 25 sn). Aynı anda en çok 3 inşa sürer.
//   İptal: altının %50'si iade edilir. Sunucu yetkilidir; istemci iskeleyi yalnızca gösterir.
// ---------------------------------------------------------------------
export const CONSTRUCTION = Object.freeze({
  seconds: Object.freeze({
    DEFENSE_POST: 6,
    FACTORY: 10,
    CITY: 12,
    SAM: 8,
    PORT: 14,
    MISSILE_SILO: 20,
  }),
  stackTimeStep: 0.10,   // aynı türden her mevcut bina taban süreye %10 ekler
  maxSeconds: 25,        // süre tavanı
  maxConcurrent: 3,      // oyuncu başına eşzamanlı inşa
  refundRatio: 0.5,      // iptalde altının %50'si iade
});

/**
 * Bir binanın inşa süresi (ms). `existingCount` = yerleştirme ANINDA elindeki aynı türden bina sayısı
 * (inşa halindekiler dahil). Taban x (1 + 0,10 x sayı), en çok 25 sn.
 */
export function buildTimeMs(buildingId, existingCount = 0) {
  const base = CONSTRUCTION.seconds[buildingId];
  if (!(base > 0)) return 0;
  const n = Math.max(0, Math.floor(existingCount) || 0);
  const sec = Math.min(CONSTRUCTION.maxSeconds, base * (1 + CONSTRUCTION.stackTimeStep * n));
  return Math.round(sec * 1000);
}

/**
 * Bir binanın kapladığı karoların sol-üst köşesi (kök karo) için kaydırma.
 * Tek sayılı boyutlarda tıklanan karo MERKEZdir (3x3, 5x5); çift sayılı
 * boyutlarda (2x2) tıklanan karo sol-üst karodur.
 */
export function footprintOffset(size) {
  return (size - 1) >> 1;
}

// ---------------------------------------------------------------------
// 3) JETON EKONOMİSİ & BOMBALAR
//    Her bomba iki yolla alınabilir: Jeton (premium) veya Altın (oyun içi).
// ---------------------------------------------------------------------
export const BOMBS = Object.freeze({
  // Revizyon 45: altın fiyatları ~2x-2,5x (fethedilen binalar ekonomiyi hızlandırdığı için bomba çok ucuz kalıyordu); Yörünge eklendi
  NAPALM:   Object.freeze({ id: 'NAPALM',   name: 'Napalm',   tokenCost: 75,  goldCost: 45000 }),
  CHEMICAL: Object.freeze({ id: 'CHEMICAL', name: 'Kimyasal', tokenCost: 120, goldCost: 70000 }),
  NUCLEAR:  Object.freeze({ id: 'NUCLEAR',  name: 'Nükleer',  tokenCost: 210, goldCost: 120000 }),
  HYDROGEN: Object.freeze({ id: 'HYDROGEN', name: 'Hidrojen', tokenCost: 450, goldCost: 200000 }),
  ORBITAL:  Object.freeze({ id: 'ORBITAL',  name: 'Yörünge',  tokenCost: 900, goldCost: 420000 }),
});

// ---------------------------------------------------------------------
// 4) IAP PAKETLERİ (Uygulama İçi Satın Alma)
//    İlk satın alıma %50 bonus Jeton uygulanır, bonus EN FAZLA 750 Jetondur (Revizyon 33).
//
//    FİYAT MANTIĞI (bkz. TEST_REHBERI "Revizyon 33", Fiyatlandırma ve Monetizasyon Raporu):
//      - Yedi basamak: $0.99 / 2.99 / 4.99 / 9.99 / 19.99 / 49.99 / 99.99.
//      - $0.99 temel oran: 120 Jeton (121 Jeton/$). Büyük paket daha ucuz:
//        +%5 / +%16 / +%24 / +%36 / +%49 / +%65 (temel orana göre; üst sınır +%65).
//      - Revizyon 35: iki bilet. ELİT 600 Jeton, KOMUTA 1.400 Jeton (Elit sahibi farkı öder). HİÇBİR paket tam o bedeli
//        vermez: $4.99 paketi (700) "ELİT + 100 JETON", $9.99 paketi (1.500) "KOMUTA + 100 JETON" olarak öne çıkar
//        (ticketPacks). Kademe Atlatma 50 Jeton / kademe (SEASON_PREMIUM.tierSkipPrice).
//      - İlk alım bonusu %50, en fazla 750 Jeton: $4.99 ve $9.99 (hedef paketler) etkilenmez,
//        büyük paketlerde gereksiz hediye kesilir.
//      - Mağaza komisyonu (%15-30) sonrası bile en küçük paket pozitif kalır.
// ---------------------------------------------------------------------
export const IAP = Object.freeze({
  firstPurchaseBonusPercent: 50,
  firstPurchaseBonusMaxTokens: 750, // ilk alım bonusunun üst sınırı (Jeton)
  popularId: 'tokens_1500',    // vitrinde "EN POPÜLER" rozeti (EN AVANTAJLI = en yüksek bonus oranı, otomatik)
  ticketPackId: 'tokens_1500', // eski ad: Komuta paketi (ticketPacks.command ile aynı)
  ticketPacks: Object.freeze({ elit: 'tokens_700', command: 'tokens_1500' }), // "ELİT + 100 JETON" / "KOMUTA + 100 JETON" (artan = tokens - bilet bedeli)
  packages: Object.freeze([
    Object.freeze({ id: 'tokens_120',   priceUSD: 0.99,  tokens: 120 }),
    Object.freeze({ id: 'tokens_380',   priceUSD: 2.99,  tokens: 380 }),
    Object.freeze({ id: 'tokens_700',   priceUSD: 4.99,  tokens: 700 }),
    Object.freeze({ id: 'tokens_1500',  priceUSD: 9.99,  tokens: 1500 }),
    Object.freeze({ id: 'tokens_3300',  priceUSD: 19.99, tokens: 3300 }),
    Object.freeze({ id: 'tokens_9000',  priceUSD: 49.99, tokens: 9000 }),
    Object.freeze({ id: 'tokens_20000', priceUSD: 99.99, tokens: 20000 }),
  ]),
});

/** Paketin temel orana ($0.99 paketi) göre ekstra yüzdesi: "+%16 daha fazla". */
export function iapValuePercent(pkg) {
  const base = IAP.packages[0];
  const rate = pkg.tokens / pkg.priceUSD;
  const baseRate = base.tokens / base.priceUSD;
  return Math.max(0, Math.round((rate / baseRate - 1) * 100));
}

/**
 * Bir IAP paketinden oyuncunun alacağı toplam Jetonu hesaplar.
 * İlk alım bonusu = paketin %50'si, EN FAZLA IAP.firstPurchaseBonusMaxTokens (750) Jeton.
 * @param {{tokens:number}} pkg
 * @param {boolean} isFirstPurchase - Oyuncunun ilk satın alımı mı?
 * @returns {{base:number, bonus:number, total:number}}
 */
export function calcIapTokens(pkg, isFirstPurchase) {
  const base = pkg.tokens;
  const bonus = isFirstPurchase
    ? Math.min(Math.floor((base * IAP.firstPurchaseBonusPercent) / 100), IAP.firstPurchaseBonusMaxTokens)
    : 0;
  return { base, bonus, total: base + bonus };
}

// ---------------------------------------------------------------------
// 5) REKLAM EKONOMİSİ
// ---------------------------------------------------------------------
//   İki ödüllü reklam türü (ikisi de gönüllü; reklam hiçbir zaman zorla gösterilmez):
//     Jeton reklamı : günde 5, her biri +5 Jeton (maxPerDay / shopExitReward) (Revizyon 33: 3 -> 1; Revizyon 35: 1 -> 5, oyuncu isteği)
//     XP x2 reklamı : günde 3, maç sonunda o maçın XP'sini ikiye katlar
//   "Destekçi Paketi" sahibi bu ödülleri reklam izlemeden, otomatik alır (günlük ödülle birlikte).
//   Revizyon 35: reklam başına +5 Jeton => günde en çok 25 Jeton. Sadece reklamla Sezon Elit Bileti (1.200 Jeton)
//   240 reklam / 48 gün sürer (Revizyon 33'te 240 gün idi): bilet satışını yavaşlatan bilinen bir ödünleşimdir
//   (bkz. REVIZE_NOTLARI Revizyon 35). Destekçi günlük ödülü reklam ödülüne BAĞLI DEĞİLDİR (STORE_CONFIG.supporterDailyTokens = 25, Revizyon 92).
export const ADS = Object.freeze({
  maxPerDay: 5,           // Günlük Jeton reklamı sınırı
  shopExitReward: 5,      // Reklam başına +5 Jeton (Revizyon 35)
  xpBoostPerDay: 3,       // Günlük XP x2 reklamı sınırı
  xpBoostMultiplier: 2,   // Maç XP'si çarpanı
});

// ---------------------------------------------------------------------
// GEÇİŞ REKLAMI (Revizyon 92, B-temkinli; bölge farkı YOK, tek strateji)
//   Yalnızca DOĞAL MOLALARDA: maç sonu (sonuç ekranı açıldıktan sonra) ve maçtan sonra ana menüye dönüş.
//   YASAK: maç sırasında, uygulama açılış / çıkışında, mağaza çıkışında, bir düğmeye basıldıktan hemen sonra, ödül ekranı üstünde.
//   Destekçi Paketi sahibine GÖSTERİLMEZ. 13 yaş altı oyuna alınmaz (bkz. AgeGate).
// ---------------------------------------------------------------------
export const INTERSTITIAL = Object.freeze({
  everyMatches: 3,            // her 3 maçta 1
  firstDelayMs: 90000,        // oturumdaki ilk reklam: oturum başlangıcından en az 90 sn sonra
  graceMatches: 3,            // yeni oyuncu: ilk 3 maç reklamsız
  maxPerSession: 4,           // oturum başına en çok 4
  minGapMs: 120000,           // iki geçiş reklamı arası en az 2 dk (güvenlik)
  matchEndDelayMs: 4000,      // sonuç ekranı açıldıktan sonra beklenir (oyuncu sonucu görsün, XP x2 düğmesini görsün)
  menuReturnDelayMs: 900,     // menü açıldıktan sonra (perde kalkınca)
  placements: Object.freeze(['match_end', 'menu_return']),
});

// ---------------------------------------------------------------------
// 5-b0) GÜN SINIRI: günlük giriş ödülü, reklam / XP x2 hakları, maç Jetonu ve Günün Teklifi
//       TÜRKİYE saatiyle (UTC+3, yaz saati uygulaması yok) gece yarısı sıfırlanır.
//       İstemci ve sunucu aynı fonksiyonları kullanır; gün anahtarı: YYYY-MM-DD.
// ---------------------------------------------------------------------
export const DAY_RESET = Object.freeze({ utcOffsetMinutes: 180, label: 'Türkiye saati (UTC+3)' });
const DAY_MS = 24 * 60 * 60 * 1000;

/** Verilen anın (varsayılan: şimdi) Türkiye takvimindeki gün anahtarı: YYYY-MM-DD. */
export function dayKey(ms = Date.now()) {
  return new Date(ms + DAY_RESET.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
}

/** Türkiye gece yarısına (günün sonuna) kalan milisaniye. */
export function msUntilDayEnd(ms = Date.now()) {
  const local = ms + DAY_RESET.utcOffsetMinutes * 60000;
  return DAY_MS - (((local % DAY_MS) + DAY_MS) % DAY_MS);
}

// ---------------------------------------------------------------------
// 5a) ÜCRETSİZ JETON KAYNAKLARI (oynayarak kazanılan; satın almayı ikame etmez)
//     Aktif bir oyuncu için tipik gelir: ~10 Jeton/gün (ayda ~1 NADİR ürün + biraz).
//     Tek seferlik toplam: seviye 75 + lig 200 + ilk zafer 50 + hesap bağlama 10 = 335 Jeton.
// ---------------------------------------------------------------------
export const FREE_TOKENS = Object.freeze({
  dailyLogin: Object.freeze([3, 3, 3, 3, 3, 3, 15]), // 7 günlük döngü (kaçırılan gün cezalandırılmaz)
  matchBonus: Object.freeze({ minSeconds: 480, tokens: 2, maxPerDay: 3 }), // >= 8 dk'lık maç
  levelGift: 5,          // her yeni seviye (2..16), tek seferlik
  leagueGift: 25,        // ulaşılan her yeni lig (Çavuş..Mareşal), tek seferlik
  firstWinGift: 50,      // ilk zafer, tek seferlik
});

/**
 * Günlük reklam hakkı kaldı mı?
 * @param {number} watchedToday
 */
export function canWatchAd(watchedToday) {
  return watchedToday < ADS.maxPerDay;
}

// ---------------------------------------------------------------------
// 5b) MAĞAZA (kozmetik bayraklar, Reklamları Kaldır, giriş ödülü)
// ---------------------------------------------------------------------
export const STORE_CONFIG = Object.freeze({
  // Bayrak fiyatları (Jeton). Ülke / tarihi = sade (50-150); 'legendary' = prestij (Revizyon 20)
  flagPrices: Object.freeze({ country: 50, historical: 150, legendary: 900 }),
  // Amblem / isim çerçevesi / sınır stili / saldırı izi / kart zemini fiyatları (Jeton).
  // MİKRO (25) = çok ucuz ürünler (cosmetics.js -> MICRO_IDS); Yaygın + Nadir = sade (50-150);
  // Destansı (450, Revizyon 33: 900 -> 450) + Efsanevi (1800) = prestij. Sezon Bileti 1.200: hiçbir Destansı
  // ürün bilete yaklaşmaz, tek bir Efsanevi ürün biletten pahalıdır (bilet = 60 kademelik paket).
  cosmeticPrices: Object.freeze({ micro: 25, basic: 25, common: 60, rare: 120, epic: 450, legendary: 1800, mythic: 3000 }),
  // "Destekçi Paketi" (R92: $4.99, REKLAMSIZ): geçiş reklamı yok, ödüllü reklam kapalı (ödüller otomatik),
  // günlük +25 Jeton (ücretsiz oyuncunun günde 5 ödüllü reklamla kazandığına eşit) + ilk 3 maçta XP x2
  // + Destekçi amblem/çerçeve/unvan/kozmetikleri. Tek seferlik.
  removeAds: Object.freeze({ id: 'remove_ads', priceUSD: 4.99 }),
  supporterDailyTokens: 25,             // Destekçi günlük otomatik ödülü: SABİT 25 (Revizyon 92; ücretsiz reklam kazancına eşit)
  authBonusTokens: 10,                  // Google/Apple ile ilk girişte +10 Jeton (kimlik sunucuda doğrulanana kadar üretimde KAPALI)
  adRewardTokens: ADS.shopExitReward,   // Mağazada "Reklam İzle" = +5 Jeton
  // KOMUTAN ADI (Revizyon 35): ilk değişiklik ücretsiz, sonrakiler Jeton. Ad SUNUCUDA saklanır (js/data/names.js).
  nameChange: Object.freeze({ freeChanges: 1, price: 100 }),
});

// ---------------------------------------------------------------------
// 6) XP EĞRİSİ (1.34x katlanan) & 16 KADEMELİ ASKERİ RÜTBE (= SEVİYE 1..16)
// ---------------------------------------------------------------------
// Seviye = rütbe indeksi + 1. Revizyon 25: eğri, REKLAM / DESTEKÇİ x2 ÇARPANI HESABA KATILARAK yeniden ayarlandı
// (Revizyon 24'te çarpan hesapta yoktu; 3 maç x2 ile 10 maçta Mareşal'e ulaşmak mümkündü).
// Değişmez kural (test t8 / t40 doğrular): en yüksek XP'li (680) 10 maç, günde 3 maçlık x2 hakkı ve
// görev XP'si dahil bile Mareşal'e yetmez:  3 x 1.360 + 7 x 680 + 105 (görev) = 8.945 < 9.033.
// İlk kademe aynı (30 XP): yeni oyuncu hızlı seviye atlar; uzama sondaki kademelerde (son kademe 2.462 XP).
// Mareşal toplam 9.033 XP (eski 7.027). Seviye 10'a (Ranked kilidi) 1.297 XP gerekir. Ranked bir kez açılınca
// hesapta KALICIDIR (hasUnlockedRanked): XP sonradan düşse / eğri değişse bile kapanmaz.
// Maç başına XP (PROGRESSION): çaylak ~120, orta ~200, iyi ~300, çok iyi ~440, kusursuz zafer ~640 (en çok 680).
// => Mareşal: orta oyuncu ~45 maç, iyi ~30, çok iyi ~21, kusursuz ~14 (reklam / destekçi x2 ile yarısı).
export const XP_CURVE = Object.freeze({
  baseXP: 30,       // Er -> Onbaşı için gereken XP
  multiplier: 1.37, // Her kademede gereken XP 1.37 katına çıkar
});

// Er'den Mareşal'e 16 rütbe (indeks 0 = Er, indeks 15 = Mareşal)
export const MILITARY_RANKS = Object.freeze([
  'Er',
  'Onbaşı',
  'Çavuş',
  'Başçavuş',
  'Asteğmen',
  'Teğmen',
  'Üsteğmen',
  'Yüzbaşı',
  'Binbaşı',
  'Yarbay',
  'Albay',
  'Tuğgeneral',
  'Tümgeneral',
  'Korgeneral',
  'Orgeneral',
  'Mareşal',
]);

export const MAX_RANK_INDEX = MILITARY_RANKS.length - 1; // 15

/**
 * Bir rütbeden bir sonrakine geçmek için gereken XP.
 * rankIndex = mevcut rütbe (0..14). Mareşal'den sonrası yok (Infinity).
 */
export function xpToNextRank(rankIndex) {
  if (rankIndex >= MAX_RANK_INDEX) return Infinity;
  return Math.round(XP_CURVE.baseXP * Math.pow(XP_CURVE.multiplier, rankIndex));
}

/**
 * Bir rütbeye ulaşmak için gereken TOPLAM (kümülatif) XP.
 */
export function totalXpForRank(rankIndex) {
  let total = 0;
  for (let i = 0; i < rankIndex; i++) total += xpToNextRank(i);
  return total;
}

/**
 * Toplam XP'ye göre rütbe bilgisini döndürür.
 * @param {number} totalXP
 */
export function getRankFromXP(totalXP) {
  let rankIndex = 0;
  while (rankIndex < MAX_RANK_INDEX && totalXP >= totalXpForRank(rankIndex + 1)) {
    rankIndex++;
  }
  const isMax = rankIndex >= MAX_RANK_INDEX;
  const floor = totalXpForRank(rankIndex);
  const need = xpToNextRank(rankIndex);
  return {
    rankIndex,
    rankName: MILITARY_RANKS[rankIndex],
    xpIntoRank: totalXP - floor,
    xpForNext: need,
    progress: isMax ? 1 : (totalXP - floor) / need,
    isMax,
  };
}

// ---------------------------------------------------------------------
// 6b) DİPLOMASİ: İhanet cezası ([HAİN] damgası)
// ---------------------------------------------------------------------
export const DIPLOMACY = Object.freeze({
  traitorDurationMs: 60000,   // [HAİN] damgası 60 saniye sürer (Revizyon 29: 30 -> 60)
  traitorLabel: '[HAİN]',
  traitorEaseMultiplier: 2,   // hain'e karşı fetih 2x kolay
  // ATEŞKES (Revizyon 29): süre moda göre; teklif 20 sn geçerli; aynı oyuncuya 60 sn bekleme; en çok 2 eşzamanlı ateşkes
  ceasefireMs: Object.freeze({ casual: 90000, ranked: 120000 }),
  proposalTtlMs: 20000,
  reproposeCooldownMs: 60000,
  maxCeasefires: 2,
});

// ---------------------------------------------------------------------
// LOBİ / BİRLİKTE OYUN (Revizyon 94): sunucu (server/party.js) ve istemci (SocialScene LOBİ sekmesi) ortak sayılar
// ---------------------------------------------------------------------
export const PARTY_RULES = Object.freeze({
  casualMax: 10,          // Hızlı maç: lobide en çok 10 arkadaş
  rankedMax: 5,           // Dereceli: en çok 5
  customMax: 20,          // Özel maç: kurucunun seçebileceği en yüksek kapasite
  customMin: 2,
  customDefault: 10,
  customAi: Object.freeze(['full', 'half', 'off']), // yapay zekâ doldurma: 60'a kadar / 30'a kadar / kapalı (yalnız insanlar)
  customHalfTarget: 30,
  inviteTtlMs: 60000,     // davet süresi
  readyTtlMs: 30000,      // hazır onayı penceresi
  reserveTtlMs: 20000,    // oda yeri ayırma süresi (üyelerin girişi için)
  offlineGraceMs: 60000,  // çevrimdışı üye bu süre sonra lobiden düşer
  maxPendingInvites: 8,   // bir oyuncuya aynı anda bekleyen davet
  codeLength: 5,
  rankedTierGap: 3,       // Dereceli lobide en çok 3 kademe lig farkı
  lpCutPerMate: 0.05,     // grupla kazanılan LP'den kişi başı kesinti
  lpCutMax: 0.20,
  casualXpBonus: 0.10,    // Hızlı maçta 2+ lobi üyesi aynı odadaysa XP bonusu
});

// ---------------------------------------------------------------------
// 7) LOBİ & MAÇ DÜZENİ (sunucu tarafından kullanılır)
// ---------------------------------------------------------------------
export const LOBBY = Object.freeze({
  countdownSeconds: 20, // Lobi sayacı (ilk oyuncu girince başlar)
  maxPlayers: 60,       // 60 oyuncu slotu: sayaç bitince boş kalanlar Aktif AI Komutanlarla dolar
  minHumans: 1,         // 1 kişi bile girse 60 kişilik savaş başlar
  maxNameLength: 16,
  defaultName: 'Kmd.',
});

// ---------------------------------------------------------------------
// İLK MAÇ EĞİTİMİ (Revizyon 28; Revizyon 89: 11 adıma genişledi)
//   Hesabın hasCompletedTutorial bayrağı false ise ilk normal maç, YALNIZCA botlara karşı, özel ve güvenli bir odada oynanır:
//   AI Komutanlar saldırmaz (yalnızca boş araziye yavaş genişler), oda tek insanlıdır, başlangıç altını artırılır.
//   11 adım sunucuda doğrulanır; hepsi bitince bayrak true olur ve BİR KEZ küçük ödül (Jeton + XP) verilir (Revizyon 57; Revizyon 89'da ödül AYNI kaldı).
//   Adımlar: Genişle, Fabrika, Şehir, Fabrikayı ÜST ÜSTE koy (istifleme), Savunma Karakolu, Liman, Savaş Gemisi, SAM, Füze Silosu, Bomba at, Saldır.
//   Eğitimi ATLAYAN oyuncu bayrağı alır ama ödülü KAYBEDER. Botlar eğitim boyunca tamamen pasiftir ve zayıftır (ilk zafer).
// ---------------------------------------------------------------------
export const TUTORIAL = Object.freeze({
  steps: Object.freeze(['expand', 'factory', 'city', 'stack', 'post', 'port', 'ship', 'sam', 'silo', 'bomb', 'attack']), // Revizyon 89: 11 adım (stack = aynı Fabrikanın üstüne ikinci Fabrika)
  bonusGold: 620000,         // başlangıç altınına eklenir (Revizyon 89: 60K + 620K = 680K; 11 adımlı eğitimin harcaması ~580K: Fabrika 55 + Şehir 65 + 2. Fabrika 69 + Karakol 30 + Liman 80 + Savaş Gemisi 60 + SAM 75 + Silo 100 + Napalm 45; goldFloor ayrıca tıkanmayı önler)
  buildScale: 0.25,          // Revizyon 53: SADECE eğitimde bina inşa süresi x0,25 (örn. 20 sn -> 5 sn); normal / dereceli maçta 1
  speedScale: 2.5,           // Revizyon 53: SADECE eğitimde saldırı / fetih / genişleme / çıkarma / bomba hızı x2,5 (bomba bekleme süresi de bölünür)
  goldFloor: 150000,         // Revizyon 53: eğitim odasında insanın altını bunun altına düşmez (serbest inşa edilse bile görevler tıkanmaz)
  botCount: 3,               // odadaki AI Komutan sayısı (oda 4 kişilik)
  lobbySeconds: 3,           // özel oda: kısa geri sayım
  matchMaxMinutes: 15,       // eğitim maçı süre sınırı (Ani Ölüm yok); Revizyon 89: 11 adım ~6-8 dk sürer, 15 dk güvenli tavan
  nudgeSeconds: 60,          // Revizyon 57: bitiş kartında bu kadar sn sonra GERÇEK MAÇA GİR düğmesi hafifçe nabız atar (otomatik geçiş YOK)
  rewardTokens: 10,          // Revizyon 57: eğitimi sonuna kadar bitirenin tek seferlik ödülü (Jeton)
  rewardXp: 50,              // Revizyon 57: eğitimi sonuna kadar bitirenin tek seferlik ödülü (XP)
  botTroopCap: 1200,         // Revizyon 57: eğitim botlarının askeri bu sayıyı geçmez (zayıf hedef: ilk zafer kolay)
  maxAttempts: 5,            // Revizyon 48: eğitim ZORUNLU (atlama yok); yalnızca takılıp kalan oyuncu sonsuza dek hapsolmasın diye 5 başlatılmış denemeden sonra serbest
});

// Boş slotları dolduran Aktif AI Komutanlar. ESKİ sabit liste: Revizyon 48'den beri sunucu js/data/botNames.js (rütbe + soyad, 1000+ isim) kullanır;
// bu liste yalnızca geriye dönük uyumluluk için durur.
export const AI_COMMANDERS = Object.freeze([
  'Kmd. Volkov',
  'Kmd. Hayes',
  'Kmd. Tanaka',
  'Kmd. Okafor',
  'Kmd. Silva',
  'Kmd. Novak',
  'Kmd. Rahman',
  'Kmd. Lindqvist',
  'Kmd. Duarte',
  'Kmd. Petrov',
]);

// Pasif AI Kabileleri: fethedilmeyi bekleyen nötr kabileler.
// 60 oyuncu slotundan BAĞIMSIZDIR; haritaya ayrıca yerleştirilir.
export const PASSIVE_TRIBES = Object.freeze({
  count: 40,
});

// KENDİ TOPRAĞIN: her istemci KENDİ bölgesini mat kamuflaj yeşiliyle görür (Revizyon 20, "Ciddi Askeri Tema").
// Sunucu yine slot rengini gönderir; ClientWorld yalnızca kendi sahibinin rengini bununla değiştirir.
export const OWN_TERRITORY = Object.freeze({ hex: 0x4f6228, css: '#4f6228', rgb: Object.freeze([0x4f, 0x62, 0x28]) });

// 60 slot için MAT ASKERİ oyuncu renkleri (Revizyon 32, "Ciddi Askeri Tema"; neon / canlı renk YOK).
// Ton aileleri: zeytin / loden, haki, kum, pas / kızıl toprak, koyu kahve, kuru kan (bordo), mat çelik grisi, soluk mavi.
// Pembe, mor, camgöbeği ve parlak mavi bilerek yoktur. Hepsi HSL doygunluğu <= %45, açıklığı %17-66 aralığındadır.
// Dizilim "en uzak nokta" sırasıdır: ilk 12 renk birbirinden en ayrışanlardır (insanlar düşük slotlara yerleşir),
// sonrakiler boşlukları doldurur. Kendi toprağın (OWN_TERRITORY kamuflaj yeşili), kabile grisi, deniz ve ova zemininden
// de ayrışırlar (bkz. test t59). Revizyon 75: ormandaki (BIOME_TINT.forest) bölge ile sahipsiz orman arasındaki fark >= 8 olsun diye üç koyu yeşilimsi renk (slot 27, 39, 48) sıcak tonlarla değiştirildi. 60 mat rengin hepsinin birbirinden çok uzak olması fiziksel olarak mümkün değildir;
// bu yüzden sunucu, başlangıç noktalarına bakıp YAKIN oyunculara birbirinden uzak renkler verir (server/colors.js).
export const PLAYER_COLORS = Object.freeze([
  '#b97355', '#cbc780', '#7f3443', '#94a89d',
  '#5969a6', '#5e4026', '#303e28', '#442229',
  '#8f8ca1', '#5e7364', '#be9d60', '#8a4838',
  '#764c50', '#363130', '#697296', '#8a5d38',
  '#5a573a', '#73888c', '#a49898', '#66312e',
  '#aa7846', '#8d6253', '#462b20', '#6d5546',
  '#69562b', '#443c22', '#cbb580', '#8a7938',
  '#94a1a8', '#4e4136', '#b57c69', '#5a3a3a',
  '#824040', '#784a3b', '#a1634f', '#5974a6',
  '#be8560', '#5e2632', '#78563b', '#a4924c',
  '#7b938a', '#2e382f', '#b9a864', '#534722',
  '#7e444f', '#453034', '#5e3426', '#b98c55',
  '#8a3838', '#a56f4a', '#888d96', '#414332',
  '#512724', '#444a2b', '#604e34', '#60343d',
  '#5d5746', '#604134', '#657b77', '#7f4e34',
]);

// ---------------------------------------------------------------------
// 7b) EKONOMİ (sunucu cüzdanı)
// GEÇİCİ: Altın üretimi Parça 3'te gelecek. O zamana kadar herkes
// (insan + AI Komutan) bu miktarla başlar.
// ---------------------------------------------------------------------
// NOT: Aşağıdaki sayılar (başlangıç altını, pasif gelir, fetih geliri, üst sınır)
// denge için BAŞLANGIÇ DEĞERLERİDİR. Fabrika/Liman geliri sizin kuralınızdır.
export const ECONOMY = Object.freeze({
  startingGold: 60000,              // ilk fabrika (55K) hemen kurulabilsin
  baseIncomePerMinute: 5000,        // topraksız taban gelir (Revizyon 29: 4K -> 5K)
  incomePerTilePerMinute: 90,       // pasif gelir: sahip olunan karo başına (80 -> 90)
  // Yönetim maliyeti: bu karo sayısından sonraki her karo yalnızca kademeli oranda gelir getirir
  // (lider altın bolluğuna boğulmasın; medyan oyuncuya dokunmaz). Revizyon 29: 400 -> 350 karo, sonrası yarı oran.
  incomeTileSoftCap: 350,
  incomeTileSoftCapRate: 0.5,
  conquestGoldNeutral: 25,          // sahipsiz karo fethi TABANI (20 -> 25); Revizyon 53: kademeli ödül altında (neutralGoldTiers)
  // Revizyon 53: ERKEN GENİŞLEME ÖDÜLÜ. Sahipsiz karo fethinin altını oyuncunun O ANKİ karo sayısına göre kademelidir:
  // erken genişlemek ekonomiyi hızla kurar, büyüdükçe ödül tabana iner. Asker bedeli (neutralCostTiers) ise büyüdükçe ARTAR; çok
  // genişleyen oyuncunun asker/karo yoğunluğu düşer ve saldırıya açık kalır (savunma yoğunluğa bağlı). Altın / asker oranı:
  // 150/8 = 19, 90/12 = 7,5, 50/20 = 2,5, 25/32 = 0,8, ... (hızla azalır).
  neutralGoldTiers: Object.freeze([
    Object.freeze({ upTo: 100, gold: 150 }),
    Object.freeze({ upTo: 250, gold: 90 }),
    Object.freeze({ upTo: 500, gold: 50 }),
    Object.freeze({ upTo: Infinity, gold: 25 }),
  ]),
  conquestGoldEnemy: 250,           // düşman karosu fethi (150 -> 250)
  // Güçlü hedefe saldırı ödüllenir, zayıfı ezmek kısılır: hedefin karosu saldıranınkinin >= 2 katıysa x1,5; yarısından azsa x0,5
  conquestBigTargetRatio: 2,
  conquestBigTargetMult: 1.5,
  conquestSmallTargetRatio: 0.5,
  conquestSmallTargetMult: 0.5,
  buildingIncomePerMinute: Object.freeze({
    FACTORY: 12000,                 // Fabrika +12K/dk (15K -> 12K); yığında verim düşer (factoryEfficiency)
    PORT: 15000,                    // Liman +15K/dk (20K -> 15K)
  }),
  // Aynı oyuncunun yığın / ek Fabrikaları: n. Fabrika taban gelirin 0,92^(n-1) katını getirir (1,00; 0,92; ~0,85; ...)
  factoryStackEfficiency: 0.92,
  // Liman da aynı kuralla (Revizyon 30): n. Liman taban gelirin 0,92^(n-1) katını getirir (1,00; 0,92; ~0,85; ~0,78; ...)
  portStackEfficiency: 0.92,
  maxGold: 9999999,
});

/** n. Fabrikanın (1'den başlar) verimi: 1,00; 0,92; 0,85; 0,78; ... (0,92^(n-1)). */
export function factoryEfficiency(n) {
  const k = Math.max(1, Math.floor(n) || 1);
  return Math.pow(ECONOMY.factoryStackEfficiency, k - 1);
}

/** `count` Fabrikanın dakikalık toplam geliri (verim basamaklı). */
export function factoryIncomePerMinute(count) {
  let sum = 0;
  const n = Math.max(0, Math.floor(count) || 0);
  for (let i = 1; i <= n; i++) sum += factoryEfficiency(i);
  return sum * ECONOMY.buildingIncomePerMinute.FACTORY;
}

/** n. Limanın (1'den başlar) verimi: 1,00; 0,92; 0,85; 0,78; ... (0,92^(n-1)). */
export function portEfficiency(n) {
  const k = Math.max(1, Math.floor(n) || 1);
  return Math.pow(ECONOMY.portStackEfficiency, k - 1);
}

/** `count` Limanın dakikalık toplam geliri (verim basamaklı, Fabrika ile aynı kural). */
export function portIncomePerMinute(count) {
  let sum = 0;
  const n = Math.max(0, Math.floor(count) || 0);
  for (let i = 1; i <= n; i++) sum += portEfficiency(i);
  return sum * ECONOMY.buildingIncomePerMinute.PORT;
}

/** Fetih altını çarpanı: hedefin karosu saldıranın >= 2 katıysa 1,5; < yarısıysa 0,5; aksi 1. */
export function conquestRatioMultiplier(attackerTiles, targetTiles) {
  const a = Math.max(1, attackerTiles || 0);
  const t = Math.max(0, targetTiles || 0);
  if (t >= a * ECONOMY.conquestBigTargetRatio) return ECONOMY.conquestBigTargetMult;
  if (t < a * ECONOMY.conquestSmallTargetRatio) return ECONOMY.conquestSmallTargetMult;
  return 1;
}

// ---------------------------------------------------------------------
// 5c) SINIRSIZ BİNA YIĞMA (Revizyon 27) - seviye / yükseltme sistemi TAMAMEN kaldırıldı
//   Oyuncu aynı türden istediği kadar bina kurabilir: yan yana ya da iç içe (aynı türün üstüne /
//   kısmen üstüne bırakılan bina o binanın YIĞINA eklenir; haritada TEK bina + "ŞEHİR x3" rozeti görünür).
//   Üst sınır YOKTUR. Tek doğal sınır, fiyat merdivenidir (buildingCost, aşağıda 2. bölüm): her yeni bina
//   pahalanır (8. binaya kadar üstel, sonra doğrusal), altın bitince oyuncu durur (cüzdan tavanı ECONOMY.maxGold). Fiyat merdiveni AYNEN korunur.
//   Her bina, yığındaki sayısıyla ÇARPILARAK etki eder:
//     Şehir   : her biri +25K asker kapasitesi          (CITY_CAPACITY)
//     Fabrika : ilki +12K altın / dk, her ek Fabrika %92 verimle (0,92^(n-1)) (factoryIncomePerMinute)
//     Liman   : ilki +15K altın / dk, her ek Liman %92 verimle (0,92^(n-1)) (portIncomePerMinute)
//     SAM     : her biri ayrı füze yakalama denemesi    (en çok 2 deneme, COMBAT_CONFIG.bombs)
//     Karakol / Silo: yığın etkiyi artırmaz (menzil / kilit aynı), yalnızca fiyat merdivenini tırmandırır.
//   RİSK: TÜM bombalar (Napalm, Kimyasal, Nükleer, Hidrojen) yığının bulunduğu karoya düşerse yığındaki TÜM binalar tek
//         vuruşta yıkılır (Revizyon 28: Kimyasal dahil, İSTİSNA YOK; Kimyasal yalnızca toprağı sahipsiz bırakmaz).
//         Düşmanın yığının TEK bir karosunu bile fethetmesi de yığının tamamını yıkar (çok karolu bina bölünemez).
//   Bina yıkılırsa / ele geçirilirse sayaç düşer ve fiyat geri iner. "YIK" yığından BİR bina kaldırır (iade yok).
// ---------------------------------------------------------------------
/** Şehir başına asker kapasitesi artışı (her Şehir; yığındaki sayıyla çarpılır). Troops.js ve kart metni bunu kullanır. */
export const CITY_CAPACITY = 25000;

/**
 * ŞEHİR ETKİSİ (Revizyon 36: "şehir kurunca asker sayısı yüzde olarak artsın, işe yaradığını hissettirsin").
 * Her BİTMİŞ Şehir (yığındaki her bina ayrı):
 *   - kapasite: +25K (taban 50K'nın %50'si; Şehir başına +%50, 2 Şehir +%100 ...)            (capacity)
 *   - GARNİZON: inşa biter bitmez artan kapasitenin %40'ı kadar asker anında gelir (+10K)      (recruitRatio)
 *   - üretim: asker üretim hızına Şehir başına +%5 (en çok +%50)                               (growthBonusPerCity / growthBonusMax)
 */
export const CITY_EFFECTS = Object.freeze({
  capacity: CITY_CAPACITY,
  recruitRatio: 0.4,
  growthBonusPerCity: 0.05,
  growthBonusMax: 0.5,
});

/** Bu tür, yığın sayısıyla çarpılan bir getiriye sahip mi? (Şehir, Fabrika, Liman) */
export function hasStackYield(buildingId) {
  return buildingId === 'CITY' || buildingId === 'FACTORY' || buildingId === 'PORT';
}

const kfmt = (n) => (n % 1000 === 0 ? `${n / 1000}K` : `${(n / 1000).toFixed(1).replace('.', ',')}K`);

/**
 * Bir yığının şu anki getirisi (kart satırı). `count` = yığındaki bina sayısı.
 *   Şehir "+25K Asker Kapasitesi", Fabrika / Liman "+15K Altın/dk"; getirisiz türler kendi kısa açıklamasını döndürür.
 */
export function stackYieldText(buildingId, count = 1) {
  const n = Math.max(1, Math.floor(count) || 1);
  if (buildingId === 'CITY') return `+${kfmt(CITY_CAPACITY * n)} Kapasite (+%${Math.round((CITY_CAPACITY * n * 100) / 50000)})  •  Üretim +%${Math.round(Math.min(CITY_EFFECTS.growthBonusMax, CITY_EFFECTS.growthBonusPerCity * n) * 100)}`;
  if (buildingId === 'FACTORY') return `+${kfmt(Math.round(factoryIncomePerMinute(n) / 100) * 100)} Altın/dk`;
  if (buildingId === 'PORT') return `+${kfmt(Math.round(portIncomePerMinute(n) / 100) * 100)} Altın/dk`;
  if (buildingId === 'SAM') return n >= 2 ? '2 füze yakalama denemesi' : 'Füze yakalama denemesi';
  if (buildingId === 'DEFENSE_POST') return 'Menzilde düşman kaybı x3';
  if (buildingId === 'MISSILE_SILO') return 'Bomba fırlatma üssü';
  return '';
}

/** Haritadaki rozet metni: tek bina = '', yığın = 'ŞEHİR x3'. */
export function stackBadgeText(buildingId, count) {
  const def = BUILDINGS[buildingId];
  if (!def || !(count > 1)) return '';
  return `${def.name.toLocaleUpperCase('tr-TR')} x${count}`;
}

/** Revizyon 53: `tiles` karosu olan oyuncunun bir SAHİPSİZ karo fethinden alacağı altın (kademeli erken genişleme ödülü). */
export function neutralConquestGold(tiles) {
  const t = Math.max(0, tiles || 0);
  for (const tier of ECONOMY.neutralGoldTiers) if (t < tier.upTo) return tier.gold;
  return ECONOMY.conquestGoldNeutral;
}

/** Sahipsiz fetih altınının taban orana (25) göre çarpanı: sunucu ekonomisi `conquestGoldNeutral x çarpan` hesaplar. */
export function neutralGoldMultiplier(tiles) {
  return neutralConquestGold(tiles) / ECONOMY.conquestGoldNeutral;
}

/** Sahip olunan karo sayısından dakikalık pasif gelir (yönetim maliyeti tavanı dahil). */
export function tileIncomePerMinute(tiles) {
  const t = Math.max(0, tiles || 0);
  const cap = ECONOMY.incomeTileSoftCap;
  const full = Math.min(t, cap);
  const over = Math.max(0, t - cap);
  return (full + over * ECONOMY.incomeTileSoftCapRate) * ECONOMY.incomePerTilePerMinute;
}

// Maç sonu ilerleme (XP). Değerler başlangıç değerleridir.
export const PROGRESSION = Object.freeze({
  minMatchSeconds: 60,              // bundan kısa maçta XP yok (farm önleme)
  participationXp: 10,
  xpPerTerritoryPercent: 2,         // son toprak yüzdesi x 2
  territoryXpCap: 160,
  winBonusXp: 150,
  xpPerMinute: 18,                  // hayatta geçen her dakika için (maç süresi XP'si)
  timeXpCapMinutes: 20,             // süre XP'si en fazla 20 dakika sayılır
});

// ---------------------------------------------------------------------
// 8a) RANKED (DERECELİ) SİSTEM  (Revizyon 35: ZORLAŞTIRILDI)
//   - Seviye 10'da açılır (1.297 XP: orta oyuncu için ~7 maç). Bir kez açılınca KALICI (hasUnlockedRanked).
//   - 60 kişilik FFA. Taban LP: 1. +40 · 2-10. +15 · 11-30. 0 · 31-40. -6 (Binbaşı ve üstü) · 41-60. -16.
//   - Her ligin kendi çarpanı vardır: kazanç (gain) yukarı çıktıkça AZALIR, kayıp (loss) ARTAR.
//   - 9 ana rütbe x 3 kademe (III -> II -> I). Kademe başına LP liglere göre artar (Er 100 ... Mareşal 350).
//   - Er'den Mareşal III'e toplam 4.470 LP. Simülasyon (3.000 maç, 7 tohum): ortalama oyuncu Çavuş civarında kalır,
//     "iyi" oyuncu Binbaşı'da dengelenir, güçlü oyuncu (%7 zafer / %45 ilk 10) Mareşal'e ~1.000 maçta, elit ~400 maçta ulaşır.
//   - Mareşal olanların ismi alevli çerçeveyle gösterilir.
// ---------------------------------------------------------------------
export const RANKED = Object.freeze({
  unlockLevel: 10,
  winLp: 40,             // 1. sıra (taban; lig kazanç çarpanıyla çarpılır)
  topCount: 10,          // ilk 10 (1. dahil)
  topLp: 15,             // 2-10. sıra
  bottomCount: 20,       // son 20
  bottomLp: -16,         // son 20 (lig kayıp çarpanıyla çarpılır)
  midLossCount: 10,      // "güvenli bölge"nin alt 10 sırası (31-40.) üst liglerde küçük kayıp getirir
  midLossLp: -6,
  midLossFromLeague: 4,  // Binbaşı ve üstü
  leavePenaltyLp: -25,   // maçtan erken ayrılan (ve henüz elenmemiş) oyuncu (taban; lig kayıp çarpanıyla çarpılır)
  tiersPerLeague: 3,
  leagues: Object.freeze([
    Object.freeze({ id: 'er',         name: 'Er',         icon: 'rank_0',  color: 0x9ca3af, tierLp: 100, gain: 1.0,  loss: 0.4 }),
    Object.freeze({ id: 'cavus',      name: 'Çavuş',      icon: 'rank_2',  color: 0xcd7f32, tierLp: 120, gain: 1.0,  loss: 0.6 }),
    Object.freeze({ id: 'tegmen',     name: 'Teğmen',     icon: 'rank_5',  color: 0x8a9a45, tierLp: 140, gain: 1.0,  loss: 0.85 }),
    Object.freeze({ id: 'yuzbasi',    name: 'Yüzbaşı',    icon: 'rank_7',  color: 0x5f9aa0, tierLp: 160, gain: 1.0,  loss: 1.0 }),
    Object.freeze({ id: 'binbasi',    name: 'Binbaşı',    icon: 'rank_8',  color: 0x6a8fb0, tierLp: 190, gain: 0.95, loss: 1.2 }),
    Object.freeze({ id: 'albay',      name: 'Albay',      icon: 'rank_10', color: 0x8576a0, tierLp: 220, gain: 0.9,  loss: 1.4 }),
    Object.freeze({ id: 'tuggeneral', name: 'Tuğgeneral', icon: 'rank_11', color: 0xa8707f, tierLp: 260, gain: 0.85, loss: 1.6 }),
    Object.freeze({ id: 'orgeneral',  name: 'Orgeneral',  icon: 'rank_14', color: 0xc28b35, tierLp: 300, gain: 0.8,  loss: 1.8 }),
    Object.freeze({ id: 'maresal',    name: 'Mareşal',    icon: 'rank_15', color: 0xff6a00, tierLp: 350, gain: 0.75, loss: 2.0 }),
  ]),
});
export const RANKED_TIER_NAMES = Object.freeze(['III', 'II', 'I']); // en düşük -> en yüksek
export const RANKED_MAX_LEAGUE = RANKED.leagues.length - 1;          // 8 = Mareşal

/** Kademe başlangıç LP eşikleri (27 kademe): [0, 100, 200, 300, 420, ...]. Kademe i, [T[i], T[i+1]) aralığındadır. */
export const RANKED_TIER_START = Object.freeze((() => {
  const out = [0];
  for (const lg of RANKED.leagues) for (let t = 0; t < RANKED.tiersPerLeague; t++) out.push(out[out.length - 1] + lg.tierLp);
  return out;
})());
/** Her ligin ilk kademesinin (III) başlangıç LP'si. */
export const RANKED_LEAGUE_START = Object.freeze(RANKED.leagues.map((_, i) => RANKED_TIER_START[i * RANKED.tiersPerLeague]));

/** Seviye = XP rütbe indeksi + 1 (1..16). */
export function getLevelFromXP(totalXP) {
  return getRankFromXP(totalXP).rankIndex + 1;
}

export function isRankedUnlocked(totalXP) {
  return getLevelFromXP(totalXP) >= RANKED.unlockLevel;
}

/**
 * Ranked kilidi (Revizyon 25): bir kez açıldıysa (hasUnlockedRanked) XP düşse bile ASLA kapanmaz.
 * Sunucu ve istemci aynı kuralı kullanır.
 * @param {{hasUnlockedRanked?: boolean, xp?: number}} acc
 */
export function rankedAccess(acc) {
  if (!acc) return false;
  return acc.hasUnlockedRanked === true || isRankedUnlocked(acc.xp || 0);
}

// Revizyon 24 öncesi eğri (x1.22 / 1.34): eski hesaplarda "Ranked'i açmış mıydı" göçü için Seviye 10 eşiği.
// Eski eğride Seviye 10 = 680 XP; bunu geçen eski hesap Ranked'i açmış sayılır (sadece göç için, tek sefer).
export const LEGACY_RANKED_UNLOCK_XP = 680;

/**
 * LP'den lig bilgisi. LP 0'dan aşağı inmez; Mareşal I'den sonra LP sınırsız artar.
 * Kademe uzunluğu liglere göre değişir (RANKED.leagues[i].tierLp).
 * @param {number} lp
 */
export function getRankedInfo(lp) {
  const pts = Math.max(0, Math.floor(Number.isFinite(lp) ? lp : 0));
  const maxIdx = RANKED.leagues.length * RANKED.tiersPerLeague - 1; // 26
  let idx = 0;
  while (idx < maxIdx && pts >= RANKED_TIER_START[idx + 1]) idx++;
  const leagueIndex = Math.floor(idx / RANKED.tiersPerLeague);
  const tierIdx = idx % RANKED.tiersPerLeague; // 0 = III
  const tier = RANKED.tiersPerLeague - tierIdx; // 3, 2, 1
  const league = RANKED.leagues[leagueIndex];
  const isTop = idx >= maxIdx;
  const lpIntoTier = pts - RANKED_TIER_START[idx];
  return {
    lp: pts,
    index: idx,
    leagueIndex,
    leagueName: league.name,
    icon: league.icon,
    color: league.color,
    tier,
    tierName: RANKED_TIER_NAMES[tierIdx],
    label: `${league.name} ${RANKED_TIER_NAMES[tierIdx]}`,
    lpIntoTier,
    lpForTier: league.tierLp,
    nextAt: isTop ? null : RANKED_TIER_START[idx + 1], // bir sonraki kademe için toplam LP eşiği
    progress: isTop ? 1 : lpIntoTier / league.tierLp,
    isTop,
    isMarshal: leagueIndex === RANKED_MAX_LEAGUE, // alevli çerçeve
  };
}

/**
 * Bir lig için LP tablosu (Ranked ekranı ve sunucu AYNI hesabı kullanır).
 * @returns {{win:number, top:number, mid:number, midLow:number, bottom:number, leave:number}}
 */
export function rankedLeagueRates(leagueIndex) {
  const i = Math.max(0, Math.min(RANKED_MAX_LEAGUE, Math.floor(Number.isFinite(leagueIndex) ? leagueIndex : 0)));
  const lg = RANKED.leagues[i];
  return {
    win: Math.round(RANKED.winLp * lg.gain),
    top: Math.round(RANKED.topLp * lg.gain),
    mid: 0,
    midLow: i >= RANKED.midLossFromLeague ? Math.round(RANKED.midLossLp * lg.loss) : 0,
    bottom: Math.round(RANKED.bottomLp * lg.loss),
    leave: Math.round(RANKED.leavePenaltyLp * lg.loss),
  };
}

/** Ayrılma cezası (LP), oyuncunun o anki LP'sindeki lige göre. */
export function rankedLeavePenalty(lp) {
  return rankedLeagueRates(getRankedInfo(lp).leagueIndex).leave;
}

/**
 * Sıralamaya (1..N) göre LP değişimi. `lp` = maça GİRERKEN sahip olunan LP (ligi belirler; verilmezse Er sayılır).
 */
export function rankedLpDelta(placement, total = LOBBY.maxPlayers, lp = 0) {
  if (!Number.isInteger(placement) || placement < 1) return 0;
  const r = rankedLeagueRates(getRankedInfo(lp).leagueIndex);
  if (placement === 1) return r.win;
  if (placement <= RANKED.topCount) return r.top;
  if (placement > total - RANKED.bottomCount) return r.bottom;
  if (placement > total - RANKED.bottomCount - RANKED.midLossCount) return r.midLow;
  return r.mid;
}

// ---------------------------------------------------------------------
// 8) AĞ OLAYLARI (istemci <-> sunucu ortak sözleşme)
// ---------------------------------------------------------------------
export const NET_EVENTS = Object.freeze({
  // İstemci -> Sunucu
  LOBBY_JOIN: 'lobby:join',         // { name, mode: 'casual'|'ranked'|'custom', partyId? }
  LOBBY_LEAVE: 'lobby:leave',
  PARTY_ACT: 'party:act',           // { action:'sync'|'create'|'invite'|'respond'|'join_code'|'leave'|'kick'|'leader'|'mode'|'custom'|'ready'|'start', ... } -> { ok, reason?, party, invites }

  // Sunucu -> İstemci
  LOBBY_JOINED: 'lobby:joined',
  LOBBY_UPDATE: 'lobby:update',
  LOBBY_TICK: 'lobby:tick',
  LOBBY_ERROR: 'lobby:error',
  PARTY_STATE: 'party:state',       // { party|null, invites[] } (lobi durumu değişince)
  PARTY_GO: 'party:go',             // { partyId, mode } (lider başlattı: lobiye gir)
  MATCH_START: 'match:start',
  MATCH_SUDDEN_DEATH: 'match:suddenDeath',
  MATCH_END: 'match:end',

  // --- Faz 3: İstemci -> Sunucu eylemleri ---
  ACTION_ATTACK: 'action:attack',      // { target, percent }
  ACTION_NAVAL: 'action:naval',        // { portTile, destTile, percent }
  ACTION_WARSHIP: 'action:warship',    // { portTile } | { stationTile }  (savaş gemisi / gümrük; Revizyon 35, İNŞA menüsü yer seçimi Revizyon 41)
  ACTION_BUILD: 'action:build',        // { tile, building }
  ACTION_DEMOLISH: 'action:demolish',  // { tile }  (kendi yığınından BİR bina yık; iade yok)
  ACTION_CANCEL_BUILD: 'action:cancelBuild', // { id }  (inşayı iptal et; altının %50'si iade, Revizyon 29)
  ACTION_EMOTE: 'action:emote',        // { id }  (Askeri İşaret; sunucuda 8 sn bekleme)
  VIEW_REPORT: 'view:report',          // { x0, y0, x1, y1 }  (kameranın gördüğü karo kutusu; işaret süzgeci için)
  ACTION_ALLIANCE: 'action:alliance',  // { op: 'propose'|'accept'|'reject'|'break', other }
  ACTION_RETREAT: 'action:retreat',    // { attackId }
  ACTION_BOMB: 'action:bomb',          // { bomb:'NAPALM'|..., tile, payWith:'gold'|'tokens' }
  SESSION_RESUME: 'session:resume',    // { roomId, resumeToken }  (resumeToken = sessionId)
  NET_PING: 'net:ping',                // {} (ack -> { ok, t })  canlılık sorgusu: ön plana dönünce zombi soket tespiti (Revizyon 40)

  // --- Faz 6: Sunucu hesabı / cüzdan ---
  ACCOUNT_HELLO: 'account:hello',        // { accountId?, secret? }  -> account:state
  ACCOUNT_CLAIM: 'account:claim',        // { kind:'iap'|'ad_reward'|'auth_bonus', ... } (ack)
  ACCOUNT_BUY_FLAG: 'account:buyFlag',   // { flagId } (ack)
  ACCOUNT_EQUIP_FLAG: 'account:equipFlag', // { flagId|null } (ack)
  ACCOUNT_BUY_COSMETIC: 'account:buyCosmetic',     // { id } (ack)
  ACCOUNT_EQUIP_COSMETIC: 'account:equipCosmetic', // { type, id|null } (ack)
  ACCOUNT_BUY_COSMETIC_SET: 'account:buyCosmeticSet', // { setId } (ack)
  ACCOUNT_BUY_EMOTE: 'account:buyEmote', // { id } (ack)  İşaretler sekmesi
  ACCOUNT_RENAME: 'account:rename',      // { name } (ack)  Komutan adı: ilk değişiklik ücretsiz, sonrası Jeton (sunucu doğrular)
  ACCOUNT_BUY_SEASON_PASS: 'account:buySeasonPass', // {level?:'elit'|'command'} (ack)  Sezon Bileti (Elit / Komuta); fiyatı SUNUCU belirler, iade yok
  ACCOUNT_BUY_ARCHIVE: 'account:buyArchive',         // {id} (ack)  Arşiv ürünü (biten sezonun münhasır ürünü; Jeton); fiyatı SUNUCU belirler, iade yok
  ACCOUNT_BUY_TIER_SKIP: 'account:buyTierSkip',     // {count} (ack)  Kademe Atlatma (Jeton -> Sezon XP); fiyatı SUNUCU belirler, iade yok
  ACCOUNT_LINK: 'account:link',          // { provider:'google'|'apple', subject, label? } (ack) -> { ok, mode, accountId, secret?, wallet }
  ACCOUNT_RECOVERY_CREATE: 'account:recoveryCreate', // {} (ack) -> { ok, code:'ABCDE-FGHJK', wallet }  Kurtarma Kodu üretir (eskisi geçersiz olur; kod yalnızca bu yanıtta gelir)
  ACCOUNT_RECOVER: 'account:recover',    // { code } (ack) -> { ok, accountId, secret, wallet }  kodla hesaba girer (yeni cihaz anahtarı; sağlayıcıdan bağımsız)
  ACCOUNT_LOGOUT: 'account:logout',      // {} (ack)  soketin hesap bağını çözer; hesap SİLİNMEZ
  ACCOUNT_DELETE: 'account:delete',      // { accountId?, secret } (ack)  hesabı KALICI siler (accounts.json + .bak)
  ACCOUNT_STATE: 'account:state',        // { ok, accountId?, secret?, wallet }
  SOCIAL_FRIENDS: 'social:friends',        // () -> { ok, friends, incoming, outgoing, max }
  SOCIAL_FRIEND_ACT: 'social:friend_act',  // { action:'request'|'accept'|'decline'|'cancel'|'remove', key:pid|ad }
  SOCIAL_CLAN_MINE: 'social:clan_mine',    // () -> { ok, clan|null, role, members, requests }
  SOCIAL_CLAN_SEARCH: 'social:clan_search',// { q, minMembers, country } -> { ok, clans }
  SOCIAL_CLAN_CREATE: 'social:clan_create',// { name, tag, emblem, desc, type } -> { ok, clan } (100 Jeton)
  SOCIAL_CLAN_JOIN: 'social:clan_join',    // { id }
  SOCIAL_CLAN_ACT: 'social:clan_act',      // { action:'leave'|'accept'|'decline'|'promote'|'demote'|'kick', key }
  SOCIAL_CLAN_WEEK: 'social:clan_week',    // () -> { ok, level, kp, week, league, missions, chests, claimable }  (Revizyon 95)
  SOCIAL_CLAN_CLAIM: 'social:clan_claim',  // () -> { ok, jeton, cosmetics, tiers }  haftalık sandıkları al
  SOCIAL_CLAN_RANK: 'social:clan_rank',    // { scope:'week'|'prev', league:-1..3 } -> { ok, rows, mine, total }
  SOCIAL_CHAT_LIST: 'social:chat_list',    // { since } -> { ok, messages:[{id,t,pid,name,text,quick?}], role }
  SOCIAL_CHAT_SEND: 'social:chat_send',    // { text } | { quick:id } -> { ok, message }
  SOCIAL_BLOCK: 'social:block',            // { action:'block'|'unblock'|'mute'|'unmute', key:pid }
  SOCIAL_BLOCKED: 'social:blocked',        // () -> { ok, blocked:[{pid,name,rankIndex}] }
  SOCIAL_REPORT: 'social:report',          // { key:pid, reason:'cheat'|'abuse'|'name'|'other', note, block? } -> { ok }
  SOCIAL_INVITE: 'social:invite',          // () -> { ok, code, ... }
  SOCIAL_INVITE_REDEEM: 'social:invite_redeem', // { code }
  PLAYER_VIEW: 'player:view',            // { pid } (ack) -> { ok, card } (başka oyuncunun herkese açık profili)
  LEADERBOARD_GET: 'leaderboard:get',    // { category:'lp'|'xp' } (ack) -> { ok, entries, me, total, builtAt }

  // --- Faz 3: Sunucu -> İstemci dünya senkronu ---
  ACTION_RESULT: 'action:result',      // { action, ok, reason? }
  WORLD_SNAPSHOT: 'world:snapshot',    // tam durum (maç başı / yeniden bağlanma)
  WORLD_DELTA: 'world:delta',          // değişen karolar ve binalar
  WORLD_STATS: 'world:stats',          // asker / altın / sunucu zamanı
  COMBAT_EVENTS: 'combat:events',      // Combat.drainEvents() çıktısı
  EMOTE_SHOW: 'emote:show',            // { from, id }  yalnızca sınır komşularına / sahibi kamerada görenlere
  TUTORIAL_PROGRESS: 'tutorial:progress', // { done:{expand,factory,city,attack} }  eğitim adımı sunucuda doğrulandı
  TUTORIAL_COMPLETE: 'tutorial:complete', // { wallet, reward }  11 adım bitti (R89); bayrak kapandı, tek seferlik ödül
  TUTORIAL_SKIP: 'tutorial:skip',         // (ack) Revizyon 48: eğitim atlanamaz; sunucu her zaman { ok:false, reason:'not_allowed' } döner (yalnızca eski istemciler için kayıtlı)
  SESSION_RESUMED: 'session:resumed',
  SESSION_REJECTED: 'session:rejected',
});

// ---------------------------------------------------------------------
// 9) SUNUCU AYARLARI
// ---------------------------------------------------------------------
export const SERVER_CONFIG = Object.freeze({
  defaultPort: 3000,
  reconnectGraceMs: 30000, // bağlantı kopan oyuncuyu AI devralmadan önce bekleme süresi
});
