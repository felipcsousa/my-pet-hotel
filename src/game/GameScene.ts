// GameScene — monta o hotel dollhouse, sincroniza views com a simulação
// (passo fixo de balance.simulationStep, máx 5 por frame), câmera drag/zoom,
// input de clique (gato / slot em modo build / sala) e overlay de hora do dia.
// A view nunca decide gameplay: só espelha o estado (GRD §94-95).
// Foundation v0.2: salas são INSTÂNCIAS (Map dinâmico — construir/demolir
// cria/remove views, e fachada/escadas/limites de câmera acompanham o conjunto
// via assinatura do room-set); rotas dos gatos vêm da simulação e são
// resolvidas para o mundo com a MESMA geometria (world/hotelGeometry).

import Phaser from "phaser";
import type {
  CatState,
  FurnitureInstance,
  FurnitureSlot,
  RoomInstanceId,
  RoomInstanceState,
  RoomTypeDefinition,
  RoomTypeId,
  RoutePoint
} from "../types/game";
import { balance } from "../data/balance";
import { findRoomType, getRoomType } from "../data/roomTypes";
import { getSlot } from "../simulation/Room";
import { resolveRouteNode } from "../simulation/Navigation";
import {
  bandHeight,
  hotelGeometry,
  slabMidY,
  stairwayForRoom,
  worldBoundsForRoom,
  worldBoundsForRooms,
  worldPositionForLocalPoint
} from "../world/hotelGeometry";
import { getSlotInteractionWorld } from "./sceneGeometry";
import type { GameViewContext } from "./createGame";
import { CatView, type CatTravelPlan, type CatTravelResolver } from "./CatView";
import { AmbientLife } from "./AmbientLife";
import { FacadeView } from "./FacadeView";
import { FurnitureView } from "./FurnitureView";
import { RoomView } from "./RoomView";
import { stairwaysForRooms, StairView } from "./StairView";
import { LayerRebuilder, ViewReconciler } from "./viewSync";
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

/** Metadados de sincronização das views de sala — identidade (recria) + estado (espelha). */
interface RoomMeta {
  id: RoomInstanceId;
  type: ReturnType<typeof getRoomType>;
  placement: { floor: number; column: number };
  name: string;
  state: RoomInstanceState;
  selected: boolean;
}

/** Metadados de sincronização das views de móvel. */
interface FurnitureMeta {
  room: RoomInstanceState;
  instance: FurnitureInstance;
  slot: FurnitureSlot;
  world: { x: number; y: number };
}

export class GameScene extends Phaser.Scene {
  private readonly ctx: GameViewContext;

  // reconciliação (game/viewSync.ts): a cena declara hooks, nunca diff à mão
  private roomSync = new ViewReconciler<RoomInstanceId, RoomMeta, RoomView>({
    identity: meta => `${meta.type.id}|${meta.name}|${meta.placement.floor},${meta.placement.column}`,
    create: meta =>
      new RoomView(
        this,
        { type: meta.type, placement: meta.placement, name: meta.name },
        meta.id
      ),
    update: (view, meta) => view.sync(meta.state, this.buildMode, meta.selected),
    destroy: view => view.destroy()
  });
  private furnitureSync = new ViewReconciler<string, FurnitureMeta, FurnitureView>({
    identity: meta => meta.instance.slotId,
    create: meta => {
      const view = new FurnitureView(this, meta.world, meta.slot, meta.instance);
      view.setDepth(meta.slot.type === "wall" ? 8 : meta.world.y - 1);
      return view;
    },
    update: (view, meta) => view.updateFromInstance(meta.instance),
    destroy: view => view.destroy()
  });
  private catSync = new ViewReconciler<string, CatState, CatView>({
    identity: () => "cat",
    create: state =>
      new CatView(
        this,
        state,
        this.catSpawnPoint(state),
        this.resolveCatTravel,
        () => this.ctx.simulation.speed
      ),
    update: (view, state) => view.updateFromState(state),
    destroy: view => view.destroy()
  });

  private selectedRoomId: RoomInstanceId | null = null;
  private selectedCatId: string | null = null;
  private buildMode = false;
  private simAccumulator = 0;
  private selectionRing: Phaser.GameObjects.Image | null = null;
  private dayOverlay: Phaser.GameObjects.Rectangle | null = null;
  private exteriorNight: Phaser.GameObjects.Rectangle | null = null;
  private lightsK = -1;
  private lastClockMin = -1;
  private ambientLife: AmbientLife | null = null;
  private placementTypeId: RoomTypeId | null = null;
  private placementGhosts: Phaser.GameObjects.Graphics | null = null;
  private placementCells: Array<{ floor: number; column: number; rect: Phaser.Geom.Rectangle }> = [];
  private stairView: StairView | null = null;
  private stairLayer = new LayerRebuilder(() => {
    this.stairView?.destroy();
    this.stairView = new StairView(this, stairwaysForRooms(this.ctx.simulation.rooms));
  });
  private facadeView: FacadeView | null = null;
  private facadeLayer = new LayerRebuilder(isFirst => {
    const bounds = this.computeWorldBounds();
    this.facadeView?.destroy();
    this.facadeView = new FacadeView(this, {
      x: 8,
      width: bounds.width,
      roofY: bounds.y,
      baseY: bounds.y + bounds.height,
      midY: slabMidY(1),
      passthroughXs: this.stairPassthroughXs()
    });
    if (isFirst) {
      this.worldBounds = bounds;
    } else {
      this.growWorldBounds(bounds);
    }
  });
  /** Retângulo CONHECIDO do hotel (só cresce — ver growWorldBounds). */
  private worldBounds = { x: 0, y: 0, width: 0, height: 0 };

  // câmera / input
  private activePointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private lastDragPoint: { x: number; y: number } | null = null;
  private pinchDistance: number | null = null;

  /**
   * Plano de viagem do gato — resolução PURA do contrato da sim em pixels:
   * - movement.route (ids estáveis) → pontos do mundo via resolveRouteNode
   *   (mesma geometria da Navigation — a view NUNCA re-inventa o caminho);
   * - o destino final vem do actionTargetId (móvel) ou navPointId (porta/ponto).
   */
  private resolveCatTravel: CatTravelResolver = (state: CatState): CatTravelPlan | null => {
    const destination = this.resolveCatDestination(state);
    if (state.actionPhase !== "traveling" && state.actionPhase !== "interacting") return null;
    if (!state.movement) {
      // Sem movement (fallback/transição de save): destino direto.
      return destination ? { via: [], destination } : null;
    }
    const layout = this.ctx.simulation.hotelLayout;
    const via: RoutePoint[] = [];
    for (const nodeId of state.movement.route) {
      const point = resolveRouteNode(layout, nodeId);
      if (point) via.push(point);
    }
    return destination ? { via, destination } : null;
  };

  /**
   * Destino visual FINAL do gato — lookup PURO sobre o contrato da sim:
   * - actionTargetId → interaction point do slot do móvel (LOCAL → mundo);
   * - navPointId     → navigation point de mesmo id na sala atual do gato.
   */
  private resolveCatDestination(state: CatState): RoutePoint | null {
    if (state.actionPhase !== "traveling" && state.actionPhase !== "interacting") return null;

    if (state.actionTargetId) {
      const found = this.ctx.simulation.findFurniture(state.actionTargetId);
      if (!found) return null;
      return getSlotInteractionWorld(found.room, found.instance);
    }

    if (!state.navPointId) return null;
    const room = this.ctx.simulation.getRoom(state.currentRoomId);
    const type = room ? findRoomType(room.typeId) : undefined;
    if (!room || !type) return null;
    const point = type.navigationPoints.find(p => p.id === state.navPointId);
    if (!point) return null;
    return worldPositionForLocalPoint(type, room.placement, point);
  }

  constructor(ctx: GameViewContext) {
    super(SCENE_KEY);
    this.ctx = ctx;
  }

  create(): void {
    this.worldBounds = this.computeWorldBounds();
    const rooms = this.worldBounds;
    const frame = this.worldFrameFor(rooms);

    this.syncStairs();

    this.drawLawnDecor(rooms);

    // fachada: telhado + letreiro + chaminé acima do 1º andar (mundo cresce p/ cima)
    this.syncFacade();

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
      .rectangle(frame.day.x, frame.day.y, frame.day.width, frame.day.height, 0x000000, 0)
      .setOrigin(0, 0)
      .setDepth(DAYNIGHT_DEPTH);

    // véu da noite SÓ no exterior (gramado + fundo): multiplicativo azulado que
    // faz as janelas acesas lerem como "noite" sem lavar o interior das salas
    this.exteriorNight = this.add
      .rectangle(
        frame.exterior.x,
        frame.exterior.y,
        frame.exterior.width,
        frame.exterior.height,
        EXTERIOR_NIGHT_COLOR,
        0
      )
      .setOrigin(0, 0)
      .setDepth(-9)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);

    // o mundo cresce para cima para acomodar o telhado/letreiro da fachada
    const camera = this.cameras.main;
    camera.setBounds(frame.camera.x, frame.camera.y, frame.camera.width, frame.camera.height);
    this.fitCamera({ width: frame.camera.width, height: frame.camera.height });
    this.setupInput();

    this.syncViews();
    this.ctx.onSceneReady?.();
  }

  // ===========================================================================
  // API para o integrador (UI DOM chama via game.scene.getScene(SCENE_KEY))
  // ===========================================================================

  setSelectedRoom(roomId: RoomInstanceId | null): void {
    this.selectedRoomId = roomId;
  }

  setBuildMode(build: boolean): void {
    this.buildMode = build;
  }

  /**
   * v0.3 §49: modo EXPAND — pinta ghosts válidos no PRÓPRIO prédio; o toque
   * numa célula válida confirma (onBuildPlaced) e sai do modo.
   */
  setPlacementMode(typeId: RoomTypeId | null): void {
    this.placementTypeId = typeId;
    this.placementGhosts?.destroy();
    this.placementGhosts = null;
    this.placementCells = [];
    if (!typeId) return;
    const type = findRoomType(typeId);
    if (!type) return;

    const layout = this.ctx.simulation.hotelLayout;
    const graphics = this.add.graphics().setDepth(950);
    this.placementGhosts = graphics;
    for (let floor = 0; floor < layout.floorsUnlocked; floor++) {
      if (type.footprint.height > bandHeight(floor)) continue;
      const maxColumn = Math.floor(
        (layout.columnsUnlocked * hotelGeometry.cellWidth - type.footprint.width) /
          hotelGeometry.cellWidth
      );
      for (let column = 0; column <= maxColumn; column++) {
        if (this.placementOccupied(type, floor, column)) continue;
        const bounds = worldBoundsForRoom(type, { floor, column });
        this.placementCells.push({
          floor,
          column,
          rect: new Phaser.Geom.Rectangle(bounds.x, bounds.y, bounds.width, bounds.height)
        });
        graphics.fillStyle(0x7fa06b, 0.32);
        graphics.fillRoundedRect(bounds.x + 4, bounds.y + 4, bounds.width - 8, bounds.height - 8, 12);
        graphics.lineStyle(3, 0x7fa06b, 0.9);
        graphics.strokeRoundedRect(bounds.x + 4, bounds.y + 4, bounds.width - 8, bounds.height - 8, 12);
      }
    }
    // §49: o mundo (e a câmera) cresce para INCLUIR os ghosts — sem isso as
    // células além da borda do prédio ficam fora do alcance do jogador.
    if (this.placementCells.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const cell of this.placementCells) {
        minX = Math.min(minX, cell.rect.x);
        minY = Math.min(minY, cell.rect.y);
        maxX = Math.max(maxX, cell.rect.x + cell.rect.width);
        maxY = Math.max(maxY, cell.rect.y + cell.rect.height);
      }
      this.growWorldBounds({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    }
  }

  /** Réplica GEOMÉTRICA da regra de colisão do buildRoomAt (sem mutar a sim). */
  private placementOccupied(
    type: RoomTypeDefinition,
    floor: number,
    column: number
  ): boolean {
    const widthColumns = type.footprint.width / hotelGeometry.cellWidth;
    for (const room of this.ctx.simulation.rooms) {
      if (room.placement.floor !== floor) continue;
      const otherType = getRoomType(room.typeId);
      const otherColumns = otherType.footprint.width / hotelGeometry.cellWidth;
      if (
        column < room.placement.column + otherColumns &&
        room.placement.column < column + widthColumns
      ) {
        return true;
      }
    }
    return false;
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
    this.syncStairs();
    this.syncFacade();
    this.syncRooms();
    this.syncFurniture();
    this.syncCats();
  }

  /** Escadas: assinatura do conjunto de salas com escada → rebuild da camada. */
  private syncStairs(): void {
    this.stairLayer.sync(
      this.ctx.simulation.rooms
        .filter(r => findRoomType(r.typeId)?.stair)
        .map(r => `${r.id}@${r.placement.floor}:${r.placement.column}`)
        .join("|")
    );
  }

  /** Fachada + limites do mundo: assinatura do room-set inteiro. */
  private syncFacade(): void {
    this.facadeLayer.sync(
      this.ctx.simulation.rooms
        .map(r => `${r.id}:${r.typeId}@${r.placement.floor}:${r.placement.column}`)
        .sort()
        .join("|")
    );
  }

  private syncRooms(): void {
    this.roomSync.sync(
      this.ctx.simulation.rooms.map(room => ({
        key: room.id,
        meta: {
          id: room.id,
          type: getRoomType(room.typeId),
          placement: room.placement,
          name: this.ctx.simulation.roomName(room.id),
          state: room,
          selected: room.id === this.selectedRoomId
        }
      }))
    );
  }

  private syncFurniture(): void {
    this.furnitureSync.sync(
      this.ctx.simulation.rooms.flatMap(room => {
        const type = getRoomType(room.typeId);
        return room.furniture.flatMap(instance => {
          const slot = getSlot(type, instance.slotId);
          if (!slot) return [];
          return [
            {
              key: `${room.id}:${instance.id}`,
              meta: {
                room,
                instance,
                slot,
                world: worldPositionForLocalPoint(type, room.placement, slot)
              }
            }
          ];
        });
      })
    );
  }

  private syncCats(): void {
    this.catSync.sync(this.ctx.simulation.cats.map(state => ({ key: state.id, meta: state })));
    if (this.selectedCatId !== null && !this.catSync.views.has(this.selectedCatId)) {
      this.selectedCatId = null; // checkout não derruba a seleção da UI via view
    }
  }

  /** Retângulo do mundo expandido por folgas laterais explícitas (px). */
  private static frameRect(
    bounds: { x: number; y: number; width: number; height: number },
    left: number,
    top: number,
    right: number,
    bottom: number
  ): { x: number; y: number; width: number; height: number } {
    return {
      x: bounds.x - left,
      y: bounds.y - top,
      width: bounds.width + left + right,
      height: bounds.height + top + bottom
    };
  }

  /**
   * Janela do mundo ao redor do retângulo das salas — ÚNICA fonte das folgas
   * (câmera, véu dia/noite e véu exterior), consumida por create() e por
   * growWorldBounds() para que nunca divirjam.
   */
  private worldFrameFor(rooms: { x: number; y: number; width: number; height: number }): {
    camera: { x: number; y: number; width: number; height: number };
    day: { x: number; y: number; width: number; height: number };
    exterior: { x: number; y: number; width: number; height: number };
  } {
    return {
      camera: GameScene.frameRect(rooms, 40, 156, 0, 110),
      day: GameScene.frameRect(rooms, 220, 300, 180, 220),
      exterior: GameScene.frameRect(rooms, 820, 440, 780, 360)
    };
  }

  /**
   * União MONOTÔNICA do mundo conhecido: a câmera só ganha área, nunca perde
   * (sem re-enquadrar/sacudir o jogador); os véus dia/noite acompanham.
   */
  private growWorldBounds(bounds: { x: number; y: number; width: number; height: number }): void {
    const old = this.worldBounds;
    const x = Math.min(old.x, bounds.x);
    const y = Math.min(old.y, bounds.y);
    const right = Math.max(old.x + old.width, bounds.x + bounds.width);
    const bottom = Math.max(old.y + old.height, bounds.y + bounds.height);
    const grew =
      x !== old.x || y !== old.y || right !== old.x + old.width || bottom !== old.y + old.height;
    this.worldBounds = { x, y, width: right - x, height: bottom - y };
    if (!grew) return;

    const frame = this.worldFrameFor(this.worldBounds);
    this.cameras.main.setBounds(
      frame.camera.x,
      frame.camera.y,
      frame.camera.width,
      frame.camera.height
    );
    // véus dia/noite acompanham o novo retângulo
    this.dayOverlay
      ?.setPosition(frame.day.x, frame.day.y)
      .setSize(frame.day.width, frame.day.height);
    this.exteriorNight
      ?.setPosition(frame.exterior.x, frame.exterior.y)
      .setSize(frame.exterior.width, frame.exterior.height);
  }

  private catSpawnPoint(state: CatState): { x: number; y: number } {
    const room = this.ctx.simulation.getRoom(state.currentRoomId);
    const type = room ? findRoomType(room.typeId) : undefined;
    if (!room || !type) return { x: 0, y: 0 };
    const door = type.navigationPoints.find(p => p.id === "door");
    return door ? worldPositionForLocalPoint(type, room.placement, door) : { x: 0, y: 0 };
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
      for (const view of this.roomSync.views.values()) view.setNight(lightsK);
      this.ambientLife?.setNight(lightsK >= 0.5 ? 1 : 0);
      if (this.exteriorNight) this.exteriorNight.setFillStyle(EXTERIOR_NIGHT_COLOR, 0.42 * lightsK);
    }

    // relógio de parede da área comum marca a hora do jogo (minuto simulado)
    const totalMinutes = 480 + t * 840;
    const minute = Math.floor(totalMinutes % 60);
    if (minute !== this.lastClockMin) {
      this.lastClockMin = minute;
      const hour = Math.floor(totalMinutes / 60) % 24;
      for (const view of this.roomSync.views.values()) view.setClock(hour, minute);
    }
  }

  private updateSelectionRing(): void {
    if (!this.selectionRing) return;
    const view = this.selectedCatId ? this.catSync.views.get(this.selectedCatId) : undefined;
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

  /** Clique discreto: ghost (placement) > gato > slot (build) > sala (coleta) > fundo. */
  private handleClick(pointer: Phaser.Input.Pointer): void {
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

    // v0.3 §49: placement mode consome o clique inteiro.
    if (this.placementTypeId && this.placementGhosts) {
      for (const cell of this.placementCells) {
        if (cell.rect.contains(world.x, world.y)) {
          const typeId = this.placementTypeId;
          this.setPlacementMode(null);
          this.ctx.onBuildPlaced?.(typeId, cell.floor, cell.column);
          return;
        }
      }
      return; // célula inválida no modo placement: clique ignorado
    }

    const catHit = this.findCatAt(world.x, world.y);
    if (catHit) {
      this.selectedCatId = catHit;
      this.ctx.onCatSelected?.(catHit);
      return;
    }

    for (const [roomId, view] of this.roomSync.views) {
      const slotId = view.findSlotAt(world.x, world.y);
      if (slotId) {
        this.ctx.onSlotClicked?.(roomId, slotId);
        return;
      }
    }

    for (const [roomId, view] of this.roomSync.views) {
      if (view.containsPoint(world.x, world.y)) {
        // v0.3 §30: sala produtiva com algo pronto → coleta no toque + FX.
        const room = this.ctx.simulation.getRoom(roomId);
        const hasReady = room?.production.some(
          j => j.progressGameSeconds >= j.durationGameSeconds
        );
        if (hasReady && room) {
          this.ctx.simulation.collectProduction(roomId);
          this.spawnCollectFx(world.x, world.y);
          return;
        }
        this.selectedRoomId = roomId;
        this.ctx.onRoomSelected?.(roomId);
        return;
      }
    }

    this.selectedCatId = null;
    this.ctx.onCatSelected?.(null);
  }

  /** FX de coleta (§30): pontinho que sobe e some — satisfação sem popup. */
  private spawnCollectFx(x: number, y: number): void {
    const dot = this.add.circle(x, y, 9, 0xf3eedd, 1).setStrokeStyle(3, 0x8a6a4a, 1).setDepth(980);
    this.tweens.add({
      targets: dot,
      y: y - 60,
      alpha: 0,
      scale: 0.6,
      duration: 620,
      ease: "Sine.easeOut",
      onComplete: () => dot.destroy()
    });
  }

  private findCatAt(worldX: number, worldY: number): string | null {
    let bestId: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const [id, view] of this.catSync.views) {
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
    const entries = this.ctx.simulation.rooms.map(room => ({
      type: getRoomType(room.typeId),
      placement: room.placement
    }));
    const bounds = worldBoundsForRooms(entries);
    return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  }

  /** X de cada passagem na laje: ponto onde a diagonal da escada a cruza. */
  private stairPassthroughXs(): number[] {
    const xs: number[] = [];
    const midY = slabMidY(1);
    for (const room of this.ctx.simulation.rooms) {
      const type = findRoomType(room.typeId);
      if (!type?.stair) continue;
      const stair = stairwayForRoom(type, room.placement);
      if (!stair) continue;
      const t = (midY - stair.top.y) / (stair.bottom.y - stair.top.y);
      xs.push(stair.top.x + (stair.bottom.x - stair.top.x) * t);
    }
    return xs;
  }
}

export const SCENE_KEY = "Game";
