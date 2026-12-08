// =====================================================================
// VANTAGE: World PvP - js/data/deals.js
// GÜNÜN ÖZEL TEKLİFİ (Daily Deal).
//
//   - Her gün (Türkiye saati) için TEK bir kozmetik (EFSANEVİ bayrak, çerçeve veya amblem) %50 indirimli.
//   - Revizyon 37: ÜLKE ve TARİHİ bayraklar teklife HİÇ girmez (her ülkeden oyuncu var; belirli bir ülkeyi öne çıkarmayız).
//     Teklifte bayrak çıkacaksa yalnızca EFSANEVİ bayraklardan seçilir.
//   - Seçim yalnızca gün anahtarından (YYYY-MM-DD, Türkiye takvimi) türetilir: istemci ve sunucu
//     aynı sonucu bulur, veri saklanmaz. Fiyatı SUNUCU uygular (database.js);
//     istemci yalnızca gösterir.
//   - Dün seçilen ürün bugün tekrar seçilmez.
//   - Teklif, günlük ödül / reklam sayacıyla aynı gün sınırında (Türkiye gece yarısı) biter.
//   - Kazanılarak açılan (earn), Ranked kilitli ve ücretsiz ürünler teklife girmez.
//
// Bu dosya saf veridir (Phaser / DOM yok); sunucu da içe aktarır.
// =====================================================================
import { FLAG_CATALOG } from './flags.js';
import { COSMETIC_CATALOG } from './cosmetics.js';
import { dayKey, msUntilDayEnd } from '../config.js';

export const DEAL = Object.freeze({
  discountPercent: 50,
});

/** Teklif türleri (eşit olasılıkla seçilir): efsanevi bayrak, çerçeve, amblem. (Ülke / tarihi bayrak yok.) */
export const DEAL_KINDS = Object.freeze(['flag_special', 'frame', 'emblem']);

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bugünün gün anahtarı (Türkiye takvimi): YYYY-MM-DD */
export function dealDateKey(ms = Date.now()) {
  return dayKey(ms);
}

/** Bir sonraki Türkiye gece yarısına kadar kalan milisaniye (teklifin kalan süresi). */
export function msUntilDealEnd(ms = Date.now()) {
  return msUntilDayEnd(ms);
}

/** "12 saat 30 dk" / "42 dk 10 sn" / "35 sn" */
export function formatCountdown(msLeft) {
  const total = Math.max(0, Math.floor(msLeft / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} saat ${m} dk`;
  if (m > 0) return `${m} dk ${s} sn`;
  return `${s} sn`;
}

// ---- Havuzlar ----------------------------------------------------------
const buyable = (c) => !c.earn && !c.req && c.price > 0;
const POOLS = Object.freeze({
  flag_special: Object.freeze(FLAG_CATALOG.filter((f) => f.type === 'legendary' && f.price > 0 && !f.earn).map((f) => f.id)),
  frame: Object.freeze(COSMETIC_CATALOG.filter((c) => c.type === 'frame' && buyable(c)).map((c) => c.id)),
  emblem: Object.freeze(COSMETIC_CATALOG.filter((c) => c.type === 'emblem' && buyable(c)).map((c) => c.id)),
});

// ---- Deterministik rastgelelik (FNV-1a + mulberry32) --------------------
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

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

function rawPick(dateKey, salt = 0) {
  const rand = rng(hash32(`vantage-deal|${dateKey}|${salt}`));
  const kind = DEAL_KINDS[Math.floor(rand() * DEAL_KINDS.length)];
  const pool = POOLS[kind];
  return { kind, id: pool[Math.floor(rand() * pool.length)] };
}

function prevDateKey(dateKey) {
  // Gün anahtarı düz bir takvim tarihidir: saat dilimi kaydırması olmadan bir gün geri git.
  const t = Date.parse(`${dateKey}T00:00:00Z`);
  return new Date(t - DAY_MS).toISOString().slice(0, 10);
}

function priceOf(id) {
  const f = FLAG_CATALOG.find((x) => x.id === id);
  if (f) return f.price;
  const c = COSMETIC_CATALOG.find((x) => x.id === id);
  return c ? c.price : 0;
}

// Dünkü teklifin GERÇEKTEN seçilen ürünü bilinmeli ("iki gün üst üste aynı ürün olmaz" kuralı). Zincir sabit bir başlangıç
// gününden ileri doğru hesaplanır (istemci ve sunucu aynı sonucu bulur) ve bellekte tutulur; başlangıçtan önceki günler
// zincirsiz (ham seçim) çözülür.
const CHAIN_ANCHOR = '2026-01-01';
const chainMemo = new Map();

function actualPick(dateKey) {
  if (dateKey <= CHAIN_ANCHOR) return rawPick(dateKey, 0);
  const todo = [];
  let k = dateKey;
  while (k > CHAIN_ANCHOR && !chainMemo.has(k)) { todo.push(k); k = prevDateKey(k); }
  let prev = chainMemo.has(k) ? chainMemo.get(k) : rawPick(k, 0);
  for (let i = todo.length - 1; i >= 0; i--) {
    const d = todo[i];
    let pick = rawPick(d, 0);
    for (let salt = 1; pick.id === prev.id && salt < 16; salt++) pick = rawPick(d, salt);
    chainMemo.set(d, pick);
    prev = pick;
  }
  return chainMemo.get(dateKey) || prev;
}

/**
 * O günün teklifi. Dönen nesne:
 *   { dateKey, kind, id, itemType:'flag'|'frame'|'emblem', regular, price, percent }
 * Aynı gün anahtarı her zaman aynı sonucu verir.
 */
export function dealForDate(dateKey = dealDateKey()) {
  const pick = actualPick(dateKey);
  const regular = priceOf(pick.id);
  const price = Math.max(1, Math.round((regular * (100 - DEAL.discountPercent)) / 100));
  return {
    dateKey,
    kind: pick.kind,
    id: pick.id,
    itemType: pick.kind.startsWith('flag') ? 'flag' : pick.kind,
    regular,
    price,
    percent: DEAL.discountPercent,
  };
}

/** Bu ürün o gün teklifteyse indirimli fiyat, değilse null. */
export function dealPrice(id, dateKey = dealDateKey()) {
  const d = dealForDate(dateKey);
  return d.id === id ? d.price : null;
}

/** Geçerli satış fiyatı: teklifteyse indirimli, değilse liste fiyatı. */
export function effectivePrice(id, regular, dateKey = dealDateKey()) {
  const p = dealPrice(id, dateKey);
  return p === null ? regular : p;
}

export function isDealItem(id, dateKey = dealDateKey()) {
  return dealForDate(dateKey).id === id;
}
