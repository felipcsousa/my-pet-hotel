// SaveSchemaV1 — shape LEGADO do save v1 (Foundation v0.2).
// Não é mais o contrato do jogo: existe só para a migração V1→V2
// (simulation/save/migrateSave.ts). Os campos espelham o CatState/RoomState
// ANTES da identidade de salas por instância (roomId único, sem movement).

import type {
  CatActionPhase,
  CatActionType,
  CatVisualId,
  CaretakerState,
  GuestOffer,
  PersonalityId
} from "../../types/game";

/** Sala legada: id literal fixo ("room-1".."room-4", "common-area", "service-area"). */
export interface SaveGameV1Room {
  id: string;
  unlocked: boolean;
  occupantCatId: string | null;
  furniture: Array<{
    id: string;
    definitionId: string;
    slotId: string;
    foodCharge?: number;
  }>;
  hygiene: number;
}

/** Gato legado: roomId único e SEM movement (deslocamento era instantâneo).
 *  Os campos de enumeração espelham os unions do CatState — o V1 foi produzido
 *  por este mesmo código, então os valores já eram válidos. */
export interface SaveGameV1Cat {
  id: string;
  name: string;
  visualId: CatVisualId;
  personalityId: PersonalityId;
  hunger: number;
  energy: number;
  fun: number;
  stress: number;
  satisfaction: number;
  roomId: string;
  currentAction: CatActionType;
  actionPhase: CatActionPhase;
  actionTargetId: string | null;
  navPointId: string | null;
  actionTimeRemaining: number;
  lastAction: CatActionType | null;
  stayDaysRemaining: number;
  stayDaysTotal: number;
  basePaymentPerDay: number;
  usedFurnitureIds: string[];
}

export interface SaveGameV1 {
  version: 1;
  day: number;
  normalizedDayTime: number;
  money: number;
  reputation: number;
  rooms: SaveGameV1Room[];
  cats: SaveGameV1Cat[];
  guestQueue: GuestOffer[];
  caretaker: CaretakerState;
  completedStays: number;
  receivedGuests: number;
  ratingSum: number;
  ratingCount: number;
  mostSatisfiedCat: { name: string; satisfaction: number } | null;
  furnitureUsage: Record<string, number>;
  mvpCompleted: boolean;
}

/**
 * Maior sufixo numérico usado em ids salvos (cat-N, furn-N, offer-N, inst-N).
 * fromSave semeia idSeq com este valor — sem isso, ids pós-load colidem
 * com os existentes (reservas trocadas, checkout removendo o gato errado).
 */
export function maxIdSuffix(ids: readonly string[]): number {
  let max = 0;
  for (const id of ids) {
    const match = /-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}
