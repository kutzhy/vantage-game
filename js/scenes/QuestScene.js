// =====================================================================
// VANTAGE: World PvP - js/scenes/QuestScene.js
// GÖREVLER ekranı (Revizyon 23, 2. Aşama).
//
//   İKİ SEKME:
//     GÜNLÜK GÖREVLER : her gün Türkiye gece yarısı yenilenen 3 görev (KOLAY / ORTA / ZOR).
//     BAŞARIMLAR      : kalıcı hedefler; ödül tek seferlik Jeton + (bazılarında) özel kozmetik.
//
//   Sayaçlar SUNUCUDA tutulur; bu sahne yalnızca gösterir ve "TOPLA" isteğini yollar
//   (world.claimQuest / world.claimAchievement). Ödülü sunucu doğrular, çift toplama olmaz.
//   İlerleme hesabı js/data/quests.js'tedir (sunucu ile ortak).
//
//   Kaydırma: parmakla sürükle (atalet var). Kısa dokunuş: TOPLA. Başlık ve sekmeler opaktır ve
//   listenin üstünde durur; kartlar altlarından kayar. Dokunuş eşleştirmesi elle yapılır
//   (mağaza sahnesiyle aynı yöntem).
// =====================================================================
import Phaser from 'phaser';
import { TOUCH, applySafeViewport } from '../ui/Layout.js';
import { dayKey, msUntilDayEnd } from '../config.js';
import {
  QUEST_TIERS, QUEST_DAILY_TOTAL, QUEST_RULES, ACHIEVEMENT_TOKEN_TOTAL,
  questStates, achievementStates, claimableCount, fmtCount,
} from '../data/quests.js';
import { getCosmetic, COSMETIC_TYPES } from '../data/cosmetics.js';
import { formatCountdown } from '../data/deals.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { TR } from '../i18n/tr.js';
import { COLORS, text, rect, button, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { makeIcon } from '../ui/Icons.js';
import { Haptics } from '../utils/Haptics.js';
import { fadeIn } from '../utils/Transitions.js';
import { EconomyFx } from '../ui/EconomyFx.js';
import { ACH_CATEGORIES, achDisplay, filterAch, newlyUnlocked, showAchBanner } from '../ui/SocialUi.js';
import { breathAlpha } from '../ui/StoreUi.js';
import { runtime } from '../ui/UiRuntime.js';

const HEADER_H = 50;
const TAB_H = 38;
const PAD = 12;
const GAP = 8;
const MAX_W = 920;
const QUEST_H = 88;
const ACH_H = 104;
const CLAIM_FILL = 0x1f2410; // toplanabilir kart dolgusu (koyu zeytin)
const TIER_FILL = Object.freeze({ easy: THEME.greenDeep, medium: THEME.goldDeep, hard: THEME.redDeep });

export class QuestScene extends Phaser.Scene {
  constructor() {
    super({ key: 'QuestScene' });
  }

  /** Şimdiki zaman (ms). Testlerde ezilebilir. */
  nowMs() { return Date.now(); }

  // -------------------------------------------------------------------
  // OLUŞTURMA
  // -------------------------------------------------------------------
  create(data) {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this.tab = data && data.tab === 'ach' ? 'ach' : 'quests';
    this.scroll = 0;
    this.vel = 0;
    this.achCat = 'all';
    this._drag = null;
    this._hits = [];
    this._breathers = [];
    this._busy = false;
    this._unsubs = [];
    this._contentH = 0;
    this._lastTick = -1e9;
    this._lastRefresh = -1e9;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.econ = new EconomyFx(this, { audio: this.audio, depth: 60 }); // Revizyon 64: ödül yazıları / başarım bandı

    this.content = this.add.container(0, this._top()).setDepth(5);

    this._buildHeader();
    this._rebuild();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._watchUnlocks(); // taban çizgisi
    this._unsubs.push(this.world.on('profile', () => { this._rebuild(); this._watchUnlocks(); }));
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    if (this.toasts) this.toasts.destroy();
    if (this.econ) this.econ.destroy();
  }

  // -------------------------------------------------------------------
  // BAŞLIK + SEKMELER
  // -------------------------------------------------------------------
  _top() { return HEADER_H + TAB_H; }

  _buildHeader() {
    buildHeaderBar(this, { section: 'quests', title: 'GÖREVLER', height: this._top() });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);
    this.balance = text(this, 0, 0, '', 18, THEME_CSS.iceSoft, true, 22).setOrigin(1, 0);
    this.balanceIc = makeIcon(this, 'token', 0, 0, 20, THEME.ice).setDepth(22);

    this.tabQuests = button(this, 'GÜNLÜK GÖREVLER', 100, TAB_H - 4, () => this._setTab('quests'), {
      depth: 22, size: 12, audio: this.audio,
    });
    this.tabAch = button(this, 'BAŞARIMLAR', 100, TAB_H - 4, () => this._setTab('ach'), {
      depth: 22, size: 12, audio: this.audio,
    });
    this._layoutHeader();
  }

  _layoutHeader() {
    layoutHeaderBar(this, this._top());
    this.sub.setPosition(104, 32);
    this.balance.setPosition(this.w - 12, 12);
    const bw = this.balance.width || 80;
    this.balanceIc.setPosition(this.balance.x - bw - 16, this.balance.y + (this.balance.height || 22) / 2);

    const half = this.w / 2;
    this.tabQuests.resize(half - 4, TAB_H - 4).setPos(2, HEADER_H);
    this.tabAch.resize(half - 4, TAB_H - 4).setPos(half + 2, HEADER_H);
    this.tabQuests.setFill(this.tab === 'quests' ? COLORS.btnActive : COLORS.btn);
    this.tabAch.setFill(this.tab === 'ach' ? COLORS.btnActive : COLORS.btn);
  }

  _refreshHeader() {
    const p = this.world.profile;
    const c = claimableCount(p.progress, p);
    this.tabQuests.setLabel(c.quests > 0 ? `GÜNLÜK GÖREVLER  (${c.quests})` : 'GÜNLÜK GÖREVLER');
    this.tabAch.setLabel(c.achievements > 0 ? `BAŞARIMLAR  (${c.achievements})` : 'BAŞARIMLAR');
    this.balance.setText(`JETON  ${formatNumber(p.tokens)}`);
    const bw = this.balance.width || 80;
    this.balanceIc.setPosition(this.balance.x - bw - 16, this.balance.y + (this.balance.height || 22) / 2);
    this._refreshSub(this.nowMs());
  }

  _refreshSub(now) {
    if (this.tab === 'quests') {
      this.sub.setText(`Yenilenmesine ${formatCountdown(msUntilDayEnd(now))}  •  Türkiye saati`);
    } else {
      this.sub.setText(`Tek seferlik toplam ödül: ${fmtCount(ACHIEVEMENT_TOKEN_TOTAL)} Jeton + özel kozmetikler`);
    }
  }

  _setTab(id) {
    if (this.tab === id) return;
    this.tab = id;
    this.scroll = 0;
    this.vel = 0;
    this._rebuild();
  }

  // -------------------------------------------------------------------
  // İÇERİK
  // -------------------------------------------------------------------
  _add(obj) {
    this.content.add(obj);
    return obj;
  }

  _rebuild() {
    this.content.removeAll(true);
    this._hits = [];
    this._breathers = [];
    const p = this.world.profile;
    const y = this.tab === 'quests' ? this._buildQuests(p) : this._buildAch(p);
    this._contentH = y + 16;
    this._layoutHeader();
    this._refreshHeader();
    this._applyScroll();
  }

  _colLayout() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    const cols = this.tab === 'ach' && total >= 640 ? 2 : 1;
    const cw = Math.floor((total - GAP * (cols - 1)) / cols);
    const left = Math.round((this.w - total) / 2);
    return { total, cols, cw, left };
  }

  /** Bilgi satırı (kartların üstünde). Dönen: bir sonraki y. */
  _note(str, y, left, width) {
    const t = this._add(text(this, left, y, str, 11, THEME_CSS.textDim, false, 5));
    t.setWordWrapWidth(width);
    return y + (t.height || 14) + 6;
  }

  _buildQuests(p) {
    const { total, cw, left } = this._colLayout();
    let y = GAP;
    y = this._note(
      `Bugünkü toplam ödül: ${QUEST_DAILY_TOTAL.tokens} Jeton + ${QUEST_DAILY_TOTAL.xp} XP. ` +
      `Görevler yalnızca en az ${Math.round(QUEST_RULES.minAliveSeconds / 60)} dakika hayatta kaldığın ve aktif oynadığın maçlarda ilerler.`,
      y, left, total
    );
    const states = questStates(p.progress);
    if (states.length === 0) {
      this._add(text(this, left, y + 10, 'Görevler sunucudan alınıyor… Bağlantı kontrol edilmeli.', 14, THEME_CSS.textSoft, false, 5));
      return y + 40;
    }
    for (const st of states) {
      this._questCard(st, left, y, cw);
      y += QUEST_H + GAP;
    }
    return y;
  }

  _buildAch(p) {
    const { total, cols, cw, left } = this._colLayout();
    let y = GAP;
    y = this._note(
      'Başarımlar kalıcıdır. Tamamlananları TOPLA ile al: Jeton hemen eklenir, özel kozmetik kimlik / harita sekmelerinde açılır.',
      y, left, total
    );
    const allStates = achievementStates(p.progress, p);
    // Kategori sekmeleri (TÜMÜ / MAÇ / SAVAŞ / İNŞA / RÜTBE)
    const chipW = Math.floor((total - GAP * (ACH_CATEGORIES.length - 1)) / ACH_CATEGORIES.length);
    ACH_CATEGORIES.forEach((c, i) => {
      const cx = left + i * (chipW + GAP);
      const on = c.id === this.achCat;
      this._add(rect(this, cx, y, chipW, 28, on ? COLORS.btnActive : THEME.btn, 1, 5, on ? THEME.gold : null));
      this._add(text(this, cx + chipW / 2, y + 14, c.label, 11, on ? THEME_CSS.text : THEME_CSS.textDim, true, 6).setOrigin(0.5));
      this._hits.push({ x: cx, y, w: chipW, h: 28, fn: () => { this.achCat = c.id; this.scroll = 0; this._rebuild(); } });
    });
    y += 28 + GAP;
    const states = filterAch(allStates, this.achCat);
    // Önce toplanmayı bekleyenler, sonra devam edenler, en sonda alınmışlar (yerleşik sırayı korur)
    const rank = (s) => (s.done && !s.claimed ? 0 : s.claimed ? 2 : 1);
    const sorted = states.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((o) => o.s);
    sorted.forEach((st, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      this._achCard(st, left + col * (cw + GAP), y + row * (ACH_H + GAP), cw);
    });
    return y + Math.ceil(sorted.length / cols) * (ACH_H + GAP);
  }

  _cardBase(x, y, w, h, st) {
    const claimable = st.done && !st.claimed;
    const fill = claimable ? CLAIM_FILL : THEME.card;
    const stroke = claimable ? THEME.gold : THEME.line;
    this._add(rect(this, x, y, w, h, fill, st.claimed ? 0.65 : 1, 5, stroke));
    if (claimable) {
      // Revizyon 67: tamamlanan görev: altın çerçeve + ≤0,3 Hz ton nefesi (Hareketi azalt'ta sabit)
      this._breathers.push(this._add(rect(this, x - 1, y - 1, w + 2, h + 2, 0x000000, 0, 8, THEME.gold)));
    }
    return claimable;
  }

  _progressBar(x, y, w, ratio, color) {
    this._add(rect(this, x, y, w, 10, COLORS.bar, 1, 5));
    if (ratio > 0) this._add(rect(this, x, y, Math.max(2, Math.round(w * ratio)), 10, color, 1, 6));
  }

  /** Sağ taraftaki durum kutusu: TOPLA (dokunulur) / ALINDI / yüzde. */
  _claimBox(x, y, w, h, st, onClaim) {
    const claimable = st.done && !st.claimed;
    const fill = claimable ? COLORS.btnGood : THEME.btn;
    this._add(rect(this, x, y, w, h, fill, st.claimed ? 0.5 : 1, 6, claimable ? THEME.green : null));
    const label = st.claimed ? 'ALINDI' : claimable ? 'TOPLA' : `%${Math.floor(st.ratio * 100)}`;
    const color = claimable ? THEME_CSS.text : st.claimed ? THEME_CSS.greenSoft : THEME_CSS.textDim;
    const t = this._add(text(this, x + w / 2, y + h / 2, label, claimable ? 16 : 14, color, true, 7).setOrigin(0.5));
    t.setAlpha(st.claimed ? 0.85 : 1);
    if (claimable) this._hits.push({ x, y, w, h, fn: onClaim, id: st.quest ? st.quest.id : st.ach.id });
  }

  _questCard(st, x, y, w) {
    const q = st.quest;
    const claimable = this._cardBase(x, y, w, QUEST_H, st);
    const tier = QUEST_TIERS[q.tier];
    // Zorluk renk şeridi (sol kenar) + etiketi
    this._add(rect(this, x, y, 4, QUEST_H, TIER_FILL[q.tier], st.claimed ? 0.6 : 1, 7));
    this._add(rect(this, x + 10, y + 9, 56, 18, TIER_FILL[q.tier], 1, 6));
    this._add(text(this, x + 38, y + 18, tier.label, 10, THEME_CSS.text, true, 7).setOrigin(0.5));
    // Görev metni
    this._add(text(this, x + 10, y + 30, q.text, 17, st.claimed ? THEME_CSS.textDim : THEME_CSS.text, true, 6));
    // İlerleme çubuğu + sayaç + ödül
    const boxW = 104;
    const barW = Math.max(60, w - boxW - 40);
    this._progressBar(x + 10, y + 58, barW, st.ratio, claimable || st.claimed ? THEME.green : THEME.gold);
    const shown = Math.min(st.value, q.target);
    this._add(text(this, x + 10 + barW, y + 70, `${fmtCount(shown)} / ${fmtCount(q.target)}`, 11, THEME_CSS.textSoft, false, 6).setOrigin(1, 0));
    this._add(text(this, x + 10, y + 70, `ÖDÜL: +${q.tokens} Jeton   +${q.xp} XP`, 11, THEME_CSS.goldSoft, true, 6));
    this._claimBox(x + w - boxW - 10, y + (QUEST_H - 44) / 2, boxW, 44, st, () => this._claim('quest', q.id));
  }

  _achCard(st, x, y, w) {
    const a = st.ach;
    const claimable = this._cardBase(x, y, w, ACH_H, st);
    const boxW = 88;
    const textW = w - boxW - 36;
    const disp = achDisplay(st);
    this._add(text(this, x + 10, y + 8, disp.name, 15, st.claimed || disp.hidden ? THEME_CSS.textDim : THEME_CSS.text, true, 6));
    const desc = this._add(text(this, x + 10, y + 28, disp.desc, 11, THEME_CSS.textSoft, false, 6));
    desc.setWordWrapWidth(textW);
    this._progressBar(x + 10, y + 64, textW, st.ratio, claimable || st.claimed ? THEME.green : THEME.gold);
    const shown = Math.min(st.value, a.target);
    this._add(text(this, x + 10 + textW, y + 76, `${fmtCount(shown)} / ${fmtCount(a.target)}`, 10, THEME_CSS.textSoft, false, 6).setOrigin(1, 0));
    // Ödül satırı: Jeton + kozmetik
    let reward = `+${a.tokens} Jeton`;
    const cos = a.cosmetic ? getCosmetic(a.cosmetic) : null;
    if (cos) reward += `  •  ${COSMETIC_TYPES[cos.type].short}: ${cos.name}`;
    const rt = this._add(text(this, x + 10, y + 76, reward, 10, THEME_CSS.goldSoft, true, 6));
    rt.setWordWrapWidth(Math.max(60, textW - 70));
    this._claimBox(x + w - boxW - 10, y + (ACH_H - 40) / 2, boxW, 40, st, () => this._claim('achievement', a.id));
  }

  // -------------------------------------------------------------------
  // ÖDÜL TOPLAMA (sunucu doğrular)
  // -------------------------------------------------------------------
  async _claim(kind, id) {
    if (this._busy) return;
    this._busy = true;
    try {
      const res = kind === 'quest' ? await this.world.claimQuest(id) : await this.world.claimAchievement(id);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        Haptics.impact('medium', 80);
        this._claimFx(kind, id, res);
        const parts = [];
        if (res.tokens > 0) parts.push(`+${res.tokens} Jeton`);
        if (res.xp > 0) parts.push(`+${res.xp} XP`);
        if (res.gifts && res.gifts.total > 0) parts.push(`Seviye hediyesi +${res.gifts.total}`);
        const cos = res.cosmetic ? getCosmetic(res.cosmetic) : null;
        if (cos) parts.push(`${cos.name} açıldı`);
        this.toasts.show(parts.join('  •  ') || 'Ödül toplandı.', 'good');
      } else {
        this.toasts.show(TR.reasons[res && res.reason] || TR.reasons.offline, 'warn');
      }
    } catch (_) {
      this.toasts.show(TR.reasons.offline, 'warn');
    } finally {
      this._busy = false;
      this._rebuild();
    }
  }

  /**
   * Revizyon 64: ödül toplama geri bildirimi (B): düğmeden ödül yazıları kendi renginde süzülür (Jeton buz mavisi, XP yeşil);
   * başarımda ayrıca üstten inen "BAŞARIM TAMAMLANDI" bandı + madalya sıçraması.
   */
  _claimFx(kind, id, res) {
    if (!this.econ) return;
    const hit = (this._hits || []).find((h) => h.id === id);
    const x = hit ? hit.x + hit.w / 2 : this.w / 2;
    const y = hit ? hit.y : this.h / 2;
    let dy = 0;
    if (res.tokens > 0) { this.econ.gain(x, y - dy, `+${res.tokens} JETON`, 'token'); dy += 20; }
    if (res.xp > 0) { this.econ.gain(x, y - dy, `+${res.xp} XP`, 'xp'); dy += 20; }
    if (kind === 'achievement') {
      this.econ.banner({ x: this.w / 2, y: 76, title: 'BAŞARIM TAMAMLANDI', sub: res.tokens > 0 ? `+${res.tokens} JETON` : '', ink: 0xdcb26a, holdMs: 1800 });
    }
  }

  // -------------------------------------------------------------------
  // KAYDIRMA + DOKUNUŞ
  // -------------------------------------------------------------------
  _viewH() { return Math.max(60, this.h - this._top()); }

  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
  }

  _onDown(pointer, over) {
    if (over && over.length > 0) return; // başlık / sekme
    if (this._busy) return;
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

  _tap(px, py) {
    const ly = py - this._top() + this.scroll; // içerik koordinatı
    for (const h of this._hits) {
      if (px >= h.x && px <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) {
        h.fn();
        return;
      }
    }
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

  /** Yeni açılan başarım için mat bant (ilk çağrı yalnızca taban çizgisini kurar). */
  _watchUnlocks() {
    const p = this.world.profile;
    const fresh = newlyUnlocked(achievementStates(p.progress, p));
    if (fresh.length) showAchBanner(this, fresh, this.audio);
  }

  update(time, delta) {
    if (this._breathers.length) {
      const a = breathAlpha(time, runtime.reduceMotion);
      this._breathers = this._breathers.filter((b) => b && b.active !== false);
      for (const b of this._breathers) b.setAlpha(a);
    }
    // Atalet
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    // Yarım saniyede bir: geri sayım + gece yarısı geçtiyse sunucudan yeni görevleri iste
    if (time - this._lastTick >= 500) {
      this._lastTick = time;
      const now = this.nowMs();
      this._refreshSub(now);
      const day = this.world.profile.progress && this.world.profile.progress.day;
      if (day && day !== dayKey(now) && time - this._lastRefresh > 15000) {
        this._lastRefresh = time;
        this.network.refreshAccount();
      }
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
