// =====================================================================
// VANTAGE: World PvP - js/utils/AdMobProvider.js
// ADMOB ADAPTÖRÜ (Revizyon 92). `@capacitor-community/admob` eklentisine ÇALIŞMA ZAMANINDA erişir
// (window.Capacitor.Plugins.AdMob): paket derlemeye girmez, eklenti yoksa fabrika null döner (reklam "beklemede").
//
// Sağlayıcı arayüzü (Ads.js):
//   init({nonPersonalized}) -> {ok, canRequestAds}   UMP rıza + (iOS) ATT + SDK başlatma
//   showRewarded({rewardText, placement, onStart, userId, customData}) -> Promise<{completed}>   (SSV: userId + customData=nonce)
//   showInterstitial({placement, onStart}) -> Promise<{shown}>
//   cancel()
// Sıra: UMP (AEA/UK/İsviçre/ABD eyaletleri AdMob konsol ayarına göre; diğer ülkede form çıkmaz) -> iOS'ta ATT -> SDK -> ön yükleme.
// ATT reddi: reklam yine istenir (IDFA gönderilmez).
// Banner YOK (kalıcı karar).
// DİKKAT: eklenti API adları eklenti belgesine göre yazıldı; gerçek cihazda doğrulanmadı (REVIZE_NOTLARI R92 eksikler).
// =====================================================================

/** Eklenti olay adları (eklenti belgesindeki sabit dizgeler). */
export const ADMOB_EVENTS = Object.freeze({
  rewarded: 'onRewardedVideoAdReward',
  rewardedDismissed: 'onRewardedVideoAdDismissed',
  rewardedFailedToLoad: 'onRewardedVideoAdFailedToLoad',
  rewardedFailedToShow: 'onRewardedVideoAdFailedToShow',
  rewardedShowed: 'onRewardedVideoAdShowed',
  interstitialDismissed: 'onInterstitialAdDismissed',
  interstitialFailedToLoad: 'onInterstitialAdFailedToLoad',
  interstitialFailedToShow: 'onInterstitialAdFailedToShow',
  interstitialShowed: 'onInterstitialAdShowed',
});

/** AdMob reklam birimleri. Boşsa ya da DEV derlemede Google'ın TEST birimleri kullanılır (canlı reklam kazara gösterilmesin). */
export const ADMOB_TEST_UNITS = Object.freeze({
  android: Object.freeze({ rewarded: 'ca-app-pub-3940256099942544/5224354917', interstitial: 'ca-app-pub-3940256099942544/1033173712' }),
  ios: Object.freeze({ rewarded: 'ca-app-pub-3940256099942544/1712485313', interstitial: 'ca-app-pub-3940256099942544/4411468910' }),
});

function readPlugin(win) {
  try { return (win && win.Capacitor && win.Capacitor.Plugins && win.Capacitor.Plugins.AdMob) || null; } catch (_) { return null; }
}

function platformOf(win) {
  try { return win && win.Capacitor && typeof win.Capacitor.getPlatform === 'function' ? win.Capacitor.getPlatform() : 'web'; } catch (_) { return 'web'; }
}

export class AdMobProvider {
  /**
   * @param {{plugin:object, platform:'android'|'ios', units?:{rewarded?:string, interstitial?:string}, testing?:boolean}} o
   */
  constructor(o) {
    this.plugin = o.plugin;
    this.platform = o.platform;
    this.testing = o.testing !== false; // varsayılan: TEST birimi (üretim derlemesi birimleri açıkça verir)
    const test = ADMOB_TEST_UNITS[o.platform] || ADMOB_TEST_UNITS.android;
    this.units = {
      rewarded: (!this.testing && o.units && o.units.rewarded) || test.rewarded,
      interstitial: (!this.testing && o.units && o.units.interstitial) || test.interstitial,
    };
    this.isTest = false;
    this.canRequestAds = false;
    this._inited = false;
    this._handles = [];
    this._cancel = null;
  }

  /** UMP + ATT + SDK başlatma. Hata vermez; sonuç {ok, canRequestAds}. */
  async init({ nonPersonalized = false } = {}) {
    if (this._inited) return { ok: true, canRequestAds: this.canRequestAds };
    const p = this.plugin;
    try {
      // 1) UMP rıza bilgisi (form yalnızca gerekli bölgede çıkar; AdMob konsolundaki "Gizlilik ve mesajlaşma" ayarı belirler)
      let canRequest = true;
      try {
        const info = await p.requestConsentInfo(nonPersonalized ? { tagForUnderAgeOfConsent: true } : {});
        if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') {
          const after = await p.showConsentForm();
          canRequest = !(after && after.status === 'REQUIRED');
        }
        if (info && info.canRequestAds === false && !(info.status === 'REQUIRED')) canRequest = false;
      } catch (_) { canRequest = true; /* rıza servisi yanıt vermezse AdMob SDK kendi kuralını uygular */ }
      // 2) iOS: ATT (UMP'den SONRA). Reddedilirse reklam yine çalışır, IDFA gönderilmez.
      if (this.platform === 'ios' && typeof p.trackingAuthorizationStatus === 'function') {
        try {
          const st = await p.trackingAuthorizationStatus();
          if (st && st.status === 'notDetermined' && typeof p.requestTrackingAuthorization === 'function') await p.requestTrackingAuthorization();
        } catch (_) { /* yoksay */ }
      }
      // 3) SDK
      await p.initialize({ initializeForTesting: this.testing, ...(nonPersonalized ? { tagForUnderAgeOfConsent: true } : {}) });
      this.canRequestAds = canRequest;
      this._inited = true;
      return { ok: true, canRequestAds: canRequest };
    } catch (err) {
      return { ok: false, canRequestAds: false, error: String(err && err.message ? err.message : err) };
    }
  }

  _once(eventName, fn) {
    // Eklenti addListener -> Promise<PluginListenerHandle>
    const h = this.plugin.addListener(eventName, (...a) => fn(...a));
    this._handles.push(h);
    return h;
  }

  async _clearListeners() {
    const hs = this._handles.splice(0);
    for (const h of hs) {
      try { const r = await h; if (r && typeof r.remove === 'function') await r.remove(); } catch (_) { /* yoksay */ }
    }
  }

  /** Ödüllü reklam. SSV: userId + customData (nonce) reklama bağlanır; sunucu geri çağrıyı bununla eşler. */
  async showRewarded({ onStart, userId, customData } = {}) {
    if (!this._inited || !this.canRequestAds) return { completed: false, reason: 'not_ready' };
    const p = this.plugin;
    return new Promise((resolve) => {
      let rewarded = false;
      let settled = false;
      const done = async (completed, reason) => {
        if (settled) return;
        settled = true;
        this._cancel = null;
        await this._clearListeners();
        resolve(reason ? { completed, reason } : { completed });
      };
      this._cancel = () => done(false, 'cancelled');
      this._once(ADMOB_EVENTS.rewardedShowed, () => { if (typeof onStart === 'function') onStart(); });
      this._once(ADMOB_EVENTS.rewarded, () => { rewarded = true; });
      this._once(ADMOB_EVENTS.rewardedDismissed, () => done(rewarded));
      this._once(ADMOB_EVENTS.rewardedFailedToLoad, () => done(false, 'load_failed'));
      this._once(ADMOB_EVENTS.rewardedFailedToShow, () => done(false, 'show_failed'));
      const opts = { adId: this.units.rewarded, isTesting: this.testing };
      if (userId || customData) opts.ssv = { userId: String(userId || ''), customData: String(customData || '') };
      Promise.resolve()
        .then(() => p.prepareRewardVideoAd(opts))
        .then(() => p.showRewardVideoAd())
        .catch(() => done(false, 'load_failed'));
    });
  }

  /** Geçiş reklamı (ödülsüz). */
  async showInterstitial({ onStart } = {}) {
    if (!this._inited || !this.canRequestAds) return { shown: false, reason: 'not_ready' };
    const p = this.plugin;
    return new Promise((resolve) => {
      let started = false;
      let settled = false;
      const done = async (shown, reason) => {
        if (settled) return;
        settled = true;
        this._cancel = null;
        await this._clearListeners();
        resolve(reason ? { shown, reason } : { shown });
      };
      this._cancel = () => done(started, 'cancelled');
      this._once(ADMOB_EVENTS.interstitialShowed, () => { started = true; if (typeof onStart === 'function') onStart(); });
      this._once(ADMOB_EVENTS.interstitialDismissed, () => done(true));
      this._once(ADMOB_EVENTS.interstitialFailedToLoad, () => done(false, 'load_failed'));
      this._once(ADMOB_EVENTS.interstitialFailedToShow, () => done(false, 'show_failed'));
      Promise.resolve()
        .then(() => p.prepareInterstitial({ adId: this.units.interstitial, isTesting: this.testing }))
        .then(() => p.showInterstitial())
        .catch(() => done(false, 'load_failed'));
    });
  }

  cancel() { if (this._cancel) this._cancel(); }
}

/**
 * Eklenti varsa sağlayıcı kurar, yoksa null (reklam "beklemede"). Birimler üretim derlemesinde Vite ortam değişkeninden:
 *   VITE_ADMOB_ANDROID_REWARDED, VITE_ADMOB_ANDROID_INTERSTITIAL, VITE_ADMOB_IOS_REWARDED, VITE_ADMOB_IOS_INTERSTITIAL
 * Birim yoksa TEST birimi kullanılır (kazara canlı reklam politika ihlalidir).
 */
export function createAdMobProvider(win = typeof window !== 'undefined' ? window : null, env = null, pluginOverride = null) {
  const plugin = pluginOverride || readPlugin(win); // R99: main.js eklentiyi içe aktarıp verir (Capacitor.Plugins kaydına güvenmeden)
  if (!plugin) return null;
  const platform = platformOf(win) === 'ios' ? 'ios' : platformOf(win) === 'android' ? 'android' : null;
  if (!platform) return null;
  let e = env;
  if (!e) { try { e = import.meta.env || {}; } catch (_) { e = {}; } }
  const key = platform === 'ios' ? 'IOS' : 'ANDROID';
  const rewarded = e[`VITE_ADMOB_${key}_REWARDED`];
  const interstitial = e[`VITE_ADMOB_${key}_INTERSTITIAL`];
  const live = !!(rewarded && interstitial && e.VITE_ADMOB_LIVE === '1');
  return new AdMobProvider({ plugin, platform, units: { rewarded, interstitial }, testing: !live });
}
