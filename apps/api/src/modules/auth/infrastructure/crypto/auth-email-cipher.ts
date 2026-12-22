import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

export interface AuthEmailPayload {
  next?: string | undefined;
  to: string;
  name: string;
  token: string;
  context?: { ip: string | null; userAgent: string | null };
}

// Domain-separated key; rotating the root invalidates pending deliveries as well as sessions.
export class AuthEmailCipher {
  private readonly key: Buffer;
  constructor(secret: string) {
    this.key = Buffer.from(hkdfSync('sha256', secret, 'lokua', 'auth-email-outbox-v1', 32));
  }
  recipientKey(email: string): string {
    return createHmac('sha256', this.key).update('recipient:').update(email).digest('hex');
  }
  encrypt(payload: AuthEmailPayload, identity: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(identity));
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final()
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }
  decrypt(payload: string, identity: string): AuthEmailPayload {
    const bytes = Buffer.from(payload, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(identity));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
    ) as AuthEmailPayload;
  }
}
