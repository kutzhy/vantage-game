// =====================================================================
// VANTAGE: World PvP - js/data/party.js
// LOBİ METİNLERİ (Revizyon 94): sunucu "reason" kodlarının Türkçe karşılıkları ve lobi olay metinleri.
// Menü ve Sosyal ekranı ortak kullanır; sahne dosyalarını içe aktarmaz. Ton: hitapsız / edilgen, ünlemsiz.
// =====================================================================
import { PARTY_RULES } from '../config.js';

export const PARTY_MODE_LABEL = Object.freeze({ casual: 'HIZLI MAÇ', ranked: 'DERECELİ', custom: 'ÖZEL MAÇ' });

/** Lobi işlemi başarısızsa kısa Türkçe açıklama (sunucu reason + names / max / excess). */
export function partyReasonText(res) {
  const r = res && res.reason;
  const names = res && Array.isArray(res.names) && res.names.length ? res.names.join(', ') : '';
  switch (r) {
    case 'already_in_party': return 'Zaten bir lobide.';
    case 'not_in_party': return 'Lobi yok.';
    case 'not_leader': return 'Bu işlemi yalnızca lider yapabilir.';
    case 'not_found': return 'Oyuncu bulunamadı.';
    case 'not_friend': return 'Yalnızca arkadaşlar davet edilebilir.';
    case 'blocked': return 'Bu oyuncuyla iletişim kurulamaz.';
    case 'offline': return names ? `Çevrimdışı üye: ${names}.` : 'Oyuncu çevrimdışı.';
    case 'busy': return 'Oyuncu şu an bir maçta.';
    case 'in_match': return names ? `Maçta olan üye: ${names}.` : 'Maçtayken lobi kurulamaz.';
    case 'target_in_party': return 'Oyuncu başka bir lobide.';
    case 'target_tutorial': return 'Oyuncu henüz eğitimi bitirmedi.';
    case 'tutorial_pending': return names ? `Eğitimi bitirmeyen üye: ${names}.` : 'Önce eğitim tamamlanmalı.';
    case 'party_full': return 'Lobi dolu.';
    case 'target_busy': return 'Oyuncunun bekleyen davet kutusu dolu.';
    case 'starting': return 'Maç başlıyor, kısa süre beklenmeli.';
    case 'no_invite': return 'Davet bulunamadı.';
    case 'expired': return 'Davet süresi dolmuş.';
    case 'bad_code': return 'Kod geçersiz.';
    case 'tier_gap': return `Dereceli için lig farkı en çok ${PARTY_RULES.rankedTierGap} kademe olmalı.`;
    case 'ranked_locked': return names ? `Dereceli açık değil: ${names}.` : 'Dereceli henüz açık değil.';
    case 'too_many': return `Bu modda en çok ${res.max} kişi olabilir (${res.excess} kişi fazla).`;
    case 'bad_custom': return 'Özel maç ayarı geçersiz.';
    case 'need_two': return 'Yapay zekâ kapalıyken en az 2 kişi gerekir.';
    case 'feature_disabled': return 'Bu özellik şu an kapalı.';
    case 'maintenance': return 'Sunucuda bakım var.';
    case 'server_busy': return 'Sunucu yoğun. Biraz sonra tekrar denenebilir.';
    case 'start_failed': return 'Maç kurulamadı, tekrar denenmeli.';
    case 'not_member': return 'Üye bulunamadı.';
    case 'bad_mode': case 'bad_action': return 'İşlem geçersiz.';
    case 'rate_limited': return 'Çok sık işlem yapıldı. Kısa süre beklenmeli.';
    case 'no_connection': return 'Sunucu bağlantısı yok.';
    case 'no_account': return 'Hesap bulunamadı.';
    default: return 'İşlem yapılamadı.';
  }
}

/** Lobide olan olay (katıldı / ayrıldı ...) için kısa toast metni; bilinmeyen olay '' döner. */
export function partyEventText(e) {
  if (!e || typeof e !== 'object') return '';
  const n = typeof e.name === 'string' ? e.name : '';
  switch (e.code) {
    case 'joined': return `${n} lobiye katıldı.`;
    case 'left': return `${n} lobiden ayrıldı.`;
    case 'kicked': return `${n} lobiden çıkarıldı.`;
    case 'leader': return `${n} lider oldu.`;
    case 'check': return 'Hazır onayı başladı: herkes HAZIRIM demeli.';
    case 'ready_timeout': return 'Hazır onayı süresi doldu.';
    case 'go': return 'Maça giriliyor.';
    default: return '';
  }
}
