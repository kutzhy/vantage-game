// =====================================================================
// VANTAGE: World PvP - server/tutorial.js
// İlk maç eğitimi (Revizyon 28): sunucu otoriteli adım takibi.
//
// İstemci "GÖREV TAMAM" diyebilir ama bitişi yalnızca SUNUCU kabul eder (ödül YOK, yalnızca bayrak): adımlar, oyuncunun sunucuya gönderdiği ve
// sunucunun KABUL ettiği gerçek eylemlerden çıkar:
//   expand  : boş araziye (sahipsiz) saldırı başlatıldı
//   factory : Fabrika TAMAMEN kuruldu (iskele bitti: build:done; Revizyon 30)
//   city    : Şehir TAMAMEN kuruldu (iskele bitti: build:done)
//   attack  : rakibe / kabileye saldırı başlatıldı
// Adım sırası zorunlu değildir (istemci sırayla yönlendirir); dördü de görülünce bitiş tek sefer işlenir.
// =====================================================================
import { TUTORIAL } from '../js/config.js';

export class TutorialTracker {
  constructor() {
    this.done = Object.fromEntries(TUTORIAL.steps.map((k) => [k, false]));
    this.finished = false;  // bitiş işlendi mi (tek sefer)
    this.skipped = false;   // oyuncu ATLA dedi: bitiş işlenmez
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

/** Biten bir inşadan adım adı (yalnızca Fabrika ve Şehir sayılır; yığındaki her biten bina sayılır). */
export function stepForBuild(buildingId) {
  if (buildingId === 'FACTORY') return 'factory';
  if (buildingId === 'CITY') return 'city';
  return null;
}
