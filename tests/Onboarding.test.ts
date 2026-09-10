// Onboarding — os testes dos bugs encontrados na auditoria UX (fases 1-8).
// A seleção de dicas é PURA (pickTutorialHint) sobre uma sim real — sem DOM.

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import {
  pickTutorialHint,
  type TutorialHintState,
  type TutorialSignals
} from "../src/ui/Tutorial";
import { getRoomType } from "../src/data/roomTypes";
import { requestBonusSummary } from "../src/data/requests";
import { fitBadge, fitReason } from "../src/ui/GuestPanel";
import { mulberry32 } from "../src/simulation/rng";

const rng = () => 0.5;
const freshState = (): TutorialHintState => ({ dismissedStepId: null, speed2xSeen: false });

function signals(over: Partial<TutorialSignals> = {}): TutorialSignals {
  return { catPanelOpened: false, checkouts: 0, ...over };
}

/** Hóspede aceito no Quarto 1 (não-shy, para o hint de crescimento dominar). */
function simWithGuest(personalityWanted: string[], seed = 5): { sim: GameSimulation; catId: string } {
  for (let s = seed; s < 400; s++) {
    const sim = GameSimulation.newGame(mulberry32(s));
    const offer = sim.guestQueue.find(
      o =>
        personalityWanted.includes(o.cat.personalityId) ||
        (personalityWanted.length === 0 && !o.request)
    );
    if (!offer) continue;
    if (sim.acceptGuest(offer.id, "private-room-a").ok) {
      const cat = sim.cats[sim.cats.length - 1];
      cat.stayDaysRemaining = 9; // estadia longa: debugEndDay NÃO faz checkout
      return { sim, catId: cat.id };
    }
  }
  throw new Error("sem seed com o gato desejado");
}

function furnishBasics(sim: GameSimulation): void {
  sim.debugAddMoney(5000);
  sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
  sim.placeFurniture("private-room-a", "floor-c", "bed-basic");
}

describe("Onboarding — Issue A: só TOQUE do jogador conclui 'observe o gato'", () => {
  it("seleção automática pós-check-in NÃO conclui o passo (sinal nunca marcado)", () => {
    const { sim } = simWithGuest([]);
    furnishBasics(sim);
    // O GameApp seleciona o gato no check-in SEM marcar signals.catPanelOpened.
    const hint = pickTutorialHint(sim, signals({ catPanelOpened: false }), freshState());
    expect(hint?.id).toBe("d1-observe");
  });

  it("toque do jogador (sinal marcado) conclui e avança para o próximo passo", () => {
    const { sim } = simWithGuest([]);
    furnishBasics(sim);
    const hint = pickTutorialHint(sim, signals({ catPanelOpened: true }), freshState());
    expect(hint?.id).toBe("d1-checkout");
  });
});

describe("Onboarding — Issue C: hint de checkout sobrevive à virada do dia", () => {
  it("no dia 2 SEM checkout, a dica d1-checkout continua elegível", () => {
    const { sim } = simWithGuest([]);
    furnishBasics(sim);
    sim.debugEndDay(); // vira o dia SEM checkout (hóspede de multi-dias)
    expect(sim.day).toBeGreaterThanOrEqual(2);
    const hint = pickTutorialHint(
      sim,
      signals({ catPanelOpened: true }),
      freshState()
    );
    expect(hint?.id).toBe("d1-checkout");
  });

  it("só o checkout REAL conclui a dica", () => {
    const { sim } = simWithGuest([]);
    furnishBasics(sim);
    const s = signals({ catPanelOpened: true, checkouts: 1 });
    // Com checkout feito, as dicas do dia 1 terminam (contextuais assumem).
    const hint = pickTutorialHint(sim, s, freshState());
    expect(hint?.id).not.toBe("d1-checkout");
  });
});

describe("Onboarding — Issue D: crescimento ensina a REGRA CANÔNICA", () => {
  it("hint de construção mostra o custo da regra ($450) e some ao construir", () => {
    const { sim } = simWithGuest([], 5);
    furnishBasics(sim);
    sim.debugEndDay();
    sim.debugAddReputation(100); // nível 2
    const s2 = signals({ catPanelOpened: true, checkouts: 1 });
    const state = freshState();
    const hint = pickTutorialHint(sim, s2, state);
    expect(hint?.id).toBe("build-room-3");
    expect(hint?.text).toContain("$450");
    // A MESMA fonte da regra: quote canônico para 2 quartos privativos.
    expect(sim.privateRoomCount()).toBe(2);

    // Constrói o 3º quarto → a dica sai.
    sim.debugAddMoney(2000);
    expect(sim.buildRoom("private-room", 1, 4).ok).toBe(true);
    const after = pickTutorialHint(sim, s2, state);
    expect(after?.id).not.toBe("build-room-3");
  });

  it("a dica NÃO depende de proxy de dinheiro: aparece mesmo sem fundos", () => {
    const { sim } = simWithGuest([], 5);
    furnishBasics(sim);
    sim.debugEndDay();
    sim.debugAddReputation(100);
    sim.debugAddMoney(-sim.money); // quebrado
    const hint = pickTutorialHint(
      sim,
      signals({ catPanelOpened: true, checkouts: 1 }),
      freshState()
    );
    // Ensina o REQUISITO (custo) em vez de esconder a dica até ter dinheiro.
    expect(hint?.id).toBe("build-room-3");
  });
});

describe("Onboarding — Issue B: aparecer não é cumprir", () => {
  it("hint 'novos móveis' persiste até ser DISPENSADA (não some sozinha)", () => {
    const { sim } = simWithGuest([], 5);
    furnishBasics(sim);
    sim.debugEndDay();
    sim.debugAddReputation(100);
    sim.debugAddMoney(5000);
    sim.buildRoom("private-room", 1, 4); // build-room-3 sai da frente
    const s = signals({ catPanelOpened: true, checkouts: 1 });
    const state = freshState();

    const first = pickTutorialHint(sim, s, state);
    // precedentes (2×) podem vir antes; dispensa até chegar em new-furniture
    let hint = first;
    let guard = 0;
    while (hint && hint.id !== "new-furniture" && guard < 10) {
      state.dismissedStepId = hint.id;
      hint = pickTutorialHint(sim, s, state);
      guard += 1;
    }
    expect(hint?.id).toBe("new-furniture");
    // refresh seguinte (mesmo estado, sem dispensar): CONTINUA elegível
    expect(pickTutorialHint(sim, s, state)?.id).toBe("new-furniture");
    // dispensada → some
    state.dismissedStepId = "new-furniture";
    expect(pickTutorialHint(sim, s, state)?.id).not.toBe("new-furniture");
  });
});

describe("Onboarding — Issue E: 2× só depois do primeiro checkout", () => {
  it("sem checkout, a dica de 2× não existe; com checkout, aparece e 'usar' conclui", () => {
    const { sim } = simWithGuest([], 5);
    furnishBasics(sim);
    sim.debugEndDay();
    sim.debugAddReputation(100);
    sim.buildRoom("private-room", 1, 4);

    // Antes do primeiro checkout: nada de 2×.
    const before = pickTutorialHint(sim, signals({ catPanelOpened: true, checkouts: 0 }), freshState());
    expect(before?.id).not.toBe("speed-2x");

    // Depois do checkout: dica de 2× elegível…
    const state = freshState();
    // zera precedentes: 2× não é o primeiro quando há gato estressado? garante ordem
    const after = pickTutorialHint(sim, signals({ catPanelOpened: true, checkouts: 1 }), state);
    expect(after?.id).toBe("speed-2x");

    // …e USAR 2× conclui (state.speed2xSeen marcado pelo render).
    state.speed2xSeen = true;
    expect(pickTutorialHint(sim, signals({ catPanelOpened: true, checkouts: 1 }), state)?.id).not.toBe("speed-2x");
  });
});

describe("Onboarding — Phase 4: fit qualitativo com a regra canônica", () => {
  it("faixas do badge e razão pela preferência mais forte", () => {
    expect(fitBadge(90).label).toContain("Ótimo");
    expect(fitBadge(70).tone).toBe("great");
    expect(fitBadge(45).tone).toBe("good");
    expect(fitBadge(25).tone).toBe("ok");
    expect(fitBadge(10).tone).toBe("poor");
    // lazy prefere conforto; shy prefere calma
    expect(fitReason("lazy")).toMatch(/Conforto|Calma/);
    expect(fitReason("shy")).toBe("Calma");
  });
});

describe("Onboarding — Phase 8: bônus de pedido vem do template canônico", () => {
  it("requestBonusSummary reflete os 3 templates (sem tabela duplicada na UI)", () => {
    expect(requestBonusSummary("fresh-bedding")).toBe("+$60 · +6 rep");
    expect(requestBonusSummary("room-service")).toBe("+$40 · +3 rep");
    expect(requestBonusSummary("cozy-hideout")).toBe("+$35 · +4 rep");
    // guarda de coerência: todo template tem bônus positivo
    for (const id of ["fresh-bedding", "room-service", "cozy-hideout"] as const) {
      expect(requestBonusSummary(id)).toMatch(/^\+\$\d+ · \+\d+ rep$/);
    }
  });

  it("o quarto sugerido pelo jogo respeita a mesma regra canônica de crescimento", () => {
    const sim = GameSimulation.newGame(rng);
    expect(getRoomType("private-room").kind).toBe("private");
    // 2 quartos no novo jogo — a coluna sugerida pelo tutorial é a 4 (livre):
    expect(sim.privateRoomCount()).toBe(2);
  });
});
