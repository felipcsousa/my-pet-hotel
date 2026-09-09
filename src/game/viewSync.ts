// viewSync — primitivas de reconciliação das views da cena (Foundation).
// SEM import de Phaser: operam sobre Maps + hooks, o que permite testá-las em
// vitest com views falsas (tests/ViewSync.test.ts). Duas formas, uma ideia:
//
//   ViewReconciler — por-item: cria o que falta, atualiza o presente (recriando
//                    quando a identidade muda) e destrói os órfãos;
//   LayerRebuilder — por-camada: quando a assinatura do conjunto muda, destrói
//                    e recria a camada inteira (escadas, fachada).
//
// GameScene declara os hooks (identidade, create, update, destroy) e NUNCA
// escreve o diff à mão — nova view dinâmica é um declarar, não um copiar.

/**
 * Reconciliador por-item. A cada sync(live):
 * - item novo → hooks.create;
 * - item presente com a MESMA assinatura de identidade → hooks.update;
 * - item presente com identidade DIFERENTE → destroy + create;
 * - item ausente do array vivo → hooks.destroy.
 */
export class ViewReconciler<K, M, V> {
  /** Views vivas, por chave — a cena itera para hit-test/animação. */
  readonly views = new Map<K, V>();
  private identities = new Map<K, string>();

  constructor(
    private readonly hooks: {
      /** Assinatura de identidade do item — mudou ⇒ a view é recriada. */
      identity: (meta: M) => string;
      create: (meta: M) => V;
      update: (view: V, meta: M) => void;
      destroy: (view: V) => void;
    }
  ) {}

  sync(live: Array<{ key: K; meta: M }>): void {
    const seen = new Set<K>();
    for (const { key, meta } of live) {
      seen.add(key);
      const identity = this.hooks.identity(meta);
      const existing = this.views.get(key);
      if (existing !== undefined) {
        if (this.identities.get(key) === identity) {
          this.hooks.update(existing, meta);
          continue;
        }
        this.hooks.destroy(existing);
        this.views.delete(key);
      }
      this.views.set(key, this.hooks.create(meta));
      this.identities.set(key, identity);
    }
    for (const [key, view] of this.views) {
      if (!seen.has(key)) {
        this.hooks.destroy(view);
        this.views.delete(key);
        this.identities.delete(key);
      }
    }
  }

  /** Destrói todas as views (teardown da cena). */
  clear(): void {
    for (const view of this.views.values()) this.hooks.destroy(view);
    this.views.clear();
    this.identities.clear();
  }
}

/**
 * Reconciliador por-camada: enquanto a assinatura do conjunto não muda, nada
 * acontece; mudou (ou é a primeira sync) → destroy + recria via hooks.rebuild.
 */
export class LayerRebuilder {
  private signature: string | null = null;

  constructor(
    private readonly rebuild: (isFirst: boolean) => void
  ) {}

  sync(signature: string): void {
    if (signature === this.signature) return;
    const isFirst = this.signature === null;
    this.signature = signature;
    this.rebuild(isFirst);
  }
}
