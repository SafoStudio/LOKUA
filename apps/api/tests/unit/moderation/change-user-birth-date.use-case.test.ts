import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChangeUserBirthDateUseCase } from '../../../src/modules/moderation/application/index.js';
import type { User, UserProvider } from '../../../src/modules/users/index.js';
import type { AuditLogger } from '../../../src/modules/moderation/index.js';
import type { UnitOfWork, TransactionContext } from '../../../src/common/index.js';

const baseUser: User = {
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  emailVerified: true,
  birthDate: new Date('2000-01-01T00:00:00.000Z'),
  role: 'USER',
  status: 'ACTIVE',
  cityId: null,
  bio: null,
  languages: null,
  socialLinks: null,
  onboardingCompleted: true,
  termsAcceptedAt: null,
  blockedUntil: null,
  deletionRequestedAt: null,
  notificationSettings: null,
  createdAt: new Date(),
  updatedAt: new Date()
};
const administrator: User = { ...baseUser, id: 'admin', role: 'ADMIN', sessionVersion: 'session' };

describe('ChangeUserBirthDateUseCase', () => {
  let users: UserProvider;
  let audit: AuditLogger;
  let unitOfWork: UnitOfWork;
  let tx: TransactionContext;

  beforeEach(() => {
    tx = {} as TransactionContext;
    unitOfWork = {
      run: vi.fn(async (fn: (t: TransactionContext) => Promise<unknown>) => fn(tx))
    } as unknown as UnitOfWork;

    users = {
      findById: vi.fn(),
      findByEmail: vi.fn(),
      create: vi.fn(),
      markEmailVerified: vi.fn(),
      setBirthDate: vi.fn()
    };

    audit = { log: vi.fn() };
  });

  it('forbids an administrator changing their own date of birth', async () => {
    const service = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);
    await expect(
      service.execute({
        actor: administrator,
        targetUserId: administrator.id.toUpperCase(),
        birthDate: new Date('1999-01-01'),
        reason: 'Correction',
        ip: null
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(users.setBirthDate).not.toHaveBeenCalled();
  });

  it('throws 404 when user not found', async () => {
    vi.mocked(users.findById).mockImplementation(async (id) =>
      id === administrator.id ? administrator : null
    );
    const useCase = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);

    await expect(
      useCase.execute({
        actor: administrator,
        targetUserId: 'missing',
        birthDate: new Date('1999-01-01T00:00:00.000Z'),
        reason: 'fix',
        ip: null
      })
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('updates birth date and writes audit inside transaction', async () => {
    vi.mocked(users.findById).mockImplementation(async (id) =>
      id === administrator.id ? administrator : baseUser
    );
    const newDate = new Date('1999-12-31T00:00:00.000Z');
    const updated = { ...baseUser, birthDate: newDate };
    (users.setBirthDate as ReturnType<typeof vi.fn>).mockResolvedValue(updated);

    const useCase = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);

    const result = await useCase.execute({
      actor: administrator,
      targetUserId: 'u1',
      birthDate: newDate,
      reason: 'fix',
      ip: '127.0.0.1'
    });

    expect(result).toEqual(updated);
    expect(users.findById).toHaveBeenCalledWith('u1', tx, true);
    expect(users.setBirthDate).toHaveBeenCalledWith('u1', newDate, tx);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin',
        action: 'USER_BIRTH_DATE_CHANGED',
        targetType: 'USER',
        targetId: 'u1',
        beforeState: { birthDate: '2000-01-01' },
        afterState: { birthDate: '1999-12-31' },
        reason: 'fix',
        ip: '127.0.0.1'
      }),
      tx
    );
  });

  it.each([new Date('2099-01-01'), new Date('0000-01-01'), new Date(NaN)])(
    'rejects invalid birth date %s',
    async (birthDate) => {
      const useCase = new ChangeUserBirthDateUseCase(
        unitOfWork,
        users,
        audit,
        () => new Date('2030-01-01')
      );
      await expect(
        useCase.execute({
          actor: administrator,
          targetUserId: baseUser.id,
          birthDate,
          reason: 'Correction',
          ip: null
        })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(users.setBirthDate).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    }
  );

  it.each([
    { ...administrator, role: 'USER' as const },
    { ...administrator, status: 'BLOCKED_PERMANENT' as const },
    { ...administrator, sessionVersion: 'revoked' }
  ])('rejects a stale administrator session when the current account changes', async (current) => {
    vi.mocked(users.findById).mockResolvedValue(current);
    const useCase = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);
    await expect(
      useCase.execute({
        actor: administrator,
        targetUserId: baseUser.id,
        birthDate: new Date('2000-01-01'),
        reason: 'Correction',
        ip: null
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(users.setBirthDate).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
