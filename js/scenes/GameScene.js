// =====================================================================
// VANTAGE: World PvP - js/scenes/GameScene.js
// Haritanın ekrana çizilmesi, kamera (zoom/pan), dokunmatik karo seçimi,
// bina simgeleri, bölge etiketleri ve deniz çıkarması animasyonları.
//
// PERFORMANS:
//   - Tüm harita TEK bir canvas dokusuna (harita boyutunda: 600x240 piksel) çizilir ve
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
import { noteHot, hotEdges } from '../ui/WarBorder.js';
import Phaser from 'phaser';
import { ALERTS } from '../i18n/tr.js';
import { TAP, tapSlopFor, classifyGesture } from '../ui/Layout.js';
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
  isPlayerOwner,
} from '../systems/Map.js';
import { BUILDINGS, stackBadgeText } from '../config.js';
import { formatNumber, formatGold } from '../systems/ClientWorld.js';
import { COMBAT_CONFIG } from '../systems/Combat.js';
import { TRADE_CONFIG, warshipPatrolPlan, warshipPatrolPoint } from '../systems/Trade.js';
import { seaRoute, routePoint } from '../systems/SeaPath.js';
import { HUD } from '../ui/HUD.js';
import { drawFlameFrame } from '../ui/Neon.js';
import { flameTick, runtime } from '../ui/UiRuntime.js';
import { adaptInt, ownerAdjacency, a11yPatternPlan } from '../data/colorblind.js';
import { PAL } from '../ui/Plates.js';
import { plateWorldScale, plateFade, shortRankLabel, shortName, PLATE_RULES } from '../ui/PlateMetrics.js';
import { drawNameFrame, drawEmblemBadge, PATTERN_KINDS, drawShipHull } from '../ui/CosmeticArt.js';
import { makeEmblemGlyph, setEmblemGlyph, emblemInk } from '../ui/EmblemIcons.js';
import { getFlag, drawFlag } from '../data/flags.js';
import { Effects, BOMB_STYLE } from '../ui/Effects.js';
import { GainMerger, ECON } from '../ui/EconomyFx.js';
import { MapRenderer } from '../ui/MapRenderer.js';
import { THEME, THEME_CSS, TERRAIN_COLORS, FONT_FAMILY, fs } from '../ui/Theme.js';
import { drawIcon, makeIcon, setIcon, BUILDING_ICON } from '../ui/Icons.js';
import { ensureBuildingArt, drawTruck } from '../ui/BuildingArt.js';
import { BuildingFx } from '../ui/BuildingFx.js';
import { FrontlineLayer } from '../ui/Frontline.js';
import { CaptureFx } from '../ui/CaptureFx.js';
import { ensureShipArt, shipScale, SHIP_TEX_W, SHIP_TEX_H } from '../ui/ShipArt.js';
import { getEmote, emoteLook } from '../data/emotes.js';
import { getCosmetic, isPrestigeItem } from '../data/cosmetics.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { Tutorial } from '../ui/Tutorial.js';
import { ContextHints } from '../ui/Hints.js';

const TILE = 8;                         // 1 karo = 8 dünya pikseli
const SCAFFOLD_ALPHA_MIN = 0.8;         // Revizyon 44: iskele görselinin başlangıç saydamlığı (inşa bitince 1'e yaklaşır)
const SCAFFOLD_TINT = 0xffffff;            // Revizyon 96: iskelede ek karartma YOK (koyu bina + düşük saydamlık + karartma = siyah leke)
const ART_TINT = 0xd2d2d2;                 // Revizyon 50: bina görsellerine hafif karartma (çarpan; parlak / neon görünüm yok)
const SCAFFOLD_ALPHA_MAX = 0.95;
// Gemi gövdesi sanal kutuda (72x44) çizilir, ölçekle küçültülür (kozmetik süsleri bu kutuya göre tasarlıdır)
const SHIP_BOX_W = 72;
const SHIP_BOX_H = 44;
const TRADE_SHIP_SCALE = 0.34;
const WARSHIP_SCALE = 0.5;
const WORLD_W = MAP_WIDTH * TILE;
const WORLD_H = MAP_HEIGHT * TILE;
const MAX_ZOOM = 6;
const WHEEL_TAU_MS = 40;       // Revizyon 76: tekerlek zoom yumuşatma (~3τ = 120 ms)
const INERTIA_MIN_V = 0.4;     // px/ms: bunun altında momentum yok
const INERTIA_STOP_V = 0.03;   // px/ms: bunun altında momentum biter
const INERTIA_DAMP = 0.92;     // 60 fps'te kare başına sönüm
const INERTIA_STALE_MS = 80;   // son harekete bu kadar süre geçtiyse momentum yok
const CAMERA_MARGIN = 80;               // harita kenarından taşabilecek pay (dünya px)
// Dokunuş / kaydırma ayrımı Layout.js'te (TAP, tapSlopFor, classifyGesture): dokunmatik 12 px, fare 6 px, 400 ms
const DOUBLE_TAP_MS = TAP.doubleMs;     // çift dokunuş penceresi (ikinci dokunuş = eylem)
const DOUBLE_TAP_DIST = TAP.doubleDist; // iki dokunuş arası en fazla mesafe (px)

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

const DRAG_REASONS = Object.freeze({
  out_of_bounds: 'Bina harita dışına taşıyor.',
  water: 'Bina suya taşıyor.',
  not_owner: 'Binanın tüm alanı kendi toprağı olmalı.',
  occupied: 'Bu alanda başka bir bina var.',
  ruins: 'Bomba krateri: bu bölge bir süre inşa edilemez.',
  not_coastal: 'Liman kıyıya kurulmalı.',
  not_enough_gold: 'Yeterli Altın yok.',
  station_not_water: 'Savaş gemisi denize konur: bir su karosuna dokun.',
  station_far: 'Savaş gemisi limana en çok 8 karo yakın olmalı.',
  no_free_port: 'Savaş gemisi için boş bitmiş liman yok.',
  too_many_warships: 'Savaş gemisi sınırına ulaşıldı.',
  no_port: 'Önce bitmiş bir Liman gerekir.',
  tutorial_stack: 'Yeni Fabrika, mevcut Fabrikanın üstüne konmalı.',
});

export class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' });
  }

  /** MenuScene'den { mode: 'casual' | 'ranked' } gelir. */
  init(data) {
    this.matchMode = data && data.mode === 'ranked' ? 'ranked' : 'casual';
    // Revizyon 94: lobiden gelen giriş (aynı odaya birlikte) ve ÖZEL MAÇ (ödülsüz)
    this.partyId = data && typeof data.partyId === 'string' ? data.partyId : null;
    this.matchCustom = !!(data && data.custom === true && this.partyId);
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
    this.troopPool = new Map(); // Revizyon 41: asker sayısı ayrı Text (altın renk)
    this.platePool = new Map(); // isim plakası: rütbe, amblem, bayrak, çerçeve (etiketin arkasında)
    this._badgePool = [];       // yığın rozeti metinleri ("ŞEHİR x3")
    this._scaffoldArt = new Map(); // Revizyon 44: iskele kökü -> 2.5D görsel (ilerlemeye göre saydamlığı değişir)
    this._artPool = [];         // Revizyon 42: bina 2.5D görselleri (dokuya pişirilmiş Image'lar; harita güncellemesinde yeniden ÇİZİLMEZ)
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
    this._inertia = null;      // Revizyon 76: pan momentumu { vx, vy } (ekran px/ms)
    this._wheelZ = null;       // Revizyon 76: tekerlek zoom hedefi { sx, sy, z }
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
    this._gainMerge = new GainMerger(); // Revizyon 64: konvoy / ticaret / gümrük ödülleri 800 ms içinde tek yazıda toplanır
    this._gainInfo = new Map();

    this.lod = 2;               // zoom'dan gelen detay seviyesi (histerezisli)
    this._shownLod = -1;        // ekrana uygulanan seviye (sürükle-bırak / bomba hedeflemede en az 1)
    this._ownFrameOwner = -1;   // parlak kendi-bölge çerçevesinin sahibi
    this._homePulse = null;     // "Üssüme Dön" halkaları { x, y, t }

    this._applyMapTheme(); // yalnızca benim ekranım: kuşandığım harita teması
    this._ownerPattern = new Uint8Array(256); // sahip -> toprak deseni (0 = yok)
    this._ownerPatStrong = new Uint8Array(256); // Revizyon D 6-B: 1 = erişilebilirlik deseni (daha belirgin çizilir)
    this._a11yPlan = new Map();                 // sahip -> ücretsiz erişilebilirlik deseni (kalıcı, yalnız bu ekranda)
    this._a11yAt = -1e9;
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
    // Bağlamsal ipuçları (Revizyon 46): ilk kez karşılaşılan durumlarda tek seferlik kısa şerit (eğitim sürerken bekler)
    this.hints = new ContextHints(this, this.hud, this.world, this.tutorial);

    this._bindInput();
    this._bindAudioListener();
    this._bindWorld();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
    if (this.settings) {
      this.settings.startPlay(this.time ? this.time.now : 0);
      // Isı koruması oyun sırasında kaliteyi düşürürse harita ayrıntısı hemen yenilenir
      this._unsubs.push(this.settings.on('effective', () => { this._shownLod = -1; if (this.mapRenderer) this._updateLod(); }));
    }

    // Esc: AYRIL onay penceresi (masaüstü kolaylığı)
    this._onEsc = () => {
      const h = this.hud;
      if (!h) return;
      if (h.leaveOpen) h.closeLeave();
      else if (h.menuOpen) h.closeMenu();
      else h.openMenu();
    };
    if (this.input.keyboard && this.input.keyboard.on) this.input.keyboard.on('keydown-ESC', this._onEsc);

    // Bağlan ve lobiye gir (Ranked / Casual)
    this.network.connect();
    this.world.joinLobby(this.matchCustom ? 'custom' : (this.matchMode || 'casual'), { partyId: this.partyId });
    // Revizyon 56: yükleme ekranı (ilerleme çubuğu + ipuçları) bu sahnenin ÜSTÜNE biner; bağlantı / lobi hazır olunca kendini kapatır
    if (this.scene && typeof this.scene.launch === 'function') {
      this.scene.launch('LoadingScene');
      if (typeof this.scene.bringToTop === 'function') this.scene.bringToTop('LoadingScene');
    }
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
    this.allyGfx = this._addWorld(this.add.graphics(), 1.5); // Revizyon 63: müttefik sınırı (soluk çift çizgi)
    this._allyAcc = 1000;
    this.hotGfx = this._addWorld(this.add.graphics(), 1.55); // Revizyon 75: sıcak sınır (son 20 sn'de el değiştiren cephe)
    this._hot = new Map();
    this._hotAcc = 1000;
    this._traitorMarks = new Map();
    this._traitorSig = '';
    this.laneGfx = this._addWorld(this.add.graphics(), 1.45); // Revizyon 45: ticaret gemisi deniz yolları (soluk kesik şerit; yalnızca değişince çizilir)
    this._lanes = new Map();
    this.roadGfx = this._addWorld(this.add.graphics(), 1.6); // Revizyon 43: Fabrika - Şehir yolları (yalnızca değişince yeniden çizilir)
    this._roadsDirty = true;
    this.buildGfx = this._addWorld(this.add.graphics(), 2);
    // Revizyon 49: bina canlılık katmanı (fabrika dumanı, liman suyu, şehir pencere ışıkları): pişirilmiş dokuların ÜSTÜNDE tek ucuz Graphics
    this.buildFx = new BuildingFx(this._addWorld(this.add.graphics(), 2.1));
    // Revizyon 54: CANLI CEPHE (savaşan sınırda küçük mat birlikler; havuzlu Image, çizim yok) + BİNA DEVİR EFEKTİ (nadir, olay başına)
    this.frontline = new FrontlineLayer(this, (obj, depth) => this._addWorld(obj, depth), (o) => this._ownerColor(o));
    this.captureFx = new CaptureFx(this, (obj, depth) => this._addWorld(obj, depth));
    this.consGfx = this._addWorld(this.add.graphics(), 2.2); // inşa ilerleme çubukları (her karede değil, 150 ms'de bir)
    this._consAcc = 0;
    this._consDrawn = false;
    // Sahne nesnesi yeniden başlatmada AYNI kalır: önceki maçtan kalan (yok edilmiş) görseller / kayıtlar sıfırlanır
    this._ghostArt = null; this._landings = null; this._shipSet = null; this._warshipObjs = null;
    this.ghostGfx = this._addWorld(this.add.graphics(), 7);  // sürükle-bırak bina hayaleti
    this.rangeGfx = this._addWorld(this.add.graphics(), 6.9); // Revizyon 53: seçili SAM / Karakol koruma alanı
    this.homeGfx = this._addWorld(this.add.graphics(), 4.4); // "Üssüme Dön" halkaları
    this.shipLayerDepth = 3;
  }

  /**
   * Çok karolu bina çizimi: zemin plakası + türe özgü simge.
   * (px, py) = kaplama alanının sol-üst dünya koordinatı, size = karo cinsinden kenar.
   */
  _drawBuildingShape(g, id, px, py, size, alpha = 1, accent = THEME.text, theme = null, skipIcon = false) {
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

    // Revizyon 42: haritadaki bitmiş binalarda simge yerine 2.5D görsel (BuildingArt dokusu) Image olarak üstüne konur
    if (skipIcon) return;
    // Simge: tek renkli vektör bina ikonu (js/ui/Icons.js), kart ve sürükle-bırak hayaletinde aynı çizim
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
  _drawScaffoldShape(g, px, py, size, accent, fill = true) {
    const W = size * TILE;
    if (fill) {
      g.fillStyle(THEME.shadow, 0.55);
      g.fillRect(px + 0.5, py + 0.5, W - 1, W - 1);
    }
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
    g.lineStyle(1, accent, fill ? 0.45 : 0.3);
    g.lineBetween(px + 1, py + 1, px + W - 1, py + W - 1);
    g.lineBetween(px + W - 1, py + 1, px + 1, py + W - 1);
    if (!fill) { // köşe direkleri: iskele hissi (görselin üstünde)
      g.lineStyle(1.5, accent, 0.9);
      for (const [cx, cy] of [[px + 1, py + 1], [px + W - 1, py + 1], [px + 1, py + W - 1], [px + W - 1, py + W - 1]]) g.strokeRect(cx - 1, cy - 1, 2, 2);
    }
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
      const map = w.map;
      if (map.pending[c.root] > 0 && map.pending[c.root] >= map.stack[c.root]) {
        // Revizyon 44: iskele çizgileri görselin ÜSTÜNDE; görsel inşa ilerledikçe belirginleşir
        const o = map.owner[c.root];
        const rgb = w.ownerRGB;
        const acc = o ? (rgb[o * 3] << 16) | (rgb[o * 3 + 1] << 8) | rgb[o * 3 + 2] : THEME.text;
        this._drawScaffoldShape(g, px, py, size, acc, false);
        const img = this._scaffoldArt && this._scaffoldArt.get(c.root);
        if (img && img.active !== false) img.setAlpha(SCAFFOLD_ALPHA_MIN + (SCAFFOLD_ALPHA_MAX - SCAFFOLD_ALPHA_MIN) * Math.max(0, Math.min(1, k)));
      }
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
    const fxList = [];
    let artUsed = 0;
    this._scaffoldArt.clear();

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
        // Revizyon 44: iskele de BİTMİŞ binanın 2.5D çizimini taşır (soluk, ilerledikçe belirginleşir); iskele çizgileri ve ilerleme çubuğu
        // üst katmanda (_drawConstruction). Etkisiz, savunmasız olduğu çizgilerden + soluklıktan okunur.
        const artKey = ensureBuildingArt(this, id, size, accent);
        if (artKey) {
          // Revizyon 53: iskelede KOYU plaka çizilmez (düşük saydamlıkla birleşince bina siyah kalıyordu); yalnızca sahip renginde açık zemin
          // Revizyon 96: açık "çizim kâğıdı" zemini (koyu görsel koyu araziyle birleşip siyah kalmasın) + sahip rengi
          g.fillStyle(0xcdd3da, 0.3);
          g.fillRect(px + 0.5, py + 0.5, size * TILE - 1, size * TILE - 1);
          g.fillStyle(accent, 0.16);
          g.fillRect(px + 0.5, py + 0.5, size * TILE - 1, size * TILE - 1);
        } else {
          this._drawBuildingShape(g, id, px, py, size, 0.6, accent, o ? this.world.ownerCosmetic(o, 'bldg') : null, false);
        }
        if (artKey) {
          const img = this._showArt(artUsed++, artKey, px, py, size, SCAFFOLD_ALPHA_MIN, SCAFFOLD_TINT);
          this._scaffoldArt.set(i, img);
        } else {
          this._drawScaffoldShape(g, px, py, size, accent);
        }
      } else {
        const artKey = ensureBuildingArt(this, id, size, accent); // doku yalnızca ilk görünüşte üretilir (önbellek)
        this._drawBuildingShape(g, id, px, py, size, 1, accent, o ? this.world.ownerCosmetic(o, 'bldg') : null, !!artKey);
        if (artKey) this._showArt(artUsed++, artKey, px, py, size);
        if (artKey && (id === 'FACTORY' || id === 'PORT' || id === 'CITY')) fxList.push({ id, px, py, size, seed: i });
      }
      if (map.stack[i] > 1) stacks.push({ px, py, size, id, count: map.stack[i] });
    }
    for (let k = artUsed; k < this._artPool.length; k++) {
      this._artPool[k]._used = false;
      this._artPool[k].setVisible(false);
    }
    this._badgeList = stacks;
    this._drawRange(); // bina yıkıldı / bitti: koruma alanı güncel kalsın
    if (this.buildFx) this.buildFx.setList(fxList);
    this._layoutBadges();
    this._buildingsDirty = false;
  }

  /**
   * Fabrika - Şehir YOLLARI (Revizyon 43): çakıl kenar + asfalt + kesik orta çizgi. Yalnızca yol listesi değişince çizilir
   * (kareler arasında yeniden hesap yok); bölge seviyesinde hiç çizilmez. Kendi yollarımın orta çizgisi sahip renginde.
   */
  _drawRoads() {
    const g = this.roadGfx;
    g.clear();
    const roads = this.world.roads || [];
    const me = this.world.youOwner;
    const pt = (t) => [((t % MAP_WIDTH) + 0.5) * TILE, (Math.floor(t / MAP_WIDTH) + 0.5) * TILE];
    const stroke = (pts, w, color, alpha) => {
      g.lineStyle(w, color, alpha);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.strokePath();
    };
    for (const r of roads) {
      const pts = r.tiles.map(pt);
      if (pts.length < 2) continue;
      stroke(pts, 5.2, 0x8a8570, 0.5);   // çakıl / toprak kenar
      stroke(pts, 3.6, 0x2b2f33, 0.92);  // asfalt
      // kesik orta çizgi (3 px çizgi / 3 px boşluk)
      const mine = r.owner === me;
      const col = mine ? this._ownerColor(r.owner) : 0xd8cf9a;
      g.lineStyle(0.7, col, mine ? 0.8 : 0.5);
      let carry = 0;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len === 0) continue;
        const ux = (x1 - x0) / len;
        const uy = (y1 - y0) / len;
        let d = -carry;
        while (d < len) {
          const a = Math.max(0, d);
          const b = Math.min(len, d + 3);
          if (b > a) g.lineBetween(x0 + ux * a, y0 + uy * a, x0 + ux * b, y0 + uy * b);
          d += 6;
        }
        carry = (len + carry) % 6;
      }
    }
    this._roadsDirty = false;
  }

  /**
   * Revizyon 45: ticaret gemilerinin gittiği deniz yolları haritada soluk kesik şerit olarak kalır (kara yolları gibi);
   * böylece hangi limanın hangisiyle bağlı olduğu okunur. Yol, gemi seferiyle kaydedilir; 4 dk görülmeyen yol silinir (liman gitti).
   * Kendi limanlarımın yolları sahibin renginde ve daha belirgin. Yalnızca değişince yeniden çizilir.
   */
  _noteLane(e, route) {
    if (!e || !route || !route.ok || route.tiles.length < 2) return;
    const key = `${e.fromTile}:${e.toTile}`;
    const old = this._lanes.get(key);
    this._lanes.set(key, { tiles: route.tiles, owner: e.owner, seen: this.time.now });
    if (!old || old.owner !== e.owner) this._lanesDirty = true;
    if (this._lanes.size > 60) {
      let oldest = null;
      for (const [k, v] of this._lanes) if (!oldest || v.seen < oldest[1].seen) oldest = [k, v];
      if (oldest) { this._lanes.delete(oldest[0]); this._lanesDirty = true; }
    }
  }

  _pruneLanes() {
    let changed = false;
    for (const [k, v] of this._lanes) if (this.time.now - v.seen > 240000) { this._lanes.delete(k); changed = true; }
    if (changed) this._lanesDirty = true;
  }

  _drawLanes() {
    const g = this.laneGfx;
    g.clear();
    const me = this.world.youOwner;
    const pt = (t) => [((t % MAP_WIDTH) + 0.5) * TILE, (Math.floor(t / MAP_WIDTH) + 0.5) * TILE];
    for (const lane of this._lanes.values()) {
      const pts = lane.tiles.map(pt);
      const mine = lane.owner === me;
      g.lineStyle(mine ? 1.1 : 0.8, mine ? this._ownerColor(lane.owner) : 0xcfe0e6, mine ? 0.5 : 0.22);
      let carry = 0;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len === 0) continue;
        const ux = (x1 - x0) / len;
        const uy = (y1 - y0) / len;
        let d = -carry;
        while (d < len) {
          const a = Math.max(0, d);
          const b = Math.min(len, d + 4);
          if (b > a) g.lineBetween(x0 + ux * a, y0 + uy * a, x0 + ux * b, y0 + uy * b);
          d += 9;
        }
        carry = (len + carry) % 9;
      }
    }
    this._lanesDirty = false;
  }

  /** Konvoy kamyonu: sunucu olayındaki yolu (anahtar) bulur ve yol boyunca oynatır. Bölge seviyesinde / yol yoksa oynatılmaz. */
  _playConvoy(e) {
    if (!e || this._shownLod < 1) return;
    const road = this.world.roadOf(e.link);
    if (!road || road.tiles.length < 2) return;
    const truck = this._addWorld(this.add.graphics(), this.shipLayerDepth - 0.5);
    drawTruck(truck, this._ownerColor(e.owner));
    const scale = (dir) => truck.setScale((dir * 0.95) / Math.max(this.zoom, 0.6), 0.95 / Math.max(this.zoom, 0.6));
    truck.truckDir = 1;
    scale(1);
    const face = (p) => {
      const dir = p.dx >= 0 ? 1 : -1;
      if (Math.abs(p.dx) > 1e-6 && truck.truckDir !== dir) { truck.truckDir = dir; scale(dir); }
      this._moveFx(truck, p, truck.truckDir, true);
    };
    this._sail(truck, road.tiles, Math.max(500, e.durationMs || 3000), face, () => truck.destroy());
  }

  /**
   * Hareketli araç efekti (Revizyon 63): yolun / rotanın eğimine göre gövdeyi YUMUŞAKÇA eğer (her karede %20 yaklaşma, en çok ~20 derece)
   * ve arkasında iz bırakır: kamyon için çok soluk toz (1 sn), gemi için genişleyen köpük halkası (1,2 sn). Hareketi azalt: eğim ve iz yok.
   */
  _moveFx(obj, p, dir, isTruck) {
    if (typeof obj.setRotation !== 'function') return;
    if (runtime.reduceMotion) { if (obj.rotation) obj.setRotation(0); return; }
    const want = Math.max(-0.35, Math.min(0.35, (dir || 1) * Math.atan2(p.dy || 0, Math.abs(p.dx || 1e-6))));
    const cur = obj.rotation || 0;
    obj.setRotation(cur + (want - cur) * 0.2);
    const now = this.time.now;
    if (now - (obj._fxAt || 0) < (isTruck ? 150 : 260)) return;
    obj._fxAt = now;
    if (!this.fx) return;
    if (isTruck) this.fx.truckDust(obj.x - (dir || 1) * TILE * 0.7, obj.y + TILE * 0.2);
    else this.fx.wake(obj.x - (dir || 1) * TILE * 0.9, obj.y + TILE * 0.3);
  }

  /** Havuzdaki k. bina görselini yerleştirir (Image: yalnızca doku / konum / boyut / saydamlık atanır, çizim yok). */
  _showArt(k, key, px, py, size, alpha = 1, tint = ART_TINT) {
    let img = this._artPool[k];
    if (!img) {
      img = this._addWorld(this.add.image(0, 0, key).setOrigin(0, 0), 2.05); // plakanın (2) üstünde, inşa çubuğunun (2.2) altında
      img.setTint(ART_TINT); // Revizyon 50: bina dokuları hafif karartılır (mat, tozlu; parlak görünmez)
      this._artPool[k] = img;
    }
    if (img._key !== key) { img.setTexture(key); img._key = key; }
    img.setPosition(px, py);
    img.setDisplaySize(size * TILE, size * TILE);
    img.setTint(tint);
    img.setAlpha(alpha);
    img._used = true;
    img.setVisible(this._shownLod >= 1);
    return img;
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

  /** Bir sahibin bölge merkezi (dünya pikseli); etiket geçişinde hesaplanan toplamlardan. Yoksa null. */
  _ownerCenter(o) {
    const c = this._cenCnt;
    if (!c || !(c[o] > 0)) return null;
    return { x: (this._cenSx[o] / c[o] + 0.5) * TILE, y: (this._cenSy[o] / c[o] + 0.5) * TILE };
  }

  /**
   * Müttefik sınırı (Revizyon 63; R75: mat camgöbeği, 1,4 px, alfa 0,75): benim toprağımla müttefikimin toprağı arasındaki ortak kenarlar ÇİFT çizgi.
   * Yalnızca görüş kutusunda, saniyede bir; segment sayısı kalite profiliyle sınırlı. Animasyon yok (Hareketi azalt'ta da aynı).
   */
  _drawAllyBorders() {
    const g = this.allyGfx;
    if (!g) return;
    g.clear();
    const w = this.world;
    const me = w.youOwner;
    if (me === 0 || w.phase !== 'playing' || !w.allies || w.allies.size === 0 || this._shownLod < 0) return;
    const allies = new Set();
    for (const [o] of w.allies) if (w.isAllied(o)) allies.add(o);
    if (allies.size === 0) return;
    const map = w.map;
    const v = this._viewRect();
    const maxSeg = Math.max(60, Math.round(900 * runtime.profile.fxScale));
    const lw = 1 / Math.max(this.zoom, 0.05);
    const off = 0.9;
    g.lineStyle(Math.max(0.7, lw * 1.4), adaptInt(THEME.allyLine, runtime.colorblind), 0.75); // Revizyon 75: mat camgöbeği, daha kalın / opak
    let seg = 0;
    const x0 = Math.max(0, v.x0 - 1); const x1 = Math.min(map.width - 2, v.x1 + 1);
    const y0 = Math.max(0, v.y0 - 1); const y1 = Math.min(map.height - 2, v.y1 + 1);
    for (let y = y0; y <= y1 && seg < maxSeg; y++) {
      for (let x = x0; x <= x1 && seg < maxSeg; x++) {
        const i = y * map.width + x;
        const a = map.owner[i];
        if (a !== me && !allies.has(a)) continue;
        const r = map.owner[i + 1];
        if ((a === me && allies.has(r)) || (allies.has(a) && r === me)) {
          const px = (x + 1) * TILE;
          g.lineBetween(px - off, y * TILE, px - off, (y + 1) * TILE);
          g.lineBetween(px + off, y * TILE, px + off, (y + 1) * TILE);
          seg++;
        }
        const d = map.owner[i + map.width];
        if ((a === me && allies.has(d)) || (allies.has(a) && d === me)) {
          const py = (y + 1) * TILE;
          g.lineBetween(x * TILE, py - off, (x + 1) * TILE, py - off);
          g.lineBetween(x * TILE, py + off, (x + 1) * TILE, py + off);
          seg++;
        }
      }
    }
  }

  /** Sıcak sınır (Revizyon 75): el değiştiren karoların başka sahibe değen kenarları; mat pas çizgi, saniyede bir, animasyonsuz. */
  _drawHotBorders() {
    const g = this.hotGfx;
    if (!g) return;
    g.clear();
    const w = this.world;
    if (w.phase !== 'playing' || this._shownLod < 0 || this._hot.size === 0) { if (this._hot.size) hotEdges(this._hot, w.map.owner, w.map.width, w.map.height, this.time.now, null, 0); return; }
    const maxSeg = Math.max(60, Math.round(600 * runtime.profile.fxScale));
    const edges = hotEdges(this._hot, w.map.owner, w.map.width, w.map.height, this.time.now, this._viewRect(), maxSeg);
    if (!edges.length) return;
    const lw = 1 / Math.max(this.zoom, 0.05);
    g.lineStyle(Math.max(0.7, lw * 1.3), adaptInt(THEME.hotLine, runtime.colorblind), 0.85);
    for (const e of edges) g.lineBetween(e[0] * TILE, e[1] * TILE, e[2] * TILE, e[3] * TILE);
  }

  /** [HAİN] damgası (Revizyon 63): aktif hainlerin bölge merkezinde mat kırmızı damga; süre bitince kalkar. Sınır rengi de buna göre yenilenir. */
  _syncTraitors() {
    const w = this.world;
    // Revizyon D 6-B: renk körlüğü modunda erişilebilirlik desenlerini 2,5 sn'de bir güncelle (yeni atama olduysa desenleri yeniden aktar)
    const cb = runtime.colorblind || 'off';
    if (cb !== 'off' && Date.now() - this._a11yAt >= 2500) {
      const before = this._a11yPlan.size;
      this._refreshA11yPlan(cb);
      if (this._a11yPlan.size !== before) this._syncBorderStyles();
    }
    const active = [];
    for (const [o] of w.traitors) if (w.isTraitor(o)) active.push(o);
    const sig = active.sort((p, q) => p - q).join(',');
    if (sig !== this._traitorSig) { this._traitorSig = sig; this._syncBorderStyles(); }
    for (const [o, t] of this._traitorMarks) {
      if (!active.includes(o)) { t.destroy(); this._traitorMarks.delete(o); }
    }
    for (const o of active) {
      if (this._traitorMarks.has(o)) continue;
      const t = this._addWorld(this.add.text(0, 0, '[HAİN]', {
        fontFamily: FONT_FAMILY, fontSize: `${fs(13)}px`, fontStyle: '700', color: THEME_CSS.redSoft, stroke: THEME_CSS.shadow, strokeThickness: 3, resolution: 2,
      }), 3.6);
      t.setOrigin(0.5, 1);
      t.born = this.time.now;
      this._traitorMarks.set(o, t);
    }
  }

  /** Damganın konumu / boyu (ekranda sabit boy); doğduğu an 300 ms "vurulur" (büyükten normale). Hareketi azalt: vuruş yok. */
  _updateTraitorMarks(now) {
    if (!this._traitorMarks || this._traitorMarks.size === 0) return;
    const base = Math.min(3, 1 / Math.max(this.zoom, 0.05));
    for (const [o, t] of this._traitorMarks) {
      const c = this._ownerCenter(o);
      if (!c) { t.setVisible(false); continue; }
      const k = runtime.reduceMotion ? 0 : Math.max(0, 1 - (now - t.born) / 300);
      t.setVisible(true);
      t.setScale(base * (1 + 0.8 * k));
      t.setPosition(c.x, c.y - 12 * base);
    }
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
  // YER SEÇME İNŞAATI (Revizyon 39)
  //   HUD'daki İNŞA menüsünden bina seçilir; haritaya dokunarak yer seçilir; İNŞA ET ile onaylanır.
  // -------------------------------------------------------------------
  /**
   * YER SEÇME modu (Revizyon 39): İNŞA menüsünden bir bina seçilince başlar. Parmak sürüklenmez; haritaya dokunulan karo
   * hayaletin yeri olur (gerekirse harita kaydırılır, tekrar dokunulur) ve HUD'daki İNŞA ET düğmesiyle onaylanır.
   * Hayalet başlangıçta görünür harita alanının ortasındaki karodadır.
   */
  beginBuildPlace(id) {
    if (!BUILDINGS[id] || this.world.phase !== 'playing' || this.world.eliminated) return false;
    this.cancelBombTargeting();
    this._select(null);
    this.buildDrag = { mode: 'place', id, pointerId: -1, tile: null, root: -1, valid: false, stacked: false, count: 0, reason: null, overUi: false, sx: 0, sy: 0, touch: true };
    if (this.hud) this.hud.beginPlace(id);
    const cam = this.cameras.main;
    const top = this.hud && this.hud.mapTop ? this.hud.mapTop() : 54;
    const bottom = this.hud && this.hud.mapBottom ? this.hud.mapBottom() : cam.height - 72;
    this._placeAt(cam.width / 2, (top + bottom) / 2);
    this._updateLod();
    return true;
  }

  /**
   * SAVAŞ GEMİSİ yer seçimi (Revizyon 41): İNŞA menüsündeki gemi kartı. Bina yer seçimiyle aynı akış (dokun, kaydır, tekrar dokun,
   * İNŞA ET ile onayla) ama hedef limanın yakınındaki DENİZ karosudur. Başlangıçta ilk boş limanın yanındaki suya konur.
   */
  beginWarshipPlace() {
    if (this.world.phase !== 'playing' || this.world.eliminated) return false;
    this.cancelBombTargeting();
    this._select(null);
    this.buildDrag = { mode: 'place', id: 'WARSHIP', pointerId: -1, tile: null, root: -1, valid: false, stacked: false, count: 0, reason: null, overUi: false, sx: 0, sy: 0, touch: true };
    if (this.hud) this.hud.beginPlace('WARSHIP');
    const start = this.world.warshipSuggestTile();
    if (start >= 0) {
      const map = this.world.map;
      this._glideTo(map.xOf(start), map.yOf(start), Math.max(this.zoom, Math.min(3, this.minZoom * 5)), 600);
      this._evalBuild(this.buildDrag, start);
      this._drawGhost();
      if (this.hud) this.hud.updateBuildDrag(this.buildDrag);
    } else {
      const cam = this.cameras.main;
      const top = this.hud && this.hud.mapTop ? this.hud.mapTop() : 54;
      const bottom = this.hud && this.hud.mapBottom ? this.hud.mapBottom() : cam.height - 72;
      this._placeAt(cam.width / 2, (top + bottom) / 2);
    }
    this._updateLod();
    return true;
  }

  /** Haritada dokunulan ekran noktasını yer seçme hayaletinin karosu yapar. */
  _placeAt(sx, sy) {
    const d = this.buildDrag;
    if (!d || d.mode !== 'place') return;
    d.sx = sx;
    d.sy = sy;
    this._evalBuild(d, this._screenToTile(sx, sy));
    this._drawGhost();
    if (this.hud) this.hud.updateBuildDrag(d);
  }

  /** İNŞA ET düğmesi: hayalet geçerliyse inşa isteği gider ve yer seçme biter. */
  confirmBuildPlace() {
    const d = this.buildDrag;
    if (!d || d.mode !== 'place') return false;
    if (d.tile === null || !d.valid) {
      if (d.reason) this.world.emit('toast', { text: this._dragReasonText(d.reason), kind: 'warn' });
      return false;
    }
    const tile = d.tile;
    const id = d.id;
    this.buildDrag = null;
    this._clearGhost();
    const sent = id === 'WARSHIP' ? this.world.requestWarshipAt(tile) : this.world.requestBuild(tile, id);
    if (this.hud) this.hud.endBuildDrag(sent);
    this._updateLod();
    return sent;
  }

  /** Bir karo için hayalet durumunu hesaplar (sürükle-bırak ve yer seçme ortak). */
  _evalBuild(d, tile) {
    d.tile = tile;
    d.root = -1;
    d.valid = false;
    d.stacked = false;
    d.count = 0;
    d.reason = null;
    if (tile === null) return;
    if (d.id === 'WARSHIP') { // Revizyon 41: limana yakın deniz karosu
      const wchk = this.world.warshipPlaceCheck(tile);
      d.root = wchk.ok ? wchk.root : -1;
      if (!wchk.ok) d.reason = wchk.reason;
      else if (this.world.stats.gold < TRADE_CONFIG.warship.goldCost) d.reason = 'not_enough_gold';
      else d.valid = true;
      return;
    }
    const chk = this.world.canBuildAt(tile, d.id);
    d.root = chk.ok ? chk.root : this.world.map.footprintRoot(tile, d.id);
    // Aynı türün üstüne / kısmen üstüne bırakmak yığına ekler: hayalet mevcut binanın üstünde durur, sayı +1
    d.stacked = !!(chk.ok && chk.stacked);
    d.count = d.stacked ? chk.count + 1 : 0;
    const lock = this.hud && this.hud.buildLock;
    if (!chk.ok) d.reason = chk.reason;
    else if (lock && lock.stackOnly && !chk.stacked) d.reason = 'tutorial_stack'; // Revizyon 89: eğitimde istifleme dersi: yalnızca mevcut binanın üstü geçerli
    else if (this.world.stats.gold < this.world.buildingCostNow(d.id)) d.reason = 'not_enough_gold';
    else d.valid = true;
  }

  /** Hayaleti tamamen temizler: vektör katman + 2.5D görsel. */
  _clearGhost() {
    this.ghostGfx.clear();
    if (this._ghostArt) this._ghostArt.setVisible(false);
  }

  /**
   * Hayalet görseli (Revizyon 44): bina / gemi, haritada bitmiş halinin AYNI 2.5D çizimidir (tek Image, doku önbellekten).
   * Geçersiz yerde kırmızımsı tonlanır ve soluklaşır.
   */
  _showGhostArt(key, x, y, w, h, alpha, valid, centered = false) {
    let img = this._ghostArt;
    if (!img) {
      img = this._addWorld(this.add.image(0, 0, key), 7.1);
      this._ghostArt = img;
    }
    if (img._key !== key) { img.setTexture(key); img._key = key; }
    img.setOrigin(centered ? 0.5 : 0, centered ? 0.5 : 0);
    img.setPosition(x, y);
    img.setDisplaySize(w, h);
    img.setAlpha(alpha);
    if (valid) img.clearTint(); else img.setTint(0xff9a9a);
    img.setVisible(true);
  }

  _drawGhost() {
    const g = this.ghostGfx;
    g.clear();
    if (this._ghostArt) this._ghostArt.setVisible(false);
    const d = this.buildDrag;
    if (!d || d.tile === null) return;
    const map = this.world.map;
    if (d.id === 'WARSHIP') { this._drawWarshipGhost(g, d); return; }
    const size = BUILDING_SIZE[d.id];
    const root = d.root >= 0 ? d.root : d.tile;
    const px = (root % MAP_WIDTH) * TILE;
    const py = ((root / MAP_WIDTH) | 0) * TILE;
    const W = size * TILE;
    const col = d.valid ? THEME.greenSoft : THEME.redSoft;

    // Revizyon 45: kare / dikdörtgen çerçeve YOK (oyuncu ayak izini hissetmesin): zeminde yumuşak elips gölge + yalnızca ENGELLİ karolar soluk kırmızı
    g.fillStyle(col, 0.22);
    g.fillEllipse(px + W / 2, py + W * 0.62, W * 1.22, W * 0.86);
    g.lineStyle(1.5, col, 0.55);
    g.strokeEllipse(px + W / 2, py + W * 0.62, W * 1.22, W * 0.86);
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
        if (!tileOk) {
          g.fillStyle(THEME.redSoft, 0.3);
          g.fillRect(x * TILE, y * TILE, TILE, TILE);
        }
      }
    }
    const ownerRgb = this.world.ownerRGB;
    const me = this.world.youOwner;
    const myAccent = me ? (ownerRgb[me * 3] << 16) | (ownerRgb[me * 3 + 1] << 8) | ownerRgb[me * 3 + 2] : THEME.text;
    const artKey = ensureBuildingArt(this, d.id, size, myAccent);
    this._drawBuildingShape(g, d.id, px, py, size, d.valid ? 0.95 : 0.5, col, null, !!artKey);
    if (artKey) this._showGhostArt(artKey, px, py, W, W, d.valid ? 0.95 : 0.6, d.valid);

    // Menzil göstergesi (Savunma Karakolu / SAM)
    const range = d.id === 'DEFENSE_POST' ? COMBAT_CONFIG.defensePost.range
      : d.id === 'SAM' ? COMBAT_CONFIG.bombs.samRange : 0;
    if (range > 0) this._drawRangeDisc(g, px + W / 2, py + W / 2, range, d.valid ? (d.id === 'SAM' ? THEME.steel : THEME.gold) : col, true);
  }

  /** Savaş gemisi hayaleti: boş limanların yerleştirme menzili (soluk halka) + seçilen karoda gemi ve gümrük menzili. */
  _drawWarshipGhost(g, d) {
    const map = this.world.map;
    const R = TRADE_CONFIG.warship.stationRadius;
    const taken = new Set(this.world.warships.filter((w) => w.owner === this.world.youOwner).map((w) => w.root));
    for (const r of map.getOwnedBuildingTiles(this.world.youOwner, 'PORT')) {
      if (!map.isBuilt(r) || taken.has(r)) continue;
      const px = map.buildingCenterX(r) * TILE;
      const py = map.buildingCenterY(r) * TILE;
      g.fillStyle(THEME.greenSoft, 0.1);
      g.fillCircle(px, py, R * TILE);
      g.lineStyle(1.5, THEME.greenSoft, 0.6);
      g.strokeCircle(px, py, R * TILE);
    }
    const col = d.valid ? THEME.greenSoft : THEME.redSoft;
    const x = (map.xOf(d.tile) + 0.5) * TILE;
    const y = (map.yOf(d.tile) + 0.5) * TILE;
    g.fillStyle(col, 0.35);
    g.fillRect(map.xOf(d.tile) * TILE, map.yOf(d.tile) * TILE, TILE, TILE);
    // gümrük menzili
    g.lineStyle(1.5, col, 0.8);
    g.strokeCircle(x, y, TRADE_CONFIG.warship.radius * TILE);
    // Revizyon 44: gemi, haritadaki savaş gemisiyle AYNI 2.5D model (sahibimin skini); yerleşince devriye atar
    const key = ensureShipArt(this, 'WARSHIP', this._shipStyle(this.world.youOwner, 'WARSHIP'));
    if (key) {
      const sc = shipScale(SHIP_TEX_W, 'WARSHIP', this.zoom, 1);
      this._showGhostArt(key, x, y, SHIP_TEX_W * sc.sx, SHIP_TEX_H * sc.sy, d.valid ? 0.95 : 0.6, d.valid, true);
    } else {
      const s = TILE * 1.1;
      g.fillStyle(col, d.valid ? 0.95 : 0.55);
      g.fillTriangle(x - s * 1.2, y - s * 0.5, x - s * 1.2, y + s * 0.5, x + s * 1.3, y);
    }
    g.lineStyle(2 / Math.max(0.5, this.zoom * 0.6), col, 1);
    g.strokeCircle(x, y, TILE * 0.9);
  }

  cancelBuildDrag() {
    if (!this.buildDrag) return;
    this.buildDrag = null;
    this._clearGhost();
    if (this.hud) this.hud.endBuildDrag(false);
    this._updateLod();
  }

  _dragReasonText(reason) {
    return DRAG_REASONS[reason] || 'Buraya inşa edilemez.';
  }

  /**
   * Koruma alanı (Revizyon 53): SAM ve Savunma Karakolu menzili. Dolu soluk disk + kalın kenar halkası (zoom'dan bağımsız okunur) +
   * merkez noktası. `strong` = yerleştirme önizlemesi (daha belirgin).
   */
  _drawRangeDisc(g, cx, cy, rangeTiles, color, strong = false) {
    const r = rangeTiles * TILE;
    const lw = Math.max(2, 2.5 / Math.max(0.25, this.zoom || 1));
    g.fillStyle(color, strong ? 0.2 : 0.14);
    g.fillCircle(cx, cy, r);
    g.lineStyle(lw, color, 0.95);
    g.strokeCircle(cx, cy, r);
    g.lineStyle(Math.max(1, lw * 0.5), color, 0.45);
    g.strokeCircle(cx, cy, r * 0.5);
    g.fillStyle(color, 0.9);
    g.fillCircle(cx, cy, Math.max(1.5, lw));
  }

  /** Seçili kendi SAM / Savunma Karakolu binasının koruma alanı (haritaya dokununca). */
  _drawRange() {
    const g = this.rangeGfx;
    if (!g) return;
    g.clear();
    const t = this.selectedTile;
    if (t === null || t === undefined || !this.world || !this.world.map) return;
    const map = this.world.map;
    const code = map.building[t];
    if (!code || !this.world.isMine(map.owner[t])) return;
    const id = BUILDING_ID_BY_CODE[code];
    const range = id === 'DEFENSE_POST' ? COMBAT_CONFIG.defensePost.range : id === 'SAM' ? COMBAT_CONFIG.bombs.samRange : 0;
    if (!(range > 0)) return;
    const root = map.root[t] ? map.root[t] - 1 : t;
    const size = BUILDING_SIZE_BY_CODE[code] || 2;
    const cx = ((root % MAP_WIDTH) + size / 2) * TILE;
    const cy = (((root / MAP_WIDTH) | 0) + size / 2) * TILE;
    this._drawRangeDisc(g, cx, cy, range, id === 'SAM' ? THEME.steel : THEME.gold, false);
  }

  /** Seçili karo çerçevesi Effects içinde (nabız animasyonuyla) çizilir. */
  _drawSelection() {
    this._drawRange();
    if (!this.fx) return;
    // Kendi binam seçiliyse çerçeve tüm kaplama alanını sarar (2x2 / 3x3 / 5x5)
    const t = this.selectedTile;
    const map = this.world.map;
    const size = t !== null && map.building[t] !== 0 && this.world.isMine(map.owner[t]) ? BUILDING_SIZE_BY_CODE[map.building[t]] : 1;
    this.fx.setSelection(t, size);
  }

  /**
   * Revizyon D 6-B: renk körlüğü modunda yan yana, ayrışmayan iki oyuncudan birine ücretsiz desen (yalnız bu ekran; sunucu atamaz).
   * Komşuluk taraması 2,5 sn'de bir; atamalar kalıcıdır (titreme yok).
   */
  _refreshA11yPlan(mode) {
    const now = Date.now();
    if (now - this._a11yAt < 2500 || !this.world || !this.world.map) return;
    this._a11yAt = now;
    const w = this.world;
    const adj = ownerAdjacency(w.map.owner, MAP_WIDTH, MAP_HEIGHT, (o) => isPlayerOwner(o) && !!w.owners[o] && !w.owners[o].isTribe);
    const plan = a11yPatternPlan(adj, (o) => [w.ownerRGB[o * 3], w.ownerRGB[o * 3 + 1], w.ownerRGB[o * 3 + 2]], mode, (o) => !!w.ownerCosmetic(o, 'pattern'), this._a11yPlan);
    this._a11yPlan = plan;
  }

  /** Oyuncuların kuşandığı "SINIR" kozmetiklerini sınır katmanına aktarır. */
  _syncBorderStyles() {
    if (!this.mapRenderer) return;
    const ov = new Map();
    for (let o = 1; o < 256; o++) {
      const c = this.world.ownerCosmetic(o, 'border');
      if (c) ov.set(o, c.color);
    }
    // Revizyon 63: aktif [HAİN] damgalı oyuncunun sınırı mat kırmızı çerçeve olur (süre bitince eski stile döner)
    for (const [o] of this.world.traitors) if (this.world.isTraitor(o)) ov.set(o, THEME.red);
    // Kendi toprağının sınırı: kozmetik yoksa HER ZAMAN sabit buz mavisi (slot rengin ne olursa olsun)
    const you = this.world.youOwner;
    if (you && !ov.has(you)) ov.set(you, THEME.ownBorder);
    this.mapRenderer.setBorderOverrides(ov);

    // Toprak desenleri: değiştiyse renderer ilgili parçaları yeniden boyar
    const cbMode = runtime.colorblind || 'off';
    if (cbMode !== 'off') this._refreshA11yPlan(cbMode);
    for (let o = 1; o < 256; o++) {
      const c = this.world.ownerCosmetic(o, 'pattern');
      const a = !c && cbMode !== 'off' ? this._a11yPlan.get(o) : null;
      const v = c ? PATTERN_KINDS.indexOf(c.kind) + 1 : a ? PATTERN_KINDS.indexOf(a) + 1 : 0;
      this._ownerPattern[o] = v;
      this._ownerPatStrong[o] = a && v ? 1 : 0;
    }
    this.mapRenderer.setPatterns(this._ownerPattern, this._ownerPatStrong);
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
            fontSize: '16px',
            fontStyle: '700',
            color: THEME_CSS.text,
            stroke: THEME_CSS.shadow,
            strokeThickness: 5, // Revizyon 41: kalın koyu HALO (harf şeklini bozmaz, her zeminde okunur)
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

  /** Asker sayısı: ismin altında, ALTIN renkli ayrı satır (Revizyon 41: isimle aynı boy / renkte olması okumayı zorlaştırıyordu). */
  _getTroops(owner) {
    let tr = this.troopPool.get(owner);
    if (!tr) {
      tr = this._addWorld(
        this.add
          .text(0, 0, '', {
            fontFamily: FONT_FAMILY,
            fontSize: '14px',
            fontStyle: '700',
            color: THEME_CSS.goldSoft,
            stroke: THEME_CSS.shadow,
            strokeThickness: 4,
            align: 'center',
            resolution: Math.min(2, window.devicePixelRatio || 1),
          })
          .setOrigin(0.5, 0),
        4
      );
      tr.setVisible(false);
      this.troopPool.set(owner, tr);
    }
    return tr;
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
      // Yalnızca satın alınan kozmetik amblem simgesi için (B2b-1: emoji yerine mat vektör simge; rütbe simgesi badge Graphics'ine çizilir)
      const badgeTxt = makeEmblemGlyph(this, '', 0, 0, 16, 0xffffff);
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

  /**
   * İsim plakası (Revizyon 41 yeniden tasarım).
   *   PLAKASIZ ("plain"): büyük bölgede ve süs / unvan / çerçeve / amblem YOKKEN: yalnızca kalın halo'lu isim + altın asker sayısı,
   *       üstte küçük rütbe yazısı ve bayrak (kutu yok).
   *   KOMUTA ŞERİDİ ("strip"): küçük ya da süslü bölgede: kesik köşeli yarı saydam şerit, solda sahip renginde şerit, rozet ve rütbe.
   *   Çerçeve / Mareşal alevi kozmetiği kendi dikdörtgen sanatını korur (çerçeveler dikdörtgen tasarlanmıştır).
   * gx, gy: metin grubunun (isim + asker) merkezi; areaPx: bölgenin ekrandaki alanı (px²).
   */
  _updatePlate(owner, lbl, tr, gx, gy, scale, areaPx) {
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
    const lw = Math.round(Math.max(lbl.width, tr.width));
    const lh = Math.round(lbl.height + tr.height - 2);
    const mine = world.isMine(owner);
    const decorated = !!(marshal || frame || title || emblem);
    const plain = !decorated && !mine && areaPx > PLATE_RULES.plainAreaPx;
    const rankText = rank ? shortRankLabel(rank.label) : ''; // plakada kısa rütbe adı (Alb., Yzb. ...)
    const rankIcon = rank ? rank.icon : '';
    const accentKey = this._ownerColor(owner);
    const key = `${flagId}|${marshal ? 1 : 0}|${emblem ? emblem.id : ''}|${frame ? frame.id : ''}|${title ? title.id : ''}|${rankIcon}|${rankText}|${lw}|${lh}|${mine ? 1 : 0}|${plain ? 1 : 0}|${accentKey}`;

    if (pl.key !== key) {
      pl.key = key;
      pl.marshal = marshal;
      pl.frameKind = frame ? frame.kind : null;
      pl.c1 = frame ? frame.c1 : 0;
      pl.c2 = frame ? frame.c2 : 0;

      const RB = 11;                         // rozet yarıçapı
      const RANK_H = plain ? 14 : 16;        // rütbe satırı yüksekliği
      const left = plain ? -lw / 2 - 4 : -lw / 2 - 2 * RB - 12;   // rozet sığsın
      const right = plain ? lw / 2 + 4 : lw / 2 + 9;
      const top = -lh / 2 - RANK_H - 2;
      const bottom = lh / 2 + 3;
      const bw = right - left;
      const bh = bottom - top;
      pl.rect = { x: left, y: top, w: bw, h: bh };

      const accent = rank ? rank.color : PAL.info;
      const edge = mine ? PAL.info : accent;
      pl.back.clear();
      if (plain) {
        // kutu YOK
      } else if (frame || marshal) {
        // kozmetik çerçeve dikdörtgendir: eski dikdörtgen zemin korunur
        pl.back.fillStyle(THEME.panel, 0.9);
        pl.back.fillRect(left, top, bw, bh);
      } else {
        // KOMUTA ŞERİDİ: kesik köşeli, yarı saydam; solda sahip renginde şerit
        const c = 7;
        const pts = [
          { x: left + c, y: top }, { x: right - c, y: top }, { x: right, y: top + c }, { x: right, y: bottom - c },
          { x: right - c, y: bottom }, { x: left + c, y: bottom }, { x: left, y: bottom - c }, { x: left, y: top + c },
        ];
        pl.back.fillStyle(THEME.panel, 0.84);
        pl.back.fillPoints(pts, true);
        pl.back.lineStyle(1.5, edge, 0.95);
        pl.back.strokePoints(pts, true, true);
        pl.back.fillStyle(accentKey, 1);
        pl.back.fillRect(left + 2, top + c, 4, bh - 2 * c);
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

      // Rozet: yalnızca şeritte (plakasızda yok); amblem varsa amblem, yoksa rütbe simgesi
      const bx = left + RB + 9;
      const by = (top + RANK_H + bottom) / 2;
      pl.badge.clear();
      if (plain) {
        setEmblemGlyph(pl.badgeTxt, '');
      } else if (emblem) {
        drawEmblemBadge(pl.badge, bx, by, RB, emblem.color, isPrestigeItem(emblem));
        setEmblemGlyph(pl.badgeTxt, emblem.icon, emblemInk(emblem.color));
      } else if (rank) {
        drawEmblemBadge(pl.badge, bx, by, RB, rank.color);
        drawIcon(pl.badge, rank.icon, bx, by, RB * 0.74, THEME.text); // vektör rütbe işareti
        setEmblemGlyph(pl.badgeTxt, '');
      } else {
        setEmblemGlyph(pl.badgeTxt, '');
      }
      pl.badgeTxt.setPosition(bx, by);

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
    pl.box.setPosition(gx, gy);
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

    this._cenCnt = cnt; this._cenSx = sx; this._cenSy = sy;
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
        const te = this.troopPool.get(o);
        if (te) te.setVisible(false);
        const pe = this.platePool.get(o);
        if (pe) { pe.box.setVisible(false); this._animPlates.delete(o); }
        continue;
      }
      const lbl = this._getLabel(o);
      const tr = this._getTroops(o);
      const text = shortName(world.ownerName(o));
      if (lbl.text !== text) lbl.setText(text);
      const sameAsHud = o === me && typeof world.shownTroops === 'number' && performance.now() - (world.shownTroopsAt || 0) < 600;
      const trText = formatNumber(sameAsHud ? world.shownTroops : world.ownerTroops(o));
      if (tr.text !== trText) tr.setText(trText);
      // Etiket, bölgenin ağırlık merkezinde; merkez bölgenin dışına (deniz / başka bölge) düşerse en yakın kendi karosuna çekilir
      const anc = this._labelAnchor(o, sx[o] / tiles, sy[o] / tiles);
      const gh = lbl.height + tr.height - 2; // isim + asker grubunun yüksekliği (ölçeksiz)
      const gx = anc.x;
      const gy = anc.y;
      lbl.setPosition(gx, gy + (-gh / 2 + lbl.height / 2) * labelScale);
      tr.setPosition(gx, gy + (-gh / 2 + lbl.height - 2) * labelScale);
      lbl.gx = gx;
      lbl.gy = gy;
      lbl.setScale(labelScale);
      tr.setScale(labelScale);
      const al = this._plateAlpha(o);
      lbl.setAlpha(al);
      tr.setAlpha(al);
      lbl.setVisible(true);
      tr.setVisible(true);
      this._updatePlate(o, lbl, tr, gx, gy, labelScale, tiles * px * px);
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
      const tr = this.troopPool.get(o);
      if (tr) { tr.setScale(s); tr.setAlpha(a); }
      const pl = this.platePool.get(o);
      if (pl) { pl.box.setScale(s); pl.box.setAlpha(a); }
    }
    for (const [o, pl] of this.platePool) {
      if (!this.labelPool.has(o)) pl.box.setScale(s);
    }
  }

  /**
   * Etiket demiri (Revizyon 41): bölgenin ağırlık merkezi (karo koordinatı cx, cy). O karo bölgenin değilse (deniz, başka bölge, delik)
   * en yakın KENDİ karosu (yarıçap 16'ya kadar) seçilir; bulunamazsa merkez kalır. Dünya pikseli {x, y}.
   */
  _labelAnchor(owner, cx, cy) {
    const map = this.world.map;
    const x0 = Math.min(MAP_WIDTH - 1, Math.max(0, Math.round(cx)));
    const y0 = Math.min(MAP_HEIGHT - 1, Math.max(0, Math.round(cy)));
    if (map.owner[y0 * MAP_WIDTH + x0] === owner) return { x: (x0 + 0.5) * TILE, y: (y0 + 0.5) * TILE };
    let bx = -1;
    let by = -1;
    let bd = Infinity;
    for (let r = 1; r <= 16 && bx < 0; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = x0 + dx;
          const y = y0 + dy;
          if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) continue;
          if (map.owner[y * MAP_WIDTH + x] !== owner) continue;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; bx = x; by = y; }
        }
      }
    }
    return bx >= 0 ? { x: (bx + 0.5) * TILE, y: (by + 0.5) * TILE } : { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };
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
    this._rescaleShips();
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
    if (this.buildFx) this.buildFx.setVisible(showBuildings);
    if (this.frontline) this.frontline.setVisible(showBuildings);
    if (this.captureFx) this.captureFx.setVisible(showBuildings);
    if (this.roadGfx) this.roadGfx.setVisible(showBuildings);
    if (this.laneGfx) this.laneGfx.setVisible(showBuildings);
    for (const img of this._artPool) img.setVisible(showBuildings && img._used === true);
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
      const gy = Number.isFinite(lbl.gy) ? lbl.gy : lbl.y;
      const gx = Number.isFinite(lbl.gx) ? lbl.gx : lbl.x;
      const top = pl && pl.box.visible ? gy + (pl.rect.y - 40) * sc : gy - (lbl.height * sc) / 2 - 8 * sc;
      return { x: gx, y: top };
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
    // Revizyon 80: Hareketi azalt = kamera anında hedefe geçer (kayma/yakınlaşma animasyonu yok)
    if (runtime.reduceMotion) { this._glide = null; this._focusOn(tx, ty, zoom); return; }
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
  /** Revizyon 77: ses motoruna kamera konumunu ver (uzak patlamalar kısılır). Karo cinsinden merkez + yarı köşegen. */
  _bindAudioListener() {
    const au = this.registry && this.registry.get ? this.registry.get('audio') : null;
    this._audioRef = au || null;
    if (!au || typeof au.setListener !== 'function') return;
    au.setListener(() => {
      const cam = this.cameras && this.cameras.main;
      if (!cam || !(this.zoom > 0)) return null;
      return { x: this.camCx / TILE, y: this.camCy / TILE, near: Math.hypot(cam.width, cam.height) / (2 * this.zoom * TILE) };
    });
  }

  _bindInput() {
    this.input.addPointer(2); // toplamda mouse + 3 dokunuş
    this.input.on('pointerdown', this._onPointerDown, this);
    this.input.on('pointermove', this._onPointerMove, this);
    this.input.on('pointerup', this._onPointerUp, this);
    this.input.on('pointerupoutside', this._onPointerUp, this);
    this.input.on('wheel', (pointer, over, dx, dy) => {
      this._wheelZoom(pointer.x, pointer.y, dy > 0 ? 0.88 : 1.14);
    });
  }

  /** Revizyon 76: tekerlek zoom'u ~120 ms'de yumuşar; Hareketi azalt / pil tasarrufunda anında. */
  _wheelZoom(sx, sy, factor) {
    this._inertia = null;
    if (runtime.reduceMotion || runtime.batterySaver) {
      this._wheelZ = null;
      this._zoomAt(sx, sy, this.zoom * factor);
      return;
    }
    const base = this._wheelZ ? this._wheelZ.z : this.zoom;
    this._wheelZ = { sx, sy, z: Phaser.Math.Clamp(base * factor, this.minZoom, MAX_ZOOM) };
  }

  _stepWheel(delta) {
    const w = this._wheelZ;
    if (!w) return;
    const k = 1 - Math.exp(-delta / WHEEL_TAU_MS);
    let z = this.zoom + (w.z - this.zoom) * k;
    if (Math.abs(w.z - z) / w.z < 0.004) { z = w.z; this._wheelZ = null; }
    this._zoomAt(w.sx, w.sy, z);
  }

  /** Revizyon 76: pan momentumu. Bırakma hızı eşiğin üstündeyse kamera kayarak durur; kare başına ×0,92 sönüm (60 fps'e göre ölçeklenir). */
  _startInertia(p) {
    if (runtime.reduceMotion || runtime.batterySaver) return;
    if (this.time.now - (p.lt || 0) > INERTIA_STALE_MS) return; // parmak bırakmadan önce durduysa momentum yok
    if (Math.hypot(p.vx || 0, p.vy || 0) < INERTIA_MIN_V) return;
    this._inertia = { vx: p.vx, vy: p.vy };
  }

  _stepInertia(delta) {
    const m = this._inertia;
    if (!m) return;
    const bx = this.camCx;
    const by = this.camCy;
    const wantX = bx - (m.vx * delta) / this.zoom;
    const wantY = by - (m.vy * delta) / this.zoom;
    this.camCx = wantX;
    this.camCy = wantY;
    this._applyCamera();
    // Sınıra çarptıysa (kenetleme hareketi yuttu) momentum biter
    const hitX = Math.abs(this.camCx - wantX) > 0.01;
    const hitY = Math.abs(this.camCy - wantY) > 0.01;
    const damp = Math.pow(INERTIA_DAMP, delta / 16.67);
    m.vx = hitX ? 0 : m.vx * damp;
    m.vy = hitY ? 0 : m.vy * damp;
    if (Math.hypot(m.vx, m.vy) < INERTIA_STOP_V) this._inertia = null;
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
      lt: this.time.now,
      vx: 0,
      vy: 0,
      touch: !!pointer.wasTouch,    // dokunmatik 12 px, fare 6 px kayma toleransı (Layout.tapSlopFor)
    });
    this._glide = null; // elle kamera: otomatik kaydırma iptal
    this._inertia = null; // yeni dokunuş: momentum anında kesilir
    this._wheelZ = null;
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
    // Revizyon 93: tepki listesi açıkken haritaya (boşluğa) dokunmak listeyi kapatır; o dokunuş seçim / saldırı yapmaz
    if (this.hud && this.hud.emoteMenuOpen) { this.hud._closeEmoteMenu(); this._tapCancelled = true; }
  }

  _onPointerMove(pointer) {
    const p = this._pointers.get(pointer.id);
    if (!p) return;

    let dx = pointer.x - p.x;
    let dy = pointer.y - p.y;
    p.x = pointer.x;
    p.y = pointer.y;

    if (!p.moved && Math.hypot(pointer.x - p.sx, pointer.y - p.sy) > tapSlopFor(p.touch)) {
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
      const now = this.time.now;
      const dt = Math.max(1, now - (p.lt || now));
      p.vx = 0.6 * (dx / dt) + 0.4 * (p.vx || 0);
      p.vy = 0.6 * (dy / dt) + 0.4 * (p.vy || 0);
      p.lt = now;
      this.camCx -= dx / this.zoom;
      this.camCy -= dy / this.zoom;
      this._applyCamera();
    }
  }

  _onPointerUp(pointer) {
    const p = this._pointers.get(pointer.id);
    if (!p) return;
    this._pointers.delete(pointer.id);

    // Dokunuş mu kaydırma mı: tek saf işlev (Layout.classifyGesture); çimdik / kaydırma / uzun basma seçim yapmaz
    const isTap =
      !this._tapCancelled &&
      this._pointers.size === 0 &&
      classifyGesture({
        dist: Math.hypot(pointer.x - p.sx, pointer.y - p.sy),
        ms: this.time.now - p.t,
        touch: p.touch,
        moved: p.moved,
      }) === 'tap';

    if (this._pointers.size < 2) this._pinch = null;
    if (p.moved && !this._tapCancelled && this._pointers.size === 0) this._startInertia(p);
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
    // Yer seçme: dokunulan nokta hayaletin yeri olur (başka hiçbir dokunuş eylemi çalışmaz)
    if (this.buildDrag && this.buildDrag.mode === 'place') {
      this._placeAt(sx, sy);
      return;
    }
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
      const txt = owner === OWNER.NONE ? `ÇIKARMA %${w.expansionPercent(pct)}` : 'ÇIKARMA';
      this._tapLabel(tile, `${txt} • çift dokun`, THEME_CSS.iceSoft);
    } else if (owner === OWNER.NONE) {
      this._tapLabel(tile, `GENİŞLE %${w.expansionPercent(pct)}  +${formatNumber(w.expansionGold(pct))} altın • çift dokun`, THEME_CSS.greenSoft);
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
      if (w.requestNaval(tile, pct)) this._tapLabel(tile, owner === OWNER.NONE ? `ÇIKARMA %${w.expansionPercent(pct)}` : 'ÇIKARMA', THEME_CSS.iceSoft);
      return;
    }
    if (w.requestAttack(owner, pct, tile)) {
      if (owner === OWNER.NONE) this._tapLabel(tile, `GENİŞLE %${w.expansionPercent(pct)}  +${formatNumber(w.expansionGold(pct))} altın`, THEME_CSS.greenSoft);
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

  /** Android GERİ tuşu: HUD katman / AYRIL onayı mantığı (bkz. HUD.handleBack). true = işlendi. */
  onBackButton() {
    return !!(this.hud && this.hud.handleBack());
  }

  /** Maç sonu ekranından: oturumu kapat, ana menüye dön. */
  returnToMenu() {
    this.cancelBombTargeting();
    this.world.leaveToMenu(); // sunucu oturumu hemen kapanır; solma sadece görsel
    fadeTo(this, 'MenuScene');
  }

  /**
   * Elendikten / maç bittikten sonra "YENİDEN OYNA": çık ve aynı modda yeni lobiye gir (sahne değişmez).
   * Revizyon 94: maça LOBİDEN girildiyse (partyId) herkes lobiye döner; BAŞLAT'ı lider yeniden basar.
   * Özel maç hiçbir zaman herkese açık odaya düşmez: lobi dağılmışsa ana menüye dönülür.
   */
  rejoinLobby() {
    this.cancelBombTargeting();
    this.cancelBuildDrag();
    if (this.partyId) { this.returnToParty(); return; }
    this.world.leaveAndRejoin();
  }

  /** Lobiye dön (lobi hâlâ varsa Sosyal > LOBİ, yoksa ana menü). */
  returnToParty() {
    this.cancelBombTargeting();
    this.cancelBuildDrag();
    this.world.leaveToMenu();
    if (this.world.party) fadeTo(this, 'SocialScene', { tab: 'lobby' });
    else fadeTo(this, 'MenuScene');
  }

  /** Maç sonu kartındaki düğme etiketi: lobiden girildiyse LOBİYE DÖN. */
  againLabel() {
    return this.partyId ? 'LOBİYE DÖN' : 'YENİDEN OYNA';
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
      if (this.frontline) this.frontline.clear(); // yeniden bağlanma / maç başı: eski birlikler bırakılır
      if (this.captureFx) this.captureFx.clear();
      this._focusOnPlayer();
    });
    on('tiles', (list) => this._repaintTiles(list));
    on('front', (list) => this._onFront(list));
    on('emote', (e) => this._showEmote(e.from, e.id));
    // Sunucu lobiye almadı (ör. Ranked kilitli): ana menüye dön
    on('lobbyRejected', () => this.returnToMenu());
    on('buildings', () => { this._buildingsDirty = true; });
    on('roads', () => { this._roadsDirty = true; });
    on('convoy', (e) => this._playConvoy(e));
    on('convoyGain', (g) => { if (g && g.tile >= 0) this._econGain('convoy', g.amount, g.tile, { color: THEME_CSS.goldSoft, text: (a) => `+${formatGold(a)}`, puff: 3, sound: 'coin' }); });
    on('convoyRaid', (r) => { if (r && r.tile >= 0 && (r.owner === this.world.youOwner || r.raider === this.world.youOwner)) this.fx.floatText(r.tile, 'YAĞMA', THEME_CSS.redSoft || THEME_CSS.goldSoft); });
    on('ruins', () => { this._ruinsDirty = true; });
    // Revizyon 54: kalıcı bomba izi harita dokusuna işlenir; yalnızca etkilenen parçalar yeniden boyanır (kare başına çizim yok)
    on('scars', (list) => { if (this.mapRenderer && list && list.length) this.mapRenderer.paintTiles(list, this.world.ownerRGB); });
    on('stats', () => { /* etiketler zamanlayıcıyla güncellenir */ });
    on('naval', (e) => this._playShip(e));
    on('trade', (e) => this._playTrade(e));
    on('navalIntercepted', (e) => this._playIntercept(e));
    on('warships', (list) => this._syncWarships(list));
    on('cityRecruits', (c) => { if (c && c.root >= 0) this.fx.floatText(c.root, `+${formatNumber(c.amount)} ASKER`, THEME_CSS.greenSoft); });
    on('tradeGain', (g) => { if (g && g.tile >= 0) this._econGain('trade', g.amount, g.tile, { color: THEME_CSS.iceSoft, text: (a) => `+${formatGold(a)}`, puff: 2, sound: 'coin' }); });
    on('tradeToll', (t) => { if (t && t.warOwner === this.world.youOwner) this._econGain('toll', t.amount, t.tile, { color: THEME_CSS.iceSoft, text: (a) => `GÜMRÜK +${formatGold(a)}`, puff: 2, sound: 'stamp', seal: true }); });
    on('buildDone', (b) => this._onBuildDone(b));
    on('tribeDestroyed', (t) => this._onTribeDestroyed(t));
    on('combat', (e) => this._onCombatFx(e));
    on('territory', (t) => this._onTerritoryFx(t));
    on('goldGain', (g) => this._onGoldGain(g));
    on('suddenDeath', () => {
      this.fx.shake(900, 0.01);
      this.fx.dustFlash(180);
    });
    on('matchStart', () => {
      this._syncWarships([]);
      if (this._lanes) { this._lanes.clear(); this._lanesDirty = true; }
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
        if (e.target === this.world.youOwner) this.fx.floatText(e.tile, ALERTS.missile, THEME_CSS.redSoft);
        break;
      case 'eliminated': {
        // Elenme efekti: oyuncunun kaybettiği son karoda, kuşandığı kozmetikle (yoksa sade duman)
        const lt = this.world.lastLostTile[e.owner];
        if (lt >= 0) this.fx.elimination(lt, this.world.ownerCosmetic(e.owner, 'elim'));
        break;
      }
      case 'bomb:explode': {
        this.fx.explosion(e.tile, e.bomb, e.radius, e.id, this.world.ownerCosmetic(e.attacker, 'blast'));
        // Revizyon 62: yalnızca büyük bombalar, kısa (250 ms), ~4-5 px yatay-dikey, sönümlü; yalnızca bana yönelen ya da ekranda patlayanlar.
        // Şiddet Ayarlar > Sarsıntı Şiddeti ile (Kapalı / Hafif / Normal), Hareketi azalt'ta kapalı.
        const SHAKE = { NUCLEAR: 0.005, HYDROGEN: 0.0055, ORBITAL: 0.006 };
        if (SHAKE[e.bomb]) {
          const v = this._viewRect();
          const tx = e.tile % MAP_WIDTH;
          const ty = Math.floor(e.tile / MAP_WIDTH);
          const onScreen = tx >= v.x0 && tx <= v.x1 && ty >= v.y0 && ty <= v.y1;
          const hitsMe = Array.isArray(e.victims) && e.victims.includes(this.world.youOwner);
          if (onScreen || hitsMe) {
            this.fx.shake(250, SHAKE[e.bomb]);
            this.fx.dustFlash(160);
          }
        }
        break;
      }
      case 'bomb:intercepted':
        this.fx.intercepted(e.tile, e.id);
        break;
      case 'alliance:formed': {
        // Revizyon 63: ittifak halkası (iki bölgenin arasında) + sınır çizgileri hemen yenilenir
        const me = this.world.youOwner;
        if (this.fx && (e.a === me || e.b === me)) {
          const c1 = this._ownerCenter(e.a);
          const c2 = this._ownerCenter(e.b);
          if (c1 && c2) this.fx.allyRing((c1.x + c2.x) / 2, (c1.y + c2.y) / 2);
        }
        this._allyAcc = 1000;
        break;
      }
      case 'betrayal':
        this._syncBorderStyles();
        break;
      case 'building:captured':
        if (e.attacker === this.world.youOwner) this.fx.floatText(e.tile, 'BİNA ELE GEÇTİ', THEME_CSS.greenSoft || THEME_CSS.text);
        else if (e.owner === this.world.youOwner) this.fx.floatText(e.tile, 'BİNA KAYBEDİLDİ', THEME_CSS.redSoft);
        // Revizyon 54: devir efekti (bina yıkılmaz, yeni sahibe geçer): sönükleşme + yeni sahibin renginde yıkama + sancak
        if (this.captureFx && BUILDINGS[e.building] && Number.isInteger(e.root)) {
          this.captureFx.play({ root: e.root, size: BUILDINGS[e.building].size, color: this._ownerColor(e.attacker) });
        }
        this._buildingsDirty = true;
        this._roadsDirty = true;
        break;
      case 'building:destroyed':
        if (e.owner === this.world.youOwner) this.fx.floatText(e.tile, 'BİNA YIKILDI', THEME_CSS.redSoft);
        // Revizyon 63: çökme + enkaz + duman + harabe izi (olayda bina boyutu yok: kök karodan varsayılan 2x2 çizilir)
        if (this.fx && Number.isInteger(e.root)) this.fx.collapse(e.root, e.size || 2);
        this._buildingsDirty = true;
        break;
      default:
        break;
    }
  }

  /**
   * Revizyon 54: savaşan cephe (sahipten sahibe el değiştiren karolar): görüş kutusundaki birkaç karoda saldıranın renginde küçük
   * birlikler doğar. Yalnızca LOD >= 1 (bina seviyesi) ve ekran içinde; Düşük kalite / Pil tasarrufunda kapalı.
   */
  _onFront(list) {
    noteHot(this._hot, list, this.time.now); // Revizyon 75: sıcak sınır LOD'dan bağımsız kaydedilir
    if (!this.frontline || this._shownLod < 1 || !list || !list.length) return;
    this.frontline.offer(list, this.time.now, this.world.map, this._viewRect(), this.world.gameNow());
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
      // Fetih damgası: kısa, kuru, alçak "tok" (en fazla 4/sn; AudioManager ayrıca sınırlar)
      const au = this.registry && this.registry.get ? this.registry.get('audio') : null;
      if (au && this.world.map.owner[gained[0]] === this.world.youOwner) au.play('stamp');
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

  /**
   * Revizyon 64: ekonomi kazancı (konvoy / ticaret / gümrük). Aynı türden ödüller 800 ms içinde TEK yazıda toplanır:
   * ilk ödül hemen yazılır ve pencere açılır; pencere içindekiler pencere bitince tek yazı olur.
   */
  _econGain(key, amount, tile, o) {
    if (!(amount > 0)) return;
    this._gainInfo.set(key, { tile, o });
    const m = this._gainMerge.add(key, amount, this.time.now);
    if (m) this._showGain(key, m.show, true);
  }

  _showGain(key, amount, lead) {
    const g = this._gainInfo.get(key);
    if (!g || !(amount > 0)) return;
    const { tile, o } = g;
    this.fx.floatText(tile, o.text(amount), o.color);
    if (o.puff) this.fx.coinPuff(tile, o.puff);
    if (o.seal) this.fx.sealRing(tile);
    if (lead && o.sound) this._play(o.sound);
    if (this.hud && this.hud.econGain) this.hud.econGain('gold');
  }

  /** İskele bitti, bina aktif: iskele düşer, bina oturur, tek soluk toz halkası + "tık" + hafif titreşim. */
  _onBuildDone(b) {
    if (!b || !(b.root >= 0)) return;
    const size = BUILDINGS[b.building] ? BUILDINGS[b.building].size : 2;
    this.fx.buildDone(b.root, size);
    this._play('ready');
  }

  /** AI kabilesi yok edildi: bölgede ödül yazısı (sunucu tutar verirse) + "KABİLE YOK EDİLDİ" mühür bandı. */
  _onTribeDestroyed(t) {
    if (!t) return;
    const tile = t.tile >= 0 ? t.tile : this._lastGainTile;
    if (t.amount > 0 && tile >= 0) {
      this.fx.floatText(tile, `+${formatGold(t.amount)}`, THEME_CSS.goldSoft);
      this.fx.coinPuff(tile, 3);
      if (this.hud && this.hud.econGain) this.hud.econGain('gold');
    }
    if (this.hud && this.hud.econ) {
      this.hud.econ.banner({ x: this.scale.width / 2, y: this.scale.height * 0.3, title: 'KABİLE YOK EDİLDİ', sub: t.amount > 0 ? `+${formatGold(t.amount)} ALTIN` : '', ink: THEME.goldSoft, holdMs: 420 });
    }
    this._play('stamp');
  }

  /** Revizyon 64: kayıtlı ses yöneticisi varsa çalar. */
  _play(name) {
    const au = this.registry && this.registry.get ? this.registry.get('audio') : null;
    if (au && au.play) au.play(name);
  }

  /** Sunucudan gelen GERÇEK fetih altını (cebime girenle birebir aynı). 350 ms içindekiler tek balonda toplanır. */
  _onGoldGain({ amount }) {
    if (!(amount > 0)) return;
    this._pendingGold += amount;
    this._flushGold(this.time.now);
  }

  _flushGold(now) {
    if (!(this._pendingGold > 0) || this._lastGainTile === undefined || this._lastGainTile < 0) return;
    if (now - this._lastGoldText <= ECON.mergeMs) return; // Revizyon 64: 800 ms içindeki fetih altınları tek yazıda
    this.fx.floatText(this._lastGainTile, `+${formatNumber(this._pendingGold)} Altın`, THEME_CSS.goldSoft);
    this.fx.coinPuff(this._lastGainTile, 2);
    if (this.hud && this.hud.econGain) this.hud.econGain('gold');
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
      if (obj.shipCls) this._moveFx(obj, p, obj.shipDir || 1, false);
    };
    put(0);
    return this.tweens.addCounter({
      from: 0, to: 1, duration: Math.max(300, durationMs), ease: 'Linear',
      onUpdate: (tw) => put(tw.getValue()),
      onComplete: () => { put(1); if (onDone) onDone(); },
    });
  }

  /**
   * Deniz çıkarması (Revizyon 44: ok yerine 2.5D ÇIKARMA GEMİSİ modeli). Sunucu süreyi deniz rotasının uzunluğuna göre hesaplar;
   * animasyon aynı rotayı burada oynar. Gemi sahibinin gemi skinini taşır; pruva gidiş yönüne göre aynalanır.
   */
  _playShip(e) {
    const map = this.world.map;
    if (!e || !(e.fromTile >= 0) || !(e.toTile >= 0)) return;
    const route = seaRoute(map, e.fromTile, e.toTile);
    if (!route.ok) return; // rota yok: sunucu zaten başlatmaz
    const ship = this._shipGfx(e.attacker, 'LANDING');
    this._scaleShip(ship, TRADE_SHIP_SCALE, 1);
    if (!this._landings) this._landings = new Map();
    const tw = this._sail(ship, route.tiles, e.durationMs || 3000, (p) => {
      const dir = p.dx >= 0 ? 1 : -1;
      if (Math.abs(p.dx) > 1e-6 && ship.shipDir !== dir) this._scaleShip(ship, TRADE_SHIP_SCALE, dir);
    }, () => { this._landings.delete(e.id); this._dropShip(ship); });
    this._landings.set(e.id, { ship, tw });
  }

  /**
   * Revizyon 45: çıkarma gemisi savaş gemisince durduruldu. Gemi yolda donar, savaş gemisi ona döner (`engage`),
   * patlama + yüzen metin gösterilir, çıkarma gemisi batar. Sunucu sonucu belirler; burada yalnızca görüntü oynar.
   */
  _playIntercept(e) {
    const entry = this._landings && this._landings.get(e.id);
    const map = this.world.map;
    const wsh = this._warshipObjs && this._warshipObjs.get(e.by);
    let tile = e.tile;
    if (entry) {
      const { ship, tw } = entry;
      if (tw && tw.stop) tw.stop();
      this._landings.delete(e.id);
      const tx = Math.max(0, Math.min(map.width - 1, Math.floor(ship.x / TILE)));
      const ty = Math.max(0, Math.min(map.height - 1, Math.floor(ship.y / TILE)));
      tile = map.idx(tx, ty);
      if (wsh) wsh.engage = { x: ship.x, y: ship.y, until: this.world.gameNow() + 2600 };
      // Revizyon 63: gemi 700 ms'de küçülüp solar (alçak sesle); küçük mat patlama + su halkası + enkaz
      const sx = ship.scaleX; const sy = ship.scaleY;
      this.tweens.add({
        targets: ship, alpha: 0, scaleX: sx * 0.6, scaleY: sy * 0.6, angle: ship.shipDir >= 0 ? 14 : -14, y: ship.y + TILE * 0.6, duration: 700, ease: 'Sine.easeIn',
        onComplete: () => this._dropShip(ship),
      });
      if (this.fx) this.fx.shipSunk(ship.x, ship.y);
      const au = this.registry && this.registry.get ? this.registry.get('audio') : null;
      if (au) au.play('sink');
    }
    if (tile >= 0 && this.fx) {
      if (!entry) this.fx.explosion(tile, 'NAPALM', 2);
      const me = this.world.youOwner;
      if (e.attacker === me || e.owner === me) this.fx.floatText(tile, e.attacker === me ? 'ÇIKARMA DURDURULDU' : 'ÇIKARMA ENGELLENDİ', THEME_CSS.redSoft || THEME_CSS.goldSoft);
    }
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
    this._noteLane(e, hasVia ? seaRoute(map, e.fromTile, e.toTile) : leg1);
    const ship = this._shipGfx(e.owner, 'TRADE');
    const total = Math.max(500, e.durationMs || 3000);
    const firstMs = hasVia && e.viaAt > e.departAt ? Math.max(300, e.viaAt - e.departAt) : total;
    const face = (p) => {
      const dir = p.dx >= 0 ? 1 : -1;
      if (Math.abs(p.dx) > 1e-6 && ship.shipDir !== dir) this._scaleShip(ship, TRADE_SHIP_SCALE, dir);
    };
    this._scaleShip(ship, TRADE_SHIP_SCALE, 1);
    this._sail(ship, leg1.tiles, firstMs, face, () => {
      if (!hasVia) { this._dropShip(ship); return; }
      this._sail(ship, leg2.tiles, Math.max(300, total - firstMs), face, () => this._dropShip(ship));
    });
  }

  /**
   * Gemi stili: sahibin kuşandığı GEMİ SKİNİ (kind / c1 gövde / c2 vurgu); skin yoksa mat gri gövde + sahip rengi vurgusu
   * (gövde rengi doku üretiminde sahip rengiyle ılımlı harmanlanır). Ticaret, savaş ve çıkarma gemisi aynı boyayı taşır.
   */
  _shipStyle(owner, cls = 'TRADE') {
    // Revizyon 45: önce sınıfa özel skin (savaş / ticaret / çıkarma), yoksa genel filo skini
    const slot = cls === 'WARSHIP' ? 'wship' : cls === 'LANDING' ? 'lship' : 'tship';
    const skin = this.world.ownerCosmetic(owner, slot) || this.world.ownerCosmetic(owner, 'ship');
    const kind = skin && skin.kind ? skin.kind : 'plain';
    const hull = skin && Number.isFinite(skin.c1) ? skin.c1 : null;
    const accent = skin && Number.isFinite(skin.c2) ? skin.c2 : this._ownerColor(owner);
    return { kind, hull, accent };
  }

  /**
   * Gemi nesnesi (Revizyon 44): sınıfın (TRADE / WARSHIP / LANDING) 2.5D dokusu Image olarak gösterilir; doku bir kez pişirilir,
   * hareket sırasında yeniden çizim yok. Doku üretilemezse eski vektör gövde (drawShipHull) yedek olarak çizilir.
   */
  _shipGfx(owner, cls = 'TRADE') {
    const style = this._shipStyle(owner, cls);
    const skin = { kind: style.kind, hull: style.hull, accent: style.accent };
    const key = ensureShipArt(this, cls, style);
    let obj;
    if (key) {
      obj = this._addWorld(this.add.image(0, 0, key), this.shipLayerDepth);
      obj.shipCls = cls;
    } else {
      obj = this._addWorld(this.add.graphics(), this.shipLayerDepth);
      const hull = style.hull !== null ? style.hull : this._ownerColor(owner);
      drawShipHull(obj, -SHIP_BOX_W / 2, -SHIP_BOX_H / 2, SHIP_BOX_W, SHIP_BOX_H, style.kind, hull, style.hull !== null ? style.accent : THEME.text);
    }
    obj.skin = skin;
    if (!this._shipSet) this._shipSet = new Set();
    this._shipSet.add(obj);
    return obj;
  }

  /** Gemiyi sahneden kaldırır (kayıt + nesne). */
  _dropShip(obj) {
    if (this._shipSet) this._shipSet.delete(obj);
    if (obj && obj.destroy) obj.destroy();
  }

  /** Gemiyi yakınlaştırmaya göre ölçekler (ekranda sabit piksel boyu); dir = +1 sağa / -1 sola bakar (pruva sağdadır). */
  _scaleShip(g, base, dir = 1) {
    g.shipDir = dir;
    g.shipBase = base;
    if (g.shipCls) {
      const sc = shipScale(g.width || 1, g.shipCls, this.zoom, dir);
      g.setScale(sc.sx, sc.sy);
      return;
    }
    g.setScale((dir * base) / Math.max(this.zoom, 0.6), base / Math.max(this.zoom, 0.6));
  }

  /** Zoom değişince açık tüm gemiler yeniden ölçeklenir (ekranda aynı boy). */
  _rescaleShips() {
    if (!this._shipSet) return;
    for (const g of this._shipSet) if (g.active !== false) this._scaleShip(g, g.shipBase || TRADE_SHIP_SCALE, g.shipDir || 1);
  }

  /**
   * Savaş gemileri: sunucu listesinden kalıcı işaretler (kendi gemim için gümrük menzili halkası). Gemi istasyonunda durmaz:
   * halkanın içinde devriye atar (`_tickWarships`). Liman fetihle el değiştirince gemi de yeni sahibinin rengine / skinine geçer.
   */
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
      if (o && o.owner !== w.owner) { // devredildi: yeni sahibin boyası ve halka rengi
        this._dropShip(o.hull);
        if (o.ring) o.ring.destroy();
        this._warshipObjs.delete(w.id);
        o = null;
      }
      if (!o) {
        const hull = this._shipGfx(w.owner, 'WARSHIP');
        hull.setPosition(x, y);
        const color = this._ownerColor(w.owner);
        const ring = w.owner === me
          ? this._addWorld(this.add.circle(x, y, TRADE_CONFIG.warship.radius * TILE, color, 0.07).setStrokeStyle(1, color, 0.55), this.shipLayerDepth - 1)
          : null;
        o = { hull, ring, owner: w.owner, plan: warshipPatrolPlan(map, w.tile, w.id), tile: w.tile };
        this._warshipObjs.set(w.id, o);
      }
      this._scaleShip(o.hull, WARSHIP_SCALE, o.hull.shipDir || 1);
    }
    for (const [id, o] of [...this._warshipObjs]) {
      if (seen.has(id)) continue;
      this._dropShip(o.hull);
      if (o.ring) o.ring.destroy();
      this._warshipObjs.delete(id);
    }
    this._tickWarships();
  }

  /** Devriye animasyonu: her savaş gemisi kendi halkasında yavaşça döner; hafif dalgalanma. Çalışma süresi: gemi sayısı kadar basit hesap. */
  _tickWarships() {
    if (!this._warshipObjs || this._warshipObjs.size === 0) return;
    const now = this.world.gameNow ? this.world.gameNow() : this.time.now;
    for (const o of this._warshipObjs.values()) {
      const p = warshipPatrolPoint(o.plan, now);
      const bob = Math.sin(now / 520 + o.tile) * 0.12;
      if (o.engage && o.engage.until > now) {
        // Revizyon 45: yakalanan çıkarma gemisine doğru atılır (devriye noktasından hedefe yumuşak geçiş)
        const k = Math.min(1, 1 - (o.engage.until - now) / 2600 + 0.15);
        const ex = p.x * TILE + (o.engage.x - p.x * TILE) * k * 0.8;
        const ey = p.y * TILE + (o.engage.y - p.y * TILE) * k * 0.8;
        o.hull.setPosition(ex, ey);
        const d = o.engage.x - p.x * TILE >= 0 ? 1 : -1;
        if (o.hull.shipDir !== d) this._scaleShip(o.hull, WARSHIP_SCALE, d);
        continue;
      }
      o.hull.setPosition(p.x * TILE, (p.y + bob * 0.1) * TILE);
      const dir = p.dx >= 0 ? 1 : -1;
      if (Math.abs(p.dx) > 1e-4 && o.hull.shipDir !== dir) this._scaleShip(o.hull, WARSHIP_SCALE, dir);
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
    for (const f of this._gainMerge.flush(time)) this._showGain(f.key, f.amount, false);
    if (this._pendingGold > 0) this._flushGold(time); // 350 ms sınırı yüzünden bekleyen balon kalmasın
    // Kendi bölgemin parlak çerçevesi: sahip değişince (maç başı / yeniden bağlanma) yeniden kurulur
    const me = this.world.youOwner || 0;
    if (this.mapRenderer && me !== this._ownFrameOwner) {
      this._ownFrameOwner = me;
      this.mapRenderer.setOwnOwner(me);
    }
    this._updateLod(); // sürükle-bırak / hedefleme başlayınca bitince seviye değişebilir
    if (this._buildingsDirty && this._shownLod >= 1) this._drawBuildings(); // BÖLGE seviyesinde çizilmez
    if (this._roadsDirty && this._shownLod >= 1) this._drawRoads();
    if (this._lanesDirty && this._shownLod >= 1) this._drawLanes();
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
      this._pruneLanes();
      this._syncTraitors();
    }
    this._allyAcc += delta;
    if (this._allyAcc >= 1000) { this._allyAcc = 0; this._drawAllyBorders(); }
    this._hotAcc += delta;
    if (this._hotAcc >= 1000) { this._hotAcc = 0; this._drawHotBorders(); }
    this._updateTraitorMarks(time);
    if (this._ruinsDirty && this._shownLod >= 1) this._drawRuins();
    if (this._homePulse || (this.homeGfx && this._homeDrawn)) { this._drawHomePulse(delta); this._homeDrawn = !!this._homePulse; }
    if (this.mapRenderer) this.mapRenderer.update(time);
    if (this.buildFx && this._shownLod >= 1) this.buildFx.update(time, this._viewRect()); // aralık dolmadıkça hiçbir şey yapmaz
    if (this.frontline) this.frontline.update(time, this.zoom); // canlı birlik yoksa hiçbir şey yapmaz
    if (this.settings) this.settings.frame(time, delta);
    this._animatePlates(time);
    this._tickWarships();
    this._tickEmotes(delta);
    this.world.tickClock();
    this._stepGlide(delta);
    this._stepInertia(delta);
    this._stepWheel(delta);
    this._tickFollow(delta);
    this._hoverBombTarget();
    this.fx.update(time, delta, this.zoom);

    this._labelAcc += delta;
    if (this._labelAcc >= 400) {
      this._labelAcc = 0;
      this._refreshLabels();
    }
    // Revizyon 93: kendi asker yazısı HUD ile AYNI hızda akar (etiketler 400 ms'de bir yenilenir; bu satır yalnızca sayıyı ~100 ms'de bir eşitler)
    this._troopSyncAcc = (this._troopSyncAcc || 0) + delta;
    if (this._troopSyncAcc >= 100) {
      this._troopSyncAcc = 0;
      const meO = this.world.youOwner;
      const trMine = meO ? this.troopPool.get(meO) : null;
      if (trMine && trMine.visible !== false && typeof this.world.shownTroops === 'number') {
        const t = formatNumber(this.world.shownTroops);
        if (trMine.text !== t) trMine.setText(t);
      }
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
    if (this.hints) this.hints.update(time);
  }

  _cleanup() {
    if (this.scene && typeof this.scene.stop === 'function') { try { this.scene.stop('LoadingScene'); } catch (_) { /* sahne yok */ } }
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
    this._ghostArt = null; this._landings = null; this._shipSet = null; this._warshipObjs = null;
    if (this.tweens && this.tweens.killAll) this.tweens.killAll();
    if (this.tutorial) this.tutorial.destroy();
    this.tutorial = null;
    if (this.hints) this.hints.destroy();
    this.hints = null;
    if (this._emotes) {
      for (const e of this._emotes.values()) { if (e.box && e.box.destroy) e.box.destroy(); }
      this._emotes.clear();
    }
    if (this.hud) this.hud.destroy();
    if (this.fx) this.fx.destroy();
    if (this.frontline) this.frontline.destroy();
    if (this.captureFx) this.captureFx.destroy();
    this.frontline = null;
    this.captureFx = null;
    if (this.mapRenderer) this.mapRenderer.destroy();
    this.hud = null;
    this.fx = null;
    this.mapRenderer = null;
    this._pointers.clear();
    if (this._audioRef && this._audioRef.setListener) this._audioRef.setListener(null);
    this._audioRef = null;
    // Harita dokuları (4 x 1440x570 canvas) MapRenderer.destroy() içinde kaldırılır; bir sonraki create() yeniden üretir
  }
}
