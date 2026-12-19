// =====================================================================
// VANTAGE: World PvP - server/database.js
// SUNUCU CÜZDANI / HESAP DEPOSU (anti-cheat)
//
// Jeton, XP/Rütbe, bayraklar, reklam sayacı ve satın alma kayıtları
// SADECE burada tutulur; istemcideki değerler yalnızca görüntüdür ve her
// account:state paketinde bu kayıtlarla ezilir.
//
// Kalıcılık (Revizyon 31: ZIRHLI): tek bir JSON dosyası, gecikmeli kaydetme (aynı anda yüzlerce değişiklik tek yazma).
//   YAZMA : (1) veri JSON'a çevrilir ve geri okunarak DOĞRULANIR; (2) mevcut geçerli dosya accounts.json.bak olarak yedeklenir;
//           (3) geçici dosyaya yazılır + fsync (disk onayı) + rename + klasör fsync. Hata olursa eski dosya bozulmaz,
//           kısa süre sonra yeniden denenir. Kayıtlı hesaplar varken boş liste yazmayı REDDEDER.
//   OKUMA : accounts.json bozuksa (boş / yarım / yapısı yanlış) SIFIRDAN BAŞLAMAZ: accounts.json.bak okunur, bozuk dosya
//           accounts.json.corrupt-<zaman> adıyla saklanır. İkisi de kullanılamıyorsa AccountsCorruptError fırlatır
//           (sunucu açılmaz; veri kaybı sessiz olmasın). Bilerek sıfırdan başlamak için VANTAGE_ALLOW_EMPTY_DB=1.
// Dosya yolu: VANTAGE_DATA_DIR/accounts.json
// (varsayılan: server/data). Render gibi geçici disklerde kalıcı disk
// bağlayın veya AccountStore arayüzünü gerçek bir veritabanıyla değiştirin.
//
// Kimlik: ilk bağlantıda sunucu { accountId, secret } üretir. Sunucu sadece
// secret'ın SHA-256 özetini saklar. (Google/Apple girişi + sunucu doğrulaması
// eklenene kadar bu, cihaz bazlı hesaptır.)
// =====================================================================
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'crypto';

import {
  IAP, ADS, STORE_CONFIG, FREE_TOKENS, calcIapTokens, canWatchAd, getRankFromXP, getRankedInfo, dayKey,
  isRankedUnlocked, LEGACY_RANKED_UNLOCK_XP,
} from '../js/config.js';
import { getFlag } from '../js/data/flags.js';
import { validateName } from '../js/data/names.js';
import { effectivePrice } from '../js/data/deals.js';
import { getEmote, emotePrice, cleanOwnedEmotes } from '../js/data/emotes.js';
import {
  getCosmetic, cosmeticLock, normalizeEquipped, COSMETIC_SLOTS,
  earnStats, earnedIds, getCosmeticSet, setMissingItems, setPrice,
} from '../js/data/cosmetics.js';
import {
  ensureProgress, syncProgress, progressView, claimQuest, claimAchievement, claimedAchievements,
} from './progress.js';
import { getQuest } from '../js/data/quests.js';
import {
  ensureSeason, syncSeason, seasonView, awardQuestSeasonXp, claimSeasonTier, claimSeasonAll, buySeasonPremium, buyTierSkip,
} from './season.js';
import { ensureCareer, careerView } from './career.js';
import { isProductionEnv } from './envGuard.js';
import { validNonce, SSV_PENDING_MS, SSV_MAX_STRIKES, SSV_MAX_PENDING, SSV_MAX_TX } from './ssv.js';
import { ensureOffers, offersView, purchaseOffer, claimSalary, buyArchive, mergeOffers } from './offers.js';
import { isOfferProduct } from '../js/data/offers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_TOKENS = 100_000_000;
const AD_MIN_GAP_MS = 5000;

const BAK_SUFFIX = '.bak';
const RETRY_MS = 5000; // yazma hatasında yeniden deneme aralığı
const MAX_DEVICE_SECRETS = 5; // bir hesaba aynı anda en çok 5 cihaz anahtarı (ilk + 4 ek); en eski ek anahtar düşer
/** Hesap bağlama sağlayıcıları (Revizyon 34). */
export const LINK_PROVIDERS = Object.freeze(['google', 'apple']);
const SUBJECT_RE = /^[A-Za-z0-9._:@+-]{6,128}$/; // sağlayıcının kullanıcı kimliği (sunucu doğrulaması gelene kadar istemci beyanı)
const LABEL_MAX = 40;
/** Misafir hesap Kurtarma Kodu (Revizyon 48): karışmayan 32 karakter (0/O, 1/I yok), 10 hane = 32^10 ~ 1,1e15 olasılık. */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_LENGTH = 10;

/** accounts.json ve .bak okunamadığında fırlatılır: sunucu hesapları sessizce sıfırlamasın. */
export class AccountsCorruptError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = 'AccountsCorruptError';
    this.code = 'ACCOUNTS_CORRUPT';
    this.detail = detail;
  }
}

/** Sağlayıcı görünen adı: denetim karakterleri atılır, en çok LABEL_MAX karakter. */
function cleanLabel(v) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, LABEL_MAX);
  return t || null;
}

/**
 * Hesap dosyasını okur ve yapısını doğrular.
 * @returns {{status:'ok', data:{accounts:object[]}} | {status:'missing'} | {status:'bad', reason:string}}
 */
export function readAccountsFile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'missing' };
    return { status: 'bad', reason: `okunamadı: ${err && err.message}` };
  }
  if (raw.trim().length === 0) return { status: 'bad', reason: 'dosya boş' };
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    return { status: 'bad', reason: `JSON hatası: ${err && err.message}` };
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.accounts)) return { status: 'bad', reason: 'accounts listesi yok' };
  for (const acc of data.accounts) {
    if (!acc || typeof acc !== 'object' || typeof acc.id !== 'string' || acc.id.length === 0) return { status: 'bad', reason: 'geçersiz hesap kaydı' };
  }
  return { status: 'ok', data };
}

/** Veriyi geçici dosyaya yazar ve diske ZORLAR (fsync): elektrik kesilse bile yarım / boş dosya kalmaz. */
function writeFileDurable(file, text) {
  const buf = Buffer.from(text, 'utf8');
  const fd = fs.openSync(file, 'w');
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** rename sonrası klasör girdisini diske zorlar (desteklemeyen sistemlerde sessizce atlanır). */
function fsyncDir(dir) {
  let fd = -1;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch {
    /* Windows / bazı dosya sistemleri klasör fsync'i desteklemez */
  } finally {
    if (fd >= 0) { try { fs.closeSync(fd); } catch { /* yok say */ } }
  }
}

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
const todayKey = (ms) => dayKey(ms); // Türkiye gece yarısı (js/config.js -> DAY_RESET)

export class AccountStore {
  /**
   * @param {{filePath?:string, autosaveMs?:number, persist?:boolean}} [opts]
   */
  constructor(opts = {}) {
    const dir = process.env.VANTAGE_DATA_DIR || path.join(__dirname, 'data');
    this.filePath = opts.filePath || path.join(dir, 'accounts.json');
    this.bakPath = `${this.filePath}${BAK_SUFFIX}`;
    this.persist = opts.persist !== false;
    this.autosaveMs = opts.autosaveMs ?? 1500;
    this.retryMs = opts.retryMs ?? RETRY_MS;
    // Bilerek sıfırdan başlamak (iki dosya da bozuksa): VANTAGE_ALLOW_EMPTY_DB=1. Varsayılan: sunucu AÇILMAZ.
    this.allowEmpty = opts.allowEmpty ?? process.env.VANTAGE_ALLOW_EMPTY_DB === '1';
    // ÜRETİM KİLİDİ (Revizyon 40, fail-closed): üretimde test satın alma, doğrulanmamış hesap bağlama ve bağlama ödülü,
    // dışarıdan (opts / ALLOW_* bayrakları) ne verilirse verilsin KAPALIDIR. Bu, server.js'teki kapıdan BAĞIMSIZ ikinci bir
    // savunmadır: biri server.js'i ya da bayrakları yanlış yapılandırsa bile depo kendini korur.
    this.production = (opts.production ?? isProductionEnv()) === true;
    this.ssvRequired = (opts.ssvRequired ?? process.env.VANTAGE_SSV === '1') === true; // R92: AdMob SSV (bkz. server/ssv.js)
    // Hesap bağlama (Google/Apple) ödülü: kimlik sunucuda doğrulanana kadar üretimde KAPALI.
    this.authBonusEnabled = !this.production && opts.authBonusEnabled !== false;
    // Hesap bağlama (Google/Apple, Revizyon 34): sağlayıcı kimliği sunucuda doğrulanana kadar üretimde KAPALI
    // (aksi halde kimliği bilen herkes hesabı devralır). Varsayılan: authBonusEnabled ile aynı anahtar.
    this.linkEnabled = !this.production && (opts.linkEnabled ?? this.authBonusEnabled);
    /** @type {Map<string, object>} */
    this.accounts = new Map();
    /** @type {Map<string, string>} sağlayıcı kimliği özeti -> hesap id (bir kimlik tek hesaba bağlanır) */
    this.linkIndex = new Map();
    /** @type {Map<string, string>} kurtarma kodu özeti -> hesap id (bir kod tek hesaba aittir) */
    this.recoveryIndex = new Map();
    this._timer = null;
    this._retryTimer = null;
    this._dirty = false;
    this._mainValid = false;   // accounts.json'un şu an geçerli olduğu biliniyor mu (yalnızca o zaman .bak'a kopyalanır)
    this._loadedCount = 0;     // diskte bilinen hesap sayısı (boş listeyle üzerine yazmayı engeller)
    this.lastError = null;
    this.recoveredFrom = null; // 'bak' ise hesaplar yedekten geri yüklendi
    this.stats = { writes: 0, failures: 0, backups: 0, backupFailures: 0 };
    if (this.persist) this._load();
  }

  // ----- Kalıcılık -----
  /** Bozuk dosyayı silmeden kenara alır (inceleme / elle kurtarma için). */
  _quarantine(file) {
    const dest = `${file}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(file, dest);
      return dest;
    } catch (err) {
      console.error('[DB] Bozuk dosya kenara alınamadı:', err && err.message);
      return null;
    }
  }

  _load() {
    const main = readAccountsFile(this.filePath);
    let data = null;
    if (main.status === 'ok') {
      data = main.data;
      this._mainValid = true;
    } else {
      const bak = readAccountsFile(this.bakPath);
      if (main.status === 'missing' && bak.status === 'missing') return; // ilk kurulum: temiz başla
      if (bak.status === 'ok') {
        const kept = main.status === 'bad' ? this._quarantine(this.filePath) : null;
        console.warn(
          `[DB] ${path.basename(this.filePath)} ${main.status === 'bad' ? `bozuk (${main.reason})` : 'yok'}; ` +
          `son geçerli yedek (${path.basename(this.bakPath)}, ${bak.data.accounts.length} hesap) yüklendi.` +
          (kept ? ` Bozuk dosya: ${path.basename(kept)}` : '')
        );
        data = bak.data;
        this.recoveredFrom = 'bak';
        this._mainValid = false; // bozuk dosya yedeğin üzerine KOPYALANMASIN
      } else if (this.allowEmpty) {
        if (main.status === 'bad') this._quarantine(this.filePath);
        if (bak.status === 'bad') this._quarantine(this.bakPath);
        console.warn('[DB] VANTAGE_ALLOW_EMPTY_DB=1: hesap dosyaları kullanılamıyor, boş başlanıyor (bozuk dosyalar .corrupt-* olarak saklandı).');
        return;
      } else {
        const reason = `ana dosya: ${main.status === 'bad' ? main.reason : 'yok'}; yedek: ${bak.status === 'bad' ? bak.reason : 'yok'}`;
        throw new AccountsCorruptError(
          `[DB] Hesap dosyası okunamıyor ve geçerli yedek yok (${reason}). Veri kaybını önlemek için sunucu AÇILMADI. ` +
          `Dosyaları inceleyin (${this.filePath}); bilerek sıfırdan başlamak için VANTAGE_ALLOW_EMPTY_DB=1 verin.`,
          { main, bak }
        );
      }
    }
    for (const acc of data.accounts) {
      // Eski kayıtları ranked alanlarıyla tamamla
      if (!Number.isFinite(acc.lp)) acc.lp = 0;
      if (!Number.isFinite(acc.peakLp)) acc.peakLp = acc.lp;
      if (!Number.isFinite(acc.rankedMatches)) acc.rankedMatches = 0;
      if (!Number.isFinite(acc.rankedWins)) acc.rankedWins = 0;
      // Kozmetik alanları (amblem / çerçeve / sınır / iz)
      if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
      acc.ownedEmotes = cleanOwnedEmotes(acc.ownedEmotes); // Askeri İşaretler (eski kayıtlarda yok)
      acc.equippedCosmetics = normalizeEquipped(acc.equippedCosmetics);
      this._ensureEconomy(acc);
      if (!Array.isArray(acc.extraSecretHashes)) acc.extraSecretHashes = [];
      if (acc.link && typeof acc.link === 'object' && typeof acc.link.hash === 'string' && !this.linkIndex.has(acc.link.hash)) {
        this.linkIndex.set(acc.link.hash, acc.id);
      } else {
        if (acc.link) console.warn(`[DB] ${acc.id}: hesap bağlantısı geçersiz ya da başka hesapta kayıtlı; bağlantı kaldırıldı.`);
        acc.link = null;
      }
      if (acc.recovery && typeof acc.recovery === 'object' && typeof acc.recovery.hash === 'string' && /^[0-9a-f]{64}$/.test(acc.recovery.hash) && !this.recoveryIndex.has(acc.recovery.hash)) {
        this.recoveryIndex.set(acc.recovery.hash, acc.id);
      } else {
        acc.recovery = null; // geçersiz ya da başka hesapta kayıtlı: kaldırılır
      }
      this.accounts.set(acc.id, acc);
    }
    this._loadedCount = this.accounts.size;
    if (this.recoveredFrom) this._markDirty(); // yedekten geri yüklendi: sağlam bir accounts.json yeniden yazılsın
  }

  /**
   * Ücretsiz Jeton alanlarını tamamlar (eski kayıtlar). Mevcut seviye / lig için
   * GERİYE DÖNÜK hediye verilmez: sayaçlar bugünkü duruma eşitlenir.
   */
  _ensureEconomy(acc) {
    if (!acc.login || typeof acc.login !== 'object') acc.login = { date: '', day: 0 };
    if (!acc.matchBonus || typeof acc.matchBonus !== 'object') acc.matchBonus = { date: '', count: 0 };
    if (!acc.xpBoost || typeof acc.xpBoost !== 'object') acc.xpBoost = { date: '', count: 0 };
    if (!acc.lastMatch || typeof acc.lastMatch !== 'object') acc.lastMatch = { xp: 0, doubled: true };
    ensureProgress(acc); // günlük görev + başarım sayaçları (eski hesaplar bugünkü maç / zafer sayısıyla başlar)
    ensureCareer(acc);   // kariyer toplamları (karo / bomba / eleme; eski hesaplar görev sayaçlarından tohumlanır)
    this._ensureRankedFlag(acc);
    this._ensureTutorial(acc);
    ensureSeason(acc, todayKey()); // Sezon alanları (eski hesaplar bugünkü sezonla boş başlar)
    ensureOffers(acc, todayKey()); // Gelir ürünleri (Başlangıç penceresi ilk görüşte başlar; Maaş Kartı, Haftalık kaydı)
    if (!acc.grants || typeof acc.grants !== 'object') {
      acc.grants = {
        level: getRankFromXP(acc.xp || 0).rankIndex + 1,
        league: getRankedInfo(acc.peakLp || 0).leagueIndex,
        firstWin: (acc.wins || 0) > 0,
      };
    }
  }

  /**
   * Eğitim bayrakları (Revizyon 28). Bayrak hiç yoksa (eski kayıt): maç oynamış / XP kazanmış hesap eğitimi
   * zaten görmüş sayılır (geriye dönük eğitim ve ödül YOK); tamamen yeni kayıt eğitimi bekler.
   */
  _ensureTutorial(acc) {
    if (typeof acc.hasCompletedTutorial !== 'boolean') acc.hasCompletedTutorial = (acc.matches || 0) > 0 || (acc.xp || 0) > 0;
    if (!Number.isInteger(acc.tutorialAttempts) || acc.tutorialAttempts < 0) acc.tutorialAttempts = 0;
  }

  /** İlk normal maç eğitim odasında mı oynanmalı? (tamamlanmadı ya da ATLANMADI; Revizyon B2a: deneme sınırı yok, çıkış ATLA'dır) */
  tutorialDue(acc) {
    return acc.hasCompletedTutorial !== true;
  }

  /** Eğitim maçı BAŞLADI (Revizyon 41: lobiye girmek değil): deneme sayacı artar. Revizyon B2a: yalnızca SAYAÇ (sınır yok; hesap dosyası alanı korunur). */
  beginTutorial(acc) {
    acc.tutorialAttempts = (acc.tutorialAttempts || 0) + 1;
    this._markDirty();
    return acc.tutorialAttempts;
  }

  /** Bayrak true olur (11 adım bitti ya da oyuncu atladı). Ödülü ÇAĞIRAN verir (server.js tutorialNote); atlama ödül vermez. */
  completeTutorial(acc) {
    if (acc.hasCompletedTutorial === true) return { ok: false, reason: 'already_done' };
    acc.hasCompletedTutorial = true;
    this._markDirty();
    return { ok: true };
  }

  /**
   * Ranked kalıcı kilit bayrağı (Revizyon 25): Seviye 10'a ulaşan hesapta `hasUnlockedRanked = true` olur ve
   * ASLA geri alınmaz (XP düşse / XP eğrisi değişse bile). Bayrak hiç yoksa (eski kayıt) bir kez göç edilir:
   * ranked oynamış, eski eğride Seviye 10'u (680 XP) geçmiş veya bugünkü eğride Seviye 10 olmuş hesap açık sayılır.
   * @returns {boolean} bayrak bu çağrıda değişti mi
   */
  _ensureRankedFlag(acc) {
    if (acc.hasUnlockedRanked === true) return false;
    const xp = acc.xp || 0;
    const legacy = typeof acc.hasUnlockedRanked !== 'boolean'
      && ((acc.rankedMatches || 0) > 0 || xp >= LEGACY_RANKED_UNLOCK_XP);
    const unlocked = legacy || isRankedUnlocked(xp);
    if (unlocked) {
      acc.hasUnlockedRanked = true;
      return true;
    }
    if (typeof acc.hasUnlockedRanked !== 'boolean') acc.hasUnlockedRanked = false;
    return false;
  }

  _markDirty() {
    this._dirty = true;
    if (!this.persist || this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, this.autosaveMs);
    if (this._timer.unref) this._timer.unref();
  }

  /** Yazma hatasından sonra bekleyen değişiklikleri yeniden dener (bir sonraki değişikliği beklemeden). */
  _scheduleRetry() {
    if (this._retryTimer || !this.persist) return;
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      this.flush();
    }, this.retryMs);
    if (this._retryTimer.unref) this._retryTimer.unref();
  }

  /** Mevcut GEÇERLİ accounts.json'u accounts.json.bak olarak (atomik) yedekler. Hata yazmayı engellemez. */
  _backupMain() {
    const tmp = `${this.bakPath}.tmp`;
    try {
      fs.copyFileSync(this.filePath, tmp);
      const fd = fs.openSync(tmp, 'r+');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, this.bakPath);
      this.stats.backups++;
    } catch (err) {
      this.stats.backupFailures++;
      try { fs.unlinkSync(tmp); } catch { /* yok say */ }
      console.error('[DB] Yedek (.bak) alınamadı:', err && err.message);
    }
  }

  /**
   * Bekleyen değişiklikleri güvenle diske yazar. Sıra: JSON üret + doğrula -> eski dosyayı .bak yap ->
   * geçici dosyaya yaz + fsync -> rename -> klasör fsync.
   * @returns {boolean} true: yazıldı (ya da yazılacak bir şey yoktu); false: hata (yeniden denenecek)
   */
  flush() {
    if (!this.persist || !this._dirty) return true;
    this._dirty = false;
    const tmp = `${this.filePath}.tmp`;
    try {
      const list = [...this.accounts.values()];
      // Kayıtlı hesaplar varken boş liste yazmak = veri kaybı (bellek bozulması / hatalı yükleme): REDDET
      if (list.length === 0 && this._loadedCount > 0) {
        throw new Error(`boş hesap listesi, diskteki ${this._loadedCount} hesabın üzerine yazılmaz`);
      }
      const text = JSON.stringify({ version: 1, accounts: list }); // BigInt / döngüsel yapıda burada fırlatır
      if (typeof text !== 'string' || text.length === 0) throw new Error('JSON üretilemedi');
      const check = JSON.parse(text); // geri oku: yazılacak veri geçerli JSON ve hesap sayısı tutuyor mu?
      if (!check || !Array.isArray(check.accounts) || check.accounts.length !== list.length) throw new Error('JSON doğrulaması başarısız');
      // Her kayıt gerçekten bir hesap nesnesi olmalı (toJSON / dönüştürme hatası boş kayıt üretmesin)
      for (const entry of check.accounts) {
        if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || entry.id.length === 0) throw new Error('JSON doğrulaması başarısız: geçersiz hesap kaydı');
      }

      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      if (this._mainValid && fs.existsSync(this.filePath)) this._backupMain();
      writeFileDurable(tmp, text);
      fs.renameSync(tmp, this.filePath);
      fsyncDir(dir);
      this._mainValid = true;
      this._loadedCount = list.length;
      this.lastError = null;
      this.stats.writes++;
      return true;
    } catch (err) {
      this._dirty = true;
      this.lastError = err && err.message ? err.message : String(err);
      this.stats.failures++;
      try { fs.unlinkSync(tmp); } catch { /* yok say */ }
      console.error('[DB] Kaydetme hatası (eski dosya korunuyor, yeniden denenecek):', this.lastError);
      this._scheduleRetry();
      return false;
    }
  }

  // ----- Hesap yaşam döngüsü -----
  // -------------------------------------------------------------------
  // R92: AdMob SSV defteri (acc.ssv = { pending:[{n,at,placement}], strikes:{date,count}, tx:[] })
  // -------------------------------------------------------------------
  _ssv(acc) {
    if (!acc.ssv || typeof acc.ssv !== 'object') acc.ssv = { pending: [], strikes: { date: '', count: 0 }, tx: [] };
    if (!Array.isArray(acc.ssv.pending)) acc.ssv.pending = [];
    if (!Array.isArray(acc.ssv.tx)) acc.ssv.tx = [];
    if (!acc.ssv.strikes || typeof acc.ssv.strikes !== 'object') acc.ssv.strikes = { date: '', count: 0 };
    return acc.ssv;
  }

  /** Süresi dolan doğrulanmamış ödülleri ihlal olarak sayar. */
  ssvSweep(acc, now) {
    const l = this._ssv(acc);
    const today = todayKey(now);
    const keep = [];
    for (const p of l.pending) {
      if (now - p.at <= SSV_PENDING_MS) { keep.push(p); continue; }
      l.strikes = l.strikes.date === today ? { date: today, count: l.strikes.count + 1 } : { date: today, count: 1 };
    }
    l.pending = keep;
    return l;
  }

  /** ad_reward öncesi: nonce geçerli mi, hesap bugün ihlal sınırında mı? Geçerliyse bekleyene yazar. */
  ssvAdmit(acc, nonce, placement, now) {
    const l = this.ssvSweep(acc, now);
    const today = todayKey(now);
    if (l.strikes.date === today && l.strikes.count >= SSV_MAX_STRIKES) return { ok: false, reason: 'ssv_blocked' };
    if (!validNonce(nonce)) return { ok: false, reason: 'invalid_payload' };
    if (l.pending.some((p) => p.n === nonce) || l.tx.includes(`n:${nonce}`)) return { ok: false, reason: 'duplicate' };
    if (l.pending.length >= SSV_MAX_PENDING) l.pending.shift();
    l.pending.push({ n: nonce, at: now, placement });
    return { ok: true };
  }

  /** Google geri çağrısı doğrulandı: nonce bekleyenden çıkar, transaction_id kaydedilir. */
  ssvConfirm(accountId, nonce, txId, now = Date.now()) {
    const acc = this.get(accountId);
    if (!acc) return { ok: false, reason: 'unknown_user' };
    const l = this._ssv(acc);
    if (l.tx.includes(txId)) return { ok: true, duplicate: true };
    const i = l.pending.findIndex((p) => p.n === nonce);
    if (i < 0) {
      // Süresi dolmuş (ihlal yazılmış) olabilir: geç doğrulama geçerli sayılır, işlem kimliği yine kaydedilir
      l.tx = [...l.tx, txId, `n:${nonce}`].slice(-SSV_MAX_TX);
      this._markDirty();
      return { ok: true, late: true };
    }
    l.pending.splice(i, 1);
    l.tx = [...l.tx, txId, `n:${nonce}`].slice(-SSV_MAX_TX);
    this._markDirty();
    return { ok: true };
  }

  /** Yeni hesap açar. secret SADECE bu çağrıda döner. */
  create() {
    const secret = randomBytes(24).toString('hex');
    const acc = {
      id: randomUUID(),
      secretHash: sha256(secret),
      tokens: 0,
      xp: 0,
      ownedFlags: [],
      equippedFlag: null,
      ownedCosmetics: [],
      ownedEmotes: [],    // satın alınan Askeri İşaretler (4 ücretsiz işaret burada TUTULMAZ)
      equippedCosmetics: normalizeEquipped(null),
      adsRemoved: false,
      firstPurchaseDone: false,
      adsWatched: { date: '', count: 0 },
      lastAdAt: 0,
      authBonusClaimed: false,
      name: null,              // Komutan adı (Revizyon 35): null = hiç değiştirilmedi (istemcinin gönderdiği ad geçerli)
      nameChanges: 0,          // yapılan değişiklik sayısı (ilki ücretsiz, sonrakiler STORE_CONFIG.nameChange.price Jeton)
      link: null,              // Google/Apple bağlantısı: { provider, hash (kimlik özeti), label, at } (ham kimlik SAKLANMAZ)
      extraSecretHashes: [],   // bağlı hesaba başka cihazdan girişte üretilen ek cihaz anahtarlarının özetleri
      recovery: null,          // Kurtarma Kodu (Revizyon 48): { hash, at } (kodun KENDİSİ saklanmaz, yalnızca özeti)
      processedTx: [],
      matches: 0,
      wins: 0,
      hasCompletedTutorial: false, // İlk maç eğitimi (Revizyon 28): bitince / atlanınca true (ödül YOK)
      tutorialAttempts: 0,
      lp: 0,              // Ranked Lig Puanı
      peakLp: 0,
      rankedMatches: 0,
      rankedWins: 0,
      hasUnlockedRanked: false, // Seviye 10'a ulaşınca true olur ve KALICIDIR (XP düşse bile Ranked kapanmaz)
      login: { date: '', day: 0 },                 // günlük giriş ödülü (7 günlük döngü)
      matchBonus: { date: '', count: 0 },          // günlük maç Jetonu sayacı
      xpBoost: { date: '', count: 0 },             // günlük XP x2 sayacı
      lastMatch: { xp: 0, doubled: true },         // XP x2 reklamı için son maç
      grants: { level: 1, league: 0, firstWin: false }, // tek seferlik hediyeler (idempotent)
      createdAt: Date.now(),
    };
    ensureProgress(acc);
    ensureCareer(acc);
    ensureSeason(acc, todayKey());
    this.accounts.set(acc.id, acc);
    this._markDirty();
    return { account: acc, secret };
  }

  get(id) { return typeof id === 'string' ? this.accounts.get(id) || null : null; }

  /** @returns {object|null} hesap veya (yanlış id/secret) null */
  authenticate(id, secret) {
    const acc = this.get(id);
    if (!acc || typeof secret !== 'string') return null;
    const a = Buffer.from(sha256(secret), 'hex');
    const hashes = [acc.secretHash, ...(Array.isArray(acc.extraSecretHashes) ? acc.extraSecretHashes : [])];
    let hit = false;
    for (const h of hashes) {
      if (typeof h !== 'string') continue;
      const b = Buffer.from(h, 'hex');
      if (a.length === b.length && timingSafeEqual(a, b)) hit = true; // döngü erken çıkmaz (süre sızıntısı yok)
    }
    return hit ? acc : null;
  }

  // ----- Hesap bağlama / çıkış / silme (Revizyon 34) -----
  /** Sağlayıcı + kimlikten kalıcı özet. Ham kimlik diske YAZILMAZ. */
  static linkKey(provider, subject) { return sha256(`${provider}:${subject}`); }

  /** Bu sağlayıcı kimliğine bağlı hesap (yoksa null). Geçersiz girdi de null döner. */
  ownerOf(provider, subject) {
    if (!LINK_PROVIDERS.includes(provider) || typeof subject !== 'string' || !SUBJECT_RE.test(subject)) return null;
    return this.get(this.linkIndex.get(AccountStore.linkKey(provider, subject)));
  }

  /** Yeni cihaz anahtarı üretir; diğer cihazların oturumu bozulmaz. */
  _addDeviceSecret(acc) {
    const secret = randomBytes(24).toString('hex');
    const list = Array.isArray(acc.extraSecretHashes) ? acc.extraSecretHashes : [];
    list.push(sha256(secret));
    while (list.length > MAX_DEVICE_SECRETS - 1) list.shift();
    acc.extraSecretHashes = list;
    return secret;
  }

  /** Misafir (kaynak) verisini bağlı hesaba (hedef) ekler. Kaynak hesap SİLİNMEZ; çağıran siler. */
  _mergeInto(t, s) {
    this._ensureEconomy(t);
    this._ensureEconomy(s);
    const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
    const moved = { tokens: num(s.tokens), xp: num(s.xp), cosmetics: 0 };
    this.addTokens(t, num(s.tokens)); // tek Jeton giriş yolu: tavan + kirli işareti orada
    t.xp = num(t.xp) + num(s.xp);
    const beforeCos = new Set(t.ownedCosmetics || []);
    t.ownedFlags = union(t.ownedFlags, s.ownedFlags);
    t.ownedCosmetics = union(t.ownedCosmetics, s.ownedCosmetics);
    t.ownedEmotes = cleanOwnedEmotes(union(t.ownedEmotes, s.ownedEmotes));
    moved.cosmetics = t.ownedCosmetics.filter((id) => !beforeCos.has(id)).length;
    if (!t.equippedFlag && s.equippedFlag && t.ownedFlags.includes(s.equippedFlag)) t.equippedFlag = s.equippedFlag;
    const te = normalizeEquipped(t.equippedCosmetics);
    const se = normalizeEquipped(s.equippedCosmetics);
    for (const slot of COSMETIC_SLOTS) if (!te[slot] && se[slot]) te[slot] = se[slot];
    t.equippedCosmetics = te;
    t.adsRemoved = t.adsRemoved === true || s.adsRemoved === true;
    t.firstPurchaseDone = t.firstPurchaseDone === true || s.firstPurchaseDone === true; // ilk alım bonusu ikinci kez verilmez
    mergeOffers(t, s); // Başlangıç / Haftalık / Maaş Kartı: satın alınan hak kaybolmaz, tek seferlik ürün ikinci kez verilmez
    t.authBonusClaimed = t.authBonusClaimed === true || s.authBonusClaimed === true;      // bağlama ödülü ikinci kez verilmez
    t.hasCompletedTutorial = t.hasCompletedTutorial === true || s.hasCompletedTutorial === true;
    t.processedTx = union(t.processedTx, s.processedTx).slice(-50);
    t.matches = num(t.matches) + num(s.matches);
    t.wins = num(t.wins) + num(s.wins);
    t.rankedMatches = num(t.rankedMatches) + num(s.rankedMatches);
    t.rankedWins = num(t.rankedWins) + num(s.rankedWins);
    t.lp = Math.max(num(t.lp), num(s.lp));
    t.peakLp = Math.max(num(t.peakLp), num(s.peakLp), t.lp);
    t.hasUnlockedRanked = t.hasUnlockedRanked === true || s.hasUnlockedRanked === true;
    // Seviye / lig hediyeleri: ikisinden yüksek olan geçerli (aktarılan Jeton içinde zaten ödenmiş hediyeler tekrar verilmez)
    const tg = t.grants && typeof t.grants === 'object' ? t.grants : { level: 1, league: 0, firstWin: false };
    const sg = s.grants && typeof s.grants === 'object' ? s.grants : { level: 1, league: 0, firstWin: false };
    t.grants = {
      level: Math.max(num(tg.level), num(sg.level)),
      league: Math.max(num(tg.league), num(sg.league)),
      firstWin: tg.firstWin === true || sg.firstWin === true,
    };
    this._ensureRankedFlag(t);
    this._markDirty();
    return moved;
  }

  /**
   * Oturumdaki hesabı Google/Apple kimliğine bağlar.
   *   - kimlik hiçbir hesapta yok + oturum var  -> 'linked'  (misafir hesap AYNEN bağlanır; veri zaten onun)
   *   - kimlik hiçbir hesapta yok + oturum yok  -> 'created' (yeni hesap açılıp bağlanır)
   *   - kimlik başka hesapta  + oturum yok      -> 'switched' (o hesaba yeni cihaz anahtarıyla girilir)
   *   - kimlik başka hesapta  + oturum var      -> 'merged' (misafir Jeton / XP / kozmetik o hesaba eklenir, misafir kaydı silinir)
   * @param {object|null} cur oturumdaki hesap
   * @param {{canCreate?:()=>boolean}} [opts]
   * @returns {{ok:boolean, reason?:string, mode?:string, account?:object, secret?:string, moved?:object}}
   */
  linkAccount(cur, provider, subject, label, opts = {}) {
    if (!this.linkEnabled) return { ok: false, reason: 'auth_disabled' };
    if (!LINK_PROVIDERS.includes(provider) || typeof subject !== 'string' || !SUBJECT_RE.test(subject)) return { ok: false, reason: 'invalid_payload' };
    const hash = AccountStore.linkKey(provider, subject);
    const name = cleanLabel(label);
    if (cur && cur.link) {
      if (cur.link.hash === hash) return { ok: true, mode: 'linked', account: cur }; // zaten bu kimliğe bağlı (tekrar basıldı)
      return { ok: false, reason: 'already_linked' };                               // önce çıkış yapılmalı
    }
    const owner = this.get(this.linkIndex.get(hash));
    if (!owner) {
      if (cur) {
        cur.link = { provider, hash, label: name, at: Date.now() };
        this.linkIndex.set(hash, cur.id);
        this._markDirty();
        return { ok: true, mode: 'linked', account: cur };
      }
      if (opts.canCreate && !opts.canCreate()) return { ok: false, reason: 'ip_limited' };
      const created = this.create();
      created.account.link = { provider, hash, label: name, at: Date.now() };
      this.linkIndex.set(hash, created.account.id);
      this._markDirty();
      return { ok: true, mode: 'created', account: created.account, secret: created.secret };
    }
    const secret = this._addDeviceSecret(owner);
    if (name) owner.link.label = name;
    if (!cur) {
      this._markDirty();
      return { ok: true, mode: 'switched', account: owner, secret };
    }
    const moved = this._mergeInto(owner, cur);
    this._dropRecovery(cur);
    this.accounts.delete(cur.id); // misafir kaydı tek hesapta birleşti
    this.flush();                 // iki kayıt -> bir kayıt: gecikmesiz yaz
    return { ok: true, mode: 'merged', account: owner, secret, moved };
  }

  /**
   * Hesabı KALICI siler: bellekten, accounts.json'dan ve accounts.json.bak'tan (iki ardışık yazma).
   * Diske yazılamazsa hesap geri konur ve { ok:false, reason:'persist_failed' } döner (yarım silme yok).
   * NOT: sunucunun DIŞINDAKİ disk anlık görüntüleri / yedekleri bu işlemin kapsamında değildir.
   */
  deleteAccount(id) {
    const acc = this.get(id);
    if (!acc) return { ok: false, reason: 'no_account' };
    this.accounts.delete(id);
    const linkHash = acc.link && acc.link.hash;
    if (linkHash && this.linkIndex.get(linkHash) === id) this.linkIndex.delete(linkHash);
    const recHash = acc.recovery && acc.recovery.hash;
    this._dropRecovery(acc);
    this._loadedCount = Math.max(0, this._loadedCount - 1); // son hesabı silmek "boş liste" korumasına takılmasın
    this._dirty = true;
    if (this.persist && !this.flush()) {
      this.accounts.set(id, acc); // geri al: disk ile bellek tutarlı kalsın
      if (linkHash) this.linkIndex.set(linkHash, id);
      if (recHash) this.recoveryIndex.set(recHash, id);
      this._loadedCount += 1;
      return { ok: false, reason: 'persist_failed' };
    }
    // İkinci yazma: ilk yazma .bak'a silinen hesabı içeren ESKİ dosyayı kopyalamıştı; şimdi .bak da temizlenir.
    this._dirty = true;
    const backupClean = this.persist ? this.flush() : true;
    return { ok: true, backupClean };
  }

  // ----- Misafir Kurtarma Kodu (Revizyon 48) -----
  /** Kod özeti (tuzlu önek: kimlik / cihaz anahtarı özetleriyle karışmaz). */
  static recoveryKey(code) { return sha256(`recovery:${code}`); }

  /** Kullanıcı girdisini temizler: boşluk / tire atılır, büyük harf. Geçersizse null. */
  static normalizeRecovery(input) {
    if (typeof input !== 'string' || input.length > 40) return null;
    const c = input.replace(/[\s\-_.]/g, '').toUpperCase();
    if (c.length !== RECOVERY_LENGTH) return null;
    for (const ch of c) if (!RECOVERY_ALPHABET.includes(ch)) return null;
    return c;
  }

  /** Ekranda gösterilen biçim: ABCDE-FGHJK */
  static formatRecovery(code) { return `${code.slice(0, 5)}-${code.slice(5)}`; }

  _dropRecovery(acc) {
    const h = acc && acc.recovery && acc.recovery.hash;
    if (h && this.recoveryIndex.get(h) === acc.id) this.recoveryIndex.delete(h);
  }

  /**
   * Hesaba yeni bir Kurtarma Kodu üretir (eskisi GEÇERSİZ olur). Kod yalnızca bu çağrıda döner; sunucuda özeti kalır.
   * Rastgelelik: crypto.randomBytes + reddetme örneklemesi (modulo yanlılığı yok). Diske hemen yazılır.
   * @returns {{ok:boolean, code?:string, reason?:string}}
   */
  createRecoveryCode(acc) {
    if (!acc || !this.accounts.has(acc.id)) return { ok: false, reason: 'no_account' };
    // 256 % 32 === 0: bir baytın alt 5 biti tam olarak eşit olasılıklı 32 karakter verir (modulo yanlılığı YOK).
    let code = '';
    for (const byte of randomBytes(RECOVERY_LENGTH)) code += RECOVERY_ALPHABET[byte & 31];
    const hash = AccountStore.recoveryKey(code);
    if (this.recoveryIndex.has(hash)) return this.createRecoveryCode(acc); // çarpışma (pratikte yok): yeniden dene
    const prev = acc.recovery;
    this._dropRecovery(acc);
    acc.recovery = { hash, at: Date.now() };
    this.recoveryIndex.set(hash, acc.id);
    this._dirty = true;
    if (this.persist && !this.flush()) {
      // diske yazılamadı: eski durum geri gelir (kullanıcıya gösterilen kod geçersiz kalmasın)
      this.recoveryIndex.delete(hash);
      acc.recovery = prev || null;
      if (prev) this.recoveryIndex.set(prev.hash, acc.id);
      return { ok: false, reason: 'persist_failed' };
    }
    return { ok: true, code: AccountStore.formatRecovery(code) };
  }

  /** Bu koda ait hesap (yoksa / biçim geçersizse null). Zamanlama: tek Map araması, özet sabit uzunlukta. */
  ownerOfRecovery(input) {
    const c = AccountStore.normalizeRecovery(input);
    if (!c) return null;
    return this.get(this.recoveryIndex.get(AccountStore.recoveryKey(c)));
  }

  /** Hesapta henüz hiçbir ilerleme / satın alım yok mu? (yalnızca böyle bir misafir kurtarmada silinebilir) */
  isPristine(acc) {
    if (!acc) return true;
    const num = (v) => (Number.isFinite(v) ? v : 0);
    return num(acc.matches) === 0 && num(acc.xp) === 0 && num(acc.tokens) === 0 &&
      !acc.link && !acc.recovery && !acc.adsRemoved && !acc.firstPurchaseDone &&
      (!acc.ownedFlags || acc.ownedFlags.length === 0) &&
      (!acc.ownedCosmetics || acc.ownedCosmetics.length === 0) &&
      (!acc.ownedEmotes || acc.ownedEmotes.length === 0) &&
      (!Array.isArray(acc.processedTx) || acc.processedTx.length === 0);
  }

  /**
   * Kurtarma Koduyla hesaba girer: o hesaba YENİ cihaz anahtarı üretilir (eski cihazların oturumu bozulmaz).
   * Oturumdaki hesap (cur) varsa: aynı hesapsa değişmez; boş (ilerlemesiz) bir misafirse silinir;
   * ilerlemesi olan bir misafirse 'has_progress' (veri sessizce kaybolmasın; önce çıkış yapılmalı).
   * Kodlar sağlayıcıdan BAĞIMSIZDIR: Google / Apple kapalıyken (üretim) de çalışır.
   * @returns {{ok:boolean, reason?:string, account?:object, secret?:string}}
   */
  recoverAccount(cur, input) {
    const owner = this.ownerOfRecovery(input);
    if (!owner) return { ok: false, reason: 'bad_code' };
    if (cur && cur.id !== owner.id) {
      if (!this.isPristine(cur)) return { ok: false, reason: 'has_progress' };
    }
    const secret = this._addDeviceSecret(owner);
    if (cur && cur.id !== owner.id) {
      this.accounts.delete(cur.id); // boş misafir kaydı
      this._loadedCount = Math.max(0, this._loadedCount - 1);
      this._dirty = true;
      this.flush();
    } else {
      this._markDirty();
    }
    return { ok: true, account: owner, secret };
  }

  /** İstemciye gösterilecek cüzdan (secret/özet YOK). */
  /** Revizyon B2b-4: yaşayan hesaplardan gelen, yanıt bekleyen arkadaş isteği sayısı (en çok 99; yalnızca okur, kayıt değiştirmez). */
  friendInCount(acc) {
    const list = acc && Array.isArray(acc.friendIn) ? acc.friendIn : [];
    let n = 0;
    for (const id of list) if (this.get(id)) n++;
    return Math.min(99, n);
  }

  wallet(acc) {
    const rank = getRankFromXP(acc.xp);
    if (syncProgress(acc, todayKey())) this._markDirty(); // gece yarısı: günlük görevler yenilenir
    if (this._ensureRankedFlag(acc)) this._markDirty();
    if (ensureCareer(acc)) this._markDirty();
    syncSeason(this, acc, todayKey()); // sezon değiştiyse önceki sezonun hak edilen ödülleri otomatik toplanır (Jeton önce işlenir)
    return {
      tokens: acc.tokens,
      xp: acc.xp,
      rankIndex: rank.rankIndex,
      hasUnlockedRanked: acc.hasUnlockedRanked === true, // Ranked kilidi kalıcı (Revizyon 25)
      ownedFlags: [...acc.ownedFlags],
      equippedFlag: acc.equippedFlag,
      ownedCosmetics: [...(acc.ownedCosmetics || [])],
      ownedEmotes: cleanOwnedEmotes(acc.ownedEmotes),
      earnedCosmetics: this.earnedCosmetics(acc), // maç / zafer / seviye / lig ile kazanılanlar
      equippedCosmetics: normalizeEquipped(acc.equippedCosmetics),
      adsRemoved: acc.adsRemoved,
      adUserId: acc.id,                   // R92: AdMob SSV user_id (hesap kimliği; gizli anahtar DEĞİL)
      ssvRequired: this.ssvRequired === true, // R92: istemci ödüllü reklamda nonce (custom_data) gönderir
      firstPurchaseDone: acc.firstPurchaseDone,
      adsWatched: { ...acc.adsWatched },
      authBonusClaimed: acc.authBonusClaimed,
      name: typeof acc.name === 'string' ? acc.name : null,
      nameChanges: Number.isInteger(acc.nameChanges) ? acc.nameChanges : 0,
      nameChangeCost: this.nameChangeCost(acc),
      recoverySet: !!(acc.recovery && acc.recovery.hash), // Kurtarma Kodu üretilmiş mi (kodun kendisi / özeti GİTMEZ)
      link: acc.link ? { provider: acc.link.provider, label: acc.link.label || null } : null, // Google/Apple bağlı mı (kimlik özeti GİTMEZ)
      linkEnabled: this.linkEnabled === true,
      serverProduction: this.production === true, // istemci: üretim sunucusunda sahte (test) ödeme / giriş / reklam pencereleri HİÇ açılmaz
      authBonusAvailable: !acc.authBonusClaimed && this.authBonusEnabled, // menüde "+10 JETON" vaadi buna bağlı
      loginDay: acc.login ? acc.login.day : 0,                              // toplanan günlük ödül sayısı
      loginClaimedToday: !!acc.login && acc.login.date === todayKey(),
      friendInCount: this.friendInCount(acc), // Revizyon B2b-4: bekleyen gelen arkadaş isteği sayısı (menü rozeti)
      xpBoost: { date: acc.xpBoost ? acc.xpBoost.date : '', count: acc.xpBoost ? acc.xpBoost.count : 0 },
      matches: acc.matches,
      wins: acc.wins,
      hasCompletedTutorial: acc.hasCompletedTutorial === true,
      tutorialDue: this.tutorialDue(acc), // ilk normal maç eğitim odasında oynanır
      lp: acc.lp || 0,
      peakLp: acc.peakLp || 0,
      rankedMatches: acc.rankedMatches || 0,
      rankedWins: acc.rankedWins || 0,
      progress: progressView(acc, todayKey()), // günlük görevler + başarım sayaçları (sunucu)
      season: seasonView(acc, todayKey()),     // sezon: kademe, XP, toplanan kademeler (server/season.js)
      offers: offersView(this, acc, todayKey()), // gelir ürünleri: Başlangıç, Haftalık, Maaş Kartı, Arşiv (server/offers.js)
      career: careerView(acc),                 // kariyer: karo, atılan bomba, bomba türleri, eleme, MVP (server/career.js)
    };
  }

  // ----- Jeton -----
  addTokens(acc, n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return false; // Infinity / NaN / dize: tavana kadar doldurmasın (Revizyon 28 denetimi)
    const v = Math.floor(n);
    if (!(v > 0)) return false;
    acc.tokens = Math.min(MAX_TOKENS, acc.tokens + v);
    this._markDirty();
    return true;
  }

  /** Sıradaki isim değişikliğinin bedeli (Jeton): ilk değişiklik ücretsiz (0). */
  nameChangeCost(acc) {
    const n = Number.isInteger(acc.nameChanges) ? acc.nameChanges : 0;
    return n < STORE_CONFIG.nameChange.freeChanges ? 0 : STORE_CONFIG.nameChange.price;
  }

  /**
   * Komutan adını değiştirir (Revizyon 35). Ad SUNUCUDA doğrulanır (js/data/names.js: uzunluk, karakter, kara liste),
   * bedeli SUNUCU belirler (ilk değişiklik ücretsiz). Yetersiz Jetonda hiçbir şey değişmez. Aynı ada geçmek ücretsiz
   * DEĞİL, hiç işlem değildir (reason same_name; Jeton düşmez, sayaç artmaz).
   */
  setName(acc, raw) {
    if (!acc || typeof acc !== 'object') return { ok: false, reason: 'no_account' };
    const v = validateName(raw);
    if (!v.ok) return { ok: false, reason: v.reason };
    if (typeof acc.name === 'string' && acc.name === v.name) return { ok: false, reason: 'same_name' };
    const cost = this.nameChangeCost(acc);
    if (cost > 0 && !this.spendTokens(acc, cost)) return { ok: false, reason: 'not_enough_tokens', cost };
    acc.name = v.name;
    acc.nameChanges = (Number.isInteger(acc.nameChanges) ? acc.nameChanges : 0) + 1;
    this._markDirty();
    return { ok: true, name: acc.name, paid: cost, nextCost: this.nameChangeCost(acc) };
  }

  /** Yeterliyse düşer. Sunucu defterindeki TEK harcama yolu. */
  spendTokens(acc, n) {
    const v = Math.floor(n);
    if (!(v > 0) || acc.tokens < v) return false;
    acc.tokens -= v;
    this._markDirty();
    return true;
  }

  // ----- XP -----
  addXp(acc, n) {
    const v = Math.floor(n);
    if (!(v > 0)) return getRankFromXP(acc.xp).rankIndex;
    acc.xp += v;
    this._ensureRankedFlag(acc); // Seviye 10'a ulaşıldıysa kalıcı bayrak
    this._markDirty();
    return getRankFromXP(acc.xp).rankIndex;
  }

  recordMatch(acc, won) {
    acc.matches++;
    if (won) acc.wins++;
    this._markDirty();
  }

  /**
   * Ranked LP değişimini işler. LP 0'ın altına inmez.
   * @returns {{before:number, after:number, delta:number}} delta = gerçekte uygulanan fark
   */
  applyLp(acc, delta, { won = false, countMatch = true } = {}) {
    const before = acc.lp || 0;
    const after = Math.max(0, before + Math.trunc(delta));
    acc.lp = after;
    acc.peakLp = Math.max(acc.peakLp || 0, after);
    if (countMatch) {
      acc.rankedMatches = (acc.rankedMatches || 0) + 1;
      if (won) acc.rankedWins = (acc.rankedWins || 0) + 1;
    }
    this._markDirty();
    return { before, after, delta: after - before };
  }

  /** Hesabın lig bilgisi (sunucu tarafı yardımcı). */
  rankedInfo(acc) { return getRankedInfo(acc.lp || 0); }

  // ----- Talepler (ödül / satın alma) -----
  /**
   * @param {object} acc
   * @param {{kind:string, productId?:string, txId?:string, placement?:string, reward?:number}} req
   * @param {{allowTestPurchases:boolean}} env
   * @returns {{ok:boolean, reason?:string, tokens?:number, bonus?:number, productId?:string}}
   */
  claim(acc, req, env) {
    if (!req || typeof req.kind !== 'string') return { ok: false, reason: 'invalid_payload' };
    this._ensureEconomy(acc);

    if (req.kind === 'auth_bonus') {
      // TODO(canlı): Google/Apple kimlik jetonunu sunucuda doğrula ve ödülü DOĞRULANMIŞ KİMLİĞE bağla
      // (bir kimlik, kaç hesap açarsa açsın ömür boyu yalnızca bir kez alır). O zamana kadar üretimde kapalı.
      if (!this.authBonusEnabled) return { ok: false, reason: 'auth_bonus_disabled' };
      if (!acc.link) return { ok: false, reason: 'not_linked' }; // Revizyon 34: ödül yalnızca Google/Apple'a BAĞLI hesaba
      if (acc.authBonusClaimed) return { ok: false, reason: 'already_claimed' };
      acc.authBonusClaimed = true;
      this.addTokens(acc, STORE_CONFIG.authBonusTokens);
      this._markDirty();
      return { ok: true, tokens: STORE_CONFIG.authBonusTokens };
    }

    if (req.kind === 'quest') {
      const res = claimQuest(this, acc, typeof req.id === 'string' ? req.id : '', todayKey());
      if (res.ok) {
        // Görev toplanınca Sezon XP'si de gelir (normal XP'den bağımsız)
        const q = getQuest(res.id);
        res.seasonXp = q ? awardQuestSeasonXp(this, acc, q.tier, todayKey()).gained : 0;
      }
      return res;
    }

    if (req.kind === 'season') {
      // Sezon ödül hattı: tek kademe (tier + track 'free'|'premium' (Elit)|'command' (Komuta)) veya hak edilen hepsi (all: ücretsiz + bilete göre ücretli hatlar).
      const day = todayKey();
      const opts = { track: req.track === 'premium' ? 'premium' : req.track === 'command' ? 'command' : req.track === undefined || req.track === 'free' ? 'free' : 'bad' };
      if (opts.track === 'bad') return { ok: false, reason: 'invalid_track' };
      if (req.all === true) return claimSeasonAll(this, acc, day);
      return claimSeasonTier(this, acc, req.tier, day, opts);
    }

    if (req.kind === 'achievement') {
      return claimAchievement(this, acc, typeof req.id === 'string' ? req.id : '', todayKey());
    }

    if (req.kind === 'daily_login') {
      const today = todayKey();
      if (acc.login.date === today) return { ok: false, reason: 'already_claimed' };
      const table = FREE_TOKENS.dailyLogin;
      const idx = acc.login.day % table.length;
      const base = table[idx];
      // Destekçi: reklam izlemeden günlük 5 x 3 Jeton otomatik eklenir
      const bonus = acc.adsRemoved ? STORE_CONFIG.supporterDailyTokens : 0;
      acc.login = { date: today, day: acc.login.day + 1 };
      this.addTokens(acc, base + bonus);
      this._markDirty();
      return { ok: true, tokens: base + bonus, base, supporterBonus: bonus, day: idx + 1, cycle: table.length };
    }

    if (req.kind === 'ad_reward') {
      if (acc.adsRemoved) return { ok: false, reason: 'ads_removed' }; // Destekçi ödülü zaten otomatik
      const now = Date.now();
      const today = todayKey();
      if (now - acc.lastAdAt < AD_MIN_GAP_MS) return { ok: false, reason: 'too_fast' };
      // R92 SSV: ödül hemen verilir (Google önerisi), nonce doğrulama bekleyene yazılır; doğrulanmayan ödül ihlal sayılır
      if (this.ssvRequired) {
        const gate = this.ssvAdmit(acc, req.nonce, req.placement === 'xp2' ? 'xp2' : 'store', now);
        if (!gate.ok) return gate;
      }

      if (req.placement === 'xp2') {
        // Son maçın XP'sini ikiye katla (günde ADS.xpBoostPerDay kez, maç başına bir kez)
        const used = acc.xpBoost.date === today ? acc.xpBoost.count : 0;
        if (used >= ADS.xpBoostPerDay) return { ok: false, reason: 'daily_limit' };
        if (!(acc.lastMatch.xp > 0) || acc.lastMatch.doubled) return { ok: false, reason: 'nothing_to_boost' };
        const bonus = Math.floor(acc.lastMatch.xp * (ADS.xpBoostMultiplier - 1));
        acc.lastMatch = { ...acc.lastMatch, doubled: true };
        acc.xpBoost = { date: today, count: used + 1 };
        acc.lastAdAt = now;
        const rankIndex = this.addXp(acc, bonus);
        const gifts = this.syncMilestones(acc);
        this._markDirty();
        return { ok: true, xp: bonus, rankIndex, gifts };
      }

      const used = acc.adsWatched.date === today ? acc.adsWatched.count : 0;
      if (!canWatchAd(used)) return { ok: false, reason: 'daily_limit' };
      const reward = ADS.shopExitReward; // miktarı istemci belirleyemez
      acc.adsWatched = { date: today, count: used + 1 };
      acc.lastAdAt = now;
      this.addTokens(acc, reward);
      this._markDirty();
      return { ok: true, tokens: reward };
    }

    if (req.kind === 'salary') return claimSalary(this, acc, todayKey()); // Maaş Kartı: biriken günlükler

    if (req.kind === 'iap') {
      // Mağaza makbuzu doğrulanana kadar sadece test ortamında açıktır.
      // Üretimde (this.production) env.allowTestPurchases ne olursa olsun KAPALI (Revizyon 40, fail-closed).
      if (this.production || !env || !env.allowTestPurchases) return { ok: false, reason: 'purchases_disabled' };
      const txId = typeof req.txId === 'string' ? req.txId.slice(0, 120) : '';
      if (!txId) return { ok: false, reason: 'invalid_payload' };
      if (acc.processedTx.includes(txId)) return { ok: false, reason: 'duplicate' };

      if (req.productId === STORE_CONFIG.removeAds.id) {
        if (acc.adsRemoved) return { ok: false, reason: 'already_owned' };
        acc.adsRemoved = true;
        acc.processedTx = [...acc.processedTx, txId].slice(-50);
        this._markDirty();
        return { ok: true, productId: req.productId };
      }
      if (isOfferProduct(req.productId)) {
        // Gelir ürünleri (Başlangıç / Haftalık / Maaş Kartı): içerik ve fiyat sunucudadır (js/data/offers.js)
        const res = purchaseOffer(this, acc, req.productId, todayKey());
        if (!res.ok) return res;
        acc.processedTx = [...acc.processedTx, txId].slice(-50);
        this._markDirty();
        return res;
      }
      const pkg = IAP.packages.find((p) => p.id === req.productId);
      if (!pkg) return { ok: false, reason: 'unknown_product' };
      const calc = calcIapTokens(pkg, !acc.firstPurchaseDone);
      acc.firstPurchaseDone = true;
      acc.processedTx = [...acc.processedTx, txId].slice(-50);
      this.addTokens(acc, calc.total);
      this._markDirty();
      return { ok: true, productId: pkg.id, tokens: calc.total, bonus: calc.bonus };
    }

    return { ok: false, reason: 'unknown_action' };
  }

  // ----- Ücretsiz Jeton: maç sonu / kilometre taşları -----
  /**
   * Maç sonu avantajları: (1) >= 8 dk'lık maç için Jeton (günde en fazla 3),
   * (2) Destekçi ise günün ilk 3 maçında XP x2, (3) XP x2 reklamı için son maçı kaydet.
   * @returns {{matchTokens:number, xpBonus:number}}
   */
  settleMatchPerks(acc, { xp = 0, elapsedMs = 0 } = {}) {
    this._ensureEconomy(acc);
    const out = { matchTokens: 0, xpBonus: 0 };
    const today = todayKey();
    const mb = FREE_TOKENS.matchBonus;
    if (elapsedMs >= mb.minSeconds * 1000) {
      const used = acc.matchBonus.date === today ? acc.matchBonus.count : 0;
      if (used < mb.maxPerDay) {
        acc.matchBonus = { date: today, count: used + 1 };
        this.addTokens(acc, mb.tokens);
        out.matchTokens = mb.tokens;
      }
    }
    let doubled = false;
    if (acc.adsRemoved && xp > 0) {
      const used = acc.xpBoost.date === today ? acc.xpBoost.count : 0;
      if (used < ADS.xpBoostPerDay) {
        acc.xpBoost = { date: today, count: used + 1 };
        out.xpBonus = Math.floor(xp * (ADS.xpBoostMultiplier - 1));
        this.addXp(acc, out.xpBonus);
        doubled = true;
      }
    }
    acc.lastMatch = { xp, doubled };
    this._markDirty();
    return out;
  }

  /**
   * Tek seferlik hediyeler: yeni seviye, yeni lig, ilk zafer. İDEMPOTENT: sayaç ilerler,
   * aynı hediye iki kez verilmez (XP / LP hangi yoldan gelirse gelsin tekrar çağrılabilir).
   * @returns {{total:number, level:number, league:number, firstWin:number, levelUps:number, leagueUps:number}}
   */
  syncMilestones(acc) {
    this._ensureEconomy(acc);
    const g = acc.grants;
    const level = getRankFromXP(acc.xp).rankIndex + 1;
    const league = getRankedInfo(acc.peakLp || 0).leagueIndex;
    const out = { total: 0, level: 0, league: 0, firstWin: 0, levelUps: 0, leagueUps: 0 };
    if (level > g.level) {
      out.levelUps = level - g.level;
      out.level = out.levelUps * FREE_TOKENS.levelGift;
      g.level = level;
    }
    if (league > g.league) {
      out.leagueUps = league - g.league;
      out.league = out.leagueUps * FREE_TOKENS.leagueGift;
      g.league = league;
    }
    if (!g.firstWin && (acc.wins || 0) > 0) {
      g.firstWin = true;
      out.firstWin = FREE_TOKENS.firstWinGift;
    }
    out.total = out.level + out.league + out.firstWin;
    if (out.total > 0) { this.addTokens(acc, out.total); this._markDirty(); }
    return out;
  }

  buyFlag(acc, flagId) {
    const flag = getFlag(flagId);
    if (!flag) return { ok: false, reason: 'unknown_flag' };
    if (acc.ownedFlags.includes(flag.id)) return { ok: false, reason: 'already_owned' };
    if (flag.earn) return { ok: false, reason: 'earn_only' }; // sezon bayrakları kazanılır, satın alınmaz
    const price = effectivePrice(flag.id, flag.price); // Günün Teklifi: sunucu uygular
    if (!this.spendTokens(acc, price)) return { ok: false, reason: 'not_enough_tokens' };
    acc.ownedFlags.push(flag.id);
    // Revizyon 66: otomatik kuşanma yok
    this._markDirty();
    return { ok: true, flagId: flag.id, paid: price };
  }

  /**
   * Askeri İşaret satın alımı (Jeton). Ücretsiz işaretler satılmaz; zaten sahip olunan tekrar alınmaz.
   * Fiyat js/data/emotes.js -> emotePrice (kozmetik fiyat merdiveni); sunucu hesaplar, istemci beyanı yok sayılır.
   */
  buyEmote(acc, id) {
    const item = typeof id === 'string' ? getEmote(id) : null;
    if (!item) return { ok: false, reason: 'unknown_emote' };
    if (item.free) return { ok: false, reason: 'free_item' };
    if (!Array.isArray(acc.ownedEmotes)) acc.ownedEmotes = [];
    if (acc.ownedEmotes.includes(item.id)) return { ok: false, reason: 'already_owned' };
    const price = emotePrice(item.id);
    if (!Number.isInteger(price) || price <= 0) return { ok: false, reason: 'unknown_emote' };
    if (!this.spendTokens(acc, price)) return { ok: false, reason: 'not_enough_tokens' };
    acc.ownedEmotes.push(item.id);
    this._markDirty();
    return { ok: true, emoteId: item.id, paid: price };
  }

  /**
   * Sezon Bileti satın alımı: level 'elit' (varsayılan) | 'command' (Komuta; Elit sahibi farkı öder). Jeton, sezonda BİR KEZ
   * (yükseltme dahil), İADE YOK. Fiyatı ve sezonu sunucu belirler (js/data/season.js -> SEASON_PREMIUM); istemciden fiyat / sezon alınmaz.
   */
  buySeasonPass(acc, level = 'elit') {
    return buySeasonPremium(this, acc, todayKey(), level);
  }

  /** Arşiv: biten sezonların münhasır ürünü (Jeton; iade yok). Fiyatı ve ürünün arşivde olup olmadığını sunucu belirler. */
  buyArchive(acc, id) {
    return buyArchive(this, acc, id, todayKey());
  }

  /** Kademe Atlatma: Jeton -> Sezon XP'si (sunucu fiyatı belirler; sayı 1..tierSkipMax). İade yok. */
  buyTierSkip(acc, count) {
    return buyTierSkip(this, acc, count, todayKey());
  }

  /** Kazanma koşulu sağlanmış ürün kimlikleri (istatistiklerden türetilir; saklanmaz). */
  earnedCosmetics(acc) {
    return earnedIds(earnStats({
      ...acc,
      rankIndex: getRankFromXP(acc.xp).rankIndex,
      achievements: claimedAchievements(acc), // başarım ödülü kozmetikler
    }));
  }

  /** Satın alınmış VEYA kazanılmış mı? */
  ownsCosmetic(acc, id) {
    if ((acc.ownedCosmetics || []).includes(id)) return true;
    return this.earnedCosmetics(acc).includes(id);
  }

  /** Amblem / çerçeve / sınır / iz / desen / bomba / unvan ... satın alımı (Jeton); satın alınan kuşanılmaz (Revizyon 66). */
  buyCosmetic(acc, id) {
    const item = getCosmetic(id);
    if (!item) return { ok: false, reason: 'unknown_cosmetic' };
    if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
    if (item.earn) return { ok: false, reason: 'earn_only' }; // kazanılır, satın alınmaz
    if (this.ownsCosmetic(acc, item.id)) return { ok: false, reason: 'already_owned' };
    const peak = getRankedInfo(acc.peakLp || 0).leagueIndex;
    if (cosmeticLock(item, peak)) return { ok: false, reason: 'locked' };
    const price = effectivePrice(item.id, item.price); // Günün Teklifi: sunucu uygular
    if (!this.spendTokens(acc, price)) return { ok: false, reason: 'not_enough_tokens' };
    acc.ownedCosmetics.push(item.id);
    // Revizyon 66: satın alınan ürün OTOMATİK kuşanılmaz; oyuncu "KUŞAN"a kendisi basar (mevcut kuşanılan değişmez)
    this._markDirty();
    return { ok: true, cosmeticId: item.id, type: item.type, paid: price };
  }

  /** id = null -> o slottaki kozmetiği çıkar. */
  equipCosmetic(acc, type, id) {
    if (!COSMETIC_SLOTS.includes(type)) return { ok: false, reason: 'unknown_cosmetic' };
    acc.equippedCosmetics = normalizeEquipped(acc.equippedCosmetics);
    if (id === null || id === undefined) {
      acc.equippedCosmetics[type] = null;
    } else {
      const item = getCosmetic(id);
      if (!item || item.type !== type) return { ok: false, reason: 'unknown_cosmetic' };
      if (!this.ownsCosmetic(acc, item.id)) return { ok: false, reason: 'not_owned' };
      acc.equippedCosmetics[type] = item.id;
    }
    this._markDirty();
    return { ok: true };
  }

  /**
   * Set satın alımı: henüz sahip olunmayan parçaların %75'i (setPrice). Parçalar
   * otomatik kuşanılmaz (Revizyon 66). Eksik parça yoksa 'already_owned'.
   */
  buyCosmeticSet(acc, setId) {
    const set = getCosmeticSet(setId);
    if (!set) return { ok: false, reason: 'unknown_set' };
    if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
    const have = new Set([...acc.ownedCosmetics, ...this.earnedCosmetics(acc)]);
    const missing = setMissingItems(set, have);
    if (missing.length === 0) return { ok: false, reason: 'already_owned' };
    const peak = getRankedInfo(acc.peakLp || 0).leagueIndex;
    if (missing.some((c) => cosmeticLock(c, peak))) return { ok: false, reason: 'locked' };
    const cost = setPrice(set, have);
    if (!this.spendTokens(acc, cost)) return { ok: false, reason: 'not_enough_tokens', cost };
    for (const c of missing) acc.ownedCosmetics.push(c.id);
    this._markDirty();
    return { ok: true, setId: set.id, cost, items: missing.length };
  }

  equipFlag(acc, flagId) {
    if (flagId !== null && !acc.ownedFlags.includes(flagId)) return { ok: false, reason: 'not_owned' };
    acc.equippedFlag = flagId;
    this._markDirty();
    return { ok: true };
  }
}
