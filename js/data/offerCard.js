// =====================================================================
// VANTAGE: World PvP - js/data/offerCard.js
// Revizyon 97: TEK TEKLİF KARTI. Menüdeki "ÖZEL TEKLİF" alanının saf (Phaser'sız) mantığı: hangi teklif, hangi sırayla,
// kartta ne yazar, detay penceresinde ne gösterilir. İstemci yalnızca GÖSTERİR; fiyat / içerik / hak SUNUCUDAdır
// (js/data/offers.js + server/offers.js). Burada hiçbir rastgelelik ve saat okuması yok: `now` dışarıdan verilir.
//
// SIRA (sabit): 1 Başlangıç (ilk 7 gün) -> 2 Haftalık -> 3 Maaş Kartı (yoksa / bitmişse / son 3 gün) -> 4 Reklamsız Paket.
// Aciliyet YALNIZCA gerçektir: geri sayım sunucunun verdiği süreden (Başlangıç: kalan gün; Haftalık: hafta sonu) gelir.
// Süresiz ürünlerde (Maaş, Reklamsız) geri sayım yazılmaz.
// =====================================================================
import { STORE_CONFIG } from '../config.js';
import { OFFERS } from './offers.js';
import { getCosmetic } from './cosmetics.js';

export const RARITY_TR = Object.freeze({ basic: 'Temel', common: 'Yaygın', rare: 'Nadir', epic: 'Destansı', legendary: 'Efsanevi', mythic: 'Mitik' });
export const TYPE_TR = Object.freeze({
  frame: 'Çerçeve', trail: 'İz', emblem: 'Amblem', title: 'Unvan', border: 'Sınır', card: 'Kart', pattern: 'Desen',
  blast: 'Bomba efekti', victory: 'Zafer', elim: 'Elenme', flag: 'Bayrak', maptheme: 'Harita teması',
});

/** Kalan süre metni: gün / saat / dakika ("6 gün", "5 sa 10 dk", "12 dk"). Bozuk / bitmiş süre "1 dk". */
export function timeLeftText(ms) {
  const m = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d >= 2) return `${d} gün`;
  if (d === 1) return `1 gün ${h} sa`;
  if (h > 0) return `${h} sa ${m % 60} dk`;
  return `${Math.max(1, m)} dk`;
}

const usd = (n) => `$${Number(n).toFixed(2)}`;

/** Kozmetik kimliklerinden gösterim satırları + (hepsinin fiyatı biliniyorsa) toplam Jeton karşılığı. */
export function giftInfo(ids) {
  const rows = [];
  let value = 0;
  let allPriced = true;
  for (const id of Array.isArray(ids) ? ids : []) {
    const c = getCosmetic(id);
    if (!c) continue;
    rows.push({ id, name: c.name, rarity: RARITY_TR[c.rarity] || '', type: TYPE_TR[c.type] || '', price: c.price > 0 ? c.price : 0 });
    if (c.price > 0) value += c.price; else allPriced = false;
  }
  return { rows, value: rows.length > 0 && allPriced ? value : null };
}

function giftLines(rows) {
  return rows.map((r) => `• ${r.name}${r.type || r.rarity ? ` (${[r.type, r.rarity].filter(Boolean).join(', ')})` : ''}`);
}

/** "Nadir" gibi baskın nadirlik adıyla kısa içerik özeti: "450 Jeton + 3 Nadir ürün" / "400 Jeton + 2 ürün". */
function giftSummary(tokens, rows) {
  if (rows.length === 0) return `${tokens} Jeton`;
  const names = new Set(rows.map((r) => r.rarity));
  const word = names.size === 1 && [...names][0] ? `${[...names][0]} ürün` : 'ürün';
  return `${tokens} Jeton + ${rows.length} ${word}`;
}

/**
 * Gösterilecek teklifler, ÖNCELİK SIRASIYLA.
 * @param {object} offers  world.getOffers() çıktısı
 * @param {{adsRemoved?:boolean, now?:number}} [ctx]
 * @returns {Array<{id:string, product:string|null, tab:string, tone:string, title:string, content:string, meta:string, label2:string, label3:string, detail:{heading:string, lines:string[], value:number|null, price:number, buyLabel:string}}>}
 */
export function cardOffers(offers, ctx = {}) {
  const now = Number.isFinite(ctx.now) ? ctx.now : 0;
  const out = [];
  const o = offers && typeof offers === 'object' ? offers : null;
  const live = !!o && o.enabled === true;

  if (live && o.starter && o.starter.available && !o.starter.bought) {
    const g = giftInfo(o.starter.gifts);
    const left = o.starter.daysLeft > 0 ? (o.starter.daysLeft === 1 ? 'son gün' : `${o.starter.daysLeft} gün kaldı`) : 'sınırlı süre';
    const content = giftSummary(o.starter.tokens, g.rows);
    const value = g.value === null ? null : o.starter.tokens + g.value;
    out.push({
      id: 'starter', product: OFFERS.starter.id, tab: 'offers', tone: 'season', title: 'BAŞLANGIÇ PAKETİ', content,
      meta: `${usd(o.starter.priceUSD)}  •  ${left}`,
      detail: {
        heading: 'BAŞLANGIÇ PAKETİ', price: o.starter.priceUSD, value, buyLabel: 'SATIN AL',
        lines: [`${o.starter.tokens} Jeton`, ...giftLines(g.rows), 'Tek seferlik. Teklif ilk girişten sonra ' + OFFERS.starter.windowDays + ' gün açıktır.', 'Ürünler hesabına eklenir; kuşanmayı sen seçersin.'],
      },
    });
  }

  if (live && o.weekly && o.weekly.available && !o.weekly.bought) {
    const g = giftInfo(o.weekly.gifts);
    const content = giftSummary(o.weekly.tokens, g.rows);
    const value = g.value === null ? null : o.weekly.tokens + g.value;
    out.push({
      id: 'weekly', product: OFFERS.weekly.id, tab: 'offers', tone: 'quests', title: 'HAFTALIK TEKLİF', content,
      meta: `${usd(o.weekly.priceUSD)}  •  ${timeLeftText((o.weekly.endsAt || 0) - now)} kaldı`,
      detail: {
        heading: 'HAFTALIK TEKLİF', price: o.weekly.priceUSD, value, buyLabel: 'SATIN AL',
        lines: [`${o.weekly.tokens} Jeton`, ...giftLines(g.rows), 'Her hafta Pazartesi 00:00 (Türkiye saati) yenilenir; haftada bir alınır.', 'Ürünler hesabına eklenir; kuşanmayı sen seçersin.'],
      },
    });
  }

  if (live && o.salary && o.salary.enabled && o.salary.canBuy) {
    const s = o.salary;
    const total = s.instant + s.daily * s.cycleDays;
    out.push({
      id: 'salary', product: OFFERS.salary.id, tab: 'offers', tone: 'store', title: s.renewing ? 'MAAŞ KARTI (YENİLE)' : 'MAAŞ KARTI',
      content: `${s.instant} Jeton + günde ${s.daily} Jeton`,
      meta: s.renewing ? `${usd(s.priceUSD)}  •  ${s.daysLeft} gün kaldı` : `${usd(s.priceUSD)}  •  ${s.cycleDays} gün`,
      detail: {
        heading: 'MAAŞ KARTI', price: s.priceUSD, value: null, buyLabel: s.renewing ? 'YENİLE' : 'SATIN AL',
        lines: [
          `${s.instant} Jeton hemen`, `${s.cycleDays} gün boyunca her gün ${s.daily} Jeton (toplam ${total} Jeton)`,
          'Kaçırılan günlükler birikir, kaybolmaz.', 'Abonelik değildir; kendiliğinden yenilenmez.',
        ],
      },
    });
  }

  if (!ctx.adsRemoved) {
    const price = STORE_CONFIG.removeAds.priceUSD;
    out.push({
      id: 'removeAds', product: STORE_CONFIG.removeAds.id, tab: 'tokens', tone: 'store', title: 'REKLAMSIZ PAKET',
      content: `Reklamsız + günde ${STORE_CONFIG.supporterDailyTokens} Jeton`, meta: `${usd(price)}  •  tek sefer`,
      detail: {
        heading: 'REKLAMSIZ PAKET', price, value: null, buyLabel: 'SATIN AL',
        lines: [
          'Geçiş reklamı yok; ödüller reklamsız, otomatik verilir.', `Her gün ${STORE_CONFIG.supporterDailyTokens} Jeton.`,
          'İlk 3 maçta XP x2.', 'Destekçi amblem, çerçeve ve unvanı.', 'Tek seferlik, kalıcıdır.',
        ],
      },
    });
  }

  for (const d of out) {
    d.label2 = `${d.title}\n${d.meta}`;
    d.label3 = `${d.title}\n${d.content}\n${d.meta}`;
  }
  return out;
}

/** Detay penceresi gövde metni (düz metin; emoji / ünlem yok). */
export function detailBody(d) {
  const lines = [`Fiyat: ${usd(d.detail.price)}`, '', ...d.detail.lines];
  if (d.detail.value !== null && d.detail.value > 0) lines.push('', `Mağaza karşılığı: ${String(d.detail.value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} Jeton`);
  return lines.join('\n');
}
