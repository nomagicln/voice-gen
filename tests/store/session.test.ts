import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadSession, setSessionKey, unsetSessionKey } from '../../src/store/session';

const home = path.join(os.tmpdir(), `vg-sess-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('session', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty session when missing', async () => {
    expect(await loadSession()).toEqual({});
  });

  it('setSessionKey persists value', async () => {
    await setSessionKey('voice', 'myvoice001');
    expect((await loadSession()).voice).toBe('myvoice001');
  });

  it('setSessionKey overwrites previous', async () => {
    await setSessionKey('voice', 'a');
    await setSessionKey('voice', 'b');
    expect((await loadSession()).voice).toBe('b');
  });

  it('unsetSessionKey removes key', async () => {
    await setSessionKey('voice', 'a');
    await unsetSessionKey('voice');
    expect((await loadSession()).voice).toBeUndefined();
  });
});
