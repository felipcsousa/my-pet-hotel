// Personalidades dos gatos (TDD §10-11, GRD §28).
// Personalidade é DATA, nunca subclasse. Multiplicadores aplicam-se aos scores de ação.

import type { PersonalityDefinition, PersonalityId } from "../types/game";

export const personalities: Record<PersonalityId, PersonalityDefinition> = {
  lazy: {
    id: "lazy",
    label: "Preguiçoso",
    eatMultiplier: 1,
    sleepMultiplier: 1.5,
    playMultiplier: 0.7,
    hideMultiplier: 1,
    commonAreaMultiplier: 0.8,
    stressSensitivity: 0.8
  },
  playful: {
    id: "playful",
    label: "Brincalhão",
    eatMultiplier: 1,
    sleepMultiplier: 0.8,
    playMultiplier: 1.6,
    hideMultiplier: 1,
    commonAreaMultiplier: 1.2,
    stressSensitivity: 1.0
  },
  shy: {
    id: "shy",
    label: "Tímido",
    eatMultiplier: 1,
    sleepMultiplier: 1,
    playMultiplier: 0.9,
    hideMultiplier: 1.6,
    commonAreaMultiplier: 0.5,
    stressSensitivity: 1.4
  },
  curious: {
    id: "curious",
    label: "Curioso",
    eatMultiplier: 1,
    sleepMultiplier: 1,
    playMultiplier: 1.2,
    hideMultiplier: 1,
    commonAreaMultiplier: 1.1,
    stressSensitivity: 0.9
  },
  social: {
    id: "social",
    label: "Sociável",
    eatMultiplier: 1,
    sleepMultiplier: 1,
    playMultiplier: 1.1,
    hideMultiplier: 0.9,
    commonAreaMultiplier: 1.6,
    stressSensitivity: 1.1
  },
  independent: {
    id: "independent",
    label: "Independente",
    eatMultiplier: 1,
    sleepMultiplier: 1.1,
    playMultiplier: 0.9,
    hideMultiplier: 1.1,
    commonAreaMultiplier: 0.5,
    stressSensitivity: 0.9
  }
};

export const personalityList: PersonalityDefinition[] = Object.values(personalities);

export function getPersonality(id: PersonalityId): PersonalityDefinition {
  return personalities[id];
}

/**
 * Preferência de cada personalidade pelos atributos do quarto (comfort/fun/calm).
 * Usada para calcular personalityFit na satisfação (GRD §35) e o mismatch de
 * ambiente no stress (TDD §13). Pesos são tuning livre, exceto onde o TDD fixa.
 */
export const personalityRoomPreferences: Record<
  PersonalityId,
  { comfort: number; fun: number; calm: number }
> = {
  lazy: { comfort: 1, fun: 0, calm: 0.4 },
  playful: { comfort: 0, fun: 1, calm: 0 },
  shy: { comfort: 0.3, fun: 0, calm: 1 },
  curious: { comfort: 0.1, fun: 0.8, calm: 0 },
  social: { comfort: 0.3, fun: 0.5, calm: 0 },
  independent: { comfort: 0.2, fun: 0, calm: 0.8 }
};
