// =====================================================================
// VANTAGE: World PvP - js/systems/Emitter.js
// Phaser'dan bağımsız minik olay yayıcı + ağ durum sabitleri.
// Network, ClientWorld ve HUD tarafından ortak kullanılır.
// =====================================================================

export const NET_STATUS = Object.freeze({
  IDLE: 'idle',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  RESUMING: 'resuming',
  OFFLINE: 'offline', // uzun süredir bağlantı yok (hala yeniden denenir)
});

export class Emitter {
  constructor() {
    this._handlers = new Map();
  }

  /** Dinleyici ekler; kaldırma fonksiyonunu döndürür. */
  on(event, fn) {
    let set = this._handlers.get(event);
    if (!set) {
      set = new Set();
      this._handlers.set(event, set);
    }
    set.add(fn);
    return () => this.off(event, fn);
  }

  once(event, fn) {
    const off = this.on(event, (...args) => {
      off();
      fn(...args);
    });
    return off;
  }

  off(event, fn) {
    const set = this._handlers.get(event);
    if (set) set.delete(fn);
  }

  emit(event, ...args) {
    const set = this._handlers.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error(`[Emitter] "${event}" dinleyicisinde hata:`, err);
      }
    }
  }

  removeAll() {
    this._handlers.clear();
  }
}
