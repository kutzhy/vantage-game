// =====================================================================
// VANTAGE: World PvP - js/systems/AdPolicy.js
// GEÇİŞ REKLAMI KARAR MANTIĞI (Revizyon 92, saf sınıf; Phaser / ağ gerektirmez, testlerde doğrudan denenir).
//   - Her `everyMatches` maçta 1; yeni oyuncuya `graceMatches` maç muafiyet (hesabın toplam maç sayısına göre)
//   - Oturumdaki ilk reklam `firstDelayMs` sonra; iki reklam arası `minGapMs`; oturum başına `maxPerSession`
//   - Yalnızca config.INTERSTITIAL.placements içindeki yerlerde; Destekçi, yaş kapısı, rıza, kill switch engeller
//   - `menu_return`, yalnızca maç bitince KURULAN ("armed") tek bir menü dönüşünde geçerlidir (mağaza çıkışı vb. asla)
// =====================================================================
import { INTERSTITIAL } from '../config.js';

export class InterstitialPolicy {
  /** @param {{now?:()=>number, cfg?:object}} [opts] */
  constructor(opts = {}) {
    this.now = opts.now || (() => Date.now());
    this.cfg = opts.cfg || INTERSTITIAL;
    this.sessionStart = this.now();
    this.matchesSinceAd = 0;
    this.shownThisSession = 0;
    this.lastShownAt = 0;
    this.menuArmed = false;
  }

  /** Maç bitti: sayaç artar, menü dönüşü kurulur. */
  noteMatchEnd() {
    this.matchesSinceAd += 1;
    this.menuArmed = true;
  }

  /** Menüye varış tüketildi (reklam gösterilsin ya da gösterilmesin): bir sonraki varış maç sonrası değildir. */
  consumeMenuArrival() {
    const was = this.menuArmed;
    this.menuArmed = false;
    return was;
  }

  /** Reklam gösterildi (sayaçlar sıfırlanır). */
  noteShown() {
    this.matchesSinceAd = 0;
    this.shownThisSession += 1;
    this.lastShownAt = this.now();
  }

  /**
   * @param {string} placement 'match_end' | 'menu_return'
   * @param {{adsRemoved?:boolean, ageOk?:boolean, consentOk?:boolean, flagOff?:boolean, lifetimeMatches?:number, inMatch?:boolean, busy?:boolean}} ctx
   * @returns {{ok:boolean, reason?:string}}
   */
  check(placement, ctx = {}) {
    const c = this.cfg;
    if (!c.placements.includes(placement)) return { ok: false, reason: 'bad_placement' };
    if (ctx.flagOff) return { ok: false, reason: 'flag_off' };
    if (ctx.adsRemoved) return { ok: false, reason: 'supporter' };
    if (!ctx.ageOk) return { ok: false, reason: 'age' };
    if (!ctx.consentOk) return { ok: false, reason: 'consent' };
    if (ctx.inMatch) return { ok: false, reason: 'in_match' };
    if (ctx.busy) return { ok: false, reason: 'busy' };
    if ((ctx.lifetimeMatches || 0) <= c.graceMatches) return { ok: false, reason: 'grace' };
    if (this.matchesSinceAd < c.everyMatches) return { ok: false, reason: 'not_due' };
    if (this.shownThisSession >= c.maxPerSession) return { ok: false, reason: 'session_max' };
    const t = this.now();
    if (t - this.sessionStart < c.firstDelayMs) return { ok: false, reason: 'first_delay' };
    if (this.lastShownAt && t - this.lastShownAt < c.minGapMs) return { ok: false, reason: 'min_gap' };
    if (placement === 'menu_return' && !this.menuArmed) return { ok: false, reason: 'not_armed' };
    return { ok: true };
  }
}
