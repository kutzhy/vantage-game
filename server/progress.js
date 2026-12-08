// =====================================================================
// VANTAGE: World PvP - server/progress.js
// SAYAÇ MOTORU + GÜNLÜK GÖREV + BAŞARIM (Revizyon 23, 2. Aşama). Saf Node; Phaser / DOM yok.
//
//   MatchLedger      : maç sırasında insan oyuncu başına SUNUCU sayaçları (fethedilen karo, isabet eden
//                      bomba, yıkılan bina, inşa edilen bina, kabul edilen eylem). İstemci hiçbir
//                      sayaca dokunamaz: değerler yalnızca oyun sisteminin ürettiği karo değişimi /
//                      olay akışından ve sunucunun kabul ettiği eylemlerden gelir.
//   qualifyMatch     : maçın görev / başarım için "sayılıp sayılmayacağı" (asgari süre, eylem, oyuncu).
//   applyMatch       : maç sonunda sayılan maçı hesabın kalıcı sayaçlarına ve günlük görev ilerlemesine işler.
//   claimQuest / claimAchievement : ödül toplama (SUNUCU doğrular, çift toplama olmaz).
//   progressView     : istemciye giden özet (cüzdanın "progress" alanı).
//
// Hesap alanı: acc.progress = {
//   stats:   { matches, wins, tiles, bombs, destroyed, built, bestTiles, bestBombs, bestDestroyed, bestPercent, questsClaimed },
//   quests:  { day, ids:[3 görev], progress:{matches,wins,tiles,bombs,destroyed,built}, claimed:[ids] },
//   achClaimed: [başarım kimlikleri]   // toplananlar; kozmetik ödüller bundan türetilir
// }
// Gün anahtarı Türkiye saatine göredir (js/config.js -> dayKey); gece yarısı görevler yenilenir.
// Ödül yolları AccountStore'un tek defter fonksiyonlarındadır (addTokens / addXp / syncMilestones).
// =====================================================================
import {
  QUEST_RULES, QUEST_STATS, COUNTER_STATS, LIFETIME_STATS, ACHIEVEMENTS,
  questsForDay, getQuest, getAchievement, achievementValue, externalStats,
} from '../js/data/quests.js';

const MAX_STAT = 1e9;
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(MAX_STAT, Math.floor(v)) : 0);

// ---------------------------------------------------------------------
// MAÇ DEFTERİ (oyun odası başına, insan oyuncular için)
// ---------------------------------------------------------------------
export class MatchLedger {
  constructor() {
    /** @type {Map<number, {tiles:number,bombs:number,destroyed:number,built:number,actions:number}>} */
    this.rows = new Map();
  }

  _row(owner) {
    let r = this.rows.get(owner);
    if (!r) {
      r = { tiles: 0, bombs: 0, destroyed: 0, built: 0, actions: 0 };
      this.rows.set(owner, r);
    }
    return r;
  }

  /**
   * Karo değişimleri [karo, yeniSahip, ...] (Combat.drainTileChanges). Sahipsiz (0) yapılanlar bomba
   * kraterleridir ve sayılmaz. credit(owner): bu sahibe sayaç yazılabilir mi (insan, devredilmemiş).
   */
  addTiles(tiles, credit) {
    for (let i = 0; i + 1 < tiles.length; i += 2) {
      const o = tiles[i + 1];
      if (o > 0 && credit(o)) this._row(o).tiles++;
    }
  }

  /** Savaş olayları (Combat.drainEvents). */
  addEvents(events, credit) {
    for (const e of events) {
      if (e.type === 'bomb:explode') {
        // Yalnızca bir şeye İSABET eden bomba sayılır (SAM'a takılan: 'bomb:intercepted', boşa giden: tilesHit 0)
        if (credit(e.attacker) && e.tilesHit > 0) {
          const r = this._row(e.attacker);
          r.bombs++;
          r.destroyed += num(e.destroyed);
        }
      } else if (e.type === 'building:destroyed') {
        // Fetihle ele geçirilen karodaki düşman binası
        if (e.owner > 0 && credit(e.by)) this._row(e.by).destroyed += Math.max(1, num(e.count));
      }
    }
  }

  /** Sunucunun KABUL ETTİĞİ eylem (saldırı / çıkarma / bina / bomba). kind 'build' ise ayrıca bina sayılır. */
  note(owner, kind) {
    const r = this._row(owner);
    r.actions++;
    if (kind === 'build') r.built++;
  }

  get(owner) {
    return this.rows.get(owner) || { tiles: 0, bombs: 0, destroyed: 0, built: 0, actions: 0 };
  }

  /** Oda yedeği (roomSnapshot) için. */
  exportState() {
    const rows = [];
    for (const [o, r] of this.rows) rows.push([o, r.tiles, r.bombs, r.destroyed, r.built, r.actions]);
    return { v: 1, rows };
  }

  importState(s) {
    this.rows.clear();
    if (!s || !Array.isArray(s.rows)) return;
    for (const row of s.rows) {
      if (!Array.isArray(row) || !Number.isInteger(row[0]) || row[0] <= 0 || row[0] > 255) continue;
      this.rows.set(row[0], {
        tiles: num(row[1]), bombs: num(row[2]), destroyed: num(row[3]), built: num(row[4]), actions: num(row[5]),
      });
    }
  }
}

// ---------------------------------------------------------------------
// HESAP ŞEKLİ
// ---------------------------------------------------------------------
function blankStats(acc) {
  const s = {};
  for (const k of LIFETIME_STATS) s[k] = 0;
  // Eski hesaplar: bugüne kadarki maç / zafer sayısı korunur (ilerleme sıfırlanmaz)
  s.matches = num(acc && acc.matches);
  s.wins = num(acc && acc.wins);
  return s;
}

function blankQuests() {
  const progress = {};
  for (const k of QUEST_STATS) progress[k] = 0;
  return { day: '', ids: [], progress, claimed: [] };
}

/**
 * progress alanını doğrular / tamamlar. Kullanıcı verisi (kalıcı dosya) güvenilmez sayılır.
 * @returns {boolean} değişti mi
 */
export function ensureProgress(acc) {
  let changed = false;
  if (!acc.progress || typeof acc.progress !== 'object') {
    acc.progress = { stats: blankStats(acc), quests: blankQuests(), achClaimed: [] };
    return true;
  }
  const p = acc.progress;
  if (!p.stats || typeof p.stats !== 'object') { p.stats = blankStats(acc); changed = true; }
  for (const k of LIFETIME_STATS) {
    const v = num(p.stats[k]);
    if (p.stats[k] !== v) { p.stats[k] = v; changed = true; }
  }
  if (!p.quests || typeof p.quests !== 'object') { p.quests = blankQuests(); changed = true; }
  const q = p.quests;
  if (typeof q.day !== 'string') { q.day = ''; changed = true; }
  if (!Array.isArray(q.ids)) { q.ids = []; changed = true; }
  if (!Array.isArray(q.claimed)) { q.claimed = []; changed = true; }
  if (!q.progress || typeof q.progress !== 'object') { q.progress = blankQuests().progress; changed = true; }
  for (const k of QUEST_STATS) {
    const v = num(q.progress[k]);
    if (q.progress[k] !== v) { q.progress[k] = v; changed = true; }
  }
  if (!Array.isArray(p.achClaimed)) { p.achClaimed = []; changed = true; }
  const cleaned = [...new Set(p.achClaimed.filter((id) => getAchievement(id)))];
  if (cleaned.length !== p.achClaimed.length) { p.achClaimed = cleaned; changed = true; }
  return changed;
}

/**
 * Şekli doğrular ve gün değiştiyse (Türkiye gece yarısı) görevleri yeniler.
 * @returns {boolean} değişti mi
 */
export function syncProgress(acc, day) {
  let changed = ensureProgress(acc);
  const q = acc.progress.quests;
  const valid = Array.isArray(q.ids) && q.ids.length === 3 && q.ids.every((id) => !!getQuest(id));
  if (q.day !== day || !valid) {
    const fresh = blankQuests();
    fresh.day = day;
    fresh.ids = questsForDay(day).map((x) => x.id);
    acc.progress.quests = fresh;
    changed = true;
  }
  return changed;
}

// ---------------------------------------------------------------------
// MAÇ DEĞERLENDİRME
// ---------------------------------------------------------------------
/**
 * Maç görev / başarım için sayılır mı? (hile ve AFK önleme)
 * @param {{aliveMs:number, actions:number, participants:number, humans:number}} sample
 * @returns {{counted:boolean, reason?:'too_short'|'inactive'|'few_players'}}
 */
export function qualifyMatch(sample) {
  const r = QUEST_RULES;
  if (!(sample.aliveMs >= r.minAliveSeconds * 1000)) return { counted: false, reason: 'too_short' };
  if (!(sample.actions >= r.minActions)) return { counted: false, reason: 'inactive' };
  if (!(sample.participants >= r.minParticipants) || !(sample.humans >= r.minHumans)) {
    return { counted: false, reason: 'few_players' };
  }
  return { counted: true };
}

const cap = (v, max) => Math.min(max, num(v));

/**
 * Biten maçı hesaba işler.
 * @param {object} store  AccountStore (yalnızca _markDirty kullanılır)
 * @param {object} acc
 * @param {{tiles:number,bombs:number,destroyed:number,built:number,actions:number,aliveMs:number,
 *          won:boolean,percent:number,participants:number,humans:number}} sample
 * @param {string} day  Türkiye gün anahtarı
 * @returns {{counted:boolean, reason?:string, gained:object|null, completedQuests:string[], newAchievements:string[]}}
 */
export function applyMatch(store, acc, sample, day) {
  syncProgress(acc, day);
  const verdict = qualifyMatch(sample);
  store._markDirty();
  if (!verdict.counted) {
    return { counted: false, reason: verdict.reason, gained: null, completedQuests: [], newAchievements: [] };
  }

  const p = acc.progress;
  const q = p.quests;
  const caps = QUEST_RULES.caps;
  const gained = {};
  for (const k of COUNTER_STATS) gained[k] = cap(sample[k], caps[k]);
  const percent = Number.isFinite(sample.percent) ? Math.max(0, Math.min(100, sample.percent)) : 0;

  const doneBefore = new Set(
    q.ids.filter((id) => { const x = getQuest(id); return x && q.progress[x.stat] >= x.target; })
  );
  const ext0 = externalStats(acc);
  const achBefore = new Set(ACHIEVEMENTS.filter((a) => achievementValue(a, p.stats, ext0) >= a.target).map((a) => a.id));

  // Kalıcı sayaçlar
  p.stats.matches = num(p.stats.matches + 1);
  if (sample.won) p.stats.wins = num(p.stats.wins + 1);
  for (const k of COUNTER_STATS) p.stats[k] = num(p.stats[k] + gained[k]);
  p.stats.bestTiles = Math.max(p.stats.bestTiles, gained.tiles);
  p.stats.bestBombs = Math.max(p.stats.bestBombs, gained.bombs);
  p.stats.bestDestroyed = Math.max(p.stats.bestDestroyed, gained.destroyed);
  p.stats.bestPercent = Math.max(p.stats.bestPercent, Math.floor(percent));

  // Günlük görev sayaçları
  q.progress.matches = num(q.progress.matches + 1);
  if (sample.won) q.progress.wins = num(q.progress.wins + 1);
  for (const k of COUNTER_STATS) q.progress[k] = num(q.progress[k] + gained[k]);

  const completedQuests = q.ids.filter((id) => {
    const x = getQuest(id);
    return x && !doneBefore.has(id) && q.progress[x.stat] >= x.target;
  });
  const ext1 = externalStats(acc);
  const newAchievements = ACHIEVEMENTS
    .filter((a) => !achBefore.has(a.id) && achievementValue(a, p.stats, ext1) >= a.target)
    .map((a) => a.id);

  return { counted: true, gained, completedQuests, newAchievements };
}

// ---------------------------------------------------------------------
// ÖDÜL TOPLAMA
// ---------------------------------------------------------------------
export function claimQuest(store, acc, id, day) {
  syncProgress(acc, day);
  const quest = getQuest(id);
  const q = acc.progress.quests;
  if (!quest || !q.ids.includes(quest.id)) return { ok: false, reason: 'unknown_quest' };
  if (q.claimed.includes(quest.id)) return { ok: false, reason: 'already_claimed' };
  if ((q.progress[quest.stat] || 0) < quest.target) return { ok: false, reason: 'not_complete' };
  q.claimed.push(quest.id);
  acc.progress.stats.questsClaimed = num(acc.progress.stats.questsClaimed + 1);
  store.addTokens(acc, quest.tokens);
  const rankIndex = store.addXp(acc, quest.xp);
  const gifts = store.syncMilestones(acc); // yeni seviye hediyesi (idempotent)
  store._markDirty();
  return { ok: true, kind: 'quest', id: quest.id, tokens: quest.tokens, xp: quest.xp, rankIndex, gifts };
}

export function claimAchievement(store, acc, id, day) {
  syncProgress(acc, day);
  const ach = getAchievement(id);
  if (!ach) return { ok: false, reason: 'unknown_achievement' };
  const p = acc.progress;
  if (p.achClaimed.includes(ach.id)) return { ok: false, reason: 'already_claimed' };
  if (achievementValue(ach, p.stats, externalStats(acc)) < ach.target) return { ok: false, reason: 'not_complete' };
  p.achClaimed.push(ach.id);
  store.addTokens(acc, ach.tokens);
  store._markDirty();
  return { ok: true, kind: 'achievement', id: ach.id, tokens: ach.tokens, cosmetic: ach.cosmetic || null };
}

// ---------------------------------------------------------------------
// İSTEMCİYE ÖZET
// ---------------------------------------------------------------------
/** wallet.progress: istemci görev / başarım durumlarını bundan ve ortak veri dosyasından hesaplar. */
export function progressView(acc, day) {
  syncProgress(acc, day);
  const p = acc.progress;
  const q = p.quests;
  return {
    day: q.day,
    quests: q.ids.map((id) => {
      const x = getQuest(id);
      return { id, progress: q.progress[x.stat] || 0, claimed: q.claimed.includes(id) };
    }),
    stats: { ...p.stats },
    achClaimed: [...p.achClaimed],
  };
}

/** Kozmetik "kazanma" hesabı için toplanmış başarım kimlikleri. */
export function claimedAchievements(acc) {
  return acc.progress && Array.isArray(acc.progress.achClaimed) ? acc.progress.achClaimed : [];
}
