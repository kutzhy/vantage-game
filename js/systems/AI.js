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
//   3) Aktif saldırı ve genişleme: bot başına 3:30-5:00 arasında başlar (Revizyon 85; hepsi aynı anda uyanmaz)
//      Revizyon B2a (2-B): odada ilk 3 maçını oynayan (yeni) oyuncu varsa aktif aşama NOMİNAL 4:00 yerine 6:00'da başlar (bot başına 5:30-7:00;
//      kişilik farkları korunur). YALNIZCA zaman kayar: altın / asker / hız bonusu YOKTUR (setNewcomerDelay).
//
// Revizyon 85: 4 kişilik (Saldırgan / Savunmacı / Ekonomist / Fırsatçı) + nötr (devralınan oyuncu, eski yedek). Kişilik yalnızca KARAR
// ağırlıklarını değiştirir; altın / asker / hız bonusu YOKTUR. Bir botun karar hatası tick'i düşürmez (tick içinde yakalanır).
//
// Performans: AI karar döngüsü seyrek çalışır. Ekranda olmayan AI'lar
// 3 saniyede bir, ekranda olanlar 1 saniyede bir düşünür.
// =====================================================================
import { PASSIVE_TRIBES, buildingCost } from '../config.js';
import {
  OWNER,
  TERRAIN,
  MAP_SIZE,
  ownerIdForTribe,
  isTribeOwner,
  mulberry32,
} from './Map.js';
import { OWNER_KIND } from './Troops.js';

export const AI_PHASE = Object.freeze({ DORMANT: 1, SLOW_GROWTH: 2, ACTIVE: 3 });

/**
 * Revizyon B2a (2-B): yeni oyuncu koruması. Odada SAYILAN maçı `matches`'ten az olan insan varsa botların aktif aşaması geç başlar
 * (nominal 4:00 -> `activeStartMs`). Altın / asker / hız bonusu YOK; yalnızca saldırıya geçiş gecikir. Karar sunucudadır (server.js createGame).
 */
export const NEWCOMER_AI = Object.freeze({
  matches: 3,                    // sayılan (eğitim / özel / terk edilen hariç) maç sayısı eşiği: bu kadar maç oynayan artık yeni değildir
  activeStartMs: 6 * 60 * 1000,  // yeni oyuncu odasında nominal aktif aşama başlangıcı
});

export const AI_BEHAVIOR = Object.freeze({
  slowGrowthStartMs: 2 * 60 * 1000,  // 2. dakika
  activeStartMs: 4 * 60 * 1000,      // 4. dakika

  thinkOnScreenMs: 1000,
  thinkOffScreenMs: 3000,
  dormantRecheckMs: 5000,
  thinkJitter: 0.15,
  slowPhaseIntervalMultiplier: 2,

  tribeSpawnMinDistance: 9,   // Revizyon 44 (harita 380x150 iken; B haritasında 600x240 aynı değer geçerli) (eskiden 6)
  tribeClaimRadius: 2,
  commanderSpawnMinDistance: 14,  // Revizyon 45 (R44: 12; eskiden 7): en-iyi-aday örneklemesiyle birlikte düzgün dağılım
  commanderClaimRadius: 4,   // 4: 5x5 Füze Silosu başlangıç bölgesine sığar

  buildIntervalMs: 20000,
  navalIntervalMs: 15000,
  navalSampleTries: 40,
});

// ---------------------------------------------------------------------
// KİŞİLİKLER (Revizyon 85, 3-B): bot başına BİR KEZ atanır. Hiçbiri altın / asker / hız BONUSU vermez; yalnızca KARAR ağırlıkları
// ve aktif aşamaya geçiş zamanı (3:30 - 5:00 aralığında) değişir. "neutral": eski davranış (devralınan oyuncu ve eski yedekler).
//   aggression      : [en az, en çok] (bot başına tohumlu rastgele)
//   activeAt        : [en erken, en geç] aktif aşama başlangıcı (ms)
//   maxActiveDelta  : eşzamanlı saldırı sayısına eklenir (en az 1)
//   reserveShift    : saldırıdan önce saklanan asker oranına eklenir
//   cautionShift    : + ise güçlü komşudan daha çok kaçınır, - ise cesur
//   neutralBonus / tribeBonus / traitorBonus / weakWeight : hedef puanı ağırlıkları
//   buildIntervalScale, cityCap, portCap, postCap          : inşa temposu ve üst sınırlar (fiyat merdiveni yine geçerlidir)
//   factoryCap, factoryPerCity (Revizyon B2b-5)            : Fabrika sayısı hedefi = min(factoryCap, ceil(Şehir sayısı x factoryPerCity)); 0 = Fabrika kurmaz
// ---------------------------------------------------------------------
export const AI_PERSONALITIES = Object.freeze({
  neutral: Object.freeze({
    id: 'neutral', label: 'Dengeli', aggression: [0.7, 0.7], activeAt: [4 * 60 * 1000, 4 * 60 * 1000],
    maxActiveDelta: 0, reserveShift: 0, cautionShift: 0, neutralBonus: 0, tribeBonus: 0, traitorBonus: 0, weakWeight: 1,
    buildIntervalScale: 1, cityCap: 4, portCap: 1, postCap: 6, factoryCap: 0, factoryPerCity: 0,
  }),
  aggressive: Object.freeze({
    id: 'aggressive', label: 'Saldırgan', aggression: [0.75, 0.95], activeAt: [3.5 * 60 * 1000, 4 * 60 * 1000],
    maxActiveDelta: 0, reserveShift: 0, cautionShift: 0, neutralBonus: 10, tribeBonus: 10, traitorBonus: 10, weakWeight: 1,
    buildIntervalScale: 1.1, cityCap: 4, portCap: 1, postCap: 4, factoryCap: 0, factoryPerCity: 0,
  }),
  defensive: Object.freeze({
    id: 'defensive', label: 'Savunmacı', aggression: [0.55, 0.7], activeAt: [4.25 * 60 * 1000, 5 * 60 * 1000],
    maxActiveDelta: 0, reserveShift: 0.05, cautionShift: 0.1, neutralBonus: 10, tribeBonus: 0, traitorBonus: 0, weakWeight: 1,
    buildIntervalScale: 0.9, cityCap: 4, portCap: 1, postCap: 6, factoryCap: 0, factoryPerCity: 0,
  }),
  economist: Object.freeze({
    id: 'economist', label: 'Ekonomist', aggression: [0.55, 0.75], activeAt: [4 * 60 * 1000, 5 * 60 * 1000],
    maxActiveDelta: 0, reserveShift: 0.05, cautionShift: 0.05, neutralBonus: 10, tribeBonus: 0, traitorBonus: 0, weakWeight: 0.9,
    buildIntervalScale: 0.85, cityCap: 4, portCap: 1, postCap: 5, factoryCap: 2, factoryPerCity: 0.5,
  }),
  opportunist: Object.freeze({
    id: 'opportunist', label: 'Fırsatçı', aggression: [0.65, 0.9], activeAt: [3.75 * 60 * 1000, 4.75 * 60 * 1000],
    maxActiveDelta: 0, reserveShift: 0, cautionShift: 0, neutralBonus: 0, tribeBonus: 15, traitorBonus: 20, weakWeight: 1.3,
    buildIntervalScale: 1, cityCap: 4, portCap: 1, postCap: 5, factoryCap: 0, factoryPerCity: 0,
  }),
});
/** Atama sırası (4 kişilik takım; "neutral" atanmaz). */
export const AI_PERSONALITY_ORDER = Object.freeze(['aggressive', 'defensive', 'economist', 'opportunist']);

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
    this._persCount = 0;
    this.errorCount = 0;        // Revizyon 85 (1-B): bot başına yakalanan karar hataları (toplam)
    this.tribes = [];            // { owner, name, tile }
    this.visibleOwners = new Set();
    this._nbr = new Int32Array(4);
    // GÜVENLİ MOD (Revizyon 28, ilk maç eğitimi): Komutanlar hiçbir zaman Aktif aşamaya geçmez; yalnızca sahipsiz
    // araziye yavaşça genişler, oyunculara / kabilelere saldırmaz, bina kurmaz, çıkarma yapmaz.
    this.safeMode = false;
    this.passive = false; // Revizyon 57: eğitimde botlar HİÇBİR şey yapmaz (ne saldırı ne genişleme)
    this.activeShiftMs = 0; // Revizyon B2a: yeni oyuncu odasında aktif aşama kayması (setNewcomerDelay); 0 = normal oda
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
  setupCommanders(ownerIds, excludeTiles = [], presetTiles = null) {
    const cfg = AI_BEHAVIOR;
    // Revizyon E: simetrik dağılım (spawnLayout.js) hazır bot karoları verirse onlar kullanılır; yoksa eski en-iyi-aday yöntemi
    const tiles = presetTiles && presetTiles.length >= ownerIds.length
      ? presetTiles
      : this.map.findSpawnTiles(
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

  /**
   * @param {number} owner
   * @param {boolean} [neutral] true: nötr kişilik (devralınan oyuncu); false: sıradaki kişilik (tohumlu, dağılım eşit)
   */
  _addCommander(owner, neutral = false) {
    let pid = 'neutral';
    if (!neutral) {
      if (this._persOffset === undefined) this._persOffset = Math.floor(this.rng() * AI_PERSONALITY_ORDER.length);
      pid = AI_PERSONALITY_ORDER[(this._persOffset + this._persCount++) % AI_PERSONALITY_ORDER.length];
    }
    const P = AI_PERSONALITIES[pid];
    const between = (r) => r[0] + this.rng() * (r[1] - r[0]);
    const activeAt = between(P.activeAt) + this.activeShiftMs;
    this.commanders.set(owner, {
      owner,
      personality: pid,
      aggression: between(P.aggression),
      activeAt,
      nextThinkAt: this.rng() * AI_BEHAVIOR.thinkOffScreenMs,
      nextBuildAt: activeAt + this.rng() * AI_BEHAVIOR.buildIntervalMs,
      nextNavalAt: activeAt + this.rng() * AI_BEHAVIOR.navalIntervalMs,
    });
  }

  /** Bot kişiliği (bilinmeyen ya da eski kayıt: nötr). */
  _p(ent) {
    return AI_PERSONALITIES[ent.personality] || AI_PERSONALITIES.neutral;
  }

  /** Bağlantısı kopan insan oyuncunun toprağını AI devralır. */
  adoptOwner(owner) {
    if (!this.troops.isAlive(owner) || this.commanders.has(owner)) return false;
    this.troops.setKind(owner, OWNER_KIND.AI_COMMANDER);
    this._addCommander(owner, true); // devralınan oyuncu: nötr kişilik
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
      activeShiftMs: this.activeShiftMs,
      tribes: this.tribes.map((t) => ({ owner: t.owner, name: t.name, tile: t.tile })),
      commanders: [...this.commanders.values()].map((c) => ({ ...c })),
    };
  }

  /** Kabileler ve komutan kayıtları yedekten gelir; rastgele sayı üreteci yeni tohumla devam eder. */
  importState(s) {
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    this.elapsedMs = num(s && s.elapsedMs);
    this.activeShiftMs = Math.max(0, Math.min(10 * 60 * 1000, num(s && s.activeShiftMs))); // eski yedek: 0
    this.tribes = [];
    this.commanders = new Map();
    for (const t of (s && Array.isArray(s.tribes) ? s.tribes : [])) {
      if (Number.isInteger(t.owner) && Number.isInteger(t.tile)) this.tribes.push({ owner: t.owner, name: String(t.name || ''), tile: t.tile });
    }
    for (const c of (s && Array.isArray(s.commanders) ? s.commanders : [])) {
      if (!Number.isInteger(c.owner)) continue;
      this.commanders.set(c.owner, {
        owner: c.owner,
        personality: AI_PERSONALITIES[c.personality] ? c.personality : 'neutral', // eski yedek: nötr
        aggression: num(c.aggression, 0.7),
        activeAt: num(c.activeAt, AI_BEHAVIOR.activeStartMs + this.activeShiftMs),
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

  /** Eğitim: tamamen pasif komutanlar (düşünmezler). */
  setPassive(on) { this.passive = !!on; }

  /**
   * Yeni oyuncu odası (Revizyon B2a, 2-B): aktif aşama nominal 4:00 yerine 6:00'da başlar (kayma = NEWCOMER_AI.activeStartMs - activeStartMs).
   * Komutanlar EKLENMEDEN ÖNCE çağrılmalıdır (activeAt eklenirken hesaplanır). Altın / asker / hız bonusu VERMEZ.
   */
  setNewcomerDelay(on) { this.activeShiftMs = on ? Math.max(0, NEWCOMER_AI.activeStartMs - AI_BEHAVIOR.activeStartMs) : 0; }

  getPhase() {
    if (this.safeMode && this.elapsedMs >= AI_BEHAVIOR.slowGrowthStartMs) return AI_PHASE.SLOW_GROWTH;
    if (this.elapsedMs < AI_BEHAVIOR.slowGrowthStartMs) return AI_PHASE.DORMANT;
    if (this.elapsedMs < AI_BEHAVIOR.activeStartMs + this.activeShiftMs) return AI_PHASE.SLOW_GROWTH;
    return AI_PHASE.ACTIVE;
  }

  // -------------------------------------------------------------------
  // TICK
  // -------------------------------------------------------------------
  /** Bota özel aşama: aktif aşama başlangıcı bot başına dağılır (6-B); eğitim güvenli modunda en çok yavaş büyüme. */
  getPhaseFor(ent) {
    if (this.elapsedMs < AI_BEHAVIOR.slowGrowthStartMs) return AI_PHASE.DORMANT;
    if (this.safeMode) return AI_PHASE.SLOW_GROWTH;
    return this.elapsedMs < (Number.isFinite(ent.activeAt) ? ent.activeAt : AI_BEHAVIOR.activeStartMs + this.activeShiftMs) ? AI_PHASE.SLOW_GROWTH : AI_PHASE.ACTIVE;
  }

  tick(dtSeconds) {
    this.elapsedMs += dtSeconds * 1000;
    if (this.passive) return;
    const cfg = AI_BEHAVIOR;

    for (const ent of this.commanders.values()) {
      if (this.elapsedMs < ent.nextThinkAt) continue;
      const phase = this.getPhaseFor(ent);

      if (phase === AI_PHASE.DORMANT) {
        ent.nextThinkAt = this.elapsedMs + cfg.dormantRecheckMs;
        continue;
      }
      if (!this.troops.isAlive(ent.owner)) {
        ent.nextThinkAt = this.elapsedMs + cfg.thinkOffScreenMs * 4;
        continue;
      }

      try {
        this._think(ent, phase);
      } catch (err) {
        // Revizyon 85 (1-B): tek botun hatası tick'i / odayı düşürmez; o bot bu turu atlar ve bir süre dinlenir
        this.errorCount += 1;
        if (this.errorCount === 1 || this.errorCount % 50 === 0) console.error(`[AI] komutan ${ent.owner} karar hatası (toplam ${this.errorCount}):`, err);
        ent.nextThinkAt = this.elapsedMs + cfg.thinkOffScreenMs * 4;
        continue;
      }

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

    const P = this._p(ent);
    const maxActive = Math.max(1, (ent.aggression > 0.8 ? 3 : 2) + P.maxActiveDelta);
    if (active >= maxActive) return;
    const reserve = Math.max(0.15, Math.min(0.7, 0.3 + (1 - ent.aggression) * 0.2 + P.reserveShift));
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
    const P = this._p(ent);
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
        if (attackPower < theirTroops * (1.4 - ent.aggression * 0.6 + P.cautionShift)) continue;
      }

      let score = Math.min(length, 40) * 0.5;
      if (target === OWNER.NONE) score += 40 + P.neutralBonus;
      else {
        score += Math.max(-1, Math.min(1, (myTroops - theirTroops) / Math.max(1, myTroops))) * 60 * P.weakWeight;
        if (isTribeOwner(target)) score += 25 + P.tribeBonus;                       // kolay av
        if (this.combat.diplomacy.isTraitor(target)) score += 30 + P.traitorBonus;  // [HAİN] 2x kolay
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
    const P = this._p(ent);
    ent.nextBuildAt = this.elapsedMs + AI_BEHAVIOR.buildIntervalMs * P.buildIntervalScale;

    const owner = ent.owner;
    const gold = this.economy.getGold(owner);
    const map = this.map;

    // Fiyat merdiveni nedeniyle sınırlar: en çok 4 Şehir, 1 Liman, 6 Savunma Karakolu
    const wantOrder = [];
    // Revizyon B2b-5: Fabrika (yalnızca factoryCap > 0 olan kişilik: Ekonomist). Hedef Şehir sayısıyla orantılıdır; ilk Şehirden
    // sonra devreye girer ve bir sonraki Şehirden ÖNCE sıraya konur (Şehir kamyon gelirini Fabrikadan alır). Fiyat merdiveni geçerlidir.
    const cities = map.countBuildings(owner, 'CITY');
    const factoryWant = P.factoryCap > 0 ? Math.min(P.factoryCap, Math.ceil(cities * P.factoryPerCity)) : 0;
    if (map.countBuildings(owner, 'FACTORY') < factoryWant) wantOrder.push('FACTORY');
    if (cities < P.cityCap) wantOrder.push('CITY');
    if (map.countBuildings(owner, 'PORT') < P.portCap) wantOrder.push('PORT');
    if (map.countBuildings(owner, 'DEFENSE_POST') < P.postCap) wantOrder.push('DEFENSE_POST');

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
