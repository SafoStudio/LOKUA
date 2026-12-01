import type { AuthUser, AuthUserProvider } from '../../../users/index.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type { PasswordCredentialRepository } from '../ports/password-credential.repository.js';
import type { SecurityEventRepository } from '../ports/security-event.repository.js';
import { AppError } from '../../../../common/index.js';
import { validatePasswordLength } from '../validation/password.validation.js';
import type { SecurityContext } from '../security-context.js';

export interface LoginWithPasswordInput {
  email: string;
  password: string;
}

export class LoginWithPasswordUseCase {
  constructor(
    private readonly users: AuthUserProvider,
    private readonly passwordHasher: PasswordHasher,
    private readonly credentials: PasswordCredentialRepository,
    private readonly securityEvents: SecurityEventRepository
  ) {}

  async execute(input: LoginWithPasswordInput, context: SecurityContext): Promise<AuthUser> {
    validatePasswordLength(input.password);
    const email = input.email.trim().toLowerCase();
    const user = await this.users.findByEmail(email);
    const credential = user ? await this.credentials.findByUserId(user.id) : null;

    if (
      !user ||
      !credential ||
      !(await this.passwordHasher.compare(input.password, credential.passwordHash))
    ) {
      await this.securityEvents.record({
        userId: user?.id ?? null,
        eventType: 'LOGIN_FAILURE',
        ip: context.ip,
        userAgent: context.userAgent
      });
      throw new AppError('Invalid credentials', 401);
    }

    await this.securityEvents.record({
      userId: user.id,
      eventType: 'LOGIN_SUCCESS',
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { method: 'password' }
    });

    return user;
  }
}
