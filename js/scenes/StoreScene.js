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
import { ADS, IAP, STORE_CONFIG, FREE_TOKENS, RANKED } from '../config.js';
import { getFlagsByType, drawFlag, getFlag, RARITY } from '../data/flags.js';
import {
  COSMETIC_TYPES, COSMETIC_RARITY, COSMETIC_SETS, SELF_ONLY_SLOTS, SET_DISCOUNT,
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
import { OFFERS } from '../data/offers.js';
import { ADS_REASON_TEXT } from '../utils/Ads.js';
import { FONT, EMOJI_FONT, RES, COLORS, text, title as title_, rect, button, fitText, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { fs, weightFor, THEME, THEME_CSS, onFill, readable } from '../ui/Theme.js';
import { makeIcon, drawIcon } from '../ui/Icons.js';
import { BADGE_STYLES, drawBadge, Burst } from '../ui/Neon.js';
import { cssColor, PAL_CSS, PAL, plate, accentFor } from '../ui/Plates.js';
import { Stamp } from '../ui/Stamp.js';
import { sortStoreItems, nextSortMode, SORT_LABELS } from '../ui/StoreSort.js';
import { EMOTES, emotePrice } from '../data/emotes.js';
import { fadeIn } from '../utils/Transitions.js';
import { runtime, previewTick } from '../ui/UiRuntime.js';

const HEADER_H = 50;
const TAB_H = 40;
const SUB_H = 32;
const SET_W = 156;
const SET_H = 128;

const CARD_W = 104;
const CARD_H = 112;
const GAP = 8;
/** Izgaranın en üstündeki SIRALA şeridi (yükseklik + altındaki boşluk). */
const SORT_CHIP_H = 44;   // Revizyon 37: parmak için en az 44 px (eskiden 30)
const SORT_H = SORT_CHIP_H + 8;

/** Sağ alttaki sabit "Reklam İzle" düğmesi için içeriğin altında bırakılan boşluk. */
const AD_PAD = 64;
const AD_W = 208;
const AD_H = 46;

const GROUPS = [
  { id: 'featured', label: 'VİTRİN', tabs: ['featured'] },
  { id: 'offers', label: 'TEKLİF', tabs: ['offers'] },
  { id: 'tokens', label: 'JETON', tabs: ['tokens'] },
  { id: 'flag', label: 'BAYRAK', tabs: ['country', 'historical', 'legendary'] },
  { id: 'identity', label: 'KİMLİK', tabs: ['emblem', 'title', 'frame', 'card'] },
  { id: 'map', label: 'HARİTA', tabs: ['border', 'trail', 'pattern', 'maptheme', 'ship'] },
  { id: 'fx', label: 'EFEKT', tabs: ['blast', 'bldg', 'victory', 'elim'] },
  { id: 'emote', label: 'İŞARET', tabs: ['emote'] },
  { id: 'sets', label: 'SETLER', tabs: ['sets'] },
];
const GROUP_OF = {};
for (const g of GROUPS) for (const t of g.tabs) GROUP_OF[t] = g;
/** Alt sekme etiketleri (grup etiketiyle çakışmasın diye kısa tutulur). */
const TAB_LABELS = {
  country: 'ÜLKELER', historical: 'TARİHİ', legendary: 'EFSANEVİ',
  emblem: 'AMBLEM', title: 'UNVAN', frame: 'ÇERÇEVE', card: 'KART',
  border: 'SINIR', trail: 'İZ', pattern: 'DESEN', maptheme: 'TEMA', ship: 'GEMİ',
  blast: 'BOMBA', bldg: 'BİNA', victory: 'ZAFER', elim: 'ELENME',
};
const isSetItem = (item) => !!item && Array.isArray(item.items);
/** SETLER listesi: 3 ULTRA SET (MİTİK, 12 parça, sabit 20.000 Jeton) en üstte, ardından 20 normal set. */
const SET_LIST = Object.freeze([...COSMETIC_SETS.filter((x) => x.ultra), ...COSMETIC_SETS.filter((x) => !x.ultra)]);
/** Satın alma ekranında tam sayı: 1.050 (yuvarlanmış "1.1K" yanıltıcı olur). */
const exact = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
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

    this._buildHeader();
    this._buildAdButton();
    this._layoutAll();

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);

    this._unsubs.push(this.world.on('profile', () => this._onProfileChanged()));
    // Yerel profil eski olabilir (başka cihaz / sunucu sıfırlama): sunucu cüzdanını yenile
    this.world.network.refreshAccount();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    this._closeModal();
    this._hideBusy();
    if (this.burst) this.burst.destroy();
    if (this.stamp) this.stamp.destroy();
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

    // Üst satır: gruplar. Alt satır: seçili grubun sekmeleri (tek sekmeli grupta gizli).
    this.tabBtns = GROUPS.map((g) =>
      button(this, g.label, 100, TAB_H - 4, () => this._setGroup(g), { depth: 22, size: 12, audio: this.audio })
    );
    this.subBtns = {};
    for (const g of GROUPS) {
      if (g.tabs.length < 2) continue;
      for (const id of g.tabs) {
        this.subBtns[id] = button(this, TAB_LABELS[id], 80, SUB_H - 4, () => this._setTab(id), {
          depth: 22, size: 11, audio: this.audio,
        });
      }
    }
    this._refreshBalance();
  }

  _layoutHeader() {
    const top = this._top();
    layoutHeaderBar(this, top);
    const ct = COSMETIC_TYPES[this.tab];
    this.sub.setText(
      ct ? ct.help
        : this.tab === 'featured' ? 'Günün teklifi ve öne çıkan paketler.'
          : this.tab === 'offers' ? 'Başlangıç, haftalık ve Maaş Kartı teklifleri; biten sezonların ürünleri arşivde.'
          : this.tab === 'tokens' ? ''
            : this.tab === 'emote' ? 'Askeri İşaret: 10 sn arayla gönderilir; komşuların ve toprağını görenler 3 sn görür.'
            : this.tab === 'sets' ? `Parçaları tek tek almaktan %${Math.round((1 - SET_DISCOUNT) * 100)} ucuz. Sete dokun: eksik parçalar alınır ve kuşanılır.`
              : 'Bayrağın harita üzerinde isminin üstünde görünür.'
    );
    this.sub.setPosition(104, 32);
    this.balance.setPosition(this.w - 12, 12);
    this._placeBalanceIcon();

    const grp = GROUP_OF[this.tab] || GROUPS[0];
    const tw = this.w / GROUPS.length;
    this.tabBtns.forEach((b, i) => {
      b.resize(tw - 4, TAB_H - 4);
      b.setPos(i * tw + 2, HEADER_H);
      b.setFill(GROUPS[i].id === grp.id ? COLORS.btnActive : COLORS.btn);
    });
    const showSubs = grp.tabs.length > 1;
    const sw = this.w / grp.tabs.length;
    for (const [id, b] of Object.entries(this.subBtns)) {
      const idx = grp.tabs.indexOf(id);
      if (!showSubs || idx < 0) { b.setVisible(false); continue; }
      b.setVisible(true);
      b.resize(sw - 4, SUB_H - 4);
      b.setPos(idx * sw + 2, HEADER_H + TAB_H);
      b.setFill(id === this.tab ? COLORS.btnActive : COLORS.btn);
    }
  }

  /** Görünür başlık yüksekliği: grup satırı (+ alt sekme satırı). */
  _top() {
    const grp = GROUP_OF[this.tab] || GROUPS[0];
    return HEADER_H + TAB_H + (grp.tabs.length > 1 ? SUB_H : 0);
  }

  _refreshBalance() {
    this.balance.setText(`JETON  ${formatNumber(this.world.profile.tokens)}`);
    this._placeBalanceIcon();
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

    const W = this.w;
    const pad = 10;
    let y = pad + 14; // rozet alevleri için boşluk
    const deal = this._deal;
    const item = this._dealItem(deal);

    // ---- GÜNÜN TEKLİFİ ----
    if (item) {
      const h = 150;
      const owned = this._ownsItem(item);
      const rar = rarityOf(item);
      this._card(pad, y, W - pad * 2, h, THEME.goldDeep, THEME.gold);

      const artCx = pad + 76;
      const artCy = y + h / 2 + 4;
      const g = this.add.graphics();
      this._page.add(g);
      this._dealArt = { g, item, cx: artCx, cy: artCy };
      if (isCosmeticItem(item) && item.type === 'emblem') {
        const em = this.add.text(artCx, artCy + 1, item.icon, { fontFamily: EMOJI_FONT, fontSize: '40px', resolution: RES }).setOrigin(0.5);
        this._page.add(em);
      }
      this._drawDealArt(this._dealArt, this.time.now);

      const x0 = pad + 160;
      this._label(x0, y + 16, item.name, 22, THEME_CSS.text, true);
      this._label(x0, y + 46, `${typeLabelOf(item)}  •  ${rar.label}`, 11, rarityInk(rar), true);

      if (owned) {
        this._label(x0, y + 68, 'SAHİPSİN', 20, THEME_CSS.greenSoft, true);
        this._label(x0, y + 98, 'Yarın yeni bir teklif seni bekliyor.', 12, THEME_CSS.textDim);
      } else {
        const oldTxt = this._label(x0, y + 72, `${deal.regular}`, 16, THEME_CSS.textDim, false);
        this._strike(oldTxt);
        this._label(x0 + 44, y + 62, `${deal.price} JETON`, 26, THEME_CSS.goldSoft, true);
        this._label(x0, y + 98, 'Bu fiyat yalnızca bugün. Yarın normale döner.', 11, PAL_CSS.warn);
      }
      const clock = makeIcon(this, 'clock', x0 + 9, y + 130, 16, THEME.orange);
      this._page.add(clock);
      this._dealLabel = this._label(x0 + 22, y + 121, `Teklif bitiyor: ${formatCountdown(msUntilDealEnd(this.nowMs()))}`, 12, PAL_CSS.warn, true);

      const pillW = 112;
      this._pill(W - pad - pillW - 12, y + h - 46, pillW, 34, owned ? 'SAHİPSİN' : 'ÖNİZLE', owned ? COLORS.btn : COLORS.btnGood, !owned);
      this._hits.push({ x: pad, y, w: W - pad * 2, h, fn: () => this._openDealItem(), enabled: !owned });

      this._addBadge('deal', pad + 14, y - 9, 'left');
      // indirim yüzdesi damgası
      this._card(W - pad - 66, y + 12, 54, 26, THEME.redDeep, THEME.goldSoft);
      this._label(W - pad - 39, y + 25, `-%${deal.percent}`, 16, THEME_CSS.text, true, [0.5, 0.5]);
      y += h + pad;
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
        this._pill(x + 10, y + th - 40, tw - 20, 32, `$${pkg.priceUSD.toFixed(2)}`, COLORS.btnActive);
        this._hits.push({ x, y, w: tw, h: th, fn: () => this._buyPackage(pkg), enabled: true });
        this._addBadge(pkg.badge, x + tw / 2, y - 9);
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
    if (d > 0) return `${d} gün ${h} saat`;
    return formatCountdown(ms);
  }

  _giftNames(ids) {
    return ids.map((id) => { const c = getCosmetic(id); return c ? c.name : null; }).filter(Boolean).join(', ');
  }

  /**
   * Teklif kartı: plaka + rozet + başlık + büyük içerik satırı + açıklama + alt not + düğme.
   * @param {{kind:string, title:string, big:string, lines:string, foot?:string, footColor?:string, pill:string, pillFill:number, enabled:boolean, stroke?:number, fn:Function, footFn?:Function}} o
   */
  _offerCard(x, y, w, h, o) {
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
        foot: st.available ? `Teklif ${st.daysLeft} gün daha geçerli` : st.bought ? 'Bu paketi aldın.' : 'Teklif süresi doldu.',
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
        lines: wk.gifts.length ? `+ Bu hafta: ${wkNames}.` : '+ Bu haftaki ürünlerin hepsine zaten sahipsin; Jeton yine verilir.',
        foot: wk.bought ? 'Bu haftaki teklifi aldın.' : '', footColor: THEME_CSS.textDim,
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
        slPill = `${sl.renewing ? 'YENİLE' : 'AL'}  $${sl.priceUSD.toFixed(2)}`; slFill = COLORS.btnActive; slEnabled = true; slFn = () => this._buyOffer(S.salary.id);
        slFoot = sl.renewing ? `Kartın ${sl.daysLeft} gün sonra bitiyor; şimdi yenilersen süre uzar.` : '';
        slFootColor = PAL_CSS.warn;
      } else {
        slPill = 'AKTİF'; slFill = COLORS.btn; slEnabled = false; slFn = () => {};
        slFoot = `Bugünkü günlük alındı. ${sl.daysLeft} gün kaldı.`;
      }
      cards.push({
        kind: 'salary', title: 'MAAŞ KARTI', big: `${exact(sl.instant)} + ${sl.cycleDays} x ${sl.daily} JETON`,
        lines: `Satın alınca ${sl.instant} Jeton, sonra ${sl.cycleDays} gün boyunca her gün ${sl.daily} Jeton. Günlükler birikir, kaçırdığın gün kaybolmaz. Abonelik değildir.`,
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
      this._label(pad, y, `Biten sezonların ürünleri: ${ar.ownedCount} / ${ar.count} sende. Elit ve Komuta ürünleri nadirlik fiyatının ${S.archive.paidMult} katı, ücretsiz hat ürünleri 1 katı.`, 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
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
      this._page.add(this.add.text(x + cw / 2, y + 8 + plateW / 2, item.icon, { fontFamily: EMOJI_FONT, fontSize: '26px', resolution: RES }).setOrigin(0.5));
    } else {
      this._label(x + cw / 2, y + 8 + plateW / 2, COSMETIC_TYPES[item.type] ? COSMETIC_TYPES[item.type].short : '', 10, rar ? rarityInk(rar) : THEME_CSS.text, true, [0.5, 0.5], plateW - 4);
    }
    this._label(x + cw / 2, y + 58, item.name, 11, THEME_CSS.text, true, [0.5, 0], cw - 10);
    this._label(x + cw / 2, y + 90, `S${it.season}  •  ${lane}  •  K${it.tier}`, 9, rar ? rarityInk(rar) : THEME_CSS.textDim, true, [0.5, 0], cw - 6);
    const label = it.owned ? 'SENDE' : `${exact(it.price)} JETON`;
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
      price: it.price,
      onConfirm: () => this._buyArchive(it),
    });
  }

  async _buyArchive(it) {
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

  async _buyOffer(productId) {
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseOffer(productId));
    if (!res) return;
    if (res.ok) {
      const n = res.gifts ? res.gifts.length : 0;
      const gifts = n ? ` ve ${n} ürün` : '';
      if (productId === OFFERS.starter.id) {
        this._celebrate({ kind: 'tokens', sub: 'BAŞLANGIÇ PAKETİ' });
        this.toasts.show(`Başlangıç Paketi: +${res.tokens} Jeton${gifts}. Ürünleri kimlik sekmelerinden kuşanabilirsin.`, 'good');
      } else if (productId === OFFERS.weekly.id) {
        this._celebrate({ kind: 'tokens', sub: 'HAFTALIK TEKLİF' });
        this.toasts.show(`Haftalık Teklif: +${res.tokens} Jeton${gifts}.`, 'good');
      } else {
        this._celebrate({ kind: 'tokens', sub: 'MAAŞ KARTI' });
        this.toasts.show(`Maaş Kartı aktif: +${res.tokens} Jeton${res.payout ? ` (+${res.payout} eski kart)` : ''}. Her gün ${OFFERS.salary.daily} Jeton toplayabilirsin.`, 'good');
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
    section('ÜCRETSİZ İŞARETLER', EMOTES.filter((e) => e.free));
    section('MAĞAZA İŞARETLERİ', EMOTES.filter((e) => !e.free));

    this._label(pad, y, 'İşaretler maçta alt şeritteki İŞARET düğmesinden seçilir. Satın aldıkların hesabında kalır.', 11, THEME_CSS.textDim, false, [0, 0], W - pad * 2);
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
    const label = def.free ? 'ÜCRETSİZ' : owned ? 'SAHİPSİN' : `${price} JETON`;
    const canBuy = !def.free && !owned;
    this._pill(x + 8, y + ch - 36, cw - 16, 28, label, canBuy ? COLORS.btnActive : COLORS.btn, canBuy);
    this._hits.push({ x, y, w: cw, h: ch, fn: () => this._onEmoteTap(def), enabled: true });
  }

  _onEmoteTap(def) {
    const w = this.world;
    if (def.free || w.ownsEmote(def.id)) {
      this.toasts.show(`${def.name} (${def.meaning}): maçta İŞARET düğmesinden gönderirsin.`, 'info');
      return;
    }
    const price = emotePrice(def.id);
    if (w.profile.tokens < price) {
      this._needTokens({ name: def.name, price });
      return;
    }
    const rar = COSMETIC_RARITY[def.rarity];
    this._confirm({
      title: 'İşaret Satın Al',
      body: `${def.name}  (${def.meaning})\n${rar.label}  •  ${price} Jeton\nMaçta İŞARET düğmesinden gönderilir.`,
      confirmLabel: 'SATIN AL',
      price,
      onConfirm: () => { this._buyFrom = null; this._buyEmote(def); },
    });
  }

  async _buyEmote(def) {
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
    this.toasts.show(`${def.name} işareti satın alındı. Maçta İŞARET düğmesinden kullan.`, 'good');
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
          ? 'Bugünkü ödül toplandı. Yarın tekrar gel!'
          : `Bugün +${todayTokens} Jeton${dayIdx === FREE_TOKENS.dailyLogin.length - 1 ? '  (7. gün büyük ödül!)' : ''}${supporter ? '  (Destekçi bonusu dahil)' : ''}`,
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
        `İLK SATIN ALIMA %${IAP.firstPurchaseBonusPercent} BONUS!  Her pakette +%${IAP.firstPurchaseBonusPercent} fazla Jeton (en fazla ${exact(IAP.firstPurchaseBonusMaxTokens)}).`,
        14, THEME_CSS.goldSoft, true, [0.5, 0.5], W - 40
      );
      y += 46 + pad;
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
      this._pill(x + 10, cy + cardH - 42, cardW - 20, 32, `$${pkg.priceUSD.toFixed(2)}`, COLORS.btnActive);
      this._hits.push({ x, y: cy, w: cardW, h: cardH, fn: () => this._buyPackage(pkg), enabled: true });
      if (pkg.badge) this._addBadge(pkg.badge, x + cardW / 2, cy - 9);
      if (pkg.ticketLeft != null) this._addBadge('ticket', x + cardW / 2, cy + cardH - 68, 'center', ticketLabel(pkg.ticketLeft, pkg.ticketKind));
    });
    y += Math.ceil(packages.length / cols) * (cardH + pad + 2) + 4;

    // ---- Ekstralar ----
    this._label(pad, y, 'EKSTRALAR', 13, THEME_CSS.textDim, true);
    y += 22;

    const removeOwned = this.iap.hasRemoveAds();
    const extras = [
      {
        title: removeOwned ? 'DESTEKÇİ' : 'DESTEKÇİ PAKETİ',
        desc: removeOwned
          ? `Aktif: banner yok, günlük +${STORE_CONFIG.supporterDailyTokens} Jeton ve ilk ${ADS.xpBoostPerDay} maçta XP x2 otomatik.`
          : `Banner reklam yok • her gün +${STORE_CONFIG.supporterDailyTokens} Jeton (reklam izlemeden) • günün ilk ${ADS.xpBoostPerDay} maçında XP x2 • özel amblem, çerçeve, unvan. Tek seferlik.`,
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
      this._card(x, cy, w2, h2);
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
    this.adBtn = button(this, 'REKLAM İZLE', AD_W, AD_H, () => this._onAdButton(), {
      depth: 40, size: 13, fill: THEME.gold, audio: this.audio,
    });
    this._adState = '';
  }

  _layoutAd() {
    if (!this.adBtn) return;
    this.adBtn.setPos(this.w - 12 - AD_W, this.h - 12 - AD_H);
    this._refreshAd();
  }

  /** Düğme metni / rengi güncel durumdan (kalan hak, Destekçi, limit) gelir. */
  _refreshAd() {
    if (!this.adBtn) return;
    const s = this.ads ? this.ads.storeButtonState() : { state: 'disabled', reward: ADS.shopExitReward, used: 0, max: ADS.maxPerDay };
    const key = `${s.state}|${s.used}|${s.reward}`;
    this._adState = s.state;
    if (this._adKey === key) return;
    this._adKey = key;
    const b = this.adBtn;
    switch (s.state) {
      case 'ready':
        b.setLabel(`REKLAM İZLE\n+${s.reward} JETON KAZAN  •  ${s.used}/${s.max}`);
        b.setFill(THEME.gold);
        b.bg.setAlpha(1);
        b.txt.setAlpha(1);
        break;
      case 'limit':
        b.setLabel(`LİMİT DOLDU  (${s.used}/${s.max})\nYarın yenilenir`);
        b.setFill(COLORS.btn);
        b.bg.setAlpha(0.7);
        b.txt.setAlpha(0.8);
        break;
      case 'supporter':
        b.setLabel('DESTEKÇİ AKTİF\nReklamsız, ödüller otomatik');
        b.setFill(COLORS.btnGood);
        b.bg.setAlpha(0.85);
        b.txt.setAlpha(1);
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
    const cw = sets ? SET_W : CARD_W;
    const ch = sets ? SET_H : CARD_H;
    const cols = Math.max(2, Math.floor((this.w - GAP) / (cw + GAP)));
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
    const emoji = this.add
      .text(cw / 2, 6, '', { fontFamily: EMOJI_FONT, fontSize: '36px', resolution: RES })
      .setOrigin(0.5, 0);
    const name = this.add
      .text(cw / 2, 54, '', {
        fontFamily: FONT, fontSize: `${fs(11)}px`, fontStyle: '500', color: THEME_CSS.text, align: 'center',
        wordWrap: { width: cw - 10 }, maxLines: 2, resolution: RES,
      })
      .setOrigin(0.5, 0);
    const status = this.add
      .text(cw / 2, ch - 22, '', {
        fontFamily: FONT, fontSize: `${fs(12)}px`, fontStyle: '600', color: THEME_CSS.goldSoft, align: 'center',
        wordWrap: { width: cw - 8 }, resolution: RES,
      })
      .setOrigin(0.5, 0);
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
    // PRESTİJ katmanı (yalnızca Destansı / Efsanevi): nabız gibi atan neon çerçeve + alevli PRESTİJ rozeti
    const fxG = this.add.graphics();
    const ptag = this.add
      .text(0, 0, BADGE_STYLES.prestige.label, {
        fontFamily: FONT, fontSize: `${fs(8)}px`, fontStyle: '700', color: BADGE_STYLES.prestige.css,
        stroke: THEME_CSS.shadow, strokeThickness: 2, resolution: RES,
      })
      .setOrigin(0.5)
      .setVisible(false);
    const container = this.add.container(0, 0, [bg, plateG, gfx, emoji, name, status, sub, tagG, tag, fxG, ptag]);
    this.gridView.add(container);
    return {
      container, bg, plate: plateH, gfx, emoji, name, status, sub, tagG, tag, fxG, ptag, cw, ch,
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
    // Şerit rengi: kuşanılı = haki, günün teklifi = amber, aksi halde nadirlik. Prestij ürünler ayrıca neon çerçeve alır.
    card.plate.setAccent(equipped ? THEME.green : isDeal ? THEME.gold : rarityColor);
    card.bg.setFillStyle(equipped ? OK_FILL : THEME.card, 1);
    this._setPrestige(card, isPrestigeItem(item) ? rarityColor : null);
    card.name.setText(item.name).setPosition(CARD_W / 2, 54).setVisible(true);
    card.sub.setText('');
    card.status.setPosition(CARD_W / 2, CARD_H - 22);

    card.status.setFontSize(fs(earn ? 10 : 12));
    if (equipped) card.status.setText('KUŞANILDI').setColor(THEME_CSS.greenSoft);
    else if (owned) card.status.setText('SAHİPSİN').setColor(THEME_CSS.textSoft);
    else if (earn) card.status.setText(earn).setColor(THEME_CSS.iceSoft);
    else if (lock) card.status.setText(lock).setColor(THEME_CSS.redSoft);
    else card.status.setText(`${price} JETON`).setColor(isDeal ? PAL_CSS.warn : THEME_CSS.goldSoft);
    fitText(card.status, CARD_W - 8);

    card.gfx.clear();
    card.emoji.setFontSize(36).setPosition(CARD_W / 2, 6);
    if (!cos) {
      card.emoji.setVisible(false);
      const fx = CARD_W / 2 - 30;
      drawFlag(card.gfx, fx, 10, 60, 40, item.spec); // ülke dahil tüm bayraklar kodla çizilir
      card.gfx.lineStyle(1, THEME.textSoft, 0.35);
      card.gfx.strokeRect(fx, 10, 60, 40);
      this._decorateCard(card, isDeal ? 'deal' : limited ? 'limited' : null);
      return;
    }

    // ---- Kozmetik önizlemeleri ----
    card.emoji.setVisible(false);
    if (item.type === 'emblem') {
      drawEmblemBadge(card.gfx, CARD_W / 2, 30, 22, item.color, isPrestigeItem(item));
      card.emoji.setFontSize(26).setPosition(CARD_W / 2, 15).setText(item.icon).setVisible(true);
    } else if (item.type === 'border') {
      drawBorderPreview(card.gfx, 14, 10, CARD_W - 28, 40, item.color);
    } else if (item.type === 'trail') {
      drawTrailPreview(card.gfx, 8, 10, CARD_W - 16, 40, item.color, item.color2);
    } else if (item.type === 'frame') {
      this._drawFramePreview(card, item, 0);
    } else if (item.type === 'title') {
      // Oyundaki görünüm: koyu etiket + beyaz isim çizgisi + altında renkli unvan
      card.gfx.fillStyle(THEME.shadow, 0.9);
      card.gfx.fillRect(14, 10, CARD_W - 28, 20);
      card.gfx.fillStyle(THEME.text, 0.85);
      card.gfx.fillRect(22, 16, CARD_W - 44, 4);
      card.sub.setText(item.name).setColor(cssColor(readable(rarityColor))).setPosition(CARD_W / 2, 34);
      fitText(card.sub, CARD_W - 8);
      card.name.setVisible(false);
    } else if (item.type === 'pattern') {
      drawPatternPreview(card.gfx, 10, 8, CARD_W - 20, 42, item.kind);
    } else if (item.type === 'blast') {
      drawBlastPreview(card.gfx, 8, 6, CARD_W - 16, 46, item.c1, item.c2, item.shape);
    } else if (item.type === 'bldg') {
      drawBldgPreview(card.gfx, 8, 6, CARD_W - 16, 46, item.plate, item.glow);
    } else if (item.type === 'victory' || item.type === 'elim') {
      drawPaletteChips(card.gfx, 8, 6, CARD_W - 16, 46, item.palette);
    } else if (item.type === 'card') {
      drawCardBackdrop(card.gfx, 8, 10, CARD_W - 16, 38, item.kind, item.c1, item.c2);
      card.gfx.fillStyle(THEME.text, 0.8);
      card.gfx.fillRect(16, 24, CARD_W - 40, 4);
    } else if (item.type === 'maptheme') {
      drawMapThemePreview(card.gfx, 8, 6, CARD_W - 16, 46, item.colors);
    } else if (item.type === 'ship') {
      drawShipPreview(card.gfx, 8, 6, CARD_W - 16, 46, item.kind, item.c1, item.c2);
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
    this._decorateCard(card, set.ultra ? 'ultra' : null); // ULTRA SET köşe etiketi

    const done = missing.length === 0;
    card.plate.setAccent(done ? THEME.green : set.color);
    card.bg.setFillStyle(done ? OK_FILL : THEME.card, 1);
    this._setPrestige(card, set.ultra ? set.color : null); // ultra setler animasyonlu PRESTİJ çerçevesi alır
    card.emoji.setText(set.icon).setFontSize(30).setPosition(SET_W / 2, 6).setVisible(true);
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

  /** Kartı prestij (neon çerçeve + PRESTİJ rozeti) ya da sade (mat) yapar. color = nadirlik rengi ya da null. */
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
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.4 + card.index * 0.7);
    g.clear();
    // neon çerçeve (yalnızca prestij): iki katman, nabız
    g.lineStyle(4, card.prestige, 0.10 + 0.14 * pulse);
    g.strokeRect(-1, -1, w + 2, h + 2);
    g.lineStyle(2, card.prestige, 0.7 + 0.3 * pulse);
    g.strokeRect(1, 1, w - 2, h - 2);
    // köşe parantezleri
    g.lineStyle(2, 0xffffff, 0.55 + 0.35 * pulse);
    const k = 9;
    g.lineBetween(1, 1 + k, 1, 1); g.lineBetween(1, 1, 1 + k, 1);
    g.lineBetween(w - 1 - k, h - 1, w - 1, h - 1); g.lineBetween(w - 1, h - 1, w - 1, h - 1 - k);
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
    const by = 20;
    const bw = CARD_W - 32;
    const bh = 24;
    g.fillStyle(THEME.shadow, 0.9);
    g.fillRect(bx, by, bw, bh);
    g.fillStyle(THEME.text, 0.85); // örnek isim / asker çizgileri
    g.fillRect(bx + 8, by + 6, bw - 16, 4);
    g.fillStyle(THEME.textDim, 0.8);
    g.fillRect(bx + 14, by + 14, bw - 28, 3);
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
    if (over && over.length > 0) return; // başlık / sekme / modal / reklam düğmesi
    if (this._modal || this._busy) return;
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
    // İsim çerçevesi: satın almadan önce isminin üstünde nasıl durduğunu göster
    if (item.type === 'frame') {
      this._openPreview(item);
      return;
    }
    const price = this._priceOf(item);
    if (w.profile.tokens < price) {
      this._needTokens({ name: item.name, price });
      return;
    }
    const t = COSMETIC_TYPES[item.type];
    const deal = price !== item.price ? `\nGÜNÜN TEKLİFİ  -%${this._deal.percent}  (normal ${item.price})` : '';
    this._confirm({
      title: `${t.short} Satın Al`,
      body: `${item.name}\n${COSMETIC_RARITY[item.rarity].label}  •  ${exact(price)} Jeton${deal}\n${t.help}`,
      confirmLabel: 'SATIN AL',
      price,
      onConfirm: () => { this._buyFrom = null; this._buyCosmetic(item); },
    });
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
        this.toasts.show(equipped ? `${item.name} çıkarıldı.` : `${item.name} kuşanıldı. ${selfOnly ? 'Yalnızca sen görürsün.' : 'Herkes görecek.'}`, 'good');
        return;
      }
      this.toasts.show(this._flagFailText(res, 'Kuşanılamadı.'), 'warn');
      if (res && (res.reason === 'not_owned' || res.reason === 'no_account')) w.network.refreshAccount();
    } finally {
      this._equipping = false;
    }
  }

  async _buyCosmetic(item) {
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyCosmetic(item.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Satın alma başarısız oldu.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({ kind: 'item', item });
    if (w.equippedCosmetic(item.type) !== item.id) {
      const eq = await w.equipCosmetic(item.type, item.id);
      if (!eq || !eq.ok) {
        this.toasts.show(`${item.name} satın alındı. Kuşanmak için dokunun.`, 'good');
        return;
      }
    }
    this.toasts.show(`${item.name} satın alındı ve kuşanıldı!`, 'good');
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
      this.toasts.show(`${set.name}: tüm parçalara sahipsin. Parçaları kendi sekmelerinden kuşanabilirsin.`, 'info');
      return;
    }
    const price = setPrice(set, owned);
    const full = missing.reduce((a, c) => a + c.price, 0);
    if (w.profile.tokens < price) {
      this._needTokens({ name: `${set.name} seti`, price });
      return;
    }
    this._confirm({
      title: set.name,
      body: `${missing.length} eksik parça  •  ${exact(price)} Jeton\nTek tek: ${exact(full)} Jeton  (${exact(full - price)} Jeton tasarruf)\nHepsi satın alınır ve kuşanılır.`,
      confirmLabel: 'SETİ AL',
      price,
      onConfirm: () => this._buySet(set),
    });
  }

  async _buySet(set) {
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
    this.toasts.show(`${set.name} seti alındı ve kuşanıldı!`, 'good');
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
      case 'offline': return 'Sunucuya bağlı değilsiniz.';
      case 'timeout': return 'Sunucu yanıt vermedi, tekrar deneyin.';
      case 'not_owned': return 'Bu ürün hesabınızda yok (liste yenileniyor).';
      case 'already_owned': return 'Bu ürüne zaten sahipsiniz.';
      case 'unknown_flag': return 'Bilinmeyen bayrak.';
      case 'unknown_cosmetic': return 'Bilinmeyen ürün.';
      case 'unknown_set': return 'Bilinmeyen set.';
      case 'unknown_emote': return 'Bilinmeyen işaret.';
      case 'free_item': return 'Bu işaret ücretsiz.';
      case 'earn_only': return 'Bu ürün satın alınamaz; oynayarak kazanılır.';
      case 'locked': return 'Bu ürün Dereceli lig kilidi altında.';
      case 'no_account': return 'Hesap doğrulanıyor, birkaç saniye sonra tekrar deneyin.';
      case 'busy': return 'Önceki işlem sürüyor…';
      default: return fallback;
    }
  }

  async _buyFlag(item) {
    const w = this.world;
    const res = await this._runBusy('İşleniyor…', () => w.buyFlag(item.id));
    if (!res || !res.ok) {
      this.toasts.show(this._flagFailText(res, 'Satın alma başarısız oldu.'), 'warn');
      if (res && (res.reason === 'already_owned' || res.reason === 'no_account')) w.network.refreshAccount();
      return;
    }
    this._celebrate({ kind: 'item', item });
    // Sunucu satın alınan bayrağı kuşandırır; yine de onu doğrula (kartlar anında güncellenir).
    if (w.profile.equippedFlag !== item.id) {
      const eq = await w.equipFlag(item.id);
      if (!eq || !eq.ok) {
        this.toasts.show(`${item.name} satın alındı. Kuşanmak için dokunun.`, 'good');
        return;
      }
    }
    this.toasts.show(`${item.name} bayrağı satın alındı ve kuşanıldı!`, 'good');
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
  _celebrate({ kind = 'item', item = null, groupId = null, sub = null, prestige = null } = {}) {
    if (this.audio) this.audio.play(kind === 'small' ? 'coin' : 'purchase');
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
      });
      if (isPrestige) b.sparkle(W / 2, H * 0.4, 26, THEME.goldSoft, { speed: 230 });
    }
    if (kind === 'stamp') return;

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

  _pulseBalance() {
    if (!this.balance || !this.balance.setColor) return;
    this.balance.setColor(THEME_CSS.text);
    this.time.delayedCall(350, () => { if (this.balance && this.balance.setColor) this.balance.setColor(THEME_CSS.iceSoft); });
  }

  // -------------------------------------------------------------------
  // IAP / REKLAM EYLEMLERİ
  // -------------------------------------------------------------------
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
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseTokens(pkg.id));
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'tokens', sub: `+${res.total} JETON` });
      this.toasts.show(`+${res.total} Jeton eklendi!`, 'good');
    } else {
      this.toasts.show(IAP_REASON_TEXT[res.reason] || IAP_REASON_TEXT.error, res.reason === 'cancelled' ? 'info' : 'warn');
    }
  }

  async _buyRemoveAds() {
    const res = await this._runBusy('İşleniyor…', () => this.iap.purchaseRemoveAds());
    if (!res) return;
    if (res.ok) {
      this._celebrate({ kind: 'stamp', sub: 'DESTEKÇİ PAKETİ', prestige: false });
      this.toasts.show('Destekçi Paketi aktif! Teşekkürler.', 'good');
    } else {
      this.toasts.show(IAP_REASON_TEXT[res.reason] || IAP_REASON_TEXT.error, res.reason === 'cancelled' ? 'info' : 'warn');
    }
  }

  async _watchAd() {
    if (!this.ads || !this.ads.canWatch()) {
      this.toasts.show(ADS_REASON_TEXT.daily_limit, 'warn');
      return;
    }
    const res = await this._runBusy('Reklam yükleniyor…', () => this.ads.showRewarded({ placement: 'store' }));
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'small' });
      this.toasts.show(`+${res.reward} Jeton kazandın!`, 'good');
    } else {
      this.toasts.show(ADS_REASON_TEXT[res.reason] || ADS_REASON_TEXT.error, 'warn');
    }
    this._refreshAd();
    if (this._isPage()) this._rebuildPage();
  }

  async _claimDaily() {
    const res = await this._runBusy('İşleniyor…', () => this.world.claimDailyLogin());
    if (!res) return;
    if (res.ok) {
      this._buyFrom = null;
      this._celebrate({ kind: 'small' });
      this.toasts.show(
        `+${res.tokens} Jeton günlük ödül${res.supporterBonus ? ` (Destekçi bonusu dahil)` : ''}! Gün ${res.day}/${res.cycle}.`,
        'good'
      );
    } else if (res.reason === 'already_claimed') {
      this.toasts.show('Bugünkü ödülü zaten topladın.', 'info');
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

  _confirm({ title, body, confirmLabel, cancelLabel = 'VAZGEÇ', flag = null, price = 0, onConfirm }) {
    this._closeModal();
    const big = this._isBigSpend(price);
    if (big) {
      const have = this.world.profile.tokens;
      body += `\n\nBÜYÜK HARCAMA: bakiyen ${have} -> ${Math.max(0, have - price)} Jeton olur.`;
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
    const yes = add(button(this, confirmLabel, bw, 42, () => {
      this._closeModal();
      onConfirm();
    }, { depth: 83, fill: big ? COLORS.btnDanger : COLORS.btnGood, size: 14, audio: this.audio }));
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
    add(text(this, W / 2, py + 48, `${name}: ${exact(price)} Jeton\nBakiyen: ${exact(this.world.profile.tokens)}  •  Eksik: ${exact(short)} Jeton`, 14, THEME_CSS.text, false, 82))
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
      const ad = add(button(this, `REKLAM İZLE  +${ADS.shopExitReward} JETON`, pw - 24, 38, () => {
        this._closeModal();
        this._watchAd();
      }, { depth: 83, fill: COLORS.btnGood, size: 13, audio: this.audio }));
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

    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    const dim = add(rect(this, 0, 0, W, H, THEME.shadow, 0.8, 80));
    dim.setInteractive();
    const pw = Math.min(420, W - 24);
    const ph = Math.min(H - 12, 318);
    const px = Math.round((W - pw) / 2);
    const py = Math.round((H - ph) / 2);
    const pvPanel = add(rect(this, px, py, pw, ph, COLORS.panel, 1, 81));
    pvPanel.setInteractive();
    plate(this, pvPanel, { style: 'panel', accent: rar.color });

    add(text(this, px + 14, py + 10, item.name, 18, THEME_CSS.goldSoft, true, 82));
    add(text(this, px + pw - 14, py + 14, `${typeLabelOf(item)}  •  ${rar.label}`, 11, rarityInk(rar), true, 82)).setOrigin(1, 0);

    // ---- sahne alanı ----
    const bottomBlock = 20 + 30 + (warn ? 22 : 0) + 56;
    const areaX = px + 12;
    const areaY = py + 40;
    const areaW = pw - 24;
    const areaH = Phaser.Math.Clamp(ph - 40 - bottomBlock - 6, 80, 150);
    const g = add(this.add.graphics().setDepth(82));
    const gf = add(this.add.graphics().setDepth(84)); // animasyonlu çerçeve / rozet
    const plateBox = this._drawPreviewScene(g, areaX, areaY, areaW, areaH, item, isFrame, add);

    this._previewAnim = {
      g: gf, item, isFrame, plate: plateBox,
      prestige: isPrestigeItem(item) ? { color: rar.color, x: px, y: py, w: pw, h: ph } : null,
      badge: isDeal ? { x: px + 14, y: py - 9, w: 120, h: 18, kind: 'deal' } : null,
    };
    if (isDeal) {
      const st = BADGE_STYLES.deal;
      const bw0 = Math.round(st.label.length * fs(10) * 0.6) + 22;
      this._previewAnim.badge.w = bw0;
      add(this.add.text(px + 14 + bw0 / 2, py - 9 + 9, st.label, {
        fontFamily: FONT, fontSize: `${fs(10)}px`, fontStyle: '700', color: st.css,
        stroke: st.flat ? undefined : THEME_CSS.shadow, strokeThickness: st.flat ? 0 : 2, resolution: RES,
      }).setOrigin(0.5).setDepth(85));
    }
    this._animatePreview(this.time.now);

    // ---- açıklama + durum / fiyat ----
    const capY = areaY + areaH + 5;
    add(text(this, px + pw / 2, capY, isFrame ? 'Bu çerçeve isminin üzerinde böyle görünecek' : 'Bu bayrak senin bölgende böyle görünecek', 12, THEME_CSS.textSoft, false, 82))
      .setOrigin(0.5, 0);
    const rowY = capY + 22;
    const cx = px + pw / 2;
    if (equipped) add(text(this, cx, rowY, 'KUŞANILDI', 18, THEME_CSS.greenSoft, true, 82)).setOrigin(0.5, 0);
    else if (owned) add(text(this, cx, rowY, 'SAHİPSİN', 18, THEME_CSS.textSoft, true, 82)).setOrigin(0.5, 0);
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
      add(text(this, cx, rowY + 28, `Jetonun Yetmiyor  •  Eksik: ${exact(short)} Jeton`, 13, THEME_CSS.redSoft, true, 82)).setOrigin(0.5, 0);
    }

    // ---- düğmeler ----
    const by = py + ph - 52;
    const owner = equipped ? 'unequip' : owned ? 'equip' : buyable ? (warn ? 'need' : 'buy') : null;
    const labels = { unequip: 'ÇIKAR', equip: 'KUŞAN', need: 'JETON AL', buy: `SATIN AL  ${price}` };
    const close = add(button(this, 'KAPAT', owner ? Math.floor((pw - 36) / 2) : pw - 24, 42, () => this._closeModal(), { depth: 83, size: 14, audio: this.audio }));
    if (owner) {
      const bw = Math.floor((pw - 36) / 2);
      const act = add(button(this, labels[owner], bw, 42, () => {
        this._buyFrom = { x: cx, y: areaY + areaH / 2 };
        this._closeModal();
        if (owner === 'buy') (cos ? this._buyCosmetic(item) : this._buyFlag(item));
        else if (owner === 'equip' || owner === 'unequip') (cos ? this._toggleCosmetic(item) : this._toggleEquip(item));
        else {
          this._buyFrom = null;
          this._suggestId = this.iap && this.iap.suggestPackage ? this.iap.suggestPackage(short).id : null;
          this._setTab('tokens');
        }
      }, { depth: 83, fill: owner === 'need' ? THEME.gold : COLORS.btnGood, size: 14, audio: this.audio }));
      act.setPos(px + 12, by);
      close.setPos(px + 24 + bw, by);
    } else {
      close.setPos(px + 12, by);
    }
    this._modal = { objs };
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

  /** Önizlemedeki animasyonlu çerçeveyi ve GÜNÜN TEKLİFİ rozetini her karede çizer. */
  _animatePreview(time) {
    const a = this._previewAnim;
    if (!a || !a.g || a.g.active === false) return;
    a.g.clear();
    if (a.isFrame) {
      drawNameFrame(a.g, a.plate.x, a.plate.y, a.plate.w, a.plate.h, a.item.kind, a.item.c1, a.item.c2, time);
    }
    if (a.badge) drawBadge(a.g, a.badge.x, a.badge.y, a.badge.w, a.badge.h, a.badge.kind, time);
    if (a.prestige) {
      // PRESTİJ: yalnızca Destansı / Efsanevi ürünlerin önizlemesinde nabız gibi atan neon çerçeve
      const p = a.prestige;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0034);
      a.g.lineStyle(5, p.color, 0.1 + 0.14 * pulse);
      a.g.strokeRect(p.x - 2, p.y - 2, p.w + 4, p.h + 4);
      a.g.lineStyle(2, p.color, 0.7 + 0.3 * pulse);
      a.g.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    }
  }

  _closeModal() {
    if (!this._modal) { this._previewAnim = null; return; }
    for (const o of this._modal.objs) {
      if (o && o.destroy) o.destroy();
    }
    this._modal = null;
    this._previewAnim = null;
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
