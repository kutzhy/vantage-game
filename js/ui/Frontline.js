// =====================================================================
// VANTAGE: World PvP - js/ui/Frontline.js
// Revizyon 54: CANLI CEPHE. Savaşan sınırda (bir oyuncunun toprağı BAŞKA bir sahipten alınırken) saldıranın renginde, çok küçük,
// mat, 2.5D birlik silüetleri (piyade, tank, zırhlı araç) cepheyle birlikte ilerler ve sönerler. Boş araziye genişleme "savaş"
// sayılmaz: orada birlik GÖRÜNMEZ; birlikler yalnızca düşman / kabile toprağı el değiştirirken doğar, boş boş durmaz.
//
// Üç parça:
//   FrontPlanner  : SAF mantık (Phaser yok; testlerde doğrudan çalışır). Sahiplik deltasından [karo, eski sahip, yeni sahip]
//                   üçlülerini alır; görüş kutusu, harabe, su, sahip başına hız sınırı, en az aralık ve toplam tavana göre
//                   birlik "tarifleri" (spec) üretir. Hiçbir şey çizmez.
//   Birlik dokuları: üç birlik bir kez `generateTexture` ile dokuya pişirilir (BuildingArt / ShipArt ile aynı yöntem); kare başına
//                   hiçbir Graphics çizimi YOKTUR.
//   FrontlineLayer: Phaser yapıştırıcısı. Havuzlu Image'lar (tavan kalite profilinden: Düşük 0, Orta 16, Yüksek 40); yalnızca canlı
//                   birliklerin konum / saydamlığı güncellenir (aktif birlik yoksa update() hiçbir iş yapmaz).
// Parlama, neon, ek karıştırma modu YOK: tüm renkler mat; birlik rengi sahibin renginin açılmış tonudur (kendi boyasında seçilebilsin).
// =====================================================================
import { MAP_WIDTH, MAP_HEIGHT, TERRAIN } from '../systems/Map.js';
import { runtime } from './UiRuntime.js';

const TILE = 8;

export const FRONT = Object.freeze({
  lifeMs: 2300,            // bir birliğin ömrü
  fadeInMs: 240,
  fadeOutMs: 700,
  advanceTiles: 1.1,       // ömrü boyunca ilerleme (karo)
  spawnPerOwnerPerSec: 2.5, // aynı saldıran için en çok doğuş hızı
  minSpacingTiles: 2.2,    // iki birlik arası en az uzaklık (karo)
  viewMargin: 2,           // görüş kutusu payı (karo): ekran dışı karolarda birlik doğmaz
  maxPerOffer: 4,          // tek delta paketinden en çok doğan birlik
  minZoom: 0.5,            // bundan uzakta birlikler gizlenir (alt piksel olurdu)
  minScreenPx: 5.5,        // ekranda en az genişlik (px)
  texW: 32,
  texH: 24,
  baseScale: 0.27,         // dünya ölçeği (texW x scale = ~8,6 dünya px = ~1 karo)
  alpha: 0.92,
  tintMix: 0.4,            // sahip renginin açık tonla karışımı (0 = ham renk)
  tintLight: 0xe9e6d8,
  weights: Object.freeze([0.55, 0.25, 0.2]), // piyade, tank, zırhlı araç
  speedMax: 2,             // Revizyon 63: yoğun savaşta ilerleme hızı en çok 2 katı
  dotZoom: 1.0,            // bundan uzakta birlikler küçük nokta olur (siluet okunmaz)
  dotPx: 4,                // nokta çapı (ekran px)
});

export const UNIT_KINDS = Object.freeze(['inf', 'tank', 'apc']);
export const unitTexKey = (kind) => `vantage-unit-${UNIT_KINDS[kind] || UNIT_KINDS[0]}`;

const hashU = (a, b) => ((Math.imul((a * 73856093) ^ (b * 19349663), 2654435761) >>> 0) % 10000) / 10000;

/** Sahip renginin açılmış tonu (0xRRGGBB): koyu mat renk, kendi toprağı üstünde de seçilebilsin. */
export function blendTint(color, mix = FRONT.tintMix, light = FRONT.tintLight) {
  const r = ((color >> 16) & 255); const g = ((color >> 8) & 255); const b = (color & 255);
  const lr = (light >> 16) & 255; const lg = (light >> 8) & 255; const lb = light & 255;
  const q = (a, c) => Math.max(0, Math.min(255, Math.round(a + (c - a) * mix)));
  return (q(r, lr) << 16) | (q(g, lg) << 8) | q(b, lb);
}

/**
 * Cephe kalite tavanı: PİL TASARRUFU / "Hareketi azalt" -> KAPALI; aksi halde kalite profilindeki `frontlineCap`
 * (Yüksek 40, Orta 16, Düşük 0); alan yoksa kalite düzeyine göre.
 */
export function frontCap() {
  if (runtime.reduceMotion || runtime.batterySaver || runtime.powerMode === 'saver') return 0;
  const p = runtime.profile;
  if (p && Number.isFinite(p.frontlineCap)) return Math.max(0, p.frontlineCap | 0);
  const lvl = runtime.level;
  return lvl === 'high' ? 40 : lvl === 'medium' ? 16 : 0;
}

// ---------------------------------------------------------------------
// SAF PLANLAYICI
// ---------------------------------------------------------------------
export class FrontPlanner {
  /** @param {{cap?:number, cfg?:object}} [opts] */
  constructor(opts = {}) {
    this.cfg = { ...FRONT, ...(opts.cfg || {}) };
    this.cap = Math.max(0, opts.cap | 0);
    /** Canlı birlikler (spec listesi). Katman her spec'e `img` bağlar. */
    this.active = [];
    this.lastSpawn = new Map(); // sahip -> son doğuş ms
    this._seq = 0;
  }

  setCap(n) { this.cap = Math.max(0, n | 0); }

  /** Ömrü dolan birlikleri çıkarır; her biri için `onExpire(spec)` çağrılır. */
  prune(now, onExpire) {
    const a = this.active;
    let w = 0;
    for (let i = 0; i < a.length; i++) {
      const s = a[i];
      if (now - s.born >= s.life) { if (onExpire) onExpire(s); } else a[w++] = s;
    }
    a.length = w;
  }

  /** Tümünü bırakır (maç başı / bitişi). */
  clear(onExpire) {
    if (onExpire) for (const s of this.active) onExpire(s);
    this.active.length = 0;
    this.lastSpawn.clear();
  }

  /**
   * Sahiplik deltasından yeni birlikler üretir.
   * @param {ArrayLike<number>} list  [karo, eskiSahip, yeniSahip, ...]
   * @param {number} now   ms (sahne saati)
   * @param {{owner:Uint8Array, terrain:Uint8Array, ruinUntil?:Uint32Array}} map
   * @param {{x0:number,y0:number,x1:number,y1:number}|null} view  görünen karo kutusu (null = sınırsız)
   * @param {number} [gameNow]  oyun ms (harabe denetimi için)
   * @returns {object[]} yeni birlik tarifleri
   */
  offer(list, now, map, view, gameNow = 0) {
    const out = [];
    const cfg = this.cfg;
    if (this.cap <= 0 || !list || list.length < 3) return out;
    this.prune(now);
    if (this.active.length >= this.cap) return out;
    const n = Math.floor(list.length / 3);
    const m = cfg.viewMargin;
    const gap = 1000 / cfg.spawnPerOwnerPerSec;
    const sp2 = cfg.minSpacingTiles * cfg.minSpacingTiles;
    const start = (Math.floor(now / 53) + this._seq++) % n;
    for (let k = 0; k < n; k++) {
      const i = ((start + k) % n) * 3;
      const tile = list[i];
      const prev = list[i + 1];
      const next = list[i + 2];
      if (!(prev > 0 && next > 0 && prev !== next)) continue;       // yalnızca sahipten sahibe: gerçek cephe
      if (map.terrain[tile] === TERRAIN.WATER) continue;
      if (map.ruinUntil && map.ruinUntil[tile] > gameNow) continue;  // krater karosunda birlik yok
      const x = tile % MAP_WIDTH;
      const y = (tile / MAP_WIDTH) | 0;
      if (view && (x < view.x0 - m || x > view.x1 + m || y < view.y0 - m || y > view.y1 + m)) continue;
      const last = this.lastSpawn.get(next);
      if (last !== undefined && now - last < gap) continue;
      let ok = true;
      for (let a = 0; a < this.active.length; a++) {
        const s = this.active[a];
        const dx = s.x0 - (x + 0.5);
        const dy = s.y0 - (y + 0.5);
        if (dx * dx + dy * dy < sp2) { ok = false; break; }
      }
      if (!ok) continue;
      const spec = this._make(tile, x, y, prev, next, now, map);
      this.active.push(spec);
      out.push(spec);
      this.lastSpawn.set(next, now);
      if (this.active.length >= this.cap || out.length >= cfg.maxPerOffer) break;
    }
    return out;
  }

  _make(tile, x, y, prev, next, now, map) {
    const owner = map.owner;
    let hx = 0; let hy = 0;
    const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    // ilerleme yönü: düşman (eski sahip) tarafına doğru
    for (const [ox, oy] of NB) {
      const nx = x + ox; const ny = y + oy;
      if (nx < 0 || ny < 0 || nx >= MAP_WIDTH || ny >= MAP_HEIGHT) continue;
      if (owner[ny * MAP_WIDTH + nx] === prev) { hx += ox; hy += oy; }
    }
    if (hx === 0 && hy === 0) {
      for (const [ox, oy] of NB) {                                   // yedek: kendi toprağımın tersi
        const nx = x + ox; const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= MAP_WIDTH || ny >= MAP_HEIGHT) continue;
        if (owner[ny * MAP_WIDTH + nx] === next) { hx -= ox; hy -= oy; }
      }
    }
    if (hx === 0 && hy === 0) hx = hashU(tile, next) < 0.5 ? 1 : -1;
    const len = Math.hypot(hx, hy) || 1;
    const dx = hx / len;
    const dy = hy / len;
    const h = hashU(tile, next + 977);
    const w = this.cfg.weights;
    const kind = h < w[0] ? 0 : h < w[0] + w[1] ? 1 : 2;
    const jx = (hashU(tile + 11, next) - 0.5) * 0.5;
    const jy = (hashU(tile + 23, next) - 0.5) * 0.5;
    return {
      id: ++this._seq,
      kind,
      owner: next,
      x0: x + 0.5 + jx - dx * 0.4,   // cephenin biraz gerisinden başlar, ileri yürür
      y0: y + 0.5 + jy - dy * 0.4,
      dx,
      dy,
      born: now,
      life: this.cfg.lifeMs,
      // Yoğunluğa göre hız (Revizyon 63): havuz dolulukuna göre 1x .. speedMax
      speed: 1 + Math.min(1, this.active.length / Math.max(1, this.cap || 1)) * (this.cfg.speedMax - 1),
      phase: h * 6.283,
      tint: 0xffffff,
      img: null,
    };
  }
}

/** Birliğin `now` anındaki durumu (saf): { x, y, alpha } (karo cinsinden konum). */
export function unitPose(spec, now, cfg = FRONT) {
  const age = Math.max(0, now - spec.born);
  const t = Math.min(1, age / spec.life);
  const fin = Math.min(1, age / cfg.fadeInMs);
  const fout = Math.min(1, Math.max(0, (spec.life - age) / cfg.fadeOutMs));
  const bob = spec.kind === 0 ? -Math.abs(Math.sin(age / 170 + spec.phase)) * 0.06 : 0; // piyade yürüyüşü (karo)
  return {
    x: spec.x0 + spec.dx * cfg.advanceTiles * (spec.speed || 1) * t,
    y: spec.y0 + spec.dy * cfg.advanceTiles * (spec.speed || 1) * t + bob,
    alpha: cfg.alpha * fin * fout,
  };
}

// ---------------------------------------------------------------------
// BİRLİK ÇİZİMLERİ (32 x 24 doku, SAĞA bakar; sol-üst ışık, gölge sağ-alta). Açık nötr gövde: sahip rengi Image tint'iyle gelir.
// ---------------------------------------------------------------------
const C = Object.freeze({
  top: 0xeceadf, front: 0xc9c6b6, side: 0x9d9a8b, dark: 0x3b3a33, line: 0x24231f, shadow: 0x0b0b09,
});

/** Tek birliği (0..32 x 0..24 tuvale) çizer. `g`: Phaser Graphics (fillStyle, fillRect, fillTriangle). */
export function drawUnitArt(g, kind) {
  const R = (x, y, w, h, c, a = 1) => { g.fillStyle(c, a); g.fillRect(x, y, w, h); };
  if (kind === 1) {
    // TANK: palet, gövde, kule, namlu
    R(3, 19, 25, 3, C.shadow, 0.34);                    // zemin gölgesi
    R(2, 15, 26, 5, C.line);                            // palet dış
    R(3, 16, 24, 3, C.dark);                            // palet iç
    for (let x = 5; x < 26; x += 4) R(x, 16, 2, 3, C.side); // palet tekerleri
    R(4, 9, 22, 7, C.line);                             // gövde dış hat
    R(5, 10, 20, 5, C.front);                           // gövde ön
    R(5, 10, 20, 2, C.top);                             // gövde üst yüz
    R(23, 10, 2, 5, C.side);                            // sağ yan
    R(9, 4, 11, 7, C.line);                             // kule dış hat
    R(10, 5, 9, 5, C.front);
    R(10, 5, 9, 2, C.top);
    R(18, 5, 1, 5, C.side);
    R(19, 6, 12, 2, C.line);                            // namlu
    R(19, 6, 11, 1, C.side);
    R(12, 2, 3, 2, C.dark);                             // kapak
  } else if (kind === 2) {
    // ZIRHLI ARAÇ (APC): kasa, tekerler, taret
    R(3, 19, 25, 3, C.shadow, 0.34);
    R(3, 8, 24, 9, C.line);
    R(4, 9, 22, 7, C.front);
    R(4, 9, 22, 2, C.top);
    R(24, 9, 2, 7, C.side);
    R(20, 9, 5, 4, C.dark);                             // ön cam / siper
    R(21, 10, 3, 2, C.side);
    R(10, 5, 7, 4, C.line);                             // taret
    R(11, 6, 5, 2, C.top);
    R(15, 6, 8, 1, C.line);                             // makineli namlu
    for (const wx of [6, 13, 20]) { R(wx, 15, 5, 5, C.line); R(wx + 1, 16, 3, 3, C.dark); }
  } else {
    // PİYADE: üç küçük asker (gövde + başlık + tüfek)
    R(3, 19, 25, 3, C.shadow, 0.34);
    for (const sx of [4, 13, 22]) {
      R(sx, 6, 5, 3, C.line);                           // başlık dış
      R(sx + 1, 6, 3, 2, C.side);                       // başlık
      R(sx, 9, 5, 9, C.line);                           // gövde dış hat
      R(sx + 1, 9, 3, 7, C.front);
      R(sx + 1, 9, 3, 2, C.top);
      R(sx + 3, 10, 1, 6, C.side);
      R(sx + 4, 11, 4, 1, C.line);                      // tüfek
      R(sx + 1, 17, 1, 3, C.line); R(sx + 3, 17, 1, 3, C.line); // bacaklar
    }
  }
}

export const DOT_KEY = 'front_dot';

/** Üç birlik dokusunu (yoksa) bir kez üretir. Anahtarlar `unitTexKey(kind)`. Ayrıca uzak görünüm için küçük bir nokta dokusu. */
export function ensureUnitArt(scene) {
  if (!scene || !scene.textures || !scene.add) return false;
  for (let k = 0; k < UNIT_KINDS.length; k++) {
    const key = unitTexKey(k);
    if (scene.textures.exists(key)) continue;
    const g = scene.add.graphics();
    g.setVisible(false);
    try {
      drawUnitArt(g, k);
      g.generateTexture(key, FRONT.texW, FRONT.texH);
    } finally {
      g.destroy();
    }
  }
  if (!scene.textures.exists(DOT_KEY)) {
    const g = scene.add.graphics();
    g.setVisible(false);
    try { g.fillStyle(0xffffff, 1); g.fillCircle(4, 4, 3.5); g.generateTexture(DOT_KEY, 8, 8); } finally { g.destroy(); }
  }
  return true;
}

// ---------------------------------------------------------------------
// PHASER KATMANI
// ---------------------------------------------------------------------
export class FrontlineLayer {
  /**
   * @param {Phaser.Scene} scene
   * @param {(obj:any, depth:number)=>any} addWorld
   * @param {(owner:number)=>number} colorOf  sahip -> 0xRRGGBB
   */
  constructor(scene, addWorld, colorOf) {
    this.scene = scene;
    this.addWorld = addWorld;
    this.colorOf = colorOf;
    this.planner = new FrontPlanner({ cap: frontCap() });
    this.free = [];
    this.visible = true;
    this._capAt = 0;
    this.ready = ensureUnitArt(scene);
  }

  setVisible(v) {
    this.visible = !!v;
    if (!this.visible) for (const s of this.planner.active) if (s.img) s.img.setVisible(false);
  }

  /** Sahiplik deltasından (yalnızca [karo, eski, yeni] üçlüleri) yeni birlik doğurur. */
  offer(list, now, map, view, gameNow) {
    if (!this.ready) return 0;
    const specs = this.planner.offer(list, now, map, view, gameNow);
    for (const s of specs) {
      const img = this.free.pop() || this.addWorld(this.scene.add.image(0, 0, unitTexKey(s.kind)).setOrigin(0.5, 0.62), 2.2);
      img.setTexture(unitTexKey(s.kind));
      img._dot = false;
      s.tint = blendTint(this.colorOf(s.owner));
      img.setTint(s.tint);
      img.setFlipX(s.dx < 0);
      img.setAlpha(0);
      img.setVisible(this.visible);
      s.img = img;
    }
    return specs.length;
  }

  _release(s) {
    if (!s.img) return;
    s.img.setVisible(false);
    this.free.push(s.img);
    s.img = null;
  }

  /** Her karede çağrılır; canlı birlik yoksa hiçbir iş yapmaz. Yalnızca konum / saydamlık güncellenir (çizim yok). */
  update(now, zoom) {
    if (now - this._capAt > 1500) {            // ayar / güç modu değişimi
      this._capAt = now;
      const cap = frontCap();
      this.planner.setCap(cap);
      if (cap === 0 && this.planner.active.length) this.planner.clear((s) => this._release(s));
    }
    const act = this.planner.active;
    if (act.length === 0) return;
    this.planner.prune(now, (s) => this._release(s));
    const show = this.visible && zoom >= FRONT.minZoom;
    const far = zoom < FRONT.dotZoom; // uzakta: tek renkli küçük nokta; yakında: asker / tank / zırhlı araç siluetleri
    const sc = Math.max(FRONT.baseScale, FRONT.minScreenPx / (Math.max(0.01, zoom) * FRONT.texW));
    for (let i = 0; i < act.length; i++) {
      const s = act[i];
      const img = s.img;
      if (!img) continue;
      if (!show) { img.setVisible(false); continue; }
      const p = unitPose(s, now);
      img.setVisible(true);
      img.setPosition(p.x * TILE, p.y * TILE);
      img.setAlpha(p.alpha);
      if (far) {
        if (img._dot !== true) { img.setTexture(DOT_KEY); img._dot = true; }
        img.setScale(FRONT.dotPx / (Math.max(0.01, zoom) * 8));
      } else {
        if (img._dot === true) { img.setTexture(unitTexKey(s.kind)); img._dot = false; }
        img.setScale(sc);
      }
    }
  }

  /** Maç başı / bitişi / yeniden bağlanma: tüm birlikleri bırakır. */
  clear() { this.planner.clear((s) => this._release(s)); }

  destroy() {
    this.clear();
    for (const img of this.free) if (img && img.destroy) img.destroy();
    this.free.length = 0;
  }
}
