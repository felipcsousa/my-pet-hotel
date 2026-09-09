// SaveSchemaV2 — DTO do save atual (Foundation v0.2) + validação de shape e
// INVARIANTES (§15). A validação acontece na FRONTIEIRA (parse/load): dados
// inválidos falham cedo com erro claro em pt-BR, nunca 200 linhas adentro.
// Os helpers de cópia garantem que toSave/fromSave não compartilhem referências
// com o estado vivo.

import type {
  CatMovementState,
  CatState,
  FurnitureInstance,
  GuestOffer,
  HotelLayoutState,
  RoomInstanceState
} from "../../types/game";
import type { CaretakerState } from "../../types/game";
import { getFurnitureDefinition } from "../../data/furniture";
import { findRoomType } from "../../data/roomTypes";
import { hotelGeometry } from "../../world/hotelGeometry";
import type { SaveGameV1 } from "./SaveSchemaV1";
import { maxIdSuffix } from "./SaveSchemaV1";

// =============================================================================
// DTO
// =============================================================================

export interface SaveGameV2Statistics {
  completedStays: number;
  receivedGuests: number;
  ratingSum: number;
  ratingCount: number;
  mostSatisfiedCat: { name: string; satisfaction: number } | null;
  furnitureUsage: Record<string, number>;
  mvpCompleted: boolean;
}

export interface SaveGameV2 {
  version: 2;
  savedAt: number;
  clock: { day: number; normalizedDayTime: number };
  money: number;
  reputation: number;
  hotelLayout: {
    floorsUnlocked: number;
    columnsUnlocked: number;
    rooms: RoomInstanceState[];
  };
  /** Gatos completos, INCLUINDO movement (viagem em andamento é transitória). */
  cats: CatState[];
  guestQueue: GuestOffer[];
  caretaker: CaretakerState;
  statistics: SaveGameV2Statistics;
}

/** Shape aceito na fronteira do load (v2 ou v1 já validado cru). */
export type AnyParsedSave = SaveGameV2 | SaveGameV1;

// =============================================================================
// Cópia profunda (toSave/fromSave nunca compartilham referências)
// =============================================================================

export function copyFurnitureInstance(f: FurnitureInstance): FurnitureInstance {
  return { ...f };
}

export function copyRoomInstanceState(room: RoomInstanceState): RoomInstanceState {
  return {
    ...room,
    unlock: room.unlock ? { ...room.unlock } : undefined,
    placement: { ...room.placement },
    furniture: room.furniture.map(copyFurnitureInstance)
  };
}

export function copyHotelLayout(layout: HotelLayoutState): HotelLayoutState {
  return {
    floorsUnlocked: layout.floorsUnlocked,
    columnsUnlocked: layout.columnsUnlocked,
    rooms: layout.rooms.map(copyRoomInstanceState)
  };
}

export function copyMovement(movement: CatMovementState): CatMovementState {
  return { ...movement, route: [...movement.route] };
}

export function copyCatState(cat: CatState): CatState {
  return {
    ...cat,
    movement: cat.movement ? copyMovement(cat.movement) : null,
    usedFurnitureIds: [...cat.usedFurnitureIds]
  };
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
// Validação de shape (TDD §66-67) — lança com erro claro em pt-BR
// =============================================================================

/** Valida o shape mínimo do save V2 na fronteira do load. Lança em dados inválidos. */
export function validateSaveV2(save: unknown): SaveGameV2 {
  const fail = (why: string): never => {
    throw new Error(`Save inválido: ${why}`);
  };
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);

  if (typeof save !== "object" || save === null) fail("não é um objeto");
  const s = save as Record<string, unknown>;
  if (s.version !== 2) fail("versão desconhecida");
  if (!isFiniteNumber(s.savedAt)) fail("savedAt");
  const clock = s.clock as Record<string, unknown> | undefined;
  if (!clock || !isFiniteNumber(clock.day) || !isFiniteNumber(clock.normalizedDayTime)) {
    return fail("clock");
  }
  if (!isFiniteNumber(s.money)) fail("money");
  if (!isFiniteNumber(s.reputation)) fail("reputation");

  const layout = s.hotelLayout as Record<string, unknown> | undefined;
  if (!layout || !isFiniteNumber(layout.floorsUnlocked) || !isFiniteNumber(layout.columnsUnlocked)) {
    return fail("hotelLayout");
  }
  if (!Array.isArray(layout.rooms)) fail("hotelLayout.rooms");
  for (const raw of layout.rooms as unknown[]) {
    const room = raw as Record<string, unknown>;
    if (typeof room?.id !== "string" || typeof room?.typeId !== "string") fail("room.id/typeId");
    if (typeof room?.unlocked !== "boolean") fail("room.unlocked");
    if (typeof room?.level !== "number") fail("room.level");
    if (typeof room?.hygiene !== "number") fail("room.hygiene");
    const placement = room?.placement as Record<string, unknown> | undefined;
    if (!placement || !isFiniteNumber(placement.floor) || !isFiniteNumber(placement.column)) {
      return fail("room.placement");
    }
    if (room?.occupantCatId !== null && typeof room?.occupantCatId !== "string") {
      return fail("room.occupantCatId");
    }
    if (!Array.isArray(room?.furniture)) fail("room.furniture");
    for (const rawFurniture of room.furniture as unknown[]) {
      const f = rawFurniture as Record<string, unknown>;
      if (typeof f?.id !== "string") fail("furniture.id");
      if (typeof f?.slotId !== "string") fail("furniture.slotId");
      if (typeof f?.definitionId !== "string" || !getFurnitureDefinition(f.definitionId)) {
        return fail("furniture.definitionId");
      }
    }
  }

  if (!Array.isArray(s.cats)) fail("cats");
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
      if (!isFiniteNumber(cat?.[field])) fail(`cat.${field}`);
    }
    if (typeof cat?.homeRoomId !== "string") fail("cat.homeRoomId");
    if (typeof cat?.currentRoomId !== "string") fail("cat.currentRoomId");
    if (cat?.movement !== null && typeof cat?.movement === "object") {
      const m = cat.movement as Record<string, unknown>;
      if (typeof m.fromRoomId !== "string" || typeof m.toRoomId !== "string") fail("cat.movement");
      if (!Array.isArray(m.route) || !m.route.every(n => typeof n === "string")) {
        return fail("cat.movement.route");
      }
      if (!isFiniteNumber(m.progress) || !isFiniteNumber(m.durationSeconds)) {
        return fail("cat.movement.progress/duration");
      }
    } else if (cat?.movement !== null) {
      return fail("cat.movement");
    }
    if (cat?.actionTargetId !== null && typeof cat?.actionTargetId !== "string") {
      return fail("cat.actionTargetId");
    }
    if (cat?.navPointId !== null && typeof cat?.navPointId !== "string") fail("cat.navPointId");
    if (!Array.isArray(cat?.usedFurnitureIds)) fail("cat.usedFurnitureIds");
  }

  if (!Array.isArray(s.guestQueue)) fail("guestQueue");
  for (const raw of s.guestQueue as unknown[]) {
    const offer = raw as Record<string, unknown>;
    if (typeof offer?.id !== "string") fail("offer.id");
    if (!isFiniteNumber(offer?.stayDays) || !isFiniteNumber(offer?.basePaymentPerDay)) {
      return fail("offer.stayDays/basePaymentPerDay");
    }
    const seed = offer?.cat as Record<string, unknown> | undefined;
    if (!seed || typeof seed.name !== "string") fail("offer.cat.name");
  }

  const caretaker = s.caretaker as Record<string, unknown> | undefined;
  if (!caretaker || typeof caretaker.hired !== "boolean") fail("caretaker");

  const stats = s.statistics as Record<string, unknown> | undefined;
  if (!stats || !isFiniteNumber(stats.completedStays) || !isFiniteNumber(stats.receivedGuests)) {
    return fail("statistics");
  }
  if (!isFiniteNumber(stats.ratingSum) || !isFiniteNumber(stats.ratingCount)) fail("statistics");
  if (typeof stats.mvpCompleted !== "boolean") fail("statistics.mvpCompleted");
  if (typeof stats.furnitureUsage !== "object" || stats.furnitureUsage === null) {
    return fail("statistics.furnitureUsage");
  }
  return s as unknown as SaveGameV2;
}

// =============================================================================
// Invariantes (§15) — referências cruzadas e faixas de valores
// =============================================================================

/**
 * Violações de invariante do save V2 (lista vazia = save consistente).
 * shape ok + invariantes ok ⇒ confiável para reconstruir a simulação.
 */
export function validateInvariants(save: SaveGameV2): string[] {
  const problems: string[] = [];
  const fail = (why: string): void => {
    problems.push(why);
  };

  const layout = save.hotelLayout;
  const roomIds = new Set<string>();
  const furnitureIds = new Set<string>();
  const catIds = new Set<string>();

  for (const room of layout.rooms) {
    if (roomIds.has(room.id)) fail(`id de sala duplicado: ${room.id}`);
    roomIds.add(room.id);
    const type = findRoomType(room.typeId);
    if (!type) {
      fail(`tipo de sala desconhecido: ${room.typeId}`);
      continue;
    }
    if (
      room.placement.floor < 0 ||
      room.placement.floor >= layout.floorsUnlocked ||
      room.placement.column < 0 ||
      room.placement.column * hotelGeometry.cellWidth + type.footprint.width >
        layout.columnsUnlocked * hotelGeometry.cellWidth
    ) {
      fail(`placement fora do grid: ${room.id}`);
    }
    if (!Number.isFinite(room.hygiene) || room.hygiene < 0 || room.hygiene > 100) {
      fail(`higiene fora da faixa: ${room.id}`);
    }
    const slots = new Set<string>();
    for (const furniture of room.furniture) {
      if (furnitureIds.has(furniture.id)) fail(`id de móvel duplicado: ${furniture.id}`);
      furnitureIds.add(furniture.id);
      if (!getFurnitureDefinition(furniture.definitionId)) {
        fail(`definição de móvel desconhecida: ${furniture.definitionId}`);
      }
      const slot = type.furnitureSlots.find(s => s.id === furniture.slotId);
      if (!slot) {
        fail(`slot inexistente no tipo ${room.typeId}: ${furniture.slotId}`);
        continue;
      }
      const def = getFurnitureDefinition(furniture.definitionId);
      if (def && !slot.accepts.includes(def.category)) {
        fail(`slot ${furniture.slotId} não aceita a categoria ${def.category}`);
      }
      if (slots.has(furniture.slotId)) {
        fail(`slot ocupado duas vezes em ${room.id}: ${furniture.slotId}`);
      }
      slots.add(furniture.slotId);
    }
  }

  for (const cat of save.cats) {
    if (catIds.has(cat.id)) fail(`id de gato duplicado: ${cat.id}`);
    catIds.add(cat.id);
    if (!roomIds.has(cat.homeRoomId)) fail(`cat.homeRoomId inexistente: ${cat.homeRoomId}`);
    if (!roomIds.has(cat.currentRoomId)) fail(`cat.currentRoomId inexistente: ${cat.currentRoomId}`);
    for (const field of ["hunger", "energy", "fun", "stress", "satisfaction"] as const) {
      const value = cat[field];
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        fail(`cat.${field} fora da faixa: ${cat.id}`);
      }
    }
    if (cat.movement) {
      if (!Number.isFinite(cat.movement.progress) || cat.movement.progress < 0 || cat.movement.progress > 1) {
        fail(`cat.movement.progress fora da faixa: ${cat.id}`);
      }
      if (!roomIds.has(cat.movement.toRoomId)) {
        fail(`cat.movement.toRoomId inexistente: ${cat.movement.toRoomId}`);
      }
    }
    if (cat.actionTargetId && !furnitureIds.has(cat.actionTargetId)) {
      fail(`cat.actionTargetId inexistente: ${cat.actionTargetId}`);
    }
  }

  for (const room of layout.rooms) {
    if (room.occupantCatId !== null) {
      if (!catIds.has(room.occupantCatId)) {
        fail(`occupantCatId inexistente: ${room.occupantCatId}`);
      } else {
        const cat = save.cats.find(c => c.id === room.occupantCatId);
        if (cat && cat.homeRoomId !== room.id) {
          fail(`ocupante ${cat.id} não aponta homeRoomId para ${room.id}`);
        }
      }
    }
  }

  return problems;
}

/** Semeia o contador de ids (P0-2) a partir de TODOS os ids do save V2. */
export function maxIdSuffixOfSave(save: SaveGameV2): number {
  const ids: string[] = [];
  for (const room of save.hotelLayout.rooms) {
    ids.push(room.id);
    for (const f of room.furniture) ids.push(f.id);
  }
  for (const cat of save.cats) ids.push(cat.id);
  for (const offer of save.guestQueue) ids.push(offer.id);
  return maxIdSuffix(ids);
}
