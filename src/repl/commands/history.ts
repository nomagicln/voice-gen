import type { BlockSpec, RunCtx } from '../types.js';
import { readHistory } from '../../store/history.js';

export const name = 'history';
export const summary = '列出最近的 REPL 命令历史';

export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  const lines = (await readHistory()).slice(-50);
  return { kind: 'text', lines: lines.length ? lines : ['(no history)'] };
}
