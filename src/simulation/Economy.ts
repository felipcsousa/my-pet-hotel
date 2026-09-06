// Economia: funções puras (TDD §54, GRD §36, §62-63, §66-67). Fácil de testar.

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
