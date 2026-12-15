// =====================================================================
// VANTAGE: World PvP - js/utils/Transitions.js
// Sahneler arası kısa yatay perde geçişleri (Revizyon 58: 250 ms, Hareketi azalt: anlık).
//
//   fadeIn(scene)             : sahne create() başında çağrılır (dıştan içe açılır)
//   fadeTo(scene, key, data)  : mevcut sahneyi söndürüp hedef sahneyi başlatır
//   shutterTo(scene, key, data): Revizyon 36 - GİRİŞ geçişi: iki koyu çelik kapak alt / üstten kapanır, hedef sahne
//                                { entry: true } ile başlar; hedef sahne openShutters() ile kapakları açar (menü yerine oturur)
//   openShutters(scene)       : kapalı kapaklı açılış: kapaklar ayrılır + kamera hafifçe yerine yerleşir
//
// Hem ana kamera hem (varsa) UI kamerası (scene.uiCam) birlikte solar.
// Geçiş çift tetiklemeye karşı korunur; kamera olayı gelmezse zamanlayıcı
// yedeği geçişi yine tamamlar. Geçiş sırasında dokunmatik girdi kapatılır.
// =====================================================================
import { runtime } from '../ui/UiRuntime.js';

export const FADE_MS = 220;

/** Sahne açılırken siyaha/lacivert perdeyi kaldır. */
/** Geçiş süresi: kalite / Hareketi azalt ayarına göre kısalır (en az 60 ms). */
const dur = (ms) => Math.max(60, Math.round(ms * runtime.profile.uiAnim));

/** Ekranlar arası kısa yatay perde (Revizyon 58): giriş ekranıyla aynı çelik kapak dili, 250 ms; Hareketi azalt: anlık. */
export const CURTAIN_MS = 250;

/** Sahne yeniden açıldığında kilitleri sıfırla: Phaser sahne örneğini yeniden kullanır, `input.enabled=false` kalıcı olabilir. */
export function armScene(scene) {
  if (!scene) return;
  scene._leaving = false;
  if (scene.input) scene.input.enabled = true;
}

export function fadeIn(scene, ms = CURTAIN_MS) {
  armScene(scene);
  if (runtime.reduceMotion) return;
  try {
    if (!scene.add || !scene.tweens || typeof scene.tweens.add !== 'function') return;
    const { top, bottom, H, half } = makeShutters(scene, true);
    const finish = () => {
      for (const r of scene._shutters || []) if (r && r.destroy) r.destroy();
      scene._shutters = null;
    };
    scene.tweens.add({ targets: top, y: -half, duration: ms, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: bottom, y: H, duration: ms, ease: 'Cubic.easeOut', onComplete: finish });
  } catch (_) { /* perde yoksa sahne zaten açık */ }
}

/**
 * Sahneyi perdeyle kapat, ardından `key` sahnesini başlat (250 ms; Hareketi azalt açıksa anlık).
 * @returns {boolean} geçiş başlatıldıysa true (zaten geçiş varsa false)
 */
export function fadeTo(scene, key, data, ms = CURTAIN_MS) {
  if (scene._leaving) return false;
  scene._leaving = true;
  if (scene.input) scene.input.enabled = false;
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    scene.scene.start(key, data);
  };
  if (runtime.reduceMotion) { go(); return true; }
  try {
    const { top, bottom, half } = makeShutters(scene, false);
    if (scene.tweens && typeof scene.tweens.add === 'function') {
      scene.tweens.add({ targets: top, y: 0, duration: ms, ease: 'Cubic.easeIn' });
      scene.tweens.add({ targets: bottom, y: half, duration: ms, ease: 'Cubic.easeIn', onComplete: go });
    }
  } catch (_) { /* yedek aşağıda */ }
  if (scene.time && typeof scene.time.delayedCall === 'function') scene.time.delayedCall(ms + 150, go);
  else go();
  return true;
}

// ---------------------------------------------------------------------
// GİRİŞ GEÇİŞİ (Revizyon 36): "çelik kapak" - düz solma yerine, giriş yapınca menüye efektli geçiş
// ---------------------------------------------------------------------
export const SHUTTER_CLOSE_MS = 260;
export const SHUTTER_OPEN_MS = 380;
const SHUTTER_FILL = 0x0d100b;
const SHUTTER_EDGE = 0x6b7280;
const SHUTTER_DEPTH = 1000;

function makeShutters(scene, closed) {
  const W = scene.scale.width;
  const H = scene.scale.height;
  const half = Math.ceil(H / 2);
  const mk = (y) => {
    const r = scene.add.rectangle(0, y, W, half, SHUTTER_FILL, 1).setOrigin(0, 0).setDepth(SHUTTER_DEPTH);
    r.setStrokeStyle(3, SHUTTER_EDGE, 1);
    return r;
  };
  const top = mk(closed ? 0 : -half);
  const bottom = mk(closed ? half : H);
  scene._shutters = [top, bottom];
  return { top, bottom, W, H, half };
}

/**
 * Sahneyi çelik kapaklarla kapatıp `key` sahnesini { ...data, entry: true } ile başlatır.
 * Kalite / "Hareketi azalt" ayarıyla kısalır; kamera olayı ya da tween gelmezse zamanlayıcı yedeği geçişi tamamlar.
 * @returns {boolean} geçiş başlatıldıysa true
 */
export function shutterTo(scene, key, data) {
  if (scene._leaving) return false;
  scene._leaving = true;
  if (scene.input) scene.input.enabled = false;
  const payload = { ...(data || {}), entry: true };
  const ms = dur(SHUTTER_CLOSE_MS);
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    scene.scene.start(key, payload);
  };
  try {
    const { top, bottom, half } = makeShutters(scene, false);
    if (scene.tweens && typeof scene.tweens.add === 'function') {
      scene.tweens.add({ targets: top, y: 0, duration: ms, ease: 'Cubic.easeIn' });
      scene.tweens.add({ targets: bottom, y: half, duration: ms, ease: 'Cubic.easeIn', onComplete: go });
    }
  } catch (_) { /* yedek aşağıda */ }
  if (scene.time && typeof scene.time.delayedCall === 'function') scene.time.delayedCall(ms + 150, go);
  else go();
  return true;
}

/** Kapalı kapaklı sahne açılışı: kapaklar ayrılır, kamera 1,06 -> 1 yerine oturur. */
export function openShutters(scene) {
  armScene(scene);
  if (!scene || !scene.add || !scene.tweens || typeof scene.tweens.add !== 'function') return false;
  const ms = dur(SHUTTER_OPEN_MS);
  const { top, bottom, H, half } = makeShutters(scene, true);
  const finish = () => {
    for (const r of scene._shutters || []) if (r && r.destroy) r.destroy();
    scene._shutters = null;
  };
  scene.tweens.add({ targets: top, y: -half, duration: ms, delay: dur(70), ease: 'Cubic.easeOut' });
  scene.tweens.add({ targets: bottom, y: H, duration: ms, delay: dur(70), ease: 'Cubic.easeOut', onComplete: finish });
  const cam = scene.cameras && scene.cameras.main;
  if (cam && typeof cam.setZoom === 'function') {
    cam.setZoom(1.06);
    scene.tweens.add({ targets: cam, zoom: 1, duration: ms + 140, ease: 'Cubic.easeOut' });
  }
  return true;
}
