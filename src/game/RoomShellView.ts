// RoomShellView — camada ESTRUTURAL da sala (ART §15-16): parede, piso com
// banho, rodapé/tábuas/azulejo, janelas (glow/luz/poça), porta alinhada ao nav
// point LOCAL, bandeirolas, moldura (estado selecionado), véu quente da noite,
// placa com nome e overlay de sala bloqueada + cadeado.
// Decomposição da antiga RoomView (§19): mesmo desenho e mesmo z-order interno
// — mover não reescreve. Kind-specifics saem de type.kind (nunca de ids).

import Phaser from "phaser";
import type { RoomTypeDefinition } from "../types/game";
import { hotelGeometry } from "../world/hotelGeometry";
import { FX_KEYS, ROOM_TEX, ensureFallbackTexture } from "./textures";

const WALL_STRIP_HEIGHT = hotelGeometry.floorInset;
const SELECTION_COLOR = 0xe8a24d;
const FRAME_COLOR = 0x8a6a4a;
// A porta NÃO cobre a parede inteira (era o que fazia cada sala parecer um
// cercado de portas): altura proporcional e janelas fora do eixo da porta.
const DOOR_WALL_RATIO = 0.56;
const WASH_COLOR = 0xf6ecd8; // "lava" a textura de madeira (ART §16: cenário menos saturado)
const WASH_ALPHA = 0.42;
const FLOOR_WASH_ALPHA = 0.25;
const BASEBOARD_COLOR = 0xcbb391; // rodapé: ancora a base da parede
const FLOOR_PLANK_LINE = 0xa97e4f; // linhas de tábua no piso
const WINDOW_H_PRIVATE = 118;
const WINDOW_H_COMMON = 148;
const LOCKED_OVERLAY_COLOR = 0x8a6a4a; // marrom quente (não cinza "desabilitado")
const LOCKED_OVERLAY_ALPHA = 0.34;

/** Entradas da casca: tipo estático + dimensões do bounds da instância. */
export interface RoomShellInputs {
  type: RoomTypeDefinition;
  /** Dimensões do footprint no mundo (worldBoundsForRoom). */
  width: number;
  height: number;
  /** Altura da parede = height − faixa de piso. */
  wallHeight: number;
  name: string;
}

export class RoomShellView extends Phaser.GameObjects.Container {
  private readonly roomWidth: number;
  private readonly roomHeight: number;
  private readonly wallHeight: number;
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly lockedOverlay: Phaser.GameObjects.Container;
  private readonly windows: Phaser.GameObjects.Image[] = [];
  private readonly windowGlows: Phaser.GameObjects.Image[] = [];
  private readonly windowLights: Phaser.GameObjects.Graphics[] = [];
  private readonly windowPools: Phaser.GameObjects.Image[] = [];
  /** Véu quente interno da noite (âmbar multiplicativo sobre parede+piso). */
  private readonly nightWarm: Phaser.GameObjects.Rectangle;
  private readonly nameLabel: Phaser.GameObjects.Text;
  private readonly nameSign: Phaser.GameObjects.Container;
  private selected = false;

  constructor(scene: Phaser.Scene, inputs: RoomShellInputs) {
    super(scene, 0, 0);
    const kind = inputs.type.kind;
    this.roomWidth = inputs.width;
    this.roomHeight = inputs.height;
    this.wallHeight = inputs.wallHeight;

    for (const key of [ROOM_TEX.wall, ROOM_TEX.floor, ROOM_TEX.window, ROOM_TEX.door]) {
      ensureFallbackTexture(scene, key);
    }

    // parede e piso
    const wall = scene.add.image(0, 0, ROOM_TEX.wall).setOrigin(0, 0);
    wall.setDisplaySize(this.roomWidth, this.wallHeight);
    this.add(wall);

    // banho claro sobre a madeira: o cenário não deve competir com os gatos
    this.add(
      scene.add.rectangle(0, 0, this.roomWidth, this.wallHeight, WASH_COLOR, WASH_ALPHA).setOrigin(0, 0)
    );

    const floor = scene.add.image(0, this.wallHeight, ROOM_TEX.floor).setOrigin(0, 0);
    floor.setDisplaySize(this.roomWidth, WALL_STRIP_HEIGHT);
    this.add(floor);
    // Área de Serviço: piso mais FRIO (cozinha) — playtest Yuki: comum e serviço
    // pareciam o mesmo cômodo. Lava azulada + rejunte de azulejo em vez de tábuas.
    const floorWashColor = kind === "service" ? 0xdfe4e8 : WASH_COLOR;
    const floorWashAlpha = kind === "service" ? 0.4 : FLOOR_WASH_ALPHA;
    this.add(
      scene.add.rectangle(0, this.wallHeight, this.roomWidth, WALL_STRIP_HEIGHT, floorWashColor, floorWashAlpha).setOrigin(0, 0)
    );

    // rodapé na base da parede + linhas de tábua: dão "peso" ao chão
    this.add(
      scene.add.rectangle(0, this.wallHeight - 8, this.roomWidth, 8, BASEBOARD_COLOR, 0.9).setOrigin(0, 0)
    );
    const planks = scene.add.graphics();
    planks.lineStyle(2, FLOOR_PLANK_LINE, 0.22);
    if (kind === "service") {
      // rejunte de azulejo (cozinha): grade clara em vez de tábuas
      planks.lineStyle(1.6, 0x8fa0ad, 0.3);
      for (let tx = 0; tx <= this.roomWidth; tx += 46) {
        planks.lineBetween(tx, this.wallHeight, tx, this.wallHeight + WALL_STRIP_HEIGHT);
      }
      planks.lineStyle(1.6, 0x8fa0ad, 0.3);
      for (let ty = 1; ty <= 2; ty++) {
        planks.lineBetween(0, this.wallHeight + (WALL_STRIP_HEIGHT * ty) / 3, this.roomWidth, this.wallHeight + (WALL_STRIP_HEIGHT * ty) / 3);
      }
    } else {
      planks.lineBetween(0, this.wallHeight + WALL_STRIP_HEIGHT * 0.38, this.roomWidth, this.wallHeight + WALL_STRIP_HEIGHT * 0.38);
      planks.lineBetween(0, this.wallHeight + WALL_STRIP_HEIGHT * 0.72, this.roomWidth, this.wallHeight + WALL_STRIP_HEIGHT * 0.72);
    }
    this.add(planks);

    // janelas (1 nos quartos, deslocada para não cair atrás da porta; 2 nas áreas)
    // com brilho aditivo que acende à noite (setNight)
    ensureFallbackTexture(scene, FX_KEYS.glow);
    const windowCount = kind === "private" ? 1 : 2;
    const windowY = Math.min(92, this.wallHeight * 0.44);
    const windowTex = scene.textures.get(ROOM_TEX.window).getSourceImage();
    const windowH = kind === "private" ? WINDOW_H_PRIVATE : WINDOW_H_COMMON;
    const windowAspect = windowTex.width / windowTex.height;
    for (let i = 0; i < windowCount; i++) {
      const wx = kind === "private"
        ? this.roomWidth * 0.26
        : (this.roomWidth * (i + 1)) / (windowCount + 1);
      const glow = scene.add
        .image(wx, windowY, FX_KEYS.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(windowH * 2.2, windowH * 2.2)
        .setAlpha(0);
      this.add(glow);
      this.windowGlows.push(glow);
      const win = scene.add.image(wx, windowY, ROOM_TEX.window).setOrigin(0.5, 0.5);
      win.setDisplaySize(windowH * windowAspect, windowH);
      this.add(win);
      this.windows.push(win);
      // painel de luz sobre o vidro: o asset tem céu diurno "assado" — à noite
      // a luz interna quente vence o céu (ADD, some de dia)
      const light = scene.add.graphics();
      light.fillStyle(0xffe2a0, 1);
      light.fillRoundedRect(
        wx - windowH * 0.3,
        windowY - windowH * 0.34,
        windowH * 0.6,
        windowH * 0.66,
        windowH * 0.18
      );
      light.setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      this.add(light);
      this.windowLights.push(light);

      // poça de luz da janela NO PISO à noite (playtest Yuki: noite não pode ser
      // só tint azul — a luz precisa "vazar" para dentro do cômodo)
      const pool = scene.add
        .image(wx, this.wallHeight + WALL_STRIP_HEIGHT * 0.42, FX_KEYS.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(windowH * 2.1, WALL_STRIP_HEIGHT * 1.35)
        .setAlpha(0)
        .setDepth(-1);
      this.add(pool);
      this.windowPools.push(pool);
    }

    // porta (alinhada ao nav point "door" — em LOCAL) — altura proporcional
    const doorNav = inputs.type.navigationPoints.find(p => p.id === "door");
    const doorX = doorNav ? doorNav.x : this.roomWidth / 2;
    const doorTex = scene.textures.get(ROOM_TEX.door).getSourceImage();
    const doorScale = (this.wallHeight * DOOR_WALL_RATIO) / doorTex.height;
    this.add(
      scene.add.image(doorX, this.wallHeight, ROOM_TEX.door).setOrigin(0.5, 1).setScale(doorScale)
    );

    // bandeirolas nas salas grandes (cozy, preenche a parede nua). Fica na casca
    // (e abaixo do papel de parede do interior) para continuar sob a placa de nome.
    if (kind !== "private") {
      this.add(this.drawBunting(scene));
    }

    // moldura desenhada (contorno consistente independente do asset)
    this.frame = scene.add.graphics();
    this.drawFrame();
    this.add(this.frame);

    // véu quente da noite (acima de tudo dentro da sala, sob o overlay global)
    this.nightWarm = scene.add
      .rectangle(0, 0, this.roomWidth, this.roomHeight, 0xe8c078, 0)
      .setOrigin(0, 0)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.add(this.nightWarm);

    // nome da sala — placa de papel com borda marrom (acabamento Kamaeru)
    this.nameLabel = scene.add
      .text(0, 0, inputs.name, {
        fontFamily: "'Baloo 2', Nunito, 'Trebuchet MS', sans-serif",
        fontSize: "17px",
        color: "#4a3728"
      })
      .setOrigin(0, 0.5);
    const signBg = scene.add.graphics();
    signBg.fillStyle(0xfdf6e7, 0.95);
    signBg.lineStyle(3, 0x8a6a4a, 1);
    signBg.fillRoundedRect(0, -16, this.nameLabel.width + 22, 32, 11);
    signBg.strokeRoundedRect(0, -16, this.nameLabel.width + 22, 32, 11);
    this.nameSign = scene.add.container(12, 18, [signBg, this.nameLabel]);
    this.nameLabel.setPosition(11, 1);
    this.add(this.nameSign);

    // overlay de sala bloqueada + cadeado
    ensureFallbackTexture(scene, FX_KEYS.lock);
    const shade = scene.add.graphics();
    shade.fillStyle(LOCKED_OVERLAY_COLOR, LOCKED_OVERLAY_ALPHA);
    shade.fillRoundedRect(0, 0, this.roomWidth, this.roomHeight, 12);
    const lock = scene.add.image(this.roomWidth / 2, this.roomHeight / 2, FX_KEYS.lock);
    this.lockedOverlay = scene.add.container(0, 0, [shade, lock]);
    this.lockedOverlay.setVisible(false);
    this.add(this.lockedOverlay);
  }

  /**
   * Anoitecer (k 0→1): janelas ganham tint quente e brilho aditivo — o hotel
   * "acende as luzes" (GameScene chama a cada mudança do k do relógio). As
   * contribuições do lustre ficam no RoomInteriorView.
   */
  setNight(k: number): void {
    const g = Math.round(255 - 45 * k);
    const b = Math.round(255 - 118 * k);
    const tint = (255 << 16) | (g << 8) | b;
    for (const win of this.windows) {
      if (k > 0) win.setTint(tint);
      else win.clearTint();
    }
    for (const glow of this.windowGlows) glow.setAlpha(0.28 * k);
    for (const light of this.windowLights) light.setAlpha(0.55 * k);
    // poças de luz no piso + véu âmbar interno: a noite "aconchega" o cômodo
    for (const pool of this.windowPools) pool.setAlpha(0.34 * k);
    this.nightWarm.setFillStyle(0xe8c078, 0.16 * k);
  }

  /** Moldura muda de cor/espessura quando a sala está selecionada. */
  setSelected(selected: boolean): void {
    if (selected === this.selected) return;
    this.selected = selected;
    this.drawFrame();
  }

  /** Sala bloqueada: escurecida + cadeado; placa de nome atenuada. */
  setLocked(locked: boolean): void {
    this.lockedOverlay.setVisible(locked);
    this.nameSign.setAlpha(locked ? 0.6 : 1);
  }

  /** Varal de triângulos alternados no topo da parede (Graphics único). */
  private drawBunting(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
    const g = scene.add.graphics();
    const ropeY = 14;
    const flagW = 30;
    const flagH = 26;
    const colors = [0xd98e4a, 0x7fa06b, 0xe0b34a];
    g.lineStyle(2.5, 0x8a6a4a, 0.9);
    g.lineBetween(14, ropeY, this.roomWidth - 14, ropeY);
    const count = Math.floor((this.roomWidth - 40) / (flagW + 8));
    for (let i = 0; i < count; i++) {
      const x = 22 + i * (flagW + 8) + (this.roomWidth - 44 - count * (flagW + 8)) / 2;
      const color = colors[i % colors.length];
      g.fillStyle(color, 0.95);
      g.fillTriangle(x, ropeY, x + flagW, ropeY, x + flagW / 2, ropeY + flagH);
      g.lineStyle(1.5, 0x8a6a4a, 0.35);
      g.strokeTriangle(x, ropeY, x + flagW, ropeY, x + flagW / 2, ropeY + flagH);
    }
    return g;
  }

  private drawFrame(): void {
    this.frame.clear();
    this.frame.lineStyle(this.selected ? 7 : 5, this.selected ? SELECTION_COLOR : FRAME_COLOR, 0.95);
    this.frame.strokeRoundedRect(-4, -4, this.roomWidth + 8, this.roomHeight + 8, 14);
  }
}
