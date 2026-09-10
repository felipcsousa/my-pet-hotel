// LocalStorageSaveRepository — fronteira de I/O com localStorage (GRD §99-103).
// Parse NUNCA acontece aqui: esta classe só lê/escreve JSON cru e nunca lança.
// A validação vive em simulation/save (SaveSchema + parseSave).
// QUEBRA CONTROLADA: existe UMA chave (v4). Saves de chaves antigas (v1-v3)
// são ignorados — não migram (ver SaveSchema.ts).

export type SaveWriteStatus = "saved" | "storage-unavailable" | "quota-exceeded";

export class LocalStorageSaveRepository {
  /** Chave do save atual (v4). */
  static readonly CURRENT_KEY = "cat-hotel-save-v4";
  /** Chaves de versões anteriores — só são LIMPAS no reset; nunca lidas. */
  private static readonly STALE_KEYS = ["cat-hotel-save-v3", "cat-hotel-save-v2", "cat-hotel-save-v1"];

  /**
   * Lê o payload cru do save atual. `available: false` significa storage
   * bloqueado/indisponível — o jogo roda sem persistência. Nunca lança.
   */
  loadRaw(): { raw: string | null; available: boolean } {
    try {
      return {
        raw: window.localStorage.getItem(LocalStorageSaveRepository.CURRENT_KEY),
        available: true
      };
    } catch {
      return { raw: null, available: false };
    }
  }

  /** Escreve o payload. Classifica a falha (cota × storage bloqueado). Nunca lança. */
  saveRaw(payload: string): SaveWriteStatus {
    try {
      window.localStorage.setItem(LocalStorageSaveRepository.CURRENT_KEY, payload);
      return "saved";
    } catch (error) {
      // Safari/Chrome lançam QuotaExceededError; navegadores antigos, código 22.
      const quota =
        error instanceof DOMException &&
        (error.name === "QuotaExceededError" || error.code === 22);
      return quota ? "quota-exceeded" : "storage-unavailable";
    }
  }

  /** Remove o save atual E resíduos de versões antigas (debug: Reset Save — GRD §103). */
  clear(): void {
    try {
      window.localStorage.removeItem(LocalStorageSaveRepository.CURRENT_KEY);
      for (const key of LocalStorageSaveRepository.STALE_KEYS) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // storage indisponível: nada a limpar
    }
  }
}
