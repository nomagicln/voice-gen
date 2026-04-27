import { parseCommand, ParseError } from './parser.js';
import { getCommand } from './commands/index.js';
import { BlockSpec, RunCtx } from './types.js';
import { appendHistory } from '../store/history.js';

export async function dispatch(ctx: RunCtx, line: string): Promise<BlockSpec> {
  await appendHistory(line);
  try {
    const parsed = parseCommand(line);
    const cmd = getCommand(parsed.name);
    if (!cmd) return { kind: 'error', title: `未知命令: /${parsed.name}` };
    return await cmd.run(ctx, parsed);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof ParseError) return { kind: 'error', title: '语法错误', detail: msg };
    return { kind: 'error', title: '执行错误', detail: msg };
  }
}
