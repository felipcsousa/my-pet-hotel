// initialLayout — as seis instâncias que reproduzem o hotel do MVP no novo
// grid andar×coluna (Foundation v0.2). Geometria (hotelGeometry):
//   private-room = 2 colunas (380px); áreas = 4 colunas (760px)
//   private-room-a: x 20..400 · b: 400..780 · c: 780..1160 · d: 1160..1540
//   common-area-a:  x 20..780 · service-area-a: x 780..1540
//   pousos das escadas: a 180→330 (na Área Comum ✓) · b 560→710 ✓
//                       c 940→1090 (na Área de Serviço ✓) · d 1320→1470 ✓

import type { HotelLayoutState, RoomInstanceState } from "../types/game";

function instance(
  id: string,
  typeId: string,
  floor: number,
  column: number,
  extra: Partial<RoomInstanceState> = {}
): RoomInstanceState {
  return {
    id,
    typeId,
    unlocked: true,
    placement: { floor, column },
    level: 1,
    hygiene: 100,
    occupantCatId: null,
    furniture: [],
    production: [],
    ...extra
  };
}

/** Hotel inicial: 2 andares, 12 colunas (8 ocupadas + 4 livres p/ v0.3) e as seis salas. */
export function createInitialLayout(): HotelLayoutState {
  return {
    floorsUnlocked: 2,
    columnsUnlocked: 12,
    rooms: [
      instance("private-room-a", "private-room", 1, 0),
      instance("private-room-b", "private-room", 1, 2),
      instance("private-room-c", "private-room", 1, 4, {
    unlocked: false,
    unlock: { reputationLevel: 2, cost: 450 }
  }),
      // room-4 custa 900 e exige nível 3 — override por instância (o tipo cobra 450/L2).
      instance("private-room-d", "private-room", 1, 6, {
        unlocked: false,
        unlock: { reputationLevel: 3, cost: 900 }
      }),
      instance("common-area-a", "common-area", 0, 0),
      instance("service-area-a", "service-area", 0, 4)
    ]
  };
}
