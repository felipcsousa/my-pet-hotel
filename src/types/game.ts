// Cat Hotel — contratos centrais do MVP (Foundation v0.2).
// Este arquivo é o contrato entre simulation, views (Phaser) e UI (DOM).
// Regras: simulation é a fonte da verdade; views nunca guardam estado de jogo.
//
// Modelo de hotel: TIPOS de sala (data/roomTypes.ts) definem footprint, slots e
// nav points em coordenadas LOCAIS; INSTÂNCIAS (RoomInstanceState) colocam os
// tipos no grid andar×coluna. A geometria mundo↔local vive em world/hotelGeometry.ts.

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

/** Tipo de sala ("private-room", "common-area", "service-area" — data/roomTypes.ts). */
export type RoomTypeId = string;
/** Instância concreta de sala no layout ("private-room-a", "inst-7", …). */
export type RoomInstanceId = string;
/** Nó estável de rota de navegação (ver Route). */
export type RouteNodeId = string;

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

  /** Quarto de hospedagem do gato (imutável durante a estadia). */
  homeRoomId: RoomInstanceId;
  /**
   * Sala FÍSICA onde o gato está. Só muda quando uma viagem TERMINA (invariante
   * do movimento): efeitos ambientais (stress/higiene/satisfação) usam sempre
   * esta sala — nunca o destino de uma viagem em andamento.
   */
  currentRoomId: RoomInstanceId;
  /** Viagem em andamento (null = parado na sala currentRoomId). */
  movement: CatMovementState | null;

  currentAction: CatActionType;
  actionPhase: CatActionPhase;
  actionTargetId: string | null;
  /**
   * Nav point alvo da ação atual (id de navigationPoints em data/roomTypes.ts):
   * wander → idle-1/idle-2 do quarto atual, visita → door da área comum,
   * retorno para casa → door. Null quando o alvo é um móvel (use actionTargetId).
   */
  navPointId: string | null;
  /** Segundos restantes da interação/viagem atual. */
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
  /** Pedido opcional do hóspede () — bônus, nunca exigência. */
  request: CatRequest | null;
}

// ---------------------------------------------------------------------------
// Produção, recursos e pedidos (v0.3)
// ---------------------------------------------------------------------------

export type RecipeId = "meal" | "linen";
export type ResourceId = "meal" | "linen";
export type RequestTemplateId = "fresh-bedding" | "room-service" | "cozy-hideout";

/**
 * Job de produção (): progresso em SEGUNDOS-DE-JOGO, serializável —
 * nunca um timer real. Avança apenas em update(); pause/velocidade valem aqui.
 */
export interface ProductionJob {
  id: string;
  recipeId: RecipeId;
  durationGameSeconds: number;
  progressGameSeconds: number;
}

/** Pedido opcional anexado a um hóspede/oferta/reserva. */
export interface CatRequest {
  templateId: RequestTemplateId;
  fulfilled: boolean;
}

/** Hóspede futuro visível no painel de Reservas (). */
export interface FutureReservation {
  id: string;
  seed: CatSeed;
  stayDays: number;
  basePaymentPerDay: number;
  request: CatRequest | null;
  /** Dia em que a reserva vira oferta ("amanhã" = clock.day + 1). */
  etaDay: number;
}

/** Deslocamento entre salas (salvável): a view consome route para animar. */
export interface CatMovementState {
  fromRoomId: RoomInstanceId;
  toRoomId: RoomInstanceId;
  /** Nós estáveis da rota (ver Route) — resolvíveis para pontos do mundo. */
  route: RouteNodeId[];
  /** 0..1 — fração concluída da viagem (recomputada de actionTimeRemaining). */
  progress: number;
  /** Duração total da rota em segundos-sim (para recomputar no load). */
  durationSeconds: number;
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

/** Slot de mobília — coordenadas LOCAIS da sala (x 0..footprint.width). */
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
// Tipos e instâncias de sala
// ---------------------------------------------------------------------------

export interface NavigationPoint {
  id: string;
  /** Coordenadas LOCAIS da sala. */
  x: number;
  y: number;
}

/** Requisito de reputação + custo para CONSTRUIR a próxima sala. */
export interface UnlockRequirement {
  reputationLevel: number;
  cost: number;
}

/**
 * Definição ESTÁTICA de um tipo de sala (data/roomTypes.ts). Slots e nav points
 * ficam em coordenadas locais; a posição no mundo vem do placement da instância
 * via world/hotelGeometry.ts.
 */
export interface RoomTypeDefinition {
  id: RoomTypeId;
  /** "Quarto Privativo", "Lounge", "Sala de Serviço". */
  name: string;
  kind: "private" | "common" | "service";
  /** Tamanho no mundo (px). 190px = 1 coluna; alturas = banda do andar. */
  footprint: { width: number; height: number };
  /**
   * Gatos que a sala comporta. Para `private` a regra é ESTRUTURAL
   * (occupantCatId único — 1 quarto = 1 gato); para `common` é lida pela
   * escolha de sala (simulation/CommonRoomChoice.ts): sala cheia não atrai.
   * `service` usa 0 (nenhuma visita planejada a essas salas).
   */
  capacity: number;
  /** Slots de mobília em coordenadas LOCAIS. */
  furnitureSlots: FurnitureSlot[];
  /** Nav points em coordenadas LOCAIS. */
  navigationPoints: NavigationPoint[];
  /**
   * Preço de construção para tipos não-privativos. Quartos privativos NÃO têm
   * preço aqui: custo/requisito vêm da regra canônica de progressão
   * (privateRoomBuildRequirement) e dependem de quantos quartos já existem.
   */
  buildCost?: number;
  /** Nível de reputação mínimo para construir (tipos não-privativos). */
  requiredReputationLevel?: number;
  /** Conector vertical (quartos privativos): topo da escada em x local + corrida. */
  stair?: { topLocalX: number; run: number };
}

/** Sala concreta no layout — o estado salvável. */
export interface RoomInstanceState {
  id: RoomInstanceId;
  typeId: RoomTypeId;
  unlocked: boolean;
  placement: { floor: number; column: number };
  /** Nível da sala (1 — expansão futura). */
  level: number;
  /** 0–100; cai com uso; baixa higiene gera stress. */
  hygiene: number;
  occupantCatId: string | null;
  furniture: FurnitureInstance[];
  /** Fila de produção (salas produtivas — kitchen/laundry); vazia nas demais. */
  production: ProductionJob[];
}

/** Layout do hotel inteiro — grid de andares×colunas com instâncias. */
export interface HotelLayoutState {
  rooms: RoomInstanceState[];
  /** Andares jogáveis (2 no Foundation). */
  floorsUnlocked: number;
  /** Largura jogável em colunas de 190px (8 no Foundation). */
  columnsUnlocked: number;
}

// ---------------------------------------------------------------------------
// Navegação e rotas (puro, sem Phaser)
// ---------------------------------------------------------------------------

/** Ponto no mundo (px). */
export interface RoutePoint {
  x: number;
  y: number;
}

/**
 * Rota planejada pela navegação (simulation/Navigation.ts).
 * nodes[i] ↔ points[i]: ids estáveis que a view resolve de volta para o mundo
 * (mesma geometria) — "room:<instância>:<navPoint>", "stair:<instância>:top|bottom",
 * "walk:<andar>:<x>" (pouso na linha de caminhada).
 */
export interface Route {
  nodes: RouteNodeId[];
  points: RoutePoint[];
  /** Comprimento total (px). */
  totalDistance: number;
  /** Duração estimada em segundos-sim (1×). */
  estimatedDuration: number;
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
  /** Pedido opcional que vem junto do hóspede (bônus no fulfill). */
  request: CatRequest | null;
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
  | { kind: "refill-food"; roomId: RoomInstanceId; furnitureInstanceId: string }
  | { kind: "clean-room"; roomId: RoomInstanceId };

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
  | "slot-not-found"
  | "unknown-furniture"
  | "slot-incompatible"
  | "furniture-locked"
  | "slot-occupied"
  | "not-enough-money"
  | "furniture-not-found"
  | "reputation-too-low"
  | "already-hired"
  | "not-food"
  | "type-not-found"
  | "placement-invalid"
  | "placement-collision"
  | "floor-locked"
  | "mvp-room-limit"
  // v0.3 — produção, expansão e pedidos
  | "queue-full"
  | "storage-full"
  | "unknown-recipe"
  | "not-productive"
  | "production-active"
  | "floor-max"
  | "upgrade-max"
  | "no-request"
  | "request-fulfilled"
  | "request-missing-resource"
  | "request-missing-furniture";

/** União discriminada: reason é OBRIGATÓRIO quando !ok. */
export type Result = { ok: true } | { ok: false; reason: CommandReason };

// ---------------------------------------------------------------------------
// Eventos leves (callbacks simples; sem event bus sofisticado)
// ---------------------------------------------------------------------------

export type SimulationEvent =
  | { type: "cat-checked-in"; catId: string; roomId: RoomInstanceId }
  | { type: "cat-checked-out"; result: CheckoutResult }
  | { type: "money-changed"; money: number }
  | { type: "reputation-changed"; reputation: number }
  | { type: "day-ended"; day: number }
  | { type: "guest-offers-refreshed"; offers: GuestOffer[] }
  | { type: "room-built"; roomId: RoomInstanceId }
  | { type: "room-demolished"; roomId: RoomInstanceId }
  | { type: "furniture-placed"; roomId: RoomInstanceId; instance: FurnitureInstance }
  | { type: "mvp-completed"; stats: MvpStats }
  // v0.3 — produção, expansão e pedidos
  | { type: "production-started"; roomId: RoomInstanceId; job: ProductionJob }
  | { type: "production-ready"; roomId: RoomInstanceId; jobId: string }
  | { type: "production-collected"; roomId: RoomInstanceId; resourceId: ResourceId; amount: number }
  | { type: "room-upgraded"; roomId: RoomInstanceId; level: number }
  | { type: "floor-expanded"; floors: number }
  | { type: "request-fulfilled"; catId: string; templateId: RequestTemplateId };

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
  setSelectedRoom(roomId: RoomInstanceId | null): void;
  /** Liga/desliga o modo construção (exibição dos slots). */
  setBuildMode(build: boolean): void;
  /** : modo EXPAND — ghost de construção no mundo para o tipo (null sai). */
  setPlacementMode(typeId: RoomTypeId | null): void;
  /** Encerra o Phaser.Game (removeCanvas também remove o <canvas>). */
  destroy(removeCanvas?: boolean): void;
}
