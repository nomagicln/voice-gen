import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { setSessionKey, SessionKey } from '../../store/session.js';

export const name = 'use';
export const summary = '设置会话默认值：/use voice <id> | /use model <name> | ...';

const KEYS: Record<string, SessionKey> = {
  voice: 'voice', model: 'model', speed: 'speed',
  format: 'format', emotion: 'emotion', language: 'language',
};

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  const [rawKey, ...rest] = p.positional;
  if (!rawKey || rest.length === 0) {
    return { kind: 'error', title: '用法: /use <key> <value>', detail: `key ∈ {${Object.keys(KEYS).join('|')}}` };
  }
  const k = KEYS[rawKey];
  if (!k) return { kind: 'error', title: `未知 key: ${rawKey}`, detail: `key ∈ {${Object.keys(KEYS).join('|')}}` };
  const value = rest.join(' ');
  if (k === 'speed') {
    const n = Number(value);
    if (!Number.isFinite(n)) return { kind: 'error', title: 'speed 必须是数字' };
    await setSessionKey(k, n);
  } else if (k === 'format') {
    if (!['mp3', 'flac', 'pcm'].includes(value)) return { kind: 'error', title: 'format 必须是 mp3 / flac / pcm' };
    await setSessionKey(k, value as 'mp3' | 'flac' | 'pcm');
  } else {
    await setSessionKey(k, value);
  }
  return { kind: 'text', lines: [`set ${rawKey} = ${value}`] };
}
