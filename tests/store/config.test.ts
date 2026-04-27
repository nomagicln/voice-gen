import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, saveConfig, migrateDotEnv } from '../../src/store/config';

const home = path.join(os.tmpdir(), `vg-cfg-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('config', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty config when file missing', async () => {
    const c = await loadConfig();
    expect(c).toEqual({});
  });

  it('saves and reloads config', async () => {
    await saveConfig({ apiKey: 'sk-x', baseUrl: 'https://api.minimaxi.com' });
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-x');
    expect(c.baseUrl).toBe('https://api.minimaxi.com');
  });

  it('migrates .env when present and config absent', async () => {
    const repoDir = path.join(home, 'repo');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.env'),
      'MINIMAX_API_KEY=sk-from-env\nMINIMAX_BASE_URL=https://api.minimaxi.com\n'
    );
    const result = await migrateDotEnv(repoDir);
    expect(result.migrated).toBe(true);
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-from-env');
  });

  it('migration is no-op when config already exists', async () => {
    await saveConfig({ apiKey: 'sk-existing' });
    const repoDir = path.join(home, 'repo2');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(path.join(repoDir, '.env'), 'MINIMAX_API_KEY=sk-other\n');
    const result = await migrateDotEnv(repoDir);
    expect(result.migrated).toBe(false);
    const c = await loadConfig();
    expect(c.apiKey).toBe('sk-existing');
  });
});
