// =====================================================================
// VANTAGE: World PvP - server/server.js
// Socket.io sunucusu: lobi, 20 sn sayaç, AI doldurma, oda mantığı ve
// SUNUCU YETKİLİ OYUN DÖNGÜSÜ.
//
// PARÇA 1 (bu dosya): oyun döngüsü + başlangıç haritası + Delta Sync
//   - Maç başlayınca Map/Troops/Combat/AI sistemleri kurulur,
//     oyunculara başlangıç haritası (world:snapshot) gönderilir.
//   - 100 ms'lik döngü: Troops -> Combat -> AI çalışır.
//   - Sahibi değişen karolar (Delta Sync) world:delta ile yayınlanır.
//   - Savaş / diplomasi olayları combat:events, asker sayıları (1 sn'de bir)
//     world:stats ile gider.
//
// PARÇA 2: action:* işleyicileri (saldırı, çıkarma, inşa, ittifak, geri çekilme,
//   bomba) SUNUCUDA doğrulanır; savaş olayları oyuncu bazında filtrelenir
//   (server/eventFilter.js); bina değişiklikleri world:delta ile gider.
//
// PARÇA 3:
//   - Sunucu cüzdanı (server/database.js): Jeton / XP / bayrak / reklam / IAP
//     kayıtları sunucuda; istemci beyanına güvenilmez.
//   - Ekonomi (server/economy.js): pasif + bina + fetih geliri sunucuda üretilir.
//   - Yeniden bağlanma: kopan oyuncu 30 sn beklenir (session:resume), dönmezse
//     Aktif AI Komutan devralır; geç dönen oyuncu da kontrolü geri alabilir.
//   - Karo deltası ilgi alanına (chunk) göre yönlendirilir (server/interest.js).
// =====================================================================
import express from 'express';
import http from 'http';
import cors from 'cors';
import { mountClient } from './clientHost.js';
import path from 'path';
import { randomUUID } from 'crypto';
import { Server } from 'socket.io';

import {
  GAME_RULES,
  LOBBY,
  PLAYER_COLORS,
  PASSIVE_TRIBES,
  NET_EVENTS,
  SERVER_CONFIG,
  BUILDINGS,
  BOMBS,
  PROGRESSION,
  RANKED,
  getRankFromXP,
  getLevelFromXP,
  rankedAccess,
  rankedLpDelta,
  rankedLeavePenalty,
  getModeRules,
  dayKey,
  TUTORIAL,
  PARTY_RULES,
} from '../js/config.js';
import {
  GameMap,
  OWNER,
  ownerIdForSlot,
  mulberry32,
  BUILDING_CODE,
  OWNER_ARRAY_SIZE,
  MAP_WIDTH,
} from '../js/systems/Map.js';
import { TroopSystem, OWNER_KIND } from '../js/systems/Troops.js';
import { Combat, isValidAttackPercent, COMBAT_CONFIG } from '../js/systems/Combat.js';
import { AIManager, NEWCOMER_AI } from '../js/systems/AI.js';
import { OwnerBounds, filterEvents } from './eventFilter.js';
import { EmoteHub } from './emotes.js';
import { assignSpawnColors } from './colors.js';
import { tileBaseRgb, DEFAULT_TERRAIN_TABLE } from '../js/ui/MapStyle.js';
import { pickSpawns, getSpawnSites } from '../js/systems/spawnLayout.js';
import { EMOTE_COOLDOWN_MS } from '../js/data/emotes.js';
import { pickBotNames } from '../js/data/botNames.js';
import { Economy } from './economy.js';
import { TradeSystem } from '../js/systems/Trade.js';
import { ConvoySystem } from '../js/systems/Convoy.js';
import { DeltaRouter } from './interest.js';
import { AccountStore } from './database.js';
import { MatchLedger, applyMatch as applyMatchProgress } from './progress.js';
import { awardMatchSeasonXp } from './season.js';
import { ReportLedger, buildMatchReport, reportFor, mvpCategoriesOf } from './matchReport.js';
import { applyCareer, recordName, nameOf } from './career.js';
import { Leaderboard, publicId } from './leaderboard.js';
import { PartyStore, partyXp, applyPartyLp } from './party.js';
import {
  ClanStore, ReportStore, purgeAccountTraces, blockAction, blockedView, ensureSocial, friendsView, friendAction, inviteView, redeemInvite, checkInviteReward, findAccount, relationOf, isBlockedBetween,
} from './social.js';
import { TutorialTracker, stepForAttack } from './tutorial.js';
import { compactEquipped } from '../js/data/cosmetics.js';
import { GUARD, RateLimiter, IpAccountGuard, getClientIp } from './guard.js';
import { resolveEnvFlags, describeEnv } from './envGuard.js';
import { LiveFlags } from './liveFlags.js';
import { SsvKeyCache, createSsvHandler } from './ssv.js';
import { SNAPSHOT, SnapshotStore, captureRoom, applyGame, isRestorable } from './roomSnapshot.js';

// ---------------------------------------------------------------------
// SÜREÇ DÜZEYİ KORUMA (Revizyon 31)
// Bir zamanlayıcıda / vaatte yakalanmamış hata tüm odaları düşürmesin: hata günlüğe yazılır ve sunucu devam eder.
// Kısa sürede (windowMs) maxHits'ten fazla hata birikirse süreç sağlıksız sayılır: yedekler diske yazılır ve süreç
// kapanır (Render / nodemon gibi bir yönetici sunucuyu temiz olarak yeniden açar).
// ---------------------------------------------------------------------
const crashGuard = {
  windowMs: 10_000,
  maxHits: 10,
  hits: [],
  total: 0,
  shuttingDown: false,
  exit: (code) => process.exit(code), // testler değiştirebilir
  handle(kind, err) {
    const now = Date.now();
    this.total++;
    this.hits = this.hits.filter((t) => now - t < this.windowMs);
    this.hits.push(now);
    console.error(`[KRİTİK] ${kind}:`, err && err.stack ? err.stack : err);
    if (this.hits.length > this.maxHits && !this.shuttingDown) {
      this.shuttingDown = true;
      console.error(
        `[KRİTİK] ${this.windowMs / 1000} sn içinde ${this.hits.length} yakalanmamış hata: süreç sağlıksız, güvenli kapanış yapılıyor.`
      );
      try {
        persistAll();
      } catch (e) {
        console.error('[KRİTİK] kapanışta kayıt hatası:', e);
      }
      this.exit(1);
    }
  },
};
process.on('uncaughtException', (err) => crashGuard.handle('uncaughtException', err));
process.on('unhandledRejection', (reason) => crashGuard.handle('unhandledRejection', reason));

const PORT = Number(process.env.PORT) || SERVER_CONFIG.defaultPort;

// Lobi geri sayımı: varsayılan 20 sn. Yerel test için LOBBY_COUNTDOWN_SECONDS=5 verilebilir.
const LOBBY_COUNTDOWN = Math.max(1, Number(process.env.LOBBY_COUNTDOWN_SECONDS) || LOBBY.countdownSeconds);

// ORTAM KAPISI (Revizyon 40, fail-closed; bkz. server/envGuard.js):
// Mağaza makbuz doğrulaması ve Google/Apple kimlik doğrulaması eklenene kadar test satın alma ve doğrulanmamış
// hesap bağlama (+ bağlama ödülü) YALNIZCA geliştirmede açıktır. Üretimde ALLOW_TEST_PURCHASES=1 /
// ALLOW_UNVERIFIED_AUTH_BONUS=1 verilse BİLE kapalı kalır (bayraklar yok sayılır ve açılışta uyarı yazılır).
const ENV_FLAGS = resolveEnvFlags(process.env);
for (const w of ENV_FLAGS.warnings) console.warn(w);
console.log(describeEnv(ENV_FLAGS));
// Revizyon 86: kill switch / bakım / en düşük istemci sürümü (yalnızca ortam değişkeni; bkz. server/liveFlags.js)
const LIVE = new LiveFlags(process.env);
for (const w of LIVE.warnings) console.warn(w);
console.log(LIVE.describe());
/** Kapalı özellik / bakım varsa ack'e ret döner ve true verir. */
function denyAck(ack, flag, o) {
  const b = LIVE.blocked(flag, o);
  if (!b) return false;
  if (typeof ack === 'function') ack(b.reason === 'maintenance' ? { ok: false, reason: 'maintenance', message: b.message } : { ok: false, reason: 'feature_disabled', flag });
  return true;
}
const ALLOW_AUTH_BONUS = ENV_FLAGS.allowUnverifiedAuth;
/** Hesap deposunu açar. Dosya bozuk ve yedek yoksa sessizce sıfırlamak yerine NET bir mesajla kapanır (veri kaybı olmasın). */
function openAccountStore() {
  try {
    return new AccountStore({ authBonusEnabled: ALLOW_AUTH_BONUS, linkEnabled: ALLOW_AUTH_BONUS, production: ENV_FLAGS.production });
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
    return null; // process.exit çalışmazsa (test) yine de devam etme
  }
}
const store = openAccountStore();
const clans = new ClanStore(store);
const reports = new ReportStore(store); // Şikayet kayıtları (reports.json; yalnız pid ile, edilen kişiye görünmez) // Klanlar (clans.json; server/social.js)
const leaderboard = new Leaderboard(store); // Global En İyi 100 (30 sn önbellek; server/leaderboard.js)
const ALLOW_TEST_PURCHASES = ENV_FLAGS.allowTestPurchases;

// ---------------------------------------------------------------------
// GÜVENLİK (Revizyon 22): IP başına hesap sınırı, hız sınırları, bağlantı seli koruması
//   VANTAGE_TRUST_PROXY_HOPS : önümüzdeki güvenilir proxy sayısı (üretimde varsayılan 1, aksi 0)
//   VANTAGE_ACCOUNTS_PER_IP  : IP başına 24 saatte yeni hesap (varsayılan 5, 0 = kapalı)
//   VANTAGE_FLOOD_PER_SEC    : bağlantı başına saniyede en çok olay (varsayılan 80)
//   VANTAGE_LOG_IP=1         : (yalnızca kurulum doğrulaması) her bağlantının IP / X-Forwarded-For bilgisini yazar
// ---------------------------------------------------------------------
const envNum = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
// İlk maç eğitim odası: varsayılan AÇIK. Yerel test / yük testi için VANTAGE_TUTORIAL=0 kapatır.
const TUTORIAL_ENABLED = process.env.VANTAGE_TUTORIAL !== '0';
const TRUST_PROXY_HOPS = envNum('VANTAGE_TRUST_PROXY_HOPS', process.env.NODE_ENV === 'production' ? 1 : 0);
// Revizyon B1: oda sınırı. VANTAGE_MAX_ROOMS (tam sayı >= 1; geçersiz / 0 / boş = varsayılan). Eğitim odaları ayrı sayılır.
const MAX_ROOMS = (() => {
  const n = Math.floor(envNum('VANTAGE_MAX_ROOMS', SERVER_CONFIG.maxRooms));
  return n >= 1 ? n : SERVER_CONFIG.maxRooms;
})();
const MAX_TUTORIAL_ROOMS = MAX_ROOMS * SERVER_CONFIG.tutorialRoomFactor;
const BUSY_MESSAGE = 'Sunucu yoğun. Biraz sonra tekrar denenebilir.';
const FLOOD_PER_SEC = envNum('VANTAGE_FLOOD_PER_SEC', GUARD.floodEventsPerSecond);
const DATA_DIR = path.dirname(store.filePath);
const ipGuard = new IpAccountGuard({
  limit: envNum('VANTAGE_ACCOUNTS_PER_IP', GUARD.accountsPerIpPerDay),
  filePath: store.persist ? path.join(DATA_DIR, 'ipguard.json') : null,
  salt: process.env.VANTAGE_IP_SALT || undefined,
});
const limiter = new RateLimiter();

/** Olay başına hız sınırı kuralları. scope: 'socket' (bağlantı) | 'account' (hesap; hesapsızsa bağlantı). */
const EVENT_LIMITS = Object.freeze({
  [NET_EVENTS.ACCOUNT_HELLO]: { scope: 'socket', max: 10, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_CLAIM]: { scope: 'account', max: 20, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_LINK]: { scope: 'socket', max: 6, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_LOGOUT]: { scope: 'socket', max: 10, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_RECOVERY_CREATE]: { scope: 'account', max: 5, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_RECOVER]: { scope: 'socket', max: 6, windowMs: 60_000 }, // tahmin denemesi: bağlantı başına dakikada 6 (IP başına ayrıca hata sayacı)
  [NET_EVENTS.ACCOUNT_DELETE]: { scope: 'socket', max: 3, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_FLAG]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_COSMETIC]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_COSMETIC_SET]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_EMOTE]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_SEASON_PASS]: { scope: 'account', max: 10, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_TIER_SKIP]: { scope: 'account', max: 20, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_BUY_ARCHIVE]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_RENAME]: { scope: 'account', max: 6, windowMs: 60_000 },
  [NET_EVENTS.TUTORIAL_SKIP]: { scope: 'account', max: 6, windowMs: 60_000 },
  [NET_EVENTS.VIEW_REPORT]: { scope: 'socket', max: 90, windowMs: 60_000 }, // kamera raporu: istemci ~1/sn gönderir
  [NET_EVENTS.ACCOUNT_EQUIP_FLAG]: { scope: 'account', max: 60, windowMs: 60_000 },
  [NET_EVENTS.ACCOUNT_EQUIP_COSMETIC]: { scope: 'account', max: 60, windowMs: 60_000 },
  [NET_EVENTS.LEADERBOARD_GET]: { scope: 'account', max: 20, windowMs: 60_000 },
  [NET_EVENTS.PLAYER_VIEW]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_FRIENDS]: { scope: 'account', max: 40, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_FRIEND_ACT]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_MINE]: { scope: 'account', max: 40, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_SEARCH]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_CREATE]: { scope: 'account', max: 6, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_JOIN]: { scope: 'account', max: 15, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_ACT]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_WEEK]: { scope: 'account', max: 40, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_CLAIM]: { scope: 'account', max: 12, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CLAN_RANK]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CHAT_LIST]: { scope: 'account', max: 60, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_CHAT_SEND]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_BLOCK]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_BLOCKED]: { scope: 'account', max: 30, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_REPORT]: { scope: 'account', max: 10, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_INVITE]: { scope: 'account', max: 20, windowMs: 60_000 },
  [NET_EVENTS.SOCIAL_INVITE_REDEEM]: { scope: 'account', max: 8, windowMs: 60_000 },
  [NET_EVENTS.LOBBY_JOIN]: { scope: 'socket', max: 12, windowMs: 60_000 },
  [NET_EVENTS.PARTY_ACT]: { scope: 'account', max: 90, windowMs: 60_000 },
  [NET_EVENTS.SESSION_RESUME]: { scope: 'socket', max: 12, windowMs: 60_000 },
  [NET_EVENTS.NET_PING]: { scope: 'socket', max: 30, windowMs: 60_000 }, // ön plana dönüş canlılık sorgusu (zombi soket)
});

/** accountId -> roomId (aynı hesap aynı anda tek maçta/lobide olabilir) */
const accountRoom = new Map();

// Oyun döngüsü ayarları
const GAME = Object.freeze({
  tickMs: 100,                 // oyun döngüsü aralığı
  maxDtSeconds: 0.5,           // olay döngüsü takılırsa bir tick'te en fazla bu kadar ilerle
  maxTickErrors: 30,           // art arda bu kadar tick hatasında (3 sn) oda kapatılır: donmuş oda sonsuza dek kalmasın
  statsEveryTicks: 10,         // asker / istatistik yayını: 100 ms x 10 = 1 sn
  humanSpawnDistance: 18,      // insan oyuncular arası en az karo mesafesi (Revizyon 44, 380x150 haritada ölçüldü; Revizyon E'de harita 600x240 oldu, değer korundu. Voronoi yerleşimde de en az bu mesafe aranır)
  humanClaimRadius: 4,         // insan başlangıç bölgesi yarıçapı (AI komutanlarla aynı; 5x5 silo sığar)
  maxActionsPerSecond: 12,     // oyuncu başına eylem hız sınırı (anti-spam)
});

const app = express();
app.use(cors());
// R92: AdMob SSV geri çağrısı (yalnızca VANTAGE_SSV=1 iken kayıtlı). Google bu adrese GET atar; ayrıntı: server/ssv.js
if (store.ssvRequired) {
  const ssvKeys = new SsvKeyCache({});
  app.get('/ssv/admob', createSsvHandler({ keys: ssvKeys, store }));
}
app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});
// Render'da tek servis: `npm run build` ile üretilen dist varsa istemci de buradan yayınlanır
const clientHost = mountClient(app, express);

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  maxHttpBufferSize: GUARD.maxHttpBufferBytes, // dev paketlerle bellek şişirme saldırısını sınırlar
});

// ---------------------------------------------------------------------
// ODA DURUMU
// ---------------------------------------------------------------------
/** @type {Map<string, Room>} */
const rooms = new Map();

/**
 * @typedef {Object} Player
 * @property {string} id         Socket id (insan) veya "ai_xxx" (AI)
 * @property {number} ownerId    Harita sahip kimliği (slot + 1)
 * @property {string} name
 * @property {boolean} isAI
 * @property {boolean} connected
 * @property {number} slot
 * @property {string} color
 * @property {number} rankIndex
 *
 * @typedef {Object} Game
 * @property {GameMap} map
 * @property {TroopSystem} troops
 * @property {Combat} combat
 * @property {AIManager} ai
 * @property {NodeJS.Timeout|null} timer
 * @property {number} lastTickAt
 * @property {number} elapsedMs
 * @property {number} tickCount
 * @property {boolean} suddenDeath
 *
 * @typedef {Object} Room
 * @property {string} id
 * @property {'lobby'|'playing'|'ended'} state
 * @property {Map<string, Player>} players
 * @property {number} countdown
 * @property {NodeJS.Timeout|null} lobbyInterval
 * @property {number|null} startedAt
 * @property {Game|null} game
 */

function createRoom(mode = 'casual', { tutorial = false, replay = false, custom = null } = {}) {
  /** @type {Room} */
  const room = {
    id: `room_${randomUUID().slice(0, 8)}`,
    mode, // 'casual' | 'ranked'
    tutorial: tutorial ? new TutorialTracker() : null, // İlk maç eğitimi odası (Revizyon 28): özel, botlara karşı, güvenli
    tutorialReplay: !!(tutorial && replay), // Revizyon 57: "Eğitimi Tekrarla": ödül ve XP YOK (tekrarla ödül avlanamaz)
    custom: custom || null, // Revizyon 94: ÖZEL MAÇ (özel oda; XP / LP / görev / klan puanı YOK): { capacity, ai }
    expect: null,           // özel maçta beklenen hesaplar: hepsi girince maç hemen başlar
    reserved: new Map(),    // Revizyon 94: lobi üyeleri için ayrılan yerler (partyId -> { n, until })
    placements: new Map(), // ownerId -> sıra (ranked)
    state: 'lobby',
    players: new Map(),
    countdown: tutorial ? TUTORIAL.lobbySeconds : LOBBY_COUNTDOWN,
    lobbyInterval: null,
    startedAt: null,
    game: null,
  };
  rooms.set(room.id, room);
  return room;
}

/** Açık oda sayısı: eğitim odaları (tutorial=true) ve diğerleri ayrı sayılır. */
function roomCount(tutorial = false) {
  let n = 0;
  for (const r of rooms.values()) if (!!r.tutorial === !!tutorial) n++;
  return n;
}

let lastBusyLogAt = 0;
/** Yeni oda açılabilir mi? Sınır doluysa false (dakikada en çok bir günlük satırı). Anlık görüntüden geri yükleme sınırlanmaz. */
function canCreateRoom(tutorial = false) {
  const cap = tutorial ? MAX_TUTORIAL_ROOMS : MAX_ROOMS;
  const n = roomCount(tutorial);
  if (n < cap) return true;
  const now = Date.now();
  if (now - lastBusyLogAt > 60000) {
    lastBusyLogAt = now;
    console.warn(`[oda] sınır dolu: ${n}/${cap}${tutorial ? ' (eğitim)' : ''}; yeni oda açılmadı`);
  }
  return false;
}

/** Odada lobi üyeleri için ayrılmış (henüz girmemiş) yer sayısı; süresi dolan ayırmalar silinir. */
function reservedIn(room, now = Date.now()) {
  let n = 0;
  for (const [k, r] of room.reserved) {
    if (r.until <= now) { room.reserved.delete(k); continue; }
    n += r.n;
  }
  return n;
}

function findOpenLobby(mode = 'casual', need = 1) {
  for (const room of rooms.values()) {
    if (room.state === 'lobby' && !room.tutorial && !room.custom && room.mode === mode
      && room.players.size + reservedIn(room) + need <= LOBBY.maxPlayers) {
      return room;
    }
  }
  return null;
}

function humanCount(room) {
  let n = 0;
  for (const p of room.players.values()) if (!p.isAI && p.connected) n++;
  return n;
}

function freeSlot(room) {
  const used = new Set([...room.players.values()].map((p) => p.slot));
  for (let i = 0; i < LOBBY.maxPlayers; i++) if (!used.has(i)) return i;
  return -1;
}

function sanitizeName(raw) {
  const name = typeof raw === 'string' ? raw.trim().slice(0, LOBBY.maxNameLength) : '';
  return name || LOBBY.defaultName;
}

function serializePlayer(p) {
  return {
    id: p.id,
    ownerId: p.ownerId,
    name: p.name,
    isAI: p.isAI,
    connected: p.connected,
    slot: p.slot,
    color: p.color,
    rankIndex: p.rankIndex,
    flag: p.flag || null,
    cos: p.cos || {},
    lp: p.isAI ? null : (p.lp || 0), // Ranked lig puanı (insanlar); Mareşal alevli çerçevesi için
  };
}

function serializeRoom(room) {
  return {
    roomId: room.id,
    mode: room.mode,
    tutorial: !!room.tutorial,
    custom: !!room.custom,
    state: room.state,
    maxPlayers: room.tutorial ? 1 + TUTORIAL.botCount : LOBBY.maxPlayers,
    countdown: room.countdown,
    players: [...room.players.values()]
      .sort((a, b) => a.slot - b.slot)
      .map(serializePlayer),
  };
}

function broadcastLobby(room) {
  io.to(room.id).emit(NET_EVENTS.LOBBY_UPDATE, serializeRoom(room));
}

// ---------------------------------------------------------------------
// LOBİ SAYACI
// ---------------------------------------------------------------------
function startLobbyCountdown(room) {
  if (room.lobbyInterval || room.state !== 'lobby') return;

  room.countdown = room.tutorial ? TUTORIAL.lobbySeconds : LOBBY_COUNTDOWN;
  try {
    io.to(room.id).emit(NET_EVENTS.LOBBY_TICK, { countdown: room.countdown });
  } catch (err) {
    console.error(`[${room.id}] ilk lobi sayacı yayını hatası (sayaç yine de başlıyor):`, err); // yayın hatası sayacı ASLA engellemez
  }

  room.lobbyInterval = setInterval(() => {
    try {
      room.countdown -= 1;
      io.to(room.id).emit(NET_EVENTS.LOBBY_TICK, { countdown: room.countdown });
    } catch (err) {
      console.error(`[${room.id}] lobi sayacı hatası:`, err);
    }
    // Sayaç yayını hata verse bile maç başlamalı (startMatch kendi içinde korumalıdır)
    if (room.countdown <= 0) startMatch(room);
  }, 1000);
}

function stopLobbyCountdown(room) {
  if (room.lobbyInterval) {
    clearInterval(room.lobbyInterval);
    room.lobbyInterval = null;
  }
}

// ---------------------------------------------------------------------
// MAÇ KURULUMU: boş slotları Aktif AI Komutanlarla doldur
// ---------------------------------------------------------------------
function fillWithAI(room) {
  let target = room.tutorial ? 1 + TUTORIAL.botCount : LOBBY.maxPlayers;
  if (room.custom) { // Revizyon 94: özel maçta kurucu yapay zekâ doldurmayı seçer (kapalı: yalnız insanlar; tek insan kaldıysa yarım)
    const humans = humanCount(room);
    if (room.custom.ai === 'off') target = humans >= 2 ? room.players.size : PARTY_RULES.customHalfTarget;
    else if (room.custom.ai === 'half') target = Math.max(humans, PARTY_RULES.customHalfTarget);
  }
  // Revizyon 48: her maçta rastgele, birbirinden FARKLI ve insan adlarıyla çakışmayan botlar (js/data/botNames.js)
  const names = pickBotNames(Math.max(0, target - room.players.size), [...room.players.values()].map((p) => p.name));
  let nameIdx = 0;
  while (room.players.size < target) {
    const slot = freeSlot(room);
    if (slot === -1) break;

    const name = names[nameIdx++] || `Kmd. AI-${slot + 1}`;

    const id = `ai_${randomUUID().slice(0, 8)}`;
    room.players.set(id, {
      id,
      ownerId: ownerIdForSlot(slot),
      name,
      isAI: true,
      connected: true,
      slot,
      color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
      rankIndex: 0, // Revizyon 85 (9-B): botlarda sahte rütbe yok (istemci botu "BOT" olarak gösterir)
    });
  }
}

/**
 * Haritayı, sistemleri ve başlangıç bölgelerini kurar:
 *   1) insan oyuncular birbirinden uzak ova karolarına yerleşir
 *   2) Aktif AI Komutanlar boş slotlara yerleşir
 *   3) 40 pasif kabile, oyuncu slotlarından bağımsız olarak yerleşir
 * @returns {Game}
 */
/** Boş (yerleştirme yapılmamış) oyun sistemleri: yeni maç da, yedekten geri yükleme de bunu kullanır. */
function buildGameSystems(seed, opts = {}) {
  const map = GameMap.createWorld();
  const troops = new TroopSystem(map);
  // Revizyon 29: doğuş koruması (45 sn), inşa süresi ve ateşkes süresi moda göre.
  // Test / hata ayıklama anahtarları: VANTAGE_PROTECT=0 (koruma kapalı), VANTAGE_BUILD_SCALE=0 (anında inşa; 1 = gerçek süre).
  const protect = process.env.VANTAGE_PROTECT === '0' || opts.tutorial ? 0 : COMBAT_CONFIG.spawnProtectionMs;
  const scaleEnv = Number(process.env.VANTAGE_BUILD_SCALE);
  const combat = new Combat(map, troops, {
    seed: seed ^ 0x9e3779b9,
    mode: opts.mode === 'ranked' ? 'ranked' : 'casual',
    spawnProtectionMs: protect,
    // Revizyon 53: eğitim odasında inşa x0,25 ve savaş hızı x2,5 (TUTORIAL.buildScale / speedScale); normal ve dereceli maç 1 / 1.
    buildScale: process.env.VANTAGE_BUILD_SCALE !== undefined && Number.isFinite(scaleEnv) && scaleEnv >= 0 ? scaleEnv : (opts.tutorial ? TUTORIAL.buildScale : 1),
    speedScale: opts.tutorial ? TUTORIAL.speedScale : 1,
  });
  // Ekonomi: sunucu yetkili altın (insanlar + AI Komutanlar)
  const economy = new Economy({ map, troops, combat });
  const ai = new AIManager({ map, troops, combat, seed: seed ^ 0x85ebca6b, economy });
  // Liman sistemi (Revizyon 35): ticaret gemileri + savaş gemisi gümrüğü
  const trade = new TradeSystem({ map, combat, economy, seed });
  // Konvoy sistemi (Revizyon 43): Fabrika - Şehir yolları + kamyonlar; beklenen geliri HUD'a economy.convoy verir
  const convoy = new ConvoySystem({ map, combat, economy, seed });
  economy.convoy = convoy;
  return { map, troops, combat, economy, ai, trade, convoy };
}

/** Sistemleri maç durumuyla (yönlendirici, sınır kutuları, sayaçlar) sarar. */
function wrapGame(sys) {
  return {
    ...sys,
    router: new DeltaRouter(sys.map),
    bounds: new OwnerBounds(sys.map),
    emotes: new EmoteHub(),    // Askeri İşaret: bekleme süresi + kamera kutuları (oyun zamanıyla)
    timer: null,
    lastTickAt: Date.now(),
    elapsedMs: 0,
    tickCount: 0,
    suddenDeath: false,
    ledger: new MatchLedger(), // görev / başarım sayaçları (insan oyuncu başına, sunucu tarafı)
    report: new ReportLedger(), // maç raporu sayaçları (TÜM oyuncular: insan + AI; karo / bomba / eleme)
    credit: null,              // owner -> bu sahibe sayaç yazılabilir mi (insan, devredilmemiş); tembel kurulur
  };
}

/**
 * Sayaç defterine yazma izni: yalnızca insan oyuncular ve AI'ya DEVREDİLMEMİŞ olanlar.
 * Kopan oyuncunun toprağını AI oynarken kazandığı karo / bina sayaca yazılmaz (AFK çiftçiliği olmasın).
 */
function creditOf(room) {
  const g = room.game;
  if (!g.credit) {
    const humans = new Map();
    for (const p of room.players.values()) if (!p.isAI) humans.set(p.ownerId, p);
    g.credit = (o) => {
      const p = humans.get(o);
      return !!p && !p.adopted && !p.left;
    };
  }
  return g.credit;
}

/**
 * Revizyon B2a (2-B): odada ilk NEWCOMER_AI.matches (3) SAYILAN maçını oynayan insan var mı? Sayaç: progress.stats.matches (eğitim, özel maç,
 * terk edilen / sayılmayan maç hariç). Varsa botların aktif aşaması 6:00'da başlar (altın / asker bonusu YOK). Yalnızca hızlı (casual) herkese
 * açık odada: eğitim zaten pasif, dereceli Seviye 10 ister, özel (lobi) odayı lider kurar.
 */
function roomHasNewcomer(room) {
  if (room.tutorial || room.custom || room.mode !== 'casual') return false;
  for (const p of room.players.values()) {
    if (p.isAI || !p.accountId) continue;
    const a = store.get(p.accountId);
    if (!a) continue;
    const st = a.progress && a.progress.stats;
    const counted = st && Number.isFinite(st.matches) ? st.matches : (a.matches || 0);
    if (counted < NEWCOMER_AI.matches) return true;
  }
  return false;
}

function createGame(room) {
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const rng = mulberry32(seed);

  const sys = buildGameSystems(seed, { mode: room.mode, tutorial: !!room.tutorial });
  const { map, troops, ai } = sys;

  const humans = [...room.players.values()].filter((p) => !p.isAI);
  const bots = [...room.players.values()].filter((p) => p.isAI);

  // 1) İnsanlar
  // Revizyon E: normal maçta simetrik (eşit kara) dağılım; eğitim odasında ve az oyunculu odada eski yöntem
  const layout = room.tutorial ? null : pickSpawns(map, humans.length + bots.length, humans.length, GAME.humanSpawnDistance, rng);
  const humanTiles = layout ? layout.humanTiles : map.findSpawnTiles(humans.length, GAME.humanSpawnDistance, rng);
  humans.forEach((p, i) => {
    const tile = humanTiles[i];
    if (tile === undefined) {
      console.warn(`[${room.id}] ${p.name} için başlangıç karosu bulunamadı.`);
      return;
    }
    map.claimArea(tile, room.tutorial ? TUTORIAL.claimRadius : GAME.humanClaimRadius, p.ownerId); // Revizyon 98: eğitimde daha geniş başlangıç
    troops.register(p.ownerId, OWNER_KIND.HUMAN);
  });

  // 2) AI Komutanlar  3) Pasif kabileler
  if (roomHasNewcomer(room)) ai.setNewcomerDelay(true); // Revizyon B2a (2-B): komutanlar eklenmeden ÖNCE (activeAt hesaplanırken kayma eklenir)
  const placed = ai.setupCommanders(bots.map((b) => b.ownerId), humanTiles, layout ? layout.botTiles : null);
  ai.setupTribes([...humanTiles, ...placed.map((p) => p.tile)]);

  // Oyuncu renkleri (Revizyon 32): mat palet sınırlı olduğu için birbirine YAKIN başlayanlara en uzak renkler verilir.
  // MATCH_START henüz gönderilmedi; istemciler yalnızca bu son renkleri görür.
  const spawnEntries = [];
  humans.forEach((p, i) => spawnEntries.push({ key: p, tile: humanTiles[i] === undefined ? 0 : humanTiles[i], human: true, slot: p.slot }));
  for (const b of bots) {
    const pl = placed.find((x) => x.owner === b.ownerId);
    spawnEntries.push({ key: b, tile: pl ? pl.tile : 0, human: false, slot: b.slot });
  }
  // Revizyon D 6-B: başlangıç karosunun GERÇEK taban rengi (biyom tonlu) ve renk körlüğü (protan / deutan / tritan) simülasyonu hesaba katılır
  const spawnBase = (tile) => {
    const rgb = tileBaseRgb(tile % MAP_WIDTH, (tile / MAP_WIDTH) | 0, map.terrain[tile], DEFAULT_TERRAIN_TABLE, 0, false);
    return (Math.round(rgb[0]) << 16) | (Math.round(rgb[1]) << 8) | Math.round(rgb[2]);
  };
  for (const [player, color] of assignSpawnColors(spawnEntries, PLAYER_COLORS, MAP_WIDTH, { baseAt: spawnBase, cvd: true })) player.color = color;

  // İlk maç eğitimi: botlar saldırmaz (güvenli mod) + Fabrika ve Şehir için başlangıç altını artırılır
  if (room.tutorial) {
    ai.setSafeMode(true);
    ai.setPassive(true); // Revizyon 57: botlar eğitim bitene kadar tamamen pasif
    for (const p of humans) sys.economy.add(p.ownerId, TUTORIAL.bonusGold);
    for (const b of bots) sys.troops.setTroops(b.ownerId, Math.min(TUTORIAL.botTroopCap, sys.troops.getTroops(b.ownerId))); // zayıf hedef
  }

  return wrapGame(sys);
}

/**
 * Tam başlangıç haritasını gönderir (hedef: socket veya oda yayını).
 * ownerId verilirse (yeniden bağlanma) o oyuncunun GÜNCEL diplomasi durumu da eklenir: müttefikler, aktif hainler, gelen
 * teklifler. İttifak olayları özeldir (yalnızca taraflara gider), bu yüzden oda yayınına (ownerId yok) eklenmez.
 * Kopma sırasında kurulan / bozulan / süresi dolan ittifaklar istemcide eski haliyle "hayalet" kalmasın diye (Revizyon 40).
 */
function sendSnapshot(target, room, ownerId = null) {
  const g = room.game;
  if (!g) return;
  target.emit(NET_EVENTS.WORLD_SNAPSHOT, {
    ...(Number.isInteger(ownerId) ? { diplomacy: g.combat.diplomacy.snapshotFor(ownerId) } : {}),
    owner: Buffer.from(g.map.owner),       // kopya: sonraki tick'lerden etkilenmez
    buildings: g.map.exportBuildings(),    // [kök karo, kod, ...] (çok karolu binalar)
    ruins: g.map.exportRuins(g.combat.time), // [karo, bitiş ms, ...] aktif bomba kraterleri
    scars: g.map.exportScars(),              // Revizyon 54: maç boyunca kalıcı bomba izleri [karo, ...] (yalnızca görüntü)
    constructions: g.combat.construction.list().map((r) => ({ id: r.id, root: r.root, owner: r.owner, building: r.building, startAt: r.startAt, endAt: r.endAt })),
    troops: g.troops.getSnapshot(),
    tribes: g.ai.tribes,
    roads: g.convoy ? g.convoy.roadList() : [], // Fabrika - Şehir yolları (Revizyon 43)
    t: g.combat.time,
  });
}

/** Her insan oyuncuya kendi asker durumunu + herkesin asker sayısını yollar. */
function broadcastStats(room) {
  const g = room.game;
  if (!g) return;
  const all = g.troops.getSnapshot();
  const warships = g.trade ? g.trade.warshipList() : [];
  // Yollar yalnızca DEĞİŞİNCE gider (sürüm numarası); yeni bağlananlar zaten snapshot ile alır
  const roads = g.convoy && room._roadsSentV !== g.convoy.version ? g.convoy.roadList() : null;
  if (roads) room._roadsSentV = g.convoy.version;
  for (const p of room.players.values()) {
    if (p.isAI || !p.connected) continue;
    const s = g.troops.getPublicState(p.ownerId);
    io.to(p.id).emit(NET_EVENTS.WORLD_STATS, {
      t: g.combat.time,
      troops: all,
      you: {
        troops: s.troops,
        max: s.max,
        gold: Math.floor(g.economy.getGold(p.ownerId)),
        growth: s.growthPerSecond,
        income: Math.floor(g.economy.income[p.ownerId]), // altın / dakika
        protectMs: g.combat.protectionLeftMs(p.ownerId), // doğuş koruması kalan süre (0 = korumasız)
        builds: g.combat.construction.countActive(p.ownerId), // süren inşa sayısı (en çok 3)
      },
      warships: warships, // [[id, sahip, liman kökü, rıhtım karosu], ...] (az sayıda; tüm oyunculara)
      ...(roads ? { roads } : {}),
    });
  }
}

/**
 * Maçı başlatır. Başlatma sırasında herhangi bir hata olursa süreç düşmez ve oda yarım kalmaz:
 * oyunculara hata bildirilir ve oda temizlenir (oyuncular yeniden lobiye girebilir).
 */
function startMatch(room) {
  if (room.state !== 'lobby') return;
  try {
    beginMatch(room);
  } catch (err) {
    console.error(`[${room.id}] Maç başlatılamadı:`, err);
    failRoom(room, 'Maç başlatılamadı, tekrar denenmeli.');
  }
}

/** Başlatılamayan / bozulan odayı oyunculara bildirip temizler. */
function failRoom(room, message) {
  try {
    io.to(room.id).emit(NET_EVENTS.LOBBY_ERROR, { code: 'start_failed', message });
  } catch (err) {
    console.error(`[${room.id}] hata bildirimi gönderilemedi:`, err);
  }
  destroyRoom(room);
}

function beginMatch(room) {
  stopLobbyCountdown(room);

  if (humanCount(room) < LOBBY.minHumans) {
    destroyRoom(room);
    return;
  }

  fillWithAI(room);
  room.state = 'playing';
  room.startedAt = Date.now();
  room.game = createGame(room);
  if (room.tutorial) { // Revizyon 41: eğitim denemesi yalnızca maç başlayınca sayılır (oyun kurulumu başarısızsa hak yenmez)
    for (const p of room.players.values()) {
      if (p.isAI || !p.accountId) continue;
      const pacc = store.get(p.accountId);
      if (pacc) store.beginTutorial(pacc);
    }
  }

  io.to(room.id).emit(NET_EVENTS.MATCH_START, {
    ...serializeRoom(room),
    winConquestPercent: GAME_RULES.winConquestPercent,
    passiveTribeCount: PASSIVE_TRIBES.count, // Slotlardan bağımsız nötr kabileler
    startedAt: room.startedAt,
    tutorial: !!room.tutorial,
  });

  // Başlangıç haritası + ilk istatistikler
  sendSnapshot(io.to(room.id), room);
  for (const p of room.players.values()) {
    if (!p.isAI && p.connected) room.game.router.addViewer(p.id, p.ownerId);
  }
  broadcastStats(room);

  startGameLoop(room);

  console.log(
    `[${room.id}] Maç başladı: ${humanCount(room)} insan, ` +
    `${room.players.size - humanCount(room)} AI Komutan, ${PASSIVE_TRIBES.count} pasif kabile.`
  );
}

// ---------------------------------------------------------------------
// OYUN DÖNGÜSÜ (100 ms)
// ---------------------------------------------------------------------
function startGameLoop(room) {
  const g = room.game;
  g.lastTickAt = Date.now();
  g.tickErrors = 0;
  g.timer = setInterval(() => {
    try {
      tickRoom(room);
      g.tickErrors = 0;
    } catch (err) {
      // Bir odadaki hata tüm sunucuyu düşürmesin
      g.tickErrors = (g.tickErrors || 0) + 1;
      if (g.tickErrors === 1 || g.tickErrors % 10 === 0) console.error(`[${room.id}] Oyun döngüsü hatası (art arda ${g.tickErrors}):`, err);
      // Kalıcı hata: oda donmuş kalmasın, oyuncular serbest kalsın (ödül verilmez)
      if (g.tickErrors >= GAME.maxTickErrors && room.state === 'playing') {
        console.error(`[${room.id}] ${g.tickErrors} tick üst üste hata verdi: oda kapatılıyor.`);
        try {
          endMatch(room, null, 'abandoned');
        } catch (e) {
          console.error(`[${room.id}] oda kapatılamadı:`, e);
        }
      }
    }
  }, GAME.tickMs);
}

function stopGameLoop(room) {
  if (room.game && room.game.timer) {
    clearInterval(room.game.timer);
    room.game.timer = null;
  }
}

function tickRoom(room) {
  const g = room.game;
  if (!g || room.state !== 'playing') return;

  const now = Date.now();
  const dt = Math.max(0.001, Math.min(GAME.maxDtSeconds, (now - g.lastTickAt) / 1000));
  g.lastTickAt = now;
  g.elapsedMs += dt * 1000;
  g.tickCount++;

  // Ani Ölüm: oyun zamanıyla (normal 10. / ranked 15. dakika) KALICI olarak başlar (istemcide sayaç yok).
  // Eğitim odası: kısa süre sınırı, Ani Ölüm yok
  const rules = room.tutorial
    ? { ...getModeRules('casual'), matchMaxMinutes: TUTORIAL.matchMaxMinutes, suddenDeathMinute: Infinity }
    : getModeRules(room.mode);
  if (!g.suddenDeath && g.elapsedMs >= rules.suddenDeathMinute * 60 * 1000) {
    g.suddenDeath = true;
    g.troops.setSuddenDeath(true);
    g.economy.setSuddenDeath(true);
    io.to(room.id).emit(NET_EVENTS.MATCH_SUDDEN_DEATH, {
      goldMultiplier: GAME_RULES.suddenDeath.goldMultiplier,
      soldierMultiplier: GAME_RULES.suddenDeath.soldierMultiplier,
      permanent: GAME_RULES.suddenDeath.permanent,
    });
  }

  // Sistemler: asker üretimi -> savaş -> AI kararları
  g.troops.tick(dt);
  g.combat.tick(dt);
  g.economy.tick(dt);   // pasif + bina geliri, fetih geliri (combat.drainConquests)
  if (room.tutorial) { // Revizyon 53: eğitimde altın tabanı (oyuncu istediği binayı kursa da görevler tıkanmaz)
    for (const p of room.players.values()) {
      if (p.isAI || !p.ownerId) continue;
      const have = g.economy.getGold(p.ownerId);
      if (have < TUTORIAL.goldFloor) g.economy.add(p.ownerId, TUTORIAL.goldFloor - have);
    }
    for (const p of room.players.values()) { // Revizyon 57: botlar zayıf kalır (askerleri tavanı geçmez): ilk fetih kolay
      if (!p.isAI || !p.ownerId) continue;
      if (g.troops.getTroops(p.ownerId) > TUTORIAL.botTroopCap) g.troops.setTroops(p.ownerId, TUTORIAL.botTroopCap);
    }
  }
  g.trade.tick();       // ticaret gemileri + savaş gemisi gümrüğü (olaylar combat.events kuyruğuna yazılır)
  g.convoy.tick();      // Fabrika - Şehir yolları + kamyonlar (Revizyon 43)
  g.ai.tick(dt);
  if (room.mode === 'ranked') trackPlacements(room);

  // Delta Sync: sadece sahibi değişen karolar
  // Karo deltası: oyuncunun ilgi alanındakiler anında, uzaktakiler birleştirilip
  // 2 sn'de bir (server/interest.js). Olaylar ayrıca filtrelenir.
  const tiles = g.combat.drainTileChanges();         // [tile, owner, ...]
  const buildings = g.combat.drainBuildingChanges(); // [kök karo, kod (0 = yıkıldı), ...]
  const ruins = g.combat.drainRuinChanges();         // [karo, bitiş ms, ...]
  g.ledger.addTiles(tiles, creditOf(room));          // görev sayacı: fethedilen karo
  g.report.addTiles(tiles);                          // maç raporu: herkesin ele geçirdiği karo
  for (const [viewerId, msg] of g.router.route(tiles, buildings, ruins, g.combat.time)) {
    io.to(viewerId).emit(NET_EVENTS.WORLD_DELTA, {
      tiles: msg.tiles, buildings: msg.buildings, ruins: msg.ruins, t: g.combat.time,
    });
  }

  // Savaş / diplomasi olayları: oyuncu bazında filtrelenir
  const events = g.combat.drainEvents();
  if (events.length > 0) {
    g.ledger.addEvents(events, creditOf(room));      // görev sayacı: isabet eden bomba, yıkılan bina
    g.report.addEvents(events, g.elapsedMs);         // maç raporu: atılan bomba (tür), eleme, elenme anı
    if (room.tutorial) {                             // eğitim: Fabrika / Şehir adımı bina bitince
      for (const e of events) {
        if (e.type !== 'build:done') continue;
        for (const pl of room.players.values()) {
          if (pl.isAI || pl.ownerId !== e.owner) continue;
          for (const step of room.tutorial.buildSteps(e.building, e.root)) tutorialNote({ room, player: pl }, step); // Revizyon 89: 11 adım (Fabrika kökü "stack" için izlenir)
        }
      }
    }
    emitFilteredEvents(room, events);
  }

  // Fetih altını balonu: oyuncunun cebine GERÇEKTE giren tutar (oran çarpanı dahil), yalnızca sahibine
  emitGoldGains(room, g.economy.drainConquestGains());

  // Asker sayıları 1 sn'de bir
  if (g.tickCount % GAME.statsEveryTicks === 0) {
    broadcastStats(room);
    markEliminations(room);
    if (allHumansEliminated(room)) {
      endMatch(room, null, 'eliminated');
      return;
    }
  }

  // Zafer: haritanın %60'ı fethedildi
  if (g.combat.winnerId !== null) {
    endMatch(room, g.combat.winnerId, 'conquest');
    return;
  }

  // Süre sınırı: oyun zamanıyla (normal 15 / ranked 22 dk) dolunca maç anında biter, en çok karolu kazanır
  if (g.elapsedMs >= rules.matchMaxMinutes * 60 * 1000) {
    endMatch(room, leaderByTiles(g), 'time');
  }
}

/**
 * Süre dolduğunda kazanan: en çok karoya sahip hayattaki oyuncu (kabileler sayılmaz).
 * Eşitlikte asker sayısı, sonra düşük sahip numarası. Kimse kalmadıysa null.
 */
export function leaderByTiles(g) {
  let best = null;
  let bestTiles = -1;
  let bestTroops = -1;
  for (let o = OWNER.FIRST_PLAYER; o <= OWNER.LAST_PLAYER; o++) {
    if (!g.troops.isAlive(o)) continue;
    const tiles = g.map.tileCount[o];
    if (tiles <= 0) continue;
    const troops = g.troops.getTroops(o);
    if (tiles > bestTiles || (tiles === bestTiles && troops > bestTroops)) {
      best = o; bestTiles = tiles; bestTroops = troops;
    }
  }
  return best;
}

/** 'gold:gain' {owner, amount}: fetih altınını yalnızca kazanan insan oyuncuya yollar (AI / izleyici almaz). */
function emitGoldGains(room, gains) {
  for (let i = 0; i + 1 < gains.length; i += 2) {
    const owner = gains[i];
    const amount = gains[i + 1];
    for (const p of room.players.values()) {
      if (p.isAI || !p.connected || p.ownerId !== owner) continue;
      io.to(p.id).emit(NET_EVENTS.COMBAT_EVENTS, [{ type: 'gold:gain', owner, amount }]);
    }
  }
}

/** Olayları her insan oyuncuya: taraf olduğu / görüş alanındaki / global olanlarla sınırlı yollar. */
function emitFilteredEvents(room, events) {
  const g = room.game;
  g.bounds.update();
  for (const p of room.players.values()) {
    if (p.isAI || !p.connected) continue;
    const mine = filterEvents(events, p.ownerId, g.bounds);
    if (mine.length > 0) io.to(p.id).emit(NET_EVENTS.COMBAT_EVENTS, mine);
  }
}

/** Elenen insan oyuncunun elenme anını (oyun zamanı) kaydeder: süre XP'si / Jeton buna göre hesaplanır. */
function markEliminations(room) {
  const g = room.game;
  for (const p of room.players.values()) {
    if (p.isAI || p.eliminatedAtMs != null) continue;
    if (!g.troops.isAlive(p.ownerId)) p.eliminatedAtMs = g.elapsedMs;
  }
}

function allHumansEliminated(room) {
  const g = room.game;
  let any = false;
  for (const p of room.players.values()) {
    if (p.isAI) continue;
    any = true;
    if (g.troops.isAlive(p.ownerId)) return false;
  }
  return any;
}

/** Maç sonu XP: katılım + toprak yüzdesi + zafer bonusu (config.js -> PROGRESSION). */
function calcMatchXp(percent, won, elapsedMs = 0) {
  const territory = Math.min(PROGRESSION.territoryXpCap, Math.floor(percent * PROGRESSION.xpPerTerritoryPercent));
  const minutes = Math.min(PROGRESSION.timeXpCapMinutes, Math.max(0, elapsedMs) / 60000);
  const time = Math.floor(minutes * PROGRESSION.xpPerMinute);
  return PROGRESSION.participationXp + territory + time + (won ? PROGRESSION.winBonusXp : 0);
}

/**
 * Maç ödülü (XP + Jeton + Destekçi bonusu), oyuncu başına EN FAZLA BİR KEZ.
 * Süre XP'si ve "8 dk" Jeton şartı oyuncunun HAYATTA KALDIĞI süreye göre hesaplanır
 * (elenip izleyen oyuncu maçın geri kalanından XP kazanmaz).
 */
function grantMatchReward(room, p, acc, won, mvpCats = []) {
  const g = room.game;
  p.rewarded = true;
  if (room.tutorialReplay) return { xp: 0, rankIndex: getRankFromXP(acc.xp).rankIndex, won: false, matchTokens: 0, xpBonus: 0 }; // Revizyon 57: tekrar eğitimi ödülsüz
  const aliveMs = p.eliminatedAtMs != null ? Math.min(p.eliminatedAtMs, g.elapsedMs) : g.elapsedMs;
  let xp = calcMatchXp(g.map.getConquestPercent(p.ownerId), won, aliveMs);
  let partyBonus = 0;
  if (!room.tutorial && !room.custom && room.mode === 'casual') { // Revizyon 94: Hızlı maçta aynı lobiden 2+ kişi: %10 XP
    const bx = partyXp(xp, partyMatesOf(room, p));
    partyBonus = bx - xp; xp = bx;
  }
  store.addXp(acc, xp);
  if (room.tutorial) {
    // Eğitim maçı (botlara karşı, güvenli): yalnızca katılım XP'si + maç sayacı. Zafer, kariyer, günlük Jeton ve XP x2 YOK.
    store.recordMatch(acc, false);
    return { xp, rankIndex: getRankFromXP(acc.xp).rankIndex, won, matchTokens: 0, xpBonus: 0 };
  }
  store.recordMatch(acc, won);
  // Kariyer toplamları: maç sayacıyla AYNI maçlardan (ödül verilen maç). Elenip erken çıkanın sayaçları o ana kadar kesindir.
  applyCareer(store, acc, g.report.get(p.ownerId), mvpCats);
  // Ücretsiz Jeton (>= 8 dk hayatta) + Destekçi XP x2 + XP x2 reklamı için maçı kaydet
  const perks = store.settleMatchPerks(acc, { xp, elapsedMs: aliveMs });
  return {
    xp: xp + perks.xpBonus, rankIndex: getRankFromXP(acc.xp).rankIndex, won,
    matchTokens: perks.matchTokens, xpBonus: perks.xpBonus, partyBonus,
  };
}

/**
 * Maçın görev / başarım sayaçlarını hesaba işler (server/progress.js). Maç; 5 dk hayatta kalma,
 * yeterli eylem ve oyuncu sayısı şartını sağlamazsa SAYILMAZ (nedeni istemciye bildirilir).
 */
function recordMatchProgress(room, p, acc, won) {
  const g = room.game;
  const aliveMs = p.eliminatedAtMs != null ? Math.min(p.eliminatedAtMs, g.elapsedMs) : g.elapsedMs;
  let humans = 0;
  for (const q of room.players.values()) if (!q.isAI) humans++;
  const sample = {
    ...g.ledger.get(p.ownerId),
    aliveMs,
    won,
    percent: g.map.getConquestPercent(p.ownerId),
    participants: room.players.size,
    humans,
  };
  const res = applyMatchProgress(store, acc, sample, dayKey());
  notifyInviteReward(acc);
  // Sezon XP'si (Revizyon 25): yalnızca SAYILAN maçlardan; normal XP'den bağımsız
  if (res.counted) res.season = awardMatchSeasonXp(store, acc, { won, percent: sample.percent }, dayKey());
  return res;
}

/** Maç sırası: ranked'de kesinleşmiş sıra; aksi halde hayatta olanlar (kazanan, sonra toprak) ve geç elenenler önde. */
function placementOf(room, p, winnerId) {
  const known = room.placements && room.placements.get(p.ownerId);
  if (Number.isInteger(known) && known >= 1) return known;
  const g = room.game;
  const key = (q) => {
    const alive = g.troops.isAlive(q.ownerId);
    const elim = q.eliminatedAtMs != null ? q.eliminatedAtMs : g.report.eliminatedAt(q.ownerId);
    const ms = elim != null ? Math.min(elim, g.elapsedMs) : g.elapsedMs;
    return [alive ? 1 : 0, q.ownerId === winnerId ? 1 : 0, alive ? (g.map.tileCount[q.ownerId] || 0) : 0, ms];
  };
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  const mine = key(p);
  let rank = 1;
  for (const q of room.players.values()) if (q !== p && better(key(q), mine)) rank++;
  return rank;
}

/** Klan puanı (Revizyon 95). Aynı lobiden (partyId) aynı klandan biri odadaysa "birlikte oynandı". */
function awardClanForMatch(room, p, acc, winnerId) {
  if (room.custom || room.tutorial || room.tutorialReplay || !clans.of(acc)) return null;
  const g = room.game;
  let together = false;
  if (p.partyId) {
    for (const q of room.players.values()) {
      if (q === p || q.isAI || q.left || q.partyId !== p.partyId) continue;
      const qa = store.get(q.accountId);
      if (qa && clans.sameClan(acc, qa)) { together = true; break; }
    }
  }
  const res = clans.awardMatch(acc, { percent: g.map.getConquestPercent(p.ownerId), placement: placementOf(room, p, winnerId), together, roomId: room.id });
  return res ? { kp: res.kp, capped: res.capped, level: res.level, levelUp: res.levelUp, missions: res.missionsDone } : null;
}

function pushAccount(socketOrId, acc) {
  const target = typeof socketOrId === 'string' ? io.to(socketOrId) : socketOrId;
  target.emit(NET_EVENTS.ACCOUNT_STATE, { ok: true, wallet: store.wallet(acc) });
}

/**
 * Maç Raporu (server/matchReport.js): her oyuncunun karo / bomba / eleme / puanı + "Maçın MVP'leri".
 * Puan = maçın XP formülünün temel değeri (Destekçi / reklam x2 hariç); çok kısa maçta 0.
 */
function makeMatchReport(room, winnerId, longEnough) {
  const g = room.game;
  const players = [];
  for (const p of room.players.values()) {
    const o = p.ownerId;
    const elimAt = p.eliminatedAtMs != null ? p.eliminatedAtMs : g.report.eliminatedAt(o);
    players.push({
      ownerId: o,
      name: p.name,
      isAI: !!p.isAI,
      alive: g.troops.isAlive(o),
      tilesNow: g.map.tileCount[o],
      percent: g.map.getConquestPercent(o),
      aliveMs: elimAt != null ? Math.min(elimAt, g.elapsedMs) : g.elapsedMs,
    });
  }
  return buildMatchReport({
    players,
    winnerId,
    ledger: g.report,
    mode: room.mode,
    durationMs: g.elapsedMs,
    pointsOf: (pl, won) => (longEnough ? calcMatchXp(pl.percent, won, pl.aliveMs) : 0),
  });
}

/**
 * Maçı bitirir. Ödül / rapor hesabında herhangi bir hata olsa bile oda HER KOŞULDA silinir (finally):
 * oyuncular "bu hesap zaten bir maçta" kilidinde kalmaz, oda bellekte zombi olarak durmaz.
 */
function endMatch(room, winnerId, reason = 'conquest') {
  if (room.state !== 'playing') return;
  room.state = 'ended';
  const notified = new Set(); // MATCH_END gönderilen oyuncu soket kimlikleri
  try {
    stopGameLoop(room);
    settleMatch(room, winnerId, reason, notified);
    console.log(`[${room.id}] Maç bitti. Kazanan: ${winnerId} (${reason})`);
  } catch (err) {
    console.error(`[${room.id}] Maç sonu işlemi hatası (oda yine de kapatılacak):`, err);
    notifyMatchEndFallback(room, winnerId, reason, notified);
  } finally {
    try {
      destroyRoom(room);
    } catch (err) {
      console.error(`[${room.id}] destroyRoom hatası:`, err);
      forceRemoveRoom(room);
    }
    // Biten maç yedekten hemen çıkar: sunucu hemen çökerse ödüller ikinci kez verilmesin.
    try {
      persistSnapshots();
    } catch (err) {
      console.error(`[${room.id}] oda yedeği güncellenemedi:`, err);
    }
  }
}

/** Ödül / rapor / MATCH_END. Her oyuncu kendi try/catch'indedir: birinin hatası diğerlerini etkilemez. */
function settleMatch(room, winnerId, reason, notified) {
  const g = room.game;
  const longEnough = g && g.elapsedMs >= PROGRESSION.minMatchSeconds * 1000;
  const ranked = room.mode === 'ranked';
  if (ranked && g) {
    try {
      finalizePlacements(room, winnerId);
    } catch (err) {
      console.error(`[${room.id}] sıralama kesinleştirilemedi:`, err);
    }
  }
  // Maç Raporu + MVP'ler: tüm oyuncular (insan + AI) için bir kez hesaplanır, her oyuncuya kendi özeti gider
  let report = null;
  if (g && reason !== 'abandoned') {
    try {
      report = makeMatchReport(room, winnerId, !!longEnough);
    } catch (err) {
      console.error(`[${room.id}] maç raporu üretilemedi:`, err);
    }
  }

  // Her insan oyuncuya kişisel ödül (XP / rütbe / LP) + sunucu hesabına işlenir.
  for (const p of room.players.values()) {
    if (p.isAI) continue;
    let acc = null;
    let reward = { xp: 0, rankIndex: p.rankIndex, won: false, mode: room.mode, ranked: null, custom: !!room.custom };
    try {
      acc = store.get(p.accountId);
      if (acc && g && !room.custom && !p.left && !p.adopted && !p.rewarded && longEnough && reason !== 'abandoned') { // özel maç ödülsüz
        const won = winnerId !== null && winnerId === p.ownerId;
        reward = { ...reward, ...grantMatchReward(room, p, acc, won, report ? mvpCategoriesOf(report, p.ownerId) : []) };
      }
      if (ranked && acc) {
        // Ayrılmış oyuncunun sonucu ayrılırken işlenmiştir; diğerleri şimdi işlenir.
        const res = settleRanked(room, p) || p.rankedResult || null;
        if (res) reward.ranked = res;
      }
      if (acc) {
        // Tek seferlik hediyeler (yeni seviye / lig / ilk zafer); idempotent
        const gifts = store.syncMilestones(acc);
        if (gifts.total > 0) reward.gifts = gifts;
      }
      // Günlük görev + başarım sayaçları: ayrılan / AI'ya devredilen / terk edilen maçta işlenmez
      if (acc && g && !room.tutorial && !room.custom && !p.left && !p.adopted && !p.progressed && reason !== 'abandoned') {
        p.progressed = true;
        reward.progress = recordMatchProgress(room, p, acc, winnerId !== null && winnerId === p.ownerId);
        // Revizyon 95: SAYILAN maç klan puanı getirir (katılım + sıra + bölge; galibiyet şart değil). Özel maç / eğitim yukarıda elenir.
        if (reward.progress && reward.progress.counted) { const cr = awardClanForMatch(room, p, acc, winnerId); if (cr) reward.clan = cr; }
      }
    } catch (err) {
      console.error(`[${room.id}] oyuncu ödülü işlenemedi (diğer oyuncular etkilenmez):`, err);
    }
    try {
      if (p.connected) {
        io.to(p.id).emit(NET_EVENTS.MATCH_END, { winnerId, reason, reward, report: report ? reportFor(report, p.ownerId) : null });
        notified.add(p.id);
        if (acc) pushAccount(p.id, acc);
      }
    } catch (err) {
      console.error(`[${room.id}] MATCH_END gönderilemedi:`, err);
    }
  }
}

/** settleMatch yarıda kalırsa: henüz maç sonu paketi almayan bağlı oyunculara sade bir bitiş yollar (istemci maçta takılı kalmasın). */
function notifyMatchEndFallback(room, winnerId, reason, notified) {
  for (const p of room.players.values()) {
    if (p.isAI || !p.connected || notified.has(p.id)) continue;
    try {
      io.to(p.id).emit(NET_EVENTS.MATCH_END, {
        winnerId, reason, report: null,
        reward: { xp: 0, rankIndex: p.rankIndex, won: false, mode: room.mode, ranked: null },
      });
      notified.add(p.id);
    } catch (err) {
      console.error(`[${room.id}] yedek MATCH_END gönderilemedi:`, err);
    }
  }
}

// ---------------------------------------------------------------------
// RANKED: sıralama takibi + LP işleme
// ---------------------------------------------------------------------
/** Elenen oyunculara anlık sıra verir (sıra = elenmeden önce hayatta olanların sayısı). */
function trackPlacements(room) {
  const g = room.game;
  if (!g) return;
  let aliveCount = 0;
  const fresh = [];
  for (const p of room.players.values()) {
    if (room.placements.has(p.ownerId)) continue;
    if (g.troops.isAlive(p.ownerId)) aliveCount++;
    else fresh.push(p);
  }
  if (fresh.length === 0) return;
  const place = aliveCount + fresh.length;
  for (const p of fresh) room.placements.set(p.ownerId, place);
}

/** Maç sonunda hayatta kalanlara sıra verir: kazanan 1., diğerleri toprak miktarına göre. */
function finalizePlacements(room, winnerId) {
  const g = room.game;
  trackPlacements(room);
  const alive = [...room.players.values()].filter((p) => !room.placements.has(p.ownerId));
  alive.sort((a, b) => {
    const wa = a.ownerId === winnerId ? 1 : 0;
    const wb = b.ownerId === winnerId ? 1 : 0;
    if (wa !== wb) return wb - wa;
    return g.map.tileCount[b.ownerId] - g.map.tileCount[a.ownerId];
  });
  alive.forEach((p, i) => room.placements.set(p.ownerId, i + 1));
}

/**
 * Ranked LP'yi bir kez işler.
 *   - leaving=true ve oyuncu henüz elenmediyse: ayrılma cezası (ligine göre; taban -25 LP)
 *   - aksi halde sıralamasına göre ve OYUNCUNUN LİGİNE göre (config.js rankedLpDelta / rankedLeagueRates)
 * @returns {{placement:number|null, delta:number, lp:number, lpBefore:number, left:boolean}|null}
 */
function settleRanked(room, player, { leaving = false } = {}) {
  if (room.mode !== 'ranked' || player.isAI || player.rankedSettled) return null;
  const acc = store.get(player.accountId);
  if (!acc) return null;
  const placement = room.placements.get(player.ownerId) ?? null;
  let want;
  let partyCut = 0;
  if (placement === null) {
    if (!leaving) return null; // sıra henüz belli değil
    want = rankedLeavePenalty(acc.lp || 0);
  } else {
    const base = rankedLpDelta(placement, LOBBY.maxPlayers, acc.lp || 0);
    want = applyPartyLp(base, partyMatesOf(room, player)); // Revizyon 94: grupla kazanılan LP kesilir (kayıp aynı)
    partyCut = base - want;
  }
  player.rankedSettled = true;
  const r = store.applyLp(acc, want, { won: placement === 1 });
  const res = { placement, delta: r.delta, lp: r.after, lpBefore: r.before, left: placement === null, partyCut };
  player.rankedResult = res;
  return res;
}

/**
 * Odayı bellekten tamamen siler. Her adım ayrı korunur: bir adım hata verse bile oda `rooms` tablosundan ve
 * oyuncuların hesap kilitlerinden (`accountRoom`) HER KOŞULDA kalkar.
 */
function destroyRoom(room) {
  const guarded = (what, fn) => {
    try {
      fn();
    } catch (err) {
      console.error(`[${room.id}] destroyRoom: ${what} hatası:`, err);
    }
  };
  guarded('lobi sayacı', () => stopLobbyCountdown(room));
  guarded('oyun döngüsü', () => stopGameLoop(room));

  // Oyuncuların "odadayım" işaretini temizle ki yeniden lobiye girebilsinler
  for (const p of room.players.values()) {
    if (p.isAI) continue;
    guarded('bekleme zamanlayıcısı', () => { if (p.graceTimer) { clearTimeout(p.graceTimer); p.graceTimer = null; } });
    guarded('hesap kilidi', () => { if (accountRoom.get(p.accountId) === room.id) accountRoom.delete(p.accountId); });
    guarded('soket', () => {
      const sock = io.sockets.sockets.get(p.id);
      if (sock && sock.data.roomId === room.id) sock.data.roomId = null;
    });
  }
  guarded('soket odası', () => io.in(room.id).socketsLeave(room.id));
  room.game = null;
  rooms.delete(room.id);
}

/** destroyRoom bile hata verirse son çare: odayı ve oyuncu kilitlerini düz biçimde kaldır. */
function forceRemoveRoom(room) {
  try {
    for (const [accId, roomId] of [...accountRoom]) if (roomId === room.id) accountRoom.delete(accId);
  } catch (err) {
    console.error(`[${room.id}] hesap kilitleri temizlenemedi:`, err);
  }
  room.game = null;
  rooms.delete(room.id);
}

/**
 * Güvenlik süpürmesi: yarım kalmış (zombi) odaları ve sahipsiz hesap kilitlerini temizler. Dakikada bir çalışır.
 *   - state 'ended' (bitiş yarıda kaldı), 'playing' ama oyun nesnesi yok, lobide insan yok
 *   - bir odaya işaret eden ama oda artık olmayan accountRoom kayıtları (oyuncu "zaten bir maçta" kalmasın)
 * @returns {number} temizlenen oda + kilit sayısı
 */
function sweepRooms() {
  let removed = 0;
  for (const room of [...rooms.values()]) {
    const zombie =
      room.state === 'ended' ||
      (room.state === 'playing' && !room.game) ||
      (room.state === 'lobby' && humanCount(room) === 0 && reservedIn(room) === 0);
    if (!zombie) continue;
    console.warn(`[${room.id}] zombi oda temizleniyor (durum: ${room.state}).`);
    try {
      destroyRoom(room);
    } catch (err) {
      console.error(`[${room.id}] zombi oda temizlenemedi:`, err);
      forceRemoveRoom(room);
    }
    removed++;
  }
  for (const [accId, roomId] of [...accountRoom]) {
    if (!rooms.has(roomId)) {
      accountRoom.delete(accId);
      removed++;
    }
  }
  return removed;
}

// ---------------------------------------------------------------------
// ODAYA GİRİŞ / ÇIKIŞ
// ---------------------------------------------------------------------
/**
 * Aynı hesabın BAŞKA bir oturumunu (ölü soket, hayalet lobi / maç, kopmuş ama bekleme süresindeki oyuncu)
 * kapatır: oyuncu bilerek ayrılmış sayılır (maçta AI devralır, lobide yer boşalır, kilit kalkar).
 * Kural: yeni giriş eskisini devralır; hesap hiçbir zaman bir hata yüzünden kilitli kalmaz.
 * @returns {boolean} kilit artık yok mu (giriş sürebilir)
 */
function evictAccount(accountId, socket) {
  const roomId = accountRoom.get(accountId);
  if (!roomId) return true;
  const room = rooms.get(roomId);
  if (!room) { accountRoom.delete(accountId); return true; }

  let player = null;
  for (const p of room.players.values()) if (!p.isAI && p.accountId === accountId) { player = p; break; }
  if (!player) { accountRoom.delete(accountId); return true; }
  if (player.id === socket.id) return false; // bu oturumun kendisi: devralınacak "başka" oturum yok

  console.log(`[${room.id}] ${player.name}: hesap yeni bir oturumdan girdi, eski oturum kapatılıyor.`);
  try {
    const old = io.sockets.sockets.get(player.id);
    if (old) {
      old.data.roomId = null;
      if (typeof old.leave === 'function') old.leave(room.id);
      old.emit(NET_EVENTS.SESSION_REJECTED, { reason: 'taken_over' });
    }
    // Eski soketi taklit eden nesne: leaveRoom oyuncuyu kendi soket kimliğiyle bulur
    const ghost = { id: player.id, data: { roomId: room.id }, leave() {}, emit() {} };
    leaveRoom(ghost, { explicit: true });
  } catch (err) {
    console.error(`[${room.id}] eski oturum kapatılamadı:`, err);
  }
  // Ne olursa olsun kilit kalkar (leaveRoom hata verse bile)
  if (accountRoom.get(accountId) === room.id) {
    try { if (!player.adopted) adoptPlayer(room, player); } catch (e) { console.error('[evict] devir hatası:', e); }
    if (accountRoom.get(accountId) === room.id) accountRoom.delete(accountId);
  }
  return !accountRoom.has(accountId);
}

function joinLobby(socket, rawPayload) {
  if (socket.data.roomId) return; // Zaten bir odada
  // Dışarıdan gelen veri: null / sayı / dizi gelirse sunucu çökmesin
  const payload = rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload) ? rawPayload : {};

  const acc = store.get(socket.data.accountId);
  if (!acc) {
    socket.emit(NET_EVENTS.LOBBY_ERROR, { message: 'Hesap doğrulanamadı, tekrar denenmeli.' });
    return;
  }
  if (accountRoom.has(acc.id) && !evictAccount(acc.id, socket)) {
    // Eski oturum devralınamadı (oda bu sırada kapanıyor / hata): kısa süre sonra yeniden dene
    socket.emit(NET_EVENTS.LOBBY_ERROR, { message: 'Önceki maç kapanıyor, birkaç saniye beklenip tekrar denenmeli.' });
    return;
  }

  const wantCustom = payload.mode === 'custom';
  const mode = payload.mode === 'ranked' ? 'ranked' : 'casual';
  // Revizyon 94: lobi (birlikte oyun) girişi: yalnızca lider başlattıysa ve bu hesap beklenen üye ise geçerli
  const partyRoute = typeof payload.partyId === 'string' ? parties.routeFor(acc.id, payload.partyId) : null;
  const route = partyRoute && partyRoute.mode === (wantCustom ? 'custom' : mode) ? partyRoute : null;
  if (wantCustom && !route) {
    socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'party_invalid', message: 'Lobi daveti geçersiz ya da süresi dolmuş.' });
    return;
  }
  if (LIVE.isMaintenance()) {
    socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'maintenance', message: LIVE.message });
    return;
  }
  if (mode === 'ranked' && !LIVE.isOn('ranked')) {
    socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'feature_disabled', message: 'Dereceli maç şu an kullanılamıyor.' });
    return;
  }
  if (mode === 'ranked' && !rankedAccess(acc)) { // kalıcı bayrak: bir kez açılan Ranked XP düşse de kapanmaz
    socket.emit(NET_EVENTS.LOBBY_ERROR, {
      code: 'ranked_locked',
      message: `Ranked Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${getLevelFromXP(acc.xp)}).`,
    });
    return;
  }

  // Revizyon 53: istemci bu cihazda eğitimi bitirdiğini bildirirse bayrak kalıcı yapılır (hesap sıfırlandıysa / bayrak kaydedilemediyse
  // oyuncu bir daha eğitime atılmasın). Eğitim ödül vermediği için bu bildirime güvenmek bir şey kazandırmaz.
  if (payload.tutorialDone === true && acc.hasCompletedTutorial !== true) store.completeTutorial(acc);
  // İlk normal maç: eğitim tamamlanmadıysa tek insanlı, botlara karşı özel oda (Revizyon 28)
  const due = store.tutorialDue(acc);
  const replay = !due && payload.tutorialReplay === true; // Revizyon 57: bitirmiş / atlamış oyuncu eğitimi isteyerek tekrar oynar (ödülsüz)
  const tutorialRoom = !route && TUTORIAL_ENABLED && mode === 'casual' && (due || replay);
  let room = null;
  if (route) {
    room = rooms.get(route.roomId) || null;
    if (!room || room.state !== 'lobby') {
      socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'party_invalid', message: 'Lobi odası artık yok, lider yeniden başlatmalı.' });
      return;
    }
  } else {
    room = tutorialRoom ? null : findOpenLobby(mode);
    if (!room) {
      if (!canCreateRoom(tutorialRoom)) { // Revizyon B1: oda sınırı dolu; açık lobi de yok
        socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'server_busy', message: BUSY_MESSAGE });
        return;
      }
      room = createRoom(mode, { tutorial: tutorialRoom, replay });
    }
  }

  const slot = freeSlot(room);
  if (slot === -1) {
    socket.emit(NET_EVENTS.LOBBY_ERROR, { message: 'Lobi dolu, tekrar denenmeli.' });
    return;
  }

  /** @type {Player} */
  const player = {
    id: socket.id,
    ownerId: ownerIdForSlot(slot),
    name: typeof acc.name === 'string' && acc.name ? acc.name : sanitizeName(payload.name), // Revizyon 35: kayıtlı ad sunucudan gelir
    isAI: false,
    connected: true,
    slot,
    color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
    rankIndex: getRankFromXP(acc.xp).rankIndex, // sunucu hesabından (istemci beyanı DEĞİL)
    flag: acc.equippedFlag,
    cos: compactEquipped(acc.equippedCosmetics), // amblem / çerçeve / sınır / iz (herkes görür)
    lp: acc.lp || 0,
    rankedSettled: false,
    rankedResult: null,
    accountId: acc.id,
    partyId: route ? payload.partyId : null, // Revizyon 94: aynı lobiden gelenler (XP bonusu / Dereceli LP kesintisi)
    sessionId: randomUUID(),   // yeniden bağlanma anahtarı (= resumeToken)
    graceTimer: null,
    adopted: false,            // AI devraldı mı?
    left: false,               // bilerek ayrıldı mı? (geri dönüş yok)
  };

  room.players.set(socket.id, player);
  // Revizyon 41: eğitim hakkı lobiye girerken DEĞİL maç gerçekten başlayınca düşer (beginMatch). Geri sayımda çıkan hak kaybetmez.
  recordName(store, acc, player.name); // liderlik tablosunda görünen ad (sunucunun temizlediği ad)
  accountRoom.set(acc.id, room.id);
  socket.join(room.id);
  socket.data.roomId = room.id;
  if (route) { // ayrılan yer tüketildi; lobiye "girdi" bildirilir
    const rs = room.reserved.get(payload.partyId);
    if (rs) { rs.n -= 1; if (rs.n <= 0) room.reserved.delete(payload.partyId); }
    try { pushParty(parties.markJoined(acc.id).touched); } catch (err) { console.error('[lobi] giriş bildirimi hatası:', err); }
  }

  socket.emit(NET_EVENTS.LOBBY_JOINED, {
    you: serializePlayer(player),
    resumeToken: player.sessionId,
    sessionId: player.sessionId,
    ...serializeRoom(room),
  });
  broadcastLobby(room);

  console.log(`[${room.id}] ${player.name} lobiye katıldı (${humanCount(room)} insan).`);

  // İlk oyuncu girince 20 sn sayaç başlar.
  startLobbyCountdown(room);

  // Özel maç: beklenen herkes girdiyse sayacı beklemeden başlat
  if (room.custom && room.expect) {
    room.expect.delete(acc.id);
    if (room.expect.size === 0 && room.state === 'lobby') { startMatch(room); return; }
  }

  // Tüm slotlar insanlarla dolduysa beklemeden başlat.
  if (!room.tutorial && room.players.size >= LOBBY.maxPlayers) {
    startMatch(room);
  }
}

/** İnsan oyuncunun tüm bağlı/bekleyen insan sayısı (bağlantısı kopup süresi dolmamışlar dahil). */
function humansRemaining(room) {
  for (const p of room.players.values()) {
    if (p.isAI || p.left || p.adopted) continue;
    if (p.connected || p.graceTimer) return true;
  }
  return false;
}

/** Oyuncunun toprağını Aktif AI Komutan devralır. */
function adoptPlayer(room, player) {
  if (player.graceTimer) { clearTimeout(player.graceTimer); player.graceTimer = null; }
  if (player.adopted) return;
  player.adopted = true;
  // Hesap kilidi AI devrinden ÖNCE kalkar: devir hata verse bile oyuncu yeni maça girebilir
  if (accountRoom.get(player.accountId) === room.id) accountRoom.delete(player.accountId);
  if (room.game) room.game.ai.adoptOwner(player.ownerId);
}

/** Bağlantı koptu: sunucu oyuncuyu SİLMEZ; süre dolunca AI devralır. */
function startGrace(room, player, graceMs = SERVER_CONFIG.reconnectGraceMs) {
  if (player.graceTimer) clearTimeout(player.graceTimer);
  player.graceTimer = setTimeout(() => {
    player.graceTimer = null;
    try {
      if (room.state !== 'playing' || player.connected) return;
      console.log(`[${room.id}] ${player.name} süre içinde dönmedi, AI devraldı.`);
      settleRanked(room, player, { leaving: true }); // ranked: terk cezası
      adoptPlayer(room, player);
      broadcastLobby(room);
      if (!humansRemaining(room)) endMatch(room, null, 'abandoned');
    } catch (err) {
      console.error(`[${room.id}] bekleme süresi dolumu işlenemedi:`, err);
      // Yedek yol: oyuncu yine de devredilmiş sayılır, odada insan kalmadıysa oda kapanır (süreç düşmez)
      try {
        adoptPlayer(room, player);
      } catch (e) {
        console.error(`[${room.id}] yedek devir hatası:`, e);
      }
      try {
        if (room.state === 'playing' && !humansRemaining(room)) endMatch(room, null, 'abandoned');
      } catch (e) {
        console.error(`[${room.id}] yedek oda kapatma hatası:`, e);
      }
    }
  }, graceMs);
}

/**
 * @param {object} socket
 * @param {{explicit?:boolean}} [opts] explicit: oyuncu bilerek ayrıldı (lobby:leave);
 *   false: bağlantı koptu (yeniden bağlanma süresi tanınır).
 */
function leaveRoom(socket, { explicit = false } = {}) {
  const roomId = socket.data.roomId;
  if (!roomId) return;

  const room = rooms.get(roomId);
  socket.leave(roomId);
  socket.data.roomId = null;
  if (!room) return;

  const player = room.players.get(socket.id);

  if (room.state === 'lobby') {
    if (player && accountRoom.get(player.accountId) === room.id) accountRoom.delete(player.accountId);
    room.players.delete(socket.id);

    if (humanCount(room) === 0) {
      destroyRoom(room); // Lobide kimse kalmadı
    } else {
      broadcastLobby(room);
    }
  } else if (room.state === 'playing') {
    if (player) {
      player.connected = false;
      if (room.game) room.game.router.removeViewer(socket.id);
      if (explicit) {
        const accLeft = store.get(player.accountId);
        // Zaten ELENMİŞ oyuncu maçtan çıkarsa cezasızdır ve ödülü (XP / Jeton) yine işlenir.
        const eliminated = room.game && !room.game.troops.isAlive(player.ownerId);
        let rewarded = false;
        if (eliminated && accLeft && !room.custom && !player.rewarded && room.game.elapsedMs >= PROGRESSION.minMatchSeconds * 1000) {
          if (player.eliminatedAtMs == null) player.eliminatedAtMs = room.game.elapsedMs;
          grantMatchReward(room, player, accLeft, false);
          store.syncMilestones(accLeft);
          rewarded = true;
        }
        player.left = true;       // bilerek çıktı: geri dönüş yok
        const lpRes = settleRanked(room, player, { leaving: true }); // ranked: elenmediyse ceza
        adoptPlayer(room, player);
        if (accLeft && (lpRes || rewarded)) pushAccount(socket, accLeft);
      } else {
        startGrace(room, player); // 30 sn bekle, sonra AI devralır
      }
    }
    broadcastLobby(room);

    if (!humansRemaining(room)) endMatch(room, null, 'abandoned');
  } else if (room.state === 'ended') {
    destroyRoom(room); // bitişi yarım kalmış oda: oyuncu çıkarken temizle
  }
}

/** session:resume — yeni socket ile aynı sessionId'ye dön. */
function resumeSession(socket, payload = {}) {
  const reject = (reason) => socket.emit(NET_EVENTS.SESSION_REJECTED, { reason });
  const token = payload && (payload.resumeToken || payload.sessionId);
  const room = payload && typeof payload.roomId === 'string' ? rooms.get(payload.roomId) : null;
  if (!room || room.state !== 'playing' || !room.game || typeof token !== 'string') return reject('no_session');

  let player = null;
  for (const p of room.players.values()) if (!p.isAI && p.sessionId === token) { player = p; break; }
  if (!player || player.left) return reject('no_session');
  if (socket.data.accountId !== player.accountId) return reject('account_mismatch');
  if (socket.data.roomId && socket.data.roomId !== room.id) return reject('busy');
  if (player.adopted) {
    const other = accountRoom.get(player.accountId);
    if (other && other !== room.id) return reject('in_other_room');
  }

  // Eski bağlantı hâlâ "canlı" görünüyorsa (mobil ağ değişimi) onu devral.
  const oldId = player.id;
  if (oldId !== socket.id) {
    const old = io.sockets.sockets.get(oldId);
    if (old) {
      old.data.roomId = null;
      if (typeof old.disconnect === 'function') old.disconnect(true);
    }
    room.players.delete(oldId);
    player.id = socket.id;
    room.players.set(socket.id, player);
  }

  if (player.graceTimer) { clearTimeout(player.graceTimer); player.graceTimer = null; }
  if (player.adopted) {
    room.game.ai.releaseOwner(player.ownerId); // kontrol insana geri döner
    player.adopted = false;
  }
  player.connected = true;
  accountRoom.set(player.accountId, room.id);
  socket.join(room.id);
  socket.data.roomId = room.id;

  const g = room.game;
  g.router.removeViewer(oldId);

  socket.emit(NET_EVENTS.SESSION_RESUMED, {
    ...serializeRoom(room),
    you: serializePlayer(player),
    resumeToken: player.sessionId,
    winConquestPercent: GAME_RULES.winConquestPercent,
    startedAt: room.startedAt,
    suddenDeath: g.suddenDeath,
  });
  sendSnapshot(socket, room, player.ownerId);  // tam harita + güncel ittifak durumu: kaçırılanlar telafi edilir
  g.router.addViewer(socket.id, player.ownerId);
  if (g.suddenDeath) {
    socket.emit(NET_EVENTS.MATCH_SUDDEN_DEATH, {
      goldMultiplier: GAME_RULES.suddenDeath.goldMultiplier,
      soldierMultiplier: GAME_RULES.suddenDeath.soldierMultiplier,
      permanent: GAME_RULES.suddenDeath.permanent,
    });
  }
  broadcastStats(room);
  broadcastLobby(room);
  const acc = store.get(player.accountId);
  if (acc) pushAccount(socket, acc);
  console.log(`[${room.id}] ${player.name} maça geri döndü.`);
}

// ---------------------------------------------------------------------
// HESAP / CÜZDAN İŞLEYİCİLERİ (istemci beyanına güvenilmez)
// ---------------------------------------------------------------------
const noop = () => {};

function handleAccountHello(socket, p) {
  const ver = LIVE.checkClient(p && p.clientVersion);
  if (!ver.ok) { // eski / sürümsüz istemci: hesap açılmaz, kimlik doğrulanmaz
    socket.emit(NET_EVENTS.ACCOUNT_STATE, ver);
    return;
  }
  let acc = null;
  let secret = null;
  const ip = socket.data.ip || null;
  if (p && typeof p.accountId === 'string') {
    if (ipGuard.isAuthBlocked(ip)) {
      socket.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'rate_limited' });
      return;
    }
    acc = store.authenticate(p.accountId, p.secret);
    if (!acc) {
      if (ipGuard.recordAuthFail(ip)) console.warn('[güvenlik] çok sayıda yanlış kimlik doğrulama: IP geçici engellendi.');
      socket.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'bad_credentials' });
      return;
    }
  } else {
    // Hesap üretme seli (DoS): bir bağlantı en fazla 3, bir IP 24 saatte en fazla 5 yeni hesap açabilir
    socket.data.created = (socket.data.created || 0) + 1;
    if (socket.data.created > 3) {
      socket.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'rate_limited' });
      return;
    }
    if (!ipGuard.canCreate(ip).ok) {
      console.warn('[güvenlik] IP hesap sınırı doldu: yeni hesap reddedildi.');
      socket.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'ip_limited' });
      return;
    }
    const created = store.create();
    ipGuard.recordCreate(ip);
    acc = created.account;
    secret = created.secret; // SADECE ilk kez döner
  }
  socket.data.accountId = acc.id;
  socket.emit(NET_EVENTS.ACCOUNT_STATE, {
    ok: true,
    accountId: acc.id,
    ...(secret ? { secret } : {}),
    wallet: store.wallet(acc),
    live: LIVE.view(),
  });
}

/** Hesap şu an gerçek bir odada (lobi / maç) mı? Böyleyken bağlama / birleştirme yapılmaz. */
function accountBusy(accountId) {
  const roomId = accountRoom.get(accountId);
  return !!(roomId && rooms.get(roomId));
}

/**
 * account:link { provider, subject, label? } (ack)
 * Misafir hesabı Google/Apple kimliğine bağlar (veri aynen kalır) ya da kimlik zaten bir hesaptaysa o hesaba geçer / birleştirir.
 * NOT: sağlayıcı kimliği henüz sunucuda DOĞRULANMIYOR (test sağlayıcısı); bu yüzden ÜRETİMDE HER ZAMAN kapalı (ALLOW_UNVERIFIED_AUTH_BONUS üretimde yok sayılır; Revizyon 40).
 */
function handleAccountLink(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const ip = socket.data.ip || null;
  if (!p || typeof p !== 'object') return done({ ok: false, reason: 'invalid_payload' });
  if (denyAck(done, 'link', { maintenanceBlocks: false })) return;
  if (ipGuard.isAuthBlocked(ip)) return done({ ok: false, reason: 'rate_limited' });
  const cur = store.get(socket.data.accountId);
  if (cur && accountBusy(cur.id)) return done({ ok: false, reason: 'in_match' });
  const owner = store.ownerOf(p.provider, p.subject);
  if (owner && (!cur || owner.id !== cur.id) && accountBusy(owner.id)) return done({ ok: false, reason: 'account_busy' });
  const res = store.linkAccount(cur, p.provider, p.subject, p.label, { canCreate: () => ipGuard.canCreate(ip).ok });
  if (!res.ok) return done({ ok: false, reason: res.reason });
  if (res.mode === 'created') ipGuard.recordCreate(ip);
  const acc = res.account;
  socket.data.accountId = acc.id;
  if (res.mode === 'merged') leaderboard.builtAt = -Infinity; // silinen misafir kaydı listeden hemen düşsün
  console.log(`[hesap] bağlama: ${res.mode}`);
  done({
    ok: true,
    mode: res.mode,
    accountId: acc.id,
    ...(res.secret ? { secret: res.secret } : {}),
    ...(res.moved ? { moved: res.moved } : {}),
    wallet: store.wallet(acc),
  });
  pushAccount(socket, acc);
  return undefined;
}

/**
 * account:recoveryCreate {} (ack) -> { ok, code }
 * Oturumdaki hesaba Kurtarma Kodu üretir (eskisi geçersiz olur). Kod yalnızca bu yanıtta döner; sunucuda yalnızca özeti durur.
 */
function handleRecoveryCreate(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const acc = store.get(socket.data.accountId);
  if (!acc) return done({ ok: false, reason: 'no_account' });
  const res = store.createRecoveryCode(acc);
  if (!res.ok) return done({ ok: false, reason: res.reason });
  console.log('[hesap] kurtarma kodu üretildi.');
  done({ ok: true, code: res.code, wallet: store.wallet(acc) });
  pushAccount(socket, acc);
  return undefined;
}

/**
 * account:recover { code } (ack) -> { ok, accountId, secret, wallet }
 * Kurtarma Koduyla hesaba girer (Google / Apple kapalıyken de çalışır). Yanlış kod IP hata sayacına yazılır
 * (30 hata / 10 dk -> 5 dk engel); kod 10 hane x 32 karakter olduğundan kaba kuvvetle tahmin edilemez.
 */
function handleAccountRecover(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const ip = socket.data.ip || null;
  if (!p || typeof p !== 'object' || typeof p.code !== 'string') return done({ ok: false, reason: 'invalid_payload' });
  if (ipGuard.isAuthBlocked(ip)) return done({ ok: false, reason: 'rate_limited' });
  const cur = store.get(socket.data.accountId);
  if (cur && accountBusy(cur.id)) return done({ ok: false, reason: 'in_match' });
  const target = store.ownerOfRecovery(p.code);
  if (!target) {
    if (ipGuard.recordAuthFail(ip)) console.warn('[güvenlik] çok sayıda yanlış kurtarma kodu: IP geçici engellendi.');
    return done({ ok: false, reason: 'bad_code' });
  }
  if ((!cur || cur.id !== target.id) && accountBusy(target.id)) return done({ ok: false, reason: 'account_busy' });
  const res = store.recoverAccount(cur, p.code);
  if (!res.ok) return done({ ok: false, reason: res.reason });
  if (cur && cur.id !== res.account.id) leaderboard.builtAt = -Infinity;
  const acc = res.account;
  socket.data.accountId = acc.id;
  console.log('[hesap] kurtarma kodu ile giriş.');
  done({ ok: true, accountId: acc.id, secret: res.secret, wallet: store.wallet(acc) });
  pushAccount(socket, acc);
  return undefined;
}

/** account:logout (ack): soketin hesap bağını çözer (maçtaysa oyuncu ayrılmış sayılır). Hesap SİLİNMEZ. */
function handleAccountLogout(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const id = socket.data.accountId;
  if (id) {
    if (socket.data.roomId) leaveRoom(socket, { explicit: true });
    else evictAccount(id, socket);
    leavePartySafe(id); // Revizyon 94: çıkış yapan hesap lobiden de ayrılır
  }
  socket.data.accountId = null;
  done({ ok: true });
}

/**
 * account:delete { accountId?, secret } (ack): hesabı KALICI siler. Hesap, gizli anahtarıyla yeniden doğrulanır
 * (accountId verilmezse soketin hesabı; yanlış anahtar IP hata sayacına yazılır). Soket henüz 'hello' yapmamış olsa da
 * kimlik bilgisiyle silinebilir. Maçtaysa önce ayrılır; hesabın tüm soketlerinin bağı çözülür; liderlik önbelleği yenilenir.
 */
function handleAccountDelete(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const ip = socket.data.ip || null;
  const given = p && typeof p === 'object' ? p : {};
  const id = typeof given.accountId === 'string' ? given.accountId : socket.data.accountId;
  if (!store.get(id)) return done({ ok: false, reason: 'no_account' });
  if (ipGuard.isAuthBlocked(ip)) return done({ ok: false, reason: 'rate_limited' });
  if (typeof given.secret !== 'string' || !store.authenticate(id, given.secret)) {
    ipGuard.recordAuthFail(ip);
    return done({ ok: false, reason: 'bad_credentials' });
  }
  if (socket.data.roomId && socket.data.accountId === id) leaveRoom(socket, { explicit: true });
  evictAccount(id, socket);
  leavePartySafe(id); // Revizyon 94: silinen hesap lobiden düşer
  const res = store.deleteAccount(id);
  if (!res.ok) return done({ ok: false, reason: res.reason });
  // Revizyon 84 (10-A): klan / sohbet / şikayet / arkadaş izleri de silinir; hesap dosyası iki kez yazılır (.bak da temiz kalsın).
  purgeAccountTraces(store, clans, reports, id);
  clans.flush(); reports.flush();
  store._markDirty(); if (store.persist) store.flush();
  store._markDirty(); if (store.persist) store.flush();
  for (const s of io.sockets.sockets.values()) {
    if (!s.data || s.data.accountId !== id) continue;
    s.data.accountId = null;
    if (s !== socket) s.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'bad_credentials' });
  }
  socket.data.accountId = socket.data.accountId === id ? null : socket.data.accountId;
  leaderboard.builtAt = -Infinity;
  console.log('[hesap] hesap kalıcı silindi.');
  done({ ok: true, backupClean: res.backupClean });
  return undefined;
}

function withAccount(socket, ack, fn) {
  const done = typeof ack === 'function' ? ack : noop;
  const acc = store.get(socket.data.accountId);
  if (!acc) return done({ ok: false, reason: 'no_account' });
  const res = fn(acc) || { ok: true };
  done({ ...res, wallet: store.wallet(acc) });
  if (res.ok) pushAccount(socket, acc);
}

/** leaderboard:get { category:'lp'|'xp' } -> En İyi 100 + kendi sıran (30 sn önbellek, hız sınırlı). */
function handleLeaderboard(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const category = p && typeof p === 'object' ? p.category : undefined;
  const acc = store.get(socket.data.accountId);
  const scope = p && typeof p === 'object' && p.scope ? p.scope : 'world';
  let ctx = null;
  if (acc && scope === 'friends') ctx = { ids: ensureSocial(acc).friends };
  else if (acc && scope === 'clan') { const ids = clans.memberIds(acc); ctx = { ids, inClan: ids.size > 0 }; }
  done(leaderboard.view(category, acc, Date.now(), scope, ctx));
}

// ---------------------------------------------------------------------
// SOSYAL (Revizyon 69): arkadaşlar, klan, davet. Mantık server/social.js'te; burası yalnızca soket köprüsü.
// ---------------------------------------------------------------------
/** Hesabın çevrimiçi (bağlı soketi var) olup olmadığı. */
function isOnline(id) {
  for (const s of io.sockets.sockets.values()) if (s.data && s.data.accountId === id) return true;
  return false;
}

/** Davet ödülü (davet edilen 5. seviyeye gelince): iki tarafın cüzdanı çevrimiçiyse yenilenir. */
function notifyInviteReward(acc) {
  const r = checkInviteReward(store, acc);
  if (!r) return;
  pushAccount(Array.from(io.sockets.sockets.values()).find((s) => s.data && s.data.accountId === acc.id) || '', acc);
  if (r.inviterId) {
    const inv = store.get(r.inviterId);
    const sock = inv && Array.from(io.sockets.sockets.values()).find((s) => s.data && s.data.accountId === inv.id);
    if (sock) { pushAccount(sock, inv); sock.emit('social:invite_reward', { tokens: r.inviter }); }
  }
}

function socialHandler(fn) {
  return (socket, p, ack) => {
    const done = typeof ack === 'function' ? ack : noop;
    const acc = store.get(socket.data.accountId);
    if (!acc) return done({ ok: false, reason: 'no_account' });
    const q = p && typeof p === 'object' ? p : {};
    const res = fn(acc, q, socket) || { ok: true };
    done({ ...res, wallet: store.wallet(acc) });
    if (res.ok) pushAccount(socket, acc);
    return undefined;
  };
}
const handleFriends = socialHandler((acc) => friendsView(store, acc, isOnline));
/** Revizyon B2b-4: karşı tarafın gelen istek sayısı değiştiyse (istek / geri alma / engel) çevrimiçi ise hesap durumu yenilenir. */
function pushAccountTo(accountId) {
  const t = store.get(accountId);
  if (!t) return;
  const sock = Array.from(io.sockets.sockets.values()).find((s) => s.data && s.data.accountId === t.id);
  if (sock) pushAccount(sock, t);
}
const handleFriendAct = socialHandler((acc, q) => {
  const res = friendAction(store, acc, String(q.action || ''), q.key);
  const t = res.ok ? findAccount(store, q.key) : null;
  if (t && res.result === 'sent') {
    const sock = Array.from(io.sockets.sockets.values()).find((s) => s.data && s.data.accountId === t.id);
    if (sock) sock.emit('social:friend_request', {});
  }
  if (t && (res.result === 'sent' || res.result === 'cancelled')) pushAccountTo(t.id);
  return res;
});
const handleClanMine = socialHandler((acc) => clans.mine(acc, isOnline));
const handleClanSearch = socialHandler((acc, q) => clans.search(acc, q));
const handleClanCreate = socialHandler((acc, q) => clans.create(acc, q));
const handleClanJoin = socialHandler((acc, q) => clans.join(acc, String(q.id || '')));
const handleClanAct = socialHandler((acc, q) => clans.act(acc, String(q.action || ''), q.key));
// Revizyon 95: klan haftası (görev / sandık / seviye), sandık alma, haftalık sıralama
const handleClanWeek = socialHandler((acc) => clans.weekView(acc));
const handleClanClaim = socialHandler((acc) => clans.claim(acc));
const handleClanRank = socialHandler((acc, q) => clans.ranking(acc, q));
/** Hafif sosyal işleyici: cüzdan eklemez, hesap durumu yaymaz (sohbet yoklaması 3 sn'de bir gelir). */
function lightHandler(fn) {
  return (socket, p, ack) => {
    const done = typeof ack === 'function' ? ack : noop;
    const acc = store.get(socket.data.accountId);
    if (!acc) return done({ ok: false, reason: 'no_account' });
    return done(fn(acc, p && typeof p === 'object' ? p : {}) || { ok: true });
  };
}
const handleChatList = lightHandler((acc, q) => clans.chatList(acc, Number(q.since) || 0));
const handleChatSend = lightHandler((acc, q) => clans.chatSend(acc, q));
const handleBlock = socialHandler((acc, q) => {
  const a = String(q.action || '');
  if (a === 'mute' || a === 'unmute') return clans.mute(acc, a, q.key);
  const res = blockAction(store, acc, a, q.key);
  if (res.ok && a === 'block') { const t = findAccount(store, q.key); if (t) pushAccountTo(t.id); } // engellenenin bekleyen istek sayısı değişmiş olabilir
  return res;
});
const handleBlocked = socialHandler((acc) => blockedView(store, acc));
const handleReport = socialHandler((acc, q) => {
  const res = reports.report(acc, q.key, String(q.reason || ''), q.note);
  // "Şikayet Et ve Engelle": şikayet zaten verilmişse bile engelleme yine uygulanır
  if (q.block === true && (res.ok || res.reason === 'already_reported')) {
    const b = blockAction(store, acc, 'block', q.key);
    return { ...res, blocked: b.ok || b.reason === 'already_blocked' };
  }
  return res;
});
const handleInvite = socialHandler((acc) => { notifyInviteReward(acc); return inviteView(store, acc); });
const handleInviteRedeem = socialHandler((acc, q) => redeemInvite(store, acc, q.code));

/** player:view { pid } -> başka oyuncunun herkese açık kartı (hesap kimliği yok). */
function handlePlayerView(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const card = leaderboard.playerCard(p && typeof p === 'object' ? p.pid : undefined, store.get(socket.data.accountId));
  if (card) {
    const me = store.get(socket.data.accountId);
    const t = me ? findAccount(store, card.pid) : null;
    card.muted = !!(me && t && clans.isMuted(me, t));
  }
  done(card ? { ok: true, card } : { ok: false, reason: 'not_found' });
}

function handleAccountClaim(socket, p, ack) {
  // Yalnızca YENİ gelir / reklam talepleri kapatılabilir; görev, sezon, günlük giriş, maaş toplama gibi hak edilmiş ödüller etkilenmez
  if (p && p.kind === 'ad_reward' && denyAck(ack, 'ads')) return;
  if (p && p.kind === 'iap' && denyAck(ack, p.productId && /^(starter|weekly|salary|offer)/i.test(String(p.productId)) ? 'offers' : 'shop')) return;
  withAccount(socket, ack, (acc) => store.claim(acc, p, { allowTestPurchases: ALLOW_TEST_PURCHASES }));
}
/** account:rename { name } -> ad doğrulanır, ilk değişiklik ücretsiz, sonrası Jeton; liderlik tablosundaki ad da güncellenir. */
function handleRename(socket, p, ack) {
  withAccount(socket, ack, (acc) => {
    const res = store.setName(acc, p && p.name);
    if (res.ok) recordName(store, acc, res.name);
    return res;
  });
}
function handleBuyFlag(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  withAccount(socket, ack, (acc) => store.buyFlag(acc, p && p.flagId));
}
function handleBuyCosmetic(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  withAccount(socket, ack, (acc) => store.buyCosmetic(acc, p && p.id));
}
function handleBuyCosmeticSet(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  withAccount(socket, ack, (acc) => store.buyCosmeticSet(acc, p && p.setId));
}
function handleBuyEmote(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  withAccount(socket, ack, (acc) => store.buyEmote(acc, p && p.id));
}
function handleBuySeasonPass(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  // Yalnızca bilet SEVİYESİ okunur ('elit' | 'command'); fiyatı ve sezonu sunucu belirler
  const level = p && p.level === 'command' ? 'command' : 'elit';
  withAccount(socket, ack, (acc) => store.buySeasonPass(acc, level));
}
function handleBuyTierSkip(socket, p, ack) {
  if (denyAck(ack, 'shop')) return;
  // Yalnızca kademe SAYISI okunur; fiyatı sunucu belirler
  withAccount(socket, ack, (acc) => store.buyTierSkip(acc, p && Number.isInteger(p.count) ? p.count : 0));
}
function handleBuyArchive(socket, p, ack) {
  if (denyAck(ack, 'offers')) return;
  // Yalnızca ürün KİMLİĞİ okunur; arşivde olup olmadığını ve fiyatı sunucu belirler
  withAccount(socket, ack, (acc) => store.buyArchive(acc, p && typeof p.id === 'string' ? p.id.slice(0, 60) : ''));
}
function handleEquipCosmetic(socket, p, ack) {
  withAccount(socket, ack, (acc) => store.equipCosmetic(acc, p && p.type, p && p.id !== undefined ? p.id : null));
}
function handleEquipFlag(socket, p, ack) {
  withAccount(socket, ack, (acc) => store.equipFlag(acc, p && p.flagId !== undefined ? p.flagId : null));
}

// ---------------------------------------------------------------------
// EYLEM İŞLEYİCİLERİ (istemci SADECE istek yollar; sunucu doğrular)
// ---------------------------------------------------------------------
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function reply(socket, action, result, extra = {}) {
  socket.emit(NET_EVENTS.ACTION_RESULT, { action, ok: !!result.ok, reason: result.reason, ...extra });
}

/** Oyuncunun maçta, canlı ve hız sınırı içinde olduğunu doğrular. */
function actionContext(socket, action) {
  const room = rooms.get(socket.data.roomId);
  if (!room || room.state !== 'playing' || !room.game) {
    reply(socket, action, { ok: false, reason: 'not_in_match' });
    return null;
  }
  const player = room.players.get(socket.id);
  if (!player || !player.connected) {
    reply(socket, action, { ok: false, reason: 'not_in_match' });
    return null;
  }
  const g = room.game;
  if (!g.troops.isAlive(player.ownerId)) {
    reply(socket, action, { ok: false, reason: 'attacker_dead' });
    return null;
  }
  const now = Date.now();
  if (!socket.data.rate || now - socket.data.rate.start >= 1000) {
    socket.data.rate = { start: now, n: 0 };
  }
  if (++socket.data.rate.n > GAME.maxActionsPerSecond) {
    reply(socket, action, { ok: false, reason: 'rate_limited' });
    return null;
  }
  return { room, g, player, owner: player.ownerId };
}

/**
 * Eğitim adımı: yalnızca sunucunun KABUL ettiği gerçek eylemlerden. On bir adım (R89) da görülünce hesap bayrağı
 * hasCompletedTutorial kapanır ve (Revizyon 57) tek seferlik ödül verilir: TUTORIAL.rewardTokens Jeton + rewardXp XP.
 * Önce atlayan hesap bayrağı zaten almıştır: completeTutorial `already_done` döner, ödül VERİLMEZ.
 */
function tutorialNote(ctx, kind) {
  const { room, player } = ctx;
  const t = room.tutorial;
  if (!t || !kind || !player || !t.note(kind)) return;
  io.to(player.id).emit(NET_EVENTS.TUTORIAL_PROGRESS, { done: t.view() });
  if (!t.completionDue) return;
  t.finished = true;
  const acc = store.get(player.accountId);
  if (!acc) return;
  const res = store.completeTutorial(acc);
  if (res.ok) {
    store.addTokens(acc, TUTORIAL.rewardTokens);
    store.addXp(acc, TUTORIAL.rewardXp);
    io.to(player.id).emit(NET_EVENTS.TUTORIAL_COMPLETE, { wallet: store.wallet(acc), reward: { tokens: TUTORIAL.rewardTokens, xp: TUTORIAL.rewardXp } });
    pushAccount(player.id, acc);
  }
}

/**
 * tutorial:skip (ack) - Revizyon 57: eğitim ATLANABİLİR. Hesap bayrağı kapanır (bir daha eğitim odası açılmaz) ama ödül VERİLMEZ
 * (Jeton / XP yok). Yalnızca eğitimi henüz bitirmemiş hesap atlayabilir; ikinci çağrı `already_done` döner.
 * Odada eğitim izleyicisi varsa `skipped` olur: sonradan adım görülse bile bitiş / ödül işlenmez.
 */
function handleTutorialSkip(socket, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const acc = store.get(socket.data.accountId);
  if (!acc) return done({ ok: false, reason: 'no_account' });
  const room = rooms.get(socket.data.roomId);
  if (room && room.tutorial) room.tutorial.skipped = true;
  const res = store.completeTutorial(acc);
  if (!res.ok) return done({ ok: false, reason: res.reason, wallet: store.wallet(acc) });
  pushAccount(socket.id, acc);
  done({ ok: true, skipped: true, wallet: store.wallet(acc) });
}

function handleAttack(socket, p) {
  const ctx = actionContext(socket, 'attack');
  if (!ctx) return;
  if (!p || !isInt(p.target, 0, OWNER_ARRAY_SIZE - 1) || !isValidAttackPercent(p.percent)) {
    return reply(socket, 'attack', { ok: false, reason: 'invalid_payload' });
  }
  // tile: cephenin ilerleyeceği hedef karo (isteğe bağlı; geçersizse yön yok sayılır)
  const tile = isInt(p.tile, 0, ctx.g.map.size - 1) ? p.tile : -1;
  // Revizyon 41: rakip / kabile saldırısı SUNUCUDA da hep evdeki askerin %75'idir (istemci düğmesine güvenilmez);
  // yüzde yalnızca sahipsiz toprakta KARE paketini seçer.
  const percent = p.target === OWNER.NONE ? p.percent : COMBAT_CONFIG.fullAttackPercent;
  const res = ctx.g.combat.launchAttack(ctx.owner, p.target, percent, tile);
  if (res.ok) {
    ctx.g.ledger.note(ctx.owner, 'attack');
    tutorialNote(ctx, stepForAttack(p.target, OWNER.NONE));
  }
  reply(socket, 'attack', res, { attackId: res.attackId ?? null });
}

function handleNaval(socket, p) {
  const ctx = actionContext(socket, 'naval');
  if (!ctx) return;
  const size = ctx.g.map.size;
  if (!p || !isInt(p.portTile, 0, size - 1) || !isInt(p.destTile, 0, size - 1) ||
      !isValidAttackPercent(p.percent)) {
    return reply(socket, 'naval', { ok: false, reason: 'invalid_payload' });
  }
  const map = ctx.g.map;
  if (map.owner[p.portTile] !== ctx.owner || map.building[p.portTile] !== BUILDING_CODE.PORT) {
    return reply(socket, 'naval', { ok: false, reason: 'no_port' });
  }
  const navalPercent = map.owner[p.destTile] === OWNER.NONE ? p.percent : COMBAT_CONFIG.fullAttackPercent; // Revizyon 41
  const res = ctx.g.combat.launchNavalInvasion(ctx.owner, p.portTile, p.destTile, navalPercent);
  if (res.ok) ctx.g.ledger.note(ctx.owner, 'naval');
  reply(socket, 'naval', res);
}

/** Liman'a savaş gemisi (gümrük) konuşlandır: altın düşer, en çok sahip başına 2 / liman başına 1. */
function handleWarship(socket, p) {
  const ctx = actionContext(socket, 'warship');
  if (!ctx) return;
  const size = ctx.g.map.size;
  // Revizyon 41: İNŞA menüsünden gelen istek `stationTile` (limana yakın deniz karosu) taşır; eski istek yalnızca `portTile`.
  const hasStation = p && p.stationTile !== undefined && p.stationTile !== null;
  if (!p || (hasStation ? !isInt(p.stationTile, 0, size - 1) : !isInt(p.portTile, 0, size - 1))) {
    return reply(socket, 'warship', { ok: false, reason: 'invalid_payload' });
  }
  const res = ctx.g.trade.commissionWarship(ctx.owner, hasStation ? -1 : p.portTile, hasStation ? p.stationTile : -1);
  if (res.ok) { ctx.g.ledger.note(ctx.owner, 'warship'); tutorialNote(ctx, 'ship'); }
  reply(socket, 'warship', res, res.ok ? { gold: Math.floor(ctx.g.economy.getGold(ctx.owner)), cost: res.cost } : {});
}

function handleBuild(socket, p) {
  const ctx = actionContext(socket, 'build');
  if (!ctx) return;
  const { g, owner } = ctx;
  if (!p || !isInt(p.tile, 0, g.map.size - 1) || typeof p.building !== 'string') {
    return reply(socket, 'build', { ok: false, reason: 'invalid_payload' });
  }
  const def = Object.prototype.hasOwnProperty.call(BUILDINGS, p.building) ? BUILDINGS[p.building] : null;
  if (!def) return reply(socket, 'build', { ok: false, reason: 'unknown_building' });

  // p.tile = tıklanan / bırakılan (merkez) karo; tüm kaplama alanı (2x2, 3x3, 5x5) doğrulanır:
  // kara, sahiplik, doluluk, harabe (krater), kıyı (Liman)
  // İNŞA (Revizyon 29): doğrulama + fiyat merdiveni (iskeleler dahil) + altın + iskele yerleşimi tek yerde (Economy.startBuild).
  // Bina anında bitmez: süre dolana kadar iskele (savunmasız, getirisiz); en çok 3 eşzamanlı inşa.
  const res = g.economy.startBuild(owner, p.building, p.tile);
  if (!res.ok) return reply(socket, 'build', res, res.cost !== undefined ? { cost: res.cost } : {});
  // Sonraki tick'te world:delta ile gider (kök karo + kod | yığın | iskele sayısı); süre olayı build:start ile gider.
  g.ledger.note(owner, 'build');
  // Eğitim adımı: bina TAMAMEN bitince (build:done, aşağıda sunucu tick'inde) sayılır; iskele sayılmaz.
  // Anında biten inşa (VANTAGE_BUILD_SCALE=0, yalnızca test) için hemen sayılır.
  if (res.instant && ctx.room.tutorial) for (const step of ctx.room.tutorial.buildSteps(p.building, res.root)) tutorialNote(ctx, step);
  reply(socket, 'build', { ok: true }, {
    gold: Math.floor(g.economy.getGold(owner)), root: res.root, cost: res.cost, stacked: !!res.stacked, count: res.count,
    constructionId: res.id ?? null, endAt: res.endAt, durationMs: res.durationMs,
  });
}

/** İNŞAYI İPTAL ET: iskele kalkar, altının %50'si iade edilir (sahiplik sunucuda doğrulanır). */
function handleCancelBuild(socket, p) {
  const ctx = actionContext(socket, 'cancelBuild');
  if (!ctx) return;
  const { g, owner } = ctx;
  if (!p || !isInt(p.id, 1, 0x7fffffff)) return reply(socket, 'cancelBuild', { ok: false, reason: 'invalid_payload' });
  const res = g.economy.cancelBuild(owner, p.id);
  if (!res.ok) return reply(socket, 'cancelBuild', res);
  g.ledger.note(owner, 'demolish'); // eylem sayılır (AFK koruması); "inşa" sayacına eklenmez
  reply(socket, 'cancelBuild', { ok: true }, {
    root: res.root, building: res.building, refund: res.refund, gold: Math.floor(g.economy.getGold(owner)),
  });
}

/** "YIK": kendi yığınından BİR bina kaldırır (Revizyon 27). Sahiplik sunucuda doğrulanır; iade yoktur. */
function handleDemolish(socket, p) {
  const ctx = actionContext(socket, 'demolish');
  if (!ctx) return;
  const { g, owner } = ctx;
  if (!p || !isInt(p.tile, 0, g.map.size - 1)) {
    return reply(socket, 'demolish', { ok: false, reason: 'invalid_payload' });
  }
  const res = g.economy.demolish(owner, p.tile);
  if (!res.ok) return reply(socket, 'demolish', res);
  g.ledger.note(owner, 'demolish'); // eylem sayılır (AFK koruması); "inşa" sayacına eklenmez
  reply(socket, 'demolish', { ok: true }, {
    root: res.root, remaining: res.remaining, building: res.id,
    gold: Math.floor(g.economy.getGold(owner)),
  });
}

/**
 * action:emote { id } -> Askeri İşaret. Sunucu: kimlik + sahiplik + 8 sn bekleme (oyun zamanı).
 * Alıcılar: gönderen + sınır komşuları + gönderenin toprağını kamerasında görenler (server/eventFilter.js).
 * İşaret bir "eylem" SAYILMAZ (ledger.note yok): AFK koruması işaretle atlatılamaz.
 */
function handleEmote(socket, p) {
  const ctx = actionContext(socket, 'emote');
  if (!ctx) return;
  const { room, g, owner, player } = ctx;
  const acc = store.get(player.accountId);
  const res = g.emotes.tryUse(owner, p && p.id, acc ? acc.ownedEmotes : [], g.combat.time);
  if (!res.ok) return reply(socket, 'emote', res, res.leftMs !== undefined ? { leftMs: res.leftMs } : {});
  const humans = [];
  for (const q of room.players.values()) if (!q.isAI && q.connected) humans.push(q);
  const targets = g.emotes.recipients(g.map, owner, humans.map((q) => q.ownerId));
  for (const q of humans) {
    if (targets.includes(q.ownerId)) io.to(q.id).emit(NET_EVENTS.EMOTE_SHOW, { from: owner, id: res.id });
  }
  reply(socket, 'emote', { ok: true }, { id: res.id, cooldownMs: EMOTE_COOLDOWN_MS });
}

/** view:report { x0,y0,x1,y1 } -> bu oyuncunun kamera kutusu (sadece insan oyuncu; sunucu doğrular + kırpar). */
function handleViewReport(socket, p) {
  const room = rooms.get(socket.data.roomId);
  if (!room || room.state !== 'playing' || !room.game) return;
  const player = room.players.get(socket.id);
  if (!player || player.isAI) return;
  room.game.emotes.setView(player.ownerId, p);
}

function handleAlliance(socket, p) {
  const ctx = actionContext(socket, 'alliance');
  if (!ctx) return;
  if (!p || !isInt(p.other, 1, OWNER_ARRAY_SIZE - 1) || p.other === ctx.owner) {
    return reply(socket, 'alliance', { ok: false, reason: 'invalid_payload' });
  }
  const c = ctx.g.combat;
  let res;
  switch (p.op) {
    case 'propose': res = c.proposeAlliance(ctx.owner, p.other); break;
    case 'accept': res = c.acceptAlliance(ctx.owner, p.other); break;
    case 'reject': res = c.rejectAlliance(ctx.owner, p.other); break;
    case 'break': res = c.breakAlliance(ctx.owner, p.other); break;
    default: res = { ok: false, reason: 'invalid_payload' };
  }
  reply(socket, 'alliance', res || { ok: true });
}

function handleRetreat(socket, p) {
  const ctx = actionContext(socket, 'retreat');
  if (!ctx) return;
  if (!p || !isInt(p.attackId, 1, 0x7fffffff)) {
    return reply(socket, 'retreat', { ok: false, reason: 'invalid_payload' });
  }
  reply(socket, 'retreat', ctx.g.combat.retreat(ctx.owner, p.attackId));
}

function handleBomb(socket, p) {
  const ctx = actionContext(socket, 'bomb');
  if (!ctx) return;
  if (!LIVE.isOn('bombs')) return reply(socket, 'bomb', { ok: false, reason: 'feature_disabled', flag: 'bombs' }); // yalnızca YENİ bomba; havadakiler sürer
  const { g, owner, player } = ctx;
  const acc = store.get(player.accountId);
  const def = p && typeof p.bomb === 'string' && Object.prototype.hasOwnProperty.call(BOMBS, p.bomb)
    ? BOMBS[p.bomb] : null;
  if (!def) return reply(socket, 'bomb', { ok: false, reason: 'unknown_bomb' });
  if (!isInt(p.tile, 0, g.map.size - 1)) return reply(socket, 'bomb', { ok: false, reason: 'invalid_tile' });
  if (p.payWith !== 'gold' && p.payWith !== 'tokens') {
    return reply(socket, 'bomb', { ok: false, reason: 'invalid_payment' });
  }
  // Ödeme gücü önce kontrol edilir; tahsilat başarılı fırlatmadan SONRA yapılır.
  if (p.payWith === 'gold' && !g.economy.canAfford(owner, def.goldCost)) {
    return reply(socket, 'bomb', { ok: false, reason: 'not_enough_gold' });
  }
  if (p.payWith === 'tokens' && (!acc || acc.tokens < def.tokenCost)) {
    return reply(socket, 'bomb', { ok: false, reason: 'not_enough_tokens' });
  }
  const res = g.combat.launchBomb(owner, p.bomb, p.tile);
  if (!res.ok) return reply(socket, 'bomb', res);
  g.ledger.note(owner, 'bomb');
  tutorialNote(ctx, 'bomb'); // eğitim: bomba fırlatıldı (Revizyon 89)

  let tokensSpent = 0;
  if (p.payWith === 'gold') g.economy.spend(owner, def.goldCost);
  else if (store.spendTokens(acc, def.tokenCost)) tokensSpent = def.tokenCost; // sunucu defteri
  reply(socket, 'bomb', { ok: true }, {
    tokensSpent,
    gold: Math.floor(g.economy.getGold(owner)),
    tokens: acc ? acc.tokens : 0,
    arriveAt: res.arriveAt,
  });
  if (tokensSpent && acc) pushAccount(socket, acc);
}

// ---------------------------------------------------------------------
// LOBİ / BİRLİKTE OYUN (Revizyon 94): mantık server/party.js; burası soket köprüsü + oda yeri ayırma.
//   Lider BAŞLAT -> sunucu odada üyeler için yer AYIRIR (rezervasyon) -> üyelere PARTY_GO -> üyeler normal LOBBY_JOIN ile (partyId) girer.
//   Otomatik ittifak YOK, doğuş normal. Özel maç: ödülsüz özel oda (XP / LP / görev / klan puanı yok).
// ---------------------------------------------------------------------
const parties = new PartyStore({
  info: (id) => {
    const a = store.get(id);
    if (!a) return null;
    return {
      pid: publicId(a), name: nameOf(a), rankIndex: getRankFromXP(Number(a.xp) || 0).rankIndex, lp: Number(a.lp) || 0,
      ranked: rankedAccess(a), tutorialDue: TUTORIAL_ENABLED && !!store.tutorialDue(a),
    };
  },
  isOnline,
  inRoom: (id) => accountRoom.has(id),
  areFriends: (x, y) => { const a = store.get(x); const b = store.get(y); return !!a && !!b && relationOf(a, b) === 'friend'; },
  blocked: (x, y) => { const a = store.get(x); const b = store.get(y); return !!a && !!b && isBlockedBetween(a, b); },
});

/** Aynı lobiden bu odada kaç insan var (kendisi dahil); lobi dışı oyuncu için 0. */
function partyMatesOf(room, p) {
  if (!p || !p.partyId) return 0;
  let n = 0;
  for (const q of room.players.values()) if (!q.isAI && q.partyId === p.partyId) n++;
  return n;
}

/** Hesapların bağlı soketlerine güncel lobi görünümünü yollar. */
function pushParty(ids) {
  const want = new Set(ids || []);
  if (want.size === 0) return;
  for (const s of io.sockets.sockets.values()) {
    const id = s.data && s.data.accountId;
    if (id && want.has(id)) s.emit(NET_EVENTS.PARTY_STATE, parties.viewFor(id));
  }
}

function leavePartySafe(id) {
  try { pushParty(parties.leave(id).touched.concat([id])); } catch (err) { console.error('[lobi] ayrılma hatası:', err); }
}

/** Ayırma süresi dolan / iptal olan oda yerini bırakır; kimse girmemiş boş oda silinir. */
function releaseReservation({ partyId, roomId }) {
  const room = roomId ? rooms.get(roomId) : null;
  if (!room) return;
  room.reserved.delete(partyId);
  if (room.state === 'lobby' && humanCount(room) === 0 && reservedIn(room) === 0) destroyRoom(room);
}

/** Bakım / kapalı özellik: lobiden de başlatılamaz. */
function partyLiveBlock(party) {
  if (!party) return null;
  if (LIVE.isMaintenance()) return 'maintenance';
  if (party.mode === 'ranked' && !LIVE.isOn('ranked')) return 'feature_disabled';
  return null;
}

/** Oda sınırı: lobi için açık oda da yok, yeni oda da açılamıyorsa 'server_busy' (aksi null). */
function partyBusyBlock(party) {
  if (!party) return null;
  const joinable = party.mode === 'custom' ? null : findOpenLobby(party.mode, party.members.size);
  return joinable || canCreateRoom(false) ? null : 'server_busy';
}

/** Lider başlattı: oda seç / kur, yer ayır, üyelere PARTY_GO yolla. */
function launchParty(go) {
  const n = go.members.length;
  const room = go.mode === 'custom'
    ? createRoom('casual', { custom: { ...go.custom } })
    : (findOpenLobby(go.mode, n) || createRoom(go.mode));
  room.reserved.set(go.partyId, { n, until: Date.now() + PARTY_RULES.reserveTtlMs });
  if (room.custom) room.expect = new Set(go.members);
  parties.setRoom(go.partyId, room.id);
  const want = new Set(go.members);
  for (const s of io.sockets.sockets.values()) {
    const id = s.data && s.data.accountId;
    if (id && want.has(id)) s.emit(NET_EVENTS.PARTY_GO, { partyId: go.partyId, mode: go.mode });
  }
}

/** party:act { action, ... } (ack): lobi işlemleri. Cevap: { ok, reason?, names?, max?, excess?, party, invites }. */
function handleParty(socket, p, ack) {
  const done = typeof ack === 'function' ? ack : noop;
  const acc = store.get(socket.data.accountId);
  if (!acc) return done({ ok: false, reason: 'no_account', party: null, invites: [] });
  const q = p && typeof p === 'object' ? p : {};
  const action = typeof q.action === 'string' ? q.action : '';
  const target = () => { const t = typeof q.key === 'string' ? findAccount(store, q.key) : null; return t ? t.id : null; };
  const wasOffline = parties.setOnline(acc.id, true);
  let res;
  switch (action) {
    case 'sync': res = { ok: true, touched: [] }; break;
    case 'create': res = parties.create(acc.id); break;
    case 'invite': { const t = target(); res = t ? parties.invite(acc.id, t) : { ok: false, reason: 'not_found', touched: [] }; break; }
    case 'respond': res = parties.respond(acc.id, String(q.partyId || ''), q.accept === true); break;
    case 'join_code':
      res = limiter.hit(`party_code|a:${acc.id}`, 10, 60_000, Date.now())
        ? parties.joinCode(acc.id, q.code) : { ok: false, reason: 'rate_limited', touched: [] };
      break;
    case 'leave': res = parties.leave(acc.id); break;
    case 'kick': { const t = target(); res = t ? parties.kick(acc.id, t) : { ok: false, reason: 'not_member', touched: [] }; break; }
    case 'leader': { const t = target(); res = t ? parties.makeLeader(acc.id, t) : { ok: false, reason: 'not_member', touched: [] }; break; }
    case 'mode': res = parties.setMode(acc.id, String(q.mode || '')); break;
    case 'custom': res = parties.setCustom(acc.id, { capacity: q.capacity, ai: q.ai }); break;
    case 'ready': case 'start': {
      const cur = parties.partyOf(acc.id);
      const blk = action === 'start' || (cur && cur.state === 'check') ? partyLiveBlock(cur) : null;
      if (blk) { res = { ok: false, reason: blk, touched: [] }; break; }
      // Revizyon B1: oda sınırı dolu ve katılınacak açık lobi yoksa lobi başlatılmaz (GO üretilmeden önce)
      const busy = action === 'start' || (cur && cur.state === 'check') ? partyBusyBlock(cur) : null;
      if (busy) { res = { ok: false, reason: busy, touched: [] }; break; }
      res = action === 'start' ? parties.start(acc.id) : parties.setReady(acc.id, q.ready === true);
      break;
    }
    default: res = { ok: false, reason: 'bad_action', touched: [] };
  }
  if (res.go) {
    try { launchParty(res.go); } catch (err) {
      console.error('[lobi] başlatma hatası:', err);
      res = { ok: false, reason: 'start_failed', touched: res.touched };
    }
  }
  pushParty([...(res.touched || []), ...(wasOffline.touched || [])]);
  return done({
    ok: !!res.ok, reason: res.reason, names: res.names, max: res.max, excess: res.excess,
    ...parties.viewFor(acc.id),
  });
}

// Lobi süreleri (davet, hazır onayı, yer ayırma, çevrimdışı üye): saniyede bir
setInterval(() => {
  try {
    const r = parties.tick();
    for (const rel of r.releases) releaseReservation(rel);
    if (r.touched.length) pushParty(r.touched);
  } catch (err) {
    console.error('[lobi] süre işleme hatası:', err);
  }
}, 1000).unref?.();

// ---------------------------------------------------------------------
// SOCKET BAĞLANTILARI
// ---------------------------------------------------------------------
/** Hız sınırına takılan isteğe, olay türüne uygun bir ret yanıtı döner. */
/** net:ping (ack): canlılık sorgusu. İstemci uygulama ön plana dönünce yollar; 2 sn içinde cevap yoksa soketi yeniler. */
function handlePing(ack) {
  if (typeof ack === 'function') ack({ ok: true, t: Date.now() });
}

function rejectLimited(socket, event, args) {
  const ack = args.find((a) => typeof a === 'function');
  if (ack) return ack({ ok: false, reason: 'rate_limited' });
  if (event === NET_EVENTS.ACCOUNT_HELLO) socket.emit(NET_EVENTS.ACCOUNT_STATE, { ok: false, reason: 'rate_limited' });
  else if (event === NET_EVENTS.LOBBY_JOIN) socket.emit(NET_EVENTS.LOBBY_ERROR, { code: 'rate_limited', message: 'Çok hızlı deneme yapıldı, biraz beklenmeli.' });
  else if (event === NET_EVENTS.SESSION_RESUME) socket.emit(NET_EVENTS.SESSION_REJECTED, { reason: 'rate_limited' });
  return undefined;
}

/**
 * Bu olay şimdi işlenebilir mi? Önce bağlantı seli (her tür olay), sonra olaya özgü sınır.
 * @returns {'ok'|'limited'|'flood'}
 */
function checkEventRate(socket, event, now = Date.now()) {
  if (FLOOD_PER_SEC > 0) {
    const f = socket.data.flood;
    if (!f || now - f.start >= 1000) socket.data.flood = { start: now, n: 1 };
    else if (++f.n > FLOOD_PER_SEC) return 'flood';
  }
  const rule = EVENT_LIMITS[event];
  if (!rule) return 'ok';
  const who = rule.scope === 'account' && socket.data.accountId ? `a:${socket.data.accountId}` : `s:${socket.id}`;
  return limiter.hit(`${event}|${who}`, rule.max, rule.windowMs, now) ? 'ok' : 'limited';
}

io.on('connection', (socket) => {
  console.log(`Bağlandı: ${socket.id}`);
  socket.data.ip = getClientIp(socket, TRUST_PROXY_HOPS);
  if (process.env.VANTAGE_LOG_IP === '1' && socket.handshake) {
    console.log(`[ip-doğrulama] address=${socket.handshake.address} xff=${socket.handshake.headers && socket.handshake.headers['x-forwarded-for']} -> kullanılan=${socket.data.ip || 'yok (özel / bilinmeyen adres: IP sınırı uygulanmaz)'}`);
  }

  // Her işleyici korumalı: kötü niyetli / bozuk bir paket tek bağlantıyı etkiler, sunucuyu düşüremez.
  const on = (event, fn) => {
    socket.on(event, (...args) => {
      const rate = checkEventRate(socket, event);
      if (rate === 'flood') {
        if (!socket.data.floodWarned) {
          socket.data.floodWarned = true;
          console.warn(`[güvenlik] [${socket.id}] olay seli: bağlantı kesiliyor.`);
          if (typeof socket.disconnect === 'function') socket.disconnect(true);
        }
        return;
      }
      if (rate === 'limited') {
        rejectLimited(socket, event, args);
        return;
      }
      try {
        fn(...args);
      } catch (err) {
        console.error(`[${socket.id}] '${event}' işleyici hatası:`, err);
      }
    });
  };

  on(NET_EVENTS.LOBBY_JOIN, (payload) => joinLobby(socket, payload));
  on(NET_EVENTS.LOBBY_LEAVE, () => {
    if (socket.data.roomId) { leaveRoom(socket, { explicit: true }); return; }
    // Bu soket bir odada değil ama hesabın eski oturumu kalmış olabilir (soket kopukken AYRIL denmişti)
    if (socket.data.accountId) evictAccount(socket.data.accountId, socket);
  });
  on(NET_EVENTS.ACCOUNT_HELLO, (p) => handleAccountHello(socket, p));
  on(NET_EVENTS.ACCOUNT_CLAIM, (p, ack) => handleAccountClaim(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_LINK, (p, ack) => handleAccountLink(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_RECOVERY_CREATE, (p, ack) => handleRecoveryCreate(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.ACCOUNT_RECOVER, (p, ack) => handleAccountRecover(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_LOGOUT, (p, ack) => handleAccountLogout(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.ACCOUNT_DELETE, (p, ack) => handleAccountDelete(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.LEADERBOARD_GET, (p, ack) => handleLeaderboard(socket, p, ack));
  on(NET_EVENTS.PLAYER_VIEW, (p, ack) => handlePlayerView(socket, p, ack));
  on(NET_EVENTS.SOCIAL_FRIENDS, (p, ack) => handleFriends(socket, p, ack));
  on(NET_EVENTS.SOCIAL_FRIEND_ACT, (p, ack) => handleFriendAct(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_MINE, (p, ack) => handleClanMine(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_SEARCH, (p, ack) => handleClanSearch(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_CREATE, (p, ack) => handleClanCreate(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_JOIN, (p, ack) => handleClanJoin(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_ACT, (p, ack) => handleClanAct(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_WEEK, (p, ack) => handleClanWeek(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_CLAIM, (p, ack) => handleClanClaim(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CLAN_RANK, (p, ack) => handleClanRank(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CHAT_LIST, (p, ack) => handleChatList(socket, p, ack));
  on(NET_EVENTS.SOCIAL_CHAT_SEND, (p, ack) => handleChatSend(socket, p, ack));
  on(NET_EVENTS.SOCIAL_BLOCK, (p, ack) => handleBlock(socket, p, ack));
  on(NET_EVENTS.SOCIAL_BLOCKED, (p, ack) => handleBlocked(socket, p, ack));
  on(NET_EVENTS.SOCIAL_REPORT, (p, ack) => handleReport(socket, p, ack));
  on(NET_EVENTS.SOCIAL_INVITE, (p, ack) => handleInvite(socket, p, ack));
  on(NET_EVENTS.SOCIAL_INVITE_REDEEM, (p, ack) => handleInviteRedeem(socket, p, ack));
  on(NET_EVENTS.PARTY_ACT, (p, ack) => handleParty(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_RENAME, (p, ack) => handleRename(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_BUY_FLAG, (p, ack) => handleBuyFlag(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_EQUIP_FLAG, (p, ack) => handleEquipFlag(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_BUY_COSMETIC, (p, ack) => handleBuyCosmetic(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_EQUIP_COSMETIC, (p, ack) => handleEquipCosmetic(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_BUY_COSMETIC_SET, (p, ack) => handleBuyCosmeticSet(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_BUY_EMOTE, (p, ack) => handleBuyEmote(socket, p, ack));
  on(NET_EVENTS.ACCOUNT_BUY_SEASON_PASS, (p, ack) => handleBuySeasonPass(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.ACCOUNT_BUY_TIER_SKIP, (p, ack) => handleBuyTierSkip(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.ACCOUNT_BUY_ARCHIVE, (p, ack) => handleBuyArchive(socket, p, typeof p === 'function' ? p : ack));
  on(NET_EVENTS.TUTORIAL_SKIP, (_p, ack) => handleTutorialSkip(socket, typeof _p === 'function' ? _p : ack));
  on(NET_EVENTS.SESSION_RESUME, (p) => resumeSession(socket, p));
  on(NET_EVENTS.NET_PING, (p, ack) => handlePing(typeof p === 'function' ? p : ack));

  on(NET_EVENTS.ACTION_ATTACK, (p) => handleAttack(socket, p));
  on(NET_EVENTS.ACTION_NAVAL, (p) => handleNaval(socket, p));
  on(NET_EVENTS.ACTION_WARSHIP, (p) => handleWarship(socket, p));
  on(NET_EVENTS.ACTION_BUILD, (p) => handleBuild(socket, p));
  on(NET_EVENTS.ACTION_DEMOLISH, (p) => handleDemolish(socket, p));
  on(NET_EVENTS.ACTION_CANCEL_BUILD, (p) => handleCancelBuild(socket, p));
  on(NET_EVENTS.ACTION_EMOTE, (p) => handleEmote(socket, p));
  on(NET_EVENTS.VIEW_REPORT, (p) => handleViewReport(socket, p));
  on(NET_EVENTS.ACTION_ALLIANCE, (p) => handleAlliance(socket, p));
  on(NET_EVENTS.ACTION_RETREAT, (p) => handleRetreat(socket, p));
  on(NET_EVENTS.ACTION_BOMB, (p) => handleBomb(socket, p));

  socket.on('disconnect', (reason) => {
    try {
      const la = store.get(socket.data.accountId);
      if (la) {
        ensureSocial(la); la.lastSeenAt = Date.now(); store._markDirty();
        // Susturmalar OTURUMLUKTUR: hesabın son bağlantısı kopunca silinir
        let other = false;
        for (const s of io.sockets.sockets.values()) if (s !== socket && s.data && s.data.accountId === la.id) other = true;
        if (!other) { clans.clearMutes(la.id); pushParty(parties.setOnline(la.id, false).touched); } // Revizyon 94: lobi üyesi çevrimdışı (60 sn sonra düşer)
      }
    } catch (_) { /* son görülme süs */ }
    try {
      leaveRoom(socket);
    } catch (err) {
      console.error(`[${socket.id}] ayrılma hatası:`, err);
    }
    healthMon.noteDrop(reason);
    console.log(`Ayrıldı: ${socket.id} (${reason || 'bilinmiyor'})`);
  });
  healthMon.noteConnect();
});


// ---------------------------------------------------------------------
// SAĞLIK İZLEME (Revizyon 37): "bağlantı kopuyor / yeniden bağlanıyor" şikayetlerinin sebebini günlükten okumak için.
//   - Olay döngüsü gecikmesi: 500 ms'lik bir sayaç gecikirse sunucu o sürede KİLİTLENMİŞ demektir (ağır hesap,
//     yavaş işlemci). 700 ms üstü gecikme tek satırla yazılır ([sağlık] olay döngüsü X ms donmuş).
//   - Dakikalık özet: kaç bağlantı açıldı / koptu ve kopma sebepleri (ping timeout = sunucu donması veya ağ,
//     transport close = ağ / vekil, transport error, server namespace disconnect = sunucu kopardı, ...).
// ---------------------------------------------------------------------
export const healthMon = {
  connects: 0,
  drops: 0,
  reasons: new Map(),
  worstLagMs: 0,
  noteConnect() { this.connects++; },
  noteDrop(reason) {
    this.drops++;
    const r = String(reason || 'bilinmiyor');
    this.reasons.set(r, (this.reasons.get(r) || 0) + 1);
  },
  noteLag(ms) { if (ms > this.worstLagMs) this.worstLagMs = ms; },
  /** Dakikalık özet satırı (hiçbir olay yoksa null). Sayaçları sıfırlar. */
  summary() {
    if (!this.connects && !this.drops && this.worstLagMs < 700) return null;
    const why = [...this.reasons.entries()].map(([k, v]) => `${k}=${v}`).join(' ') || '-';
    const line = `[sağlık] son 60 sn: ${this.connects} bağlantı, ${this.drops} kopma (${why}), en kötü olay döngüsü gecikmesi ${Math.round(this.worstLagMs)} ms, oda ${rooms.size}`;
    this.connects = 0; this.drops = 0; this.reasons.clear(); this.worstLagMs = 0;
    return line;
  },
};
{
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const lag = now - last - 500;
    last = now;
    if (lag > 700) {
      healthMon.noteLag(lag);
      console.warn(`[sağlık] olay döngüsü ${Math.round(lag)} ms donmuş (bağlantılar bu sürede kopabilir).`);
    }
  }, 500).unref?.();
  setInterval(() => {
    const line = healthMon.summary();
    if (line) console.log(line);
  }, 60_000).unref?.();
}

// ---------------------------------------------------------------------
// ODA YEDEĞİ (server/roomSnapshot.js)
//   VANTAGE_SNAPSHOTS=0     : yedeği kapatır
//   VANTAGE_SNAPSHOT_MS     : yedek aralığı (varsayılan 10 sn)
// ---------------------------------------------------------------------
const SNAPSHOTS_ENABLED = process.env.VANTAGE_SNAPSHOTS !== '0' && store.persist;
const snapshotStore = new SnapshotStore({
  filePath: path.join(DATA_DIR, 'rooms.json'),
  persist: SNAPSHOTS_ENABLED,
});

/** Oynanmakta olan tüm maçların yedeğini diske yazar. */
function persistSnapshots() {
  if (!SNAPSHOTS_ENABLED) return false;
  const now = Date.now();
  const list = [];
  for (const room of rooms.values()) {
    if (room.state !== 'playing' || !room.game || room.tutorial) continue; // eğitim odası yedeklenmez (özel, tek insanlı)
    try {
      list.push(captureRoom(room, now));
    } catch (err) {
      console.error(`[${room.id}] oda yedeği alınamadı:`, err);
    }
  }
  return snapshotStore.write(list, now);
}

/**
 * Yedekten bir maçı geri kurar. Oyuncular bağlı DEĞİL sayılır: `session:resume` ile dönerler; dönmeyenin
 * toprağını geri yükleme süresi (restoreGraceMs) dolunca Aktif AI Komutan devralır.
 * @returns {{room:object, info:object}|null}
 */
function restoreRoom(snap, now = Date.now()) {
  if (!isRestorable(snap, now)) return null;
  const meta = snap.room;
  if (rooms.has(meta.id)) return null;
  // Geri dönebilecek insan yoksa (hepsi bilerek ayrılmış) maçı diriltmenin anlamı yok
  if (!meta.players.some((p) => p && !p.isAI && !p.left)) return null;

  const g = wrapGame(buildGameSystems((Math.random() * 0xffffffff) >>> 0, { mode: meta.mode === 'ranked' ? 'ranked' : 'casual' }));
  const info = applyGame(g, snap.game);
  g.lastTickAt = now;

  /** @type {Room} */
  const room = {
    id: meta.id,
    mode: meta.mode === 'ranked' ? 'ranked' : 'casual',
    placements: new Map(Array.isArray(meta.placements) ? meta.placements : []),
    state: 'playing',
    players: new Map(),
    countdown: 0,
    lobbyInterval: null,
    startedAt: meta.startedAt,
    game: g,
  };
  for (const sp of meta.players) {
    if (!sp || typeof sp.id !== 'string') continue;
    room.players.set(sp.id, { ...sp, connected: !!sp.isAI, graceTimer: null });
  }
  rooms.set(room.id, room);
  for (const p of room.players.values()) {
    if (p.isAI || p.left || p.adopted) continue;
    accountRoom.set(p.accountId, room.id);
    startGrace(room, p, SNAPSHOT.restoreGraceMs);
  }
  startGameLoop(room);
  return { room, info };
}

/** Sunucu açılışında dosyadaki taze yedekleri geri yükler. Geri yüklenen oda sayısını döndürür. */
function restoreRooms() {
  let n = 0;
  for (const snap of snapshotStore.read()) {
    try {
      const r = restoreRoom(snap);
      if (!r) continue;
      n++;
      console.log(
        `[${r.room.id}] Yedekten geri yüklendi: ${Math.round(r.info.elapsedMs / 1000)} sn oynanmış, ` +
        `${r.room.players.size} oyuncu, ${r.info.restoredAttacks} saldırı sürüyor, ` +
        `${r.info.refundedAttacks} saldırı askerleriyle iade edildi.`
      );
    } catch (err) {
      console.error('[yedek] oda geri yüklenemedi:', err);
    }
  }
  return n;
}

// Test erişimi (sahte soket testleri)
export const _rooms = rooms;
export const _limits = Object.freeze({ maxRooms: MAX_ROOMS, maxTutorialRooms: MAX_TUTORIAL_ROOMS }); // Revizyon B1 (test)
export const _store = store;
export const _ipGuard = ipGuard;
export const _limiter = limiter;
export const _persistSnapshots = persistSnapshots;
export const _crashGuard = crashGuard;
export const _sweepRooms = sweepRooms;
export const _accountRoom = accountRoom;
export const _clans = clans;
export const _parties = parties;
export const _settleMatch = settleMatch;
export const _destroyRoom = destroyRoom;
export const _fillWithAI = fillWithAI;
export const _roomHasNewcomer = roomHasNewcomer; // test kancası (Revizyon B2a)
export const _restoreRooms = restoreRooms;

// ---------------------------------------------------------------------
// BAŞLAT
// ---------------------------------------------------------------------
/** Tüm kalıcı verileri diske yazar. Her adım ayrı korunur: biri hata verse bile diğerleri yazılır. */
function persistAll() {
  const steps = [
    ['oda yedeği', () => persistSnapshots()],
    ['IP kayıtları', () => ipGuard.flush()],
    ['hesaplar', () => store.flush()],
    ['klanlar', () => clans.flush()],
    ['şikayetler', () => reports.flush()],
  ];
  for (const [what, fn] of steps) {
    try {
      fn();
    } catch (err) {
      console.error(`[kapanış] ${what} yazılamadı:`, err);
    }
  }
}

function shutdown() {
  persistAll(); // güvenli kapanış: anlık yedek (kayıp ~0)
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
// nodemon (npm run dev:server) bir dosya kaydedilince SIGUSR2 gönderir: yedek al, sonra nodemon'un kapatmasına izin ver
process.once('SIGUSR2', () => {
  persistAll();
  process.kill(process.pid, 'SIGUSR2');
});

// Süresi dolan hız sınırı / IP kayıtlarını temizle (bellek sızıntısı olmasın)
setInterval(() => {
  try {
    limiter.sweep();
    ipGuard.sweep();
    sweepRooms(); // zombi oda / sahipsiz hesap kilidi güvenlik süpürmesi
  } catch (err) {
    console.error('[süpürme] hata:', err);
  }
}, 60_000).unref?.();

// Aktif maç yedeği
if (SNAPSHOTS_ENABLED) {
  restoreRooms();
  setInterval(() => {
    try {
      persistSnapshots();
    } catch (err) {
      console.error('[yedek] periyodik yedek hatası:', err);
    }
  }, Number(process.env.VANTAGE_SNAPSHOT_MS) || SNAPSHOT.intervalMs).unref?.();
}

server.listen(PORT, () => {
  console.log(`VANTAGE sunucusu ${PORT} portunda çalışıyor.`);
  // Revizyon E: 60 oyunculu simetrik başlangıç yerleşimi önceden hesaplanır (ilk maçta bekleme olmasın; tek seferlik)
  setTimeout(() => { try { getSpawnSites(GameMap.createWorld(), LOBBY.maxPlayers); } catch (err) { console.error('[spawn] ön hesap hatası:', err); } });
  console.log(clientHost.mounted
    ? `İstemci yayında: ${clientHost.dir}`
    : `İstemci yayınlanmıyor (${clientHost.reason}); yalnızca API / socket sunucusu.`);
});
