# CAT HOTEL

## MVP Technical Design Document — v0.1

**Status:** Pré-implementação
**Base:** GRD MVP v0.1
**Objetivo:** Definir arquitetura, módulos, modelos, algoritmos, fluxo de dados e ordem de implementação
**Stack:** Phaser + TypeScript + Vite + HTML/CSS
**Runtime inicial:** Browser

---

# 1. PRINCÍPIOS TÉCNICOS

O MVP seguirá cinco princípios.

## 1. Simples antes de genérico

Resolver o problema atual.

Não construir framework para funcionalidades hipotéticas.

---

## 2. Simulation separada de rendering

Sprites não são game state.

Phaser representa o jogo.

TypeScript mantém as regras.

---

## 3. Data-driven onde realmente ajuda

Balanceamento e conteúdo devem ser fáceis de editar.

---

## 4. Determinismo suficiente para testes

A maior parte da simulação deve funcionar fora do Phaser.

---

## 5. Coding-agent friendly

Preferir:

* arquivos pequenos;
* tipos explícitos;
* funções puras;
* nomes claros;
* baixo acoplamento;
* poucos packages.

---

# 2. STACK

## Runtime

Phaser.

## Language

TypeScript em strict mode.

## Build

Vite.

## UI

HTML/CSS.

## Unit tests

Vitest.

## Formatting

Prettier.

## Linting

ESLint somente se não aumentar excessivamente configuração.

---

# 3. DEPENDÊNCIAS

Dependências runtime inicialmente:

```text
phaser
```

Dependências development:

```text
typescript
vite
vitest
```

Adicionar outras apenas quando houver problema real.

---

# 4. PROJECT STRUCTURE

```text
cat-hotel/

├── public/
│   └── assets/
│       ├── cats/
│       ├── furniture/
│       ├── rooms/
│       ├── ui/
│       ├── audio/
│       └── music/
│
├── src/
│   ├── game/
│   │   ├── BootScene.ts
│   │   ├── GameScene.ts
│   │   ├── CatView.ts
│   │   ├── RoomView.ts
│   │   └── FurnitureView.ts
│   │
│   ├── simulation/
│   │   ├── GameSimulation.ts
│   │   ├── Cat.ts
│   │   ├── Room.ts
│   │   ├── Hotel.ts
│   │   ├── Caretaker.ts
│   │   ├── CatDecision.ts
│   │   └── GameClock.ts
│   │
│   ├── data/
│   │   ├── personalities.ts
│   │   ├── cats.ts
│   │   ├── furniture.ts
│   │   ├── rooms.ts
│   │   └── balance.ts
│   │
│   ├── ui/
│   │   ├── HUD.ts
│   │   ├── CatPanel.ts
│   │   ├── GuestPanel.ts
│   │   ├── RoomPanel.ts
│   │   └── BuildPanel.ts
│   │
│   ├── save/
│   │   └── SaveGame.ts
│   │
│   ├── debug/
│   │   └── DebugPanel.ts
│   │
│   ├── types/
│   │   └── game.ts
│   │
│   └── main.ts
│
├── tests/
│   ├── Cat.test.ts
│   ├── CatDecision.test.ts
│   ├── Economy.test.ts
│   └── SaveGame.test.ts
│
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

# 5. SOURCE OF TRUTH

`GameSimulation` é a fonte principal do estado.

Exemplo conceitual:

```ts
class GameSimulation {
  day: number;
  money: number;
  reputation: number;

  cats: Cat[];
  hotel: Hotel;
  caretaker?: Caretaker;

  update(dt: number): void;
}
```

Phaser nunca deve possuir valores paralelos para:

* money;
* hunger;
* reputation;
* satisfaction.

---

# 6. GAME LOOP

Phaser roda em seu frame rate normal.

Simulation utiliza accumulator.

Conceito:

```ts
const SIMULATION_STEP = 0.2;
```

Equivale aproximadamente a:

**5 ticks por segundo.**

---

# 7. FIXED-STEP SIMULATION

Pseudoimplementação:

```ts
accumulator += deltaSeconds;

while (accumulator >= SIMULATION_STEP) {
  simulation.update(SIMULATION_STEP);
  accumulator -= SIMULATION_STEP;
}
```

Benefícios:

* comportamento mais previsível;
* testes melhores;
* independência de FPS.

---

# 8. CAT STATE

```ts
export interface CatState {
  id: string;
  name: string;
  visualId: string;

  personalityId: PersonalityId;

  hunger: number;
  energy: number;
  fun: number;
  stress: number;
  satisfaction: number;

  roomId: string;

  currentAction: CatActionType;
  actionTargetId: string | null;

  actionTimeRemaining: number;
}
```

---

# 9. CAT RUNTIME

Pode existir classe simples:

```ts
class Cat {
  constructor(public state: CatState) {}

  update(dt: number, context: CatContext): void;
}
```

Não criar inheritance tree.

Não criar:

```text
LazyCat extends BaseCat
```

Personalidade é data.

---

# 10. PERSONALITY

```ts
export interface PersonalityDefinition {
  id: PersonalityId;
  label: string;

  eatMultiplier: number;
  sleepMultiplier: number;
  playMultiplier: number;
  hideMultiplier: number;
  commonAreaMultiplier: number;

  stressSensitivity: number;
}
```

---

# 11. PERSONALITY DATA

Exemplo:

```ts
export const lazyPersonality: PersonalityDefinition = {
  id: "lazy",
  label: "Lazy",

  eatMultiplier: 1,
  sleepMultiplier: 1.5,
  playMultiplier: 0.7,
  hideMultiplier: 1,
  commonAreaMultiplier: 0.8,

  stressSensitivity: 0.8
};
```

---

# 12. NEEDS UPDATE

Valores devem utilizar `balance.ts`.

Conceito:

```ts
state.hunger += balance.hungerIncrease * dt;
state.energy -= balance.energyDrain * dt;
state.fun -= balance.funDrain * dt;
```

Clamp:

```text
0–100
```

---

# 13. STRESS CALCULATION

Stress não precisa ser fisicamente simulado inicialmente.

Pode convergir para target.

Exemplo:

```ts
targetStress =
  hungerPenalty +
  energyPenalty +
  funPenalty +
  hygienePenalty +
  environmentPenalty;
```

Depois:

```ts
stress += (targetStress - stress) * rate * dt;
```

Isso produz mudança gradual.

---

# 14. NEED PENALTIES

Exemplo inicial:

```text
Hunger > 70 → stress contribution
Energy < 30 → stress contribution
Fun < 30 → stress contribution
```

Curvas podem ser lineares inicialmente.

Não precisamos de curves/splines.

---

# 15. SATISFACTION

Satisfaction é calculada/atualizada lentamente.

Conceito:

```ts
targetSatisfaction =
  needScore * 0.50 +
  stressScore * 0.25 +
  personalityFit * 0.15 +
  roomQuality * 0.10;
```

Depois interpolar.

---

# 16. ACTION SYSTEM

Enum:

```ts
type CatActionType =
  | "idle"
  | "wander"
  | "eat"
  | "sleep"
  | "play"
  | "hide"
  | "scratch"
  | "visit-common-area";
```

---

# 17. ACTION SCORING

Função:

```ts
function scoreActions(
  cat: CatState,
  context: CatContext
): ScoredAction[];
```

Ela não executa ações.

Apenas avalia.

---

# 18. EAT SCORE

Conceito:

```ts
eatScore =
  hunger
  * personality.eatMultiplier
  * availability;
```

Se nenhum FOOD disponível:

```text
availability = 0
```

---

# 19. SLEEP SCORE

```ts
sleepScore =
  (100 - energy)
  * personality.sleepMultiplier
  * bedAvailability;
```

---

# 20. PLAY SCORE

```ts
playScore =
  (100 - fun)
  * personality.playMultiplier
  * toyAvailability;
```

---

# 21. HIDE SCORE

```ts
hideScore =
  stress
  * personality.hideMultiplier
  * hideoutAvailability;
```

---

# 22. COMMON AREA SCORE

Baseado em:

* personality;
* fun;
* current stress;
* disponibilidade.

Social possui bônus.

Independent possui penalidade.

---

# 23. RANDOMNESS

Depois:

```ts
score *= rng.range(0.9, 1.1);
```

Randomness nunca deve dominar uma necessidade crítica.

---

# 24. ACTION COOLDOWN

Cat pode manter:

```ts
lastAction: CatActionType;
```

Repetir ação imediatamente aplica multiplicador:

```text
0.6
```

Isso cria variedade.

---

# 25. ACTION DECISION

Decisão ocorre quando:

* gato está idle;
* ação atual terminou;
* target ficou inválido;
* estado crítico exige reavaliação.

Não decidir constantemente.

---

# 26. ACTION EXECUTION

Simulation define:

```text
currentAction
targetId
actionTimeRemaining
```

View observa isso.

---

# 27. MOVEMENT

MVP não usa sistema genérico de pathfinding.

Cada room possui:

```ts
interface NavigationPoint {
  id: string;
  x: number;
  y: number;
}
```

---

# 28. FURNITURE INTERACTION

Cada objeto possui:

```ts
interface InteractionPoint {
  x: number;
  y: number;
}
```

No MVP, preferencialmente 1 ponto por objeto.

---

# 29. RESERVATION

Runtime state:

```ts
interface InteractionReservation {
  furnitureInstanceId: string;
  catId: string;
}
```

Antes de selecionar objeto:

verificar reserva.

---

# 30. ROOM STATE

```ts
interface RoomState {
  id: string;
  unlocked: boolean;

  occupantCatId: string | null;

  furniture: FurnitureInstance[];

  hygiene: number;
}
```

---

# 31. ROOM DEFINITION

```ts
interface RoomDefinition {
  id: string;

  navigationPoints: NavigationPoint[];
  furnitureSlots: FurnitureSlot[];
}
```

Definition é estática.

State é saveable.

---

# 32. FURNITURE SLOT

```ts
interface FurnitureSlot {
  id: string;
  x: number;
  y: number;
  type: "floor" | "wall";
}
```

---

# 33. FURNITURE INSTANCE

```ts
interface FurnitureInstance {
  id: string;
  definitionId: string;
  slotId: string;
}
```

Sem posição arbitrária.

---

# 34. FURNITURE DEFINITION

```ts
interface FurnitureDefinition {
  id: string;
  label: string;

  category:
    | "food"
    | "bed"
    | "toy"
    | "hideout"
    | "scratcher"
    | "decor";

  price: number;

  comfort: number;
  fun: number;
  calm: number;

  interactionEffect?: InteractionEffect;

  assetKey: string;
}
```

---

# 35. INTERACTION EFFECT

```ts
interface InteractionEffect {
  hungerPerSecond?: number;
  energyPerSecond?: number;
  funPerSecond?: number;
  stressPerSecond?: number;
}
```

Isso evita código específico para cada cama.

---

# 36. OBJECT USAGE

Exemplo cama:

```ts
interactionEffect: {
  energyPerSecond: 15
}
```

Brinquedo:

```ts
interactionEffect: {
  funPerSecond: 20
}
```

---

# 37. CAT VIEW

Responsável por:

* Phaser sprite;
* animations;
* position;
* facing;
* tweens;
* shadows;
* feedback FX.

Possui referência:

```ts
catId: string;
```

Não possui lógica própria de necessidade.

---

# 38. CAT VIEW UPDATE

```ts
updateFromState(state: CatState): void
```

Escolhe visual com base em:

```text
currentAction
```

---

# 39. MOVEMENT VIEW

Simulation não precisa simular coordenada com precisão extrema.

Para MVP, `CatView` pode tweenar até `target interaction point`.

A simulação conhece:

> traveling / interacting

mas não precisa calcular cada pixel.

---

# 40. IMPORTANT TRADEOFF

Isso significa que movement é parcialmente presentation state.

Aceitável para MVP porque:

* não temos combate;
* não temos colisão;
* posição exata não afeta regras.

O estado saveable é:

* room;
* current action;

não pixel position.

---

# 41. ROOM VIEW

Responsável por:

* background;
* slot markers;
* furniture sprites;
* room highlighting;
* occupant visualization.

---

# 42. FURNITURE VIEW

Responsável apenas por:

* sprite;
* selection feedback;
* occasional animation.

---

# 43. GAME SCENE

Responsabilidades:

* criar hotel visuals;
* criar CatViews;
* sincronizar state;
* câmera;
* pointer interactions;
* emitir comandos do usuário.

Não calcular economia.

---

# 44. UI ARCHITECTURE

HTML contém:

```html
<div id="game-shell">
  <div id="hud"></div>
  <div id="game-container"></div>
  <div id="side-panel"></div>
  <div id="bottom-nav"></div>
</div>
```

---

# 45. UI MODULES

Cada módulo possui funções explícitas.

Exemplo:

```ts
createHUD()
updateHUD(state)
destroyHUD()
```

Não precisamos de framework de componentes.

---

# 46. UI EVENTS

UI chama funções de controller/game application.

Exemplo:

```ts
game.acceptGuest(guestId);
game.buyFurniture(furnitureId);
game.placeFurniture(roomId, slotId, furnitureId);
```

---

# 47. APPLICATION API

Idealmente criar pequena fachada:

```ts
class GameApp {
  simulation: GameSimulation;

  acceptGuest(...): Result;
  rejectGuest(...): Result;
  placeFurniture(...): Result;   // compra e coloca em uma etapa
  buildRoom(typeId, floor, column): Result;   // CONSTRUIR: verbo canônico de crescimento
  demolishRoom(...): Result;
  hireCaretaker(): Result;
}
```

Nota (revisão v0.3): `unlockRoom` FOI REMOVIDO — não existem salas bloqueadas
pré-colocadas; quartos privativos seguem `privateRoomBuildRequirement(count)`
(data/roomTypes.ts), consultada por simulação e UI.
```

UI não modifica state diretamente.

---

# 48. RESULT TYPE

Opcionalmente simples:

```ts
interface Result {
  ok: boolean;
  reason?: string;
}
```

Evita exceptions para ação inválida normal.

---

# 49. HOTEL

```ts
class Hotel {
  rooms: RoomState[];
}
```

Não criar subclasses.

---

# 50. GUEST GENERATION

Função:

```ts
generateGuest(context): GuestOffer
```

Escolhe:

* nome;
* visual;
* personalidade;
* duração.

---

# 51. GUEST OFFER

```ts
interface GuestOffer {
  id: string;
  cat: CatSeed;
  stayDays: number;
  basePayment: number;
}
```

---

# 52. CHECK-IN

Fluxo:

```text
GuestOffer
↓
player accepts
↓
choose room
↓
CatState created
↓
add to simulation
↓
stayDaysRemaining set
```

---

# 53. CHECKOUT

Quando estadia termina:

1. calcular satisfaction;
2. transformar em stars;
3. calcular revenue;
4. calcular reputation;
5. remover gato;
6. mostrar resultado.

---

# 54. ECONOMY

Funções puras quando possível:

```ts
calculateRating(satisfaction)
calculateRevenue(stay, rating)
calculateReputationGain(rating)
```

Fácil de testar.

---

# 55. GAME CLOCK

```ts
class GameClock {
  day: number;
  normalizedDayTime: number;
  speed: 0 | 1 | 2;
}
```

---

# 56. DAY LENGTH

Config:

```ts
dayDurationSeconds = 300;
```

5 minutos em 1×.

---

# 57. PAUSE

Pause da simulação não precisa pausar UI/camera.

```text
simulation dt = 0
```

---

# 58. STAY DURATION

No final do dia:

```ts
stayDaysRemaining -= 1;
```

Se chega em zero:

checkout queue.

---

# 59. CARETAKER

Classe simples:

```ts
class Caretaker {
  currentTask?: CaretakerTask;

  update(dt, context): void;
}
```

---

# 60. CARETAKER TASKS

```ts
type CaretakerTask =
  | RefillFoodTask
  | CleanRoomTask;
```

Não precisamos inheritance real necessariamente.

Pode ser discriminated union.

---

# 61. TASK PRIORITY

Função simples:

```ts
findHighestPriorityTask(context)
```

Food critical primeiro.

Cleaning depois.

---

# 62. CLEANING

Room hygiene decai com:

```ts
hygiene -= roomUseRate * dt;
```

Caretaker aumenta até:

```text
100
```

---

# 63. MANUAL TASKS

Antes do Caretaker, jogador pode usar botão:

```text
REFILL
CLEAN
```

Ação imediata ou com animação visual curta.

Não precisamos avatar do jogador.

---

# 64. SAVE — REVISADO (quebra controlada v0.3)

Usar `localStorage`.

Key:

```text
cat-hotel-save-v4
```

QUEBRA CONTROLADA (decisão 2026-09): existe UMA versão (v4). Saves ≤ v3 NÃO
migram — descreviam o jogo do unlock de placeholders e do cap global de
hóspedes, que não existem mais. Pré-release, uma quebra limpa vale mais que
mais uma camada de compatibilidade. Payload antigo permanece intacto no
storage; o app inicia um novo jogo com toast explicativo.

---

# 65. SAVE DTO

Nunca serializar classes diretamente.

Criar:

```ts
interface SaveGame {
  version: 4;
  day: number;
  money: number;
  reputation: number;
  rooms: RoomState[];
  cats: CatState[];
  ...
}
```

---

# 66. LOAD

Fluxo:

```text
localStorage
↓
JSON.parse
↓
validate minimum shape
↓
hydrate GameSimulation
```

Não precisamos schema library inicialmente.

---

# 67. CORRUPT SAVE

Se parse falhar:

* não crashar;
* registrar erro;
* oferecer New Game.

---

# 68. AUTOSAVE

Executar após:

* checkout;
* compra;
* room unlock;
* end day.

Debounce se necessário.

---

# 69. DATA FILES

No MVP podemos usar `.ts`.

Exemplo:

```ts
export const furnitureDefinitions = {
  basicBed: {...},
  cardboardBox: {...}
};
```

Não usar JSON obrigatoriamente.

TypeScript oferece type checking melhor.

---

# 70. BALANCE FILE

Centralizar:

```ts
export const balance = {
  startingMoney: 500,
  room3Cost: 450,
  room4Cost: 900,

  hungerRate: ...,
  energyRate: ...,
  funRate: ...,

  reputationLevel2: 100,
  reputationLevel3: 250
};
```

---

# 71. ASSET MANIFEST

Criar chaves estáveis.

```ts
export const assets = {
  cats: {
    orange: "cat-orange",
    black: "cat-black"
  }
};
```

Gameplay nunca usa caminhos diretamente.

---

# 72. PHASER PRELOAD

BootScene carrega manifest.

Não implementar streaming inicialmente.

MVP é pequeno o suficiente para preload.

---

# 73. AUDIO

Service simples:

```ts
class AudioService {
  playSfx(id)
  playMusic(id)
  setMusicVolume(v)
  setSfxVolume(v)
}
```

Pode envolver Phaser Sound.

---

# 74. DEBUG PANEL

HTML simples.

Mostrar:

```text
FPS
Simulation tick
Selected cat
Need values
Current action
Action scores
Room hygiene
Money
Reputation
```

---

# 75. DEBUG ACTION SCORES

Quando gato selecionado:

```text
Eat     72
Sleep   21
Play    84
Hide    12
```

Extremamente importante para tuning da IA.

---

# 76. DEBUG COMMANDS

Implementar botões:

* +$500;
* +50 reputation;
* End Day;
* Spawn Guest;
* Hunger 100;
* Energy 0;
* Fun 0;
* Unlock All Rooms.

---

# 77. TEST STRATEGY

## Unit tests

Simulation.

## Browser/manual

Presentation.

## Automated browser later

Possível, mas não necessário no primeiro milestone.

---

# 78. UNIT TEST — NEEDS

```ts
it("increases hunger over time", ...)
```

---

# 79. UNIT TEST — AI

```ts
it("strongly prefers food at max hunger", ...)
```

---

# 80. UNIT TEST — PERSONALITY

```ts
it("playful cat scores play higher than lazy cat", ...)
```

---

# 81. UNIT TEST — CHECKOUT

```ts
it("five star checkout gives expected reputation", ...)
```

---

# 82. UNIT TEST — SAVE

```ts
it("round-trips save state", ...)
```

---

# 83. PERFORMANCE

Não otimizar prematuramente.

Mas evitar:

* criar objetos por frame;
* recalcular toda IA a 60 FPS;
* DOM updates a cada frame;
* centenas de listeners.

---

# 84. UI UPDATE FREQUENCY

HUD pode atualizar:

* quando state relevante muda;
* ou ~5–10 vezes por segundo.

Não precisa 60 FPS.

---

# 85. CAT VIEW POOLING

Não necessário no MVP.

Criar/destruir 4–20 gatos é barato.

---

# 86. ECS

Não usar.

Número de entidades não justifica complexidade.

---

# 87. PHYSICS

Não usar Arcade Physics inicialmente.

Movement é tween/path simples.

Adicionar somente se surgir necessidade concreta.

---

# 88. STATE MANAGEMENT LIBRARY

Não usar:

* Redux;
* Zustand;
* MobX;
* XState.

`GameSimulation` é suficiente.

---

# 89. REACT

Não usar no MVP.

Se UI se tornar difícil de manter:

reavaliar após vertical slice.

---

# 90. CAPACITOR

Não instalar agora.

Primeiro validar browser/mobile browser.

---

# 91. ELECTRON

Não instalar agora.

Não faz parte do MVP técnico.

---

# 92. RESPONSIVE DESIGN

Target primário:

```text
1280×720 reference
landscape
```

CSS usa:

* flex;
* clamp;
* percentages;
* safe margins.

---

# 93. GAME SCALE

Phaser deve adaptar canvas mantendo gameplay legível.

Câmera revela maior área em telas mais largas quando possível.

Evitar simplesmente esticar.

---

# 94. TOUCH

Pointer abstraction do Phaser permite tratar mouse e touch de forma semelhante.

Nenhuma ação crítica deve depender de:

```text
hover
right click
keyboard
```

---

# 95. ARCHITECTURE RULE

Se encontrarmos código assim:

```ts
catSprite.hunger += 10;
```

está errado.

Deve ser:

```ts
simulation.feedCat(catId);
```

ou alteração equivalente na simulação.

---

# 96. ANOTHER RULE

Se encontrarmos:

```ts
if (cat.name === "Mochi") ...
```

provavelmente está errado.

Características devem vir de definição/state.

---

# 97. DON'T OVER-ABSTRACT

Isto é ruim para o MVP:

```ts
AbstractEntityBehaviorStrategyFactory
```

Prefira:

```ts
scoreCatActions()
```

---

# 98. ERROR HANDLING

Erros de jogador são resultados normais.

Exemplo:

```text
not enough money
room occupied
slot incompatible
```

Não usar exceptions.

Exceptions ficam para estados realmente inesperados.

---

# 99. LOGGING

Durante development:

```ts
console.debug
console.warn
console.error
```

Criar pequeno helper se necessário.

Não instalar logging framework.

---

# 100. FEATURE FLAGS

Não construir sistema genérico.

Constantes simples:

```ts
export const DEBUG = import.meta.env.DEV;
```

suficiente.

---

# 101. FIRST IMPLEMENTATION ORDER

## Step 1

Criar Vite + Phaser + GameScene.

---

## Step 2

Renderizar room.

---

## Step 3

Renderizar um gato.

---

## Step 4

Adicionar `CatState`.

---

## Step 5

Adicionar simulation tick.

---

## Step 6

Adicionar Hunger, Energy, Fun.

---

## Step 7

Adicionar três objetos:

* food;
* bed;
* toy.

---

## Step 8

Implementar action scoring.

---

## Step 9

Fazer gato escolher e utilizar objetos.

---

## Step 10

Adicionar quatro gatos.

---

## Step 11

Adicionar personalities.

---

## Step 12

Criar debug panel.

Neste ponto acontece o primeiro playtest importante.

---

# 102. TECHNICAL MILESTONE ZERO

Não implementar hotel economy antes deste gate.

Critério:

> quatro gatos ficam cinco minutos operando sem erro, usando objetos e demonstrando diferenças perceptíveis.

---

# 103. TECHNICAL MILESTONE ONE

Depois:

* guest offers;
* rooms;
* check-in;
* checkout;
* money.

Gate:

> loop completo funciona sem UI refinada.

---

# 104. TECHNICAL MILESTONE TWO

Depois:

* furniture shop;
* room slots;
* reputation;
* room unlocks.

Gate:

> existe progressão.

---

# 105. TECHNICAL MILESTONE THREE

Depois:

* caretaker;
* hygiene;
* tutorial;
* save.

Gate:

> MVP funcional.

---

# 106. PRESENTATION PASS

Somente depois:

* arte final;
* SFX;
* música;
* particles;
* polish;
* responsive refinement.

---

# 107. AI/CODING AGENT INSTRUCTIONS

Um coding agent trabalhando neste projeto deve:

1. ler GRD antes de adicionar feature;
2. preservar simulation/render separation;
3. não adicionar dependency sem necessidade;
4. adicionar testes quando alterar regras da simulação;
5. manter `balance.ts` como fonte de tuning;
6. não generalizar prematuramente;
7. preservar touch compatibility;
8. não implementar post-MVP features por conveniência.

---

# 108. DEFINITION OF DONE — TASK

Uma task de simulação está pronta quando:

* compila;
* possui comportamento definido;
* possui teste relevante;
* não introduz dependência desnecessária;
* não duplica estado.

---

# 109. DEFINITION OF DONE — VISUAL TASK

Uma task visual está pronta quando:

* aparece corretamente;
* acompanha state;
* não contém regra de gameplay;
* funciona após resize;
* possui asset key estável.

---

# 110. DEFINITION OF DONE — MVP TECHNICAL

MVP técnico está completo quando:

```text
new game
↓
guest appears
↓
guest accepted
↓
room assigned
↓
cat behaves
↓
needs change
↓
furniture matters
↓
stay completes
↓
rating generated
↓
money earned
↓
furniture bought
↓
room unlocked
↓
caretaker hired
↓
reputation level 3
↓
save/reload works
```

Tudo isso deve funcionar em um browser build único.

---

# 111. WHAT WE ARE DELIBERATELY NOT SOLVING

Não resolver agora:

* native packaging;
* Steam;
* native mobile SDK;
* cloud;
* backend;
* account;
* multiplayer;
* procedural art runtime;
* dynamic building;
* generalized pet framework;
* deep relationship simulation;
* modding.

---

# 112. TECHNICAL NORTH STAR

> **O código deve ser simples o suficiente para que um novo desenvolvedor ou coding agent consiga entender o fluxo principal do jogo sem precisar compreender Phaser internamente.**

A simulação deveria ser legível quase como uma descrição do próprio jogo.

---

# 113. FINAL ARCHITECTURE

```text
                 USER
                   │
          ┌────────┴────────┐
          │                 │
       HTML UI          PHASER VIEW
          │                 │
          └──────┬──────────┘
                 │
              GameApp
                 │
          GameSimulation
                 │
      ┌──────────┼───────────┐
      │          │           │
     Cats       Hotel      Economy
      │          │           │
 Personality  Rooms       Reputation
 Actions      Furniture
 Needs
```

`GameSimulation` é a fronteira central.

Phaser pode ser substituído no futuro sem reescrever toda a lógica.

A UI também pode migrar para React posteriormente sem alterar as regras principais.

---

# 114. IMPLEMENTATION PHILOSOPHY

O MVP não deve ser “a arquitetura final do Cat Hotel”.

Deve ser:

> **a menor arquitetura que nos permita descobrir se Cat Hotel merece virar um produto completo.**

Refatoração futura é aceitável.

Complexidade prematura não é.
