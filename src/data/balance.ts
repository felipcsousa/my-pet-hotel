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
    5: 30,
    4: 18,
    3: 12,
    2: 3,
    1: 0
  } as Record<number, number>,
  reputationMax: 300,
  // Auditoria de economia (fase 12): com 100/250, L2 só chegava no dia ~10-11
  // e L3 não chegava — todo o conteúdo gateado (Lavanderia, Zelador, quartos
  // 3/4) nascia morto no arco de 8-12 dias. 80/180 alinham os níveis ao alvo
  // de arco para o jogador cuidadoso (math nos probes).
  reputationLevel2: 80,
  reputationLevel3: 180,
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
  // Auditoria de economia (fase 3): 15 tornava o fit sub-perceptível em
  // estrelas — quarto certo vs errado mal movia satisfação. 20 amplifica o
  // sinal do "quarto certo" sem criar softlock (penalidade segue limitada).
  stressEnvironmentMismatchPenalty: 20,
  stressConvergenceRate: 0.5, // fração da distância por segundo

  // --- satisfação ------------------------------------------------------------
  satisfactionStart: 70,
  // Auditoria de economia (fase 3): fit 15% → 25% (needs 50 → 45,
  // roomQuality 10 → 5). Com needs dominando, escolher o quarto certo para a
  // personalidade não mudava estrelas; com 25% o jogador cuidadoso termina
  // melhor que o indiferente, sem softlock (needs segue o maior peso).
  satisfactionWeights: {
    needs: 0.45,
    stress: 0.25,
    personalityFit: 0.25,
    roomQuality: 0.05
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
  // Auditoria de economia (fase 9): a 0.35/s o quarto ocupado ia de 100 a 0
  // em menos de um dia (~3 reações/dia/quarto — esteira de cliques, não
  // decisão). 0.22/s traz a reação para ~1×/dia/quarto e mantém o papel do
  // quarto sujo (stress) para quem ignora por completo.
  hygieneDrainPerSecondWhenInUse: 0.22,
  hygieneDrainPerSecondIdle: 0.05,

  // --- interações ----------------------------------------------------------------
  interactionDurationSeconds: { eat: 6, sleep: 20, play: 5, hide: 5, scratch: 5 },
  walkSecondsPerRoomWidth: 2.5,

  // --- comida -------------------------------------------------------------------------
  bowlFoodCharge: 3, // refeições por carga
  // Auditoria de economia (fase 4): a $10 a recarga, a Kitchen não se pagava
  // dentro do arco ($400 ÷ ~$9/dia ≈ 45 dias). $15 dobra o valor da Meal
  // produzida sem punir quem produz (a Meal SUBSTITUI o dinheiro).
  refillCost: 15,

  // --- hóspedes ------------------------------------------------------------------------
  guestOffersPerMorning: { min: 1, max: 3 },
  stayDaysOptions: [1, 2, 3],
  // NOTA: não existe cap global de hóspedes. A capacidade do hotel EMERGE dos
  // quartos privativos construídos e livres (1 quarto = 1 gato). Stress
  // tests/debug spawning vivem fora desse fluxo (GameSimulation.debug*).

  // --- precificação de ofertas (GuestGenerator) ------------------------------------------
  // Pagamento/dia = baseStayValuePerDay × stayFactor(estadia) + prêmio da
  // personalidade. Tudo legível no card: duração, perfil do gato e o bônus do
  // pedido aparecem separados — o preço é DERIVADO de sinais, não sorteio.
  offerPricing: {
    /** Estadias maiores pagam um prêmio pequeno por dia (mais receita, mais
        dias para manter satisfeito — GRD §37). */
    stayFactor: { 1: 0.95, 2: 1.0, 3: 1.05 } as Record<number, number>,
    /** Prêmio/dia por personalidade = dificuldade de satisfazer (quarto certo,
        mobília certa). Shy/independent exigem calm; playful exige diversão. */
    personalityPremium: {
      lazy: 5,
      playful: 15,
      shy: 20,
      curious: 10,
      social: 0,
      independent: 15
    } as Record<string, number>,
    /** Preços caem em degraus de $5 (legibilidade de "card de contrato"). */
    roundTo: 5
  },

  // --- escolha da área comum (simulation/CommonRoomChoice.ts) -----------------
  commonRoomChoice: {
    /** Penalidade de lotação em sala 100% cheia com sensibilidade 1 (0–100). */
    crowdPenaltyScale: 40
  },

  // --- progressão de quartos privativos -------------------------------------------------
  // Regra canônica consultada por sim E UI (data/roomTypes.ts:
  // privateRoomBuildRequirement). O hotel começa com 2 quartos; o 3º e o 4º
  // são CONSTRUÍDOS, e o preço/requisito dependem de quantos já existem.
  privateRoomProgression: {
    /** Teto do arco MVP: 4 quartos privativos no total. */
    maxDuringMvp: 4,
    /** Requisito para construir o PRÓXIMO quarto, chaveado por quantos já
        existem. Chaves 0/1 caem na regra do 3º quarto (demolição pode levar
        o hotel abaixo de 2). */
    requirementsByCount: {
      2: { reputationLevel: 2, cost: 450 },
      3: { reputationLevel: 3, cost: 900 }
    } as Record<number, { reputationLevel: number; cost: number }>
  },

  // --- caretaker -------------------------------------------------------------------------
  caretakerTaskDurationSeconds: { "refill-food": 4, "clean-room": 6 },
  caretakerFoodCriticalThreshold: 0, // carga 0 = crítico
  caretakerHygieneCriticalThreshold: 25,
  caretakerHygieneNormalThreshold: 60,

  // --- MVP -------------------------------------------------------------------------------
  mvpRequiredRooms: 4,
  mvpRequiredStays: 10,

  // --- produção (v0.3) ----------------------------------------------------------
  production: {
    /** Fila por nível da sala produtiva. */
    queueSlotsByLevel: { 1: 2, 2: 3, 3: 4 },
    upgradeCostByLevel: { 2: 600, 3: 1200 },
    upgradeRepLevel: { 2: 2, 3: 3 },
    /** Soft cap por recurso: bloqueia produção/coleta que excederia; nunca destrói. */
    storageCapPerResource: 10,
    /** Fração do cap a partir da qual a UI avisa. */
    storageWarnRatio: 0.8
  },

  // --- construção/expansão (v0.3) ------------------------------------------
  construction: {
    /** Fração do custo devolvida na demolição. */
    demolitionRefundRate: 0.6,
    /** Custo para desbloquear o próximo andar (chave = andar atual + 1).
        PÓS-MVP: a UI só oferece expansão vertical após a conclusão do MVP
        (GameSimulation.mvpCompleted) — durante o arco 2→4 quartos o hotel
        fica nos 2 andares iniciais. */
    floorCost: { 2: 800, 3: 1500 },
    /** Nível de reputação exigido para o próximo andar. */
    floorRepLevel: { 2: 2, 3: 3 },
    /** Teto do vertical slice (3 andares suportados). */
    maxFloors: 3
  },

  // --- reservas futuras (v0.3) ---------------------------------------------------
  reservations: {
    perMorning: { min: 1, max: 2 }
  }
} as const;
