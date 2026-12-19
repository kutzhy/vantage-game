// =====================================================================
// VANTAGE: World PvP - js/ui/MapStyle.js
// Harita görselinin SAF yardımcıları (Revizyon 36-9'da çizim MapRenderer.js'e taşındı):
//   * BIOME / biomeAt      : orman / çöl / dağ / çimen (enlem + gürültü; oyun mantığındaki arazi türünü DEĞİŞTİRMEZ)
//   * tileBaseRgb          : karo taban rengi (arazi tablosu + biyom tonu + kumsal)
//   * computeWaterDistance : her su karosunun karaya uzaklığı (su gradyanı için)
//   * hash2 / valueNoise   : deterministik gürültü (sunucu ve istemci aynı sonucu verir)
// Eski blok katmanları (gölge / köpük / sınır / çerçeve / dekor) kaldırıldı: hepsi artık MapRenderer'ın
// piksel başına boyanan, organik kenarlı katmanlarıdır.
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, TERRAIN } from '../systems/Map.js';
import { BIOME_TINT } from './Theme.js';

const LAT_TOP = 83;      // Map.js ile aynı projeksiyon (Revizyon D+1: enlem artık MAP_HEIGHT'tan hesaplanır)
const LAT_BOTTOM = -58; // Map.js ile aynı
/** Gürültü ölçeği: biyom lekeleri eski 380 karo genişlikteki harita ile dünya oranında aynı boyda kalır. */
const NOISE_SCALE = MAP_WIDTH / 380;

// ---------------------------------------------------------------------
// BİYOM (yalnızca görsel): 0 = ova/çimen, 1 = orman, 2 = çöl, 3 = dağ, -1 = su
// ---------------------------------------------------------------------
export const BIOME = Object.freeze({ WATER: -1, GRASS: 0, FOREST: 1, DESERT: 2, MOUNTAIN: 3, POLAR: 4 });
/** Revizyon D 4-C: kutup biyomu eşiği (derece). Kenar, nem gürültüsüyle +-POLAR_JITTER derece oynar (düz çizgi olmasın). */
export const POLAR_LAT = 66;
export const POLAR_JITTER = 2;

export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Karonun taban rengi (r,g,b): arazi tablosu + biyom tonu (orman / çöl / dağ).
 * table: { [TERRAIN.*]: [r,g,b] } (harita teması da bu tabloyu verir).
 */
export function tileBaseRgb(x, y, terrain, table, waterDist = 0, coastal = false) {
  const rgb = table[terrain];
  if (terrain === TERRAIN.WATER) {
    // Derinlik: kıyıya yakın su açık (sığ), uzaklaştıkça koyu (derin). waterDist = karaya en yakın uzaklık (karo).
    if (!table.shallow || waterDist <= 0) return rgb;
    const k = Math.min(1, (waterDist - 1) / Math.max(1, table.depthTiles || 6));
    return [
      table.shallow[0] + (rgb[0] - table.shallow[0]) * k,
      table.shallow[1] + (rgb[1] - table.shallow[1]) * k,
      table.shallow[2] + (rgb[2] - table.shallow[2]) * k,
    ];
  }
  const biome = biomeAt(x, y, terrain);
  const tint = biome === BIOME.FOREST ? BIOME_TINT.forest
    : biome === BIOME.DESERT ? BIOME_TINT.desert
      : biome === BIOME.MOUNTAIN ? BIOME_TINT.mountain
        : biome === BIOME.POLAR ? BIOME_TINT.polar : null;
  let out = rgb;
  if (tint) {
    out = [
      rgb[0] + (tint.rgb[0] - rgb[0]) * tint.mix,
      rgb[1] + (tint.rgb[1] - rgb[1]) * tint.mix,
      rgb[2] + (tint.rgb[2] - rgb[2]) * tint.mix,
    ];
  }
  // Kumsal: kıyıdaki kara karosu kum rengine doğru açılır (kıyı çizgisi net okunur)
  if (coastal && table.shore && table.shoreMix > 0) {
    out = [
      out[0] + (table.shore[0] - out[0]) * table.shoreMix,
      out[1] + (table.shore[1] - out[1]) * table.shoreMix,
      out[2] + (table.shore[2] - out[2]) * table.shoreMix,
    ];
  }
  return out;
}

/**
 * Her su karosunun karaya en yakın uzaklığı (4 komşu, karo). Kara = 0. Uint8Array(MAP_SIZE).
 * Sığ su bandı için; arazi sabit olduğundan maç başına bir kez hesaplanır (~23 bin karo, birkaç ms).
 */
export function computeWaterDistance(map) {
  const n = MAP_WIDTH * MAP_HEIGHT;
  const dist = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (map.terrain[i] !== TERRAIN.WATER) { seen[i] = 1; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % MAP_WIDTH;
    const y = (i / MAP_WIDTH) | 0;
    const d = dist[i] + 1;
    if (d > 254) continue;
    if (x > 0 && !seen[i - 1]) { seen[i - 1] = 1; dist[i - 1] = d; queue[tail++] = i - 1; }
    if (x < MAP_WIDTH - 1 && !seen[i + 1]) { seen[i + 1] = 1; dist[i + 1] = d; queue[tail++] = i + 1; }
    if (y > 0 && !seen[i - MAP_WIDTH]) { seen[i - MAP_WIDTH] = 1; dist[i - MAP_WIDTH] = d; queue[tail++] = i - MAP_WIDTH; }
    if (y < MAP_HEIGHT - 1 && !seen[i + MAP_WIDTH]) { seen[i + MAP_WIDTH] = 1; dist[i + MAP_WIDTH] = d; queue[tail++] = i + MAP_WIDTH; }
  }
  return dist;
}

/** Varsayılan arazi renk tablosu (MapRenderer ve sunucu renk dağıtımı aynı tabloyu kullanır). */
export const DEFAULT_TERRAIN_TABLE = Object.freeze({
  [TERRAIN.WATER]: [21, 63, 94],
  [TERRAIN.PLAIN]: [136, 156, 110],
  [TERRAIN.HIGHLAND]: [147, 135, 102],
  [TERRAIN.STRAIT]: [213, 202, 159],
});

/** Karonun biyomu (deterministik; sunucu ve istemci aynı sonucu verir). */
export function biomeAt(x, y, terrain) {
  if (terrain === TERRAIN.WATER) return BIOME.WATER;
  if (terrain === TERRAIN.HIGHLAND) return BIOME.MOUNTAIN;
  // Revizyon D+1: GERÇEK enlem (Map.js tileToLonLat ile aynı projeksiyon). Eskiden 1,5 derece / karo sanılıyordu: kuşaklar kaymıştı.
  const lat = LAT_TOP - ((y + 0.5) / MAP_HEIGHT) * (LAT_TOP - LAT_BOTTOM);
  const alat = Math.abs(lat);
  const m = valueNoise(x / (8 * NOISE_SCALE) + 40, y / (8 * NOISE_SCALE) + 17) * 0.65 + valueNoise(x / (3.2 * NOISE_SCALE), y / (3.2 * NOISE_SCALE)) * 0.35; // 0..1 nem
  if (alat >= POLAR_LAT + (m - 0.5) * 2 * POLAR_JITTER) return BIOME.POLAR;       // Revizyon D 4-C: kar / buz (yayla yukarıda dağ kaldı)
  if (alat >= 12 && alat <= 36) {                    // subtropik kuşak: çöl ağırlıklı
    if (m < 0.6) return BIOME.DESERT;
    return m > 0.82 ? BIOME.FOREST : BIOME.GRASS;
  }
  if (alat >= 50 && m > 0.42) return BIOME.FOREST;   // tayga kuşağı
  if (alat < 12 && m > 0.5) return BIOME.FOREST;     // tropik yağmur ormanı
  if (m > 0.72) return BIOME.FOREST;
  return BIOME.GRASS;
}
