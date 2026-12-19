// =====================================================================
// VANTAGE: World PvP - scripts/verifyBuild.mjs
// ÜRETİM DERLEMESİ DENETİMİ (Revizyon 40). `npm run build` sonunda otomatik çalışır.
//
// dist/ içinde sahte (test) ödeme / giriş / reklam arayüzünden KALINTI varsa derlemeyi BAŞARISIZ sayar (çıkış kodu 1).
// Böylece Render'a / mağazaya sahte "Satın Al / İptal" pencereleri içeren bir paket yanlışlıkla gitmez.
// Revizyon 91: (a) dist içinde Google Fonts CDN adresi (fonts.googleapis.com / fonts.gstatic.com) kalırsa,
// (b) oyunun 8 gömülü yazı tipi dosyasından biri dist içinde yoksa da derleme kırılır
// (yoksa derleme "yeşil" görünür ama oyun sessizce sistem yazısıyla açılırdı).
//
//   node scripts/verifyBuild.mjs [dist-klasörü]
//
// Bilerek geliştirme derlemesi alınıyorsa (örn. yerel deneme) VANTAGE_SKIP_BUILD_VERIFY=1 ile atlanabilir;
// üretim / Render derlemesinde ATLAMAYIN.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Yalnızca test arayüzü dosyalarında bulunan, ASCII (küçültmede bozulmayan) işaretler. */
export const FORBIDDEN_MARKERS = Object.freeze([
  'vantage-testui-style',
  'vantage-test-banner',
  'vantage_test_identity_v1',
  'vt-overlay',
]);

/** Revizyon 91: Google Fonts CDN adresleri (gizlilik + çevrimdışı çalışma için pakette BULUNMAMALI). */
export const CDN_MARKERS = Object.freeze(['fonts.googleapis.com', 'fonts.gstatic.com']);

/**
 * Revizyon 91: dist içinde bulunması GEREKEN gömülü yazı tipi dosyaları (js/fonts.js; Vite adı özetle sonlandırır:
 * rajdhani-latin-500-normal-AbC123.woff2). latin = Ç Ö Ü ı, latin-ext = Ğ İ Ş.
 */
export const REQUIRED_FONT_FILES = Object.freeze([
  ...['500', '600', '700'].flatMap((w) => [
    { label: `Rajdhani ${w} latin`, re: new RegExp(`^rajdhani-latin-${w}-normal.*\\.woff2$`, 'i') },
    { label: `Rajdhani ${w} latin-ext`, re: new RegExp(`^rajdhani-latin-ext-${w}-normal.*\\.woff2$`, 'i') },
  ]),
  { label: 'Black Ops One 400 latin', re: /^black-ops-one-latin-400-normal.*\.woff2$/i },
  { label: 'Black Ops One 400 latin-ext', re: /^black-ops-one-latin-ext-400-normal.*\.woff2$/i },
]);

function walkNames(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walkNames(p, out);
    else out.push(name);
  }
  return out;
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(js|mjs|html|css|map)$/i.test(name)) out.push(p);
  }
  return out;
}

/**
 * @param {string} distDir
 * @param {{requireFonts?: boolean}} [opts] requireFonts (varsayılan true): gömülü yazı tipi dosyaları dist içinde aranır
 * @returns {{ok:boolean, files:number, hits:{file:string, marker:string}[], missingFonts:string[], error?:string}}
 */
export function verifyBuild(distDir, opts = {}) {
  const requireFonts = opts.requireFonts !== false;
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    return { ok: false, files: 0, hits: [], missingFonts: [], error: `${distDir} klasörü yok (önce vite build çalışmalı).` };
  }
  const files = walk(distDir);
  const hits = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const marker of [...FORBIDDEN_MARKERS, ...CDN_MARKERS]) {
      if (text.includes(marker)) hits.push({ file: path.relative(distDir, f), marker });
    }
  }
  const names = requireFonts ? walkNames(distDir) : [];
  const missingFonts = requireFonts ? REQUIRED_FONT_FILES.filter((r) => !names.some((n) => r.re.test(n))).map((r) => r.label) : [];
  return {
    ok: files.length > 0 && hits.length === 0 && missingFonts.length === 0,
    files: files.length,
    hits,
    missingFonts,
    ...(files.length === 0 ? { error: 'dist boş.' } : {}),
  };
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.env.VANTAGE_SKIP_BUILD_VERIFY === '1') {
    console.warn('[verifyBuild] VANTAGE_SKIP_BUILD_VERIFY=1: derleme denetimi ATLANDI (üretimde kullanmayın).');
    process.exit(0);
  }
  const dist = path.resolve(process.argv[2] || 'dist');
  const res = verifyBuild(dist);
  if (!res.ok) {
    console.error('[verifyBuild] BAŞARISIZ: ' + (res.error || 'üretim paketinde yasak kalıntı ya da eksik yazı tipi var.'));
    for (const h of res.hits) console.error(`  - ${h.file}: "${h.marker}"`);
    for (const m of res.missingFonts || []) console.error(`  - eksik yazı tipi dosyası: ${m} (npm install yapıldı mı? js/fonts.js)`);
    process.exit(1);
  }
  console.log(`[verifyBuild] TAMAM: ${res.files} dosya tarandı; test arayüzü ve Google Fonts CDN kalıntısı yok, ${REQUIRED_FONT_FILES.length} gömülü yazı tipi dosyası mevcut.`);
}
