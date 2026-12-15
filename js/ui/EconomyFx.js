// =====================================================================
// VANTAGE: World PvP - js/ui/EconomyFx.js
// Revizyon 64 (Bölüm 5): EKONOMİ VE KAYNAK GERİ BİLDİRİMİ ("Saha Muhasebesi").
//   - Kazanç yazısı HUD'daki kaynak renginde süzülür (altın = kehribar, jeton = buz mavisi), sayaç kısa "tık" yapar
//   - Harcama yazısı mat kızıl-kahve, AŞAĞI düşer
//   - Yetersiz kaynak: düğme / sayaç yatayda 3 kez ±4 px sallanır (240 ms), eksik miktar küçük kırmızı yazı
//   - Mat madeni para uçuşu (en çok 5, fxScale ile azalır), altın / jeton sayacına
//   - Aynı türden ödüller 800 ms içinde tek yazıda toplanır (GainMerger)
//   - Mühür bandı (kabile yok etme, seviye / başarım) ve madalya sıçraması
// Kurallar: parlama / glow / konfeti YOK; saniyede en çok 3 ışık değişimi; hiçbir animasyon 1 sn'yi aşmaz
// (bekleme süreleri hariç). "Hareketi azalt": yazı yerinde kısa belirir ve söner; sallanma, uçuş, sıçrama YOK.
// Saf mantık (kind, mergeKey, coinCount, GainMerger, fmtSigned) testlerde doğrudan denenir.
// =====================================================================
import { FONT_FAMILY, FONT_DISPLAY, THEME, THEME_CSS, fs, fsd, displayWeight } from './Theme.js';
import { runtime } from './UiRuntime.js';
import { fmtShort } from '../utils/format.js';

export const ECON = Object.freeze({
  gainMs: 700,        // kazanç yazısı süzülme + sönme
  gainRise: 40,       // px yukarı
  gainSize: 16,
  spendMs: 600,       // harcama yazısı aşağı düşme + sönme
  spendFall: 24,      // px aşağı
  tickMs: 150,        // sayaç tıkı
  mergeMs: 800,       // aynı türden ödülleri toplama penceresi
  maxCoins: 5,        // en çok uçan para
  coinStagger: 60,    // paralar arası gecikme
  coinFlyMs: 620,     // tek para uçuşu (son para ~ 860 ms'de iner)
  shakeMs: 240,       // yetersiz kaynak sallanması
  shakeAmp: 4,        // px
  shakeCycles: 3,
  bannerMs: 900,      // mühür bandı toplam
  medalMs: 350,       // madalya sıçraması
  maxLive: 14,        // aynı anda en çok yazı + para nesnesi grubu
});

/** Kaynak türleri: renk HUD'daki sayaçla aynı. */
export const KINDS = Object.freeze({
  gold: { css: THEME_CSS.goldSoft, hex: THEME.goldSoft },
  token: { css: THEME_CSS.iceSoft, hex: THEME.iceSoft || THEME.ice },
  spend: { css: THEME_CSS.redSoft, hex: THEME.redSoft || THEME.red },
  xp: { css: THEME_CSS.greenSoft, hex: THEME.greenSoft },
  good: { css: THEME_CSS.greenSoft, hex: THEME.greenSoft },
});

export function kindOf(name) { return KINDS[name] || KINDS.gold; }

/** "+50" / "-55K": 1000 ve üstü kısaltılır (K / M). */
export function shortNum(n) {
  return fmtShort(n);
}
export function fmtSigned(n, sign = n >= 0 ? '+' : '-') { return `${sign}${shortNum(n)}`; }

/** Uçacak para sayısı: miktara göre 1..5, fxScale ile azalır, Hareketi azalt'ta 0. */
export function coinCount(amount, rt = runtime) {
  if (!(amount > 0) || rt.reduceMotion) return 0;
  const base = amount >= 20000 ? 5 : amount >= 5000 ? 4 : amount >= 1000 ? 3 : amount >= 250 ? 2 : 1;
  const sc = rt.profile && Number.isFinite(rt.profile.fxScale) ? rt.profile.fxScale : 1;
  if (sc <= 0) return 0;
  return Math.max(1, Math.min(ECON.maxCoins, Math.round(base * Math.min(1, sc))));
}

/**
 * Toplu birleştirme: aynı anahtarlı ödüller 800 ms penceresinde TEK yazıda toplanır.
 * İlk ödül hemen gösterilir (gecikme hissi yok) ve pencere açılır; pencere içindekiler birikir ve pencere
 * bitince tek yazı olarak çıkar. Saf: zamanı çağıran verir.
 */
export class GainMerger {
  constructor(ms = ECON.mergeMs) { this.ms = ms; this.win = new Map(); }
  /** @returns {{show:number}|null} hemen gösterilecek tutar (yoksa null) */
  add(key, amount, now) {
    if (!(amount > 0)) return null;
    const w = this.win.get(key);
    if (!w || now - w.start >= this.ms) {
      this.win.set(key, { start: now, acc: 0 });
      return { show: amount };
    }
    w.acc += amount;
    return null;
  }
  /** Süresi dolan pencerelerin birikmiş tutarlarını döker. @returns {{key:string, amount:number}[]} */
  flush(now) {
    const out = [];
    for (const [key, w] of this.win) {
      if (now - w.start >= this.ms) {
        if (w.acc > 0) out.push({ key, amount: w.acc });
        this.win.delete(key);
      }
    }
    return out;
  }
  clear() { this.win.clear(); }
}

const live = (rt) => !rt.reduceMotion;

export class EconomyFx {
  /**
   * @param {Phaser.Scene} scene
   * @param {{reg?:(obj:any, depth:number)=>any, audio?:any, depth?:number}} [o]
   */
  constructor(scene, o = {}) {
    this.scene = scene;
    this.reg = o.reg || ((obj, d) => obj.setDepth(d));
    this.audio = o.audio || null;
    this.depth = o.depth ?? 60;
    this.active = 0;
    this._objs = new Set();
    this._tickTw = new WeakMap();
  }

  _text(x, y, str, css, size, display = false) {
    const t = this.scene.add.text(x, y, str, {
      fontFamily: display ? FONT_DISPLAY : FONT_FAMILY,
      fontSize: `${display ? fsd(size) : fs(size)}px`,
      fontStyle: display ? displayWeight() : '700',
      color: css,
      stroke: THEME_CSS.shadow,
      strokeThickness: 3,
      resolution: Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1),
    });
    t.setOrigin(0.5);
    this.reg(t, this.depth);
    this._objs.add(t);
    return t;
  }

  _done(obj) {
    this._objs.delete(obj);
    if (obj && obj.destroy) obj.destroy();
  }

  /** Kazanç yazısı: kaynağın rengiyle yukarı süzülür (700 ms). */
  gain(x, y, str, kind = 'gold') {
    if (this.active >= ECON.maxLive) return null;
    const k = kindOf(kind);
    const t = this._text(x, y, str, k.css, ECON.gainSize);
    this.active++;
    const rm = !live(runtime);
    this.scene.tweens.add({
      targets: t,
      y: rm ? y : y - ECON.gainRise,
      alpha: 0,
      duration: rm ? 500 : ECON.gainMs,
      ease: 'Cubic.easeOut',
      onComplete: () => { this.active--; this._done(t); },
    });
    return t;
  }

  /** Harcama yazısı: mat kızıl-kahve, aşağı düşer (600 ms). */
  spend(x, y, str) {
    if (this.active >= ECON.maxLive) return null;
    const t = this._text(x, y, str, KINDS.spend.css, ECON.gainSize - 1);
    this.active++;
    const rm = !live(runtime);
    this.scene.tweens.add({
      targets: t,
      y: rm ? y : y + ECON.spendFall,
      alpha: 0,
      duration: rm ? 450 : ECON.spendMs,
      ease: 'Cubic.easeIn',
      onComplete: () => { this.active--; this._done(t); },
    });
    return t;
  }

  /** Sayaç tıkı: 150 ms'de 1 -> 1,12 -> 1 (Hareketi azalt: yok). */
  tick(obj) {
    if (!obj || !live(runtime) || typeof obj.setScale !== 'function') return;
    const prev = this._tickTw.get(obj);
    if (prev && prev.stop) prev.stop();
    obj.setScale(1);
    const tw = this.scene.tweens.add({ targets: obj, scale: 1.12, duration: ECON.tickMs / 2, yoyo: true, ease: 'Sine.easeOut', onComplete: () => { if (obj.setScale) obj.setScale(1); } });
    this._tickTw.set(obj, tw);
  }

  /**
   * Yetersiz kaynak: nesneler yatayda 3 kez ±4 px sallanır (toplam 240 ms). Konum ışık değişimi değildir;
   * yine de Hareketi azalt'ta sallanma YOK (yalnızca renk tonu tek sefer değişir).
   * @param {any[]} objs  sallanacak nesneler
   */
  shake(objs) {
    const list = (Array.isArray(objs) ? objs : [objs]).filter((o) => o && typeof o.x === 'number');
    if (!list.length || !live(runtime)) return false;
    const per = ECON.shakeMs / (ECON.shakeCycles * 2);
    for (const o of list) {
      const x0 = o._shakeX !== undefined ? o._shakeX : o.x;
      o._shakeX = x0;
      o.x = x0;
      const chain = [];
      for (let i = 0; i < ECON.shakeCycles; i++) {
        chain.push({ x: x0 + ECON.shakeAmp, duration: per, ease: 'Sine.easeInOut' });
        chain.push({ x: x0 - ECON.shakeAmp, duration: per, ease: 'Sine.easeInOut' });
      }
      chain.push({ x: x0, duration: per / 2 });
      this.scene.tweens.chain
        ? this.scene.tweens.chain({ targets: o, tweens: chain, onComplete: () => { o.x = x0; o._shakeX = undefined; } })
        : this.scene.tweens.add({ targets: o, x: x0 + ECON.shakeAmp, duration: ECON.shakeMs, yoyo: true, onComplete: () => { o.x = x0; o._shakeX = undefined; } });
    }
    return true;
  }

  /** Yazı rengini tek sefer kızartıp geri alır (tek ışık değişimi). */
  flashColor(txt, css = KINDS.spend.css, ms = 400) {
    if (!txt || !txt.setColor) return;
    const back = txt._baseColor || (txt.style && txt.style.color) || THEME_CSS.text;
    txt._baseColor = back;
    txt.setColor(css);
    this.scene.time.delayedCall(ms, () => { if (txt.active !== false && txt.setColor) txt.setColor(back); txt._baseColor = undefined; });
  }

  /**
   * Mat madeni paralar: (from) -> (to). En çok 5, fxScale ile azalır. Her para iner inmez onArrive(i, n).
   * @returns {number} uçan para sayısı
   */
  coins(from, to, amount, onArrive = null, kind = 'gold') {
    const n = coinCount(amount);
    if (!n) return 0;
    const k = kindOf(kind);
    for (let i = 0; i < n; i++) {
      if (this.active >= ECON.maxLive + 6) break;
      const g = this.scene.add.graphics();
      g.fillStyle(k.hex, 1);
      g.fillCircle(0, 0, 5);
      g.fillStyle(THEME.panel, 0.55);
      g.fillCircle(0, 0, 2.2);
      const jx = (i - (n - 1) / 2) * 8;
      g.setPosition(from.x + jx, from.y);
      g.setAlpha(0);
      this.reg(g, this.depth);
      this._objs.add(g);
      this.active++;
      this.scene.tweens.add({
        targets: g,
        x: to.x, y: to.y,
        alpha: { from: 1, to: 1 },
        scale: { from: 1, to: 0.7 },
        delay: i * ECON.coinStagger,
        duration: ECON.coinFlyMs,
        ease: 'Cubic.easeIn',
        onStart: () => g.setAlpha(1),
        onComplete: () => { this.active--; this._done(g); if (onArrive) onArrive(i, n); },
      });
    }
    return n;
  }

  /**
   * Mühür bandı: koyu plaka + çift çerçeve + başlık (+ alt yazı). 300 ms'de "vurulur" (1,6 -> 1), bekler, söner.
   * @returns {{destroy:()=>void}|null}
   */
  banner({ x, y, title, sub = '', ink = THEME.goldSoft, holdMs = 400 }) {
    if (!this.scene.add) return null;
    const css = '#' + ink.toString(16).padStart(6, '0');
    const t = this._text(x, y - (sub ? 8 : 0), title, css, 20, true);
    const s = sub ? this._text(x, y + 14, sub, css, 12) : null;
    const w = Math.round(Math.max(t.width || 160, s ? s.width || 0 : 0) + 34);
    const h = sub ? 56 : 40;
    const g = this.scene.add.graphics();
    g.fillStyle(THEME.panel, 0.92);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.lineStyle(2, ink, 1);
    g.strokeRect(-w / 2, -h / 2, w, h);
    g.lineStyle(1, ink, 1);
    g.strokeRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
    g.setPosition(x, y);
    this.reg(g, this.depth - 0.5);
    this._objs.add(g);
    const parts = [g, t, s].filter(Boolean);
    const rm = !live(runtime);
    const slam = rm ? 0 : 300;
    const total = Math.max(ECON.bannerMs, slam + holdMs + 300);
    const place = (sc, a) => {
      g.setScale(sc).setAlpha(a);
      t.setScale(sc).setAlpha(a);
      t.setPosition(x, y + (sc - 1) * 0 - (sub ? 8 * sc : 0));
      if (s) s.setScale(sc).setAlpha(a).setPosition(x, y + 14 * sc);
    };
    place(rm ? 1 : 1.6, 0);
    let dead = false;
    const dispose = () => { if (dead) return; dead = true; for (const p of parts) this._done(p); };
    this.scene.tweens.addCounter({
      from: 0, to: total, duration: total,
      onUpdate: (tw) => {
        if (dead) return;
        const v = tw.getValue();
        if (v < slam) { const k = v / slam; place(1.6 - 0.6 * k * k, Math.min(1, k * 1.8)); }
        else if (v < total - 300) place(1, 1);
        else place(1, Math.max(0, 1 - (v - (total - 300)) / 300));
      },
      onComplete: dispose,
    });
    return { destroy: dispose };
  }


  /**
   * GÜNLÜK SANDIK (C konsepti): 7 günlük şerit (bugün kehribar damgalı) + sandık; kapak 300 ms açılır, ödül ikonları 100 ms aralıkla
   * sıçrar (toplam ~0,9 sn), kısa bekler, söner. Parlama / ışık huzmesi / konfeti YOK. Hareketi azalt: sandık açık, ödüller sabit.
   * @param {{x:number,y:number,day:number,cycle:number,items:{label:string,kind?:string}[],holdMs?:number,onOpen?:()=>void}} o
   */
  chestOpen(o) {
    if (!this.scene.add) return null;
    const rm = !live(runtime);
    const { x, y } = o;
    const cycle = Math.max(1, Math.min(7, o.cycle || 7));
    const day = Math.max(1, Math.min(cycle, o.day || 1));
    const parts = [];
    const add = (obj, d = 0) => { this.reg(obj, this.depth + d); this._objs.add(obj); parts.push(obj); return obj; };

    // Gün şeridi
    const sg = add(this.scene.add.graphics(), -1);
    const gap = 22;
    const x0 = x - ((cycle - 1) * gap) / 2;
    for (let i = 1; i <= cycle; i++) {
      const cx = x0 + (i - 1) * gap;
      const cy = y - 64;
      const today = i === day;
      sg.fillStyle(i <= day ? (today ? THEME.goldSoft : THEME.green) : THEME.card, 1);
      sg.fillRect(cx - 8, cy - 8, 16, 16);
      sg.lineStyle(today ? 2 : 1, today ? THEME.goldSoft : THEME.line, 1);
      sg.strokeRect(cx - 8, cy - 8, 16, 16);
    }
    add(this._text(x, y - 86, `GÜN ${day} / ${cycle}`, THEME_CSS.goldSoft, 12), 0);

    // Sandık gövdesi + kapak (menteşe sol-alt kenarda: kapak yukarı döner)
    const body = add(this.scene.add.graphics());
    body.fillStyle(THEME.card, 1);
    body.fillRect(-30, -4, 60, 34);
    body.lineStyle(2, THEME.goldSoft, 1);
    body.strokeRect(-30, -4, 60, 34);
    body.fillStyle(THEME.goldDeep || THEME.gold, 1);
    body.fillRect(-4, 6, 8, 10);
    body.setPosition(x, y);
    const lid = add(this.scene.add.graphics(), 0.2);
    lid.fillStyle(THEME.cardHi || THEME.card, 1);
    lid.fillRect(0, -14, 60, 14);
    lid.lineStyle(2, THEME.goldSoft, 1);
    lid.strokeRect(0, -14, 60, 14);
    lid.setPosition(x - 30, y - 4);

    const items = (o.items || []).slice(0, 3);
    const itemObjs = items.map((it, i) => {
      const k = kindOf(it.kind || 'token');
      const t = add(this._text(x + (i - (items.length - 1) / 2) * 76, y - 30, it.label, k.css, 15), 0.3);
      t.setAlpha(rm ? 1 : 0);
      if (!rm) t.setScale(0.4);
      return t;
    });
    let dead = false;
    const dispose = () => { if (dead) return; dead = true; for (const p of parts) this._done(p); };
    const hold = o.holdMs ?? 600;
    const openMs = rm ? 0 : 300;
    const popStart = openMs;
    const popGap = 100;
    const total = rm ? hold + 250 : openMs + popGap * Math.max(0, items.length - 1) + 140 + hold + 250;
    if (rm) lid.setRotation(-1.0);
    let opened = false;
    this.scene.tweens.addCounter({
      from: 0, to: total, duration: total,
      onUpdate: (tw) => {
        if (dead) return;
        const v = tw.getValue();
        if (!rm) lid.setRotation(-1.0 * Math.min(1, v / openMs));
        if (!opened && v >= openMs) { opened = true; if (o.onOpen) o.onOpen(); }
        if (!rm) {
          itemObjs.forEach((t, i) => {
            const k = Math.max(0, Math.min(1, (v - popStart - i * popGap) / 140));
            t.setAlpha(k);
            t.setScale(0.4 + 0.72 * Math.min(1, k * 1.25) - (k > 0.8 ? (k - 0.8) * 0.6 : 0));
          });
        }
        const fadeAt = total - 250;
        if (v > fadeAt) {
          const a = Math.max(0, 1 - (v - fadeAt) / 250);
          for (const p of parts) if (p.setAlpha) p.setAlpha(a);
        }
      },
      onComplete: () => { if (!opened) { opened = true; if (o.onOpen) o.onOpen(); } dispose(); },
    });
    if (rm && !opened) { opened = true; if (o.onOpen) o.onOpen(); }
    return { destroy: dispose, items: itemObjs, lid };
  }

  /** Madalya: 350 ms'de 0,4 -> 1,12 -> 1 sıçrar (Hareketi azalt: sabit). `obj` verilen nesnenin ölçeğini oynatır. */
  medalPop(obj) {
    if (!obj || typeof obj.setScale !== 'function') return;
    if (!live(runtime)) { obj.setScale(1); return; }
    obj.setScale(0.4);
    this.scene.tweens.add({
      targets: obj, scale: 1.12, duration: ECON.medalMs * 0.6, ease: 'Sine.easeOut',
      onComplete: () => this.scene.tweens.add({ targets: obj, scale: 1, duration: ECON.medalMs * 0.4, ease: 'Sine.easeIn' }),
    });
  }

  destroy() {
    for (const o of [...this._objs]) this._done(o);
    this._objs.clear();
    this.active = 0;
  }
}

/** Dünya koordinatını (kamera görüşüne göre) ekran koordinatına çevirir; kamera yoksa olduğu gibi döner. */
export function worldToScreen(cam, wx, wy) {
  if (!cam || !cam.worldView) return { x: wx, y: wy };
  const z = cam.zoom || 1;
  return { x: (wx - cam.worldView.x) * z, y: (wy - cam.worldView.y) * z };
}
