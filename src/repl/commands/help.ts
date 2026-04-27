import type { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { listCommands, getCommand } from './index.js';

export const name = 'help';
export const summary = '显示命令列表或某个命令的帮助';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional.length === 0) {
    const lines = ['Commands:', ...listCommands().map((c) => `  /${c.name.padEnd(10)} ${c.summary}`)];
    return { kind: 'text', lines };
  }
  const c = getCommand(p.positional[0]);
  if (!c) return { kind: 'error', title: `未知命令: /${p.positional[0]}` };
  return { kind: 'text', lines: [`/${c.name}`, '', c.summary] };
}
