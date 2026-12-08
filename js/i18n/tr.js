// =====================================================================
// VANTAGE: World PvP - js/i18n/tr.js
// Türkçe metin anahtarları (HUD, bildirimler). Yeni dil eklemek için
// aynı yapıda en.js vb. oluşturup t() içinde seçin.
// =====================================================================
export const TR = Object.freeze({
  matchEnd: Object.freeze({
    conquest: "Haritanın %80'i fethedildi.",
    time: 'Süre doldu: en çok toprağa sahip komutan kazandı.',
    abandoned: 'Tüm oyuncular ayrıldığı için maç sona erdi.',
    eliminated: 'Elendin! Tüm insan komutanlar elendiği için maç sona erdi.',
    unknown: 'Maç sona erdi.',
  }),
  matchEndTitle: Object.freeze({
    win: 'ZAFER!',
    over: 'MAÇ BİTTİ',
    eliminated: 'ELENDİN!',
  }),
  // Sunucu action:result nedenleri (ClientWorld içindeki metinlere ek)
  reasons: Object.freeze({
    unknown_bomb: 'Bilinmeyen bomba.',
    invalid_tile: 'Geçersiz hedef karo.',
    invalid_payload: 'Geçersiz istek.',
    invalid_payment: 'Geçersiz ödeme yöntemi.',
    no_silo: 'Bomba için Füze Silosu gerekir.',
    too_many_bombs: 'Çok fazla füze yolda.',
    not_enough_tokens: 'Yeterli Jeton yok.',
    not_in_match: 'Maçta değilsiniz.',
    rate_limited: 'Çok hızlı işlem yaptınız.',
    unknown_action: 'Bilinmeyen eylem.',
    offline: 'Sunucuya bağlı değilsiniz.',
    timeout: 'Sunucu yanıt vermedi.',
    not_enough_gold: 'Yeterli Altın yok.',
    no_account: 'Hesap doğrulanamadı.',
    ip_limited: 'Bu ağdan bugün çok fazla yeni hesap açıldı. Daha sonra tekrar deneyin.',
    // Görev / başarım ödülü toplama
    unknown_quest: 'Bu görev bugün listede değil.',
    unknown_achievement: 'Bilinmeyen başarım.',
    already_claimed: 'Ödül zaten toplandı.',
    not_complete: 'Bu hedef henüz tamamlanmadı.',
    // Sezon ödül hattı
    tier_locked: 'Bu kademeye henüz ulaşmadın.',
    invalid_tier: 'Geçersiz kademe.',
    invalid_track: 'Geçersiz ödül hattı.',
    no_reward: 'Bu kademede ödül yok.',
    nothing_to_claim: 'Toplanacak ödül yok.',
    premium_disabled: 'Sezon Bileti şu an satılmıyor.',
    premium_unavailable: 'Bu sezon için ücretli hat henüz hazır değil.',
    premium_required: 'Bu ödül için Sezon Bileti gerekir.',
    command_required: 'Bu ödül için Komuta Bileti gerekir.',
    command_unavailable: 'Bu sezon için Komuta hattı henüz hazır değil.',
    invalid_level: 'Geçersiz bilet türü.',
    invalid_count: 'Geçersiz kademe sayısı.',
    not_started: 'Sezon henüz başlamadı.',
    maxed: 'Tüm kademeler zaten tamamlandı.',
    already_owned: 'Bu zaten sende.',
    // Gelir ürünleri (Başlangıç / Haftalık / Maaş Kartı / Arşiv)
    offer_unavailable: 'Bu teklif şu an geçerli değil.',
    already_bought: 'Bu haftaki teklifi zaten aldın.',
    already_active: 'Maaş Kartın hâlâ aktif. Son 3 günde yenileyebilirsin.',
    no_salary: 'Aktif bir Maaş Kartın yok.',
    not_archived: 'Bu ürün arşivde değil.',
    earn_only: 'Bu ürün satın alınamaz; oynayarak kazanılır.',
  }),
  // Maç sonu görev / başarım durumu (reward.progress)
  progress: Object.freeze({
    counted: 'Görev ilerledi',
    questDone: 'Görev tamamlandı!',
    achievementDone: 'Başarım tamamlandı!',
    seasonXp: 'Sezon XP +',
    seasonBonus: 'bilet +',
    seasonCapped: 'Günlük Sezon XP sınırına ulaştın',
    seasonTier: 'Yeni sezon kademesi!',
    skipped: Object.freeze({
      too_short: 'Maç görev saymadı (5 dk hayatta kalmalısın)',
      inactive: 'Maç görev saymadı (daha çok eylem yap)',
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
