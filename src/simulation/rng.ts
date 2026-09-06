// RNG injetável + helpers numéricos (GRD §104: permitir seed no debug; TDD §23).
// Nenhuma dependência externa — mulberry32 é suficiente para o MVP.

/** Gerador de números aleatórios: retorna valores em [0, 1). */
export type Rng = () => number;

/** PRNG determinístico — use quando precisar reproduzir um bug (seed no debug). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Float em [min, max). */
export function range(rng: Rng, min: number, max: number): number {
  return rng() * (max - min) + min;
}

/** Inteiro inclusivo entre min e max. */
export function int(rng: Rng, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
