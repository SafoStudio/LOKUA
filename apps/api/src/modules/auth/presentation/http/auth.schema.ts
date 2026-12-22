import { z } from 'zod';

const passkeyResponseSchema = z.looseObject({
  id: z.string().min(1)
});

const signupVerificationToken = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);

const signupEventDestination = z.string().refine((value) => {
  const match = /^\/events\/([a-zA-Z0-9-]+)(?:#participation)?$/.exec(value);
  if (!match || match[0] !== value) return false;
  const reference = match[1];
  return (
    reference.length <= 160 &&
    !['new', 'map', 'me'].includes(reference) &&
    (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(reference) ||
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(reference))
  );
}, 'Expected a valid event destination');

export const requestSignupEmailSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(255).pipe(z.email()),
  next: z
    .union([z.literal('/events/new'), z.literal('/account'), signupEventDestination])
    .optional()
});

export const registerSchema = z.object({
  verificationToken: signupVerificationToken,
  email: z.email().max(255),
  name: z.string().trim().min(2).max(50).optional(),
  password: z.string().min(8).max(72),
  termsAccepted: z.literal(true)
});

export const loginSchema = z.object({
  email: z.email().max(255),
  password: z.string().min(1).max(72)
});

export const passkeySignupOptionsSchema = z.object({
  verificationToken: signupVerificationToken,
  email: z.email().max(255),
  name: z.string().trim().min(2).max(50).optional()
});

export const passkeySignupVerifySchema = z.object({
  verificationToken: signupVerificationToken,
  termsAccepted: z.literal(true),
  challenge: z.string().min(1),
  response: passkeyResponseSchema
});

export const passkeyRegistrationVerifySchema = z.object({
  challenge: z.string().min(1),
  response: passkeyResponseSchema
});

export const passkeyLoginVerifySchema = z.object({
  challenge: z.string().min(1),
  response: passkeyResponseSchema
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1)
});

export const requestPasswordResetSchema = z.object({
  email: z.email().max(255)
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).max(72)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(72)
});
