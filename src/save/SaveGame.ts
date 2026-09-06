// SaveGame — persistência em localStorage (GRD §99-103).
// Parse sempre seguro: nunca lança, nunca crasha. Validação mínima de shape;
// a validação completa acontece em GameSimulation.fromSave (TDD §66-67).

import type { SaveGameV1 } from "../types/game";

const STORAGE_KEY = "cat-hotel-save-v1";

export interface LoadedSave {
  /** Save válido, se existir. */
  save?: SaveGameV1;
  /** true se havia dados no storage mas estavam corrompidos/ilegíveis. */
  corrupt: boolean;
}

/** Carrega o save do localStorage. Nunca lança. */
export function load(): LoadedSave {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { corrupt: false };
    const parsed: unknown = JSON.parse(raw);
    if (!isPlausibleSave(parsed)) return { corrupt: true };
    return { save: parsed as SaveGameV1, corrupt: false };
  } catch {
    return { corrupt: true };
  }
}

/** Salva o estado. Falhas de quota/privacidade são ignoradas silenciosamente. */
export function save(state: SaveGameV1): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage cheio ou bloqueado — o jogo continua rodando sem persistência.
  }
}

/** Remove o save (debug: Reset Save — GRD §103). */
export function clear(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Checagem barata de shape antes de confiar no JSON parseado. */
function isPlausibleSave(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const s = value as Record<string, unknown>;
  if (s.version !== 1) return false;
  if (typeof s.day !== "number" || !Number.isFinite(s.day)) return false;
  if (typeof s.money !== "number" || !Number.isFinite(s.money)) return false;
  if (typeof s.reputation !== "number" || !Number.isFinite(s.reputation)) return false;
  if (!Array.isArray(s.rooms) || !Array.isArray(s.cats) || !Array.isArray(s.guestQueue)) {
    return false;
  }
  if (typeof s.caretaker !== "object" || s.caretaker === null) return false;
  return true;
}
