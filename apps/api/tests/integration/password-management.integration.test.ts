import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TypeOrmUnitOfWork } from '../../src/common/index.js';
import { PasswordManagementService } from '../../src/modules/auth/application/services/password-management.service.js';
import { TypeOrmPasswordManagementStore } from '../../src/modules/auth/infrastructure/persistence/adapters/password-management.store.js';
import { SecurityEventRepositoryAdapter } from '../../src/modules/auth/infrastructure/persistence/adapters/security-event.repository.adapter.js';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { createUsersModule } from '../../src/modules/users/index.js';

const userId = '11111111-1111-1111-1111-111111111111';
const version = '22222222-2222-2222-2222-222222222222';
const rawToken = 'reset-token';
const db = createTestDataSource();
const context = { ip: null, userAgent: null };
const hasher = {
  hash: vi.fn().mockResolvedValue('new-hash'),
  compare: vi.fn().mockResolvedValue(true)
};
const service = new PasswordManagementService(
  new TypeOrmUnitOfWork(db),
  new TypeOrmPasswordManagementStore(),
  hasher,
  createUsersModule({ dataSource: db }).authUsers
);

describe('Password management transactions', () => {
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    await db.query('INSERT INTO users (id, email, name, session_version) VALUES ($1, $2, $3, $4)', [
      userId,
      'password@example.com',
      'User',
      version
    ]);
    await db.query('INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)', [
      userId,
      'old-hash'
    ]);
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`,
      [userId, createHash('sha256').update(rawToken).digest('hex')]
    );
    await db.query(
      `INSERT INTO refresh_sessions (id, user_id, token_hash, expires_at)
       VALUES (gen_random_uuid(), $1, $2, now() + interval '1 hour')`,
      [userId, 'session-hash']
    );
    await db.query(
      `INSERT INTO passkey_credentials (user_id, credential_id, public_key, counter)
       VALUES ($1, $2, $3, $4)`,
      [userId, 'credential', Buffer.from('key'), '0']
    );
  });

  it.each([version, null])(
    'changes the password with session version %s',
    async (sessionVersion) => {
      await db.query('UPDATE users SET session_version = $2 WHERE id = $1', [
        userId,
        sessionVersion
      ]);
      await service.changePassword(
        {
          userId,
          sessionVersion,
          currentPassword: 'OldPassword123',
          newPassword: 'NewPassword123'
        },
        context
      );
      const [credential] = await db.query(
        'SELECT password_hash FROM password_credentials WHERE user_id = $1',
        [userId]
      );
      expect(credential.password_hash).toBe('new-hash');
      const [session] = await db.query(
        'SELECT revoked_at FROM refresh_sessions WHERE user_id = $1',
        [userId]
      );
      expect(session.revoked_at).not.toBeNull();
    }
  );

  it('holds a FOR UPDATE lock through password mutation and releases it after commit', async () => {
    let reachedCompare!: () => void;
    let releaseCompare!: () => void;
    const reached = new Promise<void>((resolve) => {
      reachedCompare = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseCompare = resolve;
    });
    hasher.compare.mockImplementationOnce(async () => {
      reachedCompare();
      await release;
      return true;
    });
    const contender = db.createQueryRunner();
    await contender.connect();
    const change = service.changePassword(
      {
        userId,
        sessionVersion: version,
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123'
      },
      context
    );
    try {
      // Propagate an early operation failure instead of waiting for a signal that cannot arrive.
      await Promise.race([
        reached,
        change.then(() => {
          throw new Error('Password comparison was skipped');
        })
      ]);
      await contender.startTransaction();
      // KEY SHARE conflicts with FOR UPDATE, but would succeed under FOR NO KEY UPDATE.
      await expect(
        contender.query('SELECT id FROM users WHERE id = $1 FOR KEY SHARE NOWAIT', [userId])
      ).rejects.toMatchObject({ driverError: { code: '55P03' } });
      await contender.rollbackTransaction();
      releaseCompare();
      await change;
      await contender.startTransaction();
      await expect(
        contender.query('SELECT id FROM users WHERE id = $1 FOR KEY SHARE NOWAIT', [userId])
      ).resolves.toEqual([{ id: userId }]);
    } finally {
      releaseCompare();
      if (contender.isTransactionActive) await contender.rollbackTransaction();
      await contender.release();
      await change;
    }
  });

  it.each(['change', 'reset'] as const)(
    'rolls back every mutation when the %s security event fails',
    async (operation) => {
      // Reject the actual repository save, exercising the required audit adapter mode.
      const record = SecurityEventRepositoryAdapter.prototype.record;
      vi.spyOn(SecurityEventRepositoryAdapter.prototype, 'record').mockImplementation(function (
        this: SecurityEventRepositoryAdapter,
        data
      ) {
        return record.call(this, { ...data, ip: 'x'.repeat(46) });
      });
      // Exceeding the IP column length must propagate from PostgreSQL and abort the transaction.
      const execute = () =>
        operation === 'change'
          ? service.changePassword(
              {
                userId,
                sessionVersion: version,
                currentPassword: 'OldPassword123',
                newPassword: 'NewPassword123'
              },
              context
            )
          : service.resetPassword({ token: rawToken, password: 'NewPassword123' }, context);
      await expect(execute()).rejects.toMatchObject({ driverError: { code: '22001' } });
      const [account] = await db.query('SELECT session_version FROM users WHERE id = $1', [userId]);
      expect(account.session_version).toBe(version);
      const [credential] = await db.query(
        'SELECT password_hash FROM password_credentials WHERE user_id = $1',
        [userId]
      );
      expect(credential.password_hash).toBe('old-hash');
      const [session] = await db.query(
        'SELECT revoked_at FROM refresh_sessions WHERE user_id = $1',
        [userId]
      );
      expect(session.revoked_at).toBeNull();
      const [tokens] = await db.query(
        'SELECT count(*)::int AS count FROM password_reset_tokens WHERE user_id = $1',
        [userId]
      );
      expect(tokens.count).toBe(1);
      const [passkeys] = await db.query(
        'SELECT count(*)::int AS count FROM passkey_credentials WHERE user_id = $1',
        [userId]
      );
      expect(passkeys.count).toBe(1);
    }
  );
});
