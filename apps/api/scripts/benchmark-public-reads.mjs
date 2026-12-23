import { performance } from 'node:perf_hooks';

const origin = process.env.BENCHMARK_API_ORIGIN ?? 'http://localhost:3003';
const requests = Number(process.env.BENCHMARK_REQUESTS ?? 100);
const concurrency = Number(process.env.BENCHMARK_CONCURRENCY ?? 10);
if (
  !Number.isInteger(requests) ||
  requests < 1 ||
  requests > 10_000 ||
  !Number.isInteger(concurrency) ||
  concurrency < 1 ||
  concurrency > 100
) {
  throw new Error('Expected 1–10000 requests and 1–100 concurrent clients');
}

const endpoints = [
  '/api/v1/events?view=CATALOG&limit=20',
  '/api/v1/events/map?minLat=50.2&minLng=30.2&maxLat=50.7&maxLng=30.8&limit=100',
  '/api/v1/dictionaries/categories'
];
for (const path of endpoints) {
  const results = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: Math.min(requests, concurrency) }, async () => {
      while (next < requests) {
        next++;
        const start = performance.now();
        let status = 0;
        try {
          const response = await fetch(new URL(path, origin), {
            signal: AbortSignal.timeout(10_000)
          });
          await response.arrayBuffer();
          status = response.status;
        } catch {
          /* A failed transport is included in the error count. */
        }
        results.push({ status, ms: performance.now() - start });
      }
    })
  );
  const elapsed = performance.now() - started;
  const durations = results
    .filter(({ status }) => status >= 200 && status < 300)
    .map(({ ms }) => ms)
    .sort((a, b) => a - b);
  const percentile = (p) =>
    durations.length ? Math.round(durations[Math.ceil(durations.length * p) - 1]) : null;
  const errors = results.length - durations.length;
  console.log(
    JSON.stringify({
      path,
      requests,
      concurrency,
      errors,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      requestsPerSecond: Math.round((requests * 1000) / elapsed)
    })
  );
  if (errors) process.exitCode = 1;
}
