// requests — pedidos opcionais dos hóspedes (GRD v0.3 §36-37): reforçam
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
    bonusMoney: 45,
    bonusRep: 5
  },
  "room-service": {
    id: "room-service",
    label: "Room Service",
    resource: "meal",
    resourceAmount: 1,
    furnitureCategory: null,
    bonusMoney: 30,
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

/** Mapeamento personalidade → pedido preferido (GRD §37). */
export const personalityRequestMap: Partial<Record<PersonalityId, RequestTemplateId>> = {
  lazy: "fresh-bedding",
  social: "room-service",
  shy: "cozy-hideout"
};

export function getRequestTemplate(id: RequestTemplateId): RequestTemplate {
  return requestTemplates[id];
}
