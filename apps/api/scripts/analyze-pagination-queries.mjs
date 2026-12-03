import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import pg from 'pg';

const databaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://lokua:lokua@localhost:5433/lokua_test';
const url = new URL(databaseUrl);
if (url.pathname !== '/lokua_test' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('Pagination analysis requires loopback lokua_test.');
}
const output = resolve(process.argv[2] ?? 'docs/performance/pagination-query-plans.json');
const candidates = [
  [
    'idx_events_feed_cursor',
    'events',
    "(first_starts_at, id) WHERE status IN ('PUBLISHED', 'FULL') AND is_hidden_by_admin = false"
  ],
  ['idx_events_organizer_cursor', 'events', '(organizer_id, first_starts_at, id)'],
  ['idx_events_drafts_cursor', 'events', "(organizer_id, updated_at, id) WHERE status = 'DRAFT'"],
  [
    'idx_events_history_cursor',
    'events',
    "(organizer_id, first_ends_at, id) WHERE status = 'COMPLETED' AND is_hidden_by_admin = false"
  ],
  ['idx_participations_cursor', 'event_participations', '(event_id, status, id)'],
  [
    'idx_discussion_comments_cursor',
    'discussion_comments',
    '(event_id, parent_id, created_at, id)'
  ],
  [
    'idx_event_reviews_cursor',
    'event_reviews',
    '(event_id, is_pinned, created_at, id) WHERE is_hidden_by_admin = false'
  ],
  ['idx_reports_cursor', 'reports', '(created_at, id)'],
  ['idx_reports_status_cursor', 'reports', '(status, created_at, id)']
].map(([name, table, definition]) => ({ name, table, definition }));
const tables = [
  'events',
  'event_participations',
  'discussion_comments',
  'event_reviews',
  'reports',
  'event_location_snapshot'
];
const id = (value) => `md5((${value})::text)::uuid`;
const now = "timestamptz '2026-12-03T00:00:00Z'";
const q = (name) => `"${name.replaceAll('"', '""')}"`;
const report = {
  workload: {
    seed: 'Deterministic. 2,000 organizers: 5 upcoming events, 5 drafts, 90 completed each, 20 categories and 20 cities. Stress organizer: 5 upcoming, 2,000 drafts, 20,000 completed. Hot event: 20,000 participations, 20,000 root comments plus 15,000 replies, 20,000 reviews on a completed event. Remaining children spread over events. Many equal timestamps. Reports: 0.1% NEW, 0.01% IN_PROGRESS.',
    pageSize: 20,
    fetched: 21,
    warmups: 1,
    runs: 5,
    caveat:
      'Synthetic temporary tables, fresh inserts, temporary buffers. Timings exclude network, ORM hydration and writes. No production latency claim. OFFSET is used only to prepare a deep anchor, never in measured page queries.'
  },
  server: null,
  counts: {},
  baselineIndexes: [],
  candidates,
  candidateSizes: [],
  measurements: []
};
const client = new pg.Client({ connectionString: databaseUrl });
let connected = false;
const cases = [];
const expected = new Map();

function nodes(plan) {
  return [
    {
      type: plan['Node Type'],
      index: plan['Index Name'],
      rows: plan['Actual Rows'],
      loops: plan['Actual Loops'],
      removed: plan['Rows Removed by Filter'],
      condition: plan['Index Cond'],
      filter: plan.Filter,
      sortKey: plan['Sort Key']
    },
    ...(plan.Plans ?? []).flatMap(nodes)
  ];
}

async function pages(name, targets, from, filter, sort, select = 't.*', anchorScope = filter) {
  const columns = sort.map(([column]) => column);
  const order = sort.map(([column, direction]) => `${column} ${direction}`).join(', ');
  const base = `SELECT ${select} FROM ${from} WHERE ${filter}`;
  cases.push({
    name: `${name}_first`,
    targets,
    sql: `${base} ORDER BY ${order} LIMIT 21`,
    values: []
  });
  const count = Number(
    (await client.query(`SELECT count(*) AS n FROM ${from} WHERE ${filter}`)).rows[0].n
  );
  for (const [label, offset] of [
    ['next', 19],
    ['deep', Math.floor(count / 2)]
  ]) {
    if (offset >= count || (label === 'deep' && count < 100)) continue;
    const anchor = (
      await client.query(
        `SELECT ${columns.map((column, index) => `${column}::text AS k${index}`).join(', ')} FROM ${from} WHERE ${filter} ORDER BY ${order} OFFSET ${offset} LIMIT 1`
      )
    ).rows[0];
    const comparison = sort[0][1] === 'ASC' ? '>' : '<';
    if (name.startsWith('participants')) {
      cases.push({
        name: `${name}_${label}`,
        targets,
        sql: `${base} AND t.id > $1 ORDER BY ${order} LIMIT 21`,
        values: [anchor.k0]
      });
    } else if (
      name.startsWith('feed') ||
      name.startsWith('organizing') ||
      name.startsWith('drafts')
    ) {
      cases.push({
        name: `${name}_${label}`,
        targets,
        sql: `${base} AND (${columns.join(', ')}) ${comparison} (${columns.map((_, index) => `$${index + 1}`).join(', ')}) ORDER BY ${order} LIMIT 21`,
        values: columns.map((_, index) => anchor[`k${index}`])
      });
    } else {
      const anchorFrom = from.replace(/\bt\b/g, 'anchor');
      const anchorFilter = anchorScope.replace(/\bt\b/g, 'anchor');
      const anchorColumns = columns.map((column) => column.replace(/\bt\b/g, 'anchor'));
      cases.push({
        name: `${name}_${label}`,
        targets,
        sql: `${base} AND (${columns.join(', ')}) ${comparison} (SELECT ${anchorColumns.join(', ')} FROM ${anchorFrom} WHERE anchor.id = $1 AND ${anchorFilter}) ORDER BY ${order} LIMIT 21`,
        values: [anchor[`k${columns.length - 1}`]]
      });
    }
  }
}

async function measure(state, test) {
  const ids = (await client.query(test.sql, test.values)).rows.map((row) => row.id);
  if (state === 'baseline') expected.set(test.name, ids);
  else if (JSON.stringify(ids) !== JSON.stringify(expected.get(test.name)))
    throw new Error(`Page changed: ${state}/${test.name}`);
  const runs = [];
  for (let run = 0; run < 6; run++) {
    const plan = (
      await client.query(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) ${test.sql}`,
        test.values
      )
    ).rows[0]['QUERY PLAN'][0];
    if (run) runs.push(plan);
  }
  runs.sort((a, b) => a['Execution Time'] - b['Execution Time']);
  const median = runs[2];
  const entry = {
    state,
    name: test.name,
    sql: test.sql,
    values: test.values,
    resultIds: ids,
    samplesMs: runs.map((run) => run['Execution Time']),
    executionMs: median['Execution Time'],
    planningMs: median['Planning Time'],
    localHits: median.Plan['Local Hit Blocks'],
    localReads: median.Plan['Local Read Blocks'],
    nodes: nodes(median.Plan)
  };
  report.measurements.push(entry);
  console.log(
    JSON.stringify({
      state,
      name: test.name,
      ms: entry.executionMs,
      indexes: entry.nodes.filter((node) => node.index).map((node) => node.index)
    })
  );
}

async function create(candidate, definition = candidate.definition) {
  await client.query(`CREATE INDEX ${q(candidate.name)} ON bench_${candidate.table} ${definition}`);
}

try {
  await client.connect();
  connected = true;
  report.server = (await client.query('SELECT version() AS version')).rows[0].version;
  await client.query('BEGIN');
  await client.query("SET LOCAL statement_timeout = '60s'");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query('SET LOCAL search_path = pg_temp, public');
  for (const table of tables) {
    await client.query(
      `CREATE TEMP TABLE bench_${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING GENERATED) ON COMMIT DROP`
    );
    const indexes = (
      await client.query(
        'SELECT indexname,indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname',
        ['public', table]
      )
    ).rows;
    for (const index of indexes) {
      if (candidates.some(({ name }) => name === index.indexname)) continue;
      const name = `bench_base_${report.baselineIndexes.length}`;
      await client.query(
        `CREATE ${index.indexdef.startsWith('CREATE UNIQUE') ? 'UNIQUE ' : ''}INDEX ${name} ON bench_${table}${index.indexdef.slice(index.indexdef.indexOf(' USING '))}`
      );
      report.baselineIndexes.push({
        table,
        name,
        original: index.indexname,
        definition: index.indexdef
      });
    }
  }
  await client.query(`INSERT INTO bench_events (id, organizer_id, category_id, title, description, format, participation_mode, age_restriction, status, first_starts_at, first_ends_at, updated_at, capacity_limit)
    SELECT ${id('i')}, ${id('1 + (i - 1) / 100')}, ${id('1 + ((i - 1) / 100) % 20')}, 'Benchmark event', 'Benchmark description',
      CASE WHEN i % 2 = 0 THEN 'OFFLINE' ELSE 'ONLINE' END, 'FREE', 'ALL',
      CASE WHEN ordinal < 4 THEN 'PUBLISHED' WHEN ordinal = 4 THEN 'FULL' WHEN ordinal < 10 THEN 'DRAFT' ELSE 'COMPLETED' END,
      ${now} + CASE WHEN ordinal < 10 THEN ordinal + 1 ELSE 9 - ordinal END * interval '1 day' + interval '0.123456 second',
      ${now} + CASE WHEN ordinal < 10 THEN ordinal + 1 ELSE 9 - ordinal END * interval '1 day' + interval '1 hour 0.123456 second',
      ${now} - ordinal * interval '1 day', 50
    FROM (SELECT i, (i - 1) % 100 AS ordinal FROM generate_series(1,200000) i) seed`);
  await client.query(`UPDATE bench_events SET status='FULL' WHERE id=${id('1')}`);
  await client.query(`INSERT INTO bench_events (id, organizer_id, category_id, title, description, format, participation_mode, age_restriction, status, first_starts_at, first_ends_at, updated_at)
    SELECT ${id('200000 + i')}, ${id('2001')}, ${id('1')}, 'Stress organizer', 'Benchmark description', 'ONLINE', 'FREE', 'ALL',
      CASE WHEN i <= 5 THEN 'PUBLISHED' WHEN i <= 2005 THEN 'DRAFT' ELSE 'COMPLETED' END,
      ${now} + CASE WHEN i <= 2005 THEN i ELSE -i END * interval '1 hour',
      ${now} + CASE WHEN i <= 2005 THEN i ELSE -i END * interval '1 hour' + interval '30 minutes',
      ${now} - (i / 10) * interval '1 second' FROM generate_series(1,22005) i`);
  await client.query(`INSERT INTO bench_event_participations (id,event_id,user_id,status,entry_mode)
    SELECT ${id('i')}, ${id('CASE WHEN i <= 20000 THEN 1 ELSE 2 + (i - 20001) / 3 END')}, ${id('i')},
      CASE WHEN i % 5 = 0 THEN 'PENDING' ELSE 'APPROVED' END, 'FREE' FROM generate_series(1,200000) i`);
  await client.query(`INSERT INTO bench_discussion_comments (id,event_id,parent_id,author_id,text,created_at)
    SELECT ${id('i')}, ${id('CASE WHEN i <= 35000 THEN 1 ELSE 2 + (i - 35001) / 3 END')},
      CASE WHEN i > 20000 AND i <= 35000 THEN ${id('1')} END, ${id('i')}, 'Benchmark comment',
      ${now} - (i / 20) * interval '1 second' FROM generate_series(1,200000) i`);
  await client.query(`INSERT INTO bench_event_reviews (id,event_id,author_id,rating,text,is_pinned,created_at)
    SELECT ${id('i')}, ${id('CASE WHEN i <= 20000 THEN 11 ELSE 11 + ((i - 20001) / 270) * 100 + ((i - 20001) % 270) / 3 END')}, ${id('i')}, 5, 'Benchmark review',
      i <= 3, ${now} - (i / 20) * interval '1 second' FROM generate_series(1,200000) i`);
  await client.query(`INSERT INTO bench_reports (id,reporter_id,object_type,object_id,reason,text,status,created_at)
    SELECT ${id('i')}, ${id('1 + i % 1000')}, 'EVENT', ${id('i')}, 'SPAM', 'Benchmark report',
      CASE WHEN i % 1000 = 0 THEN 'NEW' WHEN i % 10000 = 1 THEN 'IN_PROGRESS' ELSE 'RESOLVED' END,
      ${now} - (i / 20) * interval '1 second' FROM generate_series(1,200000) i`);
  await client.query(`INSERT INTO bench_event_location_snapshot (event_id,location_id,city_id,country_code,name,address,coordinates,public_coordinates)
    SELECT id,id,${id('1 + abs(hashtext(organizer_id::text)::bigint) % 20')},'UA','Benchmark venue','Benchmark address',
      ST_SetSRID(ST_MakePoint(30.52,50.45),4326)::geography, ST_SetSRID(ST_MakePoint(30.52,50.45),4326)::geography
    FROM bench_events WHERE format = 'OFFLINE'`);
  for (const table of tables) {
    await client.query(`ANALYZE bench_${table}`);
    report.counts[table] = Number(
      (await client.query(`SELECT count(*) AS n FROM bench_${table}`)).rows[0].n
    );
  }
  const feed = `t.status IN ('PUBLISHED','FULL') AND t.first_starts_at > ${now} AND NOT t.is_hidden_by_admin AND t.age_restriction IN ('ALL','SIXTEEN_PLUS','EIGHTEEN_PLUS')`;
  const feedSelect = `t.*, (t.status = 'PUBLISHED' AND (t.capacity_limit IS NULL OR t.capacity_limit > (SELECT count(*) FROM bench_event_participations p WHERE p.event_id=t.id AND p.status='APPROVED' AND p.user_id<>t.organizer_id))) AS feed_available, to_char(t.first_starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS feed_start`;
  const ascending = [
    ['t.first_starts_at', 'ASC'],
    ['t.id', 'ASC']
  ];
  await pages(
    'feed_online',
    ['idx_events_feed_cursor', 'idx_participations_cursor'],
    'bench_events t',
    `${feed} AND t.format='ONLINE'`,
    ascending,
    feedSelect
  );
  await pages(
    'feed_city',
    ['idx_events_feed_cursor', 'idx_participations_cursor'],
    'bench_events t',
    `${feed} AND t.format='OFFLINE' AND EXISTS (SELECT 1 FROM bench_event_location_snapshot s WHERE s.event_id=t.id AND s.city_id=${id('1')})`,
    ascending,
    feedSelect
  );
  await pages(
    'feed_category',
    ['idx_events_feed_cursor'],
    'bench_events t',
    `${feed} AND t.format='ONLINE' AND t.category_id=${id('1')}`,
    ascending,
    feedSelect
  );
  for (const [label, organizer] of [
    ['regular', 1],
    ['stress', 2001]
  ]) {
    const join = `bench_events t LEFT JOIN bench_event_participations participation ON participation.event_id=t.id AND participation.user_id=${id(String(organizer))}`;
    const projection = `t.*, participation.status AS my_participation_status, participation.status_updated_at AS my_participation_updated_at`;
    await pages(
      `organizing_${label}`,
      ['idx_events_organizer_cursor'],
      join,
      `t.organizer_id=${id(String(organizer))} AND t.status IN ('PUBLISHED','FULL') AND t.first_ends_at>${now} AND NOT t.is_hidden_by_admin`,
      ascending,
      projection
    );
    await pages(
      `drafts_${label}`,
      ['idx_events_drafts_cursor'],
      join,
      `t.organizer_id=${id(String(organizer))} AND t.status='DRAFT' AND NOT t.is_hidden_by_admin`,
      [
        ['t.updated_at', 'DESC'],
        ['t.id', 'DESC']
      ],
      projection
    );
    const history = `t.organizer_id=${id(String(organizer))} AND t.status='COMPLETED' AND t.first_ends_at IS NOT NULL AND NOT t.is_hidden_by_admin AND t.age_restriction IN ('ALL','SIXTEEN_PLUS','EIGHTEEN_PLUS')`;
    await pages(`history_${label}`, ['idx_events_history_cursor'], 'bench_events t', history, [
      ['t.first_ends_at', 'DESC'],
      ['t.id', 'DESC']
    ]);
  }
  await pages(
    'participants_hot',
    ['idx_participations_cursor'],
    'bench_event_participations t',
    `t.event_id=${id('1')} AND t.status='APPROVED' AND t.user_id<>${id('1')}`,
    [['t.id', 'ASC']]
  );
  await pages(
    'participants_pending',
    ['idx_participations_cursor'],
    'bench_event_participations t',
    `t.event_id=${id('1')} AND t.status='PENDING' AND t.user_id<>${id('1')}`,
    [['t.id', 'ASC']]
  );
  await pages(
    'participants_regular',
    ['idx_participations_cursor'],
    'bench_event_participations t',
    `t.event_id=${id('2')} AND t.status='APPROVED' AND t.user_id<>${id('1')}`,
    [['t.id', 'ASC']]
  );
  for (const [label, parent] of [
    ['roots', 'IS NULL'],
    ['replies', `= ${id('1')}`]
  ]) {
    const scope = `t.event_id=${id('1')} AND t.parent_id ${parent}`;
    await pages(
      `comments_${label}`,
      ['idx_discussion_comments_cursor'],
      'bench_discussion_comments t',
      `${scope} AND NOT t.is_archived AND NOT t.is_hidden_by_admin AND t.author_id NOT IN (${id('999999')})`,
      [
        ['t.created_at', 'ASC'],
        ['t.id', 'ASC']
      ],
      't.*',
      scope
    );
  }
  for (const [label, event] of [
    ['event', ` AND t.event_id=${id('11')}`],
    ['organizer', '']
  ]) {
    const scope = `e.organizer_id=${id('1')}${event}`;
    await pages(
      `reviews_${label}`,
      ['idx_event_reviews_cursor', 'idx_events_organizer_cursor'],
      'bench_event_reviews t JOIN bench_events e ON e.id=t.event_id',
      `${scope} AND e.status='COMPLETED' AND NOT t.is_hidden_by_admin AND NOT e.is_hidden_by_admin AND t.author_id NOT IN (${id('999999')}) AND e.age_restriction IN ('ALL','SIXTEEN_PLUS','EIGHTEEN_PLUS')`,
      [
        ['t.is_pinned', 'DESC'],
        ['t.created_at', 'DESC'],
        ['t.id', 'DESC']
      ],
      't.*,e.title AS event_title',
      scope
    );
  }
  for (const [label, organizerId] of [
    ['regular', 2],
    ['empty', 2001]
  ]) {
    const scope = `e.organizer_id=${id(String(organizerId))}`;
    await pages(
      `reviews_${label}`,
      ['idx_event_reviews_cursor'],
      'bench_event_reviews t JOIN bench_events e ON e.id=t.event_id',
      `${scope} AND e.status='COMPLETED' AND NOT t.is_hidden_by_admin AND NOT e.is_hidden_by_admin`,
      [
        ['t.is_pinned', 'DESC'],
        ['t.created_at', 'DESC'],
        ['t.id', 'DESC']
      ],
      't.*,e.title AS event_title',
      scope
    );
  }
  for (const [label, filter, targets] of [
    ['all', 'true', ['idx_reports_cursor']],
    ['new', "t.status='NEW'", ['idx_reports_status_cursor']],
    ['in_progress', "t.status='IN_PROGRESS'", ['idx_reports_status_cursor']],
    ['resolved', "t.status='RESOLVED'", ['idx_reports_status_cursor']]
  ]) {
    await pages(
      `reports_${label}`,
      targets,
      'bench_reports t',
      filter,
      [
        ['t.created_at', 'ASC'],
        ['t.id', 'ASC']
      ],
      't.*',
      'true'
    );
  }
  for (const test of cases) await measure('baseline', test);
  for (const candidate of candidates) {
    await create(candidate);
    report.candidateSizes.push({
      name: candidate.name,
      bytes: Number(
        (await client.query('SELECT pg_relation_size($1::regclass) AS n', [candidate.name])).rows[0]
          .n
      )
    });
  }
  for (const table of tables) await client.query(`ANALYZE bench_${table}`);
  for (const test of cases) await measure('all_candidates', test);
  for (const candidate of candidates) {
    await client.query(`DROP INDEX pg_temp.${q(candidate.name)}`);
    for (const test of cases.filter((test) => test.targets.includes(candidate.name)))
      await measure(`without_${candidate.name}`, test);
    await create(candidate);
  }
  const organizer = candidates.find(({ name }) => name === 'idx_events_organizer_cursor');
  await client.query(`DROP INDEX pg_temp.${q(organizer.name)}`);
  const refined = "(organizer_id, first_starts_at, id) WHERE status IN ('PUBLISHED','FULL')";
  await create(organizer, refined);
  report.refinedOrganizer = {
    definition: refined,
    bytes: Number(
      (await client.query('SELECT pg_relation_size($1::regclass) AS n', [organizer.name])).rows[0].n
    )
  };
  await client.query('ANALYZE bench_events');
  for (const test of cases.filter((test) => test.targets.includes(organizer.name)))
    await measure('refined_organizer', test);
  for (const test of cases.filter((test) => test.name.startsWith('comments_'))) {
    await measure('refined_comment_order', {
      ...test,
      sql: test.sql.replace(
        'ORDER BY t.created_at ASC',
        'ORDER BY t.parent_id ASC, t.created_at ASC'
      )
    });
  }
  for (const test of cases.filter((test) =>
    /^reviews_(organizer|regular|empty)_/.test(test.name)
  )) {
    const organizerId = test.name.startsWith('reviews_empty')
      ? 2001
      : test.name.startsWith('reviews_regular')
        ? 2
        : 1;
    const inner = test.sql
      .replace('SELECT t.*,e.title AS event_title', 'SELECT t.id')
      .replace(' WHERE ', ' WHERE t.event_id=scope.id AND ');
    const split = test.sql.lastIndexOf(' ORDER BY ');
    const sql = `${test.sql.slice(0, split)} AND t.id IN (SELECT candidate.id FROM bench_events scope CROSS JOIN LATERAL (${inner}) candidate WHERE scope.organizer_id=${id(String(organizerId))} AND scope.status='COMPLETED' AND NOT scope.is_hidden_by_admin)${test.sql.slice(split)}`;
    await measure('refined_review_topk', { ...test, sql });
  }
  // Recent reports form a queue at the end of chronological order; uniform statuses hide this case.
  for (const test of cases.filter(
    (test) => /^reviews_(organizer|regular)_/.test(test.name) && !test.name.endsWith('_first')
  )) {
    const organizerId = test.name.startsWith('reviews_regular') ? 2 : 1;
    const start = test.sql.indexOf(' AND (t.is_pinned,');
    const order = test.sql.lastIndexOf(' ORDER BY ');
    const sql = `${test.sql.slice(0, start)} AND EXISTS (
      SELECT 1 FROM bench_event_reviews anchor JOIN bench_events anchor_event ON anchor_event.id=anchor.event_id
      WHERE anchor.id=$1 AND anchor_event.organizer_id=${id(String(organizerId))}
        AND (t.is_pinned < anchor.is_pinned OR (t.is_pinned=anchor.is_pinned AND (t.created_at,t.id)<(anchor.created_at,anchor.id)))
    )${test.sql.slice(order)}`;
    await measure('refined_review_cursor', { ...test, sql });
  }
  await client.query(
    `UPDATE bench_reports SET status=CASE WHEN created_at > ${now}-interval '500 seconds' THEN 'NEW' WHEN created_at > ${now}-interval '550 seconds' THEN 'IN_PROGRESS' ELSE 'RESOLVED' END`
  );
  await client.query('ANALYZE bench_reports');
  const previousCaseCount = cases.length;
  await pages(
    'reports_clustered_new',
    ['idx_reports_status_cursor'],
    'bench_reports t',
    "t.status='NEW'",
    [
      ['t.created_at', 'ASC'],
      ['t.id', 'ASC']
    ],
    't.*',
    'true'
  );
  const clusteredCases = cases.slice(previousCaseCount);
  const reportIndex = candidates.find(({ name }) => name === 'idx_reports_cursor');
  const statusIndex = candidates.find(({ name }) => name === 'idx_reports_status_cursor');
  await client.query(`DROP INDEX pg_temp.${q(reportIndex.name)}`);
  await client.query(`DROP INDEX pg_temp.${q(statusIndex.name)}`);
  for (const test of clusteredCases) await measure('baseline', test);
  await create(reportIndex);
  for (const test of clusteredCases) await measure('without_idx_reports_status_cursor', test);
  await create(statusIndex);
  for (const test of clusteredCases) await measure('all_candidates', test);
} finally {
  if (connected) await client.query('ROLLBACK');
  await client.end();
}
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Saved ${output}`);
