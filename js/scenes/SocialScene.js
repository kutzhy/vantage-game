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
import { NET_EVENTS } from '../config.js';
import { applySafeViewport } from '../ui/Layout.js';
import { COLORS, text, rect, button, ToastManager } from '../ui/Widgets.js';
import { buildHeaderBar, layoutHeaderBar } from '../ui/HeaderBar.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { PAL_CSS, flagGlyph } from '../ui/Plates.js';
import { ModalHost } from '../ui/Modal.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { openTextInput, openChoiceGrid, openSearchInput, emblemItems } from '../ui/InputModal.js';
import { shareText, shareToast, inviteShareText, clanShareText } from '../data/social.js';
import { agoText, rankLabel, clanEmblem, CLAN_EMBLEMS } from '../ui/SocialUi.js';

const HEADER_H = 50;
const TAB_H = 38;
const PAD = 12;
const ROW_H = 44;
const MAX_W = 760;
const CLAN_COST = 100;
const TABS = Object.freeze([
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
    this._data = { friends: null, clan: null, invite: null, search: null };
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
    this.tabBtns = TABS.map((t) => ({ id: t.id, btn: button(this, t.label, 100, TAB_H - 4, () => this._setTab(t.id), { depth: 22, size: 12, audio: this.audio }) }));
    this._layoutHeader();
  }

  _layoutHeader() {
    layoutHeaderBar(this, this._top());
    this.sub.setPosition(104, 32);
    const cw = this.w / TABS.length;
    this.tabBtns.forEach((t, i) => {
      t.btn.resize(cw - 4, TAB_H - 4).setPos(i * cw + 2, HEADER_H);
      t.btn.setFill(t.id === this.tab ? COLORS.btnActive : COLORS.btn);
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
    else if (this.tab === 'friends') y = this._buildFriends(d, y);
    else if (this.tab === 'clan') y = this._buildClan(d, y);
    else if (this.tab === 'blocked') y = this._buildBlocked(d, y);
    else y = this._buildInvite(d, y);
    this._contentH = y + 12;
    this.sub.setText({ friends: 'Arkadaşlar, istekler ve çevrimiçi durum', clan: `Klan kurma bedeli ${CLAN_COST} Jeton`, invite: '5. seviyede iki taraf da Jeton kazanır', blocked: 'Engellediğin oyuncular: istek, davet ve sohbet kapalı' }[this.tab]);
    this._applyScroll();
  }

  _btn(x, y, w, h, label, fn, tone) {
    const fill = tone === 'danger' ? THEME.redDeep : tone === 'good' ? THEME.greenDeep : THEME.btn;
    this._add(rect(this, x, y, w, h, fill, 1, 5, THEME.line));
    this._add(text(this, x + w / 2, y + h / 2, label, 11, THEME_CSS.text, true, 7).setOrigin(0.5));
    this._hits.push({ x, y, w, h, fn });
  }

  _section(label, c, y) {
    this._add(text(this, c.left + 2, y, label, 11, THEME_CSS.textDim, true, 6));
    return y + 18;
  }

  _personRow(p, c, y, rightButtons, subText) {
    this._add(rect(this, c.left, y, c.total, ROW_H - 4, THEME.card, 1, 5, THEME.line));
    const dot = p.online ? THEME.green : THEME.textDim;
    this._add(rect(this, c.left + 10, y + 16, 9, 9, dot, 1, 6));
    const g = flagGlyph(p.flag);
    this._add(text(this, c.left + 28, y + 8, `${g ? `[${g}] ` : ''}${p.name}`, 14, THEME_CSS.text, true, 6));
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

  // ---- ARKADAŞLAR
  _buildFriends(d, y) {
    const c = this._cols();
    this._btn(c.left, y, c.total, 34, 'ARKADAŞ EKLE (AD YA DA KİMLİK İLE)', () => this._addFriend(), 'good');
    y += 44;
    if (d.incoming.length) {
      y = this._section(`GELEN İSTEKLER (${d.incoming.length})`, c, y);
      for (const p of d.incoming) {
        y = this._personRow(p, c, y, [
          { label: 'KABUL', tone: 'good', fn: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'accept', key: p.pid }, 'Artık arkadaşsınız.') },
          { label: 'RED', fn: () => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'decline', key: p.pid }, 'İstek reddedildi.') },
        ], 'Sana arkadaşlık isteği gönderdi');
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
      onSubmit: (v) => this._do(NET_EVENTS.SOCIAL_FRIEND_ACT, { action: 'request', key: v }, (r) => (r.result === 'friends' ? 'Artık arkadaşsınız.' : 'Arkadaşlık isteği gönderildi.')),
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
    if (!d.clan) return this._buildClanFinder(c, y);
    const cl = d.clan;
    this._add(rect(this, c.left, y, c.total, 70, THEME.card, 1, 5, THEME.gold));
    this._emblemBox(c.left + 10, y + 10, 50, cl.emblem);
    this._add(text(this, c.left + 70, y + 10, `${cl.name}  [${cl.tag}]`, 17, THEME_CSS.text, true, 6));
    this._add(text(this, c.left + 70, y + 34, cl.desc || 'Açıklama yok.', 11, THEME_CSS.textSoft, false, 6));
    this._add(text(this, c.left + 70, y + 51, `${cl.members} / ${cl.max} üye  •  ${cl.type === 'open' ? 'Açık' : 'Başvuruyla'}  •  Rütben: ${{ leader: 'Lider', officer: 'Subay', member: 'Er' }[d.role]}`, 10, THEME_CSS.textDim, false, 6));
    y += 80;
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
      y = this._personRow(m, c, y, btns, `${m.roleLabel}  •  ${m.online ? 'Çevrimiçi' : agoText(m.lastSeenAt)}`);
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
    const extra = d.role === 'leader' ? ' Liderlik en kıdemli subaya (yoksa en eski üyeye) geçer; klanda yalnız sen kaldıysan klan kapanır.' : '';
    this.modal.confirm({ title: 'KLANDAN AYRIL', body: `${d.clan.name} klanından ayrılacaksın.${extra}`, yesLabel: 'AYRIL', noLabel: 'VAZGEÇ', danger: true, onYes: () => this._do(NET_EVENTS.SOCIAL_CLAN_ACT, { action: 'leave' }, 'Klandan ayrıldın.') });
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
    if (!sr.clans.length) { this._add(text(this, c.left + 8, y + 4, 'Klan bulunamadı. İlk klanı sen kurabilirsin.', 13, THEME_CSS.textSoft, false, 6)); return y + 36; }
    for (const cl of sr.clans) {
      this._add(rect(this, c.left, y, c.total, ROW_H + 4, THEME.card, 1, 5, THEME.line));
      this._emblemBox(c.left + 8, y + 6, 36, cl.emblem);
      this._add(text(this, c.left + 54, y + 7, `${cl.name}  [${cl.tag}]`, 14, THEME_CSS.text, true, 6));
      this._add(text(this, c.left + 54, y + 27, `${cl.members}/${cl.max} üye  •  ${cl.type === 'open' ? 'Açık' : 'Başvuruyla'}${cl.country ? `  •  ${cl.country}` : ''}`, 10, THEME_CSS.textDim, false, 6));
      const label = cl.requested ? 'BEKLİYOR' : cl.type === 'open' ? 'KATIL' : 'BAŞVUR';
      if (!cl.requested && cl.members < cl.max) this._btn(c.left + c.total - 90, y + 8, 82, 32, label, () => this._do(NET_EVENTS.SOCIAL_CLAN_JOIN, { id: cl.id }, (r) => (r.result === 'joined' ? 'Klana katıldın.' : 'Başvurun gönderildi.')), 'good');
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
        this._do(NET_EVENTS.SOCIAL_CLAN_JOIN, { id: r.id }, (res) => (res.result === 'joined' ? 'Klana katıldın.' : 'Başvurun gönderildi.'));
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
      title: 'AÇIKLAMA (4/5)', hint: 'İsteğe bağlı, en çok 80 karakter. Boş bırakabilirsin.', placeholder: 'Kısa açıklama', max: 80, min: 0, initial: d.desc, audio: this.audio,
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
    this._add(text(this, c.left + 14, y + 10, 'DAVET KODUN', 11, THEME_CSS.textDim, true, 6));
    this._add(text(this, c.left + c.total / 2, y + 44, d.code || '------', 34, THEME_CSS.goldSoft, true, 6).setOrigin(0.5));
    this._add(text(this, c.left + c.total / 2, y + 78, `Davet edilen kişi ${d.level}. seviyeye gelince iki taraf da ${d.reward} Jeton kazanır.`, 11, THEME_CSS.textSoft, false, 6).setOrigin(0.5));
    y += 106;
    this._btn(c.left, y, c.total, 34, 'KODU PAYLAŞ', () => this._shareCode(d.code), 'good');
    y += 44;
    if (!d.redeemed) { this._btn(c.left, y, c.total, 34, 'DAVET KODU GİR', () => this._redeem()); y += 44; }
    else this._add(text(this, c.left + 4, y + 4, d.invitedDone ? 'Davet ödülü alındı.' : `Davet edildi: ${d.level}. seviyeye gelince ${d.reward} Jeton verilir.`, 12, THEME_CSS.textSoft, false, 6));
    if (d.redeemed) y += 28;
    this._add(text(this, c.left + 4, y + 4, `Davet ettiklerin: ${d.invited}   •   Seviye 5'e ulaşan (en çok ${d.maxRewards}): ${d.rewarded}`, 12, THEME_CSS.textSoft, true, 6));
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
    const h = this._hits.find((q) => pointer.x >= q.x && pointer.x <= q.x + q.w && ly >= q.y && ly <= q.y + q.h);
    if (h) { if (this.audio && this.audio.play) this.audio.play('click'); h.fn(); }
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
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * (delta / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    this.toasts.update(time, this.w / 2, this.h - 10);
  }
}
