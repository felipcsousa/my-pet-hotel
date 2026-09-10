// GameApp — fachada do jogo (TDD §47): cria a GameSimulation (de save ou nova),
// monta toda a UI DOM, integra a cena Phaser via import dinâmico de
// src/game/createGame.ts (handle tipado GameViewHandle), faz o wiring de
// eventos → UI, autosave (GRD §102), tick de UI (~8×/s, NUNCA 60fps), áudio
// e atalhos de teclado.
//
// Uso pretendido (src/main.ts):
//   const app = new GameApp();
//   app.start();            // monta tudo
//   app.stop();             // teardown (HMR)
//
// Contrato com a cena (src/game/createGame.ts):
//   createGame(container, ctx) → GameViewHandle. ctx: { simulation,
//   onCatSelected?, onRoomSelected?, onSlotClicked?, onSceneReady? }.
//   A CENA DIRIGE A SIMULAÇÃO (passo fixo de balance.simulationStep); enquanto
//   a view não anexa, o GameApp dirige via setInterval — nunca os dois ao
//   mesmo tempo (o timer é cancelado no instante em que o handle resolve).

import { GameSimulation } from "../simulation/GameSimulation";
import type { GameViewHandle, RoomInstanceId, SimulationListener } from "../types/game";
import { audio } from "../audio/AudioService";
import { balance } from "../data/balance";
import { LocalStorageSaveRepository, type SaveWriteStatus } from "../save/LocalStorageSaveRepository";
import { parseSavePayload } from "../simulation/save/parseSave";
import { requestBonusSummary } from "../data/requests";
import { el, toast, type TabId, type UiHooks } from "../ui/dom";
import { reasonText, strings } from "../ui/strings";
import { HUD } from "../ui/HUD";
import { BottomNav } from "../ui/BottomNav";
import { CatPanel } from "../ui/CatPanel";
import { GuestPanel } from "../ui/GuestPanel";
import { BuildPanel } from "../ui/BuildPanel";
import { HotelTab, RoomPanel } from "../ui/RoomPanel";
import { DebugPanel } from "../ui/DebugPanel";
import { Tutorial, type TutorialSignals } from "../ui/Tutorial";
import { EndScreen } from "../ui/EndScreen";

// --- timing ------------------------------------------------------------------

const UI_TICK_MS = 125; // ~8×/s (HUD/painéis)
/** Janela mínima entre persistências no tick de UI (debounce §16, 250–500ms). */
const PERSIST_DEBOUNCE_MS = 300;

/**
 * GATE EXPLÍCITO das ferramentas de debug: só existem em build de
 * desenvolvimento E com ?debug=1 na URL. O jogador normal nunca vê o botão
 * de cheats no HUD, a tecla D nem o painel — as ferramentas continuam
 * disponíveis para quem desenvolve: `npm run dev` + `?debug=1`.
 */
function debugToolsEnabled(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).has("debug");
}

/** Estado do autosave exibido no DebugPanel (§17). */
export type SaveStatus = "saved" | "storage-unavailable" | "quota-exceeded" | "validation-failure" | "idle";

export class GameApp {
  private sim: GameSimulation | null = null;
  private view: GameViewHandle | null = null;

  private hooks!: UiHooks;
  private hud!: HUD;
  private bottomNav!: BottomNav;
  private catPanel!: CatPanel;
  private guestPanel!: GuestPanel;
  private buildPanel!: BuildPanel;
  private roomPanel!: RoomPanel;
  private hotelTab!: HotelTab;
  /** Só existe sob o gate de debug (debugToolsEnabled); null no jogo normal. */
  private debugPanel: DebugPanel | null = null;
  private debugEnabled = false;
  private tutorial!: Tutorial;
  private endScreen!: EndScreen;
  private signals: TutorialSignals = { catPanelOpened: false, checkouts: 0 };

  private activeTab: TabId | null = null;
  private selectedCatId: string | null = null;
  private lastNonZeroSpeed: 1 | 2 = 1;
  private modalLayer: HTMLElement | null = null;

  private fps = 0;
  private stopped = false;
  /** §65: telemetria mínima de playtest (console/export via getTelemetry). */
  private telemetry = {
    roomsBuilt: 0,
    roomsDemolished: 0,
    productionStarted: 0,
    productionCollected: 0,
    requestsFulfilled: 0
  };
  private unsubscribe: (() => void) | null = null;
  private repository = new LocalStorageSaveRepository();
  private saveStatus: SaveStatus = "idle";
  private lastPersistAt = 0;
  private lastPersistedVersion = -1;
  private simTimer: number | null = null;
  private uiTimer: number | null = null;
  private rafHandle: number | null = null;
  /** Aborta todos os listeners de window/document registrados no start(). */
  private ac = new AbortController();

  // ===========================================================================
  // Ciclo de vida
  // ===========================================================================

  async start(): Promise<void> {
    this.stopped = false;
    this.ac = new AbortController();

    // 1. Simulação: carrega o save atual (v4) ou inicia novo jogo. Quebra
    // controlada: saves de versões anteriores NÃO migram — parse falha, o
    // payload original fica intacto no storage e o aviso aparece como toast.
    const loaded = this.repository.loadRaw();
    let sim: GameSimulation;
    const rawSource = loaded.raw;
    if (rawSource !== null) {
      const parsed = parseSavePayload(rawSource);
      if ("save" in parsed) {
        sim = GameSimulation.fromSave(parsed.save);
      } else {
        console.warn("[GameApp] save incompatível/corrompido:", parsed.error);
        this.saveStatus = "validation-failure";
        sim = GameSimulation.newGame();
        toast(strings.save.incompatibleToast, "error");
      }
    } else {
      sim = GameSimulation.newGame();
    }
    this.sim = sim;
    this.debugEnabled = debugToolsEnabled();

    // 2. Hooks compartilhados com os painéis.
    this.hooks = {
      showTab: tab => this.setActiveTab(tab),
      closeTab: tab => {
        // Um modal só fecha o app se ele ainda for a aba ativa: o onClose de
        // uma animação de fechamento não pode derrubar o modal que abriu depois.
        if (this.activeTab === tab) this.setActiveTab(null);
      },
      selectCat: catId => this.selectCat(catId, { fromPlayer: true }),
      selectRoom: roomId => this.selectRoom(roomId),
      setBuildRoom: roomId => this.sendBuildRoom(roomId),
      openBuildFor: roomId => {
        this.setActiveTab("build");
        this.buildPanel.selectRoom(roomId);
      },
      startPlacement: typeId => {
        // §49: mundo primeiro — fecha o modal para o jogador ver o prédio.
        this.setActiveTab(null);
        this.view?.setPlacementMode(typeId);
      },
      toast: (message, kind) => toast(message, kind)
    };

    // 3. UI DOM (index.html já tem #game-shell > #hud/#game-container/#side-panel/#bottom-nav).
    this.mountUI();

    // 4. Eventos da simulação → UI (toasts, sfx, autosave).
    this.wireSimulationEvents();

    // 5. Loops: passo fixo da simulação (fallback) + tick de UI + FPS.
    this.startLoops();

    // 6. Áudio/teclado.
    this.wireGlobalInput();

    // 7. Cena Phaser: importa a view e vira o handle tipado em atributo.
    await this.attachGameView();

    // 8. Exposição para depuração no console.
    (window as unknown as { catHotelApp?: GameApp }).catHotelApp = this;
  }

  // ===========================================================================
  // Montagem da UI
  // ===========================================================================

  private mountUI(): void {
    const sim = this.sim as GameSimulation;

    const hudRoot = document.getElementById("hud");
    const gameContainer = document.getElementById("game-container");
    const bottomNav = document.getElementById("bottom-nav");
    const shell = document.getElementById("game-shell");
    if (!hudRoot || !gameContainer || !bottomNav || !shell) {
      throw new Error("index.html não possui o shell #game-shell esperado");
    }

    this.hud = new HUD(sim, this.debugEnabled ? () => this.debugPanel?.toggle() : null);
    this.hud.mount(hudRoot);

    // Camada flutuante sobre o canvas (CatPanel / RoomPanel / Debug).
    const floating = el("div", "floating-layer");
    gameContainer.appendChild(floating);

    // Camada de modais (Hóspedes / Construir / Hotel): overlays sobre o diorama —
    // o canvas Phaser NUNCA é redimensionado ao navegar entre menus.
    this.modalLayer = el("div", "modal-layer");
    shell.appendChild(this.modalLayer);

    // Modais principais.
    this.guestPanel = new GuestPanel(sim, this.hooks);
    this.guestPanel.mount(this.modalLayer);
    this.buildPanel = new BuildPanel(sim, this.hooks);
    this.buildPanel.mount(this.modalLayer);
    this.hotelTab = new HotelTab(sim, this.hooks);
    this.hotelTab.mount(this.modalLayer);

    // Cartões flutuantes + tutorial + tela final. O DebugPanel só é montado
    // sob o gate explícito (DEV + ?debug=1) — o jogador normal não tem cheats.
    this.catPanel = new CatPanel(sim, this.hooks);
    this.catPanel.mount(floating);
    this.roomPanel = new RoomPanel(sim, this.hooks);
    this.roomPanel.mount(floating);

    if (this.debugEnabled) {
      this.debugPanel = new DebugPanel(sim, {
        autoShow: true,
        getFps: () => this.fps,
        getSaveStatus: () => this.getSaveStatus()
      });
      this.debugPanel.mount(floating);
    }

    const hintLayer = el("div", "hint-layer");
    shell.appendChild(hintLayer);
    this.tutorial = new Tutorial(sim, this.signals);
    this.tutorial.mount(hintLayer);

    this.endScreen = new EndScreen();
    this.endScreen.mount(shell);

    // §22: o overlay de orientação vive no index.html e é revelado só por CSS
    // (retrato estreito, nenhum JS). Aqui apenas sincronizamos os textos com
    // strings.ts — o HTML estático é o fallback de primeiro paint / sem JS.
    const rotateOverlay = document.getElementById("rotate-overlay");
    const rotateTitle = rotateOverlay?.querySelector<HTMLElement>(".rotate-title");
    const rotateHint = rotateOverlay?.querySelector<HTMLElement>(".rotate-hint");
    if (rotateTitle) rotateTitle.textContent = strings.mobile.rotateTitle;
    if (rotateHint) rotateHint.textContent = strings.mobile.rotateHint;

    this.bottomNav = new BottomNav(tab => {
      audio.playSfx("ui-click");
      this.setActiveTab(this.activeTab === tab ? null : tab);
    });
    this.bottomNav.mount(bottomNav);
  }

  // ===========================================================================
  // Seleção e abas
  // ===========================================================================

  private setActiveTab(tab: TabId | null): void {
    this.activeTab = tab;
    this.bottomNav.setActive(tab);
    this.guestPanel.setVisible(tab === "guests");
    this.buildPanel.setVisible(tab === "build");
    this.hotelTab.setVisible(tab === "hotel");
  }

  /** Abre/fecha um modal via código (console, debug e testes de UI). */
  openTab(tab: TabId | null): void {
    this.setActiveTab(tab);
  }

  /**
   * Seleção de gato. `fromPlayer` distingue TOQUE DO JOGADOR de seleção do
   * sistema (check-in automático): só toque real marca o sinal do tutorial
   * (Issue A — o tutorial não pode ensinar ação que o jogador não fez).
   */
  private selectCat(catId: string | null, options?: { fromPlayer?: boolean }): void {
    this.selectedCatId = catId;
    this.catPanel.setSelectedCatId(catId);
    this.debugPanel?.setSelectedCatId(catId);
    if (catId) {
      audio.playSfx("meow"); // o gato responde ao toque — sonografia de carinho
      if (options?.fromPlayer) {
        this.signals.catPanelOpened = true;
      }
      this.roomPanel.setSelectedRoomId(null);
    }
    this.catPanel.refresh();
  }

  private selectRoom(roomId: RoomInstanceId | null): void {
    this.roomPanel.setSelectedRoomId(roomId);
    if (roomId) {
      // O painel da sala é um cartão flutuante sobre o canvas: fecha o modal
      // ativo para que ele fique visível (fluxo "ver detalhes" vindo do Hotel).
      if (this.activeTab !== null) this.setActiveTab(null);
      this.selectedCatId = null;
      this.catPanel.setSelectedCatId(null);
      this.debugPanel?.setSelectedCatId(null);
    }
    this.roomPanel.refresh();
  }

  // ===========================================================================
  // Ponte UI → cena (GameViewHandle tipado — sem duck typing nem probing)
  // ===========================================================================

  /** Sala entrou/saiu do modo construção: cena seleciona a sala e mostra os slots. */
  private sendBuildRoom(roomId: RoomInstanceId | null): void {
    this.view?.setSelectedRoom(roomId);
    this.view?.setBuildMode(roomId !== null);
  }

  // ===========================================================================
  // Eventos da simulação (UI reage; estado só muda via comandos — TDD §95-96)
  // ===========================================================================

  private wireSimulationEvents(): void {
    const sim = this.sim as GameSimulation;
    const listener: SimulationListener = event => {
      switch (event.type) {
        case "cat-checked-in": {
          audio.playSfx("checkin");
          // Check-in confirmado: fecha o modal de Hóspedes para revelar o MUNDO
          // (world-first: o jogador vê o gato chegar no dollhouse — o cartão
          // dele abre com o TOQUE do jogador, que é o próximo passo do
          // tutorial; abrir por aqui cobria o gato e ensinava nada).
          if (this.activeTab === "guests") this.setActiveTab(null);
          const cat = sim.getCat(event.catId);
          if (cat) {
            const room = sim.rooms.find(r => r.occupantCatId === cat.id);
            toast(
              strings.guests.checkinToast(
                cat.name,
                room ? sim.roomName(room.id) : ""
              ),
              "success"
            );
          }
          break;
        }
        case "cat-checked-out": {
          audio.playSfx("checkout");
          this.signals.checkouts += 1;
          toast(
            strings.guests.checkoutToast(
              event.result.catName,
              "★".repeat(event.result.stars),
              `+$${event.result.revenue} · +${event.result.reputationGain} rep`
            ),
            "success"
          );
          if (this.selectedCatId && !sim.getCat(this.selectedCatId)) this.selectCat(null);
          this.persist();
          break;
        }
        case "day-ended": {
          this.persist();
          break;
        }
        case "guest-offers-refreshed":
        case "money-changed":
        case "reputation-changed": {
          break; // painéis/HUD leem o estado no tick de UI
        }
        case "furniture-placed": {
          this.persist();
          break;
        }
        case "mvp-completed": {
          this.endScreen.show(event.stats);
          this.persist();
          break;
        }
        // --- v0.3: produção, expansão e pedidos ---
        case "production-started": {
          this.telemetry.productionStarted += 1;
          this.persist();
          break;
        }
        case "production-ready": {
          const readyRoom = sim.getRoom(event.roomId);
          toast(strings.v03.readyToast(readyRoom ? sim.roomName(event.roomId) : ""), "info");
          this.persist();
          break;
        }
        case "production-collected": {
          this.telemetry.productionCollected += event.amount;
          const label = event.resourceId === "meal" ? strings.v03.inventoryMeals : strings.v03.inventoryLinens;
          toast(strings.v03.collectedToast(event.amount, label), "success");
          this.persist();
          break;
        }
        case "room-upgraded": {
          toast(strings.v03.upgradedToast(sim.roomName(event.roomId), event.level), "success");
          this.persist();
          break;
        }
        case "floor-expanded": {
          audio.playSfx("purchase");
          toast(strings.v03.floorExpandedToast(event.floors), "success");
          this.persist();
          break;
        }
        case "request-fulfilled": {
          this.telemetry.requestsFulfilled += 1;
          const cat = sim.getCat(event.catId);
          // Bônus vem do TEMPLATE canônico — nunca de tabela duplicada na UI.
          const bonus = requestBonusSummary(event.templateId);
          toast(strings.v03.requestAttendingToast(cat?.name ?? "", bonus), "success");
          this.persist();
          break;
        }
        case "room-built": {
          this.telemetry.roomsBuilt += 1;
          // Construção merece resposta IMEDIATA e compacta (build world-first:
          // sem popup grande — toast curto + sfx, o jogador já está olhando o
          // prédio onde a sala acabou de nascer).
          audio.playSfx("purchase");
          toast(strings.v03.roomBuiltToast(sim.roomName(event.roomId)), "success");
          this.persist();
          break;
        }
        case "room-demolished": {
          this.telemetry.roomsDemolished += 1;
          this.persist();
          break;
        }
      }
    };
    this.unsubscribe = sim.subscribe(listener);
  }

  // ===========================================================================
  // Loops
  // ===========================================================================

  private startLoops(): void {
    // Passo fixo da simulação (TDD §6). Fallback: só roda enquanto a view
    // Phaser não anexou — no instante em que o handle resolve, este timer é
    // cancelado e a cena vira a ÚNICA dona do tick (nunca os dois ao mesmo tempo).
    this.simTimer = window.setInterval(() => {
      this.sim?.update(balance.simulationStep);
    }, balance.simulationStep * 1000);

    // Tick de UI: ~8×/s — NUNCA a 60fps (TDD §94).
    this.uiTimer = window.setInterval(() => this.tickUI(), UI_TICK_MS);

    // Contador de FPS (apenas exibição no DebugPanel).
    let frames = 0;
    let windowStart = performance.now();
    const loop = (now: number): void => {
      if (this.stopped) return;
      frames += 1;
      if (now - windowStart >= 1000) {
        this.fps = frames;
        frames = 0;
        windowStart = now;
      }
      this.rafHandle = window.requestAnimationFrame(loop);
    };
    this.rafHandle = window.requestAnimationFrame(loop);
  }

  private tickUI(): void {
    if (!this.sim) return;
    audio.setNightAmbience(this.sim.normalizedDayTime >= 0.7); // pássaros × grilos
    this.persistIfDue();
    // §24 — política de atualização de UI: só painéis VISÍVEIS fazem refresh
    // (painel invisível não faz trabalho de render). Quem (re)fica visível é
    // desenhado na hora pela mudança de visibilidade — setVisible(true),
    // selectCat e selectRoom chamam refresh imediatamente. Dentro de cada
    // painel, uma assinatura de valores (dirty key) evita writes repetidos:
    // quando nada na tela mudou, o tick de 125ms custa comparações de string.
    this.hud.refresh(); // sempre visível — a assinatura filtra os writes
    if (this.catPanel.isVisible()) this.catPanel.refresh();
    if (this.roomPanel.isVisible()) this.roomPanel.refresh();
    if (this.guestPanel.isVisible()) this.guestPanel.refresh();
    if (this.buildPanel.isVisible()) this.buildPanel.refresh();
    if (this.hotelTab.isVisible()) this.hotelTab.refresh();
    this.tutorial.refresh(); // barato: só troca texto quando a dica muda
    if (this.debugPanel?.isVisible()) this.debugPanel.refresh();
  }

  // ===========================================================================
  // Input global (GRD §123-125: mute, teclado como convenção, sem hover obrigatório)
  // ===========================================================================

  private wireGlobalInput(): void {
    // Todos os listeners penduram no AbortController do app: stop() aborta o
    // sinal e remove tudo de uma vez (sem leaks de HMR).
    const signal = this.ac.signal;

    // Política de autoplay: destravar o áudio no primeiro gesto.
    document.addEventListener(
      "pointerdown",
      () => audio.unlock(),
      { once: true, capture: true, signal }
    );

    window.addEventListener(
      "keydown",
      e => {
        const target = e.target as HTMLElement | null;
        // Só campos de texto bloqueiam atalhos — foco em botões (ex.: dentro de
        // um modal) continua permitindo Esc/D/Space (GRD §123).
        const editable =
          !!target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable);
        if (editable) return;

        if (e.code === "KeyD") {
          if (this.debugEnabled) this.debugPanel?.toggle();
        } else if (e.code === "Space") {
          e.preventDefault();
          const sim = this.sim;
          if (!sim) return;
          if (sim.speed === 0) {
            sim.setSpeed(this.lastNonZeroSpeed);
          } else {
            this.lastNonZeroSpeed = sim.speed;
            sim.setSpeed(0);
          }
          this.hud.refresh();
        } else if (e.code === "Escape") {
          // Esc primeiro CANCELA o modo placement (ghost no mundo) — sair do
          // modo é tão importante quanto entrar (auditoria UX, build flow).
          this.view?.setPlacementMode(null);
          // Depois fecha o modal ativo; sem modal, limpa a seleção.
          if (this.activeTab !== null) {
            this.setActiveTab(null);
            return;
          }
          this.selectCat(null);
          this.selectRoom(null);
        }
      },
      { signal }
    );

    // Rede de segurança de autosave ao trocar de aba/minimizar.
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") this.persist();
      },
      { signal }
    );
  }

  // ===========================================================================
  // Persistência (GRD §102 + Foundation §16-17): debounce por stateVersion no
  // tick de UI + persistência IMEDIATA em checkout, fim de dia, desbloqueio,
  // construção/demolição, mvp, visibilitychange e stop().
  // ===========================================================================

  /** Persiste se o estado mudou desde a última gravação e a janela deixou. */
  private persistIfDue(): void {
    if (!this.sim) return;
    const version = this.sim.stateVersion;
    if (version === this.lastPersistedVersion) return;
    const now = performance.now();
    if (now - this.lastPersistAt < PERSIST_DEBOUNCE_MS) return;
    this.persist();
  }

  private persist(): void {
    if (!this.sim) return;
    this.lastPersistAt = performance.now();
    this.lastPersistedVersion = this.sim.stateVersion;
    const status: SaveWriteStatus = this.repository.saveRaw(JSON.stringify(this.sim.toSave()));
    // Falha de validação só é "curada" por uma gravação bem-sucedida.
    if (this.saveStatus === "validation-failure" && status !== "saved") return;
    this.saveStatus = status;
  }

  /** Status do autosave (DebugPanel §17). */
  getSaveStatus(): SaveStatus {
    return this.saveStatus;
  }

  // ===========================================================================
  // Integração com a cena Phaser (src/game/createGame.ts → GameViewHandle)
  // ===========================================================================

  private async attachGameView(): Promise<void> {
    const gameContainer = document.getElementById("game-container");
    if (!gameContainer) return;

    try {
      const { createGame } = await import("../game/createGame");
      const sim = this.sim as GameSimulation;
      this.view = createGame(gameContainer, {
        simulation: sim,
        onCatSelected: catId => this.selectCat(catId, { fromPlayer: true }),
        onRoomSelected: roomId => this.selectRoom(roomId),
        onSlotClicked: (roomId, slotId) => {
          this.setActiveTab("build");
          this.buildPanel.selectSlot(roomId, slotId);
        },
        // : confirmou o ghost → constrói (o Result vira toast via evento
        // room-built ou reason; falhas de validação já foram filtradas no ghost).
        onBuildPlaced: (typeId, floor, column) => {
          if (!this.sim) return;
          const result = this.sim.buildRoom(typeId, floor, column);
          if (!result.ok) {
            toast(reasonText(result.reason), "error");
          }
        },
        onToast: (message, kind) => toast(message, kind),
        onSceneReady: () => {
          // Cena pronta: reaplica o modo build caso a aba Construir já esteja aberta.
          if (this.activeTab === "build") {
            this.sendBuildRoom(this.buildPanel.currentRoomId);
          }
        }
      });

      // A view anexou: ela passa a ser a única dona do tick da simulação.
      if (this.simTimer !== null) {
        window.clearInterval(this.simTimer);
        this.simTimer = null;
      }
    } catch (error) {
      console.warn("[GameApp] falha ao iniciar a cena Phaser — seguindo sem ela.", error);
    }
  }

  // ===========================================================================
  // Teardown (HMR via src/main.ts) e utilidades de debug
  // ===========================================================================

  /** Encerra o app: para loops, salva, destrói a cena e limpa o DOM montado. */
  stop(): void {
    this.stopped = true;
    this.ac.abort(); // remove TODOS os listeners de window/document de uma vez
    audio.stopMusic();
    if (this.simTimer !== null) {
      window.clearInterval(this.simTimer);
      this.simTimer = null;
    }
    if (this.uiTimer !== null) {
      window.clearInterval(this.uiTimer);
      this.uiTimer = null;
    }
    if (this.rafHandle !== null) {
      window.cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.unsubscribe?.();
    this.unsubscribe = null;
    console.info("[GameApp] telemetria de playtest:", this.telemetry);
    this.persist();
    try {
      this.view?.destroy(true);
    } catch (error) {
      console.warn("[GameApp] erro ao destruir a view", error);
    }
    // App parado fica inert: nenhuma referência pendente a view/simulação.
    this.view = null;
    this.sim = null;
    this.modalLayer = null;
    for (const id of ["hud", "bottom-nav"]) {
      document.getElementById(id)?.replaceChildren();
    }
    for (const selector of [".floating-layer", ".hint-layer", ".modal-layer", ".end-screen-overlay"]) {
      for (const node of document.querySelectorAll(selector)) node.remove();
    }
  }

  /** Velocidade atual (útil para debug via console: catHotelApp.getSpeed()). */
  getSpeed(): number {
    return this.sim?.speed ?? 0;
  }

  /** §65: dados de playtest (console: catHotelApp.getTelemetry()). */
  getTelemetry(): Record<string, number> {
    return { ...this.telemetry };
  }

  /** Define a velocidade (0 = pausa) via código/console. */
  setSpeed(speed: 0 | 1 | 2): void {
    this.sim?.setSpeed(speed);
    this.hud?.refresh();
  }
}
