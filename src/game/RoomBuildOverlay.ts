// RoomBuildOverlay — marcadores de slot do modo construção: um marcador por
// furnitureSlots do TIPO (coordenadas LOCAIS), visível apenas em modo build com
// a sala destrancada e o slot vazio. O hit test (findSlotAtLocal) converte o
// clique do mundo para LOCAL na RoomView e devolve o slotId clicado.

import Phaser from "phaser";
import type { RoomTypeDefinition } from "../types/game";
import { FX_KEYS, ensureFallbackTexture } from "./textures";

const SLOT_HIT_HALF_WIDTH = 34;
const SLOT_HIT_HALF_HEIGHT = 26;

interface SlotMarker {
  slotId: string;
  localX: number;
  localY: number;
  image: Phaser.GameObjects.Image;
}

/** Entradas do overlay: só o tipo (os slots já são LOCAIS). */
export interface RoomBuildOverlayInputs {
  type: RoomTypeDefinition;
}

export class RoomBuildOverlay extends Phaser.GameObjects.Container {
  private readonly slotMarkers: SlotMarker[] = [];

  constructor(scene: Phaser.Scene, inputs: RoomBuildOverlayInputs) {
    super(scene, 0, 0);
    for (const slot of inputs.type.furnitureSlots) {
      ensureFallbackTexture(scene, FX_KEYS.slot);
      const marker = scene.add.image(slot.x, slot.y, FX_KEYS.slot).setVisible(false);
      this.slotMarkers.push({ slotId: slot.id, localX: marker.x, localY: marker.y, image: marker });
      this.add(marker);
    }
  }

  /**
   * Visibilidade dos marcadores: buildMode && !locked && slot vazio.
   * Chamado a cada frame pela RoomView (espelho — nunca decide gameplay).
   */
  sync(buildMode: boolean, locked: boolean, occupiedSlotIds: ReadonlySet<string>): void {
    for (const marker of this.slotMarkers) {
      const occupied = occupiedSlotIds.has(marker.slotId);
      marker.image.setVisible(buildMode && !locked && !occupied);
    }
  }

  /** Slot clicável sob um ponto LOCAL da sala (só marca se estiver visível). */
  findSlotAtLocal(localX: number, localY: number): string | null {
    for (const marker of this.slotMarkers) {
      if (!marker.image.visible) continue;
      if (
        Math.abs(localX - marker.localX) <= SLOT_HIT_HALF_WIDTH &&
        Math.abs(localY - marker.localY) <= SLOT_HIT_HALF_HEIGHT
      ) {
        return marker.slotId;
      }
    }
    return null;
  }
}
