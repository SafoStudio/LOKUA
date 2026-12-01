import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { DataSource } from 'typeorm';
import { createTestDataSource, isDatabaseReachable, clearAllTables } from './helpers/test-db.js';
import {
  PasswordResetTokenEntity,
  PasswordResetTokenRepositoryAdapter
} from '../../src/modules/auth/infrastructure/index.js';

const USER_1 = '11111111-1111-1111-1111-111111111111';

const dataSource: DataSource = createTestDataSource();
const dbAvailable = await isDatabaseReachable(createTestDataSource());

describe.skipIf(!dbAvailable)('PasswordResetTokenRepositoryAdapter', () => {
  let repository: PasswordResetTokenRepositoryAdapter;

  beforeAll(async () => {
    await dataSource.initialize();
    repository = new PasswordResetTokenRepositoryAdapter(
      dataSource.getRepository(PasswordResetTokenEntity)
    );
  });

  afterAll(async () => {
    if (dataSource.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await clearAllTables(dataSource);
    await dataSource.query(
      `INSERT INTO "users" ("id", "email", "name", "email_verified") VALUES ($1, $2, $3, $4)`,
      [USER_1, 'user@example.com', 'User', true]
    );
  });

  it('creates token and consumes it once', async () => {
    const hash = 'a'.repeat(64);
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 60_000)
    });

    const consumed = await repository.consumeByHash(hash);
    expect(consumed).not.toBeNull();
    expect(consumed!.userId).toBe(USER_1);

    const second = await repository.consumeByHash(hash);
    expect(second).toBeNull();
  });

  it('invalidates every other reset link when one link is consumed', async () => {
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: '1'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000)
    });
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: '2'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000)
    });

    expect(await repository.consumeByHash('2'.repeat(64))).not.toBeNull();
    expect(await repository.consumeByHash('1'.repeat(64))).toBeNull();
  });

  it('does not issue a reset link for a stale email or inactive account', async () => {
    await expect(
      repository.create({
        userId: USER_1,
        email: 'old@example.com',
        tokenHash: '3'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000)
      })
    ).resolves.toBe(false);
    await dataSource.query(`UPDATE users SET status = 'PENDING_DELETION' WHERE id = $1`, [USER_1]);
    await expect(
      repository.create({
        userId: USER_1,
        email: 'user@example.com',
        tokenHash: '4'.repeat(64),
        expiresAt: new Date(Date.now() + 60_000)
      })
    ).resolves.toBe(false);
  });

  it('returns null for expired token and leaves the row', async () => {
    const hash = 'b'.repeat(64);
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: hash,
      expiresAt: new Date(Date.now() - 1000)
    });

    const consumed = await repository.consumeByHash(hash);
    expect(consumed).toBeNull();

    const rows = await dataSource.query(`SELECT COUNT(*)::int AS c FROM "password_reset_tokens"`);
    expect(rows[0].c).toBe(1);
  });

  it('returns null for unknown hash', async () => {
    const consumed = await repository.consumeByHash('c'.repeat(64));
    expect(consumed).toBeNull();
  });

  it('allows only one concurrent consumption of the same reset link', async () => {
    const hash = '9'.repeat(64);
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 60_000)
    });
    const results = await Promise.all([
      repository.consumeByHash(hash),
      repository.consumeByHash(hash)
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('keeps only the latest token for an account', async () => {
    const hash = 'd'.repeat(64);
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 60_000)
    });

    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: hash,
      expiresAt: new Date(Date.now() + 60_000)
    });
    const rows = await dataSource.query(`SELECT token_hash FROM password_reset_tokens`);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(hash);
  });

  it('cascades on user delete', async () => {
    await repository.create({
      userId: USER_1,
      email: 'user@example.com',
      tokenHash: 'e'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000)
    });

    await dataSource.query(`DELETE FROM "users" WHERE id = $1`, [USER_1]);

    const rows = await dataSource.query(`SELECT COUNT(*)::int AS c FROM "password_reset_tokens"`);
    expect(rows[0].c).toBe(0);
  });
});
