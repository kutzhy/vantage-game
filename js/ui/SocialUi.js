// =====================================================================
// VANTAGE: World PvP - js/ui/SocialUi.js
// SOSYAL EKRANLARIN SAF YARDIMCILARI (Revizyon 68, Bölüm 7B Tur 1). Phaser'a bağımlı olmayan kısımlar test edilebilir;
// sahne yardımcıları (başarım bandı, oyuncu kartı) altta. Parlama / yanıp sönme YOK; hareket yalnızca tek geçiş,
// "Hareketi azalt" açıkken anında.
// =====================================================================
import { MILITARY_RANKS, getRankedInfo, RANKED } from '../config.js';
import { THEME, THEME_CSS } from './Theme.js';
import { runtime } from './UiRuntime.js';
import { rect, text, button } from './Widgets.js';
import { getCosmetic } from '../data/cosmetics.js';
import { getAchievement } from '../data/quests.js';
import { fmtInt } from '../data/social.js';

// ---------------------------------------------------------------- Başarım kategorileri
export const ACH_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'all', label: 'TÜMÜ' }),
  Object.freeze({ id: 'match', label: 'MAÇ' }),
  Object.freeze({ id: 'combat', label: 'SAVAŞ' }),
  Object.freeze({ id: 'build', label: 'İNŞA' }),
  Object.freeze({ id: 'rank', label: 'RÜTBE' }),
]);

const ACH_CAT = Object.freeze({
  first_steps: 'match', matches_10: 'match', matches_100: 'match', wins_10: 'match', wins_50: 'match', quests_30: 'match',
  tiles_50k: 'build', tiles_match_6k: 'build', built_150: 'build', percent_50: 'build',
  destroyed_match_10: 'combat', bombs_match_3: 'combat', bombs_50: 'combat',
  level_16: 'rank', league_8: 'rank', ranked_wins_5: 'rank',
});

/** Gizli başarımlar: tamamlanana kadar adı ve tarifi "???" görünür. */
export const HIDDEN_ACHIEVEMENTS = Object.freeze(['league_8', 'percent_50', 'bombs_50']);

export const achCategoryOf = (id) => ACH_CAT[id] || 'match';
export const isHiddenAch = (id) => HIDDEN_ACHIEVEMENTS.includes(id);

/** Kartta gösterilecek ad / tarif. Gizli ve henüz tamamlanmamışsa "???". */
export function achDisplay(st) {
  const hidden = isHiddenAch(st.ach.id) && !st.done && !st.claimed;
  return { hidden, name: hidden ? '???' : st.ach.name, desc: hidden ? 'Gizli başarım: koşulu keşfet.' : st.ach.desc };
}

export function filterAch(states, cat) {
  return cat === 'all' || !cat ? states : states.filter((s) => achCategoryOf(s.ach.id) === cat);
}

// ---------------------------------------------------------------- Yeni açılan başarım takibi
let seenDone = null; // oturum boyunca açılmış başarımlar (ilk çağrı sessiz: yalnızca taban çizgisi)
/** Durum listesinden yeni tamamlananların kimliklerini döndürür; ilk çağrıda boş döner. */
export function newlyUnlocked(states) {
  const done = new Set(states.filter((s) => s.done || s.claimed).map((s) => s.ach.id));
  if (seenDone === null) { seenDone = done; return []; }
  const fresh = [...done].filter((id) => !seenDone.has(id));
  seenDone = done;
  return fresh;
}
export function resetUnlockWatch() { seenDone = null; }

// ---------------------------------------------------------------- Liderlik kürsüsü
/** İlk 3'ü kürsü sırasına dizer: 2. - 1. - 3. (ortadaki en büyük). */
export function podiumOrder(entries) {
  const t = (entries || []).slice(0, 3);
  if (t.length === 0) return [];
  const pick = [t[1], t[0], t[2]];
  return pick.filter(Boolean).map((e) => ({ entry: e, place: e.rank, big: e.rank === 1 }));
}

// ---------------------------------------------------------------- Klan amblemleri (hazır mat metal set)
export const CLAN_EMBLEMS = Object.freeze([
  ['I', 0x7a6a3c], ['II', 0x8a8f98], ['III', 0x7a4f2d], ['V', 0x3f5a3c], ['X', 0x5a6672], ['L', 0x6b3b36],
  ['C', 0x4d4a63], ['D', 0x6a5b3a], ['M', 0x3d5359], ['A', 0x5b5f44], ['B', 0x6c4d3a], ['Z', 0x474b52],
].map(([mark, color]) => Object.freeze({ mark, color })));
export const clanEmblem = (i) => CLAN_EMBLEMS[Number.isInteger(i) && i >= 0 && i < CLAN_EMBLEMS.length ? i : 0];

/** "2 sa önce" tarzı kısa son görülme metni. */
export function agoText(ms, now = Date.now()) {
  if (!ms) return 'çevrimdışı';
  const m = Math.max(0, Math.floor((now - ms) / 60000));
  if (m < 1) return 'az önce';
  if (m < 60) return `${m} dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.floor(h / 24)} gün önce`;
}

/** Oyuncu kartındaki arkadaşlık düğmesi: ilişkiye göre (kendisi için yok). */
export function relationAction(relation, blocked = false) {
  if (blocked && relation !== 'self') return null; // engelliyse arkadaşlık düğmesi yok (Engeli Kaldır kartın menüsünde)
  switch (relation) {
    case 'friend': return { action: 'remove', label: 'ARKADAŞLIKTAN ÇIKAR', danger: true };
    case 'outgoing': return { action: 'cancel', label: 'İSTEĞİ GERİ AL' };
    case 'incoming': return { action: 'accept', label: 'İSTEĞİ KABUL ET' };
    case 'none': return { action: 'request', label: 'ARKADAŞ EKLE' };
    default: return null;
  }
}

// ---------------------------------------------------------------- Oyuncu kartı
export function rankLabel(rankIndex) {
  return MILITARY_RANKS[Math.max(0, Math.min(MILITARY_RANKS.length - 1, rankIndex || 0))];
}

/** Oyuncu kartı satırları [etiket, değer]. */
export function playerCardRows(card) {
  const rate = card.matches > 0 ? `%${Math.round((card.wins / card.matches) * 1000) / 10}` : '-';
  const lg = card.lp > 0 || card.rankedWins > 0 ? getRankedInfo(card.lp).label : 'Dereceli oynamadı';
  return [
    ['RÜTBE', `${rankLabel(card.rankIndex)}  •  Sv ${(card.rankIndex || 0) + 1}`],
    ['LİG', lg],
    ['MAÇ / ZAFER', `${fmtInt(card.matches)} / ${fmtInt(card.wins)}  (${rate})`],
    ['DERECELİ ZAFER', fmtInt(card.rankedWins)],
    ['EN YÜKSEK LİG', RANKED.leagues[Math.max(0, Math.min(RANKED.leagues.length - 1, card.peakLeague || 0))].name],
    ['BAŞARIM', `${card.achievements.length} / ${card.achievementTotal}`],
  ];
}

export function equippedNames(card) {
  return (card.equipped || []).map((id) => (getCosmetic(id) || {}).name).filter(Boolean);
}

/** Sezon sonu özet satırları (sunucunun `prev` kaydından). */
export function seasonEndLines(prev) {
  if (!prev) return [];
  const tiers = (prev.tiers || 0) + (prev.premiumTiers || 0) + (prev.commandTiers || 0);
  const out = [`SEZON ${prev.n} TAMAMLANDI`];
  out.push(tiers > 0 ? `${tiers} ödül otomatik toplandı.` : 'Toplanmamış ödül kalmadı.');
  if (prev.tokens > 0) out.push(`+${fmtInt(prev.tokens)} Jeton hesaba eklendi.`);
  return out;
}

// ---------------------------------------------------------------- Sahne yardımcıları
/** Başarım açıldı bandı: ekranın üstünden mat bir bant iner, ~3 sn durur, çıkar. Parlama yok. Hareketi azalt: anında. */
export function showAchBanner(scene, ids, audio) {
  const ach = getAchievement(ids[0]);
  if (!ach || !scene || !scene.add) return null;
  const w = scene.scale.width;
  const bw = Math.min(w - 16, 420);
  const x = Math.round((w - bw) / 2);
  const bg = rect(scene, x, 0, bw, 46, THEME.card, 1, 90, THEME.gold);
  const t1 = text(scene, x + 14, 8, `BAŞARIM AÇILDI${ids.length > 1 ? `  (+${ids.length - 1})` : ''}`, 10, THEME_CSS.goldSoft, true, 91);
  const t2 = text(scene, x + 14, 23, ach.name, 14, THEME_CSS.text, true, 91);
  const parts = [bg, t1, t2];
  const setY = (y) => { bg.setY(y); t1.setY(y + 8); t2.setY(y + 23); };
  const kill = () => parts.forEach((o) => o && o.destroy && o.destroy());
  if (audio && audio.play) audio.play('click');
  const hold = 3000;
  if (runtime.reduceMotion || !scene.tweens) {
    setY(6);
    scene.time.delayedCall(hold, kill);
    return { kill };
  }
  setY(-50);
  scene.tweens.add({ targets: { v: -50 }, v: 6, duration: 220, onUpdate: (tw, tg) => setY(tg.v), onComplete: () => {
    scene.time.delayedCall(hold, () => scene.tweens.add({ targets: { v: 6 }, v: -50, duration: 220, onUpdate: (tw, tg) => setY(tg.v), onComplete: kill }));
  } });
  return { kill };
}

/** Ortalanmış oyuncu kartı penceresi. Kapat butonu ve dışına dokunma kapatır. */
export function openPlayerCard(scene, card, onClose, audio, onAction = null) {
  const W = scene.scale.width; const H = scene.scale.height;
  const rows = playerCardRows(card);
  const eq = equippedNames(card);
  const pw = Math.min(W - 16, 420);
  const act = onAction ? relationAction(card.relation, card.blocked) : null;
  const more = !!(onAction && card.relation !== 'self');
  const ph = Math.min(H - 6, 96 + rows.length * 22 + 54 + (eq.length ? 26 : 0) + (act ? 46 : 0));
  const px = Math.round((W - pw) / 2); const py = Math.round((H - ph) / 2);
  const parts = [];
  const add = (o) => { parts.push(o); return o; };
  const dim = add(rect(scene, 0, 0, W, H, 0x000000, 0.6, 80));
  dim.setInteractive();
  add(rect(scene, px, py, pw, ph, THEME.panel, 1, 81, THEME.line));
  add(text(scene, px + 14, py + 10, card.name, 18, THEME_CSS.text, true, 82));
  add(text(scene, px + 14, py + 36, `${rankLabel(card.rankIndex)}`, 12, THEME_CSS.goldSoft, true, 82));
  rows.forEach(([k, v], i) => {
    add(text(scene, px + 14, py + 62 + i * 22, k, 11, THEME_CSS.textDim, true, 82));
    add(text(scene, px + pw - 14, py + 62 + i * 22, v, 12, THEME_CSS.text, true, 82).setOrigin(1, 0));
  });
  let y = py + 62 + rows.length * 22;
  if (eq.length) add(text(scene, px + 14, y + 4, `Kuşanılan: ${eq.join(', ')}`, 11, THEME_CSS.textSoft, false, 82));
  const close = () => { parts.forEach((o) => o && o.destroy && o.destroy()); if (onClose) onClose(); };
  const btn = button(scene, 'KAPAT', pw - 28, 38, close, { depth: 83, size: 13, audio });
  btn.setPos(px + 14, py + ph - 48);
  parts.push(btn.bg, btn.txt);
  if (act) {
    const ab = button(scene, act.label, pw - 28, 38, () => { close(); onAction(act.action, card); }, { depth: 83, size: 13, audio, fill: act.danger ? undefined : undefined });
    ab.setPos(px + 14, py + ph - 94);
    parts.push(ab.bg, ab.txt);
  }
  if (more) {
    // "⋯" menüsü (üst sağ): kart satırlarının üstüne açılır: ŞİKAYET / ENGELLE (ENGELİ KALDIR) / SUSTUR (SESİ AÇ).
    const items = [
      { action: 'report', label: 'ŞİKAYET ET' },
      card.blocked ? { action: 'unblock', label: 'ENGELİ KALDIR' } : { action: 'block', label: 'ENGELLE' },
      card.muted ? { action: 'unmute', label: 'SUSTURMAYI KALDIR (OTURUM)' } : { action: 'mute', label: 'SUSTUR (BU OTURUM)' },
    ];
    const menu = [];
    const mPanel = rect(scene, px + 8, py + 58, pw - 16, items.length * 44 + 8, THEME.card, 1, 84, THEME.line);
    mPanel.setVisible(false);
    menu.push(mPanel); parts.push(mPanel);
    items.forEach((it, i) => {
      const b = button(scene, it.label, pw - 32, 38, () => { close(); onAction(it.action, card); }, { depth: 85, size: 12, audio, fill: it.action === 'block' ? undefined : undefined });
      b.setPos(px + 16, py + 62 + i * 44);
      b.bg.setVisible(false); b.txt.setVisible(false);
      if (b.bg.disableInteractive) b.bg.disableInteractive();
      menu.push(b.bg, b.txt); parts.push(b.bg, b.txt);
      b._it = it;
    });
    let openMenu = false;
    const toggle = () => {
      openMenu = !openMenu;
      for (const o of menu) o.setVisible(openMenu);
      for (const o of menu) { if (o.input !== undefined) { if (openMenu && o.setInteractive && o !== mPanel) o.setInteractive({ useHandCursor: true }); else if (!openMenu && o.disableInteractive) o.disableInteractive(); } }
    };
    const mb = button(scene, '⋯', 44, 30, toggle, { depth: 83, size: 18, audio });
    mb.setPos(px + pw - 54, py + 8);
    parts.push(mb.bg, mb.txt);
  }
  return { close, parts };
}
