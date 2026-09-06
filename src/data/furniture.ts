// Definições de mobília (TDD §34-35, GRD §19-21).
// Os IDs EXATOS aqui são as assetKeys usadas pelo agente de arte — não renomear.

import type { FurnitureDefinition } from "../types/game";

export const furnitureDefinitions: Record<string, FurnitureDefinition> = {
  "bowl-simple": {
    id: "bowl-simple",
    label: "Tigela Simples",
    category: "food",
    price: 50,
    comfort: 0,
    fun: 0,
    calm: 1,
    interactionEffect: { hungerPerSecond: 10 },
    assetKey: "bowl-simple",
    appeal: 1.0,
    unlockLevel: 1
  },
  "bowl-premium": {
    id: "bowl-premium",
    label: "Tigela Premium",
    category: "food",
    price: 90,
    comfort: 0,
    fun: 1,
    calm: 2,
    interactionEffect: { hungerPerSecond: 12 },
    assetKey: "bowl-premium",
    appeal: 1.2,
    unlockLevel: 2
  },
  "bed-cushion": {
    id: "bed-cushion",
    label: "Almofada",
    category: "bed",
    price: 60,
    comfort: 2,
    fun: 0,
    calm: 1,
    interactionEffect: { energyPerSecond: 5 },
    assetKey: "bed-cushion",
    appeal: 0.9,
    unlockLevel: 1
  },
  "bed-basic": {
    id: "bed-basic",
    label: "Cama Básica",
    category: "bed",
    price: 80,
    comfort: 3,
    fun: 0,
    calm: 1,
    interactionEffect: { energyPerSecond: 6 },
    assetKey: "bed-basic",
    appeal: 1.05,
    unlockLevel: 1
  },
  "bed-sofa": {
    id: "bed-sofa",
    label: "Sofá",
    category: "bed",
    price: 140,
    comfort: 5,
    fun: 0,
    calm: 2,
    interactionEffect: { energyPerSecond: 7 },
    assetKey: "bed-sofa",
    appeal: 1.25,
    unlockLevel: 2
  },
  "toy-ball": {
    id: "toy-ball",
    label: "Bolinha",
    category: "toy",
    price: 60,
    comfort: 0,
    fun: 2,
    calm: 0,
    interactionEffect: { funPerSecond: 5 },
    assetKey: "toy-ball",
    appeal: 1.0,
    unlockLevel: 1
  },
  "toy-feather": {
    id: "toy-feather",
    label: "Brinquedo de Pena",
    category: "toy",
    price: 90,
    comfort: 0,
    fun: 3,
    calm: 0,
    interactionEffect: { funPerSecond: 6 },
    assetKey: "toy-feather",
    appeal: 1.25,
    unlockLevel: 2
  },
  "toy-mouse": {
    id: "toy-mouse",
    label: "Ratinho",
    category: "toy",
    price: 75,
    comfort: 0,
    fun: 2,
    calm: 0,
    interactionEffect: { funPerSecond: 5.5 },
    assetKey: "toy-mouse",
    appeal: 1.1,
    unlockLevel: 1
  },
  "hideout-box": {
    id: "hideout-box",
    label: "Caixa de Papelão",
    category: "hideout",
    price: 40,
    comfort: 1,
    fun: 0,
    calm: 3,
    interactionEffect: { stressPerSecond: 8 },
    assetKey: "hideout-box",
    appeal: 1.0,
    unlockLevel: 1
  },
  "hideout-house": {
    id: "hideout-house",
    label: "Casinha",
    category: "hideout",
    price: 130,
    comfort: 2,
    fun: 0,
    calm: 4,
    interactionEffect: { stressPerSecond: 10 },
    assetKey: "hideout-house",
    appeal: 1.2,
    unlockLevel: 2
  },
  "scratcher-small": {
    id: "scratcher-small",
    label: "Arranhador Pequeno",
    category: "scratcher",
    price: 120,
    comfort: 0,
    fun: 2,
    calm: 1,
    interactionEffect: { funPerSecond: 4, stressPerSecond: 3 },
    assetKey: "scratcher-small",
    appeal: 1.0,
    unlockLevel: 1
  },
  "scratcher-tower": {
    id: "scratcher-tower",
    label: "Torre de Arranhador",
    category: "scratcher",
    price: 200,
    comfort: 1,
    fun: 4,
    calm: 2,
    interactionEffect: { funPerSecond: 5, stressPerSecond: 4 },
    assetKey: "scratcher-tower",
    appeal: 1.3,
    unlockLevel: 2
  },
  "decor-rug": {
    id: "decor-rug",
    label: "Tapete",
    category: "decor",
    price: 45,
    comfort: 1,
    fun: 1,
    calm: 1,
    assetKey: "decor-rug",
    unlockLevel: 1
  },
  "decor-plant": {
    id: "decor-plant",
    label: "Planta Segura",
    category: "decor",
    price: 55,
    comfort: 0,
    fun: 0,
    calm: 2,
    assetKey: "decor-plant",
    unlockLevel: 1
  },
  "decor-painting": {
    id: "decor-painting",
    label: "Quadro",
    category: "decor",
    price: 65,
    comfort: 1,
    fun: 0,
    calm: 2,
    assetKey: "decor-painting",
    unlockLevel: 1
  }
};

export const furnitureList: FurnitureDefinition[] = Object.values(furnitureDefinitions);

export function getFurnitureDefinition(id: string): FurnitureDefinition | undefined {
  return furnitureDefinitions[id];
}
