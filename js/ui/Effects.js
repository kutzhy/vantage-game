// =====================================================================
// VANTAGE: World PvP - js/ui/Effects.js
// Dünya katmanı görsel efektleri ("juice"):
//   - Fetih TOZU (mat toz kalkması) + sahiplik BOYA YAYILMASI (parlama / flaş yok)
//   - Yüzen metinler (+50 Altın, -100 Asker, ENGELLENDİ ...)
//   - Seçili karo: mat çerçeve + köşe işaretleri
//   - Saldırı OKU: kaynaktan hedefe giden mat çizgi
//   - Sinematik bomba sekansı:
//       füze uçuşu + hedefe uzanan ÇİZGİ İZİ (kavisli, kesik çizgili) +
//       hedefte uyarı halkası -> patlamada şok dalgası halkaları, duman,
//       yanık krater, enkaz -> SAM önlemesinde ayrı "kalkan" efekti
//   - Bomba hedefleme imleci (crosshair + etki yarıçapı)
//   - Ekran sarsıntısı yardımcıları
//
// Tüm nesneler dünya katmanındadır (HUD kamerasında görünmez); boyutlar
// ekranda sabit görünsün diye zoom'a göre ölçeklenir. Sunucu SADECE
// olay gönderir; hiçbir efekt oyun durumunu değiştirmez.
//
// PERFORMANS: eşzamanlı efekt sayıları sınırlıdır (MAX_*). Tüm tween'li
// nesneler _alive kümesinde izlenir ve destroy() ile temizlenir.
// =====================================================================
import Phaser from 'phaser';
import { MAP_WIDTH } from '../systems/Map.js';
import { COMBAT_CONFIG } from '../systems/Combat.js';
import { FONT_FAMILY, fs, THEME, THEME_CSS } from './Theme.js';
import { runtime } from './UiRuntime.js';

const TILE = 8; // GameScene ile aynı: 1 karo = 8 dünya pikseli
const FONT = FONT_FAMILY;

const FLASH_MS = 450;
const WAVE_MS = 700;
const ARROW_MS = 1500;
const ARROW_HEAD_MS = 520;
const MAX_FLASHES = 160;
const MAX_FLOATS = 10;
const MAX_WAVES = 8;
const MAX_ARROWS = 6;
const MAX_SMOKE = 48;
const MAX_CRATERS = 6;
const TRACK_POINTS = 28;

/** Eşzamanlı efekt üst sınırı: kalite tablosundaki fxScale ile ölçeklenir (Düşük ~%35); en az 1. */
const cap = (n) => Math.max(1, Math.round(n * runtime.profile.fxScale));
const trackPoints = () => Math.max(6, Math.min(TRACK_POINTS, runtime.profile.trackPoints));

export const BOMB_STYLE = Object.freeze({
  NAPALM: { core: 0xd98a3a, ring: 0xb5622f, big: false },
  CHEMICAL: { core: 0xb4bf7c, ring: 0x6b7a2a, big: false },
  NUCLEAR: { core: 0xe3d3a0, ring: 0xc28b35, big: true },
  HYDROGEN: { core: 0xe3dfee, ring: 0x8576a0, big: true },
  ORBITAL: { core: 0xf2eefc, ring: 0x6f8fb8, big: true },
});

const tileCenter = (tile) => ({
  x: ((tile % MAP_WIDTH) + 0.5) * TILE,
  y: (Math.floor(tile / MAP_WIDTH) + 0.5) * TILE,
});

export class Effects {
  /**
   * @param {Phaser.Scene} scene
   * @param {(obj:any, depth:number)=>any} addWorld  Nesneyi dünya katmanına koyar
   */
  constructor(scene, addWorld) {
    this.scene = scene;
    this.addWorld = addWorld;
    this.zoom = 1;

    this.gfx = addWorld(scene.add.graphics(), 5);
    this.topGfx = addWorld(scene.add.graphics(), 7); // oklar, füze izleri
    this.flashes = []; // { tile, t0 }
    this.waves = []; // { x, y, color, t0 }
    this.arrows = []; // { a, b, color, t0 }
    this.tracks = new Map(); // bomba id -> { a, b, arc, color, radius, t }
    this.missiles = new Map(); // bomba id -> { head, tween }
    this.floats = 0;
    this.smoke = 0;
    this.craters = 0;
    this.crosshair = null; // { tile, radius, valid, color }
    this.selTile = null;
    this.selSize = 1;
    this._pulse = 0;
    this._lastWave = -1e9;
    this._alive = new Set();
  }

  // -------------------------------------------------------------------
  // YARDIMCI: izlenen, kendiliğinden yok olan nesne
  // -------------------------------------------------------------------
  /** Nesneyi tween'ler, bitince yok eder; destroy()'da kalanlar temizlenir. */
  _tweenOut(obj, cfg, onDone) {
    this._alive.add(obj);
    return this.scene.tweens.add({
      targets: obj,
      ...cfg,
      onComplete: () => {
        this._alive.delete(obj);
        obj.destroy();
        if (onDone) onDone();
      },
    });
  }

  // -------------------------------------------------------------------
  // FETİH IŞILTISI + YAYILMA DALGASI
  // -------------------------------------------------------------------
  /** Fethedilen karolarda kısa parlama. */
  flashTiles(tiles, now) {
    for (const tile of tiles) {
      if (this.flashes.length >= cap(MAX_FLASHES)) break;
      this.flashes.push({ tile, t0: now });
    }
  }

  /** Sahiplik değişen bölgeden yayılan halka (sahibin renginde). */
  wave(tile, color, now) {
    if (now - this._lastWave < 120) return;
    this._lastWave = now;
    if (this.waves.length >= cap(MAX_WAVES)) this.waves.shift();
    const { x, y } = tileCenter(tile);
    this.waves.push({ x, y, color, t0: now });
  }

  // -------------------------------------------------------------------
  // YÜZEN METİN
  // -------------------------------------------------------------------
  floatText(tile, str, color = THEME_CSS.goldSoft) {
    if (this.floats >= cap(MAX_FLOATS)) return;
    const { x, y } = tileCenter(tile);
    const s = Math.min(3, 1 / Math.max(this.zoom, 0.01));
    const txt = this.addWorld(
      this.scene.add.text(x, y, str, {
        fontFamily: FONT,
        fontSize: `${fs(15)}px`,
        fontStyle: '700',
        color,
        stroke: THEME_CSS.shadow,
        strokeThickness: 3,
        resolution: 2,
      }),
      9
    );
    txt.setOrigin(0.5).setScale(s);
    this.floats++;
    this._tweenOut(
      txt,
      { y: y - 34 * s, alpha: 0, scale: s * 1.15, duration: 1100, ease: 'Cubic.easeOut' },
      () => { this.floats--; }
    );
  }

  // -------------------------------------------------------------------
  // SEÇİLİ KARO + SALDIRI OKU
  // -------------------------------------------------------------------
  /** Seçili karo (null = yok). Çerçeve her karede nabız gibi çizilir. */
  setSelection(tile, size = 1) {
    this.selTile = tile === undefined ? null : tile;
    this.selSize = size >= 1 ? size : 1; // çok karolu bina seçiliyse çerçeve tüm alanı sarar
  }

  /**
   * Saldırı başladı: kaynak karodan hedef karoya akan enerji oku.
   * @param {number} fromTile  saldıranın hedefe en yakın karosu
   * @param {number} toTile    hedefteki karo
   * @param {number} color     0xRRGGBB
   */
  attackArrow(fromTile, toTile, color, now, accent = null, hostile = false) {
    if (fromTile === null || toTile === null || fromTile === undefined || toTile === undefined) return;
    if (this.arrows.length >= cap(MAX_ARROWS)) this.arrows.shift();
    this.arrows.push({ a: tileCenter(fromTile), b: tileCenter(toTile), color, accent, hostile, t0: now });
  }

  // -------------------------------------------------------------------
  // FÜZE UÇUŞU + ÇİZGİ İZİ
  // -------------------------------------------------------------------
  /** bomb:launch olayı: silodan hedefe kavisli uçuş, iz çizgisi ve hedef uyarısı. */
  missile(e, skin = null) {
    const base = BOMB_STYLE[e.bomb] || BOMB_STYLE.NAPALM;
    // Bomba efekti kozmetiği yalnızca füzenin GÖVDESİ ve İZİ rengini değiştirir;
    // hedef çizgisi / tehlike halkası standart kalır (okunabilirlik kuralı).
    const style = skin ? { ...base, core: skin.c2, ring: skin.c1 } : base;
    const spec = COMBAT_CONFIG.bombs.types[e.bomb];
    const a = tileCenter(e.fromTile);
    const b = tileCenter(e.toTile);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const arc = Math.min(120, dist * 0.22);
    const s = Math.min(3, 1 / Math.max(this.zoom, 0.01));

    const head = this.addWorld(this.scene.add.circle(a.x, a.y, 3.2 * s, style.core, 1), 8);
    head.setStrokeStyle(1.2 * s, style.ring, 1);
    this._alive.add(head);

    const track = { a, b, arc, color: base.ring, radius: spec ? spec.radius : 3, t: 0 };
    const entry = { head, tween: null };
    if (e.id !== undefined) {
      this._dropMissile(e.id); // aynı id tekrar gelirse eskiyi temizle
      this.tracks.set(e.id, track);
      this.missiles.set(e.id, entry);
    }

    let lastTrail = 0;
    entry.tween = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: Math.max(600, e.durationMs || 3000),
      ease: 'Sine.easeIn',
      onUpdate: (tw) => {
        const t = tw.getValue();
        track.t = t;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * arc;
        head.setPosition(x, y);
        const now = this.scene.time.now;
        if (now - lastTrail > 45) {
          lastTrail = now;
          const puff = this.addWorld(this.scene.add.circle(x, y, 2.4 * s, style.ring, 0.7), 7);
          this._tweenOut(puff, { alpha: 0, scale: 2.2, duration: 520 });
        }
      },
      onComplete: () => {
        this._alive.delete(head);
        head.destroy();
        if (e.id !== undefined && this.missiles.get(e.id) === entry) {
          this.missiles.delete(e.id);
          this.tracks.delete(e.id);
        }
      },
    });
  }

  /** Uçuştaki füzeyi (varsa) anında kaldır: patlama / önleme olayı geldi. */
  _dropMissile(id) {
    const m = this.missiles.get(id);
    if (m) {
      if (m.tween && m.tween.stop) m.tween.stop();
      this._alive.delete(m.head);
      m.head.destroy();
      this.missiles.delete(id);
    }
    this.tracks.delete(id);
  }

  // -------------------------------------------------------------------
  // PATLAMA
  // -------------------------------------------------------------------
  /**
   * bomb:explode olayı: çarpma diski, çekirdek flaşı, şok dalgası halkaları,
   * duman, yanık krater ve enkaz.
   */
  explosion(tile, bombId, radiusTiles, id, skin = null) {
    if (id !== undefined) this._dropMissile(id);
    const style = BOMB_STYLE[bombId] || BOMB_STYLE.NAPALM;
    // Çekirdek / enkaz rengi kozmetikten gelir; etki diski ve şok halkaları STANDART kalır.
    const { x, y } = tileCenter(tile);
    const R = Math.max(1, radiusTiles) * TILE;

    // Etki diski
    const disc = this.addWorld(this.scene.add.circle(x, y, R, style.ring, 0.38), 6);
    this._tweenOut(disc, { alpha: 0, scale: 1.18, duration: 800 });

    // Çekirdek flaşı
    const core = this.addWorld(this.scene.add.circle(x, y, R * 0.4, skin ? skin.c2 : style.core, 1), 8);
    this._tweenOut(core, {
      alpha: 0,
      scale: style.big ? 3.2 : 2.4,
      duration: style.big ? 700 : 520,
      ease: 'Cubic.easeOut',
    });

    // Şok dalgası halkaları
    const rings = style.big ? 3 : 2;
    for (let i = 0; i < rings; i++) {
      const ring = this.addWorld(this.scene.add.circle(x, y, R * 0.45), 8);
      ring.setStrokeStyle(3.5, i === 0 ? THEME.text : style.ring, 0.9);
      this._tweenOut(ring, {
        scale: 2.1 + i * 0.55,
        alpha: 0,
        duration: 620 + i * 160,
        delay: i * 110,
        ease: 'Cubic.easeOut',
      });
    }
    // Büyük bombalarda dışa doğru çok geniş, ince "basınç dalgası"
    if (style.big) {
      const blast = this.addWorld(this.scene.add.circle(x, y, R * 0.5), 8);
      blast.setStrokeStyle(1.6, THEME.text, 0.7);
      this._tweenOut(blast, { scale: 5.5, alpha: 0, duration: 1100, ease: 'Quad.easeOut' });
    }

    // Duman bulutları: yavaşça büyür, yükselir, solar
    const puffs = Math.min(14, 6 + Math.round(radiusTiles * 1.2));
    for (let i = 0; i < puffs && this.smoke < cap(MAX_SMOKE); i++) {
      const ang = Math.random() * Math.PI * 2;
      const d = Math.random() * R * 0.65;
      const px = x + Math.cos(ang) * d;
      const py = y + Math.sin(ang) * d;
      const shade = Math.random() < 0.5 ? 0x2e3135 : 0x4a4e55;
      const puff = this.addWorld(this.scene.add.circle(px, py, R * (0.28 + Math.random() * 0.22), shade, 0.55), 7);
      this.smoke++;
      this._tweenOut(
        puff,
        {
          y: py - (10 + Math.random() * 22),
          scale: 1.9 + Math.random() * 1.4,
          alpha: 0,
          duration: 1400 + Math.random() * 1000,
          delay: Math.random() * 280,
          ease: 'Sine.easeOut',
        },
        () => { this.smoke--; }
      );
    }

    // Yanık krater: yavaşça silinir
    if (this.craters < cap(MAX_CRATERS)) {
      const crater = this.addWorld(this.scene.add.circle(x, y, R * 0.85, 0x000000, 0.34), 4);
      this.craters++;
      this._tweenOut(crater, { alpha: 0, duration: 6000, ease: 'Linear' }, () => { this.craters--; });
    }

    // Enkaz / kıvılcımlar
    const n = Math.min(46, 14 + Math.round(radiusTiles * 3));
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = R * (0.7 + Math.random() * 1.0);
      const p = this.addWorld(
        this.scene.add.circle(x, y, 1.4 + Math.random() * 2.2, Math.random() < 0.5 ? (skin ? skin.c2 : style.core) : (skin ? skin.c1 : style.ring), 1),
        8
      );
      this._tweenOut(p, {
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        alpha: 0,
        duration: 450 + Math.random() * 600,
        ease: 'Cubic.easeOut',
      });
    }
    if (skin) this._skinBurst(x, y, R, skin, radiusTiles);
  }

  /**
   * Bomba efekti kozmetiği: şekle özgü ek parçacıklar (yalnızca süs; en çok 26 nesne).
   * shape: spark | ring | smoke | pixel | snow | bolt | petal | star
   */
  _skinBurst(x, y, R, skin, radiusTiles) {
    const add = this.scene.add;
    const rnd = Math.random;
    const cols = [skin.c1, skin.c2];
    if (skin.shape === 'ring') {
      for (let i = 0; i < 2; i++) {
        const ring = this.addWorld(add.circle(x, y, R * 0.4), 8);
        ring.setStrokeStyle(2.4, cols[i], 0.9);
        this._tweenOut(ring, { scale: 2.6 + i * 0.8, alpha: 0, duration: 800 + i * 220, delay: 160 + i * 140, ease: 'Cubic.easeOut' });
      }
    }
    const n = Math.min(26, 10 + Math.round(radiusTiles * 2));
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = R * (0.5 + rnd() * 1.1);
      const col = cols[i % 2];
      const tx = x + Math.cos(ang) * dist;
      const ty = y + Math.sin(ang) * dist;
      let obj = null;
      let cfg = { x: tx, y: ty, alpha: 0, duration: 600 + rnd() * 700, ease: 'Cubic.easeOut' };
      switch (skin.shape) {
        case 'pixel':
          obj = add.rectangle(x, y, 2.8, 2.8, col, 1);
          break;
        case 'snow':
          obj = add.circle(x, y, 1.1 + rnd() * 1.5, col, 0.95);
          cfg = { x: tx, y: ty + 14, alpha: 0, duration: 1100 + rnd() * 700, ease: 'Sine.easeOut' };
          break;
        case 'petal':
          obj = add.rectangle(x, y, 4, 2, col, 0.95);
          obj.setRotation(rnd() * 3);
          cfg = { x: tx, y: ty + 10, rotation: rnd() * 6, alpha: 0, duration: 1000 + rnd() * 700, ease: 'Sine.easeOut' };
          break;
        case 'bolt':
          obj = add.rectangle(x, y, 1.4, 6 + rnd() * 6, col, 1);
          obj.setRotation(ang + Math.PI / 2);
          cfg = { x: tx, y: ty, alpha: 0, duration: 280 + rnd() * 260, ease: 'Quad.easeOut' };
          break;
        case 'star':
          obj = add.triangle(x, y, 0, -3.4, 3, 2.2, -3, 2.2, col, 1);
          cfg = { x: tx, y: ty, rotation: (rnd() - 0.5) * 7, alpha: 0, duration: 700 + rnd() * 600, ease: 'Cubic.easeOut' };
          break;
        case 'smoke':
          if (this.smoke >= cap(MAX_SMOKE)) continue;
          obj = add.circle(x, y, R * (0.16 + rnd() * 0.18), col, 0.4);
          this.smoke++;
          cfg = { x: x + (tx - x) * 0.5, y: y + (ty - y) * 0.5 - 8, scale: 1.8 + rnd(), alpha: 0, duration: 1500 + rnd() * 900, ease: 'Sine.easeOut' };
          this.addWorld(obj, 8);
          this._tweenOut(obj, cfg, () => { this.smoke--; });
          continue;
        case 'ring':
          continue; // halkalar yukarıda
        case 'spark':
        default:
          obj = add.circle(x, y, 1.2 + rnd() * 2, col, 1);
          break;
      }
      this.addWorld(obj, 8);
      this._tweenOut(obj, cfg);
    }
  }

  // -------------------------------------------------------------------
  // ELENME EFEKTİ (kozmetik): oyuncunun son toprağında oynar; herkes görür
  // -------------------------------------------------------------------
  /**
   * @param {number} tile  Elenen oyuncunun kaybettiği son karo
   * @param {{palette:number[], shape:string}|null} skin  Kozmetik yoksa sade duman
   */
  elimination(tile, skin) {
    const sk = skin || { palette: [THEME.textMute, THEME.textDim, THEME.textSoft], shape: 'smoke' };
    const { x, y } = tileCenter(tile);
    const add = this.scene.add;
    const rnd = Math.random;
    const pal = sk.palette && sk.palette.length ? sk.palette : [THEME.text];
    const ring = this.addWorld(add.circle(x, y, 7), 8);
    ring.setStrokeStyle(2, pal[0], 0.9);
    this._tweenOut(ring, { scale: 4, alpha: 0, duration: 900, ease: 'Cubic.easeOut' });
    const n = 22;
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 14 + rnd() * 26;
      const col = pal[i % pal.length];
      const tx = x + Math.cos(ang) * dist;
      const ty = y + Math.sin(ang) * dist;
      let obj = null;
      let cfg = { x: tx, y: ty, alpha: 0, duration: 700 + rnd() * 700, ease: 'Cubic.easeOut' };
      switch (sk.shape) {
        case 'ash':
          obj = add.circle(x, y, 1 + rnd() * 1.6, col, 0.9);
          cfg = { x: tx, y: ty - 18 - rnd() * 16, alpha: 0, duration: 1400 + rnd() * 900, ease: 'Sine.easeOut' };
          break;
        case 'shatter':
          obj = add.triangle(x, y, 0, -3.6, 3, 2.6, -3, 2.6, col, 0.95);
          obj.setRotation(rnd() * 6);
          cfg = { x: tx, y: ty + 10, rotation: rnd() * 9, alpha: 0, duration: 800 + rnd() * 500, ease: 'Quad.easeOut' };
          break;
        case 'glitch':
          obj = add.rectangle(x, y, 5 + rnd() * 6, 1.6, col, 0.95);
          cfg = { x: x + (rnd() - 0.5) * 50, y: y + (rnd() - 0.5) * 20, alpha: 0, duration: 380 + rnd() * 320, ease: 'Linear' };
          break;
        case 'spark':
          obj = add.circle(x, y, 1.1 + rnd() * 1.8, col, 1);
          break;
        case 'bubbles':
          obj = add.circle(x, y, 1.6 + rnd() * 3, col, 0.55);
          cfg = { x: x + (rnd() - 0.5) * 22, y: y - 12 - rnd() * 30, scale: 1.8, alpha: 0, duration: 1300 + rnd() * 800, ease: 'Sine.easeOut' };
          break;
        case 'smoke':
        default:
          if (this.smoke >= cap(MAX_SMOKE)) continue;
          obj = add.circle(x, y, 4 + rnd() * 4, col, 0.5);
          this.smoke++;
          cfg = { x: x + (tx - x) * 0.4, y: y - 10 - rnd() * 14, scale: 2.2, alpha: 0, duration: 1500 + rnd() * 900, ease: 'Sine.easeOut' };
          this.addWorld(obj, 8);
          this._tweenOut(obj, cfg, () => { this.smoke--; });
          continue;
      }
      this.addWorld(obj, 8);
      this._tweenOut(obj, cfg);
    }
  }

  // -------------------------------------------------------------------
  // SAM ÖNLEMESİ ("ENGELLENDİ")
  // -------------------------------------------------------------------
  /** Füze engellendi: soluk mavi altıgen kalkan çarpması + kırılan parçalar (parlama yok). */
  intercepted(tile, id) {
    if (id !== undefined) this._dropMissile(id);
    const { x, y } = tileCenter(tile);
    const CYAN = THEME.iceSoft;

    // Altıgen kalkan
    const hex = this.addWorld(this.scene.add.graphics(), 8);
    hex.setPosition(x, y);
    hex.lineStyle(2.5, CYAN, 1);
    hex.fillStyle(CYAN, 0.18);
    const R = TILE * 1.6;
    hex.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i + Math.PI / 6;
      const px = Math.cos(ang) * R;
      const py = Math.sin(ang) * R;
      if (i === 0) hex.moveTo(px, py);
      else hex.lineTo(px, py);
    }
    hex.closePath();
    hex.fillPath();
    hex.strokePath();
    this._tweenOut(hex, { scale: 2.6, alpha: 0, duration: 520, ease: 'Cubic.easeOut' });

    // Mat toz bulutu (parlak flaş yok)
    const flash = this.addWorld(this.scene.add.circle(x, y, TILE * 0.9, THEME.textSoft, 0.55), 9);
    this._tweenOut(flash, { scale: 2.2, alpha: 0, duration: 260 });

    // Kırılan füze parçaları (ışın çizgileri)
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const p = this.addWorld(this.scene.add.circle(x, y, 1.6, i % 2 ? CYAN : THEME.text, 1), 8);
      this._tweenOut(p, {
        x: x + Math.cos(ang) * TILE * 3.4,
        y: y + Math.sin(ang) * TILE * 3.4,
        alpha: 0,
        duration: 460,
        ease: 'Cubic.easeOut',
      });
    }
    this.floatText(tile, 'ENGELLENDİ', THEME_CSS.iceSoft);
  }

  // -------------------------------------------------------------------
  // EKRAN SARSINTISI
  // -------------------------------------------------------------------
  /** Sadece ana (dünya) kamera sarsılır; HUD sabit kalır. */
  shake(durationMs, intensity) {
    const k = runtime.profile.shakeScale;
    if (!(k > 0)) return; // Hareketi azalt / Pil tasarrufu: sarsıntı yok
    this.scene.cameras.main.shake(durationMs, intensity * k);
  }

  /** Patlama tozu: ekranın kısa süre tozlu kum rengine çalması (beyaz flaş değil). */
  dustFlash(durationMs = 220) {
    this.scene.cameras.main.flash(durationMs, 150, 138, 108);
  }

  // -------------------------------------------------------------------
  // HEDEFLEME İMLECİ
  // -------------------------------------------------------------------
  setCrosshair(info) {
    this.crosshair = info; // { tile, radius, valid, color } | null
  }

  // -------------------------------------------------------------------
  // KARE GÜNCELLEMESİ
  // -------------------------------------------------------------------
  update(now, delta, zoom) {
    this.zoom = zoom;
    this._pulse += delta;
    const g = this.gfx;
    g.clear();
    this.topGfx.clear();

    this._drawFlashes(g, now);
    this._drawWaves(g, now, zoom);
    this._drawSelection(g, zoom);
    this._drawCrosshair(g, zoom);
    this._drawTracks(this.topGfx, zoom);
    this._drawArrows(this.topGfx, now, zoom);
  }

  _drawFlashes(g, now) {
    if (!this.flashes.length) return;
    const keep = [];
    for (const f of this.flashes) {
      const age = now - f.t0;
      if (age >= FLASH_MS) continue;
      const k = 1 - age / FLASH_MS;
      const x = (f.tile % MAP_WIDTH) * TILE;
      const y = Math.floor(f.tile / MAP_WIDTH) * TILE;
      // Mat toz: tozlu kum rengi karo + yukarı doğru dağılan küçük toz bulutu
      g.fillStyle(THEME.strait, 0.5 * k * k);
      g.fillRect(x, y, TILE, TILE);
      const puff = TILE * (0.6 + (1 - k) * 0.9);
      g.fillStyle(THEME.shore, 0.28 * k);
      g.fillRect(x + (TILE - puff) / 2, y - (1 - k) * 3 + (TILE - puff) / 2, puff, puff);
      keep.push(f);
    }
    this.flashes = keep;
  }

  /** Sahiplik değişimi: genişleyen, sönen halka. */
  _drawWaves(g, now, zoom) {
    if (!this.waves.length) return;
    const keep = [];
    const lw = 2 / Math.max(zoom, 0.01);
    for (const w of this.waves) {
      const age = now - w.t0;
      if (age >= WAVE_MS) continue;
      const k = age / WAVE_MS;
      const ease = 1 - (1 - k) * (1 - k) * (1 - k);
      const r = (0.8 + 5.5 * ease) * TILE;
      g.fillStyle(w.color, 0.16 * (1 - k)); // boya yayılması: düz, mat leke
      g.fillCircle(w.x, w.y, r);
      g.lineStyle(lw, w.color, 0.45 * (1 - k));
      g.strokeCircle(w.x, w.y, r);
      keep.push(w);
    }
    this.waves = keep;
  }

  /** Seçili karo: mat çerçeve, hafif nabızlı dolgu, köşe işaretleri (hale / parlama yok). */
  _drawSelection(g, zoom) {
    const tile = this.selTile;
    if (tile === null || tile === undefined) return;
    const x = (tile % MAP_WIDTH) * TILE;
    const y = Math.floor(tile / MAP_WIDTH) * TILE;
    const W = TILE * (this.selSize || 1);
    const lw = 1 / Math.max(zoom, 0.01);
    const k = 0.5 + 0.5 * Math.sin(this._pulse / 170); // 0..1 nabız

    g.fillStyle(THEME.text, 0.06 + 0.08 * k);
    g.fillRect(x, y, W, W);

    g.lineStyle(lw * 1.2, THEME.shadow, 0.9);
    g.strokeRect(x - 2, y - 2, W + 4, W + 4);
    g.lineStyle(lw * 2.4, THEME.text, 0.85);
    g.strokeRect(x - 1, y - 1, W + 2, W + 2);

    // Köşe işaretleri
    const c = 3 + k * 1.5;
    const o = 2 + k * 1.2;
    g.lineStyle(lw * 3, THEME.iceSoft, 1);
    for (const [cx, cy, sx, sy] of [
      [x - o, y - o, 1, 1],
      [x + W + o, y - o, -1, 1],
      [x - o, y + W + o, 1, -1],
      [x + W + o, y + W + o, -1, -1],
    ]) {
      g.lineBetween(cx, cy, cx + sx * c, cy);
      g.lineBetween(cx, cy, cx, cy + sy * c);
    }
  }

  _drawCrosshair(g, zoom) {
    const c = this.crosshair;
    if (!c || c.tile === null || c.tile === undefined) return;
    const { x, y } = tileCenter(c.tile);
    const R = c.radius * TILE;
    const pulse = 1 + 0.06 * Math.sin(this._pulse / 110);
    const col = c.valid ? c.color : THEME.red;
    const lw = 2 / Math.max(zoom, 0.01);
    g.fillStyle(col, 0.14);
    g.fillCircle(x, y, R * pulse);
    g.lineStyle(lw * 1.4, col, 0.95);
    g.strokeCircle(x, y, R * pulse);
    g.lineStyle(lw, THEME.text, 0.95);
    g.strokeCircle(x, y, TILE * 0.9);
    const arm = R + TILE * 1.6;
    g.lineBetween(x - arm, y, x - TILE * 0.9, y);
    g.lineBetween(x + TILE * 0.9, y, x + arm, y);
    g.lineBetween(x, y - arm, x, y - TILE * 0.9);
    g.lineBetween(x, y + TILE * 0.9, x, y + arm);
  }

  /** Füze izi: kat edilen yol parlak, kalan yol kesik çizgili; hedefte uyarı halkası. */
  _drawTracks(g, zoom) {
    if (!this.tracks.size) return;
    const lw = 1 / Math.max(zoom, 0.01);
    const blink = 0.55 + 0.45 * Math.sin(this._pulse / 120);
    for (const tr of this.tracks.values()) {
      const { a, b, arc, color, radius, t } = tr;
      const pt = (u) => ({
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u - Math.sin(Math.PI * u) * arc,
      });

      let prev = pt(0);
      const TP = trackPoints();
      for (let i = 1; i <= TP; i++) {
        const u = i / TP;
        const cur = pt(u);
        if (u <= t) {
          g.lineStyle(lw * 2.2, color, 0.85);
          g.lineBetween(prev.x, prev.y, cur.x, cur.y);
        } else if (i % 2 === 0) {
          g.lineStyle(lw * 1.4, color, 0.5);
          g.lineBetween(prev.x, prev.y, cur.x, cur.y);
        }
        prev = cur;
      }

      // Hedef: etki yarıçapında nabız gibi atan uyarı halkası + artı işareti
      const R = radius * TILE;
      g.lineStyle(lw * 1.6, color, 0.35 + 0.45 * blink);
      g.strokeCircle(b.x, b.y, R);
      g.lineStyle(lw * 1.6, THEME.text, 0.8 * blink);
      g.strokeCircle(b.x, b.y, TILE * 0.8 + 2 * (1 - blink));
      g.lineBetween(b.x - TILE * 1.4, b.y, b.x + TILE * 1.4, b.y);
      g.lineBetween(b.x, b.y - TILE * 1.4, b.x, b.y + TILE * 1.4);
    }
  }

  /** Saldırı oku: kaynaktan hedefe ilerleyen enerji çizgisi + akan noktalar + ok başı. */
  _drawArrows(g, now, zoom) {
    if (!this.arrows.length) return;
    const keep = [];
    const lw = 1 / Math.max(zoom, 0.01);
    for (const ar of this.arrows) {
      const age = now - ar.t0;
      if (age >= ARROW_MS) continue;
      keep.push(ar);

      const fade = Math.min(1, (ARROW_MS - age) / 320);
      const hp = Math.min(1, age / ARROW_HEAD_MS);
      const head = 1 - (1 - hp) * (1 - hp); // ease-out
      const dx = ar.b.x - ar.a.x;
      const dy = ar.b.y - ar.a.y;
      const hx = ar.a.x + dx * head;
      const hy = ar.a.y + dy * head;

      // Bana yönelen saldırı: kalın, mat kırmızı alt çizgi (hâle / parlama değil, düz çizgi)
      if (ar.hostile) {
        g.lineStyle(lw * 5, THEME.redDeep, 0.8 * fade);
        g.lineBetween(ar.a.x, ar.a.y, hx, hy);
      }

      // İki katmanlı mat çizgi: geniş gövde + ince çekirdek
      g.lineStyle(lw * 3.4, ar.color, 0.7 * fade);
      g.lineBetween(ar.a.x, ar.a.y, hx, hy);
      g.lineStyle(lw * 1.3, ar.accent ?? THEME.text, 0.95 * fade);
      g.lineBetween(ar.a.x, ar.a.y, hx, hy);

      // Çizgi boyunca akan enerji noktaları
      g.fillStyle(ar.accent ?? THEME.text, 0.95 * fade);
      for (let i = 0; i < 6; i++) {
        const u = (((age / 650) + i / 6) % 1) * head;
        g.fillCircle(ar.a.x + dx * u, ar.a.y + dy * u, 1.7 * lw * 1.4);
      }

      // Ok başı
      const ang = Math.atan2(dy, dx);
      const hs = 6 * lw * 1.6;
      g.fillStyle(ar.color, 0.95 * fade);
      g.fillTriangle(
        hx + Math.cos(ang) * hs,
        hy + Math.sin(ang) * hs,
        hx + Math.cos(ang + 2.5) * hs,
        hy + Math.sin(ang + 2.5) * hs,
        hx + Math.cos(ang - 2.5) * hs,
        hy + Math.sin(ang - 2.5) * hs
      );
    }
    this.arrows = keep;
  }

  destroy() {
    for (const m of this.missiles.values()) {
      if (m.tween && m.tween.stop) m.tween.stop();
    }
    this.missiles.clear();
    this.tracks.clear();
    for (const o of this._alive) if (o && o.destroy) o.destroy();
    this._alive.clear();
    this.flashes = [];
    this.waves = [];
    this.arrows = [];
    this.floats = 0;
    this.smoke = 0;
    this.craters = 0;
    if (this.gfx) this.gfx.destroy();
    if (this.topGfx) this.topGfx.destroy();
  }
}
