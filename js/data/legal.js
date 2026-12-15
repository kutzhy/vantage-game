// =====================================================================
// VANTAGE: World PvP - js/data/legal.js
// Sürüm numarası ve yasal metinler (Gizlilik Politikası, Kullanım Şartları).
//
// ÖNEMLİ: Bu metinler TASLAKTIR; oyunun gerçekte işlediği verileri anlatır ama hukuki inceleme yapılmamıştır.
// Mağaza yayını öncesi hukuk danışmanı onaylı metinle DEĞİŞTİRİN. Hazır bir web adresiniz varsa .env içine
// VITE_PRIVACY_URL / VITE_TERMS_URL verin: pencere yerine tarayıcıda o adres açılır (kod değişmez).
//
// Her belge: sayfalara bölünmüş düz metin (her sayfa en çok ~650 karakter; küçük ekranda kaydırma gerekmesin).
// =====================================================================

/** Uygulama sürümü (Ayarlar'da ve ana menüde görünür). package.json ile birlikte güncellenir. */
export const APP_VERSION = '1.0.0';

export const LEGAL_DOCS = Object.freeze({
  privacy: Object.freeze({
    id: 'privacy',
    title: 'GİZLİLİK POLİTİKASI',
    pages: Object.freeze([
      'Bu politika, VANTAGE: World PvP oyununda hangi verilerin neden işlendiğini anlatır.\n\n' +
      'Toplanan veriler: oyun sunucusunda rastgele üretilmiş hesap numarası, Jeton / XP / rütbe / kozmetik / satın alma kayıtları, maç ve görev istatistikleri, oyuncu adı. ' +
      'Google veya Apple hesabını bağlarsan sağlayıcının verdiği kimlik yalnızca geri döndürülemez bir özet olarak saklanır; adın ve e-postan saklanmaz.',
      'Neden kullanılır: ilerlemeni saklamak, cihaz değiştirdiğinde geri getirmek, liderlik tablosunu oluşturmak, hile ve kötüye kullanımı önlemek.\n\n' +
      'IP adresin ham olarak saklanmaz; aynı ağdan açılan hesap sayısını sınırlamak için tuzlanmış bir özet kullanılır.\n\n' +
      'Reklam gösterilirse reklam sağlayıcısı kendi politikasına göre cihaz bilgisi işleyebilir.',
      'Paylaşım: verilerin satılmaz. Yalnızca hizmeti çalıştıran altyapı sağlayıcılarıyla (sunucu, ödeme, reklam) gerektiği kadar paylaşılır.\n\n' +
      'Silme: Ayarlar > Hesabı Sil ile hesabın ve ilişkili tüm verilerin sunucudan kalıcı silinmesini istediğin anda sağlayabilirsin.\n\n' +
      'Bu metin taslaktır; yayın öncesi hukuki inceleme gerekir.',
    ]),
  }),
  terms: Object.freeze({
    id: 'terms',
    title: 'KULLANIM ŞARTLARI',
    pages: Object.freeze([
      'TEST SÜRÜMÜ UYARISI\n\n' +
      'Oyun şu anda test aşamasındadır. Sunucu verileri bakım, yeniden başlatma ya da altyapı değişikliğinde silinebilir; hesabın, Jetonların ve ilerlemen kaybolabilir. ' +
      'Kurtarma Kodu da aynı sunucuda tutulduğu için hesap silinirse kod da işe yaramaz. Test döneminde kaybolan öğeler için telafi garanti edilmez. ' +
      'Resmi yayın öncesinde kalıcı altyapıya geçilmesi hedeflenir.',
      'VANTAGE: World PvP\'yi kullanarak aşağıdaki şartları kabul etmiş olursun.\n\n' +
      'Hesap: Misafir olarak oynayabilirsin; ancak hesabını bağlamazsan cihaz değiştirdiğinde ya da uygulamayı sildiğinde ilerlemen kaybolur. ' +
      'Hesabını başkasına devredemez, satamazsın.',
      'Sanal ürünler: Jeton ve kozmetikler gerçek para değeri taşımaz, nakde çevrilemez. Satın alınan Jeton iade edilmez; mağaza kuralları geçerlidir.\n\n' +
      'Adil oyun: hile, otomasyon, oyun açıklarının kullanımı, taciz ve uygunsuz isimler yasaktır; ihlalde hesap kısıtlanabilir.',
      'Hizmet: oyun "olduğu gibi" sunulur; bakım ve güncellemeler nedeniyle kesintiler olabilir. Şartlar güncellenebilir.\n\n' +
      'Bu metin taslaktır; yayın öncesi hukuki inceleme gerekir.',
    ]),
  }),
});

/** Harici adres tanımlıysa (VITE_PRIVACY_URL / VITE_TERMS_URL) döner; yoksa null (uygulama içi pencere açılır). */
export function legalUrl(kind) {
  try {
    const env = import.meta.env;
    const v = env && (kind === 'privacy' ? env.VITE_PRIVACY_URL : env.VITE_TERMS_URL);
    if (typeof v === 'string' && /^https:\/\//.test(v)) return v;
  } catch (_) { /* Vite dışı ortam */ }
  return null;
}

/** Yasal metni açar: adres varsa tarayıcıda, yoksa sayfalı pencerede (modal). @returns {boolean} harici adres açıldıysa true */
export function openLegal(kind, modal) {
  const url = legalUrl(kind);
  if (url && typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener');
    return true;
  }
  const doc = LEGAL_DOCS[kind];
  if (doc && modal) modal.pages({ title: doc.title, pages: doc.pages });
  return false;
}
