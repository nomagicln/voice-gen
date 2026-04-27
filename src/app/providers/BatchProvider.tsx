import fs from 'node:fs';
import path from 'node:path';
import { ApiClient } from '../../api/client.js';
import { createT2ATask, queryT2ATask } from '../../api/t2a.js';
import { downloadFileContent } from '../../api/files.js';
import { appendTaskEvent } from '../../store/tasks.js';
import {
  BatchState, BatchItem, BatchItemStatus, saveBatch, loadBatch, deleteBatch, newBatchId,
} from '../../store/batch.js';

export type BatchRef = string;

export interface StartBatchArgs {
  inputDir: string;
  outputDir: string;
  voice?: string;
  model?: string;
  concurrency?: number;
  overwrite?: boolean;
  continueOnError?: boolean;
  pattern?: string;
}

type Sub = (s: BatchState) => void;

export class BatchBus {
  private states = new Map<BatchRef, BatchState>();
  private subs = new Map<BatchRef, Set<Sub>>();
  private finishWaiters = new Map<BatchRef, Promise<BatchState>>();

  constructor(private client: ApiClient, private intervalMs = 2000, private timeoutMs = 10 * 60 * 1000) {}

  getState(ref: BatchRef): BatchState {
    const s = this.states.get(ref);
    if (!s) throw new Error(`unknown batch ref ${ref}`);
    return s;
  }

  subscribe(ref: BatchRef, fn: Sub): () => void {
    const set = this.subs.get(ref) || new Set<Sub>();
    set.add(fn);
    this.subs.set(ref, set);
    fn(this.getState(ref));
    return () => set.delete(fn);
  }

  private async writeAndNotify(ref: BatchRef, mutator: (s: BatchState) => void): Promise<void> {
    const cur = this.getState(ref);
    mutator(cur);
    this.states.set(ref, cur);
    await saveBatch(cur);
    this.subs.get(ref)?.forEach((fn) => fn(cur));
  }

  start(args: StartBatchArgs): BatchRef {
    const id = newBatchId();
    const re = new RegExp('^' + (args.pattern || '*.json').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    const items: BatchItem[] = fs.readdirSync(args.inputDir)
      .filter((f) => re.test(f))
      .sort()
      .map((f) => {
        const ext = path.extname(f);
        const base = path.basename(f, ext);
        return {
          input: path.join(args.inputDir, f),
          output: path.join(args.outputDir, `${base}.mp3`),
          status: 'pending' as BatchItemStatus,
        };
      });

    const state: BatchState = {
      id, started_at: new Date().toISOString(),
      inputDir: args.inputDir, outputDir: args.outputDir,
      voice: args.voice, model: args.model,
      concurrency: args.concurrency ?? 1,
      overwrite: args.overwrite, continueOnError: args.continueOnError,
      items,
    };
    this.states.set(id, state);
    fs.mkdirSync(args.outputDir, { recursive: true });

    const p = (async () => {
      await saveBatch(state);
      return this.runBatch(id);
    })().catch(async (e) => {
      await this.writeAndNotify(id, (s) => { s.finished_at = new Date().toISOString(); });
      throw e;
    });
    this.finishWaiters.set(id, p);
    return id;
  }

  resume(id: string): BatchRef {
    const state = this.states.get(id);
    if (!state) throw new Error(`batch ${id} 未加载到内存，请先 loadBatch 然后 hydrate`);
    const p = this.runBatch(id);
    this.finishWaiters.set(id, p);
    return id;
  }

  async hydrate(id: string): Promise<BatchRef> {
    const s = await loadBatch(id);
    if (!s) throw new Error(`未找到 batch ${id}`);
    this.states.set(id, s);
    return id;
  }

  private async runItem(state: BatchState, idx: number): Promise<void> {
    const item = state.items[idx];
    if (item.status === 'success') return;
    if (!state.overwrite && fs.existsSync(item.output)) {
      await this.writeAndNotify(state.id, (s) => { s.items[idx].status = 'skipped'; });
      return;
    }
    await this.writeAndNotify(state.id, (s) => {
      s.items[idx].status = 'submitted';
      s.items[idx].startedAt = new Date().toISOString();
    });
    try {
      const cfg = JSON.parse(fs.readFileSync(item.input, 'utf8'));
      if (state.voice) cfg.voice_setting = { ...(cfg.voice_setting || {}), voice_id: state.voice };
      if (state.model) cfg.model = cfg.model || state.model;
      const created = await createT2ATask(this.client, cfg);
      await this.writeAndNotify(state.id, (s) => {
        s.items[idx].task_id = created.task_id;
        s.items[idx].file_id = created.file_id;
        s.items[idx].status = 'processing';
      });
      const start = Date.now();
      while (true) {
        if (Date.now() - start > this.timeoutMs) throw new Error('timeout');
        const r = await queryT2ATask(this.client, created.task_id);
        const st = String(r.status || '').toLowerCase();
        if (st === 'success') {
          const dl = await downloadFileContent(this.client, r.file_id || created.file_id, item.output);
          await appendTaskEvent({
            event: 'download', task_id: created.task_id, file_id: r.file_id,
            output: dl.path, bytes: dl.bytes, status: 'downloaded', source: item.input,
          });
          await this.writeAndNotify(state.id, (s) => {
            s.items[idx].status = 'success';
            s.items[idx].bytes = dl.bytes;
            s.items[idx].finishedAt = new Date().toISOString();
          });
          return;
        }
        if (st === 'failed' || st === 'expired') throw new Error(r.status);
        await new Promise((res) => setTimeout(res, this.intervalMs));
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.writeAndNotify(state.id, (s) => {
        s.items[idx].status = 'failed';
        s.items[idx].error = msg;
        s.items[idx].finishedAt = new Date().toISOString();
      });
      if (!state.continueOnError) throw e;
    }
  }

  private async runBatch(id: BatchRef): Promise<BatchState> {
    const state = this.getState(id);
    let cursor = 0;
    const next = (): number | null => (cursor < state.items.length ? cursor++ : null);
    const concurrency = Math.max(1, state.concurrency || 1);
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (true) {
          const i = next();
          if (i === null) return;
          await this.runItem(state, i);
        }
      })
    );
    await this.writeAndNotify(id, (s) => { s.finished_at = new Date().toISOString(); });
    const final = this.getState(id);
    if (final.items.every((i) => i.status === 'success' || i.status === 'skipped')) {
      await deleteBatch(id);
    }
    return final;
  }

  waitForFinish(ref: BatchRef): Promise<BatchState> {
    const p = this.finishWaiters.get(ref);
    if (!p) throw new Error(`no waiter for ${ref}`);
    return p;
  }
}
