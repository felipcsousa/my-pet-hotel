// roomTypes — tipos de sala do hotel (v0.3: + Lounge evolui a Área Comum,
// + Cozinha e Lavanderia produtivas). Cada tipo define footprint, slots e nav
// points em coordenadas LOCAIS; as INSTÂNCIAS (simulation/initialLayout.ts)
// colocam os tipos no grid andar×coluna e a geometria mundo↔local vive em
// world/hotelGeometry.ts.

import type {
  FurnitureCategory,
  FurnitureSlot,
  NavigationPoint,
  RoomInstanceState,
  RoomTypeDefinition,
  RoomTypeId,
  UnlockRequirement
} from "../types/game";
import { hotelGeometry } from "../world/hotelGeometry";

const FLOOR_CATEGORIES: FurnitureCategory[] = ["food", "bed", "toy", "hideout", "scratcher"];
const WALL_CATEGORIES: FurnitureCategory[] = ["decor"];

const PRIVATE_FOOTPRINT = { width: 380, height: 260 };
const AREA_FOOTPRINT = { width: 760, height: 400 };
/** Footprint padrão das salas construíveis do v0.3 (2 colunas, banda de andar). */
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

// --- Lounge construído (3 colunas): socialização multi-gato (GRD v0.3 §21) ---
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

// --- Cozinha produtiva (2 colunas): produz Refeições (GRD v0.3 §22) ----------
// Sem slots de mobília: os props (bancada, fogão) são visuais fixos da view.
const kitchenSlots: FurnitureSlot[] = [];

const kitchenNavPoints: NavigationPoint[] = [
  { id: "door", x: UNIT_FOOTPRINT.width / 2, y: UNIT_WALK_Y },
  { id: "idle-1", x: UNIT_FOOTPRINT.width / 2 - 120, y: UNIT_WALK_Y },
  { id: "idle-2", x: UNIT_FOOTPRINT.width / 2 + 120, y: UNIT_WALK_Y }
];

// --- Lavanderia produtiva (2 colunas): produz Lençóis (GRD v0.3 §23) ---------
const laundrySlots: FurnitureSlot[] = [];

const laundryNavPoints: NavigationPoint[] = [
  { id: "door", x: UNIT_FOOTPRINT.width / 2, y: UNIT_WALK_Y },
  { id: "idle-1", x: UNIT_FOOTPRINT.width / 2 - 120, y: UNIT_WALK_Y },
  { id: "idle-2", x: UNIT_FOOTPRINT.width / 2 + 120, y: UNIT_WALK_Y }
];

export const roomTypes: RoomTypeDefinition[] = [
  {
    id: "private-room",
    name: "Quarto Privativo",
    kind: "private",
    footprint: PRIVATE_FOOTPRINT,
    capacity: 1,
    furnitureSlots: privateRoomSlots,
    navigationPoints: privateRoomNavPoints,
    buildCost: 450,
    unlockRequirement: { reputationLevel: 1, cost: 450 },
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
    unlockRequirement: { reputationLevel: 1, cost: 300 }
  },
  {
    id: "kitchen",
    name: "Cozinha",
    kind: "service",
    footprint: UNIT_FOOTPRINT,
    capacity: 0,
    furnitureSlots: kitchenSlots,
    navigationPoints: kitchenNavPoints,
    buildCost: 400,
    unlockRequirement: { reputationLevel: 1, cost: 400 }
  },
  {
    id: "laundry",
    name: "Lavanderia",
    kind: "service",
    footprint: UNIT_FOOTPRINT,
    capacity: 0,
    furnitureSlots: laundrySlots,
    navigationPoints: laundryNavPoints,
    buildCost: 500,
    unlockRequirement: { reputationLevel: 2, cost: 500 }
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

/** Salas produtivas do v0.3 (GRD §22-23): kitchen e laundry. */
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

/** Requisito efetivo de desbloqueio: override da instância ou o do tipo. */
export function instanceUnlockRequirement(
  type: RoomTypeDefinition,
  instance: RoomInstanceState
): UnlockRequirement | undefined {
  return instance.unlock ?? type.unlockRequirement;
}
