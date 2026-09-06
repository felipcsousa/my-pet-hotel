// SaveGame (simulação) — fronteira de load/save do GameSimulation (TDD §64-67).
// A validação de shape acontece AQUI, na fronteira: dados inválidos falham cedo
// com exceção clara, nunca 200 linhas adentro. Os helpers de cópia garantem que
// toSave/fromSave não compartilhem referências com o estado vivo.

import type {
  CaretakerState,
  CatState,
  GuestOffer,
  RoomState,
  SaveGameV1
} from "../types/game";
import { getFurnitureDefinition } from "../data/furniture";
import { roomDefinitions } from "../data/rooms";

// =============================================================================
// Validação de shape (TDD §66-67)
// =============================================================================

/** Valida o shape mínimo do save na fronteira do load. Lança em dados inválidos. */
export function validateSaveShape(save: unknown): SaveGameV1 {
  const fail = (why: string): never => {
    throw new Error(`Save inválido: ${why}`);
  };
  if (typeof save !== "object" || save === null) fail("não é um objeto");
  const s = save as Record<string, unknown>;
  if (s.version !== 1) fail("versão desconhecida");
  if (typeof s.day !== "number" || !Number.isFinite(s.day)) fail("day");
  if (typeof s.normalizedDayTime !== "number" || !Number.isFinite(s.normalizedDayTime)) {
    fail("normalizedDayTime");
  }
  if (typeof s.money !== "number" || !Number.isFinite(s.money)) fail("money");
  if (typeof s.reputation !== "number" || !Number.isFinite(s.reputation)) fail("reputation");
  if (!Array.isArray(s.rooms)) fail("rooms");
  if (!Array.isArray(s.cats)) fail("cats");
  if (!Array.isArray(s.guestQueue)) fail("guestQueue");

  const knownRoomIds = new Set<string>(roomDefinitions.map(r => r.id));
  for (const raw of s.rooms as unknown[]) {
    const room = raw as Record<string, unknown>;
    if (typeof room?.id !== "string" || !knownRoomIds.has(room.id)) fail("room.id");
    if (typeof room?.unlocked !== "boolean") fail("room.unlocked");
    if (typeof room?.hygiene !== "number") fail("room.hygiene");
    if (!Array.isArray(room?.furniture)) fail("room.furniture");
    for (const rawFurniture of room.furniture as unknown[]) {
      const f = rawFurniture as Record<string, unknown>;
      if (typeof f?.id !== "string") fail("furniture.id");
      if (typeof f?.slotId !== "string") fail("furniture.slotId");
      if (typeof f?.definitionId !== "string" || !getFurnitureDefinition(f.definitionId)) {
        fail("furniture.definitionId");
      }
    }
  }
  for (const raw of s.cats as unknown[]) {
    const cat = raw as Record<string, unknown>;
    if (typeof cat?.id !== "string" || typeof cat?.name !== "string") fail("cat.id/name");
    for (const field of [
      "hunger",
      "energy",
      "fun",
      "stress",
      "satisfaction",
      "stayDaysRemaining",
      "stayDaysTotal",
      "basePaymentPerDay"
    ]) {
      if (typeof cat?.[field] !== "number") fail(`cat.${field}`);
    }
    if (typeof cat?.roomId !== "string" || !knownRoomIds.has(cat.roomId)) fail("cat.roomId");
    if (cat?.navPointId !== null && typeof cat?.navPointId !== "string") fail("cat.navPointId");
    if (!Array.isArray(cat?.usedFurnitureIds)) fail("cat.usedFurnitureIds");
  }
  for (const raw of s.guestQueue as unknown[]) {
    const offer = raw as Record<string, unknown>;
    if (typeof offer?.id !== "string") fail("offer.id");
    if (typeof offer?.stayDays !== "number" || typeof offer?.basePaymentPerDay !== "number") {
      fail("offer.stayDays/basePaymentPerDay");
    }
    const seed = offer?.cat as Record<string, unknown> | undefined;
    if (!seed || typeof seed.name !== "string") fail("offer.cat.name");
  }
  const caretaker = s.caretaker as Record<string, unknown> | undefined;
  if (!caretaker || typeof caretaker.hired !== "boolean") fail("caretaker");
  return s as unknown as SaveGameV1;
}

// =============================================================================
// Cópia profunda (toSave/fromSave nunca compartilham referências)
// =============================================================================

export function copyRoomState(room: RoomState): RoomState {
  return { ...room, furniture: room.furniture.map(f => ({ ...f })) };
}

export function copyCatState(cat: CatState): CatState {
  return { ...cat, usedFurnitureIds: [...cat.usedFurnitureIds] };
}

export function copyOffer(offer: GuestOffer): GuestOffer {
  return { ...offer, cat: { ...offer.cat } };
}

export function copyCaretakerState(caretaker: CaretakerState): CaretakerState {
  return {
    ...caretaker,
    currentTask: caretaker.currentTask ? { ...caretaker.currentTask } : null
  };
}

// =============================================================================
// Derivação do contador de IDs (P0-2)
// =============================================================================

/**
 * Maior sufixo numérico usado em ids salvos (cat-N, furn-N, offer-N).
 * fromSave semeia idSeq com este valor — sem isso, ids pós-load colidem
 * com os existentes (reservas trocadas, checkout removendo o gato errado).
 */
export function maxIdSuffix(data: SaveGameV1): number {
  let max = 0;
  const scan = (id: string): void => {
    const match = /-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  };
  for (const cat of data.cats) scan(cat.id);
  for (const room of data.rooms) for (const f of room.furniture) scan(f.id);
  for (const offer of data.guestQueue) scan(offer.id);
  return max;
}
