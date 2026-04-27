import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  saveBatch, loadBatch, listOpenBatches, deleteBatch,
  BatchState,
} from '../../src/store/batch';

const home = path.join(os.tmpdir(), `vg-batch-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

const sample: BatchState = {
  id: 'b1',
  started_at: new Date().toISOString(),
  inputDir: '/tmp/in',
  outputDir: '/tmp/out',
  voice: 'myvoice',
  items: [
    { input: 'a.json', output: 'a.mp3', status: 'pending' },
    { input: 'b.json', output: 'b.mp3', status: 'success' },
  ],
};

describe('batch store', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('save + load round trip', async () => {
    await saveBatch(sample);
    const loaded = await loadBatch('b1');
    expect(loaded?.items.length).toBe(2);
    expect(loaded?.voice).toBe('myvoice');
  });

  it('listOpenBatches returns saved ids', async () => {
    await saveBatch(sample);
    const ids = await listOpenBatches();
    expect(ids).toContain('b1');
  });

  it('deleteBatch removes file', async () => {
    await saveBatch(sample);
    await deleteBatch('b1');
    expect(await loadBatch('b1')).toBeNull();
  });
});
