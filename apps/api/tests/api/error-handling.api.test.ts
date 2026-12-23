import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createTestApp } from './helpers/test-app.js';
import { env } from '../../src/config/env.js';
import { logger } from '../../src/common/index.js';

describe('API Infrastructure, Security & Error Handling', () => {
  it.each([
    ['application/json', undefined, 'x'.repeat(110_000), 413],
    ['application/json; charset=iso-8859-1', undefined, '{}', 415],
    ['application/json', 'unsupported', '{}', 415]
  ])('rejects parser errors safely (%s, %s)', async (type, encoding, body, status) => {
    const { app } = createTestApp();
    const req = request(app).post('/api/v1/auth/login').set('Content-Type', type);
    if (encoding) req.set('Content-Encoding', encoding);
    const res = await req.send(body);
    expect(res.status).toBe(status);
    expect(res.body.status).toBe('error');
    expect(JSON.stringify(res.body)).not.toContain(body);
  });

  it('does not trust status on an unknown internal error', async () => {
    const { app, mocks } = createTestApp();
    vi.mocked(mocks.login.execute).mockRejectedValueOnce(
      Object.assign(new Error('private fixture'), { status: 418 })
    );
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'Password123' });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal server error');
  });
  it('GET /health returns 200 with service status', async () => {
    const { app } = createTestApp();

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('lokua-api');
    expect(res.body.timestamp).toBeDefined();
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('correlates browser diagnostics with server-generated request IDs and rejects extra data', async () => {
    const { app } = createTestApp();
    const health = await request(app).get('/health').set('X-Request-ID', 'untrusted');
    const requestId = health.headers['x-request-id'];
    expect(requestId).not.toBe('untrusted');
    const accepted = await request(app).post('/api/v1/diagnostics/browser').send({
      kind: 'api-failure',
      requestId,
      status: 503
    });
    expect(accepted.status).toBe(204);
    const rejected = await request(app).post('/api/v1/diagnostics/browser').send({
      kind: 'runtime',
      message: 'private data'
    });
    expect(rejected.status).toBe(400);
  });

  it('returns 404 AppError with route name when endpoint does not exist', async () => {
    const { app } = createTestApp();

    const res = await request(app).get('/api/v1/auth/non-existent');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      status: 'error',
      message: 'Route /api/v1/auth/non-existent not found'
    });
  });

  it('returns 400 when client sends malformed JSON body', async () => {
    const { app } = createTestApp();

    const warn = vi.spyOn(logger, 'warn');
    try {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send('{ "password": "test credential",');

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ status: 'error', message: 'Malformed JSON payload' });
      expect(warn).toHaveBeenCalledWith({ statusCode: 400 }, 'Malformed JSON request');
    } finally {
      warn.mockRestore();
    }
  });

  it('includes Helmet security headers in responses', async () => {
    const { app } = createTestApp();

    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('supports CORS with CLIENT_URL origin and credentials', async () => {
    const { app } = createTestApp();

    const res = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', env.CLIENT_URL)
      .set('Access-Control-Request-Method', 'POST');

    expect(res.headers['access-control-allow-origin']).toBe(env.CLIENT_URL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('supports same-origin requests from the API documentation with credentials', async () => {
    const { app } = createTestApp();
    const origin = new URL(env.APP_URL).origin;

    const res = await request(app)
      .options('/api/v1/auth/register')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST');

    expect(res.headers['access-control-allow-origin']).toBe(origin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('accepts API docs origin for a cookie-authenticated state-changing request', async () => {
    const { app, mocks } = createTestApp();
    vi.mocked(mocks.register.execute).mockResolvedValueOnce({ id: 'user-1' } as never);
    vi.mocked(mocks.issueTokens.execute).mockResolvedValueOnce({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      user: { id: 'user-1' }
    } as never);

    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', new URL(env.APP_URL).origin)
      .set('Cookie', 'accessToken=existing-session')
      .send({
        email: 'user@example.com',
        password: 'Password123',
        verificationToken: 'v'.repeat(43),
        termsAccepted: true
      });

    expect(res.status).toBe(201);
    expect(mocks.register.execute).toHaveBeenCalledOnce();
  });

  it('masks unexpected non-operational errors as 500 "Internal server error"', async () => {
    const { app, mocks } = createTestApp();

    vi.mocked(mocks.login.execute).mockRejectedValueOnce(
      new Error('Catastrophic unexpected bug in system')
    );

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'user@example.com',
      password: 'Password123'
    });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      status: 'error',
      message: 'Internal server error'
    });
  });
});
