// =====================================================================
// VANTAGE: World PvP - js/systems/Troops.js
// Asker üretimi ve kapasite. Sunucu yetkilidir.
//
// Üretim formülü (OpenFront modeli):
//   artış/sn = (10 + asker^0.73 / 4) * (1 - asker / kapasite)
// Kapasiteye yaklaştıkça yavaşlar; 50K kapasitede en hızlı büyüme
// kapasitenin yaklaşık %42'sinde gerçekleşir.
//
// Kapasite: başlangıç 50.000 + her Şehir +25K (Revizyon 27: seviye yok; yığındaki her Şehir ayrı sayılır, üst sınır yok).
// Ani Ölüm (moda göre: casual 10. dk, ranked 15. dk): asker üretimi kalıcı olarak 2x.
// =====================================================================
import { GAME_RULES, CITY_CAPACITY, CITY_EFFECTS } from '../config.js';
import { GameMap, OWNER, OWNER_ARRAY_SIZE } from './Map.js';

export const OWNER_KIND = Object.freeze({
  NONE: 0,
  HUMAN: 1,
  AI_COMMANDER: 2,
  TRIBE: 3,
});

export const TROOP_CONFIG = Object.freeze({
  baseMaxTroops: 50000,
  cityBonus: CITY_CAPACITY,         // her Şehir +25K kapasite (yığındaki her bina ayrı sayılır)
  cityRecruitRatio: CITY_EFFECTS.recruitRatio,        // Şehir biter bitmez artan kapasitenin bu kadarı asker olarak gelir (Revizyon 36)
  cityGrowthBonusPerCity: CITY_EFFECTS.growthBonusPerCity, // asker üretimine Şehir başına çarpan eki
  cityGrowthBonusMax: CITY_EFFECTS.growthBonusMax,

  // OpenFront büyüme formülü sabitleri
  growthBase: 10,
  growthExponent: 0.73,
  growthDivisor: 4,

  // Formül her saniye uygulanır (sürekli olarak dt ile ölçeklenir)
  suddenDeathMultiplier: GAME_RULES.suddenDeath.soldierMultiplier,

  // Kabileler: küçük kapasite, yavaş büyüme
  tribeMaxTroops: 20000,
  tribeGrowthScale: 0.5,

  // Kapasite aşıldığında (şehir kaybı vb.) fazlalık saniyede %5 erir
  overCapDecayPerSecond: 0.05,

  // Başlangıç askerleri
  startTroops: Object.freeze({
    [OWNER_KIND.HUMAN]: 8000,
    [OWNER_KIND.AI_COMMANDER]: 8000,
    [OWNER_KIND.TRIBE]: 4000,
  }),
});

/**
 * Saf fonksiyon: saniyedeki ham asker artışı (çarpanlar hariç).
 * İstemci önizlemesi de kullanabilir.
 */
export function troopGrowthPerSecond(troops, maxTroops) {
  if (maxTroops <= 0 || troops >= maxTroops) return 0;
  const base =
    TROOP_CONFIG.growthBase +
    Math.pow(troops, TROOP_CONFIG.growthExponent) / TROOP_CONFIG.growthDivisor;
  return base * (1 - troops / maxTroops);
}

export class TroopSystem {
  /** @param {GameMap} gameMap */
  constructor(gameMap) {
    this.map = gameMap;
    this.troops = new Float64Array(OWNER_ARRAY_SIZE);
    this.kind = new Uint8Array(OWNER_ARRAY_SIZE);
    this.eliminated = new Uint8Array(OWNER_ARRAY_SIZE);
    this.registered = []; // kayıtlı sahip ID'leri
    this.suddenDeath = false;
  }

  // ----- Kayıt -----
  register(ownerId, kind, startTroops = TROOP_CONFIG.startTroops[kind] ?? 0) {
    if (ownerId === OWNER.NONE) return;
    if (this.kind[ownerId] === OWNER_KIND.NONE) this.registered.push(ownerId);
    this.kind[ownerId] = kind;
    this.eliminated[ownerId] = 0;
    this.troops[ownerId] = startTroops;
  }

  /** Bir sahibin türünü değiştirir (örn. insan koptu -> AI devraldı). */
  setKind(ownerId, kind) {
    if (this.kind[ownerId] !== OWNER_KIND.NONE) this.kind[ownerId] = kind;
  }

  getKind(ownerId) { return this.kind[ownerId]; }
  isTribe(ownerId) { return this.kind[ownerId] === OWNER_KIND.TRIBE; }
  isRegistered(ownerId) { return this.kind[ownerId] !== OWNER_KIND.NONE; }
  isAlive(ownerId) {
    return this.kind[ownerId] !== OWNER_KIND.NONE && this.eliminated[ownerId] === 0;
  }

  eliminate(ownerId) {
    this.eliminated[ownerId] = 1;
    this.troops[ownerId] = 0;
  }

  // ----- Ani Ölüm -----
  setSuddenDeath(active) { this.suddenDeath = !!active; }

  // ----- Asker miktarı -----
  getTroops(ownerId) { return this.troops[ownerId]; }

  getMaxTroops(ownerId) {
    if (this.kind[ownerId] === OWNER_KIND.TRIBE) return TROOP_CONFIG.tribeMaxTroops;
    // Her Şehir (yığındaki her bina dahil) +cityBonus kapasite ekler; Şehir sayısında üst sınır yoktur
    const cap = TROOP_CONFIG.baseMaxTroops + this.map.countBuilt(ownerId, 'CITY') * TROOP_CONFIG.cityBonus;
    return cap;
  }

  /** Şehir etkileri (kart / HUD metni için): sayı, kapasite artışı (% taban), üretim bonusu (%). Kabileler Şehir taşımaz. */
  getCityEffects(ownerId) {
    const count = this.kind[ownerId] === OWNER_KIND.TRIBE ? 0 : this.map.countBuilt(ownerId, 'CITY');
    const capBonus = count * TROOP_CONFIG.cityBonus;
    return {
      count,
      capBonus,
      capPct: Math.round((capBonus / TROOP_CONFIG.baseMaxTroops) * 100),
      growthPct: Math.round(this.cityGrowthMultiplier(count) * 100) - 100,
    };
  }

  /** Şehir sayısının asker üretimine çarpanı: 1 + 0,05 x Şehir (en çok 1,5). */
  cityGrowthMultiplier(count) {
    return 1 + Math.min(TROOP_CONFIG.cityGrowthBonusMax, Math.max(0, count) * TROOP_CONFIG.cityGrowthBonusPerCity);
  }

  /**
   * Bir Şehir BİTTİĞİNDE çağrılır (Construction): kapasite zaten arttı; artan kapasitenin cityRecruitRatio'su kadar asker
   * anında gelir (kapasiteyi aşmaz). Dönüş: { amount, capBefore, capAfter } (sahip ölüyse null).
   */
  grantCityRecruits(ownerId) {
    if (!this.isAlive(ownerId) || this.kind[ownerId] === OWNER_KIND.TRIBE) return null;
    const capAfter = this.getMaxTroops(ownerId);
    const capBefore = capAfter - TROOP_CONFIG.cityBonus;
    const amount = this.addTroops(ownerId, Math.floor(TROOP_CONFIG.cityBonus * TROOP_CONFIG.cityRecruitRatio));
    return { amount: Math.floor(amount), capBefore, capAfter };
  }

  getFillRatio(ownerId) {
    const max = this.getMaxTroops(ownerId);
    return max > 0 ? this.troops[ownerId] / max : 0;
  }

  /** Eklenen gerçek miktarı döndürür (kapasite üstüne çıkmaz). */
  addTroops(ownerId, amount) {
    if (!this.isAlive(ownerId) || amount <= 0) return 0;
    const room = Math.max(0, this.getMaxTroops(ownerId) - this.troops[ownerId]);
    const added = Math.min(amount, room);
    this.troops[ownerId] += added;
    return added;
  }

  /** Çıkarılan gerçek miktarı döndürür (sıfırın altına inmez). */
  removeTroops(ownerId, amount) {
    if (amount <= 0) return 0;
    const removed = Math.min(amount, this.troops[ownerId]);
    this.troops[ownerId] -= removed;
    return removed;
  }

  setTroops(ownerId, amount) {
    this.troops[ownerId] = Math.max(0, amount);
  }

  // ----- Üretim -----
  /** Çarpanlar dahil saniyedeki asker artışı. */
  getGrowthRate(ownerId) {
    const max = this.getMaxTroops(ownerId);
    let rate = troopGrowthPerSecond(this.troops[ownerId], max);

    if (this.kind[ownerId] === OWNER_KIND.TRIBE) {
      rate *= TROOP_CONFIG.tribeGrowthScale;
    } else {
      rate *= this.map.getStraitBonus(ownerId).troopMultiplier;
      rate *= this.cityGrowthMultiplier(this.map.countBuilt(ownerId, 'CITY')); // Şehir başına +%5 üretim (en çok +%50)
    }
    if (this.suddenDeath) rate *= TROOP_CONFIG.suddenDeathMultiplier;
    return rate;
  }

  /** Tüm canlı sahiplerin askerlerini dt saniye ilerletir. */
  tick(dtSeconds) {
    for (const ownerId of this.registered) {
      if (this.eliminated[ownerId]) continue;

      if (this.map.tileCount[ownerId] === 0) {
        this.eliminate(ownerId);
        continue;
      }

      const max = this.getMaxTroops(ownerId);
      const current = this.troops[ownerId];

      if (current > max) {
        const excess = current - max;
        this.troops[ownerId] = Math.max(
          max,
          current - excess * TROOP_CONFIG.overCapDecayPerSecond * dtSeconds
        );
        continue;
      }

      const add = this.getGrowthRate(ownerId) * dtSeconds;
      this.troops[ownerId] = Math.min(max, current + add);
    }
  }

  // ----- Ağ / UI -----
  getPublicState(ownerId) {
    return {
      troops: Math.floor(this.troops[ownerId]),
      max: this.getMaxTroops(ownerId),
      fill: this.getFillRatio(ownerId),
      growthPerSecond: this.getGrowthRate(ownerId),
    };
  }

  /** Tüm kayıtlı sahiplerin tamsayı asker listesi (periyodik senkron için). */
  getSnapshot() {
    const out = [];
    for (const ownerId of this.registered) {
      out.push([ownerId, Math.floor(this.troops[ownerId])]);
    }
    return out;
  }

  // ----- Oda yedeği (sunucu yeniden başlayınca maç kurtarma; server/roomSnapshot.js) -----
  /** JSON'a yazılabilir tam durum. */
  exportState() {
    return {
      troops: Array.from(this.troops),
      kind: Array.from(this.kind),
      eliminated: Array.from(this.eliminated),
      registered: [...this.registered],
      suddenDeath: this.suddenDeath,
    };
  }

  /** exportState() çıktısını yükler (bozuk / eksik değerler sıfır sayılır). */
  importState(s) {
    const num = (v) => (Number.isFinite(v) ? v : 0);
    const load = (ta, list) => {
      ta.fill(0);
      if (Array.isArray(list)) for (let i = 0; i < ta.length && i < list.length; i++) ta[i] = num(list[i]);
    };
    load(this.troops, s && s.troops);
    load(this.kind, s && s.kind);
    load(this.eliminated, s && s.eliminated);
    this.registered = Array.isArray(s && s.registered)
      ? s.registered.filter((o) => Number.isInteger(o) && o > 0 && o < OWNER_ARRAY_SIZE && this.kind[o] !== OWNER_KIND.NONE)
      : [];
    this.suddenDeath = !!(s && s.suddenDeath);
  }
}
