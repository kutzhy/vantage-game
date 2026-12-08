// =====================================================================
// VANTAGE: World PvP - server/matchReport.js
// MAÇ RAPORU + "MAÇIN MVP'LERİ" (Revizyon 26). Saf Node; Phaser / DOM yok.
//
//   ReportLedger      : maç sırasında HER oyuncu (insan + AI) için SUNUCU sayaçları: ele geçirilen karo,
//                       atılan bomba (türüne göre), elediği rakip sayısı, elenme anı. Değerler yalnızca
//                       oyun sisteminin ürettiği karo değişimi / olay akışından gelir; istemci dokunamaz.
//                       (Görev / başarım sayaçları server/progress.js -> MatchLedger'dadır, ondan bağımsızdır.)
//   buildMatchReport  : maç sonunda tüm oyuncuları sıralar, "Maçın MVP'leri"ni seçer.
//   reportFor         : bir oyuncuya gidecek özet (ilk N satır + kendi satırı + MVP'ler).
//
// Tanımlar için bkz. js/data/social.js.
// =====================================================================
import { isPlayerOwner } from '../js/systems/Map.js';
import { MVP_CATEGORIES, BOMB_TYPE_IDS, REPORT_RULES } from '../js/data/social.js';

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(REPORT_RULES.maxValue, Math.floor(v)) : 0);

function blankRow() {
  const types = {};
  for (const id of BOMB_TYPE_IDS) types[id] = 0;
  return { tiles: 0, bombs: 0, kills: 0, types };
}

export class ReportLedger {
  constructor() {
    /** @type {Map<number, {tiles:number,bombs:number,kills:number,types:Record<string,number>}>} */
    this.rows = new Map();
    /** @type {Map<number, number>} sahip -> elenme anı (oyun zamanı, ms) */
    this.elim = new Map();
  }

  _row(owner) {
    let r = this.rows.get(owner);
    if (!r) {
      r = blankRow();
      this.rows.set(owner, r);
    }
    return r;
  }

  /** Karo değişimleri [karo, yeniSahip, ...]. Sahipsiz (0, bomba krateri) ve kabile sayılmaz. */
  addTiles(tiles, isPlayer = isPlayerOwner) {
    for (let i = 0; i + 1 < tiles.length; i += 2) {
      const o = tiles[i + 1];
      if (o > 0 && isPlayer(o)) this._row(o).tiles++;
    }
  }

  /** Savaş olayları (Combat.drainEvents). nowMs: oyun zamanı (elenme anı için). */
  addEvents(events, nowMs = 0, isPlayer = isPlayerOwner) {
    for (const e of events) {
      if (e.type === 'bomb:launch') {
        if (isPlayer(e.attacker)) {
          const r = this._row(e.attacker);
          r.bombs++;
          if (BOMB_TYPE_IDS.includes(e.bomb)) r.types[e.bomb]++;
        }
      } else if (e.type === 'eliminated') {
        if (isPlayer(e.owner) && !this.elim.has(e.owner)) this.elim.set(e.owner, num(nowMs));
        // Elemeyi yalnızca başka bir OYUNCU kazanır (kabile / kendi kendine elenme sayılmaz)
        if (isPlayer(e.by) && isPlayer(e.owner) && e.by !== e.owner) this._row(e.by).kills++;
      }
    }
  }

  get(owner) {
    const r = this.rows.get(owner);
    if (!r) return blankRow();
    return { tiles: r.tiles, bombs: r.bombs, kills: r.kills, types: { ...r.types } };
  }

  /** Oyuncunun elenme anı (oyun zamanı ms); elenmediyse ya da olay görülmediyse null. */
  eliminatedAt(owner) {
    return this.elim.has(owner) ? this.elim.get(owner) : null;
  }

  /** Oda yedeği (roomSnapshot) için. */
  exportState() {
    const rows = [];
    for (const [o, r] of this.rows) rows.push([o, r.tiles, r.bombs, r.kills, ...BOMB_TYPE_IDS.map((id) => r.types[id])]);
    return { v: 1, rows, elim: [...this.elim.entries()] };
  }

  importState(s) {
    this.rows.clear();
    this.elim.clear();
    if (!s || !Array.isArray(s.rows)) return;
    for (const row of s.rows) {
      if (!Array.isArray(row) || !Number.isInteger(row[0]) || row[0] <= 0 || row[0] > 255) continue;
      const r = blankRow();
      r.tiles = num(row[1]);
      r.bombs = num(row[2]);
      r.kills = num(row[3]);
      BOMB_TYPE_IDS.forEach((id, i) => { r.types[id] = num(row[4 + i]); });
      this.rows.set(row[0], r);
    }
    if (Array.isArray(s.elim)) {
      for (const pair of s.elim) {
        if (Array.isArray(pair) && Number.isInteger(pair[0]) && pair[0] > 0 && pair[0] <= 255) this.elim.set(pair[0], num(pair[1]));
      }
    }
  }
}

/**
 * Maç sonu raporu.
 * Sıralama: kazanan 1.; sonra hayatta kalanlar toprağa göre; sonra elenenler (geç elenen önde);
 * eşitlikte düşük sahip numarası.
 * @param {{
 *   players: Array<{ownerId:number, name:string, isAI:boolean, alive:boolean, tilesNow:number}>,
 *   winnerId: number|null,
 *   ledger: ReportLedger,
 *   pointsOf: (p:object, won:boolean) => number,
 *   mode?: string, durationMs?: number
 * }} input
 */
export function buildMatchReport(input) {
  const { players, winnerId, ledger, pointsOf } = input;
  const rows = players.map((p) => {
    const led = ledger.get(p.ownerId);
    const won = winnerId !== null && winnerId === p.ownerId;
    const elimAt = ledger.eliminatedAt(p.ownerId);
    return {
      o: p.ownerId,
      name: String(p.name || ''),
      ai: !!p.isAI,
      alive: !!p.alive,
      won,
      tiles: led.tiles,
      bombs: led.bombs,
      kills: led.kills,
      points: num(pointsOf(p, won)),
      _tilesNow: num(p.tilesNow),
      _elimAt: elimAt === null ? -1 : elimAt,
      _types: led.types,
    };
  });
  rows.sort((a, b) => {
    if (a.won !== b.won) return a.won ? -1 : 1;
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.alive) {
      if (a._tilesNow !== b._tilesNow) return b._tilesNow - a._tilesNow;
    } else if (a._elimAt !== b._elimAt) {
      return b._elimAt - a._elimAt;
    }
    return a.o - b.o;
  });
  rows.forEach((r, i) => { r.rank = i + 1; });

  const mvp = {};
  for (const cat of MVP_CATEGORIES) {
    let best = null;
    for (const r of rows) {
      if (r[cat.id] > 0 && (!best || r[cat.id] > best[cat.id])) best = r; // eşitlikte daha iyi sıradaki (önce gelen) kalır
    }
    mvp[cat.id] = best ? { o: best.o, name: best.name, ai: best.ai, value: best[cat.id] } : null;
  }

  return {
    mode: input.mode || 'casual',
    durationMs: num(input.durationMs),
    winnerId: winnerId === undefined ? null : winnerId,
    total: rows.length,
    rows,
    mvp,
  };
}

const publicRow = (r) => ({
  o: r.o, name: r.name, ai: r.ai, rank: r.rank, alive: r.alive, won: r.won,
  tiles: r.tiles, bombs: r.bombs, kills: r.kills, points: r.points,
});

/** Bir oyuncuya gidecek özet: ilk N satır + kendi satırı + MVP'ler. Gizli alanlar (_*) gitmez. */
export function reportFor(report, ownerId) {
  const mine = report.rows.find((r) => r.o === ownerId) || null;
  return {
    v: 1,
    mode: report.mode,
    durationMs: report.durationMs,
    winnerId: report.winnerId,
    total: report.total,
    rows: report.rows.slice(0, REPORT_RULES.topRows).map(publicRow),
    me: mine ? publicRow(mine) : null,
    mvp: report.mvp,
  };
}

/** Raporun belirli bir oyuncu satırı (kariyer işleme için; bomba türleri dahil). */
export function rowOf(report, ownerId) {
  return report.rows.find((r) => r.o === ownerId) || null;
}

/** Bu oyuncu hangi MVP kategorilerinde 1. oldu? (kariyer "MVP sayısı" için) */
export function mvpCategoriesOf(report, ownerId) {
  return MVP_CATEGORIES.filter((c) => report.mvp[c.id] && report.mvp[c.id].o === ownerId).map((c) => c.id);
}
