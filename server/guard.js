// =====================================================================
// VANTAGE: World PvP - server/guard.js
// GÜVENLİK KATMANI (Revizyon 22, 1. Aşama): hesap açma sınırı + hız sınırları.
//
//   - getClientIp / normalizeIp : proxy arkasında (Render vb.) gerçek istemci IP'sini bulur.
//       IPv6 adresleri /64 ön ekine indirilir (kullanıcıya verilen blok, tek adres gibi sayılır).
//   - IpAccountGuard : IP başına 24 saatte en çok N yeni hesap + art arda yanlış kimlik doğrulama
//       engeli. IP'ler ham halde SAKLANMAZ: tuzlu SHA-256 özeti tutulur. Küçük bir JSON dosyasına
//       yazılır (sunucu yeniden başlayınca sınır sıfırlanmasın).
//   - RateLimiter : anahtar başına sabit pencereli hız sınırı (bağlantı / hesap / IP).
//
// IP bilinmiyorsa (null) IP sınırı uygulanmaz (yanlış kişiyi engellemektense açık kalır). Özel / loopback /
// link-local adresler de "bilinmeyen" sayılır: yerelde, Codespaces'te veya proxy sayısı yanlış girildiğinde
// herkes aynı iç adresle göründüğü için sınır tüm oyunculara birlikte uygulanmasın.
// Saf Node: Phaser / DOM yok.
// =====================================================================
import fs from 'fs';
import path from 'path';
import { createHash, randomBytes } from 'crypto';

const HOUR = 3600 * 1000;

export const GUARD = Object.freeze({
  accountsPerIpPerDay: 5,            // IP başına 24 saatte yeni hesap (0 = sınır kapalı)
  accountWindowMs: 24 * HOUR,
  failedAuthLimit: 30,               // 10 dakikada yanlış kimlik doğrulama (cömert: operatör NAT'ında aynı IP'yi çok kişi paylaşır)
  failedAuthWindowMs: 10 * 60 * 1000,
  failedAuthBanMs: 5 * 60 * 1000,    // sınır aşılınca kimlik doğrulama bu süre kapanır
  floodEventsPerSecond: 80,          // bağlantı başına her tür olay (üstü: bağlantı kesilir)
  maxHttpBufferBytes: 100_000,       // Socket.io paket üst sınırı (varsayılan 1 MB)
});

// ---------------------------------------------------------------------
// IP BULMA
// ---------------------------------------------------------------------
function expandIpv6(raw) {
  const ip = raw.split('%')[0].replace(/^\[|\]$/g, '');
  const dbl = ip.split('::');
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(':') : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(':') : [];
  let groups;
  if (dbl.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 0) return null;
    groups = [...head, ...Array(fill).fill('0'), ...tail];
  } else {
    groups = head;
  }
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.padStart(4, '0'));
}

/** IP'yi karşılaştırılabilir anahtara çevirir. IPv4-eşlemeli IPv6 -> IPv4; IPv6 -> /64. Geçersizse null. */
export function normalizeIp(raw) {
  if (typeof raw !== 'string') return null;
  let ip = raw.trim().toLowerCase();
  if (!ip || ip.length > 64) return null;
  if (ip.startsWith('::ffff:') && ip.includes('.')) ip = ip.slice(7);
  if (ip.includes(':')) {
    const groups = expandIpv6(ip);
    if (!groups) return null;
    return `${groups.slice(0, 4).join(':')}::/64`;
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  return ip;
}

/**
 * Genel internette istemci adresi OLAMAYACAK adresler (loopback, özel ağ, link-local, CGNAT, belirsiz).
 * normalizeIp çıktısını (IPv4 veya IPv6 /64 anahtarı) alır.
 */
export function isNonPublicIp(key) {
  if (typeof key !== 'string') return true;
  if (key.includes(':')) {
    const first = parseInt(key.split(':')[0], 16);
    if (key.startsWith('0000:0000:0000:0000')) return true;          // ::  ve ::1
    if (first >= 0xfc00 && first <= 0xfdff) return true;             // fc00::/7  benzersiz yerel
    if (first >= 0xfe80 && first <= 0xfebf) return true;             // fe80::/10 link-local
    return false;
  }
  const [a, b] = key.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||                            // CGNAT
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);
}

/**
 * Bağlantının istemci IP'si. hops = önümüzdeki güvenilir proxy sayısı (0: proxy yok, doğrudan bağlantı).
 * X-Forwarded-For listesinin SONUNDAN hops. girdi alınır (soldaki girdileri istemci uydurabilir).
 * Sonuç genel internette geçerli bir adres değilse (özel / loopback / geçersiz) null döner: sınır uygulanmaz.
 */
export function getClientIp(socket, hops = 0) {
  const hs = socket && socket.handshake;
  if (!hs) return null;
  const publicOrNull = (ip) => (ip && !isNonPublicIp(ip) ? ip : null);
  if (hops > 0 && hs.headers && typeof hs.headers['x-forwarded-for'] === 'string') {
    const parts = hs.headers['x-forwarded-for'].split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      const ip = normalizeIp(parts[Math.max(0, parts.length - hops)]);
      if (ip) return publicOrNull(ip);
    }
  }
  return publicOrNull(normalizeIp(hs.address));
}

// ---------------------------------------------------------------------
// HIZ SINIRLAYICI
// ---------------------------------------------------------------------
export class RateLimiter {
  constructor() {
    /** @type {Map<string,{start:number,n:number,windowMs:number}>} */
    this.entries = new Map();
  }

  /** Bu çağrıyı sayar. İzin varsa true, sınır aşıldıysa false. */
  hit(key, max, windowMs, now = Date.now()) {
    const e = this.entries.get(key);
    if (!e || now - e.start >= windowMs) {
      this.entries.set(key, { start: now, n: 1, windowMs });
      return max >= 1;
    }
    e.n++;
    return e.n <= max;
  }

  /** Süresi dolan kayıtları siler (bellek sızıntısı olmasın). */
  sweep(now = Date.now()) {
    for (const [k, e] of this.entries) if (now - e.start >= e.windowMs) this.entries.delete(k);
  }

  get size() { return this.entries.size; }
}

// ---------------------------------------------------------------------
// IP BAŞINA HESAP SINIRI + KİMLİK DOĞRULAMA ENGELİ
// ---------------------------------------------------------------------
export class IpAccountGuard {
  /**
   * @param {{limit?:number, windowMs?:number, filePath?:string|null, salt?:string, saveDelayMs?:number}} [opts]
   *   limit 0 = hesap sınırı kapalı. filePath null = yalnızca bellek.
   */
  constructor(opts = {}) {
    this.limit = opts.limit ?? GUARD.accountsPerIpPerDay;
    this.windowMs = opts.windowMs ?? GUARD.accountWindowMs;
    this.filePath = opts.filePath || null;
    this.saveDelayMs = opts.saveDelayMs ?? 4000;
    this.salt = opts.salt || null;
    /** @type {Map<string,{creates:number[], fails:number[], banUntil:number}>} */
    this.entries = new Map();
    this._timer = null;
    this._dirty = false;
    if (this.filePath) this._load();
    if (!this.salt) this.salt = randomBytes(16).toString('hex');
  }

  /** IP'nin tuzlu özeti (ham IP hiçbir yerde saklanmaz). */
  key(ip) {
    return createHash('sha256').update(`${this.salt}|${ip}`).digest('hex').slice(0, 32);
  }

  _entry(ip, create = false) {
    const k = this.key(ip);
    let e = this.entries.get(k);
    if (!e && create) {
      e = { creates: [], fails: [], banUntil: 0 };
      this.entries.set(k, e);
    }
    return e || null;
  }

  /** Yeni hesap açılabilir mi? (IP bilinmiyorsa her zaman evet) */
  canCreate(ip, now = Date.now()) {
    if (!ip || !(this.limit > 0)) return { ok: true, left: Infinity };
    const e = this._entry(ip);
    const recent = e ? e.creates.filter((t) => now - t < this.windowMs).length : 0;
    return { ok: recent < this.limit, left: Math.max(0, this.limit - recent) };
  }

  /** Hesap açıldı: sayaca işle. */
  recordCreate(ip, now = Date.now()) {
    if (!ip) return;
    const e = this._entry(ip, true);
    e.creates = e.creates.filter((t) => now - t < this.windowMs);
    e.creates.push(now);
    this._markDirty();
  }

  /** Kimlik doğrulama bu IP'den şu an engelli mi? */
  isAuthBlocked(ip, now = Date.now()) {
    if (!ip) return false;
    const e = this._entry(ip);
    return !!e && e.banUntil > now;
  }

  /** Yanlış kimlik doğrulama: sınır aşılırsa IP geçici engellenir. Engel başladıysa true. */
  recordAuthFail(ip, now = Date.now(), { limit = GUARD.failedAuthLimit, windowMs = GUARD.failedAuthWindowMs, banMs = GUARD.failedAuthBanMs } = {}) {
    if (!ip) return false;
    const e = this._entry(ip, true);
    e.fails = e.fails.filter((t) => now - t < windowMs);
    e.fails.push(now);
    let banned = false;
    if (e.fails.length >= limit) {
      e.banUntil = now + banMs;
      e.fails = [];
      banned = true;
    }
    this._markDirty();
    return banned;
  }

  /** Eski kayıtları temizler. */
  sweep(now = Date.now()) {
    for (const [k, e] of this.entries) {
      e.creates = e.creates.filter((t) => now - t < this.windowMs);
      e.fails = e.fails.filter((t) => now - t < GUARD.failedAuthWindowMs);
      if (e.creates.length === 0 && e.fails.length === 0 && e.banUntil <= now) this.entries.delete(k);
    }
  }

  // ----- kalıcılık -----
  _load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (data && typeof data.salt === 'string' && !this.salt) this.salt = data.salt;
      if (data && data.entries && typeof data.entries === 'object') {
        for (const [k, e] of Object.entries(data.entries)) {
          this.entries.set(k, {
            creates: Array.isArray(e.creates) ? e.creates.filter(Number.isFinite) : [],
            fails: Array.isArray(e.fails) ? e.fails.filter(Number.isFinite) : [],
            banUntil: Number.isFinite(e.banUntil) ? e.banUntil : 0,
          });
        }
      }
      this.sweep();
    } catch (err) {
      if (!err || err.code !== 'ENOENT') console.warn('[guard] ip dosyası okunamadı, boş başlıyor:', err && err.message);
    }
  }

  _markDirty() {
    this._dirty = true;
    if (!this.filePath || this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, this.saveDelayMs);
    if (this._timer.unref) this._timer.unref();
  }

  /** Dosyaya atomik yazar (geçici dosya + rename). */
  flush() {
    if (!this.filePath || !this._dirty) return;
    this._dirty = false;
    try {
      this.sweep();
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, salt: this.salt, entries: Object.fromEntries(this.entries) }));
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[guard] ip dosyası yazılamadı:', err && err.message);
    }
  }
}
