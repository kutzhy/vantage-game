// =====================================================================
// VANTAGE: World PvP - server/ssv.js
// ADMOB SSV (Server-Side Verification, Revizyon 92). Google, ödüllü reklam bitince sunucumuza GET geri çağrısı yollar.
//   GET /ssv/admob?ad_network=..&ad_unit=..&custom_data=<nonce>&reward_amount=..&reward_item=..&timestamp=..
//                  &transaction_id=<hex>&user_id=<hesap kimliği>&signature=<ECDSA, web-safe base64>&key_id=<anahtar kimliği>
// Doğrulama: imzalanan içerik = sorgu dizgesinde "&signature=" ÖNCESİ kısım (olduğu gibi); imza ECDSA / SHA-256 (DER);
// açık anahtarlar AdMob anahtar sunucusundan alınır ve en çok 12 saat önbelleğe girer (Google: 24 saati AŞMA, anahtarlar döner).
// Akış (Google önerisi): ödül istemci tamamlanınca HEMEN verilir (database.claim ad_reward, nonce bekleyene yazılır);
// bu geri çağrı nonce'u doğrular. Süre içinde doğrulanmayan her ödül "ihlal" sayılır; günde 3 ihlalden sonra o hesaba reklam ödülü kapanır.
// `transaction_id` tekrar koruması: hesap başına son 100 işlem kimliği saklanır; aynı kimlik ikinci kez kabul edilmez.
// Etkinleştirme: VANTAGE_SSV=1 (ortam). Kapalıyken istemci nonce göndermez ve davranış R91 öncesiyle aynıdır.
// =====================================================================
import { createVerify } from 'crypto';

export const SSV_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
export const SSV_KEY_TTL_MS = 12 * 60 * 60 * 1000;
export const SSV_PENDING_MS = 5 * 60 * 1000;   // ödülden sonra doğrulama için beklenen en uzun süre
export const SSV_MAX_STRIKES = 3;               // günde bu kadar doğrulanamayan ödülden sonra reklam ödülü kapanır
export const SSV_MAX_PENDING = 20;
export const SSV_MAX_TX = 100;
const NONCE_RE = /^[a-f0-9]{16,64}$/;

export function validNonce(n) { return typeof n === 'string' && NONCE_RE.test(n); }

/** Ham sorgu dizgesini ayrıştırır: { params, content, signature, keyId } (imza yoksa null). */
export function parseSsvQuery(rawQuery) {
  const q = typeof rawQuery === 'string' ? rawQuery.replace(/^\?/, '') : '';
  const idx = q.indexOf('&signature=');
  if (idx < 0) return null;
  const content = q.slice(0, idx);
  const params = Object.fromEntries(new URLSearchParams(q));
  const signature = params.signature;
  const keyId = params.key_id;
  if (!signature || !keyId) return null;
  return { params, content, signature, keyId: String(keyId) };
}

function b64urlToBuffer(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** İmzayı verilen PEM açık anahtarla doğrular (ECDSA, SHA-256, DER). */
export function verifySignature(content, signature, pem) {
  try {
    const v = createVerify('SHA256');
    v.update(content);
    v.end();
    return v.verify(pem, b64urlToBuffer(signature));
  } catch (_) { return false; }
}

/** Açık anahtar önbelleği. fetchJson: () => Promise<{keys:[{keyId, pem}]}> (testte sahte). */
export class SsvKeyCache {
  constructor({ fetchJson, now = () => Date.now(), ttlMs = SSV_KEY_TTL_MS, minRefetchMs = 60000 } = {}) {
    this.fetchJson = fetchJson || defaultFetchKeys;
    this.now = now;
    this.ttlMs = Math.min(ttlMs, 24 * 60 * 60 * 1000);
    this.minRefetchMs = minRefetchMs;
    this.map = new Map();
    this.fetchedAt = 0;
    this.lastTry = -Infinity;
  }

  async _refresh() {
    this.lastTry = this.now();
    const data = await this.fetchJson();
    const list = data && Array.isArray(data.keys) ? data.keys : [];
    const m = new Map();
    for (const k of list) if (k && k.keyId !== undefined && typeof k.pem === 'string') m.set(String(k.keyId), k.pem);
    if (m.size > 0) { this.map = m; this.fetchedAt = this.now(); }
  }

  /** key_id -> PEM | null. Süre dolduysa ya da anahtar bilinmiyorsa (en çok dakikada bir) yeniler. */
  async get(keyId) {
    const t = this.now();
    const stale = t - this.fetchedAt > this.ttlMs;
    if ((stale || !this.map.has(keyId)) && t - this.lastTry >= this.minRefetchMs) {
      try { await this._refresh(); } catch (_) { /* eski önbellek kalır */ }
    }
    return this.map.get(keyId) || null;
  }
}

async function defaultFetchKeys() {
  const res = await fetch(SSV_KEYS_URL);
  if (!res.ok) throw new Error(`ssv keys ${res.status}`);
  return res.json();
}

/**
 * Express işleyicisi. 200 = işlendi (Google yeniden denemesin), 400 = imza / biçim hatalı.
 * @param {{keys:SsvKeyCache, store:{ssvConfirm:Function}, now?:()=>number}} o
 */
export function createSsvHandler({ keys, store, now = () => Date.now() }) {
  return async function ssvHandler(req, res) {
    try {
      const url = req.originalUrl || req.url || '';
      const raw = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
      const p = parseSsvQuery(raw);
      if (!p) return res.status(400).json({ ok: false, reason: 'bad_request' });
      const pem = await keys.get(p.keyId);
      if (!pem) return res.status(400).json({ ok: false, reason: 'unknown_key' });
      if (!verifySignature(p.content, p.signature, pem)) return res.status(400).json({ ok: false, reason: 'bad_signature' });
      const { user_id: userId, custom_data: nonce, transaction_id: txId } = p.params;
      if (!userId || !validNonce(nonce) || !txId || !/^[a-f0-9]{8,64}$/i.test(txId)) return res.status(200).json({ ok: false, reason: 'ignored' });
      const r = store.ssvConfirm(String(userId), nonce, String(txId).toLowerCase(), now());
      return res.status(200).json(r);
    } catch (_) {
      return res.status(500).json({ ok: false, reason: 'error' });
    }
  };
}
