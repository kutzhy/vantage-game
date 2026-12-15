// =====================================================================
// VANTAGE: World PvP - js/ui/WarBorder.js
// SICAK SINIR (Revizyon 75): son birkaç saniyede sahipten sahibe el değiştiren karoların, başka bir sahibin toprağıyla ortak kenarları
// mat kırmızı-pas ince çizgiyle işaretlenir: "savaş şu an burada" okunur, harita boğulmaz (kalıcı kırmızı sınır YOK).
// Saf işlevler (Phaser yok): testlerde doğrudan çalışır. Çizim GameScene._drawHotBorders'tadır (saniyede bir, segment sınırlı, animasyonsuz).
// =====================================================================
export const HOT_TTL_MS = 20000;
export const HOT_MAX_TILES = 2400;

/** ClientWorld 'front' olayı: [karo, eski sahip, yeni sahip, ...] üçlüleri. Sıcak haritaya (karo -> zaman) işler; sınırı aşarsa en eskileri atar. */
export function noteHot(hot, front, now) {
  if (!front) return;
  for (let i = 0; i + 2 < front.length; i += 3) {
    hot.delete(front[i]); // yeniden ekle: Map sırası "en eski önce" kalsın
    hot.set(front[i], now);
  }
  if (hot.size > HOT_MAX_TILES) {
    let drop = hot.size - HOT_MAX_TILES;
    for (const k of hot.keys()) { hot.delete(k); if (--drop <= 0) break; }
  }
}

/**
 * Sıcak karoların "başka bir sahibe değen" kenarları (karo koordinatında [x0, y0, x1, y1]).
 * Süresi dolanlar haritadan silinir. view: { x0, y0, x1, y1 } (karo; null = sınırsız). maxSeg: çizgi üst sınırı.
 * Sahipsiz (0) komşu kenar sayılmaz: yalnızca iki gerçek sahip arasındaki sınır.
 */
export function hotEdges(hot, owner, width, height, now, view, maxSeg, ttl = HOT_TTL_MS) {
  const out = [];
  for (const [t, at] of hot) {
    if (now - at > ttl) { hot.delete(t); continue; }
    if (out.length >= maxSeg) continue; // yine de süresi dolanları temizlemeye devam
    const x = t % width;
    const y = (t / width) | 0;
    if (view && (x < view.x0 - 1 || x > view.x1 + 1 || y < view.y0 - 1 || y > view.y1 + 1)) continue;
    const a = owner[t];
    if (a === 0) continue;
    const edge = (n, e) => {
      const b = owner[n];
      if (b === 0 || b === a) return;
      out.push(e);
    };
    if (x + 1 < width) edge(t + 1, [x + 1, y, x + 1, y + 1]);
    if (y + 1 < height) edge(t + width, [x, y + 1, x + 1, y + 1]);
    // sol / üst kenar: komşu da sıcaksa o kendi sağ / alt kenarı olarak ekler (çift çizgi olmasın)
    if (x > 0 && !hot.has(t - 1)) edge(t - 1, [x, y, x, y + 1]);
    if (y > 0 && !hot.has(t - width)) edge(t - width, [x, y, x + 1, y]);
  }
  return out.length > maxSeg ? out.slice(0, maxSeg) : out;
}
