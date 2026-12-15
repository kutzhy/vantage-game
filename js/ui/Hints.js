// =====================================================================
// VANTAGE: World PvP - js/ui/Hints.js
// BAĞLAMSAL İPUÇLARI (Revizyon 46; Revizyon 57: 6B): oyuncu bir şeyle İLK kez karşılaşınca (liman bitti, siren çaldı, bina ele geçti...)
// KÜÇÜK bir balon çıkar. Her ipucu cihaz başına YALNIZCA BİR KEZ çıkar (data/howto.js: HINTS, seenHints).
//
// KURALLAR
//   - OYUN DURMAZ: balon yalnızca bir gösterimdir; hiçbir şeyi bekletmez, harita ve düğmeler çalışmaya devam eder.
//   - Balon NESNENİN ÜSTÜNDE çıkar (HINTS[...].at: bina / hedef karosu); karo ekran dışındaysa ya da bilinmiyorsa üst çubuğun altında ortada.
//   - 4 SANİYE kalır ve kendiliğinden kapanır; DOKUNUNCA hemen kapanır (balonun kendisi dokunulabilir, haritanın geri kalanı etkilenmez).
//   - Eğitim sürerken (tutorial.active) ipucu çıkmaz; olay kaçırılmaz, eğitim bitince sıradaki ipucu gösterilir.
//   - Aynı anda tek balon; en çok 3 ipucu sırada bekler, fazlası atılır (oyuncuyu yazıyla boğma).
// Yazı: başlık 13, gövde 12 tasarım puntosu; genişlik en çok 260 px (gövde HINTS[...].short, kısa cümle).
// =====================================================================
import { HINTS, seenHints, markHintSeen } from '../data/howto.js';
import { MAP_WIDTH } from '../systems/Map.js';
import { PAL, PAL_CSS } from './Plates.js';
import { THEME, THEME_CSS } from './Theme.js';

const DEPTH = 47;
export const SHOW_MS = 4000;      // Revizyon 57 (6B): 4 sn
export const BUBBLE_MAX_W = 260;
const MAX_QUEUE = 3;
const TOP_H = 54;
const TILE = 8;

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
    this.tiles = new Map();   // ipucu kimliği -> nesnenin karosu (yoksa -1)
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
    this.box = h._rect(240, 52, THEME.panel, 0.96, DEPTH, null);
    this.box.setStrokeStyle(1, THEME.line, 1);
    this.box.setInteractive({ useHandCursor: true });
    this.box.on('pointerdown', () => this.dismiss()); // Revizyon 57 (6B): dokununca kapanır
    this.accent = h._rect(4, 52, PAL.gold, 1, DEPTH + 1, null);
    this.title = h._text('', 13, PAL_CSS.gold, true, DEPTH + 1);
    this.body = h._text('', 12, THEME_CSS.textSoft, false, DEPTH + 1);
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
      let tile = -1;
      try { tile = def.at ? def.at(e) : -1; } catch (_) { tile = -1; }
      this.tiles.set(id, Number.isInteger(tile) && tile >= 0 ? tile : -1);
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
    this.body.setText(def.short || def.body);
    this._lw = -1;
    this._layout();
    this._setVisible(true);
  }

  /** Nesnenin ekrandaki noktası (karo bilinmiyorsa / ekran dışındaysa null). */
  _anchor() {
    const tile = this.current !== null ? this.tiles.get(this.current) : -1;
    if (tile === undefined || tile < 0 || !this.scene.worldToScreen) return null;
    const h = this.hud;
    const p = this.scene.worldToScreen(((tile % MAP_WIDTH) + 0.5) * TILE, ((tile / MAP_WIDTH) | 0) * TILE);
    if (!p || !(p.x > 8 && p.x < h.w - 8 && p.y > TOP_H && p.y < h.h)) return null;
    return p;
  }

  _layout() {
    const h = this.hud;
    this._lw = h.w;
    const bw = Math.max(200, Math.min(BUBBLE_MAX_W, Math.round(h.w * 0.5)));
    this.body.setWordWrapWidth(bw - 28);
    const bh = 6 + this.title.height + 2 + this.body.height + 6;
    const a = this._anchor();
    let x;
    let y;
    if (a) { // NESNENİN ÜSTÜNDE (yer yoksa altında)
      x = Math.max(6, Math.min(h.w - bw - 6, Math.round(a.x - bw / 2)));
      y = Math.round(a.y - bh - 14);
      if (y < TOP_H + 4) y = Math.round(a.y + 24);
    } else {
      x = Math.round((h.w - bw) / 2);
      y = TOP_H + 8;
    }
    this.box.setPosition(x, y);
    h._resizeRect(this.box, bw, bh);
    this.accent.setPosition(x, y);
    h._resizeRect(this.accent, 4, bh);
    this.title.setPosition(x + 12, y + 6);
    this.body.setPosition(x + 12, y + 6 + this.title.height + 2);
  }

  update(time) {
    const w = this.world;
    if (w.phase !== 'playing' || w.eliminated) {
      if (this.current !== null || this.queue.length) { this.queue = []; this.dismiss(); }
      return;
    }
    if (this.current !== null) {
      if (time - this.shownAt >= SHOW_MS) this.dismiss();
      else this._layout(); // nesne hareket eden kamerayla birlikte balon da kayar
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
