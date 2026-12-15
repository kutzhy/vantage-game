// =====================================================================
// VANTAGE: World PvP - server/tutorial.js
// İlk maç eğitimi (Revizyon 28; Revizyon 89: 11 adım): sunucu otoriteli adım takibi.
//
// İstemci "GÖREV TAMAM" diyebilir ama bitişi yalnızca SUNUCU kabul eder (ödül yalnızca sunucudan): adımlar, oyuncunun sunucuya gönderdiği ve
// sunucunun KABUL ettiği gerçek eylemlerden çıkar:
//   expand  : boş araziye (sahipsiz) saldırı başlatıldı
//   factory : Fabrika TAMAMEN kuruldu (iskele bitti: build:done; Revizyon 30)
//   city    : Şehir TAMAMEN kuruldu (iskele bitti: build:done)
//   stack   : ikinci Fabrika, ilk Fabrikanın AYNI köküne (üst üste) TAMAMEN kuruldu (istifleme dersi; Revizyon 89)
//   post    : Savunma Karakolu TAMAMEN kuruldu
//   port    : Liman TAMAMEN kuruldu
//   ship    : Savaş Gemisi kabul edildi (action:warship ok)
//   sam     : SAM TAMAMEN kuruldu
//   silo    : Füze Silosu TAMAMEN kuruldu
//   bomb    : bomba fırlatıldı (action:bomb ok)
//   attack  : rakibe / kabileye saldırı başlatıldı
// Adım sırası zorunlu değildir (istemci sırayla yönlendirir); hepsi görülünce bitiş tek sefer işlenir.
// =====================================================================
import { TUTORIAL } from '../js/config.js';

export class TutorialTracker {
  constructor() {
    this.done = Object.fromEntries(TUTORIAL.steps.map((k) => [k, false]));
    this.finished = false;  // bitiş işlendi mi (tek sefer)
    this.skipped = false;   // oyuncu ATLA dedi: bitiş işlenmez
    this.factoryRoot = -1;  // ilk bitmiş Fabrikanın kök karosu ("stack" adımı bu köke üst üste kurulmalı)
  }

  /**
   * Biten bir inşadan (build:done) sayılacak adımlar. Fabrika: ilki "factory"; sonraki, İLK Fabrikanın AYNI köküne biterse "stack".
   * Başka kökte biten ikinci Fabrika hiçbir adım sayılmaz (istifleme dersi bu köke yığmayı ister).
   */
  buildSteps(buildingId, root) {
    if (buildingId === 'FACTORY') {
      if (!this.done.factory) { this.factoryRoot = root; return ['factory']; }
      return root === this.factoryRoot ? ['stack'] : [];
    }
    const step = stepForBuild(buildingId);
    return step ? [step] : [];
  }

  /** Adım ilk kez görüldüyse true. Bilinmeyen adım / tekrar = false. */
  note(kind) {
    if (this.skipped || this.finished) return false;
    if (!Object.prototype.hasOwnProperty.call(this.done, kind) || this.done[kind]) return false;
    this.done[kind] = true;
    return true;
  }

  get complete() { return TUTORIAL.steps.every((k) => this.done[k]); }

  /** Bitiş işlenmeli mi? (tamam + daha önce işlenmedi + atlanmadı) */
  get completionDue() { return this.complete && !this.finished && !this.skipped; }

  view() { return { ...this.done }; }
}

/** Kabul edilen bir saldırıdan adım adı: sahipsiz hedef = expand, diğer = attack. */
export function stepForAttack(targetOwner, ownerNone = 0) {
  return targetOwner === ownerNone ? 'expand' : 'attack';
}

/** Biten bir inşadan adım adı (Fabrika burada yalnızca "factory"; "stack" için TutorialTracker.buildSteps kökü de değerlendirir). */
export function stepForBuild(buildingId) {
  switch (buildingId) {
    case 'FACTORY': return 'factory';
    case 'CITY': return 'city';
    case 'DEFENSE_POST': return 'post';
    case 'PORT': return 'port';
    case 'SAM': return 'sam';
    case 'MISSILE_SILO': return 'silo';
    default: return null;
  }
}
