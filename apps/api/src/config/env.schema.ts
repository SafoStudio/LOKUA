import { z } from 'zod';

const localJwtSecrets = new Set([
  'dev_access_secret_change_me_at_least_32_chars',
  'dev_refresh_secret_change_me_at_least_32_chars'
]);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    DEPLOYMENT_MODE: z.enum(['managed', 'self-hosted']).default('managed'),
    PORT: z.coerce.number().int().positive().default(3003),
    BIND_HOST: z.string().min(1).optional(),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    APP_URL: z.url(),
    CLIENT_URL: z.url(),
    DATABASE_URL: z.url(),
    DATABASE_URL_DIRECT: z.url().optional(),
    DATABASE_SSL_MODE: z.enum(['require', 'disable']).optional(),
    NOMINATIM_MIN_INTERVAL_MS: z.coerce.number().int().min(1).max(60_000).default(1000),
    NOMINATIM_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
    ASSISTANT_OLLAMA_URL: z.url({ protocol: /^https?$/ }).optional(),
    CONTENT_MODERATION_MODE: z.enum(['enforce', 'off']).default('enforce'),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    LOG_HTTP: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    DB_LOGGING: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('7d'),

    GOOGLE_CLIENT_ID: z.string(),
    GOOGLE_CLIENT_SECRET: z.string(),
    GOOGLE_REDIRECT_URI: z.url(),
    GOOGLE_SUCCESS_REDIRECT: z.url(),

    WEBAUTHN_RP_ID: z.string().min(1),
    WEBAUTHN_RP_NAME: z.string().min(1),
    WEBAUTHN_ORIGIN: z.url(),

    BREVO_SMTP_USER: z.string().min(1),
    BREVO_SMTP_KEY: z.string().min(1),
    BREVO_SENDER_EMAIL: z.email(),
    LOCAL_SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    LOCAL_SMTP_HOST: z.string().min(1).default('127.0.0.1'),

    STORAGE_ENDPOINT: z.url(),
    STORAGE_PUBLIC_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    STORAGE_REGION: z.string().min(1),
    STORAGE_BUCKET: z.string().min(1),
    STORAGE_ACCESS_KEY_ID: z.string().min(1),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
    STORAGE_IMAGE_SIGNING_SECRET: z.string().min(32).optional(),
    STORAGE_IMAGE_CLEANUP_DRY_RUN: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),

    STORAGE_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    STORAGE_SIGNED_URL_TTL: z.coerce.number().int().positive().max(604800).default(900),

    STORAGE_MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024)
  })
  .refine((value) => value.NODE_ENV !== 'production' || value.LOCAL_SMTP_PORT === undefined, {
    path: ['LOCAL_SMTP_PORT'],
    message: 'Local SMTP is only supported outside production'
  })
  .refine((value) => value.NODE_ENV !== 'production' || value.STORAGE_IMAGE_SIGNING_SECRET, {
    path: ['STORAGE_IMAGE_SIGNING_SECRET'],
    message: 'A stable image signing secret is required in production'
  })
  .refine((value) => value.NODE_ENV !== 'production' || value.DATABASE_URL_DIRECT !== undefined, {
    path: ['DATABASE_URL_DIRECT'],
    message: 'A direct database URL is required in production for migrations'
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== 'production') return;

    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      const secret = value[key].trim();
      if (secret.length < 32 || localJwtSecrets.has(secret)) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'Set a dedicated production JWT secret of at least 32 characters'
        });
      }
    }

    if (value.JWT_ACCESS_SECRET.trim() === value.JWT_REFRESH_SECRET.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT access and refresh secrets must differ in production'
      });
    }

    if (value.TRUST_PROXY_HOPS < 1) {
      context.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY_HOPS'],
        message: 'Set the trusted proxy hop count for the production ingress'
      });
    }

    const secureUrls = [
      'APP_URL',
      'CLIENT_URL',
      'GOOGLE_REDIRECT_URI',
      'GOOGLE_SUCCESS_REDIRECT',
      'WEBAUTHN_ORIGIN'
    ] as const;
    for (const key of secureUrls) {
      if (new URL(value[key]).protocol !== 'https:') {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'Production public URLs must use HTTPS'
        });
      }
    }

    if (new URL(value.GOOGLE_REDIRECT_URI).origin !== new URL(value.APP_URL).origin) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_REDIRECT_URI'],
        message: 'Google callback origin must match APP_URL'
      });
    }

    if (new URL(value.GOOGLE_SUCCESS_REDIRECT).origin !== new URL(value.CLIENT_URL).origin) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_SUCCESS_REDIRECT'],
        message: 'Google success redirect origin must match CLIENT_URL'
      });
    }

    if (new URL(value.WEBAUTHN_ORIGIN).origin !== new URL(value.CLIENT_URL).origin) {
      context.addIssue({
        code: 'custom',
        path: ['WEBAUTHN_ORIGIN'],
        message: 'WebAuthn origin must match CLIENT_URL'
      });
    }

    const secureStorageEndpoint = new URL(value.STORAGE_ENDPOINT);
    const selfHosted = value.DEPLOYMENT_MODE === 'self-hosted';
    if (
      !selfHosted &&
      (secureStorageEndpoint.protocol !== 'https:' ||
        !secureStorageEndpoint.hostname.endsWith('.r2.cloudflarestorage.com'))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['STORAGE_ENDPOINT'],
        message: 'Production storage must use the Cloudflare R2 S3 API endpoint over HTTPS'
      });
    }

    if (!selfHosted && value.STORAGE_FORCE_PATH_STYLE) {
      context.addIssue({
        code: 'custom',
        path: ['STORAGE_FORCE_PATH_STYLE'],
        message: 'Path-style addressing is reserved for local S3-compatible storage'
      });
    }

    if (!selfHosted && value.DATABASE_SSL_MODE === 'disable') {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_SSL_MODE'],
        message: 'Managed production database connections require TLS'
      });
    }
    if (new URL(value.STORAGE_PUBLIC_ENDPOINT ?? value.STORAGE_ENDPOINT).protocol !== 'https:') {
      context.addIssue({
        code: 'custom',
        path: ['STORAGE_PUBLIC_ENDPOINT'],
        message: 'Production public storage URLs must use HTTPS'
      });
    }

    const originHost = new URL(value.WEBAUTHN_ORIGIN).hostname;
    const rpId = value.WEBAUTHN_RP_ID.toLowerCase();
    if (originHost !== rpId && !originHost.endsWith(`.${rpId}`)) {
      context.addIssue({
        code: 'custom',
        path: ['WEBAUTHN_RP_ID'],
        message: 'WebAuthn RP ID must match the origin host or a parent domain'
      });
    }
  });
