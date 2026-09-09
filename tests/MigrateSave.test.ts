// migrateSave — migração V1→V2 (fixtures com os SEIS ids antigos, móveis e um
// gato). A migração nunca perde estado jogável e nunca lança (parseSavePayload).

import { describe, expect, it } from "vitest";
import { GameSimulation } from "../src/simulation/GameSimulation";
import {
  V1_ROOM_ID_MAP,
  migrateV1ToV2,
  parseSavePayload
} from "../src/simulation/save/migrateSave";
import type { SaveGameV1 } from "../src/simulation/save/SaveSchemaV1";

/** Fixture V1: hotel completo com os ids antigos, mobília e um gato hospedado. */
function v1Fixture(): SaveGameV1 {
  return {
    version: 1,
    day: 3,
    normalizedDayTime: 0.42,
    money: 730,
    reputation: 130,
    rooms: [
      {
        id: "room-1",
        unlocked: true,
        occupantCatId: "cat-1",
        hygiene: 88,
        furniture: [{ id: "furn-1", definitionId: "bed-basic", slotId: "floor-c" }]
      },
      { id: "room-2", unlocked: true, occupantCatId: null, hygiene: 95, furniture: [] },
      { id: "room-3", unlocked: true, occupantCatId: null, hygiene: 100, furniture: [] },
      { id: "room-4", unlocked: false, occupantCatId: null, hygiene: 100, furniture: [] },
      {
        id: "common-area",
        unlocked: true,
        occupantCatId: null,
        hygiene: 90,
        furniture: [{ id: "furn-2", definitionId: "toy-ball", slotId: "floor-1" }]
      },
      {
        id: "service-area",
        unlocked: true,
        occupantCatId: null,
        hygiene: 97,
        furniture: [
          { id: "furn-3", definitionId: "bowl-simple", slotId: "floor-1", foodCharge: 2 },
          { id: "furn-4", definitionId: "bowl-simple", slotId: "floor-2", foodCharge: 3 }
        ]
      }
    ],
    cats: [
      {
        id: "cat-1",
        name: "Mochi",
        visualId: "gray",
        personalityId: "lazy",
        hunger: 30,
        energy: 80,
        fun: 70,
        stress: 5,
        satisfaction: 72,
        roomId: "room-1",
        currentAction: "idle",
        actionPhase: "interacting",
        actionTargetId: "furn-1",
        navPointId: null,
        actionTimeRemaining: 3.2,
        lastAction: "sleep",
        stayDaysRemaining: 1,
        stayDaysTotal: 2,
        basePaymentPerDay: 100,
        usedFurnitureIds: ["bed-basic"]
      }
    ],
    guestQueue: [
      {
        id: "offer-1",
        cat: { name: "Amendoim", visualId: "orange-tabby", personalityId: "playful" },
        stayDays: 2,
        basePaymentPerDay: 100,
        request: null
      }
    ],
    caretaker: { hired: false, currentTask: null, taskTimeRemaining: 0 },
    completedStays: 2,
    receivedGuests: 2,
    ratingSum: 7,
    ratingCount: 2,
    mostSatisfiedCat: { name: "Mochi", satisfaction: 72 },
    furnitureUsage: { "bed-basic": 1 },
    mvpCompleted: false
  };
}

describe("migrateV1ToV2", () => {
  it("mapeia os seis ids antigos para as instâncias do layout inicial", () => {
    const v2 = migrateV1ToV2(v1Fixture());
    expect(v2.version).toBe(2);
    expect(v2.hotelLayout.rooms.map(r => r.id)).toEqual([
      "private-room-a",
      "private-room-b",
      "private-room-c",
      "private-room-d",
      "common-area-a",
      "service-area-a"
    ]);
    // placement/unlock vêm do layout inicial (room-4 mantém o override 900/L3).
    const d = v2.hotelLayout.rooms.find(r => r.id === "private-room-d")!;
    expect(d.unlock).toEqual({ reputationLevel: 3, cost: 900 });
    expect(d.unlocked).toBe(false);
    const c = v2.hotelLayout.rooms.find(r => r.id === "private-room-c")!;
    // v0.3: o requisito 450/L2 virou override da INSTÂNCIA (o tipo é 450/L1).
    expect(c.unlock).toEqual({ reputationLevel: 2, cost: 450 });
  });

  it("preserva unlocked, higiene, móveis e ocupante de cada sala", () => {
    const v2 = migrateV1ToV2(v1Fixture());
    const a = v2.hotelLayout.rooms.find(r => r.id === "private-room-a")!;
    expect(a.unlocked).toBe(true);
    expect(a.hygiene).toBe(88);
    expect(a.occupantCatId).toBe("cat-1");
    expect(a.furniture).toEqual([{ id: "furn-1", definitionId: "bed-basic", slotId: "floor-c" }]);

    const common = v2.hotelLayout.rooms.find(r => r.id === "common-area-a")!;
    expect(common.furniture).toHaveLength(1);
    expect(common.hygiene).toBe(90);

    const service = v2.hotelLayout.rooms.find(r => r.id === "service-area-a")!;
    expect(service.furniture).toHaveLength(2);
    expect(service.furniture[0].foodCharge).toBe(2);
  });

  it("gatos: homeRoomId = currentRoomId = roomId mapeado; movement = null", () => {
    const v2 = migrateV1ToV2(v1Fixture());
    expect(v2.cats).toHaveLength(1);
    const cat = v2.cats[0];
    expect(cat.homeRoomId).toBe("private-room-a");
    expect(cat.currentRoomId).toBe("private-room-a");
    expect(cat.movement).toBeNull();
    expect(cat.name).toBe("Mochi");
    expect(cat.stayDaysTotal).toBe(2);
  });

  it("o save migrado passa pela cadeia V1→V3 e carrega na sim", () => {
    const outcome = parseSavePayload(JSON.stringify(migrateV1ToV2(v1Fixture())));
    if (!("save" in outcome)) throw new Error(outcome.error);
    const sim = GameSimulation.fromSave(outcome.save);
    expect(sim.day).toBe(3);
    expect(sim.money).toBe(730);
    expect(sim.cats[0].homeRoomId).toBe("private-room-a");
    // gato continuou INTERAGINDO com a cama dele (alvo válido sobrevive)
    expect(sim.cats[0].actionTargetId).toBe("furn-1");
  });
});

describe("parseSavePayload", () => {
  it("v1 cru → migra e valida (migratedFromV1: true)", () => {
    const raw = JSON.stringify(v1Fixture());
    const parsed = parseSavePayload(raw);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.migratedFromV1).toBe(true);
    expect(parsed.save.version).toBe(3);
    expect(parsed.save.hotelLayout.rooms).toHaveLength(6);
  });

  it("v2 cru → valida direto (migratedFromV1: false)", () => {
    const sim = GameSimulation.newGame(() => 0.5);
    const raw = JSON.stringify(sim.toSave());
    const parsed = parseSavePayload(raw);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.migratedFromV1).toBe(false);
    expect(parsed.save.cats).toHaveLength(0);
  });

  it("nunca lança: payload podre vira { error }", () => {
    expect("error" in parseSavePayload("não é json")).toBe(true);
    expect("error" in parseSavePayload("{}")).toBe(true);
    expect("error" in parseSavePayload("42")).toBe(true);
    expect("error" in parseSavePayload(JSON.stringify({ version: 99 }))).toBe(true);

    const broken = v1Fixture() as unknown as Record<string, unknown>;
    broken.money = "rico";
    expect("error" in parseSavePayload(JSON.stringify(broken))).toBe(true);
  });

  it("invariante violada no V1 migrado vira { error } (nunca carrega quebrado)", () => {
    const fixture = v1Fixture();
    // móvel em slot que não existe no tipo (floor-zzz)
    fixture.rooms[0].furniture[0].slotId = "slot-fantasma";
    const parsed = parseSavePayload(JSON.stringify(fixture));
    expect("error" in parsed).toBe(true);
  });
});

describe("mapa de ids V1", () => {
  it("cobre exatamente os seis ids literais antigos", () => {
    expect(Object.keys(V1_ROOM_ID_MAP).sort()).toEqual(
      ["common-area", "room-1", "room-2", "room-3", "room-4", "service-area"].sort()
    );
  });
});
