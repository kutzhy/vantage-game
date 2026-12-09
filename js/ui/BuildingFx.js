// =====================================================================
// VANTAGE: World PvP - js/ui/BuildingFx.js
// Revizyon 50 (CİDDİ ASKERİ TEMA): bina "canlılık" katmanı: GERÇEKÇİ, ÇOK YAVAŞ ve SÖNÜK. Revizyon 51: R50'de efektler fazla küçülmüştü
// (harita 3040x1200 px, telefonda zoom ~0,3-3: duman < 1 px, lambalar / pencereler alt-piksel = GÖRÜNMEZ). Boyutlar büyütüldü, dünya pikseli
// TABANLARI eklendi (WORLD_MIN_*); hareket yine yavaş ve parlamasız. 2.5D bina dokuları (BuildingArt.js) yine
// DOKUYA PİŞİRİLİR ve hiç yeniden çizilmez; bu katman onların ÜSTÜNDE tek bir ucuz Graphics'tir (derinlik 2.1) ve yalnızca şunları
// canlandırır (parlama, parıltı, hâle, beyaz vurgu, neon YOK; hepsi mat duman / su / lamba tonlarındadır):
//   FABRİKA: iki bacadan çok yavaş yükselen koyu gri duman + uzun aralıkla yanıp sönen sönük uyarı lambası
//   LİMAN  : kıyıdaki suda çok yavaş kayan sönük dalga çizgileri, geminin pruvasında hafif dalga, vinç lambasının suya sönük yansıması
//   ŞEHİR  : az sayıda pencere UZUN aralıklarla (6-15 sn) yanar / söner (hâle yok); çatı uyarı lambaları yavaş ve sönük
//
// Performans kuralları (SIKI):
//   - yalnızca KAMERA GÖRÜŞÜNDEKİ binaler, en çok `cap` tanesi (kameraya en yakınlar); kalite profiline ve GÜÇ MODUNA göre (Düşük / Pil tasarrufu = KAPALI)
//   - çizim en çok her `ms` milisaniyede bir (Yüksek ~7 fps, Orta ~4,5 fps: hareketler zaten çok yavaş); arada Graphics olduğu gibi kalır
//   - "Hareketi azalt" / Pil tasarrufu: animasyon YOK (katman boşaltılır; binalar pişirilmiş dokularıyla durağan görünür)
//   - yeni doku üretilmez, harita parçaları (chunk) yeniden pişirilmez, hiçbir bina nesnesi eklenmez
// Saf mantık (hash2, fxLevel, pickVisible, smokePuffs, windowStates) ayrı işlevlerdir ve testlerde doğrudan denenir.
// =====================================================================
import { CITY_BLOCKS, ART, hash2 } from './BuildingArt.js';
import { runtime } from './UiRuntime.js';

const TILE = 8;
const SMOKE = 0x5a5d58; // koyu kirli gri duman
const WAVE = 0x6d818c;  // sönük çelik-mavi dalga (parlak değil)
// Dünya pikseli tabanları (Revizyon 51): tuval ölçeğiyle küçülen efektler bu değerin altına inmez
export const WORLD_MIN = Object.freeze({ smoke: 0.8, lamp: 1, window: 0.5 });

/**
 * Aynı anda animasyonlu bina sayısı + yenileme aralığı. Revizyon 52: değerler KALİTE PROFİLİNDEN okunur (`buildingFxCap` / `buildingFxMs`;
 * Yüksek 24 / 140 ms, Orta 10 / 220 ms, Düşük 0). GÜÇ MODU burada tek yerde sonuçlanır: PİL TASARRUFU -> KAPALI (cap 0, katman boşaltılır),
 * YÜKSEK PERFORMANS (Yüksek kalitede) -> 32 / 110 ms. "Hareketi azalt" her zaman kapatır. Profilde alan yoksa (eski / özel profil) kalite
 * düzeyine göre eski tablo kullanılır.
 */
export function fxLevel() {
  if (runtime.reduceMotion || runtime.batterySaver || runtime.powerMode === 'saver') return { cap: 0, ms: 1000 };
  const p = runtime.profile;
  if (p && Number.isFinite(p.buildingFxCap)) {
    return p.buildingFxCap > 0 ? { cap: p.buildingFxCap, ms: p.buildingFxMs || 140 } : { cap: 0, ms: 1000 };
  }
  const lvl = runtime.level;
  if (lvl === 'high') return { cap: 24, ms: 140 };
  if (lvl === 'medium') return { cap: 10, ms: 220 };
  return { cap: 0, ms: 1000 };
}

/** Görüştekilerden (tile cinsinden kutu) kameranın merkezine en yakın en çok `cap` bina. */
export function pickVisible(list, view, cap) {
  if (!view || cap <= 0 || !list || list.length === 0) return [];
  const cx = (view.x0 + view.x1) / 2;
  const cy = (view.y0 + view.y1) / 2;
  const out = [];
  for (const b of list) {
    const bx = b.px / TILE;
    const by = b.py / TILE;
    if (bx + b.size < view.x0 || bx > view.x1 || by + b.size < view.y0 || by > view.y1) continue;
    out.push({ b, d: (bx + b.size / 2 - cx) ** 2 + (by + b.size / 2 - cy) ** 2 });
  }
  out.sort((p, q) => p.d - q.d);
  return out.slice(0, cap).map((e) => e.b);
}

/** Baca çıkışları (0..100 tuval) ve duman kabarcıklarının o andaki durumu. 3 kabarcık / baca, her biri 7 sn'lik çok yavaş döngüde. */
export const CHIMNEYS = Object.freeze([{ x: 56, y: 20 }, { x: 66, y: 8 }]);
export const SMOKE_LIFE_MS = 7000;
export function smokePuffs(now, seed = 0) {
  const out = [];
  CHIMNEYS.forEach((c, ci) => {
    for (let k = 0; k < 3; k++) {
      const ph = (((now + (seed % 7) * 311 + ci * 900 + k * (SMOKE_LIFE_MS / 3)) % SMOKE_LIFE_MS) / SMOKE_LIFE_MS);
      out.push({
        x: c.x + ph * 12 + Math.sin(ph * 6 + k) * 1.2,
        y: c.y - ph * 24,
        r: 3.6 + ph * 7.2,
        a: 0.26 * Math.sin(Math.PI * Math.min(1, ph * 1.05)) * (1 - ph * 0.3),
      });
    }
  });
  return out;
}

/** Şehir: hangi pencereler bu an ters (yanan -> sönük / sönük -> yanan)? Dönen: [{ x, y, w, h, lit }] (0..100 tuval). Hepsi deterministik. */
export function windowStates(now, seed = 0) {
  const out = [];
  CITY_BLOCKS.forEach((b, bi) => {
    const fx = b.x + 1.5;
    const fy = b.y - b.h + 2.4;
    const fw = b.w - 3;
    const fh = b.h - 5.5;
    const cw = fw / b.c;
    const ch = fh / b.r;
    const ww = Math.max(1.2, cw * 0.5);
    const wh = Math.max(1.4, ch * 0.5);
    for (let r = 0; r < b.r; r++) {
      for (let c = 0; c < b.c; c++) {
        const cell = bi * 97 + r * 13 + c;
        // pencerelerin ~%12'si "canlı": her biri 6-15 sn'lik kendi aralığıyla değişir (yavaş, gerçekçi)
        if (hash2(cell + seed, 41) > 0.12) continue;
        const period = 6000 + hash2(cell, 7) * 9000;
        const slot = Math.floor((now + hash2(cell, 3) * period) / period);
        const flip = hash2(cell * 31 + slot, seed + 5) < 0.5;
        const baked = hash2(b.s + c * 7, r * 13 + b.s) < 0.55; // BuildingArt.windows ile AYNI formül
        if (!flip) continue; // bu aralıkta pişirilmiş görünümde kalır
        out.push({ x: fx + c * cw + (cw - ww) / 2, y: fy + r * ch + (ch - wh) / 2, w: ww, h: wh, lit: !baked });
      }
    }
  });
  return out;
}

export class BuildingFx {
  /** @param {Phaser.GameObjects.Graphics} gfx dünya katmanı (derinlik ~2.1; çağıran UI kamerasından gizler) */
  constructor(gfx) {
    this.gfx = gfx;
    this.list = [];
    this._last = -1e9;
    this._drawn = false;
    this._visible = true;
    this.stats = { redraws: 0, drawnBuildings: 0 };
  }

  /** Bina listesi: [{ id: 'FACTORY'|'PORT'|'CITY', px, py, size, seed }]. Değişince çağrılır (yalnızca bina listesi değişince). */
  setList(list) {
    this.list = (list || []).filter((b) => b.id === 'FACTORY' || b.id === 'PORT' || b.id === 'CITY');
    this._last = -1e9;
  }

  setVisible(v) {
    this._visible = v;
    if (this.gfx && this.gfx.setVisible) this.gfx.setVisible(v);
    if (!v) this._clear();
  }

  _clear() {
    if (this._drawn && this.gfx) this.gfx.clear();
    this._drawn = false;
  }

  /**
   * Kare güncellemesi. view = { x0, y0, x1, y1 } (tile). Aralık dolmadıysa HİÇBİR ŞEY yapmaz.
   * @returns {boolean} bu çağrıda yeniden çizildiyse true
   */
  update(now, view) {
    if (!this.gfx || !this._visible) return false;
    const lv = fxLevel();
    if (lv.cap <= 0 || this.list.length === 0) { this._clear(); return false; }
    if (now - this._last < lv.ms) return false;
    this._last = now;
    const vis = pickVisible(this.list, view, lv.cap);
    const g = this.gfx;
    g.clear();
    this._drawn = vis.length > 0;
    for (const b of vis) {
      if (b.id === 'FACTORY') this._factory(g, b, now);
      else if (b.id === 'PORT') this._port(g, b, now);
      else this._city(g, b, now);
    }
    this.stats.redraws++;
    this.stats.drawnBuildings = vis.length;
    return true;
  }

  // ---- bina başına çizimler (0..100 tuval -> dünya pikseli) ----
  _factory(g, b, now) {
    const k = (b.size * TILE) / 100;
    const X = (u) => b.px + u * k;
    const Y = (u) => b.py + u * k;
    for (const p of smokePuffs(now, b.seed || 0)) {
      if (p.a <= 0.01) continue;
      g.fillStyle(SMOKE, p.a); // koyu kirli gri: beyaz vurgu / parlak merkez yok
      g.fillCircle(X(p.x), Y(p.y), Math.max(WORLD_MIN.smoke, p.r * k));
    }
    // uyarı lambaları: baca tepeleri (~4 sn'lik çok yavaş, sönük yanıp sönme; bacalar farklı fazda)
    CHIMNEYS.forEach((c, i) => {
      const a = 0.5 + 0.5 * Math.sin(now * 0.0016 + i * 1.7 + (b.seed || 0));
      g.fillStyle(ART.warn, 0.35 + 0.35 * a); // bilgi lambası: 0.35-0.7
      g.fillCircle(X(c.x), Y(c.y - 2.5), Math.max(WORLD_MIN.lamp, 2.2 * k));
    });
  }

  _port(g, b, now) {
    const k = (b.size * TILE) / 100;
    const X = (u) => b.px + u * k;
    const Y = (u) => b.py + u * k;
    const t = now * 0.001;
    // suyun görünen bölgeleri: sol (x 3..20) ve sağ (x 90..97); sönük koyu dalga çizgileri çok yavaş yatay kayar
    for (let i = 0; i < 6; i++) {
      const left = i % 2 === 0;
      const x0 = left ? 4 : 89;
      const span = left ? 14 : 7;
      const y = 80 + ((i * 2.7 + (b.seed || 0)) % 16);
      const off = ((t * (1 + (i % 3) * 0.4) + i * 5) % span);
      const len = 3 + (i % 3);
      const a = 0.12 + 0.12 * (0.5 + 0.5 * Math.sin(t * 0.6 + i * 1.3));
      g.lineStyle(Math.max(0.6, 0.9 * k), WAVE, a);
      g.lineBetween(X(x0 + off), Y(y), X(Math.min(x0 + span + 2, x0 + off + len)), Y(y));
    }
    // geminin pruvasında dalga: yavaş, sönük genişleyen yay
    const w = (t * 0.25) % 1;
    g.lineStyle(Math.max(0.6, 0.8 * k), WAVE, 0.3 * (1 - w));
    g.strokeCircle(X(19), Y(90.5), (2 + w * 3.5) * k);
    // vinç lambasının suya yansıması: sağ kıyıda sönük, yavaş değişen dikey iz
    const flick = 0.5 + 0.5 * Math.sin(t * 1.4 + (b.seed || 0));
    g.fillStyle(ART.warn, 0.25 + 0.2 * flick);
    g.fillRect(X(94.4), Y(80), Math.max(WORLD_MIN.lamp, 1.2 * k), (5 + 2 * flick) * k);
  }

  _city(g, b, now) {
    const k = (b.size * TILE) / 100;
    const X = (u) => b.px + u * k;
    const Y = (u) => b.py + u * k;
    for (const w of windowStates(now, b.seed || 0)) {
      if (w.lit) {
        g.fillStyle(ART.window, 0.7); // mat; hâle / parlama yok
        g.fillRect(X(w.x), Y(w.y), Math.max(WORLD_MIN.window, w.w * k), Math.max(WORLD_MIN.window, w.h * k));
      } else {
        g.fillStyle(ART.windowDim, 0.95);
        g.fillRect(X(w.x), Y(w.y), Math.max(WORLD_MIN.window, w.w * k), Math.max(WORLD_MIN.window, w.h * k));
      }
    }
    // çatı uyarı lambaları (bayrak direği + anten): ~4 sn'lik yavaş, sönük; iki farklı fazda
    const a1 = 0.5 + 0.5 * Math.sin(now * 0.0016 + (b.seed || 0));
    const a2 = 0.5 + 0.5 * Math.sin(now * 0.0016 + 2.4 + (b.seed || 0));
    g.fillStyle(ART.warn, 0.35 + 0.35 * a1);
    g.fillCircle(X(14), Y(1.2), Math.max(WORLD_MIN.lamp, 1.8 * k));
    g.fillStyle(ART.warn, 0.35 + 0.35 * a2);
    g.fillCircle(X(74), Y(56.6), Math.max(WORLD_MIN.lamp, 1.8 * k));
  }

  destroy() {
    if (this.gfx && this.gfx.destroy) this.gfx.destroy();
    this.gfx = null;
    this.list = [];
  }
}
