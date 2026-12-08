// =====================================================================
// VANTAGE: World PvP - js/scenes/RankedScene.js
// RANKED EKRANI (Revizyon 35): menüdeki RANKED düğmesi önce buraya açılır.
//
//   ÜST ŞERİT  : GERİ + başlık.
//   ÖZET KARTI : güncel lig rozeti, LP çubuğu (kademe içi ilerleme), sonraki hedef, EN YÜKSEK lig, maç / zafer / oran
//                ve "MAÇ ARA" düğmesi (Ranked Seviye 10'da açılır; kilitliyken sebep + kalan seviye yazar).
//   LİG LİSTESİ: 9 lig, kaydırılır. Her kart: durum (MEVCUT / GEÇİLDİ / ULAŞILDI / KİLİTLİ), gereken LP, kademe boyu,
//                bu ligde sıraya göre LP tablosu (zafer / ilk 10 / alt sıralar / ayrılma) ve ligin ödülleri.
//   Sayılar config.js'ten gelir (RankedGuide), sunucu ile birebir aynıdır: ekranda yazan LP, maç sonunda verilen LP'dir.
// =====================================================================
import Phaser from 'phaser';
import { RANKED } from '../config.js';
import { allLeagueGuides, leagueState, rankedSummary } from '../data/rankedGuide.js';
import { fmtInt } from '../data/social.js';
import { COLORS, text, title as title_, rect, button, bar, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL, PAL_CSS, cssColor } from '../ui/Plates.js';
import { makeIcon, setIcon } from '../ui/Icons.js';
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
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._unsubs = [];
    this._contentH = 0;
    this._cardTops = [];
    this._firstLayout = true;
    this.guides = allLeagueGuides();

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, 0).setDepth(5);
    this._buildFixed();
    this._rebuild();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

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

  _sumH() { return this.h < 340 ? 82 : 96; }

  _top() { return HEADER_H + this._sumH() + GAP; }

  _viewH() { return Math.max(60, this.h - this._top()); }

  // -------------------------------------------------------------------
  // SABİT KISIMLAR: başlık + özet kartı
  // -------------------------------------------------------------------
  _buildFixed() {
    buildHeaderBar(this, { section: 'ranked', title: 'DERECELİ', height: HEADER_H });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);

    this.sumBg = rect(this, 0, 0, 100, 80, THEME.card, 1, 20, THEME.line);
    this.sumBg.setInteractive();
    this.badge = makeIcon(this, 'rank_0', 0, 0, 40, THEME.goldSoft).setDepth(22);
    this.sumLabel = title_(this, 0, 0, '', 20, THEME_CSS.text, 22);
    this.lpBar = bar(this, 100, 8, PAL.gold, 22);
    this.sumLp = text(this, 0, 0, '', 12, THEME_CSS.textSoft, true, 22);
    this.sumStats = text(this, 0, 0, '', 12, THEME_CSS.textDim, false, 22);
    this.playBtn = button(this, 'MAÇ ARA', 150, 44, () => this._play(), {
      depth: 22, size: 15, fill: THEME.violetDeep, icon: 'swords', audio: this.audio, display: true,
    });
  }

  _layoutFixed() {
    const c = this._cols();
    const sumH = this._sumH();
    layoutHeaderBar(this, HEADER_H);
    this.sub.setPosition(104, 32);

    const y0 = HEADER_H + GAP / 2;
    this.sumBg.setPosition(c.left, y0).setSize(c.total, sumH - GAP / 2);
    if (this.sumBg.input && this.sumBg.input.hitArea) this.sumBg.input.hitArea.setSize(c.total, sumH - GAP / 2);
    const btnW = c.narrow ? 112 : 150;
    this.playBtn.resize(btnW, 44).setPos(c.left + c.total - btnW - 10, y0 + Math.round((sumH - GAP / 2 - 44) / 2));
    const textX = c.left + 62;
    const textW = c.total - 62 - btnW - 26;
    this.badge.setPosition(c.left + 34, y0 + Math.round((sumH - GAP / 2) / 2));
    this.sumLabel.setPosition(textX, y0 + 6);
    const barY = y0 + 34;
    this._barW = Math.max(60, Math.min(textW, 300));
    this.lpBar.bg.setPosition(textX, barY).setSize(this._barW, 8);
    this.lpBar.fg.setPosition(textX, barY);
    this.sumLp.setPosition(textX, barY + 12).setWordWrapWidth(textW);
    this.sumStats.setPosition(textX, barY + 28).setWordWrapWidth(textW);
    this._textW = textW;
  }

  _refreshFixed() {
    const w = this.world;
    const unlocked = w.isRankedUnlocked();
    const sum = rankedSummary(w.profile);
    const lg = sum.info;
    this._unlocked = unlocked;
    this._sum = sum;

    setIcon(this.badge, unlocked ? lg.icon : 'lock', unlocked ? lg.color : THEME.textDim);
    this.sumLabel.setText(unlocked ? lg.label : 'DERECELİ KİLİTLİ');
    this.sumLabel.setColor(unlocked ? cssColor(lg.color) : THEME_CSS.textDim);
    this.lpBar.fg.setFillStyle(lg.color, 1);
    this.lpBar.bg.setSize(this._barW, 8);
    this.lpBar.setRatio(unlocked ? lg.progress : 0);
    this.lpBar.fg.setSize(Math.max(1, Math.round(this._barW * (unlocked ? lg.progress : 0))), 8);

    if (!unlocked) {
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.sumLp.setText(`Seviye ${RANKED.unlockLevel}'da açılır (şu an ${w.getLevel()}). ${left} seviye kaldı.`);
      this.sumStats.setText('Normal maç oynayarak XP kazan; kilit bir kez açılınca kalıcıdır.');
      this.playBtn.setLabel('KİLİTLİ');
      this.playBtn.setFill(COLORS.btn);
      this.playBtn.txt.setAlpha(0.7);
      this.sub.setText(`Seviye ${RANKED.unlockLevel}'da açılır`);
      return;
    }
    const next = sum.toNextLeague !== null
      ? `${sum.nextLeagueName} için ${fmtInt(sum.toNextLeague)} LP`
      : 'En üst ligdesin';
    this.sumLp.setText(lg.isTop ? `${fmtInt(lg.lp)} LP  •  ${next}` : `${fmtInt(lg.lpIntoTier)} / ${fmtInt(lg.lpForTier)} LP  •  ${next}`);
    this.sumStats.setText(`En yüksek: ${sum.peak.label} (${fmtInt(sum.peakLp)} LP)  •  ${fmtInt(sum.matches)} maç  •  ${fmtInt(sum.wins)} zafer  •  %${sum.winRate}`);
    this.playBtn.setLabel('MAÇ ARA');
    this.playBtn.setFill(THEME.violetDeep);
    this.playBtn.txt.setAlpha(1);
    this.sub.setText(`${fmtInt(sum.tierCount)} kademe  •  60 kişilik maç  •  her lig farklı LP tablosu`);
  }

  _play() {
    if (this._leaving) return;
    if (!this._unlocked) {
      const w = this.world;
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.toasts.show(`Ranked Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${w.getLevel()}). ${left} seviye kaldı.`, 'warn');
      return;
    }
    fadeTo(this, 'GameScene', { mode: 'ranked' });
  }

  // -------------------------------------------------------------------
  // LİG KARTLARI
  // -------------------------------------------------------------------
  _add(obj) {
    this.content.add(obj);
    return obj;
  }

  _cardH(c, g) {
    const rewardLines = g.rewards.length === 0 ? 1 : Math.min(3, Math.ceil(g.rewards.length / (c.narrow ? 1 : 2)));
    return c.narrow ? 98 + rewardLines * 15 : Math.max(112, 52 + g.table.length * 15 + 6);
  }

  _rebuild() {
    if (!this.content) return;
    this.content.removeAll(true);
    this._layoutFixed();
    this._refreshFixed();
    const c = this._cols();
    const prof = this.world.profile;
    let y = 4;
    this._cardTops = [];
    this.guides.forEach((g) => {
      const st = this._unlocked || g.index === 0 ? leagueState(g.index, prof.lp || 0, prof.peakLp || 0) : 'locked';
      const h = this._cardH(c, g);
      this._cardTops.push(y);
      this._card(c, g, st, y, h);
      y += h + GAP;
    });
    this._contentH = y + 8;
    if (this._firstLayout) {
      this._firstLayout = false;
      const cur = this._sum ? this._sum.info.leagueIndex : 0;
      this.scroll = this._unlocked ? Math.max(0, (this._cardTops[cur] || 0) - 4) : 0;
    }
    this._applyScroll();
  }

  _card(c, g, st, y, h) {
    const current = st === 'current';
    const dim = st === 'locked';
    const fill = current ? THEME.goldDeep : THEME.card;
    const edge = current ? g.color : THEME.line;
    this._add(rect(this, c.left, y, c.total, h, fill, 1, 5, edge));
    this._add(rect(this, c.left, y, 5, h, dim ? THEME.line : g.color, 1, 6)); // lig renk şeridi

    const ink = dim ? THEME_CSS.textDim : THEME_CSS.text;
    const soft = dim ? THEME_CSS.textDim : THEME_CSS.textSoft;
    const x0 = c.left + 16;
    // Başlık satırı: rozet + ad + durum
    const icon = makeIcon(this, dim ? 'lock' : g.icon, x0 + 14, y + 22, 26, dim ? THEME.textDim : g.color).setDepth(6);
    this._add(icon);
    this._add(text(this, x0 + 36, y + 6, g.name.toUpperCase(), 16, dim ? THEME_CSS.textDim : cssColor(g.color), true, 6));
    const stCss = st === 'current' ? PAL_CSS.gold : st === 'done' ? PAL_CSS.ok : st === 'reached' ? THEME_CSS.textSoft : THEME_CSS.textDim;
    this._add(text(this, x0 + 36, y + 26, STATE_LABEL[st], 11, stCss, true, 6));

    // Şartlar
    const need = g.needLp === 0 ? 'Başlangıç ligi' : `Gereken: ${fmtInt(g.needLp)} LP`;
    const span = g.isMax ? 'Sınırsız LP (Mareşal I sonrası)' : `Ligi bitir: ${fmtInt(g.span)} LP`;
    this._add(text(this, x0, y + 46, `${need}`, 12, ink, true, 6));
    this._add(text(this, x0, y + 62, `3 kademe x ${fmtInt(g.tierLp)} LP  •  ${span}`, 11, soft, false, 6));

    // LP tablosu
    if (!c.narrow) {
      const tx = c.left + Math.round(c.total * 0.52);
      const vx = c.left + c.total - 14;
      this._add(text(this, tx, y + 6, 'MAÇ BAŞI LP', 10, THEME_CSS.textDim, true, 6));
      g.table.forEach((r, i) => {
        const ry = y + 22 + i * 15;
        this._add(text(this, tx, ry, r.label, 12, soft, false, 6));
        this._add(text(this, vx, ry, lpStr(r.lp), 12, r.lp > 0 ? PAL_CSS.ok : r.lp < 0 ? PAL_CSS.danger : THEME_CSS.textDim, true, 6).setOrigin(1, 0));
      });
      this._rewards(c, g, x0, y + 80, c.total * 0.5 - 24, dim);
    } else {
      const parts = g.table.map((r) => `${r.label.replace(' sıra', '').replace('Maçtan ayrılma', 'Ayrılma')}: ${lpStr(r.lp)}`);
      const half = Math.ceil(parts.length / 2);
      this._add(text(this, x0, y + 78, parts.slice(0, half).join('  •  '), 11, soft, false, 6));
      this._add(text(this, x0, y + 93 - 0, parts.slice(half).join('  •  '), 11, soft, false, 6));
      this._rewards(c, g, x0, y + 112, c.total - 32, dim);
    }
  }

  _rewards(c, g, x, y, wrapW, dim) {
    const css = dim ? THEME_CSS.textDim : PAL_CSS.gold;
    if (g.rewards.length === 0) {
      this._add(text(this, x, y, 'Bu lige özel ödül yok.', 11, THEME_CSS.textDim, false, 6));
      return;
    }
    this._add(text(this, x, y, 'ÖDÜL', 10, THEME_CSS.textDim, true, 6));
    const names = g.rewards.map((r) => {
      if (r.kind === 'achievement') return `${r.name} (+${r.tokens} Jeton)`;
      return `${r.name} (${r.typeLabel})`;
    });
    this._add(text(this, x + 34, y - 1, names.join('  •  '), 11, css, true, 6).setWordWrapWidth(Math.max(120, wrapW - 34)));
  }

  // -------------------------------------------------------------------
  // KAYDIRMA
  // -------------------------------------------------------------------
  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
  }

  _onDown(pointer, over) {
    if (over && over.length > 0) return;
    if (pointer.y < this._top()) return;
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
    this.toasts.update(time, this.w / 2, this.h - 12);
  }
}
