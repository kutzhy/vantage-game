// =====================================================================
// VANTAGE: World PvP - js/utils/BackButton.js
// ANDROID GERİ TUŞU (Revizyon 48).
//
// Capacitor'da `backButton` dinleyicisi eklenince varsayılan davranış (geri git / uygulamadan çık) kapanır: tuşu biz yönetiriz.
//   - Maç sahnesi (GameScene): en üstteki katmanı kapatır; yoksa AYRIL onay penceresini açar. Uygulama KAPANMAZ.
//   - Alt sahneler (Mağaza, Ayarlar, Sezon ...): açık pencere varsa kapatır; yoksa ana menüye döner (GERİ düğmesi gibi).
//   - Ana menü: açık pencere varsa kapatır; yoksa uygulamadan çıkar (App.exitApp).
//   - Giriş ekranı: açık pencere varsa kapatır; yoksa uygulamadan çıkar.
// Karar mantığı `decideBack` saf bir işlevdir (Phaser / Capacitor gerektirmez), testlerde doğrudan denenir.
// =====================================================================

/** Menüye dönülebilen alt sahneler (GERİ düğmeli ekranlar). */
export const SUB_SCENES = Object.freeze([
  'SettingsScene', 'StoreScene', 'InventoryScene', 'QuestScene', 'SeasonScene', 'ProfileScene', 'LeaderboardScene', 'RankedScene',
]);

/**
 * Etkin sahnelere göre GERİ tuşunun ne yapacağını belirler ve uygular.
 * @param {Array<object>} scenes etkin sahneler (Phaser `scene.manager.getScenes(true)` sırası)
 * @param {{exitApp:()=>void, toMenu:(scene:object)=>void}} actions
 * @returns {'game'|'modal'|'busy'|'menu'|'toast'|'exit'|'none'} yapılan işlem
 */
export function decideBack(scenes, actions) {
  const list = Array.isArray(scenes) ? scenes : [];
  // En son eklenen / üstteki sahneden başla
  for (let i = list.length - 1; i >= 0; i--) {
    const sc = list[i];
    if (!sc || !sc.scene) continue;
    const key = sc.scene.key;
    if (sc._leaving) return 'busy'; // sahne geçişi sürüyor: tuşu yut (çift tetikleme / yarım geçiş olmasın)

    if (key === 'GameScene') {
      if (typeof sc.onBackButton === 'function' && sc.onBackButton()) return 'game';
      return 'game'; // maçta uygulama hiçbir koşulda kapanmaz
    }
    if (sc._inputModal && sc._inputModal.state && !sc._inputModal.state.closed) { sc._inputModal.cancel(); return 'modal'; }
    if (sc.modal && sc.modal.isOpen) { sc.modal.close(); return 'modal'; }
    if (sc._busy) return 'busy'; // sunucu isteği sürüyor (silme, satın alma ...)
    if (SUB_SCENES.includes(key)) { actions.toMenu(sc); return 'menu'; }
    if (key === 'MenuScene') {
      if (typeof sc.tutLocked === 'function' && sc.tutLocked()) return 'busy'; // Revizyon 93: ilk giriş kilidi: geri tuşu bir şey yapmaz
      // Revizyon 58: ana menüde ilk basış "Çıkmak için tekrar bas" bildirimi (2 sn); ikinci basış çıkar
      if (typeof sc.confirmExit === 'function' && !sc.confirmExit()) return 'toast';
      actions.exitApp();
      return 'exit';
    }
    if (key === 'AuthScene') { actions.exitApp(); return 'exit'; }
  }
  return 'none';
}

let installed = false;

/**
 * Capacitor `backButton` dinleyicisini kurar (tarayıcıda / iOS'ta eklenti olmadığından sessizce atlanır).
 * @param {Phaser.Game} game
 * @param {(scene:object)=>void} toMenu alt sahneden ana menüye dönüş (fadeTo)
 */
export async function installBackButton(game, toMenu) {
  if (installed || !game) return false;
  try {
    const cap = typeof window !== 'undefined' ? window.Capacitor : null;
    if (!cap || typeof cap.getPlatform !== 'function' || cap.getPlatform() !== 'android') return false;
    const { App } = await import('@capacitor/app');
    installed = true;
    App.addListener('backButton', () => {
      let scenes = [];
      try { scenes = game.scene.getScenes(true); } catch (_) { /* sahne yöneticisi hazır değil */ }
      decideBack(scenes, {
        exitApp: () => { try { App.exitApp(); } catch (_) { /* yoksay */ } },
        toMenu,
      });
    });
    return true;
  } catch (_) {
    return false; // eklenti yok: varsayılan davranış
  }
}
