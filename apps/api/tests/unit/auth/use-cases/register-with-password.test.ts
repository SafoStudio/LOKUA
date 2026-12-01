import { describe, it, expect, vi } from 'vitest';
import { RegisterWithPasswordUseCase } from '../../../../src/modules/auth/application/index.js';
import { AppError } from '../../../../src/common/index.js';
import type { PasskeyChallengeRepository } from '../../../../src/modules/auth/application/index.js';
import { hashSignupVerification } from '../../../../src/modules/auth/application/use-cases/request-signup-email.use-case.js';
import type {
  PasswordHasher,
  RegistrationTransaction,
  SecurityEventRepository
} from '../../../../src/modules/auth/application/index.js';
import { createMockAuthUser } from '../../../fixtures/users.fixture.js';

describe('RegisterWithPasswordUseCase', () => {
  const challenges: PasskeyChallengeRepository = {
    find: vi.fn(),
    create: vi.fn(),
    consume: vi.fn(),
    deleteExpiredBatch: vi.fn()
  };
  const verification = {
    id: 'proof-id',
    challenge: 'hash',
    type: 'SIGNUP_EMAIL' as const,
    email: 'john@example.com',
    userId: null,
    name: null,
    expiresAt: new Date(Date.now() + 60000),
    createdAt: new Date()
  };

  const passwordHasher: PasswordHasher = {
    hash: vi.fn(),
    compare: vi.fn()
  };

  const registrationTransaction: RegistrationTransaction = {
    createUserWithPasswordCredential: vi.fn()
  };

  const securityEvents: SecurityEventRepository = {
    record: vi.fn()
  };

  const context = { ip: '127.0.0.1', userAgent: 'vitest' };

  const useCase = new RegisterWithPasswordUseCase(
    challenges,
    passwordHasher,
    registrationTransaction,
    securityEvents
  );

  it('registers user successfully with normalized email and trimmed name', async () => {
    vi.mocked(challenges.find).mockResolvedValueOnce(verification);
    vi.mocked(passwordHasher.hash).mockResolvedValueOnce('hashed-password');
    vi.mocked(registrationTransaction.createUserWithPasswordCredential).mockResolvedValueOnce(
      createMockAuthUser({
        id: 'user-1',
        email: 'john@example.com',
        name: 'John Doe',
        emailVerified: true
      })
    );

    const result = await useCase.execute(
      {
        email: '  John@Example.COM  ',
        name: '  John Doe  ',
        termsAccepted: true,
        verificationToken: 'v'.repeat(43),
        password: 'StrongPassword123'
      },
      context
    );

    expect(result).toEqual(
      createMockAuthUser({
        id: 'user-1',
        email: 'john@example.com',
        name: 'John Doe',
        emailVerified: true
      })
    );

    expect(challenges.find).toHaveBeenCalledWith({
      challenge: hashSignupVerification('v'.repeat(43)),
      type: 'SIGNUP_EMAIL'
    });
    expect(passwordHasher.hash).toHaveBeenCalledWith('StrongPassword123');
    expect(registrationTransaction.createUserWithPasswordCredential).toHaveBeenCalledWith({
      email: 'john@example.com',
      name: 'John Doe',
      passwordHash: 'hashed-password',
      verificationToken: 'v'.repeat(43),
      termsAcceptedAt: expect.any(Date)
    });
    expect(securityEvents.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'REGISTER_SUCCESS',
        metadata: { method: 'password' }
      })
    );
  });

  it('throws AppError 409 when email already exists', async () => {
    vi.mocked(challenges.find).mockResolvedValueOnce(verification);
    vi.mocked(registrationTransaction.createUserWithPasswordCredential).mockRejectedValueOnce(
      new AppError('Email already registered', 409)
    );

    await expect(
      useCase.execute(
        {
          email: 'john@example.com',
          name: 'John',
          termsAccepted: true,
          verificationToken: 'v'.repeat(43),
          password: 'StrongPassword123'
        },
        context
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      message: 'Email already registered'
    });

    expect(registrationTransaction.createUserWithPasswordCredential).toHaveBeenCalledOnce();
  });

  it('throws AppError 400 when password exceeds 72 bytes', async () => {
    vi.mocked(challenges.find).mockResolvedValueOnce(verification);

    await expect(
      useCase.execute(
        {
          email: 'john@example.com',
          name: 'John',
          termsAccepted: true,
          verificationToken: 'v'.repeat(43),
          password: 'a'.repeat(73)
        },
        context
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Password must not exceed 72 bytes'
    });
  });
});
