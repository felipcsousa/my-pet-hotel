// Tutorial — contextual e leve (GRD §73-75). Uma dica de uma linha por vez,
// com estado derivado do jogo (nada de popups encadeados).
// Dia 1: sequência simples aceitar → quarto → comida → observar → cama → checkout.
// Dia 2+: dicas quando sistemas aparecem (ex.: gato tímido → esconderijo).
//
// Regras de onboarding (auditoria UX 2026-09):
//  · dicas do dia 1 continuam ELEGÍVEIS até o done() real (o primeiro
//    checkout acontece na virada do dia 1→2 — a dica não pode morrer com o dia);
//  · o passo "observe o gato" só conclui com TOQUE DO JOGADOR (a seleção
//    automática pós-check-in é do sistema — GameApp não marca o sinal);
//  · dica não completa por ter APARECIDO (aparecer ≠ cumprir — Issue B);
//  · 2× só é ensinado DEPOIS do primeiro checkout (observar antes de acelerar);
//  · crescimento do hotel usa a REGRA CANÔNICA (roomBuildQuote) — nada de
//    proxies como "metade do dinheiro inicial" (Issue D).
//
// A SELEÇÃO de dicas é uma função pura (pickTutorialHint) — testável sem DOM;
// a classe só renderiza a dica escolhida.

import type { GameSimulation } from "../simulation/GameSimulation";
import { getFurnitureDefinition } from "../data/furniture";
import { getRoomType, roomBuildQuote } from "../data/roomTypes";
import { button, el } from "./dom";
import { money, strings } from "./strings";

/** Sinais que o GameApp alimenta (coisas que só ele observa). */
export interface TutorialSignals {
  /**
   * O jogador ABRIU o painel do gato com toque próprio. A seleção automática
   * pós-check-in NÃO marca isto (Issue A: o tutorial não pode ensinar uma
   * ação que o jogador nunca fez).
   */
  catPanelOpened: boolean;
  /** Checkouts observados desde o início do app (evento cat-checked-out). */
  checkouts: number;
}

/** Estado interno de apresentação (fora da regra de elegibilidade). */
export interface TutorialHintState {
  /** Última dica dispensada pelo botão "Entendi". */
  dismissedStepId: string | null;
  /** O jogador já usou 2× nesta sessão. */
  speed2xSeen: boolean;
}

export interface TutorialHint {
  id: string;
  text: string;
  /** Condição para a dica estar concluída (some quando true). */
  done: () => boolean;
}

/** Seleção única por prioridade: a primeira candidata ainda não concluída.
 * As dicas do dia 1 permanecem elegíveis até o done() REAL (Issue C) — o
 * checkout acontece na virada do dia, exatamente quando a dica é precisa.
 * As contextuais só entram a partir do dia 2. */
export function pickTutorialHint(
  sim: GameSimulation,
  signals: TutorialSignals,
  state: TutorialHintState
): TutorialHint | null {
  const candidates: TutorialHint[] = [...day1Hints(sim, signals)];
  if (sim.day > 1) candidates.push(...contextualHints(sim, signals, state));
  for (const hint of candidates) {
    if (!hint.done()) return hint;
  }
  return null;
}

// --- Dia 1 (GRD §74) ---------------------------------------------------------

function day1Hints(sim: GameSimulation, signals: TutorialSignals): TutorialHint[] {
  const guest = firstGuestCat(sim);
  const roomHasFood = guest ? roomHasCategory(sim, guest.homeRoomId, "food") : false;
  const roomHasBed = guest ? roomHasCategory(sim, guest.homeRoomId, "bed") : false;
  return [
    {
      id: "d1-accept",
      text: strings.tutorial.day1[0],
      done: () => sim.cats.length > 0
    },
    {
      id: "d1-food",
      text: strings.tutorial.day1[1],
      done: () => roomHasFood
    },
    {
      id: "d1-observe",
      text: strings.tutorial.day1[2],
      // Só o toque do jogador conclui (o GameApp não marca o sinal na seleção
      // automática pós-check-in — Issue A).
      done: () => signals.catPanelOpened
    },
    {
      id: "d1-bed",
      text: strings.tutorial.day1[3],
      done: () => roomHasBed
    },
    {
      id: "d1-checkout",
      text: strings.tutorial.day1[4],
      done: () => signals.checkouts >= 1
    }
  ];
}

// --- Dia 2+ (GRD §75): candidatas em ordem de prioridade --------------------------

function contextualHints(
  sim: GameSimulation,
  signals: TutorialSignals,
  state: TutorialHintState
): TutorialHint[] {
  const hints: TutorialHint[] = [];

  // Gato tímido sem esconderijo (exemplo literal do GRD §75).
  const hasShyWithoutHideout = sim.cats.some(
    c => c.personalityId === "shy" && !roomHasCategory(sim, c.homeRoomId, "hideout")
  );
  if (hasShyWithoutHideout) {
    hints.push({
      id: "shy-hideout",
      text: strings.tutorial.shyCat,
      done: () =>
        !sim.cats.some(
          c => c.personalityId === "shy" && !roomHasCategory(sim, c.homeRoomId, "hideout")
        )
    });
  }

  // Gato muito estressado.
  const stressed = sim.cats.find(c => c.stress >= 60);
  if (stressed) {
    hints.push({
      id: `stress-${stressed.id}`,
      text: strings.tutorial.stressedCat(stressed.name),
      done: () => {
        const cat = sim.getCat(stressed.id);
        return !cat || cat.stress < 40;
      }
    });
  }

  // Crescimento: a REGRA CANÔNICA diz qual é o próximo quarto e quanto custa
  // (Issue D — nada de proxy "metade do dinheiro inicial").
  const quote = roomBuildQuote(getRoomType("private-room"), sim.privateRoomCount());
  if (sim.reputationLevel() >= 2 && quote.buildable && quote.requiredReputationLevel === 2) {
    hints.push({
      id: "build-room-3",
      text: strings.tutorial.buildRoom3(money(quote.cost)),
      done: () => {
        const next = roomBuildQuote(getRoomType("private-room"), sim.privateRoomCount());
        return !next.buildable || next.requiredReputationLevel !== 2;
      }
    });
  }

  // 2× é conveniência pós-primeiro-dia (Issue E): só ensinamos velocidade
  // depois que o jogador VIU um checkout — observar antes de acelerar.
  if (signals.checkouts >= 1) {
    hints.push({
      id: "speed-2x",
      text: strings.tutorial.speed2x,
      done: () => state.speed2xSeen || state.dismissedStepId === "speed-2x"
    });
  }

  hints.push({
    id: "new-furniture",
    text: strings.tutorial.newFurniture,
    // Aparecer NÃO é cumprir (Issue B): só sai quando o jogador dispensa.
    done: () => state.dismissedStepId === "new-furniture"
  });
  hints.push({
    id: "hire-caretaker",
    text: strings.tutorial.caretaker,
    done: () => sim.caretaker.hired
  });
  return hints;
}

// --- helpers ------------------------------------------------------------------

/** O primeiro gato hospedado (alvo do tutorial do dia 1). */
function firstGuestCat(sim: GameSimulation): { homeRoomId: string } | null {
  const cat = sim.cats[0];
  if (!cat) return null;
  const home = sim.roomOfCat(cat.id);
  return home ? { homeRoomId: home.id } : null;
}

function roomHasCategory(sim: GameSimulation, roomId: string, category: "food" | "bed" | "hideout"): boolean {
  const room = sim.rooms.find(r => r.id === roomId);
  if (!room) return false;
  return room.furniture.some(f => getFurnitureDefinition(f.definitionId)?.category === category);
}

// =============================================================================
// Classe de renderização (fina — a regra vive em pickTutorialHint)
// =============================================================================

export class Tutorial {
  private readonly sim: GameSimulation;
  private readonly signals: TutorialSignals;

  private root!: HTMLElement;
  private textEl!: HTMLElement;
  private state: TutorialHintState = { dismissedStepId: null, speed2xSeen: false };

  constructor(sim: GameSimulation, signals: TutorialSignals) {
    this.sim = sim;
    this.signals = signals;
  }

  mount(container: HTMLElement): void {
    this.root = el("div", "tutorial-hint");
    this.root.setAttribute("role", "status");
    this.root.hidden = true;

    this.textEl = el("p", "tutorial-text");
    this.root.appendChild(this.textEl);

    const ok = button(strings.common.understand, "btn btn-small btn-secondary");
    ok.addEventListener("click", () => {
      this.state.dismissedStepId = this.textEl.getAttribute("data-step");
      this.root.hidden = true;
    });
    this.root.appendChild(ok);

    container.appendChild(this.root);
  }

  /** Chamado ~8×/s: renderiza a dica escolhida pela regra pura.
   * Uma dica some por UMA causa: done() virou true — ou o jogador a dispensou. */
  refresh(): void {
    // Observa o uso de 2× em qualquer tick (a dica some sozinha quando o
    // jogador descobre o controle — "done por ter feito").
    if (!this.state.speed2xSeen && this.sim.speed === 2) this.state.speed2xSeen = true;

    const hint = pickTutorialHint(this.sim, this.signals, this.state);
    if (!hint || hint.id === this.state.dismissedStepId) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    if (this.textEl.getAttribute("data-step") !== hint.id) {
      this.textEl.setAttribute("data-step", hint.id);
      this.textEl.textContent = hint.text;
    }
  }
}
