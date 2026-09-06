// GuestPanel — modal de ofertas de hóspedes (GRD §81-82) + checkouts do dia.
// Cartões de "carta de visita": avatar do gato (sprite real), personalidade,
// estadia, preferência e pagamento em destaque. Aceitar → escolha de quarto
// livre inline (privado, destravado, sem ocupante). Recusar é sem penalidade.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { GuestOffer, RoomId } from "../types/game";
import { getPersonality } from "../data/personalities";
import { getRoomDefinition } from "../data/rooms";
import { balance } from "../data/balance";
import { audio } from "../audio/AudioService";
import {
  button,
  catAvatar,
  clearChildren,
  el,
  handleResult,
  iconSpan,
  type UiHooks
} from "./dom";
import { icons } from "./icons";
import { money, reasonText, stars, strings } from "./strings";
import { Modal } from "./Modal";

export class GuestPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private readonly modal = new Modal();

  private offersList!: HTMLElement;
  private offersEmpty!: HTMLElement;
  private checkoutSection!: HTMLElement;
  private checkoutList!: HTMLElement;
  private expandedOfferId: string | null = null;

  /** Chaves para evitar reconstruir o DOM a cada tick (~8×/s). */
  private offersKey = "";
  private roomsKey = "";
  private checkoutsKey = "";

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.modal.mount(container);

    // Estado vazio: medalhão de patinha + convite.
    this.offersEmpty = el("div", "guest-empty");
    const emptyMedallion = el("div", "guest-empty-medallion");
    emptyMedallion.appendChild(iconSpan(icons.cat, "hud-icon"));
    this.offersEmpty.appendChild(emptyMedallion);
    this.offersEmpty.appendChild(el("p", "panel-empty", strings.guests.offersEmpty));
    this.modal.body.appendChild(this.offersEmpty);

    this.offersList = el("div", "guest-offer-list");
    this.modal.body.appendChild(this.offersList);

    this.checkoutSection = el("section", "checkout-section");
    this.checkoutSection.hidden = true; // só aparece quando houver checkout
    this.checkoutSection.appendChild(el("h3", "card-section-title", strings.guests.checkedOutTitle));
    this.checkoutList = el("div", "checkout-list");
    this.checkoutSection.appendChild(this.checkoutList);
    this.modal.body.appendChild(this.checkoutSection);
  }

  setVisible(visible: boolean): void {
    if (visible) {
      this.offersKey = "";
      this.roomsKey = "";
      this.checkoutsKey = "";
      this.modal.open({
        title: strings.guests.title,
        icon: icons.cat,
        width: 580,
        onClose: () => this.hooks.closeTab("guests")
      });
      this.modal.body.scrollTop = 0;
      this.refresh();
    } else {
      this.modal.close();
    }
  }

  refresh(): void {
    if (!this.modal.isOpen) return;
    this.refreshOffers();
    this.refreshCheckouts();
    this.modal.noteContentChanged();
  }

  // --- ofertas ---------------------------------------------------------------------

  private refreshOffers(): void {
    const offers = this.sim.guestQueue;
    // Readmodel da simulação (a sim segue sendo a autoridade no accept).
    const freeRooms = this.sim.freePrivateRooms();
    const offersKey = offers.map(o => o.id).join(",");
    const roomsKey = freeRooms.join(",");

    this.modal.setSubtitle(strings.guests.queueSubtitle(offers.length));
    this.offersEmpty.hidden = offers.length > 0;
    this.offersList.hidden = offers.length === 0;
    if (offers.length === 0) {
      this.expandedOfferId = null;
    }
    // Descarta expansão cuja oferta sumiu.
    if (this.expandedOfferId && !offers.some(o => o.id === this.expandedOfferId)) {
      this.expandedOfferId = null;
    }

    if (offersKey === this.offersKey && roomsKey === this.roomsKey) return;
    this.offersKey = offersKey;
    this.roomsKey = roomsKey;

    clearChildren(this.offersList);
    for (const [index, offer] of offers.entries()) {
      const card = this.buildOfferCard(offer, freeRooms);
      card.style.setProperty("--i", String(index));
      this.offersList.appendChild(card);
    }
  }

  private buildOfferCard(offer: GuestOffer, freeRooms: RoomId[]): HTMLElement {
    const card = el("article", "guest-offer-card");
    const personality = getPersonality(offer.cat.personalityId);
    const total = offer.basePaymentPerDay * offer.stayDays;

    // Topo: avatar + identidade + pagamento.
    const top = el("div", "guest-card-top");

    const frame = el("div", "guest-avatar-frame");
    frame.appendChild(catAvatar(offer.cat.visualId));
    top.appendChild(frame);

    const who = el("div", "guest-who");
    who.appendChild(el("h3", "guest-name", offer.cat.name));
    const chips = el("div", "guest-chips");
    chips.appendChild(el("span", "chip chip-personality", personality.label));
    chips.appendChild(el("span", "chip chip-stay", strings.guests.stayDays(offer.stayDays)));
    who.appendChild(chips);
    const prefers = el("div", "guest-prefers");
    prefers.appendChild(iconSpan(icons.leaf, "hud-icon"));
    prefers.appendChild(
      el("span", undefined, `${strings.guests.prefers}: ${strings.preferences[offer.cat.personalityId]}`)
    );
    who.appendChild(prefers);
    top.appendChild(who);

    const pay = el("div", "guest-pay");
    pay.appendChild(el("span", "guest-pay-total", money(total)));
    pay.appendChild(
      el("span", "guest-pay-detail", strings.catPanel.paymentPerDay(offer.basePaymentPerDay))
    );
    top.appendChild(pay);

    card.appendChild(top);

    // Ações.
    const actions = el("div", "guest-actions");
    const acceptBtn = button(strings.guests.accept, "btn btn-primary btn-accept");
    acceptBtn.addEventListener("click", () => {
      audio.playSfx("ui-click");
      this.expandedOfferId = this.expandedOfferId === offer.id ? null : offer.id;
      this.offersKey = ""; // força rebuild para expandir/colapsar
      this.refreshOffers();
    });
    const rejectBtn = button(strings.guests.reject, "btn btn-ghost");
    rejectBtn.title = strings.guests.rejectHint;
    rejectBtn.addEventListener("click", () => {
      handleResult(this.sim.rejectGuest(offer.id), {
        onSuccess: () => audio.playSfx("ui-click")
      });
    });
    actions.appendChild(acceptBtn);
    actions.appendChild(rejectBtn);
    card.appendChild(actions);

    if (this.expandedOfferId === offer.id) {
      card.appendChild(this.buildRoomChooser(offer, freeRooms));
    }
    return card;
  }

  private buildRoomChooser(offer: GuestOffer, freeRooms: RoomId[]): HTMLElement {
    const chooser = el("div", "room-chooser");
    chooser.appendChild(el("p", "room-chooser-title", strings.guests.chooseRoom));

    if (freeRooms.length === 0) {
      chooser.appendChild(el("p", "room-chooser-empty", strings.guests.noFreeRooms));
      return chooser;
    }
    // Limite de hóspedes simultâneos (balance.maxConcurrentGuests).
    const occupiedCount = this.sim.rooms.filter(r => r.occupantCatId !== null).length;
    if (occupiedCount >= balance.maxConcurrentGuests) {
      chooser.appendChild(el("p", "room-chooser-empty", reasonText("hotel-full")));
      return chooser;
    }

    const grid = el("div", "room-choice-grid");
    for (const room of freeRooms) {
      const roomBtn = button(getRoomDefinition(room).label, "btn btn-secondary room-choice");
      roomBtn.addEventListener("click", () => this.acceptInto(offer.id, room));
      grid.appendChild(roomBtn);
    }
    chooser.appendChild(grid);
    return chooser;
  }

  private acceptInto(offerId: string, roomId: RoomId): void {
    // checkin sfx + seleção acontecem via evento cat-checked-in no GameApp.
    handleResult(this.sim.acceptGuest(offerId, roomId), {
      onSuccess: () => {
        this.expandedOfferId = null;
      }
    });
  }

  // --- checkouts do dia (latestCheckoutResults) ---------------------------------------

  private refreshCheckouts(): void {
    const results = this.sim.latestCheckoutResults;
    const key = results.map(r => `${r.catName}:${r.stars}:${r.revenue}`).join("|");
    if (key === this.checkoutsKey) return;
    this.checkoutsKey = key;

    clearChildren(this.checkoutList);
    this.checkoutSection.hidden = results.length === 0;
    if (results.length === 0) {
      return;
    }
    for (const result of results) {
      const item = el("article", "checkout-item");
      const head = el("div", "checkout-head");
      head.appendChild(el("span", "checkout-name", result.catName));
      head.appendChild(el("span", "checkout-stars", stars(result.stars)));
      item.appendChild(head);
      item.appendChild(el("p", "checkout-review", `“${result.review}”`));
      item.appendChild(
        el("div", "checkout-reward", `+${money(result.revenue)} · +${result.reputationGain} rep`)
      );
      this.checkoutList.appendChild(item);
    }
  }
}
