// =====================================================================
// VANTAGE: World PvP - js/ui/AuthArt.js
// Giriş ekranının çizimleri (Revizyon 36): KAMUFLAJ zemin, logo levhası, görev kartı çerçevesi.
// Hepsi mat, açılı, parlamasız ASKERİ tema: neon / gölge / emoji YOK. Saf geometri + Phaser Graphics çağrıları.
//
//   camoBlobs(W, H, seed)        : kamuflaj lekeleri (deterministik; aynı boyut = aynı desen)
//   drawCamo(g, W, H, seed)      : zemin + lekeler + üst / alt koyu şeritler
//   drawPlate(g, x, y, w, h)     : logo levhası (koyu mat levha, perçin, sol altın şerit)
//   drawCard(g, x, y, w, h, tone): görev kartı (koyu levha + üstte ton şeridi)
// =====================================================================
import { THEME } from './Theme.js';

export const CAMO_TONES = Object.freeze([0x2d3324, 0x394030, 0x474a36, 0x1d2119]);
const CAMO_BASE = 0x252b1f;

function lcg(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Kamuflaj lekeleri: her leke 3 üst üste elipstir (düzensiz kenar). Boyuta göre sayı ölçeklenir. */
export function camoBlobs(W, H, seed = 7) {
  const rnd = lcg(seed + (W | 0) * 31 + (H | 0) * 17);
  const n = Math.max(20, Math.min(80, Math.round((W * H) / 8500)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const cx = rnd() * W;
    const cy = rnd() * H;
    const base = 26 + rnd() * 70;
    const tone = Math.floor(rnd() * CAMO_TONES.length);
    for (let k = 0; k < 3; k++) {
      out.push({
        x: cx + (rnd() - 0.5) * base * 0.8,
        y: cy + (rnd() - 0.5) * base * 0.5,
        w: base * (0.7 + rnd() * 0.9),
        h: base * (0.35 + rnd() * 0.5),
        tone,
      });
    }
  }
  return out;
}

export function drawCamo(g, W, H, seed = 7) {
  g.clear();
  g.fillStyle(CAMO_BASE, 1);
  g.fillRect(0, 0, W, H);
  for (const b of camoBlobs(W, H, seed)) {
    g.fillStyle(CAMO_TONES[b.tone], 1);
    g.fillEllipse(b.x, b.y, b.w, b.h);
  }
  // Üst ve alt koyu şerit: durum yazısı / yasal bağlantılar okunur kalsın
  g.fillStyle(0x0d100b, 0.5);
  g.fillRect(0, 0, W, 26);
  g.fillRect(0, H - 46, W, 46);
}

/** Koyu mat levha: ince çerçeve + 4 köşe perçini + sol kenarda altın şerit. */
export function drawPlate(g, x, y, w, h) {
  g.clear();
  g.fillStyle(0x0f120c, 0.9);
  g.fillRect(x, y, w, h);
  g.lineStyle(2, THEME.rivet, 1);
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(THEME.gold, 1);
  g.fillRect(x, y, 4, h);
  g.fillStyle(THEME.rivet, 1);
  for (const [rx, ry] of [[x + 10, y + 8], [x + w - 10, y + 8], [x + 10, y + h - 8], [x + w - 10, y + h - 8]]) g.fillRect(rx - 2, ry - 2, 4, 4);
}

/** Görev kartı: koyu levha, ince çerçeve, üstte ton şeridi. */
export function drawCard(g, x, y, w, h, tone) {
  g.fillStyle(0x12150e, 0.92);
  g.fillRect(x, y, w, h);
  g.lineStyle(1, THEME.rivet, 1);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.fillStyle(tone, 1);
  g.fillRect(x, y, w, 3);
}
