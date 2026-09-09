// EndScreen — tela final do MVP (GRD §12): frase de conclusão + estatísticas
// do evento mvp-completed + [Continuar jogando] / [Novo jogo]. Não existe Game Over.

import type { MvpStats } from "../types/game";
import { LocalStorageSaveRepository } from "../save/LocalStorageSaveRepository";
import { button, el } from "./dom";
import { strings } from "./strings";

export class EndScreen {
  private root!: HTMLElement;

  mount(container: HTMLElement): void {
    this.root = el("div", "end-screen-overlay");
    this.root.hidden = true;
    container.appendChild(this.root);
  }

  /** Exibe a tela final com as estatísticas do MVP concluído. */
  show(stats: MvpStats): void {
    const card = el("div", "end-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", strings.end.title);

    card.appendChild(el("p", "end-badge", strings.appName));
    card.appendChild(el("h1", "end-title", strings.end.title));
    card.appendChild(el("p", "end-subtitle", strings.end.subtitle));

    const list = el("ul", "end-stats");
    const rows: Array<[string, string]> = [
      [strings.end.statGuests, String(stats.receivedGuests)],
      [strings.end.statRating, stats.averageRating.toFixed(1)],
      [strings.end.statBestCat, stats.mostSatisfiedCatName],
      [strings.end.statMostUsed, stats.mostUsedFurniture]
    ];
    for (const [label, value] of rows) {
      const li = el("li", "end-stat-row");
      li.appendChild(el("span", "end-stat-label", label));
      li.appendChild(el("span", "end-stat-value", value));
      list.appendChild(li);
    }
    card.appendChild(list);

    const actions = el("div", "end-actions");
    const continueBtn = button(strings.end.continue, "btn btn-secondary");
    continueBtn.addEventListener("click", () => {
      this.root.hidden = true;
    });
    const newGameBtn = button(strings.end.newGame, "btn btn-primary");
    newGameBtn.addEventListener("click", () => {
      if (window.confirm(strings.end.newGameConfirm)) {
        new LocalStorageSaveRepository().clear();
        window.location.reload();
      }
    });
    actions.appendChild(continueBtn);
    actions.appendChild(newGameBtn);
    card.appendChild(actions);

    this.root.replaceChildren(card);
    this.root.hidden = false;
    continueBtn.focus();
  }
}
