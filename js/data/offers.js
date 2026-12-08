// =====================================================================
// VANTAGE: World PvP - js/data/offers.js
// Revizyon 35 / Aşama D3: GELİR ÜRÜNLERİ (paylaşılan, saf veri + hesap; istemci ve sunucu AYNI dosyayı kullanır).
//
//   1) BAŞLANGIÇ PAKETİ  : tek seferlik, $2.99. 450 Jeton + 3 Nadir ürün. Hesabın teklifi ilk görmesinden itibaren 7 gün sürer.
//   2) HAFTALIK TEKLİF   : her hafta (Pazartesi 00:00 Türkiye saati) yenilenir, $4.99. 400 Jeton + 1 Destansı + 1 Nadir ürün
//                          (sahip OLUNMAYANLARDAN, haftaya göre deterministik). Haftada bir kez alınır.
//   3) MAAŞ KARTI        : 30 günlük, $4.99. Satın alınca 150 Jeton, sonra her gün 20 Jeton (toplam 750). Günlükler BİRİKİR,
//                          kaçırılan gün kaybolmaz. Son 3 gününde yenilenebilir (+30 gün, süre uzar). Abonelik DEĞİLDİR (otomatik yenilenmez).
//   4) ARŞİV             : biten sezonların münhasır ürünleri Jetonla satın alınır (ücretli hat x2, ücretsiz hat x1; nadirlik basamağı).
//
// Ürünlerin ücreti ve içeriği YALNIZCA burada tanımlıdır; sunucu istemciden fiyat / içerik almaz. Gerçek ödeme (Google Play / App Store)
// bağlanınca bu kimlikler mağazada ürün olarak açılır (bkz. DEPLOYMENT).
// Tüm günler Türkiye takvimine göredir (js/config.js -> dayKey).
// =====================================================================
import { STORE_CONFIG, DAY_RESET } from '../config.js';
import { COSMETIC_CATALOG, getCosmetic, seasonPoolIds } from './cosmetics.js';
import { seasonNumberForDay } from './season.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const OFFERS = Object.freeze({
  enabled: true,
  starter: Object.freeze({
    id: 'starter_pack', priceUSD: 2.99, tokens: 450, windowDays: 7,
    gifts: Object.freeze(['f:gold', 't:ice', 'e:swords']), // Altın Kuşak (çerçeve), Buz İzi (iz), Kılıçlar (amblem): hepsi Nadir
  }),
  weekly: Object.freeze({ id: 'weekly_offer', priceUSD: 4.99, tokens: 400, epicCount: 1, rareCount: 1 }),
  salary: Object.freeze({ id: 'salary_card', priceUSD: 4.99, days: 30, instant: 150, daily: 20, renewWindowDays: 3 }),
  archive: Object.freeze({ paidMult: 2, freeMult: 1 }),
});

export const OFFER_PRODUCT_IDS = Object.freeze([OFFERS.starter.id, OFFERS.weekly.id, OFFERS.salary.id]);

export function isOfferProduct(id) { return OFFER_PRODUCT_IDS.includes(id); }

/** Ürün kimliğinden { id, priceUSD, title }. */
export function offerProduct(id) {
  if (id === OFFERS.starter.id) return { id, priceUSD: OFFERS.starter.priceUSD, title: 'Başlangıç Paketi' };
  if (id === OFFERS.weekly.id) return { id, priceUSD: OFFERS.weekly.priceUSD, title: 'Haftalık Teklif' };
  if (id === OFFERS.salary.id) return { id, priceUSD: OFFERS.salary.priceUSD, title: 'Maaş Kartı' };
  return null;
}

// ---------------------------------------------------------------------
// TAKVİM
// ---------------------------------------------------------------------
/** 'YYYY-MM-DD' -> 1970-01-01'den beri gün sayısı (geçersizse NaN). */
export function dayNumber(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
  if (!m) return NaN;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

/** Hafta numarası: Pazartesi başlar (1970-01-05 = hafta 0). */
export function weekIndex(key) {
  const d = dayNumber(key);
  return Number.isFinite(d) ? Math.floor((d - 4) / 7) : 0;
}

/** Haftanın bittiği an (ms, UTC): sonraki Pazartesi 00:00 Türkiye saati. */
export function weekEndsAtMs(week) {
  return (4 + 7 * (week + 1)) * DAY_MS - DAY_RESET.utcOffsetMinutes * 60000;
}

// ---------------------------------------------------------------------
// BAŞLANGIÇ
// ---------------------------------------------------------------------
/** Teklifin kalan günü (bugün dahil). 0 = süre bitti. `from`: teklifin ilk görüldüğü gün numarası. */
export function starterDaysLeft(from, today) {
  if (!Number.isFinite(from) || !Number.isFinite(today)) return 0;
  return Math.max(0, OFFERS.starter.windowDays - Math.max(0, today - from));
}

// ---------------------------------------------------------------------
// HAFTALIK
// ---------------------------------------------------------------------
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

function shuffled(list, seed) {
  const r = rng(seed);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Haftanın hediye ürünleri: Destansı + Nadir; haftaya göre deterministik sırada, SAHİP OLUNMAYAN ilk ürün.
 * @param {number} week
 * @param {Iterable<string>} owned  sahip olunan (satın alınan + kazanılan) ürün kimlikleri
 * @returns {{epic:string|null, rare:string|null, ids:string[]}}
 */
export function pickWeekly(week, owned) {
  const have = new Set(owned || []);
  const pool = seasonPoolIds();
  const take = (rarity, salt) => {
    const order = shuffled(pool[rarity] || [], (week + 1) * 7919 + salt);
    return order.find((id) => !have.has(id)) || null;
  };
  const epic = take('epic', 11);
  const rare = take('rare', 23);
  return { epic, rare, ids: [epic, rare].filter(Boolean) };
}

// ---------------------------------------------------------------------
// MAAŞ KARTI
// ---------------------------------------------------------------------
/**
 * Kartın durumu (saf). sal: { start: gün numarası, days, claimed } | null; today: gün numarası.
 * elapsed: başlangıçtan bugüne (bugün dahil) birikmiş gün (0..days); claimable: toplanabilir gün sayısı.
 * daysLeft: sürenin kalan günü (bugün dahil; başlamadıysa days). ended: süre bitti (birikenler hâlâ toplanır).
 */
export function salaryState(sal, today) {
  const S = OFFERS.salary;
  if (!sal || !Number.isFinite(sal.start) || !Number.isFinite(sal.days) || sal.days <= 0) {
    return { has: false, active: false, ended: false, elapsed: 0, claimed: 0, claimable: 0, days: 0, daysLeft: 0, canRenew: true, amount: 0, total: 0 };
  }
  const days = Math.floor(sal.days);
  const claimed = Math.min(days, Math.max(0, Math.floor(sal.claimed || 0)));
  const elapsed = Math.min(days, Math.max(0, today - sal.start + 1));
  const claimable = Math.max(0, elapsed - claimed);
  const daysLeft = Math.max(0, sal.start + days - today);
  const ended = today >= sal.start + days;
  const active = claimed < days; // bitmiş ama toplanmamış günler de "açık" sayılır
  const canRenew = !active || daysLeft <= S.renewWindowDays;
  return { has: true, active, ended, elapsed, claimed, claimable, days, daysLeft, canRenew, amount: claimable * S.daily, total: days * S.daily + S.instant };
}

// ---------------------------------------------------------------------
// ARŞİV
// ---------------------------------------------------------------------
/** Arşiv fiyatı (Jeton): nadirlik basamağı x çarpan (ücretli hat x2, ücretsiz hat x1). Fiyatı olmayan nadirlikte null. */
export function archivePrice(item) {
  if (!item || !item.earn || item.earn.kind !== 'season') return null;
  const base = STORE_CONFIG.cosmeticPrices[item.rarity];
  if (!Number.isFinite(base)) return null;
  const mult = item.earn.track === 'premium' || item.earn.track === 'command' ? OFFERS.archive.paidMult : OFFERS.archive.freeMult;
  return Math.round(base * mult);
}

/**
 * Arşivdeki ürünler: şu anki sezondan ÖNCEKİ sezonların münhasır ürünleri. Sıra: sezon, hat (ücretsiz, Elit, Komuta), kademe.
 * @param {number} currentSeason  şu anki sezon numarası
 * @returns {Array<{id:string, season:number, tier:number, track:'free'|'premium'|'command', price:number}>}
 */
export function archiveItems(currentSeason) {
  const out = [];
  const rank = { free: 0, premium: 1, command: 2 };
  for (const c of COSMETIC_CATALOG) {
    if (!c.earn || c.earn.kind !== 'season') continue;
    if (!(c.earn.season < currentSeason)) continue;
    const price = archivePrice(c);
    if (price === null) continue;
    out.push({ id: c.id, season: c.earn.season, tier: c.earn.tier, track: c.earn.track || 'free', price });
  }
  out.sort((a, b) => a.season - b.season || rank[a.track] - rank[b.track] || a.tier - b.tier || (a.id < b.id ? -1 : 1));
  return out;
}

/** Arşivdeki tek ürün (yoksa null). */
export function archiveEntry(currentSeason, id) {
  const c = getCosmetic(id);
  if (!c || !c.earn || c.earn.kind !== 'season' || !(c.earn.season < currentSeason)) return null;
  const price = archivePrice(c);
  if (price === null) return null;
  return { id: c.id, season: c.earn.season, tier: c.earn.tier, track: c.earn.track || 'free', price };
}

/** Gün anahtarından şu anki sezon numarası (arşiv eşiği). */
export function archiveSeasonFor(day) { return seasonNumberForDay(day); }
