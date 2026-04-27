import path from 'node:path';
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';

export const name = 'batch';
export const summary = '/batch [--input-dir input] [--output-dir output] [--voice id] [--concurrency 1] [--overwrite] [--continue-on-error]  |  /batch resume <id>';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional[0] === 'resume') {
    const id = p.positional[1];
    if (!id) return { kind: 'error', title: '用法: /batch resume <id>' };
    await ctx.batchBus.hydrate(id);
    const ref = ctx.batchBus.resume(id);
    return { kind: 'batch', batchId: ref };
  }
  const ref = ctx.batchBus.start({
    inputDir: path.resolve(String(p.options['input-dir'] ?? p.options.d ?? 'input')),
    outputDir: path.resolve(String(p.options['output-dir'] ?? p.options.O ?? 'output')),
    voice: (p.options.voice as string) ?? ctx.session.voice,
    model: (p.options.model as string) ?? ctx.session.model,
    concurrency: p.options.concurrency ? Number(p.options.concurrency) : 1,
    overwrite: Boolean(p.options.overwrite),
    continueOnError: Boolean(p.options['continue-on-error']),
    pattern: (p.options.pattern as string) || '*.json',
  });
  return { kind: 'batch', batchId: ref };
}
