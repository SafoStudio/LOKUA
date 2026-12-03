import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/index.js';
import { errorHandler } from '../../src/middlewares/index.js';
import { createOnboardingController } from '../../src/modules/onboarding/presentation/http/onboarding.controller.js';
import { createOnboardingRouter } from '../../src/modules/onboarding/presentation/http/onboarding.routes.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';
import { createMockOnboardingState } from '../fixtures/onboarding.fixture.js';

function createTestApi(completed = false) {
  const state = createMockOnboardingState({ dateOfBirth: new Date('2000-02-29T00:00:00.000Z') });
  const user = createMockAuthUser({ onboardingCompleted: completed });
  const actions = {
    setDateOfBirth: { execute: vi.fn().mockResolvedValue(state) },
    setProfile: { execute: vi.fn().mockResolvedValue(state) },
    setCity: { execute: vi.fn().mockResolvedValue(state) },
    setInterests: { execute: vi.fn().mockResolvedValue(state) },
    setOptionalProfile: { execute: vi.fn().mockResolvedValue(state) },
    completeOnboarding: { execute: vi.fn().mockResolvedValue(state) },
    getOnboardingState: { execute: vi.fn().mockResolvedValue(state) }
  };
  const app = express();
  app.use(express.json());
  app.use(
    '/onboarding',
    createOnboardingRouter({
      requireAuth: (req, _res, next) => {
        if (!req.get('X-Test-User')) return next(new AppError('Authentication required', 401));
        req.user = user;
        next();
      },
      controller: createOnboardingController(actions)
    })
  );
  app.use(errorHandler);
  return { api: request(app), actions, user };
}

describe('onboarding HTTP API', () => {
  for (const path of ['date-of-birth', 'profile', 'city', 'interests', 'optional', 'complete']) {
    it(`protects POST /${path} and prevents changes after completion`, async () => {
      const { api, actions } = createTestApi(true);
      const anonymous = await api.post(`/onboarding/${path}`).send({}).expect(401);
      const completed = await api
        .post(`/onboarding/${path}`)
        .set('X-Test-User', 'user')
        .send({})
        .expect(409);
      expect(anonymous.headers['cache-control']).toBe('private, no-store');
      expect(completed.headers['cache-control']).toBe('private, no-store');
      for (const action of Object.values(actions)) expect(action.execute).not.toHaveBeenCalled();
    });
  }

  it('keeps the state readable after completion and excludes internal fields', async () => {
    const { api } = createTestApi(true);
    await api.get('/onboarding/state').expect(401);
    const response = await api.get('/onboarding/state').set('X-Test-User', 'user').expect(200);
    expect(response.body.data.dateOfBirth).toBe('2000-02-29');
    expect(response.body.data).not.toHaveProperty('userId');
    expect(response.body.data).not.toHaveProperty('createdAt');
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('passes parsed dates, trimmed names and normalized IDs to the use cases', async () => {
    const { api, actions, user } = createTestApi();
    const post = (path: string, body: object) =>
      api.post(`/onboarding/${path}`).set('X-Test-User', user.id).send(body);
    await post('date-of-birth', { birthDate: '2000-02-29' }).expect(200);
    expect(actions.setDateOfBirth.execute).toHaveBeenCalledWith(
      expect.objectContaining({ user }),
      new Date('2000-02-29T00:00:00.000Z')
    );
    await post('profile', { name: ' Name ', mainPhotoUrl: 'https://example.com/photo' }).expect(
      200
    );
    expect(actions.setProfile.execute).toHaveBeenCalledWith(expect.anything(), {
      name: 'Name',
      mainPhotoUrl: 'https://example.com/photo'
    });
    const cityId = randomUUID();
    await post('city', { cityId: cityId.toUpperCase() }).expect(200);
    expect(actions.setCity.execute).toHaveBeenCalledWith(expect.anything(), { cityId });
    const interestIds = Array.from({ length: 3 }, () => randomUUID());
    await post('interests', { interestIds: interestIds.map((id) => id.toUpperCase()) }).expect(200);
    expect(actions.setInterests.execute).toHaveBeenCalledWith(expect.anything(), { interestIds });
    await post('optional', { bio: ' Bio ', languages: null, socialLinks: null }).expect(200);
    expect(actions.setOptionalProfile.execute).toHaveBeenCalledWith(expect.anything(), {
      bio: 'Bio',
      languages: null,
      socialLinks: null
    });
    await post('complete', {}).expect(200);
    expect(actions.completeOnboarding.execute).toHaveBeenCalledWith(
      expect.objectContaining({ user })
    );
  });

  const profile = { name: 'Valid', mainPhotoUrl: 'https://example.com/photo' };
  it.each([
    ['date-of-birth', { birthDate: null }],
    ['date-of-birth', { birthDate: '2001-02-29' }],
    ['date-of-birth', { birthDate: '2000-02-30' }],
    ['date-of-birth', { birthDate: '2000-01-01', extra: 1 }],
    ['profile', { ...profile, name: ' ' }],
    ['profile', { ...profile, name: 'Bad\0name' }],
    ['profile', { ...profile, name: 'x'.repeat(51) }],
    ['profile', { ...profile, mainPhotoUrl: 'https://' }],
    ['profile', { ...profile, mainPhotoUrl: 'ftp://example.com/file' }],
    ['profile', { ...profile, mainPhotoUrl: 'javascript:alert(1)' }],
    ['profile', { ...profile, extra: 1 }],
    ['city', { cityId: 'bad' }],
    ['city', { cityId: randomUUID(), extra: 1 }],
    ['interests', { interestIds: [randomUUID(), randomUUID()] }],
    ['interests', { interestIds: Array.from({ length: 21 }, () => randomUUID()) }],
    ['interests', { interestIds: [randomUUID(), randomUUID(), 'bad'] }],
    ['optional', {}],
    ['optional', { bio: 'Bad\0bio' }],
    ['optional', { languages: ['uk\0'] }],
    ['optional', { socialLinks: { 'bad\0key': 'https://example.com' } }],
    ['optional', { socialLinks: { link: 'https://example.com/\0path' } }],
    ['optional', { bio: 'Good', extra: true }]
  ])('rejects invalid %s input %j before invoking a use case', async (path, body) => {
    const { api, actions } = createTestApi();
    await api.post(`/onboarding/${path}`).set('X-Test-User', 'user').send(body).expect(400);
    for (const action of Object.values(actions)) expect(action.execute).not.toHaveBeenCalled();
  });
});
