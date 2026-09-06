// Layout fixo do hotel (GRD §13-15, TDD §31-32).
// Mundo 1620×760. A camada visual (Phaser) usa estes valores EXATAMENTE.
// Piso (linha do chão) de cada sala = bounds.y + bounds.height - FLOOR_INSET.

import type {
  FurnitureCategory,
  FurnitureSlot,
  NavigationPoint,
  RoomDefinition,
  RoomId
} from "../types/game";

/** Altura da faixa de piso (px) — consumida também pela RoomView (src/game/RoomView.ts).
    84px dá chão visível NA FRENTE de móveis e gatos (antes 40px, que os deixava
    "flutuando" na linha parede/piso). */
export const FLOOR_INSET = 84;

/** Y de navegação no meio da faixa de piso (pés dentro do chão, não na borda). */
export function floorWalkY(bounds: Bounds): number {
  return bounds.y + bounds.height - FLOOR_INSET / 2;
}

const FLOOR_CATEGORIES: FurnitureCategory[] = ["food", "bed", "toy", "hideout", "scratcher"];
const WALL_CATEGORIES: FurnitureCategory[] = ["decor"];

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Slots padrão de quarto privado: paredes A/B (decor) + piso C/D/E. */
function privateRoomSlots(bounds: Bounds): FurnitureSlot[] {
  const centerX = bounds.x + bounds.width / 2;
  const wallY = bounds.y + 70;
  const floorY = floorWalkY(bounds);
  return [
    { id: "wall-a", x: centerX - 120, y: wallY, type: "wall", accepts: WALL_CATEGORIES },
    { id: "wall-b", x: centerX + 120, y: wallY, type: "wall", accepts: WALL_CATEGORIES },
    { id: "floor-c", x: centerX - 160, y: floorY, type: "floor", accepts: FLOOR_CATEGORIES },
    { id: "floor-d", x: centerX, y: floorY, type: "floor", accepts: FLOOR_CATEGORIES },
    { id: "floor-e", x: centerX + 160, y: floorY, type: "floor", accepts: FLOOR_CATEGORIES }
  ];
}

function privateRoomNavPoints(bounds: Bounds): NavigationPoint[] {
  const centerX = bounds.x + bounds.width / 2;
  const walkY = floorWalkY(bounds);
  return [
    { id: "door", x: centerX, y: walkY },
    { id: "idle-1", x: centerX - 90, y: walkY },
    { id: "idle-2", x: centerX + 90, y: walkY },
    { id: "common-exit", x: centerX, y: walkY }
  ];
}

function privateRoom(id: RoomId, label: string, x: number, width: number, unlockedByDefault: boolean, unlockCost: number): RoomDefinition {
  const bounds: Bounds = { x, y: 40, width, height: 250 };
  return {
    id,
    label,
    kind: "private",
    unlockedByDefault,
    unlockCost,
    furnitureSlots: privateRoomSlots(bounds),
    navigationPoints: privateRoomNavPoints(bounds),
    bounds
  };
}

// --- Escadas (conexão REAL entre os andares) ---------------------------------
// Cada quarto privado tem uma escada que desce até a área do térreo sob ele,
// atravessando a passagem que o FacadeView desenha na laje (mesmo eixo x).
// A rotação é data pura: catRouting.ts (view) e StairView.ts (desenho) consomem.

/** Escorrega a escada para a esquerda do centro: o topo fica entre os slots
    floor-c/floor-d e a descida passa no meio da passagem da laje. */
const STAIR_TOP_OFFSET_FROM_CENTER = -30;
/** Corrida horizontal da escada (px) entre o topo (andar superior) e o pouso. */
export const STAIR_RUN = 150;

export interface Stairway {
  /** Ponto de caminhada no andar de cima (pé da escada, andar do quarto). */
  top: { x: number; y: number };
  /** Pouso no térreo (área comum ou de serviço, sob o quarto). */
  bottom: { x: number; y: number };
}

// --- Área comum: 4 wall + 6 floor ------------------------------------------
const COMMON_BOUNDS: Bounds = { x: 20, y: 330, width: 790, height: 400 };
const COMMON_CENTER_X = COMMON_BOUNDS.x + COMMON_BOUNDS.width / 2; // 415
const COMMON_WALL_Y = COMMON_BOUNDS.y + 70; // 400
const COMMON_WALK_Y = floorWalkY(COMMON_BOUNDS); // meio da faixa de piso

const commonAreaSlots: FurnitureSlot[] = [
  { id: "wall-1", x: COMMON_CENTER_X - 240, y: COMMON_WALL_Y, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-2", x: COMMON_CENTER_X - 80, y: COMMON_WALL_Y, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-3", x: COMMON_CENTER_X + 80, y: COMMON_WALL_Y, type: "wall", accepts: WALL_CATEGORIES },
  { id: "wall-4", x: COMMON_CENTER_X + 240, y: COMMON_WALL_Y, type: "wall", accepts: WALL_CATEGORIES },
  { id: "floor-1", x: COMMON_CENTER_X - 260, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-2", x: COMMON_CENTER_X - 156, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-3", x: COMMON_CENTER_X - 52, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-4", x: COMMON_CENTER_X + 52, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-5", x: COMMON_CENTER_X + 156, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES },
  { id: "floor-6", x: COMMON_CENTER_X + 260, y: COMMON_WALK_Y, type: "floor", accepts: FLOOR_CATEGORIES }
];

const commonAreaNavPoints: NavigationPoint[] = [
  { id: "door", x: COMMON_CENTER_X, y: COMMON_WALK_Y },
  { id: "idle-1", x: COMMON_CENTER_X - 200, y: COMMON_WALK_Y },
  { id: "idle-2", x: COMMON_CENTER_X + 200, y: COMMON_WALK_Y },
  { id: "common-exit", x: COMMON_BOUNDS.x + COMMON_BOUNDS.width - 5, y: COMMON_WALK_Y }
];

// --- Área de serviço: 2 floor (food) + 1 wall (decor) ------------------------
const SERVICE_BOUNDS: Bounds = { x: 830, y: 330, width: 770, height: 400 };
const SERVICE_CENTER_X = SERVICE_BOUNDS.x + SERVICE_BOUNDS.width / 2; // 1215
const SERVICE_WALL_Y = SERVICE_BOUNDS.y + 70; // 400
const SERVICE_WALK_Y = floorWalkY(SERVICE_BOUNDS); // meio da faixa de piso

const serviceAreaSlots: FurnitureSlot[] = [
  // ±160 do centro: deixa o pouso da escada do Quarto 3 (x≈1120) livre
  { id: "floor-1", x: SERVICE_CENTER_X - 160, y: SERVICE_WALK_Y, type: "floor", accepts: ["food"] },
  { id: "floor-2", x: SERVICE_CENTER_X + 160, y: SERVICE_WALK_Y, type: "floor", accepts: ["food"] },
  { id: "wall-1", x: SERVICE_CENTER_X, y: SERVICE_WALL_Y, type: "wall", accepts: WALL_CATEGORIES }
];

const serviceAreaNavPoints: NavigationPoint[] = [
  { id: "door", x: SERVICE_CENTER_X, y: SERVICE_WALK_Y },
  { id: "idle-1", x: SERVICE_CENTER_X - 180, y: SERVICE_WALK_Y },
  { id: "idle-2", x: SERVICE_CENTER_X + 180, y: SERVICE_WALK_Y },
  { id: "common-exit", x: SERVICE_BOUNDS.x + 5, y: SERVICE_WALK_Y }
];

// --- Escadas: dados derivados (após os bounds dos dois andares) --------------

/** Y da linha de caminhada do térreo (áreas comum e de serviço compartilham). */
export const GROUND_WALK_Y = SERVICE_WALK_Y;

/** Escada do quarto privado (null para salas do térreo — elas não precisam). */
export function stairwayFor(roomId: RoomId): Stairway | null {
  const def = getRoomDefinition(roomId);
  if (!def || def.kind !== "private") return null;
  const centerX = def.bounds.x + def.bounds.width / 2;
  const topX = centerX + STAIR_TOP_OFFSET_FROM_CENTER;
  return {
    top: { x: topX, y: floorWalkY(def.bounds) },
    bottom: { x: topX + STAIR_RUN, y: GROUND_WALK_Y }
  };
}

export const roomDefinitions: RoomDefinition[] = [
  privateRoom("room-1", "Quarto 1", 20, 380, true, 0),
  privateRoom("room-2", "Quarto 2", 415, 380, true, 0),
  privateRoom("room-3", "Quarto 3", 810, 380, false, 450),
  privateRoom("room-4", "Quarto 4", 1205, 395, false, 900),
  {
    id: "common-area",
    label: "Área Comum",
    kind: "common",
    unlockedByDefault: true,
    unlockCost: 0,
    furnitureSlots: commonAreaSlots,
    navigationPoints: commonAreaNavPoints,
    bounds: COMMON_BOUNDS
  },
  {
    id: "service-area",
    label: "Área de Serviço",
    kind: "service",
    unlockedByDefault: true,
    unlockCost: 0,
    furnitureSlots: serviceAreaSlots,
    navigationPoints: serviceAreaNavPoints,
    bounds: SERVICE_BOUNDS
  }
];

/** Nível de reputação exigido para desbloquear cada sala (GRD §68: L2 → room 3, L3 → room 4). */
export const roomUnlockLevelRequirement: Partial<Record<RoomId, number>> = {
  "room-3": 2,
  "room-4": 3
};

export function getRoomDefinition(id: RoomId): RoomDefinition {
  return roomDefinitions.find(r => r.id === id) as RoomDefinition;
}
