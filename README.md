# Cat Hotel (My Pet Hotel)

Jogo de gestão casual para navegador: comande um pequeno hotel para gatos com personalidades diferentes, construa quartos e áreas comuns, atenda hóspedes e faça o hotel crescer.

**Stack:** TypeScript, Phaser 3, Vite, HTML/CSS, Vitest. **Plataforma:** browser (desktop e mobile, landscape).

## Galeria

![Hotel em execução](docs/screenshots/game.png)

![Painel de hóspedes com ofertas](docs/screenshots/guests.png)

## O jogo

- **Construção em grid:** o hotel é uma construção física em andares e colunas; o jogador constrói quartos privativos, lounge, cozinha e lavanderia em vez de desbloquear espaços prontos.
- **Capacidade emergente:** cada quarto privativo recebe um gato; a capacidade do hotel surge dos quartos construídos.
- **Personalidades e rotina:** gatos diferentes escolhem áreas comuns, pedem recursos, fazem pedidos e geram avaliações.
- **Economia e produção:** hóspedes pagam estadia, recursos são produzidos em tempo de jogo, tarefas de cuidado (recarga e limpeza) entram em fila por prioridade.
- **Progressão:** reputação libera novos quartos e áreas; o arco MVP cobre 2→4 quartos nos dois andares iniciais.
- **Save local:** save v4 validado por schema e reconstruído na carga, salvo no `localStorage`.
- **Pipeline de arte:** assets gerados/masterizados por script com metadados e normalização de imagem.

## Arquitetura

A simulação é TypeScript puro e a fonte da verdade; Phaser e o DOM são apenas views que leem o estado e emitem comandos.

```text
HTML UI (DOM) ──┐
                ├── GameApp ──> GameSimulation ──> Cats / Hotel / Economy
Phaser Views ───┘
```

- `src/simulation/` concentra regras puras (decisões de gato, navegação, economia, placement, produção, save).
- `src/game/` contém a cena Phaser, views e reconciliação incremental (`viewSync.ts`).
- `src/ui/` usa dirty-keys para atualizar painéis só quando os valores mudam, sem framework de estado.
- `src/data/` guarda conteúdo e balanceamento data-driven (`balance.ts`, `cats.ts`, `roomTypes.ts`).

## Exemplos

A simulação é executada sem Phaser e com RNG injetado (determinístico nos testes):

```ts
import { GameSimulation } from "./src/simulation/GameSimulation"

const rng = () => 0.5
const sim = GameSimulation.newGame(rng)

sim.money                // 500
sim.privateRoomCount()   // 2 quartos privativos iniciais
sim.guestQueue.length    // 2 ofertas esperando
```

Comandos úteis:

```bash
npm run dev   # jogo no navegador
npm test      # suíte Vitest completa
npm run art   # regenera assets com o pipeline local (opcional)
```

## Rodando localmente

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + build de produção
npm test           # testes da simulação (Vitest)
npm run art        # regenera assets via pipeline local (opcional)
```

O CI em `.github/workflows/ci.yml` roda `npm run build` e `npm test` a cada push/PR.

## Testes

A suíte cobre simulação, decisões de gato, economia, placement, navegação, produção, save, onboarding, stress e sincronização de views — 16 arquivos de teste em `tests/`, executados com Vitest.

## Estrutura

```text
src/app/         GameApp e composição
src/simulation/  regras puras, economia, navegação, save v4
src/game/        Phaser: cena, views, overlay de construção, efeitos
src/ui/          HUD, painéis, modais e navegação inferior
src/data/        gatos, personalidades, mobília, receitas, balanceamento
src/audio/       serviço de áudio
src/types/       tipos do domínio
tests/           testes Vitest
tools/           pipeline de geração/masterização de arte
docs/            GRD, TDD, direção de arte e style sheet
```

## Documentação

- [docs/GRD.md](docs/GRD.md) — Game Requirements Document (regras, economia, IA).
- [docs/TDD.md](docs/TDD.md) — Technical Design Document (arquitetura e fórmulas).
- [docs/ART.md](docs/ART.md) e [docs/STYLE_SHEET.md](docs/STYLE_SHEET.md) — direção de arte.
- [CONTEXT.md](CONTEXT.md) — glossário de domínio e seams canônicos.

## Status

MVP jogável em evolução (v0.3 — Hotel Builder), com foco em arquitetura testável, separação simulação/rendering e balanceamento data-driven.
