// =====================================================================
// VANTAGE: World PvP - js/main.js
// Phaser 3 başlatıcısı: yatay ekran zorunluluğu, Scale.RESIZE ölçekleme,
// Scene Manager ayarları ve ortak servislerin (Network, ClientWorld)
// oyun kayıt defterine (registry) konması.
// =====================================================================
import Phaser from 'phaser';
import './fonts.js'; // Revizyon 91: Rajdhani + Black Ops One oyunun içinde (Google Fonts CDN'i yok)
import { installCrashGuard, guardedBoot } from './utils/CrashGuard.js';
import { Network } from './systems/Network.js';
import { ClientWorld } from './systems/ClientWorld.js';
import { GameScene } from './scenes/GameScene.js';
import { SplashScene } from './scenes/SplashScene.js';
import { AuthScene } from './scenes/AuthScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { SettingsScene } from './scenes/SettingsScene.js';
import { StoreScene } from './scenes/StoreScene.js';
import { QuestScene } from './scenes/QuestScene.js';
import { InventoryScene } from './scenes/InventoryScene.js';
import { SeasonScene } from './scenes/SeasonScene.js';
import { ProfileScene } from './scenes/ProfileScene.js';
import { LeaderboardScene } from './scenes/LeaderboardScene.js';
import { SocialScene } from './scenes/SocialScene.js';
import { ChatScene } from './scenes/ChatScene.js';
import { RankedScene } from './scenes/RankedScene.js';
import { LoadingScene } from './scenes/LoadingScene.js';
import { AudioManager } from './utils/AudioManager.js';
import { AdsService } from './utils/Ads.js';
import { AdMob } from './utils/AdMobPlugin.js';
import { IAPService } from './systems/IAP.js';
import { AuthService } from './systems/Auth.js';
import { Haptics } from './utils/Haptics.js';
import { GameSettings } from './systems/GameSettings.js';
import { loadFonts } from './ui/Theme.js';
import { installBackButton } from './utils/BackButton.js';
import { installPartyRouter } from './utils/PartyRouter.js';
import { fadeTo } from './utils/Transitions.js';
import { AgeGate } from './systems/AgeGate.js';

// ---------------------------------------------------------------------
// Ortak servisler (tüm sahneler registry üzerinden erişir)
// ---------------------------------------------------------------------
const network = new Network({ deferGuestHello: true }); // hesap, oyuncu Giriş ekranında seçene kadar AÇILMAZ
const world = new ClientWorld(network);
const audio = new AudioManager();
audio.attachToWorld(world);
Haptics.attachToWorld(world);
const ageGate = new AgeGate();
const ads = new AdsService(world, { ageGate, adMobPlugin: AdMob }); // R99: eklenti açıkça içe aktarılır (js/utils/AdMobPlugin.js)
if (ageGate.isOk()) ads.init(); // R92: UMP + ATT + AdMob yalnızca yaş kapısı geçildikten sonra
ads.on('adStart', () => audio.setAdSilence(true)); // Revizyon 82: reklam ekrandayken oyun sesi kesilir
ads.on('adEnd', () => audio.setAdSilence(false));
const iap = new IAPService(world);
const auth = new AuthService(world);
// Cihaz ayarları (kalite, FPS, pil / ısı, erişilebilirlik); başka servislerden ÖNCE kurulur ki ilk çizimler doğru kaliteyle yapılsın
const settings = new GameSettings({ haptics: Haptics, audio }); // audio: güç modu (pil tasarrufu) müziği kapatır

// ---------------------------------------------------------------------
// Phaser yapılandırması
// ---------------------------------------------------------------------
// Revizyon 84 (9-B): global hata yakalama - en erken kurulur, hata yalnız cihazda saklanır (ağa gitmez)
const crashGuard = installCrashGuard({
  win: window, doc: document, storage: (() => { try { return window.localStorage; } catch (_) { return null; } })(),
});

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0b1d33',
  banner: false,
  disableContextMenu: true,

  // Mobil: ekranı tamamen kapla, boyut değişince (döndürme, adres çubuğu) yeniden boyutlan.
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
    autoCenter: Phaser.Scale.NO_CENTER,
  },

  // Çoklu dokunma: pan (1 parmak) + pinch zoom (2 parmak) + HUD butonları
  input: {
    activePointers: 3,
    touch: { capture: true },
    mouse: { preventDefaultWheel: true },
  },

  // Pixel-art modu kapalı: yazılar pürüzsüz kalsın. Harita dokusu
  // GameScene içinde NEAREST filtreyle keskin çizilir.
  render: {
    antialias: true,
    powerPreference: 'high-performance',
    roundPixels: false,
  },

  fps: { target: 60 },

  // Scene Manager: Kutzhy Games açılışı (Revizyon 49; ilk sahne) -> Giriş (bağlı hesap varsa doğrudan Menü'ye geçer), Menü, Ayarlar, Oyun, Mağaza, Envanter, Görevler, Sezon, Profil, Liderlik, Ranked.
  scene: [SplashScene, AuthScene, MenuScene, SettingsScene, GameScene, StoreScene, InventoryScene, QuestScene, SeasonScene, ProfileScene, LeaderboardScene, SocialScene, ChatScene, RankedScene, LoadingScene],

  callbacks: {
    // Sahneler oluşturulmadan ÖNCE servisleri kaydet
    preBoot: (game) => {
      game.registry.set('network', network);
      game.registry.set('world', world);
      game.registry.set('audio', audio);
      game.registry.set('ads', ads);
      game.registry.set('ageGate', ageGate);
      game.registry.set('iap', iap);
      game.registry.set('auth', auth);
      game.registry.set('settings', settings);
    },
    // Phaser ayağa kalkınca: FPS sınırı döngüye takılır, logolu yükleme ekranı (index.html #boot) kapanır
    postBoot: (game) => {
      crashGuard.markReady(); // açılış bitti: bundan sonra tek tük hata yalnız kaydedilir (Revizyon 84)
      settings.attachGame(game);
      hideBootScreen();
    },
  },
};

// Oyun, yazı tipi (Rajdhani) yüklendikten SONRA başlar: canvas metni yazı tipi hazır değilse
// sistem fontuyla çizilip öyle kalır. Bu sırada index.html'deki logolu yükleme ekranı görünür.
let game = null;
const bootStart = (typeof performance !== 'undefined' ? performance.now() : 0);

function hideBootScreen() {
  const el = document.getElementById('boot');
  if (!el) return;
  const wait = Math.max(0, 900 - ((typeof performance !== 'undefined' ? performance.now() : 0) - bootStart));
  setTimeout(() => {
    el.classList.add('hide');
    setTimeout(() => el.remove(), 600);
  }, wait);
}

async function boot() {
  // Yedek: açılış ekranı ne olursa olsun sonsuza dek kalmaz. Revizyon B1: beklemelerden ÖNCE kurulur.
  setTimeout(hideBootScreen, 6000);
  // Revizyon B1: yazı tipi doğrulaması patlarsa oyun yine başlar; oyun kurulumu patlarsa sakin hata ekranı çıkar (utils/CrashGuard.js guardedBoot)
  await guardedBoot({
    loadFonts: () => loadFonts(2500),
    start: () => {
      game = new Phaser.Game(config);
      window.__vantage = { game, network, world, audio, ads, iap, auth, settings };
      installBackButton(game, (sc) => fadeTo(sc, 'MenuScene')); // Android GERİ tuşu (Revizyon 48)
      installPartyRouter(game, world); // Lobi: lider başlatınca üyeler hangi ekranda olursa olsun maça geçer (Revizyon 94)
      applyOrientationState();
      syncCanvasBoundsSoon();
    },
    guard: crashGuard,
    hideBoot: hideBootScreen,
  });
}

// ---------------------------------------------------------------------
// YATAY (LANDSCAPE) EKRAN ZORUNLULUĞU
// ---------------------------------------------------------------------
const rotateOverlay = document.getElementById('rotate-overlay');
let pausedByOrientation = false;

function isPortrait() {
  return window.innerHeight > window.innerWidth;
}

function applyOrientationState() {
  const portrait = isPortrait();
  if (rotateOverlay) rotateOverlay.style.display = portrait ? 'flex' : 'none';

  if (!game) return;
  if (portrait && !pausedByOrientation) {
    game.pause();
    pausedByOrientation = true;
  } else if (!portrait && pausedByOrientation) {
    game.resume();
    pausedByOrientation = false;
  }
}

async function lockLandscape() {
  // 1) Tarayıcı / PWA
  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (_) { /* tam ekran gerektirebilir; yoksay */ }

  // 2) Capacitor (Android / iOS)
  try {
    const { StatusBar } = await import('@capacitor/status-bar');
    await StatusBar.hide();
  } catch (_) { /* web'de yok */ }
  try {
    const { ScreenOrientation } = await import('@capacitor/screen-orientation');
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch (_) { /* web'de eklenti yok; yoksay */ }
}

// ---------------------------------------------------------------------
// DOKUNMA İSABETİ (Revizyon 44): Phaser, tuvalin ekrandaki konumunu / ölçeğini yalnızca 'resize' olaylarında önbelleğe alır.
// Mobil WebView'da adres çubuğu / sistem çubukları / klavye değişince bazen 'resize' gelmez ya da gecikir; önbellek bayatlayınca
// dokunuşlar HEDEFTEN KAYIK düşer ("tam tıklamıyor"). Çözüm: görünür alan her değiştiğinde ve HER DOKUNUŞTAN HEMEN ÖNCE
// tuval sınırlarını yeniden ölç; tuval boyu ebeveynle uyuşmuyorsa ölçeği de yenile.
// ---------------------------------------------------------------------
function syncCanvasBounds(full = false) {
  if (!game || !game.scale) return;
  try {
    const parent = document.getElementById('game');
    const sc = game.scale;
    if (full || (parent && (Math.abs(parent.clientWidth - sc.width) > 1 || Math.abs(parent.clientHeight - sc.height) > 1))) sc.refresh();
    else sc.updateBounds();
  } catch (_) { /* ölçek yöneticisi henüz hazır değil */ }
}
function syncCanvasBoundsSoon() {
  syncCanvasBounds(true);
  setTimeout(() => syncCanvasBounds(true), 120);
  setTimeout(() => syncCanvasBounds(true), 600);
}
['resize', 'orientationchange', 'pageshow', 'focus'].forEach((ev) => window.addEventListener(ev, syncCanvasBoundsSoon));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncCanvasBoundsSoon);
  window.visualViewport.addEventListener('scroll', () => syncCanvasBounds(false));
}
// capture: Phaser'ın tuval dinleyicisinden ÖNCE çalışır
document.addEventListener('pointerdown', () => syncCanvasBounds(false), { capture: true, passive: true });
document.addEventListener('touchstart', () => syncCanvasBounds(false), { capture: true, passive: true });

window.addEventListener('resize', applyOrientationState);
window.addEventListener('orientationchange', () => setTimeout(applyOrientationState, 150));

// İlk dokunuşta tam ekran + yatay kilidi dene (tarayıcılar kullanıcı hareketi ister)
window.addEventListener(
  'pointerdown',
  () => {
    lockLandscape();
  },
  { once: true }
);

lockLandscape();
applyOrientationState();
boot();
