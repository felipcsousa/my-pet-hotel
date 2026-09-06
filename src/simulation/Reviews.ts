// Reviews: frases PRÉ-ESCRITAS por faixa de estrelas (GRD §36), com variação
// por personalidade e pela necessidade que mais pesou na estadia. Nada de
// geração procedural — só seleção de templates prontos + substituição de {name}.

import type { CatState, PersonalityId } from "../types/game";
import type { Stars } from "./Economy";
import { pick, type Rng } from "./rng";

/** A necessidade que mais pesou (menor "conforto" 0-100 no checkout). */
export type ReviewNeed = "hunger" | "energy" | "fun" | "stress" | "home";

const REVIEW_TEMPLATES: Record<Stars, readonly string[]> = {
  5: [
    "{name} adorou cada segundo no hotel. Nota máxima!",
    "{name} ronronou de satisfação a estadia inteira.",
    "{name} já quer marcar a próxima visita. Hotel cinco patas!"
  ],
  4: [
    "{name} passou dias muito agradáveis por aqui.",
    "{name} aprovou o hotel, com pequenas ressalvas.",
    "{name} descansou e se divertiu bastante."
  ],
  3: [
    "{name} achou a estadia ok, mas sentiu que faltou alguma coisa.",
    "{name} se hospedou sem grandes emoções.",
    "{name} gostaria de mais opções de brincadeira."
  ],
  2: [
    "{name} passou alguns apertos durante a estadia.",
    "{name} gostaria de um lugar um pouco mais tranquilo.",
    "{name} não ficou muito satisfeito com o quarto."
  ],
  1: [
    "{name} não teve uma boa experiência. Miado de reprovação!",
    "{name} passou necessidade. O hotel precisa melhorar.",
    "{name} fugiu assim que pôde. Que vergonha!"
  ]
};

/** Camadas específicas: o que o gato sentiu, dito no jeitinho dele. */
const NEED_TEMPLATES: Record<ReviewNeed, Partial<Record<Stars, readonly string[]>>> = {
  hunger: {
    2: ["{name} sentiu falta de uma tigela cheia no meio da tarde."],
    1: ["{name} passou fome. Uma tigela sempre carregada resolve isso."]
  },
  energy: {
    3: ["{name} queria um lugar ainda mais macio para cochilar."],
    2: ["{name} não conseguiu descansar direito. Uma cama melhor ajudaria."]
  },
  fun: {
    3: ["{name} achou que faltou brinquedo para se distrair."],
    2: ["{name} passou tédio. Um brinquedo novo mudaria tudo."]
  },
  stress: {
    3: ["{name} gostaria de um cantinho mais calmo no hotel."],
    2: ["{name} ficou nervoso e queria um esconderijo à altura."],
    1: ["{name} passou a estadia inteira escondido de tanto estresse."]
  },
  home: {}
};

/** Camada de personalidade: o "jeitinho" aparece mesmo sem queixa. */
const PERSONALITY_TEMPLATES: Partial<Record<PersonalityId, Partial<Record<Stars, readonly string[]>>>> = {
  lazy: {
    5: ["{name} dormiu como um rei e aprovou cada almofada do hotel."],
    4: ["{name} avaliou as camas com rigor e aprovou."]
  },
  playful: {
    5: ["{name} brincou sem parar e amou os brinquedos do hotel."],
    3: ["{name} queria mais brinquedos para gastar a energia."]
  },
  shy: {
    4: ["{name} achou o hotel quietinho do jeito que gosta."],
    2: ["{name} queria um esconderijo para chamar de seu."]
  },
  curious: {
    5: ["{name} explorou cada canto e aprovou o que encontrou."],
    3: ["{name} terminou os cantos para explorar muito rápido."]
  },
  social: {
    5: ["{name} fez amigos na área comum e não queria ir embora."],
    3: ["{name} sentiu falta de companhia na área comum."]
  },
  independent: {
    4: ["{name} apreciou ter seu próprio espaço sem interferências."],
    3: ["{name} preferia ter passado mais tempo sozinho."]
  }
};

/** A necessidade que mais pesou na estadia (para a review citar a causa). */
export function dominantUnmetNeed(cat: CatState): ReviewNeed {
  const candidates: Array<[ReviewNeed, number]> = [
    ["hunger", cat.hunger],
    ["energy", 100 - cat.energy],
    ["fun", 100 - cat.fun],
    ["stress", cat.stress]
  ];
  let best: [ReviewNeed, number] = ["home", 0];
  for (const candidate of candidates) {
    if (candidate[1] > best[1]) best = candidate;
  }
  return best[0];
}

/**
 * Escolhe a review: 60% camada de personalidade (se houver), 30% camada de
 * necessidade dominante (se houver), resto faixa genérica — todas pré-escritas.
 */
export function pickReview(
  stars: Stars,
  catName: string,
  rng: Rng,
  hints?: { personality?: PersonalityId; need?: ReviewNeed }
): string {
  const roll = rng();
  let pool: readonly string[] | undefined;
  if (hints?.personality && roll < 0.6) {
    pool = PERSONALITY_TEMPLATES[hints.personality]?.[stars];
  }
  if (!pool && hints?.need && roll < 0.9) {
    pool = NEED_TEMPLATES[hints.need]?.[stars];
  }
  if (!pool) pool = REVIEW_TEMPLATES[stars];
  return pick(rng, pool).replaceAll("{name}", catName);
}
