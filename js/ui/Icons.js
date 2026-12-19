// =====================================================================
// VANTAGE: World PvP - js/ui/Icons.js
// "ASKERİ TAKTİK" vektör ikon seti. EMOJİ YOK: her ikon Phaser Graphics ile çizilir.
//
//   - Her ikon TEK RENKLİDİR (monokrom, keskin hatlı). Derinlik için aynı rengin
//     farklı saydamlıkları kullanılır; ikinci bir renk yoktur.
//   - Çizim fonksiyonları (g, cx, cy, r, renk) imzalıdır: r = yarıçap (ikon kutusunun yarısı).
//     Böylece aynı ikon haritada, kartta, rozet içinde doğrudan Graphics'e çizilebilir.
//   - Arayüz için ikonlar bir kez BEYAZ doku olarak üretilir (ensureIcons) ve
//     renklendirilmiş Image olarak gösterilir (makeIcon) -> ucuz ve her yerde aynı görünüm.
//   - Logo (kalkan + dünya haritası + iç içe V) drawLogo ile çizilir.
//
// Kimlikler (id):
//   binalar : b_post b_factory b_city b_sam b_port b_silo  (+ b_warship: savaş gemisi, İNŞA menüsü kartı)
//   rütbeler: rank_0 .. rank_15 (Er ... Mareşal)
//   bombalar: bomb_napalm bomb_chem bomb_nuke bomb_hydro bomb_orbit
//   genel   : soldier token gold globe clock swords store lock unlock gift eye stop
//             crown flag tribe target arrow_up arrow_down check land star
//   işaret  : em_sword em_shield em_flag em_march em_skull em_radiation em_keg em_flame_sword em_eagle
// =====================================================================

const TAU = Math.PI * 2;
const TEX_SIZE = 64;
const TEX_PREFIX = 'ic_';

// ---------------------------------------------------------------------
// ÇİZİM YARDIMCISI: birim koordinatlar (-1..1), tek renk
// ---------------------------------------------------------------------
function arcPts(x, y, rad, a0, a1, n = 14) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  return out;
}

function ellipsePts(x, y, rx, ry, rot, n = 28) {
  const out = [];
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    out.push(x + ex * cr - ey * sr, y + ex * sr + ey * cr);
  }
  return out;
}

function starPts(x, y, R, rot = -Math.PI / 2) {
  const out = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : R * 0.42;
    const a = rot + (Math.PI * i) / 5;
    out.push(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  return out;
}

// Genel saydamlık çarpanı (drawIcon çağrısı süresince geçerli): hayalet / soluk çizimler için
let GA = 1;

export function mk(g, cx, cy, r, c) {
  const ga = GA;
  const X = (u) => cx + u * r;
  const Y = (u) => cy + u * r;
  const lw = Math.max(1.4, r * 0.15);
  const trace = (pts, close) => {
    g.beginPath();
    g.moveTo(X(pts[0]), Y(pts[1]));
    for (let i = 2; i < pts.length; i += 2) g.lineTo(X(pts[i]), Y(pts[i + 1]));
    if (close) g.closePath();
  };
  const api = {
    lw,
    /** Dolu çokgen. pts = [x0,y0,x1,y1,...] (birim koordinat). */
    poly(pts, alpha = 1) {
      g.fillStyle(c, alpha * ga);
      trace(pts, true);
      g.fillPath();
      return api;
    },
    /** Çizgi / kapalı hat. */
    path(pts, w = lw, close = false, alpha = 1) {
      g.lineStyle(w, c, alpha * ga);
      trace(pts, close);
      g.strokePath();
      return api;
    },
    rect(x, y, w, h, alpha = 1) {
      g.fillStyle(c, alpha * ga);
      g.fillRect(X(x), Y(y), w * r, h * r);
      return api;
    },
    box(x, y, w, h, wd = lw, alpha = 1) {
      g.lineStyle(wd, c, alpha * ga);
      g.strokeRect(X(x), Y(y), w * r, h * r);
      return api;
    },
    disc(x, y, rad, alpha = 1) {
      g.fillStyle(c, alpha * ga);
      g.fillCircle(X(x), Y(y), rad * r);
      return api;
    },
    ring(x, y, rad, wd = lw, alpha = 1) {
      g.lineStyle(wd, c, alpha * ga);
      g.strokeCircle(X(x), Y(y), rad * r);
      return api;
    },
    arc(x, y, rad, a0, a1, wd = lw, alpha = 1) {
      return api.path(arcPts(x, y, rad, a0, a1), wd, false, alpha);
    },
    ellipse(x, y, rx, ry, rot, wd = lw, alpha = 1) {
      return api.path(ellipsePts(x, y, rx, ry, rot), wd, true, alpha);
    },
    star(x, y, R, alpha = 1) {
      return api.poly(starPts(x, y, R), alpha);
    },
    /** Halka dilimi (nükleer / radyasyon üç kanatlı işaret). */
    sector(a0, a1, rin, rout, alpha = 1) {
      const o = arcPts(0, 0, rout, a0, a1, 10);
      const i = arcPts(0, 0, rin, a1, a0, 10);
      return api.poly(o.concat(i), alpha);
    },
  };
  return api;
}

// ---------------------------------------------------------------------
// BİNALAR
// ---------------------------------------------------------------------
function bPost(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Kalkan çerçevesi + içinde tek şevron + üst yıldız
  const shield = [-0.78, -0.82, 0, -0.98, 0.78, -0.82, 0.78, 0.1, 0.46, 0.6, 0, 0.98, -0.46, 0.6, -0.78, 0.1];
  k.poly(shield, 0.22);
  k.path(shield, k.lw * 1.15, true);
  k.poly([-0.46, -0.02, 0, -0.46, 0.46, -0.02, 0.46, 0.24, 0, -0.18, -0.46, 0.24]);
  k.poly([-0.46, 0.3, 0, -0.1, 0.46, 0.3, 0.46, 0.56, 0, 0.16, -0.46, 0.56], 0.6);
}

function bFactory(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Testere dişli çatı + baca + duman
  k.poly([-0.92, 0.86, -0.92, -0.12, -0.52, -0.46, -0.52, -0.12, -0.12, -0.46, -0.12, -0.12, 0.28, -0.46, 0.28, 0.86]);
  k.rect(0.46, -0.72, 0.28, 1.58);
  k.rect(0.4, -0.8, 0.4, 0.12);
  k.path([0.6, -0.94, 0.7, -1.04, 0.62, -1.16], k.lw * 0.8, false, 0.55);
  k.rect(-0.78, 0.12, 0.22, 0.26, 0.4);
  k.rect(-0.4, 0.12, 0.22, 0.26, 0.4);
  k.rect(-0.02, 0.12, 0.22, 0.26, 0.4);
}

function bCity(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Siluet: üç kule + anten
  k.poly([-0.94, 0.9, -0.94, 0.1, -0.66, -0.1, -0.38, 0.1, -0.38, 0.9]);
  k.poly([-0.28, 0.9, -0.28, -0.52, -0.02, -0.74, 0.24, -0.52, 0.24, 0.9]);
  k.path([-0.02, -0.74, -0.02, -1.0], k.lw * 0.8);
  k.poly([0.34, 0.9, 0.34, -0.06, 0.64, -0.06, 0.64, -0.3, 0.94, -0.3, 0.94, 0.9]);
  // pencere şeritleri (düşük saydamlık)
  for (let i = 0; i < 4; i++) {
    k.rect(-0.2, -0.36 + i * 0.28, 0.36, 0.1, 0.35);
  }
  k.rect(-0.96, 0.9, 1.92, 0.1);
}

function bSam(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Araç şasisi + tekerler + eğik iki füze rampası (uçları sivri)
  k.poly([-0.95, 0.5, 0.95, 0.5, 0.95, 0.72, -0.95, 0.72]);
  k.disc(-0.6, 0.86, 0.14);
  k.disc(0, 0.86, 0.14);
  k.disc(0.6, 0.86, 0.14);
  const a = -0.95;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const px = -0.38;
  const py = 0.46;
  const tube = (off, alpha) => {
    // yerel: x = uzunluk (0..1.35), y = enine; sonra döndür
    const loc = [[0, off - 0.13], [1.0, off - 0.13], [1.34, off], [1.0, off + 0.13], [0, off + 0.13]];
    const pts = [];
    for (const [lx, ly] of loc) pts.push(px + lx * ca - ly * sa, py + lx * sa + ly * ca);
    k.poly(pts, alpha);
  };
  tube(-0.17, 1);
  tube(0.17, 0.62);
  k.path([px - 0.1, py + 0.05, px + 0.18, py - 0.2], k.lw * 0.9);
}

function bWarship(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Gövde (yandan görünüş): geniş tekne, sivri baş
  k.poly([-0.9, 0.12, 0.9, 0.12, 0.62, 0.62, -0.66, 0.62]);
  // Kule + top namlusu + direk
  k.poly([-0.28, -0.3, 0.3, -0.3, 0.42, 0.12, -0.42, 0.12]);
  k.path([0.3, -0.12, 0.88, -0.28], k.lw * 1.2);
  k.path([-0.05, -0.3, -0.05, -0.78], k.lw);
  k.path([-0.05, -0.78, 0.3, -0.66, -0.05, -0.54], k.lw * 0.8);
  // Dalga
  k.path([-0.9, 0.82, -0.45, 0.72, 0, 0.82, 0.45, 0.72, 0.9, 0.82], k.lw * 0.9);
}

function bPort(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Çıpa
  k.ring(0, -0.72, 0.17, k.lw);
  k.path([0, -0.55, 0, 0.8], k.lw * 1.1);
  k.path([-0.4, -0.3, 0.4, -0.3], k.lw * 1.1);
  k.arc(0, 0.12, 0.74, 0.35, Math.PI - 0.35, k.lw * 1.2);
  k.poly([-0.84, 0.28, -0.6, 0.2, -0.64, 0.5]);
  k.poly([0.84, 0.28, 0.6, 0.2, 0.64, 0.5]);
}

function bSilo(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Füze (burun, gövde, kanatçıklar) + silo kapağı
  k.poly([0, -1.0, 0.2, -0.5, 0.2, 0.3, 0.46, 0.66, 0.2, 0.62, 0.2, 0.78, -0.2, 0.78, -0.2, 0.62, -0.46, 0.66, -0.2, 0.3, -0.2, -0.5]);
  k.rect(-0.2, -0.28, 0.4, 0.06, 0.4);
  k.rect(-0.2, 0.0, 0.4, 0.06, 0.4);
  k.rect(-0.94, 0.86, 1.88, 0.12);
  k.path([-0.94, 0.86, -0.94, 0.62], k.lw * 0.9);
  k.path([0.94, 0.86, 0.94, 0.62], k.lw * 0.9);
}

// ---------------------------------------------------------------------
// RÜTBELER (rank_0 .. rank_15)
// ---------------------------------------------------------------------
function chevrons(k, n) {
  const step = 0.42;
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * step;
    k.path([-0.7, y + 0.3, 0, y - 0.2, 0.7, y + 0.3], k.lw * 1.5);
  }
}
function pipsRow(k, n) {
  // Asteğmen..Üsteğmen: 1-3 baklava (elmas) rütbe işareti
  const d = (x, y, R) => k.poly([x, y - R, x + R * 0.78, y, x, y + R, x - R * 0.78, y]);
  if (n === 1) d(0, 0, 0.58);
  else if (n === 2) { d(-0.42, 0, 0.46); d(0.42, 0, 0.46); }
  else { d(0, -0.4, 0.42); d(-0.5, 0.36, 0.42); d(0.5, 0.36, 0.42); }
}
function starsRow(k, n) {
  if (n === 1) k.star(0, 0.02, 0.62);
  else if (n === 2) { k.star(-0.46, 0.02, 0.44); k.star(0.46, 0.02, 0.44); }
  else if (n === 3) { k.star(0, -0.46, 0.4); k.star(-0.52, 0.34, 0.4); k.star(0.52, 0.34, 0.4); }
  else {
    k.star(-0.44, -0.42, 0.36); k.star(0.44, -0.42, 0.36);
    k.star(-0.44, 0.42, 0.36); k.star(0.44, 0.42, 0.36);
  }
}
function barsRow(k, n) {
  const step = 0.4;
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * step - 0.1;
    k.rect(-0.62, y, 1.24, 0.24);
  }
}

function drawRank(g, idx, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  const i = Math.max(0, Math.min(15, idx | 0));
  if (i === 0) {
    k.ring(0, 0, 0.5, k.lw * 1.5);          // Er: sade halka
    k.disc(0, 0, 0.14);
  } else if (i <= 3) chevrons(k, i);
  else if (i <= 6) pipsRow(k, i - 3);
  else if (i <= 9) barsRow(k, i - 6);
  else if (i === 10) {
    // Albay: kanat + yıldız
    k.poly([-0.1, 0.05, -0.96, -0.36, -0.76, -0.06, -0.96, 0.1, -0.7, 0.2, -0.82, 0.42, -0.1, 0.32]);
    k.poly([0.1, 0.05, 0.96, -0.36, 0.76, -0.06, 0.96, 0.1, 0.7, 0.2, 0.82, 0.42, 0.1, 0.32]);
    k.star(0, -0.2, 0.34);
  } else if (i <= 14) {
    starsRow(k, i - 10);
  } else {
    // Mareşal: halka + büyük yıldız + dört işaret
    k.ring(0, 0, 0.86, k.lw);
    k.star(0, 0.02, 0.58);
    k.rect(-0.04, -1.0, 0.08, 0.18);
    k.rect(-0.04, 0.82, 0.08, 0.18);
    k.rect(-1.0, -0.04, 0.18, 0.08);
    k.rect(0.82, -0.04, 0.18, 0.08);
  }
}

// ---------------------------------------------------------------------
// DERECELİ MADALYALARI (Revizyon 49): 9 lig için madalya / rozet tasarımları (kalkan -> yuvarlak madalya -> defne çelengi).
// Tek renk (lig rengiyle boyanır); derinlik, farklı saydamlıktaki katmanlarla verilir. medal_0 .. medal_8.
// ---------------------------------------------------------------------
const MEDAL_SHIELD = [-0.8, -0.82, 0, -1.0, 0.8, -0.82, 0.8, 0.1, 0, 1.0, -0.8, 0.1];

function shieldBase(k, fillAlpha = 0.22) {
  k.poly(MEDAL_SHIELD, fillAlpha);
  k.path(MEDAL_SHIELD, k.lw * 1.1, true);
  k.path(MEDAL_SHIELD.map((v) => v * 0.82), Math.max(1, k.lw * 0.45), true, 0.5);
}

function roundBase(k, ribbon = true) {
  if (ribbon) {
    // madalya kurdelesi: iki kuyruk
    k.poly([-0.42, 0.5, -0.1, 0.62, -0.34, 1.0, -0.5, 0.82, -0.72, 0.9], 0.85);
    k.poly([0.42, 0.5, 0.1, 0.62, 0.34, 1.0, 0.5, 0.82, 0.72, 0.9], 0.85);
  }
  k.disc(0, -0.14, 0.72, 0.2);
  k.ring(0, -0.14, 0.72, k.lw * 1.2);
  k.ring(0, -0.14, 0.56, Math.max(1, k.lw * 0.45), 0.55);
}

function laurel(k, spread = 1) {
  // iki yanda yaprak dizisi: alttan (θ=0) yukarı doğru kavis çizen küçük baklava yapraklar + ince gövde yayı
  for (const sd of [-1, 1]) {
    const stem = [];
    for (let i = 0; i <= 12; i++) {
      const th = 0.25 + (i / 12) * 1.95 * spread;
      stem.push(sd * 0.74 * Math.sin(th), 0.04 + 0.74 * Math.cos(th));
    }
    k.path(stem, Math.max(1, k.lw * 0.5), false, 0.6);
    for (let i = 0; i < 6; i++) {
      const th = 0.4 + i * 0.34 * spread;
      const px = sd * 0.8 * Math.sin(th);
      const py = 0.04 + 0.8 * Math.cos(th);
      const tx = sd * Math.cos(th);
      const ty = -Math.sin(th);
      const L = 0.17;
      const W = 0.075;
      // yaprak çizgiyi hafif dışa doğru yatar
      const ox = sd * 0.06;
      k.poly([
        px + ox + tx * L, py + ty * L,
        px + ox + ty * W, py - tx * W,
        px + ox - tx * L, py - ty * L,
        px + ox - ty * W, py + tx * W,
      ], 0.92);
    }
  }
  // alt bağ
  k.poly([-0.1, 0.86, 0.1, 0.86, 0.07, 0.98, -0.07, 0.98], 0.9);
}

function medal0(g, cx, cy, r, c) { // Er: sade kalkan
  const k = mk(g, cx, cy, r, c);
  shieldBase(k);
  k.disc(0, -0.05, 0.16);
}
function medal1(g, cx, cy, r, c) { // Çavuş: kalkan + çift çevron
  const k = mk(g, cx, cy, r, c);
  shieldBase(k);
  k.path([-0.4, -0.12, 0, -0.44, 0.4, -0.12], k.lw * 0.95);
  k.path([-0.4, 0.2, 0, -0.12, 0.4, 0.2], k.lw * 0.95);
}
function medal2(g, cx, cy, r, c) { // Teğmen: kalkan + yıldız
  const k = mk(g, cx, cy, r, c);
  shieldBase(k);
  k.star(0, -0.04, 0.46);
}
function medal3(g, cx, cy, r, c) { // Yüzbaşı: yuvarlak madalya + yıldız
  const k = mk(g, cx, cy, r, c);
  roundBase(k);
  k.star(0, -0.14, 0.4);
}
function medal4(g, cx, cy, r, c) { // Binbaşı: yuvarlak madalya + iki yıldız
  const k = mk(g, cx, cy, r, c);
  roundBase(k);
  k.star(-0.24, -0.14, 0.27);
  k.star(0.24, -0.14, 0.27);
}
function medal5(g, cx, cy, r, c) { // Albay: kanatlı madalya + yıldız
  const k = mk(g, cx, cy, r, c);
  k.poly([-0.62, -0.1, -1.0, -0.42, -0.9, -0.08, -1.0, 0.1, -0.84, 0.2, -0.88, 0.4, -0.62, 0.3], 0.9);
  k.poly([0.62, -0.1, 1.0, -0.42, 0.9, -0.08, 1.0, 0.1, 0.84, 0.2, 0.88, 0.4, 0.62, 0.3], 0.9);
  roundBase(k, false);
  k.star(0, -0.14, 0.4);
}
function medal6(g, cx, cy, r, c) { // Tuğgeneral: defne çelengi + yıldız
  const k = mk(g, cx, cy, r, c);
  laurel(k);
  k.star(0, -0.06, 0.4);
}
function medal7(g, cx, cy, r, c) { // Orgeneral: defne çelengi + kalkan + yıldız
  const k = mk(g, cx, cy, r, c);
  laurel(k);
  k.poly(MEDAL_SHIELD.map((v) => v * 0.5), 0.3);
  k.path(MEDAL_SHIELD.map((v) => v * 0.5), k.lw, true);
  k.star(0, -0.08, 0.26);
}
function medal8(g, cx, cy, r, c) { // Mareşal: defne çelengi + büyük yıldız + ışınlar
  const k = mk(g, cx, cy, r, c);
  laurel(k, 0.95);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.36;
    k.path([Math.cos(a) * 0.5, -0.06 + Math.sin(a) * 0.5, Math.cos(a) * 0.72, -0.06 + Math.sin(a) * 0.72], k.lw * 0.8, false, 0.8);
  }
  k.star(0, -0.06, 0.5);
  k.disc(0, -0.06, 0.12, 0.35);
}

/** Lig ikonu (rank_N) -> madalya ikonu. Madalyası olmayan kimlik olduğu gibi döner (kilit, rütbe ikonları). */
export const LEAGUE_MEDAL = Object.freeze({
  rank_0: 'medal_0', rank_2: 'medal_1', rank_5: 'medal_2', rank_7: 'medal_3', rank_8: 'medal_4',
  rank_10: 'medal_5', rank_11: 'medal_6', rank_14: 'medal_7', rank_15: 'medal_8',
});
export function medalIconId(id) {
  return LEAGUE_MEDAL[id] || id;
}

/**
 * Revizyon 50 (CİDDİ ASKERİ TEMA): lig madalyaları parlak sarı / altın DEĞİL, gerçekçi MAT AĞIR METALLERDİR:
 * kurşun -> ham demir -> koyu bronz -> bronz -> çelik -> açık çelik -> mat gümüş-çelik -> patinalı bronz -> ağır tungsten çeliği.
 * Yalnızca İSTEMCİ renk eşlemesidir (sunucu / config.js lig renkleri DEĞİŞMEZ; ayırt etme madalya biçimi + lig adıyla yapılır).
 */
export const MEDAL_METAL = Object.freeze([
  0x666b70, // Er: kurşun
  0x77706a, // Çavuş: ham demir
  0x7f5f3c, // Teğmen: koyu bronz
  0x946f43, // Yüzbaşı: bronz
  0x838a92, // Binbaşı: çelik
  0x9299a1, // Albay: açık çelik
  0xa3a9af, // Tuğgeneral: mat gümüş-çelik
  0xa8815a, // Orgeneral: patinalı bronz
  0xb4babf, // Mareşal: ağır tungsten çeliği
]);

/** Lig sırası (0..8) -> mat metal rengi (sayı). Sınır dışı değerler kenara sıkıştırılır. */
export function medalMetal(index) {
  const i = Math.max(0, Math.min(MEDAL_METAL.length - 1, Math.floor(Number(index) || 0)));
  return MEDAL_METAL[i];
}

/** Aynı metalin YAZI tonu: koyu zeminde okunur olsun diye kirli beyaza %45 karıştırılır (css '#rrggbb'). */
export function medalMetalCss(index) {
  const c = medalMetal(index);
  const mix = (a, b) => Math.round(a * 0.55 + b * 0.45);
  const r = mix((c >> 16) & 255, 0xd1);
  const g = mix((c >> 8) & 255, 0xd5);
  const b = mix(c & 255, 0xdb);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

// ---------------------------------------------------------------------
// BOMBALAR
// ---------------------------------------------------------------------
function bombNapalm(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Alev: dış gövde + iç yarık
  k.poly([0.05, -1.0, 0.42, -0.45, 0.72, -0.05, 0.74, 0.4, 0.4, 0.86, 0, 0.98, -0.4, 0.86, -0.74, 0.4, -0.7, -0.1, -0.46, -0.32, -0.38, 0.02, -0.18, -0.2, -0.12, -0.62]);
  k.poly([0, 0.2, 0.2, 0.46, 0.18, 0.72, 0, 0.84, -0.18, 0.72, -0.2, 0.46], 0.35);
}

function bombChem(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Biyolojik tehlike: üç halka + merkez + dış çember
  k.ring(0, 0, 0.94, k.lw * 0.8, 0.7);
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (TAU * i) / 3;
    k.ring(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.34, k.lw * 1.1);
    k.path([0, 0, Math.cos(a) * 0.78, Math.sin(a) * 0.78], k.lw * 1.1);
  }
  k.disc(0, 0, 0.17);
}

function bombNuke(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Radyasyon üç kanatlı işareti
  k.ring(0, 0, 0.96, k.lw * 0.8, 0.7);
  for (let i = 0; i < 3; i++) {
    const mid = -Math.PI / 2 + (TAU * i) / 3;
    k.sector(mid - Math.PI / 6, mid + Math.PI / 6, 0.26, 0.82);
  }
  k.disc(0, 0, 0.14);
}

function bombHydro(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Atom: üç yörünge + çekirdek + elektron noktaları
  for (let i = 0; i < 3; i++) {
    k.ellipse(0, 0, 0.96, 0.36, (Math.PI * i) / 3, k.lw * 0.9);
  }
  k.disc(0, 0, 0.2);
  k.disc(0.92, 0, 0.1);
  k.disc(-0.46, -0.8, 0.1);
  k.disc(-0.46, 0.8, 0.1);
}

function bombOrbital(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Yörünge topu: hedef halkası + artı nişangâh + üstte uydu gövdesi ve güneş paneli
  k.ellipse(0, 0.2, 0.82, 0.82, 0, k.lw * 0.9);
  k.path([0, -0.18, 0, 0.58], k.lw * 0.8);
  k.path([-0.6, 0.2, 0.6, 0.2], k.lw * 0.8);
  k.disc(0, 0.2, 0.12);
  k.poly([-0.16, -0.98, 0.16, -0.98, 0.16, -0.62, -0.16, -0.62]);
  k.poly([-0.78, -0.92, -0.26, -0.92, -0.26, -0.7, -0.78, -0.7], 0.8);
  k.poly([0.26, -0.92, 0.78, -0.92, 0.78, -0.7, 0.26, -0.7], 0.8);
}

// ---------------------------------------------------------------------
// GENEL İKONLAR
// ---------------------------------------------------------------------
function iPencil(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Kalem (adı düzenle): eğik gövde, uç, silgi; altta yazı çizgisi
  k.poly([0.52, -0.9, 0.9, -0.52, 0.3, 0.08, -0.08, -0.3]);
  k.poly([-0.14, -0.22, 0.24, 0.16, -0.52, 0.5, -0.82, 0.8, -0.5, 0.18], 0.9);
  k.path([-0.9, 0.92, 0.9, 0.92], k.lw * 0.9);
}

function iSpeech(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Konuşma balonu (TEPKİ): köşeleri kırpık gövde + sol altta kuyruk + üç nokta; dolu gövde, noktalar boşluk gibi okunur
  const body = [-0.86, -0.5, -0.62, -0.74, 0.62, -0.74, 0.86, -0.5, 0.86, 0.22, 0.62, 0.46, -0.1, 0.46, -0.52, 0.86, -0.46, 0.46, -0.62, 0.46, -0.86, 0.22];
  k.poly(body, 0.34);
  k.path(body, k.lw * 1.15, true);
  k.disc(-0.38, -0.14, 0.12);
  k.disc(0, -0.14, 0.12);
  k.disc(0.38, -0.14, 0.12);
}

function iSoldier(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Çelik miğfer (kubbe + küçük siperlik), yüz, çene kayışı, omuz
  const dome = arcPts(0, -0.2, 0.58, Math.PI, Math.PI * 2, 14);
  k.poly(dome.concat([0.64, -0.12, -0.64, -0.12]));
  k.rect(-0.04, -0.82, 0.08, 0.2, 0.5);
  k.poly([-0.4, -0.02, 0.4, -0.02, 0.34, 0.34, 0, 0.52, -0.34, 0.34], 0.5);
  k.path([-0.46, -0.1, -0.4, 0.3, -0.1, 0.5], k.lw * 0.8, false, 0.9);
  k.path([0.46, -0.1, 0.4, 0.3, 0.1, 0.5], k.lw * 0.8, false, 0.9);
  k.poly([-0.94, 0.98, -0.8, 0.66, -0.32, 0.58, 0.32, 0.58, 0.8, 0.66, 0.94, 0.98]);
}

function iToken(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Faset elmas (Jeton)
  const gem = [-0.74, -0.24, -0.42, -0.72, 0.42, -0.72, 0.74, -0.24, 0, 0.9];
  k.poly(gem, 0.3);
  k.path(gem, k.lw * 1.05, true);
  k.path([-0.74, -0.24, 0.74, -0.24], k.lw * 0.8);
  k.path([-0.42, -0.72, -0.2, -0.24, 0, 0.9], k.lw * 0.7);
  k.path([0.42, -0.72, 0.2, -0.24, 0, 0.9], k.lw * 0.7);
}

function iGold(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Külçe yığını: üstte tek, altta iki külçe
  k.poly([-0.32, -0.66, 0.32, -0.66, 0.46, -0.1, -0.46, -0.1], 0.6);
  k.poly([-0.96, 0.0, -0.06, 0.0, -0.18, 0.5, -0.82, 0.5]);
  k.poly([0.06, 0.0, 0.96, 0.0, 0.82, 0.5, 0.18, 0.5]);
  k.poly([-0.5, 0.58, 0.5, 0.58, 0.66, 0.96, -0.66, 0.96], 0.8);
}

function iGlobe(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.ring(0, 0, 0.9, k.lw);
  k.ellipse(0, 0, 0.42, 0.9, 0, k.lw * 0.7);
  k.path([-0.9, 0, 0.9, 0], k.lw * 0.7);
  k.path([-0.78, -0.44, 0.78, -0.44], k.lw * 0.6, false, 0.7);
  k.path([-0.78, 0.44, 0.78, 0.44], k.lw * 0.6, false, 0.7);
}

function iClock(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.ring(0, 0, 0.88, k.lw);
  k.path([0, 0, 0, -0.56], k.lw * 1.1);
  k.path([0, 0, 0.42, 0.2], k.lw * 1.1);
  k.disc(0, 0, 0.1);
  k.rect(-0.05, -0.98, 0.1, 0.16);
}

function iSwords(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // İki çapraz kılıç
  k.path([-0.8, -0.8, 0.42, 0.42], k.lw * 1.3);
  k.path([0.8, -0.8, -0.42, 0.42], k.lw * 1.3);
  k.path([0.12, 0.72, 0.72, 0.12], k.lw * 1.2);
  k.path([-0.12, 0.72, -0.72, 0.12], k.lw * 1.2);
  k.disc(0.62, 0.78, 0.12);
  k.disc(-0.62, 0.78, 0.12);
}

function iStore(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Mühimmat sandığı / sepet
  k.path([-0.96, -0.7, -0.6, -0.7, -0.34, 0.36, 0.7, 0.36], k.lw * 1.1);
  k.poly([-0.54, -0.36, 0.86, -0.36, 0.7, 0.2, -0.36, 0.2], 0.4);
  k.path([-0.54, -0.36, 0.86, -0.36, 0.7, 0.2, -0.36, 0.2], k.lw * 0.8, true);
  k.disc(-0.16, 0.7, 0.14);
  k.disc(0.56, 0.7, 0.14);
}

function iLock(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.rect(-0.62, -0.1, 1.24, 0.98);
  k.path(arcPts(0, -0.1, 0.4, Math.PI, TAU, 12), k.lw * 1.2);
}

function iUnlock(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.rect(-0.62, -0.1, 1.24, 0.98);
  k.path(arcPts(0.3, -0.5, 0.4, Math.PI, TAU, 12), k.lw * 1.2);
  k.path([-0.1, -0.5, -0.1, -0.1], k.lw * 1.2);
}

function iGift(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.poly([-0.8, -0.2, 0.8, -0.2, 0.8, 0.86, -0.8, 0.86], 0.3);
  k.box(-0.8, -0.2, 1.6, 1.06, k.lw);
  k.rect(-0.1, -0.2, 0.2, 1.06);
  k.rect(-0.9, -0.52, 1.8, 0.32);
  k.poly([0, -0.54, -0.5, -0.94, -0.18, -0.96], 0.9);
  k.poly([0, -0.54, 0.5, -0.94, 0.18, -0.96], 0.9);
}

function iEye(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Badem biçimi: iki yay köşelerde buluşur
  const top = arcPts(0, 0.675, 1.125, -2.498, -0.6435, 12);
  const bot = arcPts(0, -0.675, 1.125, 0.6435, 2.498, 12);
  k.path(top.concat(bot), k.lw, true);
  k.disc(0, 0, 0.3);
}

function iStop(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.rect(-0.6, -0.6, 1.2, 1.2);
}

function iCrown(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.poly([-0.92, 0.7, -0.92, -0.5, -0.46, 0, 0, -0.78, 0.46, 0, 0.92, -0.5, 0.92, 0.7]);
  k.rect(-0.92, 0.78, 1.84, 0.16, 0.7);
}

function iFlag(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.rect(-0.66, -0.9, 0.14, 1.84);
  k.poly([-0.52, -0.84, 0.78, -0.84, 0.46, -0.36, 0.78, 0.12, -0.52, 0.12]);
}

function iTribe(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Çadır
  k.poly([0, -0.86, 0.94, 0.78, -0.94, 0.78], 0.3);
  k.path([0, -0.86, 0.94, 0.78, -0.94, 0.78], k.lw, true);
  k.poly([0, -0.1, 0.34, 0.78, -0.34, 0.78]);
  k.path([0, -0.86, 0, -1.0], k.lw);
}

function iTarget(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.ring(0, 0, 0.66, k.lw);
  k.path([0, -1.0, 0, -0.34], k.lw);
  k.path([0, 1.0, 0, 0.34], k.lw);
  k.path([-1.0, 0, -0.34, 0], k.lw);
  k.path([1.0, 0, 0.34, 0], k.lw);
  k.disc(0, 0, 0.1);
}

/** Dişli (Ayarlar): 8 dişli halka. */
function iGear(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const py = ca;
    const r0 = 0.56;
    const r1 = 0.98;
    k.poly([
      ca * r0 + px * 0.2, sa * r0 + py * 0.2,
      ca * r1 + px * 0.15, sa * r1 + py * 0.15,
      ca * r1 - px * 0.15, sa * r1 - py * 0.15,
      ca * r0 - px * 0.2, sa * r0 - py * 0.2,
    ]);
  }
  k.ring(0, 0, 0.56, k.lw * 2.1);
  k.disc(0, 0, 0.13);
}

function iArrowUp(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.poly([0, -0.86, 0.86, 0.56, -0.86, 0.56]);
}

function iArrowDown(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.poly([0, 0.86, 0.86, -0.56, -0.86, -0.56]);
}

function iCheck(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.path([-0.8, 0.06, -0.28, 0.6, 0.84, -0.6], k.lw * 1.6);
}

function iLand(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Karo ızgarası (fetih / toprak)
  k.rect(-0.88, -0.88, 0.8, 0.8);
  k.rect(0.08, -0.88, 0.8, 0.8, 0.55);
  k.rect(-0.88, 0.08, 0.8, 0.8, 0.55);
  k.rect(0.08, 0.08, 0.8, 0.8);
}

function iStar(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  k.star(0, 0.04, 0.94);
}

// ---------------------------------------------------------------------
// ASKERİ İŞARETLER (emote) - tek renkli, köşeli
// ---------------------------------------------------------------------
/** Çokgeni X ekseninde aynalar (sıra tersine çevrilir: sarım yönü korunur). */
function mirrorPts(pts) {
  const out = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(-pts[i], pts[i + 1]);
  return out;
}

function emSword(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Dik duran kılıç: bıçak, siperlik, kabza, topuz
  k.poly([0, -0.98, 0.17, -0.7, 0.17, 0.2, -0.17, 0.2, -0.17, -0.7]);
  k.path([0, -0.78, 0, 0.1], k.lw * 0.6, false, 0.35);
  k.rect(-0.56, 0.2, 1.12, 0.15);
  k.rect(-0.07, 0.35, 0.14, 0.4);
  k.disc(0, 0.84, 0.11);
}

function emShield(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  const shield = [-0.8, -0.84, 0, -0.98, 0.8, -0.84, 0.8, 0.06, 0.48, 0.6, 0, 0.98, -0.48, 0.6, -0.8, 0.06];
  k.poly(shield, 0.28);
  k.path(shield, k.lw * 1.2, true);
  // Orta yıldız: dinî bir simge izlenimi vermez, askeri rozet gibi okunur
  k.star(0, -0.02, 0.54);
  k.path([-0.4, 0.62, 0, 0.82, 0.4, 0.62], k.lw * 0.8, false, 0.7);
}

function emFlag(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Direk + yırtmaçlı sancak + zemin çizgisi + direk ucunda mızrak başı
  k.rect(-0.62, -0.78, 0.13, 1.7);
  k.poly([-0.555, -1.0, -0.47, -0.8, -0.64, -0.8]);
  k.poly([-0.49, -0.74, 0.86, -0.74, 0.58, -0.3, 0.86, 0.14, -0.49, 0.14]);
  k.star(0.12, -0.3, 0.26, 0.55);
  k.rect(-0.9, 0.9, 1.8, 0.1, 0.6);
}

function emMarch(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Üç ardışık şevron: ilerleyiş / genişleme
  for (let i = 0; i < 3; i++) {
    const x = -0.78 + i * 0.5;
    k.poly([x, -0.78, x + 0.34, -0.78, x + 0.76, 0, x + 0.34, 0.78, x, 0.78, x + 0.42, 0], i === 0 ? 0.45 : i === 1 ? 0.75 : 1);
  }
}

function emSkull(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Kafatası: kubbe + çene, göz çukurları, burun, dişler
  const dome = arcPts(0, -0.16, 0.7, Math.PI, TAU, 14);
  const outline = dome.concat([0.7, 0.2, 0.46, 0.36, 0.46, 0.8, -0.46, 0.8, -0.46, 0.36, -0.7, 0.2]);
  k.poly(outline, 0.22);
  k.path(outline, k.lw * 1.15, true);
  k.poly([-0.5, -0.2, -0.12, -0.2, -0.12, 0.14, -0.5, 0.14]);
  k.poly([0.12, -0.2, 0.5, -0.2, 0.5, 0.14, 0.12, 0.14]);
  k.poly([0, 0.2, 0.12, 0.42, -0.12, 0.42]);
  k.path([-0.22, 0.56, -0.22, 0.8], k.lw * 0.7);
  k.path([0, 0.56, 0, 0.8], k.lw * 0.7);
  k.path([0.22, 0.56, 0.22, 0.8], k.lw * 0.7);
}

function emRadiation(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Uyarı eşkenar dörtgeni + üç kanatlı radyasyon işareti
  const dia = [0, -1.0, 1.0, 0, 0, 1.0, -1.0, 0];
  k.path(dia, k.lw * 1.2, true);
  for (let i = 0; i < 3; i++) {
    const mid = -Math.PI / 2 + (TAU * i) / 3;
    k.sector(mid - Math.PI / 6, mid + Math.PI / 6, 0.14, 0.52);
  }
  k.disc(0, 0, 0.09);
}

function emKeg(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Barut fıçısı: köşeli gövde, iki çember, fitil ve kıvılcım
  const body = [-0.58, -0.5, 0.58, -0.5, 0.74, 0.06, 0.58, 0.8, -0.58, 0.8, -0.74, 0.06];
  k.poly(body, 0.3);
  k.path(body, k.lw * 1.15, true);
  k.path([-0.68, -0.16, 0.68, -0.16], k.lw * 0.9);
  k.path([-0.68, 0.46, 0.68, 0.46], k.lw * 0.9);
  k.path([0, -0.5, 0.06, -0.72, 0.3, -0.82], k.lw * 0.9);
  k.star(0.4, -0.86, 0.22);
}

function emFlameSword(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Kılıç + iki yanında yükselen köşeli alev dilleri
  const flameR = [0.2, 0.3, 0.66, 0.12, 0.54, -0.22, 0.74, -0.58, 0.46, -0.44, 0.4, -0.92, 0.26, -0.5, 0.2, -0.2];
  k.poly(flameR, 0.6);
  k.poly(mirrorPts(flameR), 0.6);
  k.poly([0, -0.98, 0.14, -0.72, 0.14, 0.3, -0.14, 0.3, -0.14, -0.72]);
  k.rect(-0.5, 0.3, 1.0, 0.13);
  k.rect(-0.06, 0.43, 0.12, 0.34);
  k.disc(0, 0.86, 0.1);
}

function emEagle(g, cx, cy, r, c) {
  const k = mk(g, cx, cy, r, c);
  // Kanatları kaldırmış kartal: tırtıklı iki kanat, profilden baş + gaga, yelpaze kuyruk
  const wingR = [0.12, -0.22, 0.5, -0.64, 1.0, -0.9, 0.9, -0.54, 0.98, -0.46, 0.84, -0.22, 0.9, -0.12, 0.72, 0.06, 0.74, 0.16, 0.5, 0.2, 0.46, 0.36, 0.2, 0.28];
  k.poly(wingR, 0.9);
  k.poly(mirrorPts(wingR), 0.9);
  // Gövde
  k.poly([0, -0.46, 0.16, -0.3, 0.2, 0.3, 0, 0.56, -0.2, 0.3, -0.16, -0.3]);
  // Baş + gaga (sağa bakar)
  k.poly([-0.1, -0.78, 0.1, -0.78, 0.14, -0.56, -0.12, -0.56]);
  k.poly([0.1, -0.74, 0.34, -0.62, 0.1, -0.6]);
  // Yelpaze kuyruk
  k.poly([-0.32, 0.52, -0.22, 0.98, -0.08, 0.72, 0, 1.0, 0.08, 0.72, 0.22, 0.98, 0.32, 0.52]);
}

// ---------------------------------------------------------------------
// KAYIT DEFTERİ
// ---------------------------------------------------------------------
const DRAWERS = {
  b_post: bPost,
  b_factory: bFactory,
  b_city: bCity,
  b_sam: bSam,
  b_port: bPort,
  b_warship: bWarship,
  b_silo: bSilo,
  bomb_napalm: bombNapalm,
  bomb_chem: bombChem,
  bomb_nuke: bombNuke,
  bomb_hydro: bombHydro,
  bomb_orbit: bombOrbital,
  speech: iSpeech,
  pencil: iPencil,
  soldier: iSoldier,
  token: iToken,
  gold: iGold,
  globe: iGlobe,
  clock: iClock,
  swords: iSwords,
  store: iStore,
  lock: iLock,
  unlock: iUnlock,
  gift: iGift,
  eye: iEye,
  stop: iStop,
  crown: iCrown,
  flag: iFlag,
  tribe: iTribe,
  target: iTarget,
  arrow_up: iArrowUp,
  arrow_down: iArrowDown,
  check: iCheck,
  gear: iGear,
  land: iLand,
  star: iStar,
  em_sword: emSword,
  em_shield: emShield,
  em_flag: emFlag,
  em_march: emMarch,
  em_skull: emSkull,
  em_radiation: emRadiation,
  em_keg: emKeg,
  em_flame_sword: emFlameSword,
  em_eagle: emEagle,
};
Object.assign(DRAWERS, {
  medal_0: medal0, medal_1: medal1, medal_2: medal2, medal_3: medal3, medal_4: medal4,
  medal_5: medal5, medal_6: medal6, medal_7: medal7, medal_8: medal8,
});
for (let i = 0; i < 16; i++) {
  DRAWERS[`rank_${i}`] = (g, cx, cy, r, c) => drawRank(g, i, cx, cy, r, c);
}

export const ICON_IDS = Object.freeze(Object.keys(DRAWERS));

// ---------------------------------------------------------------------
// İKON PAKETİ (Revizyon B2b-1): ek ikon kümeleri (ör. amblem simgeleri, js/ui/EmblemIcons.js) buraya kaydedilir.
// Paket ikonları ensureIcons() ile TOPLU üretilmez (yüzlerce doku açılışı yavaşlatırdı);
// makeIcon / setIcon ilk kullanımda yalnızca o ikonun dokusunu üretir (ensureIcon).
// ---------------------------------------------------------------------
const PACK = {};
export function registerIconPack(map) {
  Object.assign(PACK, map);
}
export function hasIcon(id) {
  return !!(DRAWERS[id] || PACK[id]);
}
function drawerOf(id) {
  return DRAWERS[id] || PACK[id] || null;
}

/** Bina kimliği -> ikon kimliği. */
export const BUILDING_ICON = Object.freeze({
  DEFENSE_POST: 'b_post',
  FACTORY: 'b_factory',
  CITY: 'b_city',
  SAM: 'b_sam',
  PORT: 'b_port',
  MISSILE_SILO: 'b_silo',
  WARSHIP: 'b_warship',
});

/** Bomba kimliği -> ikon + renk kodu (kırmızı / yeşil / sarı / mor). */
export const BOMB_ICON = Object.freeze({
  NAPALM:   Object.freeze({ icon: 'bomb_napalm', color: 0xb23a34, css: '#b23a34', soft: '#dc8f88' }),
  CHEMICAL: Object.freeze({ icon: 'bomb_chem',   color: 0x8a9a45, css: '#8a9a45', soft: '#b4bf7c' }),
  NUCLEAR:  Object.freeze({ icon: 'bomb_nuke',   color: 0xc28b35, css: '#c28b35', soft: '#dcb26a' }),
  HYDROGEN: Object.freeze({ icon: 'bomb_hydro',  color: 0x8576a0, css: '#8576a0', soft: '#b5a7cf' }),
  ORBITAL:  Object.freeze({ icon: 'bomb_orbit',  color: 0x6f8fb8, css: '#6f8fb8', soft: '#a3bbd9' }),
});

/** Hesap rütbesi (0..15) -> ikon kimliği. */
export function rankIconId(index) {
  return `rank_${Math.max(0, Math.min(15, Math.floor(Number.isFinite(index) ? index : 0)))}`;
}

// ---------------------------------------------------------------------
// ÇİZİM / DOKU / GÖRÜNTÜ
// ---------------------------------------------------------------------
/**
 * Bir ikonu doğrudan Graphics'e çizer (harita, rozet, plaka içi).
 * Bilinmeyen kimlik sessizce yok sayılır (false döner).
 */
export function drawIcon(g, id, cx, cy, r, color = 0xffffff, alpha = 1) {
  const fn = drawerOf(id);
  if (!fn || !g) return false;
  GA = alpha;
  try {
    fn(g, cx, cy, r, color);
  } finally {
    GA = 1;
  }
  return true;
}

/** Tüm ikonların BEYAZ dokularını bir kez üretir (sahneler arası paylaşılır). */
export function ensureIcons(scene) {
  if (!scene || !scene.textures || !scene.add) return;
  const half = TEX_SIZE / 2;
  for (const id of ICON_IDS) {
    const key = TEX_PREFIX + id;
    if (scene.textures.exists(key)) continue;
    const g = scene.add.graphics();
    g.setVisible(false);
    DRAWERS[id](g, half, half, half - 4, 0xffffff);
    g.generateTexture(key, TEX_SIZE, TEX_SIZE);
    g.destroy();
  }
}

/** Tek bir ikonun BEYAZ dokusunu (yoksa) üretir; paket ikonları için tembel üretim. */
export function ensureIcon(scene, id) {
  if (!scene || !scene.textures || !scene.add) return false;
  const key = TEX_PREFIX + id;
  if (scene.textures.exists(key)) return true;
  const fn = drawerOf(id);
  if (!fn) return false;
  const half = TEX_SIZE / 2;
  const g = scene.add.graphics();
  g.setVisible(false);
  fn(g, half, half, half - 4, 0xffffff);
  g.generateTexture(key, TEX_SIZE, TEX_SIZE);
  g.destroy();
  return true;
}

/** Renklendirilmiş ikon Image'ı. size = ekran piksel boyu. */
export function makeIcon(scene, id, x, y, size, color = 0xffffff) {
  ensureIcons(scene);
  ensureIcon(scene, id);
  const img = scene.add.image(x, y, TEX_PREFIX + id);
  img.setDisplaySize(size, size);
  img.setTint(color);
  img._iconId = id;
  img._iconScene = scene; // setIcon: paket ikonlarının dokusunu tembel üretmek için (Phaser'da img.scene de vardır)
  return img;
}

/** Var olan ikon Image'ının kimliğini / rengini değiştirir. */
export function setIcon(img, id, color) {
  if (!img) return;
  if (id && img._iconId !== id) {
    const sc = img._iconScene || img.scene;
    if (sc) ensureIcon(sc, id);
    img.setTexture(TEX_PREFIX + id);
    img._iconId = id;
  }
  if (color !== undefined) img.setTint(color);
}

// ---------------------------------------------------------------------
// LOGO: kalkan + dünya haritası + iç içe V
// ---------------------------------------------------------------------
export const LOGO_COLORS = Object.freeze({
  ice: 0x7b8088,      // mat metal (kalkan kenarı, dünya)
  iceSoft: 0xd1d5db,  // dış V: kirli beyaz
  gold: 0xc28b35,     // iç V: mat kehribar
  fill: 0x141517,
});

/**
 * Vektörel marka logosu. (cx, cy) = merkez, s = yarı yükseklik (kalkan 2*s yüksekliğinde).
 * @param {Phaser.GameObjects.Graphics} g
 */
export function drawLogo(g, cx, cy, s, opts = {}) {
  const col = Object.assign({}, LOGO_COLORS, opts.colors || {});
  const k = mk(g, cx, cy, s, col.ice);
  const stroke = (pts, w, color, alpha = 1, close = false) => {
    g.lineStyle(w, color, alpha);
    g.beginPath();
    g.moveTo(cx + pts[0] * s, cy + pts[1] * s);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(cx + pts[i] * s, cy + pts[i + 1] * s);
    if (close) g.closePath();
    g.strokePath();
  };
  const fill = (pts, color, alpha = 1) => {
    g.fillStyle(color, alpha);
    g.beginPath();
    g.moveTo(cx + pts[0] * s, cy + pts[1] * s);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(cx + pts[i] * s, cy + pts[i + 1] * s);
    g.closePath();
    g.fillPath();
  };

  // Kalkan
  const shield = [-0.82, -0.86, 0, -1.0, 0.82, -0.86, 0.82, 0.08, 0.5, 0.62, 0, 1.0, -0.5, 0.62, -0.82, 0.08];
  fill(shield, col.fill, 1);
  stroke(shield, Math.max(2, s * 0.09), col.ice, 1, true);
  const inner = shield.map((v) => v * 0.9);
  stroke(inner, Math.max(1, s * 0.03), col.ice, 0.45, true);

  // Dünya: çember + meridyen + kıtalar
  const gy = -0.1;
  g.lineStyle(Math.max(1, s * 0.035), col.ice, 0.55);
  g.strokeCircle(cx, cy + gy * s, 0.6 * s);
  const mer = ellipsePts(0, gy, 0.26, 0.6, 0, 24);
  stroke(mer, Math.max(1, s * 0.03), col.ice, 0.35, true);
  stroke([-0.6, gy, 0.6, gy], Math.max(1, s * 0.03), col.ice, 0.35);
  fill([-0.46, -0.36, -0.26, -0.46, -0.1, -0.32, -0.2, -0.12, -0.16, 0.1, -0.3, 0.26, -0.38, 0.1, -0.34, -0.1], col.ice, 0.42);
  fill([0.02, -0.4, 0.36, -0.42, 0.5, -0.2, 0.36, -0.04, 0.2, 0.3, 0.08, 0.2, 0.1, -0.04, -0.02, -0.2], col.ice, 0.42);

  // İç içe V: dış V açık buz, iç V altın
  stroke([-0.52, -0.6, 0, 0.56, 0.52, -0.6], Math.max(3, s * 0.2), col.iceSoft, 1, false);
  stroke([-0.26, -0.6, 0, -0.02, 0.26, -0.6], Math.max(2, s * 0.1), col.gold, 1, false);

  // Üst yıldız
  g.fillStyle(col.gold, 1);
  const st = starPts(0, -0.86, 0.12);
  g.beginPath();
  g.moveTo(cx + st[0] * s, cy + st[1] * s);
  for (let i = 2; i < st.length; i += 2) g.lineTo(cx + st[i] * s, cy + st[i + 1] * s);
  g.closePath();
  g.fillPath();
  return k;
}
