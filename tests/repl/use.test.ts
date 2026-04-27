import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as use from '../../src/repl/commands/use';
import { loadSession } from '../../src/store/session';
import { ApiClient } from '../../src/api/client';

const home = path.join(os.tmpdir(), `vg-use-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

const fakeCtx = () => ({
  config: {},
  session: {},
  api: new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' }),
});

describe('/use', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('sets default voice', async () => {
    await use.run(fakeCtx() as any, { name: 'use', positional: ['voice', 'myvoice001'], options: {} });
    expect((await loadSession()).voice).toBe('myvoice001');
  });

  it('rejects unknown key', async () => {
    const r = await use.run(fakeCtx() as any, { name: 'use', positional: ['weird', 'x'], options: {} });
    expect(r.kind).toBe('error');
  });
});
