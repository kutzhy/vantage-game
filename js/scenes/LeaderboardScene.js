// =====================================================================
// VANTAGE: World PvP - js/scenes/LeaderboardScene.js
// GLOBAL LİDERLİK TABLOSU (Revizyon 26).
//
//   İKİ SEKME : LİG PUANI (Ranked LP)  |  SEVİYE / XP.  Her biri sunucunun hazırladığı "En İyi 100" listesidir
//               (server/leaderboard.js; 30 sn önbellek). İstemci yalnızca ister ve gösterir.
//   TABLO     : mat metal plakalar, kehribar vurgu. İlk 3 sıra ALTIN / GÜMÜŞ / BRONZ (mat metal tonları).
//   KENDİ SIRAN: listenin EN ALTINDA SABİT bir şeritte (kaydırmayla kaybolmaz). Listedeysen listedeki satırın
//               da vurgulanır. Sıralamada değilsen nedeni yazar.
//
// Kaydırma: parmakla sürükle (atalet var). Başlık, sekmeler, sütun başlıkları ve alt şerit opaktır; satırlar
// altlarından kayar.
// =====================================================================
import Phaser from 'phaser';
import { MILITARY_RANKS, getRankedInfo } from '../config.js';
import { LEADERBOARD, LEADERBOARD_SCOPES, fmtInt, medalOf } from '../data/social.js';
import { podiumOrder, openPlayerCard } from '../ui/SocialUi.js';
import { ModalHost } from '../ui/Modal.js';
import { runPlayerAction } from '../ui/PlayerActions.js';
import { COLORS, text, rect, button, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL_CSS, flagGlyph } from '../ui/Plates.js';
import { fadeIn } from '../utils/Transitions.js';
import { applySafeViewport } from '../ui/Layout.js';

const HEADER_H = 50;
const TAB_H = 38;
const COLHEAD_H = 22;
const SCOPE_H = 30;
const PODIUM_H = 66;
const FOOT_H = 46;
const ROW_H = 30;
const PAD = 12;
const MAX_W = 760;

const MEDAL = Object.freeze({
  gold: { fill: THEME.medalGoldDeep, edge: THEME.medalGold, css: THEME_CSS.medalGold },
  silver: { fill: THEME.medalSilverDeep, edge: THEME.medalSilver, css: THEME_CSS.medalSilver },
  bronze: { fill: THEME.medalBronzeDeep, edge: THEME.medalBronze, css: THEME_CSS.medalBronze },
});

export class LeaderboardScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LeaderboardScene' });
  }

  create(data) {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');

    this._applySafe();
    const wanted = data && data.category;
    this.category = LEADERBOARD.categories.some((c) => c.id === wanted) ? wanted : 'lp';
    this.scope = data && ['country', 'friends', 'clan'].includes(data.scope) ? data.scope : 'world';
    this._hits = [];
    this._card = null;
    this.modal = new ModalHost(this, { audio: this.audio, depth: 95 });
    this.cache = {};          // 'kategori:kapsam' -> sunucu cevabı
    this.state = 'loading';   // 'loading' | 'ok' | 'error'
    this.errorReason = '';
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._unsubs = [];
    this._contentH = 0;
    this._reqId = 0;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, this._top()).setDepth(5);
    this._buildHeader();
    this._buildFooter();
    this._rebuild();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._unsubs.push(this.world.on('profile', () => this._refreshFooter()));
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());

    this._load(this.category);
  }

  _cleanup() {
    this._reqId++; // havadaki istek cevabı artık yok sayılır
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    if (this.toasts) this.toasts.destroy();
  }

  // -------------------------------------------------------------------
  // VERİ
  // -------------------------------------------------------------------
  async _load(category) {
    const id = ++this._reqId;
    const key = this._key(category);
    this.state = this.cache[key] ? 'ok' : 'loading';
    this._rebuild();
    let res = null;
    try {
      res = await this.world.fetchLeaderboard(category, this.scope);
    } catch (_) {
      res = { ok: false, reason: 'error' };
    }
    if (id !== this._reqId || category !== this.category) return; // sekme değişti / sahne kapandı
    if (res && res.ok && Array.isArray(res.entries)) {
      this.cache[key] = res;
      this.state = 'ok';
    } else if (!this.cache[key]) {
      this.state = 'error';
      this.errorReason = res && res.reason ? res.reason : 'error';
    }
    this._rebuild();
  }

  _key(category = this.category, scope = this.scope) { return `${category}:${scope}`; }

  _data() { return this.cache[this._key()] || null; }

  // -------------------------------------------------------------------
  // BAŞLIK + SEKMELER + SÜTUN BAŞLIKLARI
  // -------------------------------------------------------------------
  _top() { return HEADER_H + TAB_H + SCOPE_H + COLHEAD_H; }

  _buildHeader() {
    buildHeaderBar(this, { section: 'leaderboard', title: 'SIRALAMA', height: this._top() });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);
    this.tabs = LEADERBOARD.categories.map((c) => ({
      id: c.id,
      btn: button(this, c.label, 100, TAB_H - 4, () => this._setCategory(c.id), { depth: 22, size: 12, audio: this.audio }),
    }));
    // Kapsam filtreleri: DÜNYA | ÜLKEM | ARKADAŞLAR | KLAN (son ikisi Tur 2'de açılır, şimdilik pasif)
    this.scopeBtns = LEADERBOARD_SCOPES.map((c) => ({
      id: c.id, ready: c.ready,
      btn: button(this, c.label, 80, SCOPE_H - 4, () => this._setScope(c.id), { depth: 22, size: 10, audio: this.audio }),
    }));
    this.colHeads = ['#', 'KOMUTAN', 'RÜTBE / LİG', ''].map((s) => text(this, 0, 0, s, 10, THEME_CSS.textDim, true, 22));
    this._layoutHeader();
  }

  _cols() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    const left = Math.round((this.w - total) / 2);
    return {
      total, left,
      rank: left + 10,
      name: left + 56,
      league: left + Math.round(total * 0.56),
      value: left + total - 12, // sağa dayalı
    };
  }

  _layoutHeader() {
    layoutHeaderBar(this, this._top());
    this.sub.setPosition(104, 32);
    const half = this.w / 2;
    this.tabs.forEach((t, i) => {
      t.btn.resize(half - 4, TAB_H - 4).setPos(i === 0 ? 2 : half + 2, HEADER_H);
      t.btn.setFill(t.id === this.category ? COLORS.btnActive : COLORS.btn);
    });
    const cw = Math.floor((this.w - 4) / this.scopeBtns.length);
    this.scopeBtns.forEach((b, i) => {
      b.btn.resize(cw - 4, SCOPE_H - 4).setPos(4 + i * cw, HEADER_H + TAB_H + 1);
      b.btn.setFill(b.id === this.scope ? COLORS.btnActive : COLORS.btn);
      if (b.btn.setEnabled) b.btn.setEnabled(b.ready);
    });
    const c = this._cols();
    const cat = LEADERBOARD.categories.find((x) => x.id === this.category);
    const y = HEADER_H + TAB_H + SCOPE_H + 4;
    this.colHeads[0].setPosition(c.rank, y);
    this.colHeads[1].setPosition(c.name, y);
    this.colHeads[2].setPosition(c.league, y);
    this.colHeads[3].setText(cat ? cat.short : '').setOrigin(1, 0).setPosition(c.value, y);
  }

  _refreshSub() {
    const d = this._data();
    const cat = LEADERBOARD.categories.find((x) => x.id === this.category);
    if (this.state === 'loading' && !d) this.sub.setText('Sıralama yükleniyor…');
    else if (d) this.sub.setText(`${cat.hint}  •  ${fmtInt(d.total)} oyuncu`);
    else this.sub.setText(cat ? cat.hint : '');
  }

  _setScope(id) {
    const sc = LEADERBOARD_SCOPES.find((x) => x.id === id);
    if (!sc || !sc.ready || id === this.scope) return;
    this.scope = id;
    this.scroll = 0;
    this.vel = 0;
    this._load(this.category);
  }

  _setCategory(id) {
    if (id === this.category) return;
    this.category = id;
    this.scroll = 0;
    this.vel = 0;
    this._load(id);
  }

  // -------------------------------------------------------------------
  // ALT ŞERİT: KENDİ SIRAN (SABİT)
  // -------------------------------------------------------------------
  _buildFooter() {
    this.footBg = rect(this, 0, 0, this.w, FOOT_H, THEME.goldDeep, 1, 20, THEME.gold);
    this.footBg.setInteractive();
    this.footTag = text(this, 0, 0, 'BEN', 10, PAL_CSS.gold, true, 22);
    this.footRank = text(this, 0, 0, '-', 18, PAL_CSS.gold, true, 22);
    this.footName = text(this, 0, 0, '', 14, THEME_CSS.text, true, 22);
    this.footLeague = text(this, 0, 0, '', 12, THEME_CSS.textSoft, true, 22);
    this.footValue = text(this, 0, 0, '', 15, PAL_CSS.gold, true, 22).setOrigin(1, 0);
    this.footNote = text(this, 0, 0, '', 12, THEME_CSS.textSoft, false, 22);
  }

  _entryLeague(e) {
    if (this.category === 'lp') return getRankedInfo(e.lp).label;
    return `${MILITARY_RANKS[Math.max(0, Math.min(MILITARY_RANKS.length - 1, e.rankIndex || 0))]}  •  Sv ${(e.rankIndex || 0) + 1}`;
  }

  _entryValue(e) {
    return this.category === 'lp' ? `${fmtInt(e.lp)} LP` : `${fmtInt(e.xp)} XP`;
  }

  _refreshFooter() {
    const c = this._cols();
    const y = this.h - FOOT_H;
    this.footBg.setPosition(0, y).setSize(this.w, FOOT_H);
    if (this.footBg.input && this.footBg.input.hitArea) this.footBg.input.hitArea.setSize(this.w, FOOT_H);
    this.footTag.setPosition(c.left + 10, y + 5);
    this.footRank.setPosition(c.left + 10, y + 18);
    this.footName.setPosition(c.name, y + 6);
    this.footLeague.setPosition(c.league, y + 8);
    this.footValue.setPosition(c.value, y + 7);
    this.footNote.setPosition(c.name, y + 26);

    const d = this._data();
    const me = d && d.me ? d.me : null;
    const myName = this.world.profile.name || (me && me.name) || 'Komutan';
    this.footName.setText(myName);
    if (!me) {
      this.footRank.setText('-');
      this.footLeague.setText('');
      this.footValue.setText('');
      this.footNote.setText(this.state === 'loading' ? 'Sıralama yükleniyor…' : 'Sıralama alınamadı.');
      return;
    }
    if (me.listed && me.rank) {
      this.footRank.setText(`#${fmtInt(me.rank)}`);
      this.footLeague.setText(this._entryLeague(me));
      this.footValue.setText(this._entryValue(me));
      this.footNote.setText(me.rank <= LEADERBOARD.size ? 'En İyi 100 içinde' : `${fmtInt(d.total)} oyuncu arasında`);
    } else {
      this.footRank.setText('-');
      this.footLeague.setText('');
      this.footValue.setText('');
      this.footNote.setText(
        this.category === 'lp'
          ? 'Sıralamada yer alınmıyor: listeye girmek için bir Dereceli maç oynanmalı.'
          : 'Sıralamada yer alınmıyor: listeye girmek için bir maç oynanıp XP kazanılmalı.'
      );
    }
  }

  // -------------------------------------------------------------------
  // LİSTE
  // -------------------------------------------------------------------
  _add(obj) {
    this.content.add(obj);
    return obj;
  }

  _rebuild() {
    this.content.removeAll(true);
    this._hits = [];
    this._layoutHeader();
    this._refreshSub();
    const c = this._cols();
    const d = this._data();
    let y = 4;
    if (!d) {
      const msg = this.state === 'loading'
        ? 'Sıralama yükleniyor…'
        : this.errorReason === 'rate_limited'
          ? 'Çok sık istek yapıldı, birkaç saniye sonra tekrar denenmeli.'
          : 'Sıralama alınamadı. Bağlantı kontrol edilip ekran yeniden açılmalı.';
      this._add(text(this, c.left + 8, y + 16, msg, 14, THEME_CSS.textSoft, false, 6));
      y += 56;
    } else if (d.entries.length === 0) {
      this._add(text(this, c.left + 8, y + 16, 'Sıralamada kayıt yok.', 14, THEME_CSS.textSoft, false, 6));
      y += 56;
    } else {
      const myRank = d.me && d.me.listed ? d.me.rank : null;
      let start = 0;
      if (d.entries.length >= 3) { y = this._podium(d.entries, c, y, myRank); start = 3; }
      d.entries.slice(start).forEach((e, k) => {
        const i = start + k;
        this._row(e, c, y + k * ROW_H, i, myRank !== null && e.rank === myRank);
      });
      y += (d.entries.length - start) * ROW_H;
    }
    if (d && d.noClan) this._add(text(this, c.left + 8, y + 12, 'Bir klana girince klan sıralaması burada görünür (SOSYAL > KLAN).', 13, THEME_CSS.textSoft, false, 6));
    if (d && d.scope === 'friends' && d.entries.length <= 1) this._add(text(this, c.left + 8, y + 12, 'Arkadaş yok. SOSYAL ekranından arkadaş eklenebilir.', 13, THEME_CSS.textSoft, false, 6));
    if (d && d.noCountry) this._add(text(this, c.left + 8, y + 12, 'ÜLKEM için Kimlik sekmesinden bir ülke bayrağı kuşan.', 13, THEME_CSS.textSoft, false, 6));
    this._contentH = y + 8;
    this._refreshFooter();
    this._applyScroll();
  }

  /** İlk 3: küçük kürsü (2. - 1. - 3.), mat madalya çerçeveleri. Taç / parlama yok. */
  _podium(entries, c, y, myRank) {
    const order = podiumOrder(entries);
    const gap = 6;
    const bw = Math.floor((c.total - gap * 2) / 3);
    order.forEach((o, k) => {
      const e = o.entry;
      const m = MEDAL[medalOf(e.rank)];
      const x = c.left + k * (bw + gap);
      const top = y + (o.big ? 0 : 8);
      const h = PODIUM_H - (o.big ? 0 : 8);
      const mine = myRank !== null && e.rank === myRank;
      this._add(rect(this, x, top, bw, h, mine ? THEME.goldDeep : m.fill, 1, 5, m.edge));
      this._add(text(this, x + bw / 2, top + 14, `${e.rank}`, o.big ? 20 : 17, m.css, true, 6).setOrigin(0.5));
      const gl = flagGlyph(e.flag);
      const nm = text(this, x + bw / 2, top + 34, `${gl ? `[${gl}] ` : ''}${e.name}`, 12, THEME_CSS.text, true, 6).setOrigin(0.5);
      if (nm.width > bw - 8) nm.setScale(Math.max(0.6, (bw - 8) / nm.width));
      this._add(nm);
      this._add(text(this, x + bw / 2, top + h - 12, this._entryValue(e), 11, m.css, true, 6).setOrigin(0.5));
      this._hits.push({ x, y: top, w: bw, h, pid: e.pid });
    });
    return y + PODIUM_H + 6;
  }

  _row(e, c, y, i, mine) {
    this._hits.push({ x: c.left, y, w: c.total, h: ROW_H - 2, pid: e.pid });
    const medal = medalOf(e.rank);
    const m = medal ? MEDAL[medal] : null;
    const fill = mine ? THEME.goldDeep : m ? m.fill : i % 2 ? THEME.panel : THEME.card;
    const edge = mine ? THEME.gold : m ? m.edge : THEME.line;
    this._add(rect(this, c.left, y, c.total, ROW_H - 2, fill, 1, 5, mine || m ? edge : null));
    if (m) this._add(rect(this, c.left, y, 4, ROW_H - 2, m.edge, 1, 6)); // madalya şeridi
    const rankColor = m ? m.css : mine ? PAL_CSS.gold : THEME_CSS.textSoft;
    this._add(text(this, c.rank, y + (ROW_H - 2) / 2, `${e.rank}`, m ? 17 : 14, rankColor, true, 6).setOrigin(0, 0.5));
    const glyph = flagGlyph(e.flag);
    const name = `${glyph ? `[${glyph}] ` : ''}${e.name}`;
    this._add(text(this, c.name, y + (ROW_H - 2) / 2, name, 14, mine ? PAL_CSS.gold : m ? m.css : THEME_CSS.text, true, 6).setOrigin(0, 0.5));
    this._add(text(this, c.league, y + (ROW_H - 2) / 2, this._entryLeague(e), 12, THEME_CSS.textSoft, true, 6).setOrigin(0, 0.5));
    this._add(text(this, c.value, y + (ROW_H - 2) / 2, this._entryValue(e), 14, mine ? PAL_CSS.gold : THEME_CSS.text, true, 6).setOrigin(1, 0.5));
  }

  // -------------------------------------------------------------------
  // KAYDIRMA
  // -------------------------------------------------------------------
  _viewH() { return Math.max(60, this.h - this._top() - FOOT_H); }

  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
  }

  _onDown(pointer, over) {
    if (over && over.length > 0) return;
    if (pointer.y < this._top() || pointer.y > this.h - FOOT_H) return;
    this._drag = { id: pointer.id, lastY: pointer.y, startY: pointer.y, moved: false };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    if (Math.abs(pointer.y - d.startY) > 8) d.moved = true;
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
    if (!d.moved) this._tapRow(pointer.x, pointer.y);
  }

  /** Satıra dokun: o oyuncunun herkese açık kartı. */
  async _tapRow(px, py) {
    if (this._card) return;
    const ly = py - this._top() + this.scroll;
    const h = this._hits.find((q) => px >= q.x && px <= q.x + q.w && ly >= q.y && ly <= q.y + q.h);
    if (!h || !h.pid) return;
    let res = null;
    try { res = await this.world.fetchPlayer(h.pid); } catch (_) { res = null; }
    if (!res || !res.ok) { this.toasts.show('Oyuncu kartı alınamadı.', 'info'); return; }
    this._card = openPlayerCard(this, res.card, () => { this._card = null; }, this.audio, (action, card) => runPlayerAction({ scene: this, world: this.world, modal: this.modal, toasts: this.toasts, audio: this.audio }, card, action));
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
    this.toasts.update(time, this.w / 2, this.h - FOOT_H - 8);
  }
}
