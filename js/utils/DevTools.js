// =====================================================================
// VANTAGE: World PvP - js/utils/DevTools.js
// GELİŞTİRME ARAÇLARI KAPISI (Revizyon 40, fail-closed).
//
// Sahte (test) ödeme / giriş / reklam pencereleri YALNIZCA geliştirmede çalışır:
//   - `vite` geliştirme sunucusunda (npm run dev / dev:all) vite.config.js `__VANTAGE_DEV_TOOLS__ = true` tanımlar.
//   - `vite build` (üretim; Render ve Capacitor paketi) `__VANTAGE_DEV_TOOLS__ = false` tanımlar ve test sağlayıcı
//     dosyaları (TestProviders.js / TestUI.js) pakete HİÇ girmez (bkz. vite.config.js, scripts/verifyBuild.mjs).
//   - Node testlerinde (belge / document yok) açıktır: sahte pencereler otomatik onaylanır.
//   - Tarayıcıda tanım YOKSA (ör. farklı bir derleme aracı) KAPALI kalır: şüphede kapalı.
// =====================================================================
/* global __VANTAGE_DEV_TOOLS__ */

/** Geliştirme araçları (test sağlayıcıları, TestUI) açık mı? Derleme zamanında sabitlenir. */
export const DEV_TOOLS =
  typeof __VANTAGE_DEV_TOOLS__ === 'undefined'
    ? typeof document === 'undefined'
    : __VANTAGE_DEV_TOOLS__ === true;
