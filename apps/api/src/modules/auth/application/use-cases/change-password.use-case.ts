import type { PasswordCredentialRepository } from '../ports/password-credential.repository.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type { RefreshSessionRepository } from '../ports/refresh-session.repository.js';
import type { SecurityEventRepository } from '../ports/security-event.repository.js';
import type { PasswordResetTokenRepository } from '../ports/password-reset-token.repository.js';
import type { SecurityContext } from '../security-context.js';
import { AppError } from '../../../../common/index.js';
import { validatePasswordLength } from '../validation/password.validation.js';

export interface ChangePasswordInput {
  userId: string;
  sessionVersion: string | null;
  currentPassword: string;
  newPassword: string;
}

export class ChangePasswordUseCase {
  constructor(
    private readonly passwordCredentials: Pick<PasswordCredentialRepository, 'findByUserId'> & {
      replacePasswordHash(userId: string, previousHash: string, nextHash: string): Promise<boolean>;
    },
    private readonly passwordHasher: PasswordHasher,
    private readonly refreshSessions: RefreshSessionRepository,
    private readonly resetTokens: PasswordResetTokenRepository,
    private readonly securityEvents: SecurityEventRepository
  ) {}

  async execute(input: ChangePasswordInput, context: SecurityContext): Promise<void> {
    validatePasswordLength(input.currentPassword);
    validatePasswordLength(input.newPassword);
    const credential = await this.passwordCredentials.findByUserId(input.userId);

    if (!credential) throw new AppError('Password is not set for this account', 400);

    const currentMatches = await this.passwordHasher.compare(
      input.currentPassword,
      credential.passwordHash
    );

    if (!currentMatches) throw new AppError('Current password is incorrect', 401);

    if (input.newPassword === input.currentPassword) {
      throw new AppError('New password must differ from current', 400);
    }

    const passwordHash = await this.passwordHasher.hash(input.newPassword);

    const replaced = await this.passwordCredentials.replacePasswordHash(
      input.userId,
      credential.passwordHash,
      passwordHash
    );
    if (!replaced) throw new AppError('Password changed concurrently', 409);

    await this.refreshSessions.revokeAllByUserId(input.userId);
    await this.resetTokens.invalidateForUser(input.userId);

    await this.securityEvents.record({
      userId: input.userId,
      eventType: 'PASSWORD_CHANGED',
      ip: context.ip,
      userAgent: context.userAgent
    });
  }
}
