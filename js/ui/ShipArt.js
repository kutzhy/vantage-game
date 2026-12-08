// =====================================================================
// VANTAGE: World PvP - js/ui/ShipArt.js
// Revizyon 44: 2.5D GEMİ MODELLERİ (Phaser Graphics ile VEKTÖREL; harici PNG yok). Bina çizimleriyle (BuildingArt.js) aynı kalem,
// aynı palet, aynı ışık (sol-üst) ve aynı "bir kez pişir" yöntemi: gemi dokusu ilk görünüşte BİR KEZ üretilir (generateTexture) ve
// harita onu Image olarak gösterir; karelerde yeniden çizim yok.
//
//   TRADE   : ticaret gemisi (konteyner gemisi): kıçta köprü + baca, güvertede renkli konteyner yığınları, baş direk
//   WARSHIP : savaş gemisi (destroyer): sivri pruva, ön / arka top kulesi, füze rampaları, radar direği, helikopter pisti
//   LANDING : çıkarma gemisi (LST): geniş düz gövde, açık araç güvertesi (kamyon / tank / asker), pruva rampası, kıç köprüsü
//
// Tuval 200 x 100 birim (2:1), gemi SAĞA bakar (pruva sağda); çağıran taraf yön için scaleX = -1 kullanır. Su çizgisi y = 66.
// Gemi KOZMETİĞİ korunur: sahibin kuşandığı gemi skini (kind / c1 / c2) gövde rengini, süsü ve vurgu rengini belirler;
// skin yoksa gövde mat deniz grisi, vurgu sahibin rengidir (baca bandı, flama, gövde şeridi).
//
// Yalnızca BuildingArt.js'in izin verdiği Graphics çağrıları kullanılır (testte kaydedilip PNG'ye çevrilebilir).
// =====================================================================
import { Pen, ART, hash2 } from './BuildingArt.js';

/** Dokunun yüksekliği (piksel); genişlik 2 katıdır. 6 px / dünya pikseli keskinliği için gemi ekranda ~40 px, doku 240 px. */
export const SHIP_TEX_H = 120;
export const SHIP_TEX_W = SHIP_TEX_H * 2;
export const TEX_PREFIX_SHIP = 'sart_';

/** Gemi sınıfları: ekranda (zoom = 1) görünen genişlik / yükseklik (px). Savaş gemisi en büyük, ticaret gemisi en küçük. */
export const SHIP_CLASSES = Object.freeze({
  TRADE:   Object.freeze({ id: 'TRADE',   name: 'Ticaret Gemisi', w: 30, h: 15 }),
  WARSHIP: Object.freeze({ id: 'WARSHIP', name: 'Savaş Gemisi',   w: 46, h: 23 }),
  LANDING: Object.freeze({ id: 'LANDING', name: 'Çıkarma Gemisi', w: 38, h: 19 }),
});
export const SHIP_CLASS_IDS = Object.freeze(Object.keys(SHIP_CLASSES));

export const SHIP_KINDS = Object.freeze(['plain', 'stripe', 'camo', 'plate', 'ornate', 'glow']);

const WATERLINE = 66;

// mat konteyner renkleri (üst, ön, yan)
const CONT = Object.freeze([
  Object.freeze({ top: 0xa9643d, front: 0x874a2c, side: 0x643520 }), // pas
  Object.freeze({ top: 0x7f8652, front: 0x646c3d, side: 0x4a5130 }), // zeytin
  Object.freeze({ top: 0x8da0ae, front: 0x6b7f8f, side: 0x4e5f6c }), // soluk mavi
  Object.freeze({ top: 0xb9ad7e, front: 0x978d62, side: 0x756c4b }), // haki
  Object.freeze({ top: 0xa3acb3, front: 0x7d8790, side: 0x5d666e }), // çelik
]);

const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
/** Rengi k oranında açar (k > 0) ya da koyulaştırır (k < 0). */
export function shade(c, k) {
  const r = (c >> 16) & 255; const g = (c >> 8) & 255; const b = c & 255;
  const f = (v) => (k >= 0 ? v + (255 - v) * k : v * (1 + k));
  return (clamp8(f(r)) << 16) | (clamp8(f(g)) << 8) | clamp8(f(b));
}
/** a ile b'yi k oranında karıştırır (k = 0 -> a, 1 -> b). */
export function mixColor(a, b, k) {
  const f = (sh) => clamp8(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k);
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
// skin yokken gövde mat gri; sahibin rengiyle ılımlı harmanlanır (uzaktan hangi gemi kimin okunur)
const baseHull = (st, grey) => (Number.isFinite(st.hull) ? st.hull : mixColor(grey, st.accent, 0.3));
const hullPal = (c) => ({ top: shade(c, 0.24), front: c, side: shade(c, -0.32) });

/** Gemi doku anahtarı: sınıf + skin türü + gövde + vurgu rengi (renk değişirse doku yeniden üretilir). */
export function shipArtKey(cls, style = {}) {
  const kind = SHIP_KINDS.includes(style.kind) ? style.kind : 'plain';
  const hx = (v) => ((Number.isFinite(v) ? v : 0) >>> 0).toString(16).padStart(6, '0');
  const hull = Number.isFinite(style.hull) ? hx(style.hull) : 'x';
  return `${TEX_PREFIX_SHIP}${cls}_${kind}_${hull}_${hx(style.accent)}`;
}

// ---------------------------------------------------------------------
// ortak parçalar
// ---------------------------------------------------------------------
/** Gövde altında su gölgesi + pruva / kıç köpüğü (gemiyi suya oturtur). */
function seat(P, x0, x1, bow = true) {
  P.ellipse((x0 + x1) / 2 + 3, WATERLINE + 8, x1 - x0 + 6, 9, ART.shadow, 0.3);
  P.ellipse((x0 + x1) / 2, WATERLINE + 3, x1 - x0 + 4, 5, ART.water, 0.55);
  // kıç izi (geride köpük)
  for (let k = 0; k < 4; k++) P.ellipse(x0 - 4 - k * 5, WATERLINE + 2 + (k % 2) * 1.5, 9 - k, 2.6, 0xffffff, 0.34 - k * 0.07);
  if (bow) {
    P.ellipse(x1 + 1, WATERLINE + 1.5, 15, 6, 0xffffff, 0.42);
    P.ellipse(x1 - 6, WATERLINE + 2.2, 15, 4, 0xffffff, 0.3);
  }
}

/** Su çizgisi köpüğü: gövde boyunca ince beyaz çizgi. */
function foamLine(P, x0, x1) {
  P.line(x0, WATERLINE + 0.4, x1, WATERLINE + 0.4, 1.6, 0xffffff, 0.5);
  P.line(x0 + 4, WATERLINE + 1.7, x1 - 8, WATERLINE + 1.7, 0.9, 0xffffff, 0.25);
}

/** Gövde kaplaması: skin türüne göre süs. (x0..x1) gövde uzunluğu, (yTop..yBot) bant. Hepsi deterministik. */
function skinDecor(P, kind, hull, accent, x0, x1, yTop, yBot) {
  if (kind === 'stripe') {
    P.rect(x0 + 6, yTop + (yBot - yTop) * 0.28, x1 - x0 - 16, 1.6, accent, 0.95);
    P.rect(x0 + 8, yTop + (yBot - yTop) * 0.62, x1 - x0 - 20, 1.6, accent, 0.95);
  } else if (kind === 'camo') {
    for (let i = 0; i < 9; i++) {
      const x = x0 + 8 + hash2(i, hull % 97) * (x1 - x0 - 30);
      const y = yTop + hash2(hull % 89, i) * (yBot - yTop - 4);
      P.rect(x, y, 7 + hash2(i, 3) * 12, 2 + hash2(5, i) * 3, i % 2 ? accent : 0x000000, 0.42);
    }
  } else if (kind === 'plate') {
    for (let i = 1; i < 12; i++) P.line(x0 + ((x1 - x0) * i) / 12, yTop, x0 + ((x1 - x0) * i) / 12 - 1, yBot, 0.5, accent, 0.7);
    for (let i = 0; i < 10; i++) P.circle(x0 + 10 + i * ((x1 - x0 - 24) / 9), yTop + 1.6, 0.8, accent, 0.9);
  } else if (kind === 'ornate') {
    P.line(x0 + 4, yTop + 0.8, x1 - 6, yTop + 0.8, 1.2, accent, 1);
    P.line(x0 + 8, yBot - 0.8, x1 - 12, yBot - 0.8, 1.2, accent, 1);
    for (let i = 0; i < 6; i++) P.circle(x0 + 16 + i * ((x1 - x0 - 40) / 5), (yTop + yBot) / 2, 1.1, accent, 1);
  }
}

/** Flama / bayrak: direğin ucundan geriye (SOLA) uçan üçgen bayrak, sahip renginde. */
function pennant(P, x, y, accent, len = 11) {
  P.poly([x, y, x - len, y + 1.6, x - len * 0.8, y + 3.2, x - len, y + 5, x, y + 4.4], accent, 1);
  P.line(x, y - 0.5, x, y + 6, 0.7, ART.steelDk.front, 1);
}

// ---------------------------------------------------------------------
// TİCARET GEMİSİ (konteyner gemisi)
// ---------------------------------------------------------------------
function drawTrade(P, st) {
  const hullC = baseHull(st, 0x5d666e);
  const H = hullPal(hullC);
  seat(P, 20, 188);
  // alt gövde (su altı boyası: pas)
  P.poly([22, 60, 180, 60, 176, 71, 30, 71, 22, 66], ART.rust.side);
  // ana gövde: kıç düz, pruva eğik
  P.poly([22, 43, 170, 43, 186, 36, 191, 36, 181, 62, 22, 62], H.front);
  // güverte kenarı (ışık) + gövde alt gölgesi
  P.poly([22, 43, 170, 43, 186, 36, 191, 36, 190, 38, 170, 45, 22, 45], H.top);
  P.poly([22, 58, 181, 58, 181, 62, 22, 62], H.side, 0.5);
  skinDecor(P, st.kind, hullC, st.accent, 22, 182, 46, 58);
  // yük hattı: sahip renginde ince şerit
  P.rect(24, 53.4, 154, 1.5, st.accent, 0.9);
  // güverte üstü (üstten görünen yüzey)
  P.poly([22, 43, 170, 43, 177, 39.4, 29, 39.4], ART.steelDk.top);
  // konteyner yığınları (sol -> sağ), farklı yükseklik ve renk
  const heights = [2, 3, 3, 2, 3, 2];
  for (let i = 0; i < heights.length; i++) {
    const x = 64 + i * 17;
    for (let r = 0; r < heights[i]; r++) {
      P.box(x, 43 - r * 8.4, 14.5, 8, 6, CONT[(i * 2 + r * 3 + (st.seed || 0)) % CONT.length]);
    }
  }
  // kıç köprüsü: alt blok + üst köprü + pencere şeridi
  P.shadowBox(26, 43, 32, 17, 14, 0.4, 0.28);
  P.box(26, 43, 32, 17, 14, ART.concrete, { top: 0xd2d0c4 });
  P.windows(29, 31, 26, 6, 6, 1, 4, 0.7);
  P.box(32, 26, 22, 9, 11, ART.concrete, { top: 0xd2d0c4 });
  P.rect(33.5, 19.6, 19, 3.6, 0x1b2a33);
  P.rect(33.5, 19.6, 19, 1, 0xffffff, 0.14);
  // baca: sahip renginde bant + koyu ağız
  P.cyl(40, 26, 9, 14, ART.steelDk);
  P.rect(40, 17.5, 9, 3, st.accent, 1);
  P.ellipse(44.5, 12, 9, 3, 0x000000, 0.55);
  P.circle(50, 7, 2.6, 0xcfd2cc, 0.26);
  P.circle(54, 4, 2.2, 0xcfd2cc, 0.18);
  // direk + radar + bayrak
  P.line(50, 19, 50, 6, 1, ART.steelDk.front);
  P.line(46.5, 10, 53.5, 10, 0.9, ART.steel.top);
  P.lamp(50, 5, ART.warn, 1.1);
  pennant(P, 50, 6.5, st.accent, 10);
  // baş: palamar direği + ışık
  P.box(170, 43, 6, 5, 4, ART.steelDk);
  P.line(180, 40, 180, 30, 0.9, ART.steelDk.front);
  P.lamp(180, 29, ART.window, 1);
  foamLine(P, 22, 182);
  if (st.kind === 'glow') P.outline([22, 43, 170, 43, 186, 36, 191, 36, 181, 62, 22, 62], 1.4, st.accent, 0.9);
}

// ---------------------------------------------------------------------
// SAVAŞ GEMİSİ (destroyer)
// ---------------------------------------------------------------------
function drawWarship(P, st) {
  const hullC = baseHull(st, 0x7d8790);
  const H = hullPal(hullC);
  seat(P, 14, 194);
  // su altı: koyu kırmızımsı boya
  P.poly([20, 61, 184, 61, 178, 71, 30, 71, 18, 66], ART.rust.side);
  // gövde: uzun, pruvada yükselen sivri hat
  const hull = [12, 48, 148, 48, 172, 45.5, 200, 36, 190, 62, 20, 62];
  P.poly(hull, H.front);
  P.poly([12, 48, 148, 48, 172, 45.5, 200, 36, 199, 39, 172, 48.5, 12, 51], H.top);
  P.poly([20, 58, 190, 58, 190, 62, 20, 62], H.side, 0.5);
  skinDecor(P, st.kind, hullC, st.accent, 14, 188, 50, 58);
  // ulusal şerit (sahip rengi) + gövde numarası çubukları
  P.rect(22, 53.5, 150, 1.7, st.accent, 0.95);
  P.rect(156, 55.8, 2.2, 3.8, ART.white, 0.9);
  P.rect(160, 55.8, 2.2, 3.8, ART.white, 0.9);
  // güverte üstü yüzeyi
  P.poly([12, 48, 148, 48, 154, 44.6, 18, 44.6], ART.steelDk.top);

  // helikopter pisti (kıç): H işareti
  P.rect(18, 44.8, 38, 3, ART.steelDk.front);
  P.line(32, 44.9, 32, 47.6, 0.7, ART.white, 0.9);
  P.line(40, 44.9, 40, 47.6, 0.7, ART.white, 0.9);
  P.line(32, 46.2, 40, 46.2, 0.7, ART.white, 0.9);
  // arka top kulesi (öne bakar)
  P.shadowBox(60, 48, 14, 7, 8, 0.4, 0.25);
  P.box(60, 48, 14, 7, 8, ART.steel);
  P.bar(73, 43.2, 16, 4, 2, ART.steelDk.front);
  // ana üst yapı: iki kat + köprü
  P.shadowBox(80, 48, 44, 14, 14, 0.5, 0.3);
  P.box(80, 48, 44, 14, 14, ART.steel, { top: ART.steel.top });
  P.windows(83, 39, 30, 5, 6, 1, 8, 0.6);
  P.box(92, 34, 22, 9, 11, ART.steel);
  P.rect(94, 27.6, 18, 3.4, 0x1b2a33);
  P.rect(94, 27.6, 18, 0.9, 0xffffff, 0.14);
  // radome (beyaz küre) + radar direği
  P.circle(86, 33, 4.2, 0xdedcd0, 1);
  P.circle(84.8, 31.6, 1.4, 0xffffff, 0.7);
  P.line(103, 25, 103, 7, 1.1, ART.steelDk.front);
  P.line(98, 12, 108, 12, 0.9, ART.steel.top);
  P.line(100, 17, 106, 17, 0.8, ART.steel.top);
  P.ellipse(103, 6.5, 13, 3, ART.steelDk.top, 1);
  P.lamp(103, 4.2, ART.warn, 1.1);
  pennant(P, 103, 9.5, st.accent, 12);
  // bacalar (iki eğik kutu) + ısı dalgası
  P.box(112, 34, 9, 12, 7, ART.steelDk);
  P.ellipse(116.5, 18.5, 8, 2.2, 0x000000, 0.5);
  P.circle(122, 14, 2.4, 0xcfd2cc, 0.2);
  P.box(128, 48, 10, 8, 7, ART.steelDk);
  P.ellipse(133, 38.8, 8, 2.2, 0x000000, 0.5);
  // füze rampası (VLS): sıralı koyu kapaklar
  for (let k = 0; k < 6; k++) P.rect(141 + k * 3.4, 43.4, 2.4, 2.4, ART.black, 0.85);
  P.rect(140, 45.6, 22, 1.2, ART.steelDk.side);
  // ön top kulesi + uzun namlu
  P.shadowBox(160, 48, 15, 8, 9, 0.45, 0.26);
  P.box(160, 48, 15, 8, 9, ART.steel);
  P.circle(166.5, 39.2, 2.2, ART.steelDk.front, 1);
  P.bar(172, 41.6, 24, 3, 2.4, ART.steelDk.front);
  P.rect(194, 40.6, 3, 1.8, ART.black, 0.9);
  // yakın savunma (CIWS) kubbesi
  P.circle(76, 44.5, 2.8, 0xdedcd0, 1);
  P.rect(75, 41, 1.6, 3, ART.steelDk.front);
  // ön direk (tabanca ışığı)
  P.lamp(181, 38.5, ART.window, 0.9);
  foamLine(P, 14, 192);
  if (st.kind === 'glow') P.outline(hull, 1.4, st.accent, 0.9);
}

// ---------------------------------------------------------------------
// ÇIKARMA GEMİSİ (LST): geniş düz gövde, açık araç güvertesi, pruva rampası
// ---------------------------------------------------------------------
function drawLanding(P, st) {
  const hullC = baseHull(st, 0x646c3d);
  const H = hullPal(hullC);
  seat(P, 18, 182, false);
  // pruvada köpük (rampa suya yakın)
  P.ellipse(186, WATERLINE + 1.5, 15, 6, 0xffffff, 0.42);
  P.ellipse(180, WATERLINE + 2.4, 14, 4, 0xffffff, 0.3);
  P.poly([20, 62, 178, 62, 176, 71, 28, 71, 20, 67], ART.rust.side);
  // gövde: dik pruva, kutu gibi
  const hull = [20, 40, 176, 40, 182, 44, 180, 62, 20, 62];
  P.poly(hull, H.front);
  P.poly([20, 40, 176, 40, 182, 44, 180, 46, 20, 44], H.top);
  P.poly([20, 58, 180, 58, 180, 62, 20, 62], H.side, 0.5);
  skinDecor(P, st.kind, hullC, st.accent, 20, 180, 46, 58);
  P.rect(22, 54, 154, 1.5, ART.white, 0.8);          // su hattı beyaz bandı
  P.rect(22, 50.4, 154, 1.4, st.accent, 0.95);       // sahip rengi şerit
  // açık araç güvertesi (çukur): iç duvar + zemin
  P.poly([64, 40, 172, 40, 172, 34.5, 64, 34.5], H.side);
  P.poly([64, 40, 172, 40, 176.5, 37.5, 68.5, 37.5], ART.steelDk.top);
  P.rect(64, 34.5, 108, 1.2, 0xffffff, 0.12);
  // yük: iki kamyon (zeytin) + tank + sandık yığını + asker silüetleri
  const truck = (x) => {
    P.box(x, 40, 17, 7, 6, ART.olive);
    P.box(x + 17, 40, 7, 5, 6, ART.khaki);
    P.circle(x + 4, 40.4, 1.7, ART.black, 1);
    P.circle(x + 18, 40.4, 1.7, ART.black, 1);
    P.rect(x + 1, 36.6, 15, 1.1, st.accent, 0.9);
  };
  truck(70);
  truck(98);
  P.box(128, 40, 18, 5, 8, ART.oliveDk);
  P.box(131, 35, 11, 3.6, 6, ART.olive);
  P.bar(141, 33.6, 13, 6, 1.7, ART.steelDk.front);
  P.box(152, 40, 9, 6, 5, ART.rust);
  P.box(162, 40, 8, 4, 5, ART.khaki);
  for (let i = 0; i < 7; i++) {
    const x = 48 + i * 2.9;
    P.circle(x, 35.4, 1.1, ART.khaki.front, 1);
    P.rect(x - 0.9, 36.6, 1.8, 3.4, ART.olive.front, 1);
  }
  // pruva rampası (yukarı kalkık kapı): eğik levha + menteşe çizgileri
  P.poly([172, 41, 184, 22, 190, 25, 182, 46], ART.oliveDk.front);
  P.poly([172, 41, 184, 22, 186, 23, 175, 42], ART.oliveDk.top);
  P.line(176, 36, 187, 27, 0.7, 0x000000, 0.3);
  P.line(178, 41, 188.5, 31, 0.7, 0x000000, 0.3);
  P.line(170, 40, 176, 35, 1.2, ART.steelDk.front);
  // kıç köprüsü: yüksek blok + pencere + direk + bayrak
  P.shadowBox(22, 40, 34, 16, 14, 0.5, 0.3);
  P.box(22, 40, 34, 16, 14, ART.khaki);
  P.windows(25, 29, 28, 6, 6, 1, 12, 0.7);
  P.box(28, 24, 22, 9, 10, ART.khaki);
  P.rect(29.5, 17.8, 19, 3.6, 0x1b2a33);
  P.rect(29.5, 17.8, 19, 1, 0xffffff, 0.14);
  P.cyl(52, 24, 7, 10, ART.steelDk);
  P.rect(52, 16.5, 7, 2.4, st.accent, 1);
  P.ellipse(55.5, 14, 7, 2.4, 0x000000, 0.55);
  P.line(38, 15.5, 38, 4, 1, ART.steelDk.front);
  P.line(34.5, 8, 41.5, 8, 0.9, ART.steel.top);
  P.lamp(38, 3.4, ART.warn, 1);
  pennant(P, 38, 5.6, st.accent, 11);
  foamLine(P, 20, 180);
  if (st.kind === 'glow') P.outline(hull, 1.4, st.accent, 0.9);
}

const SHIP_DRAWERS = Object.freeze({ TRADE: drawTrade, WARSHIP: drawWarship, LANDING: drawLanding });

/**
 * Gemi çizimini verilen Graphics'e (0,0)-(2*texH, texH) alanına çizer. Saf çizim: sahne gerekmez.
 * @param {object} style { kind?: skin türü, hull?: gövde rengi (yoksa mat gri), accent: vurgu / sahip rengi, seed?: konteyner dizilimi }
 * @returns {boolean} bilinen sınıf ise true
 */
export function drawShipArt(g, cls, texH = SHIP_TEX_H, style = {}) {
  const fn = SHIP_DRAWERS[cls];
  if (!fn) return false;
  fn(new Pen(g, texH), {
    kind: SHIP_KINDS.includes(style.kind) ? style.kind : 'plain',
    hull: Number.isFinite(style.hull) ? style.hull : null,
    accent: Number.isFinite(style.accent) ? style.accent : 0xc9a24a,
    seed: Number.isFinite(style.seed) ? style.seed | 0 : 0,
  });
  return true;
}

/**
 * Geminin dokusunu bir kez üretir (varsa yeniden üretmez) ve anahtarını döndürür; üretilemezse null.
 * Gemi Image olarak gösterilir: hareket sırasında yeniden ÇİZİM yapılmaz, yalnızca konum / ölçek / yön değişir.
 */
export function ensureShipArt(scene, cls, style = {}) {
  if (!SHIP_DRAWERS[cls] || !scene || !scene.textures || !scene.add) return null;
  const key = shipArtKey(cls, style);
  if (scene.textures.exists(key)) return key;
  const g = scene.add.graphics();
  g.setVisible(false);
  try {
    drawShipArt(g, cls, SHIP_TEX_H, style);
    g.generateTexture(key, SHIP_TEX_W, SHIP_TEX_H);
  } finally {
    g.destroy();
  }
  return key;
}

/**
 * Gemi Image'ının ekran ölçeği: zoom'dan bağımsız sabit piksel boyu (uzak görünümde de okunur) + yön aynası.
 * @param {number} texW  dokunun piksel genişliği
 * @param {string} cls   gemi sınıfı
 * @param {number} zoom  kamera zoom'u
 * @param {number} dir   +1 sağa / -1 sola
 * @param {number} k     sınıf boyuna ek çarpan (1 = varsayılan)
 * @returns {{sx:number, sy:number}}
 */
export function shipScale(texW, cls, zoom, dir = 1, k = 1) {
  const c = SHIP_CLASSES[cls] || SHIP_CLASSES.TRADE;
  const z = Math.max(zoom, 0.6);
  const s = (c.w * k) / texW / z;
  return { sx: (dir < 0 ? -1 : 1) * s, sy: s };
}
