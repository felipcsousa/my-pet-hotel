// createGame — ponto de entrada da camada Phaser (só o integrador em src/app usa).
// A simulação é criada ANTES (GameSimulation.newGame/fromSave) e injetada via ctx.

import Phaser from "phaser";
import type { GameViewHandle, RoomInstanceId, RoomTypeId } from "../types/game";
import type { GameSimulation } from "../simulation/GameSimulation";
import { BootScene } from "./BootScene";
import { GameScene } from "./GameScene";

/**
 * Contexto compartilhado entre o app (UI DOM) e a cena Phaser.
 * Callbacks são opcionais e unidirecionais (Phaser → app); comandos do app
 * para a cena vão pelo GameViewHandle retornado (setSelectedRoom/setBuildMode).
 */
export interface GameViewContext {
  simulation: GameSimulation;
  /** Gato clicado no mundo (null = clique no vazio / desseleção). */
  onCatSelected?: (catId: string | null) => void;
  /** Sala (instância) clicada no mundo. */
  onRoomSelected?: (roomId: RoomInstanceId) => void;
  /** Slot vazio clicado com o modo build ativo. */
  onSlotClicked?: (roomId: RoomInstanceId, slotId: string) => void;
  /** Cena de jogo pronta (mundo montado, views sincronizadas). */
  onSceneReady?: () => void;
  /** : jogador confirmou o ghost de construção (célula andar×coluna). */
  onBuildPlaced?: (typeId: RoomTypeId, floor: number, column: number) => void;
  /** A cena precisa avisar falhas de comando que acontecem no mundo (ex.:
      coleta recusada por storage cheio) — o mesmo toast da UI DOM. */
  onToast?: (message: string, kind?: "success" | "error" | "info") => void;
}

/**
 * Cria o Phaser.Game com Boot + GameScene dentro do container informado e
 * devolve o handle tipado da cena (contrato app ↔ cena — types/game.ts).
 */
export function createGame(container: HTMLElement, ctx: GameViewContext): GameViewHandle {
  const scene = new GameScene(ctx);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: 1280,
    height: 720,
    backgroundColor: "#e6e3c2", // gramado sálvia ao redor do diorama
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    render: {
      antialias: true,
      roundPixels: false,
      // DEV apenas: permite capturar o canvas (toDataURL) para playtests
      // automatizados e auditoria de arte. Produção não paga o custo.
      preserveDrawingBuffer: import.meta.env.DEV
    },
    scene: [new BootScene(ctx), scene]
  });

  // o container muda de tamanho quando o painel lateral colapsa/expande
  const resizeObserver = new ResizeObserver(() => game.scale.refresh());
  resizeObserver.observe(container);

  // Janela de depuração (DEV/apenas console): cena para inspeção de posições
  // das views durante playtests automatizados. Nunca usada pela UI.
  if (import.meta.env.DEV) {
    (window as unknown as { catHotelScene?: GameScene }).catHotelScene = scene;
  }

  return {
    setSelectedRoom: (roomId: RoomInstanceId | null) => scene.setSelectedRoom(roomId),
    setBuildMode: (build: boolean) => scene.setBuildMode(build),
    // : ghost de construção no mundo (GameScene pinta as células válidas).
    setPlacementMode: (typeId: RoomTypeId | null) => scene.setPlacementMode(typeId),
    destroy: (removeCanvas?: boolean) => {
      resizeObserver.disconnect();
      game.destroy(removeCanvas ?? false);
    }
  };
}
