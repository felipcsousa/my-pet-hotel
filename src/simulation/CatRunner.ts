// CatRunner — FSM dos gatos (TDD §25-29): deciding → traveling → interacting → done.
// Extraído de GameSimulation (que fica orquestrador): recebe as dependências por
// parâmetro e NUNCA toca em dinheiro, reputação ou relógio.
// Foundation v0.2: deslocamento é um ESTADO salável (CatMovementState). O gato
// sai de currentRoomId, viaja pela rota da Navigation e SÓ NA CHEGADA troca de
// sala — efeitos ambientais usam sempre a sala física (currentRoomId).

import type {
  CatState,
  FurnitureCategory,
  FurnitureInstance,
  RoomInstanceId,
  RoomInstanceState,
  RoomTypeDefinition
} from "../types/game";
import { balance } from "../data/balance";
import { getFurnitureDefinition } from "../data/furniture";
import { getPersonality } from "../data/personalities";
import { findRoomType, getRoomType } from "../data/roomTypes";
import { applyInteractionEffect } from "./Cat";
import {
  chooseAction,
  interactionDurationFor,
  scoreActions,
  type ActionContext,
  type ScoredAction
} from "./CatDecision";
import { chooseCommonRoomForCat, type CommonRoomCandidate } from "./CommonRoomChoice";
import type { Hotel } from "./Hotel";
import { DOOR_ID, planRoute } from "./Navigation";
import { computeRoomAttributes } from "./Room";
import { getSlot, slotInteractionPointLocal } from "./Room";
import { clamp, mulberry32, pick, type Rng } from "./rng";

/** Nav points possíveis para a ação wander (ids fixos de data/roomTypes.ts). */
const WANDER_POINT_IDS = ["idle-1", "idle-2"] as const;

/** Necessidade em nível crítico (balance.critical*): fome alta OU energia baixa. */
export function hasCriticalNeed(cat: CatState): boolean {
  return cat.hunger >= balance.criticalHunger || cat.energy <= balance.criticalEnergy;
}

/** Instâncias utilizáveis da categoria na sala: categoria certa, tigela carregada e livre. */
function usableFurniture(
  room: RoomInstanceState,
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

function roomKindOf(
  hotel: Hotel,
  roomId: RoomInstanceId | null | undefined
): "private" | "common" | "service" | null {
  const room = roomId ? hotel.getRoom(roomId) : undefined;
  return room ? (findRoomType(room.typeId)?.kind ?? null) : null;
}

export interface CatRunnerDeps {
  hotel: Hotel;
  rng: Rng;
  /** Uso de móvel concluído — a simulação contabiliza em furnitureUsage. */
  onFurnitureUsed: (definitionId: string) => void;
  /**
   * Gatos FISICAMENTE presentes numa sala (currentRoomId) — alimenta a
   * ocupação na escolha da área comum (CommonRoomChoice). Vem da simulação
   * porque a lista de gatos mora lá (CatRunner não a conhece).
   */
  countCatsInRoom: (roomId: RoomInstanceId) => number;
}

export class CatRunner {
  private readonly hotel: Hotel;
  private readonly rng: Rng;
  private readonly onFurnitureUsed: (definitionId: string) => void;
  private readonly countCatsInRoom: (roomId: RoomInstanceId) => number;
  /** Timers de decisão por gato (runtime; não são salvos — gatos re-decidem ao carregar). */
  private decisionTimers = new Map<string, number>();

  constructor(deps: CatRunnerDeps) {
    this.hotel = deps.hotel;
    this.rng = deps.rng;
    this.onFurnitureUsed = deps.onFurnitureUsed;
    this.countCatsInRoom = deps.countCatsInRoom;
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
      // Alvo removido (móvel vendido/demolido) invalida a ação atual (TDD §25).
      if (cat.actionTargetId && !this.hotel.findFurniture(cat.actionTargetId)) {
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
        if (cat.movement) {
          cat.movement.progress = clamp(
            1 - cat.actionTimeRemaining / cat.movement.durationSeconds,
            0,
            1
          );
        }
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
    cat.movement = null;
    cat.actionPhase = "deciding";
    cat.actionTimeRemaining = 0;
    this.decisionTimers.set(cat.id, 0);
  }

  /** Necessidade crítica interrompe a ação atual se houver solução alcançável. */
  private shouldInterrupt(cat: CatState): boolean {
    if (!hasCriticalNeed(cat)) return false;
    const room = this.hotel.getRoom(cat.currentRoomId);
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

    // Gato fora do quarto (visita interrompida, save no meio da visita): volta
    // pela rota real (escada → térreo → quarto).
    const home = this.homeOf(cat);
    if (home && cat.currentRoomId !== home.id) {
      this.startTravel(cat, {
        toRoomId: home.id,
        action: "wander",
        navPointId: DOOR_ID,
        targetLocal: undefined
      });
      return;
    }

    const choice = chooseAction(scoreActions(cat, this.buildActionContext(cat)));

    switch (choice.action) {
      case "idle": {
        this.fallbackIdle(cat);
        return;
      }
      case "wander": {
        const pointId = pick(this.rng, WANDER_POINT_IDS);
        const room = this.currentRoom(cat);
        const point =
          room?.type.navigationPoints.find(p => p.id === pointId) ?? this.roomCenterLocal(room);
        cat.currentAction = "wander";
        cat.actionTargetId = null;
        cat.navPointId = pointId;
        // Passeia DENTRO da sala: movement com origem = destino (porta → ponto),
        // para a view animar exatamente como uma viagem.
        this.startTravel(cat, {
          toRoomId: cat.currentRoomId,
          action: "wander",
          navPointId: pointId,
          targetLocal: point
        });
        return;
      }
      case "visit-common-area": {
        // REGRA ÚNICA de escolha (CommonRoomChoice): personalidade + atributos
        // + ocupação + capacidade. Um Lounge novo e bem equipado compete de
        // igual com o Lounge inicial — nada de "primeira sala comum".
        const candidates: CommonRoomCandidate[] = [];
        for (const room of this.hotel.rooms) {
          if (!room.unlocked) continue;
          const type = findRoomType(room.typeId);
          if (type?.kind !== "common") continue;
          candidates.push({
            id: room.id,
            capacity: type.capacity,
            occupantCount: this.countCatsInRoom(room.id),
            attributes: computeRoomAttributes(room)
          });
        }
        const target = chooseCommonRoomForCat(cat.personalityId, candidates, this.rng);
        if (target === null) {
          this.fallbackIdle(cat);
          return;
        }
        // currentRoomId NÃO muda na partida (invariante do movimento): só na
        // chegada. A view anima desde o primeiro frame pela rota de movement.
        this.startTravel(cat, {
          toRoomId: target,
          action: "visit-common-area",
          navPointId: DOOR_ID,
          targetLocal: undefined
        });
        return;
      }
      default: {
        const found = choice.targetId ? this.hotel.findFurniture(choice.targetId) : null;
        if (!found) {
          // Alvo desapareceu entre score e execução — fallback idle.
          this.fallbackIdle(cat);
          return;
        }
        // Reserva do ponto de interação impede dois gatos no mesmo objeto (TDD §29).
        this.hotel.reserve(found.instance.id, cat.id);
        const type = getRoomType(found.room.typeId);
        const slot = getSlot(type, found.instance.slotId);
        const point = slot ? slotInteractionPointLocal(type, slot) : this.roomCenterLocalOf(type);
        cat.currentAction = choice.action;
        cat.actionTargetId = found.instance.id;
        cat.navPointId = null; // alvo é móvel: a view usa actionTargetId
        this.startMovement(cat, found.room.id, point);
        return;
      }
    }
  }

  /**
   * Inicia uma viagem "semântica" (com nav point/alvo): planeja a rota pela
   * Navigation e preenche movement + fase traveling. currentRoomId é intocado.
   */
  private startTravel(
    cat: CatState,
    opts: {
      toRoomId: RoomInstanceId;
      action: CatState["currentAction"];
      navPointId: string | null;
      targetLocal?: { x: number; y: number };
    }
  ): void {
    cat.currentAction = opts.action;
    cat.actionTargetId = null;
    cat.navPointId = opts.navPointId;
    cat.actionPhase = "traveling";
    this.startMovement(cat, opts.toRoomId, opts.targetLocal);
  }

  /** Planeja a rota e agenda movement; NUNCA toca em currentRoomId (invariante). */
  private startMovement(
    cat: CatState,
    toRoomId: RoomInstanceId,
    targetLocal?: { x: number; y: number }
  ): void {
    const route = planRoute(this.hotel.layoutState, cat.currentRoomId, toRoomId, targetLocal);
    cat.movement = {
      fromRoomId: cat.currentRoomId,
      toRoomId,
      route: route.nodes,
      progress: 0,
      durationSeconds: route.estimatedDuration
    };
    cat.actionPhase = "traveling";
    cat.actionTimeRemaining = route.estimatedDuration;
  }

  private arriveAtTarget(cat: CatState): void {
    // INVARIANTE: currentRoomId só muda AQUI (viagem concluída).
    if (cat.movement) {
      cat.currentRoomId = cat.movement.toRoomId;
      cat.movement = null;
    }
    switch (cat.currentAction) {
      case "visit-common-area": {
        cat.actionPhase = "interacting";
        cat.actionTimeRemaining = balance.visitDurationSeconds;
        return;
      }
      case "eat":
      case "sleep":
      case "play":
      case "hide":
      case "scratch": {
        const found = cat.actionTargetId ? this.hotel.findFurniture(cat.actionTargetId) : null;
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
    const found = this.hotel.findFurniture(cat.actionTargetId);
    if (!found) return;
    const def = getFurnitureDefinition(found.instance.definitionId);
    if (def?.interactionEffect) {
      applyInteractionEffect(cat, def.interactionEffect, dt);
    }
  }

  private completeAction(cat: CatState): void {
    if (cat.actionTargetId) {
      this.hotel.release(cat.actionTargetId);
      const found = this.hotel.findFurniture(cat.actionTargetId);
      if (found) {
        const definitionId = found.instance.definitionId;
        this.onFurnitureUsed(definitionId);
        if (!cat.usedFurnitureIds.includes(definitionId)) {
          cat.usedFurnitureIds.push(definitionId);
        }
      }
    }
    // Regra ÚNICA para gato fora de casa (visita, refeição na cozinha): a
    // próxima decisão cai no ramo "fora do quarto", que faz a viagem de volta
    // pela rota real (escada → térreo → quarto) com duração honesta.
    cat.lastAction = cat.currentAction;
    cat.currentAction = "idle";
    cat.actionTargetId = null;
    cat.navPointId = null;
    cat.movement = null;
    cat.actionPhase = "deciding";
    cat.actionTimeRemaining = 0;
    this.decisionTimers.set(cat.id, balance.decisionIntervalSeconds);
  }

  private buildActionContext(cat: CatState, rng: Rng = this.rng): ActionContext {
    const room = this.hotel.getRoom(cat.currentRoomId);
    const byCategory = (category: FurnitureCategory): FurnitureInstance[] =>
      room ? usableFurniture(room, category, this.hotel) : [];
    // Sem tigela na sala atual, o gato enxerga a cozinha do hotel (Área de
    // Serviço): comer continua viável — a sala cumpre sua função no layout.
    const food = byCategory("food");
    const home = this.homeOf(cat);
    const travelingToCommon =
      cat.movement !== null && roomKindOf(this.hotel, cat.movement.toRoomId) === "common";
    return {
      personality: getPersonality(cat.personalityId),
      candidates: {
        food: food.length > 0 ? food : usableFoodAnywhere(this.hotel),
        bed: byCategory("bed"),
        toy: byCategory("toy"),
        hideout: byCategory("hideout"),
        scratcher: byCategory("scratcher")
      },
      // Efeitos ambientais olham a sala FÍSICA (currentRoomId), nunca o destino.
      isAwayFromHome: home !== null && cat.currentRoomId !== home.id,
      canVisitCommonArea:
        home !== null &&
        roomKindOf(this.hotel, cat.currentRoomId) !== "common" &&
        !travelingToCommon,
      rng
    };
  }

  private fallbackIdle(cat: CatState): void {
    cat.currentAction = "idle";
    cat.actionTargetId = null;
    cat.navPointId = null;
    cat.movement = null;
    cat.actionPhase = "interacting";
    cat.actionTimeRemaining = balance.idleDurationSeconds;
  }

  private currentRoom(cat: CatState): { type: RoomTypeDefinition } | null {
    const instance = this.hotel.getRoom(cat.currentRoomId);
    const type = instance ? findRoomType(instance.typeId) : undefined;
    return type ? { type } : null;
  }

  /** Casa do gato pelo contrato (homeRoomId); null se a referência estiver inválida. */
  private homeOf(cat: CatState): RoomInstanceState | null {
    return this.hotel.getRoom(cat.homeRoomId) ?? null;
  }

  /** Centro da sala atual em LOCAL (fallback quando um nav point sumiu). */
  private roomCenterLocal(room: { type: RoomTypeDefinition } | null): { x: number; y: number } {
    const type = room?.type ?? getRoomType("common-area");
    return this.roomCenterLocalOf(type);
  }

  private roomCenterLocalOf(type: RoomTypeDefinition): { x: number; y: number } {
    return { x: type.footprint.width / 2, y: type.footprint.height / 2 };
  }
}
