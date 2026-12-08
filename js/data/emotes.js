// =====================================================================
// VANTAGE: World PvP - js/data/emotes.js
// ASKERİ İŞARET (emote) kataloğu. Phaser'dan ve DOM'dan bağımsızdır:
// istemci de sunucu da aynı dosyayı kullanır.
//
//   - 4 ÜCRETSİZ işaret: Kılıç (Saldırı), Kalkan (Savunma), Bayrak (Fetih),
//     Yürüyüş (Genişleme). Herkesin envanterinde başlangıçtan vardır.
//   - 5 MAĞAZA işareti (Jeton): Kuru Kafa, Radyasyon, Barut Fıçısı, Ateşli Kılıç, Kartal.
//   - Fiyatlar kozmetik fiyat merdiveninden (STORE_CONFIG.cosmeticPrices) gelir,
//     ayrı bir fiyat tablosu yoktur.
//   - Bekleme süresi (8 sn) SUNUCUDA uygulanır; EMOTE_COOLDOWN_MS istemcide sadece
//     düğmenin geri sayımını göstermek içindir.
// =====================================================================
import { STORE_CONFIG } from '../config.js';

/** Bir işaret gönderildikten sonra aynı oyuncunun yeni işaret göndermesi için bekleme (oyun ms). */
export const EMOTE_COOLDOWN_MS = 8000;
/** İşaretin haritada görünme süresi (son 600 ms'si yumuşak sönme). */
export const EMOTE_SHOW_MS = 3000;
export const EMOTE_FADE_MS = 700;
export const EMOTE_POP_MS = 160;

/**
 * icon  : Icons.js kimliği (tek renkli vektör)
 * color : mat vurgu rengi (plaka çerçevesi + ikon); parlak / doygun renk kullanılmaz
 * free  : true ise hesap sahipliği gerekmez
 * rarity: fiyatı belirler (common 60, rare 120, epic 450)
 */
export const EMOTES = Object.freeze([
  Object.freeze({ id: 'em_sword',  name: 'Kılıç',        meaning: 'Saldırı',    free: true,  rarity: 'free',   icon: 'em_sword',       color: 0xb23a34 }),
  Object.freeze({ id: 'em_shield', name: 'Kalkan',       meaning: 'Savunma',    free: true,  rarity: 'free',   icon: 'em_shield',      color: 0x5f8aa8 }),
  Object.freeze({ id: 'em_flag',   name: 'Bayrak',       meaning: 'Fetih',      free: true,  rarity: 'free',   icon: 'em_flag',        color: 0xc28b35 }),
  Object.freeze({ id: 'em_march',  name: 'Yürüyüş',      meaning: 'Genişleme',  free: true,  rarity: 'free',   icon: 'em_march',       color: 0x8a9a45 }),
  Object.freeze({ id: 'em_keg',    name: 'Barut Fıçısı', meaning: 'Tehlike',    free: false, rarity: 'common', icon: 'em_keg',         color: 0xa7794a }),
  Object.freeze({ id: 'em_skull',  name: 'Kuru Kafa',    meaning: 'Gözdağı',    free: false, rarity: 'rare',   icon: 'em_skull',       color: 0xd1d5db }),
  Object.freeze({ id: 'em_radiation', name: 'Radyasyon', meaning: 'Nükleer Tehdit', free: false, rarity: 'rare', icon: 'em_radiation', color: 0xc9b04a }),
  Object.freeze({ id: 'em_flame_sword', name: 'Ateşli Kılıç', meaning: 'Topyekün Saldırı', free: false, rarity: 'epic', icon: 'em_flame_sword', color: 0xc2602f }),
  Object.freeze({ id: 'em_eagle',  name: 'Kartal',       meaning: 'Hâkimiyet',  free: false, rarity: 'epic',   icon: 'em_eagle',       color: 0xc28b35 }),
]);

export const EMOTE_IDS = Object.freeze(EMOTES.map((e) => e.id));
export const FREE_EMOTE_IDS = Object.freeze(EMOTES.filter((e) => e.free).map((e) => e.id));
export const STORE_EMOTES = Object.freeze(EMOTES.filter((e) => !e.free));

const BY_ID = new Map(EMOTES.map((e) => [e.id, e]));

export function getEmote(id) {
  return BY_ID.get(id) || null;
}

/** Jeton fiyatı. Ücretsiz işaret: 0. Bilinmeyen kimlik: null. */
export function emotePrice(id) {
  const e = BY_ID.get(id);
  if (!e) return null;
  if (e.free) return 0;
  return STORE_CONFIG.cosmeticPrices[e.rarity] ?? null;
}

/** Geçerli bir ücretsiz işaret mi? */
export function isFreeEmote(id) {
  const e = BY_ID.get(id);
  return !!(e && e.free);
}

/**
 * Bu hesap işareti kullanabilir mi? `owned` = hesabın satın aldığı kimlikler (dizi veya Set).
 * Ücretsizler her zaman kullanılabilir; misafirler (owned boş) sadece ücretsizleri kullanır.
 */
export function canUseEmote(id, owned) {
  const e = BY_ID.get(id);
  if (!e) return false;
  if (e.free) return true;
  if (!owned) return false;
  return Array.isArray(owned) ? owned.includes(id) : typeof owned.has === 'function' ? owned.has(id) : false;
}

/** Sunucu / istemci ortak doğrulama: kimlik bilinen bir işaret mi (string, uzunluk sınırlı)? */
export function sanitizeEmoteId(id) {
  if (typeof id !== 'string' || id.length > 32) return null;
  return BY_ID.has(id) ? id : null;
}

/** Hesaptan gelen sahiplik dizisini temizler: sadece bilinen, ücretli işaretler, tekrarsız. */
export function cleanOwnedEmotes(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const id of list) {
    const e = BY_ID.get(id);
    if (e && !e.free && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Kalan bekleme süresi (ms). readyAt = bir sonraki izinli oyun zamanı. */
export function emoteLeftMs(readyAt, now) {
  return Math.max(0, Math.ceil((Number(readyAt) || 0) - now));
}

/**
 * Gösterim eğrisi: yaş (ms) -> { alpha, scale } ; yaş >= EMOTE_SHOW_MS ise null (bitti).
 * Giriş: kısa büyüyerek belirme; son EMOTE_FADE_MS içinde yumuşak sönme.
 */
export function emoteLook(ageMs) {
  if (!(ageMs >= 0) || ageMs >= EMOTE_SHOW_MS) return null;
  let alpha = 1;
  let scale = 1;
  if (ageMs < EMOTE_POP_MS) {
    const t = ageMs / EMOTE_POP_MS;
    alpha = t;
    scale = 0.6 + 0.4 * t; // 0.6 -> 1.0 (süreksiz sıçrama yok)
  } else if (ageMs > EMOTE_SHOW_MS - EMOTE_FADE_MS) {
    const t = (EMOTE_SHOW_MS - ageMs) / EMOTE_FADE_MS; // 1 -> 0
    const s = t * t * (3 - 2 * t); // smoothstep: yumuşak sönme
    alpha = s;
    scale = 0.9 + 0.1 * s;
  }
  return { alpha, scale };
}
