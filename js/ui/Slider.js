// =====================================================================
// VANTAGE: World PvP - js/ui/Slider.js
// Yatay kaydırıcı (Ayarlar ekranı): etiket + yüzde + iz çubuğu + köşeli tuş kolu.
//   - İz çubuğuna dokun / sürükle; sürükleme iz dışında da sürer ve her yerde biter
//   - Parmak için geniş görünmez dokunma alanı (Revizyon B1: 48 px yükseklik = TOUCH.min; iz çubuğunun ortasına hizalı)
//   - Bırakınca onRelease (EFEKT için örnek ses)
// Kendi giriş dinleyicilerini destroy() ile temizler.
// =====================================================================
import { COLORS, text, rect } from './Widgets.js';
import { THEME, THEME_CSS } from './Theme.js';
import { PAL } from './Plates.js';

export const SLIDER_TRACK_H = 8;
export const SLIDER_HEIGHT = 44; // etiket + iz çubuğu + dokunma payı
export const SLIDER_HIT_H = 48;  // görünmez dokunma alanı yüksekliği (Revizyon B1: eskiden 34; TOUCH.min = 48)

export class Slider {
  /**
   * @param {Phaser.Scene} scene
   * @param {{label:string, get:()=>number, set:(v:number)=>void, onRelease?:()=>void, depth?:number}} opts
   */
  constructor(scene, opts) {
    this.scene = scene;
    this.get = opts.get;
    this.set = opts.set;
    this.onRelease = opts.onRelease || null;
    const depth = opts.depth ?? 12;
    this.x = 0;
    this.y = 0;
    this.w = 200;
    this._drag = false;
    this.lbl = text(scene, 0, 0, opts.label, 12, THEME_CSS.textDim, true, depth);
    this.val = text(scene, 0, 0, '0%', 12, THEME_CSS.text, true, depth).setOrigin(1, 0);
    this.track = rect(scene, 0, 0, this.w, SLIDER_TRACK_H, COLORS.bar, 1, depth);
    this.fill = rect(scene, 0, 0, 1, SLIDER_TRACK_H, PAL.info, 1, depth + 1);
    this.knob = scene.add.rectangle(0, 0, 14, 22, THEME.text, 1).setDepth(depth + 2);
    this.knob.setStrokeStyle(2, THEME.shadow, 1);
    this.hit = rect(scene, 0, 0, this.w + 20, SLIDER_HIT_H, 0xffffff, 0.001, depth + 3);
    this.hit.setInteractive({ useHandCursor: true });
    this.hit.on('pointerdown', (pointer) => {
      this._drag = true;
      this._dragTo(pointer);
    });
    this._onMove = (pointer) => this._dragTo(pointer);
    this._onUp = () => this._end();
    scene.input.on('pointermove', this._onMove);
    scene.input.on('pointerup', this._onUp);
    scene.input.on('pointerupoutside', this._onUp);
  }

  /** Sol üst köşe (x, y) ve iz çubuğu genişliği. Yükseklik: SLIDER_HEIGHT. */
  setLayout(x, y, w) {
    this.x = x;
    this.y = y;
    this.w = Math.max(60, w);
    this.lbl.setPosition(x, y);
    this.val.setPosition(x + this.w, y);
    this.track.setPosition(x, y + 22).setSize(this.w, SLIDER_TRACK_H);
    this.fill.setPosition(x, y + 22);
    this.hit.setPosition(x - 10, y + 22 + SLIDER_TRACK_H / 2 - SLIDER_HIT_H / 2).setSize(this.w + 20, SLIDER_HIT_H); // iz çubuğunun ortasına hizalı
    if (this.hit.input && this.hit.input.hitArea && this.hit.input.hitArea.setSize) this.hit.input.hitArea.setSize(this.w + 20, SLIDER_HIT_H);
    this.refresh();
  }

  _dragTo(pointer) {
    if (!this._drag) return;
    const v = Math.max(0, Math.min(1, (pointer.x - this.x) / this.w));
    this.set(Math.round(v * 100) / 100);
    this.refresh();
  }

  _end() {
    if (!this._drag) return;
    this._drag = false;
    if (this.onRelease) this.onRelease();
  }

  refresh() {
    const v = Math.max(0, Math.min(1, Number(this.get()) || 0));
    this.fill.setSize(Math.max(1, Math.round(this.w * v)), SLIDER_TRACK_H);
    this.knob.setPosition(this.x + this.w * v, this.y + 22 + SLIDER_TRACK_H / 2);
    const label = `${Math.round(v * 100)}%`;
    if (this.val.text !== label) this.val.setText(label);
  }

  setVisible(v) {
    for (const o of [this.lbl, this.val, this.track, this.fill, this.knob, this.hit]) o.setVisible(v);
    return this;
  }

  destroy() {
    this.scene.input.off('pointermove', this._onMove);
    this.scene.input.off('pointerup', this._onUp);
    this.scene.input.off('pointerupoutside', this._onUp);
    for (const o of [this.lbl, this.val, this.track, this.fill, this.knob, this.hit]) o.destroy();
  }
}
