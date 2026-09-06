// Relógio do jogo (TDD §55-57): dia, tempo normalizado e velocidade 0|1|2.
// A simulação escala dt pela velocidade; pause = velocidade 0.

import type { GameSpeed } from "../types/game";
import { balance } from "../data/balance";

export class GameClock {
  /** Dia atual (começa em 1). */
  day = 1;
  /** 0 = início do dia, ~1 = fim do dia. */
  normalizedDayTime = 0;
  speed: GameSpeed = 1;

  /**
   * Avança o relógio em dtSeconds (já escalado pela velocidade).
   * Retorna quantos dias completos se passaram (0 ou mais).
   */
  advance(dtSeconds: number): number {
    if (dtSeconds <= 0) return 0;
    let t = this.normalizedDayTime + dtSeconds / balance.dayDurationSeconds;
    let days = 0;
    while (t >= 1) {
      t -= 1;
      days += 1;
    }
    this.normalizedDayTime = t;
    this.day += days;
    return days;
  }

  /** Pula para o fim do dia atual; retorna dias decorridos (usado por debugEndDay). */
  skipToEndOfDay(): number {
    const remainingSeconds = (1 - this.normalizedDayTime) * balance.dayDurationSeconds;
    return this.advance(remainingSeconds + 0.001);
  }
}
