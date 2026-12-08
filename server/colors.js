// =====================================================================
// VANTAGE: World PvP - server/colors.js
// Başlangıç noktasına göre oyuncu rengi dağıtımı ("komşuluk renklendirmesi").
//
// 60 MAT askeri rengin hepsi birbirinden çok uzak olamaz (bkz. config.js PLAYER_COLORS). Bu yüzden maç kurulurken
// herkesin başlangıç karosu bilindiğinde, birbirine YAKIN başlayan oyunculara paletin birbirinden en uzak renkleri verilir.
// Her palet rengi tam bir kez kullanılır (renkler oda içinde benzersiz kalır). İnsanlar önce renk seçer: en ayrışan
// renkler onlara düşer.
// =====================================================================
import { deltaE, mixOver } from '../js/data/colorMath.js';

export const COLOR_ASSIGN = Object.freeze({
  // Bu uzaklığın (ΔE, zeminle karışmış renkler) altındaki çift "çok benzer" sayılır ve ceza alır.
  wantDeltaE: 22,
  // Başlangıç noktaları arası bu mesafe (karo) ve altı "komşu" sayılır; ceza uzaklıkla azalır.
  neighborRadius: 40,
  // Palet sırasına küçük tercih: eşit durumda en ayrışan (baştaki) renk seçilir.
  indexBias: 0.02,
  // Yerel iyileştirme tur sınırı (60 oyuncuda birkaç tur yeter; sonsuz döngü olmasın).
  maxPasses: 12,
  // Karo üzerindeki oyuncu rengi bu zeminle %80 karışır (GameScene._paintTile ile aynı).
  baseLand: 0x889c6e,
});

/**
 * @param {{key:any, tile:number, human:boolean, slot:number}[]} entries Oyuncular (başlangıç karosu ile)
 * @param {string[]} palette Palet (hex dizeleri)
 * @param {number} mapWidth Harita genişliği (karo)
 * @returns {Map<any,string>} key -> renk (her palet rengi en çok bir kez)
 */
export function assignSpawnColors(entries, palette, mapWidth) {
  const out = new Map();
  if (!Array.isArray(entries) || !entries.length || !Array.isArray(palette) || !palette.length) return out;
  const eff = palette.map((c) => mixOver(c, COLOR_ASSIGN.baseLand));
  const n = palette.length;
  const de = [];
  for (let i = 0; i < n; i++) {
    de.push(new Float64Array(n));
    for (let j = 0; j < n; j++) de[i][j] = i === j ? 0 : deltaE(eff[i], eff[j]);
  }
  // insanlar önce, sonra slot sırası
  const order = [...entries].sort((a, b) => (a.human === b.human ? a.slot - b.slot : a.human ? -1 : 1));
  const m = order.length;
  const px = order.map((e) => e.tile % mapWidth);
  const py = order.map((e) => (e.tile / mapWidth) | 0);
  // Komşu çiftlerin ağırlığı (yakın = ağır); yarıçap dışı 0
  const weight = [];
  for (let i = 0; i < m; i++) {
    weight.push(new Float64Array(m));
    for (let j = 0; j < m; j++) {
      if (i === j) continue;
      const d = Math.hypot(px[i] - px[j], py[i] - py[j]);
      weight[i][j] = d >= COLOR_ASSIGN.neighborRadius ? 0 : 0.25 + (1 - d / COLOR_ASSIGN.neighborRadius);
    }
  }
  const pen = (ci, cj) => {
    const gap = COLOR_ASSIGN.wantDeltaE - de[ci][cj];
    return gap > 0 ? gap * gap : 0;
  };

  // 1) Açgözlü ilk dağıtım (insanlar önce, her renk bir kez)
  const colorOf = new Int32Array(m).fill(-1);
  const used = new Set();
  for (let i = 0; i < m; i++) {
    let best = -1;
    let bestCost = Infinity;
    for (let ci = 0; ci < n; ci++) {
      if (used.has(ci)) continue;
      let cost = ci * COLOR_ASSIGN.indexBias;
      for (let j = 0; j < i; j++) if (weight[i][j] > 0) cost += weight[i][j] * pen(ci, colorOf[j]);
      if (cost < bestCost) { bestCost = cost; best = ci; }
    }
    if (best < 0) best = i % n; // palet tükendi (60'tan fazla oyuncu): renk tekrar kullanılır
    else used.add(best);
    colorOf[i] = best;
  }

  // 2) Yerel iyileştirme: iki oyuncunun (ya da oyuncu ile kullanılmayan rengin) renklerini değiş tokuş et
  const playerCost = (i, ci) => {
    let c = 0;
    for (let j = 0; j < m; j++) if (j !== i && weight[i][j] > 0) c += weight[i][j] * pen(ci, colorOf[j]);
    return c;
  };
  for (let pass = 0; pass < COLOR_ASSIGN.maxPasses; pass++) {
    let improved = false;
    for (let i = 0; i < m; i++) {
      // kullanılmayan renklerle değiş
      for (let ci = 0; ci < n; ci++) {
        if (used.has(ci)) continue;
        const before = playerCost(i, colorOf[i]) + colorOf[i] * COLOR_ASSIGN.indexBias;
        const after = playerCost(i, ci) + ci * COLOR_ASSIGN.indexBias;
        if (after < before - 1e-9) { used.delete(colorOf[i]); colorOf[i] = ci; used.add(ci); improved = true; }
      }
      for (let j = i + 1; j < m; j++) {
        if (colorOf[i] === colorOf[j]) continue;
        const ci = colorOf[i];
        const cj = colorOf[j];
        const before = playerCost(i, ci) + playerCost(j, cj);
        colorOf[i] = cj; colorOf[j] = ci;
        const after = playerCost(i, cj) + playerCost(j, ci);
        // insan oyuncular en ayrışan (düşük indeksli) renkleri tutsun: yalnızca açık kazançta değiştir
        if (after < before - 1e-6) improved = true;
        else { colorOf[i] = ci; colorOf[j] = cj; }
      }
    }
    if (!improved) break;
  }

  order.forEach((e, i) => out.set(e.key, palette[colorOf[i]]));
  return out;
}
