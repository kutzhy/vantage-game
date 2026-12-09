// =====================================================================
// VANTAGE: World PvP - js/ui/SettingRows.js
// Ayarlar ekranının satır bileşenleri (Revizyon 35). Her satır tek bir ayarı gösterir; hepsi aynı arayüzü paylaşır:
//
//   row.measure(w)          : satırın yüksekliği (px). Gizli satır 0 döner
//   row.place(x, y, w)      : satırı yerleştirir (kaydırma = yeniden yerleştirme)
//   row.setVisible(v)       : ekran dışı / başka sekme için gizler
//   row.setHidden(v)        : mantıksal gizleme (yer kaplamaz)
//   row.refresh()           : değerleri / etiketleri yeniler
//   row.destroy()
//
// Türler: SegmentedRow (2-5 seçenekli seçici) · ToggleRow (AÇIK / KAPALI) · SliderRow (0-100%) · ButtonRow (1-2 eylem düğmesi)
//         · InfoRow (yalnızca metin).
// Satırlar kaydırılan listede yaşar; ekranın üstündeki opak başlık / sekme şeridi taşan satırları örter.
// =====================================================================
import { COLORS, text, rect, button } from './Widgets.js';
import { THEME, THEME_CSS } from './Theme.js';
import { Slider, SLIDER_HEIGHT } from './Slider.js';
import { estimateLines } from './Modal.js';

const LABEL = 13;
const DESC = 11;
const LINE = 14;
// Revizyon 39: düğme 44 px yüksek (dokunma alanı 48'e tamamlanır), satır içi dikey boşluk 10 px: komşu satırların dokunma alanları >= 8 px aralıklı
export const BTN_H = 44;
export const PAD_Y = 10;

/** Açıklama metninin tahmini yüksekliği (kelime sarmalı ile). */
const descHeight = (str, w) => (str ? estimateLines(str, DESC, w) * LINE : 0);

class Row {
  constructor(scene, opts) {
    this.scene = scene;
    this.depth = opts.depth ?? 12;
    this.hidden = false;
    this.x = 0;
    this.y = 0;
    this.w = 0;
    this.divider = rect(scene, 0, 0, 10, 1, THEME.line, 0.6, this.depth - 1);
    this.dividerOn = opts.divider !== false;
    this.parts = [];
  }

  _add(o) {
    this.parts.push(o);
    return o;
  }

  setHidden(v) {
    this.hidden = !!v;
    if (this.hidden) this.setVisible(false);
  }

  setVisible(v) {
    const on = !!v && !this.hidden;
    this.divider.setVisible(on && this.dividerOn);
    this._vis(on);
  }

  _vis() { /* alt sınıf */ }

  _placeDivider(x, y, w, h) {
    this.divider.setPosition(x, y + h - 1).setSize(w, 1);
  }

  refresh() { /* alt sınıf */ }

  destroy() {
    this.divider.destroy();
    this._kill();
  }

  _kill() { /* alt sınıf */ }
}

// ---------------------------------------------------------------------
export class SegmentedRow extends Row {
  /**
   * @param {{label:string, desc?:string|(()=>string), options:Array<[any,string]>, get:()=>any, set:(v:any)=>void, audio?:object,
   *          forced?:()=>any}} o
   *   forced (Revizyon 52, GÜÇ MODU kilidi): undefined / null dışında bir değer dönerse satır o değere KİLİTLENİR: o seçenek vurgulanır,
   *   düğmeler pasif (soluk) olur ve dokunuş ayarı değiştirmez. Kullanıcının kendi seçimi (get) dokunulmadan saklı kalır.
   */
  constructor(scene, o) {
    super(scene, o);
    this.kind = 'segmented';
    this.forcedSrc = o.forced || null;
    this.getV = o.get;
    this.setV = o.set;
    this.options = o.options;
    this.descSrc = o.desc || '';
    this.lbl = this._add(text(scene, 0, 0, o.label, LABEL, THEME_CSS.text, true, this.depth));
    this.desc = this._add(text(scene, 0, 0, '', DESC, THEME_CSS.textDim, false, this.depth));
    this.btns = o.options.map(([value, label]) => button(scene, label, 80, BTN_H - 2, () => this._pick(value), {
      depth: this.depth, size: 11, audio: o.audio, fill: COLORS.btn,
    }));
    this.refresh();
  }

  _text() { return typeof this.descSrc === 'function' ? this.descSrc() : this.descSrc; }

  /** Kilit değeri (yoksa undefined). */
  forced() {
    const f = this.forcedSrc ? this.forcedSrc() : null;
    return f === null || f === undefined ? undefined : f;
  }

  _pick(v) {
    if (this.forced() !== undefined) return; // GÜÇ MODU kilidi: dokunuş yok sayılır
    this.setV(v);
    this.refresh();
  }

  measure(w) {
    if (this.hidden) return 0;
    return PAD_Y + 17 + descHeight(this._text(), w) + 6 + BTN_H + PAD_Y + 2;
  }

  place(x, y, w) {
    const h = this.measure(w);
    this.x = x; this.y = y; this.w = w;
    this.lbl.setPosition(x, y + PAD_Y);
    const d = this._text();
    this.desc.setText(d).setWordWrapWidth(w).setPosition(x, y + PAD_Y + 17);
    const by = y + PAD_Y + 17 + descHeight(d, w) + 6;
    const n = this.btns.length;
    const gap = 6;
    const bw = Math.floor((w - gap * (n - 1)) / n);
    this.btns.forEach((b, i) => b.resize(bw, BTN_H - 2).setPos(x + i * (bw + gap), by));
    this._placeDivider(x, y, w, h);
    return h;
  }

  _vis(on) {
    this.lbl.setVisible(on);
    this.desc.setVisible(on && !!this._text());
    this.btns.forEach((b) => b.setVisible(on));
  }

  refresh() {
    const f = this.forced();
    const cur = f !== undefined ? f : this.getV();
    this.options.forEach(([value], i) => {
      this.btns[i].setFill(value === cur ? COLORS.btnActive : COLORS.btn);
      this.btns[i].setEnabled(f === undefined);
    });
    this.desc.setText(this._text());
  }

  _kill() {
    this.parts.forEach((p) => p.destroy());
    this.btns.forEach((b) => b.destroy());
  }
}

// ---------------------------------------------------------------------
export class ToggleRow extends Row {
  /** @param {{label:string, desc?:string|(()=>string), get:()=>boolean, set:(v:boolean)=>void, audio?:object, onLabel?:string, offLabel?:string}} o */
  constructor(scene, o) {
    super(scene, o);
    this.kind = 'toggle';
    this.getV = o.get;
    this.setV = o.set;
    this.onLabel = o.onLabel || 'AÇIK';
    this.offLabel = o.offLabel || 'KAPALI';
    this.descSrc = o.desc || '';
    this.lbl = this._add(text(scene, 0, 0, o.label, LABEL, THEME_CSS.text, true, this.depth));
    this.desc = this._add(text(scene, 0, 0, '', DESC, THEME_CSS.textDim, false, this.depth));
    this.btn = button(scene, this.offLabel, 104, BTN_H, () => { this.setV(!this.getV()); this.refresh(); }, {
      depth: this.depth, size: 12, audio: o.audio, fill: COLORS.btn,
    });
    this.refresh();
  }

  _text() { return typeof this.descSrc === 'function' ? this.descSrc() : this.descSrc; }

  _textW(w) { return Math.max(100, w - 104 - 14); }

  measure(w) {
    if (this.hidden) return 0;
    return Math.max(PAD_Y + 17 + descHeight(this._text(), this._textW(w)), BTN_H) + PAD_Y * 2;
  }

  place(x, y, w) {
    const h = this.measure(w);
    this.x = x; this.y = y; this.w = w;
    this.lbl.setPosition(x, y + PAD_Y);
    this.desc.setText(this._text()).setWordWrapWidth(this._textW(w)).setPosition(x, y + PAD_Y + 17);
    this.btn.resize(104, BTN_H).setPos(x + w - 104, y + Math.round((h - BTN_H) / 2));
    this._placeDivider(x, y, w, h);
    return h;
  }

  _vis(on) {
    this.lbl.setVisible(on);
    this.desc.setVisible(on && !!this._text());
    this.btn.setVisible(on);
  }

  refresh() {
    const on = !!this.getV();
    this.btn.setLabel(on ? this.onLabel : this.offLabel);
    this.btn.setFill(on ? COLORS.btnActive : COLORS.btn);
    this.desc.setText(this._text());
  }

  _kill() {
    this.parts.forEach((p) => p.destroy());
    this.btn.destroy();
  }
}

// ---------------------------------------------------------------------
export class SliderRow extends Row {
  /** @param {{label:string, desc?:string, get:()=>number, set:(v:number)=>void, onRelease?:()=>void}} o */
  constructor(scene, o) {
    super(scene, o);
    this.kind = 'slider';
    this.descSrc = o.desc || '';
    this.slider = new Slider(scene, { label: o.label, get: o.get, set: o.set, onRelease: o.onRelease, depth: this.depth });
    this.desc = this._add(text(scene, 0, 0, '', DESC, THEME_CSS.textDim, false, this.depth));
  }

  measure(w) {
    if (this.hidden) return 0;
    return PAD_Y + SLIDER_HEIGHT + descHeight(this.descSrc, w) + PAD_Y;
  }

  place(x, y, w) {
    const h = this.measure(w);
    this.x = x; this.y = y; this.w = w;
    this.slider.setLayout(x, y + PAD_Y, w);
    this.desc.setText(this.descSrc).setWordWrapWidth(w).setPosition(x, y + PAD_Y + SLIDER_HEIGHT);
    this._placeDivider(x, y, w, h);
    return h;
  }

  _vis(on) {
    const s = this.slider;
    [s.lbl, s.val, s.track, s.fill, s.knob, s.hit].forEach((o) => o.setVisible(on));
    this.desc.setVisible(on && !!this.descSrc);
  }

  refresh() { this.slider.refresh(); }

  _kill() {
    this.parts.forEach((p) => p.destroy());
    this.slider.destroy();
  }
}

// ---------------------------------------------------------------------
export class ButtonRow extends Row {
  /**
   * @param {{buttons:Array<{key:string,label:string,fill?:number,icon?:string,onTap:()=>void}>, desc?:string, audio?:object, padTop?:number}} o
   *   padTop: satırın üstüne eklenen boşluk (tehlikeli eylem satırı diğer düğmelerden uzak dursun diye)
   */
  constructor(scene, o) {
    super(scene, o);
    this.kind = 'buttons';
    this.descSrc = o.desc || '';
    this.padTop = o.padTop || 0;
    this.desc = this._add(text(scene, 0, 0, '', DESC, THEME_CSS.textDim, false, this.depth));
    this.btns = {};
    this.list = o.buttons.map((b) => {
      const btn = button(scene, b.label, 120, BTN_H, b.onTap, {
        depth: this.depth, size: 12, audio: o.audio, fill: b.fill ?? COLORS.btn, icon: b.icon,
      });
      this.btns[b.key] = btn;
      return btn;
    });
  }

  measure(w) {
    if (this.hidden) return 0;
    return this.padTop + PAD_Y + descHeight(this.descSrc, w) + (this.descSrc ? 4 : 0) + BTN_H + PAD_Y;
  }

  place(x, y, w) {
    const h = this.measure(w);
    this.x = x; this.y = y; this.w = w;
    let by = y + this.padTop + PAD_Y;
    if (this.descSrc) {
      this.desc.setText(this.descSrc).setWordWrapWidth(w).setPosition(x, by);
      by += descHeight(this.descSrc, w) + 4;
    }
    const n = this.list.length;
    const gap = 8;
    const bw = Math.floor((w - gap * (n - 1)) / n);
    this.list.forEach((b, i) => b.resize(bw, BTN_H).setPos(x + i * (bw + gap), by));
    this._placeDivider(x, y, w, h);
    return h;
  }

  _vis(on) {
    this.desc.setVisible(on && !!this.descSrc);
    this.list.forEach((b) => b.setVisible(on));
  }

  _kill() {
    this.parts.forEach((p) => p.destroy());
    this.list.forEach((b) => b.destroy());
  }
}

// ---------------------------------------------------------------------
export class InfoRow extends Row {
  /** @param {{text:string, color?:string, size?:number, bold?:boolean}} o */
  constructor(scene, o) {
    super(scene, { ...o, divider: o.divider ?? false });
    this.kind = 'info';
    this.size = o.size ?? 12;
    this.txt = this._add(text(scene, 0, 0, o.text || '', this.size, o.color ?? THEME_CSS.textSoft, !!o.bold, this.depth));
  }

  setText(s) { this.txt.setText(s); return this; }

  measure(w) {
    if (this.hidden || !this.txt.text) return 0;
    return estimateLines(this.txt.text, this.size, w) * (this.size + 3) + 8;
  }

  place(x, y, w) {
    const h = this.measure(w);
    this.x = x; this.y = y; this.w = w;
    this.txt.setWordWrapWidth(w).setPosition(x, y + 4);
    this._placeDivider(x, y, w, h);
    return h;
  }

  _vis(on) { this.txt.setVisible(on && !!this.txt.text); }

  _kill() { this.parts.forEach((p) => p.destroy()); }
}
