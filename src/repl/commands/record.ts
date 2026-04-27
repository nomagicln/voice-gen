import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { record } from '../../audio/record.js';
import path from 'node:path';

export const name = 'record';
export const summary = '/record <out>  -d, --duration <sec>  录音到 samples/<out>';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const out = p.positional[0];
  if (!out) return { kind: 'error', title: '用法: /record <output>' };
  const outPath = path.isAbsolute(out) ? out : path.join('samples', out);
  const duration = Number(p.options.d ?? p.options.duration ?? 60);
  const r = await record({ output: outPath, durationSec: duration });
  return { kind: 'text', lines: [`录音完成: ${r.path}  (${(r.bytes / 1024).toFixed(1)} KB)`] };
}
