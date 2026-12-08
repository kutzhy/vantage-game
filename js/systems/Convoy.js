// =====================================================================
// VANTAGE: World PvP - js/systems/Convoy.js
// KONVOY (Revizyon 43): Fabrika ile Şehir arasında OTOMATİK YOL kurulur; fabrikadan çıkan kamyonlar şehre gider ve
// şehre ulaştıkça altın kazandırır. Sunucu yetkilidir (Trade.js ile aynı kalıp); istemci yalnızca yolu çizer ve olayları oynatır.
//
//   YOL     : bitmiş her Fabrika, menzildeki (maxRoadTiles) en yakın bitmiş Şehirlere (en çok maxLinksPerFactory) kara yolu açar.
//             Güzergâh RoadPath.roadRoute (yalnızca kara; dolambaçlı yol kısa mesafeyi kısıtlar: maxPathFactor).
//             Rakibin Şehri de hedef olabilir (karşılıklı ticaret); SAVAŞTA olduğun rakibe yol AÇILMAZ ve açık yol kapanır.
//   KAMYON  : her yolda intervalMs'de bir kamyon çıkar (yolda en çok maxTrucksPerLink, odada maxTrucksTotal).
//   GELİR   : yük = (cargoBase + cargoPerTile x yol uzunluğu), yığındaki fabrika sayısıyla biraz artar ve her Fabrikanın dakikalık
//             geliri için TAVAN vardır (capRate x o Fabrikanın geliri): yakın kurulan Fabrika + Şehir çiftleri kazandırır ama
//             mevcut gelire en çok +%55 ekler (Revizyon 45: +%25 -> +%55, kamyon geliri düşüktü).
//             Kendi Şehrine: yükün tamamı sana. Rakip Şehrine (barışta): %70 sana, %30 Şehrin sahibine (karşılıklı).
//   KESME   : kamyon, savaşta olduğun birinin toprağından geçerken (ya da o toprağı ele geçirince) YAĞMALANIR:
//             yükün %50'si yağmalayana gider, kamyon yok olur. Hedef Şehir savaştaki birine geçtiyse varışta aynı kural.
// Olaylar combat.events kuyruğuna yazılır (convoy:launch / convoy:arrive / convoy:raid / convoy:lost).
// =====================================================================
import { OWNER, OWNER_ARRAY_SIZE, MAP_SIZE, MAP_WIDTH } from './Map.js';
import { factoryIncomePerMinute } from '../config.js';
import { roadRoute, hasCachedRoad } from './RoadPath.js';
import { routePoint, routeLength } from './SeaPath.js';

export const CONVOY_CONFIG = Object.freeze({
  rescanMs: 6000,               // yol taraması aralığı
  minRoadTiles: 5,              // bundan yakın Fabrika - Şehir çiftine yol açılmaz (kamyon anlamsız)
  maxRoadTiles: 32,             // kuş uçuşu üst sınır (karo)
  maxPathFactor: 1.6,           // yol uzunluğu <= kuş uçuşu x bu (aşırı dolambaç yok)
  maxLinksPerFactory: 3,        // bir Fabrikadan çıkan en çok yol
  maxCandidates: 6,             // yol hesabı için bakılan en yakın aday sayısı
  routeBudgetPerScan: 30,       // tarama başına en çok YENİ A* hesabı (sunucuyu kilitlemesin)
  intervalMs: 15000,            // bir yoldan kamyon çıkma aralığı
  jitterMs: 2500,
  maxTrucksPerLink: 2,
  maxTrucksTotal: 96,
  tilesPerSecond: 3.2,          // kamyon hızı
  minTravelMs: 3000,
  cargoBase: 300,               // Revizyon 45: ~2x (kamyon geliri çok düşüktü)
  cargoPerTile: 34,
  cargoMax: 1300,
  stackBonus: 0.8,              // yığındaki her ek Fabrika için yük artışı (en çok 5 fabrika sayılır)
  capRate: 0.55,                // Fabrika başına dakikalık konvoy geliri <= bu x o Fabrikanın geliri
  srcShare: 0.7,                // rakip Şehre giden yükte gönderenin payı (kalan Şehrin sahibine)
  raidShare: 0.5,               // yağmada yağmalayanın aldığı pay
});

const trucksPerMinute = () => 60000 / CONVOY_CONFIG.intervalMs;

function mulberry32(a) {
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ConvoySystem {
  /** @param {{map:object, combat:object, economy:object, seed?:number}} deps */
  constructor({ map, combat, economy, seed = 1 }) {
    this.map = map;
    this.combat = combat;
    this.economy = economy;
    this.rng = mulberry32((seed ^ 0x5eed0c01) >>> 0);
    this.links = new Map();      // anahtar (fabrika kökü * MAP_SIZE + şehir kökü) -> yol
    this.trucks = new Map();     // id -> kamyon
    this.nextId = 1;
    this.version = 1;            // yol listesi değişince artar (istemciye yalnızca değişince gönderilir)
    this._nextAt = new Map();    // yol anahtarı -> sıradaki kamyon zamanı (ms)
    this._lastScan = -Infinity;
    this._income = new Float64Array(OWNER_ARRAY_SIZE); // beklenen dakikalık konvoy geliri (HUD)
    this.stats = { launched: 0, delivered: 0, raided: 0, lost: 0, gold: 0 };
  }

  get time() { return this.combat.time; }

  _emit(evt) { this.combat.events.push(evt); }

  _alive(o) { return o >= OWNER.FIRST_PLAYER && o <= OWNER.LAST_PLAYER && this.combat.troops.isAlive(o); }

  /** İki oyuncu şu an savaşta mı? (birinin diğerine aktif saldırısı var). Müttefikler asla savaşta sayılmaz. */
  atWar(a, b) {
    if (a === b || a === OWNER.NONE || b === OWNER.NONE) return false;
    if (this.combat.diplomacy.areAllied(a, b)) return false;
    const k = this.combat.attackKeys;
    return k.has(`${a}:${b}`) || k.has(`${b}:${a}`);
  }

  /** Sahibin bitmiş yerleşim kökleri (Fabrika / Şehir) + yığın sayısı. */
  _builtRoots(owner, id) {
    const map = this.map;
    const out = [];
    const seen = new Set();
    for (const t of map.getOwnedBuildingTiles(owner, id)) {
      const r = map.rootOf(t);
      if (r < 0 || seen.has(r)) continue;
      seen.add(r);
      if (map.owner[r] === owner && map.isBuilt(r)) out.push(r);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  /** Yığındaki fabrika sayısına göre yük çarpanı ve o Fabrikanın dakikalık gelir tavanı. */
  _factoryCaps(root) {
    const n = Math.max(1, this.map.builtAt(root));
    const mult = 1 + CONVOY_CONFIG.stackBonus * (Math.min(n, 5) - 1);
    return { mult, capPerMin: CONVOY_CONFIG.capRate * factoryIncomePerMinute(n) };
  }

  _cargoFor(link) {
    const c = CONVOY_CONFIG;
    const { mult, capPerMin } = this._factoryCaps(link.f);
    const raw = Math.min(c.cargoMax, c.cargoBase + c.cargoPerTile * link.length) * mult;
    let linksOfFactory = 0;
    for (const l of this.links.values()) if (l.f === link.f) linksOfFactory++;
    const share = capPerMin / Math.max(1, linksOfFactory) / trucksPerMinute(); // bu yolun tavan payı (kamyon başına)
    return Math.max(0, Math.round(Math.min(raw, share)));
  }

  // -------------------------------------------------------------------
  // YOL TARAMASI
  // -------------------------------------------------------------------
  _scan() {
    const map = this.map;
    const c = CONVOY_CONFIG;
    let budget = c.routeBudgetPerScan;
    const factories = [];
    const cities = [];
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
      if (!this._alive(o)) continue;
      for (const r of this._builtRoots(o, 'FACTORY')) factories.push({ root: r, owner: o });
      for (const r of this._builtRoots(o, 'CITY')) cities.push({ root: r, owner: o });
    }
    const next = new Map();
    for (const f of factories) {
      const fx = map.xOf(f.root);
      const fy = map.yOf(f.root);
      const cands = [];
      for (const ct of cities) {
        if (this.atWar(f.owner, ct.owner)) continue;
        const crow = Math.hypot(map.xOf(ct.root) - fx, map.yOf(ct.root) - fy);
        if (crow < c.minRoadTiles || crow > c.maxRoadTiles) continue;
        cands.push({ ...ct, crow });
      }
      cands.sort((a, b) => a.crow - b.crow || a.root - b.root);
      const good = [];
      for (const ct of cands.slice(0, c.maxCandidates)) {
        if (!hasCachedRoad(map, f.root, ct.root)) {
          if (budget <= 0) continue;     // bütçe doldu: sonraki taramada denenir
          budget--;
        }
        const rt = roadRoute(map, f.root, ct.root);
        if (!rt.ok || rt.length > ct.crow * c.maxPathFactor || rt.length < c.minRoadTiles) continue;
        good.push({ ct, rt });
      }
      good.sort((a, b) => a.rt.length - b.rt.length || a.ct.root - b.ct.root);
      for (const { ct, rt } of good.slice(0, c.maxLinksPerFactory)) {
        const key = f.root * MAP_SIZE + ct.root;
        next.set(key, {
          key, f: f.root, c: ct.root, owner: f.owner, cityOwner: ct.owner, tiles: rt.tiles, length: rt.length,
          cargo: 0, // aşağıda hesaplanır
        });
      }
    }
    // değişim var mı? (anahtar kümesi ya da şehir sahibi)
    let changed = next.size !== this.links.size;
    if (!changed) for (const [k, l] of next) { const o = this.links.get(k); if (!o || o.cityOwner !== l.cityOwner || o.owner !== l.owner) { changed = true; break; } }
    this.links = next;
    for (const l of this.links.values()) l.cargo = this._cargoFor(l);
    this._income.fill(0);
    for (const l of this.links.values()) {
      const perMin = l.cargo * trucksPerMinute();
      if (l.cityOwner === l.owner) this._income[l.owner] += perMin;
      else { this._income[l.owner] += perMin * c.srcShare; this._income[l.cityOwner] += perMin * (1 - c.srcShare); }
    }
    for (const k of [...this._nextAt.keys()]) if (!this.links.has(k)) this._nextAt.delete(k);
    if (changed) this.version++;
  }

  /** Beklenen dakikalık konvoy geliri (HUD gelir göstergesi için). */
  incomePerMinute(owner) { return this._income[owner] || 0; }

  /** İstemciye giden yol listesi: [anahtar, fabrika sahibi, şehir sahibi, ara nokta karoları...] */
  roadList() {
    const out = [];
    for (const l of this.links.values()) out.push([l.key, l.owner, l.cityOwner, ...l.tiles]);
    return out;
  }

  // -------------------------------------------------------------------
  // KAMYONLAR
  // -------------------------------------------------------------------
  _trucksOfLink(key) {
    let n = 0;
    for (const t of this.trucks.values()) if (t.link === key) n++;
    return n;
  }

  /** Güzergâhın bir karosu `owner` ile savaştaki birine mi ait? (kuruluşta kontrol; savaş sonradan başlarsa yağma tick'te) */
  _routeBlocked(owner, tiles) {
    const total = routeLength(tiles);
    const steps = Math.max(1, Math.ceil(total));
    for (let i = 0; i <= steps; i++) {
      const p = routePoint(tiles, i / steps);
      const t = Math.floor(p.y) * MAP_WIDTH + Math.floor(p.x);
      const to = this.map.owner[t];
      if (to !== OWNER.NONE && to !== owner && this.atWar(owner, to)) return true;
    }
    return false;
  }

  _launch(link) {
    const c = CONVOY_CONFIG;
    const cargo = link.cargo > 0 ? link.cargo : this._cargoFor(link);
    if (cargo <= 0) return false;
    if (this._routeBlocked(link.owner, link.tiles)) return false;
    const now = this.time;
    const dur = Math.max(c.minTravelMs, Math.round((link.length / c.tilesPerSecond) * 1000));
    const truck = {
      id: this.nextId++, link: link.key, owner: link.owner, srcRoot: link.f, dstRoot: link.c, dstOwner: link.cityOwner,
      tiles: link.tiles, cargo, departAt: now, arriveAt: now + dur,
    };
    this.trucks.set(truck.id, truck);
    this.stats.launched++;
    this._emit({
      type: 'convoy:launch', id: truck.id, link: link.key, owner: truck.owner, to: truck.dstOwner,
      fromTile: link.f, toTile: link.c, cargo, departAt: now, arriveAt: truck.arriveAt, durationMs: dur,
    });
    return true;
  }

  _pos(truck, now) {
    const f = Math.max(0, Math.min(1, (now - truck.departAt) / Math.max(1, truck.arriveAt - truck.departAt)));
    const p = routePoint(truck.tiles, f);
    return Math.floor(p.y) * MAP_WIDTH + Math.floor(p.x);
  }

  _raid(truck, raider, tile, why) {
    this.trucks.delete(truck.id);
    const amount = Math.floor(truck.cargo * CONVOY_CONFIG.raidShare);
    if (this._alive(raider) && amount > 0) this.economy.add(raider, amount);
    this.stats.raided++;
    this.stats.gold += amount;
    this._emit({ type: 'convoy:raid', id: truck.id, owner: truck.owner, raider, amount, cargo: truck.cargo, tile, why });
  }

  _deliver(truck) {
    const map = this.map;
    this.trucks.delete(truck.id);
    const cur = map.owner[truck.dstRoot];
    const cityOk = map.building[truck.dstRoot] !== 0 && map.isBuilt(truck.dstRoot) && cur !== OWNER.NONE && this._alive(cur);
    if (!cityOk) {
      this.stats.lost++;
      this._emit({ type: 'convoy:lost', id: truck.id, owner: truck.owner, tile: truck.dstRoot, reason: 'city_lost' });
      return;
    }
    if (cur !== truck.owner && this.atWar(truck.owner, cur)) { this._raid(truck, cur, truck.dstRoot, 'city_captured'); return; }
    let ownerAmt = truck.cargo;
    let cityAmt = 0;
    if (cur !== truck.owner) {
      ownerAmt = Math.floor(truck.cargo * CONVOY_CONFIG.srcShare);
      cityAmt = truck.cargo - ownerAmt;
    }
    if (this._alive(truck.owner) && ownerAmt > 0) this.economy.add(truck.owner, ownerAmt);
    else ownerAmt = 0;
    if (cityAmt > 0) this.economy.add(cur, cityAmt);
    this.stats.delivered++;
    this.stats.gold += ownerAmt + cityAmt;
    this._emit({ type: 'convoy:arrive', id: truck.id, owner: truck.owner, to: cur, tile: truck.dstRoot, srcAmount: ownerAmt, dstAmount: cityAmt });
  }

  tick() {
    const now = this.time;
    const c = CONVOY_CONFIG;

    // Yoldaki kamyonlar: kaynak fabrika gitti mi, yağma, varış
    for (const t of [...this.trucks.values()]) {
      if (!this._alive(t.owner) || this.map.owner[t.srcRoot] !== t.owner) {
        this.trucks.delete(t.id);
        this.stats.lost++;
        this._emit({ type: 'convoy:lost', id: t.id, owner: t.owner, tile: t.srcRoot, reason: 'factory_lost' });
        continue;
      }
      const tile = this._pos(t, now);
      const to = this.map.owner[tile];
      if (to !== OWNER.NONE && to !== t.owner && this.atWar(t.owner, to)) { this._raid(t, to, tile, 'road'); continue; }
      if (now >= t.arriveAt) this._deliver(t);
    }

    // Yol taraması + yeni kamyonlar
    if (now - this._lastScan >= c.rescanMs) {
      this._lastScan = now;
      this._scan();
    }
    for (const l of this.links.values()) {
      if (!this._nextAt.has(l.key)) { this._nextAt.set(l.key, now + 3000 + Math.floor(this.rng() * c.intervalMs * 0.5)); continue; }
      if (now < this._nextAt.get(l.key)) continue;
      if (this.trucks.size >= c.maxTrucksTotal || this._trucksOfLink(l.key) >= c.maxTrucksPerLink) continue; // sıra kaybolmaz
      this._nextAt.set(l.key, now + c.intervalMs + Math.floor(this.rng() * c.jitterMs));
      this._launch(l);
    }
  }

  // -------------------------------------------------------------------
  // KAYIT / GERİ YÜKLEME (yollar türetilmiştir: geri yüklemede taramayla yeniden kurulur)
  // -------------------------------------------------------------------
  exportState() {
    return {
      nextId: this.nextId,
      trucks: [...this.trucks.values()].map((t) => ({ id: t.id, link: t.link, owner: t.owner, srcRoot: t.srcRoot, dstRoot: t.dstRoot, dstOwner: t.dstOwner, tiles: t.tiles, cargo: t.cargo, departAt: t.departAt, arriveAt: t.arriveAt })),
      nextAt: [...this._nextAt],
      stats: { ...this.stats },
    };
  }

  importState(s) {
    this.trucks.clear();
    this._nextAt.clear();
    this.links.clear();
    this._lastScan = -Infinity;
    this.version++;
    if (!s || typeof s !== 'object') return;
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const isOwner = (o) => Number.isInteger(o) && o >= OWNER.FIRST_PLAYER && o <= OWNER.LAST_PLAYER;
    const inMap = (t) => Number.isInteger(t) && t >= 0 && t < MAP_SIZE;
    this.nextId = Math.max(1, Math.floor(num(s.nextId, 1)));
    for (const t of Array.isArray(s.trucks) ? s.trucks : []) {
      if (!t || !isOwner(t.owner) || !inMap(t.srcRoot) || !inMap(t.dstRoot) || !Array.isArray(t.tiles) || t.tiles.length < 2 || !t.tiles.every(inMap)) continue;
      this.trucks.set(t.id, {
        id: t.id, link: num(t.link), owner: t.owner, srcRoot: t.srcRoot, dstRoot: t.dstRoot, dstOwner: isOwner(t.dstOwner) ? t.dstOwner : 0,
        tiles: t.tiles.slice(), cargo: num(t.cargo), departAt: num(t.departAt), arriveAt: num(t.arriveAt),
      });
      this.nextId = Math.max(this.nextId, t.id + 1);
    }
    for (const p of Array.isArray(s.nextAt) ? s.nextAt : []) if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) this._nextAt.set(p[0], p[1]);
    if (s.stats && typeof s.stats === 'object') for (const k of Object.keys(this.stats)) this.stats[k] = num(s.stats[k]);
  }
}
