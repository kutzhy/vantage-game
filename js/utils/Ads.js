// =====================================================================
// VANTAGE: World PvP - js/utils/Ads.js
// Reklam servisi. Şu an TEST MODUNDA çalışır (DOM tabanlı sahte reklam).
//
// Kurallar (config.js -> ADS):
//   - Jeton reklamı: günde en fazla 5, her biri +5 Jeton (Revizyon 33: 3 -> 1; Revizyon 35: 1 -> 5; sınır aynı)
//   - XP x2 reklamı: günde en fazla 3, maç sonunda o maçın XP'sini ikiye katlar
//   - Reklamlar HER ZAMAN gönüllüdür (düğmeye basarak izlenir)
//   - Banner reklam YOK (R58, kalıcı karar; R82'de ölü kod da silindi); gelir yalnızca ödüllü reklamlardan
//   - "Destekçi Paketi" alındıysa ödüller otomatiktir (reklam izlenmez)
//
// Gerçek reklam ağı (AdMob vb.) Faz 5'te Capacitor eklentisiyle
// `provider` arayüzüne bağlanacaktır:
//   provider = { showRewarded({reward, rewardText, placement, onStart}) -> Promise<{completed}>, cancel?() }
//   - onStart(): reklam EKRANDA görünür olunca bir kez çağrılır (oyun sesi bu anda kısılır, yükleme zaman aşımı durur).
//   - Reklam 20 sn içinde başlamazsa ('ad_timeout') ya da 3 dk içinde bitmezse işlem bırakılır, _busy açılır, ödül verilmez.
// =====================================================================
import { ADS, dayKey } from '../config.js';
import { COMMON } from '../i18n/tr.js';
import { Emitter } from '../systems/Emitter.js';
import { DEV_TOOLS } from './DevTools.js';
import { createTestAdProvider } from './TestProviders.js';

/** Servis modu. ÜRETİM derlemesinde 'test' SEÇİLMEZ ('live' = gerçek reklam ağı bağlanana kadar "beklemede"). */
function resolveMode() {
  if (!DEV_TOOLS) return 'live';
  try {
    const env = import.meta.env;
    if (env && env.VITE_ADS_MODE) return env.VITE_ADS_MODE;
  } catch (_) { /* Vite dışı ortam */ }
  return 'test';
}

/** Reklamın başlaması için en çok beklenen süre (yükleme / gösterme) ve başladıktan sonra en uzun izleme süresi (Revizyon 82). */
export const AD_START_TIMEOUT_MS = 20000;
export const AD_WATCH_MAX_MS = 180000;

/** Bugünün anahtarı (Türkiye takvimi, sunucu sayacıyla aynı gün sınırı): YYYY-MM-DD */
export function todayKey() {
  return dayKey(); // Türkiye gece yarısı: sunucu sayacıyla aynı gün sınırı
}

export class AdsService extends Emitter {
  /** @param {import('../systems/ClientWorld.js').ClientWorld} world */
  constructor(world, options = {}) {
    super();
    this.world = world;
    this.mode = options.mode || resolveMode();
    // Gerçek reklam ağı (AdMob vb.) hesaplar açılınca eklenecek: şimdilik BEKLEMEDE (null).
    this.provider = this.mode === 'test' ? createTestAdProvider() : null;
    this._busy = false;
    this._adActive = false;
    this.startTimeoutMs = options.startTimeoutMs || AD_START_TIMEOUT_MS;
    this.maxWatchMs = options.maxWatchMs || AD_WATCH_MAX_MS;
  }

  /** Reklamlar kullanılabilir mi? Test sağlayıcısı, sunucu üretim modundaysa kullanılmaz (bkz. IAPService.enabled). */
  get enabled() {
    if (!this.provider) return false;
    return !(this.provider.isTest && this.world.profile.serverProduction === true);
  }

  /** Bugün kalan Jeton reklamı hakkı. */
  remainingToday() {
    const w = this.world.profile.adsWatched;
    const used = w.date === todayKey() ? w.count : 0;
    return Math.max(0, ADS.maxPerDay - used);
  }

  watchedToday() { return ADS.maxPerDay - this.remainingToday(); }

  /** Bugün kalan XP x2 reklamı hakkı. */
  xpBoostRemaining() {
    const b = this.world.profile.xpBoost || {};
    const used = b.date === todayKey() ? b.count : 0;
    return Math.max(0, ADS.xpBoostPerDay - used);
  }

  canWatch() {
    return this.enabled && !this._busy && !this.world.profile.adsRemoved && this.remainingToday() > 0;
  }

  /** Mağazadaki "Reklam İzle" düğmesinin durumu: her zaman görünür, durumuna göre yazar. */
  storeButtonState() {
    const reward = ADS.shopExitReward;
    const used = this.watchedToday();
    const base = { reward, used, max: ADS.maxPerDay };
    if (this.world.profile.adsRemoved) return { ...base, state: 'supporter' };
    if (!this.enabled) return { ...base, state: 'disabled' };
    if (this.remainingToday() <= 0) return { ...base, state: 'limit' };
    if (this._busy) return { ...base, state: 'busy' };
    return { ...base, state: 'ready' };
  }

  /** Maç sonu "XP x2" düğmesi gösterilebilir mi? */
  canWatchXp() {
    return this.enabled && !this._busy && !this.world.profile.adsRemoved && this.xpBoostRemaining() > 0;
  }

  /**
   * Ödüllü reklam göster. Başarılıysa ödülü SUNUCU verir ve sayacı artırır.
   * @param {{placement?:'store'|'xp2'}} opts  store = +5 Jeton (ADS.shopExitReward), xp2 = son maçın XP'si x2
   * @returns {Promise<{ok:boolean, reward?:number, xp?:number, reason?:string}>}
   */
  async showRewarded({ placement = 'store' } = {}) {
    if (!this.enabled) return { ok: false, reason: 'not_configured' };
    if (this.world.profile.adsRemoved) return { ok: false, reason: 'ads_removed' };
    if (this._busy) return { ok: false, reason: 'busy' };
    const xp = placement === 'xp2';
    if (xp ? this.xpBoostRemaining() <= 0 : this.remainingToday() <= 0) {
      return { ok: false, reason: xp ? 'xp_limit' : 'daily_limit' };
    }

    this._busy = true;
    try {
      const res = await this._callProvider({
        reward: xp ? 0 : ADS.shopExitReward,
        rewardText: xp ? 'Maç XP\'si x2' : `+${ADS.shopExitReward} Jeton`,
        placement,
      });
      if (res && res.timedOut) return { ok: false, reason: 'ad_timeout' };
      if (!res || !res.completed) return { ok: false, reason: 'skipped' };

      // Ödülü ve günlük sayacı SUNUCU işler (miktarı istemci belirleyemez)
      const claim = await this.world.claim('ad_reward', { placement });
      if (!claim.ok) return { ok: false, reason: claim.reason === 'daily_limit' && xp ? 'xp_limit' : claim.reason || 'error' };
      if (xp) {
        this.emit('rewarded', { xp: claim.xp, placement });
        return { ok: true, xp: claim.xp, gifts: claim.gifts || null };
      }
      const granted = claim.tokens || ADS.shopExitReward;
      this.emit('rewarded', { reward: granted, placement });
      return { ok: true, reward: granted };
    } catch (err) {
      console.error('[Ads] Ödüllü reklam hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
      this._endAd(placement);
    }
  }

  /**
   * Sağlayıcıyı zaman aşımıyla çağırır (Revizyon 82). onStart gelene kadar startTimeoutMs, sonra maxWatchMs bekler;
   * süre dolarsa {timedOut:true} döner (varsa provider.cancel() çağrılır) ve geç gelen sonuç YOK SAYILIR (ödül verilmez).
   */
  _callProvider(args) {
    const placement = args.placement;
    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const finish = (fn, val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(val);
      };
      const expire = () => {
        if (done) return;
        try { if (this.provider && typeof this.provider.cancel === 'function') this.provider.cancel(); } catch (_) { /* yoksay */ }
        finish(resolve, { completed: false, timedOut: true });
      };
      timer = setTimeout(expire, this.startTimeoutMs);
      const onStart = () => {
        if (done || this._adActive) return;
        this._adActive = true;
        clearTimeout(timer);
        timer = setTimeout(expire, this.maxWatchMs);
        this.emit('adStart', { placement });
      };
      Promise.resolve()
        .then(() => this.provider.showRewarded({ ...args, onStart }))
        .then((r) => finish(resolve, r), (e) => finish(reject, e));
    });
  }

  _endAd(placement) {
    if (!this._adActive) return;
    this._adActive = false;
    this.emit('adEnd', { placement });
  }
}

export const ADS_REASON_TEXT = Object.freeze({
  daily_limit: `Bugünkü ${ADS.maxPerDay} reklam hakkı doldu. Yarın yenilenir.`,
  xp_limit: `Bugünkü ${ADS.xpBoostPerDay} XP x2 hakkı doldu. Yarın yenilenir.`,
  nothing_to_boost: 'Bu maçın XP\'si zaten ikiye katlandı.',
  ads_removed: 'Destekçi Paketi: ödüller otomatik verilir.',
  skipped: 'Reklam tamamlanmadı; ödül verilmedi.',
  busy: 'Bir reklam zaten oynatılıyor.',
  offline: COMMON.offline,
  timeout: COMMON.timeout,
  too_fast: COMMON.rate_limited,
  not_configured: 'Reklamlar bu sürümde etkin değil.',
  ad_timeout: 'Reklam başlatılamadı. Daha sonra tekrar denenebilir.',
  error: 'Reklam yüklenemedi. Daha sonra tekrar denenebilir.',
});
