import 'dotenv/config';
import { performance } from 'node:perf_hooks';
import { generateEventDraft } from '../src/modules/assistant/ollama-event-draft.js';
import { cases, categories } from './assistant-benchmark-cases.js';

const baseUrl = process.env.ASSISTANT_LIVE_TEST_URL;
if (!baseUrl) throw new Error('Set ASSISTANT_LIVE_TEST_URL to an Ollama instance');

const fields = [
  'categorySlug',
  'format',
  'capacityLimit',
  'participationMode',
  'ageRestriction',
  'isFree',
  'when',
  'where',
  'itemsToBring'
] as const;
const metrics = Object.fromEntries(
  fields.map((field) => [
    field,
    {
      correct: 0,
      missing: 0,
      unexpected: 0,
      wrong: 0
    }
  ])
) as Record<
  (typeof fields)[number],
  { correct: number; missing: number; unexpected: number; wrong: number }
>;
const durations: number[] = [];
let failures = 0;
const concurrency = Number(process.env.ASSISTANT_BENCHMARK_CONCURRENCY ?? '1');
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) {
  throw new Error('ASSISTANT_BENCHMARK_CONCURRENCY must be between 1 and 4');
}
let next = 0;
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < cases.length) {
      const index = next++;
      const fixture = cases[index];
      const start = performance.now();
      try {
        const result = await generateEventDraft(baseUrl, fixture.text, categories);
        const elapsed = Math.round(performance.now() - start);
        durations.push(elapsed);
        const differences: Record<string, { expected: unknown; actual: unknown }> = {};
        for (const field of fields) {
          const expected =
            (fixture.expected as Partial<Record<typeof field, unknown>>)[field] ?? null;
          const actual = result[field];
          if (actual === expected) metrics[field].correct++;
          else {
            if (actual === null) metrics[field].missing++;
            else if (expected === null) metrics[field].unexpected++;
            else metrics[field].wrong++;
            differences[field] = { expected, actual };
          }
        }
        console.log(JSON.stringify({ case: index + 1, ms: elapsed, differences }));
      } catch (error) {
        failures++;
        console.log(
          JSON.stringify({
            case: index + 1,
            ms: Math.round(performance.now() - start),
            error: error instanceof Error ? error.message : 'Unknown error'
          })
        );
      }
    }
  })
);
durations.sort((a, b) => a - b);
const percentile = (p: number) => durations[Math.ceil(durations.length * p) - 1] ?? null;
console.log(
  JSON.stringify(
    {
      cases: cases.length,
      concurrency,
      failures,
      latencyMs: { p50: percentile(0.5), p95: percentile(0.95) },
      fields: metrics
    },
    null,
    2
  )
);
if (failures) process.exitCode = 1;
