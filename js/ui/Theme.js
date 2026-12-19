// =====================================================================
// VANTAGE: World PvP - js/ui/Theme.js
// "SAVAŞ ODASI" (War Room) renk paleti: TEK GERÇEK KAYNAK.
//
// Tasarım ilkeleri (Revizyon 20: Ciddi Askeri Tema)
//   1) Her şey MAT ve opaktır: parlama, neon, cam, gölge-ışıma YOKTUR. Yüzeyler antrasit / kömür /
//      paslı metal grisidir. Parlak ışıltı yalnızca Mağaza'daki PRESTİJ kozmetiklere aittir (Neon.js).
//   2) Her vurgu rengi TEK anlam taşır:
//        soluk taktik mavi = seçim/bilgi · mat kehribar = altın/gelir · haki/zeytin = asker/başarı
//        kuru kan kırmızısı = tehlike/düşman · pas turuncusu = bomba/uyarı · sönük mor = Jeton/Ranked
//   3) Kendi toprağının sınırı HER ZAMAN açık haki çizgidir (slot rengin ne olursa olsun).
//   4) Metin kontrastı: ana metin / panel >= 12:1, ikincil >= 5:1; her düğme dolgusu üstündeki yazıyla
//      >= 4.5:1 (bkz. onFill(), test t30). Koyu dolgu (zeytin, kan kırmızısı) üstünde AÇIK yazı,
//      açık dolgu (kehribar) üstünde KOYU yazı kullanılır.
//      Revizyon B2b-3 (WCAG AA): textMute, violet ve orange artık bg / panel / card / bar / cardHi yüzeylerinin HEPSİNDE >= 4.5:1.
//      Basamak sırası korunsun diye textDim de biraz açıldı (text > textSoft > textDim > textMute). Renk yalnızca AÇILDI,
//      renk tonu (hue) aynı; yeni sabit eklenmedi. Tonlama (t30): iki basamak arası en az 1 kontrast puanı.
//
// Sayısal (0xRRGGBB, Phaser dolgu) ve CSS ('#rrggbb', metin) biçimleri birlikte verilir.
// 60 oyuncu rengi sunucuyla paylaşıldığı için js/config.js -> PLAYER_COLORS içindedir.
// Anahtar adları (ice, gold, green, red...) eski çağıranlar için korunur; anlamı yukarıdaki tablodadır.
// =====================================================================

import { luminance, contrastRatio, matte } from '../data/colorMath.js';
import { OWN_TERRITORY } from '../config.js';
import { runtime } from './UiRuntime.js';

const css = (n) => '#' + n.toString(16).padStart(6, '0');

/** Sayısal palet. */
export const THEME = Object.freeze({
  // Zemin ve yüzeyler (mat antrasit / kömür)
  bg: 0x0f1012,
  panel: 0x141517,     // ana panel: antrasit
  card: 0x1b1d20,
  cardHi: 0x25282c,
  line: 0x3a3e44,      // panel kenarı: paslı metal grisi
  btn: 0x2b2e33,       // tuş takımı düğmesi
  bar: 0x1d1f22,
  shadow: 0x08090a,
  rivet: 0x7b8088,     // perçin
  scratch: 0x2e3135,   // çizik / aşınma izi
  bevelHi: 0x4a4e55,   // tuşun aydınlık kenarı
  bevelLo: 0x0a0b0c,   // tuşun karanlık kenarı

  // Metin
  text: 0xd1d5db,      // kirli beyaz
  textSoft: 0xb3b8c0,
  textDim: 0x9aa0aa,   // B2b-3: 0x8c929c -> 0x9aa0aa (textMute AA olunca basamak korunur)
  textMute: 0x888e9b,  // mat gri (devre dışı / ipucu); B2b-3: 0x6b7280 -> 0x888e9b (cardHi üstünde 4.5:1)

  // Anlam renkleri. xxx = çizgi / halka rengi, xxxSoft = metin / ikon, xxxDeep = düğme dolgusu
  ice: 0x6a8fb0,       // seçim, bilgi
  iceSoft: 0x9db9d2,
  allyLine: 0x43b19f,       // Revizyon 75: müttefik sınırı: mat deniz camgöbeği, parlama yok (oyuncu renklerinden dE >= 25)
  hotLine: 0xb5622f,        // Revizyon 75: sıcak sınır (savaş): mat pas-kızıl
  iceDeep: 0x3b5c7a,   // soluk taktik mavisi
  gold: 0xc28b35,      // mat kehribar: altın, gelir
  goldSoft: 0xdcb26a,
  goldDeep: 0x3a2a12,
  green: 0x8a9a45,     // haki / zeytin: asker, başarı
  greenSoft: 0xb4bf7c,
  greenDeep: 0x4b5320,
  red: 0xb23a34,       // kuru kan kırmızısı: tehlike, düşman
  redSoft: 0xdc8f88,
  redDeep: 0x8b1a1a,
  orange: 0xc87c36,    // pas turuncusu: bomba, uyarı (B2b-3: 0xc47a35 -> 0xc87c36, cardHi üstünde 4.5:1)
  violet: 0x9588ad,    // sönük mor: Jeton, Ranked (B2b-3: 0x8576a0 -> 0x9588ad, cardHi üstünde 4.5:1)
  violetDeep: 0x4b3f63,
  steel: 0x6b7280,

  // Liderlik madalyaları (Revizyon 26): mat metal tonları, parlama yok. xxxDeep = satır dolgusu
  medalGold: 0xc9a24a,
  medalGoldDeep: 0x3d3014,
  medalSilver: 0xaeb4bd,
  medalSilverDeep: 0x2e3238,
  medalBronze: 0x9c6b3f,
  medalBronzeDeep: 0x38261a,

  // Kendi toprağının sınırı (her zaman sabit): açık haki
  ownBorder: 0xe8ebc8,

  // Harita: GÜNDÜZ OKYANUS, tozlu / desatüre (Revizyon 20). Deniz derin mavi, kıyıya yaklaştıkça açılır;
  // kara tozlu zeytin, yayla toprak kahvesi, boğaz kumu. Deniz ile kara arasındaki parlaklık oranı >= 2
  // olmalı (t29). Oyuncu renkleri üstüne %80 karışır; kendi toprağın kamuflaj yeşilidir (camo).
  water: 0x153f5e,
  waterShallow: 0x4d89a8,
  waterDepthTiles: 6,       // sığ -> derin geçişin karo cinsinden genişliği
  plain: 0x889c6e,
  highland: 0x938766,
  strait: 0xd5ca9f,
  shore: 0xe6e1c6,          // kıyıdaki kara karolarına karışan kumsal rengi
  shoreMix: 0.3,
  mapBg: 0x0d2a40,          // harita dışı / kamera zemini
  tribe: 0x5d5a66,
  ruin: 0x3a2a22,
  ember: 0xb5622f,

  // Kendi bölgenin kamuflaj yeşili (yalnızca kendi toprağın; diğer oyuncu renklerinde yeşil yoktur)
  camo: OWN_TERRITORY.hex,
});

/** CSS (metin) biçimi: aynı anahtarlar. */
export const THEME_CSS = Object.freeze(
  Object.fromEntries(Object.entries(THEME).map(([k, v]) => [k, css(v)]))
);

// ---------------------------------------------------------------------
// RENK YARDIMCILARI (kontrast + mat kozmetik rengi)
// ---------------------------------------------------------------------
// luminance / contrastRatio / matte: js/data/colorMath.js (sunucu ile ortak, saf veri)
export { luminance, contrastRatio, matte };

/** Bu dolgunun üstüne yazılacak okunaklı yazı rengi (sayısal): açık ya da koyu. */
export function onFillColor(fill) {
  return contrastRatio(fill, THEME.text) >= contrastRatio(fill, THEME.panel) ? THEME.text : THEME.panel;
}
/** CSS biçimi. */
export function onFill(fill) {
  return css(onFillColor(fill));
}
/**
 * Koyu zeminde okunur yazı rengi: istenen rengi, zeminle kontrastı >= min olana dek açık griye doğru karıştırır.
 * Nadir / yaygın rozet yazıları (ör. koyu mavi bayrak rengi) kart üstünde silik kalmasın diye.
 */
export function readable(n, bg = THEME.card, min = 4.5) {
  let c = n;
  for (let i = 0; i < 12 && contrastRatio(c, bg) < min; i++) {
    const r = (c >> 16) & 255;
    const g = (c >> 8) & 255;
    const b = c & 255;
    const k = 0.18;
    c = (Math.round(r + (0xd1 - r) * k) << 16) | (Math.round(g + (0xd5 - g) * k) << 8) | Math.round(b + (0xdb - b) * k);
  }
  return c;
}

// ---------------------------------------------------------------------
// TİPOGRAFİ
//   Gövde: Rajdhani (askeri / teknik, dar). Başlıklar, logo ve büyük düğmeler: STENCIL (Black Ops One).
//   GÜVENLİK AĞI (Revizyon 21): açılışta loadFonts() stencil yazı tipinin gerçekten yüklendiğini ve Türkçe
//   harfleri (Ğ ğ Ş ş İ ı Ö ö Ç ç Ü ü) taşıdığını canvas ölçümüyle doğrular. Eksikse tüm başlıklar
//   oyun boyunca Rajdhani (kalın) ile yazılır; karışık görünüm (bazı harfler başka yazı tipinden) olmaz.
//   Tarayıcı düzeyinde de zincir "Black Ops One -> Rajdhani -> sistem" biçimindedir.
//   Hiçbir yazıda gölge / parlama (drop shadow, glow) YOKTUR: mat ve net.
//   Rajdhani aynı punto ile sistem fontundan küçük durur: fs() yazıyı telefonda
//   rahat okunacak şekilde büyütür (ölçek + en az +1 px).
// ---------------------------------------------------------------------
export const FONT_FAMILY = '"Rajdhani", "Arial Narrow", "Roboto Condensed", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY_STENCIL = '"Black Ops One", "Rajdhani", Impact, "Arial Narrow", sans-serif';
export const FONT_DISPLAY_SAFE = FONT_FAMILY; // yedek: başlıklar da Rajdhani
/** Başlık yazı tipi. CANLI BAĞLANTI: applyDisplayFont() değiştirebilir; metin oluşturulurken okunmalıdır. */
export let FONT_DISPLAY = FONT_DISPLAY_STENCIL;
export const FONT_SCALE = 1.16;
export const MIN_TEXT_PX = 11;   // Revizyon 51: en küçük gövde yazısı (piksel, FONT_SCALE sonrası)
export const DISPLAY_SCALE = 1.0; // Black Ops One geniştir: ek büyütme yok

let displayFallback = false;

/** Başlık yazı tipi yedeğe (Rajdhani) düştü mü? */
export function isDisplayFallback() {
  return displayFallback;
}

/** Stencil güvenilir değilse başlıkları Rajdhani'ye çevirir (ok=false) ya da stencil'e döndürür (ok=true). */
export function applyDisplayFont(ok) {
  displayFallback = !ok;
  FONT_DISPLAY = ok ? FONT_DISPLAY_STENCIL : FONT_DISPLAY_SAFE;
  return FONT_DISPLAY;
}

/** Başlık metni için Phaser fontStyle: stencil tek ağırlık, yedek Rajdhani kalın. */
export function displayWeight() {
  return displayFallback ? '700' : 'normal';
}

/** Tasarım punto -> ekran punto (telefon okunabilirliği). */
export function fs(size) {
  // Revizyon 51: ekrandaki GERÇEK punto asla MIN_TEXT_PX'in altına inmez (tasarım 8 = 10 px idi; telefonda soluk renkle okunmuyordu)
  return Math.max(MIN_TEXT_PX, Math.round(size * FONT_SCALE * runtime.textScale + 0.4));
}

/** Başlık puntosu. Stencil geniştir (ek büyütme yok); yedek Rajdhani gövde ölçeğini kullanır. */
export function fsd(size) {
  return displayFallback ? fs(size) : Math.round(size * DISPLAY_SCALE * runtime.textScale);
}

/** Phaser fontStyle: başlık (bold bayrağı + büyük punto) = 700, istatistik/etiket = 600, gövde = 500. */
export function weightFor(size, bold) {
  if (!bold) return '500';
  return size >= 16 ? '700' : '600';
}

/** Başlık stili: stencil tek ağırlık (400) / yedek Rajdhani kalın; gölge yok. */
export function displayStyle(size, color, extra = null) {
  return Object.assign(
    { fontFamily: FONT_DISPLAY, fontSize: `${fsd(size)}px`, fontStyle: displayWeight(), color },
    extra || {}
  );
}

const FONT_SAMPLE = 'AaBbCcÇçĞğİıÖöŞşÜü0123456789%+•'; // Türkçe karakterler latin-ext alt kümesini de indirir

/** Stencil başlıkta mutlaka bulunması gereken harfler: Latin + tüm Türkçe özel harfler. */
export const DISPLAY_GLYPHS = Object.freeze('AaBbCcEeIiOoSsUu0123456789ÇçĞğİıÖöŞşÜü'.split(''));

/**
 * Stencil yazı tipinin kullanılabilirliğini ölçer (saf; ölçüm işlevi dışarıdan verilir, test edilebilir).
 * measure(fontCss, text) -> piksel genişliği.
 * Bir harf yazı tipinde YOKSA tarayıcı onu sıradaki genel yazı tipinden (monospace / serif) çizer ve genişlik
 * o genel yazı tipinin genişliğiyle birebir aynı çıkar. İki ayrı genel yazı tipine karşı ölçülür; harf ancak
 * İKİSİNDE de birebir eşleşirse eksik sayılır.
 * Dönüş: { ok, missing: [harfler] }  (ölçüm yoksa ok=false, missing=['*'])
 */
export function detectDisplayFont(measure, family = 'Black Ops One', glyphs = DISPLAY_GLYPHS) {
  if (typeof measure !== 'function') return { ok: false, missing: ['*'] };
  const missing = [];
  try {
    for (const ch of glyphs) {
      const mono = measure('40px monospace', ch);
      const serif = measure('40px serif', ch);
      const withMono = measure(`40px "${family}", monospace`, ch);
      const withSerif = measure(`40px "${family}", serif`, ch);
      const same = (a, b) => Math.abs(a - b) < 0.01;
      // İKİ genel yazı tipiyle de birebir aynıysa harf yoktur (tek tesadüfi eşleşme yanlış alarm vermesin)
      if (same(withMono, mono) && same(withSerif, serif)) missing.push(ch);
    }
  } catch (e) {
    return { ok: false, missing: ['*'] };
  }
  return { ok: missing.length === 0, missing };
}

let fontReport = { finished: null, ok: null, missing: [], fallback: false };
/** Son yazı tipi denetiminin sonucu (hata ayıklama / test için). */
export function getFontReport() {
  return fontReport;
}

function canvasMeasure() {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    return (font, text) => {
      ctx.font = font;
      return ctx.measureText(text).width;
    };
  } catch (e) {
    return null;
  }
}

/**
 * Yazı tiplerinin yüklenmesini (en çok timeoutMs) bekler, sonra stencil yazı tipini DOĞRULAR:
 * yüklenmediyse ya da Türkçe harflerden biri eksikse başlıklar Rajdhani'ye döner (applyDisplayFont).
 * Tarayıcı dışında (testler) hiçbir şey değiştirmez ve false döner.
 */
export async function loadFonts(timeoutMs = 2500) {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return false;
  const jobs = ['500', '600', '700'].map((w) => document.fonts.load(`${w} 16px "Rajdhani"`, FONT_SAMPLE).catch(() => []));
  jobs.push(document.fonts.load('400 16px "Black Ops One"', FONT_SAMPLE).catch(() => []));
  const done = Promise.all(jobs).then(() => true);
  const timeout = new Promise((res) => setTimeout(() => res(false), timeoutMs));
  const finished = await Promise.race([done, timeout]);
  const verdict = detectDisplayFont(canvasMeasure());
  applyDisplayFont(verdict.ok);
  fontReport = { finished, ok: verdict.ok, missing: verdict.missing, fallback: !verdict.ok };
  if (!verdict.ok && typeof console !== 'undefined') {
    console.warn('[VANTAGE] Stencil yazı tipi kullanılamıyor, başlıklar Rajdhani ile yazılacak. Eksik: ' + verdict.missing.join(' '));
  }
  return finished;
}

// Biyom tonları: arazi taban rengine karıştırılır (harita teması da çalışsın diye).
export const BIOME_TINT = Object.freeze({
  forest: Object.freeze({ rgb: [26, 47, 51], mix: 0.62 }),   // koyu, mavimsi çam (#1a2f33): kamuflaj yeşilinden net ayrılır (ΔE >= 20)
  desert: Object.freeze({ rgb: [200, 170, 104], mix: 0.7 }),   // tozlu kum ocre'si (ova ile farkı >= 40)
  mountain: Object.freeze({ rgb: [124, 128, 136], mix: 0.42 }),
  // Revizyon D 4-C: kutup (|enlem| >= ~66): mat gri-mavi kar / buz. Saf beyaz DEĞİL: kendi halkam (soluk sarı) ve kumsal okunur kalsın.
  polar: Object.freeze({ rgb: [208, 222, 238], mix: 0.6 }),
});

/** Arazi (r,g,b) — karo başına hafif doku farkı eklenir. */
const rgbOf = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
export const TERRAIN_COLORS = Object.freeze({
  water: rgbOf(THEME.water),
  waterShallow: rgbOf(THEME.waterShallow),
  plain: rgbOf(THEME.plain),
  highland: rgbOf(THEME.highland),
  strait: rgbOf(THEME.strait),
  shore: rgbOf(THEME.shore),
});
