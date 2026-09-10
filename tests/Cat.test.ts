import { describe, expect, it } from "vitest";
import {
  applyInteractionEffect,
  computeSatisfactionTarget,
  computeStressTarget,
  createCatState,
  updateNeeds,
  updateSatisfaction,
  updateStress
} from "../src/simulation/Cat";
import { getPersonality } from "../src/data/personalities";
import { balance } from "../src/data/balance";
import type { CatState, PersonalityId } from "../src/types/game";

// RNG fixo: todas as chamadas retornam 0.5 (determinístico).
const rng = () => 0.5;

function makeCat(personalityId: PersonalityId = "lazy", overrides: Partial<CatState> = {}): CatState {
  const cat = createCatState({
    id: "cat-test",
    seed: { name: "Mochi", visualId: "gray", personalityId },
    roomId: "room-1",
    stayDays: 2,
    basePaymentPerDay: 100,
    rng
  });
  return Object.assign(cat, overrides);
}

describe("Cat — necessidades", () => {
  it("aumenta hunger com o tempo (0.25/s)", () => {
    const cat = makeCat("lazy", { hunger: 0 });
    updateNeeds(cat, 10, getPersonality("lazy"));
    expect(cat.hunger).toBeCloseTo(2.5, 5);
  });

  it("reduz energy com o tempo (0.10/s)", () => {
    const cat = makeCat("lazy", { energy: 100 });
    updateNeeds(cat, 10, getPersonality("lazy"));
    expect(cat.energy).toBeCloseTo(99, 5);
  });

  it("reduz fun com o tempo (0.18/s)", () => {
    const cat = makeCat("lazy", { fun: 50 });
    updateNeeds(cat, 10, getPersonality("lazy"));
    expect(cat.fun).toBeCloseTo(50 - balance.funDrainPerSecond * 10, 5);
  });

  it("playful perde fun 1.5× mais rápido", () => {
    const playful = makeCat("playful", { fun: 50 });
    const lazy = makeCat("lazy", { fun: 50 });
    updateNeeds(playful, 10, getPersonality("playful"));
    updateNeeds(lazy, 10, getPersonality("lazy"));
    expect(playful.fun).toBeCloseTo(50 - balance.funDrainPerSecond * balance.playfulFunDrainMultiplier * 10, 5);
    expect(playful.fun).toBeLessThan(lazy.fun);
  });

  it("clamp 0-100", () => {
    const cat = makeCat("lazy", { hunger: 99, energy: 0.5, fun: 0 });
    updateNeeds(cat, 100, getPersonality("lazy"));
    expect(cat.hunger).toBe(100);
    expect(cat.energy).toBe(0);
    expect(cat.fun).toBe(0);
  });
});

describe("Cat — interação com móveis", () => {
  it("comer reduz hunger conforme o efeito da tigela", () => {
    const cat = makeCat("lazy", { hunger: 80 });
    applyInteractionEffect(cat, { hungerPerSecond: 10 }, 5);
    expect(cat.hunger).toBeCloseTo(30, 5);
  });

  it("dormir recupera energy conforme o efeito da cama", () => {
    const cat = makeCat("lazy", { energy: 20 });
    applyInteractionEffect(cat, { energyPerSecond: 6 }, 5);
    expect(cat.energy).toBeCloseTo(50, 5);
  });

  it("brincar restaura fun e esconderijo reduz stress", () => {
    const cat = makeCat("lazy", { fun: 10, stress: 60 });
    applyInteractionEffect(cat, { funPerSecond: 8 }, 5);
    applyInteractionEffect(cat, { stressPerSecond: 8 }, 5);
    expect(cat.fun).toBeCloseTo(50, 5);
    expect(cat.stress).toBeCloseTo(20, 5);
  });
});

describe("Cat — stress derivado (TDD §13-14)", () => {
  it("fome extrema gera alvo de stress proporcional", () => {
    const cat = makeCat("shy", { hunger: 100, energy: 100, fun: 100 });
    // penalidade = (100-70)/30 × 30 = 30; shy ×1.4 → 42
    const target = computeStressTarget(cat, 100, getPersonality("shy"), 100);
    expect(target).toBeCloseTo(42, 5);
  });

  it("higiene baixa contribui para o stress", () => {
    const cat = makeCat("lazy", { hunger: 0, energy: 100, fun: 100 });
    const target = computeStressTarget(cat, 0, getPersonality("lazy"), 100);
    // (40-0)/40 × 30 = 30 de penalidade × sensibilidade 0.8 (lazy)
    expect(target).toBeCloseTo(24, 5);
  });

  it("ambiente incompatível com a personalidade adiciona penalidade", () => {
    const cat = makeCat("lazy", { hunger: 0, energy: 100, fun: 100 });
    const mismatched = computeStressTarget(cat, 100, getPersonality("lazy"), 0);
    const matched = computeStressTarget(cat, 100, getPersonality("lazy"), 100);
    expect(mismatched).toBeGreaterThan(matched);
    expect(mismatched - matched).toBeCloseTo(balance.stressEnvironmentMismatchPenalty * 0.8, 5);
  });

  it("stress converge gradualmente para o alvo", () => {
    const cat = makeCat("shy", { hunger: 100, energy: 100, fun: 100, stress: 0 });
    const target = computeStressTarget(cat, 100, getPersonality("shy"), 100);
    updateStress(cat, 1, target);
    // 1s com rate 0.5 → metade da distância
    expect(cat.stress).toBeCloseTo(target * 0.5, 5);
    for (let i = 0; i < 60; i++) updateStress(cat, 1, target);
    expect(cat.stress).toBeCloseTo(target, 1);
  });
});

describe("Cat — satisfação (TDD §15; pesos revistos na auditoria de economia)", () => {
  it("alvo pondera needs 45%, stress 25%, fit 25% e qualidade 5%", () => {
    const cat = makeCat("lazy", { hunger: 0, energy: 100, fun: 100, stress: 0 });
    const target = computeSatisfactionTarget(cat, 100, 100);
    expect(target).toBeCloseTo(100, 5);

    const worse = makeCat("lazy", { hunger: 50, energy: 50, fun: 50, stress: 50 });
    const target2 = computeSatisfactionTarget(worse, 0, 0);
    const expected = (100 - 50 + 50 + 50) / 3 * 0.45 + 50 * 0.25;
    expect(target2).toBeCloseTo(expected, 5);
  });

  it("satisfação converge devagar (rate 0.05/s)", () => {
    const cat = makeCat("lazy", { satisfaction: 70 });
    updateSatisfaction(cat, 1, 100);
    expect(cat.satisfaction).toBeCloseTo(70 + 30 * balance.satisfactionConvergenceRate, 5);
  });
});

describe("Cat — criação", () => {
  it("começa com satisfação inicial do balance e sem histórico", () => {
    const cat = makeCat("social");
    expect(cat.satisfaction).toBe(balance.satisfactionStart);
    expect(cat.usedFurnitureIds).toEqual([]);
    expect(cat.stress).toBe(0);
    expect(cat.stayDaysRemaining).toBe(2);
    expect(cat.homeRoomId).toBe("room-1");
    expect(cat.currentRoomId).toBe("room-1");
    expect(cat.movement).toBeNull();
  });
});
