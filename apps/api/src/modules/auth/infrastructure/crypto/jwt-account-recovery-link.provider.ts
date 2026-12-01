import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { AccountRecoveryLinkProvider } from '../../application/index.js';

const audience = 'lokua-account-recovery';
const recoveryClaims = z.object({ sub: z.uuid(), requestedAt: z.iso.datetime() });

export class JwtAccountRecoveryLinkProvider implements AccountRecoveryLinkProvider {
  private readonly secret: Uint8Array;

  constructor(
    secret: string,
    private readonly clientUrl: string
  ) {
    this.secret = new TextEncoder().encode(secret);
  }

  async createLink(userId: string, requestedAt: Date): Promise<string> {
    const token = await new SignJWT({ requestedAt: requestedAt.toISOString() })
      .setProtectedHeader({ alg: 'HS256', typ: 'lokua-account-recovery+jwt' })
      .setAudience(audience)
      .setSubject(userId)
      .sign(this.secret);
    const url = new URL('/account/restore', this.clientUrl);
    url.hash = new URLSearchParams({ token }).toString();
    return url.toString();
  }

  async verifyToken(token: string) {
    const verified = await jwtVerify(token, this.secret, {
      algorithms: ['HS256'],
      audience,
      typ: 'lokua-account-recovery+jwt'
    }).catch(() => null);
    const claims = recoveryClaims.safeParse(verified?.payload);
    if (!claims.success) return null;

    return {
      userId: claims.data.sub,
      requestedAt: new Date(claims.data.requestedAt)
    };
  }
}
