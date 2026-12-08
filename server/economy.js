// =====================================================================
// VANTAGE: World PvP - server/economy.js
// SUNUCU YETKİLİ ALTIN EKONOMİSİ (maç içi).
//   - Pasif gelir: 5K taban + sahip olunan karo başına 90 (350 karodan sonra yarı oran)  [Revizyon 29]
//   - Bina geliri: Fabrika +12K/dk (yığındaki her ek Fabrika 0,92 katsayısıyla verimsizleşir), Liman +15K/dk (config.js -> ECONOMY).
//     YALNIZCA BİTMİŞ binalar gelir getirir; iskele (inşa halinde) sıfır verir.
//   - İNŞA: startBuild() altını düşer + iskele kurar; cancelBuild() altının %50'sini iade eder (config.js -> CONSTRUCTION)
//   - SINIRSIZ YIĞMA (Revizyon 27): seviye / yükseltme kaldırıldı. demolish() — "YIK": yığından bir bina kalkar
//     (iade yok; sahiplik sunucuda doğrulanır, delta ile yayılır)
//   - Fetih geliri: karo fethedilince (sahipsiz < düşman)
//   - Ani Ölüm: pasif + bina gelirine altın çarpanı (1,5x) uygulanır
//   - BİNA FİYAT MERDİVENİ: aynı türden her yeni bina bir sonrakini pahalandırır
//     (config.js -> buildingCost); tahsilat ve doğrulama burada, sunucuda yapılır.
// İnsan oyuncular ve Aktif AI Komutanlar aynı cüzdanı kullanır.
// =====================================================================
import {
  ECONOMY, BUILDINGS, GAME_RULES, buildingCost, tileIncomePerMinute, factoryIncomePerMinute, portIncomePerMinute,
} from '../js/config.js';
import { OWNER, OWNER_ARRAY_SIZE, BUILDING_CODE, packBuilding } from '../js/systems/Map.js';

export class Economy {
  /**
   * @param {{map:object, troops:object, combat:object}} deps
   */
  constructor({ map, troops, combat }) {
    this.map = map;
    this.troops = troops;
    this.combat = combat;
    this.gold = new Float64Array(OWNER_ARRAY_SIZE);
    this.income = new Float64Array(OWNER_ARRAY_SIZE); // dakikalık gelir (HUD için)
    this.conquestGain = new Float64Array(OWNER_ARRAY_SIZE); // gönderilmemiş fetih altını (balon için)
    this.suddenDeath = false;
    this.convoy = null; // Revizyon 43: ConvoySystem (varsa beklenen konvoy geliri HUD gelirine eklenir; altın varışta ödenir)
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) this.gold[o] = ECONOMY.startingGold;
  }

  setSuddenDeath(active) { this.suddenDeath = !!active; }

  getGold(owner) { return this.gold[owner]; }

  canAfford(owner, amount) { return this.gold[owner] >= amount; }

  /** Yeterliyse düşer ve true döner. */
  spend(owner, amount) {
    if (!(amount >= 0) || this.gold[owner] < amount) return false;
    this.gold[owner] -= amount;
    return true;
  }

  add(owner, amount) {
    this.gold[owner] = Math.min(ECONOMY.maxGold, this.gold[owner] + amount);
  }

  /** Sıradaki binanın altın fiyatı: sahibin elindeki aynı türden bina sayısına göre. */
  costOf(owner, buildingId) {
    return buildingCost(buildingId, this.map.countBuildings(owner, buildingId));
  }

  /**
   * "YIK": `tile`yi kaplayan kendi yığınından BİR bina kaldırır (iade YOK; fiyat merdiveni geri iner).
   * Yığında tek bina kalmışsa yerleşimin tamamı kalkar. Delta kaydedilir.
   * @returns {{ok:boolean, reason?:string, root?:number, remaining?:number, id?:string}}
   */
  demolish(owner, tile) {
    const map = this.map;
    if (!Number.isInteger(tile) || tile < 0 || tile >= map.size) return { ok: false, reason: 'invalid_payload' };
    const r = map.root[tile];
    if (r === 0 || map.building[tile] === 0) return { ok: false, reason: 'no_building' };
    if (map.owner[r - 1] !== owner) return { ok: false, reason: 'not_your_building' };
    if (map.pending[r - 1] > 0) return { ok: false, reason: 'under_construction' }; // iskele "YIK" ile değil, inşa iptaliyle kalkar
    const res = map.demolishOne(tile);
    if (!res.ok) return res;
    this.combat.recordBuilding(res.root, res.remaining > 0 ? packBuilding(BUILDING_CODE[res.id], res.remaining) : 0);
    return res;
  }

  /** Dakikalık brüt gelir (Ani Ölüm çarpanı dahil). */
  incomePerMinute(owner) {
    const map = this.map;
    let perMin = ECONOMY.baseIncomePerMinute + tileIncomePerMinute(map.tileCount[owner]);
    // Yalnızca BİTMİŞ binalar (countBuilt) gelir getirir; Fabrika yığınında verim basamaklı düşer, Liman da aynı kuralla (portIncomePerMinute)
    perMin += factoryIncomePerMinute(map.countBuilt(owner, 'FACTORY'));
    perMin += portIncomePerMinute(map.countBuilt(owner, 'PORT'));
    return this.suddenDeath ? perMin * GAME_RULES.suddenDeath.goldMultiplier : perMin;
  }

  /** Her oyun tick'inde çağrılır (Combat.tick'ten ÖNCE/SONRA fark etmez). */
  tick(dtSeconds) {
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
      if (!this.troops.isAlive(o)) { this.income[o] = 0; continue; }
      const perMin = this.incomePerMinute(o);
      // HUD'daki dakikalık gelire beklenen konvoy geliri eklenir; konvoy altını ayrıca kamyon VARINCA ödendiği için burada eklenmez
      this.income[o] = perMin + (this.convoy ? this.convoy.incomePerMinute(o) : 0);
      this.add(o, (perMin * dtSeconds) / 60);
    }
    // Fetih geliri
    const log = this.combat.drainConquests();
    for (let i = 0; i + 2 < log.length; i += 3) {
      const attacker = log[i];
      const prev = log[i + 1];
      const mult = Number.isFinite(log[i + 2]) ? log[i + 2] : 1; // güçlü hedef x1,5; zayıf hedef x0,5
      if (attacker < OWNER.FIRST_PLAYER || attacker > OWNER.LAST_PLAYER) continue;
      const gain = (prev === OWNER.NONE ? ECONOMY.conquestGoldNeutral : ECONOMY.conquestGoldEnemy) * mult;
      this.add(attacker, gain);
      this.conquestGain[attacker] += gain; // istemci balonu için: oyuncunun cebine GERÇEKTE giren fetih altını
    }
  }

  /**
   * Son çağrıdan beri her oyuncunun kazandığı GERÇEK fetih altını (oran çarpanları dahil).
   * Dönüş: [sahip, tutar, sahip, tutar, ...]; tutar yuvarlanır, 0 olanlar yazılmaz. Sunucu bunu sahibine yollar.
   */
  drainConquestGains() {
    const out = [];
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
      const v = this.conquestGain[o];
      if (v > 0) {
        const r = Math.round(v);
        if (r > 0) { out.push(o, r); this.conquestGain[o] = 0; }
        else this.conquestGain[o] = v; // 0,5'ten küçük kırıntı bir sonraki tick'e kalır
      }
    }
    return out;
  }

  // ----- Oda yedeği (server/roomSnapshot.js) -----
  exportState() {
    return { gold: Array.from(this.gold), suddenDeath: this.suddenDeath };
  }

  importState(s) {
    this.gold.fill(0);
    this.income.fill(0); // sonraki tick'te yeniden hesaplanır
    if (s && Array.isArray(s.gold)) {
      for (let i = 0; i < this.gold.length && i < s.gold.length; i++) {
        const v = s.gold[i];
        this.gold[i] = Number.isFinite(v) ? Math.max(0, Math.min(ECONOMY.maxGold, v)) : 0;
      }
    }
    this.suddenDeath = !!(s && s.suddenDeath);
  }

  /**
   * İNŞAYI BAŞLATIR (insan + AI ortak yolu): doğrulama, fiyat, altın, iskele yerleşimi, delta.
   * Altın yerleştirme ANINDA düşer; bina süre dolunca (Combat.construction) etkin olur.
   * @returns {{ok:boolean, reason?:string, root?:number, cost?:number, count?:number, stacked?:boolean, id?:number, endAt?:number, durationMs?:number, instant?:boolean}}
   */
  startBuild(owner, buildingId, tile) {
    const def = BUILDINGS[buildingId];
    if (!def) return { ok: false, reason: 'unknown_building' };
    const check = this.map.canPlaceBuilding(tile, owner, buildingId, this.combat.time);
    if (!check.ok) return check;
    const cost = this.costOf(owner, buildingId); // yerleştirmeden ÖNCE sayılır (iskeleler dahil)
    if (!this.canAfford(owner, cost)) return { ok: false, reason: 'not_enough_gold', cost };
    const res = this.combat.construction.start(owner, buildingId, tile, cost);
    if (!res.ok) return res;
    this.gold[owner] -= cost;
    return { ...res, cost };
  }

  /** İnşayı iptal eder: iskele kalkar, altının %50'si cüzdana döner. */
  cancelBuild(owner, constructionId) {
    const res = this.combat.construction.cancel(owner, constructionId);
    if (!res.ok) return res;
    this.add(owner, res.refund);
    return res;
  }

  /** AI Komutanlar için AIManager.economy arayüzü. `tile`: tıklanan (merkez) karo. */
  tryBuild(owner, buildingId, tile) {
    return this.startBuild(owner, buildingId, tile).ok;
  }
}
