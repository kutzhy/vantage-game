// =====================================================================
// VANTAGE: World PvP - js/ui/UiRuntime.js
// Çalışma anı görsel ayarları (Revizyon 35). GameSettings servisi (js/systems/GameSettings.js) her değişiklikte
// bu tek nesneyi günceller; Widgets / Theme / Effects / MapRenderer / Transitions / GameScene yalnızca OKUR.
//
// Varsayılan = ayar servisi YOKKEN (testler, ilk açılış) davranış: en yüksek kalite, ölçek 1, Phaser'ın kendi çözünürlüğü.
// Böylece servis kurulmadan hiçbir görsel değişmez.
// =====================================================================
import { QUALITY_PROFILES } from '../data/settings.js';

export const runtime = {
  level: 'high',
  profile: QUALITY_PROFILES.high,
  textRes: null,          // null = Widgets.RES (Phaser'ın varsayılanı)
  textScale: 1,
  hudScale: 1,
  reduceMotion: false,
  powerMode: 'balanced', // Revizyon 52: 'performance' | 'balanced' | 'saver'
  batterySaver: false,   // = powerMode === 'saver' (eski okuyucular)
  dataSaver: false,
  colorblind: 'off',
  fps: 60,
  confirmBigAttack: false,
  bigAttackAt: 75,
  bigSpend: 500,
  defaultAttack: 25,
};

/** Servis çağırır: etkin değerler (resolveEffective) + ham ayarlar. */
export function applyRuntime(eff, settings) {
  runtime.level = eff.level;
  runtime.profile = eff.profile;
  runtime.textRes = eff.profile.textRes;
  runtime.textScale = eff.textScale;
  runtime.hudScale = eff.hudScale;
  runtime.reduceMotion = eff.reduceMotion;
  runtime.powerMode = eff.powerMode || (eff.batterySaver ? 'saver' : 'balanced');
  runtime.batterySaver = eff.batterySaver;
  runtime.dataSaver = eff.dataSaver;
  runtime.fps = eff.fps;
  if (settings) {
    runtime.colorblind = settings.colorblind;
    runtime.confirmBigAttack = !!settings.confirmBigAttack;
    runtime.bigAttackAt = settings.bigAttackAt;
    runtime.bigSpend = settings.bigSpend;
    runtime.defaultAttack = settings.defaultAttack;
  }
}

/** Testler / sıfırlama: varsayılana dön. */
export function resetRuntime() {
  runtime.level = 'high';
  runtime.profile = QUALITY_PROFILES.high;
  runtime.textRes = null;
  runtime.textScale = 1;
  runtime.hudScale = 1;
  runtime.reduceMotion = false;
  runtime.powerMode = 'balanced';
  runtime.batterySaver = false;
  runtime.dataSaver = false;
  runtime.colorblind = 'off';
  runtime.fps = 60;
  runtime.confirmBigAttack = false;
  runtime.bigAttackAt = 75;
  runtime.bigSpend = 500;
  runtime.defaultAttack = 25;
}

/**
 * Alev çerçevesi sıklığı (Revizyon 35): kalite tablosundaki flameMs aralığına göre kare atlatır.
 * Hareketi azalt / Pil tasarrufu: alev DURAĞAN çizilir (zaman 0) ve en çok 500 ms'de bir yenilenir.
 * @param {object} holder aralığı saklayacak nesne (sahne / HUD)
 * @returns {number|null} çizim için zaman değeri; null = bu karede çizme
 */
export function flameTick(holder, now) {
  const calm = runtime.reduceMotion || runtime.batterySaver;
  const ms = calm ? 500 : runtime.profile.flameMs;
  const last = holder._flameAt === undefined ? -1e9 : holder._flameAt;
  if (ms && now - last < ms) return null;
  holder._flameAt = now;
  return calm ? 0 : now;
}

/**
 * Mağaza / Envanter canlı önizlemeleri (animasyonlu çerçeve, rozet, efekt) için kare seyreltme: Yüksek her kare, Orta ~30 fps,
 * Düşük ~15 fps; Hareketi azalt / Pil tasarrufu ~8 fps. false dönerse bu karede önizleme yeniden çizilmez (son çizim kalır).
 */
export function previewTick(holder, now) {
  const calm = runtime.reduceMotion || runtime.batterySaver;
  const fx = runtime.profile.previewFx;
  const ms = calm ? 120 : fx >= 1 ? 0 : fx >= 0.7 ? 33 : 66;
  const last = holder._previewAt === undefined ? -1e9 : holder._previewAt;
  if (ms && now - last < ms) return false;
  holder._previewAt = now;
  return true;
}

/** Menü arka planı yavaş kayması: yalnızca Yüksek kalitede ve hareket azaltılmamışken. */
export function backdropMoves() {
  return !!runtime.profile.backdropAnim && !runtime.reduceMotion && !runtime.batterySaver;
}

/** Köpük nabzı: 0 = statik, aksi halde en sık bu aralıkla (ms) güncellenir. */
export function foamIntervalMs() {
  return runtime.profile.foamPulseMs;
}
