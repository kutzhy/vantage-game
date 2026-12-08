// =====================================================================
// VANTAGE: World PvP - js/data/howto.js
// NASIL OYNANIR (Revizyon 36): giriş ekranındaki oyun amacı kartları + ilk açılışta bir kez gösterilen 3 sayfalık rehber.
//
//   INTRO_PROMISE  : tek cümlelik vaat (giriş ekranı, logonun altında)
//   INTRO_CARDS    : GENİŞLE / İNŞA ET / FETHET kartları (simge kimlikleri js/ui/Icons.js içindedir; emoji YOK)
//   HOWTO_DOC      : sayfalı pencere metni (ModalHost.pages ile aynı biçim; her sayfa kısa, kaydırma gerekmez)
//   hasSeenHowto / markHowtoSeen : yalnızca bu cihazda tutulan "gösterildi" bayrağı (localStorage; yoksa bellekte)
// Metinler oyunun gerçek kurallarıyla (Tutorial.js, Combat.js, Construction.js) tutarlıdır.
// =====================================================================

export const INTRO_PROMISE = 'Dünya haritasında bölgeni büyüt, rakiplerini yen. Gerçek oyuncularla, gerçek zamanlı fetih.';

export const INTRO_CARDS = Object.freeze([
  Object.freeze({ id: 'expand', title: 'GENİŞLE', body: 'Boş araziyi ele geçir', icon: 'land', tone: 0x889c6e }),
  Object.freeze({ id: 'build', title: 'İNŞA ET', body: 'Şehir, liman, fabrika kur', icon: 'b_city', tone: 0xc9a24a }),
  Object.freeze({ id: 'conquer', title: 'FETHET', body: 'Rakibin toprağını al', icon: 'swords', tone: 0xb8504a }),
]);

export const HOWTO_DOC = Object.freeze({
  id: 'howto',
  title: 'NASIL OYNANIR',
  pages: Object.freeze([
    'AMAÇ\n\nKüçük bir bölgeyle başlarsın. Askerlerini boş araziye ve rakiplere göndererek bölgeni büyüt.\n\n' +
    'Asker sayın zamanla kendiliğinden artar. Bölgen büyüdükçe altın gelirin de artar. Hedef: haritaya hükmetmek.',
    'GENİŞLE VE SALDIR\n\nAlttaki yüzde düğmesiyle askerlerinin ne kadarını göndereceğini seç.\n\n' +
    'Boş araziye ÇİFT dokun: askerlerin orayı ele geçirir. Rakibin bölgesine bir kez dokun, açılan kartta SALDIR\'a bas.\n\n' +
    'Gemiler yalnızca denizde yol alır; kıyıdaki limandan adalara çıkarma yapabilirsin.',
    'İNŞA ET\n\nSağ alttaki İNŞA düğmesine bas, açılan menüden binayı seç, haritada yerine dokun ve İNŞA ET\'e onayla: ŞEHİR asker kapasiteni ve üretimini artırır, FABRİKA ve LİMAN altın kazandırır, liman gemiyle ticaret yapar.\n\n' +
    'Hesabını bağlarsan ilerlemen cihaz değiştirsen de kaybolmaz.',
  ]),
});

const KEY = 'vantage.howto.v1';
let memory = false;

/** Bu cihazda rehber daha önce gösterildi mi? */
export function hasSeenHowto() {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function') return ls.getItem(KEY) === '1' || memory;
  } catch (_) { /* depolama kapalı: bellekteki bayrağa düş */ }
  return memory;
}

export function markHowtoSeen() {
  memory = true;
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.setItem === 'function') ls.setItem(KEY, '1');
  } catch (_) { /* yoksay */ }
}

/** Testler için: bellekteki bayrağı sıfırlar. */
export function resetHowtoMemory() { memory = false; }
