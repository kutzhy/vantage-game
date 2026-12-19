// =====================================================================
// VANTAGE: World PvP - js/utils/AdMobPlugin.js
// Revizyon 99: `@capacitor-community/admob` eklentisini AÇIKÇA içe aktarır. Capacitor, eklentiyi JS tarafında
// `registerPlugin` ile kaydeder; paket hiç içe aktarılmazsa `window.Capacitor.Plugins.AdMob` kalmayabilir ve reklam sessizce
// "beklemede" kalırdı. Yalnızca main.js bu dosyayı içe aktarır (testler / sunucu bu dosyaya dokunmaz).
// Tarayıcıda (web) eklentinin web gerçeklemesi yüklenir ama KULLANILMAZ: AdMobProvider yalnızca android / ios platformunda kurulur.
// =====================================================================
import { AdMob } from '@capacitor-community/admob';

export { AdMob };
