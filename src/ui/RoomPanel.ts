// RoomPanel — cartão flutuante da sala selecionada (GRD §80): nome, tipo,
// ocupante, Conforto/Diversão/Calma (calculados dos móveis), Higiene em
// bolinhas e ações (Editar sala, Limpar, Reabastecer tigela).
// HotelTab — modal Hotel (GRD §77): cartões de sala com status + zelador.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { RoomInstanceId, RoomInstanceState } from "../types/game";
import { getFurnitureDefinition } from "../data/furniture";
import { getRoomType, isProductionRoom } from "../data/roomTypes";
import { getRecipe } from "../data/production";
import { getRequestTemplate } from "../data/requests";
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
  Keyed,
  signature,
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
  private selectedRoomId: RoomInstanceId | null = null;

  private root!: HTMLElement;
  private body!: HTMLElement;
  private shownKey = new Keyed();
  private hygieneDots: NeedDots | null = null;
  /** Seção de produção (salas produtivas — v0.3). */
  private productionBox: HTMLElement | null = null;
  private productionKey = new Keyed();
  /** §24: balde de higiene exibido (dots quantizam de 20 em 20). */
  private shownHygiene = -1;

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

  /** Cartão visível? (há sala selecionada e renderizada — §24). */
  isVisible(): boolean {
    return !!this.root && !this.root.hidden;
  }

  setSelectedRoomId(roomId: RoomInstanceId | null): void {
    this.selectedRoomId = roomId;
  }

  refresh(): void {
    const room = this.selectedRoomId ? this.sim.getRoom(this.selectedRoomId) : undefined;
    if (!room) {
      this.root.hidden = true;
      this.shownKey.reset();
      this.shownHygiene = -1;
      return;
    }
    this.root.hidden = false;

    const productive = isProductionRoom(getRoomType(room.typeId));
    if (
      this.shownKey.changed(
        signature(room.id, room.furniture.length, room.unlocked, room.occupantCatId, productive)
      )
    ) {
      this.shownHygiene = -1; // rebuild cria bolinhas novas
      this.rebuild(room);
    }
    // v0.3: fila de produção ao vivo (progresso % muda a cada tick).
    if (productive && this.productionBox) {
      const queueKey = signature(
        room.level,
        room.production.map(j => `${j.recipeId}:${Math.floor((j.progressGameSeconds / j.durationGameSeconds) * 100)}`).join("|"),
        this.sim.inventory.meal,
        this.sim.inventory.linen
      );
      if (this.productionKey.changed(queueKey)) this.refreshProduction(room);
    }
    // §24: as bolinhas só mudam quando o balde de higiene exibido muda.
    const bucket = Math.round(room.hygiene / 20);
    if (this.hygieneDots && bucket !== this.shownHygiene) {
      this.shownHygiene = bucket;
      this.hygieneDots.set(room.hygiene);
    }
  }

  private rebuild(room: RoomInstanceState): void {
    clearChildren(this.body);
    this.hygieneDots = null;
    this.productionBox = null;
    const type = getRoomType(room.typeId);
    const attrs = computeRoomAttributes(room);

    const head = el("header", "room-head");
    head.appendChild(el("h2", "room-name", this.sim.roomName(room.id)));
    head.appendChild(el("span", "chip chip-kind", strings.hotel.roomKinds[type.kind]));
    this.body.appendChild(head);

    this.body.appendChild(
      el(
        "div",
        "room-occupant",
        room.occupantCatId
          ? strings.common.occupiedBy(this.sim.catName(room.occupantCatId))
          : strings.common.free
      )
    );

    if (!room.unlocked) {
      // Estado defensivo: nenhuma sala nasce bloqueada nesta build (o verbo é
      // CONSTRUIR). Só apareceria com um save feito à mão.
      this.body.appendChild(el("p", "unlock-requirement", strings.hotel.lockedBadge));
      return;
    }

    // v0.3: salas produtivas têm fila de produção em vez de mobília.
    if (isProductionRoom(type)) {
      this.productionBox = el("div", "production-box");
      this.body.appendChild(this.productionBox);
      this.productionKey.reset();
      this.refreshProduction(room);
      const clean = button(strings.room.clean, "btn btn-ghost");
      clean.addEventListener("click", () =>
        handleResult(this.sim.cleanRoom(room.id), { successMessage: strings.room.cleanedToast })
      );
      this.body.appendChild(clean);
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

  /** v0.3: fila de produção + iniciar/coletar. */
  private refreshProduction(room: RoomInstanceState): void {
    if (!this.productionBox) return;
    clearChildren(this.productionBox);
    this.productionBox.appendChild(el("h3", "card-section-title", strings.v03.productionTitle));

    const slots = balance.production.queueSlotsByLevel[room.level as 1 | 2 | 3];
    this.productionBox.appendChild(
      el("p", "panel-hint", strings.v03.productionSlots(room.production.length, slots))
    );

    // QUEM PRECISA (cadeia demanda → preparação): a primeira reserva futura
    // com pedido desse recurso dá CONTEXTO ao botão de produzir — "por que eu
    // produziria isso?" tem resposta na própria tela, sem quest arrow.
    const output = room.typeId === "kitchen" ? "meal" : room.typeId === "laundry" ? "linen" : null;
    if (output) {
      const demandSource = this.sim.futureReservations.find(reservation => {
        if (!reservation.request || reservation.request.fulfilled) return false;
        return getRequestTemplate(reservation.request.templateId).resource === output;
      });
      if (demandSource) {
        const template = getRequestTemplate(demandSource.request!.templateId);
        this.productionBox.appendChild(
          el(
            "p",
            "panel-hint production-demand",
            `✦ ${demandSource.seed.name} (chega: dia ${demandSource.etaDay}) pede ${template.label}`
          )
        );
      }
    }

    const ready = room.production.filter(j => j.progressGameSeconds >= j.durationGameSeconds);
    if (room.production.length === 0) {
      this.productionBox.appendChild(el("p", "panel-empty", strings.v03.productionEmpty));
    } else {
      const list = el("ul", "production-list");
      for (const job of room.production) {
        const recipe = getRecipe(job.recipeId);
        const pct = Math.floor((job.progressGameSeconds / job.durationGameSeconds) * 100);
        const li = el("li", job.progressGameSeconds >= job.durationGameSeconds ? "production-item ready" : "production-item");
        li.appendChild(
          el(
            "span",
            "production-label",
            pct >= 100 ? strings.v03.productionReady : strings.v03.productionRunning(recipe.label, pct)
          )
        );
        list.appendChild(li);
      }
      this.productionBox.appendChild(list);
    }

    // Iniciar produção (respeita fila/cap — o Result explica se falhar).
    const queueFull = room.production.length >= slots;
    for (const recipeId of ["meal", "linen"] as const) {
      const recipe = getRecipe(recipeId);
      if (recipe.roomTypeId !== room.typeId) continue;
      const startBtn = button(
        recipeId === "meal" ? strings.v03.startMeal : strings.v03.startLinen,
        "btn btn-secondary btn-small"
      );
      startBtn.disabled = queueFull;
      startBtn.addEventListener("click", () =>
        handleResult(this.sim.startProduction(room.id, recipeId))
      );
      this.productionBox.appendChild(startBtn);
    }

    // Coletar (§30): destacado quando há algo pronto.
    if (ready.length > 0) {
      const collectBtn = button(strings.v03.collect, "btn btn-primary btn-small");
      collectBtn.addEventListener("click", () =>
        handleResult(this.sim.collectProduction(room.id))
      );
      this.productionBox.appendChild(collectBtn);
    }
  }

  private refill(roomId: RoomInstanceId, instanceId: string): void {
    handleResult(this.sim.refillFood(roomId, instanceId), {
      onSuccess: () => audio.playSfx("purchase"),
      successMessage: strings.room.refillToast
    });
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
  private caretakerBox!: HTMLElement;
  /** §24: dirty-key de salas + ocupação + zelador — igual ⇒ tick sem trabalho.
      As seções (refreshRooms/refreshCaretaker) rodam SÓ sob este gate — as
      chaves internas duplicadas que existiam aqui foram colapsadas nele. */
  private key = new Keyed();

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
      this.key.reset();
      this.modal.openPanel(
        {
          title: strings.hotel.title,
          icon: icons.hotel,
          width: 580,
          onClose: () => this.hooks.closeTab("hotel")
        },
        () => this.refresh()
      );
    } else {
      this.modal.close();
    }
  }

  /** Modal aberto? (§24 — painel invisível não faz trabalho de refresh.) */
  isVisible(): boolean {
    return this.modal.isOpen;
  }

  refresh(): void {
    if (!this.modal.isOpen) return;
    const caretaker = this.sim.caretaker;
    const guests = this.sim.occupiedCount();
    if (
      !this.key.changed(
        signature(
          this.sim.rooms
            .map(r => `${r.id}:${r.unlocked}:${r.occupantCatId ?? ""}:${Math.round(r.hygiene / 20)}`)
            .join("|"),
          `${guests}/${this.sim.rooms.length}`,
          caretaker.hired,
          caretaker.currentTask ? caretaker.currentTask.kind : "none"
        )
      )
    ) {
      return;
    }
    this.modal.setSubtitle(strings.hotel.roomsSubtitle(guests, this.sim.rooms.length));
    this.refreshRooms();
    this.refreshCaretaker();
    this.modal.noteContentChanged();
  }

  private refreshRooms(): void {
    clearChildren(this.roomList);
    for (const room of this.sim.rooms) {
      const type = getRoomType(room.typeId);
      const card = el("button", "hotel-room-card");
      card.type = "button";

      // Medalhão por tipo de sala (privado/comum/serviço).
      const medallion = el("span", "hotel-room-medallion");
      const kindIcon =
        type.kind === "private" ? icons.cat : type.kind === "common" ? icons.sparkle : icons.broom;
      medallion.appendChild(iconSpan(kindIcon, "hud-icon"));
      card.appendChild(medallion);

      const info = el("div", "hotel-room-info");
      const head = el("div", "hotel-room-head");
      head.appendChild(el("span", "hotel-room-name", this.sim.roomName(room.id)));
      head.appendChild(el("span", "hotel-room-kind", strings.hotel.roomKinds[type.kind]));
      info.appendChild(head);
      card.appendChild(info);

      // Selo de status à direita (o status textual detalhado fica no meio).
      const badge = el("span", "badge");
      if (!room.unlocked) {
        // Defensivo (ver RoomPanel): salas não nascem bloqueadas nesta build.
        card.classList.add("locked");
        badge.classList.add("badge-locked");
        badge.textContent = strings.hotel.lockedBadge;
      } else if (room.occupantCatId) {
        badge.classList.add("badge-occupied");
        badge.textContent = strings.common.occupiedBy(this.sim.catName(room.occupantCatId));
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
        // A contratação muda a assinatura do painel: o próximo refresh re-renderiza.
        onSuccess: () => audio.playSfx("purchase")
      });
    });
    this.caretakerBox.appendChild(hireBtn);
  }

}
