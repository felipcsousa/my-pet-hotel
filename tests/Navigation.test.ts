// Navigation — rotas entre instâncias NUNCA atravessam parede ou laje (GRD §44).
// Pura sobre HotelLayoutState + hotelGeometry: sem Phaser, roda em vitest direto.

import { describe, expect, it } from "vitest";
import {
  PX_PER_SECOND,
  planRoute,
  resolveRouteNode,
  roomAtPoint
} from "../src/simulation/Navigation";
import { createInitialLayout } from "../src/simulation/initialLayout";
import { getRoomType } from "../src/data/roomTypes";
import { balance } from "../src/data/balance";
import {
  floorIndexOfY,
  floorWalkY,
  stairwayForRoom,
  worldPositionForLocalPoint
} from "../src/world/hotelGeometry";
import type { HotelLayoutState, RoomInstanceState } from "../src/types/game";

/** Layout com os quartos 3/4 CONSTRUÍDOS nas colunas 4 e 6 do andar 1
    (alvo do arco MVP) — os pousos caem na Sala de Serviço. */
function layoutWithRooms34(): HotelLayoutState {
  const layout = createInitialLayout();
  const built = (id: string, column: number): RoomInstanceState => ({
    id,
    typeId: "private-room",
    unlocked: true,
    placement: { floor: 1, column },
    level: 1,
    hygiene: 100,
    occupantCatId: null,
    furniture: [],
    production: []
  });
  layout.rooms = [...layout.rooms, built("quarto-3", 4), built("quarto-4", 6)];
  return layout;
}

/** Layout sintético com 3 andares (testes de cadeia de escadas). */
function threeFloorLayout(): HotelLayoutState {
  const layout = createInitialLayout();
  layout.floorsUnlocked = 3;
  const extra: RoomInstanceState = {
    id: "private-room-e",
    typeId: "private-room",
    unlocked: true,
    placement: { floor: 2, column: 0 },
    level: 1,
    hygiene: 100,
    occupantCatId: null,
    furniture: [],
    production: []
  };
  layout.rooms = [...layout.rooms, extra];
  return layout;
}

function doorOf(layout: HotelLayoutState, id: string) {
  const room = layout.rooms.find(r => r.id === id)!;
  const type = getRoomType(room.typeId);
  return worldPositionForLocalPoint(
    type,
    room.placement,
    type.navigationPoints.find(p => p.id === "door")!
  );
}

function stairwayOf(room: RoomInstanceState) {
  return stairwayForRoom(getRoomType(room.typeId), room.placement)!;
}

describe("Navigation — roomAtPoint (bounds por instância)", () => {
  it("identifica a sala pelo ponto", () => {
    const layout = createInitialLayout();
    expect(roomAtPoint(layout, 210, 150)).toBe("private-room-a");
    expect(roomAtPoint(layout, 600, 150)).toBe("private-room-b");
    // colunas 4+ do andar 1 estão livres (quartos 3/4 são CONSTRUÍDOS ali)
    expect(roomAtPoint(layout, 1000, 150)).toBe(null);
    expect(roomAtPoint(layout, 415, 500)).toBe("common-area-a");
    expect(roomAtPoint(layout, 1200, 500)).toBe("service-area-a");
    expect(roomAtPoint(layout, -50, 150)).toBe(null);
  });
});

describe("Navigation — planRoute", () => {
  it("mesma instância: porta → alvo local, duração ≥ minSecondsToPoint", () => {
    const layout = createInitialLayout();
    const route = planRoute(layout, "private-room-a", "private-room-a", { x: 100, y: 218 });
    expect(route.points.length).toBe(2);
    expect(route.points[0]).toEqual(doorOf(layout, "private-room-a"));
    expect(route.totalDistance).toBeGreaterThan(0);
    expect(route.estimatedDuration).toBeGreaterThanOrEqual(balance.travel.minSecondsToPoint);
  });

  it("mesmo andar, instâncias diferentes: porta → porta (sem alvo, rota termina na porta)", () => {
    const layout = createInitialLayout();
    const route = planRoute(layout, "common-area-a", "service-area-a");
    expect(route.nodes).toEqual([
      "room:common-area-a:door",
      "room:service-area-a:door"
    ]);
    expect(route.points[1]).toEqual(doorOf(layout, "service-area-a"));
    expect(route.estimatedDuration).toBeGreaterThanOrEqual(balance.travel.minSecondsBetweenRooms);
  });

  it("quarto (andar de cima) → área comum: desce pela escada DO PRÓPRIO quarto", () => {
    const layout = createInitialLayout();
    const route = planRoute(layout, "private-room-a", "common-area-a");
    const topIndex = route.nodes.indexOf("stair:private-room-a:top");
    const bottomIndex = route.nodes.indexOf("stair:private-room-a:bottom");
    expect(topIndex).toBeGreaterThan(-1);
    expect(bottomIndex).toBe(topIndex + 1); // topo → pouso, nessa ordem
    // topo na linha de caminhada do andar 1, pouso na do térreo
    expect(route.points[topIndex].y).toBeCloseTo(floorWalkY(1), 5);
    expect(route.points[bottomIndex].y).toBeCloseTo(floorWalkY(0), 5);
  });

  it("térreo → quarto: sobe pela escada do quarto DE DESTINO", () => {
    const layout = createInitialLayout();
    const route = planRoute(layout, "common-area-a", "private-room-b");
    const bottomIndex = route.nodes.indexOf("stair:private-room-b:bottom");
    const topIndex = route.nodes.indexOf("stair:private-room-b:top");
    expect(bottomIndex).toBeGreaterThan(-1);
    expect(topIndex).toBe(bottomIndex + 1); // pouso → topo
  });

  it("quartos 3 e 4 CONSTRUÍDOS (col 4/6) pousam na ÁREA DE SERVIÇO; 1 e 2 na ÁREA COMUM", () => {
    const layout = layoutWithRooms34();
    for (const id of ["private-room-a", "private-room-b"]) {
      const room = layout.rooms.find(r => r.id === id)!;
      expect(roomAtPoint(layout, stairwayOf(room).bottom.x, stairwayOf(room).bottom.y)).toBe(
        "common-area-a"
      );
    }
    for (const id of ["quarto-3", "quarto-4"]) {
      const room = layout.rooms.find(r => r.id === id)!;
      expect(roomAtPoint(layout, stairwayOf(room).bottom.x, stairwayOf(room).bottom.y)).toBe(
        "service-area-a"
      );
    }
  });

  it("3 andares: rota do andar 2 até o térreo contém ≥2 pares de escada", () => {
    const layout = threeFloorLayout();
    const route = planRoute(layout, "private-room-e", "common-area-a");
    const stairNodeCount = route.nodes.filter(n => n.startsWith("stair:")).length;
    expect(stairNodeCount).toBeGreaterThanOrEqual(4); // ≥2 pares topo/pouso
    // Todo trecho entre andares é um trecho de escada (auditoria de laje).
    for (let i = 0; i < route.points.length - 1; i++) {
      const p = route.points[i];
      const q = route.points[i + 1];
      if (floorIndexOfY(p.y) === floorIndexOfY(q.y)) continue;
      const bothStairNodes =
        route.nodes[i].startsWith("stair:") && route.nodes[i + 1].startsWith("stair:");
      const sameStair =
        route.nodes[i].split(":")[1] === route.nodes[i + 1].split(":")[1];
      expect(bothStairNodes && sameStair, `trecho ${i} cruza andares fora de escada`).toBe(true);
    }
  });

  it("consistência de duração: estimada = clamp(distância/152, mín, máx)", () => {
    const layout = threeFloorLayout();
    const cases: Array<[string, string, { x: number; y: number } | undefined]> = [
      ["private-room-a", "private-room-a", { x: 60, y: 218 }],
      ["private-room-a", "common-area-a", undefined],
      ["private-room-e", "service-area-a", undefined],
      ["common-area-a", "private-room-b", undefined]
    ];
    const max = balance.walkSecondsPerRoomWidth * balance.travel.maxSecondsScale;
    for (const [from, to, target] of cases) {
      const route = planRoute(layout, from, to, target);
      const sameRoom = from === to;
      const min = sameRoom
        ? balance.travel.minSecondsToPoint
        : balance.travel.minSecondsBetweenRooms;
      expect(route.estimatedDuration).toBeCloseTo(
        Math.min(max, Math.max(min, route.totalDistance / PX_PER_SECOND)),
        10
      );
      expect(route.estimatedDuration).toBeLessThanOrEqual(max);
      // nodes[i] ↔ points[i]
      expect(route.nodes.length).toBe(route.points.length);
    }
  });

  it("resolveRouteNode devolve os MESMOS pontos dos ids da rota", () => {
    const layout = threeFloorLayout();
    const route = planRoute(layout, "private-room-e", "common-area-a");
    route.nodes.forEach((node, i) => {
      const resolved = resolveRouteNode(layout, node);
      if (node.endsWith(":target")) {
        expect(resolved).toBeNull(); // ponto transitório: a view usa actionTargetId
      } else {
        expect(resolved).not.toBeNull();
        expect(resolved!.x).toBeCloseTo(route.points[i].x, 5);
        expect(resolved!.y).toBeCloseTo(route.points[i].y, 5);
      }
    });
  });
});

describe("Navigation — auditoria de rotas (todas as portas × portas)", () => {
  it("nenhum par de portas produz trecho entre andares fora de uma escada", () => {
    const layout = createInitialLayout();
    for (const from of layout.rooms) {
      for (const to of layout.rooms) {
        if (from.id === to.id) continue;
        const route = planRoute(layout, from.id, to.id);
        for (let i = 0; i < route.points.length - 1; i++) {
          const p = route.points[i];
          const q = route.points[i + 1];
          if (floorIndexOfY(p.y) === floorIndexOfY(q.y)) continue;
          const bothStairNodes =
            route.nodes[i].startsWith("stair:") && route.nodes[i + 1].startsWith("stair:");
          const sameStair = route.nodes[i].split(":")[1] === route.nodes[i + 1].split(":")[1];
          expect(
            bothStairNodes && sameStair,
            `trecho (${p.x},${p.y})→(${q.x},${q.y}) cruza a laje fora de uma escada`
          ).toBe(true);
        }
      }
    }
  });
});
