# CONTEXT — My Pet Hotel (cat-hotel)

Glossário de domínio e seams canônicos do código. Idioma dos comentários/strings: pt-BR.
Documentos de design: `docs/GRD.md` (regras de jogo), `docs/TDD.md` (contratos técnicos),
`docs/ART.md` (arte). Este arquivo nomeia os conceitos que os reviews de arquitetura
devem usar — crie entradas novas aqui à medida que módulos forem aprofundados.

## Domínio

- **Sala** — uma *instância* (`RoomInstanceId`) de um *tipo* (`RoomTypeId`, em
  `data/roomTypes.ts`, com slots/nav points LOCAIS). Instâncias vivem no grid
  `andar × coluna` (`HotelLayoutState`); o grid→mundo é `world/hotelGeometry.ts`.
- **Gato** — `CatState` com `homeRoomId` (quarto de hospedagem — imutável durante a estadia),
  `currentRoomId` (sala FÍSICA — só muda na CHEGADA, invariante do movimento) e
  `movement` (viagem em andamento, salável).
- **Rota** — `Route` planejada por `simulation/Navigation.ts` (puro, sem Phaser).
  Simulação e view consomem a MESMA rota — a view nunca re-planeja caminho.
- **Hóspede / Oferta** — `GuestOffer` aceito vira `CatState` num quarto privativo.
- **Caretaker** — fila de tarefas por prioridade (recarga, limpeza).
- **Save v4** — DTO plano validado na fronteira (`simulation/save/SaveSchema.ts`):
  shape (`validateSave`) + invariantes (`validateInvariants`) + carga via
  `parseSave.ts`. **Quebra controlada (2026-09):** saves ≤ v3 NÃO migram —
  descreviam o jogo do unlock de placeholders, que não existe mais.

## Seams canônicos (onde a complexidade mora — e onde ela DEVE continuar morando)

- **Dirty-key da UI** (`ui/dom.ts`) — painéis só re-renderizam quando a assinatura
  de valores muda (dirty keys, SEM framework de state management). Um `Keyed`
  por painel + `signature(...)` + `openModal()` para o ciclo de vida dos modais.
- **Reconciliação de views** (`game/viewSync.ts`) — primitivas `ViewReconciler`
  (por-item: cria/atualiza/destrói, com assinatura de identidade) e
  `LayerRebuilder` (por-camada: assinatura → rebuild). Sem import de Phaser —
  testável com views falsas. GameScene declara hooks; nunca escreve o diff à mão.
- **Rebuild transitório de save** (`simulation/save/TransientRebuild.ts`) —
  `rebuildTransientCats(cats, hotel)` é a ÚNICA implementação do rebuild transitório de save; `fromSave`
  orquestra. Regra: gato salvo viajando/interagindo só mantém a ação se o alvo
  existir e estiver livre (reserva reconstruída); senão volta para `deciding`.
- **Read-model de ocupação** (interface de `GameSimulation`) — `roomOfCat(catId)`
  (semântica `homeRoomId`, decisão registrada em 2026-09: gatos de stress exibem
  a área comum como sala), `occupiedCount()`, `catName(catId)`, `freePrivateRooms()`,
  `privateRoomCount()`. UI consome queries, nunca varre `rooms` cru.
- **Placement único** (`simulation/placement.ts`) — `evaluatePlacement` e
  `placementCandidates` são a ÚNICA regra de posicionamento: `buildRoom` valida
  por ela e o modo Expandir (GameScene) pinta os ghosts com ela. A view só
  traduz o veredito em retângulos do mundo — réplica geométrica é bug.
- **Escolha de área comum** (`simulation/CommonRoomChoice.ts`) —
  `chooseCommonRoomForCat` decide o destino de `visit-common-area`
  (personalidade × atributos × ocupação × capacidade). Nada de "primeira sala
  kind=common": Lounge construído compete de igual.
- **Progressão de quartos privativos** (`data/roomTypes.ts`) —
  `privateRoomBuildRequirement(count)` é a regra canônica de custo/requisito do
  próximo quarto (3º: L2/$450 · 4º: L3/$900 · 5º: `mvp-room-limit`). Sim E UI
  (BuildPanel) consultam a MESMA função — requisitos não são replicados.
- **Gate de debug** (`GameApp.debugToolsEnabled`) — o DebugPanel/cheats só
  existem em build DEV com `?debug=1`. Sem o gate, nem botão no HUD nem
  atalho de teclado.

## Decisões registradas (não re-sugerir sem reabrir a discussão)

- **Sem framework de state management na UI** (GRD §86) — helpers de ~20 linhas
  ok; observables/stores não.
- **Sem framework genérico de migrations** (GRD §101) — e, desde 2026-09,
  **quebra controlada de save**: versão única (v4), saves antigos descartados
  com toast; nenhuma cadeia V1→V2→V3.
- **CONSTRUIR é o único verbo de crescimento** (GRD §0/§15, 2026-09) — sem
  quartos bloqueados pré-colocados, sem `unlockRoom`. Capacidade do hotel EMERGE
  dos quartos construídos (1 quarto = 1 gato; sem cap global de hóspedes).
- **Expansão vertical é pós-arco MVP** (2026-09) — infraestrutura de andares
  mantida; a UI só oferece "Ampliar hotel" após `mvpCompleted`. O arco é
  2→4 quartos nos 2 andares iniciais.
- **Layout read-only para fora da simulação** — mutações de limites do grid só
  via `debugSetLayoutBounds` (testes/ferramentas).
- **Dirty-tracking da persistência** — único mecanismo: `GameSimulation.markDirty()`
  (comandos sem evento + cada tick de update); `stateVersion` é o contador.

## v0.3 — Growing Hotel (decisões da onda de domínio)

- **Tipos construíveis**: `lounge` (3 células, L1), `kitchen` (2, L1), `laundry`
  (2, L2) — os ids de `common-area`/`service-area` NÃO mudaram (só o nome de
  exibição evoluiu para "Lounge"/"Sala de Serviço").
- **Salas são bottom-aligned na banda do andar** (`worldBoundsForRoom`): o piso
  da sala casa com a linha de caminhada do andar em qualquer altura de
  footprint. Footprint mais alto que a banda ⇒ `placement-invalid`.
- **Produção em tempo-de-jogo** (`ProductionJob` serializável; nada de
  `setTimeout`) — avança em `update()`, pausa com o jogo, `production-ready`
  dispara UMA vez por job. Soft cap por recurso: produção/coleta que
  exceder falha; NUNCA destrói.
- **Regra intocável (rede de segurança alimentar)**: tigelas funcionam sem produção; `refillFood` consome 1
  Meal do inventário (grátis) quando existe — produção é upgrade.
- **Demolição reembolsa 60%** e recusa sala com fila de produção.
- **Chaves de expansão de andar são o ÍNDICE do novo andar**
  (`floorCost[2]` = custo para desbloquear o andar de índice 2, o terceiro).
  Pós-arco MVP: só oferecida na UI após `mvpCompleted`.
- **Pedidos são preferência** (`CatRequest`): `fulfillRequest` consome recurso
  ou checa mobília da sala; falhas vêm com reason, sem punição.
- **Grid inicial 12 colunas** (8 ocupadas pelas 4 salas + 4 livres) — o arco
  MVP prevê o 3º/4º quartos construídos nas colunas 4/6 do andar 1 (pousos de
  escada caem na Sala de Serviço, como projetado), sem expandir nada.
- **Save v4** = shape único validado na fronteira (`SaveSchema.ts`); cadeia
  V1→V2→V3 removida na quebra controlada de 2026-09 (chave v4 no repositório).
