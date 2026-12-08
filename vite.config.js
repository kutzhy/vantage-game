// =====================================================================
// VANTAGE: World PvP - vite.config.js
// Capacitor, `dist` klasörünü paketler (capacitor.config.json -> webDir).
// Sunucu adresi .env üzerinden okunur (VITE_SERVER_URL), bkz. .env.example.
//
// REVİZYON 40 - TEST ARAYÜZÜ ÜRETİME GİRMEZ:
//   - `vite` geliştirme sunucusunda  : __VANTAGE_DEV_TOOLS__ = true  (sahte ödeme / giriş / reklam pencereleri çalışır)
//   - `vite build` (Render, Capacitor): __VANTAGE_DEV_TOOLS__ = false VE js/utils/TestProviders.js,
//     js/utils/TestProvidersStub.js ile DEĞİŞTİRİLİR; TestUI.js (sahte pencereler) paketin dışında kalır.
//     `npm run build` sonunda scripts/verifyBuild.mjs paketi tarar, kalıntı varsa derleme BAŞARISIZ olur.
// =====================================================================
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REAL_TEST_PROVIDERS = path.resolve(ROOT, 'js/utils/TestProviders.js');
const STUB_TEST_PROVIDERS = path.resolve(ROOT, 'js/utils/TestProvidersStub.js');

/**
 * Üretimde TestProviders.js içe aktarımlarını boş yer tutucuya çevirir. `enabled` = test arayüzü AÇIK mı:
 * false ise (üretim) değiştirme yapılır. Yalnızca gerçek dosya yolu eşleşirse çalışır (başka dosyalara dokunmaz).
 */
export function stripTestProviders(testUiEnabled) {
  return {
    name: 'vantage-strip-test-providers',
    enforce: 'pre',
    resolveId(source, importer) {
      if (testUiEnabled) return null;
      if (!/TestProviders\.js$/.test(source)) return null;
      const base = importer ? path.dirname(importer.split('?')[0]) : ROOT;
      const resolved = path.resolve(base, source);
      return resolved === REAL_TEST_PROVIDERS ? STUB_TEST_PROVIDERS : null;
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  // Test arayüzü YALNIZCA `vite` geliştirme sunucusunda (npm run dev / dev:all) açıktır. `vite build` her zaman kapalı
  // (mode ne olursa olsun) ve `--mode production` ile çalışan sunucu da kapalıdır: şüphede kapalı.
  const testUi = command === 'serve' && mode !== 'production';

  // Üretim derlemesinde sunucu adresi zorunlu: mobil uygulama "localhost"
  // veya telefonun kendi adresine bağlanamaz.
  if (mode === 'production' && !env.VITE_SERVER_URL) {
    throw new Error(
      '[vite] VITE_SERVER_URL tanımlı değil. .env.production dosyasına ' +
        'Render sunucu adresinizi yazın (örn. VITE_SERVER_URL=https://vantage-server.onrender.com). ' +
        'İstemci ve sunucu AYNI Render servisindeyse VITE_SERVER_URL=same-origin yazın.'
    );
  }

  return {
    // Capacitor dosyaları göreli yoldan yükler (file:// / capacitor://)
    base: './',

    plugins: [stripTestProviders(testUi)],

    define: {
      __VANTAGE_DEV_TOOLS__: JSON.stringify(testUi),
    },

    build: {
      outDir: 'dist',
      emptyOutDir: true,
      target: 'es2020',
      sourcemap: false,
      chunkSizeWarningLimit: 1600, // Phaser tek başına ~1.2 MB
      rollupOptions: {
        output: {
          manualChunks: {
            phaser: ['phaser'],
          },
        },
      },
    },

    server: {
      host: true, // telefonla yerel ağdan test için
      port: 5173,
    },

    preview: {
      host: true,
      port: 4173,
    },
  };
});
