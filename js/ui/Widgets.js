// =====================================================================
// VANTAGE: World PvP - js/ui/Widgets.js
// MenuScene ve StoreScene'in ortak kullandığı küçük arayüz yardımcıları:
// yazı, stencil başlık, dikdörtgen, metal panel, tuş takımı düğmesi, ilerleme çubuğu ve toast.
// Görünüm: "Savaş Odası" - mat, opak, keskin köşeli (bkz. js/ui/Plates.js, js/ui/Theme.js)
// =====================================================================
import { Haptics } from '../utils/Haptics.js';
import { hitPadFor } from './Layout.js';
import { plate, accentFor, PAL } from './Plates.js';
import { THEME, THEME_CSS, FONT_FAMILY, FONT_DISPLAY, fs, fsd, displayWeight, weightFor, onFill } from './Theme.js';
import { makeIcon, setIcon } from './Icons.js';
import { runtime } from './UiRuntime.js';
import { adaptHex } from '../data/colorblind.js';
import { COMMON } from '../i18n/tr.js';

export const FONT = FONT_FAMILY; // Rajdhani (askeri / teknik) + sistem yedeği
// Başlık yazı tipi: Black Ops One (stencil); yüklenemezse Rajdhani. Yalnızca başlıklar / büyük düğmeler.
// Sabit değil FONKSİYON: yazı tipi güvenlik ağı (Theme.loadFonts) açılışta kararı değiştirebilir.
export const stencilFont = () => FONT_DISPLAY;
// Yazı tipi yedeği (artık hiçbir ekran emoji çizmez: bayraklar kodla, amblemler js/ui/EmblemIcons.js ile vektör; B2b-1)
export const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
export const RES = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
/** Yazı çözünürlüğü: ayar servisi kuruluysa kalite tablosundan (Revizyon 35), değilse Phaser varsayılanı. */
const textRes = () => (runtime.textRes === null ? RES : runtime.textRes);

export const COLORS = Object.freeze({
  bg: THEME.bg,
  panel: THEME.panel,
  panelStroke: THEME.ice,
  btn: THEME.btn,
  btnActive: THEME.iceDeep,
  btnDanger: THEME.redDeep,
  btnGood: THEME.greenDeep,
  gold: THEME.gold,
  bar: THEME.bar,
});

/**
 * Revizyon B2a: sunucunun KAPATTIĞI özelliğin düğmesi önceden gri: nötr dolgu (COLORS.btn) + soluk yazı / simge. Dokunuş yine alınır;
 * çağıran, dokununca ağ isteği göndermeden `FEATURE_OFF_TEXT` bildirimini gösterir. Düğme API'si hem Widgets.button hem HUD._button ile uyumludur.
 */
export function dimOff(btn) {
  if (!btn) return btn;
  btn.setFill(COLORS.btn);
  if (btn.bg && btn.bg.setAlpha) btn.bg.setAlpha(0.6);
  if (btn.txt && btn.txt.setAlpha) btn.txt.setAlpha(0.7);
  if (btn.icon && btn.icon.setAlpha) btn.icon.setAlpha(0.7);
  return btn;
}
/** Kapalı özellik düğmesine dokununca gösterilen sakin bildirim (hitapsız). */
export const FEATURE_OFF_TEXT = COMMON.feature_disabled;

/** Metal panel (opak antrasit + paslı kenar + perçin + çizik + vurgu şeridi). Dönen nesne bir dikdörtgendir. */
export function panel(scene, x, y, w, h, depth = 10, accent = PAL.info, alpha = 1) {
  const r = scene.add.rectangle(x, y, w, h, COLORS.panel, alpha).setOrigin(0, 0).setDepth(depth);
  plate(scene, r, { style: 'panel', accent });
  return r;
}

export function text(scene, x, y, str, size = 14, color = THEME_CSS.text, bold = false, depth = 10) {
  return scene.add
    .text(x, y, str, {
      fontFamily: FONT,
      fontSize: `${fs(size)}px`,
      color,
      fontStyle: weightFor(size, bold),
      resolution: textRes(),
    })
    .setDepth(depth);
}

/** Stencil başlık (Black Ops One): menü başlıkları, VANTAGE, büyük düğmeler. Gölge / parlama YOK. */
export function title(scene, x, y, str, size = 22, color = '#d1d5db', depth = 10) {
  return scene.add
    .text(x, y, str, {
      fontFamily: stencilFont(),
      fontSize: `${fsd(size)}px`,
      color,
      fontStyle: displayWeight(),
      resolution: textRes(),
    })
    .setDepth(depth);
}

export function rect(scene, x, y, w, h, fill, alpha = 1, depth = 10, stroke = null) {
  const r = scene.add.rectangle(x, y, w, h, fill, alpha).setOrigin(0, 0).setDepth(depth);
  if (stroke !== null) r.setStrokeStyle(2, stroke, 1);
  return r;
}

/** Basılı tutma: tuş en az bu kadar ms basık kalır; parmak daha uzun tutarsa kalkana kadar. Emniyet: bu süreyi aşan basış bırakılır. */
export const PRESS_MIN_MS = 90;
export const PRESS_MAX_MS = 2000;
export const PRESS_DY = 3;

/**
 * Buton "basma" efekti (Revizyon 50: CİDDİ ASKERİ TEMA; Revizyon 51: gerçek konsol tuşu davranışı): MEKANİK İÇE GÖMÜLME. Tuş 3 px aşağı iner,
 * bevel tersine döner (bg._pressed, bkz. Plates.js) ve PARMAK KALKANA KADAR basık kalır (en az 90 ms: çok hızlı dokunuşta da gömülme
 * görünür). Parmak tuşun dışına kayar / kaldırılırsa (pointerup / pointerupoutside / pointerout) geri çıkar. Emniyet: 2 sn'yi aşan basış
 * kendiliğinden bırakılır (olay kaçarsa tuş basık takılmaz). Ölçek büyütme / küçültme, zıplama, yay, parlama YOKTUR: yalnızca konum ve bevel.
 * Sürerken yeniden basılırsa önceki basış güvenle iptal edilir (taban konum korunur, birikmez).
 */
export function pressFeedback(scene, bg, txt, icon = null) {
  if (!scene || !scene.tweens || !bg || bg.active === false) return;
  const DY = PRESS_DY;
  const live = (o) => !!o && o.active !== false;
  const now = () => (scene.time && typeof scene.time.now === 'number' ? scene.time.now : 0);
  const prev = bg._press;
  if (prev) { if (prev.tween) prev.tween.stop(); if (prev.detach) prev.detach(); }
  // Revizyon 44: önceki basış bitmeden yeni basış gelirse, nesneler basık konumda duruyorsa ESKİ taban konumu kullanılır;
  // arada bir yerleşim (setPos) onları taşıdıysa güncel konum yeni tabandır (eskiden bayat konuma geri sıçrıyordu).
  const base = (o, saved) => {
    if (!live(o)) return { x: 0, y: 0 };
    if (prev && saved && o.x === saved.px && o.y === saved.py) return { x: saved.x, y: saved.y };
    return { x: o.x, y: o.y };
  };
  const st = {
    b: base(bg, prev && prev.b), t: base(txt, prev && prev.t), i: base(icon, prev && prev.i), tween: null,
    downAt: now(), released: false, detach: null,
  };
  bg._press = st;

  // down: tabanın DY aşağısı ve o konum KAYDEDİLİR. up: nesne hâlâ o konumdaysa tabana döner; arada yerleşim taşıdıysa DOKUNULMAZ
  // (tap yerleşimi değiştirdiyse düğme eski yerine geri zıplayıp dokunma alanını kaydırmaz).
  const put = (o, key) => {
    if (!live(o)) return;
    o.setPosition(st[key].x, st[key].y + DY);
    st[key].px = o.x;
    st[key].py = o.y;
  };
  const restore = (o, key) => {
    if (!live(o)) return;
    if (o.x === st[key].px && o.y === st[key].py) o.setPosition(st[key].x, st[key].y);
  };
  bg._pressed = true;
  put(bg, 'b');
  put(txt, 't');
  put(icon, 'i');

  const release = () => {
    if (st.released) return;
    st.released = true;
    if (st.detach) st.detach();
    if (bg.active === false) return;
    bg._pressed = false;
    restore(bg, 'b');
    restore(txt, 't');
    restore(icon, 'i');
    if (bg._press === st) bg._press = null;
  };
  // emniyet sayacı: bırakma olayı hiç gelmezse (sahne değişti, olay kaçtı) tuş basık takılmasın
  const arm = (ms, done) => {
    if (st.tween && st.tween.stop) st.tween.stop();
    st.tween = scene.tweens.addCounter({ from: 0, to: 1, duration: Math.max(1, Math.round(ms)), onComplete: done });
  };
  arm(PRESS_MAX_MS, release);
  // bırakma: en az PRESS_MIN_MS basık kalmış olsun
  const up = () => {
    if (st.released) return;
    const left = PRESS_MIN_MS - (now() - st.downAt);
    if (left <= 0) release();
    else arm(left, release);
  };
  const evs = ['pointerup', 'pointerupoutside', 'pointerout'];
  if (typeof bg.on === 'function') {
    for (const e of evs) bg.on(e, up);
    st.detach = () => { if (typeof bg.off === 'function') for (const e of evs) bg.off(e, up); st.detach = null; };
  }
}

/**
 * Dokunmatik buton. Dönen nesne: { bg, txt, setPos, setLabel, setFill,
 * setEnabled, setVisible, destroy }.
 * opts: { fill, stroke, size, color, depth, audio }
 */
/** Düğme yazısının sığdırma için en küçük ölçeği (okunabilirlik tabanı). */
export const BUTTON_MIN_FIT = 0.72;

/**
 * Tek satırlık bir yazıyı en çok `maxW` piksele sığdırır (ölçek 1 -> en çok `minK` küçültme).
 * Yazı değiştikten SONRA çağrılır. Kart alt satırları ve unvan şeritleri için.
 */
export function fitText(obj, maxW, minK = 0.7) {
  if (!obj) return obj;
  obj.setScale(1);
  const natural = obj.width;
  if (natural > maxW && natural > 0) obj.setScale(Math.max(minK, maxW / natural));
  return obj;
}

export function button(scene, label, w, h, onTap, opts = {}) {
  const depth = opts.depth ?? 12;
  const fill = opts.fill ?? COLORS.btn;
  const bg = rect(scene, 0, 0, w, h, fill, 1, depth, null);
  bg.setInteractive({ useHandCursor: true });
  // opts.register: tuş süsü grafiğini çağıran kaydeder (HUD'da ana kameradan gizlenmesi için)
  const deco = plate(scene, bg, { style: 'btn', accent: opts.accent ?? accentFor(fill), register: opts.register });
  const autoColor = opts.color === undefined;
  const txt = opts.display
    ? title(scene, 0, 0, label, opts.size ?? 15, opts.color ?? onFill(fill), depth + 1)
    : text(scene, 0, 0, label, opts.size ?? 15, opts.color ?? onFill(fill), true, depth + 1);
  txt.setOrigin(0.5);
  if (opts.wrap) txt.setWordWrapWidth(w - 12);
  txt.setAlign('center');

  // İsteğe bağlı SOL İKON (vektör, emoji değil): yazıyla birlikte ortalanır
  const iconSize = opts.iconSize ?? Math.round(Math.min(h * 0.5, 24));
  let icon = null;
  let iconColor = opts.iconColor ?? 0xd1d5db;
  // Otomatik sığdırma (Revizyon 28): yazı düğmeye sığmıyorsa küçültülür (en çok BUTTON_MIN_FIT).
  // Kaydırma yalnızca ölçek ile yapılır; txt.width ölçeksiz kaldığı için geri besleme döngüsü olmaz.
  let fitK = 1;
  const fit = () => {
    if (opts.wrap) return 1;
    const avail = btn.w - 8 - (icon && !stacked() ? iconSize + 7 : 0);
    const natural = txt.width;
    const k = natural > avail && natural > 0 ? Math.max(BUTTON_MIN_FIT, avail / natural) : 1;
    if (Math.abs(k - fitK) > 0.001) {
      fitK = k;
      txt.setScale(k);
    }
    return k;
  };
  // Revizyon 45: dikey düzen (ikon üstte) yalnızca ikon + yazı düğmenin yüksekliğine SIĞIYORSA; sığmıyorsa yan yana (eskiden alta taşıyordu)
  const stacked = () => !!(opts.iconTop && icon && iconSize + 4 + (txt.height || 14) * 0.9 <= btn.h - 6);
  const place = () => {
    const cy = btn.y + btn.h / 2;
    const k = fit();
    if (!icon) {
      txt.setPosition(btn.x + btn.w / 2, cy);
      return;
    }
    if (stacked()) {
      // Revizyon 36: dikey karo düzeni (ikon üstte, yazı altta): dar karolarda yazı için tam genişlik kalır
      const cx = btn.x + btn.w / 2;
      const th = (txt.height || 14) * k;
      const total = iconSize + 4 + th;
      const top = btn.y + Math.max(0, (btn.h - total) / 2);
      icon.setPosition(cx, top + iconSize / 2);
      txt.setPosition(cx, top + iconSize + 4 + th / 2);
      return;
    }
    const gap = 7;
    const tw = txt.width * k;
    const total = iconSize + gap + tw;
    const left = btn.x + btn.w / 2 - total / 2;
    icon.setPosition(left + iconSize / 2, cy);
    txt.setPosition(left + iconSize + gap + tw / 2, cy);
  };

  const btn = {
    isStacked: () => stacked(), // Revizyon 65: dikey (simge üstte) düzen mi? (yerleşim denetimi için)
    bg, txt, w, h, x: 0, y: 0, enabled: true, pad: { x: 0, y: 0 },
    get icon() { return icon; },
    setPos(x, y) {
      btn.x = x;
      btn.y = y;
      bg.setPosition(x, y);
      place();
      return btn;
    },
    resize(nw, nh) {
      btn.w = nw;
      btn.h = nh;
      bg.setSize(nw, nh);
      btn.applyHit();
      if (opts.wrap) txt.setWordWrapWidth(nw - 12);
      place();
      return btn;
    },
    /** Dokunma alanı: görsel boyut ne olursa olsun en az 44x44 (görsel aynı kalır, parmak payı çevreye taşar). */
    applyHit() {
      btn.pad = opts.hitPad === false ? { x: 0, y: 0 } : hitPadFor(btn.w, btn.h);
      const ha = bg.input && bg.input.hitArea;
      if (ha && typeof ha.setTo === 'function') ha.setTo(-btn.pad.x, -btn.pad.y, btn.w + 2 * btn.pad.x, btn.h + 2 * btn.pad.y);
      else if (ha && ha.setSize) ha.setSize(btn.w, btn.h);
    },
    hitRect() {
      return { x: bg.x - btn.pad.x, y: bg.y - btn.pad.y, w: btn.w + 2 * btn.pad.x, h: btn.h + 2 * btn.pad.y };
    },
    setLabel(s) { if (txt.text !== s) { txt.setText(s); place(); } return btn; },
    /** İkon kimliği (null = ikonsuz) ve isteğe bağlı renk. */
    setIcon(id, color) {
      if (color !== undefined) iconColor = color;
      if (!id) {
        if (icon) { icon.setVisible(false); icon = null; place(); }
        return btn;
      }
      if (!icon) {
        icon = makeIcon(scene, id, 0, 0, iconSize, iconColor).setDepth(depth + 2);
        icon.setAlpha(btn.enabled ? 1 : 0.55);
        icon.setVisible(bg.visible !== false);
      } else {
        setIcon(icon, id, iconColor);
      }
      place();
      return btn;
    },
    setFill(c) { bg.setFillStyle(c, 1); deco.setAccent(accentFor(c)); if (autoColor) txt.setColor(onFill(c)); return btn; },
    setEnabled(v) {
      btn.enabled = v;
      bg.setAlpha(v ? 1 : 0.45);
      txt.setAlpha(v ? 1 : 0.55);
      if (icon) icon.setAlpha(v ? 1 : 0.55);
      return btn;
    },
    setVisible(v) { bg.setVisible(v); txt.setVisible(v); if (icon) icon.setVisible(v); return btn; },
    destroy() { bg.destroy(); txt.destroy(); if (icon) icon.destroy(); },
  };
  if (opts.icon) btn.setIcon(opts.icon);
  btn.applyHit();

  bg.on('pointerdown', () => {
    if (!btn.enabled) return;
    if (opts.audio) opts.audio.play('click');
    Haptics.impact('light', 40);
    pressFeedback(scene, bg, txt, icon);
    onTap();
  });
  return btn;
}

export function bar(scene, w, h, fill, depth = 11) {
  const bg = rect(scene, 0, 0, w, h, COLORS.bar, 1, depth);
  const fg = rect(scene, 0, 0, 1, h, fill, 1, depth + 1);
  return {
    bg, fg,
    setPos(x, y) { bg.setPosition(x, y); fg.setPosition(x, y); },
    setRatio(r) { fg.setSize(Math.max(1, Math.round(w * Math.max(0, Math.min(1, r)))), h); },
    setVisible(v) { bg.setVisible(v); fg.setVisible(v); },
    destroy() { bg.destroy(); fg.destroy(); },
  };
}

const TOAST_COLORS = Object.freeze({ info: THEME_CSS.text, good: THEME_CSS.greenSoft, warn: THEME_CSS.redSoft });

/** Ekranda kısa süre görünen mesaj yöneticisi. */
export class ToastManager {
  constructor(scene, depth = 95) {
    this.scene = scene;
    this.depth = depth;
    this.items = [];
  }

  /** ms: ekranda kalma süresi (varsayılan 3000; Revizyon 58: geri tuşu uyarısı 2000). */
  show(str, kind = 'info', ms = 3000) {
    const obj = this.scene.add
      .text(0, 0, str, {
        fontFamily: FONT,
        fontSize: `${fs(14)}px`,
        fontStyle: '600',
        color: adaptHex(TOAST_COLORS[kind] || TOAST_COLORS.info, runtime.colorblind),
        backgroundColor: THEME_CSS.card,
        padding: { x: 12, y: 6 },
        resolution: RES,
        align: 'center',
        wordWrap: { width: Math.max(220, this.scene.scale.width * 0.7) },
      })
      .setOrigin(0.5, 1)
      .setDepth(this.depth);
    this.items.push({ obj, born: this.scene.time.now, life: ms });
    while (this.items.length > 3) this.items.shift().obj.destroy();
  }

  /** Her karede çağır; baseY = en alttaki toast'un alt çizgisi. */
  update(time, centerX, baseY) {
    let y = baseY;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      const age = time - it.born;
      const life = it.life || 3000;
      if (age > life) {
        it.obj.destroy();
        this.items.splice(i, 1);
        continue;
      }
      it.obj.setAlpha(age > life - 600 ? 1 - (age - (life - 600)) / 600 : 1);
      it.obj.setPosition(centerX, y);
      y -= it.obj.height + 4;
    }
  }

  destroy() {
    for (const it of this.items) it.obj.destroy();
    this.items = [];
  }
}
