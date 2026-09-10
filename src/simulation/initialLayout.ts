// initialLayout — o hotel INICIAL do arco MVP: 2 quartos privativos
// operacionais + Lounge + Sala de Serviço no grid andar×coluna.
// NÃO existem quartos bloqueados pré-colocados: o 3º e o 4º quarto são
// CONSTRUÍDOS pelo jogador (regra canônica privateRoomBuildRequirement em
// data/roomTypes.ts) — tipicamente nas colunas 4 e 6 do andar 1, cujos
// pousos de escada (940→1090 · 1320→1470) caem na Sala de Serviço, como
// projetado. Geometria (hotelGeometry):
//   private-room = 2 colunas (380px); áreas = 4 colunas (760px)
//   private-room-a: x 20..400 · b: 400..780
//   common-area-a:  x 20..780 · service-area-a: x 780..1540

import type { HotelLayoutState, RoomInstanceState } from "../types/game";

function instance(
  id: string,
  typeId: string,
  floor: number,
  column: number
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
    production: []
  };
}

/** Hotel inicial: 2 andares, 12 colunas (8 ocupadas + 4 livres) e 4 salas. */
export function createInitialLayout(): HotelLayoutState {
  return {
    floorsUnlocked: 2,
    columnsUnlocked: 12,
    rooms: [
      instance("private-room-a", "private-room", 1, 0),
      instance("private-room-b", "private-room", 1, 2),
      instance("common-area-a", "common-area", 0, 0),
      instance("service-area-a", "service-area", 0, 4)
    ]
  };
}
