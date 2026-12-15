// =====================================================================
// VANTAGE: World PvP - js/ui/BuildingArt.js
// Revizyon 42: 2.5D askeri bina çizimleri (Phaser Graphics ile VEKTÖREL; harici PNG yok).
//
//   Her bina 0..100 birimlik kare bir tuvale çizilir (eğik izdüşüm: ön yüz + sağ yan yüz + üst yüz, ışık sol-üstten,
//   gölge SAĞ-ALT köşeye düşer). Çizimler bir Graphics'e yapılır ve `generateTexture` ile DOKUYA pişirilir; harita bu dokuyu
//   Image olarak gösterir. Yani çizim yalnızca bina ilk göründüğünde BİR KEZ yapılır (doku önbelleği); harita güncellemelerinde
//   ve karelerde yeniden hesaplanmaz. Renk paleti: mat zeytin / haki / çelik grisi / pas.
//
//   Bu dosya saf çizim mantığıdır: yalnızca şu Graphics çağrılarını kullanır (testte kaydedilip PNG'ye çevrilebilir):
//   fillStyle, lineStyle, fillRect, strokeRect, fillCircle, strokeCircle, fillEllipse, beginPath, moveTo, lineTo,
//   closePath, fillPath, strokePath, lineBetween.
// =====================================================================

/** Dünya pikseli başına doku pikseli: en yakın zoom'da (6x) keskin kalır. 1 karo = 8 dünya pikseli. */
export const BUILDING_ART_RES = 6;
export const BUILDING_ART_TILE = 8;
export const TEX_PREFIX_ART = 'bart_';

/** Hangi binanın dokusu sahip rengine bağlı (flama / bayrak). Diğerleri sahipten bağımsız tek doku. */
export const ART_USES_ACCENT = Object.freeze({ CITY: true, DEFENSE_POST: true, FACTORY: true, PORT: true, SAM: false, MISSILE_SILO: false });

/** Mat askeri palet. Her malzeme: üst (en açık), ön, yan (en koyu). */
export const ART = Object.freeze({
  olive:    Object.freeze({ top: 0x7f8652, front: 0x646c3d, side: 0x4a5130 }),
  oliveDk:  Object.freeze({ top: 0x5f6640, front: 0x4a5030, side: 0x383d25 }),
  khaki:    Object.freeze({ top: 0xb9ad7e, front: 0x978d62, side: 0x756c4b }),
  steel:    Object.freeze({ top: 0xa3acb3, front: 0x7d8790, side: 0x5d666e }),
  steelDk:  Object.freeze({ top: 0x6c757d, front: 0x535b62, side: 0x3d4349 }),
  rust:     Object.freeze({ top: 0xa9643d, front: 0x874a2c, side: 0x643520 }),
  concrete: Object.freeze({ top: 0xb0ae9f, front: 0x8f8d80, side: 0x6e6c61 }),
  roof:     Object.freeze({ top: 0x8d969d, front: 0x6f7880, side: 0x535a61 }),
  pad: 0x2f352b,
  padLight: 0x3b4234,
  padEdge: 0x1b1f19,
  shadow: 0x0a0c0a,
  window: 0xffd37a,
  windowDim: 0x3a4148,
  warn: 0xd04a30,
  warnOrange: 0xdc8a3a,
  water: 0x1b3a52,
  waterLight: 0x2c5675,
  wood: 0x6b5a3c,
  black: 0x101214,
  white: 0xd6d6c8,
});

export const hash2 = (a, b) => ((Math.imul((a * 73856093) ^ (b * 19349663), 2654435761) >>> 0) % 1000) / 1000;

/** 0..100 birimlik tuval için çizim kalemi. */
export class Pen {
  constructor(g, size) {
    this.g = g;
    this.u = size / 100;
  }

  _w(w) { return Math.max(1, w * this.u); }

  poly(pts, color, alpha = 1) {
    const { g, u } = this;
    g.fillStyle(color, alpha);
    g.beginPath();
    g.moveTo(pts[0] * u, pts[1] * u);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] * u, pts[i + 1] * u);
    g.closePath();
    g.fillPath();
  }

  outline(pts, w, color, alpha = 1, close = true) {
    const { g, u } = this;
    g.lineStyle(this._w(w), color, alpha);
    g.beginPath();
    g.moveTo(pts[0] * u, pts[1] * u);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] * u, pts[i + 1] * u);
    if (close) g.closePath();
    g.strokePath();
  }

  line(x1, y1, x2, y2, w, color, alpha = 1) {
    const { g, u } = this;
    g.lineStyle(this._w(w), color, alpha);
    g.lineBetween(x1 * u, y1 * u, x2 * u, y2 * u);
  }

  rect(x, y, w, h, color, alpha = 1) {
    const { g, u } = this;
    g.fillStyle(color, alpha);
    g.fillRect(x * u, y * u, w * u, h * u);
  }

  rectLine(x, y, w, h, lw, color, alpha = 1) {
    const { g, u } = this;
    g.lineStyle(this._w(lw), color, alpha);
    g.strokeRect(x * u, y * u, w * u, h * u);
  }

  circle(x, y, r, color, alpha = 1) {
    const { g, u } = this;
    g.fillStyle(color, alpha);
    g.fillCircle(x * u, y * u, r * u);
  }

  ring(x, y, r, lw, color, alpha = 1) {
    const { g, u } = this;
    g.lineStyle(this._w(lw), color, alpha);
    g.strokeCircle(x * u, y * u, r * u);
  }

  ellipse(x, y, w, h, color, alpha = 1) {
    const { g, u } = this;
    g.fillStyle(color, alpha);
    g.fillEllipse(x * u, y * u, w * u, h * u);
  }

  /**
   * Eğik kutu. (x, y) = ÖN-SOL-ALT zemin köşesi, w = genişlik, h = yükseklik (yukarı), d = derinlik (sağ-yukarı).
   * Işık sol-üstten: üst yüz en açık, ön orta, sağ yan en koyu.
   */
  box(x, y, w, h, d, pal, opts = {}) {
    const dx = d * 0.5;
    const dy = d * 0.36;
    const top = opts.top ?? pal.top;
    const front = opts.front ?? pal.front;
    const side = opts.side ?? pal.side;
    this.poly([x + w, y, x + w + dx, y - dy, x + w + dx, y - h - dy, x + w, y - h], side);
    this.rect(x, y - h, w, h, front);
    this.poly([x, y - h, x + w, y - h, x + w + dx, y - h - dy, x + dx, y - h - dy], top);
    // ince kenar çizgileri: hacim okunur
    this.line(x, y - h, x + w, y - h, 0.7, 0xffffff, 0.16);
    this.line(x + w, y, x + w, y - h, 0.7, 0x000000, 0.28);
    return { dx, dy, top: y - h - dy, right: x + w + dx };
  }

  /** Eğik kutunun zemin gölgesi (sağ-alta uzar). */
  shadowBox(x, y, w, h, d, k = 0.55, alpha = 0.34) {
    const dx = d * 0.5;
    const dy = d * 0.36;
    const sx = h * k;
    const sy = h * k * 0.32;
    this.poly([x, y, x + dx, y - dy, x + w + dx, y - dy, x + w + dx + sx, y - dy + sy, x + w + sx, y + sy, x + sx, y + sy], ART.shadow, alpha);
  }

  /** Dikey silindir (baca, tank): gövde 3 şerit (açık / orta / koyu) + üst elips. (x, y) = sol-alt, w, h. */
  cyl(x, y, w, h, pal, topColor = null) {
    const a = w * 0.38;
    const b = w * 0.34;
    this.rect(x, y - h, a, h, pal.top);
    this.rect(x + a, y - h, b, h, pal.front);
    this.rect(x + a + b, y - h, w - a - b, h, pal.side);
    this.ellipse(x + w / 2, y, w, w * 0.34, pal.side);
    this.ellipse(x + w / 2, y - h, w, w * 0.34, topColor ?? pal.top);
    this.ellipse(x + w / 2, y - h, w * 0.62, w * 0.2, 0x000000, 0.35);
  }

  /** Silindirin gölgesi (sağ-alt). */
  shadowCyl(x, y, w, h, k = 0.6, alpha = 0.3) {
    const sx = h * k;
    const sy = h * k * 0.3;
    this.poly([x, y, x + w, y, x + w + sx, y + sy, x + sx, y + sy], ART.shadow, alpha);
  }

  /** Eğimli dikdörtgen (fırlatma rayı, radar paneli): (x, y) = taban orta, len, açı (derece, 0 = sağ, 90 = yukarı), kalınlık. */
  bar(x, y, len, deg, th, color, alpha = 1) {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = -Math.sin(r);
    const px = -s * (th / 2);
    const py = c * (th / 2);
    this.poly([x + px, y + py, x + c * len + px, y + s * len + py, x + c * len - px, y + s * len - py, x - px, y - py], color, alpha);
    return { x: x + c * len, y: y + s * len };
  }

  /** Işıklı pencere ızgarası (ön yüz). Deterministik: bazı pencereler sönük. */
  windows(x, y, w, h, cols, rows, seed, litRatio = 0.55) {
    const cw = w / cols;
    const ch = h / rows;
    const ww = Math.max(1.2, cw * 0.5);
    const wh = Math.max(1.4, ch * 0.5);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = hash2(seed + c * 7, r * 13 + seed) < litRatio;
        this.rect(x + c * cw + (cw - ww) / 2, y + r * ch + (ch - wh) / 2, ww, wh, lit ? ART.window : ART.windowDim, lit ? 0.7 : 0.9); // Revizyon 51: yanan pencere 0.7 (R50'de 0.62 fazla sönüktü)
      }
    }
  }

  /** Işıklı pencere ızgarası (SAĞ yan yüz: paralelogram dilimleri). */
  sideWindows(x, y, h, d, cols, rows, seed) {
    const dx = d * 0.5;
    const dy = d * 0.36;
    for (let c = 0; c < cols; c++) {
      const t0 = (c + 0.25) / cols;
      const t1 = (c + 0.75) / cols;
      for (let r = 0; r < rows; r++) {
        const v0 = (r + 0.28) / rows;
        const v1 = (r + 0.7) / rows;
        const lit = hash2(seed + c * 11, r * 5 + seed) < 0.5;
        this.poly([
          x + dx * t0, y - dy * t0 - h * (1 - v0),
          x + dx * t1, y - dy * t1 - h * (1 - v0),
          x + dx * t1, y - dy * t1 - h * (1 - v1),
          x + dx * t0, y - dy * t0 - h * (1 - v1),
        ], lit ? 0xe8b862 : ART.windowDim, lit ? 0.7 : 0.9);
      }
    }
  }

  /** Zemin tabanı: sıkıştırılmış toprak + ince kenar + deterministik leke. */
  pad(color = ART.pad, seed = 1) {
    this.rect(2, 2, 96, 96, ART.padEdge, 0.55);
    this.rect(3, 3, 94, 94, color, 0.96);
    this.rect(3, 3, 94, 3, 0xffffff, 0.05);
    for (let i = 0; i < 26; i++) {
      const x = 5 + hash2(seed, i) * 88;
      const y = 5 + hash2(i, seed + 3) * 88;
      this.rect(x, y, 2 + hash2(i, 5) * 4, 1 + hash2(5, i) * 2, i % 2 ? 0x000000 : 0xffffff, i % 2 ? 0.1 : 0.05);
    }
  }

  /** Tel örgü çit (yatay): iki tel + direkler + dikenli zigzag. */
  fenceH(x1, x2, y, post = 12) {
    this.line(x1, y, x2, y, 0.9, ART.steel.front, 0.9);
    this.line(x1, y - 4, x2, y - 4, 0.9, ART.steel.top, 0.75);
    let up = true;
    for (let x = x1; x < x2 - 3; x += 4) {
      this.line(x, up ? y : y - 4, x + 4, up ? y - 4 : y, 0.45, ART.steel.top, 0.5);
      up = !up;
    }
    for (let x = x1; x <= x2 + 0.1; x += post) this.line(x, y + 0.5, x, y - 7, 1.4, ART.steelDk.front, 1);
  }

  /** Tel örgü çit (dikey, sol ya da sağ kenar). */
  fenceV(x, y1, y2, post = 12) {
    this.line(x, y1, x, y2, 0.9, ART.steel.front, 0.85);
    this.line(x + 3, y1, x + 3, y2, 0.8, ART.steel.top, 0.65);
    for (let y = y1; y <= y2 + 0.1; y += post) this.line(x - 0.5, y, x + 0.5, y - 7, 1.4, ART.steelDk.front, 1);
  }

  /** Işık: küçük parlak nokta + yumuşak halka. */
  lamp(x, y, color, r = 2) {
    this.circle(x, y, r * 2.6, color, 0.16);
    this.circle(x, y, r * 1.7, color, 0.28);
    this.circle(x, y, r, color, 1);
    this.circle(x - r * 0.25, y - r * 0.25, r * 0.4, 0xffffff, 0.85);
  }
}

// ---------------------------------------------------------------------
// FABRİKA (2x2): iki yüksek baca (duman + ışık), metal çatı panelleri, kamuflaj ağı, tel çit
// ---------------------------------------------------------------------
function drawFactory(P) {
  P.pad(ART.pad, 11);
  // gölgeler (önce, hepsi sağ-alta)
  P.shadowBox(10, 90, 52, 24, 22, 0.55, 0.36);
  P.shadowCyl(52, 62, 8, 40, 0.7, 0.3);
  P.shadowCyl(62, 58, 8, 48, 0.7, 0.3);
  P.poly([66, 92, 98, 92, 98, 97, 70, 97], ART.shadow, 0.3);

  // ana salon: haki duvar, çelik çatı
  P.box(10, 90, 52, 24, 22, ART.khaki, { top: ART.roof.top });
  // çatı panel dikişleri (derinlik yönünde) + çapraz bağ
  const dx = 11;
  const dy = 7.9;
  for (let k = 1; k < 6; k++) {
    const x = 10 + (52 * k) / 6;
    P.line(x, 66, x + dx, 66 - dy, 0.6, ART.steelDk.side, 0.55);
  }
  P.line(10, 62, 62 + dx, 66 - dy - 4, 0.5, 0xffffff, 0.12);
  // çatı penceresi (ışıklık): iki küçük kutu
  P.box(18, 64, 11, 3, 5, ART.steelDk, { top: 0x9db2bd });
  P.box(36, 64, 11, 3, 5, ART.steelDk, { top: 0x9db2bd });
  // ön yüz: pencere şeridi (içeriden ışık) + büyük rampa kapısı
  P.rect(10, 70, 52, 1.2, 0x000000, 0.2);
  P.windows(13, 71, 24, 7, 6, 1, 3, 0.8);
  P.rect(40, 77, 16, 13, ART.rust.side);
  P.rect(40.8, 77.8, 14.4, 12.2, ART.rust.front);
  for (let k = 0; k < 5; k++) P.line(40.8, 80.3 + k * 2.4, 55.2, 80.3 + k * 2.4, 0.5, 0x000000, 0.28);
  P.rect(40, 77, 16, 1.3, ART.warnOrange, 0.9);
  // yan yüz pencereleri
  P.sideWindows(62, 90, 24, 22, 3, 2, 5);

  // bacalar: kırmızı-beyaz şeritli, tepede uyarı ışığı
  const chim = (x, base, h) => {
    P.cyl(x, base, 8, h, ART.steel);
    const top = base - h;
    P.rect(x, top + 2, 8, 3, ART.rust.front);
    P.rect(x, top + 7, 8, 3, ART.rust.front);
    P.rect(x, top + 5, 8, 2, ART.white, 0.9);
    P.rect(x, base - 4, 8, 4, 0x000000, 0.2);
    P.lamp(x + 4, top - 2.5, ART.warn, 1.7);
  };
  chim(52, 62, 40);
  chim(62, 58, 48);
  // duman: yukarı sağa sürüklenen yumuşak kabarcıklar
  for (const [x, y, r, a] of [[70, 7, 4.2, 0.34], [75.5, 3.6, 3.6, 0.28], [80.5, 1.5, 3, 0.2], [60, 18, 3.4, 0.26], [64.5, 14.5, 3, 0.2]]) {
    P.circle(x, y, r, 0xcfd2cc, a);
    P.circle(x - r * 0.25, y - r * 0.2, r * 0.6, 0xffffff, a * 0.6);
  }

  // kamuflaj ağı: sağ-ön siperlik (direkler + ağ + lekeler + ağ gözleri)
  P.line(70, 92, 70, 78, 1.2, ART.steelDk.front);
  P.line(95, 92, 95, 78, 1.2, ART.steelDk.front);
  const net = [66, 81, 90, 73, 98, 79, 98, 91, 70, 91];
  P.poly(net, ART.oliveDk.front, 0.96);
  P.poly([72, 80, 82, 76, 88, 80, 80, 86, 73, 87], ART.olive.front, 0.9);
  P.poly([86, 84, 96, 82, 96, 90, 88, 90], 0x3c4128, 0.9);
  P.poly([68, 86, 75, 86, 74, 90, 69, 90], 0x3c4128, 0.85);
  for (let k = 0; k < 8; k++) P.line(68 + k * 4, 91, 76 + k * 3.2, 75.5, 0.35, 0x000000, 0.22);
  P.outline(net, 0.8, 0x2c3019, 0.9);
  // ağın altında kasalar
  P.box(74, 91, 8, 5, 4, ART.rust);
  P.box(85, 91, 7, 4, 4, ART.olive);

  // tel çit: ön ve sol
  P.fenceH(5, 95, 97, 11);
  P.fenceV(5, 52, 97, 11);
  // zemin şeridi (yük yolu)
  P.rect(8, 92.5, 56, 2.2, ART.padLight, 0.9);
}

// ---------------------------------------------------------------------
// LİMAN (2x2): iskele, küçük askeri nakliye gemisi + konteynerler, vinç kolu + çapraz halatlar
// ---------------------------------------------------------------------
function drawPort(P) {
  P.pad(ART.padLight, 23);
  // su şeridi (alt)
  P.rect(3, 78, 94, 19, ART.water, 1);
  for (let k = 0; k < 7; k++) {
    P.line(6 + k * 13, 82 + (k % 3) * 4.4, 14 + k * 13, 82 + (k % 3) * 4.4, 0.7, ART.waterLight, 0.5);
  }
  P.rect(3, 78, 94, 2, 0x000000, 0.25);

  // iskele: beton + tahta çizgileri
  P.poly([6, 78, 56, 78, 58, 70, 8, 70], ART.concrete.side);
  P.poly([6, 78, 56, 78, 56, 76, 6, 76], ART.concrete.front);
  P.poly([8, 70, 58, 70, 58, 68.6, 8, 68.6], ART.concrete.top);

  // gölgeler
  P.shadowBox(52, 58, 36, 14, 12, 0.6, 0.3);
  P.shadowBox(10, 70, 16, 8, 6, 0.9, 0.3);
  P.shadowBox(30, 70, 16, 8, 6, 0.9, 0.3);
  P.shadowCyl(44, 76, 4, 50, 0.45, 0.22);
  P.poly([20, 94, 82, 94, 86, 97, 24, 97], ART.shadow, 0.3);

  // depo (haki, çelik çatı)
  P.box(52, 58, 36, 14, 12, ART.khaki, { top: ART.roof.top });
  for (let k = 1; k < 6; k++) P.line(52 + (36 * k) / 6, 44, 52 + (36 * k) / 6 + 6, 44 - 4.3, 0.5, ART.steelDk.side, 0.5);
  P.rect(60, 52, 12, 6, ART.steelDk.front);
  P.rect(62, 53.5, 8, 4.5, 0x15181a);
  P.windows(76, 47, 10, 6, 3, 1, 2, 0.9);

  // konteyner yığını (iskele üstü)
  P.box(10, 70, 16, 8, 6, ART.rust);
  for (let k = 1; k < 5; k++) P.line(10 + k * 3.2, 62, 10 + k * 3.2, 70, 0.5, 0x000000, 0.3);
  P.box(30, 70, 16, 8, 6, ART.olive);
  for (let k = 1; k < 5; k++) P.line(30 + k * 3.2, 62, 30 + k * 3.2, 70, 0.5, 0x000000, 0.3);
  P.box(14, 62, 14, 7, 5, ART.steel);
  for (let k = 1; k < 5; k++) P.line(14 + k * 2.8, 55, 14 + k * 2.8, 62, 0.5, 0x000000, 0.3);

  // askeri nakliye gemisi (su üstünde, hafif eğik görünüm)
  P.poly([22, 86, 90, 86, 83, 95, 28, 95], 0x34393d);
  P.poly([22, 86, 90, 86, 88, 83.4, 24, 83.4], ART.steel.front);
  P.poly([22, 86, 24, 83.4, 20, 82, 17, 86], ART.steel.top);
  P.poly([28, 95, 83, 95, 82, 96.6, 29, 96.6], 0x000000, 0.28);
  P.line(24, 90.6, 86, 90.6, 0.7, ART.rust.front, 0.9);
  // güverte konteynerleri + köprü üstü
  P.box(30, 83.4, 12, 5, 3, ART.rust);
  P.box(43, 83.4, 12, 5, 3, ART.olive);
  P.box(56, 83.4, 10, 5, 3, ART.khaki);
  P.box(70, 83.4, 12, 8, 5, ART.steel);
  P.rect(71.5, 77, 8, 2.2, 0x1b2a33);
  P.line(77, 75, 77, 70, 0.8, ART.steelDk.front);
  P.poly([77, 70, 82, 71.4, 77, 72.8], ART.warn, 0.9);

  // portal vinç: kule + kafes + yatay kol + çapraz halatlar + kanca
  const cx = 44;
  P.poly([cx - 3, 70, cx + 7, 70, cx + 7, 66, cx - 3, 66], ART.steelDk.front);
  P.line(cx, 68, cx, 20, 2.4, ART.warnOrange, 0.95);
  P.line(cx + 5, 68, cx + 5, 20, 2.4, ART.warnOrange, 0.95);
  for (let y = 24; y < 68; y += 8) {
    P.line(cx, y, cx + 5, y + 8, 0.7, ART.steelDk.side, 0.9);
    P.line(cx + 5, y, cx, y + 8, 0.7, ART.steelDk.side, 0.7);
  }
  P.rect(cx - 2, 17, 11, 4, ART.warnOrange);
  P.rect(cx - 2, 17, 11, 1.2, 0xffffff, 0.2);
  // yatay kol (rıhtımdan gemiye uzanır) + karşı ağırlık
  P.line(cx - 14, 19, 86, 19, 2.2, ART.steel.top);
  P.line(cx - 14, 21, 86, 21, 1.1, ART.steelDk.front, 0.9);
  P.rect(cx - 16, 16, 8, 6, ART.rust.front);
  // çapraz halatlar (kule tepesi -> kol uçları)
  P.line(cx + 2.5, 14, 84, 19, 0.7, 0xd9d9cc, 0.9);
  P.line(cx + 2.5, 14, cx - 12, 19, 0.7, 0xd9d9cc, 0.9);
  P.line(cx + 2.5, 12, cx + 2.5, 17, 1, ART.steel.top);
  P.line(cx + 2.5, 12, 66, 19, 0.5, 0xd9d9cc, 0.55);
  // kanca halatı + kanca + asılı konteyner
  P.line(72, 21, 72, 70, 0.7, 0xc8c8bc, 0.85);
  P.box(66, 78, 11, 5, 3.5, ART.khaki);
  P.line(72, 66, 72, 72.5, 0.7, 0xc8c8bc, 0.85);
  P.rect(70.8, 69, 2.4, 2, ART.steelDk.front);
  P.lamp(cx + 2.5, 11, ART.warn, 1.4);
  P.fenceH(5, 52, 49, 11);
}

/** Şehir blokları (0..100 tuval): bina çizimi ve BuildingFx (pencere ışığı animasyonu) AYNI geometriyi kullanır. */
export const CITY_BLOCKS = Object.freeze([
  // x, y(taban), w, h, d, pal, çatı rengi, sütun, satır, tohum
  { x: 44, y: 54, w: 24, h: 22, d: 9, pal: ART.khaki, top: ART.roof.top, c: 4, r: 3, s: 5 },
  { x: 72, y: 56, w: 18, h: 16, d: 8, pal: ART.olive, top: ART.oliveDk.top, c: 3, r: 2, s: 9 },
  { x: 8, y: 52, w: 22, h: 34, d: 10, pal: ART.steel, top: ART.steelDk.top, c: 4, r: 7, s: 2 },
  { x: 44, y: 92, w: 24, h: 18, d: 8, pal: ART.concrete, top: ART.roof.top, c: 4, r: 3, s: 14 },
  { x: 8, y: 92, w: 26, h: 12, d: 7, pal: ART.olive, top: ART.oliveDk.top, c: 5, r: 2, s: 21 },
  { x: 68, y: 92, w: 18, h: 24, d: 9, pal: ART.khaki, top: ART.roof.top, c: 3, r: 4, s: 17 },
]);

// ---------------------------------------------------------------------
// ŞEHİR (3x3): farklı yükseklikte bitişik bloklar, yanan pencereler, çatıda bayrak direği / radar
// ---------------------------------------------------------------------
function drawCity(P, accent) {
  P.pad(ART.pad, 37);
  // yollar
  P.rect(4, 55, 92, 4, 0x20241e, 0.9);
  P.line(4, 57, 96, 57, 0.8, 0xe3d9a0, 0.4);
  P.rect(35, 4, 4, 92, 0x20241e, 0.55);

  const blocks = CITY_BLOCKS;
  for (const b of blocks) P.shadowBox(b.x, b.y, b.w, b.h, b.d, 0.5, 0.32);
  const sorted = blocks.slice().sort((a, b) => a.y - b.y);
  for (const b of sorted) {
    P.box(b.x, b.y, b.w, b.h, b.d, b.pal, { top: b.top });
    // üst yüz kenar bandı (parapet) + yan yüz pencereleri
    P.line(b.x, b.y - b.h - 0.8, b.x + b.w, b.y - b.h - 0.8, 0.8, 0x000000, 0.22);
    P.windows(b.x + 1.5, b.y - b.h + 2.4, b.w - 3, b.h - 5.5, b.c, b.r, b.s);
    P.sideWindows(b.x + b.w, b.y, b.h, b.d, 2, Math.max(2, b.r - 1), b.s + 3);
    // zemin kat girişi
    P.rect(b.x + b.w / 2 - 2, b.y - 3.6, 4, 3.6, 0x14171a, 0.9);
  }
  // en yüksek bloğun çatısında bayrak direği (sahip rengi flama)
  const tb = blocks[2];
  const fx = tb.x + 6;
  const ft = tb.y - tb.h - 3.6;
  P.line(fx, ft + 2, fx, ft - 12, 1.1, ART.steel.top);
  P.poly([fx, ft - 12, fx + 9, ft - 9.8, fx, ft - 7.2], accent, 1);
  P.poly([fx, ft - 12, fx + 9, ft - 9.8, fx, ft - 9.4], 0xffffff, 0.14);
  P.lamp(fx, ft - 13.2, ART.warn, 1.0);
  // orta bloğun çatısında hava savunma radarı
  const rb = blocks[0];
  const rx = rb.x + 12;
  const ry = rb.y - rb.h - 3;
  P.line(rx, ry, rx, ry - 6, 1.4, ART.steelDk.front);
  P.ellipse(rx, ry - 7, 12, 4.2, ART.steel.top);
  P.ellipse(rx, ry - 7, 12, 4.2, 0x000000, 0.18);
  P.ring(rx, ry - 7, 3.5, 0.6, ART.steelDk.side, 0.8);
  P.line(rx, ry - 7, rx + 5.5, ry - 11.5, 0.9, ART.steelDk.front);
  P.circle(rx + 5.5, ry - 11.5, 1.1, ART.steel.top);
  // küçük çatı antenleri
  const ab = blocks[5];
  P.line(ab.x + 6, ab.y - ab.h - 3.5, ab.x + 6, ab.y - ab.h - 11, 0.9, ART.steel.top);
  P.line(ab.x + 3.5, ab.y - ab.h - 8, ab.x + 8.5, ab.y - ab.h - 8, 0.7, ART.steel.top);
  P.circle(ab.x + 6, ab.y - ab.h - 11.4, 0.9, ART.warn);
  // sokak ışıkları
  for (const [x, y] of [[40, 57], [64, 57], [88, 57]]) P.lamp(x, y - 1, ART.window, 0.9);
}

// ---------------------------------------------------------------------
// SAVUNMA KARAKOLU (2x2): kum torbası halkası, makineli tüfek yuvası, gözetleme kulesi, tel çit
// ---------------------------------------------------------------------
function drawPost(P, accent) {
  P.pad(ART.pad, 51);
  // gölgeler
  P.shadowBox(36, 66, 26, 9, 8, 0.8, 0.3);
  P.poly([14, 52, 18, 52, 42, 60, 36, 60], ART.shadow, 0.3);

  // gözetleme kulesi (arka-sol): 4 ayak + çapraz bağ + platform + çatı
  const tx = 10;
  const tb = 52;
  P.line(tx, tb, tx + 4, 24, 1.8, ART.wood);
  P.line(tx + 22, tb, tx + 18, 24, 1.8, ART.wood);
  P.line(tx + 3, tb, tx + 21, 33, 0.9, ART.wood, 0.85);
  P.line(tx + 19, tb, tx + 5, 33, 0.9, ART.wood, 0.85);
  P.line(tx + 2, 38, tx + 20, 38, 0.9, ART.wood, 0.85);
  P.box(tx - 3, 27, 28, 3, 8, ART.wood, { top: 0x8a7650, front: 0x6b5a3c, side: 0x4a3f2a });
  P.rect(tx - 3, 14, 28, 13, ART.olive.front);
  P.poly([tx + 25, 27, tx + 29, 24.1, tx + 29, 11.1, tx + 25, 14], ART.olive.side);
  P.rect(tx - 1, 17, 24, 5, 0x15181a);
  P.rect(tx - 1, 17, 24, 1, 0x000000, 0.4);
  P.poly([tx - 5, 14, tx + 11, 5, tx + 31, 11.1, tx + 29, 12, tx + 25, 14], ART.oliveDk.top);
  P.poly([tx - 5, 14, tx + 11, 5, tx + 25, 14], ART.oliveDk.front);
  // kule bayrağı (sahip rengi)
  P.line(tx + 11, 5, tx + 11, -0.5, 0.9, ART.steel.top);
  P.poly([tx + 11, -0.5, tx + 19, 1.4, tx + 11, 3.4], accent);

  // kum torbası halkası (iki sıra; arka sıra koyu)
  const cxr = 56;
  const cyr = 66;
  const rx = 38;
  const ry = 22;
  const bag = (x, y, w, h, shade) => {
    const col = shade ? 0x9c8f60 : 0xb3a574;
    P.ellipse(x, y, w, h, 0x000000, 0.28);
    P.ellipse(x, y - 0.3, w - 0.7, h - 0.7, col);
    P.ellipse(x - w * 0.12, y - h * 0.18, w * 0.5, h * 0.35, 0xffffff, 0.16);
    P.line(x - w * 0.32, y, x + w * 0.32, y, 0.35, 0x000000, 0.28);
  };
  const N = 22;
  for (let k = 0; k < N; k++) {
    const a = Math.PI * (0.02 + (k / (N - 1)) * 1.96);
    const x = cxr + Math.cos(a) * rx;
    const y = cyr + Math.sin(a) * ry;
    // ön yay (alt yarı) açık bırakılır: giriş
    if (Math.sin(a) > 0.55 && Math.cos(a) > -0.2 && Math.cos(a) < 0.2) continue;
    bag(x, y, 8.4, 4.6, Math.sin(a) < 0);
  }
  for (let k = 0; k < N - 6; k++) {
    const a = Math.PI * (0.1 + (k / (N - 7)) * 1.8);
    const x = cxr + Math.cos(a) * (rx - 5);
    const y = cyr + Math.sin(a) * (ry - 3) - 2.4;
    if (Math.sin(a) > 0.5 && Math.cos(a) > -0.22 && Math.cos(a) < 0.22) continue;
    bag(x, y, 7.6, 4.2, Math.sin(a) < 0);
  }

  // makineli tüfek yuvası: beton blok + namlu + üç ayaklı + mühimmat kutusu
  P.box(44, 70, 24, 7, 7, ART.concrete);
  P.rect(46, 64, 20, 1.6, 0x15181a, 0.85);
  const gx = 66;
  const gy = 62;
  P.line(gx - 6, gy, gx + 12, gy - 6, 2.2, ART.steelDk.front);
  P.line(gx - 6, gy - 0.8, gx + 12, gy - 6.8, 0.8, ART.steel.top, 0.7);
  P.line(gx + 12, gy - 6, gx + 16, gy - 7.2, 1.1, ART.black);
  P.line(gx - 1, gy, gx - 4, gy + 5, 0.9, ART.steelDk.front);
  P.line(gx + 2, gy - 1.2, gx + 5, gy + 4, 0.9, ART.steelDk.front);
  P.box(50, 66.4, 6, 2.6, 2.6, ART.olive);
  P.circle(53, 66.5, 0.6, ART.warnOrange);

  // tel çit (ön) + çapraz dikenli tel
  P.fenceH(5, 95, 96, 10);
  P.fenceV(95, 56, 96, 10);
  // çuval sırası önünde ek yığın
  bag(83, 80, 7.6, 4.2, false);
  bag(90, 80, 7.6, 4.2, true);
  bag(86.6, 77, 7.6, 4.2, false);
}

// ---------------------------------------------------------------------
// SAM (3x3): yukarı açılı füze rampaları, çit, radar anteni
// ---------------------------------------------------------------------
function drawSam(P) {
  P.pad(ART.pad, 71);
  P.rect(8, 44, 84, 3, ART.padLight, 0.85);
  P.rect(52, 4, 3, 40, ART.padLight, 0.6);

  // radar: arka-sağ, beton kaide + direk + kafes panel
  P.shadowBox(66, 44, 20, 8, 7, 0.9, 0.3);
  P.box(66, 44, 20, 8, 7, ART.concrete);
  P.rect(74, 24, 3.4, 20, ART.steelDk.front);
  P.rect(74, 24, 1.2, 20, 0xffffff, 0.18);
  // dönen radar panosu: eğik geniş dikdörtgen + ızgara + kenar
  P.bar(62, 22, 30, 9, 11, ART.steel.front);
  P.bar(62, 22, 30, 9, 11, 0x000000, 0.12);
  P.outline([62, 17.5, 92.6, 22.2, 91.4, 26.8, 62, 26.5], 0.9, ART.steelDk.side, 0.95, true);
  for (let k = 1; k < 8; k++) P.line(62 + k * 3.9, 17.8 + k * 0.6, 62 + k * 3.8, 26.6 + k * 0.1, 0.4, ART.steelDk.side, 0.55);
  for (let k = 1; k < 3; k++) P.line(62, 17.6 + k * 3, 92, 22 + k * 1.6, 0.4, ART.steelDk.side, 0.55);
  P.line(75.5, 24, 75.5, 22, 1, ART.steelDk.front);
  P.lamp(92.5, 22, ART.warn, 1.3);
  // ikinci küçük anten (ön-sağ)
  P.line(88, 62, 88, 44, 1, ART.steel.top);
  P.circle(88, 43, 1.3, ART.warn);
  P.line(84, 48, 92, 48, 0.8, ART.steel.top);

  // fırlatma rampaları: 3 adet; taban kutusu + eğik ray + iki füze (beyaz gövde, pas burun)
  const launcher = (x, y, deg) => {
    P.shadowBox(x, y, 22, 7, 7, 0.6, 0.32);
    P.box(x, y, 22, 7, 7, ART.oliveDk);
    // tekerlekler
    for (const wx of [x + 3, x + 11, x + 19]) {
      P.circle(wx, y + 0.4, 1.9, ART.black);
      P.circle(wx, y + 0.4, 0.8, ART.steel.front);
    }
    // ray: taban üstünden yukarı sağa
    const bx = x + 7;
    const by = y - 8;
    P.bar(bx, by, 30, deg, 7.2, ART.steelDk.front);
    P.bar(bx, by, 30, deg, 2.4, ART.steel.top, 0.65);
    // iki füze (ray üzerinde yan yana)
    for (const off of [-1.9, 1.9]) {
      const r = (deg * Math.PI) / 180;
      const sx = bx + Math.sin(r) * off * 1.0;
      const sy = by + Math.cos(r) * off * 1.0;
      const m = P.bar(sx, sy, 26, deg, 2.6, ART.white);
      P.bar(sx, sy, 26, deg, 0.9, 0xffffff, 0.55);
      P.bar(sx + Math.cos(r) * 22, sy - Math.sin(r) * 22, 4, deg, 2.6, ART.rust.front);
      P.circle(m.x, m.y, 0.9, ART.rust.top);
    }
    // destek payandası
    P.line(bx + 4, by + 3.4, bx + 14, y - 2, 1.1, ART.steelDk.side);
    P.circle(bx, by, 1.5, ART.steelDk.side);
  };
  launcher(8, 94, 58);
  launcher(34, 90, 62);
  launcher(60, 94, 55);

  // çit: sol, alt, sağ
  P.fenceH(4, 96, 98, 12);
  P.fenceV(4, 46, 98, 12);
  P.fenceV(96, 56, 98, 12);
  P.lamp(6, 52, ART.warnOrange, 1);
}

// ---------------------------------------------------------------------
// FÜZE SİLOSU (5x5): açık silo kapağı, beton platform, korkuluklar, kırmızı / turuncu uyarı ışıkları
// ---------------------------------------------------------------------
function drawSilo(P) {
  P.pad(0x2a2f27, 83);
  // yükseltilmiş beton platform (hafif eğik): yan duvar + üst yüz
  P.poly([8, 86, 92, 86, 92, 91, 8, 91], ART.concrete.side);
  P.poly([92, 14, 96, 11, 96, 88, 92, 91], ART.concrete.side);
  P.poly([8, 14, 92, 14, 92, 86, 8, 86], ART.concrete.top);
  P.poly([8, 14, 92, 14, 96, 11, 12, 11], 0xcfcdbf);
  P.rect(8, 86, 84, 5, ART.concrete.front);
  // platform yüzeyi: panel çizgileri + lekeler
  for (let k = 1; k < 6; k++) P.line(8 + k * 14, 14, 8 + k * 14, 86, 0.5, 0x000000, 0.12);
  for (let k = 1; k < 5; k++) P.line(8, 14 + k * 14.4, 92, 14 + k * 14.4, 0.5, 0x000000, 0.12);
  for (let i = 0; i < 18; i++) {
    P.rect(10 + hash2(i, 3) * 78, 16 + hash2(3, i) * 66, 3 + hash2(i, 9) * 5, 1.2, i % 2 ? 0x000000 : 0xffffff, i % 2 ? 0.08 : 0.07);
  }
  // sağ-alt gölge (platformun kenarı yere değil kendi yüzeyine: iç gölge)
  P.poly([8, 82, 92, 82, 92, 86, 8, 86], 0x000000, 0.12);

  // tehlike şeridi (ön kenar): turuncu / siyah
  for (let k = 0; k < 14; k++) {
    const x = 10 + k * 5.8;
    P.poly([x, 84.5, x + 3, 84.5, x + 5.4, 89.5, x + 2.4, 89.5], k % 2 ? 0x15181a : ART.warnOrange, 0.95);
  }

  // silo: dış beton halka + açık delik + içerideki füze burnu + yarım açık kapak kanatları
  const sx = 50;
  const sy = 50;
  P.ellipse(sx + 3.6, sy + 5.2, 54, 40, ART.shadow, 0.35);
  P.ellipse(sx, sy + 2, 52, 38, ART.concrete.side);
  P.ellipse(sx, sy, 52, 38, ART.concrete.top);
  P.ellipse(sx, sy, 44, 31, 0x8a887a);
  P.ellipse(sx, sy, 38, 26, 0x17191a);
  P.ellipse(sx, sy + 1.4, 32, 20, 0x0c0d0e);
  // delik içi derinlik halkaları
  P.ring(sx, sy + 0.6, 15, 0.6, 0x2a2d2e, 0.9);
  P.ring(sx, sy + 1.6, 11, 0.6, 0x1f2224, 0.9);
  // içerideki füze: koni + gövde ucu
  P.poly([sx - 4, sy + 4, sx, sy - 12, sx + 4, sy + 4], 0xcbc9b8);
  P.poly([sx - 4, sy + 4, sx, sy - 12, sx - 1.4, sy + 3], 0xffffff, 0.35);
  P.poly([sx, sy - 12, sx + 4, sy + 4, sx + 1.6, sy + 4], 0x000000, 0.25);
  P.poly([sx - 1.6, sy - 8, sx, sy - 12, sx + 1.6, sy - 8], ART.rust.top);
  P.ellipse(sx, sy + 4, 8, 3, 0x000000, 0.4);
  // kapak kanatları: yanlara açılmış, menteşeli eğik levhalar (tehlike şeritli)
  const leaf = (hx, hy, dir) => {
    const ox = dir * 21;
    P.poly([hx, hy, hx + ox, hy - 9, hx + ox, hy - 21, hx, hy - 8], ART.steelDk.front);
    P.poly([hx, hy - 8, hx + ox, hy - 21, hx + ox * 0.92, hy - 22.4, hx - dir * 1.2, hy - 9.2], ART.steel.top);
    for (let k = 0; k < 4; k++) {
      const t0 = k / 4;
      const t1 = (k + 0.5) / 4;
      P.poly([
        hx + ox * t0, hy - 9 * t0 - 8 * (1 - t0) * 0.0 - (1 - t0) * 0, hx + ox * t1, hy - 9 * t1,
        hx + ox * t1, hy - 9 * t1 - 8 - 4 * t1, hx + ox * t0, hy - 9 * t0 - 8 - 4 * t0,
      ], k % 2 ? 0x15181a : ART.warnOrange, 0.82);
    }
    P.line(hx, hy, hx + ox, hy - 9, 0.8, 0x000000, 0.4);
  };
  leaf(sx - 22, sy - 4, -1);
  leaf(sx + 22, sy - 4, 1);
  // hidrolik piston
  P.line(sx - 22, sy - 3, sx - 28, sy - 11, 1.1, ART.steel.top);
  P.line(sx + 22, sy - 3, sx + 28, sy - 11, 1.1, ART.steel.top);

  // kontrol bunkeri (sol-ön) + anten; kablo silo halkasına gider
  P.shadowBox(14, 76, 14, 10, 6, 0.8, 0.3);
  P.box(14, 76, 14, 10, 6, ART.oliveDk, { top: ART.olive.top });
  P.rect(17, 70, 8, 3, ART.window, 0.85);
  P.line(25, 63, 25, 51, 0.9, ART.steel.top);
  P.line(22.5, 55, 27.5, 55, 0.7, ART.steel.top);
  P.circle(25, 50.4, 1, ART.warn);
  P.line(30, 74, 38, 62, 1.1, 0x15181a, 0.9);
  P.line(31, 76, 40, 64, 0.7, ART.warn, 0.55);

  // korkuluk: çevre direkleri + iki yatay ray (çelik); köşelerde uyarı ışıkları
  const rail = (x1, y1, x2, y2) => {
    P.line(x1, y1 - 3.6, x2, y2 - 3.6, 0.8, ART.steel.top, 0.95);
    P.line(x1, y1 - 1.8, x2, y2 - 1.8, 0.6, ART.steel.front, 0.8);
  };
  rail(10, 83, 90, 83);
  for (let x = 10; x <= 90; x += 10) P.line(x, 83, x, 79.2, 1.1, ART.steelDk.front);
  rail(10, 20, 90, 20);
  for (let x = 10; x <= 90; x += 10) P.line(x, 20, x, 16.2, 1.1, ART.steelDk.front);
  P.line(10, 20, 10, 83, 0.8, ART.steel.top, 0.9);
  P.line(90, 20, 90, 83, 0.8, ART.steel.top, 0.9);
  for (let y = 20; y <= 83; y += 12.6) {
    P.line(10, y, 10, y - 4, 1.1, ART.steelDk.front);
    P.line(90, y, 90, y - 4, 1.1, ART.steelDk.front);
  }
  P.lamp(10, 16, ART.warn, 1.7);
  P.lamp(90, 16, ART.warnOrange, 1.7);
  P.lamp(10, 80, ART.warnOrange, 1.7);
  P.lamp(90, 80, ART.warn, 1.7);
}

/** Revizyon 75: fabrika / liman SAHİP AKSANI: zemin tabanının alt kenarında ince şerit + sağ alt köşede küçük flama (mat; parlama yok). */
function ownerBand(P, accent) {
  P.rect(3, 94, 94, 3, accent, 0.9);
  P.rect(3, 94, 94, 0.8, 0x000000, 0.25);
  P.rect(88, 80, 1.2, 14, ART.steelDk.front, 1);
  P.poly([89.2, 80, 97, 82.4, 89.2, 85], accent, 1);
}

const DRAWERS = Object.freeze({
  FACTORY: (P, accent) => { drawFactory(P); ownerBand(P, accent); },
  PORT: (P, accent) => { drawPort(P); ownerBand(P, accent); },
  CITY: drawCity,
  DEFENSE_POST: drawPost,
  SAM: drawSam,
  MISSILE_SILO: drawSilo,
});

export const ART_IDS = Object.freeze(Object.keys(DRAWERS));

/** Sahip rengi gerekmeyen binalarda tek doku; gerekenlerde renk de anahtara girer. */
export function buildingArtKey(id, accent = 0xffffff) {
  const a = ART_USES_ACCENT[id] ? (accent >>> 0).toString(16).padStart(6, '0') : 'x';
  return `${TEX_PREFIX_ART}${id}_${a}`;
}

/** Kenar uzunluğu (karo) -> doku boyu (piksel). */
export function buildingArtTexSize(sizeTiles) {
  return Math.round(sizeTiles * BUILDING_ART_TILE * BUILDING_ART_RES);
}

/**
 * Bina çizimini verilen Graphics'e (0,0)-(size,size) alanına çizer. Saf çizim: sahne gerekmez (testte kaydedici Graphics verilir).
 * @returns {boolean} bilinen bir bina ise true
 */
export function drawBuildingArt(g, id, texSize, accent = 0xc9a24a) {
  const fn = DRAWERS[id];
  if (!fn) return false;
  fn(new Pen(g, texSize), accent);
  return true;
}

/**
 * Binanın dokusunu bir kez üretir (varsa yeniden üretmez) ve anahtarını döndürür; üretilemezse null.
 * Çağıran taraf bu dokuyu Image olarak gösterir: harita her güncellendiğinde yeniden ÇİZİM yapılmaz.
 */
export function ensureBuildingArt(scene, id, sizeTiles, accent = 0xc9a24a) {
  if (!DRAWERS[id] || !scene || !scene.textures || !scene.add) return null;
  const key = buildingArtKey(id, accent);
  if (scene.textures.exists(key)) return key;
  const S = buildingArtTexSize(sizeTiles);
  const g = scene.add.graphics();
  g.setVisible(false);
  try {
    drawBuildingArt(g, id, S, accent);
    g.generateTexture(key, S, S);
  } finally {
    g.destroy();
  }
  return key;
}

// ---------------------------------------------------------------------
// KONVOY KAMYONU (Revizyon 43): küçük askeri nakliye kamyonu; (0,0) merkez, SAĞA bakar (kabin sağda). Dünya pikseli ölçeğinde
// (≈13 x 7 px). Sahibin rengi kasa üstündeki şeritte. Çağıran taraf yön için scaleX = -1 kullanır.
// ---------------------------------------------------------------------
export const TRUCK_W = 13;
export const TRUCK_H = 7;

export function drawTruck(g, accent = 0xc9a24a) {
  // zemin gölgesi (sağ-alt)
  g.fillStyle(ART.shadow, 0.32);
  g.fillEllipse(1.2, 3.5, 13, 3);
  // tekerlekler
  g.fillStyle(ART.black, 1);
  for (const x of [-4.6, -2.1, 4.4]) g.fillCircle(x, 2.7, 1.5);
  g.fillStyle(ART.steel.front, 1);
  for (const x of [-4.6, -2.1, 4.4]) g.fillCircle(x, 2.7, 0.6);
  // kasa: zeytin, üstte açık şerit, sağ yan koyu, sahip rengi şeridi
  g.fillStyle(ART.olive.front, 1);
  g.fillRect(-7, -3.4, 9.6, 5.6);
  g.fillStyle(ART.olive.top, 1);
  g.fillRect(-7, -3.4, 9.6, 1.2);
  g.fillStyle(ART.olive.side, 1);
  g.fillRect(1.4, -2.2, 1.2, 4.4);
  g.fillStyle(accent, 1);
  g.fillRect(-7, -0.5, 9.6, 1.3);
  g.lineStyle(0.5, 0x000000, 0.35);
  g.strokeRect(-7, -3.4, 9.6, 5.6);
  // kabin: haki gövde, koyu ön cam, açık çatı
  g.fillStyle(ART.khaki.front, 1);
  g.fillRect(2.9, -2.4, 4.1, 4.4);
  g.fillStyle(ART.khaki.top, 1);
  g.fillRect(2.9, -2.4, 4.1, 0.9);
  g.fillStyle(0x1b2a33, 1);
  g.fillRect(5.1, -1.5, 1.7, 1.6);
  g.fillStyle(ART.steelDk.front, 1);
  g.fillRect(6.6, 0.6, 0.9, 1.4);
  g.fillStyle(ART.window, 0.9);
  g.fillRect(6.9, 0.7, 0.6, 0.6);
}
