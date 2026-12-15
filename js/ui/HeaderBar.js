// =====================================================================
// VANTAGE: World PvP - js/ui/HeaderBar.js
// Revizyon 35 / Aşama D4: ORTAK ÜST ŞERİT + BÖLÜM RENK SİSTEMİ.
//
//   Her bölümün (mağaza, envanter, görevler, sezon, ranked, liderlik, profil, ayarlar) tek bir mat vurgu rengi vardır.
//   Renk üç yerde görünür ve oyuncuya "neredeyim" bilgisini verir:
//     1) ana menüdeki bölüm düğmesinin dolgusu (deep),
//     2) bölüm ekranının üst şeridindeki ince renk bandı (accent) ve plaka vurgusu,
//     3) başlığın tonu (soft).
//   Üst şerit (opak panel + GERİ + başlık + renk bandı) yedi ekranda AYNI koddan gelir: boyut / konum tek yerde tanımlıdır
//   (GERİ 84x36 @ (8,7), başlık @ (104,8), alt başlık @ (104,32)); dokunma hedefi >= 36 px.
//   Renkler mat ve sönüktür (neon yok). Her tonun panel (0x141517) üstünde okunurluğu t68 / t69 ile denetlenir.
// =====================================================================
import { THEME, THEME_CSS } from './Theme.js';
import { PAL, plate } from './Plates.js';
import { COLORS, rect, button, title as title_ } from './Widgets.js';
import { fadeTo } from '../utils/Transitions.js';

export const HEADER_BAND_H = 4;   // renk bandı yüksekliği
export const HEADER_BACK = Object.freeze({ x: 8, y: 7, w: 84, h: 36 });
export const HEADER_TITLE = Object.freeze({ x: 104, y: 8 });
export const HEADER_SUB_Y = 32;

/**
 * Bölüm renkleri. accent: bant / çizgi, soft: başlık metni (panelde >= 4.5:1), deep: ana menü düğmesi dolgusu.
 * Her bölümün rengi ayrıdır (aynı iki bölüm aynı rengi paylaşmaz; t69 doğrular).
 */
export const SECTIONS = Object.freeze({
  store:       Object.freeze({ id: 'store',       label: 'MAĞAZA',   accent: THEME.gold,        soft: THEME_CSS.goldSoft,  deep: 0x5a4416 }),
  inventory:   Object.freeze({ id: 'inventory',   label: 'CEPHANELİK', accent: THEME.green,       soft: THEME_CSS.greenSoft, deep: THEME.greenDeep }),
  quests:      Object.freeze({ id: 'quests',      label: 'GÖREVLER', accent: THEME.orange,      soft: '#e0a46a',           deep: 0x5e3515 }),
  season:      Object.freeze({ id: 'season',      label: 'SAVAŞ PASI', accent: THEME.ice,         soft: THEME_CSS.iceSoft,   deep: THEME.iceDeep }),
  ranked:      Object.freeze({ id: 'ranked',      label: 'DERECELİ', accent: THEME.violet,      soft: '#b5a7cf',           deep: THEME.violetDeep }),
  leaderboard: Object.freeze({ id: 'leaderboard', label: 'SIRALAMA', accent: THEME.medalSilver, soft: '#c7ccd4',           deep: 0x464c56 }),
  social:      Object.freeze({ id: 'social',      label: 'SOSYAL',   accent: 0x4a8c88,          soft: '#8fc4bf',           deep: 0x1f4240 }),
  profile:     Object.freeze({ id: 'profile',     label: 'PROFİL',   accent: THEME.red,         soft: THEME_CSS.redSoft,   deep: THEME.redDeep }),
  settings:    Object.freeze({ id: 'settings',    label: 'AYARLAR',  accent: THEME.steel,       soft: THEME_CSS.textSoft,  deep: THEME.btn }),
});

export function sectionOf(id) { return SECTIONS[id] || SECTIONS.settings; }

/**
 * Üst şeridi kurar ve sahneye yazar: scene.headBg, scene.headBand, scene.backBtn, scene.title, scene.headSection.
 * @param {Phaser.Scene} scene
 * @param {{section:string, title:string, height:number, onBack?:Function}} o
 */
export function buildHeaderBar(scene, { section, title, height, onBack }) {
  const sec = sectionOf(section);
  scene.headSection = sec;
  scene.headBg = rect(scene, 0, 0, scene.w, height, COLORS.panel, 1, 20);
  plate(scene, scene.headBg, { style: 'panel', accent: sec.accent });
  scene.headBg.setInteractive(); // dokunuşu içeriğe geçirme
  scene.headBand = rect(scene, 0, 0, scene.w, HEADER_BAND_H, sec.accent, 1, 21);
  scene.backBtn = button(scene, 'GERİ', HEADER_BACK.w, HEADER_BACK.h, onBack || (() => fadeTo(scene, 'MenuScene')), {
    depth: 22, size: 14, audio: scene.audio,
  });
  scene.title = title_(scene, 0, 0, title, 20, sec.soft, 22);
  return scene;
}

/** Boyut / konum: ekran genişliği veya şerit yüksekliği değişince çağrılır. */
export function layoutHeaderBar(scene, height) {
  scene.headBg.setSize(scene.w, height);
  if (scene.headBg.input && scene.headBg.input.hitArea && scene.headBg.input.hitArea.setSize) scene.headBg.input.hitArea.setSize(scene.w, height);
  if (scene.headBand) scene.headBand.setSize(scene.w, HEADER_BAND_H);
  scene.backBtn.setPos(HEADER_BACK.x, HEADER_BACK.y);
  scene.title.setPosition(HEADER_TITLE.x, HEADER_TITLE.y);
}

/** Yalnızca renk bandı (Ayarlar gibi şeridi kendine özgü olan ekranlar için). */
export function addHeaderBand(scene, section) {
  const sec = sectionOf(section);
  scene.headSection = sec;
  scene.headBand = rect(scene, 0, 0, scene.w, HEADER_BAND_H, sec.accent, 1, 21);
  return scene.headBand;
}

export { PAL };
