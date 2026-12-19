// =====================================================================
// VANTAGE: World PvP - js/data/howto.js
// NASIL OYNANIR (Revizyon 36): giriş ekranındaki oyun amacı kartları + ilk açılışta bir kez gösterilen 3 sayfalık rehber.
//
//   INTRO_PROMISE  : tek cümlelik vaat (giriş ekranı, logonun altında)
//   INTRO_CARDS    : GENİŞLE / İNŞA ET / FETHET kartları (simge kimlikleri js/ui/Icons.js içindedir; emoji YOK)
//   HOWTO_DOC      : sayfalı pencere metni (ModalHost.pages ile aynı biçim; her sayfa kısa, kaydırma gerekmez)
//   hasSeenHowto / markHowtoSeen : yalnızca bu cihazda tutulan "gösterildi" bayrağı (localStorage; yoksa bellekte)
// Metinler oyunun gerçek kurallarıyla (Tutorial.js, Combat.js, Construction.js) tutarlıdır.
// Revizyon 46: HOWTO_DOC artık 7 sayfalık SON rehber (GUIDE_PAGES) ve bağlamsal ipuçları (HINTS) burada.
// =====================================================================

export const INTRO_PROMISE = 'Dünya haritasında bölgeni büyüt, rakiplerini yen. Gerçek oyuncularla, gerçek zamanlı fetih.';

export const INTRO_CARDS = Object.freeze([
  Object.freeze({ id: 'expand', title: 'GENİŞLE', body: 'Boş araziyi ele geçir', icon: 'land', tone: 0x889c6e }),
  Object.freeze({ id: 'build', title: 'İNŞA ET', body: 'Şehir, liman, fabrika kur', icon: 'b_city', tone: 0xc9a24a }),
  Object.freeze({ id: 'conquer', title: 'FETHET', body: 'Rakibin toprağını al', icon: 'swords', tone: 0xb8504a }),
]);

/**
 * REHBER SAYFALARI (Revizyon 46: oyunun SON hali). Tek kaynak: giriş ekranı, Ayarlar, oyun içi MENÜ > REHBER ve eğitimin
 * son "Komutan Brifingi" aynı metni gösterir. Her sayfa kısa tutulur (en çok 4 madde, madde başına ~70 karakter):
 * ModalHost en uzun sayfaya göre yazı boyunu seçer, uzun sayfa tüm sayfaların yazısını küçültür.
 * Sayılar oyunun gerçek ayarlarından (config.js / Combat.js / Trade.js) gelir; testler bunu denetler.
 */
export const GUIDE_PAGES = Object.freeze([
  Object.freeze({
    id: 'goal', title: 'AMAÇ VE ZAFER',
    items: Object.freeze([
      'Küçük bir bölgeyle başlanır. Asker ve altın zamanla kendiliğinden artar.',
      'ZAFER: haritanın %60\'ını ele geçir. Süre dolarsa en çok toprağı olan kazanır (Normal 15 dk, Dereceli 22 dk).',
      'İlk 45 sn doğuş koruması vardır: bu sürede kimse saldıramaz.',
    ]),
  }),
  Object.freeze({
    id: 'attack', title: 'GENİŞLE VE SALDIR',
    items: Object.freeze([
      'Boş araziye ÇİFT dokun: alttaki %, askerinin ne kadarını götüreceğini seçer (büyük % = büyük parça).',
      'Rakibe BİR kez dokun, kartta SALDIR\'a bas: evdeki askerin %75\'i gider, %25\'i evde kalır.',
      'Saldırı bitene kadar sürer; GERİ ÇEK askeri döndürür. Fethedilen bina saldırana geçer.',
      'Erken genişleme çok altın verir (ilk 100 karo: karo başı 150). Çok yayılınca asker seyrelir, savunma açık kalır.',
    ]),
  }),
  Object.freeze({
    id: 'build', title: 'İNŞA ET',
    items: Object.freeze([
      'İNŞA düğmesi, kart, haritada yer, İNŞA ET. Bina bitince çalışır.',
      'FABRİKA dakikada +12K altın üretir; yakın Şehirlere kamyonla ek gelir taşır.',
      'ŞEHİR asker kapasitesini +25K artırır ve hemen asker getirir.',
      'Aynı türden her yeni bina biraz daha pahalıdır, yığmanın getirisi giderek azalır.',
    ]),
  }),
  Object.freeze({
    id: 'sea', title: 'LİMAN VE DENİZ',
    items: Object.freeze([
      'LİMAN kıyıya kurulur: dakikada +15K altın. Başka oyuncuların limanlarına TİCARET gemileri gider, ikinizin de kasasına altın taşır.',
      'Limandan denizin ötesine ÇIKARMA yapılabilir. Gemiler yalnızca denizde yol alır.',
      'SAVAŞ GEMİSİ (60K, limana 1): yabancı ticaret gemilerini limanına çevirir, geçen düşman çıkarmasının %70\'ini yok eder.',
    ]),
  }),
  Object.freeze({
    id: 'defense', title: 'SAVUNMA',
    items: Object.freeze([
      'SAVUNMA KARAKOLU (30K): menzilindeki düşman kaybını 3 katına çıkarır. Cepheye kur.',
      'SAM (75K): menzilindeki düşman füzelerini engelleyebilir; ağır bombayı yakalamak zordur.',
      'Savunma Karakolu\'nu cepheye, SAM\'ı değerli binalarının (Şehir, Füze Silosu, Fabrika) yakınına kur.',
    ]),
  }),
  Object.freeze({
    id: 'bomb', title: 'BOMBA',
    items: Object.freeze([
      'BOMBA AT için FÜZE SİLOSU (100K) gerekir: türü seç, hedefe dokun.',
      'Beş tür: Napalm, Kimyasal, Nükleer, Hidrojen, Yörünge. Ağır bomba daha geniş ve daha güçlü ama yavaştır.',
      'Çarptığı her yığını komple yıkar. Atışlardan sonra ortak bekleme süresi vardır.',
      'Hedefteki oyuncuya siren çalar: FÜZE GELİYOR.',
    ]),
  }),
  Object.freeze({
    id: 'diplomacy', title: 'İTTİFAK VE TEPKİ',
    items: Object.freeze([
      'İTTİFAK: rakip kartından teklif et; geçici ateşkes sağlar (Normal 90 sn, Dereceli 120 sn).',
      'Bozan taraf 60 sn [HAİN] damgası alır: ona karşı fetih 2 kat kolaydır.',
      'İki oyuncu aynı anda birbirine saldırırsa cephede çarpışırlar, fazlası devam eder.',
      'TEPKİ: alt çubuktaki balon düğmesiyle herkese kısa bir tepki gönder (8 sn\'de bir).',
    ]),
  }),
]);

/**
 * Sayfa metni: başlık + boş satır + madde imli satırlar (ModalHost.pages biçimi). Maddeler tek satır boşluğuyla değil
 * "•" ile ayrılır: boş satırlar yer yiyip yazıyı küçültüyordu (7. sayfa 11 puntoya düşüyordu); şimdi tüm sayfalar 13 puntoda kalır.
 */
export function guidePageText(page) {
  return `${page.title}\n\n${page.items.map((t) => `• ${t}`).join('\n')}`;
}

export const HOWTO_DOC = Object.freeze({
  id: 'howto',
  title: 'NASIL OYNANIR',
  pages: Object.freeze(GUIDE_PAGES.map(guidePageText)),
});

/**
 * BAĞLAMSAL İPUÇLARI (Revizyon 46): oyuncu bir şeyle İLK kez karşılaşınca kısa bir şerit gösterilir (cihaz başına bir kez).
 *   when(e, me): ham savaş olayı e, benim sahip kimliğim me -> bu ipucu şimdi mi gösterilsin?
 */
export const HINTS = Object.freeze({
  port: Object.freeze({
    title: 'LİMAN HAZIR',
    body: 'Ticaret gemileri başka oyuncuların limanlarına gidip altın taşır. İNŞA menüsünden SAVAŞ GEMİSİ alınırsa gümrük kurulur, çıkarmalar durdurulur.',
    short: 'Ticaret gemileri altın taşır. Savaş gemisi gümrük kurar.',
    at: (e) => e.root,
    when: (e, me) => e.type === 'build:done' && e.owner === me && e.building === 'PORT',
  }),
  silo: Object.freeze({
    title: 'FÜZE SİLOSU HAZIR',
    body: 'BOMBA AT düğmesi açıldı: türü seç, hedefe dokun. Bomba çarptığı yığını komple yıkar; atışlardan sonra ortak bekleme süresi vardır.',
    short: 'BOMBA AT açıldı: tür seç, hedefe dokun.',
    at: (e) => e.root,
    when: (e, me) => e.type === 'build:done' && e.owner === me && e.building === 'MISSILE_SILO',
  }),
  sam: Object.freeze({
    title: 'SAM HAZIR',
    body: 'Menzilindeki düşman füzelerini engelleme şansı verir. Ağır bombalar daha zor yakalanır; kritik bölgelere birden fazla SAM kur.',
    short: 'Menzilindeki füzeyi engelleyebilir. Kritik yerlere kur.',
    at: (e) => e.root,
    when: (e, me) => e.type === 'build:done' && e.owner === me && e.building === 'SAM',
  }),
  post: Object.freeze({
    title: 'KARAKOL HAZIR',
    body: 'Menzilindeki düşman kaybını 3 katına çıkarır. Rakiple sınırın olduğu yere kur.',
    short: 'Menzilinde düşman kaybı 3 katı olur. Sınıra kur.',
    at: (e) => e.root,
    when: (e, me) => e.type === 'build:done' && e.owner === me && e.building === 'DEFENSE_POST',
  }),
  attacked: Object.freeze({
    title: 'SALDIRI ALTINDA',
    body: 'Savunma Karakolu düşmanın kaybını 3 katına çıkarır. Karşı saldırı için rakibe dokunup SALDIR\'a bas.',
    short: 'Karşı saldırı için rakibe dokunup SALDIR\'a bas.',
    when: (e, me) => e.type === 'attack:start' && e.target === me && e.attacker !== me && e.attacker !== 0,
  }),
  missile: Object.freeze({
    title: 'FÜZE GELİYOR',
    body: 'SAM menzilindeki füzeyi engelleyebilir. Bomba binaları yıkar ve toprağı bir süre kullanılamaz bırakır.',
    short: 'SAM füzeyi engelleyebilir. Bomba binayı yıkar.',
    at: (e) => e.tile,
    when: (e, me) => e.type === 'bomb:warning' && e.target === me,
  }),
  capture: Object.freeze({
    title: 'BİNA ELE GEÇİRİLDİ',
    body: 'Fethedilen bina yıkılmaz, fetheden tarafa geçer ve gelirine eklenir. İnşaat halindeki iskeleler kaybolur.',
    short: 'Fethedilen bina fetheden tarafa geçer, gelirine eklenir.',
    at: (e) => e.root,
    when: (e, me) => e.type === 'building:captured' && e.attacker === me,
  }),
  trade: Object.freeze({
    title: 'TİCARET GELİRİ',
    body: 'Limanlara giden ticaret gemileri altın getirir. Rota çizgileri haritada görünür; savaş gemisi yabancı gemileri limanına yönlendirir.',
    short: 'Limanlara giden gemiler altın getirir.',
    at: (e) => e.tile,
    when: (e, me) => e.type === 'trade:arrive' && ((e.owner === me && e.srcAmount > 0) || (e.to === me && e.dstAmount > 0)),
  }),
  protection: Object.freeze({
    title: 'DOĞUŞ KORUMASI BİTTİ',
    body: 'Artık rakipler saldırabilir. Sınır Savunma Karakoluyla güçlendirilebilir, ittifak teklif edilebilir ya da önce saldırılabilir.',
    short: 'Artık saldırı alınabilir. Sınır güçlendirilmeli.',
    when: (e, me) => e.type === 'protection:end' && (e.owner === me || e.player === me),
  }),
});

const HINT_KEY = 'vantage.hints.v1';
let hintMemory = {};

/** Bu cihazda hangi ipuçları gösterildi? { port: true, ... } */
export function seenHints() {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function') {
      const raw = ls.getItem(HINT_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object') return { ...hintMemory, ...o };
      }
    }
  } catch (_) { /* depolama kapalı: bellekteki kayda düş */ }
  return { ...hintMemory };
}

export function markHintSeen(id) {
  hintMemory = { ...hintMemory, [id]: true };
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.setItem === 'function') ls.setItem(HINT_KEY, JSON.stringify(hintMemory));
  } catch (_) { /* yoksay */ }
}

/** Testler için: bellekteki ipucu kaydını sıfırlar. */
export function resetHintMemory() { hintMemory = {}; }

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
