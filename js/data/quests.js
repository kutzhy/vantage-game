// =====================================================================
// VANTAGE: World PvP - js/data/quests.js
// GÜNLÜK GÖREVLER + BAŞARIMLAR (sunucu + istemci ortak, Phaser / DOM yok).
//
//   - Sayaçlar SUNUCUDA tutulur (server/progress.js). İstemci yalnızca gösterir; ilerleme,
//     ödül ve "tamamlandı" kararı sunucudan gelir.
//   - GÜNLÜK GÖREV: her gün Türkiye saatiyle gece yarısı yenilenen 3 görev (KOLAY / ORTA / ZOR).
//     Seçim gün anahtarından türetilir (herkese aynı görevler, deterministik).
//     Toplam ödül: 7 Jeton + 105 XP / gün (hepsi tamamlanırsa). Revizyon 24: Jeton 15 -> 7 (mağaza satışı korunsun).
//   - BAŞARIM: kalıcı hedefler. Ödül: tek seferlik Jeton + (bazılarında) özel kozmetik.
//     Kozmetik, mevcut "kazanılır" altyapısıyla (cosmetics.js, earn: {kind:'ach'}) verilir.
//
// SAYILAN MAÇ (hile / çiftleme önleme; QUEST_RULES):
//   - oyuncu en az 5 dk HAYATTA kalmış, en az 8 kabul edilmiş eylem yapmış olmalı,
//   - maçta en az 20 oyuncu (insan + AI) bulunmalı,
//   - maçtan ayrılan / AI'ya devredilen oyuncunun maçı sayılmaz,
//   - maç başına üst sınırlar (caps) tek maçla sayaç şişirmeyi engeller.
//
// EŞİKLER: AI komutanlarla yapılan bot simülasyonundan (4 maç x 60 komutan, 15 dk) kalibre edildi:
//   komutan başına maçta fethedilen karo p75=417, p90=929, p99=5.346 · yıkılan bina p75=2, p90=4,
//   p99=24 · inşa p75=3, p90=6. AI bomba atmaz; bomba eşikleri tahmindir. GERÇEK İNSAN OYUNUYLA
//   AYARLANMALIDIR: tüm sayılar yalnızca bu dosyadadır.
// =====================================================================
import { getRankFromXP, getRankedInfo } from '../config.js';
import { groupThousands } from '../utils/format.js';

export const QUEST_RULES = Object.freeze({
  minAliveSeconds: 300,   // oyuncunun hayatta geçirdiği süre (oyun saati): 5 dk
  minActions: 8,          // kabul edilen eylem sayısı (saldırı / çıkarma / bina / bomba): AFK önleme
  minParticipants: 20,    // maçtaki oyuncu sayısı (insan + AI)
  minHumans: 1,           // maçtaki insan sayısı (1 = tek başına AI'larla oynayan da sayılır; 2 yapılırsa yalnızca çok oyunculu maçlar sayılır)
  caps: Object.freeze({ tiles: 10000, bombs: 15, destroyed: 60, built: 40 }), // bir maçtan sayılacak en çok değer
});

/** Maç sonunda hesaba işlenen sayaçlar. */
export const COUNTER_STATS = Object.freeze(['tiles', 'bombs', 'destroyed', 'built']);
/** Günlük görevlerin ilerlettiği sayaçlar. */
export const QUEST_STATS = Object.freeze(['matches', 'wins', ...COUNTER_STATS]);
/** Hesapta kalıcı tutulan sayaçlar (başarımlar bunlara bakar). */
export const LIFETIME_STATS = Object.freeze([
  'matches', 'wins', 'tiles', 'bombs', 'destroyed', 'built',
  'bestTiles', 'bestBombs', 'bestDestroyed', 'bestPercent', 'questsClaimed',
]);

export const STAT_LABEL = Object.freeze({
  matches: 'maç', wins: 'zafer', tiles: 'karo', bombs: 'bomba', destroyed: 'bina yıkımı', built: 'bina',
});

// ---------------------------------------------------------------------
// GÜNLÜK GÖREVLER
// ---------------------------------------------------------------------
export const QUEST_TIERS = Object.freeze({
  easy: Object.freeze({ id: 'easy', label: 'KOLAY', order: 0, tokens: 1, xp: 15 }),
  medium: Object.freeze({ id: 'medium', label: 'ORTA', order: 1, tokens: 2, xp: 30 }),
  hard: Object.freeze({ id: 'hard', label: 'ZOR', order: 2, tokens: 4, xp: 60 }),
});
export const QUEST_TIER_ORDER = Object.freeze(['easy', 'medium', 'hard']);

const Q = (id, tier, stat, target, text) => Object.freeze({
  id, tier, stat, target, text,
  tokens: QUEST_TIERS[tier].tokens,
  xp: QUEST_TIERS[tier].xp,
});

export const QUEST_POOL = Object.freeze([
  // KOLAY (1 Jeton + 15 XP)
  Q('e_matches', 'easy', 'matches', 1, '1 maç tamamla'),
  Q('e_tiles', 'easy', 'tiles', 800, '800 karo fethet'),
  Q('e_built', 'easy', 'built', 3, '3 bina inşa et'),
  Q('e_destroyed', 'easy', 'destroyed', 2, '2 düşman binası yık'),
  // ORTA (2 Jeton + 30 XP)
  Q('m_matches', 'medium', 'matches', 2, '2 maç tamamla'),
  Q('m_tiles', 'medium', 'tiles', 2000, '2.000 karo fethet'),
  Q('m_built', 'medium', 'built', 6, '6 bina inşa et'),
  Q('m_destroyed', 'medium', 'destroyed', 4, '4 düşman binası yık'),
  Q('m_bombs', 'medium', 'bombs', 1, '1 bomba isabet ettir'),
  // ZOR (4 Jeton + 60 XP)
  Q('h_wins', 'hard', 'wins', 1, '1 maç kazan'),
  Q('h_tiles', 'hard', 'tiles', 4000, '4.000 karo fethet'),
  Q('h_bombs', 'hard', 'bombs', 2, '2 bomba isabet ettir'),
  Q('h_destroyed', 'hard', 'destroyed', 8, '8 düşman binası yık'),
  Q('h_matches', 'hard', 'matches', 3, '3 maç tamamla'),
]);

const QUEST_BY_ID = new Map(QUEST_POOL.map((q) => [q.id, q]));
export function getQuest(id) { return typeof id === 'string' ? QUEST_BY_ID.get(id) || null : null; }

/** Bir günde (hepsi tamamlanırsa) kazanılabilecek toplam. */
export const QUEST_DAILY_TOTAL = Object.freeze({
  tokens: QUEST_TIER_ORDER.reduce((a, t) => a + QUEST_TIERS[t].tokens, 0),
  xp: QUEST_TIER_ORDER.reduce((a, t) => a + QUEST_TIERS[t].xp, 0),
});

/** FNV-1a 32 bit: gün anahtarından deterministik sayı. */
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Verilen gün anahtarının (YYYY-MM-DD, Türkiye takvimi) 3 görevi: kolay, orta, zor.
 * Aynı gün herkese aynıdır; aynı sayaç iki görevde tekrarlanmaz.
 * @returns {object[]}
 */
export function questsForDay(day) {
  const used = new Set();
  const out = [];
  for (const tier of QUEST_TIER_ORDER) {
    const pool = QUEST_POOL.filter((q) => q.tier === tier);
    const start = hash32(`${day}|${tier}`) % pool.length;
    let pick = null;
    for (let k = 0; k < pool.length; k++) {
      const cand = pool[(start + k) % pool.length];
      if (!used.has(cand.stat)) { pick = cand; break; }
    }
    pick = pick || pool[start];
    used.add(pick.stat);
    out.push(pick);
  }
  return out;
}

// ---------------------------------------------------------------------
// BAŞARIMLAR
//   stat: sayaç adı (LIFETIME_STATS) ya da dış değer: 'level' | 'league' | 'rankedWins'
//   cosmetic: ödül olarak açılan kozmetik kimliği (cosmetics.js'te earn: {kind:'ach', id})
// ---------------------------------------------------------------------
const A = (id, name, desc, stat, target, tokens, cosmetic = null) =>
  Object.freeze({ id, name, desc, stat, target, tokens, cosmetic });

export const ACHIEVEMENTS = Object.freeze([
  A('first_steps', 'İlk Adım', 'İlk maçını tamamla.', 'matches', 1, 3),
  A('matches_10', 'Cephe Çırağı', '10 maç tamamla.', 'matches', 10, 8),
  A('matches_100', 'Yüzüncü Maç', '100 maç tamamla.', 'matches', 100, 30, 'n:centurion'),
  A('wins_10', 'On Zafer', '10 maç kazan.', 'wins', 10, 15),
  A('wins_50', 'Zafer Koleksiyoncusu', '50 maç kazan.', 'wins', 50, 40, 'e:honor'),
  A('tiles_50k', 'Toprak Açlığı', 'Toplam 50.000 karo fethet.', 'tiles', 50000, 20),
  A('tiles_match_6k', 'Büyük Yürüyüş', 'Tek maçta 6.000 karo fethet.', 'bestTiles', 6000, 20, 't:scorched'),
  A('destroyed_match_10', 'Yıkım Ustası', 'Tek maçta 10 bina yık.', 'bestDestroyed', 10, 20, 'n:demolisher'),
  A('bombs_match_3', 'Bombardıman', 'Tek maçta 3 bomba isabet ettir.', 'bestBombs', 3, 15),
  A('bombs_50', 'Cephanelik', 'Toplam 50 bomba isabet ettir.', 'bombs', 50, 30, 'e:warhead'),
  A('built_150', 'Müteahhit', 'Toplam 150 bina inşa et.', 'built', 150, 20, 'b:bastion'),
  A('percent_50', 'Hâkimiyet', 'Bir maçı haritanın %50\'sine sahip bitir.', 'bestPercent', 50, 25, 'n:overlord'),
  A('level_16', 'Mareşal Rütbesi', 'Rütbe ilerlemende Mareşal\'e (Seviye 16) ulaş.', 'level', 16, 10),
  A('league_8', 'Dereceli Mareşal', 'Dereceli\'de Mareşal ligine ulaş.', 'league', 8, 80, 'e:marshalstar'),
  A('ranked_wins_5', 'Derece Avcısı', 'Dereceli\'de 5 maç kazan.', 'rankedWins', 5, 20),
  A('quests_30', 'Düzenli Asker', '30 günlük görev tamamla.', 'questsClaimed', 30, 25, 'b:sentinel'),
]);

const ACH_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export function getAchievement(id) { return typeof id === 'string' ? ACH_BY_ID.get(id) || null : null; }

/** Tüm başarımlardan tek seferlik toplam Jeton. */
export const ACHIEVEMENT_TOKEN_TOTAL = ACHIEVEMENTS.reduce((a, x) => a + x.tokens, 0);

// ---------------------------------------------------------------------
// DURUM HESABI (sunucu ve istemci aynı fonksiyonu kullanır)
// ---------------------------------------------------------------------
/** Hesap alanlarından başarımların baktığı dış değerler. */
export function externalStats(src) {
  const s = src || {};
  return {
    level: getRankFromXP(Number.isFinite(s.xp) ? s.xp : 0).rankIndex + 1,
    league: getRankedInfo(Number.isFinite(s.peakLp) ? s.peakLp : 0).leagueIndex,
    rankedWins: Number.isFinite(s.rankedWins) ? s.rankedWins : 0,
  };
}

/** Başarımın güncel değeri. stats = progress.stats, ext = externalStats(). */
export function achievementValue(ach, stats, ext) {
  const st = stats || {};
  if (ach.stat === 'level' || ach.stat === 'league' || ach.stat === 'rankedWins') return (ext && ext[ach.stat]) || 0;
  const v = st[ach.stat];
  return Number.isFinite(v) ? v : 0;
}

/**
 * Başarım durumları.
 * @param {{stats?:object, achClaimed?:string[]}} progress  wallet.progress
 * @param {{xp?:number, peakLp?:number, rankedWins?:number}} account
 * @returns {{ach:object, value:number, done:boolean, claimed:boolean, ratio:number}[]}
 */
export function achievementStates(progress, account) {
  const p = progress || {};
  const ext = externalStats(account);
  const claimed = new Set(Array.isArray(p.achClaimed) ? p.achClaimed : []);
  return ACHIEVEMENTS.map((ach) => {
    const value = achievementValue(ach, p.stats, ext);
    return {
      ach,
      value,
      done: value >= ach.target,
      claimed: claimed.has(ach.id),
      ratio: Math.max(0, Math.min(1, value / ach.target)),
    };
  });
}

/**
 * Bugünkü görev durumları.
 * @param {{day?:string, quests?:{id:string, progress:number, claimed:boolean}[]}} progress
 */
export function questStates(progress) {
  const list = progress && Array.isArray(progress.quests) ? progress.quests : [];
  const out = [];
  for (const row of list) {
    const quest = getQuest(row && row.id);
    if (!quest) continue;
    const value = Number.isFinite(row.progress) ? row.progress : 0;
    out.push({
      quest,
      value,
      done: value >= quest.target,
      claimed: !!row.claimed,
      ratio: Math.max(0, Math.min(1, value / quest.target)),
    });
  }
  return out;
}

/** Toplanmayı bekleyen ödül sayısı (menü rozeti): { quests, achievements, total }. */
export function claimableCount(progress, account) {
  const q = questStates(progress).filter((s) => s.done && !s.claimed).length;
  const a = achievementStates(progress, account).filter((s) => s.done && !s.claimed).length;
  return { quests: q, achievements: a, total: q + a };
}

/** Sayıyı Türkçe binlik ayraçla yazar: 4000 -> "4.000". */
export function fmtCount(n) {
  return groupThousands(n);
}
