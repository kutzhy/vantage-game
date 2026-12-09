// =====================================================================
// VANTAGE: World PvP - js/data/botNames.js
// Aktif AI Komutan (bot) isimleri (Revizyon 48). Eskiden 10 sabit isim vardı; 60 kişilik maçta 59 botun isimleri tekrar ediyordu.
//
// İsim = RÜTBE + SOYAD ("Yüzbaşı Demir", "Onbaşı Kurt", "Albay Şahin"). Havuz: RANKS x SURNAMES (binden fazla farklı isim).
// Bir maçta her bot FARKLI bir soyad alır (rütbeler rastgele) ve insan oyuncuların adlarıyla çakışmaz.
// Her isim en çok `maxLen` karakterdir (oyuncu adı sınırıyla aynı: LOBBY.maxNameLength = 16).
// Saf JS: sunucu ve istemci aynı dosyayı kullanabilir; rastgelelik dışarıdan verilebilir (testlerde sabit tohum).
// =====================================================================

/** Rütbeler (kısa tutuldu: isim 16 karaktere sığmalı). */
export const BOT_RANKS = Object.freeze([
  'Onbaşı', 'Çavuş', 'Astsubay', 'Teğmen', 'Üsteğmen', 'Yüzbaşı', 'Binbaşı', 'Yarbay', 'Albay', 'Kurmay', 'Komutan', 'Mareşal',
]);

/** Soyadlar (nötr, yaygın Türkçe soyadları ve askeri çağrışımlı sözcükler). 90 adet; hepsi farklıdır. */
export const BOT_SURNAMES = Object.freeze([
  'Demir', 'Kurt', 'Şahin', 'Yıldız', 'Çelik', 'Aslan', 'Kaplan', 'Arslan', 'Doğan', 'Kılıç',
  'Polat', 'Çınar', 'Aksoy', 'Yılmaz', 'Güneş', 'Özkan', 'Tekin', 'Erdem', 'Korkmaz', 'Bozkurt',
  'Karaca', 'Akın', 'Sönmez', 'Uçar', 'Tunç', 'Yalçın', 'Balcı', 'Işık', 'Güler', 'Taş',
  'Bulut', 'Coşkun', 'Ateş', 'Duman', 'Kaya', 'Sarı', 'Eren', 'Oral', 'Çakır', 'Kalkan',
  'Avcı', 'Gökçe', 'Tuna', 'Alp', 'Bora', 'Er', 'Ergin', 'Yiğit', 'Cesur', 'Atılgan',
  'Savaş', 'Kartal', 'Doruk', 'Zirve', 'Fırtına', 'Bayrak', 'Akıncı', 'Tufan', 'Mete', 'Hakan',
  'Timur', 'Turan', 'Ozan', 'Bahadır', 'Gür', 'Sert', 'Pusat', 'Tolga', 'Kemal', 'Selçuk',
  'Orhan', 'Emir', 'Kağan', 'Barış', 'Metin', 'Cengiz', 'Murat', 'Okan', 'Levent', 'Taner',
  'Ufuk', 'Volkan', 'Ersin', 'Gökhan', 'Burak', 'Serkan', 'Tarık', 'Yavuz', 'Kuzey', 'Ilgaz',
]);

/** Tek bir isim en çok kaç karakter olabilir (LOBBY.maxNameLength ile aynı). */
export const BOT_NAME_MAX_LEN = 16;

/** Havuzdaki toplam farklı isim sayısı (uzunluk sınırına uyanlar). */
export function botNamePoolSize() {
  let n = 0;
  for (const s of BOT_SURNAMES) for (const r of BOT_RANKS) if (r.length + 1 + s.length <= BOT_NAME_MAX_LEN) n++;
  return n;
}

/** Aynı karşılaştırma: büyük / küçük harf ve Türkçe i-ı farkı gözetmez. */
const norm = (s) => String(s).toLocaleLowerCase('tr-TR');

/**
 * Bir maç için `count` adet FARKLI bot ismi seçer.
 * @param {number} count kaç isim
 * @param {Iterable<string>} [taken] kullanılmış isimler (insan oyuncular); çakışan isim ve soyad kullanılmaz
 * @param {()=>number} [rng] 0..1 üreteç (varsayılan Math.random)
 * @returns {string[]} count uzunluğunda, tekrarsız isim listesi
 */
export function pickBotNames(count, taken = [], rng = Math.random) {
  const want = Math.max(0, Math.floor(Number(count) || 0));
  const used = new Set();
  for (const t of taken) used.add(norm(t));

  // Fisher-Yates ile soyad sırası
  const pool = BOT_SURNAMES.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const out = [];
  const seen = new Set(used);
  const tryName = (name) => {
    const k = norm(name);
    if (seen.has(k)) return false;
    seen.add(k);
    out.push(name);
    return true;
  };

  // 1. tur: her bot farklı soyad. Rütbe rastgele; sığmazsa daha kısa bir rütbe denenir.
  for (const s of pool) {
    if (out.length >= want) break;
    const start = Math.floor(rng() * BOT_RANKS.length);
    for (let k = 0; k < BOT_RANKS.length; k++) {
      const r = BOT_RANKS[(start + k) % BOT_RANKS.length];
      if (r.length + 1 + s.length > BOT_NAME_MAX_LEN) continue;
      if (tryName(`${r} ${s}`)) break;
    }
  }
  // 2. tur (yalnızca istek soyad sayısını aşarsa): aynı soyad farklı rütbeyle
  let guard = 0;
  while (out.length < want && guard++ < 5000) {
    const s = BOT_SURNAMES[Math.floor(rng() * BOT_SURNAMES.length)];
    const r = BOT_RANKS[Math.floor(rng() * BOT_RANKS.length)];
    if (r.length + 1 + s.length <= BOT_NAME_MAX_LEN) tryName(`${r} ${s}`);
  }
  // Son çare (olağan dışı): numaralı isim
  for (let i = 1; out.length < want; i++) tryName(`Kmd. AI-${i}`);
  return out;
}
