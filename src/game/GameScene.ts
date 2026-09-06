// GameScene — monta o hotel dollhouse, sincroniza views com a simulação
// (passo fixo de balance.simulationStep, máx 5 por frame), câmera drag/zoom,
// input de clique (gato / slot em modo build / sala) e overlay de hora do dia.
// A view nunca decide gameplay: só espelha o estado (GRD §94-95).

import Phaser from "phaser";
import type {
  CatState,
  FurnitureInstance,
  RoomDefinition,
  RoomId,
  RoomState
} from "../types/game";
import { balance } from "../data/balance";
import { getRoomDefinition, roomDefinitions } from "../data/rooms";
import { getSlot, getSlotInteractionPoint, roomCenter } from "../simulation/Room";
import type { GameViewContext } from "./createGame";
import { CatView, type CatDestinationResolver } from "./CatView";
import { AmbientLife } from "./AmbientLife";
import { FacadeView } from "./FacadeView";
import { FurnitureView } from "./FurnitureView";
import { RoomView } from "./RoomView";
import { privateRoomIds, StairView } from "./StairView";
import { FX_KEYS, ensureFallbackTexture } from "./textures";

const MAX_SIM_STEPS_PER_FRAME = 5;
const MAX_FRAME_DELTA_S = 0.25; // clamp de troca de aba (evita espiral de passos)

const CAMERA_MIN_ZOOM = 0.5;
const CAMERA_MAX_ZOOM = 1.6;
const CAMERA_FIT_PADDING = 0.94; // hotel inteiro visível no boot (diaroma Kamaeru)
const CAMERA_WHEEL_ZOOM_STEP = 0.12;
const CLICK_MAX_DRAG_PX = 8;

const DAYNIGHT_DEPTH = 900;
const SELECTION_RING_ALPHA = 0.9;

// Manhã clara → tarde dourada → noite azulada (alpha máx 0.18, TDD §39-44).
const DUSK_START = 0.35;
const NIGHT_START = 0.7;
const DUSK_COLOR = { r: 255, g: 180, b: 94 };
const NIGHT_COLOR = { r: 43, g: 63, b: 112 };
const DUSK_MAX_ALPHA = 0.1;
const NIGHT_MAX_ALPHA = 0.18;
// As luzes do hotel acendem ao anoitecer (janelas ganham glow aditivo).
const LIGHTS_ON_START = 0.68;
// Véu multiplicativo do lado de fora à noite (azul-entardecer profundo).
const EXTERIOR_NIGHT_COLOR = 0x3e4a5a;

export class GameScene extends Phaser.Scene {
  private readonly ctx: GameViewContext;

  private roomViews = new Map<RoomId, RoomView>();
  private furnitureViews = new Map<string, FurnitureView>();
  private catViews = new Map<string, CatView>();

  private selectedRoomId: RoomId | null = null;
  private selectedCatId: string | null = null;
  private buildMode = false;
  private simAccumulator = 0;
  private selectionRing: Phaser.GameObjects.Image | null = null;
  private dayOverlay: Phaser.GameObjects.Rectangle | null = null;
  private exteriorNight: Phaser.GameObjects.Rectangle | null = null;
  private lightsK = -1;
  private lastClockMin = -1;
  private ambientLife: AmbientLife | null = null;

  // câmera / input
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private lastDragPoint: { x: number; y: number } | null = null;
  private pinchDistance: number | null = null;

  /**
   * Destino visual do gato — lookup PURO sobre o contrato da sim (a sim decide
   * a intenção e preenche actionTargetId/navPointId; a view só traduz em pixels):
   * - actionTargetId  → interaction point do slot do móvel, procurado em TODAS
   *                     as salas (viagens entre salas: gato desce até a cozinha);
   * - navPointId      → navigation point de mesmo id na sala atual do gato
   *                     (wander "idle-*", visita/retorno "door").
   */
  private resolveCatDestination: CatDestinationResolver = (state: CatState) => {
    if (state.actionPhase !== "traveling" && state.actionPhase !== "interacting") return null;

    if (state.actionTargetId) {
      for (const room of this.ctx.simulation.rooms) {
        const instance = room.furniture.find(f => f.id === state.actionTargetId);
        if (!instance) continue;
        const def = getRoomDefinition(room.id);
        const slot = getSlot(def, instance.slotId);
        return slot ? getSlotInteractionPoint(def, slot) : null;
      }
      return null;
    }

    if (!state.navPointId) return null;
    const def = getRoomDefinition(state.roomId);
    const point = navPointById(def, state.navPointId);
    return point ?? roomCenter(def);
  };

  constructor(ctx: GameViewContext) {
    super(SCENE_KEY);
    this.ctx = ctx;
  }

  create(): void {
    const rooms = this.computeWorldBounds();

    for (const def of roomDefinitions) {
      this.roomViews.set(def.id, new RoomView(this, def));
    }

    // escadas funcionais por quarto: camada acima dos fundos (0), abaixo de
    // decor (8)/móveis/gatos — o gato caminha SOBRE os degraus (depth y+0.5)
    this.add.existing(new StairView(this, privateRoomIds()));

    this.drawLawnDecor(rooms);

    // fachada: telhado + letreiro + chaminé acima do 1º andar (mundo cresce p/ cima)
    new FacadeView(this, { x: 8, width: rooms.width, roofY: rooms.y, baseY: rooms.y + rooms.height });

    // vida ambiente: borboletas de dia, vagalumes à noite
    this.ambientLife = new AmbientLife(this, rooms);

    ensureFallbackTexture(this, FX_KEYS.ring);
    this.selectionRing = this.add
      .image(0, 0, FX_KEYS.ring)
      .setAlpha(SELECTION_RING_ALPHA)
      .setVisible(false);
    // pulso do anel de seleção (resposta contínua enquanto um gato está escolhido)
    this.tweens.add({
      targets: this.selectionRing,
      scale: 1.07,
      alpha: 0.55,
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut"
    });

    this.dayOverlay = this.add
      .rectangle(-200, -260, rooms.width + 400, rooms.height + 520, 0x000000, 0)
      .setOrigin(0, 0)
      .setDepth(DAYNIGHT_DEPTH);

    // véu da noite SÓ no exterior (gramado + fundo): multiplicativo azulado que
    // faz as janelas acesas lerem como "noite" sem lavar o interior das salas
    this.exteriorNight = this.add
      .rectangle(-800, -400, rooms.width + 1600, rooms.height + 800, EXTERIOR_NIGHT_COLOR, 0)
      .setOrigin(0, 0)
      .setDepth(-9)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);

    // o mundo cresce para cima para acomodar o telhado/letreiro da fachada
    const world = { x: -20, y: -116, width: rooms.width + 40, height: rooms.height + 266 };
    const camera = this.cameras.main;
    camera.setBounds(world.x, world.y, world.width, world.height);
    this.fitCamera(world);
    this.setupInput();

    this.syncViews();
    this.ctx.onSceneReady?.();
  }

  // ===========================================================================
  // API para o integrador (UI DOM chama via game.scene.getScene(SCENE_KEY))
  // ===========================================================================

  setSelectedRoom(roomId: RoomId | null): void {
    this.selectedRoomId = roomId;
  }

  setBuildMode(build: boolean): void {
    this.buildMode = build;
  }

  getSelectedCatId(): string | null {
    return this.selectedCatId;
  }

  // ===========================================================================
  // Loop: passo fixo da simulação + sincronização de views
  // ===========================================================================

  override update(_time: number, delta: number): void {
    this.runSimulation(delta);
    this.syncViews();
    this.updateDayNightOverlay();
    this.updateSelectionRing();
  }

  private runSimulation(deltaMs: number): void {
    this.simAccumulator += Math.min(deltaMs, MAX_FRAME_DELTA_S * 1000) / 1000;
    const step = balance.simulationStep;
    let steps = 0;
    while (this.simAccumulator >= step && steps < MAX_SIM_STEPS_PER_FRAME) {
      this.ctx.simulation.update(step);
      this.simAccumulator -= step;
      steps += 1;
    }
    if (steps === MAX_SIM_STEPS_PER_FRAME) this.simAccumulator = 0; // descarta atraso
  }

  private syncViews(): void {
    this.syncRooms();
    this.syncCats();
  }

  private syncRooms(): void {
    const liveKeys = new Set<string>();
    for (const room of this.ctx.simulation.rooms) {
      const view = this.roomViews.get(room.id);
      if (view) {
        view.sync(room, this.buildMode, room.id === this.selectedRoomId);
      }
      const def = getRoomDefinition(room.id);
      for (const instance of room.furniture) {
        const key = `${room.id}:${instance.id}`;
        liveKeys.add(key);
        const existing = this.furnitureViews.get(key);
        if (existing) {
          existing.updateFromInstance(instance);
          continue;
        }
        this.createFurnitureView(room, instance, def);
      }
    }
    for (const [key, view] of this.furnitureViews) {
      if (!liveKeys.has(key)) {
        view.destroy();
        this.furnitureViews.delete(key);
      }
    }
  }

  private createFurnitureView(room: RoomState, instance: FurnitureInstance, def: RoomDefinition): void {
    const slot = getSlot(def, instance.slotId);
    if (!slot) return;
    const view = new FurnitureView(this, slot, instance);
    view.setDepth(slot.type === "wall" ? 8 : slot.y - 1);
    this.furnitureViews.set(`${room.id}:${instance.id}`, view);
  }

  private syncCats(): void {
    const liveIds = new Set<string>();
    for (const state of this.ctx.simulation.cats) {
      liveIds.add(state.id);
      let view = this.catViews.get(state.id);
      if (!view) {
        view = new CatView(
          this,
          state,
          this.catSpawnPoint(state),
          this.resolveCatDestination,
          () => this.ctx.simulation.speed
        );
        this.catViews.set(state.id, view);
      }
      view.updateFromState(state);
    }
    for (const [id, view] of this.catViews) {
      if (!liveIds.has(id)) {
        view.destroy();
        this.catViews.delete(id);
      }
    }
    if (this.selectedCatId !== null && !liveIds.has(this.selectedCatId)) {
      this.selectedCatId = null; // checkout não derruba a seleção da UI via view
    }
  }

  private catSpawnPoint(state: CatState): { x: number; y: number } {
    const def = getRoomDefinition(state.roomId);
    return navPointById(def, "door") ?? roomCenter(def);
  }

  // ===========================================================================
  // Overlay manhã/tarde/noite
  // ===========================================================================

  private updateDayNightOverlay(): void {
    if (!this.dayOverlay) return;
    const t = this.ctx.simulation.normalizedDayTime;
    let color = DUSK_COLOR;
    let alpha = 0;
    if (t >= NIGHT_START) {
      const k = (t - NIGHT_START) / (1 - NIGHT_START);
      color = {
        r: Math.round(DUSK_COLOR.r + (NIGHT_COLOR.r - DUSK_COLOR.r) * k),
        g: Math.round(DUSK_COLOR.g + (NIGHT_COLOR.g - DUSK_COLOR.g) * k),
        b: Math.round(DUSK_COLOR.b + (NIGHT_COLOR.b - DUSK_COLOR.b) * k)
      };
      alpha = DUSK_MAX_ALPHA + (NIGHT_MAX_ALPHA - DUSK_MAX_ALPHA) * k;
    } else if (t >= DUSK_START) {
      const k = (t - DUSK_START) / (NIGHT_START - DUSK_START);
      color = DUSK_COLOR;
      alpha = DUSK_MAX_ALPHA * k;
    }
    const packed = Phaser.Display.Color.GetColor(color.r, color.g, color.b);
    this.dayOverlay.setFillStyle(packed, alpha);

    // luzes do hotel: acendem rápido no anoitecer, apagam de manhã
    const lightsK = Phaser.Math.Clamp((t - LIGHTS_ON_START) / 0.12, 0, 1);
    if (lightsK !== this.lightsK) {
      this.lightsK = lightsK;
      for (const view of this.roomViews.values()) view.setNight(lightsK);
      this.ambientLife?.setNight(lightsK >= 0.5 ? 1 : 0);
      if (this.exteriorNight) this.exteriorNight.setFillStyle(EXTERIOR_NIGHT_COLOR, 0.42 * lightsK);
    }

    // relógio de parede da área comum marca a hora do jogo (minuto simulado)
    const totalMinutes = 480 + t * 840;
    const minute = Math.floor(totalMinutes % 60);
    if (minute !== this.lastClockMin) {
      this.lastClockMin = minute;
      const hour = Math.floor(totalMinutes / 60) % 24;
      for (const view of this.roomViews.values()) view.setClock(hour, minute);
    }
  }

  private updateSelectionRing(): void {
    if (!this.selectionRing) return;
    const view = this.selectedCatId ? this.catViews.get(this.selectedCatId) : undefined;
    if (!view) {
      this.selectionRing.setVisible(false);
      return;
    }
    this.selectionRing.setPosition(view.x, view.y + 1);
    this.selectionRing.setDepth(view.depth - 0.5);
    this.selectionRing.setVisible(true);
  }

  // ===========================================================================
  // Câmera e input (GRD §84): drag move, wheel/pinch zoom, clique = seleção
  // ===========================================================================

  private setupInput(): void {
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.activePointers.set(pointer.id, { x: pointer.x, y: pointer.y });
      this.dragDistance = 0;
      this.lastDragPoint = { x: pointer.x, y: pointer.y };
      this.pinchDistance = this.currentPinchDistance();
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (!this.activePointers.has(pointer.id)) return;
      this.activePointers.set(pointer.id, { x: pointer.x, y: pointer.y });

      if (this.activePointers.size >= 2) {
        const dist = this.currentPinchDistance();
        if (dist !== null && this.pinchDistance !== null && this.pinchDistance > 0) {
          this.applyZoom(dist / this.pinchDistance);
        }
        this.pinchDistance = dist;
        this.dragDistance = Number.MAX_SAFE_INTEGER; // pinch nunca vira clique
        return;
      }

      if (!pointer.isDown || !this.lastDragPoint) return;
      const dx = pointer.x - this.lastDragPoint.x;
      const dy = pointer.y - this.lastDragPoint.y;
      this.dragDistance += Math.hypot(dx, dy);
      const camera = this.cameras.main;
      camera.scrollX -= dx / camera.zoom;
      camera.scrollY -= dy / camera.zoom;
      this.lastDragPoint = { x: pointer.x, y: pointer.y };
    });

    this.input.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      this.activePointers.delete(pointer.id);
      this.pinchDistance = null;
      this.lastDragPoint = null;
      if (this.dragDistance <= CLICK_MAX_DRAG_PX) this.handleClick(pointer);
    });

    this.input.on(
      "wheel",
      (_pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
        this.applyZoom(dy > 0 ? 1 - CAMERA_WHEEL_ZOOM_STEP : 1 + CAMERA_WHEEL_ZOOM_STEP);
      }
    );
  }

  private currentPinchDistance(): number | null {
    const points = [...this.activePointers.values()];
    if (points.length < 2) return null;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  private applyZoom(factor: number): void {
    const camera = this.cameras.main;
    camera.zoom = Phaser.Math.Clamp(camera.zoom * factor, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM);
  }

  /** Clique discreto: gato > slot (modo build) > sala; fundo limpa gato. */
  private handleClick(pointer: Phaser.Input.Pointer): void {
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

    const catHit = this.findCatAt(world.x, world.y);
    if (catHit) {
      this.selectedCatId = catHit;
      this.ctx.onCatSelected?.(catHit);
      return;
    }

    for (const [roomId, view] of this.roomViews) {
      const slotId = view.findSlotAt(world.x, world.y);
      if (slotId) {
        this.ctx.onSlotClicked?.(roomId, slotId);
        return;
      }
    }

    for (const [roomId, view] of this.roomViews) {
      if (view.containsPoint(world.x, world.y)) {
        this.selectedRoomId = roomId;
        this.ctx.onRoomSelected?.(roomId);
        return;
      }
    }

    this.selectedCatId = null;
    this.ctx.onCatSelected?.(null);
  }

  private findCatAt(worldX: number, worldY: number): string | null {
    let bestId: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const [id, view] of this.catViews) {
      const distance = view.hitDistance(worldX, worldY);
      if (distance === null) continue;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = id;
      }
    }
    return bestId;
  }

  /** Zoom inicial: o diorama inteiro dentro da "janela" (com folga). */
  private fitCamera(world: { width: number; height: number }): void {
    const camera = this.cameras.main;
    const fit = Math.min(camera.width / world.width, camera.height / world.height);
    camera.setZoom(Phaser.Math.Clamp(fit * CAMERA_FIT_PADDING, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM));
    camera.centerOn(world.width / 2, world.height / 2);
  }

  /**
   * Gramado ao redor do diorama: em vez de pontinhos uniformes (lê como
   * placeholder), compõe CANTOS — arbustos, tuftos, flores e um caminho de
   * pedras descendo do hotel. RNG semeado = sempre o mesmo jardim.
   */
  private drawLawnDecor(world: { width: number; height: number }): void {
    const g = this.add.graphics().setDepth(-10);

    let seed = 20260904;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const GRASS = [0x9fae72, 0x93a768, 0xaab87e];
    const PETAL = [0xf3eedd, 0xe9cbd6, 0xeed9b1];

    const tuft = (px: number, py: number, h = 12): void => {
      const color = GRASS[Math.floor(rand() * GRASS.length)];
      g.lineStyle(2.5, color, 0.95);
      for (const dx of [-4, 0, 4]) {
        g.lineBetween(px + dx, py, px + dx * 1.7, py - h * (0.8 + rand() * 0.4));
      }
    };
    const flower = (px: number, py: number): void => {
      const petal = PETAL[Math.floor(rand() * PETAL.length)];
      const r = 2.4 + rand() * 1.2;
      g.fillStyle(petal, 0.95);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        g.fillCircle(px + Math.cos(a) * r, py + Math.sin(a) * r, r * 0.82);
      }
      g.fillStyle(0xe0b45c, 1);
      g.fillCircle(px, py, r * 0.7);
    };
    const stone = (px: number, py: number, s = 1): void => {
      const w = (13 + rand() * 6) * s;
      g.fillStyle(0xd9cdb0, 0.97);
      g.fillEllipse(px, py, w, w * 0.62);
      g.lineStyle(1.6, 0xb8a988, 0.9);
      g.strokeEllipse(px, py, w, w * 0.62);
    };
    const bush = (px: number, py: number): void => {
      g.fillStyle(0xb3ac8d, 0.6); // sombra no gramado
      g.fillEllipse(px, py + 3, 64, 14);
      for (const [dx, dy, r] of [[-14, -8, 15], [2, -14, 18], [16, -6, 14]] as const) {
        g.fillStyle(0x9db88a, 1); // base
        g.fillEllipse(px + dx, py + dy, r * 2.4, r * 1.9);
        g.fillStyle(0xb5cba0, 0.85); // luz — profundidade pictórica
        g.fillEllipse(px + dx - 2, py + dy - 5, r * 1.7, r * 1.1);
      }
      for (let i = 0; i < 4; i++) {
        g.fillStyle(PETAL[Math.floor(rand() * PETAL.length)], 1);
        g.fillCircle(px - 12 + rand() * 24, py - 16 + rand() * 10, 2);
      }
    };

    const bottomY = world.height + 26;
    // caminho de pedras: da porta da área comum descendo pelo gramado
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      stone(world.width * 0.5 + (rand() - 0.5) * 34 + Math.sin(t * Math.PI) * 18, bottomY + 14 + t * 128, 1.25 - t * 0.35);
    }

    // canteiros: âncoras nos cantos e laterais do gramado (nível do chão)
    const anchors: Array<[number, number]> = [
      [world.width * 0.14, bottomY + 58],
      [world.width * 0.36, bottomY + 104],
      [world.width * 0.66, bottomY + 92],
      [world.width * 0.88, bottomY + 54],
      [-110, world.height - 60],
      [world.width + 110, world.height - 90]
    ];
    for (const [ax, ay] of anchors) {
      bush(ax, ay);
      for (let i = 0; i < 3; i++) {
        tuft(ax - 46 + rand() * 92, ay + 10 + rand() * 26, 10 + rand() * 8);
      }
      flower(ax - 30 + rand() * 60, ay + 18 + rand() * 22);
      if (rand() < 0.6) stone(ax + 34 + rand() * 26, ay + 22, 0.8);
    }

    // preenchimento solto bem discreto entre os canteiros
    for (let i = 0; i < 26; i++) {
      const px = -200 + rand() * (world.width + 400);
      const py = bottomY + 30 + rand() * 130;
      if (rand() < 0.7) tuft(px, py, 8 + rand() * 6);
      else flower(px, py);
    }
  }

  private computeWorldBounds(): { x: number; y: number; width: number; height: number } {
    let width = 0;
    let height = 0;
    for (const def of roomDefinitions) {
      width = Math.max(width, def.bounds.x + def.bounds.width);
      height = Math.max(height, def.bounds.y + def.bounds.height);
    }
    return { x: 0, y: 0, width, height };
  }
}

export const SCENE_KEY = "Game";

function navPointById(
  def: ReturnType<typeof getRoomDefinition>,
  id: string
): { x: number; y: number } | null {
  const point = def.navigationPoints.find(p => p.id === id);
  return point ? { x: point.x, y: point.y } : null;
}
