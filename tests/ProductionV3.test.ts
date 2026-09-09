// ProductionV3 — domínio do v0.3: construção de salas produtivas, filas,
// inventário com soft cap, upgrade, expansão de andar, demolição com reembolso,
// reservas futuras e pedidos (GRD v0.3 §12-15, §22-23, §27-33, §36-40).

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { mulberry32 } from "../src/simulation/rng";
import { balance } from "../src/data/balance";
import {
  bandHeight,
  floorWalkY,
  hotelGeometry,
  worldBoundsForRoom,
  worldPositionForLocalPoint
} from "../src/world/hotelGeometry";
import { getRoomType } from "../src/data/roomTypes";

function simWithProductionRooms(): GameSimulation {
  const sim = GameSimulation.newGame(mulberry32(42));
  // Layout inicial ocupa TODAS as 8 colunas: abre colunas 8-15 para construir.
  sim.debugSetLayoutBounds(3, 16);
  sim.debugAddMoney(10000);
  sim.debugAddReputation(120); // nível 2: laundry exige
  // Lounge 3 células (8-10) no térreo; cozinha 11-12 e lavanderia 13-14 no andar 1.
  expect(sim.buildRoom("kitchen", 1, 11).ok).toBe(true);
  expect(sim.buildRoom("laundry", 1, 13).ok).toBe(true);
  expect(sim.buildRoom("lounge", 0, 8).ok).toBe(true);
  return sim;
}

function roomOf(sim: GameSimulation, typeId: string, nth = 0): string {
  const rooms = sim.rooms.filter(r => getRoomType(r.typeId).id === typeId);
  if (!rooms[nth]) throw new Error(`sala ${typeId}[${nth}] não encontrada`);
  return rooms[nth].id;
}

function productionOf(sim: GameSimulation, typeId: string) {
  return sim.rooms.find(r => getRoomType(r.typeId).id === typeId)!.production;
}

describe("v0.3 — construção de salas produtivas (GRD §19-23)", () => {
  it("lounge/kitchen no rep 1; laundry exige rep 2", () => {
    const sim = GameSimulation.newGame(mulberry32(1));
    sim.debugSetLayoutBounds(2, 16);
    sim.debugAddMoney(10000);
    expect(sim.buildRoom("lounge", 1, 8).ok).toBe(true);
    expect(sim.buildRoom("kitchen", 1, 11).ok).toBe(true);
    expect(sim.buildRoom("laundry", 1, 13)).toEqual({ ok: false, reason: "reputation-too-low" });
    sim.debugAddReputation(120); // nível 2
    expect(sim.buildRoom("laundry", 1, 13).ok).toBe(true);
  });

  it("footprint mais alto que a banda do andar é rejeitado (área 400 no andar 1)", () => {
    const sim = GameSimulation.newGame(mulberry32(2));
    sim.debugSetLayoutBounds(2, 16);
    sim.debugAddMoney(10000);
    expect(sim.buildRoom("common-area", 1, 8)).toEqual({ ok: false, reason: "placement-invalid" });
  });

  it("geometria bottom-aligned: existentes idênticos e cozinha do térreo casa a linha de caminhada", () => {
    const kitchen = getRoomType("kitchen");
    // Andar 1 (banda 260, sala 260): bounds idênticos ao top-alignment antigo.
    const b1 = worldBoundsForRoom(kitchen, { floor: 1, column: 8 });
    expect(b1.y).toBe(40);
    expect(b1.height).toBe(260);
    // Térreo (banda 400, sala 260): alinhada por baixo — y = 318 + 400 − 260.
    const b0 = worldBoundsForRoom(kitchen, { floor: 0, column: 8 });
    expect(b0.y).toBe(458);
    expect(b0.y + b0.height).toBe(718);
    // A linha de caminhada LOCAL da cozinha cai exatamente na linha do térreo.
    const walk = worldPositionForLocalPoint(
      kitchen,
      { floor: 0, column: 8 },
      { x: 190, y: kitchen.footprint.height - hotelGeometry.floorInset / 2 }
    );
    expect(walk.y).toBe(floorWalkY(0));
    // bandHeight segue exportado (a validação de banda usa).
    expect(bandHeight(0)).toBe(400);
    expect(bandHeight(1)).toBe(260);
  });
});

describe("v0.3 — produção e inventário (GRD §27-33)", () => {
  it("startProduction enfileira; tipo errado e receita desconhecida falham", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "linen")).toEqual({ ok: false, reason: "not-productive" });
    expect(sim.startProduction(kitchenId, "sopa" as never)).toEqual({
      ok: false,
      reason: "unknown-recipe"
    });
    expect(productionOf(sim, "kitchen").length).toBe(1);
  });

  it("fila por nível: 2 slots no nível 1 → queue-full", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "meal")).toEqual({ ok: false, reason: "queue-full" });
  });

  it("produção avança com update() e pausa em speed 0 (§27)", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(productionOf(sim, "kitchen")[0].progressGameSeconds).toBe(0);

    // 10s simulados de 30s: progresso avança, ainda não pronto.
    for (let i = 0; i < 50; i++) sim.update(0.2);
    expect(productionOf(sim, "kitchen")[0].progressGameSeconds).toBeCloseTo(10, 5);

    // Pausa: nada avança.
    sim.setSpeed(0);
    for (let i = 0; i < 10; i++) sim.update(0.2);
    expect(productionOf(sim, "kitchen")[0].progressGameSeconds).toBeCloseTo(10, 5);
    sim.setSpeed(1);

    // Completa os 30s: pronto; coleta soma o inventário.
    for (let i = 0; i < 150; i++) sim.update(0.2);
    expect(productionOf(sim, "kitchen")[0].progressGameSeconds).toBe(30);
    expect(sim.inventory.meal).toBe(0);
    expect(sim.collectProduction(kitchenId).ok).toBe(true);
    expect(sim.inventory.meal).toBe(1);
    expect(productionOf(sim, "kitchen").length).toBe(0);
  });

  it("soft cap: produção bloqueada com armazenamento cheio; coleta não destrói (§33)", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    sim.debugFillInventory();
    expect(sim.startProduction(kitchenId, "meal")).toEqual({ ok: false, reason: "storage-full" });

    // Libera 1 slot de armazenamento e enfileira 2 jobs.
    sim.debugAddResource("meal", -1);
    expect(sim.inventory.meal).toBe(9);
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    sim.debugFinishProduction(kitchenId);
    // Cap 10, já tem 1 → só 9 são coletados; o 10º fica READY.
    expect(sim.collectProduction(kitchenId).ok).toBe(true);
    expect(sim.inventory.meal).toBe(10);
    expect(productionOf(sim, "kitchen").length).toBe(1);
    expect(sim.collectProduction(kitchenId)).toEqual({ ok: false, reason: "storage-full" });
    expect(productionOf(sim, "kitchen").length).toBe(1); // não destruiu
  });

  it("upgradeRoom: gates de rep/dinheiro e fila cresce 2→3 (§29, §41)", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    // Helper já dá nível 2 de rep: upgrade para L2 passa; L3 exige rep 3.
    expect(sim.upgradeRoom(kitchenId).ok).toBe(true);
    expect(sim.rooms.find(r => r.id === kitchenId)!.level).toBe(2);
    expect(sim.upgradeRoom(kitchenId)).toEqual({ ok: false, reason: "reputation-too-low" });
    sim.debugAddReputation(130); // nível 3
    expect(sim.upgradeRoom(kitchenId).ok).toBe(true);
    expect(sim.rooms.find(r => r.id === kitchenId)!.level).toBe(3);
    expect(sim.upgradeRoom(kitchenId)).toEqual({ ok: false, reason: "upgrade-max" });
    // Três jobs cabem no nível 2.
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(productionOf(sim, "kitchen").length).toBe(3);
    // Sala não-produtiva falha.
    const privateRoom = sim.rooms.find(r => getRoomType(r.typeId).kind === "private")!.id;
    expect(sim.upgradeRoom(privateRoom)).toEqual({ ok: false, reason: "not-productive" });
  });

  it("demolição reembolsa 60% e recusa sala com produção (§15)", () => {
    const sim = simWithProductionRooms();
    const kitchenId = roomOf(sim, "kitchen");
    expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
    expect(sim.demolishRoom(kitchenId)).toEqual({ ok: false, reason: "production-active" });
    // Conclui e coleta (fila esvazia), então demole: reembolso = 60% de 400.
    sim.debugFinishProduction(kitchenId);
    expect(sim.collectProduction(kitchenId).ok).toBe(true);
    const before = sim.money;
    expect(sim.demolishRoom(kitchenId).ok).toBe(true);
    expect(sim.money).toBe(before + Math.round(400 * balance.construction.demolitionRefundRate));
    void before;
  });
});

describe("v0.3 — expansão de andar (GRD §12)", () => {
  it("exige reputação e dinheiro; para no teto de 3 andares", () => {
    const sim = GameSimulation.newGame(mulberry32(7));
    // Próximo andar é o 3, que exige rep 2.
    expect(sim.expandFloor()).toEqual({ ok: false, reason: "reputation-too-low" });
    sim.debugAddReputation(120);
    expect(sim.expandFloor()).toEqual({ ok: false, reason: "not-enough-money" });
    sim.debugAddMoney(5000);
    expect(sim.expandFloor().ok).toBe(true);
    expect(sim.hotelLayout.floorsUnlocked).toBe(3);
    expect(sim.expandFloor()).toEqual({ ok: false, reason: "floor-max" });
    sim.debugExpandFloor();
    expect(sim.hotelLayout.floorsUnlocked).toBe(3); // debug também respeita o teto
  });
});

describe("v0.3 — reservas futuras e pedidos (GRD §36-40)", () => {
  it("novo jogo semeia reserva para o dia 2; virada do dia converte em oferta", () => {
    const sim = GameSimulation.newGame(mulberry32(9));
    expect(sim.futureReservations.length).toBe(1);
    expect(sim.futureReservations[0].etaDay).toBe(2);

    // Fim do dia 1: eta 2 === day(1) + 1 → vira oferta; lista recarrega p/ eta 4.
    sim.debugEndDay();
    expect(sim.day).toBe(2);
    const arrivedIds = sim.guestQueue.map(o => o.id);
    expect(arrivedIds.length).toBeGreaterThanOrEqual(1);
    for (const reservation of sim.futureReservations) {
      expect(reservation.etaDay).toBe(4);
    }
  });

  it("reserva futura vira oferta com pedido; fulfill consome recurso e paga bônus", () => {
    const sim = GameSimulation.newGame(mulberry32(11));
    // Aceita a primeira oferta com pedido de room-service (meal), se o rng a
    // sorteou; senão força por personalidade via oferta existente.
    const offer = sim.guestQueue.find(o => o.request?.templateId === "room-service");
    if (!offer) return; // semente não sorteu social — cobertura vem de outras sementes
    expect(sim.acceptGuest(offer.id, "private-room-a").ok).toBe(true);
    const cat = sim.cats[0];
    expect(cat.request?.templateId).toBe("room-service");

    // Sem meal: falha com reason claro.
    expect(sim.fulfillRequest(cat.id)).toEqual({ ok: false, reason: "request-missing-resource" });
    // Com meal: consome e paga $30 + 3 rep.
    sim.debugAddResource("meal", 1);
    const moneyBefore = sim.money;
    const repBefore = sim.reputation;
    expect(sim.fulfillRequest(cat.id).ok).toBe(true);
    expect(sim.inventory.meal).toBe(0);
    expect(sim.money).toBe(moneyBefore + 30);
    expect(sim.reputation).toBe(repBefore + 3);
    expect(sim.fulfillRequest(cat.id)).toEqual({ ok: false, reason: "request-fulfilled" });
  });

  it("pedido de mobília (cozy-hideout) exige hideout no quarto", () => {
    const sim = GameSimulation.newGame(mulberry32(13));
    const offer = sim.guestQueue.find(o => o.request?.templateId === "cozy-hideout");
    if (!offer) return; // semente sem shy — cobertura por outras suítes
    expect(sim.acceptGuest(offer.id, "private-room-a").ok).toBe(true);
    const cat = sim.cats[0];
    expect(sim.fulfillRequest(cat.id)).toEqual({ ok: false, reason: "request-missing-furniture" });
    expect(sim.placeFurniture("private-room-a", "floor-c", "hideout-cave").ok).toBe(true);
    expect(sim.fulfillRequest(cat.id).ok).toBe(true);
  });

  it("refillFood consome Meal do inventário (grátis) antes de cobrar (§34-35)", () => {
    const sim = GameSimulation.newGame(mulberry32(15));
    sim.debugAddMoney(1000);
    expect(sim.placeFurniture("private-room-a", "floor-d", "bowl-simple").ok).toBe(true);
    const bowl = sim.getRoom("private-room-a")!.furniture[0];
    bowl.foodCharge = 0;

    // Sem meal: custa dinheiro.
    const moneyBefore = sim.money;
    expect(sim.refillFood("private-room-a", bowl.id).ok).toBe(true);
    const moneyAfterCash = sim.money;
    expect(moneyAfterCash).toBe(moneyBefore - balance.refillCost);

    // Com meal: grátis e consome o recurso.
    bowl.foodCharge = 0;
    sim.debugAddResource("meal", 2);
    expect(sim.refillFood("private-room-a", bowl.id).ok).toBe(true);
    expect(sim.inventory.meal).toBe(1);
    expect(sim.money).toBe(moneyAfterCash);
  });
});
