// CatRunner — FSM dos gatos (TDD §25-29): deciding → traveling → interacting → done.
// Extraído de GameSimulation (que fica orquestrador): recebe as dependências por
// parâmetro e NUNCA toca em dinheiro, reputação ou relógio.

import type {
  CatState,
  FurnitureCategory,
  FurnitureInstance,
  RoomId,
  RoomState
} from "../types/game";
import { balance } from "../data/balance";
import { getFurnitureDefinition } from "../data/furniture";
import { getPersonality } from "../data/personalities";
import { getRoomDefinition } from "../data/rooms";
import { applyInteractionEffect } from "./Cat";
import {
  chooseAction,
  interactionDurationFor,
  scoreActions,
  type ActionContext,
  type ScoredAction
} from "./CatDecision";
import type { Hotel } from "./Hotel";
import { getSlot, getSlotInteractionPoint, roomCenter } from "./Room";
import { clamp, mulberry32, pick, type Rng } from "./rng";

/** Nav points possíveis para a ação wander (ids fixos de data/rooms.ts). */
const WANDER_POINT_IDS = ["idle-1", "idle-2"] as const;
/** Nav point de entrada/saída de uma sala (id fixo de data/rooms.ts). A visita
    à área comum também mira a "door" dela — pouso central, perto do tapete. */
const DOOR_ID = "door";

/** Necessidade em nível crítico (balance.critical*): fome alta OU energia baixa. */
export function hasCriticalNeed(cat: CatState): boolean {
  return cat.hunger >= balance.criticalHunger || cat.energy <= balance.criticalEnergy;
}

/** Instâncias utilizáveis da categoria na sala: categoria certa, tigela carregada e livre. */
function usableFurniture(
  room: RoomState,
  category: FurnitureCategory,
  hotel: Hotel
): FurnitureInstance[] {
  return room.furniture.filter(f => {
    const def = getFurnitureDefinition(f.definitionId);
    if (!def || def.category !== category) return false;
    if (category === "food" && (f.foodCharge ?? 0) <= 0) return false;
    return hotel.isFree(f.id);
  });
}

/** Tigelas utilizáveis em QUALQUER sala (gato desce até a cozinha se o quarto
    não tem comida — dá função à Área de Serviço e evita fome sem saída). */
function usableFoodAnywhere(hotel: Hotel): FurnitureInstance[] {
  for (const room of hotel.rooms) {
    const bowls = usableFurniture(room, "food", hotel);
    if (bowls.length > 0) return bowls;
  }
  return [];
}

/** Posição de um nav point do quarto por id (null se o id não existir nele). */
function navPoint(roomId: RoomId, pointId: string): { x: number; y: number } | null {
  const point = getRoomDefinition(roomId).navigationPoints.find(p => p.id === pointId);
  return point ? { x: point.x, y: point.y } : null;
}

export interface CatRunnerDeps {
  hotel: Hotel;
  rng: Rng;
  /** Uso de móvel concluído — a simulação contabiliza em furnitureUsage. */
  onFurnitureUsed: (definitionId: string) => void;
}

export class CatRunner {
  private readonly hotel: Hotel;
  private readonly rng: Rng;
  private readonly onFurnitureUsed: (definitionId: string) => void;
  /** Timers de decisão por gato (runtime; não são salvos — gatos re-decidem ao carregar). */
  private decisionTimers = new Map<string, number>();

  constructor(deps: CatRunnerDeps) {
    this.hotel = deps.hotel;
    this.rng = deps.rng;
    this.onFurnitureUsed = deps.onFurnitureUsed;
  }

  /** Gato recém-checado/carregado decide imediatamente. */
  resetDecisionTimer(catId: string): void {
    this.decisionTimers.set(catId, 0);
  }

  /** Checkout: o timer do gato sai da memória runtime. */
  forget(catId: string): void {
    this.decisionTimers.delete(catId);
  }

  update(cat: CatState, dt: number): void {
    if (cat.actionPhase === "traveling" || cat.actionPhase === "interacting") {
      // Alvo removido (móvel vendido) invalida a ação atual (TDD §25).
      if (cat.actionTargetId && !this.findInstance(cat.actionTargetId)) {
        this.cancelAction(cat);
      } else if (this.shouldInterrupt(cat)) {
        // Necessidade crítica reavalia imediatamente (TDD §25, balance.critical*).
        this.cancelAction(cat);
      }
    }

    switch (cat.actionPhase) {
      case "deciding": {
        const timer = (this.decisionTimers.get(cat.id) ?? 0) - dt;
        if (timer <= 0 || hasCriticalNeed(cat)) {
          this.decideNextAction(cat);
        } else {
          this.decisionTimers.set(cat.id, timer);
        }
        break;
      }
      case "traveling": {
        cat.actionTimeRemaining -= dt;
        if (cat.actionTimeRemaining <= 0) this.arriveAtTarget(cat);
        break;
      }
      case "interacting": {
        this.applyInteractionTick(cat, dt);
        cat.actionTimeRemaining -= dt;
        if (cat.actionTimeRemaining <= 0) this.completeAction(cat);
        break;
      }
      case "done": {
        this.decideNextAction(cat);
        break;
      }
    }
  }

  /** Scores de ação para o DebugPanel (TDD §75) — rng descartável: abrir o
   * painel NÃO pode consumir o rng da simulação. */
  actionScores(cat: CatState): ScoredAction[] {
    return scoreActions(cat, this.buildActionContext(cat, mulberry32(0)));
  }

  cancelAction(cat: CatState): void {
    if (cat.actionTargetId) this.hotel.release(cat.actionTargetId);
    cat.currentAction = "idle";
    cat.actionTargetId = null;
    cat.navPointId = null;
    cat.actionPhase = "deciding";
    cat.actionTimeRemaining = 0;
    this.decisionTimers.set(cat.id, 0);
  }

  /** Necessidade crítica interrompe a ação atual se houver solução alcançável. */
  private shouldInterrupt(cat: CatState): boolean {
    if (!hasCriticalNeed(cat)) return false;
    const room = this.hotel.getRoom(cat.roomId);
    if (!room) return false;
    if (cat.hunger >= balance.criticalHunger && cat.currentAction !== "eat") {
      // comida na sala OU em qualquer outra (cozinha): interrompe para ir comer
      if (usableFurniture(room, "food", this.hotel).length > 0) return true;
      if (usableFoodAnywhere(this.hotel).length > 0) return true;
    }
    if (cat.energy <= balance.criticalEnergy && cat.currentAction !== "sleep") {
      if (usableFurniture(room, "bed", this.hotel).length > 0) return true;
    }
    return false;
  }

  private decideNextAction(cat: CatState): void {
    this.decisionTimers.set(cat.id, balance.decisionIntervalSeconds);

    // Gato fora do quarto (visita interrompida, save no meio da visita): volta.
    const home = this.hotel.rooms.find(r => r.occupantCatId === cat.id) ?? null;
    if (home && cat.roomId !== home.id) {
      const fromRoom = cat.roomId;
      cat.roomId = home.id;
      cat.currentAction = "wander";
      cat.actionTargetId = null;
      cat.navPointId = DOOR_ID;
      cat.actionPhase = "traveling";
      cat.actionTimeRemaining = this.travelDurationBetweenRooms(fromRoom, home.id);
      return;
    }

    const choice = chooseAction(scoreActions(cat, this.buildActionContext(cat)));

    switch (choice.action) {
      case "idle": {
        cat.currentAction = "idle";
        cat.actionTargetId = null;
        cat.navPointId = null;
        cat.actionPhase = "interacting";
        cat.actionTimeRemaining = balance.idleDurationSeconds;
        return;
      }
      case "wander": {
        const pointId = pick(this.rng, WANDER_POINT_IDS);
        const point = navPoint(cat.roomId, pointId) ?? roomCenter(getRoomDefinition(cat.roomId));
        cat.currentAction = "wander";
        cat.actionTargetId = null;
        cat.navPointId = pointId;
        cat.actionPhase = "traveling";
        cat.actionTimeRemaining = this.travelDurationToPoint(cat.roomId, point.x, point.y);
        return;
      }
      case "visit-common-area": {
        // roomId muda na PARTIDA (não na chegada): a view sempre conhece a sala
        // de destino e monta a rota real (escada → térreo) desde o primeiro frame.
        const fromRoom = cat.roomId;
        cat.roomId = "common-area";
        cat.currentAction = "visit-common-area";
        cat.actionTargetId = null;
        cat.navPointId = DOOR_ID;
        cat.actionPhase = "traveling";
        cat.actionTimeRemaining = this.travelDurationBetweenRooms(fromRoom, "common-area");
        return;
      }
      default: {
        const found = choice.targetId ? this.findInstance(choice.targetId) : null;
        if (!found) {
          // Alvo desapareceu entre score e execução — fallback idle.
          cat.currentAction = "idle";
          cat.actionTargetId = null;
          cat.navPointId = null;
          cat.actionPhase = "interacting";
          cat.actionTimeRemaining = balance.idleDurationSeconds;
          return;
        }
        // Reserva do ponto de interação impede dois gatos no mesmo objeto (TDD §29).
        this.hotel.reserve(found.instance.id, cat.id);
        const def = getRoomDefinition(found.room.id);
        const slot = getSlot(def, found.instance.slotId);
        const point = slot ? getSlotInteractionPoint(def, slot) : roomCenter(def);
        const sameRoom = found.room.id === cat.roomId;
        const fromRoom = cat.roomId;
        if (!sameRoom) cat.roomId = found.room.id; // ex.: desce até a cozinha comer
        cat.currentAction = choice.action;
        cat.actionTargetId = found.instance.id;
        cat.navPointId = null; // alvo é móvel: a view usa actionTargetId
        cat.actionPhase = "traveling";
        cat.actionTimeRemaining = sameRoom
          ? this.travelDurationToPoint(fromRoom, point.x, point.y)
          : this.travelDurationBetweenRooms(fromRoom, found.room.id);
      }
    }
  }

  private arriveAtTarget(cat: CatState): void {
    switch (cat.currentAction) {
      case "visit-common-area": {
        // roomId já é common-area (setado na partida): só entra na interação.
        cat.actionPhase = "interacting";
        cat.actionTimeRemaining = balance.visitDurationSeconds;
        return;
      }
      case "eat":
      case "sleep":
      case "play":
      case "hide":
      case "scratch": {
        const found = cat.actionTargetId ? this.findInstance(cat.actionTargetId) : null;
        if (!found) {
          this.cancelAction(cat);
          return;
        }
        if (cat.currentAction === "eat") {
          // Tigela precisa ter carga; comer consome 1 refeição ao chegar.
          const charge = found.instance.foodCharge ?? 0;
          if (charge <= 0) {
            this.cancelAction(cat);
            return;
          }
          found.instance.foodCharge = charge - 1;
        }
        cat.actionPhase = "interacting";
        cat.actionTimeRemaining = interactionDurationFor(cat.currentAction);
        return;
      }
      default: {
        // wander e afins terminam na chegada.
        this.completeAction(cat);
      }
    }
  }

  private applyInteractionTick(cat: CatState, dt: number): void {
    if (!cat.actionTargetId) return;
    const found = this.findInstance(cat.actionTargetId);
    if (!found) return;
    const def = getFurnitureDefinition(found.instance.definitionId);
    if (def?.interactionEffect) {
      applyInteractionEffect(cat, def.interactionEffect, dt);
    }
  }

  private completeAction(cat: CatState): void {
    if (cat.actionTargetId) {
      this.hotel.release(cat.actionTargetId);
      const found = this.findInstance(cat.actionTargetId);
      if (found) {
        const definitionId = found.instance.definitionId;
        this.onFurnitureUsed(definitionId);
        if (!cat.usedFurnitureIds.includes(definitionId)) {
          cat.usedFurnitureIds.push(definitionId);
        }
      }
    }
    // A Área de Serviço é TRANSITÓRIA (cozinha): gatos sem quarto próprio voltam
    // à área comum após comer. Gatos com quarto NÃO voltam aqui — a próxima
    // decisão cai no ramo "fora do quarto" abaixo, que faz a viagem de volta
    // com duração real entre salas (a troca instantânea de sala aqui era o que
    // comprimia a viagem visual e fazia o gato "disparar" pelo mapa).
    if (cat.roomId === "service-area") {
      const home = this.hotel.rooms.find(r => r.occupantCatId === cat.id);
      if (!home) cat.roomId = "common-area";
    }
    cat.lastAction = cat.currentAction;
    cat.currentAction = "idle";
    cat.actionTargetId = null;
    cat.navPointId = null;
    cat.actionPhase = "deciding";
    cat.actionTimeRemaining = 0;
    this.decisionTimers.set(cat.id, balance.decisionIntervalSeconds);
  }

  private buildActionContext(cat: CatState, rng: Rng = this.rng): ActionContext {
    const room = this.hotel.getRoom(cat.roomId);
    const byCategory = (category: FurnitureCategory): FurnitureInstance[] =>
      room ? usableFurniture(room, category, this.hotel) : [];
    // Sem tigela na sala atual, o gato enxerga a cozinha do hotel (Área de
    // Serviço): comer continua viável — a sala cumpre sua função no layout.
    const food = byCategory("food");
    const home = this.hotel.rooms.find(r => r.occupantCatId === cat.id) ?? null;
    return {
      personality: getPersonality(cat.personalityId),
      candidates: {
        food: food.length > 0 ? food : usableFoodAnywhere(this.hotel),
        bed: byCategory("bed"),
        toy: byCategory("toy"),
        hideout: byCategory("hideout"),
        scratcher: byCategory("scratcher")
      },
      isAwayFromHome: home !== null && cat.roomId !== home.id,
      canVisitCommonArea: home !== null && cat.roomId !== "common-area",
      rng
    };
  }

  /** Sim não guarda posição de pixel (TDD §39-40); tempo de caminhada é nominal. */
  private travelDurationToPoint(roomId: RoomId, x: number, y: number): number {
    const center = roomCenter(getRoomDefinition(roomId));
    const dist = Math.hypot(center.x - x, center.y - y);
    return clamp(
      (dist / balance.travel.roomWidthReference) * balance.walkSecondsPerRoomWidth,
      balance.travel.minSecondsToPoint,
      balance.walkSecondsPerRoomWidth * balance.travel.maxSecondsScale
    );
  }

  private travelDurationBetweenRooms(a: RoomId, b: RoomId): number {
    const defA = getRoomDefinition(a);
    const defB = getRoomDefinition(b);
    const ca = roomCenter(defA);
    const cb = roomCenter(defB);
    const dist = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    // troca de andar: a rota real desce a escada (~2× a distância nominal)
    const floorChange = defA.bounds.y !== defB.bounds.y ? balance.travel.stairFactor : 1;
    return clamp(
      (dist / balance.travel.roomWidthReference) *
        balance.walkSecondsPerRoomWidth *
        floorChange,
      balance.travel.minSecondsBetweenRooms,
      balance.walkSecondsPerRoomWidth * balance.travel.maxSecondsScale * floorChange
    );
  }

  private findInstance(instanceId: string): { room: RoomState; instance: FurnitureInstance } | null {
    for (const room of this.hotel.rooms) {
      const instance = room.furniture.find(f => f.id === instanceId);
      if (instance) return { room, instance };
    }
    return null;
  }
}
