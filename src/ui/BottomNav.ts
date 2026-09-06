// BottomNav — navegação principal com 3 abas (GRD §77: [Hóspedes] [Construir] [Hotel]).
// Pílulas de papel com ícone (acabamento Kamaeru). Caretaker fica dentro de
// Hotel; nada de sete menus.

import { button, el, type TabId } from "./dom";
import { icons } from "./icons";
import { strings } from "./strings";

export class BottomNav {
  private readonly onTab: (tab: TabId) => void;
  private buttons = new Map<TabId, HTMLButtonElement>();
  private active: TabId | null = null;

  constructor(onTab: (tab: TabId) => void) {
    this.onTab = onTab;
  }

  mount(container: HTMLElement): void {
    const nav = el("nav", "bottom-nav-root");
    nav.setAttribute("aria-label", strings.aria.mainNav);

    const defs: Array<{ id: TabId; label: string; icon: string }> = [
      { id: "guests", label: strings.nav.guests, icon: icons.cat },
      { id: "build", label: strings.nav.build, icon: icons.hammer },
      { id: "hotel", label: strings.nav.hotel, icon: icons.hotel }
    ];
    for (const def of defs) {
      const b = button("", "btn btn-nav");
      const icon = el("span", "hud-icon");
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = def.icon;
      b.appendChild(icon);
      b.appendChild(el("span", undefined, def.label));
      b.addEventListener("click", () => this.onTab(def.id));
      this.buttons.set(def.id, b);
      nav.appendChild(b);
    }
    container.appendChild(nav);
  }

  setActive(tab: TabId | null): void {
    this.active = tab;
    for (const [id, btn] of this.buttons) {
      const active = id === tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  getActive(): TabId | null {
    return this.active;
  }
}
