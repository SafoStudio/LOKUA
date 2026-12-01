import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { DataSource } from 'typeorm';
import { createTestDataSource, isDatabaseReachable, clearAllTables } from './helpers/test-db.js';
import {
  PasskeyChallengeEntity,
  PasskeyChallengeRepositoryAdapter
} from '../../src/modules/auth/infrastructure/index.js';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const dataSource: DataSource = createTestDataSource();
const dbAvailable = await isDatabaseReachable(createTestDataSource());

describe.skipIf(!dbAvailable)('PasskeyChallengeRepositoryAdapter', () => {
  let repository: PasskeyChallengeRepositoryAdapter;

  beforeAll(async () => {
    await dataSource.initialize();
    repository = new PasskeyChallengeRepositoryAdapter(
      dataSource.getRepository(PasskeyChallengeEntity)
    );
  });

  afterAll(async () => {
    if (dataSource.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await clearAllTables(dataSource);
    await dataSource.query(
      'INSERT INTO users (id, email, name, email_verified) VALUES ($1, $2, $3, true)',
      [USER_ID, 'user@example.com', 'User']
    );
  });

  it('deletes expired challenges in bounded batches and keeps live challenges', async () => {
    await repository.create({
      challenge: 'expired-challenge',
      type: 'SIGNUP',
      expiresAt: new Date(Date.now() - 1000)
    });
    await repository.create({
      challenge: 'live-challenge',
      type: 'SIGNUP',
      expiresAt: new Date(Date.now() + 60_000)
    });

    await expect(repository.deleteExpiredBatch(1)).resolves.toBe(true);
    const expired = await dataSource.query(
      'SELECT id FROM passkey_challenges WHERE challenge = $1',
      ['expired-challenge']
    );
    expect(expired).toHaveLength(0);
    await expect(repository.deleteExpiredBatch(1)).resolves.toBe(false);
    const rows = await dataSource.query('SELECT challenge FROM passkey_challenges');
    expect(rows).toEqual([{ challenge: 'live-challenge' }]);
  });
});
