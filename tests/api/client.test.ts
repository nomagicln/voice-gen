import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ApiClient, ApiError } from '../../src/api/client';

describe('ApiClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('throws ApiError when api key missing', async () => {
    const client = new ApiClient({ apiKey: '', baseUrl: 'https://api.minimaxi.com' });
    await expect(client.get('/v1/get_voice')).rejects.toBeInstanceOf(ApiError);
  });

  it('attaches Authorization header', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new ApiClient({ apiKey: 'sk-x', baseUrl: 'https://api.minimaxi.com' });
    await client.get('/v1/get_voice');
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-x');
  });

  it('throws ApiError on http 500', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('oops', { status: 500, statusText: 'ISE' })));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    await expect(client.get('/x')).rejects.toMatchObject({ status: 500 });
  });

  it('throws ApiError when base_resp.status_code != 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ base_resp: { status_code: 1004, status_msg: 'auth failed' } }),
      { status: 200 }
    )));
    const client = new ApiClient({ apiKey: 'sk', baseUrl: 'https://x' });
    await expect(client.get('/x')).rejects.toMatchObject({ providerCode: 1004 });
  });
});
