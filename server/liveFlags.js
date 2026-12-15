// =====================================================================
// VANTAGE: World PvP - server/liveFlags.js
// Revizyon 86 (Bölüm 17, 2-B + 8-B): KILL SWITCH, BAKIM MODU, SÜRÜM EL SIKIŞMASI. Saf Node; Phaser / DOM yok.
//
// Hepsi ORTAM DEĞİŞKENİYLE yönetilir (yönetici uç noktası YOK: yeni saldırı yüzeyi açmamak için):
//   VANTAGE_FLAGS_OFF=ads,offers   : virgülle ayrılmış kapatılacak özellikler (varsayılan: hepsi AÇIK)
//   VANTAGE_MAINTENANCE=1          : bakım modu (yeni lobi + satın alma + ödüllü reklam reddedilir; giriş, hesap görüntüleme ve
//                                    DEVAM EDEN MAÇLAR serbest)
//   VANTAGE_MAINTENANCE_MSG=...    : oyuncuya gösterilecek kısa düz metin (en çok 120 karakter)
//   VANTAGE_MIN_CLIENT_VERSION=1.0.1 : bundan eski (ya da sürüm göndermeyen) istemci "GÜNCELLEME GEREKLİ" alır. Varsayılan BOŞ:
//                                    hiçbir istemci engellenmez.
//
// ANLIK DEĞİL: ortam değişkenini değiştirmek Render'da servisi yeniden başlatır. Kalıcı disk yoksa yeniden başlatma odaları ve hesapları
// SİLER (DEPLOYMENT.md). Bu yüzden bu anahtarlar "deploy'dan hızlı ve kodsuz"dur; gerçek anlık anahtar (yönetici ucu + kalıcı depo)
// yayın sonrası işidir.
//
// Özellikler (kapalıyken yalnızca YENİ eylem reddedilir; devam eden maç hiçbir bayrakla kesilmez):
//   offers : gelir ürünleri (Başlangıç / Haftalık / Maaş Kartı satın alımı, Arşiv)   ads    : ödüllü reklam talebi
//   ranked : yeni dereceli lobi                                                         shop   : Jeton harcayan mağaza alımları + paket satın alma
//   bombs  : YENİ bomba (havadaki bomba sürer)                                          link   : Google / Apple hesap bağlama
// "maintenance" bir özellik DEĞİL, ayrı anahtardır (VANTAGE_MAINTENANCE); VANTAGE_FLAGS_OFF içinde yazılırsa uyarıyla yok sayılır.
// =====================================================================

export const LIVE_FLAGS = Object.freeze(['offers', 'ads', 'ranked', 'shop', 'bombs', 'link']);
export const MAINTENANCE_MSG_MAX = 120;
export const DEFAULT_MAINTENANCE_MSG = 'Bakım yapılıyor. Kısa süre sonra tekrar denenebilir.';

/** 'x.y.z' (ön ek / sonek / eksik parça tolere edilir) -> [x, y, z] ya da null. */
export function parseVersion(v) {
  if (typeof v !== 'string' || v.length > 32) return null;
  const m = /^v?(\d{1,6})(?:\.(\d{1,6}))?(?:\.(\d{1,6}))?(?:[-+][0-9A-Za-z.-]*)?$/.exec(v.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)];
}

/** -1 / 0 / 1; çözülemezse null. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** Düz metin: kontrol karakterleri ve < > atılır, boşluklar sadeleşir, en çok MAINTENANCE_MSG_MAX karakter. */
export function cleanMessage(v) {
  let s = typeof v === 'string' ? v : '';
  s = s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > MAINTENANCE_MSG_MAX) s = `${s.slice(0, MAINTENANCE_MSG_MAX - 1)}…`;
  return s;
}

const truthy = (v) => /^(1|true|yes|on|evet)$/i.test(String(v === undefined ? '' : v).trim());

export class LiveFlags {
  /** @param {Record<string,string|undefined>} [env] */
  constructor(env = process.env) {
    this.warnings = [];
    this.off = new Set();
    const raw = env && env.VANTAGE_FLAGS_OFF ? String(env.VANTAGE_FLAGS_OFF) : '';
    for (const part of raw.split(',')) {
      const name = part.trim().toLowerCase();
      if (!name) continue;
      if (name === 'maintenance') {
        this.warnings.push('[canlı] VANTAGE_FLAGS_OFF içinde "maintenance" yok sayıldı: bakım için VANTAGE_MAINTENANCE=1 kullanın.');
      } else if (LIVE_FLAGS.includes(name)) {
        this.off.add(name);
      } else {
        this.warnings.push(`[canlı] VANTAGE_FLAGS_OFF içinde bilinmeyen özellik yok sayıldı: "${name.slice(0, 24)}".`);
      }
    }
    this.maintenance = truthy(env && env.VANTAGE_MAINTENANCE);
    this.message = cleanMessage(env && env.VANTAGE_MAINTENANCE_MSG) || DEFAULT_MAINTENANCE_MSG;
    const minRaw = env && env.VANTAGE_MIN_CLIENT_VERSION ? String(env.VANTAGE_MIN_CLIENT_VERSION).trim() : '';
    this.minVersion = null;
    if (minRaw) {
      const p = parseVersion(minRaw);
      if (p) this.minVersion = `${p[0]}.${p[1]}.${p[2]}`;
      else this.warnings.push('[canlı] VANTAGE_MIN_CLIENT_VERSION geçersiz (örnek: 1.0.1): yok sayıldı, hiçbir istemci engellenmez.'); // hatalı ayar kimseyi kilitlemez
    }
  }

  isOn(flag) { return !this.off.has(flag); }
  isMaintenance() { return this.maintenance; }

  /**
   * Yeni bir eylem reddedilmeli mi?
   * @param {string} flag LIVE_FLAGS'ten biri
   * @param {{maintenanceBlocks?:boolean}} [o] bakım modunda da reddedilsin mi (varsayılan true; bomba / bağlama gibi için false)
   * @returns {{ok:false, reason:'maintenance'|'feature_disabled', flag:string, message?:string}|null}
   */
  blocked(flag, o = {}) {
    const maintenanceBlocks = o.maintenanceBlocks !== false;
    if (maintenanceBlocks && this.maintenance) return { ok: false, reason: 'maintenance', flag, message: this.message };
    if (!this.isOn(flag)) return { ok: false, reason: 'feature_disabled', flag };
    return null;
  }

  /**
   * İstemci sürümü yeterli mi? minVersion yoksa HER ZAMAN ok. Varsa: sürümsüz / çözülemeyen / eski istemci reddedilir.
   * @returns {{ok:true}|{ok:false, reason:'update_required', minVersion:string}}
   */
  checkClient(clientVersion) {
    if (!this.minVersion) return { ok: true };
    const c = compareVersions(typeof clientVersion === 'string' ? clientVersion : '', this.minVersion);
    if (c === null || c < 0) return { ok: false, reason: 'update_required', minVersion: this.minVersion };
    return { ok: true };
  }

  /** İstemciye giden özet (hello cevabı): kapalı özellikler + bakım. Sürüm eşiği GİTMEZ (yalnızca reddedilenin cevabında). */
  view() {
    return { off: [...this.off].sort(), maintenance: { on: this.maintenance, msg: this.maintenance ? this.message : '' } };
  }

  describe() {
    const parts = [];
    if (this.off.size) parts.push(`kapalı özellikler: ${[...this.off].sort().join(', ')}`);
    if (this.maintenance) parts.push('BAKIM MODU AÇIK');
    if (this.minVersion) parts.push(`en düşük istemci sürümü: ${this.minVersion}`);
    return parts.length ? `[canlı] ${parts.join(' | ')}` : '[canlı] bayrak yok: tüm özellikler açık, bakım yok, sürüm engeli yok.';
  }
}
