// =====================================================================
// VANTAGE: World PvP - js/ui/PlayerActions.js
// OYUNCU KARTI EYLEMLERİ (Revizyon 71, Bölüm 7B Tur 2B2): arkadaşlık + ŞİKAYET + ENGELLE + SUSTUR akışları.
//   Şikayet : neden (Hile / Küfür / Uygunsuz isim / Diğer) + isteğe bağlı kısa not (200) + "ŞİKAYET ET" ya da "ŞİKAYET ET VE ENGELLE".
//             Şikayet eden karşı tarafa HİÇBİR yerde görünmez (sunucu yalnız pid ile kaydeder).
//   Engelle : onay penceresi; arkadaşlık, istek, davet ve sohbet iki yönlü kesilir. Geri alma: SOSYAL > ENGELLENENLER ya da kart.
//   Sustur  : onaysız, OTURUMLUK; yalnız susturanın sohbetinde etkili.
// Hepsi sunucu kurallarıdır; burası yalnızca sorar, ister ve sonucu bildirir.
// =====================================================================
import { NET_EVENTS } from '../config.js';
import { THEME, THEME_CSS } from './Theme.js';
import { COLORS, text, rect, button } from './Widgets.js';
import { reasonText } from '../scenes/SocialScene.js';
import { openTextInput } from './InputModal.js';

export const REPORT_REASON_LIST = Object.freeze([
  Object.freeze({ id: 'cheat', label: 'HİLE' }),
  Object.freeze({ id: 'abuse', label: 'KÜFÜR / HAKARET' }),
  Object.freeze({ id: 'name', label: 'UYGUNSUZ İSİM' }),
  Object.freeze({ id: 'other', label: 'DİĞER' }),
]);
export const REPORT_NOTE_MAX = 200;

const FRIEND_MSG = { sent: 'Arkadaşlık isteği gönderildi.', friends: 'Artık arkadaşsınız.', removed: 'Arkadaşlıktan çıkarıldı.', cancelled: 'İstek geri alındı.' };
const BLOCK_REASONS = { already_reported: 'Bu oyuncuyu son 24 saatte zaten şikayet ettin.', too_many_reports: 'Bugünlük şikayet sınırına ulaştın.', bad_reason: 'Neden seçmelisin.', already_blocked: 'Zaten engelli.', not_blocked: 'Bu oyuncu engelli değil.', blocked_full: 'Liste dolu.' };
const why = (r) => BLOCK_REASONS[r] || reasonText(r);

/** Şikayet penceresi: radyo (4 neden) + not düğmesi + üç eylem. onSubmit(reason, note, block). */
export function openReportModal(scene, { name, audio, onSubmit }) {
  const W = scene.scale.width; const H = scene.scale.height;
  const pw = Math.min(W - 16, 420);
  const ph = Math.min(H - 6, 36 + REPORT_REASON_LIST.length * 38 + 40 + 44 + 44 + 14);
  const px = Math.round((W - pw) / 2); const py = Math.round((H - ph) / 2);
  const parts = [];
  const add = (o) => { parts.push(o); return o; };
  const st = { reason: null, note: '' };
  const dim = add(rect(scene, 0, 0, W, H, THEME.shadow, 0.8, 90)); dim.setInteractive();
  add(rect(scene, px, py, pw, ph, COLORS.panel, 1, 91, THEME.line));
  add(text(scene, px + 14, py + 10, `ŞİKAYET: ${name}`, 15, THEME_CSS.goldSoft, true, 92));
  const radios = REPORT_REASON_LIST.map((r, i) => {
    const y = py + 36 + i * 38;
    const bg = add(rect(scene, px + 14, y, pw - 28, 32, THEME.card, 1, 92, THEME.line));
    const dot = add(rect(scene, px + 24, y + 11, 10, 10, THEME.btn, 1, 93, THEME.line));
    add(text(scene, px + 44, y + 16, r.label, 13, THEME_CSS.text, true, 93).setOrigin(0, 0.5));
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerdown', () => { st.reason = r.id; radios.forEach((q) => { q.bg.setStrokeStyle(1, q.id === r.id ? THEME.gold : THEME.line, 1); q.dot.setFillStyle(q.id === r.id ? THEME.gold : THEME.btn, 1); }); refresh(); });
    return { id: r.id, bg, dot };
  });
  let y = py + 36 + REPORT_REASON_LIST.length * 38 + 4;
  const noteBtn = button(scene, 'KISA NOT EKLE (İSTEĞE BAĞLI)', pw - 28, 34, () => {
    openTextInput(scene, {
      title: 'ŞİKAYET NOTU', hint: 'İsteğe bağlı kısa not. Boş bırakabilirsin.', placeholder: 'Ne oldu?', max: REPORT_NOTE_MAX, min: 0, initial: st.note, audio, depth: 130,
      onSubmit: (v) => { st.note = v; noteBtn.setLabel(st.note ? `NOT: ${st.note.slice(0, 28)}${st.note.length > 28 ? '…' : ''}` : 'KISA NOT EKLE (İSTEĞE BAĞLI)'); },
    });
  }, { depth: 93, size: 11, audio });
  noteBtn.setPos(px + 14, y); parts.push(noteBtn.bg, noteBtn.txt); y += 40;
  const half = Math.floor((pw - 28 - 6) / 2);
  const close = () => parts.forEach((o) => o && o.destroy && o.destroy());
  const send = button(scene, 'ŞİKAYET ET', half, 38, () => { if (st.reason) { close(); onSubmit(st.reason, st.note, false); } }, { depth: 93, size: 12, audio });
  const sendB = button(scene, 'ŞİKAYET ET VE ENGELLE', half, 38, () => { if (st.reason) { close(); onSubmit(st.reason, st.note, true); } }, { depth: 93, size: 11, audio });
  send.setPos(px + 14, y); sendB.setPos(px + 14 + half + 6, y);
  parts.push(send.bg, send.txt, sendB.bg, sendB.txt);
  const cancel = button(scene, 'VAZGEÇ', pw - 28, 38, close, { depth: 93, size: 12, audio });
  cancel.setPos(px + 14, y + 44); parts.push(cancel.bg, cancel.txt);
  function refresh() { for (const b of [send, sendB]) if (b.setEnabled) b.setEnabled(!!st.reason); }
  refresh();
  return { close, state: st, parts, send, sendB };
}

/**
 * Kart eylemini çalıştırır.
 * @param {{scene:object, world:object, modal:object, toasts:object, audio?:object, onDone?:()=>void}} ctx
 * @param {object} card  sunucunun oyuncu kartı (pid, name ...)
 * @param {string} action request|accept|cancel|remove|report|block|unblock|mute|unmute
 */
export async function runPlayerAction(ctx, card, action) {
  const { world, modal, toasts } = ctx;
  const done = (m) => { if (m) toasts.show(m, 'info'); if (ctx.onDone) ctx.onDone(); };
  const call = (ev, payload) => world.social(ev, payload);
  if (['request', 'accept', 'cancel', 'remove'].includes(action)) {
    const go = async () => { const r = await call(NET_EVENTS.SOCIAL_FRIEND_ACT, { action, key: card.pid }); done(r.ok ? (FRIEND_MSG[r.result] || 'Tamam.') : why(r.reason)); };
    if (action === 'remove') modal.confirm({ title: 'ARKADAŞLIKTAN ÇIK', body: `${card.name} arkadaş listenden çıkarılacak.`, yesLabel: 'ÇIKAR', noLabel: 'VAZGEÇ', danger: true, onYes: go });
    else await go();
    return;
  }
  if (action === 'block') {
    modal.confirm({
      title: 'OYUNCUYU ENGELLE', danger: true, yesLabel: 'ENGELLE', noLabel: 'VAZGEÇ',
      body: `${card.name} engellenecek.\n\nArkadaşlık ve bekleyen istekler silinir. Birbirinize istek ya da davet gönderemezsiniz. Sohbette birbirinizin mesajlarını görmezsiniz.\n\nEngeli SOSYAL > ENGELLENENLER listesinden kaldırabilirsin.`,
      onYes: async () => { const r = await call(NET_EVENTS.SOCIAL_BLOCK, { action: 'block', key: card.pid }); done(r.ok ? `${card.name} engellendi.` : why(r.reason)); },
    });
    return;
  }
  if (action === 'unblock' || action === 'unmute' || action === 'mute') {
    const r = await call(NET_EVENTS.SOCIAL_BLOCK, { action, key: card.pid });
    done(r.ok ? { unblock: 'Engel kaldırıldı.', unmute: 'Susturma kaldırıldı.', mute: `${card.name} bu oturum için susturuldu.` }[action] : why(r.reason));
    return;
  }
  if (action === 'report') {
    openReportModal(ctx.scene, {
      name: card.name, audio: ctx.audio,
      onSubmit: async (reason, note, block) => {
        const r = await call(NET_EVENTS.SOCIAL_REPORT, { key: card.pid, reason, note, block });
        if (r.ok) done(block && r.blocked ? 'Şikayetin alındı ve oyuncu engellendi.' : 'Şikayetin alındı. Teşekkürler.');
        else if (r.reason === 'already_reported' && block && r.blocked) done('Zaten şikayet etmiştin; oyuncu engellendi.');
        else done(why(r.reason));
      },
    });
  }
}
