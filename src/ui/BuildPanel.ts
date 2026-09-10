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
  RoomInstanceState,
  RoomInstanceId
} from "../types/game";
import { furnitureList, getFurnitureDefinition } from "../data/furniture";
import { getRoomType, isProductionRoom, roomBuildQuote } from "../data/roomTypes";
import { balance } from "../data/balance";
import { audio } from "../audio/AudioService";
import {
  button,
  clearChildren,
  el,
  furnitureImage,
  handleResult,
  Keyed,
  signature,
  type UiHooks
} from "./dom";
import type { RoomTypeId } from "../types/game";
import { icons } from "./icons";
import { money, reasonText, strings } from "./strings";
import { Modal } from "./Modal";

export class BuildPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private readonly modal = new Modal();

  /** §48: dois modos internos — EXPAND (construir/ampliar/melhorar) e INTERIOR. */
  private mode: "expand" | "interior" = "interior";
  private expandSection!: HTMLElement;
  private modeTabs!: HTMLElement;
  private expandTab!: HTMLButtonElement;
  private interiorTab!: HTMLButtonElement;
  private roomStep!: HTMLElement;
  private roomChips!: HTMLElement;
  private slotSection!: HTMLElement;
  private slotList!: HTMLElement;
  private catalogSection!: HTMLElement;
  private catalogList!: HTMLElement;

  private buildRoomId: RoomInstanceId | null = null;
  private buildSlotId: string | null = null;

  /** Passos concluídos colapsam em linha-resumo; "Trocar" reabre. */
  private roomsExpanded = true;
  private slotsExpanded = true;

  /** §24: dirty-key única (carteira + estado dos três passos — ver
      panelSignature). As quatro chaves internas que existiam aqui cobriam
      exatamente o mesmo conteúdo e foram colapsadas neste gate. */
  private key = new Keyed();
  /** Dirty-key da seção EXPAND (dinheiro/rep/andares/níveis). */
  private expandKey = new Keyed();

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.modal.mount(container);

    // §48: abas EXPAND / INTERIOR
    this.modeTabs = el("div", "build-mode-tabs");
    const expandTab = button(strings.v03.buildTabs.expand, "btn btn-chip mode-tab");
    expandTab.addEventListener("click", () => this.setMode("expand"));
    const interiorTab = button(strings.v03.buildTabs.interior, "btn btn-chip mode-tab");
    interiorTab.addEventListener("click", () => this.setMode("interior"));
    this.modeTabs.append(expandTab, interiorTab);
    this.expandTab = expandTab;
    this.interiorTab = interiorTab;
    this.modal.body.appendChild(this.modeTabs);

    // EXPAND: construir sala (ghost no mundo) + ampliar hotel + melhorar salas
    this.expandSection = el("section", "build-expand-section");
    this.modal.body.appendChild(this.expandSection);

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
      this.key.reset();
      this.expandKey.reset();
      this.setMode("interior");
      this.modal.openPanel(
        {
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
        },
        () => this.refresh()
      );
      // Entra em modo construção na cena com a sala atual (se houver).
      this.hooks.setBuildRoom(this.buildRoomId);
    } else {
      this.modal.close();
    }
  }

  /** Pré-seleciona uma sala (fluxo "Editar sala" / clique na cena). */
  selectRoom(roomId: RoomInstanceId): void {
    this.setRoom(roomId, null);
  }

  /** Seleciona sala + espaço direto (clicou num slot na cena Phaser). */
  selectSlot(roomId: RoomInstanceId, slotId: string): void {
    this.setRoom(roomId, slotId);
    this.slotsExpanded = false;
    this.renderNow();
  }

  /** Sala atualmente em modo construção (null = nenhuma). */
  get currentRoomId(): RoomInstanceId | null {
    return this.buildRoomId;
  }

  /** Modal aberto? (§24 — painel invisível não faz trabalho de refresh.) */
  isVisible(): boolean {
    return this.modal.isOpen;
  }

  refresh(): void {
    if (!this.modal.isOpen) return;
    if (this.mode === "expand") {
      this.refreshExpand();
      return;
    }
    // §24: gate único (carteira + estado dos três passos). Entre interações o
    // tick custa uma comparação de string.
    if (!this.key.changed(this.panelSignature())) return;
    this.modal.setSubtitle(strings.build.wallet(money(this.sim.money)), icons.coin);
    this.refreshRooms();
    this.refreshSlots();
    this.refreshCatalog();
    this.modal.noteContentChanged();
  }

  /** Conteúdo EXATO do que o modal exibe — a dirty-key dos três passos + chrome. */
  private panelSignature(): string {
    const room = this.currentRoom();
    return signature(
      Math.round(this.sim.money),
      this.sim.rooms.map(r => `${r.id}:${r.unlocked}:${r.furniture.length}`).join("|"),
      this.buildRoomId,
      !this.roomsExpanded && room !== undefined ? "c" : "o",
      this.buildSlotId,
      !this.slotsExpanded && this.buildSlotId !== null ? "c" : "o",
      room?.furniture.map(f => `${f.slotId}:${f.definitionId}`).join("|") ?? "",
      this.sim.reputationLevel()
    );
  }

  // --- §48: modo EXPAND -------------------------------------------------------------

  private setMode(mode: "expand" | "interior"): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.expandKey.reset();
    this.key.reset();
    this.applyMode();
    if (mode === "expand") this.refreshExpand();
    else this.refresh();
  }

  private applyMode(): void {
    const expand = this.mode === "expand";
    this.expandTab?.classList.toggle("active", expand);
    this.interiorTab?.classList.toggle("active", !expand);
    this.expandSection.hidden = !expand;
    this.roomStep.hidden = expand;
    this.slotSection.hidden = expand || this.buildRoomId === null;
    this.catalogSection.hidden = expand || this.currentSlot() === undefined;
    if (expand) {
      // Sai do modo construção INTERIOR na cena ao entrar em EXPAND.
      this.hooks.setBuildRoom(null);
    } else if (this.buildRoomId) {
      this.hooks.setBuildRoom(this.buildRoomId);
    }
  }

  private refreshExpand(): void {
    this.expandSection.hidden = false;
    const rep = this.sim.reputationLevel();
    const wallet = Math.round(this.sim.money);
    const floors = this.sim.hotelLayout.floorsUnlocked;
    const privateRooms = this.sim.privateRoomCount();
    const levels = this.sim.rooms
      .filter(r => isProductionRoom(getRoomType(r.typeId)))
      .map(r => `${r.id}:${r.level}`)
      .join("|");
    if (
      !this.expandKey.changed(
        signature(wallet, rep, floors, levels, privateRooms, this.sim.mvpCompleted)
      )
    ) {
      return;
    }

    clearChildren(this.expandSection);

    // a) Construir sala (ghost no mundo). Quartos privativos consultam a
    // MESMA regra canônica da simulação — os requisitos não são replicados
    // aqui, apenas exibidos.
    this.expandSection.appendChild(el("h3", "card-section-title", strings.v03.expandBuild));
    this.expandSection.appendChild(el("p", "panel-hint", strings.v03.expandBuildHint));
    const typeList = el("div", "room-choice-grid");
    for (const typeId of ["private-room", "lounge", "kitchen", "laundry"] as RoomTypeId[]) {
      const type = getRoomType(typeId);
      const card = el("article", "expand-type-card");
      card.appendChild(el("h4", "expand-type-name", type.name));
      card.appendChild(
        el("span", "expand-type-sub", isProductionRoom(type) ? strings.v03.productiveNote : `${type.footprint.width / 190} células`)
      );

      const isPrivate = type.kind === "private";
      // Mesma regra canônica da simulação (roomBuildQuote) — aqui ela só
      // vira exibição: preço, requisito de reputação e motivo de bloqueio.
      const quote = roomBuildQuote(type, privateRooms);
      const cost = quote.buildable ? quote.cost : 0;
      const requiredRep = quote.buildable ? quote.requiredReputationLevel : 1;
      const repOk = rep >= requiredRep;

      const buildBtn = button(strings.v03.build(money(cost)), "btn btn-primary btn-small");
      buildBtn.disabled = !quote.buildable || !repOk || wallet < cost;
      if (!quote.buildable) {
        card.appendChild(el("p", "unlock-requirement", reasonText(quote.reason)));
      } else if (!repOk) {
        card.appendChild(el("p", "unlock-requirement", strings.v03.requiresRep(requiredRep)));
      }
      if (isPrivate && quote.buildable) {
        card.appendChild(
          el("p", "expand-type-sub", strings.v03.privateRoomNumber(privateRooms + 1))
        );
      }
      buildBtn.addEventListener("click", () => {
        audio.playSfx("ui-click");
        // §49: sai do modal e pinta o ghost no mundo (GameApp → cena).
        this.hooks.startPlacement(typeId);
      });
      card.appendChild(buildBtn);
      typeList.appendChild(card);
    }
    this.expandSection.appendChild(typeList);

    // b) Ampliar hotel — PÓS-MVP: a expansão vertical fica FORA do arco
    // 2→4 quartos; só é oferecida depois da conclusão do MVP.
    this.expandSection.appendChild(el("h3", "card-section-title", strings.v03.expandFloorTitle));
    if (!this.sim.mvpCompleted) {
      this.expandSection.appendChild(el("p", "panel-hint", strings.v03.expandFloorPostMvp));
    } else if (floors >= balance.construction.maxFloors) {
      this.expandSection.appendChild(el("p", "panel-hint", strings.v03.expandFloorMax));
    } else {
      const cost = balance.construction.floorCost[floors as 2 | 3];
      const repNeeded = balance.construction.floorRepLevel[floors as 2 | 3];
      const row = el("div", "expand-floor-row");
      const info = el("span", "expand-floor-info", strings.v03.expandFloorNext(floors + 1, money(cost)));
      row.appendChild(info);
      const floorBtn = button(strings.v03.expandFloorTitle, "btn btn-primary btn-small");
      floorBtn.disabled = rep < repNeeded || wallet < cost;
      if (rep < repNeeded) {
        row.appendChild(el("p", "unlock-requirement", strings.v03.requiresRep(repNeeded)));
      }
      floorBtn.addEventListener("click", () =>
        handleResult(this.sim.expandFloor(), { onSuccess: () => audio.playSfx("purchase") })
      );
      row.appendChild(floorBtn);
      this.expandSection.appendChild(row);
    }

    // c) Melhorar sala produtiva (§29, §41)
    this.expandSection.appendChild(el("h3", "card-section-title", strings.v03.upgradeTitle));
    const productionRooms = this.sim.rooms.filter(r => isProductionRoom(getRoomType(r.typeId)));
    if (productionRooms.length === 0) {
      this.expandSection.appendChild(
        el("p", "panel-hint", "Construa uma Cozinha ou Lavanderia para produzir recursos.")
      );
    }
    for (const room of productionRooms) {
      const row = el("div", "expand-upgrade-row");
      const nextLevel = (room.level + 1) as 2 | 3;
      const maxed = room.level >= 3;
      row.appendChild(el("span", "expand-upgrade-name", strings.v03.upgradeRow(this.sim.roomName(room.id), room.level)));
      row.appendChild(el("span", "expand-upgrade-sub", strings.v03.upgradeSlots(balance.production.queueSlotsByLevel[room.level as 1 | 2 | 3])));
      const upBtn = button(
        maxed ? strings.v03.upgradeMax : strings.v03.upgradeCost(money(balance.production.upgradeCostByLevel[nextLevel])),
        "btn btn-secondary btn-small"
      );
      upBtn.disabled =
        maxed ||
        rep < balance.production.upgradeRepLevel[nextLevel] ||
        wallet < balance.production.upgradeCostByLevel[nextLevel];
      upBtn.addEventListener("click", () =>
        handleResult(this.sim.upgradeRoom(room.id), { onSuccess: () => audio.playSfx("purchase") })
      );
      row.appendChild(upBtn);
      this.expandSection.appendChild(row);
    }
    this.modal.noteContentChanged();
  }

  // --- seleção ---------------------------------------------------------------------

  private setRoom(roomId: RoomInstanceId, slotId: string | null): void {
    const room = this.sim.getRoom(roomId);
    if (!room || !room.unlocked) {
      audio.playSfx("error");
      this.hooks.toast(strings.build.roomLocked, "error");
      return;
    }
    this.buildRoomId = roomId;
    this.buildSlotId = slotId;
    this.roomsExpanded = false; // passo 1 concluído: colapsa em linha-resumo
    this.slotsExpanded = true;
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

  /** Re-render imediato dos passos (resposta ao clique): atualiza TAMBÉM o
      chrome — renderNow consome a dirty-key, então o subtítulo da carteira
      sairia stale se esperasse o próximo tick (regressão achada no smoke). */
  private renderNow(): void {
    this.modal.setSubtitle(strings.build.wallet(money(this.sim.money)), icons.coin);
    this.refreshRooms();
    this.refreshSlots();
    this.refreshCatalog();
    this.key.changed(this.panelSignature());
    this.modal.noteContentChanged();
  }

  private currentRoom(): RoomInstanceState | undefined {
    return this.buildRoomId ? this.sim.getRoom(this.buildRoomId) : undefined;
  }

  private currentSlot(): FurnitureSlot | undefined {
    if (!this.buildRoomId || !this.buildSlotId) return undefined;
    const room = this.sim.getRoom(this.buildRoomId);
    if (!room) return undefined;
    const type = getRoomType(room.typeId);
    return type.furnitureSlots.find(s => s.id === this.buildSlotId);
  }

  // --- 1. salas ---------------------------------------------------------------------

  private refreshRooms(): void {
    const room = this.currentRoom();
    const collapsed = !this.roomsExpanded && room !== undefined;
    this.roomStep.hidden = false;

    clearChildren(this.roomChips);

    if (collapsed && room) {
      // Linha-resumo do passo concluído.
      const summary = el("div", "step-summary");
      summary.appendChild(el("span", "step-summary-label", this.sim.roomName(room.id)));
      const change = button(strings.build.change, "btn btn-small btn-ghost");
      change.addEventListener("click", () => {
        audio.playSfx("ui-click");
        this.roomsExpanded = true;
        this.key.reset();
        this.refresh();
      });
      summary.appendChild(change);
      this.roomChips.appendChild(summary);
      this.roomChips.classList.add("collapsed");
      return;
    }
    this.roomChips.classList.remove("collapsed");

    for (const roomState of this.sim.rooms) {
      const chip = el("button", "room-chip");
      chip.type = "button";
      chip.setAttribute("data-room", roomState.id);
      chip.appendChild(el("span", "room-chip-name", this.sim.roomName(roomState.id)));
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

    const type = getRoomType(room.typeId);
    const collapsed = !this.slotsExpanded && this.buildSlotId !== null;

    clearChildren(this.slotList);

    if (collapsed) {
      const slot = type.furnitureSlots.find(s => s.id === this.buildSlotId);
      const summary = el("div", "step-summary");
      summary.appendChild(
        el("span", "step-summary-label", slot ? this.slotLabel(slot.id) : "")
      );
      const change = button(strings.build.change, "btn btn-small btn-ghost");
      change.addEventListener("click", () => {
        audio.playSfx("ui-click");
        this.slotsExpanded = true;
        this.buildSlotId = null;
        this.key.reset();
        this.refresh();
      });
      summary.appendChild(change);
      this.slotList.appendChild(summary);
      this.slotList.classList.add("collapsed");
      return;
    }
    this.slotList.classList.remove("collapsed");

    for (const slot of type.furnitureSlots) {
      this.slotList.appendChild(this.buildSlotTile(room, slot));
    }
  }

  private buildSlotTile(room: RoomInstanceState, slot: FurnitureSlot): HTMLElement {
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
            this.renderNow();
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
    roomId: RoomInstanceId,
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

  private buy(roomId: RoomInstanceId, slotId: string, furnDef: FurnitureDefinition): void {
    const result = this.sim.placeFurniture(roomId, slotId, furnDef.id);
    handleResult(result, {
      onSuccess: () => {
        audio.playSfx("purchase");
        this.buildSlotId = null;
        this.slotsExpanded = true; // venda/compra concluída: reabre o passo 2
        this.renderNow();
      },
      successMessage: strings.build.boughtToast(furnDef.label)
    });
  }
}
