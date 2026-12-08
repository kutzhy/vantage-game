// =====================================================================
// VANTAGE: World PvP - server/clientHost.js
// İSTEMCİYİ SUNUCUDAN YAYINLA (Render'da tek servis): `npm run build` ile üretilen `dist` klasörü varsa Express
// onu statik olarak sunar; böylece oyun tarayıcıdan https://<servis>.onrender.com adresinde açılır ve socket.io
// AYNI adrese bağlanır (CORS / adres sorunu olmaz). `dist` yoksa hiçbir şey yapılmaz (yalnızca API sunucusu).
//
//   resolveClientDir(env, baseDir, fs) : dist klasörünün yolunu bulur (VANTAGE_CLIENT_DIR ile değiştirilebilir)
//   mountClient(app, express, opts)    : { mounted, dir, reason } döndürür
// =====================================================================
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** dist klasörünün mutlak yolu: VANTAGE_CLIENT_DIR varsa o, yoksa proje kökündeki dist. */
export function resolveClientDir(env = process.env, baseDir = HERE) {
  const custom = env.VANTAGE_CLIENT_DIR;
  if (custom && String(custom).trim()) return path.resolve(String(custom).trim());
  return path.resolve(baseDir, '..', 'dist');
}

/**
 * Express uygulamasına statik istemciyi bağlar. Yalnızca dist/index.html varsa bağlanır.
 * - index.html önbelleğe alınmaz (yeni sürüm hemen görünür); karma adlı varlıklar (assets/) 1 yıl önbelleğe alınır.
 * - /health ve /socket.io yolları etkilenmez (statik yalnızca var olan dosyalarda yanıt verir; joker yol YOK).
 * - Aynı uygulamaya ikinci kez bağlanmaz.
 */
export function mountClient(app, express, opts = {}) {
  const fsx = opts.fs || fs;
  const dir = opts.dir || resolveClientDir(opts.env || process.env);
  if (app.__vantageClientMounted) return { mounted: false, dir, reason: 'zaten bağlı' };
  let hasIndex = false;
  try {
    hasIndex = fsx.existsSync(path.join(dir, 'index.html'));
  } catch (_) { hasIndex = false; }
  if (!hasIndex) return { mounted: false, dir, reason: 'dist/index.html yok' };
  app.use(express.static(dir, {
    index: 'index.html',
    etag: true,
    maxAge: 0,
    setHeaders(res, filePath) {
      const rel = path.relative(dir, filePath).split(path.sep).join('/');
      if (/^assets\//.test(rel)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.__vantageClientMounted = true;
  return { mounted: true, dir, reason: 'ok' };
}
