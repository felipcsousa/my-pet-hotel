// strings.ts — TODOS os textos de UI em PT-BR centralizados (GRD §122).
// Nada de strings de interface espalhadas pela lógica. Reviews ficam em
// simulation/Reviews.ts (não duplicar); labels de personalidade ficam em
// data/personalities.ts (dados, não UI).

import type { CatActionType, CommandReason, FurnitureCategory } from "../types/game";

// --- formatadores -----------------------------------------------------------

/** Formata dinheiro no padrão do jogo: "$650". */
export function money(value: number): string {
  return `$${Math.round(value)}`;
}

/** Relógio do dia: t normalizado (0–1) → "08:00"…"22:00" (estilo Kamaeru "15:11"). */
export function dayClock(t: number): string {
  const totalMinutes = 8 * 60 + Math.max(0, Math.min(1, t)) * 14 * 60;
  const h = Math.floor(totalMinutes / 60);
  const m = Math.floor(totalMinutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Estrelas de avaliação: "★★★★☆" (forma + contorno, não só cor). */
export function stars(filled: number): string {
  const clamped = Math.max(0, Math.min(5, filled));
  return "★".repeat(clamped) + "☆".repeat(5 - clamped);
}

/** Texto acessível para bolinhas de necessidade (nunca números crus — GRD §79). */
export function dotsAria(filled: number, total = 5): string {
  const scale = ["vazio", "quase vazio", "pela metade", "bom", "muito bom", "cheio"];
  const label = scale[Math.max(0, Math.min(total, filled))];
  return `${filled} de ${total} — ${label}`;
}

/** Motivo de falha → PT-BR. Sem cast: o compilador exige todas as chaves de
 * CommandReason — se a sim emitir um reason novo, o tsc aponta aqui. */
const reasons: Record<CommandReason, string> = {
  "offer-not-found": "Esta oferta não está mais disponível.",
  "not-a-private-room": "Hóspedes ficam apenas em quartos privados.",
  "room-not-found": "Sala não encontrada.",
  "room-locked": "Esta sala ainda está bloqueada.",
  "room-occupied": "Esta sala já tem um hóspede.",
  "slot-not-found": "Espaço não encontrado.",
  "unknown-furniture": "Móvel desconhecido.",
  "slot-incompatible": "Este móvel não cabe neste espaço.",
  "furniture-locked": "Este móvel ainda está bloqueado — suba de reputação.",
  "slot-occupied": "Já existe um móvel neste espaço.",
  "not-enough-money": "Dinheiro insuficiente.",
  "furniture-not-found": "Móvel não encontrado.",
  "reputation-too-low": "Reputação insuficiente para isso.",
  "already-hired": "O zelador já foi contratado.",
  "not-food": "Este móvel não é uma tigela.",
  "type-not-found": "Tipo de sala desconhecido.",
  "placement-invalid": "Não há espaço no hotel para esta sala aqui.",
  "placement-collision": "Já existe uma sala nesta área.",
  "floor-locked": "Este andar ainda está bloqueado.",
  "mvp-room-limit": "Durante o arco MVP o hotel chega a 4 quartos privativos.",
  "queue-full": "A fila de produção desta sala está cheia.",
  "storage-full": "O armazenamento deste recurso está cheio.",
  "unknown-recipe": "Receita desconhecida.",
  "not-productive": "Esta sala não produz este recurso.",
  "production-active": "A sala tem produção na fila — cole ou demola depois.",
  "floor-max": "Todos os andares já foram desbloqueados.",
  "upgrade-max": "Esta sala já está no nível máximo.",
  "no-request": "Este gato não tem pedido para atender.",
  "request-fulfilled": "O pedido deste gato já foi atendido.",
  "request-missing-resource": "Falta recurso no armazenamento para o pedido.",
  "request-missing-furniture": "O quarto do gato não tem o móvel do pedido."
};

export const strings = {
  appName: "Cat Hotel",

  // --- HUD (GRD §76, §83) ---------------------------------------------------
  hud: {
    dayLabel: (day: number): string => `Dia ${day}`,
    dayClock: (day: number, clock: string): string => `Dia ${day} · ${clock}`,
    dayProgressAria: "Progresso do dia",
    repLevel: (level: number, rep: number, next: number | null): string =>
      next === null ? `Nível ${level} · Máximo` : `Nível ${level} · ${rep}/${next}`,
    repProgressAria: "Progresso de reputação",
    repHint: "Checkouts bem avaliados e pedidos atendidos geram reputação — ela desbloqueia móveis, quartos e o zelador.",
    pause: "Pausa",
    pauseAria: "Pausar o jogo",
    speed1: "1×",
    speed1Aria: "Velocidade normal",
    speed2: "2×",
    speed2Aria: "Velocidade dupla",
    soundOn: "Som",
    soundOff: "Mudo",
    debug: "Debug",
    debugAria: "Mostrar ou esconder o painel de debug"
  },

  // --- rótulos acessíveis (aria-label) usados pelos componentes ----------------
  aria: {
    money: "Dinheiro",
    speedGroup: "Velocidade do jogo",
    mainNav: "Navegação principal",
    catPanel: "Painel do gato",
    roomPanel: "Painel da sala"
  },

  // --- navegação inferior (GRD §77) ------------------------------------------
  nav: {
    guests: "Hóspedes",
    build: "Construir",
    hotel: "Hotel"
  },

  // --- comum ------------------------------------------------------------------
  common: {
    close: "Fechar",
    understand: "Entendi",
    cancel: "Cancelar",
    back: "Voltar",
    free: "Livre",
    occupiedBy: (name: string): string => `Ocupado por ${name}`,
    loading: "Carregando…"
  },

  // --- painel do gato (GRD §78-79) ---------------------------------------------
  catPanel: {
    needsTitle: "Necessidades",
    hunger: "Fome",
    energy: "Energia",
    fun: "Diversão",
    stress: "Stress",
    stressLow: "Baixo",
    stressMedium: "Médio",
    stressHigh: "Alto",
    currentAction: "Agora",
    staying: "Estadia",
    stayDays: (days: number): string => `${days} ${days === 1 ? "dia restante" : "dias restantes"}`,
    lastDay: "Último dia de estadia",
    paymentPerDay: (value: number): string => `${money(value)}/dia`,
    room: "Quarto",
    catLeft: "Este hóspede fez o checkout."
  },

  /** Rótulos de ação atual, por fase (GRD §78: "Dorming"...). */
  actions: {
    labels: {
      idle: "Observando o ambiente",
      wander: "Passeando",
      eat: "Comendo",
      sleep: "Dormindo",
      play: "Brincando",
      hide: "Escondido",
      scratch: "Usando o arranhador",
      "visit-common-area": "Visitando a área comum"
    } as Record<CatActionType, string>,
    traveling: {
      idle: "Procurando algo para fazer",
      wander: "Indo passear",
      eat: "Indo comer",
      sleep: "Indo dormir",
      play: "Indo brincar",
      hide: "Indo se esconder",
      scratch: "Indo arranhar",
      "visit-common-area": "Indo para a área comum"
    } as Record<CatActionType, string>,
    deciding: "Pensando no que fazer"
  },

  // --- preferências de hóspede (GRD §81) ---------------------------------------
  preferences: {
    lazy: "Quartos confortáveis",
    playful: "Quartos divertidos",
    shy: "Quartos calmos",
    curious: "Lugares interessantes",
    social: "Área comum animada",
    independent: "Quartos tranquilos"
  },

  // --- painel de hóspedes (GRD §81-82) ------------------------------------------
  guests: {
    title: "Hóspedes",
    queueSubtitle: (n: number): string =>
      n === 0 ? "Nenhuma oferta no momento" : n === 1 ? "1 hóspede esperando" : `${n} hóspedes esperando`,
    offersEmpty: "Novos hóspedes chegam pela manhã. Enquanto isso, cuide do hotel!",
    personality: "Personalidade",
    stay: "Estadia",
    stayDays: (days: number): string => (days === 1 ? "1 dia" : `${days} dias`),
    prefers: "Prefere",
    payment: "Pagamento",
    paymentDetail: (perDay: number, total: number): string =>
      `${money(perDay)}/dia · total ${money(total)}`,
    accept: "Aceitar",
    reject: "Recusar",
    rejectHint: "Recusar não gera penalidade.",
    chooseRoom: "Escolha um quarto livre:",
    fitGreat: "Ótimo fit",
    fitGood: "Bom fit",
    fitOk: "Razoável",
    fitPoor: "Fit ruim",
    noFreeRooms: "Nenhum quarto privado livre. Construa um quarto no menu Construir ou aguarde o checkout.",
    checkedOutTitle: "Checkouts do dia",
    checkoutsEmpty: "Nenhum checkout ainda hoje.",
    checkinToast: (name: string, room: string): string => `${name} se hospedou no ${room}.`,
    checkoutToast: (name: string, starsText: string, reward: string): string =>
      `${name} fez checkout: ${starsText} · ${reward}`
  },

  // --- painel de sala / hotel (GRD §80) ------------------------------------------
  room: {
    occupant: "Hóspede",
    attributes: "Atributos do quarto",
    comfort: "Conforto",
    fun: "Diversão",
    calm: "Calma",
    hygiene: "Higiene",
    furniture: "Mobília",
    furnitureEmpty: "Este quarto está vazio. Use o menu Construir para mobiliar.",
    editRoom: "Editar sala",
    clean: "Limpar",
    cleanedToast: "Quarto limpo!",
    bowl: (meals: number, max: number): string => `Tigela: ${meals}/${max} refeições`,
    refill: (cost: string): string => `Reabastecer ${cost}`,
    bowlEmpty: "Tigela vazia!",
    refillToast: "Tigela reabastecida.",
    sell: (refund: string): string => `Vender ${refund}`
  },

  hotel: {
    title: "Hotel",
    roomsSection: "Salas",
    roomsSubtitle: (guests: number, total: number): string =>
      `${guests} ${guests === 1 ? "hóspede" : "hóspedes"} · ${total} ${total === 1 ? "sala" : "salas"}`,
    roomKinds: {
      private: "Quarto privado",
      common: "Área comum",
      service: "Serviço"
    },
    selectRoomHint: "Toque em uma sala para ver os detalhes.",
    lockedBadge: "Bloqueada",
    caretakerTitle: "Zelador",
    caretakerHired: "Contratado — cuida da limpeza e das tigelas automaticamente.",
    caretakerTask: {
      "refill-food": "Reabastecendo uma tigela…",
      "clean-room": "Limpando uma sala…"
    },
    caretakerIdle: "Sem tarefas no momento.",
    caretakerNotHired: "Limpa salas e reabastece tigelas automaticamente.",
    hireCaretaker: (cost: string): string => `Contratar zelador ${cost}`,
    hireRequiresLevel: "Requer reputação nível 2"
  },

  // --- construção (GRD §23, §80) ---------------------------------------------------
  build: {
    title: "Construir",
    wallet: (value: string): string => `Carteira: ${value}`,
    chooseRoom: "1. Escolha a sala",
    chooseSlot: "2. Escolha um espaço",
    chooseItem: "3. Escolha o móvel",
    slotsHint: "Dica: você também pode tocar nos espaços direto no hotel.",
    selectSlot: "Escolher",
    deselectSlot: "Cancelar",
    change: "Trocar",
    slotEmptyChip: "Vazia",
    /** "floor-c" → "Espaço C"; "wall-a" → "Parede A". */
    slotLabel: (type: string, letter: string): string =>
      type === "wall" ? `Parede ${letter}` : `Espaço ${letter}`,
    furnitureCount: (n: number): string => (n === 1 ? "móvel" : "móveis"),
    slotFree: "Vazio",
    accepts: (labels: string): string => `Aceita: ${labels}`,
    emptyCatalog: "Nenhum móvel compatível com este espaço.",
    buy: "Comprar",
    boughtToast: (item: string): string => `${item} colocado!`,
    soldToast: (refund: string): string => `Móvel vendido: +${refund}`,
    lockedLevel: (level: number): string => `Nível ${level}`,
    requiresLevel: (level: number): string => `Requer reputação nível ${level}`,
    roomLocked: "Sala bloqueada — desbloqueie no menu Hotel.",
    stats: {
      comfort: "Conforto",
      fun: "Diversão",
      calm: "Calma"
    }
  },

  categoryLabels: {
    food: "Comida",
    bed: "Cama",
    toy: "Brinquedo",
    hideout: "Esconderijo",
    scratcher: "Arranhador",
    decor: "Decoração"
  } as Record<FurnitureCategory, string>,

  // --- debug (GRD §105-106) -----------------------------------------------------------
  debug: {
    title: "Debug",
    fps: "FPS",
    clock: "Relógio",
    music: "Sonografia",
    clockValue: (day: number, t: string, speed: number): string =>
      `Dia ${day} · t=${t} · vel ${speed}`,
    satisfaction: "satisfaction",
    needsSummary: (hunger: number, energy: number, fun: number, stress: number): string =>
      `fome ${hunger} · energia ${energy} · diversão ${fun} · stress ${stress}`,
    economy: "Economia",
    saveStatus: "SAVE STATUS",
    selectedCat: "Gato selecionado",
    noCatSelected: "Nenhum gato selecionado",
    needs: "Needs (0–100)",
    room: "Sala",
    action: "Ação",
    phase: "Fase",
    target: "Alvo",
    stay: "Estadia restante",
    hygiene: "Higiene",
    actionScores: "Action scores",
    commands: "Comandos",
    addMoney: "+$500",
    addReputation: "+50 rep",
    endDay: "Terminar dia",
    toNight: "Pular p/ noite",
    toMorning: "Pular p/ manhã",
    spawnGuest: "Gerar hóspede",
    setHunger100: "Fome 100",
    setEnergy0: "Energia 0",
    setFun0: "Diversão 0",
    stressTest: "Spawn 20 gatos",
    resetSave: "Resetar save",
    resetConfirm: "Apagar o save e começar um novo jogo?"
  },

  // --- tutorial (GRD §73-75) ------------------------------------------------------------
  tutorial: {
    day1: [
      "Um hóspede quer se hospedar! Abra o menu Hóspedes e toque em Aceitar.",
      "Todo gato precisa comer: no menu Construir, escolha o quarto do hóspede e coloque uma tigela em um espaço livre.",
      "Toque no gato para acompanhar as necessidades dele — bolinhas cheias significam felicidade.",
      "Agora uma cama: no quarto do hóspede, coloque uma cama para ele dormir bem.",
      "No fim do dia o hóspede faz o checkout: fique de olho na satisfação dele até lá."
    ],
    shyCat: "Este gato é tímido. Um esconderijo no quarto dele ajuda a reduzir o stress.",
    stressedCat: (name: string): string =>
      `${name} está estressado. Esconderijos e ambientes calmos ajudam.`,
    // O custo vem da REGRA CANÔNICA (roomBuildQuote) — nunca hard-coded aqui.
    buildRoom3: (cost: string): string =>
      `Reputação nível 2! Você já pode construir o Quarto 3 (${cost}) no menu Construir.`,
    speed2x: "Já viu um dia completo? Use 2× na barra de cima para acelerar os próximos.",
    newFurniture: "Novos móveis desbloqueados no menu Construir — vale conferir!",
    caretaker: "Contrate um zelador no menu Hotel para limpar e reabastecer tigelas sozinho."
  },

  // --- tela final (GRD §12) ----------------------------------------------------------------
  end: {
    title: "Seu pequeno Cat Hotel está começando a ficar famoso.",
    subtitle: "Reputação nível 3, um hotel cheio de quartos e hóspedes adorando o lugar.",
    statGuests: "Hóspedes recebidos",
    statRating: "Avaliação média",
    statBestCat: "Gato mais satisfeito",
    statMostUsed: "Objeto mais utilizado",
    continue: "Continuar jogando",
    newGame: "Novo jogo",
    newGameConfirm: "Começar um novo jogo? O progresso atual será apagado."
  },

  // --- save -----------------------------------------------------------------------------------
  // --- v0.3 — Growing Hotel ----------------------------------------------------
  v03: {
    buildTabs: { expand: "Expandir", interior: "Interior" },
    expandBuild: "Construir sala",
    expandBuildHint: "Escolha o tipo e toque num destaque no prédio.",
    privateRoomNumber: (n: number): string => `Será o Quarto ${n} do hotel`,
    expandFloorTitle: "Ampliar hotel",
    expandFloorPostMvp: "A expansão vertical é o próximo capítulo — conclua o MVP primeiro.",
    expandFloorNext: (floor: number, cost: string): string =>
      `Desbloquear o andar ${floor} · ${cost}`,
    expandFloorMax: "Todos os andares já foram desbloqueados.",
    upgradeTitle: "Melhorar sala produtiva",
    upgradeRow: (name: string, level: number): string => `${name} · Nível ${level}`,
    upgradeSlots: (slots: number): string => `${slots} espaços na fila`,
    upgradeCost: (cost: string): string => `Melhorar · ${cost}`,
    upgradeMax: "Nível máximo",
    productiveNote: "Sala produtiva — produz recursos para o hotel.",
    build: (cost: string): string => `Construir · ${cost}`,
    requiresRep: (level: number): string => `Requer reputação nível ${level}`,
    productionTitle: "Produção",
    productionEmpty: "Nada na fila — inicie uma produção.",
    productionReady: "Pronto para coletar!",
    productionRunning: (recipe: string, pct: number): string =>
      `${recipe} — ${pct}%`,
    productionSlots: (used: number, total: number): string =>
      `Fila: ${used}/${total}`,
    startMeal: "Produzir Refeição",
    startLinen: "Produzir Lençol",
    collect: "Coletar",
    collectedToast: (amount: number, label: string): string =>
      `+${amount} ${label} coletado${amount > 1 ? "s" : ""}!`,
    readyToast: (room: string): string => `Produção pronta na ${room}!`,
    upgradedToast: (room: string, level: number): string =>
      `${room} agora é nível ${level}!`,
    floorExpandedToast: (floor: number): string =>
      `Andar ${floor} desbloqueado! Construa nele no menu Construir.`,
    roomBuiltToast: (room: string): string => `${room} construída! Toque nela para mobiliar.`,
    inventoryMeals: "Refeições",
    inventoryLinens: "Lençóis",
    reservationsTitle: "Reservas",
    reservationsEmpty: "Nenhuma reserva futura — mais hóspedes aparecem a cada dia.",
    reservationArrives: (eta: number, day: number): string =>
      eta === day + 1 ? "Chega: amanhã" : `Chega: dia ${eta}`,
    requestLabel: "Pedido",
    requestFulfilled: "✓ Atendido",
    requestAttend: "Atender",
    requestAttendingToast: (cat: string, bonus: string): string =>
      `Pedido de ${cat} atendido! +${bonus}`,
    debugFinishProduction: "Concluir produção",
    debugFillInventory: "Encher armazenamento",
    debugAddMeal: "+1 Refeição",
    debugAddLinen: "+1 Lençol",
    debugExpandFloor: "Expandir andar (grátis)",
    debugSpawnReservation: "Gerar reserva",
    debugBuildFree: "Sala grátis (cozinha)"
  },
  save: {
    incompatibleToast: "Este save é de uma versão antiga — um novo jogo foi iniciado.",
    savedDebug: "Jogo salvo.",
    status: {
      saved: "✓ Salvo",
      "storage-unavailable": "⚠ Storage indisponível",
      "quota-exceeded": "⚠ Cota excedida",
      "validation-failure": "⚠ Falha de validação do save",
      idle: "—"
    }
  },

  // --- mobile (§22: fallback de orientação) ------------------------------------------------------
  // O overlay vive no index.html (revelado só por CSS, sem JS); o GameApp usa
  // estes textos como fonte canônica. O HTML estático traz o mesmo texto como
  // fallback de primeiro paint / sem JS.
  mobile: {
    rotateTitle: "Gire o dispositivo",
    rotateHint: "O Cat Hotel rende mais na horizontal. Vire o celular e siga cuidando dos hóspedes."
  },

  // --- mensagens de erro (Result.reason → PT-BR) --------------------------------------------------
  reasons,

  defaultReason: "Não foi possível fazer isso agora."
};

/** Traduz um Result.reason para PT-BR (TDD §95-96). */
export function reasonText(reason: CommandReason | undefined): string {
  if (!reason) return strings.defaultReason;
  return strings.reasons[reason] ?? strings.defaultReason;
}
