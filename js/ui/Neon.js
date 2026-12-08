// =====================================================================
// VANTAGE: World PvP - js/ui/Neon.js
// PRESTİJ / LÜKS çizimleri (Revizyon 20). Oyunun arayüzü artık mat ve ciddidir (bkz. Plates.js,
// Theme.js); parlak, alevli, ışıltılı çizimler YALNIZCA burada kalır ve yalnızca şunlar kullanır:
//   - Mağaza vitrininde PRESTİJ (Destansı / Efsanevi) ürünlerin rozeti ve satın alma ışıltısı
//   - Kozmetik olarak kuşanılmış Mareşal / prestij çerçevelerinin alev efekti (drawFlameFrame)
// İçerik:
//   - drawFlameFrame(): animasyonlu alev çerçevesi (Mareşal ve prestij isim çerçeveleri)
//   - drawBadge(): mağaza rozetleri. EN POPÜLER / EN AVANTAJLI / GÜNÜN TEKLİFİ / LİMİTLİ artık
//     MAT ve düz etiketlerdir; yalnızca 'prestige' rozeti ateşli, parlayan, tarama ışıklıdır.
//   - Burst: prestij satın alma ışıltısı + envantere uçan ödül kasası (konfeti YOK)
// =====================================================================

// ---------------------------------------------------------------------
// ALEVLİ ÇERÇEVE (Mareşal / prestij)
// ---------------------------------------------------------------------
/**
 * (x, y, w, h) dikdörtgenini saran, zamanla titreşen alev çerçevesi çizer.
 * Çağıran önce g.clear() yapar. time: ms.
 */
export function drawFlameFrame(g, x, y, w, h, time = 0, o = {}) {
  const tall = o.flameHeight ?? Math.max(8, Math.min(22, h * 0.7));
  const n = Math.max(4, Math.round(w / (o.spacing ?? 9)));
  const t = time * 0.012;

  g.lineStyle(2, 0xff7a1a, 0.95);
  g.strokeRect(x, y, w, h);
  g.lineStyle(1, 0xffd23f, 0.95);
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  const tongue = (bx, by, dx, dy, bw, len, phase) => {
    const flick = 0.55 + 0.45 * Math.abs(Math.sin(t + phase));
    const sway = Math.sin(t * 0.7 + phase * 1.3) * bw * 0.45;
    const L = len * flick;
    // dış (turuncu-kırmızı)
    g.fillStyle(0xff4500, 0.88);
    g.fillTriangle(
      bx - dy * bw / 2, by + dx * bw / 2,
      bx + dy * bw / 2, by - dx * bw / 2,
      bx + dx * L + dy * sway, by + dy * L + dx * sway
    );
    // orta (turuncu-sarı)
    g.fillStyle(0xffa000, 0.92);
    g.fillTriangle(
      bx - dy * bw * 0.32, by + dx * bw * 0.32,
      bx + dy * bw * 0.32, by - dx * bw * 0.32,
      bx + dx * L * 0.68 + dy * sway * 0.7, by + dy * L * 0.68 + dx * sway * 0.7
    );
    // çekirdek (sarı-beyaz)
    g.fillStyle(0xfff3b0, 0.95);
    g.fillTriangle(
      bx - dy * bw * 0.14, by + dx * bw * 0.14,
      bx + dy * bw * 0.14, by - dx * bw * 0.14,
      bx + dx * L * 0.38, by + dy * L * 0.38
    );
  };

  const bw = Math.max(5, w / n);
  for (let i = 0; i < n; i++) tongue(x + (i + 0.5) * (w / n), y, 0, -1, bw, tall, i * 1.9);

  const m = Math.max(2, Math.round(h / 11));
  const sw = Math.max(4, h / m);
  for (let i = 0; i < m; i++) {
    const yy = y + (i + 0.5) * (h / m);
    tongue(x, yy, -1, 0, sw, tall * 0.55, i * 2.3 + 0.7);
    tongue(x + w, yy, 1, 0, sw, tall * 0.55, i * 2.1 + 1.9);
  }
  const bn = Math.max(3, Math.round(n * 0.6));
  for (let i = 0; i < bn; i++) {
    tongue(x + (i + 0.5) * (w / bn), y + h, 0, 1, bw, tall * 0.35, i * 1.4 + 3.1);
  }
}

// ---------------------------------------------------------------------
// MAĞAZA ROZETLERİ
// ---------------------------------------------------------------------
/**
 * Rozet stilleri: a = gövde rengi, b = üst şerit rengi, edge = kenar rengi, css = yazı rengi.
 * flat: true  -> mat düz etiket (animasyon yok). flame varsa (yalnızca 'prestige') ateşli animasyonlu rozet.
 */
export const BADGE_STYLES = Object.freeze({
  popular: Object.freeze({ label: 'EN POPÜLER', flat: true, a: 0x8b1a1a, b: 0xa12a24, edge: 0xb23a34, flame: null, css: '#e6e9ed' }),
  value: Object.freeze({ label: 'EN AVANTAJLI', flat: true, a: 0x4b5320, b: 0x5d6829, edge: 0x8a9a45, flame: null, css: '#e6e9ed' }),
  deal: Object.freeze({ label: 'GÜNÜN TEKLİFİ', flat: true, a: 0x6f4d1c, b: 0x7f5a21, edge: 0xc28b35, flame: null, css: '#f4ead3' }),
  // Sezon Bileti paketi etiketi: metin çağıranda belirlenir ("BİLET + 300 JETON", IAP.ticketLeftover), mat altın plaka
  ticket: Object.freeze({ label: 'BİLET', flat: true, a: 0x5a4a1a, b: 0x6e5a20, edge: 0xc9a24a, flame: null, css: '#f4ead3' }),
  limited: Object.freeze({ label: 'LİMİTLİ', flat: true, a: 0x4b3f63, b: 0x5a4d75, edge: 0x8576a0, flame: null, css: '#e6e9ed' }),
  // Revizyon 35: MİTİK nadirlik (animasyonlu, yakut + altın) ve gelir ürünleri etiketleri (mat)
  mythic: Object.freeze({ label: 'MİTİK', flat: false, a: 0x6b0a2a, b: 0xe0245e, edge: 0xffd37a, flame: [0xe0245e, 0xff7a1a, 0xffd37a], css: '#ffffff' }),
  ultra: Object.freeze({ label: 'ULTRA SET', flat: false, a: 0x3a0a5a, b: 0xe0245e, edge: 0xffd37a, flame: [0xb06bff, 0xe0245e, 0xffd37a], css: '#ffffff' }),
  starter: Object.freeze({ label: 'BAŞLANGIÇ', flat: true, a: 0x3f5a2a, b: 0x4d6b33, edge: 0x8a9a45, flame: null, css: '#e6e9ed' }),
  weekly: Object.freeze({ label: 'HAFTALIK', flat: true, a: 0x2a4a5e, b: 0x345a72, edge: 0x5aa9e6, flame: null, css: '#e6e9ed' }),
  elite: Object.freeze({ label: 'ELİT', flat: true, a: 0x5a4a1a, b: 0x6e5a20, edge: 0xc9a24a, flame: null, css: '#f4ead3' }),
  command: Object.freeze({ label: 'KOMUTA', flat: false, a: 0x5a1a1a, b: 0xb3122f, edge: 0xffe08a, flame: [0xff4500, 0xffa000, 0xfff3b0], css: '#ffffff' }),
  salary: Object.freeze({ label: 'MAAŞ', flat: true, a: 0x4b5320, b: 0x5d6829, edge: 0x8a9a45, flame: null, css: '#e6e9ed' }),
  archive: Object.freeze({ label: 'ARŞİV', flat: true, a: 0x3a3f4a, b: 0x4a505e, edge: 0x8b9bb0, flame: null, css: '#e6e9ed' }),
  prestige: Object.freeze({ label: 'PRESTİJ', flat: false, a: 0xb3122f, b: 0xffa31a, edge: 0xffe08a, flame: [0xff4500, 0xffa000, 0xfff3b0], css: '#ffffff' }),
});

/**
 * (x, y, w, h) kutusuna rozet çizer. Düz (mat) rozetler: tek tonlu etiket + ince kenar + üst şerit.
 * 'prestige': iki tonlu dolgu, nabız gibi atan dış ışıma, üst kenarda titreşen alevler ve kayan parlama bandı.
 * Çağıran önce g.clear() yapar. time: ms. Metin ayrı bir Text nesnesidir (BADGE_STYLES[kind].label).
 */
export function drawBadge(g, x, y, w, h, kind, time = 0) {
  const st = BADGE_STYLES[kind] || BADGE_STYLES.popular;
  if (st.flat) {
    g.fillStyle(st.a, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(st.b, 1);
    g.fillRect(x, y, w, Math.max(2, Math.round(h * 0.18)));
    g.fillStyle(0x000000, 0.28);
    g.fillRect(x, y + h - 2, w, 2);
    g.lineStyle(1, st.edge, 1);
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    return;
  }

  const t = time * 0.001;
  const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);

  // dış ışıma (nabız)
  g.fillStyle(st.edge, 0.08 + 0.14 * pulse);
  g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle(st.edge, 0.06 + 0.1 * pulse);
  g.fillRect(x - 6, y - 5, w + 12, h + 10);

  // alevler (üst kenar)
  if (st.flame) {
    const n = Math.max(4, Math.round(w / 11));
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const flick = 0.45 + 0.55 * Math.abs(Math.sin(t * 9 + i * 1.9));
      const sway = Math.sin(t * 6 + i * 2.3) * bw * 0.35;
      const L = (5 + h * 0.34) * flick;
      const bx = x + (i + 0.5) * bw;
      g.fillStyle(st.flame[0], 0.92);
      g.fillTriangle(bx - bw * 0.5, y + 1, bx + bw * 0.5, y + 1, bx + sway, y - L);
      g.fillStyle(st.flame[1], 0.95);
      g.fillTriangle(bx - bw * 0.32, y + 1, bx + bw * 0.32, y + 1, bx + sway * 0.7, y - L * 0.68);
      g.fillStyle(st.flame[2], 0.95);
      g.fillTriangle(bx - bw * 0.14, y + 1, bx + bw * 0.14, y + 1, bx + sway * 0.4, y - L * 0.38);
    }
  }

  // gövde: alt koyu, üst parlak
  g.fillStyle(st.a, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(st.b, 0.9);
  g.fillRect(x, y, w, Math.round(h * 0.52));

  // kayan parlama bandı (kutunun dışına taşmaz)
  const span = w + 50;
  const bx = x - 25 + ((t * 70) % span);
  const lo = (v) => Math.min(x + w, Math.max(x, v));
  g.fillStyle(0xffffff, 0.34);
  g.beginPath();
  g.moveTo(lo(bx), y + h);
  g.lineTo(lo(bx + 12), y);
  g.lineTo(lo(bx + 26), y);
  g.lineTo(lo(bx + 14), y + h);
  g.closePath();
  g.fillPath();

  // üst ince ışık çizgisi + kenar
  g.fillStyle(0xffffff, 0.5);
  g.fillRect(x + 2, y + 1, w - 4, 1);
  g.lineStyle(1.5, st.edge, 0.95);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

// ---------------------------------------------------------------------
// PRESTİJ SATIN ALMA IŞILTISI + ENVANTERE UÇAN KASA
// ---------------------------------------------------------------------
const MAX_PARTS = 240;

function starPoints(cx, cy, r, rot = 0) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.34;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

function fillPoly(g, pts) {
  g.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
  g.closePath();
  g.fillPath();
}

/**
 * Tek bir Graphics üzerinde parçacık sistemi. Her karede update(time, delta) çağrılır;
 * parçacık yokken Graphics'e hiç dokunmaz (yalnızca bir kez temizler).
 * Konfeti yoktur: yalnızca prestij ışıltısı (sparkle) ve uçan ödül kasası (fly).
 */
export class Burst {
  constructor(scene, depth = 96) {
    this.scene = scene;
    this.g = scene.add.graphics().setDepth(depth);
    this.parts = [];
    this.flies = [];
    this._dirty = false;
  }

  get active() { return this.parts.length > 0 || this.flies.length > 0; }

  _push(p) {
    this.parts.push(p);
    if (this.parts.length > MAX_PARTS) this.parts.shift();
  }

  /** Altın / beyaz yıldız kıvılcımları (yalnızca prestij ürünler için). */
  sparkle(x, y, count = 14, color = 0xffd37a, o = {}) {
    const speed = o.speed ?? 150;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.9);
      this._push({
        kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gy: 0,
        rot: Math.random() * 3, vr: (Math.random() - 0.5) * 6, w: 3 + Math.random() * 4, h: 0,
        color: Math.random() < 0.3 ? 0xffffff : color, life: 0, max: 0.45 + Math.random() * 0.5,
      });
    }
  }

  /**
   * Bir ödül kasası from -> to uçar (yay şeklinde), varışta onArrive() çağrılır.
   * Kasa MAT çizilir (parlama yok); o.prestige = true ise yol boyunca ve varışta kıvılcım saçar.
   * art(g, x, y, s): kasanın içine ürün resmi çizmek için (isteğe bağlı).
   */
  fly({ from, to, duration = 0.95, color = 0xc28b35, scale = 1, art = null, onArrive = null, prestige = false }) {
    this.flies.push({
      x0: from.x, y0: from.y, x1: to.x, y1: to.y,
      cx: (from.x + to.x) / 2, cy: Math.min(from.y, to.y) - 90,
      t: 0, dur: Math.max(0.2, duration), color, scale, art, onArrive, prestige,
    });
  }

  update(time, delta) {
    const g = this.g;
    if (!this.active) {
      if (this._dirty) { g.clear(); this._dirty = false; }
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (delta || 16) / 1000));
    g.clear();
    this._dirty = true;

    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) { this.parts.splice(i, 1); continue; }
      const drag = Math.pow(0.04, dt); // hava direnci
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.life / p.max;
      const alpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      g.fillStyle(p.color, alpha);
      fillPoly(g, starPoints(p.x, p.y, p.w * (1 - k * 0.5), p.rot));
    }

    for (let i = this.flies.length - 1; i >= 0; i--) {
      const f = this.flies[i];
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; // easeInOutCubic
      const a = (1 - e) * (1 - e);
      const b = 2 * (1 - e) * e;
      const c = e * e;
      const x = a * f.x0 + b * f.cx + c * f.x1;
      const y = a * f.y0 + b * f.cy + c * f.y1;
      const sc = f.scale * (u < 0.25 ? 1 + 1.2 * u : 1.3 - 0.95 * ((u - 0.25) / 0.75));
      if (f.prestige && Math.random() < 0.7) this.sparkle(x, y, 1, f.color, { speed: 40 });
      // mat tedarik kasası: koyu gövde, metal kenar, vurgu şeridi
      g.fillStyle(0x141517, 1);
      g.fillRect(x - 17 * sc, y - 12 * sc, 34 * sc, 24 * sc);
      g.lineStyle(2, f.color, 1);
      g.strokeRect(x - 17 * sc, y - 12 * sc, 34 * sc, 24 * sc);
      g.fillStyle(f.color, 1);
      g.fillRect(x - 17 * sc, y - 12 * sc, 34 * sc, 3 * sc);
      if (f.art) f.art(g, x, y, sc);
      else {
        g.fillStyle(0xd1d5db, 1);
        g.fillRect(x - 8 * sc, y - 3 * sc, 16 * sc, 3 * sc);
        g.fillRect(x - 8 * sc, y + 3 * sc, 16 * sc, 3 * sc);
      }
      if (u >= 1) {
        this.flies.splice(i, 1);
        if (f.prestige) this.sparkle(f.x1, f.y1, 16, f.color, { speed: 170 });
        if (f.onArrive) f.onArrive();
      }
    }
  }

  destroy() {
    this.parts = [];
    this.flies = [];
    if (this.g && this.g.destroy) this.g.destroy();
  }
}
