import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  passkeySignupOptionsSchema,
  registerSchema,
  requestPasswordResetSchema
} from '../../../../src/modules/auth/presentation/http/auth.schema.js';

describe('auth email schemas', () => {
  it.each([
    [
      'register',
      (email: string) =>
        registerSchema.safeParse({ email, password: 'password', termsAccepted: true })
    ],
    ['login', (email: string) => loginSchema.safeParse({ email, password: 'password' })],
    ['passkey signup', (email: string) => passkeySignupOptionsSchema.safeParse({ email })],
    ['password reset', (email: string) => requestPasswordResetSchema.safeParse({ email })]
  ])('rejects email longer than 255 characters for %s', (_flow, parse) => {
    expect(parse(`${'a'.repeat(244)}@example.com`).success).toBe(false);
  });
});
