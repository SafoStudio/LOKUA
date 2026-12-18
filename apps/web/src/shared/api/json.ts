import type { ZodType } from 'zod';

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export async function readJson<T>(url: URL, schema: ZodType<T>, options: RequestInit = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
  if (!response.ok) throw new HttpError(response.status);
  return schema.parse(await response.json());
}
