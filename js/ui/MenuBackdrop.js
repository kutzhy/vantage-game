// =====================================================================
// VANTAGE: World PvP - js/ui/MenuBackdrop.js
// ANA MENÜ ARKA PLANI: TAKTİK HARİTA (Revizyon 93)
//   - Koyu mat zemin üstünde soluk bölge sınırı çizgileri ve küçük kare "yerleşim" işaretleri; sınır katmanı çok yavaş kayar.
//   - Ara sıra bir birlik oku bir noktadan diğerine ilerler (zeytin = dost, mat kırmızı = karşı taraf); aynı anda en çok 2 ok.
//   - Işıltı / neon / parlama YOK; hiçbir şey saniyede 3 kereden hızlı yanıp sönmez (ok solması >= 1 sn).
//   - "Hareketi azalt" ya da pil tasarrufunda: kayma ve oklar durur, sınırlar + bir sabit ok çizilir.
//   - Efekt yoğunluğu runtime.profile.fxScale ile ölçeklenir (düşük cihazda ok sayısı ve çizim sıklığı düşer).
// Tek `update(time)` çağrısı; sınır katmanı yalnızca konum değiştirir (yeniden çizilmez), oklar ~12 kare/sn çizilir.
// =====================================================================
import { runtime } from './UiRuntime.js';
import { mulberry32 } from '../systems/Map.js';

const LINE = 0x7d8a63;      // zeytin-haki çizgi
const FRIEND = 0x8a9a45;    // dost ok
const FOE = 0x9a4a40;       // karşı taraf oku (mat kırmızı)
const PAD = 40;             // sınır katmanının ekrandan taşma payı (kayma için)
const DRIFT_PX = 18;        // en çok kayma (px)
const DRIFT_MS = 70000;     // bir salınım turu
const ARROW_REDRAW_MS = 83; // ~12 kare/sn
const ARROW_LIFE_MS = 8000;
const ARROW_FADE_MS = 1500; // >= 1 sn: yanıp sönme sayılmaz

/** Deterministik taktik harita çizimi için yardımcı: bir sınır çizgisinin düğüm noktaları (saf). */
export function borderPoints(rand, w, h, count = 9) {
  const pts = [];
  let x = rand() < 0.5 ? -PAD : w * (0.1 + rand() * 0.3);
  let y = h * (0.1 + rand() * 0.8);
  for (let i = 0; i < count; i++) {
    pts.push([Math.round(x), Math.round(y)]);
    x += (w / (count - 1)) * (0.6 + rand() * 0.8);
    y += (rand() - 0.5) * h * 0.35;
    y = Math.max(-PAD / 2, Math.min(h + PAD / 2, y));
  }
  return pts;
}

export class MenuBackdrop {
  /** @param {Phaser.Scene} scene  @param {number} w  @param {number} h  @param {number} [depth=1.5] */
  constructor(scene, w, h, depth = 1.5) {
    this.scene = scene;
    this.depth = depth;
    this.w = w;
    this.h = h;
    this.borders = scene.add.graphics().setDepth(depth);
    this.arrows = scene.add.graphics().setDepth(depth + 0.1);
    this.vignette = scene.add.graphics().setDepth(depth + 0.2);
    this.list = []; // { x0,y0,x1,y1, born, foe }
    this._nextSpawn = 2500;
    this._arrowAcc = 0;
    this._static = false;
    this.rebuild(w, h);
  }

  get _calm() { return runtime.reduceMotion === true || runtime.batterySaver === true || runtime.powerMode === 'saver'; }
  get _fx() { const f = runtime.profile && Number.isFinite(runtime.profile.fxScale) ? runtime.profile.fxScale : 1; return Math.max(0, Math.min(1, f)); }

  /** Boyut değişince (ya da ilk kurulumda) çizimi baştan kurar. */
  rebuild(w, h) {
    this.w = w;
    this.h = h;
    this._drawBorders();
    this._drawVignette();
    this.list.length = 0;
    this.arrows.clear();
    if (this._calm) this._drawStaticArrow();
  }

  _drawBorders() {
    const g = this.borders;
    g.clear();
    const rand = mulberry32(93017);
    const W = this.w + PAD * 2;
    const H = this.h + PAD * 2;
    // 5-6 bölge sınırı çizgisi (kırık çizgi) + düğümlerde küçük kare işaret
    const n = 6;
    for (let k = 0; k < n; k++) {
      const pts = borderPoints(rand, W, H, 9);
      g.lineStyle(1, LINE, 0.13 + (k % 3) * 0.03);
      for (let i = 0; i + 1 < pts.length; i++) g.lineBetween(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      for (let i = 1; i < pts.length - 1; i += 3) {
        g.lineStyle(1, LINE, 0.28);
        g.strokeRect(pts[i][0] - 3, pts[i][1] - 3, 6, 6);
      }
    }
    // soluk koordinat işaretleri (kare ızgara kesişimlerinde küçük artı)
    g.lineStyle(1, LINE, 0.1);
    for (let x = PAD * 2; x < W; x += 120) for (let y = PAD * 2; y < H; y += 120) { g.lineBetween(x - 3, y, x + 3, y); g.lineBetween(x, y - 3, x, y + 3); }
    g.setPosition(-PAD, -PAD);
    this._baseX = -PAD;
    this._baseY = -PAD;
  }

  /** Kenarlara doğru koyulaşan mat çerçeve (okunurluk): üst üste 6 ince şerit. */
  _drawVignette() {
    const g = this.vignette;
    g.clear();
    for (let i = 0; i < 6; i++) {
      const a = 0.16 - i * 0.025;
      if (a <= 0) continue;
      g.fillStyle(0x0d0f0b, a);
      const t = 10 * (6 - i);
      g.fillRect(0, 0, this.w, t / 3);
      g.fillRect(0, this.h - t / 3, this.w, t / 3);
      g.fillRect(0, 0, t / 3, this.h);
      g.fillRect(this.w - t / 3, 0, t / 3, this.h);
    }
  }

  _arrowGeometry(i) {
    const r = mulberry32(5000 + i * 7919);
    const W = this.w; const H = this.h;
    const x0 = W * (0.08 + r() * 0.3); const y0 = H * (0.2 + r() * 0.6);
    const x1 = x0 + W * (0.22 + r() * 0.3); const y1 = y0 + (r() - 0.5) * H * 0.4;
    return { x0, y0, x1: Math.min(W - 10, x1), y1: Math.max(10, Math.min(H - 10, y1)), foe: r() < 0.4 };
  }

  _drawArrow(g, a, k, alpha) {
    const x = a.x0 + (a.x1 - a.x0) * k;
    const y = a.y0 + (a.y1 - a.y0) * k;
    const col = a.foe ? FOE : FRIEND;
    g.lineStyle(2, col, alpha);
    // kesikli gövde: başlangıçtan başa doğru 10 px çizgi / 8 px boşluk
    const len = Math.hypot(x - a.x0, y - a.y0);
    if (len < 4) return;
    const ux = (x - a.x0) / len; const uy = (y - a.y0) / len;
    for (let d = 0; d < len - 6; d += 18) {
      const e = Math.min(len - 6, d + 10);
      g.lineBetween(a.x0 + ux * d, a.y0 + uy * d, a.x0 + ux * e, a.y0 + uy * e);
    }
    // ok başı
    const hx = x; const hy = y;
    g.lineBetween(hx, hy, hx - ux * 9 - uy * 5, hy - uy * 9 + ux * 5);
    g.lineBetween(hx, hy, hx - ux * 9 + uy * 5, hy - uy * 9 - ux * 5);
    g.lineStyle(1, col, alpha);
    g.strokeRect(a.x0 - 3, a.y0 - 3, 6, 6);
  }

  _drawStaticArrow() {
    const a = this._arrowGeometry(1);
    a.foe = false;
    this._drawArrow(this.arrows, a, 1, 0.3);
  }

  /** Her karede çağrılır (sahnenin update'i). time: ms. */
  update(time) {
    if (this._calm) {
      if (!this._wasCalm) { this._wasCalm = true; this.borders.setPosition(this._baseX, this._baseY); this.rebuild(this.w, this.h); }
      return;
    }
    if (this._wasCalm) { this._wasCalm = false; this.arrows.clear(); }
    // sınır katmanı: yavaş sinüs kayması (yalnızca konum)
    const ph = (time % DRIFT_MS) / DRIFT_MS * Math.PI * 2;
    this.borders.setPosition(this._baseX + Math.sin(ph) * DRIFT_PX, this._baseY + Math.cos(ph * 0.7) * (DRIFT_PX * 0.5));
    if (this._fx <= 0.05) { if (this.list.length) { this.list.length = 0; this.arrows.clear(); } return; }
    // ok doğurma: fxScale düştükçe seyrekleşir
    const maxArrows = this._fx >= 0.6 ? 2 : 1;
    if (time >= this._nextSpawn && this.list.length < maxArrows) {
      this._spawnN = (this._spawnN || 0) + 1;
      const geo = this._arrowGeometry(this._spawnN);
      this.list.push({ ...geo, born: time });
      this._nextSpawn = time + (5200 + ((this._spawnN * 1373) % 3000)) / Math.max(0.4, this._fx);
    }
    if (!this.list.length) return;
    if (time - this._arrowAcc < ARROW_REDRAW_MS / Math.max(0.5, this._fx)) return;
    this._arrowAcc = time;
    const g = this.arrows;
    g.clear();
    this.list = this.list.filter((a) => time - a.born < ARROW_LIFE_MS);
    for (const a of this.list) {
      const age = time - a.born;
      const k = Math.min(1, age / (ARROW_LIFE_MS * 0.6));
      const fadeIn = Math.min(1, age / ARROW_FADE_MS);
      const fadeOut = Math.min(1, (ARROW_LIFE_MS - age) / ARROW_FADE_MS);
      const alpha = 0.34 * Math.max(0, Math.min(fadeIn, fadeOut));
      this._drawArrow(g, a, k, alpha);
    }
  }

  destroy() {
    for (const o of [this.borders, this.arrows, this.vignette]) if (o && o.destroy) o.destroy();
    this.list.length = 0;
  }
}
