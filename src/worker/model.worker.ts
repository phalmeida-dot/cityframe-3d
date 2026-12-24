import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { assertExportable, write3mf, writeObj, writeStl } from '../core/exporters';
import { generateModel, type ModelResult } from '../core/pipeline';
import { buildRelief, type ReliefResult } from '../core/relief';
import { browserPlatform } from './platform';
import type { FromWorker, ToWorker } from './protocol';

const wasm = Module({ locateFile: () => wasmUrl }).then((w) => { w.setup(); return w; });
wasm.catch(() => undefined); // reportado em cada generate
let last: ModelResult | null = null, relief: ReliefResult | null = null;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  const during = data.type;
  try {
    if (data.type === 'generate') {
      last = null;
      last = await generateModel(await wasm, browserPlatform, data.config, (stage, pct, params) => post({ type: 'progress', stage, pct, params }));
      const { solid: _solid, ...rest } = last;
      post({ type: 'result', result: rest }); // cópia: o worker conserva as malhas para exportar
    } else if (data.type === 'relief') {
      relief = null;
      relief = buildRelief(await wasm, data.depth, data.options);
      const { solid: _solid, ...rest } = relief;
      post({ type: 'relief', result: rest });
    } else {
      const src = data.target === 'relief' ? relief : last;
      if (!src) throw new Error('NO_MODEL');
      assertExportable(data.format === '3mf' ? src.layersGate : src.gate);
      const bytes = data.format === 'stl' ? writeStl(src.solid) : data.format === 'obj' ? writeObj(src.solid, data.title)
        : write3mf(src.layers.map((l) => ({ mesh: l.mesh, name: data.names[l.key] ?? l.key, color: data.colors[l.key] ?? l.color })), data.title);
      post({ type: 'file', target: data.target, format: data.format, bytes }, [bytes.buffer]);
    }
  } catch (e) { post({ type: 'error', message: e instanceof Error ? e.message : String(e), during, target: data.type === 'export' ? data.target : undefined }); }
};
