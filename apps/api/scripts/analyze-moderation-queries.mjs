import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import pg from 'pg';

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://lokua:lokua@localhost:5433/lokua_test';
const parsed = new URL(databaseUrl);
if (
  parsed.pathname !== '/lokua_test' ||
  !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
) {
  throw new Error('Query analysis requires the dedicated loopback lokua_test database.');
}

const output = resolve(process.argv[2] ?? 'docs/performance/moderation-query-plans.json');
const candidates = [
  {
    name: 'idx_reports_reporter_created',
    table: 'reports',
    definition: '(reporter_id, created_at)'
  },
  {
    name: 'idx_users_block_expiry',
    table: 'users',
    definition: "(blocked_until, id) WHERE status = 'BLOCKED_TEMPORARY'"
  },
  { name: 'idx_users_registered_at', table: 'users', definition: '(created_at)' },
  {
    name: 'idx_events_published_at',
    table: 'events',
    definition: '(published_at) WHERE published_at IS NOT NULL'
  },
  {
    name: 'idx_participations_requested_at',
    table: 'event_participations',
    definition: "(created_at) WHERE entry_mode = 'REQUEST'"
  }
];
const candidateNames = new Set(candidates.map(({ name }) => name));
const counts = { users: 100_000, reports: 200_000, events: 100_000, event_participations: 200_000 };
const now = '2026-12-03T00:00:00Z';
const id = (expression) => `md5((${expression})::text)::uuid`;
const created = `timestamptz '${now}' - ((i::bigint * 104729) % 31536000) * interval '1 second'`;
const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
const client = new pg.Client({ connectionString: databaseUrl });
let connected = false;
const report = {
  workload: {
    counts,
    now,
    runs: 5,
    warmup: 1,
    timing: 'median execution time, TIMING OFF',
    data: 'Synthetic, temporary tables; no production latency claim. Hot reporter owns 20% of reports. Temporary blocks are 0.2% of users. Statistics cover one day and one year.'
  },
  server: null,
  baselineIndexes: [],
  measurements: [],
  candidateSizes: []
};

function nodes(plan) {
  return [
    {
      type: plan['Node Type'],
      index: plan['Index Name'],
      rows: plan['Actual Rows'],
      loops: plan['Actual Loops'],
      removed: plan['Rows Removed by Filter'],
      condition: plan['Index Cond'],
      filter: plan.Filter
    },
    ...(plan.Plans ?? []).flatMap(nodes)
  ];
}

async function measure(state, name, sql, values = []) {
  const runs = [];
  for (let run = 0; run < 6; run++) {
    const result = await client.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) ${sql}`,
      values
    );
    if (run > 0) runs.push(result.rows[0]['QUERY PLAN'][0]);
  }
  runs.sort((a, b) => a['Execution Time'] - b['Execution Time']);
  const median = runs[2];
  const plan = median.Plan;
  const measurement = {
    state,
    name,
    sql,
    values,
    executionMs: median['Execution Time'],
    planningMs: median['Planning Time'],
    localHits: plan['Local Hit Blocks'],
    localReads: plan['Local Read Blocks'],
    tempReads: plan['Temp Read Blocks'],
    tempWrites: plan['Temp Written Blocks'],
    nodes: nodes(plan)
  };
  report.measurements.push(measurement);
  console.log(
    JSON.stringify({
      state,
      name,
      executionMs: measurement.executionMs,
      nodes: measurement.nodes.map((node) => node.index ?? node.type)
    })
  );
}

try {
  await client.connect();
  connected = true;
  report.server = (await client.query('SELECT version() AS version')).rows[0].version;
  await client.query('BEGIN');
  await client.query("SET LOCAL statement_timeout = '60s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query('SET LOCAL search_path = pg_temp, public');
  for (const table of Object.keys(counts)) {
    await client.query(
      `CREATE TEMP TABLE bench_${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING GENERATED) ON COMMIT DROP`
    );
    const indexes = (
      await client.query(
        'SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname',
        ['public', table]
      )
    ).rows;
    for (const index of indexes) {
      if (candidateNames.has(index.indexname)) continue;
      const name = `bench_base_${report.baselineIndexes.length}`;
      const suffix = index.indexdef.slice(index.indexdef.indexOf(' USING '));
      await client.query(
        `CREATE ${index.indexdef.startsWith('CREATE UNIQUE') ? 'UNIQUE ' : ''}INDEX ${name} ON bench_${table}${suffix}`
      );
      report.baselineIndexes.push({
        table,
        name,
        original: index.indexname,
        definition: index.indexdef
      });
    }
  }
  await client.query(`INSERT INTO bench_users (id, email, name, status, blocked_until, created_at)
    SELECT ${id('i')}, 'bench-' || i || '@example.test', 'Benchmark user',
      CASE WHEN i % 500 = 0 THEN 'BLOCKED_TEMPORARY' ELSE 'ACTIVE' END,
      CASE WHEN i % 500 = 0 THEN timestamptz '${now}' + (i % 10000 - 5000) * interval '1 second' END,
      ${created} FROM generate_series(1, ${counts.users}) i`);
  await client.query(`INSERT INTO bench_reports (id, reporter_id, object_type, object_id, reason, text, status, created_at)
    SELECT ${id('i')}, ${id('CASE WHEN i % 5 = 0 THEN 1 ELSE 2 + i % 999 END')}, 'EVENT', ${id('i')},
      'SPAM', 'Benchmark report', CASE WHEN i % 7 = 0 THEN 'NEW' ELSE 'RESOLVED' END,
      ${created} FROM generate_series(1, ${counts.reports}) i`);
  await client.query(`INSERT INTO bench_events (id, organizer_id, category_id, title, description, format, participation_mode, age_restriction, status, created_at, published_at)
    SELECT ${id('i')}, ${id('1')}, ${id('1')}, 'Benchmark event', 'Benchmark description', 'ONLINE', 'REQUEST', 'ALL',
      CASE WHEN i % 5 = 0 THEN 'DRAFT' ELSE 'PUBLISHED' END, ${created},
      CASE WHEN i % 5 <> 0 THEN ${created} END FROM generate_series(1, ${counts.events}) i`);
  await client.query(`INSERT INTO bench_event_participations (id, event_id, user_id, status, entry_mode, created_at)
    SELECT ${id('i')}, ${id('1 + i % 100000')}, ${id('i')}, 'PENDING',
      CASE WHEN i % 4 = 0 THEN 'REQUEST' ELSE 'FREE' END, ${created}
      FROM generate_series(1, ${counts.event_participations}) i`);
  for (const table of Object.keys(counts)) await client.query(`ANALYZE bench_${table}`);
  for (const state of ['baseline', 'with_candidates', 'retained']) {
    if (state === 'with_candidates') {
      for (const candidate of candidates) {
        await client.query(
          `CREATE INDEX ${quoted(candidate.name)} ON bench_${candidate.table} ${candidate.definition}`
        );
        report.candidateSizes.push({
          name: candidate.name,
          bytes: Number(
            (await client.query('SELECT pg_relation_size($1::regclass) AS size', [candidate.name]))
              .rows[0].size
          )
        });
      }
      for (const table of Object.keys(counts)) await client.query(`ANALYZE bench_${table}`);
    }
    if (state === 'retained') {
      for (const candidate of candidates) {
        if (candidate.name !== 'idx_users_block_expiry') {
          await client.query(`DROP INDEX pg_temp.${quoted(candidate.name)}`);
        }
      }
      for (const table of Object.keys(counts)) await client.query(`ANALYZE bench_${table}`);
    }
    for (const reporter of [1, 2]) {
      await measure(
        state,
        reporter === 1 ? 'report_quota_hot' : 'report_quota_regular',
        `SELECT count(*) FROM bench_reports WHERE reporter_id = ${id('$1::int')} AND created_at > $2`,
        [reporter, '2026-12-02T23:00:00Z']
      );
    }
    await measure(
      state,
      'block_expiry',
      `SELECT id FROM bench_users WHERE status = 'BLOCKED_TEMPORARY' AND blocked_until <= $1 ORDER BY blocked_until, id LIMIT 100 FOR UPDATE SKIP LOCKED`,
      [now]
    );
    await measure(
      state,
      'open_report',
      `SELECT EXISTS (SELECT 1 FROM bench_reports WHERE reporter_id = ${id('1')} AND object_type = 'EVENT' AND object_id = ${id('35')} AND status IN ('NEW', 'IN_PROGRESS'))`
    );
    for (const [period, from] of [
      ['day', '2026-12-02T00:00:00Z'],
      ['year', '2025-12-03T00:00:00Z']
    ]) {
      for (const [label, table, column, filter] of [
        ['users', 'users', 'created_at', ''],
        ['events', 'events', 'published_at', ''],
        ['applications', 'event_participations', 'created_at', " AND entry_mode = 'REQUEST'"]
      ]) {
        await measure(
          state,
          `statistics_${label}_${period}`,
          `SELECT count(*)::int FROM bench_${table} WHERE ${column} >= $1 AND ${column} < $2${filter}`,
          [from, now]
        );
      }
    }
  }
} finally {
  if (connected) await client.query('ROLLBACK');
  await client.end();
}
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Saved ${output}`);
