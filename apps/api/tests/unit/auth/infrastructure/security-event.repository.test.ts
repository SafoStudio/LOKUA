import { describe, it, expect, vi } from 'vitest';
import { SecurityEventRepositoryAdapter } from '../../../../src/modules/auth/infrastructure/persistence/adapters/security-event.repository.adapter.js';

describe('SecurityEventRepositoryAdapter', () => {
  it('propagates persistence errors when the event is required by a transaction', async () => {
    const failure = new Error('database write failed');
    const repository = {
      create: vi.fn(),
      save: vi.fn().mockRejectedValue(failure)
    } as never;
    const adapter = new SecurityEventRepositoryAdapter(repository, true);

    await expect(
      adapter.record({
        userId: 'user-1',
        eventType: 'PASSWORD_RESET_COMPLETED',
        ip: null,
        userAgent: null
      })
    ).rejects.toBe(failure);
  });
});
