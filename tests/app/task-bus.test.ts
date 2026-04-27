import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TaskBus } from '../../src/app/providers/TaskProvider';
import { ApiClient } from '../../src/api/client';
import * as t2a from '../../src/api/t2a';
import * as files from '../../src/api/files';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const home = path.join(os.tmpdir(), `vg-tb-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('TaskBus', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('runs create -> wait -> download and notifies subscribers', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockResolvedValue({ task_id: '99', file_id: '88', usage_characters: 1 } as any);
    vi.spyOn(t2a, 'queryT2ATask').mockResolvedValue({ task_id: '99', status: 'success', file_id: '88' } as any);
    vi.spyOn(files, 'downloadFileContent').mockResolvedValue({ path: '/tmp/x.mp3', bytes: 100 });
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new TaskBus(client);
    const states: string[] = [];
    const ref = bus.startSynth({
      payload: { model: 'speech-2.8-hd', text: 'hi', voice_setting: { voice_id: 'v' } } as any,
      output: '/tmp/x.mp3',
    });
    bus.subscribe(ref, (s) => states.push(s.status));
    await bus.waitForFinish(ref);
    expect(states).toContain('success');
  });

  it('reports failed when create rejects', async () => {
    vi.spyOn(t2a, 'createT2ATask').mockRejectedValue(new Error('boom'));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    const bus = new TaskBus(client);
    const ref = bus.startSynth({
      payload: { model: 'm', text: 'hi', voice_setting: { voice_id: 'v' } } as any,
      output: '/tmp/y.mp3',
    });
    await expect(bus.waitForFinish(ref)).rejects.toThrow('boom');
    expect(bus.getState(ref).status).toBe('failed');
  });
});
