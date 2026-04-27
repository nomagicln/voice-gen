import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';

export const name = 'resume';
export const summary = '/resume <task_id> [-o <output>]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const taskId = p.positional[0];
  if (!taskId) return { kind: 'error', title: '用法: /resume <task_id> [-o <output>]' };
  const out = String(p.options.o ?? p.options.output ?? `output/resume-${taskId}.mp3`);
  const ref = ctx.taskBus.attachExisting(taskId, out);
  return { kind: 'synth', taskRef: ref };
}
