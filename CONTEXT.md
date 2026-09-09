# CONTEXT — My Pet Hotel (cat-hotel)

Glossário de domínio e seams canônicos do código. Idioma dos comentários/strings: pt-BR.
Documentos de design: `docs/GRD.md` (regras de jogo), `docs/TDD.md` (contratos técnicos),
`docs/ART.md` (arte). Este arquivo nomeia os conceitos que os reviews de arquitetura
devem usar — crie entradas novas aqui à medida que módulos forem aprofundados.

## Domínio

- **Sala** — uma *instância* (`RoomInstanceId`) de um *tipo* (`RoomTypeId`, em
  `data/roomTypes.ts`, com slots/nav points LOCAIS). Instâncias vivem no grid
  `andar × coluna` (`HotelLayoutState`); o grid→mundo é `world/hotelGeometry.ts`.
- **Gato** — `CatState` com `homeRoomId` (quarto de hospedagem, contrato GRD §5),
  `currentRoomId` (sala FÍSICA — só muda na CHEGADA, invariante do movimento) e
  `movement` (viagem em andamento, salável).
- **Rota** — `Route` planejada por `simulation/Navigation.ts` (puro, sem Phaser).
  Simulação e view consomem a MESMA rota — a view nunca re-planeja caminho.
- **Hóspede / Oferta** — `GuestOffer` aceito vira `CatState` num quarto privativo.
- **Caretaker** — fila de tarefas por prioridade (recarga, limpeza).
- **Save V2** — DTO plano validado na fronteira (`simulation/save/`): shape
  (`validateSaveV2`) + invariantes (§15) + migração V1→V2 (`migrateSave.ts`).
  Ações transitórias no load seguem o §14 (ver seam de rebuild abaixo).

## Seams canônicos (onde a complexidade mora — e onde ela DEVE continuar morando)

- **Dirty-key da UI** (`ui/dom.ts`) — painéis só re-renderizam quando a assinatura
  de valores muda (§24: dirty keys, SEM framework de state management). Um `Keyed`
  por painel + `signature(...)` + `openModal()` para o ciclo de vida dos modais.
- **Reconciliação de views** (`game/viewSync.ts`) — primitivas `ViewReconciler`
  (por-item: cria/atualiza/destrói, com assinatura de identidade) e
  `LayerRebuilder` (por-camada: assinatura → rebuild). Sem import de Phaser —
  testável com views falsas. GameScene declara hooks; nunca escreve o diff à mão.
- **Rebuild transitório de save** (`simulation/save/TransientRebuild.ts`) —
  `rebuildTransientCats(cats, hotel)` é a ÚNICA implementação do §14; `fromSave`
  orquestra. Regra: gato salvo viajando/interagindo só mantém a ação se o alvo
  existir e estiver livre (reserva reconstruída); senão volta para `deciding`.
- **Read-model de ocupação** (interface de `GameSimulation`) — `roomOfCat(catId)`
  (semântica `homeRoomId`, decisão registrada em 2026-09: gatos de stress exibem
  a área comum como sala), `occupiedCount()`, `catName(catId)`. UI consome
  queries, nunca varre `rooms` cru por `occupantCatId`.

## Decisões registradas (não re-sugerir sem reabrir a discussão)

- **Sem framework de state management na UI** (GRD §24) — helpers de ~20 linhas
  ok; observables/stores não.
- **Sem framework genérico de migrations** (GRD §13) — migração V1→V2→V3 específica;
  uma spec table de validação é aceitável, migrações genéricas não.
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
  dispara UMA vez por job. Soft cap por recurso (§33): produção/coleta que
  exceder falha; NUNCA destrói.
- **§34 intocável**: tigelas funcionam sem produção; `refillFood` consome 1
  Meal do inventário (grátis) quando existe — produção é upgrade.
- **Demolição reembolsa 60%** e recusa sala com fila de produção.
- **Chaves de expansão de andar são o ÍNDICE do novo andar**
  (`floorCost[2]` = custo para desbloquear o andar de índice 2, o terceiro).
- **Pedidos são preferência** (`CatRequest`): `fulfillRequest` consome recurso
  ou checa mobília da sala; falhas vêm com reason, sem punição.
- **Grid inicial 12 colunas** (8 ocupadas pelas 6 salas + 4 livres) — o §56
  prevê 8 instâncias no slice: as 6 iniciais + 2 construíveis sem expandir nada.
- **Save V3** = V2 + `production` (salas) + `request` (gatos/ofertas) +
  `inventory` + `futureReservations`; cadeia V1→V2→V3 em `parseSavePayload`
  (chaves v3/v2/v1 no repositório).
