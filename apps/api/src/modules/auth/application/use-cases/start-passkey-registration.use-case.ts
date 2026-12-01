import { AppError } from '../../../../common/index.js';
import type { AuthUserProvider } from '../../../users/index.js';
import type { PasskeyChallengeRepository } from '../ports/passkey-challenge.repository.js';
import type { PasskeyCredentialRepository } from '../ports/passkey-credential.repository.js';
import type { PasskeyVerificationService } from '../ports/passkey-verification.service.js';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export class StartPasskeyRegistrationUseCase {
  constructor(
    private readonly users: AuthUserProvider,
    private readonly credentials: PasskeyCredentialRepository,
    private readonly challenges: PasskeyChallengeRepository,
    private readonly passkey: PasskeyVerificationService
  ) {}

  async execute(input: {
    userId: string;
    sessionVersion: string | null;
  }): Promise<{ options: unknown }> {
    const user = await this.users.findById(input.userId);

    if (!user) throw new AppError('User not found', 404);
    if (user.status !== 'ACTIVE' || (user.sessionVersion ?? null) !== input.sessionVersion) {
      throw new AppError('Authentication required', 401);
    }
    if (!user.emailVerified) throw new AppError('Email verification required', 403);

    const existingCredentials = await this.credentials.findByUserId(user.id);

    const { challenge, options } = await this.passkey.generateRegistrationOptions({
      userId: user.id,
      email: user.email,
      name: user.name,
      existingCredentials: existingCredentials.map((credential) => ({
        credentialId: credential.credentialId,
        transports: credential.transports
      }))
    });

    await this.challenges.create({
      challenge,
      type: 'REGISTRATION',
      userId: user.id,
      sessionVersion: input.sessionVersion,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS)
    });

    return { options };
  }
}
