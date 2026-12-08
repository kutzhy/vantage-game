// =====================================================================
// VANTAGE: World PvP - js/ui/StoreSort.js
// Mağaza ızgarası sıralaması (Revizyon 36). Saf işlevler: sahne gerektirmez, testlerde doğrudan çağrılır.
//
// Modlar:
//   asc    : UCUZDAN PAHALIYA (varsayılan). Aynı fiyatta nadirliğe, sonra ada göre.
//   desc   : PAHALIDAN UCUZA.
//   rarity : NADİRLİĞE GÖRE (Temel -> Mitik), aynı nadirlikte ucuzdan pahalıya.
// Yalnızca KAZANILAN ürünler (earn: maç / zafer / seviye ile açılır; satın alınamaz) fiyat modlarında her zaman SONA gider.
// Sıralama liste fiyatına bakar (Günün Teklifi indirimi sırayı oynatmaz) ve kararlıdır (eşitlikte katalog sırası).
// =====================================================================

export const SORT_MODES = Object.freeze(['asc', 'desc', 'rarity']);

export const SORT_LABELS = Object.freeze({
  asc: 'UCUZDAN PAHALIYA',
  desc: 'PAHALIDAN UCUZA',
  rarity: 'NADİRLİĞE GÖRE',
});

/** Nadirlik sırası (küçük = yaygın). Bilinmeyen / bayrak nadirliği sona yakın değil, ortaya düşmez: 0. */
const RARITY_RANK = Object.freeze({
  basic: 0, common: 1, rare: 2, epic: 3, legendary: 4, mythic: 5,
  // bayrak türleri (flags.js RARITY): ülke < tarihi < efsanevi
  country: 1, historical: 2,
});

export function rarityRank(item) {
  if (!item) return 0;
  if (Array.isArray(item.items)) return item.ultra ? 5 : 1; // set: ULTRA SET (Mitik) en sonda, normal setler Yaygın
  const key = item.rarity || item.type;
  return Object.prototype.hasOwnProperty.call(RARITY_RANK, key) ? RARITY_RANK[key] : 0;
}

/** Bir sonraki sıralama modu (döngü: asc -> desc -> rarity -> asc). Geçersiz mod asc sayılır. */
export function nextSortMode(mode) {
  const i = Math.max(0, SORT_MODES.indexOf(mode)); // geçersiz mod asc sayılır
  return SORT_MODES[(i + 1) % SORT_MODES.length];
}

const trCompare = (a, b) => String(a || '').localeCompare(String(b || ''), 'tr');

/**
 * @param {Array} items  ürün / set listesi (değiştirilmez)
 * @param {string} mode  'asc' | 'desc' | 'rarity'
 * @param {(item:any)=>number} priceFn  liste fiyatı (set için tam fiyat)
 * @returns {Array} yeni, sıralı dizi
 */
export function sortStoreItems(items, mode, priceFn) {
  const m = SORT_MODES.includes(mode) ? mode : 'asc';
  const rows = items.map((item, i) => ({
    item, i,
    price: Number(priceFn(item)) || 0,
    rank: rarityRank(item),
    earnOnly: !!(item && item.earn),
  }));
  rows.sort((a, b) => {
    if (m !== 'rarity' && a.earnOnly !== b.earnOnly) return a.earnOnly ? 1 : -1;
    if (m === 'rarity') {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.price !== b.price) return a.price - b.price;
    } else {
      if (a.price !== b.price) return m === 'desc' ? b.price - a.price : a.price - b.price;
      if (a.rank !== b.rank) return m === 'desc' ? b.rank - a.rank : a.rank - b.rank;
    }
    const byName = trCompare(a.item.name, b.item.name);
    return byName !== 0 ? byName : a.i - b.i;
  });
  return rows.map((r) => r.item);
}
