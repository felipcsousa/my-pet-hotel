# CAT HOTEL — Art Direction Document v0.1 (Cozy Sticker Storybook)

Status: Pré-produção. Objetivo: identidade visual do MVP + regras para arte bonita, consistente e barata.

## 1. VISÃO ARTÍSTICA

Cat Hotel deve parecer um pequeno livro ilustrado interativo. NÃO busca: realismo, pixel art tradicional, animação extremamente fluida, cenários hiper detalhados, renderização complexa.

Deve comunicar: **aconchego, personalidade, legibilidade e leve imperfeição artesanal.**

Referência conceitual: storybook illustration + sticker art + paper cutout + soft cartoon + low-frame animation. Bonito o suficiente para screenshots comerciais, simples o bastante para produção rápida assistida por IA.

## 2. OBJETIVO PRINCIPAL

A arte deve maximizar: consistência; legibilidade em telas pequenas; personalidade dos gatos; reutilização; facilidade de animação; facilidade de geração; baixo custo de cleanup. Qualidade individual de cada asset é secundária à consistência do conjunto.

## 3. PRINCÍPIO CENTRAL

> Um asset simples em uma direção visual forte é melhor que um asset sofisticado em um estilo inconsistente.

A identidade vem de: silhueta, proporções, paleta, composição, animação, UI, repetição de linguagem visual — não da quantidade de detalhes.

## 4. ESTILO GERAL — Cozy Sticker Storybook

- formas arredondadas;
- personagens ligeiramente desproporcionais: cabeças grandes, corpos pequenos e compactos, pernas curtas;
- olhos muito legíveis;
- contorno suave;
- poucos detalhes internos;
- cores quentes;
- sombras simples;
- sensação de ilustração infantil sofisticada;
- elementos parecem quase adesivos ilustrados sobre um pequeno cenário.

## 5. O QUE EVITAR

- outlines pretos muito pesados;
- rendering 3D; gradientes excessivos; texturas fotográficas; iluminação realista;
- anatomia felina precisa; detalhes microscópicos; excesso de brilho ou saturação;
- assets em perspectivas inconsistentes;
- visual genérico de "mobile game vector art extremamente polido e plástico".

O jogo deve possuir pequena irregularidade artesanal.

## 6. FORMAS

- Gatos: círculos, ovais, triângulos arredondados, curvas.
- Móveis: retângulos arredondados, formas simples, poucos detalhes estruturais.
- Ambiente: linhas um pouco mais retas que personagens, criando contraste.

## 7. SILHUETAS

Todos os gatos devem ser reconhecíveis em tamanho reduzido, sem textura, apenas pela silhueta. Variação via: formato da cabeça, comprimento da cauda, tamanho do corpo, orelhas, volume da pelagem.

## 8. PROPORÇÕES DOS GATOS

```
cabeça = 35–45% da altura
corpo = compacto
pernas = curtas
olhos = maiores que proporção realista
cauda = altamente expressiva
```

Não usar proporção chibi extrema. O gato ainda deve ser inequivocamente felino.

## 9. FACE

Face é a parte visual mais importante. Elementos mínimos: dois olhos; nariz pequeno; boca opcional; sobrancelhas ou deformação equivalente; orelhas expressivas. A expressão deve ser compreensível em ~100 px de altura.

## 10. OLHOS

Estados mínimos: Neutral (normais); Happy (semicerrados ou curvos); Sleep (fechados); Stressed (mais abertos ou comprimidos). Preferir pequeno overlay de face em vez de sprites completos quando possível.

## 11. PALETA

Quente, levemente dessaturada, suave, agradável em sessões longas. Evitar cores neon como padrão.

## 12. COR DE CONTORNO

Preferencial: **marrom muito escuro ou cinza quente** (não preto puro). Outline pode ter pequenas variações de espessura — reforça sensação de desenho.

## 13. SOMBRA

Sombras simples. Personagens: soft ellipse embaixo do corpo. Objetos: shadow muito leve e consistente. Não bakear luz dramática nos assets.

## 14. ILUMINAÇÃO

Iluminação geral é responsabilidade do jogo (overlay quente, variação manhã/noite, tint, partículas, efeitos de janela). Assets relativamente neutros — evita versões diferentes de cada objeto.

## 15. PERSPECTIVA

**Dollhouse lateral**: elementos vistos predominantemente de lado, com leve indicação de profundidade. NÃO usar perspectiva isométrica. Móveis devem ter perspectiva compatível entre si.

## 16. CENÁRIOS

Cenários mais simples e menos saturados que gatos — personagens sempre dominam visualmente. Paredes: cores chapadas, padrões simples, pequenos detalhes. Não criar cenários excessivamente ilustrados.

## 17. MOBILIÁRIO

Cada móvel deve responder "o que é isso?" em menos de um segundo (arranhador parece arranhador; cama parece confortável; caixa parece caixa de papelão).

## 18. DETALHAMENTO

Só detalhes perceptíveis no tamanho final. Se o jogador não vê o detalhe em gameplay normal, ele não deveria estar no asset.

## 19–20. RESOLUÇÃO / DOWNSAMPLING

Produção ~512×512 px por frame (gatos); tamanho em gameplay ~100–200 px de altura. Produzir maior e reduzir depois (consistência, cleanup, antialiasing, retina). Nunca gerar direto no tamanho final.

## 21–22. ANIMAÇÃO / STOP-MOTION

Target **6–8 FPS** para animações de personagens (câmera/UI a 60 FPS): "smooth world + stepped character animation", propositalmente artesanal. Sensação stop-motion via: baixo frame rate, poses distintas, pequenas irregularidades, easing reduzido, transforms em runtime. Pequena variação de desenho entre frames é aceitável.

## 23. ANIMAÇÕES BASE DO MVP

Idle 2 frames; Walk 4 frames; Sleep 2 frames; Interact 4 frames. Total 12 frames-base.

## 24. ANIMAÇÃO PROCEDURAL (runtime)

- Respiração: scaleY 1 → 1.02 → 1;
- Feliz: pequeno bounce;
- Stress: micro shake;
- Curioso: head tilt;
- Atenção: ear twitch / pequena rotação;
- Pulo: tween vertical.

## 25. PRINCÍPIO DE ANIMAÇÃO

> Nunca criar seis frames quando um tween de três linhas produz resultado igualmente bom. Frame-by-frame fica para movimentos cuja silhueta realmente muda.

## 26–28. GATOS DO MVP

~8 variantes visuais; máximo reaproveitamento. Variáveis: cor, padrão, formato da pelagem, cauda, olhos. Aceitável 8 sprites completos. Padrões iniciais: orange tabby, gray, black, white, cream, tuxedo, calico, brown tabby (sem associação a raças).

## 29. PERSONALIDADE VISUAL

Lazy: postura baixa, olhos semicerrados. Playful: olhos maiores, cauda alta. Shy: corpo compacto, orelhas ligeiramente baixas. Aparência não determina mecanicamente personalidade.

## 30. PRODUÇÃO ASSISTIDA POR IA

Geração de imagem é parte do pipeline, não gerador irrestrito. **Pipeline controlado é obrigatório.**

## 31. MASTER REFERENCE

Antes de gerar dezenas de assets, aprovar 5 elementos: (1) um gato; (2) uma cama; (3) uma caixa; (4) um brinquedo; (5) uma sala. Eles tornam-se a referência principal do estilo.

## 32. STYLE SHEET

Manter documento visual com: paleta, outline, proporção, iluminação, perspectiva, materiais, exemplos aprovados e rejeitados. Todo novo asset é comparado com esse conjunto.

## 33. PIPELINE DE PERSONAGEM

```
Concept → Select → Clean Master Reference → Generate full animation strip
→ Normalize → Crop → Anchor → Cleanup → Atlas → In-game validation
```

## 34. REGRA DE SPRITE STRIP

Não gerar frames individualmente. Gerar `walk_strip` como uma única composição — reduz drift.

## 35. NORMALIZAÇÃO

Todos os frames: mesmo canvas, mesmo anchor (**bottom-center**), escala consistente, direção consistente.

## 36. TRANSPARÊNCIA

Personagem e móveis com background transparente. Evitar baked shadows quando a shadow será renderizada separadamente.

## 37. MOBILIÁRIO GERADO

Objetos gerados individualmente (cama; janela; caixa; tapete separadamente). Nunca "um quarto completo". O jogo compõe o cenário.

## 38. CONSISTÊNCIA DE LONGO PRAZO

Cada categoria mantém: imagens de referência, prompt base, parâmetros, tamanho, perspectiva, regras de cleanup. Pergunta: "conseguimos gerar algo compatível daqui a seis meses?"

## 39–43. UI / ÍCONES / TIPOGRAFIA

UI combina com a linguagem visual: cartões arredondados, sombras suaves, ícones simples, background opaco ou translúcido, alto contraste de texto, animações curtas. UI NÃO deve parecer: dashboard SaaS, RPG medieval, sci-fi, UI extremamente brilhante.

Ícones: flat, arredondados, contorno semelhante aos assets, poucos detalhes. Ícones de necessidades: comida, energia, diversão, stress.

Tipografia: fonte arredondada e altamente legível; nada decorativo no corpo da UI. Máx: 1 display + 1 UI (idealmente uma família).

## 43. FEEDBACK

Predominantemente visual: gato feliz = bounce + heart + happy eyes (em vez de "+5 Happiness").

## 44. PARTICLES

Com extrema moderação. Permitidos: coração, pequena estrela, poeira, crumbs, Zzz. Poucos elementos simultâneos.

## 45–46. ARTE FINAL VS MVP / QUALITY GATE

MVP precisa parecer coerente, não acabado. Prioridade: consistency > polish > detail. Asset só entra se: estilo combina; escala correta; boa leitura em gameplay; transparência limpa; perspectiva correta; sem detalhe desnecessário; não parece gerado de maneira inconsistente.

## 47. DIREÇÃO RESUMIDA

> Um livro infantil moderno transformado em uma pequena casa de bonecas interativa, com gatos ilustrados como adesivos animados em poucos frames.

Bonito o suficiente para chamar atenção, simples o suficiente para produzir rapidamente, flexível para dezenas de novos gatos e móveis no futuro.
