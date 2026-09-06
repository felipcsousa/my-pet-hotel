// CatPanel — cartão flutuante do gato selecionado (GRD §78-79): avatar do
// sprite real, nome, personalidade, necessidades em bolinhas (sem números
// crus), Stress qualitativo, ação atual e estadia restante.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { CatState } from "../types/game";
import { getPersonality } from "../data/personalities";
import { getRoomDefinition } from "../data/rooms";
import {
  button,
  catAvatar,
  clearChildren,
  createNeedDots,
  el,
  type NeedDots,
  type UiHooks
} from "./dom";
import { icons } from "./icons";
import { strings } from "./strings";

export class CatPanel {
  private readonly sim: GameSimulation;
  private readonly hooks: UiHooks;
  private selectedCatId: string | null = null;

  private root!: HTMLElement;
  private body!: HTMLElement;
  private dots: NeedDots[] = [];
  private shownCatId: string | null = null;

  private stressChipEl!: HTMLElement;
  private actionValueEl!: HTMLElement;
  private stayValueEl!: HTMLElement;
  private paymentEl!: HTMLElement;
  private roomEl!: HTMLElement;

  constructor(sim: GameSimulation, hooks: UiHooks) {
    this.sim = sim;
    this.hooks = hooks;
  }

  mount(container: HTMLElement): void {
    this.root = el("aside", "floating-card cat-panel");
    this.root.setAttribute("aria-label", strings.aria.catPanel);
    this.root.hidden = true;

    const header = el("div", "floating-card-header");
    const close = button("", "modal-close floating-close");
    close.setAttribute("aria-label", strings.common.close);
    close.title = strings.common.close;
    close.innerHTML = icons.x;
    close.addEventListener("click", () => this.hooks.selectCat(null));
    header.appendChild(close);
    this.root.appendChild(header);
    // Costura pontilhada: mesmo idioma visual dos modais.
    this.root.appendChild(el("div", "modal-seam floating-seam"));

    this.body = el("div", "cat-panel-body");
    this.root.appendChild(this.body);
    container.appendChild(this.root);
  }

  /** Chamado ~8×/s; reconstrói o corpo apenas quando o gato muda. */
  refresh(): void {
    const cat = this.selectedCatId ? this.sim.getCat(this.selectedCatId) : undefined;
    if (!cat) {
      this.root.hidden = true;
      this.shownCatId = null;
      return;
    }
    this.root.hidden = false;
    if (this.shownCatId !== cat.id) {
      this.shownCatId = cat.id;
      this.rebuild(cat);
    }
    this.update(cat);
  }

  setSelectedCatId(catId: string | null): void {
    this.selectedCatId = catId;
  }

  // --- construção (só quando o gato selecionado muda) ---------------------------

  private rebuild(cat: CatState): void {
    clearChildren(this.body);

    const personality = getPersonality(cat.personalityId);

    // Cabeçalho: avatar emoldurado + nome + personalidade.
    const head = el("header", "cat-head");
    const frame = el("div", "cat-avatar-frame");
    frame.appendChild(catAvatar(cat.visualId, "cat-avatar cat-avatar-lg"));
    head.appendChild(frame);
    const who = el("div", "cat-who");
    who.appendChild(el("h2", "cat-name", cat.name));
    who.appendChild(el("span", "chip chip-personality", personality.label));
    head.appendChild(who);
    this.body.appendChild(head);

    // Necessidades + stress em bolinhas (GRD §79: bolinhas, nunca números).
    // Stress invertido: mais bolinhas = mais tranquilo.
    this.body.appendChild(el("h3", "card-section-title", strings.catPanel.needsTitle));
    const needs = el("div", "needs-list");
    this.dots = [];
    const rows: Array<{ label: string; sr: string }> = [
      { label: strings.catPanel.hunger, sr: strings.catPanel.hunger },
      { label: strings.catPanel.energy, sr: strings.catPanel.energy },
      { label: strings.catPanel.fun, sr: strings.catPanel.fun },
      { label: strings.catPanel.stress, sr: strings.catPanel.stress }
    ];
    for (const row of rows) {
      const line = el("div", "need-row");
      line.appendChild(el("span", "need-label", row.label));
      const dots = createNeedDots(row.sr, row.sr);
      this.dots.push(dots);
      if (row.label === strings.catPanel.stress) {
        // Stress invertido: bolinhas verdes + micro-rótulo ("Calmo"/"Tenso")
        // para a leitura nunca ficar ambígua.
        dots.root.classList.add("calm");
        this.stressChipEl = el("span", "stress-mini stress-low", "");
        const value = el("div", "need-value");
        value.appendChild(dots.root);
        value.appendChild(this.stressChipEl);
        line.appendChild(value);
      } else {
        line.appendChild(dots.root);
      }
      needs.appendChild(line);
    }
    this.body.appendChild(needs);

    // Ação atual
    const actionRow = el("div", "cat-action-row");
    actionRow.appendChild(el("span", "need-label", strings.catPanel.currentAction));
    this.actionValueEl = el("span", "action-value");
    actionRow.appendChild(this.actionValueEl);
    this.body.appendChild(actionRow);

    // Estadia
    const stayRow = el("div", "cat-stay-row");
    this.stayValueEl = el("span", "stay-value");
    stayRow.appendChild(this.stayValueEl);
    this.paymentEl = el("span", "stay-payment");
    stayRow.appendChild(this.paymentEl);
    this.body.appendChild(stayRow);

    this.roomEl = el("div", "cat-room");
    this.body.appendChild(this.roomEl);
  }

  // --- atualização leve (a cada tick) --------------------------------------------

  private update(cat: CatState): void {
    // Fome: 100 = faminto → invertido para "quanto melhor, mais bolinhas".
    // Severidade por COR (playtest Diego: bolinhas neutras escondiam o problema):
    // normal → amarelo quando a necessidade aperta → vermelho em nível crítico.
    this.setSeverity(this.dots[0], 100 - cat.hunger, 30, 15);
    this.setSeverity(this.dots[1], cat.energy, 50, 30);
    this.setSeverity(this.dots[2], cat.fun, 50, 30);
    // Stress: 100 = estressado → invertido (bolinhas cheias = tranquilo).
    this.dots[3].set(100 - cat.stress);
    const level = cat.stress >= 66 ? "high" : cat.stress >= 33 ? "medium" : "low";
    this.stressChipEl.className = `stress-mini stress-${level}`;
    this.stressChipEl.textContent = this.stressLabel(cat.stress);
    this.dots[3].root.classList.toggle("stress-warn", cat.stress >= 33 && cat.stress < 66);
    this.dots[3].root.classList.toggle("stress-bad", cat.stress >= 66);

    this.actionValueEl.textContent = this.actionLabel(cat);

    this.stayValueEl.textContent =
      cat.stayDaysRemaining <= 1
        ? strings.catPanel.lastDay
        : strings.catPanel.stayDays(cat.stayDaysRemaining);
    this.paymentEl.textContent = strings.catPanel.paymentPerDay(cat.basePaymentPerDay);

    const home = this.sim.rooms.find(r => r.occupantCatId === cat.id);
    this.roomEl.textContent = home
      ? `${strings.catPanel.room}: ${getRoomDefinition(home.id).label}`
      : "";
  }

  /** Colore a linha da necessidade conforme a folga restante (GRD §79: sem
      números crus, mas o problema TEM que pular aos olhos). */
  private setSeverity(dots: NeedDots, comfort: number, warnBelow: number, badBelow: number): void {
    dots.set(comfort);
    dots.root.classList.toggle("need-warn", comfort < warnBelow && comfort >= badBelow);
    dots.root.classList.toggle("need-bad", comfort < badBelow);
  }

  private stressLabel(stress: number): string {
    if (stress >= 66) return strings.catPanel.stressHigh;
    if (stress >= 33) return strings.catPanel.stressMedium;
    return strings.catPanel.stressLow;
  }

  private actionLabel(cat: CatState): string {
    const label = strings.actions.labels[cat.currentAction];
    if (cat.actionPhase === "traveling") return strings.actions.traveling[cat.currentAction];
    if (cat.actionPhase === "deciding") return strings.actions.deciding;
    return label;
  }
}
