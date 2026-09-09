// ViewSync — a primitiva de reconciliação é a surface de teste: Map + hooks,
// sem Phaser. Os testes usam views falsas (números) e auditam a ordem
// create/update/destroy — o mesmo contrato que GameScene consome por frame.

import { describe, expect, it } from "vitest";
import { LayerRebuilder, ViewReconciler } from "../src/game/viewSync";

interface FakeMeta {
  id: string;
  identity: string;
  value: number;
}

/** Registro de eventos para auditar a ordem create/update/destroy. */
function makeLog() {
  const log: string[] = [];
  return {
    log,
    push: (event: string) => log.push(event)
  };
}

function makeReconciler(log: ReturnType<typeof makeLog>) {
  return new ViewReconciler<string, FakeMeta, { id: string; value: number }>({
    identity: meta => meta.identity,
    create: meta => {
      log.push(`create:${meta.id}`);
      return { id: meta.id, value: meta.value };
    },
    update: (view, meta) => {
      log.push(`update:${meta.id}`);
      view.value = meta.value;
    },
    destroy: view => log.push(`destroy:${view.id}`)
  });
}

describe("ViewSync — ViewReconciler (por-item)", () => {
  it("primeiro sync cria tudo, sync igual não faz nada", () => {
    const log = makeLog();
    const reconciler = makeReconciler(log);
    const live = [
      { key: "a", meta: { id: "a", identity: "i-a", value: 1 } },
      { key: "b", meta: { id: "b", identity: "i-b", value: 2 } }
    ];

    reconciler.sync(live);
    expect(log.log).toEqual(["create:a", "create:b"]);

    log.log.length = 0;
    reconciler.sync(live); // nada mudou
    // update roda TODO frame (RoomView espelha flags, CatView dirige tweens) —
    // o que a identidade filtra é a RECRIAÇÃO, não o espelhamento.
    expect(log.log).toEqual(["update:a", "update:b"]);
  });

  it("item presente com dados novos → update; identidade mudou → destroy + create", () => {
    const log = makeLog();
    const reconciler = makeReconciler(log);
    const a = { key: "a", meta: { id: "a", identity: "i-a", value: 1 } };
    reconciler.sync([a]);
    log.log.length = 0;

    reconciler.sync([{ key: "a", meta: { id: "a", identity: "i-a", value: 7 } }]);
    expect(log.log).toEqual(["update:a"]);
    expect(reconciler.views.get("a")!.value).toBe(7);

    log.log.length = 0;
    // Renumeração ("Quarto 3" → "Quarto 2"): identidade mudou ⇒ recria.
    reconciler.sync([{ key: "a", meta: { id: "a", identity: "i-a2", value: 9 } }]);
    expect(log.log).toEqual(["destroy:a", "create:a"]);
    expect(reconciler.views.get("a")!.value).toBe(9);
  });

  it("item que sumiu do array vivo é destruído (ordem após os updates)", () => {
    const log = makeLog();
    const reconciler = makeReconciler(log);
    reconciler.sync([
      { key: "a", meta: { id: "a", identity: "i-a", value: 1 } },
      { key: "b", meta: { id: "b", identity: "i-b", value: 2 } }
    ]);
    log.log.length = 0;

    reconciler.sync([{ key: "b", meta: { id: "b", identity: "i-b", value: 3 } }]);
    expect(log.log).toEqual(["update:b", "destroy:a"]);
    expect(reconciler.views.has("a")).toBe(false);
    expect(reconciler.views.size).toBe(1);
  });

  it("clear() destrói todas as views (teardown da cena)", () => {
    const log = makeLog();
    const reconciler = makeReconciler(log);
    reconciler.sync([{ key: "a", meta: { id: "a", identity: "i-a", value: 1 } }]);
    log.log.length = 0;

    reconciler.clear();
    expect(log.log).toEqual(["destroy:a"]);
    expect(reconciler.views.size).toBe(0);
  });
});

describe("ViewSync — LayerRebuilder (por-camada)", () => {
  it("primeira sync rebuilda; assinatura igual não rebuilda; mudou, rebuilda", () => {
    let rebuilds = 0;
    let firstCall: boolean | null = null;
    const layer = new LayerRebuilder(isFirst => {
      rebuilds += 1;
      firstCall = isFirst;
    });

    layer.sync("a|b");
    expect(rebuilds).toBe(1);
    expect(firstCall).toBe(true); // create() da cena conta como primeira

    layer.sync("a|b");
    expect(rebuilds).toBe(1);

    layer.sync("a|b|c");
    expect(rebuilds).toBe(2);
    expect(firstCall).toBe(false);
  });
});
