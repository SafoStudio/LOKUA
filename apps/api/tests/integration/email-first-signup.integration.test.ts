import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { createUsersModule } from '../../src/modules/users/index.js';
import { createAuthModule } from '../../src/modules/auth/index.js';
import { createApp } from '../../src/app.js';
import {
  BcryptPasswordHasher,
  BrevoEmailService,
  JwtTokenService,
  PasswordCredentialEntity,
  PasswordCredentialRepositoryAdapter,
  PasskeyCredentialEntity,
  PasskeyCredentialRepositoryAdapter,
  PasskeyChallengeEntity,
  PasswordResetTokenEntity,
  EmailVerificationTokenEntity,
  GoogleCredentialEntity,
  RefreshSessionEntity,
  SimpleWebAuthnVerificationProvider
} from '../../src/modules/auth/infrastructure/index.js';
import { hashSignupVerification } from '../../src/modules/auth/application/use-cases/request-signup-email.use-case.js';
import { RequireEmailFirstSignup1795784659664 } from '../../src/db/migrations/1795784659664-RequireEmailFirstSignup.js';
import { AuthEmailStore } from '../../src/modules/auth/infrastructure/auth-email.store.js';
import { AuthEmailCipher } from '../../src/modules/auth/infrastructure/crypto/auth-email-cipher.js';
import { env } from '../../src/config/env.js';
import { createAccountEmails } from '../../src/modules/auth/infrastructure/providers/account-emails.js';

const db = createTestDataSource();
const email = 'owner@example.com';
const password = 'OwnerPassword123';
const credential = {
  credentialId: 'attacker-key',
  publicKey: Buffer.from('public-key'),
  counter: '0',
  transports: null,
  backedUp: false
};

describe('Email-first signup security', () => {
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
  });

  function setup() {
    const users = createUsersModule({ dataSource: db });
    const auth = createAuthModule({
      dataSource: db,
      users: users.authUsers,
      access: users.access,
      profiles: users.profiles
    });
    const api = request(createApp({ authRouter: auth.router, eventsRouter: express.Router() }));
    vi.spyOn(SimpleWebAuthnVerificationProvider.prototype, 'verifyRegistration').mockResolvedValue(
      credential
    );
    return { users, api };
  }

  async function proof(address = email, expiresAt = new Date(Date.now() + 60_000)) {
    const token = randomBytes(32).toString('base64url');
    const row = await db.getRepository(PasskeyChallengeEntity).save({
      challenge: hashSignupVerification(token),
      type: 'SIGNUP_EMAIL',
      email: address,
      expiresAt
    });
    return { token, row };
  }

  function register(api: ReturnType<typeof setup>['api'], token: string, address = email) {
    return api.post('/api/v1/auth/register').send({
      email: address,
      name: 'Owner',
      password,
      verificationToken: token,
      termsAccepted: true
    });
  }

  async function passkeyOptions(api: ReturnType<typeof setup>['api'], token: string) {
    return api
      .post('/api/v1/auth/passkey/signup/options')
      .send({ email, name: 'Owner', verificationToken: token })
      .expect(200);
  }

  function passkeySignup(api: ReturnType<typeof setup>['api'], token: string, challenge: string) {
    return api.post('/api/v1/auth/passkey/signup/verify').send({
      verificationToken: token,
      challenge,
      response: { id: credential.credentialId },
      termsAccepted: true
    });
  }

  async function expectAttackerPasskeyRejected(api: ReturnType<typeof setup>['api']) {
    const options = await api.post('/api/v1/auth/passkey/login/options').expect(200);
    await api
      .post('/api/v1/auth/passkey/login/verify')
      .send({
        challenge: options.body.options.challenge,
        response: { id: credential.credentialId }
      })
      .expect(401);
  }

  it('requests proof without creating a user or credentials, stores only a hash and limits TTL', async () => {
    const { api } = setup();
    const send = vi.spyOn(BrevoEmailService.prototype, 'sendNotificationEmail').mockResolvedValue();
    const next = '/events/festival-muzyki-2025#participation';
    const response = await api
      .post('/api/v1/auth/registration/email')
      .send({ email: '  OWNER@Example.com  ', next })
      .expect(202);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await db.query('SELECT id FROM users')).toEqual([]);
    expect(await db.getRepository(PasswordCredentialEntity).count()).toBe(0);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    const emails = createAccountEmails(new BrevoEmailService(), env.CLIENT_URL);
    await new AuthEmailStore(
      db,
      new AuthEmailCipher(env.JWT_REFRESH_SECRET),
      emails.sendSignup,
      vi.fn()
    ).processDelivery();
    const message = send.mock.calls[0][0];
    expect(message.to).toBe(email);
    const url = new URL(message.message.split(' ').at(-1)!);
    expect(url.searchParams.get('next')).toBe(next);
    const token = new URLSearchParams(url.hash.slice(1)).get('verificationToken')!;
    expect(token).toHaveLength(43);
    expect(response.text).not.toContain(token);
    const row = await db
      .getRepository(PasskeyChallengeEntity)
      .findOneByOrFail({ type: 'SIGNUP_EMAIL' });
    expect(row.challenge).toBe(hashSignupVerification(token));
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000);
    await register(api, token).expect(201);
  });

  it('returns the same accepted response for registered addresses and SMTP failures', async () => {
    const { api, users } = setup();
    await users.authUsers.create({ email, name: 'Existing', emailVerified: true });
    const send = vi
      .spyOn(BrevoEmailService.prototype, 'sendNotificationEmail')
      .mockRejectedValue(new Error('SMTP unavailable'));
    const existing = await api.post('/api/v1/auth/registration/email').send({ email }).expect(202);
    expect(send).not.toHaveBeenCalled();
    const unknown = await api
      .post('/api/v1/auth/registration/email')
      .send({ email: 'new@example.com' })
      .expect(202);
    expect(existing.body).toEqual(unknown.body);
    expect(unknown.headers['set-cookie']).toBeUndefined();
  });

  it('limits signup emails by normalized address', async () => {
    const { api } = setup();
    vi.spyOn(BrevoEmailService.prototype, 'sendNotificationEmail').mockResolvedValue();
    for (let attempt = 0; attempt < 3; attempt++) {
      await api
        .post('/api/v1/auth/registration/email')
        .send({ email: attempt % 2 ? email.toUpperCase() : email })
        .expect(202);
    }
    await api.post('/api/v1/auth/registration/email').send({ email }).expect(429);
  });

  it('rejects password and passkey signup without email proof', async () => {
    const { api } = setup();
    await api
      .post('/api/v1/auth/register')
      .send({ email, password, termsAccepted: true })
      .expect(400);
    await api.post('/api/v1/auth/passkey/signup/options').send({ email }).expect(400);
    await api
      .post('/api/v1/auth/passkey/signup/verify')
      .send({ challenge: 'old-challenge', response: { id: 'key' }, termsAccepted: true })
      .expect(400);
    expect(await db.query('SELECT id FROM users')).toEqual([]);
  });

  it('binds proof to email and preserves it after an attempt against another email', async () => {
    const { api } = setup();
    const { token } = await proof();
    await register(api, token, 'other@example.com').expect(400);
    expect(await db.query('SELECT id FROM users')).toEqual([]);
    const response = await register(api, token).expect(201);
    expect(response.body.user.emailVerified).toBe(true);
    await register(api, token, 'other@example.com').expect(400);
  });

  it('rejects expired and wrong-purpose proofs without creating credentials', async () => {
    const { api } = setup();
    const expired = await proof(email, new Date(Date.now() - 1));
    await register(api, expired.token).expect(400);
    const other = await proof();
    await db
      .getRepository(PasskeyChallengeEntity)
      .update(other.row.id, { type: 'ENROLLMENT_EMAIL' });
    await register(api, other.token).expect(400);
    await api
      .post('/api/v1/auth/passkey/signup/options')
      .send({ email, verificationToken: expired.token })
      .expect(400);
    expect(await db.query('SELECT id FROM users')).toEqual([]);
  });

  it('allows only one concurrent password signup using the same proof', async () => {
    const { api } = setup();
    const { token } = await proof();
    const results = await Promise.all([register(api, token), register(api, token)]);
    expect(results.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(results.filter(({ status }) => status === 400 || status === 409)).toHaveLength(1);
    expect(await db.query('SELECT id FROM users')).toHaveLength(1);
    expect(await db.getRepository(PasswordCredentialEntity).count()).toBe(1);
    expect(
      await db
        .getRepository(PasskeyChallengeEntity)
        .findOneBy({ challenge: hashSignupVerification(token) })
    ).toBeNull();
  });

  it('allows only one account when independent proofs for the same email race', async () => {
    const { api } = setup();
    const first = await proof();
    const second = await proof();
    const results = await Promise.all([register(api, first.token), register(api, second.token)]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await db.query('SELECT id FROM users')).toHaveLength(1);
    expect(await db.getRepository(PasswordCredentialEntity).count()).toBe(1);
  });

  it('allows only one concurrent completion of a passkey ceremony', async () => {
    const { api } = setup();
    const { token } = await proof();
    const options = await passkeyOptions(api, token);
    const complete = () => passkeySignup(api, token, options.body.options.challenge);
    const results = await Promise.all([complete(), complete()]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(1);
  });

  it('allows only one winner when password and passkey signup race with the same proof', async () => {
    const { api } = setup();
    const { token } = await proof();
    const options = await passkeyOptions(api, token);
    const results = await Promise.all([
      register(api, token),
      passkeySignup(api, token, options.body.options.challenge)
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(await db.query('SELECT id FROM users')).toHaveLength(1);
    expect(
      (await db.getRepository(PasswordCredentialEntity).count()) +
        (await db.getRepository(PasskeyCredentialEntity).count())
    ).toBe(1);
  });

  it('binds passkey challenges to the exact verification process even for the same email', async () => {
    const { api } = setup();
    const first = await proof();
    const second = await proof();
    const options = await passkeyOptions(api, first.token);
    await passkeySignup(api, second.token, options.body.options.challenge).expect(400);
    expect(await db.query('SELECT id FROM users')).toEqual([]);
    const created = await passkeySignup(api, first.token, options.body.options.challenge).expect(
      201
    );
    expect(created.body.user.emailVerified).toBe(true);
    await passkeySignup(api, first.token, options.body.options.challenge).expect(400);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(1);
  });

  it('rejects a passkey ceremony whose email proof expired after options were issued', async () => {
    const { api } = setup();
    const verification = await proof();
    const options = await passkeyOptions(api, verification.token);
    await db
      .getRepository(PasskeyChallengeEntity)
      .update(verification.row.id, { expiresAt: new Date(Date.now() - 1) });
    await passkeySignup(api, verification.token, options.body.options.challenge).expect(400);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(0);
  });

  it.each(['password', 'passkey'] as const)(
    'rolls back proof consumption and user creation if %s credential storage fails',
    async (method) => {
      const { api } = setup();
      const verification = await proof();
      const options = method === 'passkey' ? await passkeyOptions(api, verification.token) : null;
      const failure =
        method === 'password'
          ? vi.spyOn(PasswordCredentialRepositoryAdapter.prototype, 'create')
          : vi.spyOn(PasskeyCredentialRepositoryAdapter.prototype, 'create');
      failure.mockRejectedValueOnce(new Error('Simulated credential write failure'));
      const complete = () =>
        options
          ? passkeySignup(api, verification.token, options.body.options.challenge)
          : register(api, verification.token);
      await complete().expect(500);
      expect(await db.query('SELECT id FROM users')).toEqual([]);
      expect(
        await db.getRepository(PasskeyChallengeEntity).findOneBy({ id: verification.row.id })
      ).not.toBeNull();
      if (options)
        expect(
          await db
            .getRepository(PasskeyChallengeEntity)
            .findOneBy({ challenge: options.body.options.challenge })
        ).not.toBeNull();
      await complete().expect(201);
    }
  );

  it('reclaims a legacy unverified identity without inheriting attacker credentials or sessions', async () => {
    const { api, users } = setup();
    const legacy = await users.authUsers.create({ email, name: 'Attacker' });
    await db.getRepository(PasswordCredentialEntity).insert({
      userId: legacy.id,
      passwordHash: await new BcryptPasswordHasher().hash('AttackerPassword123')
    });
    await db.getRepository(PasskeyCredentialEntity).insert({ userId: legacy.id, ...credential });
    await db
      .getRepository(GoogleCredentialEntity)
      .insert({ userId: legacy.id, googleSub: 'attacker-sub' });
    const oldAccess = await new JwtTokenService().signAccessToken({ userId: legacy.id });
    const oldRefresh = await new JwtTokenService().signRefreshToken({
      userId: legacy.id,
      jti: '11111111-1111-1111-1111-111111111111'
    });
    await db.getRepository(RefreshSessionEntity).insert({
      id: '11111111-1111-1111-1111-111111111111',
      userId: legacy.id,
      tokenHash: createHash('sha256').update(oldRefresh).digest('hex'),
      expiresAt: new Date(Date.now() + 60_000)
    });
    await db.getRepository(EmailVerificationTokenEntity).insert({
      userId: legacy.id,
      tokenHash: createHash('sha256').update('legacy-verification').digest('hex'),
      expiresAt: new Date(Date.now() + 60_000)
    });
    await api.get('/api/v1/auth/verify-email').query({ token: 'legacy-verification' }).expect(410);
    await api
      .post('/api/v1/auth/login')
      .send({ email, password: 'AttackerPassword123' })
      .expect(403);
    await api
      .post('/api/v1/auth/passkey/registration/options')
      .set('Authorization', `Bearer ${oldAccess}`)
      .send({ proof: { method: 'password', password: 'AttackerPassword123' } })
      .expect(403);
    const verification = await proof();
    const recovered = await register(api, verification.token).expect(201);
    expect(recovered.body.user).toMatchObject({
      id: legacy.id,
      emailVerified: true,
      name: 'Owner'
    });
    await api.get('/api/v1/auth/me').set('Authorization', `Bearer ${oldAccess}`).expect(401);
    await api.post('/api/v1/auth/refresh').set('Cookie', `refreshToken=${oldRefresh}`).expect(401);
    await api
      .post('/api/v1/auth/login')
      .send({ email, password: 'AttackerPassword123' })
      .expect(401);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(0);
    expect(await db.getRepository(GoogleCredentialEntity).count()).toBe(0);
    expect(await db.getRepository(EmailVerificationTokenEntity).count()).toBe(0);
    await expectAttackerPasskeyRejected(api);
    const login = await api.post('/api/v1/auth/login').send({ email, password }).expect(200);
    expect(login.body.user.emailVerified).toBe(true);
  });

  it('recovers a legacy passkey-only identity using the email owner’s new passkey', async () => {
    const { api, users } = setup();
    const legacy = await users.authUsers.create({ email, name: 'Attacker' });
    await db.getRepository(PasskeyCredentialEntity).insert({ userId: legacy.id, ...credential });
    vi.mocked(SimpleWebAuthnVerificationProvider.prototype.verifyRegistration).mockResolvedValue({
      ...credential,
      credentialId: 'owner-key'
    });
    const { token } = await proof();
    const options = await passkeyOptions(api, token);
    const recovered = await passkeySignup(api, token, options.body.options.challenge).expect(201);
    expect(recovered.body.user).toMatchObject({ id: legacy.id, emailVerified: true });
    expect(
      await db
        .getRepository(PasskeyCredentialEntity)
        .findOneBy({ credentialId: credential.credentialId })
    ).toBeNull();
    expect(
      await db.getRepository(PasskeyCredentialEntity).findOneBy({ credentialId: 'owner-key' })
    ).not.toBeNull();
    await expectAttackerPasskeyRejected(api);
  });

  it('rolls back legacy credential removal and proof consumption when recovery fails', async () => {
    const { api, users } = setup();
    const legacy = await users.authUsers.create({ email, name: 'Attacker' });
    await db.getRepository(PasskeyCredentialEntity).insert({ userId: legacy.id, ...credential });
    const verification = await proof();
    vi.spyOn(PasswordCredentialRepositoryAdapter.prototype, 'create').mockRejectedValueOnce(
      new Error('Storage unavailable')
    );
    await register(api, verification.token).expect(500);
    expect((await users.authUsers.findById(legacy.id))?.emailVerified).toBe(false);
    expect(
      await db.getRepository(PasskeyCredentialEntity).findOneBy({ userId: legacy.id })
    ).not.toBeNull();
    expect(
      await db.getRepository(PasskeyChallengeEntity).findOneBy({ id: verification.row.id })
    ).not.toBeNull();
    await register(api, verification.token).expect(201);
    await expectAttackerPasskeyRejected(api);
  });

  it('quarantines legacy sessions and links in the rollout migration while preserving verified users', async () => {
    const { users } = setup();
    const legacy = await users.authUsers.create({ email, name: 'Legacy' });
    const verified = await users.authUsers.create({
      email: 'verified@example.com',
      name: 'Verified',
      emailVerified: true
    });
    await db.getRepository(RefreshSessionEntity).insert({
      userId: legacy.id,
      tokenHash: 'a'.repeat(64),
      id: randomUUID(),
      expiresAt: new Date(Date.now() + 60_000)
    });
    await db.getRepository(EmailVerificationTokenEntity).insert({
      userId: legacy.id,
      tokenHash: 'b'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000)
    });
    await db.getRepository(PasskeyChallengeEntity).insert({
      type: 'SIGNUP',
      challenge: 'pre-deployment-challenge',
      expiresAt: new Date(Date.now() + 60_000)
    });
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      // Reproduce the pre-migration schema inside a transaction that always rolls back.
      await runner.query('ALTER TABLE passkey_challenges DROP COLUMN signup_verification_id');
      await new RequireEmailFirstSignup1795784659664().up(runner);
      const accounts = await runner.manager.query<{ id: string; session_version: string | null }[]>(
        'SELECT id, session_version FROM users'
      );
      expect(accounts.find(({ id }) => id === legacy.id)?.session_version).toEqual(
        expect.any(String)
      );
      expect(accounts.find(({ id }) => id === verified.id)?.session_version).toBeNull();
      expect(
        await runner.query('SELECT id FROM refresh_sessions WHERE revoked_at IS NULL')
      ).toEqual([]);
      expect(await runner.query('SELECT id FROM email_verification_tokens')).toEqual([]);
      expect(await runner.query('SELECT id FROM passkey_challenges')).toEqual([]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it.each(['verified', 'blocked', 'admin'] as const)(
    'never replaces an existing %s account with email proof',
    async (kind) => {
      const { api, users } = setup();
      const existing = await users.authUsers.create({
        email,
        name: 'Protected',
        emailVerified: kind === 'verified',
        status: kind === 'blocked' ? 'BLOCKED_PERMANENT' : 'ACTIVE',
        role: kind === 'admin' ? 'ADMIN' : 'USER'
      });
      const { token } = await proof();
      await register(api, token).expect(409);
      expect((await users.authUsers.findById(existing.id))?.name).toBe('Protected');
    }
  );

  it('preserves password reset revocation of existing passkeys and rejects pending enrollment afterward', async () => {
    const { api, users } = setup();
    const user = await users.authUsers.create({ email, name: 'Owner', emailVerified: true });
    await db
      .getRepository(PasswordCredentialEntity)
      .insert({ userId: user.id, passwordHash: 'old-hash' });
    await db.getRepository(PasskeyCredentialEntity).insert({ userId: user.id, ...credential });
    await db.getRepository(PasswordResetTokenEntity).insert({
      userId: user.id,
      tokenHash: createHash('sha256').update('reset').digest('hex'),
      expiresAt: new Date(Date.now() + 60_000)
    });
    vi.spyOn(PasskeyCredentialRepositoryAdapter.prototype, 'deleteByUserId').mockRejectedValueOnce(
      new Error('Simulated revocation failure')
    );
    await api.post('/api/v1/auth/password-reset').send({ token: 'reset', password }).expect(500);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(1);
    expect(await db.getRepository(PasswordResetTokenEntity).count()).toBe(1);
    expect(
      await db.getRepository(PasswordCredentialEntity).findOneBy({ userId: user.id })
    ).toMatchObject({ passwordHash: 'old-hash' });
    expect((await users.authUsers.findById(user.id))?.sessionVersion).toBeUndefined();
    await api.post('/api/v1/auth/password-reset').send({ token: 'reset', password }).expect(200);
    expect(await db.getRepository(PasskeyCredentialEntity).count()).toBe(0);
    await expectAttackerPasskeyRejected(api);
    await expect(
      new PasskeyCredentialRepositoryAdapter(
        db.getRepository(PasskeyCredentialEntity)
      ).createForSession({ userId: user.id, ...credential }, null)
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});
