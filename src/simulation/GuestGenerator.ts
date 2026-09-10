// GuestGenerator: ofertas de hóspedes (TDD §50-51, GRD §27-28, §37) + reservas
// futuras do v0.3 (GRD §38-39). Nome único do pool, visual aleatório,
// personalidade aleatória, estadia 1-3 dias. Pedidos opcionais vêm do mapa
// personalidade → pedido (data/requests.ts) — preferências, nunca exigências.

import type { CatRequest, CatSeed, FutureReservation, GuestOffer } from "../types/game";
import { balance } from "../data/balance";
import { catNames, catVisualVariants } from "../data/cats";
import { personalityList } from "../data/personalities";
import { personalityRequestMap } from "../data/requests";
import { quoteOfferPayment } from "./Economy";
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

/** Pedido pela personalidade (null quando não há mapeamento). */
export function requestForPersonality(personalityId: CatSeed["personalityId"]): CatRequest | null {
  const templateId = personalityRequestMap[personalityId];
  return templateId ? { templateId, fulfilled: false } : null;
}

export function generateGuestOffer(rng: Rng, usedNames: Set<string>, id: string): GuestOffer {
  const cat = generateCatSeed(rng, usedNames);
  const stayDays = pick(rng, balance.stayDaysOptions);
  return {
    id,
    cat,
    stayDays,
    basePaymentPerDay: quoteOfferPayment(stayDays, cat.personalityId),
    request: requestForPersonality(cat.personalityId)
  };
}

/** Reserva futura ("chegando amanhã") — mesma semente e preço, com dia de chegada. */
export function generateFutureReservation(
  rng: Rng,
  usedNames: Set<string>,
  id: string,
  etaDay: number
): FutureReservation {
  const seed = generateCatSeed(rng, usedNames);
  const stayDays = pick(rng, balance.stayDaysOptions);
  return {
    id,
    seed,
    stayDays,
    basePaymentPerDay: quoteOfferPayment(stayDays, seed.personalityId),
    request: requestForPersonality(seed.personalityId),
    etaDay
  };
}
