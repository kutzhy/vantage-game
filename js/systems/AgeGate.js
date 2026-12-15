// =====================================================================
// VANTAGE: World PvP - js/systems/AgeGate.js
// YAŞ KAPISI (Revizyon 92): nötr, tek soru: "13 yaşında veya daha büyük müsünüz?"
// 13 yaş altı oyuna ALINMAZ (askeri tema; çocuk uygulaması DEĞİL, Play hedef kitle 13+). Cevap cihazda saklanır.
// Not: cihaz verisi silinirse soru yeniden sorulur; sunucu tarafı yaş doğrulaması YOKTUR (dürüst sınır).
// 13-15 yaşındaki oyuncu (isteğe bağlı ikinci soru) için reklam isteği kişiselleştirmesiz yapılır (AdMob: tagForUnderAgeOfConsent).
// =====================================================================
const KEY = 'vantage_age_gate_v1';

export const AGE_GATE = Object.freeze({
  enabled: false,      // R92 karar: yaş kapısı KAPALI (yasal zorunluluk yok). true yapılırsa giriş ekranında sorulur.
  adultAge: 13,        // oyuna girmek için asgari yaş
  personalizedAge: 16, // altı: kişiselleştirilmemiş reklam (GDPR-K ülkeye göre 13-16 arası; en temkinli değer)
});

function safeStorage(storage) {
  if (storage) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; }
}

export class AgeGate {
  /** @param {{storage?:Storage}} [opts] */
  constructor(opts = {}) {
    this.storage = safeStorage(opts.storage);
    this.enabled = opts.enabled !== undefined ? opts.enabled === true : AGE_GATE.enabled === true;
    this._mem = null;
  }

  _read() {
    if (this._mem) return this._mem;
    try {
      const raw = this.storage && this.storage.getItem(KEY);
      const v = raw ? JSON.parse(raw) : null;
      if (v && (v.state === 'ok' || v.state === 'blocked')) this._mem = v;
    } catch (_) { /* bozuk kayıt: yeniden sorulur */ }
    return this._mem;
  }

  _write(v) {
    this._mem = v;
    try { if (this.storage) this.storage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* yoksay */ }
  }

  /** 'ok' | 'blocked' | null (henüz cevaplanmadı) */
  state() { const v = this._read(); return v ? v.state : null; }
  isOk() { return !this.enabled || this.state() === 'ok'; }
  isBlocked() { return this.enabled && this.state() === 'blocked'; }

  /** @param {boolean} adult 13 veya üzeri mi */
  answer(adult) { this._write({ state: adult ? 'ok' : 'blocked', at: Date.now(), under16: false }); }

  /** İsteğe bağlı: 13-15 yaş bandı bildirimi (kişiselleştirmesiz reklam). */
  setUnder16(flag) {
    const v = this._read();
    if (v && v.state === 'ok') this._write({ ...v, under16: flag === true });
  }

  /** Reklam isteği kişiselleştirmesiz mi olmalı? */
  nonPersonalized() { const v = this._read(); return this.enabled && !!(v && v.under16); }
}
