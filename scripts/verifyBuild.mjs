// =====================================================================
// VANTAGE: World PvP - scripts/verifyBuild.mjs
// ÜRETİM DERLEMESİ DENETİMİ (Revizyon 40). `npm run build` sonunda otomatik çalışır.
//
// dist/ içinde sahte (test) ödeme / giriş / reklam arayüzünden KALINTI varsa derlemeyi BAŞARISIZ sayar (çıkış kodu 1).
// Böylece Render'a / mağazaya sahte "Satın Al / İptal" pencereleri içeren bir paket yanlışlıkla gitmez.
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
 * @returns {{ok:boolean, files:number, hits:{file:string, marker:string}[], error?:string}}
 */
export function verifyBuild(distDir) {
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    return { ok: false, files: 0, hits: [], error: `${distDir} klasörü yok (önce vite build çalışmalı).` };
  }
  const files = walk(distDir);
  const hits = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const marker of FORBIDDEN_MARKERS) {
      if (text.includes(marker)) hits.push({ file: path.relative(distDir, f), marker });
    }
  }
  return { ok: files.length > 0 && hits.length === 0, files: files.length, hits, ...(files.length === 0 ? { error: 'dist boş.' } : {}) };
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
    console.error('[verifyBuild] BAŞARISIZ: ' + (res.error || 'üretim paketinde test arayüzü kalıntısı bulundu.'));
    for (const h of res.hits) console.error(`  - ${h.file}: "${h.marker}"`);
    process.exit(1);
  }
  console.log(`[verifyBuild] TAMAM: ${res.files} dosya tarandı, test arayüzü kalıntısı yok.`);
}
