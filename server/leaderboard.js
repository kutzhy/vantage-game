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
import { getRankFromXP } from '../js/config.js';
import { LEADERBOARD, isLeaderboardCategory } from '../js/data/social.js';
import { nameOf } from './career.js';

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

/** Ekrana giden satır (hesap kimliği YOK). */
export function publicEntry(acc, rank) {
  return {
    rank,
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
  view(category, acc = null, now = Date.now()) {
    if (!isLeaderboardCategory(category)) return { ok: false, reason: 'bad_category' };
    this._fresh(now);
    const d = this.data[category];
    const rank = this._rankFor(category, acc);
    return {
      ok: true,
      category,
      builtAt: this.builtAt,
      total: d.sorted.length,
      size: this.size,
      entries: d.entries,
      me: acc ? { ...publicEntry(acc, rank), listed: rank !== null } : null,
    };
  }
}
