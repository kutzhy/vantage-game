// =====================================================================
// VANTAGE: World PvP - js/systems/RoadPath.js
// KARA YOLU (Revizyon 43): fabrika ile şehir arasındaki yol, yalnızca KARA karolarından geçen en kısa güzergâhtır.
// Saf ve belirleyici (deterministik): sunucu (süre / mesafe / yağma) ve istemci (yol çizimi) aynı sonucu görür.
//
//   roadRoute(map, from, to) : { ok, tiles:[ara noktalar], length } - 8 yönlü A*, köşe kesme YOK, yayla biraz pahalı;
//                              ara noktalar yalnızca yön değişimlerinde tutulur (düz parçalar birebir doğrudur).
// Rotalar harita başına önbelleğe alınır (kara / su yapısı oyun boyunca sabittir); olumsuz sonuçlar da saklanır.
// Arama bütçesi sınırlıdır (maxExpand): uzak / ulaşılamaz uçlar sunucuyu kilitleyemez.
// =====================================================================
import { TERRAIN, MAP_WIDTH, MAP_HEIGHT, MAP_SIZE } from './Map.js';

const SQRT2 = Math.SQRT2;
const NEIGHBORS = Object.freeze([
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
]);
export const ROAD_SEARCH = Object.freeze({ maxExpand: 5000, highlandCost: 0.6 });

const caches = new WeakMap(); // terrain dizisi -> Map(anahtar -> rota)
const gScore = new Float32Array(MAP_SIZE);
const cameFrom = new Int32Array(MAP_SIZE);
const stamp = new Uint32Array(MAP_SIZE);
const closed = new Uint32Array(MAP_SIZE);
let gen = 0;

const isLand = (map, x, y) => x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT && map.terrain[y * MAP_WIDTH + x] !== TERRAIN.WATER;

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k; const v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] < key || (k[p] === key && v[p] <= val)) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }

  pop() {
    const k = this.k; const v = this.v;
    const top = v[0];
    const lk = k.pop(); const lv = v.pop();
    const n = k.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && (k[c + 1] < k[c] || (k[c + 1] === k[c] && v[c + 1] < v[c]))) c++;
        if (lk < k[c] || (lk === k[c] && lv <= v[c])) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

function aStar(map, a, b, maxExpand) {
  gen++;
  const bx = b % MAP_WIDTH;
  const by = (b / MAP_WIDTH) | 0;
  const h = (x, y) => {
    const dx = Math.abs(x - bx);
    const dy = Math.abs(y - by);
    return (dx + dy) + (SQRT2 - 2) * Math.min(dx, dy);
  };
  const heap = new Heap();
  gScore[a] = 0; stamp[a] = gen; cameFrom[a] = -1;
  heap.push(h(a % MAP_WIDTH, (a / MAP_WIDTH) | 0), a);
  let expanded = 0;
  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur] === gen) continue;
    closed[cur] = gen;
    if (cur === b) {
      const out = [];
      for (let t = b; t !== -1; t = cameFrom[t]) out.push(t);
      return out.reverse();
    }
    if (++expanded > maxExpand) return null;
    const cx = cur % MAP_WIDTH;
    const cy = (cur / MAP_WIDTH) | 0;
    for (const [dx, dy, w] of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isLand(map, nx, ny)) continue;
      // köşe kesme yok: çapraz harekette iki yan karo da kara olmalı
      if (dx !== 0 && dy !== 0 && (!isLand(map, cx + dx, cy) || !isLand(map, cx, cy + dy))) continue;
      const n = ny * MAP_WIDTH + nx;
      const step = w + (map.terrain[n] === TERRAIN.HIGHLAND ? ROAD_SEARCH.highlandCost : 0);
      const g = gScore[cur] + step;
      if (stamp[n] === gen && g >= gScore[n]) continue;
      stamp[n] = gen; gScore[n] = g; cameFrom[n] = cur;
      heap.push(g + h(nx, ny), n);
    }
  }
  return null;
}

/** Yoğun karo yolundan yalnızca yön değişimi noktalarını bırakır (ilk ve son dahil). */
export function compressPath(dense) {
  if (dense.length <= 2) return dense.slice();
  const out = [dense[0]];
  let pdx = Math.sign((dense[1] % MAP_WIDTH) - (dense[0] % MAP_WIDTH));
  let pdy = Math.sign(((dense[1] / MAP_WIDTH) | 0) - ((dense[0] / MAP_WIDTH) | 0));
  for (let i = 2; i < dense.length; i++) {
    const dx = Math.sign((dense[i] % MAP_WIDTH) - (dense[i - 1] % MAP_WIDTH));
    const dy = Math.sign(((dense[i] / MAP_WIDTH) | 0) - ((dense[i - 1] / MAP_WIDTH) | 0));
    if (dx !== pdx || dy !== pdy) { out.push(dense[i - 1]); pdx = dx; pdy = dy; }
  }
  out.push(dense[dense.length - 1]);
  return out;
}

/**
 * İki karo arasındaki doğru parçası tamamen KARADAN mı geçiyor? (0,25 karo adımla örnekler; sahile sürtünmemek için
 * doğrunun iki yanındaki ±0,3 karo da kara olmalı.)
 */
export function landLineClear(map, a, b) {
  const ax = (a % MAP_WIDTH) + 0.5;
  const ay = ((a / MAP_WIDTH) | 0) + 0.5;
  const bx = (b % MAP_WIDTH) + 0.5;
  const by = ((b / MAP_WIDTH) | 0) + 0.5;
  const len = Math.hypot(bx - ax, by - ay);
  const n = Math.max(1, Math.ceil(len * 4));
  const nx = len > 0 ? -(by - ay) / len : 0;
  const ny = len > 0 ? (bx - ax) / len : 0;
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const y = ay + ((by - ay) * i) / n;
    if (!isLand(map, Math.floor(x), Math.floor(y))) return false;
    if (!isLand(map, Math.floor(x + nx * 0.3), Math.floor(y + ny * 0.3))) return false;
    if (!isLand(map, Math.floor(x - nx * 0.3), Math.floor(y - ny * 0.3))) return false;
  }
  return true;
}

/** Doğrudan görüş ile sadeleştirme (ip çekme): her adımda görülebilen en uzak noktaya atlar. Hiçbir parça denize değmez. */
export function simplifyPath(map, dense) {
  if (dense.length <= 2) return dense.slice();
  const out = [dense[0]];
  let anchor = 0;
  while (anchor < dense.length - 1) {
    let far = anchor + 1;
    for (let j = dense.length - 1; j > anchor + 1; j--) {
      if (landLineClear(map, dense[anchor], dense[j])) { far = j; break; }
    }
    out.push(dense[far]);
    anchor = far;
  }
  return out;
}

const dist = (a, b) => Math.hypot((a % MAP_WIDTH) - (b % MAP_WIDTH), ((a / MAP_WIDTH) | 0) - ((b / MAP_WIDTH) | 0));
function pathLength(tiles) {
  let len = 0;
  for (let i = 1; i < tiles.length; i++) len += dist(tiles[i - 1], tiles[i]);
  return len;
}

/**
 * `from` ve `to` kara karolarıdır (genellikle bina kökleri). Dönüş: { ok, tiles, length }.
 * ok=false: ikisinden biri su / farklı kara parçaları / bütçe aşıldı.
 */
export function roadRoute(map, from, to, maxExpand = ROAD_SEARCH.maxExpand) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= MAP_SIZE || to >= MAP_SIZE) {
    return { ok: false, tiles: [], length: 0 };
  }
  let cache = caches.get(map.terrain);
  if (!cache) { cache = new Map(); caches.set(map.terrain, cache); }
  const key = from * MAP_SIZE + to;
  let r = cache.get(key);
  if (r) return r;
  if (map.terrain[from] === TERRAIN.WATER || map.terrain[to] === TERRAIN.WATER) {
    r = { ok: false, tiles: [], length: 0 };
  } else if (from === to) {
    r = { ok: true, tiles: [from], length: 0 };
  } else {
    const dense = aStar(map, from, to, maxExpand);
    if (!dense) r = { ok: false, tiles: [], length: 0 };
    else {
      const tiles = simplifyPath(map, dense);
      r = { ok: true, tiles, length: pathLength(tiles) };
    }
  }
  cache.set(key, r);
  return r;
}

/** Önbellekte bu çift için bir sonuç var mı? (sunucu, tarama başına yeni hesap bütçesini buradan sayar) */
export function hasCachedRoad(map, from, to) {
  const cache = caches.get(map.terrain);
  return !!(cache && cache.has(from * MAP_SIZE + to));
}
