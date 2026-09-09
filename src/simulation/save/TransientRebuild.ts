// TransientRebuild — §14: AÇÕES TRANSITÓRIAS NO LOAD (Foundation v0.2).
// ÚNICA implementação das regras de reconstrução do estado transitório dos
// gatos: um gato salvo viajando/interagindo só mantém a ação se o alvo ainda
// existir e estiver LIVRE — nesse caso a reserva é reconstruída; caso
// contrário o gato volta para "deciding". Nunca carregar estado impossível.
//
// Recebe o Hotel (determinístico, já reconstruído do save) e aplica as
// reservas direto — os testes usam um Hotel real de createInitialLayout.
// Referências de sala inválidas NÃO chegam aqui: validateInvariants rejeita
// o save na fronteira, antes de rebuildTransientCats rodar.

import type { CatState } from "../../types/game";
import type { Hotel } from "../Hotel";

/**
 * Reconstrói o estado transitório de todos os gatos carregados, MUTANDO cada
 * CatState (reset/reset de timer é feito pelo caller) e o mapa de reservas do
 * Hotel. A ordem do array importa: dois gatos com o mesmo actionTargetId →
 * o segundo reseta (a reserva é do primeiro), como no jogo ao vivo.
 */
export function rebuildTransientCats(cats: CatState[], hotel: Hotel): void {
  for (const cat of cats) {
    let resetAction = false;
    if (cat.movement) {
      const targetRoom = hotel.getRoom(cat.movement.toRoomId);
      if (!targetRoom) {
        resetAction = true;
      } else if (cat.actionTargetId) {
        const found = hotel.findFurniture(cat.actionTargetId);
        if (!found || !hotel.isFree(cat.actionTargetId)) resetAction = true;
        else hotel.reserve(cat.actionTargetId, cat.id);
      }
      if (!resetAction) {
        // Recomputa o tempo restante do progresso salvo (duração é total da rota).
        cat.actionTimeRemaining = cat.movement.durationSeconds * (1 - cat.movement.progress);
      }
    } else if (cat.actionTargetId) {
      const found = hotel.findFurniture(cat.actionTargetId);
      if (!found || !hotel.isFree(cat.actionTargetId)) resetAction = true;
      else hotel.reserve(cat.actionTargetId, cat.id);
    }
    if (resetAction) {
      cat.currentAction = "idle";
      cat.actionPhase = "deciding";
      cat.actionTargetId = null;
      cat.navPointId = null;
      cat.movement = null;
      cat.actionTimeRemaining = 0;
    }
  }
}
