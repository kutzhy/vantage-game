// =====================================================================
// VANTAGE: World PvP - server/eventFilter.js
// Savaş olaylarını (combat:events) oyuncu bazında filtreler.
//
// Bir oyuncu bir olayı alır, eğer:
//   1) olay GLOBAL ise (eleme, ihanet, zafer), veya
//   2) oyuncu olaya TARAF ise (saldıran, savunan, müttefik, bomba mağduru), veya
//   3) olay, oyuncunun toprağının GÖRÜŞ ALANI içinde ise (karo olayları:
//      bomba, çıkarma) ya da bir cephe oyuncunun yakınında ise (saldırılar),
//   4) oyuncunun toprağı kalmadıysa (İZLİYOR): özel olmayan TÜM olaylar.
//
// Görüş alanı: oyuncunun toprağını çevreleyen kutu + viewMargin karo.
// (Sunucu kamerayı bilmez; kutu, kameranın göreceği alanı kabaca kapsar.)
// Diplomasi teklifleri/ittifaklar ÖZELDİR: sadece taraflara gider.
//
// ASKERİ İŞARET (emote) süzgeci (en alttaki emoteRecipients):
//   Bir işareti şunlar alır:
//     - gönderenin kendisi,
//     - gönderenle SINIR KOMŞUSU olanlar (toprakları 4 yönlü bitişik),
//     - kamerası gönderenin toprağından EN AZ BİR karoyu gören oyuncular
//       (istemci kamera kutusunu view:report ile bildirir).
//   Haritanın uzağındaki, komşu olmayan, gönderenin toprağını görmeyen oyuncu
//   işareti ALMAZ (hem ağ trafiği hem sürpriz gizliliği için).
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, MAP_SIZE } from '../js/systems/Map.js';

export const FILTER = Object.freeze({
  viewMargin: 24, // karo
});

const GLOBAL_TYPES = new Set(['eliminated', 'betrayal', 'match:win']);
const PRIVATE_TYPES = new Set([
  'alliance:proposed',
  'alliance:formed',
  'alliance:rejected',
  'alliance:expired',
]);
const OWNER_KEYS = ['attacker', 'target', 'a', 'b', 'from', 'to', 'traitor', 'victim', 'owner', 'winner', 'warOwner', 'raider'];
const TILE_KEYS = ['tile', 'toTile', 'fromTile', 'root', 'hitTile', 'stationTile'];
// Yalnızca hedeflenen oyuncuya giden olaylar ("FÜZE GELİYOR!" uyarısı; konumu görenlere ayrıca bomba:launch gider)
const TARGET_ONLY_TYPES = new Set(['bomb:warning']);

/** Her sahibin toprağını çevreleyen kutu. update() tek geçişte hepsini hesaplar. */
export class OwnerBounds {
  constructor(map) {
    this.map = map;
    this.minX = new Int16Array(256);
    this.maxX = new Int16Array(256);
    this.minY = new Int16Array(256);
    this.maxY = new Int16Array(256);
    this.update();
  }

  update() {
    this.minX.fill(32767);
    this.minY.fill(32767);
    this.maxX.fill(-1);
    this.maxY.fill(-1);
    const owner = this.map.owner;
    for (let i = 0; i < MAP_SIZE; i++) {
      const o = owner[i];
      if (o === 0) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      if (x < this.minX[o]) this.minX[o] = x;
      if (x > this.maxX[o]) this.maxX[o] = x;
      if (y < this.minY[o]) this.minY[o] = y;
      if (y > this.maxY[o]) this.maxY[o] = y;
    }
  }

  has(o) { return this.maxX[o] >= 0; }

  containsTile(o, tile, margin) {
    if (!this.has(o)) return false;
    const x = tile % MAP_WIDTH;
    const y = (tile / MAP_WIDTH) | 0;
    return (
      x >= this.minX[o] - margin && x <= this.maxX[o] + margin &&
      y >= this.minY[o] - margin && y <= this.maxY[o] + margin
    );
  }

  /** a'nın görüş kutusu ile b'nin toprak kutusu kesişiyor mu? */
  overlaps(a, b, margin) {
    if (!this.has(a) || !this.has(b)) return false;
    return !(
      this.minX[b] > this.maxX[a] + margin || this.maxX[b] < this.minX[a] - margin ||
      this.minY[b] > this.maxY[a] + margin || this.maxY[b] < this.minY[a] - margin
    );
  }
}

/** Olaya taraf olan sahipler (0 = sahipsiz hariç). */
export function involvedOwners(evt) {
  const out = [];
  for (const k of OWNER_KEYS) {
    const v = evt[k];
    if (Number.isInteger(v) && v > 0) out.push(v);
  }
  if (Array.isArray(evt.victims)) {
    for (const v of evt.victims) if (Number.isInteger(v) && v > 0) out.push(v);
  }
  return out;
}

export function eventTiles(evt) {
  const out = [];
  for (const k of TILE_KEYS) {
    const v = evt[k];
    if (Number.isInteger(v) && v >= 0) out.push(v);
  }
  return out;
}

/** Bu olayı `viewer` sahibine göndermeli miyiz? */
export function shouldReceive(evt, viewer, bounds, margin = FILTER.viewMargin) {
  if (GLOBAL_TYPES.has(evt.type)) return true;
  if (TARGET_ONLY_TYPES.has(evt.type)) return evt.target === viewer;

  const involved = involvedOwners(evt);
  if (involved.includes(viewer)) return true;
  if (PRIVATE_TYPES.has(evt.type)) return false;
  // Toprağı kalmamış izleyici (elenmiş oyuncu) haritadaki her savaşı / bombayı görür
  if (!bounds.has(viewer)) return true;

  for (const tile of eventTiles(evt)) {
    if (bounds.containsTile(viewer, tile, margin)) return true;
  }
  for (const o of involved) {
    if (bounds.overlaps(viewer, o, margin)) return true; // yakınımdaki cephe
  }
  return false;
}

export function filterEvents(events, viewer, bounds, margin = FILTER.viewMargin) {
  const out = [];
  for (const e of events) if (shouldReceive(e, viewer, bounds, margin)) out.push(e);
  return out;
}


// ---------------------------------------------------------------------
// ASKERİ İŞARET (emote) SÜZGECİ
// ---------------------------------------------------------------------
export const EMOTE_FILTER = Object.freeze({
  viewPad: 2, // karo: isim plakası / ikon, toprağın hemen üstüne taşar; kenardaki işaret de görülsün
});

/**
 * İstemcinin bildirdiği kamera kutusunu {x0,y0,x1,y1} TAM SAYI karo kutusuna çevirir.
 * Harita sınırlarına kırpılır; sayı olmayan / sonsuz / tamamen harita dışı ise null.
 * (Tüm haritayı gören bir kutu GEÇERLİDİR: en uzak yakınlaştırmada kamera gerçekten haritanın tamamını görür.)
 */
export function normalizeView(v) {
  if (!v || typeof v !== 'object') return null;
  const { x0, y0, x1, y1 } = v;
  if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) return null;
  const ax = Math.max(0, Math.floor(Math.min(x0, x1)));
  const bx = Math.min(MAP_WIDTH - 1, Math.ceil(Math.max(x0, x1)));
  const ay = Math.max(0, Math.floor(Math.min(y0, y1)));
  const by = Math.min(MAP_HEIGHT - 1, Math.ceil(Math.max(y0, y1)));
  if (ax > bx || ay > by) return null;
  return { x0: ax, y0: ay, x1: bx, y1: by };
}

/**
 * Bu işareti hangi oyuncular (sahip no) alır? SAF fonksiyon: ağ / zaman bilmez.
 * @param {{map:{owner:Uint8Array|Uint16Array}, sender:number,
 *          viewers:Array<{owner:number, view:({x0,y0,x1,y1}|null)}>, pad?:number}} a
 *   viewers = bağlı İNSAN oyuncular (gönderen dahil olabilir). view = normalizeView çıktısı veya null
 *   (kamera hiç bildirilmediyse yalnızca sınır komşuluğu kuralı geçerlidir).
 * @returns {number[]} alıcı sahip numaraları (gönderen varsa ilk sırada, tekrarsız). Gönderenin toprağı
 *          kalmadıysa (elenmiş) boş dizi: elenen oyuncu işaret gönderemez.
 */
export function emoteRecipients({ map, sender, viewers, pad = EMOTE_FILTER.viewPad }) {
  const owner = map.owner;
  const W = MAP_WIDTH;
  const H = MAP_HEIGHT;
  const neighbours = new Set();
  const seeing = new Set();
  const cams = [];
  for (const v of viewers) {
    if (v.owner !== sender && v.view) cams.push(v);
  }
  let hasLand = false;

  for (let i = 0; i < MAP_SIZE; i++) {
    if (owner[i] !== sender) continue;
    hasLand = true;
    const x = i % W;
    const y = (i / W) | 0;
    // 4 yönlü komşu sahipler
    if (x > 0) { const o = owner[i - 1]; if (o !== 0 && o !== sender) neighbours.add(o); }
    if (x < W - 1) { const o = owner[i + 1]; if (o !== 0 && o !== sender) neighbours.add(o); }
    if (y > 0) { const o = owner[i - W]; if (o !== 0 && o !== sender) neighbours.add(o); }
    if (y < H - 1) { const o = owner[i + W]; if (o !== 0 && o !== sender) neighbours.add(o); }
    // Kamerası bu karoyu (pad payıyla) gören oyuncular
    for (const c of cams) {
      if (seeing.has(c.owner)) continue;
      const w = c.view;
      if (x >= w.x0 - pad && x <= w.x1 + pad && y >= w.y0 - pad && y <= w.y1 + pad) seeing.add(c.owner);
    }
  }
  if (!hasLand) return [];

  const out = [];
  const push = (o) => { if (!out.includes(o)) out.push(o); };
  if (viewers.some((v) => v.owner === sender)) push(sender);
  for (const v of viewers) {
    if (v.owner === sender) continue;
    if (neighbours.has(v.owner) || seeing.has(v.owner)) push(v.owner);
  }
  return out;
}
