// =====================================================================
// VANTAGE: World PvP - js/ui/CosmeticArt.js
// Kozmetiklerin çizimi (haritada isim etiketi + mağaza önizlemesi aynı kodu kullanır).
//   drawNameFrame()     : isim çerçevesi (10 tasarım, animasyonlu)
//   drawEmblemBadge()   : amblem / rütbe rozetinin mat plakası (simge: js/ui/EmblemIcons.js mat vektör, ayrı Image)
//   drawBorderPreview() : sınır stili küçük harita parçası
//   drawTrailPreview()  : saldırı izi okunun önizlemesi
//   patternFactor()     : toprak deseni (harita + önizleme aynı fonksiyon)
//   drawPatternPreview(): toprak deseni küçük parseli
//   drawCardBackdrop()  : oyuncu kartı / lobi / profil zemini (8 tasarım)
//   drawBlastPreview()  : bomba efekti (patlama + parçacıklar)
//   drawBldgPreview()   : bina teması plakası
//   drawPaletteChips()  : zafer / elenme paleti
//   drawMapThemePreview(): harita teması mini haritası
//   drawShipPreview()   : gemi skini (yan görünüm gövde; ticaret / savaş gemisi aynı boyayı taşır)
// Yalnızca Phaser Graphics API'sinin temel çağrılarını kullanır.
// =====================================================================
import { THEME } from './Theme.js';

/** h: 0..1 -> 0xRRGGBB (parlak, doygun). */
export function hueColor(h) {
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (f(5) << 16) | (f(3) << 8) | f(1);
}

// Deterministik sahte rastgele (yıldırım şekli kareden kareye tutarlı kalsın)
function prng(seed) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/**
 * (x, y, w, h) kutusunu saran isim çerçevesi. Çağıran önce g.clear() yapar.
 * @param {string} kind  steel|neon|gold|ice|toxic|royal|blood|storm|laurel|plasma
 * @param {number} t     ms (animasyon)
 */
export function drawNameFrame(g, x, y, w, h, kind, c1, c2, t = 0) {
  const pulse = 0.6 + 0.4 * Math.sin(t * 0.005);
  const box = (lw, color, a, grow = 0) => {
    g.lineStyle(lw, color, a);
    g.strokeRect(x - grow, y - grow, w + grow * 2, h + grow * 2);
  };

  switch (kind) {
    case 'steel': {
      box(3, c2, 1);
      box(1.5, c1, 1, -1.5);
      g.fillStyle(c1, 1);
      for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) g.fillCircle(px, py, 2.6);
      break;
    }
    case 'neon': {
      box(7, c1, 0.1 * pulse + 0.05, 2);
      box(4, c1, 0.22 * pulse + 0.1, 1);
      box(1.6, c1, 1);
      box(0.8, 0xffffff, 0.8, -1);
      break;
    }
    case 'gold': {
      box(3, c1, 1);
      box(1, c2, 1, -2.5);
      g.fillStyle(c1, 1);
      const d = 4.5;
      for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
        g.fillTriangle(px, py - d, px + d, py, px, py + d);
        g.fillTriangle(px, py - d, px - d, py, px, py + d);
      }
      // parıltı: üst kenarda gezen ışık
      const sx = x + ((t * 0.06) % (w + 20)) - 10;
      g.fillStyle(0xffffff, 0.85);
      g.fillRect(Math.max(x, Math.min(x + w - 6, sx)), y - 1, 6, 2);
      break;
    }
    case 'ice': {
      box(2, c1, 1);
      box(5, c2, 0.15, 1.5);
      g.fillStyle(c1, 0.95);
      const n = Math.max(3, Math.round(w / 12));
      for (let i = 0; i < n; i++) {
        const cx = x + ((i + 0.5) * w) / n;
        const len = 4 + ((i * 7) % 5) * 2.2;
        g.fillTriangle(cx - 3, y + h, cx + 3, y + h, cx, y + h + len);
      }
      const sp = 0.5 + 0.5 * Math.sin(t * 0.008);
      g.fillStyle(0xffffff, 0.4 + 0.6 * sp);
      g.fillCircle(x + w * 0.2, y - 1, 1.8);
      g.fillCircle(x + w * 0.8, y + h + 1, 1.8 * (1.4 - sp));
      break;
    }
    case 'toxic': {
      box(5, c1, 0.12 * pulse + 0.06, 1.5);
      box(2, c1, 1);
      g.fillStyle(c1, 0.95);
      const n = Math.max(3, Math.round(w / 16));
      for (let i = 0; i < n; i++) {
        const cx = x + ((i + 0.5) * w) / n;
        const ph = ((t * 0.0011 + i * 0.37) % 1);
        const dy = h + 2 + ph * 10;
        g.fillCircle(cx, y + Math.min(dy, h + 12), 1.8 * (1 - ph * 0.6));
        g.fillRect(cx - 1, y + h, 2, 2 + ph * 4);
      }
      break;
    }
    case 'royal': {
      box(3, c1, 1);
      box(1.2, c2, 1, -2.5);
      g.fillStyle(c2, 1);
      const cx = x + w / 2;
      const base = y - 1;
      const pts = [-14, -7, 0, 7, 14];
      pts.forEach((o, i) => {
        const hh = i % 2 === 0 ? 10 : 6;
        g.fillTriangle(cx + o - 3.5, base, cx + o + 3.5, base, cx + o, base - hh);
      });
      g.fillStyle(c1, 1);
      g.fillCircle(cx, base - 11, 2);
      break;
    }
    case 'blood': {
      box(6, c1, 0.12 * pulse + 0.05, 1.5);
      box(2, c1, 1);
      g.fillStyle(c1, 1);
      const n = Math.max(3, Math.round(w / 14));
      for (let i = 0; i < n; i++) {
        const cx = x + ((i + 0.5) * w) / n;
        g.fillTriangle(cx - 3, y, cx + 3, y, cx, y - 5 - ((i * 3) % 4));
        g.fillTriangle(cx - 3, y + h, cx + 3, y + h, cx, y + h + 4 + ((i * 5) % 4));
      }
      g.fillStyle(c2, 0.9);
      g.fillCircle(x, y + h, 3);
      g.fillCircle(x + w, y, 3);
      break;
    }
    case 'storm': {
      box(2, c1, 1);
      box(5, c1, 0.1 + 0.1 * pulse, 1.5);
      const rnd = prng(Math.floor(t / 110) + 3);
      g.lineStyle(1.6, c2, 0.95);
      for (let b = 0; b < 2; b++) {
        let px = x + rnd() * w;
        let py = y - 7;
        for (let k = 0; k < 4; k++) {
          const nx = px + (rnd() - 0.5) * 12;
          const ny = py + 4.5;
          g.lineBetween(px, py, nx, ny);
          px = nx;
          py = ny;
        }
      }
      break;
    }
    case 'laurel': {
      box(1.5, c2, 0.9);
      g.fillStyle(c1, 1);
      const n = Math.max(2, Math.round(h / 7));
      for (let i = 0; i < n; i++) {
        const yy = y + h - ((i + 0.5) * h) / n;
        const lh = 5;
        // sol dal
        g.fillTriangle(x - 1, yy, x - 8, yy - lh * 0.5 - 1, x - 5, yy + lh * 0.4);
        // sağ dal
        g.fillTriangle(x + w + 1, yy, x + w + 8, yy - lh * 0.5 - 1, x + w + 5, yy + lh * 0.4);
      }
      g.fillStyle(c2, 1);
      g.fillCircle(x + w / 2, y + h + 2, 2.2);
      break;
    }
    case 'plasma': {
      const hue = (t * 0.0004) % 1;
      const col = hueColor(hue);
      const col2 = hueColor((hue + 0.5) % 1);
      box(7, col, 0.14, 2);
      box(3, col, 0.95);
      box(1, 0xffffff, 0.9, -1);
      // çevrede dönen iki parçacık
      const per = 2 * (w + h);
      for (let k = 0; k < 2; k++) {
        let d = ((t * 0.09 + (k * per) / 2) % per);
        let px;
        let py;
        if (d < w) { px = x + d; py = y; }
        else if ((d -= w) < h) { px = x + w; py = y + d; }
        else if ((d -= h) < w) { px = x + w - d; py = y + h; }
        else { d -= w; px = x; py = y + h - d; }
        g.fillStyle(k ? col2 : 0xffffff, 1);
        g.fillCircle(px, py, 2.4);
      }
      break;
    }
    default:
      box(2, c1, 1);
  }
}

/**
 * Amblem / rütbe rozeti zemini: mat koyu daire + renkli halka. (x, y) merkez.
 * glow = true YALNIZCA prestij (Destansı / Efsanevi) amblemler içindir: dışa yumuşak neon halesi.
 */
export function drawEmblemBadge(g, x, y, r, color, glow = false) {
  if (glow) {
    g.fillStyle(color, 0.16);
    g.fillCircle(x, y, r + 3);
  }
  g.fillStyle(THEME.shadow, 1);
  g.fillCircle(x, y, r);
  g.lineStyle(2, color, 1);
  g.strokeCircle(x, y, r);
}

/** Sınır stili önizlemesi: koyu kara parçası + renkli sınır çizgisi + parıltı. */
export function drawBorderPreview(g, x, y, w, h, color) {
  g.fillStyle(THEME.water, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(THEME.plain, 1);
  g.fillRect(x + 4, y + 4, w * 0.58, h - 8);
  g.lineStyle(5, color, 0.22);
  g.strokeRect(x + 2, y + 2, w * 0.58 + 4, h - 4);
  g.lineStyle(2, color, 1);
  g.strokeRect(x + 4, y + 4, w * 0.58, h - 8);
  g.fillStyle(color, 1);
  g.fillRect(x + 4 + w * 0.58 - 2, y + 4, 2, h - 8);
}

/** Saldırı izi önizlemesi: soldan sağa enerji oku. */
export function drawTrailPreview(g, x, y, w, h, color, color2) {
  const cy = y + h / 2;
  g.fillStyle(THEME.card, 1);
  g.fillRect(x, y, w, h);
  g.lineStyle(9, color, 0.14);
  g.lineBetween(x + 6, cy, x + w - 14, cy);
  g.lineStyle(4, color, 0.55);
  g.lineBetween(x + 6, cy, x + w - 14, cy);
  g.lineStyle(1.6, color2 ?? 0xffffff, 1);
  g.lineBetween(x + 6, cy, x + w - 14, cy);
  g.fillStyle(color2 ?? 0xffffff, 1);
  for (let i = 0; i < 4; i++) g.fillCircle(x + 14 + i * ((w - 40) / 3), cy, 2);
  g.fillStyle(color, 1);
  g.fillTriangle(x + w - 4, cy, x + w - 16, cy - 7, x + w - 16, cy + 7);
}

// ---------------------------------------------------------------------
// TOPRAK DESENİ
// ---------------------------------------------------------------------
const hash2 = (a, b) => {
  let v = Math.imul((a * 73856093) ^ (b * 19349663), 0x2545f491);
  v ^= v >>> 15;
  return (v >>> 0) / 4294967296;
};

/**
 * Desen çarpanı: -1..1 (0 = değişiklik yok). Harita en çok %14 aydınlatır/koyulaştırır.
 * Kamuflaj / yıldız tozu gibi desenler kareye göre deterministiktir.
 */
/** Tüm toprak deseni türleri (sıra = ağdaki indeks; GameScene desen dokusu bu sıraya göre kodlar). Yeni tür SONA eklenir. */
export const PATTERN_KINDS = Object.freeze([
  'stripes', 'dots', 'grid', 'hex', 'camo', 'waves', 'circuit', 'diamond', 'stardust', 'flame',
  'chevron', 'plaid', 'scales', 'rings', 'bricks', 'zigzag', 'crosses', 'dunes', 'rain', 'mesh', 'stars', 'embers', 'frost', 'void',
]);

export function patternFactor(kind, x, y) {
  switch (kind) {
    case 'stripes': return ((x + y) & 3) < 2 ? 0.7 : -0.5;
    case 'dots': return (x % 3 === 1 && y % 3 === 1) ? 1 : 0;
    case 'grid': return (x % 4 === 0 || y % 4 === 0) ? -0.8 : 0;
    case 'hex': return ((x + ((y & 1) ? 2 : 0)) % 4 === 0) ? 0.9 : ((y & 1) ? -0.25 : 0);
    case 'camo': { const v = hash2(x >> 1, y >> 1); return v < 0.33 ? -0.9 : v < 0.66 ? 0 : 0.7; }
    case 'waves': return Math.sin((y + Math.sin(x * 0.7) * 1.2) * 1.5) > 0.35 ? 0.8 : -0.2;
    case 'circuit': return (x % 4 === 0 && y % 4 === 0) ? 1 : ((x % 4 === 0 || y % 4 === 0) ? -0.6 : 0);
    case 'diamond': return (Math.abs((x % 4) - 2) + Math.abs((y % 4) - 2)) === 2 ? 0.8 : 0;
    case 'stardust': return hash2(x, y) > 0.93 ? 1 : (hash2(x + 7, y + 3) < 0.25 ? -0.3 : 0);
    case 'flame': { const f = ((((x * 3 + ((hash2(x, 0) * 6) | 0) - y) % 6) + 6) % 6); return f < 2 ? 1 : f < 4 ? 0.2 : -0.5; }
    // --- Revizyon 35: yeni desenler (katalog genişlemesi) ---
    case 'chevron': return ((x + Math.abs((y % 6) - 3)) % 6) < 2 ? 0.7 : -0.3;
    case 'plaid': return ((x % 6) < 2) !== ((y % 6) < 2) ? 0.6 : ((x % 6) < 2 ? -0.7 : 0);
    case 'scales': return (((y & 1) ? x + 2 : x) % 4 === 0 || (y % 4) === 0) ? -0.6 : 0.25;
    case 'rings': { const d = Math.hypot((x % 6) - 3, (y % 6) - 3); return d > 1.8 && d < 2.8 ? 0.8 : 0; }
    case 'bricks': return (y % 3 === 0) ? -0.8 : (((x + (((y / 3) | 0) & 1 ? 3 : 0)) % 6) === 0 ? -0.8 : 0);
    case 'zigzag': return (((x + ((y % 6) < 3 ? (y % 6) : 6 - (y % 6))) % 4) < 2) ? 0.6 : -0.4;
    case 'crosses': return ((x % 5 === 2 && Math.abs((y % 5) - 2) <= 1) || (y % 5 === 2 && Math.abs((x % 5) - 2) <= 1)) ? 0.9 : 0;
    case 'dunes': return Math.sin((x + Math.sin(y * 0.4) * 2) * 0.9) > 0.5 ? 0.6 : -0.15;
    case 'rain': return ((x + y * 2) % 7 === 0) ? 0.9 : 0;
    case 'mesh': return (((x + y) % 4 === 0) || (((x - y) % 4 + 4) % 4 === 0)) ? -0.7 : 0.1;
    case 'stars': return ((x & 3) === 1 && (y & 3) === 1) ? 1 : (hash2(x, y) < 0.12 ? -0.3 : 0);
    case 'embers': return hash2(x, y) > 0.9 ? 1 : (((x * 5 + y * 3) % 9) < 2 ? 0.35 : -0.15);
    case 'frost': return ((x * 3 + y * 5) % 11 === 0) ? 1 : (((x + y) % 5 === 0) ? 0.4 : 0);
    case 'void': return ((x * x + y * y) % 7 < 2) ? -0.9 : (hash2(x, y) > 0.95 ? 1 : 0);
    default: return 0;
  }
}

const mixRgb = (c, to, a) => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const tr = (to >> 16) & 255, tg = (to >> 8) & 255, tb = to & 255;
  return (Math.round(r + (tr - r) * a) << 16) | (Math.round(g + (tg - g) * a) << 8) | Math.round(b + (tb - b) * a);
};

/** Küçük toprak parseli önizlemesi: kendi renginde, desen ÖNİZLEMEDE biraz belirgin (x2). */
export function drawPatternPreview(g, x, y, w, h, kind, base = THEME.ice) {
  const cell = 5;
  g.fillStyle(THEME.panel, 1);
  g.fillRect(x, y, w, h);
  const cols = Math.floor((w - 8) / cell);
  const rows = Math.floor((h - 8) / cell);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const f = patternFactor(kind, i, j);
      const c = f > 0 ? mixRgb(base, 0xffffff, 0.28 * f) : f < 0 ? mixRgb(base, 0x000000, 0.28 * -f) : base;
      g.fillStyle(c, 1);
      g.fillRect(x + 4 + i * cell, y + 4 + j * cell, cell, cell);
    }
  }
}

// ---------------------------------------------------------------------
// KART ZEMİNİ (düşman kartı / lobi satırı / profil)
// ---------------------------------------------------------------------
/**
 * (x, y, w, h) kutusuna zemin çizer. Metin okunsun diye süsler düşük opaklıktadır.
 * @param {string} kind plate|radar|camo|circuit|flame|aurora|shine|galaxy
 */
export function drawCardBackdrop(g, x, y, w, h, kind, c1, c2) {
  g.fillStyle(c1, 0.94);
  g.fillRect(x, y, w, h);
  switch (kind) {
    case 'radar': {
      g.lineStyle(1, c2, 0.22);
      const r = Math.min(w, h) * 0.5;
      for (let k = 1; k <= 3; k++) g.strokeCircle(x + w * 0.82, y + h * 0.5, (r * k) / 2.2);
      g.lineBetween(x + w * 0.82 - r * 1.4, y + h * 0.5, x + w * 0.82 + r * 1.4, y + h * 0.5);
      g.lineBetween(x + w * 0.82, y, x + w * 0.82, y + h);
      g.fillStyle(c2, 0.5);
      g.fillCircle(x + w * 0.72, y + h * 0.36, 2);
      break;
    }
    case 'camo': {
      const rnd = prng(w + h);
      for (let i = 0; i < 16; i++) {
        g.fillStyle(i % 2 ? c2 : 0x000000, 0.16);
        g.fillRect(x + rnd() * w * 0.9, y + rnd() * h * 0.85, 10 + rnd() * 26, 6 + rnd() * 12);
      }
      break;
    }
    case 'circuit': {
      g.lineStyle(1, c2, 0.28);
      for (let i = 0; i < 5; i++) {
        const yy = y + 8 + i * (h / 5);
        g.lineBetween(x + w * 0.35, yy, x + w * 0.55 + i * 6, yy);
        g.lineBetween(x + w * 0.55 + i * 6, yy, x + w * 0.62 + i * 6, yy + 7);
        g.lineBetween(x + w * 0.62 + i * 6, yy + 7, x + w - 8, yy + 7);
        g.fillStyle(c2, 0.5);
        g.fillCircle(x + w - 8, yy + 7, 1.8);
      }
      break;
    }
    case 'flame': {
      for (let i = 0; i < 9; i++) {
        const fx = x + (i + 0.5) * (w / 9);
        const fh = h * (0.28 + 0.2 * ((i * 7) % 5) / 5);
        g.fillStyle(c2, 0.28);
        g.fillTriangle(fx - w / 22, y + h, fx + w / 22, y + h, fx, y + h - fh);
        g.fillStyle(0xffd37a, 0.2);
        g.fillTriangle(fx - w / 44, y + h, fx + w / 44, y + h, fx, y + h - fh * 0.6);
      }
      break;
    }
    case 'aurora': {
      for (let k = 0; k < 3; k++) {
        g.fillStyle(k === 1 ? 0xa78bfa : c2, 0.16);
        g.fillRect(x, y + h * (0.1 + k * 0.22), w, h * 0.16);
      }
      g.fillStyle(0xffffff, 0.35);
      const rnd = prng(h * 3 + w);
      for (let i = 0; i < 10; i++) g.fillRect(x + rnd() * w, y + rnd() * h * 0.5, 1, 1);
      break;
    }
    case 'shine': {
      g.fillStyle(c2, 0.14);
      g.fillTriangle(x + w * 0.5, y, x + w * 0.78, y, x + w * 0.5, y + h);
      g.fillTriangle(x + w * 0.78, y, x + w, y, x + w * 0.78, y + h);
      g.lineStyle(1, c2, 0.5);
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      break;
    }
    case 'galaxy': {
      const rnd = prng(w * 7 + h);
      g.fillStyle(c2, 0.18);
      g.fillCircle(x + w * 0.78, y + h * 0.4, h * 0.5);
      g.fillStyle(0xffffff, 0.7);
      for (let i = 0; i < 26; i++) g.fillRect(x + rnd() * w, y + rnd() * h, rnd() < 0.2 ? 2 : 1, 1);
      break;
    }
    case 'plate':
    default: {
      g.fillStyle(c2, 0.14);
      g.fillRect(x, y, w, Math.max(2, h * 0.18));
      g.lineStyle(1, c2, 0.4);
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      for (let i = 0; i < 4; i++) {
        g.fillStyle(c2, 0.5);
        g.fillCircle(x + 5 + (i % 2) * (w - 10), y + 5 + (i >> 1) * (h - 10), 1.4);
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------
// BOMBA EFEKTİ / BİNA TEMASI / PALET / HARİTA TEMASI ÖNİZLEMELERİ
// ---------------------------------------------------------------------
/** Statik patlama kareleri: çekirdek + halka + şekle özgü parçacıklar. */
export function drawBlastPreview(g, x, y, w, h, c1, c2, shape) {
  g.fillStyle(THEME.panel, 1);
  g.fillRect(x, y, w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const R = Math.min(w, h) * 0.3;
  g.fillStyle(THEME.red, 0.16); // standart tehlike diski hep aynı (kozmetik değiştirmez)
  g.fillCircle(cx, cy, R * 1.5);
  g.fillStyle(c2, 1);
  g.fillCircle(cx, cy, R * 0.55);
  g.lineStyle(2, c1, 0.9);
  g.strokeCircle(cx, cy, R);
  const rnd = prng(Math.round(c1 % 997));
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = R * (1.05 + rnd() * 0.75);
    const px = cx + Math.cos(a) * d;
    const py = cy + Math.sin(a) * d;
    const col = i % 2 ? c1 : c2;
    g.fillStyle(col, 0.95);
    switch (shape) {
      case 'pixel': g.fillRect(px - 1.5, py - 1.5, 3, 3); break;
      case 'snow': g.fillCircle(px, py + 2, 1.4); break;
      case 'petal': g.fillTriangle(px - 3, py, px + 3, py - 1.5, px + 1, py + 2); break;
      case 'bolt': g.lineStyle(1.4, col, 1); g.lineBetween(px, py, px + Math.cos(a) * 6, py + Math.sin(a) * 6); break;
      case 'star': g.fillTriangle(px, py - 3.4, px + 3, py + 2.2, px - 3, py + 2.2); break;
      case 'smoke': g.fillStyle(col, 0.35); g.fillCircle(px, py, 3 + rnd() * 3); break;
      case 'ring': g.lineStyle(1, col, 0.7); g.strokeCircle(cx, cy, R * (1.3 + (i % 3) * 0.3)); break;
      default: g.fillCircle(px, py, 1.4 + rnd() * 1.4);
    }
  }
}

/** Bina teması: plaka + parıltı + sabit bir örnek simge (standart; yalnızca plaka değişir). */
export function drawBldgPreview(g, x, y, w, h, plate, glow) {
  g.fillStyle(THEME.panel, 1);
  g.fillRect(x, y, w, h);
  const s = Math.min(w, h) - 14;
  const px = x + (w - s) / 2;
  const py = y + (h - s) / 2;
  g.fillStyle(plate, 1);
  g.fillRect(px, py, s, s);
  g.lineStyle(2, glow, 0.95);
  g.strokeRect(px, py, s, s);
  g.lineStyle(1, THEME.textSoft, 0.3);
  g.strokeRect(px + 3, py + 3, s - 6, s - 6);
  const cx = px + s / 2;
  const cy = py + s / 2;
  const u = s * 0.28;
  g.fillStyle(THEME.gold, 1);
  g.fillRect(cx - u * 1.0, cy - u * 0.2, u * 0.6, u * 1.1);
  g.fillRect(cx - u * 0.3, cy - u * 1.05, u * 0.6, u * 1.95);
  g.fillRect(cx + u * 0.4, cy - u * 0.55, u * 0.6, u * 1.45);
}

/** Zafer / elenme paleti: renk damlaları. */
export function drawPaletteChips(g, x, y, w, h, palette) {
  g.fillStyle(THEME.panel, 1);
  g.fillRect(x, y, w, h);
  const rnd = prng(palette.length * 131 + (palette[0] % 1009));
  for (let i = 0; i < 26; i++) {
    g.fillStyle(palette[i % palette.length], 0.95);
    g.fillRect(x + 4 + rnd() * (w - 12), y + 4 + rnd() * (h - 12), 2 + rnd() * 4, 2 + rnd() * 3);
  }
}

/** Harita teması: mini harita (su + 3 arazi dilimi). */
export function drawMapThemePreview(g, x, y, w, h, colors) {
  g.fillStyle(colors.bg, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(colors.water, 1);
  g.fillRect(x + 3, y + 3, w - 6, h - 6);
  g.fillStyle(colors.plain, 1);
  g.fillRect(x + w * 0.12, y + h * 0.22, w * 0.42, h * 0.5);
  g.fillStyle(colors.highland, 1);
  g.fillRect(x + w * 0.3, y + h * 0.32, w * 0.22, h * 0.28);
  g.fillStyle(colors.strait, 1);
  g.fillRect(x + w * 0.56, y + h * 0.46, w * 0.16, h * 0.1);
  g.fillStyle(colors.plain, 1);
  g.fillRect(x + w * 0.72, y + h * 0.3, w * 0.18, h * 0.4);
  g.fillStyle(THEME.red, 0.9); // örnek oyuncu toprağı
  g.fillRect(x + w * 0.16, y + h * 0.28, w * 0.14, h * 0.18);
}


// ---------------------------------------------------------------------
// GEMİ SKİNİ (Revizyon 35, Aşama D; oyun içi çizimi Aşama E'de aynı renkleri kullanır)
// ---------------------------------------------------------------------
/**
 * Yan görünümlü gemi önizlemesi. hull = gövde rengi, accent = vurgu rengi.
 * kind: plain (düz) · stripe (iki şerit) · camo (kamuflaj lekeleri) · plate (zırh plakaları) · ornate (altın süs + sancak) · glow (ışıltılı kenar)
 */
export function drawShipPreview(g, x, y, w, h, kind, hull, accent) {
  g.fillStyle(THEME.water, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(THEME.card, 0.5);
  g.fillRect(x, y + h * 0.62, w, h * 0.38);
  drawShipHull(g, x, y, w, h, kind, hull, accent);
  // su çizgisi
  g.lineStyle(1, THEME.textSoft, 0.35);
  g.lineBetween(x + 4, y + h * 0.78 + 2, x + w - 4, y + h * 0.78 + 2);
}

/**
 * Yalnızca GÖVDE (arka plan ve su çizgisi yok): oyun içi ticaret / savaş gemisi de aynı boyayı taşır.
 * (x, y, w, h) = gemiyi çevreleyen kutu; çizim bu kutunun içinde kalır (süs / sancak kutunun biraz üstüne çıkabilir).
 */
export function drawShipHull(g, x, y, w, h, kind, hull, accent) {
  const L = w * 0.78;
  const hx = x + (w - L) / 2;
  const top = y + h * 0.5;
  const bot = y + h * 0.78;
  // ışıltı (yalnızca 'glow')
  if (kind === 'glow') {
    g.lineStyle(5, accent, 0.18);
    g.strokeRect(hx - 2, top - 14, L + 4, bot - top + 16);
  }
  // gövde: yamuk (pruva sağda sivri)
  g.fillStyle(hull, 1);
  g.fillPoints([
    { x: hx, y: top }, { x: hx + L, y: top }, { x: hx + L * 0.92, y: bot }, { x: hx + L * 0.1, y: bot },
  ], true);
  g.fillStyle(hull, 1);
  g.fillTriangle(hx + L, top, hx + L * 1.08, top - 2, hx + L * 0.92, bot);
  // üst yapı + baca
  g.fillStyle(accent, 1);
  g.fillRect(hx + L * 0.30, top - (bot - top) * 0.75, L * 0.28, (bot - top) * 0.75);
  g.fillStyle(hull, 1);
  g.fillRect(hx + L * 0.36, top - (bot - top) * 1.15, L * 0.08, (bot - top) * 0.4);
  // türe göre süs
  if (kind === 'stripe') {
    g.fillStyle(accent, 1);
    g.fillRect(hx + L * 0.08, top + (bot - top) * 0.28, L * 0.84, 2);
    g.fillRect(hx + L * 0.12, top + (bot - top) * 0.62, L * 0.76, 2);
  } else if (kind === 'camo') {
    const rnd = prng(Math.round(hull) % 9973);
    for (let i = 0; i < 7; i++) {
      g.fillStyle(i % 2 ? accent : 0x000000, 0.4);
      g.fillRect(hx + L * (0.08 + rnd() * 0.72), top + rnd() * (bot - top - 5), 6 + rnd() * 12, 3 + rnd() * 5);
    }
  } else if (kind === 'plate') {
    g.lineStyle(1, accent, 0.85);
    for (let i = 1; i < 6; i++) g.lineBetween(hx + (L * i) / 6, top, hx + (L * i) / 6 - 2, bot);
    g.fillStyle(accent, 0.9);
    for (let i = 0; i < 5; i++) g.fillCircle(hx + L * (0.14 + i * 0.16), top + 3, 1.2);
  } else if (kind === 'ornate') {
    g.lineStyle(2, accent, 1);
    g.lineBetween(hx + 2, top + 2, hx + L - 2, top + 2);
    g.lineBetween(hx + L * 0.12, bot - 2, hx + L * 0.88, bot - 2);
    g.lineBetween(hx + L * 0.44, top - (bot - top) * 1.15, hx + L * 0.44, top - (bot - top) * 1.6);
    g.fillStyle(accent, 1);
    g.fillTriangle(hx + L * 0.44, top - (bot - top) * 1.6, hx + L * 0.6, top - (bot - top) * 1.45, hx + L * 0.44, top - (bot - top) * 1.3);
  } else if (kind === 'glow') {
    g.lineStyle(2, accent, 1);
    g.strokeRect(hx + 1, top + 1, L - 2, bot - top - 2);
  } else {
    g.fillStyle(accent, 1);
    g.fillRect(hx + L * 0.08, bot - 4, L * 0.84, 3);
  }
}
