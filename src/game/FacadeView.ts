// FacadeView — a FACHADA do hotel: transforma as fileiras de salas em um
// prédio de dois andares. Telhado de telhas com letreiro, chaminé com fumaça,
// lajes entre andares, pilares laterais e rodapé. Tudo Graphics/texto (sem
// dependência do pipeline de arte). Desenhada FORA dos bounds das salas.
// Foundation v0.2: geometria vem de world/hotelGeometry (slabMidY + pousos).

import Phaser from "phaser";
import { ensureFallbackTexture, FX_KEYS } from "./textures";

// paleta da fachada (madeira + telha terracota, coerente com o HUD)
const ROOF = 0xb0713f;
const ROOF_DARK = 0x8f5830;
const ROOF_LIGHT = 0xc98a52;
const WOOD = 0x8a6a4a;
const WOOD_LIGHT = 0xb98d5f;
const SLAB = 0xcbb391;
const CREAM = 0xfdf6e7;

const SMOKE_TICK_MS = 1200;

export interface FacadeInputs {
  x: number;
  width: number;
  roofY: number;
  baseY: number;
  /** Centro da fresta/laje entre os dois andares (slabMidY do geometry). */
  midY: number;
  /** X de cada passagem na laje (alinhado à diagonal da escada da instância). */
  passthroughXs: number[];
}

export class FacadeView extends Phaser.GameObjects.Container {
  private readonly smokeOrigin: { x: number; y: number };
  private smokeTimer: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene, inputs: FacadeInputs) {
    super(scene, 0, 0);

    const { x, width, roofY, baseY, midY } = inputs;

    // --- laje entre andares + pilares laterais + rodapé (estrutura do prédio)
    const frame = scene.add.graphics();
    frame.fillStyle(SLAB, 1);
    frame.fillRoundedRect(x, midY - 16, width, 32, { tl: 0, tr: 0, bl: 0, br: 0 });
    frame.lineStyle(2, WOOD, 0.55);
    frame.lineBetween(x, midY - 16, x + width, midY - 16);
    frame.lineBetween(x, midY + 14, x + width, midY + 14);
    // moldura interna da laje (vinco)
    frame.lineStyle(1.5, 0xa98d68, 0.6);
    frame.lineBetween(x + 8, midY, x + width - 8, midY);

    // passagens na laje sob cada quarto: alinhadas com a DIAGONAL da escada da
    // instância (topo em w/2−30, pouso em w/2+120). O gato que troca de andar
    // atravessa esta "porta" — os X prontos vêm do GameScene via geometria.
    for (const px of inputs.passthroughXs) {
      frame.fillStyle(0x4a3728, 0.92);
      frame.fillRoundedRect(px - 38, midY - 13, 76, 26, 6);
      frame.lineStyle(3, WOOD_LIGHT, 1);
      frame.strokeRoundedRect(px - 38, midY - 13, 76, 26, 6);
    }

    frame.fillStyle(WOOD, 1); // pilares laterais amarrando os andares
    frame.fillRoundedRect(x - 10, roofY, 18, baseY - roofY, 5);
    frame.fillRoundedRect(x + width - 8, roofY, 18, baseY - roofY, 5);
    frame.fillStyle(WOOD_LIGHT, 1); // friso claro nos pilares
    frame.fillRect(x - 10, roofY + 10, 4, baseY - roofY - 20);
    frame.fillRect(x + width - 8, roofY + 10, 4, baseY - roofY - 20);
    frame.fillStyle(WOOD, 1); // rodapé do prédio
    frame.fillRoundedRect(x - 14, baseY - 6, width + 28, 18, 6);
    this.add(frame);

    // --- telhado: faixa de telhas com beiral, cumeeira e ondulações
    const roof = scene.add.graphics();
    const roofH = roofY + 86;
    roof.fillStyle(ROOF, 1);
    roof.fillRoundedRect(x - 22, -86, width + 44, roofH, { tl: 10, tr: 10, bl: 4, br: 4 });
    // linhas de telha: arcos sobrepostos em fileiras
    for (let row = 0; row < 4; row++) {
      const y = -86 + 12 + row * Math.floor((roofH - 18) / 3.2);
      roof.lineStyle(2.5, ROOF_DARK, 0.55);
      for (let cx = x - 14 + (row % 2) * 12; cx < x + width + 8; cx += 26) {
        roof.beginPath();
        roof.arc(cx + 13, y, 13, Phaser.Math.DegToRad(190), Phaser.Math.DegToRad(350), false);
        roof.strokePath();
      }
      roof.lineStyle(1.5, ROOF_LIGHT, 0.3);
      roof.lineBetween(x - 10, y - 5, x + width + 10, y - 5);
    }
    // cumeeira clara no topo + sombra do beiral na base
    roof.lineStyle(4, ROOF_LIGHT, 0.75);
    roof.lineBetween(x - 12, -80, x + width + 12, -80);
    roof.fillStyle(0x4a3728, 0.14);
    roof.fillRect(x - 18, roofY - 8, width + 36, 8);
    this.add(roof);

    // --- chaminé (direita) + origem da fumaça
    const chimney = scene.add.graphics();
    chimney.fillStyle(0xa06046, 1);
    chimney.fillRect(x + width * 0.78, -84, 40, 52);
    chimney.lineStyle(3, ROOF_DARK, 1);
    chimney.strokeRect(x + width * 0.78, -84, 40, 52);
    chimney.fillStyle(0x7d4b35, 1);
    chimney.fillRect(x + width * 0.78 - 5, -92, 50, 12);
    this.add(chimney);
    this.smokeOrigin = { x: x + width * 0.78 + 20, y: -92 };

    // --- letreiro pendurado no telhado, no centro
    const signW = 250;
    const signX = x + width / 2;
    const signY = -46;
    const sign = scene.add.container(signX, signY);
    const board = scene.add.graphics();
    board.fillStyle(0x4a3728, 0.25);
    board.fillRoundedRect(-signW / 2 + 4, -21 + 5, signW, 46, 12); // sombra
    board.fillStyle(CREAM, 1);
    board.fillRoundedRect(-signW / 2, -21, signW, 46, 12);
    board.lineStyle(3.5, WOOD, 1);
    board.strokeRoundedRect(-signW / 2, -21, signW, 46, 12);
    // argolas de suspensão
    board.lineStyle(3, WOOD, 1);
    board.strokeCircle(-signW / 2 + 26, -26, 7);
    board.strokeCircle(signW / 2 - 26, -26, 7);
    sign.add(board);
    const label = scene.add
      .text(0, 1, "Cat Hotel", {
        fontFamily: "'Baloo 2', Nunito, 'Trebuchet MS', sans-serif",
        fontSize: "27px",
        color: "#4a3728"
      })
      .setOrigin(0.5);
    sign.add(label);
    // patinhas desenhadas flanqueando o texto (sem emoji — mantém o estilo)
    const pawG = scene.add.graphics();
    for (const px of [-signW / 2 + 30, signW / 2 - 30]) {
      pawG.fillStyle(WOOD, 1);
      for (const [tx, ty] of [[-7, -8], [0, -10], [7, -8]] as const) {
        pawG.fillCircle(px + tx, ty, 2.6);
      }
      pawG.fillEllipse(px, 2, 12, 9);
    }
    sign.add(pawG);
    this.add(sign);

    // fumaça da chaminé: puffs discretos em loop (ART §44 — moderação)
    ensureFallbackTexture(scene, FX_KEYS.puff);
    this.smokeTimer = scene.time.addEvent({
      delay: SMOKE_TICK_MS,
      loop: true,
      callback: this.puffSmoke,
      callbackScope: this
    });

    scene.add.existing(this);
    this.setDepth(-6); // acima do gramado (-10), abaixo das salas (0)
  }

  /** Um puff de fumaça: sobe devagar, deriva com o vento e some. */
  private puffSmoke(): void {
    const scene = this.scene as Phaser.Scene;
    if (!scene.textures.exists(FX_KEYS.puff)) return;
    const img = scene.add
      .image(this.smokeOrigin.x + (Math.random() - 0.5) * 10, this.smokeOrigin.y, FX_KEYS.puff)
      .setDepth(-5)
      .setScale(1.05 + Math.random() * 0.3)
      .setTint(0xf3e9d2)
      .setAlpha(0.8);
    scene.tweens.add({
      targets: img,
      x: img.x + 20 + Math.random() * 14,
      y: img.y - 64 - Math.random() * 22,
      scale: img.scale * 1.8,
      alpha: 0,
      duration: 4600,
      ease: "Sine.easeOut",
      onComplete: () => img.destroy()
    });
  }

  override destroy(fromScene?: boolean): void {
    this.smokeTimer.remove(false);
    super.destroy(fromScene);
  }
}
