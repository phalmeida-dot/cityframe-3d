import type { Continent } from '../core/catalog';
import type { Category, Typology } from '../core/monument/design';

type Two = readonly [string, string];
/** Rótulos do catálogo, no mesmo pacote sob demanda que ele. */
export const CONTINENT_LABEL: Record<Continent, Two> = { SA: ['América do Sul', 'South America'], NA: ['América do Norte e Central', 'North & Central America'], EU: ['Europa', 'Europe'], AS: ['Ásia', 'Asia'], ME: ['Oriente Médio', 'Middle East'], AF: ['África', 'Africa'], OC: ['Oceania', 'Oceania'] };
export const CATEGORY_LABEL: Record<Category, Two> = {
  bridges: ['Pontes', 'Bridges'], towers: ['Torres e arranha-céus', 'Towers & skyscrapers'], churches: ['Igrejas', 'Churches'], temples: ['Templos e santuários', 'Temples & shrines'], castles: ['Castelos e fortalezas', 'Castles & fortresses'], palaces: ['Palácios, teatros e museus', 'Palaces, theatres & museums'],
  ruins: ['Ruínas e Antiguidade', 'Ruins & antiquity'], stadiums: ['Estádios', 'Stadiums'], gates: ['Arcos e portais', 'Arches & gates'], lighthouses: ['Faróis', 'Lighthouses'], statues: ['Estátuas e obeliscos', 'Statues & obelisks'], markets: ['Mercados e estações', 'Markets & stations'],
};
export const TYPE_LABEL: Record<Typology, Two> = {
  cable_bridge: ['Ponte estaiada', 'Cable-stayed bridge'], suspension_bridge: ['Ponte pênsil', 'Suspension bridge'], arch_bridge: ['Ponte em arco', 'Arch bridge'], lighthouse: ['Farol', 'Lighthouse'], windmill: ['Moinho de vento', 'Windmill'], triumphal_arch: ['Arco do triunfo', 'Triumphal arch'], pyramid: ['Pirâmide', 'Pyramid'],
  pagoda: ['Pagode', 'Pagoda'], amphitheatre: ['Anfiteatro', 'Amphitheatre'], stadium: ['Estádio', 'Stadium'], greek_temple: ['Templo clássico', 'Classical temple'], hindu_temple: ['Templo hindu', 'Hindu temple'], shrine: ['Santuário', 'Shrine'], buddhist_temple: ['Templo budista', 'Buddhist temple'], mosque: ['Mesquita', 'Mosque'],
  synagogue: ['Sinagoga', 'Synagogue'], mausoleum: ['Mausoléu', 'Mausoleum'], castle: ['Castelo', 'Castle'], fortress: ['Fortaleza', 'Fortress'], gate: ['Portal', 'Gate'], clock_tower: ['Torre do relógio', 'Clock tower'], tower: ['Torre', 'Tower'], skyscraper: ['Arranha-céu', 'Skyscraper'], cathedral: ['Catedral', 'Cathedral'],
  monastery: ['Mosteiro', 'Monastery'], church: ['Igreja', 'Church'], theatre: ['Teatro', 'Theatre'], palace: ['Palácio', 'Palace'], station: ['Estação', 'Station'], museum: ['Museu', 'Museum'], statue: ['Estátua', 'Statue'], obelisk: ['Obelisco', 'Obelisk'], market: ['Mercado', 'Market'], ruins: ['Ruínas', 'Ruins'], lattice_tower: ['Torre treliçada', 'Lattice tower'],
};
