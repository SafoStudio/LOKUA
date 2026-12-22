import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  passkeySignupOptionsSchema,
  registerSchema,
  requestSignupEmailSchema,
  requestPasswordResetSchema
} from '../../../../src/modules/auth/presentation/http/auth.schema.js';

describe('auth email schemas', () => {
  it.each([
    '/account',
    '/events/new',
    '/events/festival-muzyki-2025',
    '/events/festival-muzyki-2025#participation',
    '/events/75f20281-31c1-40db-ae30-7f3b6dfcc710#participation'
  ])('accepts internal signup destination %s', (next) => {
    expect(requestSignupEmailSchema.safeParse({ email: 'owner@example.com', next }).success).toBe(
      true
    );
  });

  it.each([
    'https://example.com/events/festival',
    '//example.com',
    '/events/%2f%2fexample.com',
    '/events/festival?next=https://example.com',
    '/events/festival#other',
    '/events/festival\n',
    '/events/' + 'a'.repeat(161),
    '/events/new#participation',
    '/events/map',
    '/events/me'
  ])('rejects unsafe signup destination %s', (next) => {
    expect(requestSignupEmailSchema.safeParse({ email: 'owner@example.com', next }).success).toBe(
      false
    );
  });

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
