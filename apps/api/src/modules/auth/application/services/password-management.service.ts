import { AppError } from '../../../../common/index.js';
import type { TransactionContext, UnitOfWork } from '../../../../common/index.js';
import type { AuthUserProvider } from '../../../users/index.js';
import type {
  PasswordCredentialRepository,
  PasswordResetTokenRepository,
  RefreshSessionRepository,
  SecurityEventRepository,
  PasskeyCredentialRepository,
  PasswordHasher,
  SecurityContext,
  ChangePasswordInput
} from '../index.js';

import { ChangePasswordUseCase, ResetPasswordUseCase } from '../index.js';

export interface PasswordManagementStore {
  inTransaction(tx: TransactionContext): {
    passwordCredentials: PasswordCredentialRepository & {
      replacePasswordHash(userId: string, previousHash: string, nextHash: string): Promise<boolean>;
    };
    resetTokens: PasswordResetTokenRepository;
    refreshSessions: RefreshSessionRepository;
    securityEvents: SecurityEventRepository;
    passkeyCredentials: Pick<PasskeyCredentialRepository, 'deleteByUserId'>;
  };
}

export class PasswordManagementService {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly store: PasswordManagementStore,
    private readonly passwordHasher: PasswordHasher,
    private readonly users: Pick<AuthUserProvider, 'findByIdForUpdate'>
  ) {}

  changePassword(input: ChangePasswordInput, context: SecurityContext): Promise<void> {
    return this.unitOfWork.run(async (tx) => {
      const repositories = this.store.inTransaction(tx);
      // Recheck authorization under the same row lock held through credential mutation.
      const account = await this.users.findByIdForUpdate(input.userId, tx);
      if (!account || account.status !== 'ACTIVE')
        throw new AppError('Account is unavailable', 403);
      if ((account.sessionVersion ?? null) !== input.sessionVersion)
        throw new AppError('Authentication required', 401);

      await new ChangePasswordUseCase(
        repositories.passwordCredentials,
        this.passwordHasher,
        repositories.refreshSessions,
        repositories.resetTokens,
        repositories.securityEvents
      ).execute(input, context);
    });
  }

  resetPassword(
    input: Parameters<ResetPasswordUseCase['execute']>[0],
    context: SecurityContext
  ): Promise<void> {
    return this.unitOfWork.run(async (tx) => {
      const repositories = this.store.inTransaction(tx);
      await new ResetPasswordUseCase(
        repositories.resetTokens,
        repositories.passwordCredentials,
        this.passwordHasher,
        repositories.refreshSessions,
        repositories.securityEvents,
        repositories.passkeyCredentials
      ).execute(input, context);
    });
  }
}
