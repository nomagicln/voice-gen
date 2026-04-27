import type { BlockSpec, RunCtx } from '../types.js';

export const name = 'quit';
export const summary = '退出 REPL';

export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  process.exit(0);
}
