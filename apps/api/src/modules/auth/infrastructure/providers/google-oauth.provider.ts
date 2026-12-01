import { createHash } from 'node:crypto';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { env } from '../../../../config/env.js';
import type { GoogleOAuthProvider, GoogleProfile } from '../../application/index.js';
import { AppError } from '../../../../common/index.js';

export class GoogleOAuthProviderAdapter implements GoogleOAuthProvider {
  private readonly client: OAuth2Client;

  constructor() {
    this.client = new OAuth2Client({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: env.GOOGLE_REDIRECT_URI
    });
  }

  buildAuthUrl(state: string, verifier: string): string {
    return this.client.generateAuthUrl({
      access_type: 'offline',
      scope: ['openid', 'email', 'profile'],
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: CodeChallengeMethod.S256,
      prompt: 'select_account'
    });
  }

  async exchangeCode(code: string, verifier?: string): Promise<GoogleProfile> {
    if (!verifier) throw new AppError('Invalid OAuth transaction', 400);
    try {
      const { tokens } = await this.client.getToken({ code, codeVerifier: verifier });
      if (!tokens.id_token) throw new AppError('Google did not return id_token', 401);

      const ticket = await this.client.verifyIdToken({
        idToken: tokens.id_token,
        audience: env.GOOGLE_CLIENT_ID
      });
      const payload = ticket.getPayload();
      if (!payload?.sub || !payload.email) throw new AppError('Invalid Google profile', 401);

      return {
        sub: payload.sub,
        email: payload.email,
        emailVerified: payload.email_verified === true,
        name: payload.name ?? payload.email.split('@')[0]
      };
    } catch {
      throw new AppError('Google authorization failed', 401);
    }
  }
}
