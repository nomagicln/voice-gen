import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { record, RecordError } from '../../audio/record.js';
import { listDevices } from '../../audio/devices.js';
import path from 'node:path';

export const name = 'record';
export const summary = '/record <out> [-d <sec>] [--device <i>]  |  /record --list-devices';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.options['list-devices']) {
    const dl = await listDevices();
    const lines = ['Audio devices:'];
    if (dl.audio.length === 0) lines.push('  (none)');
    for (const d of dl.audio) lines.push(`  [${d.index}] ${d.name}`);
    lines.push('', '用 /record <out> --device <索引> 选择');
    return { kind: 'text', lines };
  }
  const out = p.positional[0];
  if (!out) return { kind: 'error', title: '用法: /record <output> [--device <i>] [-d <sec>]' };
  const outPath = path.isAbsolute(out) ? out : path.join('samples', out);
  const duration = Number(p.options.d ?? p.options.duration ?? 60);
  const deviceOpt = p.options.device;
  const deviceIndex = deviceOpt !== undefined ? Number(deviceOpt) : 0;
  try {
    const r = await record({ output: outPath, durationSec: duration, deviceIndex });
    return { kind: 'text', lines: [`录音完成: ${r.path}  (${(r.bytes / 1024).toFixed(1)} KB)`] };
  } catch (e) {
    if (e instanceof RecordError) {
      const detail = e.stderrTail ? `\nffmpeg stderr:\n${e.stderrTail}` : '';
      return { kind: 'error', title: e.message, detail: detail || undefined };
    }
    const msg = e instanceof Error ? e.message : String(e);
    return { kind: 'error', title: '录音失败', detail: msg };
  }
}
