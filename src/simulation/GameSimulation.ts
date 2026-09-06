// GameSimulation — FONTE DA VERDADE do jogo (TDD §5, §47, §95, §113).
// Nenhuma dependência de Phaser. update(dt) é chamado em steps fixos (0.2s) pelo caller.
// O FSM dos gatos vive em CatRunner; validação de save vive em SaveGame —
// esta classe orquestra: relógio → needs → ações → higiene → caretaker → fim de dia.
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
  GameSpeed,
  GuestOffer,
  MvpStats,
  ReputationLevelInfo,
  Result,
  RoomId,
  RoomState,
  SaveGameV1,
  SimulationEvent,
  SimulationListener
} from "../types/game";
import { balance } from "../data/balance";
import { getFurnitureDefinition } from "../data/furniture";
import { getPersonality } from "../data/personalities";
import {
  getRoomDefinition,
  roomDefinitions,
  roomUnlockLevelRequirement
} from "../data/rooms";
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
  createRoomState,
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
import { calculateRating, calculateRevenue, calculateReputationGain, reputationLevelFor } from "./Economy";
import { generateCatSeed, generateGuestOffer } from "./GuestGenerator";
import { dominantUnmetNeed, pickReview } from "./Reviews";
import {
  copyCatState,
  copyCaretakerState,
  copyOffer,
  copyRoomState,
  maxIdSuffix,
  validateSaveShape
} from "./SaveGame";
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
    this.hotel = new Hotel(roomDefinitions.map(createRoomState));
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
    return sim;
  }

  /**
   * Hotel inicial já vem com a cozinha equipada: 2 tigelas carregadas na Área
   * de Serviço. É a rede de segurança alimentar — um gato sem tigela no quarto
   * desce até lá para comer (o jogador nunca fica sem opção, GRD §130).
   */
  private placeStarterKitchen(): void {
    const service = this.hotel.getRoom("service-area");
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

  static fromSave(save: SaveGameV1): GameSimulation {
    const data = validateSaveShape(save);
    const sim = new GameSimulation();
    sim.clock.day = data.day;
    sim.clock.normalizedDayTime = data.normalizedDayTime;
    sim._money = data.money;
    sim._reputation = data.reputation;
    sim.hotel = new Hotel(data.rooms.map(copyRoomState));
    sim.catRunner = sim.buildCatRunner();
    sim.catList = data.cats.map(copyCatState);
    sim.offers = data.guestQueue.map(copyOffer);
    sim.caretakerState = copyCaretakerState(data.caretaker);
    sim.completedStays = data.completedStays;
    sim.receivedGuests = data.receivedGuests;
    sim.ratingSum = data.ratingSum;
    sim.ratingCount = data.ratingCount;
    sim.mostSatisfiedCat = data.mostSatisfiedCat ? { ...data.mostSatisfiedCat } : null;
    sim.furnitureUsage = { ...data.furnitureUsage };
    sim.mvpCompleted = data.mvpCompleted;
    // P0-2: semeia o contador de ids a partir do save — sem isso, ids novos
    // colidem com os existentes (reservas trocadas, checkout do gato errado).
    sim.idSeq = maxIdSuffix(data);
    for (const cat of sim.catList) {
      sim.usedNames.add(cat.name);
      sim.catRunner.resetDecisionTimer(cat.id);
    }
    for (const offer of sim.offers) sim.usedNames.add(offer.cat.name);
    return sim;
  }

  toSave(): SaveGameV1 {
    return {
      version: 1,
      day: this.clock.day,
      normalizedDayTime: this.clock.normalizedDayTime,
      money: this._money,
      reputation: this._reputation,
      rooms: this.hotel.rooms.map(copyRoomState),
      cats: this.catList.map(copyCatState),
      guestQueue: this.offers.map(copyOffer),
      caretaker: copyCaretakerState(this.caretakerState),
      completedStays: this.completedStays,
      receivedGuests: this.receivedGuests,
      ratingSum: this.ratingSum,
      ratingCount: this.ratingCount,
      mostSatisfiedCat: this.mostSatisfiedCat ? { ...this.mostSatisfiedCat } : null,
      furnitureUsage: { ...this.furnitureUsage },
      mvpCompleted: this.mvpCompleted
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
    this.updateCaretaker(sdt);
    for (let i = 0; i < daysElapsed; i++) {
      this.processEndOfDay();
    }
  }

  private updateDerivedState(cat: CatState, dt: number): void {
    const room = this.hotel.getRoom(cat.roomId);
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
      const kind = getRoomDefinition(room.id).kind;
      const inUse =
        room.occupantCatId !== null ||
        (kind !== "private" && this.catList.some(c => c.roomId === room.id));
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
      const found = this.findInstance(task.furnitureInstanceId);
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
    this.emit({ type: "day-ended", day: this.clock.day });
    this.checkMvpCompletion();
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

    // Remove o gato e libera o quarto.
    this.hotel.releaseAllForCat(cat.id);
    const room = this.hotel.rooms.find(r => r.occupantCatId === cat.id);
    if (room) room.occupantCatId = null;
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
      r => r.unlocked && getRoomDefinition(r.id).kind === "private"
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

  get cats(): CatState[] {
    return this.catList;
  }

  get rooms(): RoomState[] {
    return this.hotel.rooms;
  }

  get guestQueue(): GuestOffer[] {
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

  reputationLevel(): 1 | 2 | 3 {
    return reputationLevelFor(this._reputation);
  }

  reputationInfo(): ReputationLevelInfo {
    const level = this.reputationLevel();
    const nextLevelAt =
      level === 1 ? balance.reputationLevel2 : level === 2 ? balance.reputationLevel3 : null;
    return { level, reputation: this._reputation, nextLevelAt };
  }

  getRoom(id: RoomId): RoomState | undefined {
    return this.hotel.getRoom(id);
  }

  getCat(id: string): CatState | undefined {
    return this.catList.find(c => c.id === id);
  }

  /** Reembolso de um móvel pela definição (fração em balance.furnitureRefundRate). */
  refundFor(definitionId: string): number {
    const def = getFurnitureDefinition(definitionId);
    return Math.round((def?.price ?? 0) * balance.furnitureRefundRate);
  }

  /** Quartos privativos desbloqueados e sem ocupante (read-model para a UI). */
  freePrivateRooms(): RoomId[] {
    return this.hotel.rooms
      .filter(r => r.unlocked && r.occupantCatId === null && getRoomDefinition(r.id).kind === "private")
      .map(r => r.id);
  }

  subscribe(listener: SimulationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: SimulationEvent): void {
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

  acceptGuest(offerId: string, roomId: RoomId): Result {
    const offer = this.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, reason: "offer-not-found" };
    if (getRoomDefinition(roomId).kind !== "private") {
      return { ok: false, reason: "not-a-private-room" };
    }
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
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
      rng: this.rng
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
    return { ok: true };
  }

  /** Compra e coloca o móvel em uma única etapa (GRD §23). Devolução: removeFurniture. */
  placeFurniture(roomId: RoomId, slotId: string, furnitureId: string): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (!room.unlocked) return { ok: false, reason: "room-locked" };
    const def = getRoomDefinition(roomId);
    const slot = getSlot(def, slotId);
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
  removeFurniture(roomId: RoomId, instanceId: string): Result {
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

  unlockRoom(roomId: RoomId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    if (room.unlocked) return { ok: false, reason: "already-unlocked" };
    const def = getRoomDefinition(roomId);
    if (def.unlockedByDefault) return { ok: false, reason: "no-unlock-needed" };
    const requiredLevel = roomUnlockLevelRequirement[roomId] ?? 1;
    if (this.reputationLevel() < requiredLevel) {
      return { ok: false, reason: "reputation-too-low" };
    }
    if (this._money < def.unlockCost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-def.unlockCost);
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

  /** Recarga manual de tigela; custa balance.refillCost (o caretaker é grátis). */
  refillFood(roomId: RoomId, instanceId: string): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    const instance = room.furniture.find(f => f.id === instanceId);
    if (!instance) return { ok: false, reason: "furniture-not-found" };
    const def = getFurnitureDefinition(instance.definitionId);
    if (def?.category !== "food") return { ok: false, reason: "not-food" };
    if (this._money < balance.refillCost) return { ok: false, reason: "not-enough-money" };

    this.addMoney(-balance.refillCost);
    instance.foodCharge = balance.bowlFoodCharge;
    return { ok: true };
  }

  /** Limpeza manual, imediata e gratuita (o custo é o tempo do jogador). */
  cleanRoom(roomId: RoomId): Result {
    const room = this.hotel.getRoom(roomId);
    if (!room) return { ok: false, reason: "room-not-found" };
    room.hygiene = 100;
    return { ok: true };
  }

  setSpeed(speed: GameSpeed): void {
    this.clock.speed = speed;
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
  }

  debugSpawnGuest(): void {
    this.offers.push(generateGuestOffer(this.rng, this.usedNames, `offer-${++this.idSeq}`));
    this.emit({ type: "guest-offers-refreshed", offers: [...this.offers] });
  }

  debugSetNeed(catId: string, need: "hunger" | "energy" | "fun" | "stress", value: number): void {
    const cat = this.getCat(catId);
    if (!cat) return;
    cat[need] = clamp(value, 0, 100);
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
    for (let i = 0; i < nCats; i++) {
      const cat = createCatState({
        id: `cat-${++this.idSeq}`,
        seed: generateCatSeed(this.rng, this.usedNames),
        roomId: "common-area",
        stayDays: 9999,
        basePaymentPerDay: 0,
        rng: this.rng
      });
      this.catList.push(cat);
      this.catRunner.resetDecisionTimer(cat.id);
    }
  }

  /** Scores de ação do gato para o DebugPanel (TDD §75); não consome o rng da sim. */
  debugGetActionScores(catId: string): ScoredAction[] {
    const cat = this.getCat(catId);
    if (!cat) return [];
    return this.catRunner.actionScores(cat);
  }

  private findInstance(instanceId: string): { room: RoomState; instance: FurnitureInstance } | null {
    for (const room of this.hotel.rooms) {
      const instance = room.furniture.find(f => f.id === instanceId);
      if (instance) return { room, instance };
    }
    return null;
  }
}
