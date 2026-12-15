// =====================================================================
// VANTAGE: World PvP - js/ui/AgeGateUi.js
// YAŞ KAPISI penceresi (Revizyon 92). Nötr soru; iki düğme eşit ağırlıkta. 13 yaş altı oyuna alınmaz.
// Pencere cevaplanmadan kapatılırsa (Android GERİ) çağıran sahne yeniden açar (bkz. AuthScene._ageGuard).
// Yazı: hitapsız, edilgen; "TAMAM / İPTAL" düğmesi yok.
// =====================================================================
export const AGE_TEXT = Object.freeze({
  title: 'YAŞ DOĞRULAMA',
  ask: 'Bu oyun savaş temalıdır ve 13 yaş ve üzeri oyuncular içindir.\nOyuncu 13 yaşında veya daha büyük müdür?',
  yes: '13 YAŞ VE ÜZERİ',
  no: '13 YAŞ ALTI',
  ask16: 'Reklamlar yaşa göre ayarlanır.\nOyuncu 16 yaşında veya daha büyük müdür?',
  yes16: '16 YAŞ VE ÜZERİ',
  no16: '13-15 YAŞ',
  blockedTitle: 'OYUN KULLANILAMIYOR',
  blocked: 'Bu oyun 13 yaş altı oyuncular için uygun değildir.',
  close: 'KAPAT',
});

/**
 * @param {import('./Modal.js').ModalHost} modal
 * @param {import('../systems/AgeGate.js').AgeGate} gate
 * @param {{onDone:()=>void}} cb  yaş uygunsa çağrılır
 */
export function openAgeGate(modal, gate, cb = {}) {
  if (gate.isBlocked()) {
    modal.info({ title: AGE_TEXT.blockedTitle, body: AGE_TEXT.blocked, okLabel: AGE_TEXT.close });
    return;
  }
  modal.confirm({
    title: AGE_TEXT.title,
    body: AGE_TEXT.ask,
    yesLabel: AGE_TEXT.yes,
    noLabel: AGE_TEXT.no,
    onYes: () => {
      gate.answer(true);
      modal.confirm({
        title: AGE_TEXT.title,
        body: AGE_TEXT.ask16,
        yesLabel: AGE_TEXT.yes16,
        noLabel: AGE_TEXT.no16,
        onYes: () => { gate.setUnder16(false); if (cb.onDone) cb.onDone(); },
        onNo: () => { gate.setUnder16(true); if (cb.onDone) cb.onDone(); },
      });
    },
    onNo: () => {
      gate.answer(false);
      modal.info({ title: AGE_TEXT.blockedTitle, body: AGE_TEXT.blocked, okLabel: AGE_TEXT.close });
    },
  });
}
