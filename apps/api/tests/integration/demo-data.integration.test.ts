import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearAllTables, createTestDataSource, TEST_DATABASE_URL } from './helpers/test-db.js';
import { refreshDemoData } from '../../scripts/demo-data.js';
import { demoId, demoScenarios } from '../../scripts/demo-catalog.js';

describe('repeatable local demo data', () => {
  const dataSource = createTestDataSource();
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  const now = new Date('2026-12-03T12:00:00Z');
  beforeAll(async () => {
    await dataSource.initialize();
    await client.connect();
  });
  beforeEach(async () => {
    await clearAllTables(dataSource);
  });
  afterAll(async () => {
    try {
      if (dataSource.isInitialized) await clearAllTables(dataSource);
    } finally {
      await client.end();
      if (dataSource.isInitialized) await dataSource.destroy();
    }
  });

  async function insertManualEvent(organizerId: string, startsAt: Date, id: string = randomUUID()) {
    await client.query(
      `INSERT INTO events (id,organizer_id,title,category_id,description,format,online_url,
      participation_mode,age_restriction,is_free,status,first_starts_at,first_ends_at)
      SELECT $1,$2,'Manual event',id,'Keep this manual event','ONLINE','https://example.com/manual',
        'FREE','ALL',true,'PUBLISHED',$3,$4 FROM categories WHERE slug = 'it'`,
      [id, organizerId, startsAt, new Date(startsAt.getTime() + 3_600_000)]
    );
    return id;
  }

  it('creates usable scenarios, respects privacy and quotas, and is a no-op on the next run', async () => {
    const first = await refreshDemoData(client, now);
    expect(first.created).toHaveLength(demoScenarios.length);
    expect(first.skipped).toEqual([]);
    expect((await refreshDemoData(client, now)).created).toEqual([]);
    const events = (
      await client.query(`SELECT status,count(*)::int AS count FROM events GROUP BY status`)
    ).rows;
    expect(events).toEqual(
      expect.arrayContaining([
        { status: 'FULL', count: 1 },
        { status: 'DRAFT', count: 1 },
        { status: 'COMPLETED', count: 3 },
        { status: 'CANCELLED', count: 1 }
      ])
    );
    expect(
      (
        await client.query(`SELECT 1 FROM events WHERE status <> 'DRAFT'
      AND (first_starts_at IS NULL OR first_ends_at IS NULL)`)
      ).rows
    ).toEqual([]);
    expect(
      (
        await client.query(`SELECT 1 FROM events event JOIN locations location ON location.id = event.primary_location_id
      WHERE location.created_by <> event.organizer_id OR NOT location.is_private`)
      ).rows
    ).toEqual([]);
    expect(
      (
        await client.query(
          `SELECT 1 FROM events WHERE status IN ('PUBLISHED','FULL') AND first_starts_at > $1
      GROUP BY organizer_id HAVING count(*) > 10`,
          [now]
        )
      ).rows
    ).toEqual([]);
    expect(
      (
        await client.query(`SELECT 1 FROM events event JOIN event_occurrences occurrence ON occurrence.event_id = event.id
      WHERE occurrence.starts_at <> event.first_starts_at OR occurrence.ends_at <> event.first_ends_at
        OR occurrence.status <> CASE WHEN event.status = 'PUBLISHED' THEN 'SCHEDULED' ELSE event.status END`)
      ).rows
    ).toEqual([]);
    for (const table of [
      'event_participations',
      'event_reviews',
      'discussion_comments',
      'reports',
      'notifications'
    ]) {
      expect(
        Number((await client.query(`SELECT count(*) FROM ${table}`)).rows[0].count)
      ).toBeGreaterThan(0);
    }
    expect(
      (await client.query('SELECT 1 FROM event_reviews WHERE is_pinned')).rows.length
    ).toBeGreaterThan(0);
    expect(
      (await client.query('SELECT 1 FROM notifications WHERE email_due_at IS NOT NULL')).rows
    ).toEqual([]);
  });

  it('serializes refreshes across PostgreSQL connections without duplicating scenarios', async () => {
    const other = new Client({ connectionString: TEST_DATABASE_URL });
    await other.connect();
    try {
      const results = await Promise.all([
        refreshDemoData(client, now),
        refreshDemoData(other, now)
      ]);
      expect(results.map((result) => result.created.length).sort((a, b) => a - b)).toEqual([
        0,
        demoScenarios.length
      ]);
      expect(Number((await client.query('SELECT count(*) FROM events')).rows[0].count)).toBe(
        demoScenarios.length
      );
    } finally {
      await other.end();
    }
  });

  it('adds fresh examples a week later and preserves old, legacy and manually edited data', async () => {
    const first = await refreshDemoData(client, now);
    const oldId = first.created.find((event) => event.scenario === 'run')!.id;
    await client.query("UPDATE events SET title = 'My edited demo' WHERE id = $1", [oldId]);
    await client.query(
      "UPDATE password_credentials SET password_hash = 'manually-changed' WHERE user_id = $1",
      [demoId('user-user')]
    );
    const legacyId = await insertManualEvent(demoId('user-user'), now, demoId('event-1'));
    const manualId = await insertManualEvent(
      demoId('user-host-kyiv'),
      new Date('2027-01-15T12:00:00Z')
    );
    const before = (
      await client.query('SELECT * FROM events WHERE id = ANY($1::uuid[]) ORDER BY id', [
        [oldId, legacyId, manualId]
      ])
    ).rows;
    const later = new Date('2026-12-11T12:00:00Z');
    const next = await refreshDemoData(client, later);
    expect(next.created.length).toBeGreaterThan(0);
    // The manually added upcoming event occupies the Kyiv host's tenth slot.
    expect(next.skipped).toEqual(['hidden']);
    expect((await refreshDemoData(client, later)).created).toEqual([]);
    expect(
      (
        await client.query('SELECT * FROM events WHERE id = ANY($1::uuid[]) ORDER BY id', [
          [oldId, legacyId, manualId]
        ])
      ).rows
    ).toEqual(before);
    expect(
      (
        await client.query('SELECT password_hash FROM password_credentials WHERE user_id = $1', [
          demoId('user-user')
        ])
      ).rows[0].password_hash
    ).toBe('manually-changed');
    expect(next.created.some((event) => event.scenario === 'run')).toBe(true);
    expect(next.created.some((event) => event.scenario === 'month')).toBe(false);
    expect(
      (
        await client.query(`SELECT 1 FROM event_reviews review JOIN events event ON event.id = review.event_id
      WHERE review.is_pinned GROUP BY event.organizer_id HAVING count(*) > 3`)
      ).rows
    ).toEqual([]);
  });

  it('includes manual events in the organizer limit and reports skipped scenarios', async () => {
    await refreshDemoData(client, now);
    const organizerId = demoId('user-host-kyiv');
    const later = new Date('2026-12-11T12:00:00Z');
    const count = Number(
      (
        await client.query(
          `SELECT count(*) FROM events WHERE organizer_id = $1
      AND status IN ('PUBLISHED','FULL') AND first_starts_at > $2`,
          [organizerId, later]
        )
      ).rows[0].count
    );
    for (let index = count; index < 10; index++) {
      await insertManualEvent(organizerId, new Date('2027-01-15T12:00:00Z'));
    }
    const result = await refreshDemoData(client, later);
    expect(result.skipped).toContain('run');
    expect(
      Number(
        (
          await client.query(
            `SELECT count(*) FROM events WHERE organizer_id = $1
      AND status IN ('PUBLISHED','FULL') AND first_starts_at > $2`,
            [organizerId, later]
          )
        ).rows[0].count
      )
    ).toBe(10);
  });

  it('rolls the entire refresh back when a demo email belongs to a different account', async () => {
    await client.query(
      "INSERT INTO users (email,name) VALUES ('host-odesa@lokua.test','Existing account')"
    );
    await expect(refreshDemoData(client, now)).rejects.toMatchObject({ code: '23505' });
    expect((await client.query('SELECT email FROM users')).rows).toEqual([
      { email: 'host-odesa@lokua.test' }
    ]);
    expect((await client.query('SELECT 1 FROM events')).rows).toEqual([]);
  });
});
