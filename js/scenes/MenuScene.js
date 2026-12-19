// =====================================================================
// VANTAGE: World PvP - js/scenes/MenuScene.js
// Ana Menü (Revizyon 58: "Hibrit Yöntem").
//
//   1) Yerleşim: ortada büyük HIZLI MAÇ, hemen altında küçük DERECELİ; altta 5'li sekme çubuğu
//      (Savaş Pası, Mağaza, Envanter, Görevler, Sıralama).
//   2) Arka plan: STATİK mat zeytin zemin + soluk ızgara (parallax / harita YOK).
//   3) Profil kartı (sol üst, ~260x76): rütbe rozeti, isim, seviye, XP çubuğu, rütbe adı. Dokun = PROFİL.
//   4) İsim değiştirme: kartın köşesinde kalem; onay penceresinde bedel AYRI satır + Jeton rozeti (NameEditor).
//   5) Üst bar (sağ üst): Jeton + büyük dokunma alanlı "+" (Mağaza JETON sekmesi); SES ve AYARLAR.
//   6) Bildirim noktası: sekme ikonunun köşesinde kehribar kare + sayı (1-9, 9+).
//   7) Seviye atlama: ekran ortasında sakin kart (SEVİYE N, rütbe rozeti, ödül satırı, tek TAMAM; konfeti YOK).
//   8) Geçişler: kısa yatay perde (utils/Transitions.js), Hareketi azalt: anlık.
//   9) Android geri: ilk basış "Çıkmak için tekrar bas" (2 sn), ikincisi çıkış (utils/BackButton.js -> confirmExit()).
//  10) Banner reklam YOK: reklam geliri yalnızca ödüllü reklamlardan.
// =====================================================================
import { achievementStates } from '../data/quests.js';
import { newlyUnlocked, showAchBanner } from '../ui/SocialUi.js';
import Phaser from 'phaser';
import { RANKED, FREE_TOKENS, MAX_RANK_INDEX } from '../config.js';
import { NET_STATUS } from '../systems/Emitter.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { APP_VERSION } from '../data/legal.js';
import { COLORS, text, title, rect, panel, button, bar, fitText, ToastManager } from '../ui/Widgets.js';
import { PAL, PAL_CSS } from '../ui/Plates.js';
import { drawFlameFrame } from '../ui/Neon.js';
import { drawLogo, makeIcon, setIcon, rankIconId } from '../ui/Icons.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { flameTick, runtime } from '../ui/UiRuntime.js';
import { VolumePanel } from '../ui/VolumePanel.js';
import { SECTIONS } from '../ui/HeaderBar.js';
import { ModalHost } from '../ui/Modal.js';
import { NameEditor } from '../ui/NameEditor.js';
import { fadeIn, fadeTo, openShutters } from '../utils/Transitions.js';
import { AuthModals, runLinkFlow, shouldWarnGuest } from '../ui/AuthModals.js';
import { applySafeViewport, TOUCH } from '../ui/Layout.js';
import { EconomyFx } from '../ui/EconomyFx.js';
import { MenuBackdrop } from '../ui/MenuBackdrop.js';
import { PARTY_MODE_LABEL, partyReasonText } from '../data/party.js';
import { cardOffers, detailBody } from '../data/offerCard.js';
import { OFFER_POPUP, popupDecision, afterShown, afterDismiss, popupBody, readPopupState, writePopupState } from '../data/offerPopup.js';

export const EXIT_CONFIRM_MS = 2000;     // "Çıkmak için tekrar bas" penceresi
export const LEVEL_SEEN_KEY = 'vantage.lvseen.v1';
const GRID = 40;
// Revizyon B2a: kalem ve Jeton çipi dokunma alanları TOUCH.min (48 px) altına inmez; görünüm (26x26 kalem, 36 px çip) aynı kalır
const EDIT_HIT = TOUCH.min;
const TOKEN_HIT_H = TOUCH.min;
const BADGE_SIZE = 18;

let _memLevel = null; // localStorage yoksa (test / gizli mod) bellek yedeği

/** Son gösterilen seviye (null: hiç kaydedilmemiş). */
export function readSeenLevel() {
  try {
    const v = window.localStorage.getItem(LEVEL_SEEN_KEY);
    if (v !== null && v !== undefined) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; }
  } catch (_) { /* yedek */ }
  return _memLevel;
}

export function writeSeenLevel(n) {
  _memLevel = n;
  try { window.localStorage.setItem(LEVEL_SEEN_KEY, String(n)); } catch (_) { /* yedek bellekte */ }
}

/** Bildirim sayısı yazısı: 1-9, sonrası "9+" (0 ve altı: boş). */
export function badgeLabel(n) {
  if (!(n > 0)) return '';
  return n > 9 ? '9+' : String(n | 0);
}

/** Seviye atlama ödülü: yeni seviyeler için Jeton hediyesi (2..son seviye). */
export function levelGiftTokens(fromLevel, toLevel) {
  let n = 0;
  for (let l = fromLevel + 1; l <= Math.min(toLevel, MAX_RANK_INDEX + 1); l++) if (l >= 2) n++;
  return n * FREE_TOKENS.levelGift;
}

export class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: 'MenuScene' });
  }

  /** @param {{entry?: boolean}} [data] entry: girişten geliniyor (AuthScene.shutterTo): çelik kapaklar açılarak girilir */
  create(data) {
    this._entry = !!(data && data.entry);
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.ads = this.registry.get('ads');
    this.auth = this.registry.get('auth');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this._unsubs = [];
    this._busy = false;
    this._exitArmedAt = 0;
    this._badges = { season: 0, store: 0, inventory: 0, quests: 0, leaderboard: 0, social: 0 };

    this.cameras.main.setBackgroundColor(COLORS.bg);
    if (!this._entry) fadeIn(this); // girişten gelirken perdeyi openShutters açar
    this.toasts = new ToastManager(this);
    this.econ = new EconomyFx(this, { audio: this.audio, depth: 140 }); // Revizyon 64: seviye atlama ödül uçuşu
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this.modals = new AuthModals(this, this.modal, { audio: this.audio, toasts: this.toasts });
    this._alive = true;
    this._renaming = false;

    // Banner YOK (Revizyon 58 kararı; reklam geliri yalnızca ödüllü reklamlardan): ölü banner kodu Revizyon 82'de silindi

    this._buildBackdrop();
    this._buildTitle();
    this._buildProfileCard();
    this._buildTopBar();
    this._buildButtons();
    this._buildOffers();
    this._buildTutLock();
    this._buildMisc();

    this._layout();
    this._refresh();
    if (this._entry) openShutters(this); // Revizyon 36: girişten sonra efektli açılış
    this._popupDone = false;   // Revizyon 98: özel teklif popup'ı bu menü açılışı için karara bağlandı mı
    this._popupT0 = null;
    this._popupSkip = false;
    // R92: yalnızca maç sonrası ilk menü varışında geçiş reklamı (mağaza çıkışında ASLA). Reklam gösterilecekse popup bu açılışta çıkmaz (R98).
    if (this.ads && typeof this.ads.onMenuArrival === 'function' && this.ads.onMenuArrival()) this._popupSkip = true;

    this._scheduleGuestWarning();
    if (this.world.updateRequired) this.modals.updateRequired(this.world.updateRequired);
    this._unsubs.push(this.world.on('updateRequired', (u) => this.modals.updateRequired(u)));
    this.network.connect();
    this.network.refreshAccount(); // maçtan dönünce güncel Jeton / XP (sunucu cüzdanı)

    this._unsubs.push(this.world.on('profile', () => { this._refresh(); this._watchUnlocks(); }));
    this._unsubs.push(this.world.on('live', () => this._refresh())); // Revizyon B2a: kapalı özellik bilgisi sonradan gelirse düğmeler gri çizilir
    this._partyDirty = true;
    this._unsubs.push(this.world.on('party', () => { this._partyDirty = true; this._refreshLobbyBtn(); })); // R94: gelen davet penceresi
    this._watchUnlocks();
    this._unsubs.push(this.network.on('status', () => this._refreshConnection()));
    if (this.audio) this._unsubs.push(this.audio.on('change', () => this._refreshSound()));

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  /** Maç sonrası yeni açılan başarım: mat bant (Revizyon 68). */
  _watchUnlocks() {
    try {
      const p = this.world.profile;
      const fresh = newlyUnlocked(achievementStates(p.progress, p));
      if (fresh.length) showAchBanner(this, fresh, this.audio);
    } catch (e) { /* süs; menüyü bozmaz */ }
  }

  _cleanup() {
    if (this.econ) { this.econ.destroy(); this.econ = null; }
    this._alive = false;
    if (this.modal) this.modal.close();
    this.modal = null;
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    if (this.toasts) this.toasts.destroy();
    if (this.volPanel) this.volPanel.destroy();
    this.volPanel = null;
    if (this.backdrop) { this.backdrop.destroy(); this.backdrop = null; }
  }

  // -------------------------------------------------------------------
  // ARKA PLAN (2A): statik mat zeytin zemin + soluk ızgara; kayma / harita / parallax YOK
  // -------------------------------------------------------------------
  _buildBackdrop() {
    this.bgRect = rect(this, 0, 0, this.w, this.h, COLORS.bg, 1, 0);
    this.bgGrid = this.add.graphics().setDepth(1);
    // Revizyon 93: taktik harita arka planı (yavaş kayan sınır çizgileri + ara sıra birlik oku; Hareketi azalt'ta durağan)
    this.backdrop = new MenuBackdrop(this, this.w, this.h, 1.5);
  }

  _drawGrid() {
    const g = this.bgGrid;
    if (!g) return;
    g.clear();
    g.lineStyle(1, 0x7d8a63, 0.12);
    for (let x = 0; x <= this.w; x += GRID) g.lineBetween(x, 0, x, this.h);
    for (let y = 0; y <= this.h; y += GRID) g.lineBetween(0, y, this.w, y);
  }

  // -------------------------------------------------------------------
  // BAŞLIK
  // -------------------------------------------------------------------
  _buildTitle() {
    this.logoGfx = this.add.graphics().setDepth(10);
    this.wordmark = title(this, 0, 0, 'VANTAGE', 30, THEME_CSS.text, 10).setOrigin(0, 0.5);
    this.subtitle = text(this, 0, 0, 'W O R L D   P v P', 14, THEME_CSS.iceSoft, true, 10).setOrigin(0, 0.5);
    this.subRule = this.add.graphics().setDepth(10);
  }

  /** Logoyu ve yanındaki alt başlığı (cx, ly) etrafında ortalar; s: kalkan yarı yüksekliği. */
  _layoutTitle(ly = 110, s = 30) {
    const W = this.w;
    const k = s / 32;
    this.wordmark.setFontSize(Math.round(30 * k));
    this.subtitle.setFontSize(Math.max(10, Math.round(14 * k)));
    const textW = Math.max(this.wordmark.width || 0, this.subtitle.width || 0) || 180 * k;
    const total = s * 1.64 + 16 + textW;
    const lx = Math.round((W - total) / 2 + s * 0.82);
    this.logoGfx.clear();
    drawLogo(this.logoGfx, lx, ly, s);
    const tx = lx + s * 0.82 + 16;
    this.wordmark.setPosition(tx, ly - Math.round(12 * k));
    this.subRule.clear();
    this.subRule.fillStyle(THEME.rivet, 1);
    this.subRule.fillRect(tx, ly + Math.round(7 * k), 44, 2);
    this.subRule.fillStyle(THEME.green, 1);
    this.subRule.fillRect(tx + 48, ly + Math.round(7 * k), 14, 2);
    this.subtitle.setPosition(tx, ly + Math.round(21 * k));
  }

  // -------------------------------------------------------------------
  // PROFİL KARTI (3B): rütbe rozeti, isim, seviye, XP çubuğu, rütbe adı (~260x76)
  // -------------------------------------------------------------------
  _buildProfileCard() {
    this.card = panel(this, 0, 0, 260, 76, 10);
    this.nameFlame = this.add.graphics().setDepth(11.5); // Mareşal alev çerçevesi
    this.cardHit = rect(this, 0, 0, 260, 76, 0xffffff, 0.001, 10.5);
    this.cardHit.setInteractive({ useHandCursor: true });
    this.cardHit.on('pointerdown', () => this._openProfile());

    this.badgeBox = rect(this, 0, 0, 52, 52, THEME.panel, 1, 11, THEME.steel);
    this.rankIc = makeIcon(this, 'rank_0', 0, 0, 34, THEME.greenSoft).setDepth(12);
    this.nameText = text(this, 0, 0, '', 16, THEME_CSS.text, true, 12);
    this.lvText = text(this, 0, 0, 'SEVİYE 1', 11, THEME_CSS.greenSoft, true, 12);
    this.xpText = text(this, 0, 0, '', 10, THEME_CSS.textDim, false, 12).setOrigin(1, 0);
    this.xpBar = bar(this, 150, 8, THEME.green, 12);
    this.rankText = text(this, 0, 0, '', 11, THEME_CSS.textSoft, true, 12);

    // 4B: kalem düğmesi kartın KÖŞESİNDE (dokunma alanı Revizyon B2a'dan beri 48x48 = TOUCH.min)
    this.editBox = rect(this, 0, 0, 26, 26, THEME.panel, 1, 12.5, THEME.steel);
    this.editIc = makeIcon(this, 'pencil', 0, 0, 14, THEME.textSoft).setDepth(13);
    this.editHit = rect(this, 0, 0, EDIT_HIT, EDIT_HIT, 0xffffff, 0.001, 13);
    this.editHit.setInteractive({ useHandCursor: true });
    this.editHit.on('pointerdown', () => this._rename());
  }

  // -------------------------------------------------------------------
  // ÜST BAR (5B): sağ üstte Jeton + büyük dokunma alanlı "+" (Mağaza JETON sekmesi)
  // -------------------------------------------------------------------
  _buildTopBar() {
    this.tokenChip = rect(this, 0, 0, 120, 36, THEME.panel, 1, 12, THEME.steel);
    this.tokenIc = makeIcon(this, 'token', 0, 0, 16, THEME.ice).setDepth(13);
    this.tokenVal = text(this, 0, 0, '0', 16, THEME_CSS.iceSoft, true, 13).setOrigin(0, 0.5);
    this.tokenHit = rect(this, 0, 0, 90, TOKEN_HIT_H, 0xffffff, 0.001, 13.5);
    this.tokenHit.setInteractive({ useHandCursor: true });
    this.tokenHit.on('pointerdown', () => this._openStore('tokens'));
    this.tokenPlus = rect(this, 0, 0, 26, 26, THEME.green, 1, 13, THEME.greenSoft);
    this.tokenPlusTxt = text(this, 0, 0, '+', 20, THEME_CSS.text, true, 14).setOrigin(0.5);
    this.plusHit = rect(this, 0, 0, 48, 48, 0xffffff, 0.001, 14.5);
    this.plusHit.setInteractive({ useHandCursor: true });
    this.plusHit.on('pointerdown', () => this._openStore('tokens'));
  }

  // -------------------------------------------------------------------
  // BUTONLAR (1A): HIZLI MAÇ (büyük) + DERECELİ (küçük) + 5'li sekme çubuğu
  // -------------------------------------------------------------------
  _buildButtons() {
    const a = this.audio;
    this.startBtn = button(this, 'HIZLI MAÇ', 300, 64, () => this._start(), {
      fill: THEME.greenDeep, size: 24, audio: a, display: true,
    });
    this.startRing = this.add.graphics().setDepth(11);
    // Revizyon 93: DERECELİ, HIZLI MAÇ ile AYNI boyutta (rengi bölüm rengi: mat mor)
    this.rankedBtn = button(this, '', 300, 64, () => this._openRanked(), {
      fill: SECTIONS.ranked.deep, size: 20, audio: a, icon: 'swords', display: true,
    });
    const tab = (label, fill, cb, icon) => button(this, label, 80, 56, cb, {
      fill, size: 11, audio: a, iconTop: true, iconSize: 20, icon, display: true,
    });
    this.seasonBtn = tab(SECTIONS.season.label, SECTIONS.season.deep, () => this._openSeason(), 'crown');
    this.storeBtn = tab('MAĞAZA', SECTIONS.store.deep, () => this._openStore(), 'store');
    this.invBtn = tab(SECTIONS.inventory.label, SECTIONS.inventory.deep, () => this._openInventory(), 'flag');
    this.questBtn = tab('GÖREVLER', SECTIONS.quests.deep, () => this._openQuests(), 'target');
    this.leaderBtn = tab(SECTIONS.leaderboard.label, SECTIONS.leaderboard.deep, () => this._openLeaderboard(), 'star');
    // Revizyon 94: LOBİ (birlikte oyun) - HIZLI MAÇ'ın solunda; yer yoksa gizlenir (Sosyal > LOBİ her zaman açıktır)
    this.lobbyBtn = button(this, 'LOBİ', 140, 64, () => this._openLobby(), { fill: SECTIONS.social.deep, size: 14, audio: a, display: true, wrap: true });
    this.socialBtn = tab(SECTIONS.social.label, SECTIONS.social.deep, () => this._openSocial(), 'star');
    this.tabs = [
      { key: 'season', btn: this.seasonBtn },
      { key: 'store', btn: this.storeBtn },
      { key: 'inventory', btn: this.invBtn },
      { key: 'quests', btn: this.questBtn },
      { key: 'leaderboard', btn: this.leaderBtn },
      { key: 'social', btn: this.socialBtn },
    ];
    // 6B: bildirim noktaları (kehribar kare + sayı)
    this.badgeGfx = this.add.graphics().setDepth(22);
    this.badgeTxt = {};
    for (const t of this.tabs) this.badgeTxt[t.key] = text(this, 0, 0, '', 11, '#14110a', true, 23).setOrigin(0.5);
  }


  // -------------------------------------------------------------------
  // ÖZEL TEKLİF SÜTUNU (Revizyon 93): Reklamsız Paket / Başlangıç / Haftalık, sağ sütunda; dokununca Mağaza'da ilgili yere gider
  // -------------------------------------------------------------------
  _buildOffers() {
    this.offerTitle = text(this, 0, 0, 'ÖZEL TEKLİF', 11, THEME_CSS.textDim, true, 12).setOrigin(0, 0);
    // Revizyon 97: TEK KART (öncelik sırasındaki ilk teklif) + "DİĞER TEKLİFLER (n)". Kart mağazaya değil DETAY penceresine gider.
    const card = button(this, '', 170, 48, () => this._openOfferDetail(), { fill: SECTIONS.store.deep, size: 11, wrap: true, audio: this.audio, depth: 12 });
    const more = button(this, '', 170, 48, () => this._openStore('offers'), { fill: COLORS.btn, size: 11, wrap: true, audio: this.audio, depth: 12 });
    this.offerSlots = [
      { id: 'card', btn: card, shown: false },
      { id: 'more', btn: more, shown: false },
    ];
    this._offerNow = Date.now();
    this._offerTick = 0;
  }

  /** Şu an gösterilecek teklifler (öncelik sırasıyla; saf veri: js/data/offerCard.js). */
  _offerList() {
    const w = this.world;
    const o = typeof w.getOffers === 'function' ? w.getOffers() : null;
    return cardOffers(o, { adsRemoved: !!w.profile.adsRemoved, now: Date.now() });
  }

  _refreshOffers() {
    if (!this.offerSlots) return;
    const list = this._offerList();
    this._offerIds = list.map((x) => x.id);
    this._offerData = list;
    const [card, more] = this.offerSlots;
    card.want = list.length > 0;
    more.want = list.length > 1;
    if (more.want) more.btn.setLabel(`DİĞER TEKLİFLER\n(${list.length - 1})`);
    this._layoutOffers(this._tabTop);
  }

  _layoutOffers(tabY) {
    if (!this.offerSlots) return;
    const W = this.w;
    const startW = this._bigRect ? this._bigRect.w : Math.min(360, W - 48);
    const colW = Math.min(176, Math.floor((W - startW) / 2) - 14);
    const top = 8 + 44 + 8;                      // üst çubuğun (jeton / ses / ayar) altı
    const bottom = (tabY || this.h) - 24;        // sürüm yazısı ve sekmeler için pay
    const ok = colW >= 120;
    const unit = TOUCH.min;
    const gap = 6;
    const room = Math.max(0, Math.floor((bottom - (top + 16) + gap) / (unit + gap)));
    const x = W - 8 - colW;
    const [card, more] = this.offerSlots;
    const d = (this._offerData || [])[0] || null;
    const showCard = ok && card.want === true && room >= 1 && !!d;
    const big = showCard && room >= 2;           // yeterli yer varsa iki birim yükseklikte, 3 satırlı kart
    let used = 0;
    if (showCard) {
      const h = big ? unit * 2 + gap : unit;
      card.btn.setVisible(true);
      card.btn.setFill(SECTIONS[d.tone] ? SECTIONS[d.tone].deep : SECTIONS.store.deep);
      card.btn.setLabel(big ? d.label3 : d.label2);
      card.btn.resize(colW, h);
      card.btn.setPos(x, top + 16);
      used = big ? 2 : 1;
    } else card.btn.setVisible(false);
    card.shown = showCard;
    const showMore = ok && more.want === true && showCard && room - used >= 1;
    if (showMore) {
      more.btn.setVisible(true);
      more.btn.resize(colW, unit);
      more.btn.setPos(x, top + 16 + used * (unit + gap));
    } else more.btn.setVisible(false);
    more.shown = showMore;
    this.offerTitle.setVisible(showCard);
    if (showCard) this.offerTitle.setPosition(x, top);
  }

  /** Teklif DETAY penceresi: içerik, fiyat, (varsa) mağaza karşılığı. SATIN AL mağaza akışını o üründe açar. */
  _openOfferDetail() {
    if (this._busy || this._tutLocked() || (this.modal && this.modal.isOpen)) return;
    const d = (this._offerList() || [])[0];
    if (!d) return;
    this.modal.confirm({
      title: d.detail.heading,
      body: detailBody(d),
      yesLabel: `${d.detail.buyLabel}  $${Number(d.detail.price).toFixed(2)}`,
      noLabel: 'KAPAT',
      onYes: () => this._buyFromCard(d),
    });
  }

  /**
   * Revizyon 98: ÖZEL TEKLİF POPUP'I (karar mantığı: js/data/offerPopup.js). Menü açıldıktan `delayMs` sonra, başka pencere / ödül / davet
   * yoksa ve günlük sınır elverirse bir kez sorulur. Başka bir pencere açıksa bu açılışta HİÇ gösterilmez (pencereler üst üste binmez).
   */
  _tickOfferPopup(time) {
    if (this._popupSkip) { this._popupDone = true; return; }
    if (this._popupT0 === null || this._popupT0 === undefined) this._popupT0 = time;
    const age = time - this._popupT0;
    if (age < OFFER_POPUP.delayMs) return;
    const w = this.world;
    const list = typeof w.getOffers === 'function' ? this._offerList() : [];
    if ((!list || !list.length) && age < OFFER_POPUP.giveUpMs) return; // teklif verisi henüz gelmedi: biraz daha bekle
    this._popupDone = true;
    if (!list || !list.length) return;
    if (!this._alive || this._busy || this._renaming || !this.modal || this.modal.isOpen || this._lvPending !== undefined || this._partyDirty) return;
    const verdict = popupDecision({
      now: Date.now(), state: readPopupState(), hasOffer: true,
      tutLocked: this._tutLocked(), matches: (w.profile && w.profile.matches) || 0,
    });
    if (!verdict.show) return;
    this._showOfferPopup(list[0]);
  }

  _showOfferPopup(d) {
    if (!this.modal || this.modal.isOpen) return;
    writePopupState(afterShown(readPopupState(), Date.now())); // bugün bir daha çıkmaz (pencere nasıl kapanırsa kapansın)
    this.modal.confirm({
      title: 'ÖZEL TEKLİF',
      body: popupBody(d),
      yesLabel: 'İNCELE',
      noLabel: 'KAPAT',
      onYes: () => this._openOfferDetail(),
      onNo: () => writePopupState(afterDismiss(readPopupState(), Date.now())), // KAPAT: 3 gün çıkmaz
    });
  }

  /** Mağazayı ilgili sekmede açar ve satın alma akışını (misafir kapısı, makbuz, hata metinleri) MAĞAZA sahnesine bırakır. */
  _buyFromCard(d) {
    if (this._busy) return;
    fadeTo(this, 'StoreScene', { tab: d.tab, buy: d.product });
  }

  // -------------------------------------------------------------------
  // İLK GİRİŞ KİLİDİ (Revizyon 93): eğitim yapılmadıysa yalnızca EĞİTİMİ BAŞLAT dokunulabilir, kalan her şey karartılır
  // -------------------------------------------------------------------
  /** Eğitim sırası bu hesapta mı? (sunucu bildirir; bitti / atlandı / hak doldu ise kilit yok) */
  _tutLocked() {
    const w = this.world;
    const p = w && w.profile;
    if (!p) return false;
    return p.tutorialDue === true && p.hasCompletedTutorial !== true && !(typeof w.tutorialDoneLocal === 'function' && w.tutorialDoneLocal());
  }

  /** Geri tuşu için: kilit açıkken ana menüde geri tuşu bir şey yapmaz. */
  tutLocked() { return this._tutLockOn === true; }

  _buildTutLock() {
    this.tutVeil = [0, 1, 2, 3].map(() => {
      const r = rect(this, 0, 0, 10, 10, THEME.shadow, 0.66, 40);
      r.setInteractive();
      return r;
    });
    this._tutLockOn = false;
    for (const r of this.tutVeil) r.setVisible(false);
  }

  _layoutTutLock() {
    if (!this.tutVeil || !this._bigRect) return;
    const W = this.w; const H = this.h;
    const b = this._bigRect;
    const x0 = Math.max(0, b.x - 10); const x1 = Math.min(W, b.x + b.w + 10);
    const y0 = 8 + 76 + 6;                      // başlık bandının üstü (profil kartının altı)
    const y1 = Math.min(H, b.y + b.h + 10);
    const rects = [[0, 0, W, y0], [0, y1, W, H - y1], [0, y0, x0, y1 - y0], [x1, y0, W - x1, y1 - y0]];
    this.tutVeil.forEach((r, i) => {
      const [x, y, w, h] = rects[i];
      r.setPosition(x, y); this._resizeVeil(r, Math.max(1, w), Math.max(1, h));
    });
  }

  _resizeVeil(r, w, h) {
    r.setSize(w, h);
    if (r.input && r.input.hitArea && r.input.hitArea.setSize) r.input.hitArea.setSize(w, h);
  }

  _applyTutLock() {
    if (!this.tutVeil) return;
    const on = this._tutLocked();
    this._tutLockOn = on;
    for (const r of this.tutVeil) r.setVisible(on);
    if (this.rankedBtn) this.rankedBtn.bg.setAlpha(on ? 0.85 : 1);
  }

  _buildMisc() {
    this.connText = text(this, 12, 0, '', 11, THEME_CSS.textDim, true, 20);
    this.soundBtn = button(this, 'SES', 56, 44, () => this.volPanel && this.volPanel.toggle(), {
      size: 11, depth: 20, audio: this.audio,
    });
    this.settingsBtn = button(this, '', 48, 44, () => this._openSettings(), {
      size: 11, depth: 20, audio: this.audio, icon: 'gear', iconSize: 20,
    });
    this.warnDot = this.add.graphics().setDepth(22);   // misafir hesap rozeti (Ayarlar düğmesinin köşesinde)
    this.volPanel = this.audio ? new VolumePanel(this, this.audio, { depth: 90 }) : null;
    this.version = text(this, 0, 0, `v${APP_VERSION}`, 10, THEME_CSS.textMute, false, 20).setOrigin(1, 1);
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  /** Banner kaldırıldı (Revizyon 58): alttan ayrılan pay yok. */
  _inset() { return 0; }

  _layout() {
    const W = this.w;
    const H = this.h;
    this.bgRect.setSize(W, H);
    this._drawGrid();
    if (this.backdrop && (this.backdrop.w !== W || this.backdrop.h !== H)) this.backdrop.rebuild(W, H);

    // --- Alt: 5'li sekme çubuğu
    const gap = 6;
    const tabH = Math.max(52, Math.min(72, Math.round(H * 0.17)));
    const tabW = Math.floor((W - 16 - gap * (this.tabs.length - 1)) / this.tabs.length);
    const tabY = H - tabH - 6;
    this._tabTop = tabY;
    const tabFont = Math.max(9, Math.min(13, Math.round(tabW / 9)));
    this.tabs.forEach((t, i) => {
      t.btn.resize(tabW, tabH);
      t.btn.txt.setFontSize(tabFont);
      t.btn.setPos(8 + i * (tabW + gap), tabY);
    });

    // --- Orta: HIZLI MAÇ + DERECELİ (aynı boyut)
    const bigH = Math.max(46, Math.min(68, Math.round(H * 0.15)));
    const startW = Math.min(360, W - 48);
    const rankedH = bigH;
    const rankedW = startW;
    const rankedY = tabY - 10 - rankedH;
    const startH = bigH;
    const startY = rankedY - 8 - startH;
    this.startBtn.resize(startW, startH);
    this.startBtn.txt.setFontSize(Math.round(Math.min(26, 16 + startH * 0.14)));
    this.startBtn.setPos(Math.round((W - startW) / 2), startY);
    this.rankedBtn.resize(rankedW, rankedH);
    this.rankedBtn.txt.setFontSize(Math.round(Math.min(22, 14 + rankedH * 0.12)));
    this.rankedBtn.setPos(Math.round((W - rankedW) / 2), rankedY);
    this._bigRect = { x: Math.round((W - startW) / 2), y: startY, w: startW, h: startH };
    const lbW = Math.min(150, this._bigRect.x - 16);
    const lbShow = lbW >= 96;
    this.lobbyBtn.setVisible(lbShow);
    if (lbShow) { this.lobbyBtn.resize(lbW, startH); this.lobbyBtn.setPos(this._bigRect.x - 8 - lbW, startY); }

    // --- Başlık: kartın altı ile HIZLI MAÇ arasında
    const topFree = 8 + 76 + 6;
    const avail = Math.max(40, startY - 6 - topFree);
    const s = Math.max(14, Math.min(30, Math.floor(avail * 0.4)));
    this._layoutTitle(Math.round(topFree + avail / 2), s);

    // --- Profil kartı (sol üst)
    const cx = 8;
    const cy = 8;
    const cw = Math.min(260, W - 16);
    const ch = 76;
    this.card.setPosition(cx, cy).setSize(cw, ch);
    this.cardHit.setPosition(cx, cy).setSize(cw, ch);
    if (this.cardHit.input && this.cardHit.input.hitArea && this.cardHit.input.hitArea.setSize) this.cardHit.input.hitArea.setSize(cw, ch);
    this.badgeBox.setPosition(cx + 8, cy + 12);
    this.rankIc.setPosition(cx + 8 + 26, cy + 12 + 26);
    const tx = cx + 68;
    this._nameX = tx;
    this._nameY = cy + 7;
    this._nameMaxW = Math.max(60, cw - 68 - EDIT_HIT); // B2a: kalem dokunma alanı 48 px; isim altına girmez
    this.nameText.setPosition(tx, cy + 7);
    this.lvText.setPosition(tx, cy + 28);
    this.xpText.setPosition(cx + cw - 10, cy + 29);
    const barW = Math.max(60, cw - 68 - 10);
    this._xpBarW = barW;
    this.xpBar.bg.setPosition(tx, cy + 46).setSize(barW, 8);
    this.xpBar.fg.setPosition(tx, cy + 46);
    this.rankText.setPosition(tx, cy + 58);
    this._authW = barW;
    this._placeNameEdit();

    // --- Üst bar (sağ üst): [Jeton] [SES] [AYARLAR]
    const gx = W - 8 - this.settingsBtn.w;
    this.settingsBtn.setPos(gx, 6);
    if (this.settingsBtn.icon) this.settingsBtn.icon.setPosition(gx + this.settingsBtn.w / 2, 6 + this.settingsBtn.h / 2);
    this.soundBtn.setPos(gx - 8 - this.soundBtn.w, 6);
    const chipW = 118;
    const chipH = 36;
    const chipX = this.soundBtn.x - 8 - chipW;
    const chipY = 6 + Math.round((44 - chipH) / 2);
    this.tokenChip.setPosition(chipX, chipY).setSize(chipW, chipH);
    this.tokenIc.setPosition(chipX + 16, chipY + chipH / 2);
    this.tokenVal.setPosition(chipX + 30, chipY + chipH / 2);
    this.tokenPlus.setPosition(chipX + chipW - 30, chipY + 5);
    this.tokenPlusTxt.setPosition(chipX + chipW - 17, chipY + 5 + 12);
    this.tokenHit.setPosition(chipX, 4).setSize(chipW - 48, TOKEN_HIT_H);
    if (this.tokenHit.input && this.tokenHit.input.hitArea && this.tokenHit.input.hitArea.setSize) this.tokenHit.input.hitArea.setSize(chipW - 48, TOKEN_HIT_H);
    this.plusHit.setPosition(chipX + chipW - 48, 4).setSize(48, 48);
    if (this.plusHit.input && this.plusHit.input.hitArea && this.plusHit.input.hitArea.setSize) this.plusHit.input.hitArea.setSize(48, 48);
    this._drawWarnDot(gx + this.settingsBtn.w - 6, 10);
    if (this.volPanel) this.volPanel.placeTopRight(W - 8, 6 + 44 + 4, W, H);

    this.connText.setPosition(12, 8 + 76 + 4);
    this.version.setPosition(W - 10, tabY - 4);
    this._layoutOffers(tabY);
    this._layoutTutLock();
    this._drawBadges();
  }

  /** Kalem düğmesi kartın sağ üst KÖŞESİNDE; ad kalemin soluna sığdırılır. */
  _placeNameEdit() {
    if (!this.editBox || this._nameX === undefined) return;
    fitText(this.nameText, this._nameMaxW || 120, 0.65);
    const cw = Math.min(260, this.w - 16);
    const bx = 8 + cw - 26 - 6;
    const by = 8 + 6;
    this.editBox.setPosition(bx, by);
    this.editIc.setPosition(bx + 13, by + 13);
    const hx = 8 + cw - EDIT_HIT;
    this.editHit.setPosition(hx, 8).setSize(EDIT_HIT, EDIT_HIT);
    if (this.editHit.input && this.editHit.input.hitArea && this.editHit.input.hitArea.setSize) this.editHit.input.hitArea.setSize(EDIT_HIT, EDIT_HIT);
  }

  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._layout();
    this._refresh();
  }

  /** 6B: sekme ikonunun sağ üst köşesinde mat kehribar kare + sayı (1-9, 9+). */
  _drawBadges() {
    const g = this.badgeGfx;
    if (!g || !this.tabs) return;
    g.clear();
    for (const t of this.tabs) {
      const n = this._badges ? this._badges[t.key] : 0;
      const label = badgeLabel(n);
      const txt = this.badgeTxt[t.key];
      txt.setText(label).setVisible(!!label);
      if (!label) continue;
      const w = label.length > 1 ? BADGE_SIZE + 6 : BADGE_SIZE;
      const bx = t.btn.x + t.btn.w - w - 3;
      const by = t.btn.y + 3;
      g.fillStyle(0x0d100b, 1);
      g.fillRect(bx - 1, by - 1, w + 2, BADGE_SIZE + 2);
      g.fillStyle(THEME.gold, 1);
      g.fillRect(bx, by, w, BADGE_SIZE);
      txt.setPosition(bx + w / 2, by + BADGE_SIZE / 2);
    }
  }

  // -------------------------------------------------------------------
  // GÜNCELLEME
  // -------------------------------------------------------------------
  _refresh() {
    if (this._warnPos) this._drawWarnDot(this._warnPos.x, this._warnPos.y);
    const w = this.world;
    const p = w.profile;
    const rank = w.getRank();

    this.nameText.setText(p.name);
    this._placeNameEdit();
    this.lvText.setText(`SEVİYE ${w.getLevel()}`);
    this.rankText.setText(rank.rankName);
    setIcon(this.rankIc, rankIconId(rank.rankIndex), THEME.greenSoft);
    this.xpBar.setRatio(rank.progress);
    this.xpBar.bg.setSize(this._xpBarW || 150, 8);
    this.xpBar.fg.setSize(Math.max(1, Math.round((this._xpBarW || 150) * rank.progress)), 8);
    this.xpText.setText(rank.isMax ? 'MAKS' : `${formatNumber(rank.xpIntoRank)} / ${formatNumber(rank.xpForNext)} XP`);
    this.tokenVal.setText(formatNumber(p.tokens));

    // DERECELİ düğmesi: kilitliyken Seviye şartı, açıkken lig adı
    const lg = w.getRankedInfo();
    const unlocked = w.isRankedUnlocked();
    this._marshal = unlocked && lg.isMarshal;
    this.nameText.setColor(this._marshal ? PAL_CSS.warn : THEME_CSS.text);
    // Revizyon B2a: sunucu "ranked" özelliğini kapattıysa (VANTAGE_FLAGS_OFF) düğme ÖNCEDEN gri: kilitle aynı görünüm, "ŞU AN KAPALI"
    // Revizyon B2c: gri nedeni artık üç durum: kapalı (live.off) / bakım / bilgi yok (hello gelmedi); etiket durumdan
    const rankedOpen = unlocked && !w.isFeatureOff('ranked');
    this.rankedBtn.setLabel(
      !unlocked
        ? `DERECELİ  •  SEVİYE ${RANKED.unlockLevel}  (şu an ${w.getLevel()})`
        : rankedOpen ? `DERECELİ  •  ${lg.label}` : `DERECELİ  •  ${w.featureOffLabel('ranked')}`
    );
    this.rankedBtn.setIcon(rankedOpen ? 'swords' : 'lock');
    if (this.rankedBtn.icon) this.rankedBtn.icon.setAlpha(rankedOpen ? 1 : 0.7);
    this.rankedBtn.setFill(rankedOpen ? SECTIONS.ranked.deep : COLORS.btn);
    this.rankedBtn.txt.setAlpha(rankedOpen ? 1 : 0.7);

    this.startBtn.setLabel(this._tutLocked() ? 'EĞİTİMİ BAŞLAT' : 'HIZLI MAÇ');
    // Revizyon B2c: yeni maç / eğitim bakımda reddedilir, bilgi yokken de pasif: düğme gri (dokununca neden söylenir, ağ isteği yok)
    this._playOff = w.isFeatureOff('play');
    this.startBtn.setFill(this._playOff ? COLORS.btn : THEME.greenDeep);
    this.startBtn.txt.setAlpha(this._playOff ? 0.7 : 1);
    this._refreshLobbyBtn();
    this._refreshOffers();
    this._applyTutLock();
    // Günlük ödül / teklif hazırsa mağaza sekmesinde hediye simgesi
    const dailyReady = this.world.network && this.world.network.status === NET_STATUS.CONNECTED && !p.loginClaimedToday;
    const offerReady = this.world.getOfferBadge() > 0;
    this.storeBtn.setIcon(dailyReady || offerReady ? 'gift' : 'store');
    this.storeBtn.setLabel('MAĞAZA');
    this.questBtn.setLabel('GÖREVLER');
    this.seasonBtn.setLabel(SECTIONS.season.label);

    // 6B: bildirim sayıları (toplanmayı bekleyen görev / başarım; hazır sezon kademesi)
    this._badges = {
      season: this.world.getSeasonClaimable(),
      store: 0,
      inventory: 0,
      quests: this.world.getClaimable().total,
      leaderboard: 0,
      social: this.world.getFriendInCount(), // Revizyon B2b-4: yanıt bekleyen arkadaş isteği
    };
    this._drawBadges();

    this._refreshSound();
    this._refreshConnection();
    this._checkLevelUp();
  }

  _refreshSound() {
    if (!this.audio) return;
    const muted = this.audio.isMuted();
    this.soundBtn.setLabel(muted ? 'SES X' : 'SES');
    this.soundBtn.setFill(muted ? COLORS.btn : COLORS.btnGood);
  }

  _refreshConnection() {
    const s = this.network.status;
    let label = 'Sunucu: bağlanılıyor…';
    let color = THEME_CSS.goldSoft;
    if (s === NET_STATUS.CONNECTED) { label = 'Sunucu: bağlı'; color = THEME_CSS.greenSoft; }
    else if (s === NET_STATUS.OFFLINE) { label = 'Sunucu: çevrimdışı'; color = THEME_CSS.redSoft; }
    else if (s === NET_STATUS.RECONNECTING) { label = 'Sunucu: yeniden bağlanılıyor…'; color = THEME_CSS.goldSoft; }
    const diag = s !== NET_STATUS.CONNECTED && this.network.diagText ? this.network.diagText() : '';
    if (diag) label += `  (${diag})`;
    this.connText.setText(label).setColor(color);
  }

  // -------------------------------------------------------------------
  // SEVİYE ATLAMA (7A): sakin kart; konfeti / patlama YOK
  // -------------------------------------------------------------------
  _checkLevelUp() {
    if (!this._alive || !this.world) return;
    const lv = this.world.getLevel();
    let seen = this._lvPending !== undefined ? this._lvPending : readSeenLevel();
    if (seen === null || seen === undefined) { writeSeenLevel(lv); return; } // ilk açılış: eski seviye için kart gösterme
    if (lv < seen) { writeSeenLevel(lv); this._lvPending = undefined; return; }
    if (lv === seen) return;
    if (this._busy || !this.modal || this.modal.isOpen) { this._lvPending = seen; return; } // sonra yeniden denenir
    this._lvPending = undefined;
    writeSeenLevel(lv);
    this.showLevelUp(lv, seen);
  }

  /** Ekran ortasında tek kart: SEVİYE N, rütbe rozeti + adı, ödül satırı, tek "TAMAM". */
  showLevelUp(level, from) {
    if (!this.modal) return null;
    const rank = this.world.getRank();
    const gift = levelGiftTokens(from, level);
    const newRank = rank.rankIndex + 1 > from;
    const pw = Math.min(300, this.w - 24);
    const ph = Math.min(this.h - 12, 232);
    const { add, px, py } = this.modal._frame(pw, ph, `SEVİYE ${level}`, PAL.info);
    const d = this.modal.depth;
    const cx = px + pw / 2;
    const badge = add(rect(this, cx - 32, py + 50, 64, 64, THEME.panel, 1, d + 2, THEME.greenSoft));
    const icon = add(makeIcon(this, rankIconId(rank.rankIndex), cx, py + 82, 44, THEME.greenSoft).setDepth(d + 3));
    const rankTxt = add(text(this, cx, py + 122, newRank ? `YENİ RÜTBE: ${rank.rankName}` : rank.rankName, 15, THEME_CSS.greenSoft, true, d + 3)).setOrigin(0.5, 0);
    const rewardStr = gift > 0 ? `Ödül: +${gift} Jeton` : 'Ödül: yok';
    const rewardTxt = add(text(this, cx, py + 146, rewardStr, 13, gift > 0 ? THEME_CSS.iceSoft : THEME_CSS.textDim, true, d + 3)).setOrigin(0.5, 0);
    const ok = add(button(this, 'KAPAT', pw - 32, 44, () => this.modal.close(), { depth: d + 3, size: 14, audio: this.audio }));
    ok.setPos(px + 16, py + ph - 56);
    this.modal.state.buttons = [ok];
    this.modal.state.kind = 'levelup';
    this.modal.state.levelUp = { level, gift, newRank, badge, icon, rankTxt, rewardTxt };
    if (this.audio && this.audio.play) this.audio.play('coin');
    this._levelUpFx({ badge, icon, rankTxt, rewardTxt, gift });
    return this.modal.state;
  }

  /**
   * Revizyon 64 (C): seviye atlama töreni (konfeti YOK): rozet 350 ms'de sıçrar (0,4 -> 1,12 -> 1), rütbe ve ödül satırı 100 ms
   * aralıkla belirir, ödül jetonları (en çok 5) üstteki sayaca uçar. Hareketi azalt: hepsi sabit.
   */
  _levelUpFx({ badge, icon, rankTxt, rewardTxt, gift }) {
    const e = this.econ;
    if (!e) return;
    e.medalPop(badge);
    e.medalPop(icon);
    [rankTxt, rewardTxt].forEach((t, i) => {
      if (!t || !t.setAlpha || runtime.reduceMotion) return;
      t.setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, duration: 120, delay: 350 + i * 100 });
    });
    if (gift > 0 && rewardTxt) {
      e.coins({ x: rewardTxt.x, y: rewardTxt.y + 8 }, { x: this.w - 60, y: 22 }, gift * 1000, null, 'token');
    }
  }

  // -------------------------------------------------------------------
  // ANDROID GERİ (9B): ilk basış uyarı, 2 sn içinde ikinci basış çıkış
  // -------------------------------------------------------------------
  /** @returns {boolean} true: çıkış onaylandı (ikinci basış); false: uyarı gösterildi */
  confirmExit() {
    const now = Date.now();
    if (this._exitArmedAt && now - this._exitArmedAt <= EXIT_CONFIRM_MS) {
      this._exitArmedAt = 0;
      return true;
    }
    this._exitArmedAt = now;
    if (this.toasts) this.toasts.show('Çıkmak için tekrar bas', 'info', EXIT_CONFIRM_MS);
    return false;
  }

  // -------------------------------------------------------------------
  // EYLEMLER
  // -------------------------------------------------------------------
  _start() {
    if (this._busy) return;
    if (this._partyRedirect()) return;
    if (this.world.isFeatureOff('play')) { this.toasts.show(this.world.featureOffText('play'), 'warn'); return; } // Revizyon B2c: gri düğme, ağ isteği yok
    fadeTo(this, 'GameScene', { mode: 'casual' }); // GameScene lobiye girer
  }

  /** Başkalarıyla dolu bir lobideyken tek başına kuyruğa girilmez: maç lobiden başlatılır (lobiden ayrılmak serbest). */
  _partyRedirect() {
    const pt = this.world.party;
    if (!pt || pt.members.length < 2) return false;
    this.toasts.show('Lobideyken maç Sosyal > LOBİ ekranından başlatılır.', 'info');
    this._openLobby();
    return true;
  }

  // ---- LOBİ (Revizyon 94)
  _openLobby() {
    if (this._busy || this._tutLocked() || (this.modal && this.modal.isOpen)) return;
    fadeTo(this, 'SocialScene', { tab: 'lobby' });
  }

  /** LOBİ düğmesi etiketi: lobideyken üye sayısı, davet varken DAVET (n). */
  _refreshLobbyBtn() {
    if (!this.lobbyBtn) return;
    const w = this.world;
    const live = w.partyInvites.filter((iv) => iv.expiresAt > Date.now()).length;
    let label = 'LOBİ';
    if (w.party) label = `LOBİ ${w.party.members.length} / ${w.party.cap}`;
    else if (live) label = `DAVET (${live})`;
    this.lobbyBtn.setLabel(label);
    this.lobbyBtn.setFill(w.party || live ? THEME.greenDeep : SECTIONS.social.deep);
  }

  /** Gelen lobi davetini sor (her davet bir kez): KATIL -> lobiye geçilir, REDDET -> reddedilir. */
  _promptInvite() {
    if (this.world.party) return; // zaten bir lobide: yeni davet Sosyal > LOBİ'de beklemez, sorulmaz
    const iv = this.world.nextInvitePrompt();
    if (!iv) return;
    const again = () => { this._partyDirty = true; };
    this.modal.confirm({
      title: 'LOBİ DAVETİ',
      body: `${iv.fromName} lobiye çağırıyor.\n${PARTY_MODE_LABEL[iv.mode] || 'LOBİ'}  •  ${iv.members} / ${iv.cap} kişi`,
      yesLabel: 'KATIL', noLabel: 'REDDET',
      onYes: async () => {
        const res = await this.world.partyAct({ action: 'respond', partyId: iv.partyId, accept: true });
        if (!this._alive) return;
        if (res.ok) fadeTo(this, 'SocialScene', { tab: 'lobby' });
        else { this.toasts.show(partyReasonText(res), 'info'); again(); }
      },
      onNo: async () => { await this.world.partyAct({ action: 'respond', partyId: iv.partyId, accept: false }); again(); },
    });
  }

  _openRanked() {
    if (this._busy || (this.modal && this.modal.isOpen)) return;
    if (this.world.isFeatureOff('ranked')) { this.toasts.show(this.world.featureOffText('ranked'), 'warn'); return; } // Revizyon B2a / B2c: gri düğme, ağ isteği yok
    fadeTo(this, 'RankedScene');
  }

  _startRanked() {
    if (this._busy) return;
    if (this._partyRedirect()) return;
    const w = this.world;
    if (!w.isRankedUnlocked()) {
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.toasts.show(
        `Ranked Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${w.getLevel()}). ` +
        `${left} seviye kaldı — normal maç oynayarak XP kazan.`,
        'warn'
      );
      return;
    }
    if (w.isFeatureOff('ranked')) { this.toasts.show(w.featureOffText('ranked'), 'warn'); return; } // Revizyon B2a / B2c
    fadeTo(this, 'GameScene', { mode: 'ranked' });
  }

  /** tab verilirse Mağaza o sekmede açılır ('tokens': Jeton "+" düğmesi). */
  _openStore(tab) {
    if (this._busy) return;
    if (typeof tab === 'string') fadeTo(this, 'StoreScene', { tab });
    else fadeTo(this, 'StoreScene');
  }

  _openInventory() { if (!this._busy) fadeTo(this, 'InventoryScene'); }
  _openQuests() { if (!this._busy) fadeTo(this, 'QuestScene'); }
  _openSeason() { if (!this._busy) fadeTo(this, 'SeasonScene'); }
  _openProfile() { if (!this._busy) fadeTo(this, 'ProfileScene'); }
  _openSocial() { if (!this._busy) fadeTo(this, 'SocialScene'); }
  _openLeaderboard() { if (!this._busy) fadeTo(this, 'LeaderboardScene'); }
  _openSettings() { if (!this._busy) fadeTo(this, 'SettingsScene'); }

  _editor() {
    if (!this._nameEditor) {
      this._nameEditor = new NameEditor({
        scene: this, world: this.world, modal: this.modal, toasts: this.toasts, audio: this.audio,
        canStart: () => !this._busy,
        onDone: () => { if (this._alive) this._refresh(); },
      });
    }
    return this._nameEditor;
  }

  _rename() {
    if (this._busy || this._renaming) return;
    this._editor().start();
  }

  _askName() { this._editor().ask(this.world.profile.name); }

  async _submitName(input) {
    this._renaming = true;
    try { await this._editor().submit(input); } finally { this._renaming = false; }
  }

  /** Misafir hesapta Ayarlar düğmesinin köşesinde küçük, mat kehribar rozet. */
  _drawWarnDot(x, y) {
    const g = this.warnDot;
    if (!g) return;
    this._warnPos = { x, y };
    g.clear();
    if (!this.auth || this.auth.isSignedIn) return;
    g.fillStyle(0x0d100b, 1);
    g.fillRect(x - 6, y - 6, 12, 12);
    g.fillStyle(THEME.gold, 1);
    g.fillRect(x - 4, y - 4, 8, 8);
  }

  /** Eğitim bittiyse ve hesap hâlâ misafirse, cihazda BİR KEZ uyarı penceresi. */
  _scheduleGuestWarning() {
    if (!this.auth || !this.time || !this.time.delayedCall) return;
    this.time.delayedCall(this._entry ? 1500 : 800, () => this._maybeGuestWarning());
  }

  _maybeGuestWarning() {
    if (!this._alive || !this.modal || this.modal.isOpen || this._busy) return;
    const w = this.world;
    const tutorialDone = !!w && (w.profile.hasCompletedTutorial === true || (typeof w.tutorialDoneLocal === 'function' && w.tutorialDoneLocal()));
    if (!tutorialDone || !shouldWarnGuest(this.auth)) return;
    this.modals.guestWarning({
      onLink: () => {
        this._busy = true;
        runLinkFlow({ auth: this.auth, modals: this.modals, toasts: this.toasts, audio: this.audio })
          .finally(() => { this._busy = false; if (this._alive) this._drawWarnDot(this._warnPos.x, this._warnPos.y); });
      },
    });
  }

  /** HIZLI MAÇ çerçevesi: düğmenin DIŞINDA 3 px aralıkta SABİT zeytin-haki çerçeve + köşe parantezleri. */
  _drawStartRing() {
    const b = this.startBtn;
    const g = this.startRing;
    if (!b || !g) return;
    const vis = b.bg.visible !== false;
    if (g.visible !== vis) g.setVisible(vis);
    if (!vis) return;
    const key = `${b.x}|${b.y}|${b.w}|${b.h}`;
    if (key !== this._ringKey) {
      this._ringKey = key;
      g.clear();
      const x = b.x - 3;
      const y = b.y - 3;
      const w = b.w + 6;
      const h = b.h + 6;
      g.lineStyle(2, THEME.green, 1);
      g.strokeRect(x, y, w, h);
      g.lineStyle(3, THEME.greenSoft, 1);
      const k = Math.min(14, Math.floor(h / 3));
      g.lineBetween(x, y + k, x, y); g.lineBetween(x, y, x + k, y);
      g.lineBetween(x + w - k, y, x + w, y); g.lineBetween(x + w, y, x + w, y + k);
      g.lineBetween(x, y + h - k, x, y + h); g.lineBetween(x, y + h, x + k, y + h);
      g.lineBetween(x + w - k, y + h, x + w, y + h); g.lineBetween(x + w, y + h, x + w, y + h - k);
    }
    g.setAlpha(this._playOff ? 0.4 : 1); // Revizyon B2c: düğme gri iken çerçeve de soluk
  }

  update(time) {
    if (this.backdrop) this.backdrop.update(time);
    this.toasts.update(time, this.w / 2, (this._tabTop || this.h) - 10);
    this._drawStartRing();
    if (this.offerSlots && time - (this._offerTick || 0) > 30000) { this._offerTick = time; this._refreshOffers(); } // geri sayım metni yarım dakikada bir tazelenir (≤3 Hz kuralı)
    if (this._lvPending !== undefined && this.modal && !this.modal.isOpen && !this._busy) this._checkLevelUp();
    if (!this._popupDone) this._tickOfferPopup(time);
    if (this._partyDirty && this.modal && !this.modal.isOpen && !this._busy && !this._tutLocked() && this._lvPending === undefined) { this._partyDirty = false; this._promptInvite(); }
    if (!this._marshal) {
      this.nameFlame.clear();
    } else {
      const ft = flameTick(this, time);
      if (ft !== null) {
        this.nameFlame.clear();
        const nw = Math.max(60, this.nameText.width);
        drawFlameFrame(this.nameFlame, this.nameText.x - 5, this.nameText.y - 2, nw + 10, this.nameText.height + 4, ft, { flameHeight: 12 });
      }
    }
  }
}
