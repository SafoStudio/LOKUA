import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { AuthEmailStore } from '../../src/modules/auth/infrastructure/auth-email.store.js';
import { AuthEmailCipher } from '../../src/modules/auth/infrastructure/crypto/auth-email-cipher.js';
import { UserEntity } from '../../src/modules/users/infrastructure/persistence/entities/user.entity.js';
import { createUsersModule } from '../../src/modules/users/index.js';
import { createAuthModule } from '../../src/modules/auth/index.js';
import { BrevoEmailService } from '../../src/modules/auth/infrastructure/providers/brevo-email.service.js';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';

describe('durable auth email delivery', () => {
  const db = createTestDataSource();
  const cipher = new AuthEmailCipher('integration-only-encryption-root'.repeat(2));
  const sendSignup = vi.fn<(to: string, token: string) => Promise<void>>();
  const sendReset = vi.fn<(data: { to: string; name: string; token: string }) => Promise<void>>();
  const queue = () => new AuthEmailStore(db, cipher, sendSignup, sendReset);
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    sendSignup.mockReset().mockResolvedValue();
    sendReset.mockReset().mockResolvedValue();
  });

  async function enqueue(kind: 'SIGNUP' | 'PASSWORD_RESET') {
    const token = randomUUID();
    const email = `${randomUUID()}@example.com`;
    const data = {
      token,
      email,
      expiresAt: new Date(Date.now() + 600_000)
    };
    if (kind === 'SIGNUP') await queue().signup(data);
    else {
      const user = await db
        .getRepository(UserEntity)
        .save({ email, name: 'Owner', emailVerified: true });
      await db.query('INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)', [
        user.id,
        'fixture-hash'
      ]);
      await queue().passwordReset({
        ...data,
        context: { ip: null, userAgent: null }
      });
    }
    return { token, email };
  }

  it.each(['SIGNUP', 'PASSWORD_RESET'] as const)(
    'retries %s after SMTP failure and removes encrypted payload on completion',
    async (kind) => {
      const data = await enqueue(kind);
      const sender = kind === 'SIGNUP' ? sendSignup : sendReset;
      sender.mockRejectedValueOnce(new Error('SMTP temporarily unavailable'));
      expect(await queue().processDelivery()).toBe(true);
      const [job] = await db.query('SELECT * FROM auth_email_deliveries');
      expect(job.attempts).toBe(1);
      expect(job.due_at.getTime()).toBeGreaterThan(Date.now() + 50_000);
      expect(job.failed_at).toBeNull();
      expect(JSON.stringify(job)).not.toContain(data.token);
      expect(JSON.stringify(job)).not.toContain(data.email);
      expect(await queue().processDelivery()).toBe(false);
      await db.query("UPDATE auth_email_deliveries SET due_at = now() - interval '1 second'");
      await queue().processDelivery();
      expect(sender).toHaveBeenCalledTimes(2);
      const [done] = await db.query('SELECT * FROM auth_email_deliveries');
      expect(done).toMatchObject({
        payload: null,
        due_at: null,
        attempts: 2,
        completed_at: expect.any(Date)
      });
    }
  );

  it.each(['SIGNUP', 'PASSWORD_RESET'] as const)(
    'never sends an expired or revoked %s proof',
    async (kind) => {
      await enqueue(kind);
      await db.query("UPDATE auth_email_deliveries SET expires_at = now() - interval '1 second'");
      await queue().processDelivery();
      expect(sendSignup).not.toHaveBeenCalled();
      expect(sendReset).not.toHaveBeenCalled();
      await enqueue(kind);
      const sender = kind === 'SIGNUP' ? sendSignup : sendReset;
      sender.mockRejectedValueOnce(new Error('temporary failure'));
      await queue().processDelivery();
      sendSignup.mockClear();
      sendReset.mockClear();
      await db.query(
        `DELETE FROM ${kind === 'SIGNUP' ? 'passkey_challenges' : 'password_reset_tokens'}`
      );
      await queue().processDelivery();
      expect(sendSignup).not.toHaveBeenCalled();
      expect(sendReset).not.toHaveBeenCalled();
      expect(
        await db.query('SELECT id FROM auth_email_deliveries WHERE payload IS NOT NULL')
      ).toEqual([]);
    }
  );

  it.each(['SIGNUP', 'PASSWORD_RESET'] as const)(
    'rolls back %s proof if enqueue fails',
    async (kind) => {
      const encrypt = vi.spyOn(cipher, 'encrypt').mockImplementationOnce(() => {
        throw new Error('encryption failure');
      });
      try {
        await expect(enqueue(kind)).rejects.toThrow('encryption failure');
      } finally {
        encrypt.mockRestore();
      }
      expect(await db.query('SELECT id FROM passkey_challenges')).toEqual([]);
      expect(await db.query('SELECT id FROM password_reset_tokens')).toEqual([]);
      expect(await db.query('SELECT id FROM auth_email_deliveries')).toEqual([]);
    }
  );

  it('supersedes reset proofs and sends only the latest link', async () => {
    const first = await enqueue('PASSWORD_RESET');
    const user = await db.getRepository(UserEntity).findOneByOrFail({ email: first.email });
    const token = randomUUID();
    await queue().passwordReset({
      context: { ip: null, userAgent: null },
      email: first.email,
      token,
      expiresAt: new Date(Date.now() + 60_000)
    });
    expect(await Promise.all([queue().processDelivery(), queue().processDelivery()])).toEqual([
      true,
      true
    ]);
    expect(sendReset).toHaveBeenCalledExactlyOnceWith({ to: first.email, name: user.name, token });
  });

  it('preserves the existing validity of repeated signup ownership proofs', async () => {
    const first = await enqueue('SIGNUP');
    const token = randomUUID();
    await queue().signup({
      email: first.email,
      token,
      expiresAt: new Date(Date.now() + 60_000)
    });
    await queue().processDelivery();
    await queue().processDelivery();
    expect(
      await db.query("SELECT id FROM passkey_challenges WHERE type = 'SIGNUP_EMAIL'")
    ).toHaveLength(2);
    expect(sendSignup).toHaveBeenCalledWith(first.email, first.token);
    expect(sendSignup).toHaveBeenCalledWith(first.email, token);
  });

  it('terminates after eight failed attempts and erases ciphertext', async () => {
    await enqueue('SIGNUP');
    sendSignup.mockRejectedValue(new Error('SMTP down'));
    for (let i = 0; i < 8; i++) {
      await db.query(
        "UPDATE auth_email_deliveries SET due_at = now() - interval '1 second' WHERE failed_at IS NULL"
      );
      await queue().processDelivery();
    }
    const [row] = await db.query('SELECT * FROM auth_email_deliveries');
    expect(row).toMatchObject({
      attempts: 8,
      due_at: null,
      payload: null,
      failed_at: expect.any(Date)
    });
    expect(await queue().processDelivery()).toBe(false);
  });

  it('returns HTTP responses without invoking or waiting for SMTP for signup and password reset', async () => {
    const users = createUsersModule({ dataSource: db });
    const auth = createAuthModule({
      dataSource: db,
      users: users.authUsers,
      profiles: users.profiles,
      access: users.access
    });
    const user = await users.authUsers.create({
      email: 'http@example.com',
      name: 'HTTP',
      emailVerified: true
    });
    await db.query('INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)', [
      user.id,
      'fixture'
    ]);
    const send = vi
      .spyOn(BrevoEmailService.prototype, 'sendNotificationEmail')
      .mockImplementation(() => new Promise(() => {}));
    const reset = vi
      .spyOn(BrevoEmailService.prototype, 'sendPasswordResetEmail')
      .mockImplementation(() => new Promise(() => {}));
    try {
      const api = request(createApp({ authRouter: auth.router, eventsRouter: express.Router() }));
      await api
        .post('/api/v1/auth/registration/email')
        .send({ email: 'signup@example.com' })
        .expect(202);
      await api.post('/api/v1/auth/password-reset/request').send({ email: user.email }).expect(200);
      expect(send).not.toHaveBeenCalled();
      expect(reset).not.toHaveBeenCalled();
      expect(await db.query('SELECT id FROM auth_email_deliveries')).toHaveLength(2);
    } finally {
      send.mockRestore();
      reset.mockRestore();
    }
  });

  it('authenticates ciphertext against the job identity', () => {
    const payload = { to: 'private@example.com', name: 'Owner', token: 'private-token' };
    const encrypted = cipher.encrypt(payload, 'job-1');
    expect(cipher.decrypt(encrypted, 'job-1')).toEqual(payload);
    expect(() => cipher.decrypt(encrypted, 'job-2')).toThrow();
  });

  it('reclaims an auth delivery lease and fences completion from the earlier SMTP attempt', async () => {
    await enqueue('SIGNUP');
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    sendSignup.mockImplementationOnce(async () => {
      entered();
      await gate;
    });
    const first = queue().processDelivery();
    await started;
    try {
      await db.query("UPDATE auth_email_deliveries SET due_at = now() - interval '1 second'");
      sendSignup.mockRejectedValueOnce(new Error('temporary SMTP failure'));
      expect(await queue().processDelivery()).toBe(true);
      const [second] = await db.query('SELECT * FROM auth_email_deliveries');
      expect(second.attempts).toBe(2);
      expect(second.payload).not.toBeNull();
      release();
      await first;
      expect(await db.query('SELECT * FROM auth_email_deliveries')).toEqual([second]);
    } finally {
      release();
      await first;
    }
  });

  it('rolls back proof creation when preparation fails and retries the same durable request', async () => {
    await enqueue('SIGNUP');
    const encrypt = vi.spyOn(cipher, 'encrypt').mockImplementationOnce(() => {
      throw new Error('preparation failed');
    });
    try {
      await queue().processDelivery();
    } finally {
      encrypt.mockRestore();
    }
    expect(await db.query('SELECT id FROM passkey_challenges')).toEqual([]);
    const [failed] = await db.query(
      'SELECT prepared_at, payload, attempts FROM auth_email_deliveries'
    );
    expect(failed).toMatchObject({ prepared_at: null, payload: expect.any(String), attempts: 1 });
    expect(sendSignup).not.toHaveBeenCalled();
    await db.query("UPDATE auth_email_deliveries SET due_at = now() - interval '1 second'");
    await queue().processDelivery();
    expect(sendSignup).toHaveBeenCalledOnce();
    expect(await db.query('SELECT id FROM passkey_challenges')).toHaveLength(1);
  });

  it.each(['session_version', 'email', 'status'] as const)(
    'does not create a reset proof for a request queued before an account %s change',
    async (column) => {
      const first = await enqueue('PASSWORD_RESET');
      const user = await db.getRepository(UserEntity).findOneByOrFail({ email: first.email });
      if (column === 'session_version') {
        await db.query('UPDATE users SET session_version = gen_random_uuid() WHERE id = $1', [
          user.id
        ]);
      } else if (column === 'email') {
        await db.query("UPDATE users SET email = 'temporary@example.com' WHERE id = $1", [user.id]);
        await db.query('UPDATE users SET email = $2 WHERE id = $1', [user.id, first.email]);
      } else {
        await db.query("UPDATE users SET status = 'BLOCKED_PERMANENT' WHERE id = $1", [user.id]);
        await db.query("UPDATE users SET status = 'ACTIVE' WHERE id = $1", [user.id]);
      }
      await queue().processDelivery();
      expect(sendReset).not.toHaveBeenCalled();
      expect(await db.query('SELECT id FROM password_reset_tokens')).toEqual([]);
      await queue().passwordReset({
        email: first.email,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
        context: { ip: null, userAgent: null }
      });
      await queue().processDelivery();
      expect(sendReset).toHaveBeenCalledOnce();
    }
  );

  it('accepts every account state without waiting for account locks or invoking SMTP', async () => {
    const users = createUsersModule({ dataSource: db });
    const auth = createAuthModule({
      dataSource: db,
      users: users.authUsers,
      profiles: users.profiles,
      access: users.access
    });
    const accounts = await db.getRepository(UserEntity).save([
      { email: 'password@example.com', name: 'Password', emailVerified: true },
      { email: 'oauth@example.com', name: 'OAuth', emailVerified: true },
      {
        email: 'blocked@example.com',
        name: 'Blocked',
        emailVerified: true,
        status: 'BLOCKED_PERMANENT' as const
      },
      { email: 'deleted@example.com', name: 'Deleted', status: 'DELETED' as const }
    ]);
    await db.query('INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, $2)', [
      accounts[0].id,
      'fixture'
    ]);
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query('SELECT id FROM users WHERE id = ANY($1::uuid[]) FOR UPDATE', [
      accounts.map(({ id }) => id)
    ]);
    const api = request(createApp({ authRouter: auth.router, eventsRouter: express.Router() }));
    try {
      for (const address of [...accounts.map(({ email }) => email), 'unknown@example.com']) {
        await api
          .post('/api/v1/auth/password-reset/request')
          .send({ email: address })
          .timeout({ deadline: 2000 })
          .expect(200);
        await api
          .post('/api/v1/auth/registration/email')
          .send({ email: address })
          .timeout({ deadline: 2000 })
          .expect(202);
      }
      expect(
        await db.query('SELECT id FROM auth_email_deliveries WHERE prepared_at IS NULL')
      ).toHaveLength(10);
      expect(await db.query('SELECT id FROM password_reset_tokens')).toEqual([]);
      expect(await db.query('SELECT id FROM passkey_challenges')).toEqual([]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    const worker = new AuthEmailStore(
      db,
      new AuthEmailCipher(env.JWT_REFRESH_SECRET),
      sendSignup,
      sendReset
    );
    for (let i = 0; i < 10; i++) await worker.processDelivery();
    expect(sendSignup).toHaveBeenCalledOnce();
    expect(sendSignup.mock.calls[0][0]).toBe('unknown@example.com');
    expect(sendReset).toHaveBeenCalledOnce();
    expect(sendReset.mock.calls[0][0].to).toBe(accounts[0].email);
    expect(
      await db.query('SELECT id FROM auth_email_deliveries WHERE payload IS NOT NULL')
    ).toEqual([]);
  });
});
