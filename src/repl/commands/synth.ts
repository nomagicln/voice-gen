import path from 'node:path';
import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { buildT2APayload } from '../payload.js';

export const name = 'synth';
export const summary = '/synth <text> --voice <id> -o <out> [--speed --pitch --vol --emotion --format --rate --bitrate --channels --model --language-boost]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const text = p.options.f || p.options['text-file']
    ? undefined
    : p.positional[0];
  if (!text && !p.options.f && !p.options['text-file']) {
    return { kind: 'error', title: '用法: /synth "<text>" --voice <id> -o <output>' };
  }
  const out = String(p.options.o ?? p.options.output ?? `output/synth-${Date.now()}.mp3`);
  const payload = buildT2APayload({
    session: ctx.session,
    text,
    textFromFile: (p.options.f || p.options['text-file']) as string | undefined,
    opts: p.options,
    configFile: p.options.config as string | undefined,
  });
  const ref = ctx.taskBus.startSynth({ payload, output: path.resolve(out) });
  return { kind: 'synth', taskRef: ref };
}
