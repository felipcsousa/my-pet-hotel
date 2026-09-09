// StairView — escadas FUNCIONAIS que conectam cada quarto privado ao andar de
// baixo (a antiga escada decorativa da área comum não conectava andar nenhum).
// Desenhada no nível da cena (profundidade 2): acima dos fundos das salas (0),
// abaixo de decor/móveis (8/687) e gatos (248+). Geometria vem de
// stairwayForRoom() em world/hotelGeometry.ts — a MESMA rota que os gatos caminham.

import Phaser from "phaser";
import type { RoomInstanceState } from "../types/game";
import { findRoomType } from "../data/roomTypes";
import { stairwayForRoom, type Stairway } from "../world/hotelGeometry";

// Paleta da escada (mesma madeira das portas/janelas, tratamento sticker).
const STAIR_TREAD = 0xd9b285;
const STAIR_TREAD_LIGHT = 0xeecfa2;
const STAIR_RISER = 0xb08355;
const STAIR_SIDE = 0xa97e4f;
const OUTLINE = 0x4a3728; // o MESMO contorno dos assets ilustrados
const RAIL_WOOD = 0xb98d5f;
const SHAFT_DARK = 0x4a3728;

const STEPS = 9;
const DOORMAT_COLOR = 0xe6d3ac;

/** Extrai as escadas das instâncias (tipos com `stair`). */
export function stairwaysForRooms(rooms: readonly RoomInstanceState[]): Stairway[] {
  const stairs: Stairway[] = [];
  for (const room of rooms) {
    const type = findRoomType(room.typeId);
    if (!type) continue;
    const stair = stairwayForRoom(type, room.placement);
    if (stair) stairs.push(stair);
  }
  return stairs;
}

export class StairView extends Phaser.GameObjects.Container {
  constructor(scene: Phaser.Scene, stairs: Stairway[]) {
    super(scene, 0, 0);

    for (const stair of stairs) {
      this.drawStaircase(stair.top, stair.bottom);
    }

    scene.add.existing(this);
    this.setDepth(2);
  }

  /**
   * Escada em perfil DESCENDO à direita, com o mesmo idioma dos assets
   * ilustrados: contorno marrom arredondado em tudo, degraus com veio de
   * madeira + brilho no bico, espelho sombreado, laterais (stringer) maciças,
   * corrimão grosso com balaústres e bola de novo no pé.
   */
  private drawStaircase(top: { x: number; y: number }, bottom: { x: number; y: number }): void {
    const g = this.scene.add.graphics();
    const stepW = 24;
    const stepH = (bottom.y - top.y) / STEPS;
    const dx = (bottom.x - top.x) / STEPS;

    // vão: recessado e discreti — o degrau manda, não o buraco
    const halfW = 11;
    g.fillStyle(SHAFT_DARK, 0.35);
    g.beginPath();
    g.moveTo(top.x - halfW, top.y + 2);
    g.lineTo(top.x + halfW, top.y + 2);
    g.lineTo(bottom.x + halfW, bottom.y - 2);
    g.lineTo(bottom.x - halfW, bottom.y - 2);
    g.closePath();
    g.fillPath();

    // sombra de contato da escada inteira no piso do térreo
    g.fillStyle(0x6b5138, 0.14);
    g.fillEllipse(bottom.x + 4, bottom.y + 4, Math.abs(bottom.x - top.x) + 70, 16);

    // degraus: do pouso (embaixo) para o topo, para a sobreposição ficar certa
    for (let i = STEPS - 1; i >= 0; i--) {
      const sx = top.x + dx * i - stepW / 2;
      const sy = top.y + stepH * (i + 1);
      const warm = i % 2 === 0;
      // espelho (face vertical sombreada)
      g.fillStyle(STAIR_RISER, 1);
      g.fillRoundedRect(sx + 2, sy, stepW - 4, Math.max(8, stepH - 10), 3);
      // piso do degrau (tábua clara com veio)
      g.fillStyle(warm ? STAIR_TREAD : STAIR_TREAD_LIGHT, 1);
      g.fillRoundedRect(sx, sy - 11, stepW, 12, 4);
      g.lineStyle(2.2, OUTLINE, 0.95);
      g.strokeRoundedRect(sx, sy - 11, stepW, 12, 4);
      // brilho no bico do degrau (leitura imediata)
      g.fillStyle(0xf6e3c0, 0.9);
      g.fillRoundedRect(sx + 3, sy - 9, stepW - 6, 3, 1.5);
      // veio de madeira curto
      g.lineStyle(1.2, 0x9a7040, 0.55);
      g.lineBetween(sx + 5, sy - 5, sx + stepW - 6, sy - 5);
      // lateral maciça visível sob o degrau (stringer)
      g.fillStyle(STAIR_SIDE, 0.9);
      g.fillRect(sx + stepW - 5, sy + 1, 4, Math.max(6, stepH - 11));
    }

    // corrimão: barra grossa arredondada descendo a diagonal + balaústres
    const railX1 = top.x - halfW - 4;
    const railY1 = top.y - 20;
    const railX2 = bottom.x - halfW - 4;
    const railY2 = bottom.y - 22;
    g.lineStyle(2.2, OUTLINE, 0.9);
    g.lineBetween(railX1, railY1 - 4, railX2, railY2 - 4);
    g.lineStyle(6.5, RAIL_WOOD, 1);
    g.lineBetween(railX1, railY1, railX2, railY2);
    g.lineStyle(2.2, OUTLINE, 0.55);
    for (let i = 1; i <= STEPS; i += 2) {
      const bx = top.x + dx * i - halfW - 4;
      const by = top.y + stepH * i;
      g.lineBetween(bx, by - 4, bx, by - 18);
    }
    // bola do novo no pé do corrimão (eco das maçanetas redondas das portas)
    g.fillStyle(RAIL_WOOD, 1);
    g.fillCircle(railX2, railY2 - 2, 6);
    g.lineStyle(2.2, OUTLINE, 0.95);
    g.strokeCircle(railX2, railY2 - 2, 6);
    g.fillStyle(0xf6e3c0, 0.7);
    g.fillCircle(railX2 - 1.6, railY2 - 3.6, 1.8);

    // tapetinho no pouso do térreo (ancora a chegada, como as portas)
    g.fillStyle(0xb99d6f, 0.3);
    g.fillEllipse(bottom.x - 6, bottom.y + 5, 78, 16);
    g.fillStyle(DOORMAT_COLOR, 0.95);
    g.lineStyle(2, 0xb99d6f, 0.7);
    g.fillEllipse(bottom.x - 6, bottom.y + 3, 66, 13);
    g.strokeEllipse(bottom.x - 6, bottom.y + 3, 66, 13);

    this.add(g);
  }
}
