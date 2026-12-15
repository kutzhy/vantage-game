// =====================================================================
// VANTAGE: World PvP - js/ui/Layout.js
// MOBİL (DOKUNMATİK) YERLEŞİM YARDIMCILARI. Saf JS: Phaser / DOM'a bağlı DEĞİL (DOM yoksa güvenli varsayılan).
//
//   - Güvenli alan (çentik / gezinme çubuğu): CSS env(safe-area-inset-*) değerleri okunur ve HUD'a verilir.
//   - Dokunma ölçüleri (Revizyon 39): hit alanı en az 48 px (Material 48 dp / Apple 44 pt), ana eylemler 56 px, aralık en az 8 px,
//     tehlikeli eylemler komşudan en az 16 px uzak.
//   - dockRowLayout(): TEK satırlık BAŞPARMAK çubuğu: sol köşe % düğmeleri, sağ köşe BOMBA + İNŞA, GERİ ÇEK ortada.
//   - applySafeViewport(): Menü / Mağaza / Ayarlar gibi sahneleri çentik ve yuvarlak köşelerin içine alır.
//   - classifyGesture(): dokunuş mu kaydırma mı (harita karo seçimi).
//   - rectsOverlap / rectInside: yerleşim testleri ve hata ayıklama için.
// =====================================================================

export const TOUCH = Object.freeze({
  bar: 56,      // ana eylem düğmeleri (alt çubuk, onay / iptal): en küçük kenar
  min: 48,      // her dokunma hedefinin en küçük ALANI (Material 48 dp; Apple 44 pt'yi de karşılar). Görsel küçükse hit alanı büyür
  apple: 44,    // Apple HIG alt sınırı (yalnızca testlerde "kesin ihlal" eşiği)
  gap: 8,       // komşu dokunma hedefleri arası en küçük boşluk (Material: 8 dp)
  danger: 16,   // tehlikeli eylemler (GERİ ÇEK, AYRIL, SİL) komşularından en az bu kadar uzak durur
  edgePad: 8,   // ekranın alt kenarından en az bu kadar içeride
  tapSlop: 12,  // dokunmatik: parmak bu kadar (px) kaymadan kalktıysa DOKUNUŞ, fazla kaydıysa KAYDIRMA sayılır (seçim iptal)
  mouseSlop: 6, // fare: daha hassas
});

/** Dokunuş / kaydırma ayrımı sabitleri (GameScene ve kaydırılan listeler aynı değerleri kullanır). */
export const TAP = Object.freeze({
  maxMs: 400,        // bu süreden uzun basılı tutma dokunuş değildir
  doubleMs: 450,     // çift dokunuş penceresi
  doubleDist: 34,    // iki dokunuş arası en fazla mesafe (px)
});

/** Dokunmatik mi fare mi: kayma toleransı (px). */
export function tapSlopFor(isTouch) {
  return isTouch ? TOUCH.tapSlop : TOUCH.mouseSlop;
}

/**
 * Bir parmak hareketini sınıflar. SAF işlev (GameScene'in karo seçme kararı buna dayanır).
 *   dist    : başlangıçtan en uzak sapma (px)
 *   ms      : basılı kalma süresi
 *   touch   : dokunmatik mi
 *   pointers: ekranda aynı anda kaç parmak var (2+ = çimdik / çoklu dokunuş)
 *   moved   : önceden "kaydırma" olarak işaretlendi mi (bir kez aşılan eşik geri alınmaz)
 * @returns {'tap'|'pan'|'pinch'|'hold'}
 */
export function classifyGesture({ dist = 0, ms = 0, touch = true, pointers = 1, moved = false } = {}) {
  if (pointers >= 2) return 'pinch';
  if (moved || dist > tapSlopFor(touch)) return 'pan';
  if (ms >= TAP.maxMs) return 'hold';
  return 'tap';
}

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
        'padding-top:var(--safe-area-inset-top, env(safe-area-inset-top, 0px))', 'padding-right:var(--safe-area-inset-right, env(safe-area-inset-right, 0px))',
        'padding-bottom:var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))', 'padding-left:var(--safe-area-inset-left, env(safe-area-inset-left, 0px))',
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
 * TEK satırlık başparmak çubuğu (Revizyon 39). Yatay telefonda iki başparmak ekranın ALT KÖŞELERİNDEDİR:
 *   SOL köşe : saldırı yüzdeleri (n düğme)             SAĞ köşe : [BOMBA AT] [İNŞA]
 *   ORTA     : GERİ ÇEK (yalnızca saldırı varken görünür), iki yanından en az 16 px boşlukla (kazara basılmasın)
 * Yer yetmezse önce sağ düğmeler (88 > 68), sonra yüzde düğmeleri (56 > 48) daralır; GERİ ÇEK 72 px'e sığmazsa
 * satırın ÜSTÜNE, sol köşeye çıkar (above = true).
 * @returns {{ok:boolean, pw:number, pct:{x:number,w:number}[], retreat:{x:number,w:number,above:boolean}, bomb:{x:number,w:number}, build:{x:number,w:number}}}
 */
export function dockRowLayout(totalW, left = 0, right = 0, nPct = 3, act = 72) {
  const GAP = TOUCH.gap;
  const DANGER = TOUCH.danger;
  const x0 = left + 8;
  const x1 = totalW - right - 8;
  const avail = x1 - x0;
  const RET_MIN = 72;
  const RET_MAX = 112;
  let pw = TOUCH.bar;
  let bw = Math.max(56, Math.min(72, act)); // Revizyon 59: BOMBA / İNŞA kare (72x72; küçük ekranda 56'ya kadar oranlı küçülür)
  const leftW = () => nPct * pw + (nPct - 1) * GAP;
  const rightW = () => 2 * bw + GAP;
  const retW = () => avail - leftW() - rightW() - 2 * DANGER;
  while (retW() < RET_MIN && bw > 56) bw -= 2;
  while (retW() < RET_MIN && pw > 48) pw -= 1;
  const fits = avail >= leftW() + rightW() + DANGER; // GERİ ÇEK yukarı çıksa bile iki küme çakışmasın
  const above = retW() < RET_MIN;
  const ok = fits && pw >= 48;

  const pct = [];
  for (let i = 0; i < nPct; i++) pct.push({ x: x0 + i * (pw + GAP), w: pw });
  const build = { x: x1 - bw, w: bw };
  const bomb = { x: build.x - GAP - bw, w: bw };
  let retreat;
  if (above) {
    retreat = { x: x0, w: Math.max(RET_MIN, Math.min(RET_MAX, 96)), above: true };
  } else {
    const rw = Math.min(RET_MAX, retW());
    const leftEnd = x0 + leftW() + DANGER;
    retreat = { x: Math.round(leftEnd + (retW() - rw) / 2), w: rw, above: false };
  }
  return { ok, pw, pct, retreat, bomb, build };
}

/**
 * Güvenli alan görünüm penceresi (Revizyon 39). Menü, Mağaza, Ayarlar gibi sahneler tam ekran düzen kurar ve çentik /
 * yuvarlak köşe / gezinme çubuğunun altında kalabilir. Bu işlev ana kameranın görünüm penceresini güvenli alana daraltır;
 * sahne bu kutuyla ({w, h}) kendi düzenini kurar. Güvenli alan yoksa hiçbir şey değişmez (kamera dokunulmaz).
 * Yön değişince sahnenin yeniden boyutlandırma işleyicisinde yeniden çağrılır.
 * @param {object} [size] yeniden boyutlandırma olayının { width, height } değeri (yoksa scale.width / height)
 * @returns {{w:number, h:number, left:number, top:number}}
 */
export function applySafeViewport(scene, size) {
  const W = size && size.width > 0 ? size.width : scene.scale.width;
  const H = size && size.height > 0 ? size.height : scene.scale.height;
  const s = readSafeInsets();
  const L = s.left;
  const R = s.right;
  const T = s.top;
  const B = s.bottom;
  const w = Math.max(1, W - L - R);
  const h = Math.max(1, H - T - B);
  const cam = scene.cameras && scene.cameras.main;
  const insetNow = !!(L || R || T || B);
  if (cam && typeof cam.setViewport === 'function' && (insetNow || scene.__safeApplied)) {
    cam.setViewport(L, T, w, h);
    scene.__safeApplied = insetNow;
  }
  return { w, h, left: L, top: T };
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
