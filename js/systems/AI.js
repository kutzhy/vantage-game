// =====================================================================
// VANTAGE: World PvP - js/systems/AI.js
// 40 pasif kabile + boş slotları dolduran Aktif AI Komutanlar.
//
// Kabileler: fethedilmeyi bekleyen nötr topluluklar. Asla saldırmazlar,
// karar döngüsü çalıştırılmaz (sadece Troops sistemi askerlerini üretir).
//
// Aktif AI Komutanlar 3 aşamalı davranır:
//   1) 0-2 dk    : Uykuda (hiçbir şey yapmaz)
//   2) 2-4 dk    : Yavaş büyüme (sadece sahipsiz toprağa, düşük yüzdeyle)
//   3) 4 dk sonrası: Aktif saldırı ve genişleme
//
// Performans: AI karar döngüsü seyrek çalışır. Ekranda olmayan AI'lar
// 3 saniyede bir, ekranda olanlar 1 saniyede bir düşünür.
// =====================================================================
import { PASSIVE_TRIBES, BUILDINGS, buildingCost } from '../config.js';
import {
  GameMap,
  OWNER,
  TERRAIN,
  MAP_SIZE,
  ownerIdForTribe,
  isTribeOwner,
  mulberry32,
} from './Map.js';
import { TroopSystem, OWNER_KIND, TROOP_CONFIG } from './Troops.js';
import { Combat, COMBAT_CONFIG } from './Combat.js';

export const AI_PHASE = Object.freeze({ DORMANT: 1, SLOW_GROWTH: 2, ACTIVE: 3 });

export const AI_BEHAVIOR = Object.freeze({
  slowGrowthStartMs: 2 * 60 * 1000,  // 2. dakika
  activeStartMs: 4 * 60 * 1000,      // 4. dakika

  thinkOnScreenMs: 1000,
  thinkOffScreenMs: 3000,
  dormantRecheckMs: 5000,
  thinkJitter: 0.15,
  slowPhaseIntervalMultiplier: 2,

  tribeSpawnMinDistance: 9,   // Revizyon 44: harita 380x150 (eskiden 6)
  tribeClaimRadius: 2,
  commanderSpawnMinDistance: 14,  // Revizyon 45 (R44: 12; eskiden 7): en-iyi-aday örneklemesiyle birlikte düzgün dağılım
  commanderClaimRadius: 4,   // 4: 5x5 Füze Silosu başlangıç bölgesine sığar

  buildIntervalMs: 20000,
  navalIntervalMs: 15000,
  navalSampleTries: 40,
});

// 8 sıfat x 5 hayvan = 40 kabile ismi
const TRIBE_ADJECTIVES = ['Kızıl', 'Gümüş', 'Kara', 'Altın', 'Mavi', 'Yeşil', 'Beyaz', 'Demir'];
const TRIBE_ANIMALS = ['Kartal', 'Kurt', 'Ayı', 'Aslan', 'Şahin'];
export const TRIBE_NAMES = Object.freeze(
  TRIBE_ADJECTIVES.flatMap((adj) => TRIBE_ANIMALS.map((an) => `${adj} ${an}`))
);

export class AIManager {
  /**
   * @param {{map:GameMap, troops:TroopSystem, combat:Combat, seed?:number,
   *   economy?:{getGold:(o:number)=>number, tryBuild:(o:number,id:string,tile:number)=>boolean}|null}} deps
   */
  constructor({ map, troops, combat, seed = 4242, economy = null }) {
    this.map = map;
    this.troops = troops;
    this.combat = combat;
    this.economy = economy; // Opsiyonel: Altın/bina ekonomisi sonraki fazda bağlanır
    this.rng = mulberry32(seed);

    this.elapsedMs = 0;
    this.commanders = new Map(); // ownerId -> varlık
    this.tribes = [];            // { owner, name, tile }
    this.visibleOwners = new Set();
    this._nbr = new Int32Array(4);
    // GÜVENLİ MOD (Revizyon 28, ilk maç eğitimi): Komutanlar hiçbir zaman Aktif aşamaya geçmez; yalnızca sahipsiz
    // araziye yavaşça genişler, oyunculara / kabilelere saldırmaz, bina kurmaz, çıkarma yapmaz.
    this.safeMode = false;
  }

  // -------------------------------------------------------------------
  // KURULUM
  // -------------------------------------------------------------------
  /** 40 pasif kabileyi haritaya, oyuncu slotlarından bağımsız olarak yerleştirir. */
  setupTribes(excludeTiles = []) {
    const cfg = AI_BEHAVIOR;
    const tiles = this.map.findSpawnTiles(
      PASSIVE_TRIBES.count,
      cfg.tribeSpawnMinDistance,
      this.rng,
      excludeTiles
    );
    tiles.forEach((tile, i) => {
      const owner = ownerIdForTribe(i);
      this.map.claimArea(tile, cfg.tribeClaimRadius, owner);
      this.troops.register(owner, OWNER_KIND.TRIBE);
      this.tribes.push({ owner, name: TRIBE_NAMES[i % TRIBE_NAMES.length], tile });
    });
    return this.tribes;
  }

  /** Boş slotları dolduracak AI Komutanları yerleştirir ve yönetime alır. */
  setupCommanders(ownerIds, excludeTiles = []) {
    const cfg = AI_BEHAVIOR;
    const tiles = this.map.findSpawnTiles(
      ownerIds.length,
      cfg.commanderSpawnMinDistance,
      this.rng,
      excludeTiles
    );
    const placed = [];
    ownerIds.forEach((owner, i) => {
      if (i >= tiles.length) return;
      this.map.claimArea(tiles[i], cfg.commanderClaimRadius, owner);
      this.troops.register(owner, OWNER_KIND.AI_COMMANDER);
      this._addCommander(owner);
      placed.push({ owner, tile: tiles[i] });
    });
    return placed;
  }

  _addCommander(owner) {
    this.commanders.set(owner, {
      owner,
      aggression: 0.55 + this.rng() * 0.45,
      nextThinkAt: this.rng() * AI_BEHAVIOR.thinkOffScreenMs,
      nextBuildAt: AI_BEHAVIOR.activeStartMs + this.rng() * AI_BEHAVIOR.buildIntervalMs,
      nextNavalAt: AI_BEHAVIOR.activeStartMs + this.rng() * AI_BEHAVIOR.navalIntervalMs,
    });
  }

  /** Bağlantısı kopan insan oyuncunun toprağını AI devralır. */
  adoptOwner(owner) {
    if (!this.troops.isAlive(owner) || this.commanders.has(owner)) return false;
    this.troops.setKind(owner, OWNER_KIND.AI_COMMANDER);
    this._addCommander(owner);
    return true;
  }

  /** İnsan oyuncu geri bağlandığında kontrolü bırakır. */
  releaseOwner(owner) {
    if (!this.commanders.delete(owner)) return false;
    this.troops.setKind(owner, OWNER_KIND.HUMAN);
    return true;
  }

  // ----- Oda yedeği (server/roomSnapshot.js) -----
  exportState() {
    return {
      elapsedMs: this.elapsedMs,
      tribes: this.tribes.map((t) => ({ owner: t.owner, name: t.name, tile: t.tile })),
      commanders: [...this.commanders.values()].map((c) => ({ ...c })),
    };
  }

  /** Kabileler ve komutan kayıtları yedekten gelir; rastgele sayı üreteci yeni tohumla devam eder. */
  importState(s) {
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    this.elapsedMs = num(s && s.elapsedMs);
    this.tribes = [];
    this.commanders = new Map();
    for (const t of (s && Array.isArray(s.tribes) ? s.tribes : [])) {
      if (Number.isInteger(t.owner) && Number.isInteger(t.tile)) this.tribes.push({ owner: t.owner, name: String(t.name || ''), tile: t.tile });
    }
    for (const c of (s && Array.isArray(s.commanders) ? s.commanders : [])) {
      if (!Number.isInteger(c.owner)) continue;
      this.commanders.set(c.owner, {
        owner: c.owner,
        aggression: num(c.aggression, 0.7),
        nextThinkAt: num(c.nextThinkAt),
        nextBuildAt: num(c.nextBuildAt),
        nextNavalAt: num(c.nextNavalAt),
      });
    }
    this.visibleOwners = new Set();
  }

  /** Ekranda görünen sahipler (sunucu, oyuncuların kamera alanından hesaplar). */
  setVisibleOwners(owners) {
    this.visibleOwners = new Set(owners);
  }

  setSafeMode(on) { this.safeMode = !!on; }

  getPhase() {
    if (this.safeMode && this.elapsedMs >= AI_BEHAVIOR.slowGrowthStartMs) return AI_PHASE.SLOW_GROWTH;
    if (this.elapsedMs < AI_BEHAVIOR.slowGrowthStartMs) return AI_PHASE.DORMANT;
    if (this.elapsedMs < AI_BEHAVIOR.activeStartMs) return AI_PHASE.SLOW_GROWTH;
    return AI_PHASE.ACTIVE;
  }

  // -------------------------------------------------------------------
  // TICK
  // -------------------------------------------------------------------
  tick(dtSeconds) {
    this.elapsedMs += dtSeconds * 1000;
    const phase = this.getPhase();
    const cfg = AI_BEHAVIOR;

    for (const ent of this.commanders.values()) {
      if (this.elapsedMs < ent.nextThinkAt) continue;

      if (phase === AI_PHASE.DORMANT) {
        ent.nextThinkAt = this.elapsedMs + cfg.dormantRecheckMs;
        continue;
      }
      if (!this.troops.isAlive(ent.owner)) {
        ent.nextThinkAt = this.elapsedMs + cfg.thinkOffScreenMs * 4;
        continue;
      }

      this._think(ent, phase);

      let interval = this.visibleOwners.has(ent.owner) ? cfg.thinkOnScreenMs : cfg.thinkOffScreenMs;
      if (phase === AI_PHASE.SLOW_GROWTH) interval *= cfg.slowPhaseIntervalMultiplier;
      const jitter = 1 + (this.rng() * 2 - 1) * cfg.thinkJitter;
      ent.nextThinkAt = this.elapsedMs + interval * jitter;
    }
  }

  // -------------------------------------------------------------------
  // KARAR MANTIĞI
  // -------------------------------------------------------------------
  _think(ent, phase) {
    const owner = ent.owner;
    this._answerProposals(ent);

    const my = this.troops.getTroops(owner);
    const fill = this.troops.getFillRatio(owner);
    const active = this.combat.countActiveAttacks(owner);

    // 2. Aşama: yavaş büyüme, sadece sahipsiz toprağa
    if (phase === AI_PHASE.SLOW_GROWTH) {
      if (fill < 0.4 || active >= 1) return;
      const border = this._scanBorder(owner);
      if (!border.has(OWNER.NONE)) return;
      this.combat.launchAttack(owner, OWNER.NONE, fill > 0.75 ? 35 : 25); // Revizyon 41: kimlik = KARE paketi (35 = 120 karo, 25 = 60 karo)
      return;
    }

    // 3. Aşama: aktif saldırı ve genişleme
    this._considerBuilding(ent);

    const maxActive = ent.aggression > 0.8 ? 3 : 2;
    if (active >= maxActive) return;
    const reserve = 0.3 + (1 - ent.aggression) * 0.2;
    if (fill < reserve) return;

    const border = this._scanBorder(owner);
    const choice = this._chooseTarget(ent, border, my);

    if (choice) {
      const pct = this._choosePercent(choice.target, my, fill);
      const res = this.combat.launchAttack(owner, choice.target, pct);
      if (res.ok) return;
    }

    // Kara hedefi yoksa veya saldırı başarısızsa deniz çıkarmasını dene
    if (this.elapsedMs >= ent.nextNavalAt) {
      ent.nextNavalAt = this.elapsedMs + AI_BEHAVIOR.navalIntervalMs;
      this._tryNaval(ent, fill > 0.6 ? 35 : 25);
    }
  }

  _answerProposals(ent) {
    const owner = ent.owner;
    for (const from of this.combat.diplomacy.getIncomingProposals(owner)) {
      const strongEnough = this.troops.getTroops(from) >= this.troops.getTroops(owner) * 0.6;
      if (strongEnough || this.rng() < 0.4) this.combat.acceptAlliance(owner, from);
      else this.combat.rejectAlliance(owner, from);
    }
  }

  /** Sınır komşularını ve her biriyle ortak sınır uzunluğunu döndürür. */
  _scanBorder(owner) {
    const map = this.map;
    const counts = new Map();
    const nb = this._nbr;
    const own = map.owner;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (own[i] !== owner) continue;
      const n = map.getNeighbors(i, nb);
      for (let k = 0; k < n; k++) {
        const j = nb[k];
        if (map.terrain[j] === TERRAIN.WATER) continue;
        const t = own[j];
        if (t !== owner) counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return counts;
  }

  _chooseTarget(ent, border, myTroops) {
    const owner = ent.owner;
    let best = null;
    for (const [target, length] of border) {
      if (target !== OWNER.NONE) {
        if (!this.troops.isAlive(target)) continue;
        if (this.combat.diplomacy.areAllied(owner, target)) continue;
      }
      const theirTroops = target === OWNER.NONE ? 0 : this.troops.getTroops(target);

      // Güçlü komşuya saldırmaktan kaçın (saldırganlık eşiği)
      if (target !== OWNER.NONE) {
        const attackPower = myTroops * 0.5;
        if (attackPower < theirTroops * (1.4 - ent.aggression * 0.6)) continue;
      }

      let score = Math.min(length, 40) * 0.5;
      if (target === OWNER.NONE) score += 40;
      else {
        score += Math.max(-1, Math.min(1, (myTroops - theirTroops) / Math.max(1, myTroops))) * 60;
        if (isTribeOwner(target)) score += 25;                       // kolay av
        if (this.combat.diplomacy.isTraitor(target)) score += 30;    // [HAİN] 2x kolay
      }
      if (!best || score > best.score) best = { target, score };
    }
    return best;
  }

  _choosePercent(target, myTroops, fill) {
    if (target === OWNER.NONE) return fill > 0.7 ? 35 : 25;
    const ratio = myTroops / (this.troops.getTroops(target) + 1);
    if (ratio > 3) return fill > 0.8 ? 75 : 50;
    if (ratio > 1.5) return 35;
    return 25;
  }

  _tryNaval(ent, percent) {
    const owner = ent.owner;
    const map = this.map;
    const ports = [...map.getOwnedBuildingTiles(owner, 'PORT')].filter((t) => map.isBuilt(t)); // iskele liman çıkarma yapamaz
    if (ports.length === 0) return false;
    const port = ports[Math.floor(this.rng() * ports.length)];

    for (let t = 0; t < AI_BEHAVIOR.navalSampleTries; t++) {
      const dest = Math.floor(this.rng() * MAP_SIZE);
      if (map.terrain[dest] === TERRAIN.WATER || !map.isCoastal(dest)) continue;
      const destOwner = map.owner[dest];
      if (destOwner === owner) continue;
      if (destOwner !== OWNER.NONE && !this.troops.isAlive(destOwner)) continue;
      if (destOwner !== OWNER.NONE && this.combat.diplomacy.areAllied(owner, destOwner)) continue;
      if (!map.sharesWaterBody(port, dest)) continue;
      const res = this.combat.launchNavalInvasion(owner, port, dest, percent);
      if (res.ok) return true;
    }
    return false;
  }

  /** Ekonomi bağlıysa: Altın yeterse Şehir / Savunma Karakolu / Liman inşa et. */
  _considerBuilding(ent) {
    if (!this.economy || this.elapsedMs < ent.nextBuildAt) return;
    ent.nextBuildAt = this.elapsedMs + AI_BEHAVIOR.buildIntervalMs;

    const owner = ent.owner;
    const gold = this.economy.getGold(owner);
    const map = this.map;

    // Fiyat merdiveni nedeniyle sınırlar: en çok 4 Şehir, 1 Liman, 6 Savunma Karakolu
    const wantOrder = [];
    if (map.countBuildings(owner, 'CITY') < 4) wantOrder.push('CITY');
    if (map.countBuildings(owner, 'PORT') < 1) wantOrder.push('PORT');
    if (map.countBuildings(owner, 'DEFENSE_POST') < 6) wantOrder.push('DEFENSE_POST');

    // Bina çok karoludur (2x2 / 3x3): rastgele sahip olunan karolarda sığan bir yer ara
    const now = this.combat.time;
    for (const id of wantOrder) {
      if (gold < buildingCost(id, map.countBuildings(owner, id))) continue;
      for (let t = 0; t < 40; t++) {
        const i = Math.floor(this.rng() * MAP_SIZE);
        if (map.owner[i] !== owner || map.terrain[i] === TERRAIN.WATER) continue;
        if (!map.canPlaceBuilding(i, owner, id, now).ok) continue;
        if (this.economy.tryBuild(owner, id, i)) return;
      }
    }
  }
}
