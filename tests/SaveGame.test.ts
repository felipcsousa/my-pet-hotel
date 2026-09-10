import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import { balance } from "../src/data/balance";
import { validateInvariants, validateSave } from "../src/simulation/save/SaveSchema";
import { getRoomType } from "../src/data/roomTypes";

const rng = () => 0.5;

function buildSave() {
  const sim = GameSimulation.newGame(rng);
  sim.debugAddReputation(120);
  sim.debugAddMoney(200);
  sim.placeFurniture("private-room-a", "floor-d", "bowl-simple");
  sim.placeFurniture("common-area-a", "floor-1", "toy-ball");
  sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
  for (let i = 0; i < 50; i++) sim.update(0.2); // 10s: gato em ação
  return { sim, save: sim.toSave() };
}

describe("SaveGame — round-trip (TDD §64-67)", () => {
  it("preserva day, money, reputation, cats, layout, furniture e caretaker", () => {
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

    // Layout e mobília preservados (instâncias, placement, unlock override).
    expect(restored.rooms).toEqual(sim.rooms);

    // Ofertas e caretaker preservados.
    expect(restored.guestQueue).toEqual(sim.guestQueue);
    expect(restored.caretaker.hired).toBe(sim.caretaker.hired);
  });

  it("toSave→fromSave→toSave reproduz os campos-chave (deep equality)", () => {
    const { save } = buildSave();
    const roundTripped = GameSimulation.fromSave(save).toSave();
    expect(roundTripped.version).toBe(4);
    expect(roundTripped.clock).toEqual(save.clock);
    expect(roundTripped.money).toBe(save.money);
    expect(roundTripped.reputation).toBe(save.reputation);
    expect(roundTripped.hotelLayout).toEqual(save.hotelLayout);
    expect(roundTripped.guestQueue).toEqual(save.guestQueue);
    expect(roundTripped.statistics).toEqual(save.statistics);
    expect(roundTripped.caretaker).toEqual(save.caretaker);
    for (let i = 0; i < save.cats.length; i++) {
      const original = save.cats[i];
      const cycled = roundTripped.cats[i];
      expect(cycled.homeRoomId).toBe(original.homeRoomId);
      expect(cycled.currentRoomId).toBe(original.currentRoomId);
      expect(cycled.currentAction).toBe(original.currentAction);
      expect(cycled.actionPhase).toBe(original.actionPhase);
      expect(cycled.actionTargetId).toBe(original.actionTargetId);
      expect(cycled.navPointId).toBe(original.navPointId);
      expect(cycled.movement?.toRoomId ?? null).toBe(original.movement?.toRoomId ?? null);
      // tempo restante recomputado de duration × (1 − progress)
      if (original.movement) {
        expect(cycled.actionTimeRemaining).toBeCloseTo(original.actionTimeRemaining, 5);
      }
    }
  });

  it("sobrevive a JSON.stringify/parse", () => {
    const { save } = buildSave();
    const parsed = JSON.parse(JSON.stringify(save)) as typeof save;
    const restored = GameSimulation.fromSave(parsed);
    expect(restored.day).toBe(save.clock.day);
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
    expect(sim.debugBuildRoom("private-room", 1, 4).ok).toBe(true);
    expect(sim.debugBuildRoom("private-room", 1, 6).ok).toBe(true);
    for (let i = 0; i < 12; i++) {
      for (const offer of [...sim.guestQueue]) {
        const room = sim.rooms.find(
          r => r.unlocked && r.occupantCatId === null && getRoomType(r.typeId).kind === "private"
        );
        if (room) sim.acceptGuest(offer.id, room.id);
      }
      sim.debugEndDay();
    }
    const save = sim.toSave();
    expect(save.statistics.mvpCompleted).toBe(true);
    expect(save.statistics.completedStays).toBeGreaterThanOrEqual(balance.mvpRequiredStays);

    const restored = GameSimulation.fromSave(save);
    expect(restored.day).toBe(save.clock.day);
    // Revalida o round-trip completo das estatísticas — exceto savedAt, que é
    // relógio de parede (gerado a cada toSave), não estado da simulação.
    const { savedAt: _expectedAt, ...expectedRest } = save;
    const { savedAt: _actualAt, ...actualRest } = restored.toSave();
    expect(actualRest).toEqual(expectedRest);
  });

  it("revalida o shape e rejeita saves corrompidos", () => {
    const { save } = buildSave();
    expect(() => GameSimulation.fromSave({} as never)).toThrow();
    expect(() => GameSimulation.fromSave(null as never)).toThrow();
    expect(() =>
      GameSimulation.fromSave({ ...save, version: 3 as unknown as 4 } as never)
    ).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, cats: "oops" as never })).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, hotelLayout: undefined } as never)).toThrow();
    expect(() => GameSimulation.fromSave({ ...save, money: "muito" as never })).toThrow();
  });

  it("validador endurecido: definitionId desconhecido e roomId inválido falham na fronteira", () => {
    const { save } = buildSave();

    const unknownFurniture = JSON.parse(JSON.stringify(save));
    unknownFurniture.hotelLayout.rooms
      .find((r: { id: string }) => r.id === "private-room-a")
      .furniture[0].definitionId = "furniture-fantasma";
    expect(() => GameSimulation.fromSave(unknownFurniture)).toThrow();

    const badCatRoom = JSON.parse(JSON.stringify(save));
    badCatRoom.cats[0].currentRoomId = "room-99";
    expect(() => GameSimulation.fromSave(badCatRoom)).toThrow();
  });

  it("save sem stayDaysTotal é rejeitado (campo obrigatório no CatState)", () => {
    const { save } = buildSave();
    const legacy = JSON.parse(JSON.stringify(save));
    delete legacy.cats[0].stayDaysTotal;
    expect(() => GameSimulation.fromSave(legacy)).toThrow();
  });

  it("preserva stayDaysTotal e navPointId no round-trip (P0-1/P0-5)", () => {
    const { sim, save } = buildSave();
    expect(save.cats[0].stayDaysTotal).toBe(sim.cats[0].stayDaysTotal);

    const restored = GameSimulation.fromSave(save);
    expect(restored.cats[0].stayDaysTotal).toBe(sim.cats[0].stayDaysTotal);
    expect(restored.cats[0].navPointId).toBe(sim.cats[0].navPointId);
  });

  it("§14: gato em viagem para um móvel livre recupera a RESERVA no load", () => {
    const sim = GameSimulation.newGame(rng);
    // Tigela na área comum (fora do quarto): comer nela exige viagem.
    sim.placeFurniture("common-area-a", "floor-3", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 85); // comer vence tudo (crítico)

    // Roda até o gato estar VIAJANDO com actionTargetId (a tigela da área comum).
    let traveling = false;
    for (let i = 0; i < 200 && !traveling; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      traveling =
        cat.actionPhase === "traveling" &&
        cat.actionTargetId !== null &&
        cat.movement !== null;
    }
    expect(traveling).toBe(true);

    const save = sim.toSave();
    const restored = GameSimulation.fromSave(save);
    const loadedCat = restored.getCat(catId)!;
    expect(loadedCat.movement).not.toBeNull();
    // RESERVA reconstruída: a tigela alvo não está mais livre.
    const targetId = loadedCat.actionTargetId!;
    const bowl = restored.rooms.flatMap(r => r.furniture).find(f => f.id === targetId)!;
    expect(bowl).toBeDefined();
    expect(restored.rooms.some(r => r.furniture.some(f => f.id === targetId))).toBe(true);
    // A reserva é interna; indireto: um segundo gato NÃO conseguiria o mesmo alvo.
    // Verificamos via isFree através de nova simulação não é exposto — usamos o
    // contrato do hotel pela sim restaurada: o gato continua a viagem e come.
    let ate = false;
    for (let i = 0; i < 400 && !ate; i++) {
      restored.update(0.2);
      const cat = restored.getCat(catId)!;
      if (cat.currentAction === "eat" && cat.actionPhase === "interacting") ate = true;
    }
    expect(ate).toBe(true);
    void bowl;
  });

  it("§14: alvo ocupado por outro gato no load — o segundo gato reseta a ação", () => {
    const sim = GameSimulation.newGame(rng);
    sim.placeFurniture("common-area-a", "floor-3", "bowl-simple");
    sim.acceptGuest(sim.guestQueue[0].id, "private-room-a");
    const catId = sim.cats[0].id;
    sim.debugSetNeed(catId, "hunger", 85);
    let traveling = false;
    for (let i = 0; i < 200 && !traveling; i++) {
      sim.update(0.2);
      const cat = sim.getCat(catId)!;
      traveling = cat.actionPhase === "traveling" && cat.actionTargetId !== null;
    }
    expect(traveling).toBe(true);

    // Segundo gato "gêmeo" apontando para o MESMO móvel: a reserva é runtime,
    // então o shape passa; no load o primeiro reserva e o segundo é resetado.
    const save = sim.toSave();
    const twin = JSON.parse(JSON.stringify(save.cats[0]));
    twin.id = "cat-twin";
    save.cats.push(twin);

    const restored = GameSimulation.fromSave(save);
    const first = restored.getCat(catId)!;
    const second = restored.getCat("cat-twin")!;
    // Um dos dois mantém a viagem (reservou primeiro); o outro foi resetado.
    const reset = [first, second].find(c => c.actionPhase === "deciding" && c.actionTargetId === null);
    const kept = [first, second].find(c => c.actionPhase === "traveling");
    expect(reset).toBeDefined();
    expect(kept).toBeDefined();
  });
});

describe("SaveGame — invariantes (§15)", () => {
  it("save válido não produz violações", () => {
    const { save } = buildSave();
    expect(validateInvariants(validateSave(save))).toEqual([]);
  });

  it("ids duplicados e referências quebradas são rejeitados", () => {
    const { save } = buildSave();

    const dupCat = JSON.parse(JSON.stringify(save));
    dupCat.cats.push(JSON.parse(JSON.stringify(dupCat.cats[0])));
    expect(validateInvariants(dupCat).length).toBeGreaterThan(0);

    const dupRoom = JSON.parse(JSON.stringify(save));
    dupRoom.hotelLayout.rooms.push(JSON.parse(JSON.stringify(dupRoom.hotelLayout.rooms[0])));
    expect(validateInvariants(dupRoom).length).toBeGreaterThan(0);

    const missingHome = JSON.parse(JSON.stringify(save));
    missingHome.cats[0].homeRoomId = "sala-inexistente";
    expect(validateInvariants(missingHome).some((p: string) => p.includes("homeRoomId"))).toBe(true);

    const missingFurnitureDef = JSON.parse(JSON.stringify(save));
    missingFurnitureDef.hotelLayout.rooms[0].furniture.push({
      id: "furn-x",
      definitionId: "fantasma",
      slotId: "floor-c"
    });
    expect(
      validateInvariants(missingFurnitureDef).some((p: string) => p.includes("definição"))
    ).toBe(true);

    const badSlot = JSON.parse(JSON.stringify(save));
    badSlot.hotelLayout.rooms
      .find((r: { id: string }) => r.id === "private-room-a")
      .furniture.push({ id: "furn-y", definitionId: "bowl-simple", slotId: "slot-que-não-existe" });
    expect(validateInvariants(badSlot).some((p: string) => p.includes("slot inexistente"))).toBe(true);

    const dupSlot = JSON.parse(JSON.stringify(save));
    const roomA = dupSlot.hotelLayout.rooms.find((r: { id: string }) => r.id === "common-area-a");
    roomA.furniture.push({ id: "furn-z", definitionId: "toy-mouse", slotId: "floor-1" });
    expect(validateInvariants(dupSlot).some((p: string) => p.includes("duas vezes"))).toBe(true);

    const outOfRange = JSON.parse(JSON.stringify(save));
    outOfRange.cats[0].hunger = 150;
    expect(validateInvariants(outOfRange).length).toBeGreaterThan(0);

    const badProgress = JSON.parse(JSON.stringify(save));
    if (badProgress.cats[0].movement) badProgress.cats[0].movement.progress = 1.5;
    else badProgress.cats[0].movement = {
      fromRoomId: "private-room-a",
      toRoomId: "common-area-a",
      route: [],
      progress: 1.5,
      durationSeconds: 3
    };
    expect(validateInvariants(badProgress).some((p: string) => p.includes("progress"))).toBe(true);
  });
});
