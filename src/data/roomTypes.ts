// roomTypes — tipos de sala do hotel (v0.3: Lounge evolui a Área Comum,
// Cozinha e Lavanderia produtivas). Cada tipo define footprint, slots e nav
// points em coordenadas LOCAIS; as INSTÂNCIAS (simulation/initialLayout.ts)
// colocam os tipos no grid andar×coluna e a geometria mundo↔local vive em
// world/hotelGeometry.ts. A progressão de quartos privativos (custo/requisito
// do próximo quarto) é a regra canônica privateRoomBuildRequirement, no fim
// deste arquivo.

import type {
  FurnitureCategory,
  FurnitureSlot,
  NavigationPoint,
  RoomInstanceState,
  RoomTypeDefinition,
  RoomTypeId,
  UnlockRequirement
} from "../types/game";
import { balance } from "./balance";
import { hotelGeometry } from "../world/hotelGeometry";

const FLOOR_CATEGORIES: FurnitureCategory[] = ["food", "bed", "toy", "hideout", "scratcher"];
const WALL_CATEGORIES: FurnitureCategory[] = ["decor"];

const PRIVATE_FOOTPRINT = { width: 380, height: 260 };
const AREA_FOOTPRINT = { width: 760, height: 400 };
/** Footprint padrão das salas construíveis (2 colunas, banda de andar). */
const UNIT_FOOTPRINT = { width: 380, height: 260 };
/** Lounge: 3 colunas, mesma altura de andar — construível em qualquer andar. */
const LOUNGE_FOOTPRINT = { width: 570, height: 260 };
const UNIT_WALK_Y = UNIT_FOOTPRINT.height - hotelGeometry.floorInset / 2; // 218

/** Linha de caminhada LOCAL: meio da faixa de piso (footprint.height − floorInset/2). */
const PRIVATE_WALK_Y = PRIVATE_FOOTPRINT.height - hotelGeometry.floorInset / 2; // 218
const AREA_WALK_Y = AREA_FOOTPRINT.height - hotelGeometry.floorInset / 2; // 358

// --- Quarto Privativo: 2 wall (decor) + 3 floor ------------------------------
// Escorrega a escada para a esquerda do centro (topLocalX = w/2 − 30): o topo
// fica entre os slots floor-c/floor-d e a descida cruza a passagem da laje.
const privateRoomSlots: FurnitureSlot[] = [
  { id: "wall-a", x: PRIVATE_FOOTPRINT.width / 2 - 120, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-b", x: PRIVATE_FOOTPRINT.width / 2 + 120, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "floor-c", x: PRIVATE_FOOTPRINT.width / 2 - 160, y: PRIVATE_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-d", x: PRIVATE_FOOTPRINT.width / 2, y: PRIVATE_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-e", x: PRIVATE_FOOTPRINT.width / 2 + 160, y: PRIVATE_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES }
];

const privateRoomNavPoints: NavigationPoint[] = [
  { id: "door", x: PRIVATE_FOOTPRINT.width / 2, y: PRIVATE_WALK_Y },
  { id: "idle-1", x: PRIVATE_FOOTPRINT.width / 2 - 90, y: PRIVATE_WALK_Y },
  { id: "idle-2", x: PRIVATE_FOOTPRINT.width / 2 + 90, y: PRIVATE_WALK_Y },
  { id: "common-exit", x: PRIVATE_FOOTPRINT.width / 2, y: PRIVATE_WALK_Y }
];

// --- Área Comum: 4 wall + 6 floor --------------------------------------------
const COMMON_CENTER_X = AREA_FOOTPRINT.width / 2; // 380

const commonAreaSlots: FurnitureSlot[] = [
  { id: "wall-1", x: COMMON_CENTER_X - 240, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-2", x: COMMON_CENTER_X - 80, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-3", x: COMMON_CENTER_X + 80, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-4", x: COMMON_CENTER_X + 240, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "floor-1", x: COMMON_CENTER_X - 260, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-2", x: COMMON_CENTER_X - 156, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-3", x: COMMON_CENTER_X - 52, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-4", x: COMMON_CENTER_X + 52, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-5", x: COMMON_CENTER_X + 156, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-6", x: COMMON_CENTER_X + 260, y: AREA_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES }
];

const commonAreaNavPoints: NavigationPoint[] = [
  { id: "door", x: COMMON_CENTER_X, y: AREA_WALK_Y },
  { id: "idle-1", x: COMMON_CENTER_X - 200, y: AREA_WALK_Y },
  { id: "idle-2", x: COMMON_CENTER_X + 200, y: AREA_WALK_Y },
  { id: "common-exit", x: AREA_FOOTPRINT.width - 5, y: AREA_WALK_Y }
];

// --- Área de Serviço: 2 floor (food) + 1 wall (decor) --------------------------
// ±160 do centro: deixa o pouso da escada do 3º quarto (x≈310 local) livre.
const serviceAreaSlots: FurnitureSlot[] = [
  { id: "floor-1", x: COMMON_CENTER_X - 160, y: AREA_WALK_Y, type: "floor", accepts: ["food"] },
  { id: "floor-2", x: COMMON_CENTER_X + 160, y: AREA_WALK_Y, type: "floor", accepts: ["food"] },
  { id: "wall-1", x: COMMON_CENTER_X, y: 70, type: "wall", accepts: WALL_CATEGORIES }
];

const serviceAreaNavPoints: NavigationPoint[] = [
  { id: "door", x: COMMON_CENTER_X, y: AREA_WALK_Y },
  { id: "idle-1", x: COMMON_CENTER_X - 180, y: AREA_WALK_Y },
  { id: "idle-2", x: COMMON_CENTER_X + 180, y: AREA_WALK_Y },
  { id: "common-exit", x: 5, y: AREA_WALK_Y }
];

// --- Lounge construído (3 colunas): socialização multi-gato ---
const LOUNGE_CENTER_X = LOUNGE_FOOTPRINT.width / 2; // 285

const loungeSlots: FurnitureSlot[] = [
  { id: "wall-a", x: LOUNGE_CENTER_X - 180, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-b", x: LOUNGE_CENTER_X + 180, y: 70, type: "wall", accepts: WALL_CATEGORIES },
  { id: "floor-a", x: LOUNGE_CENTER_X - 200, y: UNIT_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-b", x: LOUNGE_CENTER_X - 67, y: UNIT_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-c", x: LOUNGE_CENTER_X + 67, y: UNIT_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-d", x: LOUNGE_CENTER_X + 200, y: UNIT_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES }
];

const loungeNavPoints: NavigationPoint[] = [
  { id: "door", x: LOUNGE_CENTER_X, y: UNIT_WALK_Y },
  { id: "idle-1", x: LOUNGE_CENTER_X - 180, y: UNIT_WALK_Y },
  { id: "idle-2", x: LOUNGE_CENTER_X + 180, y: UNIT_WALK_Y },
  { id: "common-exit", x: 5, y: UNIT_WALK_Y }
];

// --- Cozinha produtiva (2 colunas): produz Refeições ----------
// Sem slots de mobília: os props (bancada, fogão) são visuais fixos da view.
const kitchenSlots: FurnitureSlot[] = [];

const kitchenNavPoints: NavigationPoint[] = [
  { id: "door", x: UNIT_FOOTPRINT.width / 2, y: UNIT_WALK_Y },
  { id: "idle-1", x: UNIT_FOOTPRINT.width / 2 - 120, y: UNIT_WALK_Y },
  { id: "idle-2", x: UNIT_FOOTPRINT.width / 2 + 120, y: UNIT_WALK_Y }
];

// --- Lavanderia produtiva (2 colunas): produz Lençóis ---------
const laundrySlots: FurnitureSlot[] = [];

const laundryNavPoints: NavigationPoint[] = [
  { id: "door", x: UNIT_FOOTPRINT.width / 2, y: UNIT_WALK_Y },
  { id: "idle-1", x: UNIT_FOOTPRINT.width / 2 - 120, y: UNIT_WALK_Y },
  { id: "idle-2", x: UNIT_FOOTPRINT.width / 2 + 120, y: UNIT_WALK_Y }
];

export const roomTypes: RoomTypeDefinition[] = [
  {
    // QUARTO PRIVATIVO — o verbo é CONSTRUIR. Sem buildCost/unlockRequirement
    // aqui: preço e requisito dependem de QUANTOS quartos já existem e vivem
    // na regra canônica privateRoomBuildRequirement (abaixo).
    id: "private-room",
    name: "Quarto Privativo",
    kind: "private",
    footprint: PRIVATE_FOOTPRINT,
    capacity: 1,
    furnitureSlots: privateRoomSlots,
    navigationPoints: privateRoomNavPoints,
    stair: { topLocalX: PRIVATE_FOOTPRINT.width / 2 - 30, run: 150 }
  },
  {
    id: "common-area",
    name: "Lounge",
    kind: "common",
    footprint: AREA_FOOTPRINT,
    capacity: 8,
    furnitureSlots: commonAreaSlots,
    navigationPoints: commonAreaNavPoints,
    buildCost: 600
  },
  {
    id: "service-area",
    name: "Sala de Serviço",
    kind: "service",
    footprint: AREA_FOOTPRINT,
    capacity: 8,
    furnitureSlots: serviceAreaSlots,
    navigationPoints: serviceAreaNavPoints,
    buildCost: 600
  },
  {
    id: "lounge",
    name: "Lounge",
    kind: "common",
    footprint: LOUNGE_FOOTPRINT,
    capacity: 6,
    furnitureSlots: loungeSlots,
    navigationPoints: loungeNavPoints,
    buildCost: 300,
    requiredReputationLevel: 1
  },
  {
    id: "kitchen",
    name: "Cozinha",
    kind: "service",
    footprint: UNIT_FOOTPRINT,
    capacity: 0,
    furnitureSlots: kitchenSlots,
    navigationPoints: kitchenNavPoints,
    // Auditoria de economia (fase 4): $400 não se pagava no arco; $300 com
    // refill a $15 traz o payback para dentro do 8-12 dias.
    buildCost: 300,
    requiredReputationLevel: 1
  },
  {
    id: "laundry",
    name: "Lavanderia",
    kind: "service",
    footprint: UNIT_FOOTPRINT,
    capacity: 0,
    furnitureSlots: laundrySlots,
    navigationPoints: laundryNavPoints,
    // Auditoria de economia (fase 5): gateada em L2, a Lavanderia chegava no
    // dia ~10+ e morria dentro do arco (0.5 linen consumido em 12 dias).
    // Em L1 a cadeia reserva → produção → bônus existe desde o começo; o
    // CAPEX de $350 continua sendo a decisão de investimento.
    buildCost: 350,
    requiredReputationLevel: 1
  }
];

export function getRoomType(id: RoomTypeId): RoomTypeDefinition {
  const type = roomTypes.find(t => t.id === id);
  if (!type) throw new Error(`Tipo de sala desconhecido: ${id}`);
  return type;
}

/** Versão tolerante (null em vez de throw) para validação de save/rotas. */
export function findRoomType(id: RoomTypeId): RoomTypeDefinition | undefined {
  return roomTypes.find(t => t.id === id);
}

/** Salas produtivas: kitchen e laundry. */
export function isProductionRoom(type: RoomTypeDefinition): boolean {
  return type.id === "kitchen" || type.id === "laundry";
}

/**
 * Nome de exibição da instância: quartos privativos ganham numeração
 * ("Quarto 1", "Quarto 2"…) pela ordem de (andar, coluna) entre TODAS as
 * instâncias privadas; as demais salas usam o nome do tipo.
 */
export function roomDisplayName(
  type: RoomTypeDefinition,
  instance: RoomInstanceState,
  allInstances: readonly RoomInstanceState[]
): string {
  if (type.kind !== "private") return type.name;
  const privates = allInstances
    .filter(r => findRoomType(r.typeId)?.kind === "private")
    .sort((a, b) =>
      a.placement.floor !== b.placement.floor
        ? a.placement.floor - b.placement.floor
        : a.placement.column - b.placement.column
    );
  const index = privates.findIndex(r => r.id === instance.id);
  return `Quarto ${index + 1}`;
}

// =============================================================================
// REGRA CANÔNICA de progressão de quartos privativos
// =============================================================================
// ÚNICA fonte de verdade para custo/requisito do próximo quarto privado —
// consultada pela simulação (GameSimulation.buildRoom) E pela UI (BuildPanel),
// nunca replicada. O hotel nasce com 2 quartos; o 3º e o 4º são CONSTRUÍDOS
// (não existem placeholders bloqueados competindo com a construção física).

export type PrivateRoomBuildRule =
  | { buildable: true; requirement: UnlockRequirement }
  | { buildable: false; reason: "mvp-room-limit" };

/**
 * Requisito para construir o PRÓXIMO quarto privativo dado quantos já existem.
 * Exemplos (valores em balance.privateRoomProgression):
 *   count 2 → { reputationLevel: 2, cost: 450 }  (terceiro quarto)
 *   count 3 → { reputationLevel: 3, cost: 900 }  (quarto quarto)
 *   count ≥ 4 → bloqueado durante o arco MVP.
 * Contagens abaixo de 2 (demolição) caem na regra do 3º quarto.
 */
export function privateRoomBuildRequirement(currentPrivateRoomCount: number): PrivateRoomBuildRule {
  const progression = balance.privateRoomProgression;
  if (currentPrivateRoomCount >= progression.maxDuringMvp) {
    return { buildable: false, reason: "mvp-room-limit" };
  }
  const counts = Object.keys(progression.requirementsByCount)
    .map(Number)
    .sort((a, b) => a - b);
  const key = counts.find(k => currentPrivateRoomCount <= k) ?? counts[counts.length - 1];
  return { buildable: true, requirement: { ...progression.requirementsByCount[key] } };
}

/** Quantos quartos privativos jogáveis o hotel tem (instâncias desbloqueadas). */
export function countPrivateRooms(rooms: readonly RoomInstanceState[]): number {
  return rooms.filter(r => r.unlocked && findRoomType(r.typeId)?.kind === "private").length;
}

// =============================================================================
// ORÇAMENTO de construção — o dispatch "privativo × demais tipos" em UM lugar
// =============================================================================

export type RoomBuildQuote =
  | { buildable: true; cost: number; requiredReputationLevel: number }
  | { buildable: false; reason: "mvp-room-limit" };

/**
 * Quanto custa e o que exige CONSTRUIR a próxima sala deste tipo, dado quantos
 * quartos privativos já existem. ÚNICO dispatch entre a progressão de quartos
 * privativos (privateRoomBuildRequirement) e o preço fixo dos demais tipos —
 * simulação (buildRoom/demolishRoom) e UI (BuildPanel/Tutorial) consultam
 * esta função em vez de repetir o if.
 */
export function roomBuildQuote(
  type: RoomTypeDefinition,
  currentPrivateRoomCount: number
): RoomBuildQuote {
  if (type.kind === "private") {
    const rule = privateRoomBuildRequirement(currentPrivateRoomCount);
    return rule.buildable
      ? {
          buildable: true,
          cost: rule.requirement.cost,
          requiredReputationLevel: rule.requirement.reputationLevel
        }
      : rule;
  }
  return {
    buildable: true,
    cost: type.buildCost ?? 0,
    requiredReputationLevel: type.requiredReputationLevel ?? 1
  };
}
