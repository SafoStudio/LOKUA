import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDataSource, isDatabaseReachable, clearAllTables } from './helpers/test-db.js';
import { TypeOrmEmailChangeStore } from '../../src/modules/auth/infrastructure/persistence/adapters/email-change.store.js';
import { PasskeyCredentialRepositoryAdapter } from '../../src/modules/auth/infrastructure/persistence/adapters/passkey-credential.repository.adapter.js';
import { PasskeyCredentialEntity } from '../../src/modules/auth/infrastructure/persistence/entities/passkey-credential.entity.js';
import { TypeOrmAccountDeletionStore } from '../../src/modules/users/infrastructure/persistence/adapters/account-deletion.store.js';
import type { TransactionContext } from '../../src/common/index.js';
import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createUsersModule } from '../../src/modules/users/index.js';
import { createAuthModule } from '../../src/modules/auth/index.js';
import {
  JwtTokenService,
  BcryptPasswordHasher,
  PasswordCredentialEntity
} from '../../src/modules/auth/infrastructure/index.js';

const db = createTestDataSource();
const available = await isDatabaseReachable(createTestDataSource());
const userId = '11111111-1111-1111-1111-111111111111';
const version = '22222222-2222-2222-2222-222222222222';

describe.skipIf(!available)('Auth revocation guards', () => {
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
      'old@example.com',
      'User',
      version
    ]);
  });

  it('rejects email confirmation using the account snapshot from before revocation', async () => {
    const store = new TypeOrmEmailChangeStore(db);
    await store.save(userId, 'new@example.com', 'a'.repeat(64), new Date(Date.now() + 60_000));
    await expect(
      store.confirm(userId, 'old@example.com', 'new@example.com', 'a'.repeat(64), null)
    ).rejects.toMatchObject({ statusCode: 400 });
    const [user] = await db.query('SELECT email FROM users WHERE id = $1', [userId]);
    expect(user.email).toBe('old@example.com');
    await store.confirm(userId, 'old@example.com', 'new@example.com', 'a'.repeat(64), version);
  });

  it.each([
    [
      'blocking',
      "UPDATE users SET status = 'BLOCKED_PERMANENT', session_version = gen_random_uuid() WHERE id = $1",
      403
    ],
    [
      'session revocation',
      'UPDATE users SET session_version = gen_random_uuid() WHERE id = $1',
      401
    ]
  ] as const)(
    'rejects password change after %s between middleware and transaction',
    async (_reason, sql, status) => {
      const users = createUsersModule({ dataSource: db });
      await db.getRepository(PasswordCredentialEntity).insert({ userId, passwordHash: 'old-hash' });
      const auth = createAuthModule({
        dataSource: db,
        users: users.authUsers,
        access: users.access,
        profiles: users.profiles
      });
      const api = request(createApp({ authRouter: auth.router, eventsRouter: express.Router() }));
      const token = await new JwtTokenService().signAccessToken({
        userId,
        sessionVersion: version
      });
      const lookup = users.authUsers.findById.bind(users.authUsers);
      vi.spyOn(users.authUsers, 'findById').mockImplementationOnce(async (id) => {
        const snapshot = await lookup(id);
        await db.query(sql, [id]);
        return snapshot;
      });
      const compare = vi.spyOn(BcryptPasswordHasher.prototype, 'compare');
      const hash = vi.spyOn(BcryptPasswordHasher.prototype, 'hash');
      await api
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'Password123', newPassword: 'NewPassword123' })
        .expect(status);
      expect(compare).not.toHaveBeenCalled();
      expect(hash).not.toHaveBeenCalled();
      expect(
        await db.getRepository(PasswordCredentialEntity).findOneByOrFail({ userId })
      ).toMatchObject({ passwordHash: 'old-hash' });
    }
  );

  it('rejects deletion authorized under a revoked session', async () => {
    const store = new TypeOrmAccountDeletionStore();
    const deleted = await db.transaction((manager) =>
      store.request(userId, new Date(), manager as unknown as TransactionContext, null)
    );
    expect(deleted).toBe(false);
    const [user] = await db.query('SELECT status FROM users WHERE id = $1', [userId]);
    expect(user.status).toBe('ACTIVE');
  });

  it('limits public token verification attempts before running token processing', async () => {
    const users = createUsersModule({ dataSource: db });
    const auth = createAuthModule({
      dataSource: db,
      users: users.authUsers,
      access: users.access,
      profiles: users.profiles
    });
    const api = request(createApp({ authRouter: auth.router, eventsRouter: express.Router() }));
    for (let attempt = 0; attempt < 20; attempt++) {
      await api.get('/api/v1/auth/verify-email').query({ token: 'unknown' }).expect(410);
    }
    const limited = await api
      .get('/api/v1/auth/verify-email')
      .query({ token: 'unknown' })
      .expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not let a concurrent counter update overwrite the winning update', async () => {
    const repository = new PasskeyCredentialRepositoryAdapter(
      db.getRepository(PasskeyCredentialEntity)
    );
    await repository.create({
      userId,
      credentialId: 'key',
      publicKey: Buffer.from('key'),
      counter: '10',
      transports: null,
      backedUp: false
    });
    const results = await Promise.all([
      repository.updateCounter('key', '10', '12'),
      repository.updateCounter('key', '10', '11')
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const credential = await repository.findByCredentialId('key');
    await expect(repository.updateCounter('key', credential!.counter, '9')).resolves.toBe(false);
  });

  it('supports passkeys whose authenticator always returns a zero counter', async () => {
    const repository = new PasskeyCredentialRepositoryAdapter(
      db.getRepository(PasskeyCredentialEntity)
    );
    await repository.create({
      userId,
      credentialId: 'key',
      publicKey: Buffer.from('key'),
      counter: '0',
      transports: null,
      backedUp: true
    });
    await expect(repository.updateCounter('key', '0', '0')).resolves.toBe(true);
  });
});
