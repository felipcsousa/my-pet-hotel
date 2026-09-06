// HUD — barra superior (GRD §76, §83): marca, dinheiro, reputação (nível +
// progresso), dia + relógio + progresso do dia, controles Pause/1×/2× e
// mudo/debug. Cartõezinhos de papel com ícones (acabamento Kamaeru).
// Atualiza ~8×/s via refresh().

import type { GameSimulation } from "../simulation/GameSimulation";
import { audio } from "../audio/AudioService";
import type { GameSpeed } from "../types/game";
import { el, button } from "./dom";
import { icons } from "./icons";
import { dayClock, strings } from "./strings";

export class HUD {
  private readonly sim: GameSimulation;
  private readonly onDebugToggle: () => void;

  private moneyEl!: HTMLDivElement;
  private repTextEl!: HTMLDivElement;
  private repFillEl!: HTMLDivElement;
  private dayTextEl!: HTMLDivElement;
  private dayFillEl!: HTMLDivElement;
  private speedButtons = new Map<GameSpeed, HTMLButtonElement>();
  private muteButton!: HTMLButtonElement;
  private muteIconEl!: HTMLSpanElement;
  private dayClockIcon!: HTMLSpanElement;

  constructor(sim: GameSimulation, onDebugToggle: () => void) {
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

    // Reputação: "Nível 2 · 130/250" + barra
    const repChip = el("div", "hud-chip hud-rep");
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

    // Debug (só ícone — acessível via aria-label)
    const debugBtn = button("", "btn btn-ghost hud-icon-btn");
    debugBtn.setAttribute("aria-label", strings.hud.debugAria);
    debugBtn.title = strings.hud.debug;
    debugBtn.appendChild(iconSpan(icons.gear));
    debugBtn.addEventListener("click", () => this.onDebugToggle());
    root.appendChild(debugBtn);

    container.appendChild(root);
    this.refresh();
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

  /** Chamado ~8×/s pelo tick de UI e após eventos. Atualiza sem reconstruir DOM. */
  refresh(): void {
    // número puro: a moeda é o ícone (padrão Kamaeru — ícone + valor)
    this.moneyEl.textContent = String(Math.round(this.sim.money));

    const info = this.sim.reputationInfo();
    this.repTextEl.textContent = strings.hud.repLevel(info.level, info.reputation, info.nextLevelAt);
    const repTarget = info.nextLevelAt ?? Math.max(1, info.reputation);
    this.repFillEl.style.width = `${Math.min(100, (info.reputation / repTarget) * 100)}%`;

    this.dayTextEl.textContent = strings.hud.dayClock(this.sim.day, dayClock(this.sim.normalizedDayTime));
    this.dayFillEl.style.width = `${Math.min(100, Math.max(0, this.sim.normalizedDayTime * 100))}%`;

    // manhã/tarde = sol; noite = relógio (troca só quando cruza o limiar)
    const night = this.sim.normalizedDayTime >= 0.7;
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
