// Hotel: sala + reservas de pontos de interação (TDD §29, §47, §49).

import type { RoomId, RoomState } from "../types/game";

interface Reservation {
  catId: string;
}

export class Hotel {
  readonly rooms: RoomState[];
  private reservations = new Map<string, Reservation>();

  constructor(rooms: RoomState[]) {
    this.rooms = rooms;
  }

  getRoom(id: RoomId): RoomState | undefined {
    return this.rooms.find(r => r.id === id);
  }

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
}
