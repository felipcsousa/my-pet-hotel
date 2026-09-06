import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { findNextCaretakerTask } from "../src/simulation/Caretaker";
import { calculateRevenue } from "../src/simulation/Economy";
import { balance } from "../src/data/balance";
import { getRoomDefinition } from "../src/data/rooms";
import { mulberry32 } from "../src/simulation/rng";
import type { CaretakerTask } from "../src/types/game";

// RNG fixo: comportamento determinístico em todos os testes.
const rng = () => 0.5;

function freePrivateRoom(sim: GameSimulation) {
  return sim.rooms.find(
    r => r.unlocked && r.occupantCatId === null && r.id !== "common-area" && r.id !== "service-area"
  )!;
}

describe("GameSimulation — novo jogo", () => {
  it("estado inicial: dia 1, $500, 2 ofertas, quartos 1-2 abertos", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.day).toBe(1);
    expect(sim.money).toBe(balance.startingMoney);
    expect(sim.reputation).toBe(0);
    expect(sim.reputationLevel()).toBe(1);
    expect(sim.guestQueue.length).toBe(2);
    expect(sim.cats.length).toBe(0);
    expect(sim.getRoom("room-1")!.unlocked).toBe(true);
    expect(sim.getRoom("room-2")!.unlocked).toBe(true);
    expect(sim.getRoom("room-3")!.unlocked).toBe(false);
    expect(sim.getRoom("room-4")!.unlocked).toBe(false);
    expect(sim.getRoom("common-area")!.unlocked).toBe(true);
    expect(sim.speed).toBe(1);
  });

  it("ofertas têm pagamento base de $100/dia e estadia 1-3 dias", () => {
    const sim = GameSimulation.newGame(rng);
    for (const offer of sim.guestQueue) {
      expect(offer.basePaymentPerDay).toBe(balance.baseStayValuePerDay);
      expect(offer.stayDays).toBeGreaterThanOrEqual(1);
      expect(offer.stayDays).toBeLessThanOrEqual(3);
    }
  });
});

describe("GameSimulation — check-in", () => {
  it("aceitar hóspede ocupa a sala e cria o gato", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    const result = sim.acceptGuest(offer.id, "room-1");
    expect(result.ok).toBe(true);
    expect(sim.cats.length).toBe(1);
    expect(sim.getRoom("room-1")!.occupantCatId).toBe(sim.cats[0].id);
    expect(sim.cats[0].stayDaysRemaining).toBe(offer.stayDays);
    expect(sim.cats[0].basePaymentPerDay).toBe(offer.basePaymentPerDay);
    expect(sim.guestQueue.length).toBe(1);
  });

  it("recusa inválidas: oferta inexistente, sala ocupada, trancada, área comum", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    expect(sim.acceptGuest("nope", "room-1").ok).toBe(false);
    expect(sim.acceptGuest(offer.id, "common-area").ok).toBe(false);
    expect(sim.acceptGuest(offer.id, "room-3").ok).toBe(false);

    sim.acceptGuest(offer.id, "room-1");
    const second = sim.guestQueue[0];
    expect(sim.acceptGuest(offer.id, "room-2").ok).toBe(false); // oferta já usada
    expect(sim.acceptGuest(second.id, "room-1").ok).toBe(false); // sala ocupada
    expect(sim.acceptGuest(second.id, "room-2").ok).toBe(true);
  });

  it("rejectGuest remove a oferta sem penalidade", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    expect(sim.rejectGuest(offer.id).ok).toBe(true);
    expect(sim.guestQueue.length).toBe(1);
    expect(sim.rejectGuest(offer.id).ok).toBe(false);
    expect(sim.cats.length).toBe(0);
  });
});

describe("GameSimulation — necessidades e ações", () => {
  it("comer com tigela carregada consome refeição e reduz fome", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("room-1", "floor-d", "bowl-simple").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 100);

    let sawEating = false;
    for (let i = 0; i < 200; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.currentAction === "eat") sawEating = true;
    }
    expect(sawEating).toBe(true);
    const bowl = sim.getRoom("room-1")!.furniture[0];
    expect(bowl.foodCharge).toBeLessThan(balance.bowlFoodCharge);
    expect(sim.getCat(catId)!.hunger).toBeLessThan(70);
  });

  it("dormir em cama recupera energy", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("room-1", "floor-c", "bed-basic").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "energy", 5);

    let minEnergy = 100;
    for (let i = 0; i < 200; i++) {
      sim.update(0.2);
      minEnergy = Math.min(minEnergy, sim.getCat(catId)!.energy);
    }
    // Sem cama o energy só cairia; com cama ele volta a subir após dormir.
    expect(minEnergy).toBeLessThan(30);
    expect(sim.getCat(catId)!.energy).toBeGreaterThan(minEnergy + 10);
  });

  it("tigela vazia não alimenta: fome continua subindo", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("room-1", "floor-d", "bowl-simple").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    const bowl = sim.getRoom("room-1")!.furniture[0];
    bowl.foodCharge = 0;
    // cozinha também esgotada: nenhuma tigela utilizável em lugar nenhum
    for (const instance of sim.getRoom("service-area")!.furniture) instance.foodCharge = 0;

    const hungerBefore = sim.getCat(catId)!.hunger;
    for (let i = 0; i < 100; i++) sim.update(0.2); // 20s
    const cat = sim.getCat(catId)!;
    expect(cat.currentAction).not.toBe("eat");
    expect(cat.hunger).toBeGreaterThanOrEqual(hungerBefore);
  });

  it("stress sobe quando falta tudo e hidgiene cai com uso", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 95);

    for (let i = 0; i < 150; i++) sim.update(0.2); // 30s
    expect(sim.getCat(catId)!.stress).toBeGreaterThan(0);
    // Sala ocupada perde 0.35/s → 30s × 0.35 = 10.5
    expect(sim.getRoom("room-1")!.hygiene).toBeCloseTo(100 - 30 * balance.hygieneDrainPerSecondWhenInUse, 3);
  });
});

describe("GameSimulation — mobília", () => {
  it("placeFurniture compra e coloca em uma etapa", () => {
    const sim = GameSimulation.newGame(rng);
    const result = sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    expect(result.ok).toBe(true);
    expect(sim.money).toBe(balance.startingMoney - 50);
    const room = sim.getRoom("room-1")!;
    expect(room.furniture.length).toBe(1);
    expect(room.furniture[0].definitionId).toBe("bowl-simple");
    expect(room.furniture[0].foodCharge).toBe(balance.bowlFoodCharge);
  });

  it("valida dinheiro, slot incompatível, slot ocupado e nível", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("room-1", "wall-a", "bowl-simple").ok).toBe(false); // food em wall
    expect(sim.placeFurniture("room-1", "floor-d", "bowl-simple").ok).toBe(true);
    expect(sim.placeFurniture("room-1", "floor-d", "bed-basic").ok).toBe(false); // slot ocupado
    expect(sim.placeFurniture("room-1", "floor-e", "scratcher-tower").ok).toBe(false); // level 2

    const poor = GameSimulation.newGame(rng);
    poor.debugAddMoney(-poor.money + 10);
    expect(poor.placeFurniture("room-1", "floor-d", "bowl-simple").ok).toBe(false);
  });

  it("removeFurniture devolve 50% do valor", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    const moneyAfterBuy = sim.money;
    const instanceId = sim.getRoom("room-1")!.furniture[0].id;
    expect(sim.removeFurniture("room-1", instanceId).ok).toBe(true);
    expect(sim.money).toBe(moneyAfterBuy + 25);
    expect(sim.getRoom("room-1")!.furniture.length).toBe(0);
    expect(sim.removeFurniture("room-1", instanceId).ok).toBe(false);
  });

  it("refillFood custa balance.refillCost", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    const bowl = sim.getRoom("room-1")!.furniture[0];
    bowl.foodCharge = 0;
    const moneyBefore = sim.money;
    expect(sim.refillFood("room-1", bowl.id).ok).toBe(true);
    expect(sim.money).toBe(moneyBefore - balance.refillCost);
    expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
    expect(sim.refillFood("room-1", "furn-999").ok).toBe(false);
  });

  it("cleanRoom restaura higiene para 100", () => {
    const sim = GameSimulation.newGame(rng);
    const room = sim.getRoom("room-1")!;
    room.hygiene = 20;
    expect(sim.cleanRoom("room-1").ok).toBe(true);
    expect(room.hygiene).toBe(100);
  });
});

describe("GameSimulation — check-out e fim de dia", () => {
  it("fim do dia decrementa estadia; checkout paga e gera reputação", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    const offer = sim.guestQueue[0];
    sim.acceptGuest(offer.id, "room-1");
    const catName = sim.cats[0].name;
    const moneyBefore = sim.money;

    sim.debugEndDay();
    expect(sim.day).toBe(2);
    expect(sim.cats.length).toBe(1);
    expect(sim.cats[0].stayDaysRemaining).toBe(offer.stayDays - 1);
    expect(sim.latestCheckoutResults.length).toBe(0);

    sim.debugEndDay();
    expect(sim.day).toBe(3);
    expect(sim.cats.length).toBe(0);
    expect(sim.getRoom("room-1")!.occupantCatId).toBe(null);

    const result = sim.latestCheckoutResults[0];
    expect(result).toBeDefined();
    expect(result.catName).toBe(catName);
    expect(result.revenue).toBe(calculateRevenue(offer.basePaymentPerDay, offer.stayDays, result.stars));
    expect(result.review.length).toBeGreaterThan(0);
    expect(sim.money).toBe(moneyBefore + result.revenue);
    expect(sim.reputation).toBe(result.reputationGain);
  });

  it("ofertas de hóspedes renovam a cada dia (1-3)", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugEndDay();
    expect(sim.day).toBe(2);
    expect(sim.guestQueue.length).toBeGreaterThanOrEqual(balance.guestOffersPerMorning.min);
    expect(sim.guestQueue.length).toBeLessThanOrEqual(balance.guestOffersPerMorning.max);
  });

  it("emite eventos cat-checked-in, money-changed, day-ended e cat-checked-out", () => {
    const sim = GameSimulation.newGame(rng);
    const events: string[] = [];
    sim.subscribe(e => events.push(e.type));

    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    sim.debugEndDay();
    sim.debugEndDay();

    expect(events).toContain("furniture-placed");
    expect(events).toContain("money-changed");
    expect(events).toContain("cat-checked-in");
    expect(events).toContain("guest-offers-refreshed");
    expect(events).toContain("day-ended");
    expect(events).toContain("cat-checked-out");

    const unsubscribe = sim.subscribe(() => {
      throw new Error("não deveria ser chamado");
    });
    unsubscribe();
    sim.debugAddMoney(1); // não deve lançar
  });
});

describe("GameSimulation — desbloqueio de salas", () => {
  it("room-3 exige nível 2 e $450; room-4 exige nível 3 e $900", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.unlockRoom("room-3").ok).toBe(false); // nível 1

    sim.debugAddReputation(100);
    expect(sim.reputationLevel()).toBe(2);
    expect(sim.unlockRoom("room-3").ok).toBe(true);
    expect(sim.money).toBe(balance.startingMoney - 450);
    expect(sim.getRoom("room-3")!.unlocked).toBe(true);

    sim.debugAddReputation(150); // 250 → nível 3
    expect(sim.unlockRoom("room-4").ok).toBe(false); // dinheiro insuficiente (50 < 900)
    sim.debugAddMoney(1000);
    expect(sim.unlockRoom("room-4").ok).toBe(true);
    expect(sim.money).toBe(50 + 1000 - 900);
    expect(sim.getRoom("room-4")!.unlocked).toBe(true);
  });

  it("unlock sem dinheiro falha", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(250);
    expect(sim.unlockRoom("room-4").ok).toBe(false);
    expect(sim.getRoom("room-4")!.unlocked).toBe(false);
    expect(sim.money).toBe(balance.startingMoney);
  });
});

describe("GameSimulation — caretaker", () => {
  it("contratação exige nível 2 e $250", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.hireCaretaker().ok).toBe(false); // nível 1
    sim.debugAddReputation(100);
    expect(sim.hireCaretaker().ok).toBe(true);
    expect(sim.money).toBe(balance.startingMoney - balance.caretakerHireCost);
    expect(sim.caretaker.hired).toBe(true);
    expect(sim.hireCaretaker().ok).toBe(false);
  });

  it("sem dinheiro não contrata", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(100);
    sim.debugAddMoney(-sim.money + 100);
    expect(sim.hireCaretaker().ok).toBe(false);
    expect(sim.caretaker.hired).toBe(false);
  });

  it("reabastece tigela vazia automaticamente", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(100);
    sim.hireCaretaker();
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    const bowl = sim.getRoom("room-1")!.furniture[0];
    bowl.foodCharge = 0;

    for (let i = 0; i < 50; i++) sim.update(0.2); // 10s > 4s de tarefa
    expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
  });

  it("limpa sala com higiene crítica", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(100);
    sim.debugAddMoney(1000);
    sim.hireCaretaker();
    // Tira a tigela do caminho para a tarefa ser só limpeza.
    sim.getRoom("room-1")!.hygiene = 10;

    for (let i = 0; i < 50; i++) sim.update(0.2);
    // Caretaker restaurou para 100 (higiene volta a decair devagar depois).
    expect(sim.getRoom("room-1")!.hygiene).toBeGreaterThan(99);
  });
});

describe("Caretaker — prioridade da fila (GRD §72)", () => {
  function bowl(charge: number) {
    return { id: "f1", definitionId: "bowl-simple", slotId: "floor-d", foodCharge: charge };
  }
  function room(id: "room-1" | "room-2", furniture: ReturnType<typeof bowl>[], hygiene: number) {
    return { id, unlocked: true, occupantCatId: null, furniture, hygiene };
  }

  it("food crítico antes de limpeza crítica", () => {
    const rooms = [
      room("room-1", [bowl(0)], 100),
      room("room-2", [], 10)
    ];
    const task = findNextCaretakerTask(rooms as never[]);
    expect(task?.kind).toBe("refill-food");
  });

  it("limpeza crítica antes de food normal", () => {
    const rooms = [
      room("room-1", [bowl(1)], 100),
      room("room-2", [], 20)
    ];
    const task: CaretakerTask | null = findNextCaretakerTask(rooms as never[]);
    expect(task?.kind).toBe("clean-room");
  });

  it("food normal antes de limpeza normal", () => {
    const rooms = [
      room("room-1", [bowl(2)], 100),
      room("room-2", [], 50)
    ];
    const task = findNextCaretakerTask(rooms as never[]);
    expect(task?.kind).toBe("refill-food");
  });

  it("sem tarefas retorna null", () => {
    const rooms = [room("room-1", [bowl(balance.bowlFoodCharge)], 100)];
    expect(findNextCaretakerTask(rooms as never[])).toBe(null);
  });
});

describe("GameSimulation — conclusão do MVP (GRD §12)", () => {
  it("dispara mvp-completed com estatísticas", () => {
    const sim = GameSimulation.newGame(rng);
    const events: import("../src/types/game").SimulationEvent[] = [];
    sim.subscribe(e => events.push(e));

    sim.debugAddReputation(250); // nível 3
    sim.debugUnlockAllRooms();

    for (let i = 0; i < 12 && !events.some(e => e.type === "mvp-completed"); i++) {
      for (const offer of [...sim.guestQueue]) {
        const room = freePrivateRoom(sim);
        if (room) sim.acceptGuest(offer.id, room.id);
      }
      sim.debugEndDay();
    }

    const mvp = events.find(e => e.type === "mvp-completed");
    expect(mvp).toBeDefined();
    if (mvp?.type === "mvp-completed") {
      expect(mvp.stats.receivedGuests).toBeGreaterThanOrEqual(10);
      expect(mvp.stats.averageRating).toBeGreaterThan(0);
      expect(mvp.stats.mostSatisfiedCatName.length).toBeGreaterThan(0);
      expect(typeof mvp.stats.mostUsedFurniture).toBe("string");
    }
    // Evento dispara apenas uma vez.
    sim.debugEndDay();
    expect(events.filter(e => e.type === "mvp-completed").length).toBe(1);
  });

  it("não conclui o MVP sem as condições", () => {
    const sim = GameSimulation.newGame(rng);
    const events: import("../src/types/game").SimulationEvent[] = [];
    sim.subscribe(e => events.push(e));
    sim.debugEndDay();
    sim.debugEndDay();
    expect(events.some(e => e.type === "mvp-completed")).toBe(false);
  });
});

describe("GameSimulation — relógio e velocidade", () => {
  it("update com steps fixos avança o dia em 300s", () => {
    const sim = GameSimulation.newGame(rng);
    for (let i = 0; i < 300 / balance.simulationStep; i++) sim.update(balance.simulationStep);
    expect(sim.day).toBe(2);
    expect(sim.normalizedDayTime).toBeGreaterThanOrEqual(0);
    expect(sim.normalizedDayTime).toBeLessThan(1);
  });

  it("pause (speed 0) congela a simulação", () => {
    const sim = GameSimulation.newGame(rng);
    sim.setSpeed(0);
    for (let i = 0; i < 100; i++) sim.update(0.2);
    expect(sim.normalizedDayTime).toBe(0);
    expect(sim.day).toBe(1);
  });

  it("speed 2 dobra o ritmo", () => {
    const sim = GameSimulation.newGame(rng);
    sim.setSpeed(2);
    for (let i = 0; i < 150; i++) sim.update(0.2); // 30s reais = 60s de sim
    expect(sim.normalizedDayTime).toBeCloseTo(60 / balance.dayDurationSeconds, 5);
  });
});

describe("GameSimulation — debug", () => {
  it("debugStressTestSpawn cria N gatos na área comum e roda sem erro", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugStressTestSpawn(20);
    expect(sim.cats.length).toBe(20);
    expect(sim.cats.every(c => c.roomId === "common-area")).toBe(true);
    for (let i = 0; i < 200; i++) sim.update(0.2); // 40s sem exceção
    expect(sim.cats.length).toBe(20); // estadia longa: ninguém faz checkout
  });

  it("debugSpawnGuest adiciona oferta; debugSetNeed altera necessidade", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const before = sim.guestQueue.length;
    sim.debugSpawnGuest();
    expect(sim.guestQueue.length).toBe(before + 1);

    sim.debugSetNeed(sim.cats[0].id, "hunger", 99);
    expect(sim.cats[0].hunger).toBe(99);
  });

  it("debugGetActionScores retorna scores para o DebugPanel", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const scores = sim.debugGetActionScores(sim.cats[0].id);
    expect(scores.length).toBe(8);
    expect(scores.every(s => s.score >= 0)).toBe(true);
  });

  it("abrir o DebugPanel não consome o rng da simulação", () => {
    // PRNGs com a MESMA seed: se a leitura de debug consumir sorteios, as sims divergem.
    const withPanel = GameSimulation.newGame(mulberry32(42));
    const withoutPanel = GameSimulation.newGame(mulberry32(42));
    for (const sim of [withPanel, withoutPanel]) {
      sim.placeFurniture("room-1", "floor-d", "bowl-simple");
      sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    }
    for (let i = 0; i < 80; i++) {
      withPanel.debugGetActionScores(withPanel.cats[0].id); // leitura de debug "grátis"
      withPanel.update(0.2);
      withoutPanel.update(0.2);
    }
    expect(withPanel.cats[0]).toEqual(withoutPanel.cats[0]);
  });
});

describe("GameSimulation — read-models para a UI", () => {
  it("refundFor devolve 50% do preço da definição", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.refundFor("bowl-simple")).toBe(25); // preço 50
    expect(sim.refundFor("bed-basic")).toBe(40); // preço 80
    expect(sim.refundFor("definicao-inexistente")).toBe(0);
  });

  it("freePrivateRooms lista apenas privativos desbloqueados e livres", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.freePrivateRooms()).toEqual(["room-1", "room-2"]);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    expect(sim.freePrivateRooms()).toEqual(["room-2"]);
  });
});

describe("GameSimulation — regressões de save/load", () => {
  it("P0-1: receita usa o total contratado (3 dias) mesmo após save/load", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    offer.stayDays = 3; // hóspede de 3 dias (fixado para determinismo)
    sim.acceptGuest(offer.id, "room-1");
    expect(sim.cats[0].stayDaysTotal).toBe(3);

    sim.debugEndDay(); // dia 2 → restam 2 dias
    const restored = GameSimulation.fromSave(sim.toSave());
    expect(restored.cats[0].stayDaysTotal).toBe(3);

    restored.debugEndDay(); // dia 3 → resta 1 dia
    restored.debugEndDay(); // dia 4 → checkout
    const result = restored.latestCheckoutResults[0];
    expect(result).toBeDefined();
    // Sem o fix, o load inferia o total pelo saldo (2) e subpagava a receita.
    expect(result.revenue).toBe(calculateRevenue(offer.basePaymentPerDay, 3, result.stars));
  });

  it("P0-2: ids criados após o load não colidem com os existentes", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple"); // furn-1
    sim.acceptGuest(sim.guestQueue[0].id, "room-1"); // cat-1, sobra offer-2
    const restored = GameSimulation.fromSave(sim.toSave());

    const existingIds = new Set<string>();
    for (const room of restored.rooms) {
      for (const f of room.furniture) existingIds.add(f.id);
    }
    for (const cat of restored.cats) existingIds.add(cat.id);
    for (const offer of restored.guestQueue) existingIds.add(offer.id);

    expect(restored.placeFurniture("room-2", "floor-d", "bowl-simple").ok).toBe(true);
    const newFurnitureId = restored.getRoom("room-2")!.furniture[0].id;
    expect(existingIds.has(newFurnitureId)).toBe(false);

    expect(restored.acceptGuest(restored.guestQueue[0].id, "room-2").ok).toBe(true);
    const newCat = restored.cats.find(c => c.roomId === "room-2")!;
    expect(existingIds.has(newCat.id)).toBe(false);
  });
});

describe("GameSimulation — navPointId (contrato com a view)", () => {
  it("wander mira um nav point idle do quarto atual", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugStressTestSpawn(1); // sem quarto home: visita não é candidata → wander vence
    let sawWander = false;
    for (let i = 0; i < 100 && !sawWander; i++) {
      sim.update(0.2);
      const cat = sim.cats[0];
      if (cat.currentAction === "wander" && cat.actionPhase === "traveling") {
        sawWander = true;
        const navIds = getRoomDefinition(cat.roomId).navigationPoints.map(p => p.id);
        expect(["idle-1", "idle-2"]).toContain(cat.navPointId);
        expect(navIds).toContain(cat.navPointId);
      }
    }
    expect(sawWander).toBe(true);
  });

  it("visit-common-area muda roomId na PARTIDA e mira a door da área comum", () => {
    // rng variável: o rng fixo 0.5 gera sempre o mesmo hóspede; para o contrato
    // de visita queremos um com afinidade real pela área comum
    const sim = GameSimulation.newGame(mulberry32(7));
    let offer = sim.guestQueue[0];
    for (let tries = 0; tries < 60; tries++) {
      const p = offer.cat.personalityId;
      if (p === "social" || p === "playful" || p === "curious") break;
      sim.rejectGuest(offer.id);
      sim.debugSpawnGuest();
      offer = sim.guestQueue[0];
    }
    expect(["social", "playful", "curious"]).toContain(offer.cat.personalityId);
    sim.acceptGuest(offer.id, "room-1");
    const catId = sim.cats[0].id;
    // necessidades neutras: visita vence wander/idle
    sim.debugSetNeed(catId, "hunger", 0);
    sim.debugSetNeed(catId, "energy", 100);
    sim.debugSetNeed(catId, "fun", 100);
    sim.update(0.2); // timer 0: decide no primeiro tick
    const cat = sim.cats[0];
    expect(cat.currentAction).toBe("visit-common-area");
    expect(cat.actionPhase).toBe("traveling");
    expect(cat.roomId).toBe("common-area"); // contrato: destino já na partida
    expect(cat.navPointId).toBe("door");
  });

  it("ação com móvel usa actionTargetId e mantém navPointId nulo", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("room-1", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 100);

    let sawFurnitureTravel = false;
    for (let i = 0; i < 200 && !sawFurnitureTravel; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.actionPhase === "traveling" && cat.actionTargetId !== null) {
        sawFurnitureTravel = true;
        expect(cat.navPointId).toBeNull();
      }
    }
    expect(sawFurnitureTravel).toBe(true);

    // Ao concluir a ação (de volta a deciding), o nav point foi limpo.
    for (let i = 0; i < 200; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.actionPhase === "deciding") {
        expect(cat.navPointId).toBeNull();
        break;
      }
    }
  });
});

describe("GameSimulation — área de serviço (cozinha do hotel)", () => {
  it("hotel novo vem com 2 tigelas carregadas na área de serviço", () => {
    const sim = GameSimulation.newGame(rng);
    const bowls = sim.getRoom("service-area")!.furniture;
    expect(bowls).toHaveLength(2);
    for (const bowl of bowls) {
      expect(bowl.definitionId).toBe("bowl-simple");
      expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
    }
  });

  it("gato sem tigela no quarto desce até a cozinha, come e volta para casa", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1"); // quarto sem tigela nenhuma
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 85); // fome alta: comer vence tudo

    let ateInService = false;
    for (let i = 0; i < 400 && !ateInService; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      // roomId muda na PARTIDA — só vale chegou quando está INTERAGindo lá
      if (
        cat.currentAction === "eat" &&
        cat.roomId === "service-area" &&
        cat.actionPhase === "interacting"
      ) {
        ateInService = true;
      }
    }
    expect(ateInService).toBe(true);

    // a refeição na cozinha consome carga da tigela de LÁ
    const charges = sim.getRoom("service-area")!.furniture.map(f => f.foodCharge ?? 0);
    expect(charges.reduce((a, b) => a + b, 0)).toBeLessThan(balance.bowlFoodCharge * 2);

    // após concluir, o gato volta ao quarto dele
    let backHome = false;
    for (let i = 0; i < 400 && !backHome; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.roomId === "room-1") backHome = true;
    }
    expect(backHome).toBe(true);
  });

  it("comer na cozinha reduz a fome de fato", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "room-1");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 90);

    for (let i = 0; i < 400; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.hunger < 60) break;
    }
    expect(sim.getCat(catId)!.hunger).toBeLessThan(60);
  });
});
