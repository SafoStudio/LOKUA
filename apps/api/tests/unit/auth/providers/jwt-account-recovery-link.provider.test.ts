import { describe, expect, it } from 'vitest';
import { JwtAccountRecoveryLinkProvider } from '../../../../src/modules/auth/infrastructure/index.js';

describe('JwtAccountRecoveryLinkProvider', () => {
  const provider = new JwtAccountRecoveryLinkProvider(
    'account-recovery-test-secret-with-enough-entropy',
    'https://app.example.test'
  );

  it('creates a frontend recovery link that verifies to the same account and request time', async () => {
    const userId = '6a601f55-62ec-4592-a4ad-4db95b0ff155';
    const requestedAt = new Date('2026-11-25T12:00:00.000Z');

    const link = await provider.createLink(userId, requestedAt);
    const url = new URL(link);
    const token = new URLSearchParams(url.hash.slice(1)).get('token');

    expect(url.origin).toBe('https://app.example.test');
    expect(url.pathname).toBe('/account/restore');
    expect(token).not.toBeNull();
    await expect(provider.verifyToken(token!)).resolves.toEqual({ userId, requestedAt });
  });

  it('rejects a tampered recovery token', async () => {
    const link = await provider.createLink(
      '6a601f55-62ec-4592-a4ad-4db95b0ff155',
      new Date('2026-11-25T12:00:00.000Z')
    );
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');

    await expect(provider.verifyToken(`${token}tampered`)).resolves.toBeNull();
  });
});
