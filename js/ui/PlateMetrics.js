// =====================================================================
// VANTAGE: World PvP - js/ui/PlateMetrics.js
// İsim plakası ölçüleri (saf fonksiyonlar; Phaser / DOM yok, testlerde doğrudan çağrılır).
//   plateScreenScale : zoom'a TERS orantılı ekran ölçeği (yakınlaştıkça plaka küçülür)
//   plateFade        : zoom çok yakınken plakayı yarı saydam yapan çarpan
//   shortRankLabel   : rütbe adının kısa kısaltması (yalnızca plakada)
//   shortName        : "Komutan" / "Kmdr." -> "Kmd."; uzun adları sınırlar
// =====================================================================

/** Ekranda plakanın kaplayacağı ölçek: [zoom, ölçek]. Aradaki değerler log(zoom) üzerinden doğrusal. */
export const PLATE_SCALE_CURVE = Object.freeze([
  Object.freeze([0.15, 1.0]),
  Object.freeze([0.5, 0.92]),
  Object.freeze([1, 0.78]),
  Object.freeze([2, 0.62]),
  Object.freeze([4, 0.5]),
  Object.freeze([6, 0.44]),
]);

export const PLATE_RULES = Object.freeze({
  compactBelowWidth: 900,   // bundan dar ekranlar (telefon) için taban küçülür
  compactFactor: 0.88,
  maxWorldScale: 2.4,       // çok uzaklaşınca dünya ölçeği bunu aşmaz
  fadeStartZoom: 2,         // bu zoom'dan itibaren plaka şeffaflaşmaya başlar
  fadeFullZoom: 5,          // bu zoom'da şeffaflık tamamlanır
  fadeOthers: 0.65,         // rakip plakaların en düşük çarpanı
  fadeMine: 0.8,            // kendi plakanın en düşük çarpanı (her zaman okunur kalsın)
  maxNameChars: 12,         // plakada görünen en uzun ad
});

/** Zoom'a göre plakanın EKRAN ölçeği (1 = ham yazı boyutu). Zoom büyüdükçe küçülür. */
export function plateScreenScale(zoom, viewWidth = 1280) {
  const z = Math.max(PLATE_SCALE_CURVE[0][0], Math.min(PLATE_SCALE_CURVE[PLATE_SCALE_CURVE.length - 1][0], zoom || 1));
  let s = PLATE_SCALE_CURVE[PLATE_SCALE_CURVE.length - 1][1];
  for (let i = 1; i < PLATE_SCALE_CURVE.length; i++) {
    const [z1, s1] = PLATE_SCALE_CURVE[i];
    if (z <= z1) {
      const [z0, s0] = PLATE_SCALE_CURVE[i - 1];
      const t = (Math.log(z) - Math.log(z0)) / (Math.log(z1) - Math.log(z0));
      s = s0 + (s1 - s0) * t;
      break;
    }
  }
  return viewWidth < PLATE_RULES.compactBelowWidth ? s * PLATE_RULES.compactFactor : s;
}

/** Plakayı dünya katmanına koyarken kullanılacak ölçek (kamera zoom'u çarpılınca ekran ölçeğini verir). */
export function plateWorldScale(zoom, viewWidth = 1280) {
  const z = Math.max(0.01, zoom || 1);
  return Math.min(PLATE_RULES.maxWorldScale, plateScreenScale(z, viewWidth) / z);
}

/** Zoom çok yakınken şeffaflık çarpanı (1 = opak). */
export function plateFade(zoom, mine = false) {
  const { fadeStartZoom: a, fadeFullZoom: b, fadeOthers, fadeMine } = PLATE_RULES;
  const floor = mine ? fadeMine : fadeOthers;
  if (!(zoom > a)) return 1;
  if (zoom >= b) return floor;
  const t = (zoom - a) / (b - a);
  return 1 - (1 - floor) * t;
}

/** Plakada kullanılan kısa rütbe adları (16 askeri rütbe). Diğer ekranlarda tam ad kalır. */
export const RANK_SHORT = Object.freeze({
  'Er': 'Er',
  'Onbaşı': 'Onb.',
  'Çavuş': 'Çvş.',
  'Başçavuş': 'Bçvş.',
  'Asteğmen': 'Astğm.',
  'Teğmen': 'Tğm.',
  'Üsteğmen': 'Üstğm.',
  'Yüzbaşı': 'Yzb.',
  'Binbaşı': 'Bnb.',
  'Yarbay': 'Ybay',
  'Albay': 'Alb.',
  'Tuğgeneral': 'Tğgen.',
  'Tümgeneral': 'Tmgen.',
  'Korgeneral': 'Kgen.',
  'Orgeneral': 'Orgen.',
  'Mareşal': 'Mar.',
});

/**
 * "Albay" -> "Alb."; dereceli lig "Albay II" -> "Alb. II". Tabloda olmayan metin olduğu gibi döner.
 */
export function shortRankLabel(label) {
  const s = String(label || '').trim();
  if (!s) return '';
  if (RANK_SHORT[s]) return RANK_SHORT[s];
  const m = /^(\S+)\s+(I{1,3})$/.exec(s);
  if (m && RANK_SHORT[m[1]]) return `${RANK_SHORT[m[1]]} ${m[2]}`;
  return s;
}

/**
 * Plaka adı: "Komutan" / "Kmdr." / "Kıdr." öneki "Kmd." olur ("Komutan" -> "Kmd.", "Kmdr. Volkov" -> "Kmd. Volkov"),
 * en çok maxChars karakter (kesilirse sonuna nokta).
 */
export function shortName(name, maxChars = PLATE_RULES.maxNameChars) {
  let s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  s = s.replace(/^(komutan|kmdr\.?|kıdr\.?|kmd\.?)(?=\s|$)/i, 'Kmd.');
  const chars = Array.from(s);
  if (chars.length <= maxChars) return s;
  return chars.slice(0, Math.max(1, maxChars - 1)).join('').trimEnd() + '.';
}
