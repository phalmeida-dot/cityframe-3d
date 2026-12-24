import type { ModelResult } from '../core/pipeline';
import type { ModelConfig } from '../core/types';

export type ExportFormat = 'stl' | '3mf' | 'obj';
export type ToWorker = { type: 'generate'; config: ModelConfig } | { type: 'export'; format: ExportFormat; names: Record<string, string> };
export type FromWorker =
  | { type: 'progress'; stage: string; pct: number; params?: Record<string, string | number> }
  | { type: 'result'; result: Omit<ModelResult, 'solid'> }
  | { type: 'file'; format: ExportFormat; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'error'; message: string; during: 'generate' | 'export' };
