// =====================================================================
// VANTAGE: World PvP - js/i18n/tr.js
// Türkçe metin anahtarları (HUD, bildirimler). Yeni dil eklemek için
// aynı yapıda en.js vb. oluşturup t() içinde seçin.
// =====================================================================
// Bölüm 11 (Revizyon 79): ortak metinler. Ton: hitapsız / edilgen, ünlemsiz, kısa askeri.
export const COMMON = Object.freeze({
  offline: 'Sunucu bağlantısı yok.',
  timeout: 'Sunucu yanıt vermedi. Tekrar denenebilir.',
  rate_limited: 'Çok sık işlem yapıldı. Kısa süre beklenmeli.',
  busy: 'Önceki işlem sürüyor.',
  feature_disabled: 'Bu özellik şu an kullanılamıyor.',
  maintenance: 'Bakım yapılıyor. Kısa süre sonra tekrar denenebilir.',
  update_required: 'Uygulamayı güncelle.',
  no_account: 'Hesap doğrulanamadı.',
  not_enough_gold: 'Yeterli Altın yok.',
  not_enough_tokens: 'Yeterli Jeton yok.',
  ip_limited: 'Bu ağdan bugün çok fazla yeni hesap açıldı. Daha sonra tekrar denenebilir.',
});

/** Tek kaynaklı uyarı başlıkları (HUD alarmı, saha yazısı, toast aynı metni kullanır). */
export const ALERTS = Object.freeze({
  missile: 'FÜZE GELİYOR',
});

/** Buton sözlüğü: aynı işlev her yerde aynı etiket. */
export const BTN = Object.freeze({
  cancel: 'VAZGEÇ',
  close: 'KAPAT',
  buy: 'SATIN AL',
  collect: 'TOPLA',
  retry: 'TEKRAR DENE',
  next: 'DEVAM ET',
});

export const TR = Object.freeze({
  matchEnd: Object.freeze({
    conquest: "Haritanın %60'ı fethedildi.",
    time: 'Süre doldu: en çok toprağa sahip komutan kazandı.',
    abandoned: 'Tüm oyuncular ayrıldığı için maç sona erdi.',
    eliminated: 'Elendi. Tüm insan komutanlar elendiği için maç sona erdi.',
    unknown: 'Maç sona erdi.',
  }),
  matchEndTitle: Object.freeze({
    win: 'ZAFER',
    over: 'MAÇ BİTTİ',
    eliminated: 'ELENDİ',
  }),
  // Sunucu action:result nedenleri (ClientWorld içindeki metinlere ek)
  reasons: Object.freeze({
    feature_disabled: COMMON.feature_disabled,
    maintenance: COMMON.maintenance,
    unknown_bomb: 'Bilinmeyen bomba.',
    invalid_tile: 'Geçersiz hedef karo.',
    invalid_payload: 'Geçersiz istek.',
    invalid_payment: 'Geçersiz ödeme yöntemi.',
    no_silo: 'Bomba için Füze Silosu gerekir.',
    too_many_bombs: 'Çok fazla füze yolda.',
    not_enough_tokens: COMMON.not_enough_tokens,
    not_in_match: 'Maçta değil.',
    rate_limited: COMMON.rate_limited,
    unknown_action: 'Bilinmeyen eylem.',
    offline: COMMON.offline,
    timeout: COMMON.timeout,
    not_enough_gold: COMMON.not_enough_gold,
    no_account: 'Hesap doğrulanamadı.',
    ip_limited: COMMON.ip_limited,
    // Görev / başarım ödülü toplama
    unknown_quest: 'Bu görev bugün listede değil.',
    unknown_achievement: 'Bilinmeyen başarım.',
    already_claimed: 'Ödül zaten toplandı.',
    not_complete: 'Bu hedef henüz tamamlanmadı.',
    // Sezon ödül hattı
    tier_locked: 'Bu kademeye henüz ulaşılmadı.',
    invalid_tier: 'Geçersiz kademe.',
    invalid_track: 'Geçersiz ödül hattı.',
    no_reward: 'Bu kademede ödül yok.',
    nothing_to_claim: 'Toplanacak ödül yok.',
    premium_disabled: 'Savaş Pası şu an satılmıyor.',
    premium_unavailable: 'Bu sezon için ücretli hat henüz hazır değil.',
    premium_required: 'Bu ödül için Savaş Pası gerekir.',
    command_required: 'Bu ödül için Komuta Pası gerekir.',
    command_unavailable: 'Bu sezon için Komuta hattı henüz hazır değil.',
    invalid_level: 'Geçersiz pas türü.',
    invalid_count: 'Geçersiz kademe sayısı.',
    not_started: 'Sezon henüz başlamadı.',
    maxed: 'Tüm kademeler zaten tamamlandı.',
    already_owned: 'Bu ürün zaten envanterde.',
    // Gelir ürünleri (Başlangıç / Haftalık / Maaş Kartı / Arşiv)
    offer_unavailable: 'Bu teklif şu an geçerli değil.',
    already_bought: 'Bu haftaki teklif zaten alındı.',
    already_active: 'Maaş Kartı hâlâ aktif. Son 3 günde yenilenebilir.',
    no_salary: 'Aktif Maaş Kartı yok.',
    not_archived: 'Bu ürün arşivde değil.',
    earn_only: 'Bu ürün satın alınamaz; oynayarak kazanılır.',
  }),
  // Maç sonu görev / başarım durumu (reward.progress)
  progress: Object.freeze({
    counted: 'Görev ilerledi',
    questDone: 'Görev tamamlandı',
    achievementDone: 'Başarım tamamlandı',
    seasonXp: 'Pas XP +',
    seasonBonus: 'pas +',
    seasonCapped: 'Günlük Pas XP sınırına ulaşıldı',
    seasonTier: 'Yeni sezon kademesi',
    skipped: Object.freeze({
      too_short: 'Maç görev saymadı (en az 5 dk hayatta kalınmalı)',
      inactive: 'Maç görev saymadı (eylem sayısı yetersiz)',
      few_players: 'Maç görev saymadı (az oyuncu)',
    }),
  }),
});

/** t('matchEnd.eliminated') -> metin; bulunamazsa fallback. */
export function t(path, fallback = '') {
  let cur = TR;
  for (const key of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return fallback;
    cur = cur[key];
  }
  return typeof cur === 'string' ? cur : fallback;
}
