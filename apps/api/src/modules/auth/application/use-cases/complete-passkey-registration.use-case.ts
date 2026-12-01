import { AppError } from '../../../../common/index.js';
import type { PasskeyChallengeRepository } from '../ports/passkey-challenge.repository.js';
import type { PasskeyCredentialRepository } from '../ports/passkey-credential.repository.js';
import type { PasskeyVerificationService } from '../ports/passkey-verification.service.js';
import type { AuthUserProvider } from '../../../users/index.js';

export interface CompletePasskeyRegistrationInput {
  userId: string;
  challenge: string;
  response: unknown;
}

export class CompletePasskeyRegistrationUseCase {
  constructor(
    private readonly users: AuthUserProvider,
    private readonly challenges: PasskeyChallengeRepository,
    private readonly credentials: PasskeyCredentialRepository,
    private readonly passkey: PasskeyVerificationService
  ) {}

  async execute(input: CompletePasskeyRegistrationInput): Promise<void> {
    const challenge = await this.challenges.consume({
      challenge: input.challenge,
      type: 'REGISTRATION'
    });

    if (!challenge) throw new AppError('Invalid or expired Passkey challenge', 400);

    if (challenge.userId !== input.userId) {
      throw new AppError('Invalid Passkey challenge owner', 403);
    }

    const user = await this.users.findById(input.userId);
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      challenge.sessionVersion !== (user.sessionVersion ?? null)
    ) {
      throw new AppError('Authentication required', 401);
    }

    if (!user.emailVerified) throw new AppError('Email verification required', 403);

    const credential = await this.passkey.verifyRegistration({
      response: input.response,
      expectedChallenge: challenge.challenge
    });

    if (!credential) throw new AppError('Passkey verification failed', 400);

    await this.credentials.createForSession(
      { userId: input.userId, ...credential },
      challenge.sessionVersion ?? null
    );
  }
}
