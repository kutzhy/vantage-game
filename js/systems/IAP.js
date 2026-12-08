// =====================================================================
// VANTAGE: World PvP - js/systems/IAP.js
// Uygulama içi satın alma servisi. Şu an TEST MODUNDA çalışır: gerçek
// ücret alınmaz, onay penceresi ile satın alma simüle edilir.
//
// Ürünler (config.js):
//   - Jeton paketleri: $0.99=120, $2.99=380, $4.99=700, $9.99=1500, $19.99=3300, $49.99=9000, $99.99=20000
//     İlk satın alıma %50 bonus Jeton (bir kez, en fazla 750 Jeton). $4.99 paketi "ELİT + 100 JETON", $9.99 paketi "KOMUTA + 100 JETON"
//   - Gelir ürünleri (Revizyon 35 / D3; js/data/offers.js): Başlangıç Paketi $2.99, Haftalık Teklif $4.99, Maaş Kartı $4.99
//     (içerik ve fiyat SUNUCUDA; istemci yalnızca ürün kimliğini yollar)
//   - "Destekçi Paketi" $5.99 (tüketilemeyen ürün): banner yok + günlük reklamsız ödül
//     + Destekçi amblem/çerçeve/unvan
//
// Gerçek mağaza (Google Play / App Store) Faz 5'te Capacitor eklentisiyle
// `provider` arayüzüne bağlanacaktır:
//   provider = { purchase({productId, priceUSD, title}) -> {ok, transactionId?, reason?},
//                restore() -> {ok, productIds:[]} }
// ÖNEMLİ: Canlıda makbuz doğrulaması ve Jeton yüklemesi SUNUCUDA yapılmalıdır.
// =====================================================================
import { IAP, STORE_CONFIG, calcIapTokens, iapValuePercent } from '../config.js';
import { SEASON_PREMIUM } from '../data/season.js';
import { isOfferProduct, offerProduct } from '../data/offers.js';
import { Emitter } from './Emitter.js';
import { testDialog } from '../utils/TestUI.js';

function resolveMode() {
  try {
    const env = import.meta.env;
    if (env && env.VITE_IAP_MODE) return env.VITE_IAP_MODE;
  } catch (_) { /* Vite dışı ortam */ }
  return 'test';
}

class TestIAPProvider {
  constructor(world) { this.world = world; }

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

export const IAP_REASON_TEXT = Object.freeze({
  cancelled: 'Satın alma iptal edildi.',
  already_owned: 'Bu ürüne zaten sahipsiniz.',
  already_bought: 'Bu haftaki teklifi zaten aldın.',
  already_active: 'Maaş Kartın hâlâ aktif. Son 3 günde yenileyebilirsin.',
  offer_unavailable: 'Bu teklif şu an geçerli değil.',
  unknown_product: 'Bilinmeyen ürün.',
  not_configured: 'Satın alma bu sürümde etkin değil.',
  duplicate: 'Bu işlem zaten işlendi.',
  busy: 'Başka bir işlem sürüyor.',
  offline: 'Sunucuya bağlı değilsiniz.',
  timeout: 'Sunucu yanıt vermedi. Tekrar deneyin.',
  purchases_disabled: 'Satın alma bu sunucuda kapalı.',
  error: 'Satın alma başarısız oldu. Tekrar deneyin.',
});

/**
 * Paket bileti ödedikten sonra kalan Jeton (negatifse 0: paket bileti karşılamaz).
 * level: 'command' (varsayılan, Komuta bedeli) | 'elit' (Elit bedeli).
 */
export function ticketLeftover(pkg, level = 'command') {
  const price = level === 'elit' ? SEASON_PREMIUM.ticketPrice : SEASON_PREMIUM.commandPrice;
  return Math.max(0, pkg.tokens - price);
}

/** Mağaza etiketi: "ELİT + 100 JETON" / "KOMUTA + 100 JETON" (kind verilmezse "BİLET + N JETON"). */
export function ticketLabel(left, kind) {
  const name = kind === 'elit' ? 'ELİT' : kind === 'command' ? 'KOMUTA' : 'BİLET';
  return `${name} + ${left} JETON`;
}

export class IAPService extends Emitter {
  /** @param {import('./ClientWorld.js').ClientWorld} world */
  constructor(world, options = {}) {
    super();
    this.world = world;
    this.mode = options.mode || resolveMode();
    this.provider = this.mode === 'test' ? new TestIAPProvider(world) : null; // gerçek sağlayıcı Faz 5
    this._busy = false;
  }

  get enabled() { return !!this.provider; }

  hasRemoveAds() { return !!this.world.profile.adsRemoved; }

  /**
   * Jeton paketleri; ilk satın alma bonusu hesaplanmış halde.
   * badge: 'popular' (EN POPÜLER, config IAP.popularId) | 'value' (EN AVANTAJLI = en yüksek
   * bonus oranlı paket) | null. valuePct: $0.99 paketine göre ekstra yüzde.
   * ticketLeft / ticketKind: yalnızca bilet paketleri (IAP.ticketPacks) için; paket ilgili bileti (Elit 600 / Komuta 1.400)
   * ödedikten SONRA kalan Jeton (700 -> Elit + 100; 1.500 -> Komuta + 100; ilk alım bonusu SAYILMAZ, etiket sabittir);
   * diğer paketlerde null.
   */
  getTokenPackages() {
    const first = !this.world.profile.firstPurchaseDone;
    const bestPct = Math.max(...IAP.packages.map(iapValuePercent));
    return IAP.packages.map((pkg) => {
      const calc = calcIapTokens(pkg, first);
      const valuePct = iapValuePercent(pkg);
      let badge = null;
      if (valuePct === bestPct && valuePct > 0) badge = 'value';
      else if (pkg.id === IAP.popularId) badge = 'popular';
      const ticketKind = !SEASON_PREMIUM.enabled ? null : pkg.id === IAP.ticketPacks.elit ? 'elit' : pkg.id === IAP.ticketPacks.command ? 'command' : null;
      const ticketLeft = ticketKind ? ticketLeftover(pkg, ticketKind) : null;
      return { ...pkg, base: calc.base, bonus: calc.bonus, total: calc.total, firstPurchaseBonus: first, valuePct, badge, ticketLeft, ticketKind };
    });
  }

  /** Eksik Jetonu karşılayan EN KÜÇÜK paket (yoksa en büyüğü). "Jetonun Yetmiyor" ekranı önerir. */
  suggestPackage(shortfall) {
    const list = this.getTokenPackages();
    return list.find((p) => p.total >= shortfall) || list[list.length - 1];
  }

  async purchaseTokens(packageId) {
    const pkg = IAP.packages.find((p) => p.id === packageId);
    if (!pkg) return { ok: false, reason: 'unknown_product' };
    const calc = calcIapTokens(pkg, !this.world.profile.firstPurchaseDone);

    const res = await this._run(pkg.id, pkg.priceUSD, `${calc.base} Jeton${calc.bonus ? ` + ${calc.bonus} bonus` : ''}`);
    if (!res.ok) return res;

    // Jetonu SUNUCU verir (işlem kimliği ile çift ödül engellenir)
    const claim = await this.world.claim('iap', { productId: pkg.id, txId: res.transactionId });
    if (!claim.ok) return { ok: false, reason: claim.reason || 'error' };
    this._markProcessed(res.transactionId);
    this.emit('purchased', { productId: pkg.id, ...calc });
    return { ok: true, productId: pkg.id, ...calc };
  }

  /**
   * Gelir ürünü: Başlangıç Paketi / Haftalık Teklif / Maaş Kartı (productId: js/data/offers.js).
   * Ödeme sağlayıcıdan geçer; içerik SUNUCUDA verilir (işlem kimliği ile çift ödül engellenir).
   * @returns {Promise<{ok:boolean, reason?:string, productId?:string, tokens?:number, gifts?:string[], payout?:number}>}
   */
  async purchaseOffer(productId) {
    if (!isOfferProduct(productId)) return { ok: false, reason: 'unknown_product' };
    const prod = offerProduct(productId);
    // Ödeme ALINMADAN önce uygunluk: sunucunun reddedeceği bir ürün için mağaza ödemesi hiç başlatılmaz
    const view = this.world.getOffers();
    if (!view.enabled) return { ok: false, reason: 'offer_unavailable' };
    if (productId === 'starter_pack' && !view.starter.available) return { ok: false, reason: view.starter.bought ? 'already_owned' : 'offer_unavailable' };
    if (productId === 'weekly_offer' && !view.weekly.available) return { ok: false, reason: 'already_bought' };
    if (productId === 'salary_card' && !view.salary.canBuy) return { ok: false, reason: 'already_active' };
    const res = await this._run(prod.id, prod.priceUSD, prod.title);
    if (!res.ok) return res;
    const claim = await this.world.claim('iap', { productId: prod.id, txId: res.transactionId });
    if (!claim.ok) return { ok: false, reason: claim.reason || 'error' };
    this._markProcessed(res.transactionId);
    this.emit('purchased', { productId: prod.id });
    return { ok: true, productId: prod.id, tokens: claim.tokens || 0, gifts: Array.isArray(claim.gifts) ? claim.gifts : [], payout: claim.payout || 0 };
  }

  async purchaseRemoveAds() {
    if (this.hasRemoveAds()) return { ok: false, reason: 'already_owned' };
    const prod = STORE_CONFIG.removeAds;
    const res = await this._run(prod.id, prod.priceUSD, 'Destekçi Paketi');
    if (!res.ok) return res;

    const claim = await this.world.claim('iap', { productId: prod.id, txId: res.transactionId });
    if (!claim.ok) return { ok: false, reason: claim.reason || 'error' };
    this._markProcessed(res.transactionId);
    this.emit('purchased', { productId: prod.id });
    return { ok: true, productId: prod.id };
  }

  /** Satın alımları geri yükle (App Store gereksinimi). */
  async restorePurchases() {
    if (!this.enabled) return { ok: false, reason: 'not_configured' };
    try {
      const res = await this.provider.restore();
      if (!res.ok) return { ok: false, reason: 'error' };
      const restored = [];
      if (res.productIds.includes(STORE_CONFIG.removeAds.id) && !this.hasRemoveAds()) {
        this.world.setProfile({ adsRemoved: true });
        restored.push(STORE_CONFIG.removeAds.id);
      }
      return { ok: true, restored };
    } catch (err) {
      console.error('[IAP] Geri yükleme hatası:', err);
      return { ok: false, reason: 'error' };
    }
  }

  async _run(productId, priceUSD, title) {
    if (!this.enabled) return { ok: false, reason: 'not_configured' };
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const res = await this.provider.purchase({ productId, priceUSD, title });
      if (!res || !res.ok) return { ok: false, reason: (res && res.reason) || 'error' };
      if (this.world.profile.processedTx.includes(res.transactionId)) {
        return { ok: false, reason: 'duplicate' }; // çift ödül önleme
      }
      return res;
    } catch (err) {
      console.error('[IAP] Satın alma hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  _markProcessed(txId, extra = {}) {
    const list = [...this.world.profile.processedTx, txId].slice(-50);
    this.world.setProfile({ processedTx: list, ...extra });
  }
}
