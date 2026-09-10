// CommonRoomChoice — regra ÚNICA de escolha da área comum de uma visita.
// Puramente testável: personalidade, atributos da sala, ocupação e capacidade
// definem o vencedor; o RNG só dá jitter (rng = () => 0.5 → jitter neutro 1.0).

import { describe, expect, it } from "vitest";
import { chooseCommonRoomForCat, type CommonRoomCandidate } from "../src/simulation/CommonRoomChoice";
import type { PersonalityId } from "../src/types/game";

const rng = () => 0.5; // jitter neutro: 0.9 + 0.5 × 0.2 = 1.0

function candidate(
  id: string,
  overrides: Partial<CommonRoomCandidate> = {}
): CommonRoomCandidate {
  return {
    id,
    capacity: 8,
    occupantCount: 0,
    attributes: { comfort: 0, fun: 0, calm: 0 },
    ...overrides
  };
}

describe("chooseCommonRoomForCat", () => {
  it("lista vazia (ou todas cheias) → null (o chamador faz fallback idle)", () => {
    expect(chooseCommonRoomForCat("social", [], rng)).toBeNull();
    const full = [candidate("a", { occupantCount: 8 })];
    expect(chooseCommonRoomForCat("social", full, rng)).toBeNull();
  });

  it("Lounge NOVO e bem equipado atrai mais que o Lounge inicial vazio — sem id fixo", () => {
    const old = candidate("common-area-a", { attributes: { comfort: 0, fun: 0, calm: 0 } });
    const built = candidate("inst-12", {
      attributes: { comfort: 3, fun: 6, calm: 1 } // mobília de qualidade
    });
    for (const personality of ["social", "playful", "curious", "lazy", "shy", "independent"] as PersonalityId[]) {
      expect(chooseCommonRoomForCat(personality, [old, built], rng)).toBe("inst-12");
    }
  });

  it("sala cheia (occupantCount ≥ capacity) é EXCLUÍDA mesmo com atributos ótimos", () => {
    const fullButGreat = candidate("comum-cheia", {
      occupantCount: 8,
      capacity: 8,
      attributes: { comfort: 9, fun: 9, calm: 9 }
    });
    const emptyButPlain = candidate("comum-vazia");
    expect(
      chooseCommonRoomForCat("social", [fullButGreat, emptyButPlain], rng)
    ).toBe("comum-vazia");
  });

  it("lotação penaliza conforme a personalidade: shy/independent fogem; social aguenta sala cheia", () => {
    const crowded = candidate("movimentada", {
      occupantCount: 6,
      capacity: 8, // 75% — penalty 30 × sensibilidade
      attributes: { comfort: 2, fun: 8, calm: 0 } // e é a mais divertida
    });
    const quiet = candidate("tranquila", {
      attributes: { comfort: 2, fun: 2, calm: 2 }
    });
    // shy (multiplier 0.5 → sensibilidade 1.5) rejeita a sala cheia mesmo
    // divertida; social (1.6 → 0.4) prefere a sala movimentada e cheia.
    expect(chooseCommonRoomForCat("shy", [crowded, quiet], rng)).toBe("tranquila");
    expect(chooseCommonRoomForCat("independent", [crowded, quiet], rng)).toBe("tranquila");
    expect(chooseCommonRoomForCat("social", [crowded, quiet], rng)).toBe("movimentada");
  });

  it("atributos pesam via preferência da personalidade (calma atrai shy; diversão atrai playful)", () => {
    const calmRoom = candidate("calma", { attributes: { comfort: 0, fun: 0, calm: 8 } });
    const funRoom = candidate("diversao", { attributes: { comfort: 0, fun: 8, calm: 0 } });
    expect(chooseCommonRoomForCat("shy", [calmRoom, funRoom], rng)).toBe("calma");
    expect(chooseCommonRoomForCat("playful", [calmRoom, funRoom], rng)).toBe("diversao");
  });

  it("é deterministicamente testável: rng fixo → escolha estável", () => {
    const candidates = [
      candidate("a", { attributes: { comfort: 1, fun: 1, calm: 1 } }),
      candidate("b", { attributes: { comfort: 2, fun: 2, calm: 2 } })
    ];
    const first = chooseCommonRoomForCat("curious", candidates, rng);
    const second = chooseCommonRoomForCat("curious", candidates, rng);
    expect(first).toBe(second);
  });
});
