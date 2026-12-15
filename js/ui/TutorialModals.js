// =====================================================================
// VANTAGE: World PvP - js/ui/TutorialModals.js
// Eğitim bitiş kartı (Revizyon 57, 4A + B + 5B):
//   - Ortada BÜYÜK "GERÇEK MAÇA GİR" (dolu düğme), altında KÜÇÜK "ANA MENÜ" (çerçeveli) ve yanında "Eğitimi Tekrarla" bağlantısı.
//   - OTOMATİK GEÇİŞ YOK: oyuncu bekletilir. `state.nudge()` çağrılınca (60 sn sonra) GERÇEK MAÇA GİR düğmesi HAFİFÇE nabız atar;
//     zorlamaz, hiçbir şey kendiliğinden kapanmaz. Hareket azaltma açıksa nabız yerine düğme yalnızca hafifçe aydınlanır.
// Mat, parlamasız; emoji yok.
// =====================================================================
import { COLORS, text, rect, button } from './Widgets.js';
import { PAL, PAL_CSS } from './Plates.js';
import { runtime } from './UiRuntime.js';

const PAD = 16;
const HEAD_H = 46;
export const PLAY_H = 56;
export const MENU_H = 34;
export const MENU_W = 120;
export const PULSE_SCALE = 1.03;

export class TutorialModals {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Modal.js').ModalHost} modal
   * @param {{audio?:object}} [opts]
   */
  constructor(scene, modal, opts = {}) {
    this.scene = scene;
    this.modal = modal;
    this.audio = opts.audio || null;
  }

  get depth() { return this.modal.depth; }

  /**
   * @param {{title:string, body:string, onPlay:()=>void, onMenu:()=>void, onRepeat:()=>void}} o
   */
  endCard(o) {
    const sc = this.scene;
    const W = sc.w ?? sc.scale.width;
    const H = sc.h ?? sc.scale.height;
    const pw = Math.min(460, W - 24);
    const ph = Math.min(H - 12, 330);
    const { add, px, py } = this.modal._frame(pw, ph, o.title, PAL.info);
    const d = this.depth;
    const foot = PLAY_H + MENU_H + 34;
    const availH = ph - HEAD_H - foot;
    const bodyInfo = this.modal._body(add, o.body, px, py, pw, availH);
    const full = pw - PAD * 2;
    const st = this.modal.state;

    // alt satır: küçük ANA MENÜ (çerçeveli) + sağda "Eğitimi Tekrarla" bağlantısı
    const rowY = py + ph - MENU_H - 12;
    const playY = rowY - PLAY_H - 10;
    const play = add(button(sc, 'GERÇEK MAÇA GİR', full, PLAY_H, () => { this.modal.close(); o.onPlay(); }, {
      depth: d + 3, size: 18, fill: COLORS.btnGood, audio: this.audio,
    }));
    play.setPos(px + PAD, playY);
    const menu = add(button(sc, 'ANA MENÜ', MENU_W, MENU_H, () => { this.modal.close(); o.onMenu(); }, {
      depth: d + 3, size: 12, fill: COLORS.panel, audio: this.audio,
    }));
    menu.setPos(px + PAD, rowY);
    const linkW = 150;
    const linkX = px + pw - PAD - linkW;
    const hit = add(rect(sc, linkX, rowY, linkW, MENU_H, COLORS.panel, 0.01, d + 2));
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => { this.modal.close(); o.onRepeat(); });
    const link = add(text(sc, linkX + linkW, rowY + MENU_H / 2, 'Eğitimi Tekrarla', 12, PAL_CSS.info, false, d + 3));
    link.setOrigin(1, 0.5);
    // ince alt çizgi: bağlantı olduğu anlaşılsın
    const ul = add(rect(sc, linkX + linkW - (link.width || 96), rowY + MENU_H / 2 + 9, link.width || 96, 1, PAL.info, 1, d + 3));

    st.kind = 'tutorialEnd';
    st.buttons = [play, menu];
    st.playBtn = play;
    st.menuBtn = menu;
    st.repeatHit = hit;
    st.repeatLink = link;
    st.repeatLine = ul;
    st.bodyText = bodyInfo.body;
    st.nudged = false;
    st.nudgeTween = null;
    /** 60 sn sonra: GERÇEK MAÇA GİR hafifçe nabız atar (zorlamaz). */
    st.nudge = () => {
      if (st.nudged) return;
      st.nudged = true;
      if (runtime.reduceMotion) { play.setFill(COLORS.btnActive); return; }
      if (sc.tweens && sc.tweens.add) {
        st.nudgeTween = sc.tweens.add({
          targets: [play.bg, play.txt], scale: PULSE_SCALE, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        });
      }
    };
    st.stopNudge = () => {
      if (st.nudgeTween && typeof st.nudgeTween.stop === 'function') st.nudgeTween.stop();
      st.nudgeTween = null;
    };
    return st;
  }
}
