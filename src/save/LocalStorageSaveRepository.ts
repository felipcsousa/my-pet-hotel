// LocalStorageSaveRepository — fronteira de I/O com localStorage (GRD §99-103,
// v0.3 §63). Parse NUNCA acontece aqui: esta classe só lê/escreve JSON cru e
// nunca lança. A validação vive em simulation/save (SaveSchemaV3 + cadeia de
// migração V1→V2→V3 em migrateSave).

export type SaveWriteStatus = "saved" | "storage-unavailable" | "quota-exceeded";

export class LocalStorageSaveRepository {
  /** Chave do save atual (V3). */
  static readonly CURRENT_KEY = "cat-hotel-save-v3";
  /** Chave do save anterior (V2) — lida para migração, removida no clear. */
  static readonly PREVIOUS_KEY = "cat-hotel-save-v2";
  /** Chave legada (V1) — lida para migração, removida no clear. */
  static readonly LEGACY_KEY = "cat-hotel-save-v1";

  /**
   * Lê os payloads crus (atual + legado). `available: false` significa storage
   * bloqueado/indisponível — o jogo roda sem persistência. Nunca lança.
   */
  loadRaw(): {
    raw: string | null;
    v2Raw: string | null;
    legacyRaw: string | null;
    available: boolean;
  } {
    try {
      return {
        raw: window.localStorage.getItem(LocalStorageSaveRepository.CURRENT_KEY),
        v2Raw: window.localStorage.getItem(LocalStorageSaveRepository.PREVIOUS_KEY),
        legacyRaw: window.localStorage.getItem(LocalStorageSaveRepository.LEGACY_KEY),
        available: true
      };
    } catch {
      return { raw: null, v2Raw: null, legacyRaw: null, available: false };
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

  /** Remove o save atual E o legado (debug: Reset Save — GRD §103). */
  clear(): void {
    try {
      window.localStorage.removeItem(LocalStorageSaveRepository.CURRENT_KEY);
      window.localStorage.removeItem(LocalStorageSaveRepository.PREVIOUS_KEY);
      window.localStorage.removeItem(LocalStorageSaveRepository.LEGACY_KEY);
    } catch {
      // storage indisponível: nada a limpar
    }
  }
}
