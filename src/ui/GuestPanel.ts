// GuestPanel — modal de ofertas de hóspedes (GRD §81-82) + checkouts do dia.
// Cartões de "carta de visita": avatar do gato (sprite real), personalidade,
// estadia, preferência e pagamento em destaque. Aceitar → escolha de quarto
// livre inline (privado, destravado, sem ocupante). Recusar é sem penalidade.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { GuestOffer, RoomInstanceId } from "../types/game";
import { getPersonality, personalityRoomPreferences } from "../data/personalities";
import { audio } from "../audio/AudioService";
import { computePersonalityFit, computeRoomAttributes, type RoomAttributes } from "../simulation/Room";
import {
  button,
  catAvatar,
  clearChildren,
  el,
  handleResult,
  iconSpan,
  Keyed,
  signature,
  type UiHooks
} from "./dom";
import { icons } from "./icons";
import { money, stars, strings } from "./strings";
import { getRequestTemplate, requestBonusSummary } from "../data/requests";
import { Modal } from "./Modal";

// =============================================================================
// Fit oferta ↔ quarto — leitura QUALITATIVA da regra canônica
// =============================================================================

export type FitTone = "great" | "good" | "ok" | "poor";

/**
 * Traduz o fit canônico (computePersonalityFit, a MESMA fórmula que alimenta
 * satisfação/stress) para um rótulo curto — ensina a decisão sem números
 * ("73% de fit" é spreadsheet; "Ótima" é decisão).
 */
export function fitBadge(fit: number): { label: string; tone: FitTone } {
  if (fit >= 70) return { label: strings.guests.fitGreat, tone: "great" };
  if (fit >= 45) return { label: strings.guests.fitGood, tone: "good" };
  if (fit >= 25) return { label: strings.guests.fitOk, tone: "ok" };
  return { label: strings.guests.fitPoor, tone: "poor" };
}

/** Razão curta do fit: a preferência MAIS forte da personalidade, dita como
    qualidade do quarto ("Calma", "Conforto", "Diversão"). */
export function fitReason(personalityId: keyof typeof personalityRoomPreferences): string {
  const prefs = personalityRoomPreferences[personalityId];
  const top = (Object.entries(prefs) as Array<[keyof RoomAttributes, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0];
  if (!top || top[1] <= 0) return strings.preferences[personalityId];
  const byAttr: Record<keyof RoomAttributes, string> = {
    comfort: strings.room.comfort,
    fun: strings.room.fun,
    calm: strings.room.calm
  };
  return byAttr[top[0]];
}

export class GuestPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private readonly modal = new Modal();

  private offersList!: HTMLElement;
  private offersEmpty!: HTMLElement;
  private reservationSection!: HTMLElement;
  private checkoutSection!: HTMLElement;
  private checkoutList!: HTMLElement;
  private expandedOfferId: string | null = null;

  /** §24: dirty-key de ofertas + quartos livres + expansão + checkouts — igual
      ⇒ tick sem trabalho. As chaves internas de cada seção (que recriavam a
      mesma assinatura 2× por tick) foram colapsadas neste gate único. */
  private key = new Keyed();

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

    // : Reservas — hóspedes futuros (planejamento de produção).
    this.reservationSection = el("section", "reservation-section");
    this.reservationSection.appendChild(el("h3", "card-section-title", strings.v03.reservationsTitle));
    this.modal.body.appendChild(this.reservationSection);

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
      this.key.reset();
      this.modal.openPanel(
        {
          title: strings.guests.title,
          icon: icons.cat,
          width: 580,
          onClose: () => this.hooks.closeTab("guests")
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
    // §24: uma assinatura por tick (ofertas + quartos livres + expansão +
    // checkouts). Igual à anterior? Nada no DOM precisa mudar.
    const offers = this.sim.guestQueue;
    const freeRooms = this.sim.freePrivateRooms();
    const results = this.sim.latestCheckoutResults;
    const reservations = this.sim.futureReservations;
    if (
      !this.key.changed(
        signature(
          offers.map(o => o.id).join(","),
          freeRooms.join(","),
          this.expandedOfferId,
          offers.length,
          results.map(r => `${r.catName}:${r.stars}:${r.revenue}`).join("|"),
          reservations.map(r => `${r.id}:${r.seed.name}:${r.request?.fulfilled ?? ""}`).join("|")
        )
      )
    ) {
      return;
    }
    this.refreshReservations();
    this.refreshOffers();
    this.refreshCheckouts();
    this.modal.noteContentChanged();
  }

  // --- reservas futuras (§38-39) ------------------------------------------------------

  private refreshReservations(): void {
    clearChildren(this.reservationSection);
    this.reservationSection.appendChild(el("h3", "card-section-title", strings.v03.reservationsTitle));
    const reservations = this.sim.futureReservations;
    if (reservations.length === 0) {
      this.reservationSection.appendChild(el("p", "panel-empty", strings.v03.reservationsEmpty));
      return;
    }
    for (const reservation of reservations) {
      const card = el("article", "reservation-card");
      const frame = el("div", "guest-avatar-frame");
      frame.appendChild(catAvatar(reservation.seed.visualId));
      card.appendChild(frame);
      const info = el("div", "reservation-info");
      info.appendChild(el("span", "reservation-name", reservation.seed.name));
      info.appendChild(
        el(
          "span",
          "chip chip-stay",
          strings.v03.reservationArrives(reservation.etaDay, this.sim.day)
        )
      );
      if (reservation.request) {
        info.appendChild(
          el("span", "reservation-request", `✦ ${getRequestTemplate(reservation.request.templateId).label}`)
        );
      }
      card.appendChild(info);
      this.reservationSection.appendChild(card);
    }
  }

  // --- ofertas ---------------------------------------------------------------------

  private refreshOffers(): void {
    const offers = this.sim.guestQueue;
    // Readmodel da simulação (a sim segue sendo a autoridade no accept).
    const freeRooms = this.sim.freePrivateRooms();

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

    clearChildren(this.offersList);
    for (const [index, offer] of offers.entries()) {
      const card = this.buildOfferCard(offer, freeRooms);
      card.style.setProperty("--i", String(index));
      this.offersList.appendChild(card);
    }
  }

  private buildOfferCard(offer: GuestOffer, freeRooms: RoomInstanceId[]): HTMLElement {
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
    // O pedido aparece NO ACEITE (elo demanda → preparação): a reserva já
    // avisou 2 dias antes; agora o jogador decide o quarto com o pedido à vista.
    if (offer.request) {
      const requestLine = el("div", "guest-prefers");
      requestLine.appendChild(iconSpan(icons.sparkle, "hud-icon"));
      requestLine.appendChild(
        el(
          "span",
          undefined,
          `✦ ${getRequestTemplate(offer.request.templateId).label} · bônus ${requestBonusSummary(offer.request.templateId)}`
        )
      );
      who.appendChild(requestLine);
    }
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
      this.key.reset(); // expansão mudou o conteúdo: força re-render (com scroll fade)
      this.refresh();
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

  private buildRoomChooser(offer: GuestOffer, freeRooms: RoomInstanceId[]): HTMLElement {
    const chooser = el("div", "room-chooser");
    chooser.appendChild(el("p", "room-chooser-title", strings.guests.chooseRoom));

    if (freeRooms.length === 0) {
      chooser.appendChild(el("p", "room-chooser-empty", strings.guests.noFreeRooms));
      return chooser;
    }
    // Capacidade EMERGE dos quartos: sem quarto livre não há para onde ir —
    // construir mais quartos é o caminho (nenhum cap global de hóspedes).

    const grid = el("div", "room-choice-grid");
    for (const room of freeRooms) {
      const roomBtn = button("", "btn btn-secondary room-choice");
      // FIT com a regra canônica da sim (computePersonalityFit) traduzida
      // para qualitativo — ensina a decisão de acomodação sem números crus.
      const roomState = this.sim.getRoom(room);
      const fit = roomState
        ? computePersonalityFit(offer.cat.personalityId, computeRoomAttributes(roomState))
        : 0;
      const badge = fitBadge(fit);
      roomBtn.appendChild(el("span", "room-choice-name", this.sim.roomName(room)));
      roomBtn.appendChild(el("span", `room-choice-fit fit-${badge.tone}`, badge.label));
      roomBtn.title = `${badge.label} · ${fitReason(offer.cat.personalityId)}`;
      roomBtn.addEventListener("click", () => this.acceptInto(offer.id, room));
      grid.appendChild(roomBtn);
    }
    chooser.appendChild(grid);
    return chooser;
  }

  private acceptInto(offerId: string, roomId: RoomInstanceId): void {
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
