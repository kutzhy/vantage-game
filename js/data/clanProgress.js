// =====================================================================
// VANTAGE: World PvP - js/data/clanProgress.js
// KLAN İLERLEMESİ (Revizyon 95, "Klan B"): Klan Puanı (KP), 10 kademe klan seviyesi, haftalık 3 görev + 3 kademeli sandık,
// haftalık sıralama ve 4 lig. Sunucu + istemci ortak (Phaser / DOM yok). Kurallar SUNUCUDA uygulanır (server/clanProgress.js).
//
// İLKELER
//   - Hiçbir ödül maç içi güç vermez; ödül yalnız küçük Jeton + (3. sandıkta) sabit sırayla bir TEMEL kozmetik. Rastgele kutu YOK.
//   - KP galibiyete değil KATILIM + SIRALAMA + BÖLGE'ye bağlıdır (60 kişilik maçta kazanmak nadirdir).
//   - Kişi başı haftalık KP tavanı vardır (klan değiştirmek tavanı sıfırlamaz).
//   - Haftalık hedefler aktif üye sayısına göre ölçeklenir.
//   - Özel maç / eğitim KP vermez. Hafta sınırı, haftalık teklif sayacıyla (js/data/offers.js weekIndex) AYNIDIR.
// =====================================================================

export const CLAN_PROGRESS = Object.freeze({
  basePoints: 10,          // sayılan her maç (5 dk hayatta + yeterli eylem; bkz. QUEST_RULES)
  territoryCap: 10,        // her %1 bölge = 1 puan, en çok 10
  placement: Object.freeze([[1, 15], [3, 10], [10, 6], [20, 3]]), // [en çok sıra, puan]
  togetherBonus: 5,        // aynı lobiden klan üyesiyle aynı odada oynanan maç
  weeklyCapPerPlayer: 400, // hesap başına haftalık KP tavanı (hangi klanda olursa olsun)
  minClaimMatches: 2,      // sandığı almak için bu hafta klan adına en az bu kadar SAYILAN maç
  activeDays: 14,          // "aktif üye": son 14 günde klana KP getirmiş
  rankRows: 20,            // sıralama listesinin uzunluğu
  togetherKeep: 30,        // "birlikte oyna" tekrarını önleyen son oda kimliği sayısı
  chestCosmeticLevel: 3,   // 3. sandıkta kozmetik bu klan seviyesinden itibaren
  chestCosmeticFallback: 5, // kozmetik kalmadıysa yerine Jeton
});

/** 10 kademe klan seviyesi (toplam KP eşiği). */
export const CLAN_LEVELS = Object.freeze([
  Object.freeze({ level: 1, name: 'MÜFREZE', kp: 0 }),
  Object.freeze({ level: 2, name: 'BÖLÜK', kp: 400 }),
  Object.freeze({ level: 3, name: 'TABUR', kp: 1200 }),
  Object.freeze({ level: 4, name: 'ALAY', kp: 3000 }),
  Object.freeze({ level: 5, name: 'TUGAY', kp: 6000 }),
  Object.freeze({ level: 6, name: 'TÜMEN', kp: 10000 }),
  Object.freeze({ level: 7, name: 'KOLORDU', kp: 16000 }),
  Object.freeze({ level: 8, name: 'ORDU', kp: 24000 }),
  Object.freeze({ level: 9, name: 'ORDULAR GRUBU', kp: 36000 }),
  Object.freeze({ level: 10, name: 'CEPHE', kp: 52000 }),
]);

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Toplam KP -> seviye bilgisi. progress: bir sonraki seviyeye oran (son seviyede 1). */
export function clanLevelFor(kp) {
  const v = num(kp);
  let i = 0;
  while (i + 1 < CLAN_LEVELS.length && v >= CLAN_LEVELS[i + 1].kp) i++;
  const cur = CLAN_LEVELS[i];
  const next = CLAN_LEVELS[i + 1] || null;
  return {
    level: cur.level, name: cur.name, kp: v, from: cur.kp, to: next ? next.kp : null, nextName: next ? next.name : null,
    progress: next ? Math.min(1, (v - cur.kp) / (next.kp - cur.kp)) : 1,
  };
}

/**
 * Bir maçtan klana gidecek KP (kişi başı, TAVAN uygulanmadan).
 * @param {{percent:number, placement:number|null, together:boolean}} s
 */
export function matchKp(s) {
  const percent = Number.isFinite(s && s.percent) ? Math.max(0, Math.min(100, s.percent)) : 0;
  const placement = s && Number.isInteger(s.placement) && s.placement >= 1 ? s.placement : null;
  const base = CLAN_PROGRESS.basePoints;
  const territory = Math.min(CLAN_PROGRESS.territoryCap, Math.floor(percent));
  let place = 0;
  if (placement !== null) {
    for (const [maxRank, pts] of CLAN_PROGRESS.placement) if (placement <= maxRank) { place = pts; break; }
  }
  const together = s && s.together ? CLAN_PROGRESS.togetherBonus : 0;
  return { base, territory, place, together, total: base + territory + place + together };
}

/** Haftalık görevler. Hedefler aktif üye sayısına (en az 1) göre ölçeklenir. */
export const CLAN_MISSIONS = Object.freeze([
  Object.freeze({ id: 'matches', title: 'ORTAK HEDEF' }),
  Object.freeze({ id: 'members', title: 'KATKI HEDEFİ' }),
  Object.freeze({ id: 'together', title: 'BİRLİKTE OYNA' }),
]);

export function missionTargets(active) {
  const a = Math.max(1, Math.min(30, num(active) || 1));
  return {
    matches: Math.max(3, Math.min(60, a * 3)),
    members: Math.max(1, Math.ceil(a * 0.6)),
    together: Math.max(1, Math.min(6, 1 + Math.floor(a / 4))),
  };
}

/** Görev açıklaması (hitapsız, edilgen). */
export function missionText(id, target) {
  switch (id) {
    case 'matches': return `Klan üyeleriyle toplam ${target} maç tamamlanır.`;
    case 'members': return `En az ${target} üye bu hafta klana puan getirir.`;
    case 'together': return `Lobiden, klan üyeleriyle birlikte ${target} maç oynanır.`;
    default: return '';
  }
}

/** Haftalık sandıklar: tier 1..3 = tamamlanan görev sayısı. Seviye arttıkça büyür; hiçbiri oyun gücü vermez. */
export const CLAN_CHEST_JETON = Object.freeze([
  Object.freeze([2, 2, 3, 3, 3, 4, 4, 4, 5, 5]),      // 1. sandık (1 görev)
  Object.freeze([3, 4, 4, 5, 5, 6, 6, 7, 7, 8]),      // 2. sandık (2 görev)
  Object.freeze([5, 5, 6, 7, 8, 9, 10, 11, 12, 14]),  // 3. sandık (3 görev)
]);

/** @returns {{tier:number, jeton:number, cosmetic:boolean}[]} */
export function chestTable(level) {
  const i = Math.max(1, Math.min(CLAN_LEVELS.length, num(level) || 1)) - 1;
  return [1, 2, 3].map((tier) => ({
    tier,
    jeton: CLAN_CHEST_JETON[tier - 1][i],
    cosmetic: tier === 3 && i + 1 >= CLAN_PROGRESS.chestCosmeticLevel,
  }));
}

/** Haftalık lig kademeleri (o haftaki klan puanına göre; 8'li kova yok, terfi / düşüş mantığı yok). */
export const CLAN_LEAGUES = Object.freeze([
  Object.freeze({ index: 0, name: 'DEMİR', from: 0 }),
  Object.freeze({ index: 1, name: 'BRONZ', from: 400 }),
  Object.freeze({ index: 2, name: 'ÇELİK', from: 1200 }),
  Object.freeze({ index: 3, name: 'TİTAN', from: 3000 }),
]);

export function clanLeagueFor(weeklyKp) {
  const v = num(weeklyKp);
  let i = 0;
  while (i + 1 < CLAN_LEAGUES.length && v >= CLAN_LEAGUES[i + 1].from) i++;
  const next = CLAN_LEAGUES[i + 1] || null;
  return { index: i, name: CLAN_LEAGUES[i].name, next: next ? { name: next.name, from: next.from } : null };
}

/** Sunucu "reason" kodları -> kısa Türkçe (hitapsız; ünlem / emoji yok). */
export function clanProgressReason(r) {
  switch (r) {
    case 'not_in_clan': return 'Bir klanda değil.';
    case 'nothing_to_claim': return 'Alınacak sandık yok.';
    case 'need_contribution': return `Sandık için bu hafta klan adına en az ${CLAN_PROGRESS.minClaimMatches} maç oynanmış olmalı.`;
    case 'already_claimed': return 'Bu haftanın sandıkları zaten alındı.';
    case 'rate_limited': return 'Çok sık işlem yapıldı. Kısa süre beklenmeli.';
    case 'no_account': return 'Hesap bulunamadı.';
    case 'offline': case 'no_connection': return 'Sunucu bağlantısı yok.';
    default: return 'İşlem yapılamadı.';
  }
}
