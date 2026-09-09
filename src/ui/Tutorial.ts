// Tutorial — contextual e leve (GRD §73-75). Uma dica de uma linha por vez,
// com estado derivado do jogo (nada de popups encadeados).
// Dia 1: sequência simples aceitar → quarto → comida → observar → cama → checkout.
// Dia 2+: dicas quando sistemas aparecem (ex.: gato tímido → esconderijo).

import type { GameSimulation } from "../simulation/GameSimulation";
import { getFurnitureDefinition } from "../data/furniture";
import { balance } from "../data/balance";
import { button, el } from "./dom";
import { strings } from "./strings";

/** Sinais que o GameApp alimenta (coisas que só ele observa). */
export interface TutorialSignals {
  /** O jogador abriu o painel do gato ao menos uma vez. */
  catPanelOpened: boolean;
  /** Checkouts observados desde o início do app (evento cat-checked-out). */
  checkouts: number;
}

interface Hint {
  id: string;
  text: string;
  /** Condição para a dica estar concluída (some quando true). */
  done: () => boolean;
}

export class Tutorial {
  private readonly sim: GameSimulation;
  private readonly signals: TutorialSignals;

  private root!: HTMLElement;
  private textEl!: HTMLElement;
  private dismissedStepId: string | null = null;
  /** Dicas únicas (dia 2+) que já foram mostradas nesta sessão. */
  private shownOnce = new Set<string>();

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
      this.dismissedStepId = this.textEl.getAttribute("data-step");
      this.root.hidden = true;
    });
    this.root.appendChild(ok);

    container.appendChild(this.root);
  }

  /** Chamado ~8×/s: escolhe no máximo uma dica coerente com o estado atual.
   * Uma dica some por UMA causa: done() virou true — ou o jogador a dispensou. */
  refresh(): void {
    const hint = this.currentHint();
    if (!hint || hint.id === this.dismissedStepId) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    if (this.textEl.getAttribute("data-step") !== hint.id) {
      this.textEl.setAttribute("data-step", hint.id);
      this.textEl.textContent = hint.text;
      this.shownOnce.add(hint.id);
    }
  }

  /** Seleção única por prioridade: a primeira candidata ainda não concluída. */
  private currentHint(): Hint | null {
    const candidates = this.sim.day <= 1 ? this.day1Hints() : this.contextualHints();
    for (const hint of candidates) {
      if (!hint.done()) return hint;
    }
    return null;
  }

  // --- Dia 1 (GRD §74) ---------------------------------------------------------

  private day1Hints(): Hint[] {
    const guest = this.firstGuestCat();
    const roomHasFood = guest ? this.roomHasCategory(guest.homeRoomId, "food") : false;
    const roomHasBed = guest ? this.roomHasCategory(guest.homeRoomId, "bed") : false;
    return [
      {
        id: "d1-accept",
        text: strings.tutorial.day1[0],
        done: () => this.sim.cats.length > 0
      },
      {
        id: "d1-food",
        text: strings.tutorial.day1[1],
        done: () => roomHasFood
      },
      {
        id: "d1-observe",
        text: strings.tutorial.day1[2],
        done: () => this.signals.catPanelOpened
      },
      {
        id: "d1-bed",
        text: strings.tutorial.day1[3],
        done: () => roomHasBed
      },
      {
        id: "d1-checkout",
        text: strings.tutorial.day1[4],
        done: () => this.signals.checkouts >= 1
      }
    ];
  }

  // --- Dia 2+ (GRD §75): candidatas em ordem de prioridade --------------------------

  private contextualHints(): Hint[] {
    const hints: Hint[] = [];

    // Gato tímido sem esconderijo (exemplo literal do GRD §75).
    const hasShyWithoutHideout = this.sim.cats.some(
      c => c.personalityId === "shy" && !this.roomHasCategory(c.homeRoomId, "hideout")
    );
    if (hasShyWithoutHideout) {
      hints.push({
        id: "shy-hideout",
        text: strings.tutorial.shyCat,
        done: () =>
          !this.sim.cats.some(
            c => c.personalityId === "shy" && !this.roomHasCategory(c.homeRoomId, "hideout")
          )
      });
    }

    // Gato muito estressado.
    const stressed = this.sim.cats.find(c => c.stress >= 60);
    if (stressed) {
      hints.push({
        id: `stress-${stressed.id}`,
        text: strings.tutorial.stressedCat(stressed.name),
        done: () => {
          const cat = this.sim.getCat(stressed.id);
          return !cat || cat.stress < 40;
        }
      });
    }

    // Reputação nível 2: 3º quarto e móveis novos.
    if (this.sim.reputationLevel() >= 2) {
      const thirdRoom = this.sim.getRoom("private-room-c");
      if (thirdRoom && !thirdRoom.unlocked && this.sim.money >= balance.startingMoney * 0.5) {
        hints.push({
          id: "unlock-room-3",
          text: strings.tutorial.unlockRoom,
          done: () => {
            const r = this.sim.getRoom("private-room-c");
            return !r || r.unlocked;
          }
        });
      }
      hints.push({
        id: "new-furniture",
        text: strings.tutorial.newFurniture,
        done: () => this.shownOnce.has("new-furniture")
      });
      hints.push({
        id: "hire-caretaker",
        text: strings.tutorial.caretaker,
        done: () => this.sim.caretaker.hired
      });
    }
    return hints;
  }

  // --- helpers ------------------------------------------------------------------

  /** O primeiro gato hospedado (alvo do tutorial do dia 1). */
  private firstGuestCat(): { homeRoomId: string } | null {
    const cat = this.sim.cats[0];
    if (!cat) return null;
    const home = this.sim.roomOfCat(cat.id);
    return home ? { homeRoomId: home.id } : null;
  }

  private roomHasCategory(roomId: string, category: "food" | "bed" | "hideout"): boolean {
    const room = this.sim.rooms.find(r => r.id === roomId);
    if (!room) return false;
    return room.furniture.some(f => getFurnitureDefinition(f.definitionId)?.category === category);
  }
}
