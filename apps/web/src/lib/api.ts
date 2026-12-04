import { useSettings } from './settings';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly details?: unknown,
  ) {
    super(message ?? code);
  }
  /** True when the request never reached the server (offline, DNS, timeout). */
  get isNetwork() {
    return this.status === 0;
  }
}

let tokenProvider: () => string | null = () => null;
let onUnauthorized: (code: string) => void = () => {};
export function configureApi(opts: { token: () => string | null; onUnauthorized: (code: string) => void }) {
  tokenProvider = opts.token;
  onUnauthorized = opts.onUnauthorized;
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
  auth?: boolean;
  raw?: boolean;
}

/**
 * fetch wrapper with timeout (Promise.race, so it also works with the native CapacitorHttp bridge),
 * bearer token and typed errors. Never logs request bodies.
 */
export async function api<T>(path: string, o: ApiOptions = {}): Promise<T> {
  const base = useSettings.getState().apiBaseUrl;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (o.body !== undefined) headers['content-type'] = 'application/json';
  if (o.auth !== false) {
    const t = tokenProvider();
    if (t) headers.authorization = `Bearer ${t}`;
  }
  const timeout = o.timeoutMs ?? 15_000;
  let res: Response;
  try {
    res = await Promise.race([
      fetch(`${base}${path}`, { method: o.method ?? 'GET', headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeout)),
    ]);
  } catch (e) {
    throw new ApiError(0, e instanceof Error && e.message === 'timeout' ? 'TIMEOUT' : 'NETWORK_ERROR');
  }
  if (o.raw) {
    if (!res.ok) throw new ApiError(res.status, `HTTP_${res.status}`);
    return res as unknown as T;
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const code = err?.code ?? `HTTP_${res.status}`;
    if (res.status === 401 && o.auth !== false) onUnauthorized(code);
    throw new ApiError(res.status, code, err?.message, err?.details);
  }
  return json as T;
}
