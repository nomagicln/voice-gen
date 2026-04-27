import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { appendHistory, readHistory } from '../../src/store/history';

const home = path.join(os.tmpdir(), `vg-hist-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('history', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('returns empty when missing', async () => {
    expect(await readHistory()).toEqual([]);
  });

  it('appends and reads in order', async () => {
    await appendHistory('/help');
    await appendHistory('/voices');
    expect(await readHistory()).toEqual(['/help', '/voices']);
  });

  it('skips dup of last line', async () => {
    await appendHistory('/voices');
    await appendHistory('/voices');
    expect(await readHistory()).toEqual(['/voices']);
  });
});
