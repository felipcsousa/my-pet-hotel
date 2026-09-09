// GameSimulation — FONTE DA VERDADE do jogo (TDD §5, §47, §95, §113).
// Nenhuma dependência de Phaser. update(dt) é chamado em steps fixos (0.2s) pelo caller.
// O FSM dos gatos vive em CatRunner; validação de save vive em simulation/save —
// esta classe orquestra: relógio → needs → ações → higiene → caretaker → fim de dia.
//
// Foundation v0.2: o hotel é um LAYOUT dinâmico de instâncias (Hotel + initialLayout);
// buildRoom/demolishRoom (comandos de fundação, debug/testes) alteram o grid.
// stateVersion incrementa a cada comando e tick — a UI usa como dirty-key.
//
// Nota de design: placeFurniture COMPRA E COLOCA em uma única etapa (GRD §23:
// slot → item → place imediato), validando dinheiro, compatibilidade de slot e
// nível de desbloqueio do móvel. Não existe compra para inventário no MVP.

import type {
  CaretakerState,
  CaretakerTask,
  CatState,
  CheckoutResult,
  FurnitureInstance,
  FutureReservation,
  GameSpeed,
  GuestOffer,
  HotelLayoutState,
  MvpStats,
  RecipeId,
  ReputationLevelInfo,
  Result,
  ResourceId,
  RoomInstanceId,
  RoomInstanceState,
  SimulationEvent,
  SimulationListener
} from "../types/game";
import { balance } from "../data/balance";
import { bandHeight, hotelGeometry } from "../world/hotelGeometry";
import { getFurnitureDefinition } from "../data/furniture";
import { getPersonality } from "../data/personalities";
import { findRoomType, getRoomType, instanceUnlockRequirement, isProductionRoom, roomDisplayName } from "../data/roomTypes";
import { getRecipe, recipes } from "../data/production";
import { getRequestTemplate } from "../data/requests";
import { CatRunner } from "./CatRunner";
import {
  caretakerTaskDuration,
  createCaretakerState,
  findNextCaretakerTask
} from "./Caretaker";
import {
  computePersonalityFit,
  computeRoomAttributes,
  computeRoomQualityScore,
  getSlot
} from "./Room";
import {
  computeSatisfactionTarget,
  computeStressTarget,
  createCatState,
  updateNeeds,
  updateStress,
  updateSatisfaction
} from "./Cat";
import { GameClock } from "./GameClock";
import { Hotel } from "./Hotel";
import { createInitialLayout } from "./initialLayout";
import { calculateRating, calculateRevenue, calculateReputationGain, reputationLevelFor } from "./Economy";
import {
  generateCatSeed,
  generateFutureReservation,
  generateGuestOffer
} from "./GuestGenerator";
import { dominantUnmetNeed, pickReview } from "./Reviews";
import {
  copyCatState,
  copyCaretakerState,
  copyFutureReservation,
  copyHotelLayout,
  copyOffer,
  maxIdSuffixOfSave,
  validateInvariantsV3,
  validateSaveV3
} from "./save/SaveSchemaV3";
import type { SaveGameV3 } from "./save/SaveSchemaV3";
import { rebuildTransientCats } from "./save/TransientRebuild";
import { clamp, int, type Rng } from "./rng";
import type { ScoredAction } from "./CatDecision";

export class GameSimulation {
  private clock: GameClock = new GameClock();
  private _money: number = balance.startingMoney;
  private _reputation = 0;
  private hotel: Hotel;
  private catList: CatState[] = [];
  private offers: GuestOffer[] = [];
  private caretakerState: CaretakerState = createCaretakerState();
  private listeners = new Set<SimulationListener>();

  private rng: Rng;
  /** Nomes já usados por gatos/ofertas — o pool não repete enquanto houver nomes. */
  private usedNames = new Set<string>();
  /** FSM dos gatos (decisão/travessia/interação); dono dos timers de decisão. */
  private catRunner: CatRunner;
  private idSeq = 0;

  // --- v0.3: produção, inventário e reservas futuras (GRD §22-23, §32, §38-39) ---
  /** Recursos prontos para uso (§32: inventário mínimo — meal/linen). */
  private _inventory: Record<ResourceId, number> = { meal: 0, linen: 0 };
  /** Jobs cujo "production-ready" já foi emitido (runtime; recarregado no fromSave). */
  private announcedJobIds = new Set<string>();
  /** Hóspedes futuros — viram ofertas quando etaDay chega a "amanhã" (§39). */
  private reservations: FutureReservation[] = [];

  /** Sujo-por-tick: UI persiste/re-renderiza quando muda (Foundation v0.2). */
  private _stateVersion = 0;

  // --- estatísticas para a conclusão do MVP (GRD §12) ------------------------
  private completedStays = 0;
  private receivedGuests = 0;
  private ratingSum = 0;
  private ratingCount = 0;
  private mostSatisfiedCat: { name: string; satisfaction: number } | null = null;
  private furnitureUsage: Record<string, number> = {};
  private mvpCompleted = false;
  private checkoutLog: CheckoutResult[] = [];

  private constructor(rng?: Rng) {
    this.rng = rng ?? Math.random;
    this.hotel = new Hotel(createInitialLayout());
    this.catRunner = this.buildCatRunner();
  }

  /** (Re)conecta o FSM dos gatos ao hotel atual — fromSave troca o hotel. */
  private buildCatRunner(): CatRunner {
    return new CatRunner({
      hotel: this.hotel,
      rng: this.rng,
      onFurnitureUsed: definitionId => this.recordFurnitureUse(definitionId)
    });
  }

  private recordFurnitureUse(definitionId: string): void {
    this.furnitureUsage[definitionId] = (this.furnitureUsage[definitionId] ?? 0) + 1;
  }

  // ===========================================================================
  // Construção / persistência
  // ===========================================================================

  static newGame(rng?: Rng): GameSimulation {
    const sim = new GameSimulation(rng);
    sim.placeStarterKitchen();
    // Dia 1: 2 ofertas fixas para o tutorial conseguir aceitar 1 (GRD §74).
    sim.refreshGuestOffers(2);
    // v0.3 §39: uma reserva futura já no dia 2 — o planejamento começa cedo.
    sim.reservations.push(
      generateFutureReservation(sim.rng, sim.usedNames, `res-${++sim.idSeq}`, 2)
    );
    return sim;
  }

  /**
   * Hotel inicial já vem com a cozinha equipada: 2 tigelas carregadas na Área
   * de Serviço. É a rede de segurança alimentar — um gato sem tigela no quarto
   * desce até lá para comer (o jogador nunca fica sem opção, GRD §130).
   */
  private placeStarterKitchen(): void {
    const service = this.hotel.getRoom("service-area-a");
    if (!service) return;
    for (const slotId of ["floor-1", "floor-2"]) {
      service.furniture.push({
        id: `furn-${++this.idSeq}`,
        definitionId: "bowl-simple",
        slotId,
        foodCharge: balance.bowlFoodCharge
      });
    }
  }

  /**
   * Reconstrói a simulação de um save V3 validado (§14: AÇÕES TRANSITÓRIAS NO
   * LOAD). movement/interações só sobrevivem se os alvos ainda existirem e
   * estiverem livres; caso contrário o gato re-decide (reset para idle).
   */
  static fromSave(input: SaveGameV3): GameSimulation {
    const data = validateSaveV3(input);
    const problems = validateInvariantsV3(data);
    if (problems.length > 0) {
      throw new Error(`Save inválido: ${problems[0]}`);
    }
    const sim = new GameSimulation();
    sim.clock.day = data.clock.day;
    sim.clock.normalizedDayTime = data.clock.normalizedDayTime;
    sim._money = data.money;
    sim._reputation = data.reputation;
    sim.hotel = new Hotel(copyHotelLayout(data.hotelLayout));
    sim.catRunner = sim.buildCatRunner();
    sim.offers = data.guestQueue.map(copyOffer);
    sim.caretakerState = copyCaretakerState(data.caretaker);
    sim.completedStays = data.statistics.completedStays;
    sim.receivedGuests = data.statistics.receivedGuests;
    sim.ratingSum = data.statistics.ratingSum;
    sim.ratingCount = data.statistics.ratingCount;
    sim.mostSatisfiedCat = data.statistics.mostSatisfiedCat
      ? { ...data.statistics.mostSatisfiedCat }
      : null;
    sim.furnitureUsage = { ...data.statistics.furnitureUsage };
    sim.mvpCompleted = data.statistics.mvpCompleted;
    sim._inventory = { ...data.inventory };
    sim.reservations = data.futureReservations.map(copyFutureReservation);
    // Jobs já prontos no load entram como anunciados — sem reemitir o evento.
    for (const room of sim.hotel.rooms) {
      for (const job of room.production) {
        if (job.progressGameSeconds >= job.durationGameSeconds) {
          sim.announcedJobIds.add(job.id);
        }
      }
    }
    // P0-2: semeia o contador de ids a partir do save — sem isso, ids novos
    // colidem com os existentes (reservas trocadas, checkout do gato errado).
    sim.idSeq = maxIdSuffixOfSave(data);

    // §14: a semântica de load transitório vive no módulo de save (seam
    // canônico — ver CONTEXT.md); aqui só orquestra.
    sim.catList = data.cats.map(copyCatState);
    rebuildTransientCats(sim.catList, sim.hotel);
    for (const cat of sim.catList) {
      sim.usedNames.add(cat.name);
      sim.catRunner.resetDecisionTimer(cat.id);
    }
    for (const offer of sim.offers) sim.usedNames.add(offer.cat.name);
    for (const reservation of sim.reservations) sim.usedNames.add(reservation.seed.name);
    return sim;
  }

  toSave(): SaveGameV3 {
    return {
      version: 3,
      savedAt: Date.now(),
      clock: { day: this.clock.day, normalizedDayTime: this.clock.normalizedDayTime },
      money: this._money,
      reputation: this._reputation,
      hotelLayout: this.hotel.layoutSnapshot(),
      cats: this.catList.map(copyCatState),
      guestQueue: this.offers.map(copyOffer),
      caretaker: copyCaretakerState(this.caretakerState),
      statistics: {
        completedStays: this.completedStays,
        receivedGuests: this.receivedGuests,
        ratingSum: this.ratingSum,
        ratingCount: this.ratingCount,
        mostSatisfiedCat: this.mostSatisfiedCat ? { ...this.mostSatisfiedCat } : null,
        furnitureUsage: { ...this.furnitureUsage },
        mvpCompleted: this.mvpCompleted
      },
      inventory: { ...this._inventory },
      futureReservations: this.reservations.map(copyFutureReservation)
    };
  }

  // ===========================================================================
  // Loop principal (TDD §6-7): relógio → needs → stress/satisfação → ações →
  // higiene → caretaker → fim de dia
  // ===========================================================================

  update(dt: number): void {
    if (this.clock.speed === 0 || dt <= 0) return;
    const sdt = dt * this.clock.speed;
    const daysElapsed = this.clock.advance(sdt);
    this.markDirty();

    for (const cat of this.catList) {
      updateNeeds(cat, sdt, getPersonality(cat.personalityId));
    }
    for (const cat of this.catList) {
      this.updateDerivedState(cat, sdt);
    }
    for (const cat of this.catList) {
      this.catRunner.update(cat, sdt);
    }
    this.updateHygiene(sdt);
    this.updateProduction(sdt);
    this.updateCaretaker(sdt);
    for (let i = 0; i < daysElapsed; i++) {
      this.processEndOfDay();
    }
  }

  /**
   * v0.3 §27-28: produção avança em TEMPO-DE-JOGO (sdt já carrega a velocidade;
   * pause zera e para tudo). Ao ficar pronto, o evento dispara UMA vez por job.
   */
  private updateProduction(sdt: number): void {
    for (const room of this.hotel.rooms) {
      for (const job of room.production) {
        if (job.progressGameSeconds >= job.durationGameSeconds) continue;
        job.progressGameSeconds = Math.min(
          job.durationGameSeconds,
          job.progressGameSeconds + sdt
        );
        if (job.progressGameSeconds >= job.durationGameSeconds && !this.announcedJobIds.has(job.id)) {
          this.announcedJobIds.add(job.id);
          this.emit({ type: "production-ready", roomId: room.id, jobId: job.id });
        }
      }
    }
  }

  private updateDerivedState(cat: CatState, dt: number): void {
    // Efeitos ambientais usam a sala FÍSICA (currentRoomId) — nunca o destino
    // de uma viagem em andamento (invariante do movimento).
    const room = this.hotel.getRoom(cat.currentRoomId);
    if (!room) return;
    const personality = getPersonality(cat.personalityId);
    const attrs = computeRoomAttributes(room);
    const fit = computePersonalityFit(cat.personalityId, attrs);
    updateStress(cat, dt, computeStressTarget(cat, room.hygiene, personality, fit));
    updateSatisfaction(cat, dt, computeSatisfactionTarget(cat, fit, computeRoomQualityScore(attrs)));
  }

  // ===========================================================================
  // Higiene (TDD §62, GRD §18) e Caretaker (TDD §59-63)
  // ===========================================================================

  private updateHygiene(dt: number): void {
    for (const room of this.hotel.rooms) {
      if (!room.unlocked) continue;
      const kind = getRoomType(room.typeId).kind;
      // "Em uso": ocupante (privativo) ou qualquer gato presente (áreas).
      const inUse =
        room.occupantCatId !== null ||
        (kind !== "private" && this.catList.some(c => c.currentRoomId === room.id));
      const rate = inUse
        ? balance.hygieneDrainPerSecondWhenInUse
        : balance.hygieneDrainPerSecondIdle;
      room.hygiene = clamp(room.hygiene - rate * dt, 0, 100);
    }
  }

  private updateCaretaker(dt: number): void {
    const caretaker = this.caretakerState;
    if (!caretaker.hired) return;
    if (caretaker.currentTask) {
      caretaker.taskTimeRemaining -= dt;
      if (caretaker.taskTimeRemaining <= 0) {
        this.applyCaretakerTask(caretaker.currentTask);
        caretaker.currentTask = null;
        caretaker.taskTimeRemaining = 0;
      }
    }
    if (!caretaker.currentTask) {
      const task = findNextCaretakerTask(this.hotel.rooms);
      if (task) {
        caretaker.currentTask = task;
        caretaker.taskTimeRemaining = caretakerTaskDuration(task);
      }
    }
  }

  private applyCaretakerTask(task: CaretakerTask): void {
    if (task.kind === "refill-food") {
      const found = this.hotel.findFurniture(task.furnitureInstanceId);
      if (found) found.instance.foodCharge = balance.bowlFoodCharge;
    } else {
      const room = this.hotel.getRoom(task.roomId);
      if (room) room.hygiene = 100;
    }
  }

  // ===========================================================================
  // Fim de dia (GRD §7, §58; TDD §58): estadias → checkouts → ofertas → evento
  // ===========================================================================

  private processEndOfDay(): void {
    for (const cat of this.catList) cat.stayDaysRemaining -= 1;

    this.checkoutLog = [];
    const departing = this.catList.filter(c => c.stayDaysRemaining <= 0);
    for (const cat of departing) this.checkoutCat(cat);

    this.refreshGuestOffers();
    this.convertArrivingReservations();
    this.emit({ type: "day-ended", day: this.clock.day });
    this.checkMvpCompletion();
  }

  /**
   * v0.3 §39: reserva cujo etaDay virou "amanhã" vira oferta real (o pedido
   * vem junto); depois recarrega a lista até balance.reservations.perMorning.
   */
  private convertArrivingReservations(): void {
    const arriving = this.reservations.filter(r => r.etaDay <= this.clock.day + 1);
    for (const reservation of arriving) {
      this.offers.push({
        id: `offer-${++this.idSeq}`,
        cat: reservation.seed,
        stayDays: reservation.stayDays,
        basePaymentPerDay: reservation.basePaymentPerDay,
        request: reservation.request
      });
      this.emit({ type: "guest-offers-refreshed", offers: [...this.offers] });
    }
    this.reservations = this.reservations.filter(r => r.etaDay > this.clock.day + 1);
    const { min, max } = balance.reservations.perMorning;
    const target = min + Math.floor(this.rng() * (max - min + 1));
    while (this.reservations.length < target) {
      this.reservations.push(
        generateFutureReservation(this.rng, this.usedNames, `res-${++this.idSeq}`, this.clock.day + 2)
      );
    }
  }

  private checkoutCat(cat: CatState): void {
    const stars = calculateRating(cat.satisfaction);
    // P0-1: o total contratado vive no CatState — sobrevive a save/load.
    const revenue = calculateRevenue(cat.basePaymentPerDay, Math.max(1, cat.stayDaysTotal), stars);
    const reputationGain = calculateReputationGain(stars);

    this.addMoney(revenue);
    this.addReputation(reputationGain);

    this.completedStays += 1;
    this.ratingSum += stars;
    this.ratingCount += 1;
    if (!this.mostSatisfiedCat || cat.satisfaction > this.mostSatisfiedCat.satisfaction) {
      this.mostSatisfiedCat = { name: cat.name, satisfaction: cat.satisfaction };
    }

    const result: CheckoutResult = {
      catName: cat.name,
      stars,
      satisfaction: Math.round(cat.satisfaction),
      revenue,
      reputationGain,
      // review contextual: o "jeitinho" da personalidade + a necessidade que
      // mais pesou (reviews pré-escritas, GRD §36 — nada procedural)
      review: pickReview(stars, cat.name, this.rng, {
        personality: cat.personalityId,
        need: dominantUnmetNeed(cat)
      })
    };
    this.checkoutLog.push(result);

    // Remove o gato e libera o quarto (a sala ocupada é a casa — invariante do
    // check-in; o guard cobre o caso patológico de dessincronia).
    this.hotel.releaseAllForCat(cat.id);
    const room = this.roomOfCat(cat.id);
    if (room && room.occupantCatId === cat.id) room.occupantCatId = null;
    this.catList = this.catList.filter(c => c.id !== cat.id);
    this.catRunner.forget(cat.id);

    this.emit({ type: "cat-checked-out", result });
  }

  private refreshGuestOffers(forceCount?: number): void {
    const count =
      forceCount ??
      int(this.rng, balance.guestOffersPerMorning.min, balance.guestOffersPerMorning.max);
    this.offers = [];
    for (let i = 0; i < count; i++) {
      this.offers.push(generateGuestOffer(this.rng, this.usedNames, `offer-${++this.idSeq}`));
    }
    this.emit({ type: "guest-offers-refreshed", offers: [...this.offers] });
  }

  private checkMvpCompletion(): void {
    if (this.mvpCompleted) return;
    const unlockedPrivateRooms = this.hotel.rooms.filter(
      r => r.unlocked && getRoomType(r.typeId).kind === "private"
    ).length;
    if (
      this._reputation >= balance.reputationLevel3 &&
      unlockedPrivateRooms >= balance.mvpRequiredRooms &&
      this.completedStays >= balance.mvpRequiredStays
    ) {
      this.mvpCompleted = true;
      const stats: MvpStats = {
        receivedGuests: this.receivedGuests,
        averageRating: this.ratingCount > 0
          ? Math.round((this.ratingSum / this.ratingCount) * 10) / 10
          : 0,
        mostSatisfiedCatName: this.mostSatisfiedCat?.name ?? "-",
        mostUsedFurniture: this.mostUsedFurnitureLabel()
      };
      this.emit({ type: "mvp-completed", stats });
    }
  }

  private mostUsedFurnitureLabel(): string {
    let bestId: string | null = null;
    let bestCount = 0;
    for (const [id, count] of Object.entries(this.furnitureUsage)) {
      if (count > bestCount) {
        bestCount = count;
        bestId = id;
      }
    }
    if (!bestId) return "-";
    return getFurnitureDefinition(bestId)?.label ?? bestId;
  }

  // ===========================================================================
  // Leitura de estado (views/UI nunca mutam estado diretamente)
  // ===========================================================================

  get day(): number {
    return this.clock.day;
  }

  get money(): number {
    return this._money;
  }

  get reputation(): number {
    return this._reputation;
  }

  get cats(): readonly CatState[] {
    return this.catList;
  }

  get rooms(): readonly RoomInstanceState[] {
    return this.hotel.rooms;
  }

  get guestQueue(): readonly GuestOffer[] {
    return this.offers;
  }

  get caretaker(): CaretakerState {
    return this.caretakerState;
  }

  get speed(): GameSpeed {
    return this.clock.speed;
  }

  get normalizedDayTime(): number {
    return this.clock.normalizedDayTime;
  }

  get latestCheckoutResults(): CheckoutResult[] {
    return this.checkoutLog;
  }

  /** Incrementa a cada comando e a cada tick de update (dirty-key da UI). */
  get stateVersion(): number {
    return this._stateVersion;
  }

  /**
   * §16 — dirty flag de persistência: qualquer mudança persistível de estado
   * marca aqui (comandos que não emitem evento + cada tick da simulação — o
   * tick mantém fome/relógio/estresse cobertos pelo autosave com debounce).
   */
  private markDirty(): void {
    this._stateVersion += 1;
  }

  /**
   * Layout do hotel para views/UI (somente leitura — a raia mutável fica
   * dentro da simulação; testes ajustam limites via debugSetLayoutBounds).
   */
  get hotelLayout(): Readonly<HotelLayoutState> {
    return this.hotel.layoutState;
  }

  /** DEBUG/ferramentas: ajusta os limites do layout (andares/colunas desbloqueados). */
  debugSetLayoutBounds(floors: number, columns: number): void {
    this.hotel.setLayoutBounds(Math.max(1, floors), Math.max(1, columns));
    this.markDirty();
  }

  reputationLevel(): 1 | 2 | 3 {
    return reputationLevelFor(this._reputation);
  }

  reputationInfo(): ReputationLevelInfo {
    const level = this.reputationLevel();
    const nextLevelAt =
      level === 1 ? balance.reputationLevel2 : level === 2 ? balance.reputationLevel3 : null;
    return { level, reputation: this._reputation, nextLevelAt };
  }

  getRoom(id: RoomInstanceId): RoomInstanceState | undefined {
    return this.hotel.getRoom(id);
  }

  /** Móvel por id em qualquer sala (read-model para views/UI). */
  findFurniture(
    instanceId: string
  ): { room: RoomInstanceState; instance: FurnitureInstance } | null {
    return this.hotel.findFurniture(instanceId);
  }

  getCat(id: string): CatState | undefined {
    return this.catList.find(c => c.id === id);
  }

  // --- read-model de ocupação (seam canônico — ver CONTEXT.md) ----------------

  /**
   * Sala que hospeda o gato, pelo contrato (homeRoomId, GRD §5) — NÃO pelo scan
   * de occupantCatId: gatos de stress têm casa na área comum sem serem
   * "ocupantes" de quarto privativo.
   */
  roomOfCat(catId: string): RoomInstanceState | null {
    const cat = this.getCat(catId);
    return cat ? this.hotel.getRoom(cat.homeRoomId) ?? null : null;
  }

  /** Quantidade de quartos privativos ocupados por hóspedes. */
  occupiedCount(): number {
    return this.hotel.rooms.filter(r => r.occupantCatId !== null).length;
  }

  /** Nome de exibição do gato (id como fallback). */
  catName(catId: string): string {
    return this.getCat(catId)?.name ?? catId;
  }

  /** Nome de exibição da instância ("Quarto 2", "Área Comum"…). */
  roomName(instanceId: RoomInstanceId): string {
    const room = this.hotel.getRoom(instanceId);
    if (!room) return instanceId;
    const type = findRoomType(room.typeId);
    if (!type) return instanceId;
    return roomDisplayName(type, room, this.hotel.rooms);
  }

  /** Reembolso de um móvel pela definição (fração em balance.furnitureRefundRate). */
  refundFor(definitionId: string): number {
    const def = getFurnitureDefinition(definitionId);
    return Math.round((def?.price ?? 0) * balance.furnitureRefundRate);
  }

  /** Quartos privativos desbloqueados e sem ocupante (read-model para a UI). */
  freePrivateRooms(): RoomInstanceId[] {
    return this.hotel.rooms
      .filter(r => r.unlocked && r.occupantCatId === null && getRoomType(r.typeId).kind === "private")
      .map(r => r.id);
  }

  /** Primeira sala comum viva — refúgio de carga/stress sem depender do id inicial. */
  private firstCommonRoomId(): RoomInstanceId | null {
    return this.hotel.rooms.find(r => getRoomType(r.typeId).kind === "common")?.id ?? null;
  }

  subscribe(listener: SimulationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: SimulationEvent): void {
    this.markDirty();
    for (const listener of [...this.listeners]) listener(event);
  }

  private addMoney(delta: number): void {
    if (delta === 0) return;
    this._money += delta;
    this.emit({ type: "money-changed", money: this._money });
  }

  private addReputation(delta: number): void {
    if (delta === 0) return;
    this._reputation = clamp(this._reputation + delta, 0, balance.reputationMax);
    this.emit({ type: "reputation-changed", reputation: this._reputation });
  }

  // ===========================================================================
  // Comandos (TDD §46-48, §98): Result em vez de exceptions
  // ===========================================================================

  acceptGuest(offerId: string, roomId: RoomInstanceId): Result {
    const offer = this.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, reason: "offer-not-found" };
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    // Privacidade é propriedade do TIPO (kind), não da instância.
    if (getRoomType(room.typeId).kind !== "private") {
      return { ok: false, reason: "not-a-private-room" };
    }
    if (!room.unlocked) return { ok: false, reason: "room-locked" };
    if (room.occupantCatId !== null) return { ok: false, reason: "room-occupied" };
    const occupiedRooms = this.hotel.rooms.filter(r => r.occupantCatId !== null).length;
    if (occupiedRooms >= balance.maxConcurrentGuests) return { ok: false, reason: "hotel-full" };

    const cat = createCatState({
      id: `cat-${++this.idSeq}`,
      seed: offer.cat,
      roomId,
      stayDays: offer.stayDays,
      basePaymentPerDay: offer.basePaymentPerDay,
      rng: this.rng,
      request: offer.request
    });
    room.occupantCatId = cat.id;
    this.catList.push(cat);
    this.catRunner.resetDecisionTimer(cat.id);
    this.offers = this.offers.filter(o => o.id !== offerId);
    this.receivedGuests += 1;

    this.emit({ type: "cat-checked-in", catId: cat.id, roomId });
    return { ok: true };
  }

  rejectGuest(offerId: string): Result {
    const offer = this.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, reason: "offer-not-found" };
    this.offers = this.offers.filter(o => o.id !== offerId);
    this.markDirty();
    return { ok: true };
  }

  /** Compra e coloca o móvel em uma única etapa (GRD §23). Devolução: removeFurniture. */
  placeFurniture(roomId: RoomInstanceId, slotId: string, furnitureId: string): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (!room.unlocked) return { ok: false, reason: "room-locked" };
    const type = getRoomType(room.typeId);
    const slot = getSlot(type, slotId);
    if (!slot) return { ok: false, reason: "slot-not-found" };
    const furniture = getFurnitureDefinition(furnitureId);
    if (!furniture) return { ok: false, reason: "unknown-furniture" };
    if (!slot.accepts.includes(furniture.category)) {
      return { ok: false, reason: "slot-incompatible" };
    }
    if (furniture.unlockLevel > this.reputationLevel()) {
      return { ok: false, reason: "furniture-locked" };
    }
    if (room.furniture.some(f => f.slotId === slotId)) {
      return { ok: false, reason: "slot-occupied" };
    }
    if (this._money < furniture.price) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-furniture.price);
    const instance: FurnitureInstance = {
      id: `furn-${++this.idSeq}`,
      definitionId: furniture.id,
      slotId,
      foodCharge: furniture.category === "food" ? balance.bowlFoodCharge : undefined
    };
    room.furniture.push(instance);
    this.emit({ type: "furniture-placed", roomId, instance });
    return { ok: true };
  }

  /** Remove o móvel e devolve balance.furnitureRefundRate do valor. */
  removeFurniture(roomId: RoomInstanceId, instanceId: string): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    const instance = room.furniture.find(f => f.id === instanceId);
    if (!instance) return { ok: false, reason: "furniture-not-found" };

    this.hotel.release(instanceId);
    for (const cat of this.catList) {
      if (cat.actionTargetId === instanceId) this.catRunner.cancelAction(cat);
    }
    const refund = this.refundFor(instance.definitionId);
    room.furniture = room.furniture.filter(f => f.id !== instanceId);
    this.addMoney(refund);
    return { ok: true };
  }

  unlockRoom(roomId: RoomInstanceId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (room.unlocked) return { ok: false, reason: "already-unlocked" };
    const type = getRoomType(room.typeId);
    const requirement = instanceUnlockRequirement(type, room);
    // Sem requisito nenhum (tipo nem instância), a sala já nasce aberta.
    if (!requirement) return { ok: false, reason: "no-unlock-needed" };
    if (this.reputationLevel() < requirement.reputationLevel) {
      return { ok: false, reason: "reputation-too-low" };
    }
    if (this._money < requirement.cost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-requirement.cost);
    room.unlocked = true;
    this.emit({ type: "room-unlocked", roomId });
    this.checkMvpCompletion();
    return { ok: true };
  }

  hireCaretaker(): Result {
    if (this.caretakerState.hired) return { ok: false, reason: "already-hired" };
    if (this.reputationLevel() < 2) return { ok: false, reason: "reputation-too-low" };
    if (this._money < balance.caretakerHireCost) return { ok: false, reason: "not-enough-money" };
    this.addMoney(-balance.caretakerHireCost);
    this.caretakerState.hired = true;
    return { ok: true };
  }

  /**
   * Recarga manual de tigela (§34-35 v0.3): com Meal no inventário, consome 1
   * e custa $0 — produção é UPGRADE, nunca pré-requisito. Sem Meal, custa
   * balance.refillCost como sempre.
   */
  refillFood(roomId: RoomInstanceId, instanceId: string): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    const instance = room.furniture.find(f => f.id === instanceId);
    if (!instance) return { ok: false, reason: "furniture-not-found" };
    const def = getFurnitureDefinition(instance.definitionId);
    if (def?.category !== "food") return { ok: false, reason: "not-food" };
    if (this._inventory.meal > 0) {
      this._inventory.meal -= 1;
      instance.foodCharge = balance.bowlFoodCharge;
      this.markDirty();
      return { ok: true };
    }
    if (this._money < balance.refillCost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-balance.refillCost);
    instance.foodCharge = balance.bowlFoodCharge;
    return { ok: true };
  }

  /** Limpeza manual, imediata e gratuita (o custo é o tempo do jogador). */
  cleanRoom(roomId: RoomInstanceId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    room.hygiene = 100;
    this.markDirty();
    return { ok: true };
  }

  // ===========================================================================
  // v0.3 — construir/demolir/expandir/upgrade (GRD §10-16, §41)
  // ===========================================================================

  /**
   * Constrói uma nova instância no grid (valida tipo, andar, colunas, altura
   * da banda, colisão e dinheiro). Ids de instância usam inst-N.
   */
  buildRoom(typeId: string, floor: number, column: number): Result {
    return this.buildRoomAt(typeId, floor, column, true);
  }

  /** Wrapper de debug: constrói sem cobrar (testes/ferramentas). */
  debugBuildRoom(typeId: string, floor: number, column: number): Result {
    return this.buildRoomAt(typeId, floor, column, false);
  }

  /** Núcleo compartilhado da construção — a regra de placement vive AQUI. */
  private buildRoomAt(typeId: string, floor: number, column: number, charge: boolean): Result {
    const type = findRoomType(typeId);
    if (!type) return { ok: false, reason: "type-not-found" };
    if (floor < 0 || floor >= this.hotel.floorsUnlocked) {
      return { ok: false, reason: "floor-locked" };
    }
    if (
      column < 0 ||
      column * hotelGeometry.cellWidth + type.footprint.width >
        this.hotel.columnsUnlocked * hotelGeometry.cellWidth
    ) {
      return { ok: false, reason: "placement-invalid" };
    }
    // Footprint mais ALTO que a banda do andar não cabe (ex.: área 400 no andar
    // superior de 260) — salas são alinhadas por baixo na banda.
    if (type.footprint.height > bandHeight(floor)) {
      return { ok: false, reason: "placement-invalid" };
    }
    if (this.hotel.placementCollides(typeId, { floor, column })) {
      return { ok: false, reason: "placement-collision" };
    }
    if (charge) {
      // Reputação mínima do tipo (construir == desbloquear). Debug pula.
      const requirement = type.unlockRequirement;
      if (requirement && this.reputationLevel() < requirement.reputationLevel) {
        return { ok: false, reason: "reputation-too-low" };
      }
      if (this._money < type.buildCost) return { ok: false, reason: "not-enough-money" };
      this.addMoney(-type.buildCost);
    }

    const instance: RoomInstanceState = {
      id: `inst-${++this.idSeq}`,
      typeId,
      unlocked: true,
      placement: { floor, column },
      level: 1,
      hygiene: 100,
      occupantCatId: null,
      furniture: [],
      production: []
    };
    this.hotel.addRoom(instance);
    this.emit({ type: "room-built", roomId: instance.id });
    return { ok: true };
  }

  /**
   * Expande o hotel para o próximo andar (§12): dinheiro + reputação — nunca
   * materiais. Teto do vertical slice: balance.construction.maxFloors.
   */
  expandFloor(): Result {
    const next = this.hotel.floorsUnlocked; // índice do andar a desbloquear
    if (next >= balance.construction.maxFloors) return { ok: false, reason: "floor-max" };
    if (this.reputationLevel() < balance.construction.floorRepLevel[next as 2 | 3]) {
      return { ok: false, reason: "reputation-too-low" };
    }
    const cost = balance.construction.floorCost[next as 2 | 3];
    if (this._money < cost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-cost);
    this.hotel.setLayoutBounds(next + 1, this.hotel.columnsUnlocked);
    this.emit({ type: "floor-expanded", floors: next + 1 });
    this.markDirty();
    return { ok: true };
  }

  /** Upgrade de sala produtiva (§29, §41): fila cresce 2→3→4 slots. */
  upgradeRoom(roomId: RoomInstanceId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (!isProductionRoom(getRoomType(room.typeId))) {
      return { ok: false, reason: "not-productive" };
    }
    const nextLevel = (room.level + 1) as 2 | 3;
    if (room.level >= 3) return { ok: false, reason: "upgrade-max" };
    if (this.reputationLevel() < balance.production.upgradeRepLevel[nextLevel]) {
      return { ok: false, reason: "reputation-too-low" };
    }
    const cost = balance.production.upgradeCostByLevel[nextLevel];
    if (this._money < cost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-cost);
    room.level = nextLevel;
    this.emit({ type: "room-upgraded", roomId, level: nextLevel });
    return { ok: true };
  }

  /**
   * Demole uma instância (§15): recusa sala ocupada, que abriga gato, ou com
   * produção na fila. Reembolsa parte do custo de construção.
   */
  demolishRoom(instanceId: string): Result {
    const room = this.hotel.getRoom(instanceId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (room.occupantCatId !== null) return { ok: false, reason: "room-occupied" };
    if (this.catList.some(c => c.homeRoomId === instanceId || c.currentRoomId === instanceId)) {
      return { ok: false, reason: "room-occupied" };
    }
    if (room.production.length > 0) return { ok: false, reason: "production-active" };
    const type = getRoomType(room.typeId);
    this.teardownRoom(room);
    this.addMoney(Math.round(type.buildCost * balance.construction.demolitionRefundRate));
    return { ok: true };
  }

  /** Wrapper de debug: demole sem checagens, sem reembolso, realoando gatos. */
  debugDemolishRoom(instanceId: string): Result {
    const room = this.hotel.getRoom(instanceId);
    if (!room) return { ok: false, reason: "room-not-found" };
    this.teardownRoom(room);
    return { ok: true };
  }

  /** Desmonta a sala: libera móveis/cancela ações, realoja gatos e remove. */
  private teardownRoom(room: RoomInstanceState): void {
    this.releaseRoomContents(room);
    // Gatos ainda ligados à sala são realojados para uma sala que sobreviva
    // (outra sala comum → qualquer sala restante; nunca depende do id inicial).
    const refuge =
      this.hotel.rooms.find(r => r.id !== room.id && getRoomType(r.typeId).kind === "common")
        ?.id ?? this.hotel.rooms.find(r => r.id !== room.id)?.id ?? room.id;
    for (const cat of this.catList) {
      if (
        cat.movement &&
        (cat.movement.toRoomId === room.id || cat.movement.fromRoomId === room.id)
      ) {
        this.catRunner.cancelAction(cat);
      }
      if (cat.homeRoomId === room.id) cat.homeRoomId = refuge;
      if (cat.currentRoomId === room.id) cat.currentRoomId = refuge;
    }
    this.hotel.removeRoom(room.id);
    this.emit({ type: "room-demolished", roomId: room.id });
  }

  /** Libera reservas dos móveis da sala e cancela ações dos gatos mirando-os. */
  private releaseRoomContents(room: RoomInstanceState): void {
    for (const furniture of room.furniture) {
      this.hotel.release(furniture.id);
      for (const cat of this.catList) {
        if (cat.actionTargetId === furniture.id) this.catRunner.cancelAction(cat);
      }
    }
  }

  // ===========================================================================
  // v0.3 — produção e inventário (GRD §26-33)
  // ===========================================================================

  get inventory(): Readonly<Record<ResourceId, number>> {
    return this._inventory;
  }

  /** Enfileira uma receita numa sala produtiva (§29: fila por nível). */
  startProduction(roomId: RoomInstanceId, recipeId: RecipeId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (!room.unlocked) return { ok: false, reason: "room-locked" };
    const recipe = recipeId in recipes ? getRecipe(recipeId) : null;
    if (!recipe) return { ok: false, reason: "unknown-recipe" };
    if (room.typeId !== recipe.roomTypeId) return { ok: false, reason: "not-productive" };
    const slots = balance.production.queueSlotsByLevel[room.level as 1 | 2 | 3];
    if (room.production.length >= slots) return { ok: false, reason: "queue-full" };
    // §33 soft cap: produção que excederia o armazenamento não começa.
    if (this._inventory[recipe.output] >= balance.production.storageCapPerResource) {
      return { ok: false, reason: "storage-full" };
    }
    const job = {
      id: `job-${++this.idSeq}`,
      recipeId,
      durationGameSeconds: recipe.durationGameSeconds,
      progressGameSeconds: 0
    };
    room.production.push(job);
    this.emit({ type: "production-started", roomId, job });
    return { ok: true };
  }

  /**
   * Coleta os jobs prontos da sala (§30): cada job vira +1 no inventário,
   * respeitando o cap — o que não couber fica READY (nunca destruir, §33).
   */
  collectProduction(roomId: RoomInstanceId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    const ready = room.production.filter(j => j.progressGameSeconds >= j.durationGameSeconds);
    if (ready.length === 0) return { ok: false, reason: "not-productive" };
    const collected: Partial<Record<ResourceId, number>> = {};
    let anyCollected = false;
    for (const job of ready) {
      const output = getRecipe(job.recipeId).output;
      if (this._inventory[output] >= balance.production.storageCapPerResource) continue;
      this._inventory[output] += 1;
      collected[output] = (collected[output] ?? 0) + 1;
      room.production = room.production.filter(j => j.id !== job.id);
      this.announcedJobIds.delete(job.id);
      anyCollected = true;
    }
    if (!anyCollected) return { ok: false, reason: "storage-full" };
    for (const [resourceId, amount] of Object.entries(collected)) {
      this.emit({
        type: "production-collected",
        roomId,
        resourceId: resourceId as ResourceId,
        amount
      });
    }
    this.markDirty();
    return { ok: true };
  }

  // ===========================================================================
  // v0.3 — reservas futuras e pedidos (GRD §36-40)
  // ===========================================================================

  get futureReservations(): readonly FutureReservation[] {
    return this.reservations;
  }

  /**
   * Atende o pedido do gato (§36-37): consome o recurso OU checa a mobília da
   * sala, paga bônus. Pedido já atendido/inexistente falha sem punição.
   */
  fulfillRequest(catId: string): Result {
    const cat = this.getCat(catId);
    if (!cat) return { ok: false, reason: "no-request" };
    if (!cat.request) return { ok: false, reason: "no-request" };
    if (cat.request.fulfilled) return { ok: false, reason: "request-fulfilled" };
    const template = getRequestTemplate(cat.request.templateId);

    if (template.resource) {
      if (this._inventory[template.resource] < template.resourceAmount) {
        return { ok: false, reason: "request-missing-resource" };
      }
      this._inventory[template.resource] -= template.resourceAmount;
    } else if (template.furnitureCategory) {
      const home = this.roomOfCat(catId);
      const has = home?.furniture.some(
        f => getFurnitureDefinition(f.definitionId)?.category === template.furnitureCategory
      );
      if (!has) return { ok: false, reason: "request-missing-furniture" };
    }

    cat.request.fulfilled = true;
    this.addMoney(template.bonusMoney);
    this.addReputation(template.bonusRep);
    this.emit({ type: "request-fulfilled", catId, templateId: template.id });
    return { ok: true };
  }

  /** Nível de armazenamento de um recurso (0..1) — a UI avisa perto do cap. */
  storageRatio(resource: ResourceId): number {
    return this._inventory[resource] / balance.production.storageCapPerResource;
  }

  setSpeed(speed: GameSpeed): void {
    this.clock.speed = speed;
    this.markDirty();
  }

  // ===========================================================================
  // Debug (TDD §74-76, GRD §105-106)
  // ===========================================================================

  debugAddMoney(value: number): void {
    this.addMoney(value);
  }

  debugAddReputation(value: number): void {
    this.addReputation(value);
  }

  /** Pula o relógio para o fim do dia e processa o encerramento imediatamente. */
  debugEndDay(): void {
    const days = this.clock.skipToEndOfDay();
    for (let i = 0; i < days; i++) this.processEndOfDay();
  }

  /** Salta o relógio para um instante do dia (t 0–1) — depuração de luzes/ambiência. */
  debugSetDayTime(t: number): void {
    this.clock.normalizedDayTime = clamp(t, 0, 1);
    this.markDirty();
  }

  debugSpawnGuest(): void {
    this.offers.push(generateGuestOffer(this.rng, this.usedNames, `offer-${++this.idSeq}`));
    this.emit({ type: "guest-offers-refreshed", offers: [...this.offers] });
  }

  debugSetNeed(catId: string, need: "hunger" | "energy" | "fun" | "stress", value: number): void {
    const cat = this.getCat(catId);
    if (!cat) return;
    cat[need] = clamp(value, 0, 100);
    this.markDirty();
  }

  /** v0.3 §64: adiciona recurso ao inventário (debug). */
  debugAddResource(resource: ResourceId, amount = 1): void {
    this._inventory[resource] = Math.min(
      balance.production.storageCapPerResource,
      this._inventory[resource] + amount
    );
    this.markDirty();
  }

  /** v0.3 §64: enche o inventário até o cap (debug). */
  debugFillInventory(): void {
    this._inventory.meal = balance.production.storageCapPerResource;
    this._inventory.linen = balance.production.storageCapPerResource;
    this.markDirty();
  }

  /** v0.3 §64: conclui os jobs em execução da sala (SEM coletar). */
  debugFinishProduction(roomId?: RoomInstanceId): void {
    for (const room of this.hotel.rooms) {
      if (roomId && room.id !== roomId) continue;
      for (const job of room.production) {
        job.progressGameSeconds = job.durationGameSeconds;
        if (!this.announcedJobIds.has(job.id)) {
          this.announcedJobIds.add(job.id);
          this.emit({ type: "production-ready", roomId: room.id, jobId: job.id });
        }
      }
    }
    this.markDirty();
  }

  /** v0.3 §64: expande andar de graça (debug). */
  debugExpandFloor(): void {
    const next = Math.min(balance.construction.maxFloors, this.hotel.floorsUnlocked + 1);
    if (next === this.hotel.floorsUnlocked) return;
    this.hotel.setLayoutBounds(next, this.hotel.columnsUnlocked);
    this.emit({ type: "floor-expanded", floors: next });
    this.markDirty();
  }

  /** v0.3 §64: semeia uma reserva futura (debug). */
  debugSpawnReservation(): void {
    this.reservations.push(
      generateFutureReservation(this.rng, this.usedNames, `res-${++this.idSeq}`, this.clock.day + 1)
    );
    this.markDirty();
  }

  debugUnlockAllRooms(): void {
    for (const room of this.hotel.rooms) {
      if (!room.unlocked) {
        room.unlocked = true;
        this.emit({ type: "room-unlocked", roomId: room.id });
      }
    }
    this.checkMvpCompletion();
  }

  /** Stress test (GRD §114): cria N gatos vivendo na área comum. */
  debugStressTestSpawn(nCats: number): void {
    const spawnRoomId = this.firstCommonRoomId();
    if (!spawnRoomId) return;
    for (let i = 0; i < nCats; i++) {
      const cat = createCatState({
        id: `cat-${++this.idSeq}`,
        seed: generateCatSeed(this.rng, this.usedNames),
        roomId: spawnRoomId,
        stayDays: 9999,
        basePaymentPerDay: 0,
        rng: this.rng
      });
      this.catList.push(cat);
      this.catRunner.resetDecisionTimer(cat.id);
    }
    this.markDirty();
  }

  /** Scores de ação do gato para o DebugPanel (TDD §75); não consome o rng da sim. */
  debugGetActionScores(catId: string): ScoredAction[] {
    const cat = this.getCat(catId);
    if (!cat) return [];
    return this.catRunner.actionScores(cat);
  }
}

