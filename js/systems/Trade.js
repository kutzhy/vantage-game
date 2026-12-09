// =====================================================================
// VANTAGE: World PvP - js/systems/Trade.js
// LİMAN SİSTEMİ: TİCARET GEMİLERİ + SAVAŞ GEMİSİ (GÜMRÜK)  (Revizyon 35 / Aşama E)
//
// SUNUCU YETKİLİ; istemcide fizik YOK. Gemi yolculukları "olay" olarak yayılır (kalkış / varış zamanı
// ve ara noktalar); istemci yalnızca animasyonu oynatır (deniz çıkarmasındaki gibi).
//
// TİCARET GEMİSİ
//   - Her BİTMİŞ Liman, belirli aralıkla (spawnEveryMs) AYNI denize açılan başka bir bitmiş Limana
//     bir ticaret gemisi gönderir. Hedef YALNIZCA başka oyuncuların limanlarıdır (en yakın 4 tanesinden biri).
//     Revizyon 47: kendi limanları arasında ticaret YOKTUR; yakında başka oyuncunun limanı yoksa gemi çıkmaz.
//   - Yük (altın) mesafeyle büyür: cargoBase + cargoPerTile * mesafe (tavan: cargoMax).
//   - Varışta yük İKİYE bölünür: gönderen liman sahibine srcShare, alıcı liman sahibine kalanı.
//     Alıcı liman o sırada yok edilmişse alıcı payı yanar; yoldayken gönderenin eline geçmişse (artık kendi limanı) yük yanar.
//   - Bir Limanın aynı anda en çok bir gemisi yoldadır; odada en çok maxShipsTotal gemi olur.
//
// DENİZ YOLU (Revizyon 36): gemiler ASLA karadan geçmez. Rota, su karoları üzerinde A* ile bulunur (SeaPath.js; istemci aynı
// işlevle aynı yolu çizer). Süre, yük ve eşleşme mesafesi KUŞ UÇUŞU değil rota uzunluğuna göredir.
//
// SAVAŞ GEMİSİ (GÜMRÜK)
//   - Her bitmiş Limana en çok BİR savaş gemisi (Revizyon 44: sahip başına genel sınır YOK; sınır, bitmiş liman sayısıdır) altınla konuşlandırılır.
//     Gemi limanın yanındaki deniz karosunda (rıhtım) devriye atar; liman YIKILIRSA batar, fetihle EL DEĞİŞTİRİRSE limanla birlikte
//     fetheden oyuncuya geçer (Revizyon 44: ele geçirilen binalar yıkılmaz).
//   - Deniz rotası savaş gemisinin menzilinden (radius karo) GEÇEN yabancı ticaret gemisi, kalkışta limanımıza
//     YÖNLENDİRİLİR: kaynak -> bizim rıhtım -> asıl hedef. Rıhtımda yükün tollRate (%50) kadarı GÜMRÜK olarak
//     savaş gemisi sahibine ödenir; kalanı normal şekilde bölüşülür.
//   - Muaf: kendi gemimiz, kaynağı / alıcısı biz olan gemi, kaynağı / alıcısı müttefikimiz olan gemi.
//   - Sapma çok uzunsa (detourMax x doğrudan yol) gemi yönlendirilmez.
//   - Yoldaki gemiyi sonradan konuşlanan savaş gemisi etkilemez (karar kalkışta verilir).
//
// Olaylar combat.events kuyruğuna yazılır; mevcut süzgeç (server/eventFilter.js) ve istemci
// akışı onları taşır. Kayıt / geri yükleme: exportState / importState (oda yedeği).
// =====================================================================
import { OWNER, OWNER_ARRAY_SIZE, TERRAIN, MAP_SIZE, mulberry32 } from './Map.js';
import { seaRoute, routeDistanceToPoint, routeFirstWithin, routePoint } from './SeaPath.js';

export const TRADE_CONFIG = Object.freeze({
  firstSpawnMs: 15000,       // liman bittikten sonra ilk gemi
  spawnEveryMs: 40000,       // sonraki gemiler
  jitterMs: 8000,            // her aralığa 0..jitter eklenir (gemiler aynı anda çıkmasın)
  scanEveryMs: 1000,         // liman taraması
  maxShipsTotal: 40,
  maxShipsPerPort: 1,
  tilesPerSecond: 4,         // ticaret gemisi hızı (çıkarma gemisinden yavaş)
  minTravelMs: 6000,
  maxTravelMs: 70000,
  minDistance: 8,            // kendi içinde ticaret yapılsa da bundan yakın limanlar eşleşmez (karo)
  maxDistance: 160,          // bundan uzak limanlara gemi gönderilmez (karo)
  pickRouteChecks: 6,        // hedef seçerken en çok kaç adayın deniz rotası hesaplanır (en yakın kuş uçuşu adaylar; sunucu yükü sınırı)
  cargoBase: 1600,
  cargoPerTile: 60,
  cargoMax: 9000,
  stackBonus: 0.8,         // Revizyon 45: yığındaki her ek Liman için yük artışı (Fabrika konvoyuyla aynı)
  srcShare: 0.5,             // yükün gönderen liman sahibine düşen oranı
  dockSearchRadius: 5,       // rıhtım (deniz karosu) arama yarıçapı
  warship: Object.freeze({
    goldCost: 60000,         // Revizyon 44: 25.000 -> 60.000 (değerli birim; ~35 gümrükte kendini öder)
    radius: 10,              // gümrük menzili (karo)
    stationRadius: 8,        // Revizyon 41: gemi, bitmiş bir limanın bu kadar karo yakınındaki denize konuşlandırılır
    tollRate: 0.5,           // yükün gümrük payı (Revizyon 44: 0,45 -> 0,50; pahalılaşan gemiyi dengeler)
    detourMax: 1.8,          // yönlendirilmiş yol / doğrudan yol üst sınırı
    interceptLandings: true, // Revizyon 45: menzilinden geçen (müttefik olmayan) ÇIKARMA gemisine saldırır
    interceptLoss: 0.7,      // yakalanan çıkarma gemisinin askerlerinin kaybolan oranı (kalan %30 limana döner)
    engageCooldownMs: 15000, // bir savaş gemisi bu sürede en çok bir çıkarmayı durdurur
  }),
});

// ---------------------------------------------------------------------
// SAVAŞ GEMİSİ DEVRİYESİ (Revizyon 44): gemi istasyonunda DURMAZ; gümrük çemberinin içinde, istasyonun çevresinde yavaşça devriye atar.
// Yalnızca GÖRSEL: sunucu hâlâ istasyon karosunu bilir (gümrük, yönlendirme). Rota, harita + gemi kimliğinden DETERMİNİSTİK türer
// (sunucu bir şey yayınlamaz, tüm istemciler gemiyi aynı yerde görür). Devriye halkası yalnızca SU karolarında kalır; kıyıya yakın
// istasyonlarda halka küçülür, hiç sığmazsa gemi istasyonunda sallanır.
// ---------------------------------------------------------------------
export const PATROL = Object.freeze({
  radiusTiles: 3.6,       // en geniş devriye yarıçapı (gümrük çemberi 10 karo; gemi çemberin içinde kalır)
  aspect: 0.5,            // elips yassılığı (ry = rx * aspect)
  speedTilesPerSec: 0.8,  // devriye hızı (ticaret gemisi 4 karo/sn; devriye yavaş)
  samples: 36,            // halkanın su denetimi için örnek sayısı
  shrink: Object.freeze([1, 0.75, 0.55, 0.35]),
});

/**
 * Savaş gemisi devriye planı: { cx, cy, rx, ry, rot, periodMs, phaseMs, still }. Tüm sayılar karo birimindedir (merkez = karo merkezi).
 * `still` true ise halka sığmadı: gemi istasyonunda kalır (yalnızca hafif sallanır).
 */
export function warshipPatrolPlan(map, station, id = 0) {
  const cx = map.xOf(station) + 0.5;
  const cy = map.yOf(station) + 0.5;
  const h = Math.imul((id | 0) + 1, 2654435761) >>> 0;
  const rot = ((h % 1000) / 1000) * Math.PI;
  const body = map.waterBody[station];
  const waterAt = (x, y) => {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (!map.inBounds(tx, ty)) return false;
    const i = map.idx(tx, ty);
    return map.terrain[i] === TERRAIN.WATER && map.waterBody[i] === body;
  };
  for (const k of PATROL.shrink) {
    const rx = PATROL.radiusTiles * k;
    const ry = rx * PATROL.aspect;
    let good = true;
    for (let s = 0; s < PATROL.samples && good; s++) {
      const th = (s / PATROL.samples) * Math.PI * 2;
      const ex = rx * Math.cos(th);
      const ey = ry * Math.sin(th);
      if (!waterAt(cx + ex * Math.cos(rot) - ey * Math.sin(rot), cy + ex * Math.sin(rot) + ey * Math.cos(rot))) good = false;
    }
    if (!good) continue;
    const perim = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
    const periodMs = Math.max(1000, Math.round((perim / PATROL.speedTilesPerSec) * 1000));
    return { cx, cy, rx, ry, rot, periodMs, phaseMs: (h >>> 7) % periodMs, still: false };
  }
  return { cx, cy, rx: 0, ry: 0, rot: 0, periodMs: 4000, phaseMs: h % 4000, still: true };
}

/** Planın t anındaki konumu (karo birimi) ve gidiş yönü: { x, y, dx, dy }. dx / dy yön işaretidir (gemi dx'e göre aynalanır). */
export function warshipPatrolPoint(plan, nowMs) {
  if (plan.still) {
    const w = Math.sin(((nowMs + plan.phaseMs) / plan.periodMs) * Math.PI * 2);
    return { x: plan.cx, y: plan.cy + w * 0.05, dx: 1, dy: 0 };
  }
  const th = (((nowMs + plan.phaseMs) % plan.periodMs) / plan.periodMs) * Math.PI * 2;
  const ex = plan.rx * Math.cos(th);
  const ey = plan.ry * Math.sin(th);
  const vx = -plan.rx * Math.sin(th);
  const vy = plan.ry * Math.cos(th);
  const c = Math.cos(plan.rot);
  const s = Math.sin(plan.rot);
  return {
    x: plan.cx + ex * c - ey * s,
    y: plan.cy + ex * s + ey * c,
    dx: vx * c - vy * s,
    dy: vx * s + vy * c,
  };
}

const REASON = Object.freeze({
  dead: 'attacker_dead',
  noPort: 'no_port',
  exists: 'warship_exists',
  tooMany: 'too_many_warships',
  gold: 'not_enough_gold',
  noSea: 'no_sea',
});
export const TRADE_REASONS = REASON;

/** p noktasının (px,py) AB doğru parçasına en kısa uzaklığı (karo). */
export function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Savaş gemisi istasyonu doğrulaması (Revizyon 41; sunucu da istemci de AYNI işlevi kullanır).
 * `tile` bir DENİZ karosu olmalı ve `ports` (sahibin BİTMİŞ liman kökleri; `taken`: zaten gemisi olanlar hariç) içinden
 * birine `stationRadius` karoda yakın ve onunla aynı deniz havzasına açılmalı. En yakın uygun liman seçilir.
 * Dönüş: { ok, root, reason? }  reason: station_not_water | station_far | no_free_port
 */
export function warshipStationCheck(map, tile, ports, taken = new Set()) {
  if (!Number.isInteger(tile) || tile < 0 || tile >= MAP_SIZE) return { ok: false, reason: 'station_not_water' };
  if (map.terrain[tile] !== TERRAIN.WATER || map.waterBody[tile] === 0) return { ok: false, reason: 'station_not_water' };
  const R = TRADE_CONFIG.warship.stationRadius;
  const tx = map.xOf(tile);
  const ty = map.yOf(tile);
  const free = ports.filter((r) => !taken.has(r));
  if (free.length === 0) return { ok: false, reason: 'no_free_port' };
  let best = -1;
  let bestD = Infinity;
  for (const r of free) {
    const d = Math.hypot(map.buildingCenterX(r) - tx, map.buildingCenterY(r) - ty);
    if (d > R || d >= bestD) continue;
    if (!map.getAdjacentWaterBodies(r, new Set()).has(map.waterBody[tile])) continue;
    bestD = d;
    best = r;
  }
  return best < 0 ? { ok: false, reason: 'station_far' } : { ok: true, root: best };
}

export class TradeSystem {
  /**
   * @param {{map:object, combat:object, economy:object, seed?:number}} deps
   */
  constructor({ map, combat, economy, seed = 1 }) {
    this.map = map;
    this.combat = combat;
    this.economy = economy;
    this.rng = mulberry32((seed ^ 0x7ade5eed) >>> 0);
    this.ships = new Map();      // id -> gemi
    this.warships = new Map();   // id -> savaş gemisi
    this.nextId = 1;
    this._nextAt = new Map();    // liman kökü -> sıradaki gemi zamanı (ms)
    this._docks = new Map();     // liman kökü -> rıhtım karosu (-1 = yok)
    this._lastScan = -Infinity;
    this.stats = { launched: 0, delivered: 0, tolled: 0, tollGold: 0, tradeGold: 0, lost: 0, sunk: 0, seized: 0, intercepted: 0 };
    // Revizyon 45: Combat, planlı bir çıkarma engellemesini uygulamadan önce savaş gemisinin hâlâ görevde olduğunu buradan sorar
    this.combat.navalIntercept = (inv) => this._interceptStillValid(inv);
  }

  get time() { return this.combat.time; }

  _emit(evt) { this.combat.events.push(evt); }

  // -------------------------------------------------------------------
  // Yardımcılar
  // -------------------------------------------------------------------
  /** Limanın yanındaki, bir deniz havzasına bağlı en yakın deniz karosu (yoksa -1). Önbelleğe alınır. */
  dockFor(root) {
    if (this._docks.has(root)) return this._docks.get(root);
    const map = this.map;
    const cx = map.buildingCenterX(root);
    const cy = map.buildingCenterY(root);
    const R = TRADE_CONFIG.dockSearchRadius;
    let best = -1;
    let bestD = Infinity;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = Math.round(cx) + dx;
        const y = Math.round(cy) + dy;
        if (!map.inBounds(x, y)) continue;
        const i = map.idx(x, y);
        if (map.terrain[i] !== TERRAIN.WATER || map.waterBody[i] === 0) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d < bestD || (d === bestD && i < best)) { bestD = d; best = i; }
      }
    }
    this._docks.set(root, best);
    return best;
  }

  /** Sahibin bitmiş limanlarının kökleri. */
  builtPorts(owner) {
    const out = [];
    const set = this.map.getOwnedBuildingTiles(owner, 'PORT');
    const seen = new Set();
    for (const t of set) {
      const r = this.map.rootOf(t);
      if (r < 0 || seen.has(r)) continue;
      seen.add(r);
      if (this.map.owner[r] === owner && this.map.isBuilt(r)) out.push(r);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  _aliveOwners() {
    const out = [];
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) if (this.combat.troops.isAlive(o)) out.push(o);
    return out;
  }

  _allied(a, b) { return a !== b && this.combat.diplomacy.areAllied(a, b); }

  shipsOfPort(root) {
    let n = 0;
    for (const s of this.ships.values()) if (s.srcRoot === root) n++;
    return n;
  }

  warshipOfPort(root) {
    for (const w of this.warships.values()) if (w.portRoot === root) return w;
    return null;
  }

  countWarships(owner) {
    let n = 0;
    for (const w of this.warships.values()) if (w.owner === owner) n++;
    return n;
  }

  /** İstemciye giden kompakt liste: [[id, sahip, liman kökü, rıhtım karosu], ...] */
  warshipList() {
    return [...this.warships.values()].map((w) => [w.id, w.owner, w.portRoot, w.station]);
  }

  // -------------------------------------------------------------------
  // SAVAŞ GEMİSİ KONUŞLANDIRMA
  // -------------------------------------------------------------------
  /**
   * Sahibin bitmiş limanına bir savaş gemisi koyar (altın düşer).
   * `stationTile` (Revizyon 41) verilirse İNŞA menüsündeki yer seçimidir: limana `stationRadius` karo yakın bir deniz karosu;
   * -1 ise eski davranış (limanın rıhtımı). Bu durumda `portTile` verilmeyebilir: istasyona en yakın uygun liman seçilir.
   */
  commissionWarship(owner, portTile, stationTile = -1) {
    const cfg = TRADE_CONFIG.warship;
    const map = this.map;
    if (!this.combat.troops.isAlive(owner)) return { ok: false, reason: REASON.dead };
    let root;
    let dock;
    if (Number.isInteger(stationTile) && stationTile >= 0) {
      const taken = new Set();
      for (const w of this.warships.values()) taken.add(w.portRoot);
      const chk = warshipStationCheck(map, stationTile, this.builtPorts(owner), taken);
      if (!chk.ok) return { ok: false, reason: chk.reason === 'no_free_port' ? (this.builtPorts(owner).length === 0 ? REASON.noPort : REASON.exists) : chk.reason };
      root = chk.root;
      dock = stationTile;
    } else {
      if (!Number.isInteger(portTile) || portTile < 0 || portTile >= MAP_SIZE) return { ok: false, reason: REASON.noPort };
      root = map.rootOf(portTile);
      if (root < 0 || map.owner[root] !== owner || map.building[root] === 0 || !this.builtPorts(owner).includes(root)) {
        return { ok: false, reason: REASON.noPort };
      }
      if (this.warshipOfPort(root)) return { ok: false, reason: REASON.exists };
      dock = this.dockFor(root);
      if (dock < 0) return { ok: false, reason: REASON.noSea };
    }
    if (!this.economy.spend(owner, cfg.goldCost)) return { ok: false, reason: REASON.gold };
    const w = { id: this.nextId++, owner, portRoot: root, station: dock, since: this.time };
    this.warships.set(w.id, w);
    this._emit({ type: 'warship:commission', id: w.id, owner, root, tile: dock, radius: cfg.radius });
    return { ok: true, id: w.id, tile: dock, cost: cfg.goldCost };
  }

  _sinkWarship(w, why) {
    this.warships.delete(w.id);
    this.stats.sunk++;
    this._emit({ type: 'warship:sunk', id: w.id, owner: w.owner, root: w.portRoot, tile: w.station, why });
  }

  // -------------------------------------------------------------------
  // TİCARET GEMİSİ
  // -------------------------------------------------------------------
  /** Revizyon 45: yığındaki her ek Liman yükü artırır (en çok 5 sayılır); eskiden 3 Limanlık yığın tek Liman kadar kazandırıyordu. */
  _stackMult(srcRoot) {
    const n = Math.max(1, Math.min(5, this.map.builtAt(srcRoot) || 1));
    return 1 + TRADE_CONFIG.stackBonus * (n - 1);
  }

  _cargoFor(dist, srcRoot = -1) {
    const c = TRADE_CONFIG;
    const raw = Math.min(c.cargoMax, c.cargoBase + c.cargoPerTile * dist) * (srcRoot >= 0 ? this._stackMult(srcRoot) : 1);
    return Math.round(raw);
  }

  _travelMs(dist) {
    const c = TRADE_CONFIG;
    return Math.max(c.minTravelMs, Math.round((dist / c.tilesPerSecond) * 1000));
  }

  /**
   * Kaynak limandan uygun bir hedef liman seçer ({root, owner} | null).
   * PERFORMANS (Revizyon 36 düzeltmesi): her limana A* rotası aramak büyük odada (80+ liman) sunucuyu saniyelerce kilitliyordu.
   * Artık adaylar önce KUŞ UÇUŞU uzaklığa göre süzülür (rota >= kuş uçuşu, yani kuş uçuşu maxDistance'ı aşan hiçbir rota
   * uygun olamaz) ve yalnızca en yakın pickRouteChecks aday için deniz rotası hesaplanır (hesap önbelleğe alınır).
   */
  _pickPartner(srcRoot, owner, srcDock) {
    const c = TRADE_CONFIG;
    const map = this.map;
    const sx = map.xOf(srcDock);
    const sy = map.yOf(srcDock);
    const cands = [];
    for (const o of this._aliveOwners()) {
      for (const r of this.builtPorts(o)) {
        if (r === srcRoot || o === owner) continue; // Revizyon 47: kendi limanlarına ticaret yok
        const dock = this.dockFor(r);
        if (dock < 0 || map.waterBody[dock] !== map.waterBody[srcDock]) continue;
        const crow = Math.hypot(map.xOf(dock) - sx, map.yOf(dock) - sy);
        if (crow > c.maxDistance) continue;
        cands.push({ root: r, owner: o, dock, crow });
      }
    }
    cands.sort((a, b) => a.crow - b.crow || a.root - b.root);
    const foreign = [];
    const limit = Math.min(cands.length, c.pickRouteChecks);
    for (let i = 0; i < limit; i++) {
      const cd = cands[i];
      const rt = seaRoute(map, srcDock, cd.dock);
      if (!rt.ok) continue;
      const d = rt.length; // deniz rotası uzunluğu (kuş uçuşu değil)
      if (d < c.minDistance || d > c.maxDistance) continue;
      foreign.push({ root: cd.root, owner: cd.owner, dock: cd.dock, d });
    }
    const byDist = (a, b) => a.d - b.d || a.root - b.root;
    foreign.sort(byDist);
    const pool = foreign.slice(0, 4);
    if (!pool.length) return null;
    return pool[Math.floor(this.rng() * pool.length) % pool.length];
  }

  /**
   * Deniz rotası bir yabancı savaş gemisinin menzilinden geçiyorsa onu döndürür (en erken karşılaşılan).
   * Yönlendirme de deniz yoluyla: kaynak -> savaş gemisi -> hedef (iki ayrı rota), toplamı doğrudan rotanın detourMax katını aşmamalı.
   */
  _findCustoms(srcOwner, dstOwner, fromDock, toDock, direct) {
    const cfg = TRADE_CONFIG.warship;
    const map = this.map;
    let best = null;
    let bestT = Infinity;
    for (const w of this.warships.values()) {
      if (w.owner === srcOwner || w.owner === dstOwner) continue;
      if (this._allied(w.owner, srcOwner) || this._allied(w.owner, dstOwner)) continue;
      if (map.waterBody[w.station] !== map.waterBody[fromDock]) continue;
      const px = map.xOf(w.station) + 0.5; const py = map.yOf(w.station) + 0.5;
      if (routeDistanceToPoint(direct.tiles, px, py) > cfg.radius) continue;
      const r1 = seaRoute(map, fromDock, w.station);
      const r2 = seaRoute(map, w.station, toDock);
      if (!r1.ok || !r2.ok) continue;
      if (r1.length + r2.length > direct.length * cfg.detourMax) continue;
      if (r1.length < bestT) { bestT = r1.length; best = { w, r1, r2 }; }
    }
    return best;
  }

  /**
   * Revizyon 45: bir çıkarma gemisinin rotası düşman savaş gemisinin menziline giriyorsa, savaş gemisi ona gider ve çıkarmayı
   * ENGELLER (Combat o ana kadar gemiyi yolda tutar; vurulunca askerlerin `interceptLoss` kadarı ölür, kalanı limana döner).
   * Her çıkarma bir kez taranır. İttifaktaki (ve kendi) savaş gemileri dokunmaz; savaş gemisi meşgulse (bekleme süresi) sıradaki.
   */
  _scanLandings(now) {
    const cfg = TRADE_CONFIG.warship;
    const map = this.map;
    for (const inv of this.combat.navalInvasions.values()) {
      if (inv._ws) continue;
      inv._ws = true;
      let best = null;
      const route = seaRoute(map, inv.portTile, inv.destTile);
      if (!route.ok) continue;
      for (const w of this.warships.values()) {
        if (w.owner === inv.attacker || this._allied(w.owner, inv.attacker)) continue;
        if (map.waterBody[w.station] !== map.waterBody[route.tiles[0]]) continue;
        if ((w.busyUntil || 0) > now) continue;
        const f = routeFirstWithin(route.tiles, map.xOf(w.station) + 0.5, map.yOf(w.station) + 0.5, cfg.radius);
        if (f < 0) continue;
        const hitAt = Math.max(now, Math.round(inv.departAt + f * (inv.arriveAt - inv.departAt)));
        if (hitAt >= inv.arriveAt) continue; // varıştan sonra vurulamaz
        if (!best || hitAt < best.hitAt) best = { w, hitAt, f };
      }
      if (!best) continue;
      const pt = routePoint(route.tiles, best.f);
      const hitTile = map.idx(Math.max(0, Math.min(map.width - 1, Math.floor(pt.x))), Math.max(0, Math.min(map.height - 1, Math.floor(pt.y))));
      best.w.busyUntil = best.hitAt + cfg.engageCooldownMs;
      inv.interceptAt = best.hitAt;
      inv.interceptBy = best.w.id;
      inv.interceptOwner = best.w.owner;
      inv.interceptTile = hitTile;
      this._emit({
        type: 'warship:intercept', kind: 'landing', id: best.w.id, owner: best.w.owner, invId: inv.id, attacker: inv.attacker,
        stationTile: best.w.station, hitTile, hitAt: best.hitAt, fromTile: inv.portTile, toTile: inv.destTile,
        departAt: inv.departAt, arriveAt: inv.arriveAt,
      });
    }
  }

  /** Combat sorusu: planlı engelleme hâlâ geçerli mi? Geçerliyse askerlerin kayıp oranını (0..1), değilse -1 döndürür. */
  _interceptStillValid(inv) {
    const w = this.warships.get(inv.interceptBy);
    if (!w || w.owner !== inv.interceptOwner) return -1;
    if (!this.combat.troops.isAlive(w.owner)) return -1;
    if (this._allied(w.owner, inv.attacker)) return -1;
    this.stats.intercepted = (this.stats.intercepted || 0) + 1;
    return TRADE_CONFIG.warship.interceptLoss;
  }

  _launchShip(srcRoot, owner) {
    const c = TRADE_CONFIG;
    const map = this.map;
    const srcDock = this.dockFor(srcRoot);
    if (srcDock < 0) return false;
    const partner = this._pickPartner(srcRoot, owner, srcDock);
    if (!partner) return false;
    const directRoute = seaRoute(map, srcDock, partner.dock);
    if (!directRoute.ok) return false;
    const direct = directRoute.length;
    const cargo = this._cargoFor(direct, srcRoot);
    const customs = this._findCustoms(owner, partner.owner, srcDock, partner.dock, directRoute);
    const war = customs ? customs.w : null;

    const now = this.time;
    let viaAt = 0;
    let arriveAt;
    let viaTile = -1;
    if (war) {
      const t1 = this._travelMs(customs.r1.length);
      const t2 = this._travelMs(customs.r2.length);
      if (t1 + t2 > c.maxTravelMs * 1.5) {
        // çok uzun sapma: yönlendirme yok, doğrudan git
        arriveAt = now + this._travelMs(direct);
      } else {
        viaTile = war.station;
        viaAt = now + t1;
        arriveAt = viaAt + t2;
      }
    } else {
      arriveAt = now + this._travelMs(direct);
    }
    const redirected = viaTile >= 0;
    const ship = {
      id: this.nextId++,
      owner,
      srcRoot,
      dstRoot: partner.root,
      dstOwner: partner.owner,
      fromTile: srcDock,
      toTile: partner.dock,
      viaTile,
      warId: redirected ? war.id : 0,
      warOwner: redirected ? war.owner : 0,
      cargo,
      toll: 0,
      departAt: now,
      viaAt,
      arriveAt,
    };
    this.ships.set(ship.id, ship);
    this.stats.launched++;
    this._emit({
      type: 'trade:launch',
      id: ship.id, owner, to: partner.owner,
      fromTile: srcDock, toTile: partner.dock, viaTile,
      warOwner: ship.warOwner, warId: ship.warId,
      cargo, departAt: now, viaAt, arriveAt,
      durationMs: arriveAt - now,
    });
    return true;
  }

  _payToll(ship) {
    const w = this.warships.get(ship.warId);
    if (!w || !this.combat.troops.isAlive(w.owner)) return; // gemi batmış: gümrük yok, gemi yoluna devam eder
    const toll = Math.floor(ship.cargo * TRADE_CONFIG.warship.tollRate);
    if (toll <= 0) return;
    ship.toll = toll;
    this.economy.add(w.owner, toll);
    this.stats.tolled++;
    this.stats.tollGold += toll;
    this._emit({ type: 'trade:toll', id: ship.id, owner: ship.owner, to: ship.dstOwner, warOwner: w.owner, amount: toll, tile: ship.viaTile });
  }

  _deliver(ship) {
    const map = this.map;
    const net = ship.cargo - ship.toll;
    const srcShare = Math.floor(net * TRADE_CONFIG.srcShare);
    const dstShare = net - srcShare;
    const alive = (o) => this.combat.troops.isAlive(o);
    // Alıcı pay, varışta o limanın GÜNCEL sahibine gider; liman yok olduysa yanar
    const curOwner = map.owner[ship.dstRoot];
    const portOk = map.building[ship.dstRoot] !== 0 && map.isBuilt(ship.dstRoot) && curOwner !== OWNER.NONE && alive(curOwner);
    // Revizyon 47: hedef liman yoldayken GÖNDERENİN eline geçtiyse sevkiyat kendi limanına olur: kimseye ödeme yok, yük yanar
    if (portOk && curOwner === ship.owner) {
      this.stats.lost++;
      this.stats.delivered++;
      this._emit({ type: 'trade:arrive', id: ship.id, owner: ship.owner, to: OWNER.NONE, srcAmount: 0, dstAmount: 0, lost: net, tile: ship.toTile });
      return;
    }
    let srcPaid = 0;
    let dstPaid = 0;
    if (alive(ship.owner) && srcShare > 0) { this.economy.add(ship.owner, srcShare); srcPaid = srcShare; }
    if (portOk && dstShare > 0) { this.economy.add(curOwner, dstShare); dstPaid = dstShare; }
    if (!portOk && dstShare > 0) this.stats.lost++;
    this.stats.delivered++;
    this.stats.tradeGold += srcPaid + dstPaid;
    this._emit({
      type: 'trade:arrive', id: ship.id, owner: ship.owner, to: portOk ? curOwner : OWNER.NONE,
      srcAmount: srcPaid, dstAmount: dstPaid, lost: portOk ? 0 : dstShare, tile: ship.toTile,
    });
  }

  // -------------------------------------------------------------------
  // TICK
  // -------------------------------------------------------------------
  tick() {
    const now = this.time;
    const c = TRADE_CONFIG;

    // Savaş gemileri: liman gitti / el değiştirdi / sahip elendi -> batar
    for (const w of [...this.warships.values()]) {
      const r = w.portRoot;
      if (!this.combat.troops.isAlive(w.owner)) { this._sinkWarship(w, 'eliminated'); continue; }
      if (this.map.building[r] === 0 || !this.map.isBuilt(r)) { this._sinkWarship(w, 'port_lost'); continue; }
      const cur = this.map.owner[r];
      if (cur === w.owner) continue;
      // Revizyon 44: liman fetihle EL DEĞİŞTİRDİ (bina yıkılmıyor, fetheden oyuncuya geçiyor) -> rıhtımdaki savaş gemisi de limanla birlikte geçer
      if (cur !== OWNER.NONE && this.combat.troops.isAlive(cur)) {
        const from = w.owner;
        w.owner = cur;
        this.stats.seized = (this.stats.seized || 0) + 1;
        this._emit({ type: 'warship:captured', id: w.id, owner: cur, from, root: r, tile: w.station });
      } else {
        this._sinkWarship(w, 'port_lost');
      }
    }

    // Revizyon 45: yoldaki ÇIKARMA gemileri savaş gemisi menzilinden geçiyor mu?
    if (c.warship.interceptLandings) this._scanLandings(now);

    // Yoldaki gemiler: gümrük, varış
    for (const s of [...this.ships.values()]) {
      if (s.viaTile >= 0 && !s.tolled && now >= s.viaAt) {
        s.tolled = true;
        this._payToll(s);
      }
      if (now >= s.arriveAt) {
        this.ships.delete(s.id);
        this._deliver(s);
      }
    }

    // Liman taraması: yeni gemiler
    if (now - this._lastScan >= c.scanEveryMs) {
      this._lastScan = now;
      const live = new Set();
      for (const o of this._aliveOwners()) {
        for (const r of this.builtPorts(o)) {
          live.add(r);
          if (!this._nextAt.has(r)) this._nextAt.set(r, now + c.firstSpawnMs + Math.floor(this.rng() * c.jitterMs));
          if (now < this._nextAt.get(r)) continue;
          if (this.ships.size >= c.maxShipsTotal) continue;       // sıra kaybolmaz, sonraki taramada yeniden denenir
          if (this.shipsOfPort(r) >= c.maxShipsPerPort) continue;
          this._nextAt.set(r, now + c.spawnEveryMs + Math.floor(this.rng() * c.jitterMs));
          this._launchShip(r, o);
        }
      }
      for (const r of [...this._nextAt.keys()]) if (!live.has(r)) this._nextAt.delete(r); // yıkılan limanın sayacı silinir
    }
  }

  // -------------------------------------------------------------------
  // KAYIT / GERİ YÜKLEME
  // -------------------------------------------------------------------
  exportState() {
    return {
      nextId: this.nextId,
      ships: [...this.ships.values()].map((s) => ({ ...s })),
      warships: [...this.warships.values()].map((w) => ({ ...w })),
      nextAt: [...this._nextAt],
      stats: { ...this.stats },
    };
  }

  importState(s) {
    this.ships.clear();
    this.warships.clear();
    this._nextAt.clear();
    this._docks.clear();
    this._lastScan = -Infinity;
    if (!s || typeof s !== 'object') return;
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const isOwner = (o) => Number.isInteger(o) && o >= 0 && o < OWNER_ARRAY_SIZE;
    const inMap = (t) => Number.isInteger(t) && t >= 0 && t < MAP_SIZE;
    this.nextId = Math.max(1, Math.floor(num(s.nextId, 1)));
    for (const w of Array.isArray(s.warships) ? s.warships : []) {
      if (!w || !isOwner(w.owner) || !inMap(w.portRoot) || !inMap(w.station)) continue;
      this.warships.set(w.id, { id: w.id, owner: w.owner, portRoot: w.portRoot, station: w.station, since: num(w.since) });
      this.nextId = Math.max(this.nextId, w.id + 1);
    }
    for (const sh of Array.isArray(s.ships) ? s.ships : []) {
      if (!sh || !isOwner(sh.owner) || !inMap(sh.srcRoot) || !inMap(sh.dstRoot) || !inMap(sh.fromTile) || !inMap(sh.toTile)) continue;
      this.ships.set(sh.id, {
        id: sh.id, owner: sh.owner, srcRoot: sh.srcRoot, dstRoot: sh.dstRoot, dstOwner: isOwner(sh.dstOwner) ? sh.dstOwner : 0,
        fromTile: sh.fromTile, toTile: sh.toTile, viaTile: Number.isInteger(sh.viaTile) ? sh.viaTile : -1,
        warId: num(sh.warId), warOwner: num(sh.warOwner), cargo: num(sh.cargo), toll: num(sh.toll), tolled: !!sh.tolled,
        departAt: num(sh.departAt), viaAt: num(sh.viaAt), arriveAt: num(sh.arriveAt),
      });
      this.nextId = Math.max(this.nextId, sh.id + 1);
    }
    for (const p of Array.isArray(s.nextAt) ? s.nextAt : []) {
      if (Array.isArray(p) && inMap(p[0]) && Number.isFinite(p[1])) this._nextAt.set(p[0], p[1]);
    }
    if (s.stats && typeof s.stats === 'object') for (const k of Object.keys(this.stats)) this.stats[k] = num(s.stats[k]);
  }
}
