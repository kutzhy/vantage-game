// =====================================================================
// VANTAGE: World PvP - server/career.js
// KARİYER İSTATİSTİKLERİ (Revizyon 26). Saf Node; Phaser / DOM yok.
//
// Hesapta KALICI toplamlar (server/database.js -> accounts.json):
//   acc.career = {
//     tiles,        // toplam ele geçirilen karo
//     bombs,        // toplam atılan bomba
//     bombTypes,    // { NAPALM, CHEMICAL, NUCLEAR, HYDROGEN, ORBITAL }: türüne göre atılan bomba
//     kills,        // toplam elenen rakip
//     mvps,         // "Maçın MVP'si" olunan kategori sayısı (bir maçta en çok 3)
//     bestTiles,    // tek maçta en çok karo
//     bestKills,    // tek maçta en çok eleme
//   }
//   acc.displayName // liderlik tablosunda gösterilen ad (son lobiye girişteki ad; sunucu temizler)
//
// Toplam oynanan maç ve galibiyet zaten acc.matches / acc.wins alanlarındadır (maç ödülüyle birlikte yazılır).
// Kariyer, bu iki sayaçla AYNI maçlardan beslenir: ödül verilen maç (en az süre, ayrılmamış, devredilmemiş).
//
// Eski hesaplar: karo ve bomba toplamları görev sayaçlarından (acc.progress.stats) bir kez tohumlanır
// (bu sayaçlar yalnızca "sayılan" maçları ve İSABET eden bombaları içerdiğinden alt sınırdır).
// Bomba TÜRÜ dağılımı ve eleme geçmişi yoktur; yalnızca bu sürümden sonrası sayılır.
// =====================================================================
import { BOMB_TYPE_IDS, favoriteBomb } from '../js/data/social.js';
import { LOBBY } from '../js/config.js';

const MAX_STAT = 1e9;
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(MAX_STAT, Math.floor(v)) : 0);

function blankTypes() {
  const t = {};
  for (const id of BOMB_TYPE_IDS) t[id] = 0;
  return t;
}

/** Eski hesaplar için başlangıç değerleri: görev sayaçlarından (varsa). */
function seedCareer(acc) {
  const st = (acc && acc.progress && acc.progress.stats) || {};
  return {
    tiles: num(st.tiles),
    bombs: num(st.bombs),
    bombTypes: blankTypes(),
    kills: 0,
    mvps: 0,
    bestTiles: num(st.bestTiles),
    bestKills: 0,
  };
}

/**
 * career alanını doğrular / tamamlar. Kalıcı dosya güvenilmez sayılır.
 * ensureProgress'ten SONRA çağrılmalıdır (tohum için).
 * @returns {boolean} değişti mi
 */
export function ensureCareer(acc) {
  let changed = false;
  if (!acc.career || typeof acc.career !== 'object' || Array.isArray(acc.career)) {
    acc.career = seedCareer(acc);
    changed = true;
  }
  const c = acc.career;
  for (const k of ['tiles', 'bombs', 'kills', 'mvps', 'bestTiles', 'bestKills']) {
    const v = num(c[k]);
    if (c[k] !== v) { c[k] = v; changed = true; }
  }
  if (!c.bombTypes || typeof c.bombTypes !== 'object' || Array.isArray(c.bombTypes)) { c.bombTypes = blankTypes(); changed = true; }
  for (const id of BOMB_TYPE_IDS) {
    const v = num(c.bombTypes[id]);
    if (c.bombTypes[id] !== v) { c.bombTypes[id] = v; changed = true; }
  }
  if (typeof acc.displayName !== 'string') {
    if (acc.displayName !== undefined) { delete acc.displayName; changed = true; }
  } else if (acc.displayName.length > LOBBY.maxNameLength) {
    acc.displayName = acc.displayName.slice(0, LOBBY.maxNameLength);
    changed = true;
  }
  return changed;
}

/**
 * Biten maçın satırını kalıcı toplamlara işler. Çağıran, maçın ödül aldığını (sayıldığını) doğrulamıştır.
 * @param {object} store  AccountStore (_markDirty kullanılır)
 * @param {object} acc
 * @param {{tiles:number,bombs:number,kills:number,_types?:Record<string,number>,types?:Record<string,number>}} row  raporun oyuncu satırı (ya da ReportLedger.get)
 * @param {string[]} mvpCats  bu maçta 1. olunan MVP kategorileri
 */
export function applyCareer(store, acc, row, mvpCats = []) {
  ensureCareer(acc);
  const c = acc.career;
  const tiles = num(row.tiles);
  const kills = num(row.kills);
  c.tiles = num(c.tiles + tiles);
  c.bombs = num(c.bombs + num(row.bombs));
  c.kills = num(c.kills + kills);
  c.mvps = num(c.mvps + (Array.isArray(mvpCats) ? mvpCats.length : 0));
  c.bestTiles = Math.max(c.bestTiles, tiles);
  c.bestKills = Math.max(c.bestKills, kills);
  const types = row._types || row.types || {};
  for (const id of BOMB_TYPE_IDS) c.bombTypes[id] = num(c.bombTypes[id] + num(types[id]));
  store._markDirty();
}

/** Liderlik tablosunda görünen ad. Lobiye girişte sunucunun temizlediği ad saklanır. */
export function recordName(store, acc, name) {
  if (typeof name !== 'string' || !name) return false;
  const v = name.slice(0, LOBBY.maxNameLength);
  if (acc.displayName === v) return false;
  acc.displayName = v;
  store._markDirty();
  return true;
}

/** Ad hiç kaydedilmemişse (eski hesap) liderlikte gösterilecek yedek ad. */
export function nameOf(acc) {
  if (typeof acc.displayName === 'string' && acc.displayName) return acc.displayName;
  return `${LOBBY.defaultName} ${String(acc.id || '').replace(/[^0-9a-f]/gi, '').slice(0, 4).toUpperCase()}`.trim();
}

/** wallet.career: istemciye giden kariyer özeti. */
export function careerView(acc) {
  ensureCareer(acc);
  const c = acc.career;
  const fav = favoriteBomb(c.bombTypes);
  return {
    tiles: c.tiles,
    bombs: c.bombs,
    kills: c.kills,
    mvps: c.mvps,
    bestTiles: c.bestTiles,
    bestKills: c.bestKills,
    bombTypes: { ...c.bombTypes },
    favoriteBomb: fav ? fav.id : null,
  };
}
