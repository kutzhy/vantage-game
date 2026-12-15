// =====================================================================
// VANTAGE: World PvP - js/data/colorblind.js
// RENK KÖRLÜĞÜ MODU (Revizyon 35): oyuncu / bölge renklerini, renk körlüğü türüne göre ayrışabilir hâle getirir
// ("daltonizasyon": Fidaner ve ark.). Yöntem: rengin o göz tipinde KAYBOLAN kısmı hesaplanır ve görülebilen
// kanallara aktarılır. Saf matematik; Phaser yok.
//
//   adaptRgb([r,g,b], mode)  : mode 'off' | 'protan' (kırmızı zayıf) | 'deutan' (yeşil zayıf) | 'tritan' (mavi zayıf)
//   adaptHex('#rrggbb', mode): aynısı, CSS rengi için
//   simulateRgb(rgb, mode)   : o göz tipinin GÖRDÜĞÜ renk (test ve doğrulama için)
//   separation(a, b)         : iki rengin algısal olarak ayrışması (basit Öklid uzaklığı, 0-441)
// =====================================================================
const RGB2LMS = [
  [17.8824, 43.5161, 4.1194],
  [3.4557, 27.1554, 3.8671],
  [0.02996, 0.18431, 1.467],
];
const LMS2RGB = [
  [0.0809444479, -0.130504409, 0.116721066],
  [-0.0102485335, 0.0540193266, -0.113614708],
  [-0.000365296938, -0.00412161469, 0.693511405],
];
const SIM = {
  protan: [[0, 2.02344, -2.52581], [0, 1, 0], [0, 0, 1]],
  deutan: [[1, 0, 0], [0.494207, 0, 1.24827], [0, 0, 1]],
  tritan: [[1, 0, 0], [0, 1, 0], [-0.395913, 0.801109, 0]],
};
// Hata, görülebilen kanallara aktarılır (protan / deutan: kırmızı-yeşil farkı mavi ve parlaklığa; tritan: mavi-sarı farkı kırmızıya)
// Oyunun gerçek (mat, düşük doygunluklu) oyuncu paletinde klasik katsayılar (1x) neredeyse hiç fark yaratmaz; çünkü bu renklerde
// kaybolan bileşen küçüktür. Bu yüzden hata bir KAZANÇ ile büyütülür. Kazanç ve katsayılar, ilk 24 oyuncu renginde benzetilmiş
// görüntüde birbirine "yakın" (< 40 uzaklık) çift sayısını en aza indirecek şekilde taranarak seçildi (bkz. test t65):
//   protan 54 -> 13, deutan 53 -> 16, tritan 35 -> 17 yakın çift. Renkler belirgin biçimde kayar; mod isteğe bağlıdır.
const SHIFT = {
  protan: [[0, 0, 0], [0, 1, 0], [0.7, 0, 1]],
  deutan: [[0, 0, 0], [0, 1, 0], [1.5, 0, 1]],
  tritan: [[1, 1.5, 0], [0, 0, 0], [0, 0.7, 1]],
};
const GAIN = { protan: 4, deutan: 3, tritan: 4 };

const mul = (m, v) => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

export const COLORBLIND_MODES = Object.freeze(['off', 'protan', 'deutan', 'tritan']);

export function simulateRgb(rgb, mode) {
  if (!SIM[mode]) return [rgb[0], rgb[1], rgb[2]];
  const lms = mul(RGB2LMS, rgb);
  const out = mul(LMS2RGB, mul(SIM[mode], lms));
  return [clamp(out[0]), clamp(out[1]), clamp(out[2])];
}

export function adaptRgb(rgb, mode) {
  if (!SIM[mode]) return [rgb[0], rgb[1], rgb[2]];
  const sim = simulateRgb(rgb, mode);
  const err = [rgb[0] - sim[0], rgb[1] - sim[1], rgb[2] - sim[2]];
  const add = mul(SHIFT[mode], err);
  const k = GAIN[mode];
  return [clamp(rgb[0] + k * add[0]), clamp(rgb[1] + k * add[1]), clamp(rgb[2] + k * add[2])];
}

export function adaptHex(hex, mode) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m || !SIM[mode]) return hex;
  const n = parseInt(m[1], 16);
  const [r, g, b] = adaptRgb([(n >> 16) & 255, (n >> 8) & 255, n & 255], mode);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** 0xRRGGBB tamsayı renk için adaptRgb (Phaser çizgi/dolgu renkleri). Mod kapalıysa aynen döner. */
export function adaptInt(n, mode) {
  if (!SIM[mode]) return n;
  const [r, g, b] = adaptRgb([(n >> 16) & 255, (n >> 8) & 255, n & 255], mode);
  return (r << 16) | (g << 8) | b;
}

export function separation(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
