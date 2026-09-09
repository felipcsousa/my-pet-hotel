// Navigation — roteamento PURO entre instâncias de sala (Foundation v0.2).
// Substitui o acoplamento do CatRunner a durações nominais: a rota é um grafo
// de salas (porta → escadas → porta) em coordenadas do mundo via
// world/hotelGeometry.ts. SEM import de Phaser — consumida pela simulação e
// pela view (que resolve os mesmos node ids de volta para pontos).

import type {
  HotelLayoutState,
  Route,
  RouteNodeId,
  RoutePoint,
  RoomInstanceId,
  RoomInstanceState,
  RoomTypeDefinition
} from "../types/game";
import { balance } from "../data/balance";
import { findRoomType } from "../data/roomTypes";
import { clamp } from "./rng";
import {
  floorWalkY,
  stairwayForRoom,
  worldPositionForLocalPoint
} from "../world/hotelGeometry";

/** Nav point de entrada/saída de uma sala (id fixo em data/roomTypes.ts). */
export const DOOR_ID = "door";

/** Velocidade nominal de caminhada: px/segundo (balance → 152 px/s). */
export const PX_PER_SECOND =
  balance.travel.roomWidthReference / balance.walkSecondsPerRoomWidth;

/** Aviso de degradação disparado no máximo uma vez por andar (evita spam). */
const warnedStairlessFloors = new Set<number>();

interface ResolvedRoom {
  instance: RoomInstanceState;
  type: RoomTypeDefinition;
}

function resolveRoom(layout: HotelLayoutState, id: RoomInstanceId): ResolvedRoom | null {
  const instance = layout.rooms.find(r => r.id === id);
  const type = instance ? findRoomType(instance.typeId) : undefined;
  return instance && type ? { instance, type } : null;
}

/** Posição no mundo do nav point `pointId` da instância (null se não existe). */
export function navPointWorld(
  room: ResolvedRoom,
  pointId: string
): RoutePoint | null {
  const point = room.type.navigationPoints.find(p => p.id === pointId);
  return point
    ? worldPositionForLocalPoint(room.type, room.instance.placement, point)
    : null;
}

function doorNode(room: ResolvedRoom): { node: RouteNodeId; point: RoutePoint } {
  return {
    node: `room:${room.instance.id}:${DOOR_ID}`,
    point: navPointWorld(room, DOOR_ID) ?? {
      x: 0,
      y: floorWalkY(room.instance.placement.floor)
    }
  };
}

/** Instância COM escada num andar (preferindo a sala informada). */
function stairRoomOnFloor(
  layout: HotelLayoutState,
  floor: number,
  preferredId: RoomInstanceId | null
): ResolvedRoom | null {
  let fallback: ResolvedRoom | null = null;
  for (const instance of layout.rooms) {
    if (instance.placement.floor !== floor) continue;
    const type = findRoomType(instance.typeId);
    if (!type?.stair) continue;
    if (instance.id === preferredId) return { instance, type };
    fallback ??= { instance, type };
  }
  return fallback;
}

/**
 * Resolve um RouteNodeId de volta para um ponto do mundo (a view usa para
 * animar; os testes auditam as rotas). Formatos:
 *   "room:<instância>:<navPoint>" · "stair:<instância>:top|bottom" · "walk:<andar>:<x>"
 */
export function resolveRouteNode(
  layout: HotelLayoutState,
  nodeId: RouteNodeId
): RoutePoint | null {
  const walkMatch = /^walk:(-?\d+):(-?\d+(?:\.\d+)?)$/.exec(nodeId);
  if (walkMatch) {
    return { x: Number(walkMatch[2]), y: floorWalkY(Number(walkMatch[1])) };
  }
  const stairMatch = /^stair:(.+):(top|bottom)$/.exec(nodeId);
  if (stairMatch) {
    const room = resolveRoom(layout, stairMatch[1]);
    if (!room) return null;
    const stair = stairwayForRoom(room.type, room.instance.placement);
    return stair ? stair[stairMatch[2] as "top" | "bottom"] : null;
  }
  const roomMatch = /^room:(.+):(.+)$/.exec(nodeId);
  if (roomMatch) {
    const room = resolveRoom(layout, roomMatch[1]);
    return room ? navPointWorld(room, roomMatch[2]) : null;
  }
  return null;
}

/**
 * Planeja a rota entre duas instâncias (porta → … → porta → alvo):
 * - mesma instância: porta → alvo;
 * - mesmo andar: porta(origem) → porta(destino) → alvo;
 * - andares diferentes: cadeia de escadas — descendo, escada do andar de CIMA
 *   (topo → pouso); subindo, escada do andar de CIMA na direção do destino
 *   (pouso → topo) — repetindo enquanto houver andar intermediário.
 */
export function planRoute(
  layout: HotelLayoutState,
  fromInstanceId: RoomInstanceId,
  toInstanceId: RoomInstanceId,
  targetLocal?: { x: number; y: number }
): Route {
  const from = resolveRoom(layout, fromInstanceId);
  const to = resolveRoom(layout, toInstanceId);
  if (!from || !to) {
    // Salas inexistentes não devem ocorrer (o runner valida antes); rota nula.
    return {
      nodes: [],
      points: [],
      totalDistance: 0,
      estimatedDuration: balance.travel.minSecondsBetweenRooms
    };
  }

  const fromDoor = doorNode(from);
  const toDoor = doorNode(to);
  const target: RoutePoint = targetLocal
    ? worldPositionForLocalPoint(to.type, to.instance.placement, targetLocal)
    : toDoor.point;

  const points: RoutePoint[] = [fromDoor.point];
  const nodes: RouteNodeId[] = [fromDoor.node];

  if (fromInstanceId !== toInstanceId) {
    const fromFloor = from.instance.placement.floor;
    const toFloor = to.instance.placement.floor;

    if (fromFloor === toFloor) {
      points.push(toDoor.point);
      nodes.push(toDoor.node);
    } else {
      const goingDown = toFloor < fromFloor;
      // Escada "do andar f" liga f (topo) ↔ f−1 (pouso). Descendo usa as escadas
      // dos andares F_from…F_to+1 (de cima para baixo); subindo, F_from+1…F_to.
      const floors = goingDown
        ? rangeFrom(fromFloor, toFloor + 1)
        : rangeFrom(fromFloor + 1, toFloor);

      for (const floor of floors) {
        // Escada "do andar f" liga f (topo) ↔ f−1 (pouso); desce pela escada do
        // andar de cima, sobe pela do de cima na direção do destino.
        const room = stairRoomOnFloor(
          layout,
          floor,
          goingDown ? fromInstanceId : toInstanceId
        );
        if (!room) {
          if (!warnedStairlessFloors.has(floor)) {
            warnedStairlessFloors.add(floor);
            console.warn(
              `[Navigation] andar ${floor} sem sala com escada — rota degrada para trecho direto`
            );
          }
          break; // sem escada no andar: degrada para trecho direto
        }
        const stair = stairwayForRoom(room.type, room.instance.placement);
        if (!stair) continue;
        if (goingDown) {
          // desce: transfere pela linha de caminhada DESTE andar até o topo
          maybePushWalkNode(points, nodes, floor, stair.top);
          points.push(stair.top);
          nodes.push(`stair:${room.instance.id}:top`);
          points.push(stair.bottom);
          nodes.push(`stair:${room.instance.id}:bottom`);
        } else {
          // sobe: caminha no andar de BAIXO (floor−1) até o pouso
          maybePushWalkNode(points, nodes, floor - 1, stair.bottom);
          points.push(stair.bottom);
          nodes.push(`stair:${room.instance.id}:bottom`);
          points.push(stair.top);
          nodes.push(`stair:${room.instance.id}:top`);
        }
      }
      points.push(toDoor.point);
      nodes.push(toDoor.node);
    }
  }

  // O ponto final só entra na rota quando NÃO é a própria porta do destino
  // (cross-room sem targetLocal já terminou na porta — nada a anexar).
  if (targetLocal) {
    points.push(target);
    // Ponto transitório (alvo de móvel): a view resolve o destino final por
    // actionTargetId — resolveRouteNode devolve null para ele de propósito.
    nodes.push(`room:${to.instance.id}:target`);
  }

  const totalDistance = measure(points);
  const sameRoom = fromInstanceId === toInstanceId;
  const min = sameRoom
    ? balance.travel.minSecondsToPoint
    : balance.travel.minSecondsBetweenRooms;
  const max = balance.walkSecondsPerRoomWidth * balance.travel.maxSecondsScale;
  const estimatedDuration = clamp(totalDistance / PX_PER_SECOND, min, max);
  return { nodes, points, totalDistance, estimatedDuration };
}

/** Inserção explícita de pouso "walk:<andar>:<x>" entre trechos (se vale a pena). */
function maybePushWalkNode(
  points: RoutePoint[],
  nodes: RouteNodeId[],
  floor: number,
  next: RoutePoint
): void {
  const previous = points[points.length - 1];
  if (!previous) return;
  const dx = Math.abs(next.x - previous.x);
  if (dx < 1) return; // mesmo ponto: nó redundante
  // Pouso no meio da travessia pela linha de caminhada do andar.
  const landing = { x: (previous.x + next.x) / 2, y: floorWalkY(floor) };
  points.push(landing);
  nodes.push(`walk:${floor}:${Math.round(landing.x)}`);
}

/** Comprimento total da rota (px). */
function measure(points: RoutePoint[]): number {
  let totalDistance = 0;
  for (let i = 0; i < points.length - 1; i++) {
    totalDistance += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  }
  return totalDistance;
}

function rangeFrom(start: number, end: number): number[] {
  const step = start <= end ? 1 : -1;
  const result: number[] = [];
  for (let f = start; step > 0 ? f <= end : f >= end; f += step) result.push(f);
  return result;
}

/** Sala cujos bounds contêm o ponto (null se fora de todas — teste de bounds). */
export function roomAtPoint(
  layout: HotelLayoutState,
  x: number,
  y: number
): RoomInstanceId | null {
  for (const instance of layout.rooms) {
    const type = findRoomType(instance.typeId);
    if (!type) continue;
    const origin = worldPositionForLocalPoint(type, instance.placement, { x: 0, y: 0 });
    if (
      x >= origin.x &&
      x <= origin.x + type.footprint.width &&
      y >= origin.y &&
      y <= origin.y + type.footprint.height
    ) {
      return instance.id;
    }
  }
  return null;
}
