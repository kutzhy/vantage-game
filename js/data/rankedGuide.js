// =====================================================================
// VANTAGE: World PvP - js/data/rankedGuide.js
// RANKED REHBERİ (Revizyon 35): Ranked ekranının (RankedScene) verisi. Saf veri / hesap, Phaser yok;
// hem istemci hem testler kullanır. Kaynaklar: config.js (RANKED, lig tablosu), cosmetics.js, quests.js.
//
//   leagueGuide(i)            : tek lig için başlangıç / bitiş LP, kademe boyu, LP tablosu, ödüller
//   leagueState(i, lp, peak)  : 'done' (geçildi) | 'current' | 'locked' (henüz ulaşılmadı)
//   rankedSummary(w)          : oyuncunun Ranked özeti (lig, LP, en yüksek, maç / zafer / oran, sonraki hedef)
//   lpTableRows(i)            : "bu ligde maç başına LP" satırları (sıra aralığı + LP)
// =====================================================================
import {
  RANKED, RANKED_MAX_LEAGUE, RANKED_LEAGUE_START, RANKED_TIER_START,
  getRankedInfo, rankedLeagueRates, LOBBY, RANKED_TIER_START as TIER_START,
} from '../config.js';
import { COSMETIC_CATALOG, COSMETIC_TYPES } from './cosmetics.js';
import { ACHIEVEMENTS } from './quests.js';

const TOTAL = LOBBY.maxPlayers;

/** Bir lige bağlı kozmetik / başarım ödülleri. */
function rewardsOf(i) {
  const out = [];
  for (const c of COSMETIC_CATALOG) {
    const viaReq = c.req && c.req.league === i;
    const viaEarn = c.earn && c.earn.kind === 'league' && c.earn.n === i;
    if (!viaReq && !viaEarn) continue;
    const t = COSMETIC_TYPES[c.type];
    out.push({ kind: 'cosmetic', id: c.id, name: c.name, typeLabel: t ? t.short : '', how: viaEarn ? 'Ligi geçince kazanılır' : 'Bu lige ulaşınca satın alınabilir' });
  }
  for (const a of ACHIEVEMENTS) {
    if (a.stat !== 'league' || a.target !== i) continue;
    out.push({ kind: 'achievement', id: a.id, name: a.name, tokens: a.tokens, cosmeticId: a.cosmetic || null, how: 'Başarım ödülü' });
  }
  return out;
}

/**
 * LP tablosu satırları: oyuncunun SIRASINA göre bu ligde kazanacağı / kaybedeceği LP.
 * (Sunucu rankedLpDelta ile aynı sayıları kullanır; test iki yolu karşılaştırır.)
 * @returns {{label:string, lp:number, from:number, to:number}[]}
 */
export function lpTableRows(leagueIndex) {
  const r = rankedLeagueRates(leagueIndex);
  const bottomFrom = TOTAL - RANKED.bottomCount + 1; // 41
  const midLowFrom = TOTAL - RANKED.bottomCount - RANKED.midLossCount + 1; // 31
  const rows = [
    { label: '1. sıra', lp: r.win, from: 1, to: 1 },
    { label: `2. - ${RANKED.topCount}. sıra`, lp: r.top, from: 2, to: RANKED.topCount },
  ];
  if (r.midLow !== 0) {
    rows.push({ label: `${RANKED.topCount + 1}. - ${midLowFrom - 1}. sıra`, lp: 0, from: RANKED.topCount + 1, to: midLowFrom - 1 });
    rows.push({ label: `${midLowFrom}. - ${bottomFrom - 1}. sıra`, lp: r.midLow, from: midLowFrom, to: bottomFrom - 1 });
  } else {
    rows.push({ label: `${RANKED.topCount + 1}. - ${bottomFrom - 1}. sıra`, lp: 0, from: RANKED.topCount + 1, to: bottomFrom - 1 });
  }
  rows.push({ label: `${bottomFrom}. - ${TOTAL}. sıra`, lp: r.bottom, from: bottomFrom, to: TOTAL });
  rows.push({ label: 'Maçtan ayrılma', lp: r.leave, from: 0, to: 0 });
  return rows;
}

/** Tek ligin rehber kaydı. */
export function leagueGuide(i) {
  const idx = Math.max(0, Math.min(RANKED_MAX_LEAGUE, Math.floor(i)));
  const lg = RANKED.leagues[idx];
  const startLp = RANKED_LEAGUE_START[idx];
  const isMax = idx === RANKED_MAX_LEAGUE;
  const endLp = isMax ? null : RANKED_LEAGUE_START[idx + 1]; // sonraki ligin başlangıcı
  return {
    index: idx,
    id: lg.id,
    name: lg.name,
    icon: lg.icon,
    color: lg.color,
    tierLp: lg.tierLp,
    startLp,
    endLp,
    isMax,
    needLp: startLp,                       // bu lige girmek için gereken toplam LP
    span: isMax ? null : endLp - startLp,  // ligi bitirmek için gereken LP
    rates: rankedLeagueRates(idx),
    table: lpTableRows(idx),
    rewards: rewardsOf(idx),
  };
}

/** Dokuz ligin tamamı. */
export function allLeagueGuides() {
  return RANKED.leagues.map((_, i) => leagueGuide(i));
}

/**
 * Lig durumu. 'current' = şu anki lig; 'done' = daha düşük ligler; 'locked' = daha yüksek ligler.
 * `peakLp` en yüksek LP'dir: en yüksek ligine ulaşmış ama düşmüş oyuncu için ligin "hiç ulaşılmadı" mı
 * "bir zamanlar ulaşıldı" mı olduğunu ayırır ('reached').
 */
export function leagueState(i, lp, peakLp = 0) {
  const cur = getRankedInfo(lp).leagueIndex;
  const peak = getRankedInfo(Math.max(lp || 0, peakLp || 0)).leagueIndex;
  if (i === cur) return 'current';
  if (i < cur) return 'done';
  return i <= peak ? 'reached' : 'locked';
}

/**
 * Oyuncunun Ranked özeti.
 * @param {{lp?:number, peakLp?:number, rankedMatches?:number, rankedWins?:number}} p profil
 */
export function rankedSummary(p) {
  const lp = Math.max(0, Math.floor((p && p.lp) || 0));
  const peakLp = Math.max(lp, Math.floor((p && p.peakLp) || 0));
  const matches = Math.max(0, Math.floor((p && p.rankedMatches) || 0));
  const wins = Math.max(0, Math.floor((p && p.rankedWins) || 0));
  const info = getRankedInfo(lp);
  const peak = getRankedInfo(peakLp);
  const nextLeague = info.leagueIndex < RANKED_MAX_LEAGUE ? RANKED.leagues[info.leagueIndex + 1] : null;
  return {
    lp,
    peakLp,
    info,
    peak,
    matches,
    wins,
    winRate: matches > 0 ? Math.round((wins / matches) * 100) : 0,
    toNextTier: info.nextAt === null ? null : info.nextAt - lp,
    toNextLeague: nextLeague ? RANKED_LEAGUE_START[info.leagueIndex + 1] - lp : null,
    nextLeagueName: nextLeague ? nextLeague.name : null,
    tierCount: RANKED_TIER_START.length - 1,
  };
}

/**
 * Düşme uyarısı (Revizyon 67): mevcut kademenin ALT sınırına, tek bir kötü maçta (en ağır LP kaybı) inebilecek kadar yakınsa risk var.
 * Net ve öngörülebilir: risk = (mevcut LP - kademe başı LP) < en ağır tek maç kaybı. Er III'te düşecek yer yoktur.
 * @returns {{risk:boolean, maxLoss:number, toFloor:number, leagueDrop:boolean, toLabel:string}}
 */
export function demotionRisk(p) {
  const s = rankedSummary(p);
  const info = s.info;
  const maxLoss = Math.abs(rankedLeagueRates(info.leagueIndex).bottom);
  if (info.index === 0 || maxLoss <= 0) return { risk: false, maxLoss, toFloor: s.lp - TIER_START[info.index], leagueDrop: false, toLabel: '' };
  const floor = TIER_START[info.index];
  const toFloor = s.lp - floor;
  const below = getRankedInfo(floor - 1);
  return { risk: toFloor < maxLoss, maxLoss, toFloor, leagueDrop: below.leagueIndex < info.leagueIndex, toLabel: below.label };
}
