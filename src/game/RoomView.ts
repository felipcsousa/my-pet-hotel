// RoomView — cenário dollhouse lateral (ART §15): parede, piso, janelas, porta,
// moldura, nome, estado locked (escurecido + cadeado), decal de higiene e
// slots clicáveis no modo build. Tudo derivado do RoomDefinition + RoomState.

import Phaser from "phaser";
import type { RoomDefinition, RoomState } from "../types/game";
import { FLOOR_INSET } from "../data/rooms";
import { FX_KEYS, ROOM_TEX, ensureFallbackTexture } from "./textures";

// Altura da faixa de piso = FLOOR_INSET (fonte: src/data/rooms.ts, mesma
// constante usada por slots/nav points na simulação).
const WALL_STRIP_HEIGHT = FLOOR_INSET;
const SELECTION_COLOR = 0xe8a24d;
const FRAME_COLOR = 0x8a6a4a;
const SLOT_HIT_HALF_WIDTH = 34;
const SLOT_HIT_HALF_HEIGHT = 26;
// A porta NÃO cobre a parede inteira (era o que fazia cada sala parecer um
// cercado de portas): altura proporcional e janelas fora do eixo da porta.
const DOOR_WALL_RATIO = 0.56;
const WASH_COLOR = 0xf6ecd8; // "lava" a textura de madeira (ART §16: cenário menos saturado)
const WASH_ALPHA = 0.42;
const FLOOR_WASH_ALPHA = 0.25;
const BASEBOARD_COLOR = 0xcbb391; // rodapé: ancora a base da parede
const FLOOR_PLANK_LINE = 0xa97e4f; // linhas de tábua no piso
const DOORMAT_COLOR = 0xe6d3ac; // tapete sob a porta (peso visual)
const WINDOW_H_PRIVATE = 118;
const WINDOW_H_COMMON = 148;
const LOCKED_OVERLAY_COLOR = 0x8a6a4a; // marrom quente (não cinza "desabilitado")
const LOCKED_OVERLAY_ALPHA = 0.34;
const HYGIENE_DIRT_THRESHOLD = 60;
const DIRT_SPOTS = [
  { fx: 0.2, fy: 30 },
  { fx: 0.5, fy: 58 },
  { fx: 0.74, fy: 22 },
  { fx: 0.36, fy: 70 }
];

interface SlotMarker {
  slotId: string;
  localX: number;
  localY: number;
  image: Phaser.GameObjects.Image;
}

export class RoomView extends Phaser.GameObjects.Container {
  readonly roomDefinition: RoomDefinition;

  private readonly roomWidth: number;
  private readonly roomHeight: number;
  private readonly wallHeight: number;
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly lockedOverlay: Phaser.GameObjects.Container;
  private readonly dirtSpots: Phaser.GameObjects.Image[] = [];
  private readonly slotMarkers: SlotMarker[] = [];
  private readonly windows: Phaser.GameObjects.Image[] = [];
  private readonly windowGlows: Phaser.GameObjects.Image[] = [];
  private readonly windowLights: Phaser.GameObjects.Graphics[] = [];
  private readonly windowPools: Phaser.GameObjects.Image[] = [];
  /** Véu quente interno da noite (âmbar multiplicativo sobre parede+piso). */
  private readonly nightWarm: Phaser.GameObjects.Rectangle;
  private readonly lampGlows: Phaser.GameObjects.Image[] = [];
  private readonly lampCones: Phaser.GameObjects.Graphics[] = [];
  private readonly clockHour: Phaser.GameObjects.Graphics | null;
  private readonly clockMinute: Phaser.GameObjects.Graphics | null;
  private lastClockMin = -1;
  private readonly nameLabel: Phaser.GameObjects.Text;
  private readonly nameSign: Phaser.GameObjects.Container;
  private selected = false;

  constructor(scene: Phaser.Scene, def: RoomDefinition) {
    super(scene, def.bounds.x, def.bounds.y);
    this.roomDefinition = def;
    this.roomWidth = def.bounds.width;
    this.roomHeight = def.bounds.height;
    this.wallHeight = this.roomHeight - WALL_STRIP_HEIGHT;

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
    const floorWashColor = def.kind === "service" ? 0xdfe4e8 : WASH_COLOR;
    const floorWashAlpha = def.kind === "service" ? 0.4 : FLOOR_WASH_ALPHA;
    this.add(
      scene.add.rectangle(0, this.wallHeight, this.roomWidth, WALL_STRIP_HEIGHT, floorWashColor, floorWashAlpha).setOrigin(0, 0)
    );

    // rodapé na base da parede + linhas de tábua: dão "peso" ao chão
    this.add(
      scene.add.rectangle(0, this.wallHeight - 8, this.roomWidth, 8, BASEBOARD_COLOR, 0.9).setOrigin(0, 0)
    );
    const planks = scene.add.graphics();
    planks.lineStyle(2, FLOOR_PLANK_LINE, 0.22);
    if (def.kind === "service") {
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

    // --- densidade interior (Stardew: nenhuma superfície lisa) ---------------
    this.add(this.drawWallpaper(scene));

    // tapete: âncora a zona de convívio de cada sala
    this.add(this.drawRug(scene));

    // lustre pendente nos quartos (acende à noite via setNight)
    if (def.kind === "private") {
      this.add(this.drawLamp(scene, this.roomWidth * 0.58));
    }

    // relógio de parede FUNCIONAL na área comum (GameScene seta a hora do jogo)
    let hourHand: Phaser.GameObjects.Graphics | null = null;
    let minuteHand: Phaser.GameObjects.Graphics | null = null;
    if (def.kind === "common") {
      const clock = this.drawWallClock(scene, 142, 96);
      this.add(clock.root);
      hourHand = clock.hour;
      minuteHand = clock.minute;
    }
    this.clockHour = hourHand;
    this.clockMinute = minuteHand;

    // decal de higiene (manchas discretas no piso)
    for (const spot of DIRT_SPOTS) {
      ensureFallbackTexture(scene, FX_KEYS.dirt);
      const dirt = scene.add
        .image(spot.fx * this.roomWidth, this.wallHeight + spot.fy, FX_KEYS.dirt)
        .setAlpha(0);
      this.dirtSpots.push(dirt);
      this.add(dirt);
    }

    // janelas (1 nos quartos, deslocada para não cair atrás da porta; 2 nas áreas)
    // com brilho aditivo que acende à noite (setNight)
    ensureFallbackTexture(scene, FX_KEYS.glow);
    const windowCount = def.kind === "private" ? 1 : 2;
    const windowY = Math.min(92, this.wallHeight * 0.44);
    const windowTex = scene.textures.get(ROOM_TEX.window).getSourceImage();
    const windowH = def.kind === "private" ? WINDOW_H_PRIVATE : WINDOW_H_COMMON;
    const windowAspect = windowTex.width / windowTex.height;
    for (let i = 0; i < windowCount; i++) {
      const wx = def.kind === "private"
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

    // porta (alinhada ao nav point "door") — altura proporcional à parede
    const doorNav = def.navigationPoints.find(p => p.id === "door");
    const doorX = doorNav ? doorNav.x - def.bounds.x : this.roomWidth / 2;
    const doorTex = scene.textures.get(ROOM_TEX.door).getSourceImage();
    const doorScale = (this.wallHeight * DOOR_WALL_RATIO) / doorTex.height;
    this.add(
      scene.add.image(doorX, this.wallHeight, ROOM_TEX.door).setOrigin(0.5, 1).setScale(doorScale)
    );

    // tapete na frente da porta: ancora a porta e a linha de caminhada
    const doormat = scene.add.graphics();
    doormat.fillStyle(DOORMAT_COLOR, 0.95);
    doormat.lineStyle(2, 0xb99d6f, 0.7);
    doormat.fillEllipse(doorX, this.wallHeight + 20, 88, 24);
    doormat.strokeEllipse(doorX, this.wallHeight + 20, 88, 24);
    this.add(doormat);

    // bandeirolas nas salas grandes (cozy, preenche a parede nua)
    if (def.kind !== "private") {
      this.add(this.drawBunting(scene));
    }

    // (escadas agora são funcionais por quarto — ver src/game/StairView.ts)

    // identidade da área de serviço: prateleira com potinhos + cesta de vime
    if (def.kind === "service") {
      this.add(this.drawServiceProps(scene));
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
      .text(0, 0, def.label, {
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

    // marcadores de slot (modo build)
    for (const slot of def.furnitureSlots) {
      ensureFallbackTexture(scene, FX_KEYS.slot);
      const marker = scene.add
        .image(slot.x - def.bounds.x, slot.y - def.bounds.y, FX_KEYS.slot)
        .setVisible(false);
      this.slotMarkers.push({ slotId: slot.id, localX: marker.x, localY: marker.y, image: marker });
      this.add(marker);
    }

    // overlay de sala bloqueada + cadeado
    ensureFallbackTexture(scene, FX_KEYS.lock);
    const shade = scene.add.graphics();
    shade.fillStyle(LOCKED_OVERLAY_COLOR, LOCKED_OVERLAY_ALPHA);
    shade.fillRoundedRect(0, 0, this.roomWidth, this.roomHeight, 12);
    const lock = scene.add.image(this.roomWidth / 2, this.roomHeight / 2, FX_KEYS.lock);
    this.lockedOverlay = scene.add.container(0, 0, [shade, lock]);
    this.lockedOverlay.setVisible(false);
    this.add(this.lockedOverlay);

    scene.add.existing(this);
    this.setDepth(0);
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

  /**
   * Anoitecer (k 0→1): janelas ganham tint quente e brilho aditivo, lustres
   * acendem com cone de luz — o hotel "acende as luzes" (GameScene chama a
   * cada frame com o k do relógio).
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
    for (const bulb of this.lampGlows) bulb.setAlpha(0.42 * k);
    for (const cone of this.lampCones) cone.setAlpha(0.13 * k);
  }

  /** Hora do jogo no relógio de parede (GameScene chama quando muda o minuto). */
  setClock(hour: number, minute: number): void {
    if (minute === this.lastClockMin || !this.clockHour || !this.clockMinute) return;
    this.lastClockMin = minute;
    const DEG = Math.PI / 180;
    this.clockHour.setRotation(((hour % 12) * 30 + minute * 0.5) * DEG);
    this.clockMinute.setRotation(minute * 6 * DEG);
  }

  /** Papel de parede sutil por tipo de sala (bolinhas/stripes/bandas). */
  private drawWallpaper(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
    const g = scene.add.graphics();
    if (this.roomDefinition.kind === "private") {
      g.fillStyle(0xd9865f, 0.07); // bolinhas terracota
      for (let row = 0; row * 40 < this.wallHeight - 24; row++) {
        for (let col = 0; col * 44 < this.roomWidth; col++) {
          const cx = 22 + col * 44 + (row % 2) * 22;
          g.fillCircle(cx, 26 + row * 40, 3.2);
        }
      }
    } else if (this.roomDefinition.kind === "common") {
      g.lineStyle(7, 0x7fa66a, 0.06); // listras verticais sage
      for (let x = 18; x < this.roomWidth; x += 36) {
        g.lineBetween(x, 6, x, this.wallHeight - 10);
      }
    } else {
      g.lineStyle(6, 0x9aa4bd, 0.06); // bandas horizontais (azulejo alto)
      for (let y = 18; y < this.wallHeight - 10; y += 30) {
        g.lineBetween(6, y, this.roomWidth - 6, y);
      }
    }
    // friso de coroamento (moldura superior da parede)
    g.lineStyle(3, 0xd9c39a, 0.75);
    g.lineBetween(4, 8, this.roomWidth - 4, 8);
    return g;
  }

  /** Tapete da zona de convívio: oval nos quartos, passadeira nas áreas. */
  private drawRug(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
    const g = scene.add.graphics();
    const ry = this.roomHeight - WALL_STRIP_HEIGHT / 2;
    const kind = this.roomDefinition.kind;
    if (kind === "common") {
      const x0 = 130;
      const x1 = this.roomWidth - 250; // deixa a escada livre
      g.fillStyle(0xd9865f, 0.55);
      g.fillEllipse((x0 + x1) / 2, ry, x1 - x0, 44);
      g.fillStyle(0xf3ddcd, 0.75);
      g.fillEllipse((x0 + x1) / 2, ry, x1 - x0 - 18, 32);
      g.lineStyle(2, 0xb9764d, 0.5);
      g.strokeEllipse((x0 + x1) / 2, ry, x1 - x0 - 48, 20);
    } else if (kind === "private") {
      g.fillStyle(0x7fa66a, 0.5);
      g.fillEllipse(this.roomWidth / 2, ry, 232, 48);
      g.fillStyle(0xf3ddcd, 0.7);
      g.fillEllipse(this.roomWidth / 2, ry, 198, 36);
      g.lineStyle(2, 0x5e7a4b, 0.5);
      g.strokeEllipse(this.roomWidth / 2, ry, 150, 26);
    } else {
      for (const dx of [-100, 100]) {
        g.fillStyle(0xf3ddcd, 0.7);
        g.fillEllipse(this.roomWidth / 2 + dx, ry, 130, 34);
        g.lineStyle(2, 0xb99d6f, 0.55);
        g.strokeEllipse(this.roomWidth / 2 + dx, ry, 130, 34);
      }
    }
    return g;
  }

  /** Lustre pendente: corda, cúpula, lâmpada + cone de luz à noite. */
  private drawLamp(scene: Phaser.Scene, x: number): Phaser.GameObjects.Container {
    const c = scene.add.container(x, 0);
    const cord = scene.add.graphics();
    cord.lineStyle(2.5, 0x8a6a4a, 1);
    cord.lineBetween(0, 0, 0, 18);
    c.add(cord);
    const shade = scene.add.graphics();
    shade.fillStyle(0xd9865f, 1);
    shade.fillTriangle(-17, 38, 17, 38, 0, 18);
    shade.lineStyle(2, 0xb9764d, 1);
    shade.strokeTriangle(-17, 38, 17, 38, 0, 18);
    shade.fillStyle(0xffe9b0, 1);
    shade.fillCircle(0, 38, 5);
    c.add(shade);

    ensureFallbackTexture(scene, FX_KEYS.glow);
    const glow = scene.add
      .image(0, 54, FX_KEYS.glow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(120, 120)
      .setAlpha(0);
    c.add(glow);
    this.lampGlows.push(glow);

    const cone = scene.add.graphics();
    cone.fillStyle(0xffe2a0, 1);
    cone.fillTriangle(-14, 40, 14, 40, 84, this.roomHeight - WALL_STRIP_HEIGHT + 24);
    cone.fillTriangle(-14, 40, 14, 40, -84, this.roomHeight - WALL_STRIP_HEIGHT + 24);
    cone.setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    c.add(cone);
    this.lampCones.push(cone);
    return c;
  }

  /** Prateleira com potinhos + cesta de vime: a "despensa" da área de serviço. */
  private drawServiceProps(scene: Phaser.Scene): Phaser.GameObjects.Container {
    const c = scene.add.container();

    // prateleira na parede esquerda com 3 potinhos
    const shelfX = 130;
    const shelfY = Math.round(this.wallHeight * 0.52);
    const shelf = scene.add.graphics();
    shelf.lineStyle(3, 0x8a6a4a, 1); // suportes
    shelf.lineBetween(shelfX - 62, shelfY, shelfX - 62, shelfY + 14);
    shelf.lineBetween(shelfX + 62, shelfY, shelfX + 62, shelfY + 14);
    shelf.fillStyle(0xb98d5f, 1);
    shelf.fillRoundedRect(shelfX - 75, shelfY - 6, 150, 12, 4);
    shelf.lineStyle(2.5, 0x8a6a4a, 1);
    shelf.strokeRoundedRect(shelfX - 75, shelfY - 6, 150, 12, 4);
    // potinhos (cerâmica, ervas, peixe seco — paleta do jogo)
    const jars: Array<[number, number, number]> = [
      [shelfX - 42, 22, 0xd9865f],
      [shelfX + 2, 26, 0x7fa66a],
      [shelfX + 44, 20, 0xfdf6e7]
    ];
    for (const [jx, jh, color] of jars) {
      shelf.fillStyle(color, 1);
      shelf.fillRoundedRect(jx - jh * 0.3, shelfY - 6 - jh, jh * 0.6, jh, 6);
      shelf.lineStyle(2, 0x8a6a4a, 0.9);
      shelf.strokeRoundedRect(jx - jh * 0.3, shelfY - 6 - jh, jh * 0.6, jh, 6);
      shelf.fillStyle(0x6b5138, 1);
      shelf.fillRect(jx - jh * 0.34, shelfY - 8 - jh, jh * 0.68, 5);
    }
    c.add(shelf);

    // cesta de vime com tampa: longe do pouso da escada do Quarto 4 (x≈1522)
    const bx = this.roomWidth - 210;
    const by = this.roomHeight - WALL_STRIP_HEIGHT / 2 + 8;
    const basket = scene.add.graphics();
    basket.fillStyle(0xb99d6f, 0.35); // sombra de contato
    basket.fillEllipse(bx, by + 4, 76, 16);
    basket.fillStyle(0xc9a06b, 1); // corpo
    basket.fillEllipse(bx, by - 12, 66, 34);
    basket.lineStyle(2, 0x8a6a4a, 0.85);
    for (const dy of [-18, -12, -6]) {
      basket.lineBetween(bx - 30, by + dy + 2, bx + 30, by + dy); // vime
    }
    basket.fillEllipse(bx, by - 26, 70, 18); // tampa
    basket.lineStyle(2.5, 0x8a6a4a, 0.9);
    basket.strokeEllipse(bx, by - 26, 70, 18);
    basket.fillStyle(0x8a6a4a, 1);
    basket.fillCircle(bx, by - 30, 4); // fecho
    c.add(basket);
    return c;
  }

  /** Relógio de parede analógico: ponteiros giram com a hora do jogo. */
  private drawWallClock(
    scene: Phaser.Scene,
    cx: number,
    cy: number
  ): { root: Phaser.GameObjects.Container; hour: Phaser.GameObjects.Graphics; minute: Phaser.GameObjects.Graphics } {
    const root = scene.add.container(cx, cy);
    const face = scene.add.graphics();
    face.fillStyle(0x4a3728, 0.2);
    face.fillCircle(2, 3, 24);
    face.fillStyle(0xfdf6e7, 1);
    face.fillCircle(0, 0, 22);
    face.lineStyle(3.5, 0x8a6a4a, 1);
    face.strokeCircle(0, 0, 22);
    face.lineStyle(2, 0x8a6a4a, 0.85);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x1 = Math.sin(a) * 17;
      const y1 = -Math.cos(a) * 17;
      face.lineBetween(x1, y1, Math.sin(a) * 20, -Math.cos(a) * 20);
    }
    root.add(face);

    const hour = scene.add.graphics();
    hour.lineStyle(3.5, 0x4a3728, 1);
    hour.lineBetween(0, 2, 0, -10);
    root.add(hour);

    const minute = scene.add.graphics();
    minute.lineStyle(2.5, 0x4a3728, 1);
    minute.lineBetween(0, 3, 0, -16);
    root.add(minute);

    const pin = scene.add.graphics();
    pin.fillStyle(0xc06b45, 1);
    pin.fillCircle(0, 0, 2.6);
    root.add(pin);
    return { root, hour, minute };
  }

  /** Espelha RoomState + flags de modo. Chamado a cada frame pelo GameScene. */
  sync(state: RoomState, buildMode: boolean, selected: boolean): void {
    const locked = !state.unlocked;
    this.lockedOverlay.setVisible(locked);
    this.nameSign.setAlpha(locked ? 0.6 : 1);

    if (selected !== this.selected) {
      this.selected = selected;
      this.drawFrame();
    }

    // slots: visíveis apenas em modo build, sala destrancada e slot vazio
    for (const marker of this.slotMarkers) {
      const occupied = state.furniture.some(f => f.slotId === marker.slotId);
      marker.image.setVisible(buildMode && !locked && !occupied);
    }

    // higiene: manchas aparecem gradualmente abaixo do limite
    const dirtAlpha =
      state.unlocked && state.hygiene < HYGIENE_DIRT_THRESHOLD
        ? ((HYGIENE_DIRT_THRESHOLD - state.hygiene) / HYGIENE_DIRT_THRESHOLD) * 0.6
        : 0;
    for (const dirt of this.dirtSpots) dirt.setAlpha(dirtAlpha);
  }

  /** Slot clicável sob um ponto do mundo (só marca se estiver visível). */
  findSlotAt(worldX: number, worldY: number): string | null {
    const lx = worldX - this.x;
    const ly = worldY - this.y;
    for (const marker of this.slotMarkers) {
      if (!marker.image.visible) continue;
      if (
        Math.abs(lx - marker.localX) <= SLOT_HIT_HALF_WIDTH &&
        Math.abs(ly - marker.localY) <= SLOT_HIT_HALF_HEIGHT
      ) {
        return marker.slotId;
      }
    }
    return null;
  }

  containsPoint(worldX: number, worldY: number): boolean {
    return (
      worldX >= this.x &&
      worldX <= this.x + this.roomWidth &&
      worldY >= this.y &&
      worldY <= this.y + this.roomHeight
    );
  }

  private drawFrame(): void {
    this.frame.clear();
    this.frame.lineStyle(this.selected ? 7 : 5, this.selected ? SELECTION_COLOR : FRAME_COLOR, 0.95);
    this.frame.strokeRoundedRect(-4, -4, this.roomWidth + 8, this.roomHeight + 8, 14);
  }
}
