// =====================================================================
// VANTAGE: World PvP - js/ui/KutzhyLogo.js
// Revizyon 53: "Kutzhy Games" stüdyo logosu = ALTIGEN MÜHÜR. TAMAMEN VEKTÖREL (harici görsel yok); yalnızca Phaser Graphics
// çağrıları: fillStyle, lineStyle, beginPath, moveTo, lineTo, closePath, fillPath, strokePath.
//
// Tasarım (özgün; hiçbir mevcut markanın logosuna dayanmaz): mat siyah zemin üzerinde mat kırık-beyaz, kalın çizgili sivri üstlü
// ALTIGEN çerçeve ve ortasında ağır, dik açılı "K" harfi (gövde + iki paralel kol). Yazı yoktur; gölge, parlama, renk yoktur. Logo statiktir.
// =====================================================================

/** Mat siyah-beyaz palet (parlama / renk yok). */
export const KUTZHY = Object.freeze({
  ink: 0xe8e8e5,    // mat kırık beyaz (logo çizgisi + K)
  black: 0x0a0a0b,  // mat siyah zemin
});

/** Altıgen mühür köşeleri (birim koordinat, dış yarıçap 1, sivri üst). */
export const HEX = Object.freeze([0, -1, 0.866, -0.5, 0.866, 0.5, 0, 1, -0.866, 0.5, -0.866, -0.5]);

// K harfi (birim koordinat, görsel olarak ortalı): gövde + iki paralel kol (kollar gövdenin ortasında buluşur)
const K_STEM = Object.freeze([-0.33, -0.42, -0.17, -0.42, -0.17, 0.42, -0.33, 0.42]);
const K_UP = Object.freeze([-0.17, 0, 0.13, -0.42, 0.33, -0.42, 0.03, 0]);
const K_DN = Object.freeze([-0.17, 0, 0.03, 0, 0.33, 0.42, 0.13, 0.42]);
export const K_PARTS = Object.freeze([K_STEM, K_UP, K_DN]);
export const K_SCALE = 1.25; // K, altıgenin içini daha dolu kaplasın (yüksekliği ~1,05 yarıçap)

function poly(g, pts, cx, cy, s, color, alpha = 1) {
  g.fillStyle(color, alpha);
  g.beginPath();
  g.moveTo(cx + pts[0] * s, cy + pts[1] * s);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(cx + pts[i] * s, cy + pts[i + 1] * s);
  g.closePath();
  g.fillPath();
}

function outline(g, pts, cx, cy, s, w, color, alpha = 1) {
  g.lineStyle(w, color, alpha);
  g.beginPath();
  g.moveTo(cx + pts[0] * s, cy + pts[1] * s);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(cx + pts[i] * s, cy + pts[i + 1] * s);
  g.closePath();
  g.strokePath();
}

/** Dışbükey çokgeni yarım düzlemle kırp (Sutherland-Hodgman): keep(p) = a*x + b*y <= c. Birim koordinat. */
export function clipHalfPlane(pts, a, b, c) {
  const out = [];
  const n = pts.length / 2;
  const val = (i) => a * pts[i * 2] + b * pts[i * 2 + 1] - c;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const vi = val(i);
    const vj = val(j);
    const xi = pts[i * 2];
    const yi = pts[i * 2 + 1];
    const xj = pts[j * 2];
    const yj = pts[j * 2 + 1];
    if (vi <= 0) out.push(xi, yi);
    if ((vi < 0 && vj > 0) || (vi > 0 && vj < 0)) {
      const t = vi / (vi - vj);
      out.push(xi + (xj - xi) * t, yi + (yj - yi) * t);
    }
  }
  return out;
}

/** Yalnızca altıgen çerçeve (açılış animasyonu parçaları ayrı katmanlarda yönetir). */
export function drawKutzhyHex(g, cx, cy, s, opts = {}) {
  const a = opts.alpha === undefined ? 1 : opts.alpha;
  const lw = Math.max(2, s * 0.09);
  outline(g, HEX, cx, cy, s * 0.96, lw, KUTZHY.ink, a);
}

/** Yalnızca "K" harfi. */
export function drawKutzhyK(g, cx, cy, s, opts = {}) {
  const a = opts.alpha === undefined ? 1 : opts.alpha;
  for (const part of K_PARTS) poly(g, part, cx, cy, s * K_SCALE, KUTZHY.ink, a);
}

/**
 * Logoyu çizer. (cx, cy) = merkez, s = altıgenin dış yarıçapı (piksel; logo 2*s yüksekliğinde).
 * opts.alpha: genel saydamlık çarpanı.
 */
export function drawKutzhyLogo(g, cx, cy, s, opts = {}) {
  drawKutzhyHex(g, cx, cy, s, opts);
  drawKutzhyK(g, cx, cy, s, opts);
}
