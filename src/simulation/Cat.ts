// Cat: necessidades, stress derivado e satisfação (TDD §8-15, GRD §29-35).
// Funções puras sobre CatState — personalidade é data, não subclasse (TDD §9).

import type {
  CatSeed,
  CatState,
  InteractionEffect,
  PersonalityDefinition,
  RoomInstanceId
} from "../types/game";
import { balance } from "../data/balance";
import { clamp, range, type Rng } from "./rng";

export interface CreateCatParams {
  id: string;
  seed: CatSeed;
  /** Quarto de hospedagem: vira homeRoomId E currentRoomId (gato começa em casa). */
  roomId: RoomInstanceId;
  stayDays: number;
  basePaymentPerDay: number;
  rng: Rng;
  /** Pedido opcional que vem da oferta/reserva (v0.3). */
  request?: CatState["request"];
}

export function createCatState(params: CreateCatParams): CatState {
  const { id, seed, roomId, stayDays, basePaymentPerDay, rng } = params;
  return {
    id,
    name: seed.name,
    visualId: seed.visualId,
    personalityId: seed.personalityId,
    hunger: range(rng, 15, 35),
    energy: range(rng, 75, 95),
    fun: range(rng, 55, 85),
    stress: 0,
    satisfaction: balance.satisfactionStart,
    homeRoomId: roomId,
    currentRoomId: roomId,
    movement: null,
    currentAction: "idle",
    actionPhase: "deciding",
    actionTargetId: null,
    navPointId: null,
    actionTimeRemaining: 0,
    lastAction: null,
    stayDaysRemaining: stayDays,
    stayDaysTotal: stayDays,
    basePaymentPerDay,
    usedFurnitureIds: [],
    request: params.request ?? null
  };
}

/** Necessidades por segundo (TDD §12): hunger sobe; energy e fun caem. Clamp 0-100. */
export function updateNeeds(cat: CatState, dt: number, personality: PersonalityDefinition): void {
  cat.hunger = clamp(cat.hunger + balance.hungerIncreasePerSecond * dt, 0, 100);
  cat.energy = clamp(cat.energy - balance.energyDrainPerSecond * dt, 0, 100);
  // Playful perde fun mais rápido (GRD §28.2); multiplier fica no balance.
  const playfulFactor =
    personality.id === "playful" ? balance.playfulFunDrainMultiplier : 1;
  cat.fun = clamp(cat.fun - balance.funDrainPerSecond * playfulFactor * dt, 0, 100);
}

/**
 * Stress é DERIVADO (TDD §13-14): alvo = soma de penalidades lineares
 * (cada fonte até stressPenaltyMax, proporcional à severidade) +
 * mismatch ambiente/personalidade, tudo × stressSensitivity.
 */
export function computeStressTarget(
  cat: CatState,
  roomHygiene: number,
  personality: PersonalityDefinition,
  personalityFit: number
): number {
  const t = balance.stressThresholds;
  const max = balance.stressPenaltyMax;
  let penalty = 0;

  if (cat.hunger > t.hungerAbove) {
    penalty += ((cat.hunger - t.hungerAbove) / (100 - t.hungerAbove)) * max;
  }
  if (cat.energy < t.energyBelow) {
    penalty += ((t.energyBelow - cat.energy) / t.energyBelow) * max;
  }
  if (cat.fun < t.funBelow) {
    penalty += ((t.funBelow - cat.fun) / t.funBelow) * max;
  }
  if (roomHygiene < t.hygieneBelow) {
    penalty += ((t.hygieneBelow - roomHygiene) / t.hygieneBelow) * max;
  }

  const mismatch = Math.max(0, 1 - personalityFit / 100);
  penalty += mismatch * balance.stressEnvironmentMismatchPenalty;

  return clamp(penalty * personality.stressSensitivity, 0, 100);
}

/** Convergência gradual do stress para o alvo (TDD §13). */
export function updateStress(cat: CatState, dt: number, target: number): void {
  cat.stress = clamp(
    cat.stress + (target - cat.stress) * balance.stressConvergenceRate * dt,
    0,
    100
  );
}

/**
 * Alvo de satisfação (TDD §15, GRD §35):
 * needs 50% + inverso do stress 25% + personalityFit 15% + roomQuality 10%.
 */
export function computeSatisfactionTarget(
  cat: CatState,
  personalityFit: number,
  roomQuality: number
): number {
  const w = balance.satisfactionWeights;
  const needsScore = (100 - cat.hunger + cat.energy + cat.fun) / 3;
  const stressScore = 100 - cat.stress;
  return clamp(
    needsScore * w.needs +
      stressScore * w.stress +
      personalityFit * w.personalityFit +
      roomQuality * w.roomQuality,
    0,
    100
  );
}

/** Satisfação converge DEVAGIE (rate 0.05/s). */
export function updateSatisfaction(cat: CatState, dt: number, target: number): void {
  cat.satisfaction = clamp(
    cat.satisfaction + (target - cat.satisfaction) * balance.satisfactionConvergenceRate * dt,
    0,
    100
  );
}

/**
 * Aplica o efeito do móvel em uso (TDD §35-36). Valores positivos = alívio
 * (hungerPerSecond reduz fome, stressPerSecond reduz stress etc.). Clamp 0-100.
 */
export function applyInteractionEffect(cat: CatState, effect: InteractionEffect, dt: number): void {
  if (effect.hungerPerSecond) {
    cat.hunger = clamp(cat.hunger - effect.hungerPerSecond * dt, 0, 100);
  }
  if (effect.energyPerSecond) {
    cat.energy = clamp(cat.energy + effect.energyPerSecond * dt, 0, 100);
  }
  if (effect.funPerSecond) {
    cat.fun = clamp(cat.fun + effect.funPerSecond * dt, 0, 100);
  }
  if (effect.stressPerSecond) {
    cat.stress = clamp(cat.stress - effect.stressPerSecond * dt, 0, 100);
  }
}
