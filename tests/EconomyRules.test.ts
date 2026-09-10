// EconomyRules — os testes de contrato da economia (auditoria adversarial
// v0.3): precificação legível, fit com consequência, refill ÚNICO para
// jogador e Caretaker, produção em tempo-de-jogo, storage sem destruição,
// pedidos amarrados ao template canônico e à demanda antecipada.

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { balance } from "../src/data/balance";
import { getFurnitureDefinition } from "../src/data/furniture";
import { getRequestTemplate } from "../src/data/requests";
import { quoteOfferPayment } from "../src/simulation/Economy";
import { generateGuestOffer, requestForPersonality } from "../src/simulation/GuestGenerator";
import { mulberry32 } from "../src/simulation/rng";

const rng = () => 0.5;

function findOfferWithPersonality(sim: GameSimulation, personalityId: string, tries = 80): number {
  for (let i = 0; i < tries; i++) {
    const offer = sim.guestQueue.find(o => o.cat.personalityId === personalityId);
    if (offer) return sim.guestQueue.indexOf(offer);
    sim.rejectGuest(sim.guestQueue[0].id);
    sim.debugSpawnGuest();
  }
  throw new Error(`sem oferta ${personalityId} após ${tries} tentativas`);
}

// =============================================================================
// 1. Precificação de ofertas
// =============================================================================

describe("EconomyRules — precificação de ofertas", () => {
  it("é data-driven: preço deriva de estadia × base + prêmio, arredondado a $5", () => {
    // lazy 1 dia: 100 × 0.95 + 5 = 100 → $100; shy 3 dias: 100 × 1.05 + 20 = 125 → $125
    expect(quoteOfferPayment(1, "lazy")).toBe(100);
    expect(quoteOfferPayment(3, "shy")).toBe(125);
    expect(quoteOfferPayment(2, "social")).toBe(100);
    // todo contrato cai em degraus de $5
    for (const stay of [1, 2, 3]) {
      for (const p of ["lazy", "playful", "shy", "curious", "social", "independent"] as const) {
        expect(quoteOfferPayment(stay, p) % balance.offerPricing.roundTo).toBe(0);
      }
    }
  });

  it("é determinística: mesma seed gera a mesma fila de ofertas", () => {
    const a = GameSimulation.newGame(mulberry32(123));
    const b = GameSimulation.newGame(mulberry32(123));
    expect(b.guestQueue).toEqual(a.guestQueue);
  });

  it("gera contratos diferentes para perfis diferentes (escolha existe)", () => {
    // mesma estadia, perfis diferentes ⇒ preços diferentes
    expect(quoteOfferPayment(2, "shy")).toBeGreaterThan(quoteOfferPayment(2, "social"));
    const offers = Array.from({ length: 40 }, (_, i) =>
      generateGuestOffer(mulberry32(i + 1), new Set(), `o-${i}`)
    );
    const prices = new Set(offers.map(o => o.basePaymentPerDay));
    expect(prices.size).toBeGreaterThan(3);
  });
});

// =============================================================================
// 2. Fit com consequência econômica
// =============================================================================

describe("EconomyRules — fit persona × quarto", () => {
  function simWithGuestIn(personalityId: string, roomKit: Array<[string, string]>): GameSimulation {
    const sim = GameSimulation.newGame(mulberry32(9));
    sim.debugAddMoney(5000);
    const offerIndex = findOfferWithPersonality(sim, personalityId);
    const offer = sim.guestQueue[offerIndex];
    expect(sim.acceptGuest(offer.id, "private-room-a")).toEqual({ ok: true });
    for (const [slot, definition] of roomKit) {
      expect(sim.placeFurniture("private-room-a", slot, definition)).toEqual({ ok: true });
    }
    return sim;
  }

  it("bom fit termina melhor que mau fit sob condições iguais (mesmo gato, mesma estadia)", () => {
    // Dois gatos SHY idênticos: um em quarto calmo (fit alto), outro num
    // quarto de brinquedos (fit ruim para shy — o brinquedo ajuda a diversão,
    // mas o mismatch de personalidade deve custar mais do que isso resolve).
    const goodFit = simWithGuestIn("shy", [
      ["floor-c", "bed-basic"],
      ["floor-d", "bowl-simple"],
      ["wall-a", "decor-plant"]
    ]);
    const badFit = simWithGuestIn("shy", [
      ["floor-c", "bed-basic"],
      ["floor-d", "bowl-simple"],
      ["floor-e", "toy-ball"]
    ]);
    for (let i = 0; i < 600; i++) {
      goodFit.update(0.2);
      badFit.update(0.2);
    }
    const good = goodFit.getCat(goodFit.cats[0].id)!;
    const bad = badFit.getCat(badFit.cats[0].id)!;
    expect(good.satisfaction).toBeGreaterThan(bad.satisfaction);
    expect(good.stress).toBeLessThan(bad.stress);
  });
});

// =============================================================================
// 3/4. Refill: regra ÚNICA para jogador e Caretaker
// =============================================================================

describe("EconomyRules — economia de refill ( Meal ⟷ dinheiro coerentes )", () => {
  function simWithEmptyBowl() {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
    bowl.foodCharge = 0;
    return { sim, bowl };
  }

  it("refill manual com Meal consome inventário e NÃO custa dinheiro", () => {
    const { sim, bowl } = simWithEmptyBowl();
    sim.debugAddResource("meal", 2);
    const money = sim.money;
    expect(sim.refillFood("private-room-a", bowl.id).ok).toBe(true);
    expect(sim.inventory.meal).toBe(1);
    expect(sim.money).toBe(money);
    expect(bowl.foodCharge).toBe(balance.bowlFoodCharge);
  });

  it("refill manual sem Meal custa balance.refillCost", () => {
    const { sim, bowl } = simWithEmptyBowl();
    const money = sim.money;
    expect(sim.refillFood("private-room-a", bowl.id).ok).toBe(true);
    expect(sim.inventory.meal).toBe(0);
    expect(sim.money).toBe(money - balance.refillCost);
  });

  it("Caretaker usa a MESMA economia: Meal quando há, $10 quando não há", () => {
    // Com inventário: consome Meal, dinheiro intocado.
    const withMeal = simWithEmptyBowl();
    withMeal.sim.debugAddReputation(100);
    withMeal.sim.hireCaretaker();
    withMeal.sim.debugAddResource("meal", 1);
    const mealMoney = withMeal.sim.money;
    for (let i = 0; i < 50; i++) withMeal.sim.update(0.2);
    expect(withMeal.bowl.foodCharge).toBe(balance.bowlFoodCharge);
    expect(withMeal.sim.inventory.meal).toBe(0);
    expect(withMeal.sim.money).toBe(mealMoney);

    // Sem inventário: paga os mesmos $10 da recarga manual.
    const withCash = simWithEmptyBowl();
    withCash.sim.debugAddReputation(100);
    withCash.sim.hireCaretaker();
    const cashBefore = withCash.sim.money;
    for (let i = 0; i < 50; i++) withCash.sim.update(0.2);
    expect(withCash.bowl.foodCharge).toBe(balance.bowlFoodCharge);
    expect(withCash.sim.money).toBe(cashBefore - balance.refillCost);
  });

  it("Caretaker sem Meal e sem dinheiro NÃO fabrica recurso", () => {
    const { sim, bowl } = simWithEmptyBowl();
    sim.debugAddReputation(100);
    sim.debugAddMoney(-sim.money); // hotel quebrado
    sim.hireCaretaker();
    for (let i = 0; i < 50; i++) sim.update(0.2);
    expect(bowl.foodCharge).toBe(0);
    expect(sim.money).toBe(0);
  });
});

// =============================================================================
// 5/6. Produção segue o relógio do jogo
// =============================================================================

describe("EconomyRules — produção em tempo-de-jogo", () => {
  function kitchenWithJob() {
    const sim = GameSimulation.newGame(rng);
    sim.debugBuildRoom("kitchen", 0, 8);
    const kitchen = sim.rooms.find(r => r.typeId === "kitchen")!.id;
    expect(sim.startProduction(kitchen, "meal")).toEqual({ ok: true });
    return { sim, kitchen };
  }

  it("pause (speed 0) para a produção; 1× avança", () => {
    const paused = kitchenWithJob();
    paused.sim.setSpeed(0);
    for (let i = 0; i < 30; i++) paused.sim.update(0.2);
    const job = paused.sim.getRoom(paused.kitchen)!.production[0];
    expect(job.progressGameSeconds).toBe(0);

    const running = kitchenWithJob();
    for (let i = 0; i < 30; i++) running.sim.update(0.2);
    const runningJob = running.sim.getRoom(running.kitchen)!.production[0];
    expect(runningJob.progressGameSeconds).toBeCloseTo(6, 5);
  });

  it("2× acelera a produção pelo dobro em tempo real", () => {
    const normal = kitchenWithJob();
    normal.sim.setSpeed(1);
    for (let i = 0; i < 30; i++) normal.sim.update(0.2);

    const fast = kitchenWithJob();
    fast.sim.setSpeed(2);
    for (let i = 0; i < 30; i++) fast.sim.update(0.2);

    const normalProgress = normal.sim.getRoom(normal.kitchen)!.production[0].progressGameSeconds;
    const fastProgress = fast.sim.getRoom(fast.kitchen)!.production[0].progressGameSeconds;
    expect(fastProgress).toBeCloseTo(normalProgress * 2, 5);
  });
});

// =============================================================================
// 7/8. Storage: pressão suave, nunca destruição
// =============================================================================

describe("EconomyRules — storage cheio não destrói nem finge sucesso", () => {
  function kitchenWithReadyJobs(count: number) {
    const sim = GameSimulation.newGame(rng);
    sim.debugBuildRoom("kitchen", 0, 8);
    const kitchen = sim.rooms.find(r => r.typeId === "kitchen")!.id;
    // Fila de nível 1 = 2 slots, então o teste trabalha com até 2 jobs.
    for (let i = 0; i < count; i++) expect(sim.startProduction(kitchen, "meal").ok).toBe(true);
    sim.debugFinishProduction(kitchen);
    return { sim, kitchen };
  }

  it("coleta com inventário no cap NÃO destrói nem muta inventário", () => {
    const { sim, kitchen } = kitchenWithReadyJobs(2);
    sim.debugFillInventory(); // meal = cap
    const before = { meal: sim.inventory.meal, jobs: sim.getRoom(kitchen)!.production.length };
    expect(sim.collectProduction(kitchen)).toEqual({ ok: false, reason: "storage-full" });
    expect(sim.inventory.meal).toBe(before.meal);
    expect(sim.getRoom(kitchen)!.production.length).toBe(before.jobs);
  });

  it("coleta parcial no cap: o que coube é coletado, o resto fica READY", () => {
    const { sim, kitchen } = kitchenWithReadyJobs(2);
    // Cap 10 → espaço para 1 unidade: 1 job é coletado, 1 fica READY.
    sim.debugAddResource("meal", balance.production.storageCapPerResource - 1);
    const before = sim.inventory.meal;
    expect(sim.collectProduction(kitchen).ok).toBe(true);
    expect(sim.inventory.meal).toBe(before + 1);
    expect(sim.getRoom(kitchen)!.production).toHaveLength(1);
    // nada foi destruído: o restante continua pronto para coletar depois
    expect(sim.inventory.meal).toBeLessThanOrEqual(balance.production.storageCapPerResource);
  });
});

// =============================================================================
// 9/10. Pedidos: recurso certo, recompensa do template canônico
// =============================================================================

describe("EconomyRules — pedidos consomem o recurso certo e pagam o template", () => {
  function guestWithRequest(templateId: string): { sim: GameSimulation; catId: string } {
    // Ofertas dependem do rng da sim: varre seeds de criação até a fila inicial
    // conter o pedido procurado (rng constante geraria sempre o mesmo gato).
    for (let seed = 1; seed < 400; seed++) {
      const sim = GameSimulation.newGame(mulberry32(seed));
      const offer = sim.guestQueue.find(o => o.request?.templateId === templateId);
      if (!offer) continue;
      expect(sim.acceptGuest(offer.id, "private-room-a")).toEqual({ ok: true });
      return { sim, catId: sim.cats[sim.cats.length - 1].id };
    }
    throw new Error(`sem pedido ${templateId} em 400 seeds`);
  }

  it("fresh-bedding consome 1 linen e paga o bônus do template", () => {
    const { sim, catId } = guestWithRequest("fresh-bedding");
    sim.debugAddResource("linen", 2);
    const linenBefore = sim.inventory.linen;
    const moneyBefore = sim.money;
    const repBefore = sim.reputation;
    const template = getRequestTemplate("fresh-bedding");

    expect(sim.fulfillRequest(catId)).toEqual({ ok: true });
    expect(sim.inventory.linen).toBe(linenBefore - template.resourceAmount);
    expect(sim.money).toBe(moneyBefore + template.bonusMoney);
    expect(sim.reputation).toBe(repBefore + template.bonusRep);
    expect(sim.getCat(catId)!.request!.fulfilled).toBe(true);
    expect(sim.fulfillRequest(catId)).toEqual({ ok: false, reason: "request-fulfilled" });
  });

  it("room-service consome meal; cozy-hideout checa MOBÍLIA da sala", () => {
    const mealRun = guestWithRequest("room-service");
    mealRun.sim.debugAddResource("meal", 1);
    expect(mealRun.sim.fulfillRequest(mealRun.catId)).toEqual({ ok: true });
    expect(mealRun.sim.inventory.meal).toBe(0);

    const hideRun = guestWithRequest("cozy-hideout");
    // sem hideout na sala: falha sem punição e SEM mutar dinheiro
    const money = hideRun.sim.money;
    expect(hideRun.sim.fulfillRequest(hideRun.catId)).toEqual({ ok: false, reason: "request-missing-furniture" });
    expect(hideRun.sim.money).toBe(money);
    // com hideout: paga o móvel ($40) e recebe o bônus do template
    hideRun.sim.debugAddMoney(1000);
    expect(hideRun.sim.placeFurniture("private-room-a", "floor-e", "hideout-box")).toEqual({ ok: true });
    expect(hideRun.sim.fulfillRequest(hideRun.catId)).toEqual({ ok: true });
    const hideoutPrice = getFurnitureDefinition("hideout-box")!.price;
    expect(hideRun.sim.money).toBe(money + 1000 - hideoutPrice + getRequestTemplate("cozy-hideout").bonusMoney);
  });

  it("pedido vem do mapa canônico personalidade → template", () => {
    expect(requestForPersonality("lazy")?.templateId).toBe("fresh-bedding");
    expect(requestForPersonality("independent")?.templateId).toBe("fresh-bedding");
    expect(requestForPersonality("social")?.templateId).toBe("room-service");
    expect(requestForPersonality("playful")?.templateId).toBe("room-service");
    expect(requestForPersonality("shy")?.templateId).toBe("cozy-hideout");
    expect(requestForPersonality("curious")).toBeNull();
  });
});

// =============================================================================
// 11. Demanda antecipada: reserva futura motiva produção
// =============================================================================

describe("EconomyRules — reserva futura expõe demanda e produção a atende", () => {
  it("reserva com Fresh Bedding: produzir linen antes da chegada permite atender", () => {
    // Encontra uma seed cuja reserva inicial pede fresh-bedding (determinística).
    let sim: GameSimulation | null = null;
    for (let seed = 1; seed < 200 && !sim; seed++) {
      const candidate = GameSimulation.newGame(mulberry32(seed));
      const reservation = candidate.futureReservations[0];
      if (reservation.request?.templateId === "fresh-bedding") sim = candidate;
    }
    if (!sim) throw new Error("nenhuma seed com reserva fresh-bedding");
    const reservation = sim.futureReservations[0];

    // Visibilidade: a reserva JÁ expõe o pedido ~2 dias antes (card de reservas).
    expect(reservation.etaDay).toBeGreaterThanOrEqual(sim.day + 1);
    // Linen demora 45s de jogo — dá para produzir MUITO antes da chegada.
    sim.debugBuildRoom("laundry", 0, 8);
    const laundry = sim.rooms.find(r => r.typeId === "laundry")!.id;
    expect(sim.startProduction(laundry, "linen")).toEqual({ ok: true });
    sim.debugFinishProduction(laundry);
    expect(sim.collectProduction(laundry)).toEqual({ ok: true });
    expect(sim.inventory.linen).toBe(1);

    // Avança até a reserva virar oferta; aceita; atende com o linen pronto.
    while (sim.futureReservations.some(r => r.id === reservation.id)) sim.debugEndDay();
    const offer = sim.guestQueue.find(o => o.cat.name === reservation.seed.name);
    expect(offer).toBeDefined();
    expect(offer!.request?.templateId).toBe("fresh-bedding");
    expect(sim.acceptGuest(offer!.id, "private-room-a")).toEqual({ ok: true });
    const catId = sim.cats[sim.cats.length - 1].id;
    expect(sim.fulfillRequest(catId)).toEqual({ ok: true });
  });
});

// =============================================================================
// 12. Save/load preserva produção e inventário
// =============================================================================

describe("EconomyRules — save/load da economia", () => {
  it("produção em andamento, jobs prontos e inventário sobrevivem ao round-trip", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugBuildRoom("kitchen", 0, 8);
    sim.debugBuildRoom("laundry", 0, 10);
    const kitchen = sim.rooms.find(r => r.typeId === "kitchen")!.id;
    const laundry = sim.rooms.find(r => r.typeId === "laundry")!.id;
    expect(sim.startProduction(kitchen, "meal")).toEqual({ ok: true });
    expect(sim.startProduction(kitchen, "meal")).toEqual({ ok: true });
    sim.debugFinishProduction(kitchen); // 2 prontos (não coletados)
    expect(sim.startProduction(laundry, "linen")).toEqual({ ok: true }); // em andamento
    sim.debugAddResource("meal", 3);
    sim.debugAddResource("linen", 1);

    const restored = GameSimulation.fromSave(sim.toSave());
    const kitchen2 = restored.rooms.find(r => r.typeId === "kitchen")!;
    const laundry2 = restored.rooms.find(r => r.typeId === "laundry")!;
    expect(kitchen2.production).toHaveLength(2);
    expect(kitchen2.production.every(j => j.progressGameSeconds >= j.durationGameSeconds)).toBe(true);
    expect(laundry2.production).toHaveLength(1);
    expect(restored.inventory).toEqual({ meal: 3, linen: 1 });
    // E a economia continua rodando: coletar funciona no save restaurado.
    expect(restored.collectProduction(kitchen2.id).ok).toBe(true);
    expect(restored.inventory.meal).toBe(5);
  });
});
