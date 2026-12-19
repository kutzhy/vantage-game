// =====================================================================
// VANTAGE: World PvP - js/scenes/SocialScene.js
// SOSYAL (Revizyon 69, Bölüm 7B Tur 2A): ÜÇ SEKME: ARKADAŞLAR | KLAN | DAVET.
//   ARKADAŞLAR : çevrimiçi (yeşil nokta) / çevrimdışı (gri + "2 sa önce"), gelen / gönderilen istekler, ad ya da pid ile ekleme,
//                onaylı silme.
//   KLAN       : kur (isim, etiket, hazır amblem, açıklama, Açık / Başvuruyla; 100 Jeton, onaylı), ara (ad / etiket, üye ve ülke
//                filtresi), katıl / başvur, üye listesi (Lider / Subay / Er), yönetim, onaylı ayrılma.
//   DAVET      : 6 haneli kod, paylaş (cihaz paylaşımı ya da panoya kopyala), kod gir, 5. seviyede iki tarafa Jeton.
// Tüm kurallar SUNUCUDA (server/social.js); burası yalnızca gösterir ve ister. Parlama / yanıp sönme yok.
// Kaydırma: parmakla sürükle (atalet var); kısa dokunuş: satır düğmeleri.
// =====================================================================
import Phaser from 'phaser';
import { NET_EVENTS, PARTY_RULES, getRankedInfo } from '../config.js';
import { applySafeViewport, hitPadFor } from '../ui/Layout.js';
import { COLORS, text, rect, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL_CSS, flagGlyph } from '../ui/Plates.js';
import { ModalHost } from '../ui/Modal.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { openTextInput, openChoiceGrid, openSearchInput, emblemItems } from '../ui/InputModal.js';
import { shareText, shareToast, inviteShareText, clanShareText, lobbyShareText } from '../data/social.js';
import { PARTY_MODE_LABEL, partyReasonText, partyEventText } from '../data/party.js';
import { CLAN_LEVELS, CLAN_LEAGUES, clanProgressReason } from '../data/clanProgress.js';
import { agoText, rankLabel, clanEmblem, CLAN_EMBLEMS } from '../ui/SocialUi.js';

const HEADER_H = 50;
const TAB_H = 38;
const PAD = 12;
const ROW_H = 44;
const MAX_W = 760;
const CLAN_COST = 100;

/** 12345 -> "12.345" (Türkçe biçim; ortamdan bağımsız). */
export const fmtNum = (n) => String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Kalan süre: "3 g 4 sa" / "5 sa 10 dk" / "12 dk". */
export function leftText(ms) {
  const m = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
  const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d} g ${h} sa`;
  if (h > 0) return `${h} sa ${m % 60} dk`;
  return `${Math.max(1, m)} dk`;
}
const TABS = Object.freeze([
  Object.freeze({ id: 'lobby', label: 'LOBİ' }),
  Object.freeze({ id: 'friends', label: 'ARKADAŞLAR' }),
  Object.freeze({ id: 'clan', label: 'KLAN' }),
  Object.freeze({ id: 'invite', label: 'DAVET' }),
  Object.freeze({ id: 'blocked', label: 'ENGELLENENLER' }),
]);

/** Sunucu "reason" -> kısa Türkçe açıklama. */
export const SOCIAL_REASONS = Object.freeze({
  not_found: 'Oyuncu bulunamadı.', self: 'Kendi hesabı eklenemez.', already_friends: 'Zaten arkadaş.', already_sent: 'İstek zaten gönderildi.',
  friends_full: 'Arkadaş listesi dolu.', too_many_requests: 'Bekleyen istek sınırına ulaşıldı.', target_busy: 'Karşı tarafın istek kutusu dolu.',
  blocked: 'Bu oyuncuyla iletişim kurulamaz.', no_request: 'İstek bulunamadı.', not_friends: 'Arkadaş değil.',
  bad_code: 'Kod geçersiz.', already_redeemed: 'Davet kodu zaten girilmiş.', own_code: 'Kendi kodu girilemez.',
  already_in_clan: 'Zaten bir klanda.', bad_name: 'Klan adı geçersiz (3-16 karakter, uygun içerik).', bad_tag: 'Etiket 2-4 harf/rakam olmalı.',
  name_taken: 'Bu klan adı alınmış.', tag_taken: 'Bu etiket alınmış.', not_enough_tokens: 'Yeterli Jeton yok.', clan_full: 'Klan dolu.',
  already_requested: 'Başvuru zaten bekliyor.', requests_full: 'Klan başvuru kutusu dolu.', no_permission: 'Bu işlem için yetki yok.',
  not_in_clan: 'Bir klanda değil.', not_member: 'Üye bulunamadı.', bad_action: 'İşlem geçersiz.', rate_limited: 'Çok sık işlem yapıldı. Kısa süre beklenmeli.',
  error: 'Sunucu bağlantısı yok.', no_account: 'Hesap bulunamadı.',
});
export const reasonText = (r) => SOCIAL_REASONS[r] || 'İşlem yapılamadı.';
export { PARTY_MODE_LABEL, partyReasonText, partyEventText };

// ---- LOBİ (Revizyon 94)
const PARTY_MODE_TEXT = Object.freeze({
  casual: `HIZLI MAÇ (en çok ${PARTY_RULES.casualMax})`, ranked: `DERECELİ (en çok ${PARTY_RULES.rankedMax})`, custom: 'ÖZEL MAÇ',
});
const PARTY_AI_TEXT = Object.freeze({ full: 'TAM (60 oyuncuya kadar)', half: `YARIM (${PARTY_RULES.customHalfTarget} oyuncuya kadar)`, off: 'KAPALI (yalnız insanlar)' });
const PARTY_MODE_NOTE = Object.freeze({
  casual: `Aynı lobiden 2 ya da daha çok kişi aynı odada oynarsa XP %${Math.round(PARTY_RULES.casualXpBonus * 100)} artar. Doğuş normaldir, otomatik ittifak yoktur.`,
  ranked: `Üyeler arasında en çok ${PARTY_RULES.rankedTierGap} kademe lig farkı olabilir. Grupla kazanılan LP kişi başı %${Math.round(PARTY_RULES.lpCutPerMate * 100)} kesilir (en çok %${Math.round(PARTY_RULES.lpCutMax * 100)}); kayıp aynıdır.`,
  custom: 'Özel maçta XP, LP, görev ve klan puanı verilmez. Kapasiteyi ve yapay zekâ doldurmayı lider seçer.',
});


export class SocialScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SocialScene' });
  }

  create(data) {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.audio = this.registry.get('audio');
    this._applySafe();
    this.tab = data && TABS.some((t) => t.id === data.tab) ? data.tab : 'friends';
    this.scroll = 0;
    this.vel = 0;
    this._drag = null;
    this._hits = [];
    this._busy = false;
    this._data = { lobby: null, friends: null, clan: null, invite: null, search: null, week: null, rank: null };
    this._lobbyTick = -1;
    this._clanView = 'main';
    this._cvReq = 0;
    this._rank = { scope: 'week', league: -1 };
    this._search = { q: '', minMembers: 0, country: false };
    this._unsubs = [];
    this._contentH = 0;
    this._reqId = 0;
    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this.content = this.add.container(0, this._top()).setDepth(5);
    this._buildHeader();
    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
    this._unsubs.push(this.world.on('party', () => this._onPartyChanged()));
    this._unsubs.push(this.world.on('live', () => { if (this.tab === 'lobby') this._rebuild(); })); // Revizyon B2c: bakım / bayrak bilgisi değişince lobi düğmeleri güncellenir
    this._unsubs.push(this.world.on('partyEvent', (e) => { const t = partyEventText(e); if (t) this.toasts.show(t, 'info'); }));
    this._rebuild();
    this._load(this.tab);
  }

  _cleanup() {
    this._reqId++;
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    this.input.off('pointerdown', this._onDown, this);
    this.input.off('pointermove', this._onMove, this);
    this.input.off('pointerup', this._onUp, this);
    this.input.off('pointerupoutside', this._onUp, this);
    if (this.modal) this.modal.close();
    if (this.toasts) this.toasts.destroy();
  }

  // ---------------------------------------------------------------- başlık / sekmeler
  _top() { return HEADER_H + TAB_H; }

  _buildHeader() {
    buildHeaderBar(this, { section: 'social', title: 'SOSYAL', height: this._top() });
    this.sub = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 22);
    this.tabBtns = TABS.map((t) => ({ id: t.id, btn: this._makeTab(t.label, () => this._setTab(t.id)) }));
    this._layoutHeader();
  }

  /**
   * Revizyon 98: üst sekme = DÜZ dikdörtgen + yazı (ortak button() bileşeni değil). Cihazda sekme yazıları görünmüyordu; ortak bileşendeki
   * sığdırma / plaka süsü / otomatik renk zincirinden bağımsız, içerikteki düğmelerle aynı (sorunsuz çalışan) yapı kullanılır.
   * `button()` ile aynı alanları taşır (bg, txt, w, h, x, y, setPos, resize, setFill, setLabel).
   */
  _makeTab(label, onTap) {
    const sec = this.headSection || {};
    const bg = rect(this, 0, 0, 100, TAB_H - 4, COLORS.btn, 1, 22, THEME.line);
    bg.setInteractive({ useHandCursor: true });
    const mark = rect(this, 0, 0, 100, 3, sec.accent ?? THEME.gold, 1, 23);
    const txt = text(this, 0, 0, label, 12, THEME_CSS.text, true, 24).setOrigin(0.5);
    txt.setAlign('center');
    const t = { bg, txt, mark, w: 100, h: TAB_H - 4, x: 0, y: 0, active: false };
    t.place = () => {
      bg.setPosition(t.x, t.y);
      mark.setPosition(t.x, t.y + t.h - 3);
      mark.setSize(t.w, 3);
      mark.setVisible(t.active);
      txt.setPosition(t.x + t.w / 2, t.y + t.h / 2);
      const avail = t.w - 8;
      const nat = txt.width;
      txt.setScale(nat > avail && nat > 0 ? Math.max(0.7, avail / nat) : 1);
    };
    t.setPos = (x, y) => { t.x = x; t.y = y; t.place(); return t; };
    t.resize = (w, h) => {
      t.w = w; t.h = h; bg.setSize(w, h);
      const ha = bg.input && bg.input.hitArea;
      if (ha && typeof ha.setTo === 'function') ha.setTo(0, -2, w, h + 6); // dokunma alanı: görselden biraz taşar
      else if (ha && ha.setSize) ha.setSize(w, h);
      t.place();
      return t;
    };
    t.setActive = (a) => { t.active = !!a; bg.setFillStyle(a ? COLORS.btnActive : COLORS.btn, 1); txt.setColor(a ? THEME_CSS.goldSoft : THEME_CSS.text); mark.setVisible(t.active); return t; };
    t.setFill = (c) => { bg.setFillStyle(c, 1); return t; };
    t.setLabel = (str) => { if (txt.text !== str) { txt.setText(str); t.place(); } return t; };
    bg.on('pointerdown', () => { if (this.audio) this.audio.play('click'); onTap(); });
    return t;
  }

  _layoutHeader() {
    layoutHeaderBar(this, this._top());
    this.sub.setPosition(104, 32);
    const cw = this.w / TABS.length;
    this.tabBtns.forEach((t, i) => {
      const key = `${Math.round(cw)}|${this.tab}`;
      if (t._lay !== key) { // yalnızca boyut / etkin sekme değişince
        t.btn.resize(cw - 4, TAB_H - 4).setPos(i * cw + 2, HEADER_H);
        t.btn.setActive(t.id === this.tab);
        t._lay = key;
      }
      t.btn.setLabel(this._tabLabel(t));
    });
  }

  _setTab(id) {
    if (id === this.tab) return;
    this.tab = id;
    this.scroll = 0;
    this.vel = 0;
    this._rebuild();
    this._load(id);
  }

  // ---------------------------------------------------------------- veri
  async _load(tab = this.tab) {
    const id = ++this._reqId;
    if (tab === 'lobby') { // Revizyon 94: lobi durumu (anlık itilir) + davet edilebilecek arkadaşlar
      const [, fr] = await Promise.all([this.world.partySync(), this.world.social(NET_EVENTS.SOCIAL_FRIENDS, {})]);
      if (id !== this._reqId) return;
      this._data.lobby = fr && fr.ok ? { ok: true, friends: fr.friends || [] } : (fr || { ok: false, reason: 'error' });
      this._rebuild();
      return;
    }
    const ev = { friends: NET_EVENTS.SOCIAL_FRIENDS, clan: NET_EVENTS.SOCIAL_CLAN_MINE, invite: NET_EVENTS.SOCIAL_INVITE, blocked: NET_EVENTS.SOCIAL_BLOCKED }[tab];
    const res = await this.world.social(ev, {});
    if (id !== this._reqId) return;
    this._data[tab] = res;
    if (tab === 'clan' && res.ok && !res.clan && !this._data.search) {
      const sr = await this.world.social(NET_EVENTS.SOCIAL_CLAN_SEARCH, this._searchArgs());
      if (id !== this._reqId) return;
      this._data.search = sr;
    }
    this._rebuild();
    if (tab === 'clan' && this._clanView !== 'main') this._loadClanView(); // HAFTA / SIRALAMA açıkken veri de tazelenir
  }

  _searchArgs() {
    const w = this.world.profile;
    return { q: this._search.q, minMembers: this._search.minMembers, country: this._search.country ? this._myCountry(w) : '' };
  }

  _myCountry(p) {
    const g = flagGlyph(p && p.equippedFlag);
    return g || '';
  }

  /** Sunucu işlemi: sonuç mesajı + yeniden yükleme. */
  async _do(event, payload, okMsg) {
    if (this._busy) return null;
    this._busy = true;
    const res = await this.world.social(event, payload);
    this._busy = false;
    if (res.ok) {
      const m = typeof okMsg === 'function' ? okMsg(res) : okMsg;
      if (m) this.toasts.show(m, 'info');
    } else {
      this.toasts.show(reasonText(res.reason), 'info');
    }
    this._data.search = null;
    this._load(this.tab);
    return res;
  }

  // ---------------------------------------------------------------- çizim
  _cols() {
    const total = Math.min(this.w - PAD * 2, MAX_W);
    return { total, left: Math.round((this.w - total) / 2) };
  }

  _add(o) { this.content.add(o); return o; }

  _rebuild() {
    if (!this.content) return;
    this.content.removeAll(true);
    this._hits = [];
    this._layoutHeader();
    const d = this._data[this.tab];
    let y = 8;
    if (!d) { this._add(text(this, this._cols().left + 8, y + 12, 'Yükleniyor…', 14, THEME_CSS.textSoft, false, 6)); y += 44; }
    else if (!d.ok) { this._add(text(this, this._cols().left + 8, y + 12, reasonText(d.reason), 14, THEME_CSS.textSoft, false, 6)); y += 44; }
    else if (this.tab === 'lobby') y = this._buildLobby(d, y);
    else if (this.tab === 'friends') y = this._buildFriends(d, y);
    else if (this.tab === 'clan') y = this._buildClan(d, y);
    else if (this.tab === 'blocked') y = this._buildBlocked(d, y);
    else y = this._buildInvite(d, y);
    this._contentH = y + 12;
    this.sub.setText({ lobby: 'Arkadaşlarla birlikte oyun: Hızlı en çok 10, Dereceli en çok 5', friends: 'Arkadaşlar, istekler ve çevrimiçi durum', clan: `Klan kurma bedeli ${CLAN_COST} Jeton`, invite: '5. seviyede iki taraf da Jeton kazanır', blocked: 'Engellenen oyuncular: istek, davet ve sohbet kapalı' }[this.tab]);
    this._applyScroll();
  }

  _btn(x, y, w, h, label, fn, tone) {
    // Revizyon B2c: tone 'off' = sunucu bu eylemi kapattı / bakımda / bilgi yok: nötr dolgu + soluk yazı (dokununca neden söylenir, ağ isteği yok)
    const off = tone === 'off';
    const fill = off ? THEME.btn : tone === 'danger' ? THEME.redDeep : tone === 'good' ? THEME.greenDeep : THEME.btn;
    this._add(rect(this, x, y, w, h, fill, off ? 0.6 : 1, 5, THEME.line));
    this._add(text(this, x + w / 2, y + h / 2, label, 11, THEME_CSS.text, true, 7).setOrigin(0.5).setAlpha(off ? 0.7 : 1));
    // Revizyon B2b-6: görünüş aynı kalır, dokunma alanı en az 48x48 (hitPadFor, merkezden genişler). Komşu düğmeyle çakışmayı
    // _onUp çözer: önce görünür dikdörtgen, sonra yalnızca tolerans payı (merkeze en yakın).
    if (fn) {
      const pad = hitPadFor(w, h);
      this._hits.push({ x, y, w, h, fn, px: x - pad.x, py: y - pad.y, pw: w + 2 * pad.x, ph: h + 2 * pad.y });
    }
  }

  /** Klan üye listesinde kendi satırım: sunucu `you` göndermez; oyuncu adları tekil olduğundan ad eşleşmesi yeterlidir (istemci tarafı). */
  _isOwnName(name) {
    const mine = this.world && this.world.profile && typeof this.world.profile.name === 'string' ? this.world.profile.name.trim() : '';
    return mine !== '' && typeof name === 'string' && name.trim() === mine;
  }

  _section(label, c, y) {
    this._add(text(this, c.left + 2, y, label, 11, THEME_CSS.textDim, true, 6));
    return y + 18;
  }

  /**
   * Kişi satırı. Revizyon B2a: `p.self` ise BENİM satırım altın çerçeve + altın ad ile işaretlenir ("(ben)" yazısı yok).
   * Altın burada yalnızca bilgi taşır (kimin satırı olduğu); yeni nesne / animasyon eklemez.
   */
  _personRow(p, c, y, rightButtons, subText) {
    const self = p.self === true;
    this._add(rect(this, c.left, y, c.total, ROW_H - 4, THEME.card, 1, 5, self ? THEME.gold : THEME.line));
    const dot = p.online ? THEME.green : THEME.textDim;
    this._add(rect(this, c.left + 10, y + 16, 9, 9, dot, 1, 6));
    const g = flagGlyph(p.flag);
    this._add(text(this, c.left + 28, y + 8, `${g ? `[${g}] ` : ''}${p.name}`, 14, self ? THEME_CSS.goldSoft : THEME_CSS.text, true, 6));
    this._add(text(this, c.left + 28, y + 26, subText || `${rankLabel(p.rankIndex)}  •  ${p.online ? 'Çevrimiçi' : agoText(p.lastSeenAt)}`, 10, p.online ? PAL_CSS.ok : THEME_CSS.textDim, false, 6));
    let rx = c.left + c.total - 8;
    for (const b of rightButtons.slice().reverse()) {
      const bw = Math.max(64, b.label.length * 7 + 16);
      rx -= bw;
      this._btn(rx, y + 6, bw, ROW_H - 16, b.label, b.fn, b.tone);
      rx -= 6;
    }
    return y + ROW_H;
  }


  // ---- LOBİ (Revizyon 94): birlikte oyun. Kurallar SUNUCUDA (server/party.js); burası gösterir ve ister.
  /** Lobi işlemi: sonuç iletisi + yeniden çizim. */
  async _party(payload, okMsg) {
    if (this._busy) return null;
    this._busy = true;
    const res = await this.world.partyAct(payload);
    this._busy = false;
    if (res.ok) { if (okMsg) this.toasts.show(typeof okMsg === 'function' ? okMsg(res) : okMsg, 'info'); }
    else this.toasts.show(partyReasonText(res), 'info');
    this._rebuild();
    return res;
  }

  _onPartyChanged() {
    if (this.tab === 'lobby') { this._rebuild(); this.world.nextInvitePrompt(); return; }
    const iv = this.world.nextInvitePrompt();
    if (iv) this.toasts.show(`${iv.fromName} lobiye çağırıyor. LOBİ sekmesinden yanıtlanır.`, 'info');
    this._layoutHeader();
  }

  _tabLabel(t) {
    if (t.id !== 'lobby') return t.label;
    const n = this.world.partyInvites.filter((iv) => iv.expiresAt > Date.now()).length;
    return n ? `${t.label} (${n})` : t.label;
  }

  _lobbyInviteRow(iv, c, y) {
    return this._personRow({ name: iv.fromName, rankIndex: iv.fromRankIndex, online: true, flag: null, lastSeenAt: 0 }, c, y, [
      { label: 'KABUL', tone: 'good', fn: () => this._party({ action: 'respond', partyId: iv.partyId, accept: true }, 'Lobiye katılındı.') },
      { label: 'RED', fn: () => this._party({ action: 'respond', partyId: iv.partyId, accept: false }, 'Davet reddedildi.') },
    ], `${PARTY_MODE_LABEL[iv.mode] || 'LOBİ'}  •  ${iv.members} / ${iv.cap} kişi`);
  }

  _joinCode() {
    openTextInput(this, {
      title: 'KODLA KATIL', hint: 'Lider tarafından paylaşılan 5 haneli lobi kodu.', placeholder: 'ABC23', max: PARTY_RULES.codeLength, min: PARTY_RULES.codeLength, audio: this.audio, confirmLabel: 'KATIL',
      validate: (v) => (new RegExp(`^[A-Za-z0-9]{${PARTY_RULES.codeLength}}$`).test(v) ? null : `${PARTY_RULES.codeLength} harf ya da rakam olmalı.`),
      onSubmit: (v) => this._party({ action: 'join_code', code: v.toUpperCase() }, 'Lobiye katılındı.'),
    });
  }

  _confirmMakeLeader(m) {
    this.modal.confirm({
      title: 'LİDERLİĞİ DEVRET', body: `${m.name} lobinin lideri olacak. Başlatma ve ayar yetkisi ona geçer.`, yesLabel: 'DEVRET', noLabel: 'VAZGEÇ',
      onYes: () => this._party({ action: 'leader', key: m.pid }, `${m.name} lider oldu.`),
    });
  }

  _confirmKickMember(m) {
    this.modal.confirm({
      title: 'ÜYEYİ ÇIKAR', body: `${m.name} lobiden çıkarılacak.`, yesLabel: 'ÇIKAR', noLabel: 'VAZGEÇ', danger: true,
      onYes: () => this._party({ action: 'kick', key: m.pid }, `${m.name} lobiden çıkarıldı.`),
    });
  }

  _confirmLeaveLobby(pt) {
    this.modal.confirm({
      title: 'LOBİDEN AYRIL',
      body: pt.members.length > 1 ? (pt.leader ? 'Liderlik başka bir üyeye geçer.' : 'Lobiden çıkılır; yeniden davet ya da kod gerekir.') : 'Lobi dağılır.',
      yesLabel: 'AYRIL', noLabel: 'VAZGEÇ', danger: true,
      onYes: () => this._party({ action: 'leave' }, 'Lobiden ayrılındı.'),
    });
  }

  _buildLobby(d, y) {
    const c = this._cols();
    const w = this.world;
    const pt = w.party;
    const live = w.partyInvites.filter((iv) => iv.expiresAt > Date.now());
    const dim = THEME_CSS.textDim; const soft = THEME_CSS.textSoft;
    const note = (msg, yy, h = 30) => { this._add(text(this, c.left + 4, yy, msg, 11, soft, false, 6).setWordWrapWidth(c.total - 8)); return yy + h; };
    if (!pt) {
      this._add(text(this, c.left + 4, y + 2, 'Arkadaşlarla aynı odaya birlikte girilir.', 13, THEME_CSS.text, true, 6)); y += 24;
      y = note(`Hızlı maçta en çok ${PARTY_RULES.casualMax}, Dereceli'de en çok ${PARTY_RULES.rankedMax} kişi. Lobi üyeleri müttefik sayılmaz; ittifak maçta teklif edilir.`, y, 38);
      this._btn(c.left, y, c.total, 40, 'LOBİ KUR', () => this._party({ action: 'create' }), 'good'); y += 50;
      this._btn(c.left, y, c.total, 34, 'KODLA KATIL', () => this._joinCode()); y += 46;
      if (live.length) {
        y = this._section(`GELEN DAVETLER (${live.length})`, c, y);
        for (const iv of live) y = this._lobbyInviteRow(iv, c, y);
      } else y = note('Bekleyen davet yok.', y, 24);
      return y;
    }
    const leader = pt.leader;
    // kod kartı
    this._add(rect(this, c.left, y, c.total, 64, THEME.card, 1, 5, THEME.gold));
    this._add(text(this, c.left + 14, y + 8, 'LOBİ KODU', 11, dim, true, 6));
    this._add(text(this, c.left + 14, y + 24, pt.code, 28, THEME_CSS.goldSoft, true, 6));
    this._btn(c.left + c.total - 150, y + 14, 138, 36, 'KODU PAYLAŞ', () => this._shareOut(lobbyShareText(pt.code)), 'good');
    y += 74;
    // mod
    y = this._section(leader ? 'MOD' : `MOD: ${PARTY_MODE_LABEL[pt.mode]} (lider seçer)`, c, y);
    const mw = (c.total - 12) / 3;
    ['casual', 'ranked', 'custom'].forEach((m, i) => {
      // Revizyon B2c-2: DERECELİ seçeneği sunucu 'ranked' özelliğini kapattıysa (live.off), bakımdaysa ya da bilgi yoksa GRİ (artık gri değil sorunu kapandı)
      const off = m === 'ranked' && w.isFeatureOff('ranked');
      const fn = off ? () => this.toasts.show(w.featureOffText('ranked'), 'warn')
        : leader && pt.state === 'idle' ? () => this._party({ action: 'mode', mode: m }) : null;
      this._btn(c.left + i * (mw + 6), y, mw, 36, PARTY_MODE_TEXT[m], fn, off ? 'off' : pt.mode === m ? 'good' : undefined);
    });
    y += 44;
    if (pt.mode === 'custom') {
      this._add(text(this, c.left + 4, y + 8, `KAPASİTE: ${pt.custom.capacity} kişi`, 12, THEME_CSS.text, true, 6));
      if (leader) {
        const set = (n) => (pt.state === 'idle' ? () => this._party({ action: 'custom', capacity: n }) : null);
        this._btn(c.left + c.total - 100, y, 46, 30, '-', set(pt.custom.capacity - 1));
        this._btn(c.left + c.total - 50, y, 46, 30, '+', set(pt.custom.capacity + 1));
      }
      y += 38;
      this._add(text(this, c.left + 4, y + 8, 'YAPAY ZEKÂ DOLDURMA', 12, THEME_CSS.text, true, 6));
      y += 30;
      const aw = (c.total - 12) / 3;
      ['full', 'half', 'off'].forEach((a, i) => {
        this._btn(c.left + i * (aw + 6), y, aw, 32, PARTY_AI_TEXT[a], leader && pt.state === 'idle' ? () => this._party({ action: 'custom', ai: a }) : null, pt.custom.ai === a ? 'good' : undefined);
      });
      y += 42;
    }
    y = note(PARTY_MODE_NOTE[pt.mode], y, 36);
    // üyeler
    y = this._section(`ÜYELER (${pt.members.length} / ${pt.cap})`, c, y);
    for (const m of pt.members) {
      const lg = pt.mode === 'ranked' ? getRankedInfo(m.lp).label : rankLabel(m.rankIndex);
      const status = m.leader ? 'LİDER' : (m.online ? (m.ready ? 'HAZIR' : 'bekliyor') : 'çevrimdışı');
      const btns = [];
      if (leader && !m.you && pt.state === 'idle') {
        btns.push({ label: 'LİDER YAP', fn: () => this._confirmMakeLeader(m) });
        btns.push({ label: 'ÇIKAR', tone: 'danger', fn: () => this._confirmKickMember(m) });
      }
      y = this._personRow({ name: m.name, rankIndex: m.rankIndex, online: m.online, flag: null, lastSeenAt: 0, self: m.you === true }, c, y, btns, `${lg}  •  ${status}`);
    }
    if (pt.pending.length) {
      y = this._section(`BEKLEYEN DAVETLER (${pt.pending.length})`, c, y);
      for (const p of pt.pending) y = this._personRow({ name: p.name, rankIndex: 0, online: true, flag: null, lastSeenAt: 0 }, c, y, [], 'Yanıt bekleniyor');
    }
    // arkadaş davet (yalnız lider, yer varsa)
    if (leader && pt.state === 'idle' && pt.members.length + pt.pending.length < pt.cap) {
      const inParty = new Set(pt.members.map((m) => m.pid));
      const pend = new Set(pt.pending.map((p) => p.pid));
      const cands = ((d && d.friends) || []).filter((f) => f.online && !inParty.has(f.pid) && !pend.has(f.pid));
      y = this._section(`ARKADAŞ DAVET ET (${cands.length} çevrimiçi)`, c, y);
      this._btn(c.left, y, c.total, 28, 'LİSTEYİ YENİLE', () => this._load('lobby')); y += 36;
      if (!cands.length) y = note('Çevrimiçi ve davet edilebilir arkadaş yok.', y, 24);
      for (const f of cands) y = this._personRow(f, c, y, [{ label: 'DAVET ET', tone: 'good', fn: () => this._party({ action: 'invite', key: f.pid }, `${f.name} davet edildi.`) }]);
    }
    // alt eylemler
    y += 8;
    if (leader) {
      if (pt.state === 'idle') {
        // Revizyon B2c: yeni maç bakımda / bilgi yokken reddedilir; DERECELİ lobi ayrıca 'ranked' kapalıyken reddedilir (sunucu partyLiveBlock)
        const startFlag = w.isFeatureOff('play') ? 'play' : pt.mode === 'ranked' && w.isFeatureOff('ranked') ? 'ranked' : null;
        if (startFlag) this._btn(c.left, y, c.total, 44, 'BAŞLAT', () => this.toasts.show(w.featureOffText(startFlag), 'warn'), 'off');
        else this._btn(c.left, y, c.total, 44, 'BAŞLAT', () => this._party({ action: 'start' }), 'good');
      }
      else if (pt.state === 'check') {
        const left = Math.max(0, Math.ceil((pt.checkLeftMs - (w._clockMs() - w.partyAt)) / 1000));
        this._btn(c.left, y, c.total, 44, `HAZIR ONAYI BEKLENİYOR (${left})`, null);
      } else this._btn(c.left, y, c.total, 44, 'MAÇA GİRİLİYOR', null);
    } else {
      const me = pt.members.find((m) => m.you);
      const ready = !!(me && me.ready);
      this._btn(c.left, y, c.total, 44, ready ? 'HAZIRIM (GERİ AL)' : 'HAZIRIM', pt.state === 'go' ? null : () => this._party({ action: 'ready', ready: !ready }), ready ? 'good' : undefined);
    }
    y += 54;
    if (!leader && pt.state === 'check') y = note('Lider başlatmak istiyor: HAZIRIM düğmesine basılmalı.', y - 4, 28);
    this._btn(c.left, y, c.total, 34, 'LOBİDEN AYRIL', () => this._confirmLeaveLobby(pt), 'danger');
    return y + 44;
  }

  // ---- ARKADAŞLAR
  _buildFriends(d, y) {
    const c = this._cols();
    this._btn(c.left, y, c.total, 34, 'ARKADAŞ EKLE (AD YA DA KİMLİK İLE)', () => this._addFriend(), 'good');
    y += 44;
    if (d.incoming.length) {
      y = this._section(`GELEN İSTEKLER (${d.incoming.length})`, c, y);
      for (const p of d.incoming) {
        y = this._personRow(p, c, y, [
          { label: 'KABUL', tone: 'good', fn: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'accept', key: p.pid }, 'Artık arkadaşlar.') },
          { label: 'RED', fn: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'decline', key: p.pid }, 'İstek reddedildi.') },
        ], 'Arkadaşlık isteği gönderdi');
      }
      y += 6;
    }
    if (d.outgoing.length) {
      y = this._section(`GÖNDERİLEN İSTEKLER (${d.outgoing.length})`, c, y);
      for (const p of d.outgoing) {
        y = this._personRow(p, c, y, [{ label: 'GERİ AL', fn: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'cancel', key: p.pid }, 'İstek geri alındı.') }], 'Yanıt bekleniyor');
      }
      y += 6;
    }
    y = this._section(`ARKADAŞLAR (${d.friends.length} / ${d.max})`, c, y);
    if (!d.friends.length) { this._add(text(this, c.left + 8, y + 4, 'Arkadaş yok. Ad ya da kimlik ile eklenebilir veya DAVET sekmesi kullanılabilir.', 12, THEME_CSS.textSoft, false, 6).setWordWrapWidth(c.total - 16)); y += 44; }
    for (const p of d.friends) {
      y = this._personRow(p, c, y, [{ label: 'ÇIKAR', tone: 'danger', fn: () => this._confirmRemove(p) }]);
    }
    return y;
  }

  _addFriend() {
    openTextInput(this, {
      title: 'ARKADAŞ EKLE', hint: 'Oyuncunun adını ya da kimliğini (pid) yaz.', placeholder: 'Ad ya da kimlik', max: 40, audio: this.audio,
      confirmLabel: 'İSTEK GÖNDER',
      onSubmit: (v) => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'request', key: v }, (r) => (r.result === 'friends' ? 'Artık arkadaşlar.' : 'Arkadaşlık isteği gönderildi.')),
    });
  }

  _confirmRemove(p) {
    this.modal.confirm({
      title: 'ARKADAŞLIKTAN ÇIK', body: `${p.name} arkadaş listenden çıkarılacak. Karşı taraf da listeden düşer.`, yesLabel: 'ÇIKAR', noLabel: 'VAZGEÇ', danger: true,
      onYes: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'remove', key: p.pid }, 'Arkadaşlıktan çıkarıldı.'),
    });
  }

  // ---- KLAN
  _emblemBox(x, y, size, idx) {
    const e = clanEmblem(idx);
    this._add(rect(this, x, y, size, size, e.color, 1, 6, THEME.line));
    this._add(text(this, x + size / 2, y + size / 2, e.mark, Math.round(size * 0.4), THEME_CSS.text, true, 7).setOrigin(0.5));
  }

  _buildClan(d, y) {
    const c = this._cols();
    const member = !!d.clan;
    if (!member && this._clanView === 'week') this._clanView = 'main'; // klandan çıkıldı: HAFTA görünümü yok
    y = this._clanTabs(member, c, y);
    if (this._clanView === 'rank') return this._buildClanRank(c, y);
    if (!member) return this._buildClanFinder(c, y);
    if (this._clanView === 'week') return this._buildClanWeek(c, y);
    const cl = d.clan;
    this._add(rect(this, c.left, y, c.total, 98, THEME.card, 1, 5, THEME.gold));
    this._emblemBox(c.left + 10, y + 10, 50, cl.emblem);
    this._add(text(this, c.left + 70, y + 10, `${cl.name}  [${cl.tag}]`, 17, THEME_CSS.text, true, 6));
    this._add(text(this, c.left + 70, y + 34, cl.desc || 'Açıklama yok.', 11, THEME_CSS.textSoft, false, 6));
    this._add(text(this, c.left + 70, y + 51, `${cl.members} / ${cl.max} üye  •  ${cl.type === 'open' ? 'Açık' : 'Başvuruyla'}  •  Rütben: ${{ leader: 'Lider', officer: 'Subay', member: 'Er' }[d.role]}`, 11, THEME_CSS.textDim, false, 6));
    this._add(text(this, c.left + 10, y + 70, `${cl.levelName}  •  SEVİYE ${cl.level}`, 11, THEME_CSS.goldSoft, true, 6));
    this._add(text(this, c.left + c.total - 10, y + 70, cl.kpTo === null ? `${fmtNum(cl.kp)} puan` : `${fmtNum(cl.kp)} / ${fmtNum(cl.kpTo)} puan`, 11, THEME_CSS.textDim, false, 6).setOrigin(1, 0));
    this._bar(c.left + 10, y + 86, c.total - 20, 6, cl.levelProgress, THEME.gold);
    y += 108;
    if (d.requests && d.requests.length) {
      y = this._section(`BAŞVURULAR (${d.requests.length})`, c, y);
      for (const p of d.requests) {
        y = this._personRow(p, c, y, [
          { label: 'KABUL', tone: 'good', fn: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'accept', key: p.pid }, 'Üye kabul edildi.') },
          { label: 'RED', fn: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'decline', key: p.pid }, 'Başvuru reddedildi.') },
        ], 'Klana katılmak istiyor');
      }
      y += 6;
    }
    y = this._section(`ÜYELER (${d.members.length})`, c, y);
    for (const m of d.members) {
      const btns = [];
      if (d.role === 'leader' && m.role === 'member') btns.push({ label: 'SUBAY YAP', fn: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'promote', key: m.pid }, 'Subay yapıldı.') });
      if (d.role === 'leader' && m.role === 'officer') btns.push({ label: 'ER YAP', fn: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'demote', key: m.pid }, 'Er yapıldı.') });
      const rank = { leader: 0, officer: 1, member: 2 };
      if (d.role !== 'member' && rank[m.role] > rank[d.role]) btns.push({ label: 'AT', tone: 'danger', fn: () => this._confirmKick(m) });
      y = this._personRow({ ...m, self: this._isOwnName(m.name) }, c, y, btns, `${m.roleLabel}  •  ${m.online ? 'Çevrimiçi' : agoText(m.lastSeenAt)}`);
    }
    y += 8;
    this._btn(c.left, y, c.total, 34, 'KLAN SOHBETİ', () => fadeTo(this, 'ChatScene'), 'good');
    y += 44;
    this._btn(c.left, y, c.total, 34, 'KLANI PAYLAŞ', () => this._shareOut(clanShareText(cl)));
    y += 44;
    this._btn(c.left, y, c.total, 34, 'KLANDAN AYRIL', () => this._confirmLeave(d), 'danger');
    return y + 44;
  }

  _confirmKick(m) {
    this.modal.confirm({ title: 'ÜYEYİ AT', body: `${m.name} klandan çıkarılacak.`, yesLabel: 'AT', noLabel: 'VAZGEÇ', danger: true, onYes: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'kick', key: m.pid }, 'Üye atıldı.') });
  }

  _confirmLeave(d) {
    const extra = d.role === 'leader' ? ' Liderlik en kıdemli subaya (yoksa en eski üyeye) geçer; klanda başka üye kalmadıysa klan kapanır.' : '';
    this.modal.confirm({ title: 'KLANDAN AYRIL', body: `${d.clan.name} klanından ayrılınacak.${extra}`, yesLabel: 'AYRIL', noLabel: 'VAZGEÇ', danger: true, onYes: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'leave' }, 'Klandan ayrılındı.') });
  }

  _buildClanFinder(c, y) {
    this._btn(c.left, y, c.total, 34, `KLAN KUR (${CLAN_COST} JETON)`, () => this._createClan(), 'good');
    y += 44;
    const half = Math.floor((c.total - 12) / 3);
    this._btn(c.left, y, half, 30, 'KLAN ARA (AD / ETİKET)', () => this._openClanSearch());
    this._btn(c.left + half + 6, y, half, 30, `EN AZ ÜYE: ${this._search.minMembers || 'HEPSİ'}`, () => {
      const steps = [0, 5, 10, 20];
      this._search.minMembers = steps[(steps.indexOf(this._search.minMembers) + 1) % steps.length]; this._reloadSearch();
    });
    this._btn(c.left + (half + 6) * 2, y, half, 30, this._search.country ? 'ÜLKEM: AÇIK' : 'ÜLKEM: KAPALI', () => { this._search.country = !this._search.country; this._reloadSearch(); });
    y += 40;
    const sr = this._data.search;
    if (!sr || !sr.ok) { this._add(text(this, c.left + 8, y + 4, sr ? reasonText(sr.reason) : 'Klanlar aranıyor…', 13, THEME_CSS.textSoft, false, 6)); return y + 36; }
    if (!sr.clans.length) { this._add(text(this, c.left + 8, y + 4, 'Klan bulunamadı. İlk klan kurulabilir.', 13, THEME_CSS.textSoft, false, 6)); return y + 36; }
    for (const cl of sr.clans) {
      this._add(rect(this, c.left, y, c.total, ROW_H + 4, THEME.card, 1, 5, THEME.line));
      this._emblemBox(c.left + 8, y + 6, 36, cl.emblem);
      this._add(text(this, c.left + 54, y + 7, `${cl.name}  [${cl.tag}]`, 14, THEME_CSS.text, true, 6));
      this._add(text(this, c.left + 54, y + 27, `${cl.members}/${cl.max} üye  •  ${cl.type === 'open' ? 'Açık' : 'Başvuruyla'}${cl.country ? `  •  ${cl.country}` : ''}`, 10, THEME_CSS.textDim, false, 6));
      const label = cl.requested ? 'BEKLİYOR' : cl.type === 'open' ? 'KATIL' : 'BAŞVUR';
      if (!cl.requested && cl.members < cl.max) this._btn(c.left + c.total - 90, y + 8, 82, 32, label, () => this._do(NET_EVENTS.SOCIAL_CLAN_JOIN, { id: cl.id }, (r) => (r.result === 'joined' ? 'Klana katılındı.' : 'Başvuru gönderildi.')), 'good');
      else this._add(text(this, c.left + c.total - 49, y + 24, cl.requested ? 'BEKLİYOR' : 'DOLU', 10, THEME_CSS.textDim, true, 6).setOrigin(0.5));
      y += ROW_H + 8;
    }
    return y;
  }

  async _reloadSearch() {
    const id = ++this._reqId;
    this._data.search = null; this._rebuild();
    const sr = await this.world.social(NET_EVENTS.SOCIAL_CLAN_SEARCH, this._searchArgs());
    if (id !== this._reqId) return;
    this._data.search = sr; this._rebuild();
  }

  /** Klan ara: yazı + sonuç listesi penceresi; sonuca dokunmak KATIL / BAŞVUR yapar. */
  _openClanSearch() {
    openSearchInput(this, {
      title: 'KLAN ARA', placeholder: 'Klan adı ya da etiketi', max: 20, initial: this._search.q, audio: this.audio,
      search: async (q) => {
        this._search.q = q;
        const r = await this.world.social(NET_EVENTS.SOCIAL_CLAN_SEARCH, this._searchArgs());
        return r.ok ? r.clans.map((cl) => ({ id: cl.id, title: `${cl.name}  [${cl.tag}]`, sub: `${cl.members}/${cl.max} üye  •  ${cl.type === 'open' ? 'Açık' : 'Başvuruyla'}`, action: cl.requested ? 'BEKLİYOR' : cl.members >= cl.max ? 'DOLU' : cl.type === 'open' ? 'KATIL' : 'BAŞVUR', raw: cl })) : [];
      },
      onPick: (r) => {
        if (r.raw.requested || r.raw.members >= r.raw.max) { this.toasts.show(r.raw.requested ? 'Başvuru zaten bekliyor.' : 'Klan dolu.', 'info'); return; }
        this._do(NET_EVENTS.SOCIAL_CLAN_JOIN, { id: r.id }, (res) => (res.result === 'joined' ? 'Klana katılındı.' : 'Başvuru gönderildi.'));
      },
    });
  }

  /** Klan kur: ad -> etiket -> amblem ızgarası -> açıklama -> giriş türü -> bedel onayı (100 Jeton). */
  _createClan() {
    const d = { name: '', tag: '', emblem: 0, desc: '', type: 'open' };
    const stepName = () => openTextInput(this, {
      title: 'KLAN ADI (1/5)', hint: '3-16 karakter; harf, rakam, boşluk. Uygunsuz adlar reddedilir.', placeholder: 'Klan adı', max: 16, min: 3, initial: d.name, audio: this.audio,
      confirmLabel: 'İLERİ', onSubmit: (v) => { d.name = v; stepTag(); },
    });
    const stepTag = () => openTextInput(this, {
      title: 'KLAN ETİKETİ (2/5)', hint: '2-4 harf ya da rakam. Aramada kullanılır.', placeholder: 'Örn: KZY', max: 4, min: 2, initial: d.tag, audio: this.audio,
      validate: (v) => (/^[A-Za-z0-9]+$/.test(v) ? null : 'Yalnızca harf ve rakam.'), confirmLabel: 'İLERİ',
      onSubmit: (v) => { d.tag = v.toUpperCase(); stepEmblem(); }, onCancel: stepName,
    });
    const stepEmblem = () => openChoiceGrid(this, {
      title: 'AMBLEM SEÇ (3/5)', hint: 'Hazır mat metal amblemlerden birini seç.', items: emblemItems(), selected: d.emblem, cols: 4, audio: this.audio,
      onSubmit: (i) => { d.emblem = i; stepDesc(); }, onCancel: stepTag,
    });
    const stepDesc = () => openTextInput(this, {
      title: 'AÇIKLAMA (4/5)', hint: 'İsteğe bağlı, en çok 80 karakter. Boş bırakılabilir.', placeholder: 'Kısa açıklama', max: 80, min: 0, initial: d.desc, audio: this.audio,
      confirmLabel: 'İLERİ', onSubmit: (v) => { d.desc = v; stepType(); }, onCancel: stepEmblem,
    });
    const stepType = () => this.modal.confirm({
      title: 'GİRİŞ TÜRÜ (5/5)', body: 'Klana nasıl girilsin?\n\nAÇIK: herkes doğrudan katılır.\nBAŞVURUYLA: başvuruları Lider / Subay onaylar.',
      yesLabel: 'AÇIK', noLabel: 'BAŞVURUYLA', onYes: () => { d.type = 'open'; stepConfirm(); }, onNo: () => { d.type = 'request'; stepConfirm(); },
    });
    const stepConfirm = () => this.modal.confirm({
      title: 'KLAN KURMA ONAYI',
      body: `${d.name.toUpperCase()} [${d.tag}]\nAmblem: ${CLAN_EMBLEMS[d.emblem].mark}  •  ${d.type === 'open' ? 'Açık giriş' : 'Başvuruyla giriş'}\n${d.desc || 'Açıklama yok.'}\n\nBedel: ${CLAN_COST} Jeton (iade edilmez).`,
      yesLabel: 'KUR', noLabel: 'VAZGEÇ',
      onYes: () => this._do(NET_EVENTS.SOCIAL_CLAN_CREATE, { name: d.name, tag: d.tag, emblem: d.emblem, desc: d.desc, type: d.type }, 'Klan kuruldu.'),
    });
    stepName();
  }



  // ---- KLAN İLERLEMESİ (Revizyon 95): HAFTA (seviye, görev, sandık) ve SIRALAMA görünümleri. Kurallar SUNUCUDA.
  _clanTabs(member, c, y) {
    const views = member ? [['main', 'KLANIM'], ['week', 'HAFTA'], ['rank', 'SIRALAMA']] : [['main', 'KLAN ARA'], ['rank', 'SIRALAMA']];
    const gap = 6; const w = Math.floor((c.total - gap * (views.length - 1)) / views.length);
    views.forEach(([id, label], i) => this._btn(c.left + i * (w + gap), y, w, 32, label, id === this._clanView ? null : () => this._setClanView(id), id === this._clanView ? 'good' : undefined));
    return y + 42;
  }

  _setClanView(v) {
    if (this._clanView === v) return;
    this._clanView = v;
    this.scroll = 0;
    this._rebuild();
    this._loadClanView();
  }

  /** HAFTA / SIRALAMA verisini çeker (önceki veri ekranda kalır; yanıp sönme yok). */
  async _loadClanView() {
    const id = ++this._cvReq;
    const v = this._clanView;
    if (v === 'week') {
      const r = await this.world.social(NET_EVENTS.SOCIAL_CLAN_WEEK, {});
      if (id !== this._cvReq) return;
      this._data.week = r;
    } else if (v === 'rank') {
      const r = await this.world.social(NET_EVENTS.SOCIAL_CLAN_RANK, { scope: this._rank.scope, league: this._rank.league });
      if (id !== this._cvReq) return;
      this._data.rank = r;
    } else return;
    this._rebuild();
  }

  _bar(x, y, w, h, ratio, color) {
    this._add(rect(this, x, y, w, h, THEME.line, 1, 3));
    const fw = Math.max(0, Math.min(1, ratio)) * w;
    if (fw > 0) this._add(rect(this, x, y, Math.max(3, fw), h, color, 1, 3));
  }

  _buildClanWeek(c, y) {
    const w = this._data.week;
    if (!w) { this._add(text(this, c.left + 8, y + 4, 'Yükleniyor…', 14, THEME_CSS.textSoft, false, 6)); return y + 36; }
    if (!w.ok) { this._add(text(this, c.left + 8, y + 4, clanProgressReason(w.reason), 14, THEME_CSS.textSoft, false, 6)); return y + 36; }
    const dim = THEME_CSS.textDim; const soft = THEME_CSS.textSoft;
    // seviye
    this._add(rect(this, c.left, y, c.total, 74, THEME.card, 1, 5, THEME.gold));
    this._add(text(this, c.left + 12, y + 8, `${w.level.name}  •  SEVİYE ${w.level.level} / ${CLAN_LEVELS.length}`, 15, THEME_CSS.goldSoft, true, 6));
    this._add(text(this, c.left + 12, y + 30, w.level.to === null ? `${fmtNum(w.kp)} klan puanı  •  son seviyeye ulaşıldı` : `${fmtNum(w.kp)} / ${fmtNum(w.level.to)} klan puanı  •  sıradaki: ${w.level.nextName}`, 11, soft, false, 6));
    this._bar(c.left + 12, y + 52, c.total - 24, 8, w.level.progress, THEME.gold);
    y += 84;
    // bu hafta
    const wk = w.week;
    y = this._section(`BU HAFTA  •  ${w.league.name} LİGİ  •  ${fmtNum(wk.kp)} PUAN  •  SIFIRLANMAYA ${leftText(wk.endsAt - Date.now())}`, c, y);
    for (const m of w.missions) {
      this._add(rect(this, c.left, y, c.total, 62, THEME.card, 1, 5, m.done ? THEME.green : THEME.line));
      this._add(text(this, c.left + 12, y + 7, m.title, 12, THEME_CSS.text, true, 6));
      this._add(text(this, c.left + c.total - 12, y + 7, m.done ? 'TAMAMLANDI' : `${m.value} / ${m.target}`, 12, m.done ? PAL_CSS.ok : THEME_CSS.text, true, 6).setOrigin(1, 0));
      this._add(text(this, c.left + 12, y + 25, m.text, 11, soft, false, 6).setWordWrapWidth(c.total - 24));
      this._bar(c.left + 12, y + 48, c.total - 24, 6, m.target > 0 ? m.value / m.target : 0, m.done ? THEME.green : THEME.gold);
      y += 70;
    }
    y += 4;
    // sandıklar
    y = this._section('HAFTALIK SANDIKLAR', c, y);
    const gap = 6; const cw = Math.floor((c.total - gap * 2) / 3);
    w.chests.forEach((ch, i) => {
      const x = c.left + i * (cw + gap);
      const state = ch.claimed ? 'ALINDI' : ch.unlocked ? (w.eligible ? 'AÇIK' : 'AÇIK, KATKI GEREKLİ') : 'KİLİTLİ';
      this._add(rect(this, x, y, cw, 84, THEME.card, 1, 5, ch.unlocked && !ch.claimed ? THEME.gold : THEME.line));
      this._add(text(this, x + cw / 2, y + 8, `${ch.tier} GÖREV`, 11, dim, true, 6).setOrigin(0.5, 0));
      this._add(text(this, x + cw / 2, y + 26, `${ch.jeton} Jeton`, 15, THEME_CSS.text, true, 6).setOrigin(0.5, 0));
      this._add(text(this, x + cw / 2, y + 46, ch.cosmetic ? '+ temel kozmetik' : ' ', 11, soft, false, 6).setOrigin(0.5, 0));
      this._add(text(this, x + cw / 2, y + 64, state, 11, ch.claimed ? dim : ch.unlocked ? PAL_CSS.ok : dim, true, 6).setOrigin(0.5, 0));
    });
    y += 94;
    const total = w.claimable + w.prevClaimable;
    if (total > 0) this._btn(c.left, y, c.total, 40, `SANDIKLARI AL (${total})`, () => this._claimChests(), 'good');
    else this._btn(c.left, y, c.total, 40, w.chests.some((x) => x.unlocked && !x.claimed) ? 'SANDIK İÇİN KATKI GEREKLİ' : 'ALINACAK SANDIK YOK', null);
    y += 48;
    if (w.prevClaimable > 0) { this._add(text(this, c.left + 4, y, `Geçen haftadan ${w.prevClaimable} sandık bu hafta sonuna kadar alınabilir.`, 11, soft, false, 6)); y += 20; }
    // katkım
    y = this._section('KATKIM', c, y + 2);
    this._add(text(this, c.left + 4, y, `${fmtNum(wk.myKp)} puan  •  ${wk.myMatches} maç  •  haftalık tavandan kalan: ${fmtNum(wk.capLeft)} / ${fmtNum(wk.cap)}`, 12, THEME_CSS.text, false, 6));
    y += 20;
    this._add(text(this, c.left + 4, y, `Sandık için bu hafta klan adına en az ${wk.minClaimMatches} maç sayılmalı. Klan: ${wk.contributors} üye puan getirdi, ${wk.matches} maç sayıldı.`, 11, soft, false, 6).setWordWrapWidth(c.total - 8));
    y += 34;
    this._add(text(this, c.left + 4, y, 'Puan katılım, sıralama ve bölgeye göre verilir; galibiyet şart değil. Özel maç puan vermez. Ödüller maç içi güç sağlamaz.', 11, dim, false, 6).setWordWrapWidth(c.total - 8));
    return y + 40;
  }

  async _claimChests() {
    if (this._busy) return;
    this._busy = true;
    const res = await this.world.social(NET_EVENTS.SOCIAL_CLAN_CLAIM, {});
    this._busy = false;
    if (res.ok) {
      const cos = res.cosmetics && res.cosmetics.length ? `  •  Kozmetik: ${res.cosmetics.map((x) => x.name).join(', ')}` : '';
      this.toasts.show(`Sandıklar alındı: +${res.jeton} Jeton${cos}`, 'good');
    } else this.toasts.show(clanProgressReason(res.reason), 'info');
    this._loadClanView();
  }

  _buildClanRank(c, y) {
    const r = this._data.rank;
    const dim = THEME_CSS.textDim; const soft = THEME_CSS.textSoft;
    // süzgeçler: hafta + lig
    const half = Math.floor((c.total - 6) / 2);
    [['week', 'BU HAFTA'], ['prev', 'GEÇEN HAFTA']].forEach(([id, label], i) => this._btn(c.left + i * (half + 6), y, half, 30, label, this._rank.scope === id ? null : () => this._setRank({ scope: id }), this._rank.scope === id ? 'good' : undefined));
    y += 38;
    const lgs = [[-1, 'HEPSİ'], ...CLAN_LEAGUES.map((l) => [l.index, l.name])];
    const lw = Math.floor((c.total - 6 * (lgs.length - 1)) / lgs.length);
    lgs.forEach(([id, label], i) => this._btn(c.left + i * (lw + 6), y, lw, 28, label, this._rank.league === id ? null : () => this._setRank({ league: id }), this._rank.league === id ? 'good' : undefined));
    y += 38;
    if (!r) { this._add(text(this, c.left + 8, y + 4, 'Yükleniyor…', 14, soft, false, 6)); return y + 36; }
    if (!r.ok) { this._add(text(this, c.left + 8, y + 4, clanProgressReason(r.reason), 14, soft, false, 6)); return y + 36; }
    if (r.mine) {
      this._add(rect(this, c.left, y, c.total, 40, THEME.card, 1, 5, THEME.gold));
      this._add(text(this, c.left + 12, y + 7, `KLANIN: #${r.mine.rank} / ${r.total}`, 13, THEME_CSS.goldSoft, true, 6));
      this._add(text(this, c.left + 12, y + 24, `${fmtNum(r.mine.kp)} puan  •  ${r.mine.leagueName} LİGİ`, 11, soft, false, 6));
      y += 48;
    }
    y = this._section(`${this._rank.scope === 'prev' ? 'GEÇEN HAFTA' : 'BU HAFTA'}  •  ${r.total} KLAN${r.scope === 'week' ? `  •  SIFIRLANMAYA ${leftText(r.endsAt - Date.now())}` : ''}`, c, y);
    if (!r.rows.length) {
      this._add(text(this, c.left + 8, y + 4, this._rank.scope === 'prev' ? 'Geçen hafta puan alan klan yok.' : 'Bu hafta henüz puan alan klan yok.', 13, soft, false, 6));
      return y + 36;
    }
    for (const row of r.rows) {
      this._add(rect(this, c.left, y, c.total, ROW_H, THEME.card, 1, 5, row.mine ? THEME.gold : THEME.line));
      this._add(text(this, c.left + 10, y + 12, `#${row.rank}`, 13, row.rank <= 3 ? THEME_CSS.goldSoft : THEME_CSS.text, true, 6));
      this._emblemBox(c.left + 52, y + 5, 32, row.emblem);
      this._add(text(this, c.left + 94, y + 5, `${row.name}  [${row.tag}]`, 13, THEME_CSS.text, true, 6));
      this._add(text(this, c.left + 94, y + 24, `${row.levelName}  •  ${row.members} üye  •  ${row.leagueName}`, 11, dim, false, 6));
      this._add(text(this, c.left + c.total - 12, y + 14, `${fmtNum(row.kp)} P`, 13, THEME_CSS.text, true, 6).setOrigin(1, 0));
      y += ROW_H + 4;
    }
    y += 6;
    this._add(text(this, c.left + 4, y, `Sıralama haftalık puana göredir; lig kademeleri: ${CLAN_LEAGUES.map((l) => `${l.name} ${fmtNum(l.from)}+`).join(', ')}. Hafta Pazartesi 00:00'da (Türkiye saati) yenilenir.`, 11, dim, false, 6).setWordWrapWidth(c.total - 8));
    return y + 44;
  }

  _setRank(patch) {
    this._rank = { ...this._rank, ...patch };
    this._data.rank = null;
    this._rebuild();
    this._loadClanView();
  }

  // ---- ENGELLENENLER
  _buildBlocked(d, y) {
    const c = this._cols();
    y = this._section(`ENGELLENENLER (${d.blocked.length})`, c, y);
    if (!d.blocked.length) { this._add(text(this, c.left + 8, y + 4, 'Engellenen oyuncu yok. Oyuncu kartındaki ENGELLE ile eklenebilir.', 12, THEME_CSS.textSoft, false, 6).setWordWrapWidth(c.total - 16)); return y + 44; }
    for (const p of d.blocked) {
      this._add(rect(this, c.left, y, c.total, ROW_H - 4, THEME.card, 1, 5, THEME.line));
      this._add(text(this, c.left + 12, y + 8, p.name, 14, THEME_CSS.text, true, 6));
      this._add(text(this, c.left + 12, y + 26, rankLabel(p.rankIndex), 10, THEME_CSS.textDim, false, 6));
      this._btn(c.left + c.total - 130, y + 6, 122, ROW_H - 16, 'ENGELİ KALDIR', () => this._do(NET_EVENTS.SOCIAL_BLOCK, { action: 'unblock', key: p.pid }, 'Engel kaldırıldı.'), 'good');
      y += ROW_H;
    }
    return y;
  }


  // ---- DAVET
  _buildInvite(d, y) {
    const c = this._cols();
    this._add(rect(this, c.left, y, c.total, 96, THEME.card, 1, 5, THEME.gold));
    this._add(text(this, c.left + 14, y + 10, 'DAVET KODU', 11, THEME_CSS.textDim, true, 6));
    this._add(text(this, c.left + c.total / 2, y + 44, d.code || '------', 34, THEME_CSS.goldSoft, true, 6).setOrigin(0.5));
    this._add(text(this, c.left + c.total / 2, y + 78, `Davet edilen kişi ${d.level}. seviyeye gelince iki taraf da ${d.reward} Jeton kazanır.`, 11, THEME_CSS.textSoft, false, 6).setOrigin(0.5));
    y += 106;
    this._btn(c.left, y, c.total, 34, 'KODU PAYLAŞ', () => this._shareCode(d.code), 'good');
    y += 44;
    if (!d.redeemed) { this._btn(c.left, y, c.total, 34, 'DAVET KODU GİR', () => this._redeem()); y += 44; }
    else this._add(text(this, c.left + 4, y + 4, d.invitedDone ? 'Davet ödülü alındı.' : `Davet edildi: ${d.level}. seviyeye gelince ${d.reward} Jeton verilir.`, 12, THEME_CSS.textSoft, false, 6));
    if (d.redeemed) y += 28;
    this._add(text(this, c.left + 4, y + 4, `Davet edilenler: ${d.invited}   •   Seviye 5'e ulaşan (en çok ${d.maxRewards}): ${d.rewarded}`, 12, THEME_CSS.textSoft, true, 6));
    return y + 30;
  }

  async _shareCode(code) {
    return this._shareOut(inviteShareText(code));
  }

  /** Revizyon 87: tek paylaşım yolu (eklenti -> navigator.share -> pano -> toast). */
  async _shareOut(msg) {
    const res = await shareText(msg);
    const t = shareToast(res, msg);
    if (t) this.toasts.show(t, 'info');
  }

  _redeem() {
    openTextInput(this, {
      title: 'DAVET KODU GİR', hint: 'Arkadaşının 6 haneli davet kodu.', placeholder: 'ABC234', max: 6, min: 6, audio: this.audio, confirmLabel: 'KULLAN',
      validate: (v) => (/^[A-Za-z0-9]{6}$/.test(v) ? null : '6 harf ya da rakam olmalı.'),
      onSubmit: (v) => this._do(NET_EVENTS.SOCIAL_INVITE_REDEEM, { code: v.toUpperCase() }, (r) => `${r.inviter} ile arkadaş olundu.${r.rewarded ? ` +${r.rewarded} Jeton` : ''}`),
    });
  }

  // ---------------------------------------------------------------- kaydırma / dokunma
  _viewH() { return Math.max(60, this.h - this._top()); }
  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }
  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this.content.setY(this._top() - this.scroll);
  }

  _onDown(pointer, over) {
    if (this.modal && this.modal.isOpen) return;
    if (over && over.length > 0) return;
    if (pointer.y < this._top()) return;
    this._drag = { id: pointer.id, lastY: pointer.y, startY: pointer.y, moved: false, t: this.time.now };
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
    if (d.moved || this._busy) return;
    const ly = pointer.y - this._top() + this.scroll;
    const h = this._pickHit(pointer.x, ly);
    if (h) { if (this.audio && this.audio.play) this.audio.play('click'); h.fn(); }
  }

  /** Dokunulan hedef: önce görünür dikdörtgeni içeren ilk kayıt; yoksa dokunma payı içindeki (px/py/pw/ph) merkeze en yakın kayıt. */
  _pickHit(x, ly) {
    const exact = this._hits.find((q) => x >= q.x && x <= q.x + q.w && ly >= q.y && ly <= q.y + q.h);
    if (exact) return exact;
    let best = null;
    let bestD = Infinity;
    for (const q of this._hits) {
      if (q.pw === undefined || x < q.px || x > q.px + q.pw || ly < q.py || ly > q.py + q.ph) continue;
      const d = (x - (q.x + q.w / 2)) ** 2 + (ly - (q.y + q.h / 2)) ** 2;
      if (d < bestD) { bestD = d; best = q; }
    }
    return best;
  }

  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._rebuild();
  }

  update(time, delta) {
    if (this.tab === 'lobby' && this.world.party && this.world.party.state === 'check') { // hazır onayı sayacı
      const s = Math.floor(time / 500);
      if (s !== this._lobbyTick) { this._lobbyTick = s; this._rebuild(); }
    }
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
