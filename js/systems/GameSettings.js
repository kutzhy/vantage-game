// =====================================================================
// VANTAGE: World PvP - js/systems/GameSettings.js
// CİHAZ AYARLARI SERVİSİ (Revizyon 35). Ayarları localStorage'da saklar, değişiklikte olay yayar ve etkin değerleri
// (kalite, FPS, ölçekler) js/ui/UiRuntime.js üzerinden oyunun geri kalanına duyurur.
//
//   get(key) / set(key, value) / patch({...}) / reset()
//   effective()                         : resolveEffective sonucu (kalite + pil + ısı birleşimi)
//   startPlay(now) / stopPlay() / frame(now, ms) : ısı koruması (kare süresi + uzun oyun)
//   attachGame(game)                    : FPS sınırlayıcıyı Phaser döngüsüne takar, ekran açık tutmayı yönetir
//   locks()                             : GÜÇ MODU kilitleri {quality, fpsLimit} (Revizyon 52; null = serbest)
//   Güç modu (powerMode): YÜKSEK PERFORMANS / DENGELİ / PİL TASARRUFU. Mod kullanıcının kalite / FPS seçimini DEĞİŞTİRMEZ, üstüne biner
//   (geri dönünce eski değerler aynen gelir). Pil tasarrufunda müzik AudioManager.setSaver ile kapanır. Eski `batterySaver` anahtarı
//   hâlâ kabul edilir (true -> 'saver', false -> saver ise 'balanced').
//   Olaylar: 'change' ({key, value}) · 'effective' (etkin değerler değişti)
//
// Ses seviyeleri AudioManager'da, titreşim şiddeti Haptics'te SAKLANIR (zaten kalıcılar); burada yalnızca
// başka ayarlarla birlikte değişen kısımlar bağlanır (haptics seviyesi).
// =====================================================================
import { Emitter } from './Emitter.js';
import {
  SETTINGS_DEFAULTS, normalizeSettings, isValidSetting, resolveEffective, powerLocks, FrameLimiter, HeatGovernor,
} from '../data/settings.js';
import { applyRuntime } from '../ui/UiRuntime.js';

const STORAGE_KEY = 'vantage_settings_v1';
const LEGACY_HAPTICS_KEY = 'vantage_haptics_v1'; // Revizyon 80: tek seferlik aktarım sonrası silinir

/** iOS mu? Capacitor platformu ya da UA (iPhone / iPod / iPad; iPadOS masaüstü UA'sı için dokunmatik Mac). */
export function detectIos(nav = {}, win = {}) {
  try {
    const C = win.Capacitor;
    if (C && typeof C.getPlatform === 'function') return C.getPlatform() === 'ios';
    const ua = String(nav.userAgent || '');
    if (/iPhone|iPad|iPod/.test(ua)) return true;
    return /Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1;
  } catch (_) { return false; }
}

function readEnv() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const win = typeof window !== 'undefined' ? window : {};
  return {
    memoryGb: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : undefined,
    cores: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : undefined,
    dpr: win.devicePixelRatio || 1,
    width: win.innerWidth,
    height: win.innerHeight,
    ios: detectIos(nav, win),
  };
}

export class GameSettings extends Emitter {
  /**
   * @param {{storage?:{getItem:Function,setItem:Function}, env?:object, haptics?:{setLevel:Function}, audio?:object}} [opts]
   */
  constructor(opts = {}) {
    super();
    this.storage = opts.storage !== undefined ? opts.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    this.env = opts.env || readEnv();
    this.haptics = opts.haptics || null;
    this.audio = opts.audio || null;
    this.values = { ...SETTINGS_DEFAULTS };
    this.gov = new HeatGovernor();
    this.limiter = new FrameLimiter(60);
    this._eff = null;
    this._game = null;
    this._wake = null;
    this._playing = false;
    this._load();
    this._migrateLegacyHaptics();
    this._recompute(false);
    this._pushHaptics();
  }

  /** Ses yöneticisini sonradan bağla (güç modu = pil tasarrufu müziği kapatır, yalnızca hayati sesler kalır). */
  attachAudio(audio) {
    this.audio = audio || null;
    this._pushAudio();
  }

  _pushAudio() {
    if (this.audio && typeof this.audio.setSaver === 'function') this.audio.setSaver(this.values.powerMode === 'saver');
    // Revizyon 78: ses sayısı sınırı etkin kalite profilinden (güç modu kilidi + ısı koruyucu dahil)
    if (this.audio && typeof this.audio.setVoiceCap === 'function' && this._eff && this._eff.profile) this.audio.setVoiceCap(this._eff.profile.sfxVoices);
  }

  /** Güç modu kilitleri: {quality: 'low'|'high'|null, fpsLimit: number|null}. */
  locks() { return powerLocks(this.values); }

  _pushHaptics() {
    if (this.haptics && this.haptics.setLevel) this.haptics.setLevel(this.values.haptics);
  }

  _load() {
    try {
      const raw = this.storage ? this.storage.getItem(STORAGE_KEY) : null;
      if (raw) this.values = normalizeSettings(JSON.parse(raw));
    } catch (_) { this.values = { ...SETTINGS_DEFAULTS }; }
  }

  /**
   * Revizyon 80: titreşimin eski bağımsız anahtarı ('vantage_haptics_v1') bir kez ayara aktarılır ve silinir.
   * Eski kayıtta titreşim KAPALI ise ayar 'off' olur (kapalı titreşim kullanıcının haberi olmadan açılmaz); açıksa ayar aynen kalır.
   */
  _migrateLegacyHaptics() {
    const st = this.storage;
    if (!st || typeof st.getItem !== 'function') return;
    try {
      const raw = st.getItem(LEGACY_HAPTICS_KEY);
      if (raw === null || raw === undefined) return;
      let wasOff = false;
      try { const o = JSON.parse(raw); wasOff = !!o && o.enabled === false; } catch (_) { /* bozuk kayıt: kapalı sayılmaz */ }
      if (wasOff && this.values.haptics !== 'off') { this.values.haptics = 'off'; this._save(); }
      if (typeof st.removeItem === 'function') st.removeItem(LEGACY_HAPTICS_KEY);
      else if (typeof st.setItem === 'function') st.setItem(LEGACY_HAPTICS_KEY, ''); // silinemiyorsa boşalt: yeniden aktarım olmaz
    } catch (_) { /* depolama kapalı: yoksay */ }
  }

  _save() {
    try {
      if (this.storage) this.storage.setItem(STORAGE_KEY, JSON.stringify(this.values));
    } catch (_) { /* depolama dolu / kapalı: ayar yalnızca bu oturumda geçerli */ }
  }

  get(key) { return this.values[key]; }

  all() { return { ...this.values }; }

  /** Tek ayarı değiştirir. Geçersiz değer REDDEDİLİR (false). */
  set(key, value) {
    if (!isValidSetting(key, value)) return false;
    if (key === 'batterySaver') { // eski anahtar -> güç modu
      const cur = this.values.powerMode;
      return this.set('powerMode', value ? 'saver' : (cur === 'saver' ? 'balanced' : cur));
    }
    if (this.values[key] === value) return true;
    this.values[key] = value;
    if (key === 'powerMode') this.values.batterySaver = value === 'saver';
    this._save();
    this._recompute(true);
    if (key === 'haptics') {
      this._pushHaptics();
      if (this.haptics && value !== 'off' && this.haptics.impact) this.haptics.impact('medium', 0); // seçilen şiddeti hissettir
    }
    if (key === 'keepAwake') this._wakeLock(this._playing);
    if (key === 'heatProtection') {
      if (!value) { this.gov.reset(); this._recompute(true); } else if (this._playing) this.gov.startPlay(this._lastNow || 0);
    }
    this.emit('change', { key, value });
    return true;
  }

  patch(obj) {
    let ok = true;
    for (const [k, v] of Object.entries(obj || {})) if (!this.set(k, v)) ok = false;
    return ok;
  }

  reset() {
    this.values = { ...SETTINGS_DEFAULTS };
    this.gov.reset();
    this._save();
    this._recompute(true);
    this._pushHaptics();
    this.emit('change', { key: '*', value: null });
  }

  effective() { return this._eff; }

  _recompute(announce) {
    const prev = this._eff;
    this._eff = resolveEffective(this.values, this.env, { steps: this.gov.steps, fpsCap: this.gov.fpsCap });
    applyRuntime(this._eff, this.values);
    this._pushAudio();
    this.limiter.setFps(this._eff.fps);
    if (this._game) this._applyGame();
    if (announce && (!prev || prev.level !== this._eff.level || prev.fps !== this._eff.fps || prev.powerMode !== this._eff.powerMode)) this.emit('effective', this._eff);
  }

  // ----- Isı koruması -----
  startPlay(now) {
    this._playing = true;
    if (this.values.heatProtection) this.gov.startPlay(now);
    this._wakeLock(true);
  }

  stopPlay() {
    this._playing = false;
    this.gov.stopPlay();
    this._wakeLock(false);
  }

  /** Her kare (GameScene.update): ısı koruması kare süresini izler. */
  frame(now, frameMs) {
    this._lastNow = now;
    if (!this._playing || !this.values.heatProtection) return;
    // Revizyon 52: pil tasarrufunda (zaten DÜŞÜK / 30 FPS) ısı izlenmez: 30 FPS'lik kareler "yavaş" sayılıp sayaçta boşuna kademe biriktirmesin
    // (mod değişince kalite sebepsiz düşük kalırdı). Hedef FPS, güç modunun uyguladığı değerdir.
    if (this.values.powerMode === 'saver') return;
    const target = this.locks().fpsLimit || this.values.fpsLimit;
    if (this.gov.update(now, frameMs, target)) {
      this._recompute(true);
    }
  }

  /** Maç bitince kalite düşüşü geri alınır (yeni maç temiz başlar). */
  resetHeat() {
    if (this.gov.steps === 0 && this.gov.fpsCap === null) return;
    this.gov.reset();
    this._recompute(true);
  }

  // ----- Phaser -----
  attachGame(game) {
    this._game = game;
    this._applyGame();
  }

  /**
   * FPS sınırı: Phaser'ın döngü geri çağrısını sarar. Sınırlanan karede HİÇ çizim yapılmaz (WebGL son kareyi korur);
   * atlanan sürenin toplamı sonraki karede `delta` olarak verilir, bu yüzden oyun mantığı yavaşlamaz.
   */
  _applyGame() {
    const game = this._game;
    const loop = game && game.loop;
    if (!loop || typeof loop.callback !== 'function') return;
    if (!loop.__vantageWrapped) {
      const orig = loop.callback;
      const self = this;
      loop.__vantageOrig = orig;
      loop.callback = function limited(time, delta) {
        if (self._eff.fps >= 120) return orig.call(this, time, delta);
        const r = self.limiter.tick(time);
        if (!r.run) return undefined;
        return orig.call(this, time, r.delta);
      };
      loop.__vantageWrapped = true;
    }
  }

  // ----- Ekranı açık tut -----
  _wakeLock(on) {
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    if (on && this.values.keepAwake) {
      if (this._wake) return;
      navigator.wakeLock.request('screen').then((l) => { this._wake = l; }).catch(() => {});
    } else if (this._wake) {
      try { this._wake.release(); } catch (_) { /* yoksay */ }
      this._wake = null;
    }
  }
}
