// =====================================================================
// VANTAGE: World PvP - js/scenes/AuthScene.js
// Giriş ekranı. Revizyon 37'de araştırmaya dayanarak YENİDEN tasarlandı.
//
// ARAŞTIRMA SONUCU (mobil fetih / PvP oyunlarının giriş ekranları: CoD Mobile, Warzone Mobile, Marvel Snap,
// Clash, Rise of Kingdoms; Apple ve Hive rehberleri):
//   - Oyuncu en çok 2 dokunuşta oyunda olmalı; ana yol tek BÜYÜK düğmedir ("oyna"), misafir girişi varsayılandır,
//     hesap bağlama ikincil durur ve oyun içinde de teklif edilir.
//   - Giriş ekranı bir tanıtım sayfası değildir: vaat metni, kartlar, ilk açılışta zorunlu rehber penceresi
//     ekran sayısını artırır (her ekran oyuncu kaybettirir). Anlatım oyuna (eğitim odasına) ve isteğe bağlı düğmeye taşınır.
//   - En iyi örnekler oyunun KENDİSİNİ vitrine koyar (anahtar görsel / canlı sahne) ve ilk ekranı oyunun üslubuna uydurur.
//   - Misafir için veri kaybı uyarısı kısa ve açık yazılır (Hive: "misafir girişi veriyi garanti etmez").
//   - Bağlantı durumu küçük ve köşede durur; düğmeyi engellemez.
//
// REVİZYON 56 (Seçenek 2A + 3A + 5A + 6B):
//   - HİYERARŞİ: en büyük, dolgulu düğme "MİSAFİR OYNA"; altında iki küçük ÇERÇEVELİ düğme yan yana: "Hesabı Bağla" ve "Kurtarma Kodu".
//     "Nasıl Oynanır" alt satırda yasal bağlantıların yanında küçük bir bağlantıdır (YENİ rozeti korunur). Misafir uyarısı bu ekranda
//     YOKTUR (daha sakin ekran): uyarı eğitim bitince / ilk satın alımdan önce bir kez ve Ayarlar'daki rozetle gösterilir.
//   - ARKA PLAN (3A): mat zeytin zemin + soluk ızgara + yavaşça dönen soluk radar tarama çizgisi (WarRoomLayer). Parallax YOK,
//     canlı harita YOK: logo ve düğmeler öne çıkar. Hareketi azalt / pil tasarrufunda tarama durağan çizilir.
//   - KURTARMA KODU (5A): "Kurtarma Kodu" 5+5 bloklu giriş penceresini açar (YAPIŞTIR / YAZ / GİR).
//   - HESABI BAĞLA (6B): iki adımlı onay: önce "Bu hesaba bağlanacak: [adres]", sonra "BAĞLANDI" sonucu.
//
// // Bağlı hesabı olan oyuncu bu ekranı görmez: doğrudan Ana Menü açılır (otomatik giriş).
// Sunucuya bağlanma burada başlar ama hesap oyuncu seçene kadar AÇILMAZ (Network.deferGuestHello).
// `layoutInfo` testler için ölçüleri verir.
// =====================================================================
import Phaser from 'phaser';
import { NET_STATUS } from '../systems/Emitter.js';
import { authReasonText } from '../systems/Auth.js';
import { openLegal, APP_VERSION } from '../data/legal.js';
import { INTRO_CARDS, HOWTO_DOC, hasSeenHowto, markHowtoSeen } from '../data/howto.js';
import { COLORS, text, title, rect, button, fitText, ToastManager } from '../ui/Widgets.js';
import { drawLogo, makeIcon } from '../ui/Icons.js';
import { AuthModals, runLinkFlow } from '../ui/AuthModals.js';
import { WarRoomLayer } from '../ui/WarRoomLayer.js';
import { runtime } from '../ui/UiRuntime.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { ModalHost } from '../ui/Modal.js';
import { fadeIn, shutterTo } from '../utils/Transitions.js';
import { applySafeViewport } from '../ui/Layout.js';
import { AgeGate } from '../systems/AgeGate.js';
import { openAgeGate } from '../ui/AgeGateUi.js';

/** Giriş ekranı ana düğmesi (Revizyon 56): kısa ve net. */
export const GUEST_LABEL = 'MİSAFİR OYNA';
export const LINK_LABEL = 'HESABI BAĞLA';
export const RECOVERY_LABEL = 'KURTARMA KODU';
/** Eski kısa uyarı (Revizyon 56'dan beri Giriş ekranında GÖSTERİLMEZ; uyarı eğitim sonrası / satın alma öncesi pencerede). */
export const AUTH_WARNING = 'Uyarı: Hesabını bağlamazsan cihaz değiştirdiğinde verilerin silinir';

const SCRIM = 0x0a0d09; // mat koyu zemin (okunabilirlik perdesi)
const OLIVE_BASE = 0x1a1f15; // mat zeytin zemin (3A)
const OLIVE_GRID = 0x7d8a63; // soluk zeytin ızgara / radar
const anim = (ms) => Math.max(60, Math.round(ms * runtime.profile.uiAnim));

export class AuthScene extends Phaser.Scene {
  constructor() {
    super({ key: 'AuthScene' });
  }

  /** Yaş kapısı: cevaplanana kadar pencere yeniden açılır (GERİ ile kapatılamaz); uygunsa sahne yeniden kurulur. */
  _ageGuard() {
    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    const open = () => {
      if (this.ageGate.isOk()) {
        const ads = this.registry.get('ads');
        if (ads && typeof ads.init === 'function') ads.init();
        this.scene.restart();
        return;
      }
      if (!this.modal.isOpen) openAgeGate(this.modal, this.ageGate, { onDone: () => open() });
    };
    open();
    this.time.addEvent({ delay: 500, loop: true, callback: () => { if (!this.ageGate.isOk() && !this.modal.isOpen) open(); } });
  }

  create() {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.auth = this.registry.get('auth');
    this.audio = this.registry.get('audio');
    this._unsubs = [];
    this._busy = false;
    this._applySafe();

    // Revizyon 92: YAŞ KAPISI her şeyden önce (otomatik girişten de önce). 13 yaş altı oyuna alınmaz.
    this.ageGate = this.registry.get('ageGate') || new AgeGate();
    if (!this.ageGate.isOk()) { this._ageGuard(); return; }

    // Bağlı hesap + kayıtlı kimlik: giriş ekranı gerekmez, doğrudan menüye (otomatik giriş; menü kapakları açarak girer)
    if (this.auth && !this.auth.needsAuthScreen()) {
      this.network.connect();
      this.skipped = true;
      this.scene.start('MenuScene', { entry: true });
      return;
    }
    this.skipped = false;
    this.warRoom = null;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this.modals = new AuthModals(this, this.modal, { audio: this.audio, toasts: this.toasts });

    this._build();
    this._makeBackground();
    this._layout();
    this._playIntro();

    // Bağlantı hazır olsun (Hesabı Bağla hemen çalışsın); hesap AÇILMAZ
    if (this.world.updateRequired) this.modals.updateRequired(this.world.updateRequired);
    this._unsubs.push(this.world.on('updateRequired', (u) => this.modals.updateRequired(u)));
    this.network.connect();
    this._unsubs.push(this.network.on('status', () => this._refreshConnection()));
    this._refreshConnection();

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());

    // Revizyon 37: rehber artık KENDİLİĞİNDEN açılmaz (ekran sayısını artırıyordu); yalnızca YENİ rozeti vardır.
    this.howtoAutoShown = false;
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    if (this.scale) this.scale.off('resize', this._onResize, this);
    if (this.modal) this.modal.close();
    if (this.toasts) this.toasts.destroy();
    if (this.warRoom) this.warRoom.destroy();
    this.warRoom = null;
  }

  // -------------------------------------------------------------------
  // KURULUM
  // -------------------------------------------------------------------
  _build() {
    this.bgRect = rect(this, 0, 0, this.w, this.h, OLIVE_BASE, 1, -10);
    this.veil = rect(this, 0, 0, this.w, this.h, 0x000000, 1, 2);
    this.scrim = this.add.graphics().setDepth(3);

    // Sol: kalkan + büyük stencil marka + alt yazı + çizgi + tek satır slogan
    this.logoGfx = this.add.graphics().setDepth(10);
    this.wordmark = title(this, 0, 0, 'VANTAGE', 56, THEME_CSS.text, 10).setOrigin(0, 0.5);
    this.subtitle = text(this, 0, 0, 'W O R L D   P v P', 14, THEME_CSS.iceSoft, true, 10).setOrigin(0, 0.5);
    this.rule = this.add.graphics().setDepth(10);
    this.tagItems = INTRO_CARDS.map((c) => ({
      def: c,
      icon: makeIcon(this, c.icon, 0, 0, 16, c.tone).setDepth(11),
      label: title(this, 0, 0, c.title, 13, THEME_CSS.text, 11).setOrigin(0, 0.5),
    }));
    this.tagDots = [this.add.graphics().setDepth(11), this.add.graphics().setDepth(11)];

    // Sağ: tek BÜYÜK dolgulu düğme + altında iki küçük ÇERÇEVELİ düğme (2A)
    const a = this.audio;
    this.guestBtn = button(this, GUEST_LABEL, 300, 68, () => this._playGuest(), {
      fill: COLORS.btnActive, size: 22, audio: a, display: true, icon: 'soldier', iconSize: 26,
    });
    this.ring = this.add.graphics().setDepth(11);
    this.linkBtn = button(this, LINK_LABEL, 146, 44, () => this._link(), { fill: COLORS.panel, size: 13, audio: a });
    this.recBtn = button(this, RECOVERY_LABEL, 146, 44, () => this._recover(), { fill: COLORS.panel, size: 13, audio: a });
    this.frameGfx = this.add.graphics().setDepth(13);   // küçük düğmelerin ince çerçevesi
    this.howBadgeGfx = this.add.graphics().setDepth(16);
    this.howBadgeTxt = text(this, 0, 0, 'YENİ', 10, '#1a1407', true, 17).setOrigin(0.5);

    // Sağ üst: bağlantı durumu (nokta + yazı)
    this.connDot = this.add.graphics().setDepth(20);
    this.connText = text(this, 0, 0, '', 11, THEME_CSS.textDim, true, 20).setOrigin(1, 0.5);

    // Alt: yasal bağlantılar + sürüm
    this.howLink = this._makeLink('Nasıl Oynanır', 'how');
    this.privacyLink = this._makeLink('Gizlilik Politikası', 'privacy');
    this.termsLink = this._makeLink('Kullanım Şartları', 'terms');
    this.dot = text(this, 0, 0, '•', 12, THEME_CSS.textMute, false, 10).setOrigin(0.5, 0.5);
    this.dot2 = text(this, 0, 0, '•', 12, THEME_CSS.textMute, false, 10).setOrigin(0.5, 0.5);
    this.versionText = text(this, 0, 0, `v${APP_VERSION}`, 11, THEME_CSS.textMute, true, 10).setOrigin(0, 0.5);
  }

  _makeLink(label, kind) {
    const t = text(this, 0, 0, label, 13, THEME_CSS.iceSoft, true, 11).setOrigin(0.5, 0.5);
    const hit = rect(this, 0, 0, 120, 44, 0xffffff, 0.001, 12);
    hit.setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => (kind === 'how' ? this._openHowto() : this._openLegal(kind)));
    const line = this.add.graphics().setDepth(10);
    return { t, hit, line, kind };
  }

  /** 3A: mat zeytin zemin + soluk ızgara + yavaş radar taraması. Parallax ve canlı harita YOK. */
  _makeBackground() {
    this.mapMode = false;
    try {
      this.warRoom = new WarRoomLayer(this, { depth: 1.5, silhouette: false, gridColor: OLIVE_GRID, gridAlpha: 0.14 });
    } catch (_) {
      this.warRoom = null; // süs: hata oyunu engellemez
    }
  }

  /** Açılış: harita perdesi açılır, sol blok yumuşakça belirir, OYNA düğmesinin halkası nabız atar. */
  _playIntro() {
    const tw = this.tweens;
    if (!tw || !tw.add) { this.veil.setAlpha(0); return; }
    tw.add({ targets: this.veil, alpha: 0, duration: anim(350), ease: 'Sine.easeOut' });
    const lefts = [this.wordmark, this.subtitle];
    lefts.forEach((o, i) => {
      o.setAlpha(0);
      tw.add({ targets: o, alpha: 1, duration: anim(420), delay: anim(120 + i * 110), ease: 'Sine.easeOut' });
    });
    if (runtime.profile.uiAnim >= 0.3) {
      this.ring.setAlpha(0.2);
      tw.add({ targets: this.ring, alpha: 0.75, duration: anim(1000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  _drawScrim(W, H, leftW, rightX) {
    const g = this.scrim;
    g.clear();
    const strips = 22;
    // sol (marka) ve sağ (düğmeler) için yatay sönümlü perde: harita arkada görünür, yazılar okunur
    const base = 0.36; // radar yazıların arkasında kalırsa okunurluk için hafif yan perdeler
    if (base > 0) {
      for (let i = 0; i < strips; i++) {
        const a = base * (1 - i / strips) ** 1.6;
        const sw = Math.ceil(leftW / strips);
        g.fillStyle(SCRIM, a);
        g.fillRect(i * sw, 0, sw + 1, H);
      }
      const rw = W - rightX;
      for (let i = 0; i < strips; i++) {
        const a = (base - 0.1) * (1 - i / strips) ** 1.6;
        const sw = Math.ceil(rw / strips);
        g.fillStyle(SCRIM, a);
        g.fillRect(W - (i + 1) * sw, 0, sw + 1, H);
      }
      g.fillStyle(SCRIM, 0.22);
      g.fillRect(0, 0, W, H);
    }
    // üst ve alt şerit (durum ve alt bağlantılar için)
    g.fillStyle(SCRIM, 0.4);
    g.fillRect(0, 0, W, 30);
    g.fillRect(0, H - 44, W, 44);
    g.fillStyle(THEME.rivet, 1);
    g.fillRect(0, 30, W, 1);
    g.fillRect(0, H - 45, W, 1);
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    this.bgRect.setSize(W, H);
    this.veil.setSize(W, H);
    if (this.warRoom) this.warRoom.resize(W, H);

    const compact = H < 400;
    const m = compact ? 16 : 30;
    const top = 30;                       // üst şerit yüksekliği
    const footH = 44;
    const availTop = top;
    const availBottom = H - footH;
    const cy = Math.round((availTop + availBottom) / 2);

    // ---- Sağ sütun ----
    const RW = Math.max(220, Math.min(320, Math.round(W * 0.33)));
    const rx = W - m - RW;
    const hPlay = compact ? 60 : 76;
    const hRow = compact ? 38 : 42;
    const gap = compact ? 10 : 14;
    const total = hPlay + gap + hRow;
    let y = Math.round(cy - total / 2) + (compact ? 4 : 8);
    const playY = y;
    this.guestBtn.resize(RW, hPlay);
    this.guestBtn.setPos(rx, playY);
    y += hPlay + gap;
    const half = Math.floor((RW - 8) / 2);
    this.linkBtn.resize(half, hRow);
    this.linkBtn.setPos(rx, y);
    this.recBtn.resize(half, hRow);
    this.recBtn.setPos(rx + half + 8, y);
    const rowY = y;
    // küçük düğmelerin ince, mat çerçevesi (2A: "çerçeveli")
    this.frameGfx.clear();
    this.frameGfx.lineStyle(1, THEME.rivet, 1);
    this.frameGfx.strokeRect(rx + 0.5, rowY + 0.5, half - 1, hRow - 1);
    this.frameGfx.strokeRect(rx + half + 8.5, rowY + 0.5, half - 1, hRow - 1);
    const noteY = rowY + hRow;
    const noteH = 0;

    // Ana düğmenin nabız halkası
    this.ring.clear();
    this.ring.lineStyle(2, THEME.gold, 1);
    this.ring.strokeRect(rx - 4, playY - 4, RW + 8, hPlay + 8);

    // ---- Sol blok (dikeyde ortalı) ----
    const LW = Math.min(W - m * 2 - RW - 24, compact ? 330 : 520);
    const lx = m;
    const sh = compact ? 26 : 38;                          // kalkan yarı yüksekliği
    const wordFont = compact ? 40 : Math.min(64, Math.max(44, Math.round(LW * 0.13)));
    const wordH = Math.round(wordFont * 1.05);
    const subH = compact ? 16 : 20;
    const tagH = compact ? 22 : 26;
    const g1 = compact ? 5 : 8;
    const blockH = wordH + g1 + subH + g1 + 3 + g1 + tagH;
    const by = Math.round(cy - blockH / 2) - (compact ? 2 : 4);

    this.logoGfx.clear();
    drawLogo(this.logoGfx, lx + sh, by + wordH / 2, sh);
    const tx = lx + sh * 2 + (compact ? 12 : 16);
    const tw = lx + LW - tx;
    this.wordmark.setFontSize(wordFont);
    this.wordmark.setPosition(tx, by + wordH / 2);
    fitText(this.wordmark, tw, 0.5);
    this.subtitle.setFontSize(compact ? 11 : 14);
    this.subtitle.setPosition(tx, by + wordH + g1 + subH / 2);
    fitText(this.subtitle, tw, 0.7);
    const ruleY = by + wordH + g1 + subH + g1;
    this.rule.clear();
    this.rule.fillStyle(THEME.rivet, 1);
    this.rule.fillRect(tx, ruleY, 52, 2);
    this.rule.fillStyle(THEME.gold, 1);
    this.rule.fillRect(tx + 56, ruleY, 20, 2);

    // slogan: GENİŞLE · İNŞA ET · FETHET (tek satır, sığmazsa küçülür)
    const tagY = ruleY + 3 + g1 + tagH / 2;
    const fontTag = compact ? 12 : 14;
    const iconS = compact ? 14 : 18;
    this.tagItems.forEach((t) => { t.label.setFontSize(fontTag); });
    const dotW = 18;
    let natural = 0;
    this.tagItems.forEach((t) => { natural += iconS + 6 + t.label.width; });
    natural += dotW * 2;
    const k = natural > LW ? Math.max(0.65, LW / natural) : 1;
    let cx = lx;
    const tagBoxes = [];
    this.tagItems.forEach((t, i) => {
      t.icon.setDisplaySize(iconS * k, iconS * k);
      t.icon.setPosition(cx + (iconS * k) / 2, tagY);
      t.label.setScale(k);
      t.label.setPosition(cx + iconS * k + 6 * k, tagY);
      const w = iconS * k + 6 * k + t.label.width * k;
      tagBoxes.push({ x: cx, y: tagY - tagH / 2, w, h: tagH });
      cx += w;
      if (i < this.tagItems.length - 1) {
        const dg = this.tagDots[i];
        dg.clear();
        dg.fillStyle(THEME.gold, 1);
        dg.fillRect(Math.round(cx + (dotW * k) / 2 - 2), Math.round(tagY - 2), 4, 4);
        cx += dotW * k;
      }
    });

    this._drawScrim(W, H, lx + LW + 90, rx - 70);

    // ---- Sağ üst: bağlantı durumu ----
    this.connText.setFontSize(compact ? 10 : 11);
    this.connText.setPosition(W - m, Math.round(top / 2) + 1);
    this._placeConnDot();

    // ---- Alt: Nasıl Oynanır + yasal bağlantılar (ortalı) + sürüm (solda) ----
    const fy = H - Math.round(footH / 2);
    const wH = Math.max(this.howLink.t.width, 60);
    const wP = Math.max(this.privacyLink.t.width, 60);
    const wT = Math.max(this.termsLink.t.width, 60);
    // dokunma alanları (en az 88 px) birbirine girmesin: konumlar vuruş kutularının genişliğinden hesaplanır
    const hw = (w) => Math.max(88, Math.round(w) + 24);
    const hH = hw(wH);
    const hP = hw(wP);
    const hT = hw(wT);
    const gapL = 4;
    const totalW = hH + hP + hT + gapL * 2;
    const x0 = Math.round(W / 2 - totalW / 2);
    const x1 = Math.round(x0 + hH / 2);
    const x2 = Math.round(x0 + hH + gapL + hP / 2);
    const x3 = Math.round(x0 + hH + gapL + hP + gapL + hT / 2);
    this._placeLink(this.howLink, x1, fy, wH);
    this._placeLink(this.privacyLink, x2, fy, wP);
    this._placeLink(this.termsLink, x3, fy, wT);
    this.dot.setPosition(Math.round(x0 + hH + gapL / 2), fy);
    this.dot2.setPosition(Math.round(x0 + hH + gapL + hP + gapL / 2), fy);
    this.versionText.setPosition(m, fy);
    this._placeBadge(x1 + Math.round(wH / 2) + 4, fy - 9);   // YENİ rozeti (rehber görülmediyse)

    // Test ve hata ayıklama için ölçüler
    this.layoutInfo = {
      compact,
      map: false,
      left: { x: lx, y: by, w: LW, h: blockH },
      wordmark: { x: tx, y: by, w: tw, h: wordH },
      tagline: { x: lx, y: tagY - tagH / 2, w: LW, h: tagH, items: tagBoxes },
      right: { x: rx, y: playY, w: RW, h: noteY + noteH - playY },
      play: { x: rx, y: playY, w: RW, h: hPlay },
      row: { y: rowY, h: hRow, half, linkX: rx, recX: rx + half + 8 },
      note: { x: rx, y: noteY, w: RW, h: noteH },
      links: { y: fy, how: x1, privacy: x2, terms: x3 },
      status: { y: Math.round(top / 2) + 1 },
      footY: fy,
      top,
      bottom: availBottom,
    };
  }

  _placeConnDot() {
    const g = this.connDot;
    g.clear();
    const s = this.network ? this.network.status : NET_STATUS.IDLE;
    let col = THEME.gold;
    if (s === NET_STATUS.CONNECTED) col = THEME.green !== undefined ? THEME.green : 0x6f9a52;
    else if (s === NET_STATUS.OFFLINE) col = THEME.red !== undefined ? THEME.red : 0xb8504a;
    const x = Math.round(this.connText.x - this.connText.width - 12);
    const y = this.connText.y;
    g.fillStyle(col, 1);
    g.fillRect(x - 3, Math.round(y) - 3, 6, 6);
  }

  _placeBadge(x, y) {
    const show = !hasSeenHowto();
    this.howBadgeGfx.clear();
    this.howBadgeTxt.setVisible(show);
    if (!show) return;
    const w = 34;
    const h = 16;
    this.howBadgeGfx.fillStyle(THEME.gold, 1);
    this.howBadgeGfx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    this.howBadgeTxt.setPosition(x, y);
  }

  _placeLink(l, cx, cy, w) {
    l.t.setPosition(cx, cy);
    const hitW = Math.max(88, Math.round(w) + 24);
    l.hit.setPosition(cx - hitW / 2, cy - 22).setSize(hitW, 44);
    if (l.hit.input && l.hit.input.hitArea && l.hit.input.hitArea.setSize) l.hit.input.hitArea.setSize(hitW, 44);
    l.line.clear();
    l.line.fillStyle(THEME.ice, 0.7);
    l.line.fillRect(Math.round(cx - w / 2), Math.round(cy + 9), Math.round(w), 1);
  }

  /** Çentik / yuvarlak köşe / gezinme çubuğunun içinde kalan güvenli alanı kullan (Revizyon 39). */
  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    if (this.modal) this.modal.close();
    this._layout();
  }

  _refreshConnection() {
    const s = this.network.status;
    let label = 'Sunucu: bağlanılıyor…';
    let color = THEME_CSS.goldSoft;
    if (s === NET_STATUS.CONNECTED) { label = 'Sunucu: bağlı'; color = THEME_CSS.greenSoft; }
    else if (s === NET_STATUS.OFFLINE) { label = 'Sunucu: çevrimdışı'; color = THEME_CSS.redSoft; }
    else if (s === NET_STATUS.RECONNECTING) { label = 'Sunucu: yeniden bağlanılıyor…'; color = THEME_CSS.goldSoft; }
    const diag = s !== NET_STATUS.CONNECTED && this.network.diagText ? this.network.diagText() : '';
    if (diag) label += `  (${diag})`;
    this.connText.setText(label).setColor(color);
    this._placeConnDot();
  }

  // -------------------------------------------------------------------
  // EYLEMLER
  // -------------------------------------------------------------------
  /** OYNA: hesap açmadan Ana Menü'ye (hesap sunucuda arka planda açılır; kayıtlı kimlik varsa o kullanılır). */
  _playGuest() {
    if (this._busy || (this.modal && this.modal.isOpen)) return;
    this.network.connect();
    this.network.startGuest();
    shutterTo(this, 'MenuScene');
  }

  /** KURTARMA KODU: 5+5 bloklu giriş penceresi (YAPIŞTIR / YAZ / GİR); sunucu doğrular, hesap bu cihaza bağlanır. */
  _recover() {
    if (this._busy || (this.modal && this.modal.isOpen) || !this.auth) return;
    this.modals.recoveryEntry({ onSubmit: (code) => this._submitRecovery(code) });
  }

  async _submitRecovery(input) {
    if (this._busy) return;
    this._busy = true;
    try {
      this.network.connect();
      const res = await this.auth.recoverWithCode(input);
      if (res.ok) {
        if (this.audio) this.audio.play('coin');
        this.toasts.show('Hesabına giriş yapıldı.', 'good');
        shutterTo(this, 'MenuScene');
      } else {
        this.toasts.show(authReasonText(res.reason), 'warn');
      }
    } finally {
      this._busy = false;
    }
  }

  /** HESABI BAĞLA (6B): iki adımlı onay: "Bu hesaba bağlanacak: [adres]" -> "BAĞLANDI". */
  async _link() {
    if (this._busy || (this.modal && this.modal.isOpen) || !this.auth) return;
    this._busy = true;
    try {
      const res = await runLinkFlow({ auth: this.auth, modals: this.modals, toasts: this.toasts, audio: this.audio });
      if (res.ok) shutterTo(this, 'MenuScene');
    } finally {
      this._busy = false;
    }
  }

  _openLegal(kind) {
    if (this._busy || (this.modal && this.modal.isOpen)) return;
    openLegal(kind, this.modal);
  }

  /** NASIL OYNANIR: 3 sayfalık rehber (yalnızca düğmeyle). Açıldığı an "gösterildi" bayrağı yazılır, YENİ rozeti kalkar. */
  _openHowto() {
    if (this._busy || !this.modal || this.modal.isOpen) return;
    markHowtoSeen();
    this._placeBadge(0, 0);
    this.modal.pages({ title: HOWTO_DOC.title, pages: HOWTO_DOC.pages });
  }

  update(time) {
    if (this.skipped || !this.toasts) return;
    this.toasts.update(time, this.w / 2, this.h - 52);
  }
}
