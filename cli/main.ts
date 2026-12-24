import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import Module from 'manifold-3d';
import { assertExportable, write3mf, writeObj, writeStl } from '../src/core/exporters';
import { generateModel } from '../src/core/pipeline';
import { normalizeSpec } from '../src/core/monument/spec';
import { buildRelief, DEFAULT_RELIEF, syntheticDepth } from '../src/core/relief';
import { PRESETS } from '../src/core/presets';
import { DEFAULT_CONFIG, type ModelConfig, type ProfileId } from '../src/core/types';
import { partName } from '../src/ui/labels';
import { translator } from '../src/ui/i18n';
import { nodePlatform } from './platform';

const { values: a } = parseArgs({
  options: {
    preset: { type: 'string' }, lat: { type: 'string' }, lon: { type: 'string' }, area: { type: 'string' }, name: { type: 'string' },
    size: { type: 'string', default: '150x150' }, out: { type: 'string', default: './out' }, formats: { type: 'string', default: 'stl,3mf,obj' },
    source: { type: 'string', default: 'auto' }, profile: { type: 'string', default: 'fdm04' }, exaggeration: { type: 'string' },
    file: { type: 'string' }, pediment: { type: 'string' }, spec: { type: 'string' }, bearing: { type: 'string', default: '0' }, 'relief-test': { type: 'boolean' }, 'no-detail': { type: 'boolean' }, 'no-osm-colors': { type: 'boolean' },
    groove: { type: 'boolean' }, 'no-frame': { type: 'boolean' }, 'no-relief': { type: 'boolean' }, 'no-cache': { type: 'boolean' }, help: { type: 'boolean' },
  },
});
const preset = PRESETS.find((p) => p.id === a.preset);
if (a['relief-test']) {
  // Relevo de fachada com profundidade sintética: prova a geometria sem baixar o modelo de IA.
  const w = await Module(); w.setup();
  const r = buildRelief(w, syntheticDepth(), DEFAULT_RELIEF), dir = resolve(a.out!), file = a.file ?? 'relevo-teste';
  assertExportable(r.gate); assertExportable(r.layersGate); mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${file}.stl`, writeStl(r.solid));
  writeFileSync(`${dir}/${file}.3mf`, write3mf(r.layers.map((l) => ({ mesh: l.mesh, color: l.color, name: partName(l, translator('pt')) })), 'Relevo de teste'));
  console.log(`${file}: ${r.stats.triangles} tri, ${r.stats.sizeMm.map((v) => v.toFixed(1)).join(' × ')} mm`);
  process.exit(0);
}
if (a.help || (!preset && (!a.lat || !a.lon))) {
  console.log(`Uso: npm run cli -- --preset <id> [--out dir] [--size 150x150] [--formats stl,3mf,obj] [--profile fdm04|fdm06|resin]
     [--source auto|osm-api|overpass|openfreemap] [--exaggeration n] [--groove] [--no-frame] [--no-relief] [--no-cache]
     [--file nome-sem-extensão] [--pediment triangular|arched] [--no-detail] [--no-osm-colors] [--spec monumento.json --bearing graus]
     ou: npm run cli -- --lat <lat> --lon <lon> --area <m> --name "Nome"
     ou: npm run cli -- --relief-test [--out dir]
Presets: ${PRESETS.map((p) => p.id).join(', ')}`);
  process.exit(a.help ? 0 : 2);
}
const [w, d = w] = a.size!.split('x').map(Number);
const name = a.name ?? preset?.name ?? 'Local';
const cfg: ModelConfig = {
  ...DEFAULT_CONFIG, ...preset?.cfg, name, plaqueText: name, lat: +(a.lat ?? preset!.lat), lon: +(a.lon ?? preset!.lon), areaM: +(a.area ?? preset?.areaM ?? 800),
  widthMm: w, depthMm: d, profile: a.profile as ProfileId, source: a.source as ModelConfig['source'], roadStyle: a.groove ? 'groove' : 'raised', frame: !a['no-frame'], relief: !a['no-relief'],
};
if (a.exaggeration) cfg.exaggeration = +a.exaggeration;
if (a.pediment === 'arched') cfg.pediment = 'arched';
cfg.detailed = !a['no-detail']; cfg.osmColors = !a['no-osm-colors'];
if (a.spec) {
  const { spec, fixes } = normalizeSpec(readFileSync(resolve(a.spec), 'utf8'));
  if (fixes.length) console.log('ajustes na spec:', fixes.join('; '));
  cfg.monument = { spec, lat: cfg.lat, lon: cfg.lon, bearing: +a.bearing! };
}

const wasm = await Module();
wasm.setup();
const t0 = Date.now(), log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
const r = await generateModel(wasm, nodePlatform(a['no-cache'] ? null : resolve('.cache')), cfg, (stage, pct, p) => log(`${Math.round(pct * 100)}% ${stage} ${p ? JSON.stringify(p) : ''}`));
const { sizeMm, volumeCm3, ...rest } = r.stats;
log(`dimensões ${sizeMm.map((v) => v.toFixed(2)).join(' × ')} mm, ${volumeCm3.toFixed(1)} cm³`);
console.log(JSON.stringify(rest));
console.log('fonte:', JSON.stringify(r.source));
console.log('avisos:', JSON.stringify(r.notices));
console.log('gate sólido:', r.gate.ok ? 'APROVADO' : 'REPROVADO', JSON.stringify(r.gate.checks));
for (const l of r.layers) console.log(`  camada ${l.key} ${l.color}: ${l.stats.triangles} tri, ${l.stats.volumeCm3.toFixed(2)} cm³, estanque=${l.stats.watertight}, corpos=${l.stats.components}`);
const out = resolve(a.out!), file = a.file ?? preset?.file ?? name.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase();
mkdirSync(out, { recursive: true });
for (const f of a.formats!.split(',')) {
  assertExportable(f === '3mf' ? r.layersGate : r.gate);
  const bytes = f === 'stl' ? writeStl(r.solid) : f === 'obj' ? writeObj(r.solid, name) : write3mf(r.layers.map((l) => ({ mesh: l.mesh, color: l.color, name: partName(l, translator('pt')) })), name);
  writeFileSync(`${out}/${file}.${f}`, bytes);
  log(`${file}.${f} (${(bytes.length / 1e6).toFixed(1)} MB)`);
}
