import { createHash, randomBytes } from 'node:crypto';
import type { AuthEmailOutbox } from '../ports/auth-email-outbox.js';

export function hashSignupVerification(token: string): string {
  return createHash('sha256').update('signup-email:').update(token).digest('hex');
}

export class RequestSignupEmailUseCase {
  constructor(private readonly outbox: AuthEmailOutbox) {}

  async execute(input: { email: string; next?: string }): Promise<void> {
    const email = input.email.trim().toLowerCase();
    const token = randomBytes(32).toString('base64url');
    await this.outbox.signup({
      token,
      email,
      next: input.next,
      expiresAt: new Date(Date.now() + 15 * 60_000)
    });
  }
}
