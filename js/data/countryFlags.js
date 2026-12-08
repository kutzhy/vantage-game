// =====================================================================
// VANTAGE: World PvP - js/data/countryFlags.js
// 197 ülke bayrağı KODLA çizilir (Revizyon 32). Emoji bayrak kullanılmaz: bazı telefon / masaüstü yazı tiplerinde
// bölgesel gösterge sembolleri bayrak yerine iki harf olarak görünür ya da hiç çizilmez; kodla çizilen bayrak her cihazda aynıdır.
// Tasarımlar stilize yorumlardır (arma ve amblemler sadeleştirilmiştir). Çizim: flags.js -> drawFlag(g, x, y, w, h, spec).
//
// Spec biçimi (koordinatlar 0..1 normalize; yarıçap / kalınlık yüksekliğe göre):
//   layout : solid | h | v | quarters | cross | saltire
//   colors : renk listesi, weights: (h / v için) şerit oranları, inner: { color, th } (cross için iç haç)
//   symbols: circle | star | crescent | rect | poly | line | rays
// =====================================================================

const WHITE = 0xffffff;
const BLACK = 0x141414;
const RED = 0xce1126;
const GREEN = 0x00843d;
const DKGREEN = 0x006a4e;
const BLUE = 0x0a3d91;
const SKY = 0x6cb4e6;
const YEL = 0xfcd116;
const ORANGE = 0xf77f00;
const GREY = 0x8a8f98;
const BROWN = 0x7a4a1a;

// ---------------------------------------------------------------------
// Yapı taşları
// ---------------------------------------------------------------------
const H = (colors, symbols = [], weights = null) => ({ layout: 'h', colors, weights, symbols });
const V = (colors, symbols = [], weights = null) => ({ layout: 'v', colors, weights, symbols });
const S = (color, symbols = []) => ({ layout: 'solid', colors: [color], symbols });
const Q = (colors, symbols = []) => ({ layout: 'quarters', colors, symbols });
const NORDIC = (bg, fg, inner = null) => ({
  layout: 'cross', colors: [bg, fg], th: 0.2, crossX: 0.36, inner: inner ? { color: inner, th: 0.1 } : null, symbols: [],
});
const CROSS = (bg, fg, th, crossX, symbols = [], inner = null) => ({
  layout: 'cross', colors: [bg, fg], th, crossX, inner, symbols,
});

const star = (x, y, r, c, n = 5) => ({ t: 'star', x, y, r, c, n });
const disc = (x, y, r, c) => ({ t: 'circle', x, y, r, c });
const crescent = (x, y, r, c, cut) => ({ t: 'crescent', x, y, r, c, cut });
const poly = (pts, c) => ({ t: 'poly', pts, c });
const box = (x, y, w, h, c) => ({ t: 'rect', x, y, w, h, c });
const rays = (x, y, r1, r2, n, th, c) => ({ t: 'rays', x, y, r1, r2, n, th, c });

// Çizgiler kırpılmış çokgen olarak üretilir: kalın köşegenler bayrak kutusunun dışına taşmaz.
// Çokgenler 3:2 oranlı varsayımla hesaplanır (kalınlık yüksekliğe göre); başka oranlarda biçim hafif değişir.
const ASPECT = 1.5;

function clipEdge(pts, inside, cross) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const pin = inside(p);
    const qin = inside(q);
    if (pin && qin) out.push(q);
    else if (pin && !qin) out.push(cross(p, q));
    else if (!pin && qin) { out.push(cross(p, q)); out.push(q); }
  }
  return out;
}

/** Çokgeni [x0,y0,x1,y1] dikdörtgenine kırpar (Sutherland-Hodgman). */
function clipRect(pts, x0, y0, x1, y1) {
  let p = pts;
  p = clipEdge(p, (q) => q[0] >= x0, (a, b) => [x0, a[1] + ((x0 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  if (!p.length) return p;
  p = clipEdge(p, (q) => q[0] <= x1, (a, b) => [x1, a[1] + ((x1 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  if (!p.length) return p;
  p = clipEdge(p, (q) => q[1] >= y0, (a, b) => [a[0] + ((y0 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y0]);
  if (!p.length) return p;
  p = clipEdge(p, (q) => q[1] <= y1, (a, b) => [a[0] + ((y1 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y1]);
  return p;
}

/** Kalın çizgi (kalınlık = bayrak yüksekliğinin oranı). Uçlar kalınlığın yarısı kadar uzatılır, sonra kutuya kırpılır. */
function line(x1, y1, x2, y2, th, c, bounds = [0, 0, 1, 1]) {
  let ax = x1 * ASPECT;
  let ay = y1;
  let bx = x2 * ASPECT;
  let by = y2;
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  ax -= ux * th * 0.5; ay -= uy * th * 0.5;
  bx += ux * th * 0.5; by += uy * th * 0.5;
  const nx = -uy * (th / 2);
  const ny = ux * (th / 2);
  const quad = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]].map(([x, y]) => [x / ASPECT, y]);
  const clipped = clipRect(quad, bounds[0], bounds[1], bounds[2], bounds[3]);
  return poly(clipped.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]), c);
}

/** Halka üzerinde n yıldız. */
function starRing(cx, cy, radius, n, r, c, startDeg = -90) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ((startDeg + (i * 360) / n) * Math.PI) / 180;
    out.push(star(cx + (Math.cos(a) * radius) / ASPECT, cy + Math.sin(a) * radius, r, c));
  }
  return out;
}

/** Yay / yarım daire dolgusu (derece cinsinden, saat yönünde; y aşağı). */
function arcPoly(cx, cy, r, fromDeg, toDeg, c, steps = 14) {
  const pts = [[cx, cy]];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    pts.push([cx + (Math.cos(a) * r) / ASPECT, cy + Math.sin(a) * r]);
  }
  return poly(pts, c);
}

/** Sağ kenarı dişli dolgu: sol kenar xLeft, dişler xTip'e kadar (Bahreyn: beyaz üstünde kırmızı). */
function zigzag(xLeft, xTip, teeth, c) {
  const pts = [[xLeft, 0], [1, 0], [1, 1]];
  for (let i = teeth; i >= 0; i--) pts.push([i % 2 === 0 ? xLeft : xTip, i / teeth]);
  return poly(pts, c);
}

/** Direk tarafında dişli şerit: x=0'dan başlar, sağ kenarı xBase ile xTip arasında dişli (Katar). */
function serratedHoist(xBase, xTip, teeth, c) {
  const pts = [[0, 0]];
  for (let i = 0; i <= teeth; i++) pts.push([i % 2 === 0 ? xBase : xTip, i / teeth]);
  pts.push([0, 1]);
  return poly(pts, c);
}

/** Merkezden n ışın (kırpılmış kalın çizgiler): ışınlar bayrak kutusunun kenarında biter. */
function rayStrokes(cx, cy, n, th, c, rotDeg = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ((rotDeg + (i * 360) / n) * Math.PI) / 180;
    out.push(line(cx, cy, cx + (Math.cos(a) * 2) / ASPECT, cy + Math.sin(a) * 2, th, c));
  }
  return out;
}

/** Küçük yıldız ızgarası (ABD kantonu). */
function starGrid(x0, y0, cols, rows, dx, dy, r, c) {
  const out = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push(star(x0 + i * dx, y0 + j * dy, r, c));
  return out;
}

/** Dönüşümlü şeritler (a, b, a, b ...). */
function alternating(a, b, n) {
  return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? a : b));
}

/** İngiliz bayrağı biçimi: (x0,y0,w,h) kutusuna çizilir; köşegenler kutuya kırpılır. */
function unionJack(x0, y0, w, h, navy = 0x012169) {
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  const bounds = [x0, y0, x0 + w, y0 + h];
  return [
    box(x0, y0, w, h, navy),
    line(x0, y0, x0 + w, y0 + h, h * 0.2, WHITE, bounds),
    line(x0 + w, y0, x0, y0 + h, h * 0.2, WHITE, bounds),
    line(x0, y0, x0 + w, y0 + h, h * 0.07, 0xc8102e, bounds),
    line(x0 + w, y0, x0, y0 + h, h * 0.07, 0xc8102e, bounds),
    box(cx - w * 0.1, y0, w * 0.2, h, WHITE),
    box(x0, cy - h * 0.15, w, h * 0.3, WHITE),
    box(cx - w * 0.055, y0, w * 0.11, h, 0xc8102e),
    box(x0, cy - h * 0.09, w, h * 0.18, 0xc8102e),
  ];
}

const SOUTHERN_CROSS = [
  star(0.75, 0.82, 0.07, WHITE, 7),
  star(0.64, 0.5, 0.045, WHITE, 7),
  star(0.86, 0.5, 0.045, WHITE, 7),
  star(0.75, 0.28, 0.045, WHITE, 7),
  star(0.8, 0.62, 0.035, WHITE, 5),
];

// ---------------------------------------------------------------------
// 197 ÜLKE (ISO 3166-1 alpha-2 -> spec)
// ---------------------------------------------------------------------
export const COUNTRY_FLAG_SPECS = Object.freeze({
  AF: V([BLACK, RED, GREEN], [disc(0.5, 0.5, 0.16, WHITE), disc(0.5, 0.5, 0.1, 0x9b7f2a)]),
  AL: S(RED, [poly([[0.5, 0.3], [0.62, 0.38], [0.74, 0.34], [0.68, 0.48], [0.6, 0.62], [0.5, 0.56], [0.4, 0.62], [0.32, 0.48], [0.26, 0.34], [0.38, 0.38]], BLACK)]),
  DZ: V([GREEN, WHITE], [crescent(0.5, 0.5, 0.24, RED, WHITE), star(0.56, 0.5, 0.1, RED)]),
  AD: V([BLUE, YEL, RED], [disc(0.5, 0.5, 0.1, BROWN)], [1, 1.2, 1]),
  AO: H([RED, BLACK], [star(0.5, 0.5, 0.2, YEL), line(0.35, 0.72, 0.65, 0.3, 0.05, YEL)]),
  AG: S(RED, [
    poly([[0, 0], [1, 0], [0.5, 1]], BLACK),
    poly([[0.17, 0.0], [0.83, 0.0], [0.5, 0.6]], SKY),
    poly([[0.3, 0.0], [0.7, 0.0], [0.5, 0.36]], WHITE),
    arcPoly(0.5, 0.24, 0.18, 180, 360, YEL),
  ]),
  AR: H([SKY, WHITE, SKY], [disc(0.5, 0.5, 0.1, YEL)]),
  AM: H([RED, BLUE, ORANGE]),
  AU: S(0x00247d, [...unionJack(0, 0, 0.5, 0.5, 0x00247d), star(0.25, 0.78, 0.11, WHITE, 7), ...SOUTHERN_CROSS]),
  AT: H([RED, WHITE, RED]),
  AZ: H([0x00b5e2, 0xef3340, 0x509e2f], [crescent(0.46, 0.5, 0.16, WHITE, 0xef3340), star(0.55, 0.5, 0.06, WHITE, 8)]),
  BS: H([0x00abc9, YEL, 0x00abc9], [poly([[0, 0], [0.42, 0.5], [0, 1]], BLACK)]),
  BH: S(WHITE, [zigzag(0.3, 0.42, 10, RED)]),
  BD: S(DKGREEN, [disc(0.45, 0.5, 0.26, RED)]),
  BB: V([0x00267f, YEL, 0x00267f], [line(0.5, 0.2, 0.5, 0.8, 0.06, BLACK), poly([[0.42, 0.2], [0.5, 0.36], [0.58, 0.2]], BLACK)]),
  BY: H([RED, GREEN], [box(0, 0, 0.1, 1, WHITE), box(0.02, 0.1, 0.06, 0.8, RED)], [2, 1]),
  BE: V([BLACK, YEL, RED]),
  BZ: S(0x003f87, [box(0, 0, 1, 0.1, RED), box(0, 0.9, 1, 0.1, RED), disc(0.5, 0.5, 0.3, WHITE), disc(0.5, 0.5, 0.25, 0x2e7d32)]),
  BJ: S(YEL, [box(0, 0, 0.4, 1, GREEN), box(0.4, 0.5, 0.6, 0.5, RED)]),
  BT: S(ORANGE, [poly([[0, 0], [1, 0], [0, 1]], YEL), disc(0.5, 0.5, 0.13, WHITE)]),
  BO: H([RED, YEL, GREEN]),
  BA: S(0x002395, [poly([[0.3, 0], [0.78, 0], [0.78, 1]], YEL), ...[0.12, 0.3, 0.48, 0.66, 0.84].map((t) => star(0.28 + 0.5 * t, t, 0.05, WHITE))]),
  BW: H([SKY, WHITE, BLACK, WHITE, SKY], [], [4, 1, 2, 1, 4]),
  BR: S(0x009b3a, [poly([[0.5, 0.1], [0.92, 0.5], [0.5, 0.9], [0.08, 0.5]], YEL), disc(0.5, 0.5, 0.24, 0x002776), line(0.3, 0.52, 0.7, 0.44, 0.04, WHITE)]),
  BN: S(YEL, [poly([[0, 0.1], [0, 0.34], [1, 0.9], [1, 0.66]], WHITE), poly([[0, 0.34], [0, 0.56], [1, 1], [1, 0.9]], BLACK), disc(0.5, 0.5, 0.14, RED)]),
  BG: H([WHITE, GREEN, RED]),
  BF: H([RED, GREEN], [star(0.5, 0.5, 0.22, YEL)]),
  BI: S(GREEN, [
    poly([[0, 0], [1, 0], [0.5, 0.5]], RED), poly([[0, 1], [1, 1], [0.5, 0.5]], RED),
    line(0, 0, 1, 1, 0.12, WHITE), line(1, 0, 0, 1, 0.12, WHITE),
    disc(0.5, 0.5, 0.18, WHITE), star(0.5, 0.42, 0.06, RED), star(0.44, 0.56, 0.06, RED), star(0.56, 0.56, 0.06, RED),
  ]),
  CV: H([0x003893, WHITE, RED, WHITE, 0x003893], [...starRing(0.4, 0.62, 0.28, 10, 0.04, YEL)], [6, 1, 1, 1, 3]),
  KH: H([BLUE, RED, BLUE], [box(0.38, 0.5, 0.24, 0.14, WHITE), poly([[0.36, 0.5], [0.5, 0.34], [0.64, 0.5]], WHITE)], [1, 2, 1]),
  CM: V([GREEN, RED, YEL], [star(0.5, 0.5, 0.15, YEL)]),
  CA: V([RED, WHITE, RED], [poly([[0.5, 0.18], [0.56, 0.34], [0.68, 0.28], [0.65, 0.5], [0.76, 0.52], [0.58, 0.68], [0.6, 0.78], [0.5, 0.74], [0.4, 0.78], [0.42, 0.68], [0.24, 0.52], [0.35, 0.5], [0.32, 0.28], [0.44, 0.34]], RED)], [1, 2, 1]),
  CF: H([BLUE, WHITE, GREEN, YEL], [box(0.43, 0, 0.14, 1, RED), star(0.12, 0.12, 0.09, YEL)]),
  TD: V([0x002664, YEL, RED]),
  CL: H([WHITE, RED], [box(0, 0, 0.33, 0.5, 0x0039a6), star(0.165, 0.25, 0.12, WHITE)]),
  CN: S(RED, [star(0.18, 0.27, 0.17, YEL), star(0.36, 0.1, 0.05, YEL), star(0.43, 0.2, 0.05, YEL), star(0.43, 0.33, 0.05, YEL), star(0.36, 0.43, 0.05, YEL)]),
  CO: H([YEL, BLUE, RED], [], [2, 1, 1]),
  KM: H([YEL, WHITE, RED, 0x3a75c4], [poly([[0, 0], [0.45, 0.5], [0, 1]], GREEN), crescent(0.12, 0.5, 0.12, WHITE, GREEN)]),
  CG: S(YEL, [poly([[0, 0], [0.66, 0], [0, 1]], GREEN), poly([[1, 0], [1, 1], [0.34, 1]], RED)]),
  CD: S(0x00a1de, [poly([[0, 0.78], [0, 1], [0.22, 1], [1, 0.22], [1, 0], [0.78, 0]], YEL), poly([[0, 0.86], [0, 1], [0.14, 1], [1, 0.14], [1, 0], [0.86, 0]], RED), star(0.13, 0.2, 0.12, YEL)]),
  CR: H([BLUE, WHITE, RED, WHITE, BLUE], [], [1, 1, 3, 1, 1]),
  CI: V([ORANGE, WHITE, GREEN]),
  HR: H([RED, WHITE, 0x171796], [box(0.4, 0.28, 0.2, 0.44, RED), box(0.4, 0.28, 0.1, 0.11, WHITE), box(0.5, 0.39, 0.1, 0.11, WHITE), box(0.4, 0.5, 0.1, 0.11, WHITE), box(0.5, 0.61, 0.1, 0.11, WHITE)]),
  CU: H([BLUE, WHITE, BLUE, WHITE, BLUE], [poly([[0, 0], [0.5, 0.5], [0, 1]], RED), star(0.17, 0.5, 0.1, WHITE)]),
  CY: S(WHITE, [disc(0.5, 0.44, 0.17, 0xd57800), line(0.3, 0.76, 0.7, 0.76, 0.05, 0x3f8f3f)]),
  CZ: H([WHITE, 0xd7141a], [poly([[0, 0], [0.5, 0.5], [0, 1]], 0x11457e)]),
  DK: NORDIC(RED, WHITE),
  DJ: H([0x6ab2e7, 0x12ad2b], [poly([[0, 0], [0.45, 0.5], [0, 1]], WHITE), star(0.14, 0.5, 0.1, RED)]),
  DM: CROSS(GREEN, YEL, 0.2, 0.5, [disc(0.5, 0.5, 0.2, RED)], { color: BLACK, th: 0.1 }),
  DO: Q([BLUE, RED, RED, BLUE], [box(0.45, 0, 0.1, 1, WHITE), box(0, 0.42, 1, 0.16, WHITE), box(0.46, 0.4, 0.08, 0.2, GREEN)]),
  EC: H([YEL, BLUE, RED], [disc(0.5, 0.5, 0.12, 0x8a7a2a)], [2, 1, 1]),
  EG: H([RED, WHITE, BLACK], [disc(0.5, 0.5, 0.1, 0xc09300)]),
  SV: H([0x0f47af, WHITE, 0x0f47af], [poly([[0.5, 0.36], [0.62, 0.62], [0.38, 0.62]], 0x3a8a3a)]),
  GQ: H([0x3e9a00, WHITE, RED], [poly([[0, 0], [0.3, 0.5], [0, 1]], 0x0073ce)]),
  ER: S(GREEN, [box(0, 0.5, 1, 0.5, 0x4189dd), poly([[0, 0], [1, 0.5], [0, 1]], RED), disc(0.2, 0.5, 0.1, YEL)]),
  EE: H([0x0072ce, BLACK, WHITE]),
  SZ: H([0x3e5eb9, YEL, 0xb10c0c, YEL, 0x3e5eb9], [box(0.3, 0.38, 0.4, 0.24, BLACK), box(0.3, 0.46, 0.4, 0.08, WHITE)], [1, 0.5, 3, 0.5, 1]),
  ET: H([GREEN, YEL, RED], [disc(0.5, 0.5, 0.2, 0x0f47af), star(0.5, 0.5, 0.14, YEL)]),
  FJ: S(0x68bfe5, [...unionJack(0, 0, 0.5, 0.5, 0x002868), box(0.7, 0.3, 0.2, 0.4, WHITE), box(0.7, 0.3, 0.2, 0.14, RED)]),
  FI: CROSS(WHITE, 0x003580, 0.22, 0.36),
  FR: V([0x002395, WHITE, 0xed2939]),
  GA: H([0x009e60, YEL, 0x3a75c4]),
  GM: H([RED, WHITE, 0x0c1c8c, WHITE, GREEN], [], [6, 1, 4, 1, 6]),
  GE: CROSS(WHITE, RED, 0.2, 0.5, [
    box(0.19, 0.2, 0.04, 0.14, RED), box(0.14, 0.25, 0.14, 0.04, RED),
    box(0.77, 0.2, 0.04, 0.14, RED), box(0.72, 0.25, 0.14, 0.04, RED),
    box(0.19, 0.68, 0.04, 0.14, RED), box(0.14, 0.73, 0.14, 0.04, RED),
    box(0.77, 0.68, 0.04, 0.14, RED), box(0.72, 0.73, 0.14, 0.04, RED),
  ]),
  DE: H([BLACK, 0xdd0000, 0xffce00]),
  GH: H([RED, YEL, GREEN], [star(0.5, 0.5, 0.18, BLACK)]),
  GR: H(alternating(0x0d5eaf, WHITE, 9), [box(0, 0, 0.42, 0.56, 0x0d5eaf), box(0.17, 0, 0.08, 0.56, WHITE), box(0, 0.24, 0.42, 0.08, WHITE)]),
  GD: Q([YEL, GREEN, GREEN, YEL], [box(0, 0, 1, 0.1, RED), box(0, 0.9, 1, 0.1, RED), box(0, 0, 0.07, 1, RED), box(0.93, 0, 0.07, 1, RED), disc(0.5, 0.5, 0.15, RED), star(0.5, 0.5, 0.11, YEL)]),
  GT: V([0x4997d0, WHITE, 0x4997d0], [disc(0.5, 0.5, 0.1, 0x4a8c2a)]),
  GN: V([RED, YEL, GREEN]),
  GW: S(YEL, [box(0, 0, 0.34, 1, RED), box(0.34, 0.5, 0.66, 0.5, GREEN), star(0.17, 0.5, 0.13, BLACK)]),
  GY: S(GREEN, [poly([[0, 0], [1, 0.5], [0, 1]], WHITE), poly([[0, 0.05], [0.92, 0.5], [0, 0.95]], YEL), poly([[0, 0], [0.45, 0.5], [0, 1]], BLACK), poly([[0, 0.06], [0.4, 0.5], [0, 0.94]], RED)]),
  HT: H([0x00209f, 0xd21034], [box(0.38, 0.36, 0.24, 0.28, WHITE)]),
  HN: H([0x0073cf, WHITE, 0x0073cf], [star(0.5, 0.5, 0.06, 0x0073cf), star(0.4, 0.42, 0.05, 0x0073cf), star(0.6, 0.42, 0.05, 0x0073cf), star(0.4, 0.58, 0.05, 0x0073cf), star(0.6, 0.58, 0.05, 0x0073cf)]),
  HU: H([0xcd2a3e, WHITE, 0x436f4d]),
  IS: CROSS(0x02529c, WHITE, 0.26, 0.36, [], { color: 0xdc1e35, th: 0.13 }),
  IN: H([0xff9933, WHITE, 0x138808], [disc(0.5, 0.5, 0.13, 0x000080), disc(0.5, 0.5, 0.1, WHITE), disc(0.5, 0.5, 0.03, 0x000080)]),
  ID: H([0xe70011, WHITE]),
  IR: H([0x239f40, WHITE, 0xda0000], [disc(0.5, 0.5, 0.1, 0xda0000), box(0.46, 0.36, 0.08, 0.28, WHITE)]),
  IQ: H([RED, WHITE, BLACK], [box(0.32, 0.42, 0.36, 0.16, GREEN)]),
  IE: V([0x169b62, WHITE, 0xff883e]),
  IL: S(WHITE, [box(0, 0.1, 1, 0.1, 0x0038b8), box(0, 0.8, 1, 0.1, 0x0038b8), star(0.5, 0.5, 0.18, 0x0038b8, 6)]),
  IT: V([0x009246, WHITE, 0xce2b37]),
  JM: S(GREEN, [poly([[0, 0], [1, 0], [0.5, 0.5]], BLACK), poly([[0, 1], [1, 1], [0.5, 0.5]], BLACK), line(0, 0, 1, 1, 0.14, YEL), line(1, 0, 0, 1, 0.14, YEL)]),
  JP: S(WHITE, [disc(0.5, 0.5, 0.3, 0xbc002d)]),
  JO: H([BLACK, WHITE, GREEN], [poly([[0, 0], [0.5, 0.5], [0, 1]], RED), star(0.17, 0.5, 0.07, WHITE, 7)]),
  KZ: S(0x00afca, [disc(0.5, 0.42, 0.17, 0xfec50c), rays(0.5, 0.42, 0.2, 0.28, 16, 0.025, 0xfec50c), box(0.3, 0.74, 0.4, 0.05, 0xfec50c)]),
  KE: H([BLACK, WHITE, RED, WHITE, GREEN], [disc(0.5, 0.5, 0.17, RED), box(0.47, 0.3, 0.06, 0.4, BLACK), box(0.38, 0.47, 0.24, 0.06, WHITE)], [3, 0.5, 3, 0.5, 3]),
  KI: H([0xce1126, 0x003f87], [arcPoly(0.5, 0.5, 0.2, 180, 360, YEL), box(0, 0.62, 1, 0.07, WHITE), box(0, 0.78, 1, 0.07, WHITE)]),
  KP: H([0x024fa2, WHITE, 0xed1c27, WHITE, 0x024fa2], [disc(0.35, 0.5, 0.2, WHITE), star(0.35, 0.5, 0.17, 0xed1c27)], [1, 0.2, 3, 0.2, 1]),
  KR: S(WHITE, [disc(0.5, 0.5, 0.2, 0xcd2e3a), arcPoly(0.5, 0.5, 0.2, 0, 180, 0x0047a0), line(0.12, 0.2, 0.26, 0.32, 0.04, BLACK), line(0.88, 0.2, 0.74, 0.32, 0.04, BLACK), line(0.12, 0.8, 0.26, 0.68, 0.04, BLACK), line(0.88, 0.8, 0.74, 0.68, 0.04, BLACK)]),
  XK: S(0x244aa5, [poly([[0.35, 0.58], [0.42, 0.44], [0.55, 0.42], [0.65, 0.52], [0.58, 0.64], [0.45, 0.68]], 0xd0a650), star(0.3, 0.24, 0.05, WHITE), star(0.4, 0.2, 0.05, WHITE), star(0.5, 0.19, 0.05, WHITE), star(0.6, 0.2, 0.05, WHITE), star(0.7, 0.24, 0.05, WHITE)]),
  KW: H([0x007a3d, WHITE, 0xce1126], [poly([[0, 0], [0.3, 0.5], [0, 1]], BLACK)]),
  KG: S(RED, [disc(0.5, 0.5, 0.24, YEL), rays(0.5, 0.5, 0.26, 0.32, 20, 0.02, YEL), disc(0.5, 0.5, 0.15, RED)]),
  LA: H([0xce1126, 0x002868, 0xce1126], [disc(0.5, 0.5, 0.17, WHITE)], [1, 2, 1]),
  LV: H([0x9e3039, WHITE, 0x9e3039], [], [2, 1, 2]),
  LB: H([0xed1c24, WHITE, 0xed1c24], [poly([[0.5, 0.28], [0.62, 0.62], [0.38, 0.62]], 0x00a651), box(0.48, 0.62, 0.04, 0.1, BROWN)], [1, 2, 1]),
  LS: H([0x00209f, WHITE, 0x009543], [poly([[0.5, 0.36], [0.58, 0.62], [0.42, 0.62]], BLACK)], [3, 4, 3]),
  LR: H(alternating(0xbf0a30, WHITE, 11), [box(0, 0, 0.36, 0.55, 0x002868), star(0.18, 0.27, 0.13, WHITE)]),
  LY: H([0xe70013, BLACK, 0x239e46], [crescent(0.46, 0.5, 0.15, WHITE, BLACK), star(0.55, 0.5, 0.06, WHITE)], [1, 2, 1]),
  LI: H([0x002b7f, 0xce1126], [box(0.12, 0.12, 0.1, 0.1, YEL)]),
  LT: H([0xfdb913, 0x006a44, 0xc1272d]),
  LU: H([0xed2939, WHITE, 0x00a1de]),
  MG: S(RED, [box(0, 0, 0.33, 1, WHITE), box(0.33, 0.5, 0.67, 0.5, 0x007e3a)]),
  MW: H([BLACK, 0xce1126, 0x339e35], [arcPoly(0.5, 0.33, 0.2, 180, 360, 0xce1126), rays(0.5, 0.33, 0.24, 0.3, 11, 0.02, 0xce1126)]),
  MY: H(alternating(0xcc0001, WHITE, 8), [box(0, 0, 0.5, 0.5, 0x010066), crescent(0.2, 0.25, 0.14, YEL, 0x010066), star(0.31, 0.25, 0.08, YEL, 14)]),
  MV: S(0xd21034, [box(0.2, 0.2, 0.6, 0.6, 0x007e3a), crescent(0.5, 0.5, 0.15, WHITE, 0x007e3a)]),
  ML: V([0x14b53a, 0xfcd116, 0xce1126]),
  MT: V([WHITE, 0xcf142b], [box(0.07, 0.1, 0.05, 0.2, GREY), box(0.02, 0.17, 0.15, 0.05, GREY)]),
  MH: S(0x003893, [line(0, 1, 1, 0.1, 0.16, ORANGE), line(0, 1, 1, 0.1, 0.07, WHITE), star(0.18, 0.2, 0.14, WHITE, 8)]),
  MR: S(0x006233, [box(0, 0, 1, 0.14, RED), box(0, 0.86, 1, 0.14, RED), crescent(0.5, 0.5, 0.24, YEL, 0x006233), star(0.5, 0.4, 0.07, YEL)]),
  MU: H([0xea2839, 0x1a206d, 0xffd500, 0x00a551]),
  MX: V([0x006847, WHITE, 0xce1126], [disc(0.5, 0.5, 0.1, BROWN)]),
  FM: S(0x75b2dd, [star(0.5, 0.22, 0.09, WHITE), star(0.5, 0.78, 0.09, WHITE), star(0.3, 0.5, 0.09, WHITE), star(0.7, 0.5, 0.09, WHITE)]),
  MD: V([0x0046ae, 0xffd200, 0xcc092f], [disc(0.5, 0.5, 0.1, BROWN)]),
  MC: H([0xce1126, WHITE]),
  MN: V([0xc4272f, 0x015197, 0xc4272f], [disc(0.17, 0.3, 0.05, 0xf9cf02), box(0.15, 0.4, 0.04, 0.3, 0xf9cf02), box(0.11, 0.5, 0.12, 0.04, 0xf9cf02)], [1, 2, 1]),
  ME: S(YEL, [box(0.04, 0.07, 0.92, 0.86, 0xc40308), disc(0.5, 0.5, 0.15, YEL)]),
  MA: S(0xc1272d, [star(0.5, 0.5, 0.3, 0x006233), star(0.5, 0.5, 0.15, 0xc1272d)]),
  MZ: H([0x007168, WHITE, BLACK, WHITE, 0xfce100], [poly([[0, 0], [0.4, 0.5], [0, 1]], 0xd21034), star(0.13, 0.5, 0.11, YEL)], [3, 0.4, 3, 0.4, 3]),
  MM: H([0xfecb00, 0x34b233, 0xea2839], [star(0.5, 0.52, 0.32, WHITE)]),
  NA: S(0x009543, [poly([[0, 0], [1, 0], [0, 1]], 0x003580), line(0, 1, 1, 0, 0.3, WHITE), line(0, 1, 1, 0, 0.2, 0xd21034), disc(0.17, 0.22, 0.1, 0xffce00)]),
  NR: S(0x002b7f, [box(0, 0.46, 1, 0.08, YEL), star(0.2, 0.74, 0.1, WHITE, 12)]),
  NP: S(0x003893, [poly([[0.2, 0.03], [0.78, 0.5], [0.42, 0.5], [0.78, 0.97], [0.2, 0.97]], 0xdc143c), disc(0.33, 0.3, 0.07, WHITE), disc(0.33, 0.74, 0.08, WHITE)]),
  NL: H([0xae1c28, WHITE, 0x21468b]),
  NZ: S(0x00247d, [...unionJack(0, 0, 0.5, 0.5, 0x00247d), star(0.78, 0.25, 0.07, RED), star(0.7, 0.5, 0.07, RED), star(0.86, 0.5, 0.07, RED), star(0.78, 0.78, 0.07, RED)]),
  NI: H([0x0067c6, WHITE, 0x0067c6], [disc(0.5, 0.5, 0.12, 0x8a8a2a)]),
  NE: H([0xe05206, WHITE, 0x0db02b], [disc(0.5, 0.5, 0.11, 0xe05206)]),
  NG: V([0x008751, WHITE, 0x008751]),
  MK: S(0xd20000, [...rayStrokes(0.5, 0.5, 8, 0.09, 0xffe600), disc(0.5, 0.5, 0.17, 0xffe600), disc(0.5, 0.5, 0.12, 0xd20000)]),
  NO: NORDIC(0xba0c2f, WHITE, 0x00205b),
  OM: H([WHITE, 0xdb161b, 0x008000], [box(0, 0, 0.3, 1, 0xdb161b), box(0.06, 0.12, 0.1, 0.1, WHITE)]),
  PK: S(0x01411c, [box(0, 0, 0.25, 1, WHITE), crescent(0.62, 0.5, 0.24, WHITE, 0x01411c), star(0.72, 0.4, 0.09, WHITE)]),
  PW: S(0x4aadd6, [disc(0.45, 0.5, 0.3, 0xffde00)]),
  PS: H([BLACK, WHITE, 0x007a3d], [poly([[0, 0], [0.4, 0.5], [0, 1]], 0xce1126)]),
  PA: Q([WHITE, 0xd21034, 0x005293, WHITE], [star(0.25, 0.25, 0.11, 0x005293), star(0.75, 0.75, 0.11, 0xd21034)]),
  PG: S(0xce1126, [poly([[0, 1], [1, 1], [1, 0]], BLACK), star(0.75, 0.75, 0.05, WHITE), star(0.65, 0.85, 0.04, WHITE), star(0.85, 0.65, 0.04, WHITE), disc(0.28, 0.32, 0.1, YEL)]),
  PY: H([0xd52b1e, WHITE, 0x0038a8], [disc(0.5, 0.5, 0.1, 0x3a7d44)]),
  PE: V([0xd91023, WHITE, 0xd91023]),
  PH: H([0x0038a8, 0xce1126], [poly([[0, 0], [0.5, 0.5], [0, 1]], WHITE), disc(0.17, 0.5, 0.08, 0xfcd116), star(0.05, 0.22, 0.05, 0xfcd116), star(0.05, 0.78, 0.05, 0xfcd116), star(0.4, 0.5, 0.05, 0xfcd116)]),
  PL: H([WHITE, 0xdc143c]),
  PT: V([0x006600, 0xff0000], [disc(0.4, 0.5, 0.18, YEL), disc(0.4, 0.5, 0.11, 0xff0000), box(0.36, 0.44, 0.08, 0.12, WHITE)], [2, 3]),
  QA: S(0x8a1538, [serratedHoist(0.3, 0.42, 9, WHITE)]),
  RO: V([0x002b7f, 0xfcd116, 0xce1126]),
  RU: H([WHITE, 0x0039a6, 0xd52b1e]),
  RW: H([0x00a1de, 0xfad201, 0x20603d], [disc(0.84, 0.25, 0.12, 0xe5be01), rays(0.84, 0.25, 0.14, 0.2, 12, 0.02, 0xe5be01)], [2, 1, 1]),
  KN: S(RED, [poly([[0, 0], [1, 0], [0, 1]], 0x009e49), line(0, 1, 1, 0, 0.42, YEL), line(0, 1, 1, 0, 0.3, BLACK), star(0.42, 0.62, 0.06, WHITE), star(0.58, 0.38, 0.06, WHITE)]),
  LC: S(0x66ccff, [poly([[0.5, 0.15], [0.74, 0.78], [0.26, 0.78]], WHITE), poly([[0.5, 0.25], [0.68, 0.72], [0.32, 0.72]], BLACK), poly([[0.5, 0.45], [0.68, 0.78], [0.32, 0.78]], YEL)]),
  VC: V([0x0072c6, 0xfcd116, 0x009e60], [poly([[0.5, 0.2], [0.56, 0.3], [0.5, 0.4], [0.44, 0.3]], 0x009e60), poly([[0.4, 0.4], [0.46, 0.5], [0.4, 0.6], [0.34, 0.5]], 0x009e60), poly([[0.6, 0.4], [0.66, 0.5], [0.6, 0.6], [0.54, 0.5]], 0x009e60)], [1, 2, 1]),
  WS: S(0xce1126, [box(0, 0, 0.5, 0.5, 0x002b7f), star(0.25, 0.14, 0.06, WHITE), star(0.16, 0.26, 0.05, WHITE), star(0.34, 0.26, 0.05, WHITE), star(0.2, 0.38, 0.05, WHITE), star(0.3, 0.32, 0.04, WHITE)]),
  SM: H([WHITE, 0x5eb6e4], [disc(0.5, 0.5, 0.1, 0xc9a24a)]),
  ST: H([0x12ad2b, 0xffce00, 0x12ad2b], [poly([[0, 0], [0.3, 0.5], [0, 1]], 0xd21034), star(0.5, 0.5, 0.12, BLACK), star(0.76, 0.5, 0.12, BLACK)], [1, 2, 1]),
  SA: S(0x006c35, [box(0.2, 0.3, 0.6, 0.1, WHITE), box(0.25, 0.46, 0.4, 0.05, WHITE), line(0.2, 0.7, 0.8, 0.7, 0.05, WHITE)]),
  SN: V([0x00853f, 0xfdef42, 0xe31b23], [star(0.5, 0.5, 0.15, 0x00853f)]),
  RS: H([0xc6363c, 0x0c4076, WHITE], [box(0.12, 0.3, 0.14, 0.4, 0xc6363c), box(0.14, 0.32, 0.1, 0.1, WHITE)]),
  SC: S(RED, [
    poly([[0, 1], [0, 0], [0.33, 0]], 0x003f87),
    poly([[0, 1], [0.33, 0], [0.66, 0]], 0xfcd856),
    poly([[0, 1], [0.66, 0], [1, 0], [1, 0.33]], 0xd62828),
    poly([[0, 1], [1, 0.33], [1, 0.66]], WHITE),
    poly([[0, 1], [1, 0.66], [1, 1]], 0x007a33),
  ]),
  SL: H([0x1eb53a, WHITE, 0x0072c6]),
  SG: H([0xef3340, WHITE], [crescent(0.2, 0.25, 0.17, WHITE, 0xef3340), ...starRing(0.34, 0.25, 0.1, 5, 0.04, WHITE)]),
  SK: H([WHITE, 0x0b4ea2, 0xee1c25], [box(0.14, 0.2, 0.2, 0.52, 0xee1c25), box(0.22, 0.28, 0.04, 0.3, WHITE), box(0.18, 0.36, 0.12, 0.04, WHITE)]),
  SI: H([WHITE, 0x005da4, 0xed1c24], [box(0.14, 0.2, 0.16, 0.38, 0x005da4), box(0.17, 0.26, 0.1, 0.06, WHITE)]),
  SB: S(0x215b33, [poly([[0, 0], [1, 0], [0, 1]], 0x0051ba), line(0, 1, 1, 0, 0.08, 0xfcd116), star(0.1, 0.1, 0.06, WHITE), star(0.28, 0.1, 0.06, WHITE), star(0.1, 0.28, 0.06, WHITE), star(0.19, 0.19, 0.06, WHITE), star(0.37, 0.28, 0.01, WHITE)]),
  SO: S(0x4189dd, [star(0.5, 0.5, 0.26, WHITE)]),
  ZA: H([0xde3831, 0x002395], [
    line(0, 0.04, 0.4, 0.5, 0.26, WHITE), line(0, 0.96, 0.4, 0.5, 0.26, WHITE), line(0.4, 0.5, 1, 0.5, 0.3, WHITE),
    line(0, 0.04, 0.4, 0.5, 0.16, 0x007a4d), line(0, 0.96, 0.4, 0.5, 0.16, 0x007a4d), line(0.4, 0.5, 1, 0.5, 0.2, 0x007a4d),
    poly([[0, 0.18], [0.3, 0.5], [0, 0.82]], BLACK),
  ]),
  SS: H([BLACK, WHITE, 0xda121a, WHITE, 0x078930], [poly([[0, 0], [0.42, 0.5], [0, 1]], 0x0f47af), star(0.12, 0.5, 0.1, YEL)], [3, 0.5, 3, 0.5, 3]),
  ES: H([0xaa151b, 0xf1bf00, 0xaa151b], [box(0.2, 0.36, 0.1, 0.28, 0xad1519)], [1, 2, 1]),
  LK: S(0x8d153a, [box(0.05, 0.08, 0.1, 0.84, 0x00534e), box(0.15, 0.08, 0.1, 0.84, 0xeb7400), box(0.28, 0.08, 0.68, 0.84, 0xffbe29), box(0.31, 0.14, 0.62, 0.72, 0x8d153a), disc(0.62, 0.5, 0.13, 0xffbe29)]),
  SD: H([0xd21034, WHITE, BLACK], [poly([[0, 0], [0.4, 0.5], [0, 1]], 0x007229)]),
  SR: H([0x377e3f, WHITE, 0xb40a2d, WHITE, 0x377e3f], [star(0.5, 0.5, 0.19, 0xecc81d)], [2, 0.5, 4, 0.5, 2]),
  SE: NORDIC(0x006aa7, 0xfecc00),
  CH: S(0xd52b1e, [box(0.43, 0.2, 0.14, 0.6, WHITE), box(0.3, 0.43, 0.4, 0.14, WHITE)]),
  SY: H([0xce1126, WHITE, BLACK], [star(0.36, 0.5, 0.08, 0x007a3d), star(0.64, 0.5, 0.08, 0x007a3d)]),
  TW: S(0xfe0000, [box(0, 0, 0.5, 0.5, 0x000095), disc(0.25, 0.25, 0.1, WHITE), rays(0.25, 0.25, 0.12, 0.2, 12, 0.03, WHITE)]),
  TJ: H([0xcc0000, WHITE, 0x006600], [box(0.4, 0.42, 0.2, 0.1, 0xf8c300), ...starRing(0.5, 0.34, 0.1, 7, 0.03, 0xf8c300)], [2, 3, 2]),
  TZ: S(0x1eb53a, [poly([[1, 1], [1, 0], [0, 1]], 0x00a3dd), line(0, 1, 1, 0, 0.5, YEL), line(0, 1, 1, 0, 0.38, BLACK)]),
  TH: H([0xa51931, WHITE, 0x2d2a4a, WHITE, 0xa51931], [], [1, 1, 2, 1, 1]),
  TL: S(0xdc241f, [poly([[0, 0], [0.7, 0.5], [0, 1]], 0xffc726), poly([[0, 0], [0.4, 0.5], [0, 1]], BLACK), star(0.12, 0.5, 0.1, WHITE)]),
  TG: H([0x006a4e, 0xffce00, 0x006a4e, 0xffce00, 0x006a4e], [box(0, 0, 0.4, 0.6, 0xd21034), star(0.2, 0.3, 0.13, WHITE)]),
  TO: S(0xc10000, [box(0, 0, 0.4, 0.5, WHITE), box(0.17, 0.08, 0.06, 0.34, 0xc10000), box(0.07, 0.22, 0.26, 0.06, 0xc10000)]),
  TT: S(0xce1126, [line(0, 0, 1, 1, 0.5, WHITE), line(0, 0, 1, 1, 0.34, BLACK)]),
  TN: S(0xe70013, [disc(0.5, 0.5, 0.27, WHITE), crescent(0.48, 0.5, 0.19, 0xe70013, WHITE), star(0.54, 0.5, 0.08, 0xe70013)]),
  TR: S(0xe30a17, [crescent(0.42, 0.5, 0.3, WHITE, 0xe30a17), star(0.6, 0.5, 0.14, WHITE)]),
  TM: S(0x00843d, [box(0.1, 0, 0.16, 1, 0xd22630), disc(0.12, 0.2, 0.05, WHITE), disc(0.12, 0.5, 0.05, WHITE), disc(0.12, 0.8, 0.05, WHITE), crescent(0.4, 0.18, 0.14, WHITE, 0x00843d), ...starRing(0.52, 0.2, 0.06, 5, 0.025, WHITE)]),
  TV: S(0x009fca, [...unionJack(0, 0, 0.5, 0.5, 0x009fca), star(0.74, 0.3, 0.06, YEL), star(0.86, 0.5, 0.06, YEL), star(0.7, 0.7, 0.06, YEL), star(0.9, 0.78, 0.06, YEL)]),
  UG: H([BLACK, 0xfcdc04, 0xd90000, BLACK, 0xfcdc04, 0xd90000], [disc(0.5, 0.5, 0.17, WHITE), disc(0.5, 0.5, 0.08, BLACK)]),
  UA: H([0x0057b7, 0xffd700]),
  AE: H([0x00732f, WHITE, BLACK], [box(0, 0, 0.26, 1, 0xff0000)]),
  GB: S(0x012169, unionJack(0, 0, 1, 1)),
  US: H(alternating(0xb22234, WHITE, 13), [box(0, 0, 0.4, 0.54, 0x3c3b6e), ...starGrid(0.07, 0.1, 4, 3, 0.09, 0.15, 0.035, WHITE)]),
  UY: H(alternating(WHITE, 0x0038a8, 9), [box(0, 0, 0.34, 0.56, WHITE), disc(0.17, 0.28, 0.13, 0xfcd116), rays(0.17, 0.28, 0.14, 0.2, 12, 0.02, 0xfcd116)]),
  UZ: H([0x0099b5, 0xce1126, WHITE, 0xce1126, 0x1eb53a], [crescent(0.1, 0.16, 0.1, WHITE, 0x0099b5), ...starRing(0.28, 0.16, 0.08, 5, 0.025, WHITE)], [3, 0.25, 3, 0.25, 3]),
  VU: H([0xd21034, 0x009543], [poly([[0, 0], [0.45, 0.5], [0, 1]], BLACK), line(0, 0.12, 0.4, 0.5, 0.07, YEL), line(0, 0.88, 0.4, 0.5, 0.07, YEL), line(0.4, 0.5, 1, 0.5, 0.07, YEL)]),
  VA: V([0xffe000, WHITE], [box(0.7, 0.3, 0.06, 0.4, 0xc8a040), box(0.64, 0.4, 0.18, 0.05, 0xc8a040)]),
  VE: H([0xffcc00, 0x00247d, 0xcf142b], [...starRing(0.5, 0.62, 0.26, 8, 0.04, WHITE, 200)]),
  VN: S(0xda251d, [star(0.5, 0.5, 0.3, 0xffff00)]),
  YE: H([0xce1126, WHITE, BLACK]),
  ZM: S(0x198a00, [box(0.62, 0.5, 0.1, 0.5, 0xde2010), box(0.72, 0.5, 0.1, 0.5, BLACK), box(0.82, 0.5, 0.1, 0.5, 0xef7d00), disc(0.77, 0.32, 0.07, 0xef7d00)]),
  ZW: H([0x006400, 0xffd200, 0xd40000, BLACK, 0xd40000, 0xffd200, 0x006400], [poly([[0, 0], [0.4, 0.5], [0, 1]], WHITE), poly([[0, 0.1], [0.32, 0.5], [0, 0.9]], BLACK), poly([[0, 0.16], [0.26, 0.5], [0, 0.84]], WHITE), star(0.1, 0.5, 0.09, 0xd40000)]),
});

/** Ülke kodlarının tamamı (testler: katalogdaki her ülkenin bir spec'i olmalı). */
export const COUNTRY_FLAG_CODES = Object.freeze(Object.keys(COUNTRY_FLAG_SPECS));
