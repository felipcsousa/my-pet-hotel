// GuestGenerator: ofertas de hóspedes (TDD §50-51, GRD §27-28, §37).
// Nome único do pool, visual aleatório, personalidade aleatória, estadia 1-3 dias.

import type { CatSeed, GuestOffer } from "../types/game";
import { balance } from "../data/balance";
import { catNames, catVisualVariants } from "../data/cats";
import { personalityList } from "../data/personalities";
import { pick, type Rng } from "./rng";

/** Escolhe um nome ainda não usado; recicla o pool se esgotar. Marca como usado. */
export function pickCatName(rng: Rng, usedNames: Set<string>): string {
  const available = catNames.filter(n => !usedNames.has(n));
  const name = pick(rng, available.length > 0 ? available : catNames);
  usedNames.add(name);
  return name;
}

export function generateCatSeed(rng: Rng, usedNames: Set<string>): CatSeed {
  return {
    name: pickCatName(rng, usedNames),
    visualId: pick(rng, catVisualVariants),
    personalityId: pick(rng, personalityList).id
  };
}

export function generateGuestOffer(rng: Rng, usedNames: Set<string>, id: string): GuestOffer {
  return {
    id,
    cat: generateCatSeed(rng, usedNames),
    stayDays: pick(rng, balance.stayDaysOptions),
    basePaymentPerDay: balance.baseStayValuePerDay
  };
}
