// =====================================================================
// VANTAGE: World PvP - js/utils/TestProviders.js
// TEST sağlayıcıları (sahte ödeme / giriş / reklam). YALNIZCA GELİŞTİRMEDE kullanılır (Revizyon 40).
//
// ÜRETİM DERLEMESİNDE BU DOSYA PAKETE GİRMEZ: vite.config.js, `vite build` sırasında bu dosyayı
// js/utils/TestProvidersStub.js ile değiştirir (stub her fabrikada null döner). Ayrıca her fabrika
// DEV_TOOLS kapalıysa null döner (ikinci savunma). Sahte pencereler (TestUI) yalnızca buradan çağrılır.
//
// Her sağlayıcıda `isTest = true` bulunur: servisler, sunucu üretim modundaysa (cüzdanda serverProduction)
// geliştirme istemcisi bile olsa test sağlayıcısını kullanmaz.
// =====================================================================
import { STORE_CONFIG } from '../config.js';
import { DEV_TOOLS } from './DevTools.js';
import { testDialog, testRewardedAd, cancelTestAd } from './TestUI.js';

const TEST_ID_KEY = 'vantage_test_identity_v1';
const PROVIDER_LABEL = Object.freeze({ google: 'Google', apple: 'Apple' });

class TestIAPProvider {
  constructor(world) { this.world = world; this.isTest = true; }

  async purchase({ productId, priceUSD, title }) {
    const choice = await testDialog({
      title: 'TEST ÖDEMESİ',
      body: `${title}\n$${priceUSD.toFixed(2)}\n(Gerçek ücret alınmaz)`,
      buttons: [{ label: 'Satın Al', primary: true }, { label: 'İptal' }],
    });
    if (choice !== 0) return { ok: false, reason: 'cancelled' };
    await new Promise((r) => setTimeout(r, 700)); // ödeme işleniyor simülasyonu
    const rand = Math.random().toString(36).slice(2, 10);
    return { ok: true, transactionId: `test_${productId}_${Date.now()}_${rand}` };
  }

  async restore() {
    return { ok: true, productIds: this.world.profile.adsRemoved ? [STORE_CONFIG.removeAds.id] : [] };
  }
}

/** Bu cihaza özgü kalıcı test kimliği: çıkış yapıp tekrar bağlanan oyuncu AYNI hesaba döner. */
function testIdentity() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(TEST_ID_KEY);
      if (saved && /^[a-z0-9]{8,24}$/.test(saved)) return saved;
      const fresh = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(TEST_ID_KEY, fresh);
      return fresh;
    }
  } catch (_) { /* yoksay */ }
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8);
}

class TestAuthProvider {
  constructor() { this.isTest = true; }

  async signIn(kind) {
    const label = PROVIDER_LABEL[kind] || kind;
    const choice = await testDialog({
      title: `TEST GİRİŞİ (${label})`,
      body: `Gerçek ${label} hesabı kullanılmaz.\nBu cihaza özgü test kullanıcısı ile devam edilsin mi?`,
      buttons: [{ label: 'Devam Et', primary: true }, { label: 'İptal' }],
    });
    if (choice !== 0) return { ok: false, reason: 'cancelled' };
    await new Promise((r) => setTimeout(r, 500));
    return { ok: true, id: `test_${kind}_${testIdentity()}`, displayName: `Test ${label} Kullanıcısı` };
  }

  async signOut() { return { ok: true }; }
}

class TestAdProvider {
  constructor() { this.isTest = true; }
  showRewarded({ reward, rewardText, onStart }) { return testRewardedAd({ seconds: 3, reward, rewardText, onStart }); }
  showInterstitial({ onStart }) { return testRewardedAd({ seconds: 2, reward: 0, rewardText: 'Test geçiş reklamı', onStart }).then((r) => ({ shown: !!(r && r.completed) })); }
  cancel() { cancelTestAd(); }
}

/** Geliştirme dışında hep null: sahte sağlayıcı hiç oluşturulmaz. */
export function createTestIapProvider(world) { return DEV_TOOLS ? new TestIAPProvider(world) : null; }
export function createTestAuthProvider() { return DEV_TOOLS ? new TestAuthProvider() : null; }
export function createTestAdProvider() { return DEV_TOOLS ? new TestAdProvider() : null; }
