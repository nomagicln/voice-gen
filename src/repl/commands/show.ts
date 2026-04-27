import { BlockSpec, RunCtx } from '../types.js';
import { loadSession } from '../../store/session.js';
import { paths } from '../../store/paths.js';

export const name = 'show';
export const summary = '打印当前会话默认值与配置文件路径';

export async function run(_ctx: RunCtx): Promise<BlockSpec> {
  const s = await loadSession();
  const lines = [
    `config: ${paths().config}`,
    `session: ${paths().session}`,
    '',
    `voice    = ${s.voice ?? '(未设置)'}`,
    `model    = ${s.model ?? '(未设置)'}`,
    `speed    = ${s.speed ?? '(未设置)'}`,
    `format   = ${s.format ?? '(未设置)'}`,
    `emotion  = ${s.emotion ?? '(未设置)'}`,
    `language = ${s.language ?? '(未设置)'}`,
  ];
  return { kind: 'text', lines };
}
