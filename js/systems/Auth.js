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
import { COMMON } from '../i18n/tr.js';
import { Emitter } from './Emitter.js';
import { DEV_TOOLS } from '../utils/DevTools.js';
import { createTestAuthProvider } from '../utils/TestProviders.js';

/** Servis modu. ÜRETİM derlemesinde 'test' SEÇİLMEZ ('live' = gerçek sağlayıcı bağlanana kadar "beklemede"). */
function resolveMode() {
  if (!DEV_TOOLS) return 'live';
  try {
    const env = import.meta.env;
    if (env && env.VITE_AUTH_MODE) return env.VITE_AUTH_MODE;
  } catch (_) { /* Vite dışı ortam */ }
  return 'test';
}

export const PROVIDER_LABEL = Object.freeze({ google: 'Google', apple: 'Apple' });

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

/** Giriş / çıkış / silme hatalarının oyuncuya gösterilecek metinleri. */
export const AUTH_REASON_TEXT = Object.freeze({
  cancelled: 'Giriş iptal edildi.',
  not_configured: 'Giriş bu sürümde etkin değil.',
  busy: 'İşlem sürüyor.',
  error: 'İşlem başarısız oldu. Tekrar denenebilir.',
  auth_disabled: 'Hesap bağlama şu an kullanılamıyor.',
  in_match: 'Maçtayken hesap bağlanamaz.',
  account_busy: 'Bu hesap şu an başka bir cihazda maçta.',
  already_linked: 'Bu hesap zaten bağlı. Başka hesaba geçmek için önce çıkış yapılmalı.',
  ip_limited: 'Bu ağdan bugün çok fazla yeni hesap açıldı. Daha sonra tekrar denenebilir.',
  rate_limited: COMMON.rate_limited,
  feature_disabled: COMMON.feature_disabled,
  maintenance: COMMON.maintenance,
  offline: COMMON.offline,
  timeout: COMMON.timeout,
  bad_credentials: 'Kimlik doğrulanamadı.',
  no_account: 'Hesap bulunamadı.',
  persist_failed: 'Sunucu veriyi kaydedemedi. Tekrar denenebilir.',
  invalid_payload: 'Geçersiz istek.',
  bad_code: 'Kurtarma Kodu geçersiz. Kod kontrol edilip tekrar denenmeli.',
  bad_format: 'Kod 10 karakterdir (harf ve rakam). Örnek: ABCDE-FGHJK',
  has_progress: 'Bu cihazdaki hesapta ilerleme var. Önce Ayarlar > Hesap > Çıkış Yap.',
});

/** Kurtarma Kodu: 10 hane, karışmayan 32 karakter (0/O ve 1/I yok). Sunucudaki RECOVERY_ALPHABET ile aynı olmalı. */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_LENGTH = 10;

/** Kullanıcı girdisini temizler (boşluk / tire atılır, büyük harf). Biçim geçersizse null. */
export function normalizeRecoveryInput(input) {
  if (typeof input !== 'string' || input.length > 40) return null;
  const c = input.replace(/[\s\-_.]/g, '').toUpperCase();
  if (c.length !== RECOVERY_LENGTH) return null;
  for (const ch of c) if (!RECOVERY_ALPHABET.includes(ch)) return null;
  return `${c.slice(0, 5)}-${c.slice(5)}`;
}

/** Kurtarma Kodunu iki bloğa böler: 'ABCDE-FGHJK' -> ['ABCDE', 'FGHJK'] (eksikse kalan boş bloklar ''). */
export function recoveryBlocks(code) {
  const c = typeof code === 'string' ? code.replace(/[\s\-_.]/g, '').toUpperCase().slice(0, RECOVERY_LENGTH) : '';
  return [c.slice(0, 5), c.slice(5, 10)];
}

export function authReasonText(reason) {
  return AUTH_REASON_TEXT[reason] || AUTH_REASON_TEXT.error;
}

export class AuthService extends Emitter {
  /** @param {import('./ClientWorld.js').ClientWorld} world */
  constructor(world, options = {}) {
    super();
    this.world = world;
    this.mode = options.mode || resolveMode();
    // Gerçek Google / Apple girişi mağaza hesapları açılınca eklenecek: şimdilik BEKLEMEDE (null).
    this.provider = this.mode === 'test' ? createTestAuthProvider() : null;
    this._busy = false;
  }

  /** Giriş kullanılabilir mi? Test sağlayıcısı, sunucu üretim modundaysa kullanılmaz (bkz. IAPService.enabled). */
  get enabled() {
    if (!this.provider) return false;
    return !(this.provider.isTest && this.world.profile.serverProduction === true);
  }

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
    const begin = await this.beginLink(kind);
    if (!begin.ok) return begin;
    return this.completeLink(begin.identity);
  }

  /**
   * Revizyon 56: İKİ ADIMLI BAĞLAMA, 1. adım. Sağlayıcı penceresi açılır ve oyuncu hesabını seçer; sunucuya HENÜZ bir şey yazılmaz.
   * Arayüz `identity.address` (Google / Apple adresi ya da görünen ad) ile "Bu hesaba bağlanacak: ..." onayını gösterir.
   * @returns {Promise<{ok:boolean, identity?:{kind:string, id:string, address:string, label:string}, reason?:string}>}
   */
  async beginLink(kind = defaultProvider()) {
    if (!this.enabled) return { ok: false, reason: 'not_configured' };
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const id = await this.provider.signIn(kind);
      if (!id || !id.ok) return { ok: false, reason: (id && id.reason) || 'error' };
      const label = id.displayName || PROVIDER_LABEL[kind] || '';
      return { ok: true, identity: { kind, id: id.id, address: id.email || id.displayName || label, label } };
    } catch (err) {
      console.error('[Auth] Giriş hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  /** 2. adım: oyuncu onayladı; hesap sunucuda bağlanır (signIn'in eski ikinci yarısı, davranış AYNI). */
  async completeLink(identity) {
    if (!identity || !identity.id) return { ok: false, reason: 'error' };
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const kind = identity.kind;
      const res = await this.network.request(NET_EVENTS.ACCOUNT_LINK, { provider: kind, subject: identity.id, label: identity.label });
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
   * Kurtarma Kodu üretir (Ayarlar > Hesap). Eski kod geçersiz olur; yeni kod YALNIZCA bu yanıtta gelir (sunucu özetini saklar).
   * @returns {Promise<{ok:boolean, code?:string, reason?:string}>}
   */
  async createRecoveryCode() {
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const net = this.network;
      if (!net || !net.account) return { ok: false, reason: 'no_account' };
      const res = await net.request(NET_EVENTS.ACCOUNT_RECOVERY_CREATE, {});
      if (!res || !res.ok || typeof res.code !== 'string') return { ok: false, reason: (res && res.reason) || 'error' };
      if (res.wallet) this.world._applyWallet(res.wallet);
      return { ok: true, code: res.code };
    } catch (err) {
      console.error('[Auth] Kurtarma kodu üretme hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Kurtarma Koduyla giriş ("Misafir Oyna" ekranı). Sağlayıcı (Google / Apple) GEREKMEZ; üretimde de çalışır.
   * Başarıda sunucunun verdiği yeni cihaz anahtarı kaydedilir ve cüzdan uygulanır.
   * @returns {Promise<{ok:boolean, reason?:string}>}
   */
  async recoverWithCode(input) {
    const code = normalizeRecoveryInput(input);
    if (!code) return { ok: false, reason: 'bad_format' };
    if (this._busy) return { ok: false, reason: 'busy' };
    this._busy = true;
    try {
      const res = await this.network.request(NET_EVENTS.ACCOUNT_RECOVER, { code });
      if (!res || !res.ok) return { ok: false, reason: (res && res.reason) || 'error' };
      if (res.secret && res.accountId) this.network.setAccount({ accountId: res.accountId, secret: res.secret });
      if (res.wallet) this.world._applyWallet(res.wallet);
      this.emit('recovered');
      return { ok: true };
    } catch (err) {
      console.error('[Auth] Kurtarma kodu giriş hatası:', err);
      return { ok: false, reason: 'error' };
    } finally {
      this._busy = false;
    }
  }

  /**
   * Çıkış Yap: sunucudaki bağı çözer, bu cihazdaki kimliği ve yerel profili siler. Hesap SİLİNMEZ (bağlı hesaba tekrar
   * bağlanınca her şey geri gelir). Misafir hesabın kimliği yalnızca bu cihazdaydı: çıkış yaparsa, Kurtarma Kodu üretmediyse ona bir daha ULAŞILAMAZ.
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
