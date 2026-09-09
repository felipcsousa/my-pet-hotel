// Estado e cálculos de sala (TDD §30-33, GRD §17).
// O TIPO (data/roomTypes.ts) é estático; RoomInstanceState é o estado salvável.
// Posições aqui são LOCAIS (x 0..footprint.width) — mundo via hotelGeometry.

import type {
  FurnitureDefinition,
  FurnitureSlot,
  PersonalityId,
  RoomInstanceState,
  RoomTypeDefinition
} from "../types/game";
import { getFurnitureDefinition } from "../data/furniture";
import { balance } from "../data/balance";
import { personalityRoomPreferences } from "../data/personalities";
import { clamp } from "./rng";

export interface RoomAttributes {
  comfort: number;
  fun: number;
  calm: number;
}

export function computeRoomAttributes(room: RoomInstanceState): RoomAttributes {
  const attrs: RoomAttributes = { comfort: 0, fun: 0, calm: 0 };
  for (const instance of room.furniture) {
    const def: FurnitureDefinition | undefined = getFurnitureDefinition(instance.definitionId);
    if (!def) continue;
    attrs.comfort += def.comfort;
    attrs.fun += def.fun;
    attrs.calm += def.calm;
  }
  return attrs;
}

/** roomQuality da fórmula de satisfação (peso 10%, GRD §35). 0-100. */
export function computeRoomQualityScore(attrs: RoomAttributes): number {
  const total = attrs.comfort + attrs.fun + attrs.calm;
  return clamp((total / balance.roomQualityNormalization) * 100, 0, 100);
}

/**
 * Compatibilidade personalidade ↔ atributos da sala (GRD §35: 15% da satisfação;
 * também alimenta o mismatch de ambiente do stress, TDD §13). 0-100.
 */
export function computePersonalityFit(personalityId: PersonalityId, attrs: RoomAttributes): number {
  const pref = personalityRoomPreferences[personalityId];
  const weighted = pref.comfort * attrs.comfort + pref.fun * attrs.fun + pref.calm * attrs.calm;
  return clamp((weighted / balance.personalityFitNormalization) * 100, 0, 100);
}

/** Slot por id no TIPO da sala (coords locais). */
export function getSlot(type: RoomTypeDefinition, slotId: string): FurnitureSlot | undefined {
  return type.furnitureSlots.find(s => s.id === slotId);
}

/**
 * Ponto de interação de um slot em coordenadas LOCAIS: no piso é a própria
 * posição; em slot de parede o gato fica no chão, em frente ao objeto.
 */
export function slotInteractionPointLocal(
  type: RoomTypeDefinition,
  slot: FurnitureSlot
): { x: number; y: number } {
  const floorY = type.footprint.height - 40;
  return { x: slot.x, y: slot.type === "wall" ? floorY : slot.y };
}
