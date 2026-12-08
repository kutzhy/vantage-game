// =====================================================================
// VANTAGE: World PvP - js/utils/TestUI.js
// TEST MODU için DOM tabanlı arayüzler: ödeme / giriş onay penceresi,
// banner reklam yer tutucusu ve ödüllü reklam simülasyonu.
// Gerçek (native) sağlayıcılar bağlandığında bu dosya kullanılmaz.
//
// DOM olmayan ortamlarda (Node testleri) pencereler otomatik onaylanır.
//
// REVİZYON 40: YALNIZCA GELİŞTİRMEDE çalışır. Üretim derlemesinde bu dosya pakete girmez
// (vite.config.js TestProviders.js'i boş yer tutucuyla değiştirir); yine de her işlev DEV_TOOLS kapalıysa
// hiçbir pencere açmaz (ikinci savunma): onay penceresi "iptal" (-1), ödüllü reklam "tamamlanmadı" döner.
// =====================================================================
import { BANNER_HEIGHT as CFG_BANNER_HEIGHT } from '../config.js';
import { DEV_TOOLS } from './DevTools.js';

const HAS_DOM = typeof document !== 'undefined';
const STYLE_ID = 'vantage-testui-style';
const BANNER_ID = 'vantage-test-banner';

export const BANNER_HEIGHT = CFG_BANNER_HEIGHT;

function ensureStyle() {
  if (!HAS_DOM || document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .vt-overlay { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center;
      justify-content: center; background: rgba(8,9,10,0.8); font-family: Rajdhani, system-ui, sans-serif; }
    .vt-box { background: #141517; color: #d1d5db; border: 2px solid #3a3e44; border-radius: 0;
      padding: 18px 22px; min-width: 260px; max-width: 86vw; text-align: center; }
    .vt-title { font-family: 'Black Ops One', Rajdhani, Impact, sans-serif; font-size: 16px; font-weight: 400; margin-bottom: 8px; color: #dcb26a; }
    .vt-body { font-size: 14px; line-height: 1.4; white-space: pre-line; margin-bottom: 14px; }
    .vt-row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .vt-btn { flex: 1; min-width: 110px; padding: 11px 14px; font-size: 14px; font-weight: 700;
      border-radius: 0; border: 2px solid #4a4e55; background: #2b2e33; color: #d1d5db; cursor: pointer; }
    .vt-btn.primary { background: #3b5c7a; border-color: #6a8fb0; }
    .vt-btn:disabled { opacity: 0.5; }
    #${BANNER_ID} { position: fixed; left: 50%; bottom: 0; transform: translateX(-50%); z-index: 5;
      width: min(100vw, 320px); height: ${BANNER_HEIGHT}px; background: #1d1f22; border: 1px solid #3a3e44;
      color: #8c929c; font: 700 14px Rajdhani, system-ui, sans-serif; display: flex; align-items: center;
      justify-content: center; letter-spacing: 0.5px; }
  `;
  document.head.appendChild(st);
}

function overlay(innerHtmlBuilder) {
  ensureStyle();
  const root = document.createElement('div');
  root.className = 'vt-overlay';
  const box = document.createElement('div');
  box.className = 'vt-box';
  root.appendChild(box);
  innerHtmlBuilder(box);
  document.body.appendChild(root);
  return root;
}

/**
 * Onay penceresi. buttons: [{label, primary?}] -> seçilen düğme indeksi.
 * DOM yoksa birincil düğme otomatik seçilir.
 */
export function testDialog({ title, body, buttons }) {
  if (!DEV_TOOLS) return Promise.resolve(-1); // üretimde sahte pencere YOK: seçim "iptal"
  if (!HAS_DOM) {
    const idx = buttons.findIndex((b) => b.primary);
    return Promise.resolve(idx >= 0 ? idx : 0);
  }
  return new Promise((resolve) => {
    const root = overlay((box) => {
      const t = document.createElement('div');
      t.className = 'vt-title';
      t.textContent = title;
      const b = document.createElement('div');
      b.className = 'vt-body';
      b.textContent = body;
      const row = document.createElement('div');
      row.className = 'vt-row';
      buttons.forEach((def, i) => {
        const btn = document.createElement('button');
        btn.className = `vt-btn${def.primary ? ' primary' : ''}`;
        btn.textContent = def.label;
        btn.addEventListener('click', () => {
          root.remove();
          resolve(i);
        });
        row.appendChild(btn);
      });
      box.append(t, b, row);
    });
  });
}

/** Test banner yer tutucusu (sadece ana menüde gösterilir). */
export function setTestBanner(visible) {
  if (!DEV_TOOLS || !HAS_DOM) return;
  ensureStyle();
  let el = document.getElementById(BANNER_ID);
  if (visible) {
    if (!el) {
      el = document.createElement('div');
      el.id = BANNER_ID;
      el.textContent = 'TEST BANNER REKLAM (320x50)';
      document.body.appendChild(el);
    }
  } else if (el) {
    el.remove();
  }
}

/**
 * Ödüllü reklam simülasyonu: geri sayım bitince "Ödülü Al" ile tamamlanır.
 * Süre dolmadan kapatılırsa ödül verilmez. -> { completed:boolean }
 */
export function testRewardedAd({ seconds = 3, reward = 5, rewardText = `+${reward} Jeton` } = {}) {
  if (!DEV_TOOLS) return Promise.resolve({ completed: false }); // üretimde sahte reklam YOK: ödül verilmez
  if (!HAS_DOM) return Promise.resolve({ completed: true });
  return new Promise((resolve) => {
    let left = seconds;
    let timer = null;
    const root = overlay((box) => {
      const t = document.createElement('div');
      t.className = 'vt-title';
      t.textContent = 'TEST REKLAMI';
      const b = document.createElement('div');
      b.className = 'vt-body';
      b.id = 'vt-ad-body';
      b.textContent = `Reklam oynatılıyor… ${left} sn\n(Ödül: ${rewardText})`;
      const row = document.createElement('div');
      row.className = 'vt-row';
      const btn = document.createElement('button');
      btn.className = 'vt-btn';
      btn.textContent = 'Kapat (ödül yok)';
      btn.addEventListener('click', () => {
        clearInterval(timer);
        root.remove();
        resolve({ completed: left <= 0 });
      });
      row.appendChild(btn);
      box.append(t, b, row);

      timer = setInterval(() => {
        left -= 1;
        if (left > 0) {
          b.textContent = `Reklam oynatılıyor… ${left} sn\n(Ödül: ${rewardText})`;
        } else {
          clearInterval(timer);
          b.textContent = `Reklam bitti!\nÖdül: ${rewardText}`;
          btn.textContent = 'Ödülü Al';
          btn.classList.add('primary');
        }
      }, 1000);
    });
    return root;
  });
}
