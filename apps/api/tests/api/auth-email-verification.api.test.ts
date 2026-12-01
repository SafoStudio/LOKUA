import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createTestApp } from './helpers/test-app.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';

describe('Auth Email Verification API', () => {
  describe('GET /api/v1/auth/verify-email', () => {
    it('retires legacy verification without activating preexisting credentials', async () => {
      const { app, mocks } = createTestApp();
      await request(app)
        .get('/api/v1/auth/verify-email')
        .query({ token: 'valid-token' })
        .expect(410);
      expect(mocks.verifyEmail.execute).not.toHaveBeenCalled();
    });

    it('returns 400 when token is missing', async () => {
      const { app } = createTestApp();

      const res = await request(app).get('/api/v1/auth/verify-email');

      expect(res.status).toBe(400);
      expect(res.body.status).toBe('error');
      expect(res.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/v1/auth/verify-email/resend', () => {
    it('retires authenticated legacy resend', async () => {
      const { app, mocks } = createTestApp();

      const mockUser = createMockAuthUser();

      vi.mocked(mocks.tokenService.verifyAccessToken).mockResolvedValueOnce({
        userId: 'user-1'
      });
      vi.mocked(mocks.users.findById).mockResolvedValueOnce(mockUser);
      vi.mocked(mocks.sendVerificationEmail.execute).mockResolvedValueOnce();

      const res = await request(app)
        .post('/api/v1/auth/verify-email/resend')
        .set('Cookie', ['accessToken=valid-token']);

      expect(res.status).toBe(410);
      expect(mocks.sendVerificationEmail.execute).not.toHaveBeenCalled();
    });

    it('returns 401 when not authenticated', async () => {
      const { app } = createTestApp();

      const res = await request(app).post('/api/v1/auth/verify-email/resend');

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        status: 'error',
        message: 'Authentication required'
      });
    });
  });
});
