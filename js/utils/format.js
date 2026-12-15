// =====================================================================
// VANTAGE: World PvP - js/utils/format.js
// Bölüm 11 (Revizyon 79): TEK sayı / süre biçimleyici. Saf (Phaser / DOM yok), istemci ve sunucu paylaşabilir.
//   - Binlik ayraç NOKTA, ondalık ayraç VİRGÜL (TDK / Türkçe yerel biçim): 4000 -> "4.000", 1.5 -> "1,5"
//   - Yüzde işareti BAŞTA: %60 (bkz. fmtPercent)
//   - Süre birimleri: sn / dk / sa / gün (kısaltma, nokta yok)
// =====================================================================

/** 12345 -> "12.345" (yuvarlanır). Sonlu olmayan sayı 0 sayılır. */
export function groupThousands(n) {
  const v = Number.isFinite(n) ? Math.round(n) : 0;
  const neg = v < 0 ? '-' : '';
  return neg + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1.5 -> "1,5" (ondalık virgül). */
export function decimalComma(v, digits = 1) {
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return String(r).replace('.', ',');
}

/** Kısa sayı: 10.000 ve üstü K / M ("55K", "1,5M"); altı binlik ayraçlı. */
export function fmtShort(n, kFrom = 1e4) {
  const a = Math.abs(Math.round(Number.isFinite(n) ? n : 0));
  if (a >= 1e6) return `${decimalComma(a / 1e6)}M`;
  if (a >= kFrom) return `${decimalComma(a / 1e3)}K`;
  return groupThousands(a);
}

/** 60 -> "%60"; 37.5 -> "%37,5" */
export function fmtPercent(p) {
  if (!Number.isFinite(p)) return '-';
  return `%${Number.isInteger(p) ? p : decimalComma(p)}`;
}

/**
 * Süre (ms): "35 sn" / "42 dk 10 sn" / "12 sa 30 dk" / "3 gün 5 sa". En çok iki birim.
 */
export function fmtSpan(ms) {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d} gün ${h} sa`;
  if (h > 0) return `${h} sa ${m} dk`;
  if (m > 0) return `${m} dk ${s} sn`;
  return `${s} sn`;
}

/** Sayaç: 754000 -> "12:34" (dk:sn). */
export function fmtClock(ms) {
  const s = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
