import { ApiClient } from './client.js';

export interface T2APayload {
  model: string;
  language_boost?: string;
  text?: string;
  text_file_id?: number;
  voice_setting: { voice_id: string; speed?: number; vol?: number; pitch?: number; emotion?: string };
  audio_setting?: { format?: string; audio_sample_rate?: number; bitrate?: number; channel?: number };
}

export interface T2ACreateResponse {
  task_id: string;
  file_id: string;
  usage_characters: number;
  base_resp?: { status_code: number; status_msg: string };
}

export interface T2AQueryResponse {
  task_id: string;
  status: string;
  file_id?: string;
  base_resp?: { status_code: number; status_msg: string };
}

export async function createT2ATask(client: ApiClient, payload: T2APayload): Promise<T2ACreateResponse> {
  if (!payload || typeof payload !== 'object') throw new Error('createT2ATask 需要 payload 对象');
  if (!payload.model) throw new Error('payload.model 必填');
  if (!payload.voice_setting?.voice_id) throw new Error('payload.voice_setting.voice_id 必填');
  if (payload.text == null && payload.text_file_id == null) {
    throw new Error('payload 需要 text 或 text_file_id');
  }
  return (await client.post('/v1/t2a_async_v2', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })) as T2ACreateResponse;
}

export async function queryT2ATask(client: ApiClient, taskId: string): Promise<T2AQueryResponse> {
  return (await client.get('/v1/query/t2a_async_query_v2', {
    query: { task_id: taskId },
  })) as T2AQueryResponse;
}

export interface WaitOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onTick?: (r: T2AQueryResponse) => void;
}

export async function waitForTask(
  client: ApiClient, taskId: string, opts: WaitOptions = {},
): Promise<T2AQueryResponse> {
  const interval = opts.intervalMs ?? 2000;
  const timeout = opts.timeoutMs ?? 10 * 60 * 1000;
  const start = Date.now();
  while (true) {
    if (opts.signal?.aborted) throw new Error('abort');
    const r = await queryT2ATask(client, taskId);
    opts.onTick?.(r);
    const s = String(r.status || '').toLowerCase();
    if (s === 'success') return r;
    if (s === 'failed' || s === 'expired') {
      throw new Error(`任务 ${taskId} ${r.status}: ${JSON.stringify(r)}`);
    }
    if (Date.now() - start > timeout) throw new Error(`任务 ${taskId} 等待超时`);
    await new Promise((res) => setTimeout(res, interval));
  }
}
