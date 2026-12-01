import { toEntityManager } from '../../../../../common/index.js';
import type { TransactionContext } from '../../../../../common/index.js';
import type { PasswordManagementStore } from '../../../application/services/password-management.service.js';
import { PasswordCredentialEntity } from '../entities/password-credential.entity.js';
import { PasswordResetTokenEntity } from '../entities/password-reset-token.entity.js';
import { RefreshSessionEntity } from '../entities/refresh-session.entity.js';
import { SecurityEventEntity } from '../entities/security-event.entity.js';
import { PasskeyCredentialEntity } from '../entities/passkey-credential.entity.js';
import { PasswordCredentialRepositoryAdapter } from './password-credential.repository.adapter.js';
import { PasswordResetTokenRepositoryAdapter } from './password-reset-token.repository.adapter.js';
import { RefreshSessionRepositoryAdapter } from './refresh-session.repository.adapter.js';
import { SecurityEventRepositoryAdapter } from './security-event.repository.adapter.js';
import { PasskeyCredentialRepositoryAdapter } from './passkey-credential.repository.adapter.js';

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
