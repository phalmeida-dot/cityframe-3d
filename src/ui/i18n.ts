export type Lang = 'pt' | 'en';
const T = {
  tagline: ['Qualquer lugar do mundo, pronto para imprimir em 3D', 'Any place on Earth, ready to 3D print'],
  search: ['Buscar lugar ou “lat, lon”', 'Search a place or “lat, lon”'], go: ['Buscar', 'Search'], searching: ['Buscando…', 'Searching…'],
  noResults: ['Nenhum lugar encontrado. Tente outro nome ou coordenadas.', 'No place found. Try another name or coordinates.'],
  searchError: ['A busca não respondeu. Tente de novo ou digite “lat, lon”.', 'Search did not respond. Try again or type “lat, lon”.'],
  place: ['Lugar', 'Place'], presets: ['Destinos prontos', 'Ready-made places'], area: ['Largura da área', 'Area width'],
  mapHint: ['Clique no mapa ou arraste o marcador para centralizar', 'Click the map or drag the marker to set the center'],
  size: ['Tamanho da peça', 'Print size'], custom: ['Personalizado', 'Custom'], width: ['Largura (mm)', 'Width (mm)'], depth: ['Profundidade (mm)', 'Depth (mm)'],
  bed: ['Mesa da impressora', 'Printer bed'], profile: ['Perfil de impressão', 'Print profile'], fdm04: ['FDM · bico 0,4', 'FDM · 0.4 nozzle'], fdm06: ['FDM · bico 0,6', 'FDM · 0.6 nozzle'], resin: ['Resina · 0,05', 'Resin · 0.05'],
  content: ['Conteúdo', 'Content'], relief: ['Relevo real', 'Real terrain'], buildings: ['Prédios e monumentos', 'Buildings and landmarks'], roads: ['Vias', 'Roads'], water: ['Água', 'Water'], green: ['Áreas verdes', 'Green areas'],
  roadStyle: ['Estilo das vias', 'Road style'], raised: ['Em relevo', 'Raised'], groove: ['Em sulco', 'Engraved'],
  exaggeration: ['Exagero do relevo', 'Terrain exaggeration'], buildingScale: ['Altura dos prédios', 'Building height'], base: ['Espessura da base', 'Base thickness'],
  frameSec: ['Moldura', 'Frame'], frame: ['Moldura de quadro', 'Picture frame'], frameWidth: ['Largura da moldura', 'Frame width'], plaque: ['Placa com o nome', 'Name plate'], plaqueText: ['Texto da placa', 'Plate text'],
  advanced: ['Avançado', 'Advanced'], source: ['Fonte dos mapas', 'Map source'], auto: ['Automática (recomendada)', 'Automatic (recommended)'],
  generate: ['Gerar modelo 3D', 'Generate 3D model'], cancel: ['Cancelar', 'Cancel'], regenerate: ['Gerar de novo', 'Generate again'],
  stale: ['Os ajustes mudaram. Gere de novo para atualizar o modelo e os arquivos.', 'Settings changed. Generate again to update the model and files.'],
  map: ['Mapa', 'Map'], model: ['Modelo 3D', '3D model'], empty: ['Escolha um lugar e gere o modelo para vê-lo aqui.', 'Pick a place and generate the model to see it here.'],
  reportEmpty: ['Os arquivos e a verificação aparecem aqui depois de gerar.', 'Files and the print check appear here after generating.'],
  layers: ['Camadas', 'Layers'], wireframe: ['Malha', 'Wireframe'], section: ['Corte', 'Section'], reset: ['Recentralizar', 'Reset view'], noWebgl: ['Este navegador não tem WebGL; a prévia não aparece, mas a exportação funciona.', 'This browser has no WebGL; the preview is unavailable but export still works.'],
  l_terrain: ['Terreno', 'Terrain'], l_water: ['Água', 'Water'], l_green: ['Verde', 'Green'], l_roads: ['Vias', 'Roads'], l_buildings: ['Prédios', 'Buildings'], l_frame: ['Moldura', 'Frame'], l_text: ['Texto', 'Text'],
  check: ['Verificação da peça', 'Print check'], approved: ['Aprovada para impressão', 'Approved for printing'], rejected: ['Reprovada: exportação bloqueada', 'Rejected: export blocked'],
  dims: ['Dimensões', 'Dimensions'], volume: ['Volume', 'Volume'], triangles: ['Triângulos', 'Triangles'], vertices: ['Vértices', 'Vertices'], watertight: ['Estanque', 'Watertight'], yes: ['Sim', 'Yes'], no: ['Não', 'No'],
  bodies: ['Corpos', 'Bodies'], scale: ['Escala', 'Scale'], reliefRange: ['Altitude', 'Elevation'], bCount: ['Prédios', 'Buildings'], heightsFrom: ['Alturas', 'Heights'], heightsVal: ['{m} mapeadas · {e} estimadas', '{m} mapped · {e} estimated'],
  of: ['{a} de {b}', '{a} of {b}'],
  g_manifold: ['Sólido válido (Manifold)', 'Valid solid (Manifold)'], g_edges: ['Arestas abertas / múltiplas / invertidas', 'Open / shared / flipped edges'], g_volume: ['Volume positivo', 'Positive volume'], g_components: ['Corpo único', 'Single body'], g_size: ['Tamanho pedido', 'Requested size'], g_bed: ['Cabe na mesa', 'Fits the bed'], g_layers: ['Peças por cor estanques', 'Color parts watertight'],
  exportT: ['Exportar', 'Export'], stlHint: ['Sólido único, uma cor', 'Single solid, one color'], mfHint: ['Peças por cor', 'One part per color'], objHint: ['Sólido único', 'Single solid'], exporting: ['Gravando…', 'Writing…'],
  data: ['Dados usados', 'Data used'], srcMap: ['Mapa', 'Map'], srcWater: ['Água', 'Water'], srcDem: ['Relevo', 'Terrain'], demVal: ['Terrain Tiles, zoom {z}', 'Terrain Tiles, zoom {z}'], off: ['desligado', 'off'], unavailable: ['indisponível', 'unavailable'], attempts: ['Fontes que falharam', 'Sources that failed'],
  notices: ['Avisos', 'Notices'], credits: ['Créditos', 'Credits'], errorT: ['Não foi possível gerar', 'Could not generate'],
  s_start: ['Preparando', 'Preparing'], s_osm: ['Baixando o mapa do OpenStreetMap', 'Downloading OpenStreetMap data'], s_overpass: ['Tentando o Overpass ({host})', 'Trying Overpass ({host})'], s_ofm: ['Baixando tiles do OpenFreeMap', 'Downloading OpenFreeMap tiles'], s_dem: ['Baixando o relevo', 'Downloading terrain'],
  s_clean2d: ['Limpando e recortando contornos', 'Cleaning and clipping outlines'], s_terrain: ['Modelando o relevo', 'Modeling terrain'], s_buildings: ['Erguendo prédios', 'Raising buildings'], s_union: ['Unindo em um sólido único', 'Merging into one solid'], s_layers: ['Separando peças por cor', 'Splitting parts by color'], s_done: ['Pronto', 'Done'],
  n_demUnavailable: ['O relevo não pôde ser baixado; o terreno saiu plano.', 'Terrain could not be downloaded; the ground is flat.'],
  n_emptyResponse: ['{source} respondeu sem dados para esta área e foi descartada.', '{source} returned no data for this area and was skipped.'],
  n_fallbackUsed: ['A fonte principal falhou; o mapa veio de {source}.', 'The main source failed; map data came from {source}.'],
  n_largeArea: ['Área grande: foram usados os tiles do OpenFreeMap, com menos detalhe por prédio.', 'Large area: OpenFreeMap tiles were used, with less detail per building.'],
  n_waterFromTiles: ['Parte da água sai dos limites da área e foi completada com o OpenFreeMap.', 'Some water extends past the area and was completed from OpenFreeMap.'],
  n_waterIncomplete: ['Há corpos d’água incompletos nos dados; pode faltar água no modelo.', 'Some water bodies are incomplete in the data; water may be missing.'],
  n_noBuildings: ['Não há prédios mapeados nesta área.', 'No buildings are mapped in this area.'],
  n_flatRelief: ['Terreno quase plano: {m} m de desnível.', 'Nearly flat ground: {m} m of relief.'],
  n_landmark: ['{name}: volume simplificado com medidas aproximadas, porque o mapa não descreve a forma.', '{name}: simplified volume with approximate dimensions, because the map lacks its shape.'],
  n_landmarkSymbolic: ['{name}: ampliado de forma simbólica para ser visível nesta escala.', '{name}: symbolically enlarged to be visible at this scale.'],
  n_missingGlyphs: ['A placa não tem estes caracteres: {chars}', 'The plate font lacks these characters: {chars}'],
  n_smallText: ['Texto da placa com {mm} mm de altura: pode perder nitidez. Use um nome mais curto.', 'Plate text is {mm} mm tall and may lose sharpness. Use a shorter name.'],
  e_coords: ['Coordenadas fora do limite.', 'Coordinates out of range.'], e_area: ['A área deve ter entre 100 m e 12 km.', 'Area must be between 100 m and 12 km.'], e_size: ['A peça deve ter de 40 a 400 mm por lado, com proporção de até 3:1.', 'Print must be 40 to 400 mm per side, up to a 3:1 ratio.'], e_base: ['A base deve ter de 2 a 20 mm.', 'Base must be 2 to 20 mm.'], e_scale: ['Exagero fora do limite.', 'Exaggeration out of range.'], e_frame: ['Moldura larga demais para este tamanho.', 'Frame too wide for this size.'], e_bed: ['A peça não cabe na mesa escolhida.', 'The print does not fit the selected bed.'],
  e_sources: ['Nenhuma fonte de mapas respondeu. Verifique a conexão e tente de novo.', 'No map source responded. Check your connection and try again.'], e_generic: ['Falha na geração: {m}', 'Generation failed: {m}'],
} as const satisfies Record<string, readonly [string, string]>;

export type Key = keyof typeof T;
export type Tr = (k: Key, p?: Record<string, string | number>) => string;
export const translator = (lang: Lang): Tr => (k, p) => {
  let s: string = T[k]?.[lang === 'pt' ? 0 : 1] ?? k;
  for (const [a, b] of Object.entries(p ?? {})) s = s.replace(`{${a}}`, String(b));
  return s;
};
