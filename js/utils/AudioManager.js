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
import { BUILDING_IDS } from '../systems/Map.js';

const STORAGE_KEY = 'vantage_audio_v1';

// Aynı sesin art arda çalma aralığı (ms) - olay yağmurunda kulağı korur
const MIN_INTERVAL = Object.freeze({
  click: 30,
  studio: 3000,
  attack: 150,
  conquer: 140,
  build: 120,
  bomb: 250,
  bomb_big: 400,
  launch: 300,
  intercept: 250,
  incoming: 1200,
  coin: 80,
  purchase: 500,
  error: 200,
  alert: 1500,
  ship: 400,
  win: 1000,
  lose: 1000,
});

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

export class AudioManager extends Emitter {
  constructor() {
    super();
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.muted = false;
    this.volume = 0.8; // ana ses
    this.music = 0.55; // müzik barı
    this.sfx = 0.9; // efekt barı
    this._noiseBuffer = null;
    this._last = {};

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
    this._lastTickMs = 0;
    this._layers = null;
    this._pad = null;

    this._load();
    this._bindUnlock();
    this._bindVisibility();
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

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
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
    if (this.master && !this.muted) this.master.gain.value = this.volume;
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
      if (!this.ctx) return;
      try {
        if (document.hidden) this.ctx.suspend();
        else this.ctx.resume();
      } catch (_) { /* yoksay */ }
    });
  }

  /** Kullanıcı hareketi sonrası AudioContext'i aç / sürdür. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return false;
        this.ctx = new AC();
        this._buildGraph();
        if (this._wantMusic) this._startScheduler();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    } catch (_) {
      return false;
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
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
    g.connect(dest || this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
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
    g.connect(dest || this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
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

      case 'conquer': // karo fethi: kısa yükselen çıtırtı
        this._tone({ type: 'triangle', f0: 330, f1: 520, t0: t, dur: 0.09, gain: 0.12 });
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
        this._noise({ t0: t + 0.05, dur: 0.2, gain: 0.3, filter: 'highpass', f0: 2500, q: 0.6 });
        this._tone({ type: 'sine', f0: 1760, f1: 2640, t0: t + 0.04, dur: 0.3, gain: 0.12 });
        break;

      case 'incoming': // füze sana geliyor: çift alarm sinyali
        for (let i = 0; i < 3; i++) {
          this._tone({ type: 'square', f0: 880, f1: 620, t0: t + i * 0.22, dur: 0.18, gain: 0.2 });
        }
        break;

      case 'coin': // jeton / ödül
        [988, 1319, 1760].forEach((f, i) => {
          this._tone({ type: 'sine', f0: f, t0: t + i * 0.08, dur: 0.14, gain: 0.2 });
        });
        break;

      case 'purchase': { // satın alma şöleni: parlak "çınlama" (zil armonikleri + yükselen arpej + parıltı)
        [1047, 1319, 1568, 2093].forEach((f, i) => {
          const t0 = t + i * 0.07;
          this._tone({ type: 'sine', f0: f, t0, dur: 0.9, gain: 0.2, attack: 0.004 });
          this._tone({ type: 'sine', f0: f * 2.76, t0, dur: 0.35, gain: 0.05, attack: 0.002 }); // zilin tizi
        });
        this._tone({ type: 'triangle', f0: 523, t0: t, dur: 0.7, gain: 0.14, attack: 0.01 });
        [3136, 3729, 4186].forEach((f, i) => {
          this._tone({ type: 'sine', f0: f, t0: t + 0.34 + i * 0.05, dur: 0.22, gain: 0.05, attack: 0.002 });
        });
        this._noise({ t0: t, dur: 0.12, gain: 0.05, filter: 'highpass', f0: 6000, q: 0.7 });
        break;
      }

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

      case 'win': // zafer fanfarı (~2 sn)
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => {
          this._tone({ type: 'triangle', f0: f, t0: t + i * 0.12, dur: 0.26, gain: 0.25 });
        });
        [1047, 1319, 1568].forEach((f) => {
          this._tone({ type: 'triangle', f0: f, t0: t + 0.9, dur: 1.1, gain: 0.16, attack: 0.02 });
        });
        this._tone({ type: 'sine', f0: 261, t0: t + 0.9, dur: 1.1, gain: 0.25 });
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

  /** Ses çal. Sessizdeyse veya AudioContext açılamadıysa sessizce çıkar. */
  play(name) {
    if (this.muted || this.sfx < 0.001) return false;
    if (this._saver && !VITAL_SFX.includes(name)) return false; // pil tasarrufu: yalnızca hayati sesler
    if (!this.ctx && !this.unlock()) return false;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const gap = MIN_INTERVAL[name] ?? 0;
    if (nowMs - (this._last[name] || -Infinity) < gap) return false;
    this._last[name] = nowMs;

    // Büyük patlamada müzik kısa süre kısılır ("duck")
    if (name === 'bomb_big') this.duckMusic(1500);
    else if (name === 'bomb') this.duckMusic(700);

    try {
      this._sound(name, this.ctx.currentTime + 0.001);
      return true;
    } catch (_) {
      return false;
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
  duckMusic(ms) {
    const until = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + ms;
    if (until > this._duckUntil) this._duckUntil = until;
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
    L.drums.gain.setTargetAtTime(0.8 + 0.2 * e, t, 0.3);
    L.horn.gain.setTargetAtTime(0.55 + 0.45 * e, t, 0.4);
    L.hornLow.gain.setTargetAtTime(clamp01((e - 0.2) / 0.35), t, 0.5);
    L.perc.gain.setTargetAtTime(sudden ? 1 : clamp01((e - 0.3) / 0.4), t, 0.35);
    L.tension.gain.setTargetAtTime(sudden ? 0.9 : 0, t, 0.5);
    L.pad.gain.setTargetAtTime(0.07 + 0.05 * e, t, 0.6);
    this._pad.filter.frequency.setTargetAtTime(480 + e * 700 + (sudden ? 250 : 0), t, 0.8);

    // Müzik barı (+ duck)
    const ducked = (typeof performance !== 'undefined' ? performance.now() : Date.now()) < this._duckUntil;
    this.musicBus.gain.setTargetAtTime(this.music * (ducked ? DUCK_FACTOR : 1), t, ducked ? 0.04 : 0.5);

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
            this.play(e.bomb === 'NUCLEAR' || e.bomb === 'HYDROGEN' || e.bomb === 'ORBITAL' ? 'bomb_big' : 'bomb');
            this.bumpIntensity(0.4);
            break;
          case 'bomb:intercepted':
            this.play('intercept');
            this.bumpIntensity(0.1);
            break;
          case 'alliance:formed':
            this.play('coin');
            break;
          case 'eliminated':
            if (e.owner === me && me !== 0) {
              this.play('lose'); // sen elendin: inen minör (maç sonu sesiyle aynı dil)
              this.bumpIntensity(0.25);
            } else {
              this.play('error');
              this.bumpIntensity(0.15);
            }
            break;
          case 'betrayal':
            this.play('error');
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
            this.play('conquer');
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
        this.play(e.youWon ? 'win' : 'lose');
      })
    );
    offs.push(world.on('toast', (t) => { if (t.kind === 'warn') this.play('error'); }));

    return () => offs.forEach((off) => off());
  }
}
