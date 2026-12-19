// =====================================================================
// VANTAGE: World PvP - js/utils/CrashGuard.js
// Revizyon 84 (Bölüm 15, 9-B): İSTEMCİDE GLOBAL HATA YAKALAMA.
//   - window 'error' ve 'unhandledrejection' dinlenir; hata CİHAZDA saklanır (son 20, localStorage). AĞA HİÇBİR ŞEY GİTMEZ.
//   - Tek tük hata oyunu durdurmaz (yalnızca kaydedilir). Sakin "BEKLENMEYEN HATA" ekranı yalnızca:
//       a) oyun ayağa kalkmadan (markReady öncesi) hata olursa  ya da
//       b) 5 sn içinde 3 ayrı hata gelirse (döngü / bozuk durum).
//   - Ekran düz DOM'dur (Phaser çökmüş olsa bile çıkar): mat koyu zemin, açık yazı, 48 px mekanik düğme, animasyon YOK
//     (yanıp sönme / parıltı / hareket yok; "Hareketi azalt" ile uyumlu).
//   - Kayıt Ayarlar > PERFORMANS > HATA KAYDI'ndan kopyalanır / temizlenir.
// Saf mantık (okuma, biçim, eşik) test edilebilir; DOM yalnızca doc verilirse kurulur.
// =====================================================================
export const CRASH_LOG_KEY = 'vantage_crashlog_v1';
export const CRASH_LOG_MAX = 20;
export const CRASH_FATAL_COUNT = 3;
export const CRASH_FATAL_WINDOW_MS = 5000;
const MSG_MAX = 200;
const STACK_MAX = 360;

/** Zararsız / gürültü hatalar: kaydedilir ama ekranı tetiklemez. */
export function isIgnorable(msg) {
  const m = String(msg || '');
  return /ResizeObserver loop/i.test(m) || /^Script error\.?$/i.test(m);
}

/** Gizli olabilecek uzun onaltılı diziler ve adres kökleri temizlenir, uzunluk kısaltılır. */
export function cleanText(v, max) {
  let s = String(v === undefined || v === null ? '' : v);
  s = s.replace(/https?:\/\/[^\s)'"]*\//g, '');         // adres kökü: yalnız dosya adı kalır
  s = s.replace(/\b[0-9a-fA-F]{24,}\b/g, '[gizli]');     // hesap anahtarı / kurtarma özeti benzeri uzun diziler
  s = s.replace(/\?[^\s)'"]*/g, '');                      // sorgu dizeleri
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function cleanStack(st) {
  if (typeof st !== 'string' || !st) return '';
  const lines = st.split('\n').slice(0, 4).map((l) => cleanText(l, 140));
  return cleanText(lines.join(' | '), STACK_MAX);
}

export function makeEntry(kind, err, extra = {}, now = Date.now()) {
  const e = err && typeof err === 'object' ? err : null;
  const msg = e ? (e.message || e.reason || String(err)) : String(err === undefined ? '' : err);
  return {
    t: now,
    kind: kind === 'promise' ? 'promise' : 'error',
    msg: cleanText(msg, MSG_MAX),
    at: cleanText(extra.at || '', 80),
    stack: cleanStack(e && typeof e.stack === 'string' ? e.stack : ''),
    ready: extra.ready === false ? false : true,
  };
}

function safeParse(raw) {
  try {
    const a = JSON.parse(raw);
    return Array.isArray(a) ? a.filter((x) => x && typeof x.msg === 'string' && Number.isFinite(x.t)).slice(-CRASH_LOG_MAX) : [];
  } catch (_) { return []; }
}

export function readCrashLog(storage) {
  try { return storage && storage.getItem ? safeParse(storage.getItem(CRASH_LOG_KEY)) : []; } catch (_) { return []; }
}

export function appendCrash(storage, entry) {
  const list = readCrashLog(storage);
  list.push(entry);
  const keep = list.slice(-CRASH_LOG_MAX);
  try { if (storage && storage.setItem) storage.setItem(CRASH_LOG_KEY, JSON.stringify(keep)); } catch (_) { /* dolu / kapalı depo: sessiz */ }
  return keep;
}

export function clearCrashLog(storage) {
  try {
    if (!storage) return;
    if (storage.removeItem) storage.removeItem(CRASH_LOG_KEY);
    else if (storage.setItem) storage.setItem(CRASH_LOG_KEY, '[]');
  } catch (_) { /* yok say */ }
}

function pad2(n) { return String(n).padStart(2, '0'); }
export function stamp(t) {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`;
}

/** Kopyalanacak düz metin. */
export function formatCrashLog(list, version = '') {
  const arr = Array.isArray(list) ? list : [];
  if (!arr.length) return 'Hata kaydı boş.';
  const head = `VANTAGE hata kaydı${version ? ` v${version}` : ''} - ${arr.length} kayıt`;
  const rows = arr.map((e, i) => `${i + 1}. [${stamp(e.t)}] ${e.kind}${e.ready === false ? ' (açılışta)' : ''}: ${e.msg}${e.at ? ` @ ${e.at}` : ''}${e.stack ? `\n   ${e.stack}` : ''}`);
  return [head, ...rows].join('\n');
}

/** Son penceredeki hata sayısı eşiği aştı mı? times: zaman damgaları. */
export function shouldShowFatal(times, now, count = CRASH_FATAL_COUNT, windowMs = CRASH_FATAL_WINDOW_MS) {
  return (Array.isArray(times) ? times : []).filter((t) => now - t <= windowMs).length >= count;
}

// ---------------------------------------------------------------- DOM ekranı
const FATAL_ID = 'vantage-crash';

/** Sakin hata ekranı: mat zemin, açık yazı, tek düğme. Animasyon / geçiş / gölge yok. */
export function buildFatalScreen(doc, onReload) {
  if (!doc || !doc.body || typeof doc.createElement !== 'function') return null;
  const old = doc.getElementById && doc.getElementById(FATAL_ID);
  if (old) return old;
  const box = doc.createElement('div');
  box.id = FATAL_ID;
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-label', 'Beklenmeyen hata');
  box.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;background:#070b10;color:#e6ebf0;' +
    'display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;' +
    'font-family:Rajdhani,Arial,sans-serif;text-align:center;';
  const h = doc.createElement('div');
  h.textContent = 'BEKLENMEYEN HATA';
  h.style.cssText = 'font-size:20px;font-weight:700;letter-spacing:2px;margin-bottom:10px;';
  const p = doc.createElement('div');
  p.textContent = 'Oyunda bir sorun oluştu. Menüye dönülüp devam edilebilir. Hata ayrıntısı bu cihazda kayıtlıdır: Ayarlar > Performans > Hata kaydı.';
  p.style.cssText = 'font-size:14px;line-height:1.4;max-width:420px;color:#aab4be;margin-bottom:16px;';
  const b = doc.createElement('button');
  b.type = 'button';
  b.textContent = 'MENÜYE DÖN';
  b.style.cssText = 'min-width:200px;min-height:48px;padding:0 20px;font-family:inherit;font-size:16px;font-weight:700;letter-spacing:1px;' +
    'background:#2a3440;color:#e6ebf0;border:2px solid #56626f;border-radius:2px;cursor:pointer;';
  b.addEventListener('click', () => { try { onReload(); } catch (_) { /* yok say */ } });
  box.appendChild(h); box.appendChild(p); box.appendChild(b);
  doc.body.appendChild(box);
  return box;
}

/**
 * Dinleyicileri kurar. win/doc/storage enjekte edilir (test için).
 * @returns {{markReady:()=>void, record:Function, showFatal:()=>boolean, dispose:()=>void, isFatalShown:()=>boolean}}
 */
export function installCrashGuard({ win, doc, storage, reload, now = () => Date.now() } = {}) {
  const times = [];
  let ready = false;
  let shown = false;
  let lastKey = '';
  let lastAt = 0;

  const doReload = reload || (() => { if (win && win.location && typeof win.location.reload === 'function') win.location.reload(); });

  function showFatal() {
    if (shown) return true;
    const el = buildFatalScreen(doc, doReload);
    shown = !!el;
    return shown;
  }

  function record(kind, err, extra = {}) {
    const t = now();
    const entry = makeEntry(kind, err, { ...extra, ready }, t);
    const key = `${entry.kind}|${entry.msg}`;
    if (key === lastKey && t - lastAt < 300) return entry; // aynı hatanın ardışık tekrarı: yutulur (kayıt seli olmasın)
    lastKey = key; lastAt = t;
    appendCrash(storage, entry);
    if (isIgnorable(entry.msg)) return entry;
    times.push(t);
    while (times.length > 10) times.shift();
    if (!ready || shouldShowFatal(times, t)) showFatal();
    return entry;
  }

  const onError = (ev) => {
    // Kaynak yükleme hataları (img/script) window.error'a hedefli gelir: ev.error yoktur ve ev.target pencere değildir
    if (ev && ev.target && ev.target !== win && !ev.error) return;
    const at = ev && ev.filename ? `${String(ev.filename).split('/').pop().split('?')[0]}:${ev.lineno || 0}` : '';
    record('error', (ev && ev.error) || (ev && ev.message) || 'error', { at });
  };
  const onRejection = (ev) => record('promise', ev && ev.reason !== undefined ? ev.reason : 'unhandledrejection');

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('error', onError);
    win.addEventListener('unhandledrejection', onRejection);
  }

  /** Yalnız kayıt (ekran açmaz): beklenen / önemsiz hatalar için (Revizyon B1: yazı tipi doğrulaması). */
  function log(kind, err, extra = {}) {
    const entry = makeEntry(kind, err, { ...extra, ready }, now());
    appendCrash(storage, entry);
    return entry;
  }

  return {
    markReady() { ready = true; },
    record,
    log,
    showFatal,
    isFatalShown: () => shown,
    dispose() {
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('error', onError);
        win.removeEventListener('unhandledrejection', onRejection);
      }
    },
  };
}

/**
 * Açılışı korur (Revizyon B1; main.js boot()).
 *  - loadFonts patlarsa: yalnız KAYIT düşülür, oyun yine başlar (yazı tipleri paketin içinde; bu adım yalnız doğrulamadır).
 *  - start() (Phaser oyununun kurulumu) patlarsa: hata kaydı + sakin hata ekranı + açılış ekranı kapanır; sonsuz açılış ekranı kalmaz.
 * @param {{loadFonts:()=>Promise<any>, start:()=>void, guard:{log:Function, record:Function, showFatal:Function}, hideBoot:()=>void}} o
 * @returns {Promise<boolean>} oyun başladı mı
 */
export async function guardedBoot({ loadFonts, start, guard, hideBoot }) {
  try {
    await loadFonts();
  } catch (err) {
    try { guard.log('boot', err, { at: 'loadFonts' }); } catch (_) { /* yok say */ }
  }
  try {
    start();
    return true;
  } catch (err) {
    try { guard.record('boot', err, { at: 'start' }); } catch (_) { /* yok say */ }
    try { guard.showFatal(); } catch (_) { /* yok say */ }
    try { hideBoot(); } catch (_) { /* yok say */ }
    return false;
  }
}
