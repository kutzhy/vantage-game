// =====================================================================
// VANTAGE: World PvP - js/data/settings.js
// CİHAZ AYARLARI VERİSİ (Revizyon 35). Saf veri / hesap; Phaser ve tarayıcı yok, bu yüzden testlenebilir.
//
//   SETTINGS_DEFAULTS     : her ayarın varsayılanı
//   SETTING_OPTIONS       : seçenekli ayarların izinli değerleri ve Türkçe etiketleri
//   normalizeSettings(raw): bozuk / eksik / yabancı alanları temizler, her zaman geçerli bir ayar nesnesi döndürür
//   QUALITY_PROFILES      : Düşük / Orta / Yüksek kalite tablosu (oyundaki TÜM görsel kollar buradan okunur)
//   detectQuality(env)    : "Otomatik" için cihaz sınıfı (bellek / çekirdek / piksel yoğunluğu)
//   resolveEffective(s, env, gov) : kullanıcı ayarı + GÜÇ MODU + ısı koruması => uygulanan değerler
//   POWER_MODES / powerLocks      : Revizyon 52 "tek tuşla ayar yönetimi": YÜKSEK PERFORMANS / DENGELİ / PİL TASARRUFU
//   FrameLimiter          : FPS sınırı (kare atlama); Phaser'a bağımlı değil
//   HeatGovernor          : ısı koruması (kare süresi izler, uzun oyunda kaliteyi bir kademe düşürür)
// =====================================================================

export const QUALITY_LEVELS = Object.freeze(['low', 'medium', 'high']);
export const QUALITY_CHOICES = Object.freeze(['auto', 'low', 'medium', 'high']);
/** Revizyon 52: GÜÇ MODU (eski "Pil tasarrufu" aç/kapa yerine). Kullanıcının kalite / FPS seçimi SAKLI kalır, mod yalnızca üstüne biner. */
export const POWER_MODES = Object.freeze(['performance', 'balanced', 'saver']);

/** Ayarın değeri bu listeden biri olmalıdır; değilse varsayılan kullanılır. */
export const SETTING_OPTIONS = Object.freeze({
  quality: Object.freeze([
    ['auto', 'OTOMATİK'], ['low', 'DÜŞÜK'], ['medium', 'ORTA'], ['high', 'YÜKSEK'],
  ]),
  powerMode: Object.freeze([['performance', 'YÜKSEK PERFORMANS'], ['balanced', 'DENGELİ'], ['saver', 'PİL TASARRUFU']]),
  fpsLimit: Object.freeze([[30, '30'], [45, '45'], [60, '60'], [90, '90'], [120, '120']]),
  resolution: Object.freeze([['auto', 'OTOMATİK'], ['low', 'DÜŞÜK'], ['normal', 'NORMAL'], ['high', 'YÜKSEK']]),
  textSize: Object.freeze([['small', 'KÜÇÜK'], ['normal', 'NORMAL'], ['large', 'BÜYÜK'], ['xlarge', 'ÇOK BÜYÜK']]),
  hudSize: Object.freeze([['small', 'KÜÇÜK'], ['normal', 'NORMAL'], ['large', 'BÜYÜK']]),
  colorblind: Object.freeze([['off', 'KAPALI'], ['protan', 'KIRMIZI ZAYIF'], ['deutan', 'YEŞİL ZAYIF'], ['tritan', 'MAVİ ZAYIF']]),
  haptics: Object.freeze([['off', 'KAPALI'], ['low', 'HAFİF'], ['normal', 'NORMAL'], ['strong', 'GÜÇLÜ']]),
  shake: Object.freeze([['off', 'KAPALI'], ['low', 'HAFİF'], ['normal', 'NORMAL']]), // Revizyon 62: ekran sarsıntısı şiddeti
  defaultAttack: Object.freeze([[10, '25 KARE'], [25, '60 KARE'], [35, '120 KARE'], [50, '200 KARE'], [75, '320 KARE']]), // Revizyon 41: kimlik = eski %, değer = kare paketi
  bigAttackAt: Object.freeze([[50, '%50 VE ÜZERİ'], [75, '%75']]),
  bigSpend: Object.freeze([[0, 'KAPALI'], [200, '200+ JETON'], [500, '500+ JETON'], [1000, '1.000+ JETON']]),
});

/** Ekran sarsıntısı şiddeti çarpanı (Ayarlar > Sarsıntı Şiddeti). Hareketi azalt / pil tasarrufu ayrıca sarsıntıyı kapatır. */
const SHAKE_LEVEL = Object.freeze({ off: 0, low: 0.5, normal: 1 });

export const SETTINGS_DEFAULTS = Object.freeze({
  // GRAFİK
  quality: 'auto',
  resolution: 'auto',
  // PERFORMANS
  fpsLimit: 60,
  powerMode: 'balanced',
  batterySaver: false, // TÜRETİLMİŞ: powerMode === 'saver' (eski kayıtlar / okuyucular için; yazılmaz, normalizeSettings her zaman yeniden hesaplar)
  heatProtection: true,
  dataSaver: false,
  keepAwake: true,
  // SES (üç kanal: AudioManager saklar; burada yalnızca ekranın okuması için yer tutucu yoktur)
  // OYNANIŞ
  haptics: 'normal',
  shake: 'normal',
  defaultAttack: 25,
  confirmBigAttack: false,
  bigAttackAt: 75,
  bigSpend: 500,
  // ERİŞİLEBİLİRLİK
  textSize: 'normal',
  hudSize: 'normal',
  colorblind: 'off',
  reduceMotion: false,
  // SOSYAL (Revizyon 70)
  profanityFilter: true,
});

const BOOL_KEYS = Object.freeze(['heatProtection', 'dataSaver', 'keepAwake', 'confirmBigAttack', 'reduceMotion', 'profanityFilter']);
const CHOICE_KEYS = Object.freeze(Object.keys(SETTING_OPTIONS));

/** Bozuk girdiyi geçerli bir ayar nesnesine çevirir (bilinmeyen alan atılır). */
export function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...SETTINGS_DEFAULTS };
  for (const k of BOOL_KEYS) if (typeof src[k] === 'boolean') out[k] = src[k];
  for (const k of CHOICE_KEYS) {
    const allowed = SETTING_OPTIONS[k].map((o) => o[0]);
    if (allowed.includes(src[k])) out[k] = src[k];
  }
  // Revizyon 52: eski kayıtlarda yalnızca batterySaver:true vardı -> PİL TASARRUFU modu. powerMode geçerliyse o kazanır.
  if (!POWER_MODES.includes(src.powerMode) && src.batterySaver === true) out.powerMode = 'saver';
  out.batterySaver = out.powerMode === 'saver';
  return out;
}

/** Tek bir ayarın izinli olup olmadığı (arayüz ve servis kullanır). */
export function isValidSetting(key, value) {
  if (key === 'batterySaver') return typeof value === 'boolean'; // eski anahtar: GameSettings.set powerMode'a çevirir
  if (BOOL_KEYS.includes(key)) return typeof value === 'boolean';
  if (CHOICE_KEYS.includes(key)) return SETTING_OPTIONS[key].some((o) => o[0] === value);
  return false;
}

export function optionLabel(key, value) {
  const o = (SETTING_OPTIONS[key] || []).find((x) => x[0] === value);
  return o ? o[1] : String(value);
}

// ---------------------------------------------------------------------
// KALİTE TABLOSU. Oyundaki her görsel kol buradan okunur; her alanın nerede kullanıldığı yanındadır.
// ---------------------------------------------------------------------
export const QUALITY_PROFILES = Object.freeze({
  low: Object.freeze({
    id: 'low',
    sfxVoices: 6,           // Revizyon 78: eşzamanlı efekt sesi sınırı (AudioManager.setVoiceCap); T0 / T1 sesleri +2 aşabilir, 'click' muaf
    mapMaxDetail: 1,        // MapRenderer.setDetail üst sınırı (0 yalnızca bölgeler, 1 ve 2 + kıyı köpüğü)
    mapBudgetMs: 3,         // harita parçalarını (chunk) kare başına boyama zaman bütçesi (ms)
    titleMap: false,        // giriş ekranında canlı dünya haritası (düşük profilde kamuflaj zemin; bellek / işlemci tasarrufu)
    foamPulseMs: 0,         // köpük nabzı: 0 = statik, aksi halde en sık bu aralıkla güncellenir
    borderRefreshMs: 200,   // dinamik harita katmanlarının (kara + halka) tuvale yükleme aralığı
    fxScale: 0.35,          // eşzamanlı efekt üst sınırlarının çarpanı (Effects MAX_*)
    trackPoints: 14,        // bomba füze izi nokta sayısı
    shakeScale: 0.5,        // ekran sarsıntısı çarpanı
    flameMs: 90,            // alev çerçeve animasyonu en sık bu aralıkla
    textRes: 1,             // yazı çözünürlüğü (Phaser Text resolution)
    uiAnim: 0.6,            // geçiş / tween süre çarpanı (kısa = hızlı, ucuz)
    previewFx: 0.4,         // Mağaza / Envanter efekt önizleme yoğunluğu
    backdropAnim: false,    // menü arka planı animasyonu
    softShadows: false,     // panel / plaka gölgeleri
    buildingFxCap: 0,       // bina canlılık katmanı (BuildingFx): aynı anda animasyonlu bina sayısı; 0 = KAPALI
    buildingFxMs: 1000,     // ... yenileme aralığı (ms)
    frontlineCap: 0,        // Revizyon 54: canlı cephe (Frontline.js) aynı anda görünen birlik sayısı; 0 = KAPALI
  }),
  medium: Object.freeze({
    id: 'medium',
    sfxVoices: 10,           // Revizyon 78: eşzamanlı efekt sesi sınırı (AudioManager.setVoiceCap); T0 / T1 sesleri +2 aşabilir, 'click' muaf
    mapMaxDetail: 2,
    mapBudgetMs: 5,
    titleMap: true,
    foamPulseMs: 120,
    borderRefreshMs: 130,
    fxScale: 0.7,
    trackPoints: 22,
    shakeScale: 0.8,
    flameMs: 45,
    textRes: 1.5,
    uiAnim: 0.85,
    previewFx: 0.7,
    backdropAnim: false,
    softShadows: true,
    buildingFxCap: 10,
    buildingFxMs: 220,
    frontlineCap: 16,
  }),
  high: Object.freeze({
    id: 'high',
    sfxVoices: 16,           // Revizyon 78: eşzamanlı efekt sesi sınırı (AudioManager.setVoiceCap); T0 / T1 sesleri +2 aşabilir, 'click' muaf
    mapMaxDetail: 2,
    mapBudgetMs: 8,
    titleMap: true,
    foamPulseMs: 1,         // her kare
    borderRefreshMs: 90,
    fxScale: 1,
    trackPoints: 28,
    shakeScale: 1,
    flameMs: 0,             // her kare
    textRes: 2,             // (cihaz piksel yoğunluğuyla sınırlanır)
    uiAnim: 1,
    previewFx: 1,
    backdropAnim: true,
    softShadows: true,
    buildingFxCap: 24,
    buildingFxMs: 140,
    frontlineCap: 40,
  }),
});

/**
 * "Otomatik" kalite: cihaz sınıfını tahmin eder. Tarayıcı bilgisi yoksa ORTA.
 * Revizyon 81: iOS'ta (Safari navigator.deviceMemory vermez) bellek bilgisi yokken çekirdek sayısına bakılır:
 * >= 6 Yüksek, >= 4 Orta, < 4 Düşük; çekirdek bilgisi de yoksa Orta. Android / diğer cihazların mantığı DEĞİŞMEDİ.
 * @param {{memoryGb?:number, cores?:number, dpr?:number, width?:number, height?:number, ios?:boolean}} env
 */
export function detectQuality(env = {}) {
  const mem = Number.isFinite(env.memoryGb) ? env.memoryGb : null;
  const cores = Number.isFinite(env.cores) ? env.cores : null;
  const px = (Number.isFinite(env.width) && Number.isFinite(env.height) ? env.width * env.height : 0) * Math.pow(env.dpr || 1, 2);
  if (mem === null && cores === null) return 'medium';
  if (env.ios === true && mem === null) {
    if (cores >= 6 && px < 9_000_000) return 'high';
    return cores >= 4 ? 'medium' : 'low';
  }
  if ((mem !== null && mem <= 2) || (cores !== null && cores <= 4)) return 'low';
  if ((mem !== null && mem >= 6) && (cores === null || cores >= 8) && px < 9_000_000) return 'high';
  return 'medium';
}

const LEVEL_INDEX = Object.freeze({ low: 0, medium: 1, high: 2 });
const clampLevel = (i) => QUALITY_LEVELS[Math.max(0, Math.min(2, i))];

/** Piksel yoğunluğu sınırı: Yüksek yazı çözünürlüğü cihazın yoğunluğunu aşmaz. */
function textResFor(profile, resolution, dpr) {
  const dprC = Math.max(1, Math.min(2, dpr || 1));
  const map = { low: 1, normal: 1.5, high: 2 };
  const base = resolution === 'auto' ? profile.textRes : map[resolution] ?? profile.textRes;
  return Math.max(1, Math.min(base, Math.max(1.5, dprC)));
}

export const TEXT_SCALE = Object.freeze({ small: 0.9, normal: 1, large: 1.12, xlarge: 1.25 });
export const HUD_SCALE = Object.freeze({ small: 0.88, normal: 1, large: 1.15 });

/** Pil tasarrufunda parçacık / efekt üst sınırları (kalite tablosunun ÜSTÜNE biner; en az 1 efekt kalır, bkz. Effects.cap). */
export const SAVER = Object.freeze({ fxScale: 0.2, trackPoints: 8, previewFx: 0.3 });
/** Yüksek performansta bina canlılığı tavanı (yalnızca Yüksek kalitede). */
export const PERF_BUILDING_FX = Object.freeze({ cap: 32, ms: 110 });
/** Yüksek performansta (Yüksek kalitede) canlı cephe birlik tavanı (Revizyon 54). */
export const PERF_FRONTLINE_CAP = 48;

/**
 * GÜÇ MODU KİLİTLERİ (Revizyon 52): mod açıkken Ayarlar'da kalite / FPS satırları bu değere kilitli GÖSTERİLİR (null = serbest).
 * Kullanıcının kendi seçimi (`quality`, `fpsLimit`) DEĞİŞMEZ; mod "dengeli"ye dönünce olduğu gibi geri gelir.
 *   saver       : kalite DÜŞÜK, FPS 30
 *   performance : kalite YÜKSEK, FPS en az 60 (kullanıcı 90 / 120 seçtiyse o)
 *   balanced    : kilit yok
 */
export function powerLocks(settings) {
  const s = normalizeSettings(settings);
  if (s.powerMode === 'saver') return { quality: 'low', fpsLimit: 30 };
  if (s.powerMode === 'performance') return { quality: 'high', fpsLimit: Math.max(60, s.fpsLimit) };
  return { quality: null, fpsLimit: null };
}

/**
 * UYGULANAN değerler: kullanıcı ayarı + GÜÇ MODU + ısı koruması (kalite düşürme) birleşimi.
 *   - PİL TASARRUFU: kalite DÜŞÜK, FPS en çok 30, bina animasyonları KAPALI, sarsıntı yok, parçacık üst sınırı çok düşük
 *     (fxScale 0.2, iz noktası 8), alev / nabız / köpük animasyonu yok. Müziği AudioManager.setSaver kapatır (yalnızca hayati sesler kalır).
 *   - YÜKSEK PERFORMANS: kalite YÜKSEK, FPS en az 60, bina animasyonu tavanı 32 (Yüksek kalitede).
 *   - DENGELİ: kullanıcının kalite / FPS seçimi aynen.
 *   - Isı koruması (HeatGovernor): `gov.steps` kademe kalite düşer (en az DÜŞÜK); `gov.fpsCap` varsa FPS onunla sınırlanır (her modda).
 *   - Hareketi azalt: sarsıntı yok, geçişler çok kısa, alev / nabız animasyonu ve bina animasyonu yok.
 * @param {object} settings normalizeSettings çıktısı
 * @param {{memoryGb?:number, cores?:number, dpr?:number, width?:number, height?:number}} env
 * @param {{steps?:number, fpsCap?:number|null}} gov
 */
export function resolveEffective(settings, env = {}, gov = {}) {
  const s = normalizeSettings(settings);
  const mode = s.powerMode;
  const saver = mode === 'saver';
  const perf = mode === 'performance';
  const chosen = perf ? 'high' : s.quality === 'auto' ? detectQuality(env) : s.quality;
  let idx = LEVEL_INDEX[chosen];
  if (saver) idx = 0;
  idx -= Math.max(0, Math.floor(gov.steps || 0));
  const level = clampLevel(idx);
  const base = QUALITY_PROFILES[level];

  let fps = s.fpsLimit;
  if (saver) fps = Math.min(fps, 30);
  if (perf) fps = Math.max(fps, 60);
  if (gov.fpsCap) fps = Math.min(fps, gov.fpsCap);

  const calm = s.reduceMotion || saver;
  const perfFx = perf && level === 'high';
  const profile = {
    ...base,
    shakeScale: calm ? 0 : base.shakeScale * (SHAKE_LEVEL[s.shake] ?? 1),
    uiAnim: s.reduceMotion ? 0.25 : base.uiAnim,
    flameMs: calm ? 0 : base.flameMs,
    flameAnimated: !calm,
    foamPulseMs: calm ? 0 : base.foamPulseMs,
    backdropAnim: calm ? false : base.backdropAnim,
    textRes: textResFor(base, s.resolution, env.dpr),
    fxScale: saver ? Math.min(base.fxScale, SAVER.fxScale) : base.fxScale,
    trackPoints: saver ? Math.min(base.trackPoints, SAVER.trackPoints) : base.trackPoints,
    previewFx: saver ? Math.min(base.previewFx, SAVER.previewFx) : base.previewFx,
    buildingFxCap: calm ? 0 : perfFx ? PERF_BUILDING_FX.cap : base.buildingFxCap,
    buildingFxMs: calm ? 1000 : perfFx ? PERF_BUILDING_FX.ms : base.buildingFxMs,
    frontlineCap: calm ? 0 : perfFx ? PERF_FRONTLINE_CAP : base.frontlineCap, // Revizyon 54: pil tasarrufu / hareketi azalt = KAPALI
  };
  return {
    level,
    chosen,
    profile,
    fps,
    textScale: TEXT_SCALE[s.textSize],
    hudScale: HUD_SCALE[s.hudSize],
    reduceMotion: s.reduceMotion,
    powerMode: mode,
    batterySaver: saver,
    dataSaver: s.dataSaver,
    downgraded: level !== chosen,
    locks: powerLocks(s),
  };
}

// ---------------------------------------------------------------------
// FPS SINIRI (kare atlama). Phaser'ın döngüsüne bağlanan sarmalayıcı gerçek zamanı verir; mantık burada.
//   tick(now) -> { run:boolean, delta:number }  run=false ise o kare ATLANIR; delta, atlanan karelerle birikmiş süredir
//   (böylece oyun mantığı / animasyonlar yavaşlamaz).
// ---------------------------------------------------------------------
export class FrameLimiter {
  constructor(fps = 60) {
    this.setFps(fps);
    this.last = null;
    this.acc = 0;
    this.prev = null;
  }

  setFps(fps) {
    const f = Number.isFinite(fps) ? Math.max(10, Math.min(240, fps)) : 60;
    this.fps = f;
    this.interval = 1000 / f;
    this.next = null; // hedef değişti: zamanlama yeniden başlar
  }

  /**
   * Zamanlamalı sınırlama: bir sonraki hedef an `next` tutulur ve her çalışan karede bir aralık ileri alınır. Böylece 120 Hz
   * ekranda 45 FPS gibi katlı olmayan hedefler de ortalamada tutturulur (her karede "son çalışandan beri" bakılsaydı 40'a düşerdi).
   * 2 ms pay: ekranın küçük zamanlama sapmaları bir kareyi kaçırmasın.
   */
  tick(now) {
    if (this.prev !== null) this.acc += Math.max(0, now - this.prev);
    this.prev = now;
    if (this.next === null || now >= this.next - 2) {
      const first = this.next === null;
      const delta = first ? 16 : this.acc;
      let next = (first ? now : this.next) + this.interval;
      if (now - next > this.interval) next = now + this.interval; // uzun takılma: yetişmeye çalışma (kare patlaması olmasın)
      this.next = next;
      this.last = now;
      this.acc = 0;
      return { run: true, delta: Math.max(1, Math.min(250, delta)) };
    }
    return { run: false, delta: 0 };
  }
}

// ---------------------------------------------------------------------
// ISI KORUMASI. Cihaz sıcaklığı tarayıcıdan okunamaz; bu yüzden iki VEKİL sinyal izlenir:
//   (1) kare süresi sürekli hedefin çok üstündeyse (cihaz zorlanıyor / kısılıyor olabilir) kalite bir kademe düşer;
//   (2) kesintisiz oyun süresi uzadıkça (varsayılan 15 dk) FPS sınırı 45'e, 30 dk'da 30'a iner.
// Kalite kademesi yalnızca DÜŞER (oyun içinde dalgalanma / titreme olmaz); Ayarlar'da kapatılabilir.
// ---------------------------------------------------------------------
export const HEAT = Object.freeze({
  slowFactor: 1.35,      // ortalama kare süresi hedefin bu katını aşarsa "yavaş"
  slowWindowMs: 6000,    // bu kadar sürekli yavaşsa bir kademe düş
  cooldownMs: 15000,     // iki düşüş arası en az süre
  maxSteps: 2,
  fps45AfterMs: 15 * 60 * 1000,
  fps30AfterMs: 30 * 60 * 1000,
});

export class HeatGovernor {
  constructor(opts = {}) {
    this.cfg = { ...HEAT, ...opts };
    this.reset();
  }

  reset() {
    this.steps = 0;
    this.fpsCap = null;
    this.ema = 0;
    this.slowSince = null;
    this.lastDrop = -Infinity;
    this.playStart = null;
  }

  /** Maç / oyun sahnesi açıldığında çağrılır (uzun oyun sayacı başlar). */
  startPlay(now) {
    this.playStart = now;
    this.slowSince = null;
  }

  stopPlay() {
    this.playStart = null;
    this.slowSince = null;
  }

  /**
   * @param {number} now ms
   * @param {number} frameMs son kare süresi
   * @param {number} targetFps kullanıcının hedef FPS'i
   * @returns {boolean} etkin değerler değişti mi
   */
  update(now, frameMs, targetFps) {
    if (this.playStart === null) return false;
    let changed = false;
    const target = 1000 / Math.max(10, targetFps || 60);
    const f = Math.max(0, Math.min(500, frameMs || 0));
    this.ema = this.ema === 0 ? f : this.ema * 0.95 + f * 0.05;
    if (this.ema > target * this.cfg.slowFactor) {
      if (this.slowSince === null) this.slowSince = now;
      if (now - this.slowSince >= this.cfg.slowWindowMs && now - this.lastDrop >= this.cfg.cooldownMs && this.steps < this.cfg.maxSteps) {
        this.steps += 1;
        this.lastDrop = now;
        this.slowSince = null;
        this.ema = 0;
        changed = true;
      }
    } else {
      this.slowSince = null;
    }
    const played = now - this.playStart;
    const cap = played >= this.cfg.fps30AfterMs ? 30 : played >= this.cfg.fps45AfterMs ? 45 : null;
    if (cap !== this.fpsCap) {
      this.fpsCap = cap;
      changed = true;
    }
    return changed;
  }
}
