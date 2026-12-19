// =====================================================================
// VANTAGE: World PvP - server/interest.js
// KARO DELTASI YÖNLENDİRİCİ (chunk / ilgi alanı sistemi)
//
// Harita 16x16'lık parçalara (chunk) bölünür. Bir oyuncunun İLGİ ALANI =
// sahip olduğu parçalar + etraflarındaki 1 parça. Karo/bina değişikliği:
//   - ilgi alanındaysa  -> ANINDA (her tick) o oyuncuya gider,
//   - ilgi alanı dışındaysa -> birleştirilmiş (aynı karonun son hali) toplu
//     paket olarak farFlushTicks'te bir gider (harita/liderlik tablosu
//     tutarlı kalsın diye; ağ yükü çok daha az).
// İlgi alanı büyüdüğünde yeni parçaların GÜNCEL hali bir kerelik gönderilir.
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, MAP_SIZE } from '../js/systems/Map.js';

export const CHUNK = Object.freeze({ size: 16, radius: 1, farFlushTicks: 20 });

const CX = Math.ceil(MAP_WIDTH / CHUNK.size);
const CY = Math.ceil(MAP_HEIGHT / CHUNK.size);
export const CHUNK_COUNT = CX * CY;

const CHUNK_OF = new Uint16Array(MAP_SIZE); // Revizyon E: 600x240 = 570 parça (> 255)
const TILES_OF = Array.from({ length: CHUNK_COUNT }, () => []);
for (let i = 0; i < MAP_SIZE; i++) {
  const c = Math.floor((i / MAP_WIDTH) / CHUNK.size) * CX + Math.floor((i % MAP_WIDTH) / CHUNK.size);
  CHUNK_OF[i] = c;
  TILES_OF[c].push(i);
}
export const chunkOfTile = (tile) => CHUNK_OF[tile];

export class DeltaRouter {
  constructor(map) {
    this.map = map;
    /** @type {Map<string,{id:string, owner:number, interest:Uint8Array}>} */
    this.viewers = new Map();
    this.dirty = new Set();
    this.ticksSinceFlush = 0;
  }

  /** Oyuncuyu ekle / güncel sahip kimliğiyle sıfırla (snapshot gönderildikten sonra çağır). */
  addViewer(id, owner) {
    this.viewers.set(id, { id, owner, interest: this._computeInterest(owner) });
  }

  removeViewer(id) { this.viewers.delete(id); }

  /** Viewer id'si değişti (yeniden bağlanma: yeni socket). */
  renameViewer(oldId, newId) {
    const v = this.viewers.get(oldId);
    if (!v) return;
    this.viewers.delete(oldId);
    v.id = newId;
    this.viewers.set(newId, v);
  }

  _occupancy(owners) {
    const occ = new Map();
    for (const o of owners) occ.set(o, new Uint8Array(CHUNK_COUNT));
    const owner = this.map.owner;
    for (let i = 0; i < MAP_SIZE; i++) {
      const o = owner[i];
      if (o === 0) continue;
      const a = occ.get(o);
      if (a) a[CHUNK_OF[i]] = 1;
    }
    return occ;
  }

  _dilate(occ) {
    const out = new Uint8Array(CHUNK_COUNT);
    for (let c = 0; c < CHUNK_COUNT; c++) {
      if (!occ[c]) continue;
      const cx = c % CX;
      const cy = (c / CX) | 0;
      for (let dy = -CHUNK.radius; dy <= CHUNK.radius; dy++) {
        for (let dx = -CHUNK.radius; dx <= CHUNK.radius; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && y >= 0 && x < CX && y < CY) out[y * CX + x] = 1;
        }
      }
    }
    return out;
  }

  /**
   * İlgi alanı = toprağın parçaları + 1 halka. Toprağı OLMAYAN izleyici (elenmiş oyuncu)
   * tüm haritayı görür: İZLE modunda her değişiklik anında gelir (sadece o oyuncuya).
   */
  _interestFrom(occ) {
    const next = this._dilate(occ);
    for (let c = 0; c < CHUNK_COUNT; c++) if (occ[c]) return next;
    next.fill(1);
    return next;
  }

  _computeInterest(owner) {
    return this._interestFrom(this._occupancy([owner]).get(owner));
  }

  /**
   * Bir tick'in değişikliklerini yönlendirir.
   * @param {number[]} tiles      [tile, owner, ...]
   * @param {number[]} buildings  [kök karo, kod (0 = yıkıldı), ...]
   * @param {number[]} [ruins]    [karo, bitiş ms, ...] yeni bomba kraterleri
   * @param {number} [now]        oyun zamanı (ms): yeni ilgi alanı parçalarındaki aktif kraterler için
   * @returns {Map<string,{tiles:number[], buildings:number[], ruins:number[]}>} oyuncu id -> paket
   */
  route(tiles, buildings, ruins = [], now = 0) {
    const out = new Map();
    this.ticksSinceFlush++;
    const flush = this.ticksSinceFlush >= CHUNK.farFlushTicks;
    const changed = tiles.length > 0 || buildings.length > 0 || ruins.length > 0;
    if (!changed && !flush) return out;

    for (let i = 0; i < tiles.length; i += 2) this.dirty.add(tiles[i]);
    for (let i = 0; i < buildings.length; i += 2) this.dirty.add(buildings[i]);

    // İlgi alanlarını yenile (sahiplik değiştiyse)
    const newlyInterested = new Map(); // viewerId -> chunk[]
    if (changed && this.viewers.size > 0) {
      const occ = this._occupancy([...this.viewers.values()].map((v) => v.owner));
      for (const v of this.viewers.values()) {
        const next = this._interestFrom(occ.get(v.owner));
        const fresh = [];
        for (let c = 0; c < CHUNK_COUNT; c++) if (next[c] && !v.interest[c]) fresh.push(c);
        v.interest = next;
        if (fresh.length) newlyInterested.set(v.id, fresh);
      }
    }

    const map = this.map;
    for (const v of this.viewers.values()) {
      const t = [];
      const b = [];
      const r = [];
      // 1) Anlık: ilgi alanındaki değişiklikler
      for (let i = 0; i < tiles.length; i += 2) {
        if (v.interest[CHUNK_OF[tiles[i]]]) t.push(tiles[i], tiles[i + 1]);
      }
      for (let i = 0; i < buildings.length; i += 2) {
        if (v.interest[CHUNK_OF[buildings[i]]]) b.push(buildings[i], buildings[i + 1]);
      }
      for (let i = 0; i < ruins.length; i += 2) {
        if (v.interest[CHUNK_OF[ruins[i]]]) r.push(ruins[i], ruins[i + 1]);
      }
      // 2) Yeni ilgi alanı parçalarının güncel hali (tam parça)
      const fresh = newlyInterested.get(v.id);
      if (fresh) {
        for (const c of fresh) {
          for (const tile of TILES_OF[c]) {
            t.push(tile, map.owner[tile]);
            // Yalnızca bina KÖKLERİ gönderilir (çok karolu bina / yığın tek kayıttır); değer = kod | ((yığın sayısı-1)<<3)
            if (map.building[tile] !== 0 && map.root[tile] === tile + 1) b.push(tile, map.packedAt(tile));
            if (map.ruinUntil[tile] > now) r.push(tile, map.ruinUntil[tile]);
          }
        }
      }
      // 3) Uzak değişiklikler: birleştirilmiş toplu paket
      if (flush) {
        for (const tile of this.dirty) {
          if (v.interest[CHUNK_OF[tile]]) continue;
          t.push(tile, map.owner[tile]);
          // Kök karo: güncel kod + yığın sayısı (0 = yıkıldı); kök olmayan bina karoları atlanır
          if (map.building[tile] === 0) b.push(tile, 0);
          else if (map.root[tile] === tile + 1) b.push(tile, map.packedAt(tile));
        }
      }
      if (t.length || b.length || r.length) out.set(v.id, { tiles: t, buildings: b, ruins: r });
    }

    if (flush) {
      this.dirty.clear();
      this.ticksSinceFlush = 0;
    }
    return out;
  }
}
