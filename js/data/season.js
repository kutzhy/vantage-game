// =====================================================================
// VANTAGE: World PvP - js/data/season.js
// SEZON SİSTEMİ VERİSİ (Revizyon 25, 4. Aşama; Revizyon 32: ÜCRETLİ HAT; Revizyon 35: ÇEYREK SEZON + ELİT / KOMUTA
// + KADEME ATLATMA). Sunucu + istemci ortak.
//
//   TAKVİM   : Bir sezon ÜÇ AY (bir çeyrek) sürer; yılda 4 sezon. Sezonlar Türkiye saatiyle (UTC+3) 1 Ocak / 1 Nisan /
//              1 Temmuz / 1 Ekim 00:00'da başlar. SEZON 1 = 2027 Ocak-Mart (SEASON_RULES.epochYear). Sezon numarası
//              takvimden TÜRETİLİR (saklanmaz). Başlangıçtan ÖNCE (ön sezon): ekran açılır, hat önizlenir, geri sayım
//              gösterilir; Sezon XP'si VERİLMEZ (bilet alınabilir, ilk gün hazır beklersin).
//   SEZON XP : Normal XP'den BAĞIMSIZDIR (rütbe / Ranked kilidi / reklam x2 etkilenmez).
//              Kaynaklar: sayılan maç (katılım + zafer + toprak yüzdesi), tamamlanıp toplanan günlük görev.
//              Maç kaynaklı Sezon XP'si günlük sınırlıdır (dailyMatchXpCap); görev XP'si sınırsızdır
//              (zaten günde 3 görevle sınırlı). Jeton ile KADEME ATLATMA (SEASON_PREMIUM.tierSkipPrice) bu sınıra girmez.
//   ÜCRETSİZ HAT: 60 kademe. Kademe XP'si sabittir (tierXp): tam hat = 30.000 Sezon XP. Toplanan kozmetik KALICIDIR.
//              Sezon biterken toplanmamış, hak edilmiş kademeler OTOMATİK toplanır (kayıp yok).
//   ELİT BİLETİ (ücretli hat): ikinci sıra, aynı 60 kademe. JETON ile alınır, sezon başına BİR KEZ, İADE YOKTUR.
//              Yalnızca kozmetik + bayrak verir (HİÇ Jeton yok). Her kazanılan Sezon XP'sine +%xpBonusPct eklenir.
//   KOMUTA BİLETİ: Elit'in HER ŞEYİ + üçüncü sıra (her 5. kademede nadir / destansı / efsanevi / söylencesel ürün) +
//              daha yüksek XP bonusu (commandXpBonusPct). Elit sahibi farkı ödeyerek yükseltir (iade yok).
//   Biletler yeni sezona taşınmaz; her sezonun bileti ayrıdır. Bilet sonradan alınırsa o ana kadar ulaşılan
//   kademeler toplanabilir olur (geriye dönük kayıp yok).
//
// ÖDÜL TÜRLERİ: token {amount} · flag {id} · cosmetic {id} (sezona özel; kazanma koşulu katalogda) ·
//   grant {id} (mağaza kataloğundan HEDİYE ürün; hesaba kalıcı eklenir, zaten sahipse etkisizdir).
//
// YENİ SEZON EKLEMEK: SEASON_DEFS dizisine bir giriş (free + premium hat) + sezona özel kozmetikleri
// cosmetics.js / flags.js'e 'season' kazanma koşuluyla ekleyin. Elle hazırlanmamış sezonlar (listede olmayanlar)
// OTOMATİK üretilir (placeholder: true): ücretsiz hat Jeton + hediye ürünler, Elit hattı 60 hediye ürün, Komuta hattı 12 ürün;
// ürünler mağaza kataloğundan (cosmetics.js'in kaydettiği havuz, registerSeasonPool) sezon numarasına göre sabit
// (deterministik) seçilir. Havuz kayıtlı değilse yalnızca Jeton hattı kalır ve bilet satılmaz; oyun çökmez.
// Tüm sayılar yalnızca bu dosyadadır ve GERÇEK OYUNCU VERİSİYLE AYARLANMALIDIR.
//
// SEZON XP DENGESİ (tahmin; gerçek oyuncu verisiyle doğrulanmadı): tam ücretsiz hat 30.000 XP, sezon ~90 gün.
//   Rahat oyuncu  (günde 2 maç + 2 görev ~160 XP)  : ~14.400 XP -> ~28. kademe (Elit ile ~34)
//   Düzenli oyuncu (günde 3 maç + 3 görev ~290 XP) : ~26.100 XP -> ~52. kademe (Elit ile hattı bitirir)
//   Yoğun oyuncu  (günlük sınıra dayanır ~740 XP)  : ~41 günde bitirir
//   Kalan kademeler Kademe Atlatma ile (Jeton) tamamlanabilir.
// =====================================================================
import { dayKey, DAY_RESET } from '../config.js';
import { T, G, FREE_TRACK_1, PREMIUM_TRACK_1 } from './season1.js';

export const SEASON_RULES = Object.freeze({
  epochYear: 2027,         // Sezon 1'in yılı (Türkiye saati). Sezon 1 = 1 Ocak 2027 00:00 (Ocak-Mart). Test / hazırlık için configureSeasonEpoch().
  monthsPerSeason: 3,      // bir sezon = bir çeyrek (yılda 4 sezon)
  tierCount: 60,           // kademe sayısı (her iki hatta aynı)
  tierXp: 500,             // her kademe için gereken Sezon XP'si (sabit): tam hat = 30.000 Sezon XP (3 aylık sezon)
  match: Object.freeze({
    participate: 30,       // sayılan her maç
    win: 120,              // maçı kazanmak (1. olmak)
    perTerritoryPercent: 2, // fethedilen her %1 toprak (maç sonu yüzdesi)
    territoryCap: 60,      // toprak payı en çok 60 Sezon XP (= %30 toprak)
  }),
  quest: Object.freeze({ easy: 20, medium: 40, hard: 80 }), // günlük görev ödülü TOPLANINCA (görev kademesine göre)
  dailyMatchXpCap: 600,    // bir günde maçlardan en çok bu kadar Sezon XP (görev XP'si ve bilet bonusu bu sınıra girmez)
  maxXp: 10_000_000,       // güvenlik tavanı
});

/**
 * Ücretli hatlar ve Kademe Atlatma.
 *   ticketPrice        : ELİT bileti, Jeton (sezonda bir kez, iade yok). 700 Jeton paketinden (bilet + 100) alınır.
 *   commandPrice       : KOMUTA bileti, Jeton. Elit sahibi FARKI öder (commandPrice - ticketPrice). 1.500 Jeton paketinden alınır.
 *   xpBonusPct         : Elit sahibine her kazanılan Sezon XP'sinin üstüne eklenen yüzde (maç + görev).
 *   commandXpBonusPct  : Komuta sahibine eklenen yüzde. Bonus günlük maç sınırına SAYILMAZ (sınır ham XP üzerindendir).
 *   tierSkipPrice      : Kademe Atlatma: her kademe için Jeton (bir kademe = tierXp Sezon XP'si; bonus almaz, günlük sınıra girmez).
 *   tierSkipMax        : tek istekte en çok atlatılabilecek kademe.
 *   enabled            : false yapılırsa bilet satılmaz, ücretli hatlar gizlenir.
 */
export const SEASON_PREMIUM = Object.freeze({
  enabled: true, ticketPrice: 600, commandPrice: 1400, xpBonusPct: 20, commandXpBonusPct: 35, tierSkipPrice: 50, tierSkipMax: 10,
});

/** Bilet seviyeleri (düşükten yükseğe). */
export const PASS_LEVELS = Object.freeze(['none', 'elit', 'command']);

/** Geçerli seviye adı (bilinmeyen -> 'none'). */
export function normalizePass(p) { return PASS_LEVELS.includes(p) ? p : 'none'; }

/** Seviye sırası: none 0, elit 1, command 2. */
export function passRank(p) { return PASS_LEVELS.indexOf(normalizePass(p)); }

/** Seviyenin XP bonusu (yüzde). */
export function passXpBonusPct(p) {
  const r = passRank(p);
  return r >= 2 ? SEASON_PREMIUM.commandXpBonusPct : r === 1 ? SEASON_PREMIUM.xpBonusPct : 0;
}

/**
 * `current` seviyesinden `target` seviyesine geçmenin Jeton bedeli (sunucu ve istemci aynı hesabı yapar).
 * Daha yüksek / aynı seviye zaten varsa null (alınamaz).
 */
export function passUpgradePrice(current, target) {
  const cur = passRank(current);
  const tgt = passRank(target);
  if (tgt < 1 || tgt <= cur) return null;
  const full = tgt === 2 ? SEASON_PREMIUM.commandPrice : SEASON_PREMIUM.ticketPrice;
  const paid = cur === 2 ? SEASON_PREMIUM.commandPrice : cur === 1 ? SEASON_PREMIUM.ticketPrice : 0;
  return Math.max(0, full - paid);
}

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------
// TAKVİM (hepsi Türkiye saatine göre; gün anahtarı = js/config.js dayKey)
// Bir sezon = üç ay (çeyrek). Sezon 1 = epochYear Ocak-Mart (test / hazırlık için başka çeyrek ayarlanabilir); sezon n'in ilk ayı = ((n-1 + epochQuarter-1) % 4) * 3.
// ---------------------------------------------------------------------
let epochYear = SEASON_RULES.epochYear;
let epochQuarter = 1; // Sezon 1'in çeyreği (1-4; üretimde hep 1 = Ocak)
const MPS = SEASON_RULES.monthsPerSeason;
const PER_YEAR = 12 / MPS;

/**
 * Sezon 1'in yılını (ve istenirse çeyreğini) değiştirir (YALNIZCA sunucu açılışında env ile veya testlerde; istemci hiçbir
 * şeyi kendi hesaplamaz, sunucunun seasonView'ındaki startsAt / endsAt / started alanlarını kullanır).
 * `quarter` verilmezse 1 (Ocak) olur. Geçersiz yıl ya da çeyrekte HİÇBİR ŞEY değişmez.
 * @returns {number} geçerli epochYear
 */
export function configureSeasonEpoch(year, quarter = 1) {
  const y = Number(year);
  const q = Number(quarter);
  if (Number.isInteger(y) && y >= 2000 && y <= 2200 && Number.isInteger(q) && q >= 1 && q <= PER_YEAR) {
    epochYear = y;
    epochQuarter = q;
  }
  return epochYear;
}

/** Şu an geçerli Sezon 1 yılı. */
export function getSeasonEpochYear() { return epochYear; }

/** Şu an geçerli Sezon 1 çeyreği (1-4). */
export function getSeasonEpochQuarter() { return epochQuarter; }

/** Gün anahtarından ('YYYY-MM-DD') sezon numarası. Başlangıçtan öncesi (ön sezon) Sezon 1 sayılır. */
export function seasonNumberForDay(day) {
  const m = /^(\d{4})-(\d{2})-/.exec(String(day));
  if (!m) return 1;
  const q = Math.floor((Math.min(12, Math.max(1, Number(m[2]))) - 1) / MPS);
  return Math.max(1, (Number(m[1]) - epochYear) * PER_YEAR + q - (epochQuarter - 1) + 1);
}

function startParts(n) {
  const i = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1)) - 1 + (epochQuarter - 1);
  return { y: epochYear + Math.floor(i / PER_YEAR), mo: (i % PER_YEAR) * MPS }; // mo: 0 tabanlı ay
}

/** Sezonun başladığı takvim yılı. */
export function seasonYear(n) { return startParts(n).y; }

/** Sezonun yıl içindeki sırası (1-4). */
export function seasonQuarter(n) { return startParts(n).mo / MPS + 1; }

/** Sezonun ilk günü: 'YYYY-MM-01' (Ocak / Nisan / Temmuz / Ekim). */
export function seasonStartDay(n) {
  const { y, mo } = startParts(n);
  return `${y}-${String(mo + 1).padStart(2, '0')}-01`;
}

/** Sezonun gün sayısı (90-92). */
export function seasonLengthDays(n) {
  const { y, mo } = startParts(n);
  return Math.round((Date.UTC(y, mo + MPS, 1) - Date.UTC(y, mo, 1)) / DAY_MS);
}

/** Sezonun başladığı an (ms, UTC): ayın 1'i Türkiye saatiyle 00:00. */
export function seasonStartsAtMs(n) {
  const { y, mo } = startParts(n);
  return Date.UTC(y, mo, 1) - DAY_RESET.utcOffsetMinutes * 60000;
}

/** Sezonun bittiği an (ms, UTC): sonraki sezonun başladığı an. */
export function seasonEndsAtMs(n) {
  const { y, mo } = startParts(n);
  return Date.UTC(y, mo + MPS, 1) - DAY_RESET.utcOffsetMinutes * 60000;
}

/** Sezon n, `ms` anında başlamış mı? (Ön sezonda false.) */
export function seasonStarted(n, ms = Date.now()) { return ms >= seasonStartsAtMs(n); }

/** Sezon n, gün anahtarı `day` ('YYYY-MM-DD') itibarıyla başlamış mı? (Sunucu hesabı gün anahtarıyla çalışır.) */
export function seasonStartedOnDay(n, day) { return String(day) >= seasonStartDay(n); }

/** Şu anki sezonun başlangıcına kalan ms (başlamışsa 0). */
export function msUntilSeasonStart(ms = Date.now()) {
  return Math.max(0, seasonStartsAtMs(seasonNumberForDay(dayKey(ms))) - ms);
}

/** Şu anki sezonun bitimine kalan ms. */
export function msUntilSeasonEnd(ms = Date.now()) {
  return Math.max(0, seasonEndsAtMs(seasonNumberForDay(dayKey(ms))) - ms);
}

/** Sezonun bitimine kalan gün (bugün dahil; son gün = 1). */
export function seasonDaysLeft(ms = Date.now()) {
  return Math.max(1, Math.ceil(msUntilSeasonEnd(ms) / DAY_MS));
}

/** Sezonun başlangıcına kalan gün (bugün dahil; başlamışsa 0). */
export function seasonDaysToStart(ms = Date.now()) {
  const left = msUntilSeasonStart(ms);
  return left > 0 ? Math.max(1, Math.ceil(left / DAY_MS)) : 0;
}

// ---------------------------------------------------------------------
// ÖDÜL HATTI VERİSİ (Sezon 1 hatları js/data/season1.js'tedir)
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// ÜRETİLEN HATLAR (elle hazırlanmamış sezonlar + Komuta hattı)
// Havuz: mağaza kataloğundaki satın alınabilir ürünler (cosmetics.js kaydeder). Seçim deterministiktir:
// aynı havuz + aynı sezon numarası = aynı hat (sunucu ve istemci birebir aynı hattı görür).
// ---------------------------------------------------------------------
/** @type {null | Record<string, string[]>} */
let POOL = null;
const DEF_CACHE = new Map();

/** Havuzu kaydeder: { basic:[id], common:[id], rare:[id], epic:[id], legendary:[id], mythic:[id] }. Önbelleği temizler. */
export function registerSeasonPool(pool) {
  POOL = pool && typeof pool === 'object' ? pool : null;
  DEF_CACHE.clear();
}

/** Havuz kayıtlı mı? (Testler için.) */
export function hasSeasonPool() { return !!POOL; }

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RARITY_SEED = Object.freeze({ basic: 1, common: 2, rare: 3, epic: 4, legendary: 5, mythic: 6 });

/** Sezon için bir nadirlik havuzunun sezona özel (deterministik) karışık sırası. */
function shuffledPool(n, rarity) {
  const src = POOL && Array.isArray(POOL[rarity]) ? [...POOL[rarity]].sort() : [];
  const r = rng(n * 7919 + (RARITY_SEED[rarity] || 9) * 104729);
  for (let i = src.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [src[i], src[j]] = [src[j], src[i]];
  }
  return src;
}

/**
 * Sezon n için üretilmiş hatlar. `used`: aynı sezonda iki kez aynı ürün seçilmesin.
 * Elit (premium): 60 kademe; 30 ve 60 efsanevi, 10'un katları destansı, 5'in tek katları nadir, kalanlar 3'te 1 nadir / yaygın.
 * Komuta (command): 5'in katları (12 ödül): nadir / destansı / efsanevi, 60. kademe söylencesel.
 * Ücretsiz (free): Jeton hattı (her 10. kademe 2, diğerleri 1); 5'in tek katlarında temel / yaygın hediye, 30 ve 60'ta nadir hediye.
 */
function generateTracks(n) {
  const free = [];
  const premium = [];
  const command = [];
  const used = new Set();
  const lists = {};
  const next = (rarity, fall) => {
    const order = [rarity, ...(fall || [])];
    for (const r of order) {
      if (!lists[r]) lists[r] = shuffledPool(n, r);
      const list = lists[r];
      while (list.length) {
        const id = list.pop();
        if (!used.has(id)) { used.add(id); return id; }
      }
    }
    return null;
  };
  const COMMAND_PLAN = Object.freeze({
    5: 'rare', 10: 'epic', 15: 'rare', 20: 'legendary', 25: 'epic', 30: 'epic',
    35: 'rare', 40: 'legendary', 45: 'epic', 50: 'legendary', 55: 'epic', 60: 'mythic',
  });
  for (let t = 1; t <= SEASON_RULES.tierCount; t++) {
    let fr = T(t, t % 10 === 0 ? 2 : 1);
    if (POOL) {
      if (t === 30 || t === 60) { const id = next('rare', ['common']); if (id) fr = G(t, id); }
      else if (t % 5 === 0 && t % 10 !== 0) { const id = next(t % 3 === 0 ? 'common' : 'basic', ['common']); if (id) fr = G(t, id); }
    }
    free.push(fr);
  }
  if (POOL) {
    for (let t = 1; t <= SEASON_RULES.tierCount; t++) {
      let rarity;
      if (t % 30 === 0) rarity = 'legendary';
      else if (t % 10 === 0) rarity = 'epic';
      else if (t % 5 === 0) rarity = 'rare';
      else rarity = t % 3 === 0 ? 'rare' : 'common';
      const id = next(rarity, rarity === 'legendary' ? ['epic'] : rarity === 'epic' ? ['rare'] : ['common', 'basic']);
      if (id) premium.push(G(t, id));
    }
    for (const [tier, rarity] of Object.entries(COMMAND_PLAN)) {
      const id = next(rarity, rarity === 'mythic' ? ['legendary'] : rarity === 'legendary' ? ['epic'] : ['rare']);
      if (id) command.push(G(Number(tier), id));
    }
  }
  return { free: Object.freeze(free), premium: Object.freeze(premium), command: Object.freeze(command) };
}

/**
 * Sezon tanımları. Dizi sırası = sezon numarası (Sezon 1 = dizinin ilk elemanı). Elle hazırlanmış sezonlar.
 * track: ücretsiz hat · premium: Elit hattı (kademe -> ödül; Jeton İÇERMEZ). Komuta hattı (command) üretilir.
 */
export const SEASON_DEFS = Object.freeze([
  Object.freeze({ n: 1, name: 'Büyük Fetih', color: 0xc28b35, track: FREE_TRACK_1, premium: PREMIUM_TRACK_1, placeholder: false }),
]);

/** Sonraki sezonların adları (elle içerik hazır olana kadar hatlar havuzdan üretilir). */
const UPCOMING_NAMES = Object.freeze([
  'Demir Çağ', 'Kızıl Ufuk', 'Fırtına Hattı', 'Altın Çağ', 'Gölge Ordusu', 'Çelik Fırtına',
  'Son Sınır', 'Kuzey Seferi', 'Çöl Harekâtı', 'Okyanus Hâkimi', 'Cihan Harbi',
]);

const FALLBACK_COLORS = Object.freeze([0x5aa9e6, 0xc28b35, 0x8576a0, 0x5f9aa0, 0xa8707f, 0x8a9a45]);

/**
 * Sezon tanımı. Tanımsız sezon için ad + üretilmiş hat döner (placeholder: true). Hiç atmaz.
 * Her tanım { n, name, color, track, premium (Elit), command (Komuta), placeholder } taşır.
 */
export function getSeasonDef(n) {
  const num = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const hit = DEF_CACHE.get(num);
  if (hit) return hit;
  const base = SEASON_DEFS.find((d) => d.n === num);
  const gen = generateTracks(num);
  let def;
  if (base) {
    def = Object.freeze({ ...base, command: gen.command });
  } else {
    const name = UPCOMING_NAMES[(num - 2) % UPCOMING_NAMES.length] || `Sezon ${num}`;
    def = Object.freeze({
      n: num, name, color: FALLBACK_COLORS[(num - 2) % FALLBACK_COLORS.length],
      track: gen.free, premium: gen.premium, command: gen.command, placeholder: true,
    });
  }
  DEF_CACHE.set(num, def);
  return def;
}

/** "SEZON 1: BÜYÜK FETİH" */
export function seasonTitle(n) {
  const d = getSeasonDef(n);
  return `Sezon ${d.n}: ${d.name}`;
}

/** Hat adı -> tanımdaki dizi ('free' | 'premium' (Elit) | 'command'). */
function trackList(def, track) {
  return track === 'premium' ? def.premium : track === 'command' ? def.command : def.track;
}

/** Sezonun ödül hattında kademenin ödülü (yoksa null). track: 'free' | 'premium' (Elit) | 'command' (Komuta). */
export function rewardAt(n, tier, track = 'free') {
  return trackList(getSeasonDef(n), track).find((r) => r.tier === tier) || null;
}

/** Sezonun ücretsiz hattındaki toplam Jeton. */
export function trackTokenTotal(n) {
  return getSeasonDef(n).track.reduce((a, r) => a + (r.kind === 'token' ? r.amount : 0), 0);
}

/** Sezonun ücretli hattındaki ödül sayısı (0 = bu sezonda bilet satılmaz). */
export function premiumRewardCount(n) { return getSeasonDef(n).premium.length; }

/** Sezonda bilet satılabilir mi? (Ücretli hat açık ve bu sezon için ödüller tanımlı.) */
export function premiumAvailable(n) { return SEASON_PREMIUM.enabled && premiumRewardCount(n) > 0; }

/** Sezonda Komuta hattı sunuluyor mu? */
export function commandAvailable(n) { return SEASON_PREMIUM.enabled && getSeasonDef(n).command.length > 0; }

/** Bir hattın özeti: { tokens, flags, cosmetics } sayıları (hediye ürünler cosmetics'e sayılır). */
export function trackSummary(n, track = 'free') {
  const list = trackList(getSeasonDef(n), track);
  const out = { tokens: 0, flags: 0, cosmetics: 0, tiers: list.length };
  for (const r of list) {
    if (r.kind === 'token') out.tokens += r.amount;
    else if (r.kind === 'flag') out.flags++;
    else out.cosmetics++;
  }
  return out;
}

// ---------------------------------------------------------------------
// SEZON XP HESABI (sunucu ve istemci aynı fonksiyonu kullanır)
// ---------------------------------------------------------------------
/** Bir maçtan kazanılan Sezon XP'si (günlük sınır ÖNCESİ). Yalnızca "sayılan" maçlar için çağrılır. */
export function matchSeasonXp({ won = false, percent = 0 } = {}) {
  const m = SEASON_RULES.match;
  const pct = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const territory = Math.min(m.territoryCap, Math.floor(pct * m.perTerritoryPercent));
  return m.participate + territory + (won ? m.win : 0);
}

/** Toplanan günlük görevin Sezon XP'si (görev kademesi: 'easy' | 'medium' | 'hard'). */
export function questSeasonXp(tierId) {
  const v = SEASON_RULES.quest[tierId];
  return Number.isFinite(v) ? v : 0;
}

/** Bilet sahibinin kazandığı ham XP'nin üstüne eklenen bonus (aşağı yuvarlanır; ham 0 ise 0). pass: 'elit' (varsayılan) | 'command'. */
export function premiumBonusXp(baseXp, pass = 'elit') {
  const v = Number.isFinite(baseXp) ? Math.max(0, Math.floor(baseXp)) : 0;
  return Math.floor((v * passXpBonusPct(pass)) / 100);
}

/** Sezon XP'sinden ulaşılan kademe (0..tierCount). */
export function tierForXp(xp) {
  const v = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  return Math.min(SEASON_RULES.tierCount, Math.floor(v / SEASON_RULES.tierXp));
}

/**
 * İlerleme çubuğu bilgisi.
 * @returns {{tier:number, into:number, need:number, ratio:number, maxed:boolean, total:number}}
 */
export function seasonProgress(xp) {
  const need = SEASON_RULES.tierXp;
  const v = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const tier = tierForXp(v);
  const maxed = tier >= SEASON_RULES.tierCount;
  const into = maxed ? need : v - tier * need;
  return { tier, into, need, ratio: maxed ? 1 : into / need, maxed, total: v };
}

/** Hak edilmiş ama toplanmamış kademeler (artan sırada). */
export function claimableTiers(xp, claimed) {
  const have = new Set(Array.isArray(claimed) ? claimed : []);
  const out = [];
  for (let t = 1; t <= tierForXp(xp); t++) if (!have.has(t)) out.push(t);
  return out;
}

/** Hesaptaki kalıcı toplama kaydı anahtarı: "1:5" (sezon 1, kademe 5); Elit hattı "1:5:p"; Komuta hattı "1:5:c". */
export const claimKey = (n, tier, track = 'free') => (track === 'premium' ? `${n}:${tier}:p` : track === 'command' ? `${n}:${tier}:c` : `${n}:${tier}`);

/** Cüzdandaki sezon görünümünden bilet seviyesi (eski görünüm: premium true -> 'elit'). */
export function viewPass(view) {
  if (!view) return 'none';
  if (PASS_LEVELS.includes(view.pass)) return view.pass;
  return view.premium === true ? 'elit' : 'none';
}

/**
 * Cüzdandaki sezon görünümünden durum listesi (60 kademe, üç hat).
 * @param {{n:number, xp:number, claimed:number[], pass?:string, premium?:boolean, claimedPremium?:number[], claimedCommand?:number[]}} view  wallet.season
 * @returns {Array<{tier, reward, reached, claimed, claimable, current,
 *   pass:{reward, claimed, claimable, locked}|null, command:{reward, claimed, claimable, locked}|null}>}
 *   pass: Elit hattı kademesi (bu sezonda yoksa null). command: Komuta hattı kademesi (yalnızca ödülü olan kademelerde, aksi null).
 *   locked = bilet yok / yetersiz seviye.
 */
export function tierStates(view) {
  const v = view || { n: 1, xp: 0, claimed: [] };
  const reached = tierForXp(v.xp);
  const have = new Set(Array.isArray(v.claimed) ? v.claimed : []);
  const havePass = new Set(Array.isArray(v.claimedPremium) ? v.claimedPremium : []);
  const haveCmd = new Set(Array.isArray(v.claimedCommand) ? v.claimedCommand : []);
  const def = getSeasonDef(v.n);
  const rank = passRank(viewPass(v));
  const passOn = SEASON_PREMIUM.enabled && def.premium.length > 0;
  const cmdOn = SEASON_PREMIUM.enabled && def.command.length > 0;
  return def.track.map((reward) => {
    const pr = passOn ? def.premium.find((r) => r.tier === reward.tier) || null : null;
    const cr = cmdOn ? def.command.find((r) => r.tier === reward.tier) || null : null;
    return {
      tier: reward.tier,
      reward,
      reached: reward.tier <= reached,
      claimed: have.has(reward.tier),
      claimable: reward.tier <= reached && !have.has(reward.tier),
      current: reward.tier === reached + 1, // sıradaki hedef
      pass: pr ? {
        reward: pr,
        claimed: havePass.has(reward.tier),
        claimable: rank >= 1 && reward.tier <= reached && !havePass.has(reward.tier),
        locked: rank < 1,
      } : null,
      command: cr ? {
        reward: cr,
        claimed: haveCmd.has(reward.tier),
        claimable: rank >= 2 && reward.tier <= reached && !haveCmd.has(reward.tier),
        locked: rank < 2,
      } : null,
    };
  });
}

/** Toplanmayı bekleyen sezon ödülü sayısı (menü rozeti): ücretsiz hat + Elit (bilet varsa) + Komuta (Komuta varsa). */
export function seasonClaimableCount(view) {
  if (!view) return 0;
  const rank = passRank(viewPass(view));
  let n = claimableTiers(view.xp, view.claimed).length;
  if (rank >= 1 && premiumAvailable(view.n)) {
    n += rewardTiersClaimable(view.n, 'premium', view.xp, view.claimedPremium);
  }
  if (rank >= 2 && commandAvailable(view.n)) {
    n += rewardTiersClaimable(view.n, 'command', view.xp, view.claimedCommand);
  }
  return n;
}

/** Hattın ödülü OLAN, hak edilmiş ve toplanmamış kademe sayısı (Komuta hattı her kademede ödül taşımaz). */
function rewardTiersClaimable(n, track, xp, claimed) {
  const have = new Set(Array.isArray(claimed) ? claimed : []);
  const reached = tierForXp(xp);
  return trackList(getSeasonDef(n), track).filter((r) => r.tier <= reached && !have.has(r.tier)).length;
}

/** Hak edilmiş ama toplanmamış kademeler, YALNIZCA hattın ödülü olan kademeler (artan). */
export function claimableRewardTiers(n, track, xp, claimed) {
  const have = new Set(Array.isArray(claimed) ? claimed : []);
  const reached = tierForXp(xp);
  return trackList(getSeasonDef(n), track).filter((r) => r.tier <= reached && !have.has(r.tier)).map((r) => r.tier).sort((a, b) => a - b);
}
