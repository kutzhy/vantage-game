// =====================================================================
// VANTAGE: World PvP - js/systems/spawnLayout.js
// SİMETRİK BAŞLANGIÇ DAĞILIMI (Revizyon E): oyunculara eşit KARA payı.
//
// Harita ~%70 deniz olduğu için ızgara / altın oran gibi "eşit harita alanı" yöntemleri kıyıya oturtulunca çakışır ve adaletsizleşir
// (ölçüm: kara paylaşımı eşitsizliği 0,74-0,80). Bunun yerine KARA ağırlıklı Voronoi (Lloyd yinelemesi): her başlangıç, kendi Voronoi
// kara parçasının ağırlık merkezine yakın bir ova karosudur. İklim / biyom / kutup DİKKATE ALINMAZ (karda doğum olabilir).
//
//   getSpawnSites(map, count)       : count başlangıç karosu (sabit, deterministik; harita sabit olduğu için ÖNBELLEKLİ)
//   pickSpawns(map, total, humans, minHumanDist, rng) : { humanTiles, botTiles } (insanlar rastgele noktalara, aralarında min mesafe)
//
// Yalnızca başlangıç SEÇİMİNİ belirler; oyun mantığı değişmez. Eğitim odası ve çok az oyunculu odalar eski yöntemi kullanır (sunucu).
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, MAP_SIZE, TERRAIN, OWNER, mulberry32 } from './Map.js';

export const SPAWN_LAYOUT = Object.freeze({
  iterations: 20,   // Lloyd tur sayısı (alt örneklenmiş kara karolarında)
  minGap: 12,       // iki başlangıç arası en az karo (kıyıya oturtma sonrası onarım)
  seed: 5,          // sabit tohum: aynı K için hep aynı yerleşim (adil, öğrenilebilir)
  minEdgeY: 4,      // harita üst / alt kenarından uzak
  minCount: 6,      // bundan az oyuncuda eski yöntem (sunucu karar verir)
});

const cache = new Map();

function candidateTiles(map) {
  const out = [];
  for (let i = 0; i < MAP_SIZE; i++) {
    if (map.terrain[i] !== TERRAIN.PLAIN || map.owner[i] !== OWNER.NONE) continue;
    const y = (i / MAP_WIDTH) | 0;
    if (y < SPAWN_LAYOUT.minEdgeY || y > MAP_HEIGHT - SPAWN_LAYOUT.minEdgeY) continue;
    if (map._landCountAround(i, 2) < 14) continue; // minik adalardan kaçın
    out.push(i);
  }
  return out;
}

/** Hesap (önbelleksiz). @returns {number[]} en çok `count` karo */
export function computeSpawnSites(map, count) {
  const cand = candidateTiles(map);
  if (count <= 0 || !cand.length) return [];
  count = Math.min(count, cand.length);
  const land = [];
  for (let i = 0; i < MAP_SIZE; i++) if (map.terrain[i] !== TERRAIN.WATER) land.push(i);
  const lx = new Float32Array(land.length); const ly = new Float32Array(land.length);
  land.forEach((t, k) => { lx[k] = t % MAP_WIDTH; ly[k] = (t / MAP_WIDTH) | 0; });
  const rng = mulberry32(SPAWN_LAYOUT.seed * 1000 + count);
  const sx = new Float64Array(count); const sy = new Float64Array(count);
  for (let k = 0; k < count; k++) { const j = Math.floor(rng() * land.length); sx[k] = lx[j]; sy[k] = ly[j]; }
  const ax = new Float64Array(count); const ay = new Float64Array(count); const an = new Float64Array(count);
  for (let it = 0; it < SPAWN_LAYOUT.iterations; it++) {
    ax.fill(0); ay.fill(0); an.fill(0);
    for (let j = 0; j < land.length; j++) {
      if (((lx[j] + ly[j]) & 1) !== 0) continue; // alt örnek: hız (yarı karo)
      let b = 0; let bd = Infinity;
      for (let k = 0; k < count; k++) { const d = (lx[j] - sx[k]) ** 2 + (ly[j] - sy[k]) ** 2; if (d < bd) { bd = d; b = k; } }
      ax[b] += lx[j]; ay[b] += ly[j]; an[b]++;
    }
    for (let k = 0; k < count; k++) if (an[k]) { sx[k] = ax[k] / an[k]; sy[k] = ay[k] / an[k]; }
  }
  // en yakın uygun ova karosuna oturt (önceki başlangıçlara en az minGap)
  const gap2 = SPAWN_LAYOUT.minGap ** 2;
  const chosen = []; const used = new Set();
  const cxs = new Int32Array(cand.length); const cys = new Int32Array(cand.length);
  cand.forEach((t, k) => { cxs[k] = t % MAP_WIDTH; cys[k] = (t / MAP_WIDTH) | 0; });
  for (let k = 0; k < count; k++) {
    let best = -1; let bd = Infinity; let fb = -1; let fbd = Infinity;
    for (let c = 0; c < cand.length; c++) {
      if (used.has(c)) continue;
      const d = (cxs[c] - sx[k]) ** 2 + (cys[c] - sy[k]) ** 2;
      if (d < fbd) { fbd = d; fb = c; }
      if (d >= bd) continue;
      let okGap = true;
      for (const q of chosen) { if ((cxs[q] - cxs[c]) ** 2 + (cys[q] - cys[c]) ** 2 < gap2) { okGap = false; break; } }
      if (okGap) { bd = d; best = c; }
    }
    const pick = best >= 0 ? best : fb;
    if (pick < 0) break;
    used.add(pick); chosen.push(pick);
  }
  return chosen.map((c) => cand[c]);
}

/** Önbellekli: harita arazisi sabit olduğundan K başına bir kez hesaplanır. Dönen dizi DEĞİŞTİRİLMEMELİ (kopya al). */
export function getSpawnSites(map, count) {
  let v = cache.get(count);
  if (!v) { v = Object.freeze(computeSpawnSites(map, count)); cache.set(count, v); }
  return v;
}

/** Test / yeniden hesap için. */
export function clearSpawnLayoutCache() { cache.clear(); }

/**
 * Toplam `total` başlangıç noktasından insanlara (rastgele, aralarında en az minHumanDist) ve botlara (kalan) dağıtır.
 * @returns {{humanTiles:number[], botTiles:number[]}|null} yeterli nokta yoksa null (çağıran eski yönteme döner)
 */
export function pickSpawns(map, total, humans, minHumanDist, rng) {
  if (total < SPAWN_LAYOUT.minCount) return null;
  const sites = getSpawnSites(map, total);
  if (sites.length < total) return null;
  const order = sites.map((t, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const d2 = (a, b) => ((a % MAP_WIDTH) - (b % MAP_WIDTH)) ** 2 + (((a / MAP_WIDTH) | 0) - ((b / MAP_WIDTH) | 0)) ** 2;
  const humanIdx = [];
  const min2 = minHumanDist * minHumanDist;
  for (let h = 0; h < humans; h++) {
    let pick = order.find((s) => !humanIdx.includes(s) && humanIdx.every((q) => d2(sites[s], sites[q]) >= min2));
    if (pick === undefined) { // hepsi yakın: en uzak olanı al
      let bd = -1;
      for (const s of order) { if (humanIdx.includes(s)) continue; const m = Math.min(...humanIdx.map((q) => d2(sites[s], sites[q])), Infinity); if (m > bd) { bd = m; pick = s; } }
    }
    if (pick === undefined) return null;
    humanIdx.push(pick);
  }
  const hs = new Set(humanIdx);
  return { humanTiles: humanIdx.map((s) => sites[s]), botTiles: order.filter((s) => !hs.has(s)).map((s) => sites[s]) };
}
