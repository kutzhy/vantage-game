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

// Revizyon B2b: Latin harf ailesi (ß, ø, æ ...) ve yaygın aksan kıvrımı; her aksanlı harf NFD ile ana harfe iner
const LATIN_EXTRA = Object.freeze({ 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'Ø': 'o', 'Æ': 'ae', 'Œ': 'oe', 'Ł': 'l', 'Đ': 'd' });

// Kiril / Yunan "benzer görünen" harfler -> Latin (karışık yazı: "fuсk" içindeki Kiril с gibi)
const HOMOGLYPH = Object.freeze({
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'з': '3', 'і': 'i', 'ї': 'i', 'ј': 'j', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c',
  'т': 't', 'у': 'y', 'х': 'x', 'ѕ': 's', 'ь': 'b', 'ү': 'y', 'һ': 'h',
  'α': 'a', 'β': 'b', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ν': 'v', 'η': 'n', 'μ': 'u',
});

/** Kara liste taraması için ad: küçük harf, kıvrım, harf dışı her şey atılır. */
export function foldForFilter(raw) {
  let out = '';
  for (const ch of String(raw || '').normalize('NFC')) {
    let f = FOLD[ch];
    if (f === undefined) f = LATIN_EXTRA[ch];
    if (f === undefined) f = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (FOLD[f] !== undefined) f = FOLD[f];
    for (const c of f) if (c >= 'a' && c <= 'z') out += c;
  }
  return out;
}

/** Karışık yazı hilesi için: Kiril / Yunan benzerleri Latin'e çevrilip aynı süzgeçten geçirilir. */
function foldHomoglyph(raw) {
  let mapped = '';
  for (const ch of String(raw || '').normalize('NFC')) {
    const l = ch.toLowerCase();
    mapped += HOMOGLYPH[l] !== undefined ? HOMOGLYPH[l] : ch;
  }
  return foldForFilter(mapped);
}

// Latin dışı yazılar için ana harf kıvrımı: Latin / Kiril / Yunan / Arapça aksan ve işaretleri atılır; Hint-Çin-Kore-Tay
// gibi yazılarda işaretler (matra, ton) anlam taşıdığı için KORUNUR.
const STRIP_SCRIPTS = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Arabic}]/u;
const NATIVE_MAP = Object.freeze({
  'ß': 'ss', 'ı': 'i', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'ł': 'l', 'đ': 'd', 'ς': 'σ',
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ة': 'ه', 'ى': 'ي', 'ـ': '',
});
export function foldNative(raw) {
  let out = '';
  let prevStrip = false;
  for (const ch of String(raw || '').normalize('NFC')) {
    if (/\p{M}/u.test(ch)) { if (!prevStrip) out += ch; continue; }
    const base = ch.normalize('NFD')[0];
    prevStrip = STRIP_SCRIPTS.test(base);
    let c = (prevStrip ? base : ch).toLowerCase();
    if (NATIVE_MAP[c] !== undefined) c = NATIVE_MAP[c];
    for (const x of c) if (/[\p{L}\p{M}]/u.test(x)) out += x;
  }
  return out;
}

// "Uzatılmış" yazım: her harf bir ya da daha fazla kez gelebilir ("siktir" -> /s+i+k+t+i+r+/). Böylece "siiiktir" de yakalanır.
// Kökte zaten çift yazılan harf ("yarrak", "pussy") en az iki kez aranır; böylece "yarak" (kay-arak, oyna-yarak) yanlışlıkla yakalanmaz.
const stretch = (w, exact) => {
  const body = [];
  for (let i = 0; i < w.length;) {
    let j = i;
    while (j < w.length && w[j] === w[i]) j++;
    const c = w[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    body.push(j - i > 1 ? `${c}{${j - i},}` : `${c}+`);
    i = j;
  }
  return new RegExp(exact ? `^${body.join('')}$` : body.join(''), 'u');
};

// En bariz küfür / hakaret / nefret kökleri (kıvrılmış, ascii). Uzun ve tek anlamlı kökler "içerir" ile aranır;
// kısa / yanlış pozitif riski olanlar (ör. "amina" bir kadın adıdır, "nazim" bir erkek adıdır) yalnızca ad
// TAMAMEN buysa (ya da sohbette sözcük tek başına buysa) reddedilir.
const BLOCKED_SUBSTR = Object.freeze([
  // Türkçe
  'orospu', 'orusp', 'orosb', 'orusb', 'kahpe', 'pezevenk', 'yarrak', 'dalyarak', 'gotveren', 'ibne', 'sikeyim', 'sikerim', 'siktir',
  'sikik', 'sikis', 'sikti', 'sikecek', 'amcik', 'aminakoy', 'aminakod', 'gavat', 'serefsiz', 'gerizekali', 'kaltak', 'yavsak', 'surtuk',
  // İngilizce
  'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'pussy', 'whore', 'slut', 'faggot', 'retard', 'rapist', 'hitler', 'nigga', 'nigge', 'dildo',
  // İspanyolca / Portekizce / İtalyanca / Fransızca / Almanca / Lehçe / Endonezce / Hintçe-Arapça-Çince-Korece-Japonca (Latin yazım)
  'mierda', 'pendejo', 'cabron', 'hijueputa', 'hijodeputa', 'maricon', 'chingad', 'caralho', 'buceta', 'fodase', 'filhodaputa',
  'cazzo', 'vaffanculo', 'stronzo', 'puttana', 'putain', 'salope', 'connard', 'encule', 'merde', 'scheiss', 'arschloch', 'hurensohn',
  'wichser', 'fotze', 'schlampe', 'schwuchtel', 'kurwa', 'pierdol', 'chuj', 'anjing', 'bangsat', 'kontol', 'memek',
  'madarchod', 'behenchod', 'bhosdi', 'chutiya', 'sharmoot', 'sharmut', 'caonima', 'tamade', 'ssibal', 'gaesaekki', 'chinko',
]);
const BLOCKED_EXACT = Object.freeze([
  'amk', 'aq', 'sik', 'sig', 'got', 'oc', 'mk', 'sg', 'mal', 'pic', 'aptal', 'salak', 'ahmak',
  'yarak', 'pust', 'sikis',
  'ass', 'tit', 'tits', 'cum', 'sex', 'dick', 'nazi', 'isis', 'cock', 'cocks', 'kike', 'chink', 'spic', 'tranny',
  'puta', 'puto', 'verga', 'culero', 'zorra', 'pute', 'nique', 'viado', 'fdp', 'figa', 'suka', 'cipa', 'randi', 'kuso', 'shabi',
]);
// Sözcük olarak tek başına yazıldığında (ad içinde boşlukla ayrılmış ya da sohbette ayrı sözcük) yakalanan kısa köklerden
// "alt dize" olarak yanlış pozitif verenler (kay-ARAK, kom-PUTA-dor) yalnızca bu listede yer alır; bütün ad yine BLOCKED_EXACT ile bakılır.
const TOKEN_ONLY = Object.freeze(['yarak', 'sik', 'sikis', 'amk', 'aq', 'puta', 'suka', 'pust']);

// Latin dışı yazılar (ana harf kıvrımıyla). Tam eşleşme gerekenler EXACT, uzun ve tek anlamlılar SUBSTR.
const NATIVE_SUBSTR = Object.freeze([
  // Rusça / Ukraynaca (Kiril)
  'хуй', 'хуя', 'хуе', 'пизд', 'ебан', 'ебат', 'ебал', 'ебуч', 'еблан', 'блят', 'бляд', 'мудак', 'мудил', 'пидор', 'пидар', 'підор', 'підар',
  'гондон', 'гандон', 'залуп', 'говно', 'дерьмо', 'курва', 'шлюх',
  // Yunanca
  'μαλακα', 'πουτανα', 'γαμω', 'αρχιδ',
  // Arapça
  'شرموط', 'منيوك', 'كسمك', 'قحبه', 'ديوث',
  // Çince / Japonca / Korece / Tayca / Hintçe (Devanagari)
  '他妈的', '妈的', '傻逼', '操你', '肏', '草泥马', '狗娘养', 'ちんこ', 'まんこ', 'ちんぽ', '死ね', '씨발', '시발', '개새끼', '병신', '좆', '지랄',
  'ควย', 'เหี้ย', 'चूतिया', 'मादरचोद', 'बहनचोद', 'भोसड', 'रंडी',
]);
const NATIVE_EXACT = Object.freeze(['сука', 'суки', 'сучка', 'манда', 'хер', 'чмо', 'عرص', 'خول', 'クソ', 'くそ']);

const RX_SUBSTR = BLOCKED_SUBSTR.map((w) => stretch(w, false));
// Kısa ve belirsiz kökler ("mal" / "mall") uzatılmadan, düz eşitlikle aranır.
const PLAIN_EXACT = new Set(['mal', 'got', 'oc', 'mk', 'sg', 'sig', 'pic']);
const RX_EXACT = BLOCKED_EXACT.map((w) => (PLAIN_EXACT.has(w) ? new RegExp(`^${w}$`) : stretch(w, true)));
const RX_TOKEN = TOKEN_ONLY.map((w) => stretch(w, true));
const RX_NATIVE_SUBSTR = NATIVE_SUBSTR.map((w) => stretch(foldNative(w), false));
const RX_NATIVE_EXACT = NATIVE_EXACT.map((w) => stretch(foldNative(w), true));

// Bilinen masum sözcükler (Scunthorpe sorunu): süzgeçten önce çıkarılır.
const ALLOW_WORDS = /shi+take|scunthorpe/g;

function hitLatin(f0) {
  const f = f0.replace(ALLOW_WORDS, '');
  if (!f) return false;
  return RX_EXACT.some((r) => r.test(f)) || RX_SUBSTR.some((r) => r.test(f));
}

function hitNative(raw) {
  const n = foldNative(raw);
  if (!n) return false;
  return RX_NATIVE_EXACT.some((r) => r.test(n)) || RX_NATIVE_SUBSTR.some((r) => r.test(n));
}

/** Ad kara listeye takılıyor mu? */
export function isBlockedName(raw) {
  // Saf rakam / simge dizileri ("455", "717") rakam-harf kıvrımıyla küfür sanılmasın (Bölüm 11, madde 14-B).
  if (!/\p{L}/u.test(String(raw || ''))) return false;
  const s = String(raw);
  if (hitLatin(foldForFilter(s)) || hitLatin(foldHomoglyph(s)) || hitNative(s)) return true;
  // Sözcük bazında: "Yarak Kral", "sik kafa" gibi adlarda kısa kökler tek başına yazıldıysa
  for (const tok of s.split(/[^\p{L}\p{N}@$!]+/u)) {
    if (!tok) continue;
    const ft = foldForFilter(tok);
    const fh = foldHomoglyph(tok);
    if (RX_TOKEN.some((r) => r.test(ft) || r.test(fh))) return true;
  }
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
