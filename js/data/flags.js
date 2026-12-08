// =====================================================================
// VANTAGE: World PvP - js/data/flags.js
// Kozmetik bayrak kataloğu.
//   - ÜLKE: 197 ülke (BM üyeleri + Vatikan, Filistin, Kosova, Tayvan).
//   - TÜM bayraklar (ülke, tarihi, efsanevi, sezon) her cihazda aynı görünmesi için KODLA çizilir (drawFlag).
//     Emoji bayrak kullanılmaz (Revizyon 32): bazı yazı tiplerinde bayrak yerine iki harf çıkıyor ya da hiç çizilmiyordu.
//     Ülke tasarımları js/data/countryFlags.js içindedir. Tasarımlar stilize yorumlardır.
// Fiyatlar config.js -> STORE_CONFIG.flagPrices içindedir.
// =====================================================================
import { STORE_CONFIG } from '../config.js';
import { COUNTRY_FLAG_SPECS } from './countryFlags.js';

export const RARITY = Object.freeze({
  country: { label: 'ÜLKE', color: 0x6b7280 },
  historical: { label: 'TARİHİ', color: 0xa8814a },
  legendary: { label: 'EFSANEVİ', color: 0xffb020 },
});

// [ISO 3166-1 alpha-2, Türkçe ad]
const COUNTRIES = [
  ['AF', 'Afganistan'], ['AL', 'Arnavutluk'], ['DZ', 'Cezayir'], ['AD', 'Andorra'], ['AO', 'Angola'],
  ['AG', 'Antigua ve Barbuda'], ['AR', 'Arjantin'], ['AM', 'Ermenistan'], ['AU', 'Avustralya'],
  ['AT', 'Avusturya'], ['AZ', 'Azerbaycan'],
  ['BS', 'Bahamalar'], ['BH', 'Bahreyn'], ['BD', 'Bangladeş'], ['BB', 'Barbados'], ['BY', 'Belarus'],
  ['BE', 'Belçika'], ['BZ', 'Belize'], ['BJ', 'Benin'], ['BT', 'Butan'], ['BO', 'Bolivya'],
  ['BA', 'Bosna-Hersek'], ['BW', 'Botsvana'], ['BR', 'Brezilya'], ['BN', 'Brunei'], ['BG', 'Bulgaristan'],
  ['BF', 'Burkina Faso'], ['BI', 'Burundi'],
  ['CV', 'Yeşil Burun'], ['KH', 'Kamboçya'], ['CM', 'Kamerun'], ['CA', 'Kanada'],
  ['CF', 'Orta Afrika Cumhuriyeti'], ['TD', 'Çad'], ['CL', 'Şili'], ['CN', 'Çin'], ['CO', 'Kolombiya'],
  ['KM', 'Komorlar'], ['CG', 'Kongo Cumhuriyeti'], ['CD', 'Kongo Demokratik Cumhuriyeti'],
  ['CR', 'Kosta Rika'], ['CI', 'Fildişi Sahili'], ['HR', 'Hırvatistan'], ['CU', 'Küba'], ['CY', 'Kıbrıs'],
  ['CZ', 'Çekya'],
  ['DK', 'Danimarka'], ['DJ', 'Cibuti'], ['DM', 'Dominika'], ['DO', 'Dominik Cumhuriyeti'],
  ['EC', 'Ekvador'], ['EG', 'Mısır'], ['SV', 'El Salvador'], ['GQ', 'Ekvator Ginesi'], ['ER', 'Eritre'],
  ['EE', 'Estonya'], ['SZ', 'Esvatini'], ['ET', 'Etiyopya'],
  ['FJ', 'Fiji'], ['FI', 'Finlandiya'], ['FR', 'Fransa'],
  ['GA', 'Gabon'], ['GM', 'Gambiya'], ['GE', 'Gürcistan'], ['DE', 'Almanya'], ['GH', 'Gana'],
  ['GR', 'Yunanistan'], ['GD', 'Grenada'], ['GT', 'Guatemala'], ['GN', 'Gine'], ['GW', 'Gine-Bissau'],
  ['GY', 'Guyana'],
  ['HT', 'Haiti'], ['HN', 'Honduras'], ['HU', 'Macaristan'],
  ['IS', 'İzlanda'], ['IN', 'Hindistan'], ['ID', 'Endonezya'], ['IR', 'İran'], ['IQ', 'Irak'],
  ['IE', 'İrlanda'], ['IL', 'İsrail'], ['IT', 'İtalya'],
  ['JM', 'Jamaika'], ['JP', 'Japonya'], ['JO', 'Ürdün'],
  ['KZ', 'Kazakistan'], ['KE', 'Kenya'], ['KI', 'Kiribati'], ['KP', 'Kuzey Kore'], ['KR', 'Güney Kore'],
  ['XK', 'Kosova'], ['KW', 'Kuveyt'], ['KG', 'Kırgızistan'],
  ['LA', 'Laos'], ['LV', 'Letonya'], ['LB', 'Lübnan'], ['LS', 'Lesotho'], ['LR', 'Liberya'],
  ['LY', 'Libya'], ['LI', 'Lihtenştayn'], ['LT', 'Litvanya'], ['LU', 'Lüksemburg'],
  ['MG', 'Madagaskar'], ['MW', 'Malavi'], ['MY', 'Malezya'], ['MV', 'Maldivler'], ['ML', 'Mali'],
  ['MT', 'Malta'], ['MH', 'Marshall Adaları'], ['MR', 'Moritanya'], ['MU', 'Mauritius'], ['MX', 'Meksika'],
  ['FM', 'Mikronezya'], ['MD', 'Moldova'], ['MC', 'Monako'], ['MN', 'Moğolistan'], ['ME', 'Karadağ'],
  ['MA', 'Fas'], ['MZ', 'Mozambik'], ['MM', 'Myanmar'],
  ['NA', 'Namibya'], ['NR', 'Nauru'], ['NP', 'Nepal'], ['NL', 'Hollanda'], ['NZ', 'Yeni Zelanda'],
  ['NI', 'Nikaragua'], ['NE', 'Nijer'], ['NG', 'Nijerya'], ['MK', 'Kuzey Makedonya'], ['NO', 'Norveç'],
  ['OM', 'Umman'],
  ['PK', 'Pakistan'], ['PW', 'Palau'], ['PS', 'Filistin'], ['PA', 'Panama'], ['PG', 'Papua Yeni Gine'],
  ['PY', 'Paraguay'], ['PE', 'Peru'], ['PH', 'Filipinler'], ['PL', 'Polonya'], ['PT', 'Portekiz'],
  ['QA', 'Katar'],
  ['RO', 'Romanya'], ['RU', 'Rusya'], ['RW', 'Ruanda'],
  ['KN', 'Saint Kitts ve Nevis'], ['LC', 'Saint Lucia'], ['VC', 'Saint Vincent ve Grenadinler'],
  ['WS', 'Samoa'], ['SM', 'San Marino'], ['ST', 'São Tomé ve Príncipe'], ['SA', 'Suudi Arabistan'],
  ['SN', 'Senegal'], ['RS', 'Sırbistan'], ['SC', 'Seyşeller'], ['SL', 'Sierra Leone'], ['SG', 'Singapur'],
  ['SK', 'Slovakya'], ['SI', 'Slovenya'], ['SB', 'Solomon Adaları'], ['SO', 'Somali'],
  ['ZA', 'Güney Afrika'], ['SS', 'Güney Sudan'], ['ES', 'İspanya'], ['LK', 'Sri Lanka'], ['SD', 'Sudan'],
  ['SR', 'Surinam'], ['SE', 'İsveç'], ['CH', 'İsviçre'], ['SY', 'Suriye'],
  ['TW', 'Tayvan'], ['TJ', 'Tacikistan'], ['TZ', 'Tanzanya'], ['TH', 'Tayland'], ['TL', 'Doğu Timor'],
  ['TG', 'Togo'], ['TO', 'Tonga'], ['TT', 'Trinidad ve Tobago'], ['TN', 'Tunus'], ['TR', 'Türkiye'],
  ['TM', 'Türkmenistan'], ['TV', 'Tuvalu'],
  ['UG', 'Uganda'], ['UA', 'Ukrayna'], ['AE', 'Birleşik Arap Emirlikleri'], ['GB', 'Birleşik Krallık'],
  ['US', 'Amerika Birleşik Devletleri'], ['UY', 'Uruguay'], ['UZ', 'Özbekistan'],
  ['VU', 'Vanuatu'], ['VA', 'Vatikan'], ['VE', 'Venezuela'], ['VN', 'Vietnam'],
  ['YE', 'Yemen'], ['ZM', 'Zambiya'], ['ZW', 'Zimbabve'],
];

// ---------------------------------------------------------------------
// KODLA ÇİZİLEN BAYRAK TASARIMLARI (koordinatlar 0..1 normalize)
// layout: solid | h | v | quarters | cross | saltire   (h / v: weights = şerit oranları; cross: inner = { color, th } iç haç)
// symbols: circle | star | crescent | rect | poly | line | rays
// ---------------------------------------------------------------------
const WHITE = 0xffffff;
const GOLD = 0xffc72c;

const HISTORICAL = [
  {
    id: 'h:ottoman', name: 'Osmanlı İmparatorluğu',
    spec: {
      layout: 'solid', colors: [0xe30a17],
      symbols: [
        { t: 'crescent', x: 0.42, y: 0.5, r: 0.3, c: WHITE, cut: 0xe30a17 },
        { t: 'star', x: 0.6, y: 0.5, r: 0.14, c: WHITE, n: 5 },
      ],
    },
  },
  {
    id: 'h:soviet', name: 'Sovyetler Birliği',
    spec: {
      layout: 'solid', colors: [0xcc0000],
      symbols: [
        { t: 'star', x: 0.2, y: 0.27, r: 0.15, c: GOLD, n: 5 },
        { t: 'circle', x: 0.2, y: 0.62, r: 0.1, c: GOLD },
        { t: 'circle', x: 0.2, y: 0.62, r: 0.06, c: 0xcc0000 },
      ],
    },
  },
  {
    id: 'h:eastgermany', name: 'Doğu Almanya',
    spec: {
      layout: 'h', colors: [0x000000, 0xdd0000, 0xffce00],
      symbols: [
        { t: 'circle', x: 0.5, y: 0.5, r: 0.17, c: 0xffce00 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.11, c: 0x7a4a1a },
      ],
    },
  },
  { id: 'h:prussia', name: 'Prusya', spec: { layout: 'h', colors: [0x000000, WHITE] } },
  {
    id: 'h:rome', name: 'Roma Lejyonu',
    spec: {
      layout: 'solid', colors: [0xb3001b],
      symbols: [{ t: 'star', x: 0.5, y: 0.5, r: 0.3, c: GOLD, n: 8 }, { t: 'circle', x: 0.5, y: 0.5, r: 0.12, c: 0xb3001b }],
    },
  },
  {
    id: 'h:byzantine', name: 'Bizans İmparatorluğu',
    spec: { layout: 'cross', colors: [0xc8102e, GOLD], crossX: 0.5, th: 0.16 },
  },
  {
    id: 'h:yugoslavia', name: 'Yugoslavya',
    spec: {
      layout: 'h', colors: [0x0c4076, WHITE, 0xc6363c],
      symbols: [
        { t: 'star', x: 0.5, y: 0.5, r: 0.2, c: 0xffd700, n: 5 },
        { t: 'star', x: 0.5, y: 0.5, r: 0.14, c: 0xc6363c, n: 5 },
      ],
    },
  },
  {
    id: 'h:czechoslovakia', name: 'Çekoslovakya',
    spec: {
      layout: 'h', colors: [WHITE, 0xd7141a],
      symbols: [{ t: 'poly', pts: [[0, 0], [0.5, 0.5], [0, 1]], c: 0x11457e }],
    },
  },
  {
    id: 'h:mongol', name: 'Moğol İmparatorluğu',
    spec: {
      layout: 'solid', colors: [0x1b3f94],
      symbols: [{ t: 'circle', x: 0.5, y: 0.5, r: 0.22, c: WHITE }, { t: 'circle', x: 0.5, y: 0.5, r: 0.12, c: 0x1b3f94 }],
    },
  },
  {
    id: 'h:seljuk', name: 'Büyük Selçuklu',
    spec: {
      layout: 'solid', colors: [0x1e3a8a],
      symbols: [{ t: 'star', x: 0.5, y: 0.5, r: 0.3, c: GOLD, n: 8 }],
    },
  },
  {
    id: 'h:confederate', name: 'Konfedere Devletler',
    spec: {
      layout: 'saltire', colors: [0xbf0a30, 0x002868], th: 0.2,
      symbols: [
        { t: 'star', x: 0.5, y: 0.5, r: 0.1, c: WHITE, n: 5 },
        { t: 'star', x: 0.25, y: 0.25, r: 0.06, c: WHITE, n: 5 },
        { t: 'star', x: 0.75, y: 0.25, r: 0.06, c: WHITE, n: 5 },
        { t: 'star', x: 0.25, y: 0.75, r: 0.06, c: WHITE, n: 5 },
        { t: 'star', x: 0.75, y: 0.75, r: 0.06, c: WHITE, n: 5 },
      ],
    },
  },
  {
    id: 'h:france', name: 'Fransız Krallığı',
    spec: {
      layout: 'solid', colors: [0x1c3f94],
      symbols: [
        { t: 'circle', x: 0.25, y: 0.3, r: 0.07, c: GOLD }, { t: 'circle', x: 0.5, y: 0.3, r: 0.07, c: GOLD },
        { t: 'circle', x: 0.75, y: 0.3, r: 0.07, c: GOLD }, { t: 'circle', x: 0.375, y: 0.65, r: 0.07, c: GOLD },
        { t: 'circle', x: 0.625, y: 0.65, r: 0.07, c: GOLD },
      ],
    },
  },
  { id: 'h:habsburg', name: 'Habsburg Hanedanı', spec: { layout: 'h', colors: [0x111111, 0xfcdd09] } },
];

const LEGENDARY = [
  {
    id: 'l:pirate', name: 'Korsan Sancağı',
    spec: {
      layout: 'solid', colors: [0x000000],
      symbols: [
        { t: 'line', x1: 0.22, y1: 0.2, x2: 0.78, y2: 0.85, th: 0.07, c: WHITE },
        { t: 'line', x1: 0.78, y1: 0.2, x2: 0.22, y2: 0.85, th: 0.07, c: WHITE },
        { t: 'circle', x: 0.5, y: 0.42, r: 0.2, c: WHITE },
        { t: 'rect', x: 0.4, y: 0.54, w: 0.2, h: 0.14, c: WHITE },
        { t: 'circle', x: 0.43, y: 0.4, r: 0.045, c: 0x000000 },
        { t: 'circle', x: 0.57, y: 0.4, r: 0.045, c: 0x000000 },
      ],
    },
  },
  {
    id: 'l:dragon', name: 'Kızıl Ejderha',
    spec: {
      layout: 'solid', colors: [0xb40000],
      symbols: [
        { t: 'rays', x: 0.5, y: 0.5, r1: 0.24, r2: 0.55, n: 12, th: 0.04, c: 0x111111 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.24, c: GOLD },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.12, c: 0xb40000 },
      ],
    },
  },
  {
    id: 'l:raven', name: 'Viking Kuzgunu',
    spec: {
      layout: 'solid', colors: [0xe8e6df],
      symbols: [
        { t: 'poly', pts: [[0.12, 0.25], [0.45, 0.5], [0.5, 0.85], [0.58, 0.5], [0.88, 0.25], [0.55, 0.35], [0.5, 0.15], [0.45, 0.35]], c: 0x101010 },
      ],
    },
  },
  {
    id: 'l:sun', name: 'Doğan Güneş',
    spec: {
      layout: 'solid', colors: [WHITE],
      symbols: [
        { t: 'rays', x: 0.5, y: 0.5, r1: 0.1, r2: 0.75, n: 16, th: 0.035, c: 0xbc002d },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.22, c: 0xbc002d },
      ],
    },
  },
  {
    id: 'l:templar', name: 'Şövalye Haçı',
    spec: { layout: 'cross', colors: [WHITE, 0xc8102e], crossX: 0.5, th: 0.18 },
  },
  {
    id: 'l:eagle', name: 'Altın Kartal',
    spec: {
      layout: 'solid', colors: [0xffc400],
      symbols: [
        { t: 'star', x: 0.5, y: 0.5, r: 0.34, c: 0x111111, n: 6 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.1, c: 0xffc400 },
      ],
    },
  },
  {
    id: 'l:rainbow', name: 'Gökkuşağı',
    spec: { layout: 'h', colors: [0xe40303, 0xff8c00, 0xffed00, 0x008026, 0x24408e, 0x732982] },
  },
  {
    id: 'l:ice', name: 'Buz Kral',
    spec: {
      layout: 'h', colors: [0xcfe9ff, 0x4aa8ff],
      symbols: [
        { t: 'star', x: 0.5, y: 0.5, r: 0.3, c: WHITE, n: 8 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.09, c: 0x4aa8ff },
      ],
    },
  },
  {
    id: 'l:lightning', name: 'Kara Şimşek',
    spec: {
      layout: 'solid', colors: [0x0a0a0a],
      symbols: [{ t: 'poly', pts: [[0.55, 0.05], [0.25, 0.55], [0.45, 0.55], [0.35, 0.95], [0.78, 0.4], [0.55, 0.4], [0.7, 0.05]], c: GOLD }],
    },
  },
  {
    id: 'l:lion', name: 'Altın Aslan',
    spec: {
      layout: 'solid', colors: [0xc8102e],
      symbols: [
        { t: 'circle', x: 0.5, y: 0.5, r: 0.34, c: GOLD },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.22, c: 0xe08a00 },
        { t: 'circle', x: 0.43, y: 0.46, r: 0.04, c: 0x111111 },
        { t: 'circle', x: 0.57, y: 0.46, r: 0.04, c: 0x111111 },
        { t: 'rect', x: 0.46, y: 0.56, w: 0.08, h: 0.08, c: 0x111111 },
      ],
    },
  },
  {
    id: 'l:diamond', name: 'Kristal Elmas',
    spec: {
      layout: 'solid', colors: [0x0f172a],
      symbols: [
        { t: 'poly', pts: [[0.5, 0.08], [0.82, 0.5], [0.5, 0.92], [0.18, 0.5]], c: 0x22d3ee },
        { t: 'poly', pts: [[0.5, 0.25], [0.68, 0.5], [0.5, 0.75], [0.32, 0.5]], c: WHITE },
      ],
    },
  },
  {
    id: 'l:phoenix', name: 'Anka Kuşu',
    spec: {
      layout: 'h', colors: [0x7f1d1d, 0xea580c, 0xfacc15],
      symbols: [{ t: 'star', x: 0.5, y: 0.5, r: 0.26, c: WHITE, n: 5 }],
    },
  },
];

// Sezon ödül hattı bayrakları (js/data/season.js + season1.js; `track: 'premium'` = Sezon Bileti hattı). Satın alınmaz (price 0 + earn): kademe toplanınca
// hesabın ownedFlags listesine sunucu ekler. Mağazada "EFSANEVİ" sekmesinde "KAZAN: ..." olarak görünür.
const SEASON_FLAGS = [
  {
    id: 's1:alay', name: 'Fetih Alayı', season: 1, tier: 4,
    spec: {
      layout: 'solid', colors: [0x14304f],
      symbols: [
        { t: 'rect', x: 0, y: 0.42, w: 1, h: 0.16, c: GOLD },
        { t: 'star', x: 0.5, y: 0.5, r: 0.24, c: WHITE, n: 5 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.07, c: 0x14304f },
      ],
    },
  },
  {
    id: 's1:akin', name: 'Kızıl Akın', season: 1, tier: 12,
    spec: {
      layout: 'solid', colors: [0x9b1c1c],
      symbols: [
        { t: 'poly', pts: [[0.1, 0.4], [0.52, 0.4], [0.52, 0.2], [0.9, 0.5], [0.52, 0.8], [0.52, 0.6], [0.1, 0.6]], c: WHITE },
        { t: 'poly', pts: [[0.2, 0.46], [0.56, 0.46], [0.56, 0.34], [0.78, 0.5], [0.56, 0.66], [0.56, 0.54], [0.2, 0.54]], c: 0x9b1c1c },
      ],
    },
  },
  {
    id: 's1:ufuk', name: 'Altın Ufuk', season: 1, tier: 20,
    spec: {
      layout: 'h', colors: [0x0b1d3a, 0x1d4ed8, 0xf59e0b],
      symbols: [
        { t: 'circle', x: 0.5, y: 0.66, r: 0.22, c: 0xfde68a },
        { t: 'rays', x: 0.5, y: 0.66, r1: 0.26, r2: 0.5, n: 12, th: 0.03, c: 0xfde68a },
      ],
    },
  },
  {
    id: 's1:tac', name: 'Fetih Tacı', season: 1, tier: 24,
    spec: {
      layout: 'solid', colors: [0x1b1030],
      symbols: [
        { t: 'rays', x: 0.5, y: 0.5, r1: 0.2, r2: 0.6, n: 16, th: 0.03, c: 0x3b2a63 },
        { t: 'poly', pts: [[0.24, 0.66], [0.24, 0.36], [0.38, 0.5], [0.5, 0.28], [0.62, 0.5], [0.76, 0.36], [0.76, 0.66]], c: GOLD },
        { t: 'rect', x: 0.24, y: 0.68, w: 0.52, h: 0.07, c: GOLD },
      ],
    },
  },  // --- yılın ikinci yarısı (ücretsiz hat) ---
  {
    id: 's1:sinir', name: 'Sınır Boyu', season: 1, tier: 36,
    spec: {
      layout: 'h', colors: [0x1f3a2c, 0xd9d4bf, 0x1f3a2c], weights: [3, 1, 3],
      symbols: [{ t: 'star', x: 0.5, y: 0.5, r: 0.3, c: GOLD, n: 5 }],
    },
  },
  {
    id: 's1:sefer', name: 'Uzak Sefer', season: 1, tier: 48,
    spec: {
      layout: 'saltire', colors: [0x1b2a4a, 0xd4a82a], th: 0.16,
      symbols: [
        { t: 'circle', x: 0.5, y: 0.5, r: 0.2, c: 0xd4a82a },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.12, c: 0x1b2a4a },
      ],
    },
  },
  {
    id: 's1:zafer', name: 'Zafer Yürüyüşü', season: 1, tier: 56,
    spec: {
      layout: 'quarters', colors: [0x7f1d1d, 0x1f2937, 0x1f2937, 0x7f1d1d],
      symbols: [
        { t: 'circle', x: 0.5, y: 0.5, r: 0.27, c: WHITE },
        { t: 'star', x: 0.5, y: 0.5, r: 0.22, c: GOLD, n: 5 },
      ],
    },
  },
  // --- ÜCRETLİ HAT (Sezon Bileti) bayrakları: track: 'premium' ---
  {
    id: 's1:pkartal', name: 'Çelik Kartal', season: 1, tier: 4, track: 'premium',
    spec: {
      layout: 'solid', colors: [0x0f172a],
      symbols: [
        { t: 'rays', x: 0.5, y: 0.5, r1: 0.16, r2: 0.5, n: 14, th: 0.03, c: 0x1e293b },
        {
          t: 'poly', c: GOLD,
          pts: [[0.5, 0.74], [0.32, 0.78], [0.22, 0.64], [0.32, 0.64], [0.16, 0.5], [0.28, 0.5], [0.14, 0.34],
            [0.4, 0.46], [0.5, 0.24], [0.6, 0.46], [0.86, 0.34], [0.72, 0.5], [0.84, 0.5], [0.68, 0.64],
            [0.78, 0.64], [0.68, 0.78]],
        },
      ],
    },
  },
  {
    id: 's1:pgolge', name: 'Gölge Alayı', season: 1, tier: 12, track: 'premium',
    spec: {
      layout: 'v', colors: [0x0b0f1a, 0x1b2236, 0x0b0f1a], weights: [1, 2, 1],
      symbols: [
        { t: 'crescent', x: 0.46, y: 0.5, r: 0.26, c: 0xcbd5e1, cut: 0x1b2236 },
        { t: 'star', x: 0.6, y: 0.42, r: 0.1, c: 0xcbd5e1, n: 5 },
      ],
    },
  },
  {
    id: 's1:pkaplan', name: 'Fetih Kaplanı', season: 1, tier: 24, track: 'premium',
    spec: {
      layout: 'h', colors: [0xb45309, 0x1c1917, 0xb45309, 0x1c1917, 0xb45309],
      symbols: [
        { t: 'circle', x: 0.5, y: 0.5, r: 0.26, c: 0x1c1917 },
        { t: 'star', x: 0.5, y: 0.5, r: 0.2, c: 0xfbbf24, n: 5 },
      ],
    },
  },
  {
    id: 's1:pboga', name: 'Kızıl Boğa', season: 1, tier: 34, track: 'premium',
    spec: {
      layout: 'v', colors: [0x7f1d1d, 0xe5e7eb, 0x7f1d1d],
      symbols: [
        { t: 'poly', pts: [[0.35, 0.3], [0.44, 0.5], [0.56, 0.5], [0.65, 0.3], [0.62, 0.58], [0.5, 0.76], [0.38, 0.58]], c: 0x7f1d1d },
      ],
    },
  },
  {
    id: 's1:pzirve', name: 'Zirve Sancağı', season: 1, tier: 46, track: 'premium',
    spec: {
      layout: 'cross', colors: [0x1e3a8a, 0xfacc15], th: 0.14, crossX: 0.36,
      symbols: [{ t: 'star', x: 0.36, y: 0.5, r: 0.13, c: WHITE, n: 5 }],
    },
  },
  {
    id: 's1:pimparator', name: 'İmparator Sancağı', season: 1, tier: 56, track: 'premium',
    spec: {
      layout: 'solid', colors: [0x4c1d95],
      symbols: [
        { t: 'rays', x: 0.5, y: 0.5, r1: 0.2, r2: 0.62, n: 20, th: 0.035, c: 0x6d28d9 },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.26, c: GOLD },
        { t: 'circle', x: 0.5, y: 0.5, r: 0.2, c: 0x4c1d95 },
        { t: 'star', x: 0.5, y: 0.5, r: 0.16, c: GOLD, n: 5 },
      ],
    },
  },
];

// ---------------------------------------------------------------------
// KATALOG
// ---------------------------------------------------------------------
const PRICES = STORE_CONFIG.flagPrices;

export const FLAG_CATALOG = Object.freeze([
  ...COUNTRIES.map(([code, name]) => ({
    id: `c:${code}`, type: 'country', name, code, price: PRICES.country, spec: COUNTRY_FLAG_SPECS[code],
  })),
  ...HISTORICAL.map((f) => ({ ...f, type: 'historical', price: PRICES.historical })),
  ...LEGENDARY.map((f) => ({ ...f, type: 'legendary', price: PRICES.legendary })),
  // Sezon bayrakları: 'legendary' görünümünde, ama satın alınmaz (price 0 + earn)
  ...SEASON_FLAGS.map(({ season, tier, track, ...f }) => ({
    ...f, type: 'legendary', price: 0,
    earn: Object.freeze(track ? { kind: 'season', season, tier, track } : { kind: 'season', season, tier }),
  })),
]);

const BY_ID = new Map(FLAG_CATALOG.map((f) => [f.id, f]));

export function getFlag(id) { return id ? BY_ID.get(id) || null : null; }

export function getFlagsByType(type) { return FLAG_CATALOG.filter((f) => f.type === type); }

// ---------------------------------------------------------------------
// ÇİZİM (Phaser Graphics ile uyumlu: fillStyle, fillRect, fillCircle,
// beginPath/moveTo/lineTo/closePath/fillPath, lineStyle, lineBetween)
// ---------------------------------------------------------------------
function fillPoly(g, pts, c, X, Y) {
  g.fillStyle(c, 1);
  g.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(X(px), Y(py)) : g.lineTo(X(px), Y(py))));
  g.closePath();
  g.fillPath();
}

/** Şerit oranlarını (weights yoksa eşit) toplamı 1 olan paylara çevirir. */
function stripeParts(n, weights) {
  const w = Array.isArray(weights) && weights.length === n && weights.every((v) => v > 0) ? weights : Array(n).fill(1);
  const total = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / total);
}

/** Bir bayrak tasarımını (x, y, w, h) kutusuna çizer. */
export function drawFlag(g, x, y, w, h, spec) {
  const X = (v) => x + v * w;
  const Y = (v) => y + v * h;
  const R = (v) => v * h;
  const colors = spec.colors || [0x888888];

  switch (spec.layout) {
    case 'h': {
      const parts = stripeParts(colors.length, spec.weights);
      let at = 0;
      colors.forEach((c, i) => {
        const bh = parts[i] * h;
        g.fillStyle(c, 1);
        g.fillRect(x, y + at, w, i === colors.length - 1 ? h - at : bh + 0.5);
        at += bh;
      });
      break;
    }
    case 'v': {
      const parts = stripeParts(colors.length, spec.weights);
      let at = 0;
      colors.forEach((c, i) => {
        const bw = parts[i] * w;
        g.fillStyle(c, 1);
        g.fillRect(x + at, y, i === colors.length - 1 ? w - at : bw + 0.5, h);
        at += bw;
      });
      break;
    }
    case 'quarters': {
      const pos = [[0, 0], [1, 0], [0, 1], [1, 1]];
      pos.forEach(([cx, cy], i) => {
        g.fillStyle(colors[i % colors.length], 1);
        // Sağ / alt çeyrek kutuyu tam bitirir; sol / üst çeyrek 0.5 px taşar (dikiş görünmesin) ama sonradan çizilen çeyrek örter
        const qw = cx === 1 ? w / 2 : w / 2 + 0.5;
        const qh = cy === 1 ? h / 2 : h / 2 + 0.5;
        g.fillRect(x + (cx * w) / 2, y + (cy * h) / 2, qw, qh);
      });
      break;
    }
    case 'cross': {
      g.fillStyle(colors[0], 1);
      g.fillRect(x, y, w, h);
      const th = R(spec.th ?? 0.16);
      const cx = X(spec.crossX ?? 0.36);
      g.fillStyle(colors[1], 1);
      g.fillRect(cx - th / 2, y, th, h);
      g.fillRect(x, y + h / 2 - th / 2, w, th);
      if (spec.inner) {
        const ith = R(spec.inner.th);
        g.fillStyle(spec.inner.color, 1);
        g.fillRect(cx - ith / 2, y, ith, h);
        g.fillRect(x, y + h / 2 - ith / 2, w, ith);
      }
      break;
    }
    case 'saltire': {
      g.fillStyle(colors[0], 1);
      g.fillRect(x, y, w, h);
      g.lineStyle(R(spec.th ?? 0.2), colors[1], 1);
      g.lineBetween(x, y, x + w, y + h);
      g.lineBetween(x + w, y, x, y + h);
      break;
    }
    default:
      g.fillStyle(colors[0], 1);
      g.fillRect(x, y, w, h);
  }

  for (const s of spec.symbols || []) {
    switch (s.t) {
      case 'circle':
        g.fillStyle(s.c, 1);
        g.fillCircle(X(s.x), Y(s.y), R(s.r));
        break;
      case 'rect':
        g.fillStyle(s.c, 1);
        g.fillRect(X(s.x), Y(s.y), s.w * w, s.h * h);
        break;
      case 'poly':
        fillPoly(g, s.pts, s.c, X, Y);
        break;
      case 'line':
        g.lineStyle(R(s.th), s.c, 1);
        g.lineBetween(X(s.x1), Y(s.y1), X(s.x2), Y(s.y2));
        break;
      case 'rays':
        g.lineStyle(R(s.th), s.c, 1);
        for (let i = 0; i < s.n; i++) {
          const a = (i / s.n) * Math.PI * 2;
          g.lineBetween(
            X(s.x) + Math.cos(a) * R(s.r1), Y(s.y) + Math.sin(a) * R(s.r1),
            X(s.x) + Math.cos(a) * R(s.r2), Y(s.y) + Math.sin(a) * R(s.r2)
          );
        }
        break;
      case 'crescent':
        g.fillStyle(s.c, 1);
        g.fillCircle(X(s.x), Y(s.y), R(s.r));
        g.fillStyle(s.cut, 1);
        g.fillCircle(X(s.x) + R(s.r) * 0.36, Y(s.y), R(s.r) * 0.82);
        break;
      case 'star': {
        const n = s.n || 5;
        const pts = [];
        for (let i = 0; i < n * 2; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / n;
          const rr = i % 2 === 0 ? s.r : s.r * (n === 5 ? 0.4 : 0.55);
          pts.push([s.x + (Math.cos(a) * rr * h) / w, s.y + Math.sin(a) * rr]);
        }
        fillPoly(g, pts, s.c, X, Y);
        break;
      }
      default:
        break;
    }
  }
}
