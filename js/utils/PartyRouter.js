// =====================================================================
// VANTAGE: World PvP - js/utils/PartyRouter.js
// LOBİ YÖNLENDİRİCİSİ (Revizyon 94): lider BAŞLAT dediğinde sunucu her üyeye PARTY_GO yollar. Üye hangi ekranda olursa olsun
// (Menü, Sosyal, Mağaza ...) buradan GameScene'e geçer; GameScene normal LOBBY_JOIN'i lobi kimliğiyle (partyId) yollar.
// Maçta / lobide olan (GameScene), giriş ekranında (Auth / Splash) olan ya da yüklenen oyuncu yönlendirilmez.
// =====================================================================
import { fadeTo } from './Transitions.js';

/** Yönlendirmenin güvenle yapılabileceği, oyun dışı ekranlar. */
export const PARTY_ROUTABLE = Object.freeze([
  'MenuScene', 'SocialScene', 'StoreScene', 'ProfileScene', 'QuestScene', 'SeasonScene',
  'InventoryScene', 'LeaderboardScene', 'RankedScene', 'SettingsScene', 'ChatScene',
]);

const RETRY_MS = 450;
const MAX_TRIES = 6;

/** @returns {'started'|'ignored'|'retry'} */
export function routePartyGo(game, payload) {
  if (!game || !game.scene || typeof game.scene.getScenes !== 'function') return 'ignored';
  const p = payload && typeof payload === 'object' ? payload : {};
  if (typeof p.partyId !== 'string' || !p.partyId) return 'ignored';
  const active = game.scene.getScenes(true).filter((s) => s && s.scene && s.scene.key !== 'LoadingScene');
  if (active.some((s) => s.scene.key === 'GameScene')) return 'ignored'; // zaten maçta / lobide
  const sc = active.find((s) => PARTY_ROUTABLE.includes(s.scene.key));
  if (!sc) return 'ignored';
  const ok = fadeTo(sc, 'GameScene', { mode: p.mode === 'ranked' ? 'ranked' : 'casual', custom: p.mode === 'custom', partyId: p.partyId });
  return ok ? 'started' : 'retry';
}

/** GO geldiğinde yönlendirir; ekran o anda kapanıyorsa (geçiş sürerken) kısa aralıkla birkaç kez dener. */
export function installPartyRouter(game, world) {
  const go = (p, tries = 0) => {
    const r = routePartyGo(game, p);
    if (r === 'retry' && tries < MAX_TRIES) setTimeout(() => go(p, tries + 1), RETRY_MS);
  };
  return world.on('partyGo', (p) => go(p));
}
