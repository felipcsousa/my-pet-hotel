// RoomView — contêiner FINO da sala: posiciona-se na origem de
// worldBoundsForRoom e monta EXATAMENTE os 3 filhos da decomposição (§19):
//   RoomShellView    — estrutura (parede/piso/porta/janelas/moldura/placa/lock)
//   RoomInteriorView — decoração (papel de parede/tapetes/lustre/relógio/sujeira)
//   RoomBuildOverlay — marcadores de slot do modo construção
// Nada de estado de jogo: sync() só espelha o RoomInstanceState nos filhos.
// Ordem de inserção shell → interior → overlay preserva a leitura de camadas
// (estrutura embaixo, decoração acima, marcadores por último); a ordem INTERNA
// de cada filho é idêntica à da antiga RoomView monolítica.

import Phaser from "phaser";
import type { RoomInstanceState, RoomTypeDefinition } from "../types/game";
import { hotelGeometry, worldBoundsForRoom } from "../world/hotelGeometry";
import { RoomBuildOverlay } from "./RoomBuildOverlay";
import { RoomInteriorView } from "./RoomInteriorView";
import { RoomShellView } from "./RoomShellView";

/** Entradas da view: tipo estático + placement da instância + nome de exibição. */
export interface RoomViewInputs {
  type: RoomTypeDefinition;
  placement: { floor: number; column: number };
  name: string;
}

export class RoomView extends Phaser.GameObjects.Container {
  readonly roomType: RoomTypeDefinition;
  readonly instanceId: string;
  private readonly bounds: { x: number; y: number; width: number; height: number };
  private readonly shell: RoomShellView;
  private readonly interior: RoomInteriorView;
  private readonly overlay: RoomBuildOverlay;

  constructor(scene: Phaser.Scene, inputs: RoomViewInputs, instanceId: string) {
    super(scene, 0, 0);
    const bounds = worldBoundsForRoom(inputs.type, inputs.placement);
    this.setPosition(bounds.x, bounds.y);
    this.bounds = bounds;
    this.roomType = inputs.type;
    this.instanceId = instanceId;
    const wallHeight = bounds.height - hotelGeometry.floorInset;
    const dims = { width: bounds.width, height: bounds.height, wallHeight };

    this.shell = new RoomShellView(scene, { ...dims, type: inputs.type, name: inputs.name });
    this.add(this.shell);
    this.interior = new RoomInteriorView(scene, { ...dims, type: inputs.type });
    this.add(this.interior);
    this.overlay = new RoomBuildOverlay(scene, { type: inputs.type });
    this.add(this.overlay);

    scene.add.existing(this);
    this.setDepth(0);
  }

  /** Espelha RoomInstanceState + flags de modo. Chamado a cada frame pelo GameScene. */
  sync(state: RoomInstanceState, buildMode: boolean, selected: boolean): void {
    const locked = !state.unlocked;
    this.shell.setLocked(locked);
    this.shell.setSelected(selected);
    this.interior.setLocked(locked);
    this.interior.setHygiene(state.unlocked, state.hygiene);
    const occupied = new Set(state.furniture.map(f => f.slotId));
    this.overlay.sync(buildMode, locked, occupied);
    // v0.3 §54: sinais de vida da produção (dirty check dentro do interior).
    const running = state.production.filter(
      j => j.progressGameSeconds < j.durationGameSeconds
    ).length;
    const ready = state.production.length - running;
    this.interior.syncProduction(locked ? 0 : running, locked ? 0 : ready);
  }

  /** Anoitecer: casca (janelas/véu) + interior (lustre) — k 0→1 do relógio. */
  setNight(k: number): void {
    this.shell.setNight(k);
    this.interior.setNight(k);
  }

  /** Hora do jogo no relógio de parede (só áreas comuns têm relógio). */
  setClock(hour: number, minute: number): void {
    this.interior.setClock(hour, minute);
  }

  /** Slot clicável sob um ponto do mundo (converte para LOCAL da sala). */
  findSlotAt(worldX: number, worldY: number): string | null {
    return this.overlay.findSlotAtLocal(worldX - this.bounds.x, worldY - this.bounds.y);
  }

  containsPoint(worldX: number, worldY: number): boolean {
    return (
      worldX >= this.bounds.x &&
      worldX <= this.bounds.x + this.bounds.width &&
      worldY >= this.bounds.y &&
      worldY <= this.bounds.y + this.bounds.height
    );
  }
}
