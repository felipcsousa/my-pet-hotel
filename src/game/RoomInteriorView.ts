// RoomInteriorView — densidade decorativa da sala (Stardew: nenhuma superfície
// lisa): papel de parede, tapetes, lustre pendente (quartos), relógio de parede
// FUNCIONAL (área comum), tapete da porta, props da despensa (serviço) e
// manchas de higiene. As contribuições noturnas do lustre (glow/cone) e a hora
// do relógio são controladas pela RoomView via setNight/setClock/setHygiene.
// Decomposição da antiga RoomView (§19): mesmo desenho, mesmo z-order interno.

import Phaser from "phaser";
import type { RoomTypeDefinition } from "../types/game";
import { hotelGeometry } from "../world/hotelGeometry";
import { FX_KEYS, ensureFallbackTexture } from "./textures";

const WALL_STRIP_HEIGHT = hotelGeometry.floorInset;
const DOORMAT_COLOR = 0xe6d3ac; // tapete sob a porta (peso visual)
const HYGIENE_DIRT_THRESHOLD = 60;
const DIRT_SPOTS = [
  { fx: 0.2, fy: 30 },
  { fx: 0.5, fy: 58 },
  { fx: 0.74, fy: 22 },
  { fx: 0.36, fy: 70 }
];
// Compensação de sala bloqueada: o véu marrom da casca cobre parede/piso, mas
// o interior renderiza ACIMA da casca — atenuamos o container para ler como
// "sob o véu" (≈ o mesmo resultado de antes da decomposição).
const LOCKED_INTERIOR_ALPHA = 0.66;

/** Entradas do interior: tipo estático + dimensões do bounds da instância. */
export interface RoomInteriorInputs {
  type: RoomTypeDefinition;
  width: number;
  height: number;
  wallHeight: number;
}

export class RoomInteriorView extends Phaser.GameObjects.Container {
  private readonly roomWidth: number;
  private readonly roomHeight: number;
  private readonly wallHeight: number;
  private readonly dirtSpots: Phaser.GameObjects.Image[] = [];
  private readonly lampGlows: Phaser.GameObjects.Image[] = [];
  private readonly lampCones: Phaser.GameObjects.Graphics[] = [];
  private readonly clockHour: Phaser.GameObjects.Graphics | null;
  private readonly clockMinute: Phaser.GameObjects.Graphics | null;
  private lastClockMin = -1;
  private locked = false;
  // v0.3 §54: sinais de vida das salas produtivas (1-2 por sala, nada além).
  private readonly steamPuffs: Phaser.GameObjects.Arc[] = [];
  private readonly washerWindow: Phaser.GameObjects.Arc | null = null;
  private readonly readyBadge: Phaser.GameObjects.Container | null = null;
  private lastProductionState = "";

  constructor(scene: Phaser.Scene, inputs: RoomInteriorInputs) {
    super(scene, 0, 0);
    const kind = inputs.type.kind;
    this.roomWidth = inputs.width;
    this.roomHeight = inputs.height;
    this.wallHeight = inputs.wallHeight;

    // --- densidade interior (Stardew: nenhuma superfície lisa) ---------------
    this.add(this.drawWallpaper(scene, kind));

    // tapete: âncora a zona de convívio de cada sala
    this.add(this.drawRug(scene, kind));

    // lustre pendente nos quartos (acende à noite via setNight)
    if (kind === "private") {
      this.add(this.drawLamp(scene, this.roomWidth * 0.58));
    }

    // relógio de parede FUNCIONAL na área comum (GameScene seta a hora do jogo)
    let hourHand: Phaser.GameObjects.Graphics | null = null;
    let minuteHand: Phaser.GameObjects.Graphics | null = null;
    if (kind === "common") {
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

    // tapete na frente da porta: ancora a porta e a linha de caminhada
    this.add(this.drawDoormat(scene, inputs.type));

    // identidade da área de serviço: prateleira com potinhos + cesta de vime
    if (kind === "service" && inputs.type.id !== "kitchen" && inputs.type.id !== "laundry") {
      this.add(this.drawServiceProps(scene));
    }

    // v0.3 §22-23, §54: props produtivos por TIPO (cozinha/lavanderia)
    if (inputs.type.id === "kitchen") {
      const props = this.drawKitchenProps(scene);
      this.add(props.root);
      this.steamPuffs.push(...props.steam);
    }
    if (inputs.type.id === "laundry") {
      const props = this.drawLaundryProps(scene);
      this.add(props.root);
      this.add(props.window);
      this.washerWindow = props.window;
      this.add(props.readyBadge);
      this.readyBadge = props.readyBadge;
    }
  }

  /** Contribuição noturna do interior: lustre acende com glow + cone de luz. */
  setNight(k: number): void {
    for (const bulb of this.lampGlows) bulb.setAlpha(0.42 * k);
    for (const cone of this.lampCones) cone.setAlpha(0.13 * k);
  }

  /** Hora do jogo no relógio de parede (RoomView repassa; só redesenha no tick). */
  setClock(hour: number, minute: number): void {
    if (minute === this.lastClockMin || !this.clockHour || !this.clockMinute) return;
    this.lastClockMin = minute;
    const DEG = Math.PI / 180;
    this.clockHour.setRotation(((hour % 12) * 30 + minute * 0.5) * DEG);
    this.clockMinute.setRotation(minute * 6 * DEG);
  }

  /** Higiene: manchas aparecem gradualmente abaixo do limite (espelha o estado). */
  setHygiene(unlocked: boolean, hygiene: number): void {
    const alpha =
      unlocked && hygiene < HYGIENE_DIRT_THRESHOLD
        ? ((HYGIENE_DIRT_THRESHOLD - hygiene) / HYGIENE_DIRT_THRESHOLD) * 0.6
        : 0;
    for (const dirt of this.dirtSpots) dirt.setAlpha(alpha);
  }

  /** Sala bloqueada: atenua o decor para ler como "sob o véu" da casca. */
  setLocked(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.setAlpha(locked ? LOCKED_INTERIOR_ALPHA : 1);
  }

  /** Papel de parede sutil por tipo de sala (bolinhas/stripes/bandas). */
  private drawWallpaper(scene: Phaser.Scene, kind: RoomTypeDefinition["kind"]): Phaser.GameObjects.Graphics {
    const g = scene.add.graphics();
    if (kind === "private") {
      g.fillStyle(0xd9865f, 0.07); // bolinhas terracota
      for (let row = 0; row * 40 < this.wallHeight - 24; row++) {
        for (let col = 0; col * 44 < this.roomWidth; col++) {
          const cx = 22 + col * 44 + (row % 2) * 22;
          g.fillCircle(cx, 26 + row * 40, 3.2);
        }
      }
    } else if (kind === "common") {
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
  private drawRug(scene: Phaser.Scene, kind: RoomTypeDefinition["kind"]): Phaser.GameObjects.Graphics {
    const g = scene.add.graphics();
    const ry = this.roomHeight - WALL_STRIP_HEIGHT / 2;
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

  /** Tapete na frente da porta (alinhado ao nav point "door", em LOCAL). */
  private drawDoormat(scene: Phaser.Scene, type: RoomTypeDefinition): Phaser.GameObjects.Graphics {
    const doorNav = type.navigationPoints.find(p => p.id === "door");
    const doorX = doorNav ? doorNav.x : this.roomWidth / 2;
    const doormat = scene.add.graphics();
    doormat.fillStyle(DOORMAT_COLOR, 0.95);
    doormat.lineStyle(2, 0xb99d6f, 0.7);
    doormat.fillEllipse(doorX, this.wallHeight + 20, 88, 24);
    doormat.strokeEllipse(doorX, this.wallHeight + 20, 88, 24);
    return doormat;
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

    // cesta de vime com tampa: longe do pouso das escadas (x≈690 local)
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

  // ============================================================================
  // v0.3 §54 — sinais de vida das salas produtivas (1-2 por sala)
  // ============================================================================

  /**
   * Estado da fila (rodando/pronto) com dirty check — chamado pela RoomView no
   * sync. Vapor contínuo quando roda; janela da lavadora gira; badge quando
   * há algo pronto para coletar.
   */
  syncProduction(running: number, ready: number): void {
    const state = `${running}:${ready}`;
    if (state === this.lastProductionState) return;
    this.lastProductionState = state;

    // cozinha: vapor some quando ociosa, forte quando rodando/pronta
    for (const puff of this.steamPuffs) {
      this.scene.tweens.killTweensOf(puff);
      puff.setAlpha(0);
      if (running > 0 || ready > 0) {
        this.scene.tweens.add({
          targets: puff,
          alpha: { from: 0.15, to: 0.5 },
          scale: { from: 0.8, to: 1.25 },
          duration: 900 + (puff.x % 300),
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
          delay: (puff.x % 400) * 2
        });
      }
    }

    // lavanderia: janela gira com fila rodando; para e mostra badge quando pronto
    if (this.washerWindow) {
      this.scene.tweens.killTweensOf(this.washerWindow);
      if (running > 0) {
        this.scene.tweens.add({
          targets: this.washerWindow,
          angle: 360,
          duration: 1600,
          repeat: -1
        });
      }
    }
    if (this.readyBadge) {
      this.readyBadge.setVisible(ready > 0);
      if (ready > 0) {
        this.scene.tweens.add({
          targets: this.readyBadge,
          y: this.readyBadge.y - 6,
          duration: 420,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut"
        });
      }
    }
  }

  /** Bancada + fogão + prateleira de potes (idioma sticker do service props). */
  private drawKitchenProps(scene: Phaser.Scene): {
    root: Phaser.GameObjects.Container;
    steam: Phaser.GameObjects.Arc[];
  } {
    const c = scene.add.container();
    const counterY = this.wallHeight + 26;
    const g = scene.add.graphics();

    // bancada de madeira clara ao longo da parede
    g.fillStyle(0xb98d5f, 1);
    g.fillRoundedRect(40, counterY - 26, this.roomWidth - 80, 26, 6);
    g.lineStyle(2.5, 0x8a6a4a, 1);
    g.strokeRoundedRect(40, counterY - 26, this.roomWidth - 80, 26, 6);
    g.lineStyle(1.2, 0x9a7040, 0.5); // veio
    for (let i = 1; i <= 3; i++) {
      g.lineBetween(52, counterY - 26 + i * 6, this.roomWidth - 52, counterY - 26 + i * 6);
    }
    // fogão com 2 bocas
    g.fillStyle(0x6b5138, 1);
    g.fillRoundedRect(this.roomWidth / 2 - 46, counterY - 52, 92, 26, 5);
    g.lineStyle(2.2, 0x4a3728, 1);
    g.strokeRoundedRect(this.roomWidth / 2 - 46, counterY - 52, 92, 26, 5);
    g.fillStyle(0x3d2f22, 1);
    g.fillCircle(this.roomWidth / 2 - 22, counterY - 39, 8);
    g.fillCircle(this.roomWidth / 2 + 22, counterY - 39, 8);
    // prateleira com 3 potes (eco da Sala de Serviço)
    const shelfY = Math.round(this.wallHeight * 0.5);
    g.lineStyle(3, 0x8a6a4a, 1);
    g.lineBetween(90, shelfY, 90, shelfY + 12);
    g.lineBetween(this.roomWidth - 90, shelfY, this.roomWidth - 90, shelfY + 12);
    g.fillStyle(0xb98d5f, 1);
    g.fillRoundedRect(78, shelfY - 6, this.roomWidth - 156, 10, 4);
    g.lineStyle(2.2, 0x8a6a4a, 1);
    g.strokeRoundedRect(78, shelfY - 6, this.roomWidth - 156, 10, 4);
    const jars: Array<[number, number, number]> = [
      [this.roomWidth / 2 - 40, 20, 0xd9865f],
      [this.roomWidth / 2, 24, 0x7fa66a],
      [this.roomWidth / 2 + 40, 18, 0xfdf6e7]
    ];
    for (const [jx, jh, color] of jars) {
      g.fillStyle(color, 1);
      g.fillRoundedRect(jx - jh * 0.3, shelfY - 6 - jh, jh * 0.6, jh, 5);
      g.lineStyle(2, 0x8a6a4a, 0.9);
      g.strokeRoundedRect(jx - jh * 0.3, shelfY - 6 - jh, jh * 0.6, jh, 5);
    }
    c.add(g);

    // vapor sobre o fogão (2 puffs — §54: só 1-2 sinais)
    const steam: Phaser.GameObjects.Arc[] = [];
    for (const dx of [-22, 22]) {
      const puff = scene.add.circle(this.roomWidth / 2 + dx, counterY - 66, 9, 0xffffff, 0);
      this.add(puff);
      steam.push(puff);
    }
    return { root: c, steam };
  }

  /** Lavadora com janela circular + cesta de linhos (§23, §54). */
  private drawLaundryProps(scene: Phaser.Scene): {
    root: Phaser.GameObjects.Container;
    window: Phaser.GameObjects.Arc;
    readyBadge: Phaser.GameObjects.Container;
  } {
    const c = scene.add.container();
    const washerX = this.roomWidth / 2 - 90;
    const washerY = this.wallHeight + 40;
    const g = scene.add.graphics();
    // corpo da máquina
    g.fillStyle(0xfdf6e7, 1);
    g.fillRoundedRect(washerX - 34, washerY - 40, 68, 76, 8);
    g.lineStyle(2.5, 0x8a6a4a, 1);
    g.strokeRoundedRect(washerX - 34, washerY - 40, 68, 76, 8);
    // painel
    g.fillStyle(0xd9865f, 1);
    g.fillRoundedRect(washerX - 26, washerY - 32, 52, 12, 4);
    c.add(g);

    // janela circular (gira quando há fila rodando) + "roupas" dentro
    const window = scene.add.circle(washerX, washerY + 4, 20, 0xdfe4e8, 1);
    window.setStrokeStyle(3, 0x8a6a4a, 1);
    const clothes = scene.add.graphics();
    clothes.lineStyle(3, 0x9aa4bd, 0.9);
    clothes.lineBetween(washerX - 14, washerY, washerX + 14, washerY + 8);
    clothes.lineBetween(washerX - 14, washerY + 8, washerX + 14, washerY);
    c.add(window);
    c.add(clothes);
    // janela precisa ficar no root também? — fica no container do interior (return separado)

    // cesta de linhos ao lado
    const basket = scene.add.graphics();
    const bx = washerX + 130;
    const by = washerY + 30;
    basket.fillStyle(0xb99d6f, 0.35);
    basket.fillEllipse(bx, by + 4, 70, 14);
    basket.fillStyle(0xc9a06b, 1);
    basket.fillEllipse(bx, by - 10, 60, 30);
    basket.lineStyle(2, 0x8a6a4a, 0.85);
    for (const dy of [-16, -10, -4]) {
      basket.lineBetween(bx - 26, by + dy + 2, bx + 26, by + dy);
    }
    // linhos dobrados
    basket.fillStyle(0xf3eedd, 1);
    basket.fillRoundedRect(bx - 20, by - 26, 40, 12, 3);
    basket.fillStyle(0xe9cbd6, 1);
    basket.fillRoundedRect(bx - 16, by - 32, 32, 10, 3);
    c.add(basket);

    // badge "pronto para coletar" (aparece via syncProduction)
    const readyBadge = scene.add.container(washerX, washerY - 58);
    const bubble = scene.add.graphics();
    bubble.fillStyle(0x7fa66b, 1);
    bubble.fillCircle(0, 0, 14);
    bubble.lineStyle(2.5, 0x4a3728, 1);
    bubble.strokeCircle(0, 0, 14);
    readyBadge.add(bubble);
    const check = scene.add.text(0, 0, "✓", {
      fontFamily: "Nunito, sans-serif",
      fontSize: "16px",
      color: "#ffffff"
    });
    check.setOrigin(0.5);
    readyBadge.add(check);
    readyBadge.setVisible(false);
    // nota: o badge volta ao root do interior (não do c) — add direto no this
    return { root: c, window, readyBadge };
  }
}
