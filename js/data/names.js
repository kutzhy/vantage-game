// =====================================================================
// VANTAGE: World PvP - js/data/names.js
// Komutan adı kuralları (Revizyon 35). SAF veri / fonksiyon: istemci ve sunucu AYNI doğrulamayı kullanır.
//
//   - Uzunluk 3..16 karakter (LOBBY.maxNameLength), baştaki / sondaki boşluk atılır, art arda boşluk teke iner
//   - İzin verilen karakterler: harf (Türkçe dahil), rakam, boşluk, nokta, alt çizgi, tire
//   - Temel küfür / hakaret süzgeci: ad harf kıvrımlarından (ı->i, ş->s, 0->o, 1->i, 3->e, 4->a, 5->s, 7->t ...)
//     arındırılıp boşluk / noktalama atılarak taranır ("s.i.k", "s1k" gibi basit kaçamaklar da yakalanır)
//   - İlk değişiklik ücretsizdir; sonrakiler STORE_CONFIG.nameChange.price Jeton (sunucu uygular)
//
// ÖNEMLİ SINIR: kara liste yalnızca en bariz kelimeleri yakalar; yetkili bir moderasyon / şikâyet sistemi DEĞİLDİR
// (bkz. REVIZE_NOTLARI Revizyon 35, dürüst zayıflıklar).
// =====================================================================
import { LOBBY } from '../config.js';
import { COMMON } from '../i18n/tr.js';

export const NAME_RULES = Object.freeze({
  minLength: 3,
  maxLength: LOBBY.maxNameLength,
});

/** Doğrulama red nedenleri -> oyuncuya gösterilen Türkçe metin. */
export const NAME_REASON_TEXT = Object.freeze({
  name_empty: 'İsim boş olamaz.',
  name_too_short: `İsim en az ${NAME_RULES.minLength} karakter olmalı.`,
  name_too_long: `İsim en fazla ${NAME_RULES.maxLength} karakter olabilir.`,
  name_chars: 'İsimde yalnızca harf, rakam, boşluk, nokta, alt çizgi ve tire kullanılabilir.',
  name_blocked: 'Bu isim uygun değil. Başka bir isim seçilmeli.',
  same_name: 'Yeni isim şu anki isimle aynı.',
  not_enough_tokens: COMMON.not_enough_tokens,
  no_account: 'Hesap bağlantısı yok. Bağlantı kontrol edilmeli.',
  rate_limited: COMMON.rate_limited,
  offline: 'Sunucu bağlantısı yok. Bağlanınca tekrar denenebilir.',
  timeout: COMMON.timeout,
  error: 'İsim değiştirilemedi. Tekrar denenebilir.',
});

const ALLOWED = /^[\p{L}\p{N} ._-]+$/u;

// Basit karakter kıvrımı: Türkçe harfler ve yaygın rakam-harf benzetmeleri
const FOLD = Object.freeze({
  'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c',
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i',
});

/** Kara liste taraması için ad: küçük harf, kıvrım, harf dışı her şey atılır. */
export function foldForFilter(raw) {
  let out = '';
  for (const ch of String(raw || '')) {
    const f = FOLD[ch] !== undefined ? FOLD[ch] : ch.toLowerCase();
    if (/[a-z]/.test(f)) out += f;
  }
  return out;
}

// En bariz küfür / hakaret / nefret kökleri (kıvrılmış, ascii). Uzun ve tek anlamlı kökler "içerir" ile aranır;
// kısa / yanlış pozitif riski olanlar (ör. "amina" bir kadın adıdır, "nazim" bir erkek adıdır) yalnızca ad
// TAMAMEN buysa reddedilir.
const BLOCKED_SUBSTR = Object.freeze([
  'orospu', 'kahpe', 'pezevenk', 'yarrak', 'gotveren', 'ibne', 'sikeyim', 'sikerim', 'siktir', 'sikik', 'amcik',
  'aminakoy', 'aminakod', 'gavat', 'serefsiz', 'gerizekali',
  'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'pussy', 'whore', 'slut', 'faggot', 'retard', 'rapist', 'hitler',
  'nigga', 'nigge',
]);
const BLOCKED_EXACT = Object.freeze([
  'amk', 'aq', 'sik', 'sig', 'got', 'oc', 'mk', 'sg', 'mal', 'pic', 'aptal', 'salak', 'ahmak',
  'ass', 'tit', 'tits', 'cum', 'sex', 'dick', 'nazi', 'isis',
]);

/** Ad kara listeye takılıyor mu? */
export function isBlockedName(raw) {
  // Saf rakam / simge dizileri ("455", "717") rakam-harf kıvrımıyla küfür sanılmasın (Bölüm 11, madde 14-B).
  if (!/\p{L}/u.test(String(raw || ''))) return false;
  const f = foldForFilter(raw);
  if (!f) return false;
  if (BLOCKED_EXACT.includes(f)) return true;
  for (const w of BLOCKED_SUBSTR) if (f.includes(w)) return true;
  return false;
}

/**
 * Adı temizler ve doğrular.
 * @returns {{ok:true, name:string}|{ok:false, reason:string}}
 */
export function validateName(raw) {
  if (typeof raw !== 'string') return { ok: false, reason: 'name_empty' };
  let name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, reason: 'name_empty' };
  if ([...name].length < NAME_RULES.minLength) return { ok: false, reason: 'name_too_short' };
  if ([...name].length > NAME_RULES.maxLength) return { ok: false, reason: 'name_too_long' };
  if (!ALLOWED.test(name)) return { ok: false, reason: 'name_chars' };
  if (/^[ ._-]|[ ._-]$/.test(name)) name = name.replace(/^[ ._-]+|[ ._-]+$/g, '');
  if ([...name].length < NAME_RULES.minLength) return { ok: false, reason: 'name_too_short' };
  if (isBlockedName(name)) return { ok: false, reason: 'name_blocked' };
  return { ok: true, name };
}

/** Metin: neden kodundan oyuncuya gösterilecek cümle. */
export function nameReasonText(reason) {
  return NAME_REASON_TEXT[reason] || NAME_REASON_TEXT.error;
}
