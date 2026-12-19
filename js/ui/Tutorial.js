// =====================================================================
// VANTAGE: World PvP - js/ui/Tutorial.js
// İlk maç eğitimi - Revizyon 57: HİBRİT YÖNTEM (A'nın adım yapısı + B'nin hafif ipucu dili), "yaparak öğren".
// Revizyon 89: 11 ADIM (6-8 dk), tek uzun eğitim + ilerleme çubuğu: tüm binalar kurdurulur, İSTİFLEME (aynı binayı üst üste koyma) öğretilir, bomba attırılır.
//
// KURAL: Eğitim yalnızca SUNUCUNUN eğitim odası olarak açtığı maçta çalışır (world.tutorialMatch; MATCH_START'ta `tutorial: true`).
//   Odada botlar TAMAMEN PASİF ve ZAYIFTIR (sunucu: AI.setPassive + TUTORIAL.botTroopCap).
//
// Akış:
//   1) KOMUTAN BRİFİNGİ (1A): 5 sn'lik tek ekran: 11 görevin özeti -> doğrudan oyun. Dokununca erken başlar.
//   2) 11 ADIM (2A), sırayla: GENİŞLE, FABRİKA, ŞEHİR, ÜST ÜSTE (2. Fabrika aynı yere), KARAKOL, LİMAN, SAVAŞ GEMİSİ, SAM, SİLO, BOMBA, SALDIR.
//      Her adımda YALNIZCA o adımın düğmesi açıktır (hud.tutLock), diğerleri soluk ve kilitli. Üst üste adımında hayalet yalnızca mevcut Fabrikanın üstünde geçerlidir.
//   3) GÖRSEL YÖNLENDİRME (3B): OK YOK. Hedefin (karo / düğme / kart) çevresinde ince, mat, durağan bir çerçeve + kısa bir metin balonu.
//   4) İLK ZAFER (10A): son adımda zayıf düşman karosu fethedilir; ekranda net "FETHEDİLDİ" geri bildirimi.
//   5) BİTİŞ KARTI (4A + B, 5B): büyük GERÇEK MAÇA GİR, küçük ANA MENÜ, "Eğitimi Tekrarla" bağlantısı. Otomatik geçiş YOK; 60 sn sonra GERÇEK MAÇA GİR
//      düğmesi hafifçe nabız atar (zorlamaz).
//   6) ATLA VAR (Revizyon B2a, kullanıcı kararı; Revizyon 93'teki "ATLA YOK" kaldırıldı): görev kutusunda GÖSTER'in yanında küçük ATLA düğmesi, onay ister.
//      Atlayan hesap bayrağını kapatır ama ödülü KAYBEDER (sunucu tutorial:skip: Jeton / XP yok, eğitim bir daha açılmaz). Tekrar eğitimi (zaten ödülsüz) için düğme yok.
//      Her adım yine istenen iş yapılınca kendiliğinden bir sonrakine geçer; ATLA yalnızca takılan ya da istemeyen oyuncu içindir (eski 5 deneme vanası kalktı).
// Ödül yalnızca sunucudan gelir (tutorial:complete { reward }); Revizyon 89'da ödül AYNI. Sunucu 11 adımı bağımsız doğrular.
// İttifak ve tepki dersleri eğitimde YOK; onlar oyunda ilk görülünce bağlamsal ipucu balonuyla (ui/Hints.js) öğretilir.
// =====================================================================
import { OWNER, TERRAIN, MAP_SIZE, MAP_WIDTH } from '../systems/Map.js';
import { BUILDINGS, ECONOMY, TUTORIAL } from '../config.js';
import { TRADE_CONFIG } from '../systems/Trade.js';
import { ModalHost } from './Modal.js';
import { TutorialModals } from './TutorialModals.js';
import { PAL, PAL_CSS } from './Plates.js';
import { THEME, THEME_CSS } from './Theme.js';

const TILE = 8;                 // GameScene ile aynı: 1 karo = 8 dünya pikseli
const TOP_H = 54;               // HUD üst çubuk yüksekliği
const SCAN_MS = 500;            // hedef taraması aralığı
const NEXT_DELAY_MS = 900;      // adım bitince bir sonrakine geçmeden önce "GÖREV TAMAM" gösterilir
export const BRIEF_MS = 5000;   // 1A: komutan brifingi süresi
export const VICTORY_WAIT_MS = 15000; // fetih beklenir; gelmezse doğrudan bitiş kartı
export const VICTORY_SHOW_MS = 2200;  // FETHEDİLDİ yazısının kalma süresi
const DEPTH = 46;
const SZ = Object.freeze({ tag: 11, title: 16, body: 13, btn: 12 });
const BTN_H = 30;

/** Bu maç sunucunun eğitim odası mı? (karar sunucudadır; yalnızca normal mod) */
export function tutorialEligible(world, mode) {
  return mode === 'casual' && !!world && world.tutorialMatch === true;
}

/** Brifing ekranının metni (1A): 11 görev, beş satırda özet. */
export const BRIEFING = Object.freeze({
  title: 'KOMUTAN BRİFİNGİ',
  lead: 'Komutan brifingi: 11 görev.',
  items: Object.freeze([
    '1  Toprağını genişlet',
    '2  Fabrika ve Şehir kur, üst üste yığ',
    '3  Karakol, Liman ve Savaş Gemisi kur',
    '4  SAM ve Füze Silosu kur, bomba at',
    '5  Zayıf rakibi fethet',
  ]),
  foot: 'Botlar saldırmaz. Harekât başlıyor.',
});

/** Bina adı (Savaş Gemisi BUILDINGS içinde değil, İNŞA menüsünde ayrı kart). */
export function buildName(id) {
  return id === 'WARSHIP' ? 'Savaş Gemisi' : BUILDINGS[id].name;
}

const stackPct = Math.round(ECONOMY.factoryStackEfficiency * 100);
const buildBody = (name, extra) => `İNŞA, ${name.toLocaleUpperCase('tr-TR')}, yer seç, İNŞA ET. ${extra}`;

/** 11 adım (sunucu bağımsız doğrular). `allow`: bu adımda açık olan denetimler (2A). `done`: GÖREV TAMAM başlığı. */
export const STEPS = Object.freeze([
  { id: 'expand', title: 'GENİŞLE', body: 'Parlak çerçevedeki boş araziye ÇİFT dokun.', bubble: 'Çift dokun', allow: Object.freeze(['pct']), done: 'GENİŞLEME BAŞLADI', name: 'Genişleme' },
  { id: 'factory', building: 'FACTORY', title: 'FABRİKA KUR', body: 'İNŞA, FABRİKA, yer seç, İNŞA ET. Dakikada +' + Math.round(ECONOMY.buildingIncomePerMinute.FACTORY / 1000) + 'K altın.', bubble: 'FABRİKA', allow: Object.freeze(['build']), done: 'FABRİKA KURULDU', name: 'Fabrika' },
  { id: 'city', building: 'CITY', title: 'ŞEHİR KUR', body: 'Aynı adımlar: İNŞA, ŞEHİR, yer seç, İNŞA ET. Asker kapasiteni artırır.', bubble: 'ŞEHİR', allow: Object.freeze(['build']), done: 'ŞEHİR KURULDU', name: 'Şehir' },
  {
    id: 'stack', building: 'FACTORY', stackOnly: true, title: 'ÜST ÜSTE KUR',
    body: `Aynı bina aynı yere tekrar kurulabilir (yığın): İNŞA, FABRİKA, mevcut Fabrikanın ÜSTÜNE dokun, İNŞA ET. Her ek Fabrika %${stackPct} verimle çalışır.`,
    bubble: 'Fabrikanın üstü', placeLabel: 'Üstüne dokun', allow: Object.freeze(['build']), done: 'FABRİKALAR ÜST ÜSTE KURULDU', name: 'Üst üste kurma',
  },
  { id: 'post', building: 'DEFENSE_POST', title: 'KARAKOL KUR', body: buildBody('Savunma Karakolu', 'Menzilindeki düşman kaybını 3 katına çıkarır.'), bubble: 'KARAKOL', allow: Object.freeze(['build']), done: 'KARAKOL KURULDU', name: 'Karakol' },
  { id: 'port', building: 'PORT', title: 'LİMAN KUR', body: buildBody('Liman', 'Liman kıyıya kurulur; deniz çıkarması ve +15K/dk.'), bodyFar: 'Liman kıyıya kurulur. Kıyıya doğru genişle (çift dokun); kıyıya ulaşınca Liman kurulabilir.', bubble: 'LİMAN', allow: Object.freeze(['build']), done: 'LİMAN KURULDU', name: 'Liman' },
  { id: 'ship', building: 'WARSHIP', title: 'SAVAŞ GEMİSİ KUR', body: 'İNŞA, SAVAŞ GEMİSİ, Limana yakın denize dokun, İNŞA ET.', bubble: 'GEMİ', placeLabel: 'Denize dokun', allow: Object.freeze(['build']), done: 'SAVAŞ GEMİSİ KURULDU', name: 'Savaş Gemisi' },
  { id: 'sam', building: 'SAM', title: 'SAM KUR', body: buildBody('SAM', 'Menzilindeki gelen füzeleri engelleyebilir.'), bubble: 'SAM', allow: Object.freeze(['build']), done: 'SAM KURULDU', name: 'SAM' },
  { id: 'silo', building: 'MISSILE_SILO', title: 'FÜZE SİLOSU KUR', body: buildBody('Füze Silosu', 'Bomba fırlatmak için gerekir.'), bubble: 'SİLO', allow: Object.freeze(['build']), done: 'FÜZE SİLOSU KURULDU', name: 'Füze Silosu' },
  { id: 'bomb', title: 'BOMBA AT', body: 'BOMBA AT düğmesine, sonra Napalm\'a bas.', bubble: 'BOMBA AT', allow: Object.freeze(['bomb']), done: 'BOMBA ATILDI', name: 'Bomba' },
  { id: 'attack', title: 'SALDIR', body: 'Zayıf rakibe dokun, kartta SALDIR\'a bas. Botlar saldırmaz.', bodyFar: 'Rakibe doğru genişle. Sınırların birleşince ona dokunup SALDIR\'a bas.', bubble: 'Dokun, SALDIR', allow: Object.freeze([]), done: 'SALDIRI BAŞLADI', name: 'Saldırı' },
]);
const IDX = Object.freeze(Object.fromEntries(STEPS.map((x, i) => [x.id, i])));
const ATTACK = STEPS[IDX.attack];
const TOTAL = STEPS.length;

export class Tutorial {
  /**
   * @param {Phaser.Scene} scene GameScene (worldToScreen / glideToTile kullanır)
   * @param {import('./HUD.js').HUD} hud
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   * @param {string} mode 'casual' | 'ranked'
   */
  constructor(scene, hud, world, mode) {
    this.scene = scene;
    this.hud = hud;
    this.world = world;
    this.mode = mode;
    // wait | brief | run | celebrate | victory | card | off
    this.state = mode === 'casual' ? 'wait' : 'off';
    this.card = null;          // bitiş kartı (ModalHost)
    this.modals = null;
    this.step = 0;
    this.objs = [];
    this._unsub = null;
    this._scanAcc = SCAN_MS;
    this._scan = null;
    this._nextAt = 0;
    this._lw = 0;
    this._lh = 0;
    this._baseTiles = 0;
    this._atkBase = 0;
    this._far = false;
    this._glided = -1;         // hangi adım için kamera zaten hedefe kaydırıldı
    this._briefLeft = 0;
    this._cardAge = 0;
    this._vicLeft = 0;
    this._vicBannerLeft = 0;
    this._vicShown = false;
    this._attackEnded = false;
    this._rewardable = true;   // bu maçta ödül verilir mi (bayrak zaten kapalıysa: tekrar eğitimi / atlanmış, ödül yok)
    this.learned = [];         // yapılan görevlerin kısa adları (bitiş özeti)
  }

  get active() { return this.state === 'brief' || this.state === 'run' || this.state === 'celebrate' || this.state === 'victory' || this.state === 'card'; }

  /** Bitiş kartı açık mı? (HUD haritaya dokunuşu engeller) */
  get cardOpen() { return !!this.card && this.card.isOpen; }

  // -------------------------------------------------------------------
  // YAŞAM DÖNGÜSÜ
  // -------------------------------------------------------------------
  update(time, delta) {
    if (this.state === 'off') return;
    const w = this.world;

    if (this.state === 'wait') {
      if (w.phase !== 'playing' || !w.youOwner || w.map.tileCount[w.youOwner] === 0) return;
      if (!tutorialEligible(w, this.mode)) { this.state = 'off'; return; }
      this._start();
      return;
    }

    // Maç bitti / elendin / lobiye dönüldü: sessizce kapat
    if (w.phase !== 'playing' || w.eliminated) { this.finish(); return; }

    if (this.state === 'card') { this._tickCard(delta); return; }
    if (this.state === 'brief') { this._tickBrief(delta); return; }
    if (this.state === 'victory') { this._tickVictory(delta); return; }

    if (this.hud.w !== this._lw || this.hud.h !== this._lh) this._relayout();

    this._scanAcc += delta;
    if (this._scanAcc >= SCAN_MS) {
      this._scanAcc = 0;
      this._refreshTarget();
      if (this.state === 'card') return; // görev taranırken bitiş kartına geçildi
    }

    if (this.state === 'celebrate' && time >= this._nextAt) {
      this._advance();
      if (this.state === 'victory' || this.state === 'card') return;
    }
    this._applyLock();
    this._draw(time);
  }

  _start() {
    this._rewardable = this.world.profile ? this.world.profile.hasCompletedTutorial !== true : true;
    this._build();
    const offCombat = this.world.on('combat', (e) => this._onCombat(e));
    this._unsub = () => { offCombat(); };
    this._enterBrief();
  }

  /** Rehberi kapatır ve tüm nesneleri siler. */
  finish() {
    if (this.state === 'off') return;
    this.state = 'off';
    this._releaseLock();
    if (this.card) { this.card.close(); this.card = null; }
    if (this._unsub) { this._unsub(); this._unsub = null; }
    for (const o of this.objs) {
      if (o.input) o.disableInteractive();
      if (o.clear) o.clear();
      o.setVisible(false);
    }
    this.objs = [];
  }

  destroy() { this.finish(); }

  // -------------------------------------------------------------------
  // ARAYÜZ NESNELERİ
  // -------------------------------------------------------------------
  _own(o) { return o; }

  _build() {
    const h = this.hud;
    const before = h.objs.size; // bu noktadan sonra HUD'a eklenen her nesne rehbere aittir
    this.box = this._own(h._rect(240, 90, THEME.panel, 0.94, DEPTH, null));
    this.box.setStrokeStyle(1, THEME.line, 1);
    this.accent = this._own(h._rect(4, 90, PAL.info, 1, DEPTH + 1, null));
    this.tag = this._own(h._text(`GÖREV 1/${TOTAL}`, SZ.tag, PAL_CSS.info, true, DEPTH + 1));
    this.title = this._own(h._text('', SZ.title, THEME_CSS.text, true, DEPTH + 1));
    this.body = this._own(h._text('', SZ.body, THEME_CSS.textSoft, false, DEPTH + 1));
    // Revizyon 89: 11 adım için ilerleme ÇUBUĞU (kutunun üst kenarında ince, mat şerit; noktalar 11 adımda sığmıyordu)
    this.barBg = this._own(h._rect(10, 4, THEME.text, 0.25, DEPTH + 1, null));
    this.barFg = this._own(h._rect(1, 4, PAL.info, 1, DEPTH + 2, null));
    this.showBtn = h._button('GÖSTER', 92, BTN_H, () => this._showTarget(), { size: SZ.btn, depth: DEPTH + 1 });
    // Revizyon B2a: ATLA (onaylı; ödül kaybolur). Görsel 92x30, dokunma alanı hitPadFor ile 92x48
    this.skipBtn = h._button('ATLA', 92, BTN_H, () => this._askSkip(), { size: SZ.btn, depth: DEPTH + 1, fill: THEME.btn, name: 'tut-skip' });
    this.g = this._own(h._reg(this.scene.add.graphics(), DEPTH - 1)); // 3B: yalnızca ince çerçeve çizilir (ok YOK)
    // 3B: kısa metin balonu
    this.bBg = this._own(h._rect(120, 24, THEME.panel, 0.96, 96, null));
    this.bBg.setStrokeStyle(1, THEME.line, 1);
    this.bTxt = this._own(h._text('', 12, THEME_CSS.text, true, 97));
    // 1A: brifing
    this.brDim = this._own(h._rect(10, 10, THEME.shadow, 0.72, 97, null));
    this.brPanel = this._own(h._rect(320, 240, THEME.panel, 1, 98, null));
    this.brPanel.setStrokeStyle(1, THEME.line, 1);
    this.brTitle = this._own(h._text(BRIEFING.title, 17, PAL_CSS.gold, true, 99));
    this.brLead = this._own(h._text(BRIEFING.lead, 14, THEME_CSS.text, false, 99));
    this.brItems = this._own(h._text(BRIEFING.items.join('\n'), 15, THEME_CSS.text, true, 99));
    this.brFoot = this._own(h._text(BRIEFING.foot, 13, THEME_CSS.textSoft, false, 99));
    this.brBar = this._own(h._rect(10, 4, PAL.info, 1, 99, null));
    // 10A: FETHEDİLDİ
    this.vBg = this._own(h._rect(280, 70, THEME.panel, 0.97, 98, null));
    this.vBg.setStrokeStyle(2, PAL.ok, 1);
    this.vTxt = this._own(h._text('FETHEDİLDİ', 28, PAL_CSS.ok, true, 99));
    this.vSub = this._own(h._text('Zayıf rakip karosu ele geçirildi.', 12, THEME_CSS.textSoft, false, 99));
    this.objs = [...h.objs].slice(before);
    this._boxShown(false);
    this._bubbleShown(false);
    this._brShown(false);
    this._vicShow(false);
    this.showBtn.setVisible(false);
    this.skipBtn.setVisible(false);
  }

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
    const y = Math.max(TOP_H + 6, h.mapBottom() - bh - 24);
    this.box.setPosition(x, y);
    h._resizeRect(this.box, bw, bh);
    this.accent.setPosition(x, y);
    h._resizeRect(this.accent, 4, bh);
    this.tag.setPosition(x + 14, y + 7);
    this.title.setPosition(x + 14, y + 22);
    this.body.setPosition(x + 14, y + 22 + this.title.height + 4);
    this.barBg.setPosition(x, y);
    h._resizeRect(this.barBg, bw, 4);
    this.barFg.setPosition(x, y);
    this._barW = bw;
    this._syncBar();
    this.showBtn.setPos(x + 14, y + bh - BTN_H - 8);
    this.skipBtn.setPos(x + 14 + 92 + 8, y + bh - BTN_H - 8);
    this._layoutBrief();
    this._layoutVictory();
  }

  _setBox(tag, title, body, color = PAL.info) {
    this.tag.setText(tag);
    this.tag.setColor(PAL_CSS.info);
    this.title.setText(title);
    this.title.setColor(THEME_CSS.text);
    this.body.setText(body);
    this.accent.setFillStyle(color, 1);
    this._lw = -1;
  }

  /** İlerleme çubuğu: biten görev sayısı / 11 (GÖREV TAMAM gösterilirken o görev de sayılır). */
  _syncBar() {
    if (!this.barFg || !this._barW) return;
    const done = this.step + (this.state === 'celebrate' ? 1 : 0);
    this.hud._resizeRect(this.barFg, Math.max(1, Math.round(this._barW * Math.min(1, done / TOTAL))), 4);
    this.barFg.setFillStyle(this.state === 'celebrate' ? PAL.ok : PAL.info, 1);
  }

  _setText(step) {
    const s = STEPS[step];
    this._setBox(`GÖREV ${step + 1}/${TOTAL}`, s.title, this._far && s.bodyFar ? s.bodyFar : s.body, PAL.ok);
  }

  /** Görev kutusunu göster / gizle; yalnızca durum değişince dokunulur. */
  _boxShown(v) {
    if (this._boxVisible === v) return;
    this._boxVisible = v;
    [this.box, this.accent, this.tag, this.title, this.body, this.barBg, this.barFg].forEach((o) => o.setVisible(v));
    if (this.skipBtn) this.skipBtn.setVisible(v && this._rewardable !== false); // tekrar eğitiminde (ödül zaten yok) ATLA gösterilmez
  }

  _bubbleShown(v) {
    if (this._bubbleVisible === v) return;
    this._bubbleVisible = v;
    this.bBg.setVisible(v);
    this.bTxt.setVisible(v);
  }

  // -------------------------------------------------------------------
  // 1A: KOMUTAN BRİFİNGİ (5 sn)
  // -------------------------------------------------------------------
  _enterBrief() {
    this.state = 'brief';
    this._briefLeft = BRIEF_MS;
    this._lockAll();
    this._relayout();
    this._brShown(true);
    this._boxShown(false);
    if (!this._brTap) {
      this._brTap = true;
      this.brDim.setInteractive();
      this.brPanel.setInteractive();
      const go = () => { if (this.state === 'brief' && !this.cardOpen) this._beginRun(); };
      this.brDim.on('pointerdown', go);
      this.brPanel.on('pointerdown', go);
    }
  }

  _brShown(v) {
    [this.brDim, this.brPanel, this.brTitle, this.brLead, this.brItems, this.brFoot, this.brBar].forEach((o) => o.setVisible(v));
    if (!v) { if (this.brDim.input) this.brDim.disableInteractive(); if (this.brPanel.input) this.brPanel.disableInteractive(); this._brTap = false; }
  }

  _layoutBrief() {
    const h = this.hud;
    const W = h.w;
    const H = h.h;
    const pw = Math.min(340, W - 24);
    const ph = Math.min(H - 16, 246);
    const px = Math.round((W - pw) / 2);
    const py = Math.round(Math.max(8, (H - ph) / 2));
    h._resizeRect(this.brDim, W, H);
    this.brDim.setPosition(0, 0);
    this.brPanel.setPosition(px, py);
    h._resizeRect(this.brPanel, pw, ph);
    this.brTitle.setPosition(px + 18, py + 14);
    this.brLead.setPosition(px + 18, py + 46);
    this.brItems.setPosition(px + 28, py + 74);
    this.brFoot.setPosition(px + 18, py + ph - 38);
    this.brBar.setPosition(px, py + ph - 4);
    this._brBarW = pw;
    h._resizeRect(this.brBar, Math.max(1, Math.round(pw * (this._briefLeft / BRIEF_MS))), 4);
  }

  _tickBrief(delta) {
    if (this.hud.w !== this._lw || this.hud.h !== this._lh) this._relayout();
    if (this.cardOpen) return; // kart açıkken süre durur
    this._briefLeft -= delta;
    if (this._briefLeft <= 0) { this._beginRun(); return; }
    this.hud._resizeRect(this.brBar, Math.max(1, Math.round((this._brBarW || 0) * (this._briefLeft / BRIEF_MS))), 4);
  }

  _beginRun() {
    this._brShown(false);
    this._enter(0);
  }

  // -------------------------------------------------------------------
  // KİLİT (2A): her adımda yalnızca hedef düğme açık
  // -------------------------------------------------------------------
  _lockAll() { this.hud.tutLock = new Set(); this.hud.buildLock = null; this._dimLocked(); }

  _applyLock() {
    const s = this.state === 'brief' ? null : STEPS[this.step];
    const allow = s && this.state !== 'victory' ? s.allow : [];
    this.hud.tutLock = new Set(allow);
    this.hud.buildLock = s && s.building && this.state === 'run' ? { allow: s.building, stackOnly: !!s.stackOnly } : null; // stackOnly: hayalet yalnızca mevcut binanın üstünde geçerli (Revizyon 89)
    this._dimLocked();
  }

  /** Kilitli düğmeleri soluklaştırır (açık olanlara dokunulmaz: HUD kendi durumunu yönetir). */
  _dimLocked() {
    const lock = this.hud.tutLock;
    if (!lock || typeof this.hud.tutControls !== 'function') return;
    for (const [name, b] of this.hud.tutControls()) {
      if (!b || !b.bg) continue;
      if (!lock.has(name)) { b.bg.setAlpha(0.35); b.txt.setAlpha(0.5); }
    }
  }

  _releaseLock() {
    const h = this.hud;
    h.tutLock = null;
    h.buildLock = null;
    if (typeof h.tutControls !== 'function') return;
    for (const [, b] of h.tutControls()) if (b && b.setEnabled) b.setEnabled(b.enabled);
  }

  // -------------------------------------------------------------------
  // ADIMLAR
  // -------------------------------------------------------------------
  _enter(step) {
    this.step = step;
    this.state = 'run';
    this._far = false;
    this._baseTiles = this.world.map.tileCount[this.world.youOwner];
    this._scan = null;
    this._scanAcc = SCAN_MS;
    this._glided = -1;
    this._setText(step);
    this._boxShown(true);
    this.showBtn.setVisible(true);
    this._relayout();
    this._refreshTarget();
  }

  /** "GÖREV TAMAM" gösterildikten sonra sıradaki aşama. */
  _advance() {
    if (this.step + 1 < TOTAL) this._enter(this.step + 1);
    else this._enterVictory();
  }

  _complete(label, customMsg) {
    if (this.state !== 'run') return;
    this.state = 'celebrate';
    this._nextAt = this.scene.time.now + NEXT_DELAY_MS;
    this.tag.setText('GÖREV TAMAM');
    this.tag.setColor(PAL_CSS.ok);
    this.title.setText(label);
    this.title.setColor(PAL_CSS.ok);
    this.body.setText(customMsg || (this.step + 1 >= TOTAL ? 'Saldırı başladı. Zayıf rakip karosu fethedilmeli.' : 'GÖREV TAMAM. Sıradaki göreve geçiliyor…'));
    if (this.learned.indexOf(STEPS[this.step].name) < 0) this.learned.push(STEPS[this.step].name);
    if (this.step + 1 >= TOTAL) this._atkBase = this.world.map.tileCount[this.world.youOwner];
    this._scan = null;
    this._lw = -1;
    this._relayout();
    this._syncBar();
    if (this.hud.audio) this.hud.audio.play('click');
  }

  _onCombat(e) {
    const me = this.world.youOwner;
    if (this.state === 'victory') {
      if (e.type === 'attack:end' && e.attacker === me && e.target !== OWNER.NONE) this._attackEnded = true;
      return;
    }
    if (this.state !== 'run') return;
    if (e.type !== 'attack:start' && e.type !== 'attack:reinforced') return;
    if (e.attacker !== me) return;
    const id = STEPS[this.step].id;
    if (id === 'expand' && e.target === OWNER.NONE) this._complete(STEPS[this.step].done);
    else if (id === 'attack' && e.target !== OWNER.NONE) this._complete(ATTACK.done);
  }

  // -------------------------------------------------------------------
  // 10A: İLK ZAFER
  // -------------------------------------------------------------------
  _enterVictory() {
    this.state = 'victory';
    this._scan = null;
    this._vicLeft = VICTORY_WAIT_MS;
    this._vicShown = false;
    this._vicBannerLeft = 0;
    this._boxShown(false);
    this._bubbleShown(false);
    this.showBtn.setVisible(false);
    this.g.clear();
    this._releaseLock(); // zafer anında oyuncu serbest
    this.hud.tutLock = null;
  }

  _tickVictory(delta) {
    if (this.cardOpen) return;
    if (this._vicShown) {
      this._vicBannerLeft -= delta;
      if (this._vicBannerLeft <= 0) { this._vicShow(false); this._showEndCard(); }
      return;
    }
    this._vicLeft -= delta;
    const w = this.world;
    const gained = w.map.tileCount[w.youOwner] >= this._atkBase + 1;
    if (gained || this._attackEnded) {
      this._showVictory();
    } else if (this._vicLeft <= 0) {
      this._showEndCard(); // fetih beklenenden uzun sürdü: oyuncuyu bekletme
    }
  }

  /** Net "FETHEDİLDİ" geri bildirimi. */
  _showVictory() {
    this._vicShown = true;
    this._vicBannerLeft = VICTORY_SHOW_MS;
    if (this.learned.indexOf('Fetih') < 0) this.learned.push('Fetih');
    this._layoutVictory();
    this._vicShow(true);
    if (this.hud.audio) this.hud.audio.play('click');
  }

  _vicShow(v) {
    [this.vBg, this.vTxt, this.vSub].forEach((o) => o.setVisible(v));
  }

  _layoutVictory() {
    const h = this.hud;
    const bw = Math.min(300, h.w - 24);
    const bh = 76;
    const x = Math.round((h.w - bw) / 2);
    const y = Math.round(Math.max(TOP_H + 12, (h.mapTop() + h.mapBottom()) / 2 - bh / 2));
    this.vBg.setPosition(x, y);
    h._resizeRect(this.vBg, bw, bh);
    this.vTxt.setPosition(x + 18, y + 10);
    this.vSub.setPosition(x + 18, y + 12 + this.vTxt.height + 4);
  }

  _ensureModals() {
    if (!this.card) this.card = new ModalHost(this.scene, { audio: this.hud.audio, depth: 100 });
    if (!this.modals) this.modals = new TutorialModals(this.scene, this.card, { audio: this.hud.audio });
  }

  _rewardText() {
    return `+${TUTORIAL.rewardTokens} Jeton, +${TUTORIAL.rewardXp} XP`;
  }

  // -------------------------------------------------------------------
  // 4A + B + 5B: BİTİŞ KARTI (otomatik geçiş YOK)
  // -------------------------------------------------------------------
  _showEndCard() {
    if (this.state === 'off' || this.state === 'card') return;
    this.state = 'card';
    this.world.markTutorialDone();
    this._releaseLock();
    this._hideAll();
    this._brShown(false);
    this._vicShow(false);
    this._cardAge = 0;
    this._ensureModals();
    this.modals.endCard({
      title: 'EĞİTİM TAMAM',
      body: this._cardBody(),
      onPlay: () => this._cardPlay(),
      onMenu: () => this._cardMenu(),
      onRepeat: () => this._cardRepeat(),
    });
  }

  _cardBody() {
    const did = this.learned.length > 0 ? `Yaparak öğrenilenler: ${this.learned.join(', ')}.\n\n` : '';
    let reward;
    if (!this._rewardable) reward = 'Tekrar eğitimi ödül vermez.';
    else {
      const r = this.world.tutorialReward;
      reward = r ? `Ödül: +${r.tokens} Jeton, +${r.xp} XP` : `Ödül: ${this._rewardText()}`;
    }
    return `${did}${reward}\n\nHazır olunca gerçek rakiplerle oynanabilir. Gerçek maçta botlar ilk dakikalarda sakin kalır, sonra saldırır.`;
  }

  /** 5B: kart açıkken süre sayılır; 60 sn sonra GERÇEK MAÇA GİR hafifçe nabız atar. Hiçbir şey kendiliğinden kapanmaz. */
  _tickCard(delta) {
    if (!this.card || !this.card.isOpen) return;
    this._cardAge += delta;
    const st = this.card.state;
    if (st && st.kind === 'tutorialEnd' && !st.nudged && this._cardAge >= TUTORIAL.nudgeSeconds * 1000) st.nudge();
  }

  _cardPlay() {
    this.finish();
    this.scene.rejoinLobby();
  }

  _cardMenu() {
    this.finish();
    this.scene.returnToMenu();
  }

  /** ATLA: onay penceresi. Ödülün kaybolacağı açıkça yazılır; onaylanmadan hiçbir şey gönderilmez. */
  _askSkip() {
    if (this.state !== 'run' && this.state !== 'celebrate') return;
    if (this._skipping || (this.card && this.card.isOpen)) return;
    this._ensureModals();
    this.card.confirm({
      title: 'EĞİTİMİ ATLA',
      body: `Eğitim atlanırsa ödül verilmez (${this._rewardText()}) ve eğitim yeniden açılmaz.`,
      yesLabel: 'ATLA',
      noLabel: 'VAZGEÇ',
      danger: true,
      onYes: () => { this._doSkip(); },
    });
  }

  /** Sunucu bayrağı kapatır (ödül YOK); sonra eğitim odasından ana menüye dönülür. Hata olursa eğitim sürer. */
  async _doSkip() {
    if (this._skipping) return;
    this._skipping = true;
    let res = null;
    try { res = await this.world.skipTutorial(); } catch (e) { res = null; }
    this._skipping = false;
    if (this.state === 'off') return;
    if (res && (res.ok || res.reason === 'already_done')) {
      this.finish();
      this.scene.returnToMenu();
      return;
    }
    this.hud._toast('Eğitim atlanamadı. Tekrar denenebilir.', 'warn');
  }

  /** Eğitimi Tekrarla: yeni eğitim odası (ödül ve XP yok). */
  _cardRepeat() {
    this.finish();
    if (this.scene.cancelBombTargeting) this.scene.cancelBombTargeting();
    if (this.scene.cancelBuildDrag) this.scene.cancelBuildDrag();
    this.world.replayTutorial();
  }

  _hideAll() {
    this._scan = null;
    if (this.g) this.g.clear();
    this._boxShown(false);
    this._bubbleShown(false);
    if (this.showBtn) this.showBtn.setVisible(false);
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
  _scanBorders(c, goal = null) {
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
    const goalX = goal ? goal.x : far >= 0 ? far % MAP_WIDTH : c.x;
    const goalY = goal ? goal.y : far >= 0 ? (far / MAP_WIDTH) | 0 : c.y;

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

  /** Verilen binanın en yakın BİTMİŞ yığınının kök karosu (yoksa -1): "üst üste kur" adımının hedefi. */
  _findStackRoot(c, id) {
    const map = this.world.map;
    let best = -1;
    let bestD = Infinity;
    for (const r of map.getOwnedBuildingTiles(this.world.youOwner, id)) {
      if (!map.isBuilt(r)) continue;
      const dx = map.buildingCenterX(r) - c.x;
      const dy = map.buildingCenterY(r) - c.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = r; }
    }
    return best;
  }

  /** Liman için: bana ya da sahipsiz olan, merkeze en yakın KIYI kara karosu (yoksa null). Kıyıya sahip olunmadan Liman kurulamaz. */
  _coastGoal(c) {
    const w = this.world;
    const map = w.map;
    const me = w.youOwner;
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < MAP_SIZE; i++) {
      if (!map.coastal[i] || map.terrain[i] === TERRAIN.WATER) continue;
      const o = map.owner[i];
      if (o !== OWNER.NONE && o !== me) continue;
      const x = i % MAP_WIDTH;
      const y = (i / MAP_WIDTH) | 0;
      const d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best < 0 ? null : { x: best % MAP_WIDTH, y: (best / MAP_WIDTH) | 0 };
  }

  /** Bu adımın bina kartı için bekleyen iskele kalan süresi (sn). */
  _pendingLeftSec(id) {
    const w = this.world;
    let left = 0;
    for (const rec of w.constructions.values()) {
      if (rec.owner === w.youOwner && rec.building === id) {
        const info = w.buildingCardInfo(rec.root);
        if (info && info.leftSec > left) left = info.leftSec;
      }
    }
    return left;
  }

  _refreshTarget() {
    if (this.state !== 'run') return;
    const w = this.world;
    const c = w.getOwnCentroid();
    if (!c) return;
    const cc = { x: c.x - 0.5, y: c.y - 0.5 };
    const s = this.step;
    const st = STEPS[s];

    if (st.id === 'ship') { this._refreshShip(); return; }
    if (st.building) { this._refreshBuild(st, cc); return; }

    const b = this._scanBorders(cc);
    if (st.id === 'expand') {
      this._scan = { kind: 'expand', tile: b.expand };
      if (b.expand < 0) { this._complete('GENİŞLEME TAMAM'); return; } // genişleyecek boş yer kalmadıysa geç
      if (w.map.tileCount[w.youOwner] >= this._baseTiles + 4) this._complete(st.done);
      return;
    }

    if (st.id === 'bomb') { this._refreshBomb(b); return; }

    // attack: saldırı
    if (b.far < 0 && b.enemy < 0) {
      // Karadan ulaşılabilir rakip yok (ayrı ada): saldırı görevi atlanır, doğrudan bitiş kartı
      this._scan = null;
      this._showEndCard();
      return;
    }
    const near = b.enemy >= 0;
    if (near === this._far) {
      this._far = !near;
      this.body.setText(near ? ATTACK.body : ATTACK.bodyFar);
      this._lw = -1;
    }
    this._scan = near ? { kind: 'enemy', tile: b.enemy } : { kind: 'expand', tile: b.expand, toward: b.far };
  }

  /** Bina adımları (Fabrika, Şehir, Üst üste, Karakol, Liman, SAM, Silo). */
  _refreshBuild(st, cc) {
    const w = this.world;
    const id = st.building;
    const name = buildName(id);
    const stack = !!st.stackOnly;
    const need = stack ? 2 : 1;
    // Adım yalnızca bina TAMAMEN bittiğinde tamamlanır (iskele aşaması sayılmaz; sunucu da build:done ile böyle sayar)
    if (w.map.countBuilt(w.youOwner, id) >= need) {
      this._scan = null;
      this._complete(st.done);
      return;
    }
    if (w.map.countBuildings(w.youOwner, id) >= need) {
      // İskele dikildi: yeni yer gösterme, kalan süreyi söyle
      this._scan = null;
      const left = this._pendingLeftSec(id);
      const wait = left > 0 ? `${name} inşa ediliyor: ${left} sn. Bitince görev tamamlanır.` : `${name} inşa ediliyor. Bitince görev tamamlanır.`;
      if (this.body.text !== wait) { this.body.setText(wait); this._lw = -1; }
      return;
    }
    const price = w.buildingCostNow(id);
    const poor = w.stats.gold < price;
    let root;
    if (stack) {
      root = this._findStackRoot(cc, id); // ilk Fabrikanın kök karosu: ikinci Fabrika bunun ÜSTÜNE kurulur
    } else {
      root = this._findBuildSpot(cc, id);
      if (root < 0 && id === 'PORT') { this._scanCoast(cc, st); return; }
    }
    if (this._far) { this._far = false; this._lw = -1; } // kıyıya genişleme metninden çık
    this._scan = { kind: 'build', building: id, tile: root, size: BUILDINGS[id].size, card: true, poor, stack };
    this._syncBuildText();
  }

  /** Liman: sahip olunan kıyı yoksa kıyıya doğru genişlemek gerekir (genişleme hedefi gösterilir). */
  _scanCoast(cc, st) {
    const goal = this._coastGoal(cc);
    const b = this._scanBorders(cc, goal);
    this._far = true;
    if (this.body.text !== st.bodyFar) { this.body.setText(st.bodyFar); this._lw = -1; }
    this._scan = { kind: 'expand', tile: b.expand, toward: -1, label: 'Kıyıya doğru' };
  }

  /** Savaş Gemisi: boş bitmiş limanın yanındaki deniz karosu önerilir; gemi kabul edilince adım biter. */
  _refreshShip() {
    const w = this.world;
    const st = STEPS[this.step];
    if (w.warships.some((x) => x.owner === w.youOwner)) { this._scan = null; this._complete(st.done); return; }
    const state = w.warshipBuildState();
    if (!state.ok) {
      this._scan = null;
      const msg = state.reason === 'no_port' ? 'Savaş Gemisi için bitmiş bir Liman gerekir.' : 'Savaş Gemisi için boş bir Liman gerekir.';
      if (this.body.text !== msg) { this.body.setText(msg); this._lw = -1; }
      return;
    }
    const tile = w.warshipSuggestTile();
    this._scan = { kind: 'build', building: 'WARSHIP', tile, size: 1, card: true, poor: w.stats.gold < (state.cost || TRADE_CONFIG.warship.goldCost) };
    this._syncBuildText();
  }

  /** Bomba adımı: hedef rakip karosu (yoksa sahipsiz kara); BOMBA AT, Napalm, hedef, ATEŞLE. */
  _refreshBomb(b) {
    const w = this.world;
    if ((w.tutorial && w.tutorial.done && w.tutorial.done.bomb === true) || w.bombsInFlight() > 0 || w.bombCooldownLeftMs() > 0) {
      this._scan = null;
      this._complete(STEPS[this.step].done);
      return;
    }
    const tile = b.enemy >= 0 ? b.enemy : b.far >= 0 ? b.far : b.expand;
    this._scan = { kind: 'bomb', tile };
    this._syncBombText();
  }

  /** İnşa adımının aşamasına göre kısa yönerge (her karede ucuz kontrol; metin değişmedikçe yazılmaz). */
  _syncBuildText() {
    const t = this._scan;
    if (!t || t.kind !== 'build' || this.state !== 'run') return;
    const name = buildName(t.building);
    const ph = this._buildPhase();
    let body;
    if (t.poor && ph !== 'place') body = `Altın birikmesi beklenmeli; yeterli olunca İNŞA menüsünde ${name} kartı yeşil yanar.`;
    else if (ph === 'menu') body = `${name} kartına dokun.`;
    else if (ph === 'place') body = t.stack ? 'Mevcut Fabrikanın üstüne dokun (yığın sayısı artar), sonra İNŞA ET\'e bas.' : t.building === 'WARSHIP' ? 'Parlak çerçevedeki denize dokun, sonra İNŞA ET\'e bas.' : 'Parlak çerçeveli alana dokun, sonra İNŞA ET\'e bas.';
    else body = STEPS[this.step].body;
    if (this.body.text !== body) { this.body.setText(body); this._lw = -1; }
  }

  /** Bomba adımı yönergesi: düğme, menü, hedef, ateş aşamasına göre. */
  _syncBombText() {
    const t = this._scan;
    if (!t || t.kind !== 'bomb' || this.state !== 'run') return;
    const ph = this._bombPhase();
    const body = ph === 'menu' ? 'NAPALM kartında ALTIN düğmesine bas.'
      : ph === 'target' ? 'Parlak çerçevedeki hedef karoya dokun.'
      : ph === 'fire' ? 'Hedef kilitlendi. ATEŞLE\'ye bas.'
      : STEPS[this.step].body;
    if (this.body.text !== body) { this.body.setText(body); this._lw = -1; }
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

  /** Bomba adımının aşaması: 'button' (BOMBA AT), 'menu' (Napalm seç), 'target' (karo seç), 'fire' (ATEŞLE). */
  _bombPhase() {
    const t = this._scan;
    if (!t || t.kind !== 'bomb') return null;
    const tg = this.scene.bombTargeting;
    if (tg) return tg.tile !== null && tg.locked && tg.valid ? 'fire' : 'target';
    if (this.hud.bombMenuOpen) return 'menu';
    return 'button';
  }

  _showTarget() {
    const t = this._scan;
    if (!t) return;
    let tile = t.tile;
    if (t.kind === 'expand' && t.toward >= 0) tile = t.toward;
    if (tile >= 0 && this.scene.glideToTile) this.scene.glideToTile(tile);
  }


  // -------------------------------------------------------------------
  // 3B: ÇİZİM - OK YOK. Hedefin etrafında ince, mat, durağan çerçeve + kısa metin balonu
  // -------------------------------------------------------------------
  /** Karo hedefinin ekran çerçevesi (harita görünümü dışındaysa null). */
  _tileFrame(t, label) {
    if (!t || t.tile < 0) return null;
    const h = this.hud;
    const size = t.size || 1;
    const tx = (t.tile % MAP_WIDTH) + size / 2;
    const ty = ((t.tile / MAP_WIDTH) | 0) + size / 2;
    const p = this.scene.worldToScreen(tx * TILE, ty * TILE);
    const half = Math.max(12, (size * TILE * this.scene.zoom) / 2) + 3;
    const top = h.mapTop();
    const bottom = h.mapBottom();
    if (!(p.x > 8 && p.x < h.w - 8 && p.y > top && p.y < bottom)) return null;
    return { x: p.x - half, y: p.y - half, w: half * 2, h: half * 2, text: label };
  }

  /** Düğme / kart dikdörtgeninden çerçeve. */
  _rectFrame(r, label, pad = 1) {
    return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2, text: label };
  }

  _draw(time) {
    const g = this.g;
    g.clear();
    const t = this._scan;
    const h = this.hud;
    const hidden = this.cardOpen || h.menuOpen || h.leaveOpen || h.guideOpen;
    const showable = !!t && this.state === 'run' && !hidden;
    const phase = showable ? this._buildPhase() : null;
    const bphase = showable ? this._bombPhase() : null;
    this.showBtn.setVisible(showable && t.kind !== 'build' && this._boxVisible !== false);
    // İNŞA menüsü açıkken çizim karartmanın ÜSTÜNDE olmalı; yer seçerken görev kutusu gizlenir (İNŞA ET / İPTAL'in üstüne binmesin)
    g.setDepth(phase === 'menu' || bphase === 'menu' ? 95 : DEPTH - 1);
    const boxOn = !hidden && (this.state === 'run' || this.state === 'celebrate') && phase !== 'place';
    this._boxShown(boxOn);
    if (phase) this._syncBuildText();
    if (bphase) this._syncBombText();
    if (!showable) { this._bubbleShown(false); return; }

    let fr = null;
    const step = STEPS[this.step];
    if (t.kind === 'build') {
      if (phase === 'button') {
        if (h.buildBtn.bg.visible) fr = this._rectFrame(h.buildBtn.hitRect(), 'İNŞA');
      } else if (phase === 'menu') {
        const card = h.bmCards.find((c) => c.id === t.building);
        if (card && card.bg.visible) fr = { x: card.bg.x - 1, y: card.bg.y - 1, w: card.w + 2, h: card.bg.height + 2, text: step.bubble };
      } else if (phase === 'place') {
        if (h.plConfirm.bg.visible && h.plConfirm.enabled) fr = this._rectFrame(h.plConfirm.hitRect(), 'İNŞA ET');
        else fr = this._tileFrame(t, step.placeLabel || 'Buraya dokun');
      }
    } else if (t.kind === 'bomb') {
      if (bphase === 'button') {
        if (h.bombToggle.bg.visible) fr = this._rectFrame(h.bombToggle.hitRect(), step.bubble);
      } else if (bphase === 'menu') {
        const row = h.bbRows.find((r) => r.id === 'NAPALM');
        if (row && row.gold && row.gold.bg.visible) fr = this._rectFrame(row.gold.hitRect(), 'NAPALM');
      } else if (bphase === 'fire') {
        if (h.tgFire.bg.visible) fr = this._rectFrame(h.tgFire.hitRect(), 'ATEŞLE');
      } else {
        fr = this._tileFrame(t, 'Hedef');
      }
    } else if (t.kind === 'enemy') {
      fr = this._tileFrame(t, step.bubble);
    } else {
      fr = this._tileFrame(t, t.label || (t.toward >= 0 ? 'Rakibe doğru' : step.bubble));
    }

    // Hedef ekran dışındaysa kamera bir kez hedefe kayar (ok yok; çerçeve görününce çizilir)
    const tileTarget = (t.kind !== 'build' && t.kind !== 'bomb') || phase === 'place' || bphase === 'target';
    if (!fr && tileTarget && t.tile >= 0 && this._glided !== this.step) { this._glided = this.step; this._showTarget(); }

    if (!fr) { this._bubbleShown(false); return; }
    g.lineStyle(2, PAL.gold, 0.95);
    g.strokeRect(fr.x, fr.y, fr.w, fr.h);
    this._placeBubble(fr);
    void time;
  }

  /** Çerçevenin üstünde (yer yoksa altında) kısa metin balonu. */
  _placeBubble(fr) {
    const h = this.hud;
    this.bTxt.setText(fr.text);
    const bw = Math.round((this.bTxt.width || 80) + 18);
    const bh = Math.round((this.bTxt.height || 16) + 10);
    const x = Math.max(6, Math.min(h.w - bw - 6, Math.round(fr.x + fr.w / 2 - bw / 2)));
    let y = Math.round(fr.y - bh - 6);
    if (y < TOP_H + 4) y = Math.round(fr.y + fr.h + 6);
    this.bBg.setPosition(x, y);
    h._resizeRect(this.bBg, bw, bh);
    this.bTxt.setPosition(x + 9, y + 5);
    this._bubbleShown(true);
  }

}
