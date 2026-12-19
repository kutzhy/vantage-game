// =====================================================================
// VANTAGE: World PvP - js/ui/MapPanel.js
// HARİTA PANELİ (Revizyon 76): dünyanın tamamını tek bakışta gösteren, HUD'dan açılan "komuta ekranı".
// Kalıcı ekran öğesi DEĞİL (HUD'u doldurmaz); açıkken: 1 piksel / karo mat harita (su koyu lacivert, sahipsiz kara gri-zeytin,
// sahipli kara sahibin rengi), ince açık kamera çerçevesi, kendi üssüm için mat işaretçi. Dokunulan noktaya kamera kayar, panel kapanır.
// Performans: kapalıyken SIFIR maliyet (doku bile çizilmez). Açıkken harita 1,5 sn'de bir yeniden boyanır (600x240 = 144 bin piksel);
// çerçeve / işaretçi çizimi yalnızca iki küçük şekildir. Animasyon, parlama, neon YOK; "Hareketi azalt" için ayrı bir kol gerekmez.
// Saf işlevler (Phaser yok) testlerde doğrudan çalışır: paintMini, miniLayout, miniTileAt, cameraFrameRect.
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, MAP_SIZE, TERRAIN } from '../systems/Map.js';
import { THEME, THEME_CSS } from './Theme.js';
import { PAL, PAL_CSS } from './Plates.js';
import { SAFE } from './Layout.js';
import { runtime } from './UiRuntime.js';
import { adaptInt } from '../data/colorblind.js';

export const MINI_REPAINT_MS = 1500;   // açıkken harita yeniden boyama aralığı
export const MINI_KEY = 'vt_minimap';
export const MINI_HEAD_H = 44;
export const MINI_PAD = 12;
export const MINI_HINT_H = 22;
export const MINI_MAX_W = 720;

const WATER = [13, 42, 64];       // THEME.mapBg ile uyumlu koyu lacivert
const LAND = [62, 66, 56];        // sahipsiz kara: mat gri-zeytin

const pack = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

/**
 * Haritayı 1 piksel / karo olarak Uint32 (ABGR, küçük-endian) tampona boyar.
 * @param {Uint32Array} out MAP_SIZE uzunluğunda
 */
export function paintMini(out, map, ownerRGB) {
  const water = pack(WATER[0], WATER[1], WATER[2]);
  const land = pack(LAND[0], LAND[1], LAND[2]);
  for (let i = 0; i < MAP_SIZE; i++) {
    if (map.terrain[i] === TERRAIN.WATER) { out[i] = water; continue; }
    const o = map.owner[i];
    if (!o) { out[i] = land; continue; }
    out[i] = pack(ownerRGB[o * 3], ownerRGB[o * 3 + 1], ownerRGB[o * 3 + 2]);
  }
  return out;
}

/** Panel + harita görüntüsü yerleşimi (ekran pikseli). Harita en-boy oranı korunur; ekrana sığmazsa küçülür. */
export function miniLayout(w, h) {
  const availW = Math.max(120, w - SAFE.left - SAFE.right - 16);
  const availH = Math.max(120, h - SAFE.top - SAFE.bottom - 16);
  let iw = Math.min(MINI_MAX_W, availW) - MINI_PAD * 2;
  const maxIh = availH - MINI_HEAD_H - MINI_HINT_H - MINI_PAD;
  let ih = (iw * MAP_HEIGHT) / MAP_WIDTH;
  if (ih > maxIh) { ih = maxIh; iw = (ih * MAP_WIDTH) / MAP_HEIGHT; }
  iw = Math.floor(iw);
  ih = Math.floor(ih);
  const pw = iw + MINI_PAD * 2;
  const ph = MINI_HEAD_H + ih + MINI_HINT_H + MINI_PAD;
  const px = Math.round(SAFE.left + (w - SAFE.left - SAFE.right - pw) / 2);
  const py = Math.round(SAFE.top + Math.max(8, (h - SAFE.top - SAFE.bottom - ph) / 2));
  return { px, py, pw, ph, ix: px + MINI_PAD, iy: py + MINI_HEAD_H, iw, ih };
}

/** Ekran noktası -> karo indeksi (harita görüntüsünün dışındaysa null). */
export function miniTileAt(lay, sx, sy) {
  if (sx < lay.ix || sy < lay.iy || sx >= lay.ix + lay.iw || sy >= lay.iy + lay.ih) return null;
  const tx = Math.min(MAP_WIDTH - 1, Math.floor(((sx - lay.ix) / lay.iw) * MAP_WIDTH));
  const ty = Math.min(MAP_HEIGHT - 1, Math.floor(((sy - lay.iy) / lay.ih) * MAP_HEIGHT));
  return ty * MAP_WIDTH + tx;
}

/** Karo koordinatı (ondalık) -> ekran noktası. */
export function miniPoint(lay, tx, ty) {
  return { x: lay.ix + (tx / MAP_WIDTH) * lay.iw, y: lay.iy + (ty / MAP_HEIGHT) * lay.ih };
}

/** Kamera görüş kutusu (dünya px, kenetli kamera merkezi + zoom) -> panel içi çerçeve; harita dışına taşmaz. */
export function cameraFrameRect(lay, camCx, camCy, viewW, viewH, zoom, tile) {
  const hw = viewW / zoom / 2 / tile;
  const hh = viewH / zoom / 2 / tile;
  const cx = camCx / tile;
  const cy = camCy / tile;
  const x0 = Math.max(0, cx - hw);
  const y0 = Math.max(0, cy - hh);
  const x1 = Math.min(MAP_WIDTH, cx + hw);
  const y1 = Math.min(MAP_HEIGHT, cy + hh);
  const a = miniPoint(lay, x0, y0);
  const b = miniPoint(lay, x1, y1);
  return { x: a.x, y: a.y, w: Math.max(2, b.x - a.x), h: Math.max(2, b.y - a.y) };
}

export class MapPanel {
  /** hud: HUD örneği (_rect / _panel / _title / _text / _button / _reg yardımcıları ve sahne için). */
  constructor(hud) {
    this.hud = hud;
    this.scene = hud.scene;
    this.open = false;
    this.lay = null;
    this._nextPaint = 0;
    this._tex = null;
    this._ctx = null;
    this._data = null;
    this._buf = null;
    this._markTile = null;           // kendi üssüm (karo merkezi); boyama anında bir kez hesaplanır

    const d = 96;
    this.dim = hud._rect(hud.w || 100, hud.h || 100, 0x000000, 0.66, d - 1);
    this.dim.setInteractive();
    this.dim.on('pointerdown', () => this.close());
    this.panel = hud._panel(100, 100, d, PAL.info);
    this.title = hud._title('HARİTA', 18, THEME_CSS.text, d + 1).setOrigin(0, 0.5);
    this.hint = hud._text('Dokun: kamera oraya gider', 11, PAL_CSS.dim, false, d + 1).setOrigin(0, 0.5);
    this.closeBtn = hud._button('KAPAT', 96, 40, () => this.close(), { depth: d + 1, size: 12, name: 'map-close', fill: THEME.redDeep });
    this.image = null;               // doku ilk açılışta kurulur (kapalıyken bellek / işlemci yok)
    this.frame = hud._reg(this.scene.add.graphics(), d + 3);
    this.marker = hud._reg(this.scene.add.graphics(), d + 3);
    this._setVisible(false);
  }

  _ensureTexture() {
    if (this._tex) return;
    const tm = this.scene.textures;
    if (tm.exists(MINI_KEY)) tm.remove(MINI_KEY);
    this._tex = tm.createCanvas(MINI_KEY, MAP_WIDTH, MAP_HEIGHT);
    this._ctx = this._tex.getContext();
    this._data = this._ctx.createImageData(MAP_WIDTH, MAP_HEIGHT);
    this._buf = new Uint32Array(this._data.data.buffer);
    if (this._tex.setFilter) this._tex.setFilter(0); // NEAREST: karo sınırları keskin
    this.image = this.hud._reg(this.scene.add.image(0, 0, MINI_KEY).setOrigin(0, 0), 97);
    this.image.setInteractive();
    this.image.on('pointerdown', (pointer) => this._tap(pointer));
    this._applyLayout();
  }

  _setVisible(v) {
    for (const o of [this.dim, this.panel, this.title, this.hint, this.frame, this.marker]) o.setVisible(v);
    this.closeBtn.setVisible(v);
    if (this.image) this.image.setVisible(v);
    if (!v) { this.frame.clear(); this.marker.clear(); }
  }

  openPanel() {
    if (this.open) return;
    this._ensureTexture();
    this.open = true;
    this._setVisible(true);
    this._applyLayout();
    this._nextPaint = 0;
    this.tick(this.scene.time ? this.scene.time.now : 0);
    this.hud._syncHomeButton();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this._setVisible(false);
    this.hud._syncHomeButton(); // ÜSSÜM / HARİTA düğmeleri geri gelir
  }

  layout() {
    if (this.open) this._applyLayout();
  }

  _applyLayout() {
    const hud = this.hud;
    const w = hud.w;
    const h = hud.h;
    const lay = miniLayout(w, h);
    this.lay = lay;
    hud._resizeRect(this.dim, w, h);
    hud._resizeRect(this.panel, lay.pw, lay.ph);
    this.panel.setPosition(lay.px, lay.py);
    this.title.setPosition(lay.px + MINI_PAD + 4, lay.py + MINI_HEAD_H / 2);
    this.closeBtn.setPos(lay.px + lay.pw - MINI_PAD - 96, lay.py + 2);
    this.hint.setPosition(lay.ix + 2, lay.iy + lay.ih + MINI_HINT_H / 2 + 2);
    if (this.image) {
      this.image.setPosition(lay.ix, lay.iy);
      this.image.setDisplaySize(lay.iw, lay.ih);
      if (this.image.input && this.image.input.hitArea && this.image.input.hitArea.setSize) {
        this.image.input.hitArea.setSize(MAP_WIDTH, MAP_HEIGHT); // yerel (doku) koordinatı
      }
    }
  }

  /** Açıkken her karede: çerçeve + işaretçi (iki küçük şekil); harita 1,5 sn'de bir boyanır. */
  tick(now) {
    if (!this.open || !this.lay) return;
    const sc = this.scene;
    const w = sc.world;
    if (now >= this._nextPaint && w && w.map) {
      this._nextPaint = now + MINI_REPAINT_MS;
      paintMini(this._buf, w.map, w.ownerRGB);
      this._markTile = w.youOwner ? w.ownerFocusTile(w.youOwner) : null;
      this._ctx.putImageData(this._data, 0, 0);
      this._tex.refresh();
    }
    this._drawOverlays();
  }

  _drawOverlays() {
    const sc = this.scene;
    const lay = this.lay;
    const cam = sc.cameras.main;
    const f = cameraFrameRect(lay, sc.camCx, sc.camCy, cam.width, cam.height, sc.zoom, 8);
    const g = this.frame;
    g.clear();
    g.lineStyle(2, 0xd9d3c2, 0.9); // mat kemik beyazı çerçeve (parlama yok)
    g.strokeRect(f.x, f.y, f.w, f.h);

    const m = this.marker;
    m.clear();
    const t = this._markTile;
    if (t) {
      const p = miniPoint(lay, t.x, t.y);
      m.fillStyle(0x15130f, 1);
      m.fillRect(p.x - 5, p.y - 5, 10, 10);
      m.fillStyle(adaptInt(THEME.hotLine, runtime.colorblind), 1);
      m.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
  }

  _tap(pointer) {
    const tile = miniTileAt(this.lay, pointer.x, pointer.y);
    if (tile === null) return;
    this.close();
    if (typeof this.scene.glideToTile === 'function') this.scene.glideToTile(tile);
  }
}
