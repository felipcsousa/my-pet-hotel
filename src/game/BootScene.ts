// BootScene — carrega o assetManifest; qualquer falha de load cai no fallback
// procedural (textures.ts), então o jogo roda mesmo sem nenhum asset gerado.

import Phaser from "phaser";
import { collectPreloadList } from "./assetManifest";
import { SCENE_KEY } from "./GameScene";
import type { GameViewContext } from "./createGame";
import { ensureCatAnimations, ensureGameTextures } from "./textures";

export const SCENE_KEY_BOOT = "Boot";

export class BootScene extends Phaser.Scene {
  // ctx faz parte da assinatura padrão das cenas; o Boot não precisa dele.
  constructor(_ctx: GameViewContext) {
    super(SCENE_KEY_BOOT);
  }

  preload(): void {
    // loaderror por arquivo é tolerado: a chave fica sem textura e o
    // ensureGameTextures gera o fallback procedural correspondente.
    for (const entry of collectPreloadList()) {
      this.load.image(entry.key, entry.path);
    }
  }

  create(): void {
    ensureGameTextures(this);
    ensureCatAnimations(this);
    this.scene.start(SCENE_KEY);
  }
}
