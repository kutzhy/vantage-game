// =====================================================================
// VANTAGE: World PvP - js/ui/Storm.js
// "ZAFER FIRTINASI" (Revizyon 21): prestij zafer efekti. Eski konfetinin renklendirilmiş hali değil,
// ekran uzayında 4-5 saniyelik gerçek bir fırtına:
//   - ŞİMŞEK: üstten aşağı çatallı 5 çakma (geniş mor parıltı + amber orta hat + sıcak beyaz çekirdek),
//     her çakmada ekran flaşı ve kısa kamera sarsıntısı
//   - RÜZGAR ÇİZGİLERİ: soldan sağa yatay savrulan ince çizgiler
//   - PARÇACIK FIRTINASI: rüzgârla çapraz savrulan amber / plazma moru kıymıklar + ileri uçan közler
//   - Açılışta hafif bir gümbürtü (kamera sarsıntısı)
// Performans: en çok STORM_MAX_OBJECTS (~100) nesne, hepsi basit şekil, süre sonunda kendini yok eder.
// Yalnızca süs: tıklama almaz. Neon / parıltı serbesttir (prestij ürün).
// Plan (konumlar, süreler) SAF fonksiyondur ve test edilebilir; çizim playStorm() içindedir.
// Revizyon B1: "Hareketi azalt" açıksa playStorm hiçbir şey çizmez (null döner); şimşek flaşı, sarsıntı ve parçacıklar oynamaz.
// =====================================================================
import { runtime } from './UiRuntime.js';

export const STORM_MAX_OBJECTS = 110;
export const STORM_MAX_MS = 5200; // en geç biten nesnenin (gecikme + süre) üst sınırı
const CORE = 0xfff3d6;            // sıcak beyaz şimşek çekirdeği

const SPEC = Object.freeze({ bolts: 5, streaks: 22, shards: 52, embers: 16 });

/** Palet boş olsa bile çalışsın. */
function colorAt(pal, i) {
  return pal && pal.length ? pal[i % pal.length] : 0xffffff;
}

/** Üstten aşağı çatallı çakma noktaları. */
function boltPath(x0, yEnd, rnd, segments = 8) {
  const pts = [[x0, -8]];
  let x = x0;
  for (let i = 1; i <= segments; i++) {
    x += (rnd() - 0.5) * 2 * (16 + rnd() * 16);
    pts.push([Math.round(x), Math.round(-8 + ((yEnd + 8) * i) / segments)]);
  }
  return pts;
}

/**
 * Fırtına planı: tüm nesnelerin başlangıç / bitiş konumu, süre, gecikme ve rengi.
 * rnd: [0,1) rastgele (testte sabit verilebilir).
 */
export function stormPlan(W, H, pal, rnd = Math.random) {
  const bolts = [];
  for (let k = 0; k < SPEC.bolts; k++) {
    const x0 = W * (0.1 + (0.8 * (k + rnd() * 0.7)) / SPEC.bolts);
    const yEnd = H * (0.42 + rnd() * 0.3);
    const pts = boltPath(x0, yEnd, rnd);
    const from = pts[3];
    const dir = rnd() < 0.5 ? -1 : 1;
    const branch = [from];
    let bx = from[0];
    let by = from[1];
    for (let i = 0; i < 3; i++) {
      bx += dir * (14 + rnd() * 16);
      by += 18 + rnd() * 18;
      branch.push([Math.round(bx), Math.round(by)]);
    }
    bolts.push({
      pts,
      branch,
      delay: Math.round(150 + k * 560 + rnd() * 160),
      glow: colorAt(pal, k * 2 + 2), // plazma moru ağırlıklı
      core: CORE,
      flashAlpha: 0.2 + rnd() * 0.08,
    });
  }

  const streaks = [];
  for (let i = 0; i < SPEC.streaks; i++) {
    const y = rnd() * H;
    streaks.push({
      x: -170,
      y,
      toX: W + 170,
      toY: y + 24 + rnd() * 30,
      len: 50 + rnd() * 80,
      thick: rnd() < 0.3 ? 3 : 2,
      color: colorAt(pal, i),
      alpha: 0.45 + rnd() * 0.25,
      rot: 0.05 + rnd() * 0.05,
      delay: Math.round(rnd() * 2800),
      duration: Math.round(650 + rnd() * 450),
    });
  }

  const shards = [];
  for (let i = 0; i < SPEC.shards; i++) {
    const x = -W * 0.1 + rnd() * W * 1.05;
    shards.push({
      x,
      y: -12,
      toX: x + 120 + rnd() * 160,
      toY: H + 14,
      w: 5 + rnd() * 3,
      h: 2.5 + rnd() * 1.5,
      color: colorAt(pal, i),
      rot0: rnd() * 3,
      spin: (rnd() < 0.5 ? -1 : 1) * (6 + rnd() * 8),
      delay: Math.round(rnd() * 2200),
      duration: Math.round(1400 + rnd() * 1200),
    });
  }

  const embers = [];
  for (let i = 0; i < SPEC.embers; i++) {
    const y = rnd() * H * 0.8;
    embers.push({
      x: -8 - rnd() * W * 0.2,
      y,
      toX: W * (0.45 + rnd() * 0.5),
      toY: y + 40 + rnd() * 80,
      r: 1.5 + rnd() * 1.5,
      color: colorAt(pal, i + 1),
      delay: Math.round(rnd() * 2600),
      duration: Math.round(900 + rnd() * 600),
    });
  }

  return { bolts, streaks, shards, embers };
}

/** Plandaki toplam nesne sayısı (her çakma = şimşek grafiği + flaş dikdörtgeni). */
export function stormObjectCount(plan) {
  return plan.bolts.length * 2 + plan.streaks.length + plan.shards.length + plan.embers.length;
}

/** Planın en geç biten nesnesinin bitiş süresi (ms). */
export function stormEndMs(plan) {
  let end = 0;
  for (const b of plan.bolts) end = Math.max(end, b.delay + 420);
  for (const l of [plan.streaks, plan.shards, plan.embers]) {
    for (const o of l) end = Math.max(end, o.delay + o.duration);
  }
  return end;
}

function shake(sc, ms, intensity) {
  const cam = sc.cameras && sc.cameras.main;
  if (cam && typeof cam.shake === 'function') cam.shake(ms, intensity);
}

function strokePath(g, pts, width, color, alpha) {
  g.lineStyle(width, color, alpha);
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.strokePath();
}

/**
 * Fırtınayı oynatır.
 *   sc      : Phaser sahnesi (tweens, add, cameras)
 *   reg(o)  : nesneyi HUD'a kaydeder (derinlik verir)
 *   release : nesne yok olurken HUD kaydından çıkarır
 */
export function playStorm(sc, W, H, pal, reg, release, rnd = Math.random) {
  if (runtime.reduceMotion) return null; // Revizyon B1: Hareketi azalt
  if (!sc || !sc.tweens || typeof sc.tweens.add !== 'function') return null;
  const plan = stormPlan(W, H, pal, rnd);

  const spawn = (obj, cfg) => {
    reg(obj);
    sc.tweens.add({
      targets: obj,
      ...cfg,
      onComplete: () => {
        release(obj);
        obj.destroy();
      },
    });
  };

  shake(sc, 520, 0.0055); // uzaktan gümbürtü

  for (const b of plan.bolts) {
    // Ekran flaşı: çakma anında kısa süre aydınlanır
    const flash = sc.add.rectangle(0, 0, W, H, b.glow, 1).setOrigin(0, 0).setVisible(false);
    spawn(flash, {
      alpha: { from: b.flashAlpha, to: 0 },
      duration: 280,
      delay: b.delay,
      ease: 'Quad.easeOut',
      onStart: () => flash.setVisible(true),
    });

    // Şimşek: geniş parıltı + orta hat + çekirdek, ana gövde ve yan çatal
    const g = sc.add.graphics().setVisible(false);
    for (const path of [b.pts, b.branch]) {
      strokePath(g, path, 10, b.glow, 0.26);
      strokePath(g, path, 5, b.glow, 0.75);
      strokePath(g, path, 2, b.core, 1);
    }
    spawn(g, {
      alpha: { from: 1, to: 0 },
      duration: 420,
      delay: b.delay,
      ease: 'Quad.easeIn',
      onStart: () => {
        g.setVisible(true);
        shake(sc, 130, 0.0045);
      },
    });
  }

  for (const s of plan.streaks) {
    const r = sc.add.rectangle(s.x, s.y, s.len, s.thick, s.color, s.alpha);
    r.setRotation(s.rot);
    spawn(r, { x: s.toX, y: s.toY, duration: s.duration, delay: s.delay, ease: 'Sine.easeIn' });
  }

  for (const s of plan.shards) {
    const r = sc.add.rectangle(s.x, s.y, s.w, s.h, s.color, 1);
    r.setRotation(s.rot0);
    spawn(r, { x: s.toX, y: s.toY, rotation: s.rot0 + s.spin, duration: s.duration, delay: s.delay, ease: 'Quad.easeIn' });
  }

  for (const e of plan.embers) {
    const c = sc.add.circle(e.x, e.y, e.r, e.color, 0.95);
    spawn(c, { x: e.toX, y: e.toY, alpha: 0, duration: e.duration, delay: e.delay, ease: 'Cubic.easeOut' });
  }

  return plan;
}
