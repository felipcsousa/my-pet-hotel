// placement — REGRA ÚNICA de validação de posicionamento de salas no grid
// andar×coluna. Pura (sem Phaser): consultada pela simulação (buildRoom) e
// pela view (ghosts do modo EXPAND em GameScene) — a view só traduz o
// veredito para visual, nunca reinventa a regra.

import type { HotelLayoutState, RoomTypeId } from "../types/game";
import { findRoomType } from "../data/roomTypes";
import { bandHeight, hotelGeometry } from "../world/hotelGeometry";

export type PlacementIssue =
  | "type-not-found"
  | "floor-locked"
  | "placement-invalid"
  | "placement-collision";

export type PlacementVerdict = { ok: true } | { ok: false; reason: PlacementIssue };

/** Recorte mínimo do layout de que a regra precisa (facilita testes puros). */
export type PlacementLayout = Pick<
  HotelLayoutState,
  "floorsUnlocked" | "columnsUnlocked" | "rooms"
>;

/**
 * Veredito completo de construção de uma instância em (floor, column):
 * tipo existe → andar desbloqueado → cabe no grid e na banda do andar →
 * sem sobreposição com salas existentes no mesmo andar.
 * A ordem dos motivos é o contrato (testes e UI dependem dela).
 */
export function evaluatePlacement(
  layout: PlacementLayout,
  typeId: RoomTypeId,
  floor: number,
  column: number
): PlacementVerdict {
  const type = findRoomType(typeId);
  if (!type) return { ok: false, reason: "type-not-found" };
  if (floor < 0 || floor >= layout.floorsUnlocked) {
    return { ok: false, reason: "floor-locked" };
  }
  if (
    column < 0 ||
    column * hotelGeometry.cellWidth + type.footprint.width >
      layout.columnsUnlocked * hotelGeometry.cellWidth
  ) {
    return { ok: false, reason: "placement-invalid" };
  }
  // Footprint mais ALTO que a banda do andar não cabe (ex.: área 400 no andar
  // superior de 260) — salas são alinhadas por baixo na banda.
  if (type.footprint.height > bandHeight(floor)) {
    return { ok: false, reason: "placement-invalid" };
  }
  const widthColumns = type.footprint.width / hotelGeometry.cellWidth;
  for (const room of layout.rooms) {
    if (room.placement.floor !== floor) continue;
    const otherType = findRoomType(room.typeId);
    if (!otherType) continue;
    const otherColumns = otherType.footprint.width / hotelGeometry.cellWidth;
    const overlap =
      column < room.placement.column + otherColumns &&
      room.placement.column < column + widthColumns;
    if (overlap) return { ok: false, reason: "placement-collision" };
  }
  return { ok: true };
}

/**
 * Todas as células (floor, column) em que `typeId` PODE ser construído,
 * em ordem estável (andar crescente, coluna crescente). É a fonte dos
 * ghosts do modo EXPAND — mesmíssima regra do evaluatePlacement.
 */
export function placementCandidates(
  layout: PlacementLayout,
  typeId: RoomTypeId
): Array<{ floor: number; column: number }> {
  const candidates: Array<{ floor: number; column: number }> = [];
  for (let floor = 0; floor < layout.floorsUnlocked; floor++) {
    for (let column = 0; column < layout.columnsUnlocked; column++) {
      if (evaluatePlacement(layout, typeId, floor, column).ok) {
        candidates.push({ floor, column });
      }
    }
  }
  return candidates;
}
