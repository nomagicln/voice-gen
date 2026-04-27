import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export type BatchItemStatus =
  | 'pending' | 'submitted' | 'processing' | 'polling'
  | 'success' | 'failed' | 'abandoned' | 'skipped';

export interface BatchItem {
  input: string;
  output: string;
  status: BatchItemStatus;
  task_id?: string;
  file_id?: string | number;
  bytes?: number;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface BatchState {
  id: string;
  started_at: string;
  finished_at?: string;
  inputDir: string;
  outputDir: string;
  voice?: string;
  model?: string;
  concurrency?: number;
  overwrite?: boolean;
  continueOnError?: boolean;
  items: BatchItem[];
}

function batchPath(id: string): string {
  return path.join(paths().batchDir, `${id}.json`);
}

export async function saveBatch(b: BatchState): Promise<void> {
  await atomicWrite(batchPath(b.id), JSON.stringify(b, null, 2) + '\n');
}

export async function loadBatch(id: string): Promise<BatchState | null> {
  const p = batchPath(id);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(await fs.promises.readFile(p, 'utf8')) as BatchState;
  } catch {
    return null;
  }
}

export async function listOpenBatches(): Promise<string[]> {
  const dir = paths().batchDir;
  if (!fs.existsSync(dir)) return [];
  return (await fs.promises.readdir(dir))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''));
}

export async function deleteBatch(id: string): Promise<void> {
  const p = batchPath(id);
  if (fs.existsSync(p)) await fs.promises.unlink(p);
}

export function newBatchId(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.random().toString(36).slice(2, 6)}`;
}
