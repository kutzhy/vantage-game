// =====================================================================
// VANTAGE: World PvP - js/systems/Construction.js
// İNŞA SİSTEMİ (Revizyon 29). SUNUCU YETKİLİDİR; DOM / Phaser / Node'a özel hiçbir şey yok.
//
//   - Bina artık ANINDA kurulmaz: yerleştirilince İSKELE olur (haritada `pending` sayacı > 0). İskele
//     savunmasızdır (bomba / fetih yıkar) ve inşa bitene kadar HİÇBİR getirisi / etkisi yoktur
//     (gelir, kapasite, karakol menzili, SAM, silo, liman). Tüketiciler map.countBuilt / map.isBuilt kullanır.
//   - Süre: config.js -> buildTimeMs (taban x (1 + 0,10 x aynı türden mevcut bina), en çok 25 sn).
//   - Oyuncu başına en çok 3 eşzamanlı inşa (CONSTRUCTION.maxConcurrent).
//   - İptal: altının %50'si iade edilir (iade tutarını çağıran sistem — Economy — cüzdana yazar).
//   - Yerleşim bomba / fetihle yıkılırsa kayıt düşer, iade YOKTUR.
//   - timeScale = 0: eski davranış (anında bitirir). Sunucu testleri için VANTAGE_BUILD_SCALE=0.
// =====================================================================
import { CONSTRUCTION, buildTimeMs } from '../config.js';
import { BUILDING_CODE, packBuilding } from './Map.js';

export class ConstructionSystem {
  /**
   * @param {{map:object, combat:object, timeScale?:number}} deps
   *   combat: `time` (oyun ms), `events` dizisi ve `recordBuilding(root, packed)` sağlar.
   */
  constructor({ map, combat, timeScale = 1 }) {
    this.map = map;
    this.combat = combat;
    this.timeScale = Number.isFinite(timeScale) && timeScale >= 0 ? timeScale : 1;
    this.records = new Map(); // id -> { id, root, owner, building, startAt, endAt, cost }
    this.nextId = 1;
    // Yığın tamamen kalkınca (bomba, fetih, yıkım) o köke ait kayıtlar iadesiz düşer
    map.onBuildingRemoved = (root) => this.dropRoot(root);
    // Fetihle devredilen yığının İSKELE parçaları (inşa halindekiler) geçmez: kayıtları iadesiz düşer; bitmiş binalar fetheden oyuncuya geçer
    map.onBuildingCaptured = (root) => this.dropRoot(root);
  }

  /** Sahibin şu an süren inşa sayısı. */
  countActive(owner) {
    let c = 0;
    for (const r of this.records.values()) if (r.owner === owner) c++;
    return c;
  }

  /** Sahibin süren inşalarının listesi (kopya). */
  listFor(owner) {
    const out = [];
    for (const r of this.records.values()) if (r.owner === owner) out.push({ ...r });
    return out;
  }

  /** Tüm süren inşalar (snapshot / istemci). */
  list() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }

  /**
   * Binayı iskele olarak yerleştirir. Altın tahsilatı ÇAĞIRANIN işidir (Economy.startBuild); burada yalnızca
   * doğrulama + yerleşim + kayıt. `cost` iadede kullanılmak üzere kayda yazılır.
   * @returns {{ok:boolean, reason?:string, root?:number, count?:number, stacked?:boolean, id?:number, endAt?:number, durationMs?:number, instant?:boolean}}
   */
  start(owner, buildingId, tile, cost = 0) {
    const map = this.map;
    const now = this.combat.time;
    if (this.timeScale > 0 && this.countActive(owner) >= CONSTRUCTION.maxConcurrent) {
      return { ok: false, reason: 'too_many_builds' };
    }
    const existing = map.countBuildings(owner, buildingId); // inşa halindekiler dahil (süre + fiyat merdiveni)
    const res = map.placeBuilding(tile, owner, buildingId, now);
    if (!res.ok) return res;
    const durationMs = Math.round(buildTimeMs(buildingId, existing) * this.timeScale);
    if (durationMs <= 0) {
      // Anında bitir (eski davranış / test anahtarı)
      this.combat.recordBuilding(res.root, packBuilding(BUILDING_CODE[buildingId], res.count, map.pending[res.root]));
      this._onBuilt(owner, buildingId, res.root, 0);
      return { ok: true, root: res.root, count: res.count, stacked: !!res.stacked, instant: true, durationMs: 0, endAt: now };
    }
    map.setPending(res.root, map.pending[res.root] + 1);
    const rec = {
      id: this.nextId++, root: res.root, owner, building: buildingId, startAt: now, endAt: now + durationMs, cost: Math.max(0, cost),
    };
    this.records.set(rec.id, rec);
    this.combat.recordBuilding(res.root, map.packedAt(res.root));
    this.combat.events.push({
      type: 'build:start', id: rec.id, owner, building: buildingId, root: res.root, startAt: rec.startAt, endAt: rec.endAt,
    });
    return { ok: true, root: res.root, count: res.count, stacked: !!res.stacked, id: rec.id, endAt: rec.endAt, durationMs };
  }

  /** Süresi dolan inşaları bitirir. Combat.tick içinden her tick çağrılır. */
  tick(now) {
    if (this.records.size === 0) return;
    const map = this.map;
    for (const rec of [...this.records.values()]) {
      if (rec.endAt > now) continue;
      this.records.delete(rec.id);
      const r = rec.root;
      if (map.root[r] !== r + 1 || map.owner[r] !== rec.owner || map.pending[r] < 1) continue; // yerleşim yok olmuş
      map.setPending(r, map.pending[r] - 1);
      this.combat.recordBuilding(r, map.packedAt(r));
      this.combat.events.push({ type: 'build:done', id: rec.id, owner: rec.owner, building: rec.building, root: r });
      this._onBuilt(rec.owner, rec.building, r, rec.id);
    }
  }

  /** Bina bittiğinde türe özgü anlık etki: Şehir -> GARNİZON (asker anında gelir) ve 'city:recruits' olayı. */
  _onBuilt(owner, building, root, id) {
    if (building !== 'CITY') return;
    const troops = this.combat.troops;
    const g = troops && typeof troops.grantCityRecruits === 'function' ? troops.grantCityRecruits(owner) : null;
    if (!g) return;
    const fx = troops.getCityEffects(owner);
    this.combat.events.push({
      type: 'city:recruits', id, owner, root, amount: g.amount, capBefore: g.capBefore, capAfter: g.capAfter,
      capPct: Math.round(((g.capAfter - g.capBefore) / Math.max(1, g.capBefore)) * 100), cities: fx.count, growthPct: fx.growthPct,
    });
  }

  /**
   * İnşayı iptal eder. Sahiplik doğrulanır. İade tutarını (altının %50'si) döndürür; cüzdana YAZMAZ.
   * @returns {{ok:boolean, reason?:string, refund?:number, root?:number, building?:string}}
   */
  cancel(owner, id) {
    const rec = this.records.get(id);
    if (!rec) return { ok: false, reason: 'no_construction' };
    if (rec.owner !== owner) return { ok: false, reason: 'not_yours' };
    const map = this.map;
    this.records.delete(id);
    const res = map.cancelOnePending(rec.root);
    if (!res.ok) return { ok: false, reason: 'no_construction' };
    // Yığın tamamen kalktıysa removeBuilding zaten buildingChanges(0) yazılması için çağırana bırakıldı
    this.combat.recordBuilding(rec.root, res.remaining > 0 ? map.packedAt(rec.root) : 0);
    this.combat.events.push({ type: 'build:cancel', id, owner, building: rec.building, root: rec.root });
    return { ok: true, refund: Math.floor(rec.cost * CONSTRUCTION.refundRatio), root: rec.root, building: rec.building };
  }

  /** Bir köke ait tüm kayıtları iadesiz düşürür (yerleşim bomba / fetihle yıkıldı). */
  dropRoot(root) {
    for (const rec of [...this.records.values()]) {
      if (rec.root !== root) continue;
      this.records.delete(rec.id);
      this.combat.events.push({ type: 'build:lost', id: rec.id, owner: rec.owner, building: rec.building, root });
    }
  }

  /** Bir sahibin tüm kayıtlarını düşürür (elendi). */
  dropOwner(owner) {
    for (const rec of [...this.records.values()]) if (rec.owner === owner) this.records.delete(rec.id);
  }

  // ----- Oda yedeği -----
  exportState() {
    return { nextId: this.nextId, records: this.list() };
  }

  /** Harita ÖNCE yüklenmiş olmalı: kayıtlar harita ile tutarsızsa (pending yok) atılır; fazla pending sayacı bitmiş sayılır. */
  importState(s, now = 0) {
    this.records.clear();
    const map = this.map;
    this.nextId = Math.max(1, Math.floor((s && s.nextId) || 1));
    const perRoot = new Map();
    for (const r of Array.isArray(s && s.records) ? s.records : []) {
      if (!r || !Number.isInteger(r.root) || r.root < 0 || r.root >= map.size) continue;
      if (map.root[r.root] !== r.root + 1 || map.owner[r.root] !== r.owner) continue;
      if (!Number.isFinite(r.endAt) || !Number.isInteger(r.id)) continue;
      const used = perRoot.get(r.root) || 0;
      if (used >= map.pending[r.root]) continue; // haritada bu kadar iskele yok
      perRoot.set(r.root, used + 1);
      this.records.set(r.id, {
        id: r.id, root: r.root, owner: r.owner, building: r.building, startAt: Number.isFinite(r.startAt) ? r.startAt : now,
        endAt: r.endAt, cost: Number.isFinite(r.cost) ? r.cost : 0,
      });
      this.nextId = Math.max(this.nextId, r.id + 1);
    }
    // Kaydı olmayan iskeleler (tutarsız yedek) bitmiş sayılır: sonsuza dek iskele kalmasın
    for (let t = 0; t < map.size; t++) {
      if (map.pending[t] > (perRoot.get(t) || 0)) map.setPending(t, perRoot.get(t) || 0);
    }
  }
}
