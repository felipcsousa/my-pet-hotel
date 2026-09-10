// Hotel + initialLayout — registro de instâncias (Map), placement no grid e
// lookup dinâmico (getRoom após buildRoom/removeRoom).
// A validação de placement (colisão/grid/banda) vive em simulation/placement.ts
// e é testada em Placement.test.ts.

import { describe, expect, it } from "vitest";
import { Hotel } from "../src/simulation/Hotel";
import { createInitialLayout } from "../src/simulation/initialLayout";
import { hotelGeometry, floorTopY, floorWalkY, slabMidY, worldBoundsForRoom } from "../src/world/hotelGeometry";
import { getRoomType } from "../src/data/roomTypes";
import type { HotelLayoutState, RoomInstanceState } from "../src/types/game";

function freshHotel(): Hotel {
  return new Hotel(createInitialLayout());
}

/** Layout com os quartos 3/4 já CONSTRUÍDOS nas colunas 4 e 6 do andar 1
    (o alvo do arco MVP) — usado para garantir os pousos de escada. */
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

describe("initialLayout — geometria do grid", () => {
  it("constantes do MVP: 2 andares, 12 colunas, QUATRO salas (2 quartos + áreas)", () => {
    const layout = createInitialLayout();
    expect(layout.floorsUnlocked).toBe(2);
    expect(layout.columnsUnlocked).toBe(12);
    expect(layout.rooms).toHaveLength(4);
    // Nenhuma sala bloqueada: o 3º/4º quarto são construídos, não desbloqueados.
    for (const room of layout.rooms) expect(room.unlocked).toBe(true);
  });

  it("private = 2 colunas; áreas = 4 colunas; bounds batem com o grid de 190px", () => {
    const layout = createInitialLayout();
    const boundsOf = (id: string) => {
      const room = layout.rooms.find(r => r.id === id)!;
      return worldBoundsForRoom(getRoomType(room.typeId), room.placement);
    };
    // quartos no andar 1: x 20..400 · 400..780 (colunas 4+ ficam livres p/ construir)
    expect(boundsOf("private-room-a")).toMatchObject({ x: 20, width: 380 });
    expect(boundsOf("private-room-b")).toMatchObject({ x: 400, width: 380 });
    // áreas no térreo: comum 20..780, serviço 780..1540
    expect(boundsOf("common-area-a")).toMatchObject({ x: 20, width: 760 });
    expect(boundsOf("service-area-a")).toMatchObject({ x: 780, width: 760 });
    // alturas das bandas
    expect(boundsOf("private-room-a").y).toBe(floorTopY(1));
    expect(boundsOf("common-area-a").height).toBe(hotelGeometry.groundFloorHeight);
  });

  it("pousos das escadas caem na área certa (1/2 na comum; 3/4 construídos no serviço)", () => {
    const layout = layoutWithRooms34();
    const bottomX = (id: string) => {
      const room = layout.rooms.find(r => r.id === id)!;
      const type = getRoomType(room.typeId);
      return worldBoundsForRoom(type, room.placement).x + type.stair!.topLocalX + type.stair!.run;
    };
    expect(bottomX("private-room-a")).toBe(330);
    expect(bottomX("private-room-b")).toBe(710);
    // Quartos construídos nas colunas 4/6 do andar 1: pousos x 1090 e 1470,
    // DENTRO da Sala de Serviço (780..1540) — a geometria projetada do arco.
    expect(bottomX("quarto-3")).toBe(1090);
    expect(bottomX("quarto-4")).toBe(1470);
  });

  it("floorTopY/floorWalkY/slabMidY seguem o contrato do brief", () => {
    expect(floorTopY(1)).toBe(40);
    expect(floorTopY(0)).toBe(318);
    expect(floorTopY(2)).toBe(-238);
    expect(floorWalkY(1)).toBe(258); // 40 + 260 − 42
    expect(floorWalkY(0)).toBe(676); // 318 + 400 − 42
    expect(slabMidY(1)).toBe(309); // (300 + 318) / 2 — substitui SLAB_MID_Y = 310
  });
});

describe("Hotel — registro de instâncias", () => {
  it("getRoom via Map (instância do layout inicial)", () => {
    const hotel = freshHotel();
    expect(hotel.getRoom("private-room-a")!.typeId).toBe("private-room");
    expect(hotel.getRoom("sala-fantasma")).toBeUndefined();
    expect(hotel.rooms).toHaveLength(4);
    expect(hotel.floorsUnlocked).toBe(2);
    expect(hotel.columnsUnlocked).toBe(12);
  });

  it("addRoom/removeRoom: lookup dinâmico e limpeza de reservas", () => {
    const hotel = freshHotel();
    hotel.addRoom({
      id: "inst-99",
      typeId: "private-room",
      unlocked: true,
      placement: { floor: 0, column: 0 },
      level: 1,
      hygiene: 100,
      occupantCatId: null,
      production: [],
      furniture: [{ id: "furn-99", definitionId: "bed-basic", slotId: "floor-c" }]
    });
    expect(hotel.getRoom("inst-99")).toBeDefined();
    expect(hotel.rooms).toHaveLength(5);

    hotel.reserve("furn-99", "cat-1");
    expect(hotel.isFree("furn-99")).toBe(false);
    expect(hotel.removeRoom("inst-99")).toBe(true);
    expect(hotel.getRoom("inst-99")).toBeUndefined();
    expect(hotel.removeRoom("inst-99")).toBe(false);
    // remover a sala liberou a reserva do móvel dela
    expect(hotel.isFree("furn-99")).toBe(true);
  });

  it("findFurniture enxerga a sala dona; reservas por gato", () => {
    const hotel = freshHotel();
    // O layout inicial vem SEM móveis (a cozinha é montada pela GameSimulation).
    hotel.getRoom("service-area-a")!.furniture.push({
      id: "furn-1",
      definitionId: "bowl-simple",
      slotId: "floor-1",
      foodCharge: 3
    });
    const found = hotel.findFurniture("furn-1");
    expect(found).not.toBeNull();
    expect(found!.room.id).toBe("service-area-a");

    hotel.reserve("furn-1", "cat-7");
    hotel.reserve("furn-2", "cat-7");
    hotel.releaseAllForCat("cat-7");
    expect(hotel.isFree("furn-1")).toBe(true);
    expect(hotel.isFree("furn-2")).toBe(true);
  });

  it("layoutSnapshot é cópia profunda (mutar o snapshot não toca o hotel)", () => {
    const hotel = freshHotel();
    const snapshot = hotel.layoutSnapshot();
    snapshot.floorsUnlocked = 9;
    snapshot.rooms[0].hygiene = 0;
    snapshot.rooms[0].furniture.push({ id: "furn-x", definitionId: "toy-ball", slotId: "floor-c" });
    expect(hotel.floorsUnlocked).toBe(2);
    expect(hotel.getRoom("private-room-a")!.hygiene).toBe(100);
    expect(hotel.getRoom("private-room-a")!.furniture).toHaveLength(0);
  });
});
