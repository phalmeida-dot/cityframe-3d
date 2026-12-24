import type { ModelResult } from '../core/pipeline';
import type { DepthMap, ReliefOptions, ReliefResult } from '../core/relief';
import type { ModelConfig } from '../core/types';

export type ExportFormat = 'stl' | '3mf' | 'obj';
export type Target = 'model' | 'relief';
export type ToWorker =
  | { type: 'generate'; config: ModelConfig }
  | { type: 'relief'; depth: DepthMap; options: ReliefOptions }
  /** `names` e `colors` são indexados pela chave da peça; as cores ajustadas na interface valem sem gerar de novo. */
  | { type: 'export'; target: Target; format: ExportFormat; title: string; names: Record<string, string>; colors: Record<string, string> };
export type FromWorker =
  | { type: 'progress'; stage: string; pct: number; params?: Record<string, string | number> }
  | { type: 'result'; result: Omit<ModelResult, 'solid'> }
  | { type: 'relief'; result: Omit<ReliefResult, 'solid'> }
  | { type: 'file'; target: Target; format: ExportFormat; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'error'; message: string; during: ToWorker['type']; target?: Target };

export interface DepthTo { rgba: Uint8ClampedArray; width: number; height: number }
export type DepthFrom =
  | { type: 'progress'; stage: 'download' | 'infer'; pct: number; mb: number }
  | { type: 'depth'; width: number; height: number; data: Float32Array<ArrayBuffer> }
  | { type: 'error'; stage: 'download' | 'infer'; message: string };
