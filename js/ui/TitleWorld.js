// =====================================================================
// VANTAGE: World PvP - js/ui/TitleWorld.js
// GİRİŞ EKRANININ CANLI ARKA PLANI (Revizyon 37): oyunun KENDİ dünya haritası, yavaşça kayan bir kamerayla;
// birkaç renkli bölge sahipsiz topraklara doğru yavaşça büyür. Araştırmanın sonucu: bu türün (fetih / strateji) en iyi
// giriş ekranları oyunun kendisini vitrine koyar; oyuncu "bu ne oyunu" sorusunun cevabını yazı okumadan görür.
//
// Tamamen GÖRSELDİR: kendi özel GameMap'ini kullanır (ClientWorld.map'e dokunmaz), sunucu ile hiçbir bağı yoktur.
//
//   pickSeeds(map, count, rnd, minDist)      : bölge başlangıç karoları (kara, çevresi kara, birbirinden uzak)
//   TerritoryGrowth                          : rastgele sınır genişlemesi (organik lekeler), step(n) -> değişen karolar
//   driftAt(t, W, H)                         : kamera kayması { zoom, x, y } (harita ekranı HER ZAMAN kaplar)
//   TitleWorld                               : Phaser yapıştırıcısı (MapRenderer + büyüme + kayma + yok etme)
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, TERRAIN, GameMap } from '../systems/Map.js';
import { MapRenderer, TILE } from './MapRenderer.js';
import { THEME, TERRAIN_COLORS } from './Theme.js';
import { PLAYER_COLORS } from '../config.js';
import { runtime } from './UiRuntime.js';

export const WORLD_W = MAP_WIDTH * TILE;
export const WORLD_H = MAP_HEIGHT * TILE;

/** Başlık haritasının bölge sayısı ve her bölgenin en çok alacağı karo. */
export const TITLE_FACTIONS = 7;
export const TITLE_CAP = 1500;
/** Bölge başına saniyede yaklaşık kaç karo büyür (düşük hızlı, sakin). */
export const TITLE_RATE = 26;
/** Büyüme paketlerinin aralığı (ms): harita bu aralıkla boyanır (her pakette birkaç parça kirlenir). */
export const TITLE_TICK_MS = 260;

// Renkler oyunun oyuncu paletinden (mat, askeri): oyun içindekiyle AYNI görünür
const FACTION_SLOTS = Object.freeze([0, 4, 2, 9, 10, 11, 3]);
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function lcg(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const isLandTile = (map, i) => map.terrain[i] === TERRAIN.PLAIN || map.terrain[i] === TERRAIN.HIGHLAND;

/** Bir karonun 4 komşusunun hepsi kara mı (kıyıdan biraz içeride başla). */
function inlandTile(map, x, y) {
  if (x < 2 || y < 2 || x >= MAP_WIDTH - 2 || y >= MAP_HEIGHT - 2) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!isLandTile(map, (y + dy) * MAP_WIDTH + (x + dx))) return false;
    }
  }
  return true;
}

/**
 * Bölge başlangıç karoları: iç kara, birbirinden en az minDist karo uzak. Belirleyicidir (aynı rnd = aynı sonuç).
 * Yeterli yer yoksa bulabildiği kadarını döndürür.
 */
export function pickSeeds(map, count = TITLE_FACTIONS, rnd = lcg(11), minDist = 26) {
  const out = [];
  let tries = 0;
  while (out.length < count && tries < 6000) {
    tries++;
    const x = Math.floor(rnd() * MAP_WIDTH);
    const y = Math.floor(rnd() * MAP_HEIGHT);
    if (!inlandTile(map, x, y)) continue;
    const md = tries > 3000 ? minDist * 0.6 : minDist;
    let far = true;
    for (const s of out) {
      if (Math.hypot(s.x - x, s.y - y) < md) { far = false; break; }
    }
    if (far) out.push({ x, y, tile: y * MAP_WIDTH + x });
  }
  return out;
}

const DIRS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);

/**
 * Rastgele sınır büyümesi. Her bölgenin bir "sınır listesi" vardır; her adımda listeden RASTGELE bir karo çekilir ve
 * sahipsiz kara komşuları sahiplenilir (Eden modeli: yuvarlak, organik lekeler). Bir bölge cap karoya ulaşınca durur.
 * Yalnızca verilen haritanın `owner` dizisini yazar (özel başlık haritası).
 */
export class TerritoryGrowth {
  /**
   * @param {GameMap} map
   * @param {{seeds?: Array<{tile:number}>, cap?: number, seed?: number}} [opts]
   */
  constructor(map, opts = {}) {
    this.map = map;
    this.rnd = lcg(opts.seed ?? 29);
    this.cap = opts.cap ?? TITLE_CAP;
    const seeds = opts.seeds || pickSeeds(map, TITLE_FACTIONS, lcg((opts.seed ?? 29) + 7));
    this.factions = seeds.map((s, i) => ({ owner: i + 1, frontier: [s.tile], count: 0 }));
    this.initial = [];
    for (const f of this.factions) {
      const t = f.frontier[0];
      if (map.owner[t] === 0) { map.owner[t] = f.owner; f.count++; this.initial.push(t); }
    }
  }

  get done() {
    return this.factions.every((f) => f.count >= this.cap || f.frontier.length === 0);
  }

  get total() {
    let n = 0;
    for (const f of this.factions) n += f.count;
    return n;
  }

  /** Her bölge için en çok perFaction karo ekler. Değişen karoların listesini döndürür. */
  step(perFaction) {
    const map = this.map;
    const changed = [];
    for (const f of this.factions) {
      let n = perFaction;
      while (n > 0 && f.count < this.cap && f.frontier.length > 0) {
        const k = Math.floor(this.rnd() * f.frontier.length);
        const t = f.frontier[k];
        f.frontier[k] = f.frontier[f.frontier.length - 1];
        f.frontier.pop();
        const x = t % MAP_WIDTH;
        const y = (t / MAP_WIDTH) | 0;
        let claimedAny = false;
        for (const [dx, dy] of DIRS) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= MAP_WIDTH || ny >= MAP_HEIGHT) continue;
          const ni = ny * MAP_WIDTH + nx;
          if (map.owner[ni] !== 0 || !isLandTile(map, ni)) continue;
          if (f.count >= this.cap) break;
          map.owner[ni] = f.owner;
          f.count++;
          f.frontier.push(ni);
          changed.push(ni);
          claimedAny = true;
          n--;
        }
        // Henüz boş komşusu olan karo sınırda kalsın (tek karoda birden çok komşu varsa yarısı sonraya)
        if (claimedAny) f.frontier.push(t);
      }
    }
    return changed;
  }
}

/**
 * Kamera kayması. zoom: haritanın ekranı HER ZAMAN kaplayacağı en küçük ölçek x 1.22 (kenarlarda boşluk görünmez),
 * üstüne çok yavaş nefes alan bir yakınlaşma. x / y: görüntülerin sol üst köşesi (ekran px, <= 0).
 * t: ms. Sonuç t'ye göre sürekli ve yumuşaktır (sinüs); hareket en çok ~25 px/sn (çok yavaş).
 */
export function driftAt(t, W, H) {
  const base = Math.max(W / WORLD_W, H / WORLD_H) * 1.22;
  const zoom = base * (1 + 0.04 * Math.sin(t / 21000));
  const rangeX = Math.max(0, WORLD_W * zoom - W);
  const rangeY = Math.max(0, WORLD_H * zoom - H);
  const fx = 0.5 + 0.5 * 0.82 * Math.sin(t / 24000 + 1.3);
  const fy = 0.5 + 0.5 * 0.7 * Math.sin(t / 31000);
  return { zoom, x: -rangeX * fx, y: -rangeY * fy };
}

/** Başlık haritasının arazi renk tablosu (oyundaki varsayılanla aynı). */
function terrainTable() {
  return {
    [TERRAIN.WATER]: TERRAIN_COLORS.water,
    [TERRAIN.PLAIN]: TERRAIN_COLORS.plain,
    [TERRAIN.HIGHLAND]: TERRAIN_COLORS.highland,
    [TERRAIN.STRAIT]: TERRAIN_COLORS.strait,
    shallow: TERRAIN_COLORS.waterShallow,
    depthTiles: THEME.waterDepthTiles,
    shore: TERRAIN_COLORS.shore,
    shoreMix: THEME.shoreMix,
  };
}

export class TitleWorld {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ depth?: number }} [opts]  depth: görüntü katmanlarının taban derinliği (varsayılan 0)
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.baseDepth = opts.depth ?? 0;
    this.map = GameMap.createWorld();
    this.rgb = new Uint8Array(256 * 3).fill(150);
    this.growth = new TerritoryGrowth(this.map);
    this.growth.factions.forEach((f, i) => {
      const c = hexRgb(PLAYER_COLORS[FACTION_SLOTS[i % FACTION_SLOTS.length]]);
      this.rgb[f.owner * 3] = c[0];
      this.rgb[f.owner * 3 + 1] = c[1];
      this.rgb[f.owner * 3 + 2] = c[2];
    });
    this.renderer = new MapRenderer(scene, this.map, (obj, depth) => { obj.setDepth(this.baseDepth + depth); return obj; }, { table: terrainTable() });
    this.renderer.setDetail(Math.min(2, runtime.profile.mapMaxDetail ?? 1));
    this.renderer.paintAll(this.rgb);
    this.renderer.paintTiles(this.growth.initial, this.rgb);
    this._acc = 0;
    this._t0 = null;
    this.W = 0;
    this.H = 0;
    this.drift = { zoom: 1, x: 0, y: 0 };
    this.destroyed = false;
  }

  /** Ekran boyutu değişince çağrılır. */
  resize(W, H) {
    if (this.destroyed) return;
    this.W = W;
    this.H = H;
    this._applyDrift(this._lastT || 0);
  }

  _applyDrift(t) {
    if (this.destroyed || !this.renderer || !this.W || !this.H) return;
    // "Hareketi azalt": kamera durur (yalnızca bölge büyümesi sürer)
    const calm = runtime.profile.uiAnim < 0.3;
    const d = driftAt(calm ? 0 : t, this.W, this.H);
    this.drift = d;
    const s = (TILE / 6) * d.zoom; // MapRenderer görüntüleri TILE / R ölçeğiyle başlar (R = 6)
    for (const k of ['water', 'foam', 'land', 'rim']) {
      const img = this.renderer.images[k];
      img.setPosition(d.x, d.y);
      img.setScale(s);
    }
    this.renderer.setFocusTile((-d.x + this.W / 2) / (TILE * d.zoom), (-d.y + this.H / 2) / (TILE * d.zoom));
  }

  /** Her kare: büyüme paketleri (TITLE_TICK_MS aralıkla), kamera kayması, bütçeli boyama. */
  update(now) {
    if (this.destroyed) return;
    if (this._t0 === null) { this._t0 = now; this.renderer.boostBudget(now, 1500); }
    const t = now - this._t0;
    this._lastT = t;
    if (!this.growth.done && now - this._acc >= TITLE_TICK_MS) {
      const dt = this._acc ? now - this._acc : TITLE_TICK_MS;
      this._acc = now;
      const per = Math.max(1, Math.round((TITLE_RATE * Math.min(dt, 600)) / 1000));
      const changed = this.growth.step(per);
      if (changed.length) this.renderer.paintTiles(changed, this.rgb);
    }
    this._applyDrift(t);
    this.renderer.update(now);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.renderer) this.renderer.destroy();
    this.renderer = null;
  }
}
