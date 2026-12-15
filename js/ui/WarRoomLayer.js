// =====================================================================
// VANTAGE: World PvP - js/ui/WarRoomLayer.js
// Revizyon 50 (CİDDİ ASKERİ TEMA): Giriş ekranı için "SAVAŞ ODASI" derinlik katmanı. Çok hafif, mat, loş ve AĞIR:
//   - taktik ızgara + (isteğe bağlı) dünya haritası SİLÜETİ (arka plan canlı harita değilse: kamuflaj modu),
//   - radar: eş merkezli halkalar, nişan çizgileri, ÇOK YAVAŞ dönen sönük zeytin-çelik tarama kolu ve kolun geçişinde sönen mat izler.
// Revizyon 49'daki işaretçi PARALLAX'ı, parlak mavi tonlar ve parlayan iz halkaları KALDIRILDI: radar bir komuta merkezi monitörü gibi
// sabit durur, yalnızca tarama kolu yavaşça döner.
// Performans: statik çizimler yalnızca boyut değişince yapılır; tarama kolu en çok ~15 kez/sn yeniden çizilir (en çok 8 küçük
// çokgen + 5 nokta). "Hareketi azalt" / Pil tasarrufu / Düşük kalitede her şey DURAĞAN çizilir.
// Düzene dokunmaz: hiçbir etkileşim alanı yoktur, tüm nesneler düğmelerin ve yazıların ALTINDADIR.
// =====================================================================
import { runtime } from './UiRuntime.js';

const GRID = 0x7b8088;
const RADAR = 0x5d6b57;     // sönük zeytin-çelik (mavi / parlak ton yok)
const BLIP = 0x8a9378;      // mat haki iz
const SWEEP_MS = 14000;     // bir tam tur (çok yavaş)
const REDRAW_MS = 66;       // tarama kolu yenileme aralığı
const MARGIN = 0;

/** Kaba kıta çokgenleri (0..1 normalize; ekvatoral dikdörtgen izdüşüm). Yalnızca silüet: ayrıntı gerekmez. */
export const CONTINENTS = Object.freeze([
  // Kuzey Amerika
  [0.06, 0.18, 0.16, 0.1, 0.27, 0.12, 0.32, 0.22, 0.28, 0.36, 0.22, 0.44, 0.17, 0.4, 0.1, 0.3],
  // Güney Amerika
  [0.24, 0.48, 0.31, 0.5, 0.35, 0.6, 0.31, 0.78, 0.27, 0.9, 0.24, 0.72, 0.22, 0.58],
  // Avrupa + Afrika
  [0.44, 0.2, 0.52, 0.16, 0.58, 0.28, 0.6, 0.42, 0.57, 0.6, 0.53, 0.76, 0.48, 0.66, 0.45, 0.5, 0.42, 0.34],
  // Asya
  [0.56, 0.14, 0.7, 0.1, 0.86, 0.16, 0.92, 0.28, 0.84, 0.4, 0.76, 0.46, 0.68, 0.42, 0.62, 0.32],
  // Avustralya
  [0.78, 0.62, 0.88, 0.6, 0.93, 0.7, 0.86, 0.78, 0.78, 0.74],
]);

/** Tarama kolunun o anki açısı (radyan) ve bir noktanın kolla farkı -> iz parlaklığı (0..1). Saf işlevler (testlerde denenir). */
export function sweepAngle(now) {
  return ((now % SWEEP_MS) / SWEEP_MS) * Math.PI * 2;
}
export function blipLevel(sweep, blipAngle) {
  // kol bir izin üstünden geçtiğinde 1, sonra tur boyunca sönerek 0'a iner
  let d = sweep - blipAngle;
  d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.max(0, 1 - d / (Math.PI * 1.4));
}

export class WarRoomLayer {
  /**
   * @param {Phaser.Scene} scene
   * @param {{depth?:number, silhouette?:boolean, gridColor?:number, gridAlpha?:number}} [opts]
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.depth = opts.depth ?? 1.5;
    this.silhouette = opts.silhouette !== false;
    this.gridColor = opts.gridColor ?? GRID;      // Revizyon 56: Giriş ekranı zeytin ızgara kullanır
    this.gridAlpha = opts.gridAlpha ?? 0.08;
    this.W = 0;
    this.H = 0;
    this.far = scene.add.graphics().setDepth(this.depth);
    this.near = scene.add.graphics().setDepth(this.depth + 0.1);
    this.sweepG = scene.add.graphics().setDepth(this.depth + 0.2);
    this._last = -1e9;
    this._blips = [];
    this._cx = 0;
    this._cy = 0;
    this._R = 0;
    this._onUpdate = (time) => this.update(typeof time === 'number' ? time : (scene.time ? scene.time.now : 0));
    if (scene.events && scene.events.on) scene.events.on('update', this._onUpdate);
    this.destroyed = false;
  }

  /** Tarama kolu dönebilir mi (Orta / Yüksek kalite; Hareketi azalt / Pil tasarrufu kapalı)? */
  animated() {
    return !runtime.reduceMotion && !runtime.batterySaver && runtime.profile.uiAnim >= 0.6;
  }

  resize(W, H) {
    this.W = W;
    this.H = H;
    this._drawStatic();
    this._last = -1e9;
    this.update(this.scene.time ? this.scene.time.now : 0);
  }

  _drawStatic() {
    const W = this.W;
    const H = this.H;
    const m = MARGIN;
    const far = this.far;
    far.clear();
    // taktik ızgara (çok soluk), kenar boşluğuyla birlikte
    far.lineStyle(1, this.gridColor, this.gridAlpha);
    const step = Math.max(32, Math.round(Math.min(W, H) / 8));
    for (let x = -m; x <= W + m; x += step) far.lineBetween(x, -m, x, H + m);
    for (let y = -m; y <= H + m; y += step) far.lineBetween(-m, y, W + m, y);
    if (this.silhouette) {
      // dünya silüeti: mat koyu dolgu + ince kenar (haritanın ortasında geniş bir şerit)
      const mw = W * 0.9;
      const mh = Math.min(H * 0.62, mw * 0.5);
      const ox = (W - mw) / 2;
      const oy = (H - mh) / 2;
      for (const c of CONTINENTS) {
        far.fillStyle(0x23282c, 0.6);
        far.beginPath();
        far.moveTo(ox + c[0] * mw, oy + c[1] * mh);
        for (let i = 2; i < c.length; i += 2) far.lineTo(ox + c[i] * mw, oy + c[i + 1] * mh);
        far.closePath();
        far.fillPath();
        far.lineStyle(1, GRID, 0.22);
        far.beginPath();
        far.moveTo(ox + c[0] * mw, oy + c[1] * mh);
        for (let i = 2; i < c.length; i += 2) far.lineTo(ox + c[i] * mw, oy + c[i + 1] * mh);
        far.closePath();
        far.strokePath();
      }
    }

    // radar: merkez ekranın ortası; sol / sağ kenar perdeleri (scrim) üstünü kapatır, yazılar etkilenmez
    const R = Math.round(Math.min(W * 0.3, H * 0.46));
    const cx = Math.round(W * 0.5);
    const cy = Math.round(H * 0.52);
    this._cx = cx;
    this._cy = cy;
    this._R = R;
    const near = this.near;
    near.clear();
    near.lineStyle(1, RADAR, 0.26);
    for (let i = 1; i <= 4; i++) near.strokeCircle(cx, cy, (R * i) / 4);
    near.lineStyle(1, RADAR, 0.2);
    near.lineBetween(cx - R, cy, cx + R, cy);
    near.lineBetween(cx, cy - R, cx, cy + R);
    // derece işaretleri (her 30 derece)
    near.lineStyle(1, RADAR, 0.34);
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6;
      near.lineBetween(cx + Math.cos(ang) * R * 0.94, cy + Math.sin(ang) * R * 0.94, cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    }
    near.fillStyle(RADAR, 0.5);
    near.fillCircle(cx, cy, 2);
    // deterministik izler (açı, yarıçap oranı)
    this._blips = [[0.7, 0.55], [2.3, 0.78], [3.6, 0.38], [4.9, 0.66], [5.7, 0.45]].map(([a, r]) => ({ a, x: cx + Math.cos(a) * R * r, y: cy + Math.sin(a) * R * r }));
  }

  _drawSweep(now) {
    const g = this.sweepG;
    g.clear();
    const cx = this._cx;
    const cy = this._cy;
    const R = this._R;
    if (R < 20) return;
    const ang = this.animated() ? sweepAngle(now) : 5.2; // durağan: sabit açı
    const slices = 8;
    const width = 0.7; // ~40 derece
    for (let i = 0; i < slices; i++) {
      const a1 = ang - (width * i) / slices;
      const a0 = ang - (width * (i + 1)) / slices;
      g.fillStyle(RADAR, 0.1 * (1 - i / slices));
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
      g.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
      g.closePath();
      g.fillPath();
    }
    g.lineStyle(1.5, RADAR, 0.4);
    g.lineBetween(cx, cy, cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
    for (const b of this._blips) {
      const k = this.animated() ? blipLevel(ang, b.a) : 0.35;
      if (k <= 0.02) continue;
      g.fillStyle(BLIP, 0.4 * k);
      g.fillCircle(b.x, b.y, 2);
    }
  }

  update(now) {
    if (this.destroyed || this.W <= 0) return;
    if (this._last > -1e8 && (!this.animated() || now - this._last < REDRAW_MS)) return; // durağan modda tek çizim yeter
    this._last = now;
    this._drawSweep(now);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    const s = this.scene;
    if (s && s.events && s.events.off) s.events.off('update', this._onUpdate);
    for (const g of [this.far, this.near, this.sweepG]) { if (g && g.destroy) g.destroy(); }
  }
}
