import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgresTextModerationStore } from '../../src/modules/moderation/infrastructure/persistence/adapters/text-moderation.store.js';
import { createTestDataSource } from './helpers/test-db.js';

const db = createTestDataSource();
describe('Shared text moderation cache and budget', () => {
  const digests: string[] = [];
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    if (!db.isInitialized) return;
    if (digests.length)
      await db.query('DELETE FROM content_moderation_cache WHERE digest = ANY($1::text[])', [
        digests
      ]);
    await db.destroy();
  });

  it('shares positive/negative verdicts across instances and ignores expired entries', async () => {
    const a = new PostgresTextModerationStore(db);
    const b = new PostgresTextModerationStore(db);
    const digest = randomUUID().replaceAll('-', '').repeat(2);
    digests.push(digest);
    expect(await a.find(digest)).toBeNull();
    await a.save(digest, []);
    expect(await b.find(digest)).toEqual([]);
    await b.save(digest, [{ field: 'text', rule: 'THREATS' }]);
    expect(await a.find(digest)).toEqual([{ field: 'text', rule: 'THREATS' }]);
    await db.query(
      "UPDATE content_moderation_cache SET expires_at = now() - interval '1 second' WHERE digest = $1",
      [digest]
    );
    expect(await a.find(digest)).toBeNull();
    await a.deleteExpiredBatch();
    expect(
      await db.query('SELECT digest FROM content_moderation_cache WHERE digest = $1', [digest])
    ).toEqual([]);
  });

  it('enforces a shared per-account limit under concurrency and resets expired windows', async () => {
    const store = new PostgresTextModerationStore(db);
    const actor = randomUUID();
    const results = await Promise.all(Array.from({ length: 25 }, () => store.reserveBudget(actor)));
    expect(results.filter(Boolean)).toHaveLength(20);
    expect(await store.reserveBudget(randomUUID())).toBeTypeOf('function');
    await results.find((refund) => refund !== null)?.();
    expect(await store.reserveBudget(actor)).toBeTypeOf('function');
    expect(await store.reserveBudget(actor)).toBeNull();
  });
});
