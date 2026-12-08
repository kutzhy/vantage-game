// =====================================================================
// VANTAGE: World PvP - js/scenes/InventoryScene.js
// ENVANTER: sahip olduğun her şeyi tek yerde gör ve doğrudan KUŞAN.
//
//   KATEGORİLER (iki satır çip): BAYRAK + 12 kozmetik yuvası + İŞARET
//   SÜZGEÇ    : "SADECE SAHİP OLDUKLARIM" (varsayılan AÇIK). Kapalıyken sahip olmadıkların da
//               listelenir; bunlar KİLİTLİ görünür ve nasıl edinileceği yazar (Jeton / kazan / lig).
//   KART      : önizleme + ad + nadirlik + tek düğme
//                 sahipsin, kuşanılı değil  -> KUŞAN
//                 kuşanılı                  -> ÇIKAR  (kartta KUŞANILDI etiketi, yeşil şerit)
//                 sahip değilsin            -> KİLİTLİ (dokununca nasıl edinileceği söylenir)
//                 işaret (emote)            -> HAZIR: maçta İŞARET düğmesinden kullanılır (kuşanılmaz)
//   Kuşanma SUNUCU onaylıdır: world.equipFlag / world.equipCosmetic (reddedilirse eski hâl döner).
//
//   PERFORMANS: 230'dan fazla bayrak olabilir; kartlar sanal kaydırmayla havuzdan yeniden kullanılır.
//   Dokunuş eşleştirmesi elle yapılır (MAĞAZA ile aynı model): kısa dokunuş = eylem, sürükleme = kaydırma.
// =====================================================================
import Phaser from 'phaser';
import { previewTick } from '../ui/UiRuntime.js';
import { TOUCH, applySafeViewport } from '../ui/Layout.js';
import { RANKED } from '../config.js';
import { FLAG_CATALOG, drawFlag, RARITY } from '../data/flags.js';
import {
  COSMETIC_TYPES, COSMETIC_RARITY, SELF_ONLY_SLOTS, getCosmeticsByType, cosmeticLock, earnText, isPrestigeItem,
} from '../data/cosmetics.js';
import { EMOTES, emotePrice } from '../data/emotes.js';
import {
  drawNameFrame, drawEmblemBadge, drawBorderPreview, drawTrailPreview,
  drawPatternPreview, drawCardBackdrop, drawBlastPreview, drawBldgPreview, drawShipPreview,
  drawPaletteChips, drawMapThemePreview,
} from '../ui/CosmeticArt.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { FONT, EMOJI_FONT, RES, COLORS, text, button, fitText, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { fs, THEME, THEME_CSS, onFill, readable } from '../ui/Theme.js';
import { makeIcon, setIcon } from '../ui/Icons.js';
import { cssColor, PAL, plate } from '../ui/Plates.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';

export const INV_HEADER_H = 50;
export const INV_CHIP_H = 30;
export const INV_CHIP_ROWS = 2;
export const INV_CARD_W = 104;
export const INV_CARD_H = 142;
export const INV_GAP = 8;
const BTN_H = 28;
const OK_FILL = 0x1f2410;
const LEAGUE_NAMES = RANKED.leagues.map((l) => l.name);

/** Kategori çipleri: 15 adet (Revizyon 35: GEMİ eklendi), iki satırda 8 + 7. */
export const INV_CATEGORIES = Object.freeze([
  { id: 'flag', label: 'BAYRAK' },
  { id: 'emblem', label: 'AMBLEM' },
  { id: 'frame', label: 'ÇERÇEVE' },
  { id: 'border', label: 'SINIR' },
  { id: 'trail', label: 'İZ' },
  { id: 'pattern', label: 'DESEN' },
  { id: 'title', label: 'UNVAN' },
  { id: 'blast', label: 'BOMBA' },
  { id: 'bldg', label: 'BİNA' },
  { id: 'victory', label: 'ZAFER' },
  { id: 'elim', label: 'ELENME' },
  { id: 'card', label: 'KART' },
  { id: 'ship', label: 'GEMİ' },
  { id: 'maptheme', label: 'HARİTA' },
  { id: 'emote', label: 'TEPKİ' },
]);

const FLAG_ORDER = ['legendary', 'historical', 'country'];
/** GEMİ sekmesinde gösterilen slotlar (sıra: devriye / kargo / çıkarma / genel filo). */
const SHIP_SLOTS = Object.freeze(['wship', 'tship', 'lship', 'ship']);

export class InventoryScene extends Phaser.Scene {
  constructor() {
    super({ key: 'InventoryScene' });
  }

  // -------------------------------------------------------------------
  // OLUŞTURMA
  // -------------------------------------------------------------------
  create() {
    this.world = this.registry.get('world');
    this.audio = this.registry.get('audio');
    this._applySafe();

    this.cat = 'flag';
    this.onlyOwned = true; // "Sadece Sahip Olduklarım"
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._equipping = false;
    this._grid = null;
    this._entries = [];
    this._unsubs = [];

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, this._top()).setDepth(5);
    this.gridView = this.add.container(0, 0);
    this.content.add(this.gridView);

    this._buildHeader();
    this._buildEmpty();
    this._layoutAll();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._unsubs.push(this.world.on('profile', () => this._onProfileChanged()));
    // Yerel profil eski olabilir: sunucu cüzdanını yenile (sahip olunanlar / kuşanılanlar)
    this.world.network.refreshAccount();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    if (this.toasts) this.toasts.destroy();
  }

  // -------------------------------------------------------------------
  // BAŞLIK + ÇİPLER
  // -------------------------------------------------------------------
  _buildHeader() {
    buildHeaderBar(this, { section: 'inventory', title: 'CEPHANELİK', height: this._top() });
    this.sub = text(this, 0, 0, '', 10, THEME_CSS.textDim, false, 22);
    this.filterBtn = button(this, 'SADECE SAHİP OLDUKLARIM', 236, 30, () => this._toggleFilter(), {
      depth: 22, size: 11, audio: this.audio, icon: 'check', iconSize: 14,
    });
    this.chips = INV_CATEGORIES.map((c) =>
      button(this, c.label, 80, INV_CHIP_H - 4, () => this._setCategory(c.id), { depth: 22, size: 11, audio: this.audio })
    );
  }

  /** Boş liste ekranı (süzgeç AÇIK ve kategoride hiç ürün yoksa görünür). */
  _buildEmpty() {
    this.emptyText = text(this, 0, 0, '', 14, THEME_CSS.textSoft, true, 8).setOrigin(0.5);
    this.emptyText.setAlign('center');
    this.emptyBtn = button(this, 'MAĞAZAYA GİT', 190, 36, () => fadeTo(this, 'StoreScene'), {
      depth: 9, size: 13, audio: this.audio, fill: COLORS.btnGood,
    });
    this.emptyText.setVisible(false);
    this.emptyBtn.setVisible(false);
  }

  _top() {
    return INV_HEADER_H + INV_CHIP_H * INV_CHIP_ROWS;
  }

  _layoutHeader() {
    const top = this._top();
    layoutHeaderBar(this, top);
    this.sub.setPosition(104, 32);

    const fw = Math.max(150, Math.min(236, this.w - 220));
    this.filterBtn.resize(fw, 30);
    this.filterBtn.setPos(this.w - 8 - fw, 10);
    this._refreshFilterBtn();

    const perRow = Math.ceil(INV_CATEGORIES.length / INV_CHIP_ROWS);
    const cw = this.w / perRow;
    this.chips.forEach((b, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      b.resize(cw - 4, INV_CHIP_H - 4);
      b.setPos(col * cw + 2, INV_HEADER_H + row * INV_CHIP_H);
      b.setFill(INV_CATEGORIES[i].id === this.cat ? COLORS.btnActive : COLORS.btn);
    });
  }

  _refreshFilterBtn() {
    this.filterBtn.setFill(this.onlyOwned ? COLORS.btnActive : COLORS.btn);
    this.filterBtn.setIcon(this.onlyOwned ? 'check' : null);
  }

  _toggleFilter() {
    this.onlyOwned = !this.onlyOwned;
    this.scroll = 0;
    this.vel = 0;
    this._layoutAll();
  }

  _setCategory(id) {
    if (this.cat === id) return;
    this.cat = id;
    this.scroll = 0;
    this.vel = 0;
    this._layoutAll();
  }

  // -------------------------------------------------------------------
  // VERİ: kategoriye göre kayıtlar
  // -------------------------------------------------------------------
  /** Kategorideki TÜM ürünler (süzgeçsiz), katalog sırasında. */
  _catalog(cat = this.cat) {
    if (cat === 'flag') {
      // Efsanevi / tarihi önce, ülkeler sonda; bilinmeyen bir tür çıkarsa en sona eklenir (hiçbir bayrak düşmez).
      const known = (t) => (FLAG_ORDER.includes(t) ? FLAG_ORDER.indexOf(t) : FLAG_ORDER.length);
      return FLAG_CATALOG.map((f, i) => ({ f, i })).sort((a, b) => known(a.f.type) - known(b.f.type) || a.i - b.i).map((x) => x.f);
    }
    if (cat === 'emote') return EMOTES.slice();
    if (cat === 'ship') return SHIP_SLOTS.flatMap((t) => getCosmeticsByType(t)); // Revizyon 45: devriye + kargo + çıkarma + filo tek GEMİ sekmesinde
    return getCosmeticsByType(cat);
  }

  _isOwned(cat, item) {
    const w = this.world;
    if (cat === 'flag') return w.ownsFlag(item.id);
    if (cat === 'emote') return w.ownsEmote(item.id);
    return w.ownsCosmetic(item.id);
  }

  _isEquipped(cat, item) {
    const w = this.world;
    if (cat === 'flag') return w.profile.equippedFlag === item.id;
    if (cat === 'emote') return false;
    return w.equippedCosmetic(cat) === item.id;
  }

  /** Görünür kayıtlar: kuşanılı önce, sonra sahip olunanlar, sonra (süzgeç kapalıysa) kilitliler. */
  _buildEntries() {
    const cat = this.cat;
    const all = this._catalog(cat).map((item, i) => {
      const ec = cat === 'ship' ? item.type : cat; // gemi sekmesinde her ürün kendi slotuyla kuşanılır
      return { cat: ec, item, i, owned: this._isOwned(ec, item), equipped: this._isEquipped(ec, item) };
    });
    this._counts = { owned: all.filter((e) => e.owned).length, total: all.length };
    const rank = (e) => (e.equipped ? 0 : e.owned ? 1 : 2);
    const list = this.onlyOwned ? all.filter((e) => e.owned) : all;
    return list.sort((a, b) => rank(a) - rank(b) || a.i - b.i);
  }

  _catLabel() {
    const c = INV_CATEGORIES.find((x) => x.id === this.cat);
    return c ? c.label : '';
  }

  _refreshSub() {
    const { owned, total } = this._counts || { owned: 0, total: 0 };
    const name = this._catLabel();
    this.sub.setText(`${name}: ${formatNumber(owned)} / ${formatNumber(total)} sahipsin`);
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  _layoutAll() {
    this._layoutHeader();
    this.content.setY(this._top() - this.scroll);
    this._buildGrid();
    this._refreshSub();
    this._layoutEmpty();
    this._applyScroll();
  }

  _viewH() { return Math.max(60, this.h - this._top()); }

  _contentH() { return this._grid ? this._grid.contentH : 0; }

  _maxScroll() { return Math.max(0, this._contentH() - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
    if (this._grid) this._updateGrid(false);
  }

  _layoutEmpty() {
    const empty = this._entries.length === 0;
    this.emptyText.setVisible(empty);
    this.emptyBtn.setVisible(empty);
    if (!empty) return;
    const cx = this.w / 2;
    const cy = this._top() + this._viewH() / 2;
    this.emptyText.setText(`${this._catLabel()} kategorisinde henüz ürünün yok.\nMağazadan edinebilir veya oynayarak kazanabilirsin.`);
    this.emptyText.setWordWrapWidth(Math.max(220, this.w - 40));
    this.emptyText.setPosition(cx, cy - 22);
    this.emptyBtn.setPos(cx - this.emptyBtn.w / 2, cy + 26);
  }

  // -------------------------------------------------------------------
  // SANAL IZGARA
  // -------------------------------------------------------------------
  _buildGrid() {
    this.gridView.removeAll(true);
    this._entries = this._buildEntries();
    const items = this._entries;
    const cw = INV_CARD_W;
    const ch = INV_CARD_H;
    const cols = Math.max(2, Math.floor((this.w - INV_GAP) / (cw + INV_GAP)));
    const left = Math.floor((this.w - (cols * cw + (cols - 1) * INV_GAP)) / 2);
    const rowH = ch + INV_GAP;
    const rows = Math.ceil(items.length / cols);
    const poolRows = Math.min(rows, Math.ceil(this._viewH() / rowH) + 2);

    const pool = [];
    for (let i = 0; i < poolRows * cols; i++) pool.push(this._makeCard(cw, ch));

    this._grid = {
      items, cols, left, rowH, rows, poolRows, pool, cw, ch,
      contentH: rows > 0 ? rows * rowH + INV_GAP + 16 : 0,
    };
    this._updateGrid(true);
  }

  _makeCard(cw, ch) {
    const bg = this.add.rectangle(0, 0, cw, ch, THEME.card, 1).setOrigin(0, 0);
    let plateG = null;
    const plateH = plate(this, bg, { style: 'panel', accent: PAL.steel, register: (g) => { plateG = g; } });
    const gfx = this.add.graphics();
    const emoji = this.add
      .text(cw / 2, 8, '', { fontFamily: EMOJI_FONT, fontSize: '36px', resolution: RES })
      .setOrigin(0.5, 0);
    const icon = makeIcon(this, 'star', cw / 2, 30, 34, 0xffffff).setVisible(false);
    const name = this.add
      .text(cw / 2, 58, '', {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: '500', color: THEME_CSS.text, align: 'center',
        wordWrap: { width: cw - 10 }, maxLines: 2, resolution: RES,
      })
      .setOrigin(0.5, 0);
    // Unvan önizlemesi için ek metin (unvan kartında ad bu satırda renkli görünür)
    const sub = this.add
      .text(cw / 2, 36, '', {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: '600', color: THEME_CSS.textSoft, align: 'center',
        resolution: RES,
      })
      .setOrigin(0.5, 0);
    const rar = this.add
      .text(cw / 2, 90, '', {
        fontFamily: FONT, fontSize: `${fs(10)}px`, fontStyle: '600', color: THEME_CSS.textDim, align: 'center',
        resolution: RES,
      })
      .setOrigin(0.5, 0);
    // KUŞANILDI etiketi (sol üst köşe)
    const tagG = this.add.graphics();
    const tag = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: `${fs(9)}px`, fontStyle: '700', color: THEME_CSS.text, resolution: RES })
      .setOrigin(0.5)
      .setVisible(false);
    // Düğme (görünüm; dokunma elle eşleştirilir)
    const btnG = this.add.graphics();
    const btnTxt = this.add
      .text(cw / 2, ch - 8 - BTN_H / 2, '', { fontFamily: FONT, fontSize: `${fs(13)}px`, fontStyle: '700', color: THEME_CSS.text, resolution: RES })
      .setOrigin(0.5);
    const container = this.add.container(0, 0, [bg, plateG, gfx, emoji, icon, name, sub, rar, tagG, tag, btnG, btnTxt]);
    this.gridView.add(container);
    return {
      container, bg, plate: plateH, gfx, emoji, icon, name, sub, rar, tagG, tag, btnG, btnTxt, cw, ch,
      index: -1, stamp: '', frameItem: null, state: '',
    };
  }

  /** Karta çizilen düğme: 'equip' | 'unequip' | 'locked' | 'info' */
  _drawButton(card, state, label) {
    const fill = state === 'equip' ? COLORS.btnActive : COLORS.btn;
    const enabled = state === 'equip' || state === 'unequip';
    const x = 8;
    const y = card.ch - 8 - BTN_H;
    const w = card.cw - 16;
    card.btnG.clear();
    card.btnG.fillStyle(fill, enabled ? 1 : 0.55);
    card.btnG.fillRect(x, y, w, BTN_H);
    card.btnG.lineStyle(1, THEME.line, 0.9);
    card.btnG.strokeRect(x + 0.5, y + 0.5, w - 1, BTN_H - 1);
    card.btnTxt.setText(label).setColor(onFill(fill)).setAlpha(enabled ? 1 : 0.7);
    card.btnTxt.setPosition(card.cw / 2, y + BTN_H / 2);
    card.state = state;
  }

  _decorateTag(card, show) {
    card.tagG.clear();
    if (!show) { card.tag.setText('').setVisible(false); return; }
    const label = 'KUŞANILDI';
    const tw = Math.round(label.length * fs(9) * 0.6) + 12;
    const th = 14;
    card.tagG.fillStyle(THEME.greenDeep, 1);
    card.tagG.fillRect(0, 0, tw, th);
    card.tagG.lineStyle(1, THEME.green, 0.9);
    card.tagG.strokeRect(0.5, 0.5, tw - 1, th - 1);
    card.tag.setText(label).setColor(THEME_CSS.greenSoft).setPosition(tw / 2, th / 2 + 0.5).setVisible(true);
  }

  _rarityOf(e) {
    if (e.cat === 'flag') return RARITY[e.item.type];
    if (e.cat === 'emote') return e.item.free ? null : COSMETIC_RARITY[e.item.rarity];
    return COSMETIC_RARITY[e.item.rarity];
  }

  /** Sahip olunmayan ürün için "nasıl edinilir" satırı. */
  _acquireText(e) {
    const item = e.item;
    if (item.earn) return earnText(item, true);
    if (e.cat !== 'flag') {
      const lock = cosmeticLock(item, this.world.peakLeagueIndex(), LEAGUE_NAMES);
      if (lock) return lock;
    }
    return `${formatNumber(item.price)} JETON`;
  }

  _assignCard(card, e, index, x, y) {
    card.container.setPosition(x, y);
    card.container.setVisible(true);
    const item = e.item;
    const stamp = `${e.cat}|${item.id}|${e.owned ? 1 : 0}|${e.equipped ? 1 : 0}`;
    card.frameItem = e.cat === 'frame' ? item : null; // animasyon için
    if (card.index === index && card.stamp === stamp) return;
    card.index = index;
    card.stamp = stamp;

    const rar = this._rarityOf(e);
    const rarColor = rar ? rar.color : THEME.line;
    card.plate.setAccent(e.equipped ? THEME.green : rarColor);
    card.bg.setFillStyle(e.equipped ? OK_FILL : THEME.card, e.owned ? 1 : 0.8);
    card.name.setText(item.name).setPosition(card.cw / 2, 56).setVisible(true);
    card.sub.setText('');
    card.gfx.clear();
    card.emoji.setVisible(false);
    card.icon.setVisible(false);
    this._decorateTag(card, e.equipped);

    // ---- Alt satır + düğme ----
    if (e.cat === 'emote') {
      card.rar.setText(item.meaning) // nadirlik rengi yazı renginde; etiket dar karta sığmaz
        .setColor(rar ? cssColor(readable(rar.color)) : THEME_CSS.textDim);
      if (e.owned) this._drawButton(card, 'info', 'HAZIR');
      else this._drawButton(card, 'locked', 'KİLİTLİ');
    } else if (e.owned) {
      card.rar.setText(rar ? rar.label : '').setColor(rar ? cssColor(readable(rar.color)) : THEME_CSS.textDim);
      if (e.equipped) this._drawButton(card, 'unequip', 'ÇIKAR');
      else this._drawButton(card, 'equip', 'KUŞAN');
    } else {
      card.rar.setText(this._acquireText(e)).setColor(THEME_CSS.iceSoft);
      this._drawButton(card, 'locked', 'KİLİTLİ');
    }
    fitText(card.rar, card.cw - 8); // tek satır: sığmazsa küçülür (en çok %70)

    // ---- Önizleme ----
    this._drawArt(card, e);
  }

  _drawArt(card, e) {
    const item = e.item;
    const cw = card.cw;
    const g = card.gfx;
    if (e.cat === 'flag') {
      const fx = cw / 2 - 30;
      drawFlag(g, fx, 10, 60, 40, item.spec); // ülke dahil tüm bayraklar kodla çizilir
      g.lineStyle(1, THEME.textSoft, 0.35);
      g.strokeRect(fx, 10, 60, 40);
      return;
    }
    if (e.cat === 'emote') {
      const plateW = 44;
      const px = cw / 2 - plateW / 2;
      g.fillStyle(THEME.panel, 1);
      g.fillRect(px, 8, plateW, plateW);
      g.lineStyle(2, item.color, 1);
      g.strokeRect(px + 1, 9, plateW - 2, plateW - 2);
      setIcon(card.icon, item.icon, item.color);
      card.icon.setDisplaySize(32, 32);
      card.icon.setPosition(cw / 2, 8 + plateW / 2).setVisible(true);
      return;
    }
    if (e.cat === 'emblem') {
      drawEmblemBadge(g, cw / 2, 30, 22, item.color, isPrestigeItem(item));
      card.emoji.setFontSize(26).setPosition(cw / 2, 15).setText(item.icon).setVisible(true);
    } else if (e.cat === 'border') {
      drawBorderPreview(g, 14, 10, cw - 28, 40, item.color);
    } else if (e.cat === 'trail') {
      drawTrailPreview(g, 8, 10, cw - 16, 40, item.color, item.color2);
    } else if (e.cat === 'frame') {
      this._drawFramePreview(card, item, 0);
    } else if (e.cat === 'title') {
      g.fillStyle(THEME.shadow, 0.9);
      g.fillRect(14, 10, cw - 28, 20);
      g.fillStyle(THEME.text, 0.85);
      g.fillRect(22, 16, cw - 44, 4);
      const rar = COSMETIC_RARITY[item.rarity];
      card.sub.setText(item.name).setColor(cssColor(readable(rar.color))).setPosition(cw / 2, 34);
      fitText(card.sub, cw - 8);
      card.name.setVisible(false);
    } else if (e.cat === 'pattern') {
      drawPatternPreview(g, 10, 8, cw - 20, 42, item.kind);
    } else if (e.cat === 'blast') {
      drawBlastPreview(g, 8, 6, cw - 16, 46, item.c1, item.c2, item.shape);
    } else if (e.cat === 'bldg') {
      drawBldgPreview(g, 8, 6, cw - 16, 46, item.plate, item.glow);
    } else if (e.cat === 'victory' || e.cat === 'elim') {
      drawPaletteChips(g, 8, 6, cw - 16, 46, item.palette);
    } else if (e.cat === 'card') {
      drawCardBackdrop(g, 8, 10, cw - 16, 38, item.kind, item.c1, item.c2);
      g.fillStyle(THEME.text, 0.8);
      g.fillRect(16, 24, cw - 40, 4);
    } else if (e.cat === 'maptheme') {
      drawMapThemePreview(g, 8, 6, cw - 16, 46, item.colors);
    } else if (e.cat === 'ship' || e.cat === 'wship' || e.cat === 'tship' || e.cat === 'lship') {
      drawShipPreview(g, 8, 6, cw - 16, 46, item.kind, item.c1, item.c2);
    }
  }

  _drawFramePreview(card, item, time) {
    const g = card.gfx;
    g.clear();
    const bx = 16;
    const by = 14;
    const bw = card.cw - 32;
    const bh = 26;
    g.fillStyle(THEME.shadow, 0.9);
    g.fillRect(bx, by, bw, bh);
    g.fillStyle(THEME.text, 0.85);
    g.fillRect(bx + 8, by + 6, bw - 16, 4);
    g.fillStyle(THEME.textDim, 0.8);
    g.fillRect(bx + 14, by + 15, bw - 28, 3);
    drawNameFrame(g, bx, by, bw, bh, item.kind, item.c1, item.c2, time);
  }

  _updateGrid(force) {
    const g = this._grid;
    if (!g) return;
    const firstRow = Math.max(0, Math.floor((this.scroll - INV_GAP) / g.rowH));
    const lastRow = Math.min(g.rows - 1, firstRow + g.poolRows - 1);

    if (force) g.pool.forEach((c) => { c.stamp = ''; });
    g.pool.forEach((c) => c.container.setVisible(false));

    for (let R = firstRow; R <= lastRow; R++) {
      for (let c = 0; c < g.cols; c++) {
        const idx = R * g.cols + c;
        if (idx >= g.items.length) break;
        const card = g.pool[(R % g.poolRows) * g.cols + c];
        this._assignCard(card, g.items[idx], idx, g.left + c * (g.cw + INV_GAP), INV_GAP + R * g.rowH);
      }
    }
  }

  // -------------------------------------------------------------------
  // GİRDİ: sürükle-kaydır + dokunuş
  // -------------------------------------------------------------------
  _onDown(pointer, over) {
    if (over && over.length > 0) return; // başlık / çip / süzgeç / boş ekran düğmesi
    if (pointer.y < this._top()) return;
    this._drag = { id: pointer.id, startY: pointer.y, lastY: pointer.y, t: this.time.now, moved: false };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    const dy = pointer.y - d.lastY;
    d.lastY = pointer.y;
    if (!d.moved && Math.abs(pointer.y - d.startY) > TOUCH.tapSlop) d.moved = true;
    if (d.moved) {
      this.scroll -= dy;
      this.vel = -dy;
      this._applyScroll();
    }
  }

  _onUp(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    this._drag = null;
    if (!d.moved && this.time.now - d.t < 500) this._tap(pointer.x, pointer.y);
  }

  /** Ekran koordinatındaki dokunuş -> { entry, onButton } veya null. */
  _hitTest(px, py) {
    const g = this._grid;
    if (!g || py < this._top()) return null;
    const ly = py - this._top() + this.scroll;
    const rx = px - g.left;
    const col = Math.floor(rx / (g.cw + INV_GAP));
    const inX = rx - col * (g.cw + INV_GAP);
    const row = Math.floor((ly - INV_GAP) / g.rowH);
    const inY = ly - INV_GAP - row * g.rowH;
    if (col < 0 || col >= g.cols || row < 0 || inX < 0 || inX > g.cw || inY < 0 || inY > g.ch) return null;
    const entry = g.items[row * g.cols + col];
    if (!entry) return null;
    const onButton = inY >= g.ch - 8 - BTN_H - 4 && inX >= 4 && inX <= g.cw - 4;
    return { entry, onButton };
  }

  _tap(px, py) {
    const hit = this._hitTest(px, py);
    if (!hit) return;
    if (this.audio) this.audio.play('click');
    this._onEntryTap(hit.entry, hit.onButton);
  }

  // -------------------------------------------------------------------
  // EYLEMLER
  // -------------------------------------------------------------------
  _onEntryTap(e, onButton) {
    const item = e.item;
    if (e.cat === 'emote') {
      if (e.owned) this.toasts.show(`${item.name} (${item.meaning}): maçta TEPKİ düğmesinden gönderirsin.`, 'info');
      else this.toasts.show(`${item.name}: Mağaza > TEPKİ sekmesinden ${formatNumber(emotePrice(item.id))} Jeton ile alınır.`, 'warn');
      return;
    }
    if (!e.owned) {
      this.toasts.show(this._lockedText(e), 'warn');
      return;
    }
    if (onButton) {
      this.equip(e);
      return;
    }
    // Kartın gövdesine dokunma: bilgi göster (yanlışlıkla kuşanmayı önler)
    const info = e.cat === 'flag' ? 'Bayrak haritada isminin üstünde görünür.' : COSMETIC_TYPES[e.cat].help;
    this.toasts.show(`${item.name}: ${info}`, 'info');
  }

  _lockedText(e) {
    const item = e.item;
    if (item.earn) return `${item.name}: ${earnText(item)} ile kazanılır.`;
    if (e.cat !== 'flag') {
      const lock = cosmeticLock(item, this.world.peakLeagueIndex(), LEAGUE_NAMES);
      if (lock) return `${item.name}: ${lock.replace('Dereceli: ', '')} ligine ulaşınca açılır.`;
    }
    return `${item.name}: Mağazadan ${formatNumber(item.price)} Jeton ile alınır.`;
  }

  _failText(res, fallback) {
    switch (res && res.reason) {
      case 'offline': return 'Sunucuya bağlı değilsiniz.';
      case 'timeout': return 'Sunucu yanıt vermedi, tekrar deneyin.';
      case 'not_owned': return 'Bu ürün hesabınızda yok (liste yenileniyor).';
      case 'unknown_flag': return 'Bilinmeyen bayrak.';
      case 'unknown_cosmetic': return 'Bilinmeyen ürün.';
      case 'no_account': return 'Hesap doğrulanıyor, birkaç saniye sonra tekrar deneyin.';
      case 'busy': return 'Önceki işlem sürüyor…';
      default: return fallback;
    }
  }

  /**
   * KUŞAN / ÇIKAR. Sonuç SUNUCU onayına göre bildirilir. Dönen değer test içindir.
   * @returns {Promise<{ok:boolean, reason?:string}|null>}
   */
  async equip(e) {
    const w = this.world;
    if (this._equipping) return null;
    this._equipping = true;
    const item = e.item;
    try {
      const wasEquipped = this._isEquipped(e.cat, item);
      const res = e.cat === 'flag'
        ? await w.equipFlag(wasEquipped ? null : item.id)
        : await w.equipCosmetic(e.cat, wasEquipped ? null : item.id);
      if (res && res.ok) {
        if (e.cat === 'flag') {
          this.toasts.show(wasEquipped ? 'Bayrak çıkarıldı.' : `${item.name} bayrağı kuşanıldı.`, 'good');
        } else {
          const selfOnly = SELF_ONLY_SLOTS.includes(e.cat);
          this.toasts.show(
            wasEquipped ? `${item.name} çıkarıldı.` : `${item.name} kuşanıldı. ${selfOnly ? 'Yalnızca sen görürsün.' : 'Herkes görecek.'}`,
            'good'
          );
        }
        return res;
      }
      this.toasts.show(this._failText(res, 'Kuşanılamadı.'), 'warn');
      if (res && (res.reason === 'not_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return res;
    } finally {
      this._equipping = false;
    }
  }

  _onProfileChanged() {
    // Sahip olunanlar / kuşanılanlar değişti: kartları ve sayaçları yenile (kaydırma konumu korunur)
    this._layoutAll();
  }

  // -------------------------------------------------------------------
  // YENİDEN BOYUTLANDIRMA / KARE GÜNCELLEMESİ
  // -------------------------------------------------------------------
  /** Çentik / yuvarlak köşe / gezinme çubuğunun içinde kalan güvenli alanı kullan (Revizyon 39). */
  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._layoutAll();
  }

  update(time, delta) {
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    // Çerçeve kartları canlı önizleme
    if (this.cat === 'frame' && this._grid && previewTick(this, time)) {
      for (const c of this._grid.pool) {
        if (c.frameItem && c.container.visible) this._drawFramePreview(c, c.frameItem, time);
      }
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
