// hotelGeometry — geometria PURA do hotel dollhouse (Foundation v0.2).
// Converte placement (andar × coluna) + footprint do tipo em retângulos/pontos
// do mundo. NENHUM import de Phaser: consumida pela simulação (Navigation) e
// pelas views (RoomView/GameScene/FacadeView/StairView) — fonte única do grid.
//
// O mundo cresce para CIMA: andar 0 é o térreo (faixa alta, 400px), andares
// superiores empilham acima com uma fresta de floorGap px entre as bandas.

import type { RoomTypeDefinition, RoutePoint } from "../types/game";

/** Constantes do grid — consumidas também por RoomView/FacadeView. */
export const hotelGeometry = {
  /** Largura de uma coluna do grid (px). */
  cellWidth: 190,
  /** Altura da banda de um andar superior (px). */
  floorHeight: 260,
  /** Altura da banda do térreo (px). */
  groundFloorHeight: 400,
  /** Fresta/laje entre andares (px). */
  floorGap: 18,
  /** Faixa de piso dentro da banda (px) — metade dela é a linha de caminhada. */
  floorInset: 84,
  /** Margem esquerda do prédio no mundo (px). */
  leftMargin: 20,
  /** Y do topo do andar 1 (px). */
  topFloorY: 40,
  /** Corrida horizontal da escada (px) entre topo e pouso. */
  stairRun: 150,
  /** Offset do topo da escada a partir do centro x da sala (px). */
  stairTopOffset: -30
} as const;

/** Altura da banda de um andar (térreo é mais alto que os andares de cima). */
export function bandHeight(floor: number): number {
  return floor === 0 ? hotelGeometry.groundFloorHeight : hotelGeometry.floorHeight;
}

/** Y do topo da banda de um andar: 0 → 318; 1 → 40; 2 → −238. */
export function floorTopY(floor: number): number {
  if (floor === 0) {
    return hotelGeometry.topFloorY + hotelGeometry.floorHeight + hotelGeometry.floorGap;
  }
  return hotelGeometry.topFloorY - (floor - 1) * (hotelGeometry.floorHeight + hotelGeometry.floorGap);
}

/** Linha de caminhada de um andar: meio da faixa de piso (pés dentro do chão). */
export function floorWalkY(floor: number): number {
  return floorTopY(floor) + bandHeight(floor) - hotelGeometry.floorInset / 2;
}

/** Meio da fresta/laje entre `floorAbove` e o andar de baixo (1↔0 ≈ 309). */
export function slabMidY(floorAbove: number): number {
  const bottomOfAbove = floorTopY(floorAbove) + bandHeight(floorAbove);
  const topOfBelow = floorTopY(floorAbove - 1);
  return (bottomOfAbove + topOfBelow) / 2;
}

/** Andar cuja banda contém y (a laje divide a fresta entre os dois andares). */
export function floorIndexOfY(y: number): number {
  if (y >= slabMidY(1)) return 0;
  let floor = 1;
  // Salvaguarda: sobe até achar a banda (layout jogável nunca passa de ~5).
  while (floor < 64 && y < slabMidY(floor + 1)) floor += 1;
  return floor;
}

export interface WorldBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Retângulo do mundo ocupado por uma sala. As salas são ALINHADAS POR BAIXO na
 * banda do andar (v0.3): o piso delas encontra a linha de caminhada do andar —
 * salas mais baixas que a banda (ex.: cozinha 260 no térreo de 400) ficam com
 * o "teto" mais baixo, nunca flutuando. Para os tipos atuais o resultado é
 * idêntico ao top-alignment (private 260 em banda 260; áreas 400 no térreo 400).
 */
export function worldBoundsForRoom(
  type: RoomTypeDefinition,
  placement: { floor: number; column: number }
): WorldBounds {
  return {
    x: hotelGeometry.leftMargin + placement.column * hotelGeometry.cellWidth,
    y: floorTopY(placement.floor) + bandHeight(placement.floor) - type.footprint.height,
    width: type.footprint.width,
    height: type.footprint.height
  };
}

/** Origem (canto superior esquerdo) da sala no mundo. */
export function worldPositionForRoom(
  type: RoomTypeDefinition,
  placement: { floor: number; column: number }
): RoutePoint {
  const bounds = worldBoundsForRoom(type, placement);
  return { x: bounds.x, y: bounds.y };
}

/** Converte um ponto LOCAL da sala em ponto do mundo. */
export function worldPositionForLocalPoint(
  type: RoomTypeDefinition,
  placement: { floor: number; column: number },
  local: RoutePoint
): RoutePoint {
  const origin = worldPositionForRoom(type, placement);
  return { x: origin.x + local.x, y: origin.y + local.y };
}

/** Escada de uma instância: topo no andar dela, pouso no andar de baixo. */
export interface Stairway {
  top: RoutePoint;
  bottom: RoutePoint;
}

/** Conector vertical da instância (null para tipos sem escada). */
export function stairwayForRoom(
  type: RoomTypeDefinition,
  placement: { floor: number; column: number }
): Stairway | null {
  if (!type.stair) return null;
  const bounds = worldBoundsForRoom(type, placement);
  const topX = bounds.x + type.stair.topLocalX;
  return {
    top: { x: topX, y: floorWalkY(placement.floor) },
    bottom: { x: topX + type.stair.run, y: floorWalkY(placement.floor - 1) }
  };
}

/** Retângulo total que cerca TODAS as salas (câmera/fachada/gramado). */
export function worldBoundsForRooms(
  entries: Array<{ type: RoomTypeDefinition; placement: { floor: number; column: number } }>
): WorldBounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const entry of entries) {
    const b = worldBoundsForRoom(entry.type, entry.placement);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Colunas ocupadas por um footprint (380px = 2 colunas de 190). */
export function columnsForFootprint(width: number): number {
  return Math.ceil(width / hotelGeometry.cellWidth);
}
