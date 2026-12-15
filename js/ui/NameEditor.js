// =====================================================================
// VANTAGE: World PvP - js/ui/NameEditor.js
// KOMUTAN ADI DEĞİŞTİRME AKIŞI (Revizyon 53): Ana Menü ve Profil ekranı AYNI akışı kullanır, anlaşılır adımlarla:
//   1) BEDEL / KURAL penceresi: şu anki ad, kurallar (uzunluk, izinli karakterler), ücretsiz mi Jeton mu açıkça yazılır.
//      Jeton yetmiyorsa "JETON AL" ile Mağaza'ya gider.
//   2) AD SORUSU: kuralları ve bedeli yazan açıklamalı giriş kutusu (cihazın kendi giriş penceresi).
//   3) HATA: kısacık bir bildirim yerine pencere: nedeni yazar, "TEKRAR DENE" yazdığın adı kutuda geri getirir.
//   4) KAYIT: sunucuda doğrulanır / kaydedilir; başarıda yeni ad ve (varsa) düşen Jeton bildirilir.
// Sunucu kuralları DEĞİŞMEDİ (ilk değişiklik ücretsiz, sonrası STORE_CONFIG.nameChange.price Jeton); burası yalnızca arayüzdür.
// =====================================================================
import { STORE_CONFIG } from '../config.js';
import { NAME_RULES, validateName, nameReasonText } from '../data/names.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { fadeTo } from '../utils/Transitions.js';
import { openTextInput } from './InputModal.js';

/** Kural cümlesi (pencerede ve giriş kutusunda ortak). */
export function nameRulesText() {
  return `${NAME_RULES.minLength}-${NAME_RULES.maxLength} karakter; harf, rakam, boşluk, nokta, alt çizgi, tire. Küfür / hakaret içeren adlar kabul edilmez.`;
}

/** Bedel cümlesi: sıradaki değişikliğin bedeli (0 = ücretsiz). */
export function nameCostLine(cost, price = STORE_CONFIG.nameChange.price) {
  return cost === 0
    ? `İlk isim değişikliğin ÜCRETSİZ. Sonraki her değişiklik ${price} Jeton.`
    : `Bu değişiklik ${cost} Jeton.`;
}

export class NameEditor {
  /**
   * @param {{scene:Phaser.Scene, world:object, modal:object, toasts:object, audio?:object, canStart?:()=>boolean, onDone?:()=>void}} o
   */
  constructor(o) {
    this.scene = o.scene;
    this.world = o.world;
    this.modal = o.modal;
    this.toasts = o.toasts;
    this.audio = o.audio || null;
    this.canStart = o.canStart || (() => true);
    this.onDone = o.onDone || (() => {});
    this.renaming = false;
  }

  _cost() {
    const p = this.world.profile;
    return Number.isInteger(p.nameChangeCost) ? p.nameChangeCost : 0;
  }

  /** 1. adım: bedel + kural penceresi (Jeton yetmiyorsa Mağaza yönlendirmesi). */
  start() {
    if (this.renaming || !this.modal || this.modal.isOpen || !this.canStart()) return false;
    const p = this.world.profile;
    const cost = this._cost();
    if (cost > 0 && p.tokens < cost) {
      this.modal.confirm({
        title: 'YETERSİZ JETON',
        body: `İsim değişikliği ${cost} Jeton. Sende ${formatNumber(p.tokens)} Jeton var.`,
        yesLabel: 'JETON AL',
        noLabel: 'KAPAT',
        onYes: () => { if (this.canStart()) fadeTo(this.scene, 'StoreScene', { tab: 'tokens' }); },
      });
      return true;
    }
    const cur = p.name || 'Komutan';
    // Revizyon 58: bedel gövde yazısında değil, AYRI satırda ve Jeton rozetiyle (gövde sonundaki boş satır yer ayırır)
    this.modal.confirm({
      title: 'KOMUTAN ADINI DEĞİŞTİR',
      body: `Şu anki ad: ${cur}\n\nYeni ad: ${nameRulesText()}${cost > 0 ? `\nJeton: ${formatNumber(p.tokens)}.` : '\nİlk değişiklik ücretsiz; sonrası Jeton ister.'}\n\n`,
      yesLabel: 'DEVAM ET',
      noLabel: 'VAZGEÇ',
      onYes: () => this.ask(cur),
    });
    if (typeof this.modal.costRow === 'function') this.modal.costRow(cost);
    return true;
  }

  /** 2. adım: açıklamalı giriş kutusu. `def` kutuda hazır görünen ad. */
  ask(def) {
    const cost = this._cost();
    openTextInput(this.scene, {
      title: 'YENİ KOMUTAN ADI',
      hint: `${NAME_RULES.minLength}-${NAME_RULES.maxLength} karakter: harf, rakam, boşluk . _ -   ${cost === 0 ? 'Bedel: ÜCRETSİZ (ilk değişiklik)' : `Bedel: ${cost} Jeton`}`,
      placeholder: 'Komutan adı', initial: def, max: NAME_RULES.maxLength, min: 1, audio: this.audio, confirmLabel: 'KAYDET',
      onSubmit: (v) => this.submit(v),
    });
  }

  /** 3. adım: yerel doğrulama + sunucu kaydı. Hata ise pencere (TEKRAR DENE). */
  async submit(input) {
    const v = validateName(input);
    if (!v.ok) {
      this._fail(v.reason, input);
      return;
    }
    this.renaming = true;
    try {
      const res = await this.world.renameCommander(v.name);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        this.toasts.show(res.paid > 0 ? `Yeni isim: ${res.name} (-${res.paid} Jeton)` : `Yeni isim: ${res.name} (ücretsiz)`, 'good');
        this.onDone();
      } else {
        const reason = res && res.reason;
        if (reason === 'same_name') this.toasts.show(nameReasonText(reason), 'info');
        else this._fail(reason, input);
      }
    } finally {
      this.renaming = false;
    }
  }

  /** Neden yazan pencere: yazdığın adı geri getirerek tekrar sorar (ad kural dışıysa kuralı da hatırlatır). */
  _fail(reason, input) {
    const rule = ['name_empty', 'name_too_short', 'name_too_long', 'name_chars', 'name_blocked'].includes(reason);
    if (!this.modal || this.modal.isOpen) {
      this.toasts.show(nameReasonText(reason), 'warn');
      return;
    }
    this.modal.confirm({
      title: 'İSİM KABUL EDİLMEDİ',
      body: `${nameReasonText(reason)}${rule ? `\n\nKural: ${nameRulesText()}` : ''}`,
      yesLabel: 'TEKRAR DENE',
      noLabel: 'VAZGEÇ',
      onYes: () => this.ask(typeof input === 'string' && input.trim() ? input.trim() : this.world.profile.name),
    });
  }
}
