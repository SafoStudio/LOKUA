import type { AuthUser } from '../../../users/index.js';
import type { PasskeyChallengeRepository } from '../ports/passkey-challenge.repository.js';
import type { PasswordHasher } from '../ports/password-hasher.js';
import type { RegistrationTransaction } from '../ports/registration-transaction.js';
import type { SecurityEventRepository } from '../ports/security-event.repository.js';
import type { SecurityContext } from '../security-context.js';
import { AppError } from '../../../../common/index.js';
import { validatePasswordLength } from '../validation/password.validation.js';
import { hashSignupVerification } from './request-signup-email.use-case.js';

export interface RegisterWithPasswordInput {
  email: string;
  name?: string;
  password: string;
  termsAccepted: true;
  verificationToken: string;
}

export class RegisterWithPasswordUseCase {
  constructor(
    private readonly challenges: PasskeyChallengeRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly registrationTransaction: RegistrationTransaction,
    private readonly securityEvents: SecurityEventRepository
  ) {}

  async execute(input: RegisterWithPasswordInput, context: SecurityContext): Promise<AuthUser> {
    if (!input.termsAccepted)
      throw new AppError('Потрібно прийняти умови та політику конфіденційності', 400);
    const email = input.email.trim().toLowerCase();

    if (!input.verificationToken) throw new AppError('Signup verification required', 400);
    const verification = await this.challenges.find({
      challenge: hashSignupVerification(input.verificationToken),
      type: 'SIGNUP_EMAIL'
    });
    if (!verification || verification.email !== email)
      throw new AppError('Invalid or expired signup verification', 400);

    validatePasswordLength(input.password);
    const passwordHash = await this.passwordHasher.hash(input.password);

    const user = await this.registrationTransaction.createUserWithPasswordCredential({
      email,
      name: input.name?.trim() ?? '',
      passwordHash,
      verificationToken: input.verificationToken,
      termsAcceptedAt: new Date()
    });

    await this.securityEvents.record({
      userId: user.id,
      eventType: 'REGISTER_SUCCESS',
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { method: 'password' }
    });

    return user;
  }
}
