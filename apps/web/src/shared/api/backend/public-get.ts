import 'server-only';
import type { ZodType } from 'zod';
import { readJson } from '../json';

export function publicGet<T>(
  path: string,
  schema: ZodType<T>,
  revalidateSeconds = 60
) {
  const origin = new URL(process.env.API_ORIGIN || 'http://localhost:3003');
  const url = new URL(path, origin);
  if (url.origin !== origin.origin || url.username || url.password) {
    throw new Error('Public API reads must stay on API_ORIGIN');
  }
  return readJson(url, schema, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'error',
    ...(revalidateSeconds === 0
      ? { cache: 'no-store' }
      : { next: { revalidate: revalidateSeconds } })
  });
}
