// =====================================================================
// VANTAGE: World PvP - server/leaderboard.js
// GLOBAL LİDERLİK TABLOSU (Revizyon 26). Saf Node; Phaser / DOM yok.
//
//   İKİ KATEGORİ (js/data/social.js -> LEADERBOARD):
//     lp : Ranked Lig Puanı. Ranked maç oynamış hesaplar listelenir. Sıra: LP, en yüksek LP, Ranked zaferi.
//     xp : Toplam XP (seviye / rütbe). XP'si olan hesaplar listelenir. Sıra: XP, zafer sayısı.
//   Eşitlikte en eski hesap önde, sonra hesap numarası (sıra HER ZAMAN kesindir; iki oyuncu aynı sırayı almaz).
//
//   ÖNBELLEK: Liste, veritabanındaki tüm hesaplar taranarak en çok 30 sn'de bir yeniden kurulur
//   (istek başına tarama yok). Kendi sıran bu önbellekten gelir; listede olmayan hesap için ikili arama kullanılır.
//   GİZLİLİK: Hesap kimliği ve gizli anahtar ASLA gönderilmez; yalnızca ad, XP / LP, rütbe ve bayrak.
// =====================================================================
import { createHash } from 'crypto';
import { getRankFromXP, getRankedInfo } from '../js/config.js';
import { getFlag } from '../js/data/flags.js';
import { getCosmetic } from '../js/data/cosmetics.js';
import { ACHIEVEMENTS } from '../js/data/quests.js';
import { LEADERBOARD, isLeaderboardCategory } from '../js/data/social.js';
import { nameOf } from './career.js';
import { relationOf } from './social.js';

const n0 = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Kategoriye göre sıralama anahtarları (küçük = daha iyi). */
const COMPARE = Object.freeze({
  lp: (a, b) =>
    n0(b.lp) - n0(a.lp) ||
    n0(b.peakLp) - n0(a.peakLp) ||
    n0(b.rankedWins) - n0(a.rankedWins) ||
    n0(a.createdAt) - n0(b.createdAt) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  xp: (a, b) =>
    n0(b.xp) - n0(a.xp) ||
    n0(b.wins) - n0(a.wins) ||
    n0(a.createdAt) - n0(b.createdAt) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
});

/** Listeye girme koşulu. */
const ELIGIBLE = Object.freeze({
  lp: (acc) => n0(acc.rankedMatches) > 0 || n0(acc.lp) > 0,
  xp: (acc) => n0(acc.xp) > 0,
});

/** Herkese açık, geri çevrilemez oyuncu kimliği (hesap kimliği ASLA gitmez). */
export function publicId(acc) {
  return createHash('sha256').update('vantage-pid:' + String(acc && acc.id)).digest('hex').slice(0, 14);
}

/** Hesabın ülke kodu: kuşanılan ÜLKE bayrağı (yoksa null). */
export function countryOf(acc) {
  const f = getFlag(acc && acc.equippedFlag);
  return f && f.type === 'country' && f.code ? f.code : null;
}

/** Ekrana giden satır (hesap kimliği YOK). */
export function publicEntry(acc, rank) {
  return {
    rank,
    pid: publicId(acc),
    name: nameOf(acc),
    xp: n0(acc.xp),
    rankIndex: getRankFromXP(n0(acc.xp)).rankIndex,
    lp: n0(acc.lp),
    flag: typeof acc.equippedFlag === 'string' ? acc.equippedFlag : null,
  };
}

export class Leaderboard {
  /**
   * @param {{accounts: Map<string, object>}} store  AccountStore (yalnızca accounts Map'i okunur)
   * @param {{size?:number, cacheMs?:number}} [opts]
   */
  constructor(store, opts = {}) {
    this.store = store;
    this.size = opts.size ?? LEADERBOARD.size;
    this.cacheMs = opts.cacheMs ?? LEADERBOARD.cacheMs;
    this.builtAt = -Infinity;
    /** @type {Record<string, {sorted: object[], rankOf: Map<string, number>, entries: object[]}>} */
    this.data = {};
    this.scoped = new Map(); // 'cat:ÜLKE' -> { sorted, rankOf, entries } (rebuild'de sıfırlanır)
  }

  /** Önbelleği yeniden kurar. */
  rebuild(now = Date.now()) {
    const accounts = [...this.store.accounts.values()];
    for (const cat of LEADERBOARD.categories) {
      const sorted = accounts.filter(ELIGIBLE[cat.id]).sort(COMPARE[cat.id]);
      const rankOf = new Map();
      sorted.forEach((acc, i) => rankOf.set(acc.id, i + 1));
      const entries = sorted.slice(0, this.size).map((acc, i) => publicEntry(acc, i + 1));
      this.data[cat.id] = { sorted, rankOf, entries };
    }
    this.scoped.clear();
    this.builtAt = now;
  }

  _fresh(now) {
    if (now - this.builtAt >= this.cacheMs || now < this.builtAt) this.rebuild(now);
  }

  /** Kendi sıran (hesap listede değilse ikili aramayla; uygun değilse null). */
  _rankFor(category, acc) {
    if (!acc || !ELIGIBLE[category](acc)) return null;
    const d = this.data[category];
    const cached = d.rankOf.get(acc.id);
    if (cached) return cached;
    // Önbellekten sonra uygun hale gelmiş hesap: sıralı listede eklenme yeri
    const cmp = COMPARE[category];
    let lo = 0;
    let hi = d.sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmp(d.sorted[mid], acc) < 0) lo = mid + 1;
      else hi = mid;
    }
    return lo + 1;
  }

  /**
   * İstemciye giden görünüm.
   * @param {string} category  'lp' | 'xp'
   * @param {object|null} acc  isteyen hesap (yoksa me = null)
   * @returns {{ok:boolean, reason?:string, category?:string, builtAt?:number, total?:number, size?:number,
   *            entries?:object[], me?:object|null}}
   */
  view(category, acc = null, now = Date.now(), scope = 'world', ctx = null) {
    if (!isLeaderboardCategory(category)) return { ok: false, reason: 'bad_category' };
    this._fresh(now);
    if (scope === 'country') return this._countryView(category, acc);
    if (scope === 'friends' || scope === 'clan') return this._groupView(category, acc, scope, ctx);
    if (scope !== 'world' && scope !== undefined) return { ok: false, reason: 'scope_unavailable' };
    const d = this.data[category];
    const rank = this._rankFor(category, acc);
    return {
      ok: true,
      category,
      scope: 'world',
      builtAt: this.builtAt,
      total: d.sorted.length,
      size: this.size,
      entries: d.entries,
      me: acc ? { ...publicEntry(acc, rank), listed: rank !== null } : null,
    };
  }

  /** ARKADAŞLAR / KLAN: yalnızca ctx.ids kümesindekiler (+ ben); sıra grup içinde yeniden numaralanır. */
  _groupView(category, acc, scope, ctx) {
    const ids = new Set(ctx && ctx.ids ? ctx.ids : []);
    if (acc) ids.add(acc.id);
    const sorted = this.data[category].sorted.filter((a) => ids.has(a.id));
    const entries = sorted.slice(0, this.size).map((a, i) => publicEntry(a, i + 1));
    const idx = acc ? sorted.findIndex((a) => a.id === acc.id) : -1;
    const rank = idx >= 0 ? idx + 1 : null;
    return {
      ok: true, category, scope, builtAt: this.builtAt, total: sorted.length, size: this.size, entries,
      me: acc ? { ...publicEntry(acc, rank), listed: rank !== null } : null,
      empty: scope === 'friends' ? (ids.size <= 1) : (ids.size <= 1 && !(ctx && ctx.inClan)),
      noClan: scope === 'clan' && !(ctx && ctx.inClan),
    };
  }

  /** ÜLKEM: yalnızca isteyenle aynı ülke bayrağını kuşananlar; sıra ülke içinde yeniden numaralanır. */
  _countryView(category, acc) {
    const code = countryOf(acc);
    if (!code) return { ok: true, category, scope: 'country', builtAt: this.builtAt, total: 0, size: this.size, entries: [], me: acc ? { ...publicEntry(acc, null), listed: false } : null, noCountry: true };
    const key = `${category}:${code}`;
    let d = this.scoped.get(key);
    if (!d) {
      const sorted = this.data[category].sorted.filter((a) => countryOf(a) === code);
      const rankOf = new Map();
      sorted.forEach((a, i) => rankOf.set(a.id, i + 1));
      d = { sorted, rankOf, entries: sorted.slice(0, this.size).map((a, i) => publicEntry(a, i + 1)) };
      this.scoped.set(key, d);
    }
    const rank = d.rankOf.get(acc.id) || null;
    return {
      ok: true, category, scope: 'country', country: code, builtAt: this.builtAt, total: d.sorted.length, size: this.size,
      entries: d.entries, me: { ...publicEntry(acc, rank), listed: rank !== null },
    };
  }

  /** Herkese açık oyuncu kartı (pid ile). Yalnızca ad, rütbe/lig, istatistik, kuşanılanlar ve alınmış başarımlar. */
  playerCard(pid, viewer = null) {
    if (typeof pid !== 'string' || !/^[0-9a-f]{14}$/.test(pid)) return null;
    for (const acc of this.store.accounts.values()) {
      if (publicId(acc) !== pid) continue;
      const matches = n0(acc.matches);
      const wins = n0(acc.wins);
      const eq = acc.equippedCosmetics && typeof acc.equippedCosmetics === 'object' ? acc.equippedCosmetics : {};
      const equipped = Object.values(eq).filter((id) => typeof id === 'string' && getCosmetic(id)).slice(0, 6);
      const claimed = new Set(acc.progress && Array.isArray(acc.progress.achClaimed) ? acc.progress.achClaimed : []);
      const achievements = ACHIEVEMENTS.filter((a) => claimed.has(a.id)).map((a) => a.id);
      return {
        pid, name: nameOf(acc), xp: n0(acc.xp), rankIndex: getRankFromXP(n0(acc.xp)).rankIndex,
        lp: n0(acc.lp), peakLeague: getRankedInfo(n0(acc.peakLp)).leagueIndex, flag: typeof acc.equippedFlag === 'string' ? acc.equippedFlag : null,
        matches, wins, rankedWins: n0(acc.rankedWins), equipped, achievements, achievementTotal: ACHIEVEMENTS.length,
        relation: viewer ? relationOf(viewer, acc) : 'none',
        blocked: !!(viewer && Array.isArray(viewer.blocked) && viewer.blocked.includes(acc.id)),
      };
    }
    return null;
  }
}
