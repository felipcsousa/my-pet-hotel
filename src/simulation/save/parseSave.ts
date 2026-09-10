// parseSave — fronteira de carga do save (JSON cru → SaveGame validado).
// Nunca lança: parseSavePayload devolve { error } em qualquer falha e o app
// decide (novo jogo + toast; payload original fica intacto no storage).
//
// QUEBRA CONTROLADA (decisão 2026-09): NÃO existe migração de versões
// anteriores. A onda de arquitetura removeu os quartos bloqueados
// pré-colocados e o verbo unlockRoom — saves ≤ v3 descrevem um jogo que não
// existe mais. Pré-release, uma quebra limpa vale mais que uma camada de
// compatibilidade a mais (ver SaveSchema.ts e docs/TDD.md §Save).

import {
  validateInvariants,
  validateSave,
  type SaveGame
} from "./SaveSchema";

export type ParseSaveOutcome = { save: SaveGame } | { error: string };

/** JSON cru → save validado (shape + invariantes). Só a versão atual (4) entra. */
export function parseSavePayload(raw: string): ParseSaveOutcome {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { error: "Save inválido: não é um objeto" };
    }
    const version = (parsed as Record<string, unknown>).version;
    if (version !== 4) {
      return { error: "Save de versão anterior — incompatível com esta build (quebra controlada)." };
    }
    const save = validateSave(parsed);
    const problems = validateInvariants(save);
    if (problems.length > 0) return { error: `Save inválido: ${problems[0]}` };
    return { save };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
