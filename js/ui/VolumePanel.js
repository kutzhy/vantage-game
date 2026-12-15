// =====================================================================
// VANTAGE: World PvP - js/ui/VolumePanel.js
// Ses ayarları paneli (hem ana menüde hem oyun içi HUD'da kullanılır):
//   - MÜZİK kaydırıcısı
//   - EFEKT kaydırıcısı
//   - SESİ KAPAT / AÇ ve TİTREŞİM AÇIK / KAPALI düğmeleri
//
// Kaydırıcı: iz çubuğuna dokun / sürükle. Bırakınca (EFEKT için) örnek
// ses çalar. Panel kendi giriş dinleyicilerini destroy() ile temizler.
// =====================================================================
import { COLORS, FONT, RES, button } from './Widgets.js';
import { fs, THEME, THEME_CSS } from './Theme.js';
import { Haptics } from '../utils/Haptics.js';
import { plate, PAL } from './Plates.js';

// Revizyon 39: tüm dokunma hedefleri >= 48 px, aralar >= 8 px (Apple 44 pt / Material 48 dp)
const W = 296;
const H = 252;
const PAD = 16;
const BTN_W = 128;
const BTN_H = 48;
const HIT_H = 48; // kaydırıcı dokunma alanı yüksekliği
/** Testler ve yerleşim kontrolü için ölçüler. */
export const VOLUME_LAYOUT = Object.freeze({ W, H, PAD, BTN_W, BTN_H, HIT_H });
const TRACK_W = W - PAD * 2;
const TRACK_H = 8;

export class VolumePanel {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../utils/AudioManager.js').AudioManager} audio
   * @param {{depth?:number, reg?:(obj:any, depth:number)=>any}} [opts]
   *        reg: nesneyi kaydeden/derinliğini ayarlayan işlev (HUD kendi _reg'ini verir)
   */
  constructor(scene, audio, opts = {}) {
    this.scene = scene;
    this.audio = audio;
    this.depth = opts.depth ?? 80;
    this.reg = opts.reg || ((obj, d) => obj.setDepth(d));
    this.open = false;
    this.x = 0;
    this.y = 0;
    this._drag = null;
    this._unsubs = [];
    this._objs = [];

    this.bg = this._add(scene.add.rectangle(0, 0, W, H, COLORS.panel, 1).setOrigin(0, 0), 0);
    this.bg.setInteractive(); // dokunuşu alttaki haritaya geçirme
    plate(scene, this.bg, {
      style: 'panel',
      accent: PAL.info,
      register: (g) => this._add(g, 0.5),
    });

    this.title = this._text('SES AYARLARI', 13, THEME_CSS.iceSoft, 1);
    // Panel / tuş süsü grafikleri de reg'ten geçer: HUD'da ana (dünya) kameradan gizlenir
    const deco = (g) => this._add(g, 2.5);
    this.closeBtn = button(scene, 'X', 48, 48, () => this.setOpen(false), {
      depth: this.depth + 2, size: 14, fill: COLORS.btn, audio, register: deco,
    });
    this._addBtn(this.closeBtn);

    this.music = this._makeSlider('MÜZİK', () => audio.getMusicVolume(), (v) => audio.setMusicVolume(v), null);
    this.sfx = this._makeSlider('EFEKT', () => audio.getSfxVolume(), (v) => audio.setSfxVolume(v), () => audio.play('click'));

    this.muteBtn = button(scene, 'SESİ KAPAT', BTN_W, BTN_H, () => audio.toggleMute(), {
      depth: this.depth + 2, size: 11, fill: COLORS.btn, register: deco,
    });
    this.hapticBtn = button(scene, 'TİTREŞİM', BTN_W, BTN_H, () => {
      // Ayarlar servisi varsa tek kaynak odur (titreşim seviyesi kalıcı saklanır); yoksa doğrudan servis
      const st = scene.registry && scene.registry.get ? scene.registry.get('settings') : null;
      if (st) st.set('haptics', Haptics.isEnabled() ? 'off' : (Haptics.lastOnLevel || 'normal')); // açarken SON seviye (GÜÇLÜ/HAFİF korunur)
      else Haptics.setEnabled(!Haptics.isEnabled());
      this.refresh();
    }, { depth: this.depth + 2, size: 11, fill: COLORS.btn, audio, register: deco });
    this._addBtn(this.muteBtn);
    this._addBtn(this.hapticBtn);

    // Sürükleme: iz çubuğunda başlar, her yerde sürer, her yerde biter
    this._onMove = (pointer) => this._dragTo(pointer);
    this._onUp = () => this._endDrag();
    scene.input.on('pointermove', this._onMove);
    scene.input.on('pointerup', this._onUp);
    scene.input.on('pointerupoutside', this._onUp);

    this._unsubs.push(audio.on('change', () => this.refresh()));
    this.setOpen(false);
  }

  // -------------------------------------------------------------------
  // NESNE YARDIMCILARI
  // -------------------------------------------------------------------
  _add(obj, dz = 0) {
    this.reg(obj, this.depth + dz);
    this._objs.push(obj);
    return obj;
  }

  _addBtn(btn) {
    this.reg(btn.bg, this.depth + 2);
    this.reg(btn.txt, this.depth + 3);
    this._objs.push(btn);
  }

  _text(str, size, color, dz = 1) {
    const t = this.scene.add.text(0, 0, str, {
      fontFamily: FONT,
      fontSize: `${fs(size)}px`,
      color,
      fontStyle: '600',
      resolution: RES,
    });
    return this._add(t, dz);
  }

  _makeSlider(label, get, set, onRelease) {
    const s = { label, get, set, onRelease };
    s.lbl = this._text(label, 11, THEME_CSS.textDim);
    s.val = this._text('0%', 11, THEME_CSS.text);
    s.track = this._add(this.scene.add.rectangle(0, 0, TRACK_W, TRACK_H, COLORS.bar, 1).setOrigin(0, 0), 1);
    s.fill = this._add(this.scene.add.rectangle(0, 0, 1, TRACK_H, PAL.info, 1).setOrigin(0, 0), 2);
    s.knob = this._add(this.scene.add.rectangle(0, 0, 18, 28, THEME.text, 1), 3); // köşeli tuş kolu (parmağa uygun)
    s.knob.setStrokeStyle(2, THEME.shadow, 1);
    // Parmak için geniş, görünmez dokunma alanı (48 px yüksek; iki kaydırıcının alanları kesişmez)
    s.hit = this._add(this.scene.add.rectangle(0, 0, TRACK_W + 24, HIT_H, 0xffffff, 0.001).setOrigin(0, 0), 4);
    s.hit.setInteractive({ useHandCursor: true });
    s.hit.on('pointerdown', (pointer) => {
      this._drag = s;
      this._dragTo(pointer);
    });
    return s;
  }

  // -------------------------------------------------------------------
  // SÜRÜKLEME
  // -------------------------------------------------------------------
  _trackLeft() { return this.x + PAD; }

  _dragTo(pointer) {
    const s = this._drag;
    if (!s || !this.open) return;
    const v = Math.max(0, Math.min(1, (pointer.x - this._trackLeft()) / TRACK_W));
    s.set(Math.round(v * 100) / 100);
  }

  _endDrag() {
    const s = this._drag;
    this._drag = null;
    if (s && s.onRelease) s.onRelease();
  }

  // -------------------------------------------------------------------
  // GÖRÜNÜM
  // -------------------------------------------------------------------
  setOpen(v) {
    this.open = !!v;
    for (const o of this._objs) {
      if (o.setVisible) o.setVisible(this.open);
    }
    if (this.open) this.refresh();
    else this._drag = null;
  }

  toggle() { this.setOpen(!this.open); }

  /** Verilen güvenli dikdörtgenin (left, top, w, h) ortasına yerleştirir (oyun içi: MENÜ penceresinden açılınca). */
  placeCenter(left, top, w, h) {
    const x = Math.max(left + 8, Math.round(left + (w - W) / 2));
    const y = Math.max(top + 8, Math.round(top + (h - H) / 2));
    this.setPos(x, y);
  }

  /** Sağ üst köşesi (rx, ry) olacak şekilde yerleştirir; ekran dışına taşmaz. */
  placeTopRight(rx, ry, screenW, screenH) {
    const x = Math.max(8, Math.min(rx - W, screenW - W - 8));
    const y = Math.max(8, Math.min(ry, screenH - H - 8));
    this.setPos(x, y);
  }

  setPos(x, y) {
    this.x = x;
    this.y = y;
    this.bg.setPosition(x, y);
    this.title.setPosition(x + PAD, y + 22);
    this.closeBtn.setPos(x + W - 48 - 6, y + 6);
    this._placeSlider(this.music, y + 60);
    this._placeSlider(this.sfx, y + 122);
    this.muteBtn.setPos(x + PAD, y + H - PAD - BTN_H);
    this.hapticBtn.setPos(x + W - PAD - BTN_W, y + H - PAD - BTN_H);
    this.refresh();
  }

  _placeSlider(s, top) {
    const x = this._trackLeft();
    s.lbl.setPosition(x, top);
    s.val.setPosition(x + TRACK_W - 36, top);
    s.track.setPosition(x, top + 30);
    s.fill.setPosition(x, top + 30);
    s.hit.setPosition(x - 12, top + 30 + TRACK_H / 2 - HIT_H / 2);
  }

  _refreshSlider(s) {
    const v = s.get();
    s.fill.setSize(Math.max(1, Math.round(TRACK_W * v)), TRACK_H);
    s.knob.setPosition(this._trackLeft() + TRACK_W * v, s.track.y + TRACK_H / 2);
    const label = `${Math.round(v * 100)}%`;
    if (s.val.text !== label) s.val.setText(label);
  }

  refresh() {
    this._refreshSlider(this.music);
    this._refreshSlider(this.sfx);
    const muted = this.audio.isMuted();
    this.muteBtn.setLabel(muted ? 'SESİ AÇ' : 'SESİ KAPAT');
    this.muteBtn.setFill(muted ? COLORS.btnDanger : COLORS.btn);
    const hOn = Haptics.isEnabled();
    this.hapticBtn.setLabel(hOn ? 'TİTREŞİM: AÇIK' : 'TİTREŞİM: KAPALI');
    this.hapticBtn.setFill(hOn ? COLORS.btnGood : COLORS.btn);
  }

  destroy() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    const input = this.scene && this.scene.input;
    if (input) {
      input.off('pointermove', this._onMove);
      input.off('pointerup', this._onUp);
      input.off('pointerupoutside', this._onUp);
    }
    for (const o of this._objs) {
      if (o && o.destroy) o.destroy();
    }
    this._objs = [];
  }
}
