// EconomyProbes — probes headless multi-seed (Fase 12 da auditoria de
// economia). Nada de Phaser: as estratégias jogam 12 dias pela API pública da
// GameSimulation com políticas determinísticas (nenhum Math.random — tudo
// derivado do estado + seed), e os guards codificam os guardrails do produto:
//   · jogador cuidadoso (catAware) supera o naive;
//   · planejamento (reserva → produção) cumpre MAIS pedidos;
//   · Caretaker economiza atenção (menos ações) SEM imprimir dinheiro;
//   · produção puxada por demanda tem pouco desperdício.

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { balance } from "../src/data/balance";
import { getFurnitureDefinition } from "../src/data/furniture";
import { getRequestTemplate } from "../src/data/requests";
import { getRoomType, roomBuildQuote } from "../src/data/roomTypes";
import { computePersonalityFit, computeRoomAttributes } from "../src/simulation/Room";
import { mulberry32 } from "../src/simulation/rng";
import type { SimulationEvent } from "../src/types/game";

// =============================================================================
// Harness
// =============================================================================

type Strategy = "naive" | "catAware" | "planner" | "caretaker";

const SEEDS = [11, 23, 47, 89];
const DAYS = 12;
const ACT_EVERY_TICKS = 5; // o "jogador" age a cada 1s de jogo

interface Metrics {
  seed: number;
  strategy: Strategy;
  cashByDay: number[];
  revenue: number;
  repGained: number;
  stars: number[];
  checkouts: number;
  dayL2: number | null;
  dayL3: number | null;
  refillsCash: number;
  refillsWithMeal: number;
  mealsProduced: number;
  linenProduced: number;
  mealsConsumed: number;
  linenConsumed: number;
  requestsOffered: number;
  requestsFulfilled: number;
  jobsStarted: number;
  cleanActions: number;
  actions: number;
  occupiedRoomSeconds: number;
  kitchenBuiltDay: number | null;
  laundryBuiltDay: number | null;
  mvpDay: number | null;
}

function newMetrics(seed: number, strategy: Strategy): Metrics {
  return {
    seed, strategy, cashByDay: [], revenue: 0, repGained: 0, stars: [], checkouts: 0,
    dayL2: null, dayL3: null, refillsCash: 0, refillsWithMeal: 0, mealsProduced: 0,
    linenProduced: 0, mealsConsumed: 0, linenConsumed: 0, requestsOffered: 0,
    requestsFulfilled: 0, jobsStarted: 0, cleanActions: 0, actions: 0,
    occupiedRoomSeconds: 0, kitchenBuiltDay: null, laundryBuiltDay: null, mvpDay: null
  };
}

interface RunState {
  furnished: Set<string>;
  seenRequestIds: Set<string>;
  lastDay: number;
  tick: number;
  prevMeal: number;
  prevLinen: number;
}

function runProbe(seed: number, strategy: Strategy): Metrics {
  const sim = GameSimulation.newGame(mulberry32(seed));
  const m = newMetrics(seed, strategy);
  const state: RunState = { furnished: new Set(), seenRequestIds: new Set(), lastDay: 1, tick: 0, prevMeal: 0, prevLinen: 0 };

  sim.subscribe((event: SimulationEvent) => {
    switch (event.type) {
      case "cat-checked-out":
        m.revenue += event.result.revenue;
        m.repGained += event.result.reputationGain;
        m.stars.push(event.result.stars);
        m.checkouts += 1;
        break;
      case "production-collected":
        if (event.resourceId === "meal") m.mealsProduced += event.amount;
        else m.linenProduced += event.amount;
        break;
      case "production-started":
        m.jobsStarted += 1;
        break;
      case "request-fulfilled":
        m.requestsFulfilled += 1;
        break;
      case "mvp-completed":
        m.mvpDay = sim.day;
        break;
    }
  });

  const simAny = sim as unknown as { _inventory: { meal: number; linen: number } };

  // ---------------------------------------------------------------------------
  // Ações de manhã (ofertas novas + planejamento do dia)
  // ---------------------------------------------------------------------------
  const morning = (): void => {
    m.cashByDay.push(sim.money);

    // Novos pedidos visíveis (ofertas + reservas) para a métrica de demanda.
    for (const offer of sim.guestQueue) {
      if (offer.request && !state.seenRequestIds.has(offer.id)) {
        state.seenRequestIds.add(offer.id);
        m.requestsOffered += 1;
      }
    }
    for (const reservation of sim.futureReservations) {
      if (reservation.request && !state.seenRequestIds.has(reservation.id)) {
        state.seenRequestIds.add(reservation.id);
        m.requestsOffered += 1;
      }
    }

    // Construção: cozinhas/lavanderias (planner/caretaker) e o CRESCIMENTO do
    // hotel (quartos 3/4 — o arco 2→4; tudo via roomBuildQuote, a regra real).
    if (strategy !== "naive") {
      const count = sim.privateRoomCount();
      const quote = roomBuildQuote(getRoomType("private-room"), count);
      const column = count === 2 ? 4 : 6; // col 4-5 e 6-7 do andar 1
      if (
        quote.buildable &&
        sim.reputationLevel() >= quote.requiredReputationLevel &&
        sim.money >= quote.cost + 250 &&
        !sim.rooms.some(r => r.placement.column === column && r.placement.floor === 1)
      ) {
        if (sim.buildRoom("private-room", 1, column).ok) m.actions += 1;
      }
    }
    if (strategy === "planner" || strategy === "caretaker") {
      if (!sim.rooms.some(r => r.typeId === "kitchen") && sim.day >= 2 && sim.money >= 600) {
        if (sim.buildRoom("kitchen", 0, 8).ok) {
          m.actions += 1;
          m.kitchenBuiltDay = sim.day;
        }
      }
      if (
        !sim.rooms.some(r => r.typeId === "laundry") &&
        sim.reputationLevel() >= 2 &&
        sim.money >= 600
      ) {
        if (sim.buildRoom("laundry", 0, 10).ok) {
          m.actions += 1;
          m.laundryBuiltDay = sim.day;
        }
      }
      if (strategy === "caretaker" && !sim.caretaker.hired && sim.reputationLevel() >= 2 && sim.money >= 250) {
        if (sim.hireCaretaker().ok) m.actions += 1;
      }
    }

    // Aceitar hóspedes (política por estratégia).
    if (strategy === "naive") {
      for (const offer of [...sim.guestQueue]) {
        const room = sim.freePrivateRooms()[0];
        if (!room) break;
        if (sim.acceptGuest(offer.id, room).ok) {
          m.actions += 1;
          furnish(sim, room, offer.cat.personalityId, false, state, m);
        }
      }
    } else {
      // catAware/planner/caretaker: pareia oferta↔quarto por fit + pedido servível.
      const assignments = chooseAssignments(sim, strategy);
      for (const { offer, room } of assignments) {
        if (sim.acceptGuest(offer.id, room).ok) {
          m.actions += 1;
          furnish(sim, room, offer.cat.personalityId, true, state, m);
        }
      }
    }

    // Produção puxada por demanda (planner/caretaker).
    if (strategy === "planner" || strategy === "caretaker") planProduction(sim, m);
  };

  // ---------------------------------------------------------------------------
  // Ações reativas (1× por segundo de jogo)
  // ---------------------------------------------------------------------------
  const actionTick = (): void => {
    // ocupação em quartos-dia (para receita/room-day)
    m.occupiedRoomSeconds += sim.rooms.filter(r => r.occupantCatId !== null).length;

    // Coleta sempre que houver algo pronto (planner/caretaker).
    if (strategy === "planner" || strategy === "caretaker") {
      for (const room of sim.rooms) {
        if (room.production.some(j => j.progressGameSeconds >= j.durationGameSeconds)) {
          if (sim.collectProduction(room.id).ok) m.actions += 1;
        }
      }
    }

    // Comida.
    if (strategy !== "caretaker" || !sim.caretaker.hired) {
      const threshold = strategy === "naive" ? 0 : 1; // naive só reage à tigela VAZIA
      for (const room of sim.rooms) {
        if (room.occupantCatId === null) continue;
        for (const f of room.furniture) {
          const def = getFurnitureDefinition(f.definitionId);
          if (def?.category !== "food") continue;
          if ((f.foodCharge ?? 0) <= threshold) {
            refillAndCount(sim, room.id, f.id, m);
          }
        }
      }
      // gato com fome alta e tigela vazia na casa dele: reage (naive incluído)
      for (const cat of sim.cats) {
        if (cat.hunger < 80) continue;
        const home = sim.rooms.find(r => r.id === cat.homeRoomId);
        if (!home) continue;
        for (const f of home.furniture) {
          const def = getFurnitureDefinition(f.definitionId);
          if (def?.category === "food" && (f.foodCharge ?? 0) <= 0) {
            refillAndCount(sim, home.id, f.id, m);
          }
        }
      }
    }

    // Limpeza.
    if (strategy !== "caretaker" || !sim.caretaker.hired) {
      const threshold = strategy === "naive" ? balance.caretakerHygieneCriticalThreshold : 40;
      for (const room of sim.rooms) {
        if (room.occupantCatId === null) continue;
        if (room.hygiene < threshold) {
          if (sim.cleanRoom(room.id).ok) {
            m.cleanActions += 1;
            m.actions += 1;
          }
        }
      }
    }

    // Atender pedidos (catAware/planner/caretaker).
    if (strategy !== "naive") {
      for (const cat of sim.cats) {
        if (!cat.request || cat.request.fulfilled) continue;
        const template = getRequestTemplate(cat.request.templateId);
        if (template.furnitureCategory) {
          const home = sim.rooms.find(r => r.id === cat.homeRoomId);
          if (!home) continue;
          const has = home.furniture.some(
            f => getFurnitureDefinition(f.definitionId)?.category === template.furnitureCategory
          );
          if (!has) {
            // compra o ambiental barato no primeiro slot livre compatível
            const slot = freeFloorSlot(sim, home.id);
            if (slot && sim.money >= 60) {
              sim.placeFurniture(home.id, slot, "hideout-box");
            }
          }
        }
        if (sim.fulfillRequest(cat.id).ok) m.actions += 1;
      }
    }

    // Consumo de inventário desde o último tick (por quem for: pedido, refill
    // manual ou do caretaker — tudo é "uso com propósito").
    if (simAny._inventory.meal < state.prevMeal) m.mealsConsumed += state.prevMeal - simAny._inventory.meal;
    if (simAny._inventory.linen < state.prevLinen) m.linenConsumed += state.prevLinen - simAny._inventory.linen;
    state.prevMeal = simAny._inventory.meal;
    state.prevLinen = simAny._inventory.linen;
  };

  // Loop principal.
  while (sim.day <= DAYS) {
    sim.update(balance.simulationStep);
    state.tick += 1;
    if (sim.day > state.lastDay) {
      state.lastDay = sim.day;
      morning();
    }
    if (state.tick % ACT_EVERY_TICKS === 0) actionTick();
    const level = sim.reputationLevel();
    if (level >= 2 && m.dayL2 === null) m.dayL2 = sim.day;
    if (level >= 3 && m.dayL3 === null) m.dayL3 = sim.day;
  }
  m.cashByDay.push(sim.money);
  m.occupiedRoomSeconds += 0;
  return m;
}

// -----------------------------------------------------------------------------
// Helpers de política
// -----------------------------------------------------------------------------

function furnish(
  sim: GameSimulation,
  roomId: string,
  personalityId: string,
  attentive: boolean,
  state: RunState,
  m: Metrics
): void {
  if (state.furnished.has(roomId)) return;
  state.furnished.add(roomId);
  // Kit base: tigela + cama. O terceiro slot depende do hóspede (jogador
  // atento lê a personalidade; naive não mobilia nada além do básico).
  const kit: Array<[string, string]> = [
    ["floor-d", "bowl-simple"],
    ["floor-c", "bed-basic"]
  ];
  if (attentive) {
    // Slot restante lê o hóspede: tímido recebe o esconderijo (pedido
    // ambiental dele); todo o resto ganha brinquedo (fun é a necessidade que
    // mais aperta). Tigela + cama são o piso de dignidade de qualquer quarto.
    if (personalityId === "shy") {
      kit.push(["floor-e", "hideout-box"]);
    } else {
      kit.push(["floor-e", "toy-ball"]);
    }
  }
  for (const [slot, definition] of kit) {
    if (sim.placeFurniture(roomId, slot, definition).ok) m.actions += 1;
  }
}

function refillAndCount(sim: GameSimulation, roomId: string, furnitureId: string, m: Metrics): void {
  const meals = sim.inventory.meal;
  const money = sim.money;
  if (sim.refillFood(roomId, furnitureId).ok) {
    m.actions += 1;
    if (sim.money < money) m.refillsCash += 1;
    else if (sim.inventory.meal < meals) m.refillsWithMeal += 1;
  }
}

function freeFloorSlot(sim: GameSimulation, roomId: string): string | null {
  const room = sim.getRoom(roomId);
  if (!room) return null;
  // slots de piso do quarto privativo aceitam hideout, nesta ordem de preferência
  for (const slotId of ["floor-e", "floor-c", "floor-d"]) {
    const occupied = room.furniture.some(f => f.slotId === slotId);
    if (!occupied) return slotId;
  }
  return null;
}

/** Pareamento guloso oferta↔quarto por fit + pedido servível + preço. */
function chooseAssignments(
  sim: GameSimulation,
  strategy: Strategy
): Array<{ offer: { id: string; cat: { personalityId: string } }; room: string }> {
  const freeRooms = sim.freePrivateRooms();
  const scored = sim.guestQueue.map(offer => {
    let score = offer.basePaymentPerDay / 10;
    if (offer.request && strategy !== "naive") score += 5;
    return { offer, score };
  }).sort((a, b) => b.score - a.score);

  const assignments: Array<{ offer: { id: string; cat: { personalityId: string } }; room: string }> = [];
  const usedRooms = new Set<string>();
  for (const { offer } of scored) {
    let bestRoom: string | null = null;
    let bestFit = -1;
    for (const room of freeRooms) {
      if (usedRooms.has(room)) continue;
      const state = sim.getRoom(room)!;
      const fit = computePersonalityFit(offer.cat.personalityId, computeRoomAttributes(state));
      if (fit > bestFit) {
        bestFit = fit;
        bestRoom = room;
      }
    }
    if (bestRoom) {
      usedRooms.add(bestRoom);
      assignments.push({ offer: { id: offer.id, cat: { personalityId: offer.cat.personalityId } }, room: bestRoom });
    }
  }
  return assignments;
}

/** Produção puxada por demanda: nada de fila cheia por hábito. */
function planProduction(sim: GameSimulation, m: Metrics): void {
  const demand = { meal: 0, linen: 0 };
  const sources = [...sim.guestQueue, ...sim.futureReservations];
  for (const source of sources) {
    if (source.request && !source.request.fulfilled) {
      const template = getRequestTemplate(source.request.templateId);
      if (template.resource) demand[template.resource] += template.resourceAmount;
    }
  }
  for (const cat of sim.cats) {
    if (cat.request && !cat.request.fulfilled) {
      const template = getRequestTemplate(cat.request.templateId);
      if (template.resource) demand[template.resource] += template.resourceAmount;
    }
  }

  for (const room of sim.rooms) {
    const recipeId = room.typeId === "kitchen" ? "meal" : room.typeId === "laundry" ? "linen" : null;
    if (!recipeId) continue;
    const resource = recipeId as "meal" | "linen";
    const inFlight = room.production.length;
    // Refeições têm folga de buffer: o Caretaker consome do inventário ao
    // automatizar recargas — sem estoque, a automação passa a pagar em cash.
    const buffer = resource === "meal" ? 3 : 0;
    const pending = demand[resource] + buffer - sim.inventory[resource] - inFlight;
    const slots = balance.production.queueSlotsByLevel[room.level as 1 | 2 | 3];
    for (let i = 0; i < Math.min(pending, slots - inFlight); i++) {
      if (sim.startProduction(room.id, resource).ok) m.actions += 1;
    }
  }
}

// =============================================================================
// Resultados agregados + guards do produto
// =============================================================================

function average(runs: Metrics[], pick: (m: Metrics) => number): number {
  return runs.reduce((total, m) => total + pick(m), 0) / runs.length;
}

function meanStars(m: Metrics): number {
  return m.stars.length > 0 ? m.stars.reduce((a, b) => a + b, 0) / m.stars.length : 0;
}

function finalCash(m: Metrics): number {
  return m.cashByDay[m.cashByDay.length - 1];
}

describe("EconomyProbes — 4 estratégias × seeds (12 dias)", () => {
  const runs = new Map<Strategy, Metrics[]>();
  for (const strategy of ["naive", "catAware", "planner", "caretaker"] as Strategy[]) {
    runs.set(strategy, SEEDS.map(seed => runProbe(seed, strategy)));
  }

  const by = (strategy: Strategy) => runs.get(strategy)!;
  const table = (): void => {
    for (const strategy of ["naive", "catAware", "planner", "caretaker"] as Strategy[]) {
      const rs = by(strategy);
      console.log(`\n=== ${strategy} ===`);
      console.table({
        cashFinal: Math.round(average(rs, finalCash)),
        checkouts: average(rs, m => m.checkouts).toFixed(1),
        avgStars: average(rs, meanStars).toFixed(2),
        revenue: Math.round(average(rs, m => m.revenue)),
        repGained: average(rs, m => m.repGained).toFixed(0),
        dayL2: average(rs, m => m.dayL2 ?? DAYS + 1).toFixed(1),
        dayL3: average(rs, m => m.dayL3 ?? DAYS + 1).toFixed(1),
        refillCash: average(rs, m => m.refillsCash).toFixed(1),
        refillsWithMeal: average(rs, m => m.refillsWithMeal).toFixed(1),
        mealsProduced: average(rs, m => m.mealsProduced).toFixed(1),
        mealsConsumed: average(rs, m => m.mealsConsumed).toFixed(1),
        linenProduced: average(rs, m => m.linenProduced).toFixed(1),
        linenConsumed: average(rs, m => m.linenConsumed).toFixed(1),
        requestsOffered: average(rs, m => m.requestsOffered).toFixed(1),
        requestsFulfilled: average(rs, m => m.requestsFulfilled).toFixed(1),
        jobsStarted: average(rs, m => m.jobsStarted).toFixed(1),
        cleanActions: average(rs, m => m.cleanActions).toFixed(1),
        playerActions: average(rs, m => m.actions).toFixed(1),
        kitchenDay: average(rs, m => m.kitchenBuiltDay ?? 0).toFixed(1),
        laundryDay: average(rs, m => m.laundryBuiltDay ?? 0).toFixed(1)
      });
    }
  };

  it("jogador cuidadoso supera o naive (estrelas e caixa)", () => {
    table();
    const naiveStars = average(by("naive"), meanStars);
    const catAwareStars = average(by("catAware"), meanStars);
    expect(catAwareStars).toBeGreaterThan(naiveStars);
    expect(average(by("catAware"), finalCash)).toBeGreaterThan(average(by("naive"), finalCash));
  });

  it("planejamento com produção cumpre MAIS pedidos que jogar no escuro", () => {
    expect(average(by("planner"), m => m.requestsFulfilled)).toBeGreaterThan(
      average(by("catAware"), m => m.requestsFulfilled)
    );
  });

  it("produção é puxada por demanda: pouco desperdício no planner", () => {
    const produced = average(by("planner"), m => m.mealsProduced + m.linenProduced);
    const consumed = average(by("planner"), m => m.mealsConsumed + m.linenConsumed);
    if (produced > 0) {
      // aceitável guardar até ~1 pedido de folga; spam de produção falharia aqui
      expect(consumed / produced).toBeGreaterThan(0.6);
    }
  });

  it("Caretaker economiza atenção SEM virar impressora de dinheiro", () => {
    // Mesmas regras de refill: caixa do caretaker não dispara vs planner.
    const plannerCash = average(by("planner"), finalCash);
    const caretakerCash = average(by("caretaker"), finalCash);
    expect(caretakerCash).toBeLessThan(plannerCash + 150);
    // …e o jogador-equivalente aperta MUITOS menos botões.
    expect(average(by("caretaker"), m => m.actions)).toBeLessThan(
      average(by("planner"), m => m.actions) - 5
    );
  });
});
