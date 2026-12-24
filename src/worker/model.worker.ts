import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { assertExportable, write3mf, writeObj, writeStl } from '../core/exporters';
import { generateModel, type ModelResult } from '../core/pipeline';
import { browserPlatform } from './platform';
import type { FromWorker, ToWorker } from './protocol';

const wasm = Module({ locateFile: () => wasmUrl }).then((w) => { w.setup(); return w; });
wasm.catch(() => undefined); // reportado em cada generate
let last: ModelResult | null = null;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  const during = data.type;
  try {
    if (data.type === 'generate') {
      last = null;
      last = await generateModel(await wasm, browserPlatform, data.config, (stage, pct, params) => post({ type: 'progress', stage, pct, params }));
      const { solid: _solid, ...rest } = last;
      post({ type: 'result', result: rest }); // cópia: o worker conserva as malhas para exportar
    } else {
      if (!last) throw new Error('NO_MODEL');
      assertExportable(data.format === '3mf' ? last.layersGate : last.gate);
      const bytes = data.format === 'stl' ? writeStl(last.solid) : data.format === 'obj' ? writeObj(last.solid, last.config.name)
        : write3mf(last.layers.map((l) => ({ ...l, name: data.names[l.id] })), last.config.name);
      post({ type: 'file', format: data.format, bytes }, [bytes.buffer]);
    }
  } catch (e) { post({ type: 'error', message: e instanceof Error ? e.message : String(e), during }); }
};
