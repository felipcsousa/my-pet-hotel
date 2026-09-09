// production — receitas do v0.3 (GRD §22-23, §27): a sala produtiva fabrica
// recursos em TEMPO-DE-JOGO (nada de timer real). A fila e o inventário vivem
// na simulação; aqui só fica o dado estático das receitas.

import type { RecipeId, ResourceId, RoomTypeId } from "../types/game";

export interface Recipe {
  id: RecipeId;
  /** Sala produtiva que executa a receita. */
  roomTypeId: RoomTypeId;
  /** Recurso produzido. */
  output: ResourceId;
  /** Duração em segundos-DE-JOGO (2× acelera; pause pausa — GRD §27). */
  durationGameSeconds: number;
  label: string;
}

export const recipes: Record<RecipeId, Recipe> = {
  meal: {
    id: "meal",
    roomTypeId: "kitchen",
    output: "meal",
    durationGameSeconds: 30,
    label: "Refeição"
  },
  linen: {
    id: "linen",
    roomTypeId: "laundry",
    output: "linen",
    durationGameSeconds: 45,
    label: "Lençol Limpo"
  }
};

export function getRecipe(id: RecipeId): Recipe {
  return recipes[id];
}
