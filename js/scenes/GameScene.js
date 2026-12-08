// =====================================================================
// VANTAGE: World PvP - js/scenes/GameScene.js
// Haritanın ekrana çizilmesi, kamera (zoom/pan), dokunmatik karo seçimi,
// bina simgeleri, bölge etiketleri ve deniz çıkarması animasyonları.
//
// PERFORMANS:
//   - Tüm harita TEK bir canvas dokusuna (240x95 piksel) çizilir ve
//     NEAREST filtreyle büyütülür. Değişen karolar sadece ilgili
//     piksellere yazılır; doku kare başına en fazla bir kez yüklenir.
//   - HUD ayrı bir UI kamerasında çizilir (zoom'dan etkilenmez).
//   - Bölge etiketleri havuzdan gelir, 400 ms'de bir güncellenir.
//
// DOKUNMATİK KONTROLLER:
//   - 1 parmak sürükle: kaydır (pan)
//   - 2 parmak: yakınlaştır / uzaklaştır (pinch) ve kaydır
//   - Kısa dokunuş: karo seç (HUD'da eylemler açılır)
//   - Fare: sürükle + tekerlek ile zoom (masaüstü test)
// =====================================================================
import Phaser from 'phaser';
import { TOUCH } from '../ui/Layout.js';
import {
  MAP_WIDTH,
  MAP_HEIGHT,
  MAP_SIZE,
  TERRAIN,
  OWNER,
  BUILDING_ID_BY_CODE,
  BUILDING_CODE,
  BUILDING_SIZE,
  BUILDING_SIZE_BY_CODE,
} from '../systems/Map.js';
import { BUILDINGS, stackBadgeText } from '../config.js';
import { formatNumber, formatGold } from '../systems/ClientWorld.js';
import { COMBAT_CONFIG } from '../systems/Combat.js';
import { TRADE_CONFIG } from '../systems/Trade.js';
import { seaRoute, routePoint } from '../systems/SeaPath.js';
import { HUD } from '../ui/HUD.js';
import { drawFlameFrame } from '../ui/Neon.js';
import { flameTick, runtime } from '../ui/UiRuntime.js';
import { PAL } from '../ui/Plates.js';
import { plateWorldScale, plateFade, shortRankLabel, shortName } from '../ui/PlateMetrics.js';
import { drawNameFrame, drawEmblemBadge, PATTERN_KINDS, drawShipHull } from '../ui/CosmeticArt.js';
import { EMOJI_FONT } from '../ui/Widgets.js';
import { getFlag, drawFlag } from '../data/flags.js';
import { Effects, BOMB_STYLE } from '../ui/Effects.js';
import { MapRenderer } from '../ui/MapRenderer.js';
import { THEME, THEME_CSS, TERRAIN_COLORS, FONT_FAMILY } from '../ui/Theme.js';
import { drawIcon, makeIcon, setIcon, BUILDING_ICON } from '../ui/Icons.js';
import { getEmote, emoteLook } from '../data/emotes.js';
import { getCosmetic, isPrestigeItem } from '../data/cosmetics.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { Tutorial } from '../ui/Tutorial.js';

const TILE = 8;                         // 1 karo = 8 dünya pikseli
// Gemi gövdesi sanal kutuda (72x44) çizilir, ölçekle küçültülür (kozmetik süsleri bu kutuya göre tasarlıdır)
const SHIP_BOX_W = 72;
const SHIP_BOX_H = 44;
const TRADE_SHIP_SCALE = 0.34;
const WARSHIP_SCALE = 0.5;
const WORLD_W = MAP_WIDTH * TILE;
const WORLD_H = MAP_HEIGHT * TILE;
const MAX_ZOOM = 6;
const CAMERA_MARGIN = 80;               // harita kenarından taşabilecek pay (dünya px)
const TAP_MAX_MS = 400;
const TAP_MAX_MOVE = TOUCH.tapSlop;     // piksel: 10 px'den fazla kayan parmak KAYDIRMA sayılır, karo seçilmez
const DOUBLE_TAP_MS = 450;              // çift dokunuş penceresi (ikinci dokunuş = eylem)
const DOUBLE_TAP_DIST = 34;             // iki dokunuş arası en fazla mesafe (px)

// Arazi renkleri (r,g,b)
// Taktiksel Karanlık: arazi sönük/soğuk, oyuncu renkleri öne çıksın (bkz. ui/Theme.js)
const TERRAIN_RGB = Object.freeze({
  [TERRAIN.WATER]: TERRAIN_COLORS.water,
  [TERRAIN.PLAIN]: TERRAIN_COLORS.plain,
  [TERRAIN.HIGHLAND]: TERRAIN_COLORS.highland,
  [TERRAIN.STRAIT]: TERRAIN_COLORS.strait,
  shallow: TERRAIN_COLORS.waterShallow, // sığ su (kıyı bandı)
  depthTiles: THEME.waterDepthTiles,
  shore: TERRAIN_COLORS.shore,          // kumsal
  shoreMix: THEME.shoreMix,
});

// Harita bina ikonu renkleri: HUD bina kartlarıyla AYNI (BUILDINGS[id].color)
const BUILDING_STYLE = Object.freeze({
  CITY: { color: BUILDINGS.CITY.color, shape: 'city' },
  FACTORY: { color: BUILDINGS.FACTORY.color, shape: 'factory' },
  DEFENSE_POST: { color: BUILDINGS.DEFENSE_POST.color, shape: 'post' },
  SAM: { color: BUILDINGS.SAM.color, shape: 'sam' },
  PORT: { color: BUILDINGS.PORT.color, shape: 'port' },
  MISSILE_SILO: { color: BUILDINGS.MISSILE_SILO.color, shape: 'silo' },
});

// Unvan yazı renkleri (nadirliğe göre)
const TITLE_CSS = Object.freeze({ common: THEME_CSS.textSoft, rare: THEME_CSS.iceSoft, epic: '#c4b5fd', legendary: '#ffd37a' }); // epic / legendary = prestij: parlak kalır

// Toprak deseni türleri (cosmetics.js -> PATTERNS ile aynı; dizin + 1 = _ownerPattern değeri)

// ZOOM LOD (Revizyon 28): uzaklaşınca yalnızca renkli bölgeler, yaklaşınca bina ve ayrıntılar.
//   0 = BÖLGE : renkli toprak + sınır + isim etiketleri (bina / yığın rozeti / krater / arazi dokusu çizilmez)
//   1 = BİNA  : + binalar, yığın rozetleri, kraterler, kıyı gölgesi ve köpüğü
//   2 = DETAY : + orman / çöl / dağ dokusu
// Eşikler ekrandaki karo boyutundan gelir (1 karo = 8 * zoom piksel). Titremesin diye histerezis vardır:
// seviye YÜKSELİRKEN eşik, DÜŞERKEN eşik - LOD.hyst kullanılır.
export const LOD = Object.freeze({ buildZoom: 0.75, detailZoom: 1.4, hyst: 0.06 });

/** Zoom'a göre LOD seviyesi (0-2). prev verilirse histerezis uygulanır. */
export function lodFor(zoom, prev = -1) {
  const down = prev >= 0 ? LOD.hyst : 0;
  const b = prev >= 1 ? LOD.buildZoom - down : LOD.buildZoom;
  const d = prev >= 2 ? LOD.detailZoom - down : LOD.detailZoom;
  if (zoom >= d) return 2;
  if (zoom >= b) return 1;
  return 0;
}

const DRAG_TOUCH_OFFSET = 56;           // parmak binayı örtmesin: hayalet parmağın üstünde durur
const DRAG_EDGE_PAN = 56;               // ekran kenarına bu kadar yaklaşınca harita kayar (px)
const DRAG_PAN_SPEED = 360;             // ekran px / sn
const DRAG_REASONS = Object.freeze({
  out_of_bounds: 'Bina harita dışına taşıyor.',
  water: 'Bina suya taşıyor.',
  not_owner: 'Binanın tüm alanı sizin toprağınız olmalı.',
  occupied: 'Bu alanda başka bir bina var.',
  ruins: 'Bomba krateri: bu bölge bir süre inşa edilemez.',
  not_coastal: 'Liman kıyıya kurulmalı.',
  not_enough_gold: 'Yeterli altın yok.',
});

export class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' });
  }

  /** MenuScene'den { mode: 'casual' | 'ranked' } gelir. */
  init(data) {
    this.matchMode = data && data.mode === 'ranked' ? 'ranked' : 'casual';
  }

  // -------------------------------------------------------------------
  // OLUŞTURMA
  // -------------------------------------------------------------------
  create() {
    this.network = this.registry.get('network');
    this.world = this.registry.get('world');
    this.settings = this.registry.get('settings') || null; // Revizyon 35: kalite / ısı koruması / ekranı açık tut

    this._unsubs = [];
    this._pointers = new Map();
    this._pinch = null;
    this._tapCancelled = false;
    this.selectedTile = null;
    this.labelPool = new Map();
    this.platePool = new Map(); // isim plakası: rütbe, amblem, bayrak, çerçeve (etiketin arkasında)
    this._badgePool = [];       // yığın rozeti metinleri ("ŞEHİR x3")
    this._badgeList = [];
    this._emotes = new Map();   // Askeri İşaret: sahip -> { box, back, icon, id, age, active, cx, cy }
    this._viewDirty = true;     // kamera kutusu değişti mi (sunucuya işaret süzgeci için bildirilir)
    this._viewAcc = 1000;       // son bildirimden beri geçen ms (en fazla 1/sn)
    this._animPlates = new Set(); // animasyonlu çerçeve / alev taşıyan plakalar
    this._lastTap = null;
    this._buildingsDirty = true;
    this._labelAcc = 0;
    this._focusedOnce = false;
    this.followLeader = true;  // elendikten sonra: kamera lideri izler
    this._glide = null;        // yumuşak kamera geçişi { fx, fy, fz, tx, ty, tz, t, ms }
    this._followAcc = 0;
    this._followOwner = 0;
    this._followTile = null;
    this.bombTargeting = null; // { bomb, payWith, tile, valid, locked }
    this.buildDrag = null;     // { id, pointerId, tile, root, valid, reason, overUi }
    this._ruinsDirty = true;
    this._ruinAcc = 0;
    this._lastRipple = 0;
    this._cnt = new Uint32Array(256);  // etiket hesabı için yeniden kullanılan tamponlar
    this._sx = new Float64Array(256);
    this._sy = new Float64Array(256);
    this._lastGoldText = 0;
    this._lastGainTile = -1;
    this._pendingGold = 0;

    this.lod = 2;               // zoom'dan gelen detay seviyesi (histerezisli)
    this._shownLod = -1;        // ekrana uygulanan seviye (sürükle-bırak / bomba hedeflemede en az 1)
    this._ownFrameOwner = -1;   // parlak kendi-bölge çerçevesinin sahibi
    this._homePulse = null;     // "Üssüme Dön" halkaları { x, y, t }

    this._applyMapTheme(); // yalnızca benim ekranım: kuşandığım harita teması
    this._ownerPattern = new Uint8Array(256); // sahip -> toprak deseni (0 = yok)
    this.zoom = 1;
    this.camCx = WORLD_W / 2;
    this.camCy = WORLD_H / 2;

    // İkinci kamera: sadece HUD'u çizer (zoom / kaydırmadan etkilenmez)
    this.uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCam.setName('ui');
    fadeIn(this); // sahne açılışında yumuşak solma

    this._createWorldObjects();
    this._recomputeMinZoom();
    this.zoom = this.minZoom;
    this._applyCamera();

    this.fx = new Effects(this, (obj, depth) => this._addWorld(obj, depth));
    this.hud = new HUD(this, this.world, (obj) => this.cameras.main.ignore(obj));
    // İlk maç rehberi: yalnızca hesabın ilk normal maçında çalışır (bkz. ui/Tutorial.js)
    this.tutorial = new Tutorial(this, this.hud, this.world, this.matchMode);

    this._bindInput();
    this._bindWorld();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
    if (this.settings) {
      this.settings.startPlay(this.time ? this.time.now : 0);
      // Isı koruması oyun sırasında kaliteyi düşürürse harita ayrıntısı hemen yenilenir
      this._unsubs.push(this.settings.on('effective', () => { this._shownLod = -1; if (this.mapRenderer) this._updateLod(); }));
    }

    // Esc: AYRIL onay penceresi (masaüstü kolaylığı)
    this._onEsc = () => { if (this.hud) this.hud.openLeave(); };
    if (this.input.keyboard && this.input.keyboard.on) this.input.keyboard.on('keydown-ESC', this._onEsc);

    // Bağlan ve lobiye gir (Ranked / Casual)
    this.network.connect();
    this.world.joinLobby(this.matchMode || 'casual');
  }

  /** Dünya nesnesi oluşturur ve UI kamerasından gizler. */
  _addWorld(obj, depth) {
    obj.setDepth(depth);
    this.uiCam.ignore(obj);
    return obj;
  }

  // -------------------------------------------------------------------
  // KOZMETİK: HARİTA TEMASI (yalnızca sahibi görür) + TOPRAK DESENİ (herkes görür)
  // -------------------------------------------------------------------
  /** Kuşandığım harita temasına göre arazi renkleri ve kamera zemini. */
  _applyMapTheme() {
    const eq = (this.world.profile && this.world.profile.equippedCosmetics) || {};
    const item = getCosmetic(eq.maptheme);
    const c = item && item.colors ? item.colors : null;
    const rgb = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    this._terrainRgb = c
      ? {
        [TERRAIN.WATER]: rgb(c.water),
        [TERRAIN.PLAIN]: rgb(c.plain),
        [TERRAIN.HIGHLAND]: rgb(c.highland),
        [TERRAIN.STRAIT]: rgb(c.strait),
        // Sığ su: temada yoksa deniz renginin açılmış hâli; kumsal yalnızca temada tanımlıysa
        shallow: c.shallow !== undefined ? rgb(c.shallow) : rgb(c.water).map((v) => v + (255 - v) * 0.2),
        depthTiles: THEME.waterDepthTiles,
        shore: c.shore !== undefined ? rgb(c.shore) : null,
        shoreMix: c.shore !== undefined ? THEME.shoreMix : 0,
      }
      : TERRAIN_RGB;
    this.cameras.main.setBackgroundColor(c ? c.bg : THEME.mapBg);
  }

  // -------------------------------------------------------------------
  // HARİTA GÖRSELİ (Revizyon 36-9): çizimin tamamı js/ui/MapRenderer.js içindedir. Sahne yalnızca
  // "hangi karolar değişti / hangi renkler" bilgisini iletir; boyama parça (chunk) kuyruğunda ve
  // kare başına zaman bütçesiyle yapılır, hiçbir şey her karede yeniden hesaplanmaz.
  // -------------------------------------------------------------------
  /** Tüm bölgeyi yeniden boya (snapshot / maç başı / desen değişimi). */
  _repaintAll() {
    if (this.mapRenderer) this.mapRenderer.paintAll(this.world.ownerRGB);
  }

  /** Sahipliği değişen karolar: yalnızca etkilenen parçalar kuyruğa girer. */
  _repaintTiles(list) {
    if (this.mapRenderer) this.mapRenderer.paintTiles(list, this.world.ownerRGB);
    this._rippleFor(list);
  }

  /** Sahiplik değişince değişimin ortasından sahibin renginde yayılma dalgası. */
  _rippleFor(list) {
    if (!this.fx || !list.length) return;
    if (this.time.now - this._lastRipple < 250) return; // sürekli savaşta dalga sayısını sınırla
    this._lastRipple = this.time.now;
    const map = this.world.map;
    const pick = [list[0], list[list.length >> 1]];
    for (const t of pick) {
      const o = map.owner[t];
      if (o === OWNER.NONE || map.terrain[t] === TERRAIN.WATER) continue;
      const trail = this.world.ownerCosmetic(o, 'trail');
      this.fx.wave(t, trail ? trail.color : this._ownerColor(o), this.time.now);
      return;
    }
  }

  // -------------------------------------------------------------------
  // DÜNYA NESNELERİ
  // -------------------------------------------------------------------
  _createWorldObjects() {
    // Organik harita: su + köpük + kara (kamuflaj doku, iç gölge, sınır) + kendi halkam, tek renderer'da
    this.mapRenderer = new MapRenderer(this, this.world.map, (obj, depth) => this._addWorld(obj, depth), { table: this._terrainRgb });
    this._syncBorderStyles();
    this.mapRenderer.paintAll(this.world.ownerRGB);
    this.mapRenderer.boostBudget(this.time ? this.time.now : 0, 1200); // açılışta ilk kareler daha hızlı boyanır
    this.ruinGfx = this._addWorld(this.add.graphics(), 1);   // bomba kraterleri (harabe)
    this.buildGfx = this._addWorld(this.add.graphics(), 2);
    this.consGfx = this._addWorld(this.add.graphics(), 2.2); // inşa ilerleme çubukları (her karede değil, 150 ms'de bir)
    this._consAcc = 0;
    this._consDrawn = false;
    this.ghostGfx = this._addWorld(this.add.graphics(), 7);  // sürükle-bırak bina hayaleti
    this.homeGfx = this._addWorld(this.add.graphics(), 4.4); // "Üssüme Dön" halkaları
    this.shipLayerDepth = 3;
  }

  /**
   * Çok karolu bina çizimi: zemin plakası + türe özgü simge.
   * (px, py) = kaplama alanının sol-üst dünya koordinatı, size = karo cinsinden kenar.
   */
  _drawBuildingShape(g, id, px, py, size, alpha = 1, accent = THEME.text, theme = null) {
    const style = BUILDING_STYLE[id];
    const W = size * TILE;
    const cx = px + W / 2;
    const cy = py + W / 2;

    // Plaka: koyu zemin + sahip renginde ince kenar
    // Bina teması (kozmetik): yalnızca plaka rengi ve parıltı; bina SİMGESİ standart kalır
    g.fillStyle(theme ? theme.plate : THEME.shadow, 0.88 * alpha);
    g.fillRect(px + 0.5, py + 0.5, W - 1, W - 1);
    g.lineStyle(1, theme ? theme.glow : accent, 0.9 * alpha);
    g.strokeRect(px + 0.5, py + 0.5, W - 1, W - 1);
    if (theme) {
      g.lineStyle(1, accent, 0.5 * alpha); // sahibin rengi ince iç çizgi olarak kalır (kimlik okunsun)
      g.strokeRect(px + 2, py + 2, W - 4, W - 4);
    }

    // Simge: tek renkli vektör bina ikonu (js/ui/Icons.js), kart ve haritada aynı çizim
    const r = W * 0.5 * (size >= 3 ? 0.74 : 0.7);
    if (style.shape === 'silo') {
      g.lineStyle(1, style.color, 0.55 * alpha);
      g.strokeCircle(cx, cy, W * 0.42);
    }
    drawIcon(g, BUILDING_ICON[id], cx, cy, r, style.color, alpha);
  }

  /**
   * İSKELE (inşa halindeki bina): soluk zemin + kesik kenar + çapraz payandalar; simge YOK (etkisiz olduğu görünsün).
   * İlerleme çubuğu ayrı katmanda (_drawConstruction) çizilir.
   */
  _drawScaffoldShape(g, px, py, size, accent) {
    const W = size * TILE;
    g.fillStyle(THEME.shadow, 0.55);
    g.fillRect(px + 0.5, py + 0.5, W - 1, W - 1);
    g.lineStyle(1, accent, 0.9);
    const seg = 3;
    // kesik kenar (iskele): her kenar 3 px çizgi / 2 px boşluk
    for (let k = 0; k < W; k += seg + 2) {
      const e = Math.min(seg, W - k);
      g.lineBetween(px + k, py + 0.5, px + k + e, py + 0.5);
      g.lineBetween(px + k, py + W - 0.5, px + k + e, py + W - 0.5);
      g.lineBetween(px + 0.5, py + k, px + 0.5, py + k + e);
      g.lineBetween(px + W - 0.5, py + k, px + W - 0.5, py + k + e);
    }
    g.lineStyle(1, accent, 0.45);
    g.lineBetween(px + 1, py + 1, px + W - 1, py + W - 1);
    g.lineBetween(px + W - 1, py + 1, px + 1, py + W - 1);
  }

  /** İnşa ilerleme çubukları: her iskelenin altında ince bar (kendi inşalarım açık, diğerleri soluk). */
  _drawConstruction() {
    const g = this.consGfx;
    const w = this.world;
    g.clear();
    this._consDrawn = w.constructions.size > 0;
    if (!this._consDrawn || this._shownLod < 1) return;
    const seen = new Set();
    for (const c of w.constructions.values()) {
      if (seen.has(c.root)) continue; // aynı yığındaki ilk (en erken biten) iskelenin çubuğu
      const list = w.constructionsAt(c.root);
      const first = list[0];
      seen.add(c.root);
      const size = BUILDING_SIZE_BY_CODE[w.map.building[c.root]] || 2;
      const px = (c.root % MAP_WIDTH) * TILE;
      const py = ((c.root / MAP_WIDTH) | 0) * TILE;
      const bw = size * TILE;
      const mine = c.owner === w.youOwner;
      const k = w.constructionProgress(first);
      g.fillStyle(THEME.shadow, 0.85);
      g.fillRect(px, py + bw - 3, bw, 3);
      g.fillStyle(mine ? THEME.gold : THEME.steel, 0.95);
      g.fillRect(px, py + bw - 3, Math.max(1, bw * k), 3);
    }
  }

  _drawBuildings() {
    const g = this.buildGfx;
    const map = this.world.map;
    const rgb = this.world.ownerRGB;
    g.clear();
    const stacks = [];

    for (let i = 0; i < MAP_SIZE; i++) {
      const code = map.building[i];
      // Sadece kök (sol-üst) karo: çok karolu bina tek parça çizilir
      if (code === 0 || map.root[i] !== i + 1) continue;
      const id = BUILDING_ID_BY_CODE[code];
      const size = BUILDING_SIZE_BY_CODE[code];
      const o = map.owner[i];
      const accent = o ? (rgb[o * 3] << 16) | (rgb[o * 3 + 1] << 8) | rgb[o * 3 + 2] : THEME.text;
      const px = (i % MAP_WIDTH) * TILE;
      const py = ((i / MAP_WIDTH) | 0) * TILE;
      if (map.pending[i] > 0 && map.pending[i] >= map.stack[i]) {
        this._drawScaffoldShape(g, px, py, size, accent); // yalnızca iskele: etkisiz, savunmasız
      } else {
        this._drawBuildingShape(g, id, px, py, size, 1, accent, o ? this.world.ownerCosmetic(o, 'bldg') : null);
      }
      if (map.stack[i] > 1) stacks.push({ px, py, size, id, count: map.stack[i] });
    }
    this._badgeList = stacks;
    this._layoutBadges();
    this._buildingsDirty = false;
  }

  /**
   * YIĞIN ROZETİ (Revizyon 27): yığındaki binalar haritada TEK bina olarak çizilir; altında "ŞEHİR x3" / "FABRİKA x5".
   * Uzak görünümde (zoom < 2) yalnızca "x3" yazılır (yazı kalabalığı olmasın). Metin nesneleri havuzdan alınır.
   */
  _layoutBadges() {
    const list = this._shownLod < 1 ? [] : (this._badgeList || []); // BÖLGE seviyesinde rozet yok
    const pool = this._badgePool;
    const compact = this.zoom < 2;
    const sc = Math.min(1.4, 0.8 / Math.max(0.2, this.zoom));
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      let t = pool[k];
      if (!t) {
        t = this._addWorld(
          this.add.text(0, 0, '', {
            fontFamily: FONT_FAMILY,
            fontSize: '12px',
            fontStyle: '700',
            color: THEME_CSS.text,
            stroke: THEME_CSS.shadow,
            strokeThickness: 3,
            resolution: Math.min(2, window.devicePixelRatio || 1),
          }).setOrigin(0.5, 0),
          4.2
        );
        pool.push(t);
      }
      const label = compact ? `x${e.count}` : stackBadgeText(e.id, e.count);
      if (t.text !== label) t.setText(label);
      t.setScale(sc);
      t.setPosition(e.px + (e.size * TILE) / 2, e.py + e.size * TILE + 0.5);
      t.setVisible(true);
    }
    for (let k = list.length; k < pool.length; k++) pool[k].setVisible(false);
  }

  /** Bomba kraterleri: kararmış toprak + çatlak işareti (yalnızca değişince yeniden çizilir). */
  _drawRuins() {
    const g = this.ruinGfx;
    const map = this.world.map;
    g.clear();
    this._ruinsDirty = false;
    if (map.getRuinTiles().size === 0) return;

    const now = this.world.gameNow();
    g.fillStyle(THEME.ruin, 0.7);
    for (const t of map.getRuinTiles()) {
      if (map.ruinUntil[t] <= now) continue;
      g.fillRect((t % MAP_WIDTH) * TILE, ((t / MAP_WIDTH) | 0) * TILE, TILE, TILE);
    }
    g.lineStyle(1, THEME.ember, 0.55);
    for (const t of map.getRuinTiles()) {
      if (map.ruinUntil[t] <= now) continue;
      const x = (t % MAP_WIDTH) * TILE;
      const y = ((t / MAP_WIDTH) | 0) * TILE;
      g.lineBetween(x + 1.5, y + 1.5, x + TILE - 1.5, y + TILE - 1.5);
      g.lineBetween(x + TILE - 1.5, y + 1.5, x + 1.5, y + TILE - 1.5);
    }
  }

  // -------------------------------------------------------------------
  // SÜRÜKLE & BIRAK İNŞAAT
  //   HUD'daki bina kartına basılı tut -> haritaya sürükle (hayalet kaplama
  //   alanı yeşil/kırmızı) -> bırak = sunucuya action:build.
  //   Dokunmatikte hayalet parmağın biraz üstünde durur; kenara yaklaşınca
  //   harita kayar. Menü / üst-alt çubuk üzerinde bırakmak iptal eder.
  // -------------------------------------------------------------------
  beginBuildDrag(id, pointer) {
    if (!BUILDINGS[id] || this.world.phase !== 'playing') return false;
    this.cancelBombTargeting();
    this._select(null);
    this.buildDrag = { id, pointerId: pointer.id, tile: null, root: -1, valid: false, stacked: false, count: 0, reason: null, overUi: false, sx: pointer.x, sy: pointer.y, touch: !!pointer.wasTouch };
    this._updateBuildDrag(pointer);
    return true;
  }

  _updateBuildDrag(pointer) {
    const d = this.buildDrag;
    if (!d) return;
    d.sx = pointer.x;
    d.sy = pointer.y;
    d.touch = !!pointer.wasTouch;
    d.overUi = this.hud ? this.hud.blocksMap(pointer.x, pointer.y) : false;
    const tile = d.overUi ? null : this._screenToTile(pointer.x, pointer.y - (d.touch ? DRAG_TOUCH_OFFSET : 0));
    d.tile = tile;
    d.root = -1;
    d.valid = false;
    d.stacked = false;
    d.count = 0;
    d.reason = null;
    if (tile !== null) {
      const chk = this.world.canBuildAt(tile, d.id);
      d.root = chk.ok ? chk.root : this.world.map.footprintRoot(tile, d.id);
      // Aynı türün üstüne / kısmen üstüne bırakmak yığına ekler: hayalet mevcut binanın üstünde durur, sayı +1
      d.stacked = !!(chk.ok && chk.stacked);
      d.count = d.stacked ? chk.count + 1 : 0;
      if (!chk.ok) d.reason = chk.reason;
      else if (this.world.stats.gold < this.world.buildingCostNow(d.id)) d.reason = 'not_enough_gold';
      else d.valid = true;
    }
    this._drawGhost();
    if (this.hud) this.hud.updateBuildDrag(d);
  }

  _drawGhost() {
    const g = this.ghostGfx;
    g.clear();
    const d = this.buildDrag;
    if (!d || d.tile === null) return;
    const map = this.world.map;
    const size = BUILDING_SIZE[d.id];
    const root = d.root >= 0 ? d.root : d.tile;
    const px = (root % MAP_WIDTH) * TILE;
    const py = ((root / MAP_WIDTH) | 0) * TILE;
    const W = size * TILE;
    const col = d.valid ? THEME.greenSoft : THEME.redSoft;

    // Her kaplanan karo: uygun karo yeşil, engelli karo kırmızı
    const now = this.world.gameNow();
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = (root % MAP_WIDTH) + dx;
        const y = ((root / MAP_WIDTH) | 0) + dy;
        if (!map.inBounds(x, y)) continue;
        const t = y * MAP_WIDTH + x;
        // Boş karo (harabe değil) ya da AYNI türün kendi binası (yığın) uygundur; başka tür bina engeldir
        const b = map.building[t];
        const tileOk = map.terrain[t] !== TERRAIN.WATER && this.world.isMine(map.owner[t]) &&
          (b === 0 ? map.ruinUntil[t] <= now : b === BUILDING_CODE[d.id]);
        g.fillStyle(tileOk ? THEME.greenSoft : THEME.redSoft, 0.34);
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    this._drawBuildingShape(g, d.id, px, py, size, d.valid ? 0.95 : 0.5, col);
    g.lineStyle(2 / Math.max(0.5, this.zoom * 0.6), col, 1);
    g.strokeRect(px, py, W, W);

    // Menzil göstergesi (Savunma Karakolu / SAM)
    const range = d.id === 'DEFENSE_POST' ? COMBAT_CONFIG.defensePost.range
      : d.id === 'SAM' ? COMBAT_CONFIG.bombs.samRange : 0;
    if (range > 0) {
      g.lineStyle(1.5, col, 0.7);
      g.strokeCircle(px + W / 2, py + W / 2, range * TILE);
    }
  }

  _endBuildDrag(pointer) {
    const d = this.buildDrag;
    if (!d) return;
    if (pointer) this._updateBuildDrag(pointer);
    this.buildDrag = null;
    this.ghostGfx.clear();

    let sent = false;
    if (d.tile !== null && d.valid) {
      sent = this.world.requestBuild(d.tile, d.id);
    } else if (d.tile !== null && d.reason) {
      this.world.emit('toast', { text: this._dragReasonText(d.reason), kind: 'warn' });
    }
    if (this.hud) this.hud.endBuildDrag(sent);
  }

  cancelBuildDrag() {
    if (!this.buildDrag) return;
    this.buildDrag = null;
    this.ghostGfx.clear();
    if (this.hud) this.hud.endBuildDrag(false);
  }

  _dragReasonText(reason) {
    return DRAG_REASONS[reason] || 'Buraya inşa edilemez.';
  }

  /** Sürüklerken ekran kenarına yaklaşınca haritayı kaydır. */
  _dragEdgePan(delta) {
    const d = this.buildDrag;
    if (!d) return;
    const cam = this.cameras.main;
    const step = (DRAG_PAN_SPEED * delta) / 1000 / this.zoom;
    let moved = false;
    if (d.sx < DRAG_EDGE_PAN) { this.camCx -= step; moved = true; }
    else if (d.sx > cam.width - DRAG_EDGE_PAN) { this.camCx += step; moved = true; }
    if (d.sy > 52 && d.sy < 52 + DRAG_EDGE_PAN) { this.camCy -= step; moved = true; }
    else if (d.sy > cam.height - DRAG_EDGE_PAN - 70 && d.sy < cam.height - 70) { this.camCy += step; moved = true; }
    if (moved) {
      this._applyCamera();
      this._updateBuildDrag({ id: d.pointerId, x: d.sx, y: d.sy, wasTouch: d.touch });
    }
  }

  /** Seçili karo çerçevesi Effects içinde (nabız animasyonuyla) çizilir. */
  _drawSelection() {
    if (!this.fx) return;
    // Kendi binam seçiliyse çerçeve tüm kaplama alanını sarar (2x2 / 3x3 / 5x5)
    const t = this.selectedTile;
    const map = this.world.map;
    const size = t !== null && map.building[t] !== 0 && this.world.isMine(map.owner[t]) ? BUILDING_SIZE_BY_CODE[map.building[t]] : 1;
    this.fx.setSelection(t, size);
  }

  /** Oyuncuların kuşandığı "SINIR" kozmetiklerini sınır katmanına aktarır. */
  _syncBorderStyles() {
    if (!this.mapRenderer) return;
    const ov = new Map();
    for (let o = 1; o < 256; o++) {
      const c = this.world.ownerCosmetic(o, 'border');
      if (c) ov.set(o, c.color);
    }
    // Kendi toprağının sınırı: kozmetik yoksa HER ZAMAN sabit buz mavisi (slot rengin ne olursa olsun)
    const you = this.world.youOwner;
    if (you && !ov.has(you)) ov.set(you, THEME.ownBorder);
    this.mapRenderer.setBorderOverrides(ov);

    // Toprak desenleri: değiştiyse renderer ilgili parçaları yeniden boyar
    for (let o = 1; o < 256; o++) {
      const c = this.world.ownerCosmetic(o, 'pattern');
      const v = c ? PATTERN_KINDS.indexOf(c.kind) + 1 : 0;
      this._ownerPattern[o] = v;
    }
    this.mapRenderer.setPatterns(this._ownerPattern);
  }

  /** Sahip numarasından 0xRRGGBB rengi. */
  _ownerColor(o) {
    const rgb = this.world.ownerRGB;
    return (rgb[o * 3] << 16) | (rgb[o * 3 + 1] << 8) | rgb[o * 3 + 2];
  }

  /**
   * Saldırı oku için çizgi uçları: hedefin, saldıranın ağırlık merkezine en yakın
   * karosu ve saldıranın o karoya en yakın karosu. Tek seferlik tarama (saldırı başına).
   * @returns {{from:number,to:number}|null}
   */
  _attackLine(attacker, target, aimTile = -1) {
    const map = this.world.map;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== attacker) continue;
      sx += i % MAP_WIDTH;
      sy += (i / MAP_WIDTH) | 0;
      n++;
    }
    if (!n) return null;
    const cx = sx / n;
    const cy = sy / n;

    let to = -1;
    let bd = Infinity;
    if (aimTile >= 0 && map.owner[aimTile] === target) to = aimTile; // oyuncunun işaret ettiği hedef karo
    else for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== target) continue;
      if (target === OWNER.NONE && map.terrain[i] === TERRAIN.WATER) continue;
      const dx = (i % MAP_WIDTH) - cx;
      const dy = ((i / MAP_WIDTH) | 0) - cy;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; to = i; }
    }
    if (to < 0) return null;

    const tx = to % MAP_WIDTH;
    const ty = (to / MAP_WIDTH) | 0;
    let from = -1;
    bd = Infinity;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== attacker) continue;
      const dx = (i % MAP_WIDTH) - tx;
      const dy = ((i / MAP_WIDTH) | 0) - ty;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; from = i; }
    }
    return from < 0 || from === to ? null : { from, to };
  }

  // -------------------------------------------------------------------
  // BÖLGE ETİKETLERİ (isim + asker)
  // -------------------------------------------------------------------
  _getLabel(owner) {
    let lbl = this.labelPool.get(owner);
    if (!lbl) {
      lbl = this._addWorld(
        this.add
          .text(0, 0, '', {
            fontFamily: FONT_FAMILY,
            fontSize: '15px',
            fontStyle: '700',
            color: THEME_CSS.text,
            stroke: THEME_CSS.shadow,
            strokeThickness: 3,
            align: 'center',
            resolution: Math.min(2, window.devicePixelRatio || 1),
          })
          .setOrigin(0.5),
        4
      );
      lbl.setVisible(false);
      this.labelPool.set(owner, lbl);
    }
    return lbl;
  }

  /**
   * İsim plakası: etiketin arkasında koyu cam zemin + üstte rütbe satırı + solda amblem /
   * rütbe rozeti + üstte bayrak + kuşanılan çerçeve (Mareşal = alev).
   */
  _getPlate(owner) {
    let pl = this.platePool.get(owner);
    if (!pl) {
      const res = Math.min(2, window.devicePixelRatio || 1);
      const back = this.add.graphics();
      const frame = this.add.graphics();
      const flag = this.add.graphics();
      const badge = this.add.graphics();
      // Yalnızca satın alınan kozmetik amblem karakteri için (rütbe simgesi badge Graphics'ine çizilir)
      const badgeTxt = this.add
        .text(0, 0, '', { fontFamily: EMOJI_FONT, fontSize: '14px', resolution: res })
        .setOrigin(0.5);
      const rank = this.add
        .text(0, 0, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: '600',
          color: THEME_CSS.text,
          stroke: THEME_CSS.shadow,
          strokeThickness: 3,
          resolution: res,
        })
        .setOrigin(0.5);
      const titleTxt = this.add
        .text(0, 0, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          fontStyle: '600',
          color: THEME_CSS.text,
          stroke: THEME_CSS.shadow,
          strokeThickness: 3,
          resolution: res,
        })
        .setOrigin(0.5, 0);
      titleTxt.setVisible(false);
      const box = this.add.container(0, 0, [back, frame, flag, badge, badgeTxt, rank, titleTxt]);
      this._addWorld(box, 3.9);
      box.setVisible(false);
      pl = {
        box, back, frame, flag, badge, badgeTxt, rank, titleTxt,
        key: '', marshal: false, frameKind: null, c1: 0, c2: 0,
        rect: { x: 0, y: 0, w: 0, h: 0 },
      };
      this.platePool.set(owner, pl);
    }
    return pl;
  }

  _updatePlate(owner, lbl, scale) {
    const world = this.world;
    const info = world.ownerInfo(owner);
    const existing = this.platePool.get(owner);
    if (!info || info.isTribe) {
      if (existing) { existing.box.setVisible(false); this._animPlates.delete(owner); }
      lbl.setColor(THEME_CSS.text);
      return;
    }
    const flagId = world.ownerFlag(owner);
    const marshal = world.ownerIsMarshal(owner);
    const emblem = world.ownerCosmetic(owner, 'emblem');
    const frame = world.ownerCosmetic(owner, 'frame');
    const title = world.ownerCosmetic(owner, 'title');
    const rank = world.ownerRank(owner);
    const pl = this._getPlate(owner);
    const lw = Math.round(lbl.width);
    const lh = Math.round(lbl.height);
    const rankText = rank ? shortRankLabel(rank.label) : ''; // plakada kısa rütbe adı (Alb., Yzb. ...)
    const rankIcon = rank ? rank.icon : '';
    const key = `${flagId}|${marshal ? 1 : 0}|${emblem ? emblem.id : ''}|${frame ? frame.id : ''}|${title ? title.id : ''}|${rankIcon}|${rankText}|${lw}|${lh}|${world.isMine(owner) ? 1 : 0}`;

    if (pl.key !== key) {
      pl.key = key;
      pl.marshal = marshal;
      pl.frameKind = frame ? frame.kind : null;
      pl.c1 = frame ? frame.c1 : 0;
      pl.c2 = frame ? frame.c2 : 0;

      const RB = 11;                         // rozet yarıçapı
      const RANK_H = 16;                     // rütbe satırı yüksekliği
      const left = -lw / 2 - 2 * RB - 9;     // rozet sığsın
      const right = lw / 2 + 6;
      const top = -lh / 2 - RANK_H - 2;
      const bottom = lh / 2 + 3;
      const bw = right - left;
      const bh = bottom - top;
      pl.rect = { x: left, y: top, w: bw, h: bh };

      const mine = world.isMine(owner);
      const accent = rank ? rank.color : PAL.info;
      pl.back.clear();
      pl.back.fillStyle(THEME.panel, 0.9);
      pl.back.fillRect(left, top, bw, bh);
      if (!frame && !marshal) {
        pl.back.lineStyle(1, mine ? PAL.info : accent, 0.9);
        pl.back.strokeRect(left + 0.5, top + 0.5, bw - 1, bh - 1);
      }

      // Unvan (kozmetik): plakanın hemen altında, nadirlik renginde küçük yazı
      if (title && pl.titleTxt) {
        pl.titleTxt.setText(title.name).setColor(TITLE_CSS[title.rarity] || THEME_CSS.textSoft);
        pl.titleTxt.setPosition((left + right) / 2, bottom + 1).setVisible(true);
      } else if (pl.titleTxt) {
        pl.titleTxt.setText('').setVisible(false);
      }

      // Rütbe satırı (üstte, ortalı)
      pl.rank.setText(rankText).setColor(rank && rank.ranked ? THEME_CSS.text : THEME_CSS.textSoft);
      pl.rank.setPosition((left + right) / 2, top + RANK_H / 2 + 1);

      // Rozet: amblem varsa amblem, yoksa rütbe simgesi
      const bx = left + RB + 5;
      const by = (top + RANK_H + bottom) / 2;
      pl.badge.clear();
      if (emblem) {
        drawEmblemBadge(pl.badge, bx, by, RB, emblem.color, isPrestigeItem(emblem));
        pl.badgeTxt.setText(emblem.icon);
      } else if (rank) {
        drawEmblemBadge(pl.badge, bx, by, RB, rank.color);
        drawIcon(pl.badge, rank.icon, bx, by, RB * 0.74, THEME.text); // vektör rütbe işareti
        pl.badgeTxt.setText('');
      } else {
        pl.badgeTxt.setText('');
      }
      pl.badgeTxt.setPosition(bx, by + 1).setVisible(!!pl.badgeTxt.text);

      // Bayrak: plakanın üstünde
      pl.flag.clear();
      const f = getFlag(flagId);
      if (f && f.spec) {
        // Tüm bayraklar (ülke dahil) kodla çizilir: yazı tipine bağlı emoji yok (Revizyon 32)
        const fy = top - (marshal ? 22 : frame ? 16 : 11);
        drawFlag(pl.flag, -13, fy - 8, 26, 16, f.spec);
        pl.flag.lineStyle(1, THEME.shadow, 0.9);
        pl.flag.strokeRect(-13, fy - 8, 26, 16);
      }

      // Çerçeve çizimi (animasyonlular _animatePlates'te her karede)
      pl.frame.clear();
    }

    if (marshal || frame) this._animPlates.add(owner);
    else this._animPlates.delete(owner);

    lbl.setColor(marshal ? '#e0a46a' : THEME_CSS.text);
    // Etiket metni plakanın alt bölümünde dursun (rütbe satırı üstte)
    pl.box.setPosition(lbl.x, lbl.y);
    pl.box.setScale(scale);
    pl.box.setAlpha(lbl.alpha);
    pl.box.setVisible(true);
  }

  /** Mareşal alevi ve animasyonlu isim çerçevelerini her karede çizer. */
  _animatePlates(time) {
    const ft = flameTick(this, time);
    if (ft === null) return;
    time = ft;
    for (const owner of this._animPlates) {
      const pl = this.platePool.get(owner);
      if (!pl || !pl.box.visible) continue;
      const r = pl.rect;
      pl.frame.clear();
      if (pl.marshal) {
        drawFlameFrame(pl.frame, r.x - 1, r.y - 1, r.w + 2, r.h + 2, time, { flameHeight: 12 });
      } else if (pl.frameKind) {
        drawNameFrame(pl.frame, r.x, r.y, r.w, r.h, pl.frameKind, pl.c1, pl.c2, time);
      }
    }
  }

  _refreshLabels() {
    const world = this.world;
    const map = world.map;
    this._layoutBadges(); // zoom değişti: rozet ölçeği / kısa-uzun metin
    const cnt = this._cnt;
    const sx = this._sx;
    const sy = this._sy;
    cnt.fill(0);
    sx.fill(0);
    sy.fill(0);

    for (let i = 0; i < MAP_SIZE; i++) {
      const o = map.owner[i];
      if (o === 0) continue;
      cnt[o]++;
      sx[o] += i % MAP_WIDTH;
      sy[o] += (i / MAP_WIDTH) | 0;
    }

    for (const [o, e] of this._emotes) {
      if (e.active && cnt[o] > 0) { e.cx = (sx[o] / cnt[o] + 0.5) * TILE; e.cy = (sy[o] / cnt[o] + 0.5) * TILE; }
    }

    const px = TILE * this.zoom;
    const labelScale = this._plateScale();
    const me = world.youOwner;
    const borders = world.getBorderOwners();
    const focusOwner = this.selectedTile !== null ? map.owner[this.selectedTile] : -1;

    for (let o = 1; o < 256; o++) {
      const existing = this.labelPool.get(o);
      const tiles = cnt[o];
      // Ekranda yeterince büyük görünen bölgelere etiket koy
      // Ayrıca: kendim, sınır komşularım ve seçili düşman her zaman etiketli (rakip net bilinsin)
      const big = tiles > 0 && (tiles * px * px > 5200 || o === focusOwner || o === me || borders.has(o));
      if (!big) {
        if (existing) existing.setVisible(false);
        const pe = this.platePool.get(o);
        if (pe) { pe.box.setVisible(false); this._animPlates.delete(o); }
        continue;
      }
      const lbl = this._getLabel(o);
      const text = `${shortName(world.ownerName(o))}\n${formatNumber(world.ownerTroops(o))}`;
      if (lbl.text !== text) lbl.setText(text);
      lbl.setPosition((sx[o] / tiles + 0.5) * TILE, (sy[o] / tiles + 0.5) * TILE);
      lbl.setScale(labelScale);
      lbl.setAlpha(this._plateAlpha(o));
      lbl.setVisible(true);
      this._updatePlate(o, lbl, labelScale);
    }
  }

  /** Plakanın dünya ölçeği: ekran boyutu zoom'a TERS orantılı (yakınlaştıkça küçülür), dar ekranda taban daha küçük. */
  _plateScale() {
    return plateWorldScale(this.zoom, this.scale.width);
  }

  /** Plaka saydamlığı: rakip 0.9 taban; zoom çok yakınken kademeli yarı saydam (kendi plakamız daha az). */
  _plateAlpha(owner) {
    const mine = this.world.isMine(owner);
    return (mine ? 1 : 0.9) * plateFade(this.zoom, mine);
  }

  _rescaleLabels() {
    const s = this._plateScale();
    for (const [o, lbl] of this.labelPool) {
      lbl.setScale(s);
      const a = this._plateAlpha(o);
      lbl.setAlpha(a);
      const pl = this.platePool.get(o);
      if (pl) { pl.box.setScale(s); pl.box.setAlpha(a); }
    }
    for (const [o, pl] of this.platePool) {
      if (!this.labelPool.has(o)) pl.box.setScale(s);
    }
  }

  // -------------------------------------------------------------------
  // KAMERA
  // -------------------------------------------------------------------
  _recomputeMinZoom() {
    const w = this.scale.width;
    const h = this.scale.height;
    // Tüm haritanın sığdığı en küçük yakınlaştırma
    this.minZoom = Math.max(0.15, Math.min(w / WORLD_W, h / WORLD_H));
  }

  _applyCamera() {
    const cam = this.cameras.main;
    this.zoom = Phaser.Math.Clamp(this.zoom, this.minZoom, MAX_ZOOM);

    const hw = cam.width / (2 * this.zoom);
    const hh = cam.height / (2 * this.zoom);

    this.camCx =
      2 * hw >= WORLD_W + 2 * CAMERA_MARGIN
        ? WORLD_W / 2
        : Phaser.Math.Clamp(this.camCx, hw - CAMERA_MARGIN, WORLD_W - hw + CAMERA_MARGIN);
    this.camCy =
      2 * hh >= WORLD_H + 2 * CAMERA_MARGIN
        ? WORLD_H / 2
        : Phaser.Math.Clamp(this.camCy, hh - CAMERA_MARGIN, WORLD_H - hh + CAMERA_MARGIN);

    cam.setZoom(this.zoom);
    cam.centerOn(this.camCx, this.camCy);
    if (this.mapRenderer) this.mapRenderer.setFocusTile(this.camCx / TILE, this.camCy / TILE); // kuyruk görünen parçadan başlar
    this._viewDirty = true;
    this._updateLod();
    this._rescaleLabels();
    this._drawSelection();
  }

  // -------------------------------------------------------------------
  // ZOOM LOD
  // -------------------------------------------------------------------
  /** Etkin seviye: zoom seviyesi; ama bina sürüklerken / bomba hedeflerken en az 1 (binalar görünsün). */
  _effectiveLod() {
    const l = this.lod;
    return this.buildDrag || this.bombTargeting ? Math.max(l, 1) : l;
  }

  /** Zoom değişince / sürükle-bırak başlayınca-bitince çağrılır; seviye değişmediyse hiçbir şey yapmaz. */
  _updateLod() {
    this.lod = lodFor(this.zoom, this.lod);
    const eff = this._effectiveLod();
    if (eff === this._shownLod) return;
    this._shownLod = eff;
    const showBuildings = eff >= 1;
    if (this.buildGfx) this.buildGfx.setVisible(showBuildings);
    if (this.consGfx) this.consGfx.setVisible(showBuildings);
    if (this.ruinGfx) this.ruinGfx.setVisible(showBuildings);
    // Kalite tablosu harita ayrıntısına üst sınır koyar (Düşük: doku yok; Orta / Yüksek: tam)
    if (this.mapRenderer) this.mapRenderer.setDetail(Math.min(eff, runtime.profile.mapMaxDetail));
    this._layoutBadges();
    // Gizliyken gelen değişiklikler _buildingsDirty / _ruinsDirty bayraklarında bekler; görününce ilk karede çizilir.
  }

  // -------------------------------------------------------------------
  // ÜSSÜME DÖN (HUD düğmesi): kamera kendi bölgeme kayar, çerçeve yanıp söner
  // -------------------------------------------------------------------
  /**
   * Kamerayı kendi toprağıma yumuşakça götürür. Zoom, bölgemin ekrana sığacağı (ama binaların görüneceği
   * kadar yakın, çok yakın olmayan) değere ayarlanır. Toprağım yoksa false döner (elenmiş / henüz yok).
   * @returns {boolean}
   */
  focusOnBase() {
    const w = this.world;
    const me = w.youOwner;
    const t = me ? w.ownerFocusTile(me) : null;
    if (!t) return false;
    const map = w.map;
    let x0 = MAP_WIDTH;
    let y0 = MAP_HEIGHT;
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== me) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const cam = this.cameras.main;
    const bw = (x1 - x0 + 1) * TILE * 1.5; // kenarlarda pay
    const bh = (y1 - y0 + 1) * TILE * 1.7; // üst / alt HUD şeritleri için pay
    const fit = Math.min(cam.width / bw, cam.height / bh);
    const z = Phaser.Math.Clamp(fit, LOD.buildZoom + 0.15, 3);
    this._glide = null;
    this._glideTo(t.x - 0.5, t.y - 0.5, z, 700);
    this._homePulse = { x: t.x * TILE, y: t.y * TILE, t: 0 }; // t.x / t.y: karo merkezi (0,5 kaydırmalı)
    if (this.mapRenderer) this.mapRenderer.flashOwn(this.time.now, 2000);
    this.followLeader = false;
    return true;
  }

  /** İki genişleyen halka (ekranda sabit boyutta görünsün diye ölçek 1/zoom). */
  _drawHomePulse(delta) {
    const p = this._homePulse;
    const g = this.homeGfx;
    if (!g) return;
    g.clear();
    if (!p) return;
    p.t += delta;
    const T = 1400;
    if (p.t >= T) { this._homePulse = null; return; }
    const k = this.zoom > 0 ? 1 / this.zoom : 1;
    for (let r = 0; r < 2; r++) {
      const u = (p.t - r * 280) / (T - 280);
      if (u <= 0 || u >= 1) continue;
      g.lineStyle(3 * k, 0xfff0b0, (1 - u) * 0.95);
      g.strokeCircle(p.x, p.y, (18 + 90 * u) * k);
    }
  }

  /** Kameranın gördüğü alan, KARO koordinatında (sunucu işaret süzgeci için; kamera dışı veri taşımaz). */
  _viewRect() {
    const cam = this.cameras.main;
    const hw = cam.width / (2 * this.zoom) / TILE;
    const hh = cam.height / (2 * this.zoom) / TILE;
    const cx = this.camCx / TILE;
    const cy = this.camCy / TILE;
    return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
  }

  // -------------------------------------------------------------------
  // ASKERİ İŞARET (emote): isim plakasının üstünde 3 sn, yumuşak sönme
  // -------------------------------------------------------------------
  /** İşaretin ineceği nokta: plaka görünürse plakanın (bayrağın) üstü; etiket yoksa bölgenin ağırlık merkezi. */
  _emoteAnchor(owner, e) {
    const lbl = this.labelPool.get(owner);
    if (lbl && lbl.visible) {
      const sc = this._plateScale();
      const pl = this.platePool.get(owner);
      const top = pl && pl.box.visible ? lbl.y + (pl.rect.y - 40) * sc : lbl.y - (lbl.height * sc) / 2 - 8 * sc;
      return { x: lbl.x, y: top };
    }
    return { x: e.cx, y: e.cy };
  }

  /** Sahibin toprağının ağırlık merkezi (dünya pikseli); toprağı yoksa null. */
  _centroidOf(owner) {
    const map = this.world.map;
    let n = 0;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== owner) continue;
      n++;
      sx += i % MAP_WIDTH;
      sy += (i / MAP_WIDTH) | 0;
    }
    return n ? { x: (sx / n + 0.5) * TILE, y: (sy / n + 0.5) * TILE } : null;
  }

  _showEmote(owner, id) {
    const def = getEmote(id);
    if (!def || !this.fx) return;
    // Toprağı olmayan (elenmiş) ve etiketi görünmeyen gönderen: gösterilecek bir yer yok
    const c = this._centroidOf(owner);
    const lbl0 = this.labelPool.get(owner);
    if (!c && !(lbl0 && lbl0.visible)) return;
    let e = this._emotes.get(owner);
    if (!e) {
      const back = this.add.graphics();
      const icon = makeIcon(this, def.icon, 0, -26, 26, def.color);
      const box = this.add.container(0, 0, [back, icon]);
      this._addWorld(box, 4.1);
      box.setVisible(false);
      e = { box, back, icon, id: '', age: 0, active: false, cx: 0, cy: 0 };
      this._emotes.set(owner, e);
    }
    // Mat, köşeli plaka: koyu zemin + işaret renginde çerçeve + aşağı bakan küçük çıkıntı (isme işaret eder)
    e.back.clear();
    e.back.fillStyle(THEME.panel, 0.94);
    e.back.fillRect(-18, -44, 36, 36);
    e.back.lineStyle(2, def.color, 0.95);
    e.back.strokeRect(-17, -43, 34, 34);
    e.back.fillStyle(THEME.panel, 0.94);
    e.back.fillTriangle(-6, -8, 6, -8, 0, -1);
    setIcon(e.icon, def.icon, def.color);
    e.id = id;
    e.age = 0;
    e.active = true;
    if (c) { e.cx = c.x; e.cy = c.y; }
    this._tickEmotes(0);
    e.box.setVisible(true);
  }

  _tickEmotes(delta) {
    if (!this._emotes || this._emotes.size === 0) return;
    const es = Math.min(6.5, 1 / this.zoom); // ekranda hep ~36 px: yakın / uzak fark etmez
    for (const [owner, e] of this._emotes) {
      if (!e.active) continue;
      e.age += delta;
      const look = emoteLook(e.age);
      if (!look) { e.active = false; e.box.setVisible(false); continue; }
      const a = this._emoteAnchor(owner, e);
      e.box.setPosition(a.x, a.y - 4 * es);
      e.box.setScale(es * look.scale);
      e.box.setAlpha(look.alpha);
    }
  }

  /** (sx, sy) ekran noktası sabit kalacak şekilde yakınlaştır. */
  _zoomAt(sx, sy, newZoom) {
    const cam = this.cameras.main;
    const z = Phaser.Math.Clamp(newZoom, this.minZoom, MAX_ZOOM);
    const ox = sx - cam.width / 2;
    const oy = sy - cam.height / 2;
    const wx = this.camCx + ox / this.zoom;
    const wy = this.camCy + oy / this.zoom;
    this.zoom = z;
    this.camCx = wx - ox / z;
    this.camCy = wy - oy / z;
    this._applyCamera();
  }

  _screenToTile(sx, sy) {
    const cam = this.cameras.main;
    const wx = this.camCx + (sx - cam.width / 2) / this.zoom;
    const wy = this.camCy + (sy - cam.height / 2) / this.zoom;
    const x = Math.floor(wx / TILE);
    const y = Math.floor(wy / TILE);
    if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return null;
    return y * MAP_WIDTH + x;
  }

  /** Dünya pikseli -> ekran pikseli (_screenToTile'ın tersi). Rehber okları için. */
  worldToScreen(wx, wy) {
    const cam = this.cameras.main;
    return { x: cam.width / 2 + (wx - this.camCx) * this.zoom, y: cam.height / 2 + (wy - this.camCy) * this.zoom };
  }

  /** Kamerayı verilen karoya yumuşakça kaydırır (mevcut yakınlaştırma korunur, en az 1.5x). */
  glideToTile(tile) {
    const map = this.world.map;
    this._glideTo(map.xOf(tile), map.yOf(tile), Math.max(this.zoom, Math.min(3, this.minZoom * 5)), 900);
  }

  _focusOn(tileX, tileY, zoom) {
    this.zoom = zoom;
    this.camCx = (tileX + 0.5) * TILE;
    this.camCy = (tileY + 0.5) * TILE;
    this._applyCamera();
  }

  /**
   * Kamerayı (tile koordinatında) hedefe yumuşakça kaydır. ms süresince ease-in-out.
   * Kullanıcı haritaya dokununca iptal edilir.
   */
  _glideTo(tx, ty, zoom, ms = 900) {
    const fx = this.camCx / TILE - 0.5;
    const fy = this.camCy / TILE - 0.5;
    this._glide = { fx, fy, fz: this.zoom, tx, ty, tz: zoom, t: 0, ms: Math.max(1, ms) };
  }

  _stepGlide(delta) {
    const g = this._glide;
    if (!g) return;
    g.t = Math.min(1, g.t + delta / g.ms);
    const k = g.t < 0.5 ? 2 * g.t * g.t : 1 - Math.pow(-2 * g.t + 2, 2) / 2;
    this._focusOn(g.fx + (g.tx - g.fx) * k, g.fy + (g.ty - g.fy) * k, g.fz + (g.tz - g.fz) * k);
    if (g.t >= 1) this._glide = null;
  }

  /** Elenince: kamera seni eleyene (ya da o yoksa lidere) kayar; panel bundan ~1,5 sn sonra gelir. */
  _onYouEliminated(e) {
    const w = this.world;
    const by = e && e.by;
    let owner = by && w.map.tileCount[by] > 0 ? by : 0;
    if (!owner) {
      const top = w.getTopOwners(1)[0];
      owner = top ? top.owner : 0;
    }
    this._focusOwner(owner, 1100);
  }

  _focusOwner(owner, ms = 900) {
    const t = this.world.ownerFocusTile(owner);
    if (!t) return false;
    this._followOwner = owner;
    this._followTile = t;
    const z = Math.max(this.minZoom, Math.min(this.zoom, 2.4));
    this._glideTo(t.x - 0.5, t.y - 0.5, z, ms);
    return true;
  }

  /** İzleme modunda TAKİP düğmesi: kamera en çok karolu oyuncuyu izler / izlemez. */
  toggleFollowLeader() {
    this.followLeader = !this.followLeader;
    if (this.hud) this.hud.setFollowLabel(this.followLeader);
    if (this.followLeader) {
      this._followOwner = 0;
      this._followAcc = 99999; // hemen yeniden hedefle
    }
  }

  /** Elenmiş oyuncu izlerken lideri takip: lider değişince ya da ~8 karodan fazla kayınca kayar. */
  _tickFollow(delta) {
    const w = this.world;
    if (!w.eliminated || !this.followLeader || w.phase !== 'playing') return;
    this._followAcc += delta;
    if (this._followAcc < 1500) return;
    this._followAcc = 0;
    const top = w.getTopOwners(1)[0];
    if (!top) return;
    const t = w.ownerFocusTile(top.owner);
    if (!t) return;
    const prev = this._followTile;
    const moved = prev ? Math.hypot(t.x - prev.x, t.y - prev.y) : Infinity;
    if (top.owner !== this._followOwner || moved > 8) this._focusOwner(top.owner, 1000);
  }

  /** Maç başında kamerayı kendi toprağıma odakla. */
  _focusOnPlayer() {
    const c = this.world.getOwnCentroid();
    if (!c) return;
    this._focusOn(c.x, c.y, Math.max(this.minZoom, Math.min(3, this.minZoom * 5)));
    this._focusedOnce = true;
  }

  // -------------------------------------------------------------------
  // GİRDİ (dokunmatik + fare)
  // -------------------------------------------------------------------
  _bindInput() {
    this.input.addPointer(2); // toplamda mouse + 3 dokunuş
    this.input.on('pointerdown', this._onPointerDown, this);
    this.input.on('pointermove', this._onPointerMove, this);
    this.input.on('pointerup', this._onPointerUp, this);
    this.input.on('pointerupoutside', this._onPointerUp, this);
    this.input.on('wheel', (pointer, over, dx, dy) => {
      this._zoomAt(pointer.x, pointer.y, this.zoom * (dy > 0 ? 0.88 : 1.14));
    });
  }

  _onPointerDown(pointer, over) {
    // HUD üzerindeki dokunuşlar haritayı etkilemez
    if (over && over.length > 0) return;
    this._pointers.set(pointer.id, {
      x: pointer.x,
      y: pointer.y,
      sx: pointer.x,
      sy: pointer.y,
      t: this.time.now,
      moved: false,
    });
    this._glide = null; // elle kamera: otomatik kaydırma iptal
    if (this.world.eliminated && this.followLeader) {
      this.followLeader = false;
      if (this.hud) this.hud.setFollowLabel(false);
    }
    if (this._pointers.size >= 2) {
      this._tapCancelled = true;
      this._pinch = this._pinchState();
    } else {
      this._tapCancelled = false;
    }
  }

  _onPointerMove(pointer) {
    if (this.buildDrag && pointer.id === this.buildDrag.pointerId) {
      this._updateBuildDrag(pointer);
      return;
    }
    const p = this._pointers.get(pointer.id);
    if (!p) return;

    let dx = pointer.x - p.x;
    let dy = pointer.y - p.y;
    p.x = pointer.x;
    p.y = pointer.y;

    if (!p.moved && Math.hypot(pointer.x - p.sx, pointer.y - p.sy) > TAP_MAX_MOVE) {
      p.moved = true;
      // Eşik aşılınca birikmiş hareketi uygula (kamera sıçramasın)
      dx = pointer.x - p.sx;
      dy = pointer.y - p.sy;
    }

    if (this._pointers.size >= 2) {
      this._handlePinch();
      return;
    }
    if (p.moved) {
      this.camCx -= dx / this.zoom;
      this.camCy -= dy / this.zoom;
      this._applyCamera();
    }
  }

  _onPointerUp(pointer) {
    if (this.buildDrag && pointer.id === this.buildDrag.pointerId) {
      this._endBuildDrag(pointer);
      return;
    }
    const p = this._pointers.get(pointer.id);
    if (!p) return;
    this._pointers.delete(pointer.id);

    const isTap =
      !p.moved &&
      !this._tapCancelled &&
      this._pointers.size === 0 &&
      this.time.now - p.t < TAP_MAX_MS;

    if (this._pointers.size < 2) this._pinch = null;
    // Pinch bittikten sonra kalan parmak yanlışlıkla karo seçmesin
    for (const rest of this._pointers.values()) rest.moved = true;

    if (isTap) this._tapAt(pointer.x, pointer.y);
    if (this._pointers.size === 0) this._tapCancelled = false;
  }

  _pinchState() {
    const [a, b] = [...this._pointers.values()];
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
    };
  }

  _handlePinch() {
    const s = this._pinchState();
    const prev = this._pinch || s;
    this._pinch = s;

    // Orta noktanın kayması = kaydırma
    this.camCx -= (s.mx - prev.mx) / this.zoom;
    this.camCy -= (s.my - prev.my) / this.zoom;

    if (prev.dist > 4 && s.dist > 4) {
      this._zoomAt(s.mx, s.my, this.zoom * (s.dist / prev.dist));
    } else {
      this._applyCamera();
    }
  }

  _tapAt(sx, sy) {
    const tile = this._screenToTile(sx, sy);
    const map = this.world.map;
    if (this.bombTargeting) {
      this._bombTap(tile);
      return;
    }
    if (tile === null || map.terrain[tile] === TERRAIN.WATER) {
      this._lastTap = null;
      this._select(null);
      return;
    }

    const w = this.world;
    const o = map.owner[tile];

    // Kendi toprağım: boş toprakta dokunuşun işi yok (inşa alttaki kartlardan sürükle-bırak ile yapılır).
    // Kendi BİNAMA dokunmak onu seçer: kart (bina adı, getirisi) + YIK.
    if (w.isMine(o)) {
      this._lastTap = null;
      if (map.building[tile] !== 0 && map.root[tile] !== 0) this._select(map.root[tile] - 1);
      else this._select(null);
      return;
    }

    // DOKUNUŞ KURALI (otomatik mod YOK):
    //   TEK dokunuş  = SEÇ / ÖNİZLE: boş toprakta "GENİŞLE" yazısı + halka, rakip ve kabilede bilgi kartı
    //                  (asker sayısı, SALDIR düğmesi). Hiçbir eylem gitmez.
    //   ÇİFT dokunuş = EYLEM (tek seferlik): aynı noktaya DOUBLE_TAP_MS içinde ikinci dokunuş.
    //                  boş toprak -> GENİŞLE · rakip / kabile -> SALDIR (evdeki askerin %75'i) ·
    //                  kara yoluyla ulaşılamayan ada / kıta -> DENİZ ÇIKARMASI.
    // Üçüncü dokunuş yeni bir ilk dokunuş sayılır; çift dokunuş hiçbir zaman sürekli (otomatik) saldırı başlatmaz.
    const now = this.time.now;
    const last = this._lastTap;
    const dbl = !!last && now - last.t < DOUBLE_TAP_MS && Math.hypot(sx - last.x, sy - last.y) < DOUBLE_TAP_DIST;
    if (dbl) {
      this._lastTap = null;
      this._actOnTarget(tile, o);
      return;
    }
    this._lastTap = { t: now, x: sx, y: sy };
    this._previewTarget(tile, o);
  }

  /** Haritada halka (HUD kartı açmadan). Boş toprak önizlemesi için. */
  _markTile(tile) {
    this._select(null);
    this.selectedTile = tile;
    this._drawSelection();
  }

  /**
   * TEK dokunuş: önizleme. Rakip / kabile -> bilgi kartı (HUD, SALDIR düğmesi dahil);
   * boş toprak -> yalnızca halka + yazı. Sunucuya hiçbir şey gönderilmez.
   */
  _previewTarget(tile, owner) {
    const w = this.world;
    if (w.isRuin(tile)) {
      this._select(null);
      this._lastTap = null;
      w.emit('toast', { text: 'Harabe: bu bölge bir süre alınamaz.', kind: 'warn' });
      return;
    }
    const pct = this.hud ? this.hud.selectedPercent : 25;
    if (owner === OWNER.NONE) this._markTile(tile);
    else this._select(tile);

    if (w.needsNaval(tile)) {
      const txt = owner === OWNER.NONE ? `ÇIKARMA %${pct}` : 'ÇIKARMA';
      this._tapLabel(tile, `${txt} • çift dokun`, THEME_CSS.iceSoft);
    } else if (owner === OWNER.NONE) {
      this._tapLabel(tile, `GENİŞLE %${pct} • ~${w.expansionEstimate(pct)} karo • çift dokun`, THEME_CSS.greenSoft);
    } else {
      this._tapLabel(tile, 'SALDIR • çift dokun', THEME_CSS.redSoft);
    }
  }

  /**
   * ÇİFT dokunuş: eylem. Gönderilen eylem dokunulan karoda kısa bir yazıyla gösterilir.
   * Rakip / kabile saldırısı ve çıkarma yalnızca "SALDIR" / "ÇIKARMA" yazar (asker oranı arka planda %75).
   */
  _actOnTarget(tile, owner) {
    const w = this.world;
    if (w.isRuin(tile)) {
      this._select(null);
      w.emit('toast', { text: 'Harabe: bu bölge bir süre alınamaz.', kind: 'warn' });
      return;
    }
    const pct = this.hud ? this.hud.selectedPercent : 25;

    // Ada / ayrı kıta: kara saldırısı kendi sınırında genişler, gemiye ihtiyaç var
    if (w.needsNaval(tile)) {
      if (w.requestNaval(tile, pct)) this._tapLabel(tile, owner === OWNER.NONE ? `ÇIKARMA %${pct}` : 'ÇIKARMA', THEME_CSS.iceSoft);
      return;
    }
    if (w.requestAttack(owner, pct, tile)) {
      if (owner === OWNER.NONE) this._tapLabel(tile, `GENİŞLE %${pct} • ~${w.expansionEstimate(pct)} karo`, THEME_CSS.greenSoft);
      else this._tapLabel(tile, 'SALDIR', THEME_CSS.redSoft);
    }
  }

  /** Dokunulan karoda kısa yüzen yazı (eylemin ne olduğunu gösterir). */
  _tapLabel(tile, text, color) {
    if (this.fx) this.fx.floatText(tile, text, color);
  }

  // -------------------------------------------------------------------
  // BOMBA HEDEFLEME
  //   HUD menüden bomba + ödeme seçilir -> haritada imleç çıkar ->
  //   dokunarak hedef kilitlenir -> tekrar dokun / ATEŞLE ile sunucuya
  //   action:bomb gönderilir. (Fare: imleç fareyi takip eder.)
  // -------------------------------------------------------------------
  beginBombTargeting(bomb, payWith) {
    this._select(null);
    this.bombTargeting = { bomb, payWith, tile: null, valid: false, locked: false };
    this._syncCrosshair();
  }

  cancelBombTargeting() {
    if (!this.bombTargeting && !(this.fx && this.fx.crosshair)) return;
    this.bombTargeting = null;
    if (this.fx) this.fx.setCrosshair(null);
  }

  _bombTargetValid(tile) {
    if (tile === null) return false;
    const map = this.world.map;
    if (map.terrain[tile] === TERRAIN.WATER) return false;
    const o = map.owner[tile];
    if (this.world.isMine(o)) return false;
    return !(o !== OWNER.NONE && this.world.isAllied(o));
  }

  _setBombTile(tile, locked) {
    const tg = this.bombTargeting;
    if (!tg) return;
    tg.tile = tile;
    tg.valid = this._bombTargetValid(tile);
    tg.locked = locked;
    this._syncCrosshair();
  }

  _syncCrosshair() {
    const tg = this.bombTargeting;
    if (!tg || tg.tile === null) {
      this.fx.setCrosshair(null);
      return;
    }
    const spec = COMBAT_CONFIG.bombs.types[tg.bomb];
    this.fx.setCrosshair({
      tile: tg.tile,
      radius: spec ? spec.radius : 3,
      valid: tg.valid,
      color: (BOMB_STYLE[tg.bomb] || BOMB_STYLE.NAPALM).ring,
    });
  }

  _bombTap(tile) {
    const tg = this.bombTargeting;
    if (!tg || tile === null) return;
    if (tg.locked && tg.tile === tile && tg.valid) {
      this.confirmBombTargeting(); // aynı karoya ikinci dokunuş = ateşle
      return;
    }
    this._setBombTile(tile, true);
  }

  confirmBombTargeting() {
    const tg = this.bombTargeting;
    if (!tg || tg.tile === null || !tg.valid) return;
    const sent = this.world.requestBomb(tg.tile, tg.bomb, tg.payWith);
    if (sent) {
      this.cancelBombTargeting(); // sonucu action:result / bomb:launch bildirir
    } else {
      this.world.emit('toast', { text: 'Şu an bomba atılamıyor.', kind: 'warn' });
    }
  }

  /** Maç sonu ekranından: oturumu kapat, ana menüye dön. */
  returnToMenu() {
    this.cancelBombTargeting();
    this.world.leaveToMenu(); // sunucu oturumu hemen kapanır; solma sadece görsel
    fadeTo(this, 'MenuScene');
  }

  /** Elendikten sonra "YENİDEN OYNA": çık ve aynı modda yeni lobiye gir (sahne değişmez). */
  rejoinLobby() {
    this.cancelBombTargeting();
    this.cancelBuildDrag();
    this.world.leaveAndRejoin();
  }

  /** Fare ile hedefleme: kilitlenmediyse imleç fareyi izler. */
  _hoverBombTarget() {
    const tg = this.bombTargeting;
    if (!tg || tg.locked) return;
    const p = this.input.activePointer;
    if (!p || p.wasTouch) return;
    const tile = this._screenToTile(p.x, p.y);
    if (tile !== tg.tile) this._setBombTile(tile, false);
  }

  _select(tile) {
    this.selectedTile = tile;
    this._drawSelection();
    this.hud.setSelectedTile(tile);
  }

  // -------------------------------------------------------------------
  // DÜNYA OLAYLARI
  // -------------------------------------------------------------------
  _bindWorld() {
    const w = this.world;
    const on = (evt, fn) => this._unsubs.push(w.on(evt, fn));

    on('snapshot', () => {
      this._syncBorderStyles();
      this._repaintAll();
      this._buildingsDirty = true;
      this._ruinsDirty = true;
      this._labelAcc = 1000;
      this._viewDirty = true; // yeniden bağlanma: sunucu kamera kutusunu hemen öğrensin
      this._viewAcc = 1000;
      this._focusOnPlayer();
    });
    on('tiles', (list) => this._repaintTiles(list));
    on('emote', (e) => this._showEmote(e.from, e.id));
    // Sunucu lobiye almadı (ör. Ranked kilitli): ana menüye dön
    on('lobbyRejected', () => this.returnToMenu());
    on('buildings', () => { this._buildingsDirty = true; });
    on('ruins', () => { this._ruinsDirty = true; });
    on('stats', () => { /* etiketler zamanlayıcıyla güncellenir */ });
    on('naval', (e) => this._playShip(e));
    on('trade', (e) => this._playTrade(e));
    on('warships', (list) => this._syncWarships(list));
    on('cityRecruits', (c) => { if (c && c.root >= 0) this.fx.floatText(c.root, `+${formatNumber(c.amount)} ASKER`, THEME_CSS.greenSoft); });
    on('tradeGain', (g) => { if (g && g.tile >= 0) this.fx.floatText(g.tile, `+${formatGold(g.amount)}`, THEME_CSS.iceSoft); });
    on('tradeToll', (t) => { if (t && t.warOwner === this.world.youOwner) this.fx.floatText(t.tile, `GÜMRÜK +${formatGold(t.amount)}`, THEME_CSS.iceSoft); });
    on('combat', (e) => this._onCombatFx(e));
    on('territory', (t) => this._onTerritoryFx(t));
    on('goldGain', (g) => this._onGoldGain(g));
    on('suddenDeath', () => {
      this.fx.shake(900, 0.01);
      this.fx.dustFlash(180);
    });
    on('matchStart', () => {
      this._syncWarships([]);
      this._select(null);
      this._syncBorderStyles();
      this._repaintAll();
      for (const pl of this.platePool.values()) pl.key = ''; // kozmetikler yeniden çizilsin
      this.cancelBombTargeting();
      this.cancelBuildDrag();
      this._focusedOnce = false;
      this.followLeader = true;
      this._glide = null;
      this._followOwner = 0;
      this._followTile = null;
      for (const e of this._emotes.values()) { e.active = false; e.box.setVisible(false); }
      this._viewDirty = true;
      this._viewAcc = 1000;
    });
    on('matchEnd', () => { this.cancelBombTargeting(); this.cancelBuildDrag(); this._glide = null; });
    on('youEliminated', (e) => this._onYouEliminated(e));
    on('phase', (p) => {
      if (p === 'lobby') this._select(null);
      if (p !== 'playing') { this.cancelBombTargeting(); this.cancelBuildDrag(); }
    });
  }

  /** Bomba olayları: füze uçuşu, patlama, sarsıntı, SAM önlemesi. */
  _onCombatFx(e) {
    switch (e.type) {
      case 'attack:start': {
        // Sadece benimle ilgili saldırılar için ok (performans + okunabilirlik)
        const me = this.world.youOwner;
        if (e.attacker !== me && e.target !== me) break;
        const line = this._attackLine(e.attacker, e.target, e.tile);
        if (line) {
          // Saldıranın kuşandığı "İz" rengi (yoksa: ben mavi, düşman kırmızı). Bana yönelen saldırı kırmızı hâle alır.
          const trail = this.world.ownerCosmetic(e.attacker, 'trail');
          const base = e.attacker === me ? THEME.ice : THEME.red;
          this.fx.attackArrow(line.from, line.to, trail ? trail.color : base, this.time.now, trail ? trail.color2 : null, e.attacker !== me);
        }
        break;
      }
      case 'bomb:launch':
        this.fx.missile(e, this.world.ownerCosmetic(e.attacker, 'blast'));
        break;
      case 'bomb:warning':
        // hedef karoda "FÜZE GELİYOR!" işareti (yalnızca hedeflenen oyuncuda tetiklenir)
        if (e.target === this.world.youOwner) this.fx.floatText(e.tile, 'FÜZE GELİYOR!', THEME_CSS.redSoft);
        break;
      case 'eliminated': {
        // Elenme efekti: oyuncunun kaybettiği son karoda, kuşandığı kozmetikle (yoksa sade duman)
        const lt = this.world.lastLostTile[e.owner];
        if (lt >= 0) this.fx.elimination(lt, this.world.ownerCosmetic(e.owner, 'elim'));
        break;
      }
      case 'bomb:explode': {
        this.fx.explosion(e.tile, e.bomb, e.radius, e.id, this.world.ownerCosmetic(e.attacker, 'blast'));
        if (e.bomb === 'HYDROGEN') {
          this.fx.shake(700, 0.014);
          this.fx.dustFlash(260);
        } else if (e.bomb === 'NUCLEAR') {
          this.fx.shake(450, 0.007);
          this.fx.dustFlash(160);
        }
        break;
      }
      case 'bomb:intercepted':
        this.fx.intercepted(e.tile, e.id);
        break;
      case 'building:destroyed':
        if (e.owner === this.world.youOwner) this.fx.floatText(e.tile, 'BİNA YIKILDI', THEME_CSS.redSoft);
        this._buildingsDirty = true;
        break;
      default:
        break;
    }
  }

  /**
   * Kendi fetih / kayıplarım: karo flaşı + yüzen metin.
   * "+Altın" balonu burada HESAPLANMAZ: sunucunun gönderdiği gerçek tutar (oran çarpanı dahil) `_onGoldGain` ile yazılır.
   * "-Asker" miktarı ise karo başı ortalama askerden TAHMİN edilir (sadece görsel).
   */
  _onTerritoryFx({ gained, lost }) {
    const now = this.time.now;
    if (gained.length) {
      this.fx.flashTiles(gained.slice(0, 80), now);
      this._lastGainTile = gained[gained.length - 1];
      this._flushGold(now); // altın olayı karo deltasından önce / sonra gelebilir: bekleyen tutarı hemen yaz
    }
    if (lost.length) {
      const me = this.world.youOwner;
      const tiles = Math.max(1, this.world.map.tileCount[me] + lost.length);
      const est = Math.round((this.world.getDisplayTroops() / tiles) * lost.length);
      if (est > 0 && now - (this._lastLossText || 0) > 450) {
        this._lastLossText = now;
        this.fx.floatText(lost[0], `-${formatNumber(est)} Asker`, THEME_CSS.redSoft);
      }
    }
  }

  /** Sunucudan gelen GERÇEK fetih altını (cebime girenle birebir aynı). 350 ms içindekiler tek balonda toplanır. */
  _onGoldGain({ amount }) {
    if (!(amount > 0)) return;
    this._pendingGold += amount;
    this._flushGold(this.time.now);
  }

  _flushGold(now) {
    if (!(this._pendingGold > 0) || this._lastGainTile === undefined || this._lastGainTile < 0) return;
    if (now - this._lastGoldText <= 350) return;
    this.fx.floatText(this._lastGainTile, `+${formatNumber(this._pendingGold)} Altın`, THEME_CSS.goldSoft);
    this._pendingGold = 0;
    this._lastGoldText = now;
  }

  /**
   * Bir nesneyi DENİZ ROTASI boyunca oynatır (Revizyon 36: gemiler yalnızca denizde gider; rota sunucuyla aynı SeaPath
   * işleviyle bulunur, olayla taşınmaz). `onPoint(p)` her karede konum + gidiş yönüyle çağrılır.
   */
  _sail(obj, tiles, durationMs, onPoint, onDone) {
    const put = (f) => {
      const p = routePoint(tiles, f);
      obj.setPosition(p.x * TILE, p.y * TILE);
      if (onPoint) onPoint(p);
    };
    put(0);
    this.tweens.addCounter({
      from: 0, to: 1, duration: Math.max(300, durationMs), ease: 'Linear',
      onUpdate: (tw) => put(tw.getValue()),
      onComplete: () => { put(1); if (onDone) onDone(); },
    });
  }

  /** Deniz çıkarması: sunucu süreyi deniz rotasının uzunluğuna göre hesaplar; animasyon aynı rotayı burada oynar. */
  _playShip(e) {
    const map = this.world.map;
    if (!e || !(e.fromTile >= 0) || !(e.toTile >= 0)) return;
    const route = seaRoute(map, e.fromTile, e.toTile);
    if (!route.ok) return; // rota yok: sunucu zaten başlatmaz
    const color = this._ownerColor(e.attacker);
    const ship = this._addWorld(
      this.add.triangle(0, 0, 0, -9, 7, 8, -7, 8, color).setStrokeStyle(2, THEME.text, 1),
      this.shipLayerDepth
    );
    ship.setScale(1 / Math.max(this.zoom, 0.6));
    this._sail(ship, route.tiles, e.durationMs || 3000, (p) => {
      if (Math.abs(p.dx) + Math.abs(p.dy) > 1e-6) ship.setRotation(Math.atan2(p.dy, p.dx) + Math.PI / 2);
    }, () => ship.destroy());
  }

  /**
   * Ticaret gemisi (Revizyon 35): sunucu yolculuğu olay olarak verir; burada yalnızca animasyon oynar.
   * Savaş gemisi gümrüğüne yönlendirilmişse rota kaynak -> rıhtım (viaTile) -> hedef olur. Revizyon 36: her ayak
   * deniz rotasıdır (karadan geçmez); pruva gidiş yönüne göre aynalanır.
   */
  _playTrade(e) {
    const map = this.world.map;
    if (!e || !(e.fromTile >= 0) || !(e.toTile >= 0)) return;
    const hasVia = e.viaTile >= 0;
    const leg1 = seaRoute(map, e.fromTile, hasVia ? e.viaTile : e.toTile);
    const leg2 = hasVia ? seaRoute(map, e.viaTile, e.toTile) : null;
    if (!leg1.ok || (hasVia && !leg2.ok)) return;
    const ship = this._shipGfx(e.owner);
    const total = Math.max(500, e.durationMs || 3000);
    const firstMs = hasVia && e.viaAt > e.departAt ? Math.max(300, e.viaAt - e.departAt) : total;
    const face = (p) => {
      const dir = p.dx >= 0 ? 1 : -1;
      if (Math.abs(p.dx) > 1e-6 && ship.shipDir !== dir) this._scaleShip(ship, TRADE_SHIP_SCALE, dir);
    };
    this._scaleShip(ship, TRADE_SHIP_SCALE, 1);
    this._sail(ship, leg1.tiles, firstMs, face, () => {
      if (!hasVia) { ship.destroy(); return; }
      this._sail(ship, leg2.tiles, Math.max(300, total - firstMs), face, () => ship.destroy());
    });
  }

  /**
   * Gemi gövdesi: sahibin kuşandığı GEMİ SKİNİ (kind / c1 / c2); yoksa sahip rengiyle düz gövde.
   * Ticaret ve savaş gemisi aynı boyayı taşır (Revizyon 35).
   */
  _shipGfx(owner) {
    const g = this._addWorld(this.add.graphics(), this.shipLayerDepth);
    const skin = this.world.ownerCosmetic(owner, 'ship');
    const kind = skin && skin.kind ? skin.kind : 'plain';
    const hull = skin && Number.isFinite(skin.c1) ? skin.c1 : this._ownerColor(owner);
    const accent = skin && Number.isFinite(skin.c2) ? skin.c2 : THEME.text;
    drawShipHull(g, -SHIP_BOX_W / 2, -SHIP_BOX_H / 2, SHIP_BOX_W, SHIP_BOX_H, kind, hull, accent);
    g.skin = { kind, hull, accent };
    return g;
  }

  /** Gemiyi yakınlaştırmaya göre ölçekler; dir = +1 sağa / -1 sola bakar (pruva sağdadır). */
  _scaleShip(g, base, dir = 1) {
    g.shipDir = dir;
    g.shipBase = base;
    g.setScale((dir * base) / Math.max(this.zoom, 0.6), base / Math.max(this.zoom, 0.6));
  }

  /** Savaş gemileri: sunucu listesinden kalıcı işaretler (kendi gemim için gümrük menzili halkası). */
  _syncWarships(list) {
    const map = this.world.map;
    if (!this._warshipObjs) this._warshipObjs = new Map();
    const me = this.world.youOwner;
    const seen = new Set();
    for (const w of list || []) {
      seen.add(w.id);
      const x = (map.xOf(w.tile) + 0.5) * TILE;
      const y = (map.yOf(w.tile) + 0.5) * TILE;
      let o = this._warshipObjs.get(w.id);
      if (!o) {
        const hull = this._shipGfx(w.owner);
        hull.setPosition(x, y);
        const color = this._ownerColor(w.owner);
        const ring = w.owner === me
          ? this._addWorld(this.add.circle(x, y, TRADE_CONFIG.warship.radius * TILE, color, 0.07).setStrokeStyle(1, color, 0.55), this.shipLayerDepth - 1)
          : null;
        o = { hull, ring };
        this._warshipObjs.set(w.id, o);
      }
      this._scaleShip(o.hull, WARSHIP_SCALE, 1);
    }
    for (const [id, o] of [...this._warshipObjs]) {
      if (seen.has(id)) continue;
      o.hull.destroy();
      if (o.ring) o.ring.destroy();
      this._warshipObjs.delete(id);
    }
  }

  // -------------------------------------------------------------------
  // YENİDEN BOYUTLANDIRMA
  // -------------------------------------------------------------------
  _onResize(size) {
    const w = size.width;
    const h = size.height;
    this.cameras.main.setSize(w, h);
    this.uiCam.setSize(w, h);
    this._recomputeMinZoom();
    this._applyCamera();
    if (this.hud) this.hud.layout(w, h);
  }

  // -------------------------------------------------------------------
  // KARE GÜNCELLEMESİ
  // -------------------------------------------------------------------
  update(time, delta) {
    if (!this.fx) return; // sahne kapanırken
    if (this._pendingGold > 0) this._flushGold(time); // 350 ms sınırı yüzünden bekleyen balon kalmasın
    // Kendi bölgemin parlak çerçevesi: sahip değişince (maç başı / yeniden bağlanma) yeniden kurulur
    const me = this.world.youOwner || 0;
    if (this.mapRenderer && me !== this._ownFrameOwner) {
      this._ownFrameOwner = me;
      this.mapRenderer.setOwnOwner(me);
    }
    this._updateLod(); // sürükle-bırak / hedefleme başlayınca bitince seviye değişebilir
    if (this._buildingsDirty && this._shownLod >= 1) this._drawBuildings(); // BÖLGE seviyesinde çizilmez
    this._consAcc += delta;
    if (this._consAcc >= 150 && (this._consDrawn || this.world.constructions.size > 0)) {
      this._consAcc = 0;
      this._drawConstruction(); // iskele ilerleme çubukları (iskele kalmayınca bir kez temizler)
    }
    this._ruinAcc += delta;
    if (this._ruinAcc >= 1000) {
      this._ruinAcc = 0;
      // Süresi dolan kraterleri temizle ve katmanı yenile
      if (this.world.map.pruneRuins(this.world.gameNow()) > 0) this._ruinsDirty = true;
    }
    if (this._ruinsDirty && this._shownLod >= 1) this._drawRuins();
    if (this.buildDrag) this._dragEdgePan(delta);
    if (this._homePulse || (this.homeGfx && this._homeDrawn)) { this._drawHomePulse(delta); this._homeDrawn = !!this._homePulse; }
    if (this.mapRenderer) this.mapRenderer.update(time);
    if (this.settings) this.settings.frame(time, delta);
    this._animatePlates(time);
    this._tickEmotes(delta);
    this.world.tickClock();
    this._stepGlide(delta);
    this._tickFollow(delta);
    this._hoverBombTarget();
    this.fx.update(time, delta, this.zoom);

    this._labelAcc += delta;
    if (this._labelAcc >= 400) {
      this._labelAcc = 0;
      this._refreshLabels();
    }

    if (!this._focusedOnce && this.world.phase === 'playing' && this.world.youOwner) {
      this._focusOnPlayer();
    }

    // Kamera kutusunu sunucuya bildir (işaret süzgeci): kamera hareketleri bu karede bittikten SONRA, en fazla 1/sn
    this._viewAcc += delta;
    if (this._viewDirty && this._viewAcc >= 1000) {
      this._viewAcc = 0;
      if (this.world.reportView(this._viewRect())) this._viewDirty = false; // kamera değişmedikçe susar
    }

    if (this.hud) this.hud.update(time, delta);
    if (this.tutorial) this.tutorial.update(time, delta);
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    if (this.settings) { this.settings.stopPlay(); this.settings.resetHeat(); } // yeni maç temiz kalite ile başlar
    this.scale.off('resize', this._onResize, this);
    this.input.off('pointerdown', this._onPointerDown, this);
    this.input.off('pointermove', this._onPointerMove, this);
    this.input.off('pointerup', this._onPointerUp, this);
    this.input.off('pointerupoutside', this._onPointerUp, this);
    this.input.off('wheel');
    if (this.input.keyboard && this.input.keyboard.off && this._onEsc) this.input.keyboard.off('keydown-ESC', this._onEsc);
    this.bombTargeting = null;
    this.buildDrag = null;
    if (this.tweens && this.tweens.killAll) this.tweens.killAll();
    if (this.tutorial) this.tutorial.destroy();
    this.tutorial = null;
    if (this._emotes) {
      for (const e of this._emotes.values()) { if (e.box && e.box.destroy) e.box.destroy(); }
      this._emotes.clear();
    }
    if (this.hud) this.hud.destroy();
    if (this.fx) this.fx.destroy();
    if (this.mapRenderer) this.mapRenderer.destroy();
    this.hud = null;
    this.fx = null;
    this.mapRenderer = null;
    this._pointers.clear();
    // Harita dokuları (4 x 1440x570 canvas) MapRenderer.destroy() içinde kaldırılır; bir sonraki create() yeniden üretir
  }
}
