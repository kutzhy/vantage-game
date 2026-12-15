// =====================================================================
// VANTAGE: World PvP - js/scenes/SplashScene.js
// Revizyon 55: "MÜHÜR BASILIR" açılışı (Seçenek A) + AKILLI SÜRE.
//
// Oyun YALNIZCA Kutzhy Games ALTIGEN MÜHÜR logosuyla açılır (mat siyah zemin, mat kırık beyaz logo; yazı, çizgi, vinyet, ışık hâlesi,
// slogan yoktur). Akış:
//   1) siyah ekranda altıgen çerçeve hafif BÜYÜK belirir ve küçülerek yerine OTURUR;
//   2) oturduğu anda çok hafif bir SARSINTI (kısa, sönümlü) + AĞIR METAL "tok" vuruş (AudioManager 'studio') TEK KEZ, aynı anda;
//   3) 0,2 sn sonra "K" harfi mat olarak belirir; 4) logo net kalır; 5) sonda kısa kararma (fade-out) ve Giriş ekranına geçiş.
// Süre: ilk açılışta 2,6 sn, sonraki açılışlarda 1,3 sn (cihazda "gösterildi" bayrağı: localStorage, yoksa bellekte).
// Atlama: açılıştan 0,5 sn sonra dokunuş; ses kısa bir fade ile kesilir. "Hareketi azalt": sarsıntı + ölçek hareketi YOK, logo
// yalnızca sabit durarak belirir (statik fade-in). Hiçbir oyun mantığı yoktur. Yalnızca Graphics (doku yok); logo bir kez çizilir,
// karede yalnızca konum / ölçek / saydamlık değişir. Android GERİ tuşu bu ekranda hiçbir şey yapmaz.
// =====================================================================
import Phaser from 'phaser';
import { COLORS } from '../ui/Widgets.js';
import { drawKutzhyHex, drawKutzhyK } from '../ui/KutzhyLogo.js';
import { runtime } from '../ui/UiRuntime.js';

/** Süreler (ms). total = ilk açılış, repeat = sonraki açılışlar; diğer değerler total (2600) üzerinden ölçeklenir. */
export const SPLASH_MS = Object.freeze({
  total: 2600,        // ilk açılış
  repeat: 1300,       // sonraki açılışlar
  skipAfter: 500,     // dokunarak atlama bu andan sonra açılır (ölçeklenmez)
  skipOut: 160,       // atlanınca kısa kararma + ses fade'i
  // aşağıdakiler 2600 ms'lik tam akış içindeki yerleri:
  settle: 450,        // büyükten yerine oturma (ve altıgenin belirmesi)
  fadeIn: 180,        // altıgenin siyahtan çıkışı
  shake: 220,         // sarsıntı süresi (oturduğu andan itibaren)
  kDelay: 200,        // K, oturmadan sonra bu kadar geç belirir
  kFade: 220,         // K'nin belirme süresi
  out: 400,           // sondaki fade-out
});

export const SPLASH_START_SCALE = 1.2;   // altıgen %20 büyük başlar
export const SPLASH_SHAKE_PX = 0.028;    // sarsıntı genliği (altıgen yarıçapının oranı; en çok 6 px)
const BG = 0x0a0a0b;
const SEEN_KEY = 'vantage.splash.v1';
let seenMemory = false;

/** Açılış daha önce gösterildi mi? (localStorage; kapalıysa bellekteki kayıt) */
export function splashSeen() {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function' && ls.getItem(SEEN_KEY) === '1') return true;
  } catch (_) { /* depolama kapalı */ }
  return seenMemory;
}

export function markSplashSeen() {
  seenMemory = true;
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.setItem === 'function') ls.setItem(SEEN_KEY, '1');
  } catch (_) { /* depolama kapalı: yalnızca bellekte */ }
}

/** Test yardımcısı: kaydı sıfırlar. */
export function resetSplashSeen() {
  seenMemory = false;
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.removeItem === 'function') ls.removeItem(SEEN_KEY);
  } catch (_) { /* depolama kapalı */ }
}

/**
 * Açılış planı (saf). calm = "Hareketi azalt". Tüm zamanlar ms; `k` süre çarpanı (tekrar açılışta 0,5).
 * impact = altıgenin oturduğu an (ses + sarsıntı); run = fade-out BAŞLAMADAN önceki süre.
 */
export function splashPlan(seen, calm) {
  const total = seen ? SPLASH_MS.repeat : SPLASH_MS.total;
  const k = total / SPLASH_MS.total;
  const t = (v) => Math.round(v * k);
  return {
    total, k, calm: !!calm, seen: !!seen,
    settle: t(SPLASH_MS.settle), fadeIn: t(SPLASH_MS.fadeIn), shake: t(SPLASH_MS.shake),
    kDelay: t(SPLASH_MS.kDelay), kFade: t(SPLASH_MS.kFade), out: t(SPLASH_MS.out),
    impact: t(SPLASH_MS.settle),
    run: total - t(SPLASH_MS.out),
  };
}

const ease = (x) => 1 - (1 - x) * (1 - x) * (1 - x);          // easeOutCubic
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * `ms` anındaki görünüm (saf, test edilir):
 * { hexScale, hexAlpha, kAlpha, shakeX, shakeY }  (shake birimi: altıgen yarıçapının oranı)
 * calm: ölçek 1, sarsıntı 0; altıgen + K birlikte statik fade-in.
 */
export function splashFrame(ms, plan) {
  if (plan.calm) {
    const a = clamp01(ms / Math.max(1, plan.settle + plan.kDelay + plan.kFade));
    return { hexScale: 1, hexAlpha: a, kAlpha: a, shakeX: 0, shakeY: 0 };
  }
  const settleP = clamp01(ms / plan.settle);
  const hexScale = SPLASH_START_SCALE + (1 - SPLASH_START_SCALE) * ease(settleP);
  const hexAlpha = clamp01(ms / plan.fadeIn);
  const kAlpha = clamp01((ms - plan.impact - plan.kDelay) / plan.kFade);
  const sp = (ms - plan.impact) / plan.shake;
  let shakeX = 0;
  let shakeY = 0;
  if (sp > 0 && sp < 1) {
    const decay = (1 - sp) * (1 - sp);
    shakeX = Math.sin(sp * 31) * decay * SPLASH_SHAKE_PX;
    shakeY = Math.cos(sp * 23) * decay * SPLASH_SHAKE_PX * 0.7;
  }
  return { hexScale, hexAlpha, kAlpha, shakeX, shakeY };
}

export const SPLASH_CALM_SOUND_MS = 150;

export class SplashScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SplashScene' });
  }

  create() {
    this.audio = this.registry.get('audio');
    // Revizyon 78: bağlamı erken kur: 'tok' anında durum oturmuş olsun (Chrome 'suspended' -> 'running' geçişi gecikmeli)
    try { if (this.audio && typeof this.audio.unlock === 'function') this.audio.unlock(); } catch (_) { /* ses açılamadı */ }
    this._leaving = false;
    this._done = false;
    this._soundDone = false;
    this._startAt = this.time && typeof this.time.now === 'number' ? this.time.now : 0;
    this.cameras.main.setBackgroundColor(COLORS.bg);

    this.bg = this.add.rectangle(0, 0, 10, 10, BG, 1).setOrigin(0, 0).setDepth(-10);
    this.hexG = this.add.graphics().setDepth(2);
    this.kG = this.add.graphics().setDepth(3);
    this.veil = this.add.rectangle(0, 0, 10, 10, 0x000000, 1).setOrigin(0, 0).setDepth(20);
    this.veil.setAlpha(0);

    // Atlama: ilk 0,5 sn sonrası dokunuş
    this.input.on('pointerdown', () => this._skip());

    this._plan = splashPlan(splashSeen(), runtime.reduceMotion);
    this._frame = splashFrame(0, this._plan);

    this._layout();
    this.scale.on('resize', this._layout, this);
    this.events.once('shutdown', () => { if (this.scale) this.scale.off('resize', this._layout, this); });

    this._play();
  }

  get w() { return this.scale.width; }
  get h() { return this.scale.height; }

  /** Zaman çizelgesi + tek vuruşluk ses (sarsıntıyla aynı anda). */
  _play() {
    const plan = this._plan;
    const tw = this.tweens;
    this._apply(0);

    if (tw && tw.addCounter) {
      tw.addCounter({
        from: 0, to: plan.run, duration: plan.run, ease: 'Linear',
        onUpdate: (t) => this._apply(t.getValue()),
        onComplete: () => this._apply(plan.run),
      });
    } else {
      this._apply(plan.run);
    }

    // Ses: sarsıntı anında TEK vuruş. Yedek: zamanlayıcı yoksa hemen çal.
    if (plan.calm) {                            // sarsıntı yok: logo ilk görününce (Revizyon 78: ~150 ms sonra, bağlam otursun)
      if (this.time && this.time.delayedCall) this.time.delayedCall(SPLASH_CALM_SOUND_MS, () => this._sound());
      else this._sound();
    }
    else if (this.time && this.time.delayedCall) this.time.delayedCall(plan.impact, () => this._sound());
    else this._sound();

    // Doğal bitiş: fade-out başlar; zamanlayıcı yedeği geçişi her durumda tamamlar.
    if (this.time && this.time.delayedCall) this.time.delayedCall(plan.run, () => this._next(false));
    else this._next(false);
  }

  _sound() {
    if (this._soundDone || this._done) return;
    this._soundDone = true;
    // Revizyon 78: yalnızca bağlam 'running' ise çal; değilse ATLA (bayat ses ilk dokunuşta kesik / geç çıkmasın)
    try { if (this.audio) this.audio.play('studio', { needRunning: true }); } catch (_) { /* ses açılamadı: sessiz devam */ }
  }

  /** Karedeki görünümü uygular (yalnızca konum / ölçek / saydamlık; yeniden çizim yok). */
  _apply(ms) {
    this._lastMs = ms;
    const f = splashFrame(ms, this._plan);
    this._frame = f;
    const s = this._s || 1;
    const cap = 6; // sarsıntı en çok 6 px: "çok hafif"
    const sx = Math.max(-cap, Math.min(cap, f.shakeX * s));
    const sy = Math.max(-cap, Math.min(cap, f.shakeY * s));
    const cx = (this._cx || 0) + sx;
    const cy = (this._cy || 0) + sy;
    this.hexG.setPosition(cx, cy);
    this.hexG.setScale(f.hexScale);
    this.hexG.setAlpha(f.hexAlpha);
    this.kG.setPosition(cx, cy);
    this.kG.setAlpha(f.kAlpha);
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    this.bg.setSize(W, H);
    this.veil.setSize(W, H);
    const s = Math.round(Math.min(H * 0.3, W * 0.22)); // altıgenin dış yarıçapı: logo 2*s yüksekliğinde, ekranın ortasında
    this._s = s;
    this._cx = Math.round(W / 2);
    this._cy = Math.round(H / 2);
    this.hexG.clear();
    this.kG.clear();
    drawKutzhyHex(this.hexG, 0, 0, s);   // merkez (0,0): ölçek / konum nesne üzerinden
    drawKutzhyK(this.kG, 0, 0, s);
    this._apply(this._lastMs || 0);
  }

  /** Dokunuşla atla (ilk 0,5 sn yok sayılır). Ses kısa fade ile kesilir, kısa kararma ile geçilir. */
  _skip() {
    if (this._leaving || this._done) return;
    const now = this.time && typeof this.time.now === 'number' ? this.time.now : 0;
    if (now - this._startAt < SPLASH_MS.skipAfter) return;
    this._next(true);
  }

  /** Giriş ekranına geç (tek sefer). skipped: atlama -> kısa kararma + ses fade. */
  _next(skipped) {
    if (this._done) return;
    this._done = true;
    this._leaving = true;
    markSplashSeen();
    if (this.input) this.input.enabled = false;
    const dur = skipped ? SPLASH_MS.skipOut : (this._plan ? this._plan.out : SPLASH_MS.out);
    if (skipped) {
      try { if (this.audio && this.audio.fadeOutSfx) this.audio.fadeOutSfx(dur); } catch (_) { /* ses yok */ }
    }
    const go = () => { this.scene.start('AuthScene'); };
    let started = false;
    const once = () => { if (started) return; started = true; go(); };
    const tw = this.tweens;
    if (tw && tw.add) {
      tw.add({ targets: this.veil, alpha: 1, duration: dur, ease: 'Sine.easeIn', onComplete: once });
    }
    if (this.time && this.time.delayedCall) this.time.delayedCall(dur + 80, once); // yedek
    else once();
  }
}
