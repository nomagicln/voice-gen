import { BlockSpec, RunCtx } from '../types.js';
import { listVoices } from '../../api/voice.js';

export const name = 'voices';
export const summary = '列出账号下可用音色';

export async function run(ctx: RunCtx): Promise<BlockSpec> {
  const r = await listVoices(ctx.api, 'all');
  const groups: Array<keyof typeof r> = ['system_voice', 'voice_cloning', 'voice_generation'];
  const entries: { id: string; name?: string; created?: string; group: string }[] = [];
  for (const g of groups) {
    for (const v of r[g] || []) {
      entries.push({ id: v.voice_id, name: v.voice_name, created: v.created_time, group: String(g) });
    }
  }
  return { kind: 'voices', entries };
}
