# CityFrame 3D

**v2.4 · 25/12/2026** · [Abrir o app](https://phalmeida-dot.github.io/cityframe-3d/)

Gera, direto no navegador, arquivos prontos para impressão 3D (**STL** binário, **3MF** multicolor e **OBJ**) de qualquer área turística do planeta, a partir de mapas abertos: relevo real, prédios e monumentos, vias, água, áreas verdes e moldura opcional com placa em alto-relevo.

- 100% estático (GitHub Pages): sem backend, sem login e sem chaves de API.
- Relevo: Terrain Tiles (Terrarium) da AWS Open Data.
- Mapa: API do OpenStreetMap, com fallback para espelhos globais da Overpass e para os tiles vetoriais do OpenFreeMap. Inclui `building:part`, telhados, multipolígonos com pátios e linha de costa.
- Geometria: todos os sólidos são construídos e unidos com `manifold-3d` (WASM). Um controle de qualidade confere estanqueidade, arestas, volume, corpo único, dimensões e mesa, e bloqueia a exportação se algo falhar.
- Catálogo com 1.300 destinos em 120 países (Wikidata, CC0), busca mundial (Nominatim) e 8 cenas prontas: Teatro Amazonas, Torre Eiffel, Pão de Açúcar & Cristo, Coliseu, Machu Picchu, Manhattan, Veneza e Santorini.
- Interface em PT-BR com alternador para inglês.

## Novidades da v2.1

- **Catálogo de 1.300 destinos**: busca sem acento por nome, cidade ou país, filtros por continente, país e tipologia, destaques de Manaus. Carrega sob demanda; escolher um destino já gera o modelo.
- **Modelagem própria dos marcos de Manaus**, conferida com fotos livres: Teatro Amazonas refeito (escadarias, esplanada, frontão curvo, cúpula), Ponte Rio Negro e Mercado Adolpho Lisboa.
- **35 tipologias paramétricas** (pontes, templos, castelos, torres, estádios…) para os demais destinos. 65 têm forma, medidas ou cores conferidas à mão; os outros 1.232 usam o modelo da tipologia, com medidas do Wikidata quando existem. O app avisa qual é o caso.
- **Só o monumento**: a peça isolada, ampliada, sobre base com placa.
- **Detalhar prédios do entorno** (ligado por padrão): janelas, telhados e tons.
- **Clique no preview 3D**: seleciona o prédio e leva a câmera até ele; "Ver monumento", "Focar estrutura", "Ver tudo" e Esc.

CLI: `npm run cli -- --dest teatro-amazonas [--solo] [--no-detail-surroundings] --out ../validacao-stl-v21`

## Novidades da v2.0

- **Teatro Amazonas detalhado**: pórtico neoclássico com colunas e frontão, escadaria frontal, fachada rosa com arcos e cantarias claras, tambor, cúpula em mosaico (amarelo, verde e azul), lanternim e calçamento em ondas do Largo de São Sebastião, cada peça como sólido fechado.
- **3MF multicolorido por peça** (AMS/MMU): cada parte sai como objeto próprio com sua cor.
- **Cores reais do OSM**: lê building:colour, roof:colour e materiais, e pinta prédios e telhados no preview e no 3MF.
- **Fotos de referência + paleta**: fotos livres do Wikimedia Commons/Wikipedia com crédito e licença, upload de fotos próprias e extração de paleta por região, aplicável às peças.
- **Relevo de fachada por foto**: Depth Anything V2 Small (Apache-2.0) roda no navegador, baixado só quando o recurso é usado; gera placa em relevo exportável em STL/3MF.
- **Reconstruir monumento com IA (opcional)**: com a chave Gemini do próprio usuário (guardada só no navegador), 1 a 4 fotos viram uma descrição JSON revisável, e o motor paramétrico gera a malha fechada. Mapillary opcional com token do usuário.
- Link externo discreto "Abrir no Google Earth (referência visual)"; nenhuma imagem do Google é importada.

CLI: npm run cli -- --preset teatro-amazonas --out ../validacao-stl-v2 · npm run cli -- --relief-test --out ../validacao-stl-v2

## Desenvolvimento

```bash
npm ci
npm run dev
npm run typecheck && npm test && npm run build
npm run cli -- --preset machu-picchu --out ../validacao-stl   # mesmo pipeline, em Node
```

Detalhes em [IMPLEMENTACAO.md](IMPLEMENTACAO.md).

## Créditos

Mapa © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Relevo: Terrain Tiles, AWS Open Data / Mapzen. Tiles: [OpenFreeMap](https://openfreemap.org) © OpenMapTiles. Texto da placa: DejaVu Sans Bold. Catálogo: Wikidata (CC0), com limites de países do Natural Earth (domínio público). Fotos: Wikimedia Commons (créditos exibidos no app). Profundidade: Depth Anything V2 Small via Transformers.js.
