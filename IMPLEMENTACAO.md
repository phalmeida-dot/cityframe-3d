# CityFrame 3D — implementação (v1.0 · 24/12/2026)

App estático que gera STL, 3MF multicolor e OBJ de qualquer área do planeta a partir de mapas abertos. Não tem backend, login nem chaves. O código foi escrito do zero; do projeto Lovable só vieram conceitos (moldura, perfis de impressão, PT/EN).

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` / `npm run dev` | instala / abre em desenvolvimento |
| `npm run typecheck` · `npm test` · `npm run build` | tipos · testes unitários · build em `dist/` |
| `npm run cli -- --preset teatro-amazonas --out ../validacao-stl` | mesmo pipeline em Node (`--help` lista as opções; aceita `--lat --lon --area --name`) |
| `npm run preview` e depois `node tools/e2e.mjs [cenários]` | teste no Chrome real contra o build, no subcaminho `/cityframe-3d/` |

Para publicar, sirva o conteúdo de `dist/` em `https://phalmeida-dot.github.io/cityframe-3d/`. O `.nojekyll` já está incluído: sem ele o Jekyll esconderia um arquivo que começa com `_`. Nada foi publicado e nenhum repositório foi criado.

## Arquitetura

```
src/core/       pipeline puro, igual no navegador e no Node
  sources.ts    ordem das fontes, espelhos, recusa de resposta vazia, relatório do que foi usado
  osm.ts        XML/JSON OSM → feições: multipolígonos, buracos, building:part, linha de costa
  ofm.ts        tiles vetoriais OpenFreeMap → mesmas feições
  terrarium.ts  relevo: decodificação, NoData, espículas, amostragem
  heights.ts    height → levels×3 + telhado → estimativa por tipo e área
  pipeline.ts   limpeza 2D, recorte, relevo, prédios, moldura, união, peças por cor
  solids.ts     heightfield, faixas, reparo e fechamento da malha     roofs.ts  telhados
  landmarks.ts  complementos de monumentos      text.ts + font.json  texto da placa
  quality.ts    solda por posição, conferência de arestas, portão de qualidade
  exporters.ts  STL binário, 3MF, OBJ
src/worker/     Web Worker com o WASM (`?url` + `locateFile`)      src/ui/  React, MapLibre, Three.js
cli/            linha de comando e plataforma Node (pngjs, cache em disco)
```

Como a peça fica estanque:

1. **Camadas aninhadas.** Terreno, água, verde e vias são prismas 2D cortados por cópias deslocadas do mesmo relevo. Todas descem para dentro da base, então não há faces quase coincidentes entre elas.
2. **Prédios.** O recorte pela área útil é feito antes da extrusão. A base desce abaixo da menor cota do terreno sob a planta. Vizinhos se sobrepõem em 0,02 mm. Parte suspensa sem apoio desce até o chão.
3. **União booleana** com `manifold-3d`, seguida de solda por posição (como o fatiador lê o STL). Contato só por aresta recebe um filete mínimo, cavidade interna é preenchida e corpo solto ganha pilar.
4. **Portão de qualidade** sobre a malha que será gravada: status do Manifold, cada aresta com 2 faces em sentidos opostos, volume, corpo único, tamanho e mesa. Qualquer reprovação bloqueia a exportação.

## Resultados (24/12/2026)

- `npx tsc --noEmit`: sem erros. `npm run build`: concluído.
- `npx vitest run`: **39 de 39** testes. Cobrem Terrarium, OSM (multipolígono, buraco, `building:part`, costa), alturas, recorte, fontes, 10 formas de telhado, pipeline completo, quality gate e escritores.
- Chrome headless, 1440×900 e 390×844: os **8 presets** geraram e foram aprovados, sem overflow horizontal e com 0 erros de console. STL, 3MF e OBJ foram baixados pela interface. "Machu Picchu" leva ao Peru.
- Queda de fontes: com a API OSM e o Overpass bloqueados, o app usou o OpenFreeMap e avisou; com tudo bloqueado, mostrou erro sem oferecer exportação. No teste real do Overpass, três espelhos falharam (um sem conexão, dois com 504) e o maps.mail.ru respondeu.

### trimesh nos 3 STLs (`validacao-stl/validate.py`), 150×150 mm, com moldura

| Arquivo | Triângulos | watertight | winding | Bordas | >2 faces | Corpos | Volume | Dimensões (mm) |
|---|---|---|---|---|---|---|---|---|
| teatro-amazonas-manaus.stl | 27.634 | True | True | 0 | 0 | 1 | 152,33 cm³ | 150 × 150 × 22,10 |
| machu-picchu-peru.stl | 118.854 | True | True | 0 | 0 | 1 | 757,63 cm³ | 150 × 150 × 78,43 |
| veneza-italia.stl | 141.704 | True | True | 0 | 0 | 1 | 107,86 cm³ | 150 × 150 × 15,21 |

Há também 3MF e OBJ de cada área; todas as peças por cor dos 3MF são estanques no trimesh.

### Dados usados em cada área

| Área | Mapa | Água | Relevo | Prédios no modelo | Alturas mapeadas / estimadas* |
|---|---|---|---|---|---|
| Teatro Amazonas (560 m) | API OSM | nenhuma na área | Terrarium z15, 28–51 m | 607 de 608 | 4 / 605 |
| Machu Picchu (1,3 km) | API OSM | API OSM | Terrarium z15, 1.855–2.582 m (75 mm na peça) | 111 de 112 | 0 / 111 |
| Veneza (1,1 km) | API OSM | API OSM + OpenFreeMap (a lagoa sai da área) | Terrarium z15, 0–12 m | 1.484 de 1.566 | 1.030 / 1.000 |

\* Conta cada `building:part` separadamente. No Teatro Amazonas, 3 das 4 "mapeadas" são as partes do complemento descrito abaixo, não dados do OSM.

## Limitações conhecidas

- **Monumentos simplificados.** O OSM só tem o contorno do Teatro Amazonas, então corpo, telhado e cúpula são volumes com medidas aproximadas (escolhidas por mim, não levantadas). A Torre Eiffel usa um perfil curvo maciço, sem os arcos nem a treliça. O Cristo é uma figura simples, ampliada de forma simbólica na escala do Rio. A interface avisa nesses casos.
- **Relevo do Rio.** A fonte global subestima picos estreitos: cerca de 304 m no Pão de Açúcar (real: 396 m) e 648 m no Corcovado (real: cerca de 710 m).
- **Alturas em Manaus e Machu Picchu** são quase todas estimadas, porque não estão mapeadas.
- **Chão urbano suavizado** em cerca de 35 m, porque o modelo de elevação inclui telhados. Encostas são preservadas.
- **Presets com prédios mais altos que a escala** para dar leitura: Teatro 1,3×, Machu Picchu 1,5×, Veneza 1,2×. O Rio usa relevo 1,3×. Ajustável na interface.
- **Pontes** saem maciças até a água; não há vão livre. Árvores isoladas não são modeladas.
- **Áreas acima de cerca de 4 km** usam direto o OpenFreeMap, com menos detalhe. O Rio (7,6 km) é o preset mais pesado: levou cerca de 1 minuto nesta máquina; os demais, de 5 a 35 segundos.
- **Triângulos de área zero.** Sobram alguns, colineares (1 a 84 por STL). Não abrem a malha.
- **Impressão física e fatiadores** (Bambu, Prusa, Cura) não foram testados.
- **API OSM** é o serviço de edição do OpenStreetMap. Serve ao uso pessoal; com muito tráfego, convém priorizar outra fonte. Respostas ficam em cache por 7 dias.

## Licenças

Mapa © OpenStreetMap contributors (ODbL): ao distribuir modelos, mantenha o crédito. Relevo: Terrain Tiles (AWS Open Data / Mapzen). Tiles: OpenFreeMap © OpenMapTiles. Texto da placa: DejaVu Sans Bold (licença livre), convertida por `tools/make-font.py`. manifold-3d: Apache-2.0.

---

# v2.4 (25/12/2026)

Salto sistêmico de detalhamento arquitetônico e escultórico em todas as 35 tipologias (1.302 destinos) e marcos dedicados, com variação determinística por semente (`Kit.seed` / `mix()` / `vary()` / `pick()`), esculturas e árvores orgânicas por campos de distância (`src/core/monument/sculpt.ts`), e renderização PBR com normais suaves nas curvas, variação tonal sutil e oclusão de ambiente no preview (`src/ui/look.ts`).

- **Kit (`kit.ts`)**: variação determinística por semente, caixilhos e traçaria em vãos/rosáceas, aduelas e peitoris, telhas/ardósia/chapas com cumeeira e espigões, gomos de cúpulas (`gores()`), dentículos (`comb()`).
- **Esculturas e árvores (`sculpt.ts`)**: malhas fechadas por level-set (Manifold) para Cristo (`open`), Liberdade (`torch`), Buda (`seated`), equestre (`horse`), herói em pé/espada (`stand`/`sword`) e árvores orgânicas (`broad`, `cypress`, `pine`, `palm`), integradas a `typologies.ts` e `saopaulo.ts`.
- **35 tipologias (`typologies.ts`)**: correção do telhado `flare()` em `castle/tenshu` e `pagoda/square` (sem vão flutuante), espessura mínima reforçada em `top()`, `cone()` e `spire()`, além de soco, frisos de andar, cunhais, cornijas com dentículos, gomos de cúpulas, contraventamento em pontes, coroa/heliponto em arranha-céus, velário no Coliseu, espelho d'água e ciprestes no Taj Mahal, pedestal Art Déco no Cristo e Fort Wood em estrela na Estátua da Liberdade.
- **Preview (`ui/look.ts`, `ui/Preview3D.tsx`)**: materiais físicos por peça, normais com quebra de quina (`creased`), luz de estúdio e oclusão de ambiente em espaço de tela (sem alterar a geometria STL/3MF exportada).

---

# v2.1 (24/12/2026)

As seções acima descrevem a v1.0. Esta cobre o que a v2.1 acrescenta.

## Módulos novos

```
src/data/catalog.json          1.300 destinos em formato compacto (chunk próprio, sob demanda)
src/core/catalog.ts            decodificação, busca sem acento, filtros
src/core/solo.ts               "Só o monumento": escala até caber, plinto, piso, placa
src/core/surroundings.ts       janelas, platibandas, telhados e tons do entorno
src/core/monument/dedicated.ts ponto, rumo e projeto dos 3 marcos de Manaus
src/core/monument/design.ts    destino → projeto determinístico (estilo, medidas, cores)
src/core/monument/kit.ts       peças comuns: colunas, janelas, cornijas, balaustradas
src/core/monument/{teatro,ponte,mercado}.ts   modelagem dedicada
src/core/monument/typologies.ts               geradores das 35 tipologias
src/ui/CatalogPanel.tsx        lista virtualizada e filtros
tools/build-catalog.mjs        gera o catálogo; tools/catalog-curation.mjs guarda a curadoria manual
```

## Decisões

- **Memória do WASM.** Cada subtração carregava o histórico de malhas de origem das anteriores, que dobrava a cada peça de cor e derrubava o WASM. `settled()` (solids.ts) usa `asOriginal()` para zerar esse histórico no acumulado.
- **Clique.** Cada triângulo de prédio e monumento guarda a estrutura dona (`LayerResult.owner` → `ModelResult.structures`). Movimento de ponteiro conta como arrasto e não seleciona.
- **"Ver monumento".** Testa ângulos, do mais baixo ao mais alto e pelos dois lados da fachada, e fica no primeiro em que os vizinhos não tapam a frente.
- **Cores do OSM têm prioridade.** Os tons do entorno só entram em prédios sem cor mapeada; com "Cores dos prédios" desligado, tudo volta a uma cor.

## Recriar o catálogo

`node tools/build-catalog.mjs` (respostas do Wikidata ficam em `.cache/catalog`; `--refresh` baixa de novo). Itens sem coordenada, demolidos, fora do país declarado ou que são cidades são descartados.

## Verificação

`npm test` (154 testes), `node tools/e2e.mjs catalogo solo marcoTeatro marcoPonte marcoMercado …` e `../validacao-stl-v21/validate_v21.py` (trimesh). Números e limitações da v2.1: `validacao-stl-v21/RELATORIO-CLAUDE.md`, fora do repositório.
