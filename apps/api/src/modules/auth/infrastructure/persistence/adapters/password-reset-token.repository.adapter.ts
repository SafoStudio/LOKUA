import { type EntityManager, type Repository } from 'typeorm';
import type { PasswordResetToken } from '../../../domain/index.js';
import type { PasswordResetTokenRepository } from '../../../application/index.js';
import { PasswordResetTokenEntity } from '../entities/password-reset-token.entity.js';

export class PasswordResetTokenRepositoryAdapter implements PasswordResetTokenRepository {
  constructor(private readonly repository: Repository<PasswordResetTokenEntity>) {}

  async create(data: {
    userId: string;
    email: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<boolean> {
    const manager = this.repository.manager;
    const create = async (transaction: EntityManager): Promise<boolean> => {
      const [account] = await transaction.query<{ email: string; status: string }[]>(
        'SELECT email, status FROM users WHERE id = $1 FOR UPDATE',
        [data.userId]
      );
      if (account?.status !== 'ACTIVE' || account.email !== data.email) return false;

      await transaction.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [
        data.userId
      ]);
      await transaction.getRepository(PasswordResetTokenEntity).insert({
        userId: data.userId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt
      });
      return true;
    };

    if (manager.queryRunner?.isTransactionActive) return create(manager);
    return manager.transaction(create);
  }

  async consumeByHash(tokenHash: string): Promise<PasswordResetToken | null> {
    const manager = this.repository.manager;
    const consume = async (transaction: EntityManager): Promise<PasswordResetToken | null> => {
      const [candidate] = await transaction.query<
        {
          id: string;
          user_id: string;
          token_hash: string;
          expires_at: Date | string;
          created_at: Date | string;
        }[]
      >(
        `SELECT id, user_id, token_hash, expires_at, created_at
         FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > now()`,
        [tokenHash]
      );
      if (!candidate) return null;

      const [account] = await transaction.query<{ status: string }[]>(
        'SELECT status FROM users WHERE id = $1 FOR UPDATE',
        [candidate.user_id]
      );
      if (account?.status !== 'ACTIVE') return null;

      const [deleted] = await transaction.query<{ id: string }[]>(
        `WITH deleted AS (DELETE FROM password_reset_tokens
         WHERE id = $1 AND expires_at > now()
         RETURNING id)
         SELECT id FROM deleted`,
        [candidate.id]
      );
      if (!deleted) return null;

      await transaction.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [
        candidate.user_id
      ]);
      return {
        id: candidate.id,
        userId: candidate.user_id,
        tokenHash: candidate.token_hash,
        expiresAt: new Date(candidate.expires_at),
        createdAt: new Date(candidate.created_at)
      };
    };

    if (manager.queryRunner?.isTransactionActive) return consume(manager);
    return manager.transaction(consume);
  }

  async invalidateForUser(userId: string): Promise<void> {
    const manager = this.repository.manager;
    const invalidate = (transaction: EntityManager) =>
      transaction.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);
    if (manager.queryRunner?.isTransactionActive) await invalidate(manager);
    else await manager.transaction(invalidate);
  }
}
