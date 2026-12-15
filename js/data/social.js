// =====================================================================
// VANTAGE: World PvP - js/data/social.js
// SOSYAL VE İSTATİSTİK PAKETİ ORTAK VERİSİ (Revizyon 26). Sunucu + istemci ortak, Phaser / DOM yok.
//
//   1) MAÇ RAPORU     : maç sonunda oyuncu başına karo / bomba / eleme / puan, "Maçın MVP'leri".
//   2) KARİYER        : hesapta kalıcı toplamlar (karo, atılan bomba, bomba türleri, eleme, MVP sayısı).
//   3) LİDERLİK       : "En İyi 100" listeleri (Ranked LP ve Seviye / XP).
//
// Tanımlar (hepsi SUNUCUDA hesaplanır; istemci hiçbir sayıyı bildiremez):
//   Karo   : oyuncunun maç boyunca ele geçirdiği karo sayısı (boş araziye genişleme + düşmandan fetih;
//            bomba kraterleri sayılmaz). Aynı karoyu tekrar almak tekrar sayılır.
//   Bomba  : sunucunun kabul edip FIRLATTIĞI bomba sayısı (SAM'a takılan ve boşa giden de sayılır).
//   Eleme  : son karosunu SENİN fethinle / bombanla kaybederek elenen rakip sayısı (AI dahil).
//   Puan   : maçın XP formülünün temel değeri (katılım + süre + toprak + zafer; Destekçi / reklam x2 HARİÇ).
// =====================================================================
import { BOMBS } from '../config.js';
import { groupThousands } from '../utils/format.js';

export const REPORT_RULES = Object.freeze({
  topRows: 8,           // tabloda gösterilen satır sayısı (kendi satırın ayrıca sabitlenir)
  maxValue: 1e9,        // güvenlik tavanı
});

/** "Maçın yıldızları". id: rapordaki sayaç adı. */
export const MVP_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'tiles', title: 'EN ÇOK KARO FETHEDEN', unit: 'Karo' }),
  Object.freeze({ id: 'bombs', title: 'EN ÇOK BOMBA ATAN', unit: 'Bomba' }),
  Object.freeze({ id: 'kills', title: 'EN ÇOK DÜŞMAN ÖLDÜREN', unit: 'Eleme' }),
]);

/** Bomba türlerinin sırası (eşitlikte "en çok kullanılan" bu sıradaki ilk tür olur). */
export const BOMB_TYPE_IDS = Object.freeze(Object.keys(BOMBS));

/** Liderlik tablosu kuralları. */
export const LEADERBOARD = Object.freeze({
  size: 100,            // her kategori için listelenen oyuncu sayısı
  cacheMs: 30_000,      // sunucu listeyi en çok bu sıklıkta yeniden hesaplar
  categories: Object.freeze([
    Object.freeze({ id: 'lp', label: 'LİG PUANI', short: 'LP', hint: 'Dereceli lig puanı (LP). Dereceli maç oynayanlar listelenir.' }),
    Object.freeze({ id: 'xp', label: 'SEVİYE / XP', short: 'XP', hint: 'Toplam XP (seviye ve rütbe). Tüm maçlar sayılır.' }),
  ]),
});

/**
 * Kapsam filtreleri (Revizyon 68). world/country sunucuda hesaplanır. friends/clan (Tur 2A) sunucuda arkadaş listesi / klan üyeleriyle süzülür.
 * Ülkem = kuşanılan ÜLKE bayrağının kodu (hesapta ayrı bir ülke alanı yoktur).
 */
export const LEADERBOARD_SCOPES = Object.freeze([
  Object.freeze({ id: 'world', label: 'DÜNYA', ready: true }),
  Object.freeze({ id: 'country', label: 'ÜLKEM', ready: true }),
  Object.freeze({ id: 'friends', label: 'ARKADAŞLAR', ready: true }),
  Object.freeze({ id: 'clan', label: 'KLAN', ready: true }),
]);
export function isLeaderboardScope(id) {
  return LEADERBOARD_SCOPES.some((c) => c.id === id && c.ready);
}

export function isLeaderboardCategory(id) {
  return LEADERBOARD.categories.some((c) => c.id === id);
}

const clampInt = (v) => (Number.isFinite(v) && v > 0 ? Math.min(REPORT_RULES.maxValue, Math.floor(v)) : 0);

/** 12345 -> "12.345" */
export function fmtInt(n) {
  return groupThousands(clampInt(n));
}

/**
 * Galibiyet oranı (%), bir ondalık. Maç yoksa null.
 * @returns {number|null} örn. 37.5
 */
export function winRatePercent(matches, wins) {
  const m = clampInt(matches);
  if (m <= 0) return null;
  const w = Math.min(m, clampInt(wins));
  return Math.round((w / m) * 1000) / 10;
}

/** 37.5 -> "%37,5"; 40 -> "%40"; null -> "-" */
export function fmtWinRate(p) {
  if (p === null || p === undefined || !Number.isFinite(p)) return '-';
  const s = Number.isInteger(p) ? String(p) : p.toFixed(1).replace('.', ',');
  return `%${s}`;
}

/**
 * En çok kullanılan bomba türü. Hiç bomba atılmadıysa null. Eşitlikte BOMB_TYPE_IDS sırası.
 * @param {Record<string, number>} types
 * @returns {{id:string, name:string, count:number}|null}
 */
export function favoriteBomb(types) {
  let best = null;
  for (const id of BOMB_TYPE_IDS) {
    const n = clampInt(types && types[id]);
    if (n > 0 && (!best || n > best.count)) best = { id, name: BOMBS[id].name, count: n };
  }
  return best;
}

/** Maç raporundaki kendi satırım: "Sen: 500 Karo, 3 Bomba, 12 Eleme". */
export function reportYouLine(me) {
  if (!me) return '';
  return `Sen: ${fmtInt(me.tiles)} Karo, ${fmtInt(me.bombs)} Bomba, ${fmtInt(me.kills)} Eleme`;
}

/** Satır sayısı yetmeyen / kimse hak etmeyen yıldız için: bir yıldız kartının değeri yok mu? */
export function mvpHasWinner(entry) {
  return !!entry && clampInt(entry.value) > 0;
}

/** Liderlik sırası için madalya: 1 altın, 2 gümüş, 3 bronz, diğerleri null. */
export function medalOf(rank) {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null;
}
