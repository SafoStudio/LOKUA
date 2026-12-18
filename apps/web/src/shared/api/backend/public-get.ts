import type { ZodType } from 'zod';
import { readJson } from '../json';

export function publicGet<T>(path: string, schema: ZodType<T>) {
  const url = new URL(path, process.env.API_ORIGIN || 'http://localhost:3003');
  return readJson(url, schema, { next: { revalidate: 60 } });
}
