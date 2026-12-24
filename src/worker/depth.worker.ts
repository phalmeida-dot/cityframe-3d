import { env, pipeline, RawImage } from '@huggingface/transformers';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import type { DepthFrom, DepthTo } from './protocol';

/** Depth Anything V2 Small (Apache-2.0), revisão fixa. O motor WASM é servido pelo próprio app; só os pesos vêm do Hugging Face. */
const MODEL = 'onnx-community/depth-anything-v2-small', REVISION = '4472b7362082ad9968fee890ca0f1e5aca36b93d';
env.allowLocalModels = false;
const wasm = env.backends.onnx.wasm!;
wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
wasm.numThreads = 1; // o GitHub Pages não envia os cabeçalhos COOP/COEP exigidos por threads
const post = (m: DepthFrom, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

const load = () => pipeline('depth-estimation', MODEL, {
  revision: REVISION, dtype: 'q8', device: 'wasm',
  progress_callback: (p) => { if (p.status === 'progress' && /\.onnx/.test(p.file)) post({ type: 'progress', stage: 'download', pct: p.progress / 100, mb: p.loaded / 1e6 }); },
});
let model: ReturnType<typeof load> | null = null;

self.onmessage = async ({ data }: MessageEvent<DepthTo>) => {
  let stage: 'download' | 'infer' = 'download';
  try {
    post({ type: 'progress', stage, pct: 0, mb: 0 });
    model ??= load();
    const run = await model;
    stage = 'infer';
    post({ type: 'progress', stage, pct: 1, mb: 0 });
    const out = await run(new RawImage(data.rgba, data.width, data.height, 4).rgb()), one = Array.isArray(out) ? out[0] : out;
    const [height, width] = one.predicted_depth.dims.slice(-2), depth = Float32Array.from(one.predicted_depth.data as Float32Array);
    post({ type: 'depth', width, height, data: depth }, [depth.buffer]);
  } catch (e) {
    if (stage === 'download') model = null; // permite tentar de novo depois de uma queda de rede
    post({ type: 'error', stage, message: e instanceof Error ? e.message : String(e) });
  }
};
