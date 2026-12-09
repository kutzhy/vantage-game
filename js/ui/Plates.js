// =====================================================================
// VANTAGE: World PvP - js/ui/Plates.js
// "SAVAŞ ODASI" arayüz dili (Revizyon 20): mat, opak, keskin köşeli METAL PANELLER ve
// tuş takımı (keypad) düğmeleri. Cam, neon parlama ve yuvarlak hat YOKTUR.
//   - PAL / PAL_CSS: arayüzün kullandığı mat anlam renkleri (Theme.js'ten türer)
//   - plate(scene, rect, opts): opak dikdörtgenin üstüne metal kenar, bevel, perçin, çizik ve
//     vurgu şeridi çizer. Dikdörtgen taşındığında / boyutlandığında / gizlendiğinde / basıldığında
//     süs kendiliğinden eşitlenir (sahne 'update'); çizim yalnızca değişimde yapılır.
//   - drawPlate / drawKey / drawChip: saf çizim fonksiyonları (test edilebilir)
//   - accentFor(): dolgu rengine göre mat vurgu rengi
//   - leagueText(), cssColor(), flagGlyph(): küçük metin yardımcıları
// Parlak (neon / alev / plazma) çizimler yalnızca Neon.js'te kalır ve yalnızca Mağaza + PRESTİJ
// kozmetikler tarafından kullanılır.
// =====================================================================
import { getRankedInfo } from '../config.js';
import { getFlag } from '../data/flags.js';
import { THEME, THEME_CSS } from './Theme.js';

/** Sayısal mat anlam renkleri (çizgi / halka / ikon). */
export const PAL = Object.freeze({
  bg: THEME.bg,
  panel: THEME.panel,
  panelHi: THEME.cardHi,
  info: THEME.ice,          // seçim, bilgi
  gold: THEME.gold,         // altın, gelir
  ok: THEME.green,          // asker, başarı
  danger: THEME.red,        // tehlike, düşman
  warn: THEME.orange,       // bomba, uyarı
  special: THEME.violet,    // Jeton, Ranked
  steel: THEME.steel,
});

/** Metin renkleri (CSS). Hepsi panel üstünde >= 5:1 kontrastlıdır. */
export const PAL_CSS = Object.freeze({
  text: THEME_CSS.text,
  dim: THEME_CSS.textDim,
  info: THEME_CSS.iceSoft,
  gold: THEME_CSS.goldSoft,
  ok: THEME_CSS.greenSoft,
  danger: THEME_CSS.redSoft,
  warn: '#e0a46a',
  special: '#b5a7cf',
});

/** Dolgu rengine göre vurgu rengi (rol -> renk). */
const ACCENT_BY_FILL = new Map([
  [THEME.btn, THEME.steel],              // normal
  [THEME.iceDeep, THEME.ice],            // etkin / birincil
  [THEME.redDeep, THEME.red],            // tehlike
  [THEME.greenDeep, THEME.green],        // iyi
  [THEME.violetDeep, THEME.violet],      // Ranked / özel
  [THEME.gold, THEME.goldSoft],          // kehribar dolgu
  [THEME.orange, THEME.goldSoft],
]);
export function accentFor(fill, fallback = PAL.steel) {
  return ACCENT_BY_FILL.get(fill) ?? fallback;
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Küçük, deterministik rastgele (çizikler her çizimde aynı yerde durur). */
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------
// ÇİZİM: PANEL / TUŞ / ETİKET
// ---------------------------------------------------------------------
/** Opak metal panel: kenar, bevel, vurgu şeridi, perçinler ve aşınma çizikleri. */
export function drawPlate(g, x, y, w, h, accent) {
  // dış karanlık kenar + paslı metal çerçeve
  g.lineStyle(1, THEME.shadow, 1);
  g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  g.lineStyle(1, THEME.line, 1);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  // bevel: üst/sol aydınlık, alt/sağ karanlık (yassı metal levha)
  g.fillStyle(THEME.bevelHi, 0.3);
  g.fillRect(x + 1, y + 1, w - 2, 1);
  g.fillRect(x + 1, y + 1, 1, h - 2);
  g.fillStyle(THEME.bevelLo, 0.7);
  g.fillRect(x + 1, y + h - 2, w - 2, 1);
  g.fillRect(x + w - 2, y + 1, 1, h - 2);
  // vurgu şeridi (başlık sekmesi): mat, parlamasız
  const tab = Math.max(10, Math.min(34, Math.round(w * 0.28)));
  g.fillStyle(accent, 1);
  g.fillRect(x + 6, y, tab, 2);

  if (w >= 48 && h >= 28) {
    // perçinler
    const inset = 5;
    for (const [rx, ry] of [[x + inset, y + inset + 2], [x + w - inset, y + inset + 2], [x + inset, y + h - inset], [x + w - inset, y + h - inset]]) {
      g.fillStyle(THEME.bevelLo, 0.9);
      g.fillCircle(rx, ry, 2.2);
      g.fillStyle(THEME.rivet, 1);
      g.fillCircle(rx, ry, 1.5);
      g.fillStyle(THEME.bevelHi, 0.8);
      g.fillCircle(rx - 0.5, ry - 0.5, 0.6);
    }
  }
  if (w >= 64 && h >= 36) {
    // aşınma çizikleri (alan büyüdükçe artar, en çok 6)
    const rnd = rng((Math.round(w) * 73856093) ^ (Math.round(h) * 19349663));
    const n = Math.min(6, Math.floor((w * h) / 3500));
    for (let i = 0; i < n; i++) {
      const sx = x + 10 + rnd() * Math.max(1, w - 30);
      const sy = y + 8 + rnd() * Math.max(1, h - 16);
      const len = 6 + rnd() * 16;
      const dy = (rnd() - 0.5) * 5;
      g.lineStyle(1, i % 3 === 0 ? THEME.bevelHi : THEME.scratch, i % 3 === 0 ? 0.14 : 0.8);
      g.lineBetween(sx, sy, Math.min(x + w - 8, sx + len), Math.max(y + 4, Math.min(y + h - 4, sy + dy)));
    }
  }
}

/** Tuş takımı düğmesi: kabarık (yukarıda) ya da içe gömülü (basılı). */
export function drawKey(g, x, y, w, h, accent, pressed = false) {
  g.lineStyle(1, THEME.shadow, 1);
  g.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
  // Revizyon 50: MAT KUMLANMIŞ ÇELİK yüzey (konsol tuşu). Beyaz parlama bandı / fırça çizgisi YOK: alt kısım hafif koyu bant +
  // az sayıda koyu, deterministik "kum" lekesi (x, y, w, h'den türetilir; her çizimde aynı). Yalnızca değişimde çizilir (PlateSync).
  if (w >= 24 && h >= 20) {
    const topH = Math.max(2, Math.floor(h * 0.42));
    g.fillStyle(0x000000, pressed ? 0.12 : 0.08);
    g.fillRect(x + 2, y + topH, w - 4, Math.max(1, h - topH - 3));
    if (!pressed) {
      const n = Math.min(14, Math.floor((w * h) / 900));
      let hs = (Math.imul(Math.round(x) + 31, 73856093) ^ Math.imul(Math.round(y) + 17, 19349663) ^ Math.imul(Math.round(w) + 7, 83492791)) >>> 0;
      g.fillStyle(0x000000, 0.1);
      for (let i = 0; i < n; i++) {
        hs = (Math.imul(hs, 1664525) + 1013904223) >>> 0;
        const gx = x + 3 + (hs % Math.max(1, w - 8));
        hs = (Math.imul(hs, 1664525) + 1013904223) >>> 0;
        const gy = y + 3 + (hs % Math.max(1, h - 8));
        g.fillRect(gx, gy, 2, 1);
      }
    }
  }
  if (!pressed) {
    g.fillStyle(THEME.bevelHi, 0.55);
    g.fillRect(x, y, w, 1);
    g.fillRect(x, y, 1, h);
    g.fillStyle(THEME.bevelLo, 0.9);
    g.fillRect(x, y + h - 2, w, 2);
    g.fillRect(x + w - 2, y, 2, h);
  } else {
    g.fillStyle(0x000000, 0.22);
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(THEME.bevelLo, 0.95);
    g.fillRect(x, y, w, 2);
    g.fillRect(x, y, 2, h);
    g.fillStyle(THEME.bevelHi, 0.4);
    g.fillRect(x, y + h - 1, w, 1);
    g.fillRect(x + w - 1, y, 1, h);
  }
  // sol vurgu şeridi (rol rengi), mat
  g.fillStyle(accent, 1);
  g.fillRect(x + 3, y + 4, 3, Math.max(2, h - 8));
  // konsol tuşu vidaları: geniş tuşların sağ iki köşesinde küçük iki vida (tuş takımı hissi)
  if (w >= 120 && h >= 36) {
    for (const [sx, sy] of [[x + w - 7, y + 7], [x + w - 7, y + h - 8]]) {
      g.fillStyle(THEME.bevelLo, 0.9);
      g.fillCircle(sx, sy, 2.1);
      g.fillStyle(THEME.rivet, 0.9);
      g.fillCircle(sx, sy, 1.4);
      g.lineStyle(1, THEME.bevelLo, 0.9);
      g.lineBetween(sx - 1, sy + 0.8, sx + 1, sy - 0.8);
    }
  }
}

/** Etiket / şerit: ince çerçeve + sol vurgu şeridi. */
export function drawChip(g, x, y, w, h, accent) {
  g.lineStyle(1, THEME.line, 1);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.fillStyle(accent, 1);
  g.fillRect(x, y + 2, 3, Math.max(2, h - 4));
}

// ---------------------------------------------------------------------
// SÜS EŞİTLEYİCİ
// ---------------------------------------------------------------------
class PlateSync {
  constructor(scene) {
    this.scene = scene;
    this.items = new Set();
    this._onUpdate = () => this.update();
    scene.events.on('update', this._onUpdate);
    scene.events.once('shutdown', () => this.destroy());
  }

  add(rect, opts) {
    const gfx = this.scene.add.graphics();
    if (opts.register) opts.register(gfx, rect);
    else gfx.setDepth(num(rect.depth, 10) + 0.5);
    const item = {
      rect, gfx,
      style: opts.style || 'panel',
      accent: opts.accent ?? PAL.info,
      key: '',
      setAccent(c) { item.accent = c; item.key = ''; },
    };
    this.items.add(item);
    this._draw(item, true);
    return item;
  }

  update() {
    for (const item of this.items) {
      const r = item.rect;
      if (!r || r.active === false || r.destroyed === true || item.gfx.active === false || item.gfx.destroyed === true) {
        this.items.delete(item);
        if (item.gfx && item.gfx.active !== false && item.gfx.destroy) item.gfx.destroy();
        continue;
      }
      this._draw(item, false);
    }
  }

  _draw(item, force) {
    const r = item.rect;
    const g = item.gfx;
    const visible = r.visible !== false;
    const alpha = num(r.alpha, 1);
    if (g.visible !== visible) g.setVisible(visible);
    if (!visible) return;
    if (g.alpha !== alpha) g.setAlpha(alpha);

    const sx = num(r.scaleX, 1);
    const sy = num(r.scaleY, 1);
    const w = num(r.width, 0) * sx;
    const h = num(r.height, 0) * sy;
    const x = num(r.x, 0);
    const y = num(r.y, 0);
    const pressed = r._pressed === true;
    const key = `${x}|${y}|${w}|${h}|${item.accent}|${pressed ? 1 : 0}`;
    if (!force && key === item.key) return;
    item.key = key;

    g.clear();
    if (w < 6 || h < 6) return;
    if (item.style === 'btn') drawKey(g, x, y, w, h, item.accent, pressed);
    else if (item.style === 'chip') drawChip(g, x, y, w, h, item.accent);
    else drawPlate(g, x, y, w, h, item.accent);
  }

  destroy() {
    this.scene.events.off('update', this._onUpdate);
    for (const item of this.items) {
      if (item.gfx && item.gfx.destroy) item.gfx.destroy();
    }
    this.items.clear();
    this.scene.__plates = null;
  }
}

/**
 * Opak bir dikdörtgene metal panel / tuş / etiket süsü ekler.
 * @param {Phaser.Scene} scene
 * @param {Phaser.GameObjects.Rectangle} rect  (origin 0,0, alpha 1)
 * @param {{style?:'panel'|'btn'|'chip', accent?:number, register?:(g:any, rect:any)=>void}} [opts]
 * @returns {{setAccent:(c:number)=>void}}
 */
export function plate(scene, rect, opts = {}) {
  if (!scene || !scene.events || !scene.add) return { setAccent() {} };
  if (!scene.__plates) scene.__plates = new PlateSync(scene);
  return scene.__plates.add(rect, opts);
}

// ---------------------------------------------------------------------
// LİG ETİKETLERİ / KÜÇÜK YARDIMCILAR
// ---------------------------------------------------------------------
/** "Er III  •  45 LP" (ikon ayrı çizilir: Icons.js, info.icon) */
export function leagueText(lp, withLp = true) {
  const info = getRankedInfo(lp);
  return withLp ? `${info.label}  •  ${info.lp} LP` : info.label;
}

export function cssColor(n) {
  return `#${(n >>> 0).toString(16).padStart(6, '0')}`;
}

/** Metin içinde gösterilecek bayrak etiketi: ülke = iki harfli kod ("TR"), diğerleri / yok = ''. */
export function flagGlyph(flagId) {
  const f = getFlag(flagId);
  if (!f) return '';
  return f.type === 'country' && f.code ? f.code : '';
}
