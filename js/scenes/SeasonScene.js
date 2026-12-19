// =====================================================================
// VANTAGE: World PvP - js/scenes/SeasonScene.js
// SEZON ekranı (Revizyon 25, 4. Aşama; Revizyon 32: ücretli hat; Revizyon 35: ÇEYREK SEZON + ELİT / KOMUTA + KADEMEYİ ATLAMA).
//
//   ÜST (sabit)  : sezon adı, kalan süre / başlamasına kalan süre, kademe (örn. 12 / 60), Pas XP çubuğu,
//                  "TÜMÜNÜ TOPLA", bilet düğmesi (BİLET AL -> Elit; Elit sahibine KOMUTA'YA GEÇ; Komuta sahibine "AKTİF" etiketi),
//                  "KADEMEYİ ATLA" (Jeton -> Pas XP), "BİLGİ".
//   HAT (yatay)  : Battle Pass düzeni. Üstte ÜCRETSİZ hat, ortada kademe numarası + ilerleme çizgisi,
//                  altta BİLET hattı: ELİT ya da KOMUTA (sol sütundaki iki etiket arasında geçiş; biri açıkken diğeri gizlenir,
//                  böylece düşük ekranlarda satır sayısı iki kalır). 60 kademe, parmakla yatay kaydırılır.
//                  Sol sütun sabittir.
//   PERFORMANS   : yalnızca ekranda görünen kademe sütunları (+1 pay) oluşturulur; kaydırdıkça eklenir / silinir.
//   ÖN SEZON     : sezon başlamadıysa hat önizlenir, geri sayım gösterilir, Pas XP'si birikmez; bilet alınabilir,
//                  Kademe Atlatma yapılamaz.
//
//   TAKVİM ve tüm durum SUNUCUDAN gelir (world.getSeason(): startsAt / endsAt / started / pass ...).
//   Bu sahne takvim HESAPLAMAZ. Toplama, bilet ve atlatma yalnızca istek yollar; sunucu doğrular ve fiyatı belirler.
//   Kaydırma / dokunuş ayrımı: TOUCH.tapSlop (10 px) üstü hareket = kaydırma, altı = dokunuş.
// =====================================================================
import Phaser from 'phaser';
import { TOUCH, applySafeViewport } from '../ui/Layout.js';
import { DAY_RESET } from '../config.js';
import {
  SEASON_RULES, SEASON_PREMIUM, tierStates, seasonProgress, seasonClaimableCount, trackSummary, passRank, passUpgradePrice, viewPass,
} from '../data/season.js';
import { getCosmetic, COSMETIC_TYPES, COSMETIC_RARITY } from '../data/cosmetics.js';
import { getFlag, drawFlag, RARITY } from '../data/flags.js';
import { fmtCount } from '../data/quests.js';
import { formatCountdown } from '../data/deals.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { TR } from '../i18n/tr.js';
import {
  COLORS, text, title as title_, rect, button, fitText, ToastManager, dimOff,
} from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar, SECTIONS } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { makeIcon } from '../ui/Icons.js';
import { plate, PAL } from '../ui/Plates.js';
import { Haptics } from '../utils/Haptics.js';
import { breathAlpha } from '../ui/StoreUi.js';
import { seasonEndLines } from '../ui/SocialUi.js';
import { Stamp } from '../ui/Stamp.js';
import { makeEmblemGlyph, emblemInk } from '../ui/EmblemIcons.js';
import { runtime } from '../ui/UiRuntime.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';

const HEADER_H = 50;
const SUM_H = 86;
const SUM_H_COMPACT = 72;   // alçak ekran (< 340 px): özet bölümü daha az yer kaplar, bilet açıklaması BİLGİ / bilet penceresine kalır
const COMPACT_BELOW = 340;
const PAD = 12;
const GAP = 8;
const LABEL_W = 62;          // sol sabit etiket sütunu
const STRIP_H = 24;          // kademe numarası + ilerleme şeridi
const ROW_PAD = 6;
const MIN_CARD_W = 88;
const MAX_CARD_W = 118;
const MIN_CARD_H = 76;
const MAX_CARD_H = 124;
const CLAIM_FILL = 0x1f2410; // toplanabilir kart dolgusu (koyu zeytin)
const PASS_FILL = 0x1d1a10;  // bilet hattı kart dolgusu (koyu kehribar)
const PASS_COLOR = 0xc28b35; // Elit hattı vurgu rengi (mat kehribar)
const CMD_FILL = 0x241414;   // Komuta hattı kart dolgusu (koyu bordo)
const CMD_COLOR = 0xa8483a;  // Komuta hattı vurgu rengi (mat kızıl)

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Kalan süre: "24 gün 5 saat" / "5 saat 30 dk". */
export function formatSeasonLeft(ms) {
  const day = 86400e3;
  const d = Math.floor(ms / day);
  if (d > 0) return `${d} gün ${Math.floor((ms % day) / 3600e3)} sa`;
  return formatCountdown(ms);
}

/** Sunucunun verdiği an (ms) için Türkiye saatiyle tarih: "1 Ocak 2027". (Takvim hesabı değil, yalnızca biçimleme.) */
export function formatSeasonDate(ms) {
  const d = new Date(ms + DAY_RESET.utcOffsetMinutes * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Hat yerleşimi (saf fonksiyon; testlerde ekran boyutu matrisiyle denenir).
 * Yerleşim (içerik koordinatı, üstten): ücretsiz kart sırası, kademe şeridi, bilet kart sırası.
 * @param {number} w ekran genişliği  @param {number} h ekran yüksekliği  @param {boolean} hasPass bilet hattı var mı
 */
export function seasonTop(h) { return HEADER_H + (h < COMPACT_BELOW ? SUM_H_COMPACT : SUM_H); }

export function seasonLayout(w, h, hasPass) {
  const compact = h < COMPACT_BELOW;
  const top = seasonTop(h);
  const viewH = Math.max(60, h - top);
  const x0 = PAD + LABEL_W + 4;                 // kaydırılan alanın sol sınırı (ekran x)
  const viewW = Math.max(120, w - x0);          // sağ kenara taşan kart kaydırılabilirliği gösterir
  const rows = hasPass ? 2 : 1;
  const cardH = Phaser.Math.Clamp(Math.floor((viewH - STRIP_H - ROW_PAD * (rows + 1)) / rows), MIN_CARD_H, MAX_CARD_H);
  const cardW = Phaser.Math.Clamp(Math.round(viewW / 4.6) - GAP, MIN_CARD_W, MAX_CARD_W);
  const step = cardW + GAP;
  const freeY = ROW_PAD;
  const stripY = freeY + cardH + 3;
  const passY = stripY + STRIP_H + 3;
  const contentH = (hasPass ? passY + cardH : stripY + STRIP_H) + ROW_PAD;
  return { top, viewH, viewW, x0, cardW, cardH, step, freeY, stripY, passY, contentH, hasPass, compact };
}

/** Kaydırma konumuna göre görünen kademe aralığı (1 tabanlı, uçlar dahil; her yanda 1 sütun pay). */
export function visibleTiers(scrollX, viewW, step, tiers) {
  const first = Math.floor(scrollX / step);       // ilk (kısmen) görünen sütunun 1 tabanlı numarası - 1 pay = 0
  const last = Math.floor((scrollX + viewW) / step) + 2;
  return [Math.max(1, first), Math.min(tiers, last)];
}

export class SeasonScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SeasonScene' });
  }

  /** Şimdiki zaman (ms). Testlerde ezilebilir. */
  nowMs() { return Date.now(); }

  // -------------------------------------------------------------------
  // OLUŞTURMA
  // -------------------------------------------------------------------
  create() {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this.scrollX = 0;
    this.vel = 0;
    this._drag = null;
    this._cols = new Map();     // kademe -> { objs, hits }
    this._fixed = [];           // sol sütun nesneleri (ekran koordinatı)
    this._fixedHits = [];
    this._todayHit = null;
    this._busy = false;
    this._modal = null;
    this._breathers = [];
    this._goal = null;
    this._snapped = true;
    this._unsubs = [];
    this._scrolled = false;
    this._lastTick = -1e9;
    this._lastRefresh = -1e9;
    this._states = [];
    this._prog = seasonProgress(0);
    this._L = seasonLayout(this.w, this.h, false);

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    this.content = this.add.container(0, 0).setDepth(5);

    this._buildHeader();
    this._rebuild();
    this._noteRollover();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._unsubs.push(this.world.on('profile', () => this._rebuild()));
    this._unsubs.push(this.world.on('live', () => this._rebuild())); // Revizyon B2c: bakım / bilgi durumu değişince SATIN AL düğmeleri güncellenir
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    this._closeModal();
    if (this.toasts) this.toasts.destroy();
  }

  /** Sezon değişince sunucunun otomatik topladığı geçen sezon ödüllerini (ücretsiz + ücretli hat) bir kez duyurur. */
  _noteRollover() {
    const p = this.world.getSeason().prev;
    if (!p || typeof p !== 'object') return;
    const count = (Number(p.tiers) || 0) + (Number(p.premiumTiers) || 0) + (Number(p.commandTiers) || 0);
    if (count <= 0) return;
    const tok = Number(p.tokens) > 0 ? ` (+${Math.floor(Number(p.tokens))} Jeton)` : '';
    this.toasts.show(`Geçen sezonun ${count} ödülü otomatik toplandı${tok}.`, 'info');
    this._seasonEndCard(p);
  }

  /** Sezon sonu özeti (Revizyon 68): mat "SEZON TAMAMLANDI" damgası + otomatik toplama satırı; oturumda bir kez. */
  _seasonEndCard(prev) {
    const seen = (globalThis.__vantageSeasonEndSeen = globalThis.__vantageSeasonEndSeen || new Set());
    if (seen.has(prev.n)) return;
    seen.add(prev.n);
    const lines = seasonEndLines(prev);
    const W = this.w; const H = this.h;
    const pw = Math.min(W - 16, 380); const ph = 150;
    const px = Math.round((W - pw) / 2); const py = Math.round((H - ph) / 2);
    const parts = [];
    const dim = rect(this, 0, 0, W, H, 0x000000, 0.6, 80); dim.setInteractive(); parts.push(dim);
    parts.push(rect(this, px, py, pw, ph, COLORS.panel, 1, 81, THEME.line));
    lines.slice(1).forEach((ln, i) => parts.push(text(this, px + pw / 2, py + 70 + i * 22, ln, 13, THEME_CSS.textSoft, true, 82).setOrigin(0.5)));
    const close = () => { parts.forEach((o) => o && o.destroy && o.destroy()); this._seasonCard = null; };
    const btn = button(this, 'KAPAT', pw - 28, 36, close, { depth: 83, size: 13, audio: this.audio });
    btn.setPos(px + 14, py + ph - 46);
    parts.push(btn.bg, btn.txt);
    try {
      if (!this._stamp) this._stamp = new Stamp(this, { depth: 82 });
      this._stamp.show({ x: W / 2, y: py + 34, title: lines[0], prestige: true, width: pw - 30 });
    } catch (e) { /* damga süs */ }
    this._seasonCard = { close, parts };
  }

  // -------------------------------------------------------------------
  // ÜST BÖLÜM (sabit)
  // -------------------------------------------------------------------
  _top() { return seasonTop(this.h); }

  _buildHeader() {
    buildHeaderBar(this, { section: 'season', title: SECTIONS.season.label, height: this._top() });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);
    this.balance = text(this, 0, 0, '', 18, THEME_CSS.iceSoft, true, 22).setOrigin(1, 0);
    this.balanceIc = makeIcon(this, 'token', 0, 0, 20, THEME.ice).setDepth(22);
    this.infoBtn = button(this, 'BİLGİ', 72, 34, () => this._openInfo(), { depth: 22, size: 13, audio: this.audio });

    // Özet bölümü
    this.seasonName = title_(this, 0, 0, '', 18, THEME_CSS.goldSoft, 22);
    this.tierText = text(this, 0, 0, '', 14, THEME_CSS.text, true, 22);
    this.xpText = text(this, 0, 0, '', 12, THEME_CSS.textSoft, false, 22).setOrigin(1, 0);
    this.barBg = rect(this, 0, 0, 100, 10, COLORS.bar, 1, 22);
    this.barFg = rect(this, 0, 0, 2, 10, THEME.gold, 1, 23);
    this.claimAll = button(this, 'HEPSİNİ TOPLA', 128, 36, () => this._claim('all'), {
      depth: 22, size: 12, fill: COLORS.btnGood, audio: this.audio,
    });
    this.ticketBtn = button(this, 'PASI AÇ', 168, 36, () => this._openTicket(), {
      depth: 22, size: 12, fill: THEME.gold, audio: this.audio,
    });
    this.ticketOwned = rect(this, 0, 0, 168, 36, COLORS.btnGood, 1, 22, THEME.green);
    this.ticketOwnedTxt = text(this, 0, 0, '', 12, THEME_CSS.greenSoft, true, 23).setOrigin(0.5);
    this.ticketInfo = text(this, 0, 0, '', 10, THEME_CSS.textDim, false, 22);
    this.skipBtn = button(this, 'KADEMEYİ ATLA', 128, 30, () => this._openSkip(), { depth: 22, size: 11, audio: this.audio });
    this._layoutHeader();
  }

  _layoutHeader() {
    const top = this._top();
    layoutHeaderBar(this, top);
    this.sub.setPosition(104, 32);
    this.balance.setPosition(this.w - 12, 12);
    const bw = this.balance.width || 80;
    const icX = this.balance.x - bw - 16;
    this.balanceIc.setPosition(icX, this.balance.y + (this.balance.height || 22) / 2);
    this.infoBtn.setPos(Math.max(104, icX - 18 - 72), 8);

    const y0 = HEADER_H;
    const claimW = 128;
    const ticketW = Math.min(180, Math.max(140, Math.floor(this.w * 0.26)));
    const claimX = this.w - claimW - PAD;
    const ticketX = claimX - GAP - ticketW;
    this.claimAll.resize(claimW, 36).setPos(claimX, y0 + 8);
    this.ticketBtn.resize(ticketW, 36).setPos(ticketX, y0 + 8);
    this.ticketOwned.setPosition(ticketX, y0 + 8).setSize(ticketW, 36);
    this.ticketOwnedTxt.setPosition(ticketX + ticketW / 2, y0 + 8 + 18);
    fitText(this.ticketOwnedTxt, ticketW - 10, 0.7);
    const cm = this._L.compact;
    this.skipBtn.resize(claimW, cm ? 26 : 30).setPos(claimX, y0 + (cm ? 44 : 48));
    this.ticketInfo.setPosition(ticketX, y0 + 50).setWordWrapWidth(ticketW);

    const left = PAD;
    const right = ticketX - PAD;
    const c = this._L.compact;
    this._barW = Math.max(80, right - left);
    this._nameMaxW = this._barW;
    this.seasonName.setPosition(left, y0 + (c ? 4 : 6));
    this.tierText.setPosition(left, y0 + (c ? 28 : 32));
    this.xpText.setPosition(right, y0 + (c ? 30 : 34));
    this.barBg.setPosition(left, y0 + (c ? 52 : 58)).setSize(this._barW, 10);
    this.barFg.setPosition(left, y0 + (c ? 52 : 58));
  }

  _refreshHeader() {
    const p = this.world.profile;
    const s = this.world.getSeason();
    const prog = seasonProgress(s.xp);
    this.balance.setText(`JETON  ${formatNumber(p.tokens)}`);
    const bw = this.balance.width || 80;
    const icX = this.balance.x - bw - 16;
    this.balanceIc.setPosition(icX, this.balance.y + (this.balance.height || 22) / 2);
    this.infoBtn.setPos(Math.max(104, icX - 18 - 72), 8);

    this.seasonName.setText(`SEZON ${s.n}: ${String(s.name).toLocaleUpperCase('tr-TR')}`);
    fitText(this.seasonName, this._nameMaxW || 200, 0.7);
    const wide = (this._barW || 0) >= 380; // dar ekranda toplam XP yalnızca BİLGİ penceresinde
    if (s.started === false) {
      this.tierText.setText('SEZON HENÜZ BAŞLAMADI');
      this.xpText.setText('');
    } else {
      this.tierText.setText(`KADEME ${prog.tier} / ${SEASON_RULES.tierCount}`);
      this.xpText.setText(prog.maxed
        ? (wide ? `Hat tamamlandı  •  toplam ${fmtCount(s.xp)} Pas XP` : 'Hat tamamlandı')
        : (wide ? `${fmtCount(prog.into)} / ${fmtCount(prog.need)} Pas XP  •  toplam ${fmtCount(s.xp)}` : `${fmtCount(prog.into)} / ${fmtCount(prog.need)} XP`));
    }
    this.barFg.setSize(prog.ratio > 0 ? Math.max(2, Math.round(this._barW * prog.ratio)) : 0, 10);
    this.barFg.setFillStyle(prog.maxed ? THEME.green : THEME.gold, 1);

    const n = seasonClaimableCount(s);
    // Revizyon 67: HEPSİNİ TOPLA yalnızca açılmış (ücretsiz + sahip olunan hat) ödüller; en az 2 ödül varken etkin. Kilitli ücretli hat atlanmaz, gri kalır.
    this.claimAll.setLabel(n > 0 ? `HEPSİNİ TOPLA (${n})` : 'HEPSİNİ TOPLA');
    this.claimAll.setEnabled(n >= 2 && !this._busy);

    // Bilet: satılıyorsa düğme (Elit al / Komuta'ya geç); Komuta alındıysa "aktif" etiketi; bu sezonda ücretli hat yoksa hiçbiri
    const sellable = s.premiumEnabled === true;
    const cmdOn = sellable && s.commandEnabled === true;
    const rank = passRank(viewPass(s));
    const pct = Number.isFinite(s.myBonusPct) && rank > 0 ? s.myBonusPct : (rank >= 2 ? SEASON_PREMIUM.commandXpBonusPct : SEASON_PREMIUM.xpBonusPct);
    const showBuy = sellable && (rank === 0 || (rank === 1 && cmdOn));
    const showOwned = sellable && !showBuy;
    const nextLevel = rank === 0 ? 'elit' : 'command';
    const price = passUpgradePrice(viewPass(s), nextLevel);
    this.ticketBtn.setVisible(showBuy);
    this.ticketBtn.setLabel(rank === 0 ? `PASI AÇ  •  ${fmtCount(price || 0)}` : `KOMUTA'YA GEÇ  •  ${fmtCount(price || 0)}`);
    this.ticketBtn.setEnabled(showBuy && !this._busy);
    this.ticketOwned.setVisible(showOwned);
    this.ticketOwnedTxt.setVisible(showOwned);
    this.ticketOwnedTxt.setText(`${rank >= 2 ? 'KOMUTA' : cmdOn || rank === 1 ? 'ELİT' : 'PAS'} AKTİF  •  +%${pct} XP`);
    fitText(this.ticketOwnedTxt, this.ticketOwned.width - 10, 0.7);
    this.ticketInfo.setVisible(sellable && !this._L.compact);
    const sum = trackSummary(s.n, 'premium');
    const cmdSum = trackSummary(s.n, 'command');
    const elitPct = Number.isFinite(s.xpBonusPct) ? s.xpBonusPct : SEASON_PREMIUM.xpBonusPct;
    if (rank >= 2) this.ticketInfo.setText(`Komuta açık: Elit + ${cmdSum.cosmetics} üst düzey ürün, Pas XP'ne +%${pct}.`);
    else if (rank === 1 && cmdOn) this.ticketInfo.setText(`Elit açık (+%${elitPct} XP). Komuta: +${cmdSum.cosmetics} üst düzey ürün, +%${SEASON_PREMIUM.commandXpBonusPct} XP.`);
    else if (rank === 1) this.ticketInfo.setText(`Ücretli hat açık: ${sum.cosmetics} kozmetik + ${sum.flags} bayrak, Pas XP'ne +%${elitPct}.`);
    else this.ticketInfo.setText(`Premium pas: ${sum.cosmetics} özel kozmetik + ${sum.flags} bayrak, Pas XP'ne +%${elitPct}. Jeton iadesi yok.`);

    // Kademe Atlatma: sezon başladıysa ve hat bitmediyse
    const left = SEASON_RULES.tierCount - prog.tier;
    const canSkip = s.started !== false && left > 0 && SEASON_PREMIUM.enabled;
    this.skipBtn.setEnabled(canSkip && !this._busy);
    this._refreshSub(this.nowMs());
  }

  _refreshSub(now) {
    const s = this.world.getSeason();
    if (s.started === false && Number.isFinite(s.startsAt)) {
      this.sub.setText(`Başlamasına ${formatSeasonLeft(Math.max(0, s.startsAt - now))}  •  ${formatSeasonDate(s.startsAt)}`);
    } else if (Number.isFinite(s.endsAt)) {
      this.sub.setText(`Bitmesine ${formatSeasonLeft(Math.max(0, s.endsAt - now))}  •  Türkiye saati`);
    } else {
      this.sub.setText('Sunucudan bilgi bekleniyor…');
    }
  }

  // -------------------------------------------------------------------
  // HAT (yatay, sanallaştırılmış)
  // -------------------------------------------------------------------
  _add(col, obj) {
    this.content.add(obj);
    col.objs.push(obj);
    return obj;
  }

  _viewW() { return this._L.viewW; }

  _maxScroll() {
    const tiers = this._states.length;
    return Math.max(0, tiers * this._L.step - this._viewW() + PAD);
  }

  /** Tüm sütunları ve sol sütunu baştan kurar (durum / ekran boyutu değişince). */
  _rebuild() {
    const s = this.world.getSeason();
    this._states = tierStates({
      n: s.n, xp: s.xp, claimed: s.claimed, claimedPremium: s.claimedPremium, claimedCommand: s.claimedCommand, pass: viewPass(s), premium: s.premium,
    });
    const hasPass = this._states.length > 0 && this._states[0].pass !== null;
    this._hasCommand = hasPass && s.commandEnabled === true && this._states.some((st) => st.command);
    if (this._lane === undefined) this._lane = viewPass(s) === 'command' ? 'command' : 'premium'; // açılışta en yüksek bileti göster
    if (!this._hasCommand) this._lane = 'premium';
    this._L = seasonLayout(this.w, this.h, hasPass);
    this._prog = seasonProgress(s.xp);
    this._clearColumns();
    this._clearFixed();

    if (!this._scrolled && this._states.length > 0) {
      this.scrollX = Math.max(0, this._prog.tier - 1) * this._L.step; // sıradaki hedef kademe sola yakın görünsün
      this._scrolled = true;
    }
    this._layoutHeader();
    this._refreshHeader();
    this._buildFixed(s);
    this._applyScroll();
  }

  _clearColumns() {
    for (const col of this._cols.values()) for (const o of col.objs) if (o && o.destroy) o.destroy();
    this._cols.clear();
  }

  _clearFixed() {
    for (const o of this._fixed) if (o && o.destroy) o.destroy();
    this._fixed = [];
    this._fixedHits = [];
    this._todayHit = null;
  }

  /** Sol sabit sütun: ÜCRETSİZ / kademe / SEZON BİLETİ etiketleri. */
  _buildFixed(s) {
    const L = this._L;
    const top = L.top;
    const fx = (o) => { this._fixed.push(o); return o; };
    const colW = L.x0;
    fx(rect(this, 0, top, colW, this.h - top, COLORS.panel, 1, 20));
    fx(rect(this, colW - 1, top, 1, this.h - top, THEME.line, 1, 21));

    const cellW = colW - PAD - 6;
    const cx = PAD + cellW / 2 + 1;

    // ÜCRETSİZ
    const fy = top + L.freeY;
    fx(rect(this, PAD, fy, cellW, L.cardH, THEME.card, 1, 21, THEME.line));
    fx(rect(this, PAD, fy, 3, L.cardH, THEME.ice, 1, 22));
    const t1 = fx(text(this, cx, fy + L.cardH / 2, 'ÜCRETSİZ\nHAT', 10, THEME_CSS.text, true, 22).setOrigin(0.5).setAlign('center'));
    fitText(t1, cellW - 8, 0.6);

    // KADEME şeridi etiketi
    const todayTxt = fx(text(this, cx, top + L.stripY + STRIP_H / 2, 'BUGÜNE GİT', 9, THEME_CSS.goldSoft, true, 22).setOrigin(0.5));
    fitText(todayTxt, cellW - 4, 0.6);
    this._todayHit = { x: PAD, y: top + L.stripY, w: cellW, h: STRIP_H, kind: 'today', fn: () => this._gotoToday() };

    // BİLET hattı etiketi: Komuta yoksa tek "SEZON BİLETİ"; varsa ELİT / KOMUTA geçişi (seçili olan vurgulu)
    if (L.hasPass) {
      const py = top + L.passY;
      const rank = passRank(viewPass(s));
      if (!this._hasCommand) {
        const owned = rank >= 1;
        fx(rect(this, PAD, py, cellW, L.cardH, PASS_FILL, 1, 21, owned ? PASS_COLOR : THEME.line));
        fx(rect(this, PAD, py, 3, L.cardH, PASS_COLOR, 1, 22));
        fx(makeIcon(this, owned ? 'unlock' : 'lock', cx, py + L.cardH / 2 - 16, 18, owned ? THEME.green : PASS_COLOR).setDepth(22));
        const t2 = fx(text(this, cx, py + L.cardH / 2 + 8, 'PREMİUM\nPAS', 10, owned ? THEME_CSS.goldSoft : THEME_CSS.text, true, 22).setOrigin(0.5).setAlign('center'));
        fitText(t2, cellW - 8, 0.6);
        if (!owned && s.premiumEnabled) {
          this._fixedHits.push({ x: PAD, y: py, w: cellW, h: L.cardH, kind: 'ticket', fn: () => this._openTicket('elit') });
        }
      } else {
        const halfH = Math.floor((L.cardH - 4) / 2);
        const lanes = [
          { id: 'premium', label: 'ELİT', color: PASS_COLOR, fill: PASS_FILL, owned: rank >= 1, y: py },
          { id: 'command', label: 'KOMUTA', color: CMD_COLOR, fill: CMD_FILL, owned: rank >= 2, y: py + halfH + 4 },
        ];
        for (const ln of lanes) {
          const on = this._lane === ln.id;
          fx(rect(this, PAD, ln.y, cellW, halfH, on ? ln.fill : THEME.card, 1, 21, on ? ln.color : THEME.line));
          fx(rect(this, PAD, ln.y, 3, halfH, on ? ln.color : THEME.line, 1, 22));
          fx(makeIcon(this, ln.owned ? 'unlock' : 'lock', PAD + 14, ln.y + halfH / 2, 12, ln.owned ? THEME.green : ln.color).setDepth(22));
          const lt = fx(text(this, PAD + 24 + (cellW - 30) / 2, ln.y + halfH / 2, ln.label, 9, on ? THEME_CSS.goldSoft : THEME_CSS.textDim, true, 22).setOrigin(0.5));
          fitText(lt, cellW - 32, 0.6);
          this._fixedHits.push({ x: PAD, y: ln.y, w: cellW, h: halfH, kind: 'lane', lane: ln.id, fn: () => this._setLane(ln.id) });
        }
      }
    }
  }

  /** Alt hattı değiştirir (ELİT <-> KOMUTA); sütunlar yeniden çizilir, kaydırma korunur. */
  _setLane(lane) {
    if (this._lane === lane || (lane === 'command' && !this._hasCommand)) return;
    this._lane = lane;
    this._clearColumns();
    this._clearFixed();
    this._buildFixed(this.world.getSeason());
    this._applyScroll();
  }

  /** Görünen aralığa göre sütunları ekler / siler. */
  _syncColumns() {
    const tiers = this._states.length;
    if (tiers === 0) return;
    const [from, to] = visibleTiers(this.scrollX, this._viewW(), this._L.step, tiers);
    for (const [tier, col] of [...this._cols]) {
      if (tier < from || tier > to) {
        for (const o of col.objs) if (o && o.destroy) o.destroy();
        this._cols.delete(tier);
      }
    }
    for (let t = from; t <= to; t++) {
      if (!this._cols.has(t)) this._buildColumn(this._states[t - 1]);
    }
  }

  _buildColumn(st) {
    const L = this._L;
    const col = { objs: [], hits: [] };
    this._cols.set(st.tier, col);
    const x = (st.tier - 1) * L.step;

    // Kademe şeridi: ilerleme çizgisi + numara
    const sy = L.stripY;
    const segX = x - GAP / 2;
    const frac = st.reached ? 1 : st.current ? this._prog.ratio : 0;
    this._add(col, rect(this, segX, sy + STRIP_H - 4, L.step, 4, THEME.line, 1, 5));
    if (frac > 0) this._add(col, rect(this, segX, sy + STRIP_H - 4, Math.max(2, Math.round(L.step * frac)), 4, THEME.gold, 1, 6));
    const bx = x + L.cardW / 2 - 15;
    this._add(col, rect(this, bx, sy + 1, 30, STRIP_H - 7, st.reached ? COLORS.btnGood : THEME.card, 1, 6,
      st.current ? THEME.ice : st.reached ? THEME.gold : THEME.line));
    this._add(col, text(this, bx + 15, sy + 1 + (STRIP_H - 7) / 2, String(st.tier), 11, st.reached ? THEME_CSS.text : THEME_CSS.textDim, true, 7).setOrigin(0.5));

    // Revizyon 67: kademe başına ATLA: yalnızca SIRADAKİ kademede (toplu atlama BİLGİ yanındaki KADEMEYİ ATLA'da)
    const sNow = this.world.getSeason();
    if (st.tier === this._prog.tier + 1 && sNow.started !== false && SEASON_PREMIUM.enabled && st.tier <= SEASON_RULES.tierCount) {
      const kx = bx + 33;
      this._add(col, rect(this, kx, sy + 1, 48, STRIP_H - 7, THEME.btn, 1, 6, THEME.line));
      this._add(col, text(this, kx + 24, sy + 1 + (STRIP_H - 7) / 2, `ATLA ${SEASON_PREMIUM.tierSkipPrice}`, 9, THEME_CSS.goldSoft, true, 7).setOrigin(0.5));
      col.hits.push({ x: kx - x, y: sy, w: 48, h: STRIP_H, kind: 'skip', tier: st.tier, fn: () => this._openSkip(1) });
    }

    this._card(col, st.reward, x, L.freeY, st, 'free');
    if (this._lane === 'command' && this._hasCommand) {
      if (st.command) this._card(col, st.command.reward, x, L.passY, st, 'command');
      else this._add(col, rect(this, x, L.passY + L.cardH / 2 - 1, L.cardW, 2, THEME.line, 0.5, 5)); // bu kademede Komuta ödülü yok
    } else if (st.pass) this._card(col, st.pass.reward, x, L.passY, st, 'premium');
  }

  /** Ödülün görseli, adı ve türü. Çizimi (cx, cy) merkezli yapar; `dim` kilitli kartlar içindir. */
  _rewardArt(col, reward, cx, cy, cardW, dim) {
    const r = reward;
    const keep = (o) => { if (dim && o.setAlpha) o.setAlpha(0.5); return o; };
    if (r.kind === 'token') {
      this._add(col, keep(makeIcon(this, 'token', cx, cy, 28, THEME.ice)));
      return { name: `+${r.amount} Jeton`, tag: 'JETON', color: THEME.ice };
    }
    if (r.kind === 'flag') {
      const f = getFlag(r.id);
      if (!f) return { name: '?', tag: 'BAYRAK', color: THEME.textDim };
      const g = this._add(col, keep(this.add.graphics()));
      const fw = Math.min(60, cardW - 30);
      const fh = Math.round((fw * 2) / 3);
      drawFlag(g, cx - fw / 2, cy - fh / 2, fw, fh, f.spec);
      return { name: f.name, tag: 'BAYRAK', color: RARITY[f.type] ? RARITY[f.type].color : THEME.gold };
    }
    const item = getCosmetic(r.id);
    if (!item) return { name: '?', tag: '', color: THEME.textDim };
    const rar = COSMETIC_RARITY[item.rarity];
    const tag = COSMETIC_TYPES[item.type] ? COSMETIC_TYPES[item.type].label : '';
    if (item.type === 'emblem') {
      this._add(col, keep(makeEmblemGlyph(this, item.icon, cx, cy, 32, emblemInk(item.color))));
    } else if (item.type === 'frame') {
      const g = this._add(col, keep(this.add.graphics()));
      g.lineStyle(4, item.c2, 1);
      g.strokeRect(cx - 28, cy - 13, 56, 26);
      g.lineStyle(2, item.c1, 1);
      g.strokeRect(cx - 24, cy - 9, 48, 18);
    } else if (item.type === 'border' || item.type === 'trail') {
      const g = this._add(col, keep(this.add.graphics()));
      const c2 = item.type === 'trail' ? item.color2 : item.color;
      g.lineStyle(4, item.color, 1);
      g.lineBetween(cx - 26, cy + 8, cx + 26, cy - 8);
      g.lineStyle(2, c2, 1);
      g.lineBetween(cx - 26, cy + 12, cx + 26, cy - 4);
    } else if (['bldg', 'card', 'victory', 'elim', 'blast'].includes(item.type)) {
      // Renkli şablon: asıl görünüm mağaza / envanter önizlemesindedir
      const g = this._add(col, keep(this.add.graphics()));
      const c1 = item.plate ?? item.c1 ?? (item.palette ? item.palette[0] : rar.color);
      const c2 = item.glow ?? item.c2 ?? (item.palette ? item.palette[1] : rar.color);
      g.fillStyle(c1, 1);
      g.fillRect(cx - 26, cy - 14, 52, 28);
      g.lineStyle(2, c2, 1);
      g.strokeRect(cx - 26, cy - 14, 52, 28);
      g.fillStyle(c2, 1);
      g.fillCircle(cx, cy, 6);
    } else if (item.type === 'title') {
      // Unvan: şerit levha. Adı kartın altında yazılıdır; uzun unvanlar ("Fetih Efsanesi Komutanı") kartı taşırmasın
      const g = this._add(col, keep(this.add.graphics()));
      g.fillStyle(0x22271c, 1);
      g.fillRect(cx - 28, cy - 10, 56, 20);
      g.lineStyle(2, rar.color, 1);
      g.strokeRect(cx - 28, cy - 10, 56, 20);
      g.lineBetween(cx - 18, cy - 3, cx + 18, cy - 3);
      g.lineBetween(cx - 12, cy + 4, cx + 12, cy + 4);
    } else {
      const q = this._add(col, keep(text(this, cx, cy, `"${item.name}"`, 11, THEME_CSS.goldSoft, true, 6).setOrigin(0.5)));
      fitText(q, cardW - 12, 0.5);
    }
    return { name: item.name, tag, color: rar.color };
  }

  /** Tek ödül kartı. track: 'free' | 'premium' (Elit) | 'command' (Komuta). */
  _card(col, reward, x, y, st, track) {
    const L = this._L;
    const w = L.cardW;
    const h = L.cardH;
    const pass = track !== 'free';
    const cmd = track === 'command';
    const accent = cmd ? CMD_COLOR : PASS_COLOR;
    const part = track === 'premium' ? st.pass : cmd ? st.command : st;
    const claimed = part.claimed;
    const claimable = part.claimable;
    const locked = pass && part.locked;
    const fill = claimable ? CLAIM_FILL : cmd ? CMD_FILL : pass ? PASS_FILL : THEME.card;
    const stroke = claimable ? THEME.gold : st.current && !locked ? THEME.ice : pass && !locked ? accent : THEME.line;
    this._add(col, rect(this, x, y, w, h, fill, claimed || locked ? 0.6 : 1, 5, stroke));
    if (claimable) {
      // Revizyon 67: açılmış ödül: altın çerçeve + çok yavaş (≤0,3 Hz) ton nefesi; Hareketi azalt'ta sabit
      const br = this._add(col, rect(this, x - 1, y - 1, w + 2, h + 2, 0x000000, 0, 8, THEME.gold));
      this._breathers.push(br);
    }
    const cx = x + w / 2;
    const art = this._rewardArt(col, reward, cx, y + Math.round(h * 0.36), w, locked);
    this._add(col, rect(this, x, y, w, 3, pass ? accent : art.color, st.reached ? 1 : 0.55, 6));
    if (art.tag) this._add(col, text(this, x + 6, y + 6, art.tag, 8, THEME_CSS.textDim, true, 6));
    if (locked) this._add(col, makeIcon(this, 'lock', x + w - 11, y + 13, 11, accent));
    const nm = this._add(col, text(this, cx, y + Math.round(h * 0.6), art.name, 10, claimed ? THEME_CSS.textDim : THEME_CSS.text, true, 6).setOrigin(0.5, 0));
    fitText(nm, w - 8, 0.6);

    // Durum şeridi
    const bh = 16;
    const by = y + h - bh - 4;
    const fillBox = claimable ? COLORS.btnGood : THEME.btn;
    this._add(col, rect(this, x + 5, by, w - 10, bh, fillBox, claimed ? 0.5 : 1, 6, claimable ? THEME.green : null));
    let label;
    let color;
    if (claimed) { label = 'ALINDI'; color = THEME_CSS.greenSoft; }
    else if (claimable) { label = 'TOPLA'; color = THEME_CSS.text; }
    else if (locked) { label = cmd ? 'KOMUTA' : this._hasCommand ? 'ELİT' : 'PAS'; color = THEME_CSS.goldSoft; }
    else { label = `${fmtCount(st.tier * SEASON_RULES.tierXp)} XP`; color = THEME_CSS.textDim; }
    this._add(col, text(this, cx, by + bh / 2, label, claimable ? 11 : 9, color, true, 7).setOrigin(0.5));

    if (claimable) col.hits.push({ x, y, w, h, kind: 'claim', tier: st.tier, track, fn: () => this._claim(st.tier, track) });
    else if (locked && this.world.getSeason().premiumEnabled) col.hits.push({ x, y, w, h, kind: 'ticket', tier: st.tier, track, fn: () => this._openTicket(cmd ? 'command' : 'elit') });
  }

  // -------------------------------------------------------------------
  // ÖDÜL TOPLAMA + BİLET (sunucu doğrular)
  // -------------------------------------------------------------------
  async _claim(which, track = 'free') {
    if (this._busy) return;
    this._busy = true;
    try {
      const res = which === 'all' ? await this.world.claimSeasonAll() : await this.world.claimSeasonTier(which, track);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        Haptics.impact('medium', 80);
        const parts = [];
        if (res.tokens > 0) parts.push(`+${res.tokens} Jeton`);
        for (const id of res.flags || []) { const f = getFlag(id); if (f) parts.push(`${f.name} bayrağı açıldı`); }
        for (const id of res.cosmetics || []) { const c = getCosmetic(id); if (c) parts.push(`${c.name} açıldı`); }
        this.toasts.show(parts.join('  •  ') || 'Ödül toplandı.', 'good');
      } else {
        this.toasts.show(TR.reasons[res && res.reason] || TR.reasons.offline, 'warn');
        if (res && (res.reason === 'premium_required' || res.reason === 'no_account')) this.network.refreshAccount();
      }
    } catch (_) {
      this.toasts.show(TR.reasons.offline, 'warn');
    } finally {
      this._busy = false;
      this._rebuild();
    }
  }

  async _buyTicket(level = 'elit') {
    if (this._busy) return;
    if (this.world.isFeatureOff('shop')) { this.toasts.show(this.world.featureOffText('shop'), 'warn'); return; }
    this._busy = true;
    try {
      const res = await this.world.buySeasonPass(level);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        Haptics.impact('heavy', 120);
        const s = this.world.getSeason();
        if (level === 'command') {
          this._lane = 'command';
          this.toasts.show(`Komuta Pası alındı. Komuta hattı açıldı, Pas XP'ne +%${s.commandXpBonusPct ?? SEASON_PREMIUM.commandXpBonusPct}.`, 'good');
        } else {
          this.toasts.show(`Elit Pası alındı. Ücretli hat açıldı, Pas XP'ne +%${s.xpBonusPct}.`, 'good');
        }
      } else {
        this.toasts.show(TR.reasons[res && res.reason] || TR.reasons.offline, 'warn');
        if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) this.network.refreshAccount();
      }
    } catch (_) {
      this.toasts.show(TR.reasons.offline, 'warn');
    } finally {
      this._busy = false;
      this._rebuild();
    }
  }

  async _buySkip(count) {
    if (this._busy) return;
    if (this.world.isFeatureOff('shop')) { this.toasts.show(this.world.featureOffText('shop'), 'warn'); return; }
    this._busy = true;
    try {
      const res = await this.world.buyTierSkip(count);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        Haptics.impact('heavy', 120);
        this.toasts.show(`${res.count} kademe atlatıldı: KADEME ${res.tier}. Ödüller toplanabilir.`, 'good');
      } else {
        this.toasts.show(TR.reasons[res && res.reason] || TR.reasons.offline, 'warn');
        if (res && (res.reason === 'maxed' || res.reason === 'not_started' || res.reason === 'no_account')) this.network.refreshAccount();
      }
    } catch (_) {
      this.toasts.show(TR.reasons.offline, 'warn');
    } finally {
      this._busy = false;
      this._rebuild();
    }
  }

  // -------------------------------------------------------------------
  // PENCERELER (bilet onayı + bilgi)
  // -------------------------------------------------------------------
  _closeModal() {
    if (!this._modal) return;
    for (const o of this._modal.objs) if (o && o.destroy) o.destroy();
    this._modal = null;
  }

  /** Ortak pencere iskeleti; { add, px, py } döner. Arka plana dokunmak pencereyi kapatmaz (yanlışlıkla kapanmasın). */
  _modalFrame(pw, ph, heading, accent) {
    this._closeModal();
    const W = this.w;
    const H = this.h;
    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    const dim = add(rect(this, 0, 0, W, H, THEME.shadow, 0.8, 80));
    dim.setInteractive();
    const px = Math.round((W - pw) / 2);
    const py = Math.round(Math.max(6, H - ph)); // Revizyon 67: alt sayfa (ekranın altına yaslı)
    const panel = add(rect(this, px, py, pw, ph, COLORS.panel, 1, 81));
    panel.setInteractive();
    plate(this, panel, { style: 'panel', accent });
    add(title_(this, W / 2, py + 12, heading, 18, THEME_CSS.goldSoft, 82)).setOrigin(0.5, 0);
    this._modal = { objs };
    return { add, px, py };
  }

  /**
   * Bilet penceresi: fiyat, ne verdiği, iade yok uyarısı. Jeton yetmiyorsa eksik miktar ve mağaza yolu.
   * level: 'elit' | 'command' (verilmezse en uygun olan: bilet yoksa Elit, Elit varsa Komuta). Bilet yokken ve Komuta
   * satılıyorsa üstte ELİT / KOMUTA seçici görünür.
   */
  _openTicket(level) {
    const s = this.world.getSeason();
    if (!s.premiumEnabled) return;
    const rank = passRank(viewPass(s));
    const cmdOk = s.commandEnabled === true;
    let lv = level === 'command' && cmdOk ? 'command' : level === 'elit' ? 'elit' : (rank >= 1 && cmdOk ? 'command' : 'elit');
    if (rank >= 1 && lv === 'elit') lv = cmdOk ? 'command' : 'elit';
    if (rank >= 2 || (rank >= 1 && lv === 'elit')) return;
    const price = passUpgradePrice(viewPass(s), lv) || 0;
    const have = this.world.profile.tokens;
    const enough = have >= price;
    const seg = rank === 0 && cmdOk;
    const sum = trackSummary(s.n, 'premium');
    const cmdSum = trackSummary(s.n, 'command');
    const elitPct = Number.isFinite(s.xpBonusPct) ? s.xpBonusPct : SEASON_PREMIUM.xpBonusPct;
    const cmdPct = Number.isFinite(s.commandXpBonusPct) ? s.commandXpBonusPct : SEASON_PREMIUM.commandXpBonusPct;
    const pw = Math.min(460, this.w - 24);
    const ph = Math.min(this.h - 12, (enough ? 292 : 312) + (seg ? 44 : 0) + (rank === 0 && cmdOk && this.h >= 400 ? 40 : 0));
    const heading = lv === 'command' ? `KOMUTA PASI  •  SEZON ${s.n}` : `ELİT PASI  •  SEZON ${s.n}`;
    const { add, px, py } = this._modalFrame(pw, ph, heading, lv === 'command' ? PAL.danger : PAL.gold);

    if (seg) {
      const sw = Math.floor((pw - 32) / 2);
      const mk = (id, label, x) => {
        const b = add(button(this, label, sw, 34, () => this._openTicket(id), {
          depth: 83, size: 12, fill: lv === id ? THEME.gold : undefined, audio: this.audio,
        }));
        b.setPos(x, py + 40);
        return b;
      };
      this._modalSeg = [mk('elit', 'ELİT', px + 16), mk('command', 'KOMUTA', px + 16 + sw)];
    } else {
      this._modalSeg = null;
    }

    const lines = lv === 'command' ? [
      `Elit hattının tamamı + KOMUTA hattı: ${cmdSum.cosmetics} üst düzey ürün (her 5. kademede).`,
      `Kazanılan her Pas XP'sine +%${cmdPct} ek (Elit'te +%${elitPct}).`,
      rank >= 1
        ? `Elit pas sayılır: yalnızca fark (${fmtCount(price)} Jeton) ödenir. JETON İADESİ YOKTUR.`
        : 'Yalnızca bu sezon geçerlidir. JETON İADESİ YOKTUR.',
    ] : [
      `${s.name}: ücretli hat, ${SEASON_RULES.tierCount} kademe. ${sum.cosmetics} kozmetik + ${sum.flags} bayrak.`,
      `Kazanılan her Pas XP'sine +%${elitPct} ek. Hak edilen kademeler sezon sonunda otomatik toplanır.`,
      'Pas yalnızca bu sezon için geçerlidir. JETON İADESİ YOKTUR.',
    ];
    if (rank === 0 && cmdOk && this.h >= 400) lines.unshift(`Karşılaştırma: Elit ${fmtCount(SEASON_PREMIUM.ticketPrice)} Jeton, Komuta ${fmtCount(SEASON_PREMIUM.commandPrice)} Jeton. Elit'ten Komuta'ya geçişte yalnızca fark ödenir (${fmtCount(SEASON_PREMIUM.commandPrice - SEASON_PREMIUM.ticketPrice)}).`);
    const body = add(text(this, px + 16, py + 46 + (seg ? 44 : 0), lines.map((l) => `•  ${l}`).join('\n'), 12, THEME_CSS.text, false, 82));
    body.setWordWrapWidth(pw - 32);
    body.setLineSpacing(4);

    const priceY = py + ph - 120;
    add(text(this, this.w / 2, priceY, `Fiyat: ${fmtCount(price)} Jeton   •   Bakiye: ${fmtCount(have)} Jeton`, 14, enough ? THEME_CSS.goldSoft : THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    if (!enough) {
      add(text(this, this.w / 2, priceY + 20, `Eksik: ${fmtCount(price - have)} Jeton`, 13, THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    }

    const bw = Math.floor((pw - 36) / 2);
    const by = py + ph - 56;
    // Revizyon B2a: 'shop' kapalıysa SATIN AL ÖNCEDEN gri; dokunuş pencereyi kapatmaz, nedeni söyler (JETON AL mağazaya gider; etkilenmez)
    const shopOff = enough && this.world.isFeatureOff('shop');
    const yes = add(button(this, enough ? 'SATIN AL' : 'JETON AL', bw, 44, () => {
      if (shopOff) { this.toasts.show(this.world.featureOffText('shop'), 'warn'); return; }
      this._closeModal();
      if (enough) this._buyTicket(lv);
      else fadeTo(this, 'StoreScene', { tab: 'tokens' });
    }, { depth: 83, fill: enough ? COLORS.btnGood : THEME.gold, size: 14, audio: this.audio }));
    if (shopOff) dimOff(yes);
    const no = add(button(this, 'VAZGEÇ', bw, 44, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    yes.setPos(px + 12, by);
    no.setPos(px + 24 + bw, by);
    this._modal.buttons = [yes, no];
    this._modal.level = lv;
  }

  /**
   * KADEMEYİ ATLA penceresi: 1 / 5 / 10 kademe (kalan kademeyle sınırlı). Fiyat sunucuda hesaplanır; burada yalnızca gösterilir.
   * Atlatılan XP bilet bonusu almaz, günlük sınıra girmez. İade yok.
   */
  _openSkip(count) {
    const s = this.world.getSeason();
    const prog = seasonProgress(s.xp);
    const left = SEASON_RULES.tierCount - prog.tier;
    if (s.started === false || left <= 0 || !SEASON_PREMIUM.enabled) return;
    const opts = [1, 5, 10].filter((c) => c <= Math.min(left, SEASON_PREMIUM.tierSkipMax));
    if (left < 10 && !opts.includes(left)) opts.push(left);
    opts.sort((a, b) => a - b);
    const n = opts.includes(count) ? count : opts.includes(5) ? 5 : opts[0];
    const per = SEASON_PREMIUM.tierSkipPrice;
    const price = n * per;
    const have = this.world.profile.tokens;
    const enough = have >= price;
    const pw = Math.min(460, this.w - 24);
    const ph = Math.min(this.h - 12, enough ? 300 : 320);
    const { add, px, py } = this._modalFrame(pw, ph, `KADEMEYİ ATLA  •  SEZON ${s.n}`, PAL.info);

    const sw = Math.floor((pw - 32) / opts.length);
    opts.forEach((c, i) => {
      const b = add(button(this, `+${c}`, sw, 34, () => this._openSkip(c), {
        depth: 83, size: 13, fill: c === n ? THEME.gold : undefined, audio: this.audio,
      }));
      b.setPos(px + 16 + i * sw, py + 40);
    });

    const lines = [
      `Her kademe ${fmtCount(SEASON_RULES.tierXp)} Pas XP = ${fmtCount(per)} Jeton. Şimdi KADEME ${prog.tier}, sonra KADEME ${prog.tier + n}.`,
      'Atlatılan kademelerin ödülleri hemen toplanabilir olur. Pas XP bonusu almaz, günlük sınıra girmez.',
      'JETON İADESİ YOKTUR.',
    ];
    const body = add(text(this, px + 16, py + 84, lines.map((l) => `•  ${l}`).join('\n'), 12, THEME_CSS.text, false, 82));
    body.setWordWrapWidth(pw - 32);
    body.setLineSpacing(4);

    const priceY = py + ph - 120;
    add(text(this, this.w / 2, priceY, `Bedel: ${fmtCount(price)} Jeton   •   Bakiye: ${fmtCount(have)} Jeton`, 14, enough ? THEME_CSS.goldSoft : THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    if (!enough) {
      add(text(this, this.w / 2, priceY + 20, `Eksik: ${fmtCount(price - have)} Jeton`, 13, THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    }
    const bw = Math.floor((pw - 36) / 2);
    const by = py + ph - 56;
    const shopOff = enough && this.world.isFeatureOff('shop'); // Revizyon B2a (yukarıdakiyle aynı)
    const yes = add(button(this, enough ? 'ATLAT' : 'JETON AL', bw, 44, () => {
      if (shopOff) { this.toasts.show(this.world.featureOffText('shop'), 'warn'); return; }
      this._closeModal();
      if (enough) this._buySkip(n);
      else fadeTo(this, 'StoreScene', { tab: 'tokens' });
    }, { depth: 83, fill: enough ? COLORS.btnGood : THEME.gold, size: 14, audio: this.audio }));
    if (shopOff) dimOff(yes);
    const no = add(button(this, 'VAZGEÇ', bw, 44, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    yes.setPos(px + 12, by);
    no.setPos(px + 24 + bw, by);
    this._modal.buttons = [yes, no];
    this._modal.count = n;
  }

  /** "BİLGİ": Pas XP kuralları (eski sayfa notlarının yerine). */
  _openInfo() {
    const s = this.world.getSeason();
    const R = SEASON_RULES;
    const today = Number.isFinite(s.todayXp) ? s.todayXp : 0;
    const cap = Number.isFinite(s.dailyCap) ? s.dailyCap : R.dailyMatchXpCap;
    const free = trackSummary(s.n, 'free');
    const pw = Math.min(520, this.w - 24);
    const ph = Math.min(this.h - 12, 312);
    const { add, px, py } = this._modalFrame(pw, ph, 'PAS XP NASIL KAZANILIR', PAL.info);
    const lines = [
      `Sayılan maç: +${R.match.participate} katılım, +${R.match.win} zafer, toprak payı en çok +${R.match.territoryCap}. En az 5 dk hayatta kal, aktif oyna.`,
      `Günlük görev toplayınca: +${R.quest.easy} / +${R.quest.medium} / +${R.quest.hard} (kolay / orta / zor).`,
      `Maçlardan günde en çok ${fmtCount(cap)} Pas XP (bugün: ${fmtCount(today)}). Görev XP'si, pas bonusu ve Kademe Atlatma bu sınıra girmez.`,
      `Her kademe ${fmtCount(R.tierXp)} Pas XP; tüm hat ${fmtCount(R.tierXp * R.tierCount)} XP. Normal XP'den bağımsızdır.`,
      'Sezon 3 ay sürer (1 Ocak / 1 Nisan / 1 Temmuz / 1 Ekim 00:00, Türkiye saati).',
      'Toplanmayan hak edilmiş kademeler sezon sonunda otomatik verilir; kozmetikler kalıcıdır.',
      `Ücretsiz hat toplamı: ${free.tokens} Jeton + ${free.flags} bayrak + ${free.cosmetics} ürün.`,
      `Bu sezon toplam Pas XP'in: ${fmtCount(s.xp)}.`,
    ];
    const body = add(text(this, px + 16, py + 44, lines.map((l) => `•  ${l}`).join('\n'), 11, THEME_CSS.text, false, 82));
    body.setWordWrapWidth(pw - 32);
    body.setLineSpacing(3);
    const close = add(button(this, 'KAPAT', pw - 24, 44, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    close.setPos(px + 12, py + ph - 56);
    this._modal.buttons = [close];
  }

  // -------------------------------------------------------------------
  // KAYDIRMA + DOKUNUŞ
  // -------------------------------------------------------------------
  /** Bugünkü (sıradaki) kademeye kaydır: Hareketi azalt'ta anında, değilse yumuşak. */
  _gotoToday() {
    const tier = Math.max(1, Math.min(SEASON_RULES.tierCount, this._prog.tier));
    const goal = Phaser.Math.Clamp((tier - 1) * this._L.step - this._viewW() / 3, 0, this._maxScroll());
    this.vel = 0;
    if (runtime.reduceMotion) { this.scrollX = goal; this._goal = null; this._applyScroll(); } else this._goal = goal;
  }

  _applyScroll() {
    this.scrollX = Phaser.Math.Clamp(this.scrollX, 0, this._maxScroll());
    this.content.setPosition(this._L.x0 - this.scrollX, this._top());
    this._syncColumns();
  }

  _onDown(pointer, over) {
    if (this._modal) return;
    if (over && over.length > 0) return; // başlık / düğme
    if (this._busy) return;
    if (pointer.y < this._top()) return;
    this._drag = { id: pointer.id, startX: pointer.x, startY: pointer.y, lastX: pointer.x, t: this.time.now, moved: false };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    const dx = pointer.x - d.lastX;
    d.lastX = pointer.x;
    if (!d.moved && Math.hypot(pointer.x - d.startX, pointer.y - d.startY) > TOUCH.tapSlop) d.moved = true;
    if (d.moved) {
      this.scrollX -= dx;
      this.vel = -dx;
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
    for (const h of this._todayHit ? [this._todayHit, ...this._fixedHits] : this._fixedHits) {
      if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) { h.fn(); return; }
    }
    if (px < this._L.x0) return; // sol sütun: kartlara dokunma sayılmaz
    const lx = px - this._L.x0 + this.scrollX; // içerik koordinatı
    const ly = py - this._top();
    for (const col of this._cols.values()) {
      for (const h of col.hits) {
        if (lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) { h.fn(); return; }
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
    this._closeModal();
    this._rebuild();
  }

  update(time, delta) {
    // Revizyon 67: yumuşak hedefe kayma ("BUGÜNE GİT") ve 5 kademede hafif yapışma
    if (this._goal !== null && !this._drag) {
      const dxg = this._goal - this.scrollX;
      if (Math.abs(dxg) < 1) { this.scrollX = this._goal; this._goal = null; } else this.scrollX += dxg * 0.18;
      this._applyScroll();
    } else if (this._drag) { this._goal = null; this._snapped = false; }
    if (!this._drag && this._goal === null && Math.abs(this.vel) <= 0.4 && !this._snapped) {
      this._snapped = true;
      const blk = this._L.step * 5;
      const target = Math.round(this.scrollX / blk) * blk;
      if (Math.abs(target - this.scrollX) < this._L.step * 0.6 && target >= 0 && target <= this._maxScroll()) {
        if (runtime.reduceMotion) { this.scrollX = target; this._applyScroll(); } else this._goal = target;
      }
    }
    // Açılmış ödül çerçevesi: ≤0,3 Hz ton nefesi (parlama yok)
    if (this._breathers.length) {
      const a = breathAlpha(time, runtime.reduceMotion);
      this._breathers = this._breathers.filter((b) => b && b.active !== false);
      for (const b of this._breathers) b.setAlpha(a);
    }
    // Atalet
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scrollX += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scrollX <= 0 || this.scrollX >= this._maxScroll()) this.vel = 0;
    }
    // Yarım saniyede bir: geri sayım + sezon başladı / bitti ise sunucudan yeni durumu iste
    if (time - this._lastTick >= 500) {
      this._lastTick = time;
      const now = this.nowMs();
      this._refreshSub(now);
      const s = this.world.getSeason();
      const stale = (s.started === false && Number.isFinite(s.startsAt) && now >= s.startsAt)
        || (Number.isFinite(s.endsAt) && now >= s.endsAt);
      if (stale && time - this._lastRefresh > 15000) {
        this._lastRefresh = time;
        this.network.refreshAccount();
      }
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
