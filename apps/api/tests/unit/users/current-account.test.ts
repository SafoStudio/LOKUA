import { describe, expect, it, vi } from 'vitest';
import { findCurrentAccountForUpdate } from '../../../src/modules/users/index.js';
import type { TransactionContext } from '../../../src/common/index.js';
import { createMockAuthUser } from '../../fixtures/users.fixture.js';

describe('current account under a transaction lock', () => {
  const tx = {} as TransactionContext;
  const session = createMockAuthUser({ sessionVersion: 'current' });

  it('uses the existing lock mode and returns fresh account permissions', async () => {
    const account = { ...session, role: 'ADMIN' as const, onboardingCompleted: true };
    const users = { findById: vi.fn().mockResolvedValue(account) };
    expect(await findCurrentAccountForUpdate(users, session, tx)).toBe(account);
    expect(users.findById).toHaveBeenCalledExactlyOnceWith(session.id, tx, true);
  });

  it.each(['BLOCKED_TEMPORARY', 'BLOCKED_PERMANENT', 'PENDING_DELETION', 'DELETED'] as const)(
    'rejects an account whose current status is %s',
    async (status) => {
      const users = { findById: vi.fn().mockResolvedValue({ ...session, status }) };
      expect(await findCurrentAccountForUpdate(users, session, tx)).toBeNull();
    }
  );

  it.each([
    null,
    { ...session, sessionVersion: 'revoked' },
    { ...session, sessionVersion: undefined }
  ])('rejects missing accounts and stale sessions (%j)', async (account) => {
    const users = { findById: vi.fn().mockResolvedValue(account) };
    expect(await findCurrentAccountForUpdate(users, session, tx)).toBeNull();
  });
});
