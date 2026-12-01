import { describe, it, expect, vi } from 'vitest';
import { RequestPasswordResetUseCase } from '../../../../src/modules/auth/application/index.js';

describe('RequestPasswordResetUseCase', () => {
  it('always enqueues a normalized address without account-dependent dependencies', async () => {
    const outbox = { signup: vi.fn(), passwordReset: vi.fn().mockResolvedValue(undefined) };
    const context = { ip: '127.0.0.1', userAgent: 'vitest' };
    await new RequestPasswordResetUseCase(outbox).execute('  OWNER@Example.COM  ', context);
    expect(outbox.passwordReset).toHaveBeenCalledOnce();
    const data = outbox.passwordReset.mock.calls[0][0];
    expect(data.email).toBe('owner@example.com');
    expect(data.context).toEqual(context);
    expect(data.token).toMatch(/^[a-f0-9]{64}$/);
    expect(data.expiresAt.getTime() - Date.now()).toBeGreaterThan(59 * 60_000);
  });

  it('waits for durable enqueue and propagates its failure', async () => {
    const outbox = {
      signup: vi.fn(),
      passwordReset: vi.fn().mockRejectedValue(new Error('DB unavailable'))
    };
    await expect(
      new RequestPasswordResetUseCase(outbox).execute('unknown@example.com', {
        ip: null,
        userAgent: null
      })
    ).rejects.toThrow('DB unavailable');
  });
});
