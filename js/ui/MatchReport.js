// =====================================================================
// VANTAGE: World PvP - js/ui/MatchReport.js
// MAÇ RAPORU paneli (Revizyon 26): maç sonu ekranından açılan tablo.
//
//   - "Maçın yıldızları": En Çok Karo Fetheden / En Çok Bomba Atan / En Çok Düşman Öldüren
//   - Tablo: sıra, komutan, karo, bomba, eleme, puan (ilk 8 satır; kendi satırın her zaman görünür ve VURGULU)
//   - Alt satır: "Ben: 500 Karo, 3 Bomba, 12 Eleme"
//
// Veri sunucudan gelir (server/matchReport.js -> reportFor); bu dosya yalnızca gösterir.
// Görünüm: "Savaş Odası" (mat metal plaka, kehribar vurgu, keskin köşe). HUD'un üretici yardımcılarını kullanır.
// =====================================================================
import { REPORT_RULES, MVP_CATEGORIES, fmtInt, reportYouLine, mvpHasWinner, matchShareText, myReportRank, shareText, shareToast } from '../data/social.js';
import { THEME, THEME_CSS } from './Theme.js';
import { fmtClock } from '../utils/format.js';
import { PAL, PAL_CSS } from './Plates.js';

const DEPTH = 75;
const MAX_ROWS = REPORT_RULES.topRows + 1;      // ilk N + (ilk N dışındaysam) kendi satırım
const PANEL_MAX_W = 580;
const HEAD_H = 40;
const MVP_H = 54;
const MVP_GAP = 6;
const TH_H = 18;
const FOOT_H = 26;
const PAD = 14;

const SELF_FILL = THEME.goldDeep;     // kendi satırın dolgusu: koyu kehribar
const ROW_FILL = THEME.card;
const ROW_FILL_ALT = THEME.panel;

/** "12:34" */
function fmtDuration(ms) {
  return fmtClock(ms);
}

/** Sığmayan adı keser (en çok n karakter). */
function clip(str, n) {
  const s = String(str == null ? '' : str);
  return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}.` : s;
}

export class MatchReportPanel {
  /** @param {import('./HUD.js').HUD} hud  Nesne üreticileri (_rect, _text, _panel, _button) HUD'dandır */
  constructor(hud) {
    this.hud = hud;
    this.visible = false;
    this.data = null;
    this.youOwner = 0;
    this._build();
    this.setVisible(false);
  }

  _build() {
    const h = this.hud;
    this.dim = h._rect(h.w, h.h, 0x000000, 0.78, DEPTH - 1);
    this.dim.setInteractive();
    this.panel = h._panel(PANEL_MAX_W, 300, DEPTH, PAL.gold);
    this.title = h._title('MAÇ RAPORU', 20, THEME_CSS.text, DEPTH + 1);
    this.sub = h._text('', 11, THEME_CSS.textDim, false, DEPTH + 1);
    this.closeBtn = h._button('KAPAT', 92, 30, () => this.hide(), { depth: DEPTH + 1, size: 13 });
    this.shareBtn = h._button('PAYLAŞ', 92, 30, () => this.share(), { depth: DEPTH + 1, size: 13 });

    // Maçın yıldızları
    this.mvps = MVP_CATEGORIES.map((cat) => {
      const bg = h._rect(10, MVP_H, THEME.card, 1, DEPTH + 1, THEME.line);
      return {
        cat,
        bg,
        head: h._text(cat.title, 9, THEME_CSS.textDim, true, DEPTH + 2),
        name: h._text('-', 14, THEME_CSS.goldSoft, true, DEPTH + 2),
        val: h._text('', 11, THEME_CSS.textSoft, false, DEPTH + 2),
        tag: h._text('BEN', 9, PAL_CSS.gold, true, DEPTH + 2),
      };
    });

    // Tablo başlığı + satırlar
    this.headRow = ['#', 'KOMUTAN', 'KARO', 'BOMBA', 'ELEME', 'PUAN'].map((s) => h._text(s, 10, THEME_CSS.textDim, true, DEPTH + 2));
    this.rows = [];
    for (let i = 0; i < MAX_ROWS; i++) {
      const bg = h._rect(10, 18, i % 2 ? ROW_FILL_ALT : ROW_FILL, 1, DEPTH + 1);
      const cells = [0, 1, 2, 3, 4, 5].map(() => h._text('', 12, THEME_CSS.textSoft, true, DEPTH + 2));
      this.rows.push({ bg, cells });
    }
    this.sep = h._rect(10, 2, THEME.line, 1, DEPTH + 2);
    this.youLine = h._text('', 14, PAL_CSS.gold, true, DEPTH + 2);
    this.empty = h._text('Bu maç için rapor yok.', 14, THEME_CSS.textSoft, true, DEPTH + 2);
    this.all = [
      this.dim, this.panel, this.title, this.sub, this.closeBtn, this.shareBtn,
      ...this.mvps.flatMap((m) => [m.bg, m.head, m.name, m.val, m.tag]),
      ...this.headRow, ...this.rows.flatMap((r) => [r.bg, ...r.cells]),
      this.sep, this.youLine, this.empty,
    ];
  }

  /** Revizyon 87: sonuç metni paylaşılır (kod / link yok). Sıra raporda yoksa o parça atlanır. */
  async share() {
    const d = this.data;
    const text = d && d.me ? matchShareText(d.me, myReportRank(d)) : '';
    if (!text) return;
    const res = await shareText(text);
    const t = shareToast(res, text);
    if (t && typeof this.hud._toast === 'function') this.hud._toast(t, 'info');
  }

  /** Raporu doldurup açar. report: sunucunun gönderdiği özet; youOwner: benim sahip numaram. */
  show(report, youOwner) {
    this.data = report && typeof report === 'object' ? report : null;
    this.youOwner = youOwner || 0;
    this.refresh();
    this.setVisible(true);
    this.layout(this.hud.w, this.hud.h);
  }

  hide() {
    this.setVisible(false);
  }

  isOpen() { return this.visible; }

  setVisible(v) {
    this.visible = !!v;
    for (const o of this.all) {
      if (o && typeof o.setVisible === 'function') o.setVisible(this.visible);
    }
    if (this.visible) this._applyContentVisibility();
  }

  /** Veri yoksa yalnızca "rapor yok" yazısı; varsa tablo. */
  _applyContentVisibility() {
    const has = !!this.data;
    this.empty.setVisible(!has);
    this.shareBtn.setVisible(has && !!this.data.me);
    for (const m of this.mvps) [m.bg, m.head, m.name, m.val].forEach((o) => o.setVisible(has));
    this.headRow.forEach((o) => o.setVisible(has));
    this.youLine.setVisible(has && this.youLine.text !== '');
    const shown = this._rowList().length;
    this.rows.forEach((r, i) => { r.bg.setVisible(has && i < shown); r.cells.forEach((c) => c.setVisible(has && i < shown)); });
    this.sep.setVisible(has && this._pinned);
    this.mvps.forEach((m) => m.tag.setVisible(has && m.isMe === true));
  }

  /** Gösterilecek satırlar: ilk N + (listede değilsem) kendi satırım (sabit, en altta). */
  _rowList() {
    const d = this.data;
    if (!d) return [];
    const rows = Array.isArray(d.rows) ? d.rows.slice(0, REPORT_RULES.topRows) : [];
    const me = d.me && typeof d.me === 'object' ? d.me : null;
    this._pinned = !!me && !rows.some((r) => r.o === me.o);
    return this._pinned ? [...rows, me] : rows;
  }

  refresh() {
    const d = this.data;
    if (!d) { this._pinned = false; this.youLine.setText(''); this._applyContentVisibility(); return; }
    const modeLabel = d.mode === 'ranked' ? 'DERECELİ' : 'HIZLI';
    this.sub.setText(`${modeLabel}  •  Süre ${fmtDuration(d.durationMs)}  •  ${fmtInt(d.total)} komutan`);

    const me = d.me && typeof d.me === 'object' ? d.me : null;
    const myOwner = me ? me.o : this.youOwner;
    this.mvps.forEach((m) => {
      const e = d.mvp && d.mvp[m.cat.id];
      const has = mvpHasWinner(e);
      m.isMe = has && e.o === myOwner;
      m.name.setText(has ? clip(e.name, 14) : '-');
      m.name.setColor(has ? (m.isMe ? PAL_CSS.gold : THEME_CSS.goldSoft) : THEME_CSS.textMute);
      m.val.setText(has ? `${fmtInt(e.value)} ${m.cat.unit}${e.ai ? '  (BOT)' : ''}` : 'Kimse yok');
      m.bg.setStrokeStyle(2, m.isMe ? THEME.gold : THEME.line, 1);
      m.bg.setFillStyle(m.isMe ? SELF_FILL : THEME.card, 1);
    });

    const list = this._rowList();
    this.rows.forEach((r, i) => {
      const row = list[i];
      if (!row) { r.cells.forEach((c) => c.setText('')); return; }
      const mine = row.o === myOwner;
      const vals = [
        `${row.rank}`,
        `${clip(row.name, 16)}${row.ai ? '  (BOT)' : ''}`,
        fmtInt(row.tiles), fmtInt(row.bombs), fmtInt(row.kills), fmtInt(row.points),
      ];
      const color = mine ? PAL_CSS.gold : row.ai ? THEME_CSS.textDim : THEME_CSS.text;
      r.cells.forEach((c, k) => { c.setText(vals[k]); c.setColor(color); });
      r.bg.setFillStyle(mine ? SELF_FILL : i % 2 ? ROW_FILL_ALT : ROW_FILL, 1);
      if (mine) r.bg.setStrokeStyle(2, THEME.gold, 1);
      else r.bg.setStrokeStyle(); // çerçeve yok
    });
    this.youLine.setText(me ? reportYouLine(me) + (me.points > 0 ? `   •   ${fmtInt(me.points)} Puan` : '') : '');
    this._applyContentVisibility();
  }

  /** Ekran boyutuna göre yerleşim. */
  layout(w, h) {
    this.hud._resizeRect(this.dim, w, h);
    const pw = Math.min(PANEL_MAX_W, w - 12);
    const list = this._rowList();
    const nRows = Math.max(1, list.length);
    // Satır yüksekliği kalan alana göre (en çok 22, en az 15)
    const fixed = HEAD_H + MVP_H + MVP_GAP + TH_H + FOOT_H + PAD * 2;
    const maxPh = h - 8;
    const rowH = Math.max(15, Math.min(22, Math.floor((maxPh - fixed - (this._pinned ? 6 : 0)) / nRows)));
    const ph = Math.min(maxPh, fixed + nRows * rowH + (this._pinned ? 6 : 0));
    const px = Math.round((w - pw) / 2);
    const py = Math.round(Math.max(4, (h - ph) / 2));
    this.hud._resizeRect(this.panel, pw, ph);
    this.panel.setPosition(px, py);

    this.title.setPosition(px + PAD, py + 8);
    this.sub.setPosition(px + PAD, py + 28);
    this.closeBtn.setPos(px + pw - PAD - 92, py + 6);
    this.shareBtn.setPos(px + pw - PAD - 92 * 2 - 8, py + 6);

    // Yıldız kartları
    let y = py + HEAD_H + 2;
    const cw = Math.floor((pw - PAD * 2 - MVP_GAP * 2) / 3);
    this.mvps.forEach((m, i) => {
      const x = px + PAD + i * (cw + MVP_GAP);
      m.bg.setPosition(x, y);
      this.hud._resizeRect(m.bg, cw, MVP_H);
      m.head.setPosition(x + 6, y + 5);
      m.name.setPosition(x + 6, y + 18);
      m.val.setPosition(x + 6, y + 37);
      m.tag.setPosition(x + cw - 26, y + 5);
      // Başlık kartın içine sığsın (dar kartlarda alt satıra kayar)
      m.head.setWordWrapWidth(cw - 34);
    });
    y += MVP_H + MVP_GAP;

    // Tablo
    const tx = px + PAD;
    const tw = pw - PAD * 2;
    // Sütun x: ilk ikisi sola dayalı (sıra, komutan); sayı sütunları (karo, bomba, eleme, puan) SAĞA dayalı, 56 px aralıklı
    const colX = [tx + 8, tx + 34, tx + tw - 8 - 168, tx + tw - 8 - 112, tx + tw - 8 - 56, tx + tw - 8];
    const rightAligned = [false, false, true, true, true, true];
    this.headRow.forEach((t, k) => {
      t.setOrigin(rightAligned[k] ? 1 : 0, 0);
      t.setPosition(colX[k], y);
    });
    y += TH_H;
    this.rows.forEach((r, i) => {
      const yy = y + i * rowH + (this._pinned && i === list.length - 1 ? 6 : 0);
      r.bg.setPosition(tx, yy);
      this.hud._resizeRect(r.bg, tw, rowH - 2);
      r.cells.forEach((c, k) => {
        c.setOrigin(rightAligned[k] ? 1 : 0, 0.5);
        c.setPosition(colX[k], yy + (rowH - 2) / 2);
      });
    });
    if (this._pinned) {
      this.sep.setPosition(tx, y + (list.length - 1) * rowH + 1);
      this.hud._resizeRect(this.sep, tw, 2);
    }
    const bottom = y + nRows * rowH + (this._pinned ? 6 : 0);
    this.youLine.setPosition(px + PAD, bottom + 4);
    this.empty.setOrigin(0.5);
    this.empty.setPosition(w / 2, py + ph / 2);
  }

  destroy() {
    for (const o of this.all) {
      if (o && typeof o.destroy === 'function') o.destroy();
    }
    this.all = [];
  }
}
