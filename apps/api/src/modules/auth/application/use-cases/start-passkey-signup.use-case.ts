import { randomUUID } from 'node:crypto';
import { AppError } from '../../../../common/index.js';
import type { AuthUserProvider } from '../../../users/index.js';
import type { PasskeyChallengeRepository } from '../ports/passkey-challenge.repository.js';
import type { PasskeyVerificationService } from '../ports/passkey-verification.service.js';
import { hashSignupVerification } from './request-signup-email.use-case.js';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export interface StartPasskeySignupInput {
  email: string;
  name?: string;
  verificationToken: string;
}

export interface StartPasskeySignupResult {
  options: unknown;
}

export class StartPasskeySignupUseCase {
  constructor(
    private readonly users: AuthUserProvider,
    private readonly challenges: PasskeyChallengeRepository,
    private readonly passkey: PasskeyVerificationService
  ) {}

  async execute(input: StartPasskeySignupInput): Promise<StartPasskeySignupResult> {
    const email = input.email.trim().toLowerCase();
    const name = input.name?.trim() ?? '';

    if (!input.verificationToken) throw new AppError('Signup verification required', 400);
    const verification = await this.challenges.find({
      challenge: hashSignupVerification(input.verificationToken),
      type: 'SIGNUP_EMAIL'
    });
    if (!verification || verification.email !== email)
      throw new AppError('Invalid or expired signup verification', 400);

    const existingUser = await this.users.findByEmail(email);
    if (
      existingUser &&
      (existingUser.emailVerified ||
        existingUser.status !== 'ACTIVE' ||
        existingUser.role !== 'USER')
    )
      throw new AppError('Email already registered', 409);

    const userId = existingUser?.id ?? randomUUID();

    const { challenge, options } = await this.passkey.generateRegistrationOptions({
      userId,
      email,
      name: name || 'LOKUA',
      existingCredentials: []
    });

    await this.challenges.create({
      challenge,
      type: 'SIGNUP',
      userId,
      email,
      name,
      signupVerificationId: verification.id,
      expiresAt: new Date(Math.min(Date.now() + CHALLENGE_TTL_MS, verification.expiresAt.getTime()))
    });

    return { options };
  }
}
