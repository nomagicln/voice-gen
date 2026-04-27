import type { BlockSpec, RunCtx } from '../types.js';

export const name = 'clear';
export const summary = '清空当前屏幕（不清历史日志）';

export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  return { kind: 'text', lines: ['__CLEAR__'] };
}
