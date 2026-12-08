// =====================================================================
// VANTAGE: World PvP - server/season.js
// SEZON MOTORU (Revizyon 25, 4. Aşama; Revizyon 32: ücretli hat; Revizyon 35: ÇEYREK SEZON + ELİT / KOMUTA + KADEME ATLATMA).
// Saf Node; Phaser / DOM yok.
//
//   Veri ve kurallar js/data/season.js + season1.js'tedir (takvim, Sezon XP, ödül hatları). Bu dosya hesabı işler:
//
//   ensureSeason       : kayıtlı (güvenilmez) hesap alanlarını doğrular / tamamlar (eski `premium` bayrağı -> pass 'elit').
//   syncSeason         : SEZON DEĞİŞTİYSE (3 ayda bir, Türkiye saati) önceki sezonun hak edilmiş ama toplanmamış kademelerini
//                        (ücretsiz hat + Elit / Komuta biletleri varsa ilgili hatlar) OTOMATİK toplar, sayaçları ve bileti sıfırlar.
//   addSeasonXp        : Sezon XP'si ekler (maç kaynaklı olanlar günlük sınırlıdır). SEZON BAŞLAMADAN (ön sezon)
//                        XP verilmez. Bilet sahibine ham XP'nin üstüne +%bonus eklenir (Elit %20, Komuta %35).
//   awardMatchSeasonXp / awardQuestSeasonXp : kaynağa göre Sezon XP'si.
//   buySeasonPremium   : Elit / Komuta bileti (Jeton; sezonda BİR KEZ; İADE YOK; sunucu fiyatı belirler; Elit -> Komuta farkı öder).
//   buyTierSkip        : KADEME ATLATMA (Jeton -> Sezon XP; sunucu fiyatı belirler; günlük sınıra ve bonusa girmez).
//   claimSeasonTier / claimSeasonAll : ödül toplama (SUNUCU doğrular, çift toplama olmaz).
//   seasonView         : istemciye giden özet (cüzdanın "season" alanı).
//
// Hesap alanları:
//   acc.season = { n, xp, today:{date, xp}, pass:'none'|'elit'|'command', premium:bool (pass !== 'none'; eski alan), prev }
//   acc.seasonClaims = ["1:5", "1:12", "1:5:p", "1:20:c", ...]   // KALICI toplama kaydı; ":p" = Elit hattı, ":c" = Komuta hattı
//   Sezona özel kozmetikler (amblem / çerçeve / unvan ...) seasonClaims'ten TÜRETİLİR (cosmetics.js 'season'); bayraklar
//   ownedFlags'a, HEDİYE ürünler (grant) ownedCosmetics'e yazılır. Jeton AccountStore.addTokens ile eklenir (tek defter yolu).
//   BİLET sezon değişince yeni sezona taşınmaz (her sezonun bileti ayrıdır).
//   Ücretli hatlar Jeton VERMEZ (bilet bedeli geri dönmez); bu kural veri testiyle (t61) güvence altındadır.
//
// SUNUCU AÇILIŞ AYARI (isteğe bağlı): VANTAGE_SEASON_EPOCH_YEAR=2026 -> Sezon 1 = 2026 Ocak-Mart (hazırlık / deneme ortamı);
//   VANTAGE_SEASON_EPOCH_QUARTER=1..4 (yalnızca yıl ile birlikte) -> Sezon 1 o çeyrekte başlar (örn. 2026 + 4 = Ekim-Aralık 2026).
// =====================================================================
import {
  SEASON_RULES, SEASON_PREMIUM, seasonNumberForDay, seasonEndsAtMs, seasonDaysLeft, seasonStartsAtMs,
  seasonStartedOnDay, seasonDaysToStart, seasonLengthDays, getSeasonDef, rewardAt, tierForXp, claimableTiers, matchSeasonXp,
  questSeasonXp, premiumBonusXp, premiumAvailable, commandAvailable, configureSeasonEpoch, normalizePass, passRank,
  passUpgradePrice, passXpBonusPct, claimableRewardTiers, seasonQuarter,
} from '../js/data/season.js';
import { getFlag } from '../js/data/flags.js';
import { getCosmetic } from '../js/data/cosmetics.js'; // ayrıca sezon havuzunu kaydeder (üretilen hatlar için)

const KEY_RE = /^(\d{1,4}):(\d{1,2})(:p|:c)?$/;
const num = (v) => (Number.isFinite(v) && v > 0 ? Math.min(SEASON_RULES.maxXp, Math.floor(v)) : 0);

const SUFFIX = Object.freeze({ free: '', premium: ':p', command: ':c' });
const claimKeyOf = (n, tier, track) => `${n}:${tier}${SUFFIX[track] || ''}`;
const trackOfKey = (m) => (m[3] === ':p' ? 'premium' : m[3] === ':c' ? 'command' : 'free');

/** Ortam değişkeninden Sezon 1 yılını ayarlar (yalnızca sunucu; istemci sunucunun gönderdiği tarihleri kullanır). */
export function applySeasonEnv(env = process.env) {
  const raw = env && env.VANTAGE_SEASON_EPOCH_YEAR;
  const rawQ = env && env.VANTAGE_SEASON_EPOCH_QUARTER;
  if (raw !== undefined && raw !== '') {
    configureSeasonEpoch(Number(raw), rawQ !== undefined && rawQ !== '' ? Number(rawQ) : 1);
  }
}
applySeasonEnv();

function blankSeason(n) {
  return { n, xp: 0, today: { date: '', xp: 0 }, pass: 'none', premium: false, prev: null };
}

/**
 * Sezon alanlarını doğrular / tamamlar (kalıcı dosya güvenilmez sayılır).
 * @returns {boolean} değişti mi
 */
export function ensureSeason(acc, day) {
  let changed = false;
  if (!acc.season || typeof acc.season !== 'object') {
    acc.season = blankSeason(seasonNumberForDay(day));
    changed = true;
  }
  const s = acc.season;
  if (!Number.isInteger(s.n) || s.n < 1) { s.n = seasonNumberForDay(day); changed = true; }
  const xp = num(s.xp);
  if (s.xp !== xp) { s.xp = xp; changed = true; }
  if (!s.today || typeof s.today !== 'object') { s.today = { date: '', xp: 0 }; changed = true; }
  if (typeof s.today.date !== 'string') { s.today.date = ''; changed = true; }
  const tx = num(s.today.xp);
  if (s.today.xp !== tx) { s.today.xp = tx; changed = true; }
  if (s.premium !== true && s.premium !== false) { s.premium = false; changed = true; }
  // Bilet seviyesi: eski kayıtlarda yalnızca `premium` vardı (-> 'elit'). `premium` her zaman pass !== 'none' ile eşlenir.
  const pass = s.pass === undefined ? (s.premium === true ? 'elit' : 'none') : normalizePass(s.pass);
  if (s.pass !== pass) { s.pass = pass; changed = true; }
  if (s.premium !== (pass !== 'none')) { s.premium = pass !== 'none'; changed = true; }
  if (s.prev !== null && (typeof s.prev !== 'object' || !Number.isFinite(s.prev.n))) { s.prev = null; changed = true; }

  if (!Array.isArray(acc.seasonClaims)) { acc.seasonClaims = []; changed = true; }
  const clean = [];
  const seen = new Set();
  for (const k of acc.seasonClaims) {
    const m = typeof k === 'string' ? KEY_RE.exec(k) : null;
    if (!m) continue;
    const tier = Number(m[2]);
    if (tier < 1 || tier > SEASON_RULES.tierCount || seen.has(k)) continue;
    seen.add(k);
    clean.push(k);
  }
  if (clean.length !== acc.seasonClaims.length) { acc.seasonClaims = clean; changed = true; }
  return changed;
}

function claimedBy(acc, n, track) {
  const out = [];
  for (const k of acc.seasonClaims || []) {
    const m = KEY_RE.exec(k);
    if (m && trackOfKey(m) === track && Number(m[1]) === n) out.push(Number(m[2]));
  }
  return out.sort((a, b) => a - b);
}

/** Bir sezonda toplanmış ÜCRETSİZ hat kademeleri (artan). */
export function claimedTiers(acc, n) { return claimedBy(acc, n, 'free'); }

/** Bir sezonda toplanmış ELİT hattı kademeleri (artan). */
export function claimedPremiumTiers(acc, n) { return claimedBy(acc, n, 'premium'); }

/** Bir sezonda toplanmış KOMUTA hattı kademeleri (artan). */
export function claimedCommandTiers(acc, n) { return claimedBy(acc, n, 'command'); }

/** Ödülü hesaba işler (Jeton / bayrak / hediye ürün). Sezona özel kozmetikler seasonClaims'ten türetildiği için ayrıca yazılmaz. */
function applyReward(store, acc, reward) {
  if (reward.kind === 'token') {
    store.addTokens(acc, reward.amount);
    return { tokens: reward.amount };
  }
  if (reward.kind === 'flag') {
    const flag = getFlag(reward.id);
    if (flag && !acc.ownedFlags.includes(flag.id)) acc.ownedFlags.push(flag.id);
    return { flag: reward.id };
  }
  if (reward.kind === 'grant') {
    const item = getCosmetic(reward.id);
    if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
    let isNew = false;
    if (item && !acc.ownedCosmetics.includes(item.id)) { acc.ownedCosmetics.push(item.id); isNew = true; }
    return { cosmetic: reward.id, grant: true, isNew };
  }
  return { cosmetic: reward.id };
}

/** Bir kademeyi toplar (kontrolsüz iç yardımcı; çağıran uygunluğu doğrular). */
function collect(store, acc, n, tier, track = 'free') {
  const reward = rewardAt(n, tier, track);
  if (!reward) return null;
  acc.seasonClaims.push(claimKeyOf(n, tier, track));
  return { tier, track, reward, ...applyReward(store, acc, reward) };
}

/** Toplanmış bayrak / hediye ödüllerinin hesapta olduğundan emin olur (kendi kendini onarır). */
function healFlags(acc) {
  let changed = false;
  for (const k of acc.seasonClaims) {
    const m = KEY_RE.exec(k);
    if (!m) continue;
    const reward = rewardAt(Number(m[1]), Number(m[2]), trackOfKey(m));
    if (!reward) continue;
    if (reward.kind === 'flag' && getFlag(reward.id) && !acc.ownedFlags.includes(reward.id)) {
      acc.ownedFlags.push(reward.id);
      changed = true;
    } else if (reward.kind === 'grant' && getCosmetic(reward.id)) {
      if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
      if (!acc.ownedCosmetics.includes(reward.id)) { acc.ownedCosmetics.push(reward.id); changed = true; }
    }
  }
  return changed;
}

/** Hattın hak edilmiş ama toplanmamış kademeleri (Komuta hattında yalnızca ödülü olan kademeler). */
function claimableOn(acc, n, track, xp) {
  if (track === 'free') return claimableTiers(xp, claimedTiers(acc, n));
  return claimableRewardTiers(n, track, xp, track === 'premium' ? claimedPremiumTiers(acc, n) : claimedCommandTiers(acc, n));
}

/**
 * Sezon değiştiyse (3 ayda bir) önceki sezonu kapatır: hak edilen ama toplanmamış kademeler (ücretsiz hat + bileti olan
 * ücretli hatlar) otomatik toplanır, Sezon XP'si, günlük sayaç ve BİLET sıfırlanır. Geriye dönük saat (hesap daha yeni
 * sezondaysa) bozmaz.
 * @returns {boolean} değişti mi
 */
export function syncSeason(store, acc, day) {
  let changed = ensureSeason(acc, day);
  if (healFlags(acc)) changed = true;
  const cur = seasonNumberForDay(day);
  const s = acc.season;
  if (s.n < cur) {
    const old = s.n;
    const rank = passRank(s.pass);
    let tokens = 0;
    let tiers = 0;
    let premiumTiers = 0;
    let commandTiers = 0;
    for (const tier of claimableOn(acc, old, 'free', s.xp)) {
      const got = collect(store, acc, old, tier);
      if (!got) continue;
      tiers++;
      tokens += got.tokens || 0;
    }
    if (rank >= 1) {
      for (const tier of claimableOn(acc, old, 'premium', s.xp)) {
        const got = collect(store, acc, old, tier, 'premium');
        if (!got) continue;
        premiumTiers++;
        tokens += got.tokens || 0; // ücretli hat Jeton vermez; yine de yedek hat / gelecek veri için doğru toplanır
      }
    }
    if (rank >= 2) {
      for (const tier of claimableOn(acc, old, 'command', s.xp)) {
        const got = collect(store, acc, old, tier, 'command');
        if (!got) continue;
        commandTiers++;
        tokens += got.tokens || 0;
      }
    }
    acc.season = { ...blankSeason(cur), prev: { n: old, tiers, premiumTiers, commandTiers, tokens } };
    changed = true;
  }
  if (changed) store._markDirty();
  return changed;
}

// ---------------------------------------------------------------------
// SEZON XP
// ---------------------------------------------------------------------
/**
 * Sezon XP'si ekler.
 * @param {{daily?:boolean}} [opts]  daily: maç kaynaklı (günlük sınıra tabi)
 * @returns {{gained:number, base:number, bonus:number, requested:number, capped:boolean, notStarted?:boolean,
 *            xp:number, tier:number, tierUps:number}}
 *   gained = base + bonus (Sezon XP'sinin gerçekte artışı). capped: ham XP günlük sınıra takıldı.
 *   bonus: bilet sahibine eklenen +%xpBonusPct (Elit) / +%commandXpBonusPct (Komuta); günlük sınıra SAYILMAZ.
 */
export function addSeasonXp(store, acc, amount, day, opts = {}) {
  syncSeason(store, acc, day);
  const s = acc.season;
  const requested = num(amount);
  if (!seasonStartedOnDay(s.n, day)) {
    // Ön sezon: Sezon XP'si birikmez (sezon 1 Ocak'ta sıfırdan başlar)
    return { gained: 0, base: 0, bonus: 0, requested, capped: false, notStarted: true, xp: s.xp, tier: tierForXp(s.xp), tierUps: 0 };
  }
  let v = requested;
  if (opts.daily) {
    if (s.today.date !== day) s.today = { date: day, xp: 0 };
    v = Math.min(v, Math.max(0, SEASON_RULES.dailyMatchXpCap - s.today.xp));
    s.today.xp += v;
  }
  const bonus = SEASON_PREMIUM.enabled ? premiumBonusXp(v, s.pass) : 0;
  const before = tierForXp(s.xp);
  const next = Math.min(SEASON_RULES.maxXp, s.xp + v + bonus);
  const gained = next - s.xp;
  s.xp = next;
  store._markDirty();
  const tier = tierForXp(s.xp);
  return {
    gained, base: v, bonus: Math.min(bonus, gained), requested, capped: v < requested, xp: s.xp, tier, tierUps: tier - before,
  };
}

/** Sayılan bir maçtan Sezon XP'si (katılım + zafer + toprak payı; günlük sınırlı). */
export function awardMatchSeasonXp(store, acc, { won = false, percent = 0 } = {}, day) {
  return { source: 'match', ...addSeasonXp(store, acc, matchSeasonXp({ won, percent }), day, { daily: true }) };
}

/** Toplanan günlük görevden Sezon XP'si (günlük maç sınırına girmez). */
export function awardQuestSeasonXp(store, acc, questTierId, day) {
  return { source: 'quest', ...addSeasonXp(store, acc, questSeasonXp(questTierId), day) };
}

// ---------------------------------------------------------------------
// SEZON BİLETİ (Elit / Komuta)
// ---------------------------------------------------------------------
/**
 * Bileti Jeton ile satın alır. Sunucu fiyatı kendisi belirler (istemci beyanı yok sayılır).
 *   level 'elit'    : Elit bileti. Sezonda BİR KEZ (ikinci istek 'already_owned', Jeton düşmez).
 *   level 'command' : Komuta bileti. Bilet yoksa tam bedel, ELİT varsa FARK; Komuta zaten varsa 'already_owned'.
 * İADE YOKTUR. Bu sezonun ilgili ücretli hattı tanımlı değilse satılmaz ('premium_unavailable' / 'command_unavailable').
 * Ön sezonda da alınabilir (sezon başlayınca ilk günden bonus XP kazanırsın).
 * @returns {{ok:true, kind:'season_pass', level:string, season:number, paid:number, upgrade:boolean} | {ok:false, reason:string, cost?:number}}
 */
export function buySeasonPremium(store, acc, day, level = 'elit') {
  syncSeason(store, acc, day);
  const s = acc.season;
  if (!SEASON_PREMIUM.enabled) return { ok: false, reason: 'premium_disabled' };
  if (level !== 'elit' && level !== 'command') return { ok: false, reason: 'invalid_level' };
  if (!premiumAvailable(s.n)) return { ok: false, reason: 'premium_unavailable' };
  if (level === 'command' && !commandAvailable(s.n)) return { ok: false, reason: 'command_unavailable' };
  const price = passUpgradePrice(s.pass, level);
  if (price === null) return { ok: false, reason: 'already_owned' };
  if (!store.spendTokens(acc, price)) return { ok: false, reason: 'not_enough_tokens', cost: price };
  const upgrade = s.pass !== 'none';
  s.pass = level;
  s.premium = true;
  store._markDirty();
  return { ok: true, kind: 'season_pass', level, season: s.n, paid: price, upgrade };
}

// ---------------------------------------------------------------------
// KADEME ATLATMA
// ---------------------------------------------------------------------
/**
 * Jeton ile kademe atlatır: her kademe SEASON_PREMIUM.tierSkipPrice Jeton, Sezon XP'si = kademe sayısı x tierXp.
 * Sunucu fiyatı belirler. Sezon BAŞLAMADAN atlatılamaz ('not_started'); sayı 1..tierSkipMax tamsayı olmalıdır ('invalid_count');
 * kalan kademeden fazlası istenirse kalana kırpılır (fiyat kırpılan sayıya göredir); son kademedeyse 'maxed'.
 * Atlatılan XP bilet bonusu almaz ve günlük maç sınırına girmez. İADE YOKTUR. Atlatılan kademelerin ödülleri toplanabilir olur.
 * @returns {{ok:true, kind:'tier_skip', count:number, paid:number, tier:number, xp:number, clamped:boolean} | {ok:false, reason:string, cost?:number}}
 */
export function buyTierSkip(store, acc, count, day) {
  syncSeason(store, acc, day);
  const s = acc.season;
  if (!SEASON_PREMIUM.enabled) return { ok: false, reason: 'premium_disabled' };
  if (!Number.isInteger(count) || count < 1 || count > SEASON_PREMIUM.tierSkipMax) return { ok: false, reason: 'invalid_count' };
  if (!seasonStartedOnDay(s.n, day)) return { ok: false, reason: 'not_started' };
  const tier = tierForXp(s.xp);
  const left = SEASON_RULES.tierCount - tier;
  if (left <= 0) return { ok: false, reason: 'maxed' };
  const n = Math.min(count, left);
  const price = n * SEASON_PREMIUM.tierSkipPrice;
  if (!store.spendTokens(acc, price)) return { ok: false, reason: 'not_enough_tokens', cost: price };
  s.xp = Math.min(SEASON_RULES.maxXp, s.xp + n * SEASON_RULES.tierXp);
  store._markDirty();
  return { ok: true, kind: 'tier_skip', count: n, paid: price, tier: tierForXp(s.xp), xp: s.xp, clamped: n < count };
}

// ---------------------------------------------------------------------
// ÖDÜL TOPLAMA
// ---------------------------------------------------------------------
function trackError(acc, track, premiumEnabled) {
  if (track === 'free') return null;
  if (track !== 'premium' && track !== 'command') return 'invalid_track';
  if (!premiumEnabled) return 'premium_disabled';
  const def = getSeasonDef(acc.season.n);
  const rank = passRank(acc.season.pass);
  if (track === 'premium') {
    if (def.premium.length === 0) return 'premium_unavailable'; // bu sezonun Elit hattı tanımlı değil
    if (rank < 1) return 'premium_required';                    // bilet yok: ücretli hat kilitli
    return null;
  }
  if (def.command.length === 0) return 'command_unavailable';
  if (rank < 2) return 'command_required';                      // Komuta bileti yok
  return null;
}

/**
 * Tek kademe topla.
 * @param {{track?:'free'|'premium'|'command', premiumEnabled?:boolean}} [opts]  premiumEnabled yalnızca testler içindir
 */
export function claimSeasonTier(store, acc, tier, day, opts = {}) {
  syncSeason(store, acc, day);
  const track = opts.track || 'free';
  const premiumEnabled = opts.premiumEnabled ?? SEASON_PREMIUM.enabled;
  const err = trackError(acc, track, premiumEnabled);
  if (err) return { ok: false, reason: err };
  if (!Number.isInteger(tier) || tier < 1 || tier > SEASON_RULES.tierCount) return { ok: false, reason: 'invalid_tier' };
  const n = acc.season.n;
  if (tier > tierForXp(acc.season.xp)) return { ok: false, reason: 'tier_locked' };
  const key = claimKeyOf(n, tier, track);
  if (acc.seasonClaims.includes(key)) return { ok: false, reason: 'already_claimed' };
  const got = collect(store, acc, n, tier, track);
  if (!got) return { ok: false, reason: 'no_reward' };
  store._markDirty();
  return summarize([got]);
}

/** Hak edilmiş tüm kademeleri topla: ücretsiz hat + (bilet varsa) Elit + (Komuta varsa) Komuta hattı. */
export function claimSeasonAll(store, acc, day) {
  syncSeason(store, acc, day);
  const n = acc.season.n;
  const rank = passRank(acc.season.pass);
  const list = [];
  const run = (track) => {
    for (const tier of claimableOn(acc, n, track, acc.season.xp)) {
      const got = collect(store, acc, n, tier, track);
      if (got) list.push(got);
    }
  };
  run('free');
  if (rank >= 1 && premiumAvailable(n)) run('premium');
  if (rank >= 2 && commandAvailable(n)) run('command');
  if (list.length === 0) return { ok: false, reason: 'nothing_to_claim' };
  store._markDirty();
  return summarize(list);
}

function summarize(list) {
  const out = { ok: true, kind: 'season', tiers: [], premiumTiers: [], commandTiers: [], tokens: 0, flags: [], cosmetics: [], newCosmetics: 0 };
  for (const g of list) {
    (g.track === 'premium' ? out.premiumTiers : g.track === 'command' ? out.commandTiers : out.tiers).push(g.tier);
    if (g.tokens) out.tokens += g.tokens;
    if (g.flag) out.flags.push(g.flag);
    if (g.cosmetic) out.cosmetics.push(g.cosmetic);
    if (g.grant && g.isNew) out.newCosmetics++;
  }
  return out;
}

// ---------------------------------------------------------------------
// İSTEMCİYE ÖZET
// ---------------------------------------------------------------------
/**
 * wallet.season. İstemci takvimi KENDİSİ HESAPLAMAZ: başlangıç / bitiş / başladı mı bilgisi buradan gelir.
 *   premiumEnabled / commandEnabled : bu sezonda Elit / Komuta hattı satılıyor mu
 *   pass            : 'none' | 'elit' | 'command' (bu sezonun bileti)
 *   premium         : Elit ya da Komuta var mı (eski alan)
 *   elitPrice / commandPrice : bu hesabın şimdi ÖDEYECEĞİ bedel (yükseltme farkı dahil; alınamıyorsa null)
 *   xpBonusPct      : bu hesabın bileti için geçerli bonus yüzdesi
 */
export function seasonView(acc, day, now = Date.now()) {
  const s = acc.season;
  const def = getSeasonDef(s.n);
  const started = seasonStartedOnDay(s.n, day);
  const pass = premiumAvailable(s.n) ? normalizePass(s.pass) : 'none';
  const tier = tierForXp(s.xp);
  return {
    n: s.n,
    name: def.name,
    placeholder: def.placeholder,
    quarter: seasonQuarter(s.n),
    xp: s.xp,
    tier,
    claimed: claimedTiers(acc, s.n),
    claimedPremium: claimedPremiumTiers(acc, s.n),
    claimedCommand: claimedCommandTiers(acc, s.n),
    todayXp: s.today.date === day ? s.today.xp : 0,
    dailyCap: SEASON_RULES.dailyMatchXpCap,
    started,
    startsAt: seasonStartsAtMs(s.n),
    daysToStart: started ? 0 : seasonDaysToStart(now),
    daysLeft: started ? seasonDaysLeft(now) : seasonLengthDays(s.n), // ön sezonda: sezonun tam uzunluğu (geri sayım startsAt ile)
    endsAt: seasonEndsAtMs(s.n),
    prev: s.prev ? {
      n: s.prev.n, tiers: s.prev.tiers || 0, premiumTiers: s.prev.premiumTiers || 0, commandTiers: s.prev.commandTiers || 0, tokens: s.prev.tokens || 0,
    } : null,
    premiumEnabled: premiumAvailable(s.n),
    commandEnabled: commandAvailable(s.n),
    pass,
    premium: pass !== 'none',
    ticketPrice: SEASON_PREMIUM.ticketPrice,
    commandPrice: SEASON_PREMIUM.commandPrice,
    elitPrice: premiumAvailable(s.n) ? passUpgradePrice(pass, 'elit') : null,
    commandUpgradePrice: commandAvailable(s.n) ? passUpgradePrice(pass, 'command') : null,
    xpBonusPct: SEASON_PREMIUM.xpBonusPct,
    commandXpBonusPct: SEASON_PREMIUM.commandXpBonusPct,
    myBonusPct: passXpBonusPct(pass),
    tierSkipPrice: SEASON_PREMIUM.tierSkipPrice,
    tierSkipMax: SEASON_PREMIUM.tierSkipMax,
    tiersLeft: SEASON_RULES.tierCount - tier,
    canSkip: started && tier < SEASON_RULES.tierCount && SEASON_PREMIUM.enabled,
  };
}
