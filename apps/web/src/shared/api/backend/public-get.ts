import type { ZodType } from 'zod';
import { readJson } from '../json';

export function publicGet<T>(
  path: string,
  schema: ZodType<T>,
  options: RequestInit = { next: { revalidate: 60 } }
) {
  const url = new URL(path, process.env.API_ORIGIN || 'http://localhost:3003');
  return readJson(url, schema, options);
}
