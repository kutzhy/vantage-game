// =====================================================================
// VANTAGE: World PvP - server/clanProgress.js
// KLAN İLERLEMESİ (Revizyon 95, "Klan B"): Klan Puanı, klan seviyesi, haftalık görev + sandık, haftalık sıralama / lig.
// Saf Node: klan kaydı (clans.json) ve hesap üzerinde çalışır; saat enjekte edilir (`now`). Veri / sabitler:
// js/data/clanProgress.js. ClanStore (server/social.js) bu işlevleri sarar ve kalıcılığı yönetir.
//
// KLAN KAYDI (hepsi isteğe bağlı, ensureProgress tamamlar):
//   c.kp            toplam klan puanı (asla azalmaz; üye çıkınca da kalır)
//   c.last{acc:ms}  üyenin klana son puan getirdiği an ("aktif üye" için)
//   c.wk            bu haftanın kaydı { w, kp, matches, together, active, contrib{acc:kp}, played{acc:n}, done[ids], claimed{acc:[tier]}, tm[odaKimliği] }
//   c.prev          geçen haftanın kaydı (sandık için 1 haftalık tolerans + "geçen hafta" sıralaması)
// HESAP: acc.clanWk { w, kp } (kişi başı haftalık tavan, klan değiştirse de), acc.clanClaimed { "<hafta>": [tier] } (aynı sandık iki kez alınamaz)
// =====================================================================
import { weekIndex, weekEndsAtMs } from '../js/data/offers.js';
import { dayKey } from '../js/config.js';
import { COSMETIC_CATALOG } from '../js/data/cosmetics.js';
import {
  CLAN_PROGRESS, CLAN_MISSIONS, CLAN_LEAGUES, clanLevelFor, matchKp, missionTargets, missionText, chestTable, clanLeagueFor,
} from '../js/data/clanProgress.js';

const DAY_MS = 24 * 3600 * 1000;
const n0 = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** Hafta numarası (Pazartesi 00:00 Türkiye saatinde başlar): haftalık teklif sayacıyla aynı. */
export const weekOf = (now = Date.now()) => weekIndex(dayKey(now));

function cleanMap(m, allowFloat = false) {
  const out = {};
  for (const [k, v] of Object.entries(obj(m))) if (typeof k === 'string' && Number.isFinite(v) && v > 0) out[k] = allowFloat ? v : Math.floor(v);
  return out;
}

function cleanWeek(x) {
  if (!x || typeof x !== 'object' || !Number.isFinite(x.w)) return null;
  const ids = new Set(CLAN_MISSIONS.map((m) => m.id));
  const claimed = {};
  for (const [k, v] of Object.entries(obj(x.claimed))) {
    const t = (Array.isArray(v) ? v : []).filter((q) => q === 1 || q === 2 || q === 3);
    if (t.length) claimed[k] = [...new Set(t)];
  }
  return {
    w: Math.floor(x.w), kp: n0(x.kp), matches: n0(x.matches), together: n0(x.together), active: Math.max(1, n0(x.active)),
    contrib: cleanMap(x.contrib), played: cleanMap(x.played),
    done: [...new Set((Array.isArray(x.done) ? x.done : []).filter((id) => ids.has(id)))],
    claimed, tm: (Array.isArray(x.tm) ? x.tm : []).filter((s) => typeof s === 'string').slice(-CLAN_PROGRESS.togetherKeep),
  };
}

/** Eski / bozuk kayıtları tamamlar. */
export function ensureProgress(c) {
  c.kp = n0(c.kp);
  c.last = cleanMap(c.last);
  c.wk = cleanWeek(c.wk);
  c.prev = cleanWeek(c.prev);
  return c;
}

function countActive(c, now) {
  let n = 0;
  for (const id of Object.keys(c.members || {})) if ((c.last[id] || 0) >= now - CLAN_PROGRESS.activeDays * DAY_MS) n++;
  return Math.max(1, n);
}

/** Hafta değiştiyse kaydı yeniler (geçen hafta `prev`e taşınır). @returns {boolean} değişti mi */
export function rollWeek(c, week, now = Date.now()) {
  ensureProgress(c);
  if (c.wk && c.wk.w >= week) return false; // aynı hafta (ya da saat geri alınmış: kayıt korunur)
  c.prev = c.wk && c.wk.w === week - 1 ? c.wk : null;
  c.wk = { w: week, kp: 0, matches: 0, together: 0, active: countActive(c, now), contrib: {}, played: {}, done: [], claimed: {}, tm: [] };
  return true;
}

const contributors = (wk) => Object.keys(wk.contrib).filter((k) => wk.contrib[k] > 0).length;

/** Bu haftanın hedefleri: aktif üye sayısı = en çok (hafta başı aktif üye, bu hafta katkı verenler). */
export function weekTargets(wk) {
  return missionTargets(Math.max(wk.active, contributors(wk)));
}

function missionValues(wk) {
  return { matches: wk.matches, members: contributors(wk), together: wk.together };
}

/** Ulaşılan görevleri işaretler (bir kez işaretlenen geri alınmaz). @returns {string[]} yeni tamamlananlar */
export function checkMissions(wk) {
  const t = weekTargets(wk); const v = missionValues(wk);
  const fresh = [];
  for (const m of CLAN_MISSIONS) {
    if (!wk.done.includes(m.id) && v[m.id] >= t[m.id]) { wk.done.push(m.id); fresh.push(m.id); }
  }
  return fresh;
}

function accWeek(acc, week) {
  if (!acc.clanWk || typeof acc.clanWk !== 'object' || acc.clanWk.w !== week) acc.clanWk = { w: week, kp: 0 };
  acc.clanWk.kp = n0(acc.clanWk.kp);
  return acc.clanWk;
}

/**
 * Sayılan bir maçın KP'sini klana işler.
 * @param {object} c klan kaydı
 * @param {object} acc hesap
 * @param {{percent:number, placement:number|null, together:boolean, roomId?:string}} s
 * @returns {{kp:number, capped:boolean, breakdown:object, level:number, levelUp:boolean, missionsDone:string[]}}
 */
export function awardMatch(c, acc, s, now = Date.now()) {
  const week = weekOf(now);
  rollWeek(c, week, now);
  const m = matchKp(s);
  const mine = accWeek(acc, week);
  const room = Math.max(0, CLAN_PROGRESS.weeklyCapPerPlayer - mine.kp);
  const kp = Math.min(m.total, room);
  const before = clanLevelFor(c.kp).level;
  if (kp <= 0) return { kp: 0, capped: true, breakdown: m, level: before, levelUp: false, missionsDone: [] };
  const wk = c.wk;
  c.kp += kp; wk.kp += kp; wk.matches += 1;
  wk.contrib[acc.id] = (wk.contrib[acc.id] || 0) + kp;
  wk.played[acc.id] = (wk.played[acc.id] || 0) + 1;
  c.last[acc.id] = now;
  mine.kp += kp;
  if (s.together && typeof s.roomId === 'string' && !wk.tm.includes(s.roomId)) {
    wk.together += 1;
    wk.tm.push(s.roomId);
    if (wk.tm.length > CLAN_PROGRESS.togetherKeep) wk.tm.shift();
  }
  const missionsDone = checkMissions(wk);
  const after = clanLevelFor(c.kp).level;
  return { kp, capped: kp < m.total, breakdown: m, level: after, levelUp: after > before, missionsDone };
}

/** Üye klandan ayrılırken: "aktif" kaydı silinir (katkısı haftalık toplamda kalır). */
export function forgetMember(c, accId) {
  ensureProgress(c);
  delete c.last[accId];
}

/** Hesap silinirken tüm izler (klan toplamları korunur, kişiye ait kayıtlar silinir). */
export function purgeMember(c, accId) {
  ensureProgress(c);
  delete c.last[accId];
  for (const wk of [c.wk, c.prev]) {
    if (!wk) continue;
    delete wk.contrib[accId]; delete wk.played[accId]; delete wk.claimed[accId];
  }
}

// ---------------------------------------------------------------------
// GÖRÜNÜM
// ---------------------------------------------------------------------
function chestState(c, acc, wk, level) {
  const mine = (wk.claimed[acc.id] || []);
  const other = obj(acc.clanClaimed)[String(wk.w)] || [];
  return chestTable(level).map((ch) => ({
    ...ch, unlocked: wk.done.length >= ch.tier, claimed: mine.includes(ch.tier) || other.includes(ch.tier),
  }));
}

/** Klan Haftası ekranı (üye için). Klan kaydını hafta yenilemesiyle günceller. */
export function weekView(c, acc, now = Date.now()) {
  const week = weekOf(now);
  rollWeek(c, week, now);
  const wk = c.wk;
  const lv = clanLevelFor(c.kp);
  const targets = weekTargets(wk);
  const vals = missionValues(wk);
  const mine = wk.contrib[acc.id] || 0;
  const eligible = (wk.played[acc.id] || 0) >= CLAN_PROGRESS.minClaimMatches;
  const chests = chestState(c, acc, wk, lv.level);
  const prev = c.prev && c.prev.w === week - 1 ? c.prev : null;
  const prevChests = prev ? chestState(c, acc, prev, lv.level) : [];
  const prevEligible = prev ? (prev.played[acc.id] || 0) >= CLAN_PROGRESS.minClaimMatches : false;
  const league = clanLeagueFor(wk.kp);
  const capLeft = Math.max(0, CLAN_PROGRESS.weeklyCapPerPlayer - accWeek(acc, week).kp);
  return {
    ok: true,
    level: lv, kp: c.kp,
    week: {
      w: week, endsAt: weekEndsAtMs(week), kp: wk.kp, matches: wk.matches, together: wk.together, contributors: contributors(wk), active: wk.active,
      myKp: mine, myMatches: wk.played[acc.id] || 0, capLeft, cap: CLAN_PROGRESS.weeklyCapPerPlayer, minClaimMatches: CLAN_PROGRESS.minClaimMatches,
    },
    league,
    missions: CLAN_MISSIONS.map((m) => ({ id: m.id, title: m.title, text: missionText(m.id, targets[m.id]), value: Math.min(vals[m.id], targets[m.id]), target: targets[m.id], done: wk.done.includes(m.id) })),
    chests, eligible,
    claimable: eligible ? chests.filter((x) => x.unlocked && !x.claimed).length : 0,
    prevClaimable: prevEligible ? prevChests.filter((x) => x.unlocked && !x.claimed).length : 0,
  };
}

// ---------------------------------------------------------------------
// SANDIK ALMA
// ---------------------------------------------------------------------
/** Sahip olunmayan ilk TEMEL (basic) kozmetik: katalog sırasıyla, rastgelelik YOK. */
export function pickChestCosmetic(store, acc) {
  for (const it of COSMETIC_CATALOG) {
    if (it.rarity !== 'basic' || it.earn || it.req) continue;
    if (!(it.price > 0)) continue;
    if (store.ownsCosmetic(acc, it.id)) continue;
    return it;
  }
  return null;
}

/**
 * Bu hafta + geçen haftanın açık, alınmamış sandıklarını verir (tek işlem).
 * @returns {{ok:true, jeton:number, cosmetics:{id:string,name:string,type:string}[], tiers:{w:number,tier:number}[], level:number}|{ok:false, reason:string}}
 */
export function claimChests(store, c, acc, now = Date.now()) {
  const week = weekOf(now);
  rollWeek(c, week, now);
  const lv = clanLevelFor(c.kp).level;
  if (!acc.clanClaimed || typeof acc.clanClaimed !== 'object' || Array.isArray(acc.clanClaimed)) acc.clanClaimed = {};
  const picks = [];
  let anyUnlocked = false; let allClaimed = true; let lacking = false;
  for (const wk of [c.prev && c.prev.w === week - 1 ? c.prev : null, c.wk]) {
    if (!wk) continue;
    const eligible = (wk.played[acc.id] || 0) >= CLAN_PROGRESS.minClaimMatches;
    const had = new Set([...(wk.claimed[acc.id] || []), ...(acc.clanClaimed[String(wk.w)] || [])]);
    for (const ch of chestTable(lv)) {
      if (wk.done.length < ch.tier) continue;
      anyUnlocked = true;
      if (had.has(ch.tier)) continue;
      allClaimed = false;
      if (!eligible) { lacking = true; continue; }
      picks.push({ wk, ch });
    }
  }
  if (!picks.length) {
    if (!anyUnlocked) return { ok: false, reason: 'nothing_to_claim' };
    if (lacking) return { ok: false, reason: 'need_contribution' };
    return { ok: false, reason: allClaimed ? 'already_claimed' : 'nothing_to_claim' };
  }
  let jeton = 0; const cosmetics = []; const tiers = [];
  for (const { wk, ch } of picks) {
    jeton += ch.jeton;
    if (ch.cosmetic) {
      const it = pickChestCosmetic(store, acc);
      if (it) {
        if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
        acc.ownedCosmetics.push(it.id);
        cosmetics.push({ id: it.id, name: it.name, type: it.type });
      } else jeton += CLAN_PROGRESS.chestCosmeticFallback;
    }
    (wk.claimed[acc.id] ||= []).push(ch.tier);
    (acc.clanClaimed[String(wk.w)] ||= []).push(ch.tier);
    tiers.push({ w: wk.w, tier: ch.tier });
  }
  for (const k of Object.keys(acc.clanClaimed)) if (Number(k) < week - 2) delete acc.clanClaimed[k]; // yalnız son haftalar tutulur
  if (jeton > 0) store.addTokens(acc, jeton);
  store._markDirty();
  return { ok: true, jeton, cosmetics, tiers, level: lv };
}

// ---------------------------------------------------------------------
// SIRALAMA
// ---------------------------------------------------------------------
/** Klanın o haftaki puanı (kayıt yenilenmeden okur). */
export function weekKpOf(c, week) {
  for (const x of [c.wk, c.prev]) if (x && x.w === week) return n0(x.kp);
  return 0;
}

/**
 * Haftalık sıralama: puanı olan klanlar (puan, üye sayısı, ad). scope: 'week' (bu hafta) | 'prev' (geçen hafta).
 * league: -1 = hepsi, 0..3 = yalnız o lig. Sıra, süzülmüş liste içindedir.
 */
export function rankingView(clans, mineClanId, { scope = 'week', league = -1 } = {}, now = Date.now(), publicOf = null) {
  const week = scope === 'prev' ? weekOf(now) - 1 : weekOf(now);
  const lg = Number.isInteger(league) && league >= 0 && league < CLAN_LEAGUES.length ? league : -1;
  const rows = [];
  for (const c of clans) {
    const kp = weekKpOf(c, week);
    if (kp <= 0) continue;
    const l = clanLeagueFor(kp);
    if (lg >= 0 && l.index !== lg) continue;
    rows.push({ c, kp, league: l });
  }
  const members = (c) => Object.keys(c.members || {}).length;
  rows.sort((a, b) => b.kp - a.kp || members(b.c) - members(a.c) || String(a.c.name).localeCompare(String(b.c.name)));
  const shape = (r, i) => ({
    rank: i + 1, id: r.c.id, name: r.c.name, tag: r.c.tag, emblem: r.c.emblem, members: members(r.c), kp: r.kp,
    league: r.league.index, leagueName: r.league.name, level: clanLevelFor(r.c.kp).level, levelName: clanLevelFor(r.c.kp).name,
    mine: r.c.id === mineClanId, ...(publicOf ? publicOf(r.c) : {}),
  });
  const top = rows.slice(0, CLAN_PROGRESS.rankRows).map(shape);
  const mi = rows.findIndex((r) => r.c.id === mineClanId);
  return {
    ok: true, scope: scope === 'prev' ? 'prev' : 'week', week, league: lg, total: rows.length, rows: top,
    mine: mi >= 0 ? shape(rows[mi], mi) : null, endsAt: weekEndsAtMs(week),
  };
}

