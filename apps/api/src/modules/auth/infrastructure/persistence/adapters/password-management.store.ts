import { toEntityManager } from '../../../../../common/index.js';
import type { TransactionContext } from '../../../../../common/index.js';
import type { PasswordManagementStore } from '../../../application/services/password-management.service.js';
import {
  PasswordCredentialEntity,
  PasswordResetTokenEntity,
  RefreshSessionEntity,
  SecurityEventEntity,
  PasskeyCredentialEntity,
  PasswordCredentialRepositoryAdapter,
  PasswordResetTokenRepositoryAdapter,
  RefreshSessionRepositoryAdapter,
  SecurityEventRepositoryAdapter,
  PasskeyCredentialRepositoryAdapter
} from '../../index.js';

export class TypeOrmPasswordManagementStore implements PasswordManagementStore {
  inTransaction(tx: TransactionContext): ReturnType<PasswordManagementStore['inTransaction']> {
    const manager = toEntityManager(tx);
    return {
      passwordCredentials: new PasswordCredentialRepositoryAdapter(
        manager.getRepository(PasswordCredentialEntity)
      ),
      resetTokens: new PasswordResetTokenRepositoryAdapter(
        manager.getRepository(PasswordResetTokenEntity)
      ),
      refreshSessions: new RefreshSessionRepositoryAdapter(
        manager.getRepository(RefreshSessionEntity)
      ),
      // Audit failure must roll back the entire password operation.
      securityEvents: new SecurityEventRepositoryAdapter(
        manager.getRepository(SecurityEventEntity),
        true
      ),
      passkeyCredentials: new PasskeyCredentialRepositoryAdapter(
        manager.getRepository(PasskeyCredentialEntity)
      )
    };
  }
}
