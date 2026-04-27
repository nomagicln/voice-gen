import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';

export type TaskStatus =
  | 'submitted' | 'processing' | 'polling'
  | 'success' | 'failed' | 'expired'
  | 'downloaded' | 'abandoned';

export interface TaskEvent {
  ts?: string;
  event: 'create' | 'query' | 'wait' | 'download' | 'abandon';
  task_id?: string;
  file_id?: string | number;
  voice_id?: string;
  model?: string;
  status?: TaskStatus | string;
  text_preview?: string;
  output?: string;
  bytes?: number;
  source?: string;
  usage_characters?: number;
  error?: string;
}

export interface AggregatedTask extends TaskEvent {
  task_id: string;
  first_ts: string;
  last_ts: string;
  history: { ts?: string; event: string; status?: string }[];
}

export async function appendTaskEvent(ev: TaskEvent): Promise<void> {
  const p = paths().tasks;
  await fs.promises.mkdir(path.dirname(p), { recursive: true });
  const line = JSON.stringify({ ts: ev.ts || new Date().toISOString(), ...ev }) + '\n';
  await fs.promises.appendFile(p, line, 'utf8');
}

export async function readTaskEvents(): Promise<TaskEvent[]> {
  const p = paths().tasks;
  if (!fs.existsSync(p)) return [];
  const text = await fs.promises.readFile(p, 'utf8');
  const out: TaskEvent[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

export function aggregateTasks(events: TaskEvent[]): AggregatedTask[] {
  const byId = new Map<string, AggregatedTask>();
  for (const ev of events) {
    if (!ev.task_id) continue;
    const id = String(ev.task_id);
    const cur: AggregatedTask = byId.get(id) || {
      event: 'create', task_id: id, first_ts: '', last_ts: '', history: [],
    };
    for (const [k, v] of Object.entries(ev)) {
      if (v === undefined || v === null || v === '') continue;
      if (k === 'ts') {
        cur.first_ts = cur.first_ts || (v as string);
        cur.last_ts = v as string;
      } else {
        (cur as unknown as Record<string, unknown>)[k] = v;
      }
    }
    cur.history.push({ ts: ev.ts, event: ev.event, status: ev.status });
    byId.set(id, cur);
  }
  return [...byId.values()].sort((a, b) => (a.first_ts < b.first_ts ? 1 : -1));
}

const NINE_HOURS_MS = 9 * 3600 * 1000;
const UNFINISHED = new Set(['submitted', 'processing', 'polling']);

export async function listUnfinishedRecent(): Promise<AggregatedTask[]> {
  const all = aggregateTasks(await readTaskEvents());
  const cutoff = Date.now() - NINE_HOURS_MS;
  return all.filter((t) => {
    if (!UNFINISHED.has(String(t.status || ''))) return false;
    const ts = t.last_ts || t.first_ts;
    return ts != null && new Date(ts).getTime() >= cutoff;
  });
}
