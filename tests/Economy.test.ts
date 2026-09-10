import { describe, expect, it } from "vitest";
import {
  calculateRating,
  calculateRevenue,
  calculateReputationGain,
  reputationLevelFor
} from "../src/simulation/Economy";
import { pickReview } from "../src/simulation/Reviews";
import { balance } from "../src/data/balance";

describe("Economy — avaliação (GRD §36)", () => {
  it("mapeia satisfação em estrelas", () => {
    expect(calculateRating(95)).toBe(5);
    expect(calculateRating(90)).toBe(5);
    expect(calculateRating(89)).toBe(4);
    expect(calculateRating(80)).toBe(4);
    expect(calculateRating(75)).toBe(4);
    expect(calculateRating(74)).toBe(3);
    expect(calculateRating(60)).toBe(3);
    expect(calculateRating(59)).toBe(2);
    expect(calculateRating(40)).toBe(2);
    expect(calculateRating(39)).toBe(1);
    expect(calculateRating(0)).toBe(1);
  });
});

describe("Economy — receita (GRD §62-63)", () => {
  it("revenue = base × dias × modifier", () => {
    expect(calculateRevenue(100, 2, 4)).toBe(230); // 100 × 2 × 1.15
    expect(calculateRevenue(100, 3, 5)).toBe(390); // 100 × 3 × 1.3
    expect(calculateRevenue(100, 1, 3)).toBe(100);
    expect(calculateRevenue(100, 2, 2)).toBe(160);
    expect(calculateRevenue(100, 2, 1)).toBe(120);
  });

  it("usa basePaymentPerDay do hóspede", () => {
    expect(calculateRevenue(150, 3, 5)).toBe(585); // 150 × 3 × 1.3
  });
});

describe("Economy — reputação (GRD §66-67)", () => {
  it("ganho por estrela", () => {
    // Valores da auditoria de economia: arco 8-12 dias exige mais rep/estadia.
    expect(calculateReputationGain(5)).toBe(30);
    expect(calculateReputationGain(4)).toBe(18);
    expect(calculateReputationGain(3)).toBe(12);
    expect(calculateReputationGain(2)).toBe(3);
    expect(calculateReputationGain(1)).toBe(0);
  });

  it("níveis de reputação", () => {
    expect(reputationLevelFor(0)).toBe(1);
    expect(reputationLevelFor(79)).toBe(1);
    expect(reputationLevelFor(80)).toBe(2);
    expect(reputationLevelFor(179)).toBe(2);
    expect(reputationLevelFor(180)).toBe(3);
    expect(reputationLevelFor(balance.reputationMax)).toBe(3);
  });
});

describe("Reviews — frases pré-escritas", () => {
  it("retorna frase da faixa correta com o nome do gato", () => {
    const review = pickReview(5, "Mochi", () => 0.5);
    expect(review).toContain("Mochi");
    expect(review.length).toBeGreaterThan(10);
  });

  it("review ruim menciona o gato e vem da faixa 1", () => {
    const bad = pickReview(1, "Luna", () => 0);
    expect(bad).toContain("Luna");
  });
});
