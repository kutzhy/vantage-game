// =====================================================================
// VANTAGE: World PvP - js/systems/Network.js
// Sunucu ile iletişim (Socket.io client).
//
// SUNUCU -> İSTEMCİ (NET_EVENTS, bkz. config.js):
//   lobby:joined     { you:{id,slot,name,color,rankIndex}, roomId, resumeToken?, players, countdown, state }
//   lobby:update     { roomId, state, players[], countdown, maxPlayers }
//   lobby:tick       { countdown }
//   lobby:error      { message }
//   match:start      { roomId, players[], passiveTribeCount, winConquestPercent, startedAt, resumeToken? }
//   world:snapshot   { owner:Uint8Array(22800), building:Uint8Array(22800),
//                      troops:[[owner,troops]...], tribes:[{owner,name,tile}], t }
//   world:delta      { tiles:[tile,owner,...], buildings:[tile,code,...], t }
//   world:stats      { t, troops:[[owner,troops]...], you:{troops,max,gold,growth} }
//   combat:events    Combat.drainEvents() çıktısı (dizi veya { events })
//   match:suddenDeath{ goldMultiplier, soldierMultiplier, permanent }
//   match:end        { winnerId, reason }
//   action:result    { action, ok, reason? }
//   session:resumed / session:rejected
//   account:state    { ok, accountId?, secret?, wallet:{tokens,xp,rankIndex,ownedFlags,...} }
//                    (sunucu cüzdanı; istemci değerleri bununla ezilir)
//
// İSTEMCİ -> SUNUCU:
//   lobby:join {name, rankIndex}, lobby:leave,
//   action:attack {target, percent}, action:naval {portTile, destTile, percent},
//   action:build {tile, building}, action:demolish {tile}, action:alliance {op, other},
//   action:retreat {attackId}, session:resume {roomId, resumeToken}
//
// BAĞLANTI KOPMASI:
//   Socket.io otomatik yeniden bağlanır (sınırsız deneme, kademeli bekleme).
//   Yeniden bağlanınca maçtaysak `session:resume` gönderilir; sunucu
//   `session:resumed` + yeni `world:snapshot` döner. Reddedilirse / 6 sn
//   yanıt gelmezse oturum düşer ve 'sessionLost' olayı yayılır.
//   Uygulama arka plandan dönünce (Capacitor appStateChange / visibilitychange)
//   bağlantı hemen yeniden denenir.
// =====================================================================
import { io } from 'socket.io-client';
import { NET_EVENTS } from '../config.js';
import { Emitter, NET_STATUS } from './Emitter.js';
import { runtime } from '../ui/UiRuntime.js';
import { APP_VERSION } from '../data/legal.js';

export { NET_STATUS };

const RESUME_TIMEOUT_MS = 6000;
const OFFLINE_AFTER_MS = 15000;
/** Ön plana dönüşte canlılık sorgusu (zombi soket): bu sürede hiçbir cevap / paket gelmezse soket zorla yenilenir. */
export const PING_TIMEOUT_MS = 2000;
/** Art arda ön plan olayları (visibilitychange + appStateChange + online) tek sorguya birleşir; bu süre içinde "canlı" sonucu yeniden kullanılır. */
export const PROBE_REUSE_MS = 1500;

const FORWARDED_EVENTS = [
  NET_EVENTS.LOBBY_JOINED,
  NET_EVENTS.LOBBY_UPDATE,
  NET_EVENTS.LOBBY_TICK,
  NET_EVENTS.LOBBY_ERROR,
  NET_EVENTS.MATCH_START,
  NET_EVENTS.MATCH_SUDDEN_DEATH,
  NET_EVENTS.MATCH_END,
  NET_EVENTS.WORLD_SNAPSHOT,
  NET_EVENTS.WORLD_DELTA,
  NET_EVENTS.WORLD_STATS,
  NET_EVENTS.COMBAT_EVENTS,
  NET_EVENTS.ACTION_RESULT,
  NET_EVENTS.EMOTE_SHOW,
  NET_EVENTS.TUTORIAL_PROGRESS,
  NET_EVENTS.TUTORIAL_COMPLETE,
  NET_EVENTS.SESSION_RESUMED,
  NET_EVENTS.SESSION_REJECTED,
  NET_EVENTS.ACCOUNT_STATE,
  NET_EVENTS.PARTY_STATE,
  NET_EVENTS.PARTY_GO,
];

const ACCOUNT_KEY = 'vantage_account_v1';
const REQUEST_TIMEOUT_MS = 8000;
/**
 * Arka plan cüzdan yenilemesi (ekran açılışlarında) için en kısa aralık. Sunucu 'account:hello' için bağlantı başına
 * dakikada 10 istek kabul eder; ekranlar arasında hızlı gezen oyuncu bu sınıra takılıp "çok hızlı" uyarısı görmesin diye
 * istemci en fazla 8 sn'de bir sorar (dakikada en çok 7,5 istek). Satın alma / kuşanma cevapları cüzdanı zaten getirir.
 */
export const REFRESH_MIN_MS = 8000;

function loadAccount() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ACCOUNT_KEY) : null;
    const a = raw ? JSON.parse(raw) : null;
    if (a && typeof a.accountId === 'string' && typeof a.secret === 'string') return a;
  } catch (_) { /* yoksay */ }
  return null;
}

function saveAccount(acc) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (acc) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch (_) { /* yoksay */ }
}

/**
 * Sunucu adresi.
 *  - VITE_SERVER_URL=https://...  : o adres (mobil uygulama için zorunlu).
 *  - VITE_SERVER_URL=same-origin  : sayfanın geldiği adres (Render'da istemci + sunucu TEK serviste olduğunda).
 *  - tanımsız                     : aynı makine, 3000 portu (yerel geliştirme).
 * Sonunda "/" olan adresler temizlenir. env ve win parametreleri testler içindir.
 */
export function resolveServerUrl(env = null, win = null) {
  let e = env;
  if (e === null) {
    try { e = import.meta.env; } catch (_) { e = null; /* Vite dışı ortam */ }
  }
  const w = win || (typeof window !== 'undefined' ? window : null);
  const loc = w && w.location ? w.location : null;
  const raw = e && typeof e.VITE_SERVER_URL === 'string' ? e.VITE_SERVER_URL.trim() : '';
  if (raw === 'same-origin' || raw === 'auto') {
    if (loc && /^https?:$/.test(loc.protocol) && loc.host) return `${loc.protocol}//${loc.host}`;
    return 'http://localhost:3000';
  }
  if (raw) return raw.replace(/\/+$/, '');
  if (loc && loc.hostname) {
    const proto = loc.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${loc.hostname}:3000`;
  }
  return 'http://localhost:3000';
}

export class Network extends Emitter {
  constructor(options = {}) {
    super();
    this.url = options.url || resolveServerUrl();
    this.socket = null;
    this.status = NET_STATUS.IDLE;

    this.hasConnected = false;
    this.attempt = 0;
    this.lastError = '';  // son bağlantı hatası iletisi (tanı)
    this.lastDrop = '';   // son kopma sebebi (tanı)

    // Oturum bilgisi (yeniden bağlanma için)
    this.you = null;
    this.roomId = null;
    this.resumeToken = null;
    this.inMatch = false;
    this.inLobby = false;          // gerçekten bir lobide bekliyoruz (maç başlamadı, menüye dönülmedi)
    this.lastJoin = null;
    this._pendingJoin = false;
    this._leavePending = false;    // 'lobby:leave' soket kopukken gönderilemedi: bağlanınca yeniden gönderilir
    this.account = loadAccount(); // { accountId, secret } — sunucu hesabı kimliği
    // Giriş ekranı (Revizyon 34): hesap kimliği yokken sunucuya BAĞLANMAK otomatik misafir hesap AÇMAZ;
    // oyuncu "Misafir Oyna" (startGuest) ya da "Hesabı Bağla" (setAccount) diyene kadar beklenir.
    this.deferGuestHello = options.deferGuestHello === true && !this.account;
    this._lastHelloAt = -Infinity; // son 'account:hello' zamanı (ms); yenileme kısmasında kullanılır
    this._refreshTimer = null;     // kısılan yenilemenin tek bekleyen isteği

    this._resumeTimer = null;
    this._offlineTimer = null;
    this._lifecycleBound = false;
    this._probing = null;        // süren canlılık sorgusu (Promise) — tek seferde bir tane
    this._lastAliveAt = -Infinity; // son "canlı" kanıtı (ack ya da herhangi bir sunucu paketi), ms
    this._lastRxAt = -Infinity;  // sunucudan gelen son paket zamanı (ms)
    this._forcedReconnect = false; // zombi soket yüzünden bilerek yenileniyoruz (disconnect 'io client disconnect' ama niyetli DEĞİL)
  }

  // -------------------------------------------------------------------
  // BAĞLANTI
  // -------------------------------------------------------------------
  connect() {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    this._setStatus(NET_STATUS.CONNECTING);

    const socket = io(this.url, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.3,
      timeout: 8000,
    });
    this.socket = socket;
    this._bind(socket);
    this._watchAppLifecycle();
  }

  disconnect() {
    this._clearTimers();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.hasConnected = false;
    this.roomId = null;
    this.resumeToken = null;
    this.inMatch = false;
    this.inLobby = false;
    this._setStatus(NET_STATUS.IDLE);
  }

  get connected() {
    return !!(this.socket && this.socket.connected);
  }

  _bind(socket) {
    // Sunucudan gelen HER paket (olay, ack, Socket.io ping'i) bağlantının canlı olduğunun kanıtıdır
    if (typeof socket.onAny === 'function') socket.onAny(() => { this._lastRxAt = Date.now(); });
    if (socket.io && typeof socket.io.on === 'function') socket.io.on('ping', () => { this._lastRxAt = Date.now(); });
    socket.on('connect', () => this._onConnect());
    socket.on('disconnect', (reason) => this._onDisconnect(reason));
    socket.on('connect_error', (err) => {
      this.lastError = (err && err.message) ? String(err.message) : 'bağlantı hatası';
      this.emit('error', err);
      this._setStatus(this.hasConnected ? NET_STATUS.RECONNECTING : NET_STATUS.CONNECTING);
      this._armOfflineTimer();
    });

    // Yeniden bağlanma denemeleri (Manager olayları)
    socket.io.on('reconnect_attempt', (n) => {
      this.attempt = n;
      this._setStatus(NET_STATUS.RECONNECTING);
      this.emit('reconnectAttempt', n);
    });

    for (const evt of FORWARDED_EVENTS) {
      socket.on(evt, (payload) => {
        this._onServerEvent(evt, payload);
        this.emit(evt, payload);
      });
    }
  }

  _onConnect() {
    const isReconnect = this.hasConnected;
    this.hasConnected = true;
    this.attempt = 0;
    this.lastError = '';
    this._clearOfflineTimer();

    // Her bağlantıda ÖNCE hesabı doğrula (sunucu cüzdanı); diğer her şey bundan sonra.
    this._sendHello();

    // Soket kopukken "AYRIL" denmişti: sunucu hâlâ eski maçı bizim sanıyor, şimdi bildir
    if (this._leavePending) {
      this._leavePending = false;
      this._send(NET_EVENTS.LOBBY_LEAVE, {});
    }

    if (!isReconnect) {
      this._setStatus(NET_STATUS.CONNECTED);
      this.emit('connected', { reconnect: false });
      if (this._pendingJoin && this.lastJoin) {
        this._pendingJoin = false;
        this._send(NET_EVENTS.LOBBY_JOIN, this.lastJoin);
      }
      return;
    }

    // Yeniden bağlandık
    if (this.inMatch && this.roomId && this.resumeToken) {
      this._setStatus(NET_STATUS.RESUMING);
      this._send(NET_EVENTS.SESSION_RESUME, {
        roomId: this.roomId,
        resumeToken: this.resumeToken,
      });
      clearTimeout(this._resumeTimer);
      this._resumeTimer = setTimeout(() => this._dropSession('timeout'), RESUME_TIMEOUT_MS);
    } else {
      this._setStatus(NET_STATUS.CONNECTED);
      // YALNIZCA gerçekten lobide beklerken yeniden gir. Maç bitmiş / menüye dönülmüşse kendiliğinden
      // yeni lobiye GİRİLMEZ (hayalet maç + "Bu hesap zaten bir maçta" kilidi böyle oluşuyordu).
      if (this._pendingJoin && this.lastJoin) {
        // Oyuncu bağlantı yokken "oyna" dedi: şimdi gönder
        this._pendingJoin = false;
        this._send(NET_EVENTS.LOBBY_JOIN, this.lastJoin);
      } else if (this.lastJoin && this.inLobby && !this.inMatch) {
        this._send(NET_EVENTS.LOBBY_JOIN, this.lastJoin);
      }
    }
    this.emit('connected', { reconnect: true });
  }

  _onDisconnect(reason) {
    this.lastDrop = String(reason || '');
    if (reason === 'io client disconnect') {
      if (this._forcedReconnect) {
        // Zombi soket yenilemesi: niyetli bir çıkış DEĞİL, ağ kopması gibi davran (oyun / lobi oturumu korunur, yeniden bağlanınca resume)
        this._forcedReconnect = false;
        this.lastDrop = 'ping zaman aşımı (soket yenilendi)';
        this._setStatus(NET_STATUS.RECONNECTING);
        this._armOfflineTimer();
        this.emit('disconnected', 'ping timeout');
        return;
      }
      this._setStatus(NET_STATUS.IDLE);
      return;
    }
    // Sunucu kopardıysa Socket.io otomatik denemez; biz tetikleriz.
    if (reason === 'io server disconnect' && this.socket) this.socket.connect();
    this._setStatus(NET_STATUS.RECONNECTING);
    this._armOfflineTimer();
    this.emit('disconnected', reason);
  }

  /**
   * Bağlantı sorunu tanısı (Revizyon 37): ekranda "yeniden bağlanılıyor" takılı kaldığında sebebi gösterir.
   * Örn. "deneme 7 • websocket error" (sunucuya ulaşılamıyor), "ping timeout" (sunucu / ağ dondu),
   * "io server disconnect" (sunucu bağlantıyı kopardı). Bağlıyken boş döner.
   */
  diagText() {
    if (this.connected) return '';
    const parts = [];
    if (this.attempt > 0) parts.push(`deneme ${this.attempt}`);
    const why = this.lastError || this.lastDrop;
    if (why) parts.push(why);
    return parts.join(' • ');
  }

  _armOfflineTimer() {
    if (this._offlineTimer) return;
    this._offlineTimer = setTimeout(() => {
      this._offlineTimer = null;
      if (!this.connected) this._setStatus(NET_STATUS.OFFLINE);
    }, OFFLINE_AFTER_MS);
  }

  _clearOfflineTimer() {
    clearTimeout(this._offlineTimer);
    this._offlineTimer = null;
  }

  _clearTimers() {
    this._clearOfflineTimer();
    clearTimeout(this._resumeTimer);
    this._resumeTimer = null;
    clearTimeout(this._refreshTimer);
    this._refreshTimer = null;
  }

  /** Kayıtlı hesap kimliği var mı? */
  get hasAccount() { return !!this.account; }

  /** Misafir olarak başla: sunucudan yeni (misafir) hesap iste. */
  startGuest() {
    this.deferGuestHello = false;
    return this._sendHello();
  }

  /** Bağlanan / geçilen hesabın kimliğini kaydeder ({ accountId, secret }). */
  setAccount(creds) {
    if (!creds || typeof creds.accountId !== 'string' || typeof creds.secret !== 'string') return false;
    this.account = { accountId: creds.accountId, secret: creds.secret };
    saveAccount(this.account);
    this.deferGuestHello = false;
    return true;
  }

  /**
   * Yerel kimliği unutur (çıkış / hesap silme). Sonraki bağlantıda otomatik misafir hesap AÇILMAZ (giriş ekranı beklenir).
   * Sunucu bağı, soket yeniden kurularak da kesilir (account:logout iletilemediyse bile eski hesap soketten çözülür).
   */
  clearAccount() {
    this.account = null;
    saveAccount(null);
    this.deferGuestHello = true;
    this._lastHelloAt = -Infinity;
    clearTimeout(this._refreshTimer);
    this._refreshTimer = null;
  }

  _sendHello() {
    if (!this.account && this.deferGuestHello) return false; // giriş ekranı bekleniyor: hesap açma
    const sent = this._send(NET_EVENTS.ACCOUNT_HELLO, { ...(this.account || {}), clientVersion: APP_VERSION });
    if (sent) this._lastHelloAt = Date.now();
    return sent;
  }

  /**
   * Cevap (ack) bekleyen istek. Bağlı değilse veya süre dolarsa { ok:false, reason }.
   * @returns {Promise<{ok:boolean, reason?:string}>}
   */
  request(event, payload = {}) {
    return new Promise((resolve) => {
      if (!this.socket || !this.socket.connected) {
        resolve({ ok: false, reason: 'offline' });
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; resolve({ ok: false, reason: 'timeout' }); }
      }, REQUEST_TIMEOUT_MS);
      this.socket.emit(event, payload, (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res || { ok: false, reason: 'error' });
      });
    });
  }

  _setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.emit('status', status, { attempt: this.attempt });
  }

  _dropSession(reason) {
    clearTimeout(this._resumeTimer);
    this._resumeTimer = null;
    this.roomId = null;
    this.resumeToken = null;
    this.inMatch = false;
    this.inLobby = false;
    this.lastJoin = null;       // oturum yitti: sonraki yeniden bağlanmada otomatik lobiye girme
    this._pendingJoin = false;
    this._setStatus(this.connected ? NET_STATUS.CONNECTED : NET_STATUS.RECONNECTING);
    this.emit('sessionLost', reason);
  }

  /** Sunucu olayları: oturum durumunu güncelle (iletmeden önce çağrılır). */
  _onServerEvent(evt, payload) {
    switch (evt) {
      case NET_EVENTS.LOBBY_JOINED:
        if (payload) {
          this.you = payload.you || this.you;
          this.roomId = payload.roomId || this.roomId;
          if (payload.resumeToken) this.resumeToken = payload.resumeToken;
          this.inMatch = payload.state === 'playing';
          this.inLobby = !this.inMatch;
        }
        break;
      case NET_EVENTS.LOBBY_ERROR:
        // Giriş reddedildi / oda açılamadı: lobide değiliz, otomatik yeniden giriş yok
        this.inLobby = false;
        this.lastJoin = null;
        this._pendingJoin = false;
        break;
      case NET_EVENTS.MATCH_START:
        this.inLobby = false;
        this.inMatch = true;
        if (payload) {
          if (payload.roomId) this.roomId = payload.roomId;
          if (payload.resumeToken) this.resumeToken = payload.resumeToken;
        }
        break;
      case NET_EVENTS.MATCH_END:
        this.inMatch = false;
        this.inLobby = false;
        this.roomId = null;
        this.resumeToken = null;
        this.lastJoin = null;   // maç bitti: bir sonraki giriş yalnızca oyuncu "oyna" deyince olur
        this._pendingJoin = false;
        break;
      case NET_EVENTS.SESSION_RESUMED:
        clearTimeout(this._resumeTimer);
        this._resumeTimer = null;
        this._setStatus(NET_STATUS.CONNECTED);
        break;
      case NET_EVENTS.SESSION_REJECTED:
        this._dropSession('rejected');
        break;
      case NET_EVENTS.ACCOUNT_STATE:
        if (payload && payload.ok && payload.accountId && payload.secret) {
          this.account = { accountId: payload.accountId, secret: payload.secret };
          saveAccount(this.account);
        } else if (payload && payload.ok === false && payload.reason === 'bad_credentials') {
          // Sunucu hesabı tanımıyor (ör. veri sıfırlandı): yeni hesap iste.
          this.account = null;
          saveAccount(null);
          this._sendHello();
        }
        break;
      default:
        break;
    }
  }

  /** Uygulama ön plana dönünce / ağ gelince bağlantıyı hemen yeniden dene. */
  async _watchAppLifecycle() {
    if (this._lifecycleBound) return;
    this._lifecycleBound = true;

    // Önce soket kopuksa yeniden bağlanmayı dene; "bağlı" görünüyorsa GERÇEKTEN canlı mı diye sunucuya ping at (zombi soket).
    const nudge = () => { this.probe(); };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) nudge();
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', nudge);
      window.addEventListener('pageshow', nudge); // tarayıcı sayfayı önbellekten geri getirince
    }

    try {
      const { App } = await import('@capacitor/app');
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) nudge();
      });
    } catch (_) {
      // Tarayıcıda Capacitor yok; sorun değil.
    }
  }

  /**
   * CANLILIK SORGUSU (Revizyon 40, zombi soket): telefon arka plandan dönünce işletim sistemi bağlantıyı sessizce
   * öldürmüş olabilir; soket "bağlı" görünür ama paket gitmez / gelmez (donmuş harita). Bu işlev:
   *   - soket yoksa hiçbir şey yapmaz ('none');
   *   - soket kopuksa yeniden bağlanmayı başlatır ('reconnecting');
   *   - bağlı görünüyorsa sunucuya 'net:ping' (ack) yollar; PING_TIMEOUT_MS (2 sn) içinde ack GELMEZ ve başka hiçbir
   *     sunucu paketi de gelmezse soketi ZORLA yeniler ('dead'); oyun / lobi oturumu resume ile sürer;
   *   - cevap ya da herhangi bir sunucu paketi gelirse 'alive'.
   * Aynı anda tek sorgu çalışır; art arda çağrılar birleşir, yakın zamanda "canlı" çıkmışsa yeniden sormaz.
   * @returns {Promise<'none'|'reconnecting'|'alive'|'dead'>}
   */
  probe() {
    const s = this.socket;
    if (!s) return Promise.resolve('none');
    if (!s.connected) {
      s.connect();
      return Promise.resolve('reconnecting');
    }
    if (this._probing) return this._probing;
    const now = Date.now();
    if (now - this._lastAliveAt < PROBE_REUSE_MS) return Promise.resolve('alive');

    const startedAt = now;
    this._probing = new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = (result) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this._probing = null;
        if (result === 'alive') this._lastAliveAt = Date.now();
        resolve(result);
      };
      timer = setTimeout(() => {
        // Sorgu süresince başka bir sunucu paketi geldiyse (ör. world:stats) bağlantı canlıdır (eski sunucu ping bilmese de)
        if (this._lastRxAt >= startedAt) { finish('alive'); return; }
        if (this.socket !== s) { finish('none'); return; } // bu arada soket değişti / kapatıldı
        finish('dead');
        this._forceReconnect(s);
      }, PING_TIMEOUT_MS);
      try {
        s.emit(NET_EVENTS.NET_PING, { t: startedAt }, () => finish('alive'));
      } catch (_) {
        finish('dead');
        this._forceReconnect(s);
      }
    });
    return this._probing;
  }

  /** Zombi soketi bırak ve YENİ bir taşıma ile bağlan (Socket.io yeniden bağlanma + resume akışı devralır). */
  _forceReconnect(socket) {
    if (!socket || this.socket !== socket) return;
    this._forcedReconnect = true; // _onDisconnect bunu niyetli çıkış sanmasın
    try {
      socket.disconnect(); // eski (ölü) taşımayı senkron bırakır: 'disconnect' olayı hemen gelir
    } finally {
      this._forcedReconnect = false;
    }
    socket.connect(); // yeni taşıma; 'connect' -> _onConnect -> hello + session:resume
  }

  // -------------------------------------------------------------------
  // GÖNDERİM
  // -------------------------------------------------------------------
  _send(event, payload) {
    if (!this.socket || !this.socket.connected) return false;
    this.socket.emit(event, payload);
    return true;
  }

  joinLobby(payload = {}) {
    this.lastJoin = payload;
    this.inMatch = false;
    if (this.connected) {
      this._pendingJoin = false;
      return this._send(NET_EVENTS.LOBBY_JOIN, payload);
    }
    this._pendingJoin = true; // bağlanınca gönderilecek
    return false;
  }

  /**
   * Hesabı yeniden doğrula ve güncel cüzdanı (Jeton / XP) iste.
   * Son istekten beri REFRESH_MIN_MS dolmadıysa (ve force verilmediyse) şimdi göndermez; süre dolunca TEK bir istek
   * gönderilmek üzere zamanlanır (art arda çağrılar tek isteğe birleşir) ve false döner.
   * @param {boolean} [force] kısmayı atla
   * @returns {boolean} istek şimdi gönderildiyse true
   */
  refreshAccount(force = false) {
    // Veri tasarrufu (Ayarlar): sık hesap yenilemesi 60 sn'ye seyrekleşir
    const minMs = runtime.dataSaver ? Math.max(REFRESH_MIN_MS, 60000) : REFRESH_MIN_MS;
    const wait = minMs - (Date.now() - this._lastHelloAt);
    if (force || wait <= 0) {
      if (this._refreshTimer) { clearTimeout(this._refreshTimer); this._refreshTimer = null; }
      return this._sendHello();
    }
    if (!this._refreshTimer) {
      this._refreshTimer = setTimeout(() => { this._refreshTimer = null; this._sendHello(); }, wait);
    }
    return false;
  }

  leaveLobby() {
    this.lastJoin = null;
    this._pendingJoin = false;
    this.roomId = null;
    this.resumeToken = null;
    this.inMatch = false;
    this.inLobby = false;
    const sent = this._send(NET_EVENTS.LOBBY_LEAVE, {});
    // Soket o an kopuksa mesaj kaybolmasın: bağlanınca (hello'dan sonra) yeniden gönderilir
    this._leavePending = !sent;
    return sent;
  }

  /** tile: cephenin ilerleyeceği hedef karo (-1 / verilmezse her yöne dalga). */
  sendAttack(target, percent, tile = -1) {
    return this._send(NET_EVENTS.ACTION_ATTACK, { target, percent, tile });
  }

  sendNaval(portTile, destTile, percent) {
    return this._send(NET_EVENTS.ACTION_NAVAL, { portTile, destTile, percent });
  }

  /**
   * Savaş gemisi (gümrük) konuşlandır. `portTile` = limanın herhangi bir karosu (eski yol: rıhtıma konur);
   * `stationTile` (Revizyon 41, İNŞA menüsü) = limana yakın seçilen deniz karosu (verilirse liman sunucuda bulunur).
   */
  sendWarship(portTile, stationTile = -1) {
    if (Number.isInteger(stationTile) && stationTile >= 0) return this._send(NET_EVENTS.ACTION_WARSHIP, { stationTile });
    return this._send(NET_EVENTS.ACTION_WARSHIP, { portTile });
  }

  sendBuild(tile, building) {
    return this._send(NET_EVENTS.ACTION_BUILD, { tile, building });
  }

  /** "YIK": kendi yığınından BİR bina kaldır; tile = binanın herhangi bir karosu (Revizyon 27). */
  sendDemolish(tile) {
    return this._send(NET_EVENTS.ACTION_DEMOLISH, { tile });
  }

  /** İnşayı iptal et (id = build:start olayındaki / ack'teki constructionId). Altının %50'si iade edilir. */
  sendCancelBuild(id) {
    return this._send(NET_EVENTS.ACTION_CANCEL_BUILD, { id });
  }

  /** Askeri İşaret gönder (id = js/data/emotes.js). Sunucu: sahiplik + 8 sn bekleme + alıcı süzgeci. */
  sendEmote(id) {
    return this._send(NET_EVENTS.ACTION_EMOTE, { id });
  }

  /** Kameranın gördüğü karo kutusunu bildir (işaret süzgeci için; yalnızca kutu, başka veri yok). */
  sendView(rect) {
    return this._send(NET_EVENTS.VIEW_REPORT, { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 });
  }

  /** op: 'propose' | 'accept' | 'reject' | 'break' */
  sendAlliance(op, other) {
    return this._send(NET_EVENTS.ACTION_ALLIANCE, { op, other });
  }

  /** bomb: 'NAPALM'|'CHEMICAL'|'NUCLEAR'|'HYDROGEN'|'ORBITAL', payWith: 'gold'|'tokens' */
  sendBomb(bomb, tile, payWith) {
    return this._send(NET_EVENTS.ACTION_BOMB, { bomb, tile, payWith });
  }

  sendRetreat(attackId) {
    return this._send(NET_EVENTS.ACTION_RETREAT, { attackId });
  }
}
