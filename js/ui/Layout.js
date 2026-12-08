// =====================================================================
// VANTAGE: World PvP - js/ui/Layout.js
// MOBİL (DOKUNMATİK) YERLEŞİM YARDIMCILARI. Saf JS: Phaser / DOM'a bağlı DEĞİL (DOM yoksa güvenli varsayılan).
//
//   - Güvenli alan (çentik / gezinme çubuğu): CSS env(safe-area-inset-*) değerleri okunur ve HUD'a verilir.
//   - Dokunma ölçüleri: alt çubuk düğmeleri en az 56 px, diğer düğmeler en az 44 px, aralıklar en az 8 px.
//   - dockRowLayout(): alt çubuğun ikinci satırı (GERİ ÇEK | % düğmeleri | İŞARET | BOMBA AT) hesabı.
//   - rectsOverlap / rectInside: yerleşim testleri ve hata ayıklama için.
// =====================================================================

export const TOUCH = Object.freeze({
  bar: 56,      // alt çubuktaki her düğmenin en küçük kenarı
  min: 44,      // diğer tüm düğmelerin en küçük DOKUNMA alanı
  gap: 8,       // alt çubuk düğmeleri arası en küçük boşluk
  edgePad: 6,   // ekranın alt kenarından en az bu kadar içeride
  tapSlop: 10,  // parmak bu kadar (px) kaymadan kalktıysa DOKUNUŞ, fazla kaydıysa KAYDIRMA sayılır (seçim iptal)
});

/** Güvenli alan payları (CSS px). Yatay modda çentik genelde sol / sağda, gezinme çubuğu altta olur. */
export const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };

const clampInset = (v) => (Number.isFinite(v) && v > 0 ? Math.min(96, Math.round(v)) : 0);

/** Testler / elle ayar için. */
export function setSafeInsets(i = {}) {
  SAFE.top = clampInset(i.top);
  SAFE.right = clampInset(i.right);
  SAFE.bottom = clampInset(i.bottom);
  SAFE.left = clampInset(i.left);
  return SAFE;
}

/**
 * CSS env(safe-area-inset-*) değerlerini okur. Tuval (Phaser) CSS'i bilmez: gizli bir öğeye bu değerler
 * dolgu olarak verilir ve hesaplanan değer okunur. DOM yoksa (sunucu / test) sıfır döner.
 * viewport-fit=cover ve index.html'deki --safe-* değişkenleri ile birlikte çalışır.
 */
export function readSafeInsets() {
  if (typeof document === 'undefined' || !document.body || typeof getComputedStyle !== 'function') return SAFE;
  try {
    let probe = document.getElementById('vantage-safe-probe');
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'vantage-safe-probe';
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = [
        'position:fixed', 'left:0', 'top:0', 'width:0', 'height:0', 'visibility:hidden', 'pointer-events:none',
        'padding-top:env(safe-area-inset-top, 0px)', 'padding-right:env(safe-area-inset-right, 0px)',
        'padding-bottom:env(safe-area-inset-bottom, 0px)', 'padding-left:env(safe-area-inset-left, 0px)',
      ].join(';');
      document.body.appendChild(probe);
    }
    const cs = getComputedStyle(probe);
    setSafeInsets({
      top: parseFloat(cs.paddingTop),
      right: parseFloat(cs.paddingRight),
      bottom: parseFloat(cs.paddingBottom),
      left: parseFloat(cs.paddingLeft),
    });
  } catch (_) {
    /* okunamadı: mevcut değerler kalır */
  }
  return SAFE;
}

/**
 * Alt çubuğun ikinci satırı: [GERİ ÇEK] [yüzde x n] [İŞARET] [BOMBA AT].
 * Soldan GERİ ÇEK, sağdan İŞARET + BOMBA AT yaslanır; yüzde düğmeleri aradaki boşlukta ortalanır.
 * Yer yetmezse önce yan düğmeler daralır (en az 60), sonra yüzde düğmeleri (en az 48, yalnızca çok dar ekranda).
 * @returns {{ok:boolean, retreat:{x:number,w:number}, pct:{x:number,w:number}[], emote:{x:number,w:number}, bomb:{x:number,w:number}}}
 */
export function dockRowLayout(totalW, left = 0, right = 0, nPct = 5) {
  const GAP = TOUCH.gap;
  const x0 = left + 8;
  const x1 = totalW - right - 8;
  const avail = x1 - x0;
  const EW = TOUCH.bar; // İŞARET düğmesi (kare)
  let pw = TOUCH.bar;
  let side = 72;
  const SIDE_MAX = 112;
  const gaps = (n) => (n + 2) * GAP;
  let need = 2 * side + nPct * pw + EW + gaps(nPct);
  if (avail < need) {
    side = Math.max(60, side - Math.ceil((need - avail) / 2));
    need = 2 * side + nPct * pw + EW + gaps(nPct);
  }
  if (avail < need) {
    pw = Math.max(48, pw - Math.ceil((need - avail) / nPct));
    need = 2 * side + nPct * pw + EW + gaps(nPct);
  }
  const ok = avail >= need && pw >= TOUCH.bar;
  let slack = Math.max(0, avail - need);
  const grow = Math.min(SIDE_MAX - side, Math.floor(slack / 2));
  side += grow;
  slack -= grow * 2;

  const retreat = { x: x0, w: side };
  const bomb = { x: x1 - side, w: side };
  const emote = { x: bomb.x - GAP - EW, w: EW };
  const groupW = nPct * pw + (nPct - 1) * GAP;
  const leftEdge = retreat.x + retreat.w + GAP;
  const rightEdge = emote.x - GAP;
  const startX = Math.round(leftEdge + Math.max(0, (rightEdge - leftEdge - groupW) / 2));
  const pct = [];
  for (let i = 0; i < nPct; i++) pct.push({ x: startX + i * (pw + GAP), w: pw });
  return { ok, retreat, pct, emote, bomb };
}

/** İki dikdörtgen {x,y,w,h} kesişiyor mu? (kenar teması kesişme sayılmaz) */
export function rectsOverlap(a, b, eps = 0.01) {
  return a.x < b.x + b.w - eps && b.x < a.x + a.w - eps && a.y < b.y + b.h - eps && b.y < a.y + a.h - eps;
}

/** r, (0,0,w,h) ekranının içinde mi? */
export function rectInside(r, w, h, eps = 0.5) {
  return r.x >= -eps && r.y >= -eps && r.x + r.w <= w + eps && r.y + r.h <= h + eps;
}

/** Bir dokunma hedefinin görsel boyutundan en az 'min' x 'min' dokunma alanı çıkarır (görsel aynı kalır). */
export function hitPadFor(w, h, min = TOUCH.min) {
  return { x: Math.max(0, Math.ceil((min - w) / 2)), y: Math.max(0, Math.ceil((min - h) / 2)) };
}
