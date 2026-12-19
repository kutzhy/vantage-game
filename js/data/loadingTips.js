// =====================================================================
// VANTAGE: World PvP - js/data/loadingTips.js
// Revizyon 56: YÜKLEME EKRANI (Seçenek 1A) için askeri ipuçları + saf yardımcılar (testlerde denenir).
// İpuçları oyunun gerçek kurallarıyla (data/howto.js GUIDE_PAGES, Combat.js, Construction.js) tutarlıdır; testler bunu denetler.
// Her ipucu tek / iki satır: yükleme sırasında 4 saniyede bir değişir (Apple: oyuncunun okumaya yetecek süresi olmalı).
// =====================================================================

export const TIP_MS = 4000;       // bir ipucunun ekranda kalma süresi
export const TIP_FADE_MS = 220;   // ipucu geçişi (soluk)
export const SHOW_AFTER_MS = 250; // bundan kısa süren yüklemede ekran HİÇ gösterilmez (yanıp sönme olmasın)
export const GIVE_UP_MS = 25000;  // sunucu yanıt vermezse ekran kendiliğinden kapanır (oyun kendi hata akışını yürütür)

export const LOADING_TIPS = Object.freeze([
  'Kıyı fethinde liman en kısa yoldur: limandan denizin ötesine çıkarma yapılabilir.',
  'İlk 45 sn doğuş koruması vardır; bu sürede kimse saldıramaz.',
  'Erken genişleme çok altın verir; fazla yayılınca asker seyrelir ve savunma açık kalır.',
  'Savunma Karakolu\'nu cepheye kur: menzilindeki düşman kaybı 3 katına çıkar.',
  'SAM\'ı Şehir, Füze Silosu ve Fabrika gibi değerli binalarının yakınına kur.',
  'Fethedilen bina yıkılmaz, fetheden tarafa geçer ve gelirine eklenir.',
  'Fabrika dakikada +12K altın üretir; Şehir asker kapasitesini +25K artırır.',
  'Zafer için haritanın %60\'ını ele geçir; süre dolarsa en çok toprağı olan kazanır.',
  'İttifakı bozan 60 sn [HAİN] damgası alır: ona karşı fetih 2 kat kolaydır.',
  'Savaş gemisi düşman çıkarmasının %70\'ini yok eder ve yabancı ticaret gemilerini limanına çevirir.',
  'Bomba çarptığı yığını komple yıkar; atışlardan sonra ortak bekleme süresi vardır.',
  'Rakibe saldırdığında evdeki askerin %75\'i gider, %25\'i evde kalır.',
]);

/** `elapsedMs` anında gösterilecek ipucu sırası (offset: oturum başına rastgele başlangıç). Saf. */
export function tipIndex(elapsedMs, offset = 0, count = LOADING_TIPS.length) {
  const n = Math.max(1, count | 0);
  const step = Math.max(0, Math.floor(Math.max(0, elapsedMs) / TIP_MS));
  return (((offset | 0) + step) % n + n) % n;
}

/**
 * Yükleme hedef yüzdesi (0..1) GERÇEK adımlardan: sahne hazır %15, sunucuya bağlandı %55, lobiye girildi %100.
 * Ölçülebilir adımlara bağlıdır (belirli ilerleme: Apple / belirsiz beklemeden daha kısa hissettirir). Saf.
 */
export function loadingTarget({ connected = false, joined = false } = {}) {
  if (joined) return 1;
  if (connected) return 0.55;
  return 0.15;
}

/**
 * Gösterilen yüzde hedefe doğru yumuşakça ilerler; ASLA geri gitmez, hedefi geçmez. dtMs: kare süresi. Saf.
 */
export function easeProgress(current, target, dtMs) {
  const cur = Math.max(0, Math.min(1, current));
  const tgt = Math.max(cur, Math.min(1, target));
  if (tgt <= cur) return cur;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / 220);
  const next = cur + (tgt - cur) * k;
  return tgt - next < 0.002 ? tgt : next;
}

export const loadingPercent = (p) => Math.round(Math.max(0, Math.min(1, p)) * 100);

/** Durum satırı (çubuğun üstünde, küçük). */
export function loadingStatus({ connected = false, joined = false } = {}) {
  if (joined) return 'Hazır';
  if (connected) return 'Savaş alanına giriliyor…';
  return 'Sunucuya bağlanılıyor…';
}
