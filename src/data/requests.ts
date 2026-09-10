// requests — pedidos opcionais dos hóspedes (): reforçam
// personalidade e dão propósito à produção. São PREFERÊNCIAS com bônus —
// nunca exigência (§34: o base game funciona sem produção).

import type { FurnitureCategory, PersonalityId, RequestTemplateId, ResourceId } from "../types/game";

export interface RequestTemplate {
  id: RequestTemplateId;
  label: string;
  /** Recurso consumido ao atender (null = a exigência é mobília na sala). */
  resource: ResourceId | null;
  resourceAmount: number;
  /** Categoria de móvel que precisa existir na sala do gato. */
  furnitureCategory: FurnitureCategory | null;
  bonusMoney: number;
  bonusRep: number;
}

export const requestTemplates: Record<RequestTemplateId, RequestTemplate> = {
  "fresh-bedding": {
    id: "fresh-bedding",
    label: "Roupa de Cama Fresca",
    resource: "linen",
    resourceAmount: 1,
    furnitureCategory: null,
    // Auditoria de economia (fase 5): a Lavanderia só tem esta demanda
    // (~1/3 dos hóspedes) — o bônus carrega o payback dela.
    bonusMoney: 60,
    bonusRep: 6
  },
  "room-service": {
    id: "room-service",
    label: "Room Service",
    resource: "meal",
    resourceAmount: 1,
    furnitureCategory: null,
    bonusMoney: 40,
    bonusRep: 3
  },
  "cozy-hideout": {
    id: "cozy-hideout",
    label: "Cantinho Aconchegante",
    resource: null,
    resourceAmount: 0,
    furnitureCategory: "hideout",
    bonusMoney: 35,
    bonusRep: 4
  }
};

/**
 * Mapeamento personalidade → pedido preferido (GRD §37): reforça IDENTIDADE —
 * o pedido conta quem o gato é, e a reserva futura expõe a demanda com
 * antecedência para o jogador preparar produção.
 *  - lazy/independent → Fresh Bedding (conforto/quarto impecável → Linen)
 *  - social/playful   → Room Service (convívio e apetite → Meal)
 *  - shy              → Cozy Hideout (pedido AMBIENTAL: mobília, não recurso)
 *  - curious          → sem pedido: a novidade já é a recompensa dele
 *                       (curiosityNoveltyBonus) — não forçamos item produzido.
 */
export const personalityRequestMap: Partial<Record<PersonalityId, RequestTemplateId>> = {
  lazy: "fresh-bedding",
  independent: "fresh-bedding",
  social: "room-service",
  playful: "room-service",
  shy: "cozy-hideout"
};

export function getRequestTemplate(id: RequestTemplateId): RequestTemplate {
  return requestTemplates[id];
}

/**
 * Resumo do bônus do pedido ("+$60 · +6 rep") — UMA fonte para toda a UI
 * (toast do app, card de oferta, painel do gato). Nada de tabela duplicada
 * na camada de apresentação (Issue P8 da auditoria UX).
 */
export function requestBonusSummary(id: RequestTemplateId): string {
  const template = requestTemplates[id];
  return `+$${template.bonusMoney} · +${template.bonusRep} rep`;
}
