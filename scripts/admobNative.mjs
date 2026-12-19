// =====================================================================
// VANTAGE: World PvP - scripts/admobNative.mjs
// ADMOB NATIVE YAMASI (Revizyon 99). `npx cap add android|ios` sonrası native projelere AdMob UYGULAMA kimliğini yazar;
// bu olmadan Google Mobile Ads SDK açılışta çöker ("The Google Mobile Ads SDK was initialized incorrectly").
//
//   node scripts/admobNative.mjs            (npm run admob:native; `npm run cap:sync` bunu otomatik çalıştırır)
//
// Varsayılan: Google'ın ÖRNEK (test) uygulama kimlikleri. Kendi kimliklerinize geçmek için:
//   ADMOB_ANDROID_APP_ID=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY  ADMOB_IOS_APP_ID=ca-app-pub-...~...  npm run admob:native
// Canlıya geçerken VITE_ADMOB_LIVE=1 ise örnek kimlik KULLANILMAZ (kendi kimlikleriniz yoksa betik hata verir).
// Betik tekrar çalıştırılabilir (idempotent); android/ ya da ios/ yoksa o tarafı atlar.
// Reklam BİRİMİ kimlikleri (ödüllü / geçiş) ayrıdır: VITE_ADMOB_* (bkz. .env.example).
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Google'ın örnek uygulama kimlikleri (developers.google.com/admob: "Sample AdMob app ID"). Hesaba bağlı değildir. */
export const SAMPLE_APP_IDS = Object.freeze({
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
});

export const APP_ID_RE = /^ca-app-pub-\d{16}~\d{10}$/;
const ANDROID_KEY = 'com.google.android.gms.ads.APPLICATION_ID';
const SKAN_GOOGLE = 'cstr6suwn9.skadnetwork';
export const TRACKING_TEXT = 'Bu tanımlayıcı, size uygun reklamlar göstermek için kullanılır.';

/** AndroidManifest.xml: APPLICATION_ID meta-data ekler / günceller. @returns {{xml:string, changed:boolean}} */
export function patchAndroidManifest(xml, appId) {
  const tag = `<meta-data android:name="${ANDROID_KEY}" android:value="${appId}" />`;
  const re = new RegExp(`<meta-data[^>]*android:name="${ANDROID_KEY.replace(/\./g, '\\.')}"[^>]*/?>(\\s*</meta-data>)?`);
  if (re.test(xml)) {
    const out = xml.replace(re, tag);
    return { xml: out, changed: out !== xml };
  }
  if (!/<\/application>/.test(xml)) throw new Error('AndroidManifest.xml içinde </application> bulunamadı');
  return { xml: xml.replace(/(\s*)<\/application>/, `\n        ${tag}\n    </application>`), changed: true };
}

/** Info.plist: GADApplicationIdentifier, SKAdNetworkItems (Google) ve NSUserTrackingUsageDescription. */
export function patchInfoPlist(plist, appId, trackingText = TRACKING_TEXT) {
  let out = plist;
  const keyRe = (k) => new RegExp(`<key>${k}</key>\\s*<string>[^<]*</string>`);
  const insertBeforeEnd = (frag) => {
    const i = out.lastIndexOf('</dict>');
    if (i < 0) throw new Error('Info.plist biçimi tanınmadı (</dict> yok)');
    out = out.slice(0, i) + frag + out.slice(i);
  };
  if (keyRe('GADApplicationIdentifier').test(out)) out = out.replace(keyRe('GADApplicationIdentifier'), `<key>GADApplicationIdentifier</key>\n\t<string>${appId}</string>`);
  else insertBeforeEnd(`\t<key>GADApplicationIdentifier</key>\n\t<string>${appId}</string>\n`);
  if (!/<key>NSUserTrackingUsageDescription<\/key>/.test(out)) insertBeforeEnd(`\t<key>NSUserTrackingUsageDescription</key>\n\t<string>${trackingText}</string>\n`);
  if (!/<key>SKAdNetworkItems<\/key>/.test(out)) {
    insertBeforeEnd(`\t<key>SKAdNetworkItems</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>SKAdNetworkIdentifier</key>\n\t\t\t<string>${SKAN_GOOGLE}</string>\n\t\t</dict>\n\t</array>\n`);
  } else if (!out.includes(SKAN_GOOGLE)) {
    out = out.replace(/(<key>SKAdNetworkItems<\/key>\s*<array>)/, `$1\n\t\t<dict>\n\t\t\t<key>SKAdNetworkIdentifier</key>\n\t\t\t<string>${SKAN_GOOGLE}</string>\n\t\t</dict>`);
  }
  return { plist: out, changed: out !== plist };
}

/** Ortamdan kimlikleri seçer; canlıda örnek kimlik yasaktır. */
export function resolveAppIds(env = process.env) {
  const live = env.VITE_ADMOB_LIVE === '1';
  const pick = (own, sample, label) => {
    if (own) {
      if (!APP_ID_RE.test(own)) throw new Error(`${label} biçimi hatalı (ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY bekleniyor): ${own}`);
      return own;
    }
    if (live) throw new Error(`${label} tanımlı değil: VITE_ADMOB_LIVE=1 iken Google örnek kimliği kullanılamaz`);
    return sample;
  };
  return {
    android: pick(env.ADMOB_ANDROID_APP_ID, SAMPLE_APP_IDS.android, 'ADMOB_ANDROID_APP_ID'),
    ios: pick(env.ADMOB_IOS_APP_ID, SAMPLE_APP_IDS.ios, 'ADMOB_IOS_APP_ID'),
    live,
  };
}

/** .env ve .env.production içindeki KEY=VALUE satırları (süreç ortamı bunların ÜSTÜNDEDİR). */
export function readDotEnv(root) {
  const out = {};
  for (const f of ['.env', '.env.production']) {
    const file = path.join(root, f);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

export function run(root = process.cwd(), env = process.env, log = console.log) {
  const ids = resolveAppIds({ ...readDotEnv(root), ...env });
  const res = { android: 'yok', ios: 'yok', ids };
  const man = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(man)) {
    const r = patchAndroidManifest(fs.readFileSync(man, 'utf8'), ids.android);
    if (r.changed) fs.writeFileSync(man, r.xml);
    res.android = r.changed ? 'yazıldı' : 'güncel';
    log(`[admob] Android: ${res.android} (${ids.android}${ids.live ? '' : ' - TEST'})`);
  } else log('[admob] android/ yok: atlandı (önce `npx cap add android`)');
  const plist = path.join(root, 'ios', 'App', 'App', 'Info.plist');
  if (fs.existsSync(plist)) {
    const r = patchInfoPlist(fs.readFileSync(plist, 'utf8'), ids.ios);
    if (r.changed) fs.writeFileSync(plist, r.plist);
    res.ios = r.changed ? 'yazıldı' : 'güncel';
    log(`[admob] iOS: ${res.ios} (${ids.ios}${ids.live ? '' : ' - TEST'})`);
  } else log('[admob] ios/ yok: atlandı (önce `npx cap add ios`)');
  return res;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(); } catch (err) { console.error(`[admob] HATA: ${err.message}`); process.exit(1); }
}
