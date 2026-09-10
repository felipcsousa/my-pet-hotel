// CommonRoomChoice — REGRA ÚNICA de escolha da área comum de uma visita
// ("visit-common-area"). Pura e deterministicamente testável: personalidade,
// atributos da sala, ocupação atual e capacidade entram no score; o RNG só
// dá a pequena variação anti-robótica (mesma técnica de CatDecision).
// Nada de ids hard-coded: qualquer Lounge construído compete de igual para
// igual com o Lounge inicial.

import type { PersonalityId, RoomInstanceId } from "../types/game";
import { getPersonality } from "../data/personalities";
import { balance } from "../data/balance";
import type { RoomAttributes } from "./Room";
import { computePersonalityFit } from "./Room";
import { range, type Rng } from "./rng";

/** Sala comum candidata a receber uma visita (recorte mínimo para a regra). */
export interface CommonRoomCandidate {
  id: RoomInstanceId;
  /** Capacity do TIPO da sala — sala cheia não atrai visita. */
  capacity: number;
  /** Quantos gatos estão FISICAMENTE presentes agora (currentRoomId). */
  occupantCount: number;
  /** Conforto/Diversão/Calma somados da mobília (computeRoomAttributes). */
  attributes: RoomAttributes;
}

/**
 * Escolhe a área comum para a visita do gato (id) — ou null quando nenhuma
 * candidata é utilizável (vazio ou todas cheias; o chamador faz fallback).
 *
 * Score = compatibilidade(personalidade ↔ atributos)
 *       − penalidade de lotação × sensibilidade à lotação
 *       × jitter leve (balance.decisionJitter).
 *
 * A sensibilidade à lotação deriva do commonAreaMultiplier da personalidade
 * (2 − multiplicador): quem pouco gosta de área comum (shy/independent,
 * multiplicador < 1) sofre MAIS com sala cheia; sociável (1.6) quase não se
 * importa. Sala cheia (occupantCount ≥ capacity, capacity > 0) é excluída.
 */
export function chooseCommonRoomForCat(
  personalityId: PersonalityId,
  candidates: readonly CommonRoomCandidate[],
  rng: Rng
): RoomInstanceId | null {
  const usable = candidates.filter(
    c => c.capacity <= 0 || c.occupantCount < c.capacity
  );
  if (usable.length === 0) return null;

  const personality = getPersonality(personalityId);
  // Ancoragem da derivação: multiplicador 1 (neutro) ⇒ sensibilidade 1.
  const crowdSensitivity = Math.max(0, 2 - personality.commonAreaMultiplier);
  const { crowdPenaltyScale } = balance.commonRoomChoice;

  let bestId: RoomInstanceId | null = null;
  let bestScore = -Infinity;
  for (const candidate of usable) {
    const fit = computePersonalityFit(personalityId, candidate.attributes);
    const occupancyRatio = candidate.capacity > 0 ? candidate.occupantCount / candidate.capacity : 0;
    const crowdPenalty = occupancyRatio * crowdPenaltyScale * crowdSensitivity;
    const score = (fit - crowdPenalty) * range(rng, balance.decisionJitter.min, balance.decisionJitter.max);
    if (score > bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }
  return bestId;
}
