import { describe, expect, it } from 'vitest';
import { envSchema } from '../../../src/config/env.schema.js';

const baseEnv = {
  NODE_ENV: 'development',
  APP_URL: 'http://localhost:3003',
  CLIENT_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgres://lokua:lokua@localhost:5432/lokua',
  JWT_ACCESS_SECRET: 'dev_access_secret_change_me_at_least_32_chars',
  JWT_REFRESH_SECRET: 'dev_refresh_secret_change_me_at_least_32_chars',
  GOOGLE_CLIENT_ID: 'local-client',
  GOOGLE_CLIENT_SECRET: 'local-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3003/api/v1/auth/google/callback',
  GOOGLE_SUCCESS_REDIRECT: 'http://localhost:5173/auth/callback',
  WEBAUTHN_RP_ID: 'localhost',
  WEBAUTHN_RP_NAME: 'LOKUA',
  WEBAUTHN_ORIGIN: 'http://localhost:5173',
  BREVO_SMTP_USER: 'local-user',
  BREVO_SMTP_KEY: 'local-key',
  BREVO_SENDER_EMAIL: 'noreply@example.test',
  STORAGE_ENDPOINT: 'http://localhost:9000',
  STORAGE_REGION: 'us-east-1',
  STORAGE_BUCKET: 'lokua-uploads',
  STORAGE_ACCESS_KEY_ID: 'lokua',
  STORAGE_SECRET_ACCESS_KEY: 'lokua-secret',
  STORAGE_FORCE_PATH_STYLE: 'true',
  LOCAL_SMTP_PORT: '1025'
};

const productionEnv = {
  ...baseEnv,
  NODE_ENV: 'production',
  APP_URL: 'https://api.example.com',
  CLIENT_URL: 'https://app.example.com',
  DATABASE_URL: 'postgres://runtime:secret@ep-example-pooler.neon.tech/lokua?sslmode=require',
  DATABASE_URL_DIRECT: 'postgres://runtime:secret@ep-example.neon.tech/lokua?sslmode=require',
  TRUST_PROXY_HOPS: '1',
  JWT_ACCESS_SECRET: 'production-access-secret-that-is-long-enough',
  JWT_REFRESH_SECRET: 'production-refresh-secret-that-is-long-enough',
  GOOGLE_REDIRECT_URI: 'https://api.example.com/api/v1/auth/google/callback',
  GOOGLE_SUCCESS_REDIRECT: 'https://app.example.com/auth/callback',
  WEBAUTHN_RP_ID: 'example.com',
  WEBAUTHN_ORIGIN: 'https://app.example.com',
  STORAGE_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  STORAGE_REGION: 'auto',
  STORAGE_FORCE_PATH_STYLE: 'false',
  STORAGE_IMAGE_SIGNING_SECRET: 'stable-image-signing-secret-with-enough-length',
  LOCAL_SMTP_PORT: undefined
};

describe('environment schema', () => {
  it('accepts the local development setup', () => {
    expect(envSchema.safeParse(baseEnv).success).toBe(true);
  });

  it('accepts production URLs and infrastructure settings', () => {
    expect(envSchema.safeParse(productionEnv).success).toBe(true);
  });

  it('accepts self-hosted private database and storage with HTTPS public URLs', () => {
    expect(
      envSchema.safeParse({
        ...productionEnv,
        DEPLOYMENT_MODE: 'self-hosted',
        DATABASE_URL: 'postgres://lokua:secret@db:5432/lokua',
        DATABASE_URL_DIRECT: 'postgres://lokua:secret@db:5432/lokua',
        DATABASE_SSL_MODE: 'disable',
        STORAGE_ENDPOINT: 'http://minio:9000',
        STORAGE_PUBLIC_ENDPOINT: 'https://media.example.com',
        STORAGE_FORCE_PATH_STYLE: 'true'
      }).success
    ).toBe(true);
  });

  it('keeps managed database TLS and self-hosted public media HTTPS mandatory', () => {
    expect(envSchema.safeParse({ ...productionEnv, DATABASE_SSL_MODE: 'disable' }).success).toBe(
      false
    );
    expect(
      envSchema.safeParse({
        ...productionEnv,
        DEPLOYMENT_MODE: 'self-hosted',
        STORAGE_ENDPOINT: 'http://minio:9000'
      }).success
    ).toBe(false);
  });

  it('requires HTTPS for production public URLs', () => {
    const result = envSchema.safeParse({ ...productionEnv, CLIENT_URL: 'http://app.example.com' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'CLIENT_URL')).toBe(true);
    }
  });

  it('requires the production proxy hop setting', () => {
    const result = envSchema.safeParse({ ...productionEnv, TRUST_PROXY_HOPS: '0' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'TRUST_PROXY_HOPS')).toBe(true);
    }
  });

  it('requires a direct database URL for production migrations', () => {
    const result = envSchema.safeParse({ ...productionEnv, DATABASE_URL_DIRECT: undefined });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'DATABASE_URL_DIRECT')).toBe(
        true
      );
    }
  });

  it('rejects local storage and local SMTP in production', () => {
    const result = envSchema.safeParse({
      ...productionEnv,
      STORAGE_ENDPOINT: 'http://localhost:9000',
      STORAGE_FORCE_PATH_STYLE: 'true',
      LOCAL_SMTP_PORT: '1025'
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(['STORAGE_ENDPOINT', 'STORAGE_FORCE_PATH_STYLE', 'LOCAL_SMTP_PORT'])
      );
    }
  });

  it('requires a WebAuthn RP ID that contains the configured origin host', () => {
    const result = envSchema.safeParse({ ...productionEnv, WEBAUTHN_RP_ID: 'other-example.com' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'WEBAUTHN_RP_ID')).toBe(true);
    }
  });

  it('requires production OAuth and WebAuthn origins to match the configured app origins', () => {
    const result = envSchema.safeParse({
      ...productionEnv,
      GOOGLE_REDIRECT_URI: 'https://other-api.example.com/api/v1/auth/google/callback'
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'GOOGLE_REDIRECT_URI')).toBe(
        true
      );
    }
  });
});
