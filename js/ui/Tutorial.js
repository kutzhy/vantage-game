// =====================================================================
// VANTAGE: World PvP - js/ui/Tutorial.js
// İlk maç eğitimi (Revizyon 28): saydam görev kutusu + haritada parlayan halka ve oklar.
//
// KURAL: Eğitim yalnızca SUNUCUNUN eğitim odası olarak açtığı maçta çalışır (world.tutorialMatch; MATCH_START'ta
//   `tutorial: true`). Yani hesabın `hasCompletedTutorial` bayrağı false iken oynanan ilk normal maç; botlara karşı,
//   tek insanlı, güvenli bir oda (botlar saldırmaz). Yerel "görüldü" bayrağı YOK: karar sunucudadır.
//
// Dört adım (her biri gerçek oyun eylemiyle tamamlanır; sunucu aynı eylemleri bağımsız doğrular):
//   1) TOPRAĞINI GENİŞLET -> parlayan boş araziye çift dokun
//   2) FABRİKA KUR        -> İNŞA düğmesi -> kart -> haritada parlayan alana dokun -> İNŞA ET (Revizyon 39: yer seçme)
//   3) ŞEHİR KUR          -> aynı şekilde
//   4) RAKİBE SALDIR      -> rakip / kabileye dokun (sınır yoksa önce ona doğru genişle)
// Eğitim HİÇBİR ödül (Jeton vb.) vermez: yalnızca mekanikleri öğretir. Dört adım bitince sunucu `tutorial:complete` ile
// yalnızca hesap bayrağını kapatır; ATLA da aynı bayrağı kapatır.
// =====================================================================
import { OWNER, TERRAIN, MAP_SIZE, MAP_WIDTH } from '../systems/Map.js';
import { BUILDINGS, ECONOMY } from '../config.js';
import { PAL, PAL_CSS } from './Plates.js';
import { THEME, THEME_CSS } from './Theme.js';

const TILE = 8;          // GameScene ile aynı: 1 karo = 8 dünya pikseli
const TOP_H = 54;        // HUD üst çubuk yüksekliği
const SCAN_MS = 500;     // hedef taraması aralığı
const NEXT_DELAY_MS = 1100; // adım bitince bir sonrakine geçmeden önce "TAMAM" gösterilir
const DEPTH = 46;

/** Bu maç sunucunun eğitim odası mı? (karar sunucudadır; yalnızca normal mod) */
export function tutorialEligible(world, mode) {
  return mode === 'casual' && !!world && world.tutorialMatch === true;
}

const STEPS = Object.freeze([
  {
    id: 'expand',
    title: 'TOPRAĞINI GENİŞLET',
    body: 'Parlayan boş araziye ÇİFT dokun. Alttaki sayı düğmesi kaç KARE alacağını seçer; askerlerin orayı ele geçirir, her karo altın kazandırır.',
  },
  {
    id: 'factory',
    building: 'FACTORY',
    title: 'FABRİKA KUR',
    body: 'Sağ alttaki İNŞA düğmesine bas, FABRİKA kartını seç, haritada parlayan alana dokunup İNŞA ET\'e bas. Bitince dakikada +' + Math.round(ECONOMY.buildingIncomePerMinute.FACTORY / 1000) + 'K altın kazandırır.',
  },
  {
    id: 'city',
    building: 'CITY',
    title: 'ŞEHİR KUR',
    body: 'Sağ alttaki İNŞA düğmesine bas, ŞEHİR kartını seç, haritada parlayan alana dokunup İNŞA ET\'e bas. Asker kapasiteni +25K artırır.',
  },
  {
    id: 'attack',
    title: 'RAKİBE SALDIR',
    body: 'Kırmızı halkalı rakibe bir kez dokun, açılan kartta SALDIR\'a bas (ya da ÇİFT dokun). Botlar sana saldırmaz: güvenle dene.',
    bodyFar: 'Rakibe doğru genişlemeye devam et. Sınırların birleşince ona dokunup SALDIR\'a bas!',
  },
]);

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
    this.state = mode === 'casual' ? 'wait' : 'off';
    this.step = 0;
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

  get active() { return this.state === 'run' || this.state === 'celebrate'; }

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

    if (this.hud.w !== this._lw || this.hud.h !== this._lh) this._relayout();

    this._scanAcc += delta;
    if (this._scanAcc >= SCAN_MS) {
      this._scanAcc = 0;
      this._refreshTarget();
    }

    if (this.state === 'celebrate' && time >= this._nextAt) {
      if (this.step + 1 >= STEPS.length) { this.finish(); return; }
      this._enter(this.step + 1);
    }
    this._draw(time);
  }

  _start() {
    this.state = 'run';
    this._build();
    const offCombat = this.world.on('combat', (e) => this._onCombat(e));
    this._unsub = () => { offCombat(); };
    this._enter(0);
  }

  /** Rehberi kapatır ve tüm nesneleri siler (sunucu hesabında bayrak tamamlanınca / ATLA ile ayrıca kapanır). */
  finish() {
    if (this.state === 'off') return;
    this.state = 'off';
    if (this._unsub) { this._unsub(); this._unsub = null; }
    // Silmek yerine gizlenir (cam süsleri sahne olaylarına bağlı); HUD kapanırken hepsi yok edilir.
    for (const o of this.objs) {
      if (o.input) o.disableInteractive();
      if (o.clear) o.clear();
      o.setVisible(false);
    }
    this.objs = [];
  }

  destroy() { this.finish(); }

  // -------------------------------------------------------------------
  // ARAYÜZ
  // -------------------------------------------------------------------
  _own(o) { return o; }

  _build() {
    const h = this.hud;
    const before = h.objs.size; // bu noktadan sonra HUD'a eklenen her nesne (cam süsleri dahil) rehbere aittir
    this.box = this._own(h._rect(240, 90, THEME.panel, 0.62, DEPTH, null)); // görev kutusu yarı saydam kalır: harita görünsün
    this.box.setStrokeStyle(1, THEME.line, 1);
    this.tag = this._own(h._text(`GÖREV 1/${STEPS.length}`, 10, PAL_CSS.info, true, DEPTH + 1));
    this.title = this._own(h._text('', 14, THEME_CSS.text, true, DEPTH + 1));
    this.body = this._own(h._text('', 12, THEME_CSS.textSoft, false, DEPTH + 1));
    this.dots = STEPS.map(() => this._own(h._reg(this.scene.add.rectangle(0, 0, 8, 8, THEME.text, 0.3), DEPTH + 1)));
    this.showBtn = h._button('GÖSTER', 74, 26, () => this._showTarget(), { size: 11, depth: DEPTH + 1 });
    this.skipBtn = h._button('ATLA', 58, 26, () => this._skip(), { size: 11, depth: DEPTH + 1 });
    this.g = this._own(h._reg(this.scene.add.graphics(), DEPTH - 1));
    this.objs = [...h.objs].slice(before);
  }

  _boxWidth() {
    return Math.max(210, Math.min(280, Math.round(this.hud.w * 0.36)));
  }

  _relayout() {
    const h = this.hud;
    this._lw = h.w;
    this._lh = h.h;
    const bw = this._boxWidth();
    this.body.setWordWrapWidth(bw - 20);
    const bh = 8 + 13 + this.title.height + 3 + this.body.height + 8 + 26 + 8;
    const x = 10;
    const y = Math.max(TOP_H + 6, h.mapBottom() - bh - 24); // alttaki bilgi yazıları (taktik / bomba uçuşu, dockTop - 22) boş kalsın
    this.box.setPosition(x, y);
    h._resizeRect(this.box, bw, bh);
    this.tag.setPosition(x + 10, y + 7);
    this.title.setPosition(x + 10, y + 20);
    this.body.setPosition(x + 10, y + 20 + this.title.height + 3);
    this.dots.forEach((d, i) => d.setPosition(x + bw - 14 - (STEPS.length - 1 - i) * 12, y + 13));
    this.showBtn.setPos(x + 10, y + bh - 34);
    this.skipBtn.setPos(x + bw - 68, y + bh - 34);
  }

  _setText(step) {
    const s = STEPS[step];
    this.tag.setText(`GÖREV ${step + 1}/${STEPS.length}`);
    this.tag.setColor(PAL_CSS.info);
    this.title.setText(s.title);
    this.title.setColor(THEME_CSS.text);
    this.body.setText(this._far && s.bodyFar ? s.bodyFar : s.body);
    this.dots.forEach((d, i) => d.setFillStyle(i <= step ? PAL.info : THEME.text, i <= step ? 1 : 0.3));
    this._lw = -1; // yeniden hizala
  }

  _enter(step) {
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

  _complete(label) {
    if (this.state !== 'run') return;
    this.state = 'celebrate';
    this._nextAt = this.scene.time.now + NEXT_DELAY_MS;
    this.tag.setText('GÖREV TAMAM');
    this.tag.setColor(PAL_CSS.ok);
    this.title.setText(label);
    this.title.setColor(PAL_CSS.ok);
    this.body.setText(this.step + 1 >= STEPS.length ? this._finalText() : 'Harika! Sıradaki göreve geçiliyor…');
    this.dots[this.step].setFillStyle(PAL.ok, 1);
    this._lw = -1;
    this._relayout();
    if (this.hud.audio) this.hud.audio.play('click');
  }

  // -------------------------------------------------------------------
  // GÖREV TAMAMLAMA (gerçek oyun olayları)
  // -------------------------------------------------------------------
  _onCombat(e) {
    if (this.state !== 'run' || (e.type !== 'attack:start' && e.type !== 'attack:reinforced')) return;
    const me = this.world.youOwner;
    if (e.attacker !== me) return;
    if (this.step === 0 && e.target === OWNER.NONE) this._complete('GENİŞLEME BAŞLADI');
    else if (this.step === 3 && e.target !== OWNER.NONE) this._complete('SALDIRI BAŞLADI');
  }

  _finalText() {
    return 'Eğitim bitti! Bundan sonrası sende, komutan!';
  }

  /** ATLA: sunucuya bildir (bayrak true) ve rehberi kapat. */
  _skip() {
    if (this.world.skipTutorial) this.world.skipTutorial();
    this.finish();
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
    const w = this.world;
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
      // Karadan ulaşılabilir rakip yok (ayrı ada): rehber burada kapanır
      this.finish();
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
    const showable = !!t && this.state === 'run';
    this.showBtn.setVisible(showable && t.kind !== 'build');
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

  /** Görev kutusunu (ve ATLA düğmesini) göster / gizle; yalnızca durum değişince dokunulur. */
  _boxShown(v) {
    if (this._boxVisible === v) return;
    this._boxVisible = v;
    [this.box, this.tag, this.title, this.body, ...this.dots].forEach((o) => o.setVisible(v));
    this.skipBtn.setVisible(v);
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
