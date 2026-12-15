// =====================================================================
// VANTAGE: World PvP - js/ui/CaptureFx.js
// Revizyon 54: BİNA ELE GEÇİRME (devir) EFEKTİ. Fetihte BİTMİŞ bina yıkılmaz, tüm yığınıyla fetheden oyuncuya GEÇER (Revizyon 44;
// yalnızca inşa halindeki iskele yıkılır). Devir anında binanın üstünde kısa, MAT bir efekt oynar:
//   1) sönükleşme : bina alanı koyulaşır (0,4 sn, mat is rengi; parlama yok)
//   2) devir      : yeni sahibin renginde yıkama belirir ve söner (~1,2 sn)
//   3) bayrak     : yeni sahibin renginde küçük bir sancak direğe çekilir, kısa durur, söner (~1,6 sn)
//   4) toz        : köşelerde dört mat toz tüfü
// Performans: efekt yalnızca devir OLAYINDA kurulur (nadir); nesneler bir kez çizilir, sonra yalnızca tween (saydamlık / ölçek)
// çalışır ve bitince yok edilir. Aynı anda en çok 6 efekt; "Hareketi azalt" / Pil tasarrufunda yalnızca kısa yıkama oynar.
// Karıştırma modu / neon / hâle YOK.
// =====================================================================
import { MAP_WIDTH } from '../systems/Map.js';
import { runtime } from './UiRuntime.js';

const TILE = 8;
const DIM_COLOR = 0x1a1612;      // mat is
const POLE_COLOR = 0x2b2924;
const DUST_COLOR = 0x8f8776;

export const CAPTURE = Object.freeze({
  maxActive: 6,
  dimMs: 380,
  dimAlpha: 0.5,
  washMs: 1200,
  washAlpha: 0.46,
  flagRaiseMs: 480,
  flagHoldMs: 800,
  flagFadeMs: 420,
  dustMs: 900,
});

/** Efekt tam mı yoksa yalnızca kısa yıkama mı oynasın? (saf, test edilir) */
export function captureMode(rt = runtime) {
  return rt.reduceMotion || rt.batterySaver || rt.powerMode === 'saver' ? 'minimal' : 'full';
}

/** Bina alanının dünya dikdörtgeni: kök karo sol-üst köşe, `size` x `size` karo. */
export function captureRect(root, size) {
  return { x: (root % MAP_WIDTH) * TILE, y: ((root / MAP_WIDTH) | 0) * TILE, w: size * TILE, h: size * TILE };
}

export class CaptureFx {
  /**
   * @param {Phaser.Scene} scene
   * @param {(obj:any, depth:number)=>any} addWorld
   */
  constructor(scene, addWorld) {
    this.scene = scene;
    this.addWorld = addWorld;
    this.live = new Set();
    this.visible = true;
  }

  setVisible(v) { this.visible = !!v; }

  get activeCount() { return this.live.size; }

  /**
   * @param {{root:number, size:number, color:number}} o  color = YENİ sahibin rengi (0xRRGGBB)
   * @returns {boolean} efekt kuruldu mu
   */
  play(o) {
    if (!this.visible || !o || !(o.size > 0) || this.live.size >= CAPTURE.maxActive) return false;
    const sc = this.scene;
    const r = captureRect(o.root, o.size);
    const parts = [];
    const finish = () => {
      for (const p of parts) if (p && p.destroy) p.destroy();
      parts.length = 0;
      this.live.delete(token);
    };
    const token = { finish };
    this.live.add(token);

    // 1 + 2) bina alanı: önce sönükleşir, sonra yeni sahibin renginde yıkama
    const wash = this.addWorld(sc.add.rectangle(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h, DIM_COLOR, 0), 2.3);
    parts.push(wash);
    const minimal = captureMode() === 'minimal';
    sc.tweens.add({
      targets: wash, alpha: CAPTURE.dimAlpha, duration: CAPTURE.dimMs, ease: 'Sine.easeOut',
      onComplete: () => {
        wash.setFillStyle(o.color, 1);
        wash.setAlpha(CAPTURE.washAlpha);
        sc.tweens.add({
          targets: wash, alpha: 0, duration: CAPTURE.washMs, ease: 'Sine.easeIn',
          onComplete: () => { if (minimal) finish(); },
        });
      },
    });
    if (minimal) return true;

    // 3) bayrak: direk + sancak, bir kez çizilir; yalnızca ölçek / saydamlık tween'lenir
    const poleH = Math.max(9, Math.min(18, r.h * 0.9));
    const flag = this.addWorld(sc.add.graphics(), 2.35);
    flag.setPosition(r.x + r.w / 2, r.y + r.h * 0.78);
    flag.fillStyle(POLE_COLOR, 1);
    flag.fillRect(-0.5, -poleH, 1, poleH);                    // direk
    flag.fillStyle(0x0d0c0a, 1);
    flag.fillRect(0.5, -poleH, 6.4, 4.4);                     // sancak dış hat
    flag.fillStyle(o.color, 1);
    flag.fillRect(1, -poleH + 0.5, 5.4, 3.4);                 // sancak (yeni sahibin rengi)
    flag.setScale(1, 0.12);
    flag.setAlpha(0.95);
    parts.push(flag);
    sc.tweens.add({
      targets: flag, scaleY: 1, duration: CAPTURE.flagRaiseMs, ease: 'Sine.easeOut',
      onComplete: () => {
        sc.tweens.add({
          targets: flag, alpha: 0, delay: CAPTURE.flagHoldMs, duration: CAPTURE.flagFadeMs, ease: 'Linear',
          onComplete: finish,
        });
      },
    });

    // 4) toz: dört köşede mat tüfler
    const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
    for (const [cx, cy] of corners) {
      const puff = this.addWorld(sc.add.circle(cx, cy, 2, DUST_COLOR, 0.34), 2.3);
      parts.push(puff);
      sc.tweens.add({ targets: puff, scale: 2.6, alpha: 0, duration: CAPTURE.dustMs, ease: 'Sine.easeOut' });
    }
    return true;
  }

  clear() {
    for (const t of [...this.live]) t.finish();
  }

  destroy() { this.clear(); }
}
