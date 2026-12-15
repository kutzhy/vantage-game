// =====================================================================
// VANTAGE: World PvP - js/data/chat.js
// KLAN SOHBETİ ORTAK VERİSİ (Revizyon 70, Bölüm 7B Tur 2B1). Sunucu + istemci ortak, Phaser / DOM yok.
//   - Kurallar (uzunluk, saklanan son mesaj sayısı, mesaj aralığı)
//   - Hızlı mesajlar (sabit liste; sunucu yalnız kimliği alır, metni kendisi koyar)
//   - Küfür filtresi: ALIMDA yıldızlama (gönderim engellenmez). Aynı kara liste ad doğrulamasıyla ortaktır (names.js).
// ÖNEMLİ SINIR: yalnızca en bariz kelimeleri yakalar; yetkili bir moderasyon sistemi DEĞİLDİR (Şikayet: Tur 2B2).
// =====================================================================
import { isBlockedName } from './names.js';

export const CHAT_RULES = Object.freeze({
  maxLen: 200,        // karakter
  keep: 50,           // klan başına saklanan son mesaj
  minGapMs: 1500,     // aynı hesabın iki mesajı arası
  burst: 8,           // 20 sn içinde en çok bu kadar mesaj
  burstWindowMs: 20000,
  pollMs: 3000,       // sohbet ekranı açıkken yenileme
});

/** Hızlı mesajlar: id -> metin. */
export const QUICK_MESSAGES = Object.freeze([
  Object.freeze({ id: 'gg', text: 'GG' }),
  Object.freeze({ id: 'gj', text: 'İyi oyun' }),
  Object.freeze({ id: 'help', text: 'Yardım!' }),
  Object.freeze({ id: 'thanks', text: 'Teşekkürler' }),
  Object.freeze({ id: 'attack', text: 'Saldırıya geçiyoruz' }),
  Object.freeze({ id: 'defend', text: 'Savunmaya geçin' }),
  Object.freeze({ id: 'ready', text: 'Hazırım' }),
  Object.freeze({ id: 'wait', text: 'Bekleyin' }),
]);

export function quickText(id) {
  const q = QUICK_MESSAGES.find((m) => m.id === id);
  return q ? q.text : null;
}

/** Gönderilecek metni temizler: kontrol karakterleri / köşeli işaretler atılır, boşluklar sadeleşir, uzunluk sınırlanır. */
export function cleanChatText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_RULES.maxLen);
}

/**
 * Küfür filtresi: kara listedeki sözcükleri yıldızlar (her harf *). Sözcük sözcük bakılır; harf kıvrımları (ı/i, 0/o ...) names.js ile ortak.
 * @param {string} text
 * @param {boolean} [enabled=true]  false ise metin olduğu gibi döner
 */
export function maskProfanity(text, enabled = true) {
  const s = String(text == null ? '' : text);
  if (!enabled) return s;
  return s.split(/(\s+)/).map((tok) => {
    if (!tok || /^\s+$/.test(tok)) return tok;
    return isBlockedName(tok) ? '*'.repeat([...tok].length) : tok;
  }).join('');
}
