// =====================================================================
// VANTAGE: World PvP - js/scenes/MenuScene.js
// Ana Menü ve Auth.
//
//   - Oyuncu Profil Kartı: bayrak, isim (dokun = değiştir), rütbe, seviye,
//     XP çubuğu, Jeton, hesap durumu
//   - Sağ üstte DİŞLİ (Ayarlar): ses, hesap yönetimi (bağla / çıkış / sil), yasal metinler, sürüm (SettingsScene).
//     Misafir / hesap girişi artık Giriş ekranında (AuthScene) ve Ayarlar'da; menüde giriş düğmesi YOK.
//   - Lig kartı: Ranked lig rozeti (Er III ... Mareşal I) + LP çubuğu;
//     Mareşal'in ismi ALEVLİ çerçeveyle gösterilir
//   - Profil kartına dokunmak (adın dışında) -> ProfileScene (kariyer istatistikleri)
//   - "Oyuna Başla" -> GameScene (lobiye girer), "RANKED" (Seviye 10'da açılır; bir kez açılınca KALICI),
//     "Mağaza" -> StoreScene, "Görevler" -> QuestScene, "Sezon" -> SeasonScene, "Liderlik" -> LeaderboardScene
//   - Alt kısımda banner reklam alanı (POLİTİKA: banner SADECE ana menüde)
//   - Ses aç/kapa butonu
// =====================================================================
import Phaser from 'phaser';
import { LOBBY, RANKED, STORE_CONFIG, BANNER_HEIGHT } from '../config.js';
import { validateName, nameReasonText } from '../data/names.js';
import { GameMap, MAP_WIDTH, MAP_HEIGHT, TERRAIN } from '../systems/Map.js';
import { NET_STATUS } from '../systems/Emitter.js';
import { formatNumber } from '../systems/ClientWorld.js';
import { APP_VERSION } from '../data/legal.js';
import { getFlag, drawFlag } from '../data/flags.js';
import { COLORS, text, title, rect, panel, button, bar, fitText, ToastManager } from '../ui/Widgets.js';
import { PAL, PAL_CSS } from '../ui/Plates.js';
import { drawFlameFrame } from '../ui/Neon.js';
import { drawLogo, makeIcon, setIcon, rankIconId, medalIconId, medalMetal, medalMetalCss } from '../ui/Icons.js';
import { THEME, THEME_CSS, TERRAIN_COLORS } from '../ui/Theme.js';
import { flameTick, backdropMoves } from '../ui/UiRuntime.js';
import { tileBaseRgb, computeWaterDistance } from '../ui/MapStyle.js';
import { VolumePanel } from '../ui/VolumePanel.js';
import { SECTIONS } from '../ui/HeaderBar.js';
import { ModalHost } from '../ui/Modal.js';
import { fadeIn, fadeTo, openShutters } from '../utils/Transitions.js';
import { applySafeViewport } from '../ui/Layout.js';

const MENU_MAP_KEY = 'vantage-menu-map';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: 'MenuScene' });
  }

  /** @param {{entry?: boolean}} [data] entry: girişten geliniyor (AuthScene.shutterTo): çelik kapaklar açılarak girilir */
  create(data) {
    this._entry = !!(data && data.entry);
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.ads = this.registry.get('ads');
    this.auth = this.registry.get('auth');
    this.audio = this.registry.get('audio');

    this._applySafe();
    this._unsubs = [];
    this._busy = false;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this._alive = true;
    this._renaming = false;

    // Banner reklam: sadece menüde
    if (this.ads) this.ads.showBanner();

    this._buildBackdrop();
    this._buildTitle();
    this._buildProfileCard();
    this._buildButtons();
    this._buildMisc();

    this._layout();
    this._refresh();
    if (this._entry) openShutters(this); // Revizyon 36: girişten sonra efektli açılış (düz solma yerine)

    // Sunucuya erkenden bağlan (Oyuna Başla daha hızlı olur)
    this.network.connect();
    this.network.refreshAccount(); // maçtan dönünce güncel Jeton / XP (sunucu cüzdanı)

    this._unsubs.push(this.world.on('profile', () => this._refresh()));
    this._unsubs.push(this.network.on('status', () => this._refreshConnection()));
    if (this.audio) this._unsubs.push(this.audio.on('change', () => this._refreshSound()));

    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    this._alive = false;
    if (this.modal) this.modal.close();
    this.modal = null;
    for (const off of this._unsubs) off();
    this._unsubs = [];
    this.scale.off('resize', this._onResize, this);
    if (this.ads) this.ads.hideBanner(); // banner menüden çıkınca kapanır
    if (this.toasts) this.toasts.destroy();
    if (this.volPanel) this.volPanel.destroy();
    this.volPanel = null;
  }

  // -------------------------------------------------------------------
  // ARKA PLAN: soluk dünya haritası
  // -------------------------------------------------------------------
  _buildBackdrop() {
    this.bgRect = rect(this, 0, 0, this.w, this.h, COLORS.bg, 1, 0);

    if (!this.textures.exists(MENU_MAP_KEY)) {
      const map = GameMap.createWorld();
      const tex = this.textures.createCanvas(MENU_MAP_KEY, MAP_WIDTH, MAP_HEIGHT);
      const ctx = tex.getContext();
      const img = ctx.createImageData(MAP_WIDTH, MAP_HEIGHT);
      const px = new Uint32Array(img.data.buffer);
      // Oyundakiyle aynı palet + biyom tonları (orman / çöl / dağ)
      const table = {
        [TERRAIN.WATER]: TERRAIN_COLORS.water,
        [TERRAIN.PLAIN]: TERRAIN_COLORS.plain,
        [TERRAIN.HIGHLAND]: TERRAIN_COLORS.highland,
        [TERRAIN.STRAIT]: TERRAIN_COLORS.strait,
        shallow: TERRAIN_COLORS.waterShallow,
        depthTiles: THEME.waterDepthTiles,
        shore: TERRAIN_COLORS.shore,
        shoreMix: THEME.shoreMix,
      };
      const waterDist = computeWaterDistance(map);
      for (let i = 0; i < map.size; i++) {
        const c = tileBaseRgb(i % MAP_WIDTH, (i / MAP_WIDTH) | 0, map.terrain[i], table, waterDist[i], map.coastal[i] === 1);
        px[i] = (255 << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0]);
      }
      ctx.putImageData(img, 0, 0);
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    this.bgMap = this.add.image(0, 0, MENU_MAP_KEY).setOrigin(0.5).setAlpha(0.34).setDepth(1);
  }

  // -------------------------------------------------------------------
  // BAŞLIK
  // -------------------------------------------------------------------
  _buildTitle() {
    // Vektörel marka logosu (kalkan + dünya haritası + iç içe V): Phaser Graphics
    this.logoGfx = this.add.graphics().setDepth(10);
    this.wordmark = title(this, 0, 0, 'VANTAGE', 30, THEME_CSS.text, 10).setOrigin(0, 0.5); // stencil, gölge yok
    this.subtitle = text(this, 0, 0, 'W O R L D   P v P', 14, THEME_CSS.iceSoft, true, 10).setOrigin(0, 0.5);
    this.subRule = this.add.graphics().setDepth(10);
  }

  /** Logoyu ve yanındaki alt başlığı ortalar. */
  _layoutTitle() {
    const W = this.w;
    const s = 32;                          // kalkan yarı yüksekliği
    const textW = Math.max(this.wordmark.width || 0, this.subtitle.width || 0) || 180;
    const total = s * 1.64 + 18 + textW;
    const lx = Math.round((W - total) / 2 + s * 0.82);
    const ly = 42;
    this.logoGfx.clear();
    drawLogo(this.logoGfx, lx, ly, s);
    const tx = lx + s * 0.82 + 18;
    this.wordmark.setPosition(tx, ly - 12);
    this.subRule.clear();
    this.subRule.fillStyle(THEME.rivet, 1);
    this.subRule.fillRect(tx, ly + 7, 44, 2);
    this.subRule.fillStyle(THEME.green, 1); // Revizyon 50: altın süs yok; sönük haki işaret
    this.subRule.fillRect(tx + 48, ly + 7, 14, 2);
    this.subtitle.setPosition(tx, ly + 21);
  }

  // -------------------------------------------------------------------
  // PROFİL KARTI
  // -------------------------------------------------------------------
  _buildProfileCard() {
    this.card = panel(this, 0, 0, 300, 190, 10);
    this.nameFlame = this.add.graphics().setDepth(11.5); // Mareşal alev çerçevesi
    // Kartın tamamı dokunulabilir: PROFİL (ad alanı üstte kalır ve adı değiştirir)
    this.cardHit = rect(this, 0, 0, 300, 190, 0xffffff, 0.001, 10.5);
    this.cardHit.setInteractive({ useHandCursor: true });
    this.cardHit.on('pointerdown', () => this._openProfile());
    this.profileHint = text(this, 0, 0, 'PROFİL  >', 10, THEME_CSS.greenSoft, true, 12).setOrigin(1, 0);

    this.flagFrame = rect(this, 0, 0, 68, 48, THEME.panel, 1, 11, PAL.info);
    this.flagGfx = this.add.graphics().setDepth(12);

    // Revizyon 45: ad + KALEM düğmesi (eski soluk "dokun" yazısı yerine mobil oyunlardaki gibi açık bir düzenle düğmesi); seviye rozeti bayrağın köşesinde
    this.nameText = text(this, 0, 0, '', 18, THEME_CSS.text, true, 12);
    this.editBox = rect(this, 0, 0, 30, 30, THEME.panel, 1, 12.5, THEME.steel);
    this.editIc = makeIcon(this, 'pencil', 0, 0, 16, THEME.textSoft).setDepth(13);
    this.nameHit = rect(this, 0, 0, 180, 40, 0xffffff, 0.001, 13);
    this.nameHit.setInteractive({ useHandCursor: true });
    this.nameHit.on('pointerdown', () => this._rename());
    this.lvBox = rect(this, 0, 0, 34, 20, THEME.green, 1, 12.5, THEME.greenDeep);
    this.lvText = text(this, 0, 0, '1', 12, '#14110a', true, 13).setOrigin(0.5);

    this.rankIc = makeIcon(this, 'rank_0', 0, 0, 20, THEME.greenSoft).setDepth(12);
    this.rankText = text(this, 0, 0, '', 14, THEME_CSS.greenSoft, true, 12);
    this.xpBar = bar(this, 200, 8, THEME.green, 12);
    this.xpText = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 12);

    this.tokenIc = makeIcon(this, 'token', 0, 0, 15, THEME.ice).setDepth(12);
    this.tokenLbl = text(this, 0, 0, 'JETON', 11, THEME_CSS.textDim, true, 12);
    this.tokenVal = text(this, 0, 0, '0', 24, THEME_CSS.iceSoft, true, 12);
    // JETON DÜĞMESİ (Revizyon 35 / D4): Jeton bloğuna dokunmak Mağaza'nın JETON sekmesini açar. "+" kutusu dokunulabilir olduğunu söyler.
    this.tokenHit = rect(this, 0, 0, 120, 44, 0xffffff, 0.001, 13);
    this.tokenHit.setInteractive({ useHandCursor: true });
    this.tokenHit.on('pointerdown', () => this._openStore('tokens'));
    this.tokenPlus = rect(this, 0, 0, 22, 22, THEME.green, 1, 12, THEME.greenSoft);
    this.tokenPlusTxt = text(this, 0, 0, '+', 16, THEME_CSS.text, true, 12).setOrigin(0.5);
    this.authText = text(this, 0, 0, '', 12, THEME_CSS.textSoft, false, 12);

    // Ranked lig bloğu
    this.leagueIc = makeIcon(this, 'swords', 0, 0, 15, THEME.textDim).setDepth(12);
    this.leagueLbl = text(this, 0, 0, 'LİG', 11, THEME_CSS.textDim, true, 12);
    this.leagueBadge = makeIcon(this, 'rank_0', 0, 0, 22, THEME.goldSoft).setDepth(12);
    this.leagueVal = text(this, 0, 0, '', 16, THEME_CSS.goldSoft, true, 12);
    this.lpBar = bar(this, 120, 6, PAL.gold, 12);
    this.lpText = text(this, 0, 0, '', 11, THEME_CSS.textDim, false, 12);
  }

  // -------------------------------------------------------------------
  // BUTONLAR
  // -------------------------------------------------------------------
  _buildButtons() {
    const a = this.audio;
    this.startBtn = button(this, 'HIZLI MAÇ', 300, 48, () => this._start(), {
      // Revizyon 51: zeytin-haki ailesi (etiket 5,6:1); R50'deki mavi-gri dolgu çerçeveyle renk olarak çatışıyordu
      fill: THEME.greenDeep, size: 18, audio: a, display: true,
    });
    // Revizyon 49: görsel hiyerarşi: HIZLI MAÇ en büyük + çerçeve (R50/R51: sabit haki; yalnızca görsel; düzen / ölçüler değişmez)
    this.startRing = this.add.graphics().setDepth(11);
    this.rankedBtn = button(this, '', 300, 48, () => this._openRanked(), {
      fill: SECTIONS.ranked.deep, size: 15, audio: a, icon: 'swords',
    });
    this.storeBtn = button(this, 'MAĞAZA', 150, 40, () => this._openStore(), {
      fill: SECTIONS.store.deep, size: 14, audio: a, iconTop: true, iconSize: 20, icon: 'store', display: true,
    });
    // Envanter (Revizyon 28): sahip olunanlar + doğrudan KUŞAN
    this.invBtn = button(this, SECTIONS.inventory.label, 150, 40, () => this._openInventory(), {
      fill: SECTIONS.inventory.deep, size: 14, audio: a, iconTop: true, iconSize: 20, icon: 'flag', display: true,
    });
    this.questBtn = button(this, 'GÖREVLER', 150, 40, () => this._openQuests(), {
      fill: SECTIONS.quests.deep, size: 14, audio: a, iconTop: true, iconSize: 20, icon: 'target', display: true,
    });
    // Sezon: aylık ödül hattı (Revizyon 25). Hazır ödül varsa yeşil + sayı.
    this.seasonBtn = button(this, SECTIONS.season.label, 150, 40, () => this._openSeason(), {
      fill: SECTIONS.season.deep, size: 14, audio: a, iconTop: true, iconSize: 20, icon: 'crown', display: true,
    });
    // Liderlik: global En İyi 100 (Ranked LP ve Seviye / XP) - Revizyon 26
    this.leaderBtn = button(this, SECTIONS.leaderboard.label, 150, 40, () => this._openLeaderboard(), {
      fill: SECTIONS.leaderboard.deep, size: 14, audio: a, iconTop: true, iconSize: 20, icon: 'star', display: true,
    });
  }

  _buildMisc() {
    this.connText = text(this, 12, 10, '', 11, THEME_CSS.textDim, true, 20);
    // SES düğmesi Müzik / Efekt kaydırıcılarının olduğu paneli açar (kapat/aç panelin içinde)
    this.soundBtn = button(this, 'SES', 56, 44, () => this.volPanel && this.volPanel.toggle(), {
      size: 11, depth: 20, audio: this.audio,
    });
    // AYARLAR: dişli simgesi (vektör) -> SettingsScene
    this.settingsBtn = button(this, '', 48, 44, () => this._openSettings(), {
      size: 11, depth: 20, audio: this.audio, icon: 'gear', iconSize: 20,
    });
    this.volPanel = this.audio ? new VolumePanel(this, this.audio, { depth: 90 }) : null;
    this.version = text(this, 0, 0, `v${APP_VERSION}`, 10, THEME_CSS.textMute, false, 20).setOrigin(1, 1);
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  _inset() {
    return this.ads && this.ads.bannerVisible ? BANNER_HEIGHT + 6 : 0;
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    const bottom = H - this._inset();

    this.bgRect.setSize(W, H);
    const s = Math.max(W / MAP_WIDTH, H / MAP_HEIGHT) * 1.04; // %4 taşma: kayma sırasında kenar boşluğu görünmez
    this.bgMap.setScale(s).setPosition(W / 2, H / 2);
    this._bgBase = { x: W / 2, y: H / 2 };

    this._layoutTitle();

    // Revizyon 36 (oyun tasarımcısı gözüyle): ekran genişledikçe kart + düğme sütunu birlikte BÜYÜR (eskiden 340 / 320 px
    // tavanları geniş telefonda ortada boşluk bırakıyordu); yazılar ölçeklenir, dokunma hedefleri büyür.
    const topY = 84;
    const availH = Math.max(150, bottom - topY - 8);
    const kf = Math.max(0.95, Math.min(1.3, Math.min(W / 640, H / 360))); // yazı ölçeği
    const margin = 24;
    const gap = 6;

    // Sol: profil kartı (kalan genişliği doldurur, sütunla aynı yükseklik)
    const cardW = Math.max(224, Math.min(400, Math.round(W * 0.44)));
    const colW = Math.min(470, W - cardW - margin * 3);
    const cardWFill = W - colW - margin * 3;
    const cardH = Math.min(availH, 250);
    const cx = margin;
    const ky = Math.max(0.74, Math.min(1.25, cardH / 204)); // dikey yayılma
    const Y = (v) => topY + Math.round(v * ky);
    this._cardW = cardWFill;
    const cw = cardWFill;
    this.card.setPosition(cx, topY).setSize(cw, cardH);
    this.cardHit.setPosition(cx, topY).setSize(cw, cardH);
    if (this.cardHit.input && this.cardHit.input.hitArea && this.cardHit.input.hitArea.setSize) this.cardHit.input.hitArea.setSize(cw, cardH);
    this.profileHint.setFontSize(Math.round(12 * kf));
    this.profileHint.setPosition(cx + cw - 12, topY + 14);

    this.flagFrame.setPosition(cx + 14, topY + 14);
    this.flagGfx.setPosition(0, 0);
    this.nameText.setFontSize(Math.round(20 * kf));
    this.nameText.setPosition(cx + 96, topY + 12);
    this._nameX = cx + 96;
    this._nameY = topY + 12;
    this._nameMaxW = Math.max(60, cw - 96 - 44 - 64); // kalem düğmesi + sağ üstteki PROFİL düğmesi için pay
    this.lvBox.setPosition(cx + 14 + 68 - 36, topY + 14 + 48 - 12);
    this.lvText.setPosition(cx + 14 + 68 - 36 + 17, topY + 14 + 48 - 12 + 10);
    this._placeNameEdit();
    this.rankText.setFontSize(Math.round(15 * kf));
    this.rankIc.setPosition(cx + 106, topY + Math.max(62, Math.round(40 + 26 * kf)));
    this.rankText.setPosition(cx + 122, topY + Math.max(52, Math.round(30 + 26 * kf)));

    const barW = cw - 28;
    this.xpBar.bg.setPosition(cx + 14, Y(88));
    this.xpBar.fg.setPosition(cx + 14, Y(88));
    this.xpBar.bg.setSize(barW, 8);
    this._xpBarW = barW;
    this.xpText.setFontSize(Math.round(12 * kf));
    this.xpText.setPosition(cx + 14, Y(100));

    // Jeton + lig blokları (aynı hizada iki sütun)
    const lgx = cx + Math.round(cw * 0.46);
    this.tokenLbl.setFontSize(Math.round(12 * kf));
    this.tokenVal.setFontSize(Math.round(26 * kf));
    this.tokenIc.setPosition(cx + 22, Y(133));
    this.tokenLbl.setPosition(cx + 34, Y(124));
    this.tokenVal.setPosition(cx + 14, Y(141));
    // Jeton düğmesi: sol blok (lig bloğuna kadar); "+" kutusu sağ kenarda. En az 44 px yüksek (dokunma hedefi)
    const tokW = Math.max(84, lgx - cx - 14);
    this.tokenHit.setPosition(cx + 8, Y(118));
    this.tokenHit.setSize(tokW, 52);
    if (this.tokenHit.input && this.tokenHit.input.hitArea && this.tokenHit.input.hitArea.setSize) this.tokenHit.input.hitArea.setSize(tokW, 52);
    this.tokenPlus.setPosition(cx + 8 + tokW - 28, Y(141));
    this.tokenPlusTxt.setPosition(cx + 8 + tokW - 17, Y(141) + 10);

    this.leagueLbl.setFontSize(Math.round(12 * kf));
    this.leagueVal.setFontSize(Math.round(17 * kf));
    this.leagueIc.setPosition(lgx + 8, Y(133));
    this.leagueLbl.setPosition(lgx + 20, Y(124));
    this.leagueBadge.setPosition(lgx + 11, Y(154));
    this.leagueVal.setPosition(lgx + 26, Y(142));
    this._lpBarW = Math.max(60, cx + cw - 14 - lgx);
    this.lpBar.bg.setPosition(lgx, Y(170)).setSize(this._lpBarW, 6);
    this.lpBar.fg.setPosition(lgx, Y(170));
    // LP yazısı LİG etiketiyle aynı satırda, sağa yaslı (Revizyon 36: hesap satırıyla çakışmaz)
    this.lpText.setFontSize(Math.round(12 * kf));
    this.lpText.setOrigin(1, 0).setPosition(cx + cw - 14, Y(124));
    this._lpTextW = Math.max(40, cx + cw - 14 - (lgx + 20 + 26));
    // Hesap satırı kartın en altında KENDİ satırında; sığmazsa küçülür
    this.authText.setFontSize(Math.round(12 * kf));
    this._authW = cw - 28;
    this.authText.setPosition(cx + 14, topY + cardH - Math.round(20 * kf) - 4);
    fitText(this.authText, this._authW, 0.7);

    // Sağ: düğme sütunu. Geniş sütunda 3 + 2 karo, dar sütunda 2 + 2 + 1
    const bx = W - margin - colW;
    const wide = colW >= 300;
    const rowsW = wide ? [1.5, 1.25, 1.25, 1.0] : [1.4, 1.15, 1.0, 1.0, 1.0];
    const gaps = rowsW.length - 1;
    const unit = Math.min(46, (availH - gaps * gap) / rowsW.reduce((a, c) => a + c, 0));
    const hh = (wgt) => Math.max(34, Math.floor(unit * wgt));
    const hStart = hh(rowsW[0]);
    const hRanked = hh(rowsW[1]);
    this.startBtn.resize(colW, hStart);
    this.rankedBtn.resize(colW, hRanked);
    this.startBtn.txt.setFontSize(Math.round(22 * kf));
    this.rankedBtn.txt.setFontSize(Math.round(16 * kf));
    let y = topY;
    this.startBtn.setPos(bx, y); y += hStart + gap;
    this.rankedBtn.setPos(bx, y); y += hRanked + gap;
    const tileFont = Math.round(13 * kf);
    if (wide) {
      const third = Math.floor((colW - gap * 2) / 3);
      const hTile = hh(rowsW[2]);
      [this.storeBtn, this.invBtn, this.questBtn].forEach((b, i) => { b.resize(third, hTile); b.txt.setFontSize(tileFont); b.setPos(bx + i * (third + gap), y); });
      y += hTile + gap;
      const half = Math.floor((colW - gap) / 2);
      const hLast = hh(rowsW[3]);
      [this.seasonBtn, this.leaderBtn].forEach((b, i) => { b.resize(half, hLast); b.txt.setFontSize(tileFont); b.setPos(bx + i * (half + gap), y); });
    } else {
      const half = Math.floor((colW - gap) / 2);
      const hRow = hh(rowsW[2]);
      this.storeBtn.resize(half, hRow); this.invBtn.resize(half, hRow);
      this.questBtn.resize(half, hRow); this.seasonBtn.resize(half, hRow);
      this.leaderBtn.resize(colW, hRow);
      [this.storeBtn, this.invBtn, this.questBtn, this.seasonBtn, this.leaderBtn].forEach((b) => b.txt.setFontSize(tileFont));
      this.storeBtn.setPos(bx, y);
      this.invBtn.setPos(bx + half + gap, y); y += hRow + gap;
      this.questBtn.setPos(bx, y);
      this.seasonBtn.setPos(bx + half + gap, y); y += hRow + gap;
      this.leaderBtn.setPos(bx, y);
    }

    // SES + AYARLAR: 44 px yüksek, aralarında 8 px; dokunma alanları 48x48'e tamamlanır ve kesişmez
    const gx = W - 8 - this.settingsBtn.w;
    this.settingsBtn.setPos(gx, 6);
    if (this.settingsBtn.icon) this.settingsBtn.icon.setPosition(gx + this.settingsBtn.w / 2, 6 + this.settingsBtn.h / 2); // etiketsiz: ikon tam ortada
    this.soundBtn.setPos(gx - 8 - this.soundBtn.w, 6);
    if (this.volPanel) this.volPanel.placeTopRight(W - 8, 6 + 44 + 4, W, H);
    this.version.setPosition(W - 10, bottom - 4);
  }

  /** Kalem düğmesini adın hemen sağına yerleştirir (ad uzunluğu değişince de çağrılır). */
  _placeNameEdit() {
    if (!this.editBox || this._nameX === undefined) return;
    fitText(this.nameText, this._nameMaxW || 120, 0.65);
    const sx = Number.isFinite(this.nameText.scaleX) ? this.nameText.scaleX : 1;
    const w = (Number.isFinite(this.nameText.width) ? this.nameText.width : 0) * sx;
    const bx = this._nameX + w + 8;
    const by = this._nameY - 2;
    this.editBox.setPosition(bx, by);
    this.editIc.setPosition(bx + 15, by + 15);
    const hw = w + 8 + 30 + 6;
    this.nameHit.setPosition(this._nameX - 6, this._nameY - 8).setSize(hw, 44);
    if (this.nameHit.input && this.nameHit.input.hitArea && this.nameHit.input.hitArea.setSize) this.nameHit.input.hitArea.setSize(hw, 44);
  }

  /** Çentik / yuvarlak köşe / gezinme çubuğunun içinde kalan güvenli alanı kullan (Revizyon 39). */
  _applySafe(size) {
    const v = applySafeViewport(this, size);
    this.w = v.w;
    this.h = v.h;
  }

  _onResize(size) {
    this._applySafe(size);
    this._layout();
    this._refresh();
  }

  // -------------------------------------------------------------------
  // GÜNCELLEME
  // -------------------------------------------------------------------
  _refresh() {
    const w = this.world;
    const p = w.profile;
    const rank = w.getRank();

    this.nameText.setText(p.name);
    this._placeNameEdit();
    this.lvText.setText(String(w.getLevel()));
    this.rankText.setText(`${rank.rankName}  •  Seviye ${rank.rankIndex + 1}`);
    setIcon(this.rankIc, rankIconId(rank.rankIndex), THEME.greenSoft);

    // Lig bloğu + Ranked butonu
    const lg = w.getRankedInfo();
    const unlocked = w.isRankedUnlocked();
    this._marshal = unlocked && lg.isMarshal;
    this.nameText.setColor(this._marshal ? PAL_CSS.warn : THEME_CSS.text);
    this.leagueVal.setText(unlocked ? lg.label : 'KİLİTLİ');
    this.leagueVal.setColor(unlocked ? medalMetalCss(lg.leagueIndex) : THEME_CSS.textDim);
    setIcon(this.leagueBadge, unlocked ? medalIconId(lg.icon) : 'lock', unlocked ? medalMetal(lg.leagueIndex) : THEME.textDim);
    this.lpBar.fg.setFillStyle(medalMetal(lg.leagueIndex), 1);
    this.lpBar.bg.setSize(this._lpBarW || 120, 6);
    this.lpBar.fg.setSize(Math.max(1, Math.round((this._lpBarW || 120) * (unlocked ? lg.progress : 0))), 6);
    this.lpText.setText(
      unlocked
        ? (lg.isTop ? `${lg.lp} LP` : `${lg.lpIntoTier} / ${lg.lpForTier} LP`)
        : '' // kilitliyken açıklama Dereceli düğmesinde ("SEVİYE 10 (şu an N)"); burada yer kalmaz
    );
    fitText(this.lpText, this._lpTextW || 80, 0.7);
    this.rankedBtn.setLabel(
      unlocked
        ? `DERECELİ  •  ${lg.label}`
        : `DERECELİ  •  SEVİYE ${RANKED.unlockLevel}  (şu an ${w.getLevel()})`
    );
    this.rankedBtn.setIcon(unlocked ? 'swords' : 'lock');
    if (this.rankedBtn.icon) this.rankedBtn.icon.setAlpha(unlocked ? 1 : 0.7);
    this.rankedBtn.setFill(unlocked ? SECTIONS.ranked.deep : COLORS.btn);
    this.rankedBtn.txt.setAlpha(unlocked ? 1 : 0.7);
    this.xpBar.setRatio(rank.progress);
    this.xpBar.bg.setSize(this._xpBarW || 200, 8);
    this.xpBar.fg.setSize(Math.max(1, Math.round((this._xpBarW || 200) * rank.progress)), 8);
    this.xpText.setText(rank.isMax ? 'MAKS RÜTBE' : `${formatNumber(rank.xpIntoRank)} / ${formatNumber(rank.xpForNext)} XP`);
    this.tokenVal.setText(formatNumber(p.tokens));

    const signed = this.auth && this.auth.isSignedIn;
    this.authText.setText(
      signed
        ? `Hesap: ${this.auth.providerLabel}${p.auth.displayName ? ` (${p.auth.displayName})` : ''}`
        : 'Misafir  •  Hesabı bağla: Ayarlar'
    );
    fitText(this.authText, this._authW || 200, 0.7);

    // Bayrak önizleme
    this.flagGfx.clear();
    const flag = getFlag(p.equippedFlag);
    const fx = this.card.x + 14;
    const fy = this.card.y + 14;
    if (!flag || !flag.spec) {
      this.flagGfx.fillStyle(THEME.cardHi, 1);
      this.flagGfx.fillRect(fx + 4, fy + 4, 60, 40);
    } else {
      drawFlag(this.flagGfx, fx + 4, fy + 4, 60, 40, flag.spec); // ülke dahil tüm bayraklar kodla çizilir
    }

    this.startBtn.setLabel('HIZLI MAÇ');
    // Günlük ödül hazırsa mağaza düğmesinde hediye simgesi (yarım genişlikte yazı sığmaz)
    const dailyReady = this.world.network && this.world.network.status === NET_STATUS.CONNECTED && !p.loginClaimedToday;
    this.storeBtn.setLabel('MAĞAZA');
    // Başlangıç / Haftalık teklif alınabiliyor ya da Maaş Kartı günlüğü birikmiş: mağaza düğmesinde de hediye simgesi
    const offerReady = this.world.getOfferBadge() > 0;
    this.storeBtn.setIcon(dailyReady || offerReady ? 'gift' : 'store');
    // Toplanmayı bekleyen görev / başarım sayısı görev düğmesinde
    const claimable = this.world.getClaimable().total;
    this.questBtn.setLabel(claimable > 0 ? `GÖREVLER (${claimable})` : 'GÖREVLER');
    this.questBtn.setFill(claimable > 0 ? THEME.green : SECTIONS.quests.deep);
    // Hak edilmiş ama toplanmamış sezon kademeleri sezon düğmesinde
    const seasonReady = this.world.getSeasonClaimable();
    this.seasonBtn.setLabel(seasonReady > 0 ? `${SECTIONS.season.label} (${seasonReady})` : SECTIONS.season.label);
    this.seasonBtn.setFill(seasonReady > 0 ? THEME.green : SECTIONS.season.deep);

    this._refreshSound();
    this._refreshConnection();
  }

  _refreshSound() {
    if (!this.audio) return;
    const muted = this.audio.isMuted();
    this.soundBtn.setLabel(muted ? 'SES X' : 'SES');
    this.soundBtn.setFill(muted ? COLORS.btn : COLORS.btnGood);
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
  }

  // -------------------------------------------------------------------
  // EYLEMLER
  // -------------------------------------------------------------------
  _start() {
    if (this._busy) return;
    fadeTo(this, 'GameScene', { mode: 'casual' }); // GameScene lobiye girer
  }

  /** RANKED düğmesi (Revizyon 35): önce Ranked ekranı (ligler, LP tablosu, ödüller); maç oradan aranır. */
  _openRanked() {
    if (this._busy || (this.modal && this.modal.isOpen)) return;
    fadeTo(this, 'RankedScene');
  }

  _startRanked() {
    if (this._busy) return;
    const w = this.world;
    if (!w.isRankedUnlocked()) {
      const left = Math.max(1, RANKED.unlockLevel - w.getLevel());
      this.toasts.show(
        `Ranked Seviye ${RANKED.unlockLevel}'da açılır (şu an Seviye ${w.getLevel()}). ` +
        `${left} seviye kaldı — normal maç oynayarak XP kazan.`,
        'warn'
      );
      return;
    }
    fadeTo(this, 'GameScene', { mode: 'ranked' });
  }

  /** tab verilirse Mağaza o sekmede açılır ('tokens': Jeton düğmesi). */
  _openStore(tab) {
    if (this._busy) return;
    if (typeof tab === 'string') fadeTo(this, 'StoreScene', { tab });
    else fadeTo(this, 'StoreScene');
  }

  _openInventory() {
    if (this._busy) return;
    fadeTo(this, 'InventoryScene');
  }

  _openQuests() {
    if (this._busy) return;
    fadeTo(this, 'QuestScene');
  }

  _openSeason() {
    if (this._busy) return;
    fadeTo(this, 'SeasonScene');
  }

  _openProfile() {
    if (this._busy) return;
    fadeTo(this, 'ProfileScene');
  }

  _openLeaderboard() {
    if (this._busy) return;
    fadeTo(this, 'LeaderboardScene');
  }

  /**
   * Komutan adı (Revizyon 35): önce bedel gösterilir (ilk değişiklik ücretsiz, sonrası Jeton), onaydan sonra
   * ad sorulur ve SUNUCUDA doğrulanır / kaydedilir. Jeton yetmiyorsa Mağaza'nın Jeton sekmesine yönlendirir.
   */
  _rename() {
    if (this._busy || this._renaming || !this.modal || this.modal.isOpen) return;
    const p = this.world.profile;
    const cost = Number.isInteger(p.nameChangeCost) ? p.nameChangeCost : 0;
    const price = STORE_CONFIG.nameChange.price;
    if (cost > 0 && p.tokens < cost) {
      this.modal.confirm({
        title: 'YETERSİZ JETON',
        body: `İsim değişikliği ${cost} Jeton. Sende ${formatNumber(p.tokens)} Jeton var.`,
        yesLabel: 'JETON AL',
        noLabel: 'KAPAT',
        onYes: () => { if (!this._busy) fadeTo(this, 'StoreScene', { tab: 'tokens' }); },
      });
      return;
    }
    this.modal.confirm({
      title: 'KOMUTAN ADI',
      body: cost === 0
        ? `İlk isim değişikliğin ÜCRETSİZ.\nSonraki her değişiklik ${price} Jeton.`
        : `İsim değişikliği ${cost} Jeton.\nJetonun: ${formatNumber(p.tokens)}.`,
      yesLabel: 'DEVAM',
      noLabel: 'VAZGEÇ',
      onYes: () => this._askName(),
    });
  }

  _askName() {
    if (typeof window === 'undefined' || typeof window.prompt !== 'function') {
      this.toasts.show('Bu cihazda isim girişi desteklenmiyor.', 'warn');
      return;
    }
    const cur = this.world.profile.name;
    const input = window.prompt(`Komutan adı (${3}-${LOBBY.maxNameLength} karakter):`, cur);
    if (input === null) return;
    this._submitName(input);
  }

  async _submitName(input) {
    const v = validateName(input);
    if (!v.ok) {
      this.toasts.show(nameReasonText(v.reason), 'warn');
      return;
    }
    this._renaming = true;
    try {
      const res = await this.world.renameCommander(v.name);
      if (res && res.ok) {
        if (this.audio) this.audio.play('coin');
        this.toasts.show(res.paid > 0 ? `Yeni isim: ${res.name} (-${res.paid} Jeton)` : `Yeni isim: ${res.name} (ücretsiz)`, 'good');
        if (this._alive) this._refresh();
      } else {
        const reason = res && res.reason;
        this.toasts.show(nameReasonText(reason), reason === 'same_name' ? 'info' : 'warn');
      }
    } finally {
      this._renaming = false;
    }
  }

  _openSettings() {
    if (this._busy) return;
    fadeTo(this, 'SettingsScene');
  }

  /**
   * HIZLI MAÇ çerçevesi (Revizyon 50: CİDDİ ASKERİ TEMA): düğmenin DIŞINDA 3 px aralıkta SABİT, zeytin-haki çerçeve (2 px) + köşe
   * parantezleri (mat ton; nabız, parlama, altın YOK; panele karşı >= 3:1). Yalnızca konum değişince yeniden çizilir.
   */
  _drawStartRing() {
    const b = this.startBtn;
    const g = this.startRing;
    if (!b || !g) return;
    const vis = b.bg.visible !== false;
    if (g.visible !== vis) g.setVisible(vis);
    if (!vis) return;
    const key = `${b.x}|${b.y}|${b.w}|${b.h}`;
    if (key !== this._ringKey) {
      this._ringKey = key;
      g.clear();
      const x = b.x - 3;
      const y = b.y - 3;
      const w = b.w + 6;
      const h = b.h + 6;
      g.lineStyle(2, THEME.green, 1); // Revizyon 51: çerçeve çizgisi 2 px ve haki (panele karşı 5,9:1; eski 1 px greenDeep 2,2:1 idi)
      g.strokeRect(x, y, w, h);
      g.lineStyle(3, THEME.greenSoft, 1);
      const k = Math.min(14, Math.floor(h / 3));
      g.lineBetween(x, y + k, x, y); g.lineBetween(x, y, x + k, y);
      g.lineBetween(x + w - k, y, x + w, y); g.lineBetween(x + w, y, x + w, y + k);
      g.lineBetween(x, y + h - k, x, y + h); g.lineBetween(x, y + h, x + k, y + h);
      g.lineBetween(x + w - k, y + h, x + w, y + h); g.lineBetween(x + w, y + h, x + w, y + h - k);
    }
    g.setAlpha(1);
  }

  update(time) {
    this.toasts.update(time, this.w / 2, this.h - this._inset() - 10);
    // Arka plan haritası: Yüksek kalitede çok yavaş kayar (en çok 6 px); diğer durumlarda sabit
    if (this.bgMap && this._bgBase) {
      const dx = backdropMoves() ? Math.sin(time / 7000) * 6 : 0;
      const dy = backdropMoves() ? Math.cos(time / 9000) * 4 : 0;
      this.bgMap.setPosition(this._bgBase.x + dx, this._bgBase.y + dy);
    }
    this._drawStartRing();
    // Mareşal: isim etrafında alevli çerçeve
    if (!this._marshal) {
      this.nameFlame.clear();
    } else {
      const ft = flameTick(this, time); // kalite / Hareketi azalt ayarına göre seyrekleşir
      if (ft !== null) {
        this.nameFlame.clear();
        const nw = Math.max(60, this.nameText.width);
        drawFlameFrame(this.nameFlame, this.nameText.x - 5, this.nameText.y - 2, nw + 10, this.nameText.height + 4, ft, {
          flameHeight: 12,
        });
      }
    }
  }
}
