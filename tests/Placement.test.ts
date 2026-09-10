// placement — a REGRA ÚNICA de posicionamento consumida pela simulação
// (buildRoom) e pela view (ghosts do modo EXPAND em GameScene). Estes testes
// garantem que as duas faces nunca divergem: placementCandidates é exatamente
// o conjunto de células em que buildRoom tem ok: true.

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { evaluatePlacement, placementCandidates } from "../src/simulation/placement";
import { createInitialLayout } from "../src/simulation/initialLayout";
import { getRoomType } from "../src/data/roomTypes";
import { mulberry32 } from "../src/simulation/rng";

describe("placement — evaluatePlacement (regra pura)", () => {
  it("ordem dos motivos: type → floor-locked → placement-invalid → collision", () => {
    const layout = createInitialLayout();
    expect(evaluatePlacement(layout, "tipo-fantasma", 1, 8)).toEqual({
      ok: false,
      reason: "type-not-found"
    });
    expect(evaluatePlacement(layout, "private-room", 2, 0)).toEqual({
      ok: false,
      reason: "floor-locked"
    });
    expect(evaluatePlacement(layout, "private-room", 1, -1)).toEqual({
      ok: false,
      reason: "placement-invalid"
    });
    // footprint que passa do limite de colunas
    expect(evaluatePlacement(layout, "common-area", 0, 9)).toEqual({
      ok: false,
      reason: "placement-invalid"
    });
    // footprint mais alto que a banda do andar (área 400 no andar 1 de 260)
    expect(evaluatePlacement(layout, "common-area", 1, 8)).toEqual({
      ok: false,
      reason: "placement-invalid"
    });
    // colisão: col 0-1 já é private-room-a
    expect(evaluatePlacement(layout, "private-room", 1, 0)).toEqual({
      ok: false,
      reason: "placement-collision"
    });
    // células livres do layout inicial (col 8-11 do térreo, 4-11 do andar 1)
    expect(evaluatePlacement(layout, "private-room", 1, 4)).toEqual({ ok: true });
    expect(evaluatePlacement(layout, "lounge", 0, 8)).toEqual({ ok: true });
  });

  it("placementCandidates = exatamente as células em que evaluatePlacement dá ok", () => {
    for (const typeId of ["private-room", "lounge", "kitchen", "laundry"]) {
      const layout = createInitialLayout();
      const candidates = placementCandidates(layout, typeId);
      const all: Array<{ floor: number; column: number }> = [];
      for (let floor = 0; floor < layout.floorsUnlocked; floor++) {
        for (let column = 0; column < layout.columnsUnlocked + 2; column++) {
          if (evaluatePlacement(layout, typeId, floor, column).ok) {
            all.push({ floor, column });
          }
        }
      }
      expect(candidates).toEqual(all);
    }
  });

  it("candidates respeitam o footprint no limite do grid (não sugere célula cortada)", () => {
    const layout = createInitialLayout();
    // kitchen = 2 colunas: a última célula válida é a 10 (10-11 dentro de 12)
    const columns = placementCandidates(layout, "kitchen").map(c => c.column);
    expect(Math.max(...columns)).toBe(10);
  });
});

describe("placement — paridade sim ↔ view (mesma regra no buildRoom e no ghost)", () => {
  it("TODA célula do ghost produz buildRoom ok; ao esgotar, ghost vazio e toda construção colide", () => {
    const typeId = "lounge"; // L1, 3 colunas — constrói sem prerequisites extras
    const sim = GameSimulation.newGame(mulberry32(42));
    sim.debugSetLayoutBounds(2, 12);
    sim.debugAddMoney(1_000_000);
    const layout = sim.hotelLayout;

    // A view repinta os ghosts após cada construção — o ciclo do jogo é
    // candidates → build → candidates. Aqui o loop espelha exatamente isso.
    let built = 0;
    for (;;) {
      const ghosts = placementCandidates(layout, typeId);
      if (ghosts.length === 0) break;
      const cell = ghosts[0];
      expect(evaluatePlacement(layout, typeId, cell.floor, cell.column)).toEqual({ ok: true });
      expect(sim.buildRoom(typeId, cell.floor, cell.column)).toEqual({ ok: true });
      built++;
    }
    // Lounge = 3 colunas: andar 1 (livre: 4-11) cabe 2 (4-6, 7-9) e o térreo
    // (livre: 8-11) cabe 1 (8-10) — o ghost ESVAZIA conforme se constrói.
    expect(built).toBe(3);

    // Depois de ocupar tudo, nenhuma construção passa — e o motivo é o mesmo
    // que a view usaria para NÃO pintar o ghost.
    expect(placementCandidates(layout, typeId)).toEqual([]);
    expect(sim.buildRoom(typeId, 0, 0)).toEqual({ ok: false, reason: "placement-collision" });
  });

  it("ghost do quarto privativo reflete o layout inicial: andar 1 livre da col 4 em diante", () => {
    const layout = createInitialLayout();
    const floor1Columns = placementCandidates(layout, "private-room")
      .filter(c => c.floor === 1)
      .map(c => c.column);
    // Colunas 4-11 livres; 11 não cabe (2 colunas: 10 é a última).
    expect(floor1Columns).toEqual([4, 5, 6, 7, 8, 9, 10]);
  });

  it("o tipo não muda a regra: footprint define a última coluna candidata", () => {
    const layout = createInitialLayout();
    expect(getRoomType("private-room").footprint.width).toBe(380); // 2 colunas
    expect(placementCandidates(layout, "private-room")).toEqual([
      { floor: 0, column: 8 },
      { floor: 0, column: 9 },
      { floor: 0, column: 10 },
      { floor: 1, column: 4 },
      { floor: 1, column: 5 },
      { floor: 1, column: 6 },
      { floor: 1, column: 7 },
      { floor: 1, column: 8 },
      { floor: 1, column: 9 },
      { floor: 1, column: 10 }
    ]);
  });
});
