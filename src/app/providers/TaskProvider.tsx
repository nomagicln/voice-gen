import { createT2ATask, queryT2ATask, T2AQueryResponse } from '../../api/t2a.js';
import { downloadFileContent } from '../../api/files.js';
import { ApiClient } from '../../api/client.js';
import { appendTaskEvent } from '../../store/tasks.js';
import { TaskRef, TaskState, StartSynthArgs } from './types.js';

type Sub = (s: TaskState) => void;

export class TaskBus {
  private states = new Map<TaskRef, TaskState>();
  private subs = new Map<TaskRef, Set<Sub>>();
  private finishWaiters = new Map<TaskRef, Promise<TaskState>>();

  constructor(private client: ApiClient, private intervalMs = 2000, private timeoutMs = 10 * 60 * 1000) {}

  getState(ref: TaskRef): TaskState {
    const s = this.states.get(ref);
    if (!s) throw new Error(`unknown task ref ${ref}`);
    return s;
  }

  subscribe(ref: TaskRef, fn: Sub): () => void {
    const set = this.subs.get(ref) || new Set<Sub>();
    set.add(fn);
    this.subs.set(ref, set);
    fn(this.getState(ref));
    return () => set.delete(fn);
  }

  private update(ref: TaskRef, patch: Partial<TaskState>): void {
    const cur = this.getState(ref);
    const next = { ...cur, ...patch };
    this.states.set(ref, next);
    this.subs.get(ref)?.forEach((fn) => fn(next));
  }

  startSynth(args: StartSynthArgs): TaskRef {
    const ref = `synth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const initial: TaskState = {
      ref, status: 'creating',
      voice_id: args.payload.voice_setting.voice_id,
      text_preview: typeof args.payload.text === 'string' ? args.payload.text.slice(0, 80) : undefined,
      output: args.output, pollCount: 0, startedAt: Date.now(),
    };
    this.states.set(ref, initial);
    const p = this.runSynth(ref, args).catch((e) => {
      this.update(ref, { status: 'failed', error: e.message, endedAt: Date.now() });
      throw e;
    });
    this.finishWaiters.set(ref, p);
    return ref;
  }

  private async runSynth(ref: TaskRef, args: StartSynthArgs): Promise<TaskState> {
    const created = await createT2ATask(this.client, args.payload);
    await appendTaskEvent({
      event: 'create', task_id: created.task_id, file_id: created.file_id,
      voice_id: args.payload.voice_setting.voice_id, model: args.payload.model,
      text_preview: typeof args.payload.text === 'string' ? args.payload.text.slice(0, 80) : undefined,
      usage_characters: created.usage_characters, status: 'submitted',
    });
    this.update(ref, { status: 'submitted', task_id: created.task_id, file_id: created.file_id });

    const start = Date.now();
    let last: T2AQueryResponse | null = null;
    while (true) {
      if (Date.now() - start > this.timeoutMs) {
        await appendTaskEvent({ event: 'wait', task_id: created.task_id, status: 'failed', error: 'timeout' });
        throw new Error(`任务 ${created.task_id} 等待超时`);
      }
      const r = await queryT2ATask(this.client, created.task_id);
      last = r;
      const s = String(r.status || '').toLowerCase();
      this.update(ref, { status: s === 'success' ? 'success' : 'polling', pollCount: this.getState(ref).pollCount + 1 });
      await appendTaskEvent({ event: 'query', task_id: created.task_id, status: r.status, file_id: r.file_id });
      if (s === 'success') break;
      if (s === 'failed' || s === 'expired') {
        throw new Error(`任务 ${created.task_id} ${r.status}`);
      }
      await new Promise((res) => setTimeout(res, this.intervalMs));
    }

    const fileId = last?.file_id || created.file_id;
    const dl = await downloadFileContent(this.client, fileId, args.output);
    await appendTaskEvent({
      event: 'download', task_id: created.task_id, file_id: fileId,
      output: dl.path, bytes: dl.bytes, status: 'downloaded',
    });
    this.update(ref, { status: 'success', endedAt: Date.now() });
    return this.getState(ref);
  }

  attachExisting(taskId: string, output: string, voice_id?: string): TaskRef {
    const ref = `resume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const initial: TaskState = {
      ref, status: 'polling', task_id: taskId, voice_id, output,
      pollCount: 0, startedAt: Date.now(),
    };
    this.states.set(ref, initial);
    const p = (async () => {
      const start = Date.now();
      while (true) {
        if (Date.now() - start > this.timeoutMs) throw new Error(`任务 ${taskId} 等待超时`);
        const r = await queryT2ATask(this.client, taskId);
        this.update(ref, { status: 'polling', pollCount: this.getState(ref).pollCount + 1 });
        await appendTaskEvent({ event: 'query', task_id: taskId, status: r.status, file_id: r.file_id });
        const s = String(r.status || '').toLowerCase();
        if (s === 'success') {
          const dl = await downloadFileContent(this.client, r.file_id || '', output);
          await appendTaskEvent({
            event: 'download', task_id: taskId, file_id: r.file_id,
            output: dl.path, bytes: dl.bytes, status: 'downloaded',
          });
          this.update(ref, { status: 'success', endedAt: Date.now(), file_id: r.file_id });
          return this.getState(ref);
        }
        if (s === 'failed' || s === 'expired') {
          throw new Error(`任务 ${taskId} ${r.status}`);
        }
        await new Promise((res) => setTimeout(res, this.intervalMs));
      }
    })().catch((e) => {
      this.update(ref, { status: 'failed', error: e.message, endedAt: Date.now() });
      throw e;
    });
    this.finishWaiters.set(ref, p);
    return ref;
  }

  waitForFinish(ref: TaskRef): Promise<TaskState> {
    const p = this.finishWaiters.get(ref);
    if (!p) throw new Error(`no waiter for ${ref}`);
    return p;
  }
}
