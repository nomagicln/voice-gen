export class ApiError extends Error {
  status?: number;
  providerCode?: number;
  body?: string;
  constructor(message: string, opts?: { status?: number; providerCode?: number; body?: string }) {
    super(message);
    this.name = 'ApiError';
    this.status = opts?.status;
    this.providerCode = opts?.providerCode;
    this.body = opts?.body;
  }
}

export interface ApiClientOptions {
  apiKey: string;
  baseUrl: string;
}

export interface RequestOptions {
  body?: BodyInit | null;
  headers?: Record<string, string>;
  query?: Record<string, string | number | undefined | null>;
  raw?: boolean;
  signal?: AbortSignal;
}

export class ApiClient {
  constructor(private opts: ApiClientOptions) {}

  private buildUrl(p: string, query?: RequestOptions['query']): string {
    const url = new URL(this.opts.baseUrl.replace(/\/$/, '') + p);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }

  async request(method: string, p: string, ro: RequestOptions = {}): Promise<unknown> {
    if (!this.opts.apiKey) {
      throw new ApiError('MINIMAX_API_KEY 未配置；用 /auth set --api-key … 或 voice-gen auth set 设置');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.opts.apiKey}`,
      ...(ro.headers || {}),
    };
    const res = await fetch(this.buildUrl(p, ro.query), {
      method, headers, body: ro.body, signal: ro.signal,
    });
    if (ro.raw) return res;

    const text = await res.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch {}

    if (!res.ok) {
      throw new ApiError(`HTTP ${res.status} ${res.statusText}`, {
        status: res.status, body: text.slice(0, 500),
      });
    }
    if (json && typeof json === 'object' && 'base_resp' in json) {
      const base = (json as { base_resp?: { status_code?: number; status_msg?: string } }).base_resp;
      if (base && base.status_code !== 0) {
        throw new ApiError(`MiniMax error ${base.status_code}: ${base.status_msg || 'unknown'}`, {
          providerCode: base.status_code, body: text.slice(0, 500),
        });
      }
    }
    return json ?? text;
  }

  get(p: string, ro: RequestOptions = {}): Promise<unknown> {
    return this.request('GET', p, ro);
  }
  post(p: string, ro: RequestOptions = {}): Promise<unknown> {
    return this.request('POST', p, ro);
  }
}
