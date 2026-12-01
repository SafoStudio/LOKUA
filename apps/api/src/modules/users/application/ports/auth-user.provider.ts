import type { TransactionContext } from '../../../../common/index.js';
import type { AuthUser, UserRole, UserStatus } from '../../domain/index.js';

export interface AuthUserProvider {
  /** Holds a FOR UPDATE row lock until the caller's transaction completes. */
  findByIdForUpdate(id: string, tx: TransactionContext): Promise<AuthUser | null>;
  findById(id: string, tx?: TransactionContext, lockForUpdate?: boolean): Promise<AuthUser | null>;
  findByEmail(email: string): Promise<AuthUser | null>;
  create(
    data: {
      id?: string;
      email: string;
      name: string;
      emailVerified?: boolean;
      role?: UserRole;
      status?: UserStatus;
      termsAcceptedAt?: Date;
    },
    tx?: TransactionContext
  ): Promise<AuthUser>;
  markEmailVerified(id: string, tx?: TransactionContext): Promise<void>;
}
