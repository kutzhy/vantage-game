// =====================================================================
// VANTAGE: World PvP - js/utils/Haptics.js
// Titreşim geri bildirimi.
//
//   - Mobilde (Capacitor yerel uygulama) @capacitor/haptics kullanılır.
//     Paket ilk kullanımda tembel (lazy) yüklenir; web derlemesini şişirmez.
//   - Tarayıcıda navigator.vibrate varsa (Android Chrome) onunla yedeklenir;
//     yoksa (masaüstü / iOS Safari) sessizce hiçbir şey yapmaz.
//   - Seviye ayar servisinde (GameSettings, 'vantage_settings_v1') saklanır; bu sınıf kendi depolama anahtarı TUTMAZ (Revizyon 80).
//   - Çok sık çağrılar kısıtlanır (fetih yağmurunda titreşim spamı olmaz).
//
//   attachToWorld(world): oyun olaylarını titreşime bağlar
//     bomba isabeti (şiddetli) · fetih (hafif) · ihanet · füze uyarısı ·
//     elenme · maç sonu.
// =====================================================================
// Web yedeği için titreşim kalıpları (ms)
const WEB_IMPACT = Object.freeze({ light: 8, medium: 20, heavy: 45 });
const WEB_NOTIFY = Object.freeze({
  success: [18, 40, 18],
  warning: [30, 50, 30],
  error: [60, 40, 60, 40, 90],
});

class HapticsService {
  constructor() {
    this.enabled = true;
    this.level = 'normal'; // Ayarlar (Revizyon 35): 'off' | 'low' | 'normal' | 'strong'
    this._plugin = null;
    this._loading = null;
    this._last = 0;
    this._warned = new Set(); // FÜZE GELİYOR titreşimi verilen füze kimlikleri
    this.lastOnLevel = 'normal'; // kapatmadan önceki seviye (ses paneli düğmesi geri açarken kullanır)
  }

  isEnabled() { return this.enabled; }

  /**
   * Titreşim şiddeti (Ayarlar). 'off' titreşimi kapatır; 'low' bir kademe hafifletir (heavy > medium > light), 'strong' bir kademe
   * güçlendirir ve web titreşim süresini uzatır. Ayrıca setEnabled ile açılıp kapatılabilir (ses paneli düğmesi).
   */
  setLevel(level) {
    if (!['off', 'low', 'normal', 'strong'].includes(level)) return false;
    this.level = level;
    this.enabled = level !== 'off';
    if (level !== 'off') this.lastOnLevel = level;
    return true;
  }

  _style(style) {
    const order = ['light', 'medium', 'heavy'];
    const i = Math.max(0, order.indexOf(style));
    if (this.level === 'low') return order[Math.max(0, i - 1)];
    if (this.level === 'strong') return order[Math.min(2, i + 1)];
    return order[i];
  }

  _scaled(pattern) {
    const k = this.level === 'low' ? 0.6 : this.level === 'strong' ? 1.5 : 1;
    return Array.isArray(pattern) ? pattern.map((v, i) => (i % 2 === 0 ? Math.round(v * k) : v)) : Math.round(pattern * k);
  }

  setEnabled(v) {
    this.enabled = !!v;
    if (this.enabled && this.level === 'off') this.level = this.lastOnLevel || 'normal';
    if (!this.enabled) this.level = 'off';
    else this.lastOnLevel = this.level;
    if (this.enabled) this.impact('light', 0);
  }

  _isNative() {
    const C = typeof window !== 'undefined' ? window.Capacitor : null;
    return !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
  }

  /** @capacitor/haptics paketini ilk ihtiyaçta yükler (yerel uygulamada). */
  _getPlugin() {
    if (this._plugin) return Promise.resolve(this._plugin);
    if (!this._isNative()) return Promise.resolve(null);
    if (!this._loading) {
      this._loading = import('@capacitor/haptics')
        .then((m) => { this._plugin = m; return m; })
        .catch(() => null);
    }
    return this._loading;
  }

  _allowed(minGapMs) {
    if (!this.enabled) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._last < minGapMs) return false;
    this._last = now;
    return true;
  }

  _webVibrate(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    } catch (_) { /* yoksay */ }
  }

  /** Tek vuruş: 'light' | 'medium' | 'heavy'. */
  impact(style = 'light', minGapMs = 50) {
    if (!this._allowed(minGapMs)) return false;
    style = this._style(style);
    if (this._isNative()) {
      this._getPlugin().then((m) => {
        if (!m || !m.Haptics) return;
        const map = m.ImpactStyle || {};
        const val = style === 'heavy' ? map.Heavy : style === 'medium' ? map.Medium : map.Light;
        try { m.Haptics.impact({ style: val }); } catch (_) { /* yoksay */ }
      });
    } else {
      this._webVibrate(this._scaled(WEB_IMPACT[style] || WEB_IMPACT.light));
    }
    return true;
  }

  /** Bildirim titreşimi: 'success' | 'warning' | 'error'. */
  notify(kind = 'warning', minGapMs = 200) {
    if (!this._allowed(minGapMs)) return false;
    if (this._isNative()) {
      this._getPlugin().then((m) => {
        if (!m || !m.Haptics) return;
        const map = m.NotificationType || {};
        const val = kind === 'success' ? map.Success : kind === 'error' ? map.Error : map.Warning;
        try { m.Haptics.notification({ type: val }); } catch (_) { /* yoksay */ }
      });
    } else {
      this._webVibrate(this._scaled(WEB_NOTIFY[kind] || WEB_NOTIFY.warning));
    }
    return true;
  }

  /**
   * Oyun olaylarını titreşime bağlar. Kaldırma fonksiyonunu döndürür.
   * @param {import('../systems/ClientWorld.js').ClientWorld} world
   */
  attachToWorld(world) {
    const offs = [];

    offs.push(
      world.on('territory', ({ gained, lost }) => {
        if (lost && lost.length) this.impact('medium', 300);
        else if (gained && gained.length) this.impact(gained.length >= 20 ? 'medium' : 'light', 140);
      })
    );

    offs.push(
      world.on('combat', (e) => {
        const me = world.youOwner;
        switch (e.type) {
          case 'bomb:warning':
          case 'bomb:launch':
            // FÜZE GELİYOR: orta şiddet, füze başına bir kez (uyarı + fırlatma olayı aynı id ile gelebilir)
            if (e.target === me && e.attacker !== me && !this._warned.has(e.id)) {
              this._warned.add(e.id);
              if (this._warned.size > 32) this._warned.delete(this._warned.values().next().value);
              this.impact('medium', 0);
            }
            break;
          case 'bomb:explode': {
            const hitMe = Array.isArray(e.victims) && e.victims.includes(me);
            const big = e.bomb === 'NUCLEAR' || e.bomb === 'HYDROGEN' || e.bomb === 'ORBITAL';
            if (hitMe) {
              if (big) this.notify('error', 0);
              else this.impact('heavy', 0);
            } else if (e.attacker === me) {
              this.impact('medium', 0);
            }
            break;
          }
          case 'betrayal':
            if (e.traitor === me || e.victim === me) this.notify('warning', 0);
            break;
          case 'eliminated':
            if (e.owner === me) this.notify('error', 0);
            break;
          case 'building:captured': // Revizyon 63: bina devrinde (alan ya da veren) hafif titreşim
            if (me !== 0 && (e.attacker === me || e.owner === me)) this.impact('light', 0);
            break;
          case 'alliance:formed':
            if (e.a === me || e.b === me) this.notify('success', 0);
            break;
          default:
            break;
        }
      })
    );

    offs.push(world.on('buildDone', () => this.impact('light', 0))); // Revizyon 64: inşa tamam "tık"
    offs.push(world.on('lastMinute', () => this.notify('warning', 0)));
    offs.push(world.on('countdown', (e) => { if (e.sec <= 3) this.impact('medium', 0); }));
    offs.push(world.on('matchEnd', (e) => this.notify(e.youWon ? 'success' : 'error', 0)));
    return () => offs.forEach((off) => off());
  }
}

export const Haptics = new HapticsService();
