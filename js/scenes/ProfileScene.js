// =====================================================================
// VANTAGE: World PvP - js/scenes/ProfileScene.js
// OYUNCU PROFİLİ (Revizyon 26). Ana menüdeki profil kartına dokununca açılır.
//
//   KİMLİK     : bayrak, komutan adı, rütbe / seviye, XP çubuğu, lig + LP, toplam Jeton
//   KARİYER    : toplam maç, galibiyet oranı, fethedilen karo, atılan bomba, en çok kullanılan bomba türü,
//                eleme, MVP sayısı, Ranked zaferleri
//   KOZMETİK   : türe göre sahip olunan / toplam sayılar + şu an kuşanılanlar
//
// Tüm değerler SUNUCU hesabından gelir (server/database.js -> wallet: matches, wins, career ...);
// bu sahne yalnızca gösterir. Menüye dönünce / açılırken hesap yenilenir.
// Kaydırma: parmakla sürükle (atalet var). Görünüm: "Savaş Odası" (mat plaka, kehribar vurgu).
// =====================================================================
import Phaser from 'phaser';
import { BOMBS, RANKED } from '../config.js';
import { COSMETIC_TYPES, COSMETIC_SLOTS, getCosmetic, getCosmeticsByType } from '../data/cosmetics.js';
import { FLAG_CATALOG, getFlag, drawFlag } from '../data/flags.js';
import { fmtInt, fmtWinRate, winRatePercent } from '../data/social.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { COLORS, text, rect, bar, fitText, ToastManager } from '../ui/Widgets.js';
import { ModalHost } from '../ui/Modal.js';
import { NameEditor } from '../ui/NameEditor.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { makeIcon, rankIconId, medalIconId, medalMetal, medalMetalCss } from '../ui/Icons.js';
import { PAL, PAL_CSS } from '../ui/Plates.js';
import { fadeIn } from '../utils/Transitions.js';
import { applySafeViewport, hitPadFor } from '../ui/Layout.js';

const HEADER_H = 50;
const PAD = 12;
const GAP = 8;
const MAX_W = 920;
const ID_H_WIDE = 158;   // Revizyon 53: altta İSİM DEĞİŞTİR satırı için +36
const ID_H_NARROW = 250;
const TILE_H = 66;
const COS_TILE_H = 44;

export class ProfileScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ProfileScene' });
  }

  create() {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._unsubs = [];
    this._contentH = 0;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this._leaving = false;
    // Revizyon 53: Profilde de isim değiştirme (Ana Menü ile aynı akış)
    this.nameEditor = new NameEditor({
      scene: this, world: this.world, modal: this.modal, toasts: this.toasts, audio: this.audio,
      canStart: () => !this._leaving,
      onDone: () => this._rebuild(),
    });

    this.content = this.add.container(0, HEADER_H).setDepth(5);

    this._buildHeader();
    this._rebuild();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this.network.refreshAccount(); // güncel kariyer / Jeton (sunucu cüzdanı)
    this._unsubs.push(this.world.on('profile', () => this._rebuild()));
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
  // BAŞLIK
  // -------------------------------------------------------------------
  _buildHeader() {
    buildHeaderBar(this, { section: 'profile', title: 'PROFİL', height: HEADER_H });
    this.sub = text(this, 0, 0, 'Kariyer istatistikleri sunucu hesabından gelir', 11, THEME_CSS.textDim, false, 22);
    this.balance = text(this, 0, 0, '', 18, THEME_CSS.iceSoft, true, 22).setOrigin(1, 0);
    this.balanceIc = makeIcon(this, 'token', 0, 0, 20, THEME.ice).setDepth(22);
    this._layoutHeader();
  }

  _layoutHeader() {
    layoutHeaderBar(this, HEADER_H);
    this.sub.setPosition(104, 32);
    this.balance.setText(`JETON  ${formatNumber(this.world.profile.tokens)}`);
    this.balance.setPosition(this.w - 12, 12);
    const bw = this.balance.width || 80;
    this.balanceIc.setPosition(this.balance.x - bw - 16, this.balance.y + (this.balance.height || 22) / 2);
  }

  // -------------------------------------------------------------------
  // İÇERİK
  // -------------------------------------------------------------------
  _add(obj) {
    this.content.add(obj);
    return obj;
  }

  _layoutInfo() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    const left = Math.round((this.w - total) / 2);
    const tileCols = total >= 720 ? 4 : total >= 480 ? 3 : 2;
    return { total, left, tileCols, wide: total >= 560 };
  }

  _rebuild() {
    this.content.removeAll(true);
    this._layoutHeader();
    const lay = this._layoutInfo();
    let y = GAP;
    y = this._buildIdentity(lay, y);
    y = this._section('KARİYER', lay, y);
    y = this._buildCareer(lay, y);
    y = this._section('KOZMETİKLER', lay, y);
    y = this._buildCosmetics(lay, y);
    y = this._buildEquipped(lay, y);
    this._contentH = y + 16;
    this._applyScroll();
  }

  _section(label, lay, y) {
    this._add(text(this, lay.left, y + 4, label, 13, THEME_CSS.goldSoft, true, 6));
    this._add(rect(this, lay.left + 4, y + 22, lay.total - 4, 2, THEME.line, 1, 5));
    this._add(rect(this, lay.left + 4, y + 22, 40, 2, THEME.gold, 1, 6));
    return y + 32;
  }

  // ---- Kimlik kartı
  _buildIdentity(lay, y) {
    const w = this.world;
    const p = w.profile;
    const rank = w.getRank();
    const lg = w.getRankedInfo();
    const unlocked = w.isRankedUnlocked();
    const { left, total, wide } = lay;
    const H = wide ? ID_H_WIDE : ID_H_NARROW;
    this._add(rect(this, left, y, total, H, THEME.panel, 1, 5, THEME.line));

    // Bayrak
    const fx = left + 14;
    const fy = y + 14;
    this._add(rect(this, fx, fy, 68, 48, THEME.panel, 1, 6, PAL.info));
    const flag = getFlag(p.equippedFlag);
    if (!flag || !flag.spec) {
      const g = this._add(this.add.graphics().setDepth(7));
      g.fillStyle(THEME.cardHi, 1);
      g.fillRect(fx + 4, fy + 4, 60, 40);
    } else {
      const g = this._add(this.add.graphics().setDepth(7));
      drawFlag(g, fx + 4, fy + 4, 60, 40, flag.spec); // ülke dahil tüm bayraklar kodla çizilir
    }

    // Ad, rütbe, XP
    const nx = left + 96;
    this._add(text(this, nx, y + 12, p.name || 'Komutan', 20, THEME_CSS.text, true, 7));
    const ic = makeIcon(this, rankIconId(rank.rankIndex), nx + 10, y + 52, 20, THEME.goldSoft).setDepth(7);
    this._add(ic);
    this._add(text(this, nx + 26, y + 42, `${rank.rankName}  •  Seviye ${rank.rankIndex + 1}`, 14, THEME_CSS.goldSoft, true, 7));
    const barW = Math.max(100, (wide ? Math.round(total * 0.5) : total - 28) - (wide ? 110 : 0));
    const xb = bar(this, barW, 8, THEME.gold, 7);
    xb.setPos(left + 14, y + 74 + 2);
    xb.setRatio(rank.progress);
    this._add(xb.bg);
    this._add(xb.fg);
    this._add(text(this, left + 14, y + 88, rank.isMax ? 'MAKS RÜTBE' : `${fmtInt(rank.xpIntoRank)} / ${fmtInt(rank.xpForNext)} XP   •   toplam ${fmtInt(p.xp)} XP`, 11, THEME_CSS.textDim, false, 7));

    // Sağ blok: Jeton + lig
    const bx = wide ? left + Math.round(total * 0.58) : left + 14;
    const by = wide ? y + 12 : y + 116;
    this._add(makeIcon(this, 'token', bx + 8, by + 10, 15, THEME.ice).setDepth(7));
    this._add(text(this, bx + 22, by + 2, 'JETON', 11, THEME_CSS.textDim, true, 7));
    this._add(text(this, bx + 80, by - 4, fmtInt(p.tokens), 22, THEME_CSS.iceSoft, true, 7));

    const ly = by + 38;
    this._add(makeIcon(this, unlocked ? medalIconId(lg.icon) : 'lock', bx + 12, ly + 12, 24, unlocked ? medalMetal(lg.leagueIndex) : THEME.textDim).setDepth(7));
    this._add(text(this, bx + 30, ly, unlocked ? lg.label : 'DERECELİ KİLİTLİ', 16, unlocked ? medalMetalCss(lg.leagueIndex) : THEME_CSS.textDim, true, 7));
    const lpW = Math.max(100, (wide ? left + total - 14 - bx : total - 28));
    const lb = bar(this, lpW, 6, unlocked ? medalMetal(lg.leagueIndex) : THEME.steel, 7);
    lb.setPos(bx, ly + 28);
    lb.setRatio(unlocked ? lg.progress : 0);
    this._add(lb.bg);
    this._add(lb.fg);
    const peak = fmtInt(p.peakLp || 0);
    this._add(text(
      this, bx, ly + 38,
      unlocked
        ? `${lg.isTop ? `${lg.lp} LP` : `${lg.lpIntoTier} / ${lg.lpForTier} LP`}   •   en yüksek ${peak} LP`
        : `Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${w.getLevel()})`,
      11, THEME_CSS.textDim, false, 7
    ));
    // İSİM DEĞİŞTİR satırı (Revizyon 53): kartın altında, büyük dokunma alanı + bedelin açık yazısı
    const rowY = y + H - 40;
    this._add(rect(this, left + 8, rowY - 6, total - 16, 1, THEME.line, 1, 6));
    const btnW = 148;
    const btnH = 32;
    this._add(rect(this, left + 14, rowY, btnW, btnH, THEME.btn, 1, 6, PAL.info));
    // Revizyon B1: görsel 148x32 kalır, dokunma alanı hitPadFor ile en az 48 px'e tamamlanır (kartın dışına taşmaz: rowY - 8 .. rowY + 40)
    const pad = hitPadFor(btnW, btnH);
    const nb = this._add(rect(this, left + 14 - pad.x, rowY - pad.y, btnW + 2 * pad.x, btnH + 2 * pad.y, 0xffffff, 0.001, 8));
    nb.setInteractive({ useHandCursor: true });
    nb.on('pointerdown', () => { if (this.audio) this.audio.play('click'); this.nameEditor.start(); });
    this._nameBtn = nb;
    const nl = this._add(text(this, left + 14 + btnW / 2, rowY + 16, 'İSİM DEĞİŞTİR', 13, THEME_CSS.text, true, 7).setOrigin(0.5));
    fitText(nl, btnW - 10, 0.6);
    const cost = Number.isInteger(p.nameChangeCost) ? p.nameChangeCost : 0;
    const hint = this._add(text(this, left + 14 + btnW + 12, rowY + 16, cost === 0 ? 'İlk değişiklik ÜCRETSİZ' : `Değişiklik: ${cost} Jeton`, 12, cost === 0 ? PAL_CSS.ok : THEME_CSS.iceSoft, true, 7).setOrigin(0, 0.5));
    fitText(hint, Math.max(60, total - btnW - 14 - 12 - 14), 0.6);
    return y + H + GAP;
  }

  // ---- Kariyer kutuları
  _tile(x, y, w, h, label, value, sub = '', accent = false) {
    this._add(rect(this, x, y, w, h, accent ? THEME.goldDeep : THEME.card, 1, 5, accent ? THEME.gold : THEME.line));
    this._add(text(this, x + 10, y + 7, label, 10, THEME_CSS.textDim, true, 6));
    const v = this._add(text(this, x + 10, y + 21, value, h >= 60 ? 22 : 16, accent ? PAL_CSS.gold : THEME_CSS.text, true, 6));
    v.setWordWrapWidth(w - 16);
    if (sub) this._add(text(this, x + 10, y + h - 18, sub, 10, THEME_CSS.textSoft, false, 6));
  }

  _grid(lay, y, items, h) {
    const cols = lay.tileCols;
    const cw = Math.floor((lay.total - GAP * (cols - 1)) / cols);
    items.forEach((it, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      this._tile(lay.left + col * (cw + GAP), y + row * (h + GAP), cw, h, it.label, it.value, it.sub || '', !!it.accent);
    });
    return y + Math.ceil(items.length / cols) * (h + GAP);
  }

  _buildCareer(lay, y) {
    const p = this.world.profile;
    const c = this.world.getCareer();
    const matches = p.matches || 0;
    const wins = p.wins || 0;
    const fav = c.favoriteBomb && BOMBS[c.favoriteBomb] ? c.favoriteBomb : null;
    const items = [
      { label: 'TOPLAM MAÇ', value: fmtInt(matches), sub: `${fmtInt(wins)} zafer` },
      { label: 'GALİBİYET ORANI', value: fmtWinRate(winRatePercent(matches, wins)), sub: matches > 0 ? `${fmtInt(wins)} / ${fmtInt(matches)}` : 'Maç kaydı yok', accent: true },
      { label: 'FETHEDİLEN KARO', value: fmtInt(c.tiles), sub: `En iyi maç: ${fmtInt(c.bestTiles)}` },
      { label: 'ATILAN BOMBA', value: fmtInt(c.bombs) },
      { label: 'EN ÇOK KULLANILAN BOMBA', value: fav ? BOMBS[fav].name : '-', sub: fav ? `${fmtInt(c.bombTypes[fav])} kez` : 'Tür kaydı yok' },
      { label: 'ELENEN RAKİP', value: fmtInt(c.kills), sub: `En iyi maç: ${fmtInt(c.bestKills)}` },
      { label: "MAÇIN MVP'Sİ", value: fmtInt(c.mvps), sub: 'kategori birinciliği' },
      { label: 'DERECELİ', value: `${fmtInt(p.rankedWins || 0)} / ${fmtInt(p.rankedMatches || 0)}`, sub: 'zafer / maç' },
    ];
    return this._grid(lay, y, items, TILE_H);
  }

  // ---- Kozmetik sayıları + kuşanılanlar
  _buildCosmetics(lay, y) {
    const w = this.world;
    const owned = w.ownedCosmeticSet();
    const items = [{
      label: 'BAYRAK',
      value: `${fmtInt(w.profile.ownedFlags.length)} / ${fmtInt(FLAG_CATALOG.length)}`,
    }];
    let totalOwned = w.profile.ownedFlags.length;
    for (const [type, info] of Object.entries(COSMETIC_TYPES)) {
      const all = getCosmeticsByType(type);
      if (all.length === 0) continue;
      const n = all.filter((it) => owned.has(it.id)).length;
      totalOwned += n;
      items.push({ label: info.label, value: `${fmtInt(n)} / ${fmtInt(all.length)}` });
    }
    y = this._note(`Toplam ${fmtInt(totalOwned)} kozmetik (satın alınan + kazanılan).`, y, lay);
    return this._grid(lay, y, items, COS_TILE_H);
  }

  _note(str, y, lay) {
    const t = this._add(text(this, lay.left + 4, y - 2, str, 11, THEME_CSS.textDim, false, 5));
    t.setWordWrapWidth(lay.total - 8);
    return y + (t.height || 14) + 6;
  }

  _buildEquipped(lay, y) {
    const p = this.world.profile;
    const lines = [];
    const flag = getFlag(p.equippedFlag);
    if (flag) lines.push(`Bayrak: ${flag.name}`);
    const eq = p.equippedCosmetics || {};
    for (const slot of COSMETIC_SLOTS) {
      const id = eq[slot];
      const item = id ? getCosmetic(id) : null;
      if (item && COSMETIC_TYPES[slot]) lines.push(`${COSMETIC_TYPES[slot].short}: ${item.name}`);
    }
    y = this._section('KUŞANILANLAR', lay, y);
    if (lines.length === 0) {
      this._add(text(this, lay.left + 4, y, 'Kuşanılan kozmetik yok. Mağaza > KİMLİK / BAYRAK sekmelerine bakılabilir.', 13, THEME_CSS.textSoft, false, 6));
      return y + 28;
    }
    const cols = lay.total >= 560 ? 2 : 1;
    const cw = Math.floor((lay.total - GAP) / cols);
    lines.forEach((ln, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      this._add(text(this, lay.left + 4 + col * (cw + GAP), y + row * 20, ln, 13, THEME_CSS.text, true, 6));
    });
    return y + Math.ceil(lines.length / cols) * 20 + 6;
  }

  // -------------------------------------------------------------------
  // KAYDIRMA
  // -------------------------------------------------------------------
  _viewH() { return Math.max(60, this.h - HEADER_H); }

  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(HEADER_H - this.scroll);
  }

  _onDown(pointer, over) {
    if (over && over.length > 0) return;
    if (pointer.y < HEADER_H) return;
    this._drag = { id: pointer.id, lastY: pointer.y };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    const dy = pointer.y - d.lastY;
    d.lastY = pointer.y;
    this.scroll -= dy;
    this.vel = -dy;
    this._applyScroll();
  }

  _onUp(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    this._drag = null;
  }

  /** Çentik / yuvarlak köşe / gezinme çubuğunun içinde kalan güvenli alanı kullan (Revizyon 39). */
  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._rebuild();
  }

  update(time, delta) {
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
