// =====================================================================
// VANTAGE: World PvP - js/data/offerPopup.js
// Revizyon 98: ÖZEL TEKLİF POPUP'I - saf karar mantığı + küçük kalıcı durum (günlük sınır / kapatma bekleme süresi).
//
// KURALLAR (onaylı, 5A-1):
//   - Menüye girince, GÜNDE EN FAZLA 1 kez, yalnızca ilk (öncelikli) teklif için küçük bir pencere açılır.
//   - "KAPAT" denirse 3 gün boyunca hiç çıkmaz. "İNCELE" detay penceresini açar (bugünlük sayılır, ayrıca bekleme yok).
//   - Menüdeki teklif kartı yerinde kalır: popup kaçırılsa da teklif bulunur.
//   - ÇIKMAZ: eğitim kilidi sürerken, oyuncu en az `minMatches` maç oynamadan (oyunu öğrenmeden satış yok), teklif yokken,
//     başka bir pencere / ödül açıkken, maç sırasında (menüde zaten maç yok).
//   - Rastgelelik YOK; saat dışarıdan verilir (test edilebilir). Aciliyet metni yalnızca teklifin kendi GERÇEK süresinden gelir.
// =====================================================================
export const OFFER_POPUP = Object.freeze({
  dismissDays: 3,        // KAPAT sonrası bekleme
  minMatches: 2,         // en az bu kadar maç oynanmış olmalı
  delayMs: 2200,         // menü açıldıktan sonra beklenir (perde kalksın, seviye / davet pencereleri öne geçsin)
  giveUpMs: 8000,        // teklif verisi bu sürede gelmediyse bu açılışta gösterilmez
  storageKey: 'vantage.offerpopup.v1',
});

const DAY_MS = 86400000;

/** Yerel takvim günü anahtarı (YYYY-MM-DD). */
export function dayKey(now) {
  const d = new Date(Number(now) || 0);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Kalıcı durum şekli: { day:'YYYY-MM-DD'|'' , hideUntil:ms } */
export function emptyState() { return { day: '', hideUntil: 0 }; }

export function sanitizeState(s) {
  const o = s && typeof s === 'object' ? s : {};
  return {
    day: typeof o.day === 'string' ? o.day : '',
    hideUntil: Number.isFinite(o.hideUntil) ? o.hideUntil : 0,
  };
}

/**
 * Popup şimdi gösterilsin mi?
 * @param {{now:number, state:object, hasOffer:boolean, tutLocked:boolean, matches:number}} ctx
 * @returns {{show:boolean, reason:string}}
 */
export function popupDecision(ctx) {
  const st = sanitizeState(ctx.state);
  if (!ctx.hasOffer) return { show: false, reason: 'no_offer' };
  if (ctx.tutLocked) return { show: false, reason: 'tutorial' };
  if ((Number(ctx.matches) || 0) < OFFER_POPUP.minMatches) return { show: false, reason: 'new_player' };
  if (st.day === dayKey(ctx.now)) return { show: false, reason: 'today_shown' };
  if (ctx.now < st.hideUntil) return { show: false, reason: 'dismissed' };
  return { show: true, reason: 'ok' };
}

/** Gösterildi: bugün bir daha çıkmaz. */
export function afterShown(state, now) {
  return { ...sanitizeState(state), day: dayKey(now) };
}

/** KAPAT: `dismissDays` gün boyunca çıkmaz (bugün de sayılır). */
export function afterDismiss(state, now) {
  return { ...sanitizeState(state), day: dayKey(now), hideUntil: now + OFFER_POPUP.dismissDays * DAY_MS };
}

/** Popup gövdesi: kart başlığı + içerik + (gerçek süreli ise) kalan süre. Ünlem / emoji yok. */
export function popupBody(d) {
  return `${d.title}\n${d.content}\n${d.meta}`;
}

// ---- kalıcı depolama (localStorage yoksa bellek yedeği) ----
let _mem = null;

export function readPopupState() {
  try {
    const raw = window.localStorage.getItem(OFFER_POPUP.storageKey);
    if (raw) return sanitizeState(JSON.parse(raw));
  } catch (_) { /* yedek */ }
  return sanitizeState(_mem);
}

export function writePopupState(s) {
  _mem = sanitizeState(s);
  try { window.localStorage.setItem(OFFER_POPUP.storageKey, JSON.stringify(_mem)); } catch (_) { /* yedek bellekte */ }
}

/** Yalnızca test: bellek yedeğini sıfırlar. */
export function _resetPopupMemory() { _mem = null; }
