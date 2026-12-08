// =====================================================================
// VANTAGE: World PvP - js/systems/Auth.js
// Kimlik ve hesap yönetimi (Revizyon 34). Şu an TEST MODUNDA çalışır: gerçek Google / Apple
// hesabı kullanılmaz, cihaza özgü SABİT bir test kimliği üretilir (aynı cihaz = aynı "kullanıcı").
//
//   - Misafir: giriş yapmadan oynama; ilerleme sunucuda, kimlik bu cihazda (localStorage) tutulur
//   - Hesabı Bağla (Google / Apple): misafir hesap sağlayıcı kimliğine bağlanır -> veri (Jeton, XP, kozmetik) AYNEN kalır;
//     kimlik zaten başka bir hesaptaysa o hesaba geçilir ve misafir verisi ona eklenir (sunucu birleştirir)
//   - Çıkış Yap: yalnızca bu cihazın oturumunu kapatır; hesap silinmez, tekrar bağlanınca geri gelir
//   - Hesabı Sil: sunucudaki hesap + yerel veri KALICI silinir (Apple / Google zorunluluğu)
//
// Gerçek giriş Capacitor eklentisiyle `provider` arayüzüne bağlanacaktır:
//   provider = { signIn(kind) -> {ok, id, displayName, reason?}, signOut() }
// ÖNEMLİ: Canlıda sağlayıcı kimliği SUNUCUDA doğrulanmalıdır (şimdilik istemci beyanı). Doğrulama gelene kadar sunucu
// üretimde hesap bağlamayı KAPALI tutar (auth_disabled); ALLOW_UNVERIFIED_AUTH_BONUS=1 ile bilerek açılır.
// =====================================================================
import { STORE_CONFIG, NET_EVENTS } from '../config.js';
import { Emitter } from './Emitter.js';
import { testDialog } from '../utils/TestUI.js';

function resolveMode() {
  try {
    const env = import.meta.env;
    if (env && env.VITE_AUTH_MODE) return env.VITE_AUTH_MODE;
  } catch (_) { /* Vite dışı ortam */ }
  return 'test';
}

export const PROVIDER_LABEL = Object.freeze({ google: 'Google', apple: 'Apple' });
const TEST_ID_KEY = 'vantage_test_identity_v1';

/**
 * Tek "Hesabı Bağla" düğmesinin kullanacağı sağlayıcı. Şimdilik iOS'ta Apple, diğerlerinde Google
 * (ileride platforma göre tek sağlayıcı: Android = Google, iOS = Apple).
 */
export function defaultProvider() {
  try {
    const cap = typeof window !== 'undefined' ? window.Capacitor : null;
    if (cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios') return 'apple';
  } catch (_) { /* yoksay */ }
  return 'google';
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

/** Giriş / çıkış / silme hatalarının oyuncuya gösterilecek metinleri. */
export const AUTH_REASON_TEXT = Object.freeze({
  cancelled: 'Giriş iptal edildi.',
  not_configured: 'Giriş bu sürümde etkin değil.',
  busy: 'İşlem sürüyor.',
  error: 'İşlem başarısız oldu. Tekrar deneyin.',
  auth_disabled: 'Hesap bağlama şu an kullanılamıyor.',
  in_match: 'Maçtayken hesap bağlanamaz.',
  account_busy: 'Bu hesap şu an başka bir cihazda maçta.',
  already_linked: 'Bu hesap zaten bağlı. Başka hesaba geçmek için önce çıkış yap.',
  ip_limited: 'Bu ağdan bugün çok fazla yeni hesap açıldı. Daha sonra tekrar deneyin.',
  rate_limited: 'Çok hızlı denediniz, biraz bekleyin.',
  offline: 'Sunucuya bağlı değilsiniz.',
  timeout: 'Sunucu yanıt vermedi.',
  bad_credentials: 'Kimlik doğrulanamadı.',
  no_account: 'Hesap bulunamadı.',
  persist_failed: 'Sunucu veriyi kaydedemedi. Tekrar deneyin.',
  invalid_payload: 'Geçersiz istek.',
});

export function authReasonText(reason) {
  return AUTH_REASON_TEXT[reason] || AUTH_REASON_TEXT.error;
}

export class AuthService extends Emitter {
  /** @param {import('./ClientWorld.js').ClientWorld} world */
  constructor(world, options = {}) {
    super();
    this.world = world;
    this.mode = options.mode || resolveMode();
    this.provider = this.mode === 'test' ? new TestAuthProvider() : null; // gerçek sağlayıcı Faz 5
    this._busy = false;
  }

  get enabled() { return !!this.provider; }

  get network() { return this.world.network; }

  get isSignedIn() { return this.world.profile.auth.provider !== 'guest'; }

  get providerLabel() {
    const p = this.world.profile.auth.provider;
    return PROVIDER_LABEL[p] || 'Misafir';
  }

  /** Giriş ekranı gerekli mi? Kayıtlı hesap yoksa ya da hesap misafirse evet; bağlı hesap doğrudan menüye girer. */
  needsAuthScreen() {
    const net = this.network;
    if (!net || !net.account) return true;
    return !this.isSignedIn;
  }

  /**
   * Hesabı Google / Apple kimliğine bağlar. Sunucu: kimlik boşsa mevcut (misafir) hesap AYNEN bağlanır; kimlik başka
   * bir hesaptaysa o hesaba geçilir ve misafir Jeton / XP / kozmetik ona eklenir.
   * @param {'google'|'apple'} [kind]
   * @returns {Promise<{ok:boolean, mode?:string, bonus?:number, moved?:object, reason?:string}>}
   */
  async signIn(kind = defaultProvider()) {
    if (!this.enabled) return { ok: false, reason: 'not_configured' };
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const id = await this.provider.signIn(kind);
      if (!id || !id.ok) return { ok: false, reason: (id && id.reason) || 'error' };

      const res = await this.network.request(NET_EVENTS.ACCOUNT_LINK, { provider: kind, subject: id.id, label: id.displayName });
      if (!res || !res.ok) return { ok: false, reason: (res && res.reason) || 'error' };

      // Başka hesaba geçildi / yeni hesap açıldı: yeni cihaz anahtarını kaydet (eski hesap kimliği artık geçersiz)
      if (res.secret && res.accountId) this.network.setAccount({ accountId: res.accountId, secret: res.secret });
      if (res.wallet) this.world._applyWallet(res.wallet);

      let bonus = 0;
      if (!this.world.profile.authBonusClaimed && this.world.profile.authBonusAvailable !== false) {
        const claim = await this.world.claim('auth_bonus'); // bir kez, yalnızca bağlı hesaba; sunucu verir
        if (claim && claim.ok) bonus = claim.tokens || STORE_CONFIG.authBonusTokens;
      }
      this.emit('signedIn', { provider: kind, mode: res.mode, bonus });
      return { ok: true, mode: res.mode, bonus, moved: res.moved || null };
    } catch (err) {
      console.error('[Auth] Giriş hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Çıkış Yap: sunucudaki bağı çözer, bu cihazdaki kimliği ve yerel profili siler. Hesap SİLİNMEZ (bağlı hesaba tekrar
   * bağlanınca her şey geri gelir). Misafir hesabın kimliği yalnızca bu cihazdaydı: çıkış yaparsa ona bir daha ULAŞILAMAZ.
   */
  async signOut() {
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const net = this.network;
      let unbound = false;
      if (net) {
        const r = await net.request(NET_EVENTS.ACCOUNT_LOGOUT, {});
        unbound = !!(r && r.ok);
        net.clearAccount();
        // Sunucuya ulaşılamadıysa soket hâlâ eski hesaba bağlı olabilir: bağlantıyı yenile (yeni soket hesapsız başlar)
        if (!unbound && typeof net.disconnect === 'function') {
          net.disconnect();
          if (typeof net.connect === 'function') net.connect();
        }
      }
      if (this.provider) await this.provider.signOut();
      this.world.resetProfile();
      this.emit('signedOut');
      return { ok: true };
    } catch (err) {
      console.error('[Auth] Çıkış hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Hesabı Sil: sunucu hesabı (accounts.json + yedek) KALICI silinir, ardından yerel kimlik ve profil temizlenir.
   * Sunucuya ulaşılamazsa HİÇBİR ŞEY silinmez (sunucuda veri kalıp yerelde silinmiş görünmesin).
   */
  async deleteAccount() {
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const net = this.network;
      if (net && net.account) {
        const r = await net.request(NET_EVENTS.ACCOUNT_DELETE, { accountId: net.account.accountId, secret: net.account.secret });
        if (!r || !r.ok) {
          // Sunucu hesabı zaten tanımıyorsa (silinmiş / sıfırlanmış) yerel temizlik yine de yapılır
          if (!(r && (r.reason === 'no_account' || r.reason === 'bad_credentials'))) return { ok: false, reason: (r && r.reason) || 'error' };
        }
      }
      if (net) net.clearAccount();
      if (this.provider) await this.provider.signOut();
      this.world.resetProfile();
      this.emit('accountDeleted');
      return { ok: true };
    } catch (err) {
      console.error('[Auth] Hesap silme hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }
}
