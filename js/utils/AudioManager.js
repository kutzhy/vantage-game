// =====================================================================
// VANTAGE: World PvP - js/utils/AudioManager.js
// Ses motoru. Tüm sesler Web Audio API ile SENTEZLENİR (ses dosyası yok).
//
//   EFEKTLER : buton tıklaması, saldırı/fetih, bina kurma, bomba patlaması,
//              jeton, uyarı, zafer / yenilgi, gemi borusu, "füze geliyor".
//   MÜZİK    : ASKERİ MARŞ (Re minör, 8 ölçülük döngü). Savaş davulları +
//              marş trampeti + boru/korno fanfarı + tuba. Katmanlar savaş
//              yoğunluğuna göre açılır / güçlenir:
//                - davul + tuba + lead boru : her zaman (hafif marş)
//                - alt oktav boru           : orta yoğunlukta
//                - timpani / zil / roll     : yoğun savaşta
//                - gerilim + hızlı tempo    : Ani Ölüm (~144 BPM)
//   SES BARLARI: Ana ses (master) -> Efekt barı + Müzik barı. Üçü de ayrı
//              ayarlanır ve localStorage'da saklanır.
//
//   - Tarayıcı otomatik oynatma kuralı için AudioContext ilk dokunuşta açılır.
//   - Sekme arka plana geçince AudioContext askıya alınır (pil tasarrufu).
//   - attachToWorld(world): oyun olaylarına ses + müzik yoğunluğu bağlar.
// =====================================================================
import { Emitter } from '../systems/Emitter.js';
import { BUILDING_IDS, MAP_WIDTH } from '../systems/Map.js';

const STORAGE_KEY = 'vantage_audio_v1';

// Aynı sesin art arda çalma aralığı (ms) - olay yağmurunda kulağı korur
const MIN_INTERVAL = Object.freeze({
  click: 30,
  studio: 3000,
  attack: 150,
  conquer: 400, // Revizyon 78: 140 -> 400 ms (alçak kuru tok; 'stamp' 150 ms içinde çaldıysa atlanır)
  stamp: 250, // en fazla 4 damga / sn
  ready: 250, // Revizyon 64: inşa tamam "tık"
  seal: 500,  // Revizyon 64: IAP mührü
  spend: 120, // Revizyon 64: harcama tıkı
  deny: 350,  // Revizyon 64: yetersiz kaynak
  sink: 400,
  build: 120,
  bomb: 250,
  bomb_big: 400,
  launch: 300,
  intercept: 250,
  incoming: 1200,
  coin: 80,
  error: 200,
  alert: 1500,
  ship: 400,
  lose: 1000,
  // Revizyon 77 (10A): bomba varyantları ve yeni sesler
  bomb_napalm: 250,
  bomb_chemical: 250,
  bomb_nuclear: 400,
  bomb_hydrogen: 400,
  bomb_orbital: 400,
  collapse: 250, // Revizyon 78: bina çöküşü
  lost: 400,   // bina kaybı
  betray: 600, // ihanet
  pact: 500,   // ittifak mührü
});

/** Bomba türü -> ses adı (5 ayrı sentez; bilinmeyen tür eski 'bomb' sesine düşer). */
export function bombSoundFor(bomb) {
  switch (bomb) {
    case 'NAPALM': return 'bomb_napalm';
    case 'CHEMICAL': return 'bomb_chemical';
    case 'NUCLEAR': return 'bomb_nuclear';
    case 'HYDROGEN': return 'bomb_hydrogen';
    case 'ORBITAL': return 'bomb_orbital';
    default: return 'bomb';
  }
}

/** Büyük (müziği uzun kısan) bomba sesleri. */
const BIG_BOMBS = Object.freeze(['bomb_big', 'bomb_nuclear', 'bomb_hydrogen', 'bomb_orbital']);

/**
 * Mesafe karışımı (saf). dist: patlamanın kamera merkezine uzaklığı (karo); near: görüş alanının yarı köşegeni (karo).
 * Görüş içi (k <= 1) tam ses. Dışarıda ses azalır (en az 0,18) ve alçak geçiren filtre sesi boğar (4 kHz -> en az 500 Hz).
 */
export function distanceMix(dist, near) {
  if (!(near > 0) || !(dist > near)) return { gain: 1, lp: 0 };
  const k = dist / near;
  const gain = Math.max(0.18, 1 - 0.55 * (k - 1));
  const lp = Math.max(500, 4000 * Math.pow(0.5, (k - 1) * 1.5));
  return { gain, lp };
}

/**
 * Revizyon 52: PİL TASARRUFU sesi. Güç modu "pil tasarrufu" iken müzik KAPALIDIR (zamanlayıcı da çalışmaz) ve yalnızca bu HAYATİ sesler
 * çalar: düğme sesi, füze uyarısı (incoming) ve tehlike uyarısı (alert). Diğer tüm efektler sessizce atlanır.
 */
export const VITAL_SFX = Object.freeze(['click', 'incoming', 'alert']);

// ---- Müzik sabitleri: ASKERİ MARŞ (Re minör, 8 ölçülük döngü) ------------
//   Dm | Bb | F | C | Dm | Bb | Gm | A   (son ölçü Re minöre "çözülür")
const STEPS_PER_BAR = 16;
const BARS = 8;
const LOOP_STEPS = STEPS_PER_BAR * BARS;
const SCHEDULE_AHEAD_S = 0.3;
const TICK_MS = 80;
const BASE_BPM = 98;
const BPM_BOOST = 30;      // savaş yoğunluğu 1'e çıkınca eklenen tempo
const SUDDEN_BPM = 144;
const DUCK_FACTOR = 0.35;
const ALERT_DUCK_FACTOR = 0.5;   // Revizyon 78: uyarılar müziği daha hafif kısar (bomba 0,35)
const ALERT_DUCK_MS = 1200;
const CONQUER_STAMP_GAP_MS = 150; // 'stamp' bu kadar yakın çaldıysa 'conquer' atlanır (çifte vuruş olmasın)
const COLLAPSE_MERGE_MS = 150;    // aynı patlamanın çöküşleri tek seste birleşir
const CRITICAL_OVERFLOW = 2;      // T0 / T1 sesleri ses sınırını bu kadar aşabilir

const BAR_ROOTS = Object.freeze([73.42, 58.27, 87.31, 65.41, 73.42, 58.27, 49.0, 55.0]);
const BAR_THIRD = Object.freeze([1.1892, 1.2599, 1.2599, 1.2599, 1.1892, 1.2599, 1.1892, 1.2599]);

const F = Object.freeze({
  G4: 392.0, A4: 440.0, Bb4: 466.16, C5: 523.25, Cs5: 554.37, D5: 587.33,
  E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
});
// Boru (lead) melodisi: [adım, frekans, uzunluk (adım)]  - kısa-kısa-UZUN "çağrı" motifi
const LEAD = Object.freeze([
  [[0, F.A4, 2], [2, F.A4, 1], [3, F.D5, 5], [8, F.F5, 3], [11, F.E5, 1], [12, F.D5, 4]],
  [[0, F.Bb4, 2], [2, F.Bb4, 1], [3, F.D5, 5], [8, F.F5, 3], [11, F.D5, 1], [12, F.Bb4, 4]],
  [[0, F.C5, 2], [2, F.C5, 1], [3, F.F5, 5], [8, F.A5, 3], [11, F.G5, 1], [12, F.F5, 4]],
  [[0, F.G4, 2], [2, F.G4, 1], [3, F.C5, 5], [8, F.E5, 3], [11, F.D5, 1], [12, F.C5, 4]],
  [[0, F.A4, 2], [2, F.A4, 1], [3, F.D5, 5], [8, F.F5, 3], [11, F.G5, 1], [12, F.A5, 4]],
  [[0, F.Bb4, 2], [2, F.Bb4, 1], [3, F.D5, 5], [8, F.F5, 3], [11, F.G5, 1], [12, F.F5, 4]],
  [[0, F.D5, 2], [2, F.D5, 1], [3, F.G5, 5], [8, F.F5, 3], [11, F.D5, 1], [12, F.Bb4, 4]],
  [[0, F.E5, 2], [2, F.E5, 1], [3, F.A5, 5], [8, F.G5, 3], [11, F.E5, 1], [12, F.Cs5, 4]],
]);

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * Öncelik katmanları (Revizyon 78). 0 = kritik uyarı / sonuç, 1 = bomba / yıkım, 2 = fetih ve oyun, 3 = arayüz.
 * Ses sınırı dolunca T0 / T1 sesleri sınırı +2 aşabilir; T2 / T3 atılır. Bilinmeyen ses T2 sayılır.
 */
const SOUND_TIER = Object.freeze({
  incoming: 0, alert: 0, intercept: 0, unprotect: 0, lose: 0, dull: 0, fanfare: 0,
  bomb: 1, bomb_big: 1, bomb_napalm: 1, bomb_chemical: 1, bomb_nuclear: 1, bomb_hydrogen: 1, bomb_orbital: 1,
  launch: 1, sink: 1, lost: 1, collapse: 1,
  attack: 2, conquer: 2, stamp: 2, build: 2, ready: 2, ship: 2, betray: 2, pact: 2,
  click: 3, coin: 3, spend: 3, deny: 3, seal: 3, error: 3, studio: 3,
});
export function soundTier(name) {
  const t = SOUND_TIER[name];
  return t === undefined ? 2 : t;
}
/** Sayılır ama ASLA atılmaz: mekanik düğme "klak"ı (5 düğüm, ~70 ms). */
const VOICE_EXEMPT = Object.freeze(['click']);

/** Otomasyon birikmesini önler: eski planlı olayları siler, sonra hedefe akıtır (uzun maçta ses bozulmasın). */
function rampTo(param, v, t, tc) {
  if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t);
  param.setTargetAtTime(v, t, tc);
}

export class AudioManager extends Emitter {
  constructor() {
    super();
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.muted = false;
    this._adSilence = false;   // Revizyon 82: reklam ekrandayken oyun sesi tamamen kapalı (kullanıcı ayarı değişmez)
    this.volume = 0.8; // ana ses
    this.music = 0.55; // müzik barı
    this.sfx = 0.9; // efekt barı
    this._noiseBuffer = null;
    this._last = {};
    this._dest = null;        // Revizyon 77: çalma başına geçici hedef (mesafe kısma); null = efekt barı
    this._listener = null;    // () => { x, y, near } karo cinsinden kamera merkezi + yarı köşegen
    this._recovering = false;
    this._everRan = false;    // bağlam hiç 'running' oldu mu (bayat ses zamanlamasını önlemek için)

    // Müzik durumu
    this._wantMusic = true;
    this._saver = false; // Revizyon 52: pil tasarrufu (müzik kapalı, yalnızca VITAL_SFX)
    this._timer = null;
    this._step = 0;
    this._nextTime = 0;
    this._bpm = BASE_BPM;
    this._energy = 0; // 0..1 savaş yoğunluğu (zamanla sönümlenir)
    this._sudden = false;
    this._duckUntil = 0;
    this._ducks = [];          // Revizyon 78: istek başına { until, k }; etkin katsayı = en küçük
    this._voices = [];         // Revizyon 78: çalan sesler { end, tier }
    this._voiceCap = 16;       // setVoiceCap ile kalite profilinden gelir
    this._dropped = 0;
    this._playEnd = 0;
    this._collapse = null;
    this._lastTickMs = 0;
    this._layers = null;
    this._pad = null;

    this._load();
    this._bindUnlock();
    this._bindVisibility();
    this._bindApp();
  }

  // -------------------------------------------------------------------
  // AYARLAR
  // -------------------------------------------------------------------
  _load() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (raw) {
        const s = JSON.parse(raw);
        if (typeof s.muted === 'boolean') this.muted = s.muted;
        if (typeof s.volume === 'number') this.volume = clamp01(s.volume);
        if (typeof s.music === 'number') this.music = clamp01(s.music);
        if (typeof s.sfx === 'number') this.sfx = clamp01(s.sfx);
      }
    } catch (_) { /* yoksay */ }
  }

  _save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ muted: this.muted, volume: this.volume, music: this.music, sfx: this.sfx })
        );
      }
    } catch (_) { /* yoksay */ }
  }

  _emitChange() {
    this.emit('change', { muted: this.muted, volume: this.volume, music: this.music, sfx: this.sfx });
  }

  isMuted() { return this.muted; }
  isSaver() { return this._saver; }

  /**
   * Pil tasarrufu: açılınca müzik durur (zamanlayıcı + bus), yalnızca VITAL_SFX çalar. Kapanınca müzik (isteniyorsa) kaldığı yerden
   * değil baştan başlar; kullanıcının ses seviyeleri ve sessiz ayarı hiç değişmez.
   */
  setSaver(on) {
    const v = !!on;
    if (v === this._saver) return;
    this._saver = v;
    if (v) {
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
      if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    } else if (this._wantMusic && this.ctx) {
      this._startScheduler();
    }
  }
  getMusicVolume() { return this.music; }
  getSfxVolume() { return this.sfx; }
  getVolume() { return this.volume; }

  /** Tam ekran reklam sırasında oyun sesini keser / geri verir. Kullanıcının sessiz ve ses seviyesi ayarlarına DOKUNMAZ. */
  setAdSilence(on) {
    this._adSilence = !!on;
    this._applyMaster();
  }

  isAdSilenced() { return this._adSilence; }

  _applyMaster() {
    if (this.master) this.master.gain.value = (this.muted || this._adSilence) ? 0 : this.volume;
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._applyMaster();
    this._save();
    this._emitChange();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    if (!this.muted) this.play('click');
    return this.muted;
  }

  setVolume(v) {
    this.volume = clamp01(v);
    this._applyMaster();
    this._save();
    this._emitChange();
  }

  /** Müzik barı (0..1). */
  setMusicVolume(v) {
    this.music = clamp01(v);
    this._save();
    this._emitChange();
  }

  /** Efekt barı (0..1). */
  setSfxVolume(v) {
    this.sfx = clamp01(v);
    if (this.sfxBus) this.sfxBus.gain.value = this.sfx;
    this._save();
    this._emitChange();
  }

  // -------------------------------------------------------------------
  // AUDIO CONTEXT
  // -------------------------------------------------------------------
  _bindUnlock() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const handler = () => this.unlock();
    for (const evt of ['pointerdown', 'touchend', 'keydown']) {
      window.addEventListener(evt, handler, { passive: true });
    }
  }

  /** Sekme gizlenince sesi askıya al (pil), dönünce sürdür. */
  _bindVisibility() {
    if (typeof document === 'undefined' || !document.addEventListener) return;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._background();
      else this._foreground();
    });
  }

  /** Revizyon 77: Capacitor uygulama durumu (iOS / Android arka plana alma). Eklenti yoksa sessizce atlanır. */
  _bindApp() {
    try {
      const App = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (App && typeof App.addListener === 'function') {
        App.addListener('appStateChange', (st) => { if (st && st.isActive) this._foreground(); else this._background(); });
      }
    } catch (_) { /* yoksay */ }
  }

  _background() {
    if (!this.ctx) return;
    try { this.ctx.suspend(); } catch (_) { /* yoksay */ }
  }

  _foreground() {
    if (!this.ctx) return;
    this._recover();
  }

  /**
   * Revizyon 77: AudioContext 'running' değilse onarır. 'suspended' -> resume. iOS'ta telefon araması / kilit ekranı sonrası
   * 'interrupted' (standart dışı) kalabilir: resume() tek başına yetmez; önce suspend(), kısa bekleme, sonra resume() (WebKit önerisi).
   * Aynı anda tek onarım çalışır.
   */
  _recover() {
    const c = this.ctx;
    if (!c || c.state === 'closed') return false;
    if (c.state === 'running') return true;
    if (c.state === 'suspended') {
      try { c.resume(); } catch (_) { /* yoksay */ }
      return true;
    }
    if (this._recovering) return false;
    this._recovering = true;
    const done = () => { this._recovering = false; };
    try {
      Promise.resolve(c.suspend()).catch(() => {}).then(() => {
        setTimeout(() => { try { c.resume(); } catch (_) { /* yoksay */ } done(); }, 200);
      });
    } catch (_) { done(); }
    return true;
  }

  _onCtxState() {
    const c = this.ctx;
    if (!c) return;
    if (c.state === 'running') {
      this._everRan = true;
      if (this._wantMusic && !this._timer) this._startScheduler();
    }
  }

  /** Kullanıcı hareketi sonrası AudioContext'i aç / sürdür. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return false;
        this.ctx = new AC();
        try { this.ctx.onstatechange = () => this._onCtxState(); } catch (_) { /* yoksay */ }
        this._buildGraph();
        if (this._wantMusic) this._startScheduler();
      }
      if (this.ctx.state !== 'running') this._recover();
      else this._everRan = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = (this.muted || this._adSilence) ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor(); // üst üste binen seslerde patlamayı önler
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfx;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0; // müzik yavaşça açılır
    this.musicBus.connect(this.master);

    const len = ctx.sampleRate;
    this._noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this._buildMusicGraph();
  }

  // -------------------------------------------------------------------
  // SENTEZ YARDIMCILARI (varsayılan hedef: efekt barı)
  // -------------------------------------------------------------------
  /** Tek osilatörlü ton; frekans f0 -> f1 üstel kayar, ses üstel söner. */
  _tone({ type = 'sine', f0, f1 = f0, t0, dur, gain = 0.3, attack = 0.005, dest = null }) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest || this._dest || this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    if (t0 + dur + 0.02 > this._playEnd) this._playEnd = t0 + dur + 0.02;
  }

  /** Filtrelenmiş gürültü patlaması. */
  _noise({ t0, dur, gain = 0.3, filter = 'lowpass', f0 = 1000, f1 = f0, q = 1, dest = null }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = filter;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest || this._dest || this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
    if (t0 + dur + 0.02 > this._playEnd) this._playEnd = t0 + dur + 0.02;
  }

  // -------------------------------------------------------------------
  // EFEKT SESLERİ
  // -------------------------------------------------------------------
  _sound(name, t) {
    switch (name) {
      case 'click': // Revizyon 50: MEKANİK konsol tuşu: kısa, kuru, tok "klak" (çınlama / ince ses YOK): düşük vuruş + mat tık
        this._tone({ type: 'square', f0: 420, f1: 240, t0: t, dur: 0.04, gain: 0.08 });
        this._tone({ type: 'sine', f0: 150, f1: 90, t0: t, dur: 0.07, gain: 0.14, attack: 0.002 });
        this._noise({ t0: t, dur: 0.025, gain: 0.05, filter: 'bandpass', f0: 1200, q: 0.8 });
        break;

      case 'studio': { // Kutzhy Games açılış sesi (~2 sn): AĞIR METAL "tok" (kapı kilidi / çelik kapak) + alçak ve ORTA (150-250 Hz) gövde; parlak çınlama YOK
        this._tone({ type: 'sine', f0: 88, f1: 44, t0: t, dur: 1.3, gain: 0.5, attack: 0.008 });
        // Revizyon 51: GÖVDE (150-250 Hz): telefon hoparlörü 150 Hz altını çalamaz; vuruşun tok hissini bu bölge taşır
        this._tone({ type: 'triangle', f0: 220, f1: 160, t0: t, dur: 0.9, gain: 0.3, attack: 0.006 });
        this._tone({ type: 'sine', f0: 180, f1: 130, t0: t + 0.02, dur: 0.7, gain: 0.26, attack: 0.006 });
        this._noise({ t0: t, dur: 0.22, gain: 0.16, filter: 'bandpass', f0: 700, q: 0.9 });
        this._tone({ type: 'square', f0: 260, f1: 140, t0: t, dur: 0.06, gain: 0.1 });
        this._tone({ type: 'sine', f0: 62, t0: t + 0.25, dur: 1.0, gain: 0.2, attack: 0.15 });
        this._noise({ t0: t + 0.32, dur: 0.12, gain: 0.07, filter: 'lowpass', f0: 900, f1: 300, q: 0.7 });
        break;
      }

      case 'attack': // savaş davulu + hücum nidası
        this._tone({ type: 'sine', f0: 170, f1: 55, t0: t, dur: 0.22, gain: 0.7 });
        this._noise({ t0: t, dur: 0.1, gain: 0.25, filter: 'bandpass', f0: 900, q: 0.8 });
        this._tone({ type: 'sawtooth', f0: 220, f1: 330, t0: t + 0.05, dur: 0.18, gain: 0.12 });
        break;

      case 'conquer': // Revizyon 78: karo fethi: alçak kuru "tok" (düşen, hafif; yükselen tiz çıtırtı YOK). 'stamp' ağır, bu hafif yankı
        this._tone({ type: 'triangle', f0: 180, f1: 120, t0: t, dur: 0.12, gain: 0.14, attack: 0.003 });
        this._noise({ t0: t, dur: 0.03, gain: 0.04, filter: 'lowpass', f0: 600, q: 0.7 });
        break;

      case 'stamp': // Revizyon 62 FETİH DAMGASI: kısa (~100 ms), kuru, alçak "tok"
        this._tone({ type: 'sine', f0: 150, f1: 62, t0: t, dur: 0.1, gain: 0.5, attack: 0.002 });
        this._noise({ t0: t, dur: 0.035, gain: 0.16, filter: 'lowpass', f0: 900, q: 0.7 });
        break;

      case 'ready': // Revizyon 64 İNŞA TAMAM: tek kuru "tık" (metal kilit oturması) + kısa alçak gövde
        this._noise({ t0: t, dur: 0.03, gain: 0.22, filter: 'bandpass', f0: 2600, q: 3 });
        this._tone({ type: 'sine', f0: 210, f1: 120, t0: t, dur: 0.09, gain: 0.4, attack: 0.002 });
        break;

      case 'seal': // Revizyon 64 IAP MÜHRÜ: alçak "thud" + kuru kaşe (parlak çınlama YOK), ~250 ms
        this._tone({ type: 'sine', f0: 120, f1: 52, t0: t, dur: 0.22, gain: 0.55, attack: 0.002 });
        this._noise({ t0: t, dur: 0.05, gain: 0.2, filter: 'lowpass', f0: 800, q: 0.7 });
        this._noise({ t0: t + 0.09, dur: 0.03, gain: 0.12, filter: 'bandpass', f0: 2200, q: 2 });
        break;

      case 'spend': // Revizyon 64 HARCAMA: tek kısa alçak tık
        this._tone({ type: 'triangle', f0: 260, f1: 170, t0: t, dur: 0.07, gain: 0.16 });
        break;

      case 'deny': // Revizyon 64 YETERSİZ KAYNAK: tek kısa, alçak, kuru ret (uyarı sireni DEĞİL)
        this._tone({ type: 'triangle', f0: 180, f1: 120, t0: t, dur: 0.12, gain: 0.2 });
        break;

      case 'build': // iki çekiç darbesi
        this._noise({ t0: t, dur: 0.06, gain: 0.35, filter: 'bandpass', f0: 1800, q: 2 });
        this._tone({ type: 'sine', f0: 230, f1: 150, t0: t, dur: 0.12, gain: 0.45 });
        this._noise({ t0: t + 0.14, dur: 0.06, gain: 0.35, filter: 'bandpass', f0: 2300, q: 2 });
        this._tone({ type: 'sine', f0: 300, f1: 190, t0: t + 0.14, dur: 0.14, gain: 0.45 });
        break;

      case 'bomb': // alçak patlama + uzun gürleme
        this._tone({ type: 'sine', f0: 130, f1: 26, t0: t, dur: 1.1, gain: 0.95 });
        this._noise({ t0: t, dur: 1.5, gain: 0.8, filter: 'lowpass', f0: 2200, f1: 70, q: 0.7 });
        this._noise({ t0: t + 0.02, dur: 0.25, gain: 0.5, filter: 'highpass', f0: 1500, q: 0.5 });
        break;

      case 'bomb_big': // Nükleer / Hidrojen: daha derin, daha uzun
        this._tone({ type: 'sine', f0: 95, f1: 16, t0: t, dur: 2.0, gain: 1.0 });
        this._noise({ t0: t, dur: 2.4, gain: 0.9, filter: 'lowpass', f0: 1800, f1: 50, q: 0.7 });
        this._noise({ t0: t + 0.02, dur: 0.4, gain: 0.6, filter: 'highpass', f0: 1200, q: 0.5 });
        this._tone({ type: 'sawtooth', f0: 60, f1: 30, t0: t + 0.1, dur: 1.2, gain: 0.25 });
        break;

      case 'launch': // füze fırlatma: yükselen ıslık
        this._noise({ t0: t, dur: 0.7, gain: 0.35, filter: 'bandpass', f0: 300, f1: 2400, q: 1.2 });
        this._tone({ type: 'sawtooth', f0: 90, f1: 220, t0: t, dur: 0.6, gain: 0.18 });
        break;

      case 'intercept': // SAM önlemesi: keskin "tık" + cam gibi kırılma
        this._tone({ type: 'square', f0: 900, f1: 180, t0: t, dur: 0.22, gain: 0.18 });
        this._noise({ t0: t + 0.05, dur: 0.2, gain: 0.2, filter: 'highpass', f0: 1800, q: 0.6 }); // Revizyon 77: tiz kısım kısıldı
        this._tone({ type: 'sine', f0: 1100, f1: 1500, t0: t + 0.04, dur: 0.25, gain: 0.05 });
        break;

      case 'incoming': // füze sana geliyor: çift alarm sinyali
        for (let i = 0; i < 3; i++) {
          this._tone({ type: 'square', f0: 880, f1: 620, t0: t + i * 0.22, dur: 0.18, gain: 0.2 });
        }
        break;

      case 'unprotect': // Koruma Kalktı: tek kısa, kuru uyarı sesi
        this._tone({ type: 'square', f0: 560, f1: 440, t0: t, dur: 0.16, gain: 0.14 });
        break;

      case 'coin': // Revizyon 77: MAT METAL "para tok": tek alçak-orta metalik tık (arpej / parlak çınlama YOK; 'purchase' kaldırıldı)
        this._tone({ type: 'triangle', f0: 520, f1: 380, t0: t, dur: 0.07, gain: 0.16, attack: 0.002 });
        this._tone({ type: 'sine', f0: 180, f1: 110, t0: t, dur: 0.07, gain: 0.18, attack: 0.002 });
        this._noise({ t0: t, dur: 0.02, gain: 0.05, filter: 'bandpass', f0: 2000, q: 1.2 });
        break;

      case 'error':
        this._tone({ type: 'sawtooth', f0: 150, f1: 120, t0: t, dur: 0.12, gain: 0.18 });
        this._tone({ type: 'sawtooth', f0: 150, f1: 120, t0: t + 0.16, dur: 0.12, gain: 0.18 });
        break;

      case 'alert': // Ani Ölüm sireni
        for (let i = 0; i < 3; i++) {
          this._tone({ type: 'square', f0: 620, f1: 820, t0: t + i * 0.3, dur: 0.28, gain: 0.16 });
        }
        break;

      case 'ship': // gemi borusu
        this._tone({ type: 'sawtooth', f0: 110, f1: 100, t0: t, dur: 0.5, gain: 0.25, attack: 0.04 });
        this._tone({ type: 'sawtooth', f0: 165, f1: 150, t0: t, dur: 0.5, gain: 0.12, attack: 0.04 });
        break;

      case 'fanfare': // Revizyon 63 ZAFER BORAZANI: kısa askeri fanfar (~1,6 sn); Revizyon 77: zaferde TEK ses (yükselen arpejli 'win' kaldırıldı)
        [[392, 0], [392, 0.2], [523, 0.4]].forEach(([f0, dt]) => {
          this._tone({ type: 'sawtooth', f0, t0: t + dt, dur: 0.17, gain: 0.1, attack: 0.012 });
          this._tone({ type: 'triangle', f0: f0 * 2, t0: t + dt, dur: 0.17, gain: 0.06, attack: 0.012 });
        });
        [523, 659, 784].forEach((f0) => {
          this._tone({ type: 'sawtooth', f0, t0: t + 0.62, dur: 0.95, gain: 0.08, attack: 0.03 });
        });
        this._tone({ type: 'triangle', f0: 262, t0: t + 0.62, dur: 0.95, gain: 0.14, attack: 0.03 });
        break;

      case 'dull': // Revizyon 63 YENİLGİ: alçak, boğuk ton (~1,3 sn); mevcut 'lose' sesinin YANINA eklenir
        this._tone({ type: 'sine', f0: 98, f1: 64, t0: t, dur: 1.2, gain: 0.34, attack: 0.05 });
        this._tone({ type: 'triangle', f0: 49, f1: 41, t0: t + 0.05, dur: 1.25, gain: 0.18, attack: 0.08 });
        break;

      // ---- Revizyon 77: 5 BOMBA VARYANTI (hepsi sentez, 0 bayt) ----
      case 'bomb_napalm': // yanıcı: alçak vuruş + çıtırdayan kuyruk
        this._tone({ type: 'sine', f0: 120, f1: 34, t0: t, dur: 0.9, gain: 0.85 });
        this._noise({ t0: t, dur: 1.2, gain: 0.55, filter: 'lowpass', f0: 1800, f1: 90, q: 0.7 });
        for (let i = 0; i < 6; i++) this._noise({ t0: t + 0.08 + i * 0.13, dur: 0.05, gain: 0.2, filter: 'bandpass', f0: 2600 - i * 220, q: 1.5 });
        break;

      case 'bomb_chemical': // kimyasal: yumuşak vuruş + uzun fısıltı
        this._tone({ type: 'sine', f0: 90, f1: 44, t0: t, dur: 0.6, gain: 0.5 });
        this._tone({ type: 'triangle', f0: 70, f1: 55, t0: t + 0.05, dur: 1.2, gain: 0.14, attack: 0.1 });
        this._noise({ t0: t + 0.04, dur: 1.6, gain: 0.32, filter: 'bandpass', f0: 3000, f1: 900, q: 0.9 });
        break;

      case 'bomb_nuclear': // nükleer: derin sub + uzun gürleme
        this._tone({ type: 'sine', f0: 70, f1: 14, t0: t, dur: 2.8, gain: 1.0 });
        this._noise({ t0: t, dur: 3.0, gain: 0.85, filter: 'lowpass', f0: 1500, f1: 40, q: 0.7 });
        this._noise({ t0: t + 0.02, dur: 0.3, gain: 0.5, filter: 'highpass', f0: 1200, q: 0.5 });
        this._tone({ type: 'sawtooth', f0: 50, f1: 25, t0: t + 0.1, dur: 1.5, gain: 0.22 });
        break;

      case 'bomb_hydrogen': // hidrojen: iki aşamalı (ilk darbe, kısa boşluk, daha derin ikinci darbe)
        this._tone({ type: 'sine', f0: 130, f1: 30, t0: t, dur: 0.5, gain: 0.7 });
        this._noise({ t0: t, dur: 0.5, gain: 0.55, filter: 'lowpass', f0: 2000, f1: 120, q: 0.7 });
        this._tone({ type: 'sine', f0: 80, f1: 13, t0: t + 0.5, dur: 2.4, gain: 1.0 });
        this._noise({ t0: t + 0.5, dur: 2.6, gain: 0.8, filter: 'lowpass', f0: 1300, f1: 45, q: 0.7 });
        break;

      case 'bomb_orbital': // yörünge: metalik "tok" (çelik darbe) + alçak sönüş
        this._tone({ type: 'triangle', f0: 300, f1: 120, t0: t, dur: 0.25, gain: 0.35, attack: 0.002 });
        this._noise({ t0: t, dur: 0.1, gain: 0.45, filter: 'bandpass', f0: 1200, q: 4 });
        this._tone({ type: 'sine', f0: 160, f1: 40, t0: t, dur: 0.7, gain: 0.8 });
        this._tone({ type: 'sine', f0: 55, f1: 28, t0: t + 0.1, dur: 1.8, gain: 0.55, attack: 0.02 });
        this._noise({ t0: t + 0.05, dur: 1.4, gain: 0.4, filter: 'lowpass', f0: 800, f1: 60, q: 0.7 });
        break;

      // ---- Revizyon 77: bina kaybı / ihanet / ittifak ----
      case 'lost': // benim binam elimden alındı: derin, kısa, kuru "tok" (devir damgasından alçak)
        this._tone({ type: 'sine', f0: 110, f1: 48, t0: t, dur: 0.22, gain: 0.55, attack: 0.002 });
        this._tone({ type: 'triangle', f0: 200, f1: 110, t0: t, dur: 0.12, gain: 0.2, attack: 0.002 });
        this._noise({ t0: t, dur: 0.05, gain: 0.14, filter: 'lowpass', f0: 700, q: 0.7 });
        break;

      case 'betray': // ihanet: kuru çift vuruş
        for (let i = 0; i < 2; i++) {
          this._tone({ type: 'sine', f0: 140, f1: 70, t0: t + i * 0.14, dur: 0.09, gain: 0.5, attack: 0.002 });
          this._noise({ t0: t + i * 0.14, dur: 0.03, gain: 0.15, filter: 'bandpass', f0: 900, q: 1 });
        }
        break;

      case 'pact': // ittifak: mat metal mühür (parlak çınlama / arpej YOK)
        this._tone({ type: 'triangle', f0: 240, f1: 170, t0: t, dur: 0.14, gain: 0.22, attack: 0.002 });
        this._tone({ type: 'sine', f0: 120, f1: 80, t0: t, dur: 0.18, gain: 0.35, attack: 0.002 });
        this._noise({ t0: t, dur: 0.03, gain: 0.08, filter: 'bandpass', f0: 1500, q: 2 });
        break;

      case 'collapse': // Revizyon 78: bina çöküşü (~300 ms): alçak çıtırtı + vuruş + iki enkaz tıkı
        this._noise({ t0: t, dur: 0.28, gain: 0.35, filter: 'lowpass', f0: 1200, f1: 200, q: 0.7 });
        this._tone({ type: 'sine', f0: 100, f1: 45, t0: t, dur: 0.2, gain: 0.5, attack: 0.003 });
        this._noise({ t0: t + 0.12, dur: 0.03, gain: 0.12, filter: 'bandpass', f0: 1800, q: 1.5 });
        this._noise({ t0: t + 0.2, dur: 0.03, gain: 0.1, filter: 'bandpass', f0: 1500, q: 1.5 });
        break;

      case 'sink': // gemi battı: kısa alçak çöküş + boğuk su sesi
        this._tone({ type: 'sine', f0: 130, f1: 45, t0: t, dur: 0.3, gain: 0.3, attack: 0.004 });
        this._noise({ t0: t, dur: 0.14, gain: 0.12, filter: 'lowpass', f0: 420, q: 0.7 });
        break;

      case 'lose': // yenilgi / elendin: inen minör + alçak uğultu (~2 sn)
        [440, 392, 349, 294, 220].forEach((f, i) => {
          this._tone({ type: 'triangle', f0: f, f1: f * 0.985, t0: t + i * 0.28, dur: 0.5, gain: 0.22 });
        });
        this._tone({ type: 'sine', f0: 110, f1: 82, t0: t + 1.1, dur: 1.2, gain: 0.3, attack: 0.05 });
        break;

      default:
        break;
    }
  }

  /**
   * Revizyon 55: çalmakta olan EFEKT seslerini kısa bir fade ile keser (açılış sesi atlanınca "tık" çıkmasın).
   * Bus kazancı ms içinde 0'a iner; en uzun efekt bitince (1,7 sn) kullanıcının ses düzeyine geri döner.
   */
  fadeOutSfx(ms = 150) {
    const bus = this.sfxBus;
    const ctx = this.ctx;
    if (!bus || !ctx) return false;
    const dur = Math.max(0.03, ms / 1000);
    try {
      const g = bus.gain;
      const t = ctx.currentTime;
      if (g.cancelScheduledValues) g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + dur);
    } catch (_) {
      return false;
    }
    if (this._sfxRestore) clearTimeout(this._sfxRestore);
    this._sfxRestore = setTimeout(() => {
      this._sfxRestore = null;
      try { if (this.sfxBus) { this.sfxBus.gain.cancelScheduledValues(0); this.sfxBus.gain.value = this.sfx; } } catch (_) { /* bağlam kapandı */ }
    }, 1700);
    return true;
  }

  /** Ses çal. Sessizdeyse veya AudioContext açılamadıysa sessizce çıkar. */
  play(name, opts = null) {
    if (this.muted || this._adSilence || this.sfx < 0.001) return false;
    if (this._saver && !VITAL_SFX.includes(name)) return false; // pil tasarrufu: yalnızca hayati sesler
    if (!this.ctx && !this.unlock()) return false;
    if (opts && opts.needRunning && this.ctx.state !== 'running') { // Revizyon 78: bayat ses zamanlanmaz (studio)
      this._recover();
      return false;
    }
    if (this.ctx.state !== 'running') {
      this._recover();
      // Daha önce çalışmış bağlam arka plan / arama yüzünden durduysa sesi ZAMANLAMA: dönünce bayat sesler üst üste patlamasın
      if (this._everRan) return false;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const gap = MIN_INTERVAL[name] ?? 0;
    if (nowMs - (this._last[name] || -Infinity) < gap) return false;
    // Revizyon 78: 'stamp' az önce çaldıysa 'conquer' atlanır (aynı fetihte çifte vuruş)
    if (name === 'conquer' && nowMs - (this._last.stamp || -Infinity) < CONQUER_STAMP_GAP_MS) return false;
    // Revizyon 78: eşzamanlı ses sınırı + öncelik
    const tier = soundTier(name);
    const now = this.ctx.currentTime;
    this._voices = this._voices.filter((v) => v.end > now);
    const limit = this._voiceCap + (tier <= 1 ? CRITICAL_OVERFLOW : 0);
    if (!VOICE_EXEMPT.includes(name) && this._voices.length >= limit) { this._dropped++; return false; }
    this._last[name] = nowMs;

    // Büyük patlamada müzik kısa süre kısılır ("duck")
    // Mesafe kısma (Revizyon 77): opts.gain 0..1, opts.lp alçak geçiren kesim (Hz)
    const g = opts && typeof opts.gain === 'number' ? opts.gain : 1;
    if (g < 0.02) return false;
    if (BIG_BOMBS.includes(name)) this.duckMusic(1500);
    else if (name === 'bomb' || name === 'bomb_napalm' || name === 'bomb_chemical') this.duckMusic(700);
    else if (name === 'incoming' || name === 'alert') this.duckMusic(ALERT_DUCK_MS, ALERT_DUCK_FACTOR); // Revizyon 78

    try {
      if (Math.abs(g - 1) > 0.001 || (opts && opts.lp)) {
        const ctx = this.ctx;
        const vol = ctx.createGain();
        vol.gain.value = g;
        let head = vol;
        if (opts && opts.lp) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = opts.lp;
          lp.connect(vol);
          head = lp;
        }
        vol.connect(this.sfxBus);
        this._dest = head;
      }
      this._playEnd = now;
      this._sound(name, now + 0.001);
      this._voices.push({ end: this._playEnd, tier });
      return true;
    } catch (_) {
      return false;
    } finally {
      this._dest = null;
    }
  }

  // -------------------------------------------------------------------
  // MÜZİK MOTORU
  // -------------------------------------------------------------------
  /**
   * Kalıcı katmanları kur:
   *   pad (3 testere dalgası + alçak geçiren filtre) = yaylı/koro gibi dolgu,
   *   bass (tuba), horn (lead boru), hornLow (alt oktav boru), drums (savaş davulları),
   *   perc (zil / timpani / roll - sadece yoğun savaşta), tension (Ani Ölüm).
   */
  _buildMusicGraph() {
    const ctx = this.ctx;
    const mk = (v = 0) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(this.musicBus);
      return g;
    };
    this._layers = {
      pad: mk(0.08),
      bass: mk(0.9),
      horn: mk(0.6),
      hornLow: mk(0),
      drums: mk(0.85),
      perc: mk(0),
      tension: mk(0),
    };

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.7;
    filter.connect(this._layers.pad);

    const oscs = [];
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = BAR_ROOTS[0] * 2;
      osc.detune.value = (i - 1) * 8;
      const g = ctx.createGain();
      g.gain.value = 0.33;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      oscs.push(osc);
    }

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.12;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    this._pad = { oscs, filter, lfo };
  }

  // -------------------------------------------------------------------
  // MARŞ ENSTRÜMANLARI (hepsi sentez)
  // -------------------------------------------------------------------
  /** Boru / korno: 3 hafif detune testere + "blat" yapan açılıp kapanan filtre. */
  _horn({ f, t0, dur, gain = 0.16, dest, bright = 1 }) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 1.3;
    const peak = 900 + 2600 * bright;
    flt.frequency.setValueAtTime(320, t0);
    flt.frequency.linearRampToValueAtTime(peak, t0 + 0.05);
    flt.frequency.exponentialRampToValueAtTime(Math.max(520, peak * 0.42), t0 + Math.max(0.14, dur));
    const end = t0 + dur;
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.linearRampToValueAtTime(gain, t0 + 0.035);
    out.gain.setValueAtTime(gain * 0.86, Math.max(t0 + 0.05, end - 0.07));
    out.gain.exponentialRampToValueAtTime(0.0001, end + 0.07);
    for (const cents of [-7, 0, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t0);
      osc.detune.value = cents;
      osc.connect(flt);
      osc.start(t0);
      osc.stop(end + 0.1);
    }
    flt.connect(out);
    out.connect(dest);
  }

  /** Savaş davulu (taiko): derin gövde + vuruş tıkırtısı. */
  _warDrum(t, gain, dest, deep = 1) {
    this._tone({ type: 'sine', f0: 105 * deep, f1: 40, t0: t, dur: 0.42, gain: 0.9 * gain, attack: 0.002, dest });
    this._tone({ type: 'triangle', f0: 170, f1: 70, t0: t, dur: 0.16, gain: 0.35 * gain, attack: 0.002, dest });
    this._noise({ t0: t, dur: 0.05, gain: 0.3 * gain, filter: 'lowpass', f0: 1400, q: 0.7, dest });
  }

  /** Marş trampeti: gürültü + kısa ton. ghost = hafif vuruş. */
  _snare(t, gain, dest) {
    this._noise({ t0: t, dur: 0.12, gain: 0.34 * gain, filter: 'bandpass', f0: 2100, q: 0.9, dest });
    this._noise({ t0: t, dur: 0.05, gain: 0.2 * gain, filter: 'highpass', f0: 5200, q: 0.5, dest });
    this._tone({ type: 'triangle', f0: 210, f1: 150, t0: t, dur: 0.07, gain: 0.22 * gain, attack: 0.001, dest });
  }

  /** Tuned timpani: köke akortlu uzun gümbürtü. */
  _timpani(f, t, gain, dest) {
    this._tone({ type: 'sine', f0: f * 1.25, f1: f, t0: t, dur: 0.9, gain: 0.7 * gain, attack: 0.003, dest });
    this._noise({ t0: t, dur: 0.08, gain: 0.2 * gain, filter: 'lowpass', f0: 900, q: 0.8, dest });
  }

  /** Zil çarpması. */
  _crash(t, gain, dest) {
    this._noise({ t0: t, dur: 1.5, gain: 0.5 * gain, filter: 'highpass', f0: 4200, f1: 5200, q: 0.6, dest });
    this._noise({ t0: t, dur: 0.6, gain: 0.3 * gain, filter: 'bandpass', f0: 7600, q: 0.7, dest });
  }

  _startScheduler() {
    if (this._timer || !this.ctx || this._saver) return;
    this._step = 0;
    this._nextTime = this.ctx.currentTime + 0.1;
    this._lastTickMs = Date.now();
    this._timer = setInterval(() => this._musicTick(), TICK_MS);
  }

  /** Müziği başlat (menüde ilk dokunuştan sonra otomatik başlar). */
  startMusic() {
    this._wantMusic = true;
    if (this.ctx) this._startScheduler();
  }

  /** Müziği durdur (zamanlayıcı kapanır, katmanlar sessizleşir). */
  stopMusic() {
    this._wantMusic = false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  /** Savaş yoğunluğunu artır (0..1; zamanla kendiliğinden söner). */
  bumpIntensity(amount) {
    this._energy = clamp01(this._energy + amount);
  }

  /** Ani Ölüm: tempo ve gerilim katmanı. */
  setSuddenDeath(on) {
    this._sudden = !!on;
  }

  resetIntensity() {
    this._energy = 0;
    this._sudden = false;
  }

  /** Büyük patlamada müziği kısa süre kıs. */
  duckMusic(ms, factor = DUCK_FACTOR) {
    const until = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + ms;
    this._ducks.push({ until, k: factor });
    if (this._ducks.length > 16) this._ducks.splice(0, this._ducks.length - 16);
    if (until > this._duckUntil) this._duckUntil = until;
  }

  /** Revizyon 78: eşzamanlı efekt sesi sınırı (kalite profilinden). */
  setVoiceCap(n) {
    this._voiceCap = Number.isFinite(n) && n > 0 ? Math.floor(n) : 16;
  }

  getVoiceState() {
    return { active: this._voices.length, cap: this._voiceCap, dropped: this._dropped };
  }

  /** Test / hata ayıklama için anlık müzik durumu. */
  getMusicState() {
    return {
      running: !!this._timer,
      bpm: Math.round(this._bpm),
      energy: this._energy,
      sudden: this._sudden,
      step: this._step,
    };
  }

  _musicTick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const nowMs = Date.now();
    const dt = Math.min(0.5, Math.max(0, (nowMs - this._lastTickMs) / 1000));
    this._lastTickMs = nowMs;
    if (ctx.state !== 'running') return; // askıdayken zamanlama yapma

    // Yoğunluk sönümü + hedefler
    this._energy = Math.max(0, this._energy - dt * 0.06);
    const sudden = this._sudden;
    const e = clamp01(this._energy + (sudden ? 0.4 : 0));
    const t = ctx.currentTime;

    const L = this._layers;
    rampTo(L.drums.gain, 0.8 + 0.2 * e, t, 0.3);
    rampTo(L.horn.gain, 0.55 + 0.45 * e, t, 0.4);
    rampTo(L.hornLow.gain, clamp01((e - 0.2) / 0.35), t, 0.5);
    rampTo(L.perc.gain, sudden ? 1 : clamp01((e - 0.3) / 0.4), t, 0.35);
    rampTo(L.tension.gain, sudden ? 0.9 : 0, t, 0.5);
    rampTo(L.pad.gain, 0.07 + 0.05 * e, t, 0.6);
    rampTo(this._pad.filter.frequency, 480 + e * 700 + (sudden ? 250 : 0), t, 0.8);

    // Müzik barı (+ duck)
    const pNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._ducks.length) this._ducks = this._ducks.filter((d) => d.until > pNow);
    const ducked = this._ducks.length > 0;
    let duckK = 1;
    for (const d of this._ducks) if (d.k < duckK) duckK = d.k; // bomba + uyarı üst üste: en derin katsayı, en geç bitiş
    rampTo(this.musicBus.gain, this.music * duckK, t, ducked ? 0.04 : 0.5);

    // Tempo yumuşak geçiş
    const targetBpm = sudden ? SUDDEN_BPM : BASE_BPM + e * BPM_BOOST;
    this._bpm += (targetBpm - this._bpm) * Math.min(1, dt * 0.6);

    // Gecikme olduysa (sekme donması vb.) saati yeniden hizala
    if (this._nextTime < t - 0.2) this._nextTime = t + 0.05;
    const audible = !this.muted && this.music > 0.001;
    while (this._nextTime < t + SCHEDULE_AHEAD_S) {
      const stepLen = 60 / this._bpm / 4;
      if (audible) this._scheduleStep(this._step, this._nextTime, stepLen, e);
      this._nextTime += stepLen;
      this._step = (this._step + 1) % LOOP_STEPS;
    }
  }

  /** Tek bir onaltılık adımın notalarını zamanlar. */
  _scheduleStep(step, t, stepLen, e) {
    const bar = Math.floor(step / STEPS_PER_BAR) % BARS;
    const s = step % STEPS_PER_BAR;
    const root = BAR_ROOTS[bar];
    const L = this._layers;
    const barDur = stepLen * STEPS_PER_BAR;
    const sudden = this._sudden;

    // --- Akor değişimi: pad ----------------------------------------------
    if (s === 0) {
      const f = [root * 2, root * 3, root * 4 * BAR_THIRD[bar]];
      this._pad.oscs.forEach((osc, i) => osc.frequency.setTargetAtTime(f[i], t, 0.25));
    }

    // --- Tuba (bas): "oom - pah" ------------------------------------------
    if (s === 0 || s === 8) {
      this._horn({ f: root, t0: t, dur: stepLen * 5.4, gain: 0.2, dest: L.bass, bright: 0.2 });
    }
    if ((s === 4 || s === 12) && e > 0.12) {
      this._horn({ f: root * 1.5, t0: t, dur: stepLen * 1.6, gain: 0.1, dest: L.bass, bright: 0.2 });
    }

    // --- Lead boru + alt oktav boru (çağrı motifi) ------------------------
    for (const [ns, freq, len] of LEAD[bar]) {
      if (ns !== s) continue;
      const dur = len * stepLen * 0.93;
      const bright = 0.55 + 0.45 * e;
      this._horn({ f: freq, t0: t, dur, gain: 0.15, dest: L.horn, bright });
      this._horn({ f: freq * 0.5, t0: t, dur, gain: 0.13, dest: L.hornLow, bright: 0.4 + 0.3 * e });
    }

    // --- Savaş davulları (her zaman) --------------------------------------
    const D = L.drums;
    if (s === 0) this._warDrum(t, 1, D, 1);
    if (s === 8) this._warDrum(t, 0.8, D, 0.95);
    if (s === 10 && bar % 2 === 1) this._warDrum(t, 0.5, D, 1.1);
    if (s === 14 && (bar === 3 || bar === 7)) this._warDrum(t, 0.55, D, 1.15);

    // Marş trampeti: kontratempo vuruşları + hayalet notalar
    if (s === 4 || s === 12) this._snare(t, 0.85, D);
    if (s === 2 || s === 6 || s === 10 || s === 14) this._snare(t, 0.16 + 0.18 * e, D);
    if ((s === 7 || s === 15) && e > 0.3) this._snare(t, 0.2, D);
    // Ölçü sonu roll (4. ve 8. ölçü)
    if ((bar === 3 || bar === 7) && s >= 12 && e > 0.4) this._snare(t, 0.28 + 0.1 * (s - 12), D);
    // Adım sesi gibi sekizlik tıkırtı
    if (s % 2 === 0) {
      this._noise({ t0: t, dur: 0.03, gain: 0.05, filter: 'highpass', f0: 7000, q: 0.5, dest: D });
    }

    // --- Yoğun savaş katmanı (perc): timpani, zil, hızlı roll ---------------
    if (s === 0) this._timpani(root * 2, t, 0.9, L.perc);
    if (s === 8) this._timpani(root * 3, t, 0.6, L.perc);
    if (s === 0 && (bar === 0 || bar === 4)) this._crash(t, 0.7, L.perc);
    if (e > 0.7 && (s === 6 || s === 14)) this._warDrum(t, 0.5, L.perc, 1.05);
    if (e > 0.85 && s % 2 === 1) this._snare(t, 0.14, L.perc);

    // --- Gerilim katmanı (Ani Ölüm) ----------------------------------------
    if (sudden) {
      if (s === 0) {
        this._noise({ t0: t, dur: barDur * 0.95, gain: 0.12, filter: 'bandpass', f0: 300, f1: 3200, q: 2, dest: L.tension });
      }
      if (s % 4 === 0) {
        this._tone({ type: 'square', f0: root * 8 * 1.4142, t0: t, dur: 0.12, gain: 0.07, dest: L.tension });
      }
      if (s % 2 === 0) {
        this._tone({ type: 'sine', f0: 1568, t0: t, dur: 0.05, gain: 0.05, dest: L.tension });
      }
      if (s === 0 || s === 3 || s === 8) {
        this._tone({ type: 'sine', f0: 70, f1: 38, t0: t, dur: 0.25, gain: 0.7, dest: L.tension });
      }
    }
  }

  // -------------------------------------------------------------------
  // OYUN OLAYLARINA BAĞLAMA
  // -------------------------------------------------------------------
  /**
   * ClientWorld olaylarını seslere ve müzik yoğunluğuna bağlar.
   * Kaldırma fonksiyonunu döndürür.
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   */
  /** Kamera dinleyicisi: () => { x, y, near } (karo; near = görüş alanının yarı köşegeni). Sahne kurar / kapatır. */
  setListener(fn) {
    this._listener = typeof fn === 'function' ? fn : null;
  }

  /** Patlamanın mesafe karışımı. Beni vuran / benim attığım bomba HER ZAMAN tam ses; diğerleri kameraya göre kısılır. */
  _explodeMix(e, me) {
    if (!this._listener || !e || typeof e.tile !== 'number') return null;
    if (e.attacker === me || (Array.isArray(e.victims) && e.victims.includes(me))) return null;
    let l = null;
    try { l = this._listener(); } catch (_) { return null; }
    if (!l || !(l.near > 0)) return null;
    const tx = e.tile % MAP_WIDTH;
    const ty = (e.tile / MAP_WIDTH) | 0;
    return distanceMix(Math.hypot(tx - l.x, ty - l.y), l.near);
  }

  /** Çöküşleri COLLAPSE_MERGE_MS içinde toplar: tek 'collapse', en yüksek ses + sayıya göre hafif artış. */
  _queueCollapse(mix) {
    const c = this._collapse;
    if (c) {
      c.n++;
      if (mix.gain > c.gain) { c.gain = mix.gain; c.lp = mix.lp; }
      return;
    }
    this._collapse = { n: 1, gain: mix.gain, lp: mix.lp, timer: null };
    this._collapse.timer = setTimeout(() => {
      const q = this._collapse;
      this._collapse = null;
      if (!q) return;
      this.play('collapse', { gain: Math.min(1.4, q.gain * (1 + 0.1 * (q.n - 1))), lp: q.lp });
    }, COLLAPSE_MERGE_MS);
  }

  attachToWorld(world) {
    const offs = [];
    let lastBuildTotal = 0;

    const myBuildingTotal = () => {
      const me = world.youOwner;
      if (!me) return 0;
      let n = 0;
      for (const id of BUILDING_IDS) n += world.map.countBuildings(me, id);
      return n;
    };

    offs.push(world.on('snapshot', () => { lastBuildTotal = myBuildingTotal(); }));

    offs.push(
      world.on('combat', (e) => {
        const me = world.youOwner;
        switch (e.type) {
          case 'attack:start':
            if (e.attacker === me) this.play('attack');
            this.bumpIntensity(e.attacker === me || e.target === me ? 0.14 : 0.03);
            break;
          case 'naval:launch':
            if (e.attacker === me) this.play('ship');
            this.bumpIntensity(0.05);
            break;
          case 'bomb:launch':
            this.play('launch');
            this.bumpIntensity(0.22);
            break;
          case 'bomb:warning': // Revizyon 29: yalnızca hedeflenen oyuncuya gelir -> siren
            if (e.target === me && e.attacker !== me) this.play('incoming');
            break;
          case 'bomb:explode':
            this.play(bombSoundFor(e.bomb), this._explodeMix(e, me));
            this.bumpIntensity(0.4);
            break;
          case 'building:destroyed': { // Revizyon 78: çöküş sesi; mesafe karışımlı, aynı patlamanın çöküşleri tek seste birleşir
            const mix = this._explodeMix({ tile: Number.isInteger(e.root) ? e.root : e.tile, attacker: e.by, victims: [e.owner] }, me) || { gain: 1, lp: 0 };
            this._queueCollapse(mix);
            break;
          }
          case 'bomb:intercepted':
            this.play('intercept');
            this.bumpIntensity(0.1);
            break;
          case 'alliance:formed': // Revizyon 77: parlak 'coin' yerine mat metal mühür; yalnızca benim ittifakım
            if (e.a === me || e.b === me) this.play('pact');
            break;
          case 'building:captured': // Revizyon 63: kendi fethimde damga; Revizyon 77: benim binam alınınca derin "tok"
            if (me !== 0 && e.attacker === me) this.play('stamp');
            else if (me !== 0 && e.owner === me) this.play('lost');
            break;
          case 'eliminated':
            if (e.owner === me && me !== 0) {
              this.play('lose'); // sen elendin: inen minör (maç sonu sesiyle aynı dil)
              this.play('dull'); // Revizyon 63: alçak boğuk ton eklendi
              this.bumpIntensity(0.25);
            } else {
              this.play('error');
              this.bumpIntensity(0.15);
            }
            break;
          case 'betrayal': // Revizyon 77: ihanete özel kuru çift vuruş
            this.play('betray');
            this.bumpIntensity(0.15);
            break;
          default:
            break;
        }
      })
    );

    offs.push(
      world.on('tiles', (list) => {
        const me = world.youOwner;
        if (!me) return;
        this.bumpIntensity(0.004 * Math.min(list.length, 12));
        for (let i = 0; i < list.length; i++) {
          if (world.map.owner[list[i]] === me) {
            // Revizyon 78: GameScene'in 'stamp'ı aynı olayda çalar; sıra bitince bak (stamp yakınsa conquer atlanır)
            Promise.resolve().then(() => this.play('conquer'));
            return;
          }
        }
      })
    );

    offs.push(
      world.on('buildings', () => {
        const total = myBuildingTotal();
        if (total > lastBuildTotal) this.play('build');
        lastBuildTotal = total;
      })
    );

    offs.push(world.on('lastMinute', () => { this.play('alert'); this.bumpIntensity(0.3); }));
    offs.push(world.on('countdown', (e) => { this.play(e.sec <= 3 ? 'incoming' : 'click'); }));
    offs.push(world.on('matchStart', () => this.resetIntensity()));
    offs.push(world.on('phase', (p) => { if (p !== 'playing') this.resetIntensity(); }));
    offs.push(
      world.on('suddenDeath', () => {
        this.setSuddenDeath(true);
        this.play('alert');
      })
    );
    offs.push(
      world.on('matchEnd', (e) => {
        this.resetIntensity();
        // Revizyon 77: yükselen arpejli 'win' kaldırıldı; zaferde yalnızca borazan, yenilgide inen minör + boğuk ton
        if (e.youWon) this.play('fanfare');
        else { this.play('lose'); this.play('dull'); }
      })
    );
    offs.push(world.on('toast', (t) => { if (t.kind === 'warn') this.play('error'); }));

    return () => offs.forEach((off) => off());
  }
}
