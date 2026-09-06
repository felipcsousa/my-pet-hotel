// Cat Hotel — contratos centrais do MVP.
// Este arquivo é o contrato entre simulation, views (Phaser) e UI (DOM).
// Regras: simulation é a fonte da verdade; views nunca guardam estado de jogo.

// ---------------------------------------------------------------------------
// Identificadores
// ---------------------------------------------------------------------------

export type PersonalityId =
  | "lazy"
  | "playful"
  | "shy"
  | "curious"
  | "social"
  | "independent";

/** Single source das variantes visuais — assetManifest.ts deriva os caminhos de arte daqui.
 *  VERDADE DUPLA: espelha os ids de CAT_VARIANTS em tools/generate-art.mjs (mudou um ⇒ mudar o outro). */
export const CAT_VARIANT_IDS = [
  "orange-tabby",
  "gray",
  "black",
  "white",
  "cream",
  "tuxedo",
  "calico",
  "brown-tabby"
] as const;

export type CatVisualId = (typeof CAT_VARIANT_IDS)[number];

export type CatActionType =
  | "idle"
  | "wander"
  | "eat"
  | "sleep"
  | "play"
  | "hide"
  | "scratch"
  | "visit-common-area";

/** Fase de execução da ação atual — a view usa para animar/mover. */
export type CatActionPhase = "deciding" | "traveling" | "interacting" | "done";

export type FurnitureCategory =
  | "food"
  | "bed"
  | "toy"
  | "hideout"
  | "scratcher"
  | "decor";

export type RoomId =
  | "room-1"
  | "room-2"
  | "room-3"
  | "room-4"
  | "common-area"
  | "service-area";

export type GameSpeed = 0 | 1 | 2;

// ---------------------------------------------------------------------------
// Personalidade
// ---------------------------------------------------------------------------

export interface PersonalityDefinition {
  id: PersonalityId;
  label: string;
  /** Multiplicadores de score por ação (1 = neutro). */
  eatMultiplier: number;
  sleepMultiplier: number;
  playMultiplier: number;
  hideMultiplier: number;
  commonAreaMultiplier: number;
  /** Quanto o stress deste gato reage a penalidades (>1 = mais sensível). */
  stressSensitivity: number;
}

// ---------------------------------------------------------------------------
// Gato
// ---------------------------------------------------------------------------

export interface CatState {
  id: string;
  name: string;
  visualId: CatVisualId;
  personalityId: PersonalityId;

  /** 0 = sem fome, 100 = faminto. Sobe com o tempo. */
  hunger: number;
  /** 0 = exausto, 100 = descansado. Cai com o tempo. */
  energy: number;
  /** 0 = entediado, 100 = estimulado. Cai com o tempo. */
  fun: number;
  /** 0 = tranquilo, 100 = estressado. Derivado do contexto. */
  stress: number;
  /** 0–100, começa ~70, converge lentamente para um alvo ponderado. */
  satisfaction: number;

  roomId: RoomId;

  currentAction: CatActionType;
  actionPhase: CatActionPhase;
  actionTargetId: string | null;
  /**
   * Nav point alvo da ação atual (id de navigationPoints em data/rooms.ts):
   * wander → idle-1/idle-2 do quarto atual, visita → common-exit,
   * retorno para casa → door. Null quando o alvo é um móvel (use actionTargetId).
   */
  navPointId: string | null;
  /** Segundos restantes da interação atual (fase interacting). */
  actionTimeRemaining: number;
  /** Última ação concluída — usada para o cooldown de repetição. */
  lastAction: CatActionType | null;

  /** Dias restantes de hospedagem (decrementa no fim do dia). */
  stayDaysRemaining: number;
  /** Total de dias contratados no check-in (base da receita no checkout). */
  stayDaysTotal: number;
  /** Base de pagamento diário definida no check-in. */
  basePaymentPerDay: number;
  /** Índice de "novidade" dos objetos já usados (curious). */
  usedFurnitureIds: string[];
}

// ---------------------------------------------------------------------------
// Mobília
// ---------------------------------------------------------------------------

export interface InteractionEffect {
  /** Redução de hunger por segundo ao interagir (positivo = reduz fome). */
  hungerPerSecond?: number;
  energyPerSecond?: number;
  funPerSecond?: number;
  stressPerSecond?: number;
}

export interface FurnitureDefinition {
  id: string;
  label: string;
  category: FurnitureCategory;
  price: number;
  /** Contribuições para os atributos do quarto. */
  comfort: number;
  fun: number;
  calm: number;
  interactionEffect?: InteractionEffect;
  /** Chave estável do asset em public/assets (sem extensão). */
  assetKey: string;
  /** Nível de desbloqueio de reputação (1 = disponível desde o início). */
  unlockLevel: number;
  /** "Apelo" na hora de escolher (1 = neutro): móveis melhores ATRAEM mais a
      escolha do gato (playtest Diego: qualidade não mudava decisão nenhuma). */
  appeal?: number;
}

export interface FurnitureSlot {
  id: string;
  x: number;
  y: number;
  type: "floor" | "wall";
  /** Categorias aceitas neste slot. */
  accepts: FurnitureCategory[];
}

export interface FurnitureInstance {
  id: string;
  definitionId: string;
  slotId: string;
  /** Tigelas têm "carga" de comida; 0 = vazia. */
  foodCharge?: number;
}

// ---------------------------------------------------------------------------
// Salas
// ---------------------------------------------------------------------------

export interface NavigationPoint {
  id: string;
  x: number;
  y: number;
}

export interface RoomDefinition {
  id: RoomId;
  label: string;
  kind: "private" | "common" | "service";
  unlockedByDefault: boolean;
  unlockCost: number;
  /** Slots de mobília (posições em coordenadas do mundo). */
  furnitureSlots: FurnitureSlot[];
  navigationPoints: NavigationPoint[];
  /** Área retangular da sala no mundo (dollhouse lateral). */
  bounds: { x: number; y: number; width: number; height: number };
}

export interface RoomState {
  id: RoomId;
  unlocked: boolean;
  occupantCatId: string | null;
  furniture: FurnitureInstance[];
  /** 0–100; cai com uso; baixa higiene gera stress. */
  hygiene: number;
}

// ---------------------------------------------------------------------------
// Hóspedes / ofertas
// ---------------------------------------------------------------------------

export interface CatSeed {
  name: string;
  visualId: CatVisualId;
  personalityId: PersonalityId;
}

export interface GuestOffer {
  id: string;
  cat: CatSeed;
  stayDays: number;
  basePaymentPerDay: number;
}

export interface CheckoutResult {
  catName: string;
  stars: 1 | 2 | 3 | 4 | 5;
  satisfaction: number;
  revenue: number;
  reputationGain: number;
  /** Frase pronta de review (pré-escrita, não procedural). */
  review: string;
}

// ---------------------------------------------------------------------------
// Caretaker
// ---------------------------------------------------------------------------

export type CaretakerTask =
  | { kind: "refill-food"; roomId: RoomId; furnitureInstanceId: string }
  | { kind: "clean-room"; roomId: RoomId };

export interface CaretakerState {
  hired: boolean;
  currentTask: CaretakerTask | null;
  /** Segundos restantes da tarefa atual. */
  taskTimeRemaining: number;
}

// ---------------------------------------------------------------------------
// Comandos e resultados (UI nunca muta estado diretamente)
// ---------------------------------------------------------------------------

/** Motivos de falha que a simulação emite em Result.reason (exatos — o
 * compilador garante reason ↔ mensagem em strings.ts). */
export type CommandReason =
  | "offer-not-found"
  | "not-a-private-room"
  | "room-not-found"
  | "room-locked"
  | "room-occupied"
  | "hotel-full"
  | "slot-not-found"
  | "unknown-furniture"
  | "slot-incompatible"
  | "furniture-locked"
  | "slot-occupied"
  | "not-enough-money"
  | "furniture-not-found"
  | "already-unlocked"
  | "no-unlock-needed"
  | "reputation-too-low"
  | "already-hired"
  | "not-food";

export interface Result {
  ok: boolean;
  reason?: CommandReason;
}

// ---------------------------------------------------------------------------
// Save (DTO — nunca serializar classes)
// ---------------------------------------------------------------------------

export interface SaveGameV1 {
  version: 1;
  day: number;
  normalizedDayTime: number;
  money: number;
  reputation: number;
  rooms: RoomState[];
  cats: CatState[];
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

// ---------------------------------------------------------------------------
// Eventos leves (callbacks simples; sem event bus sofisticado)
// ---------------------------------------------------------------------------

export type SimulationEvent =
  | { type: "cat-checked-in"; catId: string; roomId: RoomId }
  | { type: "cat-checked-out"; result: CheckoutResult }
  | { type: "money-changed"; money: number }
  | { type: "reputation-changed"; reputation: number }
  | { type: "day-ended"; day: number }
  | { type: "guest-offers-refreshed"; offers: GuestOffer[] }
  | { type: "room-unlocked"; roomId: RoomId }
  | { type: "furniture-placed"; roomId: RoomId; instance: FurnitureInstance }
  | { type: "mvp-completed"; stats: MvpStats };

export interface MvpStats {
  receivedGuests: number;
  averageRating: number;
  mostSatisfiedCatName: string;
  mostUsedFurniture: string;
}

export type SimulationListener = (event: SimulationEvent) => void;

// ---------------------------------------------------------------------------
// Snapshot somente-leitura para views/UI (HUD atualiza 5–10×/s)
// ---------------------------------------------------------------------------

export interface ReputationLevelInfo {
  level: 1 | 2 | 3;
  reputation: number;
  nextLevelAt: number | null;
}

// ---------------------------------------------------------------------------
// Ponte tipada app (UI DOM) ↔ cena Phaser (createGame.ts)
// ---------------------------------------------------------------------------

/** Handle retornado por createGame(): comandos do app para a cena, sem duck
 * typing nem probing — o contrato é opcional só no boot (try/catch do import). */
export interface GameViewHandle {
  /** Sala selecionada na cena (null = nenhuma). */
  setSelectedRoom(roomId: RoomId | null): void;
  /** Liga/desliga o modo construção (exibição dos slots). */
  setBuildMode(build: boolean): void;
  /** Encerra o Phaser.Game (removeCanvas também remove o <canvas>). */
  destroy(removeCanvas?: boolean): void;
}
