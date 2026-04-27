import { ParsedCommand, BlockSpec, RunCtx } from '../types.js';
import { loadConfig, saveConfig } from '../../store/config.js';

export const name = 'auth';
export const summary = '认证管理：/auth | /auth set --api-key sk-xxx [--base-url URL]';

export async function run(_ctx: RunCtx, p: ParsedCommand): Promise<BlockSpec> {
  if (p.positional[0] === 'set') {
    const apiKey = String(p.options['api-key'] ?? p.options.k ?? '');
    if (!apiKey) return { kind: 'error', title: '缺少 --api-key' };
    const baseUrl = (p.options['base-url'] as string | undefined) || undefined;
    const cur = await loadConfig();
    await saveConfig({ ...cur, apiKey, ...(baseUrl ? { baseUrl } : {}) });
    return { kind: 'text', lines: ['api key 已保存'] };
  }
  const c = await loadConfig();
  const masked = c.apiKey ? c.apiKey.slice(0, 4) + '…' + c.apiKey.slice(-3) : '(未配置)';
  return { kind: 'text', lines: [`api key: ${masked}`, `base url: ${c.baseUrl ?? '(默认)'}`] };
}
