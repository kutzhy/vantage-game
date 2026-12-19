// =====================================================================
// VANTAGE: World PvP - js/ui/MapRenderer.js   (Revizyon 36-9: "organik harita")
//
// Haritanın GÖRSEL çizim katmanı. Sunucudaki / istemcideki karo mantığı (600x240 ızgara,
// sahiplik, savaş) AYNEN kalır; bu dosya yalnızca o veriyi "boyanmış" bir haritaya çevirir.
// Eski sistem: karo başına 1 piksel + 8x NEAREST büyütme + 4 px'lik blok katmanlar (kare kare görünüm).
//
// YENİ SİSTEM
//   * Karo başına R = 5 piksel (3000 x 1200) dört katman dokusu; hepsi LINEAR süzülür, hiçbir yerde fillRect yok.
//   * Her piksel, KARO MERKEZLERİNDEN bilinear örneklenir. Koordinat önce düşük frekanslı bir gürültüyle
//     (warp) hafifçe kaydırılır -> kıyılar ve bölge sınırları "boya / metaball" gibi akıcı ve organik olur,
//     merdiven basamağı görünmez. Piksel başına sınıf ağırlıkları (su / sahipsiz kara / her sahip) toplanır;
//     baskın sınıf rengi verir, ikinci sınıfla yumuşak geçiş yapılır (kenar boyası).
//   * Izgara çizgisi YOK: sınır çizgisi karo kenarından değil, ağırlık farkından (marj) türetilir.
//   * Su: kıyıya uzaklığa göre açık -> koyu gradyan + kıyı köpüğü + ince kıyı parıltısı (statik katmanlar).
//   * Kara: toprak / kamuflaj lekeleri + ince tane + biyom dokusu (kumul dalgası, dağ yüzeyi, orman benekleri),
//     kıyıda ve bölge kenarında ince iç gölge, kıyıda ıslak kum parıltısı, sahipli bölgede mat sınır çizgisi.
//   * Kendi bölgem: ayrı bir "halka" dokusu (dış parıltı + iç parıltı + net çizgi); yalnızca saydamlığı nabız atar.
//   * PERFORMANS: harita 16x16 karolık parçalara (chunk) bölünür. Statik (su / köpük) katmanlar bir kez,
//     kara + halka yalnızca sahipliği değişen parçalar için yeniden boyanır; iş kuyruğu kare başına
//     zaman bütçesiyle (ms) tüketilir, odağa en yakın parça önce. Tuval yüklemesi kısıtlanır
//     (kalite profilinin borderRefreshMs değeri) ve yalnızca kirli dikdörtgen kopyalanır.
//     Hiçbir şey her karede yeniden hesaplanmaz.
//
// İki sınıf:
//   MapPainter  : saf CPU boyacısı (Phaser yok; testlerde doğrudan çalışır). Tamponları (Uint32Array) doldurur.
//   MapRenderer : Phaser yapıştırıcısı (4 canvas dokusu + 4 görüntü, LOD, köpük nabzı, kendi halka nabzı).
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, TERRAIN } from '../systems/Map.js';
import { runtime } from './UiRuntime.js';
import { BIOME, biomeAt, tileBaseRgb, computeWaterDistance, hash2, valueNoise, DEFAULT_TERRAIN_TABLE } from './MapStyle.js';
import { patternFactor, PATTERN_KINDS } from './CosmeticArt.js';

export const TILE = 8;                 // dünya pikseli / karo
export const R = 5;                    // doku pikseli / karo (Revizyon E: 600x240 harita için 6 -> 5; doku 3000x1200, 4096 sınırı içinde)
export const CH = 16;                  // parça (chunk) kenarı, karo
export const PW = MAP_WIDTH * R;       // 3000 (600x240 harita)
export const PH = MAP_HEIGHT * R;      // 1200
export const CHUNKS_X = Math.ceil(MAP_WIDTH / CH);
export const CHUNKS_Y = Math.ceil(MAP_HEIGHT / CH);
export const CHUNK_COUNT = CHUNKS_X * CHUNKS_Y;

// Parça bayrakları
export const F_STATIC = 1; // su + köpük
export const F_LAND = 2;   // kara + halka
export const F_RIM = 4;    // yalnızca kendi halkam

const INV_R = 1 / R;
const MAXU = MAP_WIDTH - 1.0001;
const MAXV = MAP_HEIGHT - 1.0001;
const SIZE = MAP_WIDTH * MAP_HEIGHT;

// Boya parametreleri
const WARP_AMP = 0.42;        // koordinat kaydırma (karo): kıyı / sınır dalgalanması
const WARP_K = WARP_AMP / 127;
const SOFT = 0.17;            // kara/su kenarı yumuşaklığı (kapsama eşiği etrafında)
const OWN_MIX = 0.76;         // sahip rengi, arazi rengine karışma oranı
export const OWN_TEX_BOOST = 1.5; // Revizyon D 4-B: sahipli karoda biyom doku çarpanları (kumul / dağ / orman / kar) bu kat güçlenir
const PATTERN_MIX = 0.14;
const PATTERN_MIX_A11Y = 0.26; // Revizyon D 6-B: erişilebilirlik deseni (renk körlüğü modu) daha belirgin

const OWN_RIM_R = 255;
const OWN_RIM_G = 240;
const OWN_RIM_B = 176;

/** Bilinear ağırlığı yumuşatma (smoothstep): kontur eğrileri daha yuvarlak, merdiven kaybolur. */
const smoothT = (t) => t * t * (3 - 2 * t);
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function ss(a, b, x) {
  if (x <= a) return 0;
  if (x >= b) return 1;
  const t = (x - a) / (b - a);
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------
// STATİK GÜRÜLTÜ ALANLARI (haritadan bağımsız; uygulama ömründe bir kez üretilir, tüm maçlar paylaşır)
// ---------------------------------------------------------------------
let NOISE = null;

/** Düşük çözünürlüklü (karo başına 2 örnek) alandan piksel çözünürlüğüne bilinear büyütme. */
function upsample(coarse, gw, scaleToByte, signed) {
  const out = signed ? new Int8Array(PW * PH) : new Uint8Array(PW * PH);
  for (let py = 0; py < PH; py++) {
    const gy = (py + 0.5) / (R / 2) - 0.5;
    const y0 = Math.max(0, Math.floor(gy));
    const fy = Math.max(0, gy - y0);
    for (let px = 0; px < PW; px++) {
      const gx = (px + 0.5) / (R / 2) - 0.5;
      const x0 = Math.max(0, Math.floor(gx));
      const fx = Math.max(0, gx - x0);
      const i = y0 * gw + x0;
      const a = coarse[i];
      const b = coarse[i + 1];
      const c = coarse[i + gw];
      const d = coarse[i + gw + 1];
      const v = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
      out[py * PW + px] = signed ? Math.round(v * 127) : Math.round(v * scaleToByte);
    }
  }
  return out;
}

export function getNoise() {
  if (NOISE) return NOISE;
  const gw = MAP_WIDTH * 2 + 3;
  const gh = MAP_HEIGHT * 2 + 3;
  const mk = () => new Float32Array(gw * gh);
  const wx = mk();
  const wy = mk();
  const ca = mk();
  const cb = mk();
  const dt = mk();
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const x = gx * 0.5;
      const y = gy * 0.5;
      const k = gy * gw + gx;
      wx[k] = Math.max(-1, Math.min(1, ((valueNoise(x * 0.55 + 11.3, y * 0.55 + 3.1) - 0.5) * 2 * 0.65 + (valueNoise(x * 1.35 + 5.7, y * 1.35 + 9.2) - 0.5) * 2 * 0.35)));
      wy[k] = Math.max(-1, Math.min(1, ((valueNoise(x * 0.55 + 71.9, y * 0.55 + 43.3) - 0.5) * 2 * 0.65 + (valueNoise(x * 1.35 + 33.1, y * 1.35 + 17.8) - 0.5) * 2 * 0.35)));
      ca[k] = valueNoise(x * 0.34 + 7.7, y * 0.34 + 2.2) * 0.7 + valueNoise(x * 0.9 + 1.4, y * 0.9 + 4.6) * 0.3;
      cb[k] = valueNoise(x * 0.3 + 91.5, y * 0.3 + 58.1) * 0.7 + valueNoise(x * 0.85 + 21.7, y * 0.85 + 66.6) * 0.3;
      dt[k] = valueNoise(x * 0.8 + 140.2, y * 0.8 + 12.4) * 0.6 + valueNoise(x * 1.45 + 80.8, y * 1.45 + 35.5) * 0.4;
    }
  }
  const grain = new Int8Array(128 * 128);
  for (let i = 0; i < grain.length; i++) grain[i] = Math.round((hash2(i % 128, (i / 128) | 0) - 0.5) * 254);
  NOISE = {
    warpX: upsample(wx, gw, 0, true),
    warpY: upsample(wy, gw, 0, true),
    camoA: upsample(ca, gw, 255, false),
    camoB: upsample(cb, gw, 255, false),
    detail: upsample(dt, gw, 255, false),
    grain,
  };
  return NOISE;
}

// ---------------------------------------------------------------------
// MapPainter: saf boyacı
// ---------------------------------------------------------------------
export class MapPainter {
  /**
   * @param {import('../systems/Map.js').GameMap} map
   * @param {{ table?: object, buffers?: {water:Uint32Array, foam:Uint32Array, land:Uint32Array, rim:Uint32Array} }} [opts]
   *   table: { [TERRAIN.*]: [r,g,b], shallow, depthTiles, shore, shoreMix } (harita teması dahil)
   */
  constructor(map, opts = {}) {
    this.map = map;
    this.noise = getNoise();
    const b = opts.buffers || {};
    this.buf = {
      water: b.water || new Uint32Array(PW * PH),
      foam: b.foam || new Uint32Array(PW * PH),
      land: b.land || new Uint32Array(PW * PH),
      rim: b.rim || new Uint32Array(PW * PH),
    };

    // Revizyon 54: kalıcı bomba izi (yalnızca okunur; GameMap.scar ile AYNI dizi). Boyama yalnızca parça yeniden boyanınca yapılır.
    this.scar = map.scar && map.scar.length === SIZE ? map.scar : new Uint8Array(SIZE);

    // Statik karo verisi
    this.land = new Uint8Array(SIZE);
    for (let i = 0; i < SIZE; i++) this.land[i] = map.terrain[i] === TERRAIN.WATER ? 0 : 1;
    this.wd = computeWaterDistance(map);                // karaya uzaklık (kara = 0)
    this.wdClamped = new Uint8Array(SIZE);
    for (let i = 0; i < SIZE; i++) this.wdClamped[i] = Math.min(40, this.wd[i]);
    // Su rengi için yumuşatılmış uzaklık (2 geçiş [1 2 1]): gradyan blok basamağı göstermez. Köpük keskin uzaklığı kullanır.
    this.wdSmooth = new Float32Array(SIZE);
    {
      let src = Float32Array.from(this.wdClamped);
      let dst = new Float32Array(SIZE);
      for (let p = 0; p < 2; p++) {
        for (let y = 0; y < MAP_HEIGHT; y++) {
          for (let x = 0; x < MAP_WIDTH; x++) {
            let sum = 0; let sw = 0;
            for (let dy = -1; dy <= 1; dy++) {
              const yy = y + dy;
              if (yy < 0 || yy >= MAP_HEIGHT) continue;
              for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx;
                if (xx < 0 || xx >= MAP_WIDTH) continue;
                const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
                sum += src[yy * MAP_WIDTH + xx] * w; sw += w;
              }
            }
            dst[y * MAP_WIDTH + x] = sum / sw;
          }
        }
        const t = src; src = dst; dst = t;
      }
      this.wdSmooth = src;
    }
    this.bio = new Uint8Array(SIZE);                    // 0 çimen, 1 orman, 2 çöl, 3 dağ, 4 kutup (kar)
    for (let i = 0; i < SIZE; i++) {
      if (!this.land[i]) continue;
      const bi = biomeAt(i % MAP_WIDTH, (i / MAP_WIDTH) | 0, map.terrain[i]);
      this.bio[i] = bi === BIOME.FOREST ? 1 : bi === BIOME.DESERT ? 2 : bi === BIOME.MOUNTAIN ? 3 : bi === BIOME.POLAR ? 4 : 0;
    }
    this.baseRGB = new Uint8Array(SIZE * 3);
    this.waterLut = { r: new Float32Array(256), g: new Float32Array(256), b: new Float32Array(256), k: 1 };

    // Dinamik durum
    this.edge = new Uint8Array(SIZE);                   // karo kenar puanı 0..64 (su komşusu 8, başka sahip 4)
    this.patF = new Float32Array(SIZE);
    this.ownerRGB = new Uint8Array(256 * 3);
    this.patOwner = new Uint8Array(256);                // sahip -> desen indeksi + 1
    this.patStrong = new Uint8Array(256);               // sahip -> erişilebilirlik deseni mi (güçlü çizim)
    this.override = new Map();                          // sahip -> 0xRRGGBB sınır rengi
    this.bcR = new Uint8Array(256);
    this.bcG = new Uint8Array(256);
    this.bcB = new Uint8Array(256);
    this.bcA = new Float32Array(256);                   // çizgi gücü
    this.ownOwner = 0;

    // İş kuyruğu
    this.flags = new Uint8Array(CHUNK_COUNT);
    this.pendingCount = 0;
    this.rects = { water: null, foam: null, land: null, rim: null };
    this.stats = { staticChunks: 0, landChunks: 0, rimChunks: 0 };
    this._acc = new Float32Array(257);        // sınıf ağırlık toplayıcı (sahip 0..255, su 256)
    this._touched = new Int16Array(24);
    this._bxw = new Float32Array(4);
    this._byw = new Float32Array(4);

    this.setTerrainTable(opts.table || null);
  }

  // ------------------------------ ayarlar ------------------------------
  /** Arazi / harita teması renk tablosu. Statik katmanlar + kara yeniden boyanır. */
  setTerrainTable(table) {
    const map = this.map;
    const tb = table || DEFAULT_TERRAIN_TABLE;
    this.table = tb;
    for (let i = 0; i < SIZE; i++) {
      if (!this.land[i]) continue;
      const rgb = tileBaseRgb(i % MAP_WIDTH, (i / MAP_WIDTH) | 0, map.terrain[i], tb, 0, map.coastal[i] === 1);
      this.baseRGB[i * 3] = clamp255(Math.round(rgb[0]));
      this.baseRGB[i * 3 + 1] = clamp255(Math.round(rgb[1]));
      this.baseRGB[i * 3 + 2] = clamp255(Math.round(rgb[2]));
    }
    this._blurBase(2);
    // Su gradyanı: kıyıda açık (sığ) -> derinde koyu; çok derinde bir kademe daha koyulaşır
    const deep = tb[TERRAIN.WATER];
    const shallow = tb.shallow || deep.map((v) => v + (255 - v) * 0.2);
    const depth = Math.max(1, tb.depthTiles || 6);
    const dMax = depth * 2.2 + 1;
    const lut = this.waterLut;
    lut.k = 255 / dMax;
    for (let n = 0; n < 256; n++) {
      const d = n / lut.k;
      const k1 = ss(0.6, 0.6 + depth, d);               // sığ -> derin
      const k2 = ss(0.6 + depth, dMax, d);              // derin -> çok derin
      for (let c = 0; c < 3; c++) {
        const base = shallow[c] + (deep[c] - shallow[c]) * k1;
        const v = base * (1 - 0.2 * k2);
        if (c === 0) lut.r[n] = v; else if (c === 1) lut.g[n] = v; else lut.b[n] = v;
      }
    }
    this.markStatic();
    this.markAll();
  }

  /** Kara taban renklerini yalnızca kara komşularıyla [1 2 1] yumuşatır: biyom geçişleri boyanmış gibi akar, blok kenar kalmaz. */
  _blurBase(passes) {
    const land = this.land;
    let src = Float32Array.from(this.baseRGB);
    let dst = new Float32Array(src.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const i = y * MAP_WIDTH + x;
          if (!land[i]) continue;
          let sr = 0; let sg = 0; let sb = 0; let sw = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= MAP_HEIGHT) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= MAP_WIDTH) continue;
              const j = yy * MAP_WIDTH + xx;
              if (!land[j]) continue;
              const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
              sr += src[j * 3] * w; sg += src[j * 3 + 1] * w; sb += src[j * 3 + 2] * w; sw += w;
            }
          }
          dst[i * 3] = sr / sw; dst[i * 3 + 1] = sg / sw; dst[i * 3 + 2] = sb / sw;
        }
      }
      const t = src; src = dst; dst = t;
    }
    for (let i = 0; i < SIZE; i++) {
      if (!land[i]) continue;
      this.baseRGB[i * 3] = clamp255(Math.round(src[i * 3]));
      this.baseRGB[i * 3 + 1] = clamp255(Math.round(src[i * 3 + 1]));
      this.baseRGB[i * 3 + 2] = clamp255(Math.round(src[i * 3 + 2]));
    }
  }

  /** Oyuncu renkleri (0..255 * 3, RGB). Dizi başvurusu saklanmaz; kopyalanır. */
  setOwnerColors(rgb) {
    if (!rgb) return;
    const n = Math.min(rgb.length, this.ownerRGB.length);
    for (let i = 0; i < n; i++) this.ownerRGB[i] = rgb[i];
    this._refreshBorderColors();
  }

  /** Sahip -> kozmetik sınır rengi. Değiştiyse true döner (ve kara yeniden boyanır). */
  setBorderOverrides(map) {
    const next = map instanceof Map ? map : new Map();
    let same = next.size === this.override.size;
    if (same) for (const [k, v] of next) if (this.override.get(k) !== v) { same = false; break; }
    this.override = new Map(next);
    this._refreshBorderColors();
    if (!same) this.markAll();
    return !same;
  }

  /** Sahip -> desen indeksi (+1). Değiştiyse true. */
  setPatterns(arr, strong = null) {
    let changed = false;
    for (let o = 1; o < 256; o++) {
      const v = arr && arr[o] ? arr[o] : 0;
      if (this.patOwner[o] !== v) { this.patOwner[o] = v; changed = true; }
      const st = strong && strong[o] && v ? 1 : 0;
      if (this.patStrong[o] !== st) { this.patStrong[o] = st; changed = true; }
    }
    if (changed) this.markAll();
    return changed;
  }

  setOwnOwner(o) {
    const v = o | 0;
    if (v === this.ownOwner) return false;
    this.ownOwner = v;
    this.markAll(); // kendi bölge taraması karayı da etkiler
    this.markRimAll();
    return true;
  }

  _refreshBorderColors() {
    for (let o = 1; o < 256; o++) {
      const ov = this.override.get(o);
      if (ov !== undefined) {
        this.bcR[o] = (ov >> 16) & 255;
        this.bcG[o] = (ov >> 8) & 255;
        this.bcB[o] = ov & 255;
        this.bcA[o] = 1;
      } else {
        // Sahibin rengi, kirli beyaza doğru açılmış (mat çizgi)
        this.bcR[o] = Math.min(255, Math.round(this.ownerRGB[o * 3] * 0.55 + 100));
        this.bcG[o] = Math.min(255, Math.round(this.ownerRGB[o * 3 + 1] * 0.55 + 100));
        this.bcB[o] = Math.min(255, Math.round(this.ownerRGB[o * 3 + 2] * 0.55 + 100));
        this.bcA[o] = 0.92;
      }
    }
  }

  // ------------------------------ kirli işaretleme ------------------------------
  _mark(ci, flag) {
    const f = this.flags[ci];
    if ((f & flag) === flag) return;
    if (f === 0) this.pendingCount++;
    this.flags[ci] = f | flag;
  }

  markStatic() { for (let i = 0; i < CHUNK_COUNT; i++) this._mark(i, F_STATIC); }
  markAll() { for (let i = 0; i < CHUNK_COUNT; i++) this._mark(i, F_LAND); }
  markRimAll() { for (let i = 0; i < CHUNK_COUNT; i++) this._mark(i, F_RIM); }

  /** Sahipliği değişen karolar: karonun +-3 karo çevresindeki parçalar kirlenir (bilinear + kenar yarıçapı + warp). */
  markTiles(list) {
    for (let n = 0; n < list.length; n++) {
      const t = list[n];
      const x = t % MAP_WIDTH;
      const y = (t / MAP_WIDTH) | 0;
      const cx0 = Math.max(0, Math.floor((x - 3) / CH));
      const cx1 = Math.min(CHUNKS_X - 1, Math.floor((x + 3) / CH));
      const cy0 = Math.max(0, Math.floor((y - 3) / CH));
      const cy1 = Math.min(CHUNKS_Y - 1, Math.floor((y + 3) / CH));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) this._mark(cy * CHUNKS_X + cx, F_LAND);
    }
  }

  // ------------------------------ iş kuyruğu ------------------------------
  hasWork() { return this.pendingCount > 0; }

  /**
   * Kuyruğu zaman bütçesiyle (ms) tüketir; odak parçasına (fcx, fcy) en yakın kirli parça önce.
   * En az bir parça işlenir. İşlenen parça sayısını döndürür.
   */
  step(budgetMs, fcx = 0, fcy = 0, nowFn = nowMs) {
    const t0 = nowFn();
    let done = 0;
    while (this.pendingCount > 0) {
      let best = -1;
      let bd = 1e9;
      for (let ci = 0; ci < CHUNK_COUNT; ci++) {
        if (this.flags[ci] === 0) continue;
        const dx = (ci % CHUNKS_X) - fcx;
        const dy = ((ci / CHUNKS_X) | 0) - fcy;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = ci; }
      }
      if (best < 0) break;
      this.renderChunk(best % CHUNKS_X, (best / CHUNKS_X) | 0);
      done++;
      if (done >= 1 && nowFn() - t0 >= budgetMs) break;
    }
    return done;
  }

  /** Tüm kuyruğu tüketir (testler / ilk kurulum). */
  flush(fcx = 0, fcy = 0) {
    let n = 0;
    while (this.pendingCount > 0) n += this.step(1e9, fcx, fcy);
    return n;
  }

  renderChunk(cx, cy) {
    const ci = cy * CHUNKS_X + cx;
    const f = this.flags[ci];
    if (f === 0) return;
    this.flags[ci] = 0;
    this.pendingCount--;
    if (f & F_STATIC) this.renderStaticChunk(cx, cy);
    if (f & F_LAND) this.renderLandChunk(cx, cy);
    else if (f & F_RIM) this.renderLandChunk(cx, cy, true);
  }

  _bounds(cx, cy) {
    const px0 = cx * CH * R;
    const py0 = cy * CH * R;
    return [px0, py0, Math.min(PW, px0 + CH * R), Math.min(PH, py0 + CH * R)];
  }

  _touch(layer, px0, py0, px1, py1) {
    const r = this.rects[layer];
    if (!r) { this.rects[layer] = { x0: px0, y0: py0, x1: px1, y1: py1 }; return; }
    if (px0 < r.x0) r.x0 = px0;
    if (py0 < r.y0) r.y0 = py0;
    if (px1 > r.x1) r.x1 = px1;
    if (py1 > r.y1) r.y1 = py1;
  }

  /** Kirli dikdörtgeni alır ve sıfırlar (MapRenderer tuvale kopyalar). */
  takeRect(layer) {
    const r = this.rects[layer];
    this.rects[layer] = null;
    return r;
  }

  // ------------------------------ STATİK: SU + KÖPÜK ------------------------------
  renderStaticChunk(cx, cy) {
    this.stats.staticChunks++;
    const [px0, py0, px1, py1] = this._bounds(cx, cy);
    const { warpX, warpY, camoA, camoB, detail, grain } = this.noise;
    const wd = this.wdClamped;
    const wds = this.wdSmooth;
    const lut = this.waterLut;
    const bw = this.buf.water;
    const bf = this.buf.foam;
    const lutK = lut.k;
    for (let py = py0; py < py1; py++) {
      for (let px = px0; px < px1; px++) {
        const idx = py * PW + px;
        let u = (px + 0.5) * INV_R - 0.5 + warpX[idx] * WARP_K;
        let v = (py + 0.5) * INV_R - 0.5 + warpY[idx] * WARP_K;
        if (u < 0) u = 0; else if (u > MAXU) u = MAXU;
        if (v < 0) v = 0; else if (v > MAXV) v = MAXV;
        const ix = u | 0;
        const iy = v | 0;
        const fx = smoothT(u - ix);
        const fy = smoothT(v - iy);
        const i00 = iy * MAP_WIDTH + ix;
        const i01 = i00 + MAP_WIDTH;
        const d = wd[i00] * (1 - fx) * (1 - fy) + wd[i00 + 1] * fx * (1 - fy) + wd[i01] * (1 - fx) * fy + wd[i01 + 1] * fx * fy;

        const ds = wds[i00] * (1 - fx) * (1 - fy) + wds[i00 + 1] * fx * (1 - fy) + wds[i01] * (1 - fx) * fy + wds[i01 + 1] * fx * fy;
        let li = (ds * lutK) | 0;
        if (li > 255) li = 255;
        const nz = detail[idx] * (1 / 255) - 0.5;            // -0.5..0.5 (yumuşak su ruh hali)
        const mood = camoA[idx] * (1 / 255) - 0.5;
        const g = grain[((py & 127) << 7) | (px & 127)] * (1 / 127);
        const mult = 1 + nz * 0.08 + mood * 0.07 + g * 0.014;
        const r = clamp255(lut.r[li] * mult);
        const gg = clamp255(lut.g[li] * mult);
        const b = clamp255(lut.b[li] * mult);
        bw[idx] = (255 << 24) | ((b | 0) << 16) | ((gg | 0) << 8) | (r | 0);

        // Köpük: kıyıdan açığa doğru sönen bant + ince parıltı çizgisi (kara sınırı d ~ 0.5)
        let a = 0;
        if (d < 1.55 || ds < 2.2) {
          const band = 0.34 * (1 - ss(0.55, 2.1, ds));
          const nm = 0.55 + 0.9 * (camoB[idx] * (1 / 255));
          const glint = 0.34 * (1 - ss(0, 0.16, Math.abs(d - 0.64)));
          a = band * nm + glint;
          if (a > 0.9) a = 0.9;
        }
        if (a > 0.01) {
          const ab = (a * 255) | 0;
          bf[idx] = (ab << 24) | (232 << 16) | (230 << 8) | 218;
        } else bf[idx] = 0;
      }
    }
    this._touch('water', px0, py0, px1, py1);
    this._touch('foam', px0, py0, px1, py1);
  }

  // ------------------------------ DİNAMİK: KARA + HALKA ------------------------------
  /** Parça çevresindeki karoların kenar puanı ve desen çarpanını günceller (±3 karo). */
  _prepRegion(cx, cy) {
    const map = this.map;
    const land = this.land;
    const owner = map.owner;
    const x0 = Math.max(0, cx * CH - 3);
    const y0 = Math.max(0, cy * CH - 3);
    const x1 = Math.min(MAP_WIDTH, (cx + 1) * CH + 3);
    const y1 = Math.min(MAP_HEIGHT, (cy + 1) * CH + 3);
    const me = this.ownOwner;
    let hasOwn = false;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * MAP_WIDTH + x;
        if (!land[i]) { this.edge[i] = 0; this.patF[i] = 0; continue; }
        const o = owner[i];
        if (me > 0 && o === me) hasOwn = true;
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= MAP_HEIGHT) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const xx = x + dx;
            if (xx < 0 || xx >= MAP_WIDTH) continue;
            const j = yy * MAP_WIDTH + xx;
            if (!land[j]) s += 8;
            else if (owner[j] !== o) s += 4;
          }
        }
        this.edge[i] = s;
        const pk = o > 0 ? this.patOwner[o] : 0;
        this.patF[i] = pk ? patternFactor(PATTERN_KINDS[pk - 1], x, y) : 0;
      }
    }
    return hasOwn;
  }

  renderLandChunk(cx, cy, rimOnly = false) {
    if (rimOnly) this.stats.rimChunks++; else this.stats.landChunks++;
    const hasOwn = this._prepRegion(cx, cy);
    const [px0, py0, px1, py1] = this._bounds(cx, cy);
    const { warpX, warpY, camoA, camoB, detail, grain } = this.noise;
    const map = this.map;
    const owner = map.owner;
    const land = this.land;
    const bio = this.bio;
    const baseRGB = this.baseRGB;
    const edge = this.edge;
    const patF = this.patF;
    const scarA = this.scar;
    const ownerRGB = this.ownerRGB;
    const patOwner = this.patOwner;
    const patStrong = this.patStrong;
    const bcR = this.bcR;
    const bcG = this.bcG;
    const bcB = this.bcB;
    const bcA = this.bcA;
    const me = this.ownOwner;
    const doRim = hasOwn && me > 0;
    const bl = this.buf.land;
    const br = this.buf.rim;
    const acc = this._acc;
    const touched = this._touched;
    const bxw = this._bxw;
    const byw = this._byw;
    const lo = 0.5 - SOFT;
    const hi = 0.5 + SOFT;

    for (let py = py0; py < py1; py++) {
      for (let px = px0; px < px1; px++) {
        const idx = py * PW + px;
        let u = (px + 0.5) * INV_R - 0.5 + warpX[idx] * WARP_K;
        let v = (py + 0.5) * INV_R - 0.5 + warpY[idx] * WARP_K;
        if (u < 0) u = 0; else if (u > MAXU) u = MAXU;
        if (v < 0) v = 0; else if (v > MAXV) v = MAXV;
        const ix = u | 0;
        const iy = v | 0;
        const fx = smoothT(u - ix);
        const fy = smoothT(v - iy);
        const i00 = iy * MAP_WIDTH + ix;
        const i10 = i00 + 1;
        const i01 = i00 + MAP_WIDTH;
        const i11 = i01 + 1;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const l00 = land[i00];
        const l10 = land[i10];
        const l01 = land[i01];
        const l11 = land[i11];
        const o00 = owner[i00];
        const o10 = owner[i10];
        const o01 = owner[i01];
        const o11 = owner[i11];

        // ---- Sınıf ağırlıkları ----
        // Sınıf: kara karosunda sahip kimliği (0 = sahipsiz), su = 256.
        //  * Düz bölge (4 karo aynı sınıf): tek sınıf, hesap yok.
        //  * Sınır pikseli: 4x4 karoluk kübik B-spline ağırlıkları ile bilinear ağırlıkların yarı yarıya karışımı.
        //    B-spline "yumuşatılmış sahiplik alanı" verir: köşegen merdivenler düz bir köşegene, köşeler yuvarlağa döner;
        //    bilinear yarısı tek karelik adaların / limanların kaybolmasını önler.
        let L; let cA = -1; let wA = 0; let cB = -1; let wB = 0; let O = 0;
        if (l00 && l10 && l01 && l11 && o00 === o10 && o00 === o01 && o00 === o11) {
          L = 1; cA = o00; wA = 1;
          if (doRim && o00 === me) O = 1;
        } else if (!(l00 || l10 || l01 || l11)) {
          br[idx] = 0; bl[idx] = 0;
          continue;
        } else {
          const fxr = u - ix;
          const fyr = v - iy;
          const fx2 = fxr * fxr; const fx3 = fx2 * fxr;
          const fy2 = fyr * fyr; const fy3 = fy2 * fyr;
          bxw[0] = (1 - fxr) * (1 - fxr) * (1 - fxr) * (1 / 6);
          bxw[1] = (3 * fx3 - 6 * fx2 + 4) * (1 / 6);
          bxw[2] = (-3 * fx3 + 3 * fx2 + 3 * fxr + 1) * (1 / 6);
          bxw[3] = fx3 * (1 / 6);
          byw[0] = (1 - fyr) * (1 - fyr) * (1 - fyr) * (1 / 6);
          byw[1] = (3 * fy3 - 6 * fy2 + 4) * (1 / 6);
          byw[2] = (-3 * fy3 + 3 * fy2 + 3 * fyr + 1) * (1 / 6);
          byw[3] = fy3 * (1 / 6);
          let nt = 0;
          for (let ty = 0; ty < 4; ty++) {
            let yy = iy - 1 + ty; if (yy < 0) yy = 0; else if (yy >= MAP_HEIGHT) yy = MAP_HEIGHT - 1;
            const row = yy * MAP_WIDTH;
            for (let tx = 0; tx < 4; tx++) {
              let xx = ix - 1 + tx; if (xx < 0) xx = 0; else if (xx >= MAP_WIDTH) xx = MAP_WIDTH - 1;
              const j = row + xx;
              const c = land[j] ? owner[j] : 256;
              const w = bxw[tx] * byw[ty] * 0.5;
              if (w > 0) { if (acc[c] === 0) touched[nt++] = c; acc[c] += w; }
            }
          }
          const c00 = l00 ? o00 : 256; const c10 = l10 ? o10 : 256; const c01 = l01 ? o01 : 256; const c11 = l11 ? o11 : 256;
          if (w00 > 0) { if (acc[c00] === 0) touched[nt++] = c00; acc[c00] += w00 * 0.5; }
          if (w10 > 0) { if (acc[c10] === 0) touched[nt++] = c10; acc[c10] += w10 * 0.5; }
          if (w01 > 0) { if (acc[c01] === 0) touched[nt++] = c01; acc[c01] += w01 * 0.5; }
          if (w11 > 0) { if (acc[c11] === 0) touched[nt++] = c11; acc[c11] += w11 * 0.5; }
          L = 1 - acc[256];
          if (doRim) O = acc[me];
          for (let k = 0; k < nt; k++) {
            const c = touched[k];
            if (c < 256) {
              const sw = acc[c];
              if (sw > wA) { cB = cA; wB = wA; cA = c; wA = sw; } else if (sw > wB) { cB = c; wB = sw; }
            }
            acc[c] = 0;
          }
          if (L < 0) L = 0;
        }

        // ---- Kendi halkam: yumuşatılmış sahiplik alanından (O) ----
        if (doRim) {
          let ra = 0;
          if (O > 0.03 && O < 0.97) {
            const dd = Math.abs(O - 0.5);
            const crisp = 1 - ss(0.05, 0.2, dd);
            const glow = 0.4 * (1 - ss(0.12, 0.5, dd));
            ra = crisp * 0.96 > glow ? crisp * 0.96 : glow;
          }
          br[idx] = ra > 0.01 ? ((((ra * 255) | 0) << 24) | (OWN_RIM_B << 16) | (OWN_RIM_G << 8) | OWN_RIM_R) : 0;
        } else br[idx] = 0;
        if (rimOnly) continue;

        if (L <= lo) { bl[idx] = 0; continue; }
        const cover = ss(lo, hi, L);
        const inv = 1 / L;
        // Renk için kara ağırlıkları (+0,02 payı: bilinear ağırlığı ~0 olan kenar pikselinde de en yakın kara rengi kullanılır)
        const lw00 = l00 * (w00 + 0.02);
        const lw10 = l10 * (w10 + 0.02);
        const lw01 = l01 * (w01 + 0.02);
        const lw11 = l11 * (w11 + 0.02);
        const invc = 1 / (lw00 + lw10 + lw01 + lw11);

        // ---- Arazi taban rengi (kara karolarının bilinear ortalaması) ----
        const j00 = i00 * 3; const j10 = i10 * 3; const j01 = i01 * 3; const j11 = i11 * 3;
        const baseR = (baseRGB[j00] * lw00 + baseRGB[j10] * lw10 + baseRGB[j01] * lw01 + baseRGB[j11] * lw11) *invc;
        const baseG = (baseRGB[j00 + 1] * lw00 + baseRGB[j10 + 1] * lw10 + baseRGB[j01 + 1] * lw01 + baseRGB[j11 + 1] * lw11) *invc;
        const baseB = (baseRGB[j00 + 2] * lw00 + baseRGB[j10 + 2] * lw10 + baseRGB[j01 + 2] * lw01 + baseRGB[j11 + 2] * lw11) *invc;
        const pf = (patF[i00] * lw00 + patF[i10] * lw10 + patF[i01] * lw01 + patF[i11] * lw11) *invc;

        // sınıf A rengi
        let rA = baseR; let gA = baseG; let bA = baseB;
        if (cA > 0) {
          rA += (ownerRGB[cA * 3] - rA) * OWN_MIX;
          gA += (ownerRGB[cA * 3 + 1] - gA) * OWN_MIX;
          bA += (ownerRGB[cA * 3 + 2] - bA) * OWN_MIX;
          if (patOwner[cA]) {
            const pmA = patStrong[cA] ? PATTERN_MIX_A11Y : PATTERN_MIX;
            if (pf > 0) { rA += (255 - rA) * pmA * pf; gA += (255 - gA) * pmA * pf; bA += (255 - bA) * pmA * pf; } else if (pf < 0) { const q = 1 + pmA * pf; rA *= q; gA *= q; bA *= q; }
          }
        }
        let r = rA; let g = gA; let b = bA;
        let m = 1; // baskın - ikinci ağırlık farkı (sınıf sınırına uzaklık ölçüsü)
        if (cB >= 0 && wB > 0) {
          let rB = baseR; let gB = baseG; let bB = baseB;
          if (cB > 0) {
            rB += (ownerRGB[cB * 3] - rB) * OWN_MIX;
            gB += (ownerRGB[cB * 3 + 1] - gB) * OWN_MIX;
            bB += (ownerRGB[cB * 3 + 2] - bB) * OWN_MIX;
            if (patOwner[cB]) {
              const pmB = patStrong[cB] ? PATTERN_MIX_A11Y : PATTERN_MIX;
              if (pf > 0) { rB += (255 - rB) * pmB * pf; gB += (255 - gB) * pmB * pf; bB += (255 - bB) * pmB * pf; } else if (pf < 0) { const q = 1 + pmB * pf; rB *= q; gB *= q; bB *= q; }
            }
          }
          const t = wA / (wA + wB);
          const blend = ss(0.38, 0.62, t);        // boyanın yumuşak geçişi
          r = rB + (rA - rB) * blend;
          g = gB + (gA - gB) * blend;
          b = bB + (bA - bB) * blend;
          m = (wA - wB) * inv;
        }

        // ---- Doku: kamuflaj lekeleri + tane + biyom ----
        const own = cA > 0 ? 1 : 0.5;
        const dk = ss(0.56, 0.66, camoA[idx] * (1 / 255));
        const lt = ss(0.58, 0.68, camoB[idx] * (1 / 255));
        const gr = grain[((py & 127) << 7) | (px & 127)] * (1 / 127);
        const nz = detail[idx] * (1 / 255) - 0.5;
        let mult = 1 - 0.22 * own * dk + 0.14 * own * lt + gr * 0.04 + nz * 0.06;
        let dW = 0; let mW = 0; let fW = 0; let pW = 0;
        const b00 = bio[i00]; const b10 = bio[i10]; const b01 = bio[i01]; const b11 = bio[i11];
        if (b00 === 2) dW += lw00; else if (b00 === 3) mW += lw00; else if (b00 === 1) fW += lw00; else if (b00 === 4) pW += lw00;
        if (b10 === 2) dW += lw10; else if (b10 === 3) mW += lw10; else if (b10 === 1) fW += lw10; else if (b10 === 4) pW += lw10;
        if (b01 === 2) dW += lw01; else if (b01 === 3) mW += lw01; else if (b01 === 1) fW += lw01; else if (b01 === 4) pW += lw01;
        if (b11 === 2) dW += lw11; else if (b11 === 3) mW += lw11; else if (b11 === 1) fW += lw11; else if (b11 === 4) pW += lw11;
        dW *= invc; mW *= invc; fW *= invc; pW *= invc;
        // Revizyon D 4-B: sahipli karoda biyom dokusu (yalnız parlaklık çarpanı; renk OWN_MIX ile aynı) OWN_TEX_BOOST kat güçlenir
        const bt = cA > 0 ? OWN_TEX_BOOST : 1;
        if (dW > 0.02) mult += bt * dW * 0.05 * Math.sin((v * 2.6 + nz * 6) * Math.PI);   // kumul dalgaları
        if (mW > 0.02) mult += bt * mW * nz * 0.3;                                        // dağ yüzeyi
        if (fW > 0.02) mult += bt * fW * (nz * 0.14 - 0.015);                             // orman benekleri (düşük kontrast)
        if (pW > 0.02) mult += bt * pW * (nz * 0.12 + 0.01 * Math.sin((u * 1.7 + nz * 4) * Math.PI)); // kar: hafif rüzgâr izi

        // ---- İç gölge: kıyıda ve bölge kenarında; kıyıda ıslak kum parıltısı ----
        const ev = ((edge[i00] * lw00 + edge[i10] * lw10 + edge[i01] * lw01 + edge[i11] * lw11) * invc) * (1 / 64);
        const shadow = 0.34 * ss(0, 0.36, ev) + 0.2 * (1 - ss(0.5, 0.92, L));
        mult *= 1 - shadow * 0.55;
        r *= mult; g *= mult; b *= mult;

        // ---- Revizyon 54: KALICI BOMBA İZİ (yanık / yara). Mat is + kömür; sahip boyasıyla karışır (alttaki renk görünür kalır).
        //      Yalnızca izli karolara yakın piksellerde çalışır (dört karo da temizse tek karşılaştırma).
        const sk00 = scarA[i00]; const sk10 = scarA[i10]; const sk01 = scarA[i01]; const sk11 = scarA[i11];
        if ((sk00 | sk10 | sk01 | sk11) !== 0) {
          const sv = (sk00 * lw00 + sk10 * lw10 + sk01 * lw01 + sk11 * lw11) * invc;
          const raw = sv + nz * 0.55 + (dk - 0.35) * 0.18;      // düzensiz kenar (gürültüyle bozulur)
          const blot = ss(0.3, 0.66, raw);
          if (blot > 0.01) {
            const crackBand = 1 - ss(0, 0.04, Math.abs(camoB[idx] * (1 / 255) - 0.5)); // ince çatlak çizgileri
            const scorch = ss(0.08, 0.3, raw) * (1 - ss(0.4, 0.62, raw));             // kenarda kızarmış toprak halkası
            const soot = blot * (0.7 + 0.1 * gr);
            r += (34 - r) * soot; g += (29 - g) * soot; b += (26 - b) * soot;         // kömür
            const ck = crackBand * blot * 0.4;
            r -= r * ck; g -= g * ck; b -= b * ck;                                    // çatlak: daha koyu
            const ash = (gr > 0.55 ? (gr - 0.55) * 0.5 : 0) * blot;                  // seyrek kül tanesi
            r += (150 - r) * ash; g += (144 - g) * ash; b += (136 - b) * ash;
            const sc = scorch * 0.2;
            r += (92 - r) * sc; g += (56 - g) * sc; b += (34 - b) * sc;               // mat pas / yanık kahve (parlama yok)
          }
        }
        // ---- Revizyon 75: KENDİ BÖLGEM: çok hafif çapraz tarama (%7 koyulaşma, 2 / 11 piksel). Renk körlüğünde / orman üstünde bölgem renkten bağımsız okunur.
        if (me > 0 && cA === me && ((px + py) % 11) < 2) { r -= r * 0.07; g -= g * 0.07; b -= b * 0.07; }
        const wet = 1 - ss(0, 0.13, Math.abs(L - 0.58));
        if (wet > 0) { const q = 0.26 * wet; r += (255 - r) * q; g += (255 - g) * q; b += (255 - b) * q; }

        // ---- Sahipli bölgenin mat sınır çizgisi (karo kenarından değil, marjdan) ----
        if (cA > 0 && cB >= 0 && wB > 0) {
          const line = 0.95 * (1 - ss(0.1, 0.3, m)) + 0.26 * (1 - ss(0.3, 0.9, m));
          if (line > 0.01) {
            const q = line * bcA[cA];
            r += (bcR[cA] - r) * q; g += (bcG[cA] - g) * q; b += (bcB[cA] - b) * q;
          }
        }

        bl[idx] = (((cover * 255) | 0) << 24) | ((clamp255(b) | 0) << 16) | ((clamp255(g) | 0) << 8) | (clamp255(r) | 0);
      }
    }
    this._touch('land', px0, py0, px1, py1);
    this._touch('rim', px0, py0, px1, py1);
  }
}

function nowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

// ---------------------------------------------------------------------
// MapRenderer: Phaser yapıştırıcısı
// ---------------------------------------------------------------------
const KEYS = Object.freeze({
  water: 'vantage-map-water',
  foam: 'vantage-map-foam',
  land: 'vantage-map-land',
  rim: 'vantage-map-rim',
});
const DEPTH = Object.freeze({ water: 0, foam: 0.02, land: 0.05, rim: 0.35 });
const LAYERS = ['water', 'foam', 'land', 'rim'];

export class MapRenderer {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../systems/Map.js').GameMap} map
   * @param {(obj:any, depth:number)=>any} addWorld  Nesneyi dünya katmanına koyar
   * @param {{ table?: object }} [opts]
   */
  constructor(scene, map, addWorld, opts = {}) {
    this.scene = scene;
    this.map = map;
    this.addWorld = addWorld;
    this.images = {};
    this.keys = [];
    this.ctx = {};
    this.tex = {};
    this.imageData = {};
    const buffers = {};
    const tm = scene.textures;
    for (const layer of LAYERS) {
      const key = KEYS[layer];
      if (tm.exists(key)) tm.remove(key);
      const tex = tm.createCanvas(key, PW, PH);
      this.keys.push(key);
      const ctx = tex.getContext();
      const id = ctx.createImageData(PW, PH);
      buffers[layer] = new Uint32Array(id.data.buffer);
      this.tex[layer] = tex;
      this.ctx[layer] = ctx;
      this.imageData[layer] = id;
      if (tex.setFilter) tex.setFilter(1); // LINEAR (Phaser.Textures.FilterMode.LINEAR)
      const img = addWorld(scene.add.image(0, 0, key).setOrigin(0, 0).setScale(TILE / R), DEPTH[layer]);
      this.images[layer] = img;
    }
    this.painter = new MapPainter(map, { table: opts.table || null, buffers });
    this.images = Object.freeze(this.images);

    this._detail = 2;
    this._lastRefresh = { water: -1e9, foam: -1e9, land: -1e9, rim: -1e9 };
    this._focusCx = 0;
    this._focusCy = 0;
    this._ownFlashUntil = 0;
    this._lastFoam = -1e9;
    this._foamStatic = false;
    this._budgetBoostUntil = 0;
    this.stats = { frames: 0, uploads: 0, chunksDrawn: 0, lastStepMs: 0 };
  }

  // ------------------------------ girdiler ------------------------------
  setTerrainTable(table) { this.painter.setTerrainTable(table); }

  /** Oyuncu renkleri + tüm bölgeyi yeniden boya (snapshot / maç başı). */
  paintAll(ownerRGB) {
    this.painter.setOwnerColors(ownerRGB);
    this.painter.markAll();
  }

  /** Sahipliği değişen karolar (yalnızca etkilenen parçalar kuyruğa girer). */
  paintTiles(list, ownerRGB) {
    if (ownerRGB) this.painter.setOwnerColors(ownerRGB);
    this.painter.markTiles(list);
  }

  setBorderOverrides(map) { return this.painter.setBorderOverrides(map); }
  setPatterns(arr) { return this.painter.setPatterns(arr); }

  setOwnOwner(owner) {
    const o = owner | 0;
    this.painter.setOwnOwner(o);
    this.images.rim.setVisible(o > 0);
  }

  /** "Üssüme Dön" sonrası halka ms boyunca hızlı yanıp söner. */
  flashOwn(now, ms = 2000) { this._ownFlashUntil = now + ms; }

  /** Kamera merkezi (karo): kuyruk görünen parçalardan başlar. */
  setFocusTile(tx, ty) {
    this._focusCx = Math.max(0, Math.min(CHUNKS_X - 1, Math.floor(tx / CH)));
    this._focusCy = Math.max(0, Math.min(CHUNKS_Y - 1, Math.floor(ty / CH)));
  }

  /** Bir süre daha yüksek zaman bütçesi (sahne açılışı). */
  boostBudget(now, ms = 900) { this._budgetBoostUntil = now + ms; }

  /** 0 = yalnızca bölgeler (köpük gizli), 1 = + köpük, 2 = tam. */
  setDetail(level) {
    const l = Math.max(0, Math.min(2, level | 0));
    if (l === this._detail) return;
    this._detail = l;
    this.images.foam.setVisible(l >= 1);
  }

  getDetail() { return this._detail; }

  // ------------------------------ kare güncellemesi ------------------------------
  _budgetMs(now) {
    const base = runtime.profile.mapBudgetMs || 5;
    return now < this._budgetBoostUntil ? Math.max(base, 14) : base;
  }

  _upload(layer, now) {
    const r = this.painter.takeRect(layer);
    if (!r) return;
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    this.ctx[layer].putImageData(this.imageData[layer], 0, 0, r.x0, r.y0, w, h);
    this.tex[layer].refresh();
    this._lastRefresh[layer] = now;
    this.stats.uploads++;
  }

  update(now) {
    this.stats.frames++;
    const p = this.painter;
    if (p.hasWork()) {
      const t0 = nowMs();
      this.stats.chunksDrawn += p.step(this._budgetMs(now), this._focusCx, this._focusCy);
      this.stats.lastStepMs = nowMs() - t0;
    }
    // Tuval yüklemesi kısıtlı: statik katmanlar bitince bir kez, dinamikler aralıkla
    const gap = runtime.profile.borderRefreshMs || 130;
    for (const layer of LAYERS) {
      if (!p.rects[layer]) continue;
      const staticLayer = layer === 'water' || layer === 'foam';
      if (staticLayer ? (!p.hasWork() || now - this._lastRefresh[layer] >= 400) : now - this._lastRefresh[layer] >= gap) this._upload(layer, now);
    }

    // Köpük nabzı (0 = statik)
    if (this._detail >= 1) {
      const fg = runtime.profile.foamPulseMs;
      if (fg === 0) {
        if (!this._foamStatic) { this.images.foam.setAlpha(0.85); this._foamStatic = true; }
      } else {
        this._foamStatic = false;
        if (now - this._lastFoam >= fg) {
          this._lastFoam = now;
          this.images.foam.setAlpha(0.72 + 0.28 * Math.sin(now / 900));
        }
      }
    }
    // Kendi halkam: yalnızca saydamlık nabzı (yeniden boyama yok)
    if (p.ownOwner > 0) {
      const flashing = now < this._ownFlashUntil;
      const a = flashing ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now / 90)) : 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(now / 420));
      this.images.rim.setAlpha(a);
    }
  }

  /** Testler / ilk kurulum: kuyruğun tamamını boyar ve tüm katmanları yükler. */
  flush(now = 0) {
    this.painter.flush(this._focusCx, this._focusCy);
    for (const layer of LAYERS) this._upload(layer, now);
  }

  destroy() {
    for (const layer of LAYERS) {
      const img = this.images[layer];
      if (img && img.destroy) img.destroy();
    }
    const tm = this.scene && this.scene.textures;
    if (tm) for (const key of this.keys) if (tm.exists(key)) tm.remove(key);
    this.keys = [];
    this.painter = null;
  }
}
