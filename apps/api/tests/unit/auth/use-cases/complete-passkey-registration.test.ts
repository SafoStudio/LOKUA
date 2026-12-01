import { describe, it, expect, vi } from 'vitest';
import { AppError } from '../../../../src/common/index.js';
import { createMockAuthUser } from '../../../fixtures/users.fixture.js';
import { CompletePasskeyRegistrationUseCase } from '../../../../src/modules/auth/application/index.js';
import type {
  PasskeyChallengeRepository,
  PasskeyCredentialRepository,
  PasskeyVerificationService
} from '../../../../src/modules/auth/application/index.js';
import type { AuthUserProvider } from '../../../../src/modules/users/index.js';
describe('CompletePasskeyRegistrationUseCase', () => {
  const challenges: PasskeyChallengeRepository = {
    find: vi.fn(),
    create: vi.fn(),
    consume: vi.fn(),
    deleteExpiredBatch: vi.fn()
  };

  const credentials: PasskeyCredentialRepository = {
    deleteByUserId: vi.fn(),
    findByCredentialId: vi.fn(),
    findByUserId: vi.fn(),
    create: vi.fn(),
    createForSession: vi.fn(),
    updateCounter: vi.fn(),
    delete: vi.fn()
  };

  const passkey: PasskeyVerificationService = {
    generateRegistrationOptions: vi.fn(),
    verifyRegistration: vi.fn(),
    generateAuthenticationOptions: vi.fn(),
    verifyAuthentication: vi.fn()
  };

  const users: AuthUserProvider = {
    findByIdForUpdate: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    markEmailVerified: vi.fn()
  };
  const useCase = new CompletePasskeyRegistrationUseCase(users, challenges, credentials, passkey);

  const mockChallenge = {
    id: 'ch-id-1',
    challenge: 'reg-ch-val',
    type: 'REGISTRATION' as const,
    userId: 'user-123',
    email: null,
    name: null,
    sessionVersion: 'session-v1',
    expiresAt: new Date(Date.now() + 60000),
    createdAt: new Date()
  };

  const mockCredentialData = {
    credentialId: 'new-cred-123',
    publicKey: Buffer.from('pubkey'),
    counter: '0',
    transports: ['internal'],
    backedUp: false
  };

  it('completes passkey registration for authorized user and saves credential', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(mockChallenge);
    vi.mocked(users.findById).mockResolvedValueOnce(
      createMockAuthUser({ id: 'user-123', sessionVersion: 'session-v1' })
    );
    vi.mocked(passkey.verifyRegistration).mockResolvedValueOnce(mockCredentialData);
    vi.mocked(credentials.createForSession).mockResolvedValueOnce(undefined);

    await expect(
      useCase.execute({
        userId: 'user-123',
        challenge: 'reg-ch-val',
        response: { id: 'new-cred-123' }
      })
    ).resolves.toBeUndefined();

    expect(challenges.consume).toHaveBeenCalledWith({
      challenge: 'reg-ch-val',
      type: 'REGISTRATION'
    });

    expect(credentials.createForSession).toHaveBeenCalledWith(
      { userId: 'user-123', ...mockCredentialData },
      'session-v1'
    );
  });

  it('throws AppError 400 when challenge is invalid or expired', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(null);

    await expect(
      useCase.execute({
        userId: 'user-123',
        challenge: 'expired-ch',
        response: { id: 'cred' }
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Invalid or expired Passkey challenge'
    });
  });

  it('throws AppError 403 when challenge userId does not match current user', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(mockChallenge);

    await expect(
      useCase.execute({
        userId: 'different-user-456',
        challenge: 'reg-ch-val',
        response: { id: 'cred' }
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      message: 'Invalid Passkey challenge owner'
    });

    expect(passkey.verifyRegistration).not.toHaveBeenCalled();
    expect(credentials.createForSession).not.toHaveBeenCalled();
  });

  it('throws AppError 400 when verification returns null', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(mockChallenge);
    vi.mocked(users.findById).mockResolvedValueOnce(
      createMockAuthUser({ id: 'user-123', sessionVersion: 'session-v1' })
    );
    vi.mocked(passkey.verifyRegistration).mockResolvedValueOnce(null);

    await expect(
      useCase.execute({
        userId: 'user-123',
        challenge: 'reg-ch-val',
        response: { id: 'bad-cred' }
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Passkey verification failed'
    });

    expect(credentials.createForSession).not.toHaveBeenCalled();
  });

  it('rejects a challenge issued before session revocation', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(mockChallenge);
    vi.mocked(users.findById).mockResolvedValueOnce(
      createMockAuthUser({ id: 'user-123', sessionVersion: 'session-v2' })
    );
    await expect(
      useCase.execute({ userId: 'user-123', challenge: 'reg-ch-val', response: { id: 'cred' } })
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(passkey.verifyRegistration).not.toHaveBeenCalled();
    expect(credentials.createForSession).not.toHaveBeenCalled();
  });

  it('propagates the credential repository conflict when the passkey is already registered', async () => {
    vi.mocked(challenges.consume).mockResolvedValueOnce(mockChallenge);
    vi.mocked(users.findById).mockResolvedValueOnce(
      createMockAuthUser({ id: 'user-123', sessionVersion: 'session-v1' })
    );
    vi.mocked(passkey.verifyRegistration).mockResolvedValueOnce(mockCredentialData);

    const conflict = new AppError('Passkey already registered', 409);
    vi.mocked(credentials.createForSession).mockRejectedValueOnce(conflict);

    await expect(
      useCase.execute({
        userId: 'user-123',
        challenge: 'reg-ch-val',
        response: { id: 'new-cred-123' }
      })
    ).rejects.toBe(conflict);
  });
});
