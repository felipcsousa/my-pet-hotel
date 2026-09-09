import { describe, expect, it } from "vitest";
import { chooseAction, scoreActions, type ActionCandidates, type ActionContext } from "../src/simulation/CatDecision";
import { getPersonality } from "../src/data/personalities";
import { balance } from "../src/data/balance";
import type { CatState, FurnitureInstance, PersonalityId } from "../src/types/game";

// RNG fixo: jitter = 0.9 + 0.5 × 0.2 = 1.0 → scores determinísticos.
const rng = () => 0.5;

function makeCat(personalityId: PersonalityId, overrides: Partial<CatState> = {}): CatState {
  const base: CatState = {
    id: "cat-test",
    name: "Mochi",
    visualId: "gray",
    personalityId,
    hunger: 0,
    energy: 100,
    fun: 100,
    stress: 0,
    satisfaction: 70,
    homeRoomId: "room-1",
    currentRoomId: "room-1",
    movement: null,
    currentAction: "idle",
    actionPhase: "deciding",
    actionTargetId: null,
    navPointId: null,
    actionTimeRemaining: 0,
    lastAction: null,
    stayDaysRemaining: 2,
    stayDaysTotal: 2,
    basePaymentPerDay: 100,
    usedFurnitureIds: [],
    request: null
  };
  return Object.assign(base, overrides);
}

function instance(id: string, definitionId: string): FurnitureInstance {
  return { id, definitionId, slotId: "floor-d" };
}

function ctx(personalityId: PersonalityId, candidates: Partial<ActionCandidates> = {}): ActionContext {
  return {
    personality: getPersonality(personalityId),
    candidates: {
      food: candidates.food ?? [],
      bed: candidates.bed ?? [],
      toy: candidates.toy ?? [],
      hideout: candidates.hideout ?? [],
      scratcher: candidates.scratcher ?? []
    },
    isAwayFromHome: false,
    canVisitCommonArea: true,
    rng
  };
}

describe("CatDecision — scoreActions", () => {
  it("gato faminto (hunger 100) escolhe eat", () => {
    const cat = makeCat("lazy", { hunger: 100 });
    const choice = chooseAction(scoreActions(cat, ctx("lazy", { food: [instance("f1", "bowl-simple")] })));
    expect(choice.action).toBe("eat");
    expect(choice.targetId).toBe("f1");
  });

  it("gato cansado (energy 5) escolhe sleep", () => {
    const cat = makeCat("lazy", { energy: 5, hunger: 20 });
    const choice = chooseAction(scoreActions(cat, ctx("lazy", { bed: [instance("f2", "bed-basic")] })));
    expect(choice.action).toBe("sleep");
  });

  it("playful pontua play mais alto que lazy no mesmo estado", () => {
    const candidates = { toy: [instance("f3", "toy-ball")] };
    const playfulScore = scoreActions(makeCat("playful", { fun: 0 }), ctx("playful", candidates))
      .find(s => s.action === "play")!.score;
    const lazyScore = scoreActions(makeCat("lazy", { fun: 0 }), ctx("lazy", candidates))
      .find(s => s.action === "play")!.score;
    expect(playfulScore).toBeGreaterThan(lazyScore);
  });

  it("shy sob stress escolhe hide", () => {
    const cat = makeCat("shy", { stress: 80 });
    const choice = chooseAction(scoreActions(cat, ctx("shy", { hideout: [instance("f4", "hideout-box")] })));
    expect(choice.action).toBe("hide");
  });

  it("sem mobília disponível os scores das ações de objeto são 0", () => {
    const scored = scoreActions(makeCat("lazy", { hunger: 100, energy: 0, fun: 0, stress: 100 }), ctx("lazy"));
    const byAction = new Map(scored.map(s => [s.action, s.score]));
    expect(byAction.get("eat")).toBe(0);
    expect(byAction.get("sleep")).toBe(0);
    expect(byAction.get("play")).toBe(0);
    expect(byAction.get("hide")).toBe(0);
    expect(byAction.get("scratch")).toBe(0);
    // Baselines garantem que o gato nunca fica travado (lazy pode escolher
    // idle — bônus de personalidade — mas wander continua candidata).
    const fallback = chooseAction(scored).action;
    expect(["wander", "idle"]).toContain(fallback);
    expect(byAction.get("wander")).toBeGreaterThan(0);
  });

  it("curiosidade dá bônus a móvel nunca usado", () => {
    const novelCat = makeCat("curious", { hunger: 100 });
    const usedCat = makeCat("curious", { hunger: 100, usedFurnitureIds: ["bowl-simple"] });
    const candidates = { food: [instance("f1", "bowl-simple")] };
    const novelScore = scoreActions(novelCat, ctx("curious", candidates)).find(s => s.action === "eat")!.score;
    const usedScore = scoreActions(usedCat, ctx("curious", candidates)).find(s => s.action === "eat")!.score;
    expect(novelScore).toBeCloseTo(100 + balance.aiScores.curiosityNoveltyBonus, 5);
    expect(usedScore).toBeCloseTo(100, 5);
  });

  it("curious prefere alvo novo quando há duas tigelas", () => {
    const cat = makeCat("curious", { hunger: 50, usedFurnitureIds: ["bowl-simple"] });
    const candidates = { food: [instance("f1", "bowl-simple"), instance("f2", "bowl-premium")] };
    const eat = scoreActions(cat, ctx("curious", candidates)).find(s => s.action === "eat")!;
    expect(eat.targetId).toBe("f2");
  });

  it("repetir a última ação aplica multiplicador 0.6", () => {
    const fresh = makeCat("lazy", { hunger: 100 });
    const repeated = makeCat("lazy", { hunger: 100, lastAction: "eat" });
    const candidates = { food: [instance("f1", "bowl-simple")] };
    const freshScore = scoreActions(fresh, ctx("lazy", candidates)).find(s => s.action === "eat")!.score;
    const repeatedScore = scoreActions(repeated, ctx("lazy", candidates)).find(s => s.action === "eat")!.score;
    expect(repeatedScore).toBeCloseTo(freshScore * 0.6, 5);
  });

  it("sem tigela carregada, eat fica indisponível (availability 0)", () => {
    // O filtro de tigela vazia acontece no GameSimulation; aqui validamos que
    // candidates vazio zera o score (mesma rota usada pelo sim).
    const cat = makeCat("lazy", { hunger: 100 });
    const eat = scoreActions(cat, ctx("lazy", { food: [] })).find(s => s.action === "eat")!;
    expect(eat.score).toBe(0);
  });

  it("visit-common-area usa o multiplicador de personalidade", () => {
    const social = scoreActions(makeCat("social"), ctx("social")).find(s => s.action === "visit-common-area")!;
    const independent = scoreActions(makeCat("independent"), ctx("independent")).find(
      s => s.action === "visit-common-area"
    )!;
    expect(social.score).toBeGreaterThan(independent.score);
  });

  it("gato longe de casa não visita a área comum de novo", () => {
    const cat = makeCat("social");
    const context = ctx("social");
    context.isAwayFromHome = true;
    const visit = scoreActions(cat, context).find(s => s.action === "visit-common-area")!;
    expect(visit.score).toBe(0);
  });
});
