// =====================================================================
// VANTAGE: World PvP - js/scenes/StoreScene.js
// Kozmetik Mağaza ("premium vitrin").
//
//   İKİ SEVİYELİ SEKME: üstte 9 grup, grubun altında alt sekmeler.
//     VİTRİN    : GÜNÜN TEKLİFİ (%50, geri sayımlı) + öne çıkan Jeton paketleri
//     TEKLİF    : Başlangıç Paketi ($2.99), Haftalık Teklif ($4.99), Maaş Kartı ($4.99, 30 gün) + ARŞİV (biten sezonların münhasır ürünleri, Jeton)
//     JETON     : IAP paketleri (EN POPÜLER / EN AVANTAJLI rozetli, $4.99 = "ELİT + 100 JETON", $9.99 = "KOMUTA + 100 JETON" plakası), "İlk Satın Alıma %50 Bonus (en fazla 750)",
//                 "Destekçi Paketi", "Satın Alımları Geri Yükle"
//     BAYRAK    : ülkeler (197) · tarihi · efsanevi
//     KİMLİK    : amblem · unvan · çerçeve · kart zemini
//     HARİTA    : sınır · iz · toprak deseni · harita teması (yalnızca sen görürsün)
//     EFEKT     : bomba · bina teması · zafer teması · elenme efekti
//     SETLER    : temalı paketler (eksik parçaların %75'i; tam set hepsini kuşanır)
//
//   Ürün üç yoldan edinilir: Jeton ile satın al · KAZAN (maç/zafer/seviye/lig;
//   otomatik açılır, satılmaz) · eski Ranked lig kilidi.
//
//   VİTRİN ÖZELLİKLERİ
//     1) GÜNÜN TEKLİFİ: her gün (Türkiye saati) bir bayrak / çerçeve / amblem %50 (js/data/deals.js).
//        Fiyatı SUNUCU uygular; istemci yalnızca gösterir. Kendi sekmesindeki kartında da
//        "-%50 TEKLİF" etiketi ve indirimli fiyat görünür.
//     2) ÖNİZLEME: bayrağa / isim çerçevesine dokununca satın almadan önce mini harita
//        sahnesinde (kendi toprağın, plaka, birlik) nasıl duracağı gösterilir.
//     3) ROZETLER: EN POPÜLER / EN AVANTAJLI (paketler), GÜNÜN TEKLİFİ, LİMİTLİ (kısıtlı ürünler).
//     4) SATIN ALMA ŞÖLENİ: konfeti + "çınlama" sesi + ürün parlayarak ilgili sekmeye (envantere) uçar.
//     5) "Jetonun Yetmiyor" uyarısı -> JETON AL (önerilen paket vurgulanır) ve her sekmede sağ altta
//        sabit "REKLAM İZLE" düğmesi.
//
//   PERFORMANS: Bayrak gridi sanal kaydırma kullanır; ekrandaki kartlar
//   kadar nesne oluşturulur ve kaydırdıkça yeniden kullanılır.
//   Kaydırma: parmakla sürükle (atalet var). Kısa dokunuş: satın al / kuşan.
//
//   Başlık ve sekme çubuğu opak çizilir ve listenin üstünde durur; liste
//   altlarından kayar. Dokunuş eşleştirmesi elle yapılır.
// =====================================================================
import Phaser from 'phaser';
import { TOUCH, applySafeViewport } from '../ui/Layout.js';
import { ADS, IAP, STORE_CONFIG, FREE_TOKENS, RANKED, msUntilDayEnd } from '../config.js';
import { timeLeftText } from '../data/offerCard.js';
import { getFlagsByType, drawFlag, getFlag, RARITY } from '../data/flags.js';
import {
  COSMETIC_TYPES, COSMETIC_RARITY, COSMETIC_SETS, SELF_ONLY_SLOTS,
  getCosmeticsByType, getCosmetic, cosmeticLock, earnText, setMissingItems, setPrice, isLimitedItem,
  isPrestigeItem,
} from '../data/cosmetics.js';
import { dealForDate, dealDateKey, msUntilDealEnd, formatCountdown } from '../data/deals.js';
import {
  drawNameFrame, drawEmblemBadge, drawBorderPreview, drawTrailPreview,
  drawPatternPreview, drawCardBackdrop, drawBlastPreview, drawBldgPreview,
  drawPaletteChips, drawMapThemePreview, drawShipPreview,
} from '../ui/CosmeticArt.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { IAP_REASON_TEXT, ticketLabel } from '../systems/IAP.js';
import { TR } from '../i18n/tr.js';
import { groupThousands } from '../utils/format.js';
import { OFFERS, isOfferProduct } from '../data/offers.js';
import { ADS_REASON_TEXT } from '../utils/Ads.js';
import { ModalHost } from '../ui/Modal.js';
import { AuthModals, runLinkFlow, shouldWarnGuest } from '../ui/AuthModals.js';
import { FONT, RES, COLORS, text, title as title_, rect, button, fitText, ToastManager, dimOff } from '../ui/Widgets.js';
import { makeEmblemGlyph, setEmblemGlyph, setEmblemGlyphSize, emblemInk } from '../ui/EmblemIcons.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { fs, weightFor, THEME, THEME_CSS, onFill, readable } from '../ui/Theme.js';
import { makeIcon, drawIcon } from '../ui/Icons.js';
import { BADGE_STYLES, drawBadge, Burst } from '../ui/Neon.js';
import { cssColor, PAL_CSS, PAL, plate, accentFor } from '../ui/Plates.js';
import { Stamp } from '../ui/Stamp.js';
import { EconomyFx } from '../ui/EconomyFx.js';
import {
  TAB_ICONS, TAB, rarityTag, needsConfirm, stripLayout, tabWidths, clampScroll, ensureVisible, edges,
  cardGrid, CARD, ANGLES, nextAngle, swipeDir, hasAngles, sheetRect, breathAlpha, tabBadges, pivotXform,
  dealHeroH, dealProgress, isLastHours, calendarCells, calendarLayout,
} from '../ui/StoreUi.js';
import { sortStoreItems, nextSortMode, SORT_LABELS } from '../ui/StoreSort.js';
import { EMOTES, emotePrice } from '../data/emotes.js';
import { fadeIn } from '../utils/Transitions.js';
import { NET_STATUS } from '../systems/Emitter.js';
import { runtime, previewTick } from '../ui/UiRuntime.js';

/** Prestij kart çerçevesinin "nefes" döngüsü (saniye): yavaş, sönük (Revizyon 51). */
export const PRESTIGE_BREATH_S = 3.5;

const HEADER_H = 50;
const TAB_H = TAB.h;   // Revizyon 65: simge + yazı için 48 px
const SUB_H = TAB.subH;
const SET_W = 156;
const SET_H = 128;

const CARD_W = 112;  // Revizyon 65: varsayılan; gerçek genişlik cardGrid() ile ekrana göre (telefonda 3 sütun)
const CARD_H = CARD.h;
const GAP = 8;
/** Izgaranın en üstündeki SIRALA şeridi (yükseklik + altındaki boşluk). */
const SORT_CHIP_H = 44;   // Revizyon 37: parmak için en az 44 px (eskiden 30)
const SORT_H = SORT_CHIP_H + 8;

/** Sağ alttaki sabit "Reklam İzle" düğmesi için içeriğin altında bırakılan boşluk. */
const AD_PAD = 64;
const AD_MAX_W = 440; // Revizyon 98: REKLAM İZLE geniş kart-düğme (sayfa genişliğine uyar, en çok bu kadar)
const AD_H = 60;

const GROUPS = [
  { id: 'featured', label: 'VİTRİN', tabs: ['featured'] },
  { id: 'offers', label: 'TEKLİF', tabs: ['offers'] },
  { id: 'flag', label: 'BAYRAK', tabs: ['country', 'historical', 'legendary'] },
  { id: 'identity', label: 'KİMLİK', tabs: ['emblem', 'title', 'frame', 'card'] },
  { id: 'map', label: 'HARİTA', tabs: ['border', 'trail', 'pattern', 'maptheme', 'wship', 'tship', 'lship', 'ship'] },
  { id: 'fx', label: 'EFEKT', tabs: ['blast', 'bldg', 'victory', 'elim'] },
  { id: 'emote', label: 'TEPKİ', tabs: ['emote'] },
  { id: 'sets', label: 'SET', tabs: ['sets'] },
  { id: 'tokens', label: 'JETON', tabs: ['tokens'] },
];
const GROUP_OF = {};
for (const g of GROUPS) for (const t of g.tabs) GROUP_OF[t] = g;
/** Alt sekme etiketleri (grup etiketiyle çakışmasın diye kısa tutulur). */
const TAB_LABELS = {
  country: 'ÜLKELER', historical: 'TARİHİ', legendary: 'EFSANEVİ',
  emblem: 'AMBLEM', title: 'UNVAN', frame: 'ÇERÇEVE', card: 'KART',
  border: 'SINIR', trail: 'İZ', pattern: 'DESEN', maptheme: 'TEMA', wship: 'DEVRİYE', tship: 'KARGO', lship: 'ÇIKARMA', ship: 'FİLO',
  blast: 'BOMBA', bldg: 'BİNA', victory: 'ZAFER', elim: 'ELENME',
};
const isSetItem = (item) => !!item && Array.isArray(item.items);
/** SETLER listesi: 3 ULTRA SET (MİTİK, 12 parça, sabit 20.000 Jeton) en üstte, ardından 20 normal set. */
const SET_LIST = Object.freeze([...COSMETIC_SETS.filter((x) => x.ultra), ...COSMETIC_SETS.filter((x) => !x.ultra)]);
/** Satın alma ekranında tam sayı: 1.050 (yuvarlanmış "1.1K" yanıltıcı olur). */
const exact = (n) => groupThousands(n);
const LEAGUE_NAMES = RANKED.leagues.map((l) => l.name);
const isCosmeticItem = (item) => !!item && Object.prototype.hasOwnProperty.call(COSMETIC_TYPES, item.type);
const rarityOf = (item) => (isCosmeticItem(item) ? COSMETIC_RARITY[item.rarity] : RARITY[item.type]);
/** Nadirlik rengi (çizgi / şerit) ve koyu zeminde okunur yazı rengi. */
const rarityInk = (rar) => cssColor(readable(rar.color));
const typeLabelOf = (item) => (isCosmeticItem(item) ? COSMETIC_TYPES[item.type].short : 'Bayrak');
const STROKE = THEME.line; // kart / panel kenarı: paslı metal grisi
const OWN_FILL = THEME.camo; // önizleme sahnesinde "senin toprağın": kamuflaj yeşili
/** Başarı kartı dolgusu (koyu zeytin; üstündeki açık haki yazı >= 7:1). */
const OK_FILL = 0x1f2410;

export class StoreScene extends Phaser.Scene {
  constructor() {
    super({ key: 'StoreScene' });
  }

  /** Açılış verisi: { tab } ile belirli bir sekmeyle açılır (ör. Jeton sekmesi). Geçersiz sekme yok sayılır. */
  init(data) {
    const t = data && data.tab;
    this._initTab = typeof t === 'string' && GROUP_OF[t] ? t : null;
    // Revizyon 97: menü teklif kartından gelen SATIN AL (yalnızca bilinen ürün kimlikleri; satın almayı yine sunucu doğrular)
    const b = data && data.buy;
    this._initBuy = typeof b === 'string' && (isOfferProduct(b) || b === STORE_CONFIG.removeAds.id) ? b : null;
  }

  /** Şimdiki zaman (ms). Testlerde ezilebilir. */
  nowMs() { return Date.now(); }

  // -------------------------------------------------------------------
  // OLUŞTURMA
  // -------------------------------------------------------------------
  create() {
    this.world = this.registry.get('world');
    this.iap = this.registry.get('iap');
    this.ads = this.registry.get('ads');
    this.audio = this.registry.get('audio');

    this._applySafe();
    // Mağazaya girince önce vitrin (Günün Teklifi); menüdeki Jeton düğmesi / isim değişikliği 'tokens' sekmesini ister
    this.tab = this._initTab || 'featured';
    this._lastSub = {};
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._hits = [];
    this._modal = null;
    this._busy = null;
    this._tokenH = 0;
    this._featH = 0;
    this._emoteH = 0;
    this._offersH = 0;
    this._archPage = 0;
    this._offerLabels = [];
    this._grid = null;
    this._sortMode = 'asc'; // Revizyon 36: varsayılan UCUZDAN PAHALIYA (her sekmede geçerli, sahne boyunca hatırlanır)
    this._unsubs = [];
    this._badges = [];
    this._dealArt = null;
    this._dealLabel = null;
    this._previewAnim = null;
    this._suggestId = null;
    this._buyFrom = null;
    this._lastTick = -1e9;
    this._deal = dealForDate(dealDateKey(this.nowMs()));

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);

    // Kayan içerik
    this.content = this.add.container(0, this._top()).setDepth(5);
    this.tokenView = this.add.container(0, 0);
    this.featView = this.add.container(0, 0);
    this.gridView = this.add.container(0, 0);
    this.emoteView = this.add.container(0, 0); // İşaretler sekmesi (sayfa türü)
    this.offersView = this.add.container(0, 0); // Teklifler sekmesi (Başlangıç / Haftalık / Maaş Kartı / Arşiv; sayfa türü)
    this.content.add([this.tokenView, this.featView, this.emoteView, this.offersView, this.gridView]);
    this._page = this.tokenView;

    this.burst = new Burst(this, 96);
    this.stamp = new Stamp(this, { depth: 120 });
    this.econ = new EconomyFx(this, { depth: 121 }); // Revizyon 64: günlük sandık, para uçuşu, ödül yazısı

    this._buildHeader();
    this._buildAdButton();
    this._layoutAll();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._unsubs.push(this.world.on('profile', () => this._onProfileChanged()));
    this._unsubs.push(this.world.on('live', () => this._onProfileChanged())); // Revizyon B2a: kapalı özellik bilgisi gelince düğmeler gri çizilir
    // Yerel profil eski olabilir (başka cihaz / sunucu sıfırlama): sunucu cüzdanını yenile
    this.world.network.refreshAccount();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
    if (this._initBuy) {
      const id = this._initBuy;
      this._initBuy = null;
      this.time.delayedCall(350, () => { if (id === STORE_CONFIG.removeAds.id) this._buyRemoveAds(); else this._buyOffer(id); });
    }
  }

  _cleanup() {
    if (this.modal) this.modal.close();
    this.modal = null;
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    this._closeModal();
    this._hideBusy();
    if (this.burst) this.burst.destroy();
    if (this.stamp) this.stamp.destroy();
    if (this.econ) this.econ.destroy();
    if (this.toasts) this.toasts.destroy();
  }

  // -------------------------------------------------------------------
  // BAŞLIK + SEKMELER
  // -------------------------------------------------------------------
  _buildHeader() {
    buildHeaderBar(this, { section: 'store', title: 'MAĞAZA', height: this._top() });
    this.sub = text(this, 0, 0, '', 10, THEME_CSS.textDim, false, 22);
    this.balance = text(this, 0, 0, '', 18, THEME_CSS.iceSoft, true, 22).setOrigin(1, 0);
    this.balanceIc = makeIcon(this, 'token', 0, 0, 20, THEME.ice).setDepth(22);

    // Üst satır: gruplar (tek satır, yatay kaydırma; JETON sağa sabit). Alt satır: seçili grubun sekmeleri (kaydırılabilir).
    // Revizyon 65: düğmeler dokunuşta HEMEN çalışmaz; parmak kalkınca (kaydırma değilse) sekme değişir (_tabPress / _onUp).
    this.tabBtns = GROUPS.map((g) =>
      button(this, g.label, 100, TAB_H - 4, () => this._tabPress('main', g), g.id === 'tokens'
        // Revizyon 98: JETON büyük sabit düğme: solda Jeton simgesi, yanında "JETON" + bakiye (iki satır)
        ? { depth: 24, size: 12, audio: null, icon: TAB_ICONS[g.id], iconSize: 22 }
        : { depth: 22, size: 10, audio: null, icon: TAB_ICONS[g.id], iconTop: true, iconSize: 18 })
    );
    this.subBtns = {};
    for (const g of GROUPS) {
      if (g.tabs.length < 2) continue;
      for (const id of g.tabs) {
        this.subBtns[id] = button(this, TAB_LABELS[id], 80, SUB_H - 4, () => this._tabPress('sub', id), {
          depth: 22, size: 11, audio: null,
        });
      }
    }
    this._tabScroll = { main: 0, sub: 0 };
    this._tabPend = null;
    this._tabDrag = null;
    this.tabShade = this.add.graphics().setDepth(23); // kenar işaretleri + rozet noktaları (mat, sabit)
    this._refreshBalance();
  }

  _layoutHeader() {
    const top = this._top();
    layoutHeaderBar(this, top);
    this.sub.setText(''); // Revizyon 45: açıklayıcı alt yazılar kaldırıldı (kartlar kendini anlatır)
    this.sub.setPosition(104, 32);
    this.balance.setPosition(this.w - 12, 12);
    this._placeBalanceIcon();

    const grp = GROUP_OF[this.tab] || GROUPS[0];
    this._layoutStrips(grp);
  }

  /** Rozet noktaları: Teklif'te kullanılabilir teklif, Jeton'da toplanmamış günlük ödül. */
  _badgeState() {
    const p = this.world.profile || {};
    const dailyReady = !!(this.world.network && this.world.network.status === NET_STATUS.CONNECTED && !p.loginClaimedToday);
    let dealOpen = false;
    try { dealOpen = !!(this.world.getOfferBadge && this.world.getOfferBadge() > 0); } catch (_) { dealOpen = false; }
    return tabBadges({ dealOpen, dailyReady });
  }

  /** İki sekme şeridini yerleştirir: ana (JETON sabit) ve alt. Kaydırma sınırı, kenar işareti ve rozetler burada. */
  _layoutStrips(grp) {
    const W = this.w;
    const sh = this.tabShade;
    sh.clear();
    // ---- ana şerit ----
    const pinned = GROUPS.findIndex((g) => g.id === 'tokens');
    const movers = GROUPS.map((g, i) => i).filter((i) => i !== pinned);
    const widths = tabWidths(movers.length, W, TAB.pinnedW);
    const lay = stripLayout(widths, W, TAB.pinnedW);
    this._tabScroll.main = clampScroll(this._tabScroll.main, lay.contentW, lay.viewW);
    const badges = this._badgeState();
    const viewR = lay.viewW;
    movers.forEach((gi, k) => {
      const b = this.tabBtns[gi];
      const x = lay.xs[k] - this._tabScroll.main;
      const vis = x >= -0.5 && x + widths[k] <= viewR + 0.5; // yalnızca TAM görünen sekmeler (kenar gölgesi "devamı var" der)
      b.resize(widths[k], TAB_H - 4);
      b.setPos(x + 2, HEADER_H);
      b.setVisible(vis);
      b.setFill(GROUPS[gi].id === grp.id ? COLORS.btnActive : COLORS.btn);
      if (vis && badges[GROUPS[gi].id] && x + widths[k] - 8 < viewR) { sh.fillStyle(THEME.orange, 1); sh.fillCircle(x + widths[k] - 8, HEADER_H + 8, 4); }
    });
    if (pinned >= 0) {
      const b = this.tabBtns[pinned];
      b.resize(TAB.pinnedW - 4, TAB_H - 4);
      b.setPos(W - TAB.pinnedW + 2, HEADER_H);
      b.setVisible(true);
      b.setFill(grp.id === 'tokens' ? COLORS.btnActive : THEME.goldDeep);
      if (badges.tokens) { sh.fillStyle(THEME.orange, 1); sh.fillCircle(W - 10, HEADER_H + 8, 4); }
    }
    const eg = edges(this._tabScroll.main, lay.contentW, lay.viewW);
    sh.fillStyle(THEME.panel, 0.6);
    if (eg.left) sh.fillRect(0, HEADER_H, TAB.shade, TAB_H - 2);
    if (eg.right) sh.fillRect(lay.viewW - TAB.shade, HEADER_H, TAB.shade, TAB_H - 2);
    this._stripInfo = { main: { ...lay, widths, movers } };

    // ---- alt şerit ----
    const showSubs = grp.tabs.length > 1;
    const sw = tabWidths(grp.tabs.length, W, 0);
    const subLay = stripLayout(sw, W, 0);
    this._tabScroll.sub = clampScroll(this._tabScroll.sub, subLay.contentW, subLay.viewW);
    for (const [id, b] of Object.entries(this.subBtns)) {
      const idx = grp.tabs.indexOf(id);
      if (!showSubs || idx < 0) { b.setVisible(false); continue; }
      const x = subLay.xs[idx] - this._tabScroll.sub;
      b.setVisible(x >= -0.5 && x + sw[idx] <= W + 0.5);
      b.resize(sw[idx], SUB_H - 4);
      b.setPos(x + 2, HEADER_H + TAB_H);
      b.setFill(id === this.tab ? COLORS.btnActive : COLORS.btn);
    }
    if (showSubs) {
      const es = edges(this._tabScroll.sub, subLay.contentW, subLay.viewW);
      sh.fillStyle(THEME.panel, 0.6);
      if (es.left) sh.fillRect(0, HEADER_H + TAB_H, TAB.shade, SUB_H - 2);
      if (es.right) sh.fillRect(W - TAB.shade, HEADER_H + TAB_H, TAB.shade, SUB_H - 2);
    }
    this._stripInfo.sub = { ...subLay, widths: sw, ids: grp.tabs };
  }

  /** Düğme dokunuşu: sekme HEMEN değişmez; parmak kalkınca (kaydırma değilse) _onUp uygular. */
  _tabPress(row, target) {
    this._tabPend = { row, target };
  }

  /** Seçili sekmeyi görünür alana kaydırır (sekme değişince). */
  _scrollTabsToActive() {
    const info = this._stripInfo;
    if (!info) return;
    const grp = GROUP_OF[this.tab] || GROUPS[0];
    const mi = info.main.movers.findIndex((gi) => GROUPS[gi].id === grp.id);
    if (mi >= 0) this._tabScroll.main = ensureVisible(this._tabScroll.main, info.main.xs[mi], info.main.widths[mi], info.main.viewW, info.main.contentW);
    const si = grp.tabs.indexOf(this.tab);
    if (si >= 0 && grp.tabs.length > 1) {
      const sub = tabWidths(grp.tabs.length, this.w, 0);
      const l = stripLayout(sub, this.w, 0);
      this._tabScroll.sub = ensureVisible(this._tabScroll.sub, l.xs[si], sub[si], l.viewW, l.contentW);
    }
  }

  /** Görünür başlık yüksekliği: grup satırı (+ alt sekme satırı). */
  _top() {
    const grp = GROUP_OF[this.tab] || GROUPS[0];
    return HEADER_H + TAB_H + (grp.tabs.length > 1 ? SUB_H : 0);
  }

  _refreshBalance() {
    this.balance.setText(`JETON  ${formatNumber(this.world.profile.tokens)}`);
    this._refreshTokenTab();
    this._placeBalanceIcon();
  }

  /** Revizyon 98: sabit JETON düğmesinin yazısı: "JETON" + güncel bakiye. */
  _refreshTokenTab() {
    const i = GROUPS.findIndex((g) => g.id === 'tokens');
    const b = i >= 0 && this.tabBtns ? this.tabBtns[i] : null;
    if (b) b.setLabel(`JETON\n${formatNumber(this.world.profile.tokens || 0)}`);
  }

  _placeBalanceIcon() {
    if (!this.balanceIc) return;
    const bw = this.balance.width || 80;
    this.balanceIc.setPosition(this.balance.x - bw - 16, this.balance.y + (this.balance.height || 22) / 2);
  }

  _setGroup(g) {
    this._setTab(this._lastSub[g.id] && g.tabs.includes(this._lastSub[g.id]) ? this._lastSub[g.id] : g.tabs[0]);
  }

  _setTab(id) {
    if (this.tab === id) return;
    this.tab = id;
    if (id !== 'tokens') this._suggestId = null;
    this._lastSub[(GROUP_OF[id] || GROUPS[0]).id] = id;
    this.scroll = 0;
    this.vel = 0;
    this._layoutAll();
    this._scrollTabsToActive();
    this._layoutHeader(); // kaydırma değiştiyse düğmeler yeni konuma
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  _isPage() { return this.tab === 'tokens' || this.tab === 'featured' || this.tab === 'emote' || this.tab === 'offers'; }

  _layoutAll() {
    this._closeModal();
    this._layoutHeader();
    this.content.setY(this._top() - this.scroll);

    // Sayfa türü sekmeler: yalnızca seçili sayfa kurulur; diğerlerinin nesneleri atılır
    const pages = {
      tokens: [this.tokenView, () => this._buildTokenView()],
      featured: [this.featView, () => this._buildFeatured()],
      emote: [this.emoteView, () => this._buildEmoteView()],
      offers: [this.offersView, () => this._buildOffersView()],
    };
    for (const [id, [view]] of Object.entries(pages)) view.setVisible(this.tab === id);
    this.gridView.setVisible(!pages[this.tab]);
    if (pages[this.tab]) {
      pages[this.tab][1]();
      for (const [id, [view]] of Object.entries(pages)) if (id !== this.tab) view.removeAll(true);
      this.gridView.removeAll(true);
      this._grid = null;
    } else {
      for (const [view] of Object.values(pages)) view.removeAll(true);
      this._hits = [];
      this._badges = [];
      this._dealArt = null;
      this._dealLabel = null;
      this._offerLabels = [];
      this._buildGrid();
    }
    this._layoutAd();
    this._applyScroll();
  }

  _viewH() { return Math.max(60, this.h - this._top()); }

  _contentH() {
    if (this.tab === 'tokens') return this._tokenH + AD_PAD;
    if (this.tab === 'featured') return this._featH + AD_PAD;
    if (this.tab === 'emote') return this._emoteH + AD_PAD;
    if (this.tab === 'offers') return this._offersH + AD_PAD;
    return this._grid ? this._grid.contentH + AD_PAD : 0;
  }

  _maxScroll() { return Math.max(0, this._contentH() - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
    if (this._grid) this._updateGrid(false);
    this._placeAd();
  }

  // -------------------------------------------------------------------
  // SAYFA YARDIMCILARI (VİTRİN ve JETON sayfaları)
  // -------------------------------------------------------------------
  /**
   * Metal plaka kart (opak dolgu + perçin / çizik süsü). stroke: vurgu rengi; varsayılan (STROKE) dışındaysa
   * şerit rengi olur ve içte ince bir vurgu çerçevesi çizilir (öne çıkan paket, günün teklifi, toplanabilir ödül).
   */
  _card(x, y, w, h, fill = THEME.card, stroke = STROKE) {
    const r = this.add.rectangle(x, y, w, h, fill, 1).setOrigin(0, 0);
    this._page.add(r);
    const emph = stroke !== STROKE;
    plate(this, r, { style: 'panel', accent: emph ? stroke : PAL.steel, register: (g) => this._page.add(g) });
    if (emph) {
      const g = this.add.graphics();
      g.lineStyle(2, stroke, 1);
      g.strokeRect(x + 2, y + 2, w - 4, h - 4);
      this._page.add(g);
    }
    return r;
  }

  _label(x, y, str, size, color, bold = false, origin = [0, 0], width = 0) {
    const t = this.add
      .text(x, y, str, {
        fontFamily: FONT,
        fontSize: `${fs(size)}px`,
        color,
        fontStyle: weightFor(size, bold),
        resolution: RES,
        align: 'center',
        wordWrap: width ? { width } : undefined,
      })
      .setOrigin(origin[0], origin[1]);
    this._page.add(t);
    return t;
  }

  /** Tuş takımı düğmesi görünümü (dokunma `_hits` ile elle yapılır). Yazı rengi dolguya göre seçilir. */
  _pill(x, y, w, h, label, fill, enabled = true) {
    const r = this.add.rectangle(x, y, w, h, fill, enabled ? 1 : 0.55).setOrigin(0, 0);
    this._page.add(r);
    plate(this, r, { style: 'btn', accent: accentFor(fill), register: (g) => this._page.add(g) });
    const t = this._label(x + w / 2, y + h / 2, label, 14, onFill(fill), true, [0.5, 0.5]);
    t.setAlpha(enabled ? 1 : 0.6);
    return r;
  }

  /** Animasyonlu rozet (GÜNÜN TEKLİFİ / EN POPÜLER ...) sayfa kapsayıcısına eklenir. align: 'center' | 'left' */
  _addBadge(kind, x, y, align = 'center', labelOverride = null) {
    const st = BADGE_STYLES[kind];
    const label = labelOverride || st.label;
    const h = 18;
    const w = Math.round(label.length * fs(10) * 0.6) + 22;
    const bx = align === 'left' ? x : Math.round(x - w / 2);
    const g = this.add.graphics();
    const t = this.add
      .text(bx + w / 2, y + h / 2, label, {
        fontFamily: FONT, fontSize: `${fs(10)}px`, fontStyle: '700', color: st.css,
        stroke: st.flat ? undefined : THEME_CSS.shadow, strokeThickness: st.flat ? 0 : 2, resolution: RES,
      })
      .setOrigin(0.5);
    this._page.add([g, t]);
    const b = { g, t, x: bx, y, w, h, kind };
    this._badges.push(b);
    drawBadge(g, bx, y, w, h, kind, this.time.now);
    return b;
  }

  _updateBadges(time) {
    for (const b of this._badges) {
      if (!b.g || b.g.active === false) continue;
      if (BADGE_STYLES[b.kind].flat) continue; // mat etiket: bir kez çizilir, animasyon yok
      b.g.clear();
      drawBadge(b.g, b.x, b.y, b.w, b.h, b.kind, time);
    }
  }

  /** Bir fiyatın üstünü çizen çizgi (indirim öncesi fiyat). */
  _strike(txt) {
    const g = this.add.graphics();
    this._page.add(g);
    const w = txt.width || 30;
    const ox = typeof txt.originX === 'number' ? txt.originX : 0;
    const x0 = txt.x - w * ox;
    const y0 = txt.y + (txt.height || 16) * 0.55;
    g.lineStyle(2, THEME.red, 1);
    g.lineBetween(x0 - 2, y0, x0 + w + 2, y0);
    return g;
  }

  // -------------------------------------------------------------------
  // GÜNÜN TEKLİFİ yardımcıları
  // -------------------------------------------------------------------
  _dealItem(deal = this._deal) {
    return deal.itemType === 'flag' ? getFlag(deal.id) : getCosmetic(deal.id);
  }

  /** Geçerli satış fiyatı: Günün Teklifi ise indirimli (sunucu da aynısını uygular). */
  _priceOf(item) {
    const d = this._deal;
    return d && d.id === item.id ? d.price : item.price;
  }

  _ownsItem(item) {
    return isCosmeticItem(item) ? this.world.ownsCosmetic(item.id) : this.world.ownsFlag(item.id);
  }

  _openDealItem() {
    const item = this._dealItem();
    if (!item) return;
    if (isCosmeticItem(item)) this._onCosmeticTap(item);
    else this._onFlagTap(item);
  }

  /** Çerçeve / bayrak / amblem resmi (Günün Teklifi kartı). time: animasyonlu çerçeveler için. */
  _drawDealArt(art, time) {
    const { g, item, cx, cy } = art;
    g.clear();
    if (!isCosmeticItem(item)) {
      drawFlag(g, cx - 48, cy - 32, 96, 64, item.spec); // ülke dahil tüm bayraklar kodla çizilir
      g.lineStyle(1, THEME.textSoft, 0.4);
      g.strokeRect(cx - 48, cy - 32, 96, 64);
    } else if (item.type === 'frame') {
      const x = cx - 62;
      const y = cy - 24;
      g.fillStyle(THEME.shadow, 0.92);
      g.fillRect(x, y, 124, 48);
      g.fillStyle(THEME.text, 0.85);
      g.fillRect(x + 12, y + 12, 100, 7);
      g.fillStyle(THEME.textDim, 0.8);
      g.fillRect(x + 24, y + 28, 76, 5);
      drawNameFrame(g, x, y, 124, 48, item.kind, item.c1, item.c2, time);
    } else if (item.type === 'emblem') {
      drawEmblemBadge(g, cx, cy, 36, item.color, isPrestigeItem(item));
    }
  }

  // -------------------------------------------------------------------
  // VİTRİN SAYFASI
  // -------------------------------------------------------------------
  _buildFeatured() {
    this._page = this.featView;
    this.featView.removeAll(true);
    this._hits = [];
    this._badges = [];
    this._dealArt = null;
    this._dealLabel = null;
    this._dealBar = null;
    this._dealLast = null;
    this._heroBreath = [];

    const W = this.w;
    const pad = 10;
    let y = pad + 14; // rozet alevleri için boşluk
    const deal = this._deal;
    const item = this._dealItem(deal);

    // ---- GÜNÜN TEKLİFİ ----
    if (item) {
      const h = dealHeroH(this.h); // Revizyon 66: orta boy vitrin kartı (~%22 ekran)
      const owned = this._ownsItem(item);
      const rar = rarityOf(item);
      this._card(pad, y, W - pad * 2, h, THEME.goldDeep, THEME.gold);

      const artCx = pad + 76;
      const artCy = y + h / 2 + 4;
      const g = this.add.graphics();
      this._page.add(g);
      this._dealArt = { g, item, cx: artCx, cy: artCy };
      if (isCosmeticItem(item) && item.type === 'emblem') {
        const em = makeEmblemGlyph(this, item.icon, artCx, artCy + 1, 46, emblemInk(item.color)); // B2b-1: emoji yerine mat vektör simge
        this._page.add(em);
      }
      this._drawDealArt(this._dealArt, this.time.now);

      const x0 = pad + 160;
      this._label(x0, y + 16, item.name, 22, THEME_CSS.text, true);
      this._label(x0, y + 46, `${typeLabelOf(item)}  •  ${rar.label}`, 11, rarityInk(rar), true);

      if (owned) {
        this._label(x0, y + 68, 'ALINDI', 20, THEME_CSS.greenSoft, true);
        this._label(x0, y + 98, 'Yarın yeni bir teklif hazır olacak.', 12, THEME_CSS.textDim);
      } else {
        const oldTxt = this._label(x0, y + 72, `${deal.regular}`, 16, THEME_CSS.textDim, false);
        this._strike(oldTxt);
        this._label(x0 + 44, y + 62, `${deal.price} JETON`, 26, THEME_CSS.goldSoft, true);
        this._label(x0, y + 98, 'Bu fiyat yalnızca bugün. Yarın normale döner.', 11, PAL_CSS.warn);
      }
      const clock = makeIcon(this, 'clock', x0 + 9, y + 130, 16, THEME.orange);
      this._page.add(clock);
      this._dealLabel = this._label(x0 + 22, y + 121, `Teklif bitiyor: ${formatCountdown(msUntilDealEnd(this.nowMs()))}`, 12, PAL_CSS.warn, true);

      // Revizyon 66: ince ilerleme çubuğu (yavaş akar, yanıp sönmez) + son 3 saat etiketi
      const barG = this.add.graphics();
      this._page.add(barG);
      this._dealBar = { g: barG, x: pad + 14, y: y + h - 12, w: W - pad * 2 - 28, last: -1 };
      this._dealLast = this._label(W - pad - 14, y + 121, 'SON 3 SAAT', 12, PAL_CSS.warn, true, [1, 0]);
      this._drawDealBar();
      const pillW = 112;
      if (owned) this._pill(W - pad - pillW - 12, y + h - 46, pillW, 34, 'ALINDI', COLORS.btn, false);
      else this._page.add(makeIcon(this, 'eye', W - pad - 30, y + h - 28, 22, THEME.textSoft)); // Revizyon 65: "ÖNİZLE" hapı yok; karta dokunmak önizler
      this._hits.push({ x: pad, y, w: W - pad * 2, h, fn: () => this._openDealItem(), enabled: !owned });

      this._addBadge('deal', pad + 14, y - 9, 'left');
      // indirim yüzdesi damgası
      // Revizyon 66: büyük MAT ALTIN damga (kırmızı yok)
      this._card(W - pad - 78, y + 10, 66, 32, THEME.goldDeep, THEME.goldSoft);
      this._label(W - pad - 45, y + 26, `-%${deal.percent}`, 20, THEME_CSS.goldSoft, true, [0.5, 0.5]);
      y += h + pad;
    }

    // ---- ULTRA SETLER (Revizyon 65): hero'nun altında yatay şerit; altın çerçeve, yalnızca TON değişen sönük nefes ----
    const ultras = SET_LIST.filter((x) => x.ultra).slice(0, 3);
    if (ultras.length) {
      this._label(pad, y + 4, 'ULTRA SETLER', 13, THEME_CSS.textDim, true);
      y += 28;
      const n = ultras.length;
      const tw = Math.floor((W - pad * (n + 1)) / n);
      const th = 100;
      const owned = this.world.ownedCosmeticSet();
      ultras.forEach((set, i) => {
        const x = pad + i * (tw + pad);
        this._card(x, y, tw, th, THEME.card, THEME.goldDeep);
        const ic = makeEmblemGlyph(this, set.icon, x + tw / 2, y + 8 + 16, 32, emblemInk(set.color));
        this._page.add(ic);
        const nm = this._label(x + tw / 2, y + 46, set.name, 11, THEME_CSS.text, true, [0.5, 0]);
        fitText(nm, tw - 8);
        const missing = setMissingItems(set, owned);
        const price = missing.length ? setPrice(set, owned) : 0;
        this._label(x + tw / 2, y + th - 24, missing.length ? `${exact(price)} JETON` : 'SET TAMAM', 12, missing.length ? THEME_CSS.goldSoft : THEME_CSS.greenSoft, true, [0.5, 0]);
        const bg = this.add.graphics();
        this._page.add(bg);
        this._heroBreath.push({ g: bg, x, y, w: tw, h: th, color: set.color || THEME.goldSoft, i });
        this._hits.push({ x, y, w: tw, h: th, fn: () => this._onSetTap(set), enabled: true });
      });
      this._drawHeroBreath(this.time.now);
      y += th + pad + 4;
    }

    // ---- Öne çıkan Jeton paketleri ----
    this._label(pad, y + 4, 'ÖNE ÇIKAN PAKETLER', 13, THEME_CSS.textDim, true);
    y += 42; // rozet alevleri etiketin üstüne binmesin
    const featured = this.iap ? this.iap.getTokenPackages().filter((p) => p.badge) : [];
    if (featured.length) {
      const n = featured.length;
      const tw = Math.floor((W - pad * (n + 1)) / n);
      const th = featured.some((p) => p.ticketLeft != null) ? 128 : 104; // bilet paketi: ek "BİLET + N JETON" plakası
      featured.forEach((pkg, i) => {
        const x = pad + i * (tw + pad);
        const stroke = pkg.badge === 'value' ? COLORS.gold : THEME.orange;
        this._card(x, y, tw, th, THEME.card, stroke);
        this._label(x + tw / 2, y + 14, `${exact(pkg.total)}`, 22, THEME_CSS.goldSoft, true, [0.5, 0]);
        this._label(x + tw / 2, y + 42, pkg.firstPurchaseBonus ? `JETON  •  ${exact(pkg.base)} + ${exact(pkg.bonus)} BONUS` : `JETON  •  +%${pkg.valuePct}`, 11, pkg.firstPurchaseBonus ? PAL_CSS.warn : THEME_CSS.greenSoft, true, [0.5, 0]);
        this._packPill(x + 10, y + th - 40, tw - 20, 32, pkg);
        this._hits.push({ x, y, w: tw, h: th, fn: () => this._buyPackage(pkg), enabled: true });
        this._addBadge(pkg.badge, x + 8, y - 9, 'left');
        if (pkg.ticketLeft != null) this._addBadge('ticket', x + tw / 2, y + th - 66, 'center', ticketLabel(pkg.ticketLeft, pkg.ticketKind));
      });
      y += th + pad + 6;
    }

    // ---- Tüm paketler bağlantısı ----
    this._card(pad, y, W - pad * 2, 38, THEME.card);
    this._label(W / 2, y + 19, 'TÜM JETON PAKETLERİ', 13, THEME_CSS.textSoft, true, [0.5, 0.5]);
    this._hits.push({ x: pad, y, w: W - pad * 2, h: 38, fn: () => this._setTab('tokens'), enabled: true });
    y += 38 + pad;
    this._featH = y + 10;
  }

  // -------------------------------------------------------------------
  // TEKLİFLER SAYFASI (Revizyon 35 / D3): Başlangıç Paketi, Haftalık Teklif, Maaş Kartı + Arşiv
  //   İçerik ve fiyatlar SUNUCUDADIR (js/data/offers.js, server/offers.js); burada yalnızca gösterilir.
  // -------------------------------------------------------------------
  /** "3 gün 05 saat" / "5 saat 12 dk" biçiminde kalan süre. */
  _leftText(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    if (d > 0) return `${d} gün ${h} sa`;
    return formatCountdown(ms);
  }

  _giftNames(ids) {
    return ids.map((id) => { const c = getCosmetic(id); return c ? c.name : null; }).filter(Boolean).join(', ');
  }

  /**
   * Teklif kartı: plaka + rozet + başlık + büyük içerik satırı + açıklama + alt not + düğme.
   * @param {{kind:string, title:string, big:string, lines:string, foot?:string, footColor?:string, pill:string, pillFill:number, enabled:boolean, stroke?:number, fn:Function, footFn?:Function}} o
   */
  _offerCard(x, y, w, h, o0) {
    const o = this._offersOff(o0, 'pillFill');
    this._card(x, y, w, h, THEME.card, o.stroke || STROKE);
    this._label(x + 12, y + 12, o.title, 14, THEME_CSS.text, true);
    this._label(x + 12, y + 34, o.big, 20, THEME_CSS.goldSoft, true);
    this._label(x + 12, y + 64, o.lines, 11, THEME_CSS.textDim, false, [0, 0], w - 24);
    if (o.foot) {
      const t = this._label(x + 12, y + h - 66, o.foot, 11, o.footColor || PAL_CSS.warn, true, [0, 0], w - 24);
      if (o.footFn) this._offerLabels.push({ t, fn: o.footFn });
    }
    this._pill(x + 10, y + h - 42, w - 20, 34, o.pill, o.pillFill, o.enabled);
    this._hits.push({ x, y, w, h, fn: o.fn, enabled: o.enabled });
    this._addBadge(o.kind, x + 14, y - 9, 'left');
  }

  /** Maaş takvimi (Revizyon 66): total hücreli şerit; dolu = alınan gün, çerçeveli = bugün. Abonelik değil. */
  _calendar(x, y, w, total, done, active) {
    const g = this.add.graphics();
    this._page.add(g);
    const cells = calendarCells(total, done, active);
    const L = calendarLayout(w, total, 2);
    cells.forEach((c, i) => {
      const cx = x + i * (L.cell + 2);
      if (c === 'done') { g.fillStyle(THEME.goldDeep, 1); g.fillRect(cx, y, L.cell, 12); }
      else { g.fillStyle(THEME.shadow, 0.55); g.fillRect(cx, y, L.cell, 12); }
      if (c === 'today') { g.lineStyle(2, THEME.goldSoft, 1); g.strokeRect(cx, y, L.cell, 12); }
    });
    return g;
  }

  /** JETON sekmesindeki ÖZEL TEKLİFLER satırları: Başlangıç, Haftalık, Maaş (içerik sunucudan; burada yalnızca gösterilir). */
  _offerRows() {
    const off = this.world.getOffers();
    if (!off || !off.enabled) return [];
    const S = OFFERS;
    const rows = [];
    const st = off.starter;
    rows.push({
      kind: 'starter', title: 'BAŞLANGIÇ PAKETİ', big: `${exact(st.tokens)} JETON`, gifts: st.gifts,
      sub: st.available ? `+ ${st.gifts.length} Nadir ürün • tek seferlik • ${st.daysLeft} gün` : st.bought ? 'Bu paket alındı.' : 'Teklif süresi doldu.',
      pill: st.available ? `$${st.priceUSD.toFixed(2)}` : st.bought ? 'ALINDI' : 'SÜRESİ DOLDU',
      fill: st.available ? COLORS.btnActive : COLORS.btn, enabled: st.available, dim: !st.available,
      fn: () => this._buyOffer(S.starter.id),
    });
    const wk = off.weekly;
    rows.push({
      kind: 'weekly', title: 'HAFTALIK TEKLİF', big: `${exact(wk.tokens)} JETON`, gifts: wk.gifts,
      sub: wk.bought ? 'Bu haftaki teklif alındı.' : `Yenilenmesine: ${this._leftText(wk.endsAt - this.nowMs())}`,
      pill: wk.bought ? 'ALINDI' : `$${wk.priceUSD.toFixed(2)}`, fill: wk.bought ? COLORS.btn : COLORS.btnActive,
      enabled: !wk.bought, dim: wk.bought, fn: () => this._buyOffer(S.weekly.id),
    });
    const sl = off.salary;
    const done = sl.active ? Math.max(0, Math.min(sl.cycleDays, sl.cycleDays - (sl.daysLeft || 0))) : 0;
    let pill; let fill; let enabled; let fn;
    if (sl.claimable > 0) { pill = `TOPLA +${sl.amount}`; fill = COLORS.btnGood; enabled = true; fn = () => this._claimSalary(); }
    else if (sl.canBuy) { pill = `${sl.renewing ? 'YENİLE ' : ''}$${sl.priceUSD.toFixed(2)}`; fill = COLORS.btnActive; enabled = true; fn = () => this._buyOffer(S.salary.id); }
    else { pill = 'AKTİF'; fill = COLORS.btn; enabled = false; fn = () => {}; }
    rows.push({
      kind: 'salary', title: 'MAAŞ KARTI', big: `${exact(sl.instant)} + ${sl.cycleDays} x ${sl.daily} JETON`, gifts: [],
      sub: `${sl.cycleDays} günlük takvim • abonelik değil`, pill, fill, enabled, dim: false, fn,
      calendar: { total: sl.cycleDays, done, active: !!sl.active },
    });
    return rows.map((r) => this._offersOff(r, 'fill'));
  }

  _buildOffersView() {
    this._page = this.offersView;
    this.offersView.removeAll(true);
    this._hits = [];
    this._badges = [];
    this._dealArt = null;
    this._dealLabel = null;
    this._offerLabels = [];

    const W = this.w;
    const pad = 10;
    const off = this.world.getOffers();
    const S = OFFERS;
    let y = pad + 14; // rozet çizgileri için boşluk

    if (!off.enabled) {
      this._label(pad, y, 'Teklifler henüz yüklenmedi. Sunucuya bağlanınca burada görünür.', 12, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
      y += 40;
    } else {
      const cols = W >= 840 ? 3 : W >= 520 ? 2 : 1;
      const cw = Math.floor((W - pad * (cols + 1)) / cols);
      const ch = 184;
      const cards = [];

      // BAŞLANGIÇ
      const st = off.starter;
      const stNames = this._giftNames(st.gifts);
      cards.push({
        kind: 'starter', title: 'BAŞLANGIÇ PAKETİ', big: `${exact(st.tokens)} JETON`,
        lines: `+ ${st.gifts.length} Nadir ürün: ${stNames}. Tek seferlik.`,
        foot: st.available ? `Teklif ${st.daysLeft} gün daha geçerli` : st.bought ? 'Bu paket alındı.' : 'Teklif süresi doldu.',
        footColor: st.available ? PAL_CSS.warn : THEME_CSS.textDim,
        pill: st.available ? `$${st.priceUSD.toFixed(2)}` : st.bought ? 'ALINDI' : 'SÜRESİ DOLDU',
        pillFill: st.available ? COLORS.btnActive : COLORS.btn, enabled: st.available,
        stroke: st.available ? COLORS.gold : STROKE, fn: () => this._buyOffer(S.starter.id),
      });

      // HAFTALIK
      const wk = off.weekly;
      const wkNames = this._giftNames(wk.gifts);
      cards.push({
        kind: 'weekly', title: 'HAFTALIK TEKLİF', big: `${exact(wk.tokens)} JETON`,
        lines: wk.gifts.length ? `+ Bu hafta: ${wkNames}.` : '+ Bu haftaki ürünlerin hepsi zaten envanterde; Jeton yine verilir.',
        foot: wk.bought ? 'Bu haftaki teklif alındı.' : '', footColor: THEME_CSS.textDim,
        pill: wk.bought ? 'ALINDI' : `$${wk.priceUSD.toFixed(2)}`,
        pillFill: wk.bought ? COLORS.btn : COLORS.btnActive, enabled: !wk.bought,
        stroke: wk.bought ? STROKE : COLORS.gold, fn: () => this._buyOffer(S.weekly.id),
      });
      if (!wk.bought) {
        const last = cards[cards.length - 1];
        last.foot = `Yenilenmesine: ${this._leftText(wk.endsAt - this.nowMs())}`;
        last.footColor = PAL_CSS.warn;
        last.footFn = (now) => `Yenilenmesine: ${this._leftText(wk.endsAt - now)}`;
      }

      // MAAŞ KARTI
      const sl = off.salary;
      let slPill; let slFill; let slEnabled; let slFn; let slFoot; let slFootColor = THEME_CSS.textDim;
      if (sl.claimable > 0) {
        slPill = `TOPLA  +${sl.amount} JETON`; slFill = COLORS.btnGood; slEnabled = true; slFn = () => this._claimSalary();
        slFoot = `${sl.claimable} günlük birikti (${sl.daysLeft > 0 ? `${sl.daysLeft} gün kaldı` : 'süre doldu'})`; slFootColor = THEME_CSS.greenSoft;
      } else if (sl.canBuy) {
        slPill = `${sl.renewing ? 'YENİLE  ' : ''}$${sl.priceUSD.toFixed(2)}`; slFill = COLORS.btnActive; slEnabled = true; slFn = () => this._buyOffer(S.salary.id);
        slFoot = sl.renewing ? `Kart ${sl.daysLeft} gün sonra bitiyor; şimdi yenilenirse süre uzar.` : '';
        slFootColor = PAL_CSS.warn;
      } else {
        slPill = 'AKTİF'; slFill = COLORS.btn; slEnabled = false; slFn = () => {};
        slFoot = `Bugünkü günlük alındı. ${sl.daysLeft} gün kaldı.`;
      }
      cards.push({
        kind: 'salary', title: 'MAAŞ KARTI', big: `${exact(sl.instant)} + ${sl.cycleDays} x ${sl.daily} JETON`,
        lines: `Satın alınca ${sl.instant} Jeton, sonra ${sl.cycleDays} gün boyunca her gün ${sl.daily} Jeton. Günlükler birikir, kaçırılan gün kaybolmaz. Abonelik değildir.`,
        foot: slFoot, footColor: slFootColor, pill: slPill, pillFill: slFill, enabled: slEnabled,
        stroke: sl.active ? THEME.green : COLORS.gold, fn: slFn,
      });

      cards.forEach((c, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        this._offerCard(pad + col * (cw + pad), y + row * (ch + pad + 14), cw, ch, c);
      });
      y += Math.ceil(cards.length / cols) * (ch + pad + 14);
    }

    // ---- ARŞİV ----
    this._label(pad, y + 2, 'ARŞİV', 13, THEME_CSS.textDim, true);
    y += 26;
    const ar = off.archive;
    const items = this.world.getArchive();
    if (items.length === 0) {
      this._label(pad, y, `Biten sezonların münhasır ürünleri burada satılır (Elit ve Komuta ürünleri nadirlik fiyatının ${S.archive.paidMult} katı, ücretsiz hat ürünleri 1 katı). Arşiv, ilk sezon bittiğinde açılır.`, 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
      y += 48;
    } else {
      const cols = W >= 840 ? 6 : W >= 600 ? 4 : 3;
      const cw = Math.floor((W - pad * (cols + 1)) / cols);
      const ch = 142;
      const per = cols * 3;
      const pages = Math.max(1, Math.ceil(items.length / per));
      this._archPage = Math.max(0, Math.min(pages - 1, this._archPage));
      this._label(pad, y, `Biten sezonların ürünleri: ${ar.ownedCount} / ${ar.count} envanterde. Elit ve Komuta ürünleri nadirlik fiyatının ${S.archive.paidMult} katı, ücretsiz hat ürünleri 1 katı.`, 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
      y += 36;
      const slice = items.slice(this._archPage * per, this._archPage * per + per);
      slice.forEach((it, i) => {
        const x = pad + (i % cols) * (cw + pad);
        const cy = y + Math.floor(i / cols) * (ch + pad);
        this._archiveCard(it, x, cy, cw, ch);
      });
      y += Math.ceil(slice.length / cols) * (ch + pad) + 2;
      if (pages > 1) {
        const bw = Math.min(120, Math.floor((W - pad * 4) / 3));
        const prev = this._archPage > 0;
        const next = this._archPage < pages - 1;
        this._pill(pad, y, bw, 36, 'ÖNCEKİ', prev ? COLORS.btnActive : COLORS.btn, prev);
        this._hits.push({ x: pad, y, w: bw, h: 36, fn: () => { this._archPage--; this._rebuildPage(); }, enabled: prev });
        this._label(W / 2, y + 18, `SAYFA ${this._archPage + 1} / ${pages}`, 12, THEME_CSS.textSoft, true, [0.5, 0.5]);
        this._pill(W - pad - bw, y, bw, 36, 'SONRAKİ', next ? COLORS.btnActive : COLORS.btn, next);
        this._hits.push({ x: W - pad - bw, y, w: bw, h: 36, fn: () => { this._archPage++; this._rebuildPage(); }, enabled: next });
        y += 36 + pad;
      }
    }

    this._label(pad, y, 'Teklifler Jeton paketinden ayrıdır; ilk alım bonusunu kullanmaz. Satın alınan teklifler ve Jeton iade edilmez.', 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
    y += 34;
    this._offersH = y + 10;
  }

  /** Arşiv ürün kartı: nadirlik renkli plaka + simge + ad + sezon / hat / kademe + fiyat düğmesi. */
  _archiveCard(it, x, y, cw, ch) {
    const item = getCosmetic(it.id);
    if (!item) return;
    const rar = COSMETIC_RARITY[item.rarity];
    const lane = it.track === 'command' ? 'KOMUTA' : it.track === 'premium' ? 'ELİT' : 'ÜCRETSİZ';
    this._card(x, y, cw, ch, THEME.card, rar && rar.tier === 'prestige' ? rar.color : STROKE);
    const plateW = 44;
    const g = this.add.graphics();
    g.fillStyle(THEME.panel, 1);
    g.fillRect(x + cw / 2 - plateW / 2, y + 8, plateW, plateW);
    g.lineStyle(2, rar ? rar.color : STROKE, 1);
    g.strokeRect(x + cw / 2 - plateW / 2 + 1, y + 9, plateW - 2, plateW - 2);
    this._page.add(g);
    if (item.type === 'emblem') {
      this._page.add(makeEmblemGlyph(this, item.icon, x + cw / 2, y + 8 + plateW / 2, 30, emblemInk(item.color)));
    } else {
      this._label(x + cw / 2, y + 8 + plateW / 2, COSMETIC_TYPES[item.type] ? COSMETIC_TYPES[item.type].short : '', 10, rar ? rarityInk(rar) : THEME_CSS.text, true, [0.5, 0.5], plateW - 4);
    }
    this._label(x + cw / 2, y + 58, item.name, 11, THEME_CSS.text, true, [0.5, 0], cw - 10);
    this._label(x + cw / 2, y + 90, `S${it.season}  •  ${lane}  •  K${it.tier}`, 9, rar ? rarityInk(rar) : THEME_CSS.textDim, true, [0.5, 0], cw - 6);
    const label = it.owned ? 'ALINDI' : `${exact(it.price)} JETON`;
    this._pill(x + 6, y + ch - 34, cw - 12, 28, label, it.owned ? COLORS.btn : COLORS.btnActive, !it.owned);
    this._hits.push({ x, y, w: cw, h: ch, fn: () => this._archiveTap(it), enabled: !it.owned });
  }

  _archiveTap(it) {
    const item = getCosmetic(it.id);
    if (!item || it.owned || this._busy || this._modal) return;
    if (this.world.profile.tokens < it.price) {
      this._needTokens({ name: item.name, price: it.price });
      return;
    }
    this._confirm({
      title: 'ARŞİV ÜRÜNÜ',
      body: `${item.name}\n${exact(it.price)} Jeton\nSezon ${it.season} münhasır ürünü. İade yoktur.`,
      confirmLabel: 'SATIN AL',
      feature: 'offers',
      price: it.price,
      onConfirm: () => this._buyArchive(it),
    });
  }

  async _buyArchive(it) {
    if (this._blockedOff('offers')) return;
    const item = getCosmetic(it.id);
    const res = await this._runBusy('İşleniyor…', () => this.world.buyArchive(it.id));
    if (!res) return;
    if (res.ok) {
      this._celebrate({ kind: 'item', item });
      this.toasts.show(`${item ? item.name : 'Ürün'} arşivden alındı ve kuşanıldı.`, 'good');
    } else {
      this.toasts.show(TR.reasons[res.reason] || IAP_REASON_TEXT.error, 'warn');
      if (res.reason === 'already_owned' || res.reason === 'not_archived') this.world.network.refreshAccount();
    }
  }

  /**
   * Revizyon 56 (4B): misafir hesap İLK satın alımdan önce (cihazda bir kez) uyarı penceresi gösterilir.
   * SONRA = satın alma devam eder; ŞİMDİ BAĞLA = iki adımlı bağlama açılır (satın alma o sırada başlamaz).
   * @returns {boolean} true: pencere açıldı, çağıran işlemi durdurmalı (SONRA seçilirse `again` ile yeniden çağrılır)
   */
  _guestGate(again) {
    const auth = this.registry.get('auth');
    if (!shouldWarnGuest(auth)) return false;
    if (!this.modal) {
      this.modal = new ModalHost(this, { audio: this.audio, depth: 900 });
      this.modals = new AuthModals(this, this.modal, { audio: this.audio, toasts: this.toasts });
    }
    this.modals.guestWarning({
      onLater: () => again(),
      onLink: () => { runLinkFlow({ auth, modals: this.modals, toasts: this.toasts, audio: this.audio }); },
    });
    return true;
  }

  async _buyOffer(productId) {
    if (this._blockedOff('offers')) return;
    if (this._guestGate(() => this._buyOffer(productId))) return;
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseOffer(productId));
    if (!res) return;
    if (res.ok) {
      const n = res.gifts ? res.gifts.length : 0;
      const gifts = n ? ` ve ${n} ürün` : '';
      if (productId === OFFERS.starter.id) {
        this._celebrate({ kind: 'tokens', sub: 'BAŞLANGIÇ PAKETİ' });
        this.toasts.show(`Başlangıç Paketi: +${res.tokens} Jeton${gifts}. Ürünler kimlik sekmelerinden kuşanılabilir.`, 'good');
      } else if (productId === OFFERS.weekly.id) {
        this._celebrate({ kind: 'tokens', sub: 'HAFTALIK TEKLİF' });
        this.toasts.show(`Haftalık Teklif: +${res.tokens} Jeton${gifts}.`, 'good');
      } else {
        this._celebrate({ kind: 'tokens', sub: 'MAAŞ KARTI' });
        this.toasts.show(`Maaş Kartı aktif: +${res.tokens} Jeton${res.payout ? ` (+${res.payout} eski kart)` : ''}. Her gün ${OFFERS.salary.daily} Jeton toplanabilir.`, 'good');
      }
    } else {
      this.toasts.show(IAP_REASON_TEXT[res.reason] || TR.reasons[res.reason] || IAP_REASON_TEXT.error, res.reason === 'cancelled' ? 'info' : 'warn');
      if (['already_owned', 'already_bought', 'already_active', 'offer_unavailable'].includes(res.reason)) this.world.network.refreshAccount();
    }
    if (this.tab === 'offers') this._rebuildPage();
  }

  async _claimSalary() {
    const res = await this._runBusy('İşleniyor…', () => this.world.claimSalary());
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'small' });
      this.toasts.show(`Maaş: +${res.tokens} Jeton (${res.days} gün).`, 'good');
    } else {
      this.toasts.show(TR.reasons[res.reason] || IAP_REASON_TEXT.error, 'warn');
      if (res.reason === 'nothing_to_claim') this.world.network.refreshAccount();
    }
    if (this.tab === 'offers') this._rebuildPage();
  }

  // -------------------------------------------------------------------
  // İŞARETLER SEKMESİ (Askeri İşaret): 4 ücretsiz + 5 Jetonla satılan
  // -------------------------------------------------------------------
  _buildEmoteView() {
    this._page = this.emoteView;
    this.emoteView.removeAll(true);
    this._hits = [];
    this._badges = [];
    this._dealArt = null;
    this._dealLabel = null;

    const W = this.w;
    const pad = 10;
    const w = this.world;
    const cols = W >= 600 ? 5 : W >= 420 ? 3 : 2;
    const cw = Math.floor((W - pad * (cols + 1)) / cols);
    const ch = 140;
    let y = pad + 4;

    const section = (str, list) => {
      this._label(pad, y, str, 13, THEME_CSS.textDim, true);
      y += 24;
      list.forEach((def, i) => {
        const x = pad + (i % cols) * (cw + pad);
        const cy = y + Math.floor(i / cols) * (ch + pad);
        this._emoteCard(def, x, cy, cw, ch, w.ownsEmote(def.id));
      });
      y += Math.ceil(list.length / cols) * (ch + pad) + 6;
    };
    section('ÜCRETSİZ TEPKİLER', EMOTES.filter((e) => e.free));
    section('MAĞAZA TEPKİLERİ', EMOTES.filter((e) => !e.free));

    this._label(pad, y, 'Tepkiler maçta alt şeritteki TEPKİ düğmesinden seçilir.', 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
    y += 34;
    this._emoteH = y + 10;
  }

  /** Tek işaret kartı: renk çerçeveli mat plaka + vektör ikon + ad + anlam + durum / fiyat düğmesi. */
  _emoteCard(def, x, y, cw, ch, owned) {
    const rar = def.free ? null : COSMETIC_RARITY[def.rarity];
    this._card(x, y, cw, ch, THEME.card, rar && rar.tier === 'prestige' ? rar.color : STROKE);
    const plateW = 56;
    const g = this.add.graphics();
    g.fillStyle(THEME.panel, 1);
    g.fillRect(x + cw / 2 - plateW / 2, y + 10, plateW, plateW);
    g.lineStyle(2, def.color, 1);
    g.strokeRect(x + cw / 2 - plateW / 2 + 1, y + 11, plateW - 2, plateW - 2);
    this._page.add(g);
    this._page.add(makeIcon(this, def.icon, x + cw / 2, y + 10 + plateW / 2, 38, def.color));
    this._label(x + cw / 2, y + 72, def.name, 14, THEME_CSS.text, true, [0.5, 0]);
    this._label(x + cw / 2, y + 90, rar ? `${def.meaning}  •  ${rar.label}` : def.meaning, 10, rar ? rarityInk(rar) : THEME_CSS.textDim, true, [0.5, 0]);

    const price = emotePrice(def.id);
    const label = def.free ? 'ÜCRETSİZ' : owned ? 'ALINDI' : `${price} JETON`;
    const canBuy = !def.free && !owned;
    this._pill(x + 8, y + ch - 36, cw - 16, 28, label, canBuy ? COLORS.btnActive : COLORS.btn, canBuy);
    this._hits.push({ x, y, w: cw, h: ch, fn: () => this._onEmoteTap(def), enabled: true });
  }

  _onEmoteTap(def) {
    const w = this.world;
    if (def.free || w.ownsEmote(def.id)) {
      this.toasts.show(`${def.name} (${def.meaning}): maçta TEPKİ düğmesinden gönderilir.`, 'info');
      return;
    }
    const price = emotePrice(def.id);
    if (w.profile.tokens < price) {
      this._needTokens({ name: def.name, price });
      return;
    }
    const rar = COSMETIC_RARITY[def.rarity];
    this._gate({
      title: 'Tepki Satın Al',
      body: `${def.name}  (${def.meaning})\n${rar.label}  •  ${price} Jeton\nMaçta TEPKİ düğmesinden gönderilir.`,
      confirmLabel: 'SATIN AL',
      feature: 'shop',
      price,
      onConfirm: () => { this._buyFrom = null; this._buyEmote(def); },
    });
  }

  async _buyEmote(def) {
    if (this._blockedOff('shop')) return;
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyEmote(def.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Satın alma başarısız oldu.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({
      kind: 'item',
      item: { id: def.id, name: def.name, type: 'emote', rarity: def.rarity },
      groupId: 'emote',
      prestige: def.rarity === 'epic' || def.rarity === 'legendary',
    });
    this.toasts.show(`${def.name} tepkisi satın alındı. Maçta TEPKİ düğmesinden kullan.`, 'good');
  }

  // -------------------------------------------------------------------
  // JETON SEKMESİ
  // -------------------------------------------------------------------
  _buildTokenView() {
    this._page = this.tokenView;
    this.tokenView.removeAll(true);
    this._hits = [];
    this._badges = [];
    this._dealArt = null;
    this._dealLabel = null;

    const W = this.w;
    const pad = 10;
    const prof = this.world.profile;
    let y = pad;

    // ---- Günlük ödül (7 günlük döngü) ----
    const supporter = !!prof.adsRemoved;
    const dayIdx = (prof.loginDay || 0) % FREE_TOKENS.dailyLogin.length;
    const claimed = !!prof.loginClaimedToday;
    {
      const h = 64;
      const todayTokens = FREE_TOKENS.dailyLogin[dayIdx] + (supporter ? STORE_CONFIG.supporterDailyTokens : 0);
      this._card(pad, y, W - pad * 2, h, claimed ? THEME.card : OK_FILL, claimed ? STROKE : THEME.green);
      this._label(pad + 14, y + 8, `GÜNLÜK ÖDÜL  •  Gün ${dayIdx + 1}/${FREE_TOKENS.dailyLogin.length}`, 14, THEME_CSS.text, true);
      this._label(
        pad + 14, y + 34,
        claimed
          ? 'Bugünkü ödül toplandı. Yarın yenilenir.'
          : `Bugün +${todayTokens} Jeton${dayIdx === FREE_TOKENS.dailyLogin.length - 1 ? '  (7. gün büyük ödül)' : ''}${supporter ? '  (Destekçi bonusu dahil)' : ''}`,
        12, claimed ? THEME_CSS.textDim : THEME_CSS.greenSoft, false, [0, 0], W - 150
      );
      this._pill(W - pad - 108, y + h / 2 - 17, 96, 34, claimed ? 'TOPLANDI' : 'TOPLA', claimed ? COLORS.btn : COLORS.btnGood, !claimed);
      this._hits.push({ x: pad, y, w: W - pad * 2, h, fn: () => this._claimDaily(), enabled: !claimed });
      y += h + pad;
    }

    // ---- İlk satın alım teşviki ----
    if (!prof.firstPurchaseDone) {
      this._card(pad, y, W - pad * 2, 46, THEME.goldDeep, COLORS.gold);
      this._label(
        W / 2, y + 23,
        `İLK SATIN ALIMDA %${IAP.firstPurchaseBonusPercent} BONUS  •  Her pakette +%${IAP.firstPurchaseBonusPercent} fazla Jeton (en fazla ${exact(IAP.firstPurchaseBonusMaxTokens)}).`,
        14, THEME_CSS.goldSoft, true, [0.5, 0.5], W - 40
      );
      y += 46 + pad;
    }

    // ---- ÖZEL TEKLİFLER (Revizyon 66): paketlerin üstünde geniş kartlar; Başlangıç satın alınınca SAHİPSİN olarak kalır ----
    const rows = this._offerRows();
    if (rows.length) {
      this._label(pad, y, 'ÖZEL TEKLİFLER', 13, THEME_CSS.textDim, true);
      y += 28; // rozet şeridi için boşluk
      const rh = 92;
      rows.forEach((r) => {
        this._card(pad, y, W - pad * 2, rh, THEME.card, r.dim ? STROKE : COLORS.gold);
        this._label(pad + 14, y + 10, r.title, 13, r.dim ? THEME_CSS.textDim : THEME_CSS.text, true);
        this._label(pad + 14, y + 30, r.big, 18, r.dim ? THEME_CSS.textSoft : THEME_CSS.goldSoft, true, [0, 0], W - 170);
        this._label(pad + 14, y + 56, r.sub, 11, r.dim ? THEME_CSS.textMute : THEME_CSS.textDim, false, [0, 0], W - 150);
        if (r.calendar) this._calendar(pad + 14, y + rh - 22, W - pad * 2 - 150, r.calendar.total, r.calendar.done, r.calendar.active);
        else {
          // içerik önizlemesi: en çok 3 küçük nadirlik plakası
          (r.gifts || []).slice(0, 3).forEach((id, i) => {
            const c = getCosmetic(id);
            if (!c) return;
            const gx = pad + 14 + i * 26;
            const rar = rarityOf(c);
            this._page.add(rect(this, gx, y + rh - 26, 22, 18, rar.color, r.dim ? 0.4 : 0.85, 1));
            this._label(gx + 11, y + rh - 17, rarityTag(c.rarity) || '', 10, THEME_CSS.text, true, [0.5, 0.5]);
          });
        }
        this._pill(W - pad - 118, y + rh / 2 - 17, 106, 34, r.pill, r.fill, r.enabled);
        this._hits.push({ x: pad, y, w: W - pad * 2, h: rh, fn: r.fn, enabled: r.enabled });
        this._addBadge(r.kind, pad + 14, y - 9, 'left');
        y += rh + pad + 6;
      });
    }

    // ---- Jeton paketleri ----
    this._label(pad, y, 'JETON PAKETLERİ', 13, THEME_CSS.textDim, true);
    y += 22;

    const packages = this.iap.getTokenPackages();
    if (packages.some((p) => p.badge)) y += 16; // rozet alevleri etiketin üstüne binmesin
    const cols = Math.max(1, Math.min(5, Math.floor((W - pad) / (150 + pad))));
    const cardW = Math.floor((W - pad * (cols + 1)) / cols);
    const cardH = packages.some((p) => p.ticketLeft != null) ? 150 : 126; // bilet paketi için ek plaka satırı
    packages.forEach((pkg, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = pad + c * (cardW + pad);
      const cy = y + r * (cardH + pad + (pkg.badge ? 2 : 0));
      const pct = pkg.valuePct;
      const suggested = this._suggestId === pkg.id;
      const stroke = suggested ? THEME.green : pkg.badge === 'value' ? COLORS.gold : pkg.badge === 'popular' ? THEME.orange : STROKE;
      this._card(x, cy, cardW, cardH, THEME.card, stroke);
      this._label(x + cardW / 2, cy + 12, `${exact(pkg.total)}`, 22, THEME_CSS.goldSoft, true, [0.5, 0]);
      this._label(x + cardW / 2, cy + 44, suggested ? 'JETON  •  ÖNERİLEN' : 'JETON', 11, suggested ? THEME_CSS.greenSoft : THEME_CSS.textDim, true, [0.5, 0]);
      this._label(
        x + cardW / 2, cy + 62,
        pkg.firstPurchaseBonus ? `${exact(pkg.base)} + ${exact(pkg.bonus)} BONUS` : pct > 0 ? `+%${pct} daha fazla` : 'başlangıç paketi',
        11, pkg.firstPurchaseBonus ? PAL_CSS.warn : pct > 0 ? THEME_CSS.greenSoft : THEME_CSS.textSoft, pkg.firstPurchaseBonus || pct > 0, [0.5, 0]
      );
      this._packPill(x + 10, cy + cardH - 42, cardW - 20, 32, pkg);
      this._hits.push({ x, y: cy, w: cardW, h: cardH, fn: () => this._buyPackage(pkg), enabled: true });
      if (pkg.badge) this._addBadge(pkg.badge, x + 8, cy - 9, 'left');
      if (pkg.ticketLeft != null) this._addBadge('ticket', x + cardW / 2, cy + cardH - 68, 'center', ticketLabel(pkg.ticketLeft, pkg.ticketKind));
    });
    y += Math.ceil(packages.length / cols) * (cardH + pad + 2) + 4;

    // ---- Reklam İzle (Revizyon 66; R98: ÜCRETSİZ JETON başlığı + geniş tek düğme, kalan hak ve yenilenme saati) ----
    this._label(pad, y, 'ÜCRETSİZ JETON', 13, THEME_CSS.textDim, true);
    y += 22;
    this._adY = y;
    y += AD_H + 34;

    // ---- Ekstralar ----
    this._label(pad, y, 'EKSTRALAR', 13, THEME_CSS.textDim, true);
    y += 22;

    const removeOwned = this.iap.hasRemoveAds();
    const extras = [
      {
        title: removeOwned ? 'DESTEKÇİ' : 'DESTEKÇİ PAKETİ',
        desc: removeOwned
          ? `Aktif: reklamsız, günlük +${STORE_CONFIG.supporterDailyTokens} Jeton ve ilk ${ADS.xpBoostPerDay} maçta XP x2 otomatik.`
          : `Reklamsız (geçiş ve ödüllü reklam yok) • her gün +${STORE_CONFIG.supporterDailyTokens} Jeton • günün ilk ${ADS.xpBoostPerDay} maçında XP x2 • özel amblem, çerçeve, unvan. Tek seferlik.`,
        pill: removeOwned ? 'AKTİF' : `$${STORE_CONFIG.removeAds.priceUSD.toFixed(2)}`,
        fill: removeOwned ? COLORS.btnGood : COLORS.btnActive,
        enabled: !removeOwned,
        fn: () => this._buyRemoveAds(),
      },
    ];
    const cols2 = extras.length > 1 && W >= 640 ? 2 : 1;
    const w2 = Math.floor((W - pad * (cols2 + 1)) / cols2);
    const h2 = 98;
    extras.forEach((e, i) => {
      const c = i % cols2;
      const r = Math.floor(i / cols2);
      const x = pad + c * (w2 + pad);
      const cy = y + r * (h2 + pad);
      this._card(x, cy, w2, h2, THEME.card, COLORS.gold);
      this._label(x + w2 - 12, cy + 8, 'KALICI  •  TEK SEFERLİK', 10, THEME_CSS.goldSoft, true, [1, 0]);
      this._label(x + 12, cy + 10, e.title, 14, THEME_CSS.text, true);
      this._label(x + 12, cy + 34, e.desc, 11, THEME_CSS.textDim, false, [0, 0], w2 - 130);
      this._pill(x + w2 - 108, cy + h2 / 2 - 17, 96, 34, e.pill, e.fill, e.enabled);
      this._hits.push({ x, y: cy, w: w2, h: h2, fn: e.fn, enabled: e.enabled });
    });
    y += Math.ceil(extras.length / cols2) * (h2 + pad) + 4;

    // ---- Geri yükle ----
    this._card(pad, y, W - pad * 2, 38, THEME.card);
    this._label(W / 2, y + 19, 'SATIN ALIMLARI GERİ YÜKLE', 13, THEME_CSS.textSoft, true, [0.5, 0.5]);
    this._hits.push({ x: pad, y, w: W - pad * 2, h: 38, fn: () => this._restore(), enabled: true });
    y += 38 + pad;

    // Test modu uyarısı
    if (this.iap.mode === 'test') {
      this._label(W / 2, y, 'TEST MODU: gerçek ücret alınmaz.', 11, THEME_CSS.textMute, false, [0.5, 0]);
      y += 20;
    }
    this._tokenH = y + 20;
  }

  // -------------------------------------------------------------------
  // SABİT "REKLAM İZLE" DÜĞMESİ (her sekmede, sağ altta)
  // -------------------------------------------------------------------
  _buildAdButton() {
    this.adBtn = button(this, 'REKLAM İZLE', AD_MAX_W, AD_H, () => this._onAdButton(), {
      depth: 40, size: 14, fill: THEME.gold, audio: this.audio, wrap: true,
    });
    this._adState = '';
    // Revizyon 66: kalan hak küçük yazı (düğmenin altında)
    this.adNote = this.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: `${fs(11)}px`, color: THEME_CSS.textDim, resolution: RES,
    }).setOrigin(0.5, 0).setDepth(40);
  }

  /** Revizyon 66: düğme yalnızca JETON sayfasında, paketlerin altındaki ayrılmış yerde (sayfayla kayar). */
  _layoutAd() {
    if (!this.adBtn) return;
    this._refreshAd();
    this._placeAd();
  }

  _placeAd() {
    if (!this.adBtn) return;
    const top = this._top();
    const y = top + (this._adY || 0) - this.scroll;
    const show = this.tab === 'tokens' && this._adY != null && y >= top && y + AD_H + 22 <= this.h;
    const aw = Math.min(AD_MAX_W, this.w - 24);
    if (this.adBtn.w !== aw || this.adBtn.h !== AD_H) this.adBtn.resize(aw, AD_H);
    this.adBtn.setPos(Math.round((this.w - aw) / 2), Math.round(y));
    if (this.adBtn.bg.setVisible) this.adBtn.bg.setVisible(show);
    if (this.adBtn.txt.setVisible) this.adBtn.txt.setVisible(show);
    if (this.adNote) {
      this.adNote.setPosition(this.w / 2, y + AD_H + 6);
      this.adNote.setVisible(show);
    }
  }

  /** Düğme metni / rengi güncel durumdan (kalan hak, Destekçi, limit) gelir. */
  _refreshAd() {
    if (!this.adBtn) return;
    let s = this.ads ? this.ads.storeButtonState() : { state: 'disabled', reward: ADS.shopExitReward, used: 0, max: ADS.maxPerDay };
    // Revizyon B2a: sunucu 'ads' özelliğini kapattıysa (VANTAGE_FLAGS_OFF) düğme ÖNCEDEN gri (Destekçi ödülleri otomatik; onlara dokunulmaz)
    if (this.world.isFeatureOff('ads') && s.state !== 'supporter') s = { ...s, state: 'off' };
    const reset = timeLeftText(msUntilDayEnd(Date.now())); // Türkiye gece yarısı: sunucu sayacıyla aynı gün sınırı
    const key = `${s.state}|${s.used}|${s.reward}|${reset}|${s.state === 'off' ? this.world.featureOffNote('ads') : ''}`; // B2c: gri nedeni (kapalı / bakım / bekleniyor) etikette
    this._adState = s.state;
    const left = Math.max(0, (s.max || 0) - (s.used || 0));
    if (this.adNote) {
      this.adNote.setText(
        s.state === 'supporter' ? 'Destekçi: ödüller otomatik'
          : s.state === 'disabled' || s.state === 'off' ? ''
            : s.state === 'limit' ? 'Hak her gün Türkiye gece yarısı yenilenir'
              : `Yenilenmesine ${reset}  •  Türkiye saati`
      );
    }
    if (this._adKey === key) return;
    this._adKey = key;
    const b = this.adBtn;
    switch (s.state) {
      case 'ready':
        b.setLabel(`REKLAM İZLE, +${s.reward} JETON KAZAN\nBugün kalan hak: ${left}/${s.max}`);
        b.setFill(THEME.gold);
        b.bg.setAlpha(1);
        b.txt.setAlpha(1);
        break;
      case 'limit':
        b.setLabel(`LİMİT DOLDU  (${s.used}/${s.max})\nYenilenmesine ${reset}`);
        b.setFill(COLORS.btn);
        b.bg.setAlpha(0.7);
        b.txt.setAlpha(0.8);
        break;
      case 'supporter':
        b.setLabel('DESTEKÇİ AKTİF\nÖdüller otomatik');
        b.setFill(COLORS.btnGood);
        b.bg.setAlpha(0.85);
        b.txt.setAlpha(1);
        break;
      case 'off':
        b.setLabel(`REKLAM İZLE\n${this.world.featureOffNote('ads')}`);
        b.setFill(COLORS.btn);
        b.bg.setAlpha(0.6);
        b.txt.setAlpha(0.7);
        break;
      default:
        b.setLabel('REKLAM İZLE\nŞu an hazır değil');
        b.setFill(COLORS.btn);
        b.bg.setAlpha(0.6);
        b.txt.setAlpha(0.7);
        break;
    }
  }

  _onAdButton() {
    if (this._modal || this._busy) return;
    if (this._blockedOff('ads')) return; // Revizyon B2a: gri düğme, ağ isteği yok
    const s = this.ads ? this.ads.storeButtonState().state : 'disabled';
    if (s === 'ready') { this._watchAd(); return; }
    if (s === 'supporter') this.toasts.show(ADS_REASON_TEXT.ads_removed, 'info');
    else if (s === 'limit') this.toasts.show(ADS_REASON_TEXT.daily_limit, 'warn');
    else if (s === 'busy') this.toasts.show(ADS_REASON_TEXT.busy, 'info');
    else this.toasts.show(ADS_REASON_TEXT.not_configured, 'warn');
  }

  // -------------------------------------------------------------------
  // BAYRAK GRİDİ (sanal kaydırma)
  // -------------------------------------------------------------------
  _buildGrid() {
    this.gridView.removeAll(true);
    const sets = this.tab === 'sets';
    const raw = sets ? SET_LIST : COSMETIC_TYPES[this.tab] ? getCosmeticsByType(this.tab) : getFlagsByType(this.tab);
    // Revizyon 36: liste fiyatına göre sıralı (set için tüm parçalar alınırken tam fiyat); Günün Teklifi sırayı oynatmaz
    const emptyOwned = new Set();
    const priceFn = sets ? (x) => setPrice(x, emptyOwned) : (x) => x.price;
    // SETLER: 3 ULTRA SET vitrin olarak her zaman en üstte kalır (kendi aralarında da seçili sıraya uyar), normal setler sıralanır
    const items = sets
      ? [...sortStoreItems(raw.filter((x) => x.ultra), this._sortMode, priceFn), ...sortStoreItems(raw.filter((x) => !x.ultra), this._sortMode, priceFn)]
      : sortStoreItems(raw, this._sortMode, priceFn);
    // Revizyon 65: kart genişliği ekrana göre (telefonda 3 sütun, ~112 x 128); setler eski sabit ölçüde
    const cg = cardGrid(this.w, GAP);
    const cw = sets ? SET_W : cg.cw;
    const ch = sets ? SET_H : cg.ch;
    const cols = sets ? Math.max(2, Math.floor((this.w - GAP) / (cw + GAP))) : cg.cols;
    const left = Math.floor((this.w - (cols * cw + (cols - 1) * GAP)) / 2);
    const rowH = ch + GAP;
    const rows = Math.ceil(items.length / cols);
    // Revizyon 41: üstte 1 + altta 2 tampon satır (kaydırırken yeni satır ekran dışında hazırlanır, görünür karede kurulmaz)
    const poolRows = Math.min(rows, Math.ceil(this._viewH() / rowH) + 4);

    const pool = [];
    for (let i = 0; i < poolRows * cols; i++) pool.push(this._makeCard(cw, ch));

    this._grid = {
      items, cols, left, rowH, rows, poolRows, pool, cw, ch,
      top: GAP + SORT_H, // ilk kart satırının y'si (üstte SIRALA şeridi var)
      contentH: SORT_H + rows * rowH + GAP + 24,
    };
    this._buildSortChip(left, Math.min(this.w - GAP * 2, cols * cw + (cols - 1) * GAP), items.length);
    this._updateGrid(true);
  }

  /** Izgaranın üstündeki SIRALA şeridi: dokununca UCUZDAN PAHALIYA > PAHALIDAN UCUZA > NADİRLİĞE GÖRE döner. */
  _buildSortChip(x, w, count) {
    const cy = GAP + SORT_CHIP_H / 2;
    const bg = this.add.rectangle(x, GAP, w, SORT_CHIP_H, THEME.card, 1).setOrigin(0, 0).setStrokeStyle(1, STROKE);
    // Sıralama simgesi (vektör): yukarı / aşağı iki üçgen - "dokununca değişir" ipucu
    const icon = this.add.graphics();
    icon.fillStyle(THEME.gold, 1);
    const ix = x + 16;
    icon.fillTriangle(ix, cy - 3, ix - 5, cy - 9, ix + 5, cy - 9);
    icon.fillTriangle(ix, cy + 3, ix - 5, cy + 9, ix + 5, cy + 9);
    const lab = this.add
      .text(x + 32, cy, 'SIRALA', {
        fontFamily: FONT, fontSize: `${fs(12)}px`, fontStyle: weightFor(12, true), color: THEME_CSS.textDim, resolution: RES,
      })
      .setOrigin(0, 0.5);
    const val = this.add
      .text(x + 32 + lab.width + 10, cy, SORT_LABELS[this._sortMode], {
        fontFamily: FONT, fontSize: `${fs(14)}px`, fontStyle: weightFor(14, true), color: THEME_CSS.goldSoft, resolution: RES,
      })
      .setOrigin(0, 0.5);
    const cnt = this.add
      .text(x + w - 12, cy, `${count} ürün`, {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: weightFor(11, false), color: THEME_CSS.textDim, resolution: RES,
      })
      .setOrigin(1, 0.5);
    this.gridView.add([bg, icon, lab, val, cnt]);
    this._grid.chip = { x, w, bg, icon, lab, val, cnt };
  }

  /** SIRALA şeridine dokunuş: sonraki mod, ızgara baştan sıralanır ve en üste döner. */
  _cycleSort() {
    this._sortMode = nextSortMode(this._sortMode);
    this.scroll = 0;
    this.vel = 0;
    this._buildGrid();
    this._applyScroll();
  }

  _makeCard(cw = CARD_W, ch = CARD_H) {
    const bg = this.add.rectangle(0, 0, cw, ch, THEME.card, 1).setOrigin(0, 0);
    let plateG = null;
    const plateH = plate(this, bg, { style: 'panel', accent: PAL.steel, register: (g) => { plateG = g; } });
    const gfx = this.add.graphics();
    const emoji = makeEmblemGlyph(this, '', cw / 2, 32, 36, 0xffffff); // B2b-1: amblem simgesi (alan adı eski kodla uyumlu kalsın diye "emoji")
    const name = this.add
      .text(cw / 2, 54, '', {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: '500', color: THEME_CSS.text, align: 'center',
        wordWrap: { width: cw - 10 }, maxLines: 2, resolution: RES,
      })
      .setOrigin(0.5, 0);
    const status = this.add
      .text(cw - 6, ch - 20, '', {
        fontFamily: FONT, fontSize: `${fs(12)}px`, fontStyle: '600', color: THEME_CSS.goldSoft, align: 'right',
        wordWrap: { width: cw - 30 }, resolution: RES,
      })
      .setOrigin(1, 0);
    // Unvan önizlemesi / set alt satırı için ek metin
    const sub = this.add
      .text(cw / 2, 38, '', {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: '600', color: THEME_CSS.textSoft, align: 'center',
        wordWrap: { width: cw - 8 }, resolution: RES,
      })
      .setOrigin(0.5, 0);
    // Köşe etiketi (-%50 TEKLİF / LİMİTLİ): ayrı Graphics, çünkü çerçeve kartları gfx'i her karede siler
    const tagG = this.add.graphics();
    const tag = this.add
      .text(0, 0, '', {
        fontFamily: FONT, fontSize: `${fs(9)}px`, fontStyle: '700', color: THEME_CSS.text, resolution: RES,
      })
      .setOrigin(0.5)
      .setVisible(false);
    // PRESTİJ katmanı (yalnızca Destansı / Efsanevi): sönük nefes çerçevesi + alevli PRESTİJ rozeti
    const fxG = this.add.graphics();
    const ptag = this.add
      .text(0, 0, BADGE_STYLES.prestige.label, {
        fontFamily: FONT, fontSize: `${fs(8)}px`, fontStyle: '700', color: BADGE_STYLES.prestige.css,
        stroke: THEME_CSS.shadow, strokeThickness: 2, resolution: RES,
      })
      .setOrigin(0.5)
      .setVisible(false);
    // Revizyon 65: nadirlik çerçevesi (2 px) + köşe harfi (Y / N / D / E)
    const rarG = this.add.graphics();
    const rarTxt = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: `${fs(9)}px`, fontStyle: '700', color: THEME_CSS.text, resolution: RES })
      .setOrigin(0.5)
      .setVisible(false);
    const container = this.add.container(0, 0, [bg, plateG, gfx, emoji, name, status, sub, rarG, rarTxt, tagG, tag, fxG, ptag]);
    this.gridView.add(container);
    return {
      container, bg, plate: plateH, gfx, emoji, name, status, sub, tagG, tag, fxG, ptag, rarG, rarTxt, cw, ch,
      index: -1, stamp: '', frameItem: null, prestige: null,
    };
  }

  /** Köşe etiketi: kind = 'deal' | 'limited' | 'ultra' | null */
  _decorateCard(card, kind) {
    card.tagG.clear();
    if (!kind) { card.tag.setText('').setVisible(false); return; }
    const label = kind === 'deal' ? `-%${this._deal.percent}` : BADGE_STYLES[kind].label;
    const st = BADGE_STYLES[kind];
    const tw = Math.round(label.length * fs(9) * 0.58) + 12;
    const th = 13;
    card.tagG.fillStyle(st.a, 1);
    card.tagG.fillRect(0, 0, tw, th);
    card.tagG.fillStyle(st.b, 0.9);
    card.tagG.fillRect(0, 0, tw, 7);
    card.tagG.lineStyle(1, st.edge, 0.9);
    card.tagG.strokeRect(0.5, 0.5, tw - 1, th - 1);
    card.tag.setText(label).setPosition(tw / 2, th / 2 + 0.5).setVisible(true);
  }

  _assignCard(card, item, index, x, y) {
    card.container.setPosition(x, y);
    card.container.setVisible(true);

    const w = this.world;
    if (isSetItem(item)) { this._assignSetCard(card, item, index); return; }
    const cos = isCosmeticItem(item);
    const owned = cos ? w.ownsCosmetic(item.id) : w.ownsFlag(item.id);
    const equipped = cos ? w.equippedCosmetic(item.type) === item.id : w.profile.equippedFlag === item.id;
    const lock = cos && !owned ? cosmeticLock(item, w.peakLeagueIndex(), LEAGUE_NAMES) : null;
    const earn = !owned && item.earn ? earnText(item, true) : ''; // bayraklar da kazanılabilir (sezon ödülü)
    const isDeal = !owned && !earn && !lock && this._deal.id === item.id;
    const limited = !isDeal && isLimitedItem(item);
    const price = isDeal ? this._deal.price : item.price;
    const stamp = `${item.id}|${owned ? 1 : 0}|${equipped ? 1 : 0}|${lock ? 1 : 0}|${isDeal ? price : 0}|${limited ? 1 : 0}`;
    card.frameItem = cos && item.type === 'frame' ? item : null; // animasyon için
    if (card.index === index && card.stamp === stamp) return; // değişiklik yok
    card.index = index;
    card.stamp = stamp;

    const rarityColor = cos ? COSMETIC_RARITY[item.rarity].color : RARITY[item.type].color;
    // Şerit rengi: kuşanılı = haki, günün teklifi = amber, aksi halde nadirlik. Prestij ürünler ayrıca nadirlik renginde nefes çerçevesi alır.
    card.plate.setAccent(equipped ? THEME.green : isDeal ? THEME.gold : rarityColor);
    card.bg.setFillStyle(equipped ? OK_FILL : THEME.card, 1);
    this._setPrestige(card, isPrestigeItem(item) ? rarityColor : null);
    const CW = card.cw;
    const CH = card.ch;
    const PV = CARD.previewH;
    card.name.setText(item.name).setPosition(CW / 2, PV + 12).setVisible(true);
    card.sub.setText('');
    card.status.setPosition(CW - 6, CH - 20);
    // Nadirlik: 2 px renkli çerçeve + sol altta köşe harfi (renk körü için harf)
    const rkey = cos ? item.rarity : item.type;
    card.rarG.clear();
    card.rarG.lineStyle(2, equipped ? THEME.green : rarityColor, 0.85);
    card.rarG.strokeRect(1, 1, CW - 2, CH - 2);
    card.rarG.fillStyle(rarityColor, 1);
    card.rarG.fillRect(4, CH - 20, 15, 15);
    card.rarTxt.setText(rarityTag(rkey)).setPosition(11.5, CH - 12.5).setColor(cssColor(onFill(rarityColor))).setVisible(true);

    card.status.setFontSize(fs(earn ? 10 : 12));
    if (equipped) card.status.setText('KUŞANILDI').setColor(THEME_CSS.greenSoft);
    else if (owned) card.status.setText('ALINDI').setColor(THEME_CSS.textSoft);
    else if (earn) card.status.setText(earn).setColor(THEME_CSS.iceSoft);
    else if (lock) card.status.setText(lock).setColor(THEME_CSS.redSoft);
    else card.status.setText(`${price} JETON`).setColor(isDeal ? PAL_CSS.warn : THEME_CSS.goldSoft);
    fitText(card.status, CW - 28);

    card.gfx.clear();
    card.emoji.setPosition(CW / 2, 32);
    if (!cos) {
      card.emoji.setVisible(false);
      const fx = CW / 2 - 38;
      drawFlag(card.gfx, fx, 8, 76, 50, item.spec); // ülke dahil tüm bayraklar kodla çizilir (Revizyon 65: daha büyük)
      card.gfx.lineStyle(1, THEME.textSoft, 0.35);
      card.gfx.strokeRect(fx, 8, 76, 50);
      this._decorateCard(card, isDeal ? 'deal' : limited ? 'limited' : null);
      return;
    }

    // ---- Kozmetik önizlemeleri ----
    card.emoji.setVisible(false);
    if (item.type === 'emblem') {
      drawEmblemBadge(card.gfx, CW / 2, 32, 25, item.color, isPrestigeItem(item));
      setEmblemGlyph(card.emoji, item.icon, emblemInk(item.color));
      setEmblemGlyphSize(card.emoji, 32).setPosition(CW / 2, 32);
    } else if (item.type === 'border') {
      drawBorderPreview(card.gfx, 14, 8, CW - 28, 48, item.color);
    } else if (item.type === 'trail') {
      drawTrailPreview(card.gfx, 8, 8, CW - 16, 48, item.color, item.color2);
    } else if (item.type === 'frame') {
      this._drawFramePreview(card, item, 0);
    } else if (item.type === 'title') {
      // Oyundaki görünüm: koyu etiket + beyaz isim çizgisi + altında renkli unvan
      card.gfx.fillStyle(THEME.shadow, 0.9);
      card.gfx.fillRect(14, 10, CW - 28, 24);
      card.gfx.fillStyle(THEME.text, 0.85);
      card.gfx.fillRect(22, 18, CW - 44, 4);
      card.sub.setText(item.name).setColor(cssColor(readable(rarityColor))).setPosition(CW / 2, 40);
      fitText(card.sub, CW - 8);
      card.name.setVisible(false);
    } else if (item.type === 'pattern') {
      drawPatternPreview(card.gfx, 10, 6, CW - 20, 50, item.kind);
    } else if (item.type === 'blast') {
      drawBlastPreview(card.gfx, 8, 6, CW - 16, PV, item.c1, item.c2, item.shape);
    } else if (item.type === 'bldg') {
      drawBldgPreview(card.gfx, 8, 6, CW - 16, PV, item.plate, item.glow);
    } else if (item.type === 'victory' || item.type === 'elim') {
      drawPaletteChips(card.gfx, 8, 6, CW - 16, PV, item.palette);
    } else if (item.type === 'card') {
      drawCardBackdrop(card.gfx, 8, 8, CW - 16, 46, item.kind, item.c1, item.c2);
      card.gfx.fillStyle(THEME.text, 0.8);
      card.gfx.fillRect(16, 28, CW - 40, 4);
    } else if (item.type === 'maptheme') {
      drawMapThemePreview(card.gfx, 8, 6, CW - 16, PV, item.colors);
    } else if (item.type === 'ship' || item.type === 'wship' || item.type === 'tship' || item.type === 'lship') {
      drawShipPreview(card.gfx, 8, 6, CW - 16, PV, item.kind, item.c1, item.c2);
    }
    this._decorateCard(card, isDeal ? 'deal' : limited ? 'limited' : null);
  }

  /** SET kartı: ikon + ad + parça sayacı + parça noktaları + (kalan) fiyat. */
  _assignSetCard(card, set, index) {
    const w = this.world;
    const owned = w.ownedCosmeticSet();
    const missing = setMissingItems(set, owned);
    const total = set.items.length;
    const have = total - missing.length;
    const price = missing.length ? setPrice(set, owned) : 0;
    const stamp = `set|${set.id}|${have}|${price}`;
    card.frameItem = null;
    if (card.index === index && card.stamp === stamp) return;
    card.index = index;
    card.stamp = stamp;
    card.rarG.clear();
    card.rarTxt.setVisible(false);
    card.status.setOrigin(0.5, 0);
    this._decorateCard(card, set.ultra ? 'ultra' : null); // ULTRA SET köşe etiketi

    const done = missing.length === 0;
    card.plate.setAccent(done ? THEME.green : set.color);
    card.bg.setFillStyle(done ? OK_FILL : THEME.card, 1);
    this._setPrestige(card, set.ultra ? set.color : null); // ultra setler animasyonlu PRESTİJ çerçevesi alır
    setEmblemGlyph(card.emoji, set.icon, emblemInk(set.color));
    setEmblemGlyphSize(card.emoji, 34).setPosition(SET_W / 2, 22);
    card.name.setText(set.name).setPosition(SET_W / 2, 44).setVisible(true);
    card.sub.setText(`${have}/${total} parça`).setColor(THEME_CSS.textSoft).setPosition(SET_W / 2, 63);

    const g = card.gfx;
    g.clear();
    const dot = total > 8 ? 8 : 12; // 12 parçalık ultra set de kart genişliğine (156) sığar
    const gap = total > 8 ? 3 : 5;
    const rowW = total * dot + (total - 1) * gap;
    let x = (SET_W - rowW) / 2;
    for (const id of set.items) {
      const has = owned.has(id);
      const it = getCosmetic(id);
      const col = it ? COSMETIC_RARITY[it.rarity].color : THEME.textMute;
      if (has) { g.fillStyle(col, 1); g.fillRect(x, 82, dot, dot); }
      else { g.lineStyle(1.5, col, 0.9); g.strokeRect(x + 0.5, 82.5, dot - 1, dot - 1); }
      x += dot + gap;
    }

    card.status.setPosition(SET_W / 2, SET_H - 24).setFontSize(fs(12));
    if (done) card.status.setText('SET TAMAM').setColor(THEME_CSS.greenSoft);
    else card.status.setText(`${exact(price)} JETON`).setColor(THEME_CSS.goldSoft);
  }

  /** Kartı prestij (nadirlik renginde sönük nefes çerçevesi + PRESTİJ rozeti) ya da sade (mat) yapar. color = nadirlik rengi ya da null. */
  _setPrestige(card, color) {
    card.prestige = color;
    if (color === null) {
      card.fxG.clear();
      card.ptag.setVisible(false);
      return;
    }
    const tw = Math.round(BADGE_STYLES.prestige.label.length * fs(8) * 0.6) + 10;
    card.ptag.setPosition(card.cw - tw / 2 - 3, 7.5).setVisible(true);
    card.ptagW = tw;
  }

  _drawPrestige(card, time) {
    const g = card.fxG;
    const w = card.cw;
    const h = card.ch;
    const t = time * 0.001;
    // Revizyon 51: SÖNÜK "NEFES": 3,5 sn'lik yavaş döngü (eski ~1,8 sn nabız yerine), alfa aralığı dar; "Hareketi azalt" / Pil tasarrufunda sabit.
    // Beyaz köşe parantezleri KALDIRILDI: çerçeve yalnızca nadirlik renginde.
    const calm = runtime.reduceMotion || runtime.batterySaver;
    const pulse = calm ? 0.5 : 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / PRESTIGE_BREATH_S + card.index * 0.7);
    g.clear();
    // Revizyon 65: yalnızca TON değişir (alfa aralığı %10, 3,5 sn döngü = 0,29 Hz); parlama / genişleme yok
    void pulse;
    g.lineStyle(2, card.prestige, breathAlpha(time, calm, card.index * 0.7));
    g.strokeRect(1, 1, w - 2, h - 2);
    // alevli rozet (sağ üst)
    drawBadge(g, w - card.ptagW - 3, 1, card.ptagW, 13, 'prestige', time);
  }

  _updatePrestige(time) {
    if (!this._grid) return;
    for (const c of this._grid.pool) {
      if (c.prestige !== null && c.container.visible) this._drawPrestige(c, time);
    }
  }

  _drawFramePreview(card, item, time) {
    const g = card.gfx;
    g.clear();
    const bx = 16;
    const by = 22;
    const bw = (card.cw || CARD_W) - 32;
    const bh = 28;
    g.fillStyle(THEME.shadow, 0.9);
    g.fillRect(bx, by, bw, bh);
    g.fillStyle(THEME.text, 0.85); // örnek isim / asker çizgileri
    g.fillRect(bx + 8, by + 7, bw - 16, 4);
    g.fillStyle(THEME.textDim, 0.8);
    g.fillRect(bx + 14, by + 16, bw - 28, 3);
    drawNameFrame(g, bx, by, bw, bh, item.kind, item.c1, item.c2, time);
  }

  _updateGrid(force) {
    const g = this._grid;
    if (!g) return;
    // Revizyon 41: üstte 1 tampon satır; satır aralığı DEĞİŞMEDİYSE hiçbir şey yapma (eskiden her kaydırma karesinde tüm kartlar
    // gizlenip yeniden atanıyor, parmak olayları + atalet aynı karede birden çok kez çağırıyordu: takılmanın ana sebebi).
    const firstRow = Math.max(0, Math.floor((this.scroll - g.top) / g.rowH) - 1);
    const lastRow = Math.min(g.rows - 1, firstRow + g.poolRows - 1);
    if (!force && g._first === firstRow && g._last === lastRow) return;
    g._first = firstRow;
    g._last = lastRow;

    if (force) g.pool.forEach((c) => { c.stamp = ''; });
    g.pool.forEach((c) => c.container.setVisible(false));

    for (let R = firstRow; R <= lastRow; R++) {
      for (let c = 0; c < g.cols; c++) {
        const idx = R * g.cols + c;
        if (idx >= g.items.length) break;
        const card = g.pool[(R % g.poolRows) * g.cols + c];
        this._assignCard(card, g.items[idx], idx, g.left + c * (g.cw + GAP), g.top + R * g.rowH);
      }
    }
  }

  // -------------------------------------------------------------------
  // GİRDİ: sürükle-kaydır + dokunuş
  // -------------------------------------------------------------------
  _onDown(pointer, over) {
    // Revizyon 65: sekme şeridi: yatay kaydırma + dokunma (parmak kalkınca uygulanır)
    if (!this._modal && !this._busy && pointer.y >= HEADER_H && pointer.y < this._top()) {
      const row = pointer.y < HEADER_H + TAB_H ? 'main' : 'sub';
      this._tabDrag = { id: pointer.id, row, startX: pointer.x, lastX: pointer.x, moved: false, fixed: row === 'main' && pointer.x >= this.w - TAB.pinnedW };
      return;
    }
    if (this._modal && this._pv && this._pvHit(pointer)) { this._pvDrag = { id: pointer.id, startX: pointer.x, lastX: pointer.x }; return; }
    if (over && over.length > 0) return; // başlık / sekme / modal / reklam düğmesi
    if (this._modal || this._busy) return;
    if (pointer.y < this._top()) return;
    this._drag = { id: pointer.id, startY: pointer.y, lastY: pointer.y, t: this.time.now, moved: false };
    this.vel = 0;
  }

  _onMove(pointer) {
    const td = this._tabDrag;
    if (td && pointer.id === td.id) {
      if (!td.moved && Math.abs(pointer.x - td.startX) > TOUCH.tapSlop) td.moved = true;
      if (td.moved && !td.fixed) {
        const dx = pointer.x - td.lastX;
        const lay = this._stripInfo && this._stripInfo[td.row];
        if (lay) {
          this._tabScroll[td.row] = clampScroll(this._tabScroll[td.row] - dx, lay.contentW, lay.viewW);
          this._layoutHeader();
        }
      }
      td.lastX = pointer.x;
      return;
    }
    const pd = this._pvDrag;
    if (pd && pointer.id === pd.id) { pd.lastX = pointer.x; return; }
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
    const td = this._tabDrag;
    if (td && pointer.id === td.id) {
      this._tabDrag = null;
      const pend = this._tabPend;
      this._tabPend = null;
      if (!td.moved && pend) {
        if (this.audio) this.audio.play('click');
        if (pend.row === 'main') this._setGroup(pend.target);
        else this._setTab(pend.target);
      }
      return;
    }
    const pd = this._pvDrag;
    if (pd && pointer.id === pd.id) {
      this._pvDrag = null;
      const dir = swipeDir(pd.lastX - pd.startX);
      if (dir !== 0) this._setAngle(nextAngle(this._pv ? this._pv.angle : 0, dir));
      return;
    }
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    this._drag = null;
    if (!d.moved && this.time.now - d.t < 500) this._tap(pointer.x, pointer.y);
  }

  _tap(px, py) {
    const ly = py - this._top() + this.scroll; // içerik koordinatı

    if (this._isPage()) {
      for (const h of this._hits) {
        if (px >= h.x && px <= h.x + h.w && ly >= h.y && ly <= h.y + h.h) {
          if (h.enabled) {
            if (this.audio) this.audio.play('click');
            h.fn();
          }
          return;
        }
      }
      return;
    }

    const g = this._grid;
    if (!g) return;
    const rx = px - g.left;
    const col = Math.floor(rx / (g.cw + GAP));
    const inX = rx - col * (g.cw + GAP);
    // SIRALA şeridi: görünen 44 px + altındaki / üstündeki boşluk da dokunuşu yakalar (parmak payı)
    if (ly >= GAP - 4 && ly < GAP + SORT_CHIP_H + 6 && g.chip && px >= g.chip.x - 6 && px <= g.chip.x + g.chip.w + 6) {
      if (this.audio) this.audio.play('click');
      this._cycleSort();
      return;
    }
    const row = Math.floor((ly - g.top) / g.rowH);
    const inY = ly - g.top - row * g.rowH;
    if (col < 0 || col >= g.cols || row < 0 || inX > g.cw || inY > g.ch) return;
    const item = g.items[row * g.cols + col];
    if (item) this._onItemTap(item);
  }

  // -------------------------------------------------------------------
  // ÜRÜN EYLEMLERİ
  // -------------------------------------------------------------------
  _onItemTap(item) {
    if (isSetItem(item)) this._onSetTap(item);
    else if (isCosmeticItem(item)) this._onCosmeticTap(item);
    else this._onFlagTap(item);
  }

  // -------------------------------------------------------------------
  // KOZMETİK EYLEMLERİ (amblem / çerçeve / sınır / iz ...)
  // -------------------------------------------------------------------
  _onCosmeticTap(item) {
    const w = this.world;
    if (this.audio) this.audio.play('click');

    if (w.ownsCosmetic(item.id)) {
      this._toggleCosmetic(item);
      return;
    }
    if (item.earn) {
      this.toasts.show(`${item.name}: ${earnText(item)} ile kazanılır.`, 'info');
      return;
    }
    const lock = cosmeticLock(item, w.peakLeagueIndex(), LEAGUE_NAMES);
    if (lock) {
      this.toasts.show(`${item.name}: ${lock.replace('Dereceli: ', '')} ligine ulaşınca açılır.`, 'warn');
      return;
    }
    // Revizyon 65: karta dokunmak = ÖNİZLEME (alt sayfa); satın alma sayfadan, fiyat >= 100 Jeton ise onayla
    this._openPreview(item);
  }

  async _toggleCosmetic(item) {
    const w = this.world;
    if (this._equipping) return;
    this._equipping = true;
    try {
      const equipped = w.equippedCosmetic(item.type) === item.id;
      const res = await w.equipCosmetic(item.type, equipped ? null : item.id);
      if (res && res.ok) {
        const selfOnly = SELF_ONLY_SLOTS.includes(item.type);
        this.toasts.show(equipped ? `${item.name} çıkarıldı.` : `${item.name} kuşanıldı. ${selfOnly ? 'Yalnızca kendi ekranında görünür.' : 'Herkes görecek.'}`, 'good');
        return;
      }
      this.toasts.show(this._flagFailText(res, 'Kuşanılamadı.'), 'warn');
      if (res && (res.reason === 'not_owned' || res.reason === 'no_account')) w.network.refreshAccount();
    } finally {
      this._equipping = false;
    }
  }

  async _buyCosmetic(item) {
    if (this._blockedOff('shop')) return;
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyCosmetic(item.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Satın alma başarısız oldu.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({ kind: 'item', item });
    // Revizyon 66: OTOMATİK KUŞANMA YOK; mevcut kuşanılan değişmez. KUŞAN düğmesi öne çıkar.
    this.toasts.show(`${item.name} satın alındı. Kuşanmak için KUŞAN'a bas.`, 'good');
    this._offerEquip(item);
  }

  /** Satın alma sonrası: damga oturunca ürünün sayfası "KUŞAN" öne çıkarak açılır (kuşanma oyuncuya aittir). */
  _offerEquip(item) {
    this._justBought = item.id;
    this.time.delayedCall(1100, () => {
      if (!this.sys || this._modal || this._justBought !== item.id) return;
      if (this._ownsItem(item)) { this._openPreview(item); this._justBought = null; }
    });
  }

  // -------------------------------------------------------------------
  // SET EYLEMLERİ
  // -------------------------------------------------------------------
  _onSetTap(set) {
    const w = this.world;
    if (this.audio) this.audio.play('click');
    const owned = w.ownedCosmeticSet();
    const missing = setMissingItems(set, owned);
    if (!missing.length) {
      this.toasts.show(`${set.name}: tüm parçalar envanterde. Parçalar kendi sekmelerinden kuşanılabilir.`, 'info');
      return;
    }
    const price = setPrice(set, owned);
    const full = missing.reduce((a, c) => a + c.price, 0);
    if (w.profile.tokens < price) {
      this._needTokens({ name: `${set.name} seti`, price });
      return;
    }
    this._gate({
      title: set.name,
      body: `${missing.length} eksik parça  •  ${exact(price)} Jeton\nTek tek: ${exact(full)} Jeton  (${exact(full - price)} Jeton tasarruf)\nHepsi satın alınır ve kuşanılır.`,
      confirmLabel: 'SETİ AL',
      feature: 'shop',
      price,
      onConfirm: () => this._buySet(set),
    });
  }

  async _buySet(set) {
    if (this._blockedOff('shop')) return;
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyCosmeticSet(set.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Set satın alınamadı.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({
      kind: 'item', item: { type: 'sets', name: set.name }, groupId: 'sets',
      prestige: set.items.some((id) => isPrestigeItem(getCosmetic(id))),
    });
    this.toasts.show(`${set.name} seti alındı. Parçaları kuşanmak için dokun.`, 'good');
  }

  // -------------------------------------------------------------------
  // BAYRAK EYLEMLERİ
  // -------------------------------------------------------------------
  _onFlagTap(item) {
    const w = this.world;
    if (this.audio) this.audio.play('click');

    if (w.ownsFlag(item.id)) {
      this._toggleEquip(item);
      return;
    }
    if (item.earn) {
      this.toasts.show(`${item.name}: ${earnText(item)} ile kazanılır.`, 'info');
      return;
    }
    // Satın almadan önce: bölgende nasıl görüneceğini göster (satın alma düğmesi önizlemenin içinde)
    this._openPreview(item);
  }

  /** Kuşan / çıkar: sonuç SUNUCU onayına göre bildirilir (reddedilirse eski hâl geri gelir). */
  async _toggleEquip(item) {
    const w = this.world;
    if (this._equipping) return;
    this._equipping = true;
    try {
      const equipped = w.profile.equippedFlag === item.id;
      const res = await w.equipFlag(equipped ? null : item.id);
      if (res && res.ok) {
        this.toasts.show(equipped ? 'Bayrak çıkarıldı.' : `${item.name} bayrağı kuşanıldı.`, 'good');
        return;
      }
      this.toasts.show(this._flagFailText(res, 'Bayrak kuşanılamadı.'), 'warn');
      if (res && (res.reason === 'not_owned' || res.reason === 'no_account')) w.network.refreshAccount();
    } finally {
      this._equipping = false;
    }
  }

  _flagFailText(res, fallback) {
    switch (res && res.reason) {
      case 'not_enough_tokens': return 'Yetersiz Jeton.';
      case 'offline': return 'Sunucu bağlantısı yok.';
      case 'timeout': return 'Sunucu yanıt vermedi. Tekrar denenebilir.';
      case 'not_owned': return 'Bu ürün hesapta yok (liste yenileniyor).';
      case 'already_owned': return 'Bu ürün zaten envanterde.';
      case 'unknown_flag': return 'Bilinmeyen bayrak.';
      case 'unknown_cosmetic': return 'Bilinmeyen ürün.';
      case 'unknown_set': return 'Bilinmeyen set.';
      case 'unknown_emote': return 'Bilinmeyen tepki.';
      case 'free_item': return 'Bu tepki ücretsiz.';
      case 'earn_only': return 'Bu ürün satın alınamaz; oynayarak kazanılır.';
      case 'locked': return 'Bu ürün Dereceli lig kilidi altında.';
      case 'no_account': return 'Hesap doğrulanıyor. Birkaç saniye sonra tekrar denenebilir.';
      case 'busy': return 'Önceki işlem sürüyor…';
      default: return fallback;
    }
  }

  async _buyFlag(item) {
    if (this._blockedOff('shop')) return;
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyFlag(item.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Satın alma başarısız oldu.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({ kind: 'item', item });
    this.toasts.show(`${item.name} bayrağı satın alındı. Kuşanmak için KUŞAN'a bas.`, 'good');
    this._offerEquip(item);
  }

  // -------------------------------------------------------------------
  // SATIN ALMA ONAYI: "TEDARİK ONAYLANDI" damgası + çınlama + ürün envantere uçar
  // -------------------------------------------------------------------
  /**
   * kind: 'item'    -> damga + çınlama; ürün ilgili sekme düğmesine (envanter) uçar
   *       'tokens'  -> damga + çınlama; Jeton kasası bakiyeye uçar (sub: "+N JETON")
   *       'stamp'   -> yalnızca damga + çınlama (Destekçi Paketi)
   *       'small'   -> damgasız: jeton sesi; Jeton bakiyeye uçar (reklam / günlük ödül; satın alma değil)
   * prestige: Destansı / Efsanevi ürün -> kehribar mürekkep damga + kıvılcım (varsayılan: ürüne göre)
   */
  _celebrate({ kind = 'item', item = null, groupId = null, sub = null, prestige = null, amount = 0, lines = null } = {}) {
    // Revizyon 64: satın alma = alçak MÜHÜR sesi (parlak çınlama yok); küçük ödüller (reklam / günlük) = jeton sesi
    if (this.audio) this.audio.play(kind === 'small' ? 'coin' : 'seal');
    const b = this.burst;
    if (!b) return;
    const W = this.w;
    const H = this.h;
    const from = this._buyFrom || { x: W / 2, y: H * 0.42 };
    this._buyFrom = null;
    const isPrestige = prestige !== null ? prestige : !!(item && isPrestigeItem(item));

    if (kind !== 'small' && this.stamp) {
      this.stamp.show({
        x: W / 2, y: H * 0.4, prestige: isPrestige,
        sub: sub || (item && item.name ? String(item.name).toLocaleUpperCase('tr-TR') : null),
        lines: lines || this._receiptLines(item, sub, kind),
      });
      if (isPrestige) b.sparkle(W / 2, H * 0.4, 26, THEME.goldSoft, { speed: 230 });
    }
    if (kind === 'stamp') return;

    if (kind === 'small' && amount > 0 && this.econ) {
      // Revizyon 64: reklam / günlük ödül: "+N" jeton yazısı sayaçta + en çok 5 mat jeton sayaca uçar
      const toS = { x: this.balanceIc ? this._balanceIconX() : W - 90, y: 22 };
      this.econ.gain(toS.x, toS.y + 26, `+${amount}`, 'token');
      const n = this.econ.coins(from, toS, amount * 1000, (i) => { if (i === 0) { this._pulseBalance(); this.econ.tick(this.balance); } }, 'token');
      if (!n) this._pulseBalance();
      return;
    }
    if (kind === 'tokens' || kind === 'small') {
      const to = { x: this.balanceIc ? this._balanceIconX() : W - 90, y: 22 };
      b.fly({
        from, to, duration: 0.85, color: THEME.gold, scale: 0.9,
        art: (g, x, y, s) => {
          g.fillStyle(THEME.gold, 1);
          g.fillCircle(x, y, 7 * s);
          g.fillStyle(THEME.goldDeep, 1);
          g.fillCircle(x, y, 3.5 * s);
        },
        onArrive: () => this._pulseBalance(),
      });
      return;
    }

    // Ürün: ilgili grubun sekme düğmesine uç ve düğmeyi haki yak
    const gid = groupId || (item && (GROUP_OF[item.type] || GROUPS[0]).id);
    const idx = Math.max(0, GROUPS.findIndex((g) => g.id === gid));
    const tb = this.tabBtns[idx];
    const to = tb ? { x: tb.x + tb.w / 2, y: tb.y + tb.h / 2 } : { x: W / 2, y: HEADER_H + 20 };
    const rar = item && item.rarity ? COSMETIC_RARITY[item.rarity] : item && RARITY[item.type];
    const color = rar ? rar.color : THEME.goldSoft;
    const isFlagArt = item && !isCosmeticItem(item) && item.spec;
    b.fly({
      from, to, duration: 1.0, color: readable(color, THEME.panel, 3), scale: 1.1, prestige: isPrestige,
      art: isFlagArt ? (g, x, y, s) => drawFlag(g, x - 13 * s, y - 8 * s, 26 * s, 16 * s, item.spec) : null,
      onArrive: () => {
        if (tb) {
          tb.setFill(COLORS.btnGood);
          this.time.delayedCall(550, () => { if (this.tabBtns) this._layoutHeader(); });
        }
      },
    });
  }

  _balanceIconX() {
    return this.w - 12 - (this.balance.width || 80) - 16;
  }

  /** IAP makbuz fişi satırları (C konsepti): kalem + durum; fiyat bilgisi çağıran verirse `lines` ile gelir. */
  _receiptLines(item, sub, kind) {
    if (kind === 'stamp') return null;
    const name = item && item.name ? String(item.name) : sub ? String(sub) : null;
    if (!name) return null;
    return [`KALEM: ${name}`, 'DURUM: ONAYLANDI'];
  }

  _pulseBalance() {
    if (!this.balance || !this.balance.setColor) return;
    this.balance.setColor(THEME_CSS.text);
    this.time.delayedCall(350, () => { if (this.balance && this.balance.setColor) this.balance.setColor(THEME_CSS.iceSoft); });
  }

  // -------------------------------------------------------------------
  // IAP / REKLAM EYLEMLERİ
  // -------------------------------------------------------------------
  /**
   * Revizyon B2a: sunucu bu özelliği (offers | shop | ads) kapattıysa ağ isteği göndermeden sakin bildirim gösterir; true döner.
   * Düğmeler zaten önceden gri çizilir; bu, griye dokunana nedenini söyler.
   */
  _blockedOff(flag) {
    if (!this.world.isFeatureOff(flag)) return false;
    this.toasts.show(this.world.featureOffText(flag), 'warn'); // Revizyon B2c: kapalı / bakımda / bilgi bekleniyor
    return true;
  }

  /** Teklif satırı / kartı satın alınabilirse ve 'offers' kapalıysa: gri "ŞU AN KAPALI" hap (dokunuş bildirim gösterir). TOPLA / ALINDI / AKTİF dokunulmaz. */
  _offersOff(o, fillKey) {
    if (!this.world.isFeatureOff('offers') || !/^(YENİLE\s+)?\$/.test(o.pill || '')) return o;
    return { ...o, pill: this.world.featureOffLabel('offers'), [fillKey]: COLORS.btn, enabled: false, fn: () => { this._blockedOff('offers'); } };
  }

  /** Jeton paketi hapı: 'shop' kapalıysa gri "ŞU AN KAPALI", değilse fiyat. */
  _packPill(x, y, w, h, pkg) {
    if (this.world.isFeatureOff('shop')) this._pill(x, y, w, h, this.world.featureOffLabel('shop'), COLORS.btn, false);
    else this._pill(x, y, w, h, `$${pkg.priceUSD.toFixed(2)}`, COLORS.btnActive);
  }

  async _runBusy(label, fn) {
    if (this._busy) return null;
    this._showBusy(label);
    try {
      return await fn();
    } finally {
      this._hideBusy();
    }
  }

  async _buyPackage(pkg) {
    if (this._blockedOff('shop')) return;
    if (this._guestGate(() => this._buyPackage(pkg))) return;
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseTokens(pkg.id));
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'tokens', sub: `+${res.total} JETON` });
      this.toasts.show(`+${res.total} Jeton eklendi`, 'good');
    } else {
      this.toasts.show(IAP_REASON_TEXT[res.reason] || IAP_REASON_TEXT.error, res.reason === 'cancelled' ? 'info' : 'warn');
    }
  }

  async _buyRemoveAds() {
    if (this._blockedOff('shop')) return;
    if (this._guestGate(() => this._buyRemoveAds())) return;
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseRemoveAds());
    if (!res) return;
    if (res.ok) {
      this._celebrate({ kind: 'stamp', sub: 'DESTEKÇİ PAKETİ', prestige: false });
      this.toasts.show('Destekçi Paketi aktif.', 'good');
    } else {
      this.toasts.show(IAP_REASON_TEXT[res.reason] || IAP_REASON_TEXT.error, res.reason === 'cancelled' ? 'info' : 'warn');
    }
  }

  async _watchAd() {
    if (this._blockedOff('ads')) return;
    if (!this.ads || !this.ads.canWatch()) {
      this.toasts.show(ADS_REASON_TEXT.daily_limit, 'warn');
      return;
    }
    const res = await this._runBusy('Reklam yükleniyor…', () => this.ads.showRewarded({ placement: 'store' }));
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'small', amount: res.reward || 0 });
      this.toasts.show(`ÖDÜL ALINDI: +${res.reward} Jeton`, 'good');
    } else {
      this.toasts.show(ADS_REASON_TEXT[res.reason] || ADS_REASON_TEXT.error, 'warn');
    }
    this._refreshAd();
    if (this._isPage()) this._rebuildPage();
  }

  /** Revizyon 64 (C): günlük sandık: şerit + sandık + sıçrayan ödüller; jetonlar sayaca uçar. */
  _dailyChest(res) {
    const W = this.w;
    const H = this.h;
    const items = [{ label: `+${res.tokens} JETON`, kind: 'token' }];
    if (res.supporterBonus) items.push({ label: 'DESTEKÇİ', kind: 'gold' });
    if (!this.econ) { this._celebrate({ kind: 'small', amount: res.tokens || 0 }); return; }
    this.econ.chestOpen({
      x: W / 2, y: H * 0.42, day: res.day || 1, cycle: res.cycle || 7, items,
      onOpen: () => this._celebrate({ kind: 'small', amount: res.tokens || 0 }),
    });
  }

  async _claimDaily() {
    const res = await this._runBusy('İşleniyor…', () => this.world.claimDailyLogin());
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._dailyChest(res);
      this.toasts.show(
        `+${res.tokens} Jeton günlük ödül${res.supporterBonus ? ` (Destekçi bonusu dahil)` : ''}. Gün ${res.day}/${res.cycle}.`,
        'good'
      );
    } else if (res.reason === 'already_claimed') {
      this.toasts.show('Bugünkü ödül zaten toplandı.', 'info');
      this.world.network.refreshAccount();
    } else {
      this.toasts.show(this._flagFailText(res, 'Ödül alınamadı.'), 'warn');
    }
    if (this.tab === 'tokens') { this._buildTokenView(); this._applyScroll(); }
  }

  async _restore() {
    const res = await this._runBusy('Geri yükleniyor…', () => this.iap.restorePurchases());
    if (!res) return;
    if (!res.ok) this.toasts.show(IAP_REASON_TEXT[res.reason] || IAP_REASON_TEXT.error, 'warn');
    else if (res.restored.length) this.toasts.show('Satın alımlar geri yüklendi.', 'good');
    else this.toasts.show('Geri yüklenecek satın alım bulunamadı.', 'info');
  }

  // -------------------------------------------------------------------
  // PROFİL DEĞİŞİMİ
  // -------------------------------------------------------------------
  _rebuildPage() {
    if (this.tab === 'tokens') this._buildTokenView();
    else if (this.tab === 'featured') this._buildFeatured();
    else if (this.tab === 'emote') this._buildEmoteView();
    else if (this.tab === 'offers') this._buildOffersView();
    this._applyScroll();
  }

  _onProfileChanged() {
    this._refreshBalance();
    this._refreshAd();
    if (this._isPage()) {
      this._rebuildPage();
    } else if (this._grid) {
      this._updateGrid(true);
    }
  }

  /** Günün Teklifi geri sayımı + gün değişimi (Türkiye gece yarısı) kontrolü. */
  /** Günün Teklifi ilerleme çubuğu + SON 3 SAAT etiketi (Revizyon 66). Yalnızca değişince çizer. */
  _drawDealBar() {
    const d = this._dealBar;
    if (!d || !d.g || d.g.active === false) return;
    const left = msUntilDealEnd(this.nowMs());
    const px = Math.round(d.w * dealProgress(left));
    const last = isLastHours(left);
    if (this._dealLast && this._dealLast.active !== false) this._dealLast.setVisible(last);
    if (d.last === px && d.lastLate === last) return;
    d.last = px; d.lastLate = last;
    d.g.clear();
    d.g.fillStyle(THEME.shadow, 0.6);
    d.g.fillRect(d.x, d.y, d.w, 4);
    d.g.fillStyle(last ? THEME.orange : THEME.goldSoft, 1);
    d.g.fillRect(d.x, d.y, px, 4);
  }

  _tickDeal() {
    const now = this.nowMs();
    const key = dealDateKey(now);
    if (key !== this._deal.dateKey) {
      this._deal = dealForDate(key);
      this._layoutAll(); // yeni teklif: sayfa / kart etiketleri yenilenir
      return;
    }
    if (this._dealLabel && this._dealLabel.active !== false) {
      const str = `Teklif bitiyor: ${formatCountdown(msUntilDealEnd(now))}`;
      if (this._dealLabel.text !== str) this._dealLabel.setText(str);
    }
    this._drawDealBar();
    for (const o of this._offerLabels) {
      if (o.t && o.t.active !== false) {
        const str = o.fn(now);
        if (o.t.text !== str) o.t.setText(str);
      }
    }
  }

  // -------------------------------------------------------------------
  // MODAL PENCERELER
  // -------------------------------------------------------------------
  /** Büyük harcama onayı (Ayarlar > Oynanış): bu tutar ve üzeri Jeton harcamada uyarı satırı + kırmızı onay düğmesi. 0 = kapalı. */
  _isBigSpend(price) {
    return price > 0 && runtime.bigSpend > 0 && price >= runtime.bigSpend;
  }

  _confirm({ title, body, confirmLabel, cancelLabel = 'VAZGEÇ', flag = null, price = 0, feature = null, onConfirm }) {
    this._closeModal();
    const big = this._isBigSpend(price);
    if (big) {
      const have = this.world.profile.tokens;
      body += `\n\nBÜYÜK HARCAMA: bakiye ${have} -> ${Math.max(0, have - price)} Jeton olur.`;
    }
    const W = this.w;
    const H = this.h;
    const objs = [];
    const add = (o) => { objs.push(o); return o; };

    const dim = add(rect(this, 0, 0, W, H, THEME.shadow, 0.8, 80));
    dim.setInteractive();
    const pw = Math.min(360, W - 24);
    const ph = (flag ? 250 : 190) + (big ? 48 : 0);
    const px = Math.round((W - pw) / 2);
    const py = Math.round(Math.max(8, (H - ph) / 2));
    const panel = add(rect(this, px, py, pw, ph, COLORS.panel, 1, 81));
    panel.setInteractive();
    plate(this, panel, { style: 'panel', accent: PAL.gold });

    add(title_(this, W / 2, py + 14, title, 18, THEME_CSS.goldSoft, 82)).setOrigin(0.5, 0);

    let by = py + 48;
    if (flag) {
      const g = add(this.add.graphics().setDepth(82));
      drawFlag(g, W / 2 - 45, by, 90, 60, flag.spec); // ülke dahil tüm bayraklar kodla çizilir
      g.lineStyle(1, THEME.textSoft, 0.4);
      g.strokeRect(W / 2 - 45, by, 90, 60);
      by += 70;
    }
    add(text(this, W / 2, by, body, 14, THEME_CSS.text, false, 82)).setOrigin(0.5, 0).setAlign('center');

    const bw = Math.floor((pw - 36) / 2);
    // Revizyon B2a: `feature` kapalıysa (VANTAGE_FLAGS_OFF) onay düğmesi ÖNCEDEN gri; dokunuş pencereyi kapatmaz, nedeni söyler
    const featureOff = !!feature && this.world.isFeatureOff(feature);
    const yes = add(button(this, confirmLabel, bw, 42, () => {
      if (featureOff) { this._blockedOff(feature); return; }
      this._closeModal();
      onConfirm();
    }, { depth: 83, fill: big ? COLORS.btnDanger : COLORS.btnGood, size: 14, audio: this.audio }));
    if (featureOff) dimOff(yes);
    const no = add(button(this, cancelLabel, bw, 42, () => this._closeModal(), {
      depth: 83, size: 14, audio: this.audio,
    }));
    yes.setPos(px + 12, py + ph - 56);
    no.setPos(px + 24 + bw, py + ph - 56);

    this._modal = { objs };
  }

  /**
   * "Jetonun Yetmiyor": eksik miktarı ve önerilen paketi gösterir; JETON AL doğrudan Jeton
   * sekmesine götürür (önerilen paket vurgulanır). Reklam hakkı varsa üçüncü düğme sunulur.
   */
  _needTokens({ name, price }) {
    this._closeModal();
    const W = this.w;
    const H = this.h;
    const short = Math.max(1, price - this.world.profile.tokens);
    const pkg = this.iap && this.iap.suggestPackage ? this.iap.suggestPackage(short) : null;
    const canAd = !!this.ads && this.ads.canWatch();
    const objs = [];
    const add = (o) => { objs.push(o); return o; };

    const dim = add(rect(this, 0, 0, W, H, THEME.shadow, 0.8, 80));
    dim.setInteractive();
    const pw = Math.min(380, W - 24);
    const ph = canAd ? 258 : 208;
    const px = Math.round((W - pw) / 2);
    const py = Math.round(Math.max(8, (H - ph) / 2));
    const needPanel = add(rect(this, px, py, pw, ph, COLORS.panel, 1, 81));
    needPanel.setInteractive();
    plate(this, needPanel, { style: 'panel', accent: PAL.danger });

    add(title_(this, W / 2, py + 14, 'JETONUN YETMİYOR', 20, THEME_CSS.redSoft, 82)).setOrigin(0.5, 0);
    add(text(this, W / 2, py + 48, `${name}: ${exact(price)} Jeton\nBakiye: ${exact(this.world.profile.tokens)}  •  Eksik: ${exact(short)} Jeton`, 14, THEME_CSS.text, false, 82))
      .setOrigin(0.5, 0).setAlign('center');
    if (pkg) {
      add(text(this, W / 2, py + 100, `Önerilen: ${exact(pkg.total)} Jeton  (${'$'}${pkg.priceUSD.toFixed(2)})`, 13, THEME_CSS.greenSoft, true, 82)).setOrigin(0.5, 0);
    }

    const bw = Math.floor((pw - 36) / 2);
    const rowY = py + 130;
    const buy = add(button(this, 'JETON AL', bw, 42, () => {
      this._closeModal();
      this._suggestId = pkg ? pkg.id : null;
      if (this.tab === 'tokens') this._rebuildPage();
      else this._setTab('tokens');
    }, { depth: 83, fill: THEME.gold, size: 14, audio: this.audio }));
    const no = add(button(this, 'VAZGEÇ', bw, 42, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    buy.setPos(px + 12, rowY);
    no.setPos(px + 24 + bw, rowY);
    if (canAd) {
      const adsOff = this.world.isFeatureOff('ads'); // Revizyon B2a: kapalıysa önceden gri; dokunuş pencereyi kapatmaz
      const ad = add(button(this, `REKLAM İZLE  +${ADS.shopExitReward} JETON`, pw - 24, 38, () => {
        if (adsOff) { this._blockedOff('ads'); return; }
        this._closeModal();
        this._watchAd();
      }, { depth: 83, fill: COLORS.btnGood, size: 13, audio: this.audio }));
      if (adsOff) dimOff(ad);
      ad.setPos(px + 12, rowY + 52);
    }

    this._modal = { objs };
  }

  // -------------------------------------------------------------------
  // ÖNİZLEME (bayrak / isim çerçevesi)
  // -------------------------------------------------------------------
  /**
   * Satın almadan önce: mini harita sahnesinde (senin toprağın, ismin plakası, birlik) ürünün
   * nasıl görüneceğini canlı gösterir. Satın al / kuşan / Jeton Al düğmeleri bu pencerenin içindedir.
   */
  _openPreview(item) {
    this._closeModal();
    const w = this.world;
    const W = this.w;
    const H = this.h;
    const cos = isCosmeticItem(item);
    const isFrame = cos && item.type === 'frame';
    const owned = this._ownsItem(item);
    const equipped = cos ? w.equippedCosmetic(item.type) === item.id : w.profile.equippedFlag === item.id;
    const earn = !owned && item.earn ? earnText(item) : '';
    const lock = cos && !owned && !earn ? cosmeticLock(item, w.peakLeagueIndex(), LEAGUE_NAMES) : null;
    const buyable = !owned && !earn && !lock;
    const price = this._priceOf(item);
    const isDeal = buyable && price !== item.price;
    const short = Math.max(0, price - w.profile.tokens);
    const warn = buyable && short > 0;
    const rar = rarityOf(item);
    const angles = hasAngles(item);

    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    this._modal = { objs };
    // Revizyon 65: YARIM EKRAN ALT SAYFA: arkada mağaza görünür, boşluğa dokunmak kapatır
    const sr = sheetRect(W, H);
    const dim = add(rect(this, 0, 0, W, H, THEME.shadow, 0.55, 80));
    dim.setInteractive();
    dim.on('pointerdown', () => this._closeModal());
    const pw = sr.w;
    const ph = sr.h;
    const px = sr.x;
    const py = sr.y;
    const pvPanel = add(rect(this, px, py, pw, ph, COLORS.panel, 1, 81));
    pvPanel.setInteractive();
    plate(this, pvPanel, { style: 'panel', accent: rar.color });

    add(text(this, px + 14, py + 10, item.name, 18, THEME_CSS.goldSoft, true, 82));
    add(text(this, px + pw - 14, py + 14, `${typeLabelOf(item)}  •  ${rar.label}`, 11, rarityInk(rar), true, 82)).setOrigin(1, 0);

    // ---- sahne alanı ----
    const bottomBlock = 20 + 30 + (warn ? 22 : 0) + 56 + (angles ? 22 : 0);
    const areaX = px + 12;
    const areaY = py + 40;
    const areaW = pw - 24;
    const areaH = Phaser.Math.Clamp(ph - 40 - bottomBlock - 6, 80, 170);
    const g = add(this.add.graphics().setDepth(82));
    const gf = add(this.add.graphics().setDepth(84)); // animasyonlu çerçeve (açı dönüşümünden geçer)
    const gp = add(this.add.graphics().setDepth(85)); // rozet + prestij çerçevesi (dönüşmez)
    const texts = [];
    const addT = (o) => { texts.push(o); return add(o); };
    let plateBox = null;
    if (cos && !isFrame) this._drawItemPreview(g, areaX, areaY, areaW, areaH, item);
    else plateBox = this._drawPreviewScene(g, areaX, areaY, areaW, areaH, item, isFrame, addT);

    this._previewAnim = {
      g: gf, gp, item, isFrame, plate: plateBox,
      prestige: isPrestigeItem(item) ? { color: rar.color, x: px, y: py, w: pw, h: ph } : null,
      badge: isDeal ? { x: px + 14, y: py - 9, w: 120, h: 18, kind: 'deal' } : null,
    };
    // 2D "3 açılı" görünüm: YAN / 3/4 / ÖN (gemi + çerçeve); parmakla yatay kaydırılır
    this._pv = { g, gf, texts, area: { x: areaX, y: areaY, w: areaW, h: areaH }, angle: 0, has: angles, dots: null, label: null };
    if (isDeal) {
      const st = BADGE_STYLES.deal;
      const bw0 = Math.round(st.label.length * fs(10) * 0.6) + 22;
      this._previewAnim.badge.w = bw0;
      add(this.add.text(px + 14 + bw0 / 2, py - 9 + 9, st.label, {
        fontFamily: FONT, fontSize: `${fs(10)}px`, fontStyle: '700', color: st.css,
        stroke: st.flat ? undefined : THEME_CSS.shadow, strokeThickness: st.flat ? 0 : 2, resolution: RES,
      }).setOrigin(0.5).setDepth(86));
    }
    this._modal = { objs };
    let capY = areaY + areaH + 5;
    if (angles) {
      this._pv.dots = add(this.add.graphics().setDepth(83));
      this._pv.label = add(text(this, px + pw / 2, capY, '', 11, THEME_CSS.textDim, true, 82)).setOrigin(0.5, 0);
      this._setAngle(0);
      capY += 22;
    }
    this._animatePreview(this.time.now);

    // ---- açıklama + durum / fiyat ----
    const capTxt = isFrame ? 'Bu çerçeve isminin üzerinde böyle görünecek' : cos ? 'Bu ürün oyunda böyle görünecek' : 'Bu bayrak kendi bölgede böyle görünecek';
    add(text(this, px + pw / 2, capY, capTxt, 12, THEME_CSS.textSoft, false, 82)).setOrigin(0.5, 0);
    const rowY = capY + 22;
    const cx = px + pw / 2;
    if (equipped) add(text(this, cx, rowY, 'KUŞANILDI', 18, THEME_CSS.greenSoft, true, 82)).setOrigin(0.5, 0);
    else if (owned) {
      const fresh = this._justBought === item.id;
      add(text(this, cx, rowY, fresh ? 'SATIN ALINDI' : 'ALINDI', 18, fresh ? THEME_CSS.greenSoft : THEME_CSS.textSoft, true, 82)).setOrigin(0.5, 0);
      if (fresh) add(text(this, cx, rowY + 26, 'Kuşanmak için KUŞAN\'a bas; şu an kuşanılan ürün değişmez.', 12, THEME_CSS.textDim, false, 82)).setOrigin(0.5, 0);
    }
    else if (earn) add(text(this, cx, rowY, `KAZAN: ${earn}`, 15, THEME_CSS.iceSoft, true, 82)).setOrigin(0.5, 0);
    else if (lock) add(text(this, cx, rowY, lock, 15, THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    else if (isDeal) {
      const old = add(text(this, cx - 12, rowY + 4, `${item.price}`, 15, THEME_CSS.textDim, false, 82)).setOrigin(1, 0);
      const sg = add(this.add.graphics().setDepth(83));
      const ow = old.width || 28;
      sg.lineStyle(2, THEME.red, 1);
      sg.lineBetween(cx - 12 - ow - 2, rowY + 4 + (old.height || 16) * 0.55, cx - 10, rowY + 4 + (old.height || 16) * 0.55);
      add(text(this, cx, rowY, `${price} JETON  (-%${this._deal.percent})`, 20, PAL_CSS.warn, true, 82)).setOrigin(0, 0);
    } else add(text(this, cx, rowY, `${price} JETON`, 20, THEME_CSS.goldSoft, true, 82)).setOrigin(0.5, 0);
    if (warn) {
      add(text(this, cx, rowY + 28, `Jeton yetmiyor  •  Eksik: ${exact(short)} Jeton`, 13, THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    }

    // ---- düğmeler ----
    const by = py + ph - 52;
    const owner = equipped ? 'unequip' : owned ? 'equip' : buyable ? (warn ? 'need' : 'buy') : null;
    const labels = { unequip: 'ÇIKAR', equip: 'KUŞAN', need: 'JETON AL', buy: `SATIN AL  ${price}` };
    const close = add(button(this, 'KAPAT', owner ? Math.floor((pw - 36) / 2) : pw - 24, 42, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    if (owner) {
      const bw = Math.floor((pw - 36) / 2);
      // Revizyon B2a: satın alma ('buy' / 'need' -> Jeton paketleri) sunucuca kapalıysa düğme ÖNCEDEN gri; KUŞAN / ÇIKAR etkilenmez
      const shopOff = (owner === 'buy' || owner === 'need') && this.world.isFeatureOff('shop');
      const act = add(button(this, labels[owner], bw, 42, () => {
        if (shopOff) { this._blockedOff('shop'); return; }
        this._buyFrom = { x: cx, y: areaY + areaH / 2 };
        this._closeModal();
        if (owner === 'buy') this._buyGate(item, price);
        else if (owner === 'equip' || owner === 'unequip') (cos ? this._toggleCosmetic(item) : this._toggleEquip(item));
        else {
          this._buyFrom = null;
          this._suggestId = this.iap && this.iap.suggestPackage ? this.iap.suggestPackage(short).id : null;
          this._setTab('tokens');
        }
      }, { depth: 83, fill: owner === 'need' ? THEME.gold : COLORS.btnGood, size: 14, audio: this.audio }));
      if (shopOff) dimOff(act);
      act.setPos(px + 12, by);
      close.setPos(px + 24 + bw, by);
    } else {
      close.setPos(px + 12, by);
    }
  }

  /**
   * Revizyon 65: satın alma kapısı. Fiyat 100 Jeton altındaysa (mikro 25, Yaygın 60) TEK dokunuşla alınır; 100 ve üstü
   * (Nadir 120, Destansı 450, Efsanevi 1800) onay penceresi çıkar. Geri Al YOKTUR.
   */
  _buyGate(item, price) {
    const cos = isCosmeticItem(item);
    const go = () => { if (cos) this._buyCosmetic(item); else this._buyFlag(item); };
    if (!needsConfirm(price)) { go(); return; }
    const t = cos ? COSMETIC_TYPES[item.type] : null;
    this._confirm({
      title: t ? `${t.short} Satın Al` : 'Bayrak Satın Al',
      body: `${item.name}\n${rarityOf(item).label}  •  ${exact(price)} Jeton${t ? `\n${t.help}` : ''}`,
      confirmLabel: 'SATIN AL',
      feature: 'shop',
      flag: cos ? null : item,
      price,
      onConfirm: go,
    });
  }

  /** Genel kapı: onay gerekmiyorsa doğrudan çalıştırır, gerekiyorsa onay penceresi açar. */
  _gate(cfg) {
    if (!needsConfirm(cfg.price)) { cfg.onConfirm(); return; }
    this._confirm(cfg);
  }

  /** Açı alanı dokunuşu (parmak kaydırma başlangıcı). */
  _pvHit(pointer) {
    const pv = this._pv;
    if (!pv || !pv.has) return false;
    const a = pv.area;
    return pointer.x >= a.x && pointer.x <= a.x + a.w && pointer.y >= a.y && pointer.y <= a.y + a.h;
  }

  /** Önizleme açısını uygular: YAN / 3/4 / ÖN (yatay ölçek + hafif eğim, merkez etrafında). */
  _setAngle(i) {
    const pv = this._pv;
    if (!pv) return;
    pv.angle = i;
    const A = ANGLES[i];
    const cx = pv.area.x + pv.area.w / 2;
    const cy = pv.area.y + pv.area.h / 2;
    const pos = pivotXform(cx, cy, A.sx, A.rot);
    for (const gg of [pv.g, pv.gf]) {
      if (!gg || !gg.setScale) continue;
      gg.setScale(A.sx, 1);
      gg.setRotation(A.rot);
      gg.setPosition(pos.x, pos.y);
    }
    for (const t of pv.texts) if (t && t.setAlpha) t.setAlpha(i === 0 ? 1 : 0); // plaka yazıları yalnızca yan görünümde
    if (pv.dots) {
      pv.dots.clear();
      const dx = pv.area.x + pv.area.w / 2 - 20;
      const dy = pv.area.y + pv.area.h + 11;
      ANGLES.forEach((a, k) => {
        pv.dots.fillStyle(k === i ? THEME.goldSoft : THEME.textMute, 1);
        pv.dots.fillCircle(dx + k * 20, dy, k === i ? 4 : 3);
      });
    }
    if (pv.label) pv.label.setText(`${A.label}   (kaydır)`);
  }

  /** Bayrak / çerçeve dışındaki kozmetikler için büyük önizleme (kart çizimleriyle aynı işlevler). */
  _drawItemPreview(g, ax, ay, aw, ah, item) {
    g.fillStyle(THEME.water, 1);
    g.fillRect(ax, ay, aw, ah);
    g.lineStyle(1, THEME.line, 1);
    g.strokeRect(ax + 0.5, ay + 0.5, aw - 1, ah - 1);
    const x = ax + 10;
    const y = ay + 8;
    const w = aw - 20;
    const h = ah - 16;
    const cx = ax + aw / 2;
    const cy = ay + ah / 2;
    switch (item.type) {
      case 'emblem': drawEmblemBadge(g, cx, cy, Math.min(40, h / 2), item.color, isPrestigeItem(item)); break;
      case 'border': drawBorderPreview(g, x, y, w, h, item.color); break;
      case 'trail': drawTrailPreview(g, x, y, w, h, item.color, item.color2); break;
      case 'title':
        g.fillStyle(THEME.shadow, 0.9); g.fillRect(cx - 70, cy - 22, 140, 30);
        g.fillStyle(THEME.text, 0.85); g.fillRect(cx - 50, cy - 12, 100, 6);
        break;
      case 'pattern': drawPatternPreview(g, x, y, w, h, item.kind); break;
      case 'blast': drawBlastPreview(g, x, y, w, h, item.c1, item.c2, item.shape); break;
      case 'bldg': drawBldgPreview(g, x, y, w, h, item.plate, item.glow); break;
      case 'victory': case 'elim': drawPaletteChips(g, x, y, w, h, item.palette); break;
      case 'card': drawCardBackdrop(g, x, y, w, h, item.kind, item.c1, item.c2); break;
      case 'maptheme': drawMapThemePreview(g, x, y, w, h, item.colors); break;
      case 'ship': case 'wship': case 'tship': case 'lship': drawShipPreview(g, x, y, w, h, item.kind, item.c1, item.c2); break;
      default: break;
    }
    if (item.type === 'title') {
      // unvan: çizimin altında renkli yazı (kart önizlemesindeki gibi)
      const t = this.add.text(cx, cy + 14, item.name, { fontFamily: FONT, fontSize: `${fs(14)}px`, fontStyle: '700', color: cssColor(readable(COSMETIC_RARITY[item.rarity].color)), resolution: RES }).setOrigin(0.5).setDepth(83);
      this._modal.objs.push(t);
    }
  }

  /** Mini harita: su + kara + senin toprağın + plaka (+ bayrak) + birlik. Plaka kutusunu döndürür. */
  _drawPreviewScene(g, ax, ay, aw, ah, item, isFrame, add) {
    g.fillStyle(THEME.water, 1);
    g.fillRect(ax, ay, aw, ah);
    g.lineStyle(1, THEME.line, 1);
    g.strokeRect(ax + 0.5, ay + 0.5, aw - 1, ah - 1);

    const T = 22;
    const cols = Math.max(4, Math.min(12, Math.floor(aw / T)));
    const rows = Math.max(3, Math.min(5, Math.floor(ah / T)));
    const gx = Math.round(ax + (aw - cols * T) / 2);
    const gy = Math.round(ay + (ah - rows * T) / 2);
    const oc0 = 2;
    const oc1 = cols - 3;
    const or0 = 1;
    const or1 = rows - 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const mine = c >= oc0 && c <= oc1 && r >= or0 && r <= or1;
        g.fillStyle(mine ? OWN_FILL : (r * 3 + c) % 7 === 0 ? THEME.highland : THEME.plain, 1);
        g.fillRect(gx + c * T, gy + r * T, T - 1, T - 1);
      }
    }
    const rx = gx + oc0 * T;
    const ry = gy + or0 * T;
    const rw = (oc1 - oc0 + 1) * T - 1;
    const rh = (or1 - or0 + 1) * T - 1;
    g.lineStyle(2, THEME.ownBorder, 1);
    g.strokeRect(rx, ry, rw, rh);

    // plaka (oyundakiyle aynı düzen: koyu kutu + isim + asker sayısı)
    const pwid = isFrame ? 150 : 112;
    const phgt = isFrame ? 44 : 34;
    const cx = Math.round(rx + rw / 2);
    const cy = Math.round(ry + rh / 2);
    const plx = cx - Math.round(pwid / 2);
    const ply = cy - Math.round(phgt / 2);
    g.fillStyle(THEME.shadow, 0.94);
    g.fillRect(plx, ply, pwid, phgt);
    g.lineStyle(1, THEME.steel, 0.9);
    g.strokeRect(plx + 0.5, ply + 0.5, pwid - 1, phgt - 1);
    const name = (this.world.profile.name || 'Komutan').toString().slice(0, 14);
    add(text(this, cx, ply + (isFrame ? 4 : 2), name, isFrame ? 16 : 12, THEME_CSS.text, true, 83)).setOrigin(0.5, 0);
    drawIcon(g, 'soldier', plx + 12, ply + phgt - 9, 8, THEME.green);
    add(text(this, plx + 22, ply + phgt - 9, '24.3K', 10, THEME_CSS.greenSoft, false, 83)).setOrigin(0, 0.5);

    // birlik: iki küçük asker grubu
    for (const [ux, uy] of [[1.4, 0.4], [1.9, 1.1], [cols - 2.4, rows - 1.6], [cols - 1.7, rows - 2.3]]) {
      drawIcon(g, 'soldier', gx + ux * T, gy + uy * T, 7, THEME.green);
    }

    // bayrak: plakanın üstünde (gerçek boyutu küçüktür; burada okunsun diye büyütüldü)
    if (!isFrame) {
      const fy = Math.max(ay + 4, ply - 36);
      drawFlag(g, cx - 24, fy, 48, 30, item.spec); // ülke dahil tüm bayraklar kodla çizilir
      g.lineStyle(1, THEME.textSoft, 0.5);
      g.strokeRect(cx - 24, fy, 48, 30);
    }
    return { x: plx, y: ply, w: pwid, h: phgt };
  }

  /** Vitrin ultra set çerçeveleri: yalnızca TON değişir (alfa aralığı %10, 0,29 Hz); Hareketi azalt: sabit. */
  _drawHeroBreath(time) {
    if (!this._heroBreath || !this._heroBreath.length) return;
    const calm = runtime.reduceMotion || runtime.batterySaver;
    for (const h of this._heroBreath) {
      if (!h.g || h.g.active === false) continue;
      h.g.clear();
      h.g.lineStyle(2, h.color, breathAlpha(time, calm, h.i * 0.9));
      h.g.strokeRect(h.x + 1, h.y + 1, h.w - 2, h.h - 2);
    }
  }

  /** Önizlemedeki animasyonlu çerçeveyi ve GÜNÜN TEKLİFİ rozetini her karede çizer. */
  _animatePreview(time) {
    const a = this._previewAnim;
    if (!a || !a.g || a.g.active === false) return;
    a.g.clear();
    if (a.isFrame && a.plate) {
      drawNameFrame(a.g, a.plate.x, a.plate.y, a.plate.w, a.plate.h, a.item.kind, a.item.c1, a.item.c2, time);
    }
    const gp = a.gp || a.g;
    if (gp !== a.g) gp.clear();
    if (a.badge) drawBadge(gp, a.badge.x, a.badge.y, a.badge.w, a.badge.h, a.badge.kind, time);
    if (a.prestige) {
      // PRESTİJ: yalnızca Destansı / Efsanevi önizlemede nadirlik renginde "nefes" çerçevesi; Revizyon 65: yalnızca TON değişir (%10, 0,29 Hz)
      const p = a.prestige;
      const calm = runtime.reduceMotion || runtime.batterySaver;
      gp.lineStyle(2, p.color, breathAlpha(time, calm));
      gp.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    }
  }

  _closeModal() {
    if (!this._modal) { this._previewAnim = null; return; }
    for (const o of this._modal.objs) {
      if (o && o.destroy) o.destroy();
    }
    this._modal = null;
    this._previewAnim = null;
    this._pv = null;
    this._pvDrag = null;
  }

  _showBusy(label) {
    this._hideBusy();
    const dim = rect(this, 0, 0, this.w, this.h, THEME.shadow, 0.72, 90);
    dim.setInteractive();
    const t = text(this, this.w / 2, this.h / 2, label, 18, THEME_CSS.text, true, 91).setOrigin(0.5);
    this._busy = { dim, t };
  }

  _hideBusy() {
    if (!this._busy) return;
    this._busy.dim.destroy();
    this._busy.t.destroy();
    this._busy = null;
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
    this._hideBusy();
    this._layoutAll();
  }

  update(time, delta) {
    if (this.adBtn && time - (this._adTick || 0) > 30000) { this._adTick = time; this._refreshAd(); } // yenilenme sayacı dakikada bir değişir (≤3 Hz kuralı)
    // Atalet
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    // Canlı önizlemeler (animasyonlu çerçeve / rozet / efekt): kaliteye göre seyreltilir (UiRuntime.previewTick).
    // Revizyon 41: parmak kaydırırken ya da atalet sürerken ÇİZİLMEZ (kaydırma 60 fps kalsın); dururken kaldığı yerden sürer.
    const scrolling = !!(this._drag && this._drag.moved) || Math.abs(this.vel) > 0.4;
    if (!scrolling && previewTick(this, time)) {
      if (this.tab === 'frame' && this._grid) {
        for (const c of this._grid.pool) {
          if (c.frameItem && c.container.visible) this._drawFramePreview(c, c.frameItem, time);
        }
      }
      // Vitrin: animasyonlu rozetler + Günün Teklifi çerçeve resmi
      if (this._badges.length) this._updateBadges(time);
      if (this._dealArt && this._dealArt.item.type === 'frame') this._drawDealArt(this._dealArt, time);
      this._animatePreview(time);
      this._updatePrestige(time);
      if (this.tab === 'featured') this._drawHeroBreath(time);
    }
    // Günün Teklifi geri sayımı (yarım saniyede bir)
    if (time - this._lastTick >= 500) {
      this._lastTick = time;
      this._tickDeal();
      this._refreshAd();
    }
    this.burst.update(time, delta);
    this.toasts.update(time, this.w / 2, this.h - AD_PAD + 2);
  }
}

// Dışarıdan bayrak çözmek isteyenler için (ör. profil kartı)
export { getFlag };
