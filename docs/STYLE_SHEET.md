# CAT HOTEL — Style Sheet (Cozy Sticker Storybook)

Status: v1.0 — pós-produção do MVP. Referência obrigatória para qualquer asset novo (ART.md §32, §38).
Pergunta-guia: "conseguimos gerar algo compatível daqui a seis meses?" — este documento é a resposta.

---

## 1. MODELO E PIPELINE (produção assistida por IA)

| Parâmetro | Valor |
|---|---|
| Endpoint | `POST http://localhost:20128/v1/images/generations` |
| Modelo | `cx/gpt-5.5-image` |
| Geração pura | `{"model","prompt","n":1}` — **NUNCA enviar `size`** (backend rejeita) |
| Edição/derivação | `{"model","prompt","image":"data:image/png;base64,..."}` (1 imagem de referência) |
| Saída | `data[0].b64_json`, PNG ~1254×1254 |
| Timeout / retry | 180s por chamada; 1 retry após 5s em falha HTTP |
| Não usar | `/v1/images/edits` (500), `chat/completions` com este modelo (400) |

Pipeline obrigatório (ART.md §31–35): **master aprovado → derivar por edição → strips em composição única → slice (gap-detection) → normalize → chroma-key → PNG transparente**.
Nunca gerar frames individuais. Nunca gerar cena composta para móveis.

Ferramental: `tools/art-lib.mjs` (biblioteca) + `tools/generate-art.mjs` (orquestrador idempotente, log em `tools/art-log.json`).

---

## 2. PALETA (extraída dos assets aprovados)

Cores dominantes medidas nos masters aprovados (bins de 16 níveis):

| Uso | Hex aproximado | Notas |
|---|---|---|
| Outline principal | `#4A3728` (medido ~`#383828`–`#583818`) | marrom muito escuro/quente, NUNCA preto puro (ART.md §12) |
| Laranja tabby (pelagem) | `#E09A5F`, `#D8A858` | base quente dessaturada |
| Tigrado escuro / manchas | `#C88848`, `#C67F42` | listras e patches |
| Creme (peito/focinho) | `#F8D888`, `#F3DCB8` | áreas claras da pelagem |
| Terracota / acento quente | `#D84828`, `#C97F5A` | bolinha de lã, tigelas, tapete |
| Azul acinzentado (pelagem gray, céu) | `#8898B8`, `#7898A8` | o único frio do conjunto, sempre suave |
| Parede | `#F2E4CF` (~`#F8E8D0`) | chapada, padrão de pontos quase invisível |
| Piso (madeira clara) | `#E3C294`, `#DCB98A` | pranchas horizontais suaves |
| Olhos | verde `#5D8A4F` com brilho branco | âmbar permitido na variante black |

Regras: quente > frio; dessaturado > saturado; cenário menos saturado que personagens (ART.md §16).
**Proibido**: magenta/hot pink no desenho (colide com o chroma-key), neon, preto puro, gradientes.

---

## 3. PROMPT-BASE POR CATEGORIA

Bloco de estilo comum (`STYLE.base` em `tools/art-lib.mjs`):

> Cozy storybook sticker illustration from a children's book: soft rounded shapes, slightly chunky cute proportions, thick soft DARK WARM BROWN outline (#4a3728) around every shape, warm slightly desaturated flat colors, very few interior details, big readable eyes, hand-drawn paper-cutout sticker feel with a small artisanal imperfection. NOT 3D, not photorealistic, no gradients, no heavy pure-black outlines, no neon colors, not overly polished generic mobile-game vector art.

Bloco de fundo (`STYLE.bg` — obrigatório em todo asset que precisa de alpha):

> The background must be a solid flat pure magenta (#FF00FF) filling the whole canvas behind the subject; the subject must not touch the canvas edges; no drop shadows, no shadows touching the subject; the artwork itself must not contain magenta or hot pink colors; no text, no letters, no numbers, no labels, no watermarks, no frame borders.

### Gatos
- Master: gato adulto inteiro, **vista lateral estrita virado para a direita**, cabeça = 40–45% da altura, corpo compacto, pernas curtas, olhos verdes enormes, cauda enrolada para cima. Gatos pedem explicitamente: *"No white die-cut sticker border — clean silhouette edges"* (legibilidade a ~100 px).
- Variantes (7): edição do master — "Redraw the EXACT same cute sticker cat character, changing ONLY the fur: …" + checklist de traços (cabeça grande, olhos enormes, corpo compacto, pernas curtas) + "Do NOT make the cat realistic / slim / long-legged".
- Strips: edição da variante — "exactly N frames in ONE single horizontal row, evenly spaced, identical size, equal gaps". Poses: idle=respiração; walk=ciclo diagonal de 4; sleep=enroladinho de 2; interact=sentado brincando de 4.
- Fallback SVG paramétrico no mesmo estilo (jamais deixar o jogo sem asset).

### Mobília
- Sempre 1 objeto único, centralizado, perspectiva lateral dollhouse (ART.md §15, §17). Leitura < 1s.
- Masters: `bed-basic`, `hideout-box`, `toy-ball`. Derivados por edição: "REPLACE the object in the reference with …, keep same style/outline/palette". Borda branca sutil de adesivo é aceitável aqui.
- IDs canônicos ver `src/game/assetManifest.ts` (15 itens).

### Cenários (rooms)
- Mais simples e menos saturados que personagens. `wall` 512×256 e `floor` 512×128 são **tiles opacos full-bleed** (sem magenta, sem chroma-key, resize cover); `window`, `door`, `room-frame` são sprites com magenta + key.
- `room-frame`: contêiner de quarto vazio estilo casinha de bonecas, outline marrom grosso, sem mobília.

### UI
- Ícones 256×256 (canvas, conteúdo ~80%): flat, arredondados, outline `#4A3728`, um único glifo. Partículas 128×128 (conteúdo ~85%): coração vermelho quente (NUNCA magenta), estrela, poeira, Zzz, migalhas.

---

## 4. PARÂMETROS DE SAÍDA

| Categoria | Canvas final | Âncora | Observação |
|---|---|---|---|
| Frames de gato | 512×512 | bottom-center, baseline na borda inferior | trim → fit ~90% → pad centralizado |
| Mobília | 512×512 | bottom-center | 1 sprite estático (GRD §57) |
| window/door/room-frame | 512×512 | bottom-center, fill 0.95 | |
| wall / floor | 512×256 / 512×128 | full-bleed | tileável horizontal |
| Ícones / partículas | 256 / 128 | centrado | |

Cleanup padrão: chroma-key magenta (distância de cor + magenta-ness com guarda `b>140` para não matar vermelhos/rosas legítimos), erosão de alpha 1px, despill, preservação de alpha nativo do modelo. Normalização: `trim → resize fit → extend bottom-center`.

Animação in-game: 6–8 FPS, sensação stop-motion (ART.md §21–22); 12 frames-base por gato (idle 2, walk 4, sleep 2, interact 4).

---

## 5. EXEMPLOS APROVADOS (referência de ouro)

Estes arquivos são a régua de consistência; compare todo asset novo contra eles:

- `public/assets/_masters/cat-master.png` — proporção/pose/olhos/outline canônicos
- `public/assets/_masters/cat-tuxedo.png`, `cat-gray.png` — derivação fiel de pelagem
- `public/assets/furniture/bed-basic.png`, `hideout-box.png`, `toy-ball.png` — masters de mobília
- `public/assets/furniture/scratcher-tower.png` — objeto complexo ainda legível
- `public/assets/rooms/room-frame.png` — contêiner de quarto
- `public/assets/ui/icon-stress.png`, `particle-heart.png`

## 6. EXEMPLOS REJEITADOS (o que não repetir)

1. **Derivação "realista"** (1ª rodada de variantes, modelo anterior): o modelo estilizou os gatos para proporções realistas — pernas longas, cabeça pequena, um olho pequeno, sumiu com a borda de adesivo. Reprovado por quebra de proporção/estilo. Correção: checklist explícito de traços + "do NOT make the cat realistic".
2. **Borda branca die-cut nos gatos** (modelo anterior): colava um halo branco em volta do sprite; reprovado para uso in-game a ~100 px. Correção: "no white die-cut sticker border, clean silhouette edges" nos prompts de gato.
3. **Grade 2×2 em strips**: quando o layout voltava quadrado com grade, o fatio por largura igual gerava frames com meio gato cada. Correção: QA por detecção de clusters (gap-detection) antes do slice + retry.
4. **Ícone com fundo não removido** (`icon-energy`, 1 tentativa): QA de cantos opacos pegou e o retry regerou limpo. QA programático é obrigatório — nunca confiar na primeira saída.

---

## 7. CHECKLIST DE QUALIDADE (quality gate ART.md §46)

Antes de aprovar qualquer asset: estilo combina com os masters · escala correta · boa leitura pequeno (~100 px) · transparência limpa (cantos alpha=0) · perspectiva dollhouse lateral · sem detalhe invisível em gameplay · sem texto/marcas · sem magenta/hot pink no desenho · proporções do gato (cabeça 35–45%).

QA programático automático (já implementado): cantos transparentes, bbox de conteúdo entre 5% e 96% da tela, strips com exatamente N clusters de conteúdo. Reprovou → 1 retry → fallback SVG no mesmo estilo.
