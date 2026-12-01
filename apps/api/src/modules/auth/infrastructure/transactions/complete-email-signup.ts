import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { AppError, type TransactionContext } from '../../../../common/index.js';
import type { AuthUserProvider } from '../../../users/index.js';
import { hashSignupVerification } from '../../application/use-cases/request-signup-email.use-case.js';
import { PasskeyChallengeRepositoryAdapter } from '../persistence/adapters/passkey-challenge.repository.adapter.js';
import { PasskeyChallengeEntity } from '../persistence/entities/passkey-challenge.entity.js';

export async function completeEmailSignup(
  manager: EntityManager,
  users: AuthUserProvider,
  data: {
    email: string;
    name: string;
    termsAcceptedAt?: Date;
    verificationToken: string;
    userId?: string;
    challenge?: string;
  }
) {
  const challenges = new PasskeyChallengeRepositoryAdapter(
    manager.getRepository(PasskeyChallengeEntity)
  );
  const verification = await challenges.consume({
    challenge: hashSignupVerification(data.verificationToken),
    type: 'SIGNUP_EMAIL'
  });
  if (!verification || verification.email !== data.email) {
    throw new AppError('Invalid or expired signup verification', 400);
  }
  if (data.challenge) {
    const challenge = await challenges.consume({ challenge: data.challenge, type: 'SIGNUP' });
    if (
      !challenge ||
      challenge.signupVerificationId !== verification.id ||
      challenge.email !== data.email ||
      challenge.userId !== data.userId ||
      challenge.name !== data.name
    ) {
      throw new AppError('Invalid or expired Passkey signup challenge', 400);
    }
  }

  const tx = manager as unknown as TransactionContext;
  const [existing] = await manager.query<
    { id: string; email_verified: boolean; status: string; role: string }[]
  >('SELECT id, email_verified, status, role FROM users WHERE email = $1 FOR UPDATE', [data.email]);
  // A row lock may have waited until after the proof expired.
  if (verification.expiresAt.getTime() <= Date.now()) {
    throw new AppError('Invalid or expired signup verification', 400);
  }
  if (!existing) {
    return users.create(
      {
        id: data.userId,
        email: data.email,
        name: data.name,
        emailVerified: true,
        termsAcceptedAt: data.termsAcceptedAt
      },
      tx
    );
  }
  if (
    existing.email_verified ||
    existing.status !== 'ACTIVE' ||
    existing.role !== 'USER' ||
    (data.userId && data.userId !== existing.id)
  ) {
    throw new AppError('Email already registered', 409);
  }

  // Recover a legacy unverified identity only after proving ownership. Never inherit
  // credentials, pending recovery links or sessions established by its previous creator.
  for (const table of [
    'password_credentials',
    'passkey_credentials',
    'google_credentials',
    'refresh_sessions',
    'password_reset_tokens',
    'email_verification_tokens'
  ]) {
    await manager.query(`DELETE FROM ${table} WHERE user_id = $1`, [existing.id]);
  }
  await manager.query('DELETE FROM passkey_challenges WHERE user_id = $1', [existing.id]);
  await manager.query(
    'UPDATE users SET email_verified = true, name = $2, terms_accepted_at = $3, session_version = $4, updated_at = now() WHERE id = $1',
    [existing.id, data.name, data.termsAcceptedAt ?? null, randomUUID()]
  );
  const user = await users.findById(existing.id, tx);
  if (!user) throw new AppError('User not found', 409);
  return user;
}
