// =====================================================================
// VANTAGE: World PvP - js/scenes/ChatScene.js
// KLAN SOHBETİ (Revizyon 70, Bölüm 7B Tur 2B1).
//   - Mesajlar SUNUCUDA saklanır (klanda son 50); bu ekran 3 sn'de bir yoklar (soket itmesi yok), yeni mesaj gelince
//     kullanıcı en alttaysa otomatik aşağı kayar; yukarıdaysa yerinde kalır.
//   - Kendi mesajların sağda (kehribar zemin), diğerleri solda (kart); ad + saat; hızlı mesajlar mat çip olarak altta.
//   - KÜFÜR FİLTRESİ: gelen mesajlar ALIMDA yıldızlanır (Ayarlar > KÜFÜR FİLTRESİ; varsayılan açık). Gönderim engellenmez.
//   - Yazma: cihazın giriş penceresi (özel pencere sonraki turda). Hız sınırı sunucuda (1,5 sn / 8 mesaj-20 sn).
// =====================================================================
import Phaser from 'phaser';
import { NET_EVENTS } from '../config.js';
import { CHAT_RULES, QUICK_MESSAGES, maskProfanity } from '../data/chat.js';
import { applySafeViewport } from '../ui/Layout.js';
import { COLORS, text, rect, button, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL_CSS } from '../ui/Plates.js';
import { estimateLines } from '../ui/Modal.js';
import { runtime } from '../ui/UiRuntime.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { reasonText } from './SocialScene.js';
import { ModalHost } from '../ui/Modal.js';
import { openTextInput } from '../ui/InputModal.js';
import { openPlayerCard } from '../ui/SocialUi.js';
import { runPlayerAction } from '../ui/PlayerActions.js';

const HEADER_H = 50;
const QUICK_H = 34;
const BAR_H = 44;
const PAD = 10;
const MAX_W = 640;
const FONT = 13;

export function clockText(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export class ChatScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ChatScene' });
  }

  create() {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');
    this.settings = this.registry.get('settings') || null;
    this._applySafe();
    this.msgs = [];
    this.lastId = 0;
    this.state = 'loading'; // 'loading' | 'ok' | 'error'
    this.reason = '';
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._stick = true;     // en alttaysa yeni mesajda otomatik kayar
    this._hits = [];
    this._card = null;
    this.modal = new ModalHost(this, { audio: this.audio, depth: 95 });
    this._contentH = 0;
    this._polling = false;
    this._sending = false;
    this._lastPoll = 0;
    this._myPid = null;
    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.content = this.add.container(0, HEADER_H).setDepth(5);
    buildHeaderBar(this, { section: 'social', title: 'KLAN SOHBETİ', height: HEADER_H, onBack: () => fadeTo(this, 'SocialScene', { tab: 'clan' }) });
    this._buildBottom();
    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
    this._layout();
    this._rebuild();
    this._poll();
  }

  _cleanup() {
    this._closed = true;
    this.scale.off('resize', this._onResize, this);
    this.input.off('pointerdown', this._onDown, this);
    this.input.off('pointermove', this._onMove, this);
    this.input.off('pointerup', this._onUp, this);
    this.input.off('pointerupoutside', this._onUp, this);
    if (this.toasts) this.toasts.destroy();
  }

  /** Küfür filtresi açık mı (Ayarlar). Ayar yoksa açık. */
  _filterOn() {
    try { return !this.settings || this.settings.get('profanityFilter') !== false; } catch (_) { return true; }
  }

  // ---------------------------------------------------------------- alt çubuk
  _buildBottom() {
    this.quickBtns = QUICK_MESSAGES.map((q) => ({ id: q.id, btn: button(this, q.text, 80, QUICK_H - 4, () => this._sendQuick(q.id), { depth: 22, size: 11, audio: this.audio }) }));
    this.writeBtn = button(this, 'MESAJ YAZ', 100, BAR_H - 6, () => this._write(), { depth: 22, size: 13, audio: this.audio, fill: COLORS.btnGood });
    this.note = text(this, 0, 0, '', 10, THEME_CSS.textDim, false, 22);
  }

  _quickRows() { return this.w >= 560 ? 1 : 2; }

  _bottomH() { return this._quickRows() * QUICK_H + BAR_H + 4; }

  _layout() {
    layoutHeaderBar(this, HEADER_H);
    const rows = this._quickRows();
    const per = Math.ceil(QUICK_MESSAGES.length / rows);
    const cw = Math.floor((this.w - 8) / per);
    const top = this.h - this._bottomH();
    this.quickBtns.forEach((q, i) => {
      const r = Math.floor(i / per); const c = i % per;
      q.btn.resize(cw - 4, QUICK_H - 4).setPos(4 + c * cw, top + r * QUICK_H);
    });
    const by = this.h - BAR_H;
    this.writeBtn.resize(Math.min(180, Math.floor(this.w * 0.4)), BAR_H - 6).setPos(this.w - Math.min(180, Math.floor(this.w * 0.4)) - 6, by + 1);
    this.note.setPosition(8, by + 14);
  }

  _viewH() { return Math.max(60, this.h - HEADER_H - this._bottomH()); }

  // ---------------------------------------------------------------- veri
  async _poll() {
    if (this._polling || this._closed) return;
    this._polling = true;
    const res = await this.world.social(NET_EVENTS.SOCIAL_CHAT_LIST, { since: this.lastId });
    this._polling = false;
    if (this._closed) return;
    this._lastPoll = this.time ? this.time.now : 0;
    if (res.ok) {
      this.state = 'ok';
      if (res.me) this._myPid = res.me;
      if (res.messages.length) {
        this.msgs = this.msgs.concat(res.messages).slice(-CHAT_RULES.keep);
        this.lastId = this.msgs[this.msgs.length - 1].id;
      }
      this._rebuild();
    } else {
      this.state = 'error';
      this.reason = res.reason;
      this._rebuild();
    }
  }

  async _send(payload) {
    if (this._sending || this._closed) return;
    this._sending = true;
    const res = await this.world.social(NET_EVENTS.SOCIAL_CHAT_SEND, payload);
    this._sending = false;
    if (this._closed) return;
    if (!res.ok) { this.toasts.show(res.reason === 'too_fast' ? 'Çok sık mesaj gönderildi. Kısa süre beklenmeli.' : res.reason === 'empty' ? 'Mesaj boş.' : reasonText(res.reason), 'info'); return; }
    this._stick = true;
    this._poll();
  }

  _sendQuick(id) { this._send({ quick: id }); }

  _write() {
    if (this._input) return;
    this._input = openTextInput(this, {
      title: 'KLANA MESAJ', placeholder: 'Mesajın', max: CHAT_RULES.maxLen, audio: this.audio, confirmLabel: 'GÖNDER',
      onSubmit: (v) => { this._input = null; this._send({ text: v }); },
      onCancel: () => { this._input = null; },
    });
  }

  // ---------------------------------------------------------------- çizim
  _cols() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    return { total, left: Math.round((this.w - total) / 2) };
  }

  _rebuild() {
    if (!this.content) return;
    this.content.removeAll(true);
    this._hits = [];
    const c = this._cols();
    const filter = this._filterOn();
    let y = 8;
    if (this.state === 'loading') this.content.add(text(this, c.left + 4, y + 8, 'Sohbet yükleniyor…', 14, THEME_CSS.textSoft, false, 6));
    else if (this.state === 'error') this.content.add(text(this, c.left + 4, y + 8, reasonText(this.reason), 14, THEME_CSS.textSoft, false, 6).setWordWrapWidth(c.total - 8));
    else if (!this.msgs.length) this.content.add(text(this, c.left + 4, y + 8, 'Mesaj yok. Aşağıdaki hızlı mesajlarla başlanabilir.', 13, THEME_CSS.textSoft, false, 6).setWordWrapWidth(c.total - 8));
    if (this.state === 'loading' || this.state === 'error' || !this.msgs.length) y += 44;
    const maxBubble = Math.floor(c.total * 0.78);
    for (const m of this.msgs) {
      const mine = this._myPid !== null ? m.pid === this._myPid : false;
      const body = maskProfanity(m.text, filter);
      const inner = maxBubble - 20;
      const lines = estimateLines(body, FONT, inner);
      const h = 22 + lines * Math.round(FONT * 1.35) + 6;
      const bw = m.quick ? Math.min(maxBubble, Math.max(110, body.length * 9 + 30)) : maxBubble;
      const x = mine ? c.left + c.total - bw : c.left;
      this.content.add(rect(this, x, y, bw, h, mine ? THEME.goldDeep : THEME.card, 1, 6, mine ? THEME.gold : THEME.line));
      this.content.add(text(this, x + 10, y + 5, `${mine ? 'BEN' : m.name}  •  ${clockText(m.t)}`, 10, mine ? PAL_CSS.gold : THEME_CSS.textDim, true, 6));
      if (!mine && m.pid) this._hits.push({ x, y, w: bw, h, pid: m.pid });
      this.content.add(text(this, x + 10, y + 21, body, FONT, THEME_CSS.text, m.quick ? true : false, 6).setWordWrapWidth(inner));
      y += h + 6;
    }
    this._contentH = y + 8;
    this.note.setText(filter ? 'Küfür filtresi açık' : 'Küfür filtresi kapalı');
    if (this._stick) this.scroll = this._maxScroll();
    this._applyScroll();
  }

  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(HEADER_H - this.scroll);
    this._stick = this.scroll >= this._maxScroll() - 4;
  }

  _onDown(pointer, over) {
    if (over && over.length > 0) return;
    if (pointer.y < HEADER_H || pointer.y > this.h - this._bottomH()) return;
    this._drag = { id: pointer.id, lastY: pointer.y, startY: pointer.y, moved: false };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    if (Math.abs(pointer.y - d.startY) > 8) d.moved = true;
    const dy = pointer.y - d.lastY;
    d.lastY = pointer.y;
    this.scroll -= dy;
    this.vel = -dy;
    this._applyScroll();
  }

  _onUp(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    this._drag = null;
    if (!d.moved) this._tapBubble(pointer.x, pointer.y);
  }

  /** Başkasının mesajına dokun: oyuncu kartı (Arkadaş Ekle, Şikayet, Engelle, Sustur). */
  async _tapBubble(px, py) {
    if (this._card || (this.modal && this.modal.isOpen)) return;
    const ly = py - HEADER_H + this.scroll;
    const h = this._hits.find((q) => px >= q.x && px <= q.x + q.w && ly >= q.y && ly <= q.y + q.h);
    if (!h) return;
    let res = null;
    try { res = await this.world.fetchPlayer(h.pid); } catch (_) { res = null; }
    if (!res || !res.ok || this._closed) { if (!this._closed) this.toasts.show('Oyuncu kartı alınamadı.', 'info'); return; }
    this._card = openPlayerCard(this, res.card, () => { this._card = null; }, this.audio, (action, card) => runPlayerAction({
      scene: this, world: this.world, modal: this.modal, toasts: this.toasts, audio: this.audio,
      onDone: () => { this.msgs = []; this.lastId = 0; this._stick = true; this._poll(); }, // engel / susturma sonrası gizlenenler düşsün
    }, card, action));
  }

  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._layout();
    this._rebuild();
  }

  update(time, delta) {
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    const gap = CHAT_RULES.pollMs * (runtime.dataSaver ? 2 : 1);
    if (!this._closed && time - this._lastPoll >= gap) { this._lastPoll = time; this._poll(); }
    this.toasts.update(time, this.w / 2, this.h - this._bottomH() - 6);
  }
}
