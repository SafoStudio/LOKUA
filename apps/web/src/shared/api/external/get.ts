import type { ZodType } from 'zod';
import { readJson } from '../json';

/** Provider adapters supply their own absolute URL and response schema. */
export function externalGet<T>(url: URL, schema: ZodType<T>) {
  return readJson(url, schema, { credentials: 'omit', cache: 'no-store' });
}
