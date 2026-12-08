// =====================================================================
// VANTAGE: World PvP - vite.config.js
// Capacitor, `dist` klasörünü paketler (capacitor.config.json -> webDir).
// Sunucu adresi .env üzerinden okunur (VITE_SERVER_URL), bkz. .env.example.
// =====================================================================
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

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
