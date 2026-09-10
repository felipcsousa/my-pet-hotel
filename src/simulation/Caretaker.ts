// Caretaker: fila de tarefas por prioridade (TDD §59-63, GRD §69-72).
// Prioridade: foodCritical → cleanCritical → foodNormal → cleanNormal → idle.

import type { CaretakerState, CaretakerTask, RoomInstanceState } from "../types/game";
import { balance } from "../data/balance";
import { getFurnitureDefinition } from "../data/furniture";
import { findRoomType } from "../data/roomTypes";

export function createCaretakerState(): CaretakerState {
  return { hired: false, currentTask: null, taskTimeRemaining: 0 };
}

function findBowl(rooms: readonly RoomInstanceState[], predicate: (charge: number) => boolean): CaretakerTask | null {
  for (const room of rooms) {
    for (const instance of room.furniture) {
      const def = getFurnitureDefinition(instance.definitionId);
      if (def?.category === "food" && predicate(instance.foodCharge ?? 0)) {
        return { kind: "refill-food", roomId: room.id, furnitureInstanceId: instance.id };
      }
    }
  }
  return null;
}

/**
 * Recarga NORMAL só onde alguém come: sala ocupada ou área comum/serviço.
 * (Auditoria de economia §8: reabastecer tigela de quarto VAZIO custa cash/
 * Meal do hotel sem nenhum gato para comer — automação não pode virar
 * despesa fantasma.) Tarefas CRÍTICAS continuam em qualquer sala.
 */
function findServedBowl(rooms: readonly RoomInstanceState[], predicate: (charge: number) => boolean): CaretakerTask | null {
  for (const room of rooms) {
    const served =
      room.occupantCatId !== null ||
      findRoomType(room.typeId)?.kind !== "private";
    if (!served) continue;
    const task = findBowl([room], predicate);
    if (task) return task;
  }
  return null;
}

function findDirtyRoom(rooms: readonly RoomInstanceState[], threshold: number): CaretakerTask | null {
  for (const room of rooms) {
    if (room.hygiene <= threshold) {
      return { kind: "clean-room", roomId: room.id };
    }
  }
  return null;
}

/**
 * Encontra a próxima tarefa do caretaker respeitando a prioridade do GRD §72.
 * Só considera salas desbloqueadas.
 */
export function findNextCaretakerTask(rooms: readonly RoomInstanceState[]): CaretakerTask | null {
  const unlocked = rooms.filter(r => r.unlocked);
  if (unlocked.length === 0) return null;

  // 1. Food crítico (tigela vazia).
  const criticalFood = findBowl(unlocked, charge => charge <= balance.caretakerFoodCriticalThreshold);
  if (criticalFood) return criticalFood;

  // 2. Limpeza crítica.
  const criticalClean = findDirtyRoom(unlocked, balance.caretakerHygieneCriticalThreshold);
  if (criticalClean) return criticalClean;

  // 3. Food normal (tigela não está cheia — completa a carga) onde alguém come.
  const normalFood = findServedBowl(unlocked, charge => charge < balance.bowlFoodCharge);
  if (normalFood) return normalFood;

  // 4. Limpeza normal.
  const normalClean = findDirtyRoom(unlocked, balance.caretakerHygieneNormalThreshold);
  if (normalClean) return normalClean;

  return null;
}

export function caretakerTaskDuration(task: CaretakerTask): number {
  return balance.caretakerTaskDurationSeconds[task.kind];
}
