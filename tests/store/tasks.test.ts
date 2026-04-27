import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  appendTaskEvent, readTaskEvents, aggregateTasks, listUnfinishedRecent,
  TaskEvent,
} from '../../src/store/tasks';

const home = path.join(os.tmpdir(), `vg-tasks-${Date.now()}`);
fs.mkdirSync(home, { recursive: true });

describe('tasks store', () => {
  beforeEach(() => {
    process.env.XDG_CONFIG_HOME = home;
    process.env.HOME = home;
    fs.rmSync(path.join(home, 'voice-gen'), { recursive: true, force: true });
  });

  it('append + read round-trip', async () => {
    await appendTaskEvent({ event: 'create', task_id: '1', status: 'submitted' });
    const ev = await readTaskEvents();
    expect(ev.length).toBe(1);
    expect(ev[0].task_id).toBe('1');
    expect(ev[0].ts).toBeDefined();
  });

  it('aggregate latest non-empty wins', async () => {
    await appendTaskEvent({ event: 'create', task_id: '1', status: 'submitted', voice_id: 'v1' });
    await appendTaskEvent({ event: 'wait', task_id: '1', status: 'success' });
    const agg = aggregateTasks(await readTaskEvents());
    expect(agg.length).toBe(1);
    expect(agg[0].status).toBe('success');
    expect(agg[0].voice_id).toBe('v1');
  });

  it('listUnfinishedRecent returns processing within 9h window', async () => {
    const recent = new Date(Date.now() - 60_000).toISOString();
    const stale = new Date(Date.now() - 10 * 3600_000).toISOString();
    await appendTaskEvent({ event: 'create', task_id: 'r', status: 'processing', ts: recent } as TaskEvent);
    await appendTaskEvent({ event: 'create', task_id: 's', status: 'processing', ts: stale } as TaskEvent);
    const out = await listUnfinishedRecent();
    expect(out.map((t) => t.task_id)).toEqual(['r']);
  });
});
