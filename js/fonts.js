// =====================================================================
// VANTAGE: World PvP - js/fonts.js
// YAZI TİPLERİ OYUNUN İÇİNDE (Revizyon 91): Google Fonts CDN'i kullanılmaz.
// Paket: @fontsource/rajdhani + @fontsource/black-ops-one (SIL OFL 1.1; gömmeye izin verir).
//
// Yalnızca gerekli alt kümeler içe aktarılır:
//   - latin      -> Ç Ö Ü ç ö ü ı + temel Latin
//   - latin-ext  -> Ğ ğ İ Ş ş
//   - devanagari YOK (Hintçe harfler oyunda kullanılmaz; her ağırlıkta ~30 KB tutar)
// "500.css" gibi alt kümesiz dosyalar da İÇE AKTARILMAZ: onlar devanagari'yi de çeker.
//
// Bu dosyayı yalnızca js/main.js içe aktarır (CSS içe aktarımı Node testlerinde çalışmaz).
// Vite CSS'i derleme sırasında dist/assets altına özet adlarıyla yazar; scripts/verifyBuild.mjs
// 8 dosyanın dist içinde olduğunu denetler (eksikse derleme kırılır).
// Aile adları (Rajdhani, Black Ops One) js/ui/Theme.js ile birebir aynıdır; font-display: swap.
// =====================================================================
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-ext-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-ext-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/rajdhani/latin-ext-700.css';
import '@fontsource/black-ops-one/latin-400.css';
import '@fontsource/black-ops-one/latin-ext-400.css';
