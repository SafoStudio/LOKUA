import type { AuthUser, User } from '../../../domain/index.js';
import type { TransactionContext } from '../../../../../common/index.js';
import type { AuthUserProvider, UserRepository } from '../../../application/index.js';

export class AuthUserProviderAdapter implements AuthUserProvider {
  constructor(private readonly repository: UserRepository) {}

  async findByIdForUpdate(id: string, tx: TransactionContext): Promise<AuthUser | null> {
    const user = await this.repository.findByIdForUpdate(id, tx);
    return user ? this.toAuthUser(user) : null;
  }

  async findById(
    id: string,
    tx?: TransactionContext,
    lockForUpdate?: boolean
  ): Promise<AuthUser | null> {
    const user = lockForUpdate
      ? await this.repository.findById(id, tx, true)
      : await this.repository.findById(id, tx);
    return user ? this.toAuthUser(user) : null;
  }

  async findByEmail(email: string): Promise<AuthUser | null> {
    const user = await this.repository.findByEmail(email);
    return user ? this.toAuthUser(user) : null;
  }

  async create(
    data: {
      id?: string;
      email: string;
      name: string;
      emailVerified?: boolean;
      role?: AuthUser['role'];
      status?: AuthUser['status'];
      termsAcceptedAt?: Date;
    },
    tx?: TransactionContext
  ): Promise<AuthUser> {
    const user = await this.repository.create(
      {
        id: data.id,
        email: data.email,
        name: data.name,
        emailVerified: data.emailVerified ?? false,
        role: data.role,
        termsAcceptedAt: data.termsAcceptedAt,
        status: data.status
      },
      tx
    );
    return this.toAuthUser(user);
  }

  async markEmailVerified(id: string, tx?: TransactionContext): Promise<void> {
    await this.repository.markEmailVerified(id, tx);
  }

  private toAuthUser(user: User): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      role: user.role,
      status: user.status,
      onboardingCompleted: user.onboardingCompleted,
      birthDate: user.birthDate,
      ...(user.deletionRequestedAt
        ? {
            sessionVersion: user.sessionVersion
              ? `${user.sessionVersion}:${user.deletionRequestedAt.toISOString()}`
              : user.deletionRequestedAt.toISOString()
          }
        : user.sessionVersion
          ? { sessionVersion: user.sessionVersion }
          : {})
    };
  }
}
