# CAT HOTEL

## Game Requirements Document — MVP (rev. v0.3)

**Status:** Pré-produção → MVP em construção
**Tipo de documento:** Game Requirements Document
**Revisionamento:** este documento era o "MVP v0.1". A onda de domínio v0.3
(**Hotel Builder**) revisou as seções marcadas abaixo — onde houver conflito
com texto antigo, vale a revisão. O código é a verdade operacional; este doc
é a direção.
**Objetivo:** Definir exatamente o que deve ser construído para validar o MVP de Cat Hotel
**Plataforma de desenvolvimento do MVP:** Browser desktop/mobile
**Plataformas comerciais futuras:** Android, iOS e Steam
**Framework:** Phaser + TypeScript
**Build tooling:** Vite
**UI:** HTML/CSS + TypeScript, sem framework de UI no MVP
**Arte:** 2D storybook/sticker, animação low-frame
**Orientação:** Landscape
**Perspectiva:** 2D lateral / dollhouse

---

# 0. REVISÃO v0.3 — HOTEL BUILDER (decisões canônicas atuais)

As decisões abaixo SUBSTITUEM as seções antigas onde conflitarem. Elas são a
direção canônica única do produto (simulação, UI, dados e testes consultam as
mesmas regras — `CONTEXT.md` nomeia os seams).

## 0.1 Construir é o único verbo de crescimento

* O hotel é uma **construção física em grid** (andar × coluna, estilo
  dollhouse/Fallout Shelter) — o jogador constrói salas, não desbloqueia
  placeholders pré-existentes.
* **Não existem dois verbos concorrentes.** O antigo fluxo "desbloquear
  quarto pré-colocado" (§14-15, §68 na redação v0.1) foi REMOVIDO do código
  (`unlockRoom` não existe mais).
* Novo jogo: **exatamente 2 quartos privativos operacionais**. O 3º e o 4º
  quarto são **construídos** pelo jogador.
* Custo e requisito dependem de QUANTOS quartos privativos já existem — regra
  canônica única `privateRoomBuildRequirement(count)` (em `data/roomTypes.ts`),
  consultada pela simulação E pela UI:
  * 3º quarto: Reputação nível 2, $450;
  * 4º quarto: Reputação nível 3, $900;
  * 5º quarto: bloqueado durante o arco MVP (`mvp-room-limit`).

## 0.2 Capacidade nasce dos quartos

* Um quarto privativo acomoda **um gato**. A capacidade do hotel EMERGE dos
  quartos construídos e livres: 2 quartos = 2 hóspedes; 3 = 3; 4 = 4.
* **Não existe cap global de hóspedes** (`maxConcurrentGuests` foi removido).
  "Hotel cheio" significa simplesmente não haver quarto livre.
* Stress tests/debug spawning (§114) vivem fora desse fluxo, como ferramentas
  de desenvolvimento.

## 0.3 Áreas comuns construídas funcionam de verdade

* A visita (`visit-common-area`) escolhe a sala comum por uma regra pura e
  testável — `chooseCommonRoomForCat` (personalidade × atributos da sala ×
  ocupação atual × capacidade, com jitter leve). Nada de "primeira sala
  comum": um Lounge novo e bem equipado **atrai gatos**.

## 0.4 Placement tem uma única regra

* A validação de posicionamento (grid, banda do andar, colisão) é UMA função
  pura (`simulation/placement.ts`) consultada pela simulação (buildRoom) e
  pela view (ghosts do modo Expandir). A view traduz o veredito em visual;
  nunca reinventa a regra. Phaser não é source of truth.

## 0.5 Expansão vertical é pós-arco

* A infraestrutura de andares existe e é mantida (rotas, escadas, fachada),
  mas a expansão para novos andares fica **fora do fluxo do MVP**: a UI só
  oferece "Ampliar hotel" APÓS a conclusão do MVP. O arco é 2→4 quartos nos
  2 andares iniciais.

## 0.6 Debug é gateado

* O DebugPanel (cheats) existe só para desenvolvimento: **build DEV + `?debug=1`**
  na URL. O jogador normal não tem botão de cheats no HUD nem atalho de
  teclado.

## 0.7 Simulação continua source of truth

* `GameSimulation` fora do Phaser, regras puras/testáveis, tuning em
  `data/balance.ts`, UI em DOM, sem framework de state management, sem ECS —
  nada disso mudou na revisão.

---

# 1. OBJETIVO DO MVP

O MVP de Cat Hotel deve responder quatro perguntas.

## 1.1 Pergunta principal

> É divertido administrar um pequeno hotel enquanto gatos com personalidades diferentes tomam decisões próprias dentro dele?

## 1.2 Perguntas secundárias

### A. Os gatos parecem indivíduos?

Após jogar, o jogador consegue lembrar de pelo menos um gato pelo nome ou comportamento?

### B. O hotel gera decisões?

O jogador precisa pensar sobre:

* qual gato colocar em qual quarto;
* quais móveis comprar;
* onde investir;
* quais necessidades priorizar?

### C. Existe satisfação em progredir?

O ciclo:

**hospedar → receber dinheiro → melhorar → hospedar melhor**

gera vontade de continuar?

### D. Observar o jogo é agradável?

Existem momentos em que o jogador simplesmente observa os gatos sem sentir que deveria estar clicando constantemente?

---

# 2. DEFINIÇÃO DE MVP

MVP não significa jogo completo.

Também não significa protótipo técnico.

Este MVP deve ser uma experiência jogável com aproximadamente:

**45–90 minutos de conteúdo significativo.**

Deve possuir:

* começo;
* progressão;
* objetivos;
* conclusão do arco de teste.

O jogador deve conseguir entender como uma versão completa de Cat Hotel funcionaria.

---

# 3. FANTASIA DO JOGADOR

O jogador administra um pequeno hotel independente especializado exclusivamente em gatos.

Ele começa com poucas instalações e realiza boa parte do trabalho manualmente.

Conforme recebe avaliações positivas:

* ganha dinheiro;
* aumenta sua reputação;
* recebe gatos mais variados;
* compra móveis melhores;
* expande a capacidade;
* contrata ajuda.

A fantasia central é:

> **“Eu conheço esses gatos e construí um hotel que funciona bem para eles.”**

---

# 4. PILARES DO MVP

Todas as features devem reforçar pelo menos um destes quatro pilares.

## 4.1 Gatos com personalidade

O comportamento deve variar de acordo com:

* necessidade;
* personalidade;
* ambiente;
* objetos disponíveis.

---

## 4.2 Administração compreensível

O jogador deve tomar decisões, mas não administrar planilhas.

A complexidade deve estar no comportamento dos gatos, não em contabilidade.

---

## 4.3 Crescimento visível

O hotel inicial deve parecer claramente menor e mais simples que o hotel ao final do MVP.

---

## 4.4 Baixo atrito

O jogador deve passar mais tempo:

* escolhendo;
* observando;
* reagindo;

e menos tempo:

* clicando repetidamente;
* navegando menus;
* esperando timers.

---

# 5. NÃO OBJETIVOS

O MVP explicitamente NÃO precisa validar:

* multiplayer;
* live service;
* monetização F2P;
* anúncios;
* IAP;
* DLC;
* cães;
* outras espécies;
* Steam;
* achievements;
* cloud saves;
* contas;
* múltiplos hotéis;
* construção livre de paredes/arquitetura (construir SALAS no grid faz parte do MVP — ver §0/§15);
* múltiplos andares;
* relações profundas entre gatos;
* reprodução;
* veterinária;
* doenças;
* clima;
* eventos sazonais;
* narrativa extensa;
* NPCs humanos animados;
* personalização profunda de funcionários;
* sistema de álbum;
* Moments System;
* visitas recorrentes complexas;
* offline progression.

Esses sistemas podem existir posteriormente.

Não devem atrasar o MVP.

---

# 6. ESTRUTURA DA EXPERIÊNCIA

O MVP será organizado em dias.

Target inicial:

**1 dia ≈ 5 minutos em velocidade normal.**

Uma sessão completa de MVP deve possuir aproximadamente:

**8–12 dias jogáveis.**

---

# 7. ESTRUTURA DE UM DIA

Cada dia possui três momentos.

## 7.1 Manhã

* checkouts anteriores;
* pagamento;
* avaliação;
* novos gatos ficam disponíveis;
* jogador realiza check-in.

---

## 7.2 Operação

A maior parte do dia.

Gatos:

* comem;
* dormem;
* brincam;
* exploram;
* utilizam objetos.

Jogador:

* observa;
* reorganiza;
* compra;
* alimenta;
* resolve necessidades;
* toma decisões.

---

## 7.3 Encerramento

* resumo simples;
* receitas;
* satisfação;
* reputação;
* desbloqueios.

Depois começa o dia seguinte.

---

# 8. CORE LOOP

```text
NOVOS HÓSPEDES
      ↓
ANALISAR PERFIL
      ↓
ESCOLHER ACOMODAÇÃO
      ↓
ADAPTAR O AMBIENTE
      ↓
OBSERVAR COMPORTAMENTO
      ↓
RESOLVER PROBLEMAS
      ↓
CHECKOUT
      ↓
SATISFAÇÃO
      ↓
DINHEIRO + REPUTAÇÃO
      ↓
COMPRAR / EXPANDIR
      ↓
NOVOS HÓSPEDES
```

---

# 9. LOOP DE 10–30 SEGUNDOS

O jogador deve frequentemente tomar pequenas decisões como:

* comprar uma cama;
* selecionar um gato;
* verificar por que está estressado;
* colocar comida;
* escolher um brinquedo;
* decidir entre dois upgrades;
* receber novo hóspede.

---

# 10. LOOP DE 2–5 MINUTOS

O objetivo de curto prazo deve ser algo como:

> Fazer Luna terminar sua hospedagem satisfeita.

ou:

> Economizar dinheiro para construir o quarto 3.

---

# 11. LOOP DE 45–90 MINUTOS

O objetivo completo do MVP será:

> Transformar o hotel inicial em um estabelecimento de reputação nível 3.

---

# 12. CONDIÇÃO DE CONCLUSÃO

O MVP termina oficialmente quando o jogador:

* alcança Reputação Nível 3;
* possui pelo menos quatro quartos ativos;
* completou pelo menos dez hospedagens.

A tela final apresenta:

> **Seu pequeno Cat Hotel está começando a ficar famoso.**

Seguido por estatísticas simples.

Exemplo:

```text
Hóspedes recebidos: 14
Avaliação média: 4.3
Gato mais satisfeito: Mochi
Objeto mais utilizado: Caixa de Papelão
```

Não existe Game Over.

---

# 13. HOTEL

**Revisão v0.3 (ver §0):** o hotel é uma construção física em grid
(andar × coluna). O jogador constrói salas novas; paredes/arquitetura livre
continuam fora de escopo.

Layout inicial:

```text
ANDAR 1   │ ROOM 1   │ ROOM 2   │ (livre p/ construir 3º e 4º quartos)
├─────────┴──────────┴──────────┴────────────┤
│ COMMON AREA (Lounge)  │ SERVICE AREA       │
└───────────────────────┴────────────────────┘
```

---

# 14. HOTEL INICIAL

Disponível no primeiro dia (**revisão v0.3**):

* Room 1;
* Room 2;
* Common Area (Lounge);
* Service Area.

**Nada vem bloqueado.** Room 3 e Room 4 não existem no início — são
construídos pelo jogador (§15 revisado).

---

# 15. EXPANSÃO — REVISADA: CONSTRUIR substitui UNLOCK

**Redação v0.1 (obsoleta):** "Não existe construção física livre. O jogador
simplesmente desbloqueia espaços existentes."

**Revisão v0.3:** o jogador CONSTRÓI salas novas no grid. O quarto privativo
segue a regra canônica por contagem:

```text
3º quarto  → Reputação nível 2 · $450
4º quarto  → Reputação nível 3 · $900
5º quarto  → bloqueado durante o MVP
```

A mesma regra (`privateRoomBuildRequirement`) alimenta simulação e UI.
Crescimento visível com consequência real na simulação — cada sala construída
aumenta capacidade, higiene a ser cuidada e opções de layout.

---

# 16. QUARTOS

Cada quarto acomoda inicialmente:

**1 gato.**

Isso simplifica drasticamente:

* relacionamentos;
* conflitos;
* pathfinding;
* ownership;
* avaliação.

A Common Area pode conter diversos gatos simultaneamente.

---

# 17. ATRIBUTOS DE QUARTO

O MVP utilizará três atributos.

### Comfort

Qualidade para descansar.

### Fun

Disponibilidade de entretenimento.

### Calm

Capacidade de atender gatos que preferem tranquilidade.

---

# 18. HIGIENE

Higiene pertence ao quarto, não ao gato.

Escala:

**0–100**

Higiene cai lentamente durante uso.

Baixa higiene:

* aumenta stress;
* reduz satisfação.

Não existe animação detalhada de sujeira no MVP.

Feedback pode utilizar:

* pequeno indicador;
* decal visual simples;
* ícone.

---

# 19. MOBILIÁRIO

O MVP terá aproximadamente:

**12–15 itens.**

Mas não 15 mecânicas diferentes.

Itens pertencem a aproximadamente cinco famílias comportamentais.

---

# 20. CATEGORIAS DE OBJETO

## FOOD

Permite comer.

## BED

Permite dormir.

## TOY

Permite brincar.

## HIDEOUT

Permite esconder-se/reduzir stress.

## SCRATCHER

Permite diversão e redução leve de stress.

---

# 21. VARIEDADE DE MOBILIÁRIO

Exemplo:

### Food

* tigela simples;
* tigela premium.

### Bed

* almofada;
* cama;
* sofá.

### Toy

* bolinha;
* brinquedo de pena;
* ratinho.

### Hideout

* caixa de papelão;
* casinha.

### Scratcher

* arranhador pequeno;
* torre.

### Decorativos leves

* tapete;
* planta segura;
* quadro.

Itens decorativos podem alterar atributos do quarto sem nova interação.

---

# 22. POSICIONAMENTO DE MÓVEIS

Nada de posicionamento pixel-perfect.

Cada quarto terá:

**slots pré-definidos.**

Exemplo:

```text
BACK WALL

   [A]      [B]

FLOOR

[C]   [D]   [E]
```

Itens só podem ser colocados em slots compatíveis.

Benefícios:

* UX mobile muito melhor;
* nenhuma colisão de móveis;
* nenhuma rotação;
* nenhuma física;
* nenhum pathfinding complexo;
* layout sempre visualmente aceitável.

---

# 23. MODO DE CONSTRUÇÃO

Ao selecionar um quarto:

```text
[EDIT ROOM]
```

O jogador vê slots disponíveis.

Seleciona:

```text
Slot
↓
Item
↓
Place
```

Ação imediata.

Sem drag-and-drop obrigatório.

---

# 24. GATOS

Peak de hóspedes simultâneos no MVP:

**4 gatos privados + gatos na common area.**

Target típico:

**2–4 gatos.**

---

# 25. IDENTIDADE DO GATO

Cada gato possui:

```text
id
name
visualVariant
personality
hunger
energy
fun
stress
currentAction
roomId
satisfaction
stayDuration
```

Não adicionar campos hipotéticos ainda.

---

# 26. VISUAIS DOS GATOS

Meta de conteúdo:

**8 variantes visuais.**

Exemplos:

* laranja;
* preto;
* branco;
* cinza;
* creme;
* tuxedo;
* calico;
* tabby.

Não precisam representar geneticamente raças reais.

São identidade visual.

---

# 27. NOMES

Pool inicial:

aproximadamente:

**30–50 nomes.**

Exemplos:

* Mochi;
* Luna;
* Picles;
* Mingau;
* Nino;
* Amora;
* Tico;
* Pipoca;
* Bento;
* Nina.

O nome é escolhido na geração do hóspede.

---

# 28. PERSONALIDADES

MVP:

**6 personalidades.**

---

## 28.1 Lazy

Favorece:

* dormir;
* camas;
* ambientes confortáveis.

Penaliza:

* necessidade alta de diversão.

---

## 28.2 Playful

Favorece:

* brinquedos;
* arranhadores;
* Common Area.

Fun diminui mais rapidamente.

---

## 28.3 Shy

Favorece:

* hideouts;
* quartos tranquilos.

Stress aumenta mais facilmente em Common Area movimentada.

---

## 28.4 Curious

Favorece:

* objetos ainda não utilizados;
* movimentação;
* exploração.

---

## 28.5 Social

Favorece:

* Common Area;
* proximidade de outros gatos.

Não será necessário implementar relações individuais.

---

## 28.6 Independent

Favorece:

* quarto próprio;
* atividades individuais.

Possui penalidade leve em área comum lotada.

---

# 29. NECESSIDADES

Apenas três necessidades primárias.

Isso é uma decisão deliberada.

---

# 30. HUNGER

Escala:

**0–100**

Interpretação:

```text
0   = sem fome
100 = extremamente faminto
```

Aumenta ao longo do tempo.

Comer reduz Hunger.

---

# 31. ENERGY

Escala:

**0–100**

Interpretação:

```text
0   = exausto
100 = descansado
```

Diminui ao longo do tempo.

Dormir recupera Energy.

---

# 32. FUN

Escala:

**0–100**

Interpretação:

```text
0   = entediado
100 = estimulado
```

Diminui ao longo do tempo.

Brincar recupera Fun.

---

# 33. STRESS

Stress é um atributo derivado.

Escala:

**0–100**

Interpretação:

```text
0   = totalmente tranquilo
100 = extremamente estressado
```

Stress aumenta por:

* fome extrema;
* energia muito baixa;
* diversão baixa;
* higiene ruim;
* ambiente incompatível com personalidade.

Stress diminui por:

* necessidades atendidas;
* descanso;
* esconderijo;
* ambiente adequado.

---

# 34. POR QUE STRESS É DERIVADO

O jogador não precisa “encher uma barra de stress”.

Stress comunica:

> alguma coisa está errada.

Portanto funciona como diagnóstico do estado geral.

---

# 35. SATISFAÇÃO

Cada gato possui:

**Satisfaction: 0–100**

Começa próximo de:

**70**

e é influenciada ao longo da hospedagem.

Primeira fórmula de tuning:

```text
Need Satisfaction        50%
Stress                    25%
Personality Compatibility 15%
Room Quality              10%
```

Os valores são parâmetros.

Não devem estar espalhados pelo código.

---

# 36. AVALIAÇÃO

No checkout:

```text
90–100 = ★★★★★
75–89  = ★★★★
60–74  = ★★★
40–59  = ★★
0–39   = ★
```

O gato não deixa review textual procedural no MVP.

Usamos frases simples previamente escritas.

Exemplo:

> Mochi adorou descansar no hotel.

> Luna gostaria de um lugar um pouco mais tranquilo.

---

# 37. ESTADIAS

MVP:

* 1 dia;
* 2 dias;
* 3 dias.

Quanto maior a estadia:

* maior receita;
* maior dificuldade de manter satisfação.

---

# 38. IA DOS GATOS

Não construir framework genérico complexo.

Usaremos:

**Action Scoring simples.**

Cada ação disponível recebe uma pontuação.

---

# 39. AÇÕES DO GATO

MVP:

1. Wander
2. Eat
3. Sleep
4. Play
5. Hide
6. Scratch
7. VisitCommonArea
8. Idle

Nem todos os gatos utilizarão todas as ações o tempo inteiro.

---

# 40. ESCOLHA DE AÇÃO

Exemplo conceitual:

```text
eatScore =
hunger
× hungerPersonalityModifier

sleepScore =
(100 - energy)
× sleepPersonalityModifier

playScore =
(100 - fun)
× playPersonalityModifier

hideScore =
stress
× shyModifier
```

Selecionar maior score com pequena aleatoriedade.

---

# 41. VARIAÇÃO

Para evitar comportamento robótico:

```text
finalScore =
baseScore × random(0.9, 1.1)
```

Também utilizar cooldowns.

Exemplo:

um gato não deve escolher:

```text
sleep
sleep
sleep
sleep
```

instantaneamente em sequência.

---

# 42. DECISION INTERVAL

Gatos não tomam decisões a cada frame.

Target inicial:

**1 decisão a cada 1–2 segundos**, dependendo do estado.

Se estiver executando uma ação:

não recalcular até:

* ação terminar;
* necessidade crítica surgir;
* objeto ficar inválido.

---

# 43. SIMULAÇÃO

Rendering pode ocorrer a:

**60 FPS.**

Simulação lógica:

aproximadamente:

**5 updates por segundo.**

Não precisamos atualizar necessidades a 60 Hz.

---

# 44. MOVIMENTO

Não haverá pathfinding completo.

Cada espaço terá pontos de navegação.

Exemplo:

```text
Door
Bed
Food
Toy
Hideout
CommonExit
IdlePoint1
IdlePoint2
```

Gato recebe destino.

Movimenta-se em linha ou através de poucos waypoints.

---

# 45. OBSTÁCULOS

Não haverá sistema genérico de colisão entre móveis e gatos.

Layout baseado em slots garante caminhos visualmente válidos.

---

# 46. INTERACTION POINT

Todo objeto interativo possui pelo menos:

```text
interactionX
interactionY
```

Ao escolher objeto:

```text
choose action
↓
move to interaction point
↓
play animation
↓
apply effect
↓
action complete
```

---

# 47. RESERVA

Um Interaction Point pode ser:

```text
FREE
RESERVED
OCCUPIED
```

Se ocupado:

o gato procura outro objeto.

Isso impede sprites sobrepostos de forma absurda.

---

# 48. ANIMAÇÕES DO GATO

MVP terá quatro grupos principais.

## Idle

2 frames.

## Walk

4 frames.

## Sleep

2 frames.

## Interact

4 frames.

Total:

**12 frames-base.**

---

# 49. ANIMAÇÕES SIMULADAS POR TWEEN

Estados adicionais usam transformações.

Exemplos:

### Happy

pequeno bounce.

### Stressed

micro shake.

### Jump

tween vertical.

### Sniff

movimento curto horizontal.

### Attention

pequena rotação.

---

# 50. FRAME RATE ARTÍSTICO

Game renderer:

**60 FPS alvo.**

Sprite animations:

**6–8 FPS.**

Objetivo:

visual deliberadamente artesanal/stop-motion.

---

# 51. DIREÇÃO ARTÍSTICA

Nome de trabalho:

## Cozy Sticker Storybook

Características:

* silhuetas arredondadas;
* formas simples;
* contorno suave;
* cores quentes;
* baixo contraste interno;
* expressões legíveis;
* poucos detalhes;
* pequena sensação artesanal;
* fundo mais suave que personagens;
* alta legibilidade mobile.

---

# 52. PIXEL ART

Não será utilizada como direção principal do MVP.

Motivo:

* exige consistência pixel-perfect;
* frame-by-frame demanda cleanup;
* variações geradas artificialmente tendem a ficar inconsistentes;
* escala em telas de diferentes densidades exige mais decisões artísticas.

Pode ser reconsiderada após concept tests.

---

# 53. GERAÇÃO DE ARTE

Geração de imagem é ferramenta de produção, não mecânica runtime.

Não haverá geração durante gameplay.

---

# 54. PIPELINE DE GATO

```text
Concept
↓
Approved Cat Reference
↓
Animation Strip
↓
Cleanup
↓
Normalize Frames
↓
Transparent PNG
↓
Atlas
↓
Game
```

---

# 55. REGRA DE GERAÇÃO

Evitar gerar frame individualmente.

Preferir:

> sprite strip completo a partir de referência aprovada.

Isso reduz drift visual.

---

# 56. RESOLUÇÃO DE ASSET

Source aproximado por frame:

**256–512 px.**

O jogo pode renderizá-lo menor.

Isso facilita:

* geração;
* cleanup;
* downsampling;
* telas de alta densidade.

---

# 57. MÓVEIS

Móveis são majoritariamente:

**1 sprite estático.**

Não criar animações sem benefício claro.

Exceções possíveis:

* brinquedo;
* fonte;
* pequenas partículas.

---

# 58. BACKGROUND

Hotel será construído a partir de poucos módulos:

* parede;
* piso;
* janela;
* porta;
* moldura do quarto.

Não gerar cada quarto inteiro como uma imagem única.

---

# 59. SOM

Áudio do MVP será mínimo.

Necessário:

* UI click;
* compra;
* check-in;
* checkout/reward;
* 2–4 miados;
* purr;
* toy SFX.

Música é desejável, mas não bloqueadora para primeiro playtest.

Target final do MVP:

**1 faixa ambiente em loop.**

---

# 60. ECONOMIA

Uma moeda:

## Money

Nenhuma moeda premium.

---

# 61. STARTING MONEY

Primeiro valor de tuning:

**$500**

---

# 62. RENDA DE HOSPEDAGEM

Fórmula simples:

```text
Revenue =
BaseStayValue
× Length
× SatisfactionModifier
```

BaseStayValue inicial:

**$100/dia**

---

# 63. SATISFACTION MODIFIER

Exemplo:

```text
★★★★★ → 1.30
★★★★  → 1.15
★★★   → 1.00
★★    → 0.80
★     → 0.60
```

---

# 64. CUSTOS INICIAIS

Valores exclusivamente para primeiro balance test.

```text
Simple Bowl       $50
Basic Bed         $80
Cardboard Box     $40
Ball              $60
Scratcher         $120

Room 3            $450
Room 4            $900
```

Valores ficam em arquivos de configuração.

Nunca hard-coded em lógica.

---

# 65. REPUTAÇÃO

Uma única barra:

**0–300**

---

# 66. NÍVEIS

```text
Level 1 = 0
Level 2 = 80
Level 3 = 180
```

Level 3 conclui o MVP.

**Revisão (auditoria de economia, 2026-09):** os valores originais 100/250
faziam o Nível 2 chegar no dia ~10-11 e o Nível 3 NÃO chegar no arco de
8-12 dias — todo o conteúdo gateado (Lavanderia, Zelador, quartos 3/4)
nascia morto. 80/180 foram medidos nos probes headless
(`tests/EconomyProbes.test.ts`).

---

# 67. GANHO DE REPUTAÇÃO

Exemplo inicial (revisto na auditoria de economia):

```text
★★★★★ +30
★★★★  +18
★★★   +12
★★    +3
★      0
```

Sem perda de reputação no MVP.

Isso reduz frustração durante validação.

---

# 68. DESBLOQUEIOS — REVISADOS (construção substitui unlock)

## Level 1

* Room 1;
* Room 2;
* móveis básicos;
* construir Lounge/Cozinha.

## Level 2

* **3º quarto CONSTRUÍVEL** ($450 — regra canônica §0.1);
* móveis melhores;
* contratação de Caretaker.

## Level 3

* **4º quarto CONSTRUÍVEL** ($900 — regra canônica §0.1);
* conclusão do MVP;
* teaser da futura expansão (expansão vertical vira jogável APÓS o MVP — §0.5).

---

# 69. FUNCIONÁRIO

O MVP terá:

**1 função de funcionário.**

## Caretaker

Não desenvolver múltiplas profissões ainda.

---

# 70. CARETAKER

Depois de contratado, realiza automaticamente algumas tarefas simples.

MVP:

* reabastecer comida;
* limpar quarto quando higiene estiver baixa.

Não cuida de tudo.

Jogador continua responsável por:

* composição;
* quartos;
* mobiliário;
* check-ins;
* investimento.

---

# 71. OBJETIVO DO CARETAKER

Validar a hipótese:

> progressão deve automatizar tarefas repetitivas.

Não validar um simulador completo de staff.

---

# 72. CARETAKER AI

Fila simples de tarefas.

Prioridade:

```text
Food Critical
↓
Cleaning Critical
↓
Food Normal
↓
Cleaning Normal
↓
Idle
```

Nada de Utility AI para funcionários.

---

# 73. TUTORIAL

Tutorial deve ser contextual.

Não usar sequência longa de popups.

---

# 74. TUTORIAL — DIA 1

Ensinar apenas:

1. aceitar gato;
2. colocar em quarto;
3. colocar comida;
4. observar necessidade;
5. comprar cama;
6. concluir hospedagem.

---

# 75. TUTORIAL — DIA 2+

Sistemas aparecem quando desbloqueados.

Exemplo:

> Este gato é tímido. Um esconderijo pode reduzir seu stress.

---

# 76. UI PRINCIPAL

HUD máximo:

```text
┌────────────────────────────────────────────┐
│ $650   Reputation 72/100   Day 3   ▶  ||  │
└────────────────────────────────────────────┘
```

---

# 77. BOTÕES PRINCIPAIS

Bottom navigation:

```text
[Guests] [Build] [Hotel]
```

Caretaker aparece dentro de Hotel.

Não criar sete menus.

---

# 78. CAT CARD

Ao selecionar gato:

```text
MOCHI
Lazy

Hunger   ●●○○○
Energy   ●●●●○
Fun      ●●○○○

Stress   Low

Current:
Sleeping
```

---

# 79. INFORMAÇÃO

Evitar mostrar números 0–100 em UI normal.

Internamente:

```text
energy = 73
```

Jogador vê:

```text
●●●●○
```

ou barra.

Modo debug poderá mostrar números.

---

# 80. ROOM PANEL

Mostrar:

* nome;
* ocupante;
* Comfort;
* Fun;
* Calm;
* Hygiene;
* Edit Room.

---

# 81. GUEST PANEL

Novo hóspede:

```text
LUNA

Personality:
Shy

Stay:
2 days

Prefers:
Calm rooms

Base payment:
$200

[ACCEPT]
```

---

# 82. RECUSAR HÓSPEDE

Permitido.

Sem penalidade no MVP.

Se hotel estiver cheio:

recusar é decisão normal.

---

# 83. VELOCIDADE

Controles:

* Pause;
* 1×;
* 2×.

4× não entra inicialmente.

---

# 84. CAMERA

Desktop:

* click-drag;
* wheel zoom.

Touch:

* drag;
* pinch zoom.

Mas touch não precisa estar perfeito até o primeiro browser playtest.

---

# 85. BASE RESOLUTION

Design:

**1280 × 720**

Landscape 16:9.

UI deve utilizar layout responsivo suficiente para:

* 16:9;
* telas mais largas.

Não otimizar tablets ou portrait no MVP.

---

# 86. IMPLEMENTAÇÃO

Stack mínimo:

```text
Phaser
TypeScript
Vite
HTML
CSS
```

Nenhum React.

Nenhum backend.

Nenhum banco de dados.

Nenhum ECS framework.

Nenhum state management framework.

Nenhum physics framework adicional.

---

# 87. PRINCÍPIO DE ARQUITETURA

Manter apenas uma separação importante:

> Simulation state não pertence aos sprites Phaser.

---

# 88. ESTRUTURA

```text
src/
│
├── game/
│   ├── GameScene.ts
│   ├── CatView.ts
│   ├── RoomView.ts
│   └── FurnitureView.ts
│
├── simulation/
│   ├── GameSimulation.ts
│   ├── Cat.ts
│   ├── Room.ts
│   ├── Hotel.ts
│   └── Caretaker.ts
│
├── data/
│   ├── cats.ts
│   ├── personalities.ts
│   ├── furniture.ts
│   └── economy.ts
│
├── ui/
│   ├── hud.ts
│   ├── catPanel.ts
│   ├── roomPanel.ts
│   └── guestPanel.ts
│
├── save/
│   └── saveGame.ts
│
├── styles/
│   └── game.css
│
└── main.ts
```

Isso é referência, não obrigação arquitetural absoluta.

---

# 89. GAME SIMULATION

`GameSimulation` mantém:

```text
currentDay
currentTime
money
reputation
cats[]
rooms[]
caretaker
guestQueue[]
```

Phaser lê esse estado.

---

# 90. CAT MODEL

Modelo aproximado:

```ts
interface CatState {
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
  currentAction: CatAction;
  actionTargetId?: string;
}
```

---

# 91. PERSONALITY DEFINITION

```ts
interface PersonalityDefinition {
  id: PersonalityId;

  eatWeight: number;
  sleepWeight: number;
  playWeight: number;
  hideWeight: number;
  commonAreaWeight: number;

  stressSensitivity: number;
}
```

---

# 92. FURNITURE DEFINITION

```ts
interface FurnitureDefinition {
  id: string;
  name: string;
  price: number;

  category: FurnitureCategory;

  comfort: number;
  fun: number;
  calm: number;

  interactionType?: InteractionType;
  assetKey: string;
}
```

---

# 93. CONFIGURAÇÃO DATA-DRIVEN

Parâmetros de balanceamento devem ficar em objetos ou JSON/TS separados.

Exemplo:

```ts
export const balance = {
  hungerPerSecond: 0.25,
  energyDrainPerSecond: 0.10,
  funDrainPerSecond: 0.12
};
```

Objetivo:

coding agent ou designer consegue alterar tuning sem editar lógica.

---

# 94. GAME VIEW

`CatView` deve ser responsável apenas por:

* sprite;
* animação;
* posição;
* tween;
* visual state.

Não deve decidir:

> “Mochi está com fome.”

---

# 95. SINCRONIZAÇÃO

Loop conceitual:

```text
Simulation Update
↓
State
↓
GameScene
↓
Views update visuals
```

Inputs fazem caminho inverso:

```text
Player Click
↓
UI / Scene
↓
Simulation Command
↓
State Changes
```

---

# 96. EVENTOS

Não construir Event Bus sofisticado.

Pode utilizar mecanismo simples de callbacks/events para:

```text
catCheckedIn
catCheckedOut
moneyChanged
reputationChanged
dayEnded
```

Somente quando realmente necessário.

---

# 97. SCENES PHASER

MVP necessita basicamente:

## BootScene

Preload/configuração.

## GameScene

Jogo.

Não criar:

* RoomScene;
* CatScene;
* StaffScene;
* EconomyScene.

Phaser Scene não corresponde a sistema de gameplay.

---

# 98. UI

UI fica principalmente em DOM.

Exemplo:

```text
<body>

<div id="game-container"></div>

<div id="hud"></div>

<div id="panel"></div>

</body>
```

Canvas Phaser é o hotel.

HTML é interface.

---

# 99. SAVE SYSTEM

MVP:

**localStorage.**

Sem arquivos externos.

Sem conta.

Sem cloud.

---

# 100. DADOS SALVOS

```text
version
day
money
reputation
rooms
furniture
currentGuests
completedStays
caretakerUnlocked
settings
```

---

# 101. SAVE VERSION

Desde o início:

```text
version: 1
```

Não implementar migration framework sofisticado.

Apenas manter campo.

---

# 102. AUTOSAVE

Salvar:

* fim do dia;
* compra importante;
* desbloqueio de quarto.

Também botão:

**Save & Quit**

posteriormente se necessário.

---

# 103. RESET

Menu debug durante desenvolvimento:

```text
Reset Save
```

Essencial para playtesting.

---

# 104. RANDOMNESS

Usar RNG simples.

Não é necessário deterministic replay no MVP.

Quando possível, permitir seed no Debug Mode para reproduzir bugs.

---

# 105. DEBUG MODE

O MVP precisa de ferramentas internas simples.

Toggle:

```text
DEBUG = true
```

Mostrar:

* hunger numérico;
* energy;
* fun;
* stress;
* action score;
* target;
* FPS;
* simulation speed.

---

# 106. DEBUG COMMANDS

Desejável:

```text
Add $500
Add reputation
Spawn cat
End day
Set need
Unlock room
```

Essas ferramentas economizarão muitas horas.

---

# 107. TESTES AUTOMATIZADOS

Prioridade para código de simulação.

Testar pelo menos:

### Needs

Hunger cresce.

Energy diminui.

Dormir recupera Energy.

---

### Decision

Gato faminto tende a escolher Eat.

Gato cansado tende a escolher Sleep.

Playful possui maior preferência por Play.

Shy tende mais a Hide sob stress.

---

### Economy

Checkout paga valor correto.

Reputação aumenta corretamente.

---

### Save

Salvar e carregar preserva estado principal.

---

# 108. O QUE NÃO PRECISA DE UNIT TEST

Não testar unitariamente:

* tween;
* posição visual;
* animação Phaser simples;
* CSS trivial.

Esses são validados visualmente.

---

# 109. PLAYTESTING

Todo milestone deve terminar com browser build jogável.

Testes devem incluir:

### Functional

O jogo funciona?

### Behavioral

Os gatos parecem diferentes?

### UX

O jogador entende o que fazer?

### Fun

O jogador quer continuar?

---

# 110. TESTE FUNDAMENTAL

Depois de jogar pelo menos 20 minutos, perguntar:

> Qual gato você lembra?

Se a resposta for:

> “nenhum”

o MVP falhou no principal diferencial.

---

# 111. SEGUNDO TESTE FUNDAMENTAL

Perguntar:

> Por que você comprou aquele móvel?

Resposta desejável:

> “porque Luna era tímida e precisava de um lugar para se esconder.”

Resposta problemática:

> “porque o tutorial mandou.”

---

# 112. TERCEIRO TESTE FUNDAMENTAL

Perguntar:

> Em algum momento você ficou simplesmente olhando os gatos?

Resposta ideal:

> sim.

---

# 113. PERFORMANCE

Target MVP:

### Desktop browser

60 FPS.

### Mobile browser razoavelmente moderno

30 FPS mínimo aceitável.

---

# 114. STRESS TEST

Mesmo que MVP use no máximo quatro hóspedes principais:

criar debug stress test com:

**20 gatos simultâneos.**

Não precisa ser cenário real de gameplay.

Objetivo:

detectar cedo problemas arquiteturais.

---

# 115. ASSET BUDGET

MVP aproximado:

### Cats

8 variantes.

### Cat animation frames

12 frames-base por conjunto visual ou variação reutilizável.

### Furniture

12–15.

### Rooms

6 módulos/espaços.

### UI

aproximadamente 20 elementos.

### SFX

8–12.

### Music

1 faixa.

---

# 116. DEPENDÊNCIAS EXTERNAS

Manter mínimas.

Runtime desejado:

```text
phaser
```

Ferramentas:

```text
typescript
vite
```

Adicionar biblioteca somente se resolver problema concreto.

---

# 117. REGRA DE DEPENDÊNCIAS

Antes de adicionar package perguntar:

> podemos implementar isso claramente em menos de aproximadamente 100 linhas?

Se sim:

considerar não adicionar dependência.

---

# 118. MOBILE

MVP será desenvolvido browser-first.

Não integrar Capacitor inicialmente.

---

# 119. MOBILE VALIDATION

Mesmo sem app nativo:

testar periodicamente em navegador mobile real.

Requisitos:

* toque funciona;
* texto legível;
* nenhuma feature depende de hover;
* UI cabe em landscape;
* performance aceitável.

---

# 120. CAPACITOR GATE

Capacitor só entra depois que:

* core loop está validado;
* MVP browser está funcional;
* performance mobile web foi testada.

Não antes.

---

# 121. STEAM

Electron não entra no MVP.

Steamworks não entra no MVP.

Steam packaging não entra no MVP.

Primeiro provar:

> existe um jogo que merece ser empacotado.

---

# 122. LOCALIZAÇÃO

MVP pode desenvolver inicialmente em inglês internamente ou PT-BR.

Mas strings de UI não devem ser espalhadas pela lógica.

Manter textos em módulo central.

Não construir sistema completo de internacionalização ainda.

---

# 123. ACESSIBILIDADE BÁSICA

MVP deve:

* não depender exclusivamente de cor;
* possuir texto legível;
* permitir mute;
* permitir volume;
* evitar flashes intensos;
* possuir alvos clicáveis grandes.

---

# 124. INPUT

Todas as funções críticas devem funcionar com:

**mouse/touch.**

Teclado será conveniência.

---

# 125. CONTROLES DESKTOP

* Left click: selecionar;
* Drag: mover câmera;
* Wheel: zoom;
* Space: pause;
* Escape: fechar painel.

---

# 126. CONTROLES TOUCH

* Tap: selecionar;
* Drag: mover câmera;
* Pinch: zoom;
* Tap UI: ações.

Nada de hover obrigatório.

---

# 127. CRITÉRIO DE ACEITE — CORE LOOP

MVP está funcional quando o jogador consegue:

1. iniciar novo jogo;
2. receber gato;
3. visualizar personalidade;
4. aceitar gato;
5. selecionar quarto;
6. colocar mobília;
7. observar gato utilizar mobília;
8. acompanhar necessidades;
9. completar hospedagem;
10. receber avaliação;
11. receber dinheiro;
12. comprar melhoria;
13. construir novo quarto;
14. aumentar reputação;
15. repetir ciclo;
16. chegar ao Level 3.

---

# 128. CRITÉRIO DE ACEITE — GATOS

Cada personalidade deve produzir diferença perceptível.

Durante playtest cego, jogador deve ter chance razoável de perceber que:

* Lazy dorme mais;
* Playful brinca mais;
* Shy busca esconderijo;
* Curious explora;
* Social procura área comum;
* Independent prefere ficar sozinho.

Se apenas os números diferem, implementação não está concluída.

---

# 129. CRITÉRIO DE ACEITE — UX

Um jogador novo deve conseguir realizar primeiro checkout sem explicação externa.

Tutorial pode orientar.

Desenvolvedor não pode explicar pessoalmente.

---

# 130. CRITÉRIO DE ACEITE — ECONOMIA

Jogador deve:

* conseguir comprar algo útil no primeiro dia;
* precisar fazer escolhas após isso;
* nunca ficar permanentemente travado sem possibilidade de ganhar dinheiro.

---

# 131. CRITÉRIO DE ACEITE — ARTE

Assets finais do MVP precisam:

* pertencer à mesma direção;
* ter perspectiva consistente;
* ter escala consistente;
* possuir fundo transparente quando necessário;
* manter personagens legíveis em tamanho de jogo.

Não precisam atingir qualidade comercial final.

---

# 132. CRITÉRIO DE ACEITE — PERFORMANCE

O jogo deve manter:

### Desktop

60 FPS na experiência normal.

### Stress test

20 gatos sem queda estrutural grave.

Mobile deve ser periodicamente validado, mas otimização final nativa fica fora do escopo.

---

# 133. ROADMAP DE IMPLEMENTAÇÃO

## Milestone 0 — Technical Skeleton

Entregar:

* Phaser rodando;
* TypeScript;
* Vite;
* GameScene;
* câmera;
* debug HUD.

Critério:

browser inicia em um comando.

---

# 134. Milestone 1 — Cat Sandbox

Entregar:

* 1 sala;
* 1 gato;
* movimento;
* idle;
* hunger;
* energy;
* fun;
* eat;
* sleep;
* play.

Critério:

gato opera sozinho.

---

# 135. Milestone 2 — Personality Sandbox

Entregar:

* quatro gatos;
* personalities;
* action scoring;
* móveis;
* stress;
* debug scores.

Critério:

gatos comportam-se visivelmente diferente.

---

# 136. Milestone 3 — Hotel Loop

Entregar:

* check-in;
* quartos;
* estadia;
* checkout;
* satisfação;
* dinheiro.

Critério:

primeiro loop econômico completo.

---

# 137. Milestone 4 — Progression

Entregar:

* furniture shop;
* Reputation;
* room unlock;
* Level 1–3.

Critério:

jogo possui começo e objetivo.

---

# 138. Milestone 5 — Automation

Entregar:

* Caretaker;
* feeding tasks;
* cleaning tasks.

Critério:

jogador percebe redução do trabalho manual.

---

# 139. Milestone 6 — Content

Entregar:

* seis personalities;
* oito visuais;
* 12–15 móveis;
* nomes;
* textos;
* balanceamento preliminar.

---

# 140. Milestone 7 — Presentation

Entregar:

* arte consistente;
* animações;
* SFX;
* música;
* feedback;
* UI polida.

---

# 141. Milestone 8 — MVP Candidate

Entregar:

* save;
* tutorial;
* balancing;
* bug fixes;
* mobile-browser pass;
* playtest build.

---

# 142. ORDEM DE PRIORIDADE

```text
1. Cats behave
2. Cats feel different
3. Hotel loop works
4. Choices matter
5. Progression works
6. Automation works
7. Content
8. Pretty
9. Platform packaging
```

---

# 143. FEATURES QUE DEVEM SER RESISTIDAS

Durante desenvolvimento provavelmente surgirão ideias como:

> “Seria fácil colocar amizade entre gatos.”

> “Podemos adicionar clima.”

> “Vamos colocar acessórios.”

> “Seria legal o dono mandar mensagens.”

> “Podemos adicionar segundo andar.”

Não adicionar automaticamente.

Registrar em:

```text
POST-MVP BACKLOG
```

---

# 144. POST-MVP BACKLOG INICIAL

Possíveis próximas features:

* hóspedes recorrentes persistentes;
* amizade;
* funcionários adicionais;
* grooming;
* álbum;
* Moments;
* VIPs;
* múltiplos andares;
* maior construção;
* acessórios;
* cães;
* mobile native packaging;
* Steam;
* achievements;
* cloud save.

---

# 145. MAIOR RISCO

O maior risco não é Phaser.

Não é mobile.

Não é geração de imagem.

Não é economia.

É:

> **os gatos parecerem bonecos executando timers.**

Portanto qualquer decisão deve priorizar comportamento observável.

---

# 146. SEGUNDO MAIOR RISCO

O jogo virar:

> alimentar → limpar → coletar dinheiro → repetir.

Mitigações:

* personalities;
* room compatibility;
* furniture choices;
* observation;
* Caretaker;
* diferentes hóspedes.

---

# 147. TERCEIRO MAIOR RISCO

Escopo crescer antes da validação.

Mitigação:

> nada entra no MVP sem alterar uma hipótese central que precisamos testar.

---

# 148. DEFINIÇÃO DE DONE DO MVP

O MVP está concluído quando:

### Gameplay

* core loop completo;
* seis personalities;
* necessidades funcionam;
* móveis influenciam comportamento;
* satisfação funciona;
* economia funciona;
* reputação funciona;
* Caretaker funciona.

### Content

* oito gatos visuais;
* 12–15 móveis;
* quatro quartos;
* Common Area;
* textos essenciais.

### UX

* tutorial funcional;
* UI utilizável;
* mouse/touch;
* save.

### Presentation

* direção visual coerente;
* quatro animações-base;
* feedback de áudio;
* música ambiente.

### Technical

* browser build estável;
* simulation separada da apresentação;
* save local;
* debug tooling;
* testes de regras principais.

### Validation

Playtesters conseguem:

* entender;
* progredir;
* completar;
* distinguir algumas personalities;
* lembrar de pelo menos um gato.

---

# 149. GO / NO-GO APÓS MVP

Após playtesting, avaliar cinco métricas qualitativas.

## A — Attachment

Jogadores lembram dos gatos?

## B — Observation

É divertido observar?

## C — Decisions

As escolhas de quarto e mobiliário parecem relevantes?

## D — Progression

O jogador deseja mais upgrades?

## E — Fantasy

O jogador quer continuar administrando o hotel?

---

# 150. DECISÃO

Se A + B forem fracos:

**não adicionar conteúdo.**

Reprojetar comportamento dos gatos.

Se C for fraco:

melhorar interação personality ↔ environment.

Se D for fraco:

rever economia/progressão.

Se E for forte:

avançar para vertical slice comercial.

---

# 151. STACK APROVADA PARA O MVP

```text
LANGUAGE
TypeScript

GAME FRAMEWORK
Phaser

BUILD / DEV SERVER
Vite

UI
HTML + CSS + TypeScript

SAVE
localStorage

ART
2D Cozy Sticker / Storybook

ANIMATION
6–8 FPS sprite strips
+
simple tweens

TARGET
Browser first

FUTURE
Capacitor → Android/iOS
Electron → Steam
```

---

# 152. FILOSOFIA TÉCNICA

Não construir abstração porque “talvez precisemos”.

Construir solução simples para problema atual.

Refatorar quando aparecer evidência concreta.

Preferir:

```text
simple
readable
testable
replaceable
```

a:

```text
generic
abstract
future-proof
enterprise
```

---

# 153. REGRA PARA CODING AGENTS

Código deve favorecer compreensão automática.

Preferir:

* arquivos pequenos;
* nomes explícitos;
* TypeScript tipado;
* lógica pura;
* funções determinísticas;
* dados separados;
* poucas dependências;
* comentários sobre intenção, não sintaxe.

Evitar:

* metaprogramação;
* singletons globais obscuros;
* estado implícito;
* hacks Phaser escondidos;
* abstração profunda.

---

# 154. REGRA PARA ART AGENTS

Todo asset gerado deve seguir uma referência visual aprovada.

Não utilizar prompts livres para assets de produção.

Manter:

* style reference;
* proportions;
* perspective;
* palette;
* outline;
* frame size;
* animation layout.

---

# 155. VISÃO DO MVP EM UMA FRASE

> **Um pequeno hotel 2D onde gatos com personalidades diferentes escolhem como comer, dormir e brincar, enquanto o jogador adapta quartos, recebe hóspedes, ganha avaliações e transforma duas acomodações simples em um hotel mais eficiente.**

---

# 156. TESTE DEFINITIVO

Se retirarmos:

* progressão;
* dinheiro;
* reputação;
* loja;
* tutorial;

e ainda for minimamente agradável observar quatro gatos utilizando uma sala,

a fundação está correta.

O management game então transforma essa fundação em progressão.

Se os gatos não forem interessantes,

nenhuma quantidade de sistemas administrativos corrigirá o problema.

---

# 157. PRINCÍPIO FINAL

**Complexidade deve nascer da combinação de sistemas simples, não da quantidade de sistemas.**

Para o MVP:

```text
3 necessidades
+
6 personalidades
+
5 tipos de interação
+
quartos
+
móveis
=
comportamento emergente suficiente para testar a tese
```

Todo o restante é expansão.
