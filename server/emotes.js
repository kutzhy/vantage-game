// =====================================================================
// VANTAGE: World PvP - server/emotes.js
// ASKERİ İŞARET (emote) merkezi: bekleme süresi + oyuncu kamera kutuları + alıcı listesi.
// Ağdan ve zamandan bağımsızdır (oyun zamanı dışarıdan verilir) -> doğrudan test edilir.
//
//   - Bekleme: gönderen başına 8 sn (oyun zamanı). SADECE başarılı gönderim bekleme başlatır;
//     reddedilen istek (bekleme, sahip değil) beklemeyi uzatmaz.
//   - Sahiplik: ücretsiz 4 işaret herkese açık; diğerleri hesabın ownedEmotes listesinde olmalı.
//   - Kamera: view:report ile gelen kutu normalizeView ile doğrulanır / kırpılır.
// =====================================================================
import { EMOTE_COOLDOWN_MS, sanitizeEmoteId, canUseEmote, emoteLeftMs } from '../js/data/emotes.js';
import { normalizeView, emoteRecipients } from './eventFilter.js';

export class EmoteHub {
  constructor() {
    /** sahip -> bir sonraki izinli oyun zamanı (ms) */
    this.readyAt = new Map();
    /** sahip -> son bildirilen kamera kutusu (normalize) */
    this.views = new Map();
  }

  /** Kamera kutusunu kaydeder. Geçersizse eski değer korunur ve false döner. */
  setView(owner, raw) {
    const v = normalizeView(raw);
    if (!v) return false;
    this.views.set(owner, v);
    return true;
  }

  getView(owner) {
    return this.views.get(owner) || null;
  }

  leftMs(owner, now) {
    return emoteLeftMs(this.readyAt.get(owner), now);
  }

  /**
   * Gönderme denemesi. Başarılıysa beklemeyi başlatır.
   * @returns {{ok:true, id:string, readyAt:number}|{ok:false, reason:string, leftMs?:number}}
   */
  tryUse(owner, rawId, owned, now) {
    const id = sanitizeEmoteId(rawId);
    if (!id) return { ok: false, reason: 'invalid_payload' };
    if (!canUseEmote(id, owned)) return { ok: false, reason: 'emote_not_owned' };
    const left = this.leftMs(owner, now);
    if (left > 0) return { ok: false, reason: 'emote_cooldown', leftMs: left };
    const readyAt = now + EMOTE_COOLDOWN_MS;
    this.readyAt.set(owner, readyAt);
    return { ok: true, id, readyAt };
  }

  /** Bu gönderenin işaretini alacak sahip numaraları (insan, bağlı oyuncular arasından). */
  recipients(map, sender, humanOwners) {
    const viewers = humanOwners.map((owner) => ({ owner, view: this.views.get(owner) || null }));
    return emoteRecipients({ map, sender, viewers });
  }
}
