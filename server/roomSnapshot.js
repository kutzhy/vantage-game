// =====================================================================
// VANTAGE: World PvP - server/roomSnapshot.js
// ODA YEDEĞİ (Room Snapshot) - Revizyon 22, 1. Aşama.
//
// Sunucu yeniden başladığında (güncelleme, çökme, Render yeniden dağıtımı) oynanmakta olan maçlar
// kaybolmasın diye aktif maçların anlık görüntüsü periyodik olarak diske yazılır; sunucu açılırken
// geri yüklenir. Oyuncular normal "session:resume" akışıyla maça döner.
//
// Yedeklenen: harita sahipliği + binalar + harabeler, asker / altın / eleme durumu, ittifak ve ihanet,
//   yoldaki bombalar ve deniz çıkarmaları, bomba / saldırı bekleme süreleri, AI komutan ve kabile kayıtları,
//   oyuncu kayıtları (sahip, bayrak, kozmetik, yeniden bağlanma anahtarı), Ranked sıralama kayıtları.
//   görev / başarım sayaçları (MatchLedger: karo, bomba, yıkım, inşa, eylem).
// Yedeklenmeyen (bilinçli): kara saldırılarının cephe kuyruğu (ortak sınırdan yeniden kurulur; kurulamazsa
//   askerler sahibine İADE edilir), iniş yapmakta olan deniz saldırıları (askerler İADE edilir),
//   bekleyen olay / delta kuyrukları (istemci tam harita alır), AI rastgele sayı üreteci (yeni tohum).
//
// Kayıp penceresi: en çok `intervalMs` (varsayılan 10 sn). Güvenli kapanışta (SIGTERM) ayrıca anlık yedek
// alınır, o durumda kayıp ~0'dır. Sunucu diski kaybolursa yedek de kaybolur: Render'da KALICI DİSK gerekir.
// Saf Node; oyun sistemlerinin exportState / importState yöntemlerini kullanır.
// =====================================================================
import fs from 'fs';
import path from 'path';

export const SNAPSHOT = Object.freeze({
  version: 1,
  intervalMs: 10_000,           // yedek aralığı
  maxAgeMs: 10 * 60 * 1000,     // bundan eski yedek geri yüklenmez
  restoreGraceMs: 45_000,       // geri yüklenen oyunculara dönmeleri için tanınan süre (sonra AI devralır)
});

export const bytesToB64 = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
export const b64ToBytes = (s) => new Uint8Array(Buffer.from(String(s), 'base64'));

/** Oyuncu kaydından yalnızca kalıcı alanlar (zamanlayıcı / bağlantı nesneleri yazılmaz). */
function pickPlayer(p) {
  return {
    id: p.id,
    ownerId: p.ownerId,
    name: p.name,
    isAI: !!p.isAI,
    slot: p.slot,
    color: p.color,
    rankIndex: p.rankIndex,
    flag: p.flag || null,
    cos: p.cos || {},
    lp: p.lp || 0,
    accountId: p.accountId || null,
    sessionId: p.sessionId || null,
    rankedSettled: !!p.rankedSettled,
    rankedResult: p.rankedResult || null,
    adopted: !!p.adopted,
    left: !!p.left,
    rewarded: !!p.rewarded,
    progressed: !!p.progressed,
    eliminatedAtMs: p.eliminatedAtMs == null ? null : p.eliminatedAtMs,
  };
}

/** Bir oyunun (Game) tüm sistemlerini JSON'a yazılabilir hale getirir. */
export function captureGame(g) {
  const ms = g.map.exportState();
  return {
    elapsedMs: g.elapsedMs,
    tickCount: g.tickCount,
    suddenDeath: !!g.suddenDeath,
    map: {
      owner: bytesToB64(ms.owner),
      buildings: ms.buildings,
      ruins: g.map.exportRuins(g.combat.time),
      scars: ms.scars, // Revizyon 54: kalıcı bomba izleri
    },
    troops: g.troops.exportState(),
    economy: g.economy.exportState(),
    combat: g.combat.exportState(),
    ai: g.ai.exportState(),
    trade: g.trade ? g.trade.exportState() : null, // ticaret gemileri + savaş gemileri (Revizyon 35)
    convoy: g.convoy ? g.convoy.exportState() : null, // yoldaki kamyonlar (yollar taramayla yeniden kurulur; Revizyon 43)
    ledger: g.ledger ? g.ledger.exportState() : null, // görev / başarım sayaçları
    report: g.report ? g.report.exportState() : null, // maç raporu sayaçları (Revizyon 26)
  };
}

/**
 * Yedeği TAZE kurulmuş sistemlere (map, troops, combat, economy, ai) yükler.
 * Sıra önemlidir: harita -> asker -> savaş (iade için asker sistemi gerekir) -> ekonomi -> AI.
 * @returns {{restoredAttacks:number, refundedAttacks:number, refundedTroops:number, elapsedMs:number,
 *   tickCount:number, suddenDeath:boolean}}
 */
export function applyGame(g, state) {
  if (!state || !state.map || typeof state.map.owner !== 'string') throw new Error('snapshot: harita yok');
  const owner = b64ToBytes(state.map.owner);
  if (owner.length !== g.map.size) throw new Error(`snapshot: harita boyutu uyumsuz (${owner.length} != ${g.map.size})`);

  g.map.importState({ owner, buildings: state.map.buildings || [], ruins: state.map.ruins || [], scars: state.map.scars });
  g.troops.importState(state.troops || {});
  const combatInfo = g.combat.importState(state.combat || {});
  g.economy.importState(state.economy || {});
  g.ai.importState(state.ai || {});
  if (g.trade) g.trade.importState(state.trade || null); // eski yedekte yoksa boş başlar
  if (g.convoy) g.convoy.importState(state.convoy || null); // eski yedekte yoksa boş başlar
  if (g.ledger) g.ledger.importState(state.ledger || null);
  if (g.report) g.report.importState(state.report || null); // eski yedekte yoksa boş başlar

  g.elapsedMs = Number.isFinite(state.elapsedMs) ? state.elapsedMs : 0;
  g.tickCount = Number.isFinite(state.tickCount) ? Math.floor(state.tickCount) : 0;
  g.suddenDeath = !!state.suddenDeath;
  g.troops.setSuddenDeath(g.suddenDeath);
  g.economy.setSuddenDeath(g.suddenDeath);
  return { ...combatInfo, elapsedMs: g.elapsedMs, tickCount: g.tickCount, suddenDeath: g.suddenDeath };
}

/** Oynanmakta olan bir odanın yedeği. */
export function captureRoom(room, now = Date.now()) {
  return {
    v: SNAPSHOT.version,
    savedAt: now,
    room: {
      id: room.id,
      mode: room.mode,
      startedAt: room.startedAt,
      placements: [...room.placements],
      players: [...room.players.values()].map(pickPlayer),
    },
    game: captureGame(room.game),
  };
}

/** Yedek geri yüklenebilir mi? (sürüm, yaş, temel şekil) */
export function isRestorable(snap, now = Date.now(), maxAgeMs = SNAPSHOT.maxAgeMs) {
  return !!snap && snap.v === SNAPSHOT.version && Number.isFinite(snap.savedAt) &&
    now - snap.savedAt <= maxAgeMs && now - snap.savedAt >= -60_000 &&
    !!snap.room && typeof snap.room.id === 'string' && Array.isArray(snap.room.players) && !!snap.game;
}

// ---------------------------------------------------------------------
// DOSYA
// ---------------------------------------------------------------------
export class SnapshotStore {
  /** @param {{filePath:string, persist?:boolean}} opts */
  constructor(opts) {
    this.filePath = opts.filePath;
    this.persist = opts.persist !== false;
    this.hasFile = false;
  }

  /** Tüm yedekleri atomik yazar (geçici dosya + rename). Liste boşsa dosyayı siler. */
  write(snapshots, now = Date.now()) {
    if (!this.persist) return false;
    try {
      if (!snapshots || snapshots.length === 0) {
        if (this.hasFile) {
          try { fs.unlinkSync(this.filePath); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
          this.hasFile = false;
        }
        return true;
      }
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: SNAPSHOT.version, savedAt: now, rooms: snapshots }));
      fs.renameSync(tmp, this.filePath);
      this.hasFile = true;
      return true;
    } catch (err) {
      console.warn('[yedek] oda yedeği yazılamadı:', err && err.message);
      return false;
    }
  }

  /** Dosyadaki yedekler (bozuk / yok ise boş liste). */
  read() {
    if (!this.persist) return [];
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      this.hasFile = true;
      return data && Array.isArray(data.rooms) ? data.rooms : [];
    } catch (err) {
      if (!err || err.code !== 'ENOENT') console.warn('[yedek] oda yedeği okunamadı, yok sayılıyor:', err && err.message);
      return [];
    }
  }
}
