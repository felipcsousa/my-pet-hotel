// dom.ts — helpers mínimos de DOM + tipos compartilhados da UI (GRD §98: DOM puro,
// sem framework). Inclui o sistema de toasts para feedback de comandos (TDD §95-96).

import type { Result, RoomInstanceId, RoomTypeId } from "../types/game";
import { audio } from "../audio/AudioService";
import { dotsAria, reasonText } from "./strings";

// --- tipos compartilhados entre GameApp e painéis -----------------------------

export type TabId = "guests" | "build" | "hotel";
export type ToastKind = "info" | "success" | "error";

/** Ações que os painéis pedem para o GameApp executar (a UI nunca muta estado). */
export interface UiHooks {
  /** null fecha o modal/aba ativo. */
  showTab(tab: TabId | null): void;
  /**
   * Pedido de fechamento vindo do modal `tab`. O GameApp ignora se outra aba
   * assumiu o lugar — o onClose de um modal animando NUNCA fecha o modal
   * que abriu em seguida (corrida de callbacks de 170ms da animação).
   */
  closeTab(tab: TabId): void;
  selectCat(catId: string | null): void;
  selectRoom(roomId: RoomInstanceId | null): void;
  /** Informa a cena Phaser que uma sala entrou (ou saiu) do modo construção. */
  setBuildRoom(roomId: RoomInstanceId | null): void;
  /** Abre a aba Construir já com a sala selecionada (fluxo "Editar sala"). */
  openBuildFor(roomId: RoomInstanceId): void;
  /** v0.3 §49: entra/sai do modo de posicionamento no mundo (ghost). */
  startPlacement(typeId: RoomTypeId | null): void;
  toast(message: string, kind?: ToastKind): void;
}

// --- criação de elementos -------------------------------------------------------

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function clearChildren(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Botão com sfx de clique embutido (o áudio em si é responsabilidade do GameApp). */
export function button(label: string, className = "btn"): HTMLButtonElement {
  const b = el("button", className, label);
  b.type = "button";
  return b;
}

/** Ícone SVG decorativo (os containers carregam o aria). */
export function iconSpan(svgMarkup: string, className = "hud-icon"): HTMLSpanElement {
  const span = el("span", className);
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = svgMarkup;
  return span;
}

/** Sprite de gato (pixel-art) como avatar — o CSS cuida do pixelated. */
export function catAvatar(visualId: string, className = "cat-avatar"): HTMLImageElement {
  const img = el("img", className);
  img.src = `/assets/cats/${visualId}/idle_1.png`;
  img.alt = "";
  img.draggable = false;
  img.setAttribute("aria-hidden", "true");
  return img;
}

/** Imagem de móvel do catálogo (public/assets/furniture/<assetKey>.png). */
export function furnitureImage(assetKey: string, className = "furniture-img"): HTMLImageElement {
  const img = el("img", className);
  img.src = `/assets/furniture/${assetKey}.png`;
  img.alt = "";
  img.draggable = false;
  img.setAttribute("aria-hidden", "true");
  return img;
}

// --- bolinhas de necessidade (GRD §79: nunca números crus) -------------------------

export interface NeedDots {
  root: HTMLDivElement;
  /** value 0–100 → 0–5 bolinhas preenchidas. */
  set(value: number): void;
}

/**
 * Bolinhas ●●●○○. O preenchimento (forma) carrega a informação — não depende
 * só de cor (GRD §123). Inclui texto acessível escondido.
 */
export function createNeedDots(ariaLabel: string, srText: string): NeedDots {
  const root = el("div", "need-dots");
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", ariaLabel);
  const dots: HTMLSpanElement[] = [];
  for (let i = 0; i < 5; i++) {
    const dot = el("span", "need-dot");
    dot.setAttribute("aria-hidden", "true");
    dots.push(dot);
    root.appendChild(dot);
  }
  const sr = el("span", "sr-only");
  root.appendChild(sr);

  const set = (value: number): void => {
    const filled = Math.max(0, Math.min(5, Math.round(value / 20)));
    for (let i = 0; i < dots.length; i++) {
      dots[i].classList.toggle("full", i < filled);
    }
    sr.textContent = `${srText} — ${dotsAria(filled)}`;
  };
  return { root, set };
}

// --- toasts --------------------------------------------------------------------------

let toastLayer: HTMLDivElement | null = null;

function ensureToastLayer(): HTMLDivElement {
  if (toastLayer && toastLayer.isConnected) return toastLayer;
  toastLayer = el("div", "toast-layer");
  toastLayer.setAttribute("aria-live", "polite");
  document.body.appendChild(toastLayer);
  return toastLayer;
}

/** Mostra um aviso flutuante que desaparece sozinho. */
export function toast(message: string, kind: ToastKind = "info"): void {
  const layer = ensureToastLayer();
  const node = el("div", `toast toast-${kind}`, message);
  node.setAttribute("role", "status");
  layer.appendChild(node);
  // Força reflow para a animação de entrada rodar.
  void node.offsetWidth;
  node.classList.add("visible");
  window.setTimeout(() => {
    node.classList.remove("visible");
    window.setTimeout(() => node.remove(), 250);
  }, 3200);
  while (layer.children.length > 3) layer.removeChild(layer.firstChild as ChildNode);
}

// --- dirty-key de painéis (§24: assinatura de valores → skip de render) -------

/** Junta valores numa chave de assinatura ("a|b|c"); null/undefined viram "". */
export function signature(
  ...parts: Array<string | number | boolean | null | undefined>
): string {
  return parts.map(p => (p === null || p === undefined ? "" : String(p))).join("|");
}

/**
 * Dirty-key de um painel ou seção: changed(key) devolve true só quando a chave
 * muda (a primeira chamada SEMPRE renderiza); reset() força o próximo changed
 * a renderizar — painel ficou visível, seleção trocou, passo reabriu.
 */
export class Keyed {
  private lastKey: string | null = null;

  changed(key: string): boolean {
    if (key === this.lastKey) return false;
    this.lastKey = key;
    return true;
  }

  reset(): void {
    this.lastKey = null;
  }
}

// --- política única de Result (TDD §95-96) ---------------------------------------------

export interface HandleResultOptions {
  /** Roda apenas quando result.ok (sfx de sucesso, limpeza de estado local). */
  onSuccess?: () => void;
  /** Toast verde de sucesso (opcional — alguns comandos feedback via evento). */
  successMessage?: string;
}

/**
 * Trata o Result de um comando da simulação num lugar só:
 * ok ⇒ onSuccess() + toast de sucesso (quando informado);
 * !ok ⇒ sfx de erro + toast vermelho com o reason traduzido (strings.ts).
 */
export function handleResult(result: Result, opts: HandleResultOptions = {}): void {
  if (result.ok) {
    opts.onSuccess?.();
    if (opts.successMessage !== undefined) toast(opts.successMessage, "success");
    return;
  }
  audio.playSfx("error");
  toast(reasonText(result.reason), "error");
}
