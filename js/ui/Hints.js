// =====================================================================
// VANTAGE: World PvP - js/ui/Hints.js
// BAĞLAMSAL İPUÇLARI (Revizyon 46): oyuncu bir şeyle İLK kez karşılaşınca (liman bitti, siren çaldı, bina ele geçti...) ekranın
// üstünde kısa bir şerit gösterilir. Her ipucu cihaz başına YALNIZCA BİR KEZ çıkar (data/howto.js: HINTS, seenHints).
//
// KURALLAR
//   - Eğitim kutusu açıkken (tutorial.active) ipucu çıkmaz; olay kaçırılmaz, eğitim bitince sıradaki ipucu gösterilir.
//   - Aynı anda tek şerit; en çok 3 ipucu sırada bekler, fazlası atılır (oyuncuyu yazıyla boğma).
//   - Şerit ~7 sn kalır ve kendiliğinden kapanır; maç bitince / elenince sessizce silinir.
//   - Dokunma alanı YOKTUR (haritayı bloklamaz, dokunuşlar altından geçer); üst çubuğun altında okunur durur.
// Yazı: başlık 14, gövde 13 tasarım puntosu (ekranda ~16 / 15 px); genişlik ekranın %70'i (320-520 px).
// =====================================================================
import { HINTS, seenHints, markHintSeen } from '../data/howto.js';
import { PAL, PAL_CSS } from './Plates.js';
import { THEME, THEME_CSS } from './Theme.js';

const DEPTH = 47;
const SHOW_MS = 7000;
const MAX_QUEUE = 3;
const TOP_H = 54;

export class ContextHints {
  /**
   * @param {Phaser.Scene} scene GameScene
   * @param {import('./HUD.js').HUD} hud
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   * @param {{active:boolean}|null} tutorial eğitim (açıkken ipucu beklemeye alınır)
   */
  constructor(scene, hud, world, tutorial = null) {
    this.scene = scene;
    this.hud = hud;
    this.world = world;
    this.tutorial = tutorial;
    this.queue = [];          // bekleyen ipucu kimlikleri
    this.current = null;      // gösterilen ipucu kimliği
    this.shownAt = 0;
    this._lw = 0;
    this.objs = [];
    this._unsub = this.world.on('combat', (e) => this._onEvent(e));
    this._build();
  }

  _build() {
    const h = this.hud;
    const before = h.objs.size;
    this.box = h._rect(320, 60, THEME.panel, 0.92, DEPTH, null);
    this.box.setStrokeStyle(1, THEME.line, 1);
    this.accent = h._rect(4, 60, PAL.gold, 1, DEPTH + 1, null);
    this.title = h._text('', 14, PAL_CSS.gold, true, DEPTH + 1);
    this.body = h._text('', 13, THEME_CSS.textSoft, false, DEPTH + 1);
    this.objs = [...h.objs].slice(before);
    this._setVisible(false);
  }

  _setVisible(v) {
    for (const o of this.objs) o.setVisible(v);
  }

  get visible() { return this.current !== null; }

  /** Ham savaş olayı: eşleşen, daha önce gösterilmemiş ipucunu sıraya al. */
  _onEvent(e) {
    if (!e) return;
    const me = this.world.youOwner;
    if (!me || this.world.phase !== 'playing' || this.world.eliminated) return;
    const seen = seenHints();
    for (const [id, def] of Object.entries(HINTS)) {
      if (seen[id] || this.current === id || this.queue.includes(id)) continue;
      let hit = false;
      try { hit = !!def.when(e, me); } catch (_) { hit = false; }
      if (!hit) continue;
      if (this.queue.length >= MAX_QUEUE) return;
      this.queue.push(id);
    }
  }

  dismiss() {
    if (this.current === null) return;
    this.current = null;
    this._setVisible(false);
  }

  _show(id, time) {
    const def = HINTS[id];
    if (!def) return;
    markHintSeen(id);       // gösterildiği an yazılır: bir daha çıkmaz
    this.current = id;
    this.shownAt = time;
    this.title.setText(def.title);
    this.body.setText(def.body);
    this._lw = -1;
    this._layout();
    this._setVisible(true);
  }

  _layout() {
    const h = this.hud;
    this._lw = h.w;
    const bw = Math.max(320, Math.min(520, Math.round(h.w * 0.7)));
    this.body.setWordWrapWidth(bw - 28);
    const bh = 8 + this.title.height + 3 + this.body.height + 8;
    const x = Math.round((h.w - bw) / 2);
    const y = TOP_H + 8;
    this.box.setPosition(x, y);
    h._resizeRect(this.box, bw, bh);
    this.accent.setPosition(x, y);
    h._resizeRect(this.accent, 4, bh);
    this.title.setPosition(x + 14, y + 6);
    this.body.setPosition(x + 14, y + 6 + this.title.height + 3);
  }

  update(time) {
    const w = this.world;
    if (w.phase !== 'playing' || w.eliminated) {
      if (this.current !== null || this.queue.length) { this.queue = []; this.dismiss(); }
      return;
    }
    if (this.current !== null) {
      if (time - this.shownAt >= SHOW_MS) this.dismiss();
      else if (this.hud.w !== this._lw) this._layout();
      return;
    }
    if (this.queue.length === 0) return;
    if (this.tutorial && this.tutorial.active) return;      // eğitim sürerken bekle
    const h = this.hud;
    if (h.guideOpen || h.menuOpen || h.leaveOpen) return;   // pencere açıkken bekle
    this._show(this.queue.shift(), time);
  }

  destroy() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    this.queue = [];
    this.current = null;
    for (const o of this.objs) {
      if (o.input) o.disableInteractive();
      o.setVisible(false);
    }
    this.objs = [];
  }
}
