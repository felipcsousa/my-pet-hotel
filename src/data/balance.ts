// Cat Hotel — fonte única de tuning/balanceamento (GRD §64, §93; TDD §70).
// Nada destes valores pode ficar hard-coded na lógica.

export const balance = {
  // --- economia -------------------------------------------------------------
  startingMoney: 500,
  baseStayValuePerDay: 100,
  satisfactionModifier: {
    5: 1.3,
    4: 1.15,
    3: 1.0,
    2: 0.8,
    1: 0.6
  } as Record<number, number>,
  reputationGain: {
    5: 25,
    4: 15,
    3: 8,
    2: 2,
    1: 0
  } as Record<number, number>,
  reputationMax: 300,
  reputationLevel2: 100,
  reputationLevel3: 250,
  caretakerHireCost: 150,

  // --- relógio ---------------------------------------------------------------
  dayDurationSeconds: 300, // 1 dia ≈ 5 min em 1×
  simulationStep: 0.2, // 5 ticks/s

  // --- necessidades (por segundo, em unidades 0–100) -------------------------
  hungerIncreasePerSecond: 0.25,
  energyDrainPerSecond: 0.1,
  /** Dreno de diversão calibrado para que BRINCAR seja rotina, não evento raro
      (playtest Diego: playful brincava 7% do dia — uma sessão enchia a barra). */
  funDrainPerSecond: 0.18,
  playfulFunDrainMultiplier: 1.5,

  // --- stress (derivado, converge para um alvo) ------------------------------
  stressThresholds: {
    hungerAbove: 70,
    energyBelow: 30,
    funBelow: 30,
    hygieneBelow: 40
  },
  stressPenaltyMax: 30, // contribuição máxima por fonte
  stressEnvironmentMismatchPenalty: 15,
  stressConvergenceRate: 0.5, // fração da distância por segundo

  // --- satisfação ------------------------------------------------------------
  satisfactionStart: 70,
  satisfactionWeights: {
    needs: 0.5,
    stress: 0.25,
    personalityFit: 0.15,
    roomQuality: 0.1
  },
  satisfactionConvergenceRate: 0.05,

  // --- IA dos gatos ------------------------------------------------------------
  decisionIntervalSeconds: 1.5,
  decisionJitter: { min: 0.9, max: 1.1 },
  repeatActionMultiplier: 0.6,
  criticalHunger: 85,
  criticalEnergy: 15,
  /** Scores base da IA (CatDecision). */
  aiScores: {
    /** Curious: bônus ao interagir com móvel nunca usado (GRD §28.4). */
    curiosityNoveltyBonus: 15,
    wanderBase: 10,
    idleBase: 8,
    /** Visita à área comum: multiplicador de personalidade entra ao QUADRADO —
        sem isso lazy/curious/social ficavam indistinguíveis (playtest Diego:
        "lazy" visitava MAIS que o playful). */
    commonAreaBase: 14,
    commonAreaExponent: 2,
    /** Bônus condicionais por personalidade (fora do multiplier genérico):
        dão o "repertório" que torna cada gato reconhecível (GRD §128). */
    personalityBonus: {
      lazy: { idle: 7, sleep: 6 },
      curious: { wander: 8 },
      independent: { wander: 5 },
      playful: { play: 6 },
      shy: {},
      social: { visit: 5 }
    } as Record<string, Record<string, number>>,
    /** Scratcher restaura fun mas é levemente menos atrativo que um brinquedo. */
    scratchScale: 0.8
  },
  /** Durações fixas de interações sem móvel (segundos). */
  idleDurationSeconds: 2,
  /** Tempo que o gato "fica" na área comum durante uma visita. */
  visitDurationSeconds: 8,

  // --- deslocamento (distância nominal → tempo; TDD §39-40) -------------------
  travel: {
    /** Largura de referência de uma sala privada. */
    roomWidthReference: 380,
    /** Teto = walkSecondsPerRoomWidth × maxSecondsScale. */
    maxSecondsScale: 3,
    minSecondsToPoint: 0.6, // destino dentro do mesmo quarto
    minSecondsBetweenRooms: 1.2 // destino em outro quarto
    // (stairFactor removido no Foundation v0.2: a rota real já inclui a escada)
  },

  // --- normalização de qualidade/fit (soma de atributos → 0-100) ---------------
  roomQualityNormalization: 15,
  personalityFitNormalization: 8,

  // --- mobília ------------------------------------------------------------------
  /** Fração do preço devolvida ao remover um móvel. */
  furnitureRefundRate: 0.5,

  // --- higiene -----------------------------------------------------------------
  hygieneDrainPerSecondWhenInUse: 0.35,
  hygieneDrainPerSecondIdle: 0.05,

  // --- interações ----------------------------------------------------------------
  interactionDurationSeconds: { eat: 6, sleep: 20, play: 5, hide: 5, scratch: 5 },
  walkSecondsPerRoomWidth: 2.5,

  // --- comida -------------------------------------------------------------------------
  bowlFoodCharge: 3, // refeições por carga
  refillCost: 10,

  // --- hóspedes ------------------------------------------------------------------------
  guestOffersPerMorning: { min: 1, max: 3 },
  stayDaysOptions: [1, 2, 3],
  maxConcurrentGuests: 4,

  // --- caretaker -------------------------------------------------------------------------
  caretakerTaskDurationSeconds: { "refill-food": 4, "clean-room": 6 },
  caretakerFoodCriticalThreshold: 0, // carga 0 = crítico
  caretakerHygieneCriticalThreshold: 25,
  caretakerHygieneNormalThreshold: 60,

  // --- MVP -------------------------------------------------------------------------------
  mvpRequiredRooms: 4,
  mvpRequiredStays: 10,

  // --- produção (v0.3 GRD §27-33) ----------------------------------------------------------
  production: {
    /** Fila por nível da sala produtiva (§29). */
    queueSlotsByLevel: { 1: 2, 2: 3, 3: 4 },
    upgradeCostByLevel: { 2: 600, 3: 1200 },
    upgradeRepLevel: { 2: 2, 3: 3 },
    /** Soft cap por recurso (§33): bloqueia produção/coleta que excederia; nunca destrói. */
    storageCapPerResource: 10,
    /** Fração do cap a partir da qual a UI avisa. */
    storageWarnRatio: 0.8
  },

  // --- construção/expansão (v0.3 GRD §12, §15) ---------------------------------------------
  construction: {
    /** Fração do custo devolvida na demolição (§15: 50-75%). */
    demolitionRefundRate: 0.6,
    /** Custo para desbloquear o próximo andar (chave = andar atual + 1). */
    floorCost: { 2: 800, 3: 1500 },
    /** Nível de reputação exigido para o próximo andar (§12). */
    floorRepLevel: { 2: 2, 3: 3 },
    /** Teto do vertical slice (§56: 3 andares suportados). */
    maxFloors: 3
  },

  // --- reservas futuras (v0.3 GRD §38-39) ---------------------------------------------------
  reservations: {
    perMorning: { min: 1, max: 2 }
  }
} as const;
