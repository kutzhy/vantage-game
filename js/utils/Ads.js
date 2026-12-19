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
import { InterstitialPolicy } from '../systems/AdPolicy.js';
import { INTERSTITIAL } from '../config.js';
import { AgeGate } from '../systems/AgeGate.js';
import { createAdMobProvider } from './AdMobProvider.js';

const MATCH_COUNT_KEY = 'vantage_match_count_v1';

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

/** SSV için tek kullanımlık, tahmin edilemez 24 hex karakterlik nonce (sunucu `custom_data` ile eşler). */
export function makeNonce() {
  try {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.getRandomValues === 'function') {
      const a = new Uint8Array(12);
      c.getRandomValues(a);
      return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (_) { /* yoksay */ }
  return Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

export class AdsService extends Emitter {
  /** @param {import('../systems/ClientWorld.js').ClientWorld} world */
  constructor(world, options = {}) {
    super();
    this.world = world;
    this.mode = options.mode || resolveMode();
    // Test modunda sahte sağlayıcı; canlı modda AdMob (Capacitor eklentisi yoksa null = "beklemede"). Banner YOK.
    this.provider = options.provider !== undefined ? options.provider
      : this.mode === 'test' ? createTestAdProvider() : createAdMobProvider(undefined, null, options.adMobPlugin || null);
    this.ageGate = options.ageGate || new AgeGate();
    this.policy = options.policy || new InterstitialPolicy({ now: options.now });
    this.storage = options.storage !== undefined ? options.storage : (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; } })();
    this.consentOk = false;      // UMP / ATT akışı tamamlandı ve reklam istenebilir
    this._initPromise = null;
    this._inMatchOverride = null;
    this._busy = false;
    this._unsubs = [];
    if (world && typeof world.on === 'function') {
      this._unsubs.push(world.on('matchEnd', () => this._onMatchEnd()));
    }
    this._adActive = false;
    this.startTimeoutMs = options.startTimeoutMs || AD_START_TIMEOUT_MS;
    this.maxWatchMs = options.maxWatchMs || AD_WATCH_MAX_MS;
  }

  /** Reklamlar kullanılabilir mi? Test sağlayıcısı, sunucu üretim modundaysa kullanılmaz (bkz. IAPService.enabled). */
  get enabled() {
    if (!this.provider) return false;
    if (typeof this.provider.init === 'function' && !this.consentOk) return false; // AdMob: UMP / ATT / yaş kapısı tamamlanmadan reklam yok
    return !(this.provider.isTest && this.world.profile.serverProduction === true);
  }

  /** Rıza (UMP) + ATT + SDK başlatma; yaş kapısı geçilmeden ÇALIŞMAZ. Birden fazla çağrı tek akıştır. */
  init() {
    if (this._initPromise) return this._initPromise;
    if (!this.provider || typeof this.provider.init !== 'function') {
      this.consentOk = !!this.provider; // test sağlayıcısında rıza akışı yok
      return Promise.resolve({ ok: !!this.provider, canRequestAds: this.consentOk });
    }
    if (!this.ageGate.isOk()) return Promise.resolve({ ok: false, canRequestAds: false, reason: 'age' });
    this._initPromise = Promise.resolve(this.provider.init({ nonPersonalized: this.ageGate.nonPersonalized() }))
      .then((r) => { this.consentOk = !!(r && r.ok && r.canRequestAds); return r; })
      .catch(() => { this.consentOk = false; return { ok: false, canRequestAds: false }; });
    return this._initPromise;
  }

  /** Kill switch (VANTAGE_FLAGS_OFF=ads) sunucudan gelen listeden. */
  get flagOff() {
    const off = this.world && this.world.live && Array.isArray(this.world.live.off) ? this.world.live.off : [];
    return off.includes('ads');
  }

  /** Bu cihazda biten toplam maç (yeni oyuncu muafiyeti için). */
  get lifetimeMatches() {
    try { return Math.max(this._matches || 0, Number(this.storage && this.storage.getItem(MATCH_COUNT_KEY)) || 0); } catch (_) { return this._matches || 0; }
  }

  _onMatchEnd() {
    this._matches = this.lifetimeMatches + 1;
    try { if (this.storage) this.storage.setItem(MATCH_COUNT_KEY, String(this._matches)); } catch (_) { /* yoksay */ }
    this.policy.noteMatchEnd();
    const delay = INTERSTITIAL.matchEndDelayMs;
    const run = () => { this.showInterstitial({ placement: 'match_end' }); };
    if (this._timer) clearTimeout(this._timer);
    this._timer = typeof setTimeout === 'function' ? setTimeout(run, delay) : null;
  }

  /** Ana menü açıldı (MenuScene). Yalnızca maç sonrası ilk varışta, kısa gecikmeyle reklam denenir. */
  onMenuArrival() {
    const armed = this.policy.consumeMenuArrival();
    if (!armed) return false;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    setTimeout(() => { this.showInterstitial({ placement: 'menu_return', armed: true }); }, INTERSTITIAL.menuReturnDelayMs);
    // Revizyon 98: dönüş değeri "bu varışta reklam GERÇEKTEN gösterilecek mi" (eskiden her maç sonrası true idi; menüdeki özel teklif
    // popup'ı bu yüzden her maç sonrası bastırılıyordu). Politika şimdi uygunsa true.
    return this._menuAdDue();
  }

  _menuAdDue() {
    if (!this.provider || typeof this.provider.showInterstitial !== 'function' || !this.enabled) return false;
    const was = this.policy.menuArmed;
    this.policy.menuArmed = true;
    try { return this.policy.check('menu_return', this._interstitialCtx()).ok === true; } finally { this.policy.menuArmed = was; }
  }

  _interstitialCtx() {
    const w = this.world;
    return {
      adsRemoved: !!(w && w.profile && w.profile.adsRemoved),
      ageOk: this.ageGate.isOk(),
      consentOk: this.consentOk,
      flagOff: this.flagOff,
      lifetimeMatches: this.lifetimeMatches,
      inMatch: this._inMatchOverride !== null ? this._inMatchOverride : !!(w && w.phase === 'playing'),
      busy: this._busy || this._adActive,
    };
  }

  /** Geçiş reklamı göstermeye çalışır. Politika uygun değilse sessizce {shown:false, reason}. */
  async showInterstitial({ placement = 'match_end', armed = false } = {}) {
    if (!this.provider || typeof this.provider.showInterstitial !== 'function' || !this.enabled) return { shown: false, reason: 'not_configured' };
    if (placement === 'menu_return' && armed) this.policy.menuArmed = true; // onMenuArrival tüketti; bu çağrı o varışa aittir
    const verdict = this.policy.check(placement, this._interstitialCtx());
    if (!verdict.ok) return { shown: false, reason: verdict.reason };
    this._busy = true;
    try {
      const res = await this._callProvider({ placement }, 'showInterstitial');
      if (res && res.timedOut) return { shown: false, reason: 'ad_timeout' };
      if (!res || !res.shown) return { shown: false, reason: (res && res.reason) || 'skipped' };
      this.policy.noteShown();
      this.emit('interstitial', { placement });
      return { shown: true };
    } catch (err) {
      console.error('[Ads] Geçiş reklamı hatası:', err);
      return { shown: false, reason: 'error' };
    } finally {
      this._busy = false;
      if (placement === 'menu_return') this.policy.menuArmed = false;
      this._endAd(placement);
    }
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
      // SSV (R92): nonce reklama customData olarak bağlanır; Google geri çağrısı sunucuya bu nonce ile gelir
      const nonce = this.world.profile.ssvRequired ? makeNonce() : '';
      const res = await this._callProvider({
        reward: xp ? 0 : ADS.shopExitReward,
        rewardText: xp ? 'Maç XP\'si x2' : `+${ADS.shopExitReward} Jeton`,
        placement,
        userId: this.world.profile.adUserId || '',
        customData: nonce,
      });
      if (res && res.timedOut) return { ok: false, reason: 'ad_timeout' };
      if (!res || !res.completed) return { ok: false, reason: 'skipped' };

      // Ödülü ve günlük sayacı SUNUCU işler (miktarı istemci belirleyemez)
      const claim = await this.world.claim('ad_reward', nonce ? { placement, nonce } : { placement });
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
  _callProvider(args, method = 'showRewarded') {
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
        .then(() => this.provider[method]({ ...args, onStart }))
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
  ads_removed: 'Destekçi Paketi: reklamsız, ödüller otomatik verilir.',
  ssv_blocked: 'Reklam ödülü bugün doğrulanamadı. Yarın tekrar denenebilir.',
  skipped: 'Reklam tamamlanmadı; ödül verilmedi.',
  busy: 'Bir reklam zaten oynatılıyor.',
  offline: COMMON.offline,
  timeout: COMMON.timeout,
  too_fast: COMMON.rate_limited,
  not_configured: 'Reklamlar bu sürümde etkin değil.',
  ad_timeout: 'Reklam başlatılamadı. Daha sonra tekrar denenebilir.',
  error: 'Reklam yüklenemedi. Daha sonra tekrar denenebilir.',
});
