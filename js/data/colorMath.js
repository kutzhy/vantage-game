// =====================================================================
// VANTAGE: World PvP - js/data/colorMath.js
// Renk matematiği (saf veri; Phaser / DOM yok, sunucu da içe aktarabilir).
//   luminance / contrastRatio : WCAG kontrast ölçümü (arayüz + testler)
//   matte                     : "sade" (Yaygın / Nadir) kozmetik renklerini mat yapar (Revizyon 20)
// =====================================================================

const chan = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

/** WCAG göreli parlaklık (0..1). */
export function luminance(n) {
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}

/** İki renk arasındaki WCAG kontrast oranı (1..21). */
export function contrastRatio(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Mat kozmetik rengi: doygunluğu düşürüp bir miktar koyulaştırır ("sade" ürünler parlak durmasın).
 * amount 0 = değişmez, 1 = gri. dark 0..1 = siyaha doğru karışım.
 */
export function matte(n, amount = 0.55, dark = 0.12) {
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const gray = 0.299 * r + 0.587 * g + 0.114 * b;
  const m = (v) => Math.max(0, Math.min(255, Math.round((v + (gray - v) * amount) * (1 - dark))));
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

// ---------------------------------------------------------------------
// CIELAB renk uzaklığı (Revizyon 32): oyuncu renklerinin birbirinden / zeminden ayrışmasını ölçer.
// ---------------------------------------------------------------------

/** '#rrggbb' (ya da 0xrrggbb sayısı) -> 0xrrggbb sayısı. Geçersizse -1. */
export function hexToInt(c) {
  if (typeof c === 'number') return c & 0xffffff;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  return m ? parseInt(m[1], 16) : -1;
}

/** 0xrrggbb -> CIELAB [L, a, b] (D65). */
export function rgbToLab(n) {
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const b = lin(n & 255);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** İki renk (0xrrggbb ya da '#rrggbb') arasındaki CIE76 uzaklığı (ΔE). 2,3 ≈ fark ancak seçilir; >= 10 yan yana net ayrılır. */
export function deltaE(a, b) {
  const p = rgbToLab(hexToInt(a));
  const q = rgbToLab(hexToInt(b));
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Renk 0..255 kanallarında, karışımın ortaya çıkardığı rengi verir: harita karosunda oyuncu rengi zeminle %80 karışır. */
export function mixOver(color, base, k = 0.8) {
  const c = hexToInt(color);
  const d = hexToInt(base);
  const ch = (shift) => Math.round(((c >> shift) & 255) * k + ((d >> shift) & 255) * (1 - k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** HSL doygunluğu (0..1) ve açıklığı (0..1) — "neon yok" denetimi için. */
export function hslOf(color) {
  const n = hexToInt(color);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, l };
}
