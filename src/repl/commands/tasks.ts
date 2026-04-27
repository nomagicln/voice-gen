import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { aggregateTasks, readTaskEvents } from '../../store/tasks.js';

export const name = 'tasks';
export const summary = '/tasks [--status processing|success|failed] [--limit N]';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const events = await readTaskEvents();
  let rows = aggregateTasks(events);
  const status = p.options.status as string | undefined;
  if (status) rows = rows.filter((r) => String(r.status || '').toLowerCase() === status.toLowerCase());
  const limit = Number(p.options.limit ?? 50);
  rows = rows.slice(0, limit);
  return {
    kind: 'tasks',
    rows: rows.map((r) => ({
      task_id: r.task_id,
      status: String(r.status || '?'),
      voice: r.voice_id,
      output: r.output,
    })),
  };
}
