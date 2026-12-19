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
import { allLeagueGuides, leagueState, rankedSummary, demotionRisk } from '../data/rankedGuide.js';
import { fmtInt } from '../data/social.js';
import { COLORS, text, title as title_, rect, button, bar, fitText, ToastManager, dimOff } from '../ui/Widgets.js';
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
    this._scroll = 0;        // Revizyon 67: dikey lig merdiveni kaydırması
    this._drag = null;
    this._info = null;       // açık NASIL İŞLER penceresi
    this.guides = allLeagueGuides();

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, 0).setDepth(5);
    this._buildFixed();
    this._rebuild();

    this._unsubs.push(this.world.on('profile', () => this._rebuild()));
    this._unsubs.push(this.world.on('live', () => this._rebuild())); // Revizyon B2a
    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);
    this.input.on('wheel', (_p, _o, _dx, dy) => this._scrollBy(dy), this);
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    this.input.off('pointerdown', this._onDown, this);
    this.input.off('pointermove', this._onMove, this);
    this.input.off('pointerup', this._onUp, this);
    this.input.off('pointerupoutside', this._onUp, this);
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
    this.lpNotch = rect(this, 0, 0, 3, 18, THEME.text, 0.9, 23); // hedef çentiği: sonraki kademenin başı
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
    this.lpNotch.setPosition(textX + textW - 2, barY - 4);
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
    this._risk = unlocked ? demotionRisk(w.profile) : { risk: false };
    this.badgeBox.setStrokeStyle(2, this._risk.risk ? THEME.orange : unlocked ? medalMetal(lg.leagueIndex) : THEME.line, 1);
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
      this.lpNotch.setVisible(false);
      this.infoBtn.setVisible(false);
      this.playBtn.setLabel('KİLİTLİ');
      this.playBtn.setFill(COLORS.btn);
      this.playBtn.txt.setAlpha(0.7);
      this.sub.setText('');
      return;
    }
    this.infoBtn.setVisible(true);
    this.lpNotch.setVisible(!lg.isTop);
    this.sumLp.setText(lg.isTop ? `${fmtInt(lg.lp)} LP` : `${fmtInt(lg.lpIntoTier)} / ${fmtInt(lg.lpForTier)} LP  •  ${fmtInt(lg.lpForTier - lg.lpIntoTier)} LP kaldı`);
    this.sumNext.setText(sum.toNextLeague !== null ? `SONRAKİ: ${sum.nextLeagueName}  •  ${fmtInt(sum.toNextLeague)} LP` : 'EN ÜST LİG');
    fitText(this.sumNext, this._textW || 200, 0.7);
    if (w.isFeatureOff('ranked')) {
      // Revizyon B2a / B2c: sunucu dereceliyi kapattı, bakımda ya da bilgi yok (hello gelmedi): düğme önceden gri (reddetme metni beklenmez)
      this.playBtn.setLabel(w.featureOffLabel('ranked'));
      dimOff(this.playBtn);
    } else {
      this.playBtn.setLabel('MAÇ BUL');
      this.playBtn.setFill(THEME.violetDeep);
      this.playBtn.bg.setAlpha(1);
      this.playBtn.txt.setAlpha(1);
    }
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
    if (this.world.isFeatureOff('ranked')) { this.toasts.show(this.world.featureOffText('ranked'), 'warn'); return; }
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
    // Kalıcı yazılar (yol başlığı, ayrıntı satırı) her yeniden çizimde tekrar eklenir: removeAll(true) onları YOK ederdi ve
    // bir lige dokununca ekran boşalırdı (Revizyon 53 düzeltmesi). Önce listeden ayır, sonra geri kalanı yok et.
    this.content.remove(this.pathTitle);
    this.content.remove(this.detail);
    this.content.removeAll(true);
    this._layoutFixed();
    this._refreshFixed();
    const c = this._cols();
    const prof = this.world.profile;
    const curIdx = this._sum ? this._sum.info.leagueIndex : 0;
    if (this._sel < 0) this._sel = this._unlocked ? curIdx : 0;
    const top = this._heroBottom + GAP;
    // Düşme uyarısı: mat turuncu çerçeve + net yazı (yanıp sönme yok). Risk: tek kötü maç kademeyi düşürebilir.
    let warnH = 0;
    this._warn = null;
    if (this._unlocked && this._risk && this._risk.risk) {
      warnH = 32;
      const rk = this._risk;
      this._add(rect(this, c.left, top, c.total, 28, THEME.card, 1, 5, THEME.orange));
      const msg = rk.leagueDrop
        ? `DİKKAT: bir yenilgi ${rk.toLabel} ligine düşüşe yol açabilir  •  alt sınıra ${fmtInt(rk.toFloor)} LP var (en ağır kayıp -${fmtInt(rk.maxLoss)})`
        : `DİKKAT: bir yenilgi ${rk.toLabel} kademesine düşüşe yol açabilir  •  alt sınıra ${fmtInt(rk.toFloor)} LP var (en ağır kayıp -${fmtInt(rk.maxLoss)})`;
      const wt = text(this, c.left + 10, top + 14, msg, 11, PAL_CSS.warn, true, 6).setOrigin(0, 0.5);
      fitText(wt, c.total - 20, 0.6);
      this._add(wt);
      this._warn = { text: msg };
    }
    // DİKEY LİG MERDİVENİ: en üstte Mareşal, altta Er; mevcut lig vurgulu. Kaydırılır (alçak ekranda).
    const lt = top + warnH;
    this._add(this.pathTitle.setPosition(c.left + 2, lt));
    const n = this.guides.length;
    const rgap = 3;
    const detailH = 30;
    const ladTop = lt + 18;
    const viewH = Math.max(60, this.h - ladTop - detailH - 6);
    const rowH = Math.max(34, Math.min(46, Math.floor((viewH - rgap * (n - 1)) / n)));
    const fullH = n * rowH + (n - 1) * rgap;
    this._maxScroll = Math.max(0, fullH - viewH);
    this._scroll = Math.max(0, Math.min(this._maxScroll, this._scroll));
    this._ladder = { top: ladTop, viewH, rowH };
    this._nodes = [];
    for (let k = 0; k < n; k++) {
      const gi = n - 1 - k;
      const g = this.guides[gi];
      const y = ladTop + k * (rowH + rgap) - this._scroll;
      const st = this._unlocked || g.index === 0 ? leagueState(g.index, prof.lp || 0, prof.peakLp || 0) : 'locked';
      const inView = y >= ladTop - 1 && y + rowH <= ladTop + viewH + 1; // yalnızca tam görünen satırlar çizilir/dokunulur
      this._node(g, st, c.left, y, c.total, rowH, gi === this._sel, inView);
    }
    this.detail.setPosition(c.left + 2, this.h - detailH + 2);
    this._add(this.detail);
    this._showDetail(this._sel);
  }

  /** Merdiven satırı: sol renk şeridi, madalya (içerik lig yükseldikçe büyür), ad, gereken LP, durum. */
  _node(g, st, x, y, w, h, selected, inView = true) {
    const first = this.content.length;
    const current = st === 'current';
    const dim = st === 'locked';
    const fill = current ? THEME.cardHi : THEME.card;
    const edge = selected ? THEME.text : current ? medalMetal(g.index) : THEME.line;
    const box = this._add(rect(this, x, y, w, h, fill, dim ? 0.7 : 1, 5, edge));
    box.setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => { this._sel = g.index; this._rebuild(); });
    this._add(rect(this, x, y, 4, h, dim ? THEME.line : medalMetal(g.index), 1, 6)); // lig renk şeridi (sol)
    const is = Math.min(34, h - 8);
    const icon = makeIcon(this, dim ? 'lock' : medalIconId(g.icon), x + 12 + is / 2, y + h / 2, is, dim ? THEME.textDim : medalMetal(g.index)).setDepth(6);
    this._add(icon);
    const nx = x + 22 + is;
    const nm = text(this, nx, y + h / 2, g.name.toUpperCase(), 14, dim ? THEME_CSS.textDim : medalMetalCss(g.index), true, 6).setOrigin(0, 0.5);
    fitText(nm, Math.max(60, w * 0.4), 0.6);
    this._add(nm);
    const need = g.needLp === 0 ? 'BAŞLANGIÇ' : `${fmtInt(g.needLp)} LP`;
    this._add(text(this, x + w - 112, y + h / 2, need, 11, THEME_CSS.textDim, false, 6).setOrigin(1, 0.5));
    const tag = current ? 'BEN' : st === 'done' ? 'GEÇİLDİ' : st === 'reached' ? 'ULAŞILDI' : '';
    if (tag) {
      const t = text(this, x + w - 10, y + h / 2, tag, 10, current ? PAL_CSS.gold : PAL_CSS.ok, true, 6).setOrigin(1, 0.5);
      fitText(t, 92, 0.6);
      this._add(t);
    }
    if (!inView) { box.disableInteractive(); for (let i = first; i < this.content.length; i++) this.content.list[i].setVisible(false); }
    this._nodes[g.index] = { box, g, st, x, y, w, h, inView };
  }

  _scrollBy(dy) {
    if (!this._maxScroll) return;
    const next = Math.max(0, Math.min(this._maxScroll, this._scroll + dy));
    if (next !== this._scroll) { this._scroll = next; this._rebuild(); }
  }

  _onDown(pointer) {
    if (this._info || !this._ladder) return;
    if (pointer.y < this._ladder.top || pointer.y > this._ladder.top + this._ladder.viewH) return;
    this._drag = { id: pointer.id, lastY: pointer.y, moved: false, startY: pointer.y };
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    if (!d.moved && Math.abs(pointer.y - d.startY) > 10) d.moved = true;
    if (d.moved) { const dy = d.lastY - pointer.y; d.lastY = pointer.y; this._scrollBy(dy); }
  }

  _onUp(pointer) {
    if (this._drag && pointer.id === this._drag.id) this._drag = null;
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
