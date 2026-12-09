// =====================================================================
// VANTAGE: World PvP - js/scenes/RankedScene.js
// DERECELİ EKRANI (Revizyon 45: yeniden tasarım). Sayı tabloları yerine tek bakışta okunan askeri düzen:
//
//   KOMUTA KARTI : büyük lig rozeti, lig adı, kademe işaretleri (I / II / III), tek LP çubuğu, "SONRAKİ: lig" ve büyük MAÇ BUL.
//   LİG YOLU     : 9 lig tek yatay şeritte (geçilenler dolu, mevcut parlak çerçeveli, kilitliler soluk); dokununca altta o ligin
//                  gereken LP'si ve ödülü yazar.
//   NASIL İŞLER  : LP kazanç / kayıp tablosu ana ekrandan KALKTI; "(i)" düğmesinin arkasında kısa bir pencerede.
//   Sayılar config.js'ten gelir (RankedGuide), sunucu ile birebir aynıdır: ekranda yazan LP, maç sonunda verilen LP'dir.
// =====================================================================
import Phaser from 'phaser';
import { RANKED } from '../config.js';
import { allLeagueGuides, leagueState, rankedSummary } from '../data/rankedGuide.js';
import { fmtInt } from '../data/social.js';
import { COLORS, text, title as title_, rect, button, bar, fitText, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL, PAL_CSS } from '../ui/Plates.js';
import { makeIcon, setIcon, medalIconId, medalMetal, medalMetalCss } from '../ui/Icons.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { applySafeViewport } from '../ui/Layout.js';

const HEADER_H = 50;
const PAD = 12;
const MAX_W = 760;
const GAP = 8;
const NARROW_W = 560;
const STATE_LABEL = Object.freeze({ current: 'MEVCUT', done: 'GEÇİLDİ', reached: 'ULAŞILDI', locked: 'KİLİTLİ' });

/** LP'yi işaretli yazar: +15 / -16 / 0. */
export const lpStr = (n) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '0');

export class RankedScene extends Phaser.Scene {
  constructor() {
    super({ key: 'RankedScene' });
  }

  create() {
    this.world = this.registry.get('world');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this._unsubs = [];
    this._sel = -1;          // yolda seçili lig (-1: mevcut lig)
    this._info = null;       // açık NASIL İŞLER penceresi
    this.guides = allLeagueGuides();

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, 0).setDepth(5);
    this._buildFixed();
    this._rebuild();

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
  // ÖLÇÜLER
  // -------------------------------------------------------------------
  _cols() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    return { total, left: Math.round((this.w - total) / 2), narrow: total < NARROW_W };
  }

  /** Komuta kartı yüksekliği: alçak ekranda sıkışır. */
  _heroH() { return this.h < 330 ? 104 : this.h < 420 ? 124 : 148; }

  _top() { return HEADER_H + this._heroH() + GAP; }

  // -------------------------------------------------------------------
  // SABİT KISIMLAR: başlık + komuta kartı
  // -------------------------------------------------------------------
  _buildFixed() {
    buildHeaderBar(this, { section: 'ranked', title: 'DERECELİ', height: HEADER_H });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);

    this.sumBg = rect(this, 0, 0, 100, 80, THEME.card, 1, 20, THEME.line);
    this.sumBg.setInteractive();
    this.badgeBox = rect(this, 0, 0, 80, 80, THEME.panel, 1, 21, THEME.goldSoft);
    this.badge = makeIcon(this, 'rank_0', 0, 0, 52, THEME.goldSoft).setDepth(22);
    this.sumLabel = title_(this, 0, 0, '', 24, THEME_CSS.text, 22);
    this.pips = [0, 1, 2].map(() => rect(this, 0, 0, 18, 6, THEME.line, 1, 22));
    this.lpBar = bar(this, 100, 10, PAL.gold, 22);
    this.sumLp = text(this, 0, 0, '', 13, THEME_CSS.textSoft, true, 22);
    this.sumNext = text(this, 0, 0, '', 12, THEME_CSS.textDim, false, 22);
    this.playBtn = button(this, 'MAÇ BUL', 150, 48, () => this._play(), {
      depth: 22, size: 17, fill: THEME.violetDeep, icon: 'swords', audio: this.audio, display: true,
    });
    this.infoBtn = button(this, 'NASIL İŞLER', 150, 32, () => this._openInfo(), {
      depth: 22, size: 11, audio: this.audio,
    });
    // LİG YOLU
    this.pathTitle = text(this, 0, 0, 'LİG YOLU', 11, THEME_CSS.textDim, true, 22);
    this.detail = text(this, 0, 0, '', 12, THEME_CSS.textSoft, true, 22);
  }

  _layoutFixed() {
    const c = this._cols();
    const heroH = this._heroH();
    layoutHeaderBar(this, HEADER_H);
    this.sub.setPosition(104, 32);

    const y0 = HEADER_H + GAP / 2;
    const hh = heroH - GAP / 2;
    this.sumBg.setPosition(c.left, y0).setSize(c.total, hh);
    if (this.sumBg.input && this.sumBg.input.hitArea) this.sumBg.input.hitArea.setSize(c.total, hh);

    const btnW = c.narrow ? 120 : 168;
    const btnH = hh >= 110 ? 48 : 44;
    this.playBtn.resize(btnW, btnH).setPos(c.left + c.total - btnW - 12, y0 + 10);
    this.infoBtn.resize(btnW, 30).setPos(c.left + c.total - btnW - 12, y0 + 10 + btnH + 8);

    const bs = Math.min(76, hh - 20);
    this.badgeBox.setPosition(c.left + 12, y0 + Math.round((hh - bs) / 2)).setSize(bs, bs);
    this.badge.setPosition(c.left + 12 + bs / 2, y0 + Math.round(hh / 2));
    this._badgeSize = bs;
    const textX = c.left + 12 + bs + 14;
    const textW = Math.max(80, c.total - (textX - c.left) - btnW - 28);
    this._textW = textW;
    this.sumLabel.setPosition(textX, y0 + 8);
    this.pips.forEach((p, i) => p.setPosition(textX + i * 22, y0 + 8 + 34).setSize(18, 6));
    this._barW = textW;
    const barY = y0 + 8 + 34 + 16;
    this.lpBar.bg.setPosition(textX, barY).setSize(textW, 10);
    this.lpBar.fg.setPosition(textX, barY);
    this.sumLp.setPosition(textX, barY + 14);
    this.sumNext.setPosition(textX, barY + 32);
    this._heroBottom = y0 + hh;
  }

  _refreshFixed() {
    const w = this.world;
    const unlocked = w.isRankedUnlocked();
    const sum = rankedSummary(w.profile);
    const lg = sum.info;
    this._unlocked = unlocked;
    this._sum = sum;

    setIcon(this.badge, unlocked ? medalIconId(lg.icon) : 'lock', unlocked ? medalMetal(lg.leagueIndex) : THEME.textDim);
    this.badgeBox.setStrokeStyle(2, unlocked ? medalMetal(lg.leagueIndex) : THEME.line, 1);
    this.sumLabel.setText(unlocked ? lg.label : 'KİLİTLİ');
    this.sumLabel.setColor(unlocked ? medalMetalCss(lg.leagueIndex) : THEME_CSS.textDim);
    fitText(this.sumLabel, this._textW || 200, 0.7);
    // kademe işaretleri: III = 1 dolu, II = 2, I = 3 (son lig hep tam)
    const filled = unlocked ? (lg.isTop ? 3 : 4 - lg.tier) : 0;
    this.pips.forEach((p, i) => p.setFillStyle(i < filled ? medalMetal(lg.leagueIndex) : THEME.line, i < filled ? 1 : 0.6));
    this.lpBar.fg.setFillStyle(medalMetal(lg.leagueIndex), 1);
    this.lpBar.bg.setSize(this._barW, 10);
    this.lpBar.setRatio(unlocked ? lg.progress : 0);
    this.lpBar.fg.setSize(Math.max(1, Math.round(this._barW * (unlocked ? lg.progress : 0))), 10);

    if (!unlocked) {
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.sumLp.setText(`Seviye ${RANKED.unlockLevel}'da açılır  •  şu an ${w.getLevel()}`);
      this.sumNext.setText(`${left} seviye kaldı`);
      this.infoBtn.setVisible(false);
      this.playBtn.setLabel('KİLİTLİ');
      this.playBtn.setFill(COLORS.btn);
      this.playBtn.txt.setAlpha(0.7);
      this.sub.setText('');
      return;
    }
    this.infoBtn.setVisible(true);
    this.sumLp.setText(lg.isTop ? `${fmtInt(lg.lp)} LP` : `${fmtInt(lg.lpIntoTier)} / ${fmtInt(lg.lpForTier)} LP`);
    this.sumNext.setText(sum.toNextLeague !== null ? `SONRAKİ: ${sum.nextLeagueName}  •  ${fmtInt(sum.toNextLeague)} LP` : 'EN ÜST LİG');
    fitText(this.sumNext, this._textW || 200, 0.7);
    this.playBtn.setLabel('MAÇ BUL');
    this.playBtn.setFill(THEME.violetDeep);
    this.playBtn.txt.setAlpha(1);
    this.sub.setText('');
  }

  _play() {
    if (this._leaving) return;
    if (!this._unlocked) {
      const w = this.world;
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.toasts.show(`Dereceli Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${w.getLevel()}). ${left} seviye kaldı.`, 'warn');
      return;
    }
    fadeTo(this, 'GameScene', { mode: 'ranked' });
  }

  // -------------------------------------------------------------------
  // LİG YOLU (tek yatay şerit)
  // -------------------------------------------------------------------
  _add(obj) {
    this.content.add(obj);
    return obj;
  }

  _rebuild() {
    if (!this.content) return;
    this.content.removeAll(true);
    this._layoutFixed();
    this._refreshFixed();
    const c = this._cols();
    const prof = this.world.profile;
    const curIdx = this._sum ? this._sum.info.leagueIndex : 0;
    if (this._sel < 0) this._sel = this._unlocked ? curIdx : 0;
    const top = this._heroBottom + GAP;
    this._add(this.pathTitle.setPosition(c.left + 2, top));
    const n = this.guides.length;
    const gap = 4;
    const nodeW = Math.floor((c.total - gap * (n - 1)) / n);
    const availH = this.h - top - 18 - 30 - 8; // başlık + ayrıntı satırı payı
    const nodeH = Math.max(64, Math.min(96, availH));
    const ny = top + 18;
    this._nodes = [];
    this.guides.forEach((g, i) => {
      const st = this._unlocked || g.index === 0 ? leagueState(g.index, prof.lp || 0, prof.peakLp || 0) : 'locked';
      const x = c.left + i * (nodeW + gap);
      this._node(g, st, x, ny, nodeW, nodeH, i === this._sel);
    });
    // yol çizgisi: düğümlerin alt kenarına ince şerit (geçilen kısım lig renginde)
    const reachedTo = this._unlocked ? curIdx : -1;
    this._add(rect(this, c.left, ny + nodeH + 3, c.total, 3, THEME.line, 1, 6));
    if (reachedTo >= 0) this._add(rect(this, c.left, ny + nodeH + 3, Math.max(4, (reachedTo + 1) * (nodeW + gap) - gap), 3, medalMetal(reachedTo), 1, 7));
    this.detail.setPosition(c.left + 2, ny + nodeH + 12);
    this._add(this.detail);
    this._showDetail(this._sel);
  }

  _node(g, st, x, y, w, h, selected) {
    const current = st === 'current';
    const dim = st === 'locked';
    const fill = current ? THEME.cardHi : THEME.card; // Revizyon 50: altın dolgu yok; mevcut lig mat çelik tonuyla ayrılır
    const edge = selected ? THEME.text : current ? medalMetal(g.index) : THEME.line;
    const box = this._add(rect(this, x, y, w, h, fill, 1, 5, edge));
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => { this._sel = g.index; this._rebuild(); });
    this._add(rect(this, x, y, w, 4, dim ? THEME.line : medalMetal(g.index), 1, 6)); // lig renk şeridi (üst)
    const icon = makeIcon(this, dim ? 'lock' : medalIconId(g.icon), x + w / 2, y + 12 + Math.min(18, h * 0.3), Math.min(34, w - 14), dim ? THEME.textDim : medalMetal(g.index)).setDepth(6);
    this._add(icon);
    const nm = text(this, x + w / 2, y + h - 22, g.name.toUpperCase(), 10, dim ? THEME_CSS.textDim : medalMetalCss(g.index), true, 6).setOrigin(0.5);
    fitText(nm, w - 6, 0.6);
    this._add(nm);
    const tag = current ? 'SEN' : st === 'done' ? 'GEÇİLDİ' : st === 'reached' ? '' : '';
    if (tag) {
      const t = text(this, x + w / 2, y + h - 9, tag, 9, current ? PAL_CSS.gold : PAL_CSS.ok, true, 6).setOrigin(0.5);
      fitText(t, w - 6, 0.6);
      this._add(t);
    }
    this._nodes.push({ box, g, st, x, y, w, h });
  }

  _showDetail(i) {
    const g = this.guides[i];
    if (!g) { this.detail.setText(''); return; }
    const need = g.needLp === 0 ? 'Başlangıç ligi' : `${fmtInt(g.needLp)} LP`;
    const names = g.rewards.map((r) => (r.kind === 'achievement' ? `${r.name} (+${r.tokens} Jeton)` : `${r.name} (${r.typeLabel})`));
    const reward = names.length ? `Ödül: ${names.join(', ')}` : 'Ödül yok';
    this.detail.setText(`${g.name.toUpperCase()}  •  ${need}  •  ${reward}`);
    this.detail.setWordWrapWidth(this._cols().total - 4);
    this.detail.setColor(THEME_CSS.textSoft);
  }

  // -------------------------------------------------------------------
  // NASIL İŞLER (LP tablosu, tek pencere)
  // -------------------------------------------------------------------
  _openInfo() {
    if (this._info) return;
    const idx = this._sum ? this._sum.info.leagueIndex : 0;
    const g = this.guides[idx];
    if (!g) return;
    const objs = [];
    const keep = (o) => { objs.push(o); return o; };
    const W = this.w; const H = this.h;
    const dim = keep(rect(this, 0, 0, W, H, 0x000000, 0.6, 60));
    dim.setInteractive();
    const rows = g.table;
    const pw = Math.min(320, W - 24);
    const ph = 64 + rows.length * 22;
    const px = Math.round((W - pw) / 2); const py = Math.round((H - ph) / 2);
    keep(rect(this, px, py, pw, ph, THEME.card, 1, 61, medalMetal(g.index)));
    keep(title_(this, px + 14, py + 10, `${g.name.toUpperCase()}  •  MAÇ BAŞI LP`, 15, medalMetalCss(g.index), 62));
    rows.forEach((r, i) => {
      keep(text(this, px + 14, py + 40 + i * 22, r.label, 13, THEME_CSS.textSoft, false, 62));
      keep(text(this, px + pw - 14, py + 40 + i * 22, lpStr(r.lp), 13, r.lp > 0 ? PAL_CSS.ok : r.lp < 0 ? PAL_CSS.danger : THEME_CSS.textDim, true, 62).setOrigin(1, 0));
    });
    const close = () => { objs.forEach((o) => o.destroy()); this._info = null; };
    dim.on('pointerdown', close);
    this._info = { close, objs };
  }

  /** Çentik / yuvarlak köşe / gezinme çubuğunun içinde kalan güvenli alanı kullan (Revizyon 39). */
  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    if (this._info) this._info.close();
    this._rebuild();
  }

  update(time) {
    this.toasts.update(time, this.w / 2, this.h - 12);
  }
}
