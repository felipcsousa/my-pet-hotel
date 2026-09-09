// DebugPanel — ferramentas de desenvolvimento (GRD §105-106, TDD §74-76).
// Mostra números crus (só aqui é permitido — GRD §79), FPS, action scores e
// comandos de debug. Toggle com tecla D ou botão no HUD; abre automaticamente
// com ?debug=1 ou em DEV.

import type { GameSimulation } from "../simulation/GameSimulation";
import type { ScoredAction } from "../simulation/CatDecision";
import type { SaveStatus } from "../app/GameApp";
import { LocalStorageSaveRepository } from "../save/LocalStorageSaveRepository";
import { audio } from "../audio/AudioService";
import { button, clearChildren, el, Keyed, signature } from "./dom";
import { strings } from "./strings";

export interface DebugOptions {
  /** Abre o painel automaticamente (import.meta.env.DEV ou ?debug=1). */
  autoShow: boolean;
  getFps: () => number;
  /** Status do autosave (§17) — "—" quando o app não informa. */
  getSaveStatus?: () => SaveStatus;
}

export class DebugPanel {
  private readonly sim: GameSimulation;
  private readonly getFps: () => number;
  private readonly getSaveStatus: (() => SaveStatus) | null;
  private saveStatusEl: HTMLElement | null = null;

  private root!: HTMLElement;
  private visible = false;
  private selectedCatId: string | null = null;

  private fpsEl!: HTMLElement;
  private clockEl!: HTMLElement;
  private economyEl!: HTMLElement;
  private musicEl!: HTMLElement;
  private catSection!: HTMLElement;
  private scoresList!: HTMLElement;
  private needButtons: HTMLButtonElement[] = [];
  /** §24: assinatura da seção do gato — igual ⇒ sem rebuild por tick. */
  private catSectionKey = new Keyed();

  constructor(sim: GameSimulation, options: DebugOptions) {
    this.sim = sim;
    this.getFps = options.getFps;
    this.getSaveStatus = options.getSaveStatus ?? null;
    this.visible = options.autoShow;
  }

  mount(container: HTMLElement): void {
    this.root = el("section", "debug-panel");
    this.root.setAttribute("aria-label", strings.debug.title);
    this.root.hidden = !this.visible;

    this.root.appendChild(el("h2", "debug-title", strings.debug.title));

    const stats = el("div", "debug-stats");
    this.fpsEl = this.statRow(stats, strings.debug.fps);
    this.clockEl = this.statRow(stats, strings.debug.clock);
    this.economyEl = this.statRow(stats, strings.debug.economy);
    this.musicEl = this.statRow(stats, strings.debug.music);
    this.saveStatusEl = this.statRow(stats, strings.debug.saveStatus);
    this.root.appendChild(stats);

    this.catSection = el("div", "debug-cat");
    this.root.appendChild(this.catSection);

    this.root.appendChild(el("h3", "debug-section-title", strings.debug.commands));
    this.root.appendChild(this.buildCommands());

    container.appendChild(this.root);
  }

  private statRow(parent: HTMLElement, label: string): HTMLElement {
    const row = el("div", "debug-row");
    row.appendChild(el("span", "debug-label", label));
    const value = el("span", "debug-value", "—");
    row.appendChild(value);
    parent.appendChild(row);
    return value;
  }

  private buildCommands(): HTMLElement {
    const grid = el("div", "debug-commands");
    const defs: Array<{ label: string; run: () => void }> = [
      { label: strings.debug.addMoney, run: () => this.sim.debugAddMoney(500) },
      { label: strings.debug.addReputation, run: () => this.sim.debugAddReputation(50) },
      { label: strings.debug.endDay, run: () => this.sim.debugEndDay() },
      { label: strings.debug.toNight, run: () => this.sim.debugSetDayTime(0.78) },
      { label: strings.debug.toMorning, run: () => this.sim.debugSetDayTime(0.02) },
      { label: strings.debug.spawnGuest, run: () => this.sim.debugSpawnGuest() },
      {
        label: strings.debug.setHunger100,
        run: () => this.setNeedOfSelected("hunger", 100)
      },
      { label: strings.debug.setEnergy0, run: () => this.setNeedOfSelected("energy", 0) },
      { label: strings.debug.setFun0, run: () => this.setNeedOfSelected("fun", 0) },
      { label: strings.debug.unlockAllRooms, run: () => this.sim.debugUnlockAllRooms() },
      { label: strings.debug.stressTest, run: () => this.sim.debugStressTestSpawn(20) },
      // --- v0.3 §64 ---
      { label: strings.v03.debugAddMeal, run: () => this.sim.debugAddResource("meal", 1) },
      { label: strings.v03.debugAddLinen, run: () => this.sim.debugAddResource("linen", 1) },
      { label: strings.v03.debugFillInventory, run: () => this.sim.debugFillInventory() },
      { label: strings.v03.debugFinishProduction, run: () => this.sim.debugFinishProduction() },
      { label: strings.v03.debugExpandFloor, run: () => this.sim.debugExpandFloor() },
      { label: strings.v03.debugSpawnReservation, run: () => this.sim.debugSpawnReservation() },
      {
        label: strings.v03.debugBuildFree,
        run: () => {
          // Primeira célula livre no térreo para uma cozinha (2 colunas).
          for (let column = 0; column <= 14; column++) {
            const result = this.sim.debugBuildRoom("kitchen", 0, column);
            if (result.ok) return;
          }
        }
      },
      {
        label: strings.debug.resetSave,
        run: () => {
          if (window.confirm(strings.debug.resetConfirm)) {
            new LocalStorageSaveRepository().clear();
            window.location.reload();
          }
        }
      }
    ];
    for (const def of defs) {
      const b = button(def.label, "btn btn-small btn-secondary debug-btn");
      if (
        def.label === strings.debug.setHunger100 ||
        def.label === strings.debug.setEnergy0 ||
        def.label === strings.debug.setFun0
      ) {
        this.needButtons.push(b);
      }
      b.addEventListener("click", def.run);
      grid.appendChild(b);
    }
    return grid;
  }

  private setNeedOfSelected(
    need: "hunger" | "energy" | "fun" | "stress",
    value: number
  ): void {
    // O catId selecionado é injetado pelo GameApp via setSelectedCatId.
    if (this.selectedCatId) this.sim.debugSetNeed(this.selectedCatId, need, value);
  }

  setSelectedCatId(catId: string | null): void {
    this.selectedCatId = catId;
  }

  /** Painel aberto? (§24 — fechado, o refresh custa zero.) */
  isVisible(): boolean {
    return this.visible;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.root.hidden = !this.visible;
    // §24: ao reaparecer, renderiza na hora (não espera o próximo tick).
    if (this.visible) this.refresh();
  }

  refresh(): void {
    if (!this.visible) return;

    this.fpsEl.textContent = String(this.getFps());
    this.musicEl.textContent = audio.isMusicRunning() ? "ligada ♪" : "—";
    this.clockEl.textContent = strings.debug.clockValue(
      this.sim.day,
      this.sim.normalizedDayTime.toFixed(3),
      this.sim.speed
    );
    this.economyEl.textContent = `$${Math.round(this.sim.money)} · rep ${this.sim.reputation} (nível ${this.sim.reputationLevel()})`;
    if (this.saveStatusEl) {
      const status = this.getSaveStatus?.() ?? "idle";
      this.saveStatusEl.textContent =
        strings.save.status[status] ?? strings.save.status.idle;
    }

    // §24: a seção do gato é a parte cara (limpa e reconstrói o DOM) — só
    // reconstrói quando algo exibido mudou (ação/fase/progresso incluídos).
    const cat = this.selectedCatId ? this.sim.getCat(this.selectedCatId) : undefined;
    const catKey = cat
      ? signature(
          cat.id,
          this.needsText(cat),
          cat.currentRoomId,
          cat.movement
            ? `${cat.movement.toRoomId}:${Math.round(cat.movement.progress * 100)}`
            : "",
          `${cat.currentAction}:${cat.actionPhase}`,
          cat.actionTargetId,
          cat.stayDaysRemaining,
          (this.sim.getRoom(cat.currentRoomId)?.hygiene ?? 0).toFixed(1),
          cat.satisfaction.toFixed(1)
        )
      : "none";
    if (this.catSectionKey.changed(catKey)) {
      this.refreshSelectedCat();
    }
  }

  private refreshSelectedCat(): void {
    const cat = this.selectedCatId ? this.sim.getCat(this.selectedCatId) : undefined;
    clearChildren(this.catSection);

    if (!cat) {
      this.catSection.appendChild(
        el("p", "debug-empty", strings.debug.noCatSelected)
      );
      for (const b of this.needButtons) b.disabled = true;
      return;
    }
    for (const b of this.needButtons) b.disabled = false;

    this.catSection.appendChild(el("h3", "debug-section-title", cat.name));
    const stats = el("div", "debug-stats");
    this.labeledRow(strings.debug.needs, this.needsText(cat), stats);
    this.labeledRow(strings.debug.room, `${cat.currentRoomId}${cat.movement ? ` → ${cat.movement.toRoomId} (${Math.round(cat.movement.progress * 100)}%)` : ""}`, stats);
    this.labeledRow(strings.debug.action, `${cat.currentAction} (${cat.actionPhase})`, stats);
    this.labeledRow(strings.debug.target, cat.actionTargetId ?? "—", stats);
    this.labeledRow(strings.debug.stay, String(cat.stayDaysRemaining), stats);
    const room = this.sim.getRoom(cat.currentRoomId);
    this.labeledRow(strings.debug.hygiene, room ? room.hygiene.toFixed(1) : "—", stats);
    this.labeledRow(strings.debug.satisfaction, cat.satisfaction.toFixed(1), stats);
    this.catSection.appendChild(stats);

    this.catSection.appendChild(el("h3", "debug-section-title", strings.debug.actionScores));
    this.scoresList = el("div", "debug-scores");
    const scores: ScoredAction[] = this.sim.debugGetActionScores(cat.id);
    const sorted = [...scores].sort((a, b) => b.score - a.score);
    for (const s of sorted) {
      const line = el("div", "debug-score-row");
      line.appendChild(el("span", "debug-score-action", s.action));
      line.appendChild(el("span", "debug-score-value", s.score.toFixed(1)));
      line.appendChild(el("span", "debug-score-target", s.targetId ?? ""));
      this.scoresList.appendChild(line);
    }
    this.catSection.appendChild(this.scoresList);
  }

  private needsText(cat: { hunger: number; energy: number; fun: number; stress: number }): string {
    return strings.debug.needsSummary(
      Math.round(cat.hunger),
      Math.round(cat.energy),
      Math.round(cat.fun),
      Math.round(cat.stress)
    );
  }

  private labeledRow(label: string, value: string, parent?: HTMLElement): HTMLElement {
    const target = parent ?? this.catSection;
    const row = el("div", "debug-row");
    row.appendChild(el("span", "debug-label", label));
    row.appendChild(el("span", "debug-value", value));
    target.appendChild(row);
    return row;
  }
}
