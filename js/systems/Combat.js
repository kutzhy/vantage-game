// =====================================================================
// VANTAGE: World PvP - js/systems/Combat.js
// Savaş ve Fetih mantığı. SUNUCU YETKİLİDİR: istemci yalnızca bir hedef
// ve yüzde (index) gönderir; asker miktarı, kayıplar ve fethedilen karolar
// tamamen sunucuda hesaplanır.
//
// İçerik:
//   - Saldırı yüzdeleri: %10, %25, %35, %50, %75
//   - CEPHE DALGASI: saldırı, tıklanan hedef karoya doğru ilerleyen bir cephe
//     olarak yürür (derinlik katmanı + hedefe uzaklık); rastgele tek tek karo
//     kapmaz. Hedef karo alınınca kısa bir pekiştirme turu ve saldırı biter.
//   - BOMBA KRATERİ: vurulan alan bomba türüne göre bir süre HARABE (alınamaz)
//   - Savunma Karakolu menzilinde (6 karo) saldıranın kaybı 3x; yığındaki karakol sayısı etkiyi artırmaz
//   - Liman: "Sıfır Fizik" deniz çıkarması (sunucu sadece varış süresini
//     hesaplar; istemci animasyonu oynatır)
//   - İttifak (Ateşkes) ve İhanet cezası ([HAİN], 2x kolay fethedilme)
//   - Revizyon 35: saldırı hızı 5 + havuz/4000 (tavan 12), oyuncu toplamı 18 karo/sn; sahipsiz genişleme 8-50 karo/sn, ~15 sn.
//   - Revizyon 29: yeni hız / denge değerleri (saldırı hızı 6 + havuz/3000, tavan 16; oyuncu başına toplam 24 karo/sn),
//     geri çekilme (%25 kayıp, 3 sn dönüş, 8 sn hedef kilidi, 2 sn yanlış-tık koruması), kademeli sahipsiz maliyeti (8/12/20),
//     doğuş koruması (45 sn), bomba uçuş hızları + FÜZE GELİYOR uyarısı, ateşkes sınırları, inşa sistemi (Construction.js)
// =====================================================================
import { GAME_RULES, DIPLOMACY, BOMBS, conquestRatioMultiplier, neutralConquestGold, neutralGoldMultiplier } from '../config.js';
import {
  GameMap,
  OWNER,
  TERRAIN,
  BUILDING_CODE,
  BUILDING_ID_BY_CODE,
  mulberry32,
  isPlayerOwner,
  OWNER_ARRAY_SIZE,
} from './Map.js';
import { TroopSystem, OWNER_KIND } from './Troops.js';
import { ConstructionSystem } from './Construction.js';
import { seaRoute } from './SeaPath.js';

/**
 * `defender`in bir karosuna saldıran tarafın kayıp çarpanı: menzildeki karakolların çarpanı (üst üste binmez).
 * Menzilde en az bir karakol varsa x3 (COMBAT_CONFIG.defensePost); yığındaki karakol sayısı etkiyi ARTIRMAZ.
 * (Sunucu savaşı ve istemci taktik göstergesi aynı fonksiyonu kullanır.)
 */
export function defensePostMultiplierAt(map, tile, defender) {
  const posts = map.getOwnedBuildingTiles(defender, 'DEFENSE_POST');
  if (posts.size === 0) return 1;
  const tx = map.xOf(tile);
  const ty = map.yOf(tile);
  const { range, attackerLossMultiplier } = COMBAT_CONFIG.defensePost;
  const r2 = range * range;
  for (const p of posts) {
    if (!map.isBuilt(p)) continue; // iskele (inşa halinde) karakol menzil etkisi vermez
    const dx = map.buildingCenterX(p) - tx;
    const dy = map.buildingCenterY(p) - ty;
    if (dx * dx + dy * dy <= r2) return attackerLossMultiplier;
  }
  return 1;
}

/** `tile` menzilindeki en yakın BİTMİŞ karakola uzaklık (karo); yoksa -1. */
export function nearestPostDist(map, tile, defender) {
  const posts = map.getOwnedBuildingTiles(defender, 'DEFENSE_POST');
  if (posts.size === 0) return -1;
  const tx = map.xOf(tile);
  const ty = map.yOf(tile);
  const r2 = COMBAT_CONFIG.defensePost.range ** 2;
  let best = -1;
  for (const p of posts) {
    if (!map.isBuilt(p)) continue;
    const dx = map.buildingCenterX(p) - tx;
    const dy = map.buildingCenterY(p) - ty;
    const d2 = dx * dx + dy * dy;
    if (d2 <= r2 && (best < 0 || d2 < best)) best = d2;
  }
  return best < 0 ? -1 : Math.sqrt(best);
}

export const COMBAT_CONFIG = Object.freeze({
  attackPercents: Object.freeze([10, 25, 35, 50, 75]), // sahipsiz toprağa genişleme düğme kimlikleri = KARE PAKETLERİ (neutralPackages)
  fullAttackPercent: 75,     // rakip / kabile saldırısı ve deniz çıkarması: evdeki askerin %75'i (kalan %25 savunma + üretim)
  maxActiveAttacks: 6,     // oyuncu başına eşzamanlı kara saldırısı
  minAttackTroops: 100,      // bir saldırıya ayrılabilecek en az asker
  launchCooldownMs: 250,     // spam koruması (sahip başına)

  // Saldırı hızı (saniyede fethedilen "ova karosu" bütçesi) - Revizyon 35: 5 + havuz/4000, tavan 12
  // (Revizyon 29: 6 + havuz/3000, tavan 16; oyuncu geri bildirimi: "çok hızlı alan alıyorum, yavaşlat")
  // Revizyon 41: HIZ asker sayısıyla artar ama YUMUŞAK DOYAR (üstel): hız = taban + (tavan - taban) x (1 - e^(-havuz/ölçek)).
  // Az askerle yavaş, çok askerle belirgin hızlı, aşırı büyük orduda bile tavanı aşmaz (güçlü ile zayıf hissedilir, aşırı hız yok).
  baseTilesPerSecond: 4,
  speedScaleTroops: 18000,   // havuz bu kadarken hız, taban-tavan farkının ~%63'üne ulaşır
  maxTilesPerSecond: 12,
  // Oyuncu başına TÜM rakip saldırılarının toplam hızı bu tavanı aşamaz (aşarsa her saldırı orantılı yavaşlar).
  // Sahipsiz toprağa genişleme bu tavana dahil değildir (kendi 8-50 karo/sn aralığı vardır).
  ownerMaxTilesPerSecond: 18,
  maxTilesPerTickPerAttack: 100,

  // Kayıp modeli
  // Sahipsiz karo maliyeti KADEMELİDİR (oyuncunun o anki karo sayısına göre). Revizyon 36: oyuncu geri bildirimi
  // "%10 ve diğer genişlemeler hâlâ çok yer alıyor". Eski kademeler (8 / 12 / 20, 250+ sabit) geç oyunda büyük
  // orduya %10 ile bile 750+ karo aldırıyordu; yeni kademeler büyüdükçe pahalılaşır (büyük imparatorluğu büyütmek zordur):
  // 0-100 karo 8, 100-250 12, 250-500 20, 500-800 32, 800-1200 48, 1200-1800 70, 1800+ 100 asker/karo.
  neutralCostTiers: Object.freeze([
    Object.freeze({ upTo: 100, cost: 8 }),
    Object.freeze({ upTo: 250, cost: 12 }),
    Object.freeze({ upTo: 500, cost: 20 }),
    Object.freeze({ upTo: 800, cost: 32 }),
    Object.freeze({ upTo: 1200, cost: 48 }),
    Object.freeze({ upTo: 1800, cost: 70 }),
    Object.freeze({ upTo: Infinity, cost: 100 }),
  ]),
  // KARE PAKETİ (Revizyon 41): sahipsiz toprağa genişleme artık askerin yüzdesi DEĞİL, sabit KARE sayısıdır.
  // Alttaki 5 düğme (tel protokolünde eski 10/25/35/50/75 kimlikleri) şu karo paketlerini seçer; paket asker sayısına
  // bağlı değildir. Asker yalnızca ödeme aracıdır (kademeli karo maliyeti, neutralCostTiers): yetmezse alabildiği kadar alınır.
  neutralPackages: Object.freeze({ 10: 25, 25: 60, 35: 120, 50: 200, 75: 320 }),
  neutralPackageDefault: 60, // bilinmeyen kimlik için
  // Ev rezervi: bir saldırıya / genişlemeye ayrılan toplam asker evdeki askerin en çok %75'idir; ilk gönderimde kalan %25
  // "ev tabanı" olur ve aynı hedefe art arda dokunuşlar bu tabanın altına inemez (Revizyon 41).
  maxCommitPercent: 75,
  neutralSpendMargin: 1.15,  // paket ödemesine pay: yüksek plato (pahalı) karoları paketi tamamlayabilsin; artan asker eve döner
  targetSnapRadius: 12,      // tıklanan karo hedefe ait değilse en yakın hedef karosu bu yarıçapta aranır
  // Sahipsiz toprağa genişleme (Revizyon 41): aynı doygun eğri, kendi aralığı: 6 .. 28 karo/sn (eskiden 8 .. 50, süreye göreydi).
  neutralTilesPerSecond: 6,
  neutralMaxTilesPerSecond: 28,
  neutralSpeedScaleTroops: 25000,
  minTileCost: 4,            // savunmalı karoda minimum maliyet
  // SALDIRAN AVANTAJI (Revizyon 19): saldırmak kazandırmalı. Saldıran, savunanın karo yoğunluğunun %60'ını öder;
  // savunan ise yoğunluğun tamamını kaybeder (yaklaşık 2,5:1 takas). Savunma Karakolu (x3) ve plato (x1.4) hâlâ zorlaştırır.
  attackerLossFactor: 0.6,   // saldıran kaybı = savunan karo yoğunluğu * faktör
  defenderLossFactor: 1.0,   // savunanın karo başına kaybı = yoğunluk * faktör
  // GANİMET: ele geçirilen her rakip karosunda savunanın kaybının %20'si saldıranın havuzuna asker olarak döner
  // (fetih orduyu besler; kabilelerden ganimet alınmaz). Kapasiteyi aşan fazlalık zaten erir.
  lootRatio: 0.2,
  // KABİLE: yoğunluk 200/karo'ya çıkabildiği için kabile fethi duvara dönüşüyordu. Karo başı maliyet bu tavanla sınırlı.
  tribeTileCostCap: 30,
  highlandLossMultiplier: 1.4,

  // Savunma Karakolu: sabit menzil ve çarpan (Revizyon 27: seviye yok; yığın etkiyi artırmaz)
  defensePost: Object.freeze({
    range: 6,                       // karo cinsinden yarıçap
    attackerLossMultiplier: 3,      // menzildeki düşman kaybı 3x
    attackSpeedMultiplier: 0.5,     // karakol ayakta ve cephe menzildeyken saldırı hızı yarıya iner (yıkılınca normale döner)
    slowHoldMs: 1500,               // cephe menzilden çıksa da yavaşlama bu kadar sürer (titreme olmasın)
    priorityPull: 0.7,              // menzildeki karolar karakola yaklaşan sırayla alınır (karakol öncelikli hedef)
  }),

  // GERİ ÇEKİLME (Revizyon 29): askerin %75'i döner (%25 kayıp), dönüş 3 sn sürer ve aynı hedefe 8 sn yeniden saldırılamaz.
  // YANLIŞ-TIK KORUMASI: saldırı başladıktan sonraki ilk 2 sn içinde hiç karo alınmadıysa geri çekilme KAYIPSIZ ve anında olur.
  retreatReturnRatio: 0.75,
  retreatReturnMs: 3000,
  retreatLockMs: 8000,
  misclickGraceMs: 2000,

  // DOĞUŞ KORUMASI: maçın ilk 45 sn'sinde oyuncular saldırıya / bombaya / çıkarmaya hedef olamaz.
  // Koruma, sahibi bir OYUNCUYA saldırınca / bomba atınca / çıkarma yapınca biter (sahipsiz toprağa genişlemek bitirmez).
  // Sunucu bu değeri Combat'a `spawnProtectionMs` seçeneğiyle verir (seçenek yoksa koruma kapalıdır).
  spawnProtectionMs: 45000,

  // Cephe dalgası: anahtar = derinlik*depthWeight + hedefeUzaklık*distWeight
  //   - her karo, saldırının başladığı sınırdan kaç adım uzakta (derinlik katmanı)
  //   - hedefe yakın karolar öne alınır -> cephe hedefe doğru sivrilir
  //   - çevresi dolu (delik) karolar bonus alır; dağlık arazi geç alınır
  wave: Object.freeze({
    depthWeight: 1,
    distWeight: 0.7,
    holeBonus: 0.6,
    highlandPenalty: 1.5,
    jitter: 0.5,                    // ızgara kalıbını bozan deterministik sapma
    reachedExtraTiles: 30,          // hedef alındıktan sonra pekiştirilen karo sayısı (yalnızca endOnReached açıkken)
    endOnReached: false,            // Revizyon 44: false = rakip saldırısı hedefe varınca BİTMEZ; asker / erişilebilir toprak bitene kadar sürer
  }),
  ruinPruneEveryMs: 2000,

  naval: Object.freeze({
    tilesPerSecond: 5,              // gemi hızı (sadece süre hesabı için) - Revizyon 29: 6 -> 5
    minTravelMs: 4000,
    maxActivePerOwner: 3,
  }),

  // Bombalar (maliyetler config.js -> BOMBS). Silo gerekir.
  //   ORTAK BOMBA KİLİDİ: Bir bomba atılınca, o bombanın `cooldownMs` süresi boyunca
  //   hiçbir bomba (hangi türden olursa olsun) atılamaz. Ağır bomba daha uzun kilitler.
  //   Tam tempoda harcama hepsinde ~100-130K altın/dk civarındadır (fiyat ≈ bekleme x ~2K).
  //   SAM ÜST ÜSTE: Hedefi kapsayan her SAM (en fazla maxSamRolls tane) ayrı zar atar;
  //   füze, zarlardan biri tutarsa engellenir.
  bombs: Object.freeze({
    maxInFlight: 2,          // aynı anda yoldaki füze (sahip başına) - Revizyon 29: 3 -> 2
    maxFlightMs: 12000,      // her bombanın uçuşu en çok 12 sn
    samRange: 8,             // savunanın SAM'ı bu menzildeki füzeyi engelleyebilir
    maxSamRolls: 2,          // üst üste en fazla 2 SAM zarı
    types: Object.freeze({
      // cooldownMs: bu bomba atıldıktan sonra tüm bombalar için ortak kilit süresi
      // ruinMs: vurulan (sahipsiz kalan) karolar bu süre boyunca fethedilemez / inşa edilemez
      // destroyBuildings: TÜM bombalar (Napalm, Kimyasal, Nükleer, Hidrojen) yarıçaptaki HER binayı, çarptıkları yığının
      //   TAMAMIYLA birlikte tek vuruşta yıkar; istisna YOKTUR (Revizyon 28). neutralize: karoyu da sahipsiz bırakır
      //   (Kimyasal toprağı bırakır, yalnızca bina + asker alır).
      // tilesPerSecond / minFlightMs: uçuş hızı (karo/sn) ve en kısa uçuş (Revizyon 29: ağır bomba yavaş = daha çok tepki süresi)
      // Revizyon 45: zayıf bombalar güçlendi (yarıçap / asker kaybı), SAM yakalama oranları ağırlığa göre düşürüldü; ORBITAL zenginler için
      NAPALM:   Object.freeze({ radius: 4, neutralize: true,  destroyBuildings: true, troopKill: 0.15, interceptChance: 0.55, ruinMs: 15000, cooldownMs: 10000, tilesPerSecond: 14, minFlightMs: 4000 }),
      CHEMICAL: Object.freeze({ radius: 5, neutralize: false, destroyBuildings: true, troopKill: 0.35, interceptChance: 0.55, ruinMs: 20000, cooldownMs: 15000, tilesPerSecond: 12, minFlightMs: 5000 }),
      NUCLEAR:  Object.freeze({ radius: 6, neutralize: true,  destroyBuildings: true, troopKill: 0.45, interceptChance: 0.35, ruinMs: 30000, cooldownMs: 25000, tilesPerSecond: 10, minFlightMs: 6000 }),
      HYDROGEN: Object.freeze({ radius: 7, neutralize: true,  destroyBuildings: true, troopKill: 0.50, interceptChance: 0.20, ruinMs: 40000, cooldownMs: 45000, tilesPerSecond: 8,  minFlightMs: 8000 }),
      ORBITAL:  Object.freeze({ radius: 9, neutralize: true,  destroyBuildings: true, troopKill: 0.60, interceptChance: 0.10, ruinMs: 60000, cooldownMs: 70000, tilesPerSecond: 7,  minFlightMs: 10000 }),
    }),
  }),

  diplomacy: Object.freeze({
    ceasefireMs: DIPLOMACY.ceasefireMs,                    // ateşkes süresi moda göre: normal 90 sn, ranked 120 sn (Revizyon 29)
    allianceDurationMs: DIPLOMACY.ceasefireMs.casual,      // (eski ad) varsayılan = normal mod süresi
    proposalTtlMs: DIPLOMACY.proposalTtlMs,                // teklif 20 sn geçerli
    reproposeCooldownMs: DIPLOMACY.reproposeCooldownMs,    // aynı oyuncuya yeniden teklif için 60 sn bekleme
    maxCeasefires: DIPLOMACY.maxCeasefires,                // eşzamanlı en çok 2 ateşkes (her iki taraf için)
    traitorDurationMs: DIPLOMACY.traitorDurationMs,        // [HAİN] damgası: 60 sn (config.js)
    traitorEaseMultiplier: DIPLOMACY.traitorEaseMultiplier, // hain'e karşı fetih maliyeti 1/2 (2x kolay)
    traitorLabel: DIPLOMACY.traitorLabel,
  }),
});

/** Geçerli saldırı yüzdesi: yalnızca genişleme düğmelerindeki değerler (10-75); rakip / kabile saldırısı da %75 kullanır. */
export function isValidAttackPercent(p) {
  return COMBAT_CONFIG.attackPercents.includes(p) || p === COMBAT_CONFIG.fullAttackPercent;
}

/** Sahipsiz karo başına asker maliyeti: oyuncunun o anki karo sayısına göre kademeli (8 / 12 / 20 / 32 / 48 / 70 / 100). */
export function neutralTileCostFor(tiles) {
  const t = Math.max(0, tiles || 0);
  for (const tier of COMBAT_CONFIG.neutralCostTiers) if (t < tier.upTo) return tier.cost;
  return COMBAT_CONFIG.neutralCostTiers[COMBAT_CONFIG.neutralCostTiers.length - 1].cost;
}

/** Genişleme düğmesinin (eski yüzde kimliği) sabit KARE paketi. Asker sayısına bağlı DEĞİL (Revizyon 41). */
export function neutralPackageTiles(percent) {
  const v = COMBAT_CONFIG.neutralPackages[percent];
  return Number.isInteger(v) ? v : COMBAT_CONFIG.neutralPackageDefault;
}

/**
 * `limitTiles` karoluk paketi, `startTiles` karodan başlayarak, en çok `budget` askerle alırken tahmini
 * {tiles, spend}: kademeli maliyet, asker yetmezse alabildiği kadar. (Önizleme + sunucu aynı işlevi kullanır.)
 */
export function neutralPackagePlan(limitTiles, startTiles, budget = Infinity) {
  let left = budget === Infinity ? Infinity : Math.max(0, budget || 0);
  let tiles = Math.max(0, startTiles || 0);
  const limit = Math.max(0, Math.floor(limitTiles || 0));
  let got = 0;
  let spend = 0;
  let gold = 0; // Revizyon 53: bu paketten gelecek fetih altını (kademeli erken genişleme ödülü)
  while (got < limit) {
    const c = neutralTileCostFor(tiles);
    if (left < c) break;
    left -= c;
    spend += c;
    gold += neutralConquestGold(tiles);
    tiles++;
    got++;
  }
  return { tiles: got, spend, gold };
}

/** İstemci önizlemesi ("~N karo") ve testler: paket (percent kimliği) + eldeki askerle kaç karo alınır. */
export function neutralExpansionEstimate(percent, startTiles, troops = Infinity) {
  const budget = troops === Infinity ? Infinity : Math.floor((troops * COMBAT_CONFIG.maxCommitPercent) / 100);
  return neutralPackagePlan(neutralPackageTiles(percent), startTiles, budget).tiles;
}

// ---------------------------------------------------------------------
// MİN-HEAP (saldırı cephesi öncelik kuyruğu)
// ---------------------------------------------------------------------
class MinHeap {
  constructor() {
    this.keys = [];
    this.vals = [];
  }
  get size() { return this.keys.length; }
  peekVal() { return this.vals[0]; }
  push(key, val) {
    const keys = this.keys, vals = this.vals;
    let i = keys.length;
    keys.push(key);
    vals.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= keys[i]) break;
      [keys[p], keys[i]] = [keys[i], keys[p]];
      [vals[p], vals[i]] = [vals[i], vals[p]];
      i = p;
    }
  }
  pop() {
    const keys = this.keys, vals = this.vals;
    const n = keys.length;
    if (n === 0) return undefined;
    const top = vals[0];
    const lastK = keys.pop();
    const lastV = vals.pop();
    if (n > 1) {
      keys[0] = lastK;
      vals[0] = lastV;
      let i = 0;
      const len = keys.length;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < len && keys[l] < keys[m]) m = l;
        if (r < len && keys[r] < keys[m]) m = r;
        if (m === i) break;
        [keys[m], keys[i]] = [keys[i], keys[m]];
        [vals[m], vals[i]] = [vals[i], vals[m]];
        i = m;
      }
    }
    return top;
  }
}

// ---------------------------------------------------------------------
// DİPLOMASİ: İttifak (Ateşkes) ve İhanet
// ---------------------------------------------------------------------
export class Diplomacy {
  /**
   * @param {(evt:object)=>void} emit
   * @param {(a:number,b:number)=>void} onAllianceFormed
   * @param {{mode?:string}} [opts] mode: 'casual' (ateşkes 90 sn) | 'ranked' (120 sn)
   */
  constructor(emit, onAllianceFormed, opts = {}) {
    this.emit = emit;
    this.onAllianceFormed = onAllianceFormed;
    this.mode = opts.mode === 'ranked' ? 'ranked' : 'casual';
    this.time = 0;
    this.alliances = new Map();  // "a:b" (a<b) -> bitiş zamanı (ms)
    this.proposals = new Map();  // "from:to" -> bitiş zamanı (ms)
    this.proposeCooldown = new Map(); // "from:to" -> yeniden teklif edebileceği zaman (ms)
    this.traitorUntil = new Float64Array(OWNER_ARRAY_SIZE);
  }

  static pairKey(a, b) { return a < b ? `${a}:${b}` : `${b}:${a}`; }

  /** Moda göre ateşkes süresi (ms). */
  get durationMs() { return COMBAT_CONFIG.diplomacy.ceasefireMs[this.mode]; }

  /** Sahibin şu an süren ateşkes sayısı. */
  countCeasefires(ownerId) {
    let c = 0;
    for (const [key, exp] of this.alliances) {
      if (exp <= this.time) continue;
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId || b === ownerId) c++;
    }
    return c;
  }

  _canDeal(a, b) {
    return a !== b && isPlayerOwner(a) && isPlayerOwner(b);
  }

  areAllied(a, b) {
    const exp = this.alliances.get(Diplomacy.pairKey(a, b));
    return exp !== undefined && exp > this.time;
  }

  isTraitor(ownerId) { return this.traitorUntil[ownerId] > this.time; }

  getAllies(ownerId) {
    const out = [];
    for (const [key, exp] of this.alliances) {
      if (exp <= this.time) continue;
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId) out.push(b);
      else if (b === ownerId) out.push(a);
    }
    return out;
  }

  /**
   * Yeniden bağlanan oyuncunun diplomasi görünümü (world:snapshot ekidir; Revizyon 40).
   * allies: [[diğer sahip, bitiş ms]] yalnızca BU oyuncunun süren ittifakları
   * traitors: [[sahip, bitiş ms]] süren [HAİN] damgaları (ihanet olayı herkese açıktır)
   * proposalsIn: bu oyuncuya süren gelen teklifleri gönderenler
   */
  snapshotFor(ownerId) {
    const allies = [];
    for (const [key, exp] of this.alliances) {
      if (exp <= this.time) continue;
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId) allies.push([b, exp]);
      else if (b === ownerId) allies.push([a, exp]);
    }
    const traitors = [];
    for (let o = 1; o < this.traitorUntil.length; o++) {
      if (this.traitorUntil[o] > this.time) traitors.push([o, this.traitorUntil[o]]);
    }
    return { allies, traitors, proposalsIn: this.getIncomingProposals(ownerId) };
  }

  getIncomingProposals(ownerId) {
    const out = [];
    for (const [key, exp] of this.proposals) {
      if (exp <= this.time) continue;
      const [from, to] = key.split(':').map(Number);
      if (to === ownerId) out.push(from);
    }
    return out;
  }

  propose(from, to) {
    if (!this._canDeal(from, to)) return { ok: false, reason: 'invalid_parties' };
    if (this.areAllied(from, to)) return { ok: false, reason: 'already_allied' };
    const dcfg = COMBAT_CONFIG.diplomacy;
    // Karşı taraf zaten teklif etmişse otomatik kabul
    const reverse = this.proposals.get(`${to}:${from}`);
    if (reverse !== undefined && reverse > this.time) return this.accept(from, to);
    // Aynı oyuncuya yeniden teklif: 60 sn bekleme (teklif reddedilse / süresi dolsa da)
    const cd = this.proposeCooldown.get(`${from}:${to}`);
    if (cd !== undefined && cd > this.time) return { ok: false, reason: 'propose_cooldown', leftMs: Math.ceil(cd - this.time) };
    if (this.countCeasefires(from) >= dcfg.maxCeasefires || this.countCeasefires(to) >= dcfg.maxCeasefires) {
      return { ok: false, reason: 'too_many_ceasefires' };
    }
    this.proposeCooldown.set(`${from}:${to}`, this.time + dcfg.reproposeCooldownMs);
    this.proposals.set(`${from}:${to}`, this.time + dcfg.proposalTtlMs);
    this.emit({ type: 'alliance:proposed', from, to });
    return { ok: true };
  }

  accept(to, from) {
    const key = `${from}:${to}`;
    const reverseKey = `${to}:${from}`;
    const exp = this.proposals.get(key) ?? this.proposals.get(reverseKey);
    if (exp === undefined || exp <= this.time) return { ok: false, reason: 'no_proposal' };
    if (this.countCeasefires(from) >= COMBAT_CONFIG.diplomacy.maxCeasefires ||
        this.countCeasefires(to) >= COMBAT_CONFIG.diplomacy.maxCeasefires) {
      return { ok: false, reason: 'too_many_ceasefires' };
    }
    this.proposals.delete(key);
    this.proposals.delete(reverseKey);
    const until = this.time + this.durationMs;
    this.alliances.set(Diplomacy.pairKey(from, to), until);
    this.emit({ type: 'alliance:formed', a: from, b: to, until });
    this.onAllianceFormed(from, to);
    return { ok: true };
  }

  reject(to, from) {
    const had = this.proposals.delete(`${from}:${to}`);
    if (had) this.emit({ type: 'alliance:rejected', from, to });
    return { ok: had };
  }

  /** İttifakı süresi dolmadan bozmak = İHANET ([HAİN] damgası). */
  breakAlliance(breaker, other) {
    const key = Diplomacy.pairKey(breaker, other);
    const exp = this.alliances.get(key);
    if (exp === undefined || exp <= this.time) return { ok: false, reason: 'not_allied' };
    this.alliances.delete(key);
    const until = this.time + COMBAT_CONFIG.diplomacy.traitorDurationMs;
    this.traitorUntil[breaker] = until;
    this.emit({
      type: 'betrayal',
      traitor: breaker,
      victim: other,
      label: COMBAT_CONFIG.diplomacy.traitorLabel,
      until,
    });
    return { ok: true };
  }

  clearOwner(ownerId) {
    for (const key of [...this.alliances.keys()]) {
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId || b === ownerId) this.alliances.delete(key);
    }
    for (const key of [...this.proposals.keys()]) {
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId || b === ownerId) this.proposals.delete(key);
    }
    for (const key of [...this.proposeCooldown.keys()]) {
      const [a, b] = key.split(':').map(Number);
      if (a === ownerId || b === ownerId) this.proposeCooldown.delete(key);
    }
    this.traitorUntil[ownerId] = 0;
  }

  tick(nowMs) {
    this.time = nowMs;
    for (const [key, exp] of this.alliances) {
      if (exp <= nowMs) {
        this.alliances.delete(key);
        const [a, b] = key.split(':').map(Number);
        this.emit({ type: 'alliance:expired', a, b });
      }
    }
    for (const [key, exp] of this.proposals) {
      if (exp <= nowMs) this.proposals.delete(key);
    }
    for (const [key, until] of this.proposeCooldown) {
      if (until <= nowMs) this.proposeCooldown.delete(key);
    }
  }
}

// ---------------------------------------------------------------------
// SAVAŞ SİSTEMİ
// ---------------------------------------------------------------------
export class Combat {
  /**
   * @param {GameMap} gameMap
   * @param {TroopSystem} troopSystem
   * @param {{seed?:number}} [options]
   */
  constructor(gameMap, troopSystem, options = {}) {
    this.map = gameMap;
    this.troops = troopSystem;
    this.rng = mulberry32(options.seed ?? 1337);

    this.time = 0; // oyun zamanı (ms), tick(dt) ile ilerler
    this.events = [];
    this.tileChanges = []; // düz dizi: [tile, owner, tile, owner, ...]
    this.buildingChanges = []; // düz dizi: [tile, kod | ((yığın sayısı-1)<<3) (0 = yıkıldı), ...]
    this.conquestLog = [];     // düz dizi: [fetheden, eski sahip, altın çarpanı, ...] (ekonomi: fetih geliri)
    this.ruinChanges = [];     // düz dizi: [karo, bitiş ms, ...] (yeni harabeler)
    this._lastRuinPrune = 0;
    this.bombs = new Map();
    this.lastBomb = new Float64Array(OWNER_ARRAY_SIZE);       // sahibin son bomba atış zamanı (ms)
    this.bombLockUntil = new Float64Array(OWNER_ARRAY_SIZE);  // ortak bomba kilidinin bitiş zamanı (ms)

    this.spawnProtectionMs = Math.max(0, Number(options.spawnProtectionMs) || 0); // 0 = doğuş koruması kapalı
    // Revizyon 53: YALNIZCA eğitim odası hızlandırılır (saldırı / fetih / çıkarma / bomba). Normal ve dereceli maçta 1 (değişmez).
    const ss = Number(options.speedScale);
    this.speedScale = Number.isFinite(ss) && ss >= 1 ? Math.min(ss, 6) : 1;
    this.protectionEnded = new Uint8Array(OWNER_ARRAY_SIZE); // oyuncu korumayı erken bitirdi (saldırdı / bomba attı)
    this.returns = [];            // geri çekilen askerin dönüş kuyruğu: { owner, amount, at }
    this.retreatLock = new Map(); // "attacker:target" -> aynı hedefe yeniden saldırabileceği zaman (ms)
    this._ownerScale = new Float64Array(OWNER_ARRAY_SIZE).fill(1); // oyuncu başına rakip saldırı hızı ölçeği (18 karo/sn tavanı)

    this.attacks = new Map();     // id -> saldırı
    this.attackKeys = new Map();  // "attacker:target" -> id (birleştirme için)
    this.navalInvasions = new Map();
    this.navalIntercept = null; // Revizyon 45: TradeSystem bağlar (savaş gemisi çıkarmayı durdurma)
    this.nextId = 1;
    this.lastLaunch = new Float64Array(OWNER_ARRAY_SIZE);

    this.winnerId = null;
    this._touched = new Set();
    this._nbr = new Int32Array(4);

    this.diplomacy = new Diplomacy(
      (evt) => this.events.push(evt),
      (a, b) => this._cancelAttacksBetween(a, b),
      { mode: options.mode }
    );
    // İNŞA SİSTEMİ (Revizyon 29): buildScale 0 = anında kurulum (eski davranış / sunucu testleri)
    this.construction = new ConstructionSystem({ map: gameMap, combat: this, timeScale: options.buildScale ?? 1 });
  }

  // ----- Doğuş koruması -----
  /** Maçın ilk `spawnProtectionMs` süresinde, korumayı bitirmemiş bir OYUNCU mu? (kabile / sahipsiz değil) */
  isProtected(ownerId) {
    if (this.spawnProtectionMs <= 0 || this.time >= this.spawnProtectionMs) return false;
    if (!isPlayerOwner(ownerId) || this.protectionEnded[ownerId]) return false;
    return this.troops.isAlive(ownerId) && this.troops.getKind(ownerId) !== OWNER_KIND.TRIBE;
  }

  /** Kalan koruma süresi (ms); 0 = korumasız. */
  protectionLeftMs(ownerId) {
    return this.isProtected(ownerId) ? Math.ceil(this.spawnProtectionMs - this.time) : 0;
  }

  /** Saldıran oyuncunun korumasını bitirir (rakip oyuncuya saldırı / bomba / çıkarma). */
  _endProtection(ownerId, reason) {
    if (!this.isProtected(ownerId)) return;
    this.protectionEnded[ownerId] = 1;
    this.events.push({ type: 'protection:end', owner: ownerId, reason });
  }

  /** `targetId` bir OYUNCU (kabile / sahipsiz değil) mi? Koruma ve uyarı bunlar için geçerlidir. */
  _isPlayerTarget(targetId) {
    return isPlayerOwner(targetId) && this.troops.getKind(targetId) !== OWNER_KIND.TRIBE;
  }

  // -------------------------------------------------------------------
  // ODA YEDEĞİ (server/roomSnapshot.js): sunucu yeniden başlayınca maçı kurtarır
  // -------------------------------------------------------------------
  /**
   * JSON'a yazılabilir durum. Cephe öncelik kuyruğu (heap) yazılmaz: kara saldırıları geri yüklenirken
   * ortak sınırdan yeniden kurulur. Bekleyen olay / delta kuyrukları da yazılmaz (istemci tam harita alır).
   */
  exportState() {
    const dip = this.diplomacy;
    return {
      time: this.time,
      lastRuinPrune: this._lastRuinPrune,
      nextId: this.nextId,
      winnerId: this.winnerId,
      lastBomb: Array.from(this.lastBomb),
      bombLockUntil: Array.from(this.bombLockUntil),
      lastLaunch: Array.from(this.lastLaunch),
      protectionEnded: Array.from(this.protectionEnded),
      returns: this.returns.map((r) => ({ ...r })),
      retreatLock: [...this.retreatLock],
      construction: this.construction.exportState(),
      bombs: [...this.bombs.values()].map((b) => ({ ...b })),
      naval: [...this.navalInvasions.values()].map((n) => ({ ...n })),
      attacks: [...this.attacks.values()].map((a) => ({
        id: a.id,
        attacker: a.attacker,
        target: a.target,
        targetTile: a.targetTile,
        pool: a.pool,
        progress: a.progress,
        poolPeak: a.poolPeak || 0,
        reachedExtra: a.reachedExtra === undefined ? null : a.reachedExtra,
        naval: !!a.naval,
        startedAt: a.startedAt,
        captured: a.captured || 0,
        tileLimit: a.tileLimit || 0,
        homeFloor: Number.isFinite(a.homeFloor) ? a.homeFloor : null,
      })),
      alliances: [...dip.alliances],
      proposals: [...dip.proposals],
      proposeCooldown: [...dip.proposeCooldown],
      traitorUntil: Array.from(dip.traitorUntil),
    };
  }

  /**
   * exportState() çıktısını yükler. Harita ve asker sistemi ÖNCE yüklenmiş olmalıdır.
   * Yolda olan askerler kaybolmasın diye: iniş yapmakta olan deniz saldırıları ve ortak sınırı kalmamış
   * kara saldırıları askerleriyle sahibine İADE edilir.
   * @returns {{restoredAttacks:number, refundedAttacks:number, refundedTroops:number}}
   */
  importState(s) {
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const fill = (ta, list) => {
      ta.fill(0);
      if (Array.isArray(list)) for (let i = 0; i < ta.length && i < list.length; i++) ta[i] = num(list[i]);
    };
    const inMap = (t) => Number.isInteger(t) && t >= 0 && t < this.map.size;
    const isOwner = (o) => Number.isInteger(o) && o >= 0 && o < OWNER_ARRAY_SIZE;

    this.time = num(s.time);
    this._lastRuinPrune = num(s.lastRuinPrune);
    this.nextId = Math.max(1, Math.floor(num(s.nextId, 1)));
    this.winnerId = Number.isInteger(s.winnerId) ? s.winnerId : null;
    fill(this.lastBomb, s.lastBomb);
    fill(this.bombLockUntil, s.bombLockUntil);
    fill(this.lastLaunch, s.lastLaunch);
    fill(this.protectionEnded, s.protectionEnded);
    this.returns = [];
    for (const r of Array.isArray(s.returns) ? s.returns : []) {
      if (r && isOwner(r.owner) && Number.isFinite(r.amount) && r.amount > 0 && Number.isFinite(r.at)) {
        this.returns.push({ owner: r.owner, amount: r.amount, at: r.at });
      }
    }
    this.retreatLock.clear();
    for (const [k, v] of Array.isArray(s.retreatLock) ? s.retreatLock : []) {
      if (typeof k === 'string' && Number.isFinite(v)) this.retreatLock.set(k, v);
    }

    this.events = [];
    this.tileChanges = [];
    this.buildingChanges = [];
    this.conquestLog = [];
    this.ruinChanges = [];
    this._touched = new Set();

    this.bombs.clear();
    for (const b of Array.isArray(s.bombs) ? s.bombs : []) {
      if (!isOwner(b.attacker) || !inMap(b.tile) || !inMap(b.siloTile) || !COMBAT_CONFIG.bombs.types[b.bomb]) continue;
      this.bombs.set(b.id, {
        id: b.id, attacker: b.attacker, bomb: b.bomb, tile: b.tile, siloTile: b.siloTile,
        departAt: num(b.departAt), arriveAt: num(b.arriveAt),
      });
    }

    this.navalInvasions.clear();
    for (const n of Array.isArray(s.naval) ? s.naval : []) {
      if (!isOwner(n.attacker) || !inMap(n.portTile) || !inMap(n.destTile)) continue;
      this.navalInvasions.set(n.id, {
        id: n.id, attacker: n.attacker, portTile: n.portTile, destTile: n.destTile,
        troops: num(n.troops), tileLimit: Math.max(0, num(n.tileLimit)), departAt: num(n.departAt), arriveAt: num(n.arriveAt),
      });
    }

    this.attacks.clear();
    this.attackKeys.clear();
    let restored = 0;
    let refundedAttacks = 0;
    let refundedTroops = 0;
    const refund = (a) => {
      refundedAttacks++;
      if (a.pool > 0 && isOwner(a.attacker) && this.troops.isAlive(a.attacker)) {
        refundedTroops += this.troops.addTroops(a.attacker, a.pool);
      }
    };
    for (const a of Array.isArray(s.attacks) ? s.attacks : []) {
      if (!isOwner(a.attacker) || !isOwner(a.target)) continue;
      const pool = num(a.pool);
      if (a.naval || !this.troops.isAlive(a.attacker) || (a.target !== OWNER.NONE && !this.troops.isAlive(a.target))) {
        refund({ attacker: a.attacker, pool });
        continue;
      }
      const attack = {
        id: a.id,
        attacker: a.attacker,
        target: a.target,
        targetTile: inMap(a.targetTile) ? a.targetTile : -1,
        pool,
        heap: new MinHeap(),
        queued: new Map(),
        seeds: null,
        progress: num(a.progress),
        poolPeak: num(a.poolPeak),
        naval: false,
        reachedExtra: Number.isFinite(a.reachedExtra) ? a.reachedExtra : null,
        startedAt: num(a.startedAt),
        captured: num(a.captured, 1), // eski yedeklerde bilinmiyor: yanlış-tık korumasına girmesin
        tileLimit: Math.max(0, num(a.tileLimit)),
        homeFloor: Number.isFinite(a.homeFloor) ? a.homeFloor : undefined,
      };
      this._collectFrontier(attack);
      if (attack.heap.size === 0) { refund(attack); continue; }
      this.attacks.set(attack.id, attack);
      this.attackKeys.set(`${attack.attacker}:${attack.target}`, attack.id);
      restored++;
    }

    const dip = this.diplomacy;
    dip.time = this.time;
    dip.alliances.clear();
    for (const [k, v] of Array.isArray(s.alliances) ? s.alliances : []) {
      if (typeof k === 'string' && Number.isFinite(v)) dip.alliances.set(k, v);
    }
    dip.proposals.clear();
    for (const [k, v] of Array.isArray(s.proposals) ? s.proposals : []) {
      if (typeof k === 'string' && Number.isFinite(v)) dip.proposals.set(k, v);
    }
    dip.proposeCooldown.clear();
    for (const [k, v] of Array.isArray(s.proposeCooldown) ? s.proposeCooldown : []) {
      if (typeof k === 'string' && Number.isFinite(v)) dip.proposeCooldown.set(k, v);
    }
    fill(dip.traitorUntil, s.traitorUntil);
    this.construction.importState(s.construction, this.time);

    return { restoredAttacks: restored, refundedAttacks, refundedTroops };
  }

  // ----- Dış API: diplomasi -----
  proposeAlliance(from, to) {
    if (!this.troops.isAlive(from) || !this.troops.isAlive(to)) return { ok: false, reason: 'dead' };
    return this.diplomacy.propose(from, to);
  }
  acceptAlliance(to, from) { return this.diplomacy.accept(to, from); }
  rejectAlliance(to, from) { return this.diplomacy.reject(to, from); }
  breakAlliance(breaker, other) { return this.diplomacy.breakAlliance(breaker, other); }
  isTraitor(ownerId) { return this.diplomacy.isTraitor(ownerId); }

  // ----- Dış API: olaylar -----
  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
  /** Düz dizi [tile, owner, ...] döndürür ve sıfırlar (delta senkronu için). */
  drainTileChanges() {
    const out = this.tileChanges;
    this.tileChanges = [];
    return out;
  }
  /** Düz dizi [tile, kod, ...] döndürür ve sıfırlar (bina delta senkronu). */
  drainBuildingChanges() {
    const out = this.buildingChanges;
    this.buildingChanges = [];
    return out;
  }
  /** Düz dizi [karo, bitiş, ...] döndürür ve sıfırlar (yeni bomba kraterleri). */
  drainRuinChanges() {
    const out = this.ruinChanges;
    this.ruinChanges = [];
    return out;
  }
  /** [fetheden, eskiSahip, altınÇarpanı, ...] döndürür ve sıfırlar. */
  drainConquests() {
    const out = this.conquestLog;
    this.conquestLog = [];
    return out;
  }
  /** Sunucu bir bina kurduğunda / yığına eklediğinde / yıktığında delta için kaydeder. `packed`: kod | ((yığın sayısı-1)<<3) (tek bina = düz kod; 0 = yerleşim kalktı). */
  recordBuilding(tile, packed) {
    this.buildingChanges.push(tile, packed);
  }

  countActiveAttacks(ownerId) {
    let c = 0;
    for (const a of this.attacks.values()) if (a.attacker === ownerId && !a.naval) c++;
    return c;
  }

  getAttacks(ownerId) {
    const out = [];
    for (const a of this.attacks.values()) {
      if (a.attacker === ownerId) {
        out.push({ id: a.id, target: a.target, tile: a.targetTile, troops: Math.floor(a.pool), naval: a.naval });
      }
    }
    return out;
  }

  // -------------------------------------------------------------------
  // KARA SALDIRISI
  // -------------------------------------------------------------------
  /**
   * @param {number} attackerId
   * @param {number} targetId   0 = sahipsiz toprağa genişle
   * @param {number} percent    10 | 25 | 35 | 50 | 75 (rakip / kabile saldırısı hep 75)
   * @param {number} [targetTile=-1] cephenin ilerleyeceği hedef karo (-1 = yön yok, her yöne dalga)
   */
  launchAttack(attackerId, targetId, percent, targetTile = -1) {
    const cfg = COMBAT_CONFIG;
    if (!isValidAttackPercent(percent)) return { ok: false, reason: 'invalid_percent' };
    if (!this.troops.isAlive(attackerId)) return { ok: false, reason: 'attacker_dead' };
    if (this.troops.getKind(attackerId) === OWNER_KIND.TRIBE) {
      return { ok: false, reason: 'tribe_cannot_attack' };
    }
    if (attackerId === targetId) return { ok: false, reason: 'self_target' };
    if (targetId !== OWNER.NONE && !this.troops.isAlive(targetId)) {
      return { ok: false, reason: 'target_dead' };
    }
    if (targetId !== OWNER.NONE && this.diplomacy.areAllied(attackerId, targetId)) {
      return { ok: false, reason: 'allied' };
    }
    if (this._isPlayerTarget(targetId) && this.isProtected(targetId)) return { ok: false, reason: 'protected' };
    const lockUntil = this.retreatLock.get(`${attackerId}:${targetId}`);
    if (lockUntil !== undefined && lockUntil > this.time) {
      return { ok: false, reason: 'retreat_lock', leftMs: Math.ceil(lockUntil - this.time) };
    }
    if (this.time - this.lastLaunch[attackerId] < cfg.launchCooldownMs && this.lastLaunch[attackerId] > 0) {
      return { ok: false, reason: 'cooldown' };
    }

    // Hedef karo: geçerli kara karosu ve hedef sahibine ait olmalı; değilse yön yok sayılır
    // Revizyon 41: tıklanan karo hedef sahibine ait değilse (kıyı, komşu, sınır boşluğu) YÖN KAYBOLMAZ: en yakın hedef karosuna
    // yakalanır; dalga her zaman hedefle ortak sınırın TAMAMINDAN başlar, tıklanan yere en yakın cepheler öne alınır.
    let tTile = -1;
    if (Number.isInteger(targetTile) && targetTile >= 0 && targetTile < this.map.size &&
        this.map.terrain[targetTile] !== TERRAIN.WATER) {
      if (this.map.owner[targetTile] === targetId) {
        if (this.map.ruinUntil[targetTile] > this.time) return { ok: false, reason: 'ruins' };
        tTile = targetTile;
      } else {
        tTile = this._nearestOwnedTile(targetTile, targetId, cfg.targetSnapRadius);
      }
    }

    const key = `${attackerId}:${targetId}`;
    const existingId = this.attackKeys.get(key);
    if (existingId === undefined && this.countActiveAttacks(attackerId) >= cfg.maxActiveAttacks) {
      return { ok: false, reason: 'too_many_attacks' };
    }

    let attack = existingId !== undefined ? this.attacks.get(existingId) : null;
    const homeTroops = this.troops.getTroops(attackerId);
    // EV REZERVİ (Revizyon 41): bir seferde evdeki askerin en çok %75'i; aynı hedefe art arda dokunuşlar ilk gönderimde kalan
    // "ev tabanının" altına inemez (eskiden her dokunuş kalanın yine %75'ini gönderiyordu: 25% -> 6% -> 1,5%).
    let available = Math.floor((homeTroops * cfg.maxCommitPercent) / 100);
    if (attack && Number.isFinite(attack.homeFloor)) available = Math.min(available, Math.max(0, Math.floor(homeTroops - attack.homeFloor)));
    let committed;
    let tileLimit = 0;
    if (targetId === OWNER.NONE) {
      // KARE PAKETİ: asker sayısından bağımsız sabit karo; asker yalnızca ödeme aracı (yetmezse alabildiği kadar).
      tileLimit = neutralPackageTiles(percent);
      const plan = neutralPackagePlan(tileLimit, this.map.tileCount[attackerId], available);
      tileLimit = plan.tiles;
      committed = Math.ceil(plan.spend * cfg.neutralSpendMargin);
      committed = Math.min(committed, available);
    } else {
      committed = Math.min(Math.floor((homeTroops * percent) / 100), available);
    }
    if (committed < cfg.minAttackTroops) return { ok: false, reason: 'not_enough_troops' };

    // Cephe ortak sınır olmadan saldırı geçersiz
    let fresh = null;
    if (!attack) {
      fresh = {
        id: 0,
        attacker: attackerId,
        target: targetId,
        targetTile: tTile,
        pool: 0,
        heap: new MinHeap(),
        queued: new Map(),   // karo -> derinlik katmanı
        seeds: null,
        progress: 0, postTile: -1, postUntil: 0,
        naval: false,
        reachedExtra: null,
        startedAt: this.time,
        captured: 0,
        tileLimit: 0,        // sahipsiz genişlemede KARE paketi (0 = sınırsız; yalnızca havuz / sınır bitirir)
        homeFloor: Math.max(0, homeTroops - Math.floor((homeTroops * cfg.maxCommitPercent) / 100)), // ev tabanı
      };
      this._collectFrontier(fresh);
      if (fresh.heap.size === 0) return { ok: false, reason: 'no_border' };
    }

    if (this._isPlayerTarget(targetId)) this._endProtection(attackerId, 'attack');
    this.troops.removeTroops(attackerId, committed);
    this.lastLaunch[attackerId] = this.time || 1;

    let pool = committed;

    // Karşı saldırı: hedefin bize yönelik saldırısıyla asker takası
    if (targetId !== OWNER.NONE) {
      const counterId = this.attackKeys.get(`${targetId}:${attackerId}`);
      if (counterId !== undefined) {
        const counter = this.attacks.get(counterId);
        const cancel = Math.min(pool, counter.pool);
        pool -= cancel;
        counter.pool -= cancel;
        this.events.push({ type: 'attack:clash', a: attackerId, b: targetId, troops: Math.floor(cancel) });
        if (counter.pool < 1) this._endAttack(counter, 'cancelled_by_counter');
        if (pool < 1) return { ok: true, attackId: null, committed, clashed: true };
      }
    }

    if (attack) {
      attack.pool += pool;
      if (targetId === OWNER.NONE && attack.tileLimit > 0) attack.tileLimit += tileLimit; // yeni paket eskisine eklenir
      // Yeni bir hedef karo verildiyse cephe yönü değişir: bekleyen karoların anahtarı yeniden hesaplanır
      if (tTile >= 0 && tTile !== attack.targetTile) {
        attack.targetTile = tTile;
        attack.reachedExtra = null;
        this._rebuildHeap(attack);
      }
      this.events.push({ type: 'attack:reinforced', id: attack.id, attacker: attackerId, target: targetId, tile: attack.targetTile, troops: Math.floor(attack.pool) });
      return { ok: true, attackId: attack.id, committed, merged: true };
    }

    attack = fresh;
    attack.id = this.nextId++;
    attack.pool = pool;
    attack.tileLimit = targetId === OWNER.NONE ? tileLimit : 0;
    this.attacks.set(attack.id, attack);
    this.attackKeys.set(key, attack.id);
    this.events.push({
      type: 'attack:start',
      id: attack.id,
      attacker: attackerId,
      target: targetId,
      tile: tTile,
      troops: Math.floor(pool),
    });
    return { ok: true, attackId: attack.id, committed };
  }

  /**
   * Geri çekilme (Revizyon 29):
   *   - Saldırının ilk 2 sn'sinde hiç karo alınmadıysa (yanlış tık): KAYIPSIZ ve ANINDA iptal, hedef kilidi yok.
   *   - Aksi halde: askerin %75'i döner (%25 kayıp), dönüş 3 sn sürer ve aynı hedefe 8 sn yeniden saldırılamaz.
   */
  retreat(attackerId, attackId) {
    const cfg = COMBAT_CONFIG;
    const attack = this.attacks.get(attackId);
    if (!attack || attack.attacker !== attackerId) return { ok: false, reason: 'not_found' };
    if (!attack.captured && this.time - attack.startedAt <= cfg.misclickGraceMs) {
      this._endAttack(attack, 'cancelled_free');
      return { ok: true, free: true, returned: Math.floor(Math.max(0, attack.pool)) };
    }
    const back = Math.max(0, attack.pool) * cfg.retreatReturnRatio;
    this._removeAttack(attack);
    if (back > 0 && this.troops.isAlive(attackerId)) {
      this.returns.push({ owner: attackerId, amount: back, at: this.time + cfg.retreatReturnMs });
    }
    this.retreatLock.set(`${attackerId}:${attack.target}`, this.time + cfg.retreatLockMs);
    this.events.push({
      type: 'attack:end', id: attack.id, attacker: attackerId, target: attack.target, reason: 'retreat',
      returned: Math.floor(back), returnInMs: cfg.retreatReturnMs, lockMs: cfg.retreatLockMs,
    });
    return { ok: true, returned: Math.floor(back), returnInMs: cfg.retreatReturnMs, lockMs: cfg.retreatLockMs };
  }

  // -------------------------------------------------------------------
  // DENİZ ÇIKARMASI ("Sıfır Fizik": sadece varış süresi hesaplanır)
  // -------------------------------------------------------------------
  /**
   * @param {number} attackerId
   * @param {number} portTile   Saldıranın sahip olduğu Liman karosu
   * @param {number} destTile   Çıkarma yapılacak kıyı karosu
   * @param {number} percent
   */
  launchNavalInvasion(attackerId, portTile, destTile, percent) {
    const cfg = COMBAT_CONFIG;
    const map = this.map;
    if (!isValidAttackPercent(percent)) return { ok: false, reason: 'invalid_percent' };
    if (!this.troops.isAlive(attackerId)) return { ok: false, reason: 'attacker_dead' };
    if (this.troops.getKind(attackerId) === OWNER_KIND.TRIBE) return { ok: false, reason: 'tribe_cannot_attack' };
    if (portTile < 0 || portTile >= map.size || destTile < 0 || destTile >= map.size) {
      return { ok: false, reason: 'out_of_bounds' };
    }
    if (map.owner[portTile] !== attackerId || map.building[portTile] !== BUILDING_CODE.PORT || !map.isBuilt(map.rootOf(portTile))) {
      return { ok: false, reason: 'no_port' }; // iskele (inşa halindeki) liman çıkarma yapamaz
    }
    if (map.terrain[destTile] === TERRAIN.WATER) return { ok: false, reason: 'dest_is_water' };
    if (!map.isCoastal(destTile)) return { ok: false, reason: 'dest_not_coastal' };
    const destOwner = map.owner[destTile];
    if (destOwner === attackerId) return { ok: false, reason: 'own_tile' };
    if (map.ruinUntil[destTile] > this.time) return { ok: false, reason: 'ruins' };
    if (destOwner !== OWNER.NONE) {
      if (!this.troops.isAlive(destOwner)) return { ok: false, reason: 'target_dead' };
      if (this.diplomacy.areAllied(attackerId, destOwner)) return { ok: false, reason: 'allied' };
      if (this._isPlayerTarget(destOwner) && this.isProtected(destOwner)) return { ok: false, reason: 'protected' };
    }
    if (!map.sharesWaterBody(portTile, destTile)) return { ok: false, reason: 'no_sea_route' };
    const route = seaRoute(map, portTile, destTile);
    if (!route.ok) return { ok: false, reason: 'no_sea_route' };

    let active = 0;
    for (const inv of this.navalInvasions.values()) if (inv.attacker === attackerId) active++;
    if (active >= cfg.naval.maxActivePerOwner) return { ok: false, reason: 'too_many_naval' };

    if (this.time - this.lastLaunch[attackerId] < cfg.launchCooldownMs && this.lastLaunch[attackerId] > 0) {
      return { ok: false, reason: 'cooldown' };
    }

    // Revizyon 41: boş kıyıya çıkarma da KARE paketiyle sınırlıdır (eskiden tavansızdı: %75 çıkarma tek seferde binlerce karo alabiliyordu)
    const homeTroops = this.troops.getTroops(attackerId);
    const available = Math.floor((homeTroops * cfg.maxCommitPercent) / 100);
    let committed;
    let tileLimit = 0;
    if (destOwner === OWNER.NONE) {
      const plan = neutralPackagePlan(neutralPackageTiles(percent), map.tileCount[attackerId], available);
      tileLimit = plan.tiles;
      committed = Math.min(Math.ceil(plan.spend * cfg.neutralSpendMargin), available);
    } else {
      committed = Math.min(Math.floor((homeTroops * percent) / 100), available);
    }
    if (committed < cfg.minAttackTroops) return { ok: false, reason: 'not_enough_troops' };

    if (this._isPlayerTarget(destOwner)) this._endProtection(attackerId, 'naval');
    this.troops.removeTroops(attackerId, committed);
    this.lastLaunch[attackerId] = this.time || 1;

    const dist = route.length; // deniz rotası uzunluğu (Revizyon 36: gemi karadan geçmez; kuş uçuşu değil)
    const durationMs = Math.round(Math.max(cfg.naval.minTravelMs, Math.round((dist / cfg.naval.tilesPerSecond) * 1000)) / this.speedScale);

    const inv = {
      id: this.nextId++,
      attacker: attackerId,
      portTile,
      destTile,
      troops: committed,
      tileLimit,
      departAt: this.time,
      arriveAt: this.time + durationMs,
    };
    this.navalInvasions.set(inv.id, inv);

    // İstemci bu olayla gemi animasyonunu oynatır; fizik simülasyonu YOK.
    this.events.push({
      type: 'naval:launch',
      id: inv.id,
      attacker: attackerId,
      fromTile: portTile,
      toTile: destTile,
      troops: committed,
      departAt: inv.departAt,
      arriveAt: inv.arriveAt,
      durationMs,
    });
    return { ok: true, id: inv.id, arriveAt: inv.arriveAt, durationMs };
  }

  /** Revizyon 45: çıkarma gemisi savaş gemisince durduruldu: askerlerin `loss` oranı ölür, kalanı limana geri döner. */
  _interceptNaval(inv, loss) {
    this.navalInvasions.delete(inv.id);
    const lost = Math.min(inv.troops, Math.round(inv.troops * loss));
    const back = inv.troops - lost;
    if (back > 0 && this.troops.isAlive(inv.attacker)) this.troops.addTroops(inv.attacker, back);
    this.events.push({
      type: 'naval:intercepted', id: inv.id, attacker: inv.attacker, by: inv.interceptBy, owner: inv.interceptOwner,
      tile: inv.interceptTile, troops: inv.troops, lost, returned: back,
    });
  }

  _resolveNavalArrival(inv) {
    this.navalInvasions.delete(inv.id);
    const attacker = inv.attacker;
    if (!this.troops.isAlive(attacker)) return;

    const map = this.map;
    const destOwner = map.owner[inv.destTile];
    const returnTroops = () => this.troops.addTroops(attacker, inv.troops);

    if (destOwner === attacker || map.ruinUntil[inv.destTile] > this.time) { returnTroops(); return; }
    if (destOwner !== OWNER.NONE) {
      if (!this.troops.isAlive(destOwner) || this.diplomacy.areAllied(attacker, destOwner)) {
        returnTroops();
        return;
      }
    }

    const heap = new MinHeap();
    const queued = new Map([[inv.destTile, 0]]);
    heap.push(0, inv.destTile);
    const attack = {
      id: this.nextId++,
      attacker,
      target: destOwner,
      targetTile: -1,
      pool: inv.troops,
      heap,
      queued,
      seeds: new Set([inv.destTile]), // ilk karo komşuluk şartı aramaz
      progress: 1, postTile: -1, postUntil: 0,
      naval: true,
      reachedExtra: null,
      startedAt: this.time,
      captured: 0,
      tileLimit: destOwner === OWNER.NONE ? Math.max(0, inv.tileLimit || 0) : 0,
    };
    this.attacks.set(attack.id, attack);
    this.events.push({
      type: 'naval:land',
      invasionId: inv.id,
      attackId: attack.id,
      attacker,
      target: destOwner,
      tile: inv.destTile,
      troops: Math.floor(inv.troops),
    });
  }

  // -------------------------------------------------------------------
  // TICK
  // -------------------------------------------------------------------
  /** @param {number} dtSeconds */
  tick(dtSeconds) {
    this.time += dtSeconds * 1000;
    this.diplomacy.tick(this.time);
    this.construction.tick(this.time);
    this._tickReturns();

    for (const inv of [...this.navalInvasions.values()]) {
      // Revizyon 45: düşman savaş gemisi menzilinde yakalanan çıkarma varıştan önce durdurulur
      if (inv.interceptAt && inv.interceptAt <= this.time && inv.interceptAt < inv.arriveAt) {
        const loss = typeof this.navalIntercept === 'function' ? this.navalIntercept(inv) : -1;
        if (loss >= 0) { this._interceptNaval(inv, loss); continue; }
        inv.interceptAt = 0; // savaş gemisi artık yok / müttefik oldu: çıkarma yoluna devam eder
      }
      if (inv.arriveAt <= this.time) this._resolveNavalArrival(inv);
    }

    for (const b of [...this.bombs.values()]) {
      if (b.arriveAt <= this.time) this._detonateBomb(b);
    }

    this._computeOwnerScales();
    for (const attack of [...this.attacks.values()]) {
      if (!this.attacks.has(attack.id)) continue; // bu tick'te sonlandırılmış olabilir
      this._processAttack(attack, dtSeconds);
    }
    if (this.retreatLock.size > 0) {
      for (const [k, until] of this.retreatLock) if (until <= this.time) this.retreatLock.delete(k);
    }

    if (this.time - this._lastRuinPrune >= COMBAT_CONFIG.ruinPruneEveryMs) {
      this._lastRuinPrune = this.time;
      this.map.pruneRuins(this.time);
    }

    this._checkWin();
  }

  /** Geri çekilen askerin dönüş süresi dolanları sahibine ekler. */
  _tickReturns() {
    if (this.returns.length === 0) return;
    const keep = [];
    for (const r of this.returns) {
      if (r.at > this.time) { keep.push(r); continue; }
      if (this.troops.isAlive(r.owner)) this.troops.addTroops(r.owner, r.amount);
    }
    this.returns = keep;
  }

  /** Bir saldırının HAM hızı (karo/sn): 4 .. 12, asker sayısıyla yumuşak doygun artar; sahipsiz genişlemede 6 .. 28 (Revizyon 41). */
  _rawSpeed(attack) {
    const cfg = COMBAT_CONFIG;
    const sat = (pool, scale) => 1 - Math.exp(-Math.max(0, pool) / scale);
    let speed = cfg.baseTilesPerSecond + (cfg.maxTilesPerSecond - cfg.baseTilesPerSecond) * sat(attack.pool, cfg.speedScaleTroops);
    if (attack.target === OWNER.NONE) {
      attack.poolPeak = Math.max(attack.poolPeak || 0, attack.pool); // destek askeri gelirse hız yeniden hesaplanır
      speed = cfg.neutralTilesPerSecond + (cfg.neutralMaxTilesPerSecond - cfg.neutralTilesPerSecond) * sat(attack.poolPeak, cfg.neutralSpeedScaleTroops);
    }
    return speed * this.speedScale;
  }

  /** Oyuncu başına TÜM rakip saldırılarının toplam hızı 18 karo/sn'yi aşarsa hepsi orantılı yavaşlar. */
  _computeOwnerScales() {
    const sums = new Float64Array(OWNER_ARRAY_SIZE);
    for (const a of this.attacks.values()) {
      if (a.target !== OWNER.NONE) sums[a.attacker] += this._rawSpeed(a);
    }
    const cap = COMBAT_CONFIG.ownerMaxTilesPerSecond * this.speedScale;
    for (let o = 0; o < OWNER_ARRAY_SIZE; o++) this._ownerScale[o] = sums[o] > cap ? cap / sums[o] : 1;
  }

  _processAttack(attack, dt) {
    const cfg = COMBAT_CONFIG;
    const { attacker, target } = attack;

    if (!this.troops.isAlive(attacker)) { this._dropAttack(attack); return; }
    if (target !== OWNER.NONE) {
      if (!this.troops.isAlive(target)) { this._endAttack(attack, 'target_dead'); return; }
      if (this.diplomacy.areAllied(attacker, target)) { this._endAttack(attack, 'allied'); return; }
      if (this._isPlayerTarget(target) && this.isProtected(target)) { this._endAttack(attack, 'protected'); return; }
    }

    // Boş toprağa genişleme hızlıdır ve havuz bitene kadar sürer; rakip saldırısı cephe hızında kalır
    // ve oyuncunun toplam rakip saldırı hızı tavanına (18 karo/sn) tabidir.
    let speed = this._rawSpeed(attack);
    if (target !== OWNER.NONE) speed *= this._ownerScale[attacker];
    // Revizyon 93: karakolun direnci. Cephe karakolun menziline girdiyse (sıradaki karo ya da son alınan karo menzilde) TÜM saldırı
    // yarı hıza düşer; cephe menzilden çıkınca 1,5 sn sonra, karakol YIKILINCA hemen normale döner.
    if (target !== OWNER.NONE) {
      if (attack.heap.size > 0) {
        const nt = attack.heap.peekVal();
        if (defensePostMultiplierAt(this.map, nt, target) > 1) { attack.postTile = nt; attack.postUntil = this.time + cfg.defensePost.slowHoldMs; }
      }
      if (attack.postUntil > this.time && attack.postTile >= 0 && defensePostMultiplierAt(this.map, attack.postTile, target) > 1) {
        speed *= cfg.defensePost.attackSpeedMultiplier;
      }
    }
    attack.progress = Math.min(attack.progress + speed * dt, speed * 2 + 2);

    let conquered = 0;
    const map = this.map;

    while (attack.heap.size > 0 && conquered < cfg.maxTilesPerTickPerAttack) {
      const tile = attack.heap.peekVal();

      if (!this._isValidFrontierTile(attack, tile)) {
        attack.heap.pop();
        attack.queued.delete(tile);
        continue;
      }

      const timeCost = 1 / map.speedMultiplier(tile); // ova=1, highland=2
      if (attack.progress < timeCost) break;

      const loss = this._tileLoss(attack, tile);
      if (attack.pool < loss.attackerLoss) {
        this._endAttack(attack, 'exhausted');
        return;
      }

      attack.heap.pop();
      const depth = attack.queued.get(tile) || 0;
      attack.queued.delete(tile);
      attack.progress -= timeCost;
      this._conquer(attack, tile, loss, depth);
      conquered++;

      if (!this.attacks.has(attack.id)) return;
      // Revizyon 41: KARE paketi doldu -> genişleme biter, artan asker eve döner (_endAttack)
      if (attack.tileLimit > 0 && (attack.captured || 0) >= attack.tileLimit) {
        this._endAttack(attack, 'limit');
        return;
      }
      // Revizyon 44: RAKİP saldırısı da "hedefe ulaşıldı" diye BİTMEZ: asker tükenene ya da erişilebilir tüm toprak alınana kadar sürer
      // (eskiden hedef karo + 30 karo pekiştirmeden sonra duruyordu). Hedef karo yalnızca cephenin YÖNÜNÜ belirler.
      if (cfg.wave.endOnReached && target !== OWNER.NONE && attack.reachedExtra !== null && attack.reachedExtra <= 0) {
        this._endAttack(attack, 'reached');
        return;
      }
    }

    if (attack.heap.size === 0) this._endAttack(attack, 'complete');
  }

  _isValidFrontierTile(attack, tile) {
    const map = this.map;
    if (map.owner[tile] !== attack.target) return false;
    if (map.terrain[tile] === TERRAIN.WATER) return false;
    if (map.ruinUntil[tile] > this.time) return false;   // bomba krateri: alınamaz
    if (attack.seeds && attack.seeds.has(tile)) return true;
    return map.hasNeighborOwnedBy(tile, attack.attacker);
  }

  _tileLoss(attack, tile) {
    const cfg = COMBAT_CONFIG;
    const terrainMult = this.map.isHighland(tile) ? cfg.highlandLossMultiplier : 1;

    if (attack.target === OWNER.NONE) {
      return { attackerLoss: neutralTileCostFor(this.map.tileCount[attack.attacker]) * terrainMult, defenderLoss: 0 };
    }

    const defender = attack.target;
    const density = this.troops.getTroops(defender) / Math.max(1, this.map.tileCount[defender]);

    const isTribe = this.troops.getKind(defender) === OWNER_KIND.TRIBE;
    let attackerLoss = Math.max(cfg.minTileCost, density * cfg.attackerLossFactor * terrainMult);
    if (isTribe) attackerLoss = Math.min(attackerLoss, cfg.tribeTileCostCap * terrainMult);
    attackerLoss *= defensePostMultiplierAt(this.map, tile, defender); // menzildeki en güçlü karakol (üst üste binmez)
    if (this.diplomacy.isTraitor(defender)) {
      attackerLoss /= cfg.diplomacy.traitorEaseMultiplier;    // 2x kolay fetih
    }
    const defenderLoss = density * cfg.defenderLossFactor;
    return { attackerLoss, defenderLoss, loot: isTribe ? 0 : defenderLoss * cfg.lootRatio };
  }

  _conquer(attack, tile, loss, depth = 0) {
    const map = this.map;
    const { attacker, target } = attack;

    // Fetih altını çarpanı: hedefin karosu saldıranın >= 2 katıysa x1,5; yarısından azsa x0,5 (fetihten ÖNCEki sayılarla)
    const goldMult = target === OWNER.NONE ? neutralGoldMultiplier(map.tileCount[attacker]) : conquestRatioMultiplier(map.tileCount[attacker], map.tileCount[target]);
    // Revizyon 44: karoda BİTMİŞ bina varsa yıkılmaz, tüm kaplama alanıyla fetheden oyuncuya GEÇER (liman, şehir, fabrika...)
    // Savunma Karakolu ele GEÇMEZ, yıkılır (setOwner binayı yıkar)
    const isPost = target !== OWNER.NONE && map.building[tile] !== 0 && map.building[map.root[tile] - 1] === BUILDING_CODE.DEFENSE_POST;
    const cap = isPost ? (map.setOwner(tile, attacker), null) : map.captureTile(tile, attacker);
    attack.captured = (attack.captured || 0) + 1;
    if (cap) {
      for (const t of cap.tiles) if (t !== tile) { this.tileChanges.push(t, attacker); if (attack.seeds) attack.seeds.delete(t); }
      this.buildingChanges.push(cap.root, map.packedAt(cap.root));
      this.events.push({
        type: 'building:captured', root: cap.root, tile, attacker, owner: cap.old, building: BUILDING_ID_BY_CODE[map.building[cap.root]],
        count: cap.captured, lostPending: cap.lostPending,
      });
    } else if (map.lastDestroyedRoot >= 0) {
      // Bina karosu ele geçti: çok karolu bina bölünemez, yıkılır
      this.buildingChanges.push(map.lastDestroyedRoot, 0);
      this.events.push({ type: 'building:destroyed', root: map.lastDestroyedRoot, tile, by: attacker, owner: target, count: map.lastDestroyedCount || 1 });
      map.lastDestroyedRoot = -1;
    }
    attack.pool -= loss.attackerLoss;
    if (loss.loot) attack.pool += loss.loot; // ganimet: fetih orduyu besler
    if (attack.seeds) attack.seeds.delete(tile);
    this.tileChanges.push(tile, attacker);
    this.conquestLog.push(attacker, target, goldMult);
    this._touched.add(attacker);

    if (target !== OWNER.NONE) {
      this.troops.removeTroops(target, loss.defenderLoss);
      if (map.tileCount[target] === 0) this._eliminate(target, attacker);
    }

    // Hedef karoya ulaşıldı: kısa pekiştirme turu başlar
    const wave = COMBAT_CONFIG.wave;
    if (attack.reachedExtra === null && tile === attack.targetTile) {
      attack.reachedExtra = wave.reachedExtraTiles;
    } else if (attack.reachedExtra !== null) {
      attack.reachedExtra--;
    }

    // Yeni cephe karoları (bir derinlik katmanı ileride)
    const n = map.getNeighbors(tile, this._nbr);
    for (let k = 0; k < n; k++) {
      const j = this._nbr[k];
      if (map.owner[j] === target && map.terrain[j] !== TERRAIN.WATER &&
          map.ruinUntil[j] <= this.time && !attack.queued.has(j)) {
        attack.queued.set(j, depth + 1);
        attack.heap.push(this._priority(attack, j, depth + 1), j);
      }
    }
  }

  /**
   * Düşük değer = önce fethedilir.
   *   derinlik   : sınırdan kaç adım uzakta (katman katman dalga)
   *   hedef mesafesi : hedef karoya yakın karolar öne alınır (cephe hedefe sivrilir)
   *   delik bonusu : çevresi bize ait karolar hızla kapanır
   */
  _priority(attack, tile, depth) {
    const w = COMBAT_CONFIG.wave;
    const map = this.map;
    let key = depth * w.depthWeight;
    if (attack.targetTile >= 0) {
      const dx = (tile % map.width) - (attack.targetTile % map.width);
      const dy = ((tile / map.width) | 0) - ((attack.targetTile / map.width) | 0);
      key += Math.sqrt(dx * dx + dy * dy) * w.distWeight;
    }
    key -= w.holeBonus * map.countNeighborsOwnedBy(tile, attack.attacker);
    if (map.isHighland(tile)) key += w.highlandPenalty;
    if (attack.target !== OWNER.NONE) {
      const pd = nearestPostDist(map, tile, attack.target);
      if (pd >= 0) key += pd * COMBAT_CONFIG.defensePost.priorityPull * w.distWeight * 4; // karakola yakın karo önce
    }
    // Deterministik sapma (rastgele sayı üretecini tüketmez)
    key += (((Math.imul(tile, 2654435761) >>> 8) & 1023) / 1023) * w.jitter;
    return key;
  }

  /** `tile` çevresinde (kare yarıçap `radius`) `owner`'a ait en yakın kara karosu; yoksa -1 (Revizyon 41: hedef karo yakalama). */
  _nearestOwnedTile(tile, owner, radius) {
    const map = this.map;
    const cx = tile % map.width;
    const cy = (tile / map.width) | 0;
    let best = -1;
    let bestD = Infinity;
    for (let dy = -radius; dy <= radius; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= map.height) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= map.width) continue;
        const i = y * map.width + x;
        if (map.owner[i] !== owner || map.terrain[i] === TERRAIN.WATER || map.ruinUntil[i] > this.time) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD || (d === bestD && i < best)) { bestD = d; best = i; }
      }
    }
    return best;
  }

  /** Bekleyen karoların anahtarlarını (hedef değiştiğinde) yeniden hesaplar. */
  _rebuildHeap(attack) {
    const heap = new MinHeap();
    for (const [tile, depth] of attack.queued) heap.push(this._priority(attack, tile, depth), tile);
    attack.heap = heap;
  }

  /** Saldırganın hedef sahibiyle ortak sınırındaki karoları derinlik 0 ile kuyruğa alır. */
  _collectFrontier(attack) {
    const map = this.map;
    const { attacker, target } = attack;
    const nb = new Int32Array(4);
    const owner = map.owner;
    for (let i = 0; i < map.size; i++) {
      if (owner[i] !== attacker) continue;
      const n = map.getNeighbors(i, nb);
      for (let k = 0; k < n; k++) {
        const j = nb[k];
        if (owner[j] === target && map.terrain[j] !== TERRAIN.WATER &&
            map.ruinUntil[j] <= this.time && !attack.queued.has(j)) {
          attack.queued.set(j, 0);
          attack.heap.push(this._priority(attack, j, 0), j);
        }
      }
    }
  }

  // -------------------------------------------------------------------
  // SONLANDIRMA / ELEME / KAZANMA
  // -------------------------------------------------------------------
  // -------------------------------------------------------------------
  // BOMBALAR (Füze Silosundan fırlatılır; Jeton/Altın tahsilatı sunucunun işi)
  // -------------------------------------------------------------------
  launchBomb(attackerId, bombId, targetTile) {
    const cfg = COMBAT_CONFIG.bombs;
    const map = this.map;
    const bomb = cfg.types[bombId];
    if (!bomb || !BOMBS[bombId]) return { ok: false, reason: 'unknown_bomb' };
    if (!Number.isInteger(targetTile) || targetTile < 0 || targetTile >= map.size) {
      return { ok: false, reason: 'invalid_tile' };
    }
    if (!this.troops.isAlive(attackerId)) return { ok: false, reason: 'attacker_dead' };
    if (this.troops.getKind(attackerId) === OWNER_KIND.TRIBE) return { ok: false, reason: 'tribe_cannot_attack' };
    if (map.terrain[targetTile] === TERRAIN.WATER) return { ok: false, reason: 'invalid_tile' };

    const targetOwner = map.owner[targetTile];
    if (targetOwner === attackerId) return { ok: false, reason: 'own_tile' };
    if (targetOwner !== OWNER.NONE) {
      if (!this.troops.isAlive(targetOwner)) return { ok: false, reason: 'target_dead' };
      if (this.diplomacy.areAllied(attackerId, targetOwner)) return { ok: false, reason: 'allied' };
      if (this._isPlayerTarget(targetOwner) && this.isProtected(targetOwner)) return { ok: false, reason: 'protected' };
    }

    // Yalnızca BİTMİŞ silolar füze fırlatır (iskele silo işe yaramaz)
    const silos = new Set();
    for (const sRoot of map.getOwnedBuildingTiles(attackerId, 'MISSILE_SILO')) if (map.isBuilt(sRoot)) silos.add(sRoot);
    if (silos.size === 0) return { ok: false, reason: 'no_silo' };
    // Ortak bomba kilidi: son atılan bombanın süresi dolmadan hiçbir bomba atılamaz
    if (this.time < this.bombLockUntil[attackerId]) {
      return { ok: false, reason: 'cooldown', leftMs: Math.ceil(this.bombLockUntil[attackerId] - this.time) };
    }
    let inFlight = 0;
    for (const b of this.bombs.values()) if (b.attacker === attackerId) inFlight++;
    if (inFlight >= cfg.maxInFlight) return { ok: false, reason: 'too_many_bombs' };

    // En yakın silo
    const tx = map.xOf(targetTile);
    const ty = map.yOf(targetTile);
    let silo = -1;
    let best = Infinity;
    for (const s of silos) {
      const d = Math.hypot(map.buildingCenterX(s) - tx, map.buildingCenterY(s) - ty);
      if (d < best) { best = d; silo = s; }
    }
    // Füze silonun MERKEZİNDEN çıkar
    silo = map.idx(Math.floor(map.buildingCenterX(silo)), Math.floor(map.buildingCenterY(silo)));
    // Uçuş süresi bomba türüne göre: mesafe / hız, en az minFlightMs, en çok maxFlightMs (12 sn)
    const durationMs = Math.round(Math.min(cfg.maxFlightMs, Math.max(bomb.minFlightMs, Math.round((best / bomb.tilesPerSecond) * 1000))) / this.speedScale);
    if (this._isPlayerTarget(targetOwner) || targetOwner === OWNER.NONE) this._endProtection(attackerId, 'bomb');

    const b = {
      id: this.nextId++,
      attacker: attackerId,
      bomb: bombId,
      tile: targetTile,
      siloTile: silo,
      departAt: this.time,
      arriveAt: this.time + durationMs,
    };
    this.bombs.set(b.id, b);
    this.lastBomb[attackerId] = this.time || 1;
    this.bombLockUntil[attackerId] = this.time + bomb.cooldownMs / this.speedScale;

    this.events.push({
      type: 'bomb:launch',
      id: b.id,
      attacker: attackerId,
      target: targetOwner,       // mağdur da füzeyi görür
      bomb: bombId,
      fromTile: silo,
      toTile: targetTile,
      departAt: b.departAt,
      arriveAt: b.arriveAt,
      durationMs,
    });
    // UYARI: hedeflenen oyuncuya siren + "FÜZE GELİYOR!" işareti için ayrı olay (sunucu yalnızca ona yollar)
    if (this._isPlayerTarget(targetOwner)) {
      this.events.push({
        type: 'bomb:warning', id: b.id, target: targetOwner, attacker: attackerId, bomb: bombId,
        tile: targetTile, arriveAt: b.arriveAt, durationMs,
      });
    }
    return { ok: true, id: b.id, arriveAt: b.arriveAt, durationMs };
  }

  /** Hedef karoyu menzilinde tutan SAM sayısı (savunanın). */
  _samCoverCount(tile, defender) {
    const sams = this.map.getOwnedBuildingTiles(defender, 'SAM');
    if (sams.size === 0) return 0;
    const r2 = COMBAT_CONFIG.bombs.samRange ** 2;
    const tx = this.map.xOf(tile);
    const ty = this.map.yOf(tile);
    let n = 0;
    for (const s of sams) {
      const dx = this.map.buildingCenterX(s) - tx;
      const dy = this.map.buildingCenterY(s) - ty;
      if (dx * dx + dy * dy <= r2) n += this.map.builtAt(s); // yığındaki her BİTMİŞ SAM ayrı bir deneme sayılır (iskele sayılmaz)
    }
    return n;
  }

  _samCovers(tile, defender) {
    return this._samCoverCount(tile, defender) > 0;
  }

  /** Ortak bomba kilidinin kalan süresi (ms); 0 = hazır. */
  bombLockLeftMs(owner) {
    return Math.max(0, this.bombLockUntil[owner] - this.time);
  }

  _detonateBomb(b) {
    this.bombs.delete(b.id);
    const map = this.map;
    const spec = COMBAT_CONFIG.bombs.types[b.bomb];
    const attacker = b.attacker;

    // SAM önleme: sadece hedef karonun sahibinin SAM'ı. Kapsayan her SAM (en fazla maxSamRolls)
    // ayrı zar atar; zarlardan biri tutarsa füze engellenir (geçme şansı = (1 - p)^n).
    const owner0 = map.owner[b.tile];
    if (owner0 !== OWNER.NONE && owner0 !== attacker) {
      const rolls = Math.min(COMBAT_CONFIG.bombs.maxSamRolls, this._samCoverCount(b.tile, owner0));
      let blocked = false;
      for (let i = 0; i < rolls && !blocked; i++) blocked = this.rng() < spec.interceptChance;
      if (blocked) {
        this.events.push({
          type: 'bomb:intercepted', id: b.id, attacker, bomb: b.bomb, tile: b.tile, target: owner0,
        });
        return;
      }
    }

    // Etkilenen karolar (kendi ve müttefik toprağı etkilenmez)
    const cx = map.xOf(b.tile);
    const cy = map.yOf(b.tile);
    const r = spec.radius;
    const hitTiles = [];
    const hitCount = new Map();
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (!map.inBounds(x, y)) continue;
        const i = map.idx(x, y);
        if (map.terrain[i] === TERRAIN.WATER) continue;
        const o = map.owner[i];
        if (o === OWNER.NONE || o === attacker) continue;
        if (this.diplomacy.areAllied(attacker, o)) continue;
        if (this._isPlayerTarget(o) && this.isProtected(o)) continue; // doğuş koruması patlamadan da korur
        hitTiles.push(i);
        hitCount.set(o, (hitCount.get(o) || 0) + 1);
      }
    }

    // Asker kaybı: etkilenen toprak payı x bomba öldürücülüğü
    const victims = [];
    for (const [o, count] of hitCount) {
      const share = Math.min(1, count / Math.max(1, map.tileCount[o]));
      this.troops.removeTroops(o, this.troops.getTroops(o) * spec.troopKill * share);
      victims.push(o);
    }

    // Toprak / bina yıkımı (bina önce silinir, sonra karo sahipsiz kalır)
    const wipe = spec.neutralize || spec.destroyBuildings;
    let destroyed = 0; // yıkılan bina sayısı (görev / başarım sayacı için olaya yazılır)
    if (wipe) {
      for (const i of hitTiles) {
        if (map.building[i] !== 0) {
          const n = map.stackAt(i);           // yığındaki bina sayısı (silinmeden önce)
          // Her bomba, çarptığı binayı yığınının TAMAMIYLA yıkar (istisna yok)
          if (spec.destroyBuildings) {
            const root = map.removeBuilding(i); // çok karolu / yığınlı yerleşimin TAMAMI tek vuruşta yıkılır
            if (root >= 0) { this.buildingChanges.push(root, 0); destroyed += n; }
          }
        }
        if (spec.neutralize) {
          map.setOwner(i, OWNER.NONE);
          this.tileChanges.push(i, OWNER.NONE);
        }
      }
    }

    // Krater: çemberdeki sahipsiz kara karoları bir süre HARABE (fethedilemez, inşa edilemez)
    const ruinUntil = this.time + (spec.ruinMs || 0);
    let ruined = 0;
    if (spec.ruinMs > 0) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (!map.inBounds(x, y)) continue;
          const i = map.idx(x, y);
          if (map.terrain[i] === TERRAIN.WATER || map.owner[i] !== OWNER.NONE) continue;
          if (map.addRuin(i, ruinUntil)) {
            this.ruinChanges.push(i, Math.floor(ruinUntil));
            ruined++;
          }
        }
      }
    }

    this.events.push({
      type: 'bomb:explode',
      id: b.id,
      attacker,
      bomb: b.bomb,
      tile: b.tile,
      radius: r,
      victims,
      tilesHit: hitTiles.length,
      destroyed,
      ruinMs: spec.ruinMs || 0,
      ruined,
    });

    for (const o of victims) {
      if (this.troops.isAlive(o) && map.tileCount[o] === 0) this._eliminate(o, attacker);
    }
  }

  _removeAttack(attack) {
    this.attacks.delete(attack.id);
    const key = `${attack.attacker}:${attack.target}`;
    if (this.attackKeys.get(key) === attack.id) this.attackKeys.delete(key);
  }

  /** Kalan askerleri sahibine geri verir ve saldırıyı bitirir. */
  _endAttack(attack, reason) {
    this._removeAttack(attack);
    if (attack.pool > 0 && this.troops.isAlive(attack.attacker)) {
      this.troops.addTroops(attack.attacker, attack.pool);
    }
    this.events.push({
      type: 'attack:end',
      id: attack.id,
      attacker: attack.attacker,
      target: attack.target,
      reason,
      returned: Math.floor(Math.max(0, attack.pool)),
    });
  }

  /** Saldıran elendiğinde: asker iade edilmez. */
  _dropAttack(attack) {
    this._removeAttack(attack);
    this.events.push({
      type: 'attack:end',
      id: attack.id,
      attacker: attack.attacker,
      target: attack.target,
      reason: 'attacker_dead',
      returned: 0,
    });
  }

  _cancelAttacksBetween(a, b) {
    for (const attack of [...this.attacks.values()]) {
      const pair =
        (attack.attacker === a && attack.target === b) ||
        (attack.attacker === b && attack.target === a);
      if (pair) this._endAttack(attack, 'alliance');
    }
  }

  _eliminate(victim, byOwner) {
    this.troops.eliminate(victim);
    this.diplomacy.clearOwner(victim);
    this.construction.dropOwner(victim);
    this.returns = this.returns.filter((r) => r.owner !== victim);

    for (const attack of [...this.attacks.values()]) {
      if (attack.attacker === victim) this._dropAttack(attack);
      else if (attack.target === victim) this._endAttack(attack, 'target_dead');
    }
    for (const inv of [...this.navalInvasions.values()]) {
      if (inv.attacker === victim) this.navalInvasions.delete(inv.id);
    }
    this.events.push({ type: 'eliminated', owner: victim, by: byOwner });
  }

  _checkWin() {
    if (this.winnerId !== null) return;
    for (const ownerId of this._touched) {
      if (!isPlayerOwner(ownerId) || !this.troops.isAlive(ownerId)) continue;
      if (this.map.hasReachedWinThreshold(ownerId)) {
        this.winnerId = ownerId;
        this.events.push({
          type: 'match:win',
          winner: ownerId,
          percent: this.map.getConquestPercent(ownerId),
          threshold: GAME_RULES.winConquestPercent,
        });
        break;
      }
    }
    this._touched.clear();
  }
}
