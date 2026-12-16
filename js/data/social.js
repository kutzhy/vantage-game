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

// ---------------------------------------------------------------------
// PAYLAŞIM (Revizyon 87, Bölüm 18): metin üreticileri + tek istemci yardımcı. Emoji / ünlem yok; hitapsız, edilgen ton.
// Davet kodu YALNIZCA davet paylaşımında geçer; maç sonu ve klan metninde kod / link yoktur.
// ---------------------------------------------------------------------
const cleanShare = (v, max) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Davet paylaşımı (tek yer: kod burada). */
export function inviteShareText(code) {
  return `VANTAGE: World PvP'ye davet. Davet kodu: ${cleanShare(code, 6)}`;
}

/** Lobi kodu paylaşımı (Revizyon 94). */
export function lobbyShareText(code) {
  return `VANTAGE: World PvP lobisine katıl. Lobi kodu: ${cleanShare(code, 5)}`;
}

/** Maç sonu paylaşımı: "500 karo, 3 bomba, 2. sıra — VANTAGE: World PvP". Sıra yoksa o parça atlanır (uydurulmaz). */
export function matchShareText(me, rank) {
  if (!me || typeof me !== 'object') return '';
  const parts = [`${fmtInt(me.tiles)} karo`, `${fmtInt(me.bombs)} bomba`];
  if (Number.isInteger(rank) && rank > 0 && rank < 1000) parts.push(`${rank}. sıra`);
  return `${parts.join(', ')} — VANTAGE: World PvP`;
}

/** Raporda benim sıram: önce tablo satırından, yoksa `me.rank`. Bilinmiyorsa null. */
export function myReportRank(report) {
  if (!report || typeof report !== 'object' || !report.me) return null;
  const me = report.me;
  const row = Array.isArray(report.rows) ? report.rows.find((r) => r && r.o === me.o) : null;
  const r = row ? row.rank : me.rank;
  return Number.isInteger(r) && r > 0 ? r : null;
}

/** Klan paylaşımı: ad + etiket; link / kod yok. */
export function clanShareText(clan) {
  if (!clan || typeof clan !== 'object') return '';
  const tag = cleanShare(clan.tag, 4);
  const name = cleanShare(clan.name, 16);
  if (!tag) return '';
  return `${tag} adlı klana ara${name ? ` (${name})` : ''} — VANTAGE: World PvP`;
}

/**
 * Metni paylaşır. Zincir: Capacitor Share eklentisi (çalışma anında, import yok) -> navigator.share -> pano.
 * @returns {Promise<{ok:boolean, via:'plugin'|'native'|'clipboard'|'cancelled'|'none'}>}
 */
export async function shareText(text, env = globalThis) {
  const msg = cleanShare(text, 280);
  if (!msg) return { ok: false, via: 'none' };
  const isCancel = (e) => !!e && (e.name === 'AbortError' || /cancel/i.test(String(e.message || e)));
  try {
    const plugin = env && env.Capacitor && env.Capacitor.Plugins && env.Capacitor.Plugins.Share;
    if (plugin && typeof plugin.share === 'function') {
      try { await plugin.share({ text: msg, dialogTitle: 'VANTAGE: World PvP' }); return { ok: true, via: 'plugin' }; } catch (e) { if (isCancel(e)) return { ok: false, via: 'cancelled' }; }
    }
    const nav = env && env.navigator;
    if (nav && typeof nav.share === 'function') {
      try { await nav.share({ text: msg }); return { ok: true, via: 'native' }; } catch (e) { if (isCancel(e)) return { ok: false, via: 'cancelled' }; }
    }
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(msg);
      return { ok: true, via: 'clipboard' };
    }
  } catch (_) { /* yedek: toast */ }
  return { ok: false, via: 'none' };
}

/** Paylaşım sonucu için sakin bildirim metni (boş: bildirim gerekmez). */
export function shareToast(res, text) {
  if (!res || res.via === 'plugin' || res.via === 'native' || res.via === 'cancelled') return '';
  if (res.via === 'clipboard') return 'Metin panoya kopyalandı.';
  return cleanShare(text, 120) || 'Paylaşılamadı.';
}

// ---------------------------------------------------------------------
// OYNANIŞ İPUÇLARI (Revizyon 88, Bölüm 19): mevcut kuralları GÖSTERİR, yeni kural eklemez. Değerler çağıranın verdiği tablodan türer.
// ---------------------------------------------------------------------
/** Bomba hedeflerken tek satırlık fark özeti: "yarıçap 4 • asker kaybı %15 • toprak sahipsiz kalır". */
export function bombFacts(def) {
  if (!def || typeof def !== 'object') return '';
  const parts = [];
  if (Number.isFinite(def.radius)) parts.push(`yarıçap ${def.radius}`);
  if (Number.isFinite(def.troopKill)) parts.push(`asker kaybı %${Math.round(def.troopKill * 100)}`);
  if (typeof def.neutralize === 'boolean') parts.push(def.neutralize ? 'toprak sahipsiz kalır' : 'toprak kalır');
  return parts.join(' • ');
}

/** Liman kartında ticaret riski satırı (Trade.js kuralı: alıcı liman yok olursa alıcı payı, gönderenin eline geçerse yük yanar). */
export function tradeRiskLine() {
  return 'Ticaret: hedef liman yok olursa alıcı payı yanar';
}
