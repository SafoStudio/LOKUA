import type { PasswordResetToken } from '../../domain/index.js';

export interface PasswordResetTokenRepository {
  create(data: {
    userId: string;
    email: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<boolean>;

  consumeByHash(tokenHash: string): Promise<PasswordResetToken | null>;

  invalidateForUser(userId: string): Promise<void>;
}
