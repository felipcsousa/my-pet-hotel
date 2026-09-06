// RoomPanel — cartão flutuante da sala selecionada (GRD §80): nome, tipo,
// ocupante, Conforto/Diversão/Calma (calculados dos móveis), Higiene em
// bolinhas e ações (Editar sala, Limpar, Reabastecer tigela, Desbloquear).
// HotelTab — modal Hotel (GRD §77): cartões de sala com status + zelador.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { RoomId, RoomState } from "../types/game";
import { getFurnitureDefinition } from "../data/furniture";
import { getRoomDefinition, roomUnlockLevelRequirement } from "../data/rooms";
import { balance } from "../data/balance";
import { computeRoomAttributes } from "../simulation/Room";
import { audio } from "../audio/AudioService";
import {
  button,
  clearChildren,
  createNeedDots,
  el,
  furnitureImage,
  handleResult,
  iconSpan,
  type NeedDots,
  type UiHooks
} from "./dom";
import { icons } from "./icons";
import { money, strings } from "./strings";
import { Modal } from "./Modal";

// =============================================================================
// RoomPanel (cartão flutuante da sala selecionada)
// =============================================================================

export class RoomPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private selectedRoomId: RoomId | null = null;

  private root!: HTMLElement;
  private body!: HTMLElement;
  private shownKey = "";
  private hygieneDots: NeedDots | null = null;

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.root = el("aside", "floating-card room-panel");
    this.root.setAttribute("aria-label", strings.aria.roomPanel);
    this.root.hidden = true;

    const header = el("div", "floating-card-header");
    const close = button("", "modal-close floating-close");
    close.setAttribute("aria-label", strings.common.close);
    close.title = strings.common.close;
    close.innerHTML = icons.x;
    close.addEventListener("click", () => this.hooks.selectRoom(null));
    header.appendChild(close);
    this.root.appendChild(header);
    // Costura pontilhada: mesmo idioma visual dos modais.
    this.root.appendChild(el("div", "modal-seam floating-seam"));

    this.body = el("div", "room-panel-body");
    this.root.appendChild(this.body);
    container.appendChild(this.root);
  }

  setSelectedRoomId(roomId: RoomId | null): void {
    this.selectedRoomId = roomId;
  }

  refresh(): void {
    const room = this.selectedRoomId ? this.sim.getRoom(this.selectedRoomId) : undefined;
    if (!room) {
      this.root.hidden = true;
      this.shownKey = "";
      return;
    }
    this.root.hidden = false;

    const key = `${room.id}:${room.furniture.length}:${room.unlocked}:${room.occupantCatId ?? ""}`;
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.rebuild(room);
    }
    if (this.hygieneDots) this.hygieneDots.set(room.hygiene);
  }

  private rebuild(room: RoomState): void {
    clearChildren(this.body);
    const def = getRoomDefinition(room.id);
    const attrs = computeRoomAttributes(room);

    const head = el("header", "room-head");
    head.appendChild(el("h2", "room-name", def.label));
    head.appendChild(el("span", "chip chip-kind", strings.hotel.roomKinds[def.kind]));
    this.body.appendChild(head);

    this.body.appendChild(
      el(
        "div",
        "room-occupant",
        room.occupantCatId
          ? strings.common.occupiedBy(this.catName(room.occupantCatId))
          : strings.common.free
      )
    );

    if (!room.unlocked) {
      this.body.appendChild(this.buildUnlockBox(room));
      return;
    }

    // Atributos do quarto (GRD §80) — derivados dos móveis (data/furniture.ts).
    // Quarto vazio mostra "–" (nada somado ainda) em vez de zeros de dashboard.
    this.body.appendChild(el("h3", "card-section-title", strings.room.attributes));
    const attrsRow = el("div", "room-attrs");
    const attrDefs: Array<[string, number]> = [
      [strings.room.comfort, attrs.comfort],
      [strings.room.fun, attrs.fun],
      [strings.room.calm, attrs.calm]
    ];
    const empty = room.furniture.length === 0;
    for (const [label, value] of attrDefs) {
      const chip = el("div", "attr-chip");
      chip.appendChild(el("span", "attr-value", empty ? "–" : String(value)));
      chip.appendChild(el("span", "attr-label", label));
      attrsRow.appendChild(chip);
    }
    this.body.appendChild(attrsRow);

    // Higiene em bolinhas.
    const hygieneRow = el("div", "need-row room-hygiene");
    hygieneRow.appendChild(el("span", "need-label", strings.room.hygiene));
    const dots = createNeedDots(strings.room.hygiene, strings.room.hygiene);
    this.hygieneDots = dots;
    hygieneRow.appendChild(dots.root);
    this.body.appendChild(hygieneRow);

    // Mobília resumo + tigelas com reabastecer.
    this.body.appendChild(el("h3", "card-section-title", strings.room.furniture));
    if (room.furniture.length === 0) {
      this.body.appendChild(el("p", "panel-empty", strings.room.furnitureEmpty));
    } else {
      const list = el("ul", "furniture-list");
      for (const instance of room.furniture) {
        const furnDef = getFurnitureDefinition(instance.definitionId);
        const li = el("li", "furniture-item");
        const thumb = el("span", "furniture-thumb");
        if (furnDef) thumb.appendChild(furnitureImage(furnDef.assetKey));
        li.appendChild(thumb);
        li.appendChild(el("span", "furniture-name", furnDef?.label ?? instance.definitionId));

        if (furnDef?.category === "food") {
          const charge = instance.foodCharge ?? 0;
          li.appendChild(
            el(
              "span",
              charge <= 0 ? "furniture-charge bowl-empty" : "furniture-charge",
              strings.room.bowl(charge, balance.bowlFoodCharge)
            )
          );
          const refill = button(strings.room.refill(money(balance.refillCost)), "btn btn-small btn-secondary");
          refill.addEventListener("click", () => this.refill(room.id, instance.id));
          li.appendChild(refill);
        }
        list.appendChild(li);
      }
      this.body.appendChild(list);
    }

    // Ações principais.
    const actions = el("div", "room-actions");
    const edit = button(strings.room.editRoom, "btn btn-primary");
    edit.addEventListener("click", () => {
      audio.playSfx("ui-click");
      this.hooks.openBuildFor(room.id);
    });
    actions.appendChild(edit);

    const clean = button(strings.room.clean, "btn btn-ghost");
    // Sala sem mobília não tem o que limpar — affordance morta fora do ar.
    clean.disabled = room.furniture.length === 0;
    clean.addEventListener("click", () => {
      handleResult(this.sim.cleanRoom(room.id), {
        onSuccess: () => audio.playSfx("ui-click"),
        successMessage: strings.room.cleanedToast
      });
    });
    actions.appendChild(clean);
    this.body.appendChild(actions);
  }

  private buildUnlockBox(room: RoomState): HTMLElement {
    const def = getRoomDefinition(room.id);
    const requiredLevel = roomUnlockLevelRequirement[room.id] ?? 1;
    const box = el("div", "unlock-box");

    const levelOk = this.sim.reputationLevel() >= requiredLevel;
    if (!levelOk) {
      box.appendChild(el("p", "unlock-requirement", strings.room.unlockRequires(requiredLevel)));
    }
    const unlockBtn = button(strings.room.unlock(money(def.unlockCost)), "btn btn-primary");
    unlockBtn.disabled = !levelOk;
    unlockBtn.addEventListener("click", () => {
      // toast + save acontecem via evento room-unlocked no GameApp.
      handleResult(this.sim.unlockRoom(room.id), {
        onSuccess: () => audio.playSfx("purchase")
      });
    });
    box.appendChild(unlockBtn);
    return box;
  }

  private refill(roomId: RoomId, instanceId: string): void {
    handleResult(this.sim.refillFood(roomId, instanceId), {
      onSuccess: () => audio.playSfx("purchase"),
      successMessage: strings.room.refillToast
    });
  }

  private catName(catId: string): string {
    return this.sim.getCat(catId)?.name ?? catId;
  }
}

// =============================================================================
// HotelTab (modal Hotel: salas + zelador — GRD §77, §80)
// =============================================================================

export class HotelTab {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private readonly modal = new Modal();

  private roomList!: HTMLElement;
  private roomKey = "";
  private caretakerBox!: HTMLElement;
  private caretakerKey = "";

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.modal.mount(container);

    this.roomList = el("div", "hotel-room-list");
    this.modal.body.appendChild(this.roomList);
    this.modal.body.appendChild(el("p", "panel-hint hotel-hint", strings.hotel.selectRoomHint));

    this.caretakerBox = el("div", "caretaker-box");
    this.modal.body.appendChild(this.caretakerBox);
  }

  setVisible(visible: boolean): void {
    if (visible) {
      this.roomKey = "";
      this.caretakerKey = "";
      this.modal.open({
        title: strings.hotel.title,
        icon: icons.hotel,
        width: 580,
        onClose: () => this.hooks.closeTab("hotel")
      });
      this.modal.body.scrollTop = 0;
      this.refresh();
    } else {
      this.modal.close();
    }
  }

  refresh(): void {
    if (!this.modal.isOpen) return;
    const guests = this.sim.rooms.filter(r => r.occupantCatId !== null).length;
    this.modal.setSubtitle(strings.hotel.roomsSubtitle(guests, this.sim.rooms.length));
    this.refreshRooms();
    this.refreshCaretaker();
    this.modal.noteContentChanged();
  }

  private refreshRooms(): void {
    const key = this.sim.rooms
      .map(r => `${r.id}:${r.unlocked}:${r.occupantCatId ?? ""}:${Math.round(r.hygiene / 20)}`)
      .join("|");
    if (key === this.roomKey) return;
    this.roomKey = key;

    clearChildren(this.roomList);
    for (const room of this.sim.rooms) {
      const def = getRoomDefinition(room.id);
      const card = el("button", "hotel-room-card");
      card.type = "button";

      // Medalhão por tipo de sala (privado/comum/serviço).
      const medallion = el("span", "hotel-room-medallion");
      const kindIcon =
        def.kind === "private" ? icons.cat : def.kind === "common" ? icons.sparkle : icons.broom;
      medallion.appendChild(iconSpan(kindIcon, "hud-icon"));
      card.appendChild(medallion);

      const info = el("div", "hotel-room-info");
      const head = el("div", "hotel-room-head");
      head.appendChild(el("span", "hotel-room-name", def.label));
      head.appendChild(el("span", "hotel-room-kind", strings.hotel.roomKinds[def.kind]));
      info.appendChild(head);
      card.appendChild(info);

      // Selo de status à direita (o status textual detalhado fica no meio).
      const badge = el("span", "badge");
      if (!room.unlocked) {
        card.classList.add("locked");
        badge.classList.add("badge-locked");
        badge.textContent = strings.room.unlock(money(def.unlockCost));
      } else if (room.occupantCatId) {
        badge.classList.add("badge-occupied");
        badge.textContent = strings.common.occupiedBy(this.catName(room.occupantCatId));
      } else {
        badge.classList.add("badge-free");
        badge.textContent = strings.common.free;
      }
      card.appendChild(badge);

      card.addEventListener("click", () => {
        audio.playSfx("ui-click");
        this.hooks.selectRoom(room.id);
      });
      this.roomList.appendChild(card);
    }
  }

  private refreshCaretaker(): void {
    const caretaker = this.sim.caretaker;
    const key = `${caretaker.hired}:${caretaker.currentTask ? caretaker.currentTask.kind : "none"}`;
    if (key === this.caretakerKey) return;
    this.caretakerKey = key;

    clearChildren(this.caretakerBox);
    this.caretakerBox.appendChild(el("h3", "card-section-title", strings.hotel.caretakerTitle));

    if (caretaker.hired) {
      this.caretakerBox.appendChild(el("p", "panel-hint", strings.hotel.caretakerHired));
      const taskText = caretaker.currentTask
        ? strings.hotel.caretakerTask[caretaker.currentTask.kind]
        : strings.hotel.caretakerIdle;
      this.caretakerBox.appendChild(el("p", "caretaker-task", taskText));
      return;
    }

    this.caretakerBox.appendChild(el("p", "panel-hint", strings.hotel.caretakerNotHired));
    const levelOk = this.sim.reputationLevel() >= 2;
    if (!levelOk) {
      this.caretakerBox.appendChild(el("p", "unlock-requirement", strings.hotel.hireRequiresLevel));
    }
    const hireBtn = button(
      strings.hotel.hireCaretaker(money(balance.caretakerHireCost)),
      "btn btn-primary"
    );
    hireBtn.disabled = !levelOk;
    hireBtn.addEventListener("click", () => {
      handleResult(this.sim.hireCaretaker(), {
        onSuccess: () => {
          audio.playSfx("purchase");
          this.caretakerKey = ""; // força re-render
          this.refreshCaretaker();
        }
      });
    });
    this.caretakerBox.appendChild(hireBtn);
  }

  private catName(catId: string): string {
    return this.sim.getCat(catId)?.name ?? catId;
  }
}
