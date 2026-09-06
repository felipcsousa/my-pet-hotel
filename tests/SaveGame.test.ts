import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { balance } from "../src/data/balance";

const rng = () => 0.5;

function buildSave() {
  const sim = GameSimulation.newGame(rng);
  sim.debugAddReputation(120);
  sim.debugAddMoney(200);
  sim.placeFurniture("room-1", "floor-d", "bowl-simple");
  sim.placeFurniture("common-area", "floor-1", "toy-ball");
  sim.acceptGuest(sim.guestQueue[0].id, "room-1");
  for (let i = 0; i < 50; i++) sim.update(0.2); // 10s: gato em ação
  return { sim, save: sim.toSave() };
}

describe("SaveGame — round-trip (TDD §64-67)", () => {
  it("preserva day, money, reputation, cats, rooms, furniture e caretaker", () => {
    const { sim, save } = buildSave();
    const restored = GameSimulation.fromSave(save);

    expect(restored.day).toBe(sim.day);
    expect(restored.money).toBe(sim.money);
    expect(restored.reputation).toBe(sim.reputation);
    expect(restored.normalizedDayTime).toBeCloseTo(sim.normalizedDayTime, 10);

    // Gatos preservados campo a campo.
    expect(restored.cats.length).toBe(sim.cats.length);
    for (let i = 0; i < sim.cats.length; i++) {
      expect(restored.cats[i]).toEqual(sim.cats[i]);
    }

    // Salas e mobília preservadas.
    expect(restored.rooms).toEqual(sim.rooms);

    // Ofertas e caretaker preservados.
    expect(restored.guestQueue).toEqual(sim.guestQueue);
    expect(restored.caretaker.hired).toBe(sim.caretaker.hired);
  });

  it("sobrevive a JSON.stringify/parse", () => {
    const { save } = buildSave();
    const parsed = JSON.parse(JSON.stringify(save)) as typeof save;
    const restored = GameSimulation.fromSave(parsed);
    expect(restored.day).toBe(save.day);
    expect(restored.money).toBe(save.money);
    expect(restored.cats.length).toBe(save.cats.length);
  });

  it("simulação continua rodando após o load", () => {
    const { save } = buildSave();
    const restored = GameSimulation.fromSave(save);
    expect(() => {
      for (let i = 0; i < 100; i++) restored.update(0.2);
    }).not.toThrow();
    expect(restored.cats.length).toBeGreaterThan(0);
  });

  it("preserva estatísticas e mvpCompleted", () => {
    const sim = GameSimulation.newGame(rng);
    sim.debugAddReputation(250);
    sim.debugUnlockAllRooms();
    for (let i = 0; i < 12; i++) {
      for (const offer of [...sim.guestQueue]) {
        const room = sim.rooms.find(
          r => r.unlocked && r.occupantCatId === null && r.id !== "common-area" && r.id !== "service-area"
        );
        if (room) sim.acceptGuest(offer.id, room.id);
      }
      sim.debugEndDay();
    }
    const save = sim.toSave();
    expect(save.mvpCompleted).toBe(true);
    expect(save.completedStays).toBeGreaterThanOrEqual(balance.mvpRequiredStays);

    const restored = GameSimulation.fromSave(save);
    expect(restored.day).toBe(save.day);
    // Revalida round-trip completo das estatísticas.
    expect(GameSimulation.fromSave(save).toSave()).toEqual(save);
  });

  it("revalida o shape e rejeita saves corrompidos", () => {
    const { save } = buildSave();
    expect(() => GameSimulation.fromSave({} as never)).toThrow();
    expect(() => GameSimulation.fromSave(null as never)).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, version: 2 as unknown as 1 })).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, cats: "oops" as never })).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, rooms: [{ id: "room-1" }] as never })).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, money: "muito" as never })).toThrow();
  });

  it("validador endurecido: definitionId desconhecido e roomId inválido falham na fronteira", () => {
    const { save } = buildSave();

    const unknownFurniture = JSON.parse(JSON.stringify(save));
    unknownFurniture.rooms[0].furniture[0].definitionId = "furniture-fantasma";
    expect(() => GameSimulation.fromSave(unknownFurniture)).toThrow();

    const badCatRoom = JSON.parse(JSON.stringify(save));
    badCatRoom.cats[0].roomId = "room-99";
    expect(() => GameSimulation.fromSave(badCatRoom)).toThrow();
  });

  it("save legado sem stayDaysTotal é rejeitado (campo obrigatório no CatState)", () => {
    const { save } = buildSave();
    const legacy = JSON.parse(JSON.stringify(save));
    delete legacy.cats[0].stayDaysTotal;
    expect(() => GameSimulation.fromSave(legacy)).toThrow();
  });

  it("preserva stayDaysTotal e navPointId no round-trip (P0-1/P0-5)", () => {
    const { sim, save } = buildSave();
    expect(save.cats[0].stayDaysTotal).toBe(sim.cats[0].stayDaysTotal);
    expect(save.cats[0].navPointId).toBe(sim.cats[0].navPointId);

    const restored = GameSimulation.fromSave(save);
    expect(restored.cats[0].stayDaysTotal).toBe(sim.cats[0].stayDaysTotal);
    expect(restored.cats[0].navPointId).toBe(sim.cats[0].navPointId);
  });
});
