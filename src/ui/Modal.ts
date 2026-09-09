// Modal — janela centrada com backdrop que abre POR CIMA do diorama (GRD §77).
// O canvas Phaser nunca redimensiona: menus são overlays, não colunas do grid.
// Acabamento "papel & madeira": moldura dupla quente, cabeçalho com medalhão
// de ícone, animação de entrada com mola e saída curta.

import { el } from "./dom";
import { icons } from "./icons";
import { strings } from "./strings";

export interface ModalOptions {
  title: string;
  /** SVG decorativo do medalhão do cabeçalho. */
  icon?: string;
  /** Linha pequena sob o título (ex.: contexto/contagem). */
  subtitle?: string;
  /** Ícone opcional que antecede o subtítulo (ex.: moeda da carteira). */
  subtitleIcon?: string;
  /** Largura máxima da janela em px (padrão 560). */
  width?: number;
  /** Chamado quando o modal efetivamente fechou (uma única vez). */
  onClose?: () => void;
}

const CLOSE_ANIMATION_MS = 170;

export class Modal {
  private backdrop!: HTMLDivElement;
  private windowEl!: HTMLDivElement;
  private iconEl!: HTMLSpanElement;
  private titleEl!: HTMLHeadingElement;
  private subtitleEl!: HTMLParagraphElement;
  private subtitleIconEl!: HTMLSpanElement;
  private subtitleTextEl!: HTMLSpanElement;
  private headerEl!: HTMLElement;
  private bodyEl!: HTMLDivElement;
  private closeBtn!: HTMLButtonElement;

  private closeTimer: number | null = null;
  private onCloseCallback: (() => void) | null = null;

  mount(container: HTMLElement): void {
    this.backdrop = el("div", "modal-backdrop");
    this.backdrop.setAttribute("role", "presentation");
    this.backdrop.hidden = true;

    this.windowEl = el("div", "modal-window");
    this.windowEl.setAttribute("role", "dialog");
    this.windowEl.setAttribute("aria-modal", "true");

    // Cabeçalho: medalhão de ícone + título/subtítulo + botão fechar (X).
    this.headerEl = el("header", "modal-header");
    const medallion = el("span", "modal-medallion");
    this.iconEl = el("span", "hud-icon modal-icon");
    this.iconEl.setAttribute("aria-hidden", "true");
    medallion.appendChild(this.iconEl);
    this.headerEl.appendChild(medallion);

    const titleBox = el("div", "modal-title-box");
    this.titleEl = el("h2", "modal-title", "");
    this.subtitleEl = el("p", "modal-subtitle");
    this.subtitleEl.hidden = true;
    this.subtitleIconEl = el("span", "hud-icon modal-subtitle-icon");
    this.subtitleIconEl.setAttribute("aria-hidden", "true");
    this.subtitleTextEl = el("span");
    this.subtitleEl.appendChild(this.subtitleIconEl);
    this.subtitleEl.appendChild(this.subtitleTextEl);
    titleBox.appendChild(this.titleEl);
    titleBox.appendChild(this.subtitleEl);
    this.headerEl.appendChild(titleBox);

    this.closeBtn = el("button", "modal-close") as HTMLButtonElement;
    this.closeBtn.type = "button";
    this.closeBtn.setAttribute("aria-label", strings.common.close);
    this.closeBtn.title = strings.common.close;
    this.closeBtn.innerHTML = icons.x;
    this.closeBtn.addEventListener("click", () => this.close());
    this.headerEl.appendChild(this.closeBtn);

    this.windowEl.appendChild(this.headerEl);

    // Separador decorativo (pontilhado costurado, remete a caderno de receitas).
    this.windowEl.appendChild(el("div", "modal-seam"));

    this.bodyEl = el("div", "modal-body");
    this.windowEl.appendChild(this.bodyEl);

    this.backdrop.appendChild(this.windowEl);
    // Clique no fundo escuro fecha (clique dentro da janela não vaza).
    this.backdrop.addEventListener("pointerdown", e => {
      if (e.target === this.backdrop) this.close();
    });
    container.appendChild(this.backdrop);
  }

  get isOpen(): boolean {
    return !this.backdrop.hidden;
  }

  /** Corpo do modal — os painéis montam/atualizam seu conteúdo aqui. */
  get body(): HTMLElement {
    return this.bodyEl;
  }

  /** Abre (ou reconfigura) o modal. Conteúdo anterior do corpo é mantido. */
  open(options: ModalOptions): void {
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.onCloseCallback = options.onClose ?? null;

    this.titleEl.textContent = options.title;
    this.iconEl.innerHTML = options.icon ?? icons.paw;
    if (options.subtitle) {
      this.setSubtitle(options.subtitle, options.subtitleIcon);
    } else {
      this.subtitleEl.hidden = true;
    }
    this.windowEl.style.maxWidth = `${options.width ?? 560}px`;

    const wasClosed = this.backdrop.hidden;
    this.backdrop.hidden = false;
    if (wasClosed) {
      // Reinicia a animação de entrada mesmo em reaberturas rápidas.
      this.backdrop.classList.remove("closing");
      this.windowEl.classList.remove("closing");
      void this.windowEl.offsetWidth;
      this.backdrop.classList.add("open");
      this.windowEl.classList.add("open");
    }
    this.closeBtn.focus({ preventScroll: true });
  }

  /**
   * Trio comum de abertura dos painéis de modal (GuestPanel/BuildPanel/HotelTab):
   * open + scroll do corpo ao topo + primeiro render.
   */
  openPanel(options: ModalOptions, refresh: () => void): void {
    this.open(options);
    this.bodyEl.scrollTop = 0;
    refresh();
  }

  /** Atualiza a linha pequena sob o título sem reabrir o modal. */
  setSubtitle(text: string | null, icon?: string): void {
    if (!text) {
      if (text === null) this.subtitleEl.hidden = true;
      return;
    }
    if (this.backdrop.hidden) return;
    this.subtitleTextEl.textContent = text;
    if (icon) {
      this.subtitleIconEl.innerHTML = icon;
      this.subtitleIconEl.hidden = false;
    } else {
      this.subtitleIconEl.hidden = true;
    }
    this.subtitleEl.hidden = false;
  }

  /**
   * Avisa que o conteúdo do corpo mudou (painéis chamam a cada refresh).
   * Liga/desliga o fade de scroll: o corte no fim da lista acontece entre
   * elementos, nunca sobre texto.
   */
  noteContentChanged(): void {
    if (this.backdrop.hidden) return;
    const scrollable = this.bodyEl.scrollHeight > this.bodyEl.clientHeight + 4;
    this.bodyEl.classList.toggle("scrollable", scrollable);
  }

  /** Fecha com animação curta; onClose dispara uma única vez ao terminar. */
  close(): void {
    if (this.backdrop.hidden) return;
    const done = (): void => {
      this.backdrop.hidden = true;
      this.backdrop.classList.remove("open", "closing");
      this.windowEl.classList.remove("open", "closing");
      const cb = this.onCloseCallback;
      this.onCloseCallback = null;
      cb?.();
    };
    this.backdrop.classList.add("closing");
    this.windowEl.classList.add("closing");
    this.closeTimer = window.setTimeout(done, CLOSE_ANIMATION_MS);
  }

  /** Fecha imediatamente, sem animação nem callback (teardown). */
  discard(): void {
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.onCloseCallback = null;
    this.backdrop.hidden = true;
    this.backdrop.classList.remove("open", "closing");
    this.windowEl.classList.remove("open", "closing");
  }
}
