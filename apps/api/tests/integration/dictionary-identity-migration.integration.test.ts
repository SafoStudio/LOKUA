import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { QueryRunner } from 'typeorm';
import { HardenDictionaryIdentity1795784659675 } from '../../src/db/migrations/1795784659675-HardenDictionaryIdentity.js';
import { createTestDataSource } from './helpers/test-db.js';

describe('dictionary identity migration', () => {
  const dataSource = createTestDataSource();
  const migration = new HardenDictionaryIdentity1795784659675();

  beforeAll(async () => {
    await dataSource.initialize();
  });

  afterAll(async () => {
    if (dataSource.isInitialized) await dataSource.destroy();
  });

  async function withTemporaryTables(check: (runner: QueryRunner) => Promise<void>) {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      // Temporary tables shadow the real dictionaries only on this connection.
      for (const table of ['categories', 'interests']) {
        await runner.query(
          `CREATE TEMP TABLE ${table} (name text NOT NULL, feed_key text NOT NULL) ON COMMIT DROP`
        );
      }
      await check(runner);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  }

  for (const table of ['categories', 'interests']) {
    for (const duplicate of ['name', 'feed_key']) {
      it(`preserves existing ${table} when duplicate ${duplicate} values prevent migration`, async () => {
        await withTemporaryTables(async (runner) => {
          const values =
            duplicate === 'name'
              ? ['Games', 'old-games', ' games ', 'new-games']
              : ['Games', 'games', 'Renamed games', 'games'];
          await runner.query(
            `INSERT INTO ${table} (name, feed_key) VALUES ($1, $2), ($3, $4)`,
            values
          );
          await expect(migration.up(runner)).rejects.toThrow(`in ${table} before migrating`);
          const result = await runner.query(`SELECT name, feed_key FROM ${table}`, undefined, true);
          expect(result.records).toEqual([
            { name: values[0], feed_key: values[1] },
            { name: values[2], feed_key: values[3] }
          ]);
        });
      });
    }
  }

  it('can revert and reapply its indexes without changing dictionary data', async () => {
    await withTemporaryTables(async (runner) => {
      for (const table of ['categories', 'interests']) {
        await runner.query(`INSERT INTO ${table} (name, feed_key) VALUES ('Games', 'games')`);
      }
      await migration.up(runner);
      await migration.down(runner);
      await migration.up(runner);
      for (const table of ['categories', 'interests']) {
        const result = await runner.query(`SELECT name, feed_key FROM ${table}`, undefined, true);
        expect(result.records).toEqual([{ name: 'Games', feed_key: 'games' }]);
      }
    });
  });
});
