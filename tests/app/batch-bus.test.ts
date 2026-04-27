import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BatchBus } from '../../src/app/providers/BatchProvider';
import { ApiClient } from '../../src/api/client';
import * as t2a from '../../src/api/t2a';
import * as files from '../../src/api/files';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const tmp = path.join(os.tmpdir(), `vg-bb-${Date.now()}`);
fs.mkdirSync(tmp, { recursive: true });

describe('BatchBus', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = tmp;
    process.env.HOME = tmp;
    fs.rmSync(path.join(tmp, 'voice-gen'), { recursive: true, force: true });
    fs.rmSync(path.join(tmp, 'inout'), { recursive: true, force: true });
    fs.mkdirSync(path.join(tmp, 'inout/in'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'inout/out'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'inout/in/a.json'),
      JSON.stringify({ model: 'm', text: 'a', voice_setting: { voice_id: 'v' } }),
    );
    fs.writeFileSync(
      path.join(tmp, 'inout/in/b.json'),
      JSON.stringify({ model: 'm', text: 'b', voice_setting: { voice_id: 'v' } }),
    );
    vi.restoreAllMocks();
  });

  it('runs all items and clears state on success', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockResolvedValue({ task_id: 'T', file_id: 'F', usage_characters: 1 } as any);
    vi.spyOn(t2a, 'queryT2ATask').mockResolvedValue({ task_id: 'T', status: 'success', file_id: 'F' } as any);
    vi.spyOn(files, 'downloadFileContent').mockResolvedValue({ path: '/x', bytes: 1 });
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new BatchBus(client);
    const ref = bus.start({
      inputDir: path.join(tmp, 'inout/in'),
      outputDir: path.join(tmp, 'inout/out'),
      voice: 'v',
      concurrency: 1,
    });
    await bus.waitForFinish(ref);
    const state = bus.getState(ref);
    expect(state.items.every((i) => i.status === 'success')).toBe(true);
  });
});
