import { describe, it, expect, vi } from 'vitest';
import { StartPasskeyRegistrationUseCase } from '../../../../src/modules/auth/application/index.js';
import type { AuthUserProvider } from '../../../../src/modules/users/index.js';
import type {
  PasskeyChallengeRepository,
  PasskeyVerificationService,
  PasskeyCredentialRepository
} from '../../../../src/modules/auth/application/index.js';
import { createMockAuthUser } from '../../../fixtures/users.fixture.js';

describe('StartPasskeyRegistrationUseCase', () => {
  const users: AuthUserProvider = {
    findByIdForUpdate: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    markEmailVerified: vi.fn()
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

  const challenges: PasskeyChallengeRepository = {
    find: vi.fn(),
    create: vi.fn(),
    consume: vi.fn(),
    deleteExpiredBatch: vi.fn()
  };

  const passkey: PasskeyVerificationService = {
    generateRegistrationOptions: vi.fn(),
    verifyRegistration: vi.fn(),
    generateAuthenticationOptions: vi.fn(),
    verifyAuthentication: vi.fn()
  };

  const useCase = new StartPasskeyRegistrationUseCase(users, credentials, challenges, passkey);

  it('rejects enrollment before email ownership is verified', async () => {
    vi.mocked(users.findById).mockResolvedValueOnce(createMockAuthUser({ emailVerified: false }));
    await expect(useCase.execute({ userId: 'user-1', sessionVersion: null })).rejects.toMatchObject(
      { statusCode: 403 }
    );
    expect(challenges.create).not.toHaveBeenCalled();
  });

  it('generates options and populates existing credentials in exclude list', async () => {
    const user = createMockAuthUser({
      id: 'existing-user-1',
      email: 'user@example.com',
      name: 'User',
      emailVerified: true
    });

    vi.mocked(users.findById).mockResolvedValueOnce(user);
    vi.mocked(credentials.findByUserId).mockResolvedValueOnce([
      {
        id: 'cred-db-1',
        userId: 'existing-user-1',
        credentialId: 'existing-cred-id',
        publicKey: Buffer.from('key'),
        counter: '5',
        transports: ['usb'],
        backedUp: true
      }
    ]);

    vi.mocked(passkey.generateRegistrationOptions).mockResolvedValueOnce({
      challenge: 'reg-ch-123',
      options: { challenge: 'reg-ch-123' }
    });

    const result = await useCase.execute({ userId: 'existing-user-1', sessionVersion: null });

    expect(result).toEqual({ options: { challenge: 'reg-ch-123' } });

    expect(passkey.generateRegistrationOptions).toHaveBeenCalledWith({
      userId: 'existing-user-1',
      email: 'user@example.com',
      name: 'User',
      existingCredentials: [
        {
          credentialId: 'existing-cred-id',
          transports: ['usb']
        }
      ]
    });

    expect(challenges.create).toHaveBeenCalledWith(
      expect.objectContaining({
        challenge: 'reg-ch-123',
        type: 'REGISTRATION',
        userId: 'existing-user-1'
      })
    );
  });

  it('throws AppError 404 when user is not found', async () => {
    vi.mocked(users.findById).mockResolvedValueOnce(null);

    await expect(
      useCase.execute({ userId: 'unknown', sessionVersion: null })
    ).rejects.toMatchObject({
      statusCode: 404,
      message: 'User not found'
    });
  });

  it('rejects enrollment authorized before the session was revoked', async () => {
    vi.mocked(users.findById).mockResolvedValueOnce(
      createMockAuthUser({ id: 'existing-user-1', sessionVersion: 'new-version' })
    );
    await expect(
      useCase.execute({ userId: 'existing-user-1', sessionVersion: null })
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(challenges.create).not.toHaveBeenCalled();
  });
});
