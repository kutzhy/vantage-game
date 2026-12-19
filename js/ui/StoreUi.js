// =====================================================================
// VANTAGE: World PvP - js/ui/StoreUi.js
// Revizyon 65 (Bölüm 6A): MAĞAZA ANA YAPISI VE ÜRÜN KARTLARI için SAF kurallar ("Dengeli Mağaza"). Phaser gerektirmez; testlerde doğrudan denenir.
//   - Sekme şeridi: tek satır, yatay kaydırma, Jeton sağa SABİT; kaydırma sınırı, seçili sekmeyi görünür kılma, kenar işareti
//   - Kart ızgarası: telefonda 3 sütun, kart ~112 x 128
//   - Nadirlik: köşe harfi (Y / N / D / E) + 2 px renkli çerçeve; renkler mat
//   - Onay eşiği: 100 Jeton altı tek dokunuş, üstü onay penceresi (Geri Al YOK)
//   - Önizleme: 2D "3 açılı" yan görünüm (YAN, 3/4, ÖN); parmakla kaydırılır, gerçek 3D yok
//   - Prestij "nefes": en çok 0,29 Hz, ton değişimi <= %10
// =====================================================================

/** Mağaza grup kimliği -> simge kimliği (Icons.js). */
export const TAB_ICONS = Object.freeze({
  featured: 'star',
  offers: 'gift',
  flag: 'flag',
  identity: 'rank_0',
  map: 'globe',
  fx: 'bomb_napalm',
  emote: 'speech',
  sets: 'crown',
  tokens: 'token',
});

export const TAB = Object.freeze({
  h: 48,          // ana şerit yüksekliği (simge + 10 px yazı)
  subH: 32,
  minW: 52,       // bir sekmenin en az genişliği (dokunma alanı hitPad ile en az 44 px); Revizyon 98: JETON büyüdü, diğerleri 56 -> 52
  pinnedW: 104,   // JETON sabit sekmesi (Revizyon 98: 72 -> 104; simge + JETON + bakiye)
  gap: 2,
  shade: 12,      // "devamı var" kenar şeridi (mat, sabit; yanıp sönmez)
});

/** Rarity -> köşe harfi. */
export const RARITY_TAG = Object.freeze({ basic: 'T', common: 'Y', rare: 'N', epic: 'D', legendary: 'E', mythic: 'M', country: 'Ü', historical: 'H' });
export function rarityTag(key) { return RARITY_TAG[key] || ''; }

/** Fiyat bu değer ve üstündeyse onay penceresi çıkar (mikro 25, Yaygın 60 tek dokunuş; Nadir 120 ve üstü onaylı). */
export const CONFIRM_MIN = 100;
export function needsConfirm(price) { return Number.isFinite(price) && price >= CONFIRM_MIN; }

/**
 * Sekme şeridi yerleşimi: kaydırılan sekmeler + sabit (pinned) sekme.
 * @param {number[]} widths  kaydırılan sekmelerin genişlikleri
 * @param {number} viewW     şeridin toplam genişliği
 * @param {number} pinnedW   sağdaki sabit sekme genişliği (0 = yok)
 * @returns {{xs:number[], contentW:number, viewW:number, scrollable:boolean}}
 */
export function stripLayout(widths, viewW, pinnedW = 0) {
  const avail = Math.max(0, viewW - pinnedW);
  let x = 0;
  const xs = widths.map((w) => { const px = x; x += w + TAB.gap; return px; });
  const contentW = Math.max(0, x - TAB.gap);
  return { xs, contentW, viewW: avail, scrollable: contentW > avail + 0.5 };
}

/** Sekme genişliği: görünen alana sığıyorsa eşit dağıtılır, sığmıyorsa en az `minW`. */
export function tabWidths(count, viewW, pinnedW = 0) {
  const avail = Math.max(0, viewW - pinnedW);
  const fit = (avail - (count - 1) * TAB.gap) / Math.max(1, count);
  return Array.from({ length: count }, () => Math.max(TAB.minW, Math.floor(fit)));
}

export function clampScroll(scroll, contentW, viewW) {
  const max = Math.max(0, contentW - viewW);
  return Math.min(max, Math.max(0, scroll));
}

/** Seçili sekmeyi görünür alana çeker (en yakın kenara kaydırır). */
export function ensureVisible(scroll, x, w, viewW, contentW, margin = TAB.shade) {
  let s = scroll;
  if (x - margin < s) s = x - margin;
  else if (x + w + margin > s + viewW) s = x + w + margin - viewW;
  return clampScroll(s, contentW, viewW);
}

/** Kenar işareti: solda / sağda gizli sekme var mı. */
export function edges(scroll, contentW, viewW) {
  return { left: scroll > 0.5, right: scroll < contentW - viewW - 0.5 };
}

/** Kart ızgarası: telefonda 3 sütun, kart genişliği ekrana göre dağıtılır (en az 96). */
export const CARD = Object.freeze({ h: 128, minW: 96, maxW: 140, gap: 8, previewH: 56 });
export function cardGrid(W, gap = CARD.gap) {
  const usable = Math.max(0, W - gap * 2);
  let cols = Math.max(2, Math.floor((usable + gap) / (CARD.minW + gap)));
  cols = Math.min(cols, 6);
  const cw = Math.min(CARD.maxW, Math.floor((usable - (cols - 1) * gap) / cols));
  const left = Math.floor((W - (cols * cw + (cols - 1) * gap)) / 2);
  return { cols, cw, ch: CARD.h, left, gap };
}

/** Önizleme açıları (2D yan görünüm): yatay ölçek + hafif eğim. */
export const ANGLES = Object.freeze([
  { id: 'side', label: 'YAN', sx: 1, rot: 0 },
  { id: 'three', label: '3/4', sx: 0.8, rot: -0.05 },
  { id: 'front', label: 'ÖN', sx: 0.5, rot: 0 },
]);
export function nextAngle(i, dir = 1) {
  const n = ANGLES.length;
  return (((i + (dir >= 0 ? 1 : -1)) % n) + n) % n;
}
/** Kaydırma: yeterince uzun yatay hareket bir sonraki / önceki açıya geçirir (sağa kaydır = önceki). */
export const SWIPE_MIN = 24;
export function swipeDir(dx) { return Math.abs(dx) < SWIPE_MIN ? 0 : dx < 0 ? 1 : -1; }
/** Hangi ürünler için açı görünümü var: gemiler ve çerçeve (bayrak sabit). */
export function hasAngles(item) {
  return !!item && (item.type === 'frame' || item.type === 'ship' || item.type === 'wship' || item.type === 'tship' || item.type === 'lship');
}

/** Alt sayfa (bottom sheet): ekranın ~%60'ı, yüksekliği sınırlı. */
export function sheetRect(W, H) {
  const pw = Math.min(480, W);
  const ph = Math.round(Math.min(Math.max(280, H * 0.6), Math.min(380, H - 8)));
  return { x: Math.round((W - pw) / 2), y: H - ph, w: pw, h: ph };
}

/**
 * Prestij "nefes": yalnızca ton değişir (alfa 0,55 .. 0,65 = %10 aralık), 3,5 sn döngü (0,29 Hz).
 * Hareketi azalt / pil tasarrufu: sabit orta değer.
 */
export const BREATH_PERIOD_S = 3.5;
export function breathAlpha(timeMs, calm, phase = 0) {
  if (calm) return 0.6;
  return 0.6 + 0.05 * Math.sin((timeMs * 0.001 * Math.PI * 2) / BREATH_PERIOD_S + phase);
}

/** Sekme rozeti (küçük nokta): Teklif'te alınmamış günün teklifi, Jeton'da toplanmamış günlük ödül. */
export function tabBadges({ dealOpen = false, dailyReady = false } = {}) {
  return { offers: !!dealOpen, tokens: !!dailyReady };
}

/**
 * Graphics'i (ölçek sx, dönüş rot) merkez (cx, cy) etrafında çevirmek için konum: Phaser önce ölçekler sonra döndürür;
 * p = c - R * S * c olur.
 */
export function pivotXform(cx, cy, sx, rot) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const x = c * sx * cx - s * cy;
  const y = s * sx * cx + c * cy;
  return { x: cx - x, y: cy - y };
}

// ---------------------------------------------------------------------------
// Revizyon 66 (Bölüm 6B): Günün Teklifi banner / sayaç çubuğu, Maaş takvimi, özel paket sırası
// ---------------------------------------------------------------------------
export const DAY_MS = 86400000;
export const LAST_HOURS_MS = 3 * 3600000;

/** Günün Teklifi banner yüksekliği: ekranın ~%22'si; en az 150 (düzen noktaları), en çok 190. */
export function dealHeroH(H) {
  return Math.max(150, Math.min(190, Math.round((Number(H) || 0) * 0.22)));
}

/** Teklifin geçen kısmı (0..1) — ilerleme çubuğu. Yavaş akar, yanıp sönmez. */
export function dealProgress(msLeft) {
  const left = Math.max(0, Math.min(DAY_MS, Number(msLeft) || 0));
  return 1 - left / DAY_MS;
}

/** Son 3 saat etiketi gösterilsin mi? */
export function isLastHours(msLeft) {
  const m = Number(msLeft);
  return Number.isFinite(m) && m > 0 && m <= LAST_HOURS_MS;
}

/** Maaş takvimi: total hücre; done kadarı dolu, sıradaki gün 'today'. Abonelik değil, takvim göstergesi. */
export function calendarCells(total, done, active = true) {
  const n = Math.max(0, Math.floor(total) || 0);
  const d = Math.max(0, Math.min(n, Math.floor(done) || 0));
  return Array.from({ length: n }, (_, i) => (i < d ? 'done' : i === d && active ? 'today' : 'todo'));
}

/** Takvim hücre ölçüleri: w genişliğe n hücre, gap aralık. */
export function calendarLayout(w, n, gap = 2) {
  const cnt = Math.max(1, n | 0);
  const cell = Math.max(3, Math.floor((w - gap * (cnt - 1)) / cnt));
  return { cell, total: cell * cnt + gap * (cnt - 1) };
}
