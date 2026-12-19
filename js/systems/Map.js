// =====================================================================
// VANTAGE: World PvP - js/systems/Map.js
// Gerçek dünya haritası (600x240), karo sahipliği, binalar, komşuluk,
// stratejik boğazlar ve deniz havzaları.
//
// Sunucu yetkilidir: harita durumu (owner/building) sadece sunucuda
// değiştirilir; istemci bu sınıfı yalnızca görsel önizleme için kullanır.
// Harita deterministiktir: istemci ve sunucu aynı araziyi üretir.
// =====================================================================
import { BUILDINGS, GAME_RULES, LOBBY, PASSIVE_TRIBES, footprintOffset } from '../config.js';

// ---------------------------------------------------------------------
// SABİTLER
// ---------------------------------------------------------------------
// Revizyon E (Harita B): 600x240 (eskiden 380x150). 1 karo ~0,6 derece boylam, ~0,59 derece enlem. Karo sayısı 144.000 (Uint16 sınırı 65.534'ü aşar:
// binanın kök dizisi Uint32, sunucu chunk numarası Uint16).
export const MAP_WIDTH = 600;
export const MAP_HEIGHT = 240;
export const MAP_SIZE = MAP_WIDTH * MAP_HEIGHT;
const SPAWN_SAMPLES = 24; // Revizyon 45: başlangıç seçiminde her adım için çekilen aday sayısı

// Projeksiyon: eşdikdörtgen (Revizyon E: 600x240 haritada 1 karo ~ 0,6 derece boylam, ~0,59 derece enlem).
const LON_MIN = -180;
const LAT_TOP = 83;
const LAT_BOTTOM = -58;

export const TERRAIN = Object.freeze({ WATER: 0, PLAIN: 1, HIGHLAND: 2, STRAIT: 3 });

// Hız çarpanları: Ova %100, Highland %50, Boğaz geçidi %100.
export const TERRAIN_SPEED = Object.freeze([0, 1.0, 0.5, 1.0]);

// Sahip ID şeması (Uint8Array ile 0..255 desteklenir):
//   0            = sahipsiz
//   1..60        = oyuncu / AI Komutan slotları (slot + 1)
//   61..100      = 40 pasif AI kabilesi
export const OWNER = Object.freeze({
  NONE: 0,
  FIRST_PLAYER: 1,
  LAST_PLAYER: LOBBY.maxPlayers,
  FIRST_TRIBE: LOBBY.maxPlayers + 1,
  LAST_TRIBE: LOBBY.maxPlayers + PASSIVE_TRIBES.count,
});
export const OWNER_ARRAY_SIZE = 256;

export const ownerIdForSlot = (slot) => slot + 1;
export const ownerIdForTribe = (tribeIndex) => OWNER.FIRST_TRIBE + tribeIndex;
export const isPlayerOwner = (o) => o >= OWNER.FIRST_PLAYER && o <= OWNER.LAST_PLAYER;
export const isTribeOwner = (o) => o >= OWNER.FIRST_TRIBE && o <= OWNER.LAST_TRIBE;

// Bina kodları: config.js'teki sıraya göre 1..6 (0 = bina yok)
export const BUILDING_IDS = Object.freeze(Object.keys(BUILDINGS));
export const BUILDING_CODE = Object.freeze(
  Object.fromEntries(BUILDING_IDS.map((id, i) => [id, i + 1]))
);
export const BUILDING_ID_BY_CODE = Object.freeze(['NONE', ...BUILDING_IDS]);
const BUILDING_SLOTS = BUILDING_IDS.length + 1;

// Ağ / kayıt biçimi (Revizyon 27): bina değeri = kod | ((yığın sayısı - 1) << 3).
// Tek bina (sayı 1) == düz kod. Seviye sistemi kaldırıldı: eski "seviye" bitleri artık YIĞIN SAYISI olarak okunur
// (eski yedek / paket bozulmaz, yalnızca yığın sayısı olarak yorumlanır). Bina kodu 3 bite sığmalıdır (en fazla 7 tür).
// Yığın sayısı için KURAL OLARAK üst sınır YOKTUR (sayaçlar 32 bit; fiyat merdiveni çok daha önce, ~2.000. binada Sonsuz olur).
const CODE_BITS = 3;
const CODE_MASK = (1 << CODE_BITS) - 1;
// Ağ değeri: kod (3 bit) | ((yığın sayısı-1) << 3, 21 bit) | (inşa halindeki bina sayısı << 24, en çok 255).
// İnşa sistemi (Revizyon 29): `pending` = yığındaki henüz BİTMEMİŞ (iskele) bina sayısı; eski değerlerde 0 = hepsi bitmiş.
const COUNT_BITS = 21;
const COUNT_MASK = (1 << COUNT_BITS) - 1;
const PENDING_SHIFT = CODE_BITS + COUNT_BITS; // 24
export const packBuilding = (code, count = 1, pending = 0) => {
  const c = Math.min(COUNT_MASK + 1, Math.max(1, Math.floor(count) || 1));
  const p = Math.min(c, Math.min(255, Math.max(0, Math.floor(pending) || 0)));
  return code | ((c - 1) << CODE_BITS) | (p << PENDING_SHIFT);
};
export const unpackCode = (packed) => packed & CODE_MASK;
export const unpackCount = (packed) => ((packed >> CODE_BITS) & COUNT_MASK) + 1;
export const unpackPending = (packed) => (packed >>> PENDING_SHIFT) & 0xff;

// Bina boyutları (NxN karo): config.js -> BUILDINGS[id].size
export const BUILDING_SIZE = Object.freeze(
  Object.fromEntries(BUILDING_IDS.map((id) => [id, BUILDINGS[id].size || 1]))
);
export const BUILDING_SIZE_BY_CODE = Object.freeze([0, ...BUILDING_IDS.map((id) => BUILDINGS[id].size || 1)]);

// 5 Stratejik Boğaz. Boğaz karoları (3x3) geçilebilir kara köprüsü olur
// ve sahibine ekstra Altın / Asker bonusu verir. Gemiler boğazdan geçebilir.
export const STRAITS = Object.freeze([
  Object.freeze({ id: 'GIBRALTAR', name: 'Cebelitarık Boğazı', lon: -5.6, lat: 35.95 }),
  Object.freeze({ id: 'BOSPHORUS', name: 'İstanbul Boğazı', lon: 29.0, lat: 41.1 }),
  Object.freeze({ id: 'SUEZ', name: 'Süveyş Kanalı', lon: 32.5, lat: 30.5 }),
  Object.freeze({ id: 'HORMUZ', name: 'Hürmüz Boğazı', lon: 56.4, lat: 26.5 }),
  Object.freeze({ id: 'MALACCA', name: 'Malakka Boğazı', lon: 101.5, lat: 2.5 }),
]);

// Bir boğazın TÜM karoları kontrol edilirse tam bonus; kısmi kontrol orantılı.
export const STRAIT_BONUS = Object.freeze({
  goldMultiplier: 0.10,   // boğaz başına +%10 Altın geliri
  troopMultiplier: 0.10,  // boğaz başına +%10 Asker üretimi
});

// ---------------------------------------------------------------------
// YARDIMCI: deterministik rastgele sayı üreteci
// ---------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------
// COĞRAFİ VERİ (boylam, enlem) - kaba kıta/ada konturları
// ---------------------------------------------------------------------
const LAND_POLYGONS = [
  // Kuzey Amerika (Orta Amerika dahil)
  [[-168,65],[-163,69],[-156,71],[-141,70],[-128,70],[-115,69],[-105,68],[-95,71],[-90,69],[-82,68],[-80,64],[-72,63],[-65,60],[-61,56],[-56,52],[-59,48],[-65,46],[-67,44.5],[-70,42],[-74,40],[-76,35],[-81,31],[-80,26],[-82,25.5],[-83,29.5],[-89,30],[-94,29.5],[-97,26],[-97.5,22],[-95,18.5],[-91,18.5],[-90,21],[-87,21.5],[-88,16],[-84,15.5],[-83,11],[-80,9.5],[-77.5,8.2],[-79.5,7.5],[-82,8],[-85.5,10],[-87.5,13],[-92,14.5],[-96,15.8],[-101,17.5],[-105.5,20],[-105.5,23],[-109,25.5],[-110,23],[-112,25],[-114.5,28],[-117,32.5],[-120.5,34.5],[-124,40],[-124,46],[-124.5,48.5],[-128,51],[-133,55],[-139,59.5],[-146,61],[-152,59],[-158,56.5],[-163,55],[-158,58.5],[-162,60],[-165,62]],
  // Panama köprüsü
  [[-85,11],[-80,10.5],[-76,9],[-76,7.5],[-80,6.8],[-84,8.5]],
  // Güney Amerika
  [[-77.5,8.2],[-75,11],[-72,12],[-68,10.5],[-62,10.5],[-60,8],[-57,6],[-52,5],[-50,1],[-48,-1],[-44,-2.5],[-39,-3.5],[-35,-5.5],[-35,-9],[-38,-13],[-39,-18],[-41,-22],[-45,-23.5],[-48.5,-26],[-49,-29],[-52,-33],[-54,-34.5],[-57,-35],[-58,-38],[-62,-39],[-65,-41],[-64,-45],[-67,-46],[-66,-48],[-69,-51.5],[-68,-54],[-71,-54.5],[-74,-52],[-75,-47],[-73.5,-42],[-73.5,-37],[-71.5,-32],[-71.5,-27],[-70.5,-18],[-76,-14],[-79,-8],[-81,-5],[-80,-2],[-80,1],[-78,3],[-77.5,6]],
  // Grönland
  [[-73,78],[-60,82.5],[-30,82.5],[-20,80],[-20,72],[-30,68],[-43,60],[-50,62],[-54,67],[-58,75]],
  // Baffin, Ellesmere, Victoria, Newfoundland, Küba, Hispaniola
  [[-90,73.5],[-78,73.5],[-68,70],[-62,66.5],[-65,62.5],[-72,64],[-78,64.5],[-74,68],[-86,70]],
  [[-90,80],[-72,82],[-62,82],[-75,78],[-85,77]],
  [[-118,72.5],[-105,73],[-100,70],[-110,68.5]],
  [[-59,47.6],[-55,47],[-53,47.5],[-53.5,50],[-56,51.6],[-58.5,49]],
  [[-85,22],[-80,23.2],[-74.2,20.2],[-77.8,19.8],[-81,22]],
  [[-74.2,19.8],[-68.5,18.6],[-71,17.8]],
  // Avrasya
  [[-9,37],[-9,39],[-9.5,41.5],[-9,43],[-5,43.6],[-1.8,43.4],[-1.2,46],[-4.5,48.3],[-1.5,49.7],[1.5,50.8],[4,51.8],[7,53.4],[8.5,54.5],[8.2,57.2],[7,58],[5.5,59],[5,61],[7,62.8],[10.5,64.5],[13,67],[15.5,68.8],[18.5,70],[23,71],[28,71],[31,70.2],[33,69.5],[36,69],[41,67.5],[44,68.2],[53,68.5],[59,69.2],[66,69.5],[69,73],[75,72.8],[80,73.5],[87,75.2],[95,76],[104,77.7],[112,76],[113,73.8],[120,73],[129,72.5],[140,72.5],[150,71.5],[160,70.3],[170,69.8],[180,69],[180,65.2],[178,64.5],[177,62.5],[170,60.2],[164,59.8],[162.5,57.5],[160,53],[156.8,51],[155.8,54],[155.8,57],[157,60],[161,61.8],[156,61.5],[150,59.5],[143,59],[138,56],[137.5,54.5],[140.5,53],[141.2,50.5],[140.5,48],[138,46],[135.5,43.5],[132,42.8],[130.2,42.2],[129.5,40.5],[127.5,39.5],[129.5,36],[129,35.2],[126.5,34.5],[126.5,36.8],[125,38],[124.5,39.8],[121.5,40.8],[122.2,39.2],[121.5,38.8],[119,39],[117.8,38.5],[118.8,37.2],[122.5,37],[122,36.5],[120.2,36],[121,34.5],[121.8,31.8],[122,30],[121.2,28.5],[120,26.5],[118.5,24.6],[116.5,22.8],[113.8,22.2],[111,21.5],[110.2,20.3],[108.5,21.8],[106.8,20.7],[105.8,19],[106.5,17.5],[108.5,15.5],[109.3,12.5],[107.5,10.5],[105,8.7],[104.7,10.2],[103,11.5],[102.3,12.3],[100.8,13.3],[100,12.5],[99.5,10.3],[100.3,8],[100.5,6.3],[102,6],[103.3,4.5],[103.8,2],[104.2,1.4],[103.5,1.3],[102,2.5],[101,3.3],[100.4,5.5],[98.8,8],[98.5,10.5],[98.8,13],[97.5,15.5],[97.5,17],[95.5,16.2],[94.5,17.8],[94,19.8],[92.2,21.2],[91,22.5],[89,21.8],[87,21.3],[86.5,19.8],[85,19],[82.5,17],[80.4,15.2],[80.2,12.8],[79.8,10.3],[79,9],[77.5,8],[76.3,9.8],[75,12.5],[74.2,15],[73.3,17.5],[72.8,19.8],[72.6,21.5],[70,20.8],[69,22.3],[68.5,23.8],[67,24.2],[66.5,25.4],[64,25.2],[61,25.2],[57.5,25.8],[56.4,27],[54.5,26.5],[52,27.5],[50.2,29.8],[48.8,30.2],[48,29.6],[48.5,28.5],[50,26.5],[50.8,25],[51.6,24.2],[52.5,24.2],[54.5,24.5],[56,26],[56.4,25],[56.5,24.2],[58,23.6],[59.8,22.5],[58.8,20.5],[57.3,19],[55.5,17.2],[52.8,16.2],[50,15.2],[48,14],[45,12.8],[43.5,12.7],[42.8,14.5],[42.8,16.5],[41.3,19],[39.5,21.8],[38,24],[36.5,26],[35,28.3],[34.8,29.6],[34.3,31.2],[34.9,32.7],[35.7,34.5],[36.2,36.7],[34.5,36.7],[32.5,36.2],[30.5,36.4],[29,36.6],[27.4,37],[26.5,38.4],[26.3,39.5],[26,40.6],[25.5,40.9],[24.3,40.9],[23.5,40.2],[22.8,40.5],[22.6,39.5],[23.5,38.3],[24,37.7],[23,36.5],[22.2,36.6],[21.5,37.2],[21.2,38.3],[20.5,39.3],[19.5,40.3],[19.5,41.8],[18.5,42.5],[16.2,43.5],[15.2,44.3],[14,45.2],[13.8,45.7],[12.4,45.3],[12.4,44.2],[13.6,43.5],[14.2,42],[15.8,41.8],[16.2,41],[18.5,40.2],[18.3,39.8],[16.6,39.6],[17.1,38.9],[16.1,38],[15.7,38.1],[16.2,39.3],[15.6,40],[14.8,40.7],[13.5,41.2],[12.3,41.8],[11,42.8],[10.2,43.9],[8.8,44.4],[7.5,43.8],[6,43.1],[4.5,43.4],[3.1,43.1],[3.2,41.9],[1,41],[0.2,40.2],[-0.3,39],[0.1,38.6],[-0.8,37.6],[-2,36.8],[-4,36.7],[-5.4,36.1],[-6.3,36.5],[-7.2,37.1]],
  // Çukotka (180. boylamın ötesi)
  [[-180,69],[-175,67.8],[-170,66.5],[-169.5,65.5],[-173,64.5],[-178,64.8],[-180,65.2]],
  // Afrika
  [[-17,21.5],[-16.5,19],[-17.2,15],[-16.5,12.5],[-14.5,10.5],[-13,8.5],[-11,6.8],[-8.5,4.5],[-4,5.1],[-1.5,4.7],[1.5,6],[4,6.4],[6.5,4.4],[8.7,4.4],[9.8,2.5],[9.3,0.5],[9.2,-1.5],[11,-3.8],[12.2,-5.8],[13.3,-9],[13.5,-12],[11.8,-16.8],[12.5,-18],[14.4,-22.5],[14.9,-26],[16.5,-28.8],[17.8,-32],[18.5,-34.2],[20,-34.8],[22.5,-34],[25.5,-34],[28,-32.8],[30.5,-30.8],[32.5,-28],[32.9,-26],[35.3,-23.5],[35.5,-20],[34.8,-19.5],[36.5,-18],[40.5,-15.2],[40.6,-11],[39.5,-8],[39.2,-6],[40.3,-2.5],[41.8,-0.5],[42.8,0],[44.5,1.5],[47,4.5],[49,6.5],[50.8,9.5],[51.2,11.8],[50,11.7],[46,10.7],[43.2,11.4],[43,12.3],[41.6,14],[40,15.7],[39,16.5],[38,18.3],[37.2,21],[36,23.5],[35,25],[34,27.5],[32.8,29.5],[32.5,30.2],[32.2,31.3],[30,31.2],[27,31.2],[25,31.8],[23,32.6],[21,32.8],[19.8,30.6],[18.5,30.4],[16.5,31.2],[15,32.3],[12.5,32.8],[11,33.6],[10.3,34.3],[10.8,36.8],[9,37.2],[6,36.9],[3,36.8],[0,35.9],[-2.5,35.2],[-5.2,35.8],[-6.5,34.2],[-8.8,33],[-9.8,31],[-10,29.5],[-12.5,28],[-14.5,26.2],[-16.5,23.5]],
  // Madagaskar
  [[44,-25],[47,-25],[50,-15.5],[49.5,-12.5],[47,-15],[44,-20]],
  // Britanya, İrlanda, İzlanda, Svalbard, Yeni Zemlya
  [[-5.5,50],[1.5,51],[1.7,52.8],[0,54],[-1.8,56],[-2,57.5],[-3,58.6],[-5,58.5],[-6,56.5],[-5,55],[-3,54],[-4.5,53],[-5,51.7]],
  [[-10,51.5],[-6,52],[-6,55],[-8,55.2],[-10,54]],
  [[-24,65.5],[-22,66.5],[-15,66.3],[-14,65],[-19,63.5],[-22.5,63.8]],
  [[10,77],[20,80.2],[28,79.5],[22,77]],
  [[52,71],[57,75],[68,77],[60,73.5],[55,70.8]],
  // Sicilya, Sardinya
  [[12.5,38],[15.5,38.2],[15,36.7]],
  [[8.2,41],[9.7,41],[9.5,39],[8.4,39]],
  // Japonya (Honshu, Kyushu, Hokkaido), Sahalin, Tayvan, Sri Lanka
  [[130.8,34],[135,33.5],[137,34.6],[140,35],[141,38],[141.5,41],[140,40.5],[139.8,38],[137,37],[135.5,35.7],[132,35.5],[131,34.5]],
  [[129.8,33.5],[131.5,33.8],[131.5,31.5],[130.2,31]],
  [[140,42],[142,42.5],[145.5,43.3],[143,45],[141.8,45.5],[140.2,43.3]],
  [[142,46],[143.5,49.5],[143,54],[142,53],[142.2,49]],
  [[120,22.5],[121.7,25],[121.5,23]],
  [[79.8,9.5],[81.8,7.5],[81,6],[80,6]],
  // Filipinler
  [[120,18.5],[122.2,18.3],[122,14],[121,13.8],[120,16]],
  [[122,8],[126.5,8.5],[126.3,6],[123,7]],
  // Endonezya ve Yeni Gine
  [[95.3,5.5],[98.5,3.8],[101,2],[103.5,-1],[106,-3.2],[105.8,-5.8],[102,-4],[98.5,-0.5],[96,2.8]],
  [[105.5,-6.5],[108,-6.3],[111,-6.5],[114.4,-7.8],[113,-8.5],[108,-7.7],[106,-7]],
  [[109,1.5],[110,1.9],[113,3.2],[116.5,7],[119,5],[118,1],[116.5,-3],[114,-3.8],[111,-3.2],[110,-1.5],[109,-0.5]],
  [[119.5,-5.5],[120.2,-3],[119,-0.3],[120.5,1],[125,1.5],[121.5,-0.8],[123.2,-1.5],[121.5,-3.2],[122.2,-4.8]],
  [[131,-1],[134,-0.8],[138,-1.5],[141,-2.6],[145,-4.5],[147.5,-6],[150.5,-10.5],[147,-10],[143,-9],[141,-9.2],[138,-8.2],[137.5,-5],[134,-4],[132,-2.8]],
  // Avustralya, Tazmanya, Yeni Zelanda
  [[114,-22],[113.5,-26],[115,-34],[118,-35],[123,-34],[129,-31.5],[132,-32],[135,-34.5],[136,-35.5],[138,-33.5],[140,-37.8],[144,-38.5],[147,-38.5],[150,-37.5],[153,-31],[153.5,-27],[152,-24.5],[149,-21],[146,-18.8],[145.5,-15],[143.5,-14],[142.5,-10.8],[141.5,-13],[141.5,-17],[139,-17.5],[136,-15.5],[136.8,-12],[132.5,-11.5],[130,-13],[127,-14],[125,-15],[122,-17.5],[120,-19.5]],
  [[145,-41],[148.2,-41],[147.5,-43.2],[145.5,-42.8]],
  [[172.7,-34.5],[175,-37],[178.5,-37.7],[176.5,-39.8],[175,-41.5],[174.5,-39.5]],
  [[172.5,-40.5],[174.3,-41.5],[171,-45],[168,-46.6],[166.5,-45.8],[170,-43]],
];

// Karadan oyulan iç denizler: Hudson Körfezi, Karadeniz, Hazar, Baltık
const SEA_POLYGONS = [
  [[-95,64],[-94,58.5],[-90,57],[-85,55.5],[-82,52.8],[-79.5,51.5],[-78.5,55],[-77.5,59],[-78,62.5],[-82,64.5],[-88,64]],
  [[28,41.9],[28,44.5],[30.5,46.4],[33,46],[34,44.5],[36.5,45.3],[38,47],[41,45],[41.5,42],[37,41],[33,42],[30,41.2]],
  [[47,45],[50,46.8],[53,46.5],[53.5,43.5],[51,41.5],[53,40.5],[54,37.5],[50.5,37],[49,38.5],[48.5,41.5],[46.8,43]],
  [[12,55],[14,54],[20,54.5],[21.5,57],[23.5,59.2],[29.5,60],[25,60.5],[21.5,61],[21.5,63.5],[25,65.3],[22,65.7],[17.5,62],[17.2,60],[18.5,59.5],[16.5,57],[13,56]],
];

// Highland (yüksek plato / dağ) bölgeleri: %50 hız
const HIGHLAND_POLYGONS = [
  [[-135,62],[-125,58],[-112,50],[-108,40],[-107,33],[-112,33],[-118,38],[-122,48],[-130,56]], // Kayalık Dağları
  [[-106,28],[-100,22],[-97,18],[-103,17],[-106,22]],                                          // Meksika platosu
  [[-77,8],[-73,8],[-70,-4],[-65,-15],[-65,-30],[-68,-45],[-72,-45],[-70,-30],[-69,-18],[-75,-8],[-78,0]], // And Dağları
  [[5,46],[8,47.5],[14,47.5],[17,47],[12,45.5],[7,44.5]],                                      // Alpler
  [[6,60],[10,63],[16,67],[20,69],[15,66],[9,61]],                                             // İskandinav dağları
  [[-9,32],[-2,36],[8,36],[10,34],[0,32]],                                                     // Atlas Dağları
  [[40,43],[48,43],[50,39],[56,36],[62,32],[56,28],[52,30],[46,35],[42,38]],                   // Anadolu-İran Yaylası
  [[73,36],[80,37],[95,36],[104,34],[100,28],[92,27],[84,28],[78,30],[73,33]],                 // Himalaya / Tibet
  [[68,38],[75,42],[85,45],[90,49],[100,51],[88,43],[78,39]],                                  // Tiyanşan / Altay
  [[34,14],[40,14],[43,9],[40,4],[36,5],[35,9]],                                               // Etiyopya yaylaları
  [[29,3],[36,3],[38,-6],[33,-10],[29,-5]],                                                    // Doğu Afrika yaylaları
  [[145,-37],[149,-37],[152,-28],[146,-16],[144,-23]],                                         // Büyük Set Dağları
];

// ---------------------------------------------------------------------
// COĞRAFİ YARDIMCILAR
// ---------------------------------------------------------------------
const lonToX = (lon) => ((lon - LON_MIN) / 360) * MAP_WIDTH;
const latToY = (lat) => ((LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM)) * MAP_HEIGHT;

export function tileToLonLat(tile) {
  const x = tile % MAP_WIDTH;
  const y = (tile / MAP_WIDTH) | 0;
  return {
    lon: ((x + 0.5) / MAP_WIDTH) * 360 + LON_MIN,
    lat: LAT_TOP - ((y + 0.5) / MAP_HEIGHT) * (LAT_TOP - LAT_BOTTOM),
  };
}

function preparePolygons(list) {
  return list.map((coords) => {
    const n = coords.length;
    const pts = new Float64Array(n * 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = lonToX(coords[i][0]);
      const y = latToY(coords[i][1]);
      pts[2 * i] = x;
      pts[2 * i + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { pts, n, minX, maxX, minY, maxY };
  });
}

function pointInPolygon(p, x, y) {
  if (x < p.minX || x > p.maxX || y < p.minY || y > p.maxY) return false;
  let inside = false;
  for (let i = 0, j = p.n - 1; i < p.n; j = i++) {
    const xi = p.pts[2 * i], yi = p.pts[2 * i + 1];
    const xj = p.pts[2 * j], yj = p.pts[2 * j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// ---------------------------------------------------------------------
// TABAN DÜNYA (bir kez üretilir, tüm GameMap örnekleri paylaşır; salt okunur)
// ---------------------------------------------------------------------
let BASE_WORLD = null;

function buildBaseWorld() {
  if (BASE_WORLD) return BASE_WORLD;

  const terrain = new Uint8Array(MAP_SIZE);
  const navigable = new Uint8Array(MAP_SIZE); // gemilerin geçebildiği (orijinal su) karolar
  const coastal = new Uint8Array(MAP_SIZE);
  const waterBody = new Uint16Array(MAP_SIZE);

  const land = preparePolygons(LAND_POLYGONS);
  const seas = preparePolygons(SEA_POLYGONS);
  const highlands = preparePolygons(HIGHLAND_POLYGONS);

  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const i = y * MAP_WIDTH + x;
      const cx = x + 0.5;
      const cy = y + 0.5;

      let isLand = false;
      for (const p of land) {
        if (pointInPolygon(p, cx, cy)) { isLand = true; break; }
      }
      if (isLand) {
        for (const s of seas) {
          if (pointInPolygon(s, cx, cy)) { isLand = false; break; }
        }
      }

      if (isLand) {
        terrain[i] = TERRAIN.PLAIN;
        for (const h of highlands) {
          if (pointInPolygon(h, cx, cy)) { terrain[i] = TERRAIN.HIGHLAND; break; }
        }
      } else {
        terrain[i] = TERRAIN.WATER;
        navigable[i] = 1;
      }
    }
  }

  // Boğaz karoları (3x3): kara köprüsü; orijinal su ise gemiler yine geçebilir.
  const straitTiles = STRAITS.map((s) => {
    const cx = Math.min(MAP_WIDTH - 2, Math.max(1, Math.floor(lonToX(s.lon))));
    const cy = Math.min(MAP_HEIGHT - 2, Math.max(1, Math.floor(latToY(s.lat))));
    const tiles = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const i = (cy + dy) * MAP_WIDTH + (cx + dx);
        terrain[i] = TERRAIN.STRAIT;
        tiles.push(i);
      }
    }
    return tiles;
  });

  // Kıyı karoları: yanında gemilerin geçebildiği bir karo olan kara
  const nb = new Int32Array(4);
  const getNb = (i) => {
    const x = i % MAP_WIDTH;
    const y = (i / MAP_WIDTH) | 0;
    let n = 0;
    if (x > 0) nb[n++] = i - 1;
    if (x < MAP_WIDTH - 1) nb[n++] = i + 1;
    if (y > 0) nb[n++] = i - MAP_WIDTH;
    if (y < MAP_HEIGHT - 1) nb[n++] = i + MAP_WIDTH;
    return n;
  };
  let landCount = 0;
  for (let i = 0; i < MAP_SIZE; i++) {
    if (terrain[i] === TERRAIN.WATER) continue;
    landCount++;
    const n = getNb(i);
    for (let k = 0; k < n; k++) {
      if (navigable[nb[k]] === 1) { coastal[i] = 1; break; }
    }
  }

  // Deniz havzası etiketleme (4 komşulu akış doldurma)
  let label = 0;
  const stack = new Int32Array(MAP_SIZE);
  for (let start = 0; start < MAP_SIZE; start++) {
    if (navigable[start] !== 1 || waterBody[start] !== 0) continue;
    label++;
    let sp = 0;
    stack[sp++] = start;
    waterBody[start] = label;
    while (sp > 0) {
      const cur = stack[--sp];
      const n = getNb(cur);
      for (let k = 0; k < n; k++) {
        const j = nb[k];
        if (navigable[j] === 1 && waterBody[j] === 0) {
          waterBody[j] = label;
          stack[sp++] = j;
        }
      }
    }
  }

  // Kara kütlesi (ada / kıta) etiketleme: su olmayan karolar 4 komşulu akış doldurmayla gruplanır.
  // Kara yoluyla ulaşılabilirlik (adaya kara saldırısı mümkün mü, deniz çıkarması mı gerekir) buradan bakılır.
  const landMass = new Uint16Array(MAP_SIZE);
  let massLabel = 0;
  for (let start = 0; start < MAP_SIZE; start++) {
    if (terrain[start] === TERRAIN.WATER || landMass[start] !== 0) continue;
    massLabel++;
    let sp = 0;
    stack[sp++] = start;
    landMass[start] = massLabel;
    while (sp > 0) {
      const cur = stack[--sp];
      const n = getNb(cur);
      for (let k = 0; k < n; k++) {
        const j = nb[k];
        if (terrain[j] !== TERRAIN.WATER && landMass[j] === 0) {
          landMass[j] = massLabel;
          stack[sp++] = j;
        }
      }
    }
  }

  BASE_WORLD = { terrain, navigable, coastal, waterBody, landMass, straitTiles, landCount };
  return BASE_WORLD;
}

const EMPTY_SET = new Set();

// ---------------------------------------------------------------------
// GAME MAP
// ---------------------------------------------------------------------
export class GameMap {
  constructor() {
    const base = buildBaseWorld();
    this.width = MAP_WIDTH;
    this.height = MAP_HEIGHT;
    this.size = MAP_SIZE;

    // Salt okunur ortak veriler
    this.terrain = base.terrain;
    this.navigable = base.navigable;
    this.coastal = base.coastal;
    this.waterBody = base.waterBody;
    this.landMass = base.landMass;     // kara kütlesi etiketi (ada / kıta); su = 0
    this.straitTiles = base.straitTiles;
    this.landTileCount = base.landCount;

    // Değişken durum
    this.owner = new Uint8Array(MAP_SIZE);     // karo sahibi (0..255)
    this.building = new Uint8Array(MAP_SIZE);  // bina kodu (0 = yok); binanın TÜM karolarında yazılıdır
    this.root = new Uint32Array(MAP_SIZE);     // binanın kök (sol-üst) karosu + 1 (0 = yok); Revizyon E: Uint16 65.534 karoyu aşamaz
    this.stack = new Uint32Array(MAP_SIZE);    // yığındaki AYNI türden bina sayısı (>= 1); SADECE kök karoda yazılıdır (0 = yok)
    this.ruinUntil = new Uint32Array(MAP_SIZE); // harabe (alınamaz) bitiş zamanı, oyun ms (0 = yok)
    this._ruinSet = new Set();                 // harabe karoları (yineleme için)
    // Revizyon 54: KALICI BOMBA İZİ. Bir karo bir kez harabe olduysa maç sonuna kadar yanık / yara izi taşır (0 = temiz, 1 = izli).
    // Oyun mantığını ETKİLEMEZ (yalnızca görüntü): harabe süresi dolunca alınabilir / inşa edilebilir. İstemci aynı diziyi harabe
    // deltalarından türetir; yeniden bağlanmada snapshot `scars` listesi gelir. `_scarNew` = çizim için yeni izli karolar.
    this.scar = new Uint8Array(MAP_SIZE);
    this._scarNew = [];
    this.pending = new Uint8Array(MAP_SIZE);   // yığındaki İNŞA HALİNDEKİ (iskele) bina sayısı; SADECE kök karoda (0 = hepsi bitmiş)
    this.pendingCount = new Uint32Array(OWNER_ARRAY_SIZE * BUILDING_SLOTS); // (sahip, tür) başına inşa halindeki bina sayısı
    this.onBuildingRemoved = null;             // (kök, sahip, kod, sayı) => void: yığın tamamen kalkınca (inşa kayıtlarını düşürmek için)
    this.lastDestroyedRoot = -1;               // setOwner'ın yıktığı son binanın kökü
    this.onBuildingCaptured = null;            // (root, eskiSahip, yeniSahip, kod, kaybolanİskele) fetihle bina devri (Revizyon 44)
    this.lastDestroyedCount = 0;               // ...ve o yığındaki bina sayısı
    this.tileCount = new Uint32Array(OWNER_ARRAY_SIZE);
    this.buildingCount = new Uint32Array(OWNER_ARRAY_SIZE * BUILDING_SLOTS); // (sahip, tür) başına TOPLAM bina (yığınlar dahil)
    this._buildingSets = new Array(OWNER_ARRAY_SIZE).fill(null);
    this._nbr = new Int32Array(4);
  }

  static createWorld() {
    return new GameMap();
  }

  // ----- Koordinat yardımcıları -----
  idx(x, y) { return y * MAP_WIDTH + x; }
  xOf(i) { return i % MAP_WIDTH; }
  yOf(i) { return (i / MAP_WIDTH) | 0; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT; }

  // ----- Arazi -----
  isLand(i) { return this.terrain[i] !== TERRAIN.WATER; }
  isWater(i) { return this.terrain[i] === TERRAIN.WATER; }
  isHighland(i) { return this.terrain[i] === TERRAIN.HIGHLAND; }
  isCoastal(i) { return this.coastal[i] === 1; }
  speedMultiplier(i) { return TERRAIN_SPEED[this.terrain[i]]; }

  // ----- Komşuluk (4 yönlü). out: Int32Array(4). Komşu sayısını döndürür -----
  getNeighbors(i, out = this._nbr) {
    const x = i % MAP_WIDTH;
    const y = (i / MAP_WIDTH) | 0;
    let n = 0;
    if (x > 0) out[n++] = i - 1;
    if (x < MAP_WIDTH - 1) out[n++] = i + 1;
    if (y > 0) out[n++] = i - MAP_WIDTH;
    if (y < MAP_HEIGHT - 1) out[n++] = i + MAP_WIDTH;
    return n;
  }

  /** Karonun komşularından biri `ownerId`'ye ait mi? */
  hasNeighborOwnedBy(i, ownerId) {
    const n = this.getNeighbors(i, this._nbr);
    for (let k = 0; k < n; k++) {
      if (this.owner[this._nbr[k]] === ownerId) return true;
    }
    return false;
  }

  /** Karonun `ownerId`'ye ait komşu sayısı (0..4) */
  countNeighborsOwnedBy(i, ownerId) {
    const n = this.getNeighbors(i, this._nbr);
    let c = 0;
    for (let k = 0; k < n; k++) if (this.owner[this._nbr[k]] === ownerId) c++;
    return c;
  }

  // ----- Sahiplik -----
  getOwner(i) { return this.owner[i]; }

  /**
   * Karo sahibini değiştirir (SADECE sunucu çağırmalıdır). Eski sahibi döndürür.
   * Karo bir binanın parçasıysa bina YIKILIR (çok karolu bina bölünemez);
   * yıkılan yığının kökü `lastDestroyedRoot`, içindeki bina sayısı `lastDestroyedCount` içinde kalır (yoksa -1 / 0).
   */
  setOwner(i, newOwner) {
    this.lastDestroyedRoot = -1;
    this.lastDestroyedCount = 0;
    const old = this.owner[i];
    if (old === newOwner || this.terrain[i] === TERRAIN.WATER) return old;
    if (this.building[i] !== 0) {
      this.lastDestroyedCount = this.stackAt(i);
      this.lastDestroyedRoot = this.removeBuilding(i);
    }
    this.owner[i] = newOwner;
    if (old !== OWNER.NONE) this.tileCount[old]--;
    if (newOwner !== OWNER.NONE) this.tileCount[newOwner]++;
    return old;
  }

  /**
   * FETİH (Revizyon 44): `i` karosunu `newOwner`a geçirir. Karoda BİTMİŞ bina varsa bina YIKILMAZ, tüm yığınıyla (bitmiş olanlar) fetheden
   * oyuncuya geçer; çok karolu bina bölünemeyeceği için kaplama alanının TÜM karoları birlikte el değiştirir (hepsi eski sahibindeydi).
   * İnşa halindeki (iskele) parçalar geçmez: yığından düşer; bitmiş bina yoksa yerleşimin tamamı yıkılır (eski davranış).
   * @returns {{old:number, root:number, captured:number, lostPending:number, tiles:number[]}|null}
   *   Bina devri olduysa ayrıntı (`tiles`: el değiştiren TÜM karolar, `i` dahil); aksi halde null (karo normal `setOwner` ile geçti ya da yıkım olduysa
   *   `lastDestroyedRoot` dolu).
   */
  captureTile(i, newOwner) {
    this.lastDestroyedRoot = -1;
    this.lastDestroyedCount = 0;
    const r = this.root[i];
    if (r === 0 || this.building[i] === 0 || newOwner === OWNER.NONE) {
      this.setOwner(i, newOwner);
      return null;
    }
    const root = r - 1;
    const old = this.owner[root];
    if (old === newOwner || this.terrain[i] === TERRAIN.WATER) return null;
    const code = this.building[root];
    const total = this.stack[root];
    const pend = this.pending[root];
    const built = total - pend;
    if (built <= 0 || old === OWNER.NONE) {
      this.setOwner(i, newOwner);
      return null;
    }
    const size = BUILDING_SIZE_BY_CODE[code];
    const tiles = [];
    for (const t of this.footprintTiles(root, size)) {
      if (this.root[t] === r) tiles.push(t);
    }
    // sayaçlar: eski sahipten tüm yığın (iskeleler dahil) düşer, yeni sahibe yalnızca bitmiş olanlar eklenir
    const k0 = old * BUILDING_SLOTS + code;
    const k1 = newOwner * BUILDING_SLOTS + code;
    this.buildingCount[k0] -= total;
    this.pendingCount[k0] -= pend;
    this._setFor(old, code).delete(root);
    this.stack[root] = built;
    this.pending[root] = 0;
    this.buildingCount[k1] += built;
    this._setFor(newOwner, code).add(root);
    for (const t of tiles) {
      if (this.terrain[t] === TERRAIN.WATER) continue;
      const prev = this.owner[t];
      if (prev === newOwner) continue;
      this.owner[t] = newOwner;
      if (prev !== OWNER.NONE) this.tileCount[prev]--;
      this.tileCount[newOwner]++;
    }
    if (this.onBuildingCaptured) this.onBuildingCaptured(root, old, newOwner, code, pend);
    return { old, root, captured: built, lostPending: pend, tiles };
  }

  tilesOwned(ownerId) { return this.tileCount[ownerId]; }

  /** Sahibin fetih yüzdesi (toplam kara üzerinden) */
  getConquestPercent(ownerId) {
    return (this.tileCount[ownerId] / this.landTileCount) * 100;
  }

  hasReachedWinThreshold(ownerId) {
    return this.getConquestPercent(ownerId) >= GAME_RULES.winConquestPercent;
  }

  /** Merkez etrafında (daire) sahipsiz kara karolarını sahiplenir. */
  claimArea(centerTile, radius, ownerId) {
    const cx = this.xOf(centerTile);
    const cy = this.yOf(centerTile);
    const r2 = radius * radius;
    let claimed = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (!this.inBounds(x, y)) continue;
        const i = this.idx(x, y);
        if (this.terrain[i] === TERRAIN.WATER || this.owner[i] !== OWNER.NONE) continue;
        this.setOwner(i, ownerId);
        claimed++;
      }
    }
    return claimed;
  }

  // ----- Binalar -----
  getBuilding(i) { return this.building[i]; }

  _setFor(ownerId, code) {
    let arr = this._buildingSets[ownerId];
    if (!arr) {
      arr = new Array(BUILDING_SLOTS);
      for (let c = 0; c < BUILDING_SLOTS; c++) arr[c] = new Set();
      this._buildingSets[ownerId] = arr;
    }
    return arr[code];
  }

  /** Sahibin belirli türdeki bina karoları (Set; DEĞİŞTİRMEYİN). */
  getOwnedBuildingTiles(ownerId, buildingId) {
    const arr = this._buildingSets[ownerId];
    const code = BUILDING_CODE[buildingId];
    return arr && code ? arr[code] : EMPTY_SET;
  }

  /** Sahibin bu türden TOPLAM bina sayısı (yığınlardaki tüm binalar dahil). Fiyat merdiveni bunu kullanır. */
  countBuildings(ownerId, buildingId) {
    const code = BUILDING_CODE[buildingId];
    return code ? this.buildingCount[ownerId * BUILDING_SLOTS + code] : 0;
  }

  /** Sahibin bu türden BİTMİŞ bina sayısı (iskeleler hariç). Etkiler (gelir, kapasite, füze...) bunu kullanır. */
  countBuilt(ownerId, buildingId) {
    const code = BUILDING_CODE[buildingId];
    if (!code) return 0;
    const k = ownerId * BUILDING_SLOTS + code;
    return this.buildingCount[k] - this.pendingCount[k];
  }

  /** Kök karodaki yığında bitmiş bina sayısı (kök değilse / bina yoksa 0). */
  builtAt(root) {
    if (!(root >= 0 && root < MAP_SIZE) || this.root[root] !== root + 1) return 0;
    return this.stack[root] - this.pending[root];
  }

  /** Kök karoda en az bir BİTMİŞ bina var mı? (menzil, silo, liman, SAM etkisi için) */
  isBuilt(root) { return this.builtAt(root) > 0; }

  /** Karoyu kaplayan yerleşimin kökü (bina yoksa -1). */
  rootOf(i) {
    if (!(i >= 0 && i < MAP_SIZE)) return -1;
    const r = this.root[i];
    return r === 0 ? -1 : r - 1;
  }

  /** Kök karodaki inşa halindeki bina sayısını ayarlar (0..yığın sayısı). Sayaçları günceller. */
  setPending(root, n) {
    if (!(root >= 0 && root < MAP_SIZE) || this.root[root] !== root + 1) return false;
    const next = Math.max(0, Math.min(this.stack[root], Math.min(255, Math.floor(n) || 0)));
    const old = this.pending[root];
    if (next === old) return false;
    const o = this.owner[root];
    if (o !== OWNER.NONE) this.pendingCount[o * BUILDING_SLOTS + this.building[root]] += next - old;
    this.pending[root] = next;
    return true;
  }

  /**
   * İnşa halindeki BİR binayı iptal eder (iskele kalkar): yığın bir azalır; tek bina ise yerleşimin tamamı kalkar.
   * @returns {{ok:boolean, reason?:string, root?:number, remaining?:number}}
   */
  cancelOnePending(root) {
    if (!(root >= 0 && root < MAP_SIZE) || this.root[root] !== root + 1) return { ok: false, reason: 'no_building' };
    if (this.pending[root] < 1) return { ok: false, reason: 'not_pending' };
    const count = this.stack[root];
    if (count > 1) {
      this.setPending(root, this.pending[root] - 1);
      this.setStack(root, count - 1);
      return { ok: true, root, remaining: count - 1 };
    }
    this.removeBuilding(root);
    return { ok: true, root, remaining: 0 };
  }

  /** Sahibin bu türden ayrı YERLEŞİM (yığın) sayısı; bir yığın tek yerleşimdir. */
  countSites(ownerId, buildingId) {
    return this.getOwnedBuildingTiles(ownerId, buildingId).size;
  }

  /** Karoyu kaplayan yığındaki bina sayısı (bina yoksa 0). */
  stackAt(i) {
    const r = this.root[i];
    return r === 0 ? 0 : this.stack[r - 1];
  }

  /** Kök karodaki yığının ağ değeri: kod | ((sayı-1)<<3). Kök değilse / bina yoksa 0. */
  packedAt(root) {
    if (!(root >= 0 && root < MAP_SIZE) || this.root[root] !== root + 1) return 0;
    return packBuilding(this.building[root], this.stack[root], this.pending[root]);
  }

  /**
   * Kök karodaki yığının sayısını ayarlar (sunucu / istemci senkronu). Sayaçları günceller.
   * @returns {boolean} değişiklik yapıldıysa true
   */
  setStack(root, count) {
    if (!(root >= 0 && root < MAP_SIZE) || this.root[root] !== root + 1) return false;
    if (!Number.isInteger(count) || count < 1) return false;
    const old = this.stack[root];
    if (old === count) return false;
    const o = this.owner[root];
    if (o !== OWNER.NONE) this.buildingCount[o * BUILDING_SLOTS + this.building[root]] += count - old;
    this.stack[root] = count;
    if (this.pending[root] > count) this.setPending(root, count); // inşa halindeki sayı yığından büyük olamaz
    return true;
  }

  /**
   * Tıklanan karoya göre binanın kök (sol-üst) karosu. Alan haritaya sığmıyorsa -1.
   */
  footprintRoot(tile, buildingId) {
    const size = BUILDING_SIZE[buildingId] || 1;
    const off = footprintOffset(size);
    const x0 = (tile % MAP_WIDTH) - off;
    const y0 = ((tile / MAP_WIDTH) | 0) - off;
    if (x0 < 0 || y0 < 0 || x0 + size > MAP_WIDTH || y0 + size > MAP_HEIGHT) return -1;
    return y0 * MAP_WIDTH + x0;
  }

  /** Kök karo + boyuta göre kaplanan tüm karolar (yeni dizi). */
  footprintTiles(root, size) {
    const out = [];
    const x0 = root % MAP_WIDTH;
    const y0 = (root / MAP_WIDTH) | 0;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x < MAP_WIDTH && y < MAP_HEIGHT) out.push(y * MAP_WIDTH + x);
      }
    }
    return out;
  }

  /** Bir binanın (kök karosu verilen) merkez koordinatı. */
  buildingCenterX(root) { return (root % MAP_WIDTH) + (BUILDING_SIZE_BY_CODE[this.building[root]] - 1) / 2; }
  buildingCenterY(root) { return ((root / MAP_WIDTH) | 0) + (BUILDING_SIZE_BY_CODE[this.building[root]] - 1) / 2; }

  /** Karonun ait olduğu binanın kökü; bina yoksa -1. */
  buildingRootAt(i) { return this.root[i] - 1; }

  /**
   * Yerleşim denetimi. `now`: oyun zamanı (ms); harabe karolara inşa edilemez.
   *
   * YIĞMA (Revizyon 27): kaplama alanı, sahibin AYNI türden bir binasıyla (tamamen ya da kısmen) çakışıyorsa
   * yeni bina o yığına eklenir (`stacked: true`, `root` = yığının kökü). Birden çok yığınla çakışırsa tıklanan
   * karodaki yığın, yoksa en küçük kök karolu olan seçilir. FARKLI türden bir bina ile çakışma `occupied` olur.
   * Alanın tamamı sahibin kara toprağında olmalıdır (kısmi çakışmada da).
   * @returns {{ok:boolean, reason?:string, root?:number, stacked?:boolean, count?:number}}
   */
  canPlaceBuilding(i, ownerId, buildingId, now = 0) {
    const code = BUILDING_CODE[buildingId];
    if (!code) return { ok: false, reason: 'unknown_building' };
    if (!Number.isInteger(i) || i < 0 || i >= MAP_SIZE) return { ok: false, reason: 'out_of_bounds' };
    const root = this.footprintRoot(i, buildingId);
    if (root < 0) return { ok: false, reason: 'out_of_bounds' };
    const size = BUILDING_SIZE[buildingId];
    const x0 = root % MAP_WIDTH;
    const y0 = (root / MAP_WIDTH) | 0;
    let coastal = false;
    let minRoot = -1; // çakışan yığınlardan en küçük kök
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const t = (y0 + dy) * MAP_WIDTH + x0 + dx;
        if (this.terrain[t] === TERRAIN.WATER) return { ok: false, reason: 'water' };
        if (this.owner[t] !== ownerId) return { ok: false, reason: 'not_owner' };
        const b = this.building[t];
        if (b !== 0) {
          if (b !== code) return { ok: false, reason: 'occupied' };
          const r = this.root[t] - 1;
          if (minRoot < 0 || r < minRoot) minRoot = r;
        } else if (this.ruinUntil[t] > now) {
          return { ok: false, reason: 'ruins' };
        }
        if (this.coastal[t]) coastal = true;
      }
    }
    if (minRoot >= 0) {
      // Tıklanan karodaki yığın önceliklidir (tıklanan karo her zaman kaplama alanının içindedir); yoksa en küçük kök
      const stackRoot = this.building[i] === code && this.owner[i] === ownerId ? this.root[i] - 1 : minRoot;
      return { ok: true, root: stackRoot, stacked: true, count: this.stack[stackRoot] };
    }
    if (buildingId === 'PORT' && !coastal) return { ok: false, reason: 'not_coastal' };
    return { ok: true, root, stacked: false, count: 0 };
  }

  /** Maliyet / altın kontrolü çağıran sistemin işidir; burada sadece yerleşim. `count`: yerleşimden SONRAki yığın sayısı. */
  placeBuilding(i, ownerId, buildingId, now = 0) {
    const check = this.canPlaceBuilding(i, ownerId, buildingId, now);
    if (!check.ok) return check;
    const code = BUILDING_CODE[buildingId];
    if (check.stacked) {
      this.stack[check.root]++;
      this.buildingCount[ownerId * BUILDING_SLOTS + code]++;
      return { ok: true, root: check.root, stacked: true, count: this.stack[check.root] };
    }
    this._fill(check.root, code, 1);
    this.buildingCount[ownerId * BUILDING_SLOTS + code]++;
    this._setFor(ownerId, code).add(check.root);
    return { ok: true, root: check.root, stacked: false, count: 1 };
  }

  _fill(root, code, count = 1) {
    const size = BUILDING_SIZE_BY_CODE[code];
    const x0 = root % MAP_WIDTH;
    const y0 = (root / MAP_WIDTH) | 0;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x >= MAP_WIDTH || y >= MAP_HEIGHT) continue;
        const t = y * MAP_WIDTH + x;
        this.building[t] = code;
        this.root[t] = root + 1;
      }
    }
    this.stack[root] = count;
  }

  /**
   * Sahiplik denetimi YAPMADAN bina yerleştirir (istemci senkronu). Kök karonun
   * mevcut sahibine göre sayaçlar tutulur. Çakışan eski binalar kaldırılır.
   * `packed`: kod | ((yığın sayısı-1)<<3); düz kod = tek bina. Aynı kökte aynı tür varsa yalnızca sayı güncellenir.
   */
  placeRaw(root, packed) {
    const code = unpackCode(packed);
    const size = BUILDING_SIZE_BY_CODE[code];
    if (!size || !Number.isInteger(root) || root < 0 || root >= MAP_SIZE) return;
    const count = Math.max(1, unpackCount(packed));
    const pend = unpackPending(packed);
    if (this.root[root] === root + 1 && this.building[root] === code) {
      this.setStack(root, count);
      this.setPending(root, pend);
      return;
    }
    const x0 = root % MAP_WIDTH;
    const y0 = (root / MAP_WIDTH) | 0;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x >= MAP_WIDTH || y >= MAP_HEIGHT) continue;
        const t = y * MAP_WIDTH + x;
        if (this.building[t] !== 0) this.removeBuilding(t);
      }
    }
    this._fill(root, code, count);
    const o = this.owner[root];
    if (o !== OWNER.NONE) {
      this.buildingCount[o * BUILDING_SLOTS + code] += count;
      this._setFor(o, code).add(root);
    }
    this.setPending(root, pend);
  }

  /**
   * Karoyu kaplayan yığının TAMAMINI kaldırır (bomba, fetih). Kökü döndürür (bina yoksa -1).
   * Sayaçlar kök karonun o anki sahibine göre, yığındaki bina sayısı kadar düşer.
   */
  removeBuilding(i) {
    const r = this.root[i];
    if (r === 0 || this.building[i] === 0) return -1;
    const root = r - 1;
    const code = this.building[i];
    const size = BUILDING_SIZE_BY_CODE[code];
    const ownerId = this.owner[root];
    const count = this.stack[root];
    const x0 = root % MAP_WIDTH;
    const y0 = (root / MAP_WIDTH) | 0;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x >= MAP_WIDTH || y >= MAP_HEIGHT) continue;
        const t = y * MAP_WIDTH + x;
        if (this.root[t] === r) {
          this.building[t] = 0;
          this.root[t] = 0;
        }
      }
    }
    const pend = this.pending[root];
    this.stack[root] = 0;
    this.pending[root] = 0;
    if (ownerId !== OWNER.NONE) {
      this.buildingCount[ownerId * BUILDING_SLOTS + code] -= count;
      this.pendingCount[ownerId * BUILDING_SLOTS + code] -= pend;
      this._setFor(ownerId, code).delete(root);
    }
    if (this.onBuildingRemoved) this.onBuildingRemoved(root, ownerId, code, count);
    return root;
  }

  /**
   * "YIK": yığından BİR bina kaldırır; yığında tek bina varsa yerleşimin tamamı kalkar.
   * @returns {{ok:boolean, reason?:string, root?:number, remaining?:number, id?:string}}
   */
  demolishOne(i) {
    const r = this.root[i];
    if (!(i >= 0 && i < MAP_SIZE) || r === 0 || this.building[i] === 0) return { ok: false, reason: 'no_building' };
    const root = r - 1;
    const id = BUILDING_ID_BY_CODE[this.building[root]];
    const count = this.stack[root];
    if (count > 1) {
      this.setStack(root, count - 1);
      return { ok: true, root, remaining: count - 1, id };
    }
    this.removeBuilding(root);
    return { ok: true, root, remaining: 0, id };
  }

  /** Tüm yığınların düz listesi: [kök, kod | ((sayı-1)<<3), ...] (snapshot için; tek bina = düz kod). */
  exportBuildings() {
    const out = [];
    for (let t = 0; t < MAP_SIZE; t++) {
      if (this.building[t] !== 0 && this.root[t] === t + 1) out.push(t, packBuilding(this.building[t], this.stack[t], this.pending[t]));
    }
    return out;
  }

  // ----- Harabe (bomba krateri): alınamaz bölge -----
  /** Karoyu `until` (oyun ms) zamanına kadar harabe yapar. */
  addRuin(tile, until) {
    if (!(tile >= 0 && tile < MAP_SIZE) || this.terrain[tile] === TERRAIN.WATER) return false;
    if (this.scar[tile] === 0) { this.scar[tile] = 1; this._scarNew.push(tile); } // kalıcı iz (süre kısa olsa da bırakılır)
    const u = Math.min(0xffffffff, Math.floor(until));
    if (u <= this.ruinUntil[tile]) return false;
    this.ruinUntil[tile] = u;
    this._ruinSet.add(tile);
    return true;
  }

  isRuin(tile, now) { return this.ruinUntil[tile] > now; }

  getRuinTiles() { return this._ruinSet; }

  /** Süresi dolan harabeleri temizler; temizlenen karo sayısını döndürür. */
  pruneRuins(now) {
    let n = 0;
    for (const t of this._ruinSet) {
      if (this.ruinUntil[t] <= now) {
        this.ruinUntil[t] = 0;
        this._ruinSet.delete(t);
        n++;
      }
    }
    return n;
  }

  /** Aktif harabeler: [karo, bitiş, ...] */
  exportRuins(now = 0) {
    const out = [];
    for (const t of this._ruinSet) if (this.ruinUntil[t] > now) out.push(t, this.ruinUntil[t]);
    return out;
  }

  importRuins(list) {
    for (const t of this._ruinSet) this.ruinUntil[t] = 0;
    this._ruinSet.clear();
    if (!list) return;
    for (let i = 0; i + 1 < list.length; i += 2) this.addRuin(list[i], list[i + 1]);
  }

  // ----- Kalıcı bomba izi (Revizyon 54): görsel; oyun mantığına girmez -----
  /** Maç boyunca izli karoların listesi (snapshot / yeniden bağlanma). */
  exportScars() {
    const out = [];
    for (let t = 0; t < MAP_SIZE; t++) if (this.scar[t] !== 0) out.push(t);
    return out;
  }

  /** Listeyi izli karo olarak kurar (öncekiler silinir). Geçersiz / su karoları yok sayılır. */
  importScars(list) {
    this.scar.fill(0);
    this._scarNew.length = 0;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (Number.isInteger(t) && t >= 0 && t < MAP_SIZE && this.terrain[t] !== TERRAIN.WATER) this.scar[t] = 1;
    }
  }

  /** Son çağrıdan beri YENİ izlenen karolar (istemci: yalnızca bu parçalar yeniden boyanır). Listeyi boşaltır. */
  takeScarChanges() {
    if (this._scarNew.length === 0) return this._scarNew;
    const out = this._scarNew;
    this._scarNew = [];
    return out;
  }

  // ----- Boğazlar -----
  /** Sahibin boğaz bonusu (kısmi kontrol orantılıdır). */
  getStraitBonus(ownerId) {
    let controlled = 0;
    for (const tiles of this.straitTiles) {
      let mine = 0;
      for (const t of tiles) if (this.owner[t] === ownerId) mine++;
      controlled += mine / tiles.length;
    }
    return {
      controlledStraits: controlled,
      goldMultiplier: 1 + controlled * STRAIT_BONUS.goldMultiplier,
      troopMultiplier: 1 + controlled * STRAIT_BONUS.troopMultiplier,
    };
  }

  // ----- Deniz havzaları (Port / deniz çıkarması için) -----
  /** Karonun kıyıdaki deniz havzası ID'lerini `out` Set'ine yazar. */
  getAdjacentWaterBodies(i, out = new Set()) {
    if (this.waterBody[i] !== 0) out.add(this.waterBody[i]);
    const n = this.getNeighbors(i, this._nbr);
    for (let k = 0; k < n; k++) {
      const w = this.waterBody[this._nbr[k]];
      if (w !== 0) out.add(w);
    }
    return out;
  }

  /**
   * Revizyon 100: bir BİNANIN (ör. 2x2 Liman) kaplama alanının tamamının açıldığı deniz havzaları. `i` bir bina karosuysa
   * kök + tüm kaplama karoları taranır; değilse tek karo gibi davranır. Eskiden yalnızca kök karoya bakılıyordu:
   * deniz limanın sağ / alt kenarındaysa liman "denize açılmıyor" sayılıyor, savaş gemisi kurulamıyordu.
   */
  getBuildingWaterBodies(i, out = new Set()) {
    const root = this.building[i] !== 0 ? this.rootOf(i) : -1;
    if (root < 0) return this.getAdjacentWaterBodies(i, out);
    const size = BUILDING_SIZE_BY_CODE[this.building[root]] || 1;
    for (const t of this.footprintTiles(root, size)) this.getAdjacentWaterBodies(t, out);
    return out;
  }

  /** İki kıyı karosu (ya da bina) aynı deniz havzasına açılıyor mu? */
  sharesWaterBody(a, b) {
    const setA = this.getBuildingWaterBodies(a, new Set());
    if (setA.size === 0) return false;
    const setB = this.getBuildingWaterBodies(b, new Set());
    for (const w of setA) if (setB.has(w)) return true;
    return false;
  }

  // ----- Kara kütleleri (ada / kıta) -----
  /** Bu sahibin, `tile` ile AYNI kara kütlesinde (kara yoluyla bağlantılı) karosu var mı? */
  hasTileOnLandmass(ownerId, tile) {
    const id = this.landMass[tile];
    if (id === 0) return false;
    const owner = this.owner;
    const mass = this.landMass;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (owner[i] === ownerId && mass[i] === id) return true;
    }
    return false;
  }

  /**
   * `tile` ile aynı kara kütlesindeki, `ownerId`'ye ait OLMAYAN en yakın kıyı karosu
   * (deniz çıkarması iniş noktası). `portTile` verilirse yalnızca onunla aynı denize açılanlar.
   * Bulunamazsa -1.
   */
  nearestLandingTile(tile, ownerId, portTile = -1) {
    const id = this.landMass[tile];
    if (id === 0) return -1;
    const tx = this.xOf(tile);
    const ty = this.yOf(tile);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (this.landMass[i] !== id || this.coastal[i] !== 1 || this.owner[i] === ownerId) continue;
      if (this.ruinUntil[i] > 0 && this._ruinSet.has(i)) continue;
      const dx = this.xOf(i) - tx;
      const dy = this.yOf(i) - ty;
      const d = dx * dx + dy * dy;
      if (d >= bestD) continue;
      if (portTile >= 0 && !this.sharesWaterBody(portTile, i)) continue;
      bestD = d;
      best = i;
    }
    return best;
  }

  // ----- Başlangıç noktası seçimi -----
  _landCountAround(i, r) {
    const cx = this.xOf(i);
    const cy = this.yOf(i);
    let c = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (this.inBounds(x, y) && this.terrain[this.idx(x, y)] !== TERRAIN.WATER) c++;
      }
    }
    return c;
  }

  /**
   * Başlangıç karoları (Revizyon 45: "EN İYİ ADAY" örneklemesi). Her seçimde rastgele `SPAWN_SAMPLES` aday çekilir ve mevcut
   * seçilmişlere / `exclude` karolarına EN UZAK olan alınır: oyuncular haritaya düzgün dağılır, iç içe doğma azalır. Rastgelelik
   * korunur (her maçta başka yerler). Hiçbir aday `minDistance` tabanını sağlamıyorsa tüm adaylar taranır (en uzak olan);
   * bu da 1,5 karonun altındaysa durulur.
   * `exclude`: uzak durulacak karolar (örn. insan oyuncu başlangıçları).
   */
  findSpawnTiles(count, minDistance, rng, exclude = []) {
    const candidates = [];
    for (let i = 0; i < MAP_SIZE; i++) {
      if (this.terrain[i] !== TERRAIN.PLAIN || this.owner[i] !== OWNER.NONE) continue;
      const y = this.yOf(i);
      if (y < 6 || y > MAP_HEIGHT - 4) continue; // harita kenarından uzak dur (kutup karı serbest: Revizyon E kararı)
      if (this._landCountAround(i, 2) < 14) continue; // minik adalardan kaçın
      candidates.push(i);
    }
    const picked = [];
    const blockers = exclude.slice();
    const n = candidates.length;
    if (n === 0) return picked;
    const bx = blockers.map((b) => this.xOf(b));
    const by = blockers.map((b) => this.yOf(b));
    const minD2 = (c) => {
      const cx = this.xOf(c);
      const cy = this.yOf(c);
      let m = Infinity;
      for (let k = 0; k < bx.length; k++) {
        const dx = cx - bx[k];
        const dy = cy - by[k];
        const d = dx * dx + dy * dy;
        if (d < m) m = d;
      }
      return m;
    };
    const floor2 = minDistance * minDistance;
    const taken = new Set();
    while (picked.length < count) {
      let best = -1;
      let bestD = -1;
      for (let s = 0; s < SPAWN_SAMPLES; s++) {
        const c = candidates[Math.floor(rng() * n)];
        if (taken.has(c)) continue;
        const d = minD2(c);
        if (d > bestD) { bestD = d; best = c; }
      }
      if (best < 0 || bestD < floor2) {
        // örnekler tabanı sağlamadı: tüm adaylar taranır (en uzak olan)
        for (const c of candidates) {
          if (taken.has(c)) continue;
          const d = minD2(c);
          if (d > bestD) { bestD = d; best = c; }
        }
      }
      if (best < 0 || bestD < 2.25) break; // 1,5 karodan yakın yer kalmadı
      picked.push(best);
      taken.add(best);
      blockers.push(best);
      bx.push(this.xOf(best));
      by.push(this.yOf(best));
    }
    return picked;
  }

  // ----- Durum aktarımı (istemci senkronu) -----
  exportState() {
    return { owner: this.owner.slice(), buildings: this.exportBuildings(), ruins: this.exportRuins(0), scars: this.exportScars() };
  }

  /** state: { owner: Uint8Array, buildings: [kök, kod|((sayı-1)<<3), ...], ruins?: [karo, bitiş, ...], scars?: [karo, ...] } */
  importState(state) {
    this.owner.set(state.owner);
    this.building.fill(0);
    this.root.fill(0);
    this.stack.fill(0);
    this.pending.fill(0);
    this.pendingCount.fill(0);
    this.tileCount.fill(0);
    this.buildingCount.fill(0);
    this._buildingSets.fill(null);
    for (let i = 0; i < MAP_SIZE; i++) {
      const o = this.owner[i];
      if (o !== OWNER.NONE) this.tileCount[o]++;
    }
    const list = state.buildings || [];
    for (let i = 0; i + 1 < list.length; i += 2) this.placeRaw(list[i], list[i + 1]);
    this.importRuins(state.ruins || []);
    if (Array.isArray(state.scars)) this.importScars(state.scars); // Revizyon 54: alan yoksa (eski yedek) mevcut izler korunur
    this._scarNew.length = 0; // tam içe aktarma sonrası çizim zaten tamamen yenilenir
  }
}
