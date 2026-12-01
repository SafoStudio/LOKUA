import { randomBytes } from 'node:crypto';
import type { AuthEmailOutbox } from '../ports/auth-email-outbox.js';
import type { SecurityContext } from '../security-context.js';

const TOKEN_TTL_MS = 60 * 60 * 1000;

export class RequestPasswordResetUseCase {
  constructor(private readonly outbox: AuthEmailOutbox) {}

  async execute(email: string, context: SecurityContext): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

    await this.outbox.passwordReset({
      email: normalizedEmail,
      token,
      expiresAt,
      context
    });
  }
}
