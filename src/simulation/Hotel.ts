// Hotel: registro de instâncias de sala + reservas de pontos de interação
// (TDD §29, §47, §49 — Foundation v0.2). O Map é o mecanismo primário de
// lookup; layout.rooms é a lista salvável (mesma ordem para views/save).
// A validação de POSICIONAMENTO (colisão/grid) vive em simulation/placement.ts
// — regra única usada por buildRoom e pelos ghosts da view.

import type {
  FurnitureInstance,
  HotelLayoutState,
  RoomInstanceId,
  RoomInstanceState
} from "../types/game";

interface Reservation {
  catId: string;
}

export class Hotel {
  private layout: HotelLayoutState;
  private roomsById = new Map<RoomInstanceId, RoomInstanceState>();
  private reservations = new Map<string, Reservation>();

  constructor(layout: HotelLayoutState) {
    this.layout = layout;
    for (const room of layout.rooms) this.roomsById.set(room.id, room);
  }

  /** Lista salvável (mesma ordem do layout — views/save iteram na ordem estável). */
  get rooms(): readonly RoomInstanceState[] {
    return this.layout.rooms;
  }

  /** Layout vivo (Navigation/planejadores leem; NÃO mutar por fora). */
  get layoutState(): HotelLayoutState {
    return this.layout;
  }

  get floorsUnlocked(): number {
    return this.layout.floorsUnlocked;
  }

  get columnsUnlocked(): number {
    return this.layout.columnsUnlocked;
  }

  /** DEBUG/ferramentas: ajusta os limites do grid (usado por debugSetLayoutBounds). */
  setLayoutBounds(floors: number, columns: number): void {
    this.layout.floorsUnlocked = floors;
    this.layout.columnsUnlocked = columns;
  }

  getRoom(id: RoomInstanceId): RoomInstanceState | undefined {
    return this.roomsById.get(id);
  }

  addRoom(instance: RoomInstanceState): void {
    this.layout.rooms.push(instance);
    this.roomsById.set(instance.id, instance);
  }

  /** Remove a instância e libera reservas dos móveis dela. */
  removeRoom(id: RoomInstanceId): boolean {
    const room = this.roomsById.get(id);
    if (!room) return false;
    for (const furniture of room.furniture) this.reservations.delete(furniture.id);
    this.layout.rooms = this.layout.rooms.filter(r => r.id !== id);
    this.roomsById.delete(id);
    return true;
  }

  findFurniture(
    instanceId: string
  ): { room: RoomInstanceState; instance: FurnitureInstance } | null {
    for (const room of this.layout.rooms) {
      const instance = room.furniture.find(f => f.id === instanceId);
      if (instance) return { room, instance };
    }
    return null;
  }

  // --- reservas de pontos de interação (TDD §29) -------------------------------

  isFree(furnitureInstanceId: string): boolean {
    return !this.reservations.has(furnitureInstanceId);
  }

  reserve(furnitureInstanceId: string, catId: string): void {
    this.reservations.set(furnitureInstanceId, { catId });
  }

  release(furnitureInstanceId: string): void {
    this.reservations.delete(furnitureInstanceId);
  }

  releaseAllForCat(catId: string): void {
    for (const [instanceId, reservation] of this.reservations) {
      if (reservation.catId === catId) this.reservations.delete(instanceId);
    }
  }

  /** Cópia profunda para o save (nunca compartilhar referência com o vivo). */
  layoutSnapshot(): HotelLayoutState {
    return {
      floorsUnlocked: this.layout.floorsUnlocked,
      columnsUnlocked: this.layout.columnsUnlocked,
      rooms: this.layout.rooms.map(room => ({
        ...room,
        placement: { ...room.placement },
        furniture: room.furniture.map(f => ({ ...f })),
        production: room.production.map(j => ({ ...j }))
      }))
    };
  }
}
