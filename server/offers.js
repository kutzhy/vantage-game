// =====================================================================
// VANTAGE: World PvP - server/offers.js
// GELİR ÜRÜNLERİ MOTORU (Revizyon 35 / Aşama D3). Saf Node; Phaser / DOM yok.
//
//   Veri ve fiyatlar js/data/offers.js'tedir. Bu dosya hesabı işler (SUNUCU karar verir; istemci yalnızca ürün KİMLİĞİ yollar):
//
//   ensureOffers      : hesap alanını doğrular / tamamlar (eski hesaplar teklifi ilk görüşte başlatır).
//   purchaseOffer     : Başlangıç / Haftalık / Maaş Kartı satın alımı (mağaza makbuzu doğrulandıktan sonra; test modunda 'iap' talebi).
//   claimSalary       : Maaş Kartı günlüklerini topla (birikenlerin hepsi).
//   buyArchive        : Arşiv ürünü (Jeton; iade yok).
//   offersView        : istemciye giden özet (cüzdanın "offers" alanı).
//   mergeOffers       : misafir hesabı bağlı hesaba katılırken alanları birleştirir (satın alınan hak kaybolmaz, ikinci kez verilmez).
//
// Hesap alanı:
//   acc.offers = {
//     starterFrom: gün numarası (teklifin ilk görüldüğü gün) | null,
//     starterBought: bool,
//     weekly: { week, bought } | null,
//     salary: { start: gün numarası, days, claimed } | null,
//   }
// İlk alım bonusu (Jeton paketlerinde %50) bu ürünlerle TÜKETİLMEZ: yalnızca Jeton paketi satın alımı onu kullanır.
// Ürünlerden gelen kozmetikler ownedCosmetics'e yazılır; KUŞANILMAZ (oyuncu seçer). Arşiv alımı hemen kuşanılır (mağaza alımı gibi).
// =====================================================================
import {
  OFFERS, isOfferProduct, dayNumber, weekIndex, weekEndsAtMs, starterDaysLeft, pickWeekly, salaryState,
  archiveItems, archiveEntry, archiveSeasonFor,
} from '../js/data/offers.js';
import { getCosmetic, normalizeEquipped } from '../js/data/cosmetics.js';

function cleanOffers(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const intOrNull = (v) => (Number.isInteger(v) ? v : null);
  const w = o.weekly && typeof o.weekly === 'object' && Number.isInteger(o.weekly.week) ? { week: o.weekly.week, bought: o.weekly.bought === true } : null;
  const s = o.salary && typeof o.salary === 'object' && Number.isInteger(o.salary.start) && Number.isInteger(o.salary.days) && o.salary.days > 0
    ? { start: o.salary.start, days: Math.min(o.salary.days, 3650), claimed: Math.min(Math.max(0, Number.isInteger(o.salary.claimed) ? o.salary.claimed : 0), Math.min(o.salary.days, 3650)) }
    : null;
  return { starterFrom: intOrNull(o.starterFrom), starterBought: o.starterBought === true, weekly: w, salary: s };
}

/** Hesabın offers alanını doğrular. İlk görüşte Başlangıç teklifinin penceresini başlatır. Değiştiyse true. */
export function ensureOffers(acc, day) {
  const before = JSON.stringify(acc.offers || null);
  acc.offers = cleanOffers(acc.offers);
  const today = dayNumber(day);
  if (acc.offers.starterFrom === null && Number.isFinite(today)) acc.offers.starterFrom = today;
  return JSON.stringify(acc.offers) !== before;
}

/** Hesabın sahip olduğu (satın alınan + kazanılan) kozmetik kimlikleri. */
function ownedSet(store, acc) {
  return new Set([...(acc.ownedCosmetics || []), ...store.earnedCosmetics(acc)]);
}

function grantCosmetics(acc, ids) {
  if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
  const added = [];
  for (const id of ids) {
    if (!id || !getCosmetic(id) || acc.ownedCosmetics.includes(id)) continue;
    acc.ownedCosmetics.push(id);
    added.push(id);
  }
  return added;
}

// ---------------------------------------------------------------------
// GÖRÜNÜM
// ---------------------------------------------------------------------
export function offersView(store, acc, day) {
  ensureOffers(acc, day);
  const o = acc.offers;
  const today = dayNumber(day);
  const week = weekIndex(day);
  const owned = ownedSet(store, acc);

  const left = starterDaysLeft(o.starterFrom, today);
  const starter = {
    available: OFFERS.enabled && !o.starterBought && left > 0,
    bought: o.starterBought === true,
    daysLeft: o.starterBought ? 0 : left,
    priceUSD: OFFERS.starter.priceUSD,
    tokens: OFFERS.starter.tokens,
    gifts: [...OFFERS.starter.gifts],
  };

  const wBought = !!(o.weekly && o.weekly.week === week && o.weekly.bought);
  const pick = pickWeekly(week, owned);
  const weekly = {
    available: OFFERS.enabled && !wBought,
    bought: wBought,
    week,
    endsAt: weekEndsAtMs(week),
    priceUSD: OFFERS.weekly.priceUSD,
    tokens: OFFERS.weekly.tokens,
    gifts: pick.ids,
  };

  const st = salaryState(o.salary, today);
  const salary = {
    enabled: OFFERS.enabled,
    active: st.active,
    ended: st.ended,
    days: st.days,
    claimed: st.claimed,
    claimable: st.claimable,
    amount: st.amount,
    daysLeft: st.daysLeft,
    canBuy: OFFERS.enabled && st.canRenew,
    renewing: st.has && st.active,
    priceUSD: OFFERS.salary.priceUSD,
    instant: OFFERS.salary.instant,
    daily: OFFERS.salary.daily,
    cycleDays: OFFERS.salary.days,
    renewWindowDays: OFFERS.salary.renewWindowDays,
  };

  const items = archiveItems(archiveSeasonFor(day));
  const archive = { count: items.length, season: archiveSeasonFor(day), ownedCount: items.filter((i) => owned.has(i.id)).length };

  return { enabled: OFFERS.enabled, starter, weekly, salary, archive };
}

// ---------------------------------------------------------------------
// SATIN ALIM (makbuz doğrulandıktan sonra çağrılır)
// ---------------------------------------------------------------------
/**
 * @param {object} store AccountStore
 * @param {object} acc
 * @param {string} productId  OFFERS.*.id
 * @param {string} day  Türkiye gün anahtarı
 * @returns {{ok:boolean, reason?:string, productId?:string, tokens?:number, gifts?:string[], payout?:number}}
 */
export function purchaseOffer(store, acc, productId, day) {
  if (!OFFERS.enabled) return { ok: false, reason: 'offer_unavailable' };
  if (!isOfferProduct(productId)) return { ok: false, reason: 'unknown_product' };
  ensureOffers(acc, day);
  const o = acc.offers;
  const today = dayNumber(day);
  const week = weekIndex(day);

  if (productId === OFFERS.starter.id) {
    if (o.starterBought) return { ok: false, reason: 'already_owned' };
    if (starterDaysLeft(o.starterFrom, today) <= 0) return { ok: false, reason: 'offer_unavailable' };
    o.starterBought = true;
    store.addTokens(acc, OFFERS.starter.tokens);
    const gifts = grantCosmetics(acc, OFFERS.starter.gifts);
    store._markDirty();
    return { ok: true, productId, tokens: OFFERS.starter.tokens, gifts };
  }

  if (productId === OFFERS.weekly.id) {
    if (o.weekly && o.weekly.week === week && o.weekly.bought) return { ok: false, reason: 'already_bought' };
    const pick = pickWeekly(week, ownedSet(store, acc));
    o.weekly = { week, bought: true };
    store.addTokens(acc, OFFERS.weekly.tokens);
    const gifts = grantCosmetics(acc, pick.ids);
    store._markDirty();
    return { ok: true, productId, tokens: OFFERS.weekly.tokens, gifts };
  }

  // Maaş Kartı
  const S = OFFERS.salary;
  const st = salaryState(o.salary, today);
  if (!st.canRenew) return { ok: false, reason: 'already_active' };
  let payout = 0;
  if (st.has && st.active && !st.ended) {
    // Son günlerde yenileme: süre uzar (birikim formülü aynı kalır, kaçırılan gün kaybolmaz)
    o.salary = { start: o.salary.start, days: o.salary.days + S.days, claimed: o.salary.claimed };
  } else {
    // Yok ya da süresi bitmiş: birikmiş günlükler önce ödenir, sonra bugünden yeni kart başlar
    if (st.has && st.claimable > 0) {
      payout = st.amount;
      store.addTokens(acc, payout);
    }
    o.salary = { start: today, days: S.days, claimed: 0 };
  }
  store.addTokens(acc, S.instant);
  store._markDirty();
  return { ok: true, productId, tokens: S.instant, payout };
}

// ---------------------------------------------------------------------
// MAAŞ KARTI TOPLAMA
// ---------------------------------------------------------------------
export function claimSalary(store, acc, day) {
  ensureOffers(acc, day);
  const st = salaryState(acc.offers.salary, dayNumber(day));
  if (!st.has) return { ok: false, reason: 'no_salary' };
  if (st.claimable <= 0) return { ok: false, reason: 'nothing_to_claim' };
  acc.offers.salary = { ...acc.offers.salary, claimed: st.claimed + st.claimable };
  store.addTokens(acc, st.amount);
  store._markDirty();
  const after = salaryState(acc.offers.salary, dayNumber(day));
  return { ok: true, tokens: st.amount, days: st.claimable, left: after.days - after.claimed };
}

// ---------------------------------------------------------------------
// ARŞİV
// ---------------------------------------------------------------------
export function buyArchive(store, acc, id, day) {
  if (typeof id !== 'string' || !id) return { ok: false, reason: 'unknown_cosmetic' };
  const entry = archiveEntry(archiveSeasonFor(day), id);
  if (!entry) return { ok: false, reason: 'not_archived' };
  const item = getCosmetic(id);
  if (store.ownsCosmetic(acc, id)) return { ok: false, reason: 'already_owned' };
  if (!store.spendTokens(acc, entry.price)) return { ok: false, reason: 'not_enough_tokens', cost: entry.price };
  if (!Array.isArray(acc.ownedCosmetics)) acc.ownedCosmetics = [];
  acc.ownedCosmetics.push(id);
  acc.equippedCosmetics = normalizeEquipped(acc.equippedCosmetics);
  acc.equippedCosmetics[item.type] = id;
  store._markDirty();
  return { ok: true, cosmeticId: id, type: item.type, paid: entry.price };
}

// ---------------------------------------------------------------------
// BİRLEŞTİRME (misafir -> bağlı hesap)
// ---------------------------------------------------------------------
/** t: hedef hesap, s: kaynak (misafir). Satın alınan hak kaybolmaz; tek seferlik ürün ikinci kez verilmez. */
export function mergeOffers(t, s) {
  const a = cleanOffers(t.offers);
  const b = cleanOffers(s.offers);
  const starterFrom = a.starterFrom === null ? b.starterFrom : b.starterFrom === null ? a.starterFrom : Math.min(a.starterFrom, b.starterFrom);
  const weekly = !a.weekly ? b.weekly : !b.weekly ? a.weekly : a.weekly.week > b.weekly.week ? a.weekly : b.weekly.week > a.weekly.week ? b.weekly : { week: a.weekly.week, bought: a.weekly.bought || b.weekly.bought };
  const endOf = (x) => (x ? x.start + x.days : -Infinity);
  const salary = endOf(a.salary) >= endOf(b.salary) ? a.salary : b.salary;
  t.offers = { starterFrom, starterBought: a.starterBought || b.starterBought, weekly, salary };
}
