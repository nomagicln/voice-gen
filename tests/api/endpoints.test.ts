import { describe, it, expect, vi } from 'vitest';
import { ApiClient } from '../../src/api/client';
import * as voice from '../../src/api/voice';
import * as t2a from '../../src/api/t2a';

describe('voice endpoints', () => {
  it('listVoices posts to /v1/get_voice', async () => {
    const post = vi.fn(async () => ({ system_voice: [], voice_cloning: [] }));
    const client = { post } as unknown as ApiClient;
    await voice.listVoices(client, 'all');
    expect(post.mock.calls[0][0]).toBe('/v1/get_voice');
  });
});

describe('t2a endpoints', () => {
  it('createT2ATask requires voice_id', async () => {
    const post = vi.fn(async () => ({}));
    const client = { post } as unknown as ApiClient;
    await expect(t2a.createT2ATask(client, { model: 'speech-2.8-hd', text: 'hi' } as any))
      .rejects.toThrow(/voice_id/);
  });

  it('createT2ATask posts to /v1/t2a_async_v2', async () => {
    const post = vi.fn(async () => ({ task_id: '1', file_id: '2' }));
    const client = { post } as unknown as ApiClient;
    await t2a.createT2ATask(client, {
      model: 'speech-2.8-hd', text: 'hi', voice_setting: { voice_id: 'v' },
    });
    expect(post.mock.calls[0][0]).toBe('/v1/t2a_async_v2');
  });

  it('queryT2ATask GETs /v1/query/t2a_async_query_v2 with task_id', async () => {
    const get = vi.fn(async () => ({ status: 'success', file_id: '2' }));
    const client = { get } as unknown as ApiClient;
    await t2a.queryT2ATask(client, '95157322');
    expect(get.mock.calls[0][0]).toBe('/v1/query/t2a_async_query_v2');
    expect(get.mock.calls[0][1].query.task_id).toBe('95157322');
  });
});
