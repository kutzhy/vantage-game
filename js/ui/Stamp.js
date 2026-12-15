// =====================================================================
// VANTAGE: World PvP - js/ui/Stamp.js
// "TEDARİK ONAYLANDI" DAMGASI (Revizyon 20): Mağaza'da başarılı satın alma / kuşanma onayı.
// Konfeti yerine askeri bir kaşe: eğik, çift çerçeveli, stencil yazılı kan kırmızısı mürekkep.
//   - Yukarıdan "çarpar" (büyükten normale hızlı iniş), hafif kamera sarsıntısı
//   - Kenarlardan birkaç mat toz parçası dağılır
//   - ~1,3 sn kalır, söner, kendi nesnelerini temizler
// Parlama / gölge / parıltı yoktur. Prestij ürün damgası kehribar mürekkeple basılır (aynı mat çizim).
// Yalnızca TWEEN SAYACI ve Graphics / Text kullanır; konum hesapları elle yapılır (container yok).
// =====================================================================
import { runtime } from './UiRuntime.js';
import { THEME, FONT_DISPLAY, FONT_FAMILY, fs, fsd, displayWeight } from './Theme.js';

export const STAMP_TEXT = 'TEDARİK ONAYLANDI';
const HOLD_MS = 1500; // Revizyon 64: 1,5 sn kalır
const FADE_MS = 300;
const SLAM_MS = 250;  // Revizyon 64: 1,6 -> 1 ölçekte 250 ms'de "vurulur"
const SLAM_FROM = 1.6;
const TILT = -0.105; // radyan: ~ -6 derece eğik
const RECEIPT_H = 17; // makbuz satır yüksekliği

export const STAMP_INK = Object.freeze({
  standard: 0xc4483f, // kuru kan kırmızısı mürekkep (koyu zeminde okunur, mat)
  prestige: 0xdcb26a, // kehribar mürekkep (prestij ürün)
});

export class Stamp {
  /**
   * @param {Phaser.Scene} scene
   * @param {{depth?:number}} [opts]
   */
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.depth = opts.depth ?? 120;
    this.items = new Set(); // sürmekte olan damgalar (destroy temizliği)
  }

  /**
   * Damgayı basar.
   * @param {{x:number, y:number, sub?:string, prestige?:boolean, title?:string, width?:number}} o
   * @returns {{destroy:()=>void}|null}
   */
  show(o) {
    const sc = this.scene;
    if (!sc || !sc.add || !sc.tweens) return null;
    const ink = o.prestige ? STAMP_INK.prestige : STAMP_INK.standard;
    const inkCss = '#' + ink.toString(16).padStart(6, '0');
    const title = o.title || STAMP_TEXT;
    const res = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);

    const txt = sc.add
      .text(0, 0, title, { fontFamily: FONT_DISPLAY, fontSize: `${fsd(24)}px`, fontStyle: displayWeight(), color: inkCss, resolution: res })
      .setOrigin(0.5)
      .setDepth(this.depth + 1);
    const sub = o.sub
      ? sc.add
          .text(0, 0, o.sub, { fontFamily: FONT_FAMILY, fontSize: `${fs(12)}px`, fontStyle: '700', color: inkCss, resolution: res })
          .setOrigin(0.5)
          .setDepth(this.depth + 1)
      : null;

    const tw = Math.max(txt.width || 200, sub ? sub.width || 0 : 0, o.width || 0);
    const w = Math.round(tw + 36);
    const h = sub ? 66 : 50;
    const subY = h / 2 - 15;
    const titleY = sub ? -9 : 0;

    // Çerçeve: opak koyu plaka + çift mürekkep çerçeve + "aşınmış mürekkep" çizikleri
    const g = sc.add.graphics().setDepth(this.depth);
    g.fillStyle(THEME.panel, 0.94);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.lineStyle(3, ink, 1);
    g.strokeRect(-w / 2, -h / 2, w, h);
    g.lineStyle(1, ink, 1);
    g.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
    g.lineStyle(1, THEME.panel, 1); // mürekkepte aşınma izleri
    let seed = (Math.round(w) * 2654435761) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 7; i++) {
      const sx = -w / 2 + 8 + rnd() * (w - 16);
      const sy = -h / 2 + 3 + rnd() * (h - 6);
      g.lineBetween(sx, sy, sx + 6 + rnd() * 14, sy + (rnd() - 0.5) * 4);
    }

    g.setPosition(o.x, o.y).setRotation(TILT);
    txt.setPosition(o.x, o.y).setRotation(TILT);
    if (sub) sub.setPosition(o.x, o.y).setRotation(TILT);

    // Toz parçaları (mat gri kareler): çarpma anında kenarlardan dağılır
    const dust = [];
    for (let i = 0; i < (runtime.reduceMotion ? 0 : Math.max(2, Math.round(10 * ((runtime.profile && runtime.profile.fxScale) || 1)))); i++) {
      const a = (i / 10) * Math.PI * 2 + rnd() * 0.4;
      const d = sc.add.rectangle(o.x + Math.cos(a) * (w / 2 - 6), o.y + Math.sin(a) * (h / 2 - 4), 3 + rnd() * 3, 3 + rnd() * 3, THEME.textDim, 0.8).setDepth(this.depth - 1);
      dust.push({ obj: d, a, v: 14 + rnd() * 26 });
    }

    // Revizyon 64 (C): MAKBUZ FİŞİ. Damganın altında koyu fiş plakası + kalem satırları (o.lines: string[])
    const rLines = Array.isArray(o.lines) ? o.lines.filter(Boolean).slice(0, 4) : [];
    const extra = [];
    if (rLines.length) {
      const rw = Math.max(w - 20, 190);
      const rh = rLines.length * RECEIPT_H + 14;
      const ry = o.y + h / 2 + 12 + rh / 2;
      const rg = sc.add.graphics().setDepth(this.depth - 0.5);
      rg.fillStyle(THEME.card, 0.96);
      rg.fillRect(-rw / 2, -rh / 2, rw, rh);
      rg.lineStyle(1, THEME.line, 1);
      rg.strokeRect(-rw / 2, -rh / 2, rw, rh);
      rg.setPosition(o.x, ry);
      extra.push(rg);
      rLines.forEach((ln, i) => {
        extra.push(sc.add.text(o.x - rw / 2 + 10, ry - rh / 2 + 7 + i * RECEIPT_H, ln, { fontFamily: FONT_FAMILY, fontSize: `${fs(11)}px`, fontStyle: '700', color: '#' + THEME.textDim.toString(16).padStart(6, '0'), resolution: res }).setDepth(this.depth + 1));
      });
      for (const e of extra) e.setAlpha(0);
    }
    const item = { g, txt, sub, dust, extra, tween: null, done: false };
    const place = (scale, alpha) => {
      const c = Math.cos(TILT);
      const s = Math.sin(TILT);
      g.setScale(scale).setAlpha(alpha);
      txt.setScale(scale).setAlpha(alpha);
      txt.setPosition(o.x - s * titleY * scale, o.y + c * titleY * scale);
      if (sub) {
        sub.setScale(scale).setAlpha(alpha);
        sub.setPosition(o.x - s * subY * scale, o.y + c * subY * scale);
      }
    };
    const still = runtime.reduceMotion; // Hareketi azalt: vuruş, sarsıntı ve toz YOK; damga yerinde belirir
    place(still ? 1 : SLAM_FROM, 0);

    const sk = runtime.profile ? runtime.profile.shakeScale : 1;
    if (!still && sk > 0 && sc.cameras && sc.cameras.main && sc.cameras.main.shake) sc.cameras.main.shake(90, 0.0035 * sk);

    const total = (still ? 0 : SLAM_MS) + HOLD_MS + FADE_MS;
    item.tween = sc.tweens.addCounter({
      from: 0,
      to: total,
      duration: total,
      onUpdate: (tw) => {
        if (item.done) return;
        const t = tw.getValue();
        const slam = still ? 0 : SLAM_MS;
        let ea = 1;
        if (t < slam) {
          const k = t / slam;
          place(SLAM_FROM - (SLAM_FROM - 1) * k * k, Math.min(1, k * 1.8)); // hızlanarak iner
        } else if (t < slam + HOLD_MS) {
          place(1, 1);
        } else {
          ea = Math.max(0, 1 - (t - slam - HOLD_MS) / FADE_MS);
          place(1, ea);
        }
        for (const e of extra) e.setAlpha(t < slam ? 0 : ea); // fiş, damga oturduktan sonra belirir
        const dk = Math.max(0, Math.min(1, (t - SLAM_MS) / 420));
        for (const p of dust) {
          p.obj.setPosition(o.x + Math.cos(p.a) * (w / 2 - 6 + p.v * dk), o.y + Math.sin(p.a) * (h / 2 - 4 + p.v * dk));
          p.obj.setAlpha(0.8 * (1 - dk));
        }
      },
      onComplete: () => this._dispose(item),
    });
    this.items.add(item);
    return { destroy: () => this._dispose(item) };
  }

  _dispose(item) {
    if (item.done) return;
    item.done = true;
    if (item.tween && item.tween.stop) item.tween.stop();
    for (const obj of [item.g, item.txt, item.sub, ...(item.extra || []), ...item.dust.map((d) => d.obj)]) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.items.delete(item);
  }

  /** Sürmekte olan tüm damgaları temizler (sahne kapanırken). */
  destroy() {
    for (const item of [...this.items]) this._dispose(item);
    this.items.clear();
  }
}

