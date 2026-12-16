// =====================================================================
// VANTAGE: World PvP - server/party.js
// LOBİ / BİRLİKTE OYUN (Revizyon 94). Saf Node: Phaser / DOM / socket YOK; bağımlılıklar `deps` ile enjekte edilir (test edilebilir).
//
//   Lobi         : lider kurar, arkadaşlarını davet eder (ya da 5 haneli kodla girilir). Mod: HIZLI (en çok 10) / DERECELİ (en çok 5)
//                  / ÖZEL MAÇ (kurucu kapasiteyi ve yapay zekâ doldurmasını ayarlar; XP, LP ve klan puanı YOK).
//   Hazır onayı  : lider BAŞLAT'a basınca herkes hazırsa maç hemen kurulur; değilse 30 sn'lik hazır onayı penceresi açılır.
//   Atomik giriş : başlatılınca sunucu odada üyeler için yer AYIRIR (rezervasyon); üyeler aynı odaya birlikte girer.
//   Dereceli     : tüm üyelerde Dereceli açık olmalı; lig farkı en çok 3 kademe. Grupla kazanılan LP kesilir (kişi başı %5, en çok %20).
//   Otomatik ittifak YOK: lobi arkadaşlığı maçta hiçbir avantaj vermez; doğuş normaldir (rastgele).
//
// Tüm kurallar SUNUCUDA; istemci yalnızca gösterir. Her işlem { ok, reason?, touched:[hesapId...] } döner: `touched`,
// görünümü değişen hesaplardır (sunucu bunlara PARTY_STATE yollar).
// =====================================================================
import { PARTY_RULES, getRankedInfo } from '../js/config.js';

const R = PARTY_RULES;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O, 1/I yok
const MODES = Object.freeze(['casual', 'ranked', 'custom']);

/** Hızlı maç XP'sine grup bonusu: aynı odada en az 2 lobi üyesi varsa %10. */
export function partyXp(xp, mates) {
  if (!(mates >= 2) || !(xp > 0)) return xp;
  return Math.round(xp * (1 + R.casualXpBonus));
}

/** Dereceli grup kesintisi (0..lpCutMax): kişi başı %5, en çok %20. */
export function partyLpCut(mates) {
  if (!(mates >= 2)) return 0;
  return Math.min(R.lpCutMax, R.lpCutPerMate * (mates - 1));
}

/** Yalnızca KAZANÇ kesilir (en az 1 LP kalır); kayıp aynı kalır. */
export function applyPartyLp(delta, mates) {
  if (!(delta > 0)) return delta;
  const cut = partyLpCut(mates);
  if (cut <= 0) return delta;
  return Math.max(1, Math.floor(delta * (1 - cut)));
}

export class PartyStore {
  /**
   * deps: {
   *   info(accId)           -> { pid, name, rankIndex, lp, ranked:boolean, tutorialDue:boolean } | null
   *   isOnline(accId)       -> boolean
   *   inRoom(accId)         -> boolean   (bir lobide / maçta mı)
   *   areFriends(a, b)      -> boolean
   *   blocked(a, b)         -> boolean
   *   now()                 -> ms (test için ezilebilir)
   *   rand()                -> [0,1)
   * }
   */
  constructor(deps = {}) {
    this.d = deps;
    this.parties = new Map();   // partyId -> party
    this.byAcc = new Map();     // hesapId -> partyId
    this.codes = new Map();     // kod -> partyId
    this.invites = new Map();   // `${partyId}|${toId}` -> { partyId, from, to, expiresAt }
    this._seq = 0;
  }

  _now() { return typeof this.d.now === 'function' ? this.d.now() : Date.now(); }
  _rand() { return typeof this.d.rand === 'function' ? this.d.rand() : Math.random(); }
  _info(id) { return this.d.info ? this.d.info(id) : null; }

  // ------------------------------------------------------------ sorgular
  partyOf(accId) { const id = this.byAcc.get(accId); return id ? this.parties.get(id) || null : null; }
  byId(partyId) { return this.parties.get(partyId) || null; }
  membersOf(partyId) { const p = this.parties.get(partyId); return p ? [...p.members.keys()] : []; }

  capOf(p, mode = p.mode) {
    if (mode === 'ranked') return R.rankedMax;
    if (mode === 'custom') return p.custom.capacity;
    return R.casualMax;
  }

  _pending(p) {
    let n = 0;
    const now = this._now();
    for (const iv of this.invites.values()) if (iv.partyId === p.id && iv.expiresAt > now) n++;
    return n;
  }

  _pendingFor(toId) {
    let n = 0;
    const now = this._now();
    for (const iv of this.invites.values()) if (iv.to === toId && iv.expiresAt > now) n++;
    return n;
  }

  /** Dereceli lig farkı: üyelerin kademe indeksleri arasındaki en büyük fark. */
  tierSpan(accIds) {
    let lo = Infinity; let hi = -Infinity;
    for (const id of accIds) {
      const i = this._info(id);
      if (!i) continue;
      const idx = getRankedInfo(i.lp || 0).index;
      if (idx < lo) lo = idx;
      if (idx > hi) hi = idx;
    }
    return hi < lo ? 0 : hi - lo;
  }

  _fail(reason, extra = {}) { return { ok: false, reason, touched: [], ...extra }; }
  _ok(touched, extra = {}) { return { ok: true, touched: [...new Set(touched)], ...extra }; }

  _event(p, code, name) { p.evt = { code, name: name || '', at: this._now() }; }

  // ------------------------------------------------------------ kurma / katılma
  create(accId) {
    if (this.byAcc.has(accId)) return this._fail('already_in_party');
    const i = this._info(accId);
    if (!i) return this._fail('not_found');
    if (i.tutorialDue) return this._fail('tutorial_pending');
    if (this.d.inRoom && this.d.inRoom(accId)) return this._fail('in_match');
    let code = '';
    do {
      code = '';
      for (let k = 0; k < R.codeLength; k++) code += CODE_ALPHABET[Math.floor(this._rand() * CODE_ALPHABET.length)];
    } while (this.codes.has(code));
    const id = `party_${++this._seq}_${Math.floor(this._rand() * 1e6).toString(36)}`;
    const p = {
      id, code, leaderId: accId, mode: 'casual', state: 'idle',
      members: new Map([[accId, { ready: false, joinedAt: this._now(), offlineSince: 0 }]]),
      custom: { capacity: R.customDefault, ai: 'full' },
      readyUntil: 0, expected: null, roomId: null, reserveUntil: 0, evt: null,
    };
    this.parties.set(id, p);
    this.byAcc.set(accId, id);
    this.codes.set(code, id);
    return this._ok([accId]);
  }

  invite(fromId, toId) {
    const p = this.partyOf(fromId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== fromId) return this._fail('not_leader');
    if (fromId === toId) return this._fail('self');
    if (p.state === 'go') return this._fail('starting');
    if (this.byAcc.has(toId)) return this._fail('target_in_party');
    const t = this._info(toId);
    if (!t) return this._fail('not_found');
    if (this.d.areFriends && !this.d.areFriends(fromId, toId)) return this._fail('not_friend');
    if (this.d.blocked && this.d.blocked(fromId, toId)) return this._fail('blocked');
    if (this.d.isOnline && !this.d.isOnline(toId)) return this._fail('offline');
    if (this.d.inRoom && this.d.inRoom(toId)) return this._fail('busy');
    if (t.tutorialDue) return this._fail('target_tutorial');
    if (p.mode === 'ranked' && !t.ranked) return this._fail('ranked_locked', { names: [t.name] });
    const key = `${p.id}|${toId}`;
    const now = this._now();
    const had = this.invites.get(key);
    if (!had || had.expiresAt <= now) {
      if (p.members.size + this._pending(p) >= this.capOf(p)) return this._fail('party_full');
      if (this._pendingFor(toId) >= R.maxPendingInvites) return this._fail('target_busy');
    }
    this.invites.set(key, { partyId: p.id, from: fromId, to: toId, expiresAt: now + R.inviteTtlMs });
    return this._ok([toId, ...p.members.keys()]);
  }

  respond(accId, partyId, accept) {
    const key = `${partyId}|${accId}`;
    const iv = this.invites.get(key);
    if (!iv) return this._fail('no_invite');
    this.invites.delete(key);
    const p = this.parties.get(partyId);
    if (!p) return { ok: false, reason: 'no_invite', touched: [accId] };
    if (iv.expiresAt <= this._now()) return { ok: false, reason: 'expired', touched: [accId] };
    if (!accept) return this._ok([accId, ...p.members.keys()]);
    return this._join(p, accId);
  }

  joinCode(accId, code) {
    const c = String(code || '').trim().toUpperCase();
    const pid = this.codes.get(c);
    const p = pid ? this.parties.get(pid) : null;
    if (!p) return this._fail('bad_code');
    if (this.d.blocked && this.d.blocked(accId, p.leaderId)) return this._fail('blocked');
    return this._join(p, accId);
  }

  _join(p, accId) {
    if (this.byAcc.has(accId)) return this._fail('already_in_party');
    if (p.state === 'go') return this._fail('starting');
    const i = this._info(accId);
    if (!i) return this._fail('not_found');
    if (i.tutorialDue) return this._fail('tutorial_pending');
    if (this.d.inRoom && this.d.inRoom(accId)) return this._fail('busy');
    if (p.members.size >= this.capOf(p)) return this._fail('party_full');
    if (p.mode === 'ranked') {
      if (!i.ranked) return this._fail('ranked_locked', { names: [i.name] });
      if (this.tierSpan([...p.members.keys(), accId]) > R.rankedTierGap) return this._fail('tier_gap');
    }
    p.members.set(accId, { ready: false, joinedAt: this._now(), offlineSince: 0 });
    this.byAcc.set(accId, p.id);
    for (const [k, iv] of [...this.invites]) if (iv.to === accId) this.invites.delete(k);
    this._event(p, 'joined', i.name);
    return this._ok([...p.members.keys()]);
  }

  // ------------------------------------------------------------ ayrılma / yönetim
  leave(accId) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    return this._remove(p, accId, 'left');
  }

  _remove(p, accId, code) {
    const i = this._info(accId);
    const before = [...p.members.keys()];
    p.members.delete(accId);
    this.byAcc.delete(accId);
    if (p.expected) p.expected.delete(accId);
    if (p.members.size === 0) {
      this.parties.delete(p.id);
      this.codes.delete(p.code);
      for (const [k, iv] of [...this.invites]) if (iv.partyId === p.id) { before.push(iv.to); this.invites.delete(k); }
      return this._ok(before, { disbanded: true });
    }
    if (p.leaderId === accId) {
      let best = null;
      for (const [id, m] of p.members) if (!best || m.joinedAt < best.m.joinedAt) best = { id, m };
      p.leaderId = best.id;
      const li = this._info(best.id);
      this._event(p, 'leader', li ? li.name : '');
    } else {
      this._event(p, code, i ? i.name : '');
    }
    if (p.state === 'check') { p.state = 'idle'; p.readyUntil = 0; } // kadro değişti: hazır onayı iptal (sessizce başlamaz)
    if (p.state === 'go' && p.expected && p.expected.size === 0) this._settleGo(p);
    return this._ok(before);
  }

  kick(accId, targetId) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== accId) return this._fail('not_leader');
    if (targetId === accId || !p.members.has(targetId)) return this._fail('not_member');
    return this._remove(p, targetId, 'kicked');
  }

  makeLeader(accId, targetId) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== accId) return this._fail('not_leader');
    if (targetId === accId || !p.members.has(targetId)) return this._fail('not_member');
    p.leaderId = targetId;
    for (const m of p.members.values()) m.ready = false;
    if (p.state === 'check') { p.state = 'idle'; p.readyUntil = 0; }
    const ti = this._info(targetId);
    this._event(p, 'leader', ti ? ti.name : '');
    return this._ok([...p.members.keys()]);
  }

  setMode(accId, mode) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== accId) return this._fail('not_leader');
    if (!MODES.includes(mode)) return this._fail('bad_mode');
    if (p.state === 'go') return this._fail('starting');
    if (mode === p.mode) return this._ok([]);
    const max = this.capOf(p, mode);
    if (p.members.size > max) return this._fail('too_many', { max, excess: p.members.size - max });
    if (mode === 'ranked') {
      const blocked = [];
      for (const id of p.members.keys()) { const i = this._info(id); if (i && !i.ranked) blocked.push(i.name); }
      if (blocked.length) return this._fail('ranked_locked', { names: blocked });
      if (this.tierSpan([...p.members.keys()]) > R.rankedTierGap) return this._fail('tier_gap');
    }
    p.mode = mode;
    p.state = 'idle'; p.readyUntil = 0;
    for (const m of p.members.values()) m.ready = false;
    return this._ok([...p.members.keys()]);
  }

  setCustom(accId, opts = {}) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== accId) return this._fail('not_leader');
    if (p.mode !== 'custom') return this._fail('bad_mode');
    if (p.state === 'go') return this._fail('starting');
    const cap = opts.capacity === undefined ? p.custom.capacity : Math.floor(Number(opts.capacity));
    const ai = opts.ai === undefined ? p.custom.ai : String(opts.ai);
    if (!Number.isFinite(cap) || cap < R.customMin || cap > R.customMax || cap < p.members.size) return this._fail('bad_custom');
    if (!R.customAi.includes(ai)) return this._fail('bad_custom');
    p.custom = { capacity: cap, ai };
    return this._ok([...p.members.keys()]);
  }

  setReady(accId, ready) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.state === 'go') return this._fail('starting');
    const m = p.members.get(accId);
    m.ready = ready === true;
    if (p.state === 'check') {
      const res = this._tryAllReady(p);
      if (res) return { ...res, touched: [...new Set([...(res.touched || []), ...p.members.keys()])] };
    }
    return this._ok([...p.members.keys()]);
  }

  // ------------------------------------------------------------ başlatma
  /** Başlatma öncesi doğrulama: { reason, names? } | null */
  _validate(p) {
    const offline = []; const busy = []; const tut = []; const lock = [];
    for (const id of p.members.keys()) {
      const i = this._info(id);
      if (!i) { offline.push('?'); continue; }
      if (this.d.isOnline && !this.d.isOnline(id)) offline.push(i.name);
      if (this.d.inRoom && this.d.inRoom(id)) busy.push(i.name);
      if (i.tutorialDue) tut.push(i.name);
      if (p.mode === 'ranked' && !i.ranked) lock.push(i.name);
    }
    if (offline.length) return { reason: 'offline', names: offline };
    if (busy.length) return { reason: 'in_match', names: busy };
    if (tut.length) return { reason: 'tutorial_pending', names: tut };
    if (lock.length) return { reason: 'ranked_locked', names: lock };
    if (p.mode === 'ranked') {
      if (p.members.size > R.rankedMax) return { reason: 'too_many' };
      if (this.tierSpan([...p.members.keys()]) > R.rankedTierGap) return { reason: 'tier_gap' };
    }
    if (p.mode === 'casual' && p.members.size > R.casualMax) return { reason: 'too_many' };
    if (p.mode === 'custom' && p.custom.ai === 'off' && p.members.size < 2) return { reason: 'need_two' };
    return null;
  }

  start(accId) {
    const p = this.partyOf(accId);
    if (!p) return this._fail('not_in_party');
    if (p.leaderId !== accId) return this._fail('not_leader');
    if (p.state === 'go') return this._fail('starting');
    const bad = this._validate(p);
    if (bad) return this._fail(bad.reason, bad.names ? { names: bad.names } : {});
    const need = [...p.members].filter(([id, m]) => id !== p.leaderId && !m.ready);
    if (need.length === 0) return this._launch(p);
    p.state = 'check';
    p.readyUntil = this._now() + R.readyTtlMs;
    this._event(p, 'check', '');
    return this._ok([...p.members.keys()], { state: 'check' });
  }

  _tryAllReady(p) {
    for (const [id, m] of p.members) if (id !== p.leaderId && !m.ready) return null;
    const bad = this._validate(p);
    if (bad) { p.state = 'idle'; p.readyUntil = 0; return this._fail(bad.reason, bad.names ? { names: bad.names } : {}); }
    return this._launch(p);
  }

  _launch(p) {
    p.state = 'go';
    p.readyUntil = 0;
    p.expected = new Set(p.members.keys());
    p.roomId = null;
    p.reserveUntil = this._now() + R.reserveTtlMs;
    for (const m of p.members.values()) m.ready = false;
    this._event(p, 'go', '');
    return this._ok([...p.members.keys()], {
      go: { partyId: p.id, mode: p.mode, custom: p.mode === 'custom' ? { ...p.custom } : null, members: [...p.members.keys()], leaderId: p.leaderId },
    });
  }

  setRoom(partyId, roomId) {
    const p = this.parties.get(partyId);
    if (p) p.roomId = roomId;
  }

  /** Üye lobi odasına girdi (rezervasyon tüketildi). */
  markJoined(accId) {
    const p = this.partyOf(accId);
    if (!p || p.state !== 'go' || !p.expected) return this._ok([]);
    p.expected.delete(accId);
    if (p.expected.size === 0) this._settleGo(p);
    return this._ok([...p.members.keys()]);
  }

  _settleGo(p) {
    p.state = 'idle'; p.expected = null; p.reserveUntil = 0;
  }

  /** Aktif odaya yönlendirme geçerli mi: üye bu lobiye girmek üzere mi? */
  routeFor(accId, partyId) {
    const p = this.parties.get(partyId);
    if (!p || p.state !== 'go' || !p.expected || !p.expected.has(accId) || !p.roomId) return null;
    return { roomId: p.roomId, mode: p.mode, custom: p.mode === 'custom' ? { ...p.custom } : null, members: [...p.members.keys()] };
  }

  // ------------------------------------------------------------ çevrimiçi durumu / zaman
  setOnline(accId, online) {
    const p = this.partyOf(accId);
    if (!p) return this._ok([]);
    const m = p.members.get(accId);
    const off = online ? 0 : (m.offlineSince || this._now());
    if (m.offlineSince === off) return this._ok([]);
    m.offlineSince = off;
    return this._ok([...p.members.keys()]);
  }

  /** Süresi dolanları işler. @returns {{touched:string[], releases:{partyId:string, roomId:string|null}[]}} */
  tick() {
    const now = this._now();
    const touched = new Set();
    const releases = [];
    for (const [k, iv] of [...this.invites]) {
      if (iv.expiresAt > now) continue;
      this.invites.delete(k);
      touched.add(iv.to);
      const p = this.parties.get(iv.partyId);
      if (p) for (const id of p.members.keys()) touched.add(id);
    }
    for (const p of [...this.parties.values()]) {
      if (!this.parties.has(p.id)) continue;
      if (p.state === 'check' && now > p.readyUntil) {
        p.state = 'idle'; p.readyUntil = 0;
        this._event(p, 'ready_timeout', '');
        for (const id of p.members.keys()) touched.add(id);
      }
      if (p.state === 'go' && now > p.reserveUntil) {
        releases.push({ partyId: p.id, roomId: p.roomId });
        this._settleGo(p);
        for (const id of p.members.keys()) touched.add(id);
      }
      for (const [id, m] of [...p.members]) {
        if (m.offlineSince && now - m.offlineSince > R.offlineGraceMs) {
          const r = this._remove(p, id, 'left');
          for (const t of r.touched) touched.add(t);
          touched.add(id);
          if (r.disbanded) break;
        }
      }
    }
    return { touched: [...touched], releases };
  }

  // ------------------------------------------------------------ görünüm
  viewFor(accId) {
    const now = this._now();
    const p = this.partyOf(accId);
    const invites = [];
    for (const iv of this.invites.values()) {
      if (iv.to !== accId || iv.expiresAt <= now) continue;
      const q = this.parties.get(iv.partyId);
      const fi = this._info(iv.from);
      if (!q || !fi) continue;
      invites.push({ partyId: q.id, fromName: fi.name, fromRankIndex: fi.rankIndex, mode: q.mode, members: q.members.size, cap: this.capOf(q), expiresAt: iv.expiresAt });
    }
    if (!p) return { party: null, invites };
    const me = this._info(accId);
    const members = [];
    for (const [id, m] of p.members) {
      const i = this._info(id);
      if (!i) continue;
      members.push({
        pid: i.pid, name: i.name, rankIndex: i.rankIndex, lp: i.lp || 0, ranked: !!i.ranked,
        ready: id === p.leaderId ? true : m.ready, leader: id === p.leaderId, online: !m.offlineSince, you: id === accId,
      });
    }
    members.sort((a, b) => (b.leader - a.leader) || a.name.localeCompare(b.name));
    const pending = [];
    for (const iv of this.invites.values()) {
      if (iv.partyId !== p.id || iv.expiresAt <= now) continue;
      const ti = this._info(iv.to);
      if (ti) pending.push({ pid: ti.pid, name: ti.name });
    }
    return {
      party: {
        id: p.id, code: p.code, mode: p.mode, state: p.state, cap: this.capOf(p), you: me ? me.pid : null,
        leader: p.leaderId === accId, members, pending,
        custom: { ...p.custom },
        checkLeftMs: p.state === 'check' ? Math.max(0, p.readyUntil - now) : 0,
        evt: p.evt && now - p.evt.at < 6000 ? { ...p.evt } : null,
        tierSpan: p.mode === 'ranked' ? this.tierSpan([...p.members.keys()]) : 0,
      },
      invites,
    };
  }
}
