// =====================================================================
// VANTAGE: World PvP - server/envGuard.js
// ORTAM KAPISI (Revizyon 40): "güvenli varsayılan" (fail-closed).
//
// Eski kural şöyleydi: "NODE_ENV production DEĞİLSE veya ALLOW_*=1 İSE izin ver". Bu, Render'da
// ALLOW_TEST_PURCHASES=1 unutulursa üretimde de test satın almayı AÇIK bırakıyordu.
//
// Yeni kural: PRODUCTION'da test satın alma ve doğrulanmamış hesap bağlama / bağlama ödülü,
// ALLOW_* değişkenleri ne olursa olsun HER ZAMAN kapalıdır. ALLOW_* yalnızca geliştirmede etkilidir.
//
// "Üretim" şu durumlarda sayılır (biri yeterli):
//   - NODE_ENV büyük / küçük harf ve boşluk fark etmeksizin "production"
//   - Bilinen bir barındırma ortamı değişkeni var (Render: RENDER / RENDER_SERVICE_ID / RENDER_EXTERNAL_URL,
//     Railway, Fly.io, Heroku, Cloud Run). Böylece NODE_ENV unutulsa bile Render'da kapı kapalı kalır.
//   - VANTAGE_FORCE_PRODUCTION=1 (bilerek zorlamak için)
//
// Bu dosya DOSYA / AĞ OKUMAZ; yalnızca verilen env nesnesine bakar (testlerde kolayca denenir).
// =====================================================================

/** Bu değişkenlerden biri doluysa süreç bir barındırma (üretim) ortamında çalışıyor demektir. */
export const HOSTING_MARKERS = Object.freeze([
  'RENDER',
  'RENDER_SERVICE_ID',
  'RENDER_EXTERNAL_URL',
  'RAILWAY_ENVIRONMENT',
  'FLY_APP_NAME',
  'DYNO',
  'K_SERVICE',
]);

/** Üretim ortamında bilerek yok sayılan (kilitli) geliştirme bayrakları. */
export const DEV_ONLY_FLAGS = Object.freeze(['ALLOW_TEST_PURCHASES', 'ALLOW_UNVERIFIED_AUTH_BONUS']);

const isSet = (v) => typeof v === 'string' && v.trim() !== '' && v.trim() !== '0' && v.trim().toLowerCase() !== 'false';

/**
 * Süreç üretimde mi? (fail-closed: şüphede üretim sayılır)
 * @param {Record<string,string|undefined>} [env]
 */
export function isProductionEnv(env = process.env) {
  const nodeEnv = typeof env.NODE_ENV === 'string' ? env.NODE_ENV.trim().toLowerCase() : '';
  if (nodeEnv === 'production') return true;
  if (env.VANTAGE_FORCE_PRODUCTION === '1') return true;
  for (const key of HOSTING_MARKERS) if (isSet(env[key])) return true;
  return false;
}

/**
 * Ortam bayraklarını çözer.
 * @param {Record<string,string|undefined>} [env]
 * @returns {{
 *   production: boolean,
 *   allowTestPurchases: boolean,
 *   allowUnverifiedAuth: boolean,
 *   ignored: string[],     // üretimde "1" verilmesine rağmen YOK SAYILAN bayraklar
 *   warnings: string[]     // açılışta günlüğe yazılacak Türkçe uyarılar
 * }}
 */
export function resolveEnvFlags(env = process.env) {
  const production = isProductionEnv(env);
  const ignored = [];
  const warnings = [];

  if (production) {
    for (const name of DEV_ONLY_FLAGS) {
      if (isSet(env[name])) {
        ignored.push(name);
        warnings.push(
          `[GÜVENLİK] ${name} üretimde YOK SAYILDI (fail-closed). Bu değişkeni Render > Environment bölümünden silin.`
        );
      }
    }
  }
  return {
    production,
    // Geliştirmede (production değilken) ikisi de varsayılan AÇIK; üretimde ALLOW_* değeri ne olursa olsun KAPALI.
    allowTestPurchases: !production,
    allowUnverifiedAuth: !production,
    ignored,
    warnings,
  };
}

/** Açılış özeti (tek satır, sırları içermez). */
export function describeEnv(flags) {
  return flags.production
    ? '[ortam] ÜRETİM: test satın alma KAPALI, doğrulanmamış hesap bağlama KAPALI, test ödülleri KAPALI.'
    : '[ortam] GELİŞTİRME: test satın alma ve test hesap bağlama AÇIK (yalnızca yerel / test için).';
}
