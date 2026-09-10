// Economia: funções puras (TDD §54, GRD §36, §62-63, §66-67). Fácil de testar.

import type { PersonalityId } from "../types/game";
import { balance } from "../data/balance";

export type Stars = 1 | 2 | 3 | 4 | 5;

/** 90+ → 5★, 75+ → 4★, 60+ → 3★, 40+ → 2★, senão 1★ (GRD §36). */
export function calculateRating(satisfaction: number): Stars {
  if (satisfaction >= 90) return 5;
  if (satisfaction >= 75) return 4;
  if (satisfaction >= 60) return 3;
  if (satisfaction >= 40) return 2;
  return 1;
}

/** Revenue = basePaymentPerDay × stayDays × satisfactionModifier (GRD §62-63). */
export function calculateRevenue(
  basePaymentPerDay: number,
  stayDays: number,
  stars: Stars
): number {
  const modifier = balance.satisfactionModifier[stars] ?? 1;
  return Math.round(basePaymentPerDay * stayDays * modifier);
}

/** Ganho de reputação por estrela; nunca há perda no MVP (GRD §67). */
export function calculateReputationGain(stars: Stars): number {
  return balance.reputationGain[stars] ?? 0;
}

/** Level 1 = 0, Level 2 = 100, Level 3 = 250 (GRD §66). */
export function reputationLevelFor(reputation: number): 1 | 2 | 3 {
  if (reputation >= balance.reputationLevel3) return 3;
  if (reputation >= balance.reputationLevel2) return 2;
  return 1;
}

// =============================================================================
// Precificação de ofertas — data-driven, determinística, legível no card
// =============================================================================

/**
 * Pagamento/dia do contrato: base × fator de estadia + prêmio de exigência da
 * personalidade, em degraus de $5 (balance.offerPricing). Sem RNG: o card
 * exibe exatamente os sinais que formam o preço (estadia, perfil, bônus do
 * pedido) — o jogador consegue COMPARAR contratos e recusar os ruins.
 */
export function quoteOfferPayment(stayDays: number, personalityId: PersonalityId): number {
  const p = balance.offerPricing;
  const raw =
    balance.baseStayValuePerDay * (p.stayFactor[stayDays] ?? 1) +
    (p.personalityPremium[personalityId] ?? 0);
  return Math.round(raw / p.roundTo) * p.roundTo;
}

// =============================================================================
// Economia de recarga de tigela — UMA regra para jogador E Caretaker
// =============================================================================

/**
 * De onde vem a comida de uma recarga: Meal do inventário quando existe;
 * senão dinheiro (balance.refillCost); senão impossível.
 *
 * O Caretaker USA a mesma regra do jogador (auditoria de economia §8): ele
 * automatiza ATENÇÃO — nunca fabrica Meal nem dinheiro. Sem inventário,
 * a recarga automatizada custa os mesmos $10 que a manual.
 */
export type FoodRefillPlan =
  | { source: "meal" }
  | { source: "cash"; cost: number }
  | { source: "unaffordable" };

export function resolveFoodRefillPlan(mealsInInventory: number, money: number): FoodRefillPlan {
  if (mealsInInventory > 0) return { source: "meal" };
  if (money >= balance.refillCost) return { source: "cash", cost: balance.refillCost };
  return { source: "unaffordable" };
}
