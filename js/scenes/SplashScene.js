// =====================================================================
// VANTAGE: World PvP - js/scenes/SplashScene.js
// Revizyon 50: "KUTZHY GAMES" stüdyo açılışı (CİDDİ ASKERİ TEMA: mat, ağır, parlamasız).
//
// Akış (varsayılan ~2,7 sn): siyah -> logo koyuluktan SADE bir kararma çözülmesiyle (fade-in) çıkar; ışık hâlesi, ışık süpürmesi,
// slogan ve altın çizgi YOKTUR -> logo ~2 sn net kalır (stüdyo sesi AudioManager 'studio': ağır metal "tok" vuruş) -> perde kapanır
// ve Giriş ekranına (AuthScene; bağlı hesap varsa oradan doğrudan Menü'ye) geçilir. 600 ms sonra ekrana dokunmak açılışı atlar.
// Hiçbir oyun mantığı yoktur; kalite profili / "Hareketi azalt" süreleri kısaltır (SPLASH_MS). Yalnızca Graphics + metin: doku yok.
// Android GERİ tuşu bu ekranda hiçbir şey yapmaz (BackButton: bilinmeyen sahne -> 'none').
// =====================================================================
import Phaser from 'phaser';
import { COLORS, title } from '../ui/Widgets.js';
import { THEME_CSS } from '../ui/Theme.js';
import { drawKutzhyLogo } from '../ui/KutzhyLogo.js';
import { runtime } from '../ui/UiRuntime.js';

/** Süreler (ms): logo belirir / net kalır / çıkış perdesi. */
export const SPLASH_MS = Object.freeze({ fadeIn: 650, hold: 2000, out: 350, skipAfter: 600 });

const BG = 0x07080a;

/** Kalite / "Hareketi azalt" çarpanı (en az 0.3: çok kısa ama yine de görünür). */
export function splashScale() {
  const k = runtime.reduceMotion ? 0.4 : runtime.profile.uiAnim >= 0.85 ? 1 : 0.7;
  return Math.max(0.3, k);
}

export class SplashScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SplashScene' });
  }

  create() {
    this.audio = this.registry.get('audio');
    this._leaving = false;
    this._done = false;
    this._startAt = this.time && typeof this.time.now === 'number' ? this.time.now : 0;
    this.cameras.main.setBackgroundColor(COLORS.bg);

    this.bg = this.add.rectangle(0, 0, 10, 10, BG, 1).setOrigin(0, 0).setDepth(-10);
    this.vignette = this.add.graphics().setDepth(0);
    this.logoG = this.add.graphics().setDepth(2);
    this.rule = this.add.graphics().setDepth(2);
    this.name = title(this, 0, 0, 'KUTZHY GAMES', 34, THEME_CSS.text, 4).setOrigin(0.5);
    this.veil = this.add.rectangle(0, 0, 10, 10, 0x000000, 1).setOrigin(0, 0).setDepth(20);

    // Atlama: ilk 600 ms sonrası dokunuş
    this.input.on('pointerdown', () => this._skip());

    this._layout();
    this.scale.on('resize', this._layout, this);
    this.events.once('shutdown', () => { if (this.scale) this.scale.off('resize', this._layout, this); });

    this._play();
  }

  get w() { return this.scale.width; }
  get h() { return this.scale.height; }

  /** Ses (kilit açık değilse sessizce atlanır) + zaman çizelgesi. */
  _play() {
    const k = splashScale();
    const ms = (v) => Math.max(40, Math.round(v * k));
    this._ms = ms;
    try { if (this.audio) this.audio.play('studio'); } catch (_) { /* ses açılamadı: sessiz devam */ }

    const tw = this.tweens;
    this._light = 0;     // 0..1: logo görünürlüğü (sade fade-in)
    this._applyLight();

    if (tw && tw.addCounter) {
      tw.addCounter({
        from: 0, to: 1, duration: ms(SPLASH_MS.fadeIn), ease: 'Sine.easeOut',
        onUpdate: (t) => { this._light = t.getValue(); this._applyLight(); },
        onComplete: () => { this._light = 1; this._applyLight(); },
      });
    } else {
      this._light = 1;
      this._applyLight();
    }

    // Toplam: belirme + net kalış, sonra çıkış. Zamanlayıcı yedeği geçişi her durumda tamamlar.
    const total = ms(SPLASH_MS.fadeIn) + ms(SPLASH_MS.hold);
    if (this.time && this.time.delayedCall) this.time.delayedCall(total, () => this._next());
    else this._next();
  }

  /** Logo görünürlüğü: perde kalkar, logo ve ad belirir (parlama yok). */
  _applyLight() {
    const t = Math.max(0, Math.min(1, this._light));
    const e = t * t * (3 - 2 * t);
    this.veil.setAlpha(1 - e);
    this.logoG.setAlpha(e);
    this.name.setAlpha(Math.max(0, (e - 0.35) / 0.65));
    this.rule.setAlpha(Math.max(0, (e - 0.3) / 0.7));
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    this.bg.setSize(W, H);
    this.veil.setSize(W, H);
    const compact = H < 400;
    const s = Math.round(Math.min(H * (compact ? 0.26 : 0.27), W * 0.2));
    this._s = s;
    this._cx = Math.round(W / 2);
    this._cy = Math.round(H * 0.4);
    // karartılmış kenarlar (vinyet): iç içe şeritler
    const g = this.vignette;
    g.clear();
    const bands = 8;
    for (let i = 0; i < bands; i++) {
      const f = i / bands;
      g.fillStyle(0x000000, 0.1 * (1 - f));
      const inset = Math.round(Math.min(W, H) * 0.06 * i);
      g.fillRect(0, 0, W, inset + 1);
      g.fillRect(0, H - inset - 1, W, inset + 1);
      g.fillRect(0, 0, inset + 1, H);
      g.fillRect(W - inset - 1, 0, inset + 1, H);
    }
    this.logoG.clear();
    drawKutzhyLogo(this.logoG, this._cx, this._cy, s);
    const nameY = this._cy + s + (compact ? 22 : 30);
    this.name.setFontSize(compact ? 26 : Math.max(26, Math.min(40, Math.round(W * 0.055))));
    this.name.setPosition(this._cx, nameY);
    const rw = Math.min(180, W * 0.3);
    this.rule.clear();
    // düz mat çelik çizgi (ortada parça yok, altın yok)
    this.rule.fillStyle(0x4a4f55, 1);
    this.rule.fillRect(this._cx - rw / 2, nameY + (compact ? 10 : 15), rw, 2);
    this._applyLight();
  }

  /** Dokunuşla atla (ilk 600 ms içinde yok sayılır; açılış sesi / logo ilk anda kesilmesin). */
  _skip() {
    if (this._leaving || this._done) return;
    const now = this.time && typeof this.time.now === 'number' ? this.time.now : 0;
    if (now - this._startAt < SPLASH_MS.skipAfter) return;
    this._next();
  }

  /** Giriş ekranına geç (tek sefer). Kısa karartma + sahne başlatma; yedek zamanlayıcı yoksa doğrudan başlatır. */
  _next() {
    if (this._done) return;
    this._done = true;
    this._leaving = true;
    if (this.input) this.input.enabled = false;
    const go = () => { this.scene.start('AuthScene'); };
    const dur = this._ms ? this._ms(SPLASH_MS.out) : SPLASH_MS.out;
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
