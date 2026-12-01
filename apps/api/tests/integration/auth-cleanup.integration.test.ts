import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDataSource, isDatabaseReachable, clearAllTables } from './helpers/test-db.js';
import { AuthCleanupStore } from '../../src/modules/auth/infrastructure/persistence/adapters/auth-cleanup.store.js';

const db = createTestDataSource();
const available = await isDatabaseReachable(createTestDataSource());
const userId = '11111111-1111-1111-1111-111111111111';
const tables = ['refresh_sessions', 'email_verification_tokens', 'password_reset_tokens'];
describe.skipIf(!available)('Expired auth token cleanup', () => {
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    await db.query('INSERT INTO users (id, email, name) VALUES ($1, $2, $3)', [
      userId,
      'cleanup@example.com',
      'Cleanup'
    ]);
    for (const table of tables) {
      for (const [hash, expiry] of [
        ['a', '-2 hours'],
        ['b', '-1 hour'],
        ['c', '1 hour']
      ]) {
        await db.query(
          `INSERT INTO ${table} (id, user_id, token_hash, expires_at)
          VALUES (gen_random_uuid(), $1, $2, now() + $3::interval)`,
          [userId, hash.repeat(64), expiry]
        );
      }
    }
  });

  it('deletes bounded batches, keeps live tokens and stops when all expired rows are gone', async () => {
    const store = new AuthCleanupStore(db);
    await expect(store.deleteExpiredBatch(1)).resolves.toBe(true);
    for (const table of tables) {
      const rows = await db.query(`SELECT token_hash FROM ${table} ORDER BY token_hash`);
      expect(rows.map((row: { token_hash: string }) => row.token_hash)).toEqual([
        'b'.repeat(64),
        'c'.repeat(64)
      ]);
    }
    await expect(store.deleteExpiredBatch(1)).resolves.toBe(true);
    await expect(store.deleteExpiredBatch(1)).resolves.toBe(false);
    for (const table of tables) {
      const rows = await db.query(`SELECT token_hash FROM ${table}`);
      expect(rows).toEqual([{ token_hash: 'c'.repeat(64) }]);
    }
  });

  it('allows concurrent cleanup workers to drain expired rows safely', async () => {
    const store = new AuthCleanupStore(db);
    await Promise.all([store.deleteExpiredBatch(1), store.deleteExpiredBatch(1)]);
    await expect(store.deleteExpiredBatch(1)).resolves.toBe(false);
  });
});
