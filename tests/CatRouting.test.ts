// CatRouting — rotas de waypoints NUNCA atravessam parede ou laje (GRD §44).
// Função pura sobre data/rooms.ts: sem Phaser, roda em vitest direto.

import { describe, expect, it } from "vitest";
import {
  buildCatRoute,
  isTopFloor,
  roomAtPoint,
  type RoutePoint
} from "../src/game/catRouting";
import { GROUND_WALK_Y, stairwayFor } from "../src/data/rooms";

const TOP_WALK_Y = 248;

function routeEquals(actual: RoutePoint[], expected: RoutePoint[]): void {
  expect(actual.length).toBe(expected.length);
  actual.forEach((p, i) => {
    expect(p.x).toBeCloseTo(expected[i].x, 5);
    expect(p.y).toBeCloseTo(expected[i].y, 5);
  });
}

describe("CatRouting — roomAtPoint / isTopFloor", () => {
  it("identifica a sala pelo ponto", () => {
    expect(roomAtPoint(210, 150)).toBe("room-1");
    expect(roomAtPoint(605, 150)).toBe("room-2");
    expect(roomAtPoint(1000, 150)).toBe("room-3");
    expect(roomAtPoint(1400, 150)).toBe("room-4");
    expect(roomAtPoint(415, 500)).toBe("common-area");
    expect(roomAtPoint(1215, 500)).toBe("service-area");
    expect(roomAtPoint(-50, 150)).toBe(null);
  });

  it("separa os andares pela laje", () => {
    expect(isTopFloor(TOP_WALK_Y)).toBe(true);
    expect(isTopFloor(GROUND_WALK_Y)).toBe(false);
  });
});

describe("CatRouting — buildCatRoute", () => {
  it("mesmo andar: rota direta em um trecho", () => {
    const route = buildCatRoute({ x: 100, y: TOP_WALK_Y }, { x: 300, y: TOP_WALK_Y });
    routeEquals(route.points, [
      { x: 100, y: TOP_WALK_Y },
      { x: 300, y: TOP_WALK_Y }
    ]);
    expect(route.legLengths).toHaveLength(1);
  });

  it("quarto (andar de cima) → área comum: desce pela escada DO PRÓPRIO quarto", () => {
    const from = { x: 210, y: TOP_WALK_Y }; // centro do quarto 1
    const to = { x: 415, y: GROUND_WALK_Y };
    const route = buildCatRoute(from, to);
    const stair = stairwayFor("room-1")!;
    routeEquals(route.points, [from, stair.top, stair.bottom, to]);
  });

  it("térreo → quarto: sobe pela escada do quarto DE DESTINO", () => {
    const from = { x: 600, y: GROUND_WALK_Y }; // área comum
    const to = { x: 605, y: TOP_WALK_Y }; // centro do quarto 2
    const route = buildCatRoute(from, to);
    const stair = stairwayFor("room-2")!;
    routeEquals(route.points, [from, stair.bottom, stair.top, to]);
  });

  it("área comum ↔ serviço: direto (mesmo piso aberto, sem escada)", () => {
    const route = buildCatRoute(
      { x: 400, y: GROUND_WALK_Y },
      { x: 1200, y: GROUND_WALK_Y }
    );
    expect(route.points).toHaveLength(2);
  });

  it("quartos 3 e 4 pousam na ÁREA DE SERVIÇO", () => {
    for (const roomId of ["room-3", "room-4"] as const) {
      const stair = stairwayFor(roomId)!;
      const room = roomAtPoint(stair.bottom.x, stair.bottom.y);
      expect(room).toBe("service-area");
    }
  });

  it("quartos 1 e 2 pousam na ÁREA COMUM", () => {
    for (const roomId of ["room-1", "room-2"] as const) {
      const stair = stairwayFor(roomId)!;
      expect(roomAtPoint(stair.bottom.x, stair.bottom.y)).toBe("common-area");
    }
  });

  it("nenhum trecho cruza os andares fora da escada (auditoria de rotas)", () => {
    // Exaustivo: centro de cada sala → centro de cada sala. Todo trecho
    // inter-andar precisa ser um trecho de escada (topo↔pouso).
    const centers: Array<{ id: string; x: number; y: number }> = [
      { id: "room-1", x: 210, y: 150 },
      { id: "room-2", x: 605, y: 150 },
      { id: "room-3", x: 1000, y: 150 },
      { id: "room-4", x: 1402, y: 150 },
      { id: "common-area", x: 415, y: 500 },
      { id: "service-area", x: 1215, y: 500 }
    ];
    for (const a of centers) {
      for (const b of centers) {
        if (a === b) continue;
        const route = buildCatRoute({ x: a.x, y: a.y }, { x: b.x, y: b.y });
        for (let i = 0; i < route.points.length - 1; i++) {
          const p = route.points[i];
          const q = route.points[i + 1];
          const crossesFloors = isTopFloor(p.y) !== isTopFloor(q.y);
          if (!crossesFloors) continue;
          const isStairLeg = ["room-1", "room-2", "room-3", "room-4"].some(id => {
            const stair = stairwayFor(id as never)!;
            return (
              (p.x === stair.top.x && p.y === stair.top.y && q.x === stair.bottom.x && q.y === stair.bottom.y) ||
              (p.x === stair.bottom.x && p.y === stair.bottom.y && q.x === stair.top.x && q.y === stair.top.y)
            );
          });
          expect(
            isStairLeg,
            `trecho ${a.id}→${b.id} cruza a laje fora de uma escada: (${p.x},${p.y})→(${q.x},${q.y})`
          ).toBe(true);
        }
      }
    }
  });
});
