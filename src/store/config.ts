import fs from 'node:fs';
import path from 'node:path';
import { paths } from './paths.js';
import { atomicWrite } from './atomic.js';

export interface AppConfig {
  apiKey?: string;
  baseUrl?: string;
}

export async function loadConfig(): Promise<AppConfig> {
  const p = paths().config;
  if (!fs.existsSync(p)) return {};
  const raw = await fs.promises.readFile(p, 'utf8');
  try {
    return JSON.parse(raw) as AppConfig;
  } catch {
    return {};
  }
}

export async function saveConfig(c: AppConfig): Promise<void> {
  await atomicWrite(paths().config, JSON.stringify(c, null, 2) + '\n');
}

function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

export async function migrateDotEnv(repoDir: string): Promise<{ migrated: boolean; reason?: string }> {
  const envPath = path.join(repoDir, '.env');
  if (!fs.existsSync(envPath)) return { migrated: false, reason: 'no .env' };
  const existing = await loadConfig();
  if (existing.apiKey) return { migrated: false, reason: 'config exists' };
  const env = parseDotEnv(await fs.promises.readFile(envPath, 'utf8'));
  const apiKey = env.MINIMAX_API_KEY;
  if (!apiKey || apiKey === 'replace_me') return { migrated: false, reason: 'no api key' };
  await saveConfig({
    apiKey,
    baseUrl: env.MINIMAX_BASE_URL || 'https://api.minimaxi.com',
  });
  return { migrated: true };
}
