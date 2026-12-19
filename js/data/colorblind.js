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
import { deltaE } from './colorMath.js';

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

// ---------------------------------------------------------------------
// Revizyon D 6-B: ERİŞİLEBİLİRLİK DESENİ. Renk körlüğü modundayken, haritada YAN YANA olan ve (o göz tipinin gördüğü renkte)
// ayrışmayan iki oyuncudan birine ücretsiz bir toprak deseni verilir. Yalnızca görüntüleyenin ekranında çizilir; sunucu desen atamaz,
// kuşanılmış kozmetik desene dokunulmaz. Atama KALICIDIR (maç boyunca değişmez: titreme yok).
// ---------------------------------------------------------------------
export const A11Y_PATTERNS = Object.freeze(['stripes', 'dots', 'grid', 'hex', 'chevron', 'plaid', 'zigzag', 'crosses']);
/** Bu ΔE'nin (CIE76) altındaki, yan yana iki bölge "ayrışmıyor" sayılır. */
export const A11Y_MIN_DELTA_E = 14;
const A11Y_BASE = [136, 156, 110];     // ova zemini (MapRenderer.DEFAULT_TERRAIN_TABLE)
const A11Y_MIX = 0.76;                 // MapRenderer.OWN_MIX

const perceivedInt = (rgb, mode) => {
  const mixed = [0, 1, 2].map((i) => Math.round(A11Y_BASE[i] + (rgb[i] - A11Y_BASE[i]) * A11Y_MIX));
  const p = simulateRgb(mixed, mode);
  return (p[0] << 16) | (p[1] << 8) | p[2];
};

/** Sahip dizisinde yan yana (sağ / alt komşu) farklı OYUNCU sahipleri: Map<owner, Set<owner>>. Kara olmayan / sahipsiz karolar atlanır. */
export function ownerAdjacency(owner, width, height, isPlayer) {
  const adj = new Map();
  const add = (a, b) => {
    if (a === b || !isPlayer(a) || !isPlayer(b)) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b); adj.get(b).add(a);
  };
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const o = owner[row + x];
      if (!o) continue;
      if (x + 1 < width) { const r = owner[row + x + 1]; if (r && r !== o) add(o, r); }
      if (y + 1 < height) { const d = owner[row + width + x]; if (d && d !== o) add(o, d); }
    }
  }
  return adj;
}

/**
 * @param {Map<number,Set<number>>} adj      ownerAdjacency sonucu
 * @param {(o:number)=>number[]} rgbOf        sahibin (uyarlanmış) RGB'si
 * @param {string} mode                       'protan' | 'deutan' | 'tritan' ('off' ise boş plan)
 * @param {(o:number)=>boolean} hasPattern    sahip kozmetik desen kuşanmış mı
 * @param {Map<number,string>} current        önceki atamalar (korunur)
 * @returns {Map<number,string>} sahip -> desen türü (önceki atamalar + yeniler)
 */
export function a11yPatternPlan(adj, rgbOf, mode, hasPattern, current) {
  const plan = new Map(current || []);
  if (!SIM[mode] || !adj) return plan;
  const owners = [...adj.keys()].sort((a, b) => a - b);
  const kindOf = (o) => plan.get(o) || null;
  for (const a of owners) {
    for (const b of [...adj.get(a)].sort((x, y) => x - y)) {
      if (b < a) continue;
      if (hasPattern(a) || hasPattern(b) || plan.has(a) || plan.has(b)) continue; // zaten ayrışıyor: biri desenli
      if (deltaE(perceivedInt(rgbOf(a), mode), perceivedInt(rgbOf(b), mode)) >= A11Y_MIN_DELTA_E) continue;
      const target = b; // sabit kural: büyük kimlik desen alır
      const used = new Set();
      for (const n of adj.get(target)) { const k = kindOf(n); if (k) used.add(k); }
      const kind = A11Y_PATTERNS.find((k) => !used.has(k)) || A11Y_PATTERNS[target % A11Y_PATTERNS.length];
      plan.set(target, kind);
    }
  }
  return plan;
}
