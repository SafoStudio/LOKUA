import { createHash, randomUUID } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import type { AuthEmailOutbox } from '../application/ports/auth-email-outbox.js';
import type { AuthEmailCipher } from './crypto/auth-email-cipher.js';
import type { AuthEmailPayload } from './crypto/auth-email-cipher.js';
import { PasswordResetTokenRepositoryAdapter } from './persistence/adapters/password-reset-token.repository.adapter.js';
import { PasswordResetTokenEntity } from './persistence/entities/password-reset-token.entity.js';
import { hashSignupVerification } from '../application/use-cases/request-signup-email.use-case.js';
import { SecurityEventRepositoryAdapter } from './persistence/adapters/security-event.repository.adapter.js';
import { SecurityEventEntity } from './persistence/entities/security-event.entity.js';

interface Delivery {
  id: string;
  kind: 'SIGNUP' | 'PASSWORD_RESET';
  proof_id: string;
  payload: string;
  attempts: number;
  prepared_at: Date | null;
  expires_at: Date;
}

export class AuthEmailStore implements AuthEmailOutbox {
  constructor(
    private readonly db: DataSource,
    private readonly cipher: AuthEmailCipher,
    private readonly sendSignup: (to: string, token: string) => Promise<void>,
    private readonly sendReset: (payload: {
      to: string;
      name: string;
      token: string;
    }) => Promise<void>
  ) {}

  async signup(data: Parameters<AuthEmailOutbox['signup']>[0]): Promise<void> {
    await this.enqueue('SIGNUP', { to: data.email, name: '', token: data.token }, data.expiresAt);
  }

  async passwordReset(data: Parameters<AuthEmailOutbox['passwordReset']>[0]): Promise<void> {
    await this.enqueue(
      'PASSWORD_RESET',
      { to: data.email, name: '', token: data.token, context: data.context },
      data.expiresAt
    );
  }

  private async enqueue(kind: Delivery['kind'], payload: AuthEmailPayload, expiresAt: Date) {
    const id = randomUUID();
    const proofId = randomUUID();
    // Identical HTTP work for every address: encrypt and append, without account lookups.
    await this.db.query(
      `INSERT INTO auth_email_deliveries (id, kind, proof_id, payload, expires_at, request_key) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        id,
        kind,
        proofId,
        this.cipher.encrypt(payload, `${id}:${kind}:${proofId}`),
        expiresAt,
        this.cipher.recipientKey(payload.to)
      ]
    );
  }

  private async prepare(tx: EntityManager, job: Delivery): Promise<Delivery | null> {
    const payload = this.cipher.decrypt(job.payload, `${job.id}:${job.kind}:${job.proof_id}`);
    if (job.kind === 'SIGNUP') {
      const [existing] = await tx.query<
        { email_verified: boolean; status: string; role: string }[]
      >('SELECT email_verified, status, role FROM users WHERE email = $1', [payload.to]);
      if (
        existing &&
        (existing.email_verified || existing.status !== 'ACTIVE' || existing.role !== 'USER')
      )
        return null;
      await tx.query(
        `INSERT INTO passkey_challenges (id, challenge, type, email, expires_at) VALUES ($1, $2, 'SIGNUP_EMAIL', $3, $4)`,
        [job.proof_id, hashSignupVerification(payload.token), payload.to, job.expires_at]
      );
    } else {
      const [user] = await tx.query<{ id: string; name: string; request_valid: boolean }[]>(
        `SELECT u.id, u.name, (u.auth_changed_at IS NULL OR u.auth_changed_at < (
           SELECT created_at FROM auth_email_deliveries WHERE id = $2
         )) AS request_valid
         FROM users u WHERE u.email = $1 AND u.status = 'ACTIVE'
         AND EXISTS (SELECT 1 FROM password_credentials c WHERE c.user_id = u.id) FOR UPDATE OF u`,
        [payload.to, job.id]
      );
      if (!user?.request_valid) return null;
      if (new Date(job.expires_at).getTime() <= Date.now()) return null;
      // A late worker must not replace the proof from a newer accepted request.
      const [newer] = await tx.query<{ id: string }[]>(
        `SELECT newer.id FROM auth_email_deliveries current JOIN auth_email_deliveries newer
         ON newer.request_key = current.request_key AND newer.kind = current.kind
         AND (newer.created_at, newer.id) > (current.created_at, current.id) WHERE current.id = $1 LIMIT 1`,
        [job.id]
      );
      if (newer) return null;
      const tokenHash = createHash('sha256').update(payload.token).digest('hex');
      const tokens = new PasswordResetTokenRepositoryAdapter(
        tx.getRepository(PasswordResetTokenEntity)
      );
      if (
        !(await tokens.create({
          userId: user.id,
          email: payload.to,
          tokenHash,
          expiresAt: job.expires_at
        }))
      )
        return null;
      const [proof] = await tx.query<{ id: string }[]>(
        'SELECT id FROM password_reset_tokens WHERE token_hash = $1',
        [tokenHash]
      );
      job = { ...job, proof_id: proof.id };
      payload.name = user.name;
      await new SecurityEventRepositoryAdapter(tx.getRepository(SecurityEventEntity), true).record({
        userId: user.id,
        eventType: 'PASSWORD_RESET_REQUESTED',
        ip: payload.context?.ip ?? null,
        userAgent: payload.context?.userAgent ?? null
      });
    }
    const encrypted = this.cipher.encrypt(payload, `${job.id}:${job.kind}:${job.proof_id}`);
    await tx.query(
      'UPDATE auth_email_deliveries SET proof_id = $2, payload = $3, prepared_at = clock_timestamp() WHERE id = $1',
      [job.id, job.proof_id, encrypted]
    );
    return { ...job, payload: encrypted };
  }

  private validSql = `expires_at > clock_timestamp() AND (prepared_at IS NULL OR (
    (kind = 'SIGNUP' AND EXISTS (SELECT 1 FROM passkey_challenges p WHERE p.id = proof_id AND p.type = 'SIGNUP_EMAIL' AND p.expires_at > clock_timestamp()
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.email = p.email AND (u.email_verified OR u.status <> 'ACTIVE' OR u.role <> 'USER'))))
    OR (kind = 'PASSWORD_RESET' AND EXISTS (SELECT 1 FROM password_reset_tokens p JOIN users u ON u.id = p.user_id
      JOIN password_credentials c ON c.user_id = u.id WHERE p.id = proof_id AND p.expires_at > clock_timestamp() AND u.status = 'ACTIVE'))
  ))`;

  async processDelivery(): Promise<boolean> {
    const row = await this.db.transaction(async (tx) => {
      // Purge ciphertext promptly after expiry/revocation; retain only delivery metadata.
      await tx.query(`WITH expired AS (SELECT id FROM auth_email_deliveries
        WHERE due_at IS NOT NULL AND NOT (${this.validSql}) LIMIT 100 FOR UPDATE SKIP LOCKED)
        UPDATE auth_email_deliveries SET payload = NULL, due_at = NULL, completed_at = now()
        WHERE id IN (SELECT id FROM expired)`);
      const [job] = await tx.query<
        Delivery[]
      >(`SELECT id, kind, proof_id, payload, attempts, prepared_at, expires_at FROM auth_email_deliveries
        WHERE due_at <= now() AND failed_at IS NULL ORDER BY due_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (!job) return;
      await tx.query(
        "UPDATE auth_email_deliveries SET attempts = attempts + 1, due_at = now() + interval '5 minutes' WHERE id = $1",
        [job.id]
      );
      return { ...job, attempts: job.attempts + 1 };
    });
    if (!row) return false;
    // No DB lock spans SMTP. A revocation after this check can still race a send;
    // the link's consumption always validates the live proof.
    try {
      const prepared = row.prepared_at
        ? row
        : await this.db.transaction(async (tx) => {
            const [current] = await tx.query<Delivery[]>(
              `SELECT * FROM auth_email_deliveries WHERE id = $1 AND attempts = $2 AND ${this.validSql} FOR UPDATE`,
              [row.id, row.attempts]
            );
            return current ? this.prepare(tx, current) : null;
          });
      const [valid] = prepared
        ? await this.db.query<{ id: string }[]>(
            `SELECT id FROM auth_email_deliveries WHERE id = $1 AND attempts = $2 AND prepared_at IS NOT NULL AND ${this.validSql}`,
            [row.id, row.attempts]
          )
        : [];
      if (valid && prepared) {
        const payload = this.cipher.decrypt(
          prepared.payload,
          `${prepared.id}:${prepared.kind}:${prepared.proof_id}`
        );
        if (row.kind === 'SIGNUP') await this.sendSignup(payload.to, payload.token);
        else await this.sendReset({ to: payload.to, name: payload.name, token: payload.token });
      }
      await this.db.query(
        `UPDATE auth_email_deliveries SET due_at = NULL, payload = NULL, completed_at = now() WHERE id = $1 AND attempts = $2`,
        [row.id, row.attempts]
      );
    } catch {
      await this.db.query(
        `UPDATE auth_email_deliveries SET
        failed_at = CASE WHEN attempts >= 8 THEN now() ELSE NULL END,
        payload = CASE WHEN attempts >= 8 THEN NULL ELSE payload END,
        due_at = CASE WHEN attempts >= 8 THEN NULL ELSE LEAST(expires_at, now() + LEAST(60 * power(2, attempts - 1), 3600) * interval '1 second') END
        WHERE id = $1 AND attempts = $2`,
        [row.id, row.attempts]
      );
    }
    return true;
  }
}
