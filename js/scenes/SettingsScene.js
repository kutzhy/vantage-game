// =====================================================================
// VANTAGE: World PvP - js/scenes/SettingsScene.js
// Ayarlar (Revizyon 34, Revizyon 35'te SEKMELİ). Ana Menü'nün sağ üstündeki dişli simgesiyle açılır.
//
//   SES            : Ana ses + Müzik + Efekt kaydırıcıları (üç kanal), SESİ KAPAT / AÇ
//   GRAFİK         : Kalite (Otomatik / Düşük / Orta / Yüksek: harita, efektler, menüler, mağaza efektleri) ve çözünürlük
//   PERFORMANS     : FPS sınırı (+ ölçülen FPS), Pil tasarrufu, Isı koruması, Veri tasarrufu, Ekranı açık tut
//   OYNANIŞ        : Titreşim şiddeti, varsayılan saldırı %, büyük saldırı onayı, büyük harcama onayı
//   ERİŞİLEBİLİRLİK: Yazı boyutu, HUD boyutu, renk körlüğü modu, Hareketi azalt
//   HESAP          : HESABI BAĞLA (yalnızca misafirken), ÇIKIŞ YAP, HESABI SİL, yasal metinler
//   SÜRÜM          : v1.0.0 (sağ alt köşe)
//
// Ayarlar cihazda saklanır (js/systems/GameSettings.js). Yazı boyutu / çözünürlük / kalite değişince sahne yeniden
// kurulur ki yeni değerler hemen görünsün; oyun sahneleri bir sonraki açılışta aynı değerleri kullanır.
// Liste kaydırılır: boş alandan sürükle ya da fare tekerleği; sağda ince bir kaydırma çubuğu vardır.
// =====================================================================
import Phaser from 'phaser';
import { STORE_CONFIG } from '../config.js';
import { NET_STATUS } from '../systems/Emitter.js';
import { authReasonText } from '../systems/Auth.js';
import { GameSettings } from '../systems/GameSettings.js';
import { APP_VERSION, openLegal } from '../data/legal.js';
import { HOWTO_DOC } from '../data/howto.js';
import { SETTING_OPTIONS, optionLabel } from '../data/settings.js';
import { AuthModals, runLinkFlow, GUEST_WARN_SHORT, copyText } from '../ui/AuthModals.js';
import { readCrashLog, formatCrashLog, clearCrashLog } from '../utils/CrashGuard.js';
import { COLORS, text, title, rect, button, ToastManager } from '../ui/Widgets.js';
import { addHeaderBand, HEADER_BAND_H } from '../ui/HeaderBar.js';
import { PAL_CSS } from '../ui/Plates.js';
import { THEME, THEME_CSS } from '../ui/Theme.js';
import { ModalHost } from '../ui/Modal.js';
import { SegmentedRow, ToggleRow, SliderRow, ButtonRow, InfoRow } from '../ui/SettingRows.js';
import { fadeIn, fadeTo } from '../utils/Transitions.js';
import { applySafeViewport } from '../ui/Layout.js';

const MARGIN = 14;
const MAX_W = 640;
const TAB_GAP = 4;

/** Sekmeler: kimlik, etiket. Sıra ekrandaki sıradır. */
export const SETTINGS_TABS = Object.freeze([
  Object.freeze({ id: 'audio', label: 'SES' }),
  Object.freeze({ id: 'graphics', label: 'GRAFİK' }),
  Object.freeze({ id: 'perf', label: 'PERFORMANS' }),
  Object.freeze({ id: 'play', label: 'OYNANIŞ' }),
  Object.freeze({ id: 'access', label: 'ERİŞİLEBİLİRLİK' }),
  Object.freeze({ id: 'account', label: 'HESAP' }),
]);
const TAB_SHORT = Object.freeze({ access: 'ERİŞİM' }); // dar ekranda kısa etiket
/** Bu ayarlar değişince sahne yeniden kurulur (yazı / çözünürlük yeniden üretilir). */
const REBUILD_KEYS = Object.freeze(['textSize', 'resolution', 'quality', 'powerMode', 'batterySaver']);

export class SettingsScene extends Phaser.Scene {
  constructor() {
    super({ key: 'SettingsScene' });
  }

  create(data) {
    this.world = this.registry.get('world');
    this.network = this.registry.get('network');
    this.auth = this.registry.get('auth');
    this.audio = this.registry.get('audio');
    this.settings = this.registry.get('settings') || new GameSettings();
    this._applySafe();
    this._unsubs = [];
    this._busy = false;
    this.tab = data && SETTINGS_TABS.some((t) => t.id === data.tab) ? data.tab : 'audio';
    this.scroll = data && Number.isFinite(data.scroll) ? data.scroll : 0;
    this.vel = 0;
    this._drag = null;
    this._contentH = 0;
    this._fpsAt = 0;

    this.cameras.main.setBackgroundColor(COLORS.bg);
    fadeIn(this);
    this.toasts = new ToastManager(this);
    this.modal = new ModalHost(this, { audio: this.audio, depth: 80 });
    this.modals = new AuthModals(this, this.modal, { audio: this.audio, toasts: this.toasts });

    this._build();
    this._layout();
    this._refresh();

    this.network.connect();
    this.network.refreshAccount(); // bağlı mı / Jeton bonusu var mı: sunucu cüzdanından
    this._unsubs.push(this.world.on('profile', () => this._refresh()));
    this._unsubs.push(this.network.on('status', () => this._refresh()));
    if (this.audio) this._unsubs.push(this.audio.on('change', () => this._refresh()));
    this._unsubs.push(this.settings.on('effective', () => this._refresh()));

    this.input.on('pointerdown', this._onDown, this);
    this.input.on('pointermove', this._onMove, this);
    this.input.on('pointerup', this._onUp, this);
    this.input.on('pointerupoutside', this._onUp, this);
    this.input.on('wheel', this._onWheel, this);
    this.scale.on('resize', this._onResize, this);
    this.events.once('shutdown', () => this._cleanup());
  }

  _cleanup() {
    for (const off of this._unsubs) off();
    this._unsubs = [];
    if (this.scale) this.scale.off('resize', this._onResize, this);
    if (this.input) {
      this.input.off('pointerdown', this._onDown, this);
      this.input.off('pointermove', this._onMove, this);
      this.input.off('pointerup', this._onUp, this);
      this.input.off('pointerupoutside', this._onUp, this);
      this.input.off('wheel', this._onWheel, this);
    }
    if (this.modal) this.modal.close();
    for (const list of Object.values(this.rows || {})) for (const r of list) r.destroy();
    if (this.toasts) this.toasts.destroy();
  }

  // -------------------------------------------------------------------
  // KURULUM
  // -------------------------------------------------------------------
  /** Seçenekli ayar satırı: değer ayar servisinden okunur / yazılır. */
  _seg(key, label, desc, forced) {
    return new SegmentedRow(this, {
      label, desc, options: SETTING_OPTIONS[key], audio: this.audio,
      get: () => this.settings.get(key),
      set: (v) => this._set(key, v),
      forced,
    });
  }

  _toggle(key, label, desc) {
    return new ToggleRow(this, {
      label, desc, audio: this.audio,
      get: () => this.settings.get(key),
      set: (v) => this._set(key, v),
    });
  }

  _set(key, value) {
    this.settings.set(key, value);
    if (REBUILD_KEYS.includes(key) && this.scene && typeof this.scene.restart === 'function') {
      this.scene.restart({ tab: this.tab, scroll: this.scroll });
    } else {
      this._refresh();
    }
  }

  _build() {
    const a = this.audio;
    const au = this.audio;
    this.bgRect = rect(this, 0, 0, this.w, this.h, COLORS.bg, 1, 0);

    // ÜST ŞERİT (opak): GERİ + başlık + SIFIRLA; altında sekmeler
    this.headBg = rect(this, 0, 0, this.w, 60, COLORS.panel, 1, 20);
    this.headBg.setInteractive(); // dokunuşu liste / satırlara geçirme
    addHeaderBand(this, 'settings'); // bölüm renk bandı (ortak sistem: ui/HeaderBar.js)
    this.heading = title(this, 0, 0, 'AYARLAR', 20, THEME_CSS.text, 22).setOrigin(0.5, 0.5);
    this.backBtn = button(this, 'GERİ', 96, 36, () => this._back(), { size: 14, audio: a, fill: COLORS.btn, depth: 24 });
    this.resetBtn = button(this, 'SIFIRLA', 96, 36, () => this._askReset(), { size: 12, audio: a, fill: COLORS.btn, depth: 24 });
    this.tabBtns = SETTINGS_TABS.map((t) => ({
      id: t.id,
      btn: button(this, t.label, 90, 34, () => this._setTab(t.id), { size: 11, audio: a, fill: COLORS.btn, depth: 24 }),
    }));
    this.scrollThumb = rect(this, 0, 0, 3, 20, THEME.line, 0.9, 21);

    // SATIRLAR
    this.rows = { audio: [], graphics: [], perf: [], play: [], access: [], account: [] };

    // --- SES
    this.masterRow = new SliderRow(this, {
      label: 'ANA SES', desc: 'Tüm sesleri birlikte kısar / açar.',
      get: () => (au ? au.getVolume() : 0), set: (v) => { if (au) au.setVolume(v); },
    });
    this.musicRow = new SliderRow(this, {
      label: 'MÜZİK', get: () => (au ? au.getMusicVolume() : 0), set: (v) => { if (au) au.setMusicVolume(v); },
    });
    this.sfxRow = new SliderRow(this, {
      label: 'EFEKT', get: () => (au ? au.getSfxVolume() : 0), set: (v) => { if (au) au.setSfxVolume(v); }, onRelease: () => { if (au) au.play('click'); },
    });
    this.master = this.masterRow.slider;
    this.music = this.musicRow.slider;
    this.sfx = this.sfxRow.slider;
    this.muteRow = new ButtonRow(this, {
      audio: a, buttons: [{ key: 'mute', label: 'SESİ KAPAT', fill: COLORS.btn, onTap: () => { if (au) au.toggleMute(); } }],
    });
    this.muteBtn = this.muteRow.btns.mute;
    this.rows.audio.push(this.masterRow, this.musicRow, this.sfxRow, this.muteRow);

    // --- GRAFİK
    this.qualityRow = this._seg('quality', 'GRAFİK KALİTESİ', () => this._qualityDesc(), () => this.settings.locks().quality);
    this.resolutionRow = this._seg('resolution', 'YAZI VE EFEKT ÇÖZÜNÜRLÜĞÜ',
      'Yazıların ve efektlerin netliği. Yüksek daha net ama daha ağırdır. Otomatik, kalite düzeyine göre seçer.');
    this.qualityInfo = new InfoRow(this, {
      size: 11, color: THEME_CSS.textDim,
      text: 'DÜŞÜK: sade harita, az efekt, sarsıntı yarım, hızlı geçişler. ORTA: tam harita ayrıntısı, dengeli efektler. ' +
        'YÜKSEK: her kare canlı su, tüm efektler, alev animasyonları, mağaza önizlemelerinde tam efekt.',
    });
    this.rows.graphics.push(this.qualityRow, this.resolutionRow, this.qualityInfo);

    // --- PERFORMANS
    // Revizyon 52: GÜÇ MODU (eski Pil tasarrufu aç/kapa yerine): tek tuşla kalite / FPS / animasyon / ses yönetimi
    this.powerRow = this._seg('powerMode', 'GÜÇ MODU', () => this._powerDesc());
    this.fpsRow = this._seg('fpsLimit', 'FPS SINIRI', () => this._fpsDesc(), () => this.settings.locks().fpsLimit);
    this.heatRow = this._toggle('heatProtection', 'ISI KORUMASI',
      'Cihaz zorlanırsa (kareler sürekli yavaşsa) kalite bir kademe düşer; çok uzun oyunda FPS sınırı 45 / 30\'a iner. Sıcaklık okunamaz, bu yüzden bu iki işarete bakılır.');
    this.dataRow = this._toggle('dataSaver', 'VERİ TASARRUFU',
      'Sıralama 2 dakika önbellekte tutulur, hesap yenilemeleri seyrekleşir. Maç verisi azalmaz.');
    this.awakeRow = this._toggle('keepAwake', 'EKRANI AÇIK TUT', 'Maç sırasında ekran kararmaz / kilitlenmez (destekleyen cihazlarda).');
    // Revizyon 84 (9-B): cihazdaki hata kaydı (son 20; ağa gitmez). Destek için kopyalanabilir.
    this.crashInfoRow = new InfoRow(this, { text: '', size: 11, bold: true, color: THEME_CSS.textSoft });
    this.crashRow = new ButtonRow(this, {
      audio: a,
      desc: 'HATA KAYDI: Beklenmeyen hatalar yalnızca bu cihazda saklanır (son 20 kayıt); hiçbir yere gönderilmez. Sorun bildirirken kopyalayıp paylaşabilirsin.',
      buttons: [
        { key: 'copyLog', label: 'KOPYALA', fill: COLORS.btn, onTap: () => this._copyCrashLog() },
        { key: 'clearLog', label: 'TEMİZLE', fill: COLORS.btn, onTap: () => this._clearCrashLog() },
      ],
    });
    this.copyLogBtn = this.crashRow.btns.copyLog;
    this.clearLogBtn = this.crashRow.btns.clearLog;
    this.rows.perf.push(this.powerRow, this.fpsRow, this.heatRow, this.dataRow, this.awakeRow, this.crashInfoRow, this.crashRow);

    // --- OYNANIŞ
    this.hapticRow = this._seg('haptics', 'TİTREŞİM', 'Bomba, fetih ve uyarılarda titreşim şiddeti.');
    this.attackRow = this._seg('defaultAttack', 'VARSAYILAN GENİŞLEME PAKETİ', 'Maça bu kare paketiyle başlarsın (boş toprak genişlemesi için; askerin sayısına bağlı değil). Rakiplere saldırı her zaman evdeki askerin %75\'idir.');
    this.confirmRow = this._toggle('confirmBigAttack', 'BÜYÜK SALDIRI ONAYI',
      'Eşik ve üzeri saldırıda ilk dokunuş uyarır; 3 sn içinde aynı yere tekrar dokunursan gider (yanlışlıkla büyük saldırıyı önler).');
    this.bigAtRow = this._seg('bigAttackAt', 'ONAY EŞİĞİ', 'Rakiplere saldırı %75 olduğu için %75 seçersen her rakip saldırısı onay ister.');
    this.spendRow = this._seg('bigSpend', 'BÜYÜK HARCAMA ONAYI', 'Mağazada bu tutar ve üzeri Jeton harcamada onay penceresi çıkar.');
    // Revizyon 46: kalıcı rehber (Apple: oyuncu istediği an kuralları yeniden okuyabilsin)
    this.guideRow = new ButtonRow(this, {
      audio: a, desc: 'REHBER', buttons: [{ key: 'howto', label: 'NASIL OYNANIR', fill: COLORS.btn, onTap: () => this._openHowto() }],
    });
    this.howtoBtn = this.guideRow.btns.howto;
    this.shakeRow = this._seg('shake', 'SARSINTI ŞİDDETİ', 'Büyük bomba patlamalarında ekran sarsıntısı. Hareketi azalt açıkken otomatik kapalıdır.');
    this.profanityRow = this._toggle('profanityFilter', 'KÜFÜR FİLTRESİ',
      'Klan sohbetinde gelen mesajlardaki bariz küfürler yıldızlanır (***). Mesaj gönderimi engellenmez. Aileler için açık bırakmanı öneririz.');
    this.rows.play.push(this.guideRow, this.hapticRow, this.shakeRow, this.attackRow, this.confirmRow, this.bigAtRow, this.spendRow, this.profanityRow); // rehber en üstte: kaydırmadan bulunur

    // --- ERİŞİLEBİLİRLİK
    this.textRow = this._seg('textSize', 'YAZI BOYUTU', 'Tüm menü ve oyun yazıları.');
    this.hudRow = this._seg('hudSize', 'HUD BOYUTU', 'Oyun içi düğme ve panellerin boyutu (bir sonraki maçta geçerli).');
    this.cbRow = this._seg('colorblind', 'RENK KÖRLÜĞÜ MODU', 'Bölge renkleri seçilen göz tipine göre ayrışacak şekilde düzeltilir (bir sonraki maçta geçerli).');
    this.motionRow = this._toggle('reduceMotion', 'HAREKETİ AZALT', 'Ekran sarsıntısı, alev ve nabız animasyonları kapanır; geçişler çok kısalır.');
    this.rows.access.push(this.textRow, this.hudRow, this.cbRow, this.motionRow);

    // --- HESAP
    this.accStatusRow = new InfoRow(this, { text: '', size: 13, bold: true, color: THEME_CSS.text });
    // Revizyon 56 (4B): kalıcı UYARI rozeti (misafir hesap bağlanana kadar görünür; sakin kehribar, alarm kırmızısı yok)
    this.accWarnRow = new InfoRow(this, { text: `[ UYARI ]  ${GUEST_WARN_SHORT}`, size: 12, bold: true, color: PAL_CSS.warn });
    this.accBonusRow = new InfoRow(this, { text: '', size: 11, bold: true, color: THEME_CSS.goldSoft });
    this.accStatus = this.accStatusRow.txt;
    this.accWarn = this.accWarnRow.txt;
    this.accBonus = this.accBonusRow.txt;
    this.linkRow = new ButtonRow(this, {
      audio: a, buttons: [{ key: 'link', label: 'HESABI BAĞLA', fill: COLORS.btnActive, icon: 'globe', onTap: () => this._link() }],
    });
    this.outRow = new ButtonRow(this, {
      audio: a, buttons: [{ key: 'out', label: 'ÇIKIŞ YAP', fill: COLORS.btn, onTap: () => this._askLogout() }],
    });
    // HESABI SİL ayrı satırda ve ÇIKIŞ YAP'tan 24 px uzakta (kazara dokunuş olmasın); ayrıca onay penceresi ister
    this.delRow = new ButtonRow(this, {
      audio: a, padTop: 24, divider: false, buttons: [{ key: 'del', label: 'HESABI SİL', fill: COLORS.btnDanger, onTap: () => this._askDelete() }],
    });
    // Revizyon 48: Misafir Kurtarma Kodu (Google / Apple gelene kadar geçici güvence; sağlayıcıdan bağımsız)
    this.accRecRow = new InfoRow(this, { text: '', size: 11, bold: true, color: THEME_CSS.textSoft });
    this.recRow = new ButtonRow(this, {
      audio: a,
      desc: 'KURTARMA KODU: Telefonunu değiştirirsen ya da oyunu silersen, açılış ekranında "KURTARMA KODU" ile hesabına dönersin. ' +
        'Kod yalnızca üretildiği anda bir kez gösterilir; güvenli bir yere yaz.',
      buttons: [{ key: 'rec', label: 'KOD ÜRET', fill: COLORS.btn, onTap: () => this._askRecovery() }],
    });
    this.recBtn = this.recRow.btns.rec;
    this.linkBtn = this.linkRow.btns.link;
    this.outBtn = this.outRow.btns.out;
    this.delBtn = this.delRow.btns.del;
    this.legalRow = new ButtonRow(this, {
      audio: a, desc: 'YASAL', buttons: [
        { key: 'privacy', label: 'GİZLİLİK POLİTİKASI', fill: COLORS.btn, onTap: () => this._legal('privacy') },
        { key: 'terms', label: 'KULLANIM ŞARTLARI', fill: COLORS.btn, onTap: () => this._legal('terms') },
      ],
    });
    this.privacyBtn = this.legalRow.btns.privacy;
    this.termsBtn = this.legalRow.btns.terms;
    this.rows.account.push(this.accStatusRow, this.accWarnRow, this.accBonusRow, this.accRecRow, this.recRow, this.linkRow, this.outRow, this.delRow, this.legalRow);

    this.version = text(this, 0, 0, `v${APP_VERSION}`, 11, THEME_CSS.textMute, false, 25).setOrigin(1, 1);
    this.connText = text(this, 0, 0, '', 10, THEME_CSS.textDim, true, 25).setOrigin(1, 1);
    this.fpsText = text(this, 0, 0, '', 10, THEME_CSS.textDim, true, 25).setOrigin(0, 1);
  }

  // -------------------------------------------------------------------
  // METİNLER
  // -------------------------------------------------------------------
  _powerDesc() {
    const mode = this.settings.get('powerMode');
    if (mode === 'saver') {
      return 'PİL TASARRUFU AÇIK: kalite DÜŞÜK, FPS 30, bina animasyonları, sarsıntı ve ağır efektler kapalı, müzik kapalı (yalnızca düğme sesi ve füze uyarısı çalar). Şarj uzun gider. Kendi seçimlerin saklı: DENGELİ\'ye dönünce geri gelir.';
    }
    if (mode === 'performance') {
      return 'YÜKSEK PERFORMANS: kalite YÜKSEK, FPS en az 60, tüm efektler ve bina animasyonları açık. Cihaz çok ısınırsa ısı koruması yine devreye girebilir. Kendi seçimlerin saklı.';
    }
    return 'DENGELİ: grafik kalitesi ve FPS sınırı senin seçtiğin gibi. YÜKSEK PERFORMANS ya da PİL TASARRUFU tek dokunuşla ikisini birden ayarlar.';
  }

  _qualityDesc() {
    const e = this.settings.effective();
    const chosen = this.settings.get('quality');
    const now = optionLabel('quality', e.level);
    const lock = this.settings.locks().quality;
    if (lock) {
      const who = this.settings.get('powerMode') === 'saver' ? 'PİL TASARRUFU' : 'YÜKSEK PERFORMANS';
      return `${who} kaliteyi ${optionLabel('quality', lock)} düzeyine kilitledi (şu an uygulanan: ${now}). Kendi seçimin (${optionLabel('quality', chosen)}) GÜÇ MODU DENGELİ olunca geri gelir.`;
    }
    const how = chosen === 'auto' ? ' (otomatik seçildi)' : '';
    const why = e.downgraded ? ' Isı koruması nedeniyle düşürüldü.' : '';
    return `Şu an uygulanan: ${now}${how}.${why} Harita, efektler, menüler ve mağaza önizlemeleri bu düzeye göre çizilir.`;
  }

  _fpsDesc() {
    const e = this.settings.effective();
    const lock = this.settings.locks().fpsLimit;
    if (lock) {
      const who = this.settings.get('powerMode') === 'saver' ? 'PİL TASARRUFU' : 'YÜKSEK PERFORMANS';
      return `${who} FPS sınırını ${lock} yaptı (uygulanan: ${e.fps}). Kendi seçimin (${this.settings.get('fpsLimit')}) GÜÇ MODU DENGELİ olunca geri gelir.`;
    }
    const cap = e.fps !== this.settings.get('fpsLimit') ? ` Uygulanan sınır: ${e.fps} (ısı koruması).` : '';
    return `Kare sınırı. Ekranın yenileme hızından yüksek değerin etkisi olmaz.${cap}`;
  }

  // -------------------------------------------------------------------
  // YERLEŞİM
  // -------------------------------------------------------------------
  _headH() { return this.h < 360 ? 44 : 50; }

  _tabH() { return this.h < 360 ? 32 : 36; }

  _top() { return this._headH() + this._tabH() + 6; }

  _viewH() { return Math.max(60, this.h - this._top() - 18); }

  _cols() {
    const total = Math.min(this.w - MARGIN * 2 - 6, MAX_W);
    return { total, left: Math.round((this.w - total) / 2) };
  }

  _layout() {
    const W = this.w;
    const H = this.h;
    const headH = this._headH();
    const tabH = this._tabH();
    this.bgRect.setSize(W, H);
    this.headBg.setSize(W, headH + tabH + 6);
    this.headBand.setSize(W, HEADER_BAND_H);
    if (this.headBg.input && this.headBg.input.hitArea && this.headBg.input.hitArea.setSize) this.headBg.input.hitArea.setSize(W, headH + tabH + 6);
    this.heading.setPosition(W / 2, Math.round(headH / 2) + 1);
    const bh = Math.min(36, headH - 8);
    this.backBtn.resize(96, bh).setPos(MARGIN, Math.round((headH - bh) / 2) + 1);
    this.resetBtn.resize(96, bh).setPos(W - MARGIN - 96, Math.round((headH - bh) / 2) + 1);

    // Sekmeler: eşit genişlik; dar ekranda ERİŞİLEBİLİRLİK kısalır
    const n = this.tabBtns.length;
    const tw = Math.floor((W - MARGIN * 2 - TAB_GAP * (n - 1)) / n);
    this.tabBtns.forEach((t, i) => {
      t.btn.resize(tw, tabH - 2).setPos(MARGIN + i * (tw + TAB_GAP), headH + 2);
      const full = SETTINGS_TABS[i].label;
      const label = tw < 110 && TAB_SHORT[t.id] ? TAB_SHORT[t.id] : full;
      t.btn.setLabel(label);
    });

    this.version.setPosition(W - MARGIN, H - 6);
    this.connText.setPosition(W - MARGIN - 52, H - 6);
    this.fpsText.setPosition(MARGIN, H - 6);
    this._place();
  }

  /** Etkin sekmenin satırlarını yerleştirir; kaydırma buradan yapılır. Dışarıdaki satırlar gizlenir. */
  _place() {
    const c = this._cols();
    const top = this._top();
    const viewH = this._viewH();
    for (const [id, list] of Object.entries(this.rows)) {
      if (id !== this.tab) for (const r of list) r.setVisible(false);
    }
    let y = 0;
    for (const r of this.rows[this.tab]) {
      const h = r.place(c.left, top + y - this.scroll, c.total);
      const visible = h > 0 && top + y - this.scroll + h > top - 2 && top + y - this.scroll < this.h + 2;
      r.setVisible(visible);
      y += h;
    }
    this._contentH = y + 12;
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    // Kaydırma çubuğu
    const max = this._maxScroll();
    if (max > 0) {
      const thumbH = Math.max(24, Math.round((viewH * viewH) / this._contentH));
      const ty = top + Math.round(((viewH - thumbH) * this.scroll) / max);
      this.scrollThumb.setPosition(Math.min(this.w - 6, c.left + c.total + 4), ty).setSize(3, thumbH).setVisible(true);
    } else {
      this.scrollThumb.setVisible(false);
    }
    this.tabBtns.forEach((t) => t.btn.setFill(t.id === this.tab ? COLORS.btnActive : COLORS.btn));
  }

  _maxScroll() { return Math.max(0, this._contentH - this._viewH()); }

  _applyScroll() {
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this._maxScroll());
    this._place();
  }

  _setTab(id) {
    if (this._locked() || id === this.tab) return;
    this.tab = id;
    this.scroll = 0;
    this.vel = 0;
    this._refresh();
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
    this._refresh();
  }

  _isLinked() {
    return !!this.auth && this.auth.isSignedIn;
  }

  // -------------------------------------------------------------------
  // GÖRÜNÜM
  // -------------------------------------------------------------------
  _refresh() {
    const p = this.world.profile;
    const linked = this._isLinked();
    if (linked) {
      this.accStatusRow.setText(`Hesap: ${this.auth.providerLabel}${p.auth.displayName ? ` (${p.auth.displayName})` : ''}`);
    } else {
      this.accStatusRow.setText('Hesap: Misafir');
    }
    this.accWarnRow.setHidden(linked);
    const bonusOn = !linked && !p.authBonusClaimed && p.authBonusAvailable !== false && p.linkEnabled !== false;
    this.accBonusRow.setText(bonusOn ? `Hesabı bağlayınca +${STORE_CONFIG.authBonusTokens} Jeton (bir kez)` : '');
    this.accBonusRow.setHidden(!bonusOn);
    this.linkRow.setHidden(linked);
    const hasRec = p.recoverySet === true;
    this.accRecRow.setText(hasRec ? 'Kurtarma Kodu: üretildi' : 'Kurtarma Kodu: yok');
    const nLog = this._crashCount();
    this.crashInfoRow.setText(nLog ? `Kayıtlı hata: ${nLog}` : 'Kayıtlı hata yok');
    this.copyLogBtn.setEnabled(nLog > 0);
    this.clearLogBtn.setEnabled(nLog > 0);
    this.recBtn.setLabel(hasRec ? 'YENİ KOD ÜRET' : 'KOD ÜRET');
    if (this.audio) {
      const muted = this.audio.isMuted();
      this.muteBtn.setLabel(muted ? 'SESİ AÇ' : 'SESİ KAPAT');
      this.muteBtn.setFill(muted ? COLORS.btnDanger : COLORS.btn);
    }
    // Büyük saldırı eşiği yalnızca onay açıkken anlamlıdır
    this.bigAtRow.setHidden(!this.settings.get('confirmBigAttack'));
    for (const list of Object.values(this.rows)) for (const r of list) r.refresh();
    const s = this.network.status;
    this.connText.setText(s === NET_STATUS.CONNECTED ? 'Sunucu: bağlı' : s === NET_STATUS.OFFLINE ? 'Sunucu: çevrimdışı' : 'Sunucu: bağlanılıyor…');
    this._place();
  }

  // -------------------------------------------------------------------
  // EYLEMLER
  // -------------------------------------------------------------------
  _locked() {
    return this._busy || (this.modal && this.modal.isOpen);
  }

  _crashStorage() {
    try { return globalThis.localStorage || null; } catch (_) { return null; }
  }

  _crashCount() {
    return readCrashLog(this._crashStorage()).length;
  }

  async _copyCrashLog() {
    if (this._locked()) return;
    const list = readCrashLog(this._crashStorage());
    if (!list.length) { this.toasts.show('Kayıtlı hata yok.', 'info'); return; }
    const ok = await copyText(formatCrashLog(list, APP_VERSION));
    this.toasts.show(ok ? 'Hata kaydı panoya kopyalandı.' : 'Kopyalanamadı: pano izni yok.', ok ? 'info' : 'warn');
  }

  _clearCrashLog() {
    if (this._locked()) return;
    clearCrashLog(this._crashStorage());
    this.toasts.show('Hata kaydı temizlendi.', 'info');
    this._refresh();
  }

  _back() {
    if (this._locked()) return;
    fadeTo(this, 'MenuScene');
  }

  _askReset() {
    if (this._locked()) return;
    this.modal.confirm({
      title: 'AYARLARI SIFIRLA',
      body: 'Grafik, performans, oynanış ve erişilebilirlik ayarları varsayılana döner. Ses seviyeleri ve hesabın etkilenmez.',
      yesLabel: 'SIFIRLA',
      noLabel: 'VAZGEÇ',
      onYes: () => {
        this.settings.reset();
        if (this.scene && typeof this.scene.restart === 'function') this.scene.restart({ tab: this.tab, scroll: 0 });
        else this._refresh();
      },
    });
  }

  _openHowto() {
    if (this._locked()) return;
    this.modal.pages({ title: HOWTO_DOC.title, pages: HOWTO_DOC.pages });
  }

  _legal(kind) {
    if (this._locked()) return;
    openLegal(kind, this.modal);
  }

  /** HESABI BAĞLA (6B): iki adımlı onay + "BAĞLANDI" sonucu. */
  async _link() {
    if (this._locked() || !this.auth) return;
    this._busy = true;
    try {
      await runLinkFlow({ auth: this.auth, modals: this.modals, toasts: this.toasts, audio: this.audio });
    } finally {
      this._busy = false;
      this._refresh();
    }
  }

  /** KOD ÜRET: koddan önce (varsa) eski kodun geçersiz olacağı söylenir; kod bir kez gösterilir. */
  _askRecovery() {
    if (this._locked() || !this.auth) return;
    if (this.world.profile.recoverySet === true) {
      this.modal.confirm({
        title: 'YENİ KURTARMA KODU',
        body: 'Yeni kod üretirsen ESKİ kod GEÇERSİZ olur. Yeni kod yalnızca bir kez gösterilir. Devam edilsin mi?',
        yesLabel: 'ÜRET',
        noLabel: 'VAZGEÇ',
        onYes: () => this._makeRecovery(),
      });
      return;
    }
    this._makeRecovery();
  }

  async _makeRecovery() {
    if (this._busy || !this.auth) return;
    this._busy = true;
    try {
      const res = await this.auth.createRecoveryCode();
      if (res.ok) {
        if (this.audio) this.audio.play('coin');
        this.modals.recoveryShow({ code: res.code });   // 5A: 5+5 bloklu kod + tam genişlikte KOPYALA
      } else {
        this.toasts.show(authReasonText(res.reason), 'warn');
      }
    } finally {
      this._busy = false;
      this._refresh();
    }
  }

  _askLogout() {
    if (this._locked() || !this.auth) return;
    const linked = this._isLinked();
    this.modal.confirm({
      title: 'ÇIKIŞ YAP',
      body: linked
        ? 'Oturumun bu cihazda kapatılır ve Giriş ekranına dönülür. Hesabın SİLİNMEZ; tekrar bağladığında ilerlemen geri gelir.'
        : this.world.profile.recoverySet === true
          ? 'Misafir hesabından çıkıyorsun. Hesabına geri dönmek için Kurtarma Kodun gerekecek; kodu yazdığından emin ol. Çıkılsın mı?'
          : 'Misafir hesabından çıkarsan bu cihazdaki ilerlemene (Jeton, XP, kozmetik) bir daha ULAŞAMAZSIN. ' +
            'Çıkmadan önce "Kurtarma Kodu üret" ya da "Hesabı Bağla" ile verini koruman önerilir. Yine de çıkılsın mı?',
      yesLabel: 'ÇIKIŞ YAP',
      noLabel: 'VAZGEÇ',
      danger: !linked,
      onYes: () => this._doLogout(),
    });
  }

  async _doLogout() {
    if (this._busy) return;
    this._busy = true;
    try {
      const res = await this.auth.signOut();
      if (res.ok) fadeTo(this, 'AuthScene');
      else this.toasts.show(authReasonText(res.reason), 'warn');
    } finally {
      this._busy = false;
    }
  }

  _askDelete() {
    if (this._locked() || !this.auth) return;
    this.modal.confirm({
      title: 'HESABI KALICI SİL',
      body: 'Hesabın ve tüm verilerin (Jeton, XP, rütbe, kozmetikler, satın alımlar, istatistikler) sunucudan KALICI olarak silinir. ' +
        'Bu işlem GERİ ALINAMAZ. Satın alınan Jetonlar için iade yapılmaz.',
      yesLabel: 'HESABI SİL',
      noLabel: 'VAZGEÇ',
      danger: true,
      onYes: () => this._doDelete(),
    });
  }

  async _doDelete() {
    if (this._busy) return;
    this._busy = true;
    try {
      const res = await this.auth.deleteAccount();
      if (res.ok) fadeTo(this, 'AuthScene');
      else this.toasts.show(authReasonText(res.reason), 'warn');
    } finally {
      this._busy = false;
    }
  }

  // -------------------------------------------------------------------
  // KAYDIRMA
  // -------------------------------------------------------------------
  _onDown(pointer, over) {
    if (this._locked()) return;
    if (over && over.length > 0) return; // düğme / kaydırıcı üstünden başlayan dokunuş kaydırma değildir
    if (pointer.y < this._top()) return;
    this._drag = { id: pointer.id, lastY: pointer.y };
    this.vel = 0;
  }

  _onMove(pointer) {
    const d = this._drag;
    if (!d || pointer.id !== d.id) return;
    const dy = pointer.y - d.lastY;
    d.lastY = pointer.y;
    this.scroll -= dy;
    this.vel = -dy;
    this._applyScroll();
  }

  _onUp(pointer) {
    const d = this._drag;
    if (!d || (pointer && pointer.id !== d.id)) return;
    this._drag = null;
  }

  _onWheel(pointer, objs, dx, dy) {
    if (this._locked()) return;
    this.scroll += Math.sign(dy || 0) * 48;
    this._applyScroll();
  }

  update(time, delta) {
    if (!this._drag && Math.abs(this.vel) > 0.4) {
      this.scroll += this.vel * ((delta || 16) / 16);
      this.vel *= 0.92;
      this._applyScroll();
      if (this.scroll <= 0 || this.scroll >= this._maxScroll()) this.vel = 0;
    }
    // Ölçülen FPS (Phaser döngüsünden); yarım saniyede bir
    if (time - this._fpsAt > 500) {
      this._fpsAt = time;
      const loop = this.game && this.game.loop;
      this.fpsText.setText(loop && Number.isFinite(loop.actualFps) ? `FPS: ${Math.round(loop.actualFps)}` : '');
    }
    this.toasts.update(time, this.w / 2, this.h - 12);
  }
}
