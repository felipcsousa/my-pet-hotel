// Stress (GRD §23, §114): o shape-alvo ampliado — 20 gatos · 20 salas ·
// 50 móveis · 3 andares — rodando ~120s simulados (600 ticks de 0.2s).
// Sanidade dupla: invariantes numéricas sob carga (nada de NaN/Infinity,
// tudo em faixa, currentRoomId sempre apontando para instância existente)
// e desempenho da lógica pura (a rodada inteira em < 10s de relógio).

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { getFurnitureDefinition } from "../src/data/furniture";
import { getRoomType } from "../src/data/roomTypes";
import { mulberry32 } from "../src/simulation/rng";
import type { CatState, FurnitureCategory } from "../src/types/game";

const STEP = 0.2;
const TOTAL_TICKS = 600; // 120s simulados (< 1 dia: nenhum checkout)
const SAMPLE_EVERY = 20; // amostra invariantes a cada 20 ticks (4s simulados)
const PERF_BUDGET_MS = 10_000;

const NEED_FIELDS = ["hunger", "energy", "fun", "stress", "satisfaction"] as const;

/** Rotação determinística de móveis nível 1 (reputação 1 já desbloqueia todos). */
const FLOOR_ROTATION = [
  "bed-basic",
  "toy-ball",
  "bowl-simple",
  "hideout-box",
  "scratcher-small"
] as const;
const WALL_DECOR = "decor-rug";

function finiteInRange(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

/**
 * Hotel-alvo: o layout inicial (4 salas em 2 andares × 8 colunas) mais 16
 * instâncias via debugBuildRoom — 8 quartos no andar 2, 4 quartos nas colunas
 * novas (8-15) do andar 1 e 2 áreas nas colunas novas do térreo, mais as 2
 * salas produtivas. O grid é alargado para 16/20 colunas (mesma técnica do
 * mutante direto de hotelLayout usada em GameSimulation.test).
 */
function buildTargetHotel(): GameSimulation {
  const sim = GameSimulation.newGame(mulberry32(42));
  sim.debugSetLayoutBounds(3, 16);

  // v0.3 §62: 2 salas produtivas no shape de stress, com filas rodando —
  // construídas DEPOIS do plano, nas colunas 16-19 (reservadas abaixo).
  const plan: Array<[typeId: string, floor: number, column: number]> = [
    ["private-room", 2, 0],
    ["private-room", 2, 2],
    ["private-room", 2, 4],
    ["private-room", 2, 6],
    ["private-room", 2, 8],
    ["private-room", 2, 10],
    ["private-room", 2, 12],
    ["private-room", 2, 14],
    ["private-room", 1, 8],
    ["private-room", 1, 10],
    ["private-room", 1, 12],
    ["private-room", 1, 14],
    ["common-area", 0, 8],
    ["service-area", 0, 12]
  ];
  for (const [typeId, floor, column] of plan) {
    expect(sim.debugBuildRoom(typeId, floor, column)).toEqual({ ok: true });
  }
  // Salas produtivas nas colunas reservadas (16-19 do andar 1).
  sim.debugSetLayoutBounds(3, 20);
  expect(sim.debugBuildRoom("kitchen", 1, 16)).toEqual({ ok: true });
  expect(sim.debugBuildRoom("laundry", 1, 18)).toEqual({ ok: true });
  const kitchenId = sim.rooms.find(r => r.typeId === "kitchen")!.id;
  const laundryId = sim.rooms.find(r => r.typeId === "laundry")!.id;
  expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
  expect(sim.startProduction(kitchenId, "meal").ok).toBe(true);
  expect(sim.startProduction(laundryId, "linen").ok).toBe(true);
  // 4 salas iniciais + 14 do plano + 2 produtivas.
  expect(sim.rooms).toHaveLength(20);
  expect(new Set(sim.rooms.map(r => r.placement.floor))).toEqual(new Set([0, 1, 2]));
  return sim;
}

function furnitureCount(sim: GameSimulation): number {
  return sim.rooms.reduce((total, room) => total + room.furniture.length, 0);
}

/**
 * Mobília até o alvo via placeFurniture (compra pública paga com
 * debugAddMoney): percorre os slots de cada sala preenchendo com a rotação
 * nível 1 respeitando a categoria aceita pelo slot.
 */
function furnishTo(sim: GameSimulation, target: number): void {
  sim.debugAddMoney(1e9); // placeFurniture cobra — o debug cobre tudo
  let rotation = 0;
  for (const room of sim.rooms) {
    if (furnitureCount(sim) >= target) break;
    if (!room.unlocked) continue; // nenhum unlocked:false nesta build, mas o guard fica
    const type = getRoomType(room.typeId);
    for (const slot of type.furnitureSlots) {
      if (furnitureCount(sim) >= target) break;
      if (room.furniture.some(f => f.slotId === slot.id)) continue;

      let definitionId: string = WALL_DECOR;
      if (!slot.accepts.includes("decor")) {
        for (let i = 0; i < FLOOR_ROTATION.length; i++) {
          const candidate = FLOOR_ROTATION[(rotation + i) % FLOOR_ROTATION.length];
          const category = getFurnitureDefinition(candidate)!.category;
          if (slot.accepts.includes(category as FurnitureCategory)) {
            rotation += i + 1;
            definitionId = candidate;
            break;
          }
        }
      }
      expect(sim.placeFurniture(room.id, slot.id, definitionId)).toEqual({ ok: true });
    }
  }
  expect(furnitureCount(sim)).toBe(target); // 2 tigelas da cozinha + 48 colocados
}

/** Popula 20 gatos: 4 hóspedes reais no andar 2 (força escadas entre os 3
    andares) + 16 do spawn de stress morando na área comum. */
function populateCats(sim: GameSimulation): void {
  sim.debugSpawnGuest();
  sim.debugSpawnGuest(); // 2 do newGame + 2 = 4 ofertas
  const floor2 = sim.rooms.filter(
    r => r.placement.floor === 2 && getRoomType(r.typeId).kind === "private"
  );
  expect(floor2.length).toBeGreaterThanOrEqual(4);
  for (const room of floor2.slice(0, 4)) {
    const offer = sim.guestQueue[0];
    expect(sim.acceptGuest(offer.id, room.id)).toEqual({ ok: true });
  }
  sim.debugStressTestSpawn(16);
  expect(sim.cats).toHaveLength(20);
}

/** Checa as invariantes numéricas do tick amostrado. */
function assertInvariants(sim: GameSimulation, roomIds: Set<string>): void {
  for (const room of sim.rooms) {
    expect(finiteInRange(room.hygiene), `higiene de ${room.id}: ${room.hygiene}`).toBe(true);
  }
  for (const cat of sim.cats) {
    for (const field of NEED_FIELDS) {
      expect(finiteInRange(cat[field]), `${cat.id}.${field}: ${cat[field]}`).toBe(true);
    }
    // Invariante do movimento: a sala FÍSICA sempre existe; viagem em curso
    // tem destino existente e progresso finito em [0,1].
    expect(roomIds.has(cat.currentRoomId), `${cat.id} em sala fantasma`).toBe(true);
    if (cat.movement) {
      expect(roomIds.has(cat.movement.toRoomId), `destino de ${cat.id} sumiu`).toBe(true);
      expect(
        finiteInRange(cat.movement.progress),
        `progress de ${cat.id}: ${cat.movement.progress}`
      ).toBe(true);
    }
  }
}

describe("Stress — 20 gatos · 20 salas · 50 móveis · 3 andares (GRD §23)", () => {
  it("roda 600 ticks (120s) com invariantes intactas e dentro do orçamento de tempo", () => {
    const sim = buildTargetHotel();
    furnishTo(sim, 50);
    populateCats(sim);

    // Nenhuma sala é construída/demolida durante a rodada: o set é estável.
    const roomIds = new Set(sim.rooms.map(r => r.id));

    const started = performance.now();
    let samples = 0;
    for (let tick = 1; tick <= TOTAL_TICKS; tick++) {
      sim.update(STEP);
      if (tick % SAMPLE_EVERY !== 0) continue;
      samples++;
      assertInvariants(sim, roomIds);
      // 120s < dayDurationSeconds e estadias de 9999 dias: população fixa.
      expect(sim.cats).toHaveLength(20);
    }
    const elapsed = performance.now() - started;

    expect(samples).toBe(TOTAL_TICKS / SAMPLE_EVERY);
    // Sanity do fim da rodada: ninguém divergiu mesmo depois de 120s.
    assertInvariants(sim, roomIds);
    expect(elapsed).toBeLessThan(PERF_BUDGET_MS);
  });

  it("é determinístico: mesma seed produz o mesmo estado final", () => {
    const run = (): { cats: CatState[]; hygiene: number[] } => {
      const sim = buildTargetHotel();
      furnishTo(sim, 50);
      populateCats(sim);
      for (let tick = 0; tick < TOTAL_TICKS; tick++) sim.update(STEP);
      return {
        cats: sim.cats.map(cat => ({ ...cat, movement: cat.movement ? { ...cat.movement } : null })),
        hygiene: sim.rooms.map(r => r.hygiene)
      };
    };
    const a = run();
    const b = run();
    expect(b.cats).toEqual(a.cats);
    expect(b.hygiene).toEqual(a.hygiene);
  });
});
