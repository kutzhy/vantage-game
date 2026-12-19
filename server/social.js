// =====================================================================
// VANTAGE: World PvP - server/social.js
// ARKADAŞLAR, KLAN, DAVET (Revizyon 69, Bölüm 7B Tur 2A). Saf Node; Phaser / DOM / socket yok.
//
//   ARKADAŞLIK : hesap alanları acc.friends / friendIn / friendOut (hesap kimlikleri). İki yönlü; istek kabulüyle kurulur.
//                Karşı taraf bana zaten istek yolladıysa benim isteğim otomatik kabul olur. Dışarıya yalnız `pid` gider.
//   KLAN       : ClanStore (clans.json, kendi atomik yazımı). 100 Jeton ile kurulur (sunucu düşer). Roller: leader / officer / member.
//   DAVET      : 6 haneli kod (acc.inviteCode). Kodu giren hesap `invitedBy` olur ve iki taraf arkadaş sayılır; davet edilen
//                5. seviyeye gelince İKİ taraf da Jeton alır (tek sefer, davet edenin tavanı var).
//   Gizlilik   : hesap kimliği / gizli anahtar ASLA gönderilmez; yalnızca ad, rütbe, lig, bayrak, çevrimiçi durumu.
// =====================================================================
import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { getRankFromXP } from '../js/config.js';
import { validateName } from '../js/data/names.js';
import { nameOf } from './career.js';
import { publicId, countryOf } from './leaderboard.js';
import { CHAT_RULES, quickText, cleanChatText } from '../js/data/chat.js';
import { clanLevelFor } from '../js/data/clanProgress.js';
import * as CP from './clanProgress.js';

export const REPORT_REASONS = Object.freeze({ cheat: 'Hile', abuse: 'Küfür', name: 'Uygunsuz isim', other: 'Diğer' });

export const SOCIAL_RULES = Object.freeze({
  maxBlocked: 100,
  reportNoteMax: 200,
  reportCooldownMs: 24 * 3600 * 1000, // aynı oyuncuyu 24 saatte 1 kez
  reportsPerDay: 20,                  // bir oyuncunun günlük toplam şikayeti
  reportsKeep: 5000,
  maxFriends: 100,
  maxOutgoing: 30,
  maxIncoming: 50,
  clanCost: 100,           // Jeton
  clanMax: 30,             // üye
  clanRequestsMax: 20,
  clanEmblems: 12,         // hazır mat metal amblem sayısı
  clanDescMax: 80,
  tagMin: 2,
  tagMax: 4,
  inviteLevel: 5,          // davet edilen bu seviyeye gelince ödül
  inviteReward: 50,        // Jeton, İKİ tarafa
  inviteMaxRewards: 20,    // davet eden en çok bu kadar ödül alır
  searchMax: 20,
});

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O, 1/I yok
const arr = (v) => (Array.isArray(v) ? v : []);
const n0 = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Hesap alanlarını tamamlar (eski kayıtlar). */
export function ensureSocial(acc) {
  if (!Array.isArray(acc.friends)) acc.friends = [];
  if (!Array.isArray(acc.friendIn)) acc.friendIn = [];
  if (!Array.isArray(acc.friendOut)) acc.friendOut = [];
  if (!Array.isArray(acc.blocked)) acc.blocked = [];
  if (!Number.isFinite(acc.lastSeenAt)) acc.lastSeenAt = 0;
  if (typeof acc.clanId !== 'string') acc.clanId = null;
  if (typeof acc.invitedBy !== 'string') acc.invitedBy = null;
  if (acc.inviteDone !== true) acc.inviteDone = false;
  if (!Number.isFinite(acc.inviteRewards)) acc.inviteRewards = 0;
  if (!Number.isFinite(acc.invitedCount)) acc.invitedCount = 0;
  return acc;
}

const levelOf = (acc) => getRankFromXP(n0(acc.xp)).rankIndex + 1;

/** pid ya da tam ad (büyük/küçük harf duyarsız) ile hesap bulur. */
export function findAccount(store, key) {
  if (typeof key !== 'string' || !key) return null;
  const k = key.trim();
  let byName = null;
  for (const a of store.accounts.values()) {
    if (publicId(a) === k) return a;
    if (!byName && nameOf(a).toLowerCase() === k.toLowerCase()) byName = a;
  }
  return byName;
}

function row(acc, online) {
  return {
    pid: publicId(acc), name: nameOf(acc), rankIndex: getRankFromXP(n0(acc.xp)).rankIndex, lp: n0(acc.lp),
    flag: typeof acc.equippedFlag === 'string' ? acc.equippedFlag : null,
    online: !!online, lastSeenAt: online ? 0 : n0(acc.lastSeenAt),
  };
}

const live = (store, ids) => arr(ids).map((id) => store.get(id)).filter(Boolean);

/** blocked kancası: Tur 2B'de acc.blocked dolacak; şimdiden iki yönlü kontrol edilir. */
export function isBlockedBetween(a, b) {
  return arr(a && a.blocked).includes(b.id) || arr(b && b.blocked).includes(a.id);
}

// ---------------------------------------------------------------- ARKADAŞLAR
export function friendsView(store, acc, isOnline) {
  ensureSocial(acc);
  // Silinmiş hesaplara giden bağlar temizlenir
  for (const k of ['friends', 'friendIn', 'friendOut']) {
    const clean = acc[k].filter((id) => store.get(id));
    if (clean.length !== acc[k].length) { acc[k] = clean; store._markDirty(); }
  }
  const mk = (a) => row(a, isOnline(a.id));
  const friends = live(store, acc.friends).map(mk).sort((x, y) => (y.online - x.online) || (y.lastSeenAt - x.lastSeenAt) || x.name.localeCompare(y.name));
  return {
    ok: true, max: SOCIAL_RULES.maxFriends, friends,
    incoming: live(store, acc.friendIn).map(mk), outgoing: live(store, acc.friendOut).map(mk),
  };
}

export function relationOf(acc, other) {
  if (acc.id === other.id) return 'self';
  if (arr(acc.friends).includes(other.id)) return 'friend';
  if (arr(acc.friendOut).includes(other.id)) return 'outgoing';
  if (arr(acc.friendIn).includes(other.id)) return 'incoming';
  return 'none';
}

const drop = (list, id) => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); };

function befriend(store, a, b) {
  ensureSocial(a); ensureSocial(b);
  for (const [x, y] of [[a, b], [b, a]]) {
    drop(x.friendIn, y.id); drop(x.friendOut, y.id);
    if (!x.friends.includes(y.id)) x.friends.push(y.id);
  }
  store._markDirty();
}

export function friendAction(store, acc, action, key) {
  ensureSocial(acc);
  const other = findAccount(store, key);
  if (!other) return { ok: false, reason: 'not_found' };
  if (other.id === acc.id) return { ok: false, reason: 'self' };
  ensureSocial(other);
  const rel = relationOf(acc, other);
  switch (action) {
    case 'request': {
      if (isBlockedBetween(acc, other)) return { ok: false, reason: 'blocked' };
      if (rel === 'friend') return { ok: false, reason: 'already_friends' };
      if (rel === 'outgoing') return { ok: false, reason: 'already_sent' };
      if (rel === 'incoming') { befriend(store, acc, other); return { ok: true, result: 'friends' }; }
      if (acc.friends.length >= SOCIAL_RULES.maxFriends) return { ok: false, reason: 'friends_full' };
      if (acc.friendOut.length >= SOCIAL_RULES.maxOutgoing) return { ok: false, reason: 'too_many_requests' };
      if (other.friendIn.length >= SOCIAL_RULES.maxIncoming) return { ok: false, reason: 'target_busy' };
      acc.friendOut.push(other.id); other.friendIn.push(acc.id);
      store._markDirty();
      return { ok: true, result: 'sent' };
    }
    case 'accept':
      if (rel !== 'incoming') return { ok: false, reason: 'no_request' };
      if (acc.friends.length >= SOCIAL_RULES.maxFriends || other.friends.length >= SOCIAL_RULES.maxFriends) return { ok: false, reason: 'friends_full' };
      befriend(store, acc, other);
      return { ok: true, result: 'friends' };
    case 'decline':
      if (rel !== 'incoming') return { ok: false, reason: 'no_request' };
      drop(acc.friendIn, other.id); drop(other.friendOut, acc.id); store._markDirty();
      return { ok: true, result: 'declined' };
    case 'cancel':
      if (rel !== 'outgoing') return { ok: false, reason: 'no_request' };
      drop(acc.friendOut, other.id); drop(other.friendIn, acc.id); store._markDirty();
      return { ok: true, result: 'cancelled' };
    case 'remove':
      if (rel !== 'friend') return { ok: false, reason: 'not_friends' };
      drop(acc.friends, other.id); drop(other.friends, acc.id); store._markDirty();
      return { ok: true, result: 'removed' };
    default:
      return { ok: false, reason: 'bad_action' };
  }
}

// ---------------------------------------------------------------- ENGELLE
/** Engelle / engeli kaldır. Engellenince arkadaşlık ve bekleyen istekler iki yönlü silinir. İletişim (istek, davet, sohbet) kesilir. */
export function blockAction(store, acc, action, key) {
  ensureSocial(acc);
  const other = findAccount(store, key);
  if (!other) return { ok: false, reason: 'not_found' };
  if (other.id === acc.id) return { ok: false, reason: 'self' };
  ensureSocial(other);
  if (action === 'block') {
    if (acc.blocked.includes(other.id)) return { ok: false, reason: 'already_blocked' };
    if (acc.blocked.length >= SOCIAL_RULES.maxBlocked) return { ok: false, reason: 'blocked_full' };
    acc.blocked.push(other.id);
    for (const [x, y] of [[acc, other], [other, acc]]) { drop(x.friends, y.id); drop(x.friendIn, y.id); drop(x.friendOut, y.id); }
    store._markDirty();
    return { ok: true, result: 'blocked' };
  }
  if (action === 'unblock') {
    if (!acc.blocked.includes(other.id)) return { ok: false, reason: 'not_blocked' };
    drop(acc.blocked, other.id);
    store._markDirty();
    return { ok: true, result: 'unblocked' };
  }
  return { ok: false, reason: 'bad_action' };
}

export function blockedView(store, acc) {
  ensureSocial(acc);
  const clean = acc.blocked.filter((id) => store.get(id));
  if (clean.length !== acc.blocked.length) { acc.blocked = clean; store._markDirty(); }
  return { ok: true, blocked: clean.map((id) => store.get(id)).map((a) => ({ pid: publicId(a), name: nameOf(a), rankIndex: getRankFromXP(n0(a.xp)).rankIndex })) };
}

// ---------------------------------------------------------------- HESAP SİLME İZLERİ (Revizyon 84, 10-A)
/**
 * Silinen hesabın DİĞER kayıtlardaki izlerini temizler (KVKK silme hakkı). Hesap kaydı zaten store.deleteAccount ile gitmiştir.
 *  - başkalarının arkadaş / istek / engel listelerinden kimlik çıkar; invitedBy yalnız ödül bittiyse sıfırlanır (ödül mantığı bozulmasın)
 *  - klan: üyelik, başvuru, kendi sohbet mesajları; lider ayrıldıysa devir, klan boşaldıysa klan silinir
 *  - şikayet kayıtları: hem şikayet eden hem edilen olarak pid ile eşleşenler silinir
 *  - oturumluk susturma kayıtları
 * @returns {{friendsCleaned:number, clansTouched:number, chatRemoved:number, reportsRemoved:number}}
 */
export function purgeAccountTraces(store, clans, reports, id) {
  const out = { friendsCleaned: 0, clansTouched: 0, chatRemoved: 0, reportsRemoved: 0 };
  const pid = publicId({ id });
  for (const a of store.accounts.values()) {
    for (const k of ['friends', 'friendIn', 'friendOut', 'blocked']) {
      if (Array.isArray(a[k]) && a[k].includes(id)) { a[k] = a[k].filter((x) => x !== id); out.friendsCleaned += 1; }
    }
    if (a.invitedBy === id && a.inviteDone) a.invitedBy = null;
  }
  if (clans) {
    for (const c of [...clans.clans.values()]) {
      let touched = false;
      if (c.members && c.members[id]) { delete c.members[id]; touched = true; }
      CP.purgeMember(c, id);
      if (Array.isArray(c.requests) && c.requests.includes(id)) { c.requests = c.requests.filter((x) => x !== id); touched = true; }
      if (Array.isArray(c.chat)) {
        const keep = c.chat.filter((m) => m.by !== id && m.pid !== pid);
        if (keep.length !== c.chat.length) { out.chatRemoved += c.chat.length - keep.length; c.chat = keep; touched = true; }
      }
      if (clans._count(c) === 0) { clans.clans.delete(c.id); touched = true; }
      else if (c.leaderId === id) {
        const ids = Object.keys(c.members);
        const next = ids.find((x) => c.members[x] === 'officer') || ids[0];
        c.members[next] = 'leader';
        c.leaderId = next;
        touched = true;
      }
      if (touched) out.clansTouched += 1;
    }
    clans.muted.delete(id);
    for (const set of clans.muted.values()) set.delete(id);
    clans._chatTimes.delete(id);
    clans._dirty();
  }
  if (reports) {
    const before = reports.list.length;
    reports.list = reports.list.filter((r) => r.by !== pid && r.target !== pid);
    out.reportsRemoved = before - reports.list.length;
    if (out.reportsRemoved) reports._dirty();
  }
  return out;
}

// ---------------------------------------------------------------- ŞİKAYET
export class ReportStore {
  /** @param {{accounts:Map, get:Function}} store */
  constructor(store, opts = {}) {
    this.store = store;
    this.persist = (opts.persist ?? store.persist) !== false;
    const dir = process.env.VANTAGE_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), 'data');
    this.filePath = opts.filePath || path.join(dir, 'reports.json');
    /** @type {{id:number,t:number,by:string,target:string,reason:string,note:string}[]} */
    this.list = [];
    this.seq = 0;
    this._timer = null;
    if (this.persist) this._load();
  }

  _load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.list = arr(d && d.reports).filter((r) => r && typeof r.by === 'string' && typeof r.target === 'string');
      this.seq = this.list.reduce((m, r) => Math.max(m, n0(r.id)), 0);
    } catch (_) { /* yok / bozuk: boş */ }
  }

  _dirty() {
    if (!this.persist || this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.flush(); }, 1500);
    if (this._timer.unref) this._timer.unref();
  }

  flush() {
    if (!this.persist) return true;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, reports: this.list }));
      fs.renameSync(tmp, this.filePath);
      return true;
    } catch (err) { console.error('[şikayet] yazılamadı:', err.message); return false; }
  }

  /**
   * Şikayet kaydı: şikayet eden ve edilen YALNIZ pid ile saklanır. Edilen oyuncuya hiçbir bildirim / görünüm gitmez.
   * Aynı çift için 24 saatte 1 kez; oyuncu başına günde en çok 20 şikayet.
   */
  report(acc, key, reason, note, now = Date.now()) {
    const target = findAccount(this.store, key);
    if (!target) return { ok: false, reason: 'not_found' };
    if (target.id === acc.id) return { ok: false, reason: 'self' };
    if (!Object.prototype.hasOwnProperty.call(REPORT_REASONS, reason)) return { ok: false, reason: 'bad_reason' };
    const by = publicId(acc); const tp = publicId(target);
    const recent = this.list.filter((r) => r.by === by && now - r.t < SOCIAL_RULES.reportCooldownMs);
    if (recent.some((r) => r.target === tp)) return { ok: false, reason: 'already_reported' };
    if (recent.length >= SOCIAL_RULES.reportsPerDay) return { ok: false, reason: 'too_many_reports' };
    const clean = String(typeof note === 'string' ? note : '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SOCIAL_RULES.reportNoteMax);
    this.list.push({ id: ++this.seq, t: now, by, target: tp, reason, note: clean });
    if (this.list.length > SOCIAL_RULES.reportsKeep) this.list.splice(0, this.list.length - SOCIAL_RULES.reportsKeep);
    this._dirty();
    return { ok: true, result: 'reported' };
  }
}

// ---------------------------------------------------------------- DAVET
export function inviteCodeOf(store, acc) {
  ensureSocial(acc);
  if (typeof acc.inviteCode === 'string' && /^[A-Z2-9]{6}$/.test(acc.inviteCode)) return acc.inviteCode;
  const used = new Set();
  for (const a of store.accounts.values()) if (a.inviteCode) used.add(a.inviteCode);
  for (let tries = 0; tries < 50; tries++) {
    const b = randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[b[i] % CODE_ALPHABET.length];
    if (!used.has(code)) { acc.inviteCode = code; store._markDirty(); return code; }
  }
  return null;
}

export function inviteView(store, acc) {
  ensureSocial(acc);
  return {
    ok: true, code: inviteCodeOf(store, acc), level: SOCIAL_RULES.inviteLevel, reward: SOCIAL_RULES.inviteReward,
    invited: acc.invitedCount, rewarded: acc.inviteRewards, maxRewards: SOCIAL_RULES.inviteMaxRewards,
    redeemed: !!acc.invitedBy, invitedDone: acc.inviteDone,
  };
}

/** Kod gir: tek sefer, kendi kodun olmaz, engelli olmaz. Başarıda iki taraf arkadaş olur. */
export function redeemInvite(store, acc, raw) {
  ensureSocial(acc);
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!/^[A-Z2-9]{6}$/.test(code)) return { ok: false, reason: 'bad_code' };
  if (acc.invitedBy) return { ok: false, reason: 'already_redeemed' };
  let inviter = null;
  for (const a of store.accounts.values()) if (a.inviteCode === code) { inviter = a; break; }
  if (!inviter) return { ok: false, reason: 'bad_code' };
  if (inviter.id === acc.id) return { ok: false, reason: 'own_code' };
  if (isBlockedBetween(acc, inviter)) return { ok: false, reason: 'blocked' };
  ensureSocial(inviter);
  acc.invitedBy = inviter.id;
  inviter.invitedCount += 1;
  if (acc.friends.length < SOCIAL_RULES.maxFriends && inviter.friends.length < SOCIAL_RULES.maxFriends) befriend(store, acc, inviter);
  store._markDirty();
  const paid = checkInviteReward(store, acc); // zaten 5. seviyedeyse hemen
  return { ok: true, inviter: nameOf(inviter), rewarded: paid ? paid.invitee : 0 };
}

/**
 * Davet edilen 5. seviyeye geldiyse İKİ tarafa Jeton (tek sefer). Davet edenin tavanı dolduysa yalnız davet edilen alır.
 * @returns {{invitee:number, inviter:number, inviterId:string}|null}
 */
export function checkInviteReward(store, acc) {
  if (!acc || !acc.invitedBy || acc.inviteDone) return null;
  if (levelOf(acc) < SOCIAL_RULES.inviteLevel) return null;
  const inviter = store.get(acc.invitedBy);
  acc.inviteDone = true;
  store.addTokens(acc, SOCIAL_RULES.inviteReward);
  let gotInviter = 0;
  if (inviter && n0(inviter.inviteRewards) < SOCIAL_RULES.inviteMaxRewards) {
    ensureSocial(inviter);
    inviter.inviteRewards += 1;
    store.addTokens(inviter, SOCIAL_RULES.inviteReward);
    gotInviter = SOCIAL_RULES.inviteReward;
  }
  store._markDirty();
  return { invitee: SOCIAL_RULES.inviteReward, inviter: gotInviter, inviterId: inviter ? inviter.id : null };
}

// ---------------------------------------------------------------- KLAN
const ROLE_ORDER = Object.freeze({ leader: 0, officer: 1, member: 2 });
export const CLAN_ROLES = Object.freeze({ leader: 'Lider', officer: 'Subay', member: 'Er' });

function cleanDesc(s) {
  return String(typeof s === 'string' ? s : '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SOCIAL_RULES.clanDescMax);
}
function cleanTag(s) {
  return String(typeof s === 'string' ? s : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export class ClanStore {
  /** @param {{accounts: Map, get:Function, _markDirty:Function, persist?:boolean}} store */
  constructor(store, opts = {}) {
    this.store = store;
    this.persist = (opts.persist ?? store.persist) !== false;
    const dir = process.env.VANTAGE_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), 'data');
    this.filePath = opts.filePath || path.join(dir, 'clans.json');
    /** @type {Map<string, object>} */
    this.clans = new Map();
    this._timer = null;
    this.muted = new Map();      // hesap -> Set(susturulan hesap) (OTURUMLUK: bellekte, bağlantı kopunca silinir)
    this._chatTimes = new Map(); // hesap -> son gönderim zamanları (hız sınırı; kalıcı değil)
    if (this.persist) this._load();
  }

  _load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      for (const c of arr(data && data.clans)) {
        if (c && typeof c.id === 'string' && typeof c.name === 'string' && c.members && typeof c.members === 'object') this.clans.set(c.id, CP.ensureProgress(c));
      }
    } catch (_) { /* dosya yok / bozuk: boş başla (hesaplardaki clanId temizlenir) */ }
  }

  _dirty() {
    if (!this.persist || this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.flush(); }, 1500);
    if (this._timer.unref) this._timer.unref();
  }

  flush() {
    if (!this.persist) return true;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, clans: [...this.clans.values()] }));
      fs.renameSync(tmp, this.filePath);
      return true;
    } catch (err) { console.error('[klan] yazılamadı:', err.message); return false; }
  }

  of(acc) {
    ensureSocial(acc);
    if (!acc.clanId) return null;
    const c = this.clans.get(acc.clanId);
    if (!c || !c.members[acc.id]) { acc.clanId = null; this.store._markDirty(); return null; }
    return c;
  }

  _count(c) { return Object.keys(c.members).length; }

  _publicClan(c, forAcc = null) {
    const leader = this.store.get(c.leaderId);
    const lv = clanLevelFor(c.kp);
    return {
      id: c.id, name: c.name, tag: c.tag, emblem: c.emblem, desc: c.desc, type: c.type, members: this._count(c), max: SOCIAL_RULES.clanMax,
      level: lv.level, levelName: lv.name, kp: lv.kp, kpTo: lv.to, levelProgress: lv.progress,
      country: leader ? countryOf(leader) : null, mine: !!(forAcc && c.members[forAcc.id]),
      requested: !!(forAcc && arr(c.requests).includes(forAcc.id)),
    };
  }

  /** Klanım: üyeler (rütbe sırasıyla), kendi rolüm, bekleyen başvurular (yalnız lider/subay). */
  mine(acc, isOnline) {
    const c = this.of(acc);
    if (!c) return { ok: true, clan: null };
    const role = c.members[acc.id];
    const members = Object.entries(c.members).map(([id, r]) => {
      const a = this.store.get(id);
      return a ? { ...row(a, isOnline(id)), role: r, roleLabel: CLAN_ROLES[r] } : null;
    }).filter(Boolean).sort((x, y) => ROLE_ORDER[x.role] - ROLE_ORDER[y.role] || (y.online - x.online) || x.name.localeCompare(y.name));
    const requests = role === 'member' ? [] : live(this.store, c.requests).map((a) => row(a, isOnline(a.id)));
    return { ok: true, clan: this._publicClan(c, acc), role, members, requests };
  }

  search(acc, { q = '', minMembers = 0, country = '' } = {}) {
    const needle = String(q || '').trim().toLowerCase();
    const min = Math.max(0, Math.min(SOCIAL_RULES.clanMax, Math.floor(Number(minMembers) || 0)));
    const cc = typeof country === 'string' ? country.toUpperCase().slice(0, 4) : '';
    const out = [];
    for (const c of this.clans.values()) {
      if (needle && !c.name.toLowerCase().includes(needle) && !c.tag.toLowerCase().includes(needle)) continue;
      if (this._count(c) < min) continue;
      const pc = this._publicClan(c, acc);
      if (cc && pc.country !== cc) continue;
      out.push(pc);
    }
    out.sort((x, y) => y.members - x.members || x.name.localeCompare(y.name));
    return { ok: true, clans: out.slice(0, SOCIAL_RULES.searchMax) };
  }

  create(acc, { name, tag, emblem, desc, type } = {}) {
    ensureSocial(acc);
    if (this.of(acc)) return { ok: false, reason: 'already_in_clan' };
    const v = validateName(name);
    if (!v.ok) return { ok: false, reason: 'bad_name' };
    const t = cleanTag(tag);
    if (t.length < SOCIAL_RULES.tagMin || t.length > SOCIAL_RULES.tagMax) return { ok: false, reason: 'bad_tag' };
    const em = Number.isInteger(emblem) && emblem >= 0 && emblem < SOCIAL_RULES.clanEmblems ? emblem : 0;
    for (const c of this.clans.values()) {
      if (c.name.toLowerCase() === v.name.toLowerCase()) return { ok: false, reason: 'name_taken' };
      if (c.tag === t) return { ok: false, reason: 'tag_taken' };
    }
    if (!this.store.spendTokens(acc, SOCIAL_RULES.clanCost)) return { ok: false, reason: 'not_enough_tokens', cost: SOCIAL_RULES.clanCost };
    const id = randomBytes(6).toString('hex');
    const c = CP.ensureProgress({ id, name: v.name, tag: t, emblem: em, desc: cleanDesc(desc), type: type === 'request' ? 'request' : 'open', createdAt: Date.now(), leaderId: acc.id, members: { [acc.id]: 'leader' }, requests: [] });
    this.clans.set(id, c);
    acc.clanId = id;
    this.store._markDirty();
    this._dirty();
    return { ok: true, clan: this._publicClan(c, acc), paid: SOCIAL_RULES.clanCost };
  }

  /** open: doğrudan katıl. request: başvuru bırak. */
  join(acc, clanId) {
    ensureSocial(acc);
    if (this.of(acc)) return { ok: false, reason: 'already_in_clan' };
    const c = this.clans.get(clanId);
    if (!c) return { ok: false, reason: 'not_found' };
    if (this._count(c) >= SOCIAL_RULES.clanMax) return { ok: false, reason: 'clan_full' };
    if (c.type === 'open') {
      c.members[acc.id] = 'member';
      acc.clanId = c.id;
      this.store._markDirty(); this._dirty();
      return { ok: true, result: 'joined', clan: this._publicClan(c, acc) };
    }
    c.requests = arr(c.requests);
    if (c.requests.includes(acc.id)) return { ok: false, reason: 'already_requested' };
    if (c.requests.length >= SOCIAL_RULES.clanRequestsMax) return { ok: false, reason: 'requests_full' };
    c.requests.push(acc.id);
    this._dirty();
    return { ok: true, result: 'requested' };
  }

  /** Yönetim: accept/decline (lider+subay), promote/demote/kick, leave. target: pid. */
  act(acc, action, targetKey) {
    const c = this.of(acc);
    if (!c) return { ok: false, reason: 'not_in_clan' };
    const role = c.members[acc.id];
    if (action === 'leave') {
      delete c.members[acc.id];
      CP.forgetMember(c, acc.id);
      acc.clanId = null;
      if (this._count(c) === 0) this.clans.delete(c.id);
      else if (c.leaderId === acc.id) {
        // Lider ayrılırsa: en kıdemli subay, yoksa en eski üye (kayıt sırası)
        const ids = Object.keys(c.members);
        const next = ids.find((id) => c.members[id] === 'officer') || ids[0];
        c.members[next] = 'leader';
        c.leaderId = next;
      }
      this.store._markDirty(); this._dirty();
      return { ok: true, result: 'left' };
    }
    const target = findAccount(this.store, targetKey);
    if (!target) return { ok: false, reason: 'not_found' };
    if (role === 'member') return { ok: false, reason: 'no_permission' };
    if (action === 'accept' || action === 'decline') {
      if (!arr(c.requests).includes(target.id)) return { ok: false, reason: 'no_request' };
      c.requests = c.requests.filter((id) => id !== target.id);
      if (action === 'accept') {
        ensureSocial(target);
        if (target.clanId && this.of(target)) { this._dirty(); return { ok: false, reason: 'already_in_clan' }; }
        if (this._count(c) >= SOCIAL_RULES.clanMax) return { ok: false, reason: 'clan_full' };
        c.members[target.id] = 'member'; target.clanId = c.id; this.store._markDirty();
      }
      this._dirty();
      return { ok: true, result: action === 'accept' ? 'accepted' : 'declined' };
    }
    const trole = c.members[target.id];
    if (!trole || target.id === acc.id) return { ok: false, reason: 'not_member' };
    if (action === 'kick') {
      if (ROLE_ORDER[trole] <= ROLE_ORDER[role]) return { ok: false, reason: 'no_permission' }; // kendi rütben ve üstünü atamazsın
      delete c.members[target.id]; target.clanId = null;
      CP.forgetMember(c, target.id);
      this.store._markDirty(); this._dirty();
      return { ok: true, result: 'kicked' };
    }
    if (role !== 'leader') return { ok: false, reason: 'no_permission' };
    if (action === 'promote' && trole === 'member') c.members[target.id] = 'officer';
    else if (action === 'demote' && trole === 'officer') c.members[target.id] = 'member';
    else return { ok: false, reason: 'bad_action' };
    this._dirty();
    return { ok: true, result: action === 'promote' ? 'promoted' : 'demoted' };
  }

  _idByPid(pid) {
    for (const a of this.store.accounts.values()) if (publicId(a) === pid) return a.id;
    return null;
  }

  /** Oturumluk sustur / aç. Yalnızca susturanın sohbet görünümünü etkiler. */
  mute(acc, action, key) {
    const t = findAccount(this.store, key);
    if (!t) return { ok: false, reason: 'not_found' };
    if (t.id === acc.id) return { ok: false, reason: 'self' };
    let set = this.muted.get(acc.id);
    if (action === 'mute') {
      if (!set) { set = new Set(); this.muted.set(acc.id, set); }
      if (set.size >= 50) return { ok: false, reason: 'blocked_full' };
      set.add(t.id);
      return { ok: true, result: 'muted' };
    }
    if (action === 'unmute') { if (set) set.delete(t.id); return { ok: true, result: 'unmuted' }; }
    return { ok: false, reason: 'bad_action' };
  }

  isMuted(acc, other) { const s = this.muted.get(acc.id); return !!(s && s.has(other.id)); }
  clearMutes(accId) { this.muted.delete(accId); }

  // ---- KLAN SOHBETİ (Revizyon 70): son N mesaj klan kaydında saklanır (clans.json). Yalnız üyeler okur / yazar.
  /** since'den yeni mesajlar (kimlik artan sayaç). */
  chatList(acc, since = 0) {
    const c = this.of(acc);
    if (!c) return { ok: false, reason: 'not_in_clan' };
    const from = Number.isFinite(since) ? since : 0;
    ensureSocial(acc);
    const mutes = this.muted.get(acc.id);
    // Engelli (iki yönlü) ve susturulan göndericilerin mesajları gizlenir; kendi mesajın hep görünür. `by` istemciye gitmez.
    const msgs = arr(c.chat).filter((m) => {
      if (m.id <= from) return false;
      const by = m.by || this._idByPid(m.pid);
      if (!by || by === acc.id) return true;
      if (acc.blocked.includes(by) || (mutes && mutes.has(by))) return false;
      const sender = this.store.get(by);
      if (sender && arr(sender.blocked).includes(acc.id)) return false;
      return true;
    }).map(({ by, ...pub }) => pub);
    return { ok: true, messages: msgs, role: c.members[acc.id], keep: CHAT_RULES.keep, me: publicId(acc) };
  }

  /** Mesaj gönder: { text } serbest metin, { quick } sabit hızlı mesaj kimliği. */
  chatSend(acc, { text, quick } = {}, now = Date.now()) {
    const c = this.of(acc);
    if (!c) return { ok: false, reason: 'not_in_clan' };
    let body = '';
    let q = null;
    if (typeof quick === 'string' && quick) {
      body = quickText(quick) || '';
      q = body ? quick : null;
      if (!body) return { ok: false, reason: 'bad_quick' };
    } else {
      body = cleanChatText(text);
      if (!body) return { ok: false, reason: 'empty' };
    }
    // Hız sınırı: iki mesaj arası en az minGapMs, 20 sn'de en çok burst mesaj
    const times = (this._chatTimes.get(acc.id) || []).filter((t) => now - t < CHAT_RULES.burstWindowMs);
    if (times.length && now - times[times.length - 1] < CHAT_RULES.minGapMs) return { ok: false, reason: 'too_fast' };
    if (times.length >= CHAT_RULES.burst) return { ok: false, reason: 'too_fast' };
    times.push(now);
    this._chatTimes.set(acc.id, times);
    c.chat = arr(c.chat);
    c.chatSeq = (Number.isFinite(c.chatSeq) ? c.chatSeq : c.chat.reduce((m, x) => Math.max(m, x.id), 0)) + 1;
    const msg = { id: c.chatSeq, t: now, pid: publicId(acc), by: acc.id, name: nameOf(acc), text: body };
    if (q) msg.quick = q;
    c.chat.push(msg);
    if (c.chat.length > CHAT_RULES.keep) c.chat.splice(0, c.chat.length - CHAT_RULES.keep);
    this._dirty();
    // eslint-disable-next-line no-unused-vars
    const { by, ...pubMsg } = msg; // `by` kasıtlı atılır (istemciye gönderilmez)
    return { ok: true, message: pubMsg };
  }

  // ---- KLAN İLERLEMESİ (Revizyon 95): klan puanı, seviye, haftalık görev + sandık, sıralama. Kurallar: server/clanProgress.js
  /** Sayılan maçın KP'sini klana işler. Klansız hesap ya da özel / eğitim maçı için çağrılmaz (server.js). */
  awardMatch(acc, sample, now = Date.now()) {
    const c = this.of(acc);
    if (!c) return null;
    const res = CP.awardMatch(c, acc, sample, now);
    if (res.kp > 0) { this.store._markDirty(); this._dirty(); }
    return res;
  }

  /** Aynı klandan, aynı lobiden (partyId) odadaki üyeler birlikte oynadı mı? Ölçüt: aynı klan kaydı. */
  sameClan(a, b) {
    const ca = this.of(a);
    return !!(ca && ca === this.of(b));
  }

  weekView(acc, now = Date.now()) {
    const c = this.of(acc);
    if (!c) return { ok: false, reason: 'not_in_clan' };
    const w0 = c.wk ? c.wk.w : null;
    const res = CP.weekView(c, acc, now);
    if (!c.wk || c.wk.w !== w0) this._dirty(); // hafta yenilendi: kayıt değişti
    return res;
  }

  claim(acc, now = Date.now()) {
    const c = this.of(acc);
    if (!c) return { ok: false, reason: 'not_in_clan' };
    const res = CP.claimChests(this.store, c, acc, now);
    if (res.ok) this._dirty();
    return res;
  }

  ranking(acc, q = {}, now = Date.now()) {
    const c = this.of(acc);
    const scope = q && q.scope === 'prev' ? 'prev' : 'week';
    const league = Number.isInteger(q && q.league) ? q.league : -1;
    const res = CP.rankingView([...this.clans.values()], c ? c.id : null, { scope, league }, now, (cl) => ({ type: cl.type, country: (() => { const l = this.store.get(cl.leaderId); return l ? countryOf(l) : null; })() }));
    return res;
  }

  memberIds(acc) {
    const c = this.of(acc);
    return c ? new Set(Object.keys(c.members)) : new Set();
  }
}
