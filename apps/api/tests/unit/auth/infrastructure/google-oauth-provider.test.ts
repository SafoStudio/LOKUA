import { describe, it, expect, vi } from 'vitest';
import { OAuth2Client } from 'google-auth-library';
import { GoogleOAuthProviderAdapter } from '../../../../src/modules/auth/infrastructure/providers/google-oauth.provider.js';

describe('GoogleOAuthProviderAdapter', () => {
  it('converts SDK failures to a sanitized authentication error', async () => {
    vi.spyOn(OAuth2Client.prototype, 'getToken').mockRejectedValueOnce(
      new Error('failed with id_token: secret-token')
    );
    const provider = new GoogleOAuthProviderAdapter();

    await expect(provider.exchangeCode('authorization-code', 'verifier')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Google authorization failed'
    });
  });
});
