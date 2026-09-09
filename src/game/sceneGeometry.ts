// sceneGeometry — ponte fina entre os contratos da sim (tipo + instância) e os
// pontos do mundo consumidos pelas views. Tudo delega a world/hotelGeometry:
// a cena NUNCA calcula pixels de sala por conta própria.

import type { FurnitureInstance, RoomInstanceState, RoutePoint } from "../types/game";
import { findRoomType } from "../data/roomTypes";
import { slotInteractionPointLocal } from "../simulation/Room";
import { worldPositionForLocalPoint } from "../world/hotelGeometry";

/**
 * Ponto de INTERAÇÃO de um móvel no mundo (onde o gato fica): slot local →
 * interaction point (piso = própria posição; parede = chão em frente) → mundo.
 */
export function getSlotInteractionWorld(
  room: RoomInstanceState,
  instance: FurnitureInstance
): RoutePoint | null {
  const type = findRoomType(room.typeId);
  if (!type) return null;
  const slot = type.furnitureSlots.find(s => s.id === instance.slotId);
  if (!slot) return null;
  return worldPositionForLocalPoint(
    type,
    room.placement,
    slotInteractionPointLocal(type, slot)
  );
}
