// BuildPanel — modal de construção (GRD §23, §80): três passos dentro da
// mesma janela (sala → espaço → móvel), com miniaturas reais dos móveis.
// Passos concluídos COLAPSAM numa linha-resumo ("Trocar"), entregando a altura
// do modal ao passo corrente. A cena Phaser destaca os slots via GameViewContext.
// Valida unlockLevel vs reputationLevel; Result não-ok vira toast com reason.

import type { GameSimulation } from "../simulation/GameSimulation";
import type {
  FurnitureCategory,
  FurnitureDefinition,
  FurnitureSlot,
  RoomId,
  RoomState
} from "../types/game";
import { furnitureList, getFurnitureDefinition } from "../data/furniture";
import { getRoomDefinition } from "../data/rooms";
import { audio } from "../audio/AudioService";
import {
  button,
  clearChildren,
  el,
  furnitureImage,
  handleResult,
  type UiHooks
} from "./dom";
import { icons } from "./icons";
import { money, strings } from "./strings";
import { Modal } from "./Modal";

export class BuildPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private readonly modal = new Modal();

  private roomStep!: HTMLElement;
  private roomChips!: HTMLElement;
  private slotSection!: HTMLElement;
  private slotList!: HTMLElement;
  private catalogSection!: HTMLElement;
  private catalogList!: HTMLElement;

  private buildRoomId: RoomId | null = null;
  private buildSlotId: string | null = null;

  /** Passos concluídos colapsam em linha-resumo; "Trocar" reabre. */
  private roomsExpanded = true;
  private slotsExpanded = true;

  private roomsKey = "";
  private slotsKey = "";
  private catalogKey = "";

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.modal.mount(container);

    this.roomStep = el("section", "build-room-section");
    this.roomStep.appendChild(el("h3", "card-section-title", strings.build.chooseRoom));
    this.roomChips = el("div", "room-chips");
    this.roomStep.appendChild(this.roomChips);
    this.modal.body.appendChild(this.roomStep);

    this.slotSection = el("section", "build-slot-section");
    this.slotSection.hidden = true;
    this.slotSection.appendChild(el("h3", "card-section-title", strings.build.chooseSlot));
    this.slotSection.appendChild(el("p", "panel-hint", strings.build.slotsHint));
    this.slotList = el("div", "slot-list");
    this.slotSection.appendChild(this.slotList);
    this.modal.body.appendChild(this.slotSection);

    this.catalogSection = el("section", "build-catalog-section");
    this.catalogSection.hidden = true;
    this.catalogSection.appendChild(el("h3", "card-section-title", strings.build.chooseItem));
    this.catalogList = el("div", "catalog-list");
    this.catalogSection.appendChild(this.catalogList);
    this.modal.body.appendChild(this.catalogSection);
  }

  setVisible(visible: boolean): void {
    if (visible) {
      // Reabrindo com sala já escolhida, o passo 1 volta colapsado (consistente
      // com o estado após escolher); sem sala, começa expandido no passo 1.
      this.roomsExpanded = this.buildRoomId === null;
      this.slotsExpanded = true;
      this.roomsKey = "";
      this.slotsKey = "";
      this.catalogKey = "";
      this.modal.open({
        title: strings.build.title,
        icon: icons.hammer,
        subtitle: strings.build.wallet(money(this.sim.money)),
        subtitleIcon: icons.coin,
        width: 700,
        onClose: () => {
          // Sair do modal encerra o modo construção na cena.
          this.hooks.setBuildRoom(null);
          this.hooks.closeTab("build");
        }
      });
      this.modal.body.scrollTop = 0;
      this.refresh();
      // Entra em modo construção na cena com a sala atual (se houver).
      this.hooks.setBuildRoom(this.buildRoomId);
    } else {
      this.modal.close();
    }
  }

  /** Pré-seleciona uma sala (fluxo "Editar sala" / clique na cena). */
  selectRoom(roomId: RoomId): void {
    this.setRoom(roomId, null);
  }

  /** Seleciona sala + espaço direto (clicou num slot na cena Phaser). */
  selectSlot(roomId: RoomId, slotId: string): void {
    this.setRoom(roomId, slotId);
    this.slotsExpanded = false;
    this.slotsKey = "";
    this.catalogKey = "";
    this.renderNow();
  }

  /** Sala atualmente em modo construção (null = nenhuma). */
  get currentRoomId(): RoomId | null {
    return this.buildRoomId;
  }

  refresh(): void {
    if (!this.modal.isOpen) return;
    this.modal.setSubtitle(strings.build.wallet(money(this.sim.money)), icons.coin);
    this.refreshRooms();
    this.refreshSlots();
    this.refreshCatalog();
    this.modal.noteContentChanged();
  }

  // --- seleção ---------------------------------------------------------------------

  private setRoom(roomId: RoomId, slotId: string | null): void {
    const room = this.sim.getRoom(roomId);
    if (!room || !room.unlocked) {
      audio.playSfx("error");
      this.hooks.toast(strings.build.roomLocked, "error");
      return;
    }
    const changed = roomId !== this.buildRoomId;
    this.buildRoomId = roomId;
    this.buildSlotId = slotId;
    this.roomsExpanded = false; // passo 1 concluído: colapsa em linha-resumo
    this.slotsExpanded = true;
    if (changed) {
      this.slotsKey = "";
      this.catalogKey = "";
    }
    this.roomsKey = "";
    this.hooks.setBuildRoom(roomId);
    this.renderNow();
  }

  private setSlot(slotId: string | null): void {
    this.buildSlotId = slotId;
    this.slotsExpanded = slotId === null; // escolheu → colapsa; cancelou → reabre
    // A cena já destaca os slots da sala em modo build (o slotId em si fica na UI).
    if (slotId !== null && this.buildRoomId !== null) {
      this.hooks.setBuildRoom(this.buildRoomId);
    }
    this.renderNow();
  }

  /** Re-render imediato dos passos 2 e 3 (resposta ao clique). */
  private renderNow(): void {
    this.slotsKey = "";
    this.catalogKey = "";
    this.refreshRooms();
    this.refreshSlots();
    this.refreshCatalog();
  }

  private currentRoom(): RoomState | undefined {
    return this.buildRoomId ? this.sim.getRoom(this.buildRoomId) : undefined;
  }

  private currentSlot(): FurnitureSlot | undefined {
    if (!this.buildRoomId || !this.buildSlotId) return undefined;
    const def = getRoomDefinition(this.buildRoomId);
    return def.furnitureSlots.find(s => s.id === this.buildSlotId);
  }

  // --- 1. salas ---------------------------------------------------------------------

  private refreshRooms(): void {
    const room = this.currentRoom();
    const collapsed = !this.roomsExpanded && room !== undefined;
    this.roomStep.hidden = false;

    const key =
      this.sim.rooms.map(r => `${r.id}:${r.unlocked}:${r.furniture.length}`).join("|") +
      `#${this.buildRoomId ?? ""}#${collapsed ? "c" : "o"}`;
    if (key === this.roomsKey) return;
    this.roomsKey = key;

    clearChildren(this.roomChips);

    if (collapsed && room) {
      // Linha-resumo do passo concluído.
      const def = getRoomDefinition(room.id);
      const summary = el("div", "step-summary");
      summary.appendChild(el("span", "step-summary-label", def.label));
      const change = button(strings.build.change, "btn btn-small btn-ghost");
      change.addEventListener("click", () => {
        audio.playSfx("ui-click");
        this.roomsExpanded = true;
        this.roomsKey = "";
        this.refreshRooms();
      });
      summary.appendChild(change);
      this.roomChips.appendChild(summary);
      this.roomChips.classList.add("collapsed");
      return;
    }
    this.roomChips.classList.remove("collapsed");

    for (const roomState of this.sim.rooms) {
      const def = getRoomDefinition(roomState.id);
      const chip = el("button", "room-chip");
      chip.type = "button";
      chip.setAttribute("data-room", roomState.id);
      chip.appendChild(el("span", "room-chip-name", def.label));
      chip.appendChild(
        el(
          "span",
          "room-chip-sub",
          roomState.unlocked
            ? roomState.furniture.length > 0
              ? `${roomState.furniture.length} ${strings.build.furnitureCount(roomState.furniture.length)}`
              : strings.build.slotEmptyChip
            : strings.build.roomLocked
        )
      );
      chip.classList.toggle("locked", !roomState.unlocked);
      chip.classList.toggle("active", roomState.id === this.buildRoomId);
      chip.addEventListener("click", () => {
        if (!roomState.unlocked) {
          audio.playSfx("error");
          this.hooks.toast(strings.build.roomLocked, "error");
          return;
        }
        audio.playSfx("ui-click");
        this.setRoom(roomState.id, null);
      });
      this.roomChips.appendChild(chip);
    }
  }

  // --- 2. espaços ---------------------------------------------------------------------

  private refreshSlots(): void {
    const room = this.currentRoom();
    this.slotSection.hidden = room === undefined || this.buildRoomId === null;
    if (!room || !this.buildRoomId) return;

    const def = getRoomDefinition(this.buildRoomId);
    const collapsed = !this.slotsExpanded && this.buildSlotId !== null;

    const key =
      room.furniture.map(f => `${f.slotId}:${f.definitionId}`).join("|") +
      `#${this.buildSlotId ?? ""}#${collapsed ? "c" : "o"}`;
    if (key === this.slotsKey) return;
    this.slotsKey = key;

    clearChildren(this.slotList);

    if (collapsed) {
      const slot = def.furnitureSlots.find(s => s.id === this.buildSlotId);
      const summary = el("div", "step-summary");
      summary.appendChild(
        el("span", "step-summary-label", slot ? this.slotLabel(slot.id) : "")
      );
      const change = button(strings.build.change, "btn btn-small btn-ghost");
      change.addEventListener("click", () => {
        audio.playSfx("ui-click");
        this.slotsExpanded = true;
        this.buildSlotId = null;
        this.renderNow();
      });
      summary.appendChild(change);
      this.slotList.appendChild(summary);
      this.slotList.classList.add("collapsed");
      return;
    }
    this.slotList.classList.remove("collapsed");

    for (const slot of def.furnitureSlots) {
      this.slotList.appendChild(this.buildSlotTile(room, slot));
    }
  }

  private buildSlotTile(room: RoomState, slot: FurnitureSlot): HTMLElement {
    const instance = room.furniture.find(f => f.slotId === slot.id);
    const selected = slot.id === this.buildSlotId;

    const tile = el("div", "slot-tile");
    tile.classList.toggle("selected", selected);
    tile.classList.toggle("occupied", !!instance);

    const head = el("div", "slot-tile-head");
    head.appendChild(el("span", "slot-name", this.slotLabel(slot.id)));
    if (instance) {
      tile.classList.add("occupied");
      const furnDef = getFurnitureDefinition(instance.definitionId);
      const preview = el("div", "slot-tile-preview");
      if (furnDef) preview.appendChild(furnitureImage(furnDef.assetKey));
      tile.appendChild(preview);
      tile.appendChild(el("span", "slot-occupied", furnDef?.label ?? instance.definitionId));
      // Readmodel da simulação: valor de venda do móvel (sim.removeFurniture).
      const refund = this.sim.refundFor(instance.definitionId);
      const sell = button(strings.room.sell(money(refund)), "btn btn-small btn-secondary slot-tile-action");
      sell.addEventListener("click", () => {
        const result = this.sim.removeFurniture(room.id, instance.id);
        handleResult(result, {
          onSuccess: () => {
            audio.playSfx("ui-click");
            this.roomsKey = "";
            this.renderNow();
            this.refreshRoomChipsIfCollapsed();
          },
          successMessage: strings.build.soldToast(money(refund))
        });
      });
      tile.appendChild(sell);
      return tile;
    }

    // Mesma anatomia do tile ocupado: cabeçalho → preview → status → ação.
    const preview = el("div", "slot-tile-preview empty");
    preview.appendChild(el("span", undefined, "+"));
    tile.appendChild(preview);
    tile.appendChild(el("span", "slot-accepts", this.acceptsLabel(slot.accepts)));
    const choose = button(
      selected ? strings.build.deselectSlot : strings.build.selectSlot,
      "btn btn-small btn-secondary slot-tile-action"
    );
    choose.addEventListener("click", () => {
      audio.playSfx("ui-click");
      this.setSlot(selected ? null : slot.id);
    });
    tile.appendChild(choose);
    return tile;
  }

  /** Após vender, o resumo de sala pode mostrar contagem velha. */
  private refreshRoomChipsIfCollapsed(): void {
    this.roomsKey = "";
    this.refreshRooms();
  }

  private slotLabel(slotId: string): string {
    // "floor-c" → "Espaço C"; "wall-a" → "Parede A" (texto em strings.ts).
    const [type, suffix] = slotId.split("-");
    return strings.build.slotLabel(type, (suffix ?? "").toUpperCase());
  }

  private acceptsLabel(categories: FurnitureCategory[]): string {
    return categories.map(c => strings.categoryLabels[c]).join(", ");
  }

  // --- 3. catálogo ---------------------------------------------------------------------

  private refreshCatalog(): void {
    const room = this.currentRoom();
    const slot = this.currentSlot();
    this.catalogSection.hidden = slot === undefined;
    if (!room || !slot || !this.buildRoomId) return;

    const key =
      `${this.buildRoomId}:${slot.id}:${room.furniture.length}:${this.sim.reputationLevel()}` +
      `:${Math.round(this.sim.money / 10)}`;
    if (key === this.catalogKey) return;
    this.catalogKey = key;

    clearChildren(this.catalogList);
    const catalog = furnitureList
      .filter(f => slot.accepts.includes(f.category))
      .sort((a, b) => a.price - b.price);

    if (catalog.length === 0) {
      this.catalogList.appendChild(el("p", "panel-empty", strings.build.emptyCatalog));
      return;
    }
    for (const furnDef of catalog) {
      this.catalogList.appendChild(this.buildCatalogItem(furnDef, this.buildRoomId, slot.id));
    }
  }

  private buildCatalogItem(
    furnDef: FurnitureDefinition,
    roomId: RoomId,
    slotId: string
  ): HTMLElement {
    const level = this.sim.reputationLevel();
    const card = el("article", "catalog-item");
    const locked = furnDef.unlockLevel > level;
    const tooExpensive = this.sim.money < furnDef.price;

    const preview = el("div", "catalog-preview");
    preview.appendChild(furnitureImage(furnDef.assetKey));
    card.appendChild(preview);

    const info = el("div", "catalog-info");
    const head = el("div", "catalog-head");
    head.appendChild(el("span", "catalog-name", furnDef.label));
    head.appendChild(el("span", "catalog-category", strings.categoryLabels[furnDef.category]));
    info.appendChild(head);

    // Contribuições do móvel para os atributos do quarto.
    const stats = el("div", "catalog-stats");
    const statDefs: Array<[string, number, string]> = [
      [strings.build.stats.comfort, furnDef.comfort, "stat-comfort"],
      [strings.build.stats.fun, furnDef.fun, "stat-fun"],
      [strings.build.stats.calm, furnDef.calm, "stat-calm"]
    ];
    for (const [label, value, cls] of statDefs) {
      if (value <= 0) continue;
      stats.appendChild(el("span", `catalog-stat ${cls}`, `+${value} ${label}`));
    }
    info.appendChild(stats);

    if (locked) {
      card.classList.add("locked");
      info.appendChild(el("p", "catalog-locked", strings.build.requiresLevel(furnDef.unlockLevel)));
    }
    card.appendChild(info);

    const purchase = el("div", "catalog-purchase");
    purchase.appendChild(el("span", "catalog-price", money(furnDef.price)));
    const buy = button(strings.build.buy, "btn btn-primary btn-small");
    buy.disabled = locked || tooExpensive;
    buy.addEventListener("click", () => this.buy(roomId, slotId, furnDef));
    purchase.appendChild(buy);
    card.appendChild(purchase);
    return card;
  }

  private buy(roomId: RoomId, slotId: string, furnDef: FurnitureDefinition): void {
    const result = this.sim.placeFurniture(roomId, slotId, furnDef.id);
    handleResult(result, {
      onSuccess: () => {
        audio.playSfx("purchase");
        this.buildSlotId = null;
        this.roomsKey = "";
        this.slotsExpanded = true; // venda/compra concluída: reabre o passo 2
        this.renderNow();
      },
      successMessage: strings.build.boughtToast(furnDef.label)
    });
  }
}
