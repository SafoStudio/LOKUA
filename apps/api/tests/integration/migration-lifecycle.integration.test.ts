import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDataSource } from './helpers/test-db.js';
import { AuthEmailCipher } from '../../src/modules/auth/infrastructure/crypto/auth-email-cipher.js';
import { AuthEmailStore } from '../../src/modules/auth/infrastructure/auth-email.store.js';
import { hashSignupVerification } from '../../src/modules/auth/application/use-cases/request-signup-email.use-case.js';

describe('migrations on disposable local databases', () => {
  const admin = createTestDataSource(); // Validates loopback + dedicated lokua_test before CREATE DATABASE.
  beforeAll(async () => {
    await admin.initialize();
  });
  afterAll(async () => {
    await admin.destroy();
  });

  it.each(['fresh', 'upgrade'] as const)(
    'applies %s migrations and safely repeats them',
    async (mode) => {
      const name = `lokua_migration_test_${mode}_${randomUUID().replaceAll('-', '')}`;
      if (!/^lokua_migration_test_(fresh|upgrade)_[a-f0-9]{32}$/.test(name))
        throw new Error('Unsafe fixture database name');
      const options = admin.options;
      if (options.type !== 'postgres' || !options.url)
        throw new Error('Expected dedicated PostgreSQL fixture');
      const target = new URL(options.url);
      target.pathname = `/${name}`;
      // CREATE must succeed first; an existing database is never reused or dropped.
      await admin.query(`CREATE DATABASE "${name}"`);
      const all = options.migrations;
      if (!Array.isArray(all)) throw new Error('Expected explicit migration classes');
      const boundary = all.findIndex(
        (migration) => typeof migration === 'function' && migration.name.endsWith('1795784659660')
      );
      if (boundary < 1) throw new Error('Missing pre-remediation migration boundary');
      const remediationCount = all.length - boundary;
      const db = new DataSource({
        ...options,
        url: target.toString(),
        migrations: mode === 'fresh' ? all : all.slice(0, boundary)
      });
      try {
        await db.initialize();
        await db.runMigrations();
        const legacyId = randomUUID();
        if (mode === 'upgrade') {
          await db.query(
            `INSERT INTO users (id, email, name, email_verified) VALUES ($1, 'legacy@example.com', 'Legacy', false)`,
            [legacyId]
          );
          await db.query(
            `INSERT INTO password_credentials (user_id, password_hash) VALUES ($1, 'legacy-password-hash')`,
            [legacyId]
          );
          await db.query(
            `INSERT INTO passkey_challenges (challenge, type, user_id, expires_at) VALUES ('legacy-ceremony', 'REGISTRATION', $1, now() + interval '1 hour')`,
            [legacyId]
          );
          await db.query(
            `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1, 'legacy-verification-hash', now() + interval '1 hour')`,
            [legacyId]
          );
          await db.destroy();
          db.setOptions({ migrations: all });
          await db.initialize();
          expect(await db.runMigrations()).toHaveLength(remediationCount);
          expect(
            await db.query('SELECT name, email_verified FROM users WHERE id = $1', [legacyId])
          ).toEqual([{ name: 'Legacy', email_verified: false }]);
          expect(
            await db.query('SELECT password_hash FROM password_credentials WHERE user_id = $1', [
              legacyId
            ])
          ).toEqual([{ password_hash: 'legacy-password-hash' }]);
          expect(
            await db.query('SELECT id FROM passkey_challenges WHERE user_id = $1', [legacyId])
          ).toEqual([]);
          expect(
            await db.query('SELECT id FROM email_verification_tokens WHERE user_id = $1', [
              legacyId
            ])
          ).toEqual([]);
        }
        expect(await db.runMigrations()).toEqual([]);
        expect(await db.query("SELECT to_regclass('auth_email_deliveries') AS name")).toEqual([
          { name: 'auth_email_deliveries' }
        ]);
        expect(await db.query("SELECT to_regclass('image_lifecycle') AS name")).toEqual([
          { name: 'image_lifecycle' }
        ]);
        expect(await db.query("SELECT to_regclass('content_moderation_cache') AS name")).toEqual([
          { name: 'content_moderation_cache' }
        ]);
        // Upgrade the outbox with an already encrypted, unsent delivery from the old worker.
        const eligibilityIndex = all.findIndex(
          (migration) => typeof migration === 'function' && migration.name.endsWith('1795784659668')
        );
        if (eligibilityIndex < 0) throw new Error('Missing email eligibility migration');
        const outboxUpgradeCount = all.length - eligibilityIndex;
        for (let i = 0; i < outboxUpgradeCount; i++) await db.undoLastMigration();
        const id = randomUUID();
        const proofId = randomUUID();
        const token = randomUUID();
        const cipher = new AuthEmailCipher('migration-fixture-root'.repeat(3));
        const payload = cipher.encrypt(
          { to: 'queued@example.com', name: '', token },
          `${id}:SIGNUP:${proofId}`
        );
        await db.query(
          `INSERT INTO passkey_challenges (id, challenge, type, email, expires_at) VALUES ($1, $2, 'SIGNUP_EMAIL', 'queued@example.com', now() + interval '15 minutes')`,
          [proofId, hashSignupVerification(token)]
        );
        await db.query(
          `INSERT INTO auth_email_deliveries (id, kind, proof_id, payload, expires_at) VALUES ($1, 'SIGNUP', $2, $3, now() + interval '15 minutes')`,
          [id, proofId, payload]
        );
        expect(await db.runMigrations()).toHaveLength(outboxUpgradeCount);
        const [migrated] = await db.query(
          'SELECT payload, prepared_at FROM auth_email_deliveries WHERE id = $1',
          [id]
        );
        expect(migrated.payload).toBe(payload);
        expect(migrated.prepared_at).toBeInstanceOf(Date);
        const sent: string[] = [];
        await new AuthEmailStore(
          db,
          cipher,
          async (_to, value) => {
            sent.push(value);
          },
          async () => {}
        ).processDelivery();
        expect(sent).toEqual([token]);
        // Revert and reapply only this remediation's migrations in the disposable DB.
        for (let i = 0; i < remediationCount; i++) await db.undoLastMigration();
        expect(await db.runMigrations()).toHaveLength(remediationCount);
      } finally {
        if (db.isInitialized) await db.destroy();
        await admin.query(`DROP DATABASE "${name}"`);
      }
    },
    30_000
  );
});
