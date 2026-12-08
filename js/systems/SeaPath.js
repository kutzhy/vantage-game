// =====================================================================
// VANTAGE: World PvP - js/systems/SeaPath.js
// DENİZ YOLU (Revizyon 36): gemiler YALNIZCA su karolarından geçer. Saf ve belirleyici (deterministik) olduğu için
// sunucu (süre / mesafe / gümrük hesabı) ve istemci (animasyon) AYNI işlevi çağırır; olaylarda yol taşınmaz.
//
//   seaTileFor(map, tile)      : karo su ise kendisi, kara ise en yakın bağlı deniz karosu (rıhtım); yoksa -1
//   seaRoute(map, from, to)    : { ok, tiles:[ara noktalar], length } - 8 yönlü A*, köşe kesme YOK, sonra doğrudan
//                                görüş (line-of-sight) ile sadeleştirilir. Hiçbir doğru parçası karaya değmez.
//   routePoint(map, tiles, f)  : rotanın f (0..1) oranındaki konumu {x, y, dx, dy} (karo koordinatı, merkez +0.5)
//   routeDistanceToPoint(...)  : bir noktanın rotaya en kısa uzaklığı (gümrük menzili için)
// Rotalar önbelleğe alınır (A->B ile B->A ayrı; harita kara / su yapısı oyun boyunca sabittir).
// =====================================================================
import { TERRAIN, MAP_WIDTH, MAP_HEIGHT } from './Map.js';

const SQRT2 = Math.SQRT2;
const NEIGHBORS = Object.freeze([
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
]);

const caches = new WeakMap(); // waterBody dizisi -> Map(anahtar -> rota)

const isSea = (map, x, y) => x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT
  && map.terrain[y * MAP_WIDTH + x] === TERRAIN.WATER && map.waterBody[y * MAP_WIDTH + x] !== 0;

/** Karo su ise kendisi; kara ise yarıçap içindeki en yakın bağlı deniz karosu (eşitlikte küçük indeks). Yoksa -1. */
export function seaTileFor(map, tile, radius = 5, body = 0) {
  if (!(tile >= 0) || tile >= map.size) return -1;
  const cx = tile % MAP_WIDTH;
  const cy = (tile / MAP_WIDTH) | 0;
  if (isSea(map, cx, cy) && (body === 0 || map.waterBody[tile] === body)) return tile;
  let best = -1;
  let bestD = Infinity;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (!isSea(map, x, y)) continue;
      if (body !== 0 && map.waterBody[y * MAP_WIDTH + x] !== body) continue;
      const d = Math.hypot(dx, dy);
      const i = y * MAP_WIDTH + x;
      if (d < bestD || (d === bestD && i < best)) { bestD = d; best = i; }
    }
  }
  return best;
}

/**
 * İki deniz karosunun MERKEZLERİ arasındaki doğru parçası YALNIZCA su karolarından geçiyor mu?
 * Izgara hücre geçişi (DDA): doğrunun kestiği her hücre su olmalı; tam köşeden geçiyorsa iki yan hücre de su olmalı.
 * Böylece animasyonun her karedeki konumu da su karosunun içinde kalır.
 */
export function seaLineClear(map, a, b) {
  const ax = a % MAP_WIDTH;
  const ay = (a / MAP_WIDTH) | 0;
  const bx = b % MAP_WIDTH;
  const by = (b / MAP_WIDTH) | 0;
  if (!isSea(map, ax, ay) || !isSea(map, bx, by)) return false;
  if (a === b) return true;
  const dx = bx - ax;
  const dy = by - ay;
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  // merkezden (x+0.5) hücre kenarına: yarım hücre
  let tMaxX = dx !== 0 ? 0.5 * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? 0.5 * tDeltaY : Infinity;
  let x = ax;
  let y = ay;
  const EPS = 1e-9;
  let guard = Math.abs(dx) + Math.abs(dy) + 4;
  while ((x !== bx || y !== by) && guard-- > 0) {
    if (Math.abs(tMaxX - tMaxY) < EPS) {
      // tam köşe: iki yan hücre ve çapraz hücre su olmalı
      if (!isSea(map, x + stepX, y) || !isSea(map, x, y + stepY)) return false;
      x += stepX; y += stepY;
      tMaxX += tDeltaX; tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      x += stepX; tMaxX += tDeltaX;
    } else {
      y += stepY; tMaxY += tDeltaY;
    }
    if (!isSea(map, x, y)) return false;
  }
  return x === bx && y === by;
}

// Küçük ikili yığın (f değerine göre)
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k; const v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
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
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

/** Ham A*: a -> b (ikisi de deniz karosu, aynı havza). Karo dizisi (a ... b) ya da null. */
function aStar(map, a, b) {
  const body = map.waterBody[a];
  if (body === 0 || map.waterBody[b] !== body) return null;
  if (a === b) return [a];
  const size = MAP_WIDTH * MAP_HEIGHT;
  const g = new Float32Array(size).fill(Infinity);
  const from = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const bx = b % MAP_WIDTH;
  const by = (b / MAP_WIDTH) | 0;
  const h = (i) => {
    const dx = Math.abs((i % MAP_WIDTH) - bx);
    const dy = Math.abs(((i / MAP_WIDTH) | 0) - by);
    return (dx + dy) + (SQRT2 - 2) * Math.min(dx, dy);
  };
  const open = new Heap();
  g[a] = 0;
  open.push(h(a), a);
  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    if (cur === b) break;
    closed[cur] = 1;
    const cx = cur % MAP_WIDTH;
    const cy = (cur / MAP_WIDTH) | 0;
    for (let n = 0; n < 8; n++) {
      const [dx, dy, c] = NEIGHBORS[n];
      const x = cx + dx;
      const y = cy + dy;
      if (!isSea(map, x, y)) continue;
      if (dx !== 0 && dy !== 0 && (!isSea(map, cx + dx, cy) || !isSea(map, cx, cy + dy))) continue;
      const j = y * MAP_WIDTH + x;
      if (closed[j] || map.waterBody[j] !== body) continue;
      const ng = g[cur] + c;
      if (ng < g[j]) {
        g[j] = ng;
        from[j] = cur;
        open.push(ng + h(j), j);
      }
    }
  }
  if (from[b] < 0) return null;
  const out = [];
  for (let i = b; i !== -1; i = from[i]) out.push(i);
  out.reverse();
  return out;
}

/** Karo dizisini doğrudan görüşle sadeleştirir (ilk ve son korunur). */
function simplify(map, tiles) {
  if (tiles.length <= 2) return tiles.slice();
  const out = [tiles[0]];
  let anchor = 0;
  while (anchor < tiles.length - 1) {
    let far = anchor + 1;
    for (let j = tiles.length - 1; j > anchor + 1; j--) {
      if (seaLineClear(map, tiles[anchor], tiles[j])) { far = j; break; }
    }
    out.push(tiles[far]);
    anchor = far;
  }
  return out;
}

const dist = (a, b) => Math.hypot((a % MAP_WIDTH) - (b % MAP_WIDTH), ((a / MAP_WIDTH) | 0) - ((b / MAP_WIDTH) | 0));

/** Ara noktaların toplam uzunluğu (karo). */
export function routeLength(tiles) {
  let len = 0;
  for (let i = 1; i < tiles.length; i++) len += dist(tiles[i - 1], tiles[i]);
  return len;
}

/**
 * from / to: su ya da kara karosu (kara ise en yakın rıhtım kullanılır). Dönüş: { ok, tiles, length }.
 * ok=false: bir uçta deniz yok ya da iki uç aynı havzada değil.
 */
export function seaRoute(map, fromTile, toTile) {
  let a = seaTileFor(map, fromTile);
  let b = seaTileFor(map, toTile);
  if (a < 0 || b < 0) return { ok: false, tiles: [], length: 0 };
  if (map.waterBody[a] !== map.waterBody[b]) {
    // en yakın rıhtımlar farklı havzadaysa (göl gibi) diğer ucun havzasında rıhtım ara
    const b2 = seaTileFor(map, toTile, 5, map.waterBody[a]);
    if (b2 >= 0) b = b2;
    else {
      const a2 = seaTileFor(map, fromTile, 5, map.waterBody[b]);
      if (a2 >= 0) a = a2;
    }
  }
  let cache = caches.get(map.waterBody);
  if (!cache) { cache = new Map(); caches.set(map.waterBody, cache); }
  const key = a * 100000 + b;
  let r = cache.get(key);
  if (!r) {
    const raw = aStar(map, a, b);
    if (!raw) r = { ok: false, tiles: [], length: 0 };
    else {
      const tiles = simplify(map, raw);
      r = { ok: true, tiles, length: routeLength(tiles) };
    }
    cache.set(key, r);
  }
  return r;
}

/** İki rotayı uç noktada birleştirir (ortak nokta bir kez). */
export function joinRoutes(first, second) {
  if (!first.length) return second.slice();
  if (!second.length) return first.slice();
  const tail = first[first.length - 1] === second[0] ? second.slice(1) : second;
  return first.concat(tail);
}

/** Rotanın f (0..1) oranındaki konumu: { x, y } karo koordinatı (karo merkezi) ve gidiş yönü (dx, dy). */
export function routePoint(tiles, f) {
  const n = tiles.length;
  const px = (t) => (t % MAP_WIDTH) + 0.5;
  const py = (t) => ((t / MAP_WIDTH) | 0) + 0.5;
  if (n === 0) return { x: 0, y: 0, dx: 1, dy: 0 };
  if (n === 1) return { x: px(tiles[0]), y: py(tiles[0]), dx: 1, dy: 0 };
  const total = routeLength(tiles);
  let want = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < n; i++) {
    const seg = dist(tiles[i - 1], tiles[i]);
    if (want <= seg || i === n - 1) {
      const t = seg > 0 ? Math.min(1, want / seg) : 1;
      const x0 = px(tiles[i - 1]); const y0 = py(tiles[i - 1]);
      const x1 = px(tiles[i]); const y1 = py(tiles[i]);
      return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, dx: x1 - x0, dy: y1 - y0 };
    }
    want -= seg;
  }
  return { x: px(tiles[n - 1]), y: py(tiles[n - 1]), dx: 1, dy: 0 };
}

/** (x, y) noktasının rotaya en kısa uzaklığı (karo). Rota boşsa Infinity. */
export function routeDistanceToPoint(tiles, x, y) {
  if (!tiles.length) return Infinity;
  const px = (t) => (t % MAP_WIDTH) + 0.5;
  const py = (t) => ((t / MAP_WIDTH) | 0) + 0.5;
  if (tiles.length === 1) return Math.hypot(x - px(tiles[0]), y - py(tiles[0]));
  let best = Infinity;
  for (let i = 1; i < tiles.length; i++) {
    const ax = px(tiles[i - 1]); const ay = py(tiles[i - 1]);
    const bx = px(tiles[i]); const by = py(tiles[i]);
    const dx = bx - ax; const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/**
 * Rotanın (x, y) noktasına `radius` karodan yakın ilk girdiği yer: rota uzunluğunun oranı (0..1), girmiyorsa -1.
 * Savaş gemisi menzili için kullanılır (çıkarma gemisini ne zaman yakalar).
 */
export function routeFirstWithin(tiles, x, y, radius) {
  const n = tiles.length;
  if (n === 0) return -1;
  const px = (t) => (t % MAP_WIDTH) + 0.5;
  const py = (t) => ((t / MAP_WIDTH) | 0) + 0.5;
  const total = routeLength(tiles);
  if (n === 1) return Math.hypot(x - px(tiles[0]), y - py(tiles[0])) <= radius ? 0 : -1;
  let walked = 0;
  for (let i = 1; i < n; i++) {
    const ax = px(tiles[i - 1]); const ay = py(tiles[i - 1]);
    const bx = px(tiles[i]); const by = py(tiles[i]);
    const dx = bx - ax; const dy = by - ay;
    const seg = Math.hypot(dx, dy);
    // doğru parçası ile daire kesişimi: |a + t d - c|^2 = r^2, en küçük t in [0,1]
    const fx = ax - x; const fy = ay - y;
    const A = dx * dx + dy * dy;
    const C = fx * fx + fy * fy - radius * radius;
    if (C <= 0) return total > 0 ? walked / total : 0;
    if (A > 0) {
      const B = 2 * (fx * dx + fy * dy);
      const disc = B * B - 4 * A * C;
      if (disc >= 0) {
        const t = (-B - Math.sqrt(disc)) / (2 * A);
        if (t >= 0 && t <= 1) return total > 0 ? (walked + t * seg) / total : 0;
      }
    }
    walked += seg;
  }
  return -1;
}
