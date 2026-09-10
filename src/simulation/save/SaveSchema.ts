// SaveSchema — DTO do save (VERSÃO 4). Validação na FRONTIEIRA (nunca 200
// linhas adentro); cópias profundas para toSave/fromSave nunca compartilharem
// refs.
//
// QUEBRA CONTROLADA DE SAVE (decisão registrada 2026-09, onda de arquitetura):
// o hotel deixou de ter quartos bloqueados pré-colocados (o verbo é CONSTRUIR)
// e a progressão de quartos virou regra por contagem. Saves ≤ v3 carregam
// placeholders bloqueados e o verbo unlock que NÃO existem mais — em vez de
// mais uma camada de migração pré-release, saves antigos são DESCARTADOS
// (parseSave.ts: novo jogo; payload original fica intacto no storage).

import type {
  CatRequest,
  CatState,
  FutureReservation,
  GuestOffer,
  HotelLayoutState,
  ProductionJob,
  RequestTemplateId,
  ResourceId,
  RoomInstanceState
} from "../../types/game";
import type { CaretakerState } from "../../types/game";
import { getFurnitureDefinition } from "../../data/furniture";
import { findRoomType } from "../../data/roomTypes";
import { recipes } from "../../data/production";
import { requestTemplates } from "../../data/requests";
import { balance } from "../../data/balance";
import { hotelGeometry } from "../../world/hotelGeometry";

// =============================================================================
// DTO
// =============================================================================

export interface SaveGameStatistics {
  completedStays: number;
  receivedGuests: number;
  ratingSum: number;
  ratingCount: number;
  mostSatisfiedCat: { name: string; satisfaction: number } | null;
  furnitureUsage: Record<string, number>;
  mvpCompleted: boolean;
}

export interface SaveGame {
  version: 4;
  savedAt: number;
  clock: { day: number; normalizedDayTime: number };
  money: number;
  reputation: number;
  hotelLayout: {
    floorsUnlocked: number;
    columnsUnlocked: number;
    rooms: RoomInstanceState[];
  };
  cats: CatState[];
  guestQueue: GuestOffer[];
  caretaker: CaretakerState;
  statistics: SaveGameStatistics;
  /** Recursos prontos (meal/linen). */
  inventory: Record<ResourceId, number>;
  /** Hóspedes futuros. */
  futureReservations: FutureReservation[];
}

// =============================================================================
// Cópia profunda
// =============================================================================

export function copyCatRequest(request: CatRequest): CatRequest {
  return { ...request };
}

export function copyProductionJob(job: ProductionJob): ProductionJob {
  return { ...job };
}

export function copyRoomInstanceState(room: RoomInstanceState): RoomInstanceState {
  return {
    ...room,
    placement: { ...room.placement },
    furniture: room.furniture.map(f => ({ ...f })),
    production: room.production.map(copyProductionJob)
  };
}

export function copyHotelLayout(layout: HotelLayoutState): HotelLayoutState {
  return {
    floorsUnlocked: layout.floorsUnlocked,
    columnsUnlocked: layout.columnsUnlocked,
    rooms: layout.rooms.map(copyRoomInstanceState)
  };
}

export function copyMovement(movement: CatState["movement"]): CatState["movement"] {
  return movement ? { ...movement, route: [...movement.route] } : null;
}

export function copyCatState(cat: CatState): CatState {
  return {
    ...cat,
    movement: copyMovement(cat.movement),
    request: cat.request ? copyCatRequest(cat.request) : null,
    usedFurnitureIds: [...cat.usedFurnitureIds]
  };
}

export function copyOffer(offer: GuestOffer): GuestOffer {
  return {
    ...offer,
    cat: { ...offer.cat },
    request: offer.request ? copyCatRequest(offer.request) : null
  };
}

export function copyFutureReservation(reservation: FutureReservation): FutureReservation {
  return {
    ...reservation,
    seed: { ...reservation.seed },
    request: reservation.request ? copyCatRequest(reservation.request) : null
  };
}

export function copyCaretakerState(caretaker: CaretakerState): CaretakerState {
  return {
    ...caretaker,
    currentTask: caretaker.currentTask ? { ...caretaker.currentTask } : null
  };
}

// =============================================================================
// Validação de shape (lança com erro claro em pt-BR)
// =============================================================================

const RESOURCE_IDS: ResourceId[] = ["meal", "linen"];

function isValidRequest(value: unknown): value is CatRequest {
  const r = value as CatRequest;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.templateId === "string" &&
    r.templateId in requestTemplates &&
    typeof r.fulfilled === "boolean"
  );
}

/** Valida o shape mínimo do save na fronteira do load. Lança em dados inválidos. */
export function validateSave(save: unknown): SaveGame {
  const fail = (why: string): never => {
    throw new Error(`Save inválido: ${why}`);
  };
  const isFiniteNumber = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v);

  if (typeof save !== "object" || save === null) fail("não é um objeto");
  const s = save as Record<string, unknown>;
  if (s.version !== 4) fail("versão desconhecida");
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
    // fila de produção
    if (!Array.isArray(room?.production)) fail("room.production");
    for (const rawJob of room.production as unknown[]) {
      const job = rawJob as Record<string, unknown>;
      if (typeof job?.id !== "string") fail("production.id");
      if (typeof job?.recipeId !== "string" || !(job.recipeId in recipes)) {
        return fail("production.recipeId");
      }
      if (
        !isFiniteNumber(job?.durationGameSeconds) ||
        !isFiniteNumber(job?.progressGameSeconds)
      ) {
        return fail("production.duration/progress");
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
    if (cat?.request !== null && !isValidRequest(cat?.request)) fail("cat.request");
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
    if (offer?.request !== null && !isValidRequest(offer?.request)) fail("offer.request");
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

  // inventário + reservas futuras
  const inventory = s.inventory as Record<string, unknown> | undefined;
  if (!inventory) return fail("inventory");
  for (const resource of RESOURCE_IDS) {
    const value = inventory[resource];
    if (!isFiniteNumber(value) || value < 0) fail(`inventory.${resource}`);
  }
  if (!Array.isArray(s.futureReservations)) fail("futureReservations");
  for (const raw of s.futureReservations as unknown[]) {
    const reservation = raw as Record<string, unknown>;
    if (typeof reservation?.id !== "string") fail("reservation.id");
    const seed = reservation?.seed as Record<string, unknown> | undefined;
    if (!seed || typeof seed.name !== "string") fail("reservation.seed");
    if (!isFiniteNumber(reservation?.stayDays) || !isFiniteNumber(reservation?.etaDay)) {
      return fail("reservation.stayDays/etaDay");
    }
    if (reservation?.request !== null && !isValidRequest(reservation?.request)) {
      return fail("reservation.request");
    }
  }

  return s as unknown as SaveGame;
}

// =============================================================================
// Invariantes (§15 + v0.3) — referências cruzadas e faixas de valores
// =============================================================================

export function validateInvariants(save: SaveGame): string[] {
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
      room.placement.column * hotelGeometryCellWidth + type.footprint.width >
        layout.columnsUnlocked * hotelGeometryCellWidth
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
    // fila de produção
    for (const job of room.production) {
      if (!(job.recipeId in recipes)) fail(`receita desconhecida: ${job.recipeId}`);
      if (
        !Number.isFinite(job.durationGameSeconds) ||
        job.durationGameSeconds <= 0 ||
        !Number.isFinite(job.progressGameSeconds) ||
        job.progressGameSeconds < 0 ||
        job.progressGameSeconds > job.durationGameSeconds
      ) {
        fail(`job de produção fora da faixa: ${job.id}`);
      }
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
    if (cat.request && !(cat.request.templateId in requestTemplates)) {
      fail(`cat.request desconhecido: ${cat.id}`);
    }
    if (cat.movement) {
      if (
        !Number.isFinite(cat.movement.progress) ||
        cat.movement.progress < 0 ||
        cat.movement.progress > 1
      ) {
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

  // inventário dentro do cap; reservas com referências válidas
  for (const resource of RESOURCE_IDS) {
    const value = save.inventory[resource];
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      value > balance.production.storageCapPerResource
    ) {
      fail(`inventário ${resource} fora da faixa: ${value}`);
    }
  }
  for (const reservation of save.futureReservations) {
    if (!reservation.seed?.name) fail(`reserva sem seed: ${reservation.id}`);
    if (reservation.request && !(reservation.request.templateId in requestTemplates)) {
      fail(`reserva com request desconhecido: ${reservation.id}`);
    }
    if (!Number.isFinite(reservation.etaDay) || reservation.etaDay < 1) {
      fail(`reserva com etaDay inválido: ${reservation.id}`);
    }
  }

  return problems;
}

/** Semeia o contador de ids (P0-2) a partir de TODOS os ids do save. */
export function maxIdSuffixOfSave(save: SaveGame): number {
  const ids: string[] = [];
  for (const room of save.hotelLayout.rooms) {
    ids.push(room.id);
    for (const f of room.furniture) ids.push(f.id);
    for (const job of room.production) ids.push(job.id);
  }
  for (const cat of save.cats) ids.push(cat.id);
  for (const offer of save.guestQueue) ids.push(offer.id);
  for (const reservation of save.futureReservations) ids.push(reservation.id);
  return maxIdSuffix(ids);
}

const hotelGeometryCellWidth = hotelGeometry.cellWidth;

/**
 * Maior sufixo numérico usado em ids salvos (cat-N, furn-N, offer-N, inst-N).
 * fromSave semeia idSeq com este valor — sem isso, ids pós-load colidem
 * com os existentes (reservas trocadas, checkout removendo o gato errado).
 */
function maxIdSuffix(ids: readonly string[]): number {
  let max = 0;
  for (const id of ids) {
    const match = /-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

export type { RequestTemplateId };
