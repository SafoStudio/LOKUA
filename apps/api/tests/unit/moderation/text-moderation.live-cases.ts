import { readFileSync } from 'node:fs';
import { z } from 'zod';

const fields = z.record(
  z.string().regex(/^(title|description|tags|text)$/),
  z.string().min(1).max(5000)
);
const schema = z.object({
  cases: z
    .array(
      z.object({
        name: z.string().regex(/^[a-z0-9-]{1,80}$/),
        text: z.string().min(1).max(5000),
        blocked: z.boolean()
      })
    )
    .min(1)
    .max(100),
  fieldCase: z
    .object({ fields, offendingField: z.enum(['title', 'description', 'tags', 'text']) })
    .refine((value) => value.fields[value.offendingField] !== undefined),
  tailCase: z.object({
    prefix: z.string().min(1).max(100),
    repeat: z.number().int().min(1).max(100),
    suffix: z.string().min(1).max(1000)
  })
});

export function loadModerationLiveCases(path: URL) {
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('Cannot read the private moderation cases file.', { cause: error });
  }
  try {
    const result = schema.safeParse(JSON.parse(source));
    if (result.success) return result.data;
  } catch {
    // Keep private input and parser diagnostics out of test reports.
  }
  throw new Error(
    'Invalid private moderation cases file. Check its structure against the example JSON.'
  );
}
