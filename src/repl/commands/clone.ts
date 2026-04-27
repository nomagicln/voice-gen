import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { uploadFile } from '../../api/files.js';
import { cloneVoice } from '../../api/voice.js';

const VOICE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{6,}[A-Za-z0-9]$/;

export const name = 'clone';
export const summary = '/clone <sample> --voice <id>  [--preview <text>]';

export async function run(ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const sample = p.positional[0];
  const voiceId = String(p.options.voice ?? '');
  if (!sample) return { kind: 'error', title: '用法: /clone <sample> --voice <id>' };
  if (!voiceId) return { kind: 'error', title: '缺少 --voice <id>' };
  if (!VOICE_ID_RE.test(voiceId)) {
    return { kind: 'error', title: 'voice id 不合规', detail: '长度≥8、首字母、末位非 -/_、仅 0-9 a-z A-Z - _' };
  }
  const file = await uploadFile(ctx.api, sample, 'voice_clone');
  const r = await cloneVoice(ctx.api, {
    fileId: file.file_id, voiceId,
    previewText: p.options.preview ? String(p.options.preview) : undefined,
  });
  const lines = [`已上传样本，file_id=${file.file_id}`, `复刻完成: voice_id=${voiceId}`];
  if (r.demo_audio) lines.push(`试听: ${r.demo_audio}`);
  lines.push('提示: 7 天未调用会被自动删除，建议立刻 /synth 一次。');
  return { kind: 'text', lines };
}
