// =====================================================================
// VANTAGE: World PvP - server/colors.js
// Başlangıç noktasına göre oyuncu rengi dağıtımı ("komşuluk renklendirmesi").
//
// 60 MAT askeri rengin hepsi birbirinden çok uzak olamaz (bkz. config.js PLAYER_COLORS). Bu yüzden maç kurulurken
// herkesin başlangıç karosu bilindiğinde, birbirine YAKIN başlayan oyunculara paletin birbirinden en uzak renkleri verilir.
// Her palet rengi tam bir kez kullanılır (renkler oda içinde benzersiz kalır). İnsanlar önce renk seçer: en ayrışan
// renkler onlara düşer.
// =====================================================================
import { rgbToLab, hexToInt } from '../js/data/colorMath.js';
import { adaptRgb, simulateRgb } from '../js/data/colorblind.js';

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
  // Revizyon D 6-B: gerçek harita karışımı (MapRenderer.OWN_MIX) ve renk körlüğü (protan / deutan / tritan) ölçütleri.
  // Renk körlüğünde ΔE doğal olarak küçülür: hedef daha düşük (12), cezası normal görüşün cezasının cvdWeight katı.
  ownMix: 0.76,
  wantDeltaECvd: 12,
  cvdWeight: 0.35,
});

/** Renk körlüğü kipleri (istemci Ayarlar > Renk körlüğü ile aynı adlar). */
export const CVD_MODES = Object.freeze(['protan', 'deutan', 'tritan']);

const mixInt = (c, base, k) => {
  const ch = (sh) => Math.round(((c >> sh) & 255) * k + ((base >> sh) & 255) * (1 - k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const toInt = (rgb) => (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];

/**
 * @param {{key:any, tile:number, human:boolean, slot:number}[]} entries Oyuncular (başlangıç karosu ile)
 * @param {string[]} palette Palet (hex dizeleri)
 * @param {number} mapWidth Harita genişliği (karo)
 * @param {{baseAt?:(tile:number)=>number, cvd?:boolean}} [opts] Revizyon D 6-B: baseAt = başlangıç karosunun GERÇEK taban rengi
 *   (biyom tonlu, 0xRRGGBB); cvd = renk körlüğü simülasyonu da hesaba katılsın. Verilmezse eski davranış (sabit zemin, yalnız normal görüş).
 * @returns {Map<any,string>} key -> renk (her palet rengi en çok bir kez)
 */
export function assignSpawnColors(entries, palette, mapWidth, opts = null) {
  const out = new Map();
  if (!Array.isArray(entries) || !entries.length || !Array.isArray(palette) || !palette.length) return out;
  const n = palette.length;
  const useBase = !!(opts && typeof opts.baseAt === 'function');
  const useCvd = !!(opts && opts.cvd && useBase);
  const mixK = useBase ? COLOR_ASSIGN.ownMix : 0.8;
  const palInt = palette.map((c) => hexToInt(c));
  // Taban sınıfları: aynı taban rengine sahip başlangıçlar tek ceza matrisini paylaşır (tembel hesap)
  const baseList = [];
  const classOfBase = new Map();
  const classFor = (base) => {
    let k = classOfBase.get(base);
    if (k === undefined) { k = baseList.length; baseList.push(base); classOfBase.set(base, k); }
    return k;
  };
  const labCache = new Map();
  const labsFor = (cls, mode) => {
    const key = cls * 4 + mode;
    let arr = labCache.get(key);
    if (arr) return arr;
    arr = palInt.map((c) => {
      if (mode === 0) return rgbToLab(mixInt(c, baseList[cls], mixK));
      const m = CVD_MODES[mode - 1];
      const ad = toInt(adaptRgb([(c >> 16) & 255, (c >> 8) & 255, c & 255], m));
      const mixed = mixInt(ad, baseList[cls], mixK);
      return rgbToLab(toInt(simulateRgb([(mixed >> 16) & 255, (mixed >> 8) & 255, mixed & 255], m)));
    });
    labCache.set(key, arr);
    return arr;
  };
  const labD = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const penCache = [];
  /** (sınıf A, sınıf B) için n*n ceza matrisi: ci A'nın rengi, cj B'nin rengi. */
  const penMatrix = (ca, cb) => {
    const key = ca * 64 + cb;
    let mat = penCache[key];
    if (mat) return mat;
    mat = new Float64Array(n * n);
    const modes = useCvd ? 4 : 1;
    for (let mode = 0; mode < modes; mode++) {
      const la = labsFor(ca, mode);
      const lb = labsFor(cb, mode);
      const want = mode === 0 ? COLOR_ASSIGN.wantDeltaE : COLOR_ASSIGN.wantDeltaECvd;
      const w = mode === 0 ? 1 : COLOR_ASSIGN.cvdWeight;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const gap = want - (i === j ? 0 : labD(la[i], lb[j]));
          if (gap > 0) mat[i * n + j] += w * gap * gap;
        }
      }
    }
    penCache[key] = mat;
    return mat;
  };
  // insanlar önce, sonra slot sırası
  const order = [...entries].sort((a, b) => (a.human === b.human ? a.slot - b.slot : a.human ? -1 : 1));
  const m = order.length;
  const cls = order.map((e) => classFor(useBase ? (Number(opts.baseAt(e.tile)) | 0) : COLOR_ASSIGN.baseLand));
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
  const pen = (i, j, ci, cj) => penMatrix(cls[i], cls[j])[ci * n + cj];

  // 1) Açgözlü ilk dağıtım (insanlar önce, her renk bir kez)
  const colorOf = new Int32Array(m).fill(-1);
  const used = new Set();
  for (let i = 0; i < m; i++) {
    let best = -1;
    let bestCost = Infinity;
    for (let ci = 0; ci < n; ci++) {
      if (used.has(ci)) continue;
      let cost = ci * COLOR_ASSIGN.indexBias;
      for (let j = 0; j < i; j++) if (weight[i][j] > 0) cost += weight[i][j] * pen(i, j, ci, colorOf[j]);
      if (cost < bestCost) { bestCost = cost; best = ci; }
    }
    if (best < 0) best = i % n; // palet tükendi (60'tan fazla oyuncu): renk tekrar kullanılır
    else used.add(best);
    colorOf[i] = best;
  }

  // 2) Yerel iyileştirme: iki oyuncunun (ya da oyuncu ile kullanılmayan rengin) renklerini değiş tokuş et
  const playerCost = (i, ci) => {
    let c = 0;
    for (let j = 0; j < m; j++) if (j !== i && weight[i][j] > 0) c += weight[i][j] * pen(i, j, ci, colorOf[j]);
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
