// migrateSave — cadeia de migração do save (V1 → V2 → V3). Nunca lança:
// parseSavePayload devolve { error } em qualquer falha e o app decide
// (novo jogo + toast, payload original intacto no storage).

import type { CatState, ResourceId, RoomInstanceState } from "../../types/game";
import { createInitialLayout } from "../initialLayout";
import { copyCaretakerState, validateSaveV2 } from "./SaveSchemaV2";
import type { SaveGameV2 } from "./SaveSchemaV2";
import type { SaveGameV1 } from "./SaveSchemaV1";
import {
  copyProductionJob,
  copyCatState,
  copyOffer as copyOfferV3,
  copyRoomInstanceState,
  validateInvariantsV3,
  validateSaveV3
} from "./SaveSchemaV3";
import type { SaveGameV3 } from "./SaveSchemaV3";

/** Ids literais do layout antigo → instâncias do layout inicial. */
export const V1_ROOM_ID_MAP: Record<string, string> = {
  "room-1": "private-room-a",
  "room-2": "private-room-b",
  "room-3": "private-room-c",
  "room-4": "private-room-d",
  "common-area": "common-area-a",
  "service-area": "service-area-a"
};

/**
 * V1 → V2: as INSTÂNCIAS vêm do layout inicial (placement/unlock corretos por
 * construção); cada sala legada só empresta unlocked/hygiene/furniture/occupant.
 * Gatos: homeRoomId = currentRoomId = roomId mapeado, movement = null (o
 * deslocamento do V1 era instantâneo — nada para preservar). Resto é copiado.
 */
export function migrateV1ToV2(v1: SaveGameV1): SaveGameV2 {
  const layout = createInitialLayout();
  const roomsById = new Map<string, RoomInstanceState>(
    layout.rooms.map(room => [room.id, room])
  );

  for (const legacyRoom of v1.rooms) {
    const targetId = V1_ROOM_ID_MAP[legacyRoom.id];
    if (!targetId) continue; // sala desconhecida no layout atual: descarta
    const target = roomsById.get(targetId);
    if (!target) continue;
    target.unlocked = legacyRoom.unlocked;
    target.hygiene = legacyRoom.hygiene;
    target.occupantCatId = legacyRoom.occupantCatId;
    target.furniture = legacyRoom.furniture.map(f => ({ ...f }));
  }

  // Ids de móveis válidos pós-migração (para limpar actionTargetIds órfãos).
  const furnitureIds = new Set<string>(
    [...roomsById.values()].flatMap(room => room.furniture.map(f => f.id))
  );

  return {
    version: 2,
    savedAt: Date.now(),
    clock: { day: v1.day, normalizedDayTime: v1.normalizedDayTime },
    money: v1.money,
    reputation: v1.reputation,
    hotelLayout: layout,
    cats: v1.cats.map(cat => {
      const mapped = V1_ROOM_ID_MAP[cat.roomId] ?? "common-area-a";
      // Alvo órfão vira null (§14) — V1 não garantia referência válida.
      const actionTargetId =
        cat.actionTargetId !== null && furnitureIds.has(cat.actionTargetId)
          ? cat.actionTargetId
          : null;
      // Construção EXPLÍCITA: o compilador garante o shape V2 (o legado
      // `roomId` não vaza para o save novo).
      const migrated: CatState = {
        id: cat.id,
        name: cat.name,
        visualId: cat.visualId,
        personalityId: cat.personalityId,
        hunger: cat.hunger,
        energy: cat.energy,
        fun: cat.fun,
        stress: cat.stress,
        satisfaction: cat.satisfaction,
        homeRoomId: mapped,
        currentRoomId: mapped,
        movement: null, // V1 não tinha deslocamento persistido
        currentAction: cat.currentAction,
        actionPhase: cat.actionPhase,
        actionTargetId,
        navPointId: cat.navPointId,
        actionTimeRemaining: cat.actionTimeRemaining,
        lastAction: cat.lastAction,
        stayDaysRemaining: cat.stayDaysRemaining,
        stayDaysTotal: cat.stayDaysTotal,
        basePaymentPerDay: cat.basePaymentPerDay,
        usedFurnitureIds: [...cat.usedFurnitureIds],
        request: null
      };
      return migrated;
    }),
    guestQueue: v1.guestQueue.map(copyOfferV3),
    caretaker: copyCaretakerState(v1.caretaker),
    statistics: {
      completedStays: v1.completedStays,
      receivedGuests: v1.receivedGuests,
      ratingSum: v1.ratingSum,
      ratingCount: v1.ratingCount,
      mostSatisfiedCat: v1.mostSatisfiedCat ? { ...v1.mostSatisfiedCat } : null,
      furnitureUsage: { ...v1.furnitureUsage },
      mvpCompleted: v1.mvpCompleted
    }
  };
}

export type ParseSaveOutcome =
  | { save: SaveGameV3; migratedFromV1: boolean; migratedFromV2: boolean }
  | { error: string };

/** Inventário zerado do v0.3. */
const EMPTY_INVENTORY: Record<ResourceId, number> = { meal: 0, linen: 0 };

/**
 * V2 → V3 (v0.3): filas de produção nascem vazias, gatos/ofertas sem pedido
 * recebem request null, inventário zera e não havia reservas futuras.
 */
export function migrateV2ToV3(v2: SaveGameV2): SaveGameV3 {
  return {
    ...v2,
    version: 3,
    hotelLayout: {
      ...v2.hotelLayout,
      rooms: v2.hotelLayout.rooms.map(room => ({
        ...copyRoomInstanceState(room),
        production: (room.production ?? []).map(copyProductionJob)
      }))
    },
    cats: v2.cats.map(copyCatState),
    guestQueue: v2.guestQueue.map(copyOfferV3),
    inventory: { ...EMPTY_INVENTORY },
    futureReservations: []
  };
}

/**
 * JSON cru → save V3 validado (shape + invariantes). V1/V2 migram antes de
 * validar. Qualquer problema vira { error } — esta função NUNCA lança.
 */
export function parseSavePayload(raw: string): ParseSaveOutcome {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { error: "Save inválido: não é um objeto" };
    }
    const version = (parsed as Record<string, unknown>).version;
    const accept = (save: SaveGameV3, fromV1: boolean, fromV2: boolean): ParseSaveOutcome => {
      validateSaveV3(save);
      const problems = validateInvariantsV3(save);
      if (problems.length > 0) return { error: `Save inválido: ${problems[0]}` };
      return { save, migratedFromV1: fromV1, migratedFromV2: fromV2 };
    };
    if (version === 1) {
      return accept(migrateV2ToV3(migrateV1ToV2(parsed as SaveGameV1)), true, false);
    }
    if (version === 2) {
      return accept(migrateV2ToV3(validateSaveV2(parsed)), false, true);
    }
    if (version === 3) {
      return accept(validateSaveV3(parsed), false, false);
    }
    return { error: "Save inválido: versão desconhecida" };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
