// catRouting — roteamento PURA de waypoints para as viagens dos gatos (GRD §44:
// "movimenta-se em linha ou através de poucos waypoints" — sem pathfinding).
// Converte a intenção da sim (sala/destino) em uma sequência de pontos que NUNCA
// atravessa parede ou laje: mesma linha do térreo = direto; andares diferentes =
// escada do quarto (data/rooms.ts) conectando os dois pisos.
//
// Função pura sobre os RoomDefinitions — testável sem Phaser (tests/CatRouting.test.ts).

import type { RoomId } from "../types/game";
import { floorWalkY, getRoomDefinition, roomDefinitions, stairwayFor } from "../data/rooms";

export interface RoutePoint {
  x: number;
  y: number;
}

export interface CatRoute {
  /** Pontos na ordem de caminhada; points[0] é a posição atual do gato. */
  points: RoutePoint[];
  /** Comprimento de cada trecho (px), alinhado a points[i] → points[i+1]. */
  legLengths: number[];
  totalLength: number;
}

/** Y que separa os andares: meio da fresta/laje entre o piso superior e o térreo. */
const SLAB_MID_Y = 310;

/** Sala cujos bounds contêm o ponto (null se fora de todas). */
export function roomAtPoint(x: number, y: number): RoomId | null {
  for (const def of roomDefinitions) {
    const b = def.bounds;
    if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return def.id;
  }
  return null;
}

/** Ponto está no andar de cima (quartos privados)? */
export function isTopFloor(y: number): boolean {
  return y < SLAB_MID_Y;
}

/** Linha de caminhada de uma sala (meio da faixa de piso). */
export function walkYOf(roomId: RoomId): number {
  return floorWalkY(getRoomDefinition(roomId).bounds);
}

/**
 * Rota entre dois pontos do mundo:
 * - mesmo andar → direto (quartos vizinhos nunca são atravessados: gatos só se
 *   deslocam entre salas pela escada, nunca horizontalmente entre quartos);
 * - andares diferentes → escada do quarto do ponto SUPERIOR (topo → pouso, ou
 *   pouso → topo) + trechos retos na linha de caminhada de cada andar.
 */
export function buildCatRoute(from: RoutePoint, to: RoutePoint): CatRoute {
  const points: RoutePoint[] = [from];

  if (isTopFloor(from.y) !== isTopFloor(to.y)) {
    const topRoomId = isTopFloor(from.y) ? roomAtPoint(from.x, from.y) : roomAtPoint(to.x, to.y);
    const stair = topRoomId ? stairwayFor(topRoomId) : null;
    if (stair) {
      if (isTopFloor(from.y)) {
        points.push(stair.top, stair.bottom);
      } else {
        points.push(stair.bottom, stair.top);
      }
    }
    // Sem escada resolvível (ponto fora de um quarto): queda direta — melhor
    // degradar para o comportamento antigo do que travar a viagem.
  }

  points.push(to);

  const legLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    legLengths.push(len);
    totalLength += len;
  }
  return { points, legLengths, totalLength };
}
