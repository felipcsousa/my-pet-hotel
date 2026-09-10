// parseSave — fronteira de carga (QUEBRA CONTROLADA de save, decisão 2026-09):
// apenas a versão atual (4) entra. Saves de versões anteriores NÃO migram —
// o jogo que eles descrevem (quartos bloqueados pré-colocados + unlockRoom)
// não existe mais. Payload original permanece intacto no storage.

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { parseSavePayload } from "../src/simulation/save/parseSave";

const rng = () => 0.5;

function currentSavePayload(): string {
  const sim = GameSimulation.newGame(rng);
  sim.debugAddMoney(200);
  sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
  return JSON.stringify(sim.toSave());
}

describe("parseSavePayload — quebra controlada", () => {
  it("save atual (v4) valida e carrega na simulação", () => {
    const parsed = parseSavePayload(currentSavePayload());
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.save.version).toBe(4);
    const sim = GameSimulation.fromSave(parsed.save);
    expect(sim.privateRoomCount()).toBe(2);
  });

  it("save de versão anterior (v3/v1) é REJEITADO, nunca migrado", () => {
    const v4 = JSON.parse(currentSavePayload()) as Record<string, unknown>;
    for (const oldVersion of [1, 2, 3]) {
      const older = JSON.stringify({ ...v4, version: oldVersion });
      const outcome = parseSavePayload(older);
      expect("error" in outcome, `versão ${oldVersion} deveria ser rejeitada`).toBe(true);
    }
  });

  it("nunca lança: payload podre vira { error }", () => {
    expect("error" in parseSavePayload("não é json")).toBe(true);
    expect("error" in parseSavePayload("{}")).toBe(true);
    expect("error" in parseSavePayload("42")).toBe(true);
    expect("error" in parseSavePayload(JSON.stringify({ version: 99 }))).toBe(true);

    const broken = JSON.parse(currentSavePayload()) as Record<string, unknown>;
    broken.money = "rico";
    expect("error" in parseSavePayload(JSON.stringify(broken))).toBe(true);
  });

  it("invariante violada vira { error } (nunca carrega quebrado)", () => {
    const save = JSON.parse(currentSavePayload()) as {
      hotelLayout: { rooms: Array<{ furniture: Array<{ slotId: string }> }> };
    };
    save.hotelLayout.rooms[0].furniture[0].slotId = "slot-fantasma";
    expect("error" in parseSavePayload(JSON.stringify(save))).toBe(true);
  });
});
