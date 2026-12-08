// =====================================================================
// VANTAGE: World PvP - js/utils/TestProvidersStub.js
// ÜRETİM DERLEMESİ için TestProviders.js yerine geçen BOŞ yer tutucu (Revizyon 40).
// vite.config.js, `vite build` sırasında TestProviders.js içe aktarımlarını bu dosyaya çevirir; böylece
// TestUI.js ve sahte "Onayla / İptal" pencereleri üretim paketine HİÇ girmez.
//
// Gerçek mağaza (Google Play / App Store), Google / Apple giriş ve reklam ağı bağlanana kadar üretimde
// IAP / Auth / Ads servisleri "BEKLEMEDE" (sağlayıcı yok) çalışır: satın alma, giriş ve ödüllü reklam
// düğmeleri "bu sürümde etkin değil" der; misafir oyun ve oyunun geri kalanı çalışır.
// =====================================================================
export function createTestIapProvider() { return null; }
export function createTestAuthProvider() { return null; }
export function createTestAdProvider() { return null; }
