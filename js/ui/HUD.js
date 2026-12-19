// =====================================================================
// VANTAGE: World PvP - js/ui/HUD.js
// Arayüz katmanı. Ayrı bir UI kamerasında (zoom/pan'dan etkilenmez) çizilir.
//
//   TASARIM: "Savaş Odası" - mat, opak, keskin köşeli metal plakalar (js/ui/Plates.js, js/ui/Theme.js)
//
//   - Üst çubuk (Revizyon 39: yalnızca BİLGİ + tek MENÜ düğmesi): Rütbe, Asker, Altın, Jeton, Fetih yüzdesi
//   - MENÜ: SES AYARLARI, DEVAM ET ve (araya 24 px boşluk koyulmuş) OYUNDAN AYRIL
//   - Seçili karo paneli: Saldır / Deniz Çıkarması / İttifak / İnşa
//   - BAŞPARMAK ÇUBUĞU (tek satır, alt köşeler): sol köşe saldırı yüzdeleri %10..%75, sağ köşe BOMBA AT + İNŞA,
//     ortada (iki yanından 16 px boşlukla) GERİ ÇEK. İŞARET düğmesi sağ kenarda başparmak hizasında yüzer.
//   - İNŞA: ortada büyük 3x2 bina menüsü; bina seçilince haritada yer seçilir, İNŞA ET / İPTAL ile onaylanır
//   - AYRIL onay penceresi (maçtan temiz çıkış)
//   - Lobi (Ranked/Casual), maç sonu (sıralama + LP), ittifak teklifi, toast
//   - Mareşal isimleri alevli çerçeveyle gösterilir (lobi listesi)
//
// Oyun içinde SAYAÇ gösterilmez; yalnızca lobi geri sayımı vardır.
// =====================================================================
import { BUILDINGS, BOMBS, MILITARY_RANKS, GAME_RULES, RANKED, TUTORIAL, getRankedInfo, rankedLeavePenalty, buildTimeMs } from '../config.js';
import { COMBAT_CONFIG, defensePostMultiplierAt } from '../systems/Combat.js';
import { BUILDING_IDS, BUILDING_SIZE, OWNER, isPlayerOwner, isTribeOwner } from '../systems/Map.js';
import { NET_STATUS } from '../systems/Emitter.js';
import { TRADE_CONFIG } from '../systems/Trade.js';
import { formatNumber, formatGold } from '../systems/ClientWorld.js';
import { TR, t, ALERTS } from '../i18n/tr.js';
import { pressFeedback, dimOff } from './Widgets.js';
import { Haptics } from '../utils/Haptics.js';
import { VolumePanel } from './VolumePanel.js';
import { plate, PAL, PAL_CSS, accentFor, flagGlyph, cssColor } from './Plates.js';
import { drawFlameFrame } from './Neon.js';
import { flameTick, runtime } from './UiRuntime.js';
import { adaptHex } from '../data/colorblind.js';
import { drawEmblemBadge, drawCardBackdrop } from './CosmeticArt.js';
import { getFlag, drawFlag } from '../data/flags.js';
import { getCosmetic, isPrestigeItem } from '../data/cosmetics.js';
import { THEME, THEME_CSS, FONT_FAMILY, FONT_DISPLAY, fs, fsd, displayWeight, weightFor, onFill } from './Theme.js';
import { playStorm } from './Storm.js';
import { makeIcon, setIcon, BOMB_ICON, rankIconId } from './Icons.js';
import { makeEmblemGlyph, setEmblemGlyph, emblemInk } from './EmblemIcons.js';
import { ensureBuildingArt } from './BuildingArt.js';
import { ensureShipArt, SHIP_TEX_W, SHIP_TEX_H } from './ShipArt.js';
import { ADS_REASON_TEXT } from '../utils/Ads.js';
import { MatchReportPanel } from './MatchReport.js';
import { reportYouLine, bombFacts, tradeRiskLine } from '../data/social.js';
import { EMOTES, getEmote, emotePrice } from '../data/emotes.js';
import { ModalHost } from './Modal.js';
import { HOWTO_DOC } from '../data/howto.js';
import { TOUCH, SAFE, readSafeInsets, dockRowLayout, hitPadFor } from './Layout.js';
import { EconomyFx, GainMerger, shortNum } from './EconomyFx.js';
import { Stamp } from './Stamp.js';
import { MapPanel } from './MapPanel.js';

const FONT = FONT_FAMILY; // Rajdhani (askeri / teknik); emoji YOK, ikonlar js/ui/Icons.js
const RES = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
const TOP_BASE = 54;          // üst çubuk yüksekliği (güvenli alan payı layout()'ta eklenir)
let TOP_H = TOP_BASE;         // = TOP_BASE + SAFE.top (her layout'ta güncellenir)

const COLOR = Object.freeze({
  panel: THEME.panel,          // metal paneller: mat antrasit, opak
  card: THEME.card,
  panelStroke: THEME.ice,
  btn: THEME.btn,
  btnActive: THEME.iceDeep,
  btnDanger: THEME.redDeep,
  btnGood: THEME.greenDeep,
  bar: THEME.bar,
  troops: THEME.green,
  xp: THEME.gold,
  conquest: THEME.orange,
  dim: 0x000000,
});

const TOAST_COLORS = Object.freeze({
  info: THEME_CSS.text,
  good: THEME_CSS.greenSoft,
  warn: THEME_CSS.redSoft,
});

/** HUD'daki saldırı / genişleme düğmeleri: sunucunun bildiği 5 paketin hepsi (%10 %25 %35 %50 %75), ayrı ayrı. */
const SIDE_BTN = 56; // Revizyon 76: ÜSSÜM / HARİTA sağ sütun düğmeleri
export const HUD_PERCENTS = COMBAT_CONFIG.attackPercents;
let ACT_H = 72; // BOMBA / İNŞA kare kenarı (ekran yüksekliğine göre 56-72)
const TROOP_TWEEN_MS = 300; // asker sayısı yumuşak akış süresi
const ALARM_HZ = 2;        // FÜZE GELİYOR nabzı (<= 3 Hz)
const ALARM_MAX_S = 8;     // uyarı en fazla 8 sn önceden görünür
const PROT_END_MS = 4000;  // 'KORUMA KALKTI' bandı
const CONN_OK_MS = 1000;   // 'BAĞLANDI' bandı
const CONN_FADE_MS = 250; // bağlantı bandı solma süresi
const BB_BAR_H = 18; // bomba kartında BEKLEME / SAM çubuk satırı
const MENU_POP_MS = 120; // bina / bomba menüsü açılış süresi
const DOCK_PAD = 8; // başparmak çubuğunun üst boşluğu (Revizyon 39: tek satır 8 + 56 + alt pay = 72 px; eskiden 128 px)
let DOCK_H = DOCK_PAD + TOUCH.bar + TOUCH.edgePad; // alt güvenli boşluk eklenerek her layout'ta güncellenir
const LB_W = 400;
const LB_H = 300;
const LB_ROWS = 5;
const LB_ROW_H = 18;
const EN_W = 380;
const EN_BTN_W = 172; // bitiş ekranı: iki düğme yan yana
const LV_W = 380;
const LV_H = 196;
const EL_W = 400; // elenme paneli
const EL_H = 188;
let RK_W = 150; // canlı sıralama kutusu (dar ekranda layout()'ta daralır)
const RK_ROWS = 11; // ilk 10 + (ilk 10 dışındaysam) ben (Revizyon 59: varsayılan ilk 5, dokununca ilk 10)
const RK_ROW_H = 17;
const RK_HEAD = 34; // katlanmış kutunun yüksekliği (saat + sıram); açılınca satırlar eklenir
let rkModeMemo = 5; // oyuncunun son seçimi: 5 (varsayılan) ya da 10 (Revizyon 59)
const MN_W = 300; // MENÜ penceresi
const MN_GAP_DANGER = 24; // OYUNDAN AYRIL, diğer düğmelerden en az bu kadar uzakta (en az TOUCH.danger)
const EL_DELAY_MS = 1500; // elendikten kısa süre sonra açılır (maç hemen bitiyorsa hiç görünmez)

const BOMB_IDS = Object.keys(BOMBS);
const SEL_W = 236; // seçili karo kartı genişliği
const SEL_PANEL_H = 140;
const SEL_BTN_W = 160; // kartın yanındaki eylem düğmeleri
const SEL_BTN_H = 48; // dokunma alanı en az 48 (Material); düğmeler arası 8 px
const SEL_BTN_STEP = SEL_BTN_H + TOUCH.gap;

// İNŞA menüsü (ortada, 3 sütun x 2 satır bina kartı)
let BM_COLS = 3; // Revizyon 41: 7 kart (6 bina + savaş gemisi) olunca 4 sütun
// Savaş gemisi İNŞA menüsünde bina gibi bir kart olarak durur (yer seçimi limana yakın DENİZ karosudur)
const WARSHIP_DEF = Object.freeze({ id: 'WARSHIP', name: 'Savaş Gemisi', goldCost: TRADE_CONFIG.warship.goldCost, icon: 'b_warship', color: 0x4f7fa8 });
const BM_GAP = TOUCH.gap;
const BM_HEAD = 60;   // sağ üstte 48x48 kapat düğmesi + altındaki kartlarla >= 8 px boşluk
const BM_PAD = 12;
let BM_CARD_W = 150;
let BM_CARD_H = 80;
let BM_W = 0;
let BM_H = 0;
const BB_COL_W = 92;   // bomba menüsü: her bomba bir SÜTUN (ikon + ad + ALTIN düğmesi + JETON düğmesi alt alta)
const BB_COL_GAP = 8;
const BB_PAD = 6;
const BB_HEAD = 52;   // başlık yüksekliği (sağ üstte 48x48 kapat düğmesi sığar)
const BB_TOP = 28;    // sütun içinde ikon / ad satırı yüksekliği
let BB_BTN_H = 48;    // dokunma hedefi sabit 48 (azaltılmaz)
let BB_BTN_GAP = 8;   // ALTIN ile JETON arası >= 8 px
const BB_W = BOMB_IDS.length * BB_COL_W + (BOMB_IDS.length - 1) * BB_COL_GAP + 2 * BB_PAD + 4;
let BB_H = BB_HEAD + BB_TOP + BB_BAR_H + 2 * BB_BTN_H + BB_BTN_GAP + BB_PAD;
// Askeri İşaret seçici (5 sütun x 2 satır; 640x360'ta panel alt şeridin üstünde kalır)
const EM_COLS = 5;
let EM_CELL_H = 56;      // dar ekranda layout()'ta azalır (en az 48: dokunma hedefi)
const EM_CELL_W = 64;
const EM_LIST_W = 120;   // dikey liste hücre genişliği (ikon + ad)
const EM_GAP = 8;
const EM_HEAD = 56;
const EM_PAD = 8;
const EM_W = EM_COLS * EM_CELL_W + (EM_COLS - 1) * EM_GAP + 2 * EM_PAD;
let EM_H = EM_HEAD + 2 * EM_CELL_H + EM_GAP + 10;
const EMOTE_FAIL = Object.freeze({
  offline: 'Sunucu bağlantısı yok.',
  not_in_match: 'Maçta değil.',
  attacker_dead: 'Elendi.',
  emote_not_owned: 'Bu tepki envanterde yok.',
  invalid_payload: 'Geçersiz tepki.',
});

const DRAG_HINT = Object.freeze({
  out_of_bounds: 'harita dışına taşıyor',
  water: 'suya taşıyor',
  not_owner: 'tüm alan kendi toprağı olmalı',
  occupied: 'alan dolu',
  ruins: 'bomba krateri (süreli yasak)',
  not_coastal: 'kıyıya kurulmalı',
  not_enough_gold: 'yeterli altın yok',
  station_not_water: 'denize dokun (kara değil)',
  station_far: 'limana en çok 8 karo yakın olmalı',
  no_free_port: 'boş bitmiş liman yok',
  too_many_warships: 'savaş gemisi sınırı',
  no_port: 'önce bitmiş bir liman gerekir',
});

// Taktiksel gösterge renkleri
const TACTIC = Object.freeze({
  easy: { label: 'KOLAY', css: THEME_CSS.greenDeep, fill: THEME.greenDeep },
  balanced: { label: 'DENGELİ', css: '#6f4d1c', fill: 0x6f4d1c },
  risky: { label: 'RİSKLİ', css: THEME_CSS.redDeep, fill: THEME.redDeep },
  info: { label: '', css: THEME_CSS.card, fill: null },
});

const shortGold = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));

const TERRAIN_NAMES = ['Deniz', 'Ova', 'Yüksek Plato (yavaş)', 'Boğaz Geçidi'];

export class HUD {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   * @param {(obj:any)=>void} register  Nesneyi ana kameradan gizler (sadece UI kamerası çizer)
   */
  constructor(scene, world, register) {
    this.scene = scene;
    this.world = world;
    this._register = register;

    this.w = scene.scale.width;
    this.h = scene.scale.height;

    this.objs = new Set();
    this.toasts = [];
    this.selectedPercent = HUD_PERCENTS.includes(runtime.defaultAttack) ? runtime.defaultAttack : 25; // Ayarlar: varsayılan saldırı %
    this.selTile = null;
    this.bombMenuOpen = false;
    this.tutLock = null; // Revizyon 57: eğitimde yalnızca bu denetimler açık: Set<'pct'|'build'|'bomb'|'emote'>; null = kilit yok
    this.buildLock = null; // Revizyon 53: eğitim görevi sırasında yalnızca { allow: 'FACTORY' | ... | '' } binası kurulabilir (altın boşa gitmesin)
    this.emoteMenuOpen = false;
    this._emBox = null;
    this.audio = scene.registry.get('audio') || null;
    this._tacticFill = null;
    this._dGold = 0;
    this._econ = null;
    this._spendMerge = new GainMerger();
    this._spendBase = null; // Revizyon 64: harcama algılama (altın / jeton hedef değer düşüşü)
    this._spendPhase = '';
    this._dTokens = 0;

    this._accTop = 0;
    this._accSel = 0;
    this._cache = {};
    this._unsubs = [];
    this.incoming = new Map(); // bana yönelen füzeler: id -> arriveAt
    this._hitUntil = 0;
    this._protWasOn = false;
    this._protEndUntil = 0;
    this._protEnded = false;
    this._connWas = false;
    this._connOkUntil = 0;
    this._alarmOn = false;
    this._lastTime = 0;
    this.leaveOpen = false;
    this.menuOpen = false;
    this.guide = null;       // Rehber penceresi (ModalHost; ilk açılışta oluşturulur)
    this._marshalRows = [];
    this._flameDrawn = false;

    this._touch = [];
    this._buildTopBar();
    this._buildSelectionPanel();
    this._buildPercentBar();
    this._buildBuildMenu();
    this._buildBombMenu();
    this._buildEmotes();
    this._buildTargeting();
    this._buildMisc();
    this._buildAlarm();
    this._buildVolume();
    this._buildMenu();
    this._buildProposal();
    this._buildLobby();
    this._buildEnd();
    this._buildLeave();
    this._buildElim();
    this._buildRank();

    this._bindWorld();
    this.layout(this.w, this.h);
    this._syncPhase();
    this._refreshTop(true);
    this._refreshSelection();
  }

  // -------------------------------------------------------------------
  // NESNE ÜRETİCİLER
  // -------------------------------------------------------------------
  _reg(obj, depth = 10) {
    obj.setDepth(depth);
    this.objs.add(obj);
    this._register(obj);
    return obj;
  }

  _text(str, size = 13, color = THEME_CSS.text, bold = false, depth = 12) {
    return this._reg(
      this.scene.add.text(0, 0, str, {
        fontFamily: FONT,
        fontSize: `${fs(size * runtime.hudScale)}px`, // HUD boyutu (Ayarlar): düğme ve panel yazıları
        color,
        fontStyle: weightFor(size, bold),
        resolution: runtime.textRes || RES,
      }),
      depth
    );
  }

  /** Stencil başlık (Black Ops One; yüklenemezse Rajdhani kalın). Gölge / parlama YOK. */
  _title(str, size = 18, color = THEME_CSS.text, depth = 12) {
    return this._reg(
      this.scene.add.text(0, 0, str, {
        fontFamily: FONT_DISPLAY,
        fontSize: `${fsd(size * runtime.hudScale)}px`,
        color,
        fontStyle: displayWeight(),
        resolution: runtime.textRes || RES,
      }),
      depth
    );
  }

  /** Tek renkli vektör ikon (Image). size = ekran px, merkez orijinli. */
  _icon(id, size, color = THEME.text, depth = 12) {
    return this._reg(makeIcon(this.scene, id, 0, 0, size, color), depth);
  }

  _rect(w, h, fill, alpha = 1, depth = 10, stroke = null) {
    const r = this._reg(this.scene.add.rectangle(0, 0, w, h, fill, alpha).setOrigin(0, 0), depth);
    if (stroke !== null) r.setStrokeStyle(2, stroke, 1);
    return r;
  }

  /** Tıklamayı alttaki haritaya geçirmeyen METAL panel (opak antrasit + paslı kenar + perçin). */
  _panel(w, h, depth = 10, accent = PAL.info) {
    const r = this._rect(w, h, COLOR.panel, 1, depth, null);
    r.setInteractive();
    r.deco = plate(this.scene, r, {
      style: 'panel',
      accent,
      register: (g) => this._reg(g, depth + 0.5),
    });
    return r;
  }

  /** Dikdörtgenin hem görünümünü hem dokunma alanını yeniden boyutlandırır. */
  _resizeRect(rect, w, h) {
    rect.setSize(w, h);
    if (rect.input && rect.input.hitArea && rect.input.hitArea.setSize) {
      rect.input.hitArea.setSize(w, h);
    }
  }

  /** Tuş takımı düğmesi (mat, içe gömülür). opts: { fill, size, color, depth, silent, accent } */
  _button(label, w, h, onTap, opts = {}) {
    const depth = opts.depth ?? 12;
    const fill = opts.fill ?? COLOR.btn;
    const bg = this._rect(w, h, fill, 1, depth, null);
    bg.setInteractive({ useHandCursor: true });
    const deco = plate(this.scene, bg, {
      style: 'btn',
      accent: opts.accent ?? accentFor(fill),
      register: (g) => this._reg(g, depth + 0.5),
    });
    const autoColor = opts.color === undefined;
    const txt = opts.display
      ? this._title(label, opts.size ?? 14, opts.color ?? onFill(fill), depth + 1)
      : this._text(label, opts.size ?? 14, opts.color ?? onFill(fill), true, depth + 1);
    txt.setOrigin(0.5);
    // Revizyon 59: opts.iconId verilirse ikon üstte, yazı altta (BOMBA / İNŞA kare düğmeleri)
    const icon = opts.iconId ? this._icon(opts.iconId, opts.iconSize ?? 26, opts.iconColor ?? THEME.text, depth + 1) : null;

    const btn = {
      bg, txt, w, h, fill, enabled: true, pad: { x: 0, y: 0 }, icon,
      setPos(x, y) {
        bg.setPosition(x, y);
        btn.x = x;
        btn.y = y;
        if (icon) {
          icon.setPosition(x + btn.w / 2, y + Math.round(btn.h * 0.36));
          txt.setPosition(x + btn.w / 2, y + Math.round(btn.h * 0.78));
        } else txt.setPosition(x + btn.w / 2, y + btn.h / 2);
      },
      /** Düğmenin hem görünümünü hem dokunma alanını yeniden boyutlandırır (konumu setPos ile verilir). */
      resize(nw, nh) {
        btn.w = nw;
        btn.h = nh;
        bg.setSize(nw, nh);
        btn.applyHit();
        if (btn.x !== undefined) btn.setPos(btn.x, btn.y);
        return btn;
      },
      /** Dokunma alanı: görsel boyut ne olursa olsun en az 44x44 (görsel küçükse parmak payı çevreye taşar). */
      applyHit() {
        btn.pad = opts.hitPad === false ? { x: 0, y: 0 } : hitPadFor(btn.w, btn.h);
        const ha = bg.input && bg.input.hitArea;
        if (ha && typeof ha.setTo === 'function') ha.setTo(-btn.pad.x, -btn.pad.y, btn.w + 2 * btn.pad.x, btn.h + 2 * btn.pad.y);
        else if (ha && ha.setSize) ha.setSize(btn.w, btn.h);
      },
      /** Ekran koordinatında dokunma dikdörtgeni (yerleşim testleri ve hata ayıklama için). */
      hitRect() {
        return { x: bg.x - btn.pad.x, y: bg.y - btn.pad.y, w: btn.w + 2 * btn.pad.x, h: btn.h + 2 * btn.pad.y };
      },
      setLabel(s) { if (txt.text !== s) txt.setText(s); },
      setFill(c) { btn.fill = c; bg.setFillStyle(c, 1); deco.setAccent(accentFor(c)); if (autoColor) txt.setColor(onFill(c)); },
      setEnabled(v) {
        btn.enabled = v;
        bg.setAlpha(v ? 1 : 0.45);
        txt.setAlpha(v ? 1 : 0.55);
      },
      setVisible(v) { bg.setVisible(v); txt.setVisible(v); if (icon) icon.setVisible(v); },
    };
    btn.applyHit();
    bg.on('pointerdown', () => {
      if (!btn.enabled) return;
      if (this.audio && opts.silent !== true) this.audio.play('click');
      Haptics.impact('light', 40);
      pressFeedback(this.scene, bg, txt);
      onTap();
    });
    this._touch.push({ name: opts.name || label || 'btn', rect: () => btn.hitRect(), visible: () => bg.visible, bar: !!opts.bar, danger: !!opts.danger });
    return btn;
  }

  /** Düğme olmayan dokunma hedefleri (bina kartı, işaret hücresi): yerleşim testi için kayıt. */
  _trackTouch(name, rect, visible, bar = false, danger = false) {
    this._touch.push({ name, rect, visible, bar, danger });
  }

  /** Şu an görünen tüm dokunma hedefleri: [{name, x, y, w, h, bar}] */
  touchRects() {
    const out = [];
    for (const t of this._touch) {
      if (!t.visible()) continue;
      out.push({ name: t.name, bar: t.bar, danger: !!t.danger, ...t.rect() });
    }
    return out;
  }

  _bar(w, h, fill, depth = 11) {
    let bw = w;
    let ratio = 0;
    const bg = this._rect(w, h, COLOR.bar, 1, depth);
    const fg = this._rect(1, h, fill, 1, depth + 1);
    const api = {
      bg, fg,
      get w() { return bw; },
      setPos(x, y) { bg.setPosition(x, y); fg.setPosition(x, y); },
      setWidth(nw) { bw = Math.max(4, Math.round(nw)); bg.setSize(bw, h); api.setRatio(ratio); },
      setRatio(r) {
        ratio = Math.max(0, Math.min(1, r));
        fg.setSize(Math.max(1, Math.round(bw * ratio)), h);
      },
      setVisible(v) { bg.setVisible(v); fg.setVisible(v); },
    };
    return api;
  }

  // -------------------------------------------------------------------
  // ÜST ÇUBUK
  // -------------------------------------------------------------------
  _buildTopBar() {
    this.topBg = this._rect(this.w, TOP_H, COLOR.panel, 1, 9);
    this.topBg.setInteractive(); // dokunmayı haritaya geçirme
    this.topDeco = this._reg(this.scene.add.graphics(), 9.4);

    const chip = (accent) => {
      const r = this._rect(10, 10, COLOR.card, 1, 9.6);
      r.deco = plate(this.scene, r, { style: 'chip', accent, register: (g) => this._reg(g, 9.8) });
      return r;
    };
    this.troopChip = chip(PAL.ok);
    this.goldChip = chip(PAL.gold);
    this.tokenChip = chip(PAL.info);
    this.conqChip = chip(PAL.warn);

    // Rütbe rozeti
    this.rankCircle = this._reg(this.scene.add.circle(0, 0, 16, THEME.cardHi), 11);
    this.rankCircle.setStrokeStyle(2, PAL.info, 1);
    // Rütbe rozeti: daire içinde rütbe İKONU (rakam yerine); seviye menüde görünür
    this.rankIcon = this._icon('rank_0', 22, THEME.text, 12);
    this.rankNum = this._text('1', 10, THEME_CSS.text, true, 12).setVisible(false); // geriye uyum: gizli
    this.rankName = this._text('Er', 14, THEME_CSS.text, true);
    this.xpBar = this._bar(84, 5, COLOR.xp);

    this.troopIc = this._icon('soldier', 13, THEME.green, 12);
    this.troopLbl = this._text('ASKER', 10, PAL_CSS.dim, true);
    this.troopVal = this._text('0 / 0', 14, THEME_CSS.text, true);
    this.troopBar = this._bar(130, 5, COLOR.troops);

    this.goldIc = this._icon('gold', 13, THEME.gold, 12);
    this.goldLbl = this._text('ALTIN', 10, PAL_CSS.dim, true);
    this.goldVal = this._text('0', 14, PAL_CSS.gold, true);
    this.incomeVal = this._text('', 10, PAL_CSS.ok, true);

    this.tokenIc = this._icon('token', 13, THEME.ice, 12);
    this.tokenLbl = this._text('JETON', 10, PAL_CSS.dim, true);
    this.tokenVal = this._text('0', 14, PAL_CSS.info, true);
    // Revizyon 59: Jeton "+" (görsel orta boy, dokunma alanı 44x44)
    this.tokenPlus = this._rect(18, 18, THEME.green, 1, 12.2, THEME.greenSoft);
    this.tokenPlusTxt = this._text('+', 16, THEME_CSS.text, true, 12.6).setOrigin(0.5);
    this.tokenPlusHit = this._rect(48, 48, 0xffffff, 0.001, 13, null);
    this.tokenPlusHit.setInteractive({ useHandCursor: true });
    this.tokenPlusHit.on('pointerdown', () => this._tokenPlusTap());
    this._trackTouch('token-plus', () => ({ x: this.tokenPlusHit.x, y: this.tokenPlusHit.y, w: 48, h: 48 }), () => this.tokenPlusHit.visible);

    this.conqIc = this._icon('globe', 13, THEME.orange, 12);
    this.conqLbl = this._text('FETİH', 10, PAL_CSS.dim, true);
    this.conqVal = this._text('%0.0 / %60', 13, THEME_CSS.text, true);
    this.conqBar = this._bar(100, 5, COLOR.conquest);
    // Revizyon 59 (C'den): Fetih halkası + çubukta HEDEF çentiği
    this.conqRing = this._reg(this.scene.add.graphics(), 11.5);
    this.conqNotch = this._reg(this.scene.add.graphics(), 12.5);
    this._conqRingKey = '';

    // Tek MENÜ düğmesi (sağ üst): SES AYARLARI ve OYUNDAN AYRIL artık onun içinde (kazara basma yok, üst çubuk sadece bilgi)
    this.menuBtn = this._button('MENÜ', 60, 44, () => this.openMenu(), {
      name: 'menu',
      size: 13,
      depth: 13,
      display: true,
    });
  }

  /** GERİ ÇEK (Revizyon 93): tek dokunuşta tüm saldırılar geri çekilir; onay sorusu YOK. */
  _retreatTap() {
    this._retreatArmUntil = 0;
    this.world.requestRetreatAll();
    this._refreshRetreatLabel();
  }

  _refreshRetreatLabel() {
    const n = this.world.attacks.size;
    this._retreatArmUntil = 0;
    this.attackChip.setLabel(`GERİ ÇEK (${n})`);
    this.attackChip.setFill(COLOR.btnDanger);
  }

  /** Jeton "+": maç sırasında Mağaza'ya gitmek maçı bırakmak olur; bu yüzden yönlendirme bilgisi verilir. */
  _tokenPlusTap() {
    this._toast("Jeton, maç bitince Ana Menü > Mağaza'dan alınır.", 'info');
  }

  /** Fetih halkası (ilerleme yayı) + çubuk üstündeki hedef çentiği. */
  _drawConquest(pct, target) {
    const key = `${this._conqGeo.x}|${this._conqGeo.y}|${this._conqGeo.cw}|${Math.round(pct * 10)}|${target}|${this._conqRanked ? 1 : 0}`;
    if (key === this._conqRingKey) return;
    this._conqRingKey = key;
    const g = this._conqGeo;
    const ratio = Math.max(0, Math.min(1, pct / target));
    const ring = this.conqRing;
    ring.clear();
    if (g.ring) {
      const r = 14;
      ring.lineStyle(3, THEME.line, 1);
      ring.strokeCircle(g.rx, g.ry, r);
      if (ratio > 0) {
        ring.lineStyle(3, ratio >= 1 ? THEME.greenSoft : THEME.orange, 1);
        ring.beginPath();
        ring.arc(g.rx, g.ry, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
        ring.strokePath();
      }
    }
    const n = this.conqNotch;
    n.clear();
    // Çubuk %target'te dolar; çentik hedefi (çubuğun sağ ucu) ve %50 hedef yolunu işaretler
    n.fillStyle(THEME.text, 1);
    n.fillRect(g.bx + g.bw - 2, g.by - 3, 2, 11);
    n.fillStyle(THEME.textDim, 1);
    n.fillRect(g.bx + Math.round(g.bw * 0.5), g.by - 1, 1, 7);
  }

  // -------------------------------------------------------------------
  // SES AYARLARI (Müzik / Efekt kaydırıcıları)
  // -------------------------------------------------------------------
  _buildVolume() {
    this.volPanel = null;
    if (!this.audio) return;
    this.volPanel = new VolumePanel(this.scene, this.audio, {
      depth: 90,
      reg: (obj, depth) => this._reg(obj, depth),
    });
  }

  // -------------------------------------------------------------------
  // MENÜ PENCERESİ (Revizyon 39): SES AYARLARI / DEVAM ET / OYUNDAN AYRIL
  //   Üst çubukta SES, MÜZ ve AYRIL yan yana duruyordu; küçük ekranda kazara basılıyordu. Hepsi tek MENÜ düğmesinin
  //   arkasında. OYUNDAN AYRIL en altta, diğerlerinden MN_GAP_DANGER px uzakta ve ayrıca onay penceresi ister.
  // -------------------------------------------------------------------
  _buildMenu() {
    this.menuOpen = false;
    this.mnDim = this._rect(this.w, this.h, COLOR.dim, 0.62, 91);
    this.mnDim.setInteractive();
    this.mnDim.on('pointerdown', () => this.closeMenu());
    this.mnPanel = this._panel(MN_W, 240, 92, PAL.info);
    this.mnTitle = this._title('MENÜ', 20, THEME_CSS.text, 93).setOrigin(0.5, 0);
    this.mnSound = this._button('SES', (MN_W - 48) / 2, TOUCH.bar, () => this._menuSound(), {
      name: 'menu-sound', depth: 93, size: 15, display: true,
    });
    // Revizyon 46: REHBER (NASIL OYNANIR) oyun içinden de açılır; SES ile yan yana durur (menü yüksekliği artmaz)
    this.mnGuide = this._button('REHBER', MN_W - 40, TOUCH.bar, () => this._menuGuide(), {
      name: 'menu-guide', depth: 93, size: 15, display: true,
    });
    this.mnStay = this._button('DEVAM ET', MN_W - 40, TOUCH.bar, () => this.closeMenu(), {
      name: 'menu-stay', depth: 93, size: 15, display: true, fill: COLOR.btnGood,
    });
    this.mnLeave = this._button('OYUNDAN AYRIL', MN_W - 40, TOUCH.bar, () => this._menuLeave(), {
      name: 'menu-leave', depth: 93, size: 15, display: true, fill: COLOR.btnDanger, danger: true,
    });
    this._setMenuVisible(false);
  }

  _setMenuVisible(v) {
    [this.mnDim, this.mnPanel, this.mnTitle].forEach((o) => o.setVisible(v));
    this.mnSound.setVisible(v && !!this.volPanel);
    this.mnGuide.setVisible(v);
    this.mnStay.setVisible(v);
    this.mnLeave.setVisible(v && this.world.phase === 'playing');
  }

  openMenu() {
    if (this.menuOpen || this.leaveOpen) return false;
    this.scene.cancelBuildDrag();
    this.scene.cancelBombTargeting();
    this._closeBuildMenu();
    this._closeBombMenu();
    this._closeEmoteMenu();
    if (this.volPanel) this.volPanel.setOpen(false);
    this.menuOpen = true;
    this._setMenuVisible(true);
    this._layoutMenu();
    return true;
  }

  closeMenu() {
    if (!this.menuOpen && !this.mnPanel.visible) return;
    this.menuOpen = false;
    this._setMenuVisible(false);
  }

  _menuSound() {
    this.closeMenu();
    if (this.volPanel) this.volPanel.setOpen(true);
  }

  _menuGuide() {
    this.closeMenu();
    this.openGuide();
  }

  /** NASIL OYNANIR penceresi (7 sayfa): MENÜ > REHBER ve eğitimin son "Komutan Brifingi" adımı. Maç arkada sürer. */
  openGuide() {
    if (!this.guide) this.guide = new ModalHost(this.scene, { audio: this.audio, depth: 100 });
    if (this.guide.isOpen) return;
    this.scene.cancelBuildDrag();
    this.scene.cancelBombTargeting();
    this._closeBuildMenu();
    this._closeBombMenu();
    this._closeEmoteMenu();
    this.guide.pages({ title: HOWTO_DOC.title, pages: HOWTO_DOC.pages });
  }

  get guideOpen() { return !!(this.guide && this.guide.isOpen); }

  _menuLeave() {
    this.closeMenu();
    this.openLeave();
  }

  _layoutMenu() {
    const w = this.w;
    const h = this.h;
    this._resizeRect(this.mnDim, w, h);
    const inMatch = this.world.phase === 'playing';
    const hasSound = !!this.volPanel;
    // başlık 46 + [SES | REHBER] 56 + 8 + [DEVAM] 56 + (AYRIL varsa 24 + 56) + 16
    let ph = 46 + TOUCH.bar + TOUCH.gap + TOUCH.bar + (inMatch ? MN_GAP_DANGER + TOUCH.bar : 0) + 16;
    ph = Math.min(ph, h - SAFE.top - SAFE.bottom - 8);
    const cxs = SAFE.left + (w - SAFE.left - SAFE.right) / 2;
    const x = Math.round(cxs - MN_W / 2);
    const y = Math.round(Math.max(SAFE.top + 4, SAFE.top + (h - SAFE.top - SAFE.bottom - ph) / 2));
    this._resizeRect(this.mnPanel, MN_W, ph);
    this.mnPanel.setPosition(x, y);
    this.mnTitle.setPosition(cxs, y + 12);
    let cy = y + 46;
    const half = Math.floor((MN_W - 48) / 2);
    if (hasSound) {
      this.mnSound.resize(half, TOUCH.bar);
      this.mnSound.setPos(x + 20, cy);
      this.mnGuide.resize(MN_W - 48 - half, TOUCH.bar);
      this.mnGuide.setPos(x + 28 + half, cy);
    } else {
      this.mnGuide.resize(MN_W - 40, TOUCH.bar);
      this.mnGuide.setPos(x + 20, cy);
    }
    cy += TOUCH.bar + TOUCH.gap;
    this.mnStay.setPos(x + 20, cy);
    cy += TOUCH.bar + MN_GAP_DANGER;
    this.mnLeave.setPos(x + 20, cy);
    this.mnLeave.setVisible(this.menuOpen && inMatch);
    this.mnSound.setVisible(this.menuOpen && hasSound);
    this.mnGuide.setVisible(this.menuOpen);
  }

  // -------------------------------------------------------------------
  // "FÜZE GELİYOR" UYARISI (kırmızı kenar parlaması + başlık)
  // -------------------------------------------------------------------
  _buildAlarm() {
    this.alarmGfx = this._reg(this.scene.add.graphics(), 50);
    this.alarmTxt = this._reg(
      this.scene.add.text(0, 0, ALERTS.missile, {
        fontFamily: FONT_DISPLAY,
        fontSize: `${fsd(22)}px`,
        fontStyle: displayWeight(),
        color: THEME_CSS.text,
        backgroundColor: THEME_CSS.redDeep,
        padding: { x: 16, y: 6 },
        resolution: RES,
        align: 'center',
      }),
      55
    );
    this.alarmTxt.setOrigin(0.5, 0).setVisible(false);
  }

  /** Bana yönelen füze var mı? Yoksa / bittiyse kenar parlamasını kapatır. */
  _refreshAlarm(time) {
    const w = this.world;
    const now = w.gameNow();
    for (const [id, arriveAt] of this.incoming) {
      if (arriveAt < now - 3000) this.incoming.delete(id); // kaçırılan olaylara karşı
    }
    const hit = time < this._hitUntil;
    const on = w.phase === 'playing' && (this.incoming.size > 0 || hit);

    if (!on) {
      if (this._alarmOn) {
        this._alarmOn = false;
        this.alarmGfx.clear();
        this.alarmTxt.setVisible(false);
      }
      return;
    }
    this._alarmOn = true;

    // Revizyon 61: 2 Hz yumuşak nabız (<= 3 Hz kuralı), kenar parlaması YOK. Hareketi azalt: sabit.
    const pulse = runtime.reduceMotion ? 1 : 0.5 + 0.5 * Math.sin((time / 1000) * Math.PI * 2 * ALARM_HZ);
    const g = this.alarmGfx;
    g.clear();
    if (hit) {
      // İsabet: ince, düz kırmızı çerçeve, 700 ms'de söner (tek seferlik; ekranın %20'sinden az)
      const k = Math.max(0, (this._hitUntil - time) / 700);
      g.lineStyle(6, 0xb02a2a, 0.85 * k);
      g.strokeRect(3, 3, this.w - 6, this.h - 6);
    }

    if (this.incoming.size > 0) {
      let soon = Infinity;
      for (const a of this.incoming.values()) soon = Math.min(soon, a);
      const sec = Math.max(0, Math.ceil((soon - now) / 1000));
      const multi = this.incoming.size > 1 ? ` x${this.incoming.size}` : '';
      const label = `${ALERTS.missile}${multi}  ${sec} sn`; // tek kaynak: tr.js ALERTS.missile (ünlemsiz)
      if (this.alarmTxt.text !== label) this.alarmTxt.setText(label);
      const show = sec <= ALARM_MAX_S; // en fazla 8 sn önceden
      this.alarmTxt.setVisible(show);
      this.alarmTxt.setAlpha(0.6 + 0.4 * pulse); // %100 -> %60
      this.alarmTxt.setScale(1);
      const y = TOP_H + 44 + (this.suddenBanner.visible ? 28 : 0) + (this.connBanner.visible ? 34 : 0) + (this.protBanner && this.protBanner.visible ? 28 : 0);
      this.alarmTxt.setPosition(this.w / 2, y);
    } else {
      this.alarmTxt.setVisible(false);
    }
  }

  // -------------------------------------------------------------------
  // SEÇİLİ KARO PANELİ
  // -------------------------------------------------------------------
  _buildSelectionPanel() {
    this.selPanel = this._panel(SEL_W, 100, 10);
    this.selCardG = this._reg(this.scene.add.graphics(), 10.4); // kart zemini (kozmetik)
    this._selCardItem = null;
    this.selBadge = this._reg(this.scene.add.graphics(), 11);
    this.selBadgeTxt = this._reg(makeEmblemGlyph(this.scene, '', 0, 0, 22, 0xffffff), 12); // yalnızca kozmetik amblem simgesi (B2b-1: vektör; alan adı eski kodla uyumlu)
    this.selBadgeIcon = this._icon('rank_0', 20, THEME.text, 12);                 // rütbe / kabile / bayrak ikonu
    this.selTroopsIc = this._icon('soldier', 14, THEME.green, 12);
    this.selTitle = this._text('', 15, THEME_CSS.text, true);
    this.selRank = this._text('', 11, THEME_CSS.textSoft, true);
    this.selFlagG = this._reg(this.scene.add.graphics(), 11);
    this.selTroops = this._text('', 13, THEME_CSS.text, true).setOrigin(0, 0.5);
    this.selLines = [this._text('', 12), this._text('', 12), this._text('', 10, PAL_CSS.dim)];
    this.selTags = this._text('', 12, THEME_CSS.redSoft, true);
    this.selActions = [null, null, null];
    // Revizyon 93: eskiden dinleyiciler silinip yenisi takılıyordu; bu da düğmenin ortak basış tepkisini (ses, titreşim, basılma
    // hareketi) de siliyordu: SALDIR / İTTİFAK TEKLİF ET'e basınca hiçbir tepki yoktu. Şimdi eylem, ortak düğmenin kendi geri çağrısıdır.
    this.selBtns = [0, 1, 2].map((i) => this._button('', SEL_BTN_W, SEL_BTN_H, () => {
      const a = this.selActions[i];
      if (a) a();
    }, { name: 'sel' }));
    this._selExtras = [this.selBadge, this.selBadgeTxt, this.selBadgeIcon, this.selTroopsIc, this.selRank, this.selFlagG, this.selTroops];
  }

  /** Oyuncu kartı: amblem/rütbe rozeti + rütbe + bayrak (yan yana, sabit konum). */
  _drawSelectionIdentity(o) {
    const w = this.world;
    const x = 10;
    const y = TOP_H + 8;
    const rank = w.ownerRank(o);
    const emblem = w.ownerCosmetic(o, 'emblem');
    const f = getFlag(w.ownerFlag(o));

    this.selBadge.clear();
    const bx = x + 26;
    const by = y + 28;
    setEmblemGlyph(this.selBadgeTxt, '');
    this.selBadgeIcon.setVisible(false);
    if (emblem) {
      // Kozmetik amblem (satın alınan simge: B2b-1'den beri mat vektör)
      drawEmblemBadge(this.selBadge, bx, by, 16, emblem.color, isPrestigeItem(emblem));
      setEmblemGlyph(this.selBadgeTxt, emblem.icon, emblemInk(emblem.color));
      this.selBadgeTxt.setPosition(bx, by);
    } else if (rank) {
      drawEmblemBadge(this.selBadge, bx, by, 16, rank.color);
      setIcon(this.selBadgeIcon, rank.icon, rank.color);
      this.selBadgeIcon.setPosition(bx, by).setVisible(true);
    } else {
      const info = w.ownerInfo(o);
      drawEmblemBadge(this.selBadge, bx, by, 16, THEME.textDim);
      setIcon(this.selBadgeIcon, info && info.isTribe ? 'tribe' : 'flag', THEME.textSoft);
      this.selBadgeIcon.setPosition(bx, by).setVisible(true);
    }
    this.selBadge.setVisible(true);

    const ttl = w.ownerCosmetic(o, 'title');
    if (rank) {
      this.selRank.setText(`${rank.label}${rank.ranked ? '  •  DERECELİ' : ''}${ttl ? `  ·  ${ttl.name}` : ''}`).setColor(rank.ranked ? cssColor(rank.color) : THEME_CSS.textSoft);
    } else {
      this.selRank.setText('Kabile');
      this.selRank.setColor(THEME_CSS.textSoft);
    }
    this.selRank.setPosition(x + 50, y + 29).setVisible(true);

    // Bayrak (sağ üst köşe)
    this.selFlagG.clear();
    if (f && f.spec) {
      const fx = x + SEL_W - 40;
      drawFlag(this.selFlagG, fx, y + 10, 28, 18, f.spec); // ülke dahil tüm bayraklar kodla çizilir
      this.selFlagG.lineStyle(1, THEME.line, 1);
      this.selFlagG.strokeRect(fx, y + 10, 28, 18);
      this.selFlagG.setVisible(true);
    }
  }

  // -------------------------------------------------------------------
  // SALDIRI YÜZDESİ BUTONLARI (%10 %25 %35 %50 %75)
  // -------------------------------------------------------------------
  _buildPercentBar() {
    this.pctIc = this._icon('target', 13, THEME.textDim, 12);
    this.pctLabel = this._text('GENİŞLEME • ASKER %', 10, PAL_CSS.dim, true);
    // Alt kontrol "dock"u: opak metal şerit
    this.dock = this._rect(10, DOCK_H, COLOR.panel, 1, 8, null);
    this.dock.setInteractive();
    this.dock.deco = plate(this.scene, this.dock, {
      style: 'panel',
      accent: PAL.steel,
      register: (g) => this._reg(g, 8.5),
    });
    this.pctBtns = HUD_PERCENTS.map((p) =>
      this._button(`%${p}`, TOUCH.bar, TOUCH.bar, () => { if (this._tutBlocks('pct')) return; this.setPercent(p); }, { size: 15, name: `pct${p}`, bar: true })
    );
    // GERİ ÇEK: yalnızca saldırı varken görünür; çubuğun ORTASINDA, iki yanından en az 16 px uzakta (kazara basılmasın)
    this.attackChip = this._button('GERİ ÇEK', 96, TOUCH.bar, () => this._retreatTap(), {
      fill: COLOR.btnDanger,
      size: 13,
      display: true,
      name: 'retreat',
      bar: true,
      danger: true,
    });
    this.bombToggle = this._button('BOMBA AT', 72, 72, () => { if (this._tutBlocks('bomb')) return; this._toggleBombMenu(); }, {
      fill: COLOR.btnDanger,
      size: 11,
      iconId: 'bomb_nuke',
      display: true,
      name: 'bomb',
      bar: true,
    });
    // İNŞA: sağ alt köşe (sağ başparmak). Dokununca ortada büyük bina menüsü açılır.
    this.buildBtn = this._button('İNŞA', 72, 72, () => { if (this._tutBlocks('build')) return; this._toggleBuildMenu(); }, {
      fill: COLOR.btnGood,
      size: 11,
      iconId: 'b_factory',
      display: true,
      name: 'build',
      bar: true,
    });
    // Bomba bekleme süresi çubuğu (BOMBA AT düğmesinin alt kenarına biner) + havadaki füze sayacı
    this.bombCdBar = this._bar(96, 5, THEME.orange, 14);
    this.bombFlightTxt = this._text('', 11, THEME_CSS.goldSoft, true, 14);
    // Taktiksel Gösterge: seçili hedef + seçili yüzdeye göre Kolay / Dengeli / Riskli
    this.tacticTxt = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(12)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: TACTIC.info.css,
        padding: { x: 8, y: 2 },
        resolution: RES,
      }),
      13
    ).setOrigin(1, 0);
    this._refreshPercentButtons();
  }

  /**
   * Taktiksel Gösterge (TAHMİN): gönderilecek asker / hedefin toplam askeri.
   * Bu oran, saldırının hedefin toprağının ne kadarını alabileceğini verir
   * (karo kaybı = savunan yoğunluğu). Savunma Karakolu menzili x3, yüksek
   * plato x1.4, [HAİN] hedef /2 olarak hesaba katılır.
   */
  _computeTactic() {
    const w = this.world;
    const map = w.map;
    const t = this.selTile;
    const o = t === null ? OWNER.NONE : map.owner[t];
    // Rakip / kabile saldırısında yüzde seçilmez: evdeki askerin %75'i gider. Boş toprakta seçili yüzde geçerli.
    // Sahipsiz toprakta (Revizyon 41) düğme KARE paketi seçer: gösterge paket + asker bedelidir.
    const pctUsed = t !== null && !w.isMine(o) ? w.attackPercentFor(o, this.selectedPercent) : this.selectedPercent;
    const plan = w.expansionPlan(this.selectedPercent);
    const neutralSel = t === null || o === OWNER.NONE;
    const committed = neutralSel ? plan.spend : Math.floor((w.getDisplayTroops() * pctUsed) / 100);
    const power = neutralSel ? `${plan.tiles} karo • ~${formatNumber(plan.spend)} asker` : `${formatNumber(committed)} asker`;
    if (t === null || w.phase !== 'playing') return { ...TACTIC.info, text: neutralSel ? `PAKET: ${power}` : `GÜÇ: ${power}` };

    if (w.isMine(o)) return { ...TACTIC.info, text: `GÜÇ: ${formatNumber(Math.floor((w.getDisplayTroops() * pctUsed) / 100))} asker` };
    if (committed < COMBAT_CONFIG.minAttackTroops) {
      return { ...TACTIC.risky, text: `YETERSİZ ASKER (${power})` };
    }
    if (w.isRuin(t)) return { ...TACTIC.risky, text: 'HARABE • alınamaz' };
    if (o === OWNER.NONE) return { ...TACTIC.easy, text: `KOLAY • sahipsiz • ${power}` };

    let mult = 1;
    if (w.isTraitor(o)) mult *= 0.5;
    if (map.terrain[t] === 2) mult *= COMBAT_CONFIG.highlandLossMultiplier;
    mult *= defensePostMultiplierAt(map, t, o); // menzildeki karakol (3x; yığındaki karakol sayısı etkiyi artırmaz)
    // Gereken asker ~ hedefin askeri x saldıran kayıp faktörü; kabilede karo başı maliyet tavanlıdır (Combat.js)
    let need = w.ownerTroops(o) * mult * COMBAT_CONFIG.attackerLossFactor;
    if (isTribeOwner(o)) need = Math.min(need, map.tileCount[o] * COMBAT_CONFIG.tribeTileCostCap * mult);
    const ratio = committed / Math.max(1, need);
    const pct = Math.min(999, Math.round(ratio * 100));
    const level = ratio >= 1.2 ? TACTIC.easy : ratio >= 0.5 ? TACTIC.balanced : TACTIC.risky;
    return { ...level, text: `${level.label} • hedefin ~%${pct}'i` };
  }

  _refreshTactic() {
    if (!this.tacticTxt) return;
    const tac = this._computeTactic();
    if (this.tacticTxt.text !== tac.text) this.tacticTxt.setText(tac.text);
    if (this._tacticCss !== tac.css) {
      this._tacticCss = tac.css;
      this.tacticTxt.setBackgroundColor(tac.css);
    }
    const fill = tac.fill ?? null;
    if (fill !== this._tacticFill) {
      this._tacticFill = fill;
      this._refreshPercentButtons();
    }
  }

  setPercent(p) {
    this.selectedPercent = p;
    this._refreshPercentButtons();
    this._refreshSelection();
    this._refreshTactic();
  }

  /** Düğme etiketleri: paketin asker payı (%). Değer değişince yazılır (her karede setText yok). */
  _refreshPctLabels() {
    const w = this.world;
    const labels = HUD_PERCENTS.map((p) => `%${w.expansionPercent(p)}`);
    const key = labels.join('|');
    if (key === this._pctKey) return;
    this._pctKey = key;
    labels.forEach((l, i) => this.pctBtns[i].setLabel(l));
  }

  _refreshPercentButtons() {
    HUD_PERCENTS.forEach((p, i) => {
      this.pctBtns[i].setFill(
        p === this.selectedPercent ? (this._tacticFill ?? COLOR.btnActive) : COLOR.btn
      );
    });
  }

  // -------------------------------------------------------------------
  // İNŞA MENÜSÜ + YER SEÇME (Revizyon 39)
  //   Alt şeritte 6 küçük kart yerine TEK "İNŞA" düğmesi (sağ alt köşe, sağ başparmak). Dokununca ekranın ortasında
  //   3x2 büyük kart menüsü açılır; bir bina seçilince menü kapanır, haritada yer seçilir (dokun, gerekirse haritayı
  //   kaydır, tekrar dokun) ve İNŞA ET / İPTAL düğmeleriyle onaylanır. Parmak binayı örtmez, yanlış yere bırakma olmaz.
  // -------------------------------------------------------------------
  _buildBuildMenu() {
    this.buildMenuOpen = false;
    this.placing = null; // { id }: yer seçme modu
    this.bmDim = this._rect(this.w, this.h, COLOR.dim, 0.62, 87);
    this.bmDim.setInteractive();
    this.bmDim.on('pointerdown', () => this._closeBuildMenu());
    this.bmPanel = this._panel(400, 200, 88, PAL.gold);
    this.bmTitle = this._title('İNŞA ET', 18, THEME_CSS.text, 90).setOrigin(0, 0);
    this.bmHint = this._text('Bir bina seç, sonra haritada yerini seç', 11, PAL_CSS.dim, false, 90).setOrigin(1, 0);
    // Revizyon 48: inşa menüsünde elindeki ALTIN her zaman görünür (kart fiyatlarıyla yan yana kıyaslanır)
    this.bmGold = this._text('', 15, PAL_CSS.gold, true, 90).setOrigin(0, 0);
    this.bmClose = this._button('X', 48, 48, () => this._closeBuildMenu(), {
      depth: 90,
      fill: COLOR.btnDanger,
      size: 16,
      name: 'build-close',
    });
    this.bmCards = [...BUILDING_IDS, 'WARSHIP'].map((id) => this._makeBuildCard(id));

    // Yer seçme sırasında üstte durum bandı (ad, fiyat, geçerlilik) ve altta İNŞA ET / İPTAL
    this.dgBanner = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(13)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: THEME_CSS.card,
        padding: { x: 10, y: 5 },
        resolution: RES,
        align: 'center',
      }),
      86
    ).setOrigin(0.5, 0);
    this.plConfirm = this._button('İNŞA ET', 150, TOUCH.bar, () => this.scene.confirmBuildPlace(), {
      name: 'place-confirm',
      depth: 36,
      fill: COLOR.btnGood,
      size: 16,
      display: true,
    });
    this.plCancel = this._button('VAZGEÇ', 110, TOUCH.bar, () => this.scene.cancelBuildDrag(), {
      name: 'place-cancel',
      depth: 36,
      fill: COLOR.btn,
      size: 14,
      display: true,
    });
    this.dgBanner.setVisible(false);
    this.plConfirm.setVisible(false);
    this.plCancel.setVisible(false);
    this._setBuildMenuVisible(false);
  }

  /** Oyuncunun rengi (bina / gemi görsellerinde sahip vurgusu). */
  _myAccent() {
    const w = this.world;
    const me = w && w.youOwner;
    const rgb = w && w.ownerRGB;
    return me && rgb ? (rgb[me * 3] << 16) | (rgb[me * 3 + 1] << 8) | rgb[me * 3 + 2] : 0xc9a24a;
  }

  /** İNŞA kartı görseli: { key, w, h } (ekran px) ya da doku üretilemezse null. Doku önbellekten gelir. */
  _cardArtKey(id) {
    const accent = this._myAccent();
    if (id === 'WARSHIP') {
      const key = ensureShipArt(this.scene, 'WARSHIP', { kind: 'plain', hull: null, accent });
      return key ? { key, w: 38, h: Math.round((38 * SHIP_TEX_H) / SHIP_TEX_W) } : null;
    }
    const key = ensureBuildingArt(this.scene, id, BUILDING_SIZE[id] || 2, accent);
    return key ? { key, w: 36, h: 36 } : null;
  }

  /** Menü açılırken: sahip rengine bağlı görseller (Şehir, Karakol, Gemi) oyuncunun rengine güncellenir. */
  _refreshCardArt() {
    if (!this.bmCards) return;
    for (const c of this.bmCards) {
      if (!c.icon || !c.icon._artId) continue;
      const art = this._cardArtKey(c.id);
      if (art && c.icon._key !== art.key) {
        c.icon.setTexture(art.key);
        c.icon._key = art.key;
      }
    }
  }

  _makeBuildCard(id) {
    const def = id === 'WARSHIP' ? WARSHIP_DEF : BUILDINGS[id];
    const bg = this._rect(BM_CARD_W, BM_CARD_H, COLOR.card, 1, 89, null);
    bg.setInteractive({ useHandCursor: true });
    plate(this.scene, bg, {
      style: 'btn',
      accent: def.color,
      register: (g) => this._reg(g, 89.5),
    });
    // İkonun arkasında mat, köşeli ikon plakası (parlama yok)
    const glow = this._reg(this.scene.add.rectangle(0, 0, 40, 40, THEME.panel, 1).setOrigin(0.5), 89.2);
    glow.setStrokeStyle(1, THEME.line, 1);
    // Revizyon 44: kart görseli, haritadaki BİTMİŞ binanın / geminin AYNI 2.5D çizimidir (düz ikon değil); doku yoksa düz ikon yedek
    const art = this._cardArtKey(id);
    let icon;
    if (art) {
      icon = this._reg(this.scene.add.image(0, 0, art.key), 90);
      icon.setDisplaySize(art.w, art.h);
      icon._artId = id;
    } else {
      icon = this._icon(def.icon, 30, def.color, 90);
    }
    const name = this._text(def.name, 14, THEME_CSS.text, true, 90).setOrigin(0, 0.5);
    const cost = this._text(formatNumber(def.goldCost), 15, PAL_CSS.gold, true, 90).setOrigin(0, 0.5);
    const size = this._text('', 11, PAL_CSS.danger, false, 90).setOrigin(0, 0.5); // Revizyon 93: açıklama yok; yalnızca "-9K eksik"
    const time = this._text('', 11, PAL_CSS.dim, false, 90).setOrigin(1, 0.5); // inşa süresi: fiyat satırının sağında
    const card = {
      id, bg, icon, name, cost, size, glow, time, lack: 0, affordable: true, w: BM_CARD_W, h: BM_CARD_H,
      setPos: (x, y, cw = BM_CARD_W, ch = BM_CARD_H) => {
        card.w = cw;
        card.h = ch;
        bg.setPosition(x, y);
        this._resizeRect(bg, cw, ch);
        glow.setPosition(x + 10 + 20, y + ch / 2);
        icon.setPosition(x + 10 + 20, y + ch / 2);
        const tx = x + 58;
        name.setScale(1);
        if (name.width > cw - 64) name.setScale((cw - 64) / name.width);
        card._x = tx; card._y = y;
        card.lay();
        time.setPosition(x + cw - 8, y + Math.round(ch * 0.53));
      },
      /** Ad + ücret; eksik varsa altında "-9K eksik" (yoksa ad / ücret kartın ortasına yayılır). */
      lay: () => {
        if (card._x === undefined) return;
        const lack = card.lack > 0;
        name.setPosition(card._x, card._y + Math.round(card.h * (lack ? 0.27 : 0.33)));
        cost.setPosition(card._x, card._y + Math.round(card.h * (lack ? 0.53 : 0.68)));
        size.setPosition(card._x, card._y + Math.round(card.h * 0.78));
      },
      /** Altın yetmiyorsa "-N eksik" (kırmızı); yetiyorsa bina özeti. */
      setLack: (n) => {
        if (card.lack === n) return;
        card.lack = n;
        size.setText(n > 0 ? `-${shortGold(n)} eksik` : '');
        size.setColor(PAL_CSS.danger);
        card.lay();
      },
      setVisible: (v) => {
        bg.setVisible(v); glow.setVisible(v); icon.setVisible(v);
        name.setVisible(v); cost.setVisible(v); size.setVisible(v); time.setVisible(false); // süre yazısı kaldırıldı (R93)
      },
      setAffordable: (v) => {
        card.affordable = v;
        bg.setAlpha(v ? 1 : 0.6);
        glow.setAlpha(v ? 1 : 0.5);
        icon.setAlpha(v ? 1 : 0.55);
        cost.setColor(v ? PAL_CSS.gold : PAL_CSS.danger);
      },
    };
    bg.on('pointerdown', () => {
      if (this.audio) this.audio.play('click');
      Haptics.impact('light', 40);
      this._pickBuilding(id);
    });
    this._trackTouch(`card-${id}`, () => ({ x: bg.x, y: bg.y, w: card.w, h: card.h }), () => bg.visible, false);
    return card;
  }

  _setBuildMenuVisible(v) {
    [this.bmDim, this.bmPanel, this.bmTitle, this.bmHint, this.bmGold].forEach((o) => o.setVisible(v));
    this.bmClose.setVisible(v);
    this.bmCards.forEach((c) => c.setVisible(v));
  }

  _layoutBuildMenu() {
    const w = this.w;
    const h = this.h;
    this._resizeRect(this.bmDim, w, h);
    BM_COLS = this.bmCards.length > 6 ? 4 : 3;
    const rows = Math.ceil(this.bmCards.length / BM_COLS);
    const maxW = w - SAFE.left - SAFE.right - 16;
    const maxH = h - SAFE.top - SAFE.bottom - 8;
    BM_W = Math.min(560, maxW);
    BM_CARD_W = Math.floor((BM_W - 2 * BM_PAD - (BM_COLS - 1) * BM_GAP) / BM_COLS);
    // yükseklik: başlık + satırlar; dar ekranda kart yüksekliği azalır ama dokunma alanı en az 48 kalır
    const room = maxH - BM_HEAD - 2 * BM_PAD;
    BM_CARD_H = Math.max(TOUCH.min, Math.min(88, Math.floor((room - (rows - 1) * BM_GAP) / rows)));
    BM_H = BM_HEAD + BM_PAD + rows * BM_CARD_H + (rows - 1) * BM_GAP + BM_PAD;
    const x = Math.round(SAFE.left + (w - SAFE.left - SAFE.right - BM_W) / 2);
    const y = Math.round(Math.max(SAFE.top + 4, SAFE.top + (h - SAFE.top - SAFE.bottom - BM_H) / 2));
    this._resizeRect(this.bmPanel, BM_W, BM_H);
    this.bmPanel.setPosition(x, y);
    this.bmTitle.setPosition(x + BM_PAD + 4, y + 12);
    this.bmClose.setPos(x + BM_W - 48 - 4, y + 2);
    this.bmGold.setPosition(x + BM_PAD + 4 + this.bmTitle.width + 14, y + 14);
    // ipucu başlık + altın satırına sığmıyorsa ikinci satıra (sol hizalı) iner
    const goldRight = this.bmGold.x + 100; // "ALTIN 999.9K" en geniş hâli ~100 px
    if (goldRight + 10 + this.bmHint.width > x + BM_W - 48 - 12) {
      this.bmHint.setOrigin(0, 0).setPosition(x + BM_PAD + 4, y + 38);
    } else {
      this.bmHint.setOrigin(1, 0).setPosition(x + BM_W - 48 - 12, y + 16);
    }
    this.bmCards.forEach((c, i) => {
      const cx = x + BM_PAD + (i % BM_COLS) * (BM_CARD_W + BM_GAP);
      const cy = y + BM_HEAD + Math.floor(i / BM_COLS) * (BM_CARD_H + BM_GAP);
      c.setPos(cx, cy, BM_CARD_W, BM_CARD_H);
    });
  }

  /** Eğitim kilidi bu denetimi kapatıyor mu? (kapatıyorsa kısa uyarı verir) */
  _tutBlocks(name) {
    if (!this.tutLock || this.tutLock.has(name)) return false;
    this._toast('Şimdi yalnızca parlayan hedef açık. Atlamak için ATLA\'ya bas.', 'warn');
    return true;
  }

  /** Eğitim kilidindeki düğmeler: [ad, düğme] (soluk görünüm eğitimce çizilir). */
  tutControls() {
    return [...this.pctBtns.map((b) => ['pct', b]), ['build', this.buildBtn], ['bomb', this.bombToggle], ['emote', this.emoteBtn]];
  }

  _toggleBuildMenu() {
    if (this.buildMenuOpen) {
      this._closeBuildMenu();
      return;
    }
    if (this.world.phase !== 'playing' || this.world.eliminated) return;
    this.scene.cancelBuildDrag(); // yer seçerken İNŞA'ya basmak = seçimi bırak, menüyü aç
    this._closeBombMenu();
    this._closeEmoteMenu();
    this.scene.cancelBombTargeting();
    if (this.volPanel) this.volPanel.setOpen(false);
    this.buildMenuOpen = true;
    this._layoutBuildMenu();
    this._setBuildMenuVisible(true);
    this._refreshCardArt();
    this._refreshBuildStrip(true);
    this._syncHomeButton();
    this._popIn(this._buildMenuObjs());
  }

  _buildMenuObjs() {
    const o = [this.bmDim, this.bmPanel, this.bmTitle, this.bmHint, this.bmGold, this.bmClose.bg, this.bmClose.txt];
    for (const c of this.bmCards) o.push(c.bg, c.glow, c.icon, c.name, c.cost, c.size, c.time);
    return o;
  }

  _bombMenuObjs() {
    const o = [this.bbPanel, this.bbTitle, this.bbLegend, this.bbClose.bg, this.bbClose.txt];
    for (const r of this.bbRows) {
      o.push(r.stripe, r.plate, r.icon, r.name, r.cdTxt, r.cdBar.bg, r.cdBar.fg, r.samTxt, r.samBar.bg, r.samBar.fg, r.gold.bg, r.gold.txt, r.tok.bg, r.tok.txt);
    }
    return o;
  }

  /** Menü açılışı: 120 ms yumuşak belirme (Hareketi azalt açıksa anlık). */
  _popIn(objs) {
    if (runtime.reduceMotion) return;
    const tw = this.scene.tweens;
    if (!tw || typeof tw.addCounter !== 'function') return;
    const base = objs.map((x) => (typeof x.alpha === 'number' ? x.alpha : 1));
    objs.forEach((x) => x.setAlpha(0));
    const apply = (p) => objs.forEach((x, i) => x.setAlpha(base[i] * p));
    tw.addCounter({ from: 0, to: 1, duration: MENU_POP_MS, onUpdate: (t) => apply(t.getValue()), onComplete: () => apply(1) });
  }

  /** Menüyü kapatır; yer seçme (hayalet) varsa onu da iptal eder. */
  _closeBuildMenu() {
    const was = this.buildMenuOpen;
    this.buildMenuOpen = false;
    if (was || this.bmPanel.visible) this._setBuildMenuVisible(false);
    if (this.placing) this.scene.cancelBuildDrag();
    this._syncHomeButton();
  }

  /** Karta dokunuldu: altın yetmiyorsa menü açık kalır ve uyarı verir; yetiyorsa yer seçme başlar. */
  /** Eğitim kilidi bu binaya izin veriyor mu? (kilit yoksa her zaman evet) */
  _lockAllows(id) {
    return !this.buildLock || this.buildLock.allow === id;
  }

  _pickBuilding(id) {
    const w = this.world;
    if (w.phase !== 'playing' || w.eliminated) return;
    if (this.buildLock && this.buildLock.allow !== id) {
      this._toast(this.buildLock.allow ? `Şimdi yalnızca ${this.buildLock.allow === 'WARSHIP' ? 'Savaş Gemisi' : BUILDINGS[this.buildLock.allow].name} kuruluyor.` : 'Önce görevi tamamla, sonra yeni bina kur.', 'warn');
      return;
    }
    if (id === 'WARSHIP') { // Revizyon 41: savaş gemisi İNŞA menüsünde; limana yakın denizde yer seçilir
      const st = w.warshipBuildState();
      if (!st.ok) {
        this._toast(st.reason === 'no_port' ? 'Savaş gemisi için önce bitmiş bir Liman gerekir.'
          : st.reason === 'too_many_warships' ? 'Savaş gemisi sınırına ulaşıldı.'
          : 'Bitmiş her limanın zaten savaş gemisi var.', 'warn');
        return;
      }
      if (w.stats.gold < st.cost) {
        this._toast(`Savaş gemisi için ${formatNumber(st.cost)} altın gerekir (${formatNumber(st.cost - w.stats.gold)} eksik).`, 'warn');
        return;
      }
      this._closeBuildMenu();
      this.scene.beginWarshipPlace();
      return;
    }
    const price = w.buildingCostNow(id);
    if (w.stats.gold < price) {
      this._toast(`${BUILDINGS[id].name} için ${formatNumber(price)} altın gerekir (${formatNumber(price - w.stats.gold)} eksik).`, 'warn');
      return;
    }
    this._closeBuildMenu();
    this.scene.beginBuildPlace(id);
  }

  _buildStatus(d) {
    let txt;
    let bg = THEME_CSS.card;
    if (d.id === 'WARSHIP') {
      const name = WARSHIP_DEF.name;
      if (d.tile === null || d.tile === undefined) return { txt: `${name}  •  limanının yakınındaki denize dokun`, bg };
      if (d.valid) return { txt: `${name}  •  uygun yer (${formatNumber(WARSHIP_DEF.goldCost)}, gümrük menzili 10 karo)`, bg: THEME_CSS.greenDeep };
      return { txt: `${name}  •  ${DRAG_HINT[d.reason] || 'buraya konamaz'}`, bg: THEME_CSS.redDeep };
    }
    const name = BUILDINGS[d.id].name;
    if (d.tile === null || d.tile === undefined) {
      txt = `${name}  •  haritaya dokunarak yerini seç`;
    } else if (d.valid) {
      // süre: taban x (1 + %10 x aynı türden mevcut bina), en çok 25 sn (inşa sistemi, Revizyon 29)
      const secs = Math.max(1, Math.round(buildTimeMs(d.id, this.world.youOwner ? this.world.map.countBuildings(this.world.youOwner, d.id) : 0) * (this.world.tutorialMatch ? TUTORIAL.buildScale : 1) / 1000));
      const rg = d.id === 'SAM' ? `  •  koruma ${COMBAT_CONFIG.bombs.samRange} karo` : d.id === 'DEFENSE_POST' ? `  •  koruma ${COMBAT_CONFIG.defensePost.range} karo` : '';
      txt = d.stacked
        ? `${name}  •  YIĞINA EKLE x${d.count} (${formatNumber(this.world.buildingCostNow(d.id))}, ${secs} sn)${rg}`
        : `${name}  •  uygun yer (${formatNumber(this.world.buildingCostNow(d.id))}, ${secs} sn)${rg}`;
      bg = THEME_CSS.greenDeep;
    } else {
      txt = `${name}  •  ${DRAG_HINT[d.reason] || 'buraya kurulamaz'}`;
      bg = THEME_CSS.redDeep;
    }
    return { txt, bg };
  }

  /** Sahne, yer seçme modunu başlattı. */
  beginPlace(id) {
    this.placing = { id };
    this._refreshPlacing();
    this._syncHomeButton();
  }

  /** Sahne, sürükleme / yer seçme durumunu her değişiklikte bildirir. */
  updateBuildDrag(d) {
    if (!this.placing) return;
    const st = this._buildStatus(d);
    if (this.dgBanner.text !== st.txt) this.dgBanner.setText(st.txt);
    if (this._dgBg !== st.bg) { this._dgBg = st.bg; this.dgBanner.setBackgroundColor(st.bg); }
    this.dgBanner.setColor(d.overUi ? THEME_CSS.textDim : THEME_CSS.text);
    this.dgBanner.setPosition(this.w / 2, TOP_H + 8);
    this.plConfirm.setEnabled(!!d.valid);
  }

  /** Yer seçme / sürükleme bitti (onaylandı ya da iptal). sent: inşa isteği gönderildi mi? */
  endBuildDrag() {
    this.placing = null;
    this.dgBanner.setVisible(false);
    this.plConfirm.setVisible(false);
    this.plCancel.setVisible(false);
    this._syncHomeButton();
  }

  /** Yer seçme araçları yalnızca maçta ve yer seçilirken görünür. */
  _refreshPlacing() {
    const show = !!this.placing && this.world.phase === 'playing' && !this.world.eliminated;
    if (this.dgBanner.visible !== show) this.dgBanner.setVisible(show);
    if (this.plConfirm.bg.visible !== show) this.plConfirm.setVisible(show);
    if (this.plCancel.bg.visible !== show) this.plCancel.setVisible(show);
    if (!show && this.placing && (this.world.phase !== 'playing' || this.world.eliminated)) this.scene.cancelBuildDrag();
  }

  /** Haritanın görünür bölgesi (üst çubuk altı, alt çubuk üstü): hayalet başlangıç konumu ve tutorial okları için. */
  mapTop() { return TOP_H + 6; }
  mapBottom() { return this.h - DOCK_H - 6; }

  /** Haritayı bloklayan arayüz alanı mı? (üst çubuk, alt çubuk, açık pencereler) */
  blocksMap(x, y) {
    if (this.leaveOpen || this.menuOpen || this.buildMenuOpen || this.guideOpen || this.mapOpen) return true;
    if (this.scene.tutorial && this.scene.tutorial.cardOpen) return true; // Revizyon 47: eğitim bitiş kartı
    if (y < TOP_H) return true;
    if (y > this.h - DOCK_H) return true;
    const b = this._emBox;
    if (this.emoteMenuOpen && b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    return false;
  }

  _setBuildStripVisible(v) {
    // geriye uyum: şerit kalktı; yalnızca İNŞA düğmesinin görünürlüğü
    this.buildBtn.setVisible(v);
  }

  /** Menü açıkken kartlar: sıradaki (güncel) fiyat + altın yetiyor mu. */
  _refreshBuildStrip(force = false) {
    if (!this.buildMenuOpen && !force) return;
    if (this.world.phase !== 'playing' || this.world.eliminated) return;
    const gold = this.world.stats.gold;
    this._setCached('bmGold', this.bmGold, `ALTIN ${formatNumber(Math.floor(this.world.getDisplayGold()))}`);
    this.bmCards.forEach((c) => {
      if (c.id === 'WARSHIP') { // sabit fiyat; liman yoksa / hak bittiyse soluk
        const st = this.world.warshipBuildState();
        const wl = formatNumber(st.cost);
        if (c._priceLabel !== wl) { c._priceLabel = wl; c.cost.setText(wl); }
        c.setAffordable(st.ok && gold >= st.cost && this._lockAllows('WARSHIP'));
        c.setLack(st.ok ? Math.max(0, st.cost - gold) : 0);
        return;
      }
      // Bina fiyat merdiveni: kart, sıradaki (güncel) fiyatı gösterir
      const price = this.world.buildingCostNow(c.id);
      const label = formatNumber(price);
      if (c._priceLabel !== label) {
        c._priceLabel = label;
        c.cost.setText(label);
      }
      c.setAffordable(gold >= price && this._lockAllows(c.id));
      c.setLack(Math.max(0, price - gold));
    });
  }

  /** Bir sonraki binanın inşa süresi (sn): taban x (1 + %10 x aynı türden mevcut bina), eğitimde ölçekli. */
  _buildSecs(id) {
    const w = this.world;
    const have = w.youOwner ? w.map.countBuildings(w.youOwner, id) : 0;
    return Math.max(1, Math.round(buildTimeMs(id, have) * (w.tutorialMatch ? TUTORIAL.buildScale : 1) / 1000));
  }

  // -------------------------------------------------------------------
  // BOMBA MENÜSÜ + HEDEFLEME
  // -------------------------------------------------------------------
  _buildBombMenu() {
    this.bbPanel = this._panel(BB_W, BB_H, 20, PAL.danger);
    this.bbTitle = this._title('BOMBA AT', 15, PAL_CSS.danger, 22);
    this.bbLegend = this._text('sol çubuk: bekleme  •  sağ çubuk: SAM engelleme', 10, PAL_CSS.dim, false, 22).setOrigin(0, 0.5);
    this.bbClose = this._button('X', 48, 48, () => this._closeBombMenu(), {
      depth: 22,
      fill: COLOR.btnDanger,
      size: 14,
      name: 'bomb-close',
    });
    // Her bomba bir SÜTUN: renk şeridi + ikon plakası + ad, altında ALTIN ve JETON düğmeleri (Napalm kırmızı,
    // Kimyasal yeşil, Nükleer sarı, Hidrojen mor). Sütunlar yan yana: dar ekranda yükseklik tasarrufu + büyük düğmeler.
    this.bbRows = BOMB_IDS.map((id) => {
      const st = BOMB_ICON[id];
      const iconPlate = this._rect(28, 28, THEME.panel, 1, 22, st.color);
      return {
        id,
        stripe: this._rect(BB_COL_W, 3, st.color, 1, 22),
        plate: iconPlate,
        icon: this._icon(st.icon, 21, st.color, 23),
        name: this._text(BOMBS[id].name, 12, st.soft, true, 22).setOrigin(0, 0.5),
        // Revizyon 60: BEKLEME ve SAM engelleme şansı mini çubukları (kart başına iki çubuk)
        cdTxt: this._text(`${Math.round(COMBAT_CONFIG.bombs.types[id].cooldownMs / 1000)} sn`, 9, PAL_CSS.dim, true, 22).setOrigin(0, 0),
        cdBar: this._bar(BB_COL_W / 2 - 4, 4, THEME.orange, 22),
        samTxt: this._text(`SAM %${Math.round(COMBAT_CONFIG.bombs.types[id].interceptChance * 100)}`, 9, PAL_CSS.dim, true, 22).setOrigin(0, 0),
        samBar: this._bar(BB_COL_W / 2 - 4, 4, THEME.ice, 22),
        gold: this._button(`${shortGold(BOMBS[id].goldCost)} ALTIN`, BB_COL_W, BB_BTN_H, () => this._pickBomb(id, 'gold'), {
          depth: 22,
          size: 11,
          accent: st.color,
          name: `bomb-${id}-gold`,
        }),
        tok: this._button(`${BOMBS[id].tokenCost} JETON`, BB_COL_W, BB_BTN_H, () => this._pickBomb(id, 'tokens'), {
          depth: 22,
          size: 11,
          fill: THEME.iceDeep,
          accent: st.color,
          name: `bomb-${id}-tok`,
        }),
      };
    });
    this._setBombMenuVisible(false);
  }

  /**
   * Yüzen düğmeler (ÜSSÜM sağ üstte, İŞARET sağ kenarda): yalnızca maçta, elenmemişken ve hiçbir menü / pencere /
   * yer seçme açık değilken görünür (menünün altında kalıp yanlış basılmasın).
   */
  _syncHomeButton() {
    if (!this.homeBtn) return;
    const w = this.world;
    const playing = !!w && w.phase === 'playing' && !w.eliminated;
    const clear = !this.bombMenuOpen && !this.emoteMenuOpen && !this.buildMenuOpen && !this.menuOpen && !this.leaveOpen && !this.placing && !this.mapOpen;
    const v = playing && clear;
    this.homeBtn.setVisible(v);
    this.homeIc.setVisible(v);
    this.mapBtn.setVisible(v);
    this.mapIc.setVisible(v);
    // Revizyon 93: tepki listesi açıkken TEPKİ düğmesi KAPAT olarak görünür kalır (eskiden gizlenip kapatma yolu kalmıyordu)
    const vEm = playing && (clear || (this.emoteMenuOpen && !this.bombMenuOpen && !this.buildMenuOpen && !this.menuOpen && !this.leaveOpen && !this.placing && !this.mapOpen));
    this.emoteBtn.setVisible(vEm);
    this.emoteIc.setVisible(vEm);
  }

  _setBombMenuVisible(v) {
    this.bbPanel.setVisible(v);
    this.bbTitle.setVisible(v);
    this.bbLegend.setVisible(v);
    this.bbClose.setVisible(v);
    for (const r of this.bbRows) {
      r.cdTxt.setVisible(v); r.cdBar.setVisible(v); r.samTxt.setVisible(v); r.samBar.setVisible(v);
      r.stripe.setVisible(v);
      r.plate.setVisible(v);
      r.icon.setVisible(v);
      r.name.setVisible(v);
      r.gold.setVisible(v);
      r.tok.setVisible(v);
    }
    this._syncHomeButton();
  }

  _toggleBombMenu() {
    if (this.bombMenuOpen) {
      this._closeBombMenu();
      return;
    }
    if (!this.world.hasSilo()) {
      this._toast('Bomba atmak için önce bir Füze Silosu inşa edin.', 'warn');
      return;
    }
    const block = this.world.bombBlockReason();
    if (block === 'cooldown') {
      this._toast(`Bomba ${Math.ceil(this.world.bombCooldownLeftMs() / 1000)} sn sonra hazır.`, 'warn');
      return;
    }
    if (block === 'max_in_flight') {
      this._toast(`Aynı anda en fazla ${COMBAT_CONFIG.bombs.maxInFlight} füze havada olabilir.`, 'warn');
      return;
    }
    this._closeBuildMenu();
    this._closeEmoteMenu();
    this.scene.cancelBombTargeting();
    this.bombMenuOpen = true;
    this._setBombMenuVisible(true);
    this._refreshBombMenu();
    this._popIn(this._bombMenuObjs());
  }

  _closeBombMenu() {
    this.bombMenuOpen = false;
    this._setBombMenuVisible(false);
  }

  _pickBomb(id, payWith) {
    const w = this.world;
    const b = BOMBS[id];
    if (payWith === 'tokens' ? w.profile.tokens < b.tokenCost : w.stats.gold < b.goldCost) {
      // kart dokunulabilir kalır: menü açık, kaç eksik olduğunu söyle
      this._toast(payWith === 'tokens'
        ? `${b.name} için ${b.tokenCost} Jeton gerekir (${b.tokenCost - w.profile.tokens} eksik).`
        : `${b.name} için ${formatNumber(b.goldCost)} altın gerekir (${formatNumber(b.goldCost - w.stats.gold)} eksik).`, 'warn');
      const row = this.bbRows.find((r) => r.id === id);
      this.denyFx(payWith === 'tokens' ? 'token' : 'gold', payWith === 'tokens' ? b.tokenCost - w.profile.tokens : b.goldCost - w.stats.gold, row ? (payWith === 'tokens' ? row.tok : row.gold) : null);
      return;
    }
    this._closeBombMenu();
    this.scene.beginBombTargeting(id, payWith);
  }

  _refreshBombMenu() {
    if (!this.bombMenuOpen) return;
    const w = this.world;
    const silo = w.hasSilo();
    const ready = silo && w.bombBlockReason() === null;
    for (const r of this.bbRows) {
      const b = BOMBS[r.id];
      // Revizyon 60: yetmeyen kart DEVRE DIŞI değil, dokunulabilir: kartta "-N eksik"; dokununca toast
      const gShort = Math.max(0, b.goldCost - w.stats.gold);
      const tShort = Math.max(0, b.tokenCost - w.profile.tokens);
      r.gold.setEnabled(ready);
      r.tok.setEnabled(ready);
      r.gold.short = gShort > 0;
      r.tok.short = tShort > 0;
      r.gold.setLabel(gShort > 0 ? `-${shortGold(gShort)} eksik` : `${shortGold(b.goldCost)} ALTIN`);
      r.tok.setLabel(tShort > 0 ? `-${tShort} eksik` : `${b.tokenCost} JETON`);
      const gf = gShort > 0 ? THEME.card : COLOR.btn;
      const tf = tShort > 0 ? THEME.card : THEME.iceDeep;
      if (r.gold.fill !== gf) r.gold.setFill(gf);
      if (r.tok.fill !== tf) r.tok.setFill(tf);
      r.gold.txt.setColor(gShort > 0 ? PAL_CSS.danger : THEME_CSS.text);
      r.tok.txt.setColor(tShort > 0 ? PAL_CSS.danger : THEME_CSS.text);
    }
    this.bbTitle.setText(silo ? 'BOMBA AT' : 'BOMBA AT (Füze Silosu gerekli)');
  }

  // -------------------------------------------------------------------
  // ASKERİ İŞARET (emote): düğme + seçici
  // -------------------------------------------------------------------
  _buildEmotes() {
    // Alt şeritte bomba düğmesinin solunda 44x44 kare düğme: bayrak simgesi + "İŞARET" / kalan saniye
    // Revizyon 60: ana eylemlerden (BOMBA / İNŞA 72 kare, renkli) KÜÇÜK (48) ve soluk/gri
    this.emoteBtn = this._button('TEPKİ', TOUCH.min, TOUCH.min, () => { if (this._tutBlocks('emote')) return; this._toggleEmoteMenu(); }, { size: 10, name: 'emote', fill: THEME.card });
    this.emoteIc = this._icon('speech', 20, THEME.textSoft, 13.5);

    // ÜSSÜME DÖN (Revizyon 28): sağ kenarda, üst çubuğun hemen altında 44x44 kare düğme; kamera kendi bölgeme kayar
    // Revizyon 76: 56x56, simge üstte, etiket altta 11 px (anayasa asgari yazı boyu)
    this.homeBtn = this._button('ÜSSÜM', SIDE_BTN, SIDE_BTN, () => this._onHome(), { size: 11, depth: 13, name: 'home' });
    this.homeIc = this._icon('land', 22, THEME.text, 13.5);
    this.homeBtn.setVisible(false);
    this.homeIc.setVisible(false);
    // HARİTA (Revizyon 76): ÜSSÜM'ün altında; dünya haritası panelini açar
    this.mapBtn = this._button('HARİTA', SIDE_BTN, SIDE_BTN, () => this.openMapPanel(), { size: 11, depth: 13, name: 'map-open' });
    this.mapIc = this._icon('globe', 22, THEME.text, 13.5);
    this.mapBtn.setVisible(false);
    this.mapIc.setVisible(false);
    this.mapPanel = new MapPanel(this);

    this.emPanel = this._panel(EM_W, EM_H, 20, PAL.info);
    this.emTitle = this._title('TEPKİ', 15, THEME_CSS.text, 22);
    this.emSub = this._text('', 11, PAL_CSS.dim, false, 22).setOrigin(1, 0);
    this.emClose = this._button('X', 48, 48, () => this._closeEmoteMenu(), {
      name: 'emote-close',
      depth: 22,
      fill: COLOR.btnDanger,
      size: 14,
    });
    // Her işaret: işaret renginde çerçeveli mat plaka + vektör ikon + ad; kilitli olanda kilit simgesi
    this.emCells = EMOTES.map((def) => {
      const plateR = this._rect(EM_CELL_W, EM_CELL_H, THEME.panel, 1, 22, def.color);
      plateR.setInteractive({ useHandCursor: true });
      plateR.on('pointerdown', () => this._pickEmote(def.id));
      return {
        id: def.id,
        def,
        plate: plateR,
        icon: this._icon(def.icon, 26, def.color, 23),
        name: this._text(def.name, 10, PAL_CSS.text, true, 22).setOrigin(0.5, 0),
        lock: this._icon('lock', 12, THEME.textDim, 24),
        owned: true,
      };
    });
    this.emCells.forEach((c) => {
      this._trackTouch(`emote-${c.id}`, () => ({ x: c.plate.x, y: c.plate.y, w: EM_CELL_W, h: EM_CELL_H }), () => c.plate.visible);
    });
    this._setEmoteMenuVisible(false);
  }

  get mapOpen() { return !!(this.mapPanel && this.mapPanel.open); }

  openMapPanel() {
    const w = this.world;
    if (!w || w.phase !== 'playing' || this.leaveOpen || this.menuOpen) return;
    this.mapPanel.openPanel();
  }

  closeMapPanel() {
    if (this.mapPanel) this.mapPanel.close();
  }

  /** ÜSSÜM düğmesi: oyun sahnesi kamerayı kendi toprağıma götürür; toprak yoksa uyarı verir. */
  _onHome() {
    const scene = this.scene;
    const ok = scene && typeof scene.focusOnBase === 'function' ? scene.focusOnBase() : false;
    if (!ok) this._toast('Toprağın kalmadı.', 'warn');
  }

  _setEmoteMenuVisible(v) {
    // Revizyon 61: başlık / panel / kapat düğmesi yok; yalnızca TEPKİ düğmesinin üstünde dikey liste.
    this.emPanel.setVisible(false);
    this.emTitle.setVisible(false);
    this.emSub.setVisible(false);
    this.emClose.setVisible(false);
    for (const c of this.emCells) {
      const show = v && c.owned;
      c.plate.setVisible(show);
      c.icon.setVisible(show);
      c.name.setVisible(show);
      c.lock.setVisible(false);
    }
    this._syncHomeButton();
  }

  /** Sahip olunan işaretler: 4 ücretsiz + satın alınanlar (kilitliler Mağaza'da kalır). */
  _emoteList() {
    for (const c of this.emCells) c.owned = this.world.ownsEmote(c.id);
    return this.emCells.filter((c) => c.owned);
  }

  _layoutEmoteMenu() {
    const w = this.w;
    const dockTop = this.h - DOCK_H;
    const ex = w - SAFE.right - 8 - TOUCH.min;       // TEPKİ düğmesinin sol kenarı
    const ey = dockTop - TOUCH.gap - TOUCH.min;      // TEPKİ düğmesinin üst kenarı
    const list = this._emoteList();
    const n = Math.max(1, list.length);
    const cellH = TOUCH.min;                         // 48
    const gap = 4;
    const bottom = ey - TOUCH.gap;
    const top = TOP_H + 4;
    const rowsMax = Math.max(1, Math.floor((bottom - top + gap) / (cellH + gap)));
    const cols = Math.ceil(n / rowsMax);
    const rows = Math.ceil(n / cols);
    const cellW = EM_LIST_W;
    const bw = cols * cellW + (cols - 1) * gap;
    const bh = rows * cellH + (rows - 1) * gap;
    const x0 = ex + TOUCH.min - bw;                  // sağ kenar düğmeyle hizalı
    const y0 = bottom - bh;
    this._emBox = { x: x0, y: y0, w: bw, h: bh };
    EM_CELL_H = cellH;
    list.forEach((c, i) => {
      const col = Math.floor(i / rows);
      const row = i % rows;
      const cx = x0 + bw - cellW - col * (cellW + gap);
      const cy = y0 + bh - cellH - row * (cellH + gap); // ilk işaret düğmeye en yakın
      this._resizeRect(c.plate, cellW, cellH);
      c.plate.setPosition(cx, cy);
      c.icon.setPosition(cx + 24, cy + cellH / 2);
      c.name.setOrigin(0, 0.5);
      c.name.setPosition(cx + 46, cy + cellH / 2);
    });
  }

  _toggleEmoteMenu() {
    if (this.emoteMenuOpen) {
      this._closeEmoteMenu();
      return;
    }
    if (this.world.phase !== 'playing' || this.world.eliminated) return;
    this._closeBuildMenu();
    this._closeBombMenu();
    this.scene.cancelBombTargeting();
    this.emoteMenuOpen = true;
    this._refreshEmoteMenu(true);
    this._layoutEmoteMenu();
    this._setEmoteMenuVisible(true);
  }

  _closeEmoteMenu() {
    if (!this.emoteMenuOpen && !this.emPanel.visible) return;
    this.emoteMenuOpen = false;
    this._setEmoteMenuVisible(false);
  }

  /** Bir işarete dokunuldu: kilitliyse mağaza ipucu, bekleme varsa uyarı, değilse sunucuya gönder. */
  _pickEmote(id) {
    const def = getEmote(id);
    if (!def) return;
    const w = this.world;
    if (!w.ownsEmote(id)) {
      this._toast(`${def.name} kilitli: ${emotePrice(id)} Jeton. Mağaza > İŞARET.`, 'warn');
      return;
    }
    const res = w.sendEmote(id);
    if (res.ok) {
      this._closeEmoteMenu();
      return;
    }
    if (res.reason === 'emote_cooldown') this._toast(`Tepki beklemede: ${Math.ceil(res.leftMs / 1000)} sn`, 'warn');
    else this._toast(EMOTE_FAIL[res.reason] || 'Tepki gönderilemedi.', 'warn');
  }

  /** Seçici açıkken: kilit durumları + bekleme yazısı (önbellekli, her karede ucuz). */
  _refreshEmoteMenu(force = false) {
    if (!this.emoteMenuOpen) return;
    const w = this.world;
    const left = w.emoteCooldownLeftMs();
    const sub = left > 0 ? `Bekleme: ${Math.ceil(left / 1000)} sn` : 'Hazır';
    this._setCached('emSub', this.emSub, sub);
    let changed = force;
    for (const c of this.emCells) {
      const owned = w.ownsEmote(c.id);
      if (!force && c.owned === owned && c._cool === (left > 0)) continue;
      if (c.owned !== owned) changed = true;
      c.owned = owned;
      c._cool = left > 0;
      const dim = !owned ? 0.5 : left > 0 ? 0.7 : 1;
      c.plate.setAlpha(dim);
      c.icon.setAlpha(dim);
      c.name.setAlpha(owned ? 1 : 0.7);
      c.lock.setVisible(false);
      c.plate.setVisible(owned);
      c.icon.setVisible(owned);
      c.name.setVisible(owned);
    }
    if (changed) this._layoutEmoteMenu();
  }

  /** Alt şerit düğmesi: bekleme sırasında kalan saniye, simge soluklaşır. Her karede çalışır (önbellekli). */
  _refreshEmoteButton() {
    const w = this.world;
    const left = w.phase === 'playing' ? w.emoteCooldownLeftMs() : 0;
    this.emoteBtn.setLabel(this.emoteMenuOpen ? 'KAPAT' : left > 0 ? `${Math.ceil(left / 1000)} sn` : 'TEPKİ');
    this.emoteIc.setAlpha(left > 0 ? 0.35 : 1);
    this._refreshEmoteMenu();
  }

  _buildTargeting() {
    this.tgBanner = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(13)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: THEME_CSS.redDeep,
        padding: { x: 10, y: 4 },
        resolution: RES,
      }),
      35
    ).setOrigin(0.5, 0).setVisible(false);
    this.tgFire = this._button('ATEŞLE', 130, TOUCH.bar, () => this.scene.confirmBombTargeting(), {
      depth: 36,
      fill: COLOR.btnDanger,
      size: 16,
    });
    this.tgCancel = this._button('VAZGEÇ', 110, TOUCH.bar, () => this.scene.cancelBombTargeting(), {
      depth: 36,
      fill: COLOR.btn,
      size: 14,
    });
    this.tgFire.setVisible(false);
    this.tgCancel.setVisible(false);
  }

  _refreshTargeting() {
    const tg = this.scene.bombTargeting;
    const show = !!tg && this.world.phase === 'playing';
    this.tgBanner.setVisible(show);
    this.tgFire.setVisible(show);
    this.tgCancel.setVisible(show);
    if (!show) return;
    const how = tg.payWith === 'gold' ? 'Altın' : 'Jeton';
    const hint = tg.tile === null ? 'haritaya dokunarak hedef seç' : tg.valid ? 'tekrar dokun veya ATEŞLE' : 'geçersiz hedef';
    const facts = tg.tile === null ? bombFacts(COMBAT_CONFIG.bombs.types[tg.bomb]) : '';
    const txt = `${BOMBS[tg.bomb].name.toLocaleUpperCase('tr-TR')} (${how})  •  ${facts ? `${facts}  •  hedef seç` : hint}`;
    if (this.tgBanner.text !== txt) this.tgBanner.setText(txt);
    this.tgFire.setEnabled(tg.tile !== null && tg.valid);
  }

  // -------------------------------------------------------------------
  // DİĞER: toast, bağlantı bandı, Ani Ölüm bandı, saldırı çipi
  // -------------------------------------------------------------------
  _buildMisc() {
    this.connBanner = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(14)}px`,
        fontStyle: '600',
        color: THEME_CSS.panel,
        backgroundColor: THEME_CSS.gold,
        padding: { x: 12, y: 6 },
        resolution: RES,
      }),
      40
    );
    this.connBanner.setOrigin(0.5, 0).setVisible(false);
    // Bağlantı koptuğunda oyun alanını hafifçe karartır (girişi ENGELLEMEZ; yalnızca görsel)
    this.connDim = this._reg(this.scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.28).setOrigin(0, 0), 39);
    this.connDim.setVisible(false);

    this.suddenBanner = this._reg(
      this.scene.add.text(0, 0, 'ANİ ÖLÜM  •  2x ASKER  •  1,5x ALTIN', {
        fontFamily: FONT,
        fontSize: `${fs(13)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: THEME_CSS.redDeep,
        padding: { x: 10, y: 4 },
        resolution: RES,
      }),
      30
    );
    this.suddenBanner.setOrigin(0.5, 0).setVisible(false);

    // DOĞUŞ KORUMASI (Revizyon 29): maçın ilk 45 sn'sinde kalan süre; saldırınca / bomba atınca biter
    this.protBanner = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(13)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: THEME_CSS.iceDeep,
        padding: { x: 10, y: 4 },
        resolution: RES,
      }),
      30
    );
    this.protBanner.setOrigin(0.5, 0).setVisible(false);
  }

  /** Doğuş koruması bandı: kalan saniye; bitince gizlenir. Diğer bantların altına dizilir. */
  _refreshProtection() {
    const w = this.world;
    const ms = w.phase === 'playing' ? w.protectionLeftMs() : 0;
    const on = ms > 0;
    const now = performance.now();
    const stackY = () => TOP_H + 6 + (this.connBanner.visible ? 34 : 0) + (this.suddenBanner.visible ? 28 : 0) + (this.clBanner && this.clBanner.visible ? 30 : 0);
    if (on) {
      this._protWasOn = true;
      this._protEndUntil = 0;
      this._setProtStyle(false);
      const label = `DOĞUŞ KORUMASI  •  ${Math.ceil(ms / 1000)} sn  •  saldırıda biter`;
      if (this.protBanner.text !== label) this.protBanner.setText(label);
      this.protBanner.setPosition(this.w / 2, stackY());
      if (!this.protBanner.visible) this.protBanner.setVisible(true);
      return;
    }
    // Koruma az önce bitti (süre doldu ya da saldırıldı): amber "KORUMA KALKTI" bandı 4 sn + hafif titreşim + tek ses
    if (this._protWasOn) {
      this._protWasOn = false;
      if (w.phase === 'playing' && !w.eliminated) {
        this._protEndUntil = now + PROT_END_MS;
        Haptics.impact('light', 0);
        if (this.audio) this.audio.play('unprotect');
      }
    }
    if (now < this._protEndUntil && w.phase === 'playing') {
      this._setProtStyle(true);
      if (this.protBanner.text !== 'KORUMA KALKTI') this.protBanner.setText('KORUMA KALKTI');
      this.protBanner.setPosition(this.w / 2, stackY());
      if (!this.protBanner.visible) this.protBanner.setVisible(true);
      return;
    }
    if (this.protBanner.visible) this.protBanner.setVisible(false);
  }

  _setProtStyle(ended) {
    if (this._protEnded === ended) return;
    this._protEnded = ended;
    this.protBanner.setBackgroundColor(ended ? THEME_CSS.gold : THEME_CSS.iceDeep);
    this.protBanner.setColor(ended ? THEME_CSS.panel : THEME_CSS.text);
  }

  _toast(text, kind = 'info') {
    const obj = this._reg(
      this.scene.add.text(0, 0, text, {
        fontFamily: FONT,
        fontSize: `${fs(14)}px`,
        fontStyle: '600',
        color: adaptHex(TOAST_COLORS[kind] || TOAST_COLORS.info, runtime.colorblind),
        backgroundColor: THEME_CSS.card,
        padding: { x: 12, y: 6 },
        resolution: RES,
        wordWrap: { width: Math.max(220, this.w * 0.6) },
        align: 'center',
      }),
      60
    );
    obj.setOrigin(0.5, 0);
    this.toasts.push({ obj, born: this.scene.time.now });
    while (this.toasts.length > 4) this._dropToast(this.toasts.shift());
  }

  /** Toast nesnesini sahneden VE kayıt listesinden kaldırır (bellek sızıntısı önlemi). */
  _dropToast(t) {
    this.objs.delete(t.obj);
    t.obj.destroy();
  }

  // -------------------------------------------------------------------
  // İTTİFAK TEKLİFİ POPUP
  // -------------------------------------------------------------------
  _buildProposal() {
    this.prPanel = this._panel(340, 104, 45, PAL.gold);
    this.prText = this._text('', 14, THEME_CSS.text, true, 46);
    this.prAccept = this._button('KABUL', 150, 44, () => this._answerProposal(true), {
      depth: 46,
      fill: COLOR.btnGood,
    });
    this.prReject = this._button('REDDET', 150, 44, () => this._answerProposal(false), {
      depth: 46,
      fill: COLOR.btnDanger,
    });
    this._setProposalVisible(false);
  }

  _setProposalVisible(v) {
    this.prPanel.setVisible(v);
    this.prText.setVisible(v);
    this.prAccept.setVisible(v);
    this.prReject.setVisible(v);
  }

  _answerProposal(accept) {
    const from = this.world.proposalsIn[0];
    if (from === undefined) return;
    this.world.requestAlliance(accept ? 'accept' : 'reject', from);
    this._refreshProposal();
  }

  _refreshProposal() {
    const from = this.world.proposalsIn[0];
    const show = from !== undefined && this.world.phase === 'playing';
    this._setProposalVisible(show);
    if (show) this.prText.setText(`${this.world.ownerName(from)} ittifak (ateşkes) teklif ediyor`);
  }

  // -------------------------------------------------------------------
  // LOBİ EKRANI
  // -------------------------------------------------------------------
  _buildLobby() {
    this.lbDim = this._rect(this.w, this.h, COLOR.dim, 0.68, 50);
    this.lbDim.setInteractive();
    this.lbPanel = this._panel(LB_W, LB_H, 51);
    this.lbTitle = this._title('LOBİ', 19, PAL_CSS.info, 52);
    this.lbCount = this._title('', 34, PAL_CSS.gold, 52);
    this.lbSub = this._text('', 13, THEME_CSS.text, true, 52);
    this.lbFlame = this._reg(this.scene.add.graphics(), 52.2); // Mareşal alev çerçeveleri
    this.lbCardG = this._reg(this.scene.add.graphics(), 52.1); // satır zeminleri (kart kozmetiği)
    this._lbCards = [];
    this.lbRows = Array.from({ length: LB_ROWS }, () => this._text('', 12, THEME_CSS.textSoft, false, 52.5));
    this.lbMore = this._text('', 12, PAL_CSS.dim, false, 52.5);
    this.lbHint = this._text('', 12, PAL_CSS.dim, false, 52);
    this.lbLeave = this._button('LOBİDEN ÇIK', 180, 44, () => this.scene.returnToMenu(), {
      depth: 52,
      fill: COLOR.btnDanger,
      size: 13,
    });
    this.lbCount.setOrigin(0.5, 0);
    this.lbTitle.setOrigin(0.5, 0);
    this.lbSub.setOrigin(0.5, 0);
    this.lbHint.setOrigin(0.5, 0);
  }

  _setLobbyVisible(v) {
    [this.lbDim, this.lbPanel, this.lbTitle, this.lbCount, this.lbSub, this.lbMore, this.lbHint, this.lbFlame, this.lbCardG].forEach((o) =>
      o.setVisible(v)
    );
    this.lbRows.forEach((r) => r.setVisible(v));
    this.lbLeave.setVisible(v);
    if (!v) { this.lbFlame.clear(); this.lbCardG.clear(); this._marshalRows = []; }
  }

  _refreshLobby() {
    const w = this.world;
    const connected = w.network.status === NET_STATUS.CONNECTED;
    const lobby = w.lobby;
    const ranked = w.mode === 'ranked';

    this.lbTitle.setText(ranked ? 'DERECELİ LOBİ' : 'LOBİ');
    this.lbTitle.setColor(ranked ? PAL_CSS.gold : PAL_CSS.info);
    if (this.lbPanel.deco) this.lbPanel.deco.setAccent(ranked ? PAL.gold : PAL.info);

    this.lbCount.setText(lobby.countdown === null || lobby.countdown === undefined ? '--' : String(Math.max(0, lobby.countdown)));
    this.lbSub.setText(
      connected
        ? `Oyuncular: ${lobby.players.length} / ${lobby.maxPlayers || '?'}`
        : 'Sunucuya bağlanılıyor…'
    );

    this._marshalRows = [];
    this._lbCards = [];
    this.lbRows.forEach((row, i) => {
      const p = lobby.players[i];
      if (!p) { row.setText(''); return; }
      this._lbCards[i] = p.cos ? getCosmetic(p.cos.card) : null;
      const marshal = typeof p.lp === 'number' && getRankedInfo(p.lp).isMarshal;
      const glyph = flagGlyph(p.flag);
      let tag;
      if (p.isAI) tag = '';          // Revizyon 85 (9-B): bot satırında rütbe yok; adın önüne [BOT] gelir
      else if (ranked && typeof p.lp === 'number') tag = `  ${getRankedInfo(p.lp).label}`;
      else tag = `  (${MILITARY_RANKS[p.rankIndex || 0]})`;
      const ttl = p.cos && getCosmetic(p.cos.title);
      row.setText(`${i + 1}. ${glyph ? `[${glyph}] ` : ''}${p.isAI ? '[BOT] ' : ''}${p.name}${tag}${ttl ? `  ·  ${ttl.name}` : ''}`);
      row.setColor(marshal ? PAL_CSS.warn : THEME_CSS.textSoft);
      if (marshal) this._marshalRows.push(i);
    });
    const extra = lobby.players.length - LB_ROWS;
    this.lbMore.setText(extra > 0 ? `+ ${extra} oyuncu daha` : '');
    this.lbHint.setText(''); // Revizyon 45: açıklayıcı ek yazı kaldırıldı (LP tablosu DERECELİ > NASIL İŞLER'de)
    this._layoutLobbyRows();
  }

  _layoutLobbyRows() {
    const lx = Math.round((this.w - LB_W) / 2);
    const ly = this._lobbyY();
    this.lbRows.forEach((row, i) => row.setPosition(lx + 26, ly + 114 + i * LB_ROW_H));
    this.lbMore.setPosition(lx + 26, ly + 114 + LB_ROWS * LB_ROW_H);
    this.lbCardG.clear();
    this._lbCards.forEach((ci, i) => {
      if (ci) drawCardBackdrop(this.lbCardG, lx + 18, ly + 112 + i * LB_ROW_H, LB_W - 36, LB_ROW_H, ci.kind, ci.c1, ci.c2);
    });
  }

  _lobbyY() {
    return Math.round(Math.max(TOP_H - 8, (this.h - LB_H) / 2));
  }

  // -------------------------------------------------------------------
  // MAÇ SONU EKRANI (sıralama + LP)
  // -------------------------------------------------------------------
  _buildEnd() {
    this.enDim = this._rect(this.w, this.h, COLOR.dim, 0.72, 70);
    this.enDim.setInteractive();
    this.enPanel = this._panel(EN_W, 222, 71);
    this.enTitle = this._title('', 28, THEME_CSS.text, 72).setOrigin(0.5, 0);
    this.enDetail = this._text('', 13, THEME_CSS.text, false, 72).setOrigin(0.5, 0);
    this.enDetail.setAlign('center');
    this.enXp = this._text('', 13, PAL_CSS.gold, true, 72).setOrigin(0.5, 0);
    this.enRank = this._text('', 16, THEME_CSS.text, true, 72).setOrigin(0.5, 0);
    this.enLp = this._text('', 24, PAL_CSS.ok, true, 72).setOrigin(0.5, 0);
    this.enLeague = this._text('', 13, THEME_CSS.text, true, 72).setOrigin(0.5, 0);
    this.enLpBar = this._bar(240, 8, PAL.info, 72);
    this.enBonus = this._text('', 12, PAL_CSS.ok, true, 72).setOrigin(0.5, 0); // maç Jetonu / hediyeler
    this.enProg = this._text('', 12, PAL_CSS.gold, true, 72).setOrigin(0.5, 0); // görev / başarım durumu
    this.enXpBtn = this._button('REKLAM İZLE: XP x2', 220, 44, () => this._watchXpAd(), {
      depth: 72,
      fill: COLOR.btnGood,
      size: 13,
    });
    this.enSelf = this._text('', 12, PAL_CSS.gold, true, 72).setOrigin(0.5, 0); // "Ben: 500 Karo, 3 Bomba, 12 Eleme"
    this.enReportBtn = this._button('MAÇ RAPORU', EN_BTN_W, 48, () => this._openReport(), {
      depth: 72,
      fill: THEME.goldDeep,
      size: 13,
    });
    this.enBtn = this._button(this._againLabel(), EN_BTN_W, 48, () => (this.scene.partyId ? this.scene.returnToParty() : this.world.joinLobby()), {
      depth: 72,
      fill: COLOR.btnActive,
      size: 14,
    });
    this.enMenuBtn = this._button('ANA MENÜYE DÖN', EN_BTN_W, 48, () => this.scene.returnToMenu(), {
      depth: 72,
      fill: COLOR.btn,
      size: 13,
    });
    this._endRanked = false;
    this._xpBtnShown = false;
    this._xpState = { e: null, bonus: 0, busy: false };
    this._reportAvail = false; // sunucu bu maç için rapor gönderdi mi
    this._selfLine = '';       // "Ben: ..." satırı (ekrana sığarsa gösterilir)
    this.report = new MatchReportPanel(this); // Maç Raporu paneli (js/ui/MatchReport.js)
  }

  /** Maç sonu "MAÇ RAPORU" düğmesi: tablo + maçın yıldızları. */
  _openReport() {
    const e = this.world.ended;
    if (!e || !this.report) return;
    this.report.show(e.report || null, this.world.youOwner);
  }

  /**
   * Zafer teması kutlaması (ekran uzayı, ~4-5 sn): storm | rain | firework | bolt | flame | crown.
   * Yalnızca süs: tıklamaları engellemez, en çok ~110 nesne (storm), diğerleri ~70.
   */
  _playVictory(skin) {
    const sc = this.scene;
    if (!skin || !sc.tweens || typeof sc.tweens.add !== 'function') return;
    if (runtime.reduceMotion) return; // Revizyon B1: Hareketi azalt: zafer teması (fırtına / şimşek / yağmur / havai fişek / alev / taç) hiç oynamaz
    const W = this.w;
    const H = this.h;
    const pal = skin.palette && skin.palette.length ? skin.palette : [0xffffff];
    const rnd = Math.random;
    const D = 73.5; // bitiş paneli (71-72) üstünde, ama tıklama almaz
    const spawn = (obj, cfg) => {
      this._reg(obj, D);
      sc.tweens.add({
        targets: obj,
        ...cfg,
        onComplete: () => { this.objs.delete(obj); obj.destroy(); },
      });
    };
    switch (skin.shape) {
      case 'storm': // ZAFER FIRTINASI (prestij): şimşek + rüzgâr çizgileri + parçacık fırtınası + sarsıntı (ui/Storm.js)
        playStorm(sc, W, H, pal, (o) => this._reg(o, D), (o) => this.objs.delete(o));
        break;
      case 'rain':
        for (let i = 0; i < 70; i++) {
          const c = sc.add.circle(rnd() * W, -8, 2 + rnd() * 2.4, pal[i % pal.length], 1);
          spawn(c, { y: H + 8, duration: 1200 + rnd() * 1000, delay: rnd() * 1600, ease: 'Quad.easeIn' });
        }
        break;
      case 'firework':
        for (let b = 0; b < 5; b++) {
          const bx = W * (0.15 + rnd() * 0.7);
          const by = H * (0.12 + rnd() * 0.4);
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            const c = sc.add.circle(bx, by, 2.4, pal[(i + b) % pal.length], 1);
            spawn(c, { x: bx + Math.cos(a) * (50 + rnd() * 40), y: by + Math.sin(a) * (50 + rnd() * 40) + 14, alpha: 0, duration: 900 + rnd() * 400, delay: b * 280, ease: 'Cubic.easeOut' });
          }
        }
        break;
      case 'bolt':
        for (let k = 0; k < 3; k++) {
          const f = sc.add.rectangle(0, 0, W, H, 0xffffff, 0.32).setOrigin(0, 0);
          spawn(f, { alpha: 0, duration: 420, delay: k * 380, ease: 'Quad.easeOut' });
        }
        for (let i = 0; i < 18; i++) {
          const s2 = sc.add.rectangle(rnd() * W, rnd() * H * 0.7, 2, 14 + rnd() * 22, pal[i % pal.length], 1);
          s2.setRotation((rnd() - 0.5) * 0.9);
          spawn(s2, { alpha: 0, y: s2.y + 40, duration: 500 + rnd() * 400, delay: rnd() * 1100, ease: 'Quad.easeOut' });
        }
        break;
      case 'flame':
        for (let i = 0; i < 56; i++) {
          const c = sc.add.circle(rnd() * W, H + 10, 4 + rnd() * 7, pal[i % pal.length], 0.8);
          spawn(c, { y: H * (0.25 + rnd() * 0.35), scale: 0.3, alpha: 0, duration: 1400 + rnd() * 1400, delay: rnd() * 1400, ease: 'Sine.easeOut' });
        }
        break;
      case 'crown': {
        const crown = this._icon('crown', 64, THEME.gold, D);
        crown.setPosition(W / 2, H * 0.2).setScale(0.1);
        sc.tweens.add({
          targets: crown, scale: 1.4, duration: 650, ease: 'Back.easeOut',
          onComplete: () => sc.tweens.add({ targets: crown, alpha: 0, duration: 1600, delay: 1400, onComplete: () => { this.objs.delete(crown); crown.destroy(); } }),
        });
        for (let i = 0; i < 28; i++) {
          const a = rnd() * Math.PI * 2;
          const c = sc.add.circle(W / 2, H * 0.2, 2.2, pal[i % pal.length], 1);
          spawn(c, { x: W / 2 + Math.cos(a) * (60 + rnd() * 90), y: H * 0.2 + Math.sin(a) * (40 + rnd() * 70), alpha: 0, duration: 1200 + rnd() * 700, delay: 500 + rnd() * 400, ease: 'Cubic.easeOut' });
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Sonuç anı (Revizyon 63, B): ZAFER = unvanın yanında madalya 350 ms'de "sıçrar" + haritada kazanan renginde çok hafif (en çok %10) bir
   * yıkama 900 ms'de söner; YENİLGİ = ekran 500 ms'de hafifçe kararır, panel yumuşakça belirir. Konfeti / flaş YOK. Hareketi azalt: animasyon yok,
   * madalya sabit; yenilgide kararma anında. Sesler AudioManager'da (mevcut ses + yeni borazan / boğuk ton).
   */
  _playResultFx() {
    this._clearResultFx();
    const e = this.world.ended;
    const sc = this.scene;
    if (!e || !sc.add) return;
    const rm = runtime.reduceMotion;
    const track = (o, depth) => { this._reg(o, depth); this._resultObjs.push(o); return o; };
    if (!this._resultObjs) this._resultObjs = [];
    const w = this.w; const h = this.h;
    const ey = this.enTitle.y;
    if (e.youWon) {
      const cx = Math.round(w / 2 - 92);
      const cy = Math.round(ey + 12);
      const parts = [
        track(sc.add.rectangle(cx - 6, cy + 16, 7, 14, 0x6b2a25, 1), 73.6),
        track(sc.add.rectangle(cx + 6, cy + 16, 7, 14, 0x8a3a30, 1), 73.6),
        track(sc.add.circle(cx, cy, 15, 0xb8923f, 1), 73.7),
        track(sc.add.circle(cx, cy, 10, 0x8a6d2c, 1), 73.8),
        track(sc.add.circle(cx, cy, 5, 0xd9bf78, 1), 73.9),
      ];
      parts[2].setStrokeStyle(2, 0x3b2f12, 1);
      if (!rm && sc.tweens && sc.tweens.add) {
        for (const p of parts) p.setScale(0.4);
        sc.tweens.add({ targets: parts, scale: 1.12, duration: 210, ease: 'Cubic.easeOut', onComplete: () => sc.tweens.add({ targets: parts, scale: 1, duration: 140, ease: 'Sine.easeInOut' }) });
        const col = typeof sc._ownerColor === 'function' && e.winnerId ? sc._ownerColor(e.winnerId) : 0xb8923f;
        const wash = track(sc.add.rectangle(0, 0, w, h, col, 0.1).setOrigin(0, 0), 70);
        sc.tweens.add({ targets: wash, alpha: 0, duration: 900, ease: 'Sine.easeOut' });
      }
    } else {
      const dark = track(sc.add.rectangle(0, 0, w, h, 0x000000, rm ? 0.3 : 0).setOrigin(0, 0), 70);
      if (!rm && sc.tweens && sc.tweens.add) {
        sc.tweens.add({ targets: dark, alpha: 0.3, duration: 500, ease: 'Sine.easeOut' });
        const fade = [this.enPanel, this.enTitle, this.enDetail];
        for (const o of fade) o.setAlpha(0);
        sc.tweens.add({ targets: fade, alpha: 1, duration: 500, ease: 'Sine.easeOut' });
      }
    }
  }

  _clearResultFx() {
    if (!this._resultObjs) { this._resultObjs = []; return; }
    for (const o of this._resultObjs) { this.objs.delete(o); if (o.destroy) o.destroy(); }
    this._resultObjs.length = 0;
  }

  _setEndVisible(v) {
    if (!v) this._clearResultFx();
    [this.enDim, this.enPanel, this.enTitle, this.enDetail, this.enXp].forEach((o) => o.setVisible(v));
    this.enBonus.setVisible(v && this.enBonus.text !== '');
    this.enProg.setVisible(v && this.enProg.text !== '');
    this.enXpBtn.setVisible(v && this._xpBtnShown);
    const showRanked = v && this._endRanked;
    [this.enRank, this.enLp, this.enLeague].forEach((o) => o.setVisible(showRanked));
    this.enLpBar.setVisible(showRanked);
    this.enBtn.setVisible(v);
    this.enMenuBtn.setVisible(v);
    this.enReportBtn.setVisible(v && this._reportAvail);
    this.enSelf.setVisible(v && this.enSelf.text !== '');
    if (!v && this.report) this.report.hide(); // maç bitiş ekranından çıkınca (yeni lobi / maç) rapor kapanır
  }

  _refreshEnd() {
    const e = this.world.ended;
    if (!e) return;
    const w = this.world;
    const title = e.youWon
      ? TR.matchEndTitle.win
      : e.reason === 'eliminated'
        ? TR.matchEndTitle.eliminated
        : TR.matchEndTitle.over;
    this.enTitle.setText(title);
    this.enTitle.setColor(e.youWon ? PAL_CSS.ok : PAL_CSS.danger);
    if (this.enPanel.deco) this.enPanel.deco.setAccent(e.youWon ? PAL.gold : PAL.info);
    const winner = e.winnerId ? `Kazanan: ${w.ownerName(e.winnerId)}` : 'Kazanan yok';
    this.enDetail.setText(`${winner}\n${t(`matchEnd.${e.reason}`, TR.matchEnd.unknown)}`);

    // XP + Ranked kilidi
    const rw = e.reward;
    if (this._xpState.e !== e) this._xpState = { e, bonus: 0, busy: false };
    const adXp = this._xpState.bonus;
    let xpLine = rw && rw.xp > 0 ? `+${rw.xp + adXp} XP` : '';
    if (rw && rw.xpBonus > 0) xpLine += '  (Destekçi x2)';
    else if (adXp > 0) xpLine += '  (reklam x2)';
    if (rw && typeof rw.prevRankIndex === 'number' && rw.rankIndex > rw.prevRankIndex) {
      xpLine += `${xpLine ? '  •  ' : ''}SEVİYE ${rw.rankIndex + 1}`;
      if (rw.rankIndex + 1 >= RANKED.unlockLevel && rw.prevRankIndex + 1 < RANKED.unlockLevel) {
        xpLine += '  •  DERECELİ AÇILDI';
      }
    }
    this.enXp.setText(xpLine);

    // Ücretsiz Jeton: maç ödülü + tek seferlik hediyeler
    const bits = [];
    if (rw && rw.custom) bits.push('Özel maç: XP, LP, Jeton ve klan puanı verilmez');
    if (rw && rw.matchTokens > 0) bits.push(`+${rw.matchTokens} Jeton (maç)`);
    if (rw && rw.partyBonus > 0) bits.push(`Grup bonusu +${rw.partyBonus} XP`);
    if (rw && rw.clan && rw.clan.kp === 0 && rw.clan.capped) bits.push('Klan puanı: haftalık tavan doldu');
    if (rw && rw.clan && rw.clan.kp > 0) {
      const miss = Array.isArray(rw.clan.missions) && rw.clan.missions.length ? '  (klan görevi tamamlandı)' : '';
      bits.push(`Klan puanı +${rw.clan.kp}${rw.clan.levelUp ? '  (klan seviyesi arttı)' : miss}`);
    }
    const gf = rw && rw.gifts;
    if (gf) {
      if (gf.level > 0) bits.push(`Seviye +${gf.level}`);
      if (gf.league > 0) bits.push(`Lig +${gf.league}`);
      if (gf.firstWin > 0) bits.push(`İlk zafer +${gf.firstWin}`);
    }
    this.enBonus.setText(bits.join('  •  '));
    this.enProg.setText(this._progressLine(rw && rw.progress));

    // XP x2 reklamı (isteğe bağlı): XP kazanıldıysa, Destekçi değilse, hak kaldıysa
    const ads = this.scene.registry && this.scene.registry.get ? this.scene.registry.get('ads') : null;
    this._xpBtnShown = !!(rw && rw.xp > 0 && !(rw.xpBonus > 0) && adXp === 0 && ads && ads.canWatchXp && ads.canWatchXp());
    this.enXpBtn.setLabel(`REKLAM İZLE: XP x2  (+${rw && rw.xp > 0 ? rw.xp : 0})`);
    // Revizyon B2a: sunucu 'ads' özelliğini kapattıysa düğme ÖNCEDEN gri (dokunuş nedeni söyler); açıksa normal görünüm
    if (this._adsOff()) dimOff(this.enXpBtn);
    else { this.enXpBtn.setFill(COLOR.btnGood); this.enXpBtn.bg.setAlpha(1); this.enXpBtn.txt.setAlpha(1); }

    // Ranked sonucu
    const rk = rw && rw.ranked;
    this._endRanked = !!rk;
    if (rk) {
      const before = getRankedInfo(rk.lpBefore);
      const after = getRankedInfo(rk.lp);
      this.enRank.setText(rk.left ? 'MAÇTAN AYRILINDI' : `SIRALAMA: #${rk.placement} / ${w.lobby.maxPlayers || 60}`);
      const d = rk.delta;
      const cutTxt = rk.partyCut > 0 ? `  (grup kesintisi -${rk.partyCut})` : '';
      this.enLp.setText((d > 0 ? `+${d} LP` : d < 0 ? `${d} LP` : '±0 LP') + cutTxt);
      this.enLp.setColor(d > 0 ? PAL_CSS.ok : d < 0 ? PAL_CSS.danger : PAL_CSS.dim);
      if (after.index > before.index) {
        this.enLeague.setText(`TERFİ: ${before.label}  >>  ${after.label}`);
        this.enLeague.setColor(PAL_CSS.ok);
        // Revizyon 67: terfi damgası (mat, ~1 sn sakin): eski rozet küçülür, yeni rozet damga gibi oturur; yanıp sönme yok.
        try {
          if (!this._promoStamp) this._promoStamp = new Stamp(this.scene || this, { depth: 130 });
          const cam = (this.scene || this).scale || { width: 640, height: 360 };
          this._promoStamp.show({ x: cam.width / 2, y: cam.height * 0.3, title: 'TERFİ', sub: after.label, prestige: true, width: Math.min(300, cam.width - 40) });
          if (this.audio) this.audio.play('seal');
        } catch (e) { /* damga görsel süs; hata maç sonunu bozmaz */ }
      } else if (after.index < before.index) {
        this.enLeague.setText(`DÜŞÜŞ: ${before.label}  >>  ${after.label}`);
        this.enLeague.setColor(PAL_CSS.danger);
      } else {
        this.enLeague.setText(
          after.isTop
            ? `${after.label}  •  ${after.lp} LP`
            : `${after.label}  •  ${after.lpIntoTier}/${after.lpForTier} LP`
        );
        this.enLeague.setColor(THEME_CSS.text);
      }
      this.enLpBar.fg.setFillStyle(after.color, 1);
      this.enLpBar.setRatio(after.progress);
    }
    // Maç Raporu: sunucu gönderdiyse düğme + "Ben: ..." satırı
    const rp = e.report;
    this._reportAvail = !!(rp && Array.isArray(rp.rows) && rp.rows.length > 0);
    this._selfLine = this._reportAvail && rp.me ? reportYouLine(rp.me) : '';
    this._setEndVisible(this.world.phase === 'ended');
    this._layoutEnd();
    if (this.report && this.report.isOpen()) this._openReport(); // açıkken veri yenilenirse tazele
    // Kazananın ZAFER TEMASI: bitiş ekranını açan herkese bir kez oynar
    if (e !== this._victoryFor && e.winnerId && this.world.phase === 'ended') {
      this._victoryFor = e;
      this._playVictory(w.ownerCosmetic(e.winnerId, 'victory'));
    }
  }

  /** Maç sonu görev / başarım satırı (sunucunun reward.progress sonucu). Boş metin = gösterme. */
  _progressLine(pr) {
    if (!pr || typeof pr !== 'object') return '';
    if (!pr.counted) return TR.progress.skipped[pr.reason] || '';
    const done = Array.isArray(pr.completedQuests) ? pr.completedQuests.length : 0;
    const ach = Array.isArray(pr.newAchievements) ? pr.newAchievements.length : 0;
    const bits = [];
    if (done > 0) bits.push(done > 1 ? `${done} görev tamamlandı` : TR.progress.questDone);
    if (ach > 0) bits.push(ach > 1 ? `${ach} başarım tamamlandı` : TR.progress.achievementDone);
    if (bits.length === 0) bits.push(TR.progress.counted);
    // Sezon XP'si (normal XP'den bağımsız): kazanılan miktar, yeni kademe veya günlük sınır
    const se = pr.season;
    if (se && typeof se === 'object') {
      if (se.gained > 0) bits.push(`${TR.progress.seasonXp}${se.gained}` + (se.bonus > 0 ? ` (${TR.progress.seasonBonus}${se.bonus})` : ''));
      else if (se.capped) bits.push(TR.progress.seasonCapped);
      if (se.tierUps > 0) bits.push(TR.progress.seasonTier);
    }
    return bits.join('  •  ');
  }

  _layoutEnd() {
    const w = this.w;
    const h = this.h;
    this._resizeRect(this.enDim, w, h);
    const ranked = this._endRanked;
    const bonusOn = this.enBonus.text !== '';
    const progOn = this.enProg.text !== '';
    const boostOn = this._xpBtnShown;
    const pd = bonusOn ? 20 : 0;
    const gd = progOn ? 18 : 0;
    const base = (ranked ? 292 : 194) + pd + gd + (boostOn ? 44 : 0); // bonus + görev satırı + XP x2 düğmesi için ek yükseklik
    // "Ben: 500 Karo, 3 Bomba, 12 Eleme" satırı yalnızca ekrana sığıyorsa (küçük ekranda Maç Raporu panelinde görünür)
    const selfOn = this._selfLine !== '' && base + 18 <= h - 8;
    const sd = selfOn ? 18 : 0;
    this.enSelf.setText(selfOn ? this._selfLine : '');
    this.enSelf.setVisible(selfOn && this.world.phase === 'ended');
    const d = pd + gd + sd + (boostOn ? 44 : 0);
    const EH = (ranked ? 292 : 194) + d;
    const b1 = (ranked ? 240 : 142) + d;
    this._resizeRect(this.enPanel, EN_W, EH);
    const ex = Math.round((w - EN_W) / 2);
    const ey = Math.round(Math.max(4, (h - EH) / 2));
    this.enPanel.setPosition(ex, ey);
    this.enTitle.setPosition(w / 2, ey + 14);
    this.enDetail.setPosition(w / 2, ey + 60);
    this.enSelf.setPosition(w / 2, ey + 98);
    this.enXp.setPosition(w / 2, ey + 102 + sd);
    this.enBonus.setPosition(w / 2, ey + 122 + sd);
    this.enProg.setPosition(w / 2, ey + 122 + pd + sd);
    this.enXpBtn.setPos(Math.round((w - 220) / 2), ey + 122 + pd + gd + sd + 4);
    this.enRank.setPosition(w / 2, ey + 124 + d);
    this.enLp.setPosition(w / 2, ey + 148 + d);
    this.enLeague.setPosition(w / 2, ey + 186 + d);
    this.enLpBar.setPos(Math.round((w - 240) / 2), ey + 214 + d);
    // Alt düğmeler: rapor varsa üç (YENİDEN OYNA | MAÇ RAPORU | ANA MENÜ), yoksa iki
    if (this._reportAvail) {
      const bw = Math.floor((EN_W - 32 - 12) / 3);
      this.enBtn.resize(bw, 40);
      this.enReportBtn.resize(bw, 40);
      this.enMenuBtn.resize(bw, 40);
      this.enMenuBtn.setLabel('ANA MENÜ');
      this.enBtn.setPos(ex + 16, ey + b1);
      this.enReportBtn.setPos(ex + 16 + bw + 6, ey + b1);
      this.enMenuBtn.setPos(ex + 16 + (bw + 6) * 2, ey + b1);
    } else {
      this.enBtn.resize(EN_BTN_W, 40);
      this.enMenuBtn.resize(EN_BTN_W, 40);
      this.enMenuBtn.setLabel('ANA MENÜYE DÖN');
      this.enBtn.setPos(ex + 16, ey + b1);
      this.enMenuBtn.setPos(ex + EN_W - 16 - EN_BTN_W, ey + b1);
    }
    if (this.report) this.report.layout(w, h);
  }

  /** Maç sonu "REKLAM İZLE: XP x2": sunucu son maçın XP'sini bir kez ikiye katlar. */
  /** Revizyon B2a: sunucu ödüllü reklamı kapattı mı? (world.live.off) */
  _adsOff() {
    return !!(this.world && typeof this.world.isFeatureOff === 'function' && this.world.isFeatureOff('ads'));
  }

  async _watchXpAd() {
    const ads = this.scene.registry && this.scene.registry.get ? this.scene.registry.get('ads') : null;
    const st = this._xpState;
    if (!ads || !st || st.busy) return;
    if (this._adsOff()) { this._toast(this.world.featureOffText('ads'), 'warn'); return; }
    st.busy = true;
    try {
      const res = await ads.showRewarded({ placement: 'xp2' });
      if (res && res.ok) {
        st.bonus = res.xp || 0;
        this._toast(`+${res.xp} XP eklendi`, 'good');
        if (res.gifts && res.gifts.total > 0) this._toast(`+${res.gifts.total} Jeton hediye`, 'good');
        this._refreshEnd();
      } else {
        this._toast(ADS_REASON_TEXT[res && res.reason] || ADS_REASON_TEXT.error, 'warn');
        this._refreshEnd();
      }
    } finally {
      st.busy = false;
    }
  }

  // -------------------------------------------------------------------
  // AYRIL (maçtan çık) ONAY PENCERESİ
  // -------------------------------------------------------------------
  _buildLeave() {
    this.lvDim = this._rect(this.w, this.h, COLOR.dim, 0.66, 95);
    this.lvDim.setInteractive();
    this.lvPanel = this._panel(LV_W, LV_H, 96, PAL.danger);
    this.lvTitle = this._title('MAÇTAN AYRIL?', 20, PAL_CSS.danger, 97).setOrigin(0.5, 0);
    this.lvBody = this._text('', 13, THEME_CSS.text, false, 97).setOrigin(0.5, 0);
    this.lvBody.setAlign('center');
    this.lvBody.setWordWrapWidth(LV_W - 40);
    this.lvStay = this._button('KAL', 160, 56, () => this.closeLeave(), {
      depth: 97,
      fill: COLOR.btnGood,
      size: 18,
      display: true,
    });
    this.lvLeave = this._button('AYRIL', 120, 48, () => this._confirmLeave(), {
      name: 'leave-confirm',
      danger: true,
      depth: 97,
      fill: COLOR.btnDanger,
      size: 14,
    });
    this._setLeaveVisible(false);
  }

  // -------------------------------------------------------------------
  // ELENME PANELİ: İZLE / ÇIK / YENİDEN OYNA, sonra "İZLİYORSUN" çubuğu
  // -------------------------------------------------------------------
  _buildElim() {
    this.elState = 'none'; // 'none' | 'modal' | 'spectate'
    this._elTimer = null;
    this.elDim = this._rect(this.w, this.h, COLOR.dim, 0.6, 90);
    this.elDim.setInteractive();
    this.elPanel = this._panel(EL_W, EL_H, 91, PAL.danger);
    this.elTitle = this._title('ELENDİ', 24, PAL_CSS.danger, 92).setOrigin(0.5, 0);
    this.elBody = this._text('', 13, THEME_CSS.text, false, 92).setOrigin(0.5, 0);
    this.elBody.setAlign('center');
    this.elBody.setWordWrapWidth(EL_W - 40);
    const bw = Math.floor((EL_W - 16 * 2 - 8 * 2) / 3);
    this._elBtnW = bw;
    this.elWatch = this._button('İZLE', bw, 48, () => this._startSpectate(), { depth: 92, fill: COLOR.btn, size: 14 });
    this.elAgain = this._button(this._againLabel(), bw, 48, () => this._elRejoin(), { depth: 92, fill: COLOR.btnGood, size: 12 });
    this.elExit = this._button('ÇIK', bw, 48, () => this._elExit(), { depth: 92, fill: COLOR.btnDanger, size: 14 });
    // izleme çubuğu (üstte, haritayı kapatmaz)
    this.spBar = this._rect(10, 52, COLOR.panel, 0.94, 60, null);
    this.spIc = this._icon('eye', 16, THEME.gold, 61);
    this.spText = this._text('İZLEME MODU', 13, PAL_CSS.gold, true, 61).setOrigin(0, 0.5);
    this.spFollow = this._button('TAKİP: AÇIK', 112, 44, () => this.scene.toggleFollowLeader(), { depth: 61, fill: COLOR.btnActive, size: 11 });
    this.spAgain = this._button(this._againLabel(), 118, 44, () => this._elRejoin(), { depth: 61, fill: COLOR.btnGood, size: 11 });
    this.spExit = this._button('ÇIK', 60, 44, () => this._elExit(), { depth: 61, fill: COLOR.btnDanger, size: 12 });
    this._setElimView('none');
    this._unsubs.push(
      this.world.on('youEliminated', () => { this._refreshActionDock(); this._scheduleElim(); }),
      this.world.on('matchStart', () => this._setElimView('none')),
    );
  }

  _scheduleElim() {
    this._cancelElimTimer();
    const fire = () => {
      this._elTimer = null;
      // Maç bu arada bittiyse (tüm insanlar elendi) bitiş ekranı zaten gelir
      if (this.world.phase === 'playing' && this.world.eliminated) this._setElimView('modal');
    };
    if (this.scene.time && typeof this.scene.time.delayedCall === 'function') {
      this._elTimer = this.scene.time.delayedCall(EL_DELAY_MS, fire);
    } else {
      fire();
    }
  }

  _cancelElimTimer() {
    if (this._elTimer && typeof this._elTimer.remove === 'function') this._elTimer.remove(false);
    this._elTimer = null;
  }

  _setElimView(state) {
    this.elState = state;
    const modal = state === 'modal';
    const spec = state === 'spectate';
    [this.elDim, this.elPanel, this.elTitle, this.elBody].forEach((o) => o.setVisible(modal));
    [this.elWatch, this.elAgain, this.elExit].forEach((b) => b.setVisible(modal));
    [this.spBar, this.spIc, this.spText].forEach((o) => o.setVisible(spec));
    [this.spFollow, this.spAgain, this.spExit].forEach((b) => b.setVisible(spec));
    if (spec) this.setFollowLabel(this.scene.followLeader !== false);
    if (modal) {
      const ranked = this.world.mode === 'ranked';
      this.elBody.setText(ranked
        ? 'Çıkışta ceza yok: sıralamaya göre LP işlenir\nve maç ödülü hesaba yazılır.'
        : 'Çıkışta ceza yok: maç ödülü (XP / Jeton)\nhesaba yazılır. Maç izlenebilir.');
      this.elPanel.deco && this.elPanel.deco.setAccent(PAL.danger);
      this._layoutElim();
    }
    if (spec) this._layoutElim();
    this._refreshActionDock();
  }

  _startSpectate() {
    if (this.elState === 'modal') this._setElimView('spectate');
  }

  /** Maça lobiden girildiyse tekrar oyna düğmeleri LOBİYE DÖN yazar (Revizyon 94). */
  _againLabel() {
    return this.scene && typeof this.scene.againLabel === 'function' ? this.scene.againLabel() : 'YENİDEN OYNA';
  }

  _elRejoin() {
    this._setElimView('none');
    this.scene.rejoinLobby();
  }

  _elExit() {
    this._setElimView('none');
    this.scene.returnToMenu();
  }

  _layoutElim() {
    const w = this.w;
    const h = this.h;
    this._resizeRect(this.elDim, w, h);
    const x = Math.round((w - EL_W) / 2);
    const y = Math.round(Math.max(4, (h - EL_H) / 2));
    this.elPanel.setPosition(x, y);
    this.elTitle.setPosition(w / 2, y + 18);
    this.elBody.setPosition(w / 2, y + 62);
    const bw = this._elBtnW;
    const by = y + EL_H - 62;
    this.elWatch.setPos(x + 16, by);
    this.elAgain.setPos(x + 16 + bw + 8, by);
    this.elExit.setPos(x + 16 + (bw + 8) * 2, by);
    // izleme çubuğu: altta ortada (eylem şeridi izlerken gizli olduğu için boş)
    const SW = 460;
    const sx = Math.round((w - SW) / 2);
    const sy = h - 52 - Math.max(TOUCH.edgePad, SAFE.bottom);
    this._resizeRect(this.spBar, SW, 52);
    this.spBar.setPosition(sx, sy);
    this.spIc.setPosition(sx + 20, sy + 26);
    this.spText.setPosition(sx + 34, sy + 26);
    this.spExit.setPos(sx + SW - 8 - 60, sy + 4);
    this.spAgain.setPos(sx + SW - 8 - 60 - 10 - 118, sy + 4);
    this.spFollow.setPos(sx + SW - 8 - 60 - 10 - 118 - 10 - 112, sy + 4);
  }

  /** İzleme çubuğundaki TAKİP düğmesinin yazısı. */
  setFollowLabel(on) {
    this.spFollow.setLabel(on ? 'TAKİP: AÇIK' : 'TAKİP: KAPALI');
    this.spFollow.setFill(on ? COLOR.btnActive : COLOR.btn);
  }

  // -------------------------------------------------------------------
  // CANLI SIRALAMA + MAÇ SAATİ + SON DAKİKA BANDI
  // -------------------------------------------------------------------
  _buildRank() {
    this.rkPanel = this._panel(RK_W, 10, 14, PAL.info);
    this.rkPanel.disableInteractive && this.rkPanel.disableInteractive();
    this.rkClockIc = this._icon('clock', 15, THEME.gold, 16);
    this.rkClock = this._text('--:--', 14, PAL_CSS.gold, true, 16).setOrigin(0, 0.5);
    this.rkLabel = this._text('SIRALAMA', 10, PAL_CSS.dim, true, 16).setOrigin(1, 0.5);
    // KATLANIR (Revizyon 39): küçük ekranda varsayılan KAPALI (yalnız saat + sıram); başlığa dokununca 5 satır açılır.
    // Dokunma alanı görünür başlıktan büyüktür (en az 48 px yükseklik).
    this._rkCollapsed = false; // Revizyon 59: kutu hep AÇIK; dokunuş ilk 5 <-> ilk 10 değiştirir
    this._rkMode = rkModeMemo;
    this.rkChev = this._reg(this.scene.add.graphics(), 17);
    this.rkHit = this._rect(RK_W, TOUCH.min, 0xffffff, 0.001, 18, null);
    this.rkHit.setInteractive({ useHandCursor: true });
    this.rkHit.on('pointerdown', () => this._toggleRank());
    this._trackTouch('rank-toggle', () => ({ x: this.rkHit.x, y: this.rkHit.y, w: RK_W, h: TOUCH.min }), () => this.rkHit.visible);
    this.rkSwatch = [];
    this.rkName = [];
    this.rkPct = [];
    for (let i = 0; i < RK_ROWS; i++) {
      this.rkSwatch.push(this._rect(4, 11, THEME.text, 1, 16, null));
      this.rkName.push(this._text('', 10, THEME_CSS.text, false, 16).setOrigin(0, 0));
      this.rkPct.push(this._text('', 10, THEME_CSS.text, true, 16).setOrigin(1, 0));
    }
    this.clBanner = this._reg(
      this.scene.add.text(0, 0, '', {
        fontFamily: FONT,
        fontSize: `${fs(14)}px`,
        fontStyle: '600',
        color: THEME_CSS.text,
        backgroundColor: '#6f4d1c',
        align: 'center',
        padding: { x: 12, y: 5 },
        resolution: RES,
      }),
      31
    );
    this.clBanner.setOrigin(0.5, 0).setVisible(false);
    this._rkAcc = 0;
    this._rkKey = '';
    this._rkRows = 0;
    this._setRankVisible(false);
  }

  _setRankVisible(v) {
    this.rkPanel.setVisible(v);
    this.rkClock.setVisible(v);
    this.rkClockIc.setVisible(v);
    this.rkLabel.setVisible(v);
    this.rkChev.setVisible(v);
    this.rkHit.setVisible(v);
    for (let i = 0; i < RK_ROWS; i++) {
      const on = v && !this._rkCollapsed && i < this._rkRows;
      this.rkSwatch[i].setVisible(on);
      this.rkName[i].setVisible(on);
      this.rkPct[i].setVisible(on);
    }
    if (!v) this.clBanner.setVisible(false);
  }

  /** SIRALAMA başlığına dokunuldu: 5 satırı aç / kapat (seçim hatırlanır). */
  _toggleRank() {
    this._rkMode = this._rkMode === 5 ? 10 : 5;
    rkModeMemo = this._rkMode;
    this._rkKey = '';
    this._refreshRank(this._lastTime || 0);
  }

  /** Açık kutu alt şeride binmesin: sığmayan satırlar kırpılır, BENİM satırım (yapışkan) her zaman kalır. */
  _rankList(list) {
    const max = Math.max(3, Math.floor((this.h - DOCK_H - (TOP_H + 8) - RK_HEAD - 14) / RK_ROW_H));
    if (list.length <= max) return list;
    const mine = list.find((r) => r.isMe);
    const head = list.slice(0, mine && mine.rank > max - 1 ? max - 1 : max);
    if (mine && !head.includes(mine)) head.push(mine);
    return head;
  }

  _fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** Yarım saniyede bir: sıralama satırları + kalan süre + son dakika bandı. */
  _refreshRank(time) {
    const w = this.world;
    const playing = w.phase === 'playing';
    if (!playing) {
      if (this.rkPanel.visible) this._setRankVisible(false);
      return;
    }
    const list = this._rankList(w.getTopOwners(this._rkMode));
    const rem = w.matchRemainingMs();
    const key = `${this._rkMode}|${this._fmtClock(rem === null ? 0 : rem)}|${list.map((r) => `${r.owner}:${r.pct.toFixed(1)}`).join(',')}`;
    const rowsChanged = this._rkRows !== list.length;
    if (key === this._rkKey && !rowsChanged && this.rkPanel.visible) {
      this._pulseClock(time, rem);
      return;
    }
    this._rkKey = key;
    this._rkRows = list.length;
    this.rkPanel.setVisible(true);
    this.rkClock.setVisible(true);
    this.rkClockIc.setVisible(true);
    this.rkLabel.setVisible(true);
    this.rkChev.setVisible(true);
    this.rkHit.setVisible(true);
    // Katlanmış: başlıkta saat + sıram (#N %x); açık: 5 satır
    this._setCached('rkLabel', this.rkLabel, this._rkMode === 10 ? 'İLK 10' : 'İLK 5');
    this.rkLabel.setColor(PAL_CSS.dim);
    this._resizeRect(this.rkPanel, RK_W, this._rkCollapsed ? RK_HEAD : RK_HEAD + 2 + list.length * RK_ROW_H + 4);
    if (this.rkPanel.deco) this.rkPanel.deco.setAccent(rem !== null && rem <= 60000 ? PAL.danger : PAL.info);
    this.rkClock.setText(rem === null ? '--:--' : this._fmtClock(rem));
    this.rkClockIc.setTint(rem !== null && rem <= 60000 ? THEME.red : THEME.gold);
    this.rkClock.setColor(rem !== null && rem <= 60000 ? PAL_CSS.danger : PAL_CSS.gold);
    for (let i = 0; i < RK_ROWS; i++) {
      const r = list[i];
      const on = !!r && !this._rkCollapsed;
      this.rkSwatch[i].setVisible(on);
      this.rkName[i].setVisible(on);
      this.rkPct[i].setVisible(on);
      if (!on) continue;
      const nm = r.name.length > 11 ? `${r.name.slice(0, 10)}…` : r.name;
      this.rkName[i].setText(`${r.rank}. ${nm}`);
      this.rkName[i].setColor(r.isMe ? PAL_CSS.gold : THEME_CSS.text);
      this.rkPct[i].setText(`%${r.pct.toFixed(1)}`);
      this.rkPct[i].setColor(r.isMe ? PAL_CSS.gold : THEME_CSS.text);
      this.rkSwatch[i].setFillStyle(r.color, 1);
    }
    this._layoutRank();
    this._pulseClock(time, rem);
  }

  /** Son 60 sn: banner (lider + süre); son 10 sn: kırmızı yanıp söner. */
  _pulseClock(time, rem) {
    const last = rem !== null && rem <= 60000 && this.world.phase === 'playing';
    if (!last) {
      if (this.clBanner.visible) { this.clBanner.setVisible(false); this._layoutTop(); }
      return;
    }
    const top = this.world.getTopOwners(1)[0];
    const lead = top ? `${top.isMe ? 'BEN' : top.name} %${top.pct.toFixed(1)}` : '';
    const sec = Math.ceil(rem / 1000);
    this.clBanner.setText(`SON ${sec} SANİYE  •  ÖNDE: ${lead}`);
    const hot = sec <= 10;
    this.clBanner.setBackgroundColor(hot && Math.floor(time / 300) % 2 === 0 ? '#b23a34' : hot ? THEME_CSS.redDeep : '#6f4d1c');
    if (!this.clBanner.visible) { this.clBanner.setVisible(true); this._layoutTop(); }
  }

  _layoutRank() {
    const w = this.w;
    // ÜSSÜM düğmesi (48x48) sağ kenarda, SIRALAMA kutusu hemen soluna: ikisi ASLA üst üste binmez
    const x = w - SAFE.right - 8 - SIDE_BTN - 8 - RK_W;
    const y = TOP_H + 8;
    const rows = this._rkCollapsed ? 0 : this._rkRows;
    this._resizeRect(this.rkPanel, RK_W, rows ? RK_HEAD + 2 + rows * RK_ROW_H + 4 : RK_HEAD);
    this.rkPanel.setPosition(x, y);
    this.rkClockIc.setPosition(x + 16, y + RK_HEAD / 2);
    this.rkClock.setPosition(x + 30, y + RK_HEAD / 2);
    this.rkLabel.setPosition(x + RK_W - 24, y + RK_HEAD / 2);
    // Katlama göstergesi: açıkken yukarı, kapalıyken aşağı bakan küçük üçgen
    const cx = x + RK_W - 12;
    const cy = y + RK_HEAD / 2;
    this.rkChev.clear();
    this.rkChev.fillStyle(THEME.textSoft, 1);
    if (this._rkMode === 5) this.rkChev.fillTriangle(cx - 5, cy - 3, cx + 5, cy - 3, cx, cy + 4);
    else this.rkChev.fillTriangle(cx - 5, cy + 3, cx + 5, cy + 3, cx, cy - 4);
    this.rkHit.setPosition(x, y + Math.round((RK_HEAD - TOUCH.min) / 2));
    for (let i = 0; i < RK_ROWS; i++) {
      const ry = y + RK_HEAD + 2 + i * RK_ROW_H;
      this.rkSwatch[i].setPosition(x + 8, ry + 1);
      this.rkName[i].setPosition(x + 16, ry);
      this.rkPct[i].setPosition(x + RK_W - 8, ry);
    }
    this.clBanner.setPosition(w / 2, TOP_H + 6 + (this.connBanner.visible ? 34 : 0) + (this.suddenBanner.visible ? 28 : 0));
  }

  /** Banner görünürlüğü değişince üstteki yığını (toast'lar) yeniden hizalar. */
  _layoutTop() {
    this._layoutRank();
    this._layoutToasts();
  }

  /** Elenmiş (izleyen) oyuncuda alt kontroller / seçim işlemleri gizlenir. */
  _refreshActionDock() {
    if (this.world.phase !== 'playing') return;
    const show = !this.world.eliminated;
    this.dock.setVisible(show);
    this.pctLabel.setVisible(false);
    this.pctIc.setVisible(false);
    this.pctBtns.forEach((b) => b.setVisible(show));
    this._setBuildStripVisible(show);
    this.bombToggle.setVisible(show);
    this._syncHomeButton();
    this.tacticTxt.setVisible(show);
    if (!show) {
      this._closeBuildMenu();
      this._closeBombMenu();
      this._closeEmoteMenu();
      this.scene.cancelBombTargeting();
    }
  }

  _setLeaveVisible(v) {
    [this.lvDim, this.lvPanel, this.lvTitle, this.lvBody].forEach((o) => o.setVisible(v));
    this.lvStay.setVisible(v);
    this.lvLeave.setVisible(v);
  }

  /**
   * Android GERİ tuşu (Revizyon 48). En üstteki katmanı kapatır; hiçbiri yoksa maç sırasında AYRIL onay penceresini açar
   * (uygulama kapanmaz). Lobi / maç sonu ekranında ana menüye döner. Elenme paneli ve eğitim bitiş kartı seçim ister: yutulur.
   * @returns {boolean} tuş işlendi mi (oyun sahnesinde her zaman true: uygulama maçtayken ASLA kapanmaz)
   */
  handleBack() {
    const w = this.world;
    const sc = this.scene;
    if (sc.tutorial && sc.tutorial.cardOpen) return true;     // bitiş kartı: iki düğmeden biri seçilir
    if (this.guideOpen) { this.guide.close(); return true; }
    if (this.leaveOpen) { this.closeLeave(); return true; }   // = DEVAM ET
    if (this.mapOpen) { this.closeMapPanel(); return true; }
    if (this.volPanel && this.volPanel.open) { this.volPanel.setOpen(false); return true; }
    if (this.menuOpen) { this.closeMenu(); return true; }
    if (this.placing) { sc.cancelBuildDrag(); this._closeBuildMenu(); return true; }
    if (this.buildMenuOpen) { this._closeBuildMenu(); return true; }
    if (sc.bombTargeting) { sc.cancelBombTargeting(); return true; }
    if (this.bombMenuOpen) { this._closeBombMenu(); return true; }
    if (this.emoteMenuOpen) { this._closeEmoteMenu(); return true; }
    if (this.elState === 'modal') { this._startSpectate(); return true; } // ELENDİN paneli: geri = İZLE (zararsız); bir sonraki geri AYRIL onayını açar
    if (w.phase === 'playing') { this.openLeave(); return true; }
    sc.returnToMenu(); // lobi / bekleme / maç sonu (LOBİDEN ÇIK ile aynı): ana menü
    return true;
  }

  /** AYRIL düğmesi / Esc: onay penceresini açar (sadece maç sırasında). */
  openLeave() {
    if (this.leaveOpen || this.world.phase !== 'playing') return false;
    this.closeMenu();
    this.scene.cancelBuildDrag();
    this.scene.cancelBombTargeting();
    this._closeBuildMenu();
    this._closeBombMenu();
    this._closeEmoteMenu();
    if (this.volPanel) this.volPanel.setOpen(false);

    const w = this.world;
    const me = w.youOwner;
    const alive = me !== 0 && w.isAlive(me);
    let body;
    if (w.mode === 'ranked') {
      body = alive
        ? `Elenmeden ayrılırsa ${rankedLeavePenalty(w.profile.lp || 0)} LP kaybedilir.`
        : 'Elendi. Ayrılınca sıralamaya göre LP işlenir.';
    } else {
      body = alive
        ? 'Ayrılınca bu maçtan XP kazanılmaz.'
        : 'Elendi. Ana menüye dönülebilir.';
    }
    this.lvBody.setText(body);
    this.lvPanel.deco && this.lvPanel.deco.setAccent(w.mode === 'ranked' && alive ? PAL.gold : PAL.danger);
    this.leaveOpen = true;
    this._setLeaveVisible(true);
    this._layoutLeave();
    return true;
  }

  closeLeave() {
    this.leaveOpen = false;
    this._setLeaveVisible(false);
  }

  _confirmLeave() {
    this.closeLeave();
    this.scene.returnToMenu(); // sunucudan temiz ayrılır + ana menü
  }

  _layoutLeave() {
    const w = this.w;
    const h = this.h;
    this._resizeRect(this.lvDim, w, h);
    const x = Math.round((w - LV_W) / 2);
    const y = Math.round(Math.max(4, (h - LV_H) / 2));
    this.lvPanel.setPosition(x, y);
    this.lvTitle.setPosition(w / 2, y + 18);
    this.lvBody.setPosition(w / 2, y + 58);
    // KAL büyük ve soldaki varsayılan; AYRIL küçük, kırmızı, aralarında >= 16 px
    this.lvLeave.resize(120, 48);
    this.lvStay.resize(LV_W - 36 - 120 - TOUCH.danger - 8, 56);
    this.lvStay.setPos(x + 18, y + LV_H - 62);
    this.lvLeave.setPos(x + LV_W - 18 - 120, y + LV_H - 58);
  }

  // -------------------------------------------------------------------
  // ALEV ÇERÇEVELERİ (lobi listesindeki Mareşaller)
  // -------------------------------------------------------------------
  _animateFlames(time) {
    const show = this.lbPanel.visible && this._marshalRows.length > 0;
    if (!show) {
      if (this._flameDrawn) { this.lbFlame.clear(); this._flameDrawn = false; }
      return;
    }
    const ft = flameTick(this, time);
    if (ft === null) return;
    time = ft;
    this._flameDrawn = true;
    this.lbFlame.clear();
    for (const i of this._marshalRows) {
      const row = this.lbRows[i];
      if (!row || !row.text) continue;
      const rw = Math.max(40, row.width || 120);
      drawFlameFrame(this.lbFlame, row.x - 5, row.y - 2, rw + 10, LB_ROW_H, time, { flameHeight: 8, spacing: 11 });
    }
  }

  // -------------------------------------------------------------------
  // DÜNYA OLAYLARI
  // -------------------------------------------------------------------
  _bindWorld() {
    const w = this.world;
    const on = (evt, fn) => this._unsubs.push(w.on(evt, fn));

    on('phase', () => this._syncPhase());
    on('lobby', () => this._refreshLobby());
    on('toast', (t) => {
      this._toast(t.text, t.kind);
      if (t && typeof t.text === 'string' && /yeterli altın yok/i.test(t.text)) this.denyFx('gold', 0, null); // Revizyon 64
    });
    on('proposal', () => this._refreshProposal());
    on('combat', (e) => {
      const me = this.world.youOwner;
      if ((e.type === 'bomb:warning' || e.type === 'bomb:launch') && e.target === me && e.attacker !== me) {
        this.incoming.set(e.id, e.arriveAt); // uyarı olayı yalnızca hedefe gider (siren + FÜZE GELİYOR)
      } else if (e.type === 'bomb:explode' || e.type === 'bomb:intercepted') {
        this.incoming.delete(e.id);
        if (e.type === 'bomb:explode' && Array.isArray(e.victims) && e.victims.includes(me)) {
          this._hitUntil = this.scene.time.now + 700; // isabet: kısa kırmızı flaş
        }
      }
      if (e.type === 'alliance:formed' || e.type === 'alliance:rejected' || e.type === 'betrayal') {
        this._refreshProposal();
        this._refreshSelection();
      }
    });
    on('suddenDeath', () => this.suddenBanner.setVisible(true));
    on('matchStart', () => {
      this.suddenBanner.setVisible(false);
      this.incoming.clear();
      this._hitUntil = 0;
      this._protWasOn = false;
      this._protEndUntil = 0;
    });
    on('matchEnd', () => {
      this._refreshEnd();
      this._syncPhase();
      this._playResultFx();
    });
    on('connection', () => this._refreshConnection());
    on('profile', () => this._refreshTop(true));
    on('stats', () => this._refreshTop());
    // Bina düştü / yığın değişti: seçili bina kartı (ad, getiri, YIK) hemen yenilenir
    on('buildings', () => { if (this.selTile !== null) this._refreshSelection(); });
    // Savaş gemisi konuşlandı / battı: seçili liman kartı güncellenir
    on('warships', () => { if (this.selTile !== null) this._refreshSelection(); });
    on('cityRecruits', () => { this._troopFlashUntil = performance.now() + 1800; this._troopFlash = null; this._refreshTop(true); });
  }

  _syncPhase() {
    const p = this.world.phase;
    // MENÜ penceresindeki OYUNDAN AYRIL yalnızca maçta görünür
    if (this.menuOpen) this._layoutMenu();
    this._setLobbyVisible(p === 'lobby' || p === 'idle');
    this._setEndVisible(p === 'ended');
    if (p === 'lobby' || p === 'idle') this._refreshLobby();
    if (p === 'ended') this._refreshEnd();
    if (p !== 'playing') {
      this._setRankVisible(false);
      this._cancelElimTimer();
      if (this.elState !== 'none') this._setElimView('none');
      if (this.leaveOpen) this.closeLeave();
      if (this.mapOpen) this.closeMapPanel();
      this.closeMenu();
      this.scene.cancelBuildDrag();
      this._closeBuildMenu();
      this._closeBombMenu();
      this._closeEmoteMenu();
      this.scene.cancelBombTargeting();
      this.suddenBanner.setVisible(false);
    } else {
      this.suddenBanner.setVisible(this.world.suddenDeath);
    }
    this._refreshProposal();
  }

  _setConnStyle(ok) {
    if (this._connOk === ok) return;
    this._connOk = ok;
    this.connBanner.setBackgroundColor(ok ? THEME_CSS.greenDeep : THEME_CSS.gold);
    this.connBanner.setColor(ok ? THEME_CSS.text : THEME_CSS.panel);
  }

  /** 'BAĞLANDI' bandını süresi dolunca kaldırır (her karede çalışır). */
  _tickConnOk(now) {
    if (this._connOkUntil <= 0) return;
    if (now >= this._connOkUntil) {
      this._connOkUntil = 0;
      this.connBanner.setAlpha(1);
      this.connBanner.setVisible(false);
      return;
    }
    const left = this._connOkUntil - now;
    if (!runtime.reduceMotion && left < CONN_FADE_MS) this.connBanner.setAlpha(left / CONN_FADE_MS);
  }

  _refreshConnection() {
    const s = this.world.network.status;
    let text = '';
    if (s === NET_STATUS.RECONNECTING) text = 'Bağlantı koptu. Yeniden bağlanılıyor…';
    else if (s === NET_STATUS.OFFLINE) text = 'Çevrimdışı. Bağlantı yeniden deneniyor…';
    else if (s === NET_STATUS.RESUMING) text = 'Maça yeniden bağlanılıyor…';
    else if (s === NET_STATUS.CONNECTING && this.world.phase !== 'idle') text = 'Sunucuya bağlanılıyor…';
    const diag = text && this.world.network.diagText ? this.world.network.diagText() : '';
    if (diag) text += ` (${diag})`;
    const down = text !== '';
    if (down) {
      this._connWas = true;
      this._connOkUntil = 0;
      this._setConnStyle(false);
      this.connBanner.setText(text);
      this.connBanner.setAlpha(1);
    } else if (this._connWas && this.world.phase !== 'idle') {
      // Bağlantı geri geldi: 1 sn "BAĞLANDI", sonra yumuşakça kaybolur (Hareketi azalt: anında)
      this._connWas = false;
      this._connOkUntil = performance.now() + CONN_OK_MS + (runtime.reduceMotion ? 0 : CONN_FADE_MS);
      this._setConnStyle(true);
      this.connBanner.setText('BAĞLANDI');
      this.connBanner.setAlpha(1);
    } else if (this._connOkUntil === 0) {
      this._connWas = false;
    }
    const showBanner = down || performance.now() < this._connOkUntil;
    this.connBanner.setVisible(showBanner);
    this.connDim.setVisible(down);
    this._refreshLobby();
  }

  // -------------------------------------------------------------------
  // SEÇİM
  // -------------------------------------------------------------------
  /** Sahne, haritada dokunulan karoyu bildirir (null = seçimi kaldır). */
  setSelectedTile(tile) {
    this.selTile = tile;
    this._demolishArm = null; // yeni seçim: YIK onayı sıfırlanır
    this._refreshSelection();
  }

  /** İNŞAYI İPTAL ET: ilk dokunuş onay ister, ikincisi iptal eder (altının %50'si iade). */
  _cancelBuildTap(root, tile) {
    if (this._demolishArm !== root) {
      this._demolishArm = root;
      this._refreshSelection();
      return;
    }
    this._demolishArm = null;
    this.world.requestCancelBuild(tile);
    this._refreshSelection();
  }

  /** YIK düğmesi: ilk dokunuş onay ister, aynı yığına ikinci dokunuş yıkar (yığından BİR bina). */
  _demolishTap(root, tile) {
    if (this._demolishArm !== root) {
      this._demolishArm = root;
      this._refreshSelection();
      return;
    }
    this._demolishArm = null;
    this.world.requestDemolish(tile);
    this._refreshSelection();
  }

  _refreshSelection() {
    const w = this.world;
    const t = this.selTile;
    const show = t !== null && w.phase === 'playing';

    this.selPanel.setVisible(show);
    this.selCardG.setVisible(show);
    if (!show) this._selCardItem = null;
    this.selTitle.setVisible(show);
    this.selTags.setVisible(show);
    this.selLines.forEach((l) => l.setVisible(show));
    this._selExtras.forEach((o) => o.setVisible(false));
    this.selBtns.forEach((b) => b.setVisible(false));
    this.selActions = [null, null, null];
    if (!show) return;

    const map = w.map;
    const o = map.owner[t];
    const mine = w.isMine(o);
    const me = w.youOwner;
    const alive = me !== 0 && w.isAlive(me);

    // ---- Başlık ve bilgi satırları ----
    this.selTitle.setText(mine ? 'Kendi Toprağı' : o === OWNER.NONE ? 'Sahipsiz Toprak' : w.ownerName(o));
    this._selHasId = o !== OWNER.NONE;
    if (o !== OWNER.NONE) {
      this._drawSelectionIdentity(o);
      this._selCardItem = w.ownerCosmetic(o, 'card');
      this.selTroops.setText(`${formatNumber(w.ownerTroops(o))} asker  •  ${map.tileCount[o]} karo`).setVisible(true);
      this.selTroopsIc.setVisible(true);
    }
    const terrain = TERRAIN_NAMES[map.terrain[t]] + (map.isCoastal(t) ? '  •  Kıyı' : '');
    const code = map.building[t];
    const binfo = code ? w.buildingCardInfo(t) : null;
    const bName = binfo ? binfo.label : null;

    const ruin = w.isRuin(t);
    const ruinLeft = ruin ? Math.ceil((map.ruinUntil[t] - w.gameNow()) / 1000) : 0;
    const hint = mine || ruin
      ? ''
      : o === OWNER.NONE
        ? 'Çift dokun: GENİŞLE'
        : w.needsNaval(t) ? 'Çift dokun: ÇIKARMA' : 'Çift dokun veya SALDIR';
    const lines = [terrain, ruin ? `HARABE (bomba krateri) • ${ruinLeft} sn` : bName ? `Bina: ${bName}` : '', hint];

    // Kendi binam (Revizyon 27): kart YALNIZCA bina adı, şu anki getirisi ve YIK içerir (seviye / yükseltme yok)
    const buildingCard = !!(mine && binfo);
    this.selTags.setColor(THEME_CSS.redSoft);
    if (buildingCard) {
      this.selTitle.setText(binfo.constructing ? `${binfo.label}  (İSKELE)` : binfo.label);
      lines[0] = binfo.yield;
      // Yığında hem bitmiş hem inşa halinde bina varsa: hangisinin ne durumda olduğunu söyle
      lines[1] = binfo.pending > 0 && binfo.built > 0 ? `${binfo.built} hazır, ${binfo.pending} inşada` : binfo.pending > 0 ? 'İptalde altının %50\'si iade edilir' : '';
      lines[2] = '';
      if (binfo.id === 'PORT' && binfo.built > 0) {
        // Liman: savaş gemisi (gümrük) durumu
        const wst = w.warshipState(t);
        lines[2] = wst.has ? 'Savaş gemisi konuşlu: gümrük açık' : tradeRiskLine();
      }
      // Revizyon 53: koruma alanı yazısı (haritada işaretli daire)
      if (binfo.id === 'SAM') lines[2] = `Koruma alanı: ${COMBAT_CONFIG.bombs.samRange} karo (haritada daire)  •  füzeleri engeller`;
      else if (binfo.id === 'DEFENSE_POST') lines[2] = `Koruma alanı: ${COMBAT_CONFIG.defensePost.range} karo (haritada daire)  •  düşman kaybı x${COMBAT_CONFIG.defensePost.attackerLossMultiplier}`;
    }
    this.selLines.forEach((l, i) => l.setText(lines[i]));

    const tags = [];
    if (o !== OWNER.NONE && w.isTraitor(o)) tags.push('[HAİN]');
    if (o !== OWNER.NONE && w.isAllied(o)) tags.push('İTTİFAK');
    const info = w.ownerInfo(o);
    if (info && info.isTribe) tags.push('KABİLE');
    else if (info && info.isAI) tags.push('BOT KOMUTAN');
    this.selTags.setText(tags.join('  '));

    // ---- Eylemler ----
    const actions = [];
    const pct = this.selectedPercent;
    if (buildingCard) {
      if (binfo.id === 'PORT' && binfo.built > 0) {
        // SAVAŞ GEMİSİ (Revizyon 35): menzilinden geçen yabancı ticaret gemilerini limanımıza yönlendirir, gümrük alır
        const wst = w.warshipState(t);
        actions.push({
          label: wst.has ? 'SAVAŞ GEMİSİ HAZIR' : `SAVAŞ GEMİSİ ${formatGold(wst.cost)}`,
          enabled: alive && !wst.has,
          fill: COLOR.btnActive,
          fn: () => w.requestWarship(t),
        });
      }
      // YIK iki adımlıdır (yanlışlıkla dokunuş 65K'lık binayı silmesin): ilk dokunuş onay ister, ikincisi yıkar.
      const armed = !!this._demolishArm && this._demolishArm === binfo.root;
      if (binfo.pending > 0) {
        // İSKELE: "İNŞAYI İPTAL ET" altının %50'sini iade eder (aynı iki adımlı onay)
        actions.push({
          label: armed ? 'ONAYLA: DOKUN' : 'İNŞAYI İPTAL ET',
          enabled: alive,
          fill: COLOR.btnDanger,
          fn: () => this._cancelBuildTap(binfo.root, t),
        });
      }
      if (binfo.built > 0) {
        actions.push({
          label: armed && binfo.pending === 0 ? 'ONAYLA: DOKUN' : 'YIK',
          enabled: alive,
          fill: COLOR.btnDanger,
          fn: () => this._demolishTap(binfo.root, t),
        });
      }
    }
    if (!mine) {
      const allied = o !== OWNER.NONE && w.isAllied(o);
      const targetAlive = o === OWNER.NONE || w.isAlive(o);
      const border = w.getBorderOwners().has(o);
      actions.push({
        label: ruin ? 'HARABE (ALINAMAZ)' : o === OWNER.NONE ? `GENİŞLE %${w.expansionPercent(pct)}` : border ? 'SALDIR' : w.needsNaval(t) ? 'ADA: ÇIKARMA GEREKİR' : 'SINIR YOK',
        enabled: alive && targetAlive && border && !allied && !ruin,
        fill: COLOR.btnDanger,
        fn: () => w.requestAttack(o, pct, t),
      });
      if ((map.isCoastal(t) || w.needsNaval(t)) && !ruin) {
        actions.push({
          label: o === OWNER.NONE ? `DENİZ ÇIKARMASI %${w.expansionPercent(pct)}` : 'ÇIKARMA',
          enabled: alive && targetAlive && !allied && w.hasPort(),
          fill: COLOR.btnActive,
          fn: () => w.requestNaval(t, pct),
        });
      }
      if (isPlayerOwner(o) && !isTribeOwner(o)) {
        actions.push(
          allied
            ? { label: 'İTTİFAKI BOZ (İHANET)', enabled: alive, fill: COLOR.btnDanger, fn: () => w.requestAlliance('break', o) }
            : { label: 'İTTİFAK TEKLİF ET', enabled: alive && targetAlive, fill: COLOR.btn, fn: () => w.requestAlliance('propose', o) }
        );
      }
    }
    actions.slice(0, 3).forEach((a, i) => {
      const b = this.selBtns[i];
      b.setVisible(true);
      b.setLabel(a.label);
      b.setFill(a.fill);
      b.setEnabled(a.enabled);
      this.selActions[i] = a.fn;
    });

    // Kart sabit boyutlu; eylem düğmeleri yanında durur
    this._resizeRect(this.selPanel, SEL_W, SEL_PANEL_H);
    this._layoutSelection();
  }

  // -------------------------------------------------------------------
  // YERLEŞİM (landscape + yeniden boyutlandırma)
  // -------------------------------------------------------------------
  layout(w, h) {
    this.w = w;
    this.h = h;

    // Güvenli alan (çentik / gezinme çubuğu): yön değişiminde de bu metot çağrılır, değerler yeniden okunur.
    readSafeInsets();
    const T0 = SAFE.top;
    const L = SAFE.left;
    const R = SAFE.right;
    TOP_H = TOP_BASE + T0;
    ACT_H = h >= 420 ? 72 : h >= 360 ? 64 : 56; // BOMBA / İNŞA kare: ekran alçaldıkça oranlı küçülür (alt sınır 56 >= 44)
    DOCK_H = DOCK_PAD + Math.max(TOUCH.bar, ACT_H) + Math.max(TOUCH.edgePad, SAFE.bottom); // alt kenardan en az 8 px (veya gezinme çubuğu payı) içeride
    RK_W = Math.max(116, Math.min(150, Math.floor(w * 0.19)));

    // Üst çubuk (opak metal şerit + paslı alt kenar)
    this._resizeRect(this.topBg, w, TOP_H);
    this.topDeco.clear();
    this.topDeco.fillStyle(THEME.bevelHi, 0.3);
    this.topDeco.fillRect(0, 0, w, 1);
    this.topDeco.fillStyle(THEME.line, 1);
    this.topDeco.fillRect(0, TOP_H - 2, w, 2);
    this.topDeco.fillStyle(THEME.shadow, 1);
    this.topDeco.fillRect(0, TOP_H, w, 1);

    const cy = T0 + TOP_BASE / 2;
    this.rankCircle.setPosition(L + 26, cy);
    this.rankIcon.setPosition(L + 26, cy);
    this.rankNum.setPosition(L + 26, cy);
    this.rankName.setPosition(L + 48, T0 + 9);
    this.xpBar.setWidth(72);
    this.xpBar.setPos(L + 48, T0 + 36);

    const small = w < 760;
    const chipY = T0 + 5;
    const chipH = TOP_BASE - 10;
    const place = (chip, x, cw) => {
      chip.setPosition(x, chipY);
      this._resizeRect(chip, cw, chipH);
    };

    // Revizyon 59 (Seçenek B): İKİ GRUP. Sol: ASKER · ALTIN · JETON (kaynaklar). Orta: FETİH (hedef), aradan ince ayırıcı çizgi.
    let x = L + (small ? 128 : 140);
    const tW = w >= 900 ? 190 : w >= 760 ? 170 : 124; // Asker çubuğu 170 / 150 / 104 px: geniş ekranda 150-180 aralığı
    place(this.troopChip, x, tW);
    this.troopIc.setPosition(x + 15, T0 + 14);
    this.troopLbl.setPosition(x + 25, T0 + 7);
    this.troopVal.setPosition(x + 9, T0 + 19);
    this.troopBar.setWidth(tW - 20);
    this.troopBar.setPos(x + 9, T0 + 42);
    x += tW + 6;

    const gW = small ? 84 : 104;
    place(this.goldChip, x, gW);
    this.goldIc.setPosition(x + 15, T0 + 14);
    this.goldLbl.setPosition(x + 25, T0 + 7);
    this.goldVal.setPosition(x + 9, T0 + 19);
    this.incomeVal.setPosition(x + 9, T0 + 36); // dakikalık gelir: sayının ALTINDA, küçük ve soluk, her zaman görünür
    this.incomeVal.setAlpha(0.8);
    x += gW + 6;

    // Sağ üst: tek MENÜ düğmesi
    this._layoutRightControls();
    const rightW = this._rightControlsWidth();

    const kW = small ? 88 : 104;
    const showTok = w - rightW - (x + kW + 6) >= 110;
    this._showTokenChip = showTok;
    this.tokenChip.setVisible(showTok);
    if (showTok) {
      place(this.tokenChip, x, kW);
      this.tokenIc.setPosition(x + 15, T0 + 14);
      this.tokenLbl.setPosition(x + 25, T0 + 7);
      this.tokenVal.setPosition(x + 9, T0 + 19);
      const px = x + kW - 17;
      this.tokenPlus.setPosition(px - 9, T0 + 14);
      this.tokenPlusTxt.setPosition(px, T0 + 23);
      this.tokenPlusHit.setPosition(px - 24, chipY - 2);
      x += kW + 6;
    }
    this.tokenIc.setVisible(showTok);
    this.tokenLbl.setVisible(showTok);
    this.tokenVal.setVisible(showTok);
    this.tokenPlus.setVisible(showTok);
    this.tokenPlusTxt.setVisible(showTok);
    this.tokenPlusHit.setVisible(showTok);

    // GRUP AYIRICI + FETİH: kalan genişlikte ortalanır; büyük yüzde, halka ve hedef çentikli çubuk
    const gx = x + 4;
    this.topDeco.fillStyle(THEME.line, 1);
    this.topDeco.fillRect(gx, T0 + 8, 2, TOP_BASE - 16);
    x += 12;
    const xEnd = w - rightW - 4;
    const cW = Math.max(64, Math.min(240, xEnd - x));
    const cX = x + Math.round((xEnd - x - cW) / 2); // iki grup arasındaki kalan alanın ORTASI (sol gruptan sonra, MENÜ'den önce)
    place(this.conqChip, cX, cW);
    const roomy = cW >= 110;
    const ox = roomy ? 44 : 9;
    this.conqIc.setPosition(cX + 15, T0 + 14);
    this.conqLbl.setPosition(cX + ox, T0 + 7);
    this.conqVal.setPosition(cX + ox, T0 + 17);
    this.conqVal.setFontSize && this.conqVal.setFontSize(fs(roomy ? 18 : 14));
    const bW = cW - ox - 10;
    this.conqBar.setWidth(bW);
    this.conqBar.setPos(cX + ox, T0 + 42);
    this.conqLbl.setVisible(roomy);
    this.conqIc.setVisible(false); // halka ikonun yerini alır
    this._conqGeo = { x: cX, y: T0, cw: cW, ring: roomy, rx: cX + 22, ry: T0 + 27, bx: cX + ox, by: T0 + 42, bw: bW };
    this._conqRingKey = '';

    if (this.volPanel) this.volPanel.placeCenter(L, SAFE.top, w - L - R, h - SAFE.top - SAFE.bottom);

    // Seçim paneli
    this._layoutSelection();

    // BAŞPARMAK ÇUBUĞU: tek satır (8 + 56 + alt pay). Sol köşe: yüzdeler · sağ köşe: BOMBA AT + İNŞA · orta: GERİ ÇEK
    const dockTop = h - DOCK_H;
    const row = dockTop + DOCK_PAD;
    this.dock.setPosition(-3, dockTop);
    this._resizeRect(this.dock, w + 6, DOCK_H + 3);
    const dr = dockRowLayout(w, L, R, this.pctBtns.length, ACT_H);
    const pctRow = row + (Math.max(TOUCH.bar, ACT_H) - TOUCH.bar); // % düğmeleri ve GERİ ÇEK alt kenara hizalı
    this._dockRow = dr;
    this.pctLabel.setVisible(false);
    this.pctIc.setVisible(false);
    this.pctBtns.forEach((b, i) => {
      b.resize(dr.pct[i].w, TOUCH.bar);
      b.setPos(dr.pct[i].x, pctRow);
    });
    if (dr.retreat.above) {
      // çok dar ekran: GERİ ÇEK satırın ÜSTÜNE (en az 16 px uzakta) çıkar
      this.attackChip.resize(dr.retreat.w, TOUCH.min);
      this.attackChip.setPos(dr.retreat.x, pctRow - TOUCH.danger - TOUCH.min);
    } else {
      this.attackChip.resize(dr.retreat.w, TOUCH.bar);
      this.attackChip.setPos(dr.retreat.x, pctRow);
    }
    this.bombToggle.resize(dr.bomb.w, dr.bomb.w);
    const actY = row + Math.max(TOUCH.bar, ACT_H) - dr.bomb.w; // kareler alt kenara hizalı
    this.bombToggle.setPos(dr.bomb.x, actY);
    this.buildBtn.resize(dr.build.w, dr.build.w);
    this.buildBtn.setPos(dr.build.x, actY);
    // İŞARET: sağ kenarda, çubuğun hemen üstünde (sağ başparmağın doğal erişimi)
    const ex = w - R - 8 - TOUCH.min;
    const ey = dockTop - TOUCH.gap - TOUCH.min;
    this.emoteBtn.setPos(ex, ey);
    this.emoteBtn.txt.setPosition(ex + TOUCH.min / 2, ey + 37);
    this.emoteIc.setPosition(ex + TOUCH.min / 2, ey + 17);
    // ÜSSÜM: sağ kenar, üst çubuğun altı. SIRALAMA kutusu onun SOLUNDA durur (_layoutRank)
    const hx = w - R - 8 - SIDE_BTN;
    const hy = TOP_H + 8;
    this.homeBtn.setPos(hx, hy);
    this.homeBtn.txt.setPosition(hx + SIDE_BTN / 2, hy + 43);
    this.homeIc.setPosition(hx + SIDE_BTN / 2, hy + 19);
    // HARİTA: ÜSSÜM'ün hemen altında, aynı sütun
    const my = hy + SIDE_BTN + 8;
    this.mapBtn.setPos(hx, my);
    this.mapBtn.txt.setPosition(hx + SIDE_BTN / 2, my + 43);
    this.mapIc.setPosition(hx + SIDE_BTN / 2, my + 19);
    this.mapPanel.layout();
    this._layoutEmoteMenu();
    this._layoutMenu();
    this._layoutBuildMenu();
    // Bomba bekleme çubuğu düğmenin alt kenarında; bilgi yazıları şeridin hemen ÜSTÜNDE (haritanın üzerinde)
    this.bombCdBar.setWidth(dr.bomb.w - 8);
    this.bombCdBar.setPos(dr.bomb.x + 4, actY + dr.bomb.w - 8);
    this.bombFlightTxt.setOrigin(1, 0).setPosition(ex - 8, dockTop - 22);
    this.tacticTxt.setOrigin(0, 0).setPosition(L + 10, dockTop - 22);

    // Bomba menüsü (sağ): sütunlar yan yana; yükseklik alt şeride binmeyecek şekilde ayarlanır
    BB_BTN_H = TOUCH.min;
    BB_BTN_GAP = TOUCH.gap; // ALTIN ile JETON: iki 48 px'lik hedef arası 8 px
    BB_H = BB_HEAD + BB_TOP + BB_BAR_H + 2 * BB_BTN_H + BB_BTN_GAP + BB_PAD;
    const bbx = w - R - 8 - BB_W;
    const bby = TOP_H + 4;
    this._resizeRect(this.bbPanel, BB_W, BB_H);
    this.bbPanel.setPosition(bbx, bby);
    this.bbTitle.setPosition(bbx + 12, bby + 18);
    this.bbLegend.setPosition(bbx + 12 + this.bbTitle.width + 10, bby + 20);
    this.bbLegend.setVisible(this.bombMenuOpen && BB_W - 72 - this.bbTitle.width >= this.bbLegend.width);
    this.bbClose.setPos(bbx + BB_W - 52, bby + 4);
    this.bbRows.forEach((r, i) => {
      const cx = bbx + BB_PAD + 2 + i * (BB_COL_W + BB_COL_GAP);
      const top = bby + BB_HEAD;
      r.stripe.setPosition(cx, top);
      r.plate.setPosition(cx + 2, top + 1);
      r.icon.setPosition(cx + 2 + 14, top + 1 + 14);
      r.name.setScale(1);
      if (r.name.width > BB_COL_W - 38) r.name.setScale((BB_COL_W - 38) / r.name.width);
      r.name.setPosition(cx + 36, top + 1 + 14);
      r.gold.resize(BB_COL_W, BB_BTN_H);
      r.tok.resize(BB_COL_W, BB_BTN_H);
      // BEKLEME / SAM çubuk satırı: ad satırının hemen altı; düğmeler onun altında
      const halfW = Math.floor(BB_COL_W / 2);
      const ry = top + BB_TOP + 1;
      r.cdTxt.setPosition(cx + 2, ry);
      r.cdBar.setWidth(halfW - 6); r.cdBar.setPos(cx + 2, ry + 13);
      r.samTxt.setPosition(cx + halfW + 2, ry);
      r.samBar.setWidth(halfW - 6); r.samBar.setPos(cx + halfW + 2, ry + 13);
      r.cdBar.setRatio(COMBAT_CONFIG.bombs.types[r.id].cooldownMs / 70000);
      r.samBar.setRatio(COMBAT_CONFIG.bombs.types[r.id].interceptChance);
      r.gold.setPos(cx, top + BB_TOP + BB_BAR_H);
      r.tok.setPos(cx, top + BB_TOP + BB_BAR_H + BB_BTN_H + BB_BTN_GAP);
    });

    // Hedefleme düğmeleri (alt orta)
    // ATEŞLE / ONAY düğmesi ile İPTAL arası en az 16 px (yanlış basma yok)
    this.tgFire.setPos(Math.round(w / 2) - TOUCH.danger / 2 - 130, dockTop - 64);
    this.tgCancel.setPos(Math.round(w / 2) + TOUCH.danger / 2, dockTop - 64);
    this.tgBanner.setPosition(w / 2, dockTop - 100);
    this.plConfirm.setPos(Math.round(w / 2) - TOUCH.danger / 2 - 150, dockTop - 64);
    this.plCancel.setPos(Math.round(w / 2) + TOUCH.danger / 2, dockTop - 64);

    // Bantlar
    this.connBanner.setPosition(w / 2, TOP_H + 6);
    this.connDim.setPosition(0, 0);
    this.connDim.setSize(w, h);
    this.suddenBanner.setPosition(w / 2, TOP_H + 6 + (this.connBanner.visible ? 34 : 0));

    // İttifak popup
    const prx = Math.round((w - 340) / 2);
    const pry = TOP_H + 48;
    this.prPanel.setPosition(prx, pry);
    this.prText.setPosition(prx + 14, pry + 12);
    this.prAccept.setPos(prx + 14, pry + 44);
    this.prReject.setPos(prx + 176, pry + 44);

    // Lobi
    this._resizeRect(this.lbDim, w, h);
    const lx = Math.round((w - LB_W) / 2);
    const ly = this._lobbyY();
    this.lbPanel.setPosition(lx, ly);
    this.lbTitle.setPosition(w / 2, ly + 10);
    this.lbCount.setPosition(w / 2, ly + 38);
    this.lbSub.setPosition(w / 2, ly + 90);
    this._layoutLobbyRows();
    this.lbHint.setPosition(w / 2, ly + 114 + LB_ROWS * LB_ROW_H + 22);
    this.lbLeave.setPos(Math.round((w - 180) / 2), ly + LB_H - 52);

    // Maç sonu + AYRIL penceresi
    this._layoutEnd();
    this._layoutLeave();
    this._layoutElim();
    this._layoutRank();

    this._layoutToasts();
  }

  /** Sağ üst: yalnızca MENÜ düğmesi (SES / MÜZ / AYRIL onun içine taşındı). */
  _rightControlsWidth() {
    return 8 + SAFE.right + 60 + 6;
  }

  _layoutRightControls() {
    this.menuBtn.setPos(this.w - SAFE.right - 8 - 60, SAFE.top + 5);
  }

  _layoutSelection() {
    const x = SAFE.left + 10;
    const y = TOP_H + 8;
    this.selPanel.setPosition(x, y);
    this.selCardG.clear();
    if (this._selCardItem) {
      const ci = this._selCardItem;
      drawCardBackdrop(this.selCardG, x + 1, y + 1, SEL_W - 2, Math.max(40, this.selPanel.height - 2), ci.kind, ci.c1, ci.c2);
    }
    this.selTitle.setPosition(this._selHasId ? x + 50 : x + 10, y + 6);
    this.selTroopsIc.setPosition(x + 18, y + 59);
    this.selTroops.setPosition(x + 30, y + 59);
    this.selLines[0].setPosition(x + 10, y + 71);
    this.selLines[1].setPosition(x + 10, y + 88);
    this.selLines[2].setPosition(x + 10, y + 105);
    this.selTags.setPosition(x + 10, y + 120);
    // Eylem düğmeleri kartın YANINDA (altındaki bina şeridine taşmasın)
    this.selBtns.forEach((b, i) => b.setPos(x + SEL_W + 8, y + i * SEL_BTN_STEP));
  }

  _layoutToasts() {
    let y = TOP_H + 8 + (this.suddenBanner.visible ? 30 : 0) + (this.connBanner.visible ? 34 : 0) + (this.clBanner && this.clBanner.visible ? 30 : 0) + 4;
    // Popup açıkken toast'ları aşağı kaydır
    if (this.prPanel.visible) y += 112;
    for (const t of this.toasts) {
      if (!t.obj.visible) continue;
      t.obj.setPosition(this.w / 2, y);
      y += t.obj.height + 4;
    }
  }

  // -------------------------------------------------------------------
  // GÜNCELLEME
  // -------------------------------------------------------------------
  _setCached(key, textObj, value) {
    if (this._cache[key] !== value) {
      this._cache[key] = value;
      textObj.setText(value);
    }
  }

  /**
   * Asker sayısı (Revizyon 62, 1C): küçük değişimler anında; mevcut değerin >= %5'i kadar sıçramalar 300 ms'de yumuşak akar.
   * Hareketi azalt: hep anında. Doğru değer her zaman `getDisplayTroops()`; burada yalnızca gösterilen sayı akar.
   */
  _shownTroops(target, now) {
    const a = this._troopAnim;
    if (runtime.reduceMotion || this._troopShown === undefined) { this._troopAnim = null; this._troopShown = target; return target; }
    if (a) {
      if (target !== a.to) a.to = target; // hedef akarken değişir (üretim): t0 SIFIRLANMAZ, yoksa sayaç donar
    } else {
      const base = Math.max(100, this._troopShown);
      if (Math.abs(target - this._troopShown) >= 0.05 * base) this._troopAnim = { from: this._troopShown, to: target, t0: now };
      else { this._troopShown = target; return target; }
    }
    const an = this._troopAnim;
    const k = Math.min(1, (now - an.t0) / TROOP_TWEEN_MS);
    const e = 1 - (1 - k) * (1 - k);
    this._troopShown = Math.round(an.from + (an.to - an.from) * e);
    if (k >= 1) { this._troopAnim = null; this._troopShown = an.to; }
    return this._troopShown;
  }

  _drawTroops(now) {
    const w = this.world;
    const real = w.getDisplayTroops();
    const troops = this._shownTroops(real, now);
    // Revizyon 93: haritadaki asker yazısı da AYNI sayıyı gösterir (iki ayrı hız yerine tek kaynak)
    w.shownTroops = troops; w.shownTroopsAt = performance.now();
    const max = w.stats.max;
    this._setCached('troops', this.troopVal, `${formatNumber(troops)} / ${formatNumber(max)}`);
    // Şehir bitince asker sayısı kısa süre yeşil yanar (Revizyon 36: etkiyi hissettir)
    const flash = now < (this._troopFlashUntil || 0);
    if (this._troopFlash !== flash) { this._troopFlash = flash; this.troopVal.setColor(flash ? THEME_CSS.greenSoft : THEME_CSS.text); }
    const troopRatio = max > 0 ? troops / max : 0;
    this.troopBar.setRatio(troopRatio);
    // Revizyon 59: dolmaya yakın kehribar (>=85%), dolunca kırmızı
    const tFill = troopRatio >= 0.999 ? THEME.red : troopRatio >= 0.85 ? THEME.gold : COLOR.troops;
    if (this._troopBarFill !== tFill) { this._troopBarFill = tFill; this.troopBar.fg.setFillStyle(tFill, 1); }
  }

  _refreshTop(force = false) {
    const w = this.world;
    const rank = w.getRank();
    this._setCached('rankNum', this.rankNum, String(rank.rankIndex + 1));
    this._setCached('rankName', this.rankName, rank.rankName);
    if (this._rankIconIdx !== rank.rankIndex) {
      this._rankIconIdx = rank.rankIndex;
      setIcon(this.rankIcon, rankIconId(rank.rankIndex), THEME.text);
    }
    this.xpBar.setRatio(rank.progress);

    // Ranked maçta fetih kutusu amber "RANKED" etiketi taşır
    const ranked = w.mode === 'ranked' && w.phase === 'playing';
    const tgt = w.winConquestPercent || GAME_RULES.winConquestPercent;
    this._setCached('conqLbl', this.conqLbl, ranked ? `DERECELİ • HEDEF %${tgt}` : `FETİH • HEDEF %${tgt}`);
    this.conqLbl.setColor(ranked ? PAL_CSS.gold : PAL_CSS.dim);
    if (this._conqRanked !== ranked) {
      this._conqRanked = ranked;
      if (this.conqChip.deco) this.conqChip.deco.setAccent(ranked ? PAL.gold : PAL.warn);
    }

    this._drawTroops(performance.now());

    const me = w.youOwner;
    const pct = me ? w.map.getConquestPercent(me) : 0;
    const target = w.winConquestPercent || GAME_RULES.winConquestPercent;
    this._setCached('conq', this.conqVal, `%${pct.toFixed(1)}`);
    this.conqBar.setRatio(pct / target);
    if (this._conqGeo) this._drawConquest(pct, target);

    // Aktif saldırı çipi
    const n = w.attacks.size;
    const showChip = n > 0 && w.phase === 'playing';
    this.attackChip.setVisible(showChip);
    if (showChip) this._refreshRetreatLabel(); else this._retreatArmUntil = 0;

    // Alt kontroller sadece maçta
    const playing = w.phase === 'playing';
    const acting = playing && !w.eliminated; // elenen oyuncunun eylem şeridi gizlenir (izleme)
    this.dock.setVisible(acting);
    this.pctLabel.setVisible(false);
    this.pctIc.setVisible(false);
    this.pctBtns.forEach((b) => b.setVisible(acting));
    if (acting) this._refreshPctLabels();
    this._setBuildStripVisible(acting);
    this.bombToggle.setVisible(acting);
    this._syncHomeButton();
    this.tacticTxt.setVisible(acting);
    if (!acting) this._closeEmoteMenu();
    if (!playing) this.attackChip.setVisible(false);

    if (force) this._refreshPercentButtons();
  }

  /**
   * "BOMBA AT" butonu: bekleme sırasında kalan saniye ("BOMBA 14s") ve dolan çubuk,
   * havada 3 füze varken "FÜZE 3/3" uyarısı. Her karede çalışır (ucuz, önbellekli).
   */
  _refreshBombButton(time) {
    const w = this.world;
    const playing = w.phase === 'playing';
    const left = playing ? w.bombCooldownLeftMs() : 0;
    const flying = playing ? w.bombsInFlight() : 0;
    const max = COMBAT_CONFIG.bombs.maxInFlight;
    const total = Math.max(1, w.bombState.cooldownMs); // ortak kilit: son atılan bombanın süresi

    let label = 'BOMBA AT';
    let fill = COLOR.btnDanger;
    if (left > 0) {
      label = `BOMBA ${Math.ceil(left / 1000)}s`;
      fill = COLOR.btn;
    } else if (flying >= max) {
      label = `FÜZE ${flying}/${max}`;
      fill = THEME.violetDeep;
    }
    this.bombToggle.setLabel(label);
    if (this._bombFill !== fill) {
      this._bombFill = fill;
      this.bombToggle.setFill(fill);
    }

    this.bombCdBar.setVisible(playing && left > 0);
    if (left > 0) this.bombCdBar.setRatio(1 - left / total);

    const showFlight = playing && flying > 0;
    this.bombFlightTxt.setVisible(showFlight);
    if (showFlight) {
      this._setCached('flight', this.bombFlightTxt, `FÜZE ${flying}/${max} YOLDA`);
      const full = flying >= max;
      this.bombFlightTxt.setColor(full ? THEME_CSS.redSoft : THEME_CSS.goldSoft);
      // Dolunca yanıp söner
      this.bombFlightTxt.setAlpha(full ? 0.65 + 0.35 * Math.sin(time / 120) : 1);
    }
  }

  // -------------------------------------------------------------------
  // EKONOMİ GERİ BİLDİRİMİ (Revizyon 64, Bölüm 5)
  // -------------------------------------------------------------------
  /** Ekran koordinatlı ekonomi efektleri (tembel kurulur; nesneler HUD kamerasında kalır). */
  get econ() {
    if (!this._econ) this._econ = new EconomyFx(this.scene, { reg: (o, d) => this._reg(o, d), audio: this.audio, depth: 61 });
    return this._econ;
  }

  /** Sayaç metninin altındaki / üstündeki ekran noktası. */
  _anchor(txt, below = true) {
    const w = txt.width || 0;
    const h = txt.height || 0;
    const ox = txt.originX !== undefined ? txt.originX : 0;
    const oy = txt.originY !== undefined ? txt.originY : 0;
    return { x: txt.x + w * (0.5 - ox), y: txt.y + (below ? h * (1 - oy) + 10 : -h * oy - 6) };
  }

  /** Kazanç: ilgili sayaç "tık" yapar (yazı / para dünyada çizilir). */
  econGain(kind = 'gold') {
    this.econ.tick(kind === 'token' ? this.tokenVal : this.goldVal);
  }

  /** Harcama: sayacın altında "-55K" aşağı düşer; 800 ms içindekiler tek yazıda toplanır. */
  _econSpend(kind, amount, lead = true) {
    if (!(amount > 0)) return;
    const txt = kind === 'token' ? this.tokenVal : this.goldVal;
    const a = this._anchor(txt, true);
    this.econ.spend(a.x, a.y, `-${shortNum(amount)}`);
    if (lead && this.audio) this.audio.play('spend');
  }

  /** Altın / jeton hedef değerinin DÜŞTÜĞÜ anı yakalar (inşa, bomba, bina satın alma...). */
  _watchSpend(now) {
    const w = this.world;
    if (!w || !w.profile) return;
    const phase = w.phase;
    const gold = typeof w.getDisplayGold === 'function' ? w.getDisplayGold() : 0;
    const tok = (w.profile && w.profile.tokens) || 0;
    if (phase !== 'playing') { this._spendBase = null; this._spendPhase = phase; return; }
    if (!this._spendBase || this._spendPhase !== phase) { this._spendBase = { gold, tok }; this._spendPhase = phase; return; }
    const dg = this._spendBase.gold - gold;
    const dt = this._spendBase.tok - tok;
    this._spendBase = { gold, tok };
    if (dg >= 1) { const m = this._spendMerge.add('gold', dg, now); if (m) this._econSpend('gold', m.show, true); }
    if (dt >= 1) { const m = this._spendMerge.add('token', dt, now); if (m) this._econSpend('token', m.show, true); }
    for (const f of this._spendMerge.flush(now)) this._econSpend(f.key, f.amount, false);
  }

  /**
   * Yetersiz kaynak: düğme (ve sayaç) 240 ms'de 3 kez ±4 px sallanır, sayaç tek sefer kızarır, eksik miktar küçük kırmızı yazıyla,
   * kısa alçak ret sesi. Hareketi azalt: sallanma yok (renk + yazı + ses kalır).
   * @param {'gold'|'token'} kind
   * @param {number} missing  eksik miktar (0 = yazı yok)
   * @param {object} [btn]    _button nesnesi
   */
  denyFx(kind = 'gold', missing = 0, btn = null) {
    const txt = kind === 'token' ? this.tokenVal : this.goldVal;
    const e = this.econ;
    const objs = [];
    if (btn) objs.push(btn.bg, btn.txt, btn.icon);
    objs.push(txt);
    e.shake(objs);
    e.flashColor(txt);
    if (missing > 0) {
      const a = btn && btn.bg ? { x: btn.bg.x + btn.w / 2, y: btn.bg.y - 4 } : this._anchor(txt, true);
      e.spend(a.x, a.y, `-${shortNum(missing)} eksik`);
    }
    if (this.audio) this.audio.play('deny');
  }

  /** Altın / Jeton sayıları sunucudan gelen değere akıcı yaklaşır (anlık sıçrama yok). */
  _easeTop(delta) {
    const w = this.world;
    const k = Math.min(1, delta / 140);
    const step = (cur, target) => (Math.abs(target - cur) < 0.5 ? target : cur + (target - cur) * k);

    this._dGold = step(this._dGold, w.getDisplayGold());
    this._dTokens = step(this._dTokens, w.profile.tokens);
    this._setCached('gold', this.goldVal, formatNumber(this._dGold));
    this._setCached('tokens', this.tokenVal, formatNumber(this._dTokens));

    const inc = w.phase === 'playing' ? Math.floor(w.stats.income || 0) : 0;
    this._setCached('income', this.incomeVal, `+${formatNumber(inc)}/dk`); // her zaman görünür (0 iken de)
  }

  update(time, delta) {
    if (this.mapPanel && this.mapPanel.open) this.mapPanel.tick(time);
    this._accTop += delta;
    this._accSel += delta;
    this._easeTop(delta);
    this._watchSpend(time);
    this._lastTime = time;
    this._refreshBombButton(time);
    this._refreshEmoteButton();
    this._refreshAlarm(time);
    this._refreshProtection();
    this._tickConnOk(performance.now());
    if (this._troopAnim) this._drawTroops(performance.now()); // akış sırasında her karede
    this._refreshTargeting();
    this._refreshPlacing();
    this._animateFlames(time);

    if (this._accTop >= 120) {
      this._accTop = 0;
      this._refreshTop();
    }
    if (this._accSel >= 450) {
      this._accSel = 0;
      this._refreshSelection();
      this._refreshBuildStrip();
      this._refreshBombMenu();
      this._refreshTactic();
      this._refreshProposal();
    }
    this._rkAcc += delta;
    if (this._rkAcc >= 500) {
      this._rkAcc = 0;
      this._refreshRank(time);
    }

    // Toast ömrü: 3.2 sn, son 0.6 sn'de solar
    const now = time;
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const t = this.toasts[i];
      const age = now - t.born;
      if (age > 3200) {
        this._dropToast(t);
        this.toasts.splice(i, 1);
      } else {
        t.obj.setAlpha(age > 2600 ? 1 - (age - 2600) / 600 : 1);
      }
    }
    this._layoutToasts();
    this.suddenBanner.setPosition(this.w / 2, TOP_H + 6 + (this.connBanner.visible ? 34 : 0));
  }

  destroy() {
    if (this._econ) { this._econ.destroy(); this._econ = null; }
    for (const off of this._unsubs) off();
    this._unsubs = [];
    if (this.volPanel) this.volPanel.destroy();
    this.volPanel = null;
    if (this.report) this.report.destroy(); // Maç Raporu paneli
    this.report = null;
    if (this.guide) this.guide.close(); // Rehber penceresi
    this.guide = null;
    for (const o of this.objs) {
      if (o && o.destroy) o.destroy();
    }
    this.objs.clear();
    this.toasts = [];
  }
}
