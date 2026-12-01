import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validate } from '../../../../middlewares/index.js';
import { createRequestRateLimit } from '../../../../middlewares/request-rate-limit.js';
import type { RequestRateLimitFactory } from '../../../../middlewares/request-rate-limit.js';
import {
  registerSchema,
  loginSchema,
  passkeySignupOptionsSchema,
  passkeySignupVerifySchema,
  passkeyRegistrationVerifySchema,
  passkeyLoginVerifySchema,
  verifyEmailSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  changePasswordSchema,
  requestSignupEmailSchema
} from './auth.schema.js';
import type { AuthController } from './auth.controller.js';

interface AuthMiddleware {
  requireAuth: RequestHandler;
  requireRefreshToken: RequestHandler;
  authorizePasskeyEnrollment: RequestHandler;
  requestPasskeyEnrollmentCode?: RequestHandler;
}

export type AuthRateLimit = RequestRateLimitFactory;

export function createAuthRouter(
  controller: AuthController,
  middleware: AuthMiddleware,
  rateLimit: AuthRateLimit = (_scope, limit, windowMs, key) =>
    createRequestRateLimit({ limit, windowMs, key })
) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  const signupLimit = rateLimit('signup', 10, 60 * 60_000);
  router.post(
    '/registration/email',
    rateLimit('signup-email-ip', 10, 15 * 60_000),
    validate({ body: requestSignupEmailSchema }),
    rateLimit('signup-email-address', 3, 15 * 60_000, (req) => req.body.email as string),
    controller.requestSignupEmail
  );
  const loginLimit = rateLimit('login', 20, 15 * 60_000);
  const loginEmailLimit = rateLimit('login-email', 10, 15 * 60_000, (req) =>
    (req.body.email as string).trim().toLowerCase()
  );
  const fifteenMinuteWindowMs = 15 * 60_000;
  const resetIpLimit = rateLimit('reset-ip', 10, fifteenMinuteWindowMs);
  const resetEmailLimit = rateLimit('reset-email', 3, fifteenMinuteWindowMs, (req) =>
    (req.body.email as string).trim().toLowerCase()
  );
  const resendLimit = rateLimit(
    'resend',
    3,
    fifteenMinuteWindowMs,
    (req) => req.user?.id ?? 'unknown'
  );
  const resendIpLimit = rateLimit('resend-ip', 10, fifteenMinuteWindowMs);

  router.post(
    '/register',
    signupLimit,
    validate({ body: registerSchema }),
    controller.registerWithPassword
  );

  router.post(
    '/login',
    loginLimit,
    validate({ body: loginSchema }),
    loginEmailLimit,
    controller.loginWithPassword
  );

  router.post(
    '/refresh',
    rateLimit('refresh', 60, 60_000),
    middleware.requireRefreshToken,
    controller.refreshTokens
  );

  router.post('/logout', controller.logout);

  router.post('/logout-all', middleware.requireAuth, controller.logoutAll);

  router.get('/me', middleware.requireAuth, controller.me);

  router.get('/google', loginLimit, controller.googleStart);

  router.get('/google/callback', loginLimit, controller.googleCallback);

  router.get(
    '/verify-email',
    rateLimit('verify-email', 20, fifteenMinuteWindowMs),
    validate({ query: verifyEmailSchema }),
    (_req, res) =>
      res.status(410).json({
        status: 'error',
        message: 'Restart registration using /api/v1/auth/registration/email'
      })
  );

  router.post(
    '/verify-email/resend',
    middleware.requireAuth,
    resendIpLimit,
    resendLimit,
    (_req, res) =>
      res.status(410).json({
        status: 'error',
        message: 'Restart registration using /api/v1/auth/registration/email'
      })
  );

  router.post(
    '/password-reset/request',
    resetIpLimit,
    validate({ body: requestPasswordResetSchema }),
    resetEmailLimit,
    controller.requestPasswordReset
  );

  router.post(
    '/password-reset',
    rateLimit('reset-complete', 20, fifteenMinuteWindowMs),
    validate({ body: resetPasswordSchema }),
    controller.resetPassword
  );

  router.post(
    '/change-password',
    middleware.requireAuth,
    rateLimit('change-password', 8, fifteenMinuteWindowMs, (req) => req.user?.id ?? 'unknown'),
    validate({ body: changePasswordSchema }),
    controller.changePassword
  );

  router.post(
    '/passkey/signup/options',
    signupLimit,
    validate({ body: passkeySignupOptionsSchema }),
    controller.startPasskeySignup
  );

  router.post(
    '/passkey/signup/verify',
    signupLimit,
    validate({ body: passkeySignupVerifySchema }),
    controller.completePasskeySignup
  );

  router.post(
    '/passkey/registration/options',
    middleware.requireAuth,
    rateLimit('enrollment-proof', 8, fifteenMinuteWindowMs, (req) => req.user?.id ?? 'unknown'),
    middleware.authorizePasskeyEnrollment,
    controller.startPasskeyRegistration
  );

  router.post(
    '/passkey/registration/verify',
    middleware.requireAuth,
    rateLimit('enrollment-verify', 8, fifteenMinuteWindowMs, (req) => req.user?.id ?? 'unknown'),
    validate({ body: passkeyRegistrationVerifySchema }),
    controller.completePasskeyRegistration
  );

  router.post('/passkey/login/options', loginLimit, controller.startPasskeyLogin);

  router.post(
    '/passkey/login/verify',
    loginLimit,
    validate({ body: passkeyLoginVerifySchema }),
    controller.completePasskeyLogin
  );

  if (middleware.requestPasskeyEnrollmentCode) {
    router.post(
      '/passkey/registration/email-code',
      middleware.requireAuth,
      rateLimit('enrollment-email', 3, 15 * 60_000, (req) => req.user?.id ?? 'unknown'),
      middleware.requestPasskeyEnrollmentCode
    );
  }

  return router;
}
