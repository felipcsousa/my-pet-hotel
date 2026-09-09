// FurnitureView — sprite do móvel + estado vazio da tigela.
// Espelha o FurnitureInstance da simulação; nunca guarda estado de jogo.

import Phaser from "phaser";
import type { FurnitureInstance, FurnitureSlot } from "../types/game";
import { getFurnitureDefinition } from "../data/furniture";
import { ensureFallbackTexture, furnitureKey, FX_KEYS } from "./textures";

// Tamanhos de apresentação (px de altura final em gameplay). Gatos têm 112 px
// (CatView) — os móveis precisam ler ao lado deles, não sumir no quarto.
const DISPLAY_HEIGHT_BY_CATEGORY: Record<string, number> = {
  food: 44,
  bed: 86,
  toy: 56,
  hideout: 98,
  scratcher: 138,
  decor: 96
};
const DISPLAY_HEIGHT_BY_ID: Record<string, number> = {
  "decor-rug": 36,
  "decor-painting": 88
};
const EMPTY_BOWL_ALPHA = 0.55;
const EMPTY_BOWL_TINT = 0xb0a08a;
// carga da tigela: "rações" desenhadas sobre o sprite (playtest Diego: o
// jogador esquecia de recarregar porque a carga era invisível)
const KIBBLE_COLOR = 0x8a5a34;
const KIBBLE_EMPTY_COLOR = 0xd8c9b4;

export class FurnitureView extends Phaser.GameObjects.Container {
  readonly instanceId: string;
  readonly slotId: string;
  readonly isWallSlot: boolean;

  private readonly sprite: Phaser.GameObjects.Image;
  private readonly isFood: boolean;
  private readonly itemDisplayHeight: number;
  private readonly kibble: Phaser.GameObjects.Graphics | null;
  private lastCharge = -1;

  /**
   * `worldPoint` é a posição do slot convertida para o mundo pelo GameScene
   * (slots do tipo são LOCAIS — a conversão vive em hotelGeometry).
   */
  constructor(
    scene: Phaser.Scene,
    worldPoint: { x: number; y: number },
    slot: FurnitureSlot,
    instance: FurnitureInstance
  ) {
    super(scene, worldPoint.x, worldPoint.y);
    this.instanceId = instance.id;
    this.slotId = slot.id;
    this.isWallSlot = slot.type === "wall";

    const def = getFurnitureDefinition(instance.definitionId);
    const assetId = def?.assetKey ?? instance.definitionId;
    const textureKey = furnitureKey(assetId);
    ensureFallbackTexture(scene, textureKey);

    this.isFood = def?.category === "food";
    this.itemDisplayHeight =
      DISPLAY_HEIGHT_BY_ID[assetId] ?? DISPLAY_HEIGHT_BY_CATEGORY[def?.category ?? ""] ?? 60;

    if (this.isWallSlot) {
      this.sprite = scene.add.image(0, 0, textureKey).setOrigin(0.5, 0.5);
    } else {
      // afunda 6px na faixa de piso: pé do móvel DENTRO do chão, não na borda
      this.sprite = scene.add.image(0, 6, textureKey).setOrigin(0.5, 1);
    }
    this.applyDisplayHeight();
    this.add(this.sprite);

    // bolinhas de carga da tigela (acima do sprite, sempre legível)
    this.kibble = this.isFood ? scene.add.graphics() : null;
    if (this.kibble) this.add(this.kibble);

    // Sombra de contato elíptica (ART §13) — só móveis de piso.
    if (!this.isWallSlot && scene.textures.exists(FX_KEYS.shadow)) {
      const shadow = scene.add
        .image(0, 8, FX_KEYS.shadow)
        .setAlpha(0.34)
        .setDisplaySize(this.sprite.displayWidth * 1.18, 18);
      this.addAt(shadow, 0);
    }

    scene.add.existing(this);

    // pop de entrada (feedback de compra/colocação — estilo cozy)
    this.setScale(0.55);
    scene.tweens.add({
      targets: this,
      scale: 1,
      duration: 320,
      ease: "Back.easeOut"
    });

    this.updateFromInstance(instance);
  }

  /** Espelha mudanças da instância (ex.: tigela esvaziando). */
  updateFromInstance(instance: FurnitureInstance): void {
    if (!this.isFood) return;
    const charge = instance.foodCharge ?? 0;
    const empty = charge <= 0;
    this.sprite.setAlpha(empty ? EMPTY_BOWL_ALPHA : 1);
    if (empty) this.sprite.setTint(EMPTY_BOWL_TINT);
    else this.sprite.clearTint();
    if (charge !== this.lastCharge && this.kibble) {
      this.lastCharge = charge;
      this.drawKibble(charge);
    }
  }

  /** 3 racioninhos acima da tigela: 3 = cheia, 0 = vazia (recarregue!). */
  private drawKibble(charge: number): void {
    const g = this.kibble;
    if (!g) return;
    g.clear();
    const max = 3;
    const r = 3.4;
    const gap = 9;
    const x0 = -((max - 1) * gap) / 2;
    const y = -this.sprite.displayHeight - 8;
    for (let i = 0; i < max; i++) {
      const filled = i < charge;
      g.fillStyle(filled ? KIBBLE_COLOR : KIBBLE_EMPTY_COLOR, filled ? 1 : 0.85);
      g.fillCircle(x0 + i * gap, y, r);
      g.lineStyle(1.4, 0x6b4a2e, 0.8);
      g.strokeCircle(x0 + i * gap, y, r);
    }
  }

  private applyDisplayHeight(): void {
    const scale = this.itemDisplayHeight / this.sprite.height;
    this.sprite.setScale(scale);
  }
}
