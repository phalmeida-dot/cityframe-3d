# CityFrame 3D

**v1.0 · 24/12/2026** · [Abrir o app](https://phalmeida-dot.github.io/cityframe-3d/)

Gera, direto no navegador, arquivos prontos para impressão 3D (**STL** binário, **3MF** multicolor e **OBJ**) de qualquer área turística do planeta, a partir de mapas abertos: relevo real, prédios e monumentos, vias, água, áreas verdes e moldura opcional com placa em alto-relevo.

- 100% estático (GitHub Pages): sem backend, sem login e sem chaves de API.
- Relevo: Terrain Tiles (Terrarium) da AWS Open Data.
- Mapa: API do OpenStreetMap, com fallback para espelhos globais da Overpass e para os tiles vetoriais do OpenFreeMap. Inclui `building:part`, telhados, multipolígonos com pátios e linha de costa.
- Geometria: todos os sólidos são construídos e unidos com `manifold-3d` (WASM). Um controle de qualidade confere estanqueidade, arestas, volume, corpo único, dimensões e mesa, e bloqueia a exportação se algo falhar.
- Busca mundial (Nominatim) e 8 destinos prontos: Teatro Amazonas, Torre Eiffel, Pão de Açúcar & Cristo, Coliseu, Machu Picchu, Manhattan, Veneza e Santorini.
- Interface em PT-BR com alternador para inglês.

## Desenvolvimento

```bash
npm ci
npm run dev
npm run typecheck && npm test && npm run build
npm run cli -- --preset machu-picchu --out ../validacao-stl   # mesmo pipeline, em Node
```

Detalhes em [IMPLEMENTACAO.md](IMPLEMENTACAO.md).

## Créditos

Mapa © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Relevo: Terrain Tiles, AWS Open Data / Mapzen. Tiles: [OpenFreeMap](https://openfreemap.org) © OpenMapTiles. Texto da placa: DejaVu Sans Bold.
