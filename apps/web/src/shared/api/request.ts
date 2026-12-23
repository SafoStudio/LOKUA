import { reportBrowserDiagnostic } from './browser-diagnostics';
import { uk } from '../i18n/uk';

export const sessionExpired = 'lokua:session-expired';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  constructor(status: number, message: string, code?: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}
let refreshing: Promise<boolean> | undefined;
export async function api<T = void>(
  path: string,
  method = 'GET',
  body?: unknown,
  renew = true,
  signal?: AbortSignal
): Promise<T> {
  const file = body instanceof Blob;
  const options: RequestInit = {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers:
      body === undefined ? undefined : { 'Content-Type': file ? body.type : 'application/json' },
    body: file ? body : body === undefined ? undefined : JSON.stringify(body)
  };
  const response = await fetch(path, options).catch((error: unknown) => {
    if (!signal?.aborted) reportBrowserDiagnostic({ kind: 'network-failure' });
    throw error;
  });
  if (response.status === 401 && renew) {
    refreshing ??= fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000)
    })
      .then((r) => r.ok)
      .finally(() => {
        refreshing = undefined;
      });
    if (await refreshing) return api(path, method, body, false, signal);
    if (path !== '/api/v1/auth/me' && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(sessionExpired));
    }
  }
  if (!response.ok) {
    const header = response.headers.get('X-Request-ID');
    const requestId = header && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(header)
      ? header
      : undefined;
    if (response.status >= 500) {
      reportBrowserDiagnostic({ kind: 'api-failure', status: response.status, requestId });
    }
    const result = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      typeof result.message === 'string' ? result.message : uk.error.requestFailed,
      typeof result.code === 'string' ? result.code : undefined,
      requestId
    );
  }
  if (response.status === 204) return undefined as T;
  const content = await response.text();
  return content.length ? JSON.parse(content) : (undefined as T);
}
