// HUD — barra superior (GRD §76, §83): marca, dinheiro, reputação (nível +
// progresso), dia + relógio + progresso do dia, controles Pause/1×/2× e
// mudo/debug. Cartõezinhos de papel com ícones (acabamento Kamaeru).
// Atualiza ~8×/s via refresh().

import { audio } from "../audio/AudioService";
import type { GameSpeed } from "../types/game";
import type { GameSimulation } from "../simulation/GameSimulation";
import { isProductionRoom, getRoomType } from "../data/roomTypes";
import { balance } from "../data/balance";
import { el, button, Keyed, signature } from "./dom";
import { icons } from "./icons";
import { dayClock, strings } from "./strings";

export class HUD {
  private readonly sim: GameSimulation;
  /** Toggle do painel de debug — null no jogo normal (sem gate, sem botão). */
  private readonly onDebugToggle: (() => void) | null;

  private moneyEl!: HTMLDivElement;
  private repTextEl!: HTMLDivElement;
  private repFillEl!: HTMLDivElement;
  private dayTextEl!: HTMLDivElement;
  private dayFillEl!: HTMLDivElement;
  private speedButtons = new Map<GameSpeed, HTMLButtonElement>();
  private muteButton!: HTMLButtonElement;
  private muteIconEl!: HTMLSpanElement;
  private dayClockIcon!: HTMLSpanElement;
  private mealChipEl!: HTMLDivElement;
  private mealValueEl!: HTMLDivElement;
  private linenChipEl!: HTMLDivElement;
  private linenValueEl!: HTMLDivElement;
  /** HUD tem inventário? (hotel tem sala produtiva)  */
  private hasProduction = false;
  /** §24: dirty-key dos valores exibidos — igual ⇒ nenhum write no DOM. */
  private key = new Keyed();

  constructor(sim: GameSimulation, onDebugToggle: (() => void) | null) {
    this.sim = sim;
    this.onDebugToggle = onDebugToggle;
  }

  mount(container: HTMLElement): void {
    const root = el("div", "hud-root");

    // Marca (identidade storybook no canto superior esquerdo)
    const brand = el("div", "hud-brand");
    brand.appendChild(iconSpan(icons.paw));
    brand.appendChild(el("span", undefined, strings.appName));
    root.appendChild(brand);

    // Dinheiro
    const moneyChip = el("div", "hud-chip hud-money");
    moneyChip.setAttribute("aria-label", strings.aria.money);
    moneyChip.appendChild(iconSpan(icons.coin));
    this.moneyEl = el("div", "hud-chip-value");
    moneyChip.appendChild(this.moneyEl);
    root.appendChild(moneyChip);

    // Reputação: "Nível 2 · 130/180" + barra. O tooltip responde "para que
    // serve?" sem virar dashboard (auditoria UX, fase 2).
    const repChip = el("div", "hud-chip hud-rep");
    repChip.title = strings.hud.repHint;
    repChip.appendChild(iconSpan(icons.star));
    const repColumn = el("div", "hud-chip-column");
    this.repTextEl = el("div", "hud-chip-value");
    const repBar = el("div", "hud-bar");
    repBar.setAttribute("role", "progressbar");
    repBar.setAttribute("aria-label", strings.hud.repProgressAria);
    this.repFillEl = el("div", "hud-bar-fill");
    repBar.appendChild(this.repFillEl);
    repColumn.appendChild(this.repTextEl);
    repColumn.appendChild(repBar);
    repChip.appendChild(repColumn);
    root.appendChild(repChip);

    // Inventário: aparece quando há sala produtiva.
    this.mealChipEl = this.buildInventoryChip(strings.v03.inventoryMeals);
    this.mealValueEl = this.mealChipEl.querySelector(".hud-chip-value")!;
    this.linenChipEl = this.buildInventoryChip(strings.v03.inventoryLinens);
    this.linenValueEl = this.linenChipEl.querySelector(".hud-chip-value")!;
    this.mealChipEl.hidden = true;
    this.linenChipEl.hidden = true;
    root.appendChild(this.mealChipEl);
    root.appendChild(this.linenChipEl);

    // Dia + relógio + progresso do dia
    const dayChip = el("div", "hud-chip hud-day");
    this.dayClockIcon = iconSpan(icons.sun);
    dayChip.appendChild(this.dayClockIcon);
    const dayColumn = el("div", "hud-chip-column");
    this.dayTextEl = el("div", "hud-chip-value");
    const dayBar = el("div", "hud-bar");
    dayBar.setAttribute("role", "progressbar");
    dayBar.setAttribute("aria-label", strings.hud.dayProgressAria);
    this.dayFillEl = el("div", "hud-bar-fill");
    dayBar.appendChild(this.dayFillEl);
    dayColumn.appendChild(this.dayTextEl);
    dayColumn.appendChild(dayBar);
    dayChip.appendChild(dayColumn);
    root.appendChild(dayChip);

    root.appendChild(this.buildSpeedControl());

    // Mudo
    this.muteButton = button("", "btn btn-ghost hud-icon-btn");
    this.muteButton.setAttribute("aria-pressed", "false");
    this.muteIconEl = iconSpan(icons.soundOn);
    this.muteButton.appendChild(this.muteIconEl);
    this.muteButton.appendChild(el("span", undefined, strings.hud.soundOn));
    this.muteButton.addEventListener("click", () => {
      const muted = !audio.isMuted();
      audio.setMuted(muted);
      const label = muted ? strings.hud.soundOff : strings.hud.soundOn;
      this.muteButton.replaceChildren(iconSpan(muted ? icons.soundOff : icons.soundOn));
      this.muteIconEl = this.muteButton.querySelector("span.hud-icon") as HTMLSpanElement;
      this.muteButton.appendChild(el("span", undefined, label));
      this.muteButton.setAttribute("aria-pressed", String(muted));
      this.muteButton.classList.toggle("is-off", muted);
    });
    root.appendChild(this.muteButton);

    // Debug (só ícone — acessível via aria-label). Só existe com o gate ativo.
    if (this.onDebugToggle) {
      const debugBtn = button("", "btn btn-ghost hud-icon-btn");
      debugBtn.setAttribute("aria-label", strings.hud.debugAria);
      debugBtn.title = strings.hud.debug;
      debugBtn.appendChild(iconSpan(icons.gear));
      debugBtn.addEventListener("click", () => this.onDebugToggle?.());
      root.appendChild(debugBtn);
    }

    container.appendChild(root);
    this.refresh();
  }

  private buildInventoryChip(label: string): HTMLDivElement {
    const chip = el("div", "hud-chip hud-inventory");
    chip.setAttribute("aria-label", label);
    chip.appendChild(iconSpan(icons.sparkle));
    const value = el("div", "hud-chip-value", "0");
    chip.appendChild(value);
    return chip;
  }

  private buildSpeedControl(): HTMLElement {
    const group = el("div", "speed-control");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", strings.aria.speedGroup);

    const defs: Array<{ speed: GameSpeed; label: string; icon: string; aria: string }> = [
      { speed: 0, label: strings.hud.pause, icon: icons.pause, aria: strings.hud.pauseAria },
      { speed: 1, label: strings.hud.speed1, icon: icons.play, aria: strings.hud.speed1Aria },
      { speed: 2, label: strings.hud.speed2, icon: icons.fast, aria: strings.hud.speed2Aria }
    ];
    for (const def of defs) {
      const b = button("", "btn btn-speed");
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", def.aria);
      b.title = def.label;
      b.appendChild(iconSpan(def.icon));
      if (def.speed !== 0) b.appendChild(el("span", undefined, def.label));
      b.addEventListener("click", () => {
        // Comando na simulação — a UI não muta estado (TDD §95-96).
        this.sim.setSpeed(def.speed);
        this.refresh();
      });
      this.speedButtons.set(def.speed, b);
      group.appendChild(b);
    }
    return group;
  }

  /** Chamado ~8×/s pelo tick de UI e após eventos. Atualiza sem reconstruir DOM.
      §24: só escreve quando dinheiro/reputação/dia/relógio/velocidade mudaram —
      pausado ou ocioso, o tick custa uma comparação de string. */
  refresh(): void {
    const money = Math.round(this.sim.money);
    const info = this.sim.reputationInfo();
    const dayTime = this.sim.normalizedDayTime;
    // O relógio cobre a resolução do TEXTO (minuto) e a fração quantizada cobre
    // a barra de progresso (1% do dia — o transition de width suaviza o passo).
    const meals = this.sim.inventory.meal;
    const linens = this.sim.inventory.linen;
    if (!this.hasProduction) {
      this.hasProduction = this.sim.rooms.some(r => isProductionRoom(getRoomType(r.typeId)));
      if (this.hasProduction) this.key.reset(); // chips acabaram de nascer
    }
    const warn = balance.production.storageWarnRatio * balance.production.storageCapPerResource;
    if (
      !this.key.changed(
        signature(
          money,
          info.level,
          info.reputation,
          info.nextLevelAt,
          this.sim.day,
          dayClock(dayTime),
          Math.round(dayTime * 100),
          this.sim.speed,
          this.hasProduction ? meals : -1,
          this.hasProduction ? linens : -1
        )
      )
    ) {
      return;
    }

    // Inventário (§32-33): escondido até existir produção; âmbar perto do cap.
    if (this.hasProduction) {
      this.mealChipEl.hidden = false;
      this.linenChipEl.hidden = false;
      this.mealValueEl.textContent = String(meals);
      this.linenValueEl.textContent = String(linens);
      this.mealChipEl.classList.toggle("hud-inventory-warn", meals >= warn);
      this.linenChipEl.classList.toggle("hud-inventory-warn", linens >= warn);
    }

    // número puro: a moeda é o ícone (padrão Kamaeru — ícone + valor)
    this.moneyEl.textContent = String(money);

    this.repTextEl.textContent = strings.hud.repLevel(info.level, info.reputation, info.nextLevelAt);
    const repTarget = info.nextLevelAt ?? Math.max(1, info.reputation);
    this.repFillEl.style.width = `${Math.min(100, (info.reputation / repTarget) * 100)}%`;

    this.dayTextEl.textContent = strings.hud.dayClock(this.sim.day, dayClock(dayTime));
    this.dayFillEl.style.width = `${Math.min(100, Math.max(0, dayTime * 100))}%`;

    // manhã/tarde = sol; noite = relógio (troca só quando cruza o limiar)
    const night = dayTime >= 0.7;
    if (this.dayClockIcon.dataset.kind !== (night ? "night" : "day")) {
      this.dayClockIcon.dataset.kind = night ? "night" : "day";
      this.dayClockIcon.innerHTML = night ? icons.clock : icons.sun;
    }

    for (const [speed, btn] of this.speedButtons) {
      const active = this.sim.speed === speed;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }
}

function iconSpan(svgMarkup: string): HTMLSpanElement {
  const span = el("span", "hud-icon");
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = svgMarkup;
  return span;
}
