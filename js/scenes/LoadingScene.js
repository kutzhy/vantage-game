// =====================================================================
// VANTAGE: World PvP - js/scenes/LoadingScene.js
// Revizyon 56: YÜKLEME EKRANI (Seçenek 1A). GameScene açılırken (sunucuya bağlanma + lobiye girme) üstüne BİNEN ayrı bir sahne
// (scene.launch): GameScene'in kamerası / HUD'una dokunmaz.
//   - Alt kısımda ince, mat, KARE UÇLU ilerleme çubuğu + yüzde (gerçek adımlardan: bağlandı %55, lobiye girildi %100).
//   - Üstünde 4 saniyede bir değişen askeri ipucu (data/loadingTips.js).
//   - Yükleme 250 ms'den kısa sürerse HİÇ görünmez (yanıp sönme yok); bitince kısa kararma ile kapanır.
//   - Dokunuşları alttaki sahneye geçirmez. "Hareketi azalt": ipucu soluk geçişi ve kararma anında olur.
// Düşük maliyet: tüm nesneler bir kez kurulur; karede yalnızca çubuk genişliği / yüzde yazısı değişir.
// =====================================================================
import Phaser from 'phaser';
import { NET_STATUS } from '../systems/Emitter.js';
import { text, title, rect } from '../ui/Widgets.js';
import { THEME_CSS } from '../ui/Theme.js';
import { runtime } from '../ui/UiRuntime.js';
import { applySafeViewport } from '../ui/Layout.js';
import {
  LOADING_TIPS, TIP_FADE_MS, SHOW_AFTER_MS, GIVE_UP_MS,
  tipIndex, loadingTarget, easeProgress, loadingPercent, loadingStatus,
} from '../data/loadingTips.js';

const BASE = 0x12150e;      // mat koyu zeytin zemin
const TRACK = 0x252a1d;     // çubuk yuvası
const FILL = 0x8a9a45;      // haki dolgu (THEME.green)
const BAR_H = 6;
const DEPTH = 5000;

export class LoadingScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LoadingScene' });
  }

  create() {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this._t0 = this.time && typeof this.time.now === 'number' ? this.time.now : 0;
    this._last = this._t0;
    this._progress = 0;
    this._shown = false;
    this._closing = false;
    this._done = false;
    this._offset = Math.floor((typeof Date !== 'undefined' ? Date.now() : 0) / 1000) % LOADING_TIPS.length;
    this._tip = -1;
    this._tipAt = this._t0;
    this._applySafe();

    this.bg = rect(this, 0, 0, this.w, this.h, BASE, 1, DEPTH);
    this.bg.setInteractive();                       // dokunuşları alttaki sahneye geçirmez
    this.brand = title(this, 0, 0, 'VANTAGE', 22, THEME_CSS.textDim, DEPTH + 1).setOrigin(0.5);
    this.tipLabel = text(this, 0, 0, 'İPUCU', 11, THEME_CSS.goldSoft, true, DEPTH + 1).setOrigin(0.5);
    this.tipText = text(this, 0, 0, '', 16, THEME_CSS.text, false, DEPTH + 1).setOrigin(0.5);
    this.tipText.setAlign('center');
    this.status = text(this, 0, 0, '', 11, THEME_CSS.textDim, true, DEPTH + 1).setOrigin(0, 1);
    this.pct = text(this, 0, 0, '0%', 12, THEME_CSS.text, true, DEPTH + 1).setOrigin(1, 1);
    this.track = this.add.graphics().setDepth(DEPTH + 1);
    this.fill = this.add.graphics().setDepth(DEPTH + 2);
    this.all = [this.bg, this.brand, this.tipLabel, this.tipText, this.status, this.pct, this.track, this.fill];

    this._layout();
    this._setTip(this._tip < 0 ? tipIndex(0, this._offset) : this._tip);
    this._setAlpha(0);                              // 250 ms dolana kadar görünmez
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => { if (this.scale) this.scale.off('resize', this._onResize, this); });
  }

  get calm() { return !!runtime.reduceMotion; }

  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._layout();
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    this.bg.setSize(W, H);
    const compact = H < 400;
    const bw = Math.min(W - (compact ? 48 : 96), 560);
    this._bar = { x: Math.round((W - bw) / 2), y: H - (compact ? 40 : 56), w: bw, h: BAR_H };
    this.brand.setPosition(W / 2, compact ? 34 : 56);
    this.tipLabel.setPosition(W / 2, Math.round(H * 0.4) - (compact ? 22 : 30));
    this.tipText.setFontSize(compact ? 14 : 17);
    this.tipText.setWordWrapWidth(Math.min(W - 64, 560));
    this.tipText.setPosition(W / 2, Math.round(H * 0.4) + (compact ? 10 : 16));
    this.status.setPosition(this._bar.x, this._bar.y - 8);
    this.pct.setPosition(this._bar.x + this._bar.w, this._bar.y - 8);
    this.track.clear();
    this.track.fillStyle(TRACK, 1);
    this.track.fillRect(this._bar.x, this._bar.y, this._bar.w, BAR_H);   // kare uçlu
    this._drawFill();
  }

  _drawFill() {
    const b = this._bar;
    this.fill.clear();
    const w = Math.round(b.w * this._progress);
    if (w <= 0) return;
    this.fill.fillStyle(FILL, 1);
    this.fill.fillRect(b.x, b.y, w, BAR_H);
  }

  _setAlpha(a) {
    for (const o of this.all) if (o && o.setAlpha) o.setAlpha(a);
    this._alpha = a;
  }

  _setTip(i) {
    this._tip = i;
    this.tipText.setText(LOADING_TIPS[i]);
  }

  /** Gerçek durum (saf okuma): sunucuya bağlandı mı, lobiye girildi mi? */
  _state() {
    const w = this.world;
    const connected = !!this.network && this.network.status === NET_STATUS.CONNECTED;
    const joined = !!w && (!!w.you || w.phase === 'playing');
    return { connected: connected || joined, joined };
  }

  update(time) {
    if (this._done) return;
    const now = typeof time === 'number' ? time : this._last;
    const dt = Math.max(0, now - this._last);
    this._last = now;
    const elapsed = now - this._t0;
    const st = this._state();

    if (this._closing) return;
    // Yükleme çok kısa sürdüyse ekran hiç açılmadan kapanır
    if (st.joined && !this._shown && elapsed < SHOW_AFTER_MS) { this._finish(true); return; }
    if (elapsed >= GIVE_UP_MS) { this._finish(false); return; }

    if (!this._shown && elapsed >= SHOW_AFTER_MS) { this._shown = true; this._setAlpha(1); }

    this._progress = easeProgress(this._progress, loadingTarget(st), dt);
    if (this._shown) {
      this._drawFill();
      const p = loadingPercent(this._progress);
      if (this.pct.text !== `${p}%`) this.pct.setText(`${p}%`);
      const s = loadingStatus(st);
      if (this.status.text !== s) this.status.setText(s);
      // 4 saniyede bir ipucu değişir
      const idx = tipIndex(elapsed, this._offset);
      if (idx !== this._tip) this._swapTip(idx);
    }
    if (st.joined && this._progress >= 0.999) this._finish(false);
  }

  _swapTip(idx) {
    const tw = this.tweens;
    if (this.calm || !tw || !tw.add) { this._setTip(idx); return; }
    tw.add({
      targets: this.tipText, alpha: 0, duration: TIP_FADE_MS,
      onComplete: () => { this._setTip(idx); tw.add({ targets: this.tipText, alpha: 1, duration: TIP_FADE_MS }); },
    });
  }

  /** Kapat: görünmüyorsa anında; görünüyorsa kısa kararma. Tek sefer. */
  _finish(instant) {
    if (this._closing) return;
    this._closing = true;
    const stop = () => { if (this._done) return; this._done = true; this.scene.stop(); };
    const tw = this.tweens;
    if (instant || this.calm || !tw || !tw.add || !this._shown) { stop(); return; }
    tw.add({ targets: this.all, alpha: 0, duration: 220, ease: 'Sine.easeIn', onComplete: stop });
    if (this.time && this.time.delayedCall) this.time.delayedCall(400, stop); // yedek
  }
}
