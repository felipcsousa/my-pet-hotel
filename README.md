# Cat Hotel — MVP

Pequeno hotel 2D para gatos com personalidades diferentes. Phaser + TypeScript + Vite, browser-first.

## Comandos

```bash
npm install        # dependências
npm run dev        # dev server (http://localhost:5173)
npm run build      # type-check + build de produção
npm test           # testes da simulação (Vitest)
npm run art        # regenera assets de arte via 9router (idempotente)
```

## Documentação

- `docs/GRD.md` — Game Requirements Document (regras do jogo, economia, IA)
- `docs/TDD.md` — Technical Design Document (arquitetura, fórmulas)
- `docs/ART.md` — Art Direction: Cozy Sticker Storybook
- `docs/STYLE_SHEET.md` — style sheet de arte (prompts base, paleta, cleanup)

## Arquitetura em uma frase

`GameSimulation` (TypeScript puro, testável) é a fonte da verdade; Phaser (`src/game`) e DOM (`src/ui`) são apenas views que leem estado e emitem comandos de volta via `GameApp`.

```
HTML UI (DOM) ──┐
                ├── GameApp ──> GameSimulation ──> Cats / Hotel / Economy
Phaser Views ───┘
```

## Arte

Assets gerados por pipeline controlado (modelo `ag/gemini-3.1-flash-image` via 9router local), master reference → variantes/strips por edição de imagem, normalização e chroma-key com `sharp`. Ver `tools/generate-art.mjs`.

## Tuning

Todos os parâmetros de balanceamento vivem em `src/data/balance.ts`. Nada hard-coded na lógica.
