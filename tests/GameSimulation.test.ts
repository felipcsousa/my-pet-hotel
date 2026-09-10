import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { findNextCaretakerTask } from "../src/simulation/Caretaker";
import { calculateRevenue, quoteOfferPayment } from "../src/simulation/Economy";
import { balance } from "../src/data/balance";
import { getRoomType, privateRoomBuildRequirement, roomBuildQuote } from "../src/data/roomTypes";
import { mulberry32 } from "../src/simulation/rng";
import type { CaretakerTask, RoomInstanceState } from "../src/types/game";

// RNG fixo: comportamento determinístico em todos os testes.
const rng = () => 0.5;

function freePrivateRoom(sim: GameSimulation): RoomInstanceState {
  return sim.rooms.find(
    r =>
      r.unlocked &&
      r.occupantCatId === null &&
      getRoomType(r.typeId).kind === "private"
  )!;
}

describe("GameSimulation — novo jogo", () => {
  it("estado inicial: dia 1, $500, 2 ofertas e EXATAMENTE 2 quartos privados operacionais", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.day).toBe(1);
    expect(sim.money).toBe(balance.startingMoney);
    expect(sim.reputation).toBe(0);
    expect(sim.reputationLevel()).toBe(1);
    expect(sim.guestQueue.length).toBe(2);
    expect(sim.cats.length).toBe(0);
    // Hotel nasce com 2 quartos privativos e NENHUMA sala bloqueada — o 3º/4º
    // quarto são CONSTRUÍDOS; não existem placeholders trancados.
    expect(sim.privateRoomCount()).toBe(2);
    expect(sim.freePrivateRooms()).toEqual(["private-room-a", "private-room-b"]);
    for (const room of sim.rooms) expect(room.unlocked).toBe(true);
    expect(sim.getRoom("common-area-a")!.unlocked).toBe(true);
    expect(sim.speed).toBe(1);
  });

  it("ofertas são precificadas pela regra data-driven (base × estadia + prêmio)", () => {
    const sim = GameSimulation.newGame(rng);
    for (const offer of sim.guestQueue) {
      expect(offer.basePaymentPerDay).toBe(
        quoteOfferPayment(offer.stayDays, offer.cat.personalityId)
      );
      expect(offer.stayDays).toBeGreaterThanOrEqual(1);
      expect(offer.stayDays).toBeLessThanOrEqual(3);
    }
  });

  it("layout inicial: 4 instâncias no grid 2×12 com cozinha equipada", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.rooms).toHaveLength(4);
    expect(sim.hotelLayout.floorsUnlocked).toBe(2);
    expect(sim.hotelLayout.columnsUnlocked).toBe(12);
    const service = sim.getRoom("service-area-a")!;
    expect(getRoomType(service.typeId).kind).toBe("service");
    expect(service.furniture).toHaveLength(2);
    for (const bowl of service.furniture) {
      expect(bowl.definitionId).toBe("bowl-simple");
      expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
    }
  });
});

describe("GameSimulation — check-in", () => {
  it("aceitar hóspede ocupa a sala e cria o gato (home = atual)", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    const result = sim.acceptGuest(offer.id, "private-room-a");
    expect(result.ok).toBe(true);
    expect(sim.cats.length).toBe(1);
    expect(sim.getRoom("private-room-a")!.occupantCatId).toBe(sim.cats[0].id);
    expect(sim.cats[0].homeRoomId).toBe("private-room-a");
    expect(sim.cats[0].currentRoomId).toBe("private-room-a");
    expect(sim.cats[0].movement).toBeNull();
    expect(sim.cats[0].stayDaysRemaining).toBe(offer.stayDays);
    expect(sim.cats[0].basePaymentPerDay).toBe(offer.basePaymentPerDay);
    expect(sim.guestQueue.length).toBe(1);
  });

  it("recusa inválidas: oferta inexistente, sala ocupada, área de serviço", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    expect(sim.acceptGuest("nope", "private-room-a").ok).toBe(false);
    expect(sim.acceptGuest(offer.id, "common-area-a").ok).toBe(false);
    expect(sim.acceptGuest(offer.id, "service-area-a").ok).toBe(false);

    sim.acceptGuest(offer.id, "private-room-a");
    const second = sim.guestQueue[0];
    expect(sim.acceptGuest(offer.id, "private-room-b").ok).toBe(false); // oferta já usada
    expect(sim.acceptGuest(second.id, "private-room-a").ok).toBe(false); // sala ocupada
    expect(sim.acceptGuest(second.id, "private-room-b").ok).toBe(true);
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
    expect(sim.placeFurniture("private-room-a", "floor-d", "bowl-simple").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 100);

    let sawEating = false;
    for (let i = 0; i < 200; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.currentAction === "eat") sawEating = true;
    }
    expect(sawEating).toBe(true);
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
    expect(bowl.foodCharge).toBeLessThan(balance.bowlFoodCharge);
    expect(sim.getCat(catId)!.hunger).toBeLessThan(70);
  });

  it("dormir em cama recupera energy", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("private-room-a", "floor-c", "bed-basic").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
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
    expect(sim.placeFurniture("private-room-a", "floor-d", "bowl-simple").ok).toBe(true);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
    bowl.foodCharge = 0;
    // cozinha também esgotada: nenhuma tigela utilizável em lugar nenhum
    for (const instance of sim.getRoom("service-area-a")!.furniture) instance.foodCharge = 0;

    const hungerBefore = sim.getCat(catId)!.hunger;
    for (let i = 0; i < 100; i++) sim.update(0.2); // 20s
    const cat = sim.getCat(catId)!;
    expect(cat.currentAction).not.toBe("eat");
    expect(cat.hunger).toBeGreaterThanOrEqual(hungerBefore);
  });

  it("stress sobe quando falta tudo e higiene cai com uso", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 95);

    for (let i = 0; i < 150; i++) sim.update(0.2); // 30s
    expect(sim.getCat(catId)!.stress).toBeGreaterThan(0);
    // Sala ocupada perde 0.35/s → 30s × 0.35 = 10.5
    expect(sim.getRoom("private-room-a")!.hygiene).toBeCloseTo(100 - 30 * balance.hygieneDrainPerSecondWhenInUse, 3);
  });
});

describe("GameSimulation — mobília", () => {
  it("placeFurniture compra e coloca em uma etapa", () => {
    const sim = GameSimulation.newGame(rng);
    const result = sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    expect(result.ok).toBe(true);
    expect(sim.money).toBe(balance.startingMoney - 50);
    const room = sim.getRoom("private-room-a")!;
    expect(room.furniture.length).toBe(1);
    expect(room.furniture[0].definitionId).toBe("bowl-simple");
    expect(room.furniture[0].foodCharge).toBe(balance.bowlFoodCharge);
  });

  it("valida dinheiro, slot incompatível, slot ocupado e nível", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.placeFurniture("private-room-a", "wall-a", "bowl-simple").ok).toBe(false); // food em wall
    expect(sim.placeFurniture("private-room-a", "floor-d", "bowl-simple").ok).toBe(true);
    expect(sim.placeFurniture("private-room-a", "floor-d", "bed-basic").ok).toBe(false); // slot ocupado
    expect(sim.placeFurniture("private-room-a", "floor-e", "scratcher-tower").ok).toBe(false); // level 2

    const poor = GameSimulation.newGame(rng);
    poor.debugAddMoney(-poor.money + 10);
    expect(poor.placeFurniture("private-room-a", "floor-d", "bowl-simple").ok).toBe(false);
  });

  it("removeFurniture devolve 50% do valor", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    const moneyAfterBuy = sim.money;
    const instanceId = sim.getRoom("private-room-a")!.furniture[0].id;
    expect(sim.removeFurniture("private-room-a", instanceId).ok).toBe(true);
    expect(sim.money).toBe(moneyAfterBuy + 25);
    expect(sim.getRoom("private-room-a")!.furniture.length).toBe(0);
    expect(sim.removeFurniture("private-room-a", instanceId).ok).toBe(false);
  });

  it("refillFood custa balance.refillCost", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
    bowl.foodCharge = 0;
    const moneyBefore = sim.money;
    expect(sim.refillFood("private-room-a", bowl.id).ok).toBe(true);
    expect(sim.money).toBe(moneyBefore - balance.refillCost);
    expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
    expect(sim.refillFood("private-room-a", "furn-999").ok).toBe(false);
  });

  it("cleanRoom restaura higiene para 100", () => {
    const sim = GameSimulation.newGame(rng);
    const room = sim.getRoom("private-room-a")!;
    room.hygiene = 20;
    expect(sim.cleanRoom("private-room-a").ok).toBe(true);
    expect(room.hygiene).toBe(100);
  });
});

describe("GameSimulation — check-out e fim de dia", () => {
  it("fim do dia decrementa estadia; checkout paga e gera reputação", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    const offer = sim.guestQueue[0];
    sim.acceptGuest(offer.id, "private-room-a");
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
    expect(sim.getRoom("private-room-a")!.occupantCatId).toBe(null);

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

    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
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

describe("GameSimulation — progressão de quartos privativos (regra canônica)", () => {
  it("novo jogo: sem caminho alternativo de unlock — CONSTRUIR é o único verbo", () => {
    const sim = GameSimulation.newGame(rng);
    // Todos os quartos já nascem operacionais: não existe o que "desbloquear".
    for (const room of sim.rooms) expect(room.unlocked).toBe(true);
    // O comando unlockRoom foi REMOVIDO da simulação (não há como contornar).
    expect(
      (sim as unknown as Record<string, unknown>)["unlockRoom"]
    ).toBeUndefined();
    // A regra canônica responde por 2 quartos: o 3º exige L2 e $450.
    expect(privateRoomBuildRequirement(2)).toEqual({
      buildable: true,
      requirement: { reputationLevel: 2, cost: 450 }
    });
  });

  it("jogador L1 NÃO pode construir o 3º quarto antes do requisito", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddMoney(1000); // dinheiro sobra; reputação nível 1 é o bloqueio
    // Colunas 4-5 do andar 1 estão livres no layout inicial.
    expect(sim.buildRoom("private-room", 1, 4)).toEqual({
      ok: false,
      reason: "reputation-too-low"
    });
    expect(sim.privateRoomCount()).toBe(2);
    expect(sim.money).toBe(balance.startingMoney + 1000);
  });

  it("L2 + $450 constrói o 3º quarto e a capacidade real vira 3 hóspedes", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(100); // nível 2
    sim.debugAddMoney(1000);
    const moneyBefore = sim.money;
    expect(sim.buildRoom("private-room", 1, 4)).toEqual({ ok: true });
    expect(sim.money).toBe(moneyBefore - 450);
    expect(sim.privateRoomCount()).toBe(3);

    // A sala construída é o "Quarto 3" (numeração por ordem de placement).
    const builtId = sim.rooms.find(r => r.id.startsWith("inst-"))!.id;
    expect(sim.roomName(builtId)).toBe("Quarto 3");

    // Capacidade EMERGE dos quartos: 3 quartos = 3 hóspedes simultâneos,
    // sem cap global no acceptGuest. (Uma oferta extra: o jogo novo tem só 2.)
    sim.debugSpawnGuest();
    for (const roomId of ["private-room-a", "private-room-b", builtId]) {
      const offer = sim.guestQueue[0];
      expect(sim.acceptGuest(offer.id, roomId)).toEqual({ ok: true });
    }
    expect(sim.occupiedCount()).toBe(3);
    expect(sim.freePrivateRooms()).toEqual([]);
  });

  it("4º quarto segue o requisito L3/$900; o 5º é bloqueado durante o MVP", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddMoney(10000);
    sim.debugAddReputation(100); // nível 2
    expect(sim.buildRoom("private-room", 1, 4)).toEqual({ ok: true }); // 3º

    // O 4º quarto exige nível 3 — ainda em nível 2, falha.
    expect(sim.buildRoom("private-room", 1, 6)).toEqual({
      ok: false,
      reason: "reputation-too-low"
    });
    sim.debugAddReputation(150); // 250 → nível 3
    expect(sim.buildRoom("private-room", 1, 6)).toEqual({ ok: true });
    expect(sim.privateRoomCount()).toBe(4);
    expect(sim.money).toBe(balance.startingMoney + 10000 - 450 - 900);

    // 5º quarto: teto do arco MVP — nem com dinheiro e reputação sobrando.
    expect(sim.buildRoom("private-room", 1, 8)).toEqual({
      ok: false,
      reason: "mvp-room-limit"
    });
    expect(sim.privateRoomCount()).toBe(4);
  });

  it("roomBuildQuote: dispatch único entre progressão de privativos e preço fixo dos tipos", () => {
    // privativo delega para a regra de progressão, por contagem…
    expect(roomBuildQuote(getRoomType("private-room"), 2)).toEqual({
      buildable: true,
      cost: 450,
      requiredReputationLevel: 2
    });
    expect(roomBuildQuote(getRoomType("private-room"), 3)).toEqual({
      buildable: true,
      cost: 900,
      requiredReputationLevel: 3
    });
    expect(roomBuildQuote(getRoomType("private-room"), 4)).toEqual({
      buildable: false,
      reason: "mvp-room-limit"
    });
    // …demais tipos usam buildCost/requiredReputationLevel do próprio tipo.
    expect(roomBuildQuote(getRoomType("kitchen"), 99)).toEqual({
      buildable: true,
      cost: 300,
      requiredReputationLevel: 1
    });
    expect(roomBuildQuote(getRoomType("laundry"), 0)).toEqual({
      buildable: true,
      cost: 350,
      requiredReputationLevel: 1
    });
  });

  it("demolição do 3º quarto devolve 60% do preço da regra (450 → 270)", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(100);
    sim.debugAddMoney(1000);
    expect(sim.buildRoom("private-room", 1, 4)).toEqual({ ok: true });
    const afterBuild = sim.money;
    const builtId = sim.rooms.find(r => r.id.startsWith("inst-"))!.id;
    expect(sim.demolishRoom(builtId)).toEqual({ ok: true });
    expect(sim.money).toBe(afterBuild + Math.round(450 * balance.construction.demolitionRefundRate));
    expect(sim.privateRoomCount()).toBe(2);
    // De volta a 2 quartos, construir de novo custa a regra do 3º quarto.
    expect(privateRoomBuildRequirement(2).buildable).toBe(true);
  });
});

describe("GameSimulation — caretaker", () => {
  it("contratação exige nível 2 e $150", () => {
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
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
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
    sim.getRoom("private-room-a")!.hygiene = 10;

    for (let i = 0; i < 50; i++) sim.update(0.2);
    // Caretaker restaurou para 100 (higiene volta a decair devagar depois).
    expect(sim.getRoom("private-room-a")!.hygiene).toBeGreaterThan(99);
  });
});

describe("Caretaker — prioridade da fila (GRD §72)", () => {
  function bowl(charge: number) {
    return { id: "f1", definitionId: "bowl-simple", slotId: "floor-d", foodCharge: charge };
  }
  function room(id: string, furniture: ReturnType<typeof bowl>[], hygiene: number, occupied = false) {
    return { id, typeId: "private-room", unlocked: true, placement: { floor: 1, column: 0 }, level: 1, occupantCatId: occupied ? "cat-1" : null, furniture, hygiene };
  }

  it("food crítico antes de limpeza crítica", () => {
    const rooms = [
      room("private-room-a", [bowl(0)], 100),
      room("private-room-b", [], 10)
    ];
    const task = findNextCaretakerTask(rooms as RoomInstanceState[]);
    expect(task?.kind).toBe("refill-food");
  });

  it("limpeza crítica antes de food normal", () => {
    const rooms = [
      room("private-room-a", [bowl(1)], 100),
      room("private-room-b", [], 20)
    ];
    const task: CaretakerTask | null = findNextCaretakerTask(rooms as RoomInstanceState[]);
    expect(task?.kind).toBe("clean-room");
  });

  it("food normal antes de limpeza normal (sala ocupada — recarga normal só onde alguém come)", () => {
    const rooms = [
      room("private-room-a", [bowl(2)], 100, true), // ocupada: recarga normal vale
      room("private-room-b", [], 50)
    ];
    const task = findNextCaretakerTask(rooms as RoomInstanceState[]);
    expect(task?.kind).toBe("refill-food");
  });

  it("recarga normal pula tigela em quarto VAZIO (nada de despesa fantasma)", () => {
    const rooms = [
      room("private-room-a", [bowl(2)], 100, false), // vazia e não-crítica: ignora
      room("private-room-b", [], 50)
    ];
    const task = findNextCaretakerTask(rooms as RoomInstanceState[]);
    expect(task?.kind).toBe("clean-room");
  });

  it("sem tarefas retorna null", () => {
    const rooms = [room("private-room-a", [bowl(balance.bowlFoodCharge)], 100)];
    expect(findNextCaretakerTask(rooms as RoomInstanceState[])).toBe(null);
  });
});

describe("GameSimulation — conclusão do MVP (GRD §12)", () => {
  it("dispara mvp-completed com estatísticas", () => {
    const sim = GameSimulation.newGame(rng);
    const events: import("../src/types/game").SimulationEvent[] = [];
    sim.subscribe(e => events.push(e));

    sim.debugAddReputation(250); // nível 3
    // Quartos 3 e 4 construídos (debug: sem custo) — arco 2→4 quartos.
    expect(sim.debugBuildRoom("private-room", 1, 4).ok).toBe(true);
    expect(sim.debugBuildRoom("private-room", 1, 6).ok).toBe(true);
    expect(sim.privateRoomCount()).toBe(4);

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

  it("stateVersion incrementa a cada tick de update e comando", () => {
    const sim = GameSimulation.newGame(rng);
    const before = sim.stateVersion;
    sim.update(0.2);
    expect(sim.stateVersion).toBeGreaterThan(before);
    const mid = sim.stateVersion;
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple"); // comando
    expect(sim.stateVersion).toBeGreaterThan(mid);
  });
});

describe("GameSimulation — debug", () => {
  it("debugStressTestSpawn cria N gatos na área comum e roda sem erro", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugStressTestSpawn(20);
    expect(sim.cats.length).toBe(20);
    expect(sim.cats.every(c => c.currentRoomId === "common-area-a")).toBe(true);
    for (let i = 0; i < 200; i++) sim.update(0.2); // 40s sem exceção
    expect(sim.cats.length).toBe(20); // estadia longa: ninguém faz checkout
  });

  it("debugSpawnGuest adiciona oferta; debugSetNeed altera necessidade", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const before = sim.guestQueue.length;
    sim.debugSpawnGuest();
    expect(sim.guestQueue.length).toBe(before + 1);

    sim.debugSetNeed(sim.cats[0].id, "hunger", 99);
    expect(sim.cats[0].hunger).toBe(99);
  });

  it("debugGetActionScores retorna scores para o DebugPanel", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const scores = sim.debugGetActionScores(sim.cats[0].id);
    expect(scores.length).toBe(8);
    expect(scores.every(s => s.score >= 0)).toBe(true);
  });

  it("abrir o DebugPanel não consome o rng da simulação", () => {
    // PRNGs com a MESMA seed: se a leitura de debug consumir sorteios, as sims divergem.
    const withPanel = GameSimulation.newGame(mulberry32(42));
    const withoutPanel = GameSimulation.newGame(mulberry32(42));
    for (const sim of [withPanel, withoutPanel]) {
      sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
      sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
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
    expect(sim.freePrivateRooms()).toEqual(["private-room-a", "private-room-b"]);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    expect(sim.freePrivateRooms()).toEqual(["private-room-b"]);
  });

  it("roomName numera quartos privativos e usa o nome do tipo nas áreas", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.roomName("private-room-a")).toBe("Quarto 1");
    expect(sim.roomName("private-room-b")).toBe("Quarto 2");
    expect(sim.roomName("common-area-a")).toBe("Lounge");
    expect(sim.roomName("service-area-a")).toBe("Sala de Serviço");
    // Renumeração após demolição.
    expect(sim.debugDemolishRoom("private-room-a").ok).toBe(true);
    expect(sim.roomName("private-room-b")).toBe("Quarto 1");
  });
});

describe("GameSimulation — construir e demolir salas (Foundation)", () => {
  /** Layout inicial ocupa 8 colunas dos andares; os testes de construção
      alargam o grid para exercitar floor-locked também. */
  function simWithThirdFloor(): GameSimulation {
    const sim = GameSimulation.newGame(rng);
    sim.debugSetLayoutBounds(3, 8);
    return sim;
  }

  it("buildRoom valida tipo, andar, coluna e colisão", () => {
    const sim = GameSimulation.newGame(rng);
    expect(sim.buildRoom("tipo-fantasma", 1, 0)).toEqual({ ok: false, reason: "type-not-found" });
    expect(sim.buildRoom("private-room", 5, 0)).toEqual({ ok: false, reason: "floor-locked" });
    expect(sim.buildRoom("private-room", 2, 0)).toEqual({ ok: false, reason: "floor-locked" });
    // coluna negativa e footprint que passa do limite (12 colunas de 190px)
    expect(sim.buildRoom("private-room", 1, -1)).toEqual({ ok: false, reason: "placement-invalid" });
    expect(sim.buildRoom("common-area", 0, 9)).toEqual({ ok: false, reason: "placement-invalid" });
    // colisão no andar 1: col 1 sobrepõe room-a (0-1); col 3 sobrepõe room-b (2-3)
    expect(sim.buildRoom("private-room", 1, 1)).toEqual({ ok: false, reason: "placement-collision" });
    expect(sim.buildRoom("private-room", 1, 0)).toEqual({ ok: false, reason: "placement-collision" });
    expect(sim.buildRoom("private-room", 1, 3)).toEqual({ ok: false, reason: "placement-collision" });
    // colisão no térreo: common-area em col 3 sobrepõe common-area-a (0-3)
    expect(sim.buildRoom("common-area", 0, 3)).toEqual({ ok: false, reason: "placement-collision" });
  });

  it("buildRoom cria instância desbloqueada cobrando o buildCost do tipo (não-privativo)", () => {
    const sim = simWithThirdFloor();
    const moneyBefore = sim.money;
    const result = sim.buildRoom("kitchen", 2, 0); // andar novo, vazio
    expect(result.ok).toBe(true);
    expect(sim.money).toBe(moneyBefore - 300);
    const built = sim.rooms.find(r => r.id.startsWith("inst-"));
    expect(built).toBeDefined();
    expect(built!.unlocked).toBe(true);
    expect(built!.placement).toEqual({ floor: 2, column: 0 });
    // getRoom dinâmico encontra a sala nova
    expect(sim.getRoom(built!.id)!.id).toBe(built!.id);
    // sem dinheiro, falha
    const poor = simWithThirdFloor();
    poor.debugAddMoney(-poor.money);
    expect(poor.buildRoom("kitchen", 2, 0).ok).toBe(false);
  });

  it("demolishRoom recusa sala ocupada ou com gato dentro/casa", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    expect(sim.demolishRoom("private-room-a")).toEqual({ ok: false, reason: "room-occupied" });
    expect(sim.getRoom("private-room-a")).toBeDefined();

    const homeless = GameSimulation.newGame(rng);
    homeless.debugStressTestSpawn(1);
    // gato morando na área comum: nem casa nem atual podem ser demolidos
    expect(homeless.demolishRoom("common-area-a")).toEqual({ ok: false, reason: "room-occupied" });
  });

  it("demolishRoom remove a instância, libera reservas e emite evento", () => {
    const sim = GameSimulation.newGame(rng);
    const events: string[] = [];
    sim.subscribe(e => events.push(e.type));
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    expect(sim.demolishRoom("private-room-a").ok).toBe(true);
    expect(sim.getRoom("private-room-a")).toBeUndefined();
    expect(events).toContain("room-demolished");
    expect(sim.demolishRoom("private-room-a").ok).toBe(false); // já foi
  });

  it("debugBuildRoom não cobra; debugDemolishRoom realoja gatos órfãos", () => {
    const sim = simWithThirdFloor();
    const moneyBefore = sim.money;
    expect(sim.debugBuildRoom("private-room", 1, 3).ok).toBe(false); // sobrepõe room-b (col 2-3)
    expect(sim.debugBuildRoom("private-room", 2, 6).ok).toBe(true);
    expect(sim.money).toBe(moneyBefore); // sem cobrança

    sim.debugStressTestSpawn(1);
    const cat = sim.cats[0];
    expect(sim.debugDemolishRoom("common-area-a").ok).toBe(true);
    // o wrapper realoja o gato para uma sala que continua existindo
    expect(sim.getRoom(cat.currentRoomId)).toBeDefined();
    expect(sim.getRoom(cat.homeRoomId)).toBeDefined();
  });
});

describe("GameSimulation — regressões de save/load", () => {
  it("P0-1: receita usa o total contratado (3 dias) mesmo após save/load", () => {
    const sim = GameSimulation.newGame(rng);
    const offer = sim.guestQueue[0];
    offer.stayDays = 3; // hóspede de 3 dias (fixado para determinismo)
    sim.acceptGuest(offer.id, "private-room-a");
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
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple"); // furn-1
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a"); // cat-1, sobra offer-2
    const restored = GameSimulation.fromSave(sim.toSave());

    const existingIds = new Set<string>();
    for (const room of restored.rooms) {
      existingIds.add(room.id);
      for (const f of room.furniture) existingIds.add(f.id);
    }
    for (const cat of restored.cats) existingIds.add(cat.id);
    for (const offer of restored.guestQueue) existingIds.add(offer.id);

    expect(restored.placeFurniture("private-room-b", "floor-d", "bowl-simple").ok).toBe(true);
    const newFurnitureId = restored.getRoom("private-room-b")!.furniture[0].id;
    expect(existingIds.has(newFurnitureId)).toBe(false);

    expect(restored.acceptGuest(restored.guestQueue[0].id, "private-room-b").ok).toBe(true);
    const newCat = restored.cats.find(c => c.homeRoomId === "private-room-b")!;
    expect(existingIds.has(newCat.id)).toBe(false);
  });
});

describe("GameSimulation — Lounge construído recebe visitas (regra única de comum)", () => {
  it("gato sociável visita o Lounge NOVO quando o Lounge inicial está cheio", () => {
    // rng variável: queremos um hóspede com afinidade real pela área comum.
    const sim = GameSimulation.newGame(mulberry32(7));
    sim.debugAddMoney(2000);
    expect(sim.buildRoom("lounge", 0, 8)).toEqual({ ok: true });
    const loungeId = sim.rooms.find(r => r.id.startsWith("inst-"))!.id;
    // Lounge novo e bem equipado: brinquedos + esconderijo.
    expect(sim.placeFurniture(loungeId, "floor-a", "toy-ball").ok).toBe(true);
    expect(sim.placeFurniture(loungeId, "floor-b", "hideout-box").ok).toBe(true);

    // O Lounge inicial enche até a capacidade do tipo (8 gatos).
    sim.debugStressTestSpawn(8);
    expect(sim.cats.filter(c => c.currentRoomId === "common-area-a")).toHaveLength(8);

    // Hóspede real com afinidade por área comum.
    let offer = sim.guestQueue[0];
    for (let tries = 0; tries < 60; tries++) {
      const p = offer.cat.personalityId;
      if (p === "social" || p === "playful") break;
      sim.rejectGuest(offer.id);
      sim.debugSpawnGuest();
      offer = sim.guestQueue[0];
    }
    expect(["social", "playful"]).toContain(offer.cat.personalityId);
    sim.acceptGuest(offer.id, "private-room-a");
    const catId = sim.cats[sim.cats.length - 1].id;
    sim.debugSetNeed(catId, "hunger", 0);
    sim.debugSetNeed(catId, "energy", 100);
    sim.debugSetNeed(catId, "fun", 100);

    // Decide visitar: o destino é o Lounge CONSTRUÍDO — o inicial está cheio
    // e a regra canônica (CommonRoomChoice) exclui sala cheia.
    let visited = false;
    for (let i = 0; i < 40 && !visited; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.currentAction === "visit-common-area" && cat.movement) {
        expect(cat.movement.toRoomId).toBe(loungeId);
        visited = true;
      }
    }
    expect(visited).toBe(true);

    // E a visita TERMINA dentro do Lounge construído.
    let arrived = false;
    for (let i = 0; i < 200 && !arrived; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.currentRoomId === loungeId) arrived = true;
    }
    expect(arrived).toBe(true);
  });
});

describe("GameSimulation — movimento (invariante do currentRoomId)", () => {
  it("visit-common-area NÃO troca sala na partida; troca só na chegada", () => {
    // rng variável: queremos um hóspede com afinidade real pela área comum.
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
    sim.acceptGuest(offer.id, "private-room-a");
    const catId = sim.cats[0].id;
    // necessidades neutras: visita vence wander/idle
    sim.debugSetNeed(catId, "hunger", 0);
    sim.debugSetNeed(catId, "energy", 100);
    sim.debugSetNeed(catId, "fun", 100);
    sim.update(0.2); // timer 0: decide no primeiro tick
    const cat = sim.getCat(catId)!;
    expect(cat.currentAction).toBe("visit-common-area");
    expect(cat.actionPhase).toBe("traveling");
    // INVARIANTE: a sala física continua o quarto durante a viagem…
    expect(cat.currentRoomId).toBe("private-room-a");
    // …e o destino mora em movement, mirando a porta da área comum.
    expect(cat.movement).not.toBeNull();
    expect(cat.movement!.fromRoomId).toBe("private-room-a");
    expect(cat.movement!.toRoomId).toBe("common-area-a");
    expect(cat.movement!.route.length).toBeGreaterThan(0);
    expect(cat.movement!.progress).toBe(0);
    expect(cat.navPointId).toBe("door");

    // Simula até a viagem terminar: aí SIM a sala vira o destino.
    let arrived = false;
    for (let i = 0; i < 200; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.currentRoomId === "common-area-a") {
        arrived = true;
        break;
      }
    }
    expect(arrived).toBe(true);
    expect(sim.getCat(catId)!.movement).toBeNull();
  });

  it("rota entre andares contém nós de escada; progresso avança 0→1", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 85); // comer na cozinha = descer

    let sawStairs = false;
    let minProgress = 1;
    for (let i = 0; i < 400; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      if (cat.movement && cat.movement.route.some(n => n.startsWith("stair:"))) {
        sawStairs = true;
        minProgress = Math.min(minProgress, cat.movement.progress);
      }
      if (sawStairs && cat.currentRoomId === "service-area-a") break;
    }
    expect(sawStairs).toBe(true);
    expect(minProgress).toBeGreaterThanOrEqual(0);
    expect(minProgress).toBeLessThan(0.2); // começou do zero
  });
});

describe("GameSimulation — navPointId (contrato com a view)", () => {
  it("wander mira um nav point idle da sala atual (movement origem=destino)", () => {
    const sim = GameSimulation.newGame(rng);
    // Gato de stress tem casa (common-area-a): visita já é a própria casa e o
    // ciclo ida-à-cozinha + volta usa a regra única de "fora de casa" — cada
    // perna de retorno espera um intervalo de decisão antes de re-decidir.
    sim.debugStressTestSpawn(1);
    let sawWander = false;
    for (let i = 0; i < 300 && !sawWander; i++) {
      sim.update(0.2);
      const cat = sim.cats[0];
      if (cat.currentAction === "wander" && cat.actionPhase === "traveling") {
        // Retorno da cozinha (porta da área comum) também é "wander" viajando;
        // o contrato de wander INTERNO é origem = destino na movement.
        if (cat.movement && cat.movement.fromRoomId !== cat.movement.toRoomId) continue;
        sawWander = true;
        const room = sim.getRoom(cat.currentRoomId)!;
        const navIds = getRoomType(room.typeId).navigationPoints.map(p => p.id);
        expect(["idle-1", "idle-2"]).toContain(cat.navPointId);
        expect(navIds).toContain(cat.navPointId);
        // wander dentro da sala: movement de origem = destino
        expect(cat.movement!.fromRoomId).toBe(cat.currentRoomId);
        expect(cat.movement!.toRoomId).toBe(cat.currentRoomId);
      }
    }
    expect(sawWander).toBe(true);
  });

  it("ação com móvel usa actionTargetId e mantém navPointId nulo", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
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
    const bowls = sim.getRoom("service-area-a")!.furniture;
    expect(bowls).toHaveLength(2);
    for (const bowl of bowls) {
      expect(bowl.definitionId).toBe("bowl-simple");
      expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
    }
  });

  it("gato sem tigela no quarto desce até a cozinha, come e volta para casa", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a"); // quarto sem tigela nenhuma
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 85); // fome alta: comer vence tudo

    let ateInService = false;
    for (let i = 0; i < 400 && !ateInService; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      // currentRoomId só vira service-area-a NA CHEGADA — e aí a fase é interacting
      if (
        cat.currentAction === "eat" &&
        cat.currentRoomId === "service-area-a" &&
        cat.actionPhase === "interacting"
      ) {
        ateInService = true;
      }
    }
    expect(ateInService).toBe(true);

    // a refeição na cozinha consome carga da tigela de LÁ
    const charges = sim.getRoom("service-area-a")!.furniture.map(f => f.foodCharge ?? 0);
    expect(charges.reduce((a, b) => a + b, 0)).toBeLessThan(balance.bowlFoodCharge * 2);

    // após concluir, o gato volta ao quarto dele (pela rota, chegando de fato)
    let backHome = false;
    for (let i = 0; i < 400 && !backHome; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.currentRoomId === "private-room-a") backHome = true;
    }
    expect(backHome).toBe(true);
  });

  it("comer na cozinha reduz a fome de fato", () => {
    const sim = GameSimulation.newGame(rng);
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 90);

    for (let i = 0; i < 400; i++) {
      sim.update(0.2);
      if (sim.getCat(catId)!.hunger < 60) break;
    }
    expect(sim.getCat(catId)!.hunger).toBeLessThan(60);
  });
});
