// =====================================================================
// VANTAGE: World PvP - js/systems/ClientWorld.js
// İstemci beyni. Sunucudan gelen paketleri haritaya işler; oyuncuları,
// binaları, askerleri ve diplomasi durumunu tutar ve sahneye (GameScene /
// HUD) olay yayarak "çiz" komutu gönderir.
//
// SUNUCU YETKİLİDİR: Bu sınıf durumu asla kendi başına değiştirmez
// (iyimser tahmin yok). Oyuncu eylemleri sadece sunucuya İSTEK olarak
// gider; sonuç world:delta / combat:events ile geri gelir.
//
// Yayılan olaylar (on ile dinlenir):
//   'phase' (phase)            idle | lobby | playing | ended
//   'lobby'                    lobi sayacı / oyuncu listesi değişti
//   'matchStart'               maç başladı
//   'snapshot'                 tam dünya durumu yüklendi (tam yeniden çizim)
//   'tiles' (changedTiles[])   değişen karolar (kısmi yeniden çizim)
//   'buildings'                bina listesi / yığın sayıları değişti
//   'stats'                    asker / altın güncellendi
//   'combat' (event)           her savaş / diplomasi olayı
//   'naval' (event)            gemi animasyonu için deniz çıkarması başladı
//   'proposal'                 gelen ittifak teklifi
//   'diplomacy'                yeniden bağlanma snapshot'ı ittifak / hain / teklif listesini baştan kurdu (Revizyon 40)
//   'suddenDeath'              Ani Ölüm başladı (sayaç YOK)
//   'matchEnd' ({winnerId, youWon, reason})
//   'connection' (status)      ağ durumu
//   'toast' ({text, kind})     ekranda kısa mesaj
//   'profile'                  XP / Jeton / isim değişti
//   'sessionLost'              yeniden bağlanma başarısız
//   'lobbyRejected' ({code})   sunucu lobiye almadı (ör. ranked_locked)
// =====================================================================
import {
  NET_EVENTS,
  PLAYER_COLORS,
  OWN_TERRITORY,
  BUILDINGS,
  GAME_RULES,
  buildingCost,
  stackYieldText,
  getRankFromXP,
  getRankedInfo,
  getModeRules,
  rankedAccess,
  dayKey,
  MILITARY_RANKS,
  TUTORIAL,
} from '../config.js';
import { getCosmetic, normalizeEquipped, COSMETIC_SLOTS } from '../data/cosmetics.js';
import { canUseEmote, sanitizeEmoteId, cleanOwnedEmotes, EMOTE_COOLDOWN_MS } from '../data/emotes.js';
import { claimableCount } from '../data/quests.js';
import { seasonClaimableCount, getSeasonDef, seasonNumberForDay } from '../data/season.js';
import { OFFERS, archiveItems, archiveSeasonFor, weekEndsAtMs, weekIndex } from '../data/offers.js';
import {
  GameMap,
  OWNER,
  TERRAIN,
  MAP_SIZE,
  MAP_WIDTH,
  ownerIdForSlot,
  isPlayerOwner,
  isTribeOwner,
  BUILDING_ID_BY_CODE,
  unpackCode,
  unpackCount,
  unpackPending,
} from './Map.js';
import { Emitter, NET_STATUS } from './Emitter.js';
import { TR, ALERTS, COMMON } from '../i18n/tr.js';
import { COMBAT_CONFIG, neutralPackagePlan, neutralPackageTiles } from './Combat.js';
import { TRADE_CONFIG, warshipStationCheck } from './Trade.js';
import { runtime } from '../ui/UiRuntime.js';
import { adaptRgb } from '../data/colorblind.js';

// ---------------------------------------------------------------------
// YARDIMCILAR
// ---------------------------------------------------------------------
export function formatNumber(n) {
  const v = Math.floor(n || 0);
  if (v >= 1000000) return `${(v / 1000000).toFixed(v >= 10000000 ? 0 : 1).replace('.', ',')}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 100000 ? 0 : 1).replace('.', ',')}K`;
  return String(v);
}

/** formatNumber gibi, ama yuvarlak değerlerde ".0" yazmaz (25000 -> 25K, 1500 -> 1.5K). */
export function formatGold(n) {
  return formatNumber(n).replace(/,0([KM])$/, '$1');
}

function hslToRgb(h, s, l) {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** 'hsl(h, s%, l%)' veya '#rrggbb' -> [r,g,b] */
export function parseColor(str) {
  if (typeof str !== 'string') return [160, 160, 160];
  const hsl = /hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/i.exec(str);
  if (hsl) return hslToRgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));
  const hex = /^#?([0-9a-f]{6})$/i.exec(str.trim());
  if (hex) {
    const v = parseInt(hex[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  return [160, 160, 160];
}

function toU8(data) {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Uint8Array.from(data);
  if (data && Array.isArray(data.data)) return Uint8Array.from(data.data); // {type:'Buffer', data:[...]}
  return null;
}

function toArray(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (data instanceof ArrayBuffer) return Array.from(new Int32Array(data));
  if (ArrayBuffer.isView(data)) return Array.from(data);
  return [];
}

const REASON_TEXT = Object.freeze({
  invalid_percent: 'Geçersiz saldırı yüzdesi.',
  attacker_dead: 'Elendi.',
  tribe_cannot_attack: 'Kabileler saldıramaz.',
  self_target: 'Kendi toprağına saldırılamaz.',
  target_dead: 'Hedef zaten elendi.',
  allied: 'İttifak var; saldırılamaz.',
  cooldown: 'Çok sık işlem yapıldı. Kısa süre beklenmeli.',
  too_many_attacks: 'Çok fazla eşzamanlı saldırı.',
  not_enough_troops: 'Yeterli asker yok.',
  no_border: 'Bu hedefle sınır yok.',
  no_port: 'Liman yok.',
  dest_is_water: 'Hedef deniz.',
  dest_not_coastal: 'Çıkarma için kıyı karosu seçilmeli.',
  own_tile: 'Karo zaten kendi toprağı.',
  no_sea_route: 'Bu kıyıya deniz yolu yok.',
  too_many_naval: 'Çok fazla çıkarma yolda.',
  warship_exists: 'Bu limanda zaten bir savaş gemisi var.',
  too_many_warships: 'Savaş gemisi sınırına ulaşıldı.',
  no_sea: 'Bu limanın açık denize çıkışı yok.',
  station_not_water: 'Savaş gemisi denize konur.',
  station_far: 'Limana çok uzak: en çok 8 karo yakında.',
  no_free_port: 'Savaş gemisi için boş bir bitmiş liman yok.',
  not_enough_gold: 'Yeterli Altın yok.',
  not_owner: 'Bu karo kendi toprağı değil.',
  occupied: 'Alanda başka türden bir bina var.',
  emote_not_owned: 'Bu tepki envanterde yok. Mağaza > TEPKİ.',
  emote_cooldown: 'Tepki beklemede.',
  not_coastal: 'Liman sadece kıyıya kurulur.',
  out_of_bounds: 'Bina harita dışına taşıyor.',
  ruins: 'Bomba krateri: bu bölge bir süre alınamaz / inşa edilemez.',
  unknown_building: 'Bilinmeyen bina.',
  water: 'Suya inşa edilemez.',
  no_building: 'Burada bina yok.',
  not_your_building: 'Bu bina kendi binası değil.',
  invalid_parties: 'Geçersiz diplomasi hedefi.',
  already_allied: 'Zaten müttefik.',
  no_proposal: 'Teklif bulunamadı.',
  not_allied: 'Müttefik değil.',
  dead: 'Oyuncu elendi.',
  too_many_builds: 'En fazla 3 bina aynı anda inşa edilebilir.',
  protected: 'Bu oyuncu doğuş korumasında (ilk 45 sn).',
  retreat_lock: 'Geri çekilinen hedefe kısa süre saldırılamaz.',
  propose_cooldown: 'Yeniden teklif için kısa süre beklenmeli.',
  too_many_ceasefires: 'En fazla 2 ateşkes aynı anda sürebilir.',
  under_construction: 'İnşa halindeki bina için "İNŞAYI İPTAL ET" kullanılır.',
  no_construction: 'Bu inşa artık yok.',
  not_yours: 'Bu inşa kendi inşası değil.',
});

const PROFILE_KEY = 'vantage_profile_v1';
const TUTORIAL_DONE_KEY = 'vantage_tutdone_v1'; // Revizyon 53: eğitim bu cihazda bir kez bitti (sunucu bayrağına ek güvence)
const DEFAULT_PROFILE = Object.freeze({
  name: 'Komutan',
  nameChanges: 0,            // sunucudaki isim değişikliği sayısı (ilki ücretsiz; Revizyon 35)
  nameChangeCost: 0,         // sıradaki isim değişikliğinin Jeton bedeli (sunucu bildirir)
  friendInCount: 0,          // yanıt bekleyen gelen arkadaş isteği sayısı (sunucu bildirir; menü SOSYAL rozeti, Revizyon B2b-4)
  xp: 0,
  tokens: 0,
  ownedFlags: [],            // satın alınan bayrak ID'leri
  equippedFlag: null,        // kuşanılan bayrak ID'si
  ownedCosmetics: [],        // satın alınan kozmetik ID'leri
  ownedEmotes: [],           // satın alınan Askeri İşaret ID'leri (4 ücretsiz işaret burada tutulmaz)
  earnedCosmetics: [],       // kazanılan kozmetik ID'leri (sunucu hesaplar)
  equippedCosmetics: normalizeEquipped(null),
  adsRemoved: false,         // "Reklamları Kaldır" satın alındı mı?
  adUserId: '',              // R92: AdMob SSV user_id (hesap kimliği)
  ssvRequired: false,        // R92: sunucu SSV istiyor mu (ödüllü reklamda nonce)
  firstPurchaseDone: false,  // ilk IAP yapıldı mı? (%50 bonus bir kez)
  adsWatched: { date: '', count: 0 }, // günlük ödüllü reklam sayacı (Jeton reklamı)
  xpBoost: { date: '', count: 0 },    // günlük XP x2 sayacı
  loginClaimedToday: false,           // günlük giriş ödülü bugün toplandı mı?
  loginDay: 0,                        // toplanan günlük ödül sayısı (7 günlük döngü)
  auth: { provider: 'guest', id: null, displayName: null },
  authBonusClaimed: false,
  recoverySet: false,        // Kurtarma Kodu üretilmiş mi (sunucu bildirir; kodun kendisi sunucuda saklanmaz)
  authBonusAvailable: true,  // sunucu bildirir: kapalıysa menüde "+10 JETON" vaadi gizlenir
  serverProduction: false,   // sunucu ÜRETİM modunda mı? (true ise sahte test ödeme / giriş / reklam sağlayıcıları kullanılmaz)
  processedTx: [],           // işlenmiş işlem ID'leri (çift ödül önleme)
  lp: 0,                     // Ranked Lig Puanı (sunucu cüzdanından)
  peakLp: 0,
  rankedMatches: 0,
  rankedWins: 0,
  hasUnlockedRanked: false,  // Ranked bir kez açıldı mı? (sunucu bildirir; KALICI, XP düşse de kapanmaz)
  matches: 0,
  wins: 0,
  hasCompletedTutorial: false, // İlk maç eğitimi bitti / atlandı mı (sunucu bildirir)
  tutorialDue: false,          // sıradaki normal maç eğitim odasında mı oynanacak (sunucu bildirir)
  // Günlük görevler + başarım sayaçları (sunucu hesaplar; bkz. js/data/quests.js)
  progress: Object.freeze({ day: '', quests: [], stats: {}, achClaimed: [] }),
  // Sezon: kademe / XP / toplanan kademeler (sunucu hesaplar; bkz. js/data/season.js, server/season.js)
  season: Object.freeze({ n: 0, xp: 0, tier: 0, claimed: [], claimedPremium: [], claimedCommand: [], premiumEnabled: false, commandEnabled: false, pass: 'none', premium: false }),
  // Gelir ürünleri: Başlangıç, Haftalık, Maaş Kartı, Arşiv (sunucu hesaplar; bkz. server/offers.js, js/data/offers.js)
  offers: null,
  // Kariyer: kalıcı toplamlar (sunucu hesaplar; bkz. server/career.js, js/data/social.js)
  career: Object.freeze({ tiles: 0, bombs: 0, kills: 0, mvps: 0, bestTiles: 0, bestKills: 0, bombTypes: {}, favoriteBomb: null }),
});

/** Boş (misafir, sıfır ilerleme) profil: yeni oyuncu, çıkış ve hesap silme sonrası. */
function makeBaseProfile() {
  return {
    ...DEFAULT_PROFILE,
    ownedFlags: [],
    ownedCosmetics: [],
    ownedEmotes: [],
    equippedCosmetics: normalizeEquipped(null),
    adsWatched: { ...DEFAULT_PROFILE.adsWatched },
    xpBoost: { ...DEFAULT_PROFILE.xpBoost },
    auth: { ...DEFAULT_PROFILE.auth },
    processedTx: [],
    progress: { day: '', quests: [], stats: {}, achClaimed: [] },
    season: { n: 0, xp: 0, tier: 0, claimed: [], claimedPremium: [], claimedCommand: [], premiumEnabled: false, commandEnabled: false, pass: 'none', premium: false },
    career: { tiles: 0, bombs: 0, kills: 0, mvps: 0, bestTiles: 0, bestKills: 0, bombTypes: {}, favoriteBomb: null },
  };
}

function loadProfile() {
  const base = makeBaseProfile();
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PROFILE_KEY) : null;
    if (raw) {
      const saved = JSON.parse(raw);
      return {
        ...base,
        ...saved,
        ownedFlags: Array.isArray(saved.ownedFlags) ? saved.ownedFlags : [],
        ownedCosmetics: Array.isArray(saved.ownedCosmetics) ? saved.ownedCosmetics : [],
        ownedEmotes: cleanOwnedEmotes(saved.ownedEmotes),
        equippedCosmetics: normalizeEquipped(saved.equippedCosmetics),
        processedTx: Array.isArray(saved.processedTx) ? saved.processedTx : [],
        adsWatched: { ...base.adsWatched, ...(saved.adsWatched || {}) },
        xpBoost: { ...base.xpBoost, ...(saved.xpBoost || {}) },
        auth: { ...base.auth, ...(saved.auth || {}) },
      };
    }
  } catch (_) { /* yoksay */ }
  return base;
}

// ---------------------------------------------------------------------
// CLIENT WORLD
// ---------------------------------------------------------------------
/**
 * Revizyon B2c-1: sunucuda BAKIM açıkken reddedilen YENİ eylemler (server/server.js: joinLobby + partyLiveBlock = 'play' / 'ranked';
 * denyAck = 'ads' / 'offers' / 'shop'). 'bombs' (havadaki bomba / maç içi) ve 'link' (hesap bağlama) bakımda AÇIK kalır.
 * 'play' bir sunucu bayrağı değil, istemci takma adıdır: yeni maç / eğitim / lobi başlatma.
 */
export const LIVE_MAINTENANCE_BLOCKS = Object.freeze(['play', 'ranked', 'shop', 'offers', 'ads']);

export class ClientWorld extends Emitter {
  /** @param {import('./Network.js').Network} network */
  constructor(network) {
    super();
    this.network = network;
    this.map = GameMap.createWorld();

    this.phase = 'idle';
    this.party = null;          // Revizyon 94: lobi (birlikte oyun) görünümü: sunucudan gelir
    this.partyInvites = [];     // bana gelen lobi davetleri
    this.partyAt = 0;           // son lobi güncellemesinin yerel zamanı (hazır onayı sayacı için)
    this._partyEvtAt = 0;
    this._partySynced = false;
    this._promptedInvites = new Set();
    this.roomId = null;
    this.youOwner = 0; // 0 = henüz bilinmiyor
    this.lastLostTile = new Int32Array(256).fill(-1); // sahip -> kaybettiği son karo
    this.you = null;
    this.live = { off: [], maintenance: false, message: '' }; // Revizyon 86: sunucudan gelen kapalı özellikler / bakım
    this.liveKnown = false; // Revizyon B2c-3: hello cevabı (hesap durumu) gelene kadar canlı bayrak bilgisi YOK: bayrağa bağlı düğmeler pasif / gri
    this.updateRequired = null;

    // Sahip tablosu (0..255)
    this.owners = new Array(256).fill(null);
    this.ownerRGB = new Uint8Array(256 * 3).fill(150);
    this.troops = new Float64Array(256);
    this.tribes = [];

    this.mode = 'casual'; // 'casual' | 'ranked'
    this.lobby = { countdown: null, players: [], maxPlayers: 0, state: 'lobby' };
    this.stats = { troops: 0, max: 50000, gold: 0, growth: 0, income: 0, recvAt: 0, goldAt: 0, protectMs: 0, builds: 0 };
    // İNŞA (Revizyon 29): süren inşalar (iskeleler). id -> { id, root, owner, building, startAt, endAt } (sunucu oyun zamanı, ms)
    this.constructions = new Map();
    this.map.onBuildingRemoved = (root) => this._dropConstructionsAt(root);
    this.winConquestPercent = GAME_RULES.winConquestPercent;
    this.suddenDeath = false;
    this.ended = null;
    this.eliminated = false; // bu maçta elendin mi (İZLE / ÇIK / YENİDEN OYNA paneli)
    this.eliminatedBy = 0;   // seni eleyen sahip (0 = bilinmiyor)
    this._everOwned = false;  // bu maçta toprağım oldu mu (elenme olayını kaçırırsam yedek algılama)
    this._emoteReadyAt = 0;   // Askeri İşaret: bir sonraki izinli an (Date.now; yalnızca düğme geri sayımı için)
    this.tutorialMatch = false; // bu maç sunucunun eğitim odası mı (lobi / maç başlangıcı bildirir)
    this.tutorialReward = null; // Revizyon 57: eğitimi bitirince sunucunun verdiği { tokens, xp }
    this._tutorialReplay = false; // "Eğitimi Tekrarla": sıradaki lobi eğitim odası olsun (ödülsüz)
    this.tutorial = { done: Object.fromEntries(TUTORIAL.steps.map((k) => [k, false])) }; // Revizyon 89: 11 adım
    this._clockSec = null;   // son dakika geri sayımı: son bildirilen kalan saniye
    this._topCache = { at: -Infinity, n: 0, list: [] };

    // Diplomasi (until: sunucu oyun zamanı, ms)
    this.allies = new Map();    // diğer sahip -> until
    this.traitors = new Map();  // sahip -> until
    this.proposalsIn = [];      // bize teklif edenler
    this.attacks = new Map();   // benim aktif saldırılarım: id -> {id,target,troops}
    // ortak bomba kilidi (son atılan bombanın süresi) + havadaki füzeler
    this.bombState = { lastLaunchAt: 0, cooldownMs: 0, flight: new Map() };
    this.warships = [];         // [{id, owner, root, tile}] sunucu listesi (her saniye world:stats ile gelir)
    this.roads = [];            // Revizyon 43: Fabrika - Şehir yolları [{key, owner, cityOwner, tiles}] (snapshot + değişince world:stats)
    this._convoyToastAt = -Infinity;
    this._tradeToastAt = -Infinity;     // ticaret bildirimi seyreltme

    this._serverT = 0;
    this._serverRecvAt = 0;
    this._borderCache = { at: -Infinity, set: new Set() };

    this.profile = loadProfile();

    this._bindNetwork();
  }

  // -------------------------------------------------------------------
  // PROFİL (XP / Jeton) - Faz 4'te mağaza ve ödüllerle güncellenir
  // -------------------------------------------------------------------
  getRank() { return getRankFromXP(this.profile.xp); }

  /** Seviye = rütbe indeksi + 1 (Ranked kilidi: Seviye 10). */
  getLevel() { return this.getRank().rankIndex + 1; }

  /** Ranked kilidi: Seviye 10'a ulaşıldıysa KALICI açık (hasUnlockedRanked), XP düşse de kapanmaz. */
  isRankedUnlocked() { return rankedAccess(this.profile); }

  /** Ranked lig bilgisi (Er III, Mareşal I ...). */
  getRankedInfo() { return getRankedInfo(this.profile.lp || 0); }

  /** Google/Apple hesabına bağlı mı? (sunucu cüzdanındaki bayraktan gelir) */
  isLinked() { return !!this.profile.auth && this.profile.auth.provider !== 'guest' && !!this.profile.auth.provider; }

  /**
   * Yerel profili sıfırlar (çıkış / hesap silme): Jeton, XP, kozmetik, ad, bağlantı bilgisi ve yerel kopya silinir.
   * Sunucu hesabına DOKUNMAZ (silme ve çıkış sunucu tarafında ayrıca yapılır).
   */
  resetProfile() {
    this.profile = makeBaseProfile();
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(PROFILE_KEY);
    } catch (_) { /* yoksay */ }
    this.emit('profile', this.profile);
  }

  setProfile(partial) {
    this.profile = { ...this.profile, ...partial };
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile));
    } catch (_) { /* yoksay */ }
    this.emit('profile', this.profile);
  }

  // -------------------------------------------------------------------
  // JETON & BAYRAK EKONOMİSİ (IAP / Reklam / Mağaza sistemleri kullanır)
  // NOT: Şimdilik istemci yerel; canlıya çıkmadan önce sunucu doğrulamalı
  // cüzdana taşınmalıdır (hile önleme).
  // -------------------------------------------------------------------
  // Jeton / XP / bayrak değerleri SUNUCUDA tutulur. Yerel profil yalnızca sunucudan
  // gelen account:state ile güncellenir; istemci hiçbir bakiyeyi kendisi değiştirmez.
  _onAccountState(p) {
    if (p && p.ok && !this._partySynced && this.network && this.network.connected) this.partySync(); // Revizyon 94: lobi durumu (varsa) yeniden alınır
    // Revizyon 86: sunucu bu sürümü artık kabul etmiyor -> sakin "GÜNCELLEME GEREKLİ" kartı (sahneler 'updateRequired' dinler)
    if (p && p.ok === false && p.reason === 'update_required') {
      this.updateRequired = { minVersion: typeof p.minVersion === 'string' ? p.minVersion.slice(0, 16) : '' };
      this.emit('updateRequired', this.updateRequired);
      return;
    }
    // Kapalı özellikler / bakım bilgisi (eski sunucuda yok: varsayılan hepsi açık)
    if (p && p.ok && p.live && typeof p.live === 'object') {
      const off = Array.isArray(p.live.off) ? p.live.off.filter((x) => typeof x === 'string').slice(0, 12) : [];
      const m = p.live.maintenance && p.live.maintenance.on === true;
      const next = { off, maintenance: m, message: m && typeof p.live.maintenance.msg === 'string' ? p.live.maintenance.msg.slice(0, 120) : '' };
      const changed = !this.liveKnown || next.maintenance !== this.live.maintenance || next.message !== this.live.message || next.off.join(',') !== this.live.off.join(',');
      this.live = next;
      this.liveKnown = true;
      if (changed) this.emit('live', this.live); // B2c: yalnızca değişince (her cüzdan yenilemesinde sahneler yeniden çizilmez)
    } else if (p && p.ok && !this.liveKnown) {
      // Eski sunucu (live alanı yok): hesap durumu geldi, bilgi "hepsi açık" varsayılır; yine de bir kez bildirilir
      this.liveKnown = true;
      this.emit('live', this.live);
    }
    // Sunucu hesap açmayı / doğrulamayı sınırladı (IP sınırı, hız sınırı): oyuncuya kısa bir bildirim
    if (p && p.ok === false && (p.reason === 'ip_limited' || p.reason === 'rate_limited')) {
      this.emit('toast', {
        text: p.reason === 'ip_limited' ? TR.reasons.ip_limited : TR.reasons.rate_limited,
        kind: 'warn',
      });
      return;
    }
    if (!p || !p.ok || !p.wallet) return;
    this._applyWallet(p.wallet);
  }

  _applyWallet(w) {
    this.setProfile({
      // Komutan adı SUNUCUDA saklanır (Revizyon 35): kayıtlı ad varsa o geçerlidir, yoksa yerel ad kalır
      ...(typeof w.name === 'string' && w.name ? { name: w.name } : {}),
      nameChanges: Number.isInteger(w.nameChanges) ? w.nameChanges : 0,
      nameChangeCost: Number.isInteger(w.nameChangeCost) ? w.nameChangeCost : 0,
      tokens: w.tokens,
      xp: w.xp,
      ownedFlags: w.ownedFlags,
      equippedFlag: w.equippedFlag,
      ownedCosmetics: Array.isArray(w.ownedCosmetics) ? w.ownedCosmetics : [],
      ownedEmotes: cleanOwnedEmotes(w.ownedEmotes),
      earnedCosmetics: Array.isArray(w.earnedCosmetics) ? w.earnedCosmetics : [],
      equippedCosmetics: normalizeEquipped(w.equippedCosmetics),
      adsRemoved: w.adsRemoved,
      adUserId: typeof w.adUserId === 'string' ? w.adUserId : '',
      ssvRequired: w.ssvRequired === true,
      firstPurchaseDone: w.firstPurchaseDone,
      adsWatched: w.adsWatched,
      xpBoost: w.xpBoost || { date: '', count: 0 },
      loginClaimedToday: !!w.loginClaimedToday,
      friendInCount: Number.isInteger(w.friendInCount) ? Math.max(0, Math.min(99, w.friendInCount)) : 0, // Revizyon B2b-4: menü sosyal rozeti
      loginDay: w.loginDay || 0,
      authBonusClaimed: w.authBonusClaimed,
      recoverySet: w.recoverySet === true,
      authBonusAvailable: w.authBonusAvailable !== false,
      linkEnabled: w.linkEnabled !== false,
      serverProduction: w.serverProduction === true,
      // Sunucu hangi hesabın bağlı olduğunu bilir: misafir mi, Google / Apple mı (alan yoksa mevcut değer korunur)
      ...('link' in w
        ? { auth: w.link && typeof w.link === 'object' && w.link.provider
            ? { provider: w.link.provider, id: 'linked', displayName: w.link.label || null }
            : { provider: 'guest', id: null, displayName: null } }
        : {}),
      lp: w.lp || 0,
      peakLp: w.peakLp || 0,
      rankedMatches: w.rankedMatches || 0,
      rankedWins: w.rankedWins || 0,
      hasUnlockedRanked: w.hasUnlockedRanked === true,
      matches: w.matches || 0,
      wins: w.wins || 0,
      hasCompletedTutorial: w.hasCompletedTutorial === true,
      tutorialDue: w.tutorialDue === true,
      progress: w.progress && typeof w.progress === 'object' ? w.progress : this.profile.progress,
      season: w.season && typeof w.season === 'object' ? w.season : this.profile.season,
      offers: w.offers && typeof w.offers === 'object' ? w.offers : this.profile.offers,
      career: w.career && typeof w.career === 'object' ? w.career : this.profile.career,
    });
    if (w && w.hasCompletedTutorial === true) this.markTutorialDone(); // hesap kimliği profile işlendikten SONRA (işaret hesap başına)
  }

  // ----- İlk maç eğitimi (Revizyon 28): ilerlemeyi sunucu bildirir (ÖDÜL YOK) -----
  _onTutorialProgress(p) {
    if (!p || !p.done || typeof p.done !== 'object') return;
    this.tutorial.done = { ...this.tutorial.done, ...p.done };
    this.emit('tutorial', { type: 'progress', done: this.tutorial.done });
  }

  /**
   * Eğitim bu CİHAZDA bir kez bitirildi mi? (Revizyon 53) Sunucu hesabı silinirse / bayrak kaydedilemezse bile oyuncu bir daha eğitime
   * atılmasın diye yerel işaret de tutulur; lobiye girerken sunucuya bildirilir (sunucu bayrağı onarır). Eğitim ödül vermez.
   */
  tutorialDoneLocal() {
    // Revizyon 93: işaret HESAP başınadır (eskiden cihaz geneliydi: bir hesap eğitimi bitirince aynı cihazdaki YENİ hesap da
    // "bitti" sayılıp eğitime hiç sokulmuyordu). Hesap kimliği henüz gelmediyse "bitmedi" kabul edilir; sunucu bayrağı asıl kaynaktır.
    const k = this._tutKey();
    try { return !!k && typeof localStorage !== 'undefined' && localStorage.getItem(k) === '1'; } catch (e) { return false; }
  }

  _tutKey() {
    const id = this.profile && typeof this.profile.adUserId === 'string' ? this.profile.adUserId : '';
    return id ? `${TUTORIAL_DONE_KEY}:${id}` : null;
  }

  markTutorialDone() {
    const k = this._tutKey();
    try { if (k && typeof localStorage !== 'undefined') localStorage.setItem(k, '1'); } catch (e) { /* depolama kapalı: sunucu bayrağı yeterli */ }
  }

  /**
   * Revizyon B2a: sunucu bu özelliği kapattı mı (VANTAGE_FLAGS_OFF: offers | ads | ranked | shop | bombs | link)? Hello cevabındaki `live.off`
   * listesine bakar (ağ isteği yok). Eski sunucuda liste yoktur: hepsi açık sayılır. Düğmeler bununla ÖNCEDEN gri çizilir; reddetme metni beklenmez.
   */
  isFeatureOff(flag) {
    return this.featureState(flag) !== 'open';
  }

  /**
   * Revizyon B2c: bayrağa bağlı bir düğmenin durumu (ağ isteği yok):
   *   'unknown'     : hello cevabı henüz gelmedi (ya da bağlantı koptu) -> bilgi yok, düğme pasif / gri (B2c-3)
   *   'maintenance' : sunucu bakımda ve bu eylem bakımda reddedilir (B2c-1; bkz. LIVE_MAINTENANCE_BLOCKS)
   *   'off'         : sunucu bu özelliği kapattı (live.off; B2a)
   *   'open'        : açık
   * Bakım ayrı bayraktır (live.off kapsamaz); öncelik: unknown > maintenance > off.
   */
  featureState(flag) {
    if (!this.liveKnown) return 'unknown';
    const live = this.live || {};
    if (live.maintenance === true && LIVE_MAINTENANCE_BLOCKS.includes(flag)) return 'maintenance';
    if (Array.isArray(live.off) && live.off.includes(flag)) return 'off';
    return 'open';
  }

  /** Gri düğmeye dokununca gösterilen sakin metin (durumdan): bakım / bilgi bekleniyor / kapalı. */
  featureOffText(flag) {
    const st = this.featureState(flag);
    if (st === 'maintenance') {
      const m = this.live && typeof this.live.message === 'string' ? this.live.message.trim() : '';
      return m && m !== COMMON.maintenance ? `${COMMON.server_maintenance} ${m}` : COMMON.server_maintenance; // sunucunun özel mesajı varsa eklenir
    }
    if (st === 'unknown') return COMMON.server_connecting;
    return COMMON.feature_disabled;
  }

  /** Gri düğme / hap üzerindeki kısa etiket (durumdan). */
  featureOffLabel(flag) {
    const st = this.featureState(flag);
    return st === 'maintenance' ? 'BAKIMDA' : st === 'unknown' ? 'BEKLENİYOR' : 'ŞU AN KAPALI';
  }

  /** Gri düğmenin ikinci satırındaki kısa not (ör. reklam düğmesi): durumdan. */
  featureOffNote(flag) {
    const st = this.featureState(flag);
    return st === 'maintenance' ? 'Sunucu bakımda' : st === 'unknown' ? 'Bilgi bekleniyor' : 'Şu an kapalı';
  }

  /** Eğitimi ATLA (Revizyon 57): sunucu bayrağı kapatır, ödül VERİLMEZ. */
  async skipTutorial() {
    this.markTutorialDone();
    try { return await this._accountRequest(NET_EVENTS.TUTORIAL_SKIP, {}); } catch (e) { return { ok: false, reason: 'error' }; }
  }

  /** Eğitimi TEKRARLA: oda kapanır, aynı modda yeni lobi eğitim odası olarak açılır (ödül ve XP yok). */
  replayTutorial() {
    this._tutorialReplay = true;
    this.leaveAndRejoin();
    this._tutorialReplay = false;
  }

  _onTutorialComplete(p) {
    if (!p) return;
    this.tutorialReward = p.reward && typeof p.reward === 'object' ? { tokens: p.reward.tokens | 0, xp: p.reward.xp | 0 } : null;
    this.markTutorialDone();
    if (p.wallet) this._applyWallet(p.wallet); // bayrak ve ödül (Jeton / XP) yenilenir
    this.emit('tutorial', { type: 'complete' });
  }

  async _accountRequest(event, payload) {
    const res = await this.network.request(event, payload);
    if (res && res.wallet) this._applyWallet(res.wallet);
    return res;
  }

  /** kind: 'iap' | 'ad_reward' | 'auth_bonus' | 'daily_login' (sunucu doğrular ve işler). */
  claim(kind, data = {}) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_CLAIM, { kind, ...data });
  }

  /**
   * Komutan adını sunucuda değiştirir (Revizyon 35). Ad / bedel / kara liste SUNUCUDA doğrulanır;
   * ilk değişiklik ücretsiz, sonrası STORE_CONFIG.nameChange.price Jeton.
   * @returns {Promise<{ok:boolean, reason?:string, name?:string, paid?:number, cost?:number}>}
   */
  renameCommander(name) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_RENAME, { name });
  }

  /** Günlük görev ödülünü topla (sunucu doğrular). */
  claimQuest(id) {
    return this.claim('quest', { id });
  }

  /** Başarım ödülünü topla (Jeton + varsa kozmetik; sunucu doğrular). */
  claimAchievement(id) {
    return this.claim('achievement', { id });
  }

  /**
   * Sezon ödülü topla: tek kademe (sunucu doğrular; Jeton / bayrak / hediye ürün hemen, kozmetik 'kazanılan'lara eklenir).
   * @param {'free'|'premium'|'command'} [track]  premium = Elit hattı (Elit / Komuta bileti), command = Komuta hattı (Komuta bileti); sunucu doğrular
   */
  claimSeasonTier(tier, track = 'free') {
    return this.claim('season', track === 'premium' || track === 'command' ? { tier, track } : { tier });
  }

  /** Hak edilen tüm sezon kademelerini topla (ücretsiz hat + bilete göre Elit / Komuta hatları). */
  claimSeasonAll() {
    return this.claim('season', { all: true });
  }

  /**
   * Sezon biletini satın al. level 'elit' (varsayılan) | 'command' (Komuta; Elit sahibi farkı öder).
   * Sunucu fiyatı belirler ve Jetonu düşer; iade yoktur.
   */
  buySeasonPass(level = 'elit') {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_SEASON_PASS, { level: level === 'command' ? 'command' : 'elit' });
  }

  /** Kademe Atlatma: `count` kademe (1-10) Jeton ile. Sunucu fiyatı belirler; iade yoktur. */
  buyTierSkip(count) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_TIER_SKIP, { count: Number.isInteger(count) ? count : 0 });
  }

  /**
   * Sezon görünümü (sunucudan; henüz gelmediyse boş sezon). Tanımsız sezon için ad yedeklenir.
   * @returns {{n:number, name:string, xp:number, tier:number, claimed:number[], claimedPremium:number[], claimedCommand:number[], pass:string, premium:boolean,
   *   premiumEnabled:boolean, started?:boolean, startsAt?:number, endsAt?:number, daysToStart?:number, daysLeft?:number,
   *   ticketPrice?:number, xpBonusPct?:number, todayXp?:number, dailyCap?:number, prev?:object|null}}
   */
  getSeason() {
    const s = this.profile.season || {};
    const n = Number.isInteger(s.n) && s.n >= 1 ? s.n : seasonNumberForDay(dayKey());
    return {
      ...s,
      n,
      name: s.name || getSeasonDef(n).name,
      xp: Number.isFinite(s.xp) ? s.xp : 0,
      tier: Number.isFinite(s.tier) ? s.tier : 0,
      claimed: Array.isArray(s.claimed) ? s.claimed : [],
      claimedPremium: Array.isArray(s.claimedPremium) ? s.claimedPremium : [],
      claimedCommand: Array.isArray(s.claimedCommand) ? s.claimedCommand : [],
      premiumEnabled: s.premiumEnabled === true,
      commandEnabled: s.commandEnabled === true,
      pass: s.pass === 'elit' || s.pass === 'command' ? s.pass : (s.premium === true ? 'elit' : 'none'),
      premium: s.premium === true,
      // Takvim bilgisi sunucudan gelir (istemci kendi takvimini hesaplamaz); eski sunucu yanıtında yoksa "başlamış" varsayılır
      started: s.started !== false,
    };
  }

  /** Maaş Kartı: biriken günlükleri topla (sunucu tutarı belirler). */
  claimSalary() {
    return this.claim('salary');
  }

  /** Arşiv ürünü (biten sezonun münhasır ürünü): Jetonla; fiyatı ve arşivde olup olmadığını sunucu belirler. */
  buyArchive(id) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_ARCHIVE, { id: typeof id === 'string' ? id : '' });
  }

  /**
   * Gelir ürünleri görünümü (sunucudan; henüz gelmediyse kapalı / boş). Tüm alanlar güvenli varsayılanlarla tamamlanır.
   * @returns {{enabled:boolean, starter:object, weekly:object, salary:object, archive:object}}
   */
  getOffers() {
    const o = this.profile.offers && typeof this.profile.offers === 'object' ? this.profile.offers : null;
    const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    const n = (v, d = 0) => (Number.isFinite(v) ? v : d);
    const st = (o && o.starter) || {};
    const wk = (o && o.weekly) || {};
    const sl = (o && o.salary) || {};
    const ar = (o && o.archive) || {};
    const week = Number.isInteger(wk.week) ? wk.week : weekIndex(dayKey());
    return {
      enabled: !!o && o.enabled === true,
      starter: {
        available: st.available === true, bought: st.bought === true, daysLeft: n(st.daysLeft),
        priceUSD: n(st.priceUSD, OFFERS.starter.priceUSD), tokens: n(st.tokens, OFFERS.starter.tokens),
        gifts: arr(st.gifts).length ? arr(st.gifts) : [...OFFERS.starter.gifts],
      },
      weekly: {
        available: wk.available === true, bought: wk.bought === true, week,
        endsAt: Number.isFinite(wk.endsAt) ? wk.endsAt : weekEndsAtMs(week),
        priceUSD: n(wk.priceUSD, OFFERS.weekly.priceUSD), tokens: n(wk.tokens, OFFERS.weekly.tokens), gifts: arr(wk.gifts),
      },
      salary: {
        enabled: sl.enabled === true, active: sl.active === true, ended: sl.ended === true,
        days: n(sl.days), claimed: n(sl.claimed), claimable: n(sl.claimable), amount: n(sl.amount), daysLeft: n(sl.daysLeft),
        canBuy: sl.canBuy === true, renewing: sl.renewing === true,
        priceUSD: n(sl.priceUSD, OFFERS.salary.priceUSD), instant: n(sl.instant, OFFERS.salary.instant), daily: n(sl.daily, OFFERS.salary.daily),
        cycleDays: n(sl.cycleDays, OFFERS.salary.days), renewWindowDays: n(sl.renewWindowDays, OFFERS.salary.renewWindowDays),
      },
      archive: { count: n(ar.count), season: n(ar.season, archiveSeasonFor(dayKey())), ownedCount: n(ar.ownedCount) },
    };
  }

  /**
   * Arşivdeki ürünler (şu anki sezondan ÖNCEKİ sezonların münhasır ürünleri) + sahiplik. Liste sabit veridir (istemci hesaplar),
   * fiyatı ve satın almayı SUNUCU doğrular.
   * @returns {Array<{id:string, season:number, tier:number, track:string, price:number, owned:boolean}>}
   */
  getArchive() {
    const season = this.getOffers().archive.season;
    return archiveItems(season).map((i) => ({ ...i, owned: this.ownsCosmetic(i.id) }));
  }

  /** Bugün alınabilir bir teklif var mı (menü / mağaza rozeti): Başlangıç, Haftalık veya toplanabilir Maaş günü. */
  getOfferBadge() {
    const o = this.getOffers();
    if (!o.enabled) return 0;
    return (o.starter.available ? 1 : 0) + (o.weekly.available ? 1 : 0) + (o.salary.claimable > 0 ? 1 : 0);
  }

  /** Kariyer toplamları (sunucudan; henüz gelmediyse sıfır). */
  getCareer() {
    const c = this.profile.career || {};
    const n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return {
      tiles: n(c.tiles), bombs: n(c.bombs), kills: n(c.kills), mvps: n(c.mvps),
      bestTiles: n(c.bestTiles), bestKills: n(c.bestKills),
      bombTypes: c.bombTypes && typeof c.bombTypes === 'object' ? c.bombTypes : {},
      favoriteBomb: typeof c.favoriteBomb === 'string' ? c.favoriteBomb : null,
    };
  }

  /**
   * Global liderlik listesi (En İyi 100 + kendi sıran). category: 'lp' | 'xp'.
   * @returns {Promise<{ok:boolean, reason?:string, entries?:object[], me?:object|null, total?:number, builtAt?:number}>}
   */
  /** Şimdiki zaman (ms). Testlerde ezilebilir. */
  _clockMs() { return Date.now(); }

  /** Sosyal istekleri (arkadaş / klan / davet): sunucu cevabını olduğu gibi döndürür; hata -> { ok:false, reason }. */
  async social(event, payload = {}) {
    try {
      const res = await this.network.request(event, payload);
      return res && typeof res === 'object' ? res : { ok: false, reason: 'error' };
    } catch (_) {
      return { ok: false, reason: 'error' };
    }
  }

  /** Başka oyuncunun herkese açık kartı (pid, liderlik satırından gelir). */
  async fetchPlayer(pid) {
    const res = await this.network.request(NET_EVENTS.PLAYER_VIEW, { pid });
    return res && res.ok && res.card ? res : { ok: false, reason: (res && res.reason) || 'error' };
  }

  async fetchLeaderboard(category, scope = 'world') {
    // Veri tasarrufu (Ayarlar): aynı sıralama 2 dakika boyunca yeniden istenmez
    const now = this._clockMs();
    if (runtime.dataSaver && this._lbCache) {
      const c = this._lbCache.get(`${category}:${scope}`);
      if (c && now - c.t < 120000) return c.res;
    }
    const res = await this.network.request(NET_EVENTS.LEADERBOARD_GET, scope === 'world' ? { category } : { category, scope });
    const out = res || { ok: false, reason: 'error' };
    if (out.ok) {
      if (!this._lbCache) this._lbCache = new Map();
      this._lbCache.set(`${category}:${scope}`, { t: now, res: out });
    }
    return out;
  }

  /** Revizyon B2b-4: yanıt bekleyen gelen arkadaş isteği sayısı (sunucu cüzdanından; menü SOSYAL rozeti). */
  getFriendInCount() {
    const n = this.profile && this.profile.friendInCount;
    return Number.isInteger(n) && n > 0 ? Math.min(99, n) : 0;
  }

  /** Toplanmayı bekleyen sezon kademesi sayısı (menü rozeti). */
  getSeasonClaimable() {
    return seasonClaimableCount(this.getSeason());
  }

  /** Toplanmayı bekleyen görev / başarım sayısı (menü rozeti). */
  getClaimable() {
    return claimableCount(this.profile.progress, this.profile);
  }

  /** Günlük giriş ödülü (Destekçi: reklam eşdeğeri Jeton dahil). */
  claimDailyLogin() {
    return this.claim('daily_login');
  }

  /** Sunucu Jetonu düşer ve bayrağı verir. */
  buyFlag(flagId) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_FLAG, { flagId });
  }

  ownsFlag(flagId) { return this.profile.ownedFlags.includes(flagId); }

  /**
   * flagId = null -> bayrağı çıkar. Sahip olunmayan bayrak kuşanılamaz.
   * Görünüm anında güncellenir (iyimser), AMA sonuç sunucu onayına bağlıdır:
   * reddedilirse eski bayrak geri yüklenir ve { ok:false, reason } döner.
   * @returns {Promise<{ok:boolean, reason?:string}>}
   */
  async equipFlag(flagId) {
    if (flagId !== null && !this.ownsFlag(flagId)) return { ok: false, reason: 'not_owned' };
    if (this._equipBusy) return { ok: false, reason: 'busy' };
    const prev = this.profile.equippedFlag;
    this._equipBusy = true;
    this.setProfile({ equippedFlag: flagId });
    try {
      const res = await this._accountRequest(NET_EVENTS.ACCOUNT_EQUIP_FLAG, { flagId });
      if (res && res.ok) {
        // Sunucu cüzdanı (varsa) zaten uygulandı; yoksa seçimi sabitle.
        if (!res.wallet) this.setProfile({ equippedFlag: flagId });
        return res;
      }
      // Reddedildi / ulaşılamadı: sunucunun cüzdanı varsa o geçerli, yoksa eskiye dön.
      if (!res || !res.wallet) this.setProfile({ equippedFlag: prev });
      return res || { ok: false, reason: 'error' };
    } finally {
      this._equipBusy = false;
    }
  }

  // -------------------------------------------------------------------
  // KOZMETİKLER (amblem / çerçeve / sınır / iz) - sunucu onaylı
  // -------------------------------------------------------------------
  ownsCosmetic(id) {
    return this.profile.ownedCosmetics.includes(id) || (this.profile.earnedCosmetics || []).includes(id);
  }

  /** Sahip olunan + kazanılan tüm kozmetik ID'leri (set fiyatı için). */
  ownedCosmeticSet() {
    return new Set([...(this.profile.ownedCosmetics || []), ...(this.profile.earnedCosmetics || [])]);
  }

  /** Kuşanılan kozmetik ID'si (slot: bkz. COSMETIC_SLOTS) veya null. */
  equippedCosmetic(slot) { return (this.profile.equippedCosmetics || {})[slot] || null; }

  /** En yüksek ulaşılan lig (kozmetik lig kilitleri için). */
  peakLeagueIndex() { return getRankedInfo(this.profile.peakLp || 0).leagueIndex; }

  /** Sunucu Jetonu düşer; kozmetik hesaba eklenir ve kuşanılır. */
  buyCosmetic(id) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_COSMETIC, { id });
  }

  /** Set satın alımı (sunucu eksik parçaların %75'ini keser ve hepsini kuşandırır). */
  buyCosmeticSet(setId) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_COSMETIC_SET, { setId });
  }

  // -------------------------------------------------------------------
  // ASKERİ İŞARET (emote)
  // -------------------------------------------------------------------
  /** Sunucu Jetonu düşer ve işareti hesaba ekler (ücretsiz işaret satılmaz). */
  buyEmote(id) {
    return this._accountRequest(NET_EVENTS.ACCOUNT_BUY_EMOTE, { id });
  }

  /** Bu işareti kullanabilir miyim? (4 ücretsiz her zaman; diğerleri hesapta satın alınmış olmalı.) */
  ownsEmote(id) {
    return canUseEmote(id, this.profile.ownedEmotes);
  }

  /** Düğmenin geri sayımı için kalan bekleme (ms). Kesin hüküm SUNUCUDADIR; bu yalnızca istemci tarafı yansımasıdır. */
  emoteCooldownLeftMs(now = Date.now()) {
    return Math.max(0, Math.ceil((this._emoteReadyAt || 0) - now));
  }

  /**
   * İşaret gönder. Yerel ön kontrol (maçta mı, elendin mi, sahip misin, bekleme var mı) ağa boşuna
   * paket çıkarmaz; asıl doğrulama sunucudadır.
   * @returns {{ok:boolean, reason?:string, leftMs?:number}}
   */
  sendEmote(id) {
    const eid = sanitizeEmoteId(id);
    if (!eid) return { ok: false, reason: 'invalid_payload' };
    if (this.phase !== 'playing') return { ok: false, reason: 'not_in_match' };
    if (this.eliminated) return { ok: false, reason: 'attacker_dead' };
    if (!this.ownsEmote(eid)) return { ok: false, reason: 'emote_not_owned' };
    const left = this.emoteCooldownLeftMs();
    if (left > 0) return { ok: false, reason: 'emote_cooldown', leftMs: left };
    if (!this.network.sendEmote(eid)) return { ok: false, reason: 'offline' };
    this._emoteReadyAt = Date.now() + EMOTE_COOLDOWN_MS; // iyimser: sunucu reddederse geri alınır
    return { ok: true };
  }

  _onEmoteResult(p) {
    if (p.ok) {
      const ms = Number.isFinite(p.cooldownMs) ? p.cooldownMs : EMOTE_COOLDOWN_MS;
      this._emoteReadyAt = Date.now() + ms;
      return;
    }
    if (p.reason === 'emote_cooldown' && Number.isFinite(p.leftMs)) {
      this._emoteReadyAt = Date.now() + p.leftMs; // sunucunun saatine uy
      this.emit('toast', { text: `Tepki beklemede: ${Math.ceil(p.leftMs / 1000)} sn`, kind: 'warn' });
      return;
    }
    this._emoteReadyAt = 0; // reddedilen istek bekleme başlatmaz
    this.emit('toast', { text: REASON_TEXT[p.reason] || TR.reasons[p.reason] || 'Tepki gönderilemedi.', kind: 'warn' });
  }

  /** emote:show { from, id } -> sahne ikonu gösterir. Bozuk paket sessizce yok sayılır. */
  _onEmoteShow(p) {
    if (!p || !Number.isInteger(p.from) || p.from <= 0) return;
    const id = sanitizeEmoteId(p.id);
    if (!id) return;
    this.emit('emote', { from: p.from, id });
  }

  /** Kameranın gördüğü karo kutusunu sunucuya bildirir (işaret süzgeci). Maç dışında gönderilmez. */
  reportView(rect) {
    if (this.phase !== 'playing' || !rect) return false;
    const { x0, y0, x1, y1 } = rect;
    if (![x0, y0, x1, y1].every(Number.isFinite)) return false;
    return this.network.sendView({ x0, y0, x1, y1 });
  }

  /**
   * id = null -> slottaki kozmetiği çıkar. İyimser güncelleme + sunucu onayı;
   * reddedilirse eski hâl geri yüklenir.
   */
  async equipCosmetic(slot, id) {
    if (!COSMETIC_SLOTS.includes(slot)) return { ok: false, reason: 'unknown_cosmetic' };
    if (id !== null && !this.ownsCosmetic(id)) return { ok: false, reason: 'not_owned' };
    if (this._equipBusy) return { ok: false, reason: 'busy' };
    const prev = normalizeEquipped(this.profile.equippedCosmetics);
    const next = { ...prev, [slot]: id };
    this._equipBusy = true;
    this.setProfile({ equippedCosmetics: next });
    try {
      const res = await this._accountRequest(NET_EVENTS.ACCOUNT_EQUIP_COSMETIC, { type: slot, id });
      if (res && res.ok) return res;
      if (!res || !res.wallet) this.setProfile({ equippedCosmetics: prev });
      return res || { ok: false, reason: 'error' };
    } finally {
      this._equipBusy = false;
    }
  }

  /**
   * Lobiden / maçtan ana menüye dön: sunucudaki oda üyeliği kapatılır, yerel maç
   * durumu temizlenir ve güncel cüzdan (Jeton / XP) sunucudan yeniden istenir.
   */
  leaveToMenu() {
    this.network.leaveLobby();
    this.network.refreshAccount();
    this.ended = null;
    this.eliminated = false;
    this._everOwned = false;
    this.suddenDeath = false;
    this.proposalsIn = [];
    this.attacks.clear();
    this.allies.clear();
    this.traitors.clear();
    this.youOwner = 0;
    this.you = null;
    this._resetBombState();
    this._setPhase('idle');
  }

  /**
   * "YENİDEN OYNA" (elendikten sonra ya da maç bitince): mevcut odadan temiz ayrıl,
   * AYNI modda yeni lobiye gir. Elenmiş oyuncunun ayrılması cezasızdır, ödülü işlenir.
   */
  leaveAndRejoin() {
    const mode = this.mode || 'casual';
    this.leaveToMenu();
    this.joinLobby(mode);
  }

  // -------------------------------------------------------------------
  // BOMBA BEKLEME SÜRESİ / HAVADAKİ FÜZELER (sunucu kuralının istemci aynası)
  // -------------------------------------------------------------------
  _resetBombState() {
    this.bombState = { lastLaunchAt: 0, cooldownMs: 0, flight: new Map() };
    this.warships = [];
    this.roads = [];
    this._tradeToastAt = -Infinity;
    this._convoyToastAt = -Infinity;
    if (this.constructions) this.constructions.clear(); // yeni maç / sıfırlama: iskele kayıtları da sıfırlanır
  }

  /**
   * Bir sonraki bombaya kalan süre (ms); 0 = hazır.
   * Ortak kilit: son atılan bombanın kendi bekleme süresi (napalm 10 sn ... hidrojen 45 sn).
   */
  bombCooldownLeftMs() {
    const at = this.bombState.lastLaunchAt;
    if (!at) return 0;
    return Math.max(0, this.bombState.cooldownMs - (performance.now() - at));
  }

  /** Havadaki (henüz patlamamış) füzelerim. */
  bombsInFlight() {
    const f = this.bombState.flight;
    const now = this.gameNow();
    for (const [id, arriveAt] of f) if (arriveAt < now - 3000) f.delete(id); // kaçırılan olaylara karşı
    return f.size;
  }

  /** null = atılabilir; 'cooldown' | 'max_in_flight' */
  bombBlockReason() {
    if (this.bombCooldownLeftMs() > 0) return 'cooldown';
    if (this.bombsInFlight() >= COMBAT_CONFIG.bombs.maxInFlight) return 'max_in_flight';
    return null;
  }

  // -------------------------------------------------------------------
  // AĞ BAĞLANTILARI
  // -------------------------------------------------------------------
  _bindNetwork() {
    const n = this.network;
    n.on('status', (status, info) => {
      if (status !== 'connected') this._partySynced = false; // bağlantı yenilenince lobi durumu yeniden istenir
      // Revizyon B2c-3: bağlantı koptu / yenileniyor -> canlı bayrak bilgisi eskidi; yeni hello cevabı gelene kadar bayrağa bağlı düğmeler gri
      if (status !== 'connected' && this.liveKnown) { this.liveKnown = false; this.emit('live', this.live); }
      this.emit('connection', status, info);
    });
    n.on('sessionLost', () => {
      this._setPhase('idle');
      this.emit('toast', { text: 'Bağlantı oturumu kaybedildi. Lobiye dönülüyor…', kind: 'warn' });
      this.emit('sessionLost');
    });

    n.on(NET_EVENTS.LOBBY_JOINED, (p) => this._onLobbyJoined(p));
    n.on(NET_EVENTS.LOBBY_UPDATE, (p) => this._onLobbyUpdate(p));
    n.on(NET_EVENTS.LOBBY_TICK, (p) => {
      if (!p) return;
      this.lobby.countdown = p.countdown;
      this.emit('lobby');
    });
    n.on(NET_EVENTS.LOBBY_ERROR, (p) => {
      this.emit('toast', { text: (p && p.message) || 'Lobi hatası.', kind: 'warn' });
      // Lobiye alınmadık (Ranked kilitli, hesap zaten maçta, lobi dolu ...): bekleme ekranında takılı kalma
      if (this.phase === 'lobby' && !this.you) {
        this._setPhase('idle');
        this.emit('lobbyRejected', { code: (p && p.code) || 'error' });
      }
    });
    n.on(NET_EVENTS.MATCH_START, (p) => this._onMatchStart(p));
    n.on(NET_EVENTS.WORLD_SNAPSHOT, (p) => this._onSnapshot(p));
    n.on(NET_EVENTS.WORLD_DELTA, (p) => this._onDelta(p));
    n.on(NET_EVENTS.WORLD_STATS, (p) => this._onStats(p));
    n.on(NET_EVENTS.COMBAT_EVENTS, (p) => this._onCombatEvents(p));
    n.on(NET_EVENTS.MATCH_SUDDEN_DEATH, (p) => this._onSuddenDeath(p));
    n.on(NET_EVENTS.MATCH_END, (p) => this._onMatchEnd(p));
    n.on(NET_EVENTS.ACTION_RESULT, (p) => this._onActionResult(p));
    n.on(NET_EVENTS.EMOTE_SHOW, (p) => this._onEmoteShow(p));
    n.on(NET_EVENTS.TUTORIAL_PROGRESS, (p) => this._onTutorialProgress(p));
    n.on(NET_EVENTS.TUTORIAL_COMPLETE, (p) => this._onTutorialComplete(p));
    n.on(NET_EVENTS.ACCOUNT_STATE, (p) => this._onAccountState(p));
    n.on(NET_EVENTS.PARTY_STATE, (p) => this._onPartyState(p));
    n.on(NET_EVENTS.PARTY_GO, (p) => this.emit('partyGo', p && typeof p === 'object' ? p : {}));
    n.on(NET_EVENTS.SESSION_RESUMED, () => this.emit('toast', { text: 'Bağlantı yeniden kuruldu.', kind: 'good' }));
  }

  // -------------------------------------------------------------------
  // LOBİ / BİRLİKTE OYUN (Revizyon 94): kurallar sunucuda (server/party.js); burası durumu tutar ve olay yayar
  // -------------------------------------------------------------------
  _onPartyState(p) {
    const pr = p && typeof p === 'object' ? p : {};
    this.party = pr.party && typeof pr.party === 'object' ? pr.party : null;
    this.partyInvites = Array.isArray(pr.invites) ? pr.invites : [];
    this.partyAt = this._clockMs();
    const e = this.party && this.party.evt;
    if (e && e.at !== this._partyEvtAt) { this._partyEvtAt = e.at; this.emit('partyEvent', e); }
    this.emit('party');
  }

  /** Lobi işlemi (party:act). Cevap sunucu durumunu da taşır; ağ yoksa { ok:false, reason:'no_connection' }. */
  async partyAct(payload) {
    let res;
    try {
      res = await this.network.request(NET_EVENTS.PARTY_ACT, payload);
    } catch (_) { res = null; }
    if (!res || typeof res !== 'object') return { ok: false, reason: 'no_connection' };
    if (res.reason === 'offline' && !('party' in res)) return { ok: false, reason: 'no_connection' }; // ağ katmanı: bağlı değil
    if ('party' in res) this._onPartyState(res);
    return res;
  }

  partySync() {
    this._partySynced = true;
    return this.partyAct({ action: 'sync' });
  }

  /** Henüz sorulmamış ilk lobi davetini döndürür (her davet bir kez sorulur). */
  nextInvitePrompt() {
    for (const iv of this.partyInvites) {
      if (iv.expiresAt <= Date.now()) continue;
      if (this._promptedInvites.has(iv.partyId)) continue;
      this._promptedInvites.add(iv.partyId);
      return iv;
    }
    return null;
  }

  _setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.emit('phase', phase);
  }

  // -------------------------------------------------------------------
  // LOBİ
  // -------------------------------------------------------------------
  /**
   * Lobiye gir (profildeki isim ile). mode: 'casual' | 'ranked'.
   * Verilmezse son seçilen mod kullanılır ("YENİDEN OYNA" aynı modda devam eder).
   */
  joinLobby(mode = this.mode || 'casual', opts = {}) {
    // Revizyon 94: 'custom' (özel maç) ve partyId (lobi üyesi girişi) yalnızca sunucuya gider; oyun içi mod 'casual' kalır
    const wire = mode === 'custom' ? 'custom' : (mode === 'ranked' ? 'ranked' : 'casual');
    this.mode = mode === 'ranked' ? 'ranked' : 'casual';
    // Önceki maçtan kalan kimlik temizlenir: sunucu lobiyi reddederse (LOBBY_ERROR) takılı kalma
    this.you = null;
    this.youOwner = 0;
    this.tutorialReward = null;
    this.ended = null;
    this.eliminated = false;
    this._everOwned = false;
    this.suddenDeath = false;
    this.proposalsIn = [];
    this.attacks.clear();
    this.allies.clear();
    this.traitors.clear();
    this._setPhase('lobby');
    this.network.joinLobby({
      name: this.profile.name,
      rankIndex: this.getRank().rankIndex,
      flag: this.profile.equippedFlag, // bilgi amaçlı: sunucu kendi hesabındaki bayrağı kullanır
      mode: wire,
      partyId: opts && typeof opts.partyId === 'string' ? opts.partyId : undefined,
      tutorialDone: this.profile.hasCompletedTutorial === true || this.tutorialDoneLocal(), // Revizyon 53: bir kez bitirilen eğitim bir daha açılmaz
      tutorialReplay: this._tutorialReplay === true, // Revizyon 57: Eğitimi Tekrarla
    });
    this.emit('lobby');
  }

  _registerPlayers(players) {
    for (const p of players || []) {
      const owner = ownerIdForSlot(p.slot);
      const isYou = this.youOwner !== 0 && owner === this.youOwner;
      this.owners[owner] = {
        id: owner,
        name: p.name,
        isAI: !!p.isAI,
        isTribe: false,
        rankIndex: p.rankIndex || 0,
        slot: p.slot,
        color: isYou ? OWN_TERRITORY.css : p.color,    // kendi toprağın: kamuflaj yeşili (Revizyon 20)
        flag: p.flag || null,                          // kuşanılmış bayrak ID'si
        cos: normalizeEquipped(p.cos),                 // amblem / çerçeve / sınır / iz
        lp: typeof p.lp === 'number' ? p.lp : null,    // Ranked LP (insan oyuncular)
      };
      // Renk körlüğü modu (Ayarlar): bölge renkleri ayrışabilir hâle getirilir (kapalıyken aynen)
      const rgb = adaptRgb(isYou ? OWN_TERRITORY.rgb : parseColor(p.color || PLAYER_COLORS[p.slot % PLAYER_COLORS.length]), runtime.colorblind);
      this.ownerRGB[owner * 3] = rgb[0];
      this.ownerRGB[owner * 3 + 1] = rgb[1];
      this.ownerRGB[owner * 3 + 2] = rgb[2];
    }
  }

  _registerTribes(tribes) {
    this.tribes = tribes || [];
    this.tribes.forEach((t, i) => {
      this.owners[t.owner] = { id: t.owner, name: t.name, isAI: true, isTribe: true, rankIndex: 0 };
      const rgb = hslToRgb(255 + ((i * 7) % 24), 12, 44 + ((i * 5) % 8)); // sönük gri-mor kabileler
      this.ownerRGB[t.owner * 3] = rgb[0];
      this.ownerRGB[t.owner * 3 + 1] = rgb[1];
      this.ownerRGB[t.owner * 3 + 2] = rgb[2];
    });
  }

  _onLobbyJoined(p) {
    if (!p) return;
    this.you = p.you || null;
    this.roomId = p.roomId || null;
    if (this.you && typeof this.you.slot === 'number') {
      this.youOwner = this.you.ownerId || ownerIdForSlot(this.you.slot);
    }
    this._registerPlayers(p.players);
    if (p.mode) this.mode = p.mode;
    this.tutorialMatch = p.tutorial === true;
    this.lobby = {
      countdown: p.countdown ?? null,
      players: p.players || [],
      maxPlayers: p.maxPlayers || 0,
      state: p.state || 'lobby',
    };
    this._setPhase(p.state === 'playing' ? 'playing' : 'lobby');
    this.emit('lobby');
  }

  _onLobbyUpdate(p) {
    if (!p) return;
    this._registerPlayers(p.players);
    this.lobby = {
      countdown: p.countdown ?? this.lobby.countdown,
      players: p.players || [],
      maxPlayers: p.maxPlayers || this.lobby.maxPlayers,
      state: p.state || this.lobby.state,
    };
    this.emit('lobby');
  }

  _onMatchStart(p) {
    if (!p) return;
    this._registerPlayers(p.players);
    if (typeof p.winConquestPercent === 'number') this.winConquestPercent = p.winConquestPercent;
    if (p.mode) this.mode = p.mode;
    if (p.tutorial !== undefined) this.tutorialMatch = p.tutorial === true;
    this.tutorial = { done: Object.fromEntries(TUTORIAL.steps.map((k) => [k, false])) };
    this.roomId = p.roomId || this.roomId;
    this.suddenDeath = false;
    this.ended = null;
    this.eliminated = false;
    this.eliminatedBy = 0;
    this._everOwned = false;
    this._clockSec = null;
    this._emoteReadyAt = 0;
    this._resetBombState();
    this._setPhase('playing');
    this.emit('matchStart', p);
  }

  // -------------------------------------------------------------------
  // DÜNYA SENKRONU
  // -------------------------------------------------------------------
  _setServerTime(t) {
    if (typeof t !== 'number') return;
    this._serverT = t;
    this._serverRecvAt = performance.now();
  }

  /** Sunucu oyun zamanı (ms), son pakete göre ekstrapole edilmiş. */
  gameNow() {
    return this._serverT + (performance.now() - this._serverRecvAt);
  }

  _onSnapshot(p) {
    if (!p) return;
    const owner = toU8(p.owner);
    if (!owner || owner.length !== MAP_SIZE) {
      console.warn('[ClientWorld] Geçersiz world:snapshot boyutu.');
      return;
    }
    this.map.importState({ owner, buildings: toArray(p.buildings), ruins: toArray(p.ruins), scars: p.scars === undefined ? undefined : toArray(p.scars) });
    this.constructions.clear();
    for (const c of Array.isArray(p.constructions) ? p.constructions : []) {
      if (c && Number.isInteger(c.id) && Number.isInteger(c.root) && Number.isFinite(c.endAt)) {
        this.constructions.set(c.id, {
          id: c.id, root: c.root, owner: c.owner, building: c.building,
          startAt: Number.isFinite(c.startAt) ? c.startAt : c.endAt, endAt: c.endAt,
        });
      }
    }

    this.troops.fill(0);
    for (const pair of Array.isArray(p.troops) ? p.troops : []) {
      this.troops[pair[0]] = pair[1];
    }
    if (p.tribes) this._registerTribes(p.tribes);
    this._setRoads(p.roads);
    this._setServerTime(p.t);
    this._borderCache.at = -Infinity;
    this._applyDiplomacy(p.diplomacy);

    if (this.phase !== 'playing') this._setPhase('playing');
    this._checkSelfElimination();
    this.emit('snapshot');
    this.emit('stats');
  }

  /**
   * Yeniden bağlanma snapshot'ındaki diplomasi durumunu (müttefikler, hainler, gelen teklifler) AYNEN kurar (Revizyon 40).
   * Kopma sırasında kurulan / bozulan / süresi dolan ittifaklar için gelen olaylar kaçırılmış olabilir; eski "hayalet"
   * ittifaklar silinir, sunucudaki güncel liste yazılır. Alan yoksa (maç başı yayını) mevcut durum korunur.
   */
  _applyDiplomacy(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return;
    const pair = (x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] > 0 && Number.isFinite(x[1]);
    this.allies.clear();
    for (const a of Array.isArray(d.allies) ? d.allies : []) if (pair(a)) this.allies.set(a[0], a[1]);
    this.traitors.clear();
    for (const t of Array.isArray(d.traitors) ? d.traitors : []) if (pair(t)) this.traitors.set(t[0], t[1]);
    this.proposalsIn = (Array.isArray(d.proposalsIn) ? d.proposalsIn : []).filter((o) => Number.isInteger(o) && o > 0);
    this.emit('proposal', this.proposalsIn[0]); // teklif penceresini yenile (liste boşsa kapanır)
    this.emit('diplomacy');
  }

  _onDelta(p) {
    if (!p) return;
    const tiles = toArray(p.tiles);
    const blds = toArray(p.buildings);
    const changed = [];
    const me = this.youOwner;
    const gained = [];
    const lost = [];
    const front = []; // Revizyon 54: [karo, eski sahip, yeni sahip, ...] yalnızca sahipten sahibe (savaşan cephe); boş arazi hariç

    for (let i = 0; i + 1 < tiles.length; i += 2) {
      const t = tiles[i];
      if (t < 0 || t >= MAP_SIZE) continue;
      const next = tiles[i + 1];
      const prev = this.map.setOwner(t, next);
      if (prev !== next && prev !== OWNER.NONE) this.lastLostTile[prev] = t; // elenme efekti için
      if (prev !== next && prev !== OWNER.NONE && next !== OWNER.NONE && front.length < 240) front.push(t, prev, next);
      changed.push(t);
      if (me !== 0 && prev !== next) {
        if (next === me) {
          gained.push(t);
        } else if (prev === me) {
          lost.push(t);
        }
      }
    }
    let bChanged = false;
    for (let i = 0; i + 1 < blds.length; i += 2) {
      const t = blds[i];
      if (t < 0 || t >= MAP_SIZE) continue;
      if (this._setBuilding(t, blds[i + 1])) bChanged = true;
    }
    // Bomba kraterleri: [karo, bitiş ms, ...]
    const ruins = toArray(p.ruins);
    let rChanged = false;
    for (let i = 0; i + 1 < ruins.length; i += 2) {
      if (this.map.addRuin(ruins[i], ruins[i + 1])) rChanged = true;
    }

    this._setServerTime(p.t);
    if (changed.length) {
      this._borderCache.at = -Infinity;
      this.emit('tiles', changed);
      // Efektler için: kendi kazanç / kayıplarım (sadece görsel). Altın tutarı BURADA hesaplanmaz:
      // sunucunun 'gold:gain' olayı (oran çarpanı dahil gerçek tutar) 'goldGain' olarak yayınlanır.
      if (gained.length || lost.length) this.emit('territory', { gained, lost });
      if (front.length) this.emit('front', front); // canlı cephe birlikleri (Frontline.js)
    }
    if (bChanged) this.emit('buildings');
    if (rChanged) this.emit('ruins');
    // Revizyon 54: yeni bomba izli karolar (kalıcı); harita boyacısı yalnızca bu karoların parçalarını yeniden boyar
    const scarred = this.map.takeScarChanges();
    if (scarred.length) this.emit('scars', scarred);
  }

  /**
   * code != 0: `tile` kök karosundaki yığını ayarlar / yoksa oluşturur (kaplama alanı koddan hesaplanır).
   *   `code` ağ değeridir: kod | ((yığın sayısı-1)<<3); düz kod = tek bina.
   * code == 0: `tile`yi kaplayan yerleşimin (yığının) TAMAMINI kaldırır. Değişiklik olduysa true.
   */
  _setBuilding(tile, code) {
    const map = this.map;
    if (code === 0) return map.removeBuilding(tile) >= 0;
    const kind = unpackCode(code);
    const count = unpackCount(code);
    if (map.building[tile] === kind && map.root[tile] === tile + 1) {
      // aynı tür / aynı kök: yığın sayısı ve inşa halindeki (iskele) sayısı değişir
      const a = map.setStack(tile, count);
      const b = map.setPending(tile, unpackPending(code));
      return a || b;
    }
    map.placeRaw(tile, code);
    return true;
  }

  /** Bir kök yıkılınca / ele geçirilince o köke ait inşa kayıtları düşer (iade yok). */
  _dropConstructionsAt(root) {
    for (const [id, c] of this.constructions) if (c.root === root) this.constructions.delete(id);
  }

  /** Köke ait süren inşalar (en erken biten başta). */
  constructionsAt(root) {
    const out = [];
    for (const c of this.constructions.values()) if (c.root === root) out.push(c);
    out.sort((a, b) => a.endAt - b.endAt);
    return out;
  }

  /** İnşa ilerlemesi 0..1 (sunucu oyun zamanı). */
  constructionProgress(c) {
    const span = Math.max(1, c.endAt - c.startAt);
    return Math.max(0, Math.min(1, (this.gameNow() - c.startAt) / span));
  }

  /** Doğuş korumasının kalan süresi (ms; son sunucu paketine göre geri sayar). 0 = korumasız. */
  protectionLeftMs() {
    const s = this.stats;
    if (!(s.protectMs > 0) || !s.recvAt) return 0;
    return Math.max(0, s.protectMs - (performance.now() - s.recvAt));
  }

  /**
   * İnşayı iptal et: `tile` bir iskele binasının karosu olmalı (benim). Altının %50'si iade edilir (sunucu).
   * En erken biten iskele iptal edilir (yığında birden çok iskele varsa).
   */
  requestCancelBuild(tile) {
    if (!this._canAct()) return false;
    const root = this.map.rootOf(tile);
    const list = root >= 0 && this.map.owner[root] === this.youOwner ? this.constructionsAt(root) : [];
    if (list.length === 0) {
      this.emit('toast', { text: REASON_TEXT.no_construction, kind: 'warn' });
      return false;
    }
    return this.network.sendCancelBuild(list[list.length - 1].id); // en geç biten iskele iptal edilir (en az emek kaybı)
  }

  /** Harabe (krater) karosu mu? Sunucu oyun zamanına göre. */
  isRuin(tile) { return this.map.ruinUntil[tile] > this.gameNow(); }

  /** Bina kurulabilir mi? (kaplama alanının tamamı; sunucu ayrıca doğrular) */
  canBuildAt(tile, buildingId) {
    return this.map.canPlaceBuilding(tile, this.youOwner, buildingId, this.gameNow());
  }

  _onStats(p) {
    if (!p) return;
    for (const pair of p.troops || []) this.troops[pair[0]] = pair[1];
    if (p.you) {
      this.stats = {
        troops: p.you.troops ?? this.stats.troops,
        max: p.you.max ?? this.stats.max,
        gold: p.you.gold ?? this.stats.gold,
        growth: p.you.growth ?? 0,
        income: p.you.income ?? this.stats.income,
        protectMs: p.you.protectMs ?? 0,
        builds: p.you.builds ?? 0,
        recvAt: performance.now(),
        goldAt: performance.now(),
      };
    }
    if (Array.isArray(p.warships)) {
      this.warships = p.warships
        .filter((a) => Array.isArray(a) && a.length >= 4)
        .map((a) => ({ id: a[0], owner: a[1], root: a[2], tile: a[3] }));
      this.emit('warships', this.warships);
    }
    if (Array.isArray(p.roads)) this._setRoads(p.roads);
    this._setServerTime(p.t);
    this._checkSelfElimination();
    this.emit('stats');
  }

  /** Sunucudan gelen yol listesini kurar: her giriş [anahtar, fabrika sahibi, şehir sahibi, ara nokta karoları...] (Revizyon 43). */
  _setRoads(list) {
    if (!Array.isArray(list)) return;
    this.roads = list
      .filter((a) => Array.isArray(a) && a.length >= 5 && a.slice(3).every((t) => Number.isInteger(t) && t >= 0 && t < MAP_SIZE))
      .map((a) => ({ key: a[0], owner: a[1], cityOwner: a[2], tiles: a.slice(3) }));
    this.emit('roads', this.roads);
  }

  /** Kamyonun gideceği yol (olaydaki anahtara göre); yoksa null. */
  roadOf(key) {
    return this.roads.find((r) => r.key === key) || null;
  }

  /**
   * Elenme olayı kaçırıldıysa (bağlantı kopmuşken) yedek algılama: maçta toprağım vardı ve
   * şimdi hiç kalmadı -> elenme akışını (toast + İZLE / ÇIK / YENİDEN OYNA) başlat.
   * Her saniyelik istatistik paketinde ve yeniden bağlanma anlık görüntüsünde çalışır.
   */
  _checkSelfElimination() {
    const me = this.youOwner;
    if (this.phase !== 'playing' || me === 0 || this.eliminated) return;
    if (this.map.tileCount[me] > 0) { this._everOwned = true; return; }
    if (this._everOwned) this._handleCombatEvent({ type: 'eliminated', owner: me, by: 0 });
  }

  /** Sunucu paketleri arasında altın tahmini (dakikalık gelirden; en çok 1.5 sn). */
  getDisplayGold() {
    const s = this.stats;
    if (!s.goldAt || !s.income) return s.gold;
    const sec = Math.min(1.5, (performance.now() - s.goldAt) / 1000);
    return s.gold + (s.income / 60) * sec;
  }

  /** Füze Silosu var mı? (bomba atabilmek için gerekli) */
  hasSilo() {
    if (this.youOwner === 0) return false;
    for (const r of this.map.getOwnedBuildingTiles(this.youOwner, 'MISSILE_SILO')) if (this.map.isBuilt(r)) return true; // iskele silo sayılmaz
    return false;
  }

  /** Sunucu Jeton / altın bakiyesi, eylem cevabıyla anında eşitlenir. */
  _applyActionBalance(p) {
    if (typeof p.gold === 'number') {
      this.stats = { ...this.stats, gold: p.gold, goldAt: performance.now() };
      this.emit('stats');
    }
  }

  /** Sunucu tick'leri arasında akıcı gösterim için asker tahmini. */
  getDisplayTroops() {
    const s = this.stats;
    if (!s.recvAt) return s.troops;
    const est = s.troops + (s.growth * (performance.now() - s.recvAt)) / 1000;
    return Math.min(s.max, est);
  }

  // -------------------------------------------------------------------
  // SAVAŞ / DİPLOMASİ OLAYLARI
  // -------------------------------------------------------------------
  _onCombatEvents(p) {
    const list = Array.isArray(p) ? p : (p && p.events) || [];
    for (const evt of list) this._handleCombatEvent(evt);
  }

  _handleCombatEvent(e) {
    const me = this.youOwner;
    switch (e.type) {
      case 'attack:start':
        if (e.attacker === me) this.attacks.set(e.id, { id: e.id, target: e.target, troops: e.troops });
        break;
      case 'attack:reinforced':
        if (e.attacker === me) this.attacks.set(e.id, { id: e.id, target: e.target, troops: e.troops });
        break;
      case 'attack:end':
        this.attacks.delete(e.id);
        if (e.attacker === me) {
          if (e.reason === 'retreat') {
            this.emit('toast', { text: `Geri çekilme: ${Math.floor((e.returnInMs || 0) / 1000)} sn içinde ${Math.floor(e.returned || 0)} asker döner.`, kind: 'info' });
          } else if (e.reason === 'cancelled_free') {
            this.emit('toast', { text: 'Saldırı kayıpsız iptal edildi.', kind: 'info' });
          } else if (e.reason === 'protected') {
            this.emit('toast', { text: REASON_TEXT.protected, kind: 'warn' });
          }
        }
        break;
      case 'build:start':
        this.constructions.set(e.id, { id: e.id, root: e.root, owner: e.owner, building: e.building, startAt: e.startAt, endAt: e.endAt });
        break;
      case 'build:done':
        this.constructions.delete(e.id);
        if (e.owner === me && BUILDINGS[e.building]) {
          this.emit('toast', { text: `${BUILDINGS[e.building].name} tamamlandı.`, kind: 'good' });
          this.emit('buildDone', { root: e.root, building: e.building, owner: e.owner }); // Revizyon 64: iskele biter, bina aktifleşir
        }
        break;
      case 'city:recruits':
        // Şehir bitti: kapasite artar, garnizon anında gelir (Revizyon 36). Sunucu bir sonraki senkronda aynı değeri verir;
        // burada hemen yansıtılır ki oyuncu etkiyi o anda görsün.
        if (e.owner === me) {
          this.stats = { ...this.stats, max: e.capAfter, troops: this.stats.troops + e.amount };
          this.emit('toast', {
            text: `ŞEHİR HAZIR: +${formatNumber(e.amount)} asker geldi  •  kapasite +%${e.capPct}${e.growthPct > 0 ? `  •  üretim +%${e.growthPct}` : ''}`,
            kind: 'good',
          });
          this.emit('cityRecruits', e);
          this.emit('stats');
        }
        break;
      case 'build:cancel':
        this.constructions.delete(e.id);
        break;
      case 'build:lost':
        this.constructions.delete(e.id);
        if (e.owner === me && BUILDINGS[e.building]) {
          this.emit('toast', { text: `İnşa halindeki ${BUILDINGS[e.building].name} yıkıldı.`, kind: 'warn' });
        }
        break;
      case 'protection:end':
        if (e.owner === me) {
          this.stats = { ...this.stats, protectMs: 0 };
          this.emit('toast', { text: 'Doğuş korumanız sona erdi.', kind: 'warn' });
          this.emit('stats');
        }
        break;
      case 'alliance:proposed':
        if (e.to === me && !this.proposalsIn.includes(e.from)) {
          this.proposalsIn.push(e.from);
          this.emit('proposal', e.from);
        }
        break;
      case 'alliance:formed':
        this.allies.set(e.a === me ? e.b : e.a, e.until);
        this.proposalsIn = this.proposalsIn.filter((o) => o !== e.a && o !== e.b);
        if (e.a === me || e.b === me) {
          this.emit('toast', { text: `${this.ownerName(e.a === me ? e.b : e.a)} ile ittifak kuruldu.`, kind: 'good' });
        }
        break;
      case 'alliance:expired':
        this.allies.delete(e.a === me ? e.b : e.a);
        if (e.a === me || e.b === me) {
          this.emit('toast', { text: `${this.ownerName(e.a === me ? e.b : e.a)} ile ittifak sona erdi.`, kind: 'info' });
        }
        break;
      case 'alliance:rejected':
        if (e.from === me) this.emit('toast', { text: `${this.ownerName(e.to)} teklifi reddetti.`, kind: 'info' });
        break;
      case 'betrayal':
        this.traitors.set(e.traitor, e.until);
        this.allies.delete(e.traitor === me ? e.victim : e.traitor);
        this.emit('toast', {
          text: `${e.label || '[HAİN]'} ${this.ownerName(e.traitor)} ittifakı bozdu.`,
          kind: 'warn',
        });
        break;
      case 'eliminated':
        // Revizyon 64: AI kabilesi benim eliminasyonumla yok edildi (ödül yazısı + mühür bandı; sunucu tutar gönderirse "+tutar")
        if (e.owner !== me && me !== 0 && e.by === me && isTribeOwner(e.owner)) {
          this.emit('tribeDestroyed', { owner: e.owner, amount: Number.isFinite(e.amount) ? e.amount : 0, tile: e.tile ?? -1 });
        }
        this.proposalsIn = this.proposalsIn.filter((o) => o !== e.owner);
        this.emit('toast', {
          text: e.owner === me ? 'Elendi.' : `${this.ownerName(e.owner)} elendi.`,
          kind: e.owner === me ? 'warn' : 'info',
        });
        if (e.owner === me && me !== 0 && !this.eliminated) {
          // Elenen oyuncu İZLE / ÇIK / YENİDEN OYNA seçeneğini görür (HUD)
          this.eliminated = true;
          this.eliminatedBy = e.by || 0;
          this.proposalsIn = [];
          this.emit('youEliminated', { by: this.eliminatedBy });
        }
        break;
      case 'naval:launch':
        this.emit('naval', e);
        break;
      case 'warship:intercept':
        // Revizyon 45: savaş gemisi menzilindeki çıkarma gemisine yöneldi (animasyon; sonuç 'naval:intercepted' ile gelir)
        this.emit('warshipIntercept', e);
        break;
      case 'naval:intercepted':
        if (e.attacker === me) this.emit('toast', { text: `Çıkarma gemisi ${this.ownerName(e.owner)} savaş gemisince durduruldu: ${e.lost} asker kaybedildi.`, kind: 'warn' });
        else if (e.owner === me) this.emit('toast', { text: `Savaş gemisi bir çıkarmayı durdurdu: ${e.lost} düşman askeri etkisiz.`, kind: 'good' });
        this.emit('navalIntercepted', e);
        break;
      case 'trade:launch':
        this.emit('trade', e); // gemi animasyonu (ara noktalı)
        break;
      case 'trade:toll':
        // Gümrük: savaş gemisi sahibi kazanır, gemi sahibi bilgilendirilir
        if (e.warOwner === me) this.emit('toast', { text: `Gümrük: +${formatGold(e.amount)} altın`, kind: 'good' });
        else if (e.owner === me) this.emit('toast', { text: `Ticaret gemin ${this.ownerName(e.warOwner)} gümrüğüne takıldı: -${formatGold(e.amount)} altın`, kind: 'warn' });
        this.emit('tradeToll', e);
        break;
      case 'trade:arrive':
        if ((e.owner === me && e.srcAmount > 0) || (e.to === me && e.dstAmount > 0)) {
          const gain = (e.owner === me ? e.srcAmount : 0) + (e.to === me ? e.dstAmount : 0);
          const now = performance.now();
          if (now - this._tradeToastAt > 8000) {
            this._tradeToastAt = now;
            this.emit('toast', { text: `Ticaret: +${formatGold(gain)} altın`, kind: 'good' });
          }
          this.emit('tradeGain', { amount: gain, tile: e.tile });
        }
        break;
      case 'convoy:launch':
        this.emit('convoy', e); // kamyon animasyonu (yol boyunca)
        break;
      case 'convoy:arrive':
        if ((e.owner === me && e.srcAmount > 0) || (e.to === me && e.dstAmount > 0)) {
          const gain = (e.owner === me ? e.srcAmount : 0) + (e.to === me && e.to !== e.owner ? e.dstAmount : 0);
          const now = performance.now();
          if (now - this._convoyToastAt > 12000) {
            this._convoyToastAt = now;
            this.emit('toast', { text: `Konvoy: +${formatGold(gain)} altın`, kind: 'good' });
          }
          this.emit('convoyGain', { amount: gain, tile: e.tile });
        }
        break;
      case 'convoy:raid':
        if (e.owner === me) this.emit('toast', { text: `Konvoyun yağmalandı: -${formatGold(e.cargo)} altın`, kind: 'warn' });
        else if (e.raider === me) this.emit('toast', { text: `Düşman konvoyu yağmalandı: +${formatGold(e.amount)} altın`, kind: 'good' });
        this.emit('convoyRaid', e);
        break;
      case 'warship:commission':
        if (e.owner === me) this.emit('toast', { text: 'Savaş gemisi konuşlandı: yakınından geçen yabancı ticaret gemileri limana yönlendirilir.', kind: 'good' });
        break;
      case 'building:captured': {
        // Revizyon 44: fetihle bina YIKILMAZ, fetheden oyuncuya geçer
        const nm = BUILDINGS[e.building] ? BUILDINGS[e.building].name : 'Bina';
        if (e.attacker === me) this.emit('toast', { text: `${nm} ele geçirildi.`, kind: 'good' });
        else if (e.owner === me) this.emit('toast', { text: `${nm} düşmana geçti.`, kind: 'warn' });
        this.emit('buildingCaptured', e);
        break;
      }
      case 'warship:captured':
        if (e.owner === me) this.emit('toast', { text: 'Savaş gemisi limanla birlikte ele geçirildi.', kind: 'good' });
        else if (e.from === me) this.emit('toast', { text: 'Savaş gemisi limanla birlikte düşmana geçti.', kind: 'warn' });
        break;
      case 'warship:sunk':
        if (e.owner === me) this.emit('toast', { text: e.why === 'port_lost' ? 'Liman kaybedildi: savaş gemisi battı.' : 'Savaş gemisi battı.', kind: 'warn' });
        break;
      case 'bomb:launch':
        if (e.attacker === me) {
          const spec = COMBAT_CONFIG.bombs.types[e.bomb];
          this.bombState.lastLaunchAt = performance.now();
          this.bombState.cooldownMs = spec ? spec.cooldownMs : 0;
          this.bombState.flight.set(e.id, e.arriveAt);
        }
        break;
      case 'gold:gain':
        // Revizyon 30: cebime GERÇEKTE giren fetih altını (sunucu, x1,5 / x0,5 oran çarpanı dahil)
        if (e.owner === me && Number.isFinite(e.amount) && e.amount > 0) this.emit('goldGain', { amount: e.amount });
        break;
      case 'bomb:warning':
        // Revizyon 29: hedeflenen oyuncuya özel uyarı (siren + "FÜZE GELİYOR!" işareti HUD / sahnede)
        if (e.target === me) {
          this.emit('toast', { text: `${ALERTS.missile}: hedef alındı.`, kind: 'warn' });
        }
        break;
      case 'bomb:explode':
        if (e.attacker === me) this.bombState.flight.delete(e.id);
        if (Array.isArray(e.victims) && e.victims.includes(me)) {
          this.emit('toast', { text: 'Topraklar bombalandı.', kind: 'warn' });
        }
        break;
      case 'bomb:intercepted':
        if (e.attacker === me) this.bombState.flight.delete(e.id);
        if (e.attacker === me) this.emit('toast', { text: 'Füze SAM tarafından engellendi.', kind: 'warn' });
        else if (e.target === me) this.emit('toast', { text: 'SAM füzeyi engelledi.', kind: 'good' });
        break;
      default:
        break;
    }
    this.emit('combat', e);
  }

  _onSuddenDeath(p) {
    this.suddenDeath = true;
    this.emit('suddenDeath', p);
    const sd = GAME_RULES.suddenDeath;
    const fmt = (v) => String(v).replace('.', ',');
    this.emit('toast', {
      text: `ANİ ÖLÜM: asker üretimi ${fmt(sd.soldierMultiplier)}x, altın ${fmt(sd.goldMultiplier)}x (kalıcı).`,
      kind: 'warn',
    });
  }

  _onMatchEnd(p) {
    const winnerId = p ? p.winnerId : null;
    this.ended = {
      winnerId,
      reason: p ? p.reason : null,
      youWon: winnerId !== null && winnerId === this.youOwner,
      // { xp, rankIndex, won, mode, ranked:{placement,delta,lp,lpBefore,left}|null } (sunucu hesabı)
      reward: p && p.reward ? { ...p.reward, prevRankIndex: this.getRank().rankIndex } : null,
      // Maç Raporu (server/matchReport.js -> reportFor): { rows, me, mvp, total, mode, durationMs } ya da null
      report: p && p.report && typeof p.report === 'object' ? p.report : null,
    };
    this._setPhase('ended');
    this.emit('matchEnd', this.ended);
  }

  _onActionResult(p) {
    if (!p) return;
    if (p.action === 'emote') return this._onEmoteResult(p);
    if (p.ok) {
      this._applyActionBalance(p); // Jeton: account:state, altın: world:stats / bu cevap
      if (p.action === 'build') {
        const sec = Math.round((p.durationMs || 0) / 1000);
        const stacked = p.stacked && p.count >= 2 ? `Yığına eklendi: x${p.count}. ` : '';
        if (sec > 0) this.emit('toast', { text: `${stacked}İnşa başladı: ${sec} sn`, kind: 'good' });
        else if (stacked) this.emit('toast', { text: stacked.trim(), kind: 'good' });
      } else if (p.action === 'warship') {
        this.emit('toast', { text: `Savaş gemisi hazır. -${formatGold(p.cost || TRADE_CONFIG.warship.goldCost)} altın`, kind: 'good' });
      } else if (p.action === 'cancelBuild' && BUILDINGS[p.building]) {
        this.emit('toast', { text: `${BUILDINGS[p.building].name} inşası iptal edildi. İade: ${formatNumber(p.refund || 0)} altın`, kind: 'good' });
      } else if (p.action === 'demolish' && BUILDINGS[p.building]) {
        const left = p.remaining > 0 ? `Kalan: x${p.remaining}` : 'Yerleşim kalktı';
        this.emit('toast', { text: `${BUILDINGS[p.building].name} yıkıldı. ${left}`, kind: 'good' });
      }
      return;
    }
    // Hızlı arka arkaya dokunuşta bekleme süresi reddi sessizdir (uyarı yazısı yok)
    if (p.action === 'attack' && p.reason === 'cooldown') return;
    this.emit('toast', {
      text: REASON_TEXT[p.reason] || TR.reasons[p.reason] || 'İşlem reddedildi.',
      kind: 'warn',
    });
  }

  // -------------------------------------------------------------------
  // SORGULAR (HUD / sahne için)
  // -------------------------------------------------------------------
  ownerName(owner) {
    if (owner === OWNER.NONE) return 'Sahipsiz';
    const o = this.owners[owner];
    return o ? o.name : `Oyuncu ${owner}`;
  }

  ownerInfo(owner) { return this.owners[owner] || null; }

  /** Sahibin kuşandığı bayrak ID'si (yoksa null). */
  ownerFlag(owner) {
    const o = this.owners[owner];
    return o && o.flag ? o.flag : null;
  }

  /** Sahip Mareşal mı? (Ranked LP'si Mareşal ligine ulaşmış -> alevli isim çerçevesi) */
  ownerIsMarshal(owner) {
    const o = this.owners[owner];
    return !!(o && typeof o.lp === 'number' && getRankedInfo(o.lp).isMarshal);
  }

  /** Sahibin kuşandığı kozmetik (slot: 'emblem'|'frame'|'border'|'trail') -> katalog öğesi | null. */
  ownerCosmetic(owner, slot) {
    const o = this.owners[owner];
    return o && o.cos ? getCosmetic(o.cos[slot]) : null;
  }

  /**
   * Haritada / kartta gösterilecek rütbe: Ranked'e girmiş insan oyuncu = lig (Er III ...),
   * aksi hâlde hesap seviyesi rütbesi (Er, Onbaşı ...). Kabile = null.
   * @returns {{icon:string,label:string,color:number,ranked:boolean}|null}
   */
  ownerRank(owner) {
    const o = this.owners[owner];
    if (!o || o.isTribe) return null;
    // Revizyon 85 (9-B): botların rütbesi YOKTUR; sahte rütbe yerine sakin gri "BOT" etiketi (harita plakası + seçim kartı)
    if (o.isAI) return { icon: 'rank_0', label: 'BOT', color: 0x9ca3af, ranked: false };
    if (typeof o.lp === 'number' && o.lp > 0) {
      const r = getRankedInfo(o.lp);
      return { icon: r.icon, label: r.label, color: r.color, ranked: true };
    }
    const idx = Math.max(0, Math.min(MILITARY_RANKS.length - 1, o.rankIndex || 0));
    return { icon: `rank_${idx}`, label: MILITARY_RANKS[idx], color: 0x9ca3af, ranked: false };
  }

  ownerTroops(owner) { return this.troops[owner]; }

  // -------------------------------------------------------------------
  // SALDIRI YÜZDESİ KURALI
  //   Boş toprak: alttaki seçili yüzde. Rakip / kabile (kara saldırısı ve deniz çıkarması):
  //   hep evdeki askerin %75'i; kalan %25 savunma yapar ve üretimi sürdürür.
  //   Otomatik saldırı YOK: her saldırı oyuncunun kendi dokunuşudur.
  // -------------------------------------------------------------------
  /** Saldırı yüzdesi kuralı: sahipsiz toprak = seçili yüzde, başka her hedef (rakip, kabile) = %75. */
  attackPercentFor(targetOwner, selected) {
    return targetOwner === OWNER.NONE ? selected : COMBAT_CONFIG.fullAttackPercent;
  }

  isMine(owner) { return owner !== OWNER.NONE && owner === this.youOwner; }

  isAllied(owner) {
    const until = this.allies.get(owner);
    return until !== undefined && until > this.gameNow();
  }

  isTraitor(owner) {
    const until = this.traitors.get(owner);
    return until !== undefined && until > this.gameNow();
  }

  isAlive(owner) { return this.map.tileCount[owner] > 0; }

  hasPort() {
    if (this.youOwner === 0) return false;
    for (const r of this.map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (this.map.isBuilt(r)) return true; // iskele liman sayılmaz
    return false;
  }

  /** İlk 'count' oyuncu (insan + AI komutan) toprak sayısına göre. */
  getLeaderboard(count = 5) {
    const list = [];
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
      const tiles = this.map.tileCount[o];
      if (tiles > 0) list.push({ owner: o, tiles, percent: this.map.getConquestPercent(o) });
    }
    list.sort((a, b) => b.tiles - a.tiles);
    return list.slice(0, count);
  }

  /** Benimle sınır komşusu olan sahipler (0 = sahipsiz). 800 ms önbellekli. */
  getBorderOwners() {
    const now = performance.now();
    if (now - this._borderCache.at < 800) return this._borderCache.set;

    const set = new Set();
    const me = this.youOwner;
    if (me !== 0) {
      const map = this.map;
      const nb = new Int32Array(4);
      for (let i = 0; i < MAP_SIZE; i++) {
        if (map.owner[i] !== me) continue;
        const n = map.getNeighbors(i, nb);
        for (let k = 0; k < n; k++) {
          const j = nb[k];
          if (map.terrain[j] === 0) continue;
          const o = map.owner[j];
          if (o !== me) set.add(o);
        }
      }
    }
    this._borderCache = { at: now, set };
    return set;
  }

  /**
   * En çok karolu n komutan (yaşayanlar), azalan sırada. Yarım saniyelik önbellek.
   * @returns {{owner:number,name:string,tiles:number,pct:number,color:number,isMe:boolean,rank:number}[]}
   */
  getTopOwners(n = 5) {
    const now = performance.now();
    const c = this._topCache;
    if (c.n === n && now - c.at < 500) return c.list;
    const arr = [];
    for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
      const t = this.map.tileCount[o];
      if (t > 0) arr.push({ owner: o, tiles: t });
    }
    arr.sort((a, b) => b.tiles - a.tiles || a.owner - b.owner);
    const me = this.youOwner;
    const total = this.map.landTileCount || this._landTotal();
    const rows = arr.map((r, i) => ({
      owner: r.owner,
      name: this.ownerName(r.owner),
      tiles: r.tiles,
      pct: total > 0 ? (r.tiles / total) * 100 : 0,
      color: (this.ownerRGB[r.owner * 3] << 16) | (this.ownerRGB[r.owner * 3 + 1] << 8) | this.ownerRGB[r.owner * 3 + 2],
      isMe: r.owner === me,
      rank: i + 1,
    }));
    const top = rows.slice(0, n);
    // Ben ilk n'in dışındaysam (yaşıyorsam) son satır olarak eklenir
    const mine = rows.find((r) => r.isMe);
    if (mine && mine.rank > n) top.push(mine);
    this._topCache = { at: now, n, list: top };
    return top;
  }

  /** Haritadaki toplam kara karosu (yüzde hesabı için; hesaplanır ve saklanır). */
  _landTotal() {
    if (this._land) return this._land;
    let n = 0;
    for (let i = 0; i < MAP_SIZE; i++) if (this.map.terrain[i] !== 0) n++;
    this._land = n;
    return n;
  }

  /** Bir sahibin toprağının ağırlık merkezine en yakın KENDİ karosu (kamera hedefi). */
  ownerFocusTile(owner) {
    if (!owner || this.map.tileCount[owner] === 0) return null;
    const map = this.map;
    let sx = 0;
    let sy = 0;
    let c = 0;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== owner) continue;
      sx += i % MAP_WIDTH;
      sy += (i / MAP_WIDTH) | 0;
      c++;
    }
    if (!c) return null;
    const cx = sx / c;
    const cy = sy / c;
    let best = Infinity;
    let bx = cx;
    let by = cy;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== owner) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < best) { best = d; bx = x; by = y; }
    }
    return { x: bx + 0.5, y: by + 0.5, tiles: c };
  }

  /**
   * Maçın kalan süresi (ms): mod süre sınırı - sunucu oyun zamanı. Maçta değilse null.
   * (Ani Ölüm süreyi değiştirmez; sunucu aynı sınırı oyun zamanıyla uygular.)
   */
  matchRemainingMs() {
    if (this.phase !== 'playing') return null;
    const limit = getModeRules(this.mode).matchMaxMinutes * 60000;
    return Math.max(0, limit - this.gameNow());
  }

  /**
   * Son dakika geri sayımı: her kare çağrılır. 'lastMinute' ({sec}) 60 sn kala bir kez,
   * 'countdown' ({sec}) son 10 saniyede her saniye yayınlanır.
   */
  tickClock() {
    const rem = this.matchRemainingMs();
    if (rem === null) { this._clockSec = null; return; }
    const sec = Math.ceil(rem / 1000);
    if (sec === this._clockSec) return;
    const prev = this._clockSec;
    this._clockSec = sec;
    if (prev === null && sec > 60) return; // maçın başında: sessiz kal
    if (sec <= 60 && (prev === null || prev > 60)) this.emit('lastMinute', { sec });
    if (sec <= 10 && sec > 0) this.emit('countdown', { sec });
  }

  /** Kendi toprağımın ağırlık merkezi (kamera odağı). Yoksa null. */
  getOwnCentroid() {
    const me = this.youOwner;
    if (me === 0 || this.map.tileCount[me] === 0) return null;
    let sx = 0;
    let sy = 0;
    let c = 0;
    const map = this.map;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== me) continue;
      sx += i % MAP_WIDTH;
      sy += (i / MAP_WIDTH) | 0;
      c++;
    }
    return c ? { x: sx / c + 0.5, y: sy / c + 0.5, tiles: c } : null;
  }

  // -------------------------------------------------------------------
  // EYLEM İSTEKLERİ (sunucuya gider; sonuç sunucudan gelir)
  // -------------------------------------------------------------------
  _canAct() {
    if (this.phase !== 'playing' || this.youOwner === 0) return false;
    if (this.network.status !== NET_STATUS.CONNECTED) {
      this.emit('toast', { text: 'Bağlantı yok; eylem gönderilemedi.', kind: 'warn' });
      return false;
    }
    return true;
  }

  /** tile: cephenin ilerleyeceği hedef karo (isteğe bağlı). */
  requestAttack(targetOwner, percent, tile = -1) {
    if (!this._canAct()) return false;
    if (targetOwner === this.youOwner) return false;
    percent = this.attackPercentFor(targetOwner, percent); // rakip / kabile: her zaman evdeki askerin %75'i
    if (tile >= 0 && this.isRuin(tile)) {
      this.emit('toast', { text: REASON_TEXT.ruins, kind: 'warn' });
      return false;
    }
    // Revizyon 41: hedefle kara sınırım yoksa saldırı "sınır yok" diye boşa gitmesin; limanım varsa çıkarma denenir.
    if (tile >= 0 && this.needsNaval(tile) && this.hasPort()) return this.requestNaval(tile, percent);
    if (!this._bigAttackGate(targetOwner, percent)) return false;
    return this.network.sendAttack(targetOwner, percent, tile);
  }

  /**
   * Büyük saldırı onayı (Ayarlar > Oynanış, varsayılan KAPALI). Yüzde eşiği (%50 / %75) ve üzerindeki bir saldırı ilk eylemde
   * gönderilmez: uyarı çıkar, AYNI hedefe 3 sn içinde tekrar eylem yapılırsa gider. Rakip / kabile saldırıları hep %75'tir.
   * Sahipsiz toprak genişlemesi (kare paketi) büyük saldırı sayılmaz (Revizyon 41).
   */
  _bigAttackGate(targetOwner, percent) {
    if (targetOwner === OWNER.NONE) return true;
    if (!runtime.confirmBigAttack || percent < runtime.bigAttackAt) return true;
    const key = `${targetOwner}:${percent}`;
    const now = this._clockMs();
    const p = this._bigPending;
    if (p && p.key === key && now <= p.until) {
      this._bigPending = null;
      return true;
    }
    this._bigPending = { key, until: now + 3000 };
    this.emit('toast', { text: `BÜYÜK SALDIRI (%${percent}): onaylamak için aynı yere tekrar dokun.`, kind: 'warn' });
    return false;
  }

  /**
   * Boş arazi genişlemesi (Revizyon 41): düğme KARE paketi seçer (asker sayısından bağımsız). Plan = bu paketi şu anki
   * askerle (evdekinin en çok %75'i) almak için {tiles, spend}. Önizleme "~N karo" ve asker bedeli bundan gelir.
   */
  expansionPlan(percent) {
    const budget = Math.floor((this.getDisplayTroops() * COMBAT_CONFIG.maxCommitPercent) / 100);
    return neutralPackagePlan(neutralPackageTiles(percent), this.map.tileCount[this.youOwner || 0] || 0, budget);
  }

  /** Paketin KARE sayısı (düğme etiketi). */
  packageTiles(percent) { return neutralPackageTiles(percent); }

  /**
   * Düğme etiketi (Revizyon 53): paketin DÜŞECEĞİ asker payı, elindeki askerin yüzdesi olarak (1..75).
   * Paket hâlâ sabit KARE sayısıdır (sunucu kuralı değişmedi); yüzde yalnızca "bu genişleme askerimin ne kadarını götürür"ü
   * oyuncunun anlayacağı dille söyler. Asker azsa büyük paketler %75'te (ev rezervi tavanı) birleşir.
   */
  expansionPercent(percent) {
    const troops = this.getDisplayTroops();
    if (!(troops > 0)) return percent;
    const spend = this.expansionPlan(percent).spend;
    return Math.max(1, Math.min(COMBAT_CONFIG.maxCommitPercent, Math.ceil((spend / troops) * 100)));
  }

  /** Revizyon 53: bu paketten gelecek tahmini fetih altını (kademeli erken genişleme ödülü; sunucu aynı kuralı uygular). */
  expansionGold(percent) {
    return Math.round(this.expansionPlan(percent).gold || 0);
  }

  expansionEstimate(percent) {
    return this.expansionPlan(percent).tiles;
  }

  /**
   * Kara yoluyla ulaşılamayan hedef: (1) ada / ayrı kıta: `tile` ile aynı kara kütlesinde benim karom yok, ya da
   * (Revizyon 41) (2) aynı kıtada ama hedef sahibiyle (rakip / sahipsiz) HİÇ kara sınırım yok -> çıkarma gerekir.
   */
  needsNaval(tile) {
    if (tile < 0 || this.map.terrain[tile] === TERRAIN.WATER) return false;
    if (!this.map.hasTileOnLandmass(this.youOwner, tile)) return true;
    const o = this.map.owner[tile];
    if (o === this.youOwner) return false;
    return !this.getBorderOwners().has(o);
  }

  /**
   * Deniz çıkarması rotası (Revizyon 53: eğitim de kullanır): `destTile` için {landing, port} ya da yoksa null.
   * İniş noktası, LİMANLARIMIN ulaşabildiği denize açılan kıyıdan seçilir (iç bölgeye dokunulunca kıyı başka denizde kalmasın).
   */
  navalRouteFor(destTile) {
    const map = this.map;
    const ports = new Set();
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (map.isBuilt(r)) ports.add(r);
    if (ports.size === 0 || destTile < 0 || destTile >= map.size || map.terrain[destTile] === TERRAIN.WATER) return null;
    const tx = map.xOf(destTile);
    const ty = map.yOf(destTile);
    let landing = -1;
    let best = -1;
    let bestD = Infinity;
    for (const p of ports) {
      let cand = -1;
      if (map.isCoastal(destTile) && !this.isMine(map.owner[destTile]) && map.sharesWaterBody(p, destTile)) cand = destTile;
      else cand = map.nearestLandingTile(destTile, this.youOwner, p);
      if (cand < 0) continue;
      const d = Math.hypot(map.xOf(cand) - tx, map.yOf(cand) - ty) * 1000 + Math.hypot(map.xOf(p) - map.xOf(cand), map.yOf(p) - map.yOf(cand));
      if (d < bestD) { bestD = d; landing = cand; best = p; }
    }
    return landing < 0 || best < 0 ? null : { landing, port: best };
  }

  /**
   * Deniz çıkarması. `destTile` herhangi bir kara karosu olabilir: iniş noktası olarak aynı
   * kara kütlesindeki en yakın KIYI karosu seçilir; çıkış limanı olarak da o kıyıyla AYNI denize
   * açılan, hedefe en yakın limanım seçilir (başka bir denizdeki liman hiç denenmez).
   * Rakip / kabileye çıkarma evdeki askerin %75'idir; boş adaya seçili yüzde.
   */
  requestNaval(destTile, percent) {
    if (!this._canAct()) return false;
    const map = this.map;
    const ports = new Set();
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (map.isBuilt(r)) ports.add(r);
    if (ports.size === 0) {
      this.emit('toast', { text: 'Ada için önce kıyıya bir Liman inşa edin (inşa bitmeli).', kind: 'warn' });
      return false;
    }
    if (destTile < 0 || destTile >= map.size || map.terrain[destTile] === TERRAIN.WATER) return false;
    if (this.isRuin(destTile)) {
      this.emit('toast', { text: REASON_TEXT.ruins, kind: 'warn' });
      return false;
    }

    // İniş noktası (Revizyon 41, 53): navalRouteFor — LİMANLARIMIN ulaşabildiği denize açılan kıyı.
    const route = this.navalRouteFor(destTile);
    const landing = route ? route.landing : -1;
    const best = route ? route.port : -1;
    if (landing < 0 || best < 0) {
      // Hiçbir limanım bu kara kütlesinin kıyısına açılmıyor: kıyı hiç yoksa "kıyı değil", varsa "deniz yolu yok"
      const any = map.isCoastal(destTile) ? destTile : map.nearestLandingTile(destTile, this.youOwner);
      this.emit('toast', { text: any < 0 ? REASON_TEXT.dest_not_coastal : REASON_TEXT.no_sea_route, kind: 'warn' });
      return false;
    }
    const pct = this.attackPercentFor(map.owner[landing], percent);
    if (!this._bigAttackGate(map.owner[landing], pct)) return false;
    return this.network.sendNaval(best, landing, pct);
  }

  requestBuild(tile, buildingId) {
    if (!this._canAct()) return false;
    const check = this.canBuildAt(tile, buildingId);
    if (!check.ok) {
      this.emit('toast', { text: REASON_TEXT[check.reason] || 'Buraya inşa edilemez.', kind: 'warn' });
      return false;
    }
    if (this.stats.gold < this.buildingCostNow(buildingId)) {
      this.emit('toast', { text: REASON_TEXT.not_enough_gold, kind: 'warn' });
      return false;
    }
    return this.network.sendBuild(tile, buildingId);
  }

  /**
   * Karodaki (herhangi bir bina karosu) yığının kart bilgisi; bina yoksa null.
   * { root, id, name, count, mine, yield, label }  (yield: "+15K Altın/dk" ya da "+75K Asker Kapasitesi")
   */
  buildingCardInfo(tile) {
    const map = this.map;
    if (!(tile >= 0 && tile < map.size) || map.building[tile] === 0) return null;
    const root = map.root[tile] - 1;
    const id = BUILDING_ID_BY_CODE[map.building[root]];
    const count = Math.max(1, map.stack[root]);
    const pending = Math.min(count, map.pending[root]);
    const built = count - pending;
    const mine = this.youOwner !== 0 && map.owner[root] === this.youOwner;
    const cons = this.constructionsAt(root);
    const left = cons.length ? Math.max(0, Math.ceil((cons[0].endAt - this.gameNow()) / 1000)) : 0;
    return {
      root, id, name: BUILDINGS[id].name, count, mine, pending, built,
      constructing: built === 0 && pending > 0,   // yalnızca iskele: etkisi yok
      leftSec: left,
      yield: built === 0 && pending > 0 ? `İnşa ediliyor: ${left} sn` : stackYieldText(id, built),
      label: count > 1 ? `${BUILDINGS[id].name} x${count}` : BUILDINGS[id].name,
    };
  }

  /** Bu limanın (kök karo) savaş gemisi (yoksa null). */
  warshipAtPort(root) {
    return this.warships.find((w) => w.root === root) || null;
  }

  myWarshipCount() {
    return this.warships.reduce((n, w) => n + (w.owner === this.youOwner ? 1 : 0), 0);
  }

  /** Liman kartındaki "SAVAŞ GEMİSİ" düğmesinin durumu: { ok, reason?, cost }. Yalnızca gösterim; doğrulama sunucudadır. */
  warshipState(tile) {
    const cost = TRADE_CONFIG.warship.goldCost;
    const info = this.buildingCardInfo(tile);
    if (!info || !info.mine || info.id !== 'PORT') return { ok: false, reason: 'no_port', cost };
    if (info.built <= 0) return { ok: false, reason: 'no_port', cost };
    if (this.warshipAtPort(info.root)) return { ok: false, reason: 'warship_exists', cost, has: true };
    if (this.stats.gold < cost) return { ok: false, reason: 'not_enough_gold', cost };
    return { ok: true, cost };
  }

  /**
   * İNŞA menüsünden savaş gemisi (Revizyon 41): `tile` limanıma yakın bir deniz karosu mu? {ok, root, reason}
   * Gösterim; doğrulama sunucudadır (aynı işlev).
   */
  warshipPlaceCheck(tile) {
    const map = this.map;
    const ports = [];
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (map.isBuilt(r)) ports.push(r);
    if (ports.length === 0) return { ok: false, reason: 'no_port' };
    const taken = new Set(this.warships.filter((w) => w.owner === this.youOwner).map((w) => w.root));
    return warshipStationCheck(map, tile, ports, taken);
  }

  /** Savaş gemisi kartı kullanılabilir mi? (bitmiş liman var, hak var) {ok, reason?, cost} */
  warshipBuildState() {
    const cost = TRADE_CONFIG.warship.goldCost;
    const map = this.map;
    let hasPort = false;
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (map.isBuilt(r)) { hasPort = true; break; }
    if (!hasPort) return { ok: false, reason: 'no_port', cost };
    const taken = new Set(this.warships.filter((w) => w.owner === this.youOwner).map((w) => w.root));
    let free = false;
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) if (map.isBuilt(r) && !taken.has(r)) { free = true; break; }
    if (!free) return { ok: false, reason: 'warship_exists', cost };
    return { ok: true, cost };
  }

  /** Savaş gemisi yer seçimi başlangıcı: boş bir bitmiş limanın yanındaki en yakın deniz karosu (yoksa -1). */
  warshipSuggestTile() {
    const map = this.map;
    const taken = new Set(this.warships.filter((w) => w.owner === this.youOwner).map((w) => w.root));
    const R = TRADE_CONFIG.warship.stationRadius;
    for (const r of map.getOwnedBuildingTiles(this.youOwner, 'PORT')) {
      if (!map.isBuilt(r) || taken.has(r)) continue;
      const cx = Math.round(map.buildingCenterX(r));
      const cy = Math.round(map.buildingCenterY(r));
      let best = -1;
      let bestD = Infinity;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (!map.inBounds(x, y)) continue;
          const i = map.idx(x, y);
          if (map.terrain[i] !== TERRAIN.WATER) continue;
          const d = Math.hypot(dx, dy);
          if (d < bestD && this.warshipPlaceCheck(i).ok) { bestD = d; best = i; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** Yer seçimi onaylandı: istasyon karosuyla savaş gemisi iste. Gönderildiyse true. */
  requestWarshipAt(tile) {
    if (!this._canAct()) return false;
    const chk = this.warshipPlaceCheck(tile);
    if (!chk.ok) {
      this.emit('toast', { text: REASON_TEXT[chk.reason] || 'Savaş gemisi buraya konamaz.', kind: 'warn' });
      return false;
    }
    if (this.stats.gold < TRADE_CONFIG.warship.goldCost) {
      this.emit('toast', { text: REASON_TEXT.not_enough_gold, kind: 'warn' });
      return false;
    }
    return this.network.sendWarship(chk.root, tile);
  }

  /** "SAVAŞ GEMİSİ": limana gümrük gemisi konuşlandır (60K altın). Gönderildiyse true. */
  requestWarship(tile) {
    if (!this._canAct()) return false;
    const st = this.warshipState(tile);
    if (!st.ok) {
      this.emit('toast', { text: REASON_TEXT[st.reason] || 'Savaş gemisi konuşlandırılamaz.', kind: 'warn' });
      return false;
    }
    return this.network.sendWarship(this.map.rootOf(tile));
  }

  /** "YIK": kendi yığınından BİR bina kaldırma isteği (sunucu doğrular). Gönderildiyse true. */
  requestDemolish(tile) {
    if (!this._canAct()) return false;
    const info = this.buildingCardInfo(tile);
    if (!info || !info.mine) {
      this.emit('toast', { text: REASON_TEXT[info ? 'not_your_building' : 'no_building'], kind: 'warn' });
      return false;
    }
    return this.network.sendDemolish(info.root);
  }

  /**
   * Bu binanın benim için SIRADAKİ fiyatı (bina fiyat merdiveni): elimdeki aynı türden bina
   * sayısına göre. Gösterim içindir; tahsilat ve doğrulama sunucudadır.
   */
  buildingCostNow(buildingId) {
    const owned = this.youOwner ? this.map.countBuildings(this.youOwner, buildingId) : 0;
    return buildingCost(buildingId, owned);
  }

  /** op: 'propose' | 'accept' | 'reject' | 'break' */
  requestAlliance(op, other) {
    if (!this._canAct()) return false;
    if (!isPlayerOwner(other) || isTribeOwner(other)) return false;
    if (op === 'accept' || op === 'reject') {
      this.proposalsIn = this.proposalsIn.filter((o) => o !== other);
    }
    return this.network.sendAlliance(op, other);
  }

  /** bomb: 'NAPALM'|...; payWith: 'gold'|'tokens' */
  requestBomb(tile, bomb, payWith = 'gold') {
    if (!this._canAct()) return false;
    const block = this.bombBlockReason();
    if (block === 'cooldown') {
      this.emit('toast', { text: `Bomba ${Math.ceil(this.bombCooldownLeftMs() / 1000)} sn sonra hazır.`, kind: 'warn' });
      return false;
    }
    if (block === 'max_in_flight') {
      this.emit('toast', { text: `Aynı anda en fazla ${COMBAT_CONFIG.bombs.maxInFlight} füze havada olabilir.`, kind: 'warn' });
      return false;
    }
    return this.network.sendBomb(bomb, tile, payWith);
  }

  requestRetreatAll() {
    if (!this._canAct() || this.attacks.size === 0) return false;
    for (const id of this.attacks.keys()) this.network.sendRetreat(id);
    return true;
  }
}
