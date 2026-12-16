// =====================================================================
// VANTAGE: World PvP - js/ui/InputModal.js
// ÖZEL GİRİŞ PENCERELERİ (Revizyon 72, Bölüm 7B Tur 2C): window.prompt YERİNE.
//   openTextInput   : tek satır metin (başlık, açıklama, karakter sayacı "45/200", VAZGEÇ / ONAYLA, Enter onaylar, Esc iptal,
//                     boş / geçersiz girişte kısa kırmızı uyarı).
//   openChoiceGrid  : hazır seçenek ızgarası (radyo grubu): klan amblemi.
//   openSearchInput : yazı + ARA + sonuç listesi (en çok 5 satır); satıra dokunmak seçer.
//
//   KLAVYE: gerçek bir DOM <input> tutulur (mobil klavye yalnız böyle açılır). Klavye açılınca `visualViewport` küçülür; pencere
//   görünen alanın içine kayar, klavyenin altında kalmaz. DOM yoksa (test) değer `modal.setValue()` ile verilir.
//   GÖRÜNÜM: mat antrasit panel, mat metal kenar (plate), Black Ops One başlık, Rajdhani metin: Modal.js ile aynı yardımcılar.
// =====================================================================
import { COLORS, text, title as titleText, rect, button } from './Widgets.js';
import { THEME, THEME_CSS, FONT_FAMILY } from './Theme.js';
import { plate, PAL, PAL_CSS } from './Plates.js';
import { clanEmblem, CLAN_EMBLEMS } from './SocialUi.js';

/** Son açılan metin penceresi (testler ve ekran kapatma için). */
export const inputModals = { last: null };

const DEPTH = 120; // başka pencerelerin (Rapor 90-95) üstünde

const hasDom = () => typeof document !== 'undefined' && typeof document.createElement === 'function' && !!document.body;

/** Giriş doğrulaması (saf): { ok, error, value }. min 0 = isteğe bağlı. */
export function checkInput(raw, { min = 1, max = 200, validate = null } = {}) {
  const value = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (value.length < min) return { ok: false, error: min <= 1 ? 'Boş bırakılamaz.' : `En az ${min} karakter yaz.`, value };
  if (value.length > max) return { ok: false, error: `En çok ${max} karakter.`, value };
  if (validate) { const e = validate(value); if (e) return { ok: false, error: e, value }; }
  return { ok: true, error: '', value };
}

/** Karakter sayacı metni: "45/200". */
export const counterText = (len, max) => `${len}/${max}`;

/**
 * Görünen alana göre pencerenin üst kenarı (saf). Klavye yokken ortada; klavye açıkken görünen alanın içinde.
 * @param {{H:number, ph:number, visibleBottom:number|null}} o  visibleBottom: oyun koordinatında görünen alanın alt sınırı (null = klavye yok)
 */
export function placeModalY({ H, ph, visibleBottom }) {
  if (visibleBottom == null || visibleBottom >= H - 2) return Math.max(6, Math.round((H - ph) / 2));
  return Math.max(4, Math.min(Math.round(visibleBottom - ph - 8), H - ph - 4));
}

/** visualViewport -> oyun koordinatında görünen alt sınır (yoksa null). */
function visibleBottomOf(scene) {
  try {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const canvas = scene.game && scene.game.canvas;
    if (!vv || !canvas || !canvas.getBoundingClientRect) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.height) return null;
    const bottomCss = vv.offsetTop + vv.height;
    return (bottomCss - r.top) * (scene.scale.height / r.height);
  } catch (_) { return null; }
}

/** Ortak iskelet: karartma + panel + başlık; konum güncellemesi için kayıtlı parçalar. */
function frame(scene, { pw, ph, heading, depth = DEPTH }) {
  const W = scene.scale.width; const H = scene.scale.height;
  const parts = [];
  const movers = []; // { place(px, py) }
  const px = Math.round((W - pw) / 2);
  let py = placeModalY({ H, ph, visibleBottom: null });
  const dim = rect(scene, 0, 0, W, H, THEME.shadow, 0.8, depth);
  dim.setInteractive();
  parts.push(dim);
  const panel = rect(scene, px, py, pw, ph, COLORS.panel, 1, depth + 1);
  panel.setInteractive();
  plate(scene, panel, { style: 'panel', accent: PAL.info });
  parts.push(panel);
  movers.push({ place: (x, y) => panel.setPosition(x, y) });
  const head = titleText(scene, W / 2, py + 12, heading, 17, THEME_CSS.goldSoft, depth + 2).setOrigin(0.5, 0);
  parts.push(head);
  movers.push({ place: (x, y) => head.setPosition(x + pw / 2, y + 12) });
  const state = { px, py, pw, ph, W, H, parts, movers, closed: false };
  /** Parça ekle: dx, dy panele göre. */
  state.add = (obj, dx, dy, setter) => {
    parts.push(obj);
    movers.push({ place: (x, y) => (setter ? setter(x + dx, y + dy) : obj.setPosition(x + dx, y + dy)) });
    return obj;
  };
  state.addButton = (btn, dx, dy) => {
    parts.push(btn.bg, btn.txt);
    movers.push({ place: (x, y) => btn.setPos(x + dx, y + dy) });
    // Revizyon 93: düğme oluşturulur oluşturulmaz yerine konur (eskiden yalnızca klavye/görünüm olayında yerleşiyor, o olay
    // gelmeyince düğmeler sol üst köşede (0,0) kalıp "kayboluyordu").
    btn.setPos(state.px + dx, state.py + dy);
    return btn;
  };
  state.relayout = (visibleBottom = visibleBottomOf(scene)) => {
    state.py = placeModalY({ H, ph, visibleBottom });
    for (const m of movers) m.place(state.px, state.py);
    if (state.onRelayout) state.onRelayout();
  };
  return state;
}

/** DOM giriş kutusu (mobil klavye için). DOM yoksa null. */
function makeDomInput(scene, { initial, max, placeholder, onInput, onEnter, onEscape }) {
  if (!hasDom()) return null;
  const el = document.createElement('input');
  el.type = 'text';
  el.value = initial || '';
  el.maxLength = max;
  el.placeholder = placeholder || '';
  el.setAttribute('autocomplete', 'off');
  el.setAttribute('autocapitalize', 'sentences');
  el.setAttribute('enterkeyhint', 'done');
  Object.assign(el.style, {
    position: 'fixed', zIndex: '2147483000', boxSizing: 'border-box', background: '#15171a', color: '#e6e8eb',
    border: '1px solid #5b6068', borderRadius: '4px', outline: 'none', padding: '0 10px', fontFamily: FONT_FAMILY, fontWeight: '600',
  });
  el.addEventListener('input', () => onInput(el.value));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); onEnter(); } else if (e.key === 'Escape') { e.preventDefault(); onEscape(); }
  });
  document.body.appendChild(el);
  return el;
}

/** Oyun koordinatındaki kutuyu DOM girişine yerleştirir. */
function placeDom(scene, el, gx, gy, gw, gh) {
  if (!el) return;
  const canvas = scene.game && scene.game.canvas;
  if (!canvas || !canvas.getBoundingClientRect) return;
  const r = canvas.getBoundingClientRect();
  const sx = r.width / scene.scale.width; const sy = r.height / scene.scale.height;
  el.style.left = `${r.left + gx * sx}px`; el.style.top = `${r.top + gy * sy}px`;
  el.style.width = `${gw * sx}px`; el.style.height = `${gh * sy}px`; el.style.fontSize = `${Math.max(14, 15 * sy)}px`;
}

function watchViewport(state) {
  if (typeof window === 'undefined' || !window.visualViewport) return () => {};
  const fn = () => state.relayout();
  window.visualViewport.addEventListener('resize', fn);
  window.visualViewport.addEventListener('scroll', fn);
  return () => { window.visualViewport.removeEventListener('resize', fn); window.visualViewport.removeEventListener('scroll', fn); };
}

/**
 * Tek satır metin girişi.
 * @param {Phaser.Scene} scene
 * @param {{title:string, hint?:string, placeholder?:string, initial?:string, max?:number, min?:number, validate?:(v:string)=>string|null,
 *          confirmLabel?:string, cancelLabel?:string, onSubmit:(v:string)=>void, onCancel?:()=>void, audio?:object, depth?:number}} o
 */
export function openTextInput(scene, o) {
  const max = o.max || 100;
  const min = o.min === undefined ? 1 : o.min;
  const hint = o.hint || '';
  const pw = Math.min(scene.scale.width - 16, 440);
  const ph = 176 + (hint ? 20 : 0);
  const st = frame(scene, { pw, ph, heading: o.title, depth: o.depth });
  const d = (o.depth || DEPTH) + 3;
  let value = (o.initial || '').slice(0, max);
  let dom = null;
  let unwatch = () => {};
  const y0 = hint ? 44 : 38;
  if (hint) st.add(text(scene, st.px + 16, st.py + 40, hint, 11, THEME_CSS.textSoft, false, d).setWordWrapWidth(pw - 32), 16, 40);
  st.add(rect(scene, st.px + 16, st.py + y0 + (hint ? 14 : 0), pw - 32, 40, THEME.card, 1, d, THEME.line), 16, y0 + (hint ? 14 : 0));
  const fy = y0 + (hint ? 14 : 0);
  // DOM yoksa (test) alanda değer yazısı gösterilir; DOM varsa gerçek kutu üstte durur.
  const shown = st.add(text(scene, st.px + 26, st.py + fy + 20, '', 14, THEME_CSS.text, true, d + 1).setOrigin(0, 0.5), 26, fy + 20);
  const counter = st.add(text(scene, st.px + pw - 16, st.py + fy + 46, '', 10, THEME_CSS.textDim, true, d).setOrigin(1, 0), pw - 16, fy + 46);
  const err = st.add(text(scene, st.px + 16, st.py + fy + 46, '', 11, PAL_CSS.danger, true, d).setOrigin(0, 0), 16, fy + 46);
  const refresh = () => {
    shown.setText(dom ? '' : value || (o.placeholder || ''));
    shown.setColor(!dom && !value ? THEME_CSS.textDim : THEME_CSS.text);
    counter.setText(counterText([...value].length, max));
  };
  const close = () => {
    if (st.closed) return;
    st.closed = true;
    unwatch();
    if (dom && dom.parentNode) dom.parentNode.removeChild(dom);
    for (const p of st.parts) if (p && p.destroy) p.destroy();
  };
  const submit = () => {
    const c = checkInput(value, { min, max, validate: o.validate });
    if (!c.ok) { err.setText(c.error); return false; }
    close();
    o.onSubmit(c.value);
    return true;
  };
  const cancel = () => { close(); if (o.onCancel) o.onCancel(); };
  const bw = Math.floor((pw - 32 - 8) / 2);
  const by = ph - 54;
  const no = st.addButton(button(scene, o.cancelLabel || 'VAZGEÇ', bw, 40, cancel, { depth: d, size: 14, audio: o.audio }), 16, by);
  const yes = st.addButton(button(scene, o.confirmLabel || 'ONAYLA', bw, 40, submit, { depth: d, size: 14, fill: COLORS.btnGood, audio: o.audio }), 16 + bw + 8, by);
  dom = makeDomInput(scene, {
    initial: value, max, placeholder: o.placeholder,
    onInput: (v) => { value = v; err.setText(''); refresh(); },
    onEnter: submit, onEscape: cancel,
  });
  const placeInput = () => placeDom(scene, dom, st.px + 16 + 1, st.py + fy + 1, pw - 34, 38);
  st.onRelayout = placeInput;
  placeInput();
  refresh();
  unwatch = watchViewport(st);
  if (dom) { try { dom.focus(); } catch (_) { /* odak yok */ } }
  const api = {
    close, submit, cancel, state: st, yes, no,
    getValue: () => value,
    setValue: (v) => { value = String(v).slice(0, max); if (dom) dom.value = value; err.setText(''); refresh(); },
    errorText: () => err.text, counterText: () => counter.text,
  };
  inputModals.last = api;
  if (scene.events && scene.events.once) scene.events.once('shutdown', () => api.close());
  scene._inputModal = api;
  return api;
}

/**
 * Seçenek ızgarası (radyo grubu). items: [{ id, label, color? }]; seçim yapılana kadar ONAYLA kapalı.
 * @param {{title:string, hint?:string, items:object[], selected?:number, cols?:number, onSubmit:(index:number)=>void, onCancel?:()=>void, audio?:object}} o
 */
export function openChoiceGrid(scene, o) {
  const cols = o.cols || 4;
  const rows = Math.ceil(o.items.length / cols);
  const pw = Math.min(scene.scale.width - 16, 440);
  const cell = Math.min(64, Math.floor((pw - 32 - (cols - 1) * 8) / cols));
  const ph = 48 + (o.hint ? 20 : 0) + rows * (cell + 8) + 64;
  const st = frame(scene, { pw, ph, heading: o.title, depth: o.depth });
  const d = (o.depth || DEPTH) + 3;
  let sel = Number.isInteger(o.selected) ? o.selected : -1;
  const y0 = 40 + (o.hint ? 20 : 0);
  if (o.hint) st.add(text(scene, st.px + 16, st.py + 38, o.hint, 11, THEME_CSS.textSoft, false, d), 16, 38);
  const cells = o.items.map((it, i) => {
    const cx = 16 + (i % cols) * (cell + 8);
    const cy = y0 + Math.floor(i / cols) * (cell + 8);
    const bg = st.add(rect(scene, st.px + cx, st.py + cy, cell, cell, it.color || THEME.card, 1, d, THEME.line), cx, cy);
    st.add(text(scene, st.px + cx + cell / 2, st.py + cy + cell / 2, it.label, Math.round(cell * 0.36), THEME_CSS.text, true, d + 1).setOrigin(0.5), cx + cell / 2, cy + cell / 2);
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerdown', () => select(i));
    return bg;
  });
  const close = () => { if (st.closed) return; st.closed = true; for (const p of st.parts) if (p && p.destroy) p.destroy(); };
  const bw = Math.floor((pw - 32 - 8) / 2);
  const by = ph - 54;
  const no = st.addButton(button(scene, 'VAZGEÇ', bw, 40, () => { close(); if (o.onCancel) o.onCancel(); }, { depth: d, size: 14, audio: o.audio }), 16, by);
  const yes = st.addButton(button(scene, 'ONAYLA', bw, 40, () => { if (sel >= 0) { close(); o.onSubmit(sel); } }, { depth: d, size: 14, fill: COLORS.btnGood, audio: o.audio }), 16 + bw + 8, by);
  function select(i) {
    sel = i;
    cells.forEach((c, k) => c.setStrokeStyle(k === i ? 3 : 1, k === i ? THEME.gold : THEME.line, 1));
    yes.setEnabled(sel >= 0);
  }
  select(sel);
  return { close, select, state: st, yes, no, getSelected: () => sel };
}

/**
 * Arama penceresi: yazı + ARA + sonuç listesi (en çok 5). search(q) -> Promise<[{id,title,sub,action}]>; satıra dokunmak onPick çağırır.
 */
export function openSearchInput(scene, o) {
  const max = o.max || 40;
  const pw = Math.min(scene.scale.width - 16, 460);
  const rowsN = 5;
  const ph = 142 + rowsN * 40 + 54;
  const st = frame(scene, { pw, ph, heading: o.title, depth: o.depth });
  const d = (o.depth || DEPTH) + 3;
  let value = (o.initial || '').slice(0, max);
  let dom = null; let unwatch = () => {}; let results = []; let rowObjs = []; let reqId = 0;
  st.add(rect(scene, st.px + 16, st.py + 40, pw - 32 - 84, 40, THEME.card, 1, d, THEME.line), 16, 40);
  const shown = st.add(text(scene, st.px + 26, st.py + 60, '', 14, THEME_CSS.text, true, d + 1).setOrigin(0, 0.5), 26, 60);
  const note = st.add(text(scene, st.px + 16, st.py + 86, '', 11, THEME_CSS.textSoft, false, d), 16, 86);
  const refresh = () => { shown.setText(dom ? '' : value || (o.placeholder || '')); shown.setColor(!dom && !value ? THEME_CSS.textDim : THEME_CSS.text); };
  const clearRows = () => { for (const r of rowObjs) { const k = st.parts.indexOf(r); if (k >= 0) st.parts.splice(k, 1); r.destroy(); } rowObjs = []; };
  const close = () => {
    if (st.closed) return; st.closed = true; unwatch();
    if (dom && dom.parentNode) dom.parentNode.removeChild(dom);
    for (const p of st.parts) if (p && p.destroy) p.destroy();
  };
  const run = async () => {
    const id = ++reqId;
    note.setText('Aranıyor…');
    let list = [];
    try { list = await o.search(value.trim()); } catch (_) { list = []; }
    if (id !== reqId || st.closed) return;
    results = list.slice(0, rowsN);
    note.setText(results.length ? `${results.length} sonuç` : 'Sonuç bulunamadı.');
    clearRows();
    results.forEach((r, i) => {
      const ry = 108 + i * 40;
      const bg = rect(scene, st.px + 16, st.py + ry, pw - 32, 36, THEME.card, 1, d, THEME.line);
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => { close(); o.onPick(r); });
      const t1 = text(scene, st.px + 26, st.py + ry + 6, r.title, 13, THEME_CSS.text, true, d + 1);
      const t2 = text(scene, st.px + 26, st.py + ry + 22, r.sub || '', 10, THEME_CSS.textDim, false, d + 1);
      const t3 = text(scene, st.px + pw - 26, st.py + ry + 18, r.action || '', 11, THEME_CSS.goldSoft, true, d + 1).setOrigin(1, 0.5);
      for (const [obj, dx, dy] of [[bg, 16, ry], [t1, 26, ry + 6], [t2, 26, ry + 22], [t3, pw - 26, ry + 18]]) { st.add(obj, dx, dy); rowObjs.push(obj); }
    });
  };
  st.addButton(button(scene, 'ARA', 76, 40, run, { depth: d, size: 13, fill: COLORS.btnGood, audio: o.audio }), pw - 16 - 76, 40);
  const cancel = () => { close(); if (o.onCancel) o.onCancel(); };
  st.addButton(button(scene, 'KAPAT', pw - 32, 40, cancel, { depth: d, size: 14, audio: o.audio }), 16, ph - 54);
  dom = makeDomInput(scene, { initial: value, max, placeholder: o.placeholder, onInput: (v) => { value = v; refresh(); }, onEnter: run, onEscape: cancel });
  const placeInput = () => placeDom(scene, dom, st.px + 17, st.py + 41, pw - 32 - 84 - 2, 38);
  st.onRelayout = placeInput; placeInput(); refresh();
  unwatch = watchViewport(st);
  if (dom) { try { dom.focus(); } catch (_) { /* odak yok */ } }
  run();
  const api = { close, cancel, run, state: st, getValue: () => value, setValue: (v) => { value = String(v).slice(0, max); if (dom) dom.value = value; refresh(); }, results: () => results };
  if (scene.events && scene.events.once) scene.events.once('shutdown', () => api.close());
  scene._inputModal = api;
  return api;
}

/** Amblem seçimi için hazır öğe listesi. */
export function emblemItems() {
  return CLAN_EMBLEMS.map((e, i) => ({ id: i, label: e.mark, color: clanEmblem(i).color }));
}
