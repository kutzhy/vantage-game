// =====================================================================
// VANTAGE: World PvP - js/ui/KutzhyLogo.js
// Revizyon 49: "Kutzhy Games" stüdyo logosu. TAMAMEN VEKTÖREL (harici görsel yok); yalnızca Phaser Graphics çağrıları:
// fillStyle, lineStyle, beginPath, moveTo, lineTo, closePath, fillPath, strokePath, fillCircle, fillRect.
//
// Tasarım (Revizyon 50: CİDDİ ASKERİ TEMA): açılı MAT çelik KALKAN (altı sivri) içinde ağır, boyalı-metal "K" harfi; harfin altında
// soyut bir oyun KUMANDASI silüeti (yön tuşu + iki mat pas düğmesi). Parlama, ışık süpürmesi, altın / parlak vurgu YOKTUR: parçalar
// düz mat tonlarla (hafif aydınlık / orta / karanlık) çizilir, tek ışık kaynağı yalnızca kenar tonudur. Logo statiktir.
// =====================================================================

/** Mat gunmetal / pas tonları (Savaş Odası paletiyle uyumlu; parlak ton YOK). */
export const KUTZHY = Object.freeze({
  hi: 0x8d9298,        // en açık kenar (mat çelik, parlak değil)
  mid: 0x6b7077,       // orta ton
  lo: 0x3c4146,        // karanlık
  deep: 0x15181b,      // kalkan içi
  edge: 0x07080a,      // dış çizgi
  rust: 0x7a4f2a,      // pas vurgusu (kehribar / altın değil)
  rustDark: 0x56381d,
});

/** Kalkan çokgeni (birim koordinat, -1..1). Dışbükey: kırpma güvenli. */
export const SHIELD = Object.freeze([-0.9, -0.8, 0, -1.0, 0.9, -0.8, 0.9, 0.25, 0, 1.0, -0.9, 0.25]);

// K harfi: gövde + üst kol + alt kol (birim koordinat)
const K_STEM = Object.freeze([-0.46, -0.66, -0.22, -0.66, -0.22, 0.28, -0.46, 0.28]);
const K_UP = Object.freeze([-0.22, -0.2, 0.22, -0.66, 0.52, -0.66, -0.22, 0.1]);
const K_DN = Object.freeze([-0.1, -0.12, 0.3, 0.28, 0.6, 0.28, 0.14, -0.2]);
// Kumanda silüeti (kalkanın daralan altına sığar)
const PAD = Object.freeze([-0.5, 0.4, 0.5, 0.4, 0.54, 0.5, 0.34, 0.66, 0.14, 0.6, -0.14, 0.6, -0.34, 0.66, -0.54, 0.5]);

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

/**
 * Logoyu çizer. (cx, cy) = merkez, s = yarı yükseklik (kalkan 2*s yüksekliğinde).
 * opts.alpha: genel saydamlık (çizim sırasında kalkan / harf / kumanda için çarpan).
 */
export function drawKutzhyLogo(g, cx, cy, s, opts = {}) {
  const a = opts.alpha === undefined ? 1 : opts.alpha;
  const C = KUTZHY;
  const lw = Math.max(1.5, s * 0.07);

  // kalkan: gölge + koyu iç + çelik kenar (iki ton) + iç ince çizgi
  poly(g, SHIELD, cx + s * 0.04, cy + s * 0.06, s, C.edge, 0.55 * a);
  poly(g, SHIELD, cx, cy, s, C.deep, a);
  outline(g, SHIELD, cx, cy, s, lw * 1.6, C.lo, a);
  outline(g, SHIELD, cx, cy, s, lw * 0.9, C.mid, a);
  const inner = SHIELD.map((v) => v * 0.9);
  outline(g, inner, cx, cy, s, Math.max(1, lw * 0.35), C.mid, 0.4 * a);

  // K harfi: her parça mat orta ton + sol-üst yarıda biraz daha açık ton (parlak değil) + koyu kenar = boyalı döküm metal
  const part = (pts) => {
    let mx = 0;
    let my = 0;
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) { mx += pts[i * 2] / n; my += pts[i * 2 + 1] / n; }
    poly(g, pts, cx + s * 0.03, cy + s * 0.04, s, C.edge, 0.6 * a); // gölge
    poly(g, pts, cx, cy, s, C.mid, a);
    poly(g, clipHalfPlane(pts, 0.8, 0.6, 0.8 * mx + 0.6 * my - 0.02), cx, cy, s, C.hi, 0.55 * a); // sol-üst yarı: hafif açık mat ton
    outline(g, pts, cx, cy, s, Math.max(1, lw * 0.4), C.lo, 0.9 * a);
  };
  part(K_STEM);
  part(K_UP);
  part(K_DN);
  // gövdenin sağ yanına karanlık şerit (derinlik)
  poly(g, [-0.27, -0.66, -0.22, -0.66, -0.22, 0.28, -0.27, 0.28], cx, cy, s, C.lo, 0.8 * a);
  // dökümün soğuk çizgileri (gövde üstünde 2 ince koyu çizgi)
  g.lineStyle(Math.max(1, s * 0.012), C.lo, 0.5 * a);
  for (const x of [-0.4, -0.33]) {
    g.beginPath();
    g.moveTo(cx + x * s, cy - 0.6 * s);
    g.lineTo(cx + x * s, cy + 0.22 * s);
    g.strokePath();
  }

  // kumanda: koyu gövde + çelik kenar + yön tuşu + iki mat pas düğme
  poly(g, PAD, cx, cy, s, C.lo, a);
  poly(g, clipHalfPlane(PAD, 0, 1, 0.52), cx, cy, s, C.mid, 0.9 * a);
  outline(g, PAD, cx, cy, s, Math.max(1, lw * 0.5), C.edge, a);
  g.fillStyle(C.deep, a);
  g.fillRect(cx - 0.38 * s, cy + 0.485 * s, 0.2 * s, 0.05 * s); // yön tuşu (yatay)
  g.fillRect(cx - 0.305 * s, cy + 0.44 * s, 0.05 * s, 0.14 * s); // yön tuşu (dikey)
  g.fillStyle(C.rust, a);
  g.fillCircle(cx + 0.3 * s, cy + 0.465 * s, 0.045 * s);
  g.fillCircle(cx + 0.4 * s, cy + 0.52 * s, 0.045 * s);

  // tepede mat pas şeridi (marka vurgusu; parlama yok)
  poly(g, [-0.5, -0.88, 0, -0.97, 0.5, -0.88, 0.5, -0.84, 0, -0.93, -0.5, -0.84], cx, cy, s, C.rust, a);
}
