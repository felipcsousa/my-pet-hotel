// CatDecision: scoreActions PURA (TDD §16-25) — avalia ações, nunca executa.
// Availability = 0 se não há mobília da categoria livre na sala atual (TDD §18-22).

import type {
  CatActionType,
  CatState,
  FurnitureInstance,
  PersonalityDefinition
} from "../types/game";
import { balance } from "../data/balance";
import { getFurnitureDefinition } from "../data/furniture";
import { range, type Rng } from "./rng";

/** Instâncias de móveis livres e utilizáveis por categoria, na sala atual. */
export interface ActionCandidates {
  food: FurnitureInstance[];
  bed: FurnitureInstance[];
  toy: FurnitureInstance[];
  hideout: FurnitureInstance[];
  scratcher: FurnitureInstance[];
}

export interface ActionContext {
  personality: PersonalityDefinition;
  candidates: ActionCandidates;
  /** Gato está fora do quarto dele (visita em andamento). */
  isAwayFromHome: boolean;
  /** Pode escolher visitar a área comum (tem quarto e não está nela). */
  canVisitCommonArea: boolean;
  rng: Rng;
}

export interface ScoredAction {
  action: CatActionType;
  score: number;
  /** Instância de móvel escolhida para a ação (null para idle/wander/visita). */
  targetId: string | null;
}

export function scoreActions(cat: CatState, ctx: ActionContext): ScoredAction[] {
  const p = ctx.personality;
  const bonus = (action: string): number =>
    balance.aiScores.personalityBonus[cat.personalityId]?.[action] ?? 0;
  const results: ScoredAction[] = [];

  const foodTarget = pickTarget(cat, ctx.candidates.food);
  results.push(finalize(cat, "eat", cat.hunger * p.eatMultiplier * (foodTarget ? 1 : 0), foodTarget, ctx));

  const bedTarget = pickTarget(cat, ctx.candidates.bed);
  results.push(finalize(
    cat,
    "sleep",
    ((100 - cat.energy) * p.sleepMultiplier + bonus("sleep")) * (bedTarget ? 1 : 0),
    bedTarget,
    ctx
  ));

  const toyTarget = pickTarget(cat, ctx.candidates.toy);
  results.push(finalize(
    cat,
    "play",
    ((100 - cat.fun) * p.playMultiplier + bonus("play")) * (toyTarget ? 1 : 0),
    toyTarget,
    ctx
  ));

  const scratcherTarget = pickTarget(cat, ctx.candidates.scratcher);
  results.push(finalize(
    cat,
    "scratch",
    (100 - cat.fun) * p.playMultiplier * balance.aiScores.scratchScale * (scratcherTarget ? 1 : 0),
    scratcherTarget,
    ctx
  ));

  const hideoutTarget = pickTarget(cat, ctx.candidates.hideout);
  results.push(finalize(cat, "hide", cat.stress * p.hideMultiplier * (hideoutTarget ? 1 : 0), hideoutTarget, ctx));

  let visitScore = 0;
  if (ctx.canVisitCommonArea && !ctx.isAwayFromHome) {
    // Stress desencoraja a visita PROPORCIONAL À SENSIBILIDADE do gato (shy sofre
    // mais); o multiplicador entra ao QUADRADO para sociável vs lazy diferirem.
    const stressGate = Math.max(0, 1 - (cat.stress * p.stressSensitivity) / 160);
    visitScore =
      balance.aiScores.commonAreaBase *
      Math.pow(p.commonAreaMultiplier, balance.aiScores.commonAreaExponent) *
      stressGate;
    visitScore += bonus("visit");
  }
  results.push(finalize(cat, "visit-common-area", visitScore, null, ctx));

  results.push(finalize(cat, "wander", balance.aiScores.wanderBase + bonus("wander"), null, ctx));
  results.push(finalize(cat, "idle", balance.aiScores.idleBase + bonus("idle"), null, ctx));

  return results;
}

/** Escolhe a ação de maior score. */
export function chooseAction(scored: ScoredAction[]): ScoredAction {
  let best = scored[0];
  for (const s of scored) {
    if (s.score > best.score) best = s;
  }
  return best;
}

/** Duração da fase "interacting" por tipo de ação (TDD: interactionDurationSeconds). */
export function interactionDurationFor(action: CatActionType): number {
  switch (action) {
    case "eat":
      return balance.interactionDurationSeconds.eat;
    case "sleep":
      return balance.interactionDurationSeconds.sleep;
    case "play":
      return balance.interactionDurationSeconds.play;
    case "hide":
      return balance.interactionDurationSeconds.hide;
    case "scratch":
      return balance.interactionDurationSeconds.scratch;
    default:
      return balance.idleDurationSeconds;
  }
}

/**
 * Curious prefere instâncias cuja definição ele nunca usou (novidade);
 * os demais usam a primeira disponível.
 */
function pickTarget(cat: CatState, candidates: FurnitureInstance[]): FurnitureInstance | null {
  if (candidates.length === 0) return null;
  if (cat.personalityId === "curious") {
    const novel = candidates.find(f => !cat.usedFurnitureIds.includes(f.definitionId));
    if (novel) return novel;
  }
  return candidates[0];
}

/** Aplica bônus de novidade, apelo do móvel, cooldown de repetição e jitter (TDD §23-24). */
function finalize(
  cat: CatState,
  action: CatActionType,
  baseScore: number,
  target: FurnitureInstance | null,
  ctx: ActionContext
): ScoredAction {
  let score = baseScore;
  if (target !== null) {
    if (
      cat.personalityId === "curious" &&
      !cat.usedFurnitureIds.includes(target.definitionId)
    ) {
      score += balance.aiScores.curiosityNoveltyBonus;
    }
    // móveis melhores ATRAEM mais a escolha (não só dão mais efeito)
    const appeal = getFurnitureDefinition(target.definitionId)?.appeal ?? 1;
    score *= appeal;
  }
  if (cat.lastAction === action) {
    score *= balance.repeatActionMultiplier;
  }
  score *= range(ctx.rng, balance.decisionJitter.min, balance.decisionJitter.max);
  return { action, score, targetId: target ? target.id : null };
}
