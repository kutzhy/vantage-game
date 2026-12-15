// =====================================================================
// VANTAGE: World PvP - js/ui/Modal.js
// Ortak pencere yöneticisi (Giriş ve Ayarlar ekranları):
//   - confirm({title, body, yesLabel, noLabel, danger, onYes}) : onay penceresi (tehlikeli işlemde kırmızı düğme)
//   - info({title, body})                                      : tek düğmeli bilgi penceresi
//   - pages({title, pages})                                    : sayfalı metin penceresi (Gizlilik / Şartlar)
// Arka plana dokunmak pencereyi KAPATMAZ (yanlışlıkla kapanmasın / silme onayı atlanmasın); alttaki ekran dokunuşu almaz.
// Pencere boyu içeriğe göre hesaplanır ve ekrana sığdırılır (küçük ekranda yazı en çok 10 px'e kadar küçülür).
// =====================================================================
import { COLORS, text, title as titleText, rect, button } from './Widgets.js';
import { THEME, THEME_CSS } from './Theme.js';
import { plate, PAL } from './Plates.js';
import { makeIcon } from './Icons.js';

const PAD = 16;
const HEAD_H = 46;
const BTN_H = 44;
const FOOT_H = BTN_H + 18;
const CHAR_EM = 0.52; // ortalama karakter genişliği (em); Rajdhani dar bir yazı tipidir, pay bırakıldı

/** Metnin kaç satır tutacağının (kelime sarmalı) temkinli tahmini. */
export function estimateLines(str, size, wrapW) {
  const perLine = Math.max(8, Math.floor(wrapW / (size * CHAR_EM)));
  let lines = 0;
  for (const para of String(str).split('\n')) {
    if (!para.trim()) { lines += 1; continue; }
    const words = para.split(/\s+/).filter(Boolean);
    let cur = 0;
    let n = 1;
    for (const w of words) {
      const add = cur === 0 ? w.length : cur + 1 + w.length;
      if (add > perLine && cur > 0) { n += 1; cur = w.length; } else cur = add;
    }
    lines += n;
  }
  return lines;
}

export class ModalHost {
  /**
   * @param {Phaser.Scene} scene
   * @param {{audio?:object, depth?:number}} [opts]
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.audio = opts.audio || null;
    this.depth = opts.depth ?? 80;
    this.state = null;
  }

  get isOpen() { return !!this.state; }

  close() {
    if (!this.state) return;
    for (const o of this.state.objs) if (o && o.destroy) o.destroy();
    this.state = null;
  }

  /** Ortak iskelet: karartma + panel + başlık. */
  _frame(pw, ph, heading, accent) {
    this.close();
    const sc = this.scene;
    const W = sc.w ?? sc.scale.width;
    const H = sc.h ?? sc.scale.height;
    const d = this.depth;
    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    const dim = add(rect(sc, 0, 0, W, H, THEME.shadow, 0.8, d));
    dim.setInteractive();
    const px = Math.round((W - pw) / 2);
    const py = Math.round(Math.max(6, (H - ph) / 2));
    const panel = add(rect(sc, px, py, pw, ph, COLORS.panel, 1, d + 1));
    panel.setInteractive();
    plate(sc, panel, { style: 'panel', accent });
    const head = add(titleText(sc, W / 2, py + 12, heading, 17, THEME_CSS.goldSoft, d + 2));
    head.setOrigin(0.5, 0);
    this.state = { objs, buttons: [], px, py, pw, ph, head, body: null, W, H };
    return { add, px, py };
  }

  /** Gövde yazısı + yazı boyu: ekrana sığana kadar küçülür (en az 10 px). */
  _body(add, str, px, py, pw, availH, color = THEME_CSS.text) {
    let size = 13;
    const wrapW = pw - PAD * 2;
    while (size > 10 && estimateLines(str, size, wrapW) * size * 1.35 > availH) size -= 1;
    const body = add(text(this.scene, px + PAD, py + HEAD_H, str, size, color, false, this.depth + 2));
    body.setWordWrapWidth(wrapW);
    body.setLineSpacing(3);
    body.setAlign('left');
    return { body, size, need: estimateLines(str, size, wrapW) * (size * 1.35 + 3) };
  }

  /** Yükseklik: gövde ihtiyacına göre; ekrandan taşmaz. */
  _fitHeight(str, wanted, foot = FOOT_H) {
    const sc = this.scene;
    const H = sc.h ?? sc.scale.height;
    const pw = Math.min(wanted, (sc.w ?? sc.scale.width) - 24);
    const wrapW = pw - PAD * 2;
    const need = estimateLines(str, 13, wrapW) * (13 * 1.35 + 3);
    const ph = Math.min(H - 12, Math.max(140, HEAD_H + need + foot + 6));
    return { pw, ph };
  }

  /**
   * Onay penceresi.
   * @param {{title:string, body:string, yesLabel?:string, noLabel?:string, danger?:boolean, onYes?:()=>void, onNo?:()=>void}} o
   */
  confirm(o) {
    const { pw, ph } = this._fitHeight(o.body, 460);
    const { add, px, py } = this._frame(pw, ph, o.title, o.danger ? PAL.danger : PAL.info);
    const availH = ph - HEAD_H - FOOT_H;
    const bodyInfo = this._body(add, o.body, px, py, pw, availH);
    const bw = Math.floor((pw - PAD * 2 - 8) / 2);
    const by = py + ph - FOOT_H + 6;
    const no = add(button(this.scene, o.noLabel || 'VAZGEÇ', bw, BTN_H, () => {
      this.close();
      if (o.onNo) o.onNo();
    }, { depth: this.depth + 3, size: 14, audio: this.audio }));
    const yes = add(button(this.scene, o.yesLabel || 'ONAYLA', bw, BTN_H, () => {
      this.close();
      if (o.onYes) o.onYes();
    }, { depth: this.depth + 3, size: 14, fill: o.danger ? COLORS.btnDanger : COLORS.btnGood, audio: this.audio }));
    no.setPos(px + PAD, by);
    yes.setPos(px + PAD + bw + 8, by);
    this.state.buttons = [no, yes];
    this.state.kind = 'confirm';
    this.state.bodyText = bodyInfo.body; // Revizyon 47: eğitim bitiş kartı geri sayımı gövde yazısını günceller
    this.state.yes = yes;
    this.state.no = no;
    return this.state;
  }

  /**
   * Revizyon 58: onay penceresinde AYRI bedel satırı: solda "BEDEL", sağda Jeton rozeti + miktar (ya da ÜCRETSİZ).
   * Düğmelerin hemen üstüne yerleşir; confirm() sonrası çağrılır.
   */
  costRow(cost, label = 'BEDEL') {
    const st = this.state;
    if (!st) return null;
    const sc = this.scene;
    const d = this.depth;
    const y = st.py + st.ph - FOOT_H - 26;
    const rx = st.px + st.pw - PAD;
    const objs = [];
    const keep = (o) => { st.objs.push(o); objs.push(o); return o; };
    keep(rect(sc, st.px + PAD, y - 4, st.pw - PAD * 2, 28, THEME.panel, 1, d + 2, THEME.steel));
    keep(text(sc, st.px + PAD + 8, y + 2, label, 12, THEME_CSS.textDim, true, d + 3));
    if (cost > 0) {
      const t = keep(text(sc, rx - 8, y + 1, `${cost} JETON`, 14, THEME_CSS.iceSoft, true, d + 3)).setOrigin(1, 0);
      const w = Number.isFinite(t.width) ? t.width : 60;
      keep(makeIcon(sc, 'token', rx - 8 - w - 14, y + 10, 16, THEME.ice).setDepth(d + 3));
    } else {
      keep(text(sc, rx - 8, y + 1, 'ÜCRETSİZ', 14, THEME_CSS.greenSoft, true, d + 3)).setOrigin(1, 0);
    }
    st.costObjs = objs;
    return objs;
  }

  /** Tek düğmeli bilgi penceresi. */
  info(o) {
    const { pw, ph } = this._fitHeight(o.body, 460);
    const { add, px, py } = this._frame(pw, ph, o.title, PAL.info);
    const bodyInfo = this._body(add, o.body, px, py, pw, ph - HEAD_H - FOOT_H);
    const close = add(button(this.scene, o.okLabel || 'KAPAT', pw - PAD * 2, BTN_H, () => {
      this.close();
      if (o.onClose) o.onClose();
    }, { depth: this.depth + 3, size: 14, audio: this.audio }));
    close.setPos(px + PAD, py + ph - FOOT_H + 6);
    this.state.buttons = [close];
    this.state.kind = 'info';
    this.state.bodyText = bodyInfo.body;
    return this.state;
  }

  /** Sayfalı metin penceresi: [ÖNCEKİ] [KAPAT] [SONRAKİ]; başlıkta sayfa numarası. */
  pages(o) {
    const list = Array.isArray(o.pages) && o.pages.length ? o.pages : [''];
    const sc = this.scene;
    const H = sc.h ?? sc.scale.height;
    const pw = Math.min(520, (sc.w ?? sc.scale.width) - 24);
    const ph = Math.min(H - 12, 300);
    const heading = (i) => (list.length > 1 ? `${o.title}  (${i + 1}/${list.length})` : o.title);
    const { add, px, py } = this._frame(pw, ph, heading(0), PAL.info);
    const availH = ph - HEAD_H - FOOT_H;
    // Tüm sayfalar aynı yazı boyunda gösterilsin: en uzun sayfaya göre boy seç
    const longest = list.reduce((a, b) => (estimateLines(b, 13, pw - PAD * 2) >= estimateLines(a, 13, pw - PAD * 2) ? b : a), list[0]);
    const first = this._body(add, longest, px, py, pw, availH);
    const body = first.body;
    body.setText(list[0]);
    this.state.pageIndex = 0;
    this.state.pageCount = list.length;
    const bw = Math.floor((pw - PAD * 2 - 16) / 3);
    const by = py + ph - FOOT_H + 6;
    const go = (d) => {
      const n = Math.max(0, Math.min(list.length - 1, this.state.pageIndex + d));
      if (n === this.state.pageIndex) return;
      this.state.pageIndex = n;
      body.setText(list[n]);
      this.state.head.setText(heading(n));
      refresh();
    };
    const prev = add(button(this.scene, 'ÖNCEKİ', bw, BTN_H, () => go(-1), { depth: this.depth + 3, size: 13, audio: this.audio }));
    const close = add(button(this.scene, 'KAPAT', bw, BTN_H, () => this.close(), { depth: this.depth + 3, size: 14, fill: COLORS.btnActive, audio: this.audio }));
    const next = add(button(this.scene, 'SONRAKİ', bw, BTN_H, () => go(1), { depth: this.depth + 3, size: 13, audio: this.audio }));
    prev.setPos(px + PAD, by);
    close.setPos(px + PAD + bw + 8, by);
    next.setPos(px + PAD + (bw + 8) * 2, by);
    const refresh = () => {
      prev.setEnabled(this.state.pageIndex > 0);
      next.setEnabled(this.state.pageIndex < list.length - 1);
    };
    refresh();
    this.state.body = body;
    this.state.buttons = [prev, close, next];
    this.state.prev = prev;
    this.state.next = next;
    this.state.close = close;
    this.state.go = go;
    this.state.kind = 'pages';
    return this.state;
  }
}
