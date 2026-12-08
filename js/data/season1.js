// =====================================================================
// VANTAGE: World PvP - js/data/season1.js
// SEZON 1 "BÜYÜK FETİH" ÖDÜL HATLARI (Revizyon 32). Sunucu + istemci ortak, Phaser / DOM yok.
//
//   ÜCRETSİZ HAT : 60 kademe. 15 kademe Jeton (toplam 48 Jeton), 7 sezona özel bayrak, 38 sezona özel kozmetik.
//   ÜCRETLİ HAT  : 60 kademe, her kademede bir ödül. HİÇBİR Jeton YOK (bilet bedeli Jeton olarak geri dönmez):
//                  6 sezona özel bayrak + 54 sezona özel kozmetik (amblem, çerçeve, sınır, iz, bomba, unvan, bina,
//                  zafer, elenme, kart). Kademe ağırlığı: erken kademeler Nadir, ortası Destansı, 10'un katları
//                  ve son kademeler Efsanevi.
//
// Ödülün kendisi (adı, görseli, nadirlik) cosmetics.js / flags.js'tedir; bu dosya yalnızca "hangi kademede ne"
// bilgisini tutar. Tutarlılık testi (t61): her ödül kimliği katalogda vardır ve katalogdaki `earn` kademesiyle
// buradaki kademe birebir aynıdır.
//
// Ödül türleri:  token {amount}  ·  flag {id}  ·  cosmetic {id}
// =====================================================================
export const T = (tier, amount) => Object.freeze({ tier, kind: 'token', amount });
export const F = (tier, id) => Object.freeze({ tier, kind: 'flag', id });
export const C = (tier, id) => Object.freeze({ tier, kind: 'cosmetic', id });
/** Mağaza kataloğundan HEDİYE ürün (Revizyon 35): hesaba kalıcı olarak eklenir (ownedCosmetics). Sezona özel değildir. */
export const G = (tier, id) => Object.freeze({ tier, kind: 'grant', id });

/** Ücretsiz hat (Sezon 1). Kademe 1-30 ilk sürümle aynıdır; 31-60 sezonun ikinci yarısıdır. */
export const FREE_TRACK_1 = Object.freeze([
  T(1, 2),
  C(2, 'n:sz1_apprentice'),   // unvan
  C(3, 'e:sz1_map'),          // amblem
  F(4, 's1:alay'),            // bayrak
  T(5, 2),
  C(6, 'n:sz1_guard'),        // unvan
  C(7, 'e:sz1_horn'),         // amblem
  C(8, 'f:sz1_line'),         // çerçeve
  C(9, 'n:sz1_raider'),       // unvan
  T(10, 3),
  C(11, 'e:sz1_dagger'),      // amblem
  F(12, 's1:akin'),           // bayrak
  C(13, 'n:sz1_conq'),        // unvan
  C(14, 'e:sz1_castle'),      // amblem
  T(15, 2),
  C(16, 'f:sz1_wreath'),      // çerçeve
  C(17, 'e:sz1_banner'),      // amblem
  C(18, 'f:sz1_torch'),       // çerçeve
  C(19, 'n:sz1_wolf'),        // unvan
  F(20, 's1:ufuk'),           // bayrak
  T(21, 3),
  C(22, 'e:sz1_volcano'),     // amblem
  C(23, 'n:sz1_rider'),       // unvan
  F(24, 's1:tac'),            // bayrak
  C(25, 'n:sz1_hero'),        // unvan
  T(26, 3),
  C(27, 'e:sz1_crown'),       // amblem
  T(28, 3),
  T(29, 3),
  C(30, 'f:sz1_grand'),       // çerçeve (yarı yol ödülü)
  // --- sezonun ikinci yarısı ---
  T(31, 3),
  C(32, 'n:sz1_scout'),       // unvan
  C(33, 'e:sz1_bridge'),      // amblem
  C(34, 'k:sz1_plate'),       // kart zemini
  T(35, 3),
  F(36, 's1:sinir'),          // bayrak
  C(37, 'b:sz1_edge'),        // sınır
  C(38, 'n:sz1_vanguard'),    // unvan
  C(39, 'e:sz1_telescope'),   // amblem
  T(40, 5),
  C(41, 'f:sz1_iron'),        // çerçeve
  C(42, 'n:sz1_tactician'),   // unvan
  C(43, 't:sz1_march'),       // saldırı izi
  C(44, 'e:sz1_scroll'),      // amblem
  T(45, 4),
  C(46, 'e:sz1_citadel'),     // amblem
  C(47, 'b:sz1_amber'),       // sınır
  F(48, 's1:sefer'),          // bayrak
  C(49, 'n:sz1_warden'),      // unvan
  T(50, 5),
  C(51, 'f:sz1_bastion'),     // çerçeve
  C(52, 'e:sz1_bugle'),       // amblem
  C(53, 'x:sz1_cannon'),      // bomba efekti
  C(54, 'n:sz1_legend'),      // unvan
  T(55, 4),
  F(56, 's1:zafer'),          // bayrak
  C(57, 'e:sz1_column'),      // amblem
  C(58, 'k:sz1_shine'),       // kart zemini
  T(59, 3),
  C(60, 'e:sz1_star'),        // amblem (büyük ödül)
]);

/** Ücretli hat (Sezon 1): yalnızca kozmetik + bayrak. Jeton YOK. */
export const PREMIUM_TRACK_1 = Object.freeze([
  C(1, 'n:szp1_charter'),     // unvan
  C(2, 'e:szp1_seal'),        // amblem
  C(3, 'b:szp1_olive'),       // sınır
  F(4, 's1:pkartal'),         // bayrak
  C(5, 'f:szp1_brass'),       // çerçeve
  C(6, 't:szp1_dust'),        // iz
  C(7, 'n:szp1_ranger'),      // unvan
  C(8, 'e:szp1_boar'),        // amblem
  C(9, 'n:szp1_guard'),       // unvan
  C(10, 'f:szp1_gilded'),     // çerçeve
  C(11, 'b:szp1_flame'),      // sınır
  F(12, 's1:pgolge'),         // bayrak
  C(13, 'e:szp1_rhino'),      // amblem
  C(14, 'n:szp1_marshal'),    // unvan
  C(15, 't:szp1_ember'),      // iz
  C(16, 'l:szp1_dust'),       // elenme efekti
  C(17, 'e:szp1_tiger'),      // amblem
  C(18, 'g:szp1_olive'),      // bina teması
  C(19, 'n:szp1_dawn'),       // unvan
  C(20, 'f:szp1_emperor'),    // çerçeve (efsanevi)
  C(21, 'x:szp1_ember'),      // bomba efekti
  C(22, 'e:szp1_elephant'),   // amblem
  C(23, 'b:szp1_frost'),      // sınır
  F(24, 's1:pkaplan'),        // bayrak
  C(25, 'v:szp1_rain'),       // zafer teması
  C(26, 'n:szp1_warlord'),    // unvan
  C(27, 'e:szp1_bat'),        // amblem
  C(28, 'k:szp1_trench'),     // kart zemini
  C(29, 't:szp1_gold'),       // iz
  C(30, 'f:szp1_crown'),      // çerçeve (efsanevi)
  C(31, 'e:szp1_camel'),      // amblem
  C(32, 'n:szp1_caravan'),    // unvan
  C(33, 'b:szp1_royal'),      // sınır
  F(34, 's1:pboga'),          // bayrak
  C(35, 'l:szp1_flare'),      // elenme efekti
  C(36, 'e:szp1_crocodile'),  // amblem
  C(37, 'k:szp1_ember'),      // kart zemini
  C(38, 'n:szp1_siege'),      // unvan
  C(39, 'x:szp1_iron'),       // bomba efekti
  C(40, 'v:szp1_feast'),      // zafer teması
  C(41, 't:szp1_azure'),      // iz
  C(42, 'e:szp1_deer'),       // amblem
  C(43, 'g:szp1_marble'),     // bina teması
  C(44, 'n:szp1_ironlord'),   // unvan
  C(45, 'f:szp1_ember'),      // çerçeve
  F(46, 's1:pzirve'),         // bayrak
  C(47, 'e:szp1_meteor'),     // amblem
  C(48, 'l:szp1_void'),       // elenme efekti (efsanevi)
  C(49, 'b:szp1_plasma'),     // sınır (efsanevi)
  C(50, 'n:szp1_legend'),     // unvan (efsanevi)
  C(51, 'k:szp1_gold'),       // kart zemini (efsanevi)
  C(52, 'e:szp1_moai'),       // amblem
  C(53, 't:szp1_nova'),       // iz (efsanevi)
  C(54, 'x:szp1_feast'),      // bomba efekti (efsanevi)
  C(55, 'v:szp1_triumph'),    // zafer teması (efsanevi)
  F(56, 's1:pimparator'),     // bayrak
  C(57, 'g:szp1_treasure'),   // bina teması (efsanevi)
  C(58, 'n:szp1_emperor'),    // unvan (efsanevi)
  C(59, 'f:szp1_storm'),      // çerçeve (efsanevi)
  C(60, 'e:szp1_medal'),      // amblem (büyük ödül, efsanevi)
]);
