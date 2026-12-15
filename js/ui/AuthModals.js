// =====================================================================
// VANTAGE: World PvP - js/ui/AuthModals.js
// Revizyon 56: Giriş / hesap pencereleri (ModalHost üzerinde; Giriş, Ayarlar, Menü ve Mağaza ortak kullanır).
//   - recoveryShow  (5A): Kurtarma Kodu 10 hane, 5+5 iki blok, geniş aralıklı; altında TAM GENİŞLİKTE "KOPYALA" (basınca 2 sn "KOPYALANDI").
//   - recoveryEntry (5A): kodu girme ekranı: aynı 5+5 bloklar, YAPIŞTIR / YAZ, kod geçerli olunca GİR açılır.
//   - guestWarning  (4B): "Misafir hesap bu cihaza bağlı. Silinirse ilerleme kaybolur." SONRA / ŞİMDİ BAĞLA; cihazda BİR KEZ.
//   - runLinkFlow   (6B): İKİ ADIMLI bağlama: "Bu hesaba bağlanacak: [adres]" onayı -> "BAĞLANDI" sonuç penceresi.
// Renk / parlama yok; uyarı dili sakin (kırmızı alarm yok).
// =====================================================================
import { COLORS, text, title as titleText, rect, button } from './Widgets.js';
import { THEME, THEME_CSS } from './Theme.js';
import { PAL, PAL_CSS } from './Plates.js';
import { authReasonText, normalizeRecoveryInput, recoveryBlocks, RECOVERY_LENGTH } from '../systems/Auth.js';
import { openTextInput } from './InputModal.js';

const PAD = 16;
const HEAD_H = 46;
export const COPY_FEEDBACK_MS = 2000;
export const GUEST_WARN_TITLE = 'MİSAFİR HESAP';
export const GUEST_WARN_BODY = 'Misafir hesap bu cihaza bağlı. Silinirse ilerleme kaybolur.\n\n' +
  'Hesabını bağlarsan ilerlemen güvende olur; telefon değiştirsen de geri gelir.';
export const GUEST_WARN_SHORT = 'Misafir hesap bu cihaza bağlı. Silinirse ilerleme kaybolur.';

// ---------------------------------------------------------------------
// SAF YARDIMCILAR (testlerde denenir)
// ---------------------------------------------------------------------
/** 'ABCDE' -> 'A  B  C  D  E' (geniş aralık: iki boşluk). Eksik hanelerde '_' gösterilir. */
export function spacedBlock(str, len = 5) {
  const chars = String(str || '').slice(0, len).split('');
  while (chars.length < len) chars.push('_');
  return chars.join('  ');
}

/** Panoya yazar. true / false döner (izin yok, desteklenmiyor). */
export async function copyText(str) {
  try {
    const nav = globalThis.navigator;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(str);
      return true;
    }
  } catch (_) { /* yedeğe düş */ }
  try {
    const doc = globalThis.document;
    if (doc && typeof doc.createElement === 'function' && doc.body) {
      const ta = doc.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      const ok = typeof doc.execCommand === 'function' ? doc.execCommand('copy') : false;
      doc.body.removeChild(ta);
      return !!ok;
    }
  } catch (_) { /* kopyalanamadı */ }
  return false;
}

export async function pasteText() {
  try {
    const nav = globalThis.navigator;
    if (nav && nav.clipboard && typeof nav.clipboard.readText === 'function') return await nav.clipboard.readText();
  } catch (_) { /* izin yok */ }
  return null;
}

// ---- Misafir uyarısı: cihazda bir kez ----
const WARN_KEY = 'vantage.guestwarn.v1';
let warnMemory = false;

export function guestWarnSeen() {
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function' && ls.getItem(WARN_KEY) === '1') return true;
  } catch (_) { /* depolama kapalı */ }
  return warnMemory;
}

export function markGuestWarnSeen() {
  warnMemory = true;
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.setItem === 'function') ls.setItem(WARN_KEY, '1');
  } catch (_) { /* yalnızca bellekte */ }
}

export function resetGuestWarn() {
  warnMemory = false;
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.removeItem === 'function') ls.removeItem(WARN_KEY);
  } catch (_) { /* depolama kapalı */ }
}

/** Uyarı gösterilmeli mi? Yalnızca misafir, daha önce gösterilmediyse. */
export function shouldWarnGuest(auth) {
  if (!auth || auth.isSignedIn) return false;
  return !guestWarnSeen();
}

/** Bağlama sonuç metni. */
export function linkResultText(res, address) {
  let msg = 'İlerlemen artık bu hesapta güvende.';
  if (res && res.mode === 'merged') msg = 'Misafir ilerlemesi hesaba eklendi.';
  else if (res && res.mode === 'switched') msg = 'Hesabına giriş yapıldı.';
  if (res && res.bonus) msg += `\n+${res.bonus} Jeton hesaba eklendi.`;
  return `${address}\n\n${msg}`;
}

// ---------------------------------------------------------------------
// PENCERELER
// ---------------------------------------------------------------------
export class AuthModals {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Modal.js').ModalHost} modal
   * @param {{audio?:object, toasts?:object}} [opts]
   */
  constructor(scene, modal, opts = {}) {
    this.scene = scene;
    this.modal = modal;
    this.audio = opts.audio || null;
    this.toasts = opts.toasts || null;
  }

  get depth() { return this.modal.depth; }

  _dims(wanted, hWanted) {
    const sc = this.scene;
    const W = sc.w ?? sc.scale.width;
    const H = sc.h ?? sc.scale.height;
    return { pw: Math.min(wanted, W - 24), ph: Math.min(H - 12, hWanted), W, H };
  }

  /** İki bloklu kod görünümü; döner: { setCode(str) , blocks:[textA,textB] }. */
  _codeBlocks(add, px, py, pw, y, code, size) {
    const sc = this.scene;
    const d = this.depth;
    const bw = Math.floor((pw - PAD * 2 - 22) / 2);
    const bh = size + 22;
    const mk = (x, str) => {
      add(rect(sc, x, y, bw, bh, COLORS.bar, 1, d + 2));
      const t = add(titleText(sc, x + bw / 2, y + bh / 2, spacedBlock(str), size, THEME_CSS.text, d + 3));
      t.setOrigin(0.5);
      return t;
    };
    const [a, b] = recoveryBlocks(code);
    const ta = mk(px + PAD, a);
    const tb = mk(px + PAD + bw + 22, b);
    add(rect(sc, px + PAD + bw + 6, y + bh / 2 - 1, 10, 2, THEME.rivet, 1, d + 3));   // iki blok arası kısa tire
    return {
      blocks: [ta, tb], h: bh,
      setCode: (c) => { const [x, z] = recoveryBlocks(c); ta.setText(spacedBlock(x)); tb.setText(spacedBlock(z)); },
    };
  }

  /** KURTARMA KODUN (üretim): kod bir kez gösterilir; KOPYALA + YAZDIM. */
  recoveryShow(o) {
    const { pw, ph, W } = this._dims(480, 330);
    const compact = ph < 320;
    const { add, px, py } = this.modal._frame(pw, ph, 'KURTARMA KODUN', PAL.info);
    const d = this.depth;
    const size = compact ? 24 : 30;
    const blocks = this._codeBlocks(add, px, py, pw, py + HEAD_H + 2, o.code, size);
    const wy = py + HEAD_H + 2 + blocks.h + 10;
    const note = add(text(this.scene, px + PAD, wy,
      'Bu kodu güvenli bir yere yaz; bir daha GÖSTERİLMEZ. Kodu bilen herkes hesabına girebilir: kimseyle paylaşma. Kaybedersen kod kurtarılamaz.',
      compact ? 11 : 12, PAL_CSS.warn, false, d + 2));
    note.setWordWrapWidth(pw - PAD * 2);
    note.setLineSpacing(2);
    const bh = compact ? 40 : 44;
    const full = pw - PAD * 2;
    const done = add(button(this.scene, 'YAZDIM', full, bh, () => {
      this.modal.close();
      if (o.onClose) o.onClose();
    }, { depth: d + 3, size: 14, fill: COLORS.btnActive, audio: this.audio }));
    done.setPos(px + PAD, py + ph - bh - 12);
    const state = this.modal.state;
    const copy = add(button(this.scene, 'KOPYALA', full, bh, async () => {
      const ok = await copyText(normalizeRecoveryInput(o.code) || o.code);
      if (this.modal.state !== state) return;                       // pencere bu arada kapandı
      copy.setLabel(ok ? 'KOPYALANDI' : 'KOPYALANAMADI');
      copy.setFill(ok ? COLORS.btnGood : COLORS.btn);
      const sc = this.scene;
      const back = () => { if (this.modal.state === state) { copy.setLabel('KOPYALA'); copy.setFill(COLORS.btn); } };
      if (sc.time && sc.time.delayedCall) sc.time.delayedCall(COPY_FEEDBACK_MS, back);
    }, { depth: d + 3, size: 14, audio: this.audio }));
    copy.setPos(px + PAD, py + ph - bh * 2 - 12 - 8);
    this.modal.state.buttons = [copy, done];
    this.modal.state.kind = 'recovery';
    this.modal.state.copyBtn = copy;
    this.modal.state.doneBtn = done;
    this.modal.state.blocks = blocks;
    void W;
    return this.modal.state;
  }

  /** KURTARMA KODU İLE GİR: 5+5 bloklar, YAPIŞTIR / YAZ, GİR (kod geçerliyse). */
  recoveryEntry(o) {
    const { pw, ph } = this._dims(480, 300);
    const compact = ph < 300;
    const { add, px, py } = this.modal._frame(pw, ph, 'KURTARMA KODU', PAL.info);
    const d = this.depth;
    const size = compact ? 24 : 30;
    const st = { code: '' };
    const blocks = this._codeBlocks(add, px, py, pw, py + HEAD_H + 2, '', size);
    const hint = add(text(this.scene, px + PAD, py + HEAD_H + 2 + blocks.h + 8,
      'Hesabı oluştururken aldığın 10 haneli kodu YAPIŞTIR ya da YAZ.', compact ? 11 : 12, THEME_CSS.textDim, false, d + 2));
    hint.setWordWrapWidth(pw - PAD * 2);
    const bh = compact ? 40 : 44;
    const gap = 8;
    const half = Math.floor((pw - PAD * 2 - gap) / 2);
    const row1 = py + ph - bh * 2 - 12 - gap;
    const row2 = py + ph - bh - 12;
    const state = this.modal.state;
    const enter = add(button(this.scene, 'GİR', half, bh, () => {
      const c = normalizeRecoveryInput(st.code);
      if (!c) return;
      this.modal.close();
      if (o.onSubmit) o.onSubmit(c);
    }, { depth: d + 3, size: 14, fill: COLORS.btnGood, audio: this.audio }));
    const cancel = add(button(this.scene, 'VAZGEÇ', half, bh, () => { this.modal.close(); if (o.onCancel) o.onCancel(); }, { depth: d + 3, size: 14, audio: this.audio }));
    const refresh = () => {
      blocks.setCode(st.code);
      enter.setEnabled(!!normalizeRecoveryInput(st.code));
    };
    const setCode = (raw) => {
      const c = String(raw || '').replace(/[\s\-_.]/g, '').toUpperCase().slice(0, RECOVERY_LENGTH);
      st.code = c;
      refresh();
    };
    const paste = add(button(this.scene, 'YAPIŞTIR', half, bh, async () => {
      const t = await pasteText();
      if (this.modal.state !== state) return;
      if (t) setCode(t); else this._promptCode(setCode, st);
    }, { depth: d + 3, size: 14, audio: this.audio }));
    const type = add(button(this.scene, 'YAZ', half, bh, () => this._promptCode(setCode, st), { depth: d + 3, size: 14, audio: this.audio }));
    paste.setPos(px + PAD, row1);
    type.setPos(px + PAD + half + gap, row1);
    cancel.setPos(px + PAD, row2);
    enter.setPos(px + PAD + half + gap, row2);
    refresh();
    this.modal.state.buttons = [paste, type, cancel, enter];
    this.modal.state.kind = 'recoveryEntry';
    this.modal.state.entry = st;
    this.modal.state.blocks = blocks;
    this.modal.state.enterBtn = enter;
    this.modal.state.setCode = setCode;
    // Masaüstü klavye: harf / rakam yazar, Backspace siler (pencere kapanınca dinleyici kendini kaldırır)
    const kb = this.scene.input && this.scene.input.keyboard;
    if (kb && kb.on) {
      const h = (ev) => {
        if (this.modal.state !== state) { kb.off('keydown', h); return; }
        const k = ev && ev.key;
        if (k === 'Backspace') setCode(st.code.slice(0, -1));
        else if (k === 'Enter') enter.bg.emit && enter.bg.emit('pointerdown');
        else if (typeof k === 'string' && k.length === 1 && /[A-Za-z0-9]/.test(k)) setCode(st.code + k);
      };
      kb.on('keydown', h);
    }
    return this.modal.state;
  }

  _promptCode(setCode, st) {
    openTextInput(this.scene, {
      title: 'KURTARMA KODU', hint: 'Örn: ABCDE-FGHJK', placeholder: 'XXXXX-XXXXX', initial: st.code, max: 14, min: 10, audio: this.audio, confirmLabel: 'DOĞRULA',
      validate: (v) => (/^[A-Za-z0-9 -]+$/.test(v) && v.replace(/[\s-]/g, '').length >= RECOVERY_LENGTH ? null : 'Kod 10 harf/rakamdır (örn: ABCDE-FGHJK).'),
      onSubmit: (v) => setCode(v),
    });
  }

  /** 4B: misafir uyarısı (cihazda bir kez). SONRA = devam; ŞİMDİ BAĞLA = bağlama akışı. */
  /** Revizyon 86: sunucu bu sürümü kabul etmiyor. Sakin tek düğmeli kart; mağaza bağlantısı yok. */
  updateRequired(info = {}) {
    const need = info && info.minVersion ? `\nEn düşük sürüm: ${info.minVersion}` : '';
    return this.modal.info({ title: 'GÜNCELLEME GEREKLİ', body: `Oyuna girmek için uygulamayı güncelle.${need}`, okLabel: 'KAPAT' });
  }

  guestWarning(o = {}) {
    markGuestWarnSeen();
    return this.modal.confirm({
      title: GUEST_WARN_TITLE,
      body: GUEST_WARN_BODY,
      yesLabel: 'ŞİMDİ BAĞLA',
      noLabel: 'SONRA',
      onYes: () => { if (o.onLink) o.onLink(); },
      onNo: () => { if (o.onLater) o.onLater(); },
    });
  }
}

/**
 * 6B: iki adımlı bağlama. 1) sağlayıcı penceresi -> "Bu hesaba bağlanacak: [adres]" onayı. 2) onayda sunucuya bağlanır, "BAĞLANDI" sonucu.
 * @returns {Promise<{ok:boolean, reason?:string, mode?:string, bonus?:number}>}
 */
export async function runLinkFlow({ auth, modals, toasts, audio, onDone }) {
  if (!auth || !modals) return { ok: false, reason: 'error' };
  const begin = await auth.beginLink();
  if (!begin.ok) {
    if (toasts) toasts.show(authReasonText(begin.reason), begin.reason === 'cancelled' ? 'info' : 'warn');
    return begin;
  }
  const address = begin.identity.address;
  const accepted = await new Promise((resolve) => {
    modals.modal.confirm({
      title: 'HESABI BAĞLA',
      body: `Bu hesaba bağlanacak:\n${address}\n\nBu işlem geri alınamaz; doğru hesap olduğundan emin ol.`,
      yesLabel: 'BAĞLA',
      noLabel: 'VAZGEÇ',
      onYes: () => resolve(true),
      onNo: () => resolve(false),
    });
  });
  if (!accepted) return { ok: false, reason: 'cancelled' };
  const res = await auth.completeLink(begin.identity);
  if (!res.ok) {
    if (toasts) toasts.show(authReasonText(res.reason), 'warn');
    return res;
  }
  if (audio) audio.play('coin');
  await new Promise((resolve) => {
    modals.modal.info({ title: 'BAĞLANDI', body: linkResultText(res, address), okLabel: 'KAPAT', onClose: resolve });
  });
  if (onDone) onDone(res);
  return res;
}
