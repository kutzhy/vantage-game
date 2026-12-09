// =====================================================================
// VANTAGE: World PvP - js/ui/Tutorial.js
// İlk maç eğitimi (Revizyon 28; Revizyon 46: SON hali): saydam görev kutusu + haritada parlayan halka ve oklar.
//
// KURAL: Eğitim yalnızca SUNUCUNUN eğitim odası olarak açtığı maçta çalışır (world.tutorialMatch; MATCH_START'ta
//   `tutorial: true`). Yani hesabın `hasCompletedTutorial` bayrağı false iken oynanan ilk normal maç; botlara karşı,
//   tek insanlı, güvenli bir oda (botlar saldırmaz). Yerel "görüldü" bayrağı YOK: karar sunucudadır.
//
// Akış (öğrenerek yap, okutma; her adım atlanabilir):
//   0) TUR   (3 kısa kart, dokunmasız)  : ASKER / ALTIN  ->  KARE PAKETİ düğmeleri  ->  HARİTA kaydırma + ÜSSÜM
//   1) TOPRAĞINI GENİŞLET -> parlayan boş araziye çift dokun                                   (SUNUCU doğrular)
//   2) FABRİKA KUR        -> İNŞA düğmesi -> kart -> haritada parlayan alana dokun -> İNŞA ET   (SUNUCU doğrular)
//   3) ŞEHİR KUR          -> aynı şekilde                                                      (SUNUCU doğrular)
//   4) RAKİBE SALDIR      -> rakip / kabileye dokun (sınır yoksa önce ona doğru genişle)        (SUNUCU doğrular)
//   5) EK GÖREV: TEPKİ GÖNDER (yalnızca istemci; sahip olunan bir tepki yoksa atlanır)
//   6) KOMUTAN BRİFİNGİ: 7 sayfalık NASIL OYNANIR penceresi (liman, deniz, savunma, bomba, ittifak); kapanınca BİTİŞ KARTI
//   7) BİTİŞ KARTI (Revizyon 47): GERÇEK MAÇA GİR (eğitim odasından çık, normal lobiye gir) / ANA MENÜ. "Burada kal" YOK:
//      4 bota karşı tek başına kalıp sıkılmasın. Seçim yapılmazsa 60 sn sonra ANA MENÜ. Revizyon 48: eğitim ZORUNLUDUR, ATLA YOKTUR (yalnızca ek görevlerde GEÇ).
// Sunucu dört çekirdek adımı bağımsız doğrular ve hesap bayrağını 4. adımda kapatır; ek görev ve brifing yalnızca
// istemci tarafındadır (sunucu tarafında DEĞİŞİKLİK yok). Eğitim HİÇBİR ödül (Jeton vb.) vermez. Eğitim atlanamaz: bayrak yalnızca 4 adım sunucuda doğrulanınca kapanır.
//
// OKUNURLUK (Revizyon 46): gövde 13 / başlık 16 / etiket 11 tasarım puntosu (FONT_SCALE ile ekranda ~15 / 19 / 13 px);
// kutu genişliği ekranın %42'si (240-330 px), metinler en çok ~3 satır; kutu alt şeridin üstünde, üst çubuğa binmez.
// =====================================================================
import { OWNER, TERRAIN, MAP_SIZE, MAP_WIDTH } from '../systems/Map.js';
import { BUILDINGS, ECONOMY, TUTORIAL } from '../config.js';
import { ModalHost } from './Modal.js';
import { EMOTES } from '../data/emotes.js';
import { HOWTO_DOC } from '../data/howto.js';
import { PAL, PAL_CSS } from './Plates.js';
import { THEME, THEME_CSS } from './Theme.js';

const TILE = 8;          // GameScene ile aynı: 1 karo = 8 dünya pikseli
const TOP_H = 54;        // HUD üst çubuk yüksekliği
const SCAN_MS = 500;     // hedef taraması aralığı
const NEXT_DELAY_MS = 1100; // adım bitince bir sonrakine geçmeden önce "TAMAM" gösterilir
const DEPTH = 46;
// Yazı ölçüleri (tasarım puntosu; ekranda FONT_SCALE ile büyür)
const SZ = Object.freeze({ tag: 11, title: 16, body: 13, btn: 12 });
const BTN_H = 30;

/** Bu maç sunucunun eğitim odası mı? (karar sunucudadır; yalnızca normal mod) */
export function tutorialEligible(world, mode) {
  return mode === 'casual' && !!world && world.tutorialMatch === true;
}

/** HUD turu: üç kısa kart (hedef: vurgulanacak arayüz parçası). */
const TOUR = Object.freeze([
  { id: 'hud', title: 'ASKER VE ALTIN', body: 'Üstte asker ve altın sayın durur. Asker, kapasiteye kadar kendiliğinden artar.', target: 'top' },
  { id: 'pct', title: 'KARE PAKETİ', body: 'Sayı, tek dokunuşta kaç KARE alacağını seçer. Rakibe saldırıda askerinin %75\'i gider.', target: 'pct' },
  { id: 'map', title: 'HARİTA', body: 'Sürükle: kaydır. İki parmak: yakınlaştır. ÜSSÜM seni üsse geri getirir.', target: 'home' },
]);

/** Çekirdek görevler (sunucu bağımsız doğrular). */
const STEPS = Object.freeze([
  {
    id: 'expand',
    title: 'TOPRAĞINI GENİŞLET',
    body: 'Parlayan boş araziye ÇİFT dokun. Alttaki sayı, kaç KARE alacağını seçer.',
  },
  {
    id: 'factory',
    building: 'FACTORY',
    title: 'FABRİKA KUR',
    body: 'İNŞA düğmesi, FABRİKA kartı, parlayan alan, İNŞA ET. Dakikada +' + Math.round(ECONOMY.buildingIncomePerMinute.FACTORY / 1000) + 'K altın kazandırır.',
  },
  {
    id: 'city',
    building: 'CITY',
    title: 'ŞEHİR KUR',
    body: 'Aynı adımlar: İNŞA, ŞEHİR kartı, parlayan alan, İNŞA ET. Asker kapasiten +25K artar.',
  },
  {
    id: 'attack',
    title: 'RAKİBE SALDIR',
    body: 'Kırmızı halkalı rakibe dokun, kartta SALDIR\'a bas. Botlar sana saldırmaz: güvenle dene.',
    bodyFar: 'Rakibe doğru genişle. Sınırların birleşince ona dokunup SALDIR\'a bas.',
  },
]);

/** Ek görev (yalnızca istemci): yeni TEPKİ sistemi. */
const EXTRA = Object.freeze({
  id: 'emote',
  title: 'TEPKİ GÖNDER',
  body: 'Alttaki balon düğmesine bas ve bir tepki seç. Herkes görür.',
  bodyMenu: 'Bir tepkiye dokun.',
});

export class Tutorial {
  /**
   * @param {Phaser.Scene} scene GameScene (tileToScreen / glideToTile kullanır)
   * @param {import('./HUD.js').HUD} hud
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   * @param {string} mode 'casual' | 'ranked'
   */
  constructor(scene, hud, world, mode) {
    this.scene = scene;
    this.hud = hud;
    this.world = world;
    this.mode = mode;
    // Karar maç başlayınca verilir (sunucu MATCH_START'ta eğitim odası olduğunu bildirir). Ranked'de hiç çalışmaz.
    this.state = mode === 'casual' ? 'wait' : 'off'; // wait | run | celebrate | brief | card | off
    this.card = null;      // bitiş kartı (ModalHost)
    this._cardLeftMs = 0;
    this._cardSec = -1;
    this.phase = 'tour';   // tour | core | extra
    this.step = 0;         // tour: kart sırası, core: görev sırası, extra: 0
    this.objs = [];
    this._unsub = null;
    this._scanAcc = SCAN_MS;
    this._scan = null;
    this._nextAt = 0;
    this._lw = 0;
    this._lh = 0;
    this._baseTiles = 0;
    this._far = false;
  }

  get active() { return this.state === 'run' || this.state === 'celebrate' || this.state === 'brief' || this.state === 'card'; }

  /** Bitiş kartı açık mı? (HUD haritaya dokunuşu engeller) */
  get cardOpen() { return this.state === 'card' && !!this.card && this.card.isOpen; }

  // -------------------------------------------------------------------
  // YAŞAM DÖNGÜSÜ
  // -------------------------------------------------------------------
  update(time, delta) {
    if (this.state === 'off') return;
    const w = this.world;

    if (this.state === 'wait') {
      if (w.phase !== 'playing' || !w.youOwner || w.map.tileCount[w.youOwner] === 0) return;
      // Karar anı: maç gerçekten başladı. Eğitim odası değilse (normal maç) hiç çıkmaz.
      if (!tutorialEligible(w, this.mode)) { this.state = 'off'; return; }
      this._start();
      return;
    }

    // Maç bitti / elendin / lobiye dönüldü: sessizce kapat
    if (w.phase !== 'playing' || w.eliminated) { this.finish(); return; }

    if (this.state === 'brief') {
      // Komutan brifingi (rehber penceresi) kapanınca bitiş kartı açılır
      if (!this.hud.guideOpen) this._end();
      return;
    }
    if (this.state === 'card') { this._tickCard(delta); return; }

    if (this.hud.w !== this._lw || this.hud.h !== this._lh) this._relayout();

    this._scanAcc += delta;
    if (this._scanAcc >= SCAN_MS) {
      this._scanAcc = 0;
      this._refreshTarget();
    }

    if (this.state === 'celebrate' && time >= this._nextAt) this._advance();
    if (this.state === 'brief') return; // brifing penceresi açıldı: kutu gizli kalır
    this._draw(time);
  }

  _start() {
    this.state = 'run';
    this._build();
    const offCombat = this.world.on('combat', (e) => this._onCombat(e));
    this._unsub = () => { offCombat(); };
    this._enterTour(0);
  }

  /** Rehberi kapatır ve tüm nesneleri siler (sunucu hesabında bayrak tamamlanınca ayrıca kapanır). */
  finish() {
    if (this.state === 'off') return;
    this.state = 'off';
    if (this.card) { this.card.close(); this.card = null; }
    if (this._unsub) { this._unsub(); this._unsub = null; }
    // Silmek yerine gizlenir (cam süsleri sahne olaylarına bağlı); HUD kapanırken hepsi yok edilir.
    for (const o of this.objs) {
      if (o.input) o.disableInteractive();
      if (o.clear) o.clear();
      o.setVisible(false);
    }
    this.objs = [];
  }

  /** Eğitimin doğal sonu (brifing kapandı): bitiş kartı. */
  _end() { this._showEndCard(); }

  /** Görev kutusu ve halkaları gizler (kart açılırken). */
  _hideAll() {
    this._scan = null;
    if (this.g) this.g.clear();
    if (this.box) this._boxShown(false);
    if (this.showBtn) this.showBtn.setVisible(false);
  }

  /**
   * Bitiş kartı (Revizyon 47): "burada kal" YOK. GERÇEK MAÇA GİR: eğitim odasından çıkıp normal lobiye girer;
   * ANA MENÜ: ana menüye döner. Seçim yapılmazsa TUTORIAL.endCardSeconds sonra ANA MENÜ (istemci geri sayımı).
   */
  _showEndCard() {
    if (this.state === 'off' || this.state === 'card') return;
    this.state = 'card';
    this._hideAll();
    this._cardLeftMs = TUTORIAL.endCardSeconds * 1000;
    this._cardSec = -1;
    if (!this.card) this.card = new ModalHost(this.scene, { audio: this.hud.audio, depth: 100 });
    this.card.confirm({
      title: 'EĞİTİM TAMAM',
      body: this._cardBody(TUTORIAL.endCardSeconds),
      yesLabel: 'GERÇEK MAÇA GİR',
      noLabel: 'ANA MENÜ',
      onYes: () => this._cardPlay(),
      onNo: () => this._cardMenu(),
    });
    this._cardSec = TUTORIAL.endCardSeconds;
  }

  _cardBody(sec) {
    return 'Temelleri öğrendin. Bu oda yalnızca eğitim içindi: botlarla başbaşa kalmak yerine gerçek rakiplerle oyna.\n\n'
      + `Seçim yapmazsan ${sec} sn sonra ana menüye dönersin.`;
  }

  _tickCard(delta) {
    if (!this.card || !this.card.isOpen) return;
    this._cardLeftMs -= delta;
    if (this._cardLeftMs <= 0) { this._cardMenu(); return; }
    const sec = Math.ceil(this._cardLeftMs / 1000);
    if (sec !== this._cardSec) {
      this._cardSec = sec;
      const t = this.card.state && this.card.state.bodyText;
      if (t) t.setText(this._cardBody(sec));
    }
  }

  /** GERÇEK MAÇA GİR: eğitim odasından temiz ayrıl, normal (casual) lobiye gir. */
  _cardPlay() {
    this.finish();
    this.scene.rejoinLobby();
  }

  /** ANA MENÜ (düğme ya da süre doldu): onaysız, doğrudan ana menü. */
  _cardMenu() {
    this.finish();
    this.scene.returnToMenu();
  }

  destroy() { this.finish(); }

  // -------------------------------------------------------------------
  // ARAYÜZ
  // -------------------------------------------------------------------
  _own(o) { return o; }

  _build() {
    const h = this.hud;
    const before = h.objs.size; // bu noktadan sonra HUD'a eklenen her nesne (cam süsleri dahil) rehbere aittir
    this.box = this._own(h._rect(240, 90, THEME.panel, 0.94, DEPTH, null)); // Revizyon 49: görev kutusu daha opak (okunabilirlik); harita yine kenarlarda görünür
    this.box.setStrokeStyle(1, THEME.line, 1);
    this.accent = this._own(h._rect(4, 90, PAL.info, 1, DEPTH + 1, null)); // sol kenar şeridi: görev türü rengi
    this.tag = this._own(h._text(`GÖREV 1/${STEPS.length}`, SZ.tag, PAL_CSS.info, true, DEPTH + 1));
    this.title = this._own(h._text('', SZ.title, THEME_CSS.text, true, DEPTH + 1));
    this.body = this._own(h._text('', SZ.body, THEME_CSS.textSoft, false, DEPTH + 1));
    this.dots = STEPS.map(() => this._own(h._reg(this.scene.add.rectangle(0, 0, 10, 10, THEME.text, 0.3), DEPTH + 1)));
    this.showBtn = h._button('GÖSTER', 92, BTN_H, () => this._onMain(), { size: SZ.btn, depth: DEPTH + 1 });
    this.skipBtn = h._button('GEÇ', 64, BTN_H, () => this._skip(), { size: SZ.btn, depth: DEPTH + 1 });
    this.g = this._own(h._reg(this.scene.add.graphics(), DEPTH - 1));
    this.objs = [...h.objs].slice(before);
  }

  /** Kutu genişliği: ekranın %42'si, 240-330 px (küçük telefonda harita görünür kalsın, büyükte satır kısa olsun). */
  _boxWidth() {
    return Math.max(240, Math.min(330, Math.round(this.hud.w * 0.42)));
  }

  _relayout() {
    const h = this.hud;
    this._lw = h.w;
    this._lh = h.h;
    const bw = this._boxWidth();
    this.body.setWordWrapWidth(bw - 28);
    const bh = 8 + 15 + this.title.height + 4 + this.body.height + 8 + BTN_H + 8;
    const x = 10;
    const y = Math.max(TOP_H + 6, h.mapBottom() - bh - 24); // alttaki bilgi yazıları (taktik / bomba uçuşu, dockTop - 22) boş kalsın
    this.box.setPosition(x, y);
    h._resizeRect(this.box, bw, bh);
    this.accent.setPosition(x, y);
    h._resizeRect(this.accent, 4, bh);
    this.tag.setPosition(x + 14, y + 7);
    this.title.setPosition(x + 14, y + 22);
    this.body.setPosition(x + 14, y + 22 + this.title.height + 4);
    this.dots.forEach((d, i) => d.setPosition(x + bw - 14 - (STEPS.length - 1 - i) * 14, y + 14));
    this.showBtn.setPos(x + 14, y + bh - BTN_H - 8);
    this.skipBtn.setPos(x + bw - 64 - 10, y + bh - BTN_H - 8);
  }

  /** Kutuyu verilen türe göre doldurur. kind: 'tour' | 'core' | 'extra' */
  _setBox(kind, tag, title, body, mainLabel) {
    const col = kind === 'tour' ? PAL.info : kind === 'extra' ? PAL.gold : PAL.ok;
    this.tag.setText(tag);
    this.tag.setColor(kind === 'tour' ? PAL_CSS.info : kind === 'extra' ? PAL_CSS.gold : PAL_CSS.info);
    this.title.setText(title);
    this.title.setColor(THEME_CSS.text);
    this.body.setText(body);
    this.accent.setFillStyle(col, 1);
    const upto = kind === 'core' ? this.step : kind === 'extra' ? STEPS.length : -1;
    this.dots.forEach((d, i) => d.setFillStyle(i <= upto ? PAL.info : THEME.text, i <= upto ? 1 : 0.3));
    this.showBtn.setLabel(mainLabel);
    // Revizyon 48: tur ve çekirdek görevlerde atlama YOK; yalnızca eğitim bittikten sonraki isteğe bağlı ek görevlerde GEÇ var
    this._skipAllowed = kind === 'extra';
    this.skipBtn.setLabel('GEÇ');
    this.skipBtn.setVisible(this._skipAllowed && this._boxVisible !== false);
    this._lw = -1; // yeniden hizala
  }

  _setText(step) {
    const s = STEPS[step];
    this._setBox('core', `GÖREV ${step + 1}/${STEPS.length}`, s.title, this._far && s.bodyFar ? s.bodyFar : s.body, 'GÖSTER');
  }

  // --- TUR -------------------------------------------------------------
  _enterTour(i) {
    this.phase = 'tour';
    this.state = 'run';
    this.step = i;
    this._scan = null;
    const t = TOUR[i];
    this._setBox('tour', `REHBER ${i + 1}/${TOUR.length}`, t.title, t.body, i + 1 >= TOUR.length ? 'BAŞLA' : 'ANLADIM');
    this._relayout();
  }

  /** Ana düğme: turda "ANLADIM" / "BAŞLA", görevde "GÖSTER", ek görevde "GÖSTER". */
  _onMain() {
    if (this.state !== 'run') return;
    if (this.phase === 'tour') {
      if (this.step + 1 >= TOUR.length) this._enter(0);
      else this._enterTour(this.step + 1);
      return;
    }
    this._showTarget();
  }

  _enter(step) {
    this.phase = 'core';
    this.step = step;
    this.state = 'run';
    this._far = false;
    this._baseTiles = this.world.map.tileCount[this.world.youOwner];
    this._scan = null;
    this._scanAcc = SCAN_MS;
    this._setText(step);
    this._relayout();
    this._refreshTarget();
  }

  /** Ek görev: TEPKİ (sahip olunan tepki yoksa doğrudan brifinge geç). */
  _enterExtra() {
    const w = this.world;
    const owns = typeof w.ownsEmote === 'function' && EMOTES.some((e) => w.ownsEmote(e.id));
    if (!owns) { this._beginBrief(); return; }
    this.phase = 'extra';
    this.step = 0;
    this.state = 'run';
    this._scan = null;
    this._scanAcc = SCAN_MS;
    this._setBox('extra', 'EK GÖREV', EXTRA.title, EXTRA.body, 'GÖSTER');
    this._relayout();
  }

  /** Komutan brifingi: rehber penceresi (7 sayfa); kapanınca eğitim biter. */
  _beginBrief() {
    this.state = 'brief';
    this._scan = null;
    this.g.clear();
    this._boxShown(false);
    this.showBtn.setVisible(false);
    this.hud.openGuide();
  }

  /** "GÖREV TAMAM" gösterildikten sonra sıradaki aşama. */
  _advance() {
    if (this.phase === 'core') {
      if (this.step + 1 < STEPS.length) this._enter(this.step + 1);
      else this._enterExtra();
    } else {
      this._beginBrief();
    }
  }

  _complete(label) {
    if (this.state !== 'run') return;
    this.state = 'celebrate';
    this._nextAt = this.scene.time.now + NEXT_DELAY_MS;
    this.tag.setText('GÖREV TAMAM');
    this.tag.setColor(PAL_CSS.ok);
    this.title.setText(label);
    this.title.setColor(PAL_CSS.ok);
    let msg = 'Harika! Sıradaki göreve geçiliyor…';
    if (this.phase === 'core' && this.step + 1 >= STEPS.length) msg = 'Çekirdek eğitim tamam! Bir ek görev ve kısa brifing kaldı.';
    else if (this.phase === 'extra') msg = 'Harika! Komutan brifingi açılıyor…';
    this.body.setText(msg);
    if (this.phase === 'core') this.dots[this.step].setFillStyle(PAL.ok, 1);
    this._lw = -1;
    this._relayout();
    if (this.hud.audio) this.hud.audio.play('click');
  }

  // -------------------------------------------------------------------
  // GÖREV TAMAMLAMA (gerçek oyun olayları)
  // -------------------------------------------------------------------
  _onCombat(e) {
    if (this.state !== 'run' || this.phase !== 'core' || (e.type !== 'attack:start' && e.type !== 'attack:reinforced')) return;
    const me = this.world.youOwner;
    if (e.attacker !== me) return;
    if (this.step === 0 && e.target === OWNER.NONE) this._complete('GENİŞLEME BAŞLADI');
    else if (this.step === 3 && e.target !== OWNER.NONE) this._complete('SALDIRI BAŞLADI');
  }

  /**
   * GEÇ (yalnızca isteğe bağlı EK görevlerde): o görev atlanır ve brifinge geçilir. Eğitimin kendisi (tur + 4 çekirdek görev)
   * ATLANAMAZ (Revizyon 48): bu işlev orada hiçbir şey yapmaz, sunucuya da bir şey bildirmez.
   */
  _skip() {
    if (this.state === 'off' || this.state === 'brief' || this.state === 'card') return;
    if (this.phase !== 'extra') return;
    this._beginBrief();
  }

  // -------------------------------------------------------------------
  // HEDEF BULMA
  // -------------------------------------------------------------------
  /** Verilen bina için yerleştirilebilir, merkeze en yakın kök karosu (yoksa -1). */
  _findBuildSpot(c, buildingId) {
    const w = this.world;
    const map = w.map;
    const me = w.youOwner;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (map.owner[i] !== me) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      const d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      if (d >= bestD) continue;
      const chk = w.canBuildAt(i, buildingId);
      if (!chk.ok) continue;
      best = chk.root;
      bestD = d;
    }
    return best;
  }

  /**
   * Genişleme / saldırı hedefleri tek geçişte aranır:
   *   expand : sınırımdaki boş kara karosu (rakibe doğru ya da merkeze en yakın)
   *   enemy  : sınırım rakibe / kabileye değiyorsa o karo
   *   far    : aynı kara kütlesindeki en yakın rakip karosu
   */
  _scanBorders(c) {
    const w = this.world;
    const map = w.map;
    const me = w.youOwner;
    const owner = map.owner;
    const terrain = map.terrain;
    const mass = map.landMass;

    const myMass = new Set();
    for (let i = 0; i < MAP_SIZE; i++) if (owner[i] === me) myMass.add(mass[i]);

    let far = -1;
    let farD = Infinity;
    for (let i = 0; i < MAP_SIZE; i++) {
      const o = owner[i];
      if (o === OWNER.NONE || o === me || !myMass.has(mass[i])) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      const d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      if (d < farD) { farD = d; far = i; }
    }
    const goalX = far >= 0 ? far % MAP_WIDTH : c.x;
    const goalY = far >= 0 ? (far / MAP_WIDTH) | 0 : c.y;

    let expand = -1;
    let expandS = Infinity;
    let enemy = -1;
    let enemyS = Infinity;
    const nb = [0, 0, 0, 0];
    for (let i = 0; i < MAP_SIZE; i++) {
      if (owner[i] !== me) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      nb[0] = x > 0 ? i - 1 : -1;
      nb[1] = x < MAP_WIDTH - 1 ? i + 1 : -1;
      nb[2] = y > 0 ? i - MAP_WIDTH : -1;
      nb[3] = y < ((MAP_SIZE / MAP_WIDTH) | 0) - 1 ? i + MAP_WIDTH : -1;
      for (let k = 0; k < 4; k++) {
        const n = nb[k];
        if (n < 0 || terrain[n] === TERRAIN.WATER) continue;
        const o = owner[n];
        const nx = n % MAP_WIDTH;
        const ny = (n / MAP_WIDTH) | 0;
        if (o === OWNER.NONE) {
          if (map.isRuin && map.isRuin(n, w.gameNow())) continue;
          const d = (nx - goalX) * (nx - goalX) + (ny - goalY) * (ny - goalY) + (terrain[n] === TERRAIN.HIGHLAND ? 60 : 0);
          if (d < expandS) { expandS = d; expand = n; }
        } else if (o !== me) {
          const d = (nx - c.x) * (nx - c.x) + (ny - c.y) * (ny - c.y);
          if (d < enemyS) { enemyS = d; enemy = n; }
        }
      }
    }
    return { expand, enemy, far };
  }

  _refreshTarget() {
    if (this.state !== 'run') return;
    if (this.phase === 'tour') return; // tur: hedef yok, vurgu _drawTour'da çizilir
    const w = this.world;
    if (this.phase === 'extra') {
      // TEPKİ gönderildi mi? (iyimser bekleme süresi, sunucu reddederse geri alınır)
      if (typeof w.emoteCooldownLeftMs === 'function' && w.emoteCooldownLeftMs() > 0) { this._scan = null; this._complete('TEPKİ GÖNDERİLDİ'); return; }
      const body = this.hud.emoteMenuOpen ? EXTRA.bodyMenu : EXTRA.body;
      if (this.body.text !== body) { this.body.setText(body); this._lw = -1; }
      this._scan = { kind: 'emote' };
      return;
    }
    const c = w.getOwnCentroid();
    if (!c) return;
    const cc = { x: c.x - 0.5, y: c.y - 0.5 };
    const s = this.step;

    if (s === 1 || s === 2) {
      const id = STEPS[s].building;
      const root = this._findBuildSpot(cc, id);
      const price = w.buildingCostNow(id);
      const poor = w.stats.gold < price;
      // Adım yalnızca bina TAMAMEN bittiğinde tamamlanır (iskele aşaması sayılmaz; sunucu da build:done ile böyle sayar)
      if (w.map.countBuilt(w.youOwner, id) >= 1) {
        this._scan = null;
        this._complete(`${BUILDINGS[id].name.toLocaleUpperCase('tr-TR')} KURULDU`);
        return;
      }
      if (w.map.countBuildings(w.youOwner, id) >= 1) {
        // İskele dikildi: yeni yer gösterme, kalan süreyi söyle
        this._scan = null;
        let left = 0;
        for (const rec of w.constructions.values()) {
          if (rec.owner === w.youOwner && rec.building === id) {
            const info = w.buildingCardInfo(rec.root);
            if (info && info.leftSec > left) left = info.leftSec;
          }
        }
        const wait = left > 0 ? `${BUILDINGS[id].name} inşa ediliyor: ${left} sn. Bitince görev tamamlanır.` : `${BUILDINGS[id].name} inşa ediliyor. Bitince görev tamamlanır.`;
        if (this.body.text !== wait) { this.body.setText(wait); this._lw = -1; }
        return;
      }
      this._scan = { kind: 'build', building: id, tile: root, size: BUILDINGS[id].size, card: true, poor };
      this._syncBuildText();
      return;
    }

    const b = this._scanBorders(cc);
    if (s === 0) {
      this._scan = { kind: 'expand', tile: b.expand };
      if (b.expand < 0) { this._complete('GENİŞLEME TAMAM'); return; } // genişleyecek boş yer kalmadıysa geç
      if (w.map.tileCount[w.youOwner] >= this._baseTiles + 4) this._complete('GENİŞLEME BAŞLADI');
      return;
    }

    // s === 3: saldırı
    if (b.far < 0 && b.enemy < 0) {
      // Karadan ulaşılabilir rakip yok (ayrı ada): saldırı görevi atlanır, ek görev ve brifing sürer (sunucu bayrağı açık kalır)
      this._scan = null;
      this._enterExtra();
      return;
    }
    const near = b.enemy >= 0;
    if (near === this._far) {
      this._far = !near;
      this.body.setText(near ? STEPS[3].body : STEPS[3].bodyFar);
      this._lw = -1;
    }
    this._scan = near ? { kind: 'enemy', tile: b.enemy } : { kind: 'expand', tile: b.expand, toward: b.far };
  }

  /** İnşa adımının o anki aşaması: 'button' (İNŞA düğmesi), 'menu' (kart seç), 'place' (haritada yer seç). */
  _buildPhase() {
    const t = this._scan;
    const h = this.hud;
    if (!t || t.kind !== 'build') return null;
    if (h.placing && h.placing.id === t.building) return 'place';
    if (h.buildMenuOpen) return 'menu';
    return 'button';
  }

  /** Aşamaya göre kısa yönerge (her karede ucuz kontrol; metin değişmedikçe yazılmaz). */
  _syncBuildText() {
    const t = this._scan;
    if (!t || t.kind !== 'build' || this.state !== 'run') return;
    const name = BUILDINGS[t.building].name;
    const ph = this._buildPhase();
    let body;
    if (t.poor && ph !== 'place') body = `Altının birikmesini bekle; yeterli olunca İNŞA menüsünde ${name} kartı yeşil yanar.`;
    else if (ph === 'menu') body = `${name} kartına dokun.`;
    else if (ph === 'place') body = 'Haritada parlayan alana dokun, sonra İNŞA ET\'e bas.';
    else body = STEPS[this.step].body;
    if (this.body.text !== body) { this.body.setText(body); this._lw = -1; }
  }

  _showTarget() {
    const t = this._scan;
    if (!t) return;
    let tile = t.tile;
    if (t.kind === 'expand' && t.toward >= 0) tile = t.toward;
    if (tile >= 0 && this.scene.glideToTile) this.scene.glideToTile(tile);
  }

  // -------------------------------------------------------------------
  // ÇİZİM: halka, ok, kesikli yol
  // -------------------------------------------------------------------
  _draw(time) {
    const g = this.g;
    g.clear();
    const t = this._scan;
    const h = this.hud;
    if (this.phase === 'tour' && this.state === 'run') {
      this.g.setDepth(DEPTH - 1);
      this._boxShown(true);
      this.showBtn.setVisible(true);
      this._drawTour(g, time);
      return;
    }
    const showable = !!t && this.state === 'run';
    this.showBtn.setVisible(showable && t.kind !== 'build' && t.kind !== 'emote');
    // İNŞA menüsü açıkken çizim karartmanın ÜSTÜNDE olmalı; yer seçerken görev kutusu gizlenir (İNŞA ET / İPTAL'in üstüne binmesin)
    const phase = showable ? this._buildPhase() : null;
    this.g.setDepth(phase === 'menu' ? 95 : DEPTH - 1);
    this._boxShown(phase !== 'place');
    if (phase) this._syncBuildText();
    if (!showable) return;

    const pulse = 0.5 + 0.5 * Math.sin(time / 260);
    const bounce = Math.sin(time / 190) * 5;

    // 1) İNŞA düğmesine ok (sağ altta; ok yukarıdan aşağıya bakar)  2) menüde ilgili karta ok  3) yer seçerken İNŞA ET'e ok
    if (t.kind === 'build' && phase === 'button' && h.buildBtn.bg.visible) {
      const r = h.buildBtn.hitRect();
      this._arrow(g, r.x + r.w / 2, r.y - 8 + bounce, 0, 1, PAL.gold, 1);
      g.lineStyle(2, PAL.gold, 0.6 + 0.4 * pulse);
      g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    }
    if (t.kind === 'build' && phase === 'menu') {
      const card = h.bmCards.find((c) => c.id === t.building);
      if (card && card.bg.visible) {
        const cx = card.bg.x + card.w / 2;
        const cy = card.bg.y - 8 + bounce;
        this._arrow(g, cx, cy, 0, 1, PAL.gold, 1);
        g.lineStyle(2, PAL.gold, 0.6 + 0.4 * pulse);
        g.strokeRect(card.bg.x - 1, card.bg.y - 1, card.w + 2, card.bg.height + 2);
      }
    }
    if (t.kind === 'build' && phase === 'place' && h.plConfirm.bg.visible && h.plConfirm.enabled) {
      const r = h.plConfirm.hitRect();
      this._arrow(g, r.x + r.w / 2, r.y - 8 + bounce, 0, 1, PAL.ok, 1);
      g.lineStyle(2, PAL.ok, 0.6 + 0.4 * pulse);
      g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    }
    // Ek görev: TEPKİ düğmesine ok (seçici açıkken ok kalkar; haritada halka yok)
    if (t.kind === 'emote') {
      if (!h.emoteMenuOpen && h.emoteBtn.bg.visible) {
        const r = h.emoteBtn.hitRect();
        this._arrow(g, r.x + r.w / 2, r.y - 8 + bounce, 0, 1, PAL.gold, 1);
        g.lineStyle(2, PAL.gold, 0.6 + 0.4 * pulse);
        g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
      }
      return;
    }
    // Menü açıkken haritadaki halka çizilmez (karartmanın altında kalırdı)
    if (phase === 'menu') return;

    if (!t || t.tile < 0) return;
    const color = t.kind === 'enemy' ? PAL.danger : t.kind === 'build' ? PAL.gold : PAL.ok;
    const size = t.size || 1;
    // Binanın / karonun merkezi (dünya px -> ekran)
    const tx = (t.tile % MAP_WIDTH) + size / 2;
    const ty = ((t.tile / MAP_WIDTH) | 0) + size / 2;
    const p = this.scene.worldToScreen(tx * TILE, ty * TILE);
    const zoom = this.scene.zoom;
    const r = Math.max(14, (size * TILE * zoom) * 0.75) + pulse * 5;

    const top = h.mapTop();
    const bottom = h.mapBottom();
    const inside = p.x > 8 && p.x < h.w - 8 && p.y > top && p.y < bottom;

    if (inside) {
      g.lineStyle(3, color, 0.35 + 0.5 * pulse);
      g.strokeCircle(p.x, p.y, r);
      g.lineStyle(2, THEME.text, 0.8);
      g.strokeCircle(p.x, p.y, r * 0.55);
      g.fillStyle(color, 0.12);
      g.fillCircle(p.x, p.y, r);
      // Ok: hedefin üstünde aşağı bakar (yukarıda yer yoksa altta, yukarı bakar)
      const above = p.y - r - 26 > top;
      this._arrow(g, p.x, above ? p.y - r - 6 + bounce : p.y + r + 6 - bounce, 0, above ? 1 : -1, color, 1);
    } else {
      // Ekran dışı: kenara sıkıştırılmış, hedefe bakan ok
      const cxs = h.w / 2;
      const cys = (top + bottom) / 2;
      const ang = Math.atan2(p.y - cys, p.x - cxs);
      const ex = Math.max(34, Math.min(h.w - 34, cxs + Math.cos(ang) * h.w));
      const ey = Math.max(top + 24, Math.min(bottom - 24, cys + Math.sin(ang) * h.h));
      this._arrow(g, ex - Math.cos(ang) * bounce, ey - Math.sin(ang) * bounce, Math.cos(ang), Math.sin(ang), color, 1.3);
    }
  }

  /** Bir arayüz nesnesinin ekran sınırı (sahte / eksik değerlerde null). */
  _bounds(o) {
    if (!o) return null;
    const fin = (r) => r && [r.x, r.y, r.width, r.height].every((v) => Number.isFinite(v));
    if (typeof o.getBounds === 'function') {
      const r = o.getBounds();
      if (fin(r)) return { x: r.x, y: r.y, w: r.width, h: r.height };
    }
    if (fin(o)) return { x: o.x, y: o.y, w: o.width, h: o.height };
    return null;
  }

  _union(rects) {
    const list = rects.filter(Boolean);
    if (list.length === 0) return null;
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const r of list) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** Tur kartının vurgulayacağı arayüz parçası (ekran dikdörtgeni; bulunamazsa null). */
  _tourRect(kind) {
    const h = this.hud;
    if (kind === 'pct') {
      return this._union((h.pctBtns || []).filter((b) => b.bg.visible).map((b) => b.hitRect()));
    }
    if (kind === 'home') {
      return h.homeBtn && h.homeBtn.bg.visible ? h.homeBtn.hitRect() : null;
    }
    const r = this._union([h.troopIc, h.troopLbl, h.troopVal, h.goldIc, h.goldLbl, h.goldVal].map((o) => this._bounds(o)));
    return r ? { x: r.x - 6, y: r.y - 4, w: r.w + 12, h: r.h + 8 } : null;
  }

  /** Tur: hedef parça çevresinde nabız atan çerçeve + ok (üst çubuk hedefine alttan, alt çubuk hedeflerine üstten). */
  _drawTour(g, time) {
    const t = TOUR[this.step];
    const r = t ? this._tourRect(t.target) : null;
    if (!r) return;
    const pulse = 0.5 + 0.5 * Math.sin(time / 260);
    const bounce = Math.sin(time / 190) * 5;
    g.lineStyle(2, PAL.info, 0.55 + 0.45 * pulse);
    g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    const cx = r.x + r.w / 2;
    if (t.target === 'top') this._arrow(g, cx, r.y + r.h + 8 - bounce, 0, -1, PAL.info, 1);
    else this._arrow(g, cx, r.y - 8 + bounce, 0, 1, PAL.info, 1);
  }

  /** Görev kutusunu (ve ek görevlerdeki GEÇ düğmesini) göster / gizle; yalnızca durum değişince dokunulur. */
  _boxShown(v) {
    if (this._boxVisible === v) return;
    this._boxVisible = v;
    [this.box, this.accent, this.tag, this.title, this.body, ...this.dots].forEach((o) => o.setVisible(v));
    this.skipBtn.setVisible(v && this._skipAllowed === true);
  }

  /** (x, y) ucuna bakan üçgen ok. (dx, dy) yön vektörü; ok ucu (x, y)'dedir. */
  _arrow(g, x, y, dx, dy, color, scale = 1) {
    const len = 18 * scale;
    const half = 11 * scale;
    const nx = -dy;
    const ny = dx;
    const bx = x - dx * len;
    const by = y - dy * len;
    g.fillStyle(0x000000, 0.45);
    g.fillTriangle(x + 1.5, y + 2, bx + nx * half + 1.5, by + ny * half + 2, bx - nx * half + 1.5, by - ny * half + 2);
    g.fillStyle(color, 1);
    g.fillTriangle(x, y, bx + nx * half, by + ny * half, bx - nx * half, by - ny * half);
    g.lineStyle(2, THEME.text, 0.9);
    g.strokeTriangle(x, y, bx + nx * half, by + ny * half, bx - nx * half, by - ny * half);
  }

  /** İki nokta arasında akan noktalı çizgi. */
  _dashed(g, x0, y0, x1, y1, time, color) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 24) return;
    const step = 16;
    const n = Math.floor(dist / step);
    const off = ((time / 40) % step) / step;
    g.fillStyle(color, 0.85);
    for (let i = 0; i < n; i++) {
      const k = (i + off) / n;
      if (k > 1) continue;
      g.fillCircle(x0 + dx * k, y0 + dy * k, 2.5);
    }
  }
}
